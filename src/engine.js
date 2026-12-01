// Pure, deterministic, serializable game engine for Wall Tactics.
// Completely decoupled from UI so it can directly power Hotseat, AI, and WebSocket multiplayer.

export const BOARD_SIZE = 11;

export const UNIT_STATS = {
  soldier: {
    type: 'soldier',
    maxHp: 5,
    attack: 1,
    range: 1,
    moveCost: 1,
    attackCost: 1,
    produceCost: 4,
  },
  tank: {
    type: 'tank',
    maxHp: 10,
    attack: 5,
    range: 2,
    moveCost: 2,
    attackCost: 3,
    produceCost: 6,
  },
};

export const HQ_MAX_HP = 5;

export const INITIAL_BASES = [
  { id: 'hq1', r: 2, c: 2, type: 'hq', owner: 1, hp: HQ_MAX_HP, maxHp: HQ_MAX_HP }, // (3,3)
  { id: 'hq2', r: 8, c: 8, type: 'hq', owner: 2, hp: HQ_MAX_HP, maxHp: HQ_MAX_HP }, // (9,9)
  { id: 'n1', r: 5, c: 5, type: 'neutral', owner: 0, hp: 0, maxHp: 0 },             // (6,6)
  { id: 'n2', r: 2, c: 8, type: 'neutral', owner: 0, hp: 0, maxHp: 0 },             // (3,9)
  { id: 'n3', r: 8, c: 2, type: 'neutral', owner: 0, hp: 0, maxHp: 0 },             // (9,3)
];

export const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export const RING8_DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function createInitialState() {
  const walls = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
  for (const [dr, dc] of RING8_DIRS) {
    walls[2 + dr][2 + dc] = 1;
    walls[8 + dr][8 + dc] = 2;
  }

  return {
    version: 1,
    turn: 1,
    currentPlayer: 1,
    phase: 'ROLL', // 'ROLL' | 'ACTION' | 'NO_ACTION' | 'GAME_OVER'
    ap: 0,
    lastRoll: null,
    winner: null,
    winReason: null, // 'hq' | 'eliminated'
    nextUnitId: 1,
    walls,
    bases: INITIAL_BASES.map((b) => ({ ...b })),
    units: [],
    stats: {
      soldiersProduced: { 1: 0, 2: 0 },
      tanksProduced: { 1: 0, 2: 0 },
    },
    logs: [{ key: 'logGameStart', params: {} }],
  };
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function serializeState(state) {
  return JSON.stringify(state, null, 2);
}

export function deserializeState(json) {
  const parsed = JSON.parse(json);
  if (
    !parsed ||
    !Array.isArray(parsed.walls) ||
    parsed.walls.length !== BOARD_SIZE ||
    !Array.isArray(parsed.bases) ||
    !Array.isArray(parsed.units) ||
    (parsed.currentPlayer !== 1 && parsed.currentPlayer !== 2)
  ) {
    throw new Error('Invalid save data');
  }
  return parsed;
}

export function getBaseAt(state, r, c) {
  return state.bases.find((b) => b.r === r && b.c === c) || null;
}

export function getUnitAt(state, r, c, ignoreUnitId = null) {
  return state.units.find((u) => u.r === r && u.c === c && u.id !== ignoreUnitId) || null;
}

export function getUnitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

export function countWallsAround(state, r, c, player) {
  let friendly = 0;
  let enemy = 0;
  const opp = player === 1 ? 2 : 1;
  for (const [dr, dc] of RING8_DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const w = state.walls[nr][nc];
    if (w === player) friendly++;
    else if (w === opp) enemy++;
  }
  return { friendly, enemy };
}

/**
 * Compute wall build/destroy AP cost around (targetR, targetC).
 * Optionally simulate `movedUnit` standing at `(simR, simC)`.
 */
export function getWallActionCost(state, targetR, targetC, player, movedUnit = null, simR = null, simC = null) {
  let soldierCount = 0;
  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (!inBounds(nr, nc)) continue;
    if (movedUnit && movedUnit.type === 'soldier' && movedUnit.owner === player && nr === simR && nc === simC) {
      soldierCount++;
      continue;
    }
    const u = getUnitAt(state, nr, nc, movedUnit ? movedUnit.id : null);
    if (u && u.owner === player && u.type === 'soldier') {
      soldierCount++;
    }
  }
  if (soldierCount >= 3) return 1;
  if (soldierCount === 2) return 2;
  return 3;
}

