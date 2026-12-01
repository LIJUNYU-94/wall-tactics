import {
  BOARD_SIZE,
  UNIT_STATS,
  createInitialState,
  serializeState,
  deserializeState,
  getBaseAt,
  getUnitAt,
  getUnitById,
  inspectBaseFacility,
  canProduceSoldiers,
  canProduceTanks,
  getMoveTargets,
  getBuildWallTargets,
  getDestroyWallTargets,
  getUnitAttackTargets,
  getVolleyAttackers,
  getPlayerSummary,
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
import { chooseNextAiAction } from './ai.js';
import {
  createReplayLog,
  serializeReplay,
  parseReplay,
  buildReplayFrames,
} from './replay.js';
import { createTranslator } from './i18n.js';
import {
  isMuted,
  toggleMute,
  playTurnSwitch,
  playDiceTick,
  playSoldierProduce,
  playSoldierAttack,
  playSoldierDeath,
  playTankProduce,
  playTankMove,
  playTankAttack,
  playTankDeath,
  playVictory,
} from './sound.js';

const SAVE_KEY = 'wall_tactics_save_v1';
const REPLAY_LIB_KEY = 'wall_tactics_replay_library_v1';

// ==================== UI STATE ====================
let state = createInitialState();
let lang = 'zh';
let t = createTranslator(lang);

let gameConfig = {
  mode: 'pvp',          // 'pvp' | 'pve'
  difficulty: 'tactical', // 'easy' | 'tactical'
  humanPlayer: 1,       // 1 | 2
  easyPlan: 'rush',     // 'rush' | 'expand' (rolled per match for Easy AI)
};

let selectedCell = null;     // { r, c }
let actionMode = null;       // null | 'move' | 'build' | 'destroy' | 'attack' | 'volley'
let isRollingAnim = false;
let diceHoldState = null;    // null | { roll, skipped }
let isMovingAnim = false;
let animatingUnitId = null;
let hitFlashKey = null;
let toastTimer = null;
let autoSkipTimer = null;
let diceCloseTimer = null;
let aiStepTimer = null;

// Replay recording & playback state
let currentReplay = createReplayLog({ ...gameConfig });
let isReplayMode = false;
let replayFrames = [];
let replayIndex = 0;
let replayPlaying = false;
let replaySpeed = 1; // 1 | 2 | 4
let replayTimer = null;

// ==================== DOM REFS ====================
const elBoardTopBar = document.getElementById('board-top-bar');
const elTopPlayerDot = document.getElementById('top-player-dot');
const elTopPlayerLabel = document.getElementById('top-player-label');
const elApLabel = document.getElementById('ui-ap-label');
const elApPips = document.getElementById('ui-ap-pips');
const elApValue = document.getElementById('ui-ap-value');

const elCoordTop = document.getElementById('coord-top');
const elCoordLeft = document.getElementById('coord-left');
const elBoard = document.getElementById('board-grid');
const elMoveAnimLayer = document.getElementById('move-anim-layer');
const elHintBar = document.getElementById('action-hint-bar');

const elDiceOverlay = document.getElementById('dice-overlay');
const elDiceModalCard = document.getElementById('dice-modal-card');
const elDiceTurnTag = document.getElementById('dice-turn-tag');
const elDiceTurnTitle = document.getElementById('dice-turn-title');
const elDiceBox = document.getElementById('dice-box');
const elDicePromptText = document.getElementById('dice-prompt-text');
const btnRoll = document.getElementById('btn-roll');

const elTitle = document.getElementById('ui-title');
const elSubtitle = document.getElementById('ui-subtitle');
const elTurnPill = document.getElementById('ui-turn-pill');
const btnExportReplayHeader = document.getElementById('btn-export-replay');
const btnMute = document.getElementById('btn-mute');
const btnLang = document.getElementById('btn-lang');

const elReplayBar = document.getElementById('replay-bar');
const btnRepStart = document.getElementById('btn-rep-start');
const btnRepPrev = document.getElementById('btn-rep-prev');
const btnRepPlay = document.getElementById('btn-rep-play');
const btnRepNext = document.getElementById('btn-rep-next');
const btnRepSpeed = document.getElementById('btn-rep-speed');
const elReplaySlider = document.getElementById('replay-slider');
const elReplayStepText = document.getElementById('replay-step-text');
const btnRepExit = document.getElementById('btn-rep-exit');

const cardP1 = document.getElementById('card-p1');
const cardP2 = document.getElementById('card-p2');
const p1Name = document.getElementById('p1-name');
const p2Name = document.getElementById('p2-name');
const p1HqHp = document.getElementById('p1-hq-hp');
const p2HqHp = document.getElementById('p2-hq-hp');
const p1HqBar = document.getElementById('p1-hq-bar');
const p2HqBar = document.getElementById('p2-hq-bar');
const p1Metrics = document.getElementById('p1-metrics');
const p2Metrics = document.getElementById('p2-metrics');

const btnProdSoldier = document.getElementById('btn-prod-soldier');
const btnProdTank = document.getElementById('btn-prod-tank');
const elIconProdSoldier = document.getElementById('icon-prod-soldier');
const elIconProdTank = document.getElementById('icon-prod-tank');
const elProdSoldierLabel = document.getElementById('ui-prod-soldier-label');
const elProdTankLabel = document.getElementById('ui-prod-tank-label');
const elProdSoldierBadge = document.getElementById('ui-prod-soldier-badge');
const elProdTankBadge = document.getElementById('ui-prod-tank-badge');

const elSelTitle = document.getElementById('ui-selection-title');
const elSelBody = document.getElementById('selection-body');
const elUnitActions = document.getElementById('unit-actions');

const elLogTitle = document.getElementById('ui-log-title');
const elLogList = document.getElementById('log-list');

const btnSave = document.getElementById('btn-save');
const btnLoad = document.getElementById('btn-load');
const btnExport = document.getElementById('btn-export');
const btnImport = document.getElementById('btn-import');
const btnRule = document.getElementById('btn-rule');
const btnReset = document.getElementById('btn-reset');
const inputImportFile = document.getElementById('import-file');

const modalMode = document.getElementById('mode-modal');
const elModeTitle = document.getElementById('ui-mode-title');
const btnModeLang = document.getElementById('btn-mode-lang');
const btnChoicePvp = document.getElementById('choice-pvp');
const btnChoicePve = document.getElementById('choice-pve');
const elModePvp = document.getElementById('ui-mode-pvp');
const elModePvpDesc = document.getElementById('ui-mode-pvp-desc');
const elModePve = document.getElementById('ui-mode-pve');
const elModePveDesc = document.getElementById('ui-mode-pve-desc');
const elPveOptions = document.getElementById('pve-options');
const elModeDiffLabel = document.getElementById('ui-mode-diff-label');
const btnDiffEasy = document.getElementById('diff-easy');
const btnDiffTactical = document.getElementById('diff-tactical');
const elDiffEasy = document.getElementById('ui-diff-easy');
const elDiffEasyDesc = document.getElementById('ui-diff-easy-desc');
const elDiffTactical = document.getElementById('ui-diff-tactical');
const elDiffTacticalDesc = document.getElementById('ui-diff-tactical-desc');
const elModeSideLabel = document.getElementById('ui-mode-side-label');
const btnSideBlue = document.getElementById('side-blue');
const btnSideRed = document.getElementById('side-red');
const elSideBlue = document.getElementById('ui-side-blue');
const elSideRed = document.getElementById('ui-side-red');
const btnStartMatch = document.getElementById('btn-start-match');
const btnWatchReplay = document.getElementById('btn-watch-replay');
const inputReplayFile = document.getElementById('replay-file-input');

const modalReplayList = document.getElementById('replay-list-modal');
const elReplayListTitle = document.getElementById('ui-replay-list-title');
const btnReplayImport = document.getElementById('btn-replay-import');
const btnCloseReplayList = document.getElementById('btn-close-replay-list');
const elReplayMySection = document.getElementById('ui-replay-my-section');
const elReplayMyItems = document.getElementById('replay-my-items');
const elReplayTestSection = document.getElementById('ui-replay-test-section');
const elReplayTestItems = document.getElementById('replay-test-items');

const modalSaveReplay = document.getElementById('save-replay-modal');
const elSaveReplayTitle = document.getElementById('ui-save-replay-title');
const elSaveReplayLabel = document.getElementById('ui-save-replay-label');
const inputSaveReplayName = document.getElementById('save-replay-input');
const btnCloseSaveReplay = document.getElementById('btn-close-save-replay');
const btnConfirmSaveReplay = document.getElementById('btn-confirm-save-replay');

const modalRules = document.getElementById('rules-modal');
const elRulesTitle = document.getElementById('ui-rules-title');
const elRulesContent = document.getElementById('ui-rules-content');
const btnCloseRules = document.getElementById('btn-close-rules');

const modalVictory = document.getElementById('victory-modal');
const elVictoryTitle = document.getElementById('ui-victory-title');
const elVictoryDesc = document.getElementById('ui-victory-desc');
const btnVictoryReplay = document.getElementById('btn-victory-replay');
const btnVictoryExportReplay = document.getElementById('btn-victory-export-replay');
const btnPlayAgain = document.getElementById('btn-play-again');

const elToast = document.getElementById('toast');

// ==================== SVG ICONS (1.1 REDESIGN) ====================
function getDiceSvg(val) {
  const pipsMap = {
    1: [[24, 24]],
    2: [[14, 14], [34, 34]],
    3: [[14, 14], [24, 24], [34, 34]],
    4: [[14, 14], [34, 14], [14, 34], [34, 34]],
    5: [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]],
    6: [[14, 12], [34, 12], [14, 24], [34, 24], [14, 36], [34, 36]],
  };
  if (!val) {
    return `<svg viewBox="0 0 48 48" width="76" height="76">
      <text x="24" y="33" text-anchor="middle" font-size="26" font-weight="900" fill="#64748b">?</text>
    </svg>`;
  }
  const dots = (pipsMap[val] || [])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="4.6" fill="${val === 1 || val === 6 ? '#dc2626' : '#0f172a'}" />`)
    .join('');
  return `<svg viewBox="0 0 48 48" width="80" height="80">${dots}</svg>`;
}

/** Realistic flat-tactical brick/fortress wall SVG */
function getWallSvg(owner) {
  const palette = owner === 1
    ? { base: '#2563eb', top: '#60a5fa', dark: '#1e3a8a', mortar: '#bfdbfe' }
    : { base: '#dc2626', top: '#f87171', dark: '#7f1d1d', mortar: '#fecaca' };

  return `<svg viewBox="0 0 36 36" fill="none">
    <!-- Battlement top teeth -->
    <rect x="2" y="3" width="8" height="5" rx="1" fill="${palette.top}"/>
    <rect x="14" y="3" width="8" height="5" rx="1" fill="${palette.top}"/>
    <rect x="26" y="3" width="8" height="5" rx="1" fill="${palette.top}"/>
    <!-- Main fortress body -->
    <rect x="2" y="7" width="32" height="26" rx="2.5" fill="${palette.base}"/>
    <!-- Bottom shadow ledge -->
    <rect x="2" y="29" width="32" height="4" rx="1.5" fill="${palette.dark}" fill-opacity="0.65"/>
    <!-- Brick mortar lines -->
    <line x1="2" y1="14.5" x2="34" y2="14.5" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="2" y1="22" x2="34" y2="22" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="12" y1="7" x2="12" y2="14.5" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="24" y1="7" x2="24" y2="14.5" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="18" y1="14.5" x2="18" y2="22" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="11" y1="22" x2="11" y2="29" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <line x1="25" y1="22" x2="25" y2="29" stroke="${palette.mortar}" stroke-opacity="0.55" stroke-width="1.3"/>
    <!-- Outer crisp border -->
    <rect x="2.5" y="7.5" width="31" height="25" rx="2" stroke="${palette.dark}" stroke-opacity="0.45" stroke-width="1"/>
  </svg>`;
}

/** Clean round soldier head + helmet icon */
const SVG_SOLDIER_HEAD = `<svg class="unit-svg" viewBox="0 0 24 24" fill="currentColor">
  <!-- Helmet dome -->
  <path d="M5.5 11.5C5.5 7.4 8.4 4.5 12 4.5s6.5 2.9 6.5 7H5.5z"/>
  <!-- Helmet brim -->
  <rect x="4.5" y="10.8" width="15" height="2" rx="1"/>
  <!-- Face -->
  <path d="M7.5 12.8h9v1.5c0 2.5-2 4.5-4.5 4.5s-4.5-2-4.5-4.5v-1.5z" fill-opacity="0.88"/>
  <!-- Minimal tactical eyes -->
  <circle cx="10.2" cy="14.6" r="0.85" fill="#0f172a"/>
  <circle cx="13.8" cy="14.6" r="0.85" fill="#0f172a"/>
</svg>`;

/** Refined tactical tank icon */
const SVG_TANK = `<svg class="unit-svg" viewBox="0 0 24 24" fill="currentColor">
  <!-- Main barrel -->
  <rect x="13" y="8.2" width="9" height="2.4" rx="1"/>
  <rect x="20.4" y="7.6" width="2" height="3.6" rx="0.6"/>
  <!-- Turret -->
  <path d="M6.5 12.5V9.5c0-1.4 1.1-2.5 2.5-2.5h4.2c1.4 0 2.5 1.1 2.5 2.5v3H6.5z"/>
  <!-- Armored hull & tracks -->
  <rect x="2.5" y="12.5" width="18" height="6.2" rx="3.1"/>
  <!-- Road wheels -->
  <circle cx="6.2" cy="15.6" r="1.35" fill="#0f172a" fill-opacity="0.5"/>
  <circle cx="11.5" cy="15.6" r="1.35" fill="#0f172a" fill-opacity="0.5"/>
  <circle cx="16.8" cy="15.6" r="1.35" fill="#0f172a" fill-opacity="0.5"/>
</svg>`;

function getBaseSvg(type, owner) {
  const color = type === 'neutral' ? '#d97706' : owner === 1 ? '#2563eb' : '#dc2626';
  if (type === 'hq') {
    return `<svg class="base-icon" viewBox="0 0 24 24" fill="${color}">
      <path d="M12 2L4 6v6c0 5 3.4 9.5 8 10.8 4.6-1.3 8-5.8 8-10.8V6l-8-4zm0 4.2l4 2V12c0 2.9-1.7 5.7-4 6.8-2.3-1.1-4-3.9-4-6.8V8.2l4-2z"/>
    </svg>`;
  }
  return `<svg class="base-icon" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2">
    <polygon points="12,3 21,12 12,21 3,12" fill="${color}" fill-opacity="0.18"/>
    <circle cx="12" cy="12" r="2.6" fill="${color}"/>
  </svg>`;
}

function buildUnitTokenHtml(unit, hiddenForAnim = false) {
  const hpRatio = unit.hp / unit.maxHp;
  const hpCls = hpRatio <= 0.35 ? 'low' : hpRatio <= 0.65 ? 'mid' : '';
  return `
    <div class="unit-token ${unit.type} p${unit.owner} ${hiddenForAnim ? 'hidden-for-anim' : ''}">
      <span class="unit-hp-num">${unit.hp}</span>
      ${unit.type === 'soldier' ? SVG_SOLDIER_HEAD : SVG_TANK}
      <div class="unit-hp-bar">
        <div class="unit-hp-fill ${hpCls}" style="width:${Math.max(0, hpRatio * 100)}%"></div>
      </div>
    </div>
  `;
}

// ==================== HELPERS ====================
function getAiPlayer() {
  if (gameConfig.mode !== 'pve') return null;
  return gameConfig.humanPlayer === 1 ? 2 : 1;
}

function isModeModalOpen() {
  return !modalMode.classList.contains('hidden');
}

function isAiTurn() {
  if (isReplayMode) return false;
  const aiP = getAiPlayer();
  return Boolean(aiP && state.currentPlayer === aiP && state.phase !== 'GAME_OVER' && !isModeModalOpen());
}

function recordReplayAction(action) {
  if (isReplayMode) return;
  currentReplay.actions.push(action);
}

function playerName(p) {
  const base = p === 1 ? t('player1') : t('player2');
  if (gameConfig.mode === 'pve' && p === getAiPlayer()) {
    const tag = gameConfig.difficulty === 'easy' ? t('aiTagEasy') : t('aiTagTactical');
    return `${base.replace(/\s*\(P[12]\)/, '')} (${tag})`;
  }
  return base;
}

function unitTypeName(type) {
  return type === 'soldier' ? t('soldiers') : t('tanks');
}

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.add('hidden'), 2200);
}

function clearPendingTimers() {
  clearTimeout(autoSkipTimer);
  clearTimeout(diceCloseTimer);
  clearTimeout(aiStepTimer);
  clearInterval(replayTimer);
  aiStepTimer = null;
  replayTimer = null;
  replayPlaying = false;
  diceHoldState = null;
}

function getSelectedUnit() {
  if (!selectedCell) return null;
  return getUnitAt(state, selectedCell.r, selectedCell.c);
}

function getActiveHighlights() {
  const map = new Map();
  const unit = getSelectedUnit();
  if (!unit || state.phase !== 'ACTION' || unit.owner !== state.currentPlayer || isMovingAnim) {
    return map;
  }

  if (actionMode === null || actionMode === 'move') {
    for (const tgt of getMoveTargets(state, unit)) {
      map.set(`${tgt.r},${tgt.c}`, { mode: 'move', cost: tgt.cost });
    }
    if (actionMode === null) {
      for (const tgt of getUnitAttackTargets(state, unit)) {
        if (tgt.kind !== 'wall') {
          map.set(`${tgt.r},${tgt.c}`, { mode: 'attack', cost: tgt.cost, kind: tgt.kind });
        }
      }
    }
  } else if (actionMode === 'build') {
    for (const tgt of getBuildWallTargets(state, unit)) {
      map.set(`${tgt.r},${tgt.c}`, { mode: 'build', cost: tgt.cost });
    }
  } else if (actionMode === 'destroy') {
    for (const tgt of getDestroyWallTargets(state, unit)) {
      map.set(`${tgt.r},${tgt.c}`, { mode: 'destroy', cost: tgt.cost });
    }
  } else if (actionMode === 'attack') {
    for (const tgt of getUnitAttackTargets(state, unit)) {
      map.set(`${tgt.r},${tgt.c}`, { mode: 'attack', cost: tgt.cost, kind: tgt.kind });
    }
  } else if (actionMode === 'volley') {
    for (const tgt of getUnitAttackTargets(state, unit)) {
      if (tgt.kind === 'wall') continue;
      const attackers = getVolleyAttackers(state, unit.type, tgt.r, tgt.c, unit.owner);
      if (attackers.length >= 2) {
        map.set(`${tgt.r},${tgt.c}`, {
          mode: 'volley',
          cost: tgt.cost,
          count: attackers.length,
          dmg: attackers.length * UNIT_STATS[unit.type].attack,
        });
      }
    }
  }
  return map;
}

function getVolleyableTargets(unit) {
  if (!unit || state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) return [];
  return getUnitAttackTargets(state, unit).filter((tgt) => {
    if (tgt.kind === 'wall') return false;
    return getVolleyAttackers(state, unit.type, tgt.r, tgt.c, unit.owner).length >= 2;
  });
}

// ==================== ANIMATIONS ====================
function animateUnitAlongPath(unitSnapshot, path, onComplete) {
  if (!path || path.length < 2) {
    onComplete();
    return;
  }

  isMovingAnim = true;
  animatingUnitId = unitSnapshot.id;
  if (unitSnapshot.type === 'tank') {
    playTankMove(path.length - 1);
  }
  renderBoard();

  elMoveAnimLayer.innerHTML = '';
  const ghost = document.createElement('div');
  ghost.className = 'anim-unit-ghost';
  ghost.innerHTML = buildUnitTokenHtml(unitSnapshot, false);
  ghost.style.transition = 'none';
  ghost.style.transform = `translate(${path[0].c * 100}%, ${path[0].r * 100}%)`;
  elMoveAnimLayer.appendChild(ghost);

  // Force reflow before enabling smooth step transition
  void ghost.offsetWidth;
  ghost.style.transition = 'transform 95ms linear';

  let stepIdx = 1;
  const runNextStep = () => {
    if (stepIdx >= path.length) {
      elMoveAnimLayer.innerHTML = '';
      isMovingAnim = false;
      animatingUnitId = null;
      onComplete();
      return;
    }
    const pt = path[stepIdx];
    ghost.style.transform = `translate(${pt.c * 100}%, ${pt.r * 100}%)`;
    stepIdx++;
    setTimeout(runNextStep, 98);
  };

  requestAnimationFrame(runNextStep);
}

function triggerHitFlash(r, c) {
  hitFlashKey = `${r},${c}`;
  renderBoard();
  setTimeout(() => {
    hitFlashKey = null;
  }, 240);
}

// ==================== RENDERING ====================
function initCoords() {
  elCoordTop.innerHTML = '';
  elCoordLeft.innerHTML = '';
  for (let i = 1; i <= BOARD_SIZE; i++) {
    const topSpan = document.createElement('span');
    topSpan.textContent = String(i);
    elCoordTop.appendChild(topSpan);

    const leftSpan = document.createElement('span');
    leftSpan.textContent = String(i);
    elCoordLeft.appendChild(leftSpan);
  }
}

function renderBoardTopBar() {
  elBoardTopBar.className = `board-top-bar p${state.currentPlayer}`;
  elTopPlayerDot.className = `player-dot p${state.currentPlayer}`;
  elTopPlayerLabel.textContent = isAiTurn()
    ? `${playerName(state.currentPlayer)} · ${t('aiThinking')}`
    : playerName(state.currentPlayer);
  elApLabel.textContent = t('ap');

  const apCount = state.phase === 'ROLL' ? 0 : state.ap;
  elApValue.textContent = state.phase === 'ROLL' ? '-' : String(apCount);

  elApPips.innerHTML = '';
  for (let i = 1; i <= 6; i++) {
    const pip = document.createElement('span');
    pip.className = `ap-pip ${i <= apCount ? `active p${state.currentPlayer}` : ''}`;
    elApPips.appendChild(pip);
  }
}

function renderDiceOverlay() {
  if (state.phase === 'GAME_OVER' || isReplayMode) {
    elDiceOverlay.classList.add('hidden');
    return;
  }

  const shouldShow =
    state.phase === 'ROLL' ||
    state.phase === 'NO_ACTION' ||
    isRollingAnim ||
    diceHoldState !== null;

  if (!shouldShow) {
    elDiceOverlay.classList.add('hidden');
    return;
  }

  elDiceOverlay.classList.remove('hidden');
  elDiceModalCard.className = `dice-modal-card p${state.currentPlayer}`;
  elDiceTurnTag.textContent = t('turn', { n: state.turn });
  elDiceTurnTitle.textContent = t('turnBanner', { player: playerName(state.currentPlayer) });

  if (isRollingAnim) {
    btnRoll.disabled = true;
    elDicePromptText.className = 'dice-prompt-text';
    elDicePromptText.textContent = t('rolling');
  } else if (diceHoldState) {
    btnRoll.disabled = true;
    elDiceBox.innerHTML = getDiceSvg(diceHoldState.roll);
    if (diceHoldState.skipped) {
      elDicePromptText.className = 'dice-prompt-text warning';
      elDicePromptText.textContent = t('noActionBanner', { roll: diceHoldState.roll });
    } else {
      elDicePromptText.className = 'dice-prompt-text';
      elDicePromptText.textContent = t('rollResult', { roll: diceHoldState.roll });
    }
  } else {
    btnRoll.disabled = isAiTurn();
    elDiceBox.classList.remove('rolling', 'landed');
    elDiceBox.innerHTML = getDiceSvg(null);
    elDicePromptText.className = 'dice-prompt-text';
    elDicePromptText.textContent = isAiTurn() ? t('aiThinking') : t('dicePrompt');
  }
}

function renderBoard() {
  renderBoardTopBar();
  const highlights = getActiveHighlights();

  const interiorOwner = new Map();
  const baseFacilityMap = new Map();
  for (const base of state.bases) {
    const info = inspectBaseFacility(state, base);
    if (info) {
      baseFacilityMap.set(base.id, info);
      for (const cell of info.interior) {
        interiorOwner.set(`${cell.r},${cell.c}`, info.owner);
      }
    }
  }

  elBoard.innerHTML = '';
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cellEl = document.createElement('div');
      cellEl.className = 'cell';
      if ((r + c) % 2 === 1) cellEl.classList.add('checker');
      cellEl.dataset.r = r;
      cellEl.dataset.c = c;

      const key = `${r},${c}`;
      if (hitFlashKey === key) cellEl.classList.add('hit-flash');

      const base = getBaseAt(state, r, c);
      const wallOwner = state.walls[r][c];
      const unit = getUnitAt(state, r, c);

      if (interiorOwner.has(key)) {
        cellEl.classList.add(`facility-interior-${interiorOwner.get(key)}`);
      }

      if (base) {
        if (base.type === 'hq') cellEl.classList.add(`base-hq-${base.owner}`);
        else cellEl.classList.add('base-neutral');

        const marker = document.createElement('div');
        marker.className = 'base-marker';
        marker.innerHTML = getBaseSvg(base.type, base.owner);

        if (base.type === 'hq') {
          const pips = document.createElement('div');
          pips.className = 'base-hp-pips';
          for (let i = 0; i < base.maxHp; i++) {
            const pip = document.createElement('span');
            pip.className = `base-hp-pip ${i < base.hp ? `filled p${base.owner}` : ''}`;
            pips.appendChild(pip);
          }
          marker.appendChild(pips);
        }
        cellEl.appendChild(marker);

        const fac = baseFacilityMap.get(base.id);
        if (fac) {
          const tag = document.createElement('span');
          tag.className = `facility-tag p${fac.owner}`;
          tag.textContent = fac.kind === 'barracks' ? 'B' : 'F';
          cellEl.appendChild(tag);
        }
      }

      if (wallOwner) {
        const wallWrap = document.createElement('div');
        wallWrap.className = 'wall-svg-wrap';
        wallWrap.innerHTML = getWallSvg(wallOwner);
        cellEl.appendChild(wallWrap);
      }

      if (unit) {
        const temp = document.createElement('div');
        temp.style.display = 'contents';
        temp.innerHTML = buildUnitTokenHtml(unit, unit.id === animatingUnitId);
        cellEl.appendChild(temp.firstElementChild);
      }

      if (selectedCell && selectedCell.r === r && selectedCell.c === c) {
        cellEl.classList.add('selected');
      }

      const hl = highlights.get(key);
      if (hl) {
        cellEl.classList.add(`hl-${hl.mode}`);
        const costTag = document.createElement('span');
        costTag.className = 'cell-cost-tag';
        costTag.textContent = hl.mode === 'volley' ? `×${hl.count} (-${hl.dmg})` : `-${hl.cost}`;
        cellEl.appendChild(costTag);
      }

      cellEl.addEventListener('click', () => onCellClick(r, c));
      cellEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        clearActionMode();
      });

      elBoard.appendChild(cellEl);
    }
  }

  // Action hint bar
  const selectedUnit = getSelectedUnit();
  const isOwnActiveUnit =
    selectedUnit &&
    state.phase === 'ACTION' &&
    selectedUnit.owner === state.currentPlayer &&
    !diceHoldState &&
    !isMovingAnim;

  if (isOwnActiveUnit && actionMode) {
    const modeLabelMap = {
      move: t('actionMove'),
      build: t('actionBuildWall'),
      destroy: t('actionDestroyWall'),
      attack: t('actionAttack'),
      volley: t('actionVolley'),
    };
    elHintBar.textContent = t('hintSelectTarget', { mode: modeLabelMap[actionMode] || actionMode });
    elHintBar.classList.remove('hidden');
  } else if (isOwnActiveUnit) {
    elHintBar.textContent = t('hintSmartDefault');
    elHintBar.classList.remove('hidden');
  } else {
    elHintBar.classList.add('hidden');
  }
}

function renderSidebar() {
  elTitle.textContent = t('appTitle');
  if (isReplayMode) {
    elSubtitle.textContent = currentReplay.meta?.title || t('replayModeSub');
  } else if (gameConfig.mode === 'pve') {
    elSubtitle.textContent =
      gameConfig.difficulty === 'easy' ? t('appSubtitlePveEasy') : t('appSubtitlePveTactical');
  } else {
    elSubtitle.textContent = t('appSubtitle');
  }
  elTurnPill.textContent = t('turn', { n: state.turn });
  btnMute.textContent = isMuted() ? '🔇' : '🔊';
  btnLang.textContent = t('langSwitch');

  // Player cards
  const s1 = getPlayerSummary(state, 1);
  const s2 = getPlayerSummary(state, 2);

  p1Name.textContent = playerName(1);
  p2Name.textContent = playerName(2);
  p1HqHp.textContent = `HP ${s1.hqHp}/${s1.hqMaxHp}`;
  p2HqHp.textContent = `HP ${s2.hqHp}/${s2.hqMaxHp}`;
  p1HqBar.style.width = `${(s1.hqHp / s1.hqMaxHp) * 100}%`;
  p2HqBar.style.width = `${(s2.hqHp / s2.hqMaxHp) * 100}%`;

  cardP1.classList.toggle('active', state.currentPlayer === 1 && state.phase !== 'GAME_OVER');
  cardP2.classList.toggle('active', state.currentPlayer === 2 && state.phase !== 'GAME_OVER');

  const renderMetrics = (sum) => `
    <span class="metric-chip">${t('soldiers')} ${sum.soldiers}</span>
    <span class="metric-chip">${t('tanks')} ${sum.tanks}</span>
    <span class="metric-chip">${t('walls')} ${sum.walls}</span>
    <span class="metric-chip">${t('barracks')} ${sum.barracksReady}/${sum.barracksCount}</span>
    <span class="metric-chip">${t('tankFactory')} ${sum.factoriesReady}/${sum.factoriesCount}</span>
  `;
  p1Metrics.innerHTML = renderMetrics(s1);
  p2Metrics.innerHTML = renderMetrics(s2);

  // Enlarged Production Buttons with Icons
  const curSummary = state.currentPlayer === 1 ? s1 : s2;
  elIconProdSoldier.className = `produce-icon p${state.currentPlayer}`;
  elIconProdTank.className = `produce-icon p${state.currentPlayer}`;
  elIconProdSoldier.innerHTML = SVG_SOLDIER_HEAD;
  elIconProdTank.innerHTML = SVG_TANK;

  elProdSoldierLabel.textContent = t('produceSoldier');
  elProdTankLabel.textContent = t('produceTank');
  elProdSoldierBadge.textContent = String(curSummary.barracksReady + curSummary.factoriesReady);
  elProdTankBadge.textContent = String(curSummary.factoriesReady);
  btnProdSoldier.disabled = !canProduceSoldiers(state) || isMovingAnim || Boolean(diceHoldState) || isAiTurn() || isReplayMode;
  btnProdTank.disabled = !canProduceTanks(state) || isMovingAnim || Boolean(diceHoldState) || isAiTurn() || isReplayMode;

  // Selection details & actions
  renderSelectionPanel();

  // Battle log
  elLogTitle.textContent = t('logTitle');
  elLogList.innerHTML = state.logs
    .map((entry) => {
      const p = entry.params || {};
      const resolvedParams = { ...p };
      if (p.player) resolvedParams.player = playerName(p.player);
      if (p.loser) resolvedParams.loser = playerName(p.loser);
      if (p.unitType) resolvedParams.unit = unitTypeName(p.unitType);
      if (p.targetType) resolvedParams.target = unitTypeName(p.targetType);

      const cls = p.player === 1 ? 'p1' : p.player === 2 ? 'p2' : 'system';
      return `<li class="log-item ${cls}">${t(entry.key, resolvedParams)}</li>`;
    })
    .join('');

  // Bottom buttons
  btnSave.textContent = t('btnSave');
  btnLoad.textContent = t('btnLoad');
  btnExport.textContent = t('exportJson');
  btnImport.textContent = t('importJson');
  btnRule.textContent = t('btnRule');
  btnReset.textContent = t('btnReset');

  // Rules modal
  elRulesTitle.textContent = t('rulesTitle');
  btnCloseRules.textContent = t('rulesClose');
  elRulesContent.innerHTML = t('rulesHtml');

  // Mode Select Modal text & active states
  elModeTitle.textContent = t('modeTitle');
  btnModeLang.textContent = t('langSwitch');
  elModePvp.textContent = t('modePvp');
  elModePvpDesc.textContent = t('modePvpDesc');
  elModePve.textContent = t('modePve');
  elModePveDesc.textContent = t('modePveDesc');
  elModeDiffLabel.textContent = t('modeDifficulty');
  elDiffEasy.textContent = t('diffEasy');
  elDiffEasyDesc.textContent = t('diffEasyDesc');
  elDiffTactical.textContent = t('diffTactical');
  elDiffTacticalDesc.textContent = t('diffTacticalDesc');
  elModeSideLabel.textContent = t('modeSide');
  elSideBlue.textContent = t('sideBlue');
  elSideRed.textContent = t('sideRed');
  btnStartMatch.textContent = t('btnStartMatch');
  btnWatchReplay.textContent = t('btnWatchReplay');
  btnRepExit.textContent = t('replayExit');
  btnVictoryReplay.textContent = t('btnReplayMatch');
  btnVictoryExportReplay.textContent = t('btnExportReplay');
  elReplayListTitle.textContent = t('replayListTitle');
  btnReplayImport.textContent = t('replayBtnImport');
  btnCloseReplayList.textContent = t('rulesClose');
  elReplayMySection.textContent = t('replayMySection');
  elReplayTestSection.textContent = t('replayTestSection');
  elSaveReplayTitle.textContent = t('replaySaveTitle');
  elSaveReplayLabel.textContent = t('replaySaveLabel');
  btnCloseSaveReplay.textContent = t('rulesClose');
  btnConfirmSaveReplay.textContent = t('replaySaveConfirm');

  // Replay Control Bar
  if (isReplayMode) {
    elReplayBar.classList.remove('hidden');
    const maxIdx = Math.max(0, replayFrames.length - 1);
    elReplaySlider.max = String(maxIdx);
    elReplaySlider.value = String(replayIndex);
    elReplayStepText.textContent = `${replayIndex} / ${maxIdx}`;
    btnRepPlay.textContent = replayPlaying ? '⏸' : '▶';
    btnRepSpeed.textContent = `${replaySpeed}x`;
  } else {
    elReplayBar.classList.add('hidden');
  }

  btnChoicePvp.classList.toggle('active', gameConfig.mode === 'pvp');
  btnChoicePve.classList.toggle('active', gameConfig.mode === 'pve');
  elPveOptions.classList.toggle('hidden', gameConfig.mode !== 'pve');
  btnDiffEasy.classList.toggle('active', gameConfig.difficulty === 'easy');
  btnDiffTactical.classList.toggle('active', gameConfig.difficulty === 'tactical');
  btnSideBlue.classList.toggle('active', gameConfig.humanPlayer === 1);
  btnSideRed.classList.toggle('active', gameConfig.humanPlayer === 2);

  // Victory modal (never show on top of Mode Select screen or Replay Mode)
  if (state.phase === 'GAME_OVER' && state.winner && !isModeModalOpen() && !isReplayMode) {
    elVictoryTitle.textContent = t('victoryTitle', { player: playerName(state.winner) });
    elVictoryDesc.textContent =
      state.winReason === 'eliminated' ? t('victoryDescEliminated') : t('victoryDesc');
    btnPlayAgain.textContent = t('playAgain');
    modalVictory.classList.remove('hidden');
  } else {
    modalVictory.classList.add('hidden');
  }
}

function renderSelectionPanel() {
  elSelTitle.textContent = t('selectionTitle');
  elUnitActions.innerHTML = '';

  if (!selectedCell) {
    elSelBody.innerHTML = `<div class="sel-meta">${t('emptySelection')}</div>`;
    return;
  }

  const { r, c } = selectedCell;
  const coordText = t('coord', { x: c + 1, y: r + 1 });
  const unit = getUnitAt(state, r, c);
  const base = getBaseAt(state, r, c);
  const wallOwner = state.walls[r][c];

  if (unit) {
    const stats = UNIT_STATS[unit.type];
    const title = unit.type === 'soldier'
      ? t('unitSoldier', { owner: playerName(unit.owner) })
      : t('unitTank', { owner: playerName(unit.owner) });
    const rangeTxt = unit.type === 'soldier' ? t('rangeSoldier') : t('rangeTank');

    elSelBody.innerHTML = `
      <div class="sel-header">
        <span>${title}</span>
        <span class="sel-meta">${coordText}</span>
      </div>
      <div class="sel-meta">
        ${t('hpLabel')}: <strong>${unit.hp}/${unit.maxHp}</strong> ·
        ${t('atkLabel')}: <strong>${stats.attack}</strong> ·
        ${t('rangeLabel')}: ${rangeTxt}
      </div>
    `;

    if (state.phase === 'ACTION' && unit.owner === state.currentPlayer) {
      const moveList = getMoveTargets(state, unit);
      const volleyList = getVolleyableTargets(unit);

      addActionButton('move', `${t('actionMove')} (${stats.moveCost} AP)`, moveList.length === 0);
      if (unit.type === 'soldier') {
        addActionButton('build', t('actionBuildWall'), state.ap < 1);
        addActionButton('destroy', t('actionDestroyWall'), state.ap < 1);
      }
      addActionButton('attack', `${t('actionAttack')} (${stats.attackCost} AP)`, state.ap < stats.attackCost);
      if (volleyList.length > 0) {
        addActionButton('volley', `${t('actionVolley')} (${stats.attackCost} AP)`, false, true);
      }
      if (actionMode) {
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'btn btn-ghost btn-sm';
        cancelBtn.textContent = t('actionCancel');
        cancelBtn.onclick = clearActionMode;
        elUnitActions.appendChild(cancelBtn);
      }
    }
    return;
  }

  if (base) {
    const baseTitle = base.type === 'hq'
      ? t('cellHq', { owner: playerName(base.owner) })
      : t('cellNeutral');
    const fac = inspectBaseFacility(state, base);
    let facText = t('facilityStatusNone');
    if (fac) {
      facText = fac.kind === 'barracks'
        ? t('facilityStatusBarracks', { owner: playerName(fac.owner) })
        : t('facilityStatusFactory', { owner: playerName(fac.owner) });
    }
    const hpLine = base.type === 'hq' ? `${t('hpLabel')}: <strong>${base.hp}/${base.maxHp}</strong> · ` : '';
    elSelBody.innerHTML = `
      <div class="sel-header">
        <span>${baseTitle}</span>
        <span class="sel-meta">${coordText}</span>
      </div>
      <div class="sel-meta">${hpLine}${facText}</div>
    `;
    return;
  }

  if (wallOwner) {
    elSelBody.innerHTML = `
      <div class="sel-header">
        <span>${t('cellWall', { owner: playerName(wallOwner) })}</span>
        <span class="sel-meta">${coordText}</span>
      </div>
    `;
    return;
  }

  elSelBody.innerHTML = `
    <div class="sel-header">
      <span>${t('cellEmpty')}</span>
      <span class="sel-meta">${coordText}</span>
    </div>
  `;
}

function addActionButton(mode, label, disabled, isVolley = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn btn-action ${isVolley ? 'volley' : ''} ${actionMode === mode ? 'active' : ''}`;
  btn.textContent = label;
  btn.disabled = disabled;
  btn.onclick = () => {
    actionMode = actionMode === mode ? null : mode;
    renderAll();
  };
  elUnitActions.appendChild(btn);
}

