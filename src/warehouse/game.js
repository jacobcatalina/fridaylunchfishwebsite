/**
 * Play-screen controller: route drawing, animation, run/crash/deliver, clock.
 * The DOM around the canvas (HUD, overlays) is handled by main.js through hooks.
 */
import { parseLevel, isBlocked, moverAt, simulate } from './sim.js';
import { drawFloor, drawPath, drawTrack, drawRobot, drawMover, drawParticles, cellCenter, COLORS } from './render.js';
import { scoreRun, CRASH_PENALTY, DEADLINE_PENALTY } from './score.js';
import { sfx } from './sound.js';

const TICK = 0.3; // seconds per grid move, for the robot and all movers

const same = (a, b) => a && b && a.x === b.x && a.y === b.y;
const lerp = (a, b, t) => a + (b - a) * t;
const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class Game {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.view = { cell: 40, ox: 0, oy: 0 };
    this.particles = [];
    this.shake = 0;
    this.raf = 0;
    this.lvl = null;

    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.frame = this.frame.bind(this);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onUp);
  }

  /* ---------------- level lifecycle ---------------- */

  load(levelDef) {
    this.def = levelDef;
    this.lvl = parseLevel(levelDef);
    this.path = [this.lvl.start];
    this.state = 'plan';
    this.dragging = false;
    this.openedAt = performance.now();
    this.penalties = 0;
    this.crashes = 0;
    this.deadlineStart = this.openedAt;
    this.finalTime = null;
    this.idleStart = this.openedAt;
    this.runStart = 0;
    this.crash = null;
    this.particles = [];
    this.robotAngle = this.initialAngle();
    this.moverAngles = this.lvl.movers.map(() => 0);
    this.lastStep = -1;
    this.resize();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  initialAngle() {
    // face the open neighbour nearest the drop-off
    const { start, end } = this.lvl;
    return Math.abs(end.x - start.x) >= Math.abs(end.y - start.y)
      ? (end.x >= start.x ? 0 : Math.PI)
      : (end.y >= start.y ? Math.PI / 2 : -Math.PI / 2);
  }

  get complete() { return same(this.path[this.path.length - 1], this.lvl.end); }
  get moves() { return this.path.length - 1; }

  elapsed(now = performance.now()) {
    if (this.finalTime != null) return this.finalTime;
    return (now - this.openedAt) / 1000 + this.penalties;
  }

  deadlineLeft(now = performance.now()) {
    if (!this.def.timeLimit) return null;
    return Math.max(0, this.def.timeLimit - (now - this.deadlineStart) / 1000);
  }

  clearPath() {
    if (this.state !== 'plan') return;
    this.path = [this.lvl.start];
    this.robotAngle = this.initialAngle();
    sfx.undo();
    this.emitPath();
  }

  go() {
    if (this.state !== 'plan' || !this.complete) return;
    this.state = 'run';
    this.dragging = false;
    this.runStart = performance.now();
    this.lastStep = 0;
    const result = simulate(this.lvl, this.path);
    // a swap collision happens halfway between two ticks
    this.crash = result.ok ? null : { ...result, at: result.swap ? result.tick - 0.5 : result.tick };
    this.pausedDeadline = this.deadlineLeft();
    sfx.go();
    this.emitPath();
  }

  /** After a crash: back to planning with the same route so it can be edited. */
  retry() {
    if (this.state !== 'crashed') return;
    this.state = 'plan';
    this.crash = null;
    this.particles = [];
    this.idleStart = performance.now();
    this.robotAngle = this.initialAngle();
    this.emitPath();
  }

  emitPath() {
    this.hooks.onPathChange?.({ moves: this.moves, complete: this.complete, state: this.state });
  }

  /* ---------------- sizing ---------------- */

  resize() {
    if (!this.lvl) return;
    const box = this.canvas.parentElement.getBoundingClientRect();
    const size = Math.floor(Math.min(box.width, box.height));
    if (size <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.dpr = dpr;
    const cell = Math.floor(Math.min(size / this.lvl.w, size / this.lvl.h));
    this.view = {
      cell,
      ox: Math.floor((size - cell * this.lvl.w) / 2),
      oy: Math.floor((size - cell * this.lvl.h) / 2),
    };
  }

  /* ---------------- input ---------------- */

  cellAt(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left - this.view.ox) / this.view.cell);
    const y = Math.floor((e.clientY - r.top - this.view.oy) / this.view.cell);
    return { x, y };
  }

  onDown(e) {
    if (this.state !== 'plan') return;
    const c = this.cellAt(e);
    const idx = this.path.findIndex((p) => same(p, c));
    if (idx < 0) {
      // allow starting a drag on the cell right next to the route's end
      const last = this.path[this.path.length - 1];
      if (Math.abs(last.x - c.x) + Math.abs(last.y - c.y) !== 1) {
        this.hooks.onHint?.('Start dragging from the robot');
        return;
      }
    }
    e.preventDefault();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.dragging = true;
    if (idx >= 0 && idx < this.path.length - 1) {
      this.path = this.path.slice(0, idx + 1);
      sfx.undo();
      this.emitPath();
    }
    this.extendTo(c);
  }

  onMove(e) {
    if (!this.dragging || this.state !== 'plan') return;
    e.preventDefault();
    this.extendTo(this.cellAt(e));
  }

  onUp() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.complete) sfx.ready();
  }

  /** Grow (or shrink) the route toward the finger's cell, one grid step at a time. */
  extendTo(target) {
    const path = this.path;
    const idx = path.findIndex((p) => same(p, target));
    if (idx >= 0) {
      if (idx < path.length - 1) {
        this.path = path.slice(0, idx + 1);
        sfx.undo();
        this.emitPath();
      }
      return;
    }
    let changed = false;
    for (let guard = 0; guard < 40; guard++) {
      const last = this.path[this.path.length - 1];
      if (same(last, target) || same(last, this.lvl.end)) break;
      const dx = target.x - last.x;
      const dy = target.y - last.y;
      const options = Math.abs(dx) >= Math.abs(dy)
        ? [[Math.sign(dx), 0], [0, Math.sign(dy)]]
        : [[0, Math.sign(dy)], [Math.sign(dx), 0]];
      let stepped = false;
      for (const [sx, sy] of options) {
        if (!sx && !sy) continue;
        const n = { x: last.x + sx, y: last.y + sy };
        if (isBlocked(this.lvl, n.x, n.y) || this.path.some((p) => same(p, n))) continue;
        this.path.push(n);
        sfx.step(this.path.length);
        stepped = changed = true;
        break;
      }
      if (!stepped) {
        if (!changed) sfx.blocked();
        break;
      }
    }
    if (changed) {
      if (this.path.length === 2) this.robotAngle = angleOf(this.path[0], this.path[1]);
      this.emitPath();
    }
  }

  /* ---------------- animation ---------------- */

  moverPose(i, tick) {
    const m = this.lvl.movers[i];
    const f = Math.floor(tick);
    const a = moverAt(m, f);
    const b = moverAt(m, f + 1);
    const t = tick - f;
    if (!same(a, b)) this.moverAngles[i] = lerpAngle(this.moverAngles[i], angleOf(a, b), 0.35);
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: this.moverAngles[i] };
  }

  robotPose(tick) {
    const path = this.path;
    const max = path.length - 1;
    const k = Math.max(0, Math.min(tick, max));
    const f = Math.min(Math.floor(k), max);
    const a = path[f];
    const b = path[Math.min(f + 1, max)];
    const t = k - f;
    if (!same(a, b)) this.robotAngle = lerpAngle(this.robotAngle, angleOf(a, b), 0.3);
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  }

  frame(nowMs) {
    this.raf = requestAnimationFrame(this.frame);
    const now = nowMs || performance.now();
    const time = now / 1000;
    this.update(now);
    this.draw(time, now);
    this.hooks.onFrame?.({
      elapsed: this.elapsed(now),
      deadline: this.state === 'run' ? this.pausedDeadline : this.deadlineLeft(now),
      state: this.state,
    });
  }

  update(now) {
    // deadline (paused while the robot is driving or after delivery)
    if (this.def.timeLimit && (this.state === 'plan' || this.state === 'crashed')) {
      if (this.deadlineLeft(now) <= 0) {
        this.penalties += DEADLINE_PENALTY;
        this.deadlineStart = now;
        sfx.deadline();
        this.hooks.onDeadline?.(DEADLINE_PENALTY);
      }
    }
    if (this.state === 'run') {
      const tick = (now - this.runStart) / 1000 / TICK;
      const step = Math.floor(tick);
      if (step > this.lastStep && step < this.path.length) { this.lastStep = step; sfx.move(); }
      if (this.crash && tick >= this.crash.at) this.onCrash(now);
      else if (!this.crash && tick >= this.path.length - 1) this.onDeliver(now);
    }
    // particles
    for (const p of this.particles) {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.97; p.life -= p.decay;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.shake *= 0.88;
  }

  onCrash(now) {
    this.state = 'crashed';
    this.crashes += 1;
    this.penalties += CRASH_PENALTY;
    this.deadlineStart = now - ((this.def.timeLimit || 0) - (this.pausedDeadline || 0)) * 1000;
    this.crashTick = this.crash.at;
    const p = this.robotPose(this.crash.at);
    const c = this.px(p);
    this.burst(c.x, c.y, ['#ff4d4d', '#ffb020', '#ffffff', '#3b3f46'], 36, 5);
    this.shake = this.view.cell * 0.3;
    sfx.crash();
    navigator.vibrate?.(200);
    this.emitPath();
    const kind = this.lvl.movers[this.crash.mover]?.kind;
    setTimeout(() => this.hooks.onCrash?.({ penalty: CRASH_PENALTY, kind }), 700);
  }

  onDeliver(now) {
    this.state = 'done';
    this.finalTime = (now - this.openedAt) / 1000 + this.penalties;
    const c = this.px(this.lvl.end);
    this.burst(c.x, c.y, [COLORS.lime, '#ffffff', COLORS.blue, '#ffd84d'], 60, 6);
    sfx.deliver();
    navigator.vibrate?.([40, 40, 40]);
    this.emitPath();
    const score = scoreRun(this.def, this.moves, this.finalTime);
    const result = { moves: this.moves, time: this.finalTime, crashes: this.crashes, score };
    setTimeout(() => this.hooks.onDelivered?.(result), 900);
  }

  px(c) {
    return {
      x: this.view.ox + (c.x + 0.5) * this.view.cell,
      y: this.view.oy + (c.y + 0.5) * this.view.cell,
    };
  }

  burst(x, y, colors, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.4 + Math.random()) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: 0.15,
        r: 1.5 + Math.random() * 3, life: 1, decay: 0.015 + Math.random() * 0.02,
        color: colors[i % colors.length],
      });
    }
  }

  draw(time, now) {
    const { ctx, view, lvl } = this;
    const size = this.canvas.width / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    if (this.shake > 0.5) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    drawFloor(ctx, lvl, view, time);
    for (const m of lvl.movers) drawTrack(ctx, m, view);

    // which tick to show movers at
    let tick;
    let ghost = false;
    if (this.state === 'run' || this.state === 'done') tick = (now - this.runStart) / 1000 / TICK;
    else if (this.state === 'crashed') tick = this.crashTick;
    else if (this.dragging && this.path.length > 1) {
      // preview: where movers will be when the robot reaches the route's end
      tick = this.path.length - 1;
      ghost = true;
    } else tick = (now - this.idleStart) / 1000 / TICK;

    const progress = this.state === 'run' || this.state === 'done' ? Math.min(tick, this.path.length - 1) : 0;
    if (this.state !== 'done') drawPath(ctx, this.path, view, { complete: this.complete, progress });

    // robot
    const cell = view.cell;
    const robotTick = this.state === 'plan' ? 0 : this.state === 'crashed' ? this.crashTick : progress;
    const rp = this.robotPose(robotTick);
    const rc = this.px(rp);
    let angle = this.robotAngle;
    if (this.state === 'crashed') angle += Math.sin(time * 30) * 0.08;
    drawRobot(ctx, rc.x, rc.y, cell * 0.78, angle, {
      cart: this.state !== 'done',
      led: this.state === 'crashed' ? COLORS.red : COLORS.lime,
      glow: this.state === 'crashed' ? 'rgba(255,60,60,0.4)' : 'rgba(120,255,90,0.35)',
      time,
    });

    lvl.movers.forEach((m, i) => {
      const p = this.moverPose(i, tick);
      const c = this.px(p);
      drawMover(ctx, m.kind, c.x, c.y, cell * 0.8, p.angle, time, ghost);
    });

    if (this.state === 'done') drawDeliveredCart(ctx, this.px(lvl.end), cell, time);
    drawParticles(ctx, this.particles);
    ctx.restore();
  }
}

function drawDeliveredCart(ctx, c, cell, time) {
  const s = cell * 0.44 * (1 + 0.04 * Math.sin(time * 8));
  ctx.save();
  ctx.strokeStyle = COLORS.cartBlue;
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.strokeRect(c.x - s, c.y - s, s * 2, s * 2);
  ctx.fillStyle = 'rgba(58,160,240,0.25)';
  ctx.fillRect(c.x - s, c.y - s, s * 2, s * 2);
  ctx.restore();
}
