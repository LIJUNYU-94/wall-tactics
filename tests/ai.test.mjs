import assert from 'node:assert/strict';
import {
  createInitialState,
  rollDice,
  confirmSkipTurn,
  produceSoldiers,
  produceTanks,
  moveUnit,
  buildWall,
  destroyWall,
  attackTarget,
  walkAndAct,
  getFacilities,
} from '../src/engine.js';
import { chooseNextAiAction } from '../src/ai.js';

function applyAiAction(state, action) {
  if (!action) return { ok: false };
  if (action.type === 'produce_soldier') return produceSoldiers(state);
  if (action.type === 'produce_tank') return produceTanks(state);
  if (action.type === 'move') return moveUnit(state, action.unitId, action.r, action.c);
  if (action.type === 'build') return buildWall(state, action.unitId, action.r, action.c);
  if (action.type === 'destroy') return destroyWall(state, action.unitId, action.r, action.c);
  if (action.type === 'attack') return attackTarget(state, action.unitId, action.r, action.c, action.isVolley);
  if (action.type === 'walk_and_act') {
    return walkAndAct(state, action.unitId, action.action, action.r, action.c, action.isVolley);
  }
  return { ok: false };
}

function testBarracksDoorLoop() {
  const s = createInitialState();
  // P1 rolls 4 -> AI should produce soldier
  rollDice(s, 4);
  const a1 = chooseNextAiAction(s, 1, { difficulty: 'tactical' });
  assert.equal(a1.type, 'produce_soldier');
  assert.equal(applyAiAction(s, a1).ok, true);

  // Skip P2
  rollDice(s, 2);
  confirmSkipTurn(s);

  // P1 rolls 5 -> AI should break a door wall (3 AP), then move out (1-2 AP)
  rollDice(s, 5);
  const a2 = chooseNextAiAction(s, 1, { difficulty: 'tactical' });
  assert.equal(a2.type, 'walk_and_act');
  assert.equal(a2.action, 'destroy');
  assert.equal(applyAiAction(s, a2).ok, true);

  const a3 = chooseNextAiAction(s, 1, { difficulty: 'tactical' });
  assert.equal(a3.type, 'move');
  assert.equal(applyAiAction(s, a3).ok, true);
  // Soldier is no longer on HQ (2,2)
  assert.equal(s.units[0].r === 2 && s.units[0].c === 2, false);
}

function testTacticalHqRenovationAndGuardianTank() {
  const s = createInitialState();
  // Tactical AI has produced its 3rd soldier and front line is calm -> 3rd soldier directly expands HQ into Tank Factory!
  s.stats.soldiersProduced[2] = 3;
  s.walls[8][9] = 0; // 3rd soldier just opened east door (8,9) and stepped out to (8,10)
  s.units.push(
    { id: 1, owner: 2, type: 'soldier', r: 8, c: 10, hp: 5, maxHp: 5 },
    { id: 2, owner: 2, type: 'soldier', r: 5, c: 7, hp: 5, maxHp: 5 },
    { id: 3, owner: 1, type: 'soldier', r: 2, c: 2, hp: 5, maxHp: 5 }
  );
  s.currentPlayer = 2;
  s.phase = 'ACTION';
  s.ap = 6;

  // Tactical AI should build outer wall for HQ Tank Factory (NOT reseal (8,9) back into an 8-wall barracks!)
  const act = chooseNextAiAction(s, 2, { difficulty: 'tactical' });
  assert.ok(act);
  assert.equal(act.action, 'build');
  assert.equal(act.r === 8 && act.c === 9, false);

  // Now simulate HQ already renovated into a ready 10-wall Tank Factory
  const s2 = createInitialState();
  s2.walls[8][9] = 0; // open interior ext cell (8,9)
  s2.walls[7][10] = 2;
  s2.walls[8][10] = 2;
  s2.walls[9][10] = 2;
  assert.equal(getFacilities(s2, 2).factories.length, 1);

  s2.currentPlayer = 2;
  s2.phase = 'ACTION';
  s2.ap = 6;
  const prodTank = chooseNextAiAction(s2, 2, { difficulty: 'tactical' });
  assert.equal(prodTank.type, 'produce_tank');
  assert.equal(applyAiAction(s2, prodTank).ok, true);

  // Tank spawned on P2 HQ (8,8) -> Guardian Tank should stay parked on HQ (and NOT break out of its 10-wall fortress)!
  const tank = s2.units.find((u) => u.type === 'tank');
  assert.ok(tank);
  assert.equal(tank.r, 8);
  assert.equal(tank.c, 8);
  s2.currentPlayer = 2;
  s2.phase = 'ACTION';
  s2.ap = 6;
  // Add a friendly soldier outside so AI has other units, and open a door -> Guardian Tank (30% role) stays guarding HQ!
  s2.units.push({ id: 50, owner: 2, type: 'soldier', r: 5, c: 5, hp: 5, maxHp: 5 });
  s2.walls[7][8] = 0;
  const nextAct = chooseNextAiAction(s2, 2, { difficulty: 'tactical', forceTankRole: 'guard' });
  assert.ok(nextAct);
  assert.notEqual(nextAct.unitId, tank.id); // Guardian tank stays guarding HQ!

  // Assault Tank (70% role) leaves HQ to fight!
  delete tank.aiRole;
  s2.units = s2.units.filter((u) => u.id === tank.id);
  const assaultAct = chooseNextAiAction(s2, 2, { difficulty: 'tactical', forceTankRole: 'assault' });
  assert.ok(assaultAct);
  assert.equal(assaultAct.unitId, tank.id);
}