function clearActionMode() {
  if (actionMode !== null) {
    actionMode = null;
  } else {
    selectedCell = null;
  }
  renderAll();
}

function renderAll() {
  renderBoard();
  renderSidebar();
  renderDiceOverlay();
  scheduleAiTurnIfNeeded();
}

// ==================== AI TURN RUNNER ====================
function scheduleAiTurnIfNeeded() {
  if (!isAiTurn()) return;
  if (isRollingAnim || isMovingAnim || diceHoldState || aiStepTimer) return;

  if (state.phase === 'ROLL') {
    aiStepTimer = setTimeout(() => {
      aiStepTimer = null;
      if (!isAiTurn() || state.phase !== 'ROLL') return;
      handleRollDice(true);
    }, 520);
    return;
  }

  if (state.phase === 'ACTION') {
    aiStepTimer = setTimeout(() => {
      aiStepTimer = null;
      if (!isAiTurn() || state.phase !== 'ACTION') return;
      executeOneAiAction();
    }, 420);
  }
}

function executeOneAiAction() {
  const aiPlayer = getAiPlayer();
  const prevPlayer = state.currentPlayer;
  const action = chooseNextAiAction(state, aiPlayer, gameConfig);

  if (!action) {
    renderAll();
    return;
  }

  if (action.type === 'produce_soldier') {
    const res = produceSoldiers(state);
    if (res.ok) {
      recordReplayAction({ type: 'produce_soldier' });
      playSoldierProduce();
      if (state.currentPlayer !== prevPlayer) setTimeout(playTurnSwitch, 200);
      renderAll();
    }
    return;
  }

  if (action.type === 'produce_tank') {
    const res = produceTanks(state);
    if (res.ok) {
      recordReplayAction({ type: 'produce_tank' });
      playTankProduce();
      if (state.currentPlayer !== prevPlayer) setTimeout(playTurnSwitch, 240);
      renderAll();
    }
    return;
  }

  const unit = getUnitById(state, action.unitId);
  if (!unit) {
    renderAll();
    return;
  }
  const unitSnapshot = { ...unit };
  let res = { ok: false };
  let sfxKind = action.type;

  if (action.type === 'move') {
    res = moveUnit(state, action.unitId, action.r, action.c);
  } else if (action.type === 'build') {
    res = buildWall(state, action.unitId, action.r, action.c);
  } else if (action.type === 'destroy') {
    res = destroyWall(state, action.unitId, action.r, action.c);
  } else if (action.type === 'attack') {
    res = attackTarget(state, action.unitId, action.r, action.c, action.isVolley);
  } else if (action.type === 'walk_and_act') {
    res = walkAndAct(state, action.unitId, action.action, action.r, action.c, action.isVolley);
    sfxKind = action.action;
  }

  if (!res.ok) {
    renderAll();
    return;
  }
  recordReplayAction({ ...action });

  finalizeActionWithAnimation(unitSnapshot, action.unitId, false, sfxKind, res, prevPlayer, action.r, action.c);
}

