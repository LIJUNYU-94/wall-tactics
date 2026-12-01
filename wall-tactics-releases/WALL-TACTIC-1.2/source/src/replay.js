// Pure replay recorder, serializer, and deterministic frame rebuilder for Wall Tactics.

import {
  createInitialState,
  cloneState,
  rollDice,
  confirmSkipTurn,
  produceSoldiers,
  produceTanks,
  moveUnit,
  buildWall,
  destroyWall,
  attackTarget,
  walkAndAct,
} from './engine.js';

export const REPLAY_FORMAT = 'wall-tactics-replay-v1';

export function createReplayLog(meta = {}) {
  return {
    format: REPLAY_FORMAT,
    createdAt: new Date().toISOString(),
    meta: { ...meta },
    actions: [],
  };
}

export function applyReplayAction(state, act) {
  if (!act || !act.type) return { ok: false, error: 'Missing action type' };
  switch (act.type) {
    case 'roll':
      return rollDice(state, act.roll);
    case 'skip':
      return confirmSkipTurn(state);
    case 'produce_soldier':
      return produceSoldiers(state);
    case 'produce_tank':
      return produceTanks(state);
    case 'move':
      return moveUnit(state, act.unitId, act.r, act.c);
    case 'build':
      return buildWall(state, act.unitId, act.r, act.c);
    case 'destroy':
      return destroyWall(state, act.unitId, act.r, act.c);
    case 'attack':
      return attackTarget(state, act.unitId, act.r, act.c, Boolean(act.isVolley));
    case 'walk_and_act':
      return walkAndAct(state, act.unitId, act.action, act.r, act.c, Boolean(act.isVolley));
    default:
      return { ok: false, error: `Unknown replay action: ${act.type}` };
  }
}

export function serializeReplay(replay) {
  return JSON.stringify(replay, null, 2);
}

export function parseReplay(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || parsed.format !== REPLAY_FORMAT || !Array.isArray(parsed.actions)) {
    throw new Error('Invalid replay file');
  }
  return parsed;
}

/**
 * Rebuild all state frames (0..N) from a replay action list so playback supports
 * instant forward/backward stepping and timeline scrubbing.
 */
export function buildReplayFrames(replay) {
  const sim = createInitialState();
  if (replay.meta) sim.meta = { ...replay.meta };
  const frames = [{ state: cloneState(sim), action: null, result: null }];

  for (const act of replay.actions) {
    const res = applyReplayAction(sim, act);
    if (!res.ok) {
      // Stop cleanly if a corrupted action is encountered
      break;
    }
    frames.push({
      state: cloneState(sim),
      action: act,
      result: res,
    });
  }
  return frames;
}

