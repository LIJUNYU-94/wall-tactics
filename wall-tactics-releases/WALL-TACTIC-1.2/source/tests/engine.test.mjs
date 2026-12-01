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
  getFacilities,
  getBuildWallTargets,
  getDestroyWallTargets,
  getUnitAttackTargets,
  getWallActionCost,
  getMoveTargets,
  walkAndAct,
  serializeState,
  deserializeState,
} from '../src/engine.js';

function testInitialAndTurnSkip() {
  const s = createInitialState();
  assert.equal(s.turn, 1);
  assert.equal(s.currentPlayer, 1);
  assert.equal(s.units.length, 0);

  const f1 = getFacilities(s, 1);
  assert.equal(f1.barracks.length, 1);
  assert.equal(f1.barracks[0].ready, true);

  // Roll 3 on turn 1 -> no legal actions -> NO_ACTION
  const r1 = rollDice(s, 3);
  assert.equal(r1.skipped, true);
  assert.equal(s.phase, 'NO_ACTION');
  confirmSkipTurn(s);
  assert.equal(s.currentPlayer, 2);
  assert.equal(s.phase, 'ROLL');
}

function testProduceOpenDoorAndReseal() {
  const s = createInitialState();
  rollDice(s, 4);
  const prod = produceSoldiers(s);
  assert.equal(prod.ok, true);
  assert.equal(s.units.length, 1);
  assert.equal(s.units[0].r, 2);
  assert.equal(s.units[0].c, 2);
  // Used all 4 AP -> automatically switched to P2
  assert.equal(s.currentPlayer, 2);
  assert.equal(s.phase, 'ROLL');

  // Skip P2
  rollDice(s, 2);
  confirmSkipTurn(s);
  assert.equal(s.currentPlayer, 1);

  // P1 rolls 6: destroy wall at (2,3) [3 AP], move to (2,3) [1 AP], move to (2,4) [1 AP], remaining 1 AP -> auto-ends!
  rollDice(s, 6);
  const u1 = s.units[0];
  assert.equal(destroyWall(s, u1.id, 2, 3).ok, true);
  assert.equal(s.ap, 3);
  assert.equal(moveUnit(s, u1.id, 2, 3).ok, true);
  assert.equal(s.ap, 2);
  assert.equal(moveUnit(s, u1.id, 2, 4).ok, true);
  assert.equal(s.ap, 1);
  // Still has 1 AP so can move again! Move to (2,3) or stay? Engine shouldn't auto-end while move is possible
  assert.equal(s.currentPlayer, 1);
  assert.equal(moveUnit(s, u1.id, 3, 4).ok, true);
  assert.equal(s.currentPlayer, 2);

  // Skip P2, then P1 moves back to (2,4) and reseals (2,3)
  rollDice(s, 1);
  confirmSkipTurn(s);
  rollDice(s, 4);
  assert.equal(moveUnit(s, u1.id, 2, 4).ok, true); // 1 AP
  assert.equal(buildWall(s, u1.id, 2, 3).ok, true); // 3 AP -> total 4 AP
  assert.equal(getFacilities(s, 1).barracks[0].ready, true);
}

function testTankFactoryAndBatchProduction() {
  const s = createInitialState();
  // Enclose neutral base n1 at (5,5) + (5,6) with 10 P1 walls
  const interior = new Set(['5,5', '5,6']);
  for (let r = 4; r <= 6; r++) {
    for (let c = 4; c <= 7; c++) {
      if (!interior.has(`${r},${c}`)) {
        s.walls[r][c] = 1;
      }
    }
  }
  // Also enclose neutral base n2 at (2,8) as a second P1 barracks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr !== 0 || dc !== 0) s.walls[2 + dr][8 + dc] = 1;
    }
  }

  const f1 = getFacilities(s, 1);
  assert.equal(f1.barracks.length, 2);
  assert.equal(f1.factories.length, 1);
  assert.equal(f1.factories[0].ready, true);

  // If (5,6) is occupied, factory is NOT ready (both interior cells must be empty)
  s.units.push({ id: 99, owner: 1, type: 'soldier', r: 5, c: 6, hp: 5, maxHp: 5 });
  assert.equal(getFacilities(s, 1).factories[0].ready, false);
  s.units = [];
  assert.equal(getFacilities(s, 1).factories[0].ready, true);

  // Batch produce soldiers: 1 x 4 AP -> spawns 3 soldiers (2 barracks + 1 tank factory can ALSO produce soldiers!)
  rollDice(s, 4);
  const resS = produceSoldiers(s);
  assert.equal(resS.count, 3);
  assert.equal(s.units.length, 3);

  // Clear tank factory interior so it can produce a tank next turn
  s.units = s.units.filter((u) => !(u.r === 5 && u.c === 5));

  // Skip P2, then produce tank (6 AP) -> spawns at (5,5)
  rollDice(s, 1);
  confirmSkipTurn(s);
  rollDice(s, 6);
  const resT = produceTanks(s);
  assert.equal(resT.count, 1);
  const tank = s.units.find((u) => u.type === 'tank');
  assert.ok(tank);
  assert.equal(tank.r, 5);
  assert.equal(tank.c, 5);
}

