/**
 * Projector leaderboard. Reads the shared playhtml store and re-renders every
 * 2 seconds when the data has changed.
 */
import { LEVELS } from './levels.js';
import { initStore, isOnline, getBoard, rankPlayers, clearBoard } from './store.js';
import { drawRobot } from './render.js';
import { formatTime } from './score.js';

const $ = (id) => document.getElementById(id);
const POLL_MS = 2000;
let lastHash = '';
let lastLeaderId = null;
let prevScores = {};

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function timeAgo(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
}

function setupQr() {
  const url = `${location.origin}/warehouse.html`;
  $('qr-url').textContent = url.replace(/^https?:\/\//, '');
  $('qr-img').src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=0&data=${encodeURIComponent(url)}`;
}

function render(force = false) {
  const data = getBoard();
  const hash = JSON.stringify(data);
  if (!force && hash === lastHash) {
    renderFeed(data.events); // keep "time ago" fresh
    return;
  }
  lastHash = hash;

  const ranked = rankPlayers(data.players);
  $('t-players').textContent = ranked.length;
  $('t-deliveries').textContent = ranked.reduce((n, p) => n + (p.deliveries || 0), 0);
  $('t-crashes').textContent = ranked.reduce((n, p) => n + (p.crashes || 0), 0);

  renderLeader(ranked[0]);
  renderRows(ranked);
  renderFastest(ranked);
  renderFeed(data.events);
}

function renderLeader(p) {
  const has = p && p.total > 0;
  $('leader').classList.toggle('empty', !has);
  if (!has) {
    $('leader-name').textContent = 'Waiting for the first delivery…';
    $('leader-stats').textContent = 'Scan the QR code to join';
    $('leader-score').textContent = '';
    lastLeaderId = null;
    return;
  }
  $('leader-name').textContent = p.name;
  $('leader-stats').textContent = `Level ${p.furthest} reached · ${formatTime(p.totalTime)} total · ${p.deliveries} deliveries`;
  $('leader-score').textContent = p.total.toLocaleString();
  if (lastLeaderId && lastLeaderId !== p.id) celebrate(`👑 ${p.name} takes the lead!`);
  lastLeaderId = p.id;
}

function renderRows(ranked) {
  if (!ranked.length) {
    $('rank-rows').innerHTML = '<tr><td colspan="6" class="empty-row">No operators yet</td></tr>';
    return;
  }
  const scores = {};
  $('rank-rows').innerHTML = ranked.slice(0, 20).map((p, i) => {
    scores[p.id] = p.total;
    const changed = prevScores[p.id] !== undefined && prevScores[p.id] !== p.total;
    const pips = LEVELS.map((l) => {
      const b = p.levels?.[l.id];
      const cls = b ? (b.s >= 900 ? 'pip gold' : 'pip on') : 'pip';
      return `<i class="${cls}" title="Level ${l.id}"></i>`;
    }).join('');
    const medal = ['🥇', '🥈', '🥉'][i] || i + 1;
    return `
      <tr class="${i === 0 && p.total > 0 ? 'top' : ''} ${changed ? 'changed' : ''}">
        <td class="rank">${medal}</td>
        <td class="name">${escapeHtml(p.name)}</td>
        <td><span class="pips">${pips}</span> <span class="lvl">L${p.furthest || 0}</span></td>
        <td class="num">${p.levelsDone ? formatTime(p.totalTime) : '–'}</td>
        <td class="num">${p.crashes || 0}</td>
        <td class="num score">${(p.total || 0).toLocaleString()}</td>
      </tr>`;
  }).join('');
  prevScores = scores;
}

function renderFastest(ranked) {
  $('fastest').innerHTML = LEVELS.map((l) => {
    let best = null;
    for (const p of ranked) {
      const b = p.levels?.[l.id];
      if (b && (!best || b.t < best.t)) best = { t: b.t, name: p.name };
    }
    return `
      <li>
        <span class="f-lvl">L${l.id}</span>
        <span class="f-name">${best ? escapeHtml(best.name) : '<em>unclaimed</em>'}</span>
        <span class="f-time">${best ? formatTime(best.t) : ''}</span>
      </li>`;
  }).join('');
}

function renderFeed(events = []) {
  const list = [...events].sort((a, b) => b.ts - a.ts).slice(0, 8);
  $('feed').innerHTML = list.length
    ? list.map((e) => `
      <li>
        <span class="feed-main"><b>${escapeHtml(e.name)}</b> delivered <b>Level ${e.level}</b>${e.best ? ' 🏅' : ''}</span>
        <span class="feed-sub">${e.score} pts · ${formatTime(e.time)} · ${timeAgo(e.ts)}</span>
      </li>`).join('')
    : '<li class="feed-empty">Deliveries will appear here</li>';
}

let bannerTimer = 0;
function celebrate(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hidden');
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.add('hidden'), 4000);
}

function animateLeaderRobot() {
  const c = $('leader-robot');
  const size = 150;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = c.height = size * dpr;
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d');
  const loop = (ms) => {
    const t = ms / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawRobot(ctx, size / 2, size / 2, 100, t * 0.6, { time: t, label: 'ah802' });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function setupAdmin() {
  if (new URLSearchParams(location.search).get('admin') !== '1') return;
  const btn = document.createElement('button');
  btn.className = 'admin-btn';
  btn.textContent = '🗑 Clear leaderboard';
  btn.addEventListener('click', () => {
    if (!confirm('Clear the Warehouse Go leaderboard for EVERYONE? Players\' progress resets too.')) return;
    clearBoard();
    lastLeaderId = null;
    render(true);
  });
  document.body.appendChild(btn);
}

async function boot() {
  setupQr();
  setupAdmin();
  animateLeaderRobot();
  render(true);
  await initStore();
  render(true);
  if (!isOnline()) $('leader-stats').textContent = '⚠ Could not connect to the shared leaderboard';
  setInterval(render, POLL_MS);
}

boot();
