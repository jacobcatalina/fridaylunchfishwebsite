/**
 * Canvas drawing for Warehouse Go. Everything is drawn procedurally (no image
 * assets). Coordinates: `view` = { cell, ox, oy } maps grid cells to pixels.
 */
import { WALL, RESTRICTED } from './sim.js';

export const COLORS = {
  lime: '#9be22d',
  limeDark: '#6fa516',
  black: '#1b1d21',
  floor: '#d5d8dc',
  floorLine: '#c3c7cc',
  blue: '#2f8fe0',
  cartBlue: '#3aa0f0',
  red: '#ff4d4d',
  orange: '#ff9f1a',
  path: '#7cc41f',
};

const TAU = Math.PI * 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const center = (view, c) => ({
  x: view.ox + (c.x + 0.5) * view.cell,
  y: view.oy + (c.y + 0.5) * view.cell,
});
export { center as cellCenter };

/* ------------------------------------------------------------------ */
/* Floor, racks, restricted zones, pickup/drop-off                     */
/* ------------------------------------------------------------------ */

export function drawFloor(ctx, lvl, view, time) {
  const { cell, ox, oy } = view;
  const W = lvl.w * cell;
  const H = lvl.h * cell;

  // concrete
  ctx.fillStyle = COLORS.floor;
  ctx.fillRect(ox, oy, W, H);

  // tile seams
  ctx.strokeStyle = COLORS.floorLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < lvl.w; x++) { ctx.moveTo(ox + x * cell + 0.5, oy); ctx.lineTo(ox + x * cell + 0.5, oy + H); }
  for (let y = 1; y < lvl.h; y++) { ctx.moveTo(ox, oy + y * cell + 0.5); ctx.lineTo(ox + W, oy + y * cell + 0.5); }
  ctx.stroke();

  for (let y = 0; y < lvl.h; y++) {
    for (let x = 0; x < lvl.w; x++) {
      const ch = lvl.cells[y][x];
      if (ch === RESTRICTED) drawRestricted(ctx, ox + x * cell, oy + y * cell, cell);
    }
  }
  for (let y = 0; y < lvl.h; y++) {
    for (let x = 0; x < lvl.w; x++) {
      if (lvl.cells[y][x] === WALL) drawRack(ctx, lvl, x, y, view);
    }
  }

  drawPickup(ctx, center(view, lvl.start), cell);
  drawDropoff(ctx, center(view, lvl.end), cell, time);

  // outer wall
  ctx.strokeStyle = '#3b3f46';
  ctx.lineWidth = Math.max(3, cell * 0.08);
  ctx.strokeRect(ox, oy, W, H);
}

function drawRestricted(ctx, x, y, s) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, s, s);
  ctx.clip();
  ctx.fillStyle = '#f4c31b';
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = '#26282c';
  ctx.lineWidth = s * 0.12;
  for (let i = -s; i < s * 2; i += s * 0.32) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + s, y + s);
    ctx.stroke();
  }
  ctx.restore();
}

function isWall(lvl, x, y) {
  return x >= 0 && y >= 0 && x < lvl.w && y < lvl.h && lvl.cells[y][x] === WALL;
}

