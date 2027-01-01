'use strict';
// スモークテスト分割: extra: 保守性・収支・生産・オフマップ・条件連動（tools/smoke/extra.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
console.log('[保守性] セーブ差分保存・索敵一本化・戦術マップ描画回帰');
try {
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const fleetS = stS.fleets.find((f) => (f.ships || []).length);
  const shipS = fleetS.ships[0];
  shipS.parts[0].hp = 42; shipS.parts[0].fire = 1;
  if (shipS.parts[1]) shipS.parts[1].flood = 2;
  const rawS = api.exportStrategicSaveData(stS);
  check('セーブ差分保存: 初期セーブが760KB未満で元状態を変更しない（375拠点。実保存はgzip圧縮）',
    rawS.length < 760000 /* アメリカ本土10件追加で700,082文字、満州国軍編成追加で743,048文字のため上限を引き上げ（2026-12-26） */ && shipS.parts[0].hp === 42 && !!stS.bases[0].name
    && Object.values(stS.bases[0].industry).includes(0), `chars=${rawS.length}`);
  const backS = api.importStrategicSaveData(rawS);
  const shipB = backS.fleets.find((f) => f.id === fleetS.id).ships[0];
  check('セーブ差分保存: 損傷区画が再生成・復元され無傷艦も区画を持つ',
    shipB.parts.length === shipS.parts.length && shipB.parts[0].hp === 42 && shipB.parts[0].fire === 1
    && (!shipS.parts[1] || shipB.parts[1].flood === 2) && !!shipB.parts[0].label
    && backS.fleets.flatMap((f) => f.ships || []).every((sh) => Array.isArray(sh.parts) && sh.parts.length > 0)
    && backS.bases.length === EXPECTED_BASE_COUNT && !!backS.bases[0].name && Number.isFinite(backS.bases[0].fuel));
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
  stD2.diplomacy = { US: { relation: -77 } };
  hist.ensureHistoricalSystems(stD2);
  check('外交一本化最終: 旧ミラーの戦争・関係値がペアへ取り込まれミラーは削除される',
    stD2.historical.diplomacyPairs['JP-US'].war === true
    && stD2.historical.diplomacyPairs['JP-US'].warSince?.year === 1941
    && hist.relationValue(stD2, 'US') === -77
    && hist.isWarPair('JP', 'US', stD2)
    && !('declaredWars' in stD2) && !('diplomacy' in stD2));
  // 宣戦・停戦はペア正本のみへ書き、ミラーを再生成しない
  const stD3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('外交一本化最終: 初期状態にミラーが無く初期関係値はペアから読める',
    !('declaredWars' in stD3) && !('diplomacy' in stD3)
    && hist.relationValue(stD3, 'CN') === -30 && hist.relationValue(stD3, 'MAN') === 80);
  api.declareWar(stD3, 'SU', 'JP');
  check('外交一本化最終: SU→JP宣戦で関係値-100がペアのみへ書かれる',
    hist.isWarPair('JP', 'SU', stD3) && hist.relationValue(stD3, 'SU') === -100
    && stD3.historical.diplomacyPairs['JP-SU'].warSince
    && !('declaredWars' in stD3) && !('diplomacy' in stD3));
  api.makePeace(stD3, 'SU', 'JP');
  check('外交一本化最終: 停戦でペアの交戦とwarSinceが消えミラーは無い',
    !hist.isWarPair('JP', 'SU', stD3)
    && !stD3.historical.diplomacyPairs['JP-SU'].warSince
    && !('declaredWars' in stD3) && !('diplomacy' in stD3));
  // 旧セーブ3形式: ミラーのみ／両方あり（交戦OR・関係値はミラー優先）／正本のみ
  const legacyBase = () => JSON.parse(api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  const svMirror = legacyBase();
  svMirror.saveFormatVersion = 2; delete svMirror.historical;
  svMirror.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  svMirror.diplomacy = { US: { relation: -77 }, CN: { relation: -44 } };
  const backMirror = api.importStrategicSaveData(JSON.stringify(svMirror));
  const svBoth = legacyBase();
  svBoth.saveFormatVersion = 2;
  svBoth.historical.diplomacyPairs['JP-US'].war = false;
  svBoth.historical.diplomacyPairs['JP-US'].relation = 10;
  svBoth.declaredWars = [{ a: 'JP', b: 'US', year: 1942, month: 1 }];
  svBoth.diplomacy = { US: { relation: -55 } };
  const backBoth = api.importStrategicSaveData(JSON.stringify(svBoth));
  const svCanon = legacyBase();
  svCanon.historical.diplomacyPairs['JP-US'].war = true;
  svCanon.historical.diplomacyPairs['JP-US'].warSince = { year: 1941, month: 12 };
  svCanon.historical.diplomacyPairs['JP-US'].relation = -33;
  const backCanon = api.importStrategicSaveData(JSON.stringify(svCanon));
  const reExported = JSON.parse(api.exportStrategicSaveData(backMirror));
  check('外交一本化最終: 旧セーブ（ミラーのみ／両方／正本のみ）復元とv3保存',
    hist.isWarPair('JP', 'US', backMirror) && hist.relationValue(backMirror, 'US') === -77
    && hist.relationValue(backMirror, 'CN') === -44
    && !('declaredWars' in backMirror) && !('diplomacy' in backMirror)
    && hist.isWarPair('JP', 'US', backBoth) && hist.relationValue(backBoth, 'US') === -55
    && backBoth.historical.diplomacyPairs['JP-US'].warSince?.year === 1942
    && hist.isWarPair('JP', 'US', backCanon) && hist.relationValue(backCanon, 'US') === -33
    && reExported.saveFormatVersion === 3
    && !('declaredWars' in reExported) && !('diplomacy' in reExported));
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
    // 数値は0.001pxへ丸めてからハッシュ化する（2026-12-19 CI失敗の教訓）。
    // 描画座標は Math.cos（投影のCOS_REF）・Math.sinハッシュ（海岸線ゆらぎ）等の
    // 超越関数由来で、実装の最終ビット差がエンジン版（CI Node 20 / ローカル Node 24）で
    // 異なりうる。生の倍精度値をそのままJSON化すると、コール列が同一（20,510件）でも
    // ハッシュだけがずれてCIが落ち続ける。丸め後の k/1000 はIEEEで正しく丸められ
    // 環境によらず同一になり、0.001px超の描画変化は従来どおり検出できる。
    // 量子を0.01以上に粗くしないこと: 38.475 のような10進格子値が丸め境界に
    // ちょうど乗り、微小差で反転して逆に不安定になる（実測で確認）。
    const normalize = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0
      : Array.isArray(v) ? v.map(normalize) : v);
    const hash = crypto.createHash('sha256').update(JSON.stringify(normalize(log))).digest('hex');
    check('描画ゴールデン: 本土標準ビューの描画コール列が基準と一致',
      hash === 'de6bc69a5d2b94828d5f53db596cc49bdfacda8637edd327bacaacc763e4acb8' /* 中国本土第2群15件追加2027-01-01で多倫・臨汾・信陽等のラベル配置が変化 */ /* 中国本土推し8件追加2027-01-01で煙台マーカー・ラベル・海路が本土ビューへ入り描画変化 */ /* 第1候補群8件追加2027-01-01で江陵マーカー・ラベル・海路が本土ビューへ入り描画変化 */ /* 日本本土7拠点追加2027-01-01でマーカー・ラベル・鉄道/海路が本土ビューへ入り描画変化。同日歴史考証で稚内—大湊直行辺削除・予讃本線/根室本線経由点の実経路化により再変化 */, `hash=${hash} calls=${log.length}`); // B案質感刷新第1段階2026-12-21（海深度グラデーション・等深線バンド・緯度陸色・沿岸浅海帯・グリッド目盛り分離で描画変化。背景キャッシュは実canvas無し環境では直接描画。監査2026-12-21で海岸線を全リング一括描画＋浅海帯の海クリップへ変更。第2段階2026-12-21で地形の脱・楕円（不規則輪郭・羽根重ね・密度勾配記号）とラベル/マーカーのハロー文字化、監査2026-12-21でハロー正規化・アクセント下地・クリップ平行移動再利用・海底地形/地形リージョン/国境の地理是正により描画変化。第3段階2026-12-21で航路・鉄道・補給線の角丸め、補給線の横ずれとフロー点列、LODフェードにより描画変化。監査2026-12-21で横ずれの区間全体陸海判定・倍率連動の横ずれ/丸め量・段階説明文の是正により描画変化。段階名「戦域」→「地域」改名2026-12-21で倍率表示文字列のみ変化。第4段階2026-12-21で季節表現（1月の雪線・退色・結氷）・天候グラデーション/渦/流線・Okabe-Ito系パレットにより描画変化。監査2026-12-21で雪線の経度補正・結氷の海域別時期・台風渦の回転方向是正により描画変化。第1〜4段階再監査2026-12-21で雪線・結氷・地形リージョン・国境・海底地形・天候ゾーンの地理是正と天候記号クリップにより描画変化。第5段階2026-12-21で拠点意匠マーカー（白記号・施設刻み・二重環・落ち影）・地名階層（字間・下線）・艦隊船体シルエットと航跡・地理ラベルの字間と陸海色分け・山記号散布とティント・樹木記号散布により描画変化。第5段階監査2026-12-21で刻み左右分離・装飾/航跡占有・艦隊進路判定・地理ラベル優先順位と誤色・地形描画順と面積密度・雪帽判定・脊梁分割・季節層の重なり順により描画変化。海路データ是正2026-12-22で並行海路の横ずれ・河川辺/連絡船の様式・軌間ティック間隔・海判定拠点ラベルの陸側寄せにより描画変化。海路監査2026-12-22で呉—佐世保コリドーの九州横断是正・枕木ティック長さの軌間対応・ラベル陸側方位の中央値化により描画変化。地形・地理データ細部2026-12-22で海溝6件追加・plateau/forest新種別・チベット置換・中国山脈リージョン・砂漠平野是正により描画変化。同日監査でトンガ海溝帯の自己交差是正・スンダ/マニラ海溝東縁の海側寄せにより描画変化。海岸線第2段階2026-12-22でNatural Earth 50m再生成（tol0.01・660リング）により海岸線描画が変化。同日夜の切り出し全球化（1424リング・カスピ海の穴・ラベル陸側方位の円環中央値）により海岸線描画が変化）情報公開範囲第1段階2026-12-22で未判明敵工廠の港扱い・敵鉄道の初期軌間表示により描画変化。横画面・ラベル配置残課題2026-12-24で格子目盛りの後段化（占有と重なれば省略）・端拠点内寄せ候補・オーバーレイ占有実寸化により描画変化（艦隊散らし二重円化と制海・索敵遅延配置はこのビューでは不発。監査2026-12-24で帰属を是正。同監査で内寄せ候補を遠方列の前へ・tier2/64pxへ拡大、レイヤーバー占有231px実寸化によりラベル配置が変化）。地形・地理データ細部の残り2026-12-24で環礁9件島影・陸棚2件是正・steppe/savanna/tundra新種別とリージョン追加・国境年代切替・陸路via是正により描画変化（このビューに写るのは陸路via是正のみ）。同日監査で大湊手前viaの陸上化により描画変化（国境・リージョン是正はこのビュー外）。拠点拡充第4段階B2026-12-25でポシェット・イマン・ビロビジャン等のマーカー・ラベル・陸路がこのビューへ入り描画変化。全拠点規模点検2026-12-25でtier格付け・上限・名称是正によりマーカー意匠とラベル配置が変化。地図東・北拡張＋アメリカ本土10拠点2026-12-25で経緯線・雪域・地形リージョン・国境・地理ラベルの描画範囲が東252°E・北65°Nへ広がり記録座標が変化（初期表示・ppdは固定で本土ビューの見え方は不変、ハッシュは2回実行で同一を確認）。情報レイヤー第3段階2026-12-25で地理ラベルを情報ラベル（prio2）より先に配置する順序へ変更し描画コール列が変化。・数値0.001px丸め後の基準
  } finally {
    Date.now = prevNow;
    if (prevP2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevP2;
  }
  // 背景キャッシュ（B案質感刷新 第1段階）: 実canvas相当の偽canvasで
  // 構築→同ビュー再利用→余白内パン再利用→余白超え/倍率変更で再構築を確認する
  {
    const smapB = globalThis.SolomonStrategicMap;
    let dprVar = 1, failContext = false;
    const drawImages = [], canvases = [];
    const mkCtx = () => new Proxy({ measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage: (...a) => drawImages.push(a),
      getTransform: () => ({ a: dprVar }) },
      { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
    class FakeCanvas { constructor() { this.width = 0; this.height = 0; } getContext() { return failContext ? null : mkCtx(); } }
    const prevCreate = document.createElement, prevHC = globalThis.HTMLCanvasElement;
    document.createElement = () => { const c = new FakeCanvas(); canvases.push(c); return c; };
    globalThis.HTMLCanvasElement = FakeCanvas;
    try {
      const drawBg = (w = 900, h = 400, eraMonth = 1, mapLayers = {}, onNeedRedraw = undefined, eraYear = 1935) => smapB.drawStrategicMap(mkCtx(), w, h, { bases: stS2.bases, fleets: stS2.fleets, onNeedRedraw,
        factions: stS2.factions, autoConvoys: stS2.autoConvoys, landConvoys: stS2.landConvoys,
        aidRoutes: stS2.aidRoutes, playerSide: 'JP', eraYear, eraMonth, selectedType: 'base',
        selectedId: 'tokyo', pendingEncounters: [], mapLayers, currentTurn: 1,
        tradeContracts: stS2.tradeContracts, historical: stS2.historical, airFlights: [], combatMarkers: [] });
      smapB.focusGeo(35.5, 138, 9, 900, 400);
      const s0 = smapB.getBackgroundCacheStats();
      drawBg();
      const s1 = smapB.getBackgroundCacheStats();
      drawBg(); // 同ビュー: 再利用
      const v1 = smapB.getView();
      smapB.setView(v1.scale, v1.offsetX + 40, v1.offsetY - 30, 900, 400);
      drawBg(); // 余白内パン: 画像移動のみで再利用
      const s2 = smapB.getBackgroundCacheStats();
      smapB.focusGeo(10, 160, 9, 900, 400);
      drawBg(); // 余白を超える移動: 再構築
      const s3 = smapB.getBackgroundCacheStats();
      smapB.focusGeo(10, 160, 12, 900, 400);
      drawBg(); // 倍率変更: 再構築
      const s4 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ: 構築・同ビュー/余白内パン再利用・余白超え/倍率変更で再構築',
        s1.builds === s0.builds + 1 && s2.builds === s1.builds && s2.hits >= s1.hits + 2
        && s3.builds === s2.builds + 1 && s4.builds === s3.builds + 1,
        JSON.stringify({ s0, s1, s2, s3, s4 }));
      // 監査2026-12-21: 情報レイヤーは動的層なので再構築しない。第4段階2026-12-21で
      // 季節表現が背景へ入ったため月変更では再構築する。リサイズ・DPR変更も再構築。
      // オフスクリーン取得失敗では例外にせず直接描画へ戻し、次回に構築し直す
      drawBg(900, 400, 8, { control: true, seaControl: true, recon: true });
      const s5 = smapB.getBackgroundCacheStats();
      drawBg(900, 400, 8, {}); // 同月でレイヤーだけ切替: 再構築しない
      const s5b = smapB.getBackgroundCacheStats();
      drawBg(800, 400); // リサイズ: 再構築
      const s6 = smapB.getBackgroundCacheStats();
      drawBg(); // 元サイズへ戻す: 再構築
      dprVar = 2;
      drawBg(); // DPR変更: 再構築（canvasは余白込み寸法×DPR）
      const s7 = smapB.getBackgroundCacheStats();
      const lastCanvas = canvases[0], lastImg = drawImages[drawImages.length - 1]; // 背景canvasは再利用される先頭要素（場レイヤーの試行canvasが後ろに増える）
      smapB.focusGeo(10, 160, 13, 900, 400);
      failContext = true;
      drawBg(); // 取得失敗: 直接描画へフォールバックし例外にしない
      const s8 = smapB.getBackgroundCacheStats();
      failContext = false;
      drawBg(); // 復旧後は構築し直す
      const s9 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ監査: 月変更で再構築・レイヤー切替では再構築せず・リサイズ/DPRで再構築・取得失敗フォールバック・転写寸法',
        s5.builds === s4.builds + 1 && s5b.builds === s5.builds && s6.builds === s5b.builds + 1 && s7.builds === s6.builds + 2
        && lastCanvas.width === (900 + 288) * 2 && lastCanvas.height === (400 + 288) * 2
        && lastImg[1] === -144 && lastImg[2] === -144 && lastImg[3] === 900 + 288 && lastImg[4] === 400 + 288
        && s8.builds === s7.builds && s8.fallbacks === s7.fallbacks + 1 && s9.builds === s8.builds + 1,
        JSON.stringify({ s4, s5, s5b, s6, s7, s8, s9, lastImg: lastImg.slice(1) }));
      // 監査2026-12-21: ピンチ連続ズーム（倍率比1.1）では再構築せず拡大転写で凌ぐ
      smapB.focusGeo(10, 160, 14.3, 900, 400);
      drawBg(900, 400, 1, {}, () => {});
      const s10 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ監査: ピンチ中は拡大転写で再構築を遅延する',
        s10.builds === s9.builds && s10.scaledHits === (s9.scaledHits || 0) + 1,
        JSON.stringify({ s9, s10, canvases: canvases.length }));
      // 地形・地理残り2026-12-26: 国境年代が背景へ入るため年だけの変更でも再構築し、
      // 同年再描画では再構築しない（eraYear再構築回帰）
      smapB.focusGeo(10, 160, 13, 900, 400);
      drawBg(900, 400, 1, {}, undefined, 1943); // 年変更: 再構築（拡大転写で凌がない）
      const s11 = smapB.getBackgroundCacheStats();
      drawBg(900, 400, 1, {}, undefined, 1943); // 同年: 再利用
      const s12 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ: eraYear変更で再構築・同年では再利用（2026-12-26）',
        s11.builds === s10.builds + 1 && s12.builds === s11.builds && s12.hits >= s11.hits + 1,
        JSON.stringify({ s10, s11, s12 }));
    } finally {
      document.createElement = prevCreate;
      if (prevHC === undefined) delete globalThis.HTMLCanvasElement; else globalThis.HTMLCanvasElement = prevHC;
      smapB.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
  // B案質感刷新第4段階（情報レイヤー統合・季節表現）: 場ラスタ＋等値線のキャッシュ、
  // 索敵輪郭の校正（単独源で実半径に一致）、Okabe-Ito系パレットを回帰で固定する
  {
    const smapF = globalThis.SolomonStrategicMap;
    check('第4段階パレット: 自軍=青・敵対=朱・中立=橙（Okabe-Ito系）',
      smapF.resolveDiplomaticColor('JP', 'JP', 1935, 1) === '#3896d7'
      && smapF.DIPLOMATIC_PALETTE.enemy.join(',') === '235,125,45'
      && smapF.resolveDiplomaticColor('NEUTRAL', 'JP', 1935, 1) === '#f2c341'
      && smapF.resolveDiplomaticClass('JP', 'JP', 1935, 1) === 'self',
      smapF.resolveDiplomaticColor('JP', 'JP', 1935, 1));
    const fieldCanvases = [];
    const mkFieldCtx = (owner) => new Proxy({ measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img) => { owner.img = img; },
      drawImage: () => {}, getTransform: () => ({ a: 1 }) },
      { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
    class FieldCanvas { constructor() { this.width = 0; this.height = 0; this.img = null; } getContext() { return mkFieldCtx(this); } }
    const prevCreateF = document.createElement, prevHCF = globalThis.HTMLCanvasElement;
    document.createElement = () => { const c = new FieldCanvas(); fieldCanvases.push(c); return c; };
    globalThis.HTMLCanvasElement = FieldCanvas;
    try {
      const drawF = (mapLayers, onNeedRedraw = undefined, bases = stS2.bases, fleets = stS2.fleets) =>
        smapF.drawStrategicMap(mkFieldCtx({}), 900, 400, { bases, fleets, onNeedRedraw,
          factions: stS2.factions, autoConvoys: [], landConvoys: [], aidRoutes: [],
          playerSide: 'JP', eraYear: 1935, eraMonth: 1, selectedType: null, selectedId: null,
          pendingEncounters: [], mapLayers, currentTurn: 1,
          tradeContracts: [], historical: stS2.historical, airFlights: [], combatMarkers: [] });
      smapF.focusGeo(35.5, 138, 9, 900, 400);
      const f0 = smapF.getFieldCacheStats();
      drawF({ control: true, airRange: true, seaControl: true, recon: true });
      const f1 = smapF.getFieldCacheStats();
      drawF({ control: true, airRange: true, seaControl: true, recon: true }); // 同条件: 再利用
      const vF = smapF.getView();
      smapF.setView(vF.scale, vF.offsetX + 40, vF.offsetY - 30, 900, 400);
      drawF({ control: true, seaControl: true, recon: true }); // 余白内パン: 画像移動のみ
      const f2 = smapF.getFieldCacheStats();
      smapF.focusGeo(35.5, 138, 9.9, 900, 400);
      drawF({ control: true, seaControl: true, recon: true }, () => {}); // ピンチ: 拡大転写
      const f3 = smapF.getFieldCacheStats();
      check('第4段階場キャッシュ: 構築・再利用・パン再利用・ピンチ拡大転写',
        f1.builds >= f0.builds + 3 && f2.builds === f1.builds && f2.hits > f1.hits
        && f3.builds === f2.builds && f3.scaledHits > f2.scaledHits,
        JSON.stringify({ f0, f1, f2, f3 }));
      // 索敵輪郭の校正: 自軍拠点1つだけの索敵圏は、平時半径260nmの内側が塗られ
      // 300nm先は塗られない（輪郭が実半径から大きくずれない）
      smapF.focusGeo(35, 138, 9, 900, 400);
      const soloBase = [{ id: 'solo', short: '単独', lat: 35, lon: 138, owner: 'JP', tier: 1, airbaseLv: 1, portLv: 1, zoneId: null, airUnits: {} }];
      const beforeSolo = fieldCanvases.length;
      drawF({ recon: true }, undefined, soloBase, []);
      const reconCanvas = fieldCanvases.slice(beforeSolo).find((c) => c.img && c.width < 400);
      const ppdPx = Math.abs(smapF.geoToPixel(36, 138, 900, 400).y - smapF.geoToPixel(35, 138, 900, 400).y);
      const cellOf = (nmEast) => {
        const px = 450 + (nmEast / 60) * ppdPx, py = 200;
        const i = Math.floor((px + 144) / 6), j = Math.floor((py + 144) / 6);
        return reconCanvas.img.data[(j * reconCanvas.width + i) * 4 + 3];
      };
      // 監査回帰: ピンチ＋大きなパンで拡大転写が画面端を空白にする場合は凌がず作り直す
      smapF.focusGeo(35.5, 138, 9, 900, 400);
      drawF({ control: true });
      const fB0 = smapF.getFieldCacheStats();
      const vB = smapF.getView();
      smapF.setView(12, vB.offsetX + 900, vB.offsetY, 900, 400);
      drawF({ control: true }, () => {});
      const fB1 = smapF.getFieldCacheStats();
      check('質感第4段階監査: 転写で空白が出るピンチ＋パンは場を作り直す',
        fB1.builds > fB0.builds, JSON.stringify({ fB0, fB1 }));
      // 監査回帰: 中立拠点も中立色の場が構築される（無塗りにならない）
      const neutralBase = [{ id: 'dili', short: 'ディリ', lat: -8.5, lon: 125.6, owner: 'NEUTRAL', tier: 3, airbaseLv: 0, portLv: 1, zoneId: null, airUnits: {} }];
      const beforeN = fieldCanvases.length;
      smapF.focusGeo(-8.5, 125.6, 9, 900, 400);
      drawF({ control: true }, undefined, neutralBase, []);
      const neutralCanvas = fieldCanvases.slice(beforeN).find((c) => c.img && c.width < 400);
      check('質感第4段階監査: 中立拠点の勢力圏が塗られる',
        !!neutralCanvas && neutralCanvas.img.data.some((v, i) => i % 4 === 3 && v > 0),
        neutralCanvas ? 'alpha found' : 'no canvas');
      check('第4段階索敵校正: 単独源の覆域は260nm内側で塗られ300nm先は塗られない',
        !!reconCanvas && cellOf(200) > 0 && cellOf(300) === 0,
        reconCanvas ? `a200=${cellOf(200)} a300=${cellOf(300)} ppdPx=${ppdPx.toFixed(1)}` : 'no canvas');
    } finally {
      document.createElement = prevCreateF;
      if (prevHCF === undefined) delete globalThis.HTMLCanvasElement; else globalThis.HTMLCanvasElement = prevHCF;
      smapF.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
  // B案質感刷新第2段階: 地形の脱・楕円＋ラベルのハロー文字化
  {
    const helpers = globalThis.SolomonMapHelpers;
    const hCalls = [];
    const hCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'center', textBaseline: 'middle', lineJoin: '', lineCap: '', miterLimit: 10,
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { hCalls.push(['stroke', this.strokeStyle]); },
      setLineDash(d) { hCalls.push(['dash', d.length]); },
      fillRect() { hCalls.push(['fillRect']); }, strokeRect() { hCalls.push(['strokeRect']); },
      measureText: (t) => ({ width: String(t).length * 9 }),
      strokeText(t) { hCalls.push(['strokeText', String(t), this.strokeStyle, this.lineWidth, this.textAlign]); },
      fillText(t) { hCalls.push(['fillText', String(t)]); } };
    const bounds = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 56, cornerBottom: 126 };
    const placed = helpers.drawHaloLabel(hCtx, '京浜', 100, 100, 'bold 10px sans-serif', '#ffffff', '#3b82f6',
      900, 400, [], 12, bounds);
    check('質感第2段階: ハロー文字はピル背景なしで縁取り＋文字＋アクセント線を描く',
      placed && hCalls.filter((c) => c[0] === 'strokeText').length === 1
      && hCalls.filter((c) => c[0] === 'fillText').length === 1
      && !hCalls.some((c) => c[0] === 'fillRect' || c[0] === 'strokeRect')
      && hCalls.some((c) => c[0] === 'stroke' && c[1] === '#3b82f6'), JSON.stringify(hCalls));
    // 監査回帰: 呼び出し側の textAlign=center・破線に引きずられない。アクセント線は文字の後＋暗い下地つき。
    // 半透明文字は縁取りも連動して薄くなる（地理名・最終確認の残像の意味を消さない）。
    const fillIdx = hCalls.findIndex((c) => c[0] === 'fillText');
    const accentIdx = hCalls.findIndex((c) => c[0] === 'stroke' && c[1] === '#3b82f6');
    const underIdx = hCalls.findIndex((c) => c[0] === 'stroke' && String(c[1]).startsWith('rgba(3,14,24'));
    hCtx.font = '8.5px sans-serif';
    helpers.fillHaloText(hCtx, '残像', 200, 100, 'rgba(200,220,240,0.20)');
    const ghostHalo = hCalls.filter((c) => c[0] === 'strokeText').pop();
    check('質感監査: ハローはtextAlign・破線を正規化し、アクセント線は文字後＋下地、半透明文字は縁取りも薄い',
      hCalls[0][0] === 'dash' && hCalls[0][1] === 0
      && hCalls.find((c) => c[0] === 'strokeText')[4] === 'left'
      && fillIdx >= 0 && underIdx > fillIdx && accentIdx > underIdx
      && ghostHalo[2] === 'rgba(3,14,24,0.250)' && ghostHalo[3] < 2.9,
      JSON.stringify(hCalls));
    // 戦略マップ実描画: ハロー縁取りが出て、山記号・樹木記号（楕円の樹冠＋落ち影）が散布されること（第5段階）。
    // 同じビューを2回描いて描画コール列が一致すること（不規則輪郭・記号配置の決定性）。
    const smap2 = globalThis.SolomonStrategicMap;
    const mkRec = (log) => new Proxy(
      { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1, miterLimit: 10 },
      { get(t, k) { if (k in t) return t[k];
          return (...a) => { log.push([k, ...a.map((x) => (x && x.ops ? 'Path2D' : x))]);
            if (k === 'measureText') return { width: String(a[0]).length * 8 };
            if (k === 'createLinearGradient' || k === 'createRadialGradient') return { addColorStop() {} }; }; },
        set(t, k, v) { t[k] = v; log.push(['set', k, v]); return true; } });
    const state2 = { bases: stS2.bases, fleets: [], factions: stS2.factions, autoConvoys: [], landConvoys: [],
      aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo',
      pendingEncounters: [], mapLayers: {}, currentTurn: 1, tradeContracts: [], historical: stS2.historical,
      airFlights: [], combatMarkers: [] };
    const prevP22 = globalThis.Path2D;
    globalThis.Path2D = class { constructor() { this.ops = []; } moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
    try {
      const drawLog = (lat, lon, scale) => {
        const log = [];
        smap2.focusGeo(lat, lon, scale, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, state2);
        return log;
      };
      drawLog(35.5, 138, 9); // 海路リンクの漸進生成キャッシュを温める
      const logA = drawLog(35.5, 138, 9), logB = drawLog(35.5, 138, 9);
      const logJ = drawLog(0.8, 114, 6); // ボルネオ密林
      const count = (log, k) => log.filter((c) => c[0] === k).length;
      check('質感第2・5段階: ハロー縁取りと山・樹木記号が出て、描画が決定的',
        count(logA, 'strokeText') > 10 && count(logJ, 'strokeText') > 5
        && count(logA, 'ellipse') > 50 && count(logJ, 'ellipse') > 500 // 樹木記号の樹冠2円＋拠点の落ち影（第5段階）
        && JSON.stringify(logA) === JSON.stringify(logB),
        `japan strokeText=${count(logA, 'strokeText')} ellipse=${count(logA, 'ellipse')} borneo ellipse=${count(logJ, 'ellipse')}`);
      // 第5段階回帰: 字間（letterSpacing）・山記号の岩肌色・施設刻みの色が出ること。
      // 艦隊は船体シルエット＋航跡（淡青のV字）で描かれること。
      const setVals = (log) => log.filter((c) => c[0] === 'set').map((c) => `${c[1]}=${c[2]}`);
      const logF = (() => {
        const log = [];
        smap2.focusGeo(34, 138, 9, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, fleets: [
          { id: 'test_cv', owner: 'JP', type: 'CV', short: '機動部隊', lat: 33.5, lon: 137.5,
            waypoints: [[32.5, 139.5]], ships: [{ classKey: 'akagi_cv', sunk: false }] }] });
        return log;
      })();
      check('質感第5段階: 字間・山記号・施設刻み・船体と航跡が出る',
        setVals(logA).some((v) => v.startsWith('letterSpacing=') && v !== 'letterSpacing=0px')
        && setVals(logA).some((v) => v.startsWith('fillStyle=rgba(196,164,112'))
        && setVals(logA).some((v) => v === 'fillStyle=rgba(125,211,252,0.95)')
        && setVals(logF).some((v) => v.startsWith('strokeStyle=rgba(190,228,252'))
        && logF.some((c) => c[0] === 'fillText' && String(c[1]).includes('機動部隊')),
        `letterSpacing=${setVals(logA).filter((v) => v.startsWith('letterSpacing')).slice(0, 3).join(',')}`);
      // 第5段階監査回帰（2026-12-21）: 施設刻みの左右分離・地理ラベル誤色・雪帽の地理/季節・
      // ハロー濃度・計測の状態漏れ。
      const tickLog = (() => {
        const log = [];
        const bases2 = stS2.bases.map((b) => b.id === 'tokyo' ? { ...b, owner: 'JP', portLv: 5, airbaseLv: 5 } : b);
        smap2.focusGeo(35.5, 138, 9, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, bases: bases2 });
        return log;
      })();
      const tickRects = (color) => {
        const out = []; let cur = '';
        tickLog.forEach((c) => { if (c[0] === 'set' && c[1] === 'fillStyle') cur = c[2];
          if (c[0] === 'fillRect' && cur === color && c[3] < 1 && c[4] === 2.2) out.push(c); });
        return out;
      };
      const portTicks = tickRects('rgba(125,211,252,0.95)'), airTicks = tickRects('rgba(253,224,71,0.95)');
      const tickOverlap = portTicks.some((a) => airTicks.some((b) => Math.abs(a[2] - b[2]) < 2.5
        && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]));
      const honshuFill = (() => { let cur = ''; for (const c of logA) {
        if (c[0] === 'set' && c[1] === 'fillStyle') cur = c[2];
        if (c[0] === 'fillText' && c[1] === '本州') return cur; } return ''; })();
      const snowCount = (lat, lon, month) => {
        const log = []; smap2.focusGeo(lat, lon, 12, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, eraMonth: month });
        return setVals(log).filter((v) => v.startsWith('fillStyle=rgba(238,242,240')).length;
      };
      const hCtx2 = { font: '20px serif', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'center', textBaseline: 'middle', letterSpacing: '0px',
        save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, setLineDash() {},
        fillRect() {}, strokeRect() {}, measureText: (tx) => ({ width: String(tx).length * 9 }),
        strokeText() {}, fillText() {} };
      helpers.spacedWidth(hCtx2, '京浜', 'bold 10px sans-serif', 1.2);
      const fontPreserved = hCtx2.font === '20px serif';
      hCtx2.font = '8.5px sans-serif';
      const haloCalls = [];
      hCtx2.strokeText = function () { haloCalls.push(this.strokeStyle); };
      helpers.fillHaloText(hCtx2, '残像', 0, 0, 'rgba(200,220,240,0.05)');
      check('質感第5段階監査: 刻み左右分離・本州の陸色・雪帽の地理季節・ハロー濃度・計測状態',
        portTicks.length >= 5 && airTicks.length >= 5 && !tickOverlap
        && honshuFill.startsWith('rgba(226,216,188')
        && snowCount(-7.2, 110.5, 1) === 0 && snowCount(29, 88, 1) > 0
        && fontPreserved && haloCalls[0] === 'rgba(3,14,24,0.063)'
        && smap2.TERRAIN_REGIONS.length === 129, // 地形・地理残り2026-12-26でケープヨーク東岸jungle追加、デンバー周辺2027-01-01で+4
        `port=${portTicks.length} air=${airTicks.length} overlap=${tickOverlap} honshu=${honshuFill} halo=${haloCalls[0]} snowJava=${snowCount(-7.2, 110.5, 1)} snowHim=${snowCount(29, 88, 1)} font=${fontPreserved} regions=${smap2.TERRAIN_REGIONS.length}`);
    } finally {
      if (prevP22 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevP22;
      smap2.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
} catch (e) { check('保守性2回帰', false, e.stack); }

console.log('[収支単一化] 表示netと実処理増減の特性化');
try {
  const resKeys = world.RESOURCE_TYPES.map((r) => r.key);
  const compareBreakdownToProcess = (st) => {
    const before = new Map(st.bases.map((b) => [b.id,
      Object.fromEntries(resKeys.map((k) => [k, b[k] || 0]))]));
    const shown = new Map(st.bases.map((b) => [b.id, api.getBaseResourceBreakdown(b, st.factions)]));
    api.processBaseIndustryAndRefining(st);
    const mismatches = [];
    st.bases.forEach((b) => {
      resKeys.forEach((k) => {
        const row = shown.get(b.id)[k];
        const delta = (b[k] || 0) - before.get(b.id)[k];
        if (!row || row.produced < 0 || row.consumed < 0 || row.net !== row.produced - row.consumed
          || Math.abs(delta - row.net) > 1e-9) {
          mismatches.push(`${b.id}.${k}: delta=${delta} net=${row?.net} produced=${row?.produced} consumed=${row?.consumed}`);
        }
      });
    });
    return mismatches;
  };
  // 初期状態: 全375拠点・全15物資。民需工場の自動復旧は損傷なしのため発生しない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 初期状態の全375拠点・全15物資で表示net＝実処理増減',
      st.bases.length === EXPECTED_BASE_COUNT && resKeys.length === 15 && mismatches.length === 0,
      mismatches.slice(0, 8).join(' / '));
  }
  // 原料・石炭・屑鉄・工作機械不足と維持消費不足が重なる状態
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      resKeys.forEach((k, j) => { b[k] = (i * 7 + j * 13) % 29; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 在庫不足状態でも全拠点・全物資で表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 備蓄上限到達・上限超過（超過分は廃棄され、在庫は減らない）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      resKeys.forEach((k) => { b[k] = (b.maxStock?.[k] || 0) + (i % 3) * 123; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 備蓄上限・上限超過でも表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 施設損傷（民需工場は全損にして確率的な自動復旧セメント消費を分離する）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      b.industryDamage = Object.fromEntries(Object.entries(b.industry || {})
        .map(([fk, lv]) => [fk, fk === 'civilianFactory' ? lv : Math.ceil(lv / 2)]));
      resKeys.forEach((k, j) => { b[k] = (i * 11 + j * 17) % 211; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 施設損傷・部分稼働でも表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 備蓄上限が明示的に0の物資は産出が格納されず、表示と実処理で一致する
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.maxStock = { ...b.maxStock, iron: 0 };
    b.iron = 0;
    const shown = api.getBaseResourceBreakdown(b, st.factions).iron;
    api.processBaseIndustryAndRefining(st);
    check('収支単一化: 備蓄上限0では鉄鋼産出が格納されず表示と一致',
      shown.produced === 0 && b.iron === 0
      && b.industryStatus.steelWorks.outputText.includes('備蓄上限'),
      `shown=${JSON.stringify(shown)} status=${b.industryStatus.steelWorks.outputText}`);
  }
  // 施設稼働表示は理論産出ではなく実際に格納された量（上限到達時は備蓄上限と表示）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.iron = b.maxStock.iron;
    api.processBaseIndustryAndRefining(st);
    check('収支単一化: 上限到達時の製鉄所表示は格納量基準になる',
      b.industryStatus.steelWorks.outputText.includes('備蓄上限')
      && !b.industryStatus.steelWorks.outputText.includes('鉄鋼+'),
      b.industryStatus.steelWorks.outputText);
  }
  // 民需工場の自動復旧は確率事象として収支表示から意図的に除外される
  // （起きたターンのみセメントを定数分だけ追加消費し、損傷が1減る）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b) => {
      if ((b.industry?.civilianFactory || 0) > 0) { b.industryDamage = { steelWorks: 1 }; b.cement = 1000; }
    });
    const shown = new Map(st.bases.map((b) => [b.id, api.getBaseResourceBreakdown(b, st.factions).cement.net]));
    const before = new Map(st.bases.map((b) => [b.id, b.cement]));
    api.processBaseIndustryAndRefining(st);
    const repaired = st.bases.filter((b) => (b.industry?.civilianFactory || 0) > 0
      && (b.industryDamage?.steelWorks || 0) === 0);
    const ok = st.bases.every((b) => {
      const diff = (b.cement - before.get(b.id)) - shown.get(b.id);
      return diff === 0 || diff === -api.AUTO_REPAIR_CEMENT_COST;
    });
    check('収支単一化: 自動復旧の追加消費は定数分のみで表示除外が明示される',
      ok && repaired.length > 0, `repaired=${repaired.length}`);
  }
  // 表示計算自体は拠点状態を変更しない（在庫・稼働状態・組織率）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const snapshot = () => JSON.stringify(st.bases.map((b) => [
      ...resKeys.map((k) => b[k] || 0), b.industryStatus || null,
      (b.groundUnits || []).map((u) => u.orgPct ?? null)
    ]));
    const before = snapshot();
    st.bases.forEach((b) => api.getBaseResourceBreakdown(b, st.factions));
    check('収支単一化: 収支表示の計算は拠点状態を変更しない', snapshot() === before);
  }
} catch (e) { check('収支単一化回帰', false, e.stack); }
console.log('[収支監査] 2026-12-19監査修正の回帰');
try {
  const mk = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
  { // 石炭不足警告と人造石油×製鉄の競合
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.coal = 0; b.industry = { ...b.industry, coalMine: 0 }; b.prodPerTurn = { ...b.prodPerTurn, coal: 0 }; // 自家炭鉱（筑豊集約）の産出で不足が埋まらないよう止める b.ironOre = 9999; b.scrapIron = 9999;
    const sim = api.simulateBaseIndustry(b, st.factions);
    check('収支監査: 石炭0で製鉄所に石炭不足警告が出る',
      sim.industryStatus.steelWorks.shortageKey === 'coal' && sim.industryStatus.steelWorks.ratio < 1,
      JSON.stringify(sim.industryStatus.steelWorks));
  }
  { // 上限到達時は原料・石炭を廃棄消費しない
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.iron = b.maxStock.iron; b.ammo = b.maxStock.ammo;
    const bd = api.getBaseResourceBreakdown(b, st.factions);
    check('収支監査: 出力上限時は原料・石炭消費が絞られる',
      bd.ironOre.consumed === 0 && bd.scrapIron.consumed === 0,
      `ironOre=${bd.ironOre.consumed} scrap=${bd.scrapIron.consumed} coal=${bd.coal.consumed}`);
  }
  { // 全損施設の表示
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.industryDamage = { militaryFactory: b.industry.militaryFactory, ironMine: 0, steelWorks: b.industry.steelWorks };
    const sim = api.simulateBaseIndustry(b, st.factions);
    check('収支監査: 全損した軍需工場・製鉄所は停止表示で生産枠0',
      sim.industryStatus.militaryFactory.shortageKey === 'damage'
      && sim.industryStatus.militaryFactory.outputText === '停止中'
      && api.getFactoryMaxLines(b) === 0
      && sim.industryStatus.steelWorks.shortageKey === 'damage',
      JSON.stringify(sim.industryStatus.militaryFactory));
    const b2 = st.bases.find((x) => (x.industry?.ironMine || 0) > 0);
    b2.industryDamage = { ironMine: b2.industry.ironMine };
    const sim2 = api.simulateBaseIndustry(b2, st.factions);
    check('収支監査: 全損した一次施設は停止表示になる',
      sim2.industryStatus.ironMine.shortageKey === 'damage' && sim2.industryStatus.ironMine.outputText === '停止中',
      JSON.stringify(sim2.industryStatus.ironMine));
  }
  { // 地上戦中は産業半減、敵・行軍部隊は維持消費に数えない
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    const normal = api.getBaseResourceBreakdown(b, st.factions).iron.produced;
    b.groundBattle = { active: true };
    const battle = api.getBaseResourceBreakdown(b, st.factions).iron.produced;
    check('収支監査: 地上戦中は産業産出が半減する', battle > 0 && battle <= Math.ceil(normal / 2) + 1,
      `normal=${normal} battle=${battle}`);
    const up0 = api.getBaseUpkeepConsumption(b).food;
    b.groundUnits = [...(b.groundUnits || []),
      { owner: 'US', manpower: 100000, marching: null },
      { owner: 'JP', manpower: 100000, marching: { toBaseId: 'kure' } }];
    check('収支監査: 敵部隊・行軍中部隊は所有者の維持消費に数えない',
      api.getBaseUpkeepConsumption(b).food === up0,
      `before=${up0} after=${api.getBaseUpkeepConsumption(b).food}`);
  }
  { // 上限参照の正本と一次産出・上限式の正本化
    check('収支監査: capOfは明示0を0、欠落を無制限と読む',
      api.capOf({ iron: 0 }, 'iron') === 0 && api.capOf({}, 'iron') === 99999);
    const st = mk();
    const ok = st.bases.every((b) => {
      const prim = world.primaryProductionOf(b.industry || {});
      return Object.entries(prim).every(([k, v]) => (b.prodPerTurn?.[k] || 0) === v)
        && JSON.stringify(b.maxStock) === JSON.stringify(world.buildMaxStockOf(b.industry || {}, b.portLv, b.airbaseLv, b.isDockyard));
    });
    check('収支監査: 全375拠点の一次産出・備蓄上限が係数表の正本と一致', ok);
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    const before = JSON.stringify([b.prodPerTurn, b.maxStock]);
    api.recalculateBaseIndustrialCapacity(b);
    check('収支監査: 産業容量の再計算が冪等', JSON.stringify([b.prodPerTurn, b.maxStock]) === before);
  }
  { // 全国集計・参謀警告の鮮度（読込直後でも現在状態で警告）
    const st = mk();
    st.bases.forEach((b) => { delete b.industryStatus; });
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.coal = 0; b.ironOre = 9999; b.scrapIron = 9999; b.industry = { ...b.industry, coalMine: 0 }; b.prodPerTurn = { ...b.prodPerTurn, coal: 0 };
    const summary = api.getNationalLogisticsSummary(st);
    check('収支監査: 全国集計の不足警告は前ターン値でなく現在状態',
      summary.shortageBases.some((sb) => sb.baseId === 'kitakyushu'
        && sb.alerts.some((a) => a.shortageLabel === '石炭不足')),
      JSON.stringify(summary.shortageBases.slice(0, 3)));
  }
  { // 異常値防御
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.industryDamage = { steelWorks: -5 };
    check('収支監査: 負の損傷で実効LvがLvを超えない',
      api.effectiveIndustryLv(b, 'steelWorks') === b.industry.steelWorks);
    b.iron = NaN; b.coal = -100;
    const bd = api.getBaseResourceBreakdown(b, st.factions);
    check('収支監査: NaN・負数在庫でも収支が有限値になる',
      Object.values(bd).every((r) => Number.isFinite(r.produced) && Number.isFinite(r.consumed) && Number.isFinite(r.net)));
  }
  { // 鉄道石炭の初期均衡（大国が慢性的に枯渇しない）
    const st = mk(); const hist = globalThis.SolomonHistorical;
    hist.ensureHistoricalSystems(st);
    const before = Object.fromEntries(Object.entries(st.historical.railStock).map(([k, v]) => [k, v.coal]));
    for (let i = 0; i < 20; i++) hist.processHistoricalSystems?.(st, []);
    const ratios = Object.entries(before).map(([k, v]) => [k, st.historical.railStock[k].coal / Math.max(1, v)]);
    check('収支監査: 鉄道石炭が20ターンで枯渇域へ落ちない',
      ratios.every(([, r]) => r > 0.75), ratios.map(([k, r]) => `${k}=${r.toFixed(2)}`).join(' '));
  }
  { // 貿易校正表が初期実測と一致し、初期補充が固定される
    const st = mk(); const trade = globalThis.SolomonStrategicTrade;
    let ok = true; const detail = [];
    Object.entries(world.TRADE_EXPORT_CAPACITY).forEach(([partner, items]) => {
      Object.entries(items).forEach(([res, cap]) => {
        const domRef = trade.DOMESTIC_DEMAND_REFERENCE[partner]?.[res];
        if (domRef !== undefined && st.bases.some((b) => b.owner === partner)) {
          const dom = Math.round(trade.partnerDomesticDemand(st, partner, res)
            + trade.partnerActualJobDemand(st, partner, res));
          if (Math.abs(dom - domRef) > 1) { ok = false; detail.push(`${partner}.${res} dom ${dom}!=${domRef}`); }
        }
        const ratioRef = trade.INITIAL_OUTPUT_RATIO[partner]?.[res];
        const ratio = trade.partnerOutputEstimate(st, partner, res) / cap;
        if (ratioRef !== undefined && Math.abs(ratio - ratioRef) > 0.01) { ok = false; detail.push(`${partner}.${res} ratio ${ratio.toFixed(3)}!=${ratioRef}`); }
        if (ratioRef === undefined && ratio > 1.01) { ok = false; detail.push(`${partner}.${res} ratio未登録 ${ratio.toFixed(3)}`); }
      });
    });
    check('収支監査: 貿易校正表が初期実測と一致する', ok, detail.join(' / '));
    check('収支監査: 初期貿易補充スナップショット（TH糧食・AU鉄鉱・SU原油）',
      trade.getTradeSupplyPerTurn(st, 'TH', 'food') === 229
      && trade.getTradeSupplyPerTurn(st, 'AU', 'ironOre') === 174
      && trade.getTradeSupplyPerTurn(st, 'SU', 'crudeOil') === 100,
      `TH=${trade.getTradeSupplyPerTurn(st, 'TH', 'food')} AU=${trade.getTradeSupplyPerTurn(st, 'AU', 'ironOre')} SU=${trade.getTradeSupplyPerTurn(st, 'SU', 'crudeOil')}`);
  }
  { // 使用権拠点の不足が地図バッジで漏れない（ソース確認）
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    check('収支監査: 地図の不足・停泊バッジ判定に使用権を含めない',
      !mapSrc.includes('accessOwner === playerSide || Boolean(logi?.isAlliedFaction'));
    const transportSrc = fs.readFileSync(path.join(root, 'game/strategic-transport.js'), 'utf8');
    const groundSrc = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
    check('収支監査: 上限0を無制限と読む旧式が輸送・揚陸系に残っていない',
      !transportSrc.includes('|| 99999') && !groundSrc.includes('|| 99999'));
  }
} catch (e) { check('収支監査回帰', false, e.stack); }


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
  stTodo.factions.JP.activeResearchKeys = ['x', 'y', 'z', 'w', 'v'];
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
  check('スクショ監査: 工業拠点の原料分布警告が出て貿易収支警告は自軍収支の概算明記になる',
    initial.some((i) => i.id === 'industry-distribution')
    && (!initial.some((i) => i.id === 'trade-balance')
      || initial.find((i) => i.id === 'trade-balance').reason.includes('自軍拠点の収支')));
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const commonCss = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
  const stratApp = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('スクショ監査: 地域ジャンプボタン削除・レイヤーバー上部移設・左select共通クラス',
    !stratHtml.includes('theater-bar') && !stratHtml.includes('data-theater')
    && !commonCss.includes('.theater-') && !stratApp.includes('theater-bar')
    && stratHtml.includes('id="layer-bar"') && stratHtml.includes('class="quick-jump-select"'));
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
  check('技術再編: 廃止ノード移行はlegacyGrantsApplied済みでも発動し前提閉包を付与', (() => {
    const f = { unlockedTechs: ['jp_air_1936', 'jp_air_kate_mavis', 'jp_air_1940', 'jp_air_range_agile'], unlockedDoctrines: [], techProgress: { jp_air_ginga: 100 }, activeResearchKeys: ['jp_air_ginga'], legacyGrantsApplied: true, techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'JP', 1944);
    return f.unlockedTechs.includes('jp_wpn_zero_21') && f.unlockedTechs.includes('jp_wpn_betty')
      && f.unlockedTechs.includes('jp_air_range_agile') && !f.unlockedTechs.includes('jp_air_1940')
      && f.techProgress.jp_wpn_p1y === 100 && !('jp_air_ginga' in f.techProgress);
  })());
  check('技術再編: 戦訓倍率圧縮と暗号・対潜の史実逆転是正', (() => {
    const jp = tree.DOCTRINE_TREE_DEFS.JP, us = tree.DOCTRINE_TREE_DEFS.US;
    const maxBonus = Math.max(...[...jp, ...us].flatMap((n) => Object.values(n.bonus || {})));
    const jpTech = Object.fromEntries(tree.TECH_TREE_DEFS.JP.map((n) => [n.key, n]));
    const usTech = Object.fromEntries(tree.TECH_TREE_DEFS.US.map((n) => [n.key, n]));
    return maxBonus <= 1.18
      && jpTech.jp_sci_crypto_2.effect.antiSigintBonus < usTech.us_sci_magic_crypto.effect.antiSigintBonus
      && jpTech.jp_nav_escort_kaibokan.effect.shipAswMul < usTech.us_hedgehog_asw.effect.shipAswMul
      && !jpTech.jp_nav_i201_highspeed.effect.shipAswMul && !usTech.us_balao_fleet_sub.effect.shipAswMul
      && jp.find((n) => n.key === 'jp_doc_asw_convoy').prereq.includes('jp_doc_escort_force_42')
      && usTech.us_sci_qc_sonar && usTech.us_sci_manhattan.effect.nukeUnlocked;
  })());
  check('戦訓拡充: 日米とも1935年・10pt級の序盤戦訓が4件あり前提なし', (() => {
    const early = (defs) => defs.filter((n) => n.minYear <= 1935 && n.costPts <= 10);
    return tree.DOCTRINE_TREE_DEFS.JP.length === 35 && tree.DOCTRINE_TREE_DEFS.US.length === 32
      && early(tree.DOCTRINE_TREE_DEFS.JP).length === 4 && early(tree.DOCTRINE_TREE_DEFS.US).length === 4
      && [...early(tree.DOCTRINE_TREE_DEFS.JP), ...early(tree.DOCTRINE_TREE_DEFS.US)]
        .every((n) => n.costPts === tree.DOCTRINE_BALANCE.earlyCostPts && !(n.prereq || []).length);
  })());
  check('戦訓拡充: キー重複なし・前提実在・循環なし・配置マス重複なし・排他相手実在', (() => {
    for (const side of ['JP', 'US']) {
      const defs = tree.DOCTRINE_TREE_DEFS[side];
      const keys = new Set(defs.map((n) => n.key));
      if (keys.size !== defs.length) return false;
      const cells = new Set(defs.map((n) => `${n.tier}/${n.col}`));
      if (cells.size !== defs.length) return false;
      const byKey = Object.fromEntries(defs.map((n) => [n.key, n]));
      for (const n of defs) {
        if (!(n.prereq || []).every((k) => keys.has(k))) return false;
        if (!(n.mutuallyExclusive || []).every((k) => keys.has(k))) return false;
        if (!(n.costPts > 0) || n.tier < 0 || n.tier > 5 || n.col < 0 || n.col > 7) return false;
        // 循環検出（DFS）
        const seen = new Set(); const stack = [...(n.prereq || [])];
        while (stack.length) {
          const k = stack.pop();
          if (k === n.key) return false;
          if (seen.has(k)) continue;
          seen.add(k); stack.push(...(byKey[k]?.prereq || []));
        }
      }
    }
    return true;
  })());
  check('戦訓拡充: 効果上限（陣形1.18・上陸効率JP1.07/US1.17・掃海JP0.18/US0.45・索敵線上限+2）', (() => {
    const all = [...tree.DOCTRINE_TREE_DEFS.JP, ...tree.DOCTRINE_TREE_DEFS.US];
    const maxBonus = Math.max(...all.flatMap((n) => Object.values(n.bonus || {})));
    const mk = (side) => {
      const f = { unlockedTechs: [], unlockedDoctrines: tree.DOCTRINE_TREE_DEFS[side].map((n) => n.key), techBonuses: {}, doctrine: {} };
      tree.recalculateFactionModifiers(f, side);
      return f;
    };
    const jpF = mk('JP'), usF = mk('US');
    return maxBonus <= tree.DOCTRINE_BALANCE.maxFormationBonus
      && jpF.doctrine.amphibPrep.efficiencyMul === 1.07 && usF.doctrine.amphibPrep.efficiencyMul === 1.17
      && jpF.doctrine.amphibPrep.mineClearProb === 0.18 && usF.doctrine.amphibPrep.mineClearProb === 0.45
      && jpF.doctrine.recon.maxLinesBonus <= 2 && usF.doctrine.recon.maxLinesBonus <= 2
      && jpF.techBonuses.groundDefenseMul === 1.08 && jpF.techBonuses.groundAttackMul === 1.04;
  })());
  check('戦訓拡充: 旧セーブ相当（新規未取得）でも既存取得が壊れず、索敵効果が詳細表示に出る', (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: ['jp_doc_night_torp', 'jp_doc_floatplane_search'], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {} };
    tree.ensureFactionProgression(f, 'JP', 1938);
    tree.recalculateFactionModifiers(f, 'JP');
    const node = tree.DOCTRINE_TREE_DEFS.JP.find((n) => n.key === 'jp_doc_flying_boat_patrol_38');
    const det = tree.getNodeEffectDetails({ ...node, nodeType: 'doctrine' }, 'JP', f);
    const detText = JSON.stringify(det);
    return f.unlockedDoctrines.includes('jp_doc_night_torp')
      && !f.unlockedDoctrines.includes('jp_doc_long_range_gunnery_35')
      && detText.includes('索敵線上限');
  })());
  check('戦訓拡充: AIは安い序盤戦訓から取得する', (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const us = st.factions.US;
    us.doctrinePoints = 10; us.unlockedDoctrines = [];
    tree.advanceFactionResearchAndDoctrine(st, 3);
    return us.unlockedDoctrines.length === 1
      && tree.DOCTRINE_TREE_DEFS.US.find((n) => n.key === us.unlockedDoctrines[0]).costPts === 10;
  })());
  check('戦訓監査: 死に成分なし（前提・基礎値に支配される成分を表示しない）', (() => {
    const byKey = (side, k) => tree.DOCTRINE_TREE_DEFS[side].find((n) => n.key === k);
    return !byKey('JP', 'jp_doc_army_artillery_38').amphibPrep
      && byKey('JP', 'jp_doc_sub_recon_39').bonus.evasionMul > byKey('JP', 'jp_doc_sub_screen').bonus.evasionMul
      && !byKey('JP', 'jp_doc_floatplane_search').recon.floatplaneSearch
      && !byKey('US', 'us_doc_shadow_contact').recon.detectionMul
      && !byKey('US', 'us_doc_amphib_fire').amphibPrep.allowedRoles
      && !byKey('JP', 'jp_doc_amphib_support').amphibPrep.suppressHours;
  })());
  check('戦訓監査: 旧セーブの排他両取得是正・欠落時一括付与なし・異常ポイント正規化', (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: ['jp_doc_big_gun_decisive', 'jp_doc_carrier_mass', 'unknown_key', 'jp_doc_big_gun_decisive'], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {}, doctrinePoints: NaN };
    tree.ensureFactionProgression(f, 'JP', 1944);
    const g = { unlockedTechs: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {} };
    tree.ensureFactionProgression(g, 'JP', 1944);
    return f.unlockedDoctrines.length === 1 && f.doctrinePoints === 30 && g.unlockedDoctrines.length === 0;
  })());
  check('戦訓監査: AIは節目戦訓へ貯蓄し安い戦訓で割り込まない', (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'US');
    st.eraYear = 1943;
    const jp = st.factions.JP;
    jp.unlockedDoctrines = ['jp_doc_asw_listening_35', 'jp_doc_escort_force_42'];
    jp.doctrinePoints = 50; // 海上護衛総司令部75ptへ貯蓄中（安い未取得があっても買わない）
    tree.advanceFactionResearchAndDoctrine(st, 3);
    const saved = jp.unlockedDoctrines.length === 2 && jp.doctrinePoints > 50;
    jp.doctrinePoints = 80;
    tree.advanceFactionResearchAndDoctrine(st, 3);
    return saved && jp.unlockedDoctrines.includes('jp_doc_asw_convoy');
  })());
  const stG = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const batavia = stG.bases.find((b) => b.id === 'jakarta');
  const beforeEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || u.manpower || 0), 0);
  stG.eraYear = 1941; stG.eraMonth = 12;
  globalThis.SolomonHistorical.processGarrisonGrowth(stG, []);
  const smoothedEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  for (let i = 0; i < 40; i++) globalThis.SolomonHistorical.processGarrisonGrowth(stG, []);
  const afterEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  const bandungEst = (stG.bases.find((b) => b.id === 'bandung').groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  check('守備成長: jakartaは平滑化しつつ15,000を超えず到達する',
    smoothedEst > beforeEst && smoothedEst < 15000 && afterEst <= 15000 && afterEst + bandungEst >= 13000, // バンドン分割で初期6,600+2,500
    `${beforeEst}->${smoothedEst}->${afterEst}`);
  const sing = stG.bases.find((b) => b.id === 'singapore');
  check('守備成長: 前進派遣が編成ジョブ経由で開始される',
    (stG.facilityQueue || []).some((q) => q.kind === 'unitFormation' && q.baseId === 'singapore')
    || Boolean(stG.historical.garrisonDispatchDone && Object.keys(stG.historical.garrisonDispatchDone).length),
    JSON.stringify(stG.historical.garrisonDispatchDone));

  // --- 監査修正回帰 ---
  const hist = globalThis.SolomonHistorical;
  check('監査: TH守備第一段階は1940-10', JSON.stringify(hist.GARRISON_GROWTH.TH[0]) === JSON.stringify([1940, 10, 1.35]),
    JSON.stringify(hist.GARRISON_GROWTH.TH[0]));
  check('監査: FR研究枠表示は1', world.STRATEGIC_FACTION_PROFILES.FR.researchSlots === 1);
  // 守備倍率・役割配分・条件連動（2026-12-16調整）
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1941; st.eraMonth = 12;
    // 未開戦1941年12月: 米国は条件連動で2.8倍上限（開戦後は経過で追いつく）
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(st, []);
    const estBy = {};
    st.bases.forEach((b) => (b.groundUnits || []).forEach((u) => {
      estBy[u.owner] = (estBy[u.owner] || 0) + (u.establishment || u.manpower || 0);
    }));
    const baseEst = (id) => (st.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0);
    check('守備倍率: 1941年12月定員が設計目標帯に入る',
      estBy.NL >= 45000 && estBy.NL <= 55000 && estBy.FR >= 38000 && estBy.FR <= 45000
      && estBy.TH >= 30000 && estBy.TH <= 36000 && estBy.UK >= 150000 && estBy.UK <= 175000
      && estBy.AU >= 55000 && estBy.AU <= 70000 && estBy.US >= 40000 && estBy.US <= 75000 /* アメリカ本土10件（2026-12-25）＋デンバー・エルパソ守備定員分で上限を引き上げ（2027-01-01） */,
      JSON.stringify(estBy));
    check('守備配分: 首都集中を緩め油田・前線へ寄せる',
      baseEst('jakarta') <= 15000 && baseEst('batavia') + baseEst('bintan') >= 2500 && baseEst('bangkok') <= 14000
      && baseEst('hat_yai') + baseEst('songkhla') + baseEst('prachuap') + baseEst('chumphon') >= 1500 && baseEst('singapore') >= 5500 && baseEst('manila') + baseEst('clark') + baseEst('lingayen') >= 5500,
      JSON.stringify({ jakarta: baseEst('jakarta'), palembang: baseEst('batavia'), bangkok: baseEst('bangkok'), hatYai: baseEst('hat_yai'), singapore: baseEst('singapore'), manila: baseEst('manila') }));
    // 条件連動: 交戦中は追加動員、仏印は1940年6月以降無効
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stWar.eraYear = 1941; stWar.eraMonth = 12;
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'NL', { war: true, alignment: 'hostile' }); globalThis.SolomonHistorical.setPair(stWar, 'JP', 'FR', { war: true, alignment: 'hostile' });
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stWar, []);
    const warEst = (id) => (stWar.bases.find((b) => b.id === id).groundUnits || [])
      .filter((u) => u.owner !== 'JP').reduce((a, u) => a + (u.establishment || 0), 0);
    check('守備条件連動: 交戦で追加動員し仏印は補給途絶で増えない',
      warEst('soerabaja') > baseEst('soerabaja') && warEst('saigon') === baseEst('saigon'),
      JSON.stringify({ soerabaja: [baseEst('soerabaja'), warEst('soerabaja')], saigon: [baseEst('saigon'), warEst('saigon')] }));
    // 監査: 条件連動の失効で定員がラチェットしない（仏印1940年6月以降）
    const stFr = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stFr.eraYear = 1940; stFr.eraMonth = 5;
    globalThis.SolomonHistorical.setPair(stFr, 'DE', 'FR', { war: true, alignment: 'hostile' });
    if (stFr.historical.mobilization.FR) stFr.historical.mobilization.FR.level = 3;
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stFr, []);
    const frEst = (st) => ['saigon', 'phnom_penh'].reduce((sum, id) => sum + (st.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0), 0);
    const frBefore = frEst(stFr);
    stFr.eraYear = 1941; stFr.eraMonth = 12;
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stFr, []);
    check('監査: 仏印定員は補給途絶後に条件連動分が残らない',
      frEst(stFr) <= baseEst('saigon') + baseEst('phnom_penh') + 1 && frBefore > 9000,
      JSON.stringify({ frBefore, frAfter: frEst(stFr), peace: baseEst('saigon') + baseEst('phnom_penh') }));
    check('監査: 条件連動は上限10%・ソ連成長は1945年増強',
      hist.GARRISON_BALANCE.maxConditionBonus === 0.10
      && JSON.stringify(hist.GARRISON_GROWTH.SU) === JSON.stringify([[1938, 7, 1.15], [1939, 9, 1.3], [1941, 6, 1.45], [1943, 1, 1.55], [1945, 1, 2.1], [1945, 5, 2.6]]),
      JSON.stringify(hist.GARRISON_BALANCE.maxConditionBonus));
    const inv = globalThis.SolomonStrategicAI.INVASION_BALANCE;
    check('侵攻比率: 派遣上限拡大と本土ゲート維持',
      inv.maxEmbark.from1940 === 20000 && inv.maxEmbark.from1942 === 26000
      && inv.requiredRatio.fortified === 1.5 && inv.requiredRatioFloor.fortified === 1.2
      && inv.homelandRatio === 1.7 && inv.homelandMinYear === 1944,
      JSON.stringify(inv));
  })();
  // 陸軍総量の史実規模化（英印軍・満州国軍・ソ連極東軍）と艦艇5隻（2026-12-17）
  (() => {
    const bal = hist.GARRISON_BALANCE;
    check('英印軍: インド後方は志願軍拡大倍率・正面はUK一般倍率で分離',
      bal.indiaBases.length === 15 /* 拠点追加第2段階でパトナ追加 */ && bal.indiaGrowth[bal.indiaGrowth.length - 1][2] === 7.0
      && hist.GARRISON_GROWTH.UK[hist.GARRISON_GROWTH.UK.length - 1][2] === 2.2
      && bal.unitCapBySide.UK === 26000 && bal.unitCapBySide.SU === 28000);
    check('満州国軍: 1940年徴兵開始を軸に段階成長する',
      JSON.stringify(hist.GARRISON_GROWTH.MAN) === JSON.stringify([[1937, 7, 1.15], [1940, 4, 1.5], [1941, 12, 1.8], [1943, 1, 2.15], [1945, 1, 2.0]]));
    const disp = hist.FORWARD_DISPATCH;
    const count = (side, minYear) => disp.filter((d) => d[2] === side && d[0] >= minYear).length;
    check('増勢派遣: 英印軍師団新編・満州国軍・ソ連東送の編成派遣が登録されている',
      disp.filter((d) => d[2] === 'UK' && bal.indiaBases.includes(d[3])).length === 8
      && count('MAN', 1940) === 6 && disp.filter((d) => d[2] === 'SU' && d[0] === 1945).length === 3);
    // 1945年1月の定員骨格: インド後方は大きく、シンガポール正面は上陸成立帯に留まる
    const st45 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st45.eraYear = 1945; st45.eraMonth = 1;
    for (let i = 0; i < 80; i++) hist.processGarrisonGrowth(st45, []);
    const estAt = (id) => (st45.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0);
    const indiaEst = bal.indiaBases.reduce((a, id) => a + estAt(id), 0);
    check('英印軍: 1945年インド後方定員が骨格規模へ届き正面は過大でない',
      indiaEst >= 200000 && indiaEst <= 260000 && estAt('singapore') <= 12000 && estAt('rangoon') <= 11000,
      JSON.stringify({ indiaEst, singapore: estAt('singapore'), rangoon: estAt('rangoon') }));
    // 増員は無原資でない: 補充で人的資源プールが減り装備充足が希釈される
    const stFill = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stFill.eraYear = 1943; stFill.eraMonth = 6; stFill.historical.mobilization.UK.level = 2;
    const poolBefore = stFill.historical.mobilization.UK.manpower;
    for (let i = 0; i < 60; i++) { hist.processGarrisonGrowth(stFill, []); hist.processGroundReplenishment(stFill, []); }
    const delhiInf = stFill.bases.find((b) => b.id === 'delhi').groundUnits
      .filter((u) => u.category === 'infantry').sort((a, b) => b.manpower - a.manpower)[0];
    check('英印軍: 増員は人的資源を消費し装備充足が希釈される（無原資生成でない）',
      stFill.historical.mobilization.UK.manpower < poolBefore && delhiInf.manpower > 10000
      && (delhiInf.equipmentFill || 1) < 0.82,
      JSON.stringify({ pool: [poolBefore, Math.round(stFill.historical.mobilization.UK.manpower)], men: Math.round(delhiInf.manpower), fill: delhiInf.equipmentFill }));
    // ソ連: 対独戦中は1.3上限で頭打ち、1945年5月解放後は東送で厚くなる
    const stSu = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stSu.historical.flags = { ...(stSu.historical.flags || {}), pacificWar: true };
    stSu.eraYear = 1943; stSu.eraMonth = 6;
    const suCapped = hist.conditionalGarrisonFactor(stSu, 'SU', 2.6);
    stSu.eraYear = 1945; stSu.eraMonth = 6;
    const suReleased = hist.conditionalGarrisonFactor(stSu, 'SU', 2.6);
    check('ソ連極東軍: 対独戦中は頭打ち・1945年5月以降に解放される',
      suCapped === 1.3 && suReleased === 2.6 && hist.suFarEastCapMul(stSu) === 1,
      JSON.stringify({ suCapped, suReleased }));
    // 艦艇5隻: 1935年1月1日の実在・配備に基づく初期配置と解禁年
    const st35 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const placed = st35.fleets.flatMap((f) => f.ships.map((s) => ({ name: s.name, classKey: s.classKey, baseId: f.dockedBaseId })));
    const has = (name, baseId) => placed.some((s) => s.name === name && s.baseId === baseId);
    check('艦艇: 夕張は横須賀警備隊・デ・ゼーヴェン・プロヴィンシェンはスラバヤに初期配置',
      has('夕張', 'yokosuka') && has('デ・ゼーヴェン・プロヴィンシェン', 'soerabaja'));
    check('艦艇: イーグル・ベアルン・レンジャーは1935年1月に太平洋初期配置なし',
      !placed.some((s) => ['uk_eagle_cv', 'bearn_cv', 'ranger_cv'].includes(s.classKey)));
    const rangerQ = (st35.buildQueue || []).filter((q) => q.classKey === 'ranger_cv');
    check('艦艇: レンジャーは1935年4月サンディエゴ到着を建造キューで表し二重建造不可',
      rangerQ.length === 1 && rangerQ[0].baseId === 'san_diego' && rangerQ[0].daysLeft === 104
      && !world.getAvailableBuildCatalog(st35, 'US').some((c) => c.classKey === 'ranger_cv'));
    const ships = globalThis.SolomonShips.SHIP_CLASSES;
    check('艦艇: イーグル建造解禁1937年・識別掲載1935年、ベアルンは1945年輸送艦のまま',
      ships.uk_eagle_cv.build.minYear === 1937 && ships.uk_eagle_cv.build.catalogYear === 1935
      && ships.bearn_cv.build.minYear === 1945
      && !world.getAvailableBuildCatalog(st35, 'UK').some((c) => c.classKey === 'uk_eagle_cv'));
    st35.eraYear = 1937;
    check('艦艇: イーグルは1937年に建造（極東再派遣）可能になる',
      world.getAvailableBuildCatalog(st35, 'UK').some((c) => c.classKey === 'uk_eagle_cv'));
  })();
  // 分割合併保存
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => b.id === 'jakarta');
    base.groundUnits.forEach((u) => { u.garrisonBaseEst = u.establishment || u.manpower || 0; u.skilledInvested = 1000; });
    const u0 = base.groundUnits[0];
    u0.abstractEquipment = { bofors_40mm: 5 };
    u0.equipment = { ...(u0.equipment || {}), bofors_40mm: 10 };
    const sum = (units, k) => units.reduce((a, u) => a + (u[k] || 0), 0);
    const before = { est: sum(base.groundUnits, 'garrisonBaseEst'), skilled: sum(base.groundUnits, 'skilledInvested') };
    const split = globalThis.SolomonGround.splitUnitByBranch(base, u0.id);
    const afterSplit = { est: sum(base.groundUnits, 'garrisonBaseEst'), skilled: sum(base.groundUnits, 'skilledInvested') };
    check('監査: 分割でgarrisonBaseEst/skilledInvested按分保存',
      Math.abs(before.est - afterSplit.est) <= base.groundUnits.length
      && Math.abs(before.skilled - afterSplit.skilled) <= base.groundUnits.length,
      JSON.stringify({ before, afterSplit, split: Boolean(split) }));
    const units = base.groundUnits.filter((u) => u.owner === 'NL');
    if (units.length >= 2) {
      units[1].category = units[0].category;
      units[1].garrisonGrowth = 123;
      const estBefore = sum(units, 'garrisonBaseEst');
      const r = hist.mergeGroundUnits(st, base.id, units[0].id);
      check('監査: 合併でgarrisonBaseEst比例保存・garrisonGrowth移行',
        r.ok && Math.abs(sum(base.groundUnits.filter((u) => u.owner === 'NL'), 'garrisonBaseEst') - estBefore) <= 2
        && (units[0].garrisonGrowth || 0) > 0, JSON.stringify({ r, estBefore, estAfter: sum(base.groundUnits.filter((u) => u.owner === 'NL'), 'garrisonBaseEst'), growth: units[0].garrisonGrowth }));
    }
  })();
  // 敵同居延期
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => b.id === 'jakarta');
    st.eraYear = 1941; st.eraMonth = 12;
    const est0 = base.groundUnits.reduce((a, u) => a + (u.establishment || 0), 0);
    globalThis.SolomonHistorical.setPair(st, 'JP', 'NL', { war: true, alignment: 'hostile' });
    base.groundUnits.push({ id: 'enemy_probe', name: '敵部隊', owner: 'JP', category: 'infantry', manpower: 500, orgPct: 100, equipment: {} });
    hist.processGarrisonGrowth(st, []);
    const est1 = base.groundUnits.filter((u) => u.owner === 'NL').reduce((a, u) => a + (u.establishment || 0), 0);
    check('監査: 敵同居で守備成長延期', est1 === est0, `${est0}->${est1}`);
  })();
  // 抽象装備: 未解禁・候補なし上限・返納分離
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tpl = { manpower: 6000, equipment: { artillery: 24, armor: 12 } };
    const r = hist.resolveFormationEquipment(st, 'NL', tpl);
    const abstractKeys = Object.keys(r.equipmentAbstract || {});
    const groundTypes = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    const lockedGranted = abstractKeys.filter((k) => {
      const req = groundTypes[k]?.build?.reqTech;
      return req && !(st.factions.NL?.unlockedTechs || []).includes(req);
    });
    check('監査: 未解禁兵器を抽象給付しない', lockedGranted.length === 0, lockedGranted.join(','));
    const pool = stock.getFactionStockpile(st, 'NL');
    const beforePool = JSON.stringify(pool.weapons);
    hist.returnEquipmentToPool(st, 'NL', r.equipment, 1, r.equipmentAbstract);
    const returned = Object.entries(pool.weapons).reduce((a, [k, v]) => a + v - (JSON.parse(beforePool)[k] || 0), 0);
    const realTotal = Object.entries(r.equipment).reduce((a, [k, v]) => a + v - (r.equipmentAbstract[k] || 0), 0);
    check('監査: 返納は実プール分のみ（抽象分は実在庫化しない）', returned === realTotal, `${returned} vs real ${realTotal}`);
  })();
  // LEGACY一度だけ
  (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'US', 1944);
    f.unlockedTechs.push('us_air_navy_priority');
    tree.ensureFactionProgression(f, 'US', 1944);
    check('監査: LEGACY無料カスケード停止（移行後研究で後継が無料解禁されない）',
      !f.unlockedTechs.includes('us_wpn_f6f5'), f.unlockedTechs.join(','));
  })();
  // 研究繰越: 次ターン新規のみ・失効
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const f = st.factions.JP;
    tree.ensureFactionProgression(f, 'JP', 1935);
    f.researchCarryQueue = [{ days: 20, forTurn: (st.currentTurn || 1) + 1, slot: 0 }, { days: 99, forTurn: 1, slot: 1 }];
    tree.ensureFactionProgression(f, 'JP', 1935);
    check('監査: 繰越セーブ正規化（上限30・不正除去）',
      f.researchCarryQueue.every((e) => e.days <= 30), JSON.stringify(f.researchCarryQueue));
  })();
  // 中国予約/納入分離
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const cnBase = st.bases.find((b) => b.owner === 'CN' && (b.industry?.militaryFactory || 0) > 0)
      || st.bases.find((b) => b.owner === 'CN');
    cnBase.industry = { ...(cnBase.industry || {}), militaryFactory: Math.max(2, cnBase.industry?.militaryFactory || 0) };
    ['aluminum', 'iron', 'avgas', 'ammo', 'diesel'].forEach((k) => { cnBase[k] = 9999; });
    const cat = world.getAvailableGroundCatalog(st, 'CN').filter((c) => c.procurement?.totalCap);
    if (cat.length) {
      const entry = cat[0];
      const r = stock.startFactoryProduction(st, cnBase, 'ground', entry.weaponKey, 'CN');
      const cp = st.chinaProcurement;
      check('監査: 中国生産は予約計上し納入と分離',
        !r.ok || ((cp.reservedByKey[entry.weaponKey] || 0) === r.job.lotSize
          && !(cp.deliveredByKey[entry.weaponKey] > 0 && r.job.lotSize > 0 && cp.deliveredByKey[entry.weaponKey] === r.job.lotSize && !cp.reservedByKey[entry.weaponKey])),
        JSON.stringify({ ok: r.ok, reserved: cp?.reservedByKey, delivered: cp?.deliveredByKey }));
    } else check('監査: 中国生産は予約計上し納入と分離', true, '候補なし');
  })();
  // セーブ旧形式正規化
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.factoryQueue = [{ baseId: 'tokyo', itemKey: 'zero_21', lotSize: 'x' }, null, { foo: 1 }];
    st.stockpileBySide = { US: { aircraft: { f4f4: -3, pby_5: 5.7, undefined: 12 }, weapons: null } };
    const raw = api.exportStrategicSaveData(st);
    const back = api.importStrategicSaveData(raw);
    check('監査: 旧セーブ工場ジョブ・全陣営プール正規化',
      back.factoryQueue.length === 1 && back.factoryQueue[0].owner === 'JP' && back.factoryQueue[0].lotSize > 0
      && back.stockpileBySide.US.aircraft.pby_5 === 5 && !back.stockpileBySide.US.aircraft.undefined && !back.stockpileBySide.US.aircraft.f4f4,
      JSON.stringify({ q: back.factoryQueue, pool: back.stockpileBySide.US }));
  })();
  // 研究候補0警告抑制
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.ensureFactionProgression(st.factions.JP, 'JP', 1935);
    st.factions.JP.activeResearchKeys = [];
    st.factions.JP.unlockedTechs = ['__all__'];
    // 全ノード解禁相当にする
    const tabs = globalThis.SolomonTechTree.TREE_TABS.map((t) => t.key);
    const all = tabs.flatMap((t) => api.getTreeNodesByTab('JP', t).map((n) => n.key));
    st.factions.JP.unlockedTechs = all;
    st.factions.JP.unlockedDoctrines = all;
    const items = globalThis.SolomonStrategicUI.buildStaffTodoItems(st);
    check('監査: 研究候補0で枠空き警告抑制', !items.some((i) => i.id === 'research-free'),
      JSON.stringify(items.map((i) => i.id)));
  })();
  // 派遣期限・プレイヤー自動消費なし（ログ通知）
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const logs = [];
    st.eraYear = 1943; st.eraMonth = 6; // シンガポール派遣期限(1941-12+18ヶ月)超過後
    hist.processGarrisonGrowth(st, logs);
    const singJobs = (st.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.baseId === 'singapore' && q.owner === 'JP');
    check('監査: プレイヤー陣営へ前進派遣を自動編成しない', singJobs.length === 0,
      JSON.stringify(st.historical.garrisonDispatchDone));
  })();
} catch (e) { check('生産統一・研究・守備回帰', false, e.stack); }