// ==================== SFX DISPATCH ====================
function playPostActionSfx(actionKind, res, prevPlayer, targetR, targetC) {
  if (actionKind === 'attack' || (actionKind === 'destroy' && res.attackerType === 'tank')) {
    if (res.attackerType === 'tank') playTankAttack();
    else playSoldierAttack();
    if (targetR !== undefined && targetC !== undefined) {
      triggerHitFlash(targetR, targetC);
    }
    if (res.destroyedType === 'soldier') {
      setTimeout(playSoldierDeath, 110);
    } else if (res.destroyedType === 'tank') {
      setTimeout(playTankDeath, 130);
    }
  }

  if (state.phase === 'GAME_OVER') {
    setTimeout(playVictory, 180);
  } else if (state.currentPlayer !== prevPlayer) {
    setTimeout(playTurnSwitch, 140);
  }
}

// ==================== INTERACTIONS ====================
function syncSelectionAfterAction(unitId, keepStickyMode) {
  const updatedUnit = getUnitById(state, unitId);
  if (state.phase !== 'ACTION' || !updatedUnit || updatedUnit.owner !== state.currentPlayer) {
    actionMode = null;
    if (state.phase === 'ROLL') selectedCell = null;
    return;
  }
  selectedCell = { r: updatedUnit.r, c: updatedUnit.c };
  if (!keepStickyMode) {
    actionMode = null;
  }
}

