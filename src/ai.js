// Rule + Heuristic AI for Wall Tactics 1.2
// Supports two difficulties:
// - 'easy': picks a fixed match strategy ('rush' or 'expand') and plays straightforwardly.
// - 'tactical': reads player intent (counters rush, contests player expansion),
//   builds multi-barracks for batch production, uses volley attacks, and when
//   ahead with >=2 soldiers + a 2nd barracks, renovates its HQ into a Tank Factory
//   and parks a guardian tank on its HQ!

import {
  BOARD_SIZE,
  UNIT_STATS,
  ORTHO_DIRS,
  RING8_DIRS,
  inBounds,
  getBaseAt,
  getUnitAt,
  countWallsAround,
  inspectBaseFacility,
  getFacilities,
  canProduceSoldiers,
  canProduceTanks,
  getMoveTargets,
  getUnitAttackTargets,
  getVolleyAttackers,
  planWalkAndAct,
  getPlayerSummary,
} from './engine.js';

function manhattan(r1, c1, r2, c2) {
  return Math.abs(r1 - r2) + Math.abs(c1 - c2);
}

function getHq(state, player) {
  return state.bases.find((b) => b.type === 'hq' && b.owner === player);
}

function getNeutralBases(state) {
  return state.bases.filter((b) => b.type === 'neutral');
}

/**
 * Compute the 8 wall cells required for a Barracks around `base`.
 */
function getBarracksRing(base) {
  const cells = [];
  for (const [dr, dc] of RING8_DIRS) {
    const r = base.r + dr;
    const c = base.c + dc;
    if (!inBounds(r, c)) return null;
    cells.push({ r, c });
  }
  return cells;
}

/**
 * Compute the best 10-wall Tank Factory blueprint around `base`.
 * Returns { extCell: {r,c}, wallCells: [{r,c}...], interiorWallToBreak: {r,c}|null } or null.
 */
function getTankFactoryBlueprint(state, base, aiPlayer) {
  let best = null;
  const enemyHq = getHq(state, aiPlayer === 1 ? 2 : 1);

  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = base.r + dr;
    const nc = base.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (getBaseAt(state, nr, nc)) continue;

    const interiorKeys = new Set([`${base.r},${base.c}`, `${nr},${nc}`]);
    const perimeter = new Map();
    for (const [ir, ic] of [[base.r, base.c], [nr, nc]]) {
      for (const [pr, pc] of RING8_DIRS) {
        const rr = ir + pr;
        const cc = ic + pc;
        const key = `${rr},${cc}`;
        if (!interiorKeys.has(key)) {
          perimeter.set(key, { r: rr, c: cc });
        }
      }
    }
    if (perimeter.size !== 10) continue;

    let valid = true;
    let missingWalls = 0;
    const wallCells = [];
    for (const cell of perimeter.values()) {
      if (!inBounds(cell.r, cell.c) || getBaseAt(state, cell.r, cell.c)) {
        valid = false;
        break;
      }
      wallCells.push(cell);
      if (state.walls[cell.r][cell.c] !== aiPlayer) missingWalls++;
    }
    if (!valid) continue;

    // Prefer continuing an ALREADY-STARTED outer extension (never flip-flop!), then fewer missing walls, then open door tie-breaker
    const baseRingKeys = new Set(RING8_DIRS.map(([r0, c0]) => `${base.r + r0},${base.c + c0}`));
    let newOuterBuilt = 0;
    for (const cell of wallCells) {
      if (!baseRingKeys.has(`${cell.r},${cell.c}`) && state.walls[cell.r][cell.c] === aiPlayer) {
        newOuterBuilt++;
      }
    }
    const alreadyOpenBonus = state.walls[nr][nc] === 0 ? 15 : 0;
    const safety = enemyHq ? manhattan(nr, nc, enemyHq.r, enemyHq.c) : 0;
    const score = newOuterBuilt * 45 + alreadyOpenBonus - missingWalls * 10 + safety;
    if (!best || score > best.score) {
      best = {
        extCell: { r: nr, c: nc },
        wallCells,
        missingWalls,
        newOuterBuilt,
        score,
      };
    }
  }
  return best;
}

/**
 * Flood-fill open cells (wall === 0) starting from (startR, startC), optionally pretending
 * (extraWallR, extraWallC) is also a wall. Stops early once `limit` cells are found.
 */
function floodOpenPocket(state, startR, startC, limit = 6, extraWallR = -1, extraWallC = -1) {
  if (!inBounds(startR, startC)) return { cells: [], keys: new Set(), capped: false };
  if (state.walls[startR][startC] !== 0) return { cells: [], keys: new Set(), capped: false };
  if (startR === extraWallR && startC === extraWallC) return { cells: [], keys: new Set(), capped: false };

  const startKey = `${startR},${startC}`;
  const keys = new Set([startKey]);
  const cells = [{ r: startR, c: startC }];
  const queue = [{ r: startR, c: startC }];

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dr, dc] of ORTHO_DIRS) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (!inBounds(nr, nc)) continue;
      if (nr === extraWallR && nc === extraWallC) continue;
      if (state.walls[nr][nc] !== 0) continue;
      const k = `${nr},${nc}`;
      if (keys.has(k)) continue;
      keys.add(k);
      cells.push({ r: nr, c: nc });
      if (cells.length >= limit) {
        return { cells, keys, capped: true };
      }
      queue.push({ r: nr, c: nc });
    }
  }
  return { cells, keys, capped: false };
}

/**
 * Check if a unit is trapped inside ANY small enclosed wall pocket (1-cell barracks,
 * 2-cell tank factory interior, or any <=4-cell sealed room) that does not contain enemy HQ.
 * Returns { trapped: boolean, pocketCells: Array, borderWalls: Array }.
 */
function getUnitEnclosureInfo(state, unit, oppHq) {
  const pocket = floodOpenPocket(state, unit.r, unit.c, 6);
  if (pocket.capped || pocket.cells.length === 0) {
    return { trapped: false, pocketCells: [], borderWalls: [] };
  }
  // If enemy HQ is inside this pocket, we're attacking it, not trapped!
  if (oppHq && pocket.keys.has(`${oppHq.r},${oppHq.c}`)) {
    return { trapped: false, pocketCells: pocket.cells, borderWalls: [] };
  }

  const wallMap = new Map();
  for (const cell of pocket.cells) {
    for (const [dr, dc] of ORTHO_DIRS) {
      const wr = cell.r + dr;
      const wc = cell.c + dc;
      if (!inBounds(wr, wc) || state.walls[wr][wc] === 0) continue;
      const key = `${wr},${wc}`;
      if (!wallMap.has(key)) {
        // Check if the cell on the other side of this wall is open and outside the pocket
        const outR = wr + dr;
        const outC = wc + dc;
        const leadsOutside = inBounds(outR, outC) && state.walls[outR][outC] === 0 && !pocket.keys.has(`${outR},${outC}`);
        wallMap.set(key, { r: wr, c: wc, owner: state.walls[wr][wc], leadsOutside });
      }
    }
  }

  return {
    trapped: true,
    pocketCells: pocket.cells,
    borderWalls: Array.from(wallMap.values()),
  };
}