function testSiegeWallBuildAndBreachSealedHq() {
  // P2 AI soldiers near sealed P1 HQ (2,2), P1 has 0 units -> AI should build siege walls and breach P1's HQ wall!
  const s = createInitialState();
  s.nextUnitId = 10;
  s.units.push(
    { id: 1, owner: 2, type: 'soldier', r: 2, c: 5, hp: 5, maxHp: 5 },
    { id: 2, owner: 2, type: 'soldier', r: 3, c: 5, hp: 5, maxHp: 5 }
  );

  let breached = false;
  for (let turn = 0; turn < 12; turn++) {
    s.currentPlayer = 2;
    s.phase = 'ACTION';
    s.ap = 6;
    for (let step = 0; step < 6 && s.phase === 'ACTION' && s.currentPlayer === 2; step++) {
      const act = chooseNextAiAction(s, 2, { difficulty: 'tactical' });
      if (!act) break;
      assert.equal(applyAiAction(s, act).ok, true);
    }
    // Check if any of the 4 orthogonal walls around P1 HQ (2,2) was breached
    if (s.walls[2][3] === 0 || s.walls[3][2] === 0 || s.walls[1][2] === 0 || s.walls[2][1] === 0) {
      breached = true;
      break;
    }
  }
  assert.equal(breached, true, 'AI should build siege walls and breach sealed enemy HQ!');
}

function testAiVsAiSmokeSimulation() {
  const s = createInitialState();
  let safetySteps = 0;

  while (s.phase !== 'GAME_OVER' && s.turn <= 45 && safetySteps < 600) {
    safetySteps++;
    if (s.phase === 'ROLL') {
      rollDice(s);
    } else if (s.phase === 'NO_ACTION') {
      confirmSkipTurn(s);
    } else if (s.phase === 'ACTION') {
      const cfg = s.currentPlayer === 1
        ? { difficulty: 'tactical' }
        : { difficulty: 'easy', easyPlan: 'rush' };
      const act = chooseNextAiAction(s, s.currentPlayer, cfg);
      if (!act) {
        // Only possible if only guardian tank can move -> break cleanly
        break;
      }
      const res = applyAiAction(s, act);
      assert.equal(res.ok, true, `AI returned invalid action: ${JSON.stringify(act)}`);
    }
  }
  assert.ok(safetySteps > 10);
}

function testEasyAiComboKillAndNeutralWalling() {
  // 1. Easy AI adjacent to 5 HP player soldier with 5 AP AND ready barracks -> MUST combo-kill instead of producing!
  const s = createInitialState();
  s.currentPlayer = 2;
  s.phase = 'ACTION';
  s.ap = 5;
  s.units.push(
    { id: 1, owner: 1, type: 'soldier', r: 5, c: 5, hp: 5, maxHp: 5 },
    { id: 2, owner: 2, type: 'soldier', r: 5, c: 6, hp: 5, maxHp: 5 }
  );

  for (let i = 0; i < 5; i++) {
    const act = chooseNextAiAction(s, 2, { difficulty: 'easy', easyPlan: 'expand' });
    assert.ok(act);
    assert.equal(act.type, 'attack', `Hit ${i + 1} should be attack, got ${act.type}`);
    assert.equal(applyAiAction(s, act).ok, true);
  }
  assert.equal(s.units.some((u) => u.id === 1), false); // Player soldier eliminated!

  // 2. Easy AI (even on rush plan) with >=2 soldiers near center neutral base (5,5) builds walls around it!
  const s2 = createInitialState();
  s2.currentPlayer = 2;
  s2.phase = 'ACTION';
  s2.ap = 4;
  s2.units.push(
    { id: 10, owner: 2, type: 'soldier', r: 5, c: 7, hp: 5, maxHp: 5 },
    { id: 11, owner: 2, type: 'soldier', r: 6, c: 6, hp: 5, maxHp: 5 },
    { id: 12, owner: 1, type: 'soldier', r: 1, c: 1, hp: 5, maxHp: 5 }
  );
  // Pre-place 2 walls around (5,5) so progressBonus pushes walling above producing
  s2.walls[4][5] = 2;
  s2.walls[4][6] = 2;
  const wallAct = chooseNextAiAction(s2, 2, { difficulty: 'easy', easyPlan: 'rush' });
  assert.ok(wallAct);
  assert.equal(wallAct.action, 'build');
}