function finalizeActionWithAnimation(unitSnapshot, unitId, keepStickyMode, actionKind, res, prevPlayer, targetR, targetC) {
  if (res.path && res.path.length >= 2) {
    animateUnitAlongPath(unitSnapshot, res.path, () => {
      syncSelectionAfterAction(unitId, keepStickyMode);
      playPostActionSfx(actionKind, res, prevPlayer, targetR, targetC);
      renderAll();
    });
  } else {
    syncSelectionAfterAction(unitId, keepStickyMode);
    playPostActionSfx(actionKind, res, prevPlayer, targetR, targetC);
    renderAll();
  }
}

function onCellClick(r, c) {
  if (state.phase === 'GAME_OVER' || isMovingAnim || isRollingAnim || diceHoldState || isAiTurn() || isReplayMode) return;

  const selectedUnit = getSelectedUnit();
  const isOwnActiveUnit =
    selectedUnit && state.phase === 'ACTION' && selectedUnit.owner === state.currentPlayer;

  const clickedUnit = getUnitAt(state, r, c);
  const clickedBase = getBaseAt(state, r, c);
  const clickedWall = state.walls[r][c];

  if (!isOwnActiveUnit) {
    actionMode = null;
    selectedCell = { r, c };
    renderAll();
    return;
  }

  const unitId = selectedUnit.id;
  const unitSnapshot = { ...selectedUnit };
  const prevPlayer = state.currentPlayer;
  const isSelfClick = r === selectedUnit.r && c === selectedUnit.c;
  const isOtherFriendlyUnit = clickedUnit && clickedUnit.owner === state.currentPlayer && !isSelfClick;

  if (isOtherFriendlyUnit) {
    selectedCell = { r, c };
    if (clickedUnit.type !== 'soldier' && (actionMode === 'build' || actionMode === 'destroy')) {
      actionMode = null;
    }
    renderAll();
    return;
  }

  if (isSelfClick) {
    if (actionMode !== null) {
      actionMode = null;
    } else if (selectedUnit.type === 'soldier') {
      actionMode = 'build';
    }
    renderAll();
    return;
  }

  // ===== CASE A: Sticky explicit mode =====
  if (actionMode !== null) {
    const modeUsed = actionMode;
    let res = { ok: false };
    let errKey = 'errImpossibleMove';

    if (modeUsed === 'move') {
      res = moveUnit(state, unitId, r, c);
      errKey = 'errImpossibleMove';
      if (res.ok) recordReplayAction({ type: 'move', unitId, r, c });
    } else if (modeUsed === 'build') {
      res = walkAndAct(state, unitId, 'build', r, c, false);
      errKey = 'errImpossibleBuild';
      if (res.ok) recordReplayAction({ type: 'walk_and_act', unitId, action: 'build', r, c, isVolley: false });
    } else if (modeUsed === 'destroy') {
      res = walkAndAct(state, unitId, 'destroy', r, c, false);
      errKey = 'errImpossibleDestroy';
      if (res.ok) recordReplayAction({ type: 'walk_and_act', unitId, action: 'destroy', r, c, isVolley: false });
    } else if (modeUsed === 'attack') {
      res = walkAndAct(state, unitId, 'attack', r, c, false);
      errKey = 'errImpossibleAttack';
      if (res.ok) recordReplayAction({ type: 'walk_and_act', unitId, action: 'attack', r, c, isVolley: false });
    } else if (modeUsed === 'volley') {
      const attackers = getVolleyAttackers(state, selectedUnit.type, r, c, selectedUnit.owner);
      if (attackers.length >= 2) {
        res = attackTarget(state, unitId, r, c, true);
        if (res.ok) recordReplayAction({ type: 'attack', unitId, r, c, isVolley: true });
      }
      errKey = 'errImpossibleVolley';
    }

    if (!res.ok) {
      showToast(t(errKey));
      return;
    }

    finalizeActionWithAnimation(
      unitSnapshot,
      unitId,
      true,
      modeUsed === 'volley' ? 'attack' : modeUsed,
      res,
      prevPlayer,
      r,
      c
    );
    return;
  }

  // ===== CASE B: Smart Default Mode =====
  const isEnemyUnit = clickedUnit && clickedUnit.owner !== state.currentPlayer;
  const isEnemyHq = !clickedUnit && clickedBase && clickedBase.type === 'hq' && clickedBase.owner !== state.currentPlayer;
  if (isEnemyUnit || isEnemyHq) {
    const res = walkAndAct(state, unitId, 'attack', r, c, false);
    if (!res.ok) {
      showToast(t('errImpossibleAttack'));
      return;
    }
    recordReplayAction({ type: 'walk_and_act', unitId, action: 'attack', r, c, isVolley: false });
    finalizeActionWithAnimation(unitSnapshot, unitId, false, 'attack', res, prevPlayer, r, c);
    return;
  }

  if (clickedWall !== 0) {
    const res = walkAndAct(state, unitId, 'destroy', r, c, false);
    if (!res.ok) {
      showToast(t('errImpossibleDestroy'));
      return;
    }
    recordReplayAction({ type: 'walk_and_act', unitId, action: 'destroy', r, c, isVolley: false });
    finalizeActionWithAnimation(unitSnapshot, unitId, false, 'destroy', res, prevPlayer, r, c);
    return;
  }

  const res = moveUnit(state, unitId, r, c);
  if (!res.ok) {
    showToast(t('errImpossibleMove'));
    return;
  }
  recordReplayAction({ type: 'move', unitId, r, c });
  finalizeActionWithAnimation(unitSnapshot, unitId, false, 'move', res, prevPlayer, r, c);
}

