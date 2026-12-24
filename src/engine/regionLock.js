/**
 * Checks whether an ABGR (little-endian RGBA) pixel on #lineartCanvas acts as an outline wall.
 */
export function isLineartWallPixel(abgr32) {
  const alpha = (abgr32 >>> 24) & 0xff;
  if (alpha <= 80) return false;
  const r = abgr32 & 0xff;
  const g = (abgr32 >>> 8) & 0xff;
  const b = (abgr32 >>> 16) & 0xff;
  const lumWeighted = r * 299 + g * 587 + b * 114;
  return lumWeighted < 140000;
}

/**
 * Builds a single-region binary mask (1 inside closed region, 0 outside)
 * using an iterative scanline flood-fill over pre-allocated typed arrays.
 */
export function buildRegionMask({ lineartPixels32, width, height, startX, startY, outMask, visited, preserveMask = false }) {
  if (!preserveMask) {
    outMask.fill(0);
    visited.fill(0);
  }

  let sx = Math.max(0, Math.min(width - 1, startX | 0));
  let sy = Math.max(0, Math.min(height - 1, startY | 0));

  // If finger touched directly on a black outline, nudge up to 12px in a spiral for an open cell
  if (isLineartWallPixel(lineartPixels32[sy * width + sx])) {
    let found = false;
    for (let rad = 1; rad <= 12 && !found; rad++) {
      for (let dy = -rad; dy <= rad && !found; dy++) {
        for (let dx = -rad; dx <= rad && !found; dx++) {
          const nx = sx + dx;
          const ny = sy + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            if (!isLineartWallPixel(lineartPixels32[ny * width + nx])) {
              sx = nx;
              sy = ny;
              found = true;
            }
          }
        }
      }
    }
    if (!found) return { ok: false, pixelCount: 0 };
  }

  const stack = [sx, sy];
  let count = 0;

  while (stack.length > 0) {
    const y = stack.pop();
    const x = stack.pop();
    const rowOffset = y * width;

    if (visited[rowOffset + x] || isLineartWallPixel(lineartPixels32[rowOffset + x])) {
      continue;
    }

    let lx = x;
    while (lx > 0 && !visited[rowOffset + lx - 1] && !isLineartWallPixel(lineartPixels32[rowOffset + lx - 1])) {
      lx--;
    }

    let rx = x;
    while (rx < width - 1 && !visited[rowOffset + rx + 1] && !isLineartWallPixel(lineartPixels32[rowOffset + rx + 1])) {
      rx++;
    }

    let spanAbove = false;
    let spanBelow = false;

    for (let cx = lx; cx <= rx; cx++) {
      const idx = rowOffset + cx;
      visited[idx] = 1;
      outMask[idx] = 1;
      count++;

      if (y > 0) {
        const upIdx = idx - width;
        const upValid = !visited[upIdx] && !isLineartWallPixel(lineartPixels32[upIdx]);
        if (!spanAbove && upValid) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upValid) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const dnIdx = idx + width;
        const dnValid = !visited[dnIdx] && !isLineartWallPixel(lineartPixels32[dnIdx]);
        if (!spanBelow && dnValid) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !dnValid) {
          spanBelow = false;
        }
      }
    }
  }

  return { ok: count > 0, pixelCount: count };
}

/**
 * Reusable canvas wrapper that allocates typed mask buffers once for 2 GB RAM efficiency.
 */
export class RegionLockController {
  constructor(canvasStack) {
    this.stack = canvasStack;
    const total = canvasStack.paintCanvas.width * canvasStack.paintCanvas.height;
    this.width = canvasStack.paintCanvas.width;
    this.height = canvasStack.paintCanvas.height;
    this.maskBuf = new Uint8Array(total);
    this.visitedBuf = new Uint8Array(total);
    this.maskImageData = canvasStack.maskCtx.createImageData(this.width, this.height);
    this.maskPixels32 = new Uint32Array(this.maskImageData.data.buffer);
    this.active = false;
  }

  prepareAt(x, y) {
    return this.prepareAtPoints([[x, y]]);
  }

  prepareAtPoints(seedPoints) {
    if (!this.stack.hasLineart) {
      this.active = false;
      return false;
    }

    this.maskBuf.fill(0);
    this.visitedBuf.fill(0);
    let totalPixels = 0;

    for (const [sx, sy] of seedPoints) {
      const res = buildRegionMask({
        lineartPixels32: this.stack.lineartPixels32,
        width: this.width,
        height: this.height,
        startX: sx,
        startY: sy,
        outMask: this.maskBuf,
        visited: this.visitedBuf,
        preserveMask: true
      });
      if (res.ok) totalPixels += res.pixelCount;
    }

    if (totalPixels === 0) {
      this.active = false;
      return false;
    }

    const mask32 = this.maskPixels32;
    const src = this.maskBuf;
    // Allow 1px anti-alias bleed under translucent outline edges so zero white halos appear
    const w = this.width;
    const h = this.height;
    const lines = this.stack.lineartPixels32;

    for (let i = 0; i < src.length; i++) {
      if (src[i]) {
        mask32[i] = 0xFFFFFFFF;
      } else {
        mask32[i] = 0;
      }
    }

    for (let py = 1; py < h - 1; py++) {
      const row = py * w;
      for (let px = 1; px < w - 1; px++) {
        const idx = row + px;
        if (src[idx]) continue;
        const alpha = (lines[idx] >>> 24) & 0xff;
        if (alpha > 0 && (src[idx - 1] || src[idx + 1] || src[idx - w] || src[idx + w])) {
          mask32[idx] = 0xFFFFFFFF;
        }
      }
    }

    this.stack.maskCtx.putImageData(this.maskImageData, 0, 0);
    this.active = true;
    return true;
  }

  applyToDirtyRect(_dirtyX, _dirtyY, _dirtyW, _dirtyH) {
    if (!this.active) return;
    const ctx = this.stack.scratchCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(this.stack.maskCanvas, 0, 0);
    ctx.restore();
  }
}
