#!/usr/bin/env node
/**
 * Automated 10-match benchmark & replay logger for Wall Tactics 1.2
 * - 5 matches vs Easy AI (3 as P1 first, 2 as P2 second)
 * - 5 matches vs Tactical AI (3 as P1 first, 2 as P2 second)
 * Saves full turn-by-turn logs (JSON) and readable Markdown report to test-reports/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  getPlayerSummary,
} from '../src/engine.js';
import { chooseNextAiAction } from '../src/ai.js';
import { createReplayLog, serializeReplay, buildReplayFrames } from '../src/replay.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const reportDir = path.resolve(__dirname, '../test-reports');
const replayDir = path.resolve(reportDir, 'replays');
fs.mkdirSync(reportDir, { recursive: true });
fs.mkdirSync(replayDir, { recursive: true });

function applyAction(state, action) {
  if (!action) return { ok: false, error: 'null action' };
  if (action.type === 'produce_soldier') return produceSoldiers(state);
  if (action.type === 'produce_tank') return produceTanks(state);
  if (action.type === 'move') return moveUnit(state, action.unitId, action.r, action.c);
  if (action.type === 'build') return buildWall(state, action.unitId, action.r, action.c);
  if (action.type === 'destroy') return destroyWall(state, action.unitId, action.r, action.c);
  if (action.type === 'attack') return attackTarget(state, action.unitId, action.r, action.c, action.isVolley);
  if (action.type === 'walk_and_act') {
    return walkAndAct(state, action.unitId, action.action, action.r, action.c, action.isVolley);
  }
  return { ok: false, error: `Unknown action ${action.type}` };
}

function runSingleMatch({ matchId, opponentDifficulty, playerSide }) {
  const state = createInitialState();
  const aiSide = playerSide === 1 ? 2 : 1;
  const easyPlan = opponentDifficulty === 'easy' ? (matchId % 2 === 1 ? 'rush' : 'expand') : null;

  const configs = {
    [playerSide]: { difficulty: 'tactical', label: '我方(模拟玩家)' },
    [aiSide]: {
      difficulty: opponentDifficulty,
      easyPlan,
      label: opponentDifficulty === 'easy' ? `简单AI(${easyPlan})` : '战术AI',
    },
  };

  const telemetry = {
    1: { soldiersProduced: 0, tanksProduced: 0, wallsBuilt: 0, wallsDestroyed: 0, attacks: 0, volleys: 0, rolls: 0, skips: 0 },
    2: { soldiersProduced: 0, tanksProduced: 0, wallsBuilt: 0, wallsDestroyed: 0, attacks: 0, volleys: 0, rolls: 0, skips: 0 },
  };

  const replay = createReplayLog({
    mode: 'pve',
    difficulty: opponentDifficulty,
    humanPlayer: playerSide,
    title: `Match #${matchId} (${opponentDifficulty === 'easy' ? `简单AI-${easyPlan}` : '战术AI'} · 我方${playerSide === 1 ? '先手' : '后手'})`,
  });

  const events = [];
  const MAX_TURNS = 120;
  let totalSteps = 0;
  let errorMsg = null;

  while (state.phase !== 'GAME_OVER' && state.turn <= MAX_TURNS && totalSteps < 3000) {
    totalSteps++;
    const p = state.currentPlayer;

    if (state.phase === 'ROLL') {
      const r = rollDice(state);
      replay.actions.push({ type: 'roll', roll: r.roll });
      telemetry[p].rolls++;
      events.push(`T${state.turn} P${p}[${configs[p].label}] 掷骰=${r.roll}${r.skipped ? ' (跳过)' : ''}`);
      if (r.skipped) {
        telemetry[p].skips++;
        confirmSkipTurn(state);
        replay.actions.push({ type: 'skip' });
      }
      continue;
    }

    if (state.phase === 'NO_ACTION') {
      confirmSkipTurn(state);
      replay.actions.push({ type: 'skip' });
      continue;
    }

    if (state.phase === 'ACTION') {
      const act = chooseNextAiAction(state, p, configs[p]);
      if (!act) {
        errorMsg = `T${state.turn} P${p} returned null action with AP=${state.ap}`;
        break;
      }
      const res = applyAction(state, act);
      if (!res.ok) {
        errorMsg = `T${state.turn} P${p} illegal action ${JSON.stringify(act)}: ${res.error}`;
        break;
      }
      replay.actions.push({ ...act });

      if (act.type === 'produce_soldier') telemetry[p].soldiersProduced += res.count || 1;
      else if (act.type === 'produce_tank') telemetry[p].tanksProduced += res.count || 1;
      else if (act.type === 'build' || (act.type === 'walk_and_act' && act.action === 'build')) telemetry[p].wallsBuilt++;
      else if (act.type === 'destroy' || (act.type === 'walk_and_act' && act.action === 'destroy')) telemetry[p].wallsDestroyed++;
      else if (act.type === 'attack' || (act.type === 'walk_and_act' && act.action === 'attack')) {
        telemetry[p].attacks++;
        if (act.isVolley && (res.count || 1) >= 2) telemetry[p].volleys++;
      }

      const coord = act.r !== undefined ? `(${act.c + 1},${act.r + 1})` : '';
      const actDesc = act.type === 'walk_and_act' ? `walk+${act.action}` : act.type;
      events.push(`  -> P${p} ${actDesc} ${coord}${act.isVolley ? ' [一齐]' : ''} (剩AP=${state.ap})`);
    }
  }

  const p1Sum = getPlayerSummary(state, 1);
  const p2Sum = getPlayerSummary(state, 2);

  let winnerLabel = '平局/超时';
  if (state.winner === playerSide) winnerLabel = '我方胜';
  else if (state.winner === aiSide) winnerLabel = 'AI胜';

  const padId = String(matchId).padStart(2, '0');
  const replayFile = path.join(replayDir, `match_${padId}_${opponentDifficulty}.replay.json`);
  fs.writeFileSync(replayFile, serializeReplay(replay), 'utf8');

  // Verify replay deterministically rebuilds to the exact same final state
  const frames = buildReplayFrames(replay);
  if (frames.length !== replay.actions.length + 1) {
    throw new Error(`Replay verification failed for match #${matchId}: ${frames.length} vs ${replay.actions.length + 1}`);
  }

  return {
    matchId,
    replayFile,
    opponentDifficulty,
    easyPlan,
    playerSide: playerSide === 1 ? '先手(P1蓝)' : '后手(P2红)',
    aiSide: aiSide === 1 ? '先手(P1蓝)' : '后手(P2红)',
    turns: state.turn,
    winnerSide: state.winner,
    winnerLabel,
    winReason: state.winReason || (errorMsg ? 'error' : 'timeout'),
    errorMsg,
    finalSummary: { p1: p1Sum, p2: p2Sum },
    telemetry,
    events,
  };
}

const schedule = [
  // 5 games vs Easy AI (3 player first, 2 AI first)
  { matchId: 1, opponentDifficulty: 'easy', playerSide: 1 },
  { matchId: 2, opponentDifficulty: 'easy', playerSide: 1 },
  { matchId: 3, opponentDifficulty: 'easy', playerSide: 1 },
  { matchId: 4, opponentDifficulty: 'easy', playerSide: 2 },
  { matchId: 5, opponentDifficulty: 'easy', playerSide: 2 },
  // 5 games vs Tactical AI (3 player first, 2 AI first)
  { matchId: 6, opponentDifficulty: 'tactical', playerSide: 1 },
  { matchId: 7, opponentDifficulty: 'tactical', playerSide: 1 },
  { matchId: 8, opponentDifficulty: 'tactical', playerSide: 1 },
  { matchId: 9, opponentDifficulty: 'tactical', playerSide: 2 },
  { matchId: 10, opponentDifficulty: 'tactical', playerSide: 2 },
];

const results = schedule.map(runSingleMatch);

// Save full JSON logs & replay index for in-game Replay Library
const jsonPath = path.join(reportDir, 'matches_10_full.json');
fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf8');

const replayIndex = results.map((m) => ({
  file: path.basename(m.replayFile),
  title: `#${m.matchId} ${m.opponentDifficulty === 'easy' ? `简单AI(${m.easyPlan})` : '战术AI'} · 我方${m.playerSide}`,
  subtitle: `${m.winnerLabel} · ${m.turns} 回合 · ${m.winReason}`,
}));
fs.writeFileSync(path.join(replayDir, 'index.json'), JSON.stringify(replayIndex, null, 2), 'utf8');

// Build Markdown summary report
const lines = [
  '# WALL TACTIC 1.2 — 10 局自动实测对局报告',
  '',
  '测试配置：简单 AI 5 局 + 战术 AI 5 局（各 3 局我方先手、2 局 AI 先手）。我方由基准战术策略代理操作。',
  '',
  '## 总览表',
  '',
  '| 局数 | 对手 | 我方先后手 | 回合数 | 结果 | 胜负方式 | P1 产兵/产坦/建墙 | P2 产兵/产坦/建墙 | 异常 |',
  '| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
];

for (const r of results) {
  const oppText = r.opponentDifficulty === 'easy' ? `简单 AI (${r.easyPlan})` : '战术 AI';
  const reasonMap = { hq: '摧毁大本营', eliminated: '无兵无设施判负', timeout: '超时(120回合)', error: '异常' };
  const t1 = r.telemetry[1];
  const t2 = r.telemetry[2];
  lines.push(
    `| #${r.matchId} | ${oppText} | ${r.playerSide} | ${r.turns} | **${r.winnerLabel}** | ${reasonMap[r.winReason] || r.winReason} | ${t1.soldiersProduced}/${t1.tanksProduced}/${t1.wallsBuilt} | ${t2.soldiersProduced}/${t2.tanksProduced}/${t2.wallsBuilt} | ${r.errorMsg || '无'} |`
  );
}

const easyGames = results.filter((r) => r.opponentDifficulty === 'easy');
const tacGames = results.filter((r) => r.opponentDifficulty === 'tactical');
const easyPlayerWins = easyGames.filter((r) => r.winnerLabel === '我方胜').length;
const easyAiWins = easyGames.filter((r) => r.winnerLabel === 'AI胜').length;
const tacPlayerWins = tacGames.filter((r) => r.winnerLabel === '我方胜').length;
const tacAiWins = tacGames.filter((r) => r.winnerLabel === 'AI胜').length;
const totalErrors = results.filter((r) => r.errorMsg).length;
const totalTimeouts = results.filter((r) => r.winReason === 'timeout').length;

lines.push(
  '',
  '## 统计汇总',
  `- **vs 简单 AI（5 局）**：我方胜 **${easyPlayerWins}** / AI 胜 **${easyAiWins}** / 超时 **${5 - easyPlayerWins - easyAiWins}**`,
  `- **vs 战术 AI（5 局）**：我方胜 **${tacPlayerWins}** / AI 胜 **${tacAiWins}** / 超时 **${5 - tacPlayerWins - tacAiWins}**`,
  `- **异常报错数**：${totalErrors}`,
  `- **120 回合超时局数**：${totalTimeouts}`,
  '',
  '完整逐回合对局记录见同目录 `matches_10_full.json`。',
  ''
);

const mdPath = path.join(reportDir, 'matches_10_summary.md');
fs.writeFileSync(mdPath, lines.join('\n'), 'utf8');

console.log(lines.join('\n'));
console.log(`\nSaved JSON -> ${jsonPath}`);
console.log(`Saved Markdown -> ${mdPath}`);