function handleRollDice(fromAi = false) {
  if (state.phase !== 'ROLL' || isRollingAnim || diceHoldState) return;
  if (!fromAi && isAiTurn()) return;
  isRollingAnim = true;
  actionMode = null;
  elDiceBox.classList.remove('landed');
  elDiceBox.classList.add('rolling');
  renderDiceOverlay();

  let ticks = 0;
  const interval = setInterval(() => {
    const fake = Math.floor(Math.random() * 6) + 1;
    elDiceBox.innerHTML = getDiceSvg(fake);
    playDiceTick();
    ticks++;
    if (ticks >= 10) {
      clearInterval(interval);
      isRollingAnim = false;
      elDiceBox.classList.remove('rolling');
      elDiceBox.classList.add('landed');

      const res = rollDice(state);
      recordReplayAction({ type: 'roll', roll: res.roll });
      diceHoldState = { roll: res.roll, skipped: res.skipped };
      renderAll();

      if (res.skipped) {
        autoSkipTimer = setTimeout(() => {
          confirmSkipTurn(state);
          recordReplayAction({ type: 'skip' });
          diceHoldState = null;
          selectedCell = null;
          actionMode = null;
          playTurnSwitch();
          renderAll();
        }, 1050);
      } else {
        // Show big landed dice briefly, then dismiss into ACTION phase
        diceCloseTimer = setTimeout(() => {
          diceHoldState = null;
          renderAll();
        }, 420);
      }
    }
  }, 55);
}

