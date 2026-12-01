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
import { createTranslator } from './i18n.js';

const SAVE_KEY = 'wall_tactics_save_v1';

// ==================== UI STATE ====================
let state = createInitialState();
let lang = 'zh';
let t = createTranslator(lang);

let selectedCell = null; // { r, c }
let actionMode = null;   // null | 'move' | 'build' | 'destroy' | 'attack' | 'volley'
let isRollingAnim = false;
let toastTimer = null;

// ==================== DOM REFS ====================
const elCoordTop = document.getElementById('coord-top');
const elCoordLeft = document.getElementById('coord-left');
const elBoard = document.getElementById('board-grid');
const elHintBar = document.getElementById('action-hint-bar');

const elTitle = document.getElementById('ui-title');
const elSubtitle = document.getElementById('ui-subtitle');
const elTurnPill = document.getElementById('ui-turn-pill');
const btnLang = document.getElementById('btn-lang');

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

const elDiceBox = document.getElementById('dice-box');
const elApLabel = document.getElementById('ui-ap-label');
const elApValue = document.getElementById('ui-ap-value');
const btnRoll = document.getElementById('btn-roll');
const btnSkip = document.getElementById('btn-skip');
const btnProdSoldier = document.getElementById('btn-prod-soldier');
const btnProdTank = document.getElementById('btn-prod-tank');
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

const modalRules = document.getElementById('rules-modal');
const elRulesTitle = document.getElementById('ui-rules-title');
const elRulesContent = document.getElementById('ui-rules-content');
const btnCloseRules = document.getElementById('btn-close-rules');

const modalVictory = document.getElementById('victory-modal');
const elVictoryTitle = document.getElementById('ui-victory-title');
const elVictoryDesc = document.getElementById('ui-victory-desc');
const btnPlayAgain = document.getElementById('btn-play-again');

const elToast = document.getElementById('toast');

// ==================== SVG ICONS ====================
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
    return `<svg viewBox="0 0 48 48" width="40" height="40">
      <text x="24" y="31" text-anchor="middle" font-size="22" font-weight="800" fill="#94a3b8">?</text>
    </svg>`;
  }
  const dots = (pipsMap[val] || [])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${val === 1 || val === 6 ? '#dc2626' : '#0f172a'}" />`)
    .join('');
  return `<svg viewBox="0 0 48 48" width="42" height="42">${dots}</svg>`;
}

const SVG_SOLDIER = `<svg class="unit-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="12" cy="7" r="3.5" fill="currentColor" stroke="none"/>
  <path d="M5.5 20c.8-4.2 3-6.5 6.5-6.5s5.7 2.3 6.5 6.5" fill="currentColor" stroke="none"/>
  <path d="M17.5 11.5l3-3M19 8.5l1.5 1.5" stroke="currentColor" stroke-width="1.8"/>
</svg>`;

