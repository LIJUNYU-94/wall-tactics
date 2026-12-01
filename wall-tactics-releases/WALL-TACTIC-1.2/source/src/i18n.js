// Bilingual dictionary (Simplified Chinese / Japanese) for Wall Tactics

export const TRANSLATIONS = {
  zh: {
    appTitle: 'WALL TACTICS',
    appSubtitle: '围墙战棋 · 本地双人热座版',
    appSubtitlePveEasy: '围墙战棋 · 人机对战（简单 AI）',
    appSubtitlePveTactical: '围墙战棋 · 人机对战（战术 AI）',
    langSwitch: '日本語',
    player1: '蓝方 (P1)',
    player2: '红方 (P2)',
    aiTagEasy: 'AI·简单',
    aiTagTactical: 'AI·战术',
    aiThinking: 'AI 思考中...',
    modeTitle: '选择对战模式',
    modePvp: '本地双人热座',
    modePvpDesc: '两人同屏轮流掷骰对战',
    modePve: '人机对战 (vs AI)',
    modePveDesc: '单人挑战电脑战术 AI',
    modeDifficulty: 'AI 难度',
    diffEasy: '简单 AI',
    diffEasyDesc: '随机速攻或扩张路线',
    diffTactical: '战术 AI',
    diffTacticalDesc: '洞察动向 · 抢据点 · 老本营改战车厂',
    modeSide: '你的阵营',
    sideBlue: '蓝方（先手）',
    sideRed: '红方（后手）',
    btnStartMatch: '开始对战',
    btnWatchReplay: '🎬 观看录像',
    btnReplayMatch: '▶ 回放本局',
    btnExportReplay: '储存录像',
    replayModeSub: '录像回放模式',
    replayExit: '退出回放',
    replayExported: '已储存到录像列表！',
    replayInvalid: '录像文件格式无效。',
    replayEmpty: '当前对局还没有操作记录。',
    replayListTitle: '录像列表',
    replayMySection: '我的储存录像',
    replayTestSection: 'AI 实测录像',
    replayNoSaved: '暂无已储存的录像，对局中或结束后点击「储存录像」即可保存。',
    replayBtnPlay: '播放',
    replayBtnImport: '导入外部录像',
    replaySaveTitle: '储存录像',
    replaySaveLabel: '录像名称（可自定义或使用默认名称）',
    replaySaveConfirm: '确认储存',
    replayDeleteConfirm: '确定删除这条录像吗？',
    btnMode: '模式',
    turn: '第 {n} 回合',
    currentTurn: '当前回合',
    ap: '行动点',
    dicePrompt: '点击骰子掷出本回合行动点',
    turnBanner: '{player} 回合',
    rollDice: '掷骰子',
    rolling: '掷骰中...',
    rollResult: '掷出 {roll} 点！',
    skipTurn: '无可执行行动 · 结束回合',
    noActionBanner: '掷出 {roll} 点，无可执行行动，即将切换回合...',
    victoryTitle: '{player} 获胜！',
    victoryDesc: '成功摧毁了敌方大本营！',
    victoryDescEliminated: '敌方已无单位且无可用生产设施！',
    playAgain: '再来一局',

    // Stats & panels
    hqHp: '大本营 HP',
    soldiers: '士兵',
    tanks: '坦克',
    walls: '围墙',
    facilities: '生产设施',
    barracks: '兵营',
    tankFactory: '战车厂',
    ready: '就绪',
    occupied: '占用中',
    produceSoldier: '生产士兵 (4 AP)',
    produceTank: '生产坦克 (6 AP)',
    produceCount: '将同时生产 {n} 个',

    // Selection info
    selectionTitle: '选中详情',
    emptySelection: '点击棋盘上的单位、据点或格子查看详情与操作。',
    coord: '坐标 ({x}, {y})',
    cellEmpty: '空地',
    cellWall: '{owner} 围墙',
    cellHq: '{owner} 大本营',
    cellNeutral: '中立据点',
    unitSoldier: '{owner} 士兵',
    unitTank: '{owner} 坦克',
    hpLabel: '生命值',
    atkLabel: '攻击力',
    rangeLabel: '射程',
    rangeSoldier: '上下左右 1 格',
    rangeTank: '直线 2 格（不可隔墙）',
    facilityStatusBarracks: '已围成 {owner} 兵营',
    facilityStatusFactory: '已围成 {owner} 战车厂',
    facilityStatusNone: '未封闭（需用墙围住）',

    // Action menu
    actionMove: '移动',
    actionBuildWall: '建墙',
    actionDestroyWall: '拆墙',
    actionAttack: '攻击',
    actionVolley: '一齐攻击',
    actionCancel: '取消',
    costAp: '{cost} AP',
    volleyInfo: '{count} 单位合击 · 伤害 {dmg}',
    hintSelectTarget: '已锁定【{mode}】模式，可连续点击执行（右键或 ESC 退出）',
    hintSmartDefault: '智能操作：点空地=移动 · 点自己=建墙 · 点敌军=攻击 · 点墙=拆墙',
    errImpossibleMove: '无法移动到该格（超出行动点或路径受阻）',
    errImpossibleBuild: '无法在此建墙（行动点不足、路径受阻或墙数不满足）',
    errImpossibleDestroy: '无法拆除该墙（行动点不足、路径受阻或墙数不占优）',
    errImpossibleAttack: '无法攻击该目标（行动点不足或无法到达射程内）',
    errImpossibleVolley: '无法对该目标发动一齐攻击（需至少 2 名同兵种在射程内）',

    // Bottom menu
    btnSave: '存档',
    btnLoad: '读档',
    btnRule: '规则',
    btnReset: '重开',
    saveSuccess: '已保存到本地存档！',
    loadSuccess: '已读取本地存档！',
    loadEmpty: '暂无本地存档。',
    confirmReset: '确定要重新开始一局吗？当前进度将丢失。',
    exportJson: '导出存档',
    importJson: '导入存档',
    importFail: '存档文件格式无效。',

    // Battle log
    logTitle: '战况记录',
    logGameStart: '对战开始！双方初始大本营自带封闭兵营，先掷出 4 点即可造兵。',
    logRoll: '{player} 掷出了 {roll} 点。',
    logSkip: '{player} 掷出 {roll} 点，无合法行动，自动跳过回合。',
    logAutoEnd: '{player} 剩余 {ap} 点但无合法行动，回合结束。',
    logProduceSoldier: '{player} 消耗 4 AP，在 {count} 座兵营同时生产了士兵！',
    logProduceTank: '{player} 消耗 6 AP，在 {count} 座战车厂同时生产了坦克！',
    logMove: '{player} 的{unit}移动到 ({x},{y})（-{cost} AP）。',
    logBuildWall: '{player} 在 ({x},{y}) 建造了围墙（-{cost} AP）。',
    logDestroyWall: '{player} 拆除了 ({x},{y}) 的围墙（-{cost} AP）。',
    logAttackUnit: '{player} 攻击了 ({x},{y}) 的敌方{target}，造成 {dmg} 点伤害（-{cost} AP）。',
    logVolleyUnit: '{player} 发动 {count} 单位一齐攻击！对 ({x},{y}) 造成 {dmg} 点伤害（-{cost} AP）。',
    logUnitDestroyed: '({x},{y}) 的{target}被消灭了！',
    logAttackHq: '{player} 攻击了敌方大本营，造成 {dmg} 点伤害（剩余 HP {hp}，-{cost} AP）。',
    logVolleyHq: '{player} 发动 {count} 单位一齐攻击敌方大本营！造成 {dmg} 点伤害（剩余 HP {hp}，-{cost} AP）。',
    logTankBreakWall: '{player} 的坦克一炮轰碎了 ({x},{y}) 的围墙（-3 AP）。',
    logVictory: '{player} 摧毁了敌方大本营，获得胜利！',
    logVictoryEliminated: '{loser} 已无任何单位且无可用兵营/战车厂，{player} 获胜！',

    // Rules modal
    rulesTitle: '游戏规则 · Wall Tactics',
    rulesClose: '关闭',
    rulesHtml: `
      <h3>1. 胜负与开局</h3>
      <ul>
        <li>11×11 棋盘，2 人回合制对战，目标是将对方<strong>大本营（5 HP）</strong>打至 0 血；若某方既无单位又无可用生产设施则直接判负。</li>
        <li>双方大本营位于 <code>(3,3)</code> 与 <code>(9,9)</code>，开局自带一圈 8 格己方围墙（初始兵营），无初始士兵。</li>
        <li>中立据点位于 <code>(6,6)</code>、<code>(3,9)</code>、<code>(9,3)</code>，本身无血量，谁用墙围成设施即可使用。</li>
      </ul>
      <h3>2. 行动点（AP）</h3>
      <ul>
        <li>每回合掷 1~6 骰子获得行动点，<strong>不结转</strong>至下回合。</li>
        <li>只要还有合法行动就必须尽量用完；若无任何合法行动则自动结束回合。</li>
        <li>行动点足够时，同一单位单回合内可多次移动或攻击。</li>
      </ul>
      <h3>3. 围墙建筑与生产（仅限大本营与中立据点）</h3>
      <ul>
        <li><strong>兵营</strong>：用 8 个己方墙围住据点（3×3 外圈，中间空 1 格），消耗 <strong>4 AP</strong> 生产士兵。</li>
        <li><strong>战车厂</strong>：用 10 个己方墙围住据点及相邻 1 格（中间空 2 格且均为空），既可花 <strong>6 AP</strong> 生产坦克，也可花 <strong>4 AP</strong> 生产士兵（产出在据点格）。</li>
        <li><strong>开门出兵</strong>：造出的单位被墙围住，必须拆墙开门走出，再补齐围墙才能再次生产。</li>
        <li><strong>批量生产</strong>：拥有多个空闲封闭兵营（或战车厂）时，花<strong>一次</strong>点数即可同时在所有对应设施各产 1 个。</li>
      </ul>
      <h3>4. 建墙与拆墙（仅士兵，目标在上下左右 4 格）</h3>
      <ul>
        <li><strong>建墙</strong>：以<strong>目标格</strong>为中心算周围 8 格，需满足 <code>己方墙 ≥ 敌方墙</code>（据点格上不可建墙）。</li>
        <li><strong>拆墙</strong>：以<strong>士兵自身</strong>为中心算周围 8 格，需满足 <code>己方墙 &gt; 敌方墙</code>（拆自家墙开门同此规则）。</li>
        <li><strong>协同减免</strong>：基础 3 AP；目标格上下左右 4 格内有 2 名己方士兵减为 2 AP，3 名及以上减为 1 AP。</li>
      </ul>
      <h3>5. 单位与一齐攻击</h3>
      <ul>
        <li><strong>士兵</strong>：5 HP / 1 攻 / 上下左右 1 格射程 / 移动 1 AP / 攻击 1 AP。</li>
        <li><strong>坦克</strong>：10 HP / 5 攻 / 上下左右直线 2 格射程（不可隔墙或单位）/ 移动 2 AP / 攻击 3 AP（可一炮炸毁任意墙）。</li>
        <li><strong>大本营保护</strong>：大本营上站有士兵或坦克时，大本营不会扣血，受到的攻击由上面的单位优先承受（清空后才可攻击大本营）。</li>
        <li><strong>一齐攻击</strong>：多名同兵种单位（全士兵或全坦克）集火同一目标，只需支付<strong>一次</strong>攻击 AP，各自造成一次伤害。</li>
      </ul>
    `,
  },

  ja: {
    appTitle: 'WALL TACTICS',
    appSubtitle: 'ウォールタクティクス · ローカル2人対戦',
    appSubtitlePveEasy: 'ウォールタクティクス · AI対戦（イージー）',
    appSubtitlePveTactical: 'ウォールタクティクス · AI対戦（戦術AI）',
    langSwitch: '中文',
    player1: 'ブルー (P1)',
    player2: 'レッド (P2)',
    aiTagEasy: 'AI·初級',
    aiTagTactical: 'AI·戦術',
    aiThinking: 'AI 思考中...',
    modeTitle: 'ゲームモード選択',
    modePvp: 'ローカル2人対戦',
    modePvpDesc: '1台の画面で交互にプレイ',
    modePve: 'AI対戦 (vs CPU)',
    modePveDesc: 'コンピューターAIと1人対戦',
    modeDifficulty: 'AI 難易度',
    diffEasy: '初級 AI',
    diffEasyDesc: '速攻または拡張をランダム選択',
    diffTactical: '戦術 AI',
    diffTacticalDesc: '動向予測・拠点争奪・本拠地戦車工場化',
    modeSide: 'プレイヤー陣営',
    sideBlue: 'ブルー（先攻）',
    sideRed: 'レッド（後攻）',
    btnStartMatch: 'ゲーム開始',
    btnWatchReplay: '🎬 リプレイを見る',
    btnReplayMatch: '▶ この対戦をリプレイ',
    btnExportReplay: 'リプレイ保存',
    replayModeSub: 'リプレイ再生モード',
    replayExit: '再生終了',
    replayExported: 'リプレイ一覧に保存しました！',
    replayInvalid: 'リプレイファイルの形式が正しくありません。',
    replayEmpty: 'まだ記録された操作がありません。',
    replayListTitle: 'リプレイ一覧',
    replayMySection: '保存済みリプレイ',
    replayTestSection: 'AI テスト対戦リプレイ',
    replayNoSaved: '保存済みのリプレイはありません。対戦中または終了後に保存できます。',
    replayBtnPlay: '再生',
    replayBtnImport: '外部ファイルを読み込む',
    replaySaveTitle: 'リプレイを保存',
    replaySaveLabel: 'リプレイ名（変更可・デフォルト名あり）',
    replaySaveConfirm: '保存する',
    replayDeleteConfirm: 'このリプレイを削除しますか？',
    btnMode: 'モード',
    turn: 'ターン {n}',
    currentTurn: '現在の手番',
    ap: '行動力',
    dicePrompt: 'ダイスをクリックして行動力を決定',
    turnBanner: '{player} のターン',
    rollDice: 'ダイスを振る',
    rolling: '回転中...',
    rollResult: '出目 {roll}！',
    skipTurn: '行動不可 · ターン終了',
    noActionBanner: '出目 {roll}：行動不可のため相手ターンへ...',
    victoryTitle: '{player} の勝利！',
    victoryDesc: '敵の本拠地を破壊しました！',
    victoryDescEliminated: '敵のユニットと稼働可能な生産施設がすべて失われました！',
    playAgain: 'もう一度遊ぶ',

    // Stats & panels
    hqHp: '本拠地 HP',
    soldiers: '兵士',
    tanks: '戦車',
    walls: '壁',
    facilities: '生産施設',
    barracks: '兵営',
    tankFactory: '戦車工場',
    ready: '稼働可',
    occupied: '使用中',
    produceSoldier: '兵士を生産 (4 AP)',
    produceTank: '戦車を生産 (6 AP)',
    produceCount: '同時に {n} 体生産',

    // Selection info
    selectionTitle: '選択中の情報',
    emptySelection: 'マップ上のユニット・拠点・マスをクリックして詳細と操作を表示します。',
    coord: '座標 ({x}, {y})',
    cellEmpty: '空きマス',
    cellWall: '{owner} の壁',
    cellHq: '{owner} の本拠地',
    cellNeutral: '中立拠点',
    unitSoldier: '{owner} の兵士',
    unitTank: '{owner} の戦車',
    hpLabel: 'HP',
    atkLabel: '攻撃力',
    rangeLabel: '射程',
    rangeSoldier: '上下左右 1 マス',
    rangeTank: '直線 2 マス（壁・ユニット越し不可）',
    facilityStatusBarracks: '{owner} の兵営として稼働中',
    facilityStatusFactory: '{owner} の戦車工場として稼働中',
    facilityStatusNone: '未完成（壁で囲むと稼働）',

    // Action menu
    actionMove: '移動',
    actionBuildWall: '壁を建てる',
    actionDestroyWall: '壁を壊す',
    actionAttack: '攻撃',
    actionVolley: '一斉攻撃',
    actionCancel: 'キャンセル',
    costAp: '{cost} AP',
    volleyInfo: '{count} 体で一斉攻撃 · 威力 {dmg}',
    hintSelectTarget: '【{mode}】モード中：連続クリックで実行可（右クリック / ESCで解除）',
    hintSmartDefault: 'スマート操作：空きマス=移動・自分=建設・敵=攻撃・壁=破壊',
    errImpossibleMove: 'そこへ移動できません（行動力不足または経路が塞がっています）',
    errImpossibleBuild: 'そこに壁を建てられません（行動力不足または壁数条件を満たしません）',
    errImpossibleDestroy: 'その壁を破壊できません（行動力不足または壁数優位を満たしません）',
    errImpossibleAttack: 'その対象を攻撃できません（行動力不足または射程外）',
    errImpossibleVolley: '一斉攻撃できません（同兵種2体以上が射程内に必要）',

    // Bottom menu
    btnSave: 'セーブ',
    btnLoad: 'ロード',
    btnRule: 'ルール',
    btnReset: 'リセット',
    saveSuccess: 'ローカルにセーブしました！',
    loadSuccess: 'セーブデータをロードしました！',
    loadEmpty: 'セーブデータがありません。',
    confirmReset: '最初からやり直しますか？現在の進行は失われます。',
    exportJson: '書き出し',
    importJson: '読み込み',
    importFail: 'セーブファイルの形式が正しくありません。',

    // Battle log
    logTitle: 'バトルログ',
    logGameStart: '対戦開始！初期本拠地は壁で囲まれた兵営状態です。まず4以上で兵士を生産しましょう。',
    logRoll: '{player} のダイス結果：{roll}。',
    logSkip: '{player} は出目 {roll} で行動不可のためターンをスキップしました。',
    logAutoEnd: '{player} は残り {ap} APで行動不可のためターン終了。',
    logProduceSoldier: '{player} が 4 AP消費し、{count} 箇所の兵営から兵士を同時生産！',
    logProduceTank: '{player} が 6 AP消費し、{count} 箇所の戦車工場から戦車を同時生産！',
    logMove: '{player} の{unit}が ({x},{y}) へ移動（-{cost} AP）。',
    logBuildWall: '{player} が ({x},{y}) に壁を建設（-{cost} AP）。',
    logDestroyWall: '{player} が ({x},{y}) の壁を破壊（-{cost} AP）。',
    logAttackUnit: '{player} が ({x},{y}) の敵{target}を攻撃、{dmg} ダメージ（-{cost} AP）。',
    logVolleyUnit: '{player} が {count} 体で一斉攻撃！({x},{y}) に {dmg} ダメージ（-{cost} AP）。',
    logUnitDestroyed: '({x},{y}) の{target}が撃破されました！',
    logAttackHq: '{player} が敵本拠地を攻撃、{dmg} ダメージ（残り HP {hp}、-{cost} AP）。',
    logVolleyHq: '{player} が {count} 体で敵本拠地へ一斉攻撃！{dmg} ダメージ（残り HP {hp}、-{cost} AP）。',
    logTankBreakWall: '{player} の戦車が ({x},{y}) の壁を一撃で破壊（-3 AP）。',
    logVictory: '{player} が敵本拠地を破壊し、勝利しました！',
    logVictoryEliminated: '{loser} はユニットも稼働可能な施設もないため、{player} の勝利！',

    // Rules modal
    rulesTitle: 'ゲームルール · Wall Tactics',
    rulesClose: '閉じる',
    rulesHtml: `
      <h3>1. 勝利条件と初期配置</h3>
      <ul>
        <li>11×11マスの2人ターン制対戦。敵の<strong>本拠地（HP 5）</strong>を0にするか、敵のユニットと稼働可能な生産施設をすべて失わせれば勝利。</li>
        <li>本拠地は <code>(3,3)</code> と <code>(9,9)</code>。開始時は8枚の自軍の壁で囲まれた兵営状態で、初期ユニットはありません。</li>
        <li>中立拠点は <code>(6,6)</code>、<code>(3,9)</code>、<code>(9,3)</code>。HPはなく、壁で囲んだプレイヤーが施設として利用できます。</li>
      </ul>
      <h3>2. 行動力（AP）</h3>
      <ul>
        <li>毎ターン1〜6のダイスを振って行動力を決定。<strong>次ターンへの持ち越し不可</strong>。</li>
        <li>行動可能なユニットがある限り使い切る必要があります。行動不可の場合は自動スキップ。</li>
        <li>行動力が許す限り、同一ユニットが1ターンに複数回移動・攻撃できます。</li>
      </ul>
      <h3>3. 壁による施設建設と生産（本拠地・中立拠点のみ）</h3>
      <ul>
        <li><strong>兵営</strong>：拠点を8枚の自軍の壁で囲む（3×3外周・中央1マス空き）→ <strong>4 AP</strong>で兵士を生産。</li>
        <li><strong>戦車工場</strong>：拠点と隣接1マスを10枚の自軍の壁で囲む（内部2マスとも空き）→ <strong>6 AP</strong>で戦車、または<strong>4 AP</strong>で兵士を生産できます（拠点マスに出現）。</li>
        <li><strong>壁を開けて出撃</strong>：生産されたユニットは壁を壊して外に出し、再び壁を閉じてから次の生産を行います。</li>
        <li><strong>同時生産</strong>：稼働可能な兵営（または戦車工場）が複数ある場合、<strong>1回分のAP</strong>で全て同時に生産されます。</li>
      </ul>
      <h3>4. 壁の建設・破壊（兵士のみ・上下左右1マス）</h3>
      <ul>
        <li><strong>建設</strong>：<strong>対象マス</strong>の周囲8マスで <code>自軍の壁 ≥ 敵軍の壁</code> の時のみ建設可（拠点マス上は不可）。</li>
        <li><strong>破壊</strong>：<strong>兵士自身</strong>の周囲8マスで <code>自軍の壁 &gt; 敵軍の壁</code> の時のみ破壊可（自軍の壁を開ける際も同条件）。</li>
        <li><strong>軽減</strong>：基本3 AP。対象マスの上下左右4マスに自軍兵士が2体なら2 AP、3体以上なら1 AP。</li>
      </ul>
      <h3>5. ユニットと一斉攻撃</h3>
      <ul>
        <li><strong>兵士</strong>：HP 5 / 攻撃 1 / 射程 上下左右1 / 移動 1 AP / 攻撃 1 AP。</li>
        <li><strong>戦車</strong>：HP 10 / 攻撃 5 / 射程 直線2（壁・ユニット越し不可）/ 移動 2 AP / 攻撃 3 AP（壁を一撃破壊）。</li>
        <li><strong>本拠地の防衛</strong>：本拠地の上に兵士や戦車がいる場合、本拠地はダメージを受けず、上のユニットが優先してダメージを受けます。</li>
        <li><strong>一斉攻撃</strong>：同じ兵種（兵士同士または戦車同士）で同一対象を集火する場合、<strong>1回分のAP</strong>で全員が攻撃できます。</li>
      </ul>
    `,
  },
};

export function createTranslator(lang = 'zh') {
  return function t(key, params = {}) {
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.zh;
    let str = dict[key] ?? TRANSLATIONS.zh[key] ?? key;
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
    return str;
  };
}

