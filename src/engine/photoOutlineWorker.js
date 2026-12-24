/**
 * Pure $0 offline photo-to-colorable-outline processor.
 * Runs inside a Web Worker in production and is directly unit-testable in Node.
 */

function boxBlurHorizontal(src, dst, w, h, r) {
  const win = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cx = Math.max(0, Math.min(w - 1, k));
      sum += src[row + cx];
    }
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum / win;
      const outX = Math.max(0, x - r);
      const inX = Math.min(w - 1, x + r + 1);
      sum += src[row + inX] - src[row + outX];
    }
  }
}

function boxBlurVertical(src, dst, w, h, r) {
  const win = r * 2 + 1;
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cy = Math.max(0, Math.min(h - 1, k));
      sum += src[cy * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / win;
      const outY = Math.max(0, y - r);
      const inY = Math.min(h - 1, y + r + 1);
      sum += src[inY * w + x] - src[outY * w + x];
    }
  }
}

function gaussianApprox(src, w, h, radius) {
  if (radius <= 0) return new Float32Array(src);
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  boxBlurHorizontal(src, tmp, w, h, radius);
  boxBlurVertical(tmp, out, w, h, radius);
  return out;
}

function despeckleBinary(mask, w, h, minArea = 18) {
  const total = w * h;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const comp = new Int32Array(total);

  for (let i = 0; i < total; i++) {
    if (!mask[i] || seen[i]) continue;
    let qHead = 0;
    let qTail = 0;
    let compLen = 0;
    queue[qTail++] = i;
    seen[i] = 1;

    while (qHead < qTail) {
      const idx = queue[qHead++];
      comp[compLen++] = idx;
      const x = idx % w;
      const y = (idx / w) | 0;

      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < w - 1 ? idx + 1 : -1,
        y > 0 ? idx - w : -1,
        y < h - 1 ? idx + w : -1
      ];
      for (const n of neighbors) {
        if (n >= 0 && mask[n] && !seen[n]) {
          seen[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    if (compLen < minArea) {
      for (let k = 0; k < compLen; k++) {
        mask[comp[k]] = 0;
      }
    }
  }
}

function dilateBinary(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      if (
        mask[idx] ||
        mask[idx - 1] ||
        mask[idx + 1] ||
        mask[idx - w] ||
        mask[idx + w] ||
        mask[idx - w - 1] ||
        mask[idx - w + 1] ||
        mask[idx + w - 1] ||
        mask[idx + w + 1]
      ) {
        out[idx] = 1;
      }
    }
  }
  return out;
}

export function convertRgbaToOutline(rgba, width, height, {
  preset = 'toy',
  detail = 'medium',
  boldness = 'medium'
} = {}) {
  const total = width * height;
  const lum = new Float32Array(total);
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    // Composite against white paper before thresholding
    const r = rgba[p] * a + 255 * (1 - a);
    const g = rgba[p + 1] * a + 255 * (1 - a);
    const b = rgba[p + 2] * a + 255 * (1 - a);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  let binary = new Uint8Array(total);

  if (preset === 'clean') {
    // Existing black-and-white coloring sheet: strip light paper, keep crisp dark strokes
    const cutoff = detail === 'simple' ? 165 : detail === 'rich' ? 215 : 192;
    for (let i = 0; i < total; i++) {
      if (lum[i] < cutoff) binary[i] = 1;
    }
    if (boldness === 'chunky') {
      binary = dilateBinary(binary, width, height);
    }
  } else {
    const rSmall = preset === 'toy' ? 2 : preset === 'person' ? 1 : 1;
    const rLarge = preset === 'toy' ? 6 : preset === 'person' ? 4 : 3;
    const blurA = gaussianApprox(lum, width, height, rSmall);
    const blurB = gaussianApprox(lum, width, height, rLarge);

    const threshMap = { simple: 9.5, medium: 6.2, rich: 3.8 };
    const thresh = threshMap[detail] ?? 6.2;

    for (let i = 0; i < total; i++) {
      if (blurB[i] - blurA[i] > thresh) {
        binary[i] = 1;
      }
    }

    despeckleBinary(binary, width, height, preset === 'toy' ? 26 : 16);

    // Morphological gap-closer so paint bucket and Stay-in-Lines Lock stay sealed
    binary = dilateBinary(binary, width, height);
    if (boldness === 'chunky') {
      binary = dilateBinary(binary, width, height);
    }
  }

  const out = new Uint8ClampedArray(total * 4);
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    if (binary[i]) {
      out[p] = 26;
      out[p + 1] = 26;
      out[p + 2] = 26;
      out[p + 3] = 255;
    } else {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
    }
  }
  return out;
}

if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (event) => {
    const { buffer, width, height, preset, detail, boldness, jobId } = event.data;
    const rgba = new Uint8ClampedArray(buffer);
    const out = convertRgbaToOutline(rgba, width, height, { preset, detail, boldness });
    self.postMessage({ jobId, width, height, buffer: out.buffer }, [out.buffer]);
  };
}
