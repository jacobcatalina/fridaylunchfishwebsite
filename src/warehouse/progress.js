/**
 * Local player progress (localStorage). The player's device is the source of
 * truth for their own record; it is pushed whole to the shared board.
 */
import { LEVELS } from './levels.js';

const KEY = 'warehousego_v1';

function blank() {
  return { id: newId(), name: '', season: null, best: {}, deliveries: 0, crashes: 0, unlockAll: false };
}

function newId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return 'p' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

let data = load();

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.id) return { ...blank(), ...d };
  } catch { /* ignore corrupt data */ }
  return blank();
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export const progress = () => data;

export function setName(name) {
  data.name = name;
  save();
}

export function cleanName(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

/** Clear scores (keeps id and name). Used when an admin starts a new round. */
export function resetProgress(season = data.season) {
  data = { ...blank(), id: data.id, name: data.name, season };
  save();
}

/** Returns true if the local data was reset because the board's season changed. */
export function syncSeason(season) {
  if (season == null) return false;
  if (data.season == null) {
    data.season = season;
    save();
    return false;
  }
  if (data.season !== season) {
    resetProgress(season);
    return true;
  }
  return false;
}

export function isUnlocked(levelId) {
  return data.unlockAll || levelId === 1 || !!data.best[levelId - 1];
}

export function setUnlockAll(on) {
  data.unlockAll = on;
  save();
}

/** Store a delivery. Returns { isBest, prevBest }. */
export function recordDelivery(levelId, result) {
  data.deliveries += 1;
  data.crashes += result.crashes;
  const prev = data.best[levelId];
  const entry = { score: result.score.total, time: +result.time.toFixed(2), moves: result.moves };
  // keep the best score; on a tie keep the faster time
  const isBest = !prev || entry.score > prev.score || (entry.score === prev.score && entry.time < prev.time);
  if (isBest) data.best[levelId] = entry;
  save();
  return { isBest, prevBest: prev || null };
}

export function totals() {
  let total = 0;
  let totalTime = 0;
  let levelsDone = 0;
  let furthest = 0;
  for (const lvl of LEVELS) {
    const b = data.best[lvl.id];
    if (!b) continue;
    total += b.score;
    totalTime += b.time;
    levelsDone += 1;
    furthest = Math.max(furthest, lvl.id);
  }
  return { total, totalTime: +totalTime.toFixed(2), levelsDone, furthest };
}

/** The record written to the shared board. */
export function boardRecord() {
  const levels = {};
  for (const [id, b] of Object.entries(data.best)) levels[id] = { s: b.score, t: b.time };
  return {
    name: data.name,
    ...totals(),
    deliveries: data.deliveries,
    crashes: data.crashes,
    levels,
    lastActive: Date.now(),
  };
}
