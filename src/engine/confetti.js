const COLORS = ['#FF595E', '#FFCA3A', '#8AC926', '#1982C4', '#9B5DE5', '#FF99C8'];

/**
 * Lightweight 60fps burst confetti celebration rendered on #confettiCanvas.
 */
export function launchConfetti(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const particles = Array.from({ length: 65 }, () => ({
    x: w * 0.5 + (Math.random() - 0.5) * 260,
    y: h * 0.45 + (Math.random() - 0.5) * 80,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 10,
    size: 8 + Math.random() * 10,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
    color: COLORS[Math.floor(Math.random() * COLORS.length)]
  }));

  let frame = 0;
  const maxFrames = 65;

  function step() {
    ctx.clearRect(0, 0, w, h);
    frame++;
    const alpha = Math.max(0, 1 - frame / maxFrames);
    ctx.globalAlpha = alpha;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.42;
      p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (frame < maxFrames) {
      requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }

  requestAnimationFrame(step);
}
