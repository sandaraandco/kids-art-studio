import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../engine/canvasStack.js';

export class PhotoWizardModal {
  constructor({ onApplyLineart, onPrintOutline, sfx }) {
    this.dialog = document.getElementById('photoDialog');
    this.fileInput = document.getElementById('photoFileInput');
    this.previewCanvas = document.getElementById('photoPreviewCanvas');
    this.previewCtx = this.previewCanvas.getContext('2d');
    this.btnSpeckle = document.getElementById('btnPhotoSpeckle');
    this.btnApply = document.getElementById('btnPhotoApply');
    this.btnPrint = document.getElementById('btnPhotoPrint');

    this.onApplyLineart = onApplyLineart;
    this.onPrintOutline = onPrintOutline;
    this.sfx = sfx;

    this.preset = 'toy';
    this.detail = 'medium';
    this.boldness = 'medium';
    this.speckleMode = false;
    this.erasing = false;
    this.sourceRgba = null; // Downscaled 1200x900 Uint8ClampedArray
    this.currentOutline = null; // ImageData
    this.jobId = 0;
    this.worker = null;

    this.bind();
  }

  ensureWorker() {
    if (!this.worker) {
      this.worker = new Worker('./src/engine/photoOutlineWorker.js', { type: 'module' });
      this.worker.onmessage = (e) => {
        const { jobId, width, height, buffer } = e.data;
        if (jobId !== this.jobId) return;
        const pixels = new Uint8ClampedArray(buffer);
        this.currentOutline = new ImageData(pixels, width, height);
        this.renderPreview();
        this.btnApply.disabled = false;
        this.btnPrint.disabled = false;
      };
    }
    return this.worker;
  }

  bind() {
    this.fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this.loadFile(file);
      this.fileInput.value = '';
    });

    document.querySelectorAll('.photo-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.preset = btn.dataset.preset;
        document.querySelectorAll('.photo-preset-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        this.sfx.swatchTap();
        this.reprocess();
      });
    });

    document.querySelectorAll('.photo-detail-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.detail = btn.dataset.detail;
        document.querySelectorAll('.photo-detail-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        this.sfx.swatchTap();
        this.reprocess();
      });
    });

    document.querySelectorAll('.photo-bold-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.boldness = btn.dataset.bold;
        document.querySelectorAll('.photo-bold-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        this.sfx.swatchTap();
        this.reprocess();
      });
    });

    this.btnSpeckle.addEventListener('click', () => {
      this.speckleMode = !this.speckleMode;
      this.btnSpeckle.setAttribute('aria-pressed', String(this.speckleMode));
    });

    const eraseAt = (e) => {
      if (!this.speckleMode || !this.currentOutline) return;
      const rect = this.previewCanvas.getBoundingClientRect();
      const cx = Math.round(((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH);
      const cy = Math.round(((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT);
      const rad = 24;
      const data = this.currentOutline.data;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && x < CANVAS_WIDTH && y >= 0 && y < CANVAS_HEIGHT) {
            const i = (y * CANVAS_WIDTH + x) * 4;
            data[i + 3] = 0;
          }
        }
      }
      this.renderPreview();
    };

    this.previewCanvas.addEventListener('pointerdown', (e) => {
      if (!this.speckleMode) return;
      this.erasing = true;
      this.previewCanvas.setPointerCapture(e.pointerId);
      eraseAt(e);
    });
    this.previewCanvas.addEventListener('pointermove', (e) => {
      if (this.erasing) eraseAt(e);
    });
    this.previewCanvas.addEventListener('pointerup', () => { this.erasing = false; });
    this.previewCanvas.addEventListener('pointercancel', () => { this.erasing = false; });

    this.btnApply.addEventListener('click', () => {
      if (!this.currentOutline) return;
      this.sfx.sparkle();
      const result = this.currentOutline;
      this.releaseBuffers();
      this.dialog.close();
      this.onApplyLineart(result);
    });

    this.btnPrint.addEventListener('click', () => {
      if (!this.currentOutline) return;
      const tmp = document.createElement('canvas');
      tmp.width = CANVAS_WIDTH;
      tmp.height = CANVAS_HEIGHT;
      const ctx = tmp.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      const fg = document.createElement('canvas');
      fg.width = CANVAS_WIDTH;
      fg.height = CANVAS_HEIGHT;
      fg.getContext('2d').putImageData(this.currentOutline, 0, 0);
      ctx.drawImage(fg, 0, 0);
      this.onPrintOutline(tmp.toDataURL('image/png'));
    });

    this.dialog.addEventListener('close', () => {
      this.speckleMode = false;
      this.btnSpeckle.setAttribute('aria-pressed', 'false');
    });
  }

  open(preloadedFile = null) {
    this.previewCtx.fillStyle = '#FFFFFF';
    this.previewCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (!this.currentOutline) {
      this.previewCtx.fillStyle = '#5C5552';
      this.previewCtx.font = 'bold 34px sans-serif';
      this.previewCtx.textAlign = 'center';
      this.previewCtx.fillText('Tap "Pick Picture" to turn a photo into coloring lines!', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
      this.btnApply.disabled = true;
      this.btnPrint.disabled = true;
    }
    this.dialog.showModal();
    if (preloadedFile) this.loadFile(preloadedFile);
  }

  async loadFile(file) {
    // 2 GB RAM guard: scale image to fit inside 1200x900 before extracting RGBA buffer
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      return;
    }
    const off = document.createElement('canvas');
    off.width = CANVAS_WIDTH;
    off.height = CANVAS_HEIGHT;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const scale = Math.min(CANVAS_WIDTH / bmp.width, CANVAS_HEIGHT / bmp.height);
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const x = Math.round((CANVAS_WIDTH - w) / 2);
    const y = Math.round((CANVAS_HEIGHT - h) / 2);
    ctx.drawImage(bmp, x, y, w, h);
    bmp.close();

    this.sourceRgba = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT).data;
    this.reprocess();
  }

  reprocess() {
    if (!this.sourceRgba) return;
    this.jobId++;
    const copy = new Uint8ClampedArray(this.sourceRgba);
    this.ensureWorker().postMessage({
      jobId: this.jobId,
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      preset: this.preset,
      detail: this.detail,
      boldness: this.boldness,
      buffer: copy.buffer
    }, [copy.buffer]);
  }

  renderPreview() {
    if (!this.currentOutline) return;
    this.previewCtx.fillStyle = '#FFFFFF';
    this.previewCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const tmp = document.createElement('canvas');
    tmp.width = CANVAS_WIDTH;
    tmp.height = CANVAS_HEIGHT;
    tmp.getContext('2d').putImageData(this.currentOutline, 0, 0);
    this.previewCtx.drawImage(tmp, 0, 0);
  }

  releaseBuffers() {
    this.sourceRgba = null;
    this.currentOutline = null;
  }
}
