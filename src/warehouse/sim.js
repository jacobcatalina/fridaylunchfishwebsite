/**
 * Warehouse Go simulation. Pure logic, no DOM, so it can be used by the game
 * and by scripts/check-levels.mjs.
 *
 * Time is measured in ticks. The robot moves one cell per tick: at tick t it
 * is on path[t]. Each moving obstacle follows a fixed cycle of cells and is on
 * cycle[t % cycle.length] at tick t.
 */

export const WALL = '#';       // storage rack
export const RESTRICTED = 'X'; // hatched no-go zone

/** Parse a level's map into a grid plus start/end positions. */
export function parseLevel(level) {
  const rows = level.map;
  const h = rows.length;
  const w = rows[0].length;
  let start = null;
  let end = null;
  const cells = rows.map((row, y) =>
    row.split('').map((ch, x) => {
      if (ch === 'A') { start = { x, y }; return '.'; }
      if (ch === 'B') { end = { x, y }; return '.'; }
      return ch;
    })
  );
  const movers = (level.movers || []).map((m) => {
    const cycle = expandRoute(m.route, m.mode || 'pingpong');
    // offset: start this many ticks into the cycle (tunes timing)
    const k = ((m.offset || 0) % cycle.length + cycle.length) % cycle.length;
    return { kind: m.kind, cycle: [...cycle.slice(k), ...cycle.slice(0, k)] };
  });
  return { ...level, w, h, cells, start, end, movers };
}

/**
 * Turn a list of waypoints into the per-tick cycle of cells.
 * Consecutive waypoints must share a row or column. Repeating a waypoint makes
 * the mover wait there for one tick.
 * - 'pingpong': walk to the last waypoint, then walk back.
 * - 'loop': walk the waypoints and back to the first (must be in line).
 */
export function expandRoute(route, mode) {
  const pts = mode === 'loop' ? [...route, route[0]] : route;
  const out = [{ x: pts[0][0], y: pts[0][1] }];
  for (let i = 1; i < pts.length; i++) {
    const [tx, ty] = pts[i];
    let { x, y } = out[out.length - 1];
    if (x === tx && y === ty) { out.push({ x, y }); continue; }
    if (x !== tx && y !== ty) throw new Error(`Route segment not straight: ${x},${y} -> ${tx},${ty}`);
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x);
      y += Math.sign(ty - y);
      out.push({ x, y });
    }
  }
  if (mode === 'loop') {
    out.pop(); // last point equals the first
    return out;
  }
  // pingpong: go back without repeating the two ends
  const back = out.slice(1, -1).reverse();
  return [...out, ...back];
}

export function moverAt(mover, t) {
  const c = mover.cycle;
  return c[((t % c.length) + c.length) % c.length];
}

export function isBlocked(lvl, x, y) {
  if (x < 0 || y < 0 || x >= lvl.w || y >= lvl.h) return true;
  const ch = lvl.cells[y][x];
  return ch === WALL || ch === RESTRICTED;
}

const same = (a, b) => a.x === b.x && a.y === b.y;

/**
 * Check whether the robot entering path[t] at tick t collides with a mover.
 * Collides if they share a cell at tick t, or swap cells between t-1 and t.
 * Returns the index of the mover hit, or -1.
 */
export function collisionAt(lvl, path, t) {
  for (let i = 0; i < lvl.movers.length; i++) {
    const m = lvl.movers[i];
    const now = moverAt(m, t);
    if (same(now, path[t])) return i;
    if (t > 0) {
      const prev = moverAt(m, t - 1);
      if (same(prev, path[t]) && same(now, path[t - 1])) return i;
    }
  }
  return -1;
}

/**
 * Run a complete route. Returns { ok: true, moves } or
 * { ok: false, tick, mover, swap } describing the first crash.
 */
export function simulate(lvl, path) {
  for (let t = 0; t < path.length; t++) {
    const hit = collisionAt(lvl, path, t);
    if (hit >= 0) {
      const swap = t > 0 && !same(moverAt(lvl.movers[hit], t), path[t]);
      return { ok: false, tick: t, mover: hit, swap };
    }
  }
  return { ok: true, moves: path.length - 1 };
}

/**
 * Shortest collision-free route that never revisits a cell (the same rule the
 * player draws under). Iterative-deepening DFS; fine for the small grids used.
 * Set ignoreMovers to get the plain shortest route through the static map.
 */
export function solve(lvl, { ignoreMovers = false, maxMoves = 60 } = {}) {
  const { start, end } = lvl;
  const dist0 = Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
  const check = ignoreMovers ? { ...lvl, movers: [] } : lvl;
  const visited = new Set([`${start.x},${start.y}`]);
  const path = [start];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function dfs(limit) {
    const cur = path[path.length - 1];
    const t = path.length - 1;
    if (same(cur, end)) return true;
    const remaining = Math.abs(cur.x - end.x) + Math.abs(cur.y - end.y);
    if (t + remaining > limit) return false;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const key = `${nx},${ny}`;
      if (isBlocked(lvl, nx, ny) || visited.has(key)) continue;
      path.push({ x: nx, y: ny });
      if (collisionAt(check, path, t + 1) < 0) {
        visited.add(key);
        if (dfs(limit)) return true;
        visited.delete(key);
      }
      path.pop();
    }
    return false;
  }

  if (collisionAt(check, path, 0) >= 0) return null;
  for (let limit = dist0; limit <= maxMoves; limit += 2) {
    if (dfs(limit)) return path.slice();
  }
  return null;
}