/**
 * Check if building a wall at (buildR, buildC) would trap ANY non-guardian friendly unit
 * (including a teammate inside a barracks or tank factory interior) in a small closed pocket.
 */
function wouldBuildTrapFriendlyUnit(state, buildR, buildC, aiPlayer, oppHq, difficulty, config) {
  const myUnits = state.units.filter((u) => u.owner === aiPlayer);
  for (const u of myUnits) {
    if (difficulty === 'tactical' && isHqGuardianTank(state, u, aiPlayer, config)) continue;
    if (u.r === buildR && u.c === buildC) return true;
    const after = floodOpenPocket(state, u.r, u.c, 6, buildR, buildC);
    if (!after.capped && !(oppHq && after.keys.has(`${oppHq.r},${oppHq.c}`))) {
      // Would be trapped after this build! Only allow if it was ALREADY trapped in the exact same pocket
      const before = floodOpenPocket(state, u.r, u.c, 6);
      if (before.capped || before.cells.length > after.cells.length) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Evaluate enemy tank threat at cell (r, c) for a soldier of `aiPlayer`.
 * Returns { direct: boolean, near: boolean } where `direct` means an enemy tank has
 * unobstructed 2-cell orthogonal LOS right now (only 3 AP to one-shot a 5 HP soldier).
 */
function getEnemyTankThreatAt(state, r, c, aiPlayer) {
  let direct = false;
  let near = false;
  for (const u of state.units) {
    if (u.owner === aiPlayer || u.type !== 'tank') continue;
    const dr = r - u.r;
    const dc = c - u.c;
    const dist = Math.abs(dr) + Math.abs(dc);
    if (dist === 0) continue;
    if (dist <= 2 && (dr === 0 || dc === 0)) {
      // Check unobstructed LOS
      const stepR = Math.sign(dr);
      const stepC = Math.sign(dc);
      let blocked = false;
      for (let k = 1; k < dist; k++) {
        if (state.walls[u.r + stepR * k][u.c + stepC * k] !== 0) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        direct = true;
        near = true;
        break;
      }
    } else if (dist <= 3) {
      near = true;
    }
  }
  return { direct, near };
}

/**
 * Check if a unit is a Guardian Tank parked on AI's own HQ.
 * Lazily assigns a persistent role to each AI tank: 30% 'guard' (stays on HQ), 70% 'assault' (goes out to fight).
 */
function isHqGuardianTank(state, unit, aiPlayer, config = {}) {
  if (unit.type !== 'tank' || unit.owner !== aiPlayer) return false;
  const hq = getHq(state, aiPlayer);
  if (!hq || unit.r !== hq.r || unit.c !== hq.c) return false;

  if (!unit.aiRole) {
    if (config.forceTankRole) {
      unit.aiRole = config.forceTankRole;
    } else {
      unit.aiRole = Math.random() < 0.3 ? 'guard' : 'assault';
    }
  }
  return unit.aiRole === 'guard';
}

/**
 * Compute a siege wall-building plan to breach a sealed enemy HQ (works for BOTH
 * 8-wall Barracks AND 10-wall Tank Factories, plus stepping-stone outer walling!).
 * Returns:
 * - null if enemy HQ is already reachable from outside (open pocket)
 * - { kind: 'breach', wallCell, standCell } if standCell already has friendly > enemy
 * - { kind: 'siege_build', wallCell, standCell, buildCells, friendlyCount } with legal build spots
 */
function getHqSiegePlan(state, aiPlayer) {
  const opp = aiPlayer === 1 ? 2 : 1;
  const oppHq = getHq(state, opp);
  const aiHq = getHq(state, aiPlayer);
  if (!oppHq) return null;

  // Use BFS from oppHq to check if enemy HQ is ACTUALLY sealed (handles 1-cell barracks & 2-cell tank factory!)
  const hqPocket = floodOpenPocket(state, oppHq.r, oppHq.c, 6);
  if (hqPocket.capped) {
    // Enemy HQ is open to the outside world -> no siege walling needed!
    return null;
  }

  // Collect all unique breach candidates: enemy wall W bordering hqPocket + open outside stand cell S
  const seenPairs = new Set();
  let bestOption = null;

  for (const pCell of hqPocket.cells) {
    for (const [dr, dc] of ORTHO_DIRS) {
      const wr = pCell.r + dr;
      const wc = pCell.c + dc;
      if (!inBounds(wr, wc) || state.walls[wr][wc] !== opp) continue;

      // Any open cell S orthogonally adjacent to W that is OUTSIDE hqPocket can breach W!
      for (const [sdr, sdc] of ORTHO_DIRS) {
        const sr = wr + sdr;
        const sc = wc + sdc;
        if (!inBounds(sr, sc)) continue;
        if (hqPocket.keys.has(`${sr},${sc}`)) continue;
        if (state.walls[sr][sc] !== 0) continue;
        if (getBaseAt(state, sr, sc)) continue;

        const pairKey = `${wr},${wc}|${sr},${sc}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const { friendly, enemy } = countWallsAround(state, sr, sc, aiPlayer);
        const distFromAi = aiHq ? manhattan(sr, sc, aiHq.r, aiHq.c) : 0;

        if (friendly > enemy) {
          return { kind: 'breach', wallCell: { r: wr, c: wc }, standCell: { r: sr, c: sc } };
        }

        // 1. Direct ring-8 build cells around standCell (sr, sc) that are legally buildable RIGHT NOW
        const directCells = [];
        const blockedRingCells = [];
        for (const [rr, cc] of RING8_DIRS) {
          const br = sr + rr;
          const bc = sc + cc;
          if (!inBounds(br, bc)) continue;
          if (hqPocket.keys.has(`${br},${bc}`)) continue;
          if (state.walls[br][bc] !== 0) continue;
          if (getBaseAt(state, br, bc)) continue;
          const around = countWallsAround(state, br, bc, aiPlayer);
          if (around.friendly >= around.enemy) {
            directCells.push({ r: br, c: bc, distToOppHq: manhattan(br, bc, oppHq.r, oppHq.c) });
          } else {
            blockedRingCells.push({ r: br, c: bc });
          }
        }

        let buildCells = directCells;
        let isSteppingStone = false;

        // 2. Stepping-stone fallback: if all ring-8 cells around S are suppressed by enemy walls,
        // find legal outer build cells adjacent to those blocked ring cells to establish a friendly foothold!
        if (buildCells.length === 0 && blockedRingCells.length > 0) {
          const stepMap = new Map();
          for (const blk of blockedRingCells) {
            for (const [rr, cc] of RING8_DIRS) {
              const br = blk.r + rr;
              const bc = blk.c + cc;
              const k = `${br},${bc}`;
              if (stepMap.has(k)) continue;
              if (!inBounds(br, bc) || hqPocket.keys.has(k)) continue;
              if (state.walls[br][bc] !== 0 || getBaseAt(state, br, bc)) continue;
              const around = countWallsAround(state, br, bc, aiPlayer);
              if (around.friendly >= around.enemy) {
                stepMap.set(k, { r: br, c: bc, distToOppHq: manhattan(br, bc, oppHq.r, oppHq.c) });
              }
            }
          }
          buildCells = Array.from(stepMap.values());
          isSteppingStone = true;
        }

        if (buildCells.length === 0) continue;

        // Prefer direct breach sides with more existing AI walls, fewer enemy walls, and closer to AI HQ
        const directBonus = isSteppingStone ? 0 : 25;
        const score = directBonus + friendly * 20 - enemy * 8 - distFromAi * 1.5;
        if (!bestOption || score > bestOption.score) {
          bestOption = {
            kind: 'siege_build',
            wallCell: { r: wr, c: wc },
            standCell: { r: sr, c: sc },
            buildCells,
            friendlyCount: friendly,
            score,
          };
        }
      }
    }
  }

  return bestOption;
}

/**
 * Analyze human player's current behavior for Tactical AI.
 */
function analyzePlayerBehavior(state, aiPlayer) {
  const opp = aiPlayer === 1 ? 2 : 1;
  const aiHq = getHq(state, aiPlayer);
  const oppHq = getHq(state, opp);
  const oppUnits = state.units.filter((u) => u.owner === opp);

  // 1. Detect Player Rush: enemy units close to AI HQ or already crossing midline
  let rushThreat = 0;
  let nearestInvader = null;
  let nearestInvaderDist = Infinity;

  for (const u of oppUnits) {
    const dToAiHq = manhattan(u.r, u.c, aiHq.r, aiHq.c);
    const dToOppHq = manhattan(u.r, u.c, oppHq.r, oppHq.c);
    if (dToAiHq < nearestInvaderDist) {
      nearestInvaderDist = dToAiHq;
      nearestInvader = u;
    }
    if (dToAiHq <= 6 || dToAiHq < dToOppHq) {
      rushThreat += u.type === 'tank' ? 3 : 1.5;
    }
  }

  // 2. Detect Player Expansion target: which neutral base is player trying to claim?
  let contestedNeutral = null;
  let bestContestScore = 0;
  for (const nb of getNeutralBases(state)) {
    const fac = inspectBaseFacility(state, nb);
    const { friendly: aiWalls, enemy: oppWalls } = countWallsAround(state, nb.r, nb.c, aiPlayer);
    const oppNear = oppUnits.filter((u) => manhattan(u.r, u.c, nb.r, nb.c) <= 3).length;
    let score = oppWalls * 3 + oppNear * 4;
    if (fac && fac.owner === opp) score += 10;
    if (fac && fac.owner === aiPlayer) score = 0; // Already ours
    if (score > bestContestScore) {
      bestContestScore = score;
      contestedNeutral = nb;
    }
  }

  return {
    isPlayerRushing: rushThreat >= 1.5,
    nearestInvader,
    nearestInvaderDist,
    contestedNeutral,
  };
}

/**
 * Pick the best neutral base for AI to expand to.
 */
function pickExpansionBase(state, aiPlayer, contestedNeutral) {
  if (contestedNeutral) return contestedNeutral;
  const aiHq = getHq(state, aiPlayer);
  let best = null;
  let bestScore = -Infinity;

  for (const nb of getNeutralBases(state)) {
    const fac = inspectBaseFacility(state, nb);
    if (fac && fac.owner === aiPlayer) continue;
    const { friendly, enemy } = countWallsAround(state, nb.r, nb.c, aiPlayer);
    const dist = manhattan(nb.r, nb.c, aiHq.r, aiHq.c);
    const score = friendly * 4 - enemy * 2 - dist;
    if (score > bestScore) {
      bestScore = score;
      best = nb;
    }
  }
  return best;
}

/**
 * Determine whether Tactical AI should expand its HQ into a 10-wall Tank Factory.
 * Rule from user: once the 3rd soldier is out and front-line combat is NOT intense,
 * the newly exited soldier directly expands HQ into a Tank Factory (which can produce
 * both tanks and soldiers!).
 */
function shouldRenovateHqToTankFactory(state, aiPlayer, behavior) {
  const aiHq = getHq(state, aiPlayer);
  const summary = getPlayerSummary(state, aiPlayer);
  const myUnits = state.units.filter((u) => u.owner === aiPlayer);
  const oppUnits = state.units.filter((u) => u.owner !== aiPlayer);

  // Need at least 3 soldiers produced (or currently alive) and at least 1 soldier outside HQ to build
  const produced = state.stats?.soldiersProduced?.[aiPlayer] ?? summary.soldiers;
  if (produced < 3 && summary.soldiers < 3) return false;
  if (summary.soldiers < 1) return false;

  // Front line must NOT be intense: no enemy close to AI HQ, and no active close-quarters clash
  if (behavior.nearestInvaderDist <= 4) return false;
  const activeClash = myUnits.some((u) =>
    oppUnits.some((e) => manhattan(u.r, u.c, e.r, e.c) <= 2)
  );
  if (activeClash) return false;

  // Already has a tank on HQ or HQ is already a Tank Factory? Done!
  const onHq = getUnitAt(state, aiHq.r, aiHq.c);
  if (onHq && onHq.owner === aiPlayer && onHq.type === 'tank') return false;

  const { barracks, factories } = getFacilities(state, aiPlayer);
  if (factories.some((f) => f.baseId === aiHq.id)) return false;

  // If opponent already has a tank or tank factory, do NOT tear down our ONLY production facility
  // unless HQ renovation is already almost complete (<= 1 outer wall missing).
  const opp = aiPlayer === 1 ? 2 : 1;
  const oppHasTankThreat =
    oppUnits.some((u) => u.type === 'tank') ||
    getFacilities(state, opp).factories.length > 0;
  const hasBackupFacility =
    barracks.some((b) => b.baseId !== aiHq.id) ||
    factories.some((f) => f.baseId !== aiHq.id);
  if (oppHasTankThreat && !hasBackupFacility) {
    const bp = getTankFactoryBlueprint(state, aiHq, aiPlayer);
    if (!bp || bp.missingWalls > 1) return false;
  }

  return true;
}

/**
 * Pick the best next atomic action for `aiPlayer`.
 * `config`: { difficulty: 'easy' | 'tactical', easyPlan?: 'rush' | 'expand' }
 */
export function chooseNextAiAction(state, aiPlayer, config = {}) {
  if (state.phase !== 'ACTION' || state.currentPlayer !== aiPlayer || state.ap <= 0) {
    return null;
  }

  const difficulty = config.difficulty || 'tactical';
  const easyPlan = config.easyPlan || 'rush';
  const opp = aiPlayer === 1 ? 2 : 1;
  const aiHq = getHq(state, aiPlayer);
  const oppHq = getHq(state, opp);
  const myUnits = state.units.filter((u) => u.owner === aiPlayer);
  const oppUnits = state.units.filter((u) => u.owner === opp);

  const behavior = difficulty === 'tactical'
    ? analyzePlayerBehavior(state, aiPlayer)
    : { isPlayerRushing: false, nearestInvader: null, nearestInvaderDist: Infinity, contestedNeutral: null };

  const aiPower = myUnits.reduce((sum, u) => sum + (u.type === 'tank' ? 3 : 1), 0);
  const oppPower = oppUnits.reduce((sum, u) => sum + (u.type === 'tank' ? 3 : 1), 0);
  const isOutnumbered = oppPower >= aiPower + 2;

  const candidates = []; // { score, action }
  const pushCandidate = (score, action) => {
    const jitter = difficulty === 'easy' ? (Math.random() * 4 - 2) : (Math.random() * 0.4);
    candidates.push({ score: score + jitter, action });
  };

  // ==================== 1. PRODUCTION ====================
  const { barracks, factories } = getFacilities(state, aiPlayer);
  const readyBarracks = barracks.filter((b) => b.ready);
  const readyFactories = factories.filter((f) => f.ready);

  if (canProduceTanks(state, aiPlayer)) {
    const hqFactoryReady = readyFactories.some((f) => f.baseId === aiHq.id);
    pushCandidate(hqFactoryReady ? 285 : 260 + readyFactories.length * 25, { type: 'produce_tank' });
  }

  if (canProduceSoldiers(state, aiPlayer)) {
    const soldierCount = myUnits.filter((u) => u.type === 'soldier').length;
    let prodScore = 105 + readyBarracks.length * 26;
    if (soldierCount === 0) prodScore += 140;
    else if (soldierCount === 1) prodScore += 35;
    else if (soldierCount === 2) prodScore += 10;
    else if (soldierCount >= 5) prodScore -= 40;
    if (isOutnumbered) prodScore += 45; // Retreat & reinforce when outnumbered!
    pushCandidate(prodScore, { type: 'produce_soldier' });
  }

  // ==================== 2. COMBAT (ATTACK, VOLLEY & MULTI-HIT KILL) ====================
  for (const unit of myUnits) {
    const stats = UNIT_STATS[unit.type];
    const isGuardian = difficulty === 'tactical' && isHqGuardianTank(state, unit, aiPlayer, config);

    // 2a. Immediate attacks (standing in place)
    const immTargets = getUnitAttackTargets(state, unit);
    for (const tgt of immTargets) {
      const hitsThisTurn = Math.max(1, Math.floor(state.ap / stats.attackCost));

      if (tgt.kind === 'hq') {
        const volleyers = getVolleyAttackers(state, unit.type, tgt.r, tgt.c, aiPlayer);
        const useVolley = volleyers.length >= 2 && (difficulty === 'tactical' || hitsThisTurn >= 2);
        const dmgPerHit = stats.attack * (useVolley ? volleyers.length : 1);
        const totalTurnDmg = dmgPerHit * hitsThisTurn;
        const lethal = totalTurnDmg >= oppHq.hp;
        pushCandidate(lethal ? 1000 : 225 + totalTurnDmg * 20, {
          type: 'attack',
          unitId: unit.id,
          r: tgt.r,
          c: tgt.c,
          isVolley: useVolley,
        });
      } else if (tgt.kind === 'unit') {
        const enemy = getUnitAt(state, tgt.r, tgt.c);
        const volleyers = getVolleyAttackers(state, unit.type, tgt.r, tgt.c, aiPlayer);
        const useVolley = volleyers.length >= 2 && (difficulty === 'tactical' || hitsThisTurn >= 2);
        const dmgPerHit = stats.attack * (useVolley ? volleyers.length : 1);
        const totalTurnDmg = dmgPerHit * hitsThisTurn;
        const killThisTurn = enemy && totalTurnDmg >= enemy.hp;
        const oneShotKill = enemy && dmgPerHit >= enemy.hp;
        const enemyValue = enemy?.type === 'tank' ? 120 : 95;

        let score = 155 + totalTurnDmg * 16;
        if (killThisTurn) score += enemyValue; // e.g. 5 AP adjacent to 5 HP soldier => ~330+ (easily beats produce!)
        if (oneShotKill) score += 35;
        if (useVolley) score += 40;
        if (enemy && manhattan(enemy.r, enemy.c, aiHq.r, aiHq.c) <= 4) score += 45;
        pushCandidate(score, {
          type: 'attack',
          unitId: unit.id,
          r: tgt.r,
          c: tgt.c,
          isVolley: useVolley,
        });
      } else if (tgt.kind === 'wall' && tgt.wallOwner === opp && !isGuardian) {
        const nearOppHq = manhattan(tgt.r, tgt.c, oppHq.r, oppHq.c) <= 2;
        pushCandidate(nearOppHq ? 145 : 95, {
          type: 'attack',
          unitId: unit.id,
          r: tgt.r,
          c: tgt.c,
          isVolley: false,
        });
      }
    }

    // 2b. Walk-and-attack (don't move HQ Guardian Tank off HQ unless lethal on enemy HQ)
    if (!isGuardian) {
      const hqPlan = planWalkAndAct(state, unit, 'attack', oppHq.r, oppHq.c);
      if (hqPlan && hqPlan.moveCost > 0) {
        const remHits = Math.max(1, Math.floor((state.ap - hqPlan.moveCost) / stats.attackCost));
        const totalTurnDmg = stats.attack * remHits;
        const lethal = totalTurnDmg >= oppHq.hp;
        pushCandidate(lethal ? 980 : 200 + totalTurnDmg * 14 - hqPlan.moveCost * 8, {
          type: 'walk_and_act',
          unitId: unit.id,
          action: 'attack',
          r: oppHq.r,
          c: oppHq.c,
          isVolley: false,
        });
      }

      for (const enemy of oppUnits) {
        const plan = planWalkAndAct(state, unit, 'attack', enemy.r, enemy.c);
        if (plan && plan.moveCost > 0) {
          const remHits = Math.max(1, Math.floor((state.ap - plan.moveCost) / stats.attackCost));
          const totalTurnDmg = stats.attack * remHits;
          const killThisTurn = totalTurnDmg >= enemy.hp;
          const enemyValue = enemy.type === 'tank' ? 115 : 85;
          let score = 140 + totalTurnDmg * 14 + (killThisTurn ? enemyValue : 0) - plan.moveCost * 10;
          if (manhattan(enemy.r, enemy.c, aiHq.r, aiHq.c) <= 4) score += 40;
          // Don't suicide a lone soldier into a healthy enemy tank unless killing it or volleying!
          if (unit.type === 'soldier' && enemy.type === 'tank' && !killThisTurn && enemy.hp - totalTurnDmg >= 4) {
            const volleyers = getVolleyAttackers(state, 'soldier', enemy.r, enemy.c, aiPlayer);
            if (volleyers.length < 2) score -= 110;
          }
          // Tank kiting bonus: prefer shooting enemy soldiers from range 2 rather than melee range 1
          if (unit.type === 'tank' && enemy.type === 'soldier') {
            const standDist = manhattan(plan.standR, plan.standC, enemy.r, enemy.c);
            if (standDist === 2) score += 18;
          }
          pushCandidate(score, {
            type: 'walk_and_act',
            unitId: unit.id,
            action: 'attack',
            r: enemy.r,
            c: enemy.c,
            isVolley: false,
          });
        }
      }
    }
  }

  // Decide early whether Tactical AI is expanding its HQ into a Tank Factory
  const renovateHq = difficulty === 'tactical' && shouldRenovateHqToTankFactory(state, aiPlayer, behavior);
  const hqBlueprint = renovateHq ? getTankFactoryBlueprint(state, aiHq, aiPlayer) : null;
  let hqBuilderId = null;
  if (renovateHq && hqBlueprint) {
    let bestD = Infinity;
    for (const u of myUnits) {
      if (u.type !== 'soldier') continue;
      if (u.r === aiHq.r && u.c === aiHq.c) continue;
      const d = manhattan(u.r, u.c, hqBlueprint.extCell.r, hqBlueprint.extCell.c);
      if (d < bestD) {
        bestD = d;
        hqBuilderId = u.id;
      }
    }
  }

  // Detect urgent HQ reseal situation: AI has NO enclosed production facility at all,
  // and its own HQ is missing 1 wall (and empty inside) — skip if we're actively expanding HQ into a Tank Factory!
  let urgentHqGap = null;
  let resealSoldierId = null;
  if (!renovateHq && barracks.length === 0 && factories.length === 0 && !getUnitAt(state, aiHq.r, aiHq.c)) {
    const hqRing = getBarracksRing(aiHq);
    if (hqRing) {
      const missing = hqRing.filter((cell) => state.walls[cell.r][cell.c] !== aiPlayer);
      if (missing.length === 1 && state.walls[missing[0].r][missing[0].c] === 0) {
        urgentHqGap = missing[0];
        let bestD = Infinity;
        for (const u of myUnits) {
          if (u.type !== 'soldier') continue;
          const d = manhattan(u.r, u.c, urgentHqGap.r, urgentHqGap.c);
          if (d < bestD) {
            bestD = d;
            resealSoldierId = u.id;
          }
        }
      }
    }
  }

  // Detect in-progress neutral barracks construction: once AI starts walling a neutral base,
  // dedicate the closest available soldier to FINISH it instead of wandering away!
  let committedNeutral = null;
  let neutralBuilderId = null;
  let bestNeutralProgress = 0;
  for (const nb of getNeutralBases(state)) {
    const fac = inspectBaseFacility(state, nb);
    if (fac && fac.owner === aiPlayer) continue;
    const ring = getBarracksRing(nb);
    if (!ring) continue;
    const built = ring.filter((c) => state.walls[c.r][c.c] === aiPlayer).length;
    const enemyWallsHere = ring.filter((c) => state.walls[c.r][c.c] === opp).length;
    const unitInside = getUnitAt(state, nb.r, nb.c);
    // Don't seal the last wall while a friendly unit is still inside trying to walk out!
    if (built === 7 && unitInside && unitInside.owner === aiPlayer) continue;
    if (built >= 1 && built < 8 && enemyWallsHere <= built) {
      if (built > bestNeutralProgress) {
        bestNeutralProgress = built;
        committedNeutral = nb;
      }
    }
  }
  if (committedNeutral) {
    let bestD = Infinity;
    for (const u of myUnits) {
      if (u.type !== 'soldier' || u.id === hqBuilderId || u.id === resealSoldierId) continue;
      const d = manhattan(u.r, u.c, committedNeutral.r, committedNeutral.c);
      if (d < bestD) {
        bestD = d;
        neutralBuilderId = u.id;
      }
    }
  }

  // ==================== 3. BARRACKS DOOR LOOP (OPEN -> EXIT -> RESEAL) ====================
  for (const unit of myUnits) {
    const isGuardian = difficulty === 'tactical' && isHqGuardianTank(state, unit, aiPlayer, config);
    if (isGuardian) continue; // Guardian Tank stays parked on HQ!

    // 3a. Unit trapped inside ANY closed pocket (1-cell barracks, 2-cell factory interior, etc.) -> break out!
    const enclosure = getUnitEnclosureInfo(state, unit, oppHq);
    if (enclosure.trapped) {
      let bestDoor = null;
      let bestDoorScore = -Infinity;
      for (const w of enclosure.borderWalls) {
        if (unit.type === 'soldier') {
          const plan = planWalkAndAct(state, unit, 'destroy', w.r, w.c);
          if (!plan) continue;
          const dEnemy = manhattan(w.r, w.c, oppHq.r, oppHq.c);
          const outsideBonus = w.leadsOutside ? 45 : 0;
          const enemyWallBonus = w.owner === opp ? 12 : 0;
          const score = 195 + outsideBonus + enemyWallBonus - dEnemy * 2 - plan.totalCost * 4;
          if (score > bestDoorScore) {
            bestDoorScore = score;
            bestDoor = { action: 'destroy', r: w.r, c: w.c };
          }
        } else if (unit.type === 'tank') {
          const plan = planWalkAndAct(state, unit, 'attack', w.r, w.c);
          if (!plan) continue;
          const dEnemy = manhattan(w.r, w.c, oppHq.r, oppHq.c);
          const outsideBonus = w.leadsOutside ? 45 : 0;
          const score = 195 + outsideBonus - dEnemy * 2 - plan.totalCost * 4;
          if (score > bestDoorScore) {
            bestDoorScore = score;
            bestDoor = { action: 'attack', r: w.r, c: w.c };
          }
        }
      }
      if (bestDoor) {
        pushCandidate(bestDoorScore, {
          type: 'walk_and_act',
          unitId: unit.id,
          action: bestDoor.action,
          r: bestDoor.r,
          c: bestDoor.c,
          isVolley: false,
        });
      }
      continue;
    }

    // 3b. Unit standing on a base cell with an open door -> step OUTSIDE the base!
    const baseHere = getBaseAt(state, unit.r, unit.c);
    if (baseHere) {
      const moves = getMoveTargets(state, unit);
      // Find the open door cell on this base's ring so we stop right next to it for easy resealing
      const ring = getBarracksRing(baseHere) || [];
      const openDoors = ring.filter((cell) => state.walls[cell.r][cell.c] === 0);
      let bestExit = null;
      let bestExitScore = -Infinity;
      for (const m of moves) {
        const distFromBase = manhattan(m.r, m.c, baseHere.r, baseHere.c);
        // Must leave the base cell and ideally stand right outside the door (distance 1 from door, distance 2 from base)
        let score = 155;
        if (distFromBase === 2) score += 26;
        else if (distFromBase === 1) score += 10;
        else score -= (distFromBase - 2) * 14; // Don't sprint far away before resealing!
        if (openDoors.length === 1) {
          const distToDoor = manhattan(m.r, m.c, openDoors[0].r, openDoors[0].c);
          if (distToDoor === 1 && distFromBase >= 2) score += 30;
        }
        const dEnemy = manhattan(m.r, m.c, oppHq.r, oppHq.c);
        score -= dEnemy * 0.8;
        if (score > bestExitScore) {
          bestExitScore = score;
          bestExit = m;
        }
      }
      if (bestExit) {
        pushCandidate(bestExitScore, {
          type: 'move',
          unitId: unit.id,
          r: bestExit.r,
          c: bestExit.c,
        });
      }
    }
  }

  // 3c. Reseal any base that is missing only 1 wall to become a ready Barracks!
  for (const base of state.bases) {
    if (base.type === 'hq' && base.owner !== aiPlayer) continue;
    if (base.id === aiHq.id && renovateHq) continue; // Don't reseal as barracks if renovating HQ to Tank Factory
    if (getUnitAt(state, base.r, base.c)) continue; // Don't lock a unit inside!

    const ring = getBarracksRing(base);
    if (!ring) continue;
    const missing = ring.filter((cell) => state.walls[cell.r][cell.c] !== aiPlayer);
    if (missing.length === 1 && state.walls[missing[0].r][missing[0].c] === 0) {
      const gap = missing[0];
      if (wouldBuildTrapFriendlyUnit(state, gap.r, gap.c, aiPlayer, oppHq, difficulty, config)) continue;
      const isUrgentHq = urgentHqGap && base.id === aiHq.id;
      for (const unit of myUnits) {
        if (unit.type !== 'soldier') continue;
        const plan = planWalkAndAct(state, unit, 'build', gap.r, gap.c);
        // CRITICAL: never step back INSIDE the base to seal the door and trap yourself!
        if (plan && !(plan.standR === base.r && plan.standC === base.c)) {
          const baseScore = isUrgentHq ? 520 : (base.id === aiHq.id ? 210 : 175);
          pushCandidate(baseScore - plan.totalCost * 4, {
            type: 'walk_and_act',
            unitId: unit.id,
            action: 'build',
            r: gap.r,
            c: gap.c,
            isVolley: false,
          });
        }
      }
    }
  }

  // ==================== 4. TACTICAL HQ -> TANK FACTORY RENOVATION ====================
  if (renovateHq && hqBlueprint) {
    const bp = hqBlueprint;
    const outerMissing = bp.wallCells.filter((c) => state.walls[c.r][c.c] === 0);
    if (outerMissing.length > 0) {
      for (const gap of outerMissing) {
        // CRITICAL: never seal a teammate inside HQ or extCell!
        if (wouldBuildTrapFriendlyUnit(state, gap.r, gap.c, aiPlayer, oppHq, difficulty, config)) continue;
        for (const unit of myUnits) {
          if (unit.type !== 'soldier') continue;
          const plan = planWalkAndAct(state, unit, 'build', gap.r, gap.c);
          if (
            plan &&
            !(plan.standR === aiHq.r && plan.standC === aiHq.c) &&
            !(plan.standR === bp.extCell.r && plan.standC === bp.extCell.c)
          ) {
            const builderBonus = unit.id === hqBuilderId ? 25 : 0;
            pushCandidate(260 + builderBonus - plan.totalCost * 4, {
              type: 'walk_and_act',
              unitId: unit.id,
              action: 'build',
              r: gap.r,
              c: gap.c,
              isVolley: false,
            });
          }
        }
      }
    } else if (state.walls[bp.extCell.r][bp.extCell.c] === aiPlayer) {
      for (const unit of myUnits) {
        if (unit.type !== 'soldier') continue;
        const plan = planWalkAndAct(state, unit, 'destroy', bp.extCell.r, bp.extCell.c);
        if (plan) {
          pushCandidate(280 - plan.totalCost * 4, {
            type: 'walk_and_act',
            unitId: unit.id,
            action: 'destroy',
            r: bp.extCell.r,
            c: bp.extCell.c,
            isVolley: false,
          });
        }
      }
    }
  }

  // ==================== 5. EXPANSION (BUILD NEUTRAL BARRACKS) & SIEGE WALL-BUILDING ====================
  const mySoldierCount = myUnits.filter((u) => u.type === 'soldier').length;
  const totalFacilities = barracks.length + factories.length;
  // Once AI already has >=2 facilities (e.g. HQ + 1 neutral barracks), stop chasing a 3rd neutral base
  // and focus on sieging and destroying the enemy HQ!
  const enoughFacilitiesToSiege = totalFacilities >= 2 && !isOutnumbered;
  const wantExpand =
    !enoughFacilitiesToSiege && (
      Boolean(committedNeutral) ||
      isOutnumbered ||
      (difficulty === 'easy' && (easyPlan === 'expand' || mySoldierCount >= 2)) ||
      (difficulty === 'tactical' && !behavior.isPlayerRushing)
    );

  const expansionTarget = (!enoughFacilitiesToSiege && committedNeutral) || (wantExpand
    ? pickExpansionBase(state, aiPlayer, behavior.contestedNeutral)
    : null);

  if (expansionTarget) {
    const ring = getBarracksRing(expansionTarget);
    if (ring) {
      const existingWalls = ring.filter((c) => state.walls[c.r][c.c] === aiPlayer).length;
      const isCommitted = Boolean(committedNeutral && expansionTarget.id === committedNeutral.id);
      const progressBonus = existingWalls * 16 + (existingWalls >= 5 ? 30 : 0) + (isCommitted ? 45 : 0);
      const isCenterBase = expansionTarget.r === 5 && expansionTarget.c === 5;
      const centerBonus = isCenterBase ? 12 : 0;
      const recoverBonus = isOutnumbered ? 28 : 0;

      const unitInsideExp = getUnitAt(state, expansionTarget.r, expansionTarget.c);
      const wouldTrapTeammate = existingWalls >= 7 && unitInsideExp && unitInsideExp.owner === aiPlayer;

      for (const cell of ring) {
        if (state.walls[cell.r][cell.c] === 0 && !wouldTrapTeammate) {
          if (wouldBuildTrapFriendlyUnit(state, cell.r, cell.c, aiPlayer, oppHq, difficulty, config)) continue;
          for (const unit of myUnits) {
            if (unit.type !== 'soldier') continue;
            const plan = planWalkAndAct(state, unit, 'build', cell.r, cell.c);
            if (plan && !(plan.standR === expansionTarget.r && plan.standC === expansionTarget.c)) {
              const contestBonus = behavior.contestedNeutral?.id === expansionTarget.id ? 22 : 0;
              const builderBonus = unit.id === neutralBuilderId ? 25 : 0;
              pushCandidate(135 + progressBonus + centerBonus + contestBonus + recoverBonus + builderBonus - plan.totalCost * 4, {
                type: 'walk_and_act',
                unitId: unit.id,
                action: 'build',
                r: cell.r,
                c: cell.c,
                isVolley: false,
              });
            }
          }
        } else if (state.walls[cell.r][cell.c] === opp) {
          for (const unit of myUnits) {
            const plan = planWalkAndAct(state, unit, 'destroy', cell.r, cell.c);
            if (plan) {
              pushCandidate(140 + progressBonus - plan.totalCost * 4, {
                type: 'walk_and_act',
                unitId: unit.id,
                action: 'destroy',
                r: cell.r,
                c: cell.c,
                isVolley: false,
              });
            }
          }
        }
      }
    }
  }

  // Siege enemy HQ walls: whenever NOT outnumbered, OR whenever any soldier is already outside enemy HQ!
  const hasSoldierNearOppHq = myUnits.some(
    (u) => u.type === 'soldier' && manhattan(u.r, u.c, oppHq.r, oppHq.c) <= 5
  );
  const siegePlan = (!isOutnumbered || hasSoldierNearOppHq) ? getHqSiegePlan(state, aiPlayer) : null;
  const siegeUrgeBonus = (enoughFacilitiesToSiege || myUnits.length >= 3 || hasSoldierNearOppHq) ? 45 : 0;
  if (siegePlan) {
    if (siegePlan.kind === 'breach') {
      for (const unit of myUnits) {
        if (difficulty === 'tactical' && isHqGuardianTank(state, unit, aiPlayer, config)) continue;
        const plan = planWalkAndAct(state, unit, 'destroy', siegePlan.wallCell.r, siegePlan.wallCell.c);
        if (plan) {
          pushCandidate(265 + siegeUrgeBonus - plan.totalCost * 4, {
            type: 'walk_and_act',
            unitId: unit.id,
            action: 'destroy',
            r: siegePlan.wallCell.r,
            c: siegePlan.wallCell.c,
            isVolley: false,
          });
        }
      }
    } else if (siegePlan.kind === 'siege_build') {
      for (const bCell of siegePlan.buildCells) {
        // Skip if an enemy is right next to this specific siege wall spot or if it would trap a friendly unit
        const enemyBlockingSpot = oppUnits.some((e) => manhattan(e.r, e.c, bCell.r, bCell.c) <= 1);
        if (enemyBlockingSpot) continue;
        if (wouldBuildTrapFriendlyUnit(state, bCell.r, bCell.c, aiPlayer, oppHq, difficulty, config)) continue;
        for (const unit of myUnits) {
          if (unit.type !== 'soldier') continue;
          const enemyRightHere = oppUnits.some((e) => manhattan(e.r, e.c, unit.r, unit.c) <= 1);
          if (enemyRightHere) continue;
          const plan = planWalkAndAct(state, unit, 'build', bCell.r, bCell.c);
          if (plan) {
            const threat = getEnemyTankThreatAt(state, plan.standR, plan.standC, aiPlayer);
            const threatPenalty = threat.direct ? 90 : 0;
            const siegeScore = 185 + siegeUrgeBonus + siegePlan.friendlyCount * 18 - plan.totalCost * 4 - threatPenalty;
            pushCandidate(siegeScore, {
              type: 'walk_and_act',
              unitId: unit.id,
              action: 'build',
              r: bCell.r,
              c: bCell.c,
              isVolley: false,
            });
          }
        }
      }
    }
  }

  // Also allow assault tanks (or soldiers if already holding wall majority) to break any enemy HQ wall
  const oppHqRing = getBarracksRing(oppHq) || [];
  for (const wCell of oppHqRing) {
    if (state.walls[wCell.r][wCell.c] !== opp) continue;
    for (const unit of myUnits) {
      if (difficulty === 'tactical' && isHqGuardianTank(state, unit, aiPlayer, config)) continue;
      const plan = planWalkAndAct(state, unit, 'destroy', wCell.r, wCell.c);
      if (plan) {
        pushCandidate(145 - plan.totalCost * 5, {
          type: 'walk_and_act',
          unitId: unit.id,
          action: 'destroy',
          r: wCell.r,
          c: wCell.c,
          isVolley: false,
        });
      }
    }
  }

  // ==================== 6. STRATEGIC MOVEMENT ====================
  const otherMovableUnitsExist = (excludeId) =>
    myUnits.some((u) => {
      if (u.id === excludeId) return false;
      if (difficulty === 'tactical' && isHqGuardianTank(state, u, aiPlayer, config)) return false;
      return getMoveTargets(state, u).length > 0;
    });

  for (const unit of myUnits) {
    if (difficulty === 'tactical' && isHqGuardianTank(state, unit, aiPlayer, config)) continue;

    const moves = getMoveTargets(state, unit);
    if (moves.length === 0) continue;

    // If trapped in a small closed pocket (waiting for 3 AP to break out) and another free unit can move,
    // don't waste AP bouncing back and forth inside the pocket!
    const unitEnc = getUnitEnclosureInfo(state, unit, oppHq);
    if (unitEnc.trapped && otherMovableUnitsExist(unit.id)) {
      continue;
    }

    // Survival rule: if AI has NO enclosed barracks and this soldier is assigned to reseal HQ,
    // if ALREADY parked right next to the gap (dGap === 1) and other units can move, DON'T move this builder!
    if (urgentHqGap && unit.id === resealSoldierId) {
      const curDist = manhattan(unit.r, unit.c, urgentHqGap.r, urgentHqGap.c);
      if (curDist === 1 && otherMovableUnitsExist(unit.id)) {
        continue; // Stay parked on the repair spot; let other units use remaining AP!
      }
      let bestHover = null;
      let bestHoverScore = -Infinity;
      for (const m of moves) {
        if (m.r === aiHq.r && m.c === aiHq.c) continue;
        if (m.r === urgentHqGap.r && m.c === urgentHqGap.c) continue;
        const dGap = manhattan(m.r, m.c, urgentHqGap.r, urgentHqGap.c);
        let score = 140 - dGap * 22;
        if (dGap === 1) score += 45;
        if (score > bestHoverScore) {
          bestHoverScore = score;
          bestHover = m;
        }
      }
      if (bestHover) {
        pushCandidate(bestHoverScore, {
          type: 'move',
          unitId: unit.id,
          r: bestHover.r,
          c: bestHover.c,
        });
      }
      continue;
    }

    // Dedicated HQ Tank Factory builder: if ALREADY parked next to nextGap (dist === 1) and other units can move, stay put!
    if (renovateHq && hqBlueprint && unit.id === hqBuilderId) {
      const nextGap = hqBlueprint.wallCells.find((c) => state.walls[c.r][c.c] === 0);
      if (nextGap) {
        if (manhattan(unit.r, unit.c, nextGap.r, nextGap.c) === 1 && otherMovableUnitsExist(unit.id)) {
          continue;
        }
        let bestPos = null;
        let bestPosScore = -Infinity;
        for (const m of moves) {
          if (m.r === aiHq.r && m.c === aiHq.c) continue;
          if (m.r === hqBlueprint.extCell.r && m.c === hqBlueprint.extCell.c) continue;
          if (m.r === nextGap.r && m.c === nextGap.c) continue;
          const dGap = manhattan(m.r, m.c, nextGap.r, nextGap.c);
          let score = 145 - dGap * 22;
          if (dGap === 1) score += 40;
          if (score > bestPosScore) {
            bestPosScore = score;
            bestPos = m;
          }
        }
        if (bestPos) {
          pushCandidate(bestPosScore, { type: 'move', unitId: unit.id, r: bestPos.r, c: bestPos.c });
          continue;
        }
      }
    }

    // Dedicated Neutral Barracks builder: if ALREADY parked next to nextGap (dist === 1) and other units can move, stay put!
    if (!enoughFacilitiesToSiege && committedNeutral && unit.id === neutralBuilderId) {
      const ring = getBarracksRing(committedNeutral) || [];
      const nextGap = ring.find((c) => state.walls[c.r][c.c] === 0);
      if (nextGap) {
        if (manhattan(unit.r, unit.c, nextGap.r, nextGap.c) === 1 && otherMovableUnitsExist(unit.id)) {
          continue;
        }
        let bestPos = null;
        let bestPosScore = -Infinity;
        for (const m of moves) {
          if (m.r === committedNeutral.r && m.c === committedNeutral.c) continue;
          if (m.r === nextGap.r && m.c === nextGap.c) continue;
          const dGap = manhattan(m.r, m.c, nextGap.r, nextGap.c);
          let score = 130 - dGap * 20;
          if (dGap === 1) score += 35;
          if (score > bestPosScore) {
            bestPosScore = score;
            bestPos = m;
          }
        }
        if (bestPos) {
          pushCandidate(bestPosScore, { type: 'move', unitId: unit.id, r: bestPos.r, c: bestPos.c });
          continue;
        }
      }
    }

    // Pick strategic destination for this unit
    let goalR = oppHq.r;
    let goalC = oppHq.c;

    if (isOutnumbered && expansionTarget && unit.type === 'soldier') {
      // Outnumbered: pull back to develop neutral base instead of suiciding!
      goalR = expansionTarget.r;
      goalC = expansionTarget.c;
    } else if (difficulty === 'tactical' && behavior.isPlayerRushing && behavior.nearestInvader) {
      goalR = behavior.nearestInvader.r;
      goalC = behavior.nearestInvader.c;
    } else if (renovateHq && unit.type === 'soldier' && manhattan(unit.r, unit.c, aiHq.r, aiHq.c) <= 4) {
      const bp = getTankFactoryBlueprint(state, aiHq, aiPlayer);
      const nextGap = bp?.wallCells.find((c) => state.walls[c.r][c.c] === 0);
      if (nextGap) {
        goalR = nextGap.r;
        goalC = nextGap.c;
      }
    } else if (siegePlan && siegePlan.kind === 'siege_build' && unit.type === 'soldier') {
      // Park right next to the closest legal siege build cell so next turn we build immediately!
      let closestB = siegePlan.buildCells[0];
      let minBD = manhattan(unit.r, unit.c, closestB.r, closestB.c);
      for (const bc of siegePlan.buildCells) {
        const d = manhattan(unit.r, unit.c, bc.r, bc.c);
        if (d < minBD) {
          minBD = d;
          closestB = bc;
        }
      }
      if (minBD === 1 && otherMovableUnitsExist(unit.id)) {
        continue; // Already parked on the siege build spot; let other units spend remaining AP!
      }
      goalR = closestB.r;
      goalC = closestB.c;
    } else if (expansionTarget && unit.type === 'soldier') {
      goalR = expansionTarget.r;
      goalC = expansionTarget.c;
    } else if (oppUnits.length > 0) {
      // Closest enemy unit or enemy HQ
      let closest = oppUnits[0];
      let minD = manhattan(unit.r, unit.c, closest.r, closest.c);
      for (const e of oppUnits) {
        const d = manhattan(unit.r, unit.c, e.r, e.c);
        if (d < minD) {
          minD = d;
          closest = e;
        }
      }
      if (minD < manhattan(unit.r, unit.c, oppHq.r, oppHq.c)) {
        goalR = closest.r;
        goalC = closest.c;
      }
    }

    const curDist = manhattan(unit.r, unit.c, goalR, goalC);
    let bestMove = null;
    let bestMoveScore = -Infinity;

    for (const m of moves) {
      const nextDist = manhattan(m.r, m.c, goalR, goalC);
      const gain = curDist - nextDist;
      let score = 40 + gain * 14 - nextDist * 1.5;

      // Avoid stepping onto own empty barracks cell when outside
      const mBase = getBaseAt(state, m.r, m.c);
      if (mBase && mBase.id === aiHq.id) score -= 25;

      // Soldier survival: avoid walking into an enemy tank's 2-cell unobstructed one-shot kill zone!
      if (unit.type === 'soldier') {
        const threat = getEnemyTankThreatAt(state, m.r, m.c, aiPlayer);
        if (threat.direct) score -= 85;
        else if (threat.near) score -= 30;
      }

      // Assault Tank kiting: prefer landing at range 2 (orthogonal LOS) from enemy soldiers instead of melee range 1
      if (unit.type === 'tank') {
        for (const e of oppUnits) {
          if (e.type !== 'soldier') continue;
          const d = manhattan(m.r, m.c, e.r, e.c);
          if (d === 2 && (m.r === e.r || m.c === e.c)) score += 16;
          else if (d === 1) score -= 12;
        }
      }

      if (score > bestMoveScore) {
        bestMoveScore = score;
        bestMove = m;
      }
    }

    if (bestMove) {
      pushCandidate(bestMoveScore, {
        type: 'move',
        unitId: unit.id,
        r: bestMove.r,
        c: bestMove.c,
      });
    }
  }

  // Safety fallback: if no candidate was picked (e.g. only HQ Guardian Tank has moves left),
  // pick any legal move/attack so AI never stalls a turn.
  if (candidates.length === 0) {
    for (const unit of myUnits) {
      const atk = getUnitAttackTargets(state, unit)[0];
      if (atk) return { type: 'attack', unitId: unit.id, r: atk.r, c: atk.c, isVolley: false };
      const mv = getMoveTargets(state, unit)[0];
      if (mv) return { type: 'move', unitId: unit.id, r: mv.r, c: mv.c };
    }
    return null;
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].action;
}