btnRoll.addEventListener('click', () => handleRollDice(false));

function startNewMatch() {
  clearPendingTimers();
  isReplayMode = false;
  replayFrames = [];
  replayIndex = 0;
  if (gameConfig.mode === 'pve' && gameConfig.difficulty === 'easy') {
    gameConfig.easyPlan = Math.random() < 0.5 ? 'rush' : 'expand';
  }
  state = createInitialState();
  state.meta = { ...gameConfig };
  currentReplay = createReplayLog({ ...gameConfig });
  selectedCell = null;
  actionMode = null;
  modalMode.classList.add('hidden');
  renderAll();
}

function loadReplayLibrary() {
  try {
    const raw = localStorage.getItem(REPLAY_LIB_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveReplayLibrary(list) {
  localStorage.setItem(REPLAY_LIB_KEY, JSON.stringify(list));
}

function buildDefaultReplayName() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const modeTxt = gameConfig.mode === 'pve'
    ? (gameConfig.difficulty === 'easy' ? t('diffEasy') : t('diffTactical'))
    : t('modePvp');
  return `${modeTxt} · ${t('turn', { n: state.turn })} (${stamp})`;
}

function openSaveReplayModal() {
  if (!currentReplay || currentReplay.actions.length === 0) {
    showToast(t('replayEmpty'));
    return;
  }
  inputSaveReplayName.value = buildDefaultReplayName();
  modalSaveReplay.classList.remove('hidden');
  setTimeout(() => {
    inputSaveReplayName.focus();
    inputSaveReplayName.select();
  }, 30);
}

function confirmSaveCurrentReplay() {
  const name = inputSaveReplayName.value.trim() || buildDefaultReplayName();
  const replayCopy = JSON.parse(JSON.stringify(currentReplay));
  replayCopy.meta = { ...(replayCopy.meta || {}), title: name };

  const lib = loadReplayLibrary();
  lib.unshift({
    id: `rep_${Date.now()}`,
    name,
    turns: state.turn,
    steps: replayCopy.actions.length,
    savedAt: new Date().toLocaleString(),
    replay: replayCopy,
  });
  saveReplayLibrary(lib);
  modalSaveReplay.classList.add('hidden');
  showToast(t('replayExported'));
}

function downloadReplayFile(replayObj, filenameBase) {
  const blob = new Blob([serializeReplay(replayObj)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameBase || 'wall-tactics'}.replay.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function openReplayListModal() {
  renderSidebar();
  renderMyReplayItems();
  modalReplayList.classList.remove('hidden');

  // Also load built-in 10 benchmark replays if served locally
  elReplayTestSection.classList.add('hidden');
  elReplayTestItems.innerHTML = '';
  try {
    const resp = await fetch('./test-reports/replays/index.json', { cache: 'no-store' });
    if (resp.ok) {
      const items = await resp.json();
      if (Array.isArray(items) && items.length > 0) {
        elReplayTestSection.classList.remove('hidden');
        elReplayTestItems.innerHTML = '';
        for (const item of items) {
          const row = document.createElement('div');
          row.className = 'replay-row';
          row.innerHTML = `
            <div class="replay-row-info">
              <div class="replay-row-name">${item.title}</div>
              <div class="replay-row-meta">${item.subtitle}</div>
            </div>
            <div class="replay-row-actions">
              <button class="btn btn-primary btn-sm" type="button">▶ ${t('replayBtnPlay')}</button>
            </div>
          `;
          row.querySelector('button').addEventListener('click', async () => {
            try {
              const r = await fetch(`./test-reports/replays/${item.file}`, { cache: 'no-store' });
              const parsed = parseReplay(await r.text());
              modalReplayList.classList.add('hidden');
              enterReplayMode(parsed);
            } catch {
              showToast(t('replayInvalid'));
            }
          });
          elReplayTestItems.appendChild(row);
        }
      }
    }
  } catch {
    // Offline file:// mode without local test-reports is completely fine
  }
}

function renderMyReplayItems() {
  const lib = loadReplayLibrary();
  elReplayMyItems.innerHTML = '';
  if (lib.length === 0) {
    elReplayMyItems.innerHTML = `<div class="replay-empty-msg">${t('replayNoSaved')}</div>`;
    return;
  }
  for (const entry of lib) {
    const row = document.createElement('div');
    row.className = 'replay-row';
    row.innerHTML = `
      <div class="replay-row-info">
        <div class="replay-row-name"></div>
        <div class="replay-row-meta">${t('turn', { n: entry.turns || '?' })} · ${entry.steps || 0} steps · ${entry.savedAt || ''}</div>
      </div>
      <div class="replay-row-actions">
        <button class="btn btn-primary btn-sm btn-play-rep" type="button">▶ ${t('replayBtnPlay')}</button>
        <button class="btn btn-ghost btn-sm btn-dl-rep" type="button" title="Export JSON">⬇</button>
        <button class="btn btn-danger-ghost btn-sm btn-del-rep" type="button" title="Delete">🗑</button>
      </div>
    `;
    row.querySelector('.replay-row-name').textContent = entry.name;
    row.querySelector('.btn-play-rep').addEventListener('click', () => {
      modalReplayList.classList.add('hidden');
      enterReplayMode(entry.replay);
    });
    row.querySelector('.btn-dl-rep').addEventListener('click', () => {
      downloadReplayFile(entry.replay, entry.name.replace(/[^\w\u4e00-\u9fa5\u3040-\u30ff-]+/g, '_'));
    });
    row.querySelector('.btn-del-rep').addEventListener('click', () => {
      if (!window.confirm(t('replayDeleteConfirm'))) return;
      const updated = loadReplayLibrary().filter((x) => x.id !== entry.id);
      saveReplayLibrary(updated);
      renderMyReplayItems();
    });
    elReplayMyItems.appendChild(row);
  }
}

function enterReplayMode(replayObj) {
  clearPendingTimers();
  const frames = buildReplayFrames(replayObj);
  if (frames.length === 0) {
    showToast(t('replayInvalid'));
    return;
  }
  currentReplay = replayObj;
  if (replayObj.meta && (replayObj.meta.mode === 'pvp' || replayObj.meta.mode === 'pve')) {
    gameConfig = { ...gameConfig, ...replayObj.meta };
  }
  isReplayMode = true;
  replayFrames = frames;
  replayIndex = 0;
  replayPlaying = true;
  state = replayFrames[0].state;
  selectedCell = null;
  actionMode = null;
  modalMode.classList.add('hidden');
  modalVictory.classList.add('hidden');
  renderAll();
  startReplayInterval();
}

function setReplayFrame(idx) {
  const maxIdx = replayFrames.length - 1;
  replayIndex = Math.max(0, Math.min(maxIdx, idx));
  state = replayFrames[replayIndex].state;
  renderAll();
  if (replayIndex >= maxIdx && replayPlaying) {
    stopReplayInterval();
    renderSidebar();
  }
}

function startReplayInterval() {
  clearInterval(replayTimer);
  replayPlaying = true;
  const delayMs = Math.max(120, Math.round(620 / replaySpeed));
  replayTimer = setInterval(() => {
    if (!isReplayMode) {
      stopReplayInterval();
      return;
    }
    if (replayIndex >= replayFrames.length - 1) {
      stopReplayInterval();
      renderSidebar();
      return;
    }
    setReplayFrame(replayIndex + 1);
  }, delayMs);
}

function stopReplayInterval() {
  clearInterval(replayTimer);
  replayTimer = null;
  replayPlaying = false;
}

function exitReplayMode() {
  stopReplayInterval();
  isReplayMode = false;
  replayFrames = [];
  replayIndex = 0;
  openModeModal();
}

function openModeModal() {
  clearPendingTimers();
  isReplayMode = false;
  modalMode.classList.remove('hidden');
  renderSidebar();
}

btnChoicePvp.addEventListener('click', () => {
  gameConfig.mode = 'pvp';
  renderSidebar();
});

btnChoicePve.addEventListener('click', () => {
  gameConfig.mode = 'pve';
  renderSidebar();
});

btnDiffEasy.addEventListener('click', () => {
  gameConfig.difficulty = 'easy';
  renderSidebar();
});

btnDiffTactical.addEventListener('click', () => {
  gameConfig.difficulty = 'tactical';
  renderSidebar();
});

btnSideBlue.addEventListener('click', () => {
  gameConfig.humanPlayer = 1;
  renderSidebar();
});

btnSideRed.addEventListener('click', () => {
  gameConfig.humanPlayer = 2;
  renderSidebar();
});

btnStartMatch.addEventListener('click', startNewMatch);

btnModeLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'ja' : 'zh';
  t = createTranslator(lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'ja';
  renderAll();
});

btnProdSoldier.addEventListener('click', () => {
  if (isMovingAnim || diceHoldState || isReplayMode) return;
  const prevPlayer = state.currentPlayer;
  const res = produceSoldiers(state);
  if (res.ok) {
    recordReplayAction({ type: 'produce_soldier' });
    playSoldierProduce();
    actionMode = null;
    if (state.phase === 'ROLL') selectedCell = null;
    if (state.currentPlayer !== prevPlayer) {
      setTimeout(playTurnSwitch, 200);
    }
    renderAll();
  }
});

btnProdTank.addEventListener('click', () => {
  if (isMovingAnim || diceHoldState || isReplayMode) return;
  const prevPlayer = state.currentPlayer;
  const res = produceTanks(state);
  if (res.ok) {
    recordReplayAction({ type: 'produce_tank' });
    playTankProduce();
    actionMode = null;
    if (state.phase === 'ROLL') selectedCell = null;
    if (state.currentPlayer !== prevPlayer) {
      setTimeout(playTurnSwitch, 240);
    }
    renderAll();
  }
});

// Replay UI event listeners
btnExportReplayHeader.addEventListener('click', openSaveReplayModal);
btnVictoryExportReplay.addEventListener('click', openSaveReplayModal);
btnVictoryReplay.addEventListener('click', () => enterReplayMode(currentReplay));

btnWatchReplay.addEventListener('click', openReplayListModal);
btnCloseReplayList.addEventListener('click', () => modalReplayList.classList.add('hidden'));
modalReplayList.addEventListener('click', (e) => {
  if (e.target === modalReplayList) modalReplayList.classList.add('hidden');
});

btnReplayImport.addEventListener('click', () => inputReplayFile.click());
inputReplayFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = parseReplay(String(reader.result));
      modalReplayList.classList.add('hidden');
      enterReplayMode(parsed);
    } catch {
      showToast(t('replayInvalid'));
    }
  };
  reader.readAsText(file);
  inputReplayFile.value = '';
});

