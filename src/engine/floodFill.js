import { isLineartWallPixel } from './regionLock.js';

export function hexToAbgr32(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/**
 * Iterative O(N) typed-array scanline flood fill with anti-alias halo removal.
 */
export function scanlineFloodFill({
  paintPixels32,
  lineartPixels32,
  width,
  height,
  startX,
  startY,
  fillHex,
  tolerance = 54,
  visited
}) {
  const sx = Math.max(0, Math.min(width - 1, startX | 0));
  const sy = Math.max(0, Math.min(height - 1, startY | 0));
  const seedIdx = sy * width + sx;

  if (lineartPixels32 && isLineartWallPixel(lineartPixels32[seedIdx])) {
    return { changed: false, filledCount: 0 };
  }

  const fillAbgr32 = hexToAbgr32(fillHex);
  const seedColor = paintPixels32[seedIdx];
  if (seedColor === fillAbgr32) {
    return { changed: false, filledCount: 0 };
  }

  const sr = seedColor & 0xff;
  const sg = (seedColor >>> 8) & 0xff;
  const sb = (seedColor >>> 16) & 0xff;

  const canFill = (idx) => {
    if (visited[idx]) return false;
    if (lineartPixels32 && isLineartWallPixel(lineartPixels32[idx])) return false;
    const c = paintPixels32[idx];
    if (c === seedColor) return true;
    const dr = Math.abs((c & 0xff) - sr);
    const dg = Math.abs(((c >>> 8) & 0xff) - sg);
    const db = Math.abs(((c >>> 16) & 0xff) - sb);
    return (dr + dg + db) <= tolerance;
  };

  visited.fill(0);
  const stack = [sx, sy];
  let filledCount = 0;

  while (stack.length > 0) {
    const y = stack.pop();
    const x = stack.pop();
    const row = y * width;

    if (!canFill(row + x)) continue;

    let lx = x;
    while (lx > 0 && canFill(row + lx - 1)) lx--;

    let rx = x;
    while (rx < width - 1 && canFill(row + rx + 1)) rx++;

    let spanUp = false;
    let spanDn = false;

    for (let cx = lx; cx <= rx; cx++) {
      const idx = row + cx;
      visited[idx] = 1;
      paintPixels32[idx] = fillAbgr32;
      filledCount++;

      if (y > 0) {
        const upValid = canFill(idx - width);
        if (!spanUp && upValid) {
          stack.push(cx, y - 1);
          spanUp = true;
        } else if (spanUp && !upValid) {
          spanUp = false;
        }
      }

      if (y < height - 1) {
        const dnValid = canFill(idx + width);
        if (!spanDn && dnValid) {
          stack.push(cx, y + 1);
          spanDn = true;
        } else if (spanDn && !dnValid) {
          spanDn = false;
        }
      }
    }
  }

  // 1px soft anti-alias bleed right beneath semi-transparent outline edges
  if (filledCount > 0 && lineartPixels32) {
    for (let py = 1; py < height - 1; py++) {
      const row = py * width;
      for (let px = 1; px < width - 1; px++) {
        const idx = row + px;
        if (visited[idx]) continue;
        const alpha = (lineartPixels32[idx] >>> 24) & 0xff;
        if (alpha > 0 && (visited[idx - 1] || visited[idx + 1] || visited[idx - width] || visited[idx + width])) {
          paintPixels32[idx] = fillAbgr32;
        }
      }
    }
  }

  return { changed: filledCount > 0, filledCount };
}

export class FloodFillTool {
  constructor(canvasStack) {
    this.stack = canvasStack;
    this.visited = new Uint8Array(canvasStack.paintCanvas.width * canvasStack.paintCanvas.height);
  }

  fillAt(x, y, fillHex) {
    const w = this.stack.paintCanvas.width;
    const h = this.stack.paintCanvas.height;
    const img = this.stack.paintCtx.getImageData(0, 0, w, h);
    const pixels32 = new Uint32Array(img.data.buffer);
    const res = scanlineFloodFill({
      paintPixels32: pixels32,
      lineartPixels32: this.stack.hasLineart ? this.stack.lineartPixels32 : null,
      width: w,
      height: h,
      startX: x,
      startY: y,
      fillHex,
      visited: this.visited
    });
    if (res.changed) {
      this.stack.paintCtx.putImageData(img, 0, 0);
    }
    return res.changed;
  }
}