function drawRack(ctx, lvl, x, y, view) {
  const s = view.cell;
  const px = view.ox + x * s;
  const py = view.oy + y * s;
  const pad = s * 0.06;
  // extend into neighbouring rack cells so blocks read as one unit
  const l = isWall(lvl, x - 1, y) ? 0 : pad;
  const r = isWall(lvl, x + 1, y) ? 0 : pad;
  const t = isWall(lvl, x, y - 1) ? 0 : pad;
  const b = isWall(lvl, x, y + 1) ? 0 : pad;

  ctx.fillStyle = '#2d3a4f';
  ctx.fillRect(px + l, py + t, s - l - r, s - t - b);

  // orange beams on exposed edges
  ctx.fillStyle = '#ff8a1f';
  const beam = s * 0.07;
  if (t) ctx.fillRect(px + l, py + t, s - l - r, beam);
  if (b) ctx.fillRect(px + l, py + s - b - beam, s - l - r, beam);
  if (l) ctx.fillRect(px + l, py + t, beam, s - t - b);
  if (r) ctx.fillRect(px + s - r - beam, py + t, beam, s - t - b);

  // cardboard boxes (deterministic per cell)
  const seed = (x * 73 + y * 151) % 7;
  const boxes = [
    [0.2, 0.2, 0.32, 0.28], [0.56, 0.22, 0.24, 0.3], [0.22, 0.54, 0.26, 0.26], [0.52, 0.58, 0.28, 0.22],
  ];
  boxes.forEach(([bx, by, bw, bh], i) => {
    if ((seed + i) % 5 === 0) return;
    ctx.fillStyle = (seed + i) % 3 === 0 ? '#c49a62' : '#b5874f';
    ctx.fillRect(px + bx * s, py + by * s, bw * s, bh * s);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(px + (bx + bw / 2 - 0.02) * s, py + by * s, 0.04 * s, bh * s); // tape
  });
}

function drawPickup(ctx, c, s) {
  ctx.save();
  ctx.strokeStyle = '#2aa84a';
  ctx.lineWidth = s * 0.07;
  const h = s * 0.42;
  const k = s * 0.16;
  // corner brackets
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
    ctx.beginPath();
    ctx.moveTo(c.x + sx * h, c.y + sy * (h - k));
    ctx.lineTo(c.x + sx * h, c.y + sy * h);
    ctx.lineTo(c.x + sx * (h - k), c.y + sy * h);
    ctx.stroke();
  });
  ctx.restore();
}

