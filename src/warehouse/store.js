/**
 * Shared leaderboard storage for Warehouse Go, backed by playhtml's synced
 * store (Yjs + PartyKit). Room "warehouse-go" is shared by the player page and
 * the projector board, and is separate from the fishing game's room.
 *
 * Shape of store.wg:
 *   season:  number   changes when an admin clears the board
 *   players: { [playerId]: PlayerRecord }   each player only writes their own key
 *   events:  [{ name, level, score, time, best, ts }]   recent deliveries
 */
import { playhtml } from 'playhtml';

const ROOM = 'warehouse-go';
const MAX_EVENTS = 25;
let ready = false;

export async function initStore() {
  try {
    await playhtml.init({ room: ROOM, cursors: { enabled: false } });
    await playhtml.ready;
    const store = playhtml.syncedStore;
    if (!store) throw new Error('no synced store');
    if (!store.wg) store.wg = newBoard();
    ready = true;
  } catch (err) {
    console.warn('[warehouse] shared store unavailable, playing offline:', err?.message || err);
    ready = false;
  }
  return ready;
}

export const isOnline = () => ready;

function newBoard() {
  return { season: Date.now(), players: {}, events: [] };
}

function board() {
  if (!ready) return null;
  const store = playhtml.syncedStore;
  if (!store.wg) store.wg = newBoard();
  return store.wg;
}

/** Plain-object snapshot of the board (safe to read and sort). */
export function getBoard() {
  const wg = board();
  if (!wg) return { season: 0, players: {}, events: [] };
  return JSON.parse(JSON.stringify(wg));
}

export function getSeason() {
  const wg = board();
  return wg ? wg.season : null;
}

/** Replace this player's record and log a delivery event. */
export function submitPlayer(id, record, event) {
  const wg = board();
  if (!wg) return false;
  try {
    wg.players[id] = record;
    if (event) {
      wg.events.push(event);
      if (wg.events.length > MAX_EVENTS) wg.events.splice(0, wg.events.length - MAX_EVENTS);
    }
    return true;
  } catch (err) {
    console.warn('[warehouse] submit failed:', err);
    return false;
  }
}

/** Admin: wipe the board and start a new season (players' local progress resets too). */
export function clearBoard() {
  if (!ready) return false;
  playhtml.syncedStore.wg = newBoard();
  return true;
}

/** Rank players: total score, then furthest level, then lower total time. */
export function rankPlayers(players) {
  return Object.entries(players || {})
    .map(([id, p]) => ({ id, ...p }))
    .filter((p) => p && p.name)
    .sort((a, b) =>
      (b.total || 0) - (a.total || 0) ||
      (b.furthest || 0) - (a.furthest || 0) ||
      (a.totalTime || 0) - (b.totalTime || 0)
    );
}
