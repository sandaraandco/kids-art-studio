import { CANVAS_WIDTH, CANVAS_HEIGHT } from './canvasStack.js';
import { BRUSH_SIZES, renderFullStroke, getSymmetryPoints } from './brushes.js';

/**
 * Unified Pointer Events router supporting finger touch, passive stylus, and mouse.
 * All 8 drawing brushes share one rAF-batched full-stroke pipeline so Crayon, Rainbow,
 * Glitter, Symmetry, and Eraser behave identically to Marker and Glow.
 */
export class PointerRouter {
  constructor({
    paperFrame,
    canvasStack,
    regionLock,
    floodFill,
    stickerLayer,
    undoManager,
    sfx,
    getState,
    onAutoSaveDirty
  }) {
    this.frame = paperFrame;
    this.stack = canvasStack;
    this.regionLock = regionLock;
    this.floodFill = floodFill;
    this.stickers = stickerLayer;
    this.undo = undoManager;
    this.sfx = sfx;
    this.getState = getState;
    this.onAutoSaveDirty = onAutoSaveDirty;

    this.activePointerId = null;
    this.mode = null; // 'sticker' | 'stroke'
    this.points = [];
    this.strokeSeed = 1337;
    this.rafId = 0;
    this.needsRender = false;

    this.bind();
  }

  toCanvasPoint(e) {
    const rect = this.frame.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH, x)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT, y)),
      pressure: e.pressure && e.pressure > 0 ? e.pressure : 0.5
    };
  }

  bind() {
    this.frame.addEventListener('pointerdown', (e) => this.onDown(e));
    this.frame.addEventListener('pointermove', (e) => this.onMove(e));
    this.frame.addEventListener('pointerup', (e) => this.onUp(e));
    this.frame.addEventListener('pointercancel', (e) => this.onUp(e));
    this.frame.addEventListener('lostpointercapture', (e) => this.onUp(e));
  }

  onDown(e) {
    if (this.activePointerId !== null) return;
    if (e.button && e.button !== 0) return;

    this.sfx.unlock();
    const pt = this.toCanvasPoint(e);
    const state = this.getState();

    // 1. Stamp mode 1-tap bake
    if (state.stampMode && this.stickers.activeStampSrc) {
      this.stickers.bakeStampAt(pt.x, pt.y, BRUSH_SIZES[state.size] * 3.5).then(() => {
        this.sfx.sparkle();
        this.undo.pushSnapshot(false);
        this.onAutoSaveDirty?.();
      });
      return;
    }

    // 2. Check movable stickers (body drag or 56px corner handles)
    if (this.stickers.handlePointerDown(pt.x, pt.y)) {
      this.activePointerId = e.pointerId;
      try { this.frame.setPointerCapture(e.pointerId); } catch {}
      this.mode = 'sticker';
      return;
    }

    // 3. Paint Bucket 1-tap fill
    if (state.tool === 'bucket') {
      const changed = this.floodFill.fillAt(pt.x, pt.y, state.color);
      if (changed) {
        this.sfx.bucketFill();
        this.undo.pushSnapshot(false);
        this.onAutoSaveDirty?.();
      }
      return;
    }

    // 4. Outline Pen draws onto #lineartCanvas (unmasked)
    if (state.tool === 'outline') {
      this.regionLock.active = false;
    } else if (state.stayLocked && this.stack.hasLineart) {
      const seeds = state.tool === 'symmetry'
        ? getSymmetryPoints(pt.x, pt.y, state.symmetryFold)
        : [[pt.x, pt.y]];
      const ok = this.regionLock.prepareAtPoints(seeds);
      if (!ok) return;
    } else {
      this.regionLock.active = false;
    }

    this.activePointerId = e.pointerId;
    try { this.frame.setPointerCapture(e.pointerId); } catch {}
    this.stack.clearScratch();
    this.mode = 'stroke';
    this.strokeSeed = (Date.now() ^ ((pt.x * 97 + pt.y * 193) | 0)) >>> 0;
    this.points = [[pt.x, pt.y, pt.pressure]];
    this.renderActiveStroke(state);
  }

  onMove(e) {
    if (e.pointerId !== this.activePointerId) return;
    const state = this.getState();

    if (this.mode === 'sticker') {
      const pt = this.toCanvasPoint(e);
      this.stickers.handlePointerMove(pt.x, pt.y);
      return;
    }

    if (this.mode !== 'stroke') return;

    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const samples = events.length ? events : [e];

    for (const sample of samples) {
      const pt = this.toCanvasPoint(sample);
      const last = this.points[this.points.length - 1];
      if (!last || Math.hypot(pt.x - last[0], pt.y - last[1]) >= 2.2) {
        this.points.push([pt.x, pt.y, pt.pressure]);
      }
    }

    this.needsRender = true;
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = 0;
        if (this.needsRender && this.mode === 'stroke') {
          this.needsRender = false;
          this.renderActiveStroke(this.getState());
        }
      });
    }
  }

  onUp(e) {
    if (e.pointerId !== this.activePointerId) return;
    const state = this.getState();
    this.activePointerId = null;

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }

    if (this.mode === 'sticker') {
      const mutated = this.stickers.handlePointerUp();
      this.mode = null;
      if (mutated) {
        this.undo.pushSnapshot(false);
        this.onAutoSaveDirty?.();
      }
      return;
    }

    if (this.mode === 'stroke') {
      if (this.needsRender) {
        this.needsRender = false;
        this.renderActiveStroke(state);
      }
      if (state.tool === 'outline') {
        this.stack.lineartCtx.drawImage(this.stack.scratchCanvas, 0, 0);
        this.stack.clearScratch();
        this.stack.refreshLineartCache();
        this.undo.pushSnapshot(true);
      } else {
        this.stack.paintCtx.drawImage(this.stack.scratchCanvas, 0, 0);
        this.stack.clearScratch();
        this.undo.pushSnapshot(false);
      }
      this.onAutoSaveDirty?.();
    }

    this.mode = null;
    this.points = [];
    this.regionLock.active = false;
  }

  renderActiveStroke(state) {
    this.stack.clearScratch();
    const bbox = renderFullStroke(this.stack.scratchCtx, {
      tool: state.tool,
      points: this.points,
      size: BRUSH_SIZES[state.size],
      color: state.color,
      symmetryFold: state.symmetryFold,
      seed: this.strokeSeed
    });
    if (bbox && this.regionLock.active) {
      this.regionLock.applyToDirtyRect(bbox.x, bbox.y, bbox.w, bbox.h);
    }
  }
}
