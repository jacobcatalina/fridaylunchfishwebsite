/**
 * Warehouse Go player page: screens, HUD, overlays, score submission.
 */
import { LEVELS } from './levels.js';
import { Game } from './game.js';
import { drawRobot } from './render.js';
import { starsFor, formatTime, CRASH_PENALTY } from './score.js';
import { sfx, unlockAudio, toggleMute, isMuted } from './sound.js';
import { initStore, isOnline, submitPlayer, getSeason, getBoard, rankPlayers, clearBoard } from './store.js';
import {
  progress, setName, cleanName, isUnlocked, recordDelivery, totals, boardRecord,
  syncSeason, resetProgress, setUnlockAll,
} from './progress.js';

const $ = (id) => document.getElementById(id);
const screens = ['screen-name', 'screen-levels', 'screen-play'];
let game = null;
let currentLevel = null;
let titleRaf = 0;

function show(id) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== id);
  document.body.classList.toggle('playing', id === 'screen-play');
  if (id !== 'screen-name') cancelAnimationFrame(titleRaf);
  window.scrollTo(0, 0);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/* ---------------- name screen ---------------- */

function showNameScreen() {
  show('screen-name');
  $('name-input').value = progress().name || '';
  animateTitleRobot();
}

function animateTitleRobot() {
  const c = $('title-robot');
  const size = 150;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  c.width = size * dpr; c.height = size * dpr;
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d');
  const loop = (ms) => {
    const t = ms / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawRobot(ctx, size / 2, size / 2 + Math.sin(t * 2) * 3, 104, -Math.PI / 2 + Math.sin(t * 0.8) * 0.25, { time: t, label: 'ah807' });
    titleRaf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(titleRaf);
  titleRaf = requestAnimationFrame(loop);
}

$('name-form').addEventListener('submit', (e) => {
  e.preventDefault();
  unlockAudio();
  const name = cleanName($('name-input').value);
  if (!name) return;
  setName(name);
  pushRecord();
  showLevels();
});

/* ---------------- level select ---------------- */

function showLevels() {
  if (game) { game.destroy(); game = null; }
  hideOverlays();
  show('screen-levels');
  renderLevels();
}

function renderLevels() {
  const p = progress();
  const t = totals();
  $('player-name').textContent = p.name;
  $('stat-score').textContent = t.total.toLocaleString();
  $('stat-levels').textContent = `${t.levelsDone}/${LEVELS.length}`;
  $('stat-rank').textContent = myRank();

  $('level-list').innerHTML = LEVELS.map((lvl) => {
    const best = p.best[lvl.id];
    const open = isUnlocked(lvl.id);
    const stars = best ? starsFor(best.score) : 0;
    const tags = [];
    if (lvl.movers.length) tags.push('🚶 moving');
    if (lvl.timeLimit) tags.push(`⏰ ${lvl.timeLimit}s`);
    return `
      <button class="level-card ${open ? '' : 'locked'} ${best ? 'done' : ''}" data-level="${lvl.id}" ${open ? '' : 'disabled'}>
        <span class="lc-num">${open ? lvl.id : '🔒'}</span>
        <span class="lc-main">
          <span class="lc-name">${escapeHtml(lvl.name)}</span>
          <span class="lc-tags">${tags.join(' · ') || 'static'}</span>
        </span>
        <span class="lc-best">
          ${best ? `<span class="lc-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
          <span>${best.score} · ${formatTime(best.time)}</span>` : open ? '<span class="lc-play">Play ▶</span>' : ''}
        </span>
      </button>`;
  }).join('');

  $('net-status').textContent = isOnline()
    ? '🟢 Connected to the shared leaderboard'
    : '🟠 Offline: scores are saved on this phone only';
}

function myRank() {
  if (!isOnline()) return '–';
  const ranked = rankPlayers(getBoard().players);
  const i = ranked.findIndex((r) => r.id === progress().id);
  return i >= 0 ? `#${i + 1}` : '–';
}

$('level-list').addEventListener('click', (e) => {
  const btn = e.target.closest('.level-card');
  if (!btn || btn.disabled) return;
  unlockAudio();
  startLevel(+btn.dataset.level);
});

$('rename-btn').addEventListener('click', showNameScreen);

$('mute-btn').addEventListener('click', () => {
  const m = toggleMute();
  $('mute-btn').textContent = m ? '🔇' : '🔊';
});
$('mute-btn').textContent = isMuted() ? '🔇' : '🔊';

/* ---------------- play ---------------- */

let lastClockText = '';
let lastDeadlineText = '';

function startLevel(id) {
  currentLevel = LEVELS.find((l) => l.id === id);
  show('screen-play');
  hideOverlays();
  $('play-level-num').textContent = `Level ${id}`;
  $('play-level-name').textContent = currentLevel.name;
  $('hud-deadline').classList.toggle('hidden', !currentLevel.timeLimit);
  $('hud-penalty').textContent = '';
  setHint(currentLevel.hint);
  updateMoves({ moves: 0, complete: false, state: 'plan' });

  if (!game) {
    game = new Game($('board'), {
      onPathChange: updateMoves,
      onFrame: updateClock,
      onHint: (msg) => flashHint(msg),
      onCrash: showFail,
      onDelivered: showResult,
      onDeadline: (sec) => {
        toast(`⏰ Deadline missed! +${sec}s`, 'bad');
        bumpPenalty();
      },
    });
  }
  // wait a frame so the board has its final size
  requestAnimationFrame(() => game.load(currentLevel));
}

function setHint(text) {
  $('hint').textContent = text;
  $('hint').classList.remove('flash');
}

function flashHint(text) {
  const el = $('hint');
  el.textContent = text;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  clearTimeout(flashHint.t);
  flashHint.t = setTimeout(() => setHint(currentLevel.hint), 1800);
}

function updateMoves({ moves, complete, state }) {
  $('hud-moves').textContent = `Moves ${moves}`;
  const go = $('go-btn');
  go.disabled = !(complete && state === 'plan');
  go.classList.toggle('pulse', complete && state === 'plan');
  $('clear-btn').disabled = state !== 'plan' || moves === 0;
  if (state === 'run') setHint('Robot en route…');
  else if (state === 'crashed') setHint('Collision!');
  else if (state === 'done') setHint('Delivered!');
  else if (state === 'plan' && complete) setHint('Route ready. Press GO!');
  else if (state === 'plan' && moves > 0 && currentLevel.movers.length) setHint('While dragging, movers show where they will be when you arrive.');
  else if (state === 'plan') setHint(currentLevel.hint);
}

function updateClock({ elapsed, deadline }) {
  const txt = formatTime(elapsed);
  if (txt !== lastClockText) { $('clock').textContent = txt; lastClockText = txt; }
  if (deadline != null && currentLevel.timeLimit) {
    const d = `${Math.ceil(deadline)}s`;
    if (d !== lastDeadlineText) {
      $('deadline-text').textContent = d;
      lastDeadlineText = d;
      if (deadline <= 5 && deadline > 0 && game.state === 'plan') sfx.tick();
    }
    const pct = (deadline / currentLevel.timeLimit) * 100;
    $('deadline-fill').style.width = `${pct}%`;
    $('hud-deadline').classList.toggle('urgent', deadline <= 5);
  }
}

function bumpPenalty() {
  const p = game.penalties;
  $('hud-penalty').textContent = p ? `+${p}s penalty` : '';
  $('clock').classList.remove('bump');
  void $('clock').offsetWidth;
  $('clock').classList.add('bump');
}

$('clear-btn').addEventListener('click', () => game?.clearPath());
$('go-btn').addEventListener('click', () => { unlockAudio(); game?.go(); });
$('back-btn').addEventListener('click', showLevels);

/* ---------------- overlays ---------------- */

function hideOverlays() {
  $('result').classList.add('hidden');
  $('fail').classList.add('hidden');
}

function showFail({ penalty, kind }) {
  bumpPenalty();
  $('fail-text').textContent = kind === 'person'
    ? 'Your robot bumped into a picker. Safety first!'
    : 'Your robot collided with another robot.';
  $('fail-penalty').textContent = `+${penalty || CRASH_PENALTY}s time penalty`;
  $('fail').classList.remove('hidden');
}

$('retry-btn').addEventListener('click', () => {
  $('fail').classList.add('hidden');
  game.retry();
});

function showResult(result) {
  checkSeason();
  const { isBest, prevBest } = recordDelivery(currentLevel.id, result);
  const s = result.score;
  const stars = starsFor(s.total);
  $('result-stars').innerHTML = [1, 2, 3].map((i) =>
    `<span class="star ${i <= stars ? 'on' : ''}" style="animation-delay:${i * 0.15}s">★</span>`).join('');
  $('r-delivery').textContent = `+${s.delivery}`;
  $('r-eff-pct').textContent = `${result.moves} moves · ${s.efficiencyPct}%`;
  $('r-eff').textContent = `+${s.efficiency}`;
  $('r-time').textContent = `${formatTime(result.time)}${result.crashes ? ` · ${result.crashes} crash${result.crashes > 1 ? 'es' : ''}` : ''}`;
  $('r-speed').textContent = `+${s.speed}`;
  $('r-total').textContent = s.total;
  $('result-best').classList.toggle('hidden', !isBest);

  const notes = [];
  if (s.efficiencyPct < 100) notes.push(`Shortest safe route: ${currentLevel.optimal} moves.`);
  if (!isBest && prevBest) notes.push(`Your best: ${prevBest.score}.`);
  $('result-note').textContent = notes.join(' ');

  const next = LEVELS.find((l) => l.id === currentLevel.id + 1);
  $('next-btn').classList.toggle('hidden', !next);
  $('result').classList.remove('hidden');

  pushRecord({
    name: progress().name,
    level: currentLevel.id,
    score: s.total,
    time: +result.time.toFixed(2),
    best: isBest,
    ts: Date.now(),
  });
}

$('replay-btn').addEventListener('click', () => startLevel(currentLevel.id));
$('next-btn').addEventListener('click', () => startLevel(currentLevel.id + 1));
$('levels-btn').addEventListener('click', showLevels);

/* ---------------- shared board ---------------- */

function pushRecord(event) {
  if (!isOnline() || !progress().name) return;
  submitPlayer(progress().id, boardRecord(), event);
}

function checkSeason() {
  if (!isOnline()) return;
  if (syncSeason(getSeason())) {
    toast('🔄 New round started: scores reset', 'info');
    pushRecord(); // rejoin the fresh board with 0 points
    if (!$('screen-levels').classList.contains('hidden')) renderLevels();
  }
}

/* ---------------- admin (?admin=1) ---------------- */

function setupAdmin() {
  if (new URLSearchParams(location.search).get('admin') !== '1') return;
  const el = document.createElement('div');
  el.className = 'admin-panel';
  el.innerHTML = `
    <button data-a="toggle" class="admin-toggle">⚙ Admin</button>
    <button data-a="unlock">Unlock all levels</button>
    <button data-a="local">Reset my progress</button>
    <button data-a="board" class="danger">Clear leaderboard</button>`;
  el.addEventListener('click', (e) => {
    const a = e.target.dataset.a;
    if (a === 'toggle') el.classList.toggle('open');
    if (a === 'unlock') { setUnlockAll(true); renderLevels(); toast('All levels unlocked'); }
    if (a === 'local' && confirm('Reset your local Warehouse Go progress?')) { resetProgress(); renderLevels(); }
    if (a === 'board' && confirm('Clear the Warehouse Go leaderboard for EVERYONE?')) {
      clearBoard();
      checkSeason();
      renderLevels();
      toast('Leaderboard cleared');
    }
  });
  document.body.appendChild(el);
}

/* ---------------- boot ---------------- */

async function boot() {
  setupAdmin();
  if (progress().name) showLevels();
  else showNameScreen();

  await initStore();
  checkSeason();
  if (progress().name) pushRecord(); // make sure we're on the board
  if (!$('screen-levels').classList.contains('hidden')) renderLevels();

  setInterval(() => {
    checkSeason();
    if (!$('screen-levels').classList.contains('hidden')) $('stat-rank').textContent = myRank();
  }, 4000);
}

boot();
