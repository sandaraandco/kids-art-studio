import { CANVAS_WIDTH, CANVAS_HEIGHT } from './canvasStack.js';

const HANDLE_RADIUS = 28; // 56px hitboxes on 1200x900 canvas

/**
 * Zero-dependency vector/image sticker manager on #stickerCanvas
 * with 56px touch handles, 1-tap Stamp Mode, and Make My Stamp.
 */
export class StickerLayer {
  constructor(canvasStack, { onMutated = null } = {}) {
    this.stack = canvasStack;
    this.ctx = canvasStack.stickerCtx;
    this.onMutated = onMutated;

    this.items = []; // { id, src, x, y, scale, rotation, baseSize }
    this.selectedId = null;
    this.activeStampSrc = null;
    this.imgCache = new Map();

    this.dragState = null; // { mode: 'move'|'transform', item, startX, startY, origX, origY, origDist, origScale, origAngle, origRot }
  }

  async getImage(src) {
    if (this.imgCache.has(src)) return this.imgCache.get(src);
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(`Failed to load sticker: ${src}`));
      img.src = src;
    });
    this.imgCache.set(src, img);
    return img;
  }

  async addSticker(src, x = CANVAS_WIDTH / 2, y = CANVAS_HEIGHT / 2) {
    await this.getImage(src);
    const item = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      src,
      x,
      y,
      scale: 1,
      rotation: 0,
      baseSize: 170
    };
    this.items.push(item);
    this.selectedId = item.id;
    this.activeStampSrc = src;
    await this.render();
    return item;
  }

  async bakeStampAt(x, y, size = 150) {
    if (!this.activeStampSrc) return false;
    const img = await this.getImage(this.activeStampSrc);
    const ctx = this.stack.paintCtx;
    const w = size;
    const h = size * ((img.naturalHeight || 1) / (img.naturalWidth || 1));
    ctx.save();
    ctx.translate(x, y);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  async bakeSticker(item) {
    const img = await this.getImage(item.src);
    const half = (item.baseSize * item.scale) / 2;
    const ctx = this.stack.paintCtx;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);
    ctx.drawImage(img, -half, -half, half * 2, half * 2);
    ctx.restore();

    this.items = this.items.filter((s) => s.id !== item.id);
    if (this.selectedId === item.id) this.selectedId = null;
    await this.render();
    this.onMutated?.();
  }

  deleteSelected() {
    if (!this.selectedId) return false;
    this.items = this.items.filter((s) => s.id !== this.selectedId);
    this.selectedId = null;
    this.renderSync();
    this.onMutated?.();
    return true;
  }

  clearSelection() {
    if (!this.selectedId) return;
    this.selectedId = null;
    this.renderSync();
  }

  clearAll() {
    this.items = [];
    this.selectedId = null;
    this.ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  getSelected() {
    return this.items.find((s) => s.id === this.selectedId) || null;
  }

  getHandlePositions(item) {
    const half = (item.baseSize * item.scale) / 2 + 12;
    const cos = Math.cos(item.rotation);
    const sin = Math.sin(item.rotation);
    const toWorld = (lx, ly) => ({
      x: item.x + lx * cos - ly * sin,
      y: item.y + lx * sin + ly * cos
    });
    return {
      trash: toWorld(-half, -half),
      bake: toWorld(half, -half),
      transform: toWorld(half, half)
    };
  }

  hitTestPointOnItem(item, px, py) {
    const dx = px - item.x;
    const dy = py - item.y;
    const cos = Math.cos(-item.rotation);
    const sin = Math.sin(-item.rotation);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const half = (item.baseSize * item.scale) / 2 + 12;
    return Math.abs(lx) <= half && Math.abs(ly) <= half;
  }

  handlePointerDown(px, py) {
    const sel = this.getSelected();
    if (sel) {
      const h = this.getHandlePositions(sel);
      if (Math.hypot(px - h.trash.x, py - h.trash.y) <= HANDLE_RADIUS) {
        this.deleteSelected();
        return true;
      }
      if (Math.hypot(px - h.bake.x, py - h.bake.y) <= HANDLE_RADIUS) {
        this.bakeSticker(sel);
        return true;
      }
      if (Math.hypot(px - h.transform.x, py - h.transform.y) <= HANDLE_RADIUS) {
        this.dragState = {
          mode: 'transform',
          item: sel,
          origDist: Math.max(20, Math.hypot(px - sel.x, py - sel.y)),
          origScale: sel.scale,
          origAngle: Math.atan2(py - sel.y, px - sel.x),
          origRot: sel.rotation,
          mutated: false
        };
        return true;
      }
    }

    // Check items top-to-bottom
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (this.hitTestPointOnItem(item, px, py)) {
        this.selectedId = item.id;
        this.dragState = {
          mode: 'move',
          item,
          startX: px,
          startY: py,
          origX: item.x,
          origY: item.y,
          mutated: false
        };
        this.renderSync();
        return true;
      }
    }

    if (this.selectedId) {
      this.clearSelection();
    }
    return false;
  }

  handlePointerMove(px, py) {
    if (!this.dragState) return;
    const d = this.dragState;
    if (d.mode === 'move') {
      d.item.x = Math.max(20, Math.min(CANVAS_WIDTH - 20, d.origX + (px - d.startX)));
      d.item.y = Math.max(20, Math.min(CANVAS_HEIGHT - 20, d.origY + (py - d.startY)));
      d.mutated = true;
    } else if (d.mode === 'transform') {
      const dist = Math.max(20, Math.hypot(px - d.item.x, py - d.item.y));
      d.item.scale = Math.max(0.35, Math.min(3.0, d.origScale * (dist / d.origDist)));
      const angle = Math.atan2(py - d.item.y, px - d.item.x);
      d.item.rotation = d.origRot + (angle - d.origAngle);
      d.mutated = true;
    }
    this.renderSync();
  }

  handlePointerUp() {
    if (!this.dragState) return false;
    const mutated = this.dragState.mutated;
    this.dragState = null;
    return mutated;
  }

  renderSync() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    for (const item of this.items) {
      const img = this.imgCache.get(item.src);
      if (!img) continue;
      const half = (item.baseSize * item.scale) / 2;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rotation);
      ctx.drawImage(img, -half, -half, half * 2, half * 2);

      if (item.id === this.selectedId) {
        const box = half + 12;
        ctx.strokeStyle = '#219EBC';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(-box, -box, box * 2, box * 2);
        ctx.setLineDash([]);

        this.drawHandle(ctx, -box, -box, '#FB5607', '×'); // Trash
        this.drawHandle(ctx, box, -box, '#2A9D8F', '✓'); // Stamp/Bake
        this.drawHandle(ctx, box, box, '#FFB703', '⤢'); // Resize/Rotate
      }
      ctx.restore();
    }
  }

  async render() {
    for (const item of this.items) {
      await this.getImage(item.src).catch(() => null);
    }
    this.renderSync();
  }

  drawHandle(ctx, x, y, bg, symbol) {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, HANDLE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bg === '#FFB703' ? '#242124' : '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, x, y + 1);
    ctx.restore();
  }

  /**
   * Crops the non-white painted + outlined drawing to a 256x256 transparent PNG sticker.
   */
  createCustomStampDataUrl() {
    const comp = this.stack.exportCompositeCanvas({ includePaint: true, includeStickers: true, includeLineart: true });
    const ctx = comp.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const data = img.data;

    let minX = CANVAS_WIDTH;
    let minY = CANVAS_HEIGHT;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < CANVAS_HEIGHT; y++) {
      for (let x = 0; x < CANVAS_WIDTH; x++) {
        const i = (y * CANVAS_WIDTH + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Treat pure/near-white paper as transparent background
        if (r > 244 && g > 244 && b > 244) {
          data[i + 3] = 0;
        } else {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) return null;
    ctx.putImageData(img, 0, 0);

    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(CANVAS_WIDTH - sx, maxX - minX + pad * 2);
    const sh = Math.min(CANVAS_HEIGHT - sy, maxY - minY + pad * 2);

    const out = document.createElement('canvas');
    out.width = 256;
    out.height = 256;
    const octx = out.getContext('2d');
    const scale = Math.min(236 / sw, 236 / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    octx.drawImage(comp, sx, sy, sw, sh, (256 - dw) / 2, (256 - dh) / 2, dw, dh);
    return out.toDataURL('image/png');
  }

  serialize() {
    return JSON.stringify(this.items);
  }

  async restore(jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr || '[]');
      this.items = Array.isArray(parsed) ? parsed : [];
    } catch {
      this.items = [];
    }
    this.selectedId = null;
    await this.render();
  }
}
