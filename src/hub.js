// Animated Proteus preview on the Warehouse Go card.
import { drawRobot } from './warehouse/render.js';

const c = document.getElementById('hub-robot');
if (c) {
  const size = 96;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  c.width = c.height = size * dpr;
  const ctx = c.getContext('2d');
  const loop = (ms) => {
    const t = ms / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawRobot(ctx, size / 2, size / 2, 62, -Math.PI / 2 + Math.sin(t) * 0.4, { time: t, cart: true });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