const SVG_TANK = `<svg class="unit-svg" viewBox="0 0 24 24" fill="currentColor">
  <rect x="3" y="13" width="18" height="6" rx="3"/>
  <rect x="6" y="8" width="10" height="5" rx="2"/>
  <rect x="14" y="9.3" width="8" height="2.4" rx="1"/>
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

// ==================== HELPERS ====================
function playerName(p) {
  return p === 1 ? t('player1') : t('player2');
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

function getSelectedUnit() {
  if (!selectedCell) return null;
  return getUnitAt(state, selectedCell.r, selectedCell.c);
}

function getActiveHighlights() {
  const map = new Map(); // key `${r},${c}` -> { mode, cost, extra }
  const unit = getSelectedUnit();
  if (!unit || state.phase !== 'ACTION' || unit.owner !== state.currentPlayer) {
    return map;
  }

  // Smart default mode (actionMode === null): highlight all BFS reachable move cells
  if (actionMode === null || actionMode === 'move') {
    for (const tgt of getMoveTargets(state, unit)) {
      map.set(`${tgt.r},${tgt.c}`, { mode: 'move', cost: tgt.cost });
    }
    if (actionMode === null) {
      // Also highlight immediate attack targets softly in smart default mode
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

function renderBoard() {
  const highlights = getActiveHighlights();

  // Map facility interior cells for subtle tint + badge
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
        const wallEl = document.createElement('div');
        wallEl.className = `wall-block p${wallOwner}`;
        cellEl.appendChild(wallEl);
      }

      if (unit) {
        const tok = document.createElement('div');
        tok.className = `unit-token p${unit.owner}`;
        const hpRatio = unit.hp / unit.maxHp;
        const hpCls = hpRatio <= 0.35 ? 'low' : hpRatio <= 0.65 ? 'mid' : '';
        tok.innerHTML = `
          <span class="unit-hp-num">${unit.hp}</span>
          ${unit.type === 'soldier' ? SVG_SOLDIER : SVG_TANK}
          <div class="unit-hp-bar">
            <div class="unit-hp-fill ${hpCls}" style="width:${Math.max(0, hpRatio * 100)}%"></div>
          </div>
        `;
        cellEl.appendChild(tok);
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
    selectedUnit && state.phase === 'ACTION' && selectedUnit.owner === state.currentPlayer;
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
  elSubtitle.textContent = t('appSubtitle');
  elTurnPill.textContent = t('turn', { n: state.turn });
  btnLang.textContent = t('langSwitch');

  // Player cards
  const s1 = getPlayerSummary(state, 1);
  const s2 = getPlayerSummary(state, 2);

  p1Name.textContent = t('player1');
  p2Name.textContent = t('player2');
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

  // Dice & AP
  elApLabel.textContent = `${playerName(state.currentPlayer)} · ${t('ap')}`;
  elApValue.textContent = state.phase === 'ROLL' ? '-' : String(state.ap);
  if (!isRollingAnim) {
    elDiceBox.innerHTML = getDiceSvg(state.phase === 'ROLL' ? null : state.lastRoll);
  }

  btnRoll.className = `btn btn-primary p${state.currentPlayer}-turn`;
  if (state.phase === 'ROLL') {
    btnRoll.classList.remove('hidden');
    btnRoll.disabled = isRollingAnim;
    btnRoll.textContent = isRollingAnim ? t('rolling') : t('rollDice');
    btnSkip.classList.add('hidden');
  } else if (state.phase === 'NO_ACTION') {
    btnRoll.classList.add('hidden');
    btnSkip.classList.remove('hidden');
    btnSkip.textContent = t('skipTurn');
  } else {
    btnRoll.classList.remove('hidden');
    btnRoll.disabled = true;
    btnRoll.textContent = t('rollDice');
    btnSkip.classList.add('hidden');
  }

  // Production buttons
  const curSummary = state.currentPlayer === 1 ? s1 : s2;
  elProdSoldierLabel.textContent = t('produceSoldier');
  elProdTankLabel.textContent = t('produceTank');
  elProdSoldierBadge.textContent = String(curSummary.barracksReady);
  elProdTankBadge.textContent = String(curSummary.factoriesReady);
  btnProdSoldier.disabled = !canProduceSoldiers(state);
  btnProdTank.disabled = !canProduceTanks(state);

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

  // Rules modal text
  elRulesTitle.textContent = t('rulesTitle');
  btnCloseRules.textContent = t('rulesClose');
  elRulesContent.innerHTML = t('rulesHtml');

  // Victory modal
  if (state.phase === 'GAME_OVER' && state.winner) {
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

    // Show action buttons if unit belongs to current player in ACTION phase
    if (state.phase === 'ACTION' && unit.owner === state.currentPlayer) {
      const moveList = getMoveTargets(state, unit);
      const volleyList = getVolleyableTargets(unit);

      addActionButton('move', `${t('actionMove')} (${stats.moveCost} AP)`, moveList.length === 0);
      if (unit.type === 'soldier') {
        // Keep Build/Destroy enabled even if not adjacent yet, since walkAndAct can walk there!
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

function onCellClick(r, c) {
  if (state.phase === 'GAME_OVER') return;

  const selectedUnit = getSelectedUnit();
  const isOwnActiveUnit =
    selectedUnit && state.phase === 'ACTION' && selectedUnit.owner === state.currentPlayer;

  const clickedUnit = getUnitAt(state, r, c);
  const clickedBase = getBaseAt(state, r, c);
  const clickedWall = state.walls[r][c];

  // If no active friendly unit is currently selected, just select the clicked cell
  if (!isOwnActiveUnit) {
    actionMode = null;
    selectedCell = { r, c };
    renderAll();
    return;
  }

  const unitId = selectedUnit.id;
  const isSelfClick = r === selectedUnit.r && c === selectedUnit.c;
  const isOtherFriendlyUnit = clickedUnit && clickedUnit.owner === state.currentPlayer && !isSelfClick;

  // Clicking another friendly unit switches selection to it
  if (isOtherFriendlyUnit) {
    selectedCell = { r, c };
    if (clickedUnit.type !== 'soldier' && (actionMode === 'build' || actionMode === 'destroy')) {
      actionMode = null;
    }
    renderAll();
    return;
  }

  // Clicking self: in default mode (soldier) enters Build Wall mode; in locked mode exits locked mode
  if (isSelfClick) {
    if (actionMode !== null) {
      actionMode = null;
    } else if (selectedUnit.type === 'soldier') {
      actionMode = 'build';
    }
    renderAll();
    return;
  }

  // ===== CASE A: Sticky explicit mode is active =====
  if (actionMode !== null) {
    let res = { ok: false };
    let errKey = 'errImpossibleMove';

    if (actionMode === 'move') {
      res = moveUnit(state, unitId, r, c);
      errKey = 'errImpossibleMove';
    } else if (actionMode === 'build') {
      res = walkAndAct(state, unitId, 'build', r, c, false);
      errKey = 'errImpossibleBuild';
    } else if (actionMode === 'destroy') {
      res = walkAndAct(state, unitId, 'destroy', r, c, false);
      errKey = 'errImpossibleDestroy';
    } else if (actionMode === 'attack') {
      res = walkAndAct(state, unitId, 'attack', r, c, false);
      errKey = 'errImpossibleAttack';
    } else if (actionMode === 'volley') {
      const attackers = getVolleyAttackers(state, selectedUnit.type, r, c, selectedUnit.owner);
      if (attackers.length >= 2) {
        res = attackTarget(state, unitId, r, c, true);
      }
      errKey = 'errImpossibleVolley';
    }

    if (!res.ok) {
      showToast(t(errKey));
      return;
    }

    // Keep sticky mode active for consecutive clicks!
    syncSelectionAfterAction(unitId, true);
    renderAll();
    return;
  }

  // ===== CASE B: Smart Default Mode (actionMode === null) =====
  // 1. Click enemy unit OR empty enemy HQ -> Attack (auto walk into range if possible)
  const isEnemyUnit = clickedUnit && clickedUnit.owner !== state.currentPlayer;
  const isEnemyHq = !clickedUnit && clickedBase && clickedBase.type === 'hq' && clickedBase.owner !== state.currentPlayer;
  if (isEnemyUnit || isEnemyHq) {
    const res = walkAndAct(state, unitId, 'attack', r, c, false);
    if (!res.ok) {
      showToast(t('errImpossibleAttack'));
      return;
    }
    syncSelectionAfterAction(unitId, false);
    renderAll();
    return;
  }

  // 2. Click any wall (enemy wall or own wall to open door) -> Destroy wall (auto walk if possible)
  if (clickedWall !== 0) {
    const res = walkAndAct(state, unitId, 'destroy', r, c, false);
    if (!res.ok) {
      showToast(t('errImpossibleDestroy'));
      return;
    }
    syncSelectionAfterAction(unitId, false);
    renderAll();
    return;
  }

  // 3. Click empty cell -> Multi-step BFS move
  const res = moveUnit(state, unitId, r, c);
  if (!res.ok) {
    showToast(t('errImpossibleMove'));
    return;
  }
  syncSelectionAfterAction(unitId, false);
  renderAll();
}

function handleRollDice() {
  if (state.phase !== 'ROLL' || isRollingAnim) return;
  isRollingAnim = true;
  actionMode = null;
  elDiceBox.classList.add('rolling');
  renderSidebar();

  let ticks = 0;
  const interval = setInterval(() => {
    const fake = Math.floor(Math.random() * 6) + 1;
    elDiceBox.innerHTML = getDiceSvg(fake);
    ticks++;
    if (ticks >= 8) {
      clearInterval(interval);
      isRollingAnim = false;
      elDiceBox.classList.remove('rolling');
      const res = rollDice(state);
      elDiceBox.innerHTML = getDiceSvg(res.roll);
      if (res.skipped) {
        showToast(t('noActionBanner', { roll: res.roll }));
      }
      renderAll();
    }
  }, 55);
}

btnRoll.addEventListener('click', handleRollDice);

btnSkip.addEventListener('click', () => {
  confirmSkipTurn(state);
  selectedCell = null;
  actionMode = null;
  renderAll();
});

btnProdSoldier.addEventListener('click', () => {
  const res = produceSoldiers(state);
  if (res.ok) {
    actionMode = null;
    if (state.phase === 'ROLL') selectedCell = null;
    renderAll();
  }
});

btnProdTank.addEventListener('click', () => {
  const res = produceTanks(state);
  if (res.ok) {
    actionMode = null;
    if (state.phase === 'ROLL') selectedCell = null;
    renderAll();
  }
});

btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'ja' : 'zh';
  t = createTranslator(lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'ja';
  renderAll();
});

btnSave.addEventListener('click', () => {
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
    state = deserializeState(raw);
    selectedCell = null;
    actionMode = null;
    renderAll();
    showToast(t('loadSuccess'));
  } catch {
    showToast(t('importFail'));
  }
});

btnExport.addEventListener('click', () => {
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
      state = deserializeState(String(reader.result));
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
    state = createInitialState();
    selectedCell = null;
    actionMode = null;
    renderAll();
  }
});

btnPlayAgain.addEventListener('click', () => {
  state = createInitialState();
  selectedCell = null;
  actionMode = null;
  renderAll();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!modalRules.classList.contains('hidden')) {
      modalRules.classList.add('hidden');
    } else if (actionMode) {
      clearActionMode();
    }
  }
});

// ==================== BOOT ====================
initCoords();
renderAll();

