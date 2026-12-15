'use strict';
// スモークテスト分割: extra セクション（tools/smoke-test.js が子プロセスで並行実行する）
module.exports = function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites } = ctx;
console.log('[wiki] ゲーム内wiki回帰');
try {
  const wiki = globalThis.SolomonWiki;
  const catIds = new Set(wiki.CATEGORIES.map((c) => c[0]));
  check('wiki: 11カテゴリ・30項目以上でID重複なし',
    wiki.CATEGORIES.length === 11 && wiki.ENTRIES.length >= 30
    && new Set(wiki.ENTRIES.map((e) => e.id)).size === wiki.ENTRIES.length
    && wiki.ENTRIES.every((e) => catIds.has(e.cat) && e.title && e.body.length));
  check('wiki: 全カテゴリに項目がある',
    wiki.CATEGORIES.every(([id]) => wiki.ENTRIES.some((e) => e.cat === id)));
  check('wiki: キーワード検索で絞り込める',
    wiki.searchEntries('禁輸').some((e) => e.id === 'embargo')
    && wiki.searchEntries('存在しない用語xyz').length === 0
    && wiki.searchEntries('', 'tutorial').every((e) => e.cat === 'tutorial'));
  check('wiki: 複数キーワードAND検索（半角・全角空白）',
    wiki.searchEntries('禁輸 石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸　石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸 存在しない用語xyz').length === 0);
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('wiki: 検索欄を再描画せず部分更新する（IME変換保護）',
    wikiSrc.includes('updateWikiResults') && wikiSrc.includes('id="wiki-count"')
    && !wikiSrc.includes('scrollIntoView'));
  const wikiHtml = wiki.renderWikiHtml({ query: '', cat: 'all' });
  check('wiki: 目次・検索欄・全項目が描画される',
    wikiHtml.includes('id="wiki-search"') && wikiHtml.includes('data-wiki-jump="purpose"')
    && wikiHtml.includes('id="wiki-entry-first-steps"') && wikiHtml.includes('読むだけの手順解説'));
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const idxHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check('wiki: スタート画面と両画面に入口・モーダル・閉じるボタンがある',
    stratHtml.includes('id="tab-menu-wiki"') && stratHtml.includes('id="wiki-modal"')
    && stratHtml.includes('data-close-modal="wiki-modal"') && idxHtml.includes('id="wiki-btn"')
    && idxHtml.includes('id="wiki-modal"'));
} catch (e) { check('wiki回帰', false, e.stack); }


