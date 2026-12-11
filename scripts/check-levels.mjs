// Validates Warehouse Go levels and prints the optimal move count for each.
// Usage: node scripts/check-levels.mjs
import { LEVELS } from '../src/warehouse/levels.js';
import { parseLevel, solve, simulate, isBlocked, moverAt } from '../src/warehouse/sim.js';

let problems = 0;
for (const raw of LEVELS) {
  const lvl = parseLevel(raw);
  const issues = [];
  if (!lvl.start || !lvl.end) issues.push('missing A or B');
  if (lvl.map.some((r) => r.length !== lvl.w)) issues.push('ragged map rows');
  lvl.movers.forEach((m, i) => {
    m.cycle.forEach((c, t) => {
      if (isBlocked(lvl, c.x, c.y)) issues.push(`mover ${i} enters blocked cell ${c.x},${c.y} at tick ${t}`);
    });
    const p0 = moverAt(m, 0);
    if (p0.x === lvl.start.x && p0.y === lvl.start.y) issues.push(`mover ${i} starts on A`);
  });

  const best = solve(lvl);
  const plain = solve(lvl, { ignoreMovers: true });
  if (!best) issues.push('NOT SOLVABLE');
  const plainCrash = plain && lvl.movers.length ? !simulate(lvl, plain).ok : false;

  const opt = best ? best.length - 1 : '-';
  const tag = raw.optimal === opt ? 'ok' : `UPDATE optimal: ${raw.optimal} -> ${opt}`;
  console.log(
    `L${raw.id} ${raw.name.padEnd(18)} optimal=${String(opt).padStart(2)} static=${plain ? plain.length - 1 : '-'}` +
    `${lvl.movers.length ? ` naiveCrashes=${plainCrash}` : ''}  [${tag}]`
  );
  if (best && process.argv.includes('--paths')) console.log('   ', best.map((c) => `${c.x},${c.y}`).join(' '));
  for (const s of issues) console.log('   !', s);
  if (issues.length || raw.optimal !== opt) problems++;
}
process.exit(problems ? 1 : 0);