function testAiStaysNearHqGapToReseal() {
  // Both Easy and Tactical AI: after opening HQ door (7,8) and stepping out to (6,8),
  // if next turn rolls only 2 AP (cannot build wall yet), MUST stay near gap (7,8) instead of rushing away!
  for (const difficulty of ['easy', 'tactical']) {
    const s = createInitialState();
    s.walls[7][8] = 0; // HQ door open -> 0 enclosed barracks!
    s.units.push({ id: 1, owner: 2, type: 'soldier', r: 6, c: 8, hp: 5, maxHp: 5 });
    s.currentPlayer = 2;
    s.phase = 'ACTION';
    s.ap = 2;

    const mv = chooseNextAiAction(s, 2, { difficulty, easyPlan: 'rush' });
    assert.ok(mv);
    assert.equal(mv.type, 'move');
    // Must stay within distance 2 of the gap (7,8), NOT sprint far away
    const distToGap = Math.abs(mv.r - 7) + Math.abs(mv.c - 8);
    assert.ok(distToGap <= 2, `${difficulty} AI wandered too far from HQ gap: dist=${distToGap}`);
    assert.equal(applyAiAction(s, mv).ok, true);

    // Next turn with 4 AP -> MUST reseal the HQ gap (7,8) immediately from OUTSIDE!
    s.currentPlayer = 2;
    s.phase = 'ACTION';
    s.ap = 4;
    const seal = chooseNextAiAction(s, 2, { difficulty, easyPlan: 'rush' });
    assert.ok(seal);
    assert.equal(seal.action, 'build');
    assert.equal(seal.r, 7);
    assert.equal(seal.c, 8);
    assert.equal(applyAiAction(s, seal).ok, true);
    // Soldier MUST end up OUTSIDE the HQ, never locked back inside (8,8)!
    assert.equal(s.units[0].r === 8 && s.units[0].c === 8, false);
  }

  // Regression: soldier standing directly ON the open door (7,8) with 4 AP must NEVER step back into (8,8) to lock itself in!
  const sDoor = createInitialState();
  sDoor.walls[7][8] = 0;
  sDoor.units.push({ id: 1, owner: 2, type: 'soldier', r: 7, c: 8, hp: 5, maxHp: 5 });
  sDoor.currentPlayer = 2;
  sDoor.phase = 'ACTION';
  sDoor.ap = 4;
  const actDoor = chooseNextAiAction(sDoor, 2, { difficulty: 'tactical' });
  assert.ok(actDoor);
  assert.equal(applyAiAction(sDoor, actDoor).ok, true);
  // Regression: outside teammate must NEVER slam the 8th wall shut while an inside teammate is trying to walk out!
  const sSlam = createInitialState();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr !== 0 || dc !== 0) sSlam.walls[5 + dr][5 + dc] = 2;
    }
  }
  sSlam.walls[4][5] = 0; // door open!
  sSlam.units.push(
    { id: 10, owner: 2, type: 'soldier', r: 5, c: 5, hp: 5, maxHp: 5 }, // inside (6,6)
    { id: 11, owner: 2, type: 'soldier', r: 3, c: 5, hp: 5, maxHp: 5 }  // outside at (6,4)
  );
  sSlam.currentPlayer = 2;
  sSlam.phase = 'ACTION';
  sSlam.ap = 6;
  const actSlam = chooseNextAiAction(sSlam, 2, { difficulty: 'easy', easyPlan: 'expand' });
  assert.ok(actSlam);
  assert.equal(actSlam.action === 'build' && actSlam.r === 4 && actSlam.c === 5, false);
}