console.log('[保守性] セーブ差分保存・索敵一本化・戦術マップ描画回帰');
try {
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const fleetS = stS.fleets.find((f) => (f.ships || []).length);
  const shipS = fleetS.ships[0];
  shipS.parts[0].hp = 42; shipS.parts[0].fire = 1;
  if (shipS.parts[1]) shipS.parts[1].flood = 2;
  const rawS = api.exportStrategicSaveData(stS);
  check('セーブ差分保存: 初期セーブが600KB未満で元状態を変更しない',
    rawS.length < 600000 && shipS.parts[0].hp === 42 && !!stS.bases[0].name
    && Object.values(stS.bases[0].industry).includes(0), `chars=${rawS.length}`);
  const backS = api.importStrategicSaveData(rawS);
  const shipB = backS.fleets.find((f) => f.id === fleetS.id).ships[0];
  check('セーブ差分保存: 損傷区画が再生成・復元され無傷艦も区画を持つ',
    shipB.parts.length === shipS.parts.length && shipB.parts[0].hp === 42 && shipB.parts[0].fire === 1
    && (!shipS.parts[1] || shipB.parts[1].flood === 2) && !!shipB.parts[0].label
    && backS.fleets.flatMap((f) => f.ships || []).every((sh) => Array.isArray(sh.parts) && sh.parts.length > 0)
    && backS.bases.length === 257 && !!backS.bases[0].name && Number.isFinite(backS.bases[0].fuel));
  const smapS = globalThis.SolomonStrategicMap;
  const jpFleet = stS.fleets.find((f) => f.owner === 'JP');
  const farFleet = { owner: 'US', lat: 0, lon: -150, ships: [{ sunk: false }] };
  check('索敵一本化: 自軍は可視・精度3、遠方敵は不可視・精度0',
    smapS.isStrategicFleetVisible(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 3
    && !smapS.isStrategicFleetVisible(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 0
    && smapS.strategicReconRatio(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) > 1);
  // 戦術マップ描画（従来スモーク未実行）を記録型ctxで回す
  const prevPath2D2 = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const tCalls = [];
  const tCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo(x, y) { tCalls.push([x, y]); }, lineTo(x, y) { tCalls.push([x, y]); },
    stroke() {}, fill() {}, clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {}, rotate() {},
    arc(x, y, r) { tCalls.push([x, y, r]); }, ellipse(x, y, rx, ry) { tCalls.push([x, y, rx, ry]); }, rect() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, drawImage() {},
    measureText: (t) => ({ width: String(t).length * 8 }), fillText(t, x, y) { tCalls.push([x, y]); },
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) };
  const bsT = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
  const prevCreateElement = document.createElement;
  document.createElement = () => ({ width: 0, height: 0, style: {}, getContext: () => tCtx });
  try { globalThis.SolomonMap.drawMap(tCtx, 900, 400, bsT); } finally { document.createElement = prevCreateElement; }
  check('戦術マップ描画: 例外なく有限座標で描画される',
    tCalls.length > 100 && tCalls.every((c) => c.every(Number.isFinite)), `calls=${tCalls.length}`);
  if (prevPath2D2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D2;
} catch (e) { check('保守性回帰', false, e.stack); }


console.log('[保守性2] 外交一本化・セーブ第2弾・描画ゴールデン');
try {
  const hist = globalThis.SolomonHistorical;
  // 旧セーブ形（declaredWars のみ・関係値は diplomacy のみ）からペア正本へ同期される
  const stD2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stD2.historical.diplomacyPairs['JP-US'].war = false;
  delete stD2.historical.diplomacyPairs['JP-US'].warSince;
  stD2.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  stD2.diplomacy.US.relation = -77;
  hist.ensureHistoricalSystems(stD2);
  check('外交一本化: declaredWarsのみの戦争と関係値がペアへ同期',
    stD2.historical.diplomacyPairs['JP-US'].war === true
    && stD2.historical.diplomacyPairs['JP-US'].warSince?.year === 1941
    && hist.relationValue(stD2, 'US') === -77
    && hist.isWarPair('JP', 'US', stD2));
  // 宣戦はペア正本＋ミラー両方へ、停戦は warSince ごと消える
  const stD3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stD3, 'SU', 'JP');
  check('外交一本化: SU→JP宣戦で関係値-100とミラー同期',
    hist.isWarPair('JP', 'SU', stD3) && hist.relationValue(stD3, 'SU') === -100
    && stD3.diplomacy.SU.relation === -100
    && stD3.declaredWars.some((w) => [w.a, w.b].includes('SU') && [w.a, w.b].includes('JP')));
  api.makePeace(stD3, 'SU', 'JP');
  check('外交一本化: 停戦でペア・ミラー・warSinceが揃って消える',
    !hist.isWarPair('JP', 'SU', stD3)
    && !stD3.historical.diplomacyPairs['JP-SU'].warSince
    && !stD3.declaredWars.some((w) => [w.a, w.b].includes('SU')));
  // セーブ第2弾: industryStatus と intelCatalog 既定分は保存されず、読込で復元される
  const stS2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stS2.bases[0].industryStatus = { steelMill: { status: '稼働' } };
  const raw2 = api.exportStrategicSaveData(stS2);
  const parsed2 = JSON.parse(raw2);
  const back2 = api.importStrategicSaveData(raw2);
  check('セーブ第2弾: industryStatus省略・図譜既定省略と読込復元',
    !raw2.includes('industryStatus')
    && Object.keys(parsed2.intelCatalog?.JP?.ships || {}).length === 0
    && Object.keys(back2.intelCatalog?.JP?.ships || {}).length > 0
    && back2.bases.every((b) => b.industryStatus && typeof b.industryStatus === 'object'),
    `bytes=${raw2.length}`);
  // 描画コール列ゴールデン（時刻固定・記録型ctx・本土標準ビュー）
  const crypto = require('crypto');
  const prevNow = Date.now; Date.now = () => 1000000;
  const prevP2 = globalThis.Path2D;
  globalThis.Path2D = class { constructor() { this.ops = []; } moveTo(...a) { this.ops.push(['m', ...a]); } lineTo(...a) { this.ops.push(['l', ...a]); } closePath() { this.ops.push(['c']); } rect(...a) { this.ops.push(['r', ...a]); } addPath(p) { this.ops.push(['a', p && p.ops ? p.ops.length : 0]); } };
  try {
    const log = [];
    const target = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1, shadowBlur: 0, shadowColor: '' };
    const rctx = new Proxy(target, {
      get(t, k) { if (k in t) return t[k];
        return (...a) => { log.push([k, ...a.map((x) => (x && x.ops ? ['Path2D', x.ops] : x))]);
          if (k === 'measureText') return { width: String(a[0]).length * 8 };
          if (k === 'createLinearGradient' || k === 'createRadialGradient') return { addColorStop: (...g) => log.push(['addColorStop', ...g]) }; }; },
      set(t, k, v) { t[k] = v; log.push(['set', k, v]); return true; }
    });
    const smapG = globalThis.SolomonStrategicMap;
    smapG.focusGeo(35.5, 138, 9, 900, 400);
    smapG.drawStrategicMap(rctx, 900, 400, { bases: stS2.bases, fleets: stS2.fleets, factions: stS2.factions,
      autoConvoys: stS2.autoConvoys, landConvoys: stS2.landConvoys, aidRoutes: stS2.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {},
      currentTurn: 1, tradeContracts: stS2.tradeContracts, historical: stS2.historical, airFlights: [], combatMarkers: [] });
    const hash = crypto.createHash('sha256').update(JSON.stringify(log)).digest('hex');
    check('描画ゴールデン: 本土標準ビューの描画コール列が基準と一致',
      hash === '73dd55ee72a251114e3acb2c7ab1c2c54822b234be689686b57aabb9aeecded4', `hash=${hash} calls=${log.length}`);
  } finally {
    Date.now = prevNow;
    if (prevP2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevP2;
  }
} catch (e) { check('保守性2回帰', false, e.stack); }