function drawDropoff(ctx, c, s, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.save();
  ctx.fillStyle = `rgba(47, 143, 224, ${0.18 + pulse * 0.2})`;
  ctx.fillRect(c.x - s / 2, c.y - s / 2, s, s);
  ctx.strokeStyle = COLORS.blue;
  ctx.lineWidth = s * 0.08;
  ctx.strokeRect(c.x - s * 0.42, c.y - s * 0.42, s * 0.84, s * 0.84);
  // drop-down arrow icon
  ctx.fillStyle = COLORS.blue;
  ctx.beginPath();
  ctx.moveTo(c.x - s * 0.18, c.y - s * 0.02);
  ctx.lineTo(c.x + s * 0.18, c.y - s * 0.02);
  ctx.lineTo(c.x, c.y + s * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(c.x - s * 0.07, c.y - s * 0.22, s * 0.14, s * 0.22);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Route drawing                                                        */
/* ------------------------------------------------------------------ */

export function drawPath(ctx, path, view, { complete, progress = 0 }) {
  if (path.length < 2) return;
  const pts = path.map((c) => center(view, c));
  const s = view.cell;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // outline
  ctx.strokeStyle = 'rgba(20, 30, 10, 0.35)';
  ctx.lineWidth = s * 0.3;
  strokePts(ctx, pts);

  ctx.strokeStyle = complete ? COLORS.path : 'rgba(124, 196, 31, 0.75)';
  ctx.lineWidth = s * 0.2;
  strokePts(ctx, pts);

  // dashes show direction
  ctx.setLineDash([s * 0.12, s * 0.2]);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = s * 0.06;
  strokePts(ctx, pts);
  ctx.setLineDash([]);

  // already-travelled part fades out during a run
  if (progress > 0) {
    const n = Math.min(pts.length, Math.floor(progress) + 1);
    if (n >= 2) {
      ctx.strokeStyle = 'rgba(213, 216, 220, 0.75)';
      ctx.lineWidth = s * 0.34;
      strokePts(ctx, pts.slice(0, n));
    }
  }

  // end cap
  const end = pts[pts.length - 1];
  ctx.fillStyle = complete ? COLORS.path : '#b8e27a';
  ctx.beginPath();
  ctx.arc(end.x, end.y, s * 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function strokePts(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

/** Faint dotted track showing where a mover patrols. */
export function drawTrack(ctx, mover, view) {
  const s = view.cell;
  ctx.save();
  ctx.fillStyle = mover.kind === 'person' ? 'rgba(255, 140, 0, 0.45)' : 'rgba(255, 60, 60, 0.4)';
  const seen = new Set();
  for (const c of mover.cycle) {
    const k = `${c.x},${c.y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const p = center(view, c);
    ctx.beginPath();
    ctx.arc(p.x, p.y, s * 0.07, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Proteus robot (top-down), facing +x when angle = 0                   */
/* ------------------------------------------------------------------ */

export function drawRobot(ctx, x, y, size, angle, opts = {}) {
  const { cart = false, led = COLORS.lime, glow = 'rgba(120, 255, 90, 0.35)', time = 0, label = '' } = opts;
  const u = size; // body is u x u
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // floor light (Proteus projects light onto the floor)
  const g = ctx.createRadialGradient(u * 0.5, 0, 0, u * 0.5, 0, u * 0.6);
  g.addColorStop(0, glow);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, -u * 0.6, u * 1.2, u * 1.2);

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRect(ctx, -u * 0.48, -u * 0.44, u, u * 0.96, u * 0.2);
  ctx.fill();

  // lime body
  ctx.fillStyle = COLORS.lime;
  roundRect(ctx, -u * 0.5, -u * 0.5, u, u, u * 0.2);
  ctx.fill();

  // perforated vent dots on the front shoulders
  ctx.fillStyle = 'rgba(40, 60, 10, 0.35)';
  const dot = Math.max(0.6, u * 0.012);
  for (const sy of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.arc(u * (0.12 + i * 0.065), sy * u * (0.34 + j * 0.045), dot, 0, TAU);
        ctx.fill();
      }
    }
  }

  // black rear band and side pods
  ctx.fillStyle = COLORS.black;
  roundRect(ctx, -u * 0.5, -u * 0.3, u * 0.12, u * 0.6, u * 0.05);
  ctx.fill();
  ctx.fillRect(-u * 0.12, -u * 0.5, u * 0.2, u * 0.06);
  ctx.fillRect(-u * 0.12, u * 0.44, u * 0.2, u * 0.06);

  // black front bumper
  ctx.beginPath();
  ctx.moveTo(u * 0.3, -u * 0.32);
  ctx.lineTo(u * 0.44, -u * 0.32);
  ctx.quadraticCurveTo(u * 0.52, -u * 0.32, u * 0.52, -u * 0.2);
  ctx.lineTo(u * 0.52, u * 0.2);
  ctx.quadraticCurveTo(u * 0.52, u * 0.32, u * 0.44, u * 0.32);
  ctx.lineTo(u * 0.3, u * 0.32);
  ctx.closePath();
  ctx.fill();

  // LED strip on the front edge
  const pulse = 0.7 + 0.3 * Math.sin(time * 6);
  ctx.save();
  ctx.shadowColor = led;
  ctx.shadowBlur = u * 0.25 * pulse;
  ctx.strokeStyle = led;
  ctx.lineWidth = Math.max(1.5, u * 0.05);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(u * 0.53, -u * 0.15);
  ctx.lineTo(u * 0.53, u * 0.15);
  ctx.stroke();
  ctx.restore();

  // headlights
  ctx.fillStyle = '#f4f7ff';
  for (const sy of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(u * 0.44, sy * u * 0.24, u * 0.04, 0, TAU);
    ctx.fill();
  }

  // sensor dome (lidar puck)
  ctx.fillStyle = '#3a3d44';
  ctx.beginPath();
  ctx.arc(u * 0.5, 0, u * 0.085, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#8a8f99';
  ctx.lineWidth = Math.max(1, u * 0.02);
  ctx.stroke();

  // turntable (lift top)
  ctx.fillStyle = '#25272b';
  ctx.beginPath();
  ctx.arc(-u * 0.04, 0, u * 0.34, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#4a4e56';
  ctx.lineWidth = Math.max(1, u * 0.025);
  ctx.beginPath();
  ctx.arc(-u * 0.04, 0, u * 0.27, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#121316';
  ctx.beginPath();
  ctx.arc(-u * 0.04, 0, u * 0.17, 0, TAU);
  ctx.fill();
  // slot in the turntable
  ctx.fillStyle = '#3d4149';
  ctx.fillRect(-u * 0.12, -u * 0.06, u * 0.16, u * 0.12);
  // status light on turntable
  ctx.fillStyle = led;
  ctx.fillRect(-u * 0.3, -u * 0.025, u * 0.06, u * 0.05);

  if (label && u > 60) {
    ctx.save();
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#1b1d21';
    ctx.font = `700 ${u * 0.07}px Rubik, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, u * 0.47);
    ctx.restore();
  }

  if (cart) drawCart(ctx, u);
  ctx.restore();
}

/** Blue roll cage cart carried on top (wire mesh, so the robot shows through). */
function drawCart(ctx, u) {
  const c = u * 0.56;
  ctx.save();
  ctx.strokeStyle = 'rgba(58, 160, 240, 0.95)';
  ctx.lineWidth = Math.max(1.5, u * 0.045);
  roundRect(ctx, -c, -c, c * 2, c * 2, u * 0.06);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, u * 0.018);
  ctx.strokeStyle = 'rgba(58, 160, 240, 0.6)';
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    const k = -c + (i * c * 2) / 4;
    ctx.moveTo(k, -c); ctx.lineTo(k, c);
    ctx.moveTo(-c, k); ctx.lineTo(c, k);
  }
  ctx.stroke();
  // castor wheels
  ctx.fillStyle = '#5a6070';
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath();
    ctx.arc(sx * c * 0.9, sy * c * 0.9, u * 0.05, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Moving obstacles                                                     */
/* ------------------------------------------------------------------ */

export function drawMover(ctx, kind, x, y, size, angle, time, ghost = false) {
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.8;
  // red danger ring
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.strokeStyle = `rgba(255, 60, 60, ${0.35 + pulse * 0.35})`;
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.beginPath();
  ctx.arc(x, y, size * 0.62, 0, TAU);
  ctx.stroke();

  if (kind === 'person') drawPerson(ctx, x, y, size * 0.9, angle);
  else drawRobot(ctx, x, y, size * 0.86, angle, {
    led: COLORS.red, glow: 'rgba(255, 60, 60, 0.35)', time, cart: true,
  });
  ctx.restore();
}

function drawPerson(ctx, x, y, u, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(u * 0.03, u * 0.03, u * 0.24, u * 0.42, 0, 0, TAU);
  ctx.fill();
  // arms
  ctx.fillStyle = '#3c4a66';
  for (const sy of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(u * 0.06, sy * u * 0.36, u * 0.12, u * 0.07, 0, 0, TAU);
    ctx.fill();
  }
  // hi-vis vest shoulders
  ctx.fillStyle = COLORS.orange;
  ctx.beginPath();
  ctx.ellipse(0, 0, u * 0.2, u * 0.36, 0, 0, TAU);
  ctx.fill();
  // reflective stripes
  ctx.strokeStyle = '#e8eef5';
  ctx.lineWidth = Math.max(1, u * 0.05);
  ctx.beginPath();
  ctx.moveTo(-u * 0.08, -u * 0.33); ctx.lineTo(-u * 0.08, u * 0.33);
  ctx.moveTo(u * 0.08, -u * 0.33); ctx.lineTo(u * 0.08, u * 0.33);
  ctx.stroke();
  // head
  ctx.fillStyle = '#4a3222';
  ctx.beginPath();
  ctx.arc(0, 0, u * 0.15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d9a27a'; // face/nose hint toward heading
  ctx.beginPath();
  ctx.arc(u * 0.1, 0, u * 0.06, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Effects                                                              */
/* ------------------------------------------------------------------ */

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
  }
  ctx.globalAlpha = 1;
}