function testWallRulesAndSoldierDiscount() {
  const s = createInitialState();
  s.phase = 'ACTION';
  s.ap = 6;
  // Place P1 soldiers around target (5,6): orthogonal 4-neighbors count, diagonal does NOT
  const s1 = { id: 1, owner: 1, type: 'soldier', r: 5, c: 5, hp: 5, maxHp: 5 };
  const sDiag = { id: 10, owner: 1, type: 'soldier', r: 4, c: 5, hp: 5, maxHp: 5 };
  const s2 = { id: 2, owner: 1, type: 'soldier', r: 4, c: 6, hp: 5, maxHp: 5 };
  const s3 = { id: 3, owner: 1, type: 'soldier', r: 6, c: 6, hp: 5, maxHp: 5 };
  s.units.push(s1, sDiag);
  assert.equal(getWallActionCost(s, 5, 6, 1), 3); // diagonal soldier ignored
  s.units.push(s2);
  assert.equal(getWallActionCost(s, 5, 6, 1), 2);
  s.units.push(s3);
  assert.equal(getWallActionCost(s, 5, 6, 1), 1);

  // Cannot build wall on neutral base (5,5)
  const s4 = { id: 4, owner: 1, type: 'soldier', r: 5, c: 4, hp: 5, maxHp: 5 };
  s.units.push(s4);
  const buildTargets = getBuildWallTargets(s, s4);
  assert.equal(buildTargets.some((t) => t.r === 5 && t.c === 5), false);

  // Destroy rule checks around SOLDIER (friendly > enemy)
  s.walls[4][4] = 2;
  // s4 at (5,4) has 0 friendly walls, 1 enemy wall around it -> cannot destroy
  assert.equal(getDestroyWallTargets(s, s4).length, 0);
  // Add 2 friendly walls around s4 -> 2 > 1 -> can destroy (4,4)
  s.walls[6][4] = 1;
  s.walls[6][3] = 1;
  const destroyTargets = getDestroyWallTargets(s, s4);
  assert.equal(destroyTargets.some((t) => t.r === 4 && t.c === 4), true);
}

function testVolleyTankLOSAndVictory() {
  const s = createInitialState();
  // Clear walls around P2 HQ (8,8) for combat test, and give P2 a distant soldier so P2 isn't eliminated early
  s.walls[7][8] = 0;
  s.walls[8][7] = 0;
  s.units.push({ id: 99, owner: 2, type: 'soldier', r: 0, c: 10, hp: 5, maxHp: 5 });

  // 2 P1 soldiers adjacent to P2 HQ (8,8)
  const a = { id: 1, owner: 1, type: 'soldier', r: 7, c: 8, hp: 5, maxHp: 5 };
  const b = { id: 2, owner: 1, type: 'soldier', r: 8, c: 7, hp: 5, maxHp: 5 };
  s.units.push(a, b);
  s.phase = 'ACTION';
  s.ap = 3;

  // Volley attack on HQ: 1 AP total -> deals 2 dmg (5 -> 3)
  const v1 = attackTarget(s, a.id, 8, 8, true);
  assert.equal(v1.ok, true);
  assert.equal(v1.dmg, 2);
  assert.equal(s.ap, 2);
  const hq2 = s.bases.find((x) => x.id === 'hq2');
  assert.equal(hq2.hp, 3);

  // Tank LOS & range 2 test: distance 3 (5,8) is out of range; distance 2 (6,8) blocked by soldier `a` at (7,8)
  const tank = { id: 3, owner: 1, type: 'tank', r: 5, c: 8, hp: 10, maxHp: 10 };
  s.units.push(tank);
  s.ap = 6;
  assert.equal(getUnitAttackTargets(s, tank).some((t) => t.r === 8 && t.c === 8), false);

  tank.r = 6;
  const tTargetsBlocked = getUnitAttackTargets(s, tank);
  assert.equal(tTargetsBlocked.some((t) => t.r === 8 && t.c === 8), false);

  // Move soldier `a` out of the way -> tank can now shoot P2 HQ at distance 2 -> 5 dmg -> GAME OVER!
  a.c = 9;
  const tTargetsClear = getUnitAttackTargets(s, tank);
  assert.equal(tTargetsClear.some((t) => t.r === 8 && t.c === 8), true);
  const winRes = attackTarget(s, tank.id, 8, 8, false);
  assert.equal(winRes.winner, 1);
  assert.equal(s.phase, 'GAME_OVER');

  // Serialization roundtrip
  const restored = deserializeState(serializeState(s));
  assert.equal(restored.winner, 1);
}