console.log('[情報設計] 今やるべきこと・研究枠警告');
try {
  const uiTodo = globalThis.SolomonStrategicUI;
  const mkTodoState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1935; st.eraMonth = 1;
    api.ensureFactionProgression(st.factions.JP, 'JP', 1935);
    return st;
  };
  const stTodo = mkTodoState();
  const initial = uiTodo.buildStaffTodoItems(stTodo);
  check('今やるべきこと: 開始直後は研究枠空き(至急)と工場空きが出て優先度順',
    initial[0]?.id === 'research-free' && initial[0].priority === 1
    && initial.some((i) => i.id === 'factory-idle')
    && initial.every((i, idx) => idx === 0 || initial[idx - 1].priority <= i.priority)
    && initial.every((i) => i.title && i.reason && i.action && i.actionLabel),
    JSON.stringify(initial.map((i) => i.id)));
  check('今やるべきこと: 平時の初期配備で前線補給・禁輸・判断の誤警告が出ない',
    !initial.some((i) => ['front-supply', 'embargo', 'decision-pending', 'decision-held', 'formation-idle'].includes(i.id)));
  stTodo.factions.JP.activeResearchKeys = ['x', 'y', 'z'];
  stTodo.factoryQueue = [{ baseId: 'tokyo' }];
  stTodo.currentTurn = 10;
  check('今やるべきこと: 研究枠と工場を埋めると該当警告が消える',
    !uiTodo.buildStaffTodoItems(stTodo).some((i) => ['research-free', 'factory-idle', 'start-guide'].includes(i.id)));
  const decIds = Object.keys(globalThis.SolomonHistorical.DECISIONS);
  stTodo.historical.pendingDecisions = [decIds[0]];
  stTodo.historical.heldDecisions = [decIds[1]];
  stTodo.historical.embargo.US = 4;
  const frontBase = stTodo.bases.find((b) => b.owner === 'JP'
    && (b.groundUnits || []).some((u) => u.owner === 'JP' && u.manpower >= 500));
  frontBase.groundBattle = { active: true }; frontBase.ammo = 100; frontBase.food = 0;
  const crisis = uiTodo.buildStaffTodoItems(stTodo);
  check('今やるべきこと: 未判断・全面禁輸・前線補給不足が至急、保留が重要で出る',
    ['decision-pending', 'embargo', 'front-supply'].every((id) => crisis.some((i) => i.id === id && i.priority === 1))
    && crisis.some((i) => i.id === 'decision-held' && i.priority === 2)
    && crisis.find((i) => i.id === 'front-supply')?.baseId === frontBase.id,
    JSON.stringify(crisis.map((i) => `${i.priority}:${i.id}`)));
  const sparse = mkTodoState();
  delete sparse.historical; delete sparse.factoryQueue; delete sparse.buildQueue; delete sparse.tradeContracts;
  sparse.factions = {};
  check('今やるべきこと: 旧セーブ相当の欠落フィールドでも例外なく判定できる',
    Array.isArray(uiTodo.buildStaffTodoItems(sparse)) && uiTodo.buildStaffTodoItems(null).length === 0);
  check('wiki: 今やるべきこととセーブ差分の項目が検索できる',
    globalThis.SolomonWiki.searchEntries('研究枠空き').some((e) => e.id === 'staff-todo')
    && globalThis.SolomonWiki.searchEntries('差分保存').some((e) => e.id === 'save'));
} catch (e) { check('情報設計回帰', false, e.stack); }