btnCloseSaveReplay.addEventListener('click', () => modalSaveReplay.classList.add('hidden'));
modalSaveReplay.addEventListener('click', (e) => {
  if (e.target === modalSaveReplay) modalSaveReplay.classList.add('hidden');
});
btnConfirmSaveReplay.addEventListener('click', confirmSaveCurrentReplay);
inputSaveReplayName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmSaveCurrentReplay();
});

btnRepStart.addEventListener('click', () => {
  stopReplayInterval();
  setReplayFrame(0);
});

btnRepPrev.addEventListener('click', () => {
  stopReplayInterval();
  setReplayFrame(replayIndex - 1);
});

btnRepNext.addEventListener('click', () => {
  stopReplayInterval();
  setReplayFrame(replayIndex + 1);
});

btnRepPlay.addEventListener('click', () => {
  if (replayPlaying) {
    stopReplayInterval();
    renderSidebar();
  } else {
    if (replayIndex >= replayFrames.length - 1) setReplayFrame(0);
    startReplayInterval();
    renderSidebar();
  }
});

btnRepSpeed.addEventListener('click', () => {
  replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 4 : 1;
  if (replayPlaying) startReplayInterval();
  renderSidebar();
});

elReplaySlider.addEventListener('input', (e) => {
  stopReplayInterval();
  setReplayFrame(Number(e.target.value));
});

