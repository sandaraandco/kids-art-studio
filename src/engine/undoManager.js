/**
 * 25-step compressed PNG Blob Undo/Redo ring buffer (~4-10 MB RAM on SM-T580).
 * Captures paintCanvas, optional lineartCanvas (only when Outline Pen / page changes),
 * and serialized sticker list.
 */
export class UndoManager {
  constructor(canvasStack, stickerLayer, { maxSteps = 25, onChange = null } = {}) {
    this.stack = canvasStack;
    this.stickers = stickerLayer;
    this.maxSteps = maxSteps;
    this.onChange = onChange;
    this.history = [];
    this.cursor = -1;
    this.pending = Promise.resolve();
  }

  canUndo() {
    return this.cursor > 0;
  }

  canRedo() {
    return this.cursor >= 0 && this.cursor < this.history.length - 1;
  }

  notify() {
    if (this.onChange) {
      this.onChange({ canUndo: this.canUndo(), canRedo: this.canRedo() });
    }
  }

  async captureSnapshot(includeLineart = false) {
    const paintBlob = await this.stack.canvasToPngBlob(this.stack.paintCanvas);
    const lineartBlob = includeLineart ? await this.stack.canvasToPngBlob(this.stack.lineartCanvas) : null;
    const stickersJson = this.stickers ? this.stickers.serialize() : '[]';
    return { paintBlob, lineartBlob, stickersJson };
  }

  async pushSnapshot(includeLineart = false) {
    this.pending = this.pending.then(async () => {
      const snap = await this.captureSnapshot(includeLineart);
      if (this.cursor < this.history.length - 1) {
        this.history = this.history.slice(0, this.cursor + 1);
      }
      this.history.push(snap);
      if (this.history.length > this.maxSteps) {
        this.history.shift();
      }
      this.cursor = this.history.length - 1;
      this.notify();
    });
    return this.pending;
  }

  async resetWithInitialSnapshot() {
    this.history = [];
    this.cursor = -1;
    await this.pushSnapshot(true);
  }

  async applySnapshot(snap) {
    if (!snap) return;
    await this.stack.loadBlobToCanvas(snap.paintBlob, this.stack.paintCtx);
    if (snap.lineartBlob) {
      await this.stack.loadBlobToCanvas(snap.lineartBlob, this.stack.lineartCtx);
      this.stack.refreshLineartCache();
    }
    if (this.stickers && snap.stickersJson !== undefined) {
      await this.stickers.restore(snap.stickersJson);
    }
  }

  async undo() {
    if (!this.canUndo()) return false;
    this.cursor--;
    const target = this.history[this.cursor];
    // Find nearest prior lineart snapshot if current step didn't store lineart
    if (!target.lineartBlob) {
      for (let i = this.cursor; i >= 0; i--) {
        if (this.history[i].lineartBlob) {
          await this.stack.loadBlobToCanvas(this.history[i].lineartBlob, this.stack.lineartCtx);
          this.stack.refreshLineartCache();
          break;
        }
      }
    }
    await this.applySnapshot(target);
    this.notify();
    return true;
  }

  async redo() {
    if (!this.canRedo()) return false;
    this.cursor++;
    await this.applySnapshot(this.history[this.cursor]);
    this.notify();
    return true;
  }
}