export function inspectBaseFacility(state, base) {
  for (const player of [1, 2]) {
    // 1. Barracks: 8 walls of `player` around base
    let allBarracksWalls = true;
    for (const [dr, dc] of RING8_DIRS) {
      const nr = base.r + dr;
      const nc = base.c + dc;
      if (!inBounds(nr, nc) || state.walls[nr][nc] !== player) {
        allBarracksWalls = false;
        break;
      }
    }
    if (allBarracksWalls) {
      const occupied = Boolean(getUnitAt(state, base.r, base.c));
      return {
        kind: 'barracks',
        owner: player,
        baseId: base.id,
        interior: [{ r: base.r, c: base.c }],
        ready: !occupied,
      };
    }

    // 2. Tank Factory: 10 walls of `player` around base + 1 orthogonal empty non-base cell
    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = base.r + dr;
      const nc = base.c + dc;
      if (!inBounds(nr, nc)) continue;
      if (state.walls[nr][nc] !== 0) continue;
      if (getBaseAt(state, nr, nc)) continue;

      const interiorKeys = new Set([`${base.r},${base.c}`, `${nr},${nc}`]);
      const perimeter = new Map();
      for (const [ir, ic] of [[base.r, base.c], [nr, nc]]) {
        for (const [pr, pc] of RING8_DIRS) {
          const rr = ir + pr;
          const cc = ic + pc;
          const key = `${rr},${cc}`;
          if (!interiorKeys.has(key)) {
            perimeter.set(key, [rr, cc]);
          }
        }
      }

      if (perimeter.size !== 10) continue;
      let allFactoryWalls = true;
      for (const [rr, cc] of perimeter.values()) {
        if (!inBounds(rr, cc) || state.walls[rr][cc] !== player) {
          allFactoryWalls = false;
          break;
        }
      }
      if (allFactoryWalls) {
        const occupied =
          Boolean(getUnitAt(state, base.r, base.c)) ||
          Boolean(getUnitAt(state, nr, nc));
        return {
          kind: 'factory',
          owner: player,
          baseId: base.id,
          interior: [
            { r: base.r, c: base.c },
            { r: nr, c: nc },
          ],
          ready: !occupied,
        };
      }
    }
  }

  return null;
}

export function getFacilities(state, player) {
  const barracks = [];
  const factories = [];
  for (const base of state.bases) {
    const info = inspectBaseFacility(state, base);
    if (info && info.owner === player) {
      if (info.kind === 'barracks') barracks.push(info);
      else if (info.kind === 'factory') factories.push(info);
    }
  }
  return { barracks, factories };
}

export function canProduceSoldiers(state, player = state.currentPlayer) {
  if (state.phase !== 'ACTION' || state.currentPlayer !== player) return false;
  if (state.ap < UNIT_STATS.soldier.produceCost) return false;
  const { barracks, factories } = getFacilities(state, player);
  return barracks.some((b) => b.ready) || factories.some((f) => f.ready);
}

export function canProduceTanks(state, player = state.currentPlayer) {
  if (state.phase !== 'ACTION' || state.currentPlayer !== player) return false;
  if (state.ap < UNIT_STATS.tank.produceCost) return false;
  const { factories } = getFacilities(state, player);
  return factories.some((f) => f.ready);
}

/**
 * BFS reachable cells within `maxAp` (defaults to state.ap).
 * Returns a Map keyed by `${r},${c}` -> { r, c, steps, cost, path }.
 * `path` is the ordered array of cells from the unit's start (inclusive) to `(r, c)`.
 */