function testSiegeWallBuildAgainstTankFactory() {
  // P1 HQ (2,2) upgraded to a sealed 10-wall Tank Factory (extCell at (3,2), walls on row 4)
  // Previously AI thought (3,2)==0 meant open door and wandered aimlessly!
  // Now AI MUST build siege walls outside and breach the Tank Factory!
  const s = createInitialState();
  s.nextUnitId = 10;
  s.walls[3][2] = 0; // Tank Factory interior extension
  s.walls[4][1] = 1;
  s.walls[4][2] = 1;
  s.walls[4][3] = 1;
  assert.equal(getFacilities(s, 1).factories.length, 1);

  s.units.push({ id: 1, owner: 2, type: 'soldier', r: 5, c: 2, hp: 5, maxHp: 5 });

  let builtSiegeWall = false;
  let breachedFactory = false;
  for (let turn = 0; turn < 14; turn++) {
    s.currentPlayer = 2;
    s.phase = 'ACTION';
    s.ap = 6;
    for (let step = 0; step < 6 && s.phase === 'ACTION' && s.currentPlayer === 2; step++) {
      const act = chooseNextAiAction(s, 2, { difficulty: 'tactical' });
      if (!act) break;
      if (act.action === 'build') builtSiegeWall = true;
      assert.equal(applyAiAction(s, act).ok, true);
    }
    if (getFacilities(s, 1).factories.length === 0) {
      breachedFactory = true;
      break;
    }
  }
  assert.equal(builtSiegeWall, true, 'AI must build siege walls outside enemy Tank Factory!');
  assert.equal(breachedFactory, true, 'AI must breach sealed enemy Tank Factory instead of wandering!');
}

function testBreakoutFromTwoCellPocketAndNoTeammateBury() {
  // 1. Soldier trapped inside a 2-cell sealed pocket (8,8)-(7,8) MUST break out instead of bouncing back and forth!
  const s = createInitialState();
  s.walls[7][8] = 0; // interior cell
  s.walls[6][7] = 2;
  s.walls[6][8] = 2;
  s.walls[6][9] = 2;
  s.units.push({ id: 5, owner: 2, type: 'soldier', r: 7, c: 8, hp: 5, maxHp: 5 });
  s.currentPlayer = 2;
  s.phase = 'ACTION';
  s.ap = 3;
  const breakout = chooseNextAiAction(s, 2, { difficulty: 'tactical' });
  assert.ok(breakout);
  assert.equal(breakout.action, 'destroy', `Trapped unit in 2-cell pocket should break out, got ${JSON.stringify(breakout)}`);
  assert.equal(applyAiAction(s, breakout).ok, true);

  // 2. Teammate outside must NEVER seal the last wall of a Tank Factory renovation while another teammate is still inside!
  const s2 = createInitialState();
  s2.stats.soldiersProduced[2] = 3;
  s2.walls[7][8] = 0; // open door; teammate #5 is still inside at (8,8)!
  s2.walls[6][7] = 2;
  s2.walls[6][9] = 2; // only (6,8) left to seal the 2-cell pocket!
  s2.units.push(
    { id: 5, owner: 2, type: 'soldier', r: 8, c: 8, hp: 5, maxHp: 5 },
    { id: 3, owner: 2, type: 'soldier', r: 5, c: 8, hp: 5, maxHp: 5 }
  );
  s2.currentPlayer = 2;
  s2.phase = 'ACTION';
  s2.ap = 6;
  const act = chooseNextAiAction(s2, 2, { difficulty: 'tactical' });
  assert.ok(act);
  assert.equal(
    act.action === 'build' && act.r === 6 && act.c === 8,
    false,
    'Outside teammate must NOT seal (6,8) and bury teammate #5 inside!'
  );
}

function testSoldierAvoidsEnemyTankKillZone() {
  // P2 soldier at (6,7) with 2 AP, P1 tank at (6,4) -> moving to (6,5) or (6,6) enters unobstructed 2-cell kill zone!
  const s = createInitialState();
  s.units.push(
    { id: 1, owner: 1, type: 'tank', r: 6, c: 4, hp: 10, maxHp: 10 },
    { id: 2, owner: 2, type: 'soldier', r: 6, c: 7, hp: 5, maxHp: 5 }
  );
  s.currentPlayer = 2;
  s.phase = 'ACTION';
  s.ap = 2;
  const mv = chooseNextAiAction(s, 2, { difficulty: 'tactical' });
  assert.ok(mv);
  assert.equal(mv.type, 'move');
  // Must NOT step onto (6,5) or (6,6) directly in front of the tank cannon!
  const inTankLine = mv.r === 6 && (mv.c === 5 || mv.c === 6);
  assert.equal(inTankLine, false, `Soldier suicided into tank LOS at (${mv.r},${mv.c})`);
}

testBarracksDoorLoop();
testTacticalHqRenovationAndGuardianTank();
testSiegeWallBuildAndBreachSealedHq();
testSiegeWallBuildAgainstTankFactory();
testBreakoutFromTwoCellPocketAndNoTeammateBury();
testSoldierAvoidsEnemyTankKillZone();
testEasyAiComboKillAndNeutralWalling();
testAiStaysNearHqGapToReseal();
testAiVsAiSmokeSimulation();
console.log('ALL AI TESTS PASSED!');
