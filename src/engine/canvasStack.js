export const CANVAS_WIDTH = 1200;
export const CANVAS_HEIGHT = 900;

/**
 * Manages the 4-layer studio canvas stack (+ offscreen region mask & confetti overlay)
 * aligned at a fixed 1200x900 logical resolution for 2 GB RAM safety.
 */
export class CanvasStack {
  constructor() {
    this.paintCanvas = document.getElementById('paintCanvas');
    this.scratchCanvas = document.getElementById('strokeScratchCanvas');
    this.stickerCanvas = document.getElementById('stickerCanvas');
    this.lineartCanvas = document.getElementById('lineartCanvas');
    this.confettiCanvas = document.getElementById('confettiCanvas');

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = CANVAS_WIDTH;
    this.maskCanvas.height = CANVAS_HEIGHT;

    this.paintCtx = this.paintCanvas.getContext('2d', { willReadFrequently: true });
    this.scratchCtx = this.scratchCanvas.getContext('2d');
    this.stickerCtx = this.stickerCanvas.getContext('2d');
    this.lineartCtx = this.lineartCanvas.getContext('2d', { willReadFrequently: true });
    this.maskCtx = this.maskCanvas.getContext('2d');

    // Cached pixel buffer for #lineartCanvas so pointerdown regionLock / floodFill is zero-alloc
    this.lineartPixels32 = new Uint32Array(CANVAS_WIDTH * CANVAS_HEIGHT);
    this.hasLineart = false;
    this.traceOpacityMode = '100';

    this.clearPaintToWhite();
  }

  clearPaintToWhite() {
    this.paintCtx.save();
    this.paintCtx.globalCompositeOperation = 'source-over';
    this.paintCtx.fillStyle = '#FFFFFF';
    this.paintCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.paintCtx.restore();
  }

  clearScratch() {
    this.scratchCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  clearLineart() {
    this.lineartCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.refreshLineartCache();
  }

  refreshLineartCache() {
    const img = this.lineartCtx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const src32 = new Uint32Array(img.data.buffer);
    this.lineartPixels32.set(src32);
    let anyInk = false;
    for (let i = 0; i < src32.length; i += 8) {
      if ((src32[i] >>> 24) > 20) {
        anyInk = true;
        break;
      }
    }
    this.hasLineart = anyInk;
  }

  setTraceOpacityMode(mode) {
    this.traceOpacityMode = mode;
    const map = { '100': '1', '50': '0.5', '25': '0.25', '0': '0' };
    this.lineartCanvas.style.opacity = map[mode] ?? '1';
  }

  /**
   * Loads an SVG URL or ImageBitmap/HTMLImageElement cleanly onto #lineartCanvas
   * scaled proportionally inside 1200x900 with pure transparent background.
   */
  async loadLineartFromUrl(url) {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(`Failed to load lineart: ${url}`));
      img.src = url;
    });
    this.lineartCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const scale = Math.min(CANVAS_WIDTH / (img.naturalWidth || CANVAS_WIDTH), CANVAS_HEIGHT / (img.naturalHeight || CANVAS_HEIGHT));
    const w = Math.round((img.naturalWidth || CANVAS_WIDTH) * scale);
    const h = Math.round((img.naturalHeight || CANVAS_HEIGHT) * scale);
    const x = Math.round((CANVAS_WIDTH - w) / 2);
    const y = Math.round((CANVAS_HEIGHT - h) / 2);
    this.lineartCtx.drawImage(img, x, y, w, h);
    this.refreshLineartCache();
  }

  loadLineartImageData(imageData) {
    this.lineartCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.lineartCtx.putImageData(imageData, 0, 0);
    this.refreshLineartCache();
  }

  async loadBlobToCanvas(blob, targetCtx) {
    const bmp = await createImageBitmap(blob);
    targetCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    targetCtx.drawImage(bmp, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    bmp.close();
  }

  async canvasToPngBlob(canvas) {
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }

  /**
   * Produces a flattened composite canvas for PNG export, thumbnails, or printing.
   */
  exportCompositeCanvas({ includePaint = true, includeStickers = true, includeLineart = true } = {}) {
    const out = document.createElement('canvas');
    out.width = CANVAS_WIDTH;
    out.height = CANVAS_HEIGHT;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (includePaint) ctx.drawImage(this.paintCanvas, 0, 0);
    if (includeStickers) ctx.drawImage(this.stickerCanvas, 0, 0);
    if (includeLineart) ctx.drawImage(this.lineartCanvas, 0, 0);
    return out;
  }

  makeThumbnailDataUrl(width = 240, height = 180) {
    const comp = this.exportCompositeCanvas();
    const thumb = document.createElement('canvas');
    thumb.width = width;
    thumb.height = height;
    const ctx = thumb.getContext('2d');
    ctx.drawImage(comp, 0, 0, width, height);
    return thumb.toDataURL('image/jpeg', 0.78);
  }
}
