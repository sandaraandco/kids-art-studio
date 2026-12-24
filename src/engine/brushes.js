import { getStroke } from '../../vendor/perfect-freehand.esm.js';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from './canvasStack.js';

export const BRUSH_SIZES = {
  s: 12,
  m: 24,
  l: 44
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawSparkleStar(ctx, cx, cy, outerR, color) {
  const innerR = outerR * 0.36;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export function getSymmetryPoints(x, y, fold = 4) {
  const cx = CANVAS_WIDTH / 2;
  const cy = CANVAS_HEIGHT / 2;
  const dx = x - cx;
  const dy = y - cy;

  if (fold === 2) {
    return [
      [x, y],
      [cx - dx, y]
    ];
  }
  if (fold === 4) {
    return [
      [x, y],
      [cx - dx, y],
      [x, cy - dy],
      [cx - dx, cy - dy]
    ];
  }
  const pts = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    pts.push([cx + rx, cy + ry]);
    pts.push([cx - rx, cy + ry]);
  }
  return pts;
}

function computePointsBbox(points, pad) {
  let minX = points[0][0];
  let minY = points[0][1];
  let maxX = minX;
  let maxY = minY;
  for (let i = 1; i < points.length; i++) {
    const x = points[i][0];
    const y = points[i][1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    x: minX - pad,
    y: minY - pad,
    w: maxX - minX + pad * 2,
    h: maxY - minY + pad * 2
  };
}

function traceSmoothPolyline(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) {
    ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1);
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev[0] + curr[0]) / 2;
    const my = (prev[1] + curr[1]) / 2;
    ctx.quadraticCurveTo(prev[0], prev[1], mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}

export function renderFreehandPolygon(ctx, points, size, color, { thinning = 0.3 } = {}) {
  if (!points.length) return null;
  const outline = getStroke(points, {
    size,
    thinning,
    smoothing: 0.65,
    streamline: 0.5,
    simulatePressure: true,
    last: true
  });
  if (!outline.length) return null;

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    ctx.lineTo(outline[i][0], outline[i][1]);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return computePointsBbox(outline, 4);
}

export function renderGlowStroke(ctx, points, size, color) {
  if (!points.length) return null;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.shadowColor = color;
  ctx.shadowBlur = Math.max(18, size * 0.95);
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 1.15;
  traceSmoothPolyline(ctx, points);
  ctx.stroke();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.68;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(3, size * 0.36);
  traceSmoothPolyline(ctx, points);
  ctx.stroke();
  ctx.restore();

  return computePointsBbox(points, size + 32);
}

/**
 * Unified deterministic full-stroke renderer for ALL 8 studio brushes.
 * Eliminates incremental-segment GPU compositing glitches and random flicker.
 */
export function renderFullStroke(ctx, {
  tool,
  points,
  size,
  color,
  symmetryFold = 4,
  seed = 1337
}) {
  if (!points.length) return null;

  if (tool === 'marker') {
    return renderFreehandPolygon(ctx, points, size, color, { thinning: 0.32 });
  }
  if (tool === 'outline') {
    return renderFreehandPolygon(ctx, points, Math.max(6, size * 0.45), '#1A1A1A', { thinning: 0.15 });
  }
  if (tool === 'glow') {
    return renderGlowStroke(ctx, points, size, color);
  }
  if (tool === 'eraser') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = size * 1.25;
    traceSmoothPolyline(ctx, points);
    ctx.stroke();
    ctx.restore();
    return computePointsBbox(points, size * 0.8 + 8);
  }
  if (tool === 'symmetry') {
    const arms = Array.from({ length: symmetryFold === 2 ? 2 : symmetryFold === 4 ? 4 : 8 }, () => []);
    for (const [px, py] of points) {
      const sym = getSymmetryPoints(px, py, symmetryFold);
      for (let k = 0; k < sym.length; k++) {
        arms[k].push(sym[k]);
      }
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    for (const armPts of arms) {
      traceSmoothPolyline(ctx, armPts);
      ctx.stroke();
    }
    ctx.restore();
    return { x: 0, y: 0, w: CANVAS_WIDTH, h: CANVAS_HEIGHT };
  }
  if (tool === 'rainbow') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    if (points.length === 1) {
      ctx.fillStyle = 'hsl(0, 92%, 54%)';
      ctx.beginPath();
      ctx.arc(points[0][0], points[0][1], size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      let arcDist = 0;
      for (let i = 1; i < points.length; i++) {
        const x0 = points[i - 1][0];
        const y0 = points[i - 1][1];
        const x1 = points[i][0];
        const y1 = points[i][1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dist = Math.hypot(dx, dy);
        const subSteps = Math.max(1, Math.ceil(dist / 6));
        let px = x0;
        let py = y0;
        for (let s = 1; s <= subSteps; s++) {
          const t = s / subSteps;
          const nx = x0 + dx * t;
          const ny = y0 + dy * t;
          const curArc = arcDist + dist * t;
          const hue = Math.round((curArc * 2.2) % 360);
          ctx.strokeStyle = `hsl(${hue}, 92%, 54%)`;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nx, ny);
          ctx.stroke();
          px = nx;
          py = ny;
        }
        arcDist += dist;
      }
    }
    ctx.restore();
    return computePointsBbox(points, size * 0.6 + 8);
  }
  if (tool === 'crayon') {
    const rand = mulberry32(seed);
    const radius = size * 0.52;
    const grainSize = Math.max(2.6, size * 0.14);
    const dotsPerStep = Math.max(10, Math.round(size * 0.85));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = size * 0.72;
    traceSmoothPolyline(ctx, points);
    ctx.stroke();

    ctx.fillStyle = color;
    const stampDabs = (bx, by) => {
      for (let d = 0; d < dotsPerStep; d++) {
        const angle = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * radius;
        const px = bx + Math.cos(angle) * r;
        const py = by + Math.sin(angle) * r;
        ctx.globalAlpha = 0.42 + rand() * 0.48;
        ctx.fillRect(px - grainSize * 0.5, py - grainSize * 0.5, grainSize, grainSize);
      }
    };

    stampDabs(points[0][0], points[0][1]);
    let carry = 0;
    const stepLen = 4;
    for (let i = 1; i < points.length; i++) {
      const x0 = points[i - 1][0];
      const y0 = points[i - 1][1];
      const dx = points[i][0] - x0;
      const dy = points[i][1] - y0;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.01) continue;
      let pos = stepLen - carry;
      while (pos <= dist) {
        const t = pos / dist;
        stampDabs(x0 + dx * t, y0 + dy * t);
        pos += stepLen;
      }
      carry = dist - (pos - stepLen);
    }
    ctx.restore();
    return computePointsBbox(points, radius + grainSize + 8);
  }
  if (tool === 'glitter') {
    const rand = mulberry32(seed);
    const radius = size * 0.5;
    const spacing = Math.max(14, size * 0.65);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = size * 0.75;
    traceSmoothPolyline(ctx, points);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const stampCluster = (bx, by) => {
      const spread = radius * 1.15;
      for (let k = 0; k < 2; k++) {
        const hue = Math.floor(rand() * 360);
        const starColor = rand() > 0.25 ? `hsl(${hue}, 95%, 62%)` : color;
        const ox = (rand() - 0.5) * spread * 2;
        const oy = (rand() - 0.5) * spread * 2;
        const starR = Math.max(5, radius * (0.38 + rand() * 0.48));
        drawSparkleStar(ctx, bx + ox, by + oy, starR, starColor);
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bx + (rand() - 0.5) * spread, by + (rand() - 0.5) * spread, Math.max(2, radius * 0.18), 0, Math.PI * 2);
      ctx.fill();
    };

    stampCluster(points[0][0], points[0][1]);
    let carry = 0;
    for (let i = 1; i < points.length; i++) {
      const x0 = points[i - 1][0];
      const y0 = points[i - 1][1];
      const dx = points[i][0] - x0;
      const dy = points[i][1] - y0;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.01) continue;
      let pos = spacing - carry;
      while (pos <= dist) {
        const t = pos / dist;
        stampCluster(x0 + dx * t, y0 + dy * t);
        pos += spacing;
      }
      carry = dist - (pos - spacing);
    }
    ctx.restore();
    return computePointsBbox(points, size * 1.6 + 14);
  }

  return null;
}