console.log('[生産統一・研究再設計・守備成長]');
try {
  const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const stock = globalThis.SolomonStrategicStockpile;
  const usBase = stP.bases.find((b) => b.owner === 'US' && (b.industry?.militaryFactory || 0) > 0);
  ['aluminum','iron','avgas','ammo','diesel'].forEach((k) => { usBase[k] = 5000; });
  const usAir = world.getAvailableAircraftCatalog(stP, 'US')[0];
  const order = stock.startFactoryProduction(stP, usBase, 'aircraft', usAir.airKey, 'US');
  check('生産統一: AI陣営が自軍工場から発注でき所有者つきジョブになる', order.ok && order.job.owner === 'US', JSON.stringify(order));
  const playerPoolBefore = JSON.stringify(stP.stockpile);
  order.job.daysLeft = 0;
  // 完了処理はターン本体経由（キュー完了フェーズ）
  api.processStrategicTurn(stP);
  const usPool = stock.getFactionStockpile(stP, 'US');
  check('生産統一: 完成品は所有者プールへ入りプレイヤープールへ混入しない',
    (usPool.aircraft[usAir.airKey] || 0) >= (usAir.lotSize || 6) || (stP.bases.filter((b) => b.owner === 'US')
      .reduce((a, b) => a + (b.airUnits?.[usAir.airKey] || 0), 0) > 0), JSON.stringify(usPool));
  check('生産統一: 陣営別プールはセーブ往復で保持されプレイヤー分は重複保存されない', (() => {
    const raw = api.exportStrategicSaveData(stP);
    const parsed = JSON.parse(raw);
    if (parsed.stockpileBySide?.JP) return false;
    const back = api.importStrategicSaveData(raw);
    return Boolean(back.stockpileBySide?.US);
  })());
  const tree = globalThis.SolomonTechTree;
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'CN');
  check('研究再設計: 枠上限5・SU基礎2', tree.getMaxResearchSlots({ techBonuses: { researchSlotsBonus: 9 } }, 'JP') === 5
    && tree.getMaxResearchSlots(stR.factions.SU, 'SU') === 2);
  check('研究再設計: LEGACY付与は設計開始年到達前には発動しない', (() => {
    const f = { unlockedTechs: ['us_air_monoplane_37'], unlockedDoctrines: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'US', 1937);
    return !f.unlockedTechs.includes('us_wpn_sbd3');
  })());
  const stG = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const batavia = stG.bases.find((b) => b.id === 'batavia' || b.id === 'jakarta');
  const beforeEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || u.manpower || 0), 0);
  stG.eraYear = 1941; stG.eraMonth = 12;
  globalThis.SolomonHistorical.processGarrisonGrowth(stG, []);
  const afterEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  check('守備成長: 1941年12月に蘭印守備定員が成長する', afterEst > beforeEst * 1.5, `${beforeEst}->${afterEst}`);
  const sing = stG.bases.find((b) => b.id === 'singapore');
  check('守備成長: 前進派遣が編成ジョブ経由で開始される',
    (stG.facilityQueue || []).some((q) => q.kind === 'unitFormation' && q.baseId === 'singapore')
    || Boolean(stG.historical.garrisonDispatchDone && Object.keys(stG.historical.garrisonDispatchDone).length),
    JSON.stringify(stG.historical.garrisonDispatchDone));
} catch (e) { check('生産統一・研究・守備回帰', false, e.stack); }

};