export function getReachableMap(state, unit, maxAp = state.ap, includeSelf = false) {
  const stats = UNIT_STATS[unit.type];
  const map = new Map();
  const startPath = [{ r: unit.r, c: unit.c }];
  if (includeSelf) {
    map.set(`${unit.r},${unit.c}`, { r: unit.r, c: unit.c, steps: 0, cost: 0, path: startPath });
  }
  const maxSteps = Math.floor(maxAp / stats.moveCost);
  if (maxSteps <= 0) return map;

  const visited = new Set([`${unit.r},${unit.c}`]);
  const queue = [{ r: unit.r, c: unit.c, steps: 0, path: startPath }];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.steps >= maxSteps) continue;

    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      const key = `${nr},${nc}`;
      if (!inBounds(nr, nc) || visited.has(key)) continue;
      if (state.walls[nr][nc] !== 0) continue;
      if (getUnitAt(state, nr, nc)) continue;

      visited.add(key);
      const nextSteps = cur.steps + 1;
      const cost = nextSteps * stats.moveCost;
      const nextPath = [...cur.path, { r: nr, c: nc }];
      map.set(key, { r: nr, c: nc, steps: nextSteps, cost, path: nextPath });
      queue.push({ r: nr, c: nc, steps: nextSteps, path: nextPath });
    }
  }
  return map;
}

/**
 * All cells reachable by `unit` within current AP (multi-step BFS).
 */