// 英国オフマップ化（A案）回帰
try {
  const ai = globalThis.SolomonStrategicAI, econ = globalThis.SolomonStrategicEconomy,
    stock = globalThis.SolomonStrategicStockpile;
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const sg = st.bases.find((b) => b.id === 'singapore');
    check('英オフマップ: 東洋造船所で主力艦建造不可・小艦艇可',
      econ.startShipConstruction(st, sg, 'uk_county_kent_ca').ok === false
      && econ.startShipConstruction(st, sg, 'uk_insect_gunboat').ok === true);
    check('英オフマップ: 現地工場は航空機・重装備不可、軽装備可',
      stock.startFactoryProduction(st, sg, 'aircraft', 'westland_wapiti', 'UK').ok === false
      && stock.startFactoryProduction(st, sg, 'ground', 'uk_18pdr', 'UK').ok === false
      && stock.startFactoryProduction(st, sg, 'ground', 'uk_lee_enfield_set', 'UK').ok === true);
    const allocAt = (y, m) => { st.eraYear = y; st.eraMonth = m; return ai.ukOffmapEra(st).alloc; };
    check('英オフマップ: 欧州情勢で東洋配分率が細り独降伏で回復',
      allocAt(1940, 7) < allocAt(1939, 10) && allocAt(1940, 7) < allocAt(1941, 7)
      && allocAt(1945, 6) > allocAt(1944, 1));
  })();
  (() => {
    // シンガポール・香港陥落後も本土枠→輸送→トリンコマリー到着が続く
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    ['singapore', 'hong_kong'].forEach((id) => { st.bases.find((b) => b.id === id).owner = 'JP'; });
    const entry = world.getAvailableGroundCatalog(st, 'UK').find((c) => c.weaponKey === 'uk_25pdr');
    const ordered = ai.startUkOffmapJob(st, 'ground', entry);
    for (let i = 0; i < 60; i++) ai.processUkOffmap(st, [], 3);
    check('英オフマップ: 星港陥落後も重装備が到着しプールへ入る',
      ordered.ok && (st.stockpileBySide?.UK?.weapons?.uk_25pdr || 0) === entry.lotSize
      && st.ukOffmap.totals.ground === entry.lotSize && st.ukOffmap.queue.length === 0,
      JSON.stringify({ pool: st.stockpileBySide?.UK, totals: st.ukOffmap.totals }));
    // 船腹ゼロでは輸送が止まる（消滅しない）
    st.historical.shipping.UK.cargo = 0;
    const airEntry = world.getAvailableAircraftCatalog(st, 'UK').find((c) => c.airKey === 'uk_buffalo_1');
    ai.startUkOffmapJob(st, 'aircraft', airEntry);
    for (let i = 0; i < 40; i++) ai.processUkOffmap(st, [], 3);
    check('英オフマップ: 船腹ゼロで輸送待機し到着しない',
      st.ukOffmap.queue.length === 1 && st.ukOffmap.queue[0].phase === 'transit'
      && st.ukOffmap.queue[0].waitingShipping === true && st.ukOffmap.totals.aircraft === 0,
      JSON.stringify(st.ukOffmap.queue));
  })();
  (() => {
    // 旧セーブ移行: 東洋で建造中だった主力艦・航空機は本土枠へ引き継ぐ
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.buildQueue.push({ id: 'legacy1', baseId: 'singapore', owner: 'UK', classKey: 'uk_county_kent_ca', shipName: '旧巡', daysLeft: 100, totalDays: 520 });
    st.factoryQueue.push({ id: 'legacy2', baseId: 'singapore', owner: 'UK', kind: 'aircraft', itemKey: 'uk_osprey', itemName: 'オスプレイ', lotSize: 12, daysLeft: 10, totalDays: 24 });
    ai.ensureUkOffmap(st);
    const raw = econ.exportStrategicSaveData(st);
    const back = econ.importStrategicSaveData(raw);
    check('英オフマップ: 旧セーブ移行とセーブ往復',
      st.ukOffmap.queue.length === 2 && !st.buildQueue.some((q) => q.owner === 'UK')
      && back.ukOffmap.queue.length === 2,
      JSON.stringify({ q: st.ukOffmap.queue.map((j) => j.kind), back: back.ukOffmap?.queue?.length }));
    delete back.ukOffmap;
    check('英オフマップ: フィールド欠落旧セーブでも要約が動く',
      Boolean(ai.ukOffmapSummary(back).eraLabel));
  })();
  (() => {
    // 監査回帰: 輸送容量不足でも永久停止しない（部分輸送）・未知キー除去・発注検証
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    const airEntry = world.getAvailableAircraftCatalog(st, 'UK').find((c) => c.airKey === 'uk_buffalo_1');
    const ordered = ai.startUkOffmapJob(st, 'aircraft', airEntry);
    st.historical.shipping.UK.cargo = 2000000; // 同時容量4,080t < ロット10,800t
    for (let i = 0; i < 120; i++) ai.processUkOffmap(st, [], 3);
    const job = st.ukOffmap.queue[0];
    check('英オフマップ監査: 容量不足ロットが部分輸送で進む（デッドロックなし）',
      ordered.ok && (!job || job.daysLeft < (job.transitTotalDays || 999)),
      JSON.stringify(job));
    st.ukOffmap.queue.push({ id: 'bad1', kind: 'aircraft', itemKey: 'nonexistent_xyz', lotSize: 6, phase: 'transit', daysLeft: 0 });
    st.ukOffmap.queue.push({ id: job?.id || 'dup', kind: 'ground', itemKey: 'uk_lee_enfield_set', lotSize: 4, phase: 'transit', daysLeft: 0 });
    ai.ensureUkOffmap(st);
    check('英オフマップ監査: 未知キー・軽装備ジョブを除去しプールを汚さない',
      !st.ukOffmap.queue.some((j) => j.itemKey === 'nonexistent_xyz' || j.itemKey === 'uk_lee_enfield_set')
      && !(st.stockpileBySide?.UK?.aircraft?.nonexistent_xyz),
      JSON.stringify(st.ukOffmap.queue.map((j) => j.itemKey)));
    const st35 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    check('英オフマップ監査: 将来機種・未知艦級・現地小艦艇の本土枠発注を拒否',
      ai.startUkOffmapJob(st35, 'aircraft', { airKey: 'uk_seafire_l3', lotSize: 12, buildDays: 24 }).ok === false
      && ai.startUkOffmapJob(st35, 'ship', { classKey: 'nope_bb', buildDays: 100 }).ok === false
      && ai.startUkOffmapJob(st35, 'ship', { classKey: 'uk_insect_gunboat', buildDays: 60 }).ok === false);
    const sg = st.bases.find((b) => b.id === 'singapore');
    st.eraYear = 1944;
    check('英オフマップ監査: モニターはPB分類でも現地建造不可',
      econ.startShipConstruction(st, sg, 'uk_roberts_monitor').ok === false
      && ai.isUkLocalShipClass('uk_roberts_monitor') === false
      && ai.isUkLocalShipClass('uk_insect_gunboat') === true);
    const stEta = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stEta.eraYear = 1942; stEta.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(stEta);
    ai.startUkOffmapJob(stEta, 'aircraft', world.getAvailableAircraftCatalog(stEta, 'UK').find((c) => c.airKey === 'uk_buffalo_1'));
    stEta.historical.shipping.UK.cargo = 0;
    for (let i = 0; i < 40; i++) ai.processUkOffmap(stEta, [], 3);
    check('英オフマップ監査: 船腹ゼロ時のETAは目安なし（null）',
      ai.ukOffmapSummary(stEta).queue[0]?.etaDays === null,
      JSON.stringify(ai.ukOffmapSummary(stEta).queue));
    const stPort = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    check('英オフマップ監査: 1942年4月前はシンガポール、後はトリンコマリーが到着港',
      ai.ukOffmapArrivalPort(stPort)?.id === 'singapore'
      && (stPort.eraYear = 1942, stPort.eraMonth = 6, ai.ukOffmapArrivalPort(stPort)?.id === 'trincomalee'));
  })();
  (() => {
    // 資材原資（2026-12-18）: 発注で原資を消費し、不足時は労働力も引かずに拒否する
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const entry = world.getAvailableGroundCatalog(st, 'UK').find((c) => c.weaponKey === 'uk_25pdr');
    const cost = ai.ukOffmapOrderCost('ground', entry, entry.lotSize);
    const before = { ...st.ukOffmap.stock };
    const skilled0 = st.historical.mobilization.UK.skilled;
    const ordered = ai.startUkOffmapJob(st, 'ground', entry);
    check('英原資: 発注で鉄鋼・弾薬・工作機械を原資プールから消費',
      ordered.ok && cost.iron > 0 && cost.machineTools === 5
      && st.ukOffmap.stock.iron === before.iron - cost.iron
      && st.ukOffmap.stock.ammo === before.ammo - cost.ammo
      && st.ukOffmap.stock.machineTools === before.machineTools - cost.machineTools
      && ordered.job.paidCost.iron === cost.iron,
      JSON.stringify({ cost, before, after: st.ukOffmap.stock }));
    st.ukOffmap.stock.iron = 0;
    st.ukOffmap.queue = []; // 枠満杯でなく原資不足で落ちることを見る
    const skilled1 = st.historical.mobilization.UK.skilled;
    const denied = ai.startUkOffmapJob(st, 'ground', entry);
    check('英原資: 原資不足は発注不可で労働力・在庫を引かない',
      denied.ok === false && denied.reason.includes('鉄鋼') && !denied.reason.includes('iron')
      && st.historical.mobilization.UK.skilled === skilled1 && skilled1 < skilled0
      && st.ukOffmap.queue.length === 0,
      JSON.stringify(denied));
    // 補充はターンに1回だけ。船腹ゼロでも下限70%で補充される
    st.ukOffmap.stock = { iron: 0, aluminum: 0, ammo: 0, machineTools: 0 };
    st.historical.shipping.UK.cargo = 0;
    st.currentTurn = 500;
    ai.processUkOffmap(st, [], 3);
    const once = { ...st.ukOffmap.stock };
    ai.processUkOffmap(st, [], 3);
    check('英原資: 補充は1ターン1回・船腹ゼロでも下限補充',
      once.iron > 0 && st.ukOffmap.stock.iron === once.iron
      && Math.abs(once.iron - 32 * 0.7) < 0.01,
      JSON.stringify(once));
    // 旧セーブ補完・異常値クランプ・要約の帯表示
    delete st.ukOffmap.stock;
    ai.ensureUkOffmap(st);
    const filled = st.ukOffmap.stock.iron === Math.round(ai.UK_OFFMAP.stockCap.iron * ai.UK_OFFMAP.initialStockRatio);
    st.ukOffmap.stock.iron = 999999; st.ukOffmap.stock.ammo = -5;
    ai.ensureUkOffmap(st);
    const summary = ai.ukOffmapSummary(st);
    check('英原資: 旧セーブは初期比率で補完し異常値をクランプ、要約に帯表示',
      filled && st.ukOffmap.stock.iron === ai.UK_OFFMAP.stockCap.iron
      && st.ukOffmap.stock.ammo === 0 && summary.resourceBand.iron === '潤沢'
      && summary.resourceBand.ammo === '枯渇' && summary.supplyRates.iron > 0,
      JSON.stringify(summary.resourceBand));
  })();
  (() => {
    // 統合勘定: 英国商船の鉄鋼は拠点でなく原資プールから引き、取消でプールへ戻る
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const yard = st.bases.find((b) => b.owner === 'UK' && b.isDockyard && (b.portLv || 0) >= 4);
    yard.cement = 5000; yard.heavyOil = 5000; yard.machineTools = 500;
    const baseIron0 = yard.iron, poolIron0 = st.ukOffmap.stock.iron;
    const r = econ.startMerchantConstruction(st, yard, 'merchantCargo');
    check('英原資: 商船鉄鋼は原資プール払いで拠点鉄鋼は不変',
      r.ok && yard.iron === baseIron0 && st.ukOffmap.stock.iron === poolIron0 - r.spec.cost.iron
      && r.job.paidUkOffmapIron === r.spec.cost.iron,
      JSON.stringify({ r: r.ok, reason: r.reason, baseIron0, yardIron: yard.iron }));
    const poolAfterOrder = st.ukOffmap.stock.iron;
    const cancelled = econ.cancelMerchantConstruction(st, r.job.id);
    check('英原資: 商船取消の鉄鋼返還は原資プールへ戻る',
      cancelled.ok && st.ukOffmap.stock.iron > poolAfterOrder && yard.iron === baseIron0,
      JSON.stringify({ cancelled: cancelled.ok, poolAfterOrder, pool: st.ukOffmap.stock.iron }));
    st.ukOffmap.stock.iron = 0;
    const denied = econ.startMerchantConstruction(st, yard, 'merchantCargo');
    check('英原資: 原資枯渇では英国商船も起工できない',
      denied.ok === false && denied.reason.includes('鉄鋼'), JSON.stringify(denied));
  })();
  (() => {
    // 統合勘定: 英国供与は原資の工作機械も引くため、枯渇時は供与元になれない
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const pools = globalThis.SolomonStrategicTrade.ensureTradePools(st);
    if (pools.US?.machineTools) pools.US.machineTools.stock = 0; // 米国を外して英国だけにする
    st.ukOffmap.stock.machineTools = 0;
    const denied = ai.runImportedReplenishment(st, 'AU');
    st.ukOffmap.stock.machineTools = 50;
    const allowed = ai.runImportedReplenishment(st, 'AU');
    check('英原資: 原資枯渇時は英国供与が止まり、回復で再開する',
      denied?.reason === 'noSupplierStock' && allowed?.supplier === 'UK',
      JSON.stringify({ denied, allowed }));
  })();
  (() => {
    // 監査指摘: 本土枠ジョブは itemKey 保存のため、少数上限の建造中集計で数える
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    ai.ensureUkOffmap(st);
    const before = world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59');
    st.ukOffmap.queue.push({ id: 'ukoff-test', kind: 'aircraft', itemKey: 'p59', lotSize: 12, daysLeft: 30, totalDays: 30, phase: 'building' });
    check('英原資監査: 本土枠の建造中航空機が少数上限集計に入る',
      world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59') === before + 12,
      JSON.stringify({ before, after: world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59') }));
  })();
} catch (e) { check('英オフマップ回帰', false, e.stack); }


console.log('[抽象生産・輸送船配備] 商船/鉄道車両/定期・都度配備回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy;
  const stock = globalThis.SolomonStrategicStockpile, tp = globalThis.SolomonStrategicTransport;
  const ai = globalThis.SolomonStrategicAI;
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const iron0 = tokyo.iron, cargo0 = st.historical.shipping.JP.cargo;
    const r = econ.startMerchantConstruction(st, tokyo, 'merchantCargo');
    check('抽象生産: 商船発注で鉄鋼を消費し船台キューへ入る',
      r.ok && tokyo.iron === iron0 - r.spec.cost.iron
      && st.buildQueue.some((q) => q.kind === 'merchantCargo' && q.tonnage === 30000),
      JSON.stringify(r));
    // 商船・鉄道の実工期見積もり（2026-12-27 保守性・軽量化）:
    // 表示側見積もりが起工直後の daysLeft と一致し、状態を変えない
    const stQ = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stQ);
    const tokyoQ = stQ.bases.find((b) => b.id === 'tokyo');
    const mSpec = hist.abstractProductionSpec(stQ, 'JP', 'merchantCargo');
    const rSpec = hist.abstractProductionSpec(stQ, 'JP', 'railLocomotive');
    const mt0 = tokyoQ.machineTools, sk0 = stQ.historical.mobilization.JP.skilled;
    const mQuote = econ.quoteMerchantConstructionDays(stQ, tokyoQ, mSpec);
    const rQuote = stock.quoteRailVehicleProductionDays(stQ, tokyoQ, rSpec, 'JP');
    const mStart = econ.startMerchantConstruction(stQ, tokyoQ, 'merchantCargo');
    const rStart = stock.startRailVehicleProduction(stQ, tokyoQ, 'railLocomotive');
    check('抽象生産: 商船・鉄道の見積もり工期が実工期と一致し見積もりは無副作用',
      mStart.ok && rStart.ok && mQuote === mStart.job.daysLeft && rQuote === rStart.job.daysLeft
      && tokyoQ.machineTools === mt0 - mSpec.machineTools - rSpec.machineTools
      && stQ.historical.mobilization.JP.skilled <= sk0,
      `merchant quote=${mQuote} actual=${mStart.job?.daysLeft} rail quote=${rQuote} actual=${rStart.job?.daysLeft}`);
    const rail = stock.startRailVehicleProduction(st, tokyo, 'railLocomotive');
    check('抽象生産: 機関車発注が工場キューへ入る',
      rail.ok && st.factoryQueue.some((q) => q.kind === 'railLocomotive' && q.lotSize === 42),
      JSON.stringify(rail));
    st.buildQueue.forEach((q) => { if (q.kind === 'merchantCargo') q.daysLeft = 0; });
    st.factoryQueue.forEach((q) => { q.daysLeft = 0; });
    const loco0 = st.historical.railStock.JP.locomotives;
    econ.processStrategicTurn(st);
    check('抽象生産: 商船完成で船腹が増え、機関車完成で車両が増える',
      st.historical.shipping.JP.cargo > cargo0 + 25000
      && st.historical.railStock.JP.locomotives >= loco0 + 40,
      `cargo ${cargo0}->${st.historical.shipping.JP.cargo} loco ${loco0}->${st.historical.railStock.JP.locomotives}`);
    // セーブ往復で新ジョブ種別が落ちない
    econ.startMerchantConstruction(st, tokyo, 'merchantTanker');
    stock.startRailVehicleProduction(st, tokyo, 'railWagon');
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    stock.ensureStrategicStockpile(back);
    check('抽象生産: セーブ往復で商船・鉄道車両ジョブが残る',
      back.buildQueue.some((q) => q.kind === 'merchantTanker')
      && back.factoryQueue.some((q) => q.kind === 'railWagon'));
    // 上限・船台競合
    const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stCap);
    stCap.historical.shipping.JP.cargo = hist.abstractProductionCap('JP', 'merchantCargo');
    check('抽象生産: 船腹上限では発注できない',
      econ.startMerchantConstruction(stCap, stCap.bases.find((b) => b.id === 'tokyo'), 'merchantCargo').ok === false);
  })();
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const waiting = tp.listUnassignedTransportShips(st, 'JP');
    check('輸送船配備: 待機輸送船が一覧に出る', waiting.length >= 2, JSON.stringify(waiting));
    const route = st.autoConvoys[0];
    const routeFleet = st.fleets.find((f) => f.id === route.fleetId);
    const capBefore = tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity;
    // 寄港地（大連）で待機する船を作って増強配備（予約→合流）
    const dalian = st.bases.find((b) => b.id === 'dalian');
    const w = waiting[0];
    const srcFleet = st.fleets.find((f) => f.id === w.fleetId);
    srcFleet.dockedBaseId = 'dalian'; srcFleet.lat = dalian.lat; srcFleet.lon = dalian.lon;
    routeFleet.dockedBaseId = null;
    const assign = tp.assignShipToConvoyRoute(st, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
    check('輸送船配備: 寄港地待機船は配備予約になる', assign.ok && assign.reserved === true, JSON.stringify(assign));
    routeFleet.dockedBaseId = 'dalian'; routeFleet.lat = dalian.lat; routeFleet.lon = dalian.lon;
    tp.processAutoConvoyRoutes(st, []);
    check('輸送船配備: 船団入港で合流し輸送量が増える',
      routeFleet.ships.some((sh) => sh.name === w.shipName)
      && tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity > capBefore,
      `cap ${capBefore}->${tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity}`);
    const detach = tp.detachShipFromConvoy(st, { fleetId: routeFleet.id, shipName: w.shipName });
    // 洋上なら解除予約→寄港時に港待機へ戻る実経路を通す
    routeFleet.dockedBaseId = 'dalian'; routeFleet.lat = dalian.lat; routeFleet.lon = dalian.lon;
    routeFleet.waypoints = []; routeFleet.cargoLoad = {}; route.departedTurn = st.currentTurn; // 揚陸済みを想定
    tp.processAutoConvoyRoutes(st, []);
    check('輸送船配備: 解除で港待機へ戻る',
      detach.ok && tp.listUnassignedTransportShips(st, 'JP').some((x) => x.shipName === w.shipName),
      JSON.stringify(detach));
    // 都度輸送（片道）へ配備
    const w2 = tp.listUnassignedTransportShips(st, 'JP').find((x) => x.shipName === w.shipName);
    const oneWay = tp.createConvoyRouteForShip(st, { fleetId: w2.fleetId, shipName: w2.shipName,
      fromBaseId: 'dalian', toBaseId: 'kitakyushu', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備: 都度輸送（片道）を新設できる',
      oneWay.ok && st.autoConvoys.some((ac) => ac.id === oneWay.route.id && ac.oneWay),
      JSON.stringify(oneWay));
    // 寄港地以外での予約は拒否
    const w3 = tp.listUnassignedTransportShips(st, 'JP')[0];
    if (w3) {
      const palau = st.bases.find((b) => b.id === 'palau');
      const f3 = st.fleets.find((f) => f.id === w3.fleetId);
      f3.dockedBaseId = 'palau'; f3.lat = palau.lat; f3.lon = palau.lon;
      const bad = tp.assignShipToConvoyRoute(st, { fleetId: w3.fleetId, shipName: w3.shipName, routeId: route.id });
      check('輸送船配備: 寄港地以外での配備予約は拒否', bad.ok === false, JSON.stringify(bad));
    }
  })();
  (() => {
    // AI発注・配備（同一経路）
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.historical.shipping.US.cargo = hist.SHIPPING_BASE.US.cargo * 0.7;
    st.historical.railStock.US.locomotives = hist.RAIL_STOCK_BASE.US.locomotives * 0.7;
    ai.runAiAbstractProduction(st, 'US', true, true);
    check('抽象生産AI: 船腹・車両不足で商船と鉄道車両を発注する',
      st.buildQueue.some((q) => q.owner === 'US' && q.kind === 'merchantCargo')
      && st.factoryQueue.some((q) => q.owner === 'US' && q.kind === 'railLocomotive'),
      JSON.stringify({ b: st.buildQueue.filter((q) => q.owner === 'US').map((q) => q.kind),
        f: st.factoryQueue.filter((q) => q.owner === 'US').map((q) => q.kind) }));
  })();
  (() => {
    // AI輸送船配備: 侵攻用予備を超える待機輸送船で定期航路を新設する
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const sf = st.bases.find((b) => b.id === 'san_francisco');
    for (let i = 1; i <= 4; i++) {
      st.fleets.push({ id: `us_waiting_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
        type: 'TP', formation: 'double_column', lat: sf.lat, lon: sf.lon, dockedBaseId: sf.id,
        speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
        maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
        ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
    }
    ai.runAiTransportAssignment(st, 'US', true);
    check('輸送船配備AI: 余剰待機輸送船で航路を新設する',
      (st.autoConvoys || []).some((ac) => ac.owner === 'US'),
      JSON.stringify((st.autoConvoys || []).map((ac) => ac.owner + ':' + ac.name)));
  })();
  (() => {
    // 監査回帰: 取消返金・異常ジョブ正規化・燃料増殖防止・予約孤児化防止
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const iron0 = tokyo.iron;
    const r = econ.startMerchantConstruction(st, tokyo, 'merchantCargo');
    const cancel = econ.cancelMerchantConstruction(st, r.job.id);
    check('抽象生産監査: 商船取消で資材が逓減返還される',
      cancel.ok && tokyo.iron > iron0 - r.spec.cost.iron && tokyo.iron <= iron0
      && !st.buildQueue.some((q) => q.id === r.job.id), JSON.stringify(cancel));
    const rail = stock.startRailVehicleProduction(st, tokyo, 'railWagon');
    const railCancel = stock.cancelRailVehicleProduction(st, rail.job.id);
    check('抽象生産監査: 鉄道車両取消で返還される',
      railCancel.ok && !st.factoryQueue.some((q) => q.id === rail.job.id), JSON.stringify(railCancel));
    // 異常ジョブ（負トン数）はセーブ読込で除去され上限回避できない
    st.buildQueue.push({ id: 'bad_job', kind: 'merchantCargo', owner: 'JP', baseId: 'tokyo',
      shipName: '異常', tonnage: -1000000, daysLeft: 10, totalDays: 10 });
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    check('抽象生産監査: 負トン数ジョブは読込で除去される',
      !back.buildQueue.some((q) => q.id === 'bad_job'));
    // 初期建造艦も船台を占有する（神戸）
    const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st2);
    const kobe = st2.bases.find((b) => b.id === 'kobe');
    if (kobe) {
      kobe.iron = 9999; kobe.cement = 9999; kobe.heavyOil = 9999; kobe.machineTools = 999;
      let ordered = 0;
      for (let i = 0; i < 6; i++) if (econ.startMerchantConstruction(st2, kobe, 'merchantCargo').ok) ordered++;
      check('抽象生産監査: 初期建造艦込みで船台上限を超えない', ordered <= 4, `ordered=${ordered}`);
    }
    // 航路解除で配備予約が消える／他航路船団からの引き抜き拒否／新規航路失敗時副作用なし
    const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st3);
    const route = st3.autoConvoys[0];
    const waiting = tp.listUnassignedTransportShips(st3, 'JP');
    const w = waiting[0];
    const src = st3.fleets.find((fl) => fl.id === w.fleetId);
    src.dockedBaseId = 'dalian';
    const routeFleet = st3.fleets.find((fl) => fl.id === route.fleetId);
    routeFleet.dockedBaseId = null;
    tp.assignShipToConvoyRoute(st3, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
    const shipObj = src.ships.find((sh) => sh.name === w.shipName);
    tp.removeAutoConvoyRoute(st3, route.id);
    check('輸送船配備監査: 航路解除で配備予約が整理される', !shipObj.pendingConvoyRouteId);
    const badNew = tp.createConvoyRouteForShip(st3, { fleetId: w.fleetId, shipName: w.shipName,
      fromBaseId: 'dalian', toBaseId: 'dalian', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備監査: 新規航路失敗時に船が切り離されない',
      badNew.ok === false && src.ships.some((sh) => sh.name === w.shipName), JSON.stringify(badNew));
    // APDは輸送船として数え護衛に二重計上しない
    const info = tp.convoyAssignmentInfo(st3, { type: 'TP', ships: [
      { name: 'APD1', classKey: 'apd_us' }, { name: 'APD2', classKey: 'apd_us' }] });
    check('輸送船配備監査: APDは護衛に二重計上されない',
      info.transportCount === 2 && info.escortCount === 0, JSON.stringify(info));
    // 積出港が待機港と違ってもエラーにせず自動で合わせる（スクショ再現: 横須賀待機・積出=大連）
    const st4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st4);
    const wait4 = tp.listUnassignedTransportShips(st4, 'JP');
    const yoko = st4.bases.find((b) => b.id === 'yokosuka');
    const f4 = st4.fleets.find((fl) => fl.id === wait4[0].fleetId);
    f4.dockedBaseId = 'yokosuka'; f4.lat = yoko.lat; f4.lon = yoko.lon;
    const auto = tp.createConvoyRouteForShip(st4, { fleetId: wait4[0].fleetId, shipName: wait4[0].shipName,
      fromBaseId: 'dalian', toBaseId: 'kitakyushu', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備UX: 積出港不一致でも待機港へ自動調整して配備できる',
      auto.ok && auto.route.fromBaseId === 'yokosuka' && auto.route.toBaseId === 'kitakyushu'
      && auto.fromAdjusted?.fromShort === '横須賀', JSON.stringify(auto));
    // 揚陸港が待機港なら2港を入れ替える
    const wait5 = tp.listUnassignedTransportShips(st4, 'JP');
    if (wait5.length) {
      const f5 = st4.fleets.find((fl) => fl.id === wait5[0].fleetId);
      f5.dockedBaseId = 'yokosuka'; f5.lat = yoko.lat; f5.lon = yoko.lon;
      const swap = tp.createConvoyRouteForShip(st4, { fleetId: wait5[0].fleetId, shipName: wait5[0].shipName,
        fromBaseId: 'dalian', toBaseId: 'yokosuka', outboundResources: ['ironOre'], returnResources: [], oneWay: false });
      check('輸送船配備UX: 揚陸港が待機港なら2港を入れ替えて配備できる',
        swap.ok && swap.route.fromBaseId === 'yokosuka' && swap.route.toBaseId === 'dalian'
        && swap.fromAdjusted?.swapped === true, JSON.stringify(swap));
    }
    // 全画面ボタンは文字ラベル（両画面＋状態連動）
    const stratHtml2 = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
    const idxHtml2 = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
    check('全画面ボタン: 文字ラベルで状態が分かる',
      stratHtml2.includes('id="fullscreen-btn"') && stratHtml2.includes('id="start-fullscreen-btn"') && stratHtml2.includes('>全画面</button>')
      && idxHtml2.includes('>全画面</button>') && commonSrc.includes("'全画面解除' : '全画面'")
      && fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8').includes("bindFullscreenButton('start-fullscreen-btn'")
      && !stratHtml2.includes('>[ ]</button>') && !idxHtml2.includes('>[ ]</button>'));
  })();
} catch (e) { check('抽象生産・輸送船配備回帰', false, e.stack); }


console.log('[米国緊急造船] 大西洋岸オフマップ枠・西海岸増設船台回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const mkWar = (y, m) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = y; st.eraMonth = m;
    hist.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
    st.bases.filter((b) => b.owner === 'US').forEach((b) => { b.iron = 3000; b.cement = 3000; b.heavyOil = 3000; });
    return st;
  };
  // 年代・総動員条件で枠が増える（未開戦は部分転換で絞られる）
  const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPeace); stPeace.eraYear = 1943; stPeace.eraMonth = 6;
  check('米緊急造船: 枠は年代連動で未開戦は部分転換に絞られる',
    hist.usEmergencyEra(mkWar(1940, 6)).ways === 0
    && hist.usEmergencyEra(mkWar(1941, 6)).ways === 2
    && hist.usEmergencyEra(mkWar(1942, 6)).ways === 6
    && hist.usEmergencyEra(mkWar(1943, 6)).ways === 10
    && hist.usEmergencyEra(mkWar(1945, 10)).ways === 7
    && hist.usEmergencyEra(stPeace).ways === 4,
    JSON.stringify({ war43: hist.usEmergencyEra(mkWar(1943, 6)), peace43: hist.usEmergencyEra(stPeace) }));
  // 発注で鉄鋼・熟練工を消費し、枠上限で止まる
  const st = mkWar(1943, 6);
  const ironPool0 = globalThis.SolomonStrategicTrade.ensureTradePools(st).US.iron.stock;
  const skilled0 = st.historical.mobilization.US.skilled;
  const r1 = ai.startUsEmergencyMerchantJob(st, 'merchantCargo');
  check('米緊急造船: 発注で鉄鋼・熟練工を消費しオフマップ枠へ入る',
    r1.ok && r1.job.tonnage === 90000
    && globalThis.SolomonStrategicTrade.ensureTradePools(st).US.iron.stock === ironPool0 - r1.spec.cost.iron
    && st.historical.mobilization.US.skilled === skilled0 - r1.spec.skilled
    && hist.abstractProductionSpec(st, 'US', 'merchantCargo').queued >= 90000,
    JSON.stringify(r1));
  let ordered = 1;
  for (let i = 0; i < 20; i++) if (ai.startUsEmergencyMerchantJob(st, 'merchantCargo').ok) ordered++;
  check('米緊急造船: 船台枠（10）を超えて発注できない',
    ordered === 10 && ai.usEmergencyBuildingCount(st) === 10, `ordered=${ordered}`);
  // 建造→回航→到着で船腹が増える（実ターン経路）
  const cargo0 = st.historical.shipping.US.cargo;
  st.usEmergencyShipbuilding.queue.forEach((j) => { j.daysLeft = 0; });
  econ.processStrategicTurn(st); // 建造完了→回航へ
  check('米緊急造船: 建造完了後は回航フェーズへ移る',
    st.usEmergencyShipbuilding.queue.every((j) => j.phase === 'transit')
    && st.historical.shipping.US.cargo <= cargo0,
    JSON.stringify(st.usEmergencyShipbuilding.queue.map((j) => j.phase)));
  st.usEmergencyShipbuilding.queue.forEach((j) => { j.daysLeft = 0; });
  econ.processStrategicTurn(st); // 到着→船腹編入
  check('米緊急造船: 回航後に到着し船腹へ編入される（編入上限90万t/ターン・回航損耗あり）',
    st.usEmergencyShipbuilding.queue.length === 0
    && st.historical.shipping.US.cargo > cargo0 + 800000
    && st.usEmergencyShipbuilding.totals.arrived === 10,
    `cargo ${cargo0}->${st.historical.shipping.US.cargo} totals=${JSON.stringify(st.usEmergencyShipbuilding.totals)}`);
  // 到着港を全て失えば沖合待機し、奪還で到着する（消滅しない）
  const st2 = mkWar(1943, 6);
  ai.startUsEmergencyMerchantJob(st2, 'merchantCargo');
  const job2 = st2.usEmergencyShipbuilding.queue[0];
  job2.phase = 'transit'; job2.daysLeft = 0;
  ['san_francisco', 'san_diego', 'seattle', 'pearl_harbor', 'los_angeles', 'portland'].forEach((id) => {
    st2.bases.find((b) => b.id === id).owner = 'JP';
  });
  ai.processUsEmergencyShipbuilding(st2, [], 3);
  const waiting = st2.usEmergencyShipbuilding.queue.length === 1 && job2.waitingPort === true;
  st2.bases.find((b) => b.id === 'san_francisco').owner = 'US';
  ai.processUsEmergencyShipbuilding(st2, [], 3);
  check('米緊急造船: 到着港喪失で沖合待機し奪還で到着する',
    waiting && st2.usEmergencyShipbuilding.queue.length === 0
    && st2.usEmergencyShipbuilding.totals.arrived === 1);
  // 資材不足・上限・未知種別は発注APIで拒否（無原資生成なし）
  const st3 = mkWar(1943, 6);
  const pools3 = globalThis.SolomonStrategicTrade.ensureTradePools(st3).US; pools3.iron.stock = 0; pools3.scrapIron.stock = 0;
  const noIron = ai.startUsEmergencyMerchantJob(st3, 'merchantCargo');
  const st4 = mkWar(1943, 6);
  st4.historical.shipping.US.cargo = hist.abstractProductionCap('US', 'merchantCargo', st4);
  check('米緊急造船: 鉄鋼不足・船腹上限・未知種別では発注できない',
    noIron.ok === false && st3.usEmergencyShipbuilding.queue.length === 0
    && ai.startUsEmergencyMerchantJob(st4, 'merchantCargo').ok === false
    && ai.startUsEmergencyMerchantJob(st4, 'railWagon').ok === false);
  // 西海岸増設船台: 通常船台が埋まっても商船は増設枠で起工でき、軍艦判定は増設分を数えない
  const st5 = mkWar(1943, 6);
  const sf = st5.bases.find((b) => b.id === 'san_francisco');
  sf.machineTools = 999;
  let west = 0;
  for (let i = 0; i < 12; i++) if (econ.startMerchantConstruction(st5, sf, 'merchantCargo', 'US').ok) west++;
  const emergencyJobs = st5.buildQueue.filter((q) => q.baseId === sf.id && q.emergencyWay).length;
  // サンフランシスコは初期建造キューが通常船台を占有するため、商船は増設枠4件で頭打ちになる
  check('米緊急造船: 西海岸増設船台で通常枠を超えて商船起工できる',
    west === 4 && emergencyJobs === 4,
    `west=${west} emergency=${emergencyJobs} queue=${st5.buildQueue.filter((q) => q.baseId === sf.id).length}`);
  // セーブ往復・異常キュー正規化・9万tロットが読込で縮まない
  const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st5));
  const st6 = mkWar(1943, 6);
  ai.startUsEmergencyMerchantJob(st6, 'merchantCargo');
  st6.usEmergencyShipbuilding.queue.push({ id: 'bad1', kind: 'aircraft', tonnage: 999999, phase: 'transit', daysLeft: 0 });
  st6.usEmergencyShipbuilding.queue.push({ id: st6.usEmergencyShipbuilding.queue[0].id, kind: 'merchantCargo', tonnage: 999999, phase: 'transit', daysLeft: 0 });
  ai.ensureUsEmergency(st6);
  check('米緊急造船: セーブ往復で増設船台ジョブが残り異常キューは正規化される',
    back.buildQueue.some((q) => q.emergencyWay && q.tonnage === 90000)
    && !st6.usEmergencyShipbuilding.queue.some((j) => j.kind === 'aircraft')
    && st6.usEmergencyShipbuilding.queue.every((j) => j.tonnage <= 120000)
    && new Set(st6.usEmergencyShipbuilding.queue.map((j) => j.id)).size === st6.usEmergencyShipbuilding.queue.length);
  // AI発注経路: 目標不足ならオフマップ枠を埋める
  const st7 = mkWar(1943, 6);
  ai.runAiAbstractProduction(st7, 'US', true, true);
  check('米緊急造船AI: 船腹不足で大西洋岸枠へ発注する',
    ai.usEmergencyBuildingCount(st7) >= 6,
    `building=${ai.usEmergencyBuildingCount(st7)}`);
} catch (e) { check('米国緊急造船回帰', false, e.stack); }

console.log('[国家配分・輸出国内消費] 国別年代別初期値と輸出余力競合回帰');
try {
  const hist = globalThis.SolomonHistorical, trade = globalThis.SolomonStrategicTrade;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 全陣営・全年代帯・両種類で合計100%・最低3%
  let profileOk = true;
  for (const side of hist.FACTIONS) for (const kind of ['steel', 'shipping']) {
    for (const year of [1935, 1937, 1941, 1944]) {
      const a = hist.initialAllocation(side, kind, year);
      const total = Object.values(a).reduce((x, v) => x + v, 0);
      if (Math.abs(total - 1) > 1e-9 || Object.values(a).some((v) => v < 0.03 - 1e-9)) profileOk = false;
    }
  }
  check('国家配分: 全陣営・年代帯で合計100%・最低3%', profileOk);
  // 産業構造の骨格: 日本は造船優先・護衛薄い、米国は平時民需厚く戦時商船/航空へ、英国は護衛厚い、中国は陸軍・民需偏重
  const jp35 = hist.initialAllocation('JP', 'steel', 1935), us35 = hist.initialAllocation('US', 'steel', 1935);
  const us44 = hist.initialAllocation('US', 'steel', 1944), uk41 = hist.initialAllocation('UK', 'steel', 1941);
  const cn35 = hist.initialAllocation('CN', 'steel', 1935);
  check('国家配分: 国別初期値が産業構造を反映する',
    jp35.naval > us35.naval && jp35.escort < uk41.escort && us35.civilian > 0.4
    && us44.merchant > us35.merchant && us44.aircraft > us35.aircraft && us44.civilian < us35.civilian
    && cn35.army + cn35.civilian > 0.75 && cn35.naval <= 0.05,
    JSON.stringify({ jp35, us35, us44, uk41, cn35 }));
  check('国家配分: 初期状態へ国別配分が入る',
    Math.abs(st.historical.mobilization.JP.steelAllocation.naval - 0.30) < 1e-9
    && Math.abs(st.historical.mobilization.US.steelAllocation.civilian - 0.43) < 1e-9
    && Math.abs(st.historical.shipping.UK.allocation.economy - 0.56) < 1e-9);
  // 年代ドリフト: 未調整プレイヤーとAIは目標へ寄り、手動調整した種類は止まる
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stD); stD.eraYear = 1944;
  const jpEscort0 = stD.historical.mobilization.JP.steelAllocation.escort;
  const usMerchant0 = stD.historical.mobilization.US.steelAllocation.merchant;
  for (let i = 0; i < 200; i++) hist.processAllocationDrift(stD);
  const drifted = stD.historical.mobilization.JP.steelAllocation.escort > jpEscort0 + 0.03
    && stD.historical.mobilization.US.steelAllocation.merchant > usMerchant0 + 0.03;
  hist.adjustAllocation(stD, 'JP', 'steel', 'escort', -0.05);
  const jpEscortManual = stD.historical.mobilization.JP.steelAllocation.escort;
  for (let i = 0; i < 50; i++) hist.processAllocationDrift(stD);
  check('国家配分: 年代ドリフトは未調整のみ進み手動調整後は止まる',
    drifted && Math.abs(stD.historical.mobilization.JP.steelAllocation.escort - jpEscortManual) < 1e-9
    && Math.abs(Object.values(stD.historical.mobilization.JP.steelAllocation).reduce((a, v) => a + v, 0) - 1) < 1e-9,
    JSON.stringify(stD.historical.mobilization.JP.steelAllocation));
  // 輸出プール: 1935年基準では国内消費が基準量と一致する。補充はLA tier2化の純増分だけ増える（米国原油721→794・屑鉄442→450、2026-12-25）
  const detail35 = trade.getTradeSupplyDetail(st, 'US', 'crudeOil');
  check('輸出国内消費: 1935年基準では補充量が従来値と一致する',
    detail35.supplyPerTurn === 798 /* ロサンゼルス油田個性の純増分（2027-01-01） */ && detail35.domesticDemand === detail35.referenceDemand
    && trade.getTradeSupplyPerTurn(st, 'US', 'scrapIron') === 452 /* サクラメント屑鉄産出の純増分 */,
    JSON.stringify(detail35));
  // 動員で国内消費が膨らむと輸出余力が細る（米国鉄鋼・屑鉄は緊急造船と競合しても下限以上）
  const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stW); stW.eraYear = 1944; stW.historical.mobilization.US.level = 3;
  const ironWar = trade.getTradeSupplyDetail(stW, 'US', 'iron');
  const scrapWar = trade.getTradeSupplyDetail(stW, 'US', 'scrapIron');
  check('輸出国内消費: 総動員で国内消費が増え輸出余力が細る',
    ironWar.demandMultiplier === 1.55 && ironWar.domesticDemand > ironWar.referenceDemand
    && ironWar.supplyPerTurn < 250 && ironWar.supplyPerTurn >= 13
    && scrapWar.supplyPerTurn < 442 && scrapWar.supplyPerTurn > 100,
    JSON.stringify({ ironWar, scrapWar }));
  // 工場増設でも国内消費が増えて輸出余力が細る（平時でも競合する）
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stF);
  const supplyBefore = trade.getTradeSupplyPerTurn(stF, 'UK', 'machineTools');
  stF.bases.filter((b) => b.owner === 'UK').forEach((b) => { b.industry = b.industry || {}; b.industry.militaryFactory = (b.industry.militaryFactory || 0) + 2; });
  const supplyAfter = trade.getTradeSupplyPerTurn(stF, 'UK', 'machineTools');
  check('輸出国内消費: 相手国の工場増設で工作機械の輸出余力が細る',
    supplyAfter < supplyBefore, `${supplyBefore} -> ${supplyAfter}`);
  // 傀儡（満州）は輸出優先で国内競合が弱い: 同条件の非同盟国より補充が保たれる
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stM); stM.historical.mobilization.MAN.level = 2;
  const manCoal = trade.getTradeSupplyDetail(stM, 'MAN', 'coal');
  check('輸出国内消費: 傀儡・同盟は輸出優先で競合が弱い',
    manCoal.supplyPerTurn > 240, JSON.stringify(manCoal));
  // 補充経路: プール補充は国内消費差し引き後の量だけ増える（二重補充なし）
  const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stP); stP.historical.mobilization.US.level = 3; stP.eraYear = 1944;
  const pools = trade.ensureTradePools(stP);
  pools.US.scrapIron.stock = 0; stP.tradePoolTurn = 0; stP.currentTurn = 999;
  trade.processTradeContracts(stP, []);
  const expected = trade.getTradeSupplyPerTurn(stP, 'US', 'scrapIron');
  check('輸出国内消費: プール補充は差し引き後の量だけ増える',
    pools.US.scrapIron.stock <= expected && pools.US.scrapIron.stock > 0,
    `stock=${pools.US.scrapIron.stock} expected<=${expected}`);
} catch (e) { check('国家配分・輸出国内消費回帰', false, e.stack); }

console.log('[装備希釈] カテゴリ別充足・補充・国別難度回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const econ = globalThis.SolomonStrategicEconomy;
  const stock = globalThis.SolomonStrategicStockpile;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 初期充足: 日米英高め・中国低め・比島低め
  const fillOf = (owner, baseId) => {
    const b = st.bases.find((x) => x.id === baseId);
    const u = b.groundUnits.find((x) => x.owner === owner && x.category === 'infantry');
    return u ? hist.ensureEquipmentFill(u, b) : null;
  };
  check('装備希釈: 初期充足は日本高め・中国/比島低め',
    fillOf('JP', 'tokyo') > 0.85 && fillOf('CN', 'shanhaiguan') < 0.65
    && fillOf('US', 'baguio') < 0.7,
    `JP=${fillOf('JP','tokyo')} CN=${fillOf('CN','shanhaiguan')} USbag=${fillOf('US','baguio')}`);
  // 戦闘損耗で充足低下・人的補充で希釈
  const bT = st.bases.find((b) => b.id === 'tokyo');
  const uT = bT.groundUnits.find((u) => u.owner === 'JP' && u.category === 'infantry');
  const f0 = hist.ensureEquipmentFill(uT, bT);
  hist.applyEquipmentAttrition(uT, 0.3);
  check('装備希釈: 戦闘損耗で充足率が下がる', uT.equipmentFill < f0 - 0.05,
    `${f0}->${uT.equipmentFill}`);
  const f1 = uT.equipmentFill;
  uT.manpower = Math.round(uT.manpower * 1.5);
  hist.computeEquipmentFill(uT);
  check('装備希釈: 人的補充で装備充足が薄まる', uT.equipmentFill < f1 - 0.05,
    `${f1}->${uT.equipmentFill}`);
  check('装備希釈: 戦力係数は基準相対で逓減する',
    hist.equipmentCombatFactor(uT) < 1 && hist.equipmentCombatFactor(uT) >= 0.65);
  // プール引き当てで回復、プール空では回復しない
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st2);
  const b2 = st2.bases.find((b) => b.id === 'tokyo');
  const u2 = b2.groundUnits.find((u) => u.owner === 'JP' && u.category === 'infantry');
  u2.manpower = 3000; u2.establishment = 3000; u2.operationOrder = 'wait';
  hist.ensureEquipmentFill(u2, b2);
  hist.applyEquipmentAttrition(u2, 0.5);
  const fDamaged = u2.equipmentFill;
  const pool = stock.getFactionStockpile(st2, 'JP');
  const rifleKey = Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES)
    .find((k) => globalThis.SolomonGround.GROUND_WEAPON_TYPES[k].category === 'infantryWeapon'
      && globalThis.SolomonGround.GROUND_WEAPON_TYPES[k].owner === 'JP');
  pool.weapons[rifleKey] = 200;
  const poolBefore = pool.weapons[rifleKey];
  hist.processGroundReplenishment(st2, []);
  check('装備希釈: 備蓄プール引き当てで充足回復し在庫が減る',
    u2.equipmentFill > fDamaged && pool.weapons[rifleKey] < poolBefore,
    `${fDamaged}->${u2.equipmentFill} pool ${poolBefore}->${pool.weapons[rifleKey]}`);
  // recalcEquipmentFill が単調増加しない
  const fBefore = u2.equipmentFill;
  hist.applyEquipmentAttrition(u2, 0.5);
  stock.recalcEquipmentFill(u2);
  check('装備希釈: recalcEquipmentFillは単調増加しない', u2.equipmentFill < fBefore);
  // 国別難度係数と供給係数（日本は船腹感応度が高い）
  const bal = hist.EQUIPMENT_FILL_BALANCE;
  check('装備希釈: 国別難度（米は装備速く経験薄い・中は装備遅い）',
    bal.replenishment.US.equipment > bal.replenishment.JP.equipment
    && bal.replenishment.US.recruitExp < bal.replenishment.JP.recruitExp
    && bal.replenishment.CN.equipment < bal.replenishment.UK.equipment
    && bal.replenishment.JP.shippingSensitivity > bal.replenishment.US.shippingSensitivity);
  // セーブ往復で充足情報が残る
  const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st2));
  const bu = back.bases.find((b) => b.id === 'tokyo').groundUnits
    .find((u) => u.owner === 'JP' && u.category === 'infantry');
  check('装備希釈: セーブ往復で充足・基準・抽象保有が残る',
    Number.isFinite(bu.equipmentFill) && Number.isFinite(bu.equipmentFillBaseline)
    && bu.equipmentCreditByCat && typeof bu.equipmentCreditByCat === 'object');
  // 旧セーブ（新フィールドなし）移行
  const legacy = JSON.parse(JSON.stringify(econ.exportStrategicSaveData(st2)));
  const strip = (o) => { if (o && typeof o === 'object') { delete o.equipmentCreditByCat;
    delete o.equipmentNeedProfile; delete o.equipmentFillBaseline; delete o.equipmentFillSeeded;
    Object.values(o).forEach(strip); } };
  strip(legacy);
  const migrated = econ.importStrategicSaveData(legacy);
  const mu = migrated.bases.find((b) => b.id === 'tokyo').groundUnits[0];
  check('装備希釈: 旧セーブは既存充足を基準に移行できる',
    Number.isFinite(hist.ensureEquipmentFill(mu)) && mu.equipmentFillSeeded === true);
} catch (e) { check('装備希釈回帰', false, e.stack); }

console.log('[条件連動] 米国開戦条件・仏印自活/進駐・ソ連上限・英置換・豪人的上限回帰');
try {
  const hist = globalThis.SolomonHistorical, ai = globalThis.SolomonStrategicAI;
  const mk = (y, m) => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = y; st.eraMonth = m; hist.ensureHistoricalSystems(st); return st; };
  // 米国: 未開戦1943年は3.0倍で頭打ち、開戦後は経過で4.2倍へ追いつく
  const stPeace = mk(1943, 6);
  const peaceFactor = hist.conditionalGarrisonFactor(stPeace, 'US', 4.2);
  const stWar = mk(1944, 6);
  hist.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
  stWar.historical.diplomacyPairs['JP-US'].warSince = { year: 1943, month: 1 };
  const warFactor = hist.conditionalGarrisonFactor(stWar, 'US', 4.2);
  check('条件連動: 米国未開戦は1943年増勢が進まず遅延開戦で追いつく',
    peaceFactor === 3.0 && warFactor > 3.9 && hist.usPacificWarMonths(stWar) >= 17,
    JSON.stringify({ peaceFactor, warFactor, months: hist.usPacificWarMonths(stWar) }));
  // 緊急造船・船腹上限
  const specPeace = hist.abstractProductionSpec(stPeace, 'US', 'merchantCargo');
  const specWar = hist.abstractProductionSpec(stWar, 'US', 'merchantCargo');
  check('条件連動: 米緊急造船と船腹上限は総動員条件',
    specPeace.days > specWar.days && specPeace.cap < specWar.cap
    && specWar.cap === Math.round(9000000 * 3.6),
    JSON.stringify({ peace: [specPeace.days, specPeace.cap], war: [specWar.days, specWar.cap] }));
  // 前進派遣: 緊張低では遅延、禁輸Lv2で史実時期
  const dispatchCount = (st) => Object.keys(st.historical.garrisonDispatchDone || {}).length
    + (st.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US').length;
  const stLow = mk(1941, 8); stLow.historical.embargo.US = 0;
  hist.setRelationValue(stLow, 'US', 0);
  for (let i = 0; i < 5; i++) hist.processGarrisonGrowth(stLow, []);
  const stHigh = mk(1941, 8); stHigh.historical.embargo.US = 2;
  for (let i = 0; i < 5; i++) hist.processGarrisonGrowth(stHigh, []);
  check('条件連動: 米前進派遣は緊張度で遅延する',
    dispatchCount(stHigh) > dispatchCount(stLow),
    JSON.stringify({ low: dispatchCount(stLow), high: dispatchCount(stHigh) }));
  // 仏印: 自活減衰で充足・航空が減り、進駐接続で目標回復＋糧食消費・船腹占有
  const stFr = mk(1944, 1);
  const saigon = stFr.bases.find((b) => b.id === 'saigon');
  const frUnits = stFr.bases.flatMap((b) => (b.groundUnits || []).filter((u) => u.owner === 'FR')
    .map((u) => { hist.ensureEquipmentFill(u, b); return u; }));
  const avgFill = () => frUnits.reduce((a, u) => a + u.equipmentFill, 0) / Math.max(1, frUnits.length);
  const fillBefore = avgFill();
  const airKey = Object.keys(saigon.airUnits || {})[0] || 'fr_ms406';
  saigon.airUnits = { [airKey]: 100 };
  for (let t = 0; t < 120; t++) { stFr.currentTurn = 1000 + t; hist.processConditionLinkage(stFr, []); }
  check('条件連動: 仏印自活で装備充足と航空機が減衰する',
    avgFill() < fillBefore && (saigon.airUnits[airKey] || 0) < 100
    && hist.frReplenishTarget(stFr) === 0.55,
    JSON.stringify({ fill: [fillBefore, avgFill()], air: saigon.airUnits[airKey] }));
  const stLink = mk(1942, 1);
  stLink.historical.flags.southernIndochina = true;
  const sg2 = stLink.bases.find((b) => b.id === 'saigon');
  if (sg2.owner === 'FR') sg2.accessOwner = 'JP';
  stLink.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.food = Math.max(b.food || 0, 500); });
  const foodBefore = stLink.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.food || 0), 0);
  stLink.currentTurn = 500; hist.processConditionLinkage(stLink, []);
  const foodAfter = stLink.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.food || 0), 0);
  check('条件連動: 仏印進駐接続で目標回復し糧食・船腹を消費する',
    hist.frJapanLinked(stLink) && hist.frReplenishTarget(stLink) === 0.75
    && foodAfter < foodBefore && stLink.historical.shipping.JP.conditionOccupiedTonnage === 80000,
    JSON.stringify({ food: [foodBefore, foodAfter], quality: stLink.historical.conditionLinkage.frLinkQuality }));
  // ソ連上限
  const stSu = mk(1943, 1);
  const capWar = hist.aiFormationCap('SU', stSu);
  const stSu45 = mk(1945, 6);
  hist.setPair(stSu45, 'JP', 'US', { alignment: 'hostile', war: true });
  const capReleased = hist.aiFormationCap('SU', stSu45);
  const stSuPeace = mk(1945, 6);
  check('条件連動: ソ連地図内上限は対独戦中×0.5・独降伏＋太平洋交戦で解放',
    capWar === 540000 && capReleased === 1080000 && hist.aiFormationCap('SU', stSuPeace) === 540000
    && hist.conditionalGarrisonFactor(stSuPeace, 'SU', 1.65) === 1.3,
    JSON.stringify({ capWar, capReleased }));
  // 英緊急枠・置換需要
  const stUk = mk(1942, 9);
  hist.setPair(stUk, 'JP', 'UK', { alignment: 'hostile', war: true });
  const eraWar = ai.ukOffmapEra(stUk);
  const stUkPeace = mk(1942, 9);
  check('条件連動: 英ハリケーン緊急輸送枠は日英交戦条件',
    eraWar.emergencyAirSlot === true && eraWar.airSlots === ai.ukOffmapEra(stUkPeace).airSlots + 1,
    JSON.stringify({ war: eraWar.airSlots, peace: ai.ukOffmapEra(stUkPeace).airSlots }));
  // 豪州人的上限の定数と要約
  const summary = hist.conditionLinkageSummary(mk(1944, 6));
  check('条件連動: 豪州1944年人的上限と外交要約が取れる',
    hist.CONDITION_LINKAGE.au.manpowerMulFrom1944 === 0.7 && summary.au.manpowerCapped === true
    && Boolean(summary.us.label) && Boolean(summary.fr.label) && Boolean(summary.su.label),
    JSON.stringify(summary));
  // 旧セーブ互換: conditionLinkage欠落でも要約・処理が動く
  const stOld = mk(1942, 1); delete stOld.historical.conditionLinkage;
  check('条件連動: 旧セーブ欠落フィールドを補完できる',
    Boolean(hist.conditionLinkageSummary(stOld).us.label)
    && Boolean(hist.processConditionLinkage(stOld, [])));
} catch (e) { check('条件連動回帰', false, e.stack); }



console.log('[経済・調達残提案] セメント・占領生産・配分月粒度・船腹移管・再派遣・中国輸入資金回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy,
    off = globalThis.SolomonStrategicOffmap, transport = globalThis.SolomonStrategicTransport;
  const mk = (y = 1935, m = 1) => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = y; st.eraMonth = m; hist.ensureHistoricalSystems(st); return st; };
  // レシピ質量収支
  const rec = world.REFINING_RECIPES;
  check('経済残提案: レシピ歩留まりが100%を超えずセメント窯は石炭を消費する',
    Object.values(rec.refinery.outputsPerLv).reduce((a, v) => a + v, 0) < rec.refinery.inputPerLv
    && rec.aluminumSmelter.outputsPerLv.aluminum < rec.aluminumSmelter.inputPerLv
    && rec.ammoFactory.inputPerLv === 70 && rec.ammoFactory.outputsPerLv.ammo === 70
    && rec.cementPlant.outputsPerLv.cement === 40 && rec.cementPlant.coalPerLv === 10);
  // 占領後生産逓減（表示・実処理共通コア）
  const stOcc = mk();
  const occBase = stOcc.bases.find((b) => b.owner === 'JP' && (b.prodPerTurn.cement || 0) > 0);
  occBase.security = 70; delete occBase.allyBurdenFactor;
  const bdFull = econ.simulateBaseIndustry(occBase, stOcc.factions).breakdown.cement.produced;
  occBase.security = 38;
  const bdOcc = econ.simulateBaseIndustry(occBase, stOcc.factions).breakdown.cement.produced;
  check('経済残提案: 占領直後（治安38）は生産約70%・治安70で満額',
    Math.abs(econ.occupationProductionMul({ owner: 'JP', security: 38 }) - 0.703) < 0.01
    && econ.occupationProductionMul({ owner: 'JP', security: 70 }) === 1
    && bdOcc < bdFull && bdOcc >= Math.floor(bdFull * 0.6),
    JSON.stringify({ bdFull, bdOcc }));
  // 配分月粒度
  check('経済残提案: 配分は開戦月で切り替わり中間帯を挟む',
    hist.initialAllocation('JP', 'steel', 1937, 6).civilian > hist.initialAllocation('JP', 'steel', 1937, 7).civilian
    && hist.initialAllocation('US', 'steel', 1941, 11).civilian > hist.initialAllocation('US', 'steel', 1941, 12).civilian
    && hist.initialAllocation('US', 'steel', 1940, 7).civilian < hist.initialAllocation('US', 'steel', 1937, 1).civilian
    && hist.initialAllocation('IT', 'steel', 1943, 9).civilian > hist.initialAllocation('IT', 'steel', 1943, 8).civilian);
  // 工事費 via 折れ線長
  const stRail = mk();
  const cands = hist.railwayConstructionCandidates(stRail, 'tokyo');
  check('経済残提案: 鉄道工事見積もりは距離nmを持ち費用と整合する',
    cands.length > 0 && cands.every((c) => c.quote.nm >= 60 && c.quote.cost.cement > 0),
    JSON.stringify(cands.map((c) => [c.label, c.quote.nm])));
  // 満州国条約迂回
  const stMan = mk(1935, 1);
  const dalian = stMan.bases.find((b) => b.id === 'dalian');
  dalian.owner = 'MAN'; dalian.isDockyard = true; dalian.portLv = Math.max(4, dalian.portLv || 0);
  const bbClass = Object.entries(globalThis.SolomonShips.SHIP_CLASSES)
    .find(([, sc]) => sc.role === 'BB' && sc.owner === 'JP')?.[0];
  const manCheck = hist.canStartShipConstruction(stMan, dalian, bbClass);
  check('経済残提案: 満州国は戦艦・空母を建造できない',
    manCheck.ok === false && /満州国/.test(manCheck.reason), JSON.stringify(manCheck));
  // 英国船腹移管: 米国建造分は米国船腹から差し引かれ上限内で到着する
  const stUkT = mk(1943, 6);
  hist.setPair(stUkT, 'UK', 'DE', { alignment: 'hostile', war: true });
  hist.setPair(stUkT, 'JP', 'US', { alignment: 'hostile', war: true });
  const ukCargo0 = stUkT.historical.shipping.UK.cargo, usCargo0 = stUkT.historical.shipping.US.cargo;
  for (let i = 0; i < 80; i++) { stUkT.currentTurn = 100 + i; off.processUkShippingTransfers(stUkT, [], 3); }
  const tr = off.ensureShippingTransfers(stUkT);
  check('経済残提案: 英国船腹移管は累計上限内・米国分は米国船腹と相殺',
    tr.totals.usBuilt > 0 && tr.totals.usBuilt <= off.UK_TRANSFER.usBuilt.cap
    && tr.totals.charter <= off.UK_TRANSFER.charter.cap
    && stUkT.historical.shipping.US.cargo < usCargo0
    && stUkT.historical.shipping.UK.cargo > ukCargo0 - 100000,
    JSON.stringify({ totals: tr.totals, uk: stUkT.historical.shipping.UK.cargo, us: stUkT.historical.shipping.US.cargo }));
  // 独伊オフマップ商船
  const stAxis = mk(1941, 6);
  stAxis.historical.shipping.DE.cargo = Math.round(stAxis.historical.shipping.DE.cargo * 0.6);
  const deCargo0 = stAxis.historical.shipping.DE.cargo;
  for (let i = 0; i < 120; i++) off.processAxisOffmapShipping(stAxis, [], 3);
  check('経済残提案: 独伊オフマップ商船建造で船腹が回復する（同時1ロット）',
    stAxis.historical.shipping.DE.cargo > deCargo0
    && off.ensureAxisOffmap(stAxis).DE.queue.length <= 1,
    JSON.stringify({ de: [deCargo0, stAxis.historical.shipping.DE.cargo] }));
  // イーグル再派遣保証
  const stEagle = mk(1937, 1);
  for (let i = 0; i < 60; i++) off.processHistoricalRedeployments(stEagle, [], 3);
  const eagleFleet = stEagle.fleets.find((f) => f.owner === 'UK'
    && (f.ships || []).some((sh) => sh.classKey === 'uk_eagle_cv'));
  check('経済残提案: イーグルは1937年再派遣で艦載機付き到着する',
    Boolean(eagleFleet) && eagleFleet.ships[0].airUnits.uk_osprey === 9
    && off.ensureRedeployments(stEagle).eagle.status === 'done');
  // ベアルン再派遣保証（敵港へ出さない）
  const stBearn = mk(1945, 7);
  for (let i = 0; i < 60; i++) off.processHistoricalRedeployments(stBearn, [], 3);
  const bearnFleet = stBearn.fleets.find((f) => f.owner === 'FR'
    && (f.ships || []).some((sh) => sh.classKey === 'bearn_cv'));
  check('経済残提案: ベアルンは1945年再派遣で仏印友好港へ到着する',
    Boolean(bearnFleet) && ['saigon', 'haiphong', 'cam_ranh', 'da_nang'].includes(bearnFleet.dockedBaseId),
    JSON.stringify({ docked: bearnFleet?.dockedBaseId }));
  // レンジャー編入接続
  const stRanger = mk();
  const rangerJob = stRanger.buildQueue.find((q) => q.id === 'build_init_ranger');
  check('経済残提案: レンジャー初期ジョブは希望艦隊と艦載機を持つ',
    rangerJob?.historicalArrival?.preferredFleetId === 'us_1935_pacific'
    && rangerJob.historicalArrival.airUnits.f4b_4 === 18
    && rangerJob.historicalArrival.airUnits.sbu_1 === 18);
  // 仏印自活目標
  check('経済残提案: 仏印自活目標は1945年3月に0.47まで下がる',
    hist.frReplenishTarget(mk(1945, 3)) === 0.47
    && hist.CONDITION_LINKAGE.fr.excessAgingAnnualRate > 0);
  // 中国輸入資金
  const stCn = mk(1936, 6);
  stCn.currentTurn = 10;
  transport.processChinaProcurement(stCn, { year: 1936, month: 6 }, []);
  const funds = transport.ensureChinaProcurement(stCn).importFunds;
  const summaryCn = transport.chinaProcurementSummary(stCn);
  check('経済残提案: 中国輸入資金台帳と推定帯表示がある',
    funds.cap > 0 && funds.balance >= 0 && funds.balance <= funds.cap
    && /推定/.test(summaryCn.importFundsBand),
    JSON.stringify({ funds, band: summaryCn.importFundsBand }));
  const stCnPoor = mk(1936, 6);
  const cpPoor = transport.ensureChinaProcurement(stCnPoor);
  cpPoor.importFunds.balance = 0; cpPoor.credit.import = 0.99;
  stCnPoor.currentTurn = 20;
  transport.processChinaProcurement(stCnPoor, { year: 1936, month: 6 }, []);
  check('経済残提案: 資金不足時は輸入が止まりクレジット上限0.99を保つ',
    cpPoor.credit.import <= 0.99 && cpPoor.importFunds.balance >= 0,
    JSON.stringify({ credit: cpPoor.credit.import, funds: cpPoor.importFunds }));
  // 監査修正: 同盟負担と占領逓減は小さい方・主原料消費も稼働率に比例
  check('経済残提案監査: 同盟負担があっても占領逓減は消えず境界で跳ねない',
    Math.abs(econ.occupationProductionMul({ owner: 'MAN', security: 0, allyBurdenFactor: 0.999 }) - 0.35) < 1e-9
    && Math.abs(econ.occupationProductionMul({ owner: 'MAN', security: 70, allyBurdenFactor: 0.9 }) - 0.9) < 1e-9);
  const stRef = mk(); const refBase = stRef.bases.find((b) => b.owner === 'JP' && (b.industry?.refinery || 0) > 0);
  refBase.crudeOil = 5000; refBase.heavyOil = 0; refBase.diesel = 0; refBase.avgas = 0; refBase.coal = 5000;
  refBase.security = 70; delete refBase.allyBurdenFactor;
  const bdRefFull = econ.simulateBaseIndustry(refBase, stRef.factions).breakdown;
  refBase.security = 0;
  const bdRefOcc = econ.simulateBaseIndustry(refBase, stRef.factions).breakdown;
  check('経済残提案監査: 占領で産出が減る分だけ原油消費も減る',
    bdRefOcc.crudeOil.consumed < bdRefFull.crudeOil.consumed
    && bdRefOcc.crudeOil.consumed >= Math.floor(bdRefFull.crudeOil.consumed * 0.3),
    JSON.stringify({ full: bdRefFull.crudeOil, occ: bdRefOcc.crudeOil }));
  // 監査修正: 満州国は軽空母も起工できない・配分転換月（英国1940年6月）
  const cvlClass = Object.entries(globalThis.SolomonShips.SHIP_CLASSES)
    .find(([, sc]) => sc.role === 'CVL' && sc.owner === 'JP')?.[0];
  check('経済残提案監査: 満州国は軽空母も起工できず英国配分は1940年6月に全面転換',
    hist.canStartShipConstruction(stMan, dalian, cvlClass).ok === false
    && hist.initialAllocation('UK', 'steel', 1940, 5).civilian > hist.initialAllocation('UK', 'steel', 1940, 6).civilian);
  // 監査修正: 米国建造移管は欧州交戦が前提・中国資金は港喪失で収入停止
  const stPeace = mk(1943, 6); stPeace.currentTurn = 500;
  for (let i = 0; i < 30; i++) { stPeace.currentTurn = 500 + i; off.processUkShippingTransfers(stPeace, [], 3); }
  check('経済残提案監査: 欧州和平中は米国建造船の移管が進まない',
    off.ensureShippingTransfers(stPeace).totals.usBuilt === 0);
  check('経済残提案監査: 中国輸入資金は輸入係数0で収入が止まる',
    transport.chinaImportFundsIncome(stCn, { effectivePortWeight: 0, hkOpen: false, atWarJP: true, importFactor: 0 }) === 0
    && summaryCn.totals === undefined);
  // 表示細部: 英国移管・独伊建造ログは対象国本人プレイヤーのときだけ正確値で出す
  const mkUkLog = (player) => { const st = mk(1943, 6); st.playerSide = player; st.currentTurn = 100;
    hist.setPair(st, 'UK', 'DE', { alignment: 'hostile', war: true });
    const t = off.ensureShippingTransfers(st);
    t.queue = []; t.credit = { charter: 0, usBuilt: 30000, canada: 0, tanker: 0 };
    t.totals = { charter: 0, usBuilt: 0, canada: 0, tanker: 0 }; return st; };
  const logsUkDispatch = []; off.processUkShippingTransfers(mkUkLog('UK'), logsUkDispatch, 3);
  const logsUsDispatch = []; off.processUkShippingTransfers(mkUkLog('US'), logsUsDispatch, 3);
  const logsAllyDispatch = []; off.processUkShippingTransfers(mkUkLog('AU'), logsAllyDispatch, 3);
  const logsEnemyDispatch = []; off.processUkShippingTransfers(mkUkLog('JP'), logsEnemyDispatch, 3);
  check('表示細部: 英国移管の発送は英国本人・差し引きは米国本人だけにログが出る',
    logsUkDispatch.some((l) => l.includes('米国建造船（Ocean型・リバティ型等の一部）30,000トン') && l.includes('発送'))
    && logsUsDispatch.some((l) => l.includes('差し引き')) && !logsUsDispatch.some((l) => l.includes('発送されました'))
    && logsAllyDispatch.length === 0 && logsEnemyDispatch.length === 0,
    JSON.stringify({ logsUkDispatch, logsUsDispatch, logsAllyDispatch, logsEnemyDispatch }));
  const mkUkArrival = (cargo) => { const st = mk(1938, 1); st.playerSide = 'UK'; st.currentTurn = 10;
    st.historical.shipping.UK.cargo = cargo;
    const t = off.ensureShippingTransfers(st);
    t.queue = [{ source: 'charter', tonnage: 30000, daysLeft: 3 }]; return st; };
  const logsUkArrival = []; off.processUkShippingTransfers(mkUkArrival(1000000), logsUkArrival, 3);
  const logsUkArrivalZero = []; off.processUkShippingTransfers(mkUkArrival(99999999), logsUkArrivalZero, 3);
  check('表示細部: 英国移管の到着は出典別に実増加分・上限時は実増加ゼロを出す',
    logsUkArrival.some((l) => l.includes('接収・用船船30,000トン') && l.includes('実増加29,400トン'))
    && logsUkArrivalZero.some((l) => l.includes('船腹上限') && l.includes('実増加は0トン')),
    JSON.stringify({ logsUkArrival, logsUkArrivalZero }));
  const mkCharterReturn = (returned) => { const st = mk(1945, 10); st.playerSide = 'UK'; st.currentTurn = 50;
    st.historical.shipping.UK.cargo = 6000000;
    const t = off.ensureShippingTransfers(st);
    t.queue = []; t.charterArrived = 30000; t.charterReturned = returned; return st; };
  const stReturnCross = mkCharterReturn(9500); const logsReturnCross = [];
  off.processUkShippingTransfers(stReturnCross, logsReturnCross, 3);
  stReturnCross.currentTurn = 51; const logsReturnNext = [];
  off.processUkShippingTransfers(stReturnCross, logsReturnNext, 3);
  const logsReturnNoCross = []; off.processUkShippingTransfers(mkCharterReturn(1000), logsReturnNoCross, 3);
  check('表示細部: 用船返還は累計1万トンを跨いだときだけログが出る',
    logsReturnCross.some((l) => l.includes('累計12,000トン'))
    && logsReturnNext.length === 0 && logsReturnNoCross.length === 0,
    JSON.stringify({ logsReturnCross, logsReturnNext, logsReturnNoCross }));
  const mkAxisStart = (player) => { const st = mk(1941, 6); st.playerSide = player;
    st.historical.shipping.DE.cargo = Math.round(st.historical.shipping.DE.cargo * 0.6);
    st.historical.shipping.IT.cargo = Math.round(st.historical.shipping.IT.cargo * 0.6); return st; };
  const logsAxisDe = []; off.processAxisOffmapShipping(mkAxisStart('DE'), logsAxisDe, 3);
  const logsAxisEnemy = []; off.processAxisOffmapShipping(mkAxisStart('JP'), logsAxisEnemy, 3);
  check('表示細部: 独伊起工は本人だけに費用・工期付きでログが出る',
    logsAxisDe.some((l) => l.includes('ドイツで貨物船20,000トンを起工') && l.includes('鉄鋼') && l.includes('工期約240日'))
    && !logsAxisDe.some((l) => l.includes('イタリアで')) && logsAxisEnemy.length === 0,
    JSON.stringify({ logsAxisDe, logsAxisEnemy }));
  const mkAxisArrival = (cargo) => { const st = mk(1941, 6); st.playerSide = 'DE';
    hist.setPair(st, 'DE', 'UK', { alignment: 'hostile', war: true });
    st.historical.shipping.DE.cargo = cargo;
    off.ensureAxisOffmap(st).DE.queue = [{ key: 'cargo', tonnage: 20000, daysLeft: 3,
      paidCost: { iron: 44, machineTools: 2 }, paidSkilled: 400 }]; return st; };
  const logsAxisArrival = []; off.processAxisOffmapShipping(mkAxisArrival(100000), logsAxisArrival, 3);
  const logsAxisArrivalZero = []; off.processAxisOffmapShipping(mkAxisArrival(99999999), logsAxisArrivalZero, 3);
  check('表示細部: 独伊完成は実増加分・上限時は実増加ゼロを出す',
    logsAxisArrival.some((l) => l.includes('実増加19,600トン'))
    && logsAxisArrivalZero.some((l) => l.includes('船腹上限') && l.includes('実増加は0トン')),
    JSON.stringify({ logsAxisArrival, logsAxisArrivalZero }));
  const stAxisCancel = mk(1943, 10); stAxisCancel.playerSide = 'IT';
  hist.setPair(stAxisCancel, 'IT', 'UK', { alignment: 'hostile', war: true });
  const poolsIt = globalThis.SolomonStrategicTrade.ensureTradePools(stAxisCancel).IT;
  poolsIt.iron.stock = 100; poolsIt.machineTools.stock = 10;
  stAxisCancel.historical.mobilization.IT.skilled = 1000;
  off.ensureAxisOffmap(stAxisCancel).IT.queue = [{ key: 'cargo', tonnage: 15000, daysLeft: 100,
    paidCost: { iron: 40, machineTools: 2 }, paidSkilled: 300 }];
  const logsAxisCancel = []; off.processAxisOffmapShipping(stAxisCancel, logsAxisCancel, 3);
  check('表示細部: 独伊建造中止は原資半分の返還を本人だけにログし実際に戻す',
    logsAxisCancel.some((l) => l.includes('イタリアの貨物船15,000トンの建造を中止')
      && l.includes('鉄鋼16・工作機械1・熟練工150名'))
    && poolsIt.iron.stock === 116 && poolsIt.machineTools.stock === 11
    && stAxisCancel.historical.mobilization.IT.skilled === 1150,
    JSON.stringify({ logsAxisCancel, iron: poolsIt.iron.stock }));
  // セーブ往復（新台帳）
  const backCn = econ.importStrategicSaveData(econ.exportStrategicSaveData(stCn));
  check('経済残提案: 輸入資金・移管台帳がセーブ往復で残る',
    Boolean(backCn.chinaProcurement?.importFunds)
    && Boolean(off.ensureShippingTransfers(backCn)));
} catch (e) { check('経済・調達残提案回帰', false, e.stack); }



console.log('[全拠点点検 判断1〜4・10] 経済・資源の推し案実装回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy,
    trade = globalThis.SolomonStrategicTrade;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  const B = (id) => st.bases.find((b) => b.id === id);
  const sumInd = (owner, key) => st.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.industry?.[key] || 0), 0);
  const sumProd = (owner, key) => st.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.prodPerTurn?.[key] || 0), 0);
  // 判断1: 米国西海岸集約の明示と産地是正（鉱山→地図外流入・貿易枠）
  check('判断1: 西海岸4拠点に集約明示があり、ボーキサイト鉱山ゼロ・鉄鉱3Lv・製鉄7Lv・炭鉱2Lv（デンバー分）',
    ['seattle', 'san_francisco', 'san_diego', 'los_angeles'].every((id) => B(id).name.includes('集約'))
    && sumInd('US', 'bauxiteMine') === 0 && sumInd('US', 'ironMine') === 3
    && sumInd('US', 'steelWorks') === 7 && sumInd('US', 'coalMine') === 2 /* デンバー製鉄・炭鉱（流入相殺） */
    && sumInd('US', 'aluminumSmelter') === 4 && sumInd('US', 'refinery') === 8
    && st.bases.filter((b) => b.owner === 'US')
      .reduce((a, b) => a + Object.values(b.industry).reduce((x, v) => x + v, 0), 0) === 106 /* アメリカ本土追加の純増＋デンバー・エルパソ工業9Lv−集約移転6Lv */);
  check('判断1・10: 貿易校正後の米国初期補充が従来級を保つ（鉄鋼250・鉄鉱300・ボ鉱101・石炭188・屑鉄452）',
    trade.getTradeSupplyPerTurn(st, 'US', 'iron') === 250
    && trade.getTradeSupplyPerTurn(st, 'US', 'ironOre') === 300
    && trade.getTradeSupplyPerTurn(st, 'US', 'bauxite') === 101
    && trade.getTradeSupplyPerTurn(st, 'US', 'coal') === 188
    && trade.getTradeSupplyPerTurn(st, 'US', 'scrapIron') === 452 /* サクラメント屑鉄産出の純増分 */);
  // 判断2: 中国・ソ連の段階削減（実在兵工廠8拠点は残す）
  check('判断2: 中国炭鉱14Lv・弾薬10Lv（漢陽・太原・南京・鞏県・済南・西安・成都・広州を残置）、ソ連炭鉱11Lv・弾薬3Lv・民需23Lv（拠点追加第2段階分込み）',
    sumInd('CN', 'coalMine') === 14 && sumInd('CN', 'ammoFactory') === 10
    && ['wuhan', 'taiyuan', 'nanjing', 'zhengzhou', 'jinan', 'xian', 'chengdu', 'guangzhou']
      .every((id) => (B(id).industry.ammoFactory || 0) >= 1)
    && sumInd('SU', 'coalMine') === 11 && sumInd('SU', 'ammoFactory') === 3
    && sumInd('SU', 'civilianFactory') === 23
    && sumProd('CN', 'coal') === 1120 && sumProd('SU', 'coal') === 880);
  // 判断3: 日本セメント800級（固有87＋工場720）
  check('判断3: 日本セメント807/T（固有87＋工場720）で固有係数は0.02',
    sumProd('JP', 'cement') === 807
    && st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.innateCementProd || 0), 0) === 87
    && sumInd('JP', 'cementPlant') * 40 === 720
    && world.BASE_PRODUCTION_BALANCE.cementInnateRate === 0.02);
  // 判断4・1: 地図外流入は不足分だけを補い、同ターン再呼び出しで二重化しない
  const inflow = econ.processOffmapResourceInflow(st);
  const ironOf = (side) => inflow.byFaction[side].find((e) => e.resourceKey === 'iron');
  const stockSum = () => st.bases.reduce((a, b) => a + (b.iron || 0) + (b.bauxite || 0), 0);
  const beforeSecond = stockSum();
  econ.processOffmapResourceInflow(st);
  check('判断4: 鉄鋼流入は不足分×充足率（SU210・CN251・TH60・AU66・UK66・NL70・US491、米ボ鉱320・セメント260・石炭454）で二重化しない（デンバー製鉄・セメント追加でUS鉄鋼556→491・セメント300→260）',
    ironOf('SU').inflow === 210 && ironOf('CN').inflow === 251 && ironOf('TH').inflow === 60
    && ironOf('AU').inflow === 66 && ironOf('UK').inflow === 66 && ironOf('NL').inflow === 70
    && ironOf('US').inflow === 491
    && inflow.byFaction.US.find((e) => e.resourceKey === 'bauxite').inflow === 320
    && inflow.byFaction.US.find((e) => e.resourceKey === 'cement').inflow === 260
    && inflow.byFaction.US.find((e) => e.resourceKey === 'coal').inflow === 454
    && stockSum() === beforeSecond,
    JSON.stringify(inflow.byFaction));
  // 援蒋ルート鉄鋼との二重計上防止・遮断条件。今ターン納入予定で判定するため、
  // 開始ターン（稼働フラグ未設定）でも差引が効く
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAid);
  stAid.eraYear = 1937; stAid.eraMonth = 11; // 香港・仏印・西北ルート稼働期
  const cnAid = econ.processOffmapResourceInflow(stAid).byFaction.CN[0];
  const stAidStart = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAidStart);
  stAidStart.eraYear = 1937; stAidStart.eraMonth = 7; // 香港ルート開始月・フラグ未設定
  const cnAidStart = econ.processOffmapResourceInflow(stAidStart).byFaction.CN[0];
  const stNorthwest = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stNorthwest);
  stNorthwest.eraYear = 1937; stNorthwest.eraMonth = 11;
  stNorthwest.bases.find((b) => b.id === 'guangzhou').owner = 'JP'; // 香港ルート遮断
  stNorthwest.bases.find((b) => b.id === 'haiphong').owner = 'JP'; // 仏印ルート遮断
  hist.setPair(stNorthwest, 'JP', 'CN', { alignment: 'hostile', war: true });
  const cnNorthwest = econ.processOffmapResourceInflow(stNorthwest).byFaction.CN[0];
  const stBlock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stBlock);
  ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo', 'tashkent'].forEach((id) => {
    stBlock.bases.find((b) => b.id === id).owner = 'JP';
  }); // 入口6拠点とも喪失（拠点追加第2段階2027-01-01）
  hist.setPair(stBlock, 'JP', 'CN', { alignment: 'hostile', war: true });
  const blocked = econ.processOffmapResourceInflow(stBlock).byFaction;
  check('判断4: 援蒋鉄鋼100/Tを差し引き、開始ターンから差引が効き、西北のみでは係数0.8が付かず、シベリア鉄道入口6拠点喪失でソ連流入が細る',
    cnAid.aidOffset === 100 && cnAid.inflow === 151
    && cnAidStart.aidOffset === 55 && cnAidStart.inflow === 196
    && cnNorthwest.aidOffset === 0 && cnNorthwest.factor === 0.7
    && blocked.SU[0].factor === 0.15 && blocked.SU[0].need === 140 && blocked.SU[0].inflow === 21 /* イルクーツク弾薬分も需要から外れる */
    && blocked.CN[0].factor === 0.7 && blocked.CN[0].inflow === 176,
    JSON.stringify({ cnAid, cnAidStart, cnNorthwest, su: blocked.SU[0], cn: blocked.CN[0] }));
  // 旧セーブ: 旧施設Lvが残っても流入は需要不足分までで、セメント固有は現行へ同期、v3不変
  const rawOld = JSON.parse(api.exportStrategicSaveData(st));
  rawOld.offmapInflowTurn = 9999;
  const setInd = (id, key, v) => { const b = rawOld.bases.find((x) => x.id === id); b.industry = { ...(b.industry || {}), [key]: v }; };
  setInd('san_francisco', 'bauxiteMine', 3); setInd('tangshan', 'coalMine', 4);
  ['shanghai', 'changsha', 'chongqing', 'kunming'].forEach((id) => setInd(id, 'ammoFactory', 1));
  const backOld = api.importStrategicSaveData(JSON.stringify(rawOld));
  const cnAmmoOld = backOld.bases.filter((b) => b.owner === 'CN')
    .reduce((a, b) => a + (b.industry?.ammoFactory || 0), 0);
  backOld.currentTurn = (backOld.currentTurn || 1) + 1;
  const cnInflowOld = econ.processOffmapResourceInflow(backOld).byFaction.CN[0];
  check('判断1〜4・10: 旧セーブ移行で二重化・負値がなく、流入は旧需要の不足分まで（v3不変）',
    backOld.saveFormatVersion === 3 && backOld.offmapInflowTurn <= backOld.currentTurn
    && backOld.bases.find((b) => b.id === 'san_francisco').industry.bauxiteMine <= 1
    && cnAmmoOld === 14 && cnInflowOld.need === 980 && cnInflowOld.inflow === 363
    && backOld.bases.filter((b) => b.owner === 'JP')
      .reduce((a, b) => a + (b.prodPerTurn?.cement || 0), 0) === 807
    && backOld.bases.every((b) => Object.values(b.industry || {}).every((v) => v >= 0)),
    JSON.stringify({ cnAmmoOld, cnInflowOld }));
  // wiki明示
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('判断1・4: wikiに西海岸集約と鉄鋼流入の遮断条件が明記される',
    wikiSrc.includes('東海岸・中西部の工業力も集約')
    && wikiSrc.includes('シベリア鉄道（イルクーツクとクラスノヤルスクの両方を失うとほぼ止まります）')
    && wikiSrc.includes('鉄鋼70→弾薬70'));
} catch (e) { check('全拠点点検 判断1〜4・10回帰', false, e.stack); }



console.log('[監査修正E] 地図外流入上限・商船石炭・旧セーブ冪等回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy,
    trade = globalThis.SolomonStrategicTrade;
  // 上限: 全拠点弾薬工場Lv8でも流入は capPerTurn で止まる（転用二重取り防止）
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCap);
  stCap.bases.filter((b) => b.owner === 'US').forEach((b) => { b.industry.ammoFactory = 8; });
  const capIron = econ.processOffmapResourceInflow(stCap).byFaction.US
    .find((e) => e.resourceKey === 'iron');
  check('監査修正E: 弾薬工場Lv8全拠点でも鉄鋼流入は上限737/Tで止まる（デンバー製鉄追加で834→737）',
    capIron.inflow === 737 && capIron.capPerTurn === 737, JSON.stringify(capIron));
  // 在庫連動: 需要拠点の在庫が需要20ターン分を超えると流入は止まる
  const stStock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stStock);
  stStock.bases.filter((b) => b.owner === 'US' && (b.industry.ammoFactory || 0) > 0)
    .forEach((b) => { b.iron = 99999; });
  const stockIron = econ.processOffmapResourceInflow(stStock).byFaction.US
    .find((e) => e.resourceKey === 'iron');
  check('監査修正E: 在庫が需要の20ターン分を超えると鉄鋼流入が止まる',
    stockIron.stockFactor === 0 && stockIron.inflow === 0, JSON.stringify(stockIron));
  // 英蘭の減衰: 英国は欧州交戦で0.7、蘭は1940年5月以降0.35
  const stUk = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stUk);
  hist.setPair(stUk, 'UK', 'DE', { alignment: 'hostile', war: true });
  const ukWar = econ.processOffmapResourceInflow(stUk).byFaction.UK[0];
  const stNl = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stNl);
  stNl.eraYear = 1940; stNl.eraMonth = 6;
  const nlOcc = econ.processOffmapResourceInflow(stNl).byFaction.NL[0];
  check('監査修正E: 英国流入は欧州交戦で減衰し、蘭流入は1940年5月以降に減衰する',
    ukWar.factor === 0.7 && ukWar.inflow === 46 && nlOcc.factor === 0.35 && nlOcc.inflow === 25,
    JSON.stringify({ ukWar, nlOcc }));
  // 商船石炭: 地図外本土分を認め、地図内分だけが拠点在庫・貿易校正へ効く
  const stCoal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCoal);
  const usCoal = hist.merchantCoalNeed(stCoal, 'US');
  const ukCoal = hist.merchantCoalNeed(stCoal, 'UK');
  const jpCoal = hist.merchantCoalNeed(stCoal, 'JP');
  check('監査修正E: 商船石炭は米英が本土分大半・日本は地図内中心で、貿易校正と整合する',
    usCoal.total === 680 && usCoal.mapNeed === 34
    && ukCoal.total === 1058 && ukCoal.mapNeed === 32
    && jpCoal.mapNeed > jpCoal.offmapNeed
    && trade.partnerDomesticDemand(stCoal, 'US', 'coal') === 614 /* デンバー製鉄・セメント窯の石炭需要 */
    && trade.partnerDomesticDemand(stCoal, 'UK', 'coal') === 182
    && trade.getTradeSupplyPerTurn(stCoal, 'US', 'coal') === 188,
    JSON.stringify({ usCoal, ukCoal, jpCoal }));
  // 40ターン進行で米英石炭が枯渇せず製鉄が崩れない
  stCoal.rngSeed = 424242; stCoal.weatherSeed = 777;
  const coalOf = (side) => stCoal.bases.filter((b) => b.owner === side)
    .reduce((a, b) => a + (b.coal || 0), 0);
  const usCoalStart = coalOf('US'), ukCoalStart = coalOf('UK');
  for (let i = 0; i < 40; i++) api.processStrategicTurn(stCoal);
  const steelShortage = stCoal.bases
    .filter((b) => ['US', 'UK'].includes(b.owner) && (b.industry.steelWorks || 0) > 0)
    .some((b) => b.industryStatus?.steelWorks?.shortageKey === 'coal');
  check('監査修正E: 40ターン進行で米英石炭が枯渇せず製鉄が石炭不足にならない',
    coalOf('US') >= usCoalStart && coalOf('UK') >= ukCoalStart && !steelShortage,
    `US ${Math.round(usCoalStart)}->${Math.round(coalOf('US'))} UK ${Math.round(ukCoalStart)}->${Math.round(coalOf('UK'))}`);
  // 旧セーブ油田再配分: 1937年でも走り、投資済み6/1は往復2回でも消えない
  const mkSave = (eraYear, palOil, tarOil) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const raw = JSON.parse(api.exportStrategicSaveData(st));
    raw.eraYear = eraYear;
    raw.bases.find((b) => b.id === 'batavia').industry.oilField = palOil;
    raw.bases.find((b) => b.id === 'tarakan').industry.oilField = tarOil;
    return JSON.stringify(raw);
  };
  const oilOf = (st, id) => st.bases.find((b) => b.id === id).industry.oilField;
  const back1937 = api.importStrategicSaveData(mkSave(1937, 5, 1));
  const backInvested1 = api.importStrategicSaveData(mkSave(1937, 6, 1));
  const backInvested2 = api.importStrategicSaveData(api.exportStrategicSaveData(backInvested1));
  const backMigrated2 = api.importStrategicSaveData(api.exportStrategicSaveData(back1937));
  check('監査修正E: 油田再配分は1937年セーブでも走り、投資済み・往復2回で冪等',
    oilOf(back1937, 'batavia') === 4 && oilOf(back1937, 'tarakan') === 2
    && oilOf(backMigrated2, 'batavia') === 4 && oilOf(backMigrated2, 'tarakan') === 2
    && oilOf(backInvested1, 'batavia') === 6 && oilOf(backInvested1, 'tarakan') === 1
    && oilOf(backInvested2, 'batavia') === 6 && oilOf(backInvested2, 'tarakan') === 1);
} catch (e) { check('監査修正E回帰', false, e.stack); }


console.log('[経済・調達＋歴史係数] 占領工期・船腹下限・英国移管・中国資金/兵工廠・沿岸徴用船回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy,
    off = globalThis.SolomonStrategicOffmap, transport = globalThis.SolomonStrategicTransport,
    ai = globalThis.SolomonStrategicAI, stock = globalThis.SolomonStrategicStockpile;
  const mk = (y = 1935, m = 1, player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    st.eraYear = y; st.eraMonth = m; hist.ensureHistoricalSystems(st); return st;
  };
  const give = (b) => { ['iron', 'cement', 'ammo', 'heavyOil', 'machineTools', 'coal', 'aluminum', 'avgas', 'diesel']
    .forEach((k) => { b[k] = Math.max(b[k] || 0, 5000); }); return b; };

  // 1. 占領逓減工期: 治安70で従来値（作業速度1）、治安低下で施設・艦艇・
  // 工場（鉄道車両）・港湾拡張の工期が伸びる。表示と実行は同一見積もり。
  {
    const st = mk();
    const tokyo = give(st.bases.find((b) => b.id === 'tokyo'));
    tokyo.security = 70; delete tokyo.allyBurdenFactor;
    const fac70 = econ.facilityConstructionQuote(st, tokyo, 'cementPlant', 'JP').days;
    const entry = world.getAvailableBuildCatalog(st, 'JP')[0];
    const ship70 = econ.quoteShipConstructionDays(st, tokyo, entry, entry.resourceCost?.iron || 100);
    const rail70 = stock.startRailVehicleProduction(st, tokyo, 'railWagon', 'JP');
    const st2 = mk();
    const tokyo2 = give(st2.bases.find((b) => b.id === 'tokyo'));
    tokyo2.security = 10; delete tokyo2.allyBurdenFactor;
    const facLow = econ.facilityConstructionQuote(st2, tokyo2, 'cementPlant', 'JP').days;
    const shipLow = econ.quoteShipConstructionDays(st2, tokyo2, entry, entry.resourceCost?.iron || 100);
    const railLow = stock.startRailVehicleProduction(st2, tokyo2, 'railWagon', 'JP');
    check('占領工期: 治安70で作業速度1・治安低下で施設/艦艇/工場工期が伸びる',
      econ.occupationWorkRate({ owner: 'JP', security: 70 }) === 1
      && Math.abs(econ.occupationWorkRate({ owner: 'JP', security: 38 })
        - Math.sqrt(econ.occupationProductionMul({ owner: 'JP', security: 38 }))) < 1e-9
      && facLow > fac70 && shipLow > ship70
      && rail70.ok && railLow.ok && railLow.job.daysLeft > rail70.job.daysLeft,
      JSON.stringify({ fac70, facLow, ship70, shipLow, rail70: rail70.job?.daysLeft, railLow: railLow.job?.daysLeft }));
  }

  // 2. 船腹下限: ちょうど25%は可、1トン下回ると不可。客船・特設建造経路も同じ。
  {
    const st = mk(1940, 1, 'UK');
    const bombay = give(st.bases.find((b) => b.id === 'bombay'));
    const floor = hist.SHIPPING_BASE.UK.cargo * 0.25;
    st.historical.mobilization.UK.skilled = 100000;
    st.historical.mobilization.UK.navalCrew = 1000000;
    st.historical.shipping.UK.cargo = floor + 7000;
    const qExact = econ.requisitionedTransportQuote(st, bombay, 'UK');
    st.historical.shipping.UK.cargo = floor + 6999;
    const qBelow = econ.requisitionedTransportQuote(st, bombay, 'UK');
    st.historical.shipping.UK.cargo = floor + 14999;
    const qLiner = econ.requisitionedTransportQuote(st, bombay, 'UK', 'uk_hmt_liner_tp');
    check('船腹下限: ちょうど初期25%は可・下回る徴用（客船含む）は不可',
      !qExact.blockers.some((x) => x.includes('25%'))
      && qBelow.blockers.some((x) => x.includes('25%'))
      && qLiner.blockers.some((x) => x.includes('25%')),
      JSON.stringify({ exact: qExact.blockers, below: qBelow.blockers, liner: qLiner.blockers }));
    // 建造経路（特設輸送船）でも迂回できず、労働力を消費しない
    const stJ = mk();
    const yard = give(stJ.bases.find((b) => b.isDockyard && b.owner === 'JP' && (b.portLv || 0) >= 4));
    const jpFloor = hist.SHIPPING_BASE.JP.cargo * 0.25;
    const ton = hist.requisitionedClassTonnage('tp_transport');
    stJ.historical.shipping.JP.cargo = jpFloor + ton - 1;
    const skilled0 = stJ.historical.mobilization.JP.skilled;
    const rBuild = econ.startShipConstruction(stJ, yard, 'tp_transport', '', 'JP');
    check('船腹下限: 特設艦艇の建造経路でも迂回できず労働力を消費しない',
      ton > 0 && !rBuild.ok && rBuild.reason.includes('25%')
      && stJ.historical.mobilization.JP.skilled === skilled0,
      JSON.stringify({ ton, rBuild, skilled0, skilled: stJ.historical.mobilization.JP.skilled }));
  }

  // 2b. 徴用解除: 屑鉄なし・船腹のみ返還・積載中不可・文面統一
  {
    const st = mk(1940, 1, 'UK');
    const bombay = st.bases.find((b) => b.id === 'bombay');
    const ship = { name: '沿岸徴用船テスト', classKey: 'uk_india_coastal_tp', mods: [], airUnits: {},
      paidShippingTonnage: 3000 };
    const fleet = { id: 'test_coastal_fleet', owner: 'UK', dockedBaseId: 'bombay', ships: [ship], troopLoad: [] };
    st.fleets.push(fleet);
    const q = econ.shipScrapQuote(st, fleet, ship, 'UK');
    fleet.troopLoad = [{ manpower: 100 }];
    const qLoaded = econ.shipScrapQuote(st, fleet, ship, 'UK');
    fleet.troopLoad = [];
    const cargo0 = st.historical.shipping.UK.cargo;
    const r = econ.scrapShip(st, fleet.id, ship.name, 'UK');
    check('徴用解除: 文面は商船へ返還・屑鉄なし・船腹のみ戻り積載中は不可',
      q.actionLabel === '徴用解除（商船へ返還）' && q.scrapIronBack === 0 && q.ironBack === 0
      && !qLoaded.ok && qLoaded.reason.includes('徴用解除')
      && r.ok && r.summary.includes('徴用解除') && r.summary.includes('生涯枠も回復しません')
      && st.historical.shipping.UK.cargo === cargo0 + 3000,
      JSON.stringify({ q: q.actionLabel, loaded: qLoaded.reason, summary: r.summary }));
    void bombay;
  }

  // 3. 英国移管: 前倒し増量と相殺（カナダ削減＋AI目標引き下げ）、長期上限
  {
    const T = off.UK_TRANSFER;
    const offset = (600000 - T.canada.cap)
      + hist.SHIPPING_BASE.UK.cargo * (0.88 - ai.aiAbstractTargetRatio(mk(), 'UK', 'merchantCargo', true));
    check('英国移管: 接収用船90万/1800・カナダFort型中心1942年開始30万・相殺が増量以上',
      T.charter.cap === 900000 && T.charter.perTurn === 1800
      && T.canada.cap === 300000 && T.canada.from[0] === 1942
      && T.usBuilt.cap === 1440000 && offset >= T.charter.cap - 360000,
      JSON.stringify({ T, offset }));
    const st = mk(1939, 9);
    hist.setPair(st, 'UK', 'DE', { alignment: 'hostile', war: true });
    hist.setPair(st, 'JP', 'US', { alignment: 'hostile', war: true });
    let turn = 1;
    for (let y = 1939; y <= 1946; y++) {
      for (let m = 1; m <= 12; m++) {
        if (y === 1939 && m < 9) continue;
        st.eraYear = y; st.eraMonth = m;
        for (let i = 0; i < 10; i++) { st.currentTurn = turn++; off.processUkShippingTransfers(st, [], 3); }
      }
    }
    const tr = off.ensureShippingTransfers(st);
    const ukCargoPeak = st.historical.shipping.UK.cargo;
    // 用船返還: 欧州交戦終了後
    hist.setPair(st, 'UK', 'DE', { alignment: 'neutral', war: false });
    st.eraYear = 1946; st.eraMonth = 1;
    for (let i = 0; i < 40; i++) { st.currentTurn = turn++; off.processUkShippingTransfers(st, [], 3); }
    check('英国移管: 長期推移で各枠上限を超えず、戦後に用船返還が進む',
      tr.totals.charter <= T.charter.cap && tr.totals.usBuilt <= T.usBuilt.cap
      && tr.totals.canada <= T.canada.cap && tr.totals.tanker <= T.tanker.cap
      && tr.totals.charter > 0 && tr.charterReturned > 0,
      JSON.stringify({ totals: tr.totals, returned: tr.charterReturned, ukCargoPeak }));
  }

  // 4. 中国輸入資金: 時代係数・収入停止・1942年借款一回限り（旧セーブ含む）
  {
    const st = mk(1938, 6);
    const baseSt = { effectivePortWeight: 10, hkOpen: false, atWarJP: true, importFactor: 1 };
    const inc1938 = transport.chinaImportFundsIncome(st, { ...baseSt, year: 1938 });
    const inc1941 = transport.chinaImportFundsIncome(st, { ...baseSt, year: 1941 });
    const inc1942 = transport.chinaImportFundsIncome(st, { ...baseSt, year: 1942 });
    const incStop = transport.chinaImportFundsIncome(st, { ...baseSt, year: 1938, importFactor: 0 });
    check('中国資金: 1937-40年は厚く1941年以降は細り、輸入停止で収入も停止',
      transport.chinaImportEraFactor(1936) === 1 && transport.chinaImportEraFactor(1940) === 1.2
      && transport.chinaImportEraFactor(1941) === 0.8 && transport.chinaImportEraFactor(1942) === 0.65
      && inc1938 > inc1941 && inc1941 > inc1942 && incStop === 0,
      JSON.stringify({ inc1938, inc1941, inc1942, incStop }));
    const mkLoan = (y, usJpWar = true) => {
      const s = mk(y, 6, 'CN');
      if (usJpWar) hist.setPair(s, 'US', 'JP', { alignment: 'hostile', war: true });
      // 輸入港を全て失わせ収入ゼロにし、借款だけを見る
      s.bases.forEach((b) => { if (b.owner === 'CN' && b.id !== 'chongqing') b.owner = 'JP'; });
      const cp = transport.ensureChinaProcurement(s);
      cp.importFunds.balance = 100; cp.importFunds.lastTurn = 0;
      delete cp.importFunds.usLoan1942Received; // 旧セーブ相当
      transport.ensureChinaProcurement(s);
      s.currentTurn = 10;
      const logs = [];
      transport.processChinaProcurement(s, { year: y, month: 6 }, logs);
      const after1 = cp.importFunds.balance;
      s.currentTurn = 11;
      transport.processChinaProcurement(s, { year: y, month: 6 }, logs);
      return { cp, after1, logs };
    };
    const loan42 = mkLoan(1942);
    const loan43 = mkLoan(1943); // 1942年以降の旧セーブでも次ターン受領可
    const loanPeace = mkLoan(1942, false); // 日米和平では発火しない
    check('中国資金: 1942年米国借款は一回限り最大120・旧セーブでも二重付与なし',
      loan42.after1 === 220 && loan42.cp.importFunds.balance === 220
      && loan42.cp.importFunds.usLoanTotal === 120
      && loan43.after1 === 220 && loan43.cp.importFunds.balance === 220
      && loanPeace.after1 === 100 && !loanPeace.cp.importFunds.usLoan1942Received,
      JSON.stringify({ a: loan42.after1, b: loan42.cp.importFunds.balance, c: loan43.after1 }));
  }

  // 5. 中国兵工廠移転: 条件・合計上限・冪等・重慶喪失不発・二重なし
  {
    const mkArsenal = (y) => {
      const s = mk(y, 6, 'CN');
      hist.setPair(s, 'CN', 'JP', { alignment: 'hostile', war: true });
      return s;
    };
    const ammoOf = (s, id) => s.bases.find((b) => b.id === id).industry?.ammoFactory || 0;
    const totalAmmo = (s) => s.bases.filter((b) => b.owner === 'CN')
      .reduce((a, b) => a + (b.industry?.ammoFactory || 0), 0);
    const st = mkArsenal(1938);
    const total0 = totalAmmo(st);
    transport.processChinaProcurement(st, { year: 1938, month: 6 }, []);
    const cq1 = ammoOf(st, 'chongqing');
    st.currentTurn = 99;
    transport.processChinaProcurement(st, { year: 1938, month: 7 }, []);
    // 1940年昆明: 合計11Lvのままでは発火せず、主要兵工廠喪失で開く
    st.currentTurn = 100;
    transport.processChinaProcurement(st, { year: 1940, month: 6 }, []);
    const kmBlocked = ammoOf(st, 'kunming');
    const nanjing = st.bases.find((b) => b.id === 'nanjing');
    if (nanjing.owner === 'CN') nanjing.owner = 'JP';
    st.currentTurn = 101;
    transport.processChinaProcurement(st, { year: 1940, month: 7 }, []);
    const km1 = ammoOf(st, 'kunming');
    const stLost = mkArsenal(1938);
    stLost.bases.find((b) => b.id === 'chongqing').owner = 'JP';
    transport.processChinaProcurement(stLost, { year: 1938, month: 6 }, []);
    const st1941 = mkArsenal(1941);
    st1941.bases.find((b) => b.id === 'chongqing').industry.ammoFactory = 2;
    st1941.bases.find((b) => b.id === 'kunming').industry.ammoFactory = 2;
    transport.processChinaProcurement(st1941, { year: 1941, month: 6 }, []);
    check('兵工廠移転: 1938重慶+1・合計上限で昆明保留・喪失で開通・冪等・重慶喪失不発・1941二重なし',
      total0 === 10 && cq1 === 1 && ammoOf(st, 'chongqing') === 1
      && kmBlocked === 0 && km1 === 1 && totalAmmo(st) <= 11
      && ammoOf(stLost, 'chongqing') === 0
      && ammoOf(st1941, 'chongqing') === 2 && ammoOf(st1941, 'kunming') === 2,
      JSON.stringify({ total0, cq1, kmBlocked, km1, total: totalAmmo(st) }));
  }

  // 6. 沿岸徴用船: 港制限・生涯上限・AI代替（対象港のみ・目標共通）
  {
    const st = mk(1940, 1, 'UK');
    st.historical.mobilization.UK.skilled = 100000;
    st.historical.mobilization.UK.navalCrew = 1000000;
    const bombay = give(st.bases.find((b) => b.id === 'bombay'));
    const hongKong = give(st.bases.find((b) => b.id === 'hong_kong'));
    const qBombay = econ.requisitionedTransportQuote(st, bombay, 'UK', 'uk_india_coastal_tp');
    const qHk = econ.requisitionedTransportQuote(st, hongKong, 'UK', 'uk_india_coastal_tp');
    check('沿岸徴用船: 対象港でのみ見積もり可・対象外港は理由付き不可・生涯12隻',
      qBombay.spec?.lifetimeCap === 12 && !qBombay.blockers.some((x) => x.includes('対象外'))
      && qHk.blockers.some((x) => x.includes('インド・セイロン・海峡植民地方面'))
      && world.limitedCapOf('ship', 'uk_india_coastal_tp')?.total === 12,
      JSON.stringify({ bombay: qBombay.blockers, hk: qHk.blockers }));
    // AI代替: 通常徴用は資材不足で取れず、沿岸船だけ取れる状態にする
    const stAi = mk(1940, 6);
    stAi.historical.mobilization.UK.skilled = 100000;
    stAi.historical.mobilization.UK.navalCrew = 1000000;
    stAi.bases.filter((b) => b.owner === 'UK').forEach((b) => { b.iron = 0; b.cement = 0; b.ammo = 0; });
    const bombayAi = stAi.bases.find((b) => b.id === 'bombay');
    bombayAi.iron = 14; bombayAi.cement = 7; bombayAi.ammo = 7;
    const started = ai.runAiRequisition(stAi, 'UK', true);
    const coastalJobs = (stAi.buildQueue || []).filter((q) => q.classKey === 'uk_india_coastal_tp');
    check('沿岸徴用船: AIは対象港でのみ代替使用し輸送目標を二重確保しない',
      started === 1 && coastalJobs.length === 1 && coastalJobs[0].baseId === 'bombay',
      JSON.stringify({ started, jobs: coastalJobs.map((q) => [q.classKey, q.baseId]) }));
  }

  // 7. 実装済み項目の同期確認（係数は変えない）
  {
    const inflow = world.OFFMAP_RESOURCE_INFLOW;
    const wiki = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('実装済み同期: UK/NL鉄鋼流入上限・セメント・Ocean・リバティ/Fort明記',
      inflow.UK[0].capPerTurn === 99 && inflow.NL[0].capPerTurn === 105
      && world.REFINING_RECIPES.cementPlant.outputsPerLv.cement === 40
      && wiki.includes('Ocean型・リバティ型等の一部') && wiki.includes('Fort型中心')
      && Boolean(globalThis.SolomonShips.SHIP_CLASSES.ro_boat_ss),
      JSON.stringify({ uk: inflow.UK[0].capPerTurn, nl: inflow.NL[0].capPerTurn }));
  }

  // 8. 監査2026-12-27: 兵工廠同時発火・生涯台帳＋キュー・支払い記録クランプ
  {
    const stSim = mk(1940, 6, 'CN');
    hist.setPair(stSim, 'CN', 'JP', { alignment: 'hostile', war: true });
    transport.processChinaProcurement(stSim, { year: 1940, month: 6 }, []);
    const simTotal = stSim.bases.filter((b) => b.owner === 'CN')
      .reduce((a, b) => a + (b.industry?.ammoFactory || 0), 0);
    check('監査: 兵工廠1940年初回判定でも合計11Lvで止まる（同時発火なし）',
      simTotal === 11, JSON.stringify({ simTotal }));
    const stCap = mk(1940, 1, 'UK');
    stCap.limitedUnitLedger = stCap.limitedUnitLedger || {};
    stCap.limitedUnitLedger.UK = { 'ship:uk_india_coastal_tp': 11 };
    stCap.buildQueue.push({ id: 'capq', kind: 'requisition', owner: 'UK',
      baseId: 'bombay', classKey: 'uk_india_coastal_tp', shipName: 'capq', daysLeft: 10 });
    check('監査: 生涯台帳11＋キュー1で残枠0（13隻目を開始できない）',
      world.limitedCapRoom(stCap, 'UK', 'ship', 'uk_india_coastal_tp') === 0,
      JSON.stringify({ room: world.limitedCapRoom(stCap, 'UK', 'ship', 'uk_india_coastal_tp') }));
    const stPaid = mk(1940, 1, 'UK');
    const bombayPaid = give(stPaid.bases.find((b) => b.id === 'bombay'));
    const fleetPaid = { id: 'paidfleet', owner: 'UK', type: 'TP',
      dockedBaseId: 'bombay', lat: bombayPaid.lat, lon: bombayPaid.lon,
      cargoLoad: {}, troopLoad: [],
      ships: [{ name: 'paidship', classKey: 'uk_india_coastal_tp', mods: [],
        airUnits: {}, paidShippingTonnage: 9999999 }] };
    stPaid.fleets.push(fleetPaid);
    const qPaid = econ.shipScrapQuote(stPaid, fleetPaid, fleetPaid.ships[0], 'UK');
    check('監査: 徴用支払い記録は艦級定額へクランプされる',
      qPaid.reqCargoTon === 3000, JSON.stringify({ req: qPaid.reqCargoTon }));
  }
} catch (e) { check('経済・調達＋歴史係数回帰', false, e.stack); }


// AI・経済の残り（2027-01-01）: 戦前近代化AI・港AO自動積載・遮断Δ鮮度・
// 徴用解除損傷割引・占領逓減ライン/施工枠・小型船台・注記
try {
  const econR = globalThis.SolomonStrategicEconomy;
  const aiR = globalThis.SolomonStrategicAI;
  const histR = globalThis.SolomonHistorical;
  const wikiR = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  // 占領逓減: 治安70は従来どおり、治安38でライン6→5・枠3→2、
  // 同盟負担だけでは枠を重ねて罰しない
  const occBase = { owner: 'JP', security: 70,
    industry: { militaryFactory: 6, civilianFactory: 6 } };
  const occ70 = [econR.getFactoryMaxLines(occBase),
    econR.getFacilityConstructionSlots(occBase)];
  occBase.security = 38;
  const occ38 = [econR.getFactoryMaxLines(occBase),
    econR.getFacilityConstructionSlots(occBase)];
  occBase.security = 70; occBase.allyBurdenFactor = 0.82;
  const occAlly = [econR.getFactoryMaxLines(occBase),
    econR.getFacilityConstructionSlots(occBase)];
  check('AI経済残り: 占領逓減はライン数・施工枠へ治安分だけ接続（同盟負担と二重にしない）',
    occ70.join() === '6,3' && occ38.join() === '5,2' && occAlly.join() === '6,3'
    && wikiR.includes('生産ライン数と建設施工枠も'),
    JSON.stringify({ occ70, occ38, occAlly }));
  // 小型船台: 工廠なし陣営でも小型哨戒艦艇は起工可・同時1隻・大型艦は不可
  const smallResults = [];
  for (const [side, baseId, ck] of [['MAN', 'yingkou', 'aux_gunboat'],
    ['TH', 'bangkok', 'th_rattanakosin_gunboat'],
    ['FR', 'haiphong', 'tahure_aviso']]) {
    const stS2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stS2.eraYear = 1938;
    const baseS2 = stS2.bases.find((b) => b.id === baseId);
    Object.assign(baseS2, { iron: 5000, cement: 5000, ammo: 5000, heavyOil: 5000 });
    const r1 = econR.startShipConstruction(stS2, baseS2, ck, '', side);
    const r2 = econR.startShipConstruction(stS2, baseS2, ck, '', side);
    smallResults.push([side, r1.ok, r2.ok]);
  }
  const stBig = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const yingkou = stBig.bases.find((b) => b.id === 'yingkou');
  Object.assign(yingkou, { iron: 9000, cement: 9000, ammo: 9000, heavyOil: 9000 });
  const bigR = econR.startShipConstruction(stBig, yingkou, 'kongo_bb', '', 'MAN');
  check('AI経済残り: 小型船台で満州国・タイ・仏印が特設/小型哨戒艦艇へ到達（同時1隻・大型艦不可）',
    smallResults.every(([, a, b]) => a && !b) && !bigR.ok
    && histR.shipyardSlots(yingkou, 'PB', 'aux_gunboat') === 1
    && histR.shipyardSlots(yingkou, 'BB', 'kongo_bb') === 0,
    JSON.stringify({ smallResults, big: bigR.reason }));
  // 戦前近代化AI: 1935年日本AIが同時1隻だけ着工し、2回目はレーン満杯で0
  const stRefit = world.createStrategicScenarioState('long_1935_01_01', 'US');
  const refit1 = aiR.runAiShipRefits(stRefit, 'JP', []);
  const refitJobs = stRefit.fleets.flatMap((f) => (f.ships || [])
    .filter((sh) => sh.refitJob).map((sh) => sh.refitJob.presetKey));
  const refit2 = aiR.runAiShipRefits(stRefit, 'JP', []);
  check('AI経済残り: 戦前近代化改装をAIが同時1隻レーンで自発着工する',
    refit1 === 1 && refitJobs.length === 1 && refit2 === 0
    && wikiR.includes('戦前の近代化改装（最上型の20.3cm砲換装'),
    JSON.stringify({ refit1, refitJobs, refit2 }));
  // 港AO自動積載: AI給油艦隊は港備蓄下限400を残して積み、満載後は積まない
  const stAo = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const pearl = stAo.bases.find((b) => b.id === 'pearl_harbor');
  const aoFleet = { id: 'ao_auto_test', owner: 'US', short: '給油艦隊', type: 'AO',
    dockedBaseId: 'pearl_harbor', lat: pearl.lat, lon: pearl.lon,
    fuel: 100, maxFuel: 100, cargoLoad: {}, troopLoad: [],
    ships: [{ name: '給油艦テスト', classKey: 'neches_ao', airUnits: {} }] };
  stAo.fleets.push(aoFleet);
  const aoBefore = pearl.heavyOil;
  const aoLoaded = aiR.runAiOilerLoading(stAo, 'US', []);
  const aoAgain = aiR.runAiOilerLoading(stAo, 'US', []);
  check('AI経済残り: 港AO自動積載はAI艦隊のみ・港備蓄下限を残し満載後は積まない',
    aoLoaded === 1 && (aoFleet.cargoLoad.heavyOil || 0) > 0
    && pearl.heavyOil === aoBefore - aoFleet.cargoLoad.heavyOil
    && pearl.heavyOil >= 400 && aoAgain === 0
    && wikiR.includes('AIの給油艦隊は自軍港に入港中'),
    JSON.stringify({ aoLoaded, cargo: aoFleet.cargoLoad, pearl: pearl.heavyOil }));
  // 徴用解除損傷割引: 無傷満額・損傷で逓減（修理後満額の文面含む）
  const stScrap = world.createStrategicScenarioState('long_1935_01_01', 'UK');
  const bombayS = stScrap.bases.find((b) => b.id === 'bombay');
  const mkScrapFleet = (ship) => ({ id: 'scrap_test', owner: 'UK', type: 'TP',
    dockedBaseId: 'bombay', lat: bombayS.lat, lon: bombayS.lon,
    cargoLoad: {}, troopLoad: [], ships: [ship] });
  const shipOk = { name: '無傷徴用船', classKey: 'uk_requisitioned_tp',
    mods: [], airUnits: {}, paidShippingTonnage: 7000 };
  const qOk = econR.shipScrapQuote(stScrap, mkScrapFleet(shipOk), shipOk, 'UK');
  // 区画損傷で中破以上にする（parts生成は艦生成経路に依存するため直接作る）
  const shipDmg = { name: '損傷徴用船', classKey: 'uk_requisitioned_tp',
    mods: [], airUnits: {}, paidShippingTonnage: 7000,
    parts: [{ key: 'hull', hp: 1, maxHp: 100, fire: 3, flood: 5 }] };
  const qDmg = econR.shipScrapQuote(stScrap, mkScrapFleet(shipDmg), shipDmg, 'UK');
  check('AI経済残り: 徴用解除は無傷満額・損傷で返還トン数が割り引かれる',
    qOk.reqCargoTon === 7000 && qOk.reqDamageRate === 1
    && qDmg.reqDamageRate < 1 && qDmg.reqCargoTon < 7000
    && qDmg.reqCargoTon === Math.floor(7000 * qDmg.reqDamageRate)
    && wikiR.includes('損傷したまま返還すると戻る船腹は損傷度で割り引かれます'),
    JSON.stringify({ qOk: qOk.reqCargoTon, qDmg: [qDmg.reqCargoTon, qDmg.reqDamageRate, qDmg.severity] }));
  // 昆明・モンスーン代理注記
  check('AI経済残り: 昆明兵工廠とモンスーン戦隊代理の抽象注記がwikiにある',
    wikiR.includes('昆明の兵工廠は史実では光学器材・軽機関銃が主産品')
    && wikiR.includes('呂号中型潜水艦級を性能代理として流用'));
} catch (e) { check('AI・経済の残り回帰', false, e.stack); }

};
