/**
 * Scoring (per level, max 1000):
 *  - 500 for a successful delivery
 *  - up to 300 for route efficiency: optimal moves / your moves
 *  - up to 200 for speed: full at or under par seconds, falling to 0 at 4x par
 * Time runs from when the level opens until delivery, plus penalties for
 * crashes and missed deadlines.
 */
export const CRASH_PENALTY = 5;     // seconds added per failed delivery
export const DEADLINE_PENALTY = 10; // seconds added each time a deadline passes

export function scoreRun(level, moves, seconds) {
  const efficiency = Math.min(1, level.optimal / moves);
  const over = Math.max(0, seconds - level.par);
  const speed = Math.max(0, 1 - over / (3 * level.par));
  const parts = {
    delivery: 500,
    efficiency: Math.round(300 * efficiency),
    speed: Math.round(200 * speed),
  };
  return {
    ...parts,
    total: parts.delivery + parts.efficiency + parts.speed,
    efficiencyPct: Math.round(efficiency * 100),
  };
}

export function starsFor(total) {
  if (total >= 900) return 3;
  if (total >= 750) return 2;
  return 1;
}

export function formatTime(sec) {
  if (sec == null || !isFinite(sec)) return '–';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = (sec - m * 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}