export function getMoveTargets(state, unit) {
  if (state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return [];
  const map = getReachableMap(state, unit, state.ap, false);
  return Array.from(map.values());
}

export function getBuildWallTargets(state, unit) {
  if (unit.type !== 'soldier') return [];
  if (state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return [];
  const targets = [];
  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = unit.r + dr;
    const nc = unit.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (state.walls[nr][nc] !== 0) continue;
    if (getUnitAt(state, nr, nc)) continue;
    if (getBaseAt(state, nr, nc)) continue;
    const { friendly, enemy } = countWallsAround(state, nr, nc, unit.owner);
    if (friendly < enemy) continue;
    const cost = getWallActionCost(state, nr, nc, unit.owner);
    if (state.ap < cost) continue;
    targets.push({ r: nr, c: nc, cost });
  }
  return targets;
}

export function getDestroyWallTargets(state, unit) {
  if (unit.type !== 'soldier') return [];
  if (state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return [];
  const { friendly, enemy } = countWallsAround(state, unit.r, unit.c, unit.owner);
  if (friendly <= enemy) return [];

  const targets = [];
  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = unit.r + dr;
    const nc = unit.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (state.walls[nr][nc] === 0) continue;
    const cost = getWallActionCost(state, nr, nc, unit.owner);
    if (state.ap < cost) continue;
    targets.push({ r: nr, c: nc, cost, wallOwner: state.walls[nr][nc] });
  }
  return targets;
}

/**
 * Raw attackable targets for a unit standing at `(fromR, fromC)`.
 */
export function getUnitAttackTargetsFrom(state, unit, fromR, fromC, ignoreAp = false) {
  const stats = UNIT_STATS[unit.type];
  if (!ignoreAp) {
    if (state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return [];
    if (state.ap < stats.attackCost) return [];
  }
  const opp = unit.owner === 1 ? 2 : 1;
  const targets = [];

  if (unit.type === 'soldier') {
    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = fromR + dr;
      const nc = fromC + dc;
      if (!inBounds(nr, nc)) continue;
      const targetUnit = getUnitAt(state, nr, nc, unit.id);
      if (targetUnit && targetUnit.owner === opp) {
        targets.push({ r: nr, c: nc, kind: 'unit', cost: stats.attackCost });
        continue;
      }
      if (!targetUnit) {
        const base = getBaseAt(state, nr, nc);
        if (base && base.type === 'hq' && base.owner === opp && base.hp > 0) {
          targets.push({ r: nr, c: nc, kind: 'hq', cost: stats.attackCost });
        }
      }
    }
  } else if (unit.type === 'tank') {
    for (const [dr, dc] of ORTHO_DIRS) {
      for (let dist = 1; dist <= stats.range; dist++) {
        const nr = fromR + dr * dist;
        const nc = fromC + dc * dist;
        if (!inBounds(nr, nc)) break;

        if (state.walls[nr][nc] !== 0) {
          targets.push({
            r: nr,
            c: nc,
            kind: 'wall',
            wallOwner: state.walls[nr][nc],
            cost: stats.attackCost,
          });
          break;
        }

        const targetUnit = getUnitAt(state, nr, nc, unit.id);
        if (targetUnit) {
          if (targetUnit.owner === opp) {
            targets.push({ r: nr, c: nc, kind: 'unit', cost: stats.attackCost });
          }
          break;
        }

        const base = getBaseAt(state, nr, nc);
        if (base && base.type === 'hq' && base.owner === opp && base.hp > 0) {
          targets.push({ r: nr, c: nc, kind: 'hq', cost: stats.attackCost });
        }
      }
    }
  }

  return targets;
}

export function getUnitAttackTargets(state, unit, ignoreAp = false) {
  return getUnitAttackTargetsFrom(state, unit, unit.r, unit.c, ignoreAp);
}

export function getVolleyAttackers(state, unitType, targetR, targetC, player = state.currentPlayer) {
  const attackers = [];
  for (const u of state.units) {
    if (u.owner !== player || u.type !== unitType) continue;
    const tList = getUnitAttackTargets(state, u, true);
    if (tList.some((t) => t.r === targetR && t.c === targetC)) {
      attackers.push(u);
    }
  }
  return attackers;
}

/**
 * Find the cheapest reachable position from which `unit` can perform `action` on `(targetR, targetC)`.
 * Returns { standR, standC, moveCost, actionCost, totalCost } or null.
 */
export function planWalkAndAct(state, unit, action, targetR, targetC) {
  if (state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return null;
  if (!inBounds(targetR, targetC)) return null;

  const reachable = getReachableMap(state, unit, state.ap, true);
  let best = null;

  if (action === 'build') {
    if (unit.type !== 'soldier') return null;
    if (state.walls[targetR][targetC] !== 0) return null;
    if (getUnitAt(state, targetR, targetC, unit.id)) return null;
    if (getBaseAt(state, targetR, targetC)) return null;
    const { friendly, enemy } = countWallsAround(state, targetR, targetC, unit.owner);
    if (friendly < enemy) return null;

    for (const [dr, dc] of ORTHO_DIRS) {
      const sr = targetR + dr;
      const sc = targetC + dc;
      const node = reachable.get(`${sr},${sc}`);
      if (!node) continue;
      const actionCost = getWallActionCost(state, targetR, targetC, unit.owner, unit, sr, sc);
      const totalCost = node.cost + actionCost;
      if (totalCost > state.ap) continue;
      const isOnBase = Boolean(getBaseAt(state, sr, sc));
      const isBetter =
        !best ||
        totalCost < best.totalCost ||
        (totalCost === best.totalCost && !isOnBase && best.isOnBase);
      if (isBetter) {
        best = { standR: sr, standC: sc, moveCost: node.cost, actionCost, totalCost, path: node.path, isOnBase };
      }
    }
    return best;
  }

  if (action === 'destroy') {
    if (state.walls[targetR][targetC] === 0) return null;
    if (unit.type === 'tank') {
      // Tank destroys walls via attack
      return planWalkAndAct(state, unit, 'attack', targetR, targetC);
    }
    for (const [dr, dc] of ORTHO_DIRS) {
      const sr = targetR + dr;
      const sc = targetC + dc;
      const node = reachable.get(`${sr},${sc}`);
      if (!node) continue;
      const { friendly, enemy } = countWallsAround(state, sr, sc, unit.owner);
      if (friendly <= enemy) continue;
      const actionCost = getWallActionCost(state, targetR, targetC, unit.owner, unit, sr, sc);
      const totalCost = node.cost + actionCost;
      if (totalCost <= state.ap && (!best || totalCost < best.totalCost)) {
        best = { standR: sr, standC: sc, moveCost: node.cost, actionCost, totalCost, path: node.path };
      }
    }
    return best;
  }

  if (action === 'attack') {
    const stats = UNIT_STATS[unit.type];
    if (state.ap < stats.attackCost) return null;
    for (const node of reachable.values()) {
      const totalCost = node.cost + stats.attackCost;
      if (totalCost > state.ap) continue;
      const targets = getUnitAttackTargetsFrom(state, unit, node.r, node.c, true);
      if (targets.some((t) => t.r === targetR && t.c === targetC)) {
        if (!best || totalCost < best.totalCost) {
          best = {
            standR: node.r,
            standC: node.c,
            moveCost: node.cost,
            actionCost: stats.attackCost,
            totalCost,
            path: node.path,
          };
        }
      }
    }
    return best;
  }

  return null;
}

export function hasAnyLegalAction(state, player = state.currentPlayer) {
  if (state.phase !== 'ACTION' || state.currentPlayer !== player) return false;
  if (state.ap <= 0) return false;

  if (canProduceSoldiers(state, player)) return true;
  if (canProduceTanks(state, player)) return true;

  for (const u of state.units) {
    if (u.owner !== player) continue;
    if (getMoveTargets(state, u).length > 0) return true;
    if (getUnitAttackTargets(state, u).length > 0) return true;
    if (u.type === 'soldier') {
      if (getBuildWallTargets(state, u).length > 0) return true;
      if (getDestroyWallTargets(state, u).length > 0) return true;
    }
  }
  return false;
}

function addLog(state, key, params = {}) {
  state.logs.unshift({ key, params });
  if (state.logs.length > 60) state.logs.pop();
}

/**
 * Check if either player has been eliminated (0 units AND 0 usable production facilities).
 */
export function checkEliminationVictory(state) {
  if (state.phase === 'GAME_OVER') return false;
  for (const loser of [1, 2]) {
    const summary = getPlayerSummary(state, loser);
    const hasUnits = summary.soldiers + summary.tanks > 0;
    const hasUsableFacility = summary.barracksReady + summary.factoriesReady > 0;
    if (!hasUnits && !hasUsableFacility) {
      const winner = loser === 1 ? 2 : 1;
      state.winner = winner;
      state.winReason = 'eliminated';
      state.phase = 'GAME_OVER';
      addLog(state, 'logVictoryEliminated', { player: winner, loser });
      return true;
    }
  }
  return false;
}

function finishTurnOrContinue(state) {
  if (state.phase === 'GAME_OVER') return;
  if (checkEliminationVictory(state)) return;

  if (state.ap <= 0) {
    advanceTurn(state);
    return;
  }
  if (!hasAnyLegalAction(state, state.currentPlayer)) {
    addLog(state, 'logAutoEnd', {
      player: state.currentPlayer,
      ap: state.ap,
    });
    advanceTurn(state);
  }
}

function advanceTurn(state) {
  state.ap = 0;
  state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
  if (state.currentPlayer === 1) {
    state.turn += 1;
  }
  state.phase = 'ROLL';
}

// ==================== ACTIONS ====================

export function rollDice(state, forcedValue = null) {
  if (state.phase !== 'ROLL') return { ok: false, error: 'Not in ROLL phase' };
  const roll = forcedValue ?? (Math.floor(Math.random() * 6) + 1);
  state.lastRoll = roll;
  state.ap = roll;
  state.phase = 'ACTION';

  if (!hasAnyLegalAction(state, state.currentPlayer)) {
    state.phase = 'NO_ACTION';
    addLog(state, 'logSkip', { player: state.currentPlayer, roll });
    return { ok: true, roll, skipped: true };
  }

  addLog(state, 'logRoll', { player: state.currentPlayer, roll });
  return { ok: true, roll, skipped: false };
}

export function confirmSkipTurn(state) {
  if (state.phase !== 'NO_ACTION') return { ok: false, error: 'Not in NO_ACTION phase' };
  advanceTurn(state);
  return { ok: true };
}

export function produceSoldiers(state) {
  if (!canProduceSoldiers(state)) return { ok: false, error: 'Cannot produce soldiers' };
  const player = state.currentPlayer;
  const { barracks, factories } = getFacilities(state, player);
  const readyList = [...barracks.filter((b) => b.ready), ...factories.filter((f) => f.ready)];

  state.ap -= UNIT_STATS.soldier.produceCost;
  for (const fac of readyList) {
    const base = state.bases.find((x) => x.id === fac.baseId);
    state.units.push({
      id: state.nextUnitId++,
      owner: player,
      type: 'soldier',
      r: base.r,
      c: base.c,
      hp: UNIT_STATS.soldier.maxHp,
      maxHp: UNIT_STATS.soldier.maxHp,
    });
  }
  if (!state.stats) state.stats = { soldiersProduced: { 1: 0, 2: 0 }, tanksProduced: { 1: 0, 2: 0 } };
  state.stats.soldiersProduced[player] = (state.stats.soldiersProduced[player] || 0) + readyList.length;

  addLog(state, 'logProduceSoldier', { player, count: readyList.length });
  finishTurnOrContinue(state);
  return { ok: true, count: readyList.length };
}

export function produceTanks(state) {
  if (!canProduceTanks(state)) return { ok: false, error: 'Cannot produce tanks' };
  const player = state.currentPlayer;
  const { factories } = getFacilities(state, player);
  const readyList = factories.filter((f) => f.ready);

  state.ap -= UNIT_STATS.tank.produceCost;
  for (const f of readyList) {
    const base = state.bases.find((x) => x.id === f.baseId);
    state.units.push({
      id: state.nextUnitId++,
      owner: player,
      type: 'tank',
      r: base.r,
      c: base.c,
      hp: UNIT_STATS.tank.maxHp,
      maxHp: UNIT_STATS.tank.maxHp,
    });
  }
  if (!state.stats) state.stats = { soldiersProduced: { 1: 0, 2: 0 }, tanksProduced: { 1: 0, 2: 0 } };
  state.stats.tanksProduced[player] = (state.stats.tanksProduced[player] || 0) + readyList.length;

  addLog(state, 'logProduceTank', { player, count: readyList.length });
  finishTurnOrContinue(state);
  return { ok: true, count: readyList.length };
}

export function moveUnit(state, unitId, targetR, targetC) {
  const unit = getUnitById(state, unitId);
  if (!unit) return { ok: false, error: 'Unit not found' };
  const valid = getMoveTargets(state, unit).find((t) => t.r === targetR && t.c === targetC);
  if (!valid) return { ok: false, error: 'Invalid move target' };

  unit.r = targetR;
  unit.c = targetC;
  state.ap -= valid.cost;

  addLog(state, 'logMove', {
    player: unit.owner,
    unitType: unit.type,
    x: targetC + 1,
    y: targetR + 1,
    cost: valid.cost,
  });
  finishTurnOrContinue(state);
  return { ok: true, cost: valid.cost, path: valid.path, unitType: unit.type, owner: unit.owner };
}

export function buildWall(state, unitId, targetR, targetC) {
  const unit = getUnitById(state, unitId);
  if (!unit) return { ok: false, error: 'Unit not found' };
  const valid = getBuildWallTargets(state, unit).find((t) => t.r === targetR && t.c === targetC);
  if (!valid) return { ok: false, error: 'Invalid build wall target' };

  state.walls[targetR][targetC] = unit.owner;
  state.ap -= valid.cost;

  addLog(state, 'logBuildWall', {
    player: unit.owner,
    x: targetC + 1,
    y: targetR + 1,
    cost: valid.cost,
  });
  finishTurnOrContinue(state);
  return { ok: true };
}

export function destroyWall(state, unitId, targetR, targetC) {
  const unit = getUnitById(state, unitId);
  if (!unit) return { ok: false, error: 'Unit not found' };
  const valid = getDestroyWallTargets(state, unit).find((t) => t.r === targetR && t.c === targetC);
  if (!valid) return { ok: false, error: 'Invalid destroy wall target' };

  state.walls[targetR][targetC] = 0;
  state.ap -= valid.cost;

  addLog(state, 'logDestroyWall', {
    player: unit.owner,
    x: targetC + 1,
    y: targetR + 1,
    cost: valid.cost,
  });
  finishTurnOrContinue(state);
  return { ok: true };
}

export function attackTarget(state, unitId, targetR, targetC, isVolley = false) {
  const unit = getUnitById(state, unitId);
  if (!unit) return { ok: false, error: 'Unit not found' };
  const valid = getUnitAttackTargets(state, unit).find((t) => t.r === targetR && t.c === targetC);
  if (!valid) return { ok: false, error: 'Invalid attack target' };

  const stats = UNIT_STATS[unit.type];
  const player = unit.owner;

  if (valid.kind === 'wall') {
    state.walls[targetR][targetC] = 0;
    state.ap -= stats.attackCost;
    addLog(state, 'logTankBreakWall', {
      player,
      x: targetC + 1,
      y: targetR + 1,
    });
    finishTurnOrContinue(state);
    return { ok: true, kind: 'wall', dmg: stats.attack };
  }

  const attackers = isVolley
    ? getVolleyAttackers(state, unit.type, targetR, targetC, player)
    : [unit];
  const count = Math.max(1, attackers.length);
  const totalDmg = stats.attack * count;
  state.ap -= stats.attackCost;

  let destroyedType = null;
  if (valid.kind === 'unit') {
    const targetUnit = getUnitAt(state, targetR, targetC);
    targetUnit.hp -= totalDmg;
    addLog(state, count > 1 ? 'logVolleyUnit' : 'logAttackUnit', {
      player,
      count,
      targetType: targetUnit.type,
      x: targetC + 1,
      y: targetR + 1,
      dmg: totalDmg,
      cost: stats.attackCost,
    });
    if (targetUnit.hp <= 0) {
      destroyedType = targetUnit.type;
      state.units = state.units.filter((u) => u.id !== targetUnit.id);
      addLog(state, 'logUnitDestroyed', {
        targetType: targetUnit.type,
        x: targetC + 1,
        y: targetR + 1,
      });
    }
  } else if (valid.kind === 'hq') {
    const hq = getBaseAt(state, targetR, targetC);
    hq.hp = Math.max(0, hq.hp - totalDmg);
    addLog(state, count > 1 ? 'logVolleyHq' : 'logAttackHq', {
      player,
      count,
      dmg: totalDmg,
      hp: hq.hp,
      cost: stats.attackCost,
    });
    if (hq.hp <= 0) {
      state.winner = player;
      state.winReason = 'hq';
      state.phase = 'GAME_OVER';
      addLog(state, 'logVictory', { player });
      return { ok: true, kind: 'hq', dmg: totalDmg, winner: player, attackerType: unit.type };
    }
  }

  finishTurnOrContinue(state);
  return {
    ok: true,
    kind: valid.kind,
    dmg: totalDmg,
    count,
    attackerType: unit.type,
    destroyedType,
    winner: state.winner,
  };
}

/**
 * Walk-and-execute helper: moves the unit to the optimal stand-cell (if needed)
 * and immediately executes `build`, `destroy`, or `attack` on `(targetR, targetC)`.
 * If not possible, does NOT move and returns `{ ok: false }`.
 */
export function walkAndAct(state, unitId, action, targetR, targetC, isVolley = false) {
  const unit = getUnitById(state, unitId);
  if (!unit) return { ok: false, error: 'Unit not found' };

  const plan = planWalkAndAct(state, unit, action, targetR, targetC);
  if (!plan) return { ok: false, error: 'Impossible' };

  const movedPath = plan.moveCost > 0 ? plan.path : null;

  // Move first if needed (without ending turn in between, since we guaranteed totalCost <= ap)
  if (plan.moveCost > 0) {
    unit.r = plan.standR;
    unit.c = plan.standC;
    state.ap -= plan.moveCost;
    addLog(state, 'logMove', {
      player: unit.owner,
      unitType: unit.type,
      x: plan.standC + 1,
      y: plan.standR + 1,
      cost: plan.moveCost,
    });
  }

  let res;
  if (action === 'build') {
    res = buildWall(state, unitId, targetR, targetC);
  } else if (action === 'destroy') {
    if (unit.type === 'tank') {
      res = attackTarget(state, unitId, targetR, targetC, false);
    } else {
      res = destroyWall(state, unitId, targetR, targetC);
    }
  } else if (action === 'attack') {
    res = attackTarget(state, unitId, targetR, targetC, isVolley);
  } else {
    return { ok: false, error: 'Unknown action' };
  }

  return { ...res, path: movedPath, unitType: unit.type, owner: unit.owner };
}

export function getPlayerSummary(state, player) {
  const hq = state.bases.find((b) => b.type === 'hq' && b.owner === player);
  let soldiers = 0;
  let tanks = 0;
  for (const u of state.units) {
    if (u.owner !== player) continue;
    if (u.type === 'soldier') soldiers++;
    else if (u.type === 'tank') tanks++;
  }
  let walls = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (state.walls[r][c] === player) walls++;
    }
  }
  const { barracks, factories } = getFacilities(state, player);
  return {
    hqHp: hq ? hq.hp : 0,
    hqMaxHp: hq ? hq.maxHp : HQ_MAX_HP,
    soldiers,
    tanks,
    walls,
    barracksCount: barracks.length,
    barracksReady: barracks.filter((b) => b.ready).length,
    factoriesCount: factories.length,
    factoriesReady: factories.filter((f) => f.ready).length,
  };
}