btnRepExit.addEventListener('click', exitReplayMode);

btnMute.addEventListener('click', () => {
  toggleMute();
  renderSidebar();
});

btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'ja' : 'zh';
  t = createTranslator(lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'ja';
  renderAll();
});

btnSave.addEventListener('click', () => {
  state.meta = { ...gameConfig };
  localStorage.setItem(SAVE_KEY, serializeState(state));
  showToast(t('saveSuccess'));
});

btnLoad.addEventListener('click', () => {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) {
    showToast(t('loadEmpty'));
    return;
  }
  try {
    clearPendingTimers();
    state = deserializeState(raw);
    if (state.meta && (state.meta.mode === 'pvp' || state.meta.mode === 'pve')) {
      gameConfig = { ...gameConfig, ...state.meta };
    }
    modalMode.classList.add('hidden');
    selectedCell = null;
    actionMode = null;
    renderAll();
    showToast(t('loadSuccess'));
  } catch {
    showToast(t('importFail'));
  }
});

btnExport.addEventListener('click', () => {
  state.meta = { ...gameConfig };
  const blob = new Blob([serializeState(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wall-tactics-turn${state.turn}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

btnImport.addEventListener('click', () => inputImportFile.click());

inputImportFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      clearPendingTimers();
      state = deserializeState(String(reader.result));
      if (state.meta && (state.meta.mode === 'pvp' || state.meta.mode === 'pve')) {
        gameConfig = { ...gameConfig, ...state.meta };
      }
      modalMode.classList.add('hidden');
      selectedCell = null;
      actionMode = null;
      renderAll();
      showToast(t('loadSuccess'));
    } catch {
      showToast(t('importFail'));
    }
  };
  reader.readAsText(file);
  inputImportFile.value = '';
});

btnRule.addEventListener('click', () => modalRules.classList.remove('hidden'));
btnCloseRules.addEventListener('click', () => modalRules.classList.add('hidden'));
modalRules.addEventListener('click', (e) => {
  if (e.target === modalRules) modalRules.classList.add('hidden');
});

btnReset.addEventListener('click', () => {
  if (window.confirm(t('confirmReset'))) {
    openModeModal();
  }
});

btnPlayAgain.addEventListener('click', () => {
  modalVictory.classList.add('hidden');
  openModeModal();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!modalRules.classList.contains('hidden')) {
      modalRules.classList.add('hidden');
    } else if (actionMode || selectedCell) {
      clearActionMode();
    }
  }
});

// ==================== BOOT ====================
initCoords();
renderAll();