function testMultiStepMoveWalkAndActAndElimination() {
  const s = createInitialState();
  s.phase = 'ACTION';
  s.ap = 5;
  // Place P1 soldier at (5,2) and P2 soldier at (5,5)
  const p1s = { id: 1, owner: 1, type: 'soldier', r: 5, c: 2, hp: 5, maxHp: 5 };
  const p2s = { id: 2, owner: 2, type: 'soldier', r: 5, c: 5, hp: 1, maxHp: 5 };
  s.units.push(p1s, p2s);

  // BFS multi-step move: from (5,2) can reach (5,4) in 2 steps (cost 2)
  const moves = getMoveTargets(s, p1s);
  const m2 = moves.find((m) => m.r === 5 && m.c === 4);
  assert.ok(m2);
  assert.equal(m2.cost, 2);

  // Walk-and-attack: click enemy at (5,5) from (5,2) -> walks 2 steps to (5,4) and attacks (1 AP) = 3 AP total!
  // Also break 1 wall of P2's barracks so P2 has NO usable barracks -> killing P2's only unit triggers elimination win!
  s.walls[7][8] = 0;
  const res = walkAndAct(s, p1s.id, 'attack', 5, 5, false);
  assert.equal(res.ok, true);
  assert.equal(p1s.r, 5);
  assert.equal(p1s.c, 4);
  assert.equal(s.phase, 'GAME_OVER');
  assert.equal(s.winner, 1);
  assert.equal(s.winReason, 'eliminated');

  // Impossible walk-and-act should NOT move the unit at all
  const s2 = createInitialState();
  s2.phase = 'ACTION';
  s2.ap = 2;
  const u = { id: 1, owner: 1, type: 'soldier', r: 5, c: 1, hp: 5, maxHp: 5 };
  const enemy = { id: 2, owner: 2, type: 'soldier', r: 5, c: 5, hp: 5, maxHp: 5 };
  s2.units.push(u, enemy);
  const failRes = walkAndAct(s2, u.id, 'attack', 5, 5, false);
  assert.equal(failRes.ok, false);
  assert.equal(u.r, 5);
  assert.equal(u.c, 1); // Did not move!
  assert.equal(s2.ap, 2);
  // HQ protection: unit standing on HQ absorbs damage (even overkill), HQ HP stays untouched
  const s3 = createInitialState();
  s3.walls[7][8] = 0;
  const p1Tank = { id: 1, owner: 1, type: 'tank', r: 6, c: 8, hp: 10, maxHp: 10 };
  const p2Guard = { id: 2, owner: 2, type: 'soldier', r: 8, c: 8, hp: 2, maxHp: 5 };
  const p2Spare = { id: 3, owner: 2, type: 'soldier', r: 0, c: 10, hp: 5, maxHp: 5 };
  s3.units.push(p1Tank, p2Guard, p2Spare);
  s3.phase = 'ACTION';
  s3.ap = 6;
  const hitGuard = attackTarget(s3, p1Tank.id, 8, 8, false);
  assert.equal(hitGuard.ok, true);
  assert.equal(hitGuard.kind, 'unit');
  assert.equal(s3.bases.find((b) => b.id === 'hq2').hp, 5); // HQ untouched!
  assert.equal(s3.units.some((u) => u.id === p2Guard.id), false); // Guard destroyed
}

testInitialAndTurnSkip();
testProduceOpenDoorAndReseal();
testTankFactoryAndBatchProduction();
testWallRulesAndSoldierDiscount();
testVolleyTankLOSAndVictory();
testMultiStepMoveWalkAndActAndElimination();
console.log('ALL ENGINE TESTS PASSED!');

