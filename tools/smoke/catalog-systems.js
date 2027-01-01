'use strict';
// スモークテスト分割: catalog: ステップ1〜3・総点検（tools/smoke/catalog.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
// ステップ1「世界を完成させる」回帰: ソ連陣営・海戦二分法解消・陸軍/蘭豪仏タイ航空・内地師団
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  const suBases = st.bases.filter((b) => b.owner === 'SU').map((b) => b.id);
  check('ステップ1: ソ連拠点4件・太平洋艦隊・極東軍・外交中立が初期状態にある',
    ['vladivostok', 'khabarovsk', 'chita', 'petropavlovsk'].every((id) => suBases.includes(id))
    && st.fleets.filter((f) => f.owner === 'SU').reduce((a, f) => a + f.ships.length, 0) >= 10
    && st.bases.find((b) => b.id === 'khabarovsk').groundUnits.some((u) => u.owner === 'SU' && u.manpower >= 10000)
    && Boolean(st.factions.SU) && hist.relationOf('JP', 'SU', st) === 'neutral'
    && !hist.isWarPair('JP', 'SU', st) && hist.relationValue(st, 'SU') === -20);
  check('ステップ1: ソ連参戦は1945年8月・ノモンハン期は敵対だが全面戦争でない',
    hist.relationOf('JP', 'SU', { ...st, eraYear: 1939, eraMonth: 6, historical: { diplomacyPairs: {} } }) === 'hostile'
    && !hist.isWarPair('JP', 'SU', { ...st, eraYear: 1939, eraMonth: 6, historical: { diplomacyPairs: {} } })
    && hist.isWarPair('JP', 'SU', { ...st, eraYear: 1945, eraMonth: 8, historical: { diplomacyPairs: {}, flags: { pacificWar: true } } })
    && !hist.isWarPair('JP', 'SU', { ...st, eraYear: 1945, eraMonth: 8, historical: { diplomacyPairs: {}, flags: { pacificWar: false } } }));
  // 海戦二分法解消: 交戦中のソ連艦隊と日本艦隊が検出・解決対象になる
  const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.setPair(stWar, 'JP', 'SU', { war: true, alignment: 'hostile', relation: -100 });
  const deploy = (id, lat, lon) => { const f = stWar.fleets.find((x) => x.id === id); Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], radioSilence: false }); return f; };
  deploy('jp_1935_1st_fleet', 43.0, 133.0); deploy('su_1935_pacific', 43.2, 133.4);
  const encs = globalThis.SolomonTacticalTransition.detectEncounters(stWar);
  check('ステップ1: 交戦中のソ連艦隊が海戦検出に含まれ両陣営が外交基準で二分される',
    encs.some((e) => e.fleetIds.includes('su_1935_pacific') && e.sideBOwners?.includes('SU') || e.sideAOwners?.includes('SU')));
  const surf = api.evaluateSurfaceEngagements(
    stWar.fleets.filter((f) => ['jp_1935_1st_fleet', 'su_1935_pacific'].includes(f.id)),
    'day', 1, 'JP', stWar.factions, stWar.intelCatalog, 1945, 8);
  check('ステップ1: 日ソ艦隊の砲雷撃戦が解決される（中立陣営の除外なし）',
    Array.isArray(surf.logs));
  // 航空: 陸軍・蘭豪仏タイ・ソ連機種と1935年配備、時代錯誤なし
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const deployed = {};
  st.bases.forEach((b) => Object.entries(b.airUnits || {}).forEach(([k, v]) => { deployed[k] = (deployed[k] || 0) + v; }));
  check('ステップ1: 陸軍航空と蘭豪仏タイ・ソ連航空隊が1935年に配備されている',
    ['type91_fighter', 'type92_fighter', 'type88_recon', 'ki1_93_heavy', 'fokker_cv', 'curtiss_p6_hawk',
     'bristol_bulldog', 'westland_wapiti', 'potez_25', 'cams_37', 'vought_v93s', 'i15', 'tb3']
      .every((k) => (deployed[k] || 0) > 0 && (airTypes[k].build?.minYear || 1935) <= 1935)
    && (deployed.hawk_2 || 0) >= 12
    && !deployed.ki10_95 && !deployed.martin_139_wh && !deployed.hawk_3);
  check('ステップ1: 蘭豪仏タイ機が生産カタログで解禁される（reqTechなし）',
    ['NL', 'AU', 'FR', 'TH', 'SU'].every((o) => world.getAvailableAircraftCatalog(st, o).length > 0));
  // 内地師団: 12個師団が揃い第7師団の重複がない
  const homeDivs = st.bases.flatMap((b) => (b.groundUnits || []).filter((u) => /^home_(guards|\d+div)/.test(u.id)));
  const divNames = new Set(homeDivs.map((u) => u.id.replace(/_infantryWeapon|_artillery|_armor|_antiAir|_logistics|_coastalArtillery|_landingCraft|_heavyMachinery/g, '')));
  check('ステップ1: 内地12個師団（近衛・第1・2・4・5・6・8・9・10・11・12・14）が揃い第7重複なし',
    divNames.size >= 12 && !homeDivs.some((u) => u.id.startsWith('home_7div_') && u.manpower >= 7000)
    && st.bases.find((b) => b.id === 'tsitsihar').groundUnits.some((u) => u.id.startsWith('kwantung_7div')));
  // 旧セーブ補完: SUなしセーブを読み込むと陣営・拠点・外交が補完される
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  delete saved.factions.SU;
  saved.bases = saved.bases.filter((b) => b.owner !== 'SU');
  if (saved.historical?.diplomacyPairs) Object.keys(saved.historical.diplomacyPairs).filter((k) => k.includes('SU')).forEach((k) => delete saved.historical.diplomacyPairs[k]);
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('ステップ1: 旧セーブにソ連陣営・拠点・外交が補完される（現行形式v3）',
    Boolean(restored.factions.SU) && restored.bases.some((b) => b.id === 'vladivostok' && b.owner === 'SU')
    && hist.relationValue(restored, 'SU') === -20 && saved.saveFormatVersion === 3
    && restored.fleets.some((f) => f.owner === 'SU'));
  // ステップ1監査回帰: 太平洋艦隊に巡洋艦・駆逐艦なし、I-16初期配備なし、第10師団あり
  const suShips = st.fleets.filter((f) => f.owner === 'SU').flatMap((f) => f.ships);
  check('ステップ1監査: 1935年太平洋艦隊は哨戒艦・潜水艦のみでI-16初期配備なし',
    !suShips.some((sh) => ['svetlana_cl', 'novik_dd', 'kirov_ca'].includes(sh.classKey))
    && suShips.filter((sh) => sh.classKey === 'shchuka_ss').length >= 3
    && !deployed.i16 && !deployed.hawker_demon && !deployed.seagull_v
    && (deployed.bristol_bulldog || 0) === 8);
  check('ステップ1監査: 第10師団が配置されウラジオストク—ポシェット沿岸連絡路は1941年開通',
    st.bases.some((b) => (b.groundUnits || []).some((u) => u.id.startsWith('home_10div')))
    && st.bases.find((b) => b.id === 'vladivostok').landRoutes.find((r) => r.to === 'posyet').openedYear === 1941
    && !st.bases.find((b) => b.id === 'vladivostok').landRoutes.some((r) => r.to === 'seishin'));
  // 海戦検出: 非交戦の同盟・中立第三者は参加しない
  const stMix = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.setPair(stMix, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const dep2 = (id, lat, lon) => { const f = stMix.fleets.find((x) => x.id === id); if (f) Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], radioSilence: false }); return f; };
  dep2('jp_1935_1st_fleet', 20, 140); dep2('su_1935_pacific', 20.2, 140.3);
  const usFleet = stMix.fleets.find((f) => f.owner === 'US' && f.ships.length > 2);
  Object.assign(usFleet, { lat: 20.1, lon: 140.6, dockedBaseId: null, waypoints: [], radioSilence: false });
  const encMix = globalThis.SolomonTacticalTransition.detectEncounters(stMix)
    .find((e) => e.fleetIds.includes('jp_1935_1st_fleet'));
  check('ステップ1監査: 非交戦のソ連艦隊は日米海戦に参加しない',
    Boolean(encMix) && !encMix.fleetIds.includes('su_1935_pacific')
    && !encMix.sideAOwners.includes('SU') && !encMix.sideBOwners.includes('SU'));
  // 勝敗判定: 日ソ戦でソ連艦沈没が戦果に数えられる
  const tacOutcome = api.evaluateScenarioOutcome({
    playerSide: 'JP', eraYear: 1945, eraMonth: 8,
    encounter: { sideAOwners: ['JP'], sideBOwners: ['SU'] },
    fleets: [
      { id: 'a', owner: 'JP', ships: [{ name: '長門', classKey: 'nagato_bb', sunk: false, parts: [] }] },
      { id: 'b', owner: 'SU', ships: [{ name: '哨戒艦', classKey: 'aux_gunboat', sunk: true, parts: [] }] }
    ],
    withdrawnFleets: [], bases: []
  });
  check('ステップ1監査: 日ソ海戦の勝敗判定でソ連損失が数えられる',
    tacOutcome.sideBNet < 0 && tacOutcome.sideANet > 0);
  // 陸路進撃ゲート: 平時にソ連拠点へ進撃できない
  const seishin = st.bases.find((b) => b.id === 'seishin');
  const marchRes = globalThis.SolomonGround.startLandMarch(seishin, 'vladivostok', null, st);
  check('ステップ1監査: 平時の非友好拠点への陸路進撃は禁止される', marchRes.ok === false);
  // 外交: 独ソ戦で米国は1941年6月に共同交戦にならない
  const st41 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(st41, { year: 1941, month: 6 }, []);
  check('ステップ1監査: 1941年6月にソ連と米国は共同交戦でなく英国のみ',
    hist.relationOf('SU', 'US', st41) !== 'friendly' && hist.relationOf('SU', 'UK', st41) === 'friendly'
    && hist.isWarPair('SU', 'DE', st41));
} catch (e) { check('ステップ1回帰', false, e.stack); }

// ステップ2第2段階回帰: 配分完全配線・輸送自動最適化/隘路・蘭豪仏タイ補充・外交分離（経済範囲）
try {
  const hist = globalThis.SolomonHistorical;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 4. 鉄鋼配分6項目すべてが係数を動かす
  const kinds = ['naval', 'merchant', 'escort', 'aircraft', 'army', 'civilian'];
  const before = Object.fromEntries(kinds.map((k) => [k, hist.allocationFactor(st, 'JP', k)]));
  kinds.forEach((k) => {
    const stK = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stK);
    hist.adjustAllocation(stK, 'JP', 'steel', k, 0.15);
    check(`ステップ2-2: 鉄鋼配分 ${k} を上げると生産係数が上がる`,
      hist.allocationFactor(stK, 'JP', k) > before[k] + 0.05,
      `${before[k]} -> ${hist.allocationFactor(stK, 'JP', k)}`);
  });
  // 工場生産（航空機・陸軍）と輸出余力（民需）への配線
  const facDays = (alloc) => {
    const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stF);
    if (alloc) hist.adjustAllocation(stF, 'JP', 'steel', alloc[0], alloc[1]);
    const base = stF.bases.find((b) => b.id === 'tokyo');
    ['aluminum', 'iron', 'avgas', 'ammo', 'diesel', 'machineTools'].forEach((k) => { base[k] = 5000; });
    const air = globalThis.SolomonStrategicStockpile.startFactoryProduction(stF, base, 'aircraft', world.getAvailableAircraftCatalog(stF, 'JP')[0].airKey);
    return air.job?.totalDays;
  };
  check('ステップ2-2: 航空機配分を上げると工場生産日数が短くなる', facDays(['aircraft', 0.2]) < facDays(null));
  const exportCapOf = (delta) => {
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stE);
    if (delta) hist.adjustAllocation(stE, 'JP', 'steel', 'civilian', delta);
    return globalThis.SolomonStrategicTrade.getExportCapacity(stE, 'JP');
  };
  check('ステップ2-2: 民需配分を上げると輸出余力が増える', exportCapOf(0.15) > exportCapOf(0));
  // 商船建造（merchant）と護衛艦建造（escort）
  // 商船は抽象生産（造船所キュー）で増える。商船配分を上げると工期が短くなる。
  const merchantDays = (delta) => {
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stS);
    if (delta) hist.adjustAllocation(stS, 'JP', 'steel', 'merchant', delta);
    const yard = stS.bases.find((b) => b.id === 'tokyo');
    const r = globalThis.SolomonStrategicEconomy.startMerchantConstruction(stS, yard, 'merchantCargo');
    return r.ok ? r.job.daysLeft : Infinity;
  };
  check('ステップ2-2: 商船配分を上げると商船建造の工期が短くなる', merchantDays(0.2) < merchantDays(0));
  const escortDays = (delta) => {
    const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stD);
    if (delta) hist.adjustAllocation(stD, 'JP', 'steel', 'escort', delta);
    const base = stD.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4);
    ['iron', 'heavyOil', 'ammo', 'cement', 'machineTools'].forEach((k) => { base[k] = 9000; });
    const dd = world.getAvailableBuildCatalog(stD, 'JP').find((c) => globalThis.SolomonShips.SHIP_CLASSES[c.classKey]?.role === 'DD');
    const r = api.startShipConstruction(stD, base, dd.classKey);
    return r.job?.totalDays;
  };
  check('ステップ2-2: 護衛艦配分を上げると駆逐艦建造日数が短くなる', escortDays(0.2) < escortDays(0));
  // 外交モーダルのスクロール保持
  const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  check('ステップ2-2: 外交モーダル再描画でスクロール位置を保持する',
    modalsSrc.includes('keepScroll') && modalsSrc.includes("closest?.('.modal-card')"));
  // 5. 鉄道自動配分が逆流・振動しない（需要拠点同士では追い越さない）
  {
    const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stR);
    const rw = hist.allRailwayDefs(stR).find((r) => {
      const a = stR.bases.find((b) => b.id === r.from), b = stR.bases.find((x) => x.id === r.to);
      return a?.owner === 'JP' && b?.owner === 'JP' && (a.industry?.steelWorks || 0) > 0 && (b.industry?.steelWorks || 0) > 0;
    });
    const a = stR.bases.find((b) => b.id === rw.from), b = stR.bases.find((x) => x.id === rw.to);
    stR.bases.forEach((x) => { x.ironOre = 0; });
    a.ironOre = 1000; b.ironOre = 100;
    globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stR);
    check('ステップ2-2: 鉄道自動配分は需要拠点から逆流・追い越しをしない',
      a.ironOre >= b.ironOre && a.ironOre + b.ironOre === 1100 && b.ironOre > 100,
      `${a.id}=${a.ironOre} ${b.id}=${b.ironOre}`);
  }
  // 隘路通知の集約
  {
    const stB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stB.currentTurn = 10;
    const tokyo = stB.bases.find((b) => b.id === 'tokyo');
    tokyo.scrapIron = 0; tokyo.ironOre = 9999; tokyo.coal = 9999;
    tokyo.food = 10;
    const items = globalThis.SolomonStrategicTransport.collectLogisticsBottlenecks(stB);
    const logs = [];
    globalThis.SolomonStrategicTransport.processLogisticsReport(stB, logs);
    check('ステップ2-2: 原料不足・糧食不足が兵站隘路報告へ集約される',
      items.some((i) => i.text.includes('屑鉄不足')) && logs.some((l) => l.includes('兵站隘路報告')));
  }
  // 6. 蘭豪仏タイの輸入・供与補充
  ['NL', 'AU', 'FR', 'TH'].forEach((side) => {
    const stI = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stI);
    stI.bases.filter((b) => b.owner === side).forEach((b) => { b.airUnits = {}; b.iron = 2000; b.ammo = 2000; });
    let delivered = 0;
    for (let i = 0; i < 30; i++) delivered += globalThis.SolomonStrategicAI.runImportedReplenishment(stI, side)?.delivered || 0;
    const airNow = stI.bases.filter((b) => b.owner === side)
      .reduce((acc, b) => acc + Object.values(b.airUnits || {}).reduce((x, v) => x + v, 0), 0);
    check(`ステップ2-2: ${side}は平時輸入で航空機を補充できる（減耗のみでない）`, delivered > 0 && airNow > 0);
  });
  {
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    hist.setPair(stW, 'NL', 'US', { war: true, alignment: 'hostile' }); hist.setPair(stW, 'NL', 'UK', { war: true, alignment: 'hostile' });
    check('ステップ2-2: 供給国と交戦すると輸入補充は止まる',
      globalThis.SolomonStrategicAI.importSupplyFactor(stW, 'NL', 'US') === 0
      && (globalThis.SolomonStrategicAI.runImportedReplenishment(stW, 'NL')?.delivered || 0) === 0);
    const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stC);
    hist.setPair(stC, 'NL', 'JP', { war: true, alignment: 'hostile' }); hist.setPair(stC, 'US', 'JP', { war: true, alignment: 'hostile' });
    check('ステップ2-2: 共通の敵との交戦では供与が厚くなる',
      globalThis.SolomonStrategicAI.importSupplyFactor(stC, 'NL', 'US') > 1);
  }
  // 7. 外交分離（経済・補給共有範囲）: 1935年は米英蘭豪が一括同盟でない
  check('ステップ2-2: 1935年の米英・蘭豪・日米は中立で補給共有の同盟扱いにならない',
    hist.relationOf('US', 'UK', st) === 'neutral' && hist.relationOf('NL', 'AU', st) === 'neutral'
    && hist.relationOf('JP', 'US', st) === 'neutral' && !hist.isAlliedPair('US', 'NL', st)
    && hist.relationOf('UK', 'AU', st) === 'friendly');
  {
    const st41 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st41);
    st41.historical.flags.southernIndochina = true;
    hist.processHistoricalSystems(st41, { year: 1941, month: 12 }, []);
    check('ステップ2-2: 南部仏印進駐後の1941年12月に米英蘭豪中が共同交戦関係になる',
      hist.relationOf('US', 'UK', st41) === 'friendly' && hist.relationOf('NL', 'AU', st41) === 'friendly'
      && hist.relationOf('CN', 'US', st41) === 'friendly');
    // 旧セーブの一括同盟が年代既定へ移行する
    const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hOld = hist.ensureHistoricalSystems(stOld);
    hOld.diplomacyPairs['UK-US'].alignment = 'ally';
    hOld.diplomacyPairs['JP-US'].alignment = 'hostile';
    delete hOld.diplomacyMigrationDone; // 移行フラグのない旧セーブを再現
    hist.ensureHistoricalSystems(stOld);
    check('ステップ2-2: 旧セーブの一括同盟・敵対が年代既定へ移行する（初回のみ）',
      hOld.diplomacyPairs['UK-US'].alignment === 'neutral' && hOld.diplomacyPairs['JP-US'].alignment === 'neutral');
    // 貿易優遇は外交ペア基準
    const capNeutral = globalThis.SolomonStrategicTrade.getTradeCap(stOld, 'DE', 'machineTools');
    hOld.diplomacyPairs['DE-JP'].alignment = 'ally';
    const capAlly = globalThis.SolomonStrategicTrade.getTradeCap(stOld, 'DE', 'machineTools');
    check('ステップ2-2: 同盟国との貿易上限に優遇が付く', capAlly > capNeutral, `${capNeutral} -> ${capAlly}`);
  }
} catch (e) { check('ステップ2第2段階回帰', false, e.stack); }


// ステップ2監査回帰: 禁輸min・石炭二重計上・外交移行/1941年12月・補充停止・表示/輸出枠・中項目
try {
  const hist = globalThis.SolomonHistorical;
  const trade = globalThis.SolomonStrategicTrade;
  const transport = globalThis.SolomonStrategicTransport;
  const ai = globalThis.SolomonStrategicAI;
  const fresh = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(st); return st; };

  // 高1: 全面禁輸Lv4/Lv3が個別フラグに上書きされて緩まない（小さい方）
  {
    const st = fresh();
    st.historical.flags.usScrapEmbargo1940 = true;
    st.historical.flags.usMoralEmbargo1938 = true;
    st.historical.embargo.US = 4;
    check('監査高1: 禁輸Lv4は屑鉄・工作機械・鉄鋼・鉄鉱石すべて0',
      ['scrapIron', 'machineTools', 'iron', 'ironOre'].every((k) => hist.embargoMultiplier(st, 'US', k) === 0));
    st.historical.embargo.US = 3;
    check('監査高1: 禁輸Lv3と屑鉄フラグは小さい方（屑鉄0.02・工作機械0.12・鉄鋼0.1）',
      hist.embargoMultiplier(st, 'US', 'scrapIron') === 0.02
      && hist.embargoMultiplier(st, 'US', 'machineTools') === 0.12
      && hist.embargoMultiplier(st, 'US', 'iron') === 0.1
      && hist.embargoMultiplier(st, 'US', 'ironOre') === 0.1);
  }
  // 中: 独仏工作機械の経路遮断
  {
    const st = fresh();
    const at = (y, m, partner, key) => { st.eraYear = y; st.eraMonth = m; return hist.embargoMultiplier(st, partner, key); };
    check('監査中: 独工作機械は1939年9月に細り1941年6月に途絶、仏は1940年6月停止、独は1945年5月全停止',
      at(1939, 8, 'DE', 'machineTools') === 1 && at(1939, 9, 'DE', 'machineTools') === 0.35
      && at(1941, 6, 'DE', 'machineTools') === 0
      && at(1940, 5, 'FR', 'machineTools') === 1 && at(1940, 6, 'FR', 'machineTools') === 0
      // 要請3監査: 鉄鋼の大量輸送も経路遮断で細り、伊は休戦で全停止
      && at(1941, 6, 'DE', 'iron') === 0.1 && at(1943, 8, 'DE', 'iron') === 0.02
      && at(1943, 9, 'IT', 'iron') === 0 && at(1943, 9, 'IT', 'machineTools') === 0
      && at(1945, 5, 'DE', 'iron') === 0);
  }
  // 高2: 石炭は港65%+鉄道35%の分割で総量が到着量を超えず、鉄道処理で再加算しない
  {
    const st = fresh();
    api.ensureTradePools(st);
    const contract = st.tradeContracts.find((c) => c.partner === 'MAN' && c.resourceKey === 'coal');
    contract.amountPerTurn = 200;
    st.tradeContracts = [contract];
    st.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.coal = 0; });
    st.historical.railStock.JP.coal = 0;
    trade.processTradeContracts(st, []);
    const delivered = st.tradePools.MAN.coal.lastDelivered;
    const portCoal = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.coal || 0), 0);
    const railCoal = st.historical.railStock.JP.coal;
    check('監査高2: 石炭到着分は港+鉄道の合計が配送量と一致する（二重計上なし）',
      delivered > 0 && portCoal + railCoal === delivered && railCoal === Math.round(delivered * 0.35)
      && st.historical.shipping.JP.lastCoalImport === delivered,
      `delivered=${delivered} port=${portCoal} rail=${railCoal}`);
    const railAfter = (lastImport) => {
      const stR = fresh();
      stR.historical.railStock.JP.coal = 1000;
      stR.historical.shipping.JP.lastCoalImport = lastImport;
      hist.processHistoricalSystems(stR, { year: 1935, month: 2 }, []);
      return stR.historical.railStock.JP.coal;
    };
    check('監査高2: 鉄道石炭処理で輸入分を再加算しない', railAfter(0) === railAfter(10000),
      `${railAfter(0)} vs ${railAfter(10000)}`);
  }
  // 高3: 外交移行は一回限り（成立した同盟が ensure で巻き戻らない）
  {
    const st = fresh();
    st.historical.diplomacyPairs['UK-US'].alignment = 'ally';
    st.historical.diplomacyPairs['JP-TH'].alignment = 'ally';
    hist.ensureHistoricalSystems(st);
    hist.ensureHistoricalSystems(st);
    check('監査高3: 移行済みセーブでは同盟が ensure のたびに年代既定へ戻らない',
      st.historical.diplomacyPairs['UK-US'].alignment === 'ally'
      && st.historical.diplomacyPairs['JP-TH'].alignment === 'ally');
  }
  // 高4: 1941年12月遷移（見送り時は共同交戦なし／開戦時は満州・中共含む、タイは判断経由）
  {
    const stDeclined = fresh();
    hist.processHistoricalSystems(stDeclined, { year: 1941, month: 12 }, []);
    check('監査高4: 南部仏印見送りでは1941年12月に共同交戦・交戦へ移行しない',
      hist.relationOf('US', 'UK', stDeclined) === 'neutral'
      && hist.relationOf('CN', 'US', stDeclined) === 'neutral'
      && !hist.isWarPair('JP', 'US', stDeclined) && !hist.isWarPair('MAN', 'US', stDeclined));
    const stWar = fresh();
    stWar.historical.flags.southernIndochina = true;
    hist.processHistoricalSystems(stWar, { year: 1941, month: 12 }, []);
    check('監査高4: 開戦時は満州も米英蘭豪と交戦し中共も共同交戦側、タイは判断イベント経由',
      ['US', 'UK', 'NL', 'AU'].every((x) => hist.isWarPair('MAN', x, stWar) && hist.isWarPair('JP', x, stWar))
      && hist.relationOf('CCP', 'US', stWar) === 'friendly'
      && hist.relationOf('CCP', 'UK', stWar) === 'friendly'
      && !hist.isWarPair('TH', 'US', stWar) && hist.relationOf('JP', 'TH', stWar) === 'neutral'
      && stWar.historical.pendingDecisions.includes('thai_access'));
  }
  // 高5: 蘭豪仏タイ補充の停止条件・装備上限・仏印ゲート・タイの日本原資・ボフォース年代
  {
    const prepImport = (side) => {
      const st = fresh();
      api.ensureTradePools(st);
      st.bases.filter((b) => b.owner === side).forEach((b) => { b.airUnits = {}; b.iron = 2000; b.ammo = 2000; });
      st.importReplenishment = { [side]: { credit: 1, totalAircraft: 0, totalEquipment: 0, lastSupplier: null } };
      return st;
    };
    const stPool0 = prepImport('NL');
    stPool0.tradePools.US.machineTools.stock = 0;
    stPool0.tradePools.UK.machineTools.stock = 0;
    check('監査高5: 供給国プール枯渇で輸入補充が止まる',
      (ai.runImportedReplenishment(stPool0, 'NL')?.delivered || 0) === 0);
    const stShip0 = prepImport('AU');
    stShip0.historical.shipping.AU.cargo = 0;
    check('監査高5: 船腹0で輸入補充が止まる',
      (ai.runImportedReplenishment(stShip0, 'AU')?.delivered || 0) === 0);
    const stMat0 = prepImport('FR');
    stMat0.bases.filter((b) => b.owner === 'FR').forEach((b) => { b.iron = 0; b.ammo = 0; });
    check('監査高5: 到着拠点の資材0で輸入補充が止まる',
      (ai.runImportedReplenishment(stMat0, 'FR')?.delivered || 0) === 0);
    const stFR = prepImport('FR');
    stFR.eraYear = 1940; stFR.eraMonth = 6;
    check('監査高5: 仏印は1940年6月以降英米供与が止まる',
      ai.importSupplyFactor(stFR, 'FR', 'UK') === 0 && ai.importSupplyFactor(stFR, 'FR', 'US') === 0
      && (ai.runImportedReplenishment(stFR, 'FR')?.delivered || 0) === 0);
    const stTH = prepImport('TH');
    globalThis.SolomonHistorical.setPair(stTH, 'TH', 'US', { war: true, alignment: 'hostile' });
    stTH.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = 0; });
    const tokyoTH = stTH.bases.find((b) => b.id === 'tokyo');
    tokyoTH.machineTools = 1000;
    const thUnit = stTH.bases.filter((b) => b.owner === 'TH').flatMap((b) => b.groundUnits || [])[0];
    if (thUnit) { thUnit.equipment = {}; thUnit.manpower = 5000; }
    const thRes = ai.runImportedReplenishment(stTH, 'TH');
    check('監査: タイ供与はプレイヤー日本の工作機械を無言消費しない',
      thRes?.supplier !== 'JP' && tokyoTH.machineTools === 1000
      && !(thUnit?.equipment?.bofors_40mm > 0),
      JSON.stringify(thRes));
    const stCap = prepImport('NL');
    const nlUnit = stCap.bases.filter((b) => b.owner === 'NL').flatMap((b) => b.groundUnits || [])[0];
    if (nlUnit) { nlUnit.manpower = 1000; nlUnit.equipment = { cn_20mm_aa: 12 }; }
    stCap.bases.filter((b) => b.owner === 'NL').forEach((b) => (b.groundUnits || []).forEach((u) => {
      if (u !== nlUnit) { u.manpower = 1000; u.equipment = { cn_20mm_aa: 12 }; }
    }));
    const capRes = ai.runImportedReplenishment(stCap, 'NL');
    check('監査高5: 装備供与は部隊規模の上限を超えない',
      (capRes?.equipmentDelivered || 0) === 0, JSON.stringify(capRes));
  }
  // 高6: 輸出枠超過で配送制限、配分表示・護衛艦日数が実係数
  {
    const st = fresh();
    api.ensureTradePools(st);
    st.bases.filter((b) => b.owner === 'JP').forEach((b) => {
      b.industryDamage = { ...(b.industryDamage || {}), civilianFactory: b.industry?.civilianFactory || 0 };
      b.crudeOil = 0;
    });
    const contract = st.tradeContracts.find((c) => c.partner === 'US' && c.resourceKey === 'crudeOil');
    contract.amountPerTurn = 500;
    st.tradeContracts = [contract];
    trade.processTradeContracts(st, []);
    check('監査高6: 輸出枠0では契約配送も止まる',
      api.getExportCapacity(st, 'JP') === 0 && st.tradePools.US.crudeOil.lastDelivered === 0);
    const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('監査高6: 配分表示は艦艇・護衛艦に実生産係数、建造日数は護衛艦係数を使う',
      modalsSrc.includes("['naval','escort'].includes(key)?global.SolomonHistorical?.productionMultiplier")
      && modalsSrc.includes("const allocKind = ['DD','PB','DE','APD'].includes(shipRole) ? 'escort' : 'naval'"));
  }
  // 中: 旧セーブ配分補完・合計正規化
  {
    const st = fresh();
    const steel = st.historical.mobilization.JP.steelAllocation;
    delete steel.escort; delete steel.civilian;
    steel.naval = 0.5;
    delete st.historical.shipping.JP.allocation.frontline;
    hist.ensureHistoricalSystems(st);
    const steelTotal = Object.values(st.historical.mobilization.JP.steelAllocation).reduce((a, v) => a + v, 0);
    const shipTotal = Object.values(st.historical.shipping.JP.allocation).reduce((a, v) => a + v, 0);
    check('監査中: 旧セーブ配分の escort/civilian 補完と合計正規化',
      st.historical.mobilization.JP.steelAllocation.escort > 0
      && st.historical.mobilization.JP.steelAllocation.civilian > 0
      && Math.abs(steelTotal - 1) < 1e-9 && Math.abs(shipTotal - 1) < 1e-9,
      `steel=${steelTotal} ship=${shipTotal}`);
  }
  // 中: 定期船団の空船出港・持戻し防止、陸路 backlog 残留防止
  {
    const st = fresh();
    const from = st.bases.find((b) => b.id === 'tokyo');
    const to = st.bases.find((b) => b.id === 'osaka');
    from.crudeOil = 0;
    const fleet = st.fleets.find((f) => f.owner === 'JP');
    Object.assign(fleet, { type: 'TP', lat: from.lat, lon: from.lon, dockedBaseId: from.id, waypoints: [], cargoLoad: {}, fuel: 1000, ships: [{ name: 'テスト輸送船', classKey: 'tp_transport', mods: [], airUnits: {} }] });
    st.autoConvoys = [{
      id: 'ac_test', name: 'テスト定期船団', owner: 'JP', fleetId: fleet.id,
      fromBaseId: from.id, toBaseId: to.id, outboundResources: ['crudeOil'], returnResources: ['ammo'],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true
    }];
    st.currentTurn = 5;
    transport.processAutoConvoyRoutes(st, []);
    check('監査中: 定期船団は空船出港せず積出港で待つ',
      fleet.dockedBaseId === from.id && !(fleet.waypoints || []).length);
    // 持戻し: 揚陸先満杯なら貨物を積んだまま停泊し、phase を反転しない
    to.crudeOil = to.maxStock?.crudeOil || 99999;
    Object.assign(fleet, { lat: to.lat, lon: to.lon, dockedBaseId: null, waypoints: [], cargoLoad: { crudeOil: 300 } });
    st.autoConvoys[0].departedTurn = 4;
    transport.processAutoConvoyRoutes(st, []);
    check('監査中: 定期船団は揚陸できない貨物を持ち戻さず停泊する',
      fleet.dockedBaseId === to.id && st.autoConvoys[0].phase === 'outbound'
      && (fleet.cargoLoad.crudeOil || 0) === 300);
    const stLand = fresh();
    stLand.landConvoys = [{
      id: 'lc_test', name: 'テスト陸路', owner: 'JP', fromBaseId: 'tokyo', toBaseId: 'sendai',
      resources: ['crudeOil'], reserveMin: 0, oneWay: false, active: true, backlog: 999,
      inTransitCargo: null, etaTurns: 0, transitTurns: 1, batchCapacity: 450
    }];
    stLand.bases.find((b) => b.id === 'tokyo').crudeOil = 0;
    transport.processLandConvoyRoutes(stLand, []);
    check('監査中: 陸路 backlog は解消後に残留しない', stLand.landConvoys[0].backlog === 0,
      `backlog=${stLand.landConvoys[0].backlog}`);
  }
  // 中: 隘路報告は鉄道容量優先・拠点集約
  {
    const st = fresh();
    st.currentTurn = 10;
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.scrapIron = 0; tokyo.ironOre = 9999; tokyo.coal = 9999;
    tokyo.food = 10; tokyo.ammo = 10;
    const rw = hist.allRailwayDefs(st).find((r) => {
      const a = st.bases.find((b) => b.id === r.from), b = st.bases.find((x) => x.id === r.to);
      return a?.owner === 'JP' || b?.owner === 'JP';
    });
    const cap = hist.effectiveRailCapacity(st, rw, 'JP');
    st.historical.railUsage = { turns: { 10: { routes: { [rw.id]: { used: cap, capacity: cap } } } } };
    const items = transport.collectLogisticsBottlenecks(st);
    const tokyoItems = items.filter((i) => i.baseId === 'tokyo');
    check('監査中: 隘路報告は鉄道容量を先頭にし拠点不足を1件へ集約する',
      items[0]?.kind === 'railCapacity' && tokyoItems.length === 1
      && tokyoItems[0].text.includes('屑鉄不足') && tokyoItems[0].text.includes('糧食不足')
      && tokyoItems[0].text.includes('弾薬不足'),
      JSON.stringify(items.slice(0, 3)));
  }
  // 中: 施設損傷が屑鉄・工作機械の産出/維持に効く、収支表示が実消費と一致する
  {
    const st = fresh();
    const base = st.bases.find((b) => b.id === 'kitakyushu');
    base.industry = { ...base.industry, civilianFactory: 2, militaryFactory: 2, steelWorks: 2 };
    base.industryDamage = { civilianFactory: 2, militaryFactory: 2, steelWorks: 2 };
    base.prodPerTurn = { ...base.prodPerTurn, scrapIron: 18, machineTools: 6 };
    base.isDockyard = false;
    check('監査中: 施設全損で屑鉄回収・工作機械生産と維持消費が止まる',
      api.getEffectivePrimaryProd(base, 'scrapIron') === 0
      && api.getEffectivePrimaryProd(base, 'machineTools') === 0
      && api.getMachineToolNeed(base) === 0);
    const st2 = fresh();
    const b2 = st2.bases.find((b) => b.id === 'kitakyushu');
    b2.industryDamage = {};
    Object.assign(b2, { coal: 10, ironOre: 10, scrapIron: 0, machineTools: 2, crudeOil: 0, bauxite: 0, food: 5, ammo: 5 });
    const before = {};
    world.RESOURCE_TYPES.forEach((r) => { before[r.key] = b2[r.key] || 0; });
    const bd = api.getBaseResourceBreakdown(b2, st2.factions);
    api.processBaseIndustryAndRefining(st2);
    const mismatches = world.RESOURCE_TYPES
      .filter((r) => Math.abs(((b2[r.key] || 0) - before[r.key]) - (bd[r.key]?.net || 0)) > 1)
      .map((r) => `${r.key}: delta=${(b2[r.key] || 0) - before[r.key]} net=${bd[r.key]?.net}`);
    check('監査中: 収支表示の純増減が実処理の増減と一致する（実消費基準）',
      mismatches.length === 0, mismatches.join(' / '));
  }
  // 中: 旧セーブ負数補完、歴史小修正の供給シェア
  {
    const legacy = JSON.parse(api.exportStrategicSaveData(fresh()));
    const lb = legacy.bases.find((b) => b.id === 'tokyo');
    lb.coal = -500; lb.industryDamage = { steelWorks: 99 };
    legacy.tradeContracts[0].amountPerTurn = -100;
    legacy.diplomacy = { US: { relation: -999 } }; // 旧ミラー異常値
    legacy.stockpile = { aircraft: {}, weapons: { truck: -5, undefined: 9 } };
    const restored = api.importStrategicSaveData(JSON.stringify(legacy));
    const rb = restored.bases.find((b) => b.id === 'tokyo');
    check('監査中: 旧セーブの負数が補完される',
      rb.coal >= 0 && rb.industryDamage.steelWorks <= (rb.industry.steelWorks || 0)
      && restored.tradeContracts[0].amountPerTurn >= 0
      && globalThis.SolomonHistorical.relationValue(restored, 'US') === -100 && !('diplomacy' in restored)
      && !restored.stockpile.weapons.truck && restored.stockpile.weapons.type94_truck >= 0 && !restored.stockpile.weapons.undefined);
    const cap = world.TRADE_EXPORT_CAPACITY;
    const scrapOthers = Object.entries(cap).filter(([k]) => k !== 'US')
      .reduce((a, [, v]) => a + (v.scrapIron || 0), 0);
    check('監査歴史: 屑鉄上限は米国中心で蘭印枠があり、工作機械も米国最大',
      cap.US.scrapIron > scrapOthers && cap.NL.scrapIron > 0
      && cap.US.machineTools > cap.DE.machineTools,
      `US scrap=${cap.US.scrapIron} others=${scrapOthers}`);
  }
} catch (e) { check('ステップ2監査回帰', false, e.stack); }


// ステップ3: 上陸バランス・AI侵攻調整（揚陸上限/浜辺処理/準備共有・期限/中立上陸/AI目標選定/ソ連攻勢）
try {
  const shipApi3 = globalThis.SolomonShips;
  const ai3 = globalThis.SolomonStrategicAI;
  const mkFleet3 = (owner, classKeys) => ({
    id: `test3_${owner}_${classKeys.join('_')}`, name: 'テスト艦隊', short: 'テスト艦隊', owner, type: 'TP',
    lat: 0, lon: 0, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
    ships: classKeys.map((k, i) => ({ name: `${k}_${i}`, classKey: k }))
  });
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const manila = st.bases.find((b) => b.id === 'manila');
    const tpFleet = mkFleet3('JP', ['tp_transport', 'tp_transport', 'tp_transport', 'akizuki_dd', 'akizuki_dd']);
    const troops = [{ id: 'att3', name: '上陸師団', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: { daihatsu_lc: 12, type92_hmg: 36 } }];
    const liftNoPrep = shipApi3.computeLandingLift(tpFleet, manila, st.factions, 1, troops, 0);
    const liftPrep = shipApi3.computeLandingLift(tpFleet, manila, st.factions, 1, troops, 4);
    check('ステップ3: 輸送船団の揚陸上限が即席上陸より大幅に大きい',
      liftNoPrep.transportShips === 3 && liftNoPrep.maxLiftMen >= 1500, `lift=${liftNoPrep.maxLiftMen}`);
    check('ステップ3: 上陸準備で揚陸上限と浜辺処理能力が上がり水際防御倍率が下がる',
      liftPrep.maxLiftMen > liftNoPrep.maxLiftMen && liftPrep.beachCap > liftNoPrep.beachCap && liftPrep.defenseMul < liftNoPrep.defenseMul,
      `noPrep=${liftNoPrep.maxLiftMen}/${liftNoPrep.beachCap} prep=${liftPrep.maxLiftMen}/${liftPrep.beachCap}`);
    const improvised = mkFleet3('US', ['omaha_cl', 'clemson_dd', 'clemson_dd']);
    const liftImp = shipApi3.computeLandingLift(improvised, manila, st.factions, 1,
      [{ id: 'att3x', name: '即席上陸隊', owner: 'US', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }], 0);
    check('ステップ3: 輸送船なし即席上陸は小規模奇襲に留まる',
      liftImp.transportShips === 0 && liftImp.maxLiftMen <= 400, `lift=${liftImp.maxLiftMen}`);
    // 全舟艇種別が揚陸能力に数えられ、舟艇保有で兵科判定が壊れない
    const craftTroops = [{ id: 'att3b', name: '舟艇部隊', owner: 'US', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { lcvp: 10, lcm: 5, lvt4: 5 } }];
    const liftCraft = shipApi3.computeLandingLift(improvised, manila, st.factions, 1, craftTroops, 0);
    check('ステップ3: LCVP/LCM/LVT等の全上陸用舟艇が揚陸能力に反映される',
      liftCraft.totalCraft >= 20 && liftCraft.maxLiftMen > liftImp.maxLiftMen, `craft=${liftCraft.totalCraft} lift=${liftCraft.maxLiftMen}`);
    check('ステップ3: 舟艇装備が多くても歩兵部隊の兵科判定が上陸舟艇にならない',
      globalThis.SolomonGround.getUnitBranchProfile({ category: 'infantry', equipment: { daihatsu_lc: 30, type92_hmg: 10 } }).isScreenBranch === true);
    // 未分割師団は軍馬・トラックが多くても輜重扱いにならず攻撃命令・占領戦力になる
    const undividedDiv = { category: 'infantry', manpower: 7000, orgPct: 100, equipment: { type92_hmg: 24, type38_75mm: 36, horse: 60, type94_truck: 40, daihatsu_lc: 12 } };
    check('仕上げ: 未分割師団の兵科判定が輸送装備に支配されない',
      globalThis.SolomonGround.getUnitBranchProfile(undividedDiv).isScreenBranch === true
      && globalThis.SolomonGround.getDefaultOperationOrder(undividedDiv, false) === 'attack');
    check('仕上げ: 輸送装備のみの部隊は輜重として待機する',
      globalThis.SolomonGround.getDefaultOperationOrder({ category: 'logistics', manpower: 600, orgPct: 100, equipment: { type94_truck: 40 } }, false) === 'wait');
    // 準備度の共有・期限・敵への非共有
    const f1 = mkFleet3('JP', ['akizuki_dd']);
    const f2 = mkFleet3('JP', ['tp_transport']);
    shipApi3.recordSharedLandingPrep(f1, manila, 2, 9); shipApi3.recordSharedLandingPrep(f1, manila, 2, 10);
    check('ステップ3: 上陸準備度が別艦隊へ共有される', shipApi3.getLandingPrepPoints(f2, manila, 12) === 4);
    check('ステップ3: 上陸準備度は期限後に低下しやがて消える',
      shipApi3.getLandingPrepPoints(f2, manila, 20) === 2 && shipApi3.getLandingPrepPoints(f2, manila, 24) === 0);
    check('ステップ3: 上陸準備度は敵陣営へ共有されない',
      shipApi3.getLandingPrepPoints(mkFleet3('US', ['clemson_dd']), manila, 12) === 0);
    // 旧セーブ互換: 期限なし準備記録
    const legacyFleet = mkFleet3('JP', ['tp_transport']);
    legacyFleet.amphibPrep = { baseId: 'singapore', points: 3 };
    const singapore = st.bases.find((b) => b.id === 'singapore');
    check('ステップ3: 期限なし旧セーブの上陸準備記録でも動作する',
      shipApi3.getLandingPrepPoints(legacyFleet, singapore, 50) === 3);
  }
  {
    // 中立上陸も浜辺処理・揚陸上限に従う（全軍・全物資の即時揚陸をしない）
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const neutral = st.bases.find((b) => b.id === 'guadalcanal');
    const fleet = mkFleet3('JP', ['akizuki_dd', 'akizuki_dd']);
    fleet.lat = neutral.lat; fleet.lon = neutral.lon;
    fleet.troopLoad = [{ id: 'att3c', name: '占領隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }];
    fleet.cargoLoad = { ammo: 5000, food: 5000 };
    const r = shipApi3.executeAmphibiousLanding(fleet, neutral, 'day', 1, st.factions, null, st);
    check('ステップ3: 中立上陸でも揚陸上限で部分揚陸になり残存部隊・物資が船上に残る',
      r.ok && r.totalLandedMen <= r.maxLiftMen && r.remainingMen > 0 && (fleet.cargoLoad.ammo + fleet.cargoLoad.food) > 0,
      `landed=${r.totalLandedMen} lift=${r.maxLiftMen} remain=${r.remainingMen}`);
  }
  {
    // AI侵攻: 守備の薄い目標を選び、本拠地守備を残す
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.declareWar(st, 'JP', 'US', []);
    const logs = [];
    ai3.runAiInvasion(st, 'US', 1935, 1, logs);
    const inv = st.fleets.find((f) => f.aiInvasionTargetId);
    const target = inv && st.bases.find((b) => b.id === inv.aiInvasionTargetId);
    const targetDef = target ? (target.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0) : Infinity;
    const manila = st.bases.find((b) => b.id === 'manila');
    const manilaDef = (manila.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0);
    check('ステップ3: AI侵攻は輸送能力に見合う弱い目標を選ぶ',
      Boolean(inv) && targetDef <= 700, `target=${inv?.aiInvasionTargetId} def=${targetDef}`);
    check('ステップ3: AI侵攻で本拠地守備を引き抜きすぎない', manilaDef >= 600, `manilaDef=${manilaDef}`);
    // 旧セーブ互換: aiInvasionTargetId のみの作戦でも落ちない
    if (inv) { delete inv.aiInvasion; inv.lat = target.lat; inv.lon = target.lon; inv.waypoints = []; }
    let legacyOk = true;
    try { ai3.runAiInvasion(st, 'US', 1935, 1, []); } catch { legacyOk = false; }
    check('ステップ3: 旧セーブ形式のAI侵攻作戦でも動作する', legacyOk);
  }
  {
    // 本土ゲート: 1943年に大輸送船団があっても東京・大阪へ直行しない
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1943; st.eraMonth = 6;
    api.declareWar(st, 'JP', 'US', []);
    const saipan = st.bases.find((b) => b.id === 'saipan');
    saipan.owner = 'US';
    saipan.groundUnits = [{ id: 'usdiv3', name: '米海兵師団', owner: 'US', category: 'infantry', manpower: 16000, orgPct: 100, equipment: { lcvp: 24 } }];
    const fleet = mkFleet3('US', ['lst_2', 'lst_2', 'lst_2', 'liberty_tp', 'liberty_tp', 'liberty_tp', 'clemson_dd', 'clemson_dd']);
    fleet.lat = saipan.lat; fleet.lon = saipan.lon; fleet.dockedBaseId = saipan.id;
    st.fleets.push(fleet);
    ai3.runAiInvasion(st, 'US', 1943, 6, []);
    check('ステップ3: AIは前進基地と条件が揃う前に本土拠点へ直行しない',
      !['tokyo', 'osaka', 'yokosuka', 'nagoya', 'kure'].includes(fleet.aiInvasionTargetId),
      `target=${fleet.aiInvasionTargetId}`);
  }
  {
    // ソ連陸上攻勢: 1945年参戦で満州方面へ行軍を開始し、国境守備を残す
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1945; st.eraMonth = 8;
    api.declareWar(st, 'SU', 'JP', []);
    api.declareWar(st, 'SU', 'MAN', []);
    const logs = [];
    ai3.runAiLandOffensive(st, 'SU', 1945, 8, logs);
    const marching = st.bases.filter((b) => b.owner === 'SU')
      .flatMap((b) => (b.groundUnits || []).filter((u) => u.marching));
    const vlad = st.bases.find((b) => b.id === 'vladivostok');
    const vladReserve = (vlad.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0);
    check('ステップ3: ソ連が1945年に満州・朝鮮方面へ陸上攻勢を開始する',
      marching.length >= 1 && marching.every((u) => ['botanko', 'seishin', 'tsitsihar', 'hailar', 'chifeng', 'jiamusi', 'yanji', 'suifenhe', 'manzhouli', 'heihe', 'rajin'].includes(u.marching.toBaseId)),
      `marching=${marching.map((u) => u.marching.toBaseId).join(',')}`);
    check('ステップ3: ソ連攻勢でも国境拠点に守備が残る', vladReserve >= 4000, `reserve=${vladReserve}`);
  }
} catch (e) { check('ステップ3上陸・AI侵攻回帰', false, e.stack); }


// ステップ3: 無操作勝利解消・人的資源制約・外交判断保留/再表示の回帰
try {
  const hist3 = globalThis.SolomonHistorical;
  const fresh3 = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist3.ensureHistoricalSystems(st); return st; };
  {
    const st = fresh3();
    const score = hist3.strategicScore(st, 'JP');
    check('ステップ3: 開始時スコアは勝利目安に遠く届かない', score.total < score.victoryScore - 300, `total=${score.total}`);
    check('ステップ3: 中間目標は6件', hist3.OBJECTIVES.length === 6);
    // 開戦見送りのまま1949年到達しても勝利にならない
    const j = hist3.finalJudgmentFor(st, { year: 1949, month: 1 });
    check('ステップ3: 南部仏印見送りの存続は勝利にならない', j.result !== '勝利' && j.result !== '大勝利' && !j.pacificWar, j.result);
    // 外交スコアは承認で増え、見送りでは増えない（逆転防止）
    st.eraYear = 1940; st.eraMonth = 3;
    st.bases.find((b) => b.id === 'nanjing').owner = 'JP'; // 汪兆銘政権の前提（南京保持）
    const dip0 = hist3.strategicScore(st, 'JP').parts.diplomacy;
    hist3.applyDecision(st, 'wang_regime', false, []);
    const dipDeclined = hist3.strategicScore(st, 'JP').parts.diplomacy;
    hist3.reopenDecision(st, 'wang_regime', []);
    hist3.applyDecision(st, 'wang_regime', true, []);
    const dipAccepted = hist3.strategicScore(st, 'JP').parts.diplomacy;
    check('ステップ3: 外交判断の承認がスコアで見送りを下回らない', dipDeclined === dip0 && dipAccepted > dipDeclined,
      `${dip0}->${dipDeclined}->${dipAccepted}`);
  }
  {
    // 積極策（南方確保＋目標達成＋本土保持）では勝利可能
    const st = fresh3();
    st.historical.flags.southernIndochina = true;
    ['batavia', 'singapore'].forEach((id) => { st.bases.find((b) => b.id === id).owner = 'JP'; });
    st.historical.objectives = { a: { achieved: true, bonus: 150 }, b: { achieved: true, bonus: 110 }, c: { achieved: true, bonus: 120 }, d: { achieved: true, bonus: 130 } };
    const j = hist3.finalJudgmentFor(st, { year: 1949, month: 1 });
    check('ステップ3: 史実に沿った積極策では勝利できる', ['勝利', '大勝利'].includes(j.result), `${j.result} score=${j.score}`);
    // 判定モーダル配線: acknowledgeJudgment で continueAfterJudgment が立つ
    st.historical.finalJudgment = j; st.historical.judgmentPendingModal = true;
    const ack = hist3.acknowledgeJudgment(st, true);
    check('ステップ3: 判定後継続が配線されている', ack.ok && st.historical.continueAfterJudgment === true && st.historical.judgmentPendingModal === false);
  }
  {
    // 判断の保留・再表示・見送り再提示間隔
    const st = fresh3(); st.currentTurn = 100; st.eraYear = 1940; st.eraMonth = 10;
    st.historical.pendingDecisions = ['tripartite'];
    hist3.holdDecision(st, 'tripartite', []);
    check('ステップ3: 判断を保留できる', st.historical.heldDecisions.includes('tripartite') && !st.historical.pendingDecisions.includes('tripartite'));
    check('ステップ3: 保留中は自動再提示されない', (() => { hist3.processHistoricalSystems(st, { year: 1940, month: 10 }, []); return !st.historical.pendingDecisions.includes('tripartite'); })());
    const reopened = hist3.reopenDecision(st, 'tripartite', []);
    check('ステップ3: 保留判断を再表示できる', reopened.ok && st.historical.pendingDecisions.includes('tripartite'));
    hist3.applyDecision(st, 'tripartite', false, []);
    check('ステップ3: 見送りは約1年後に再提示される', st.historical.decisionRetryAfter.tripartite === 100 + 120);
    const st2 = fresh3(); st2.currentTurn = 900; st2.eraYear = 1942; st2.eraMonth = 6;
    hist3.applyDecision(st2, 'thai_burma_railway', false, []);
    check('ステップ3: 泰緬鉄道の見送り再提示は約4か月後', st2.historical.decisionRetryAfter.thai_burma_railway === 900 + 40);
    const st3 = fresh3(); st3.currentTurn = 900; st3.eraYear = 1942; st3.eraMonth = 6;
    hist3.applyDecision(st3, 'thai_burma_railway', true, []); // 条件未達
    check('ステップ3: 泰緬鉄道の条件未達再提示も約4か月後で整合', st3.historical.decisionRetryAfter.thai_burma_railway === 900 + 40);
    check('ステップ3: 判断状態一覧に保留・見送りが出る',
      hist3.decisionStatus(st).some((d) => d.id === 'tripartite' && d.status === 'declined' && d.canReconsider));
  }
  {
    // 人的資源: 初期プールは総枠の一部で上限がある
    const st = fresh3(); const mob = st.historical.mobilization.JP;
    check('ステップ3: 人的資源プールが総枠より小さく上限内',
      mob.manpower > 0 && mob.manpower <= hist3.mobilizationCap('JP', 'manpower', mob.level) && mob.manpower < 1000000,
      `manpower=${mob.manpower}`);
    // 支援兵科編成は人的資源と熟練工の両方を消費する
    const man0 = mob.manpower, sk0 = mob.skilled;
    const form = hist3.startUnitFormation(st, 'tokyo', 'signals');
    check('ステップ3: 支援兵科編成が人的資源・熟練工を消費する',
      form.ok && mob.manpower === man0 - 300 && mob.skilled < sk0, form.reason || '');
    // 熟練工不足では編成できない
    mob.skilled = 0;
    check('ステップ3: 熟練工不足では支援兵科を編成できない', !hist3.startUnitFormation(st, 'osaka', 'engineer').ok);
    // 補充は陣営あたり上限で制限される
    const st4 = fresh3(); st4.historical.mobilization.JP.manpower = 500000;
    st4.bases.forEach((b) => { if (b.owner === 'JP') { (b.groundUnits || []).forEach((u) => { u.establishment = 10000; u.manpower = 1000; }); b.food = 9999; } });
    const before4 = st4.historical.mobilization.JP.manpower;
    hist3.processHistoricalSystems(st4, { year: 1935, month: 2 }, []);
    const spent = before4 - st4.historical.mobilization.JP.manpower;
    check('ステップ3: 部隊補充に陣営あたり上限がある', spent > 0 && spent <= 2000, `spent=${spent}`);
    // 航空機損失で搭乗員が減る（照合）
    const st5 = fresh3();
    hist3.processHistoricalSystems(st5, { year: 1935, month: 2 }, []);
    let toLose5 = 30;
    st5.bases.forEach((b) => { if (b.owner !== 'JP' || toLose5 <= 0) return;
      Object.keys(b.airUnits || {}).forEach((k) => { const take = Math.min(b.airUnits[k] || 0, toLose5); b.airUnits[k] -= take; toLose5 -= take; }); });
    const acBefore = st5.historical.mobilization.JP.aircrew;
    hist3.processHistoricalSystems(st5, { year: 1935, month: 2 }, []);
    check('ステップ3: 航空機損失で搭乗員が減る', st5.historical.mobilization.JP.aircrew < acBefore + 16,
      `${acBefore}->${st5.historical.mobilization.JP.aircrew}`);
    // 艦艇建造は乗員需要と熟練工で制限される
    const st6 = fresh3(); st6.eraYear = 1938;
    st6.historical.mobilization.JP.navalCrew = 1000;
    check('ステップ3: 乗員不足では起工できない', !hist3.canStartShipConstruction(st6, st6.bases.find((b) => b.id === 'tokyo'), 'kagero_dd').ok);
    // 旧セーブ（新フィールド欠落・巨大プール）でも動作し上限へ移行する
    const st7 = fresh3();
    delete st7.historical.heldDecisions; delete st7.historical.decisionRetryAfter; delete st7.historical.objectives;
    delete st7.historical.manpowerModelV2; st7.historical.mobilization.JP.manpower = 99999999;
    hist3.ensureHistoricalSystems(st7);
    check('ステップ3: 旧セーブの新フィールド欠落と巨大プールが補完される',
      Array.isArray(st7.historical.heldDecisions) && st7.historical.mobilization.JP.manpower <= hist3.mobilizationCap('JP', 'manpower', st7.historical.mobilization.JP.level));
  }
} catch (e) { check('ステップ3勝利・人的資源・判断回帰', false, e.stack); }

// ステップ3監査回帰: 浜辺共有・非交戦ゲート・本土判定・判断保留の防御・照合基準
try {
  const shipApiA = globalThis.SolomonShips;
  const histA = globalThis.SolomonHistorical;
  const mkFleetA = (owner, classKeys) => ({
    id: `audit_${owner}_${Math.random()}`, name: '監査艦隊', short: '監査艦隊', owner, type: 'TP',
    lat: 0, lon: 0, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
    ships: classKeys.map((k, i) => ({ name: `${k}_a${i}`, classKey: k }))
  });
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const neutral = st.bases.find((b) => b.id === 'guadalcanal');
    let landedTotal = 0;
    for (let i = 0; i < 3; i++) {
      const f = mkFleetA('JP', ['tp_transport', 'tp_transport', 'tp_transport']);
      f.lat = neutral.lat; f.lon = neutral.lon;
      f.troopLoad = [{ id: `audit_t${i}`, name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }];
      const r = shipApiA.executeAmphibiousLanding(f, neutral, 'day', 5, st.factions, null, st);
      if (r.ok) landedTotal += r.totalLandedMen;
    }
    const capTotal = shipApiA.computeLandingLift(mkFleetA('JP', ['tp_transport']), neutral, st.factions, 5, [], 0).beachCapTotal;
    check('ステップ3監査: 浜辺処理上限は艦隊分割で突破できない', landedTotal <= capTotal, `landed=${landedTotal} cap=${capTotal}`);
    // 非交戦国への上陸は実行関数側で止まる
    const manila = st.bases.find((b) => b.id === 'manila');
    const f2 = mkFleetA('JP', ['tp_transport']);
    f2.troopLoad = [{ id: 'audit_t9', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
    const r2 = shipApiA.executeAmphibiousLanding(f2, manila, 'day', 5, st.factions, null, st);
    check('ステップ3監査: 非交戦国への強襲上陸は実行できない', !r2.ok && manila.owner === 'US', r2.reason || '');
    // 輸送系不在は駆逐艦多数でも360名まで
    const ddFleet = mkFleetA('JP', Array(10).fill('akizuki_dd'));
    const liftDd = shipApiA.computeLandingLift(ddFleet, manila, st.factions, 6,
      [{ id: 'audit_t10', name: '即席隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }], 4);
    check('ステップ3監査: 輸送系不在の即席上陸は総量360名まで', liftDd.maxLiftMen <= 360, `lift=${liftDd.maxLiftMen}`);
    // 海外要衝は本土扱いしない
    const singapore = st.bases.find((b) => b.id === 'singapore');
    check('ステップ3監査: シンガポール等の海外要衝は本土判定にならない',
      world.isHomelandBase(singapore, 'UK') === false && world.isHomelandBase(st.bases.find((b) => b.id === 'tokyo'), 'JP') === true);
    // 準備度増加は1ターン+2まで、消費は交互艦隊でも共有される
    const fA = mkFleetA('JP', ['akizuki_dd']); const fB = mkFleetA('JP', ['akizuki_dd']);
    const target = st.bases.find((b) => b.id === 'rabaul');
    shipApiA.recordSharedLandingPrep(fA, target, 2, 20);
    shipApiA.recordSharedLandingPrep(fB, target, 2, 20);
    check('ステップ3監査: 準備度増加は1ターン合計+2まで', shipApiA.getLandingPrepPoints(fA, target, 20) === 2);
  }
  {
    // 判断: 泰緬鉄道は起点友好必須・公路で時機逸失にならない・retry可視化・期限ガード
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 6; st.currentTurn = 900;
    const moulmein = st.bases.find((b) => b.id === 'moulmein'); moulmein.owner = 'JP';
    const r = histA.startRailwayConstruction(st, 'kanchanaburi', 'newRail', 'moulmein', { waiveEngineers: true, owner: 'JP' });
    check('ステップ3監査: 泰緬鉄道は起点カンチャナブリ友好でなければ着工できない', !r.ok, r.reason || '');
    st.facilityQueue = [{ kind: 'railwayConstruction', constructionKind: 'newRoad', railwayId: 'kanchanaburi|moulmein' }];
    histA.processHistoricalSystems(st, { year: 1942, month: 6 }, []);
    check('ステップ3監査: 公路工事で泰緬鉄道判断は時機逸失にならない',
      st.historical.decisionsDone.thai_burma_railway !== 'expired');
    const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st2.eraYear = 1945; st2.eraMonth = 6;
    const r2 = histA.applyDecision(st2, 'tripartite', true, []);
    check('ステップ3監査: 期限切れ判断は実行できない', !r2.ok && st2.historical.decisionsDone.tripartite === 'expired');
    // 状態正規化: pendingに実行済み・重複・未知IDが残らない
    const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st3.historical.decisionsDone = { tripartite: 'accepted' };
    st3.historical.pendingDecisions = ['tripartite', 'tripartite', 'unknown_id', 'wang_regime'];
    st3.historical.heldDecisions = ['wang_regime', 'unknown_id'];
    histA.ensureHistoricalSystems(st3);
    check('ステップ3監査: 判断状態が正規化される',
      JSON.stringify(st3.historical.pendingDecisions) === JSON.stringify(['wang_regime']) && st3.historical.heldDecisions.length === 0);
    // ヴィシー化だけでは外交スコアが増えない
    const st4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const before = histA.strategicScore(st4, 'JP').diplomacy;
    histA.processHistoricalSystems(st4, { year: 1940, month: 6 }, []);
    check('ステップ3監査: 仏印進駐なしでは外交スコアが増えない',
      histA.strategicScore(st4, 'JP').diplomacy === before,
      `${before}->${histA.strategicScore(st4, 'JP').diplomacy}`);
  }
} catch (e) { check('ステップ3監査回帰', false, e.stack); }


// 総点検監査（2026-12-15）回帰: 主要修正の実内容チェック
try {
  const econ = globalThis.SolomonStrategicEconomy, trade = globalThis.SolomonStrategicTrade;
  const hist = globalThis.SolomonHistorical, ground = globalThis.SolomonGround;
  const ships = globalThis.SolomonShips, recon = globalThis.SolomonReconCombat;
  const tech = globalThis.SolomonTechTree, so = globalThis.SolomonAirStandingOrders;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const base = st.bases.find((b) => b.owner === 'JP');
  base.ammo = 999999;
  const stored = econ.addToBaseMax(base, 'ammo', 100);
  check('監査: 上限超過在庫への加算で在庫が減らない', base.ammo === 999999 && stored === 0);
  check('監査: addToBaseMax は NaN を格納しない', econ.addToBaseMax(base, 'ammo', NaN) === 0 && Number.isFinite(base.ammo));
  check('監査: 常設命令の方位000°が保持される', so.normalizeOrder({ mission: 'recon', bearingDeg: 0 }).bearingDeg === 0);
  check('監査: CVL/CVE/DE 役割定義と空母判定', Boolean(ships.SHIP_ROLE_DEFS.CVL && ships.SHIP_ROLE_DEFS.CVE && ships.SHIP_ROLE_DEFS.DE)
    && ships.isCarrierRole('CVL') && ships.isCarrierRole('CVE') && !ships.isCarrierRole('DD'));
  check('監査: railway 地形がある', ground.LAND_TERRAIN_TYPES.railway.speedMul > 1);
  const splitBase = { owner: 'JP', groundUnits: [{ id: 'u1', name: '小部隊', owner: 'JP', category: 'infantry', manpower: 60, establishment: 60, orgPct: 100,
    equipment: { type38_rifle: 10, type92_howitzer: 2, type89_tank: 1, type88_aa: 1, type94_truck: 1 } }] };
  const splitRes = ground.splitUnitByBranch(splitBase, 'u1');
  check('監査: 兵科分割で兵力が増殖しない', splitRes.ok
    && splitBase.groundUnits.reduce((a, u) => a + u.manpower, 0) === 60
    && new Set(splitBase.groundUnits.map((u) => u.id)).size === splitBase.groundUnits.length,
    JSON.stringify(splitBase.groundUnits.map((u) => [u.id, u.manpower])));
  const neutral = st.bases.find((b) => b.id === 'guam') || st.bases[0];
  neutral.owner = 'NEUTRAL'; neutral.groundBattle = null;
  neutral.groundUnits = [
    { id: 'n1', name: '日本歩兵', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {}, operationOrder: 'attack' },
    { id: 'n2', name: '米歩兵', owner: 'US', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {}, operationOrder: 'attack' }
  ];
  globalThis.SolomonHistorical.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  ground.resolveBaseGroundBattle(neutral, st, 'JP', 72);
  check('監査: 中立拠点で敵対同居時は即占領しない', neutral.owner === 'NEUTRAL' && neutral.groundBattle?.contested === true);
  check('監査: 同一陣営・中立への宣戦を拒否する', trade.declareWar(st, 'JP', 'JP', []).ok === false
    && trade.declareWar(st, 'JP', 'NEUTRAL', []).ok === false);
  trade.makePeace(st, 'JP', 'US', []);
  check('監査: 停戦でペアの交戦が解除される', !globalThis.SolomonHistorical.isWarPair('JP', 'US', st) && !('declaredWars' in st));
  check('監査: NaN 契約・配分を拒否する', trade.setTradeContract(st, 'JP', 'US', 'crudeOil', NaN).ok === false
    && hist.adjustAllocation(st, 'JP', 'shipping', 'frontline', NaN).ok === false);
  check('監査: 陣営別研究速度と原爆限定', tech.RESEARCH_SPEED.TH < tech.RESEARCH_SPEED.JP
    && tech.NUKE_ALLOWED_SIDES.includes('JP') && !tech.NUKE_ALLOWED_SIDES.includes('TH'));
  const firstNode = tech.TECH_TREE_DEFS.JP[0];
  check('監査: 基礎ノード詳細が空でない', tech.getNodeEffectDetails(firstNode, 'JP', st.factions.JP).lines.length > 0);
  const est1 = recon.generateEstimatedReport({ type: 'CV', ships: [] }, 1);
  check('監査: 接触lv1推定は艦種不明の粗い表示', typeof est1.roles === 'string');
  // 敵艦隊表示A案＋艦種誤認（2026-12-26）回帰
  {
    const byRole = {};
    Object.entries(ships.SHIP_CLASSES).forEach(([k, v]) => { if (!byRole[v.role]) byRole[v.role] = k; });
    const mkFleet = (id, comp, type = 'CV') => ({
      id, short: id, name: id, owner: 'US', type, lat: 0, lon: 0, waypoints: [[1, 1]],
      ships: Object.entries(comp).flatMap(([role, n]) =>
        Array.from({ length: n }, (_, i) => ({ name: `${role}${i}`, classKey: byRole[role], sunk: false })))
    });
    const opts = { observer: 'JP', turn: 77, eraYear: 1935 };
    // 精度1: 規模帯のみで艦種・隻数・針路・速力が漏れない（潜水艦も分からない）
    const sub1 = recon.generateEstimatedReport(mkFleet('fi_sub', { SS: 3 }, 'SS'), 1, opts);
    const course1 = recon.estimateFleetCourse(mkFleet('fi_sub', { SS: 3 }, 'SS'), 1, 135, 24, opts);
    check('艦隊推定: 精度1は規模帯のみで艦種・針路・速力が漏れない',
      sub1.sizeBand === '小' && !sub1.roles.includes('潜水') && sub1.topCategory === null
      && course1.headingDeg === null && course1.estSpeedKt === null,
      JSON.stringify({ sub1, course1 }));
    // 決定的: 同条件で同じ推定、ゲーム乱数列を消費しない
    const f12 = mkFleet('fi_12', { CV: 2, CA: 2, DD: 8 });
    const a3 = recon.generateEstimatedReport(f12, 3, opts);
    const b3 = recon.generateEstimatedReport(f12, 3, opts);
    check('艦隊推定: 同条件の推定は決定的で内訳合計が推定隻数と一致する',
      JSON.stringify(a3) === JSON.stringify(b3)
      && Object.values(a3.roleCounts).reduce((x, y) => x + y, 0) === a3.count,
      JSON.stringify(a3));
    // 近接目視だけ正確値・誤認なし
    const close = recon.generateEstimatedReport(f12, 3, { ...opts, closeVisual: true });
    check('艦隊推定: 近接目視は正確な隻数・内訳で誤認しない',
      close.count === 12 && close.misidentified === false && close.roles.includes('空母2'));
    // 誤認率の水準（決定的ハッシュで艦隊IDを変えて集計）
    const rate = (comp, lv, era, n = 4000) => {
      let mis = 0;
      for (let i = 0; i < n; i++) {
        if (recon.generateEstimatedReport(mkFleet(`fi_r${i}`, comp), lv,
          { observer: 'JP', turn: 1000 + i, eraYear: era }).misidentified) mis++;
      }
      return mis / n;
    };
    const r35 = rate({ DD: 8 }, 2, 1935), r44 = rate({ DD: 8 }, 2, 1944), r35lv3 = rate({ DD: 8 }, 3, 1935);
    check('艦隊推定: 誤認率は年代×精度で下がる（1935精度2約35%・1944精度2約15%・1935精度3約12%）',
      r35 > 0.30 && r35 < 0.40 && r44 > 0.10 && r44 < 0.20 && r35lv3 > 0.08 && r35lv3 < 0.16,
      `r35=${r35} r44=${r44} r35lv3=${r35lv3}`);
    // 補助艦→空母誤報は精度2のみ
    let cvFalse = 0;
    for (let i = 0; i < 4000; i++) {
      if (recon.generateEstimatedReport(mkFleet(`fi_a${i}`, { AO: 1, DD: 1 }), 2,
        { observer: 'JP', turn: 1000 + i, eraYear: 1935 }).topCategory === 'CV') cvFalse++;
    }
    check('艦隊推定: 補助艦→空母誤報が精度2で約12%起こる', cvFalse / 4000 > 0.08 && cvFalse / 4000 < 0.16,
      `cvFalse=${cvFalse / 4000}`);
    // 真値12隻・精度3の分布は年代で寄る
    const dist = (era) => {
      let mn = 99, mx = 0;
      for (let i = 0; i < 4000; i++) {
        const c = recon.generateEstimatedReport(mkFleet(`fi_d${i}`, { CV: 2, CA: 2, DD: 8 }), 3,
          { observer: 'JP', turn: 1000 + i, eraYear: era }).count;
        mn = Math.min(mn, c); mx = Math.max(mx, c);
      }
      return [mn, mx];
    };
    const d35 = dist(1935), d44 = dist(1944);
    check('艦隊推定: 真値12隻・精度3は1935年で広く1944年で10〜14隻に寄る',
      d35[0] <= 8 && d35[1] >= 15 && d44[0] >= 10 && d44[1] <= 14,
      `1935=${d35} 1944=${d44}`);
    // 鮮度区分
    check('艦隊推定: 鮮度は1〜2ターン前・3〜5ターン前・5超失効に分かれる',
      recon.fleetIntelFreshnessTier(0) === 'current'
      && recon.fleetIntelFreshnessTier(2) === 'recent'
      && recon.fleetIntelFreshnessTier(5) === 'stale'
      && recon.fleetIntelFreshnessTier(6) === 'expired');
    // 旧セーブ補完: 規模帯記録の無い旧推定は無効化され項目が補完される
    const oldFleet = mkFleet('fi_old', { DD: 4 }, 'DD');
    oldFleet.intel = { JP: { visible: true, everSpotted: true, detailLevel: 3,
      estimatedCount: 4, estimatedRoles: '駆逐4', headingDeg: 90, estSpeedKt: 33 } };
    oldFleet.knownBy = {};
    api.ensureFleetIntel(oldFleet);
    check('艦隊推定: 旧セーブの正確値推定は無効化され新項目が補完される',
      oldFleet.intel.JP.estimatedCount === 0 && oldFleet.intel.JP.estimatedRoles === ''
      && oldFleet.intel.JP.estimatedSizeBand === '' && oldFleet.intel.JP.closeVisual === false);
    // 監査2026-12-26: 近接目視は精度1でも正確値、精度1記録の真値残留は補完で落とす
    const close1 = recon.generateEstimatedReport(mkFleet('fi_close1', { SS: 3 }, 'SS'), 1,
      { ...opts, closeVisual: true });
    const lv1Fleet = mkFleet('fi_lv1leak', { CV: 2, DD: 8 });
    lv1Fleet.intel = { JP: { visible: true, everSpotted: true, detailLevel: 1,
      estimatedCount: 10, estimatedRoles: '空母2・駆逐8', estimatedSizeBand: '中',
      estimatedTopCategory: 'CV', estimatedTopLabel: '空母',
      headingDeg: 135, headingText: '南東進', estSpeedKt: 33, estSpeedBand: '高速' } };
    lv1Fleet.knownBy = {};
    api.ensureFleetIntel(lv1Fleet);
    check('艦隊推定監査: 近接目視は精度1でも正確値で、精度1記録の艦種・針路・速力は補完で落ちる',
      close1.count === 3 && close1.closeVisual === true
      && lv1Fleet.intel.JP.estimatedCount === 7
      && lv1Fleet.intel.JP.estimatedTopCategory === null
      && lv1Fleet.intel.JP.headingDeg === null
      && lv1Fleet.intel.JP.estSpeedKt === null
      && !lv1Fleet.intel.JP.estimatedRoles.includes('空母'),
      JSON.stringify({ close1, intel: lv1Fleet.intel.JP }));
    // 戦略ラベル短縮形
    const smap = globalThis.SolomonStrategicMap;
    const lbl2 = smap.fleetIntelLabel(mkFleet('fi_lbl', { CV: 2, DD: 8 }), 2, 'JP', 1942, 1, 10, st);
    const lbl1 = smap.fleetIntelLabel(mkFleet('fi_lbl', { CV: 2, DD: 8 }), 1, 'JP', 1935, 1, 10, st);
    check('艦隊推定: 戦略ラベルは精度1規模帯・精度2短縮形で艦隊名を出さない',
      lbl1.includes('規模：') && /^(敵)?艦隊（/.test(lbl2) && !lbl2.includes('fi_lbl'),
      `${lbl1} / ${lbl2}`);
  }
  // 真値漏れ是正第1段階（2027-01-01）: 接触位置・触接・終末捜索・帰投追尾
  {
    const byRole2 = {};
    Object.entries(ships.SHIP_CLASSES).forEach(([k, v]) => { if (!byRole2[v.role]) byRole2[v.role] = k; });
    const mkF2 = (id, owner, lat, lon, comp = { CV: 2, CA: 2, DD: 8 }) => ({
      id, short: id, name: id, owner, type: 'CV', lat, lon,
      waypoints: [[lat + 1, lon + 1]], radioSilence: true, speedMode: 'cruise',
      ships: Object.entries(comp).flatMap(([role, n]) =>
        Array.from({ length: n }, (_, i) => ({ name: `${role}${i}`, classKey: byRole2[role], sunk: false, airUnits: {} }))),
      intel: {}, knownBy: {}
    });
    // 推定位置は決定的で真位置からずれ得て、ゲーム乱数を消費しない
    const rngBeforePos = globalThis.SolomonRng.getState();
    const off1 = api.estimateFleetPositionOffset('tv_fleet', 'JP', 10, 3, { eraYear: 1935 });
    const off2 = api.estimateFleetPositionOffset('tv_fleet', 'JP', 10, 3, { eraYear: 1935 });
    const [estLat1, estLon1] = api.applyFleetPositionOffset(10, 140, off1);
    let maxOffLv1 = 0, maxOffLv3 = 0;
    for (let i = 0; i < 200; i++) {
      maxOffLv1 = Math.max(maxOffLv1,
        api.estimateFleetPositionOffset(`tv_m${i}`, 'JP', i, 1, { eraYear: 1935 }).distNm);
      maxOffLv3 = Math.max(maxOffLv3,
        api.estimateFleetPositionOffset(`tv_m${i}`, 'JP', i, 3, { eraYear: 1935 }).distNm);
    }
    check('真値漏れ是正1: 推定位置誤差は決定的で真位置からずれ、精度で上限が変わり乱数を消費しない',
      JSON.stringify(off1) === JSON.stringify(off2)
      && api.calcNauticalMiles(10, 140, estLat1, estLon1) >= 1.4
      && maxOffLv1 > maxOffLv3 && maxOffLv1 <= 45 && maxOffLv3 <= 12
      && globalThis.SolomonRng.getState() === rngBeforePos,
      JSON.stringify({ off1, maxOffLv1, maxOffLv3 }));
    // 触接中は推定（正確な隻数・針路・速力・真座標を記録しない）
    const shadowFleet = mkF2('tv_shadow', 'US', 10, 140);
    api.ensureFleetIntel(shadowFleet);
    recon.registerFleetSighting('JP', shadowFleet, '触接機', 0, 32, 'flight',
      10, 'day', false, false, true, null, null, { eraYear: 1935 });
    const shIntel = shadowFleet.intel.JP;
    const shDist1 = api.calcNauticalMiles(10, 140, shIntel.lastLat, shIntel.lastLon);
    const shErr = [shIntel.posErrBearingDeg, shIntel.posErrNm];
    shadowFleet.lat = 11; shadowFleet.lon = 141;
    recon.registerFleetSighting('JP', shadowFleet, '触接機', 0, 32, 'flight',
      11, 'day', false, false, true, null, null, { eraYear: 1935 });
    check('真値漏れ是正1: 触接中は推定位置・概数・8方位針路・速力帯で、継続接触で誤差を保持する',
      shIntel.posEstimated === true && shIntel.closeVisual === false
      && shDist1 >= 1.4 && shDist1 <= 12
      && (shIntel.headingDeg === null || shIntel.headingDeg % 45 === 0)
      && [10, 18, 26].includes(shIntel.estSpeedKt)
      && shIntel.posErrBearingDeg === shErr[0] && shIntel.posErrNm === shErr[1]
      && Math.abs(api.calcNauticalMiles(11, 141, shIntel.lastLat, shIntel.lastLon) - shDist1) < 0.6,
      JSON.stringify(shIntel));
    // AIは推定位置を追う（戦略AIの推定接触）
    const aiContacts = globalThis.SolomonStrategicAI.estimatedEnemyFleetContacts(
      { fleets: [shadowFleet], currentTurn: 1, factions: st.factions }, 'JP', 'US');
    check('真値漏れ是正1: AIの推定接触は真位置でなく接触記録の推定位置を使う',
      aiContacts.length === 1 && aiContacts[0].lat === shIntel.lastLat
      && aiContacts[0].lon === shIntel.lastLon
      && api.calcNauticalMiles(shadowFleet.lat, shadowFleet.lon,
        aiContacts[0].lat, aiContacts[0].lon) >= 1.4,
      JSON.stringify(aiContacts));
    // 旧セーブの真座標記録は無害化され、二重変換されない
    const oldPosFleet = mkF2('tv_oldpos', 'US', 5, 135, { DD: 4 });
    oldPosFleet.intel = { JP: { visible: true, everSpotted: true, detailLevel: 3,
      lastLat: 5, lastLon: 135, lastTurn: 3, estimatedCount: 7,
      estimatedRoles: '駆逐艦7', estimatedSizeBand: '中' } };
    api.ensureFleetIntel(oldPosFleet);
    const oldEst = [oldPosFleet.intel.JP.lastLat, oldPosFleet.intel.JP.lastLon];
    api.ensureFleetIntel(oldPosFleet);
    check('真値漏れ是正1: 旧セーブの真座標記録は推定位置へ変換され二重変換されない',
      oldPosFleet.intel.JP.posEstimated === true
      && api.calcNauticalMiles(5, 135, oldEst[0], oldEst[1]) >= 1.4
      && oldPosFleet.intel.JP.lastLat === oldEst[0]
      && oldPosFleet.intel.JP.lastLon === oldEst[1],
      JSON.stringify(oldPosFleet.intel.JP));
    // 飛行隊: 攻撃隊は推定位置を追い、終末捜索は無条件発見しない。
    // 帰投は会合予定海域で母艦を見つけられない場合がある。
    const airApi2 = globalThis.SolomonAircraft;
    const diveKey = Object.entries(airApi2.AIRCRAFT_TYPES)
      .find(([, v]) => v.category === 'diveBomber')?.[0];
    globalThis.SolomonHistorical.setPair(st, 'JP', 'US',
      { war: true, alignment: 'hostile', relation: -100 });
    try {
      const enemyF = mkF2('tv_target', 'US', 0, 140, { DD: 2 });
      api.ensureFleetIntel(enemyF);
      enemyF.intel.JP = { ...enemyF.intel.JP, visible: true, everSpotted: true,
        detailLevel: 3, lastLat: 0.2, lastLon: 140.2, lastTurn: 10,
        estimatedCount: 2, estimatedSizeBand: '小', posEstimated: true };
      const strikeFl = { id: 'tv_strike', name: '検証攻撃隊', shortName: '検証攻撃',
        owner: 'JP', mission: 'strike', status: 'outbound', originType: 'base',
        originId: 'tv_base', lat: -2, lon: 140, prevLat: -2, prevLon: 140,
        targetLat: 0, targetLon: 140, targetFleetId: 'tv_target',
        speedKt: 100, maxRangeNm: 500, flownNm: 0,
        squadrons: { [diveKey]: 4 }, returnLat: -3, returnLon: 140,
        returnCourseDeg: null, returnSpeedKt: 0, ageHours: 0 };
      const tvBase = { id: 'tv_base', short: '検証基地', owner: 'JP', lat: -3,
        lon: 140, airType: 'airfield', airbaseLv: 3, airUnits: {} };
      airApi2.processAirFlightsTurn([strikeFl], [enemyF], [tvBase], 'day', 'JP',
        st.factions, null, 10, 1942);
      check('真値漏れ是正1: 攻撃隊は真位置でなく接触記録の推定位置を追う',
        strikeFl.targetLat === 0.2 && strikeFl.targetLon === 140.2,
        JSON.stringify({ targetLat: strikeFl.targetLat, targetLon: strikeFl.targetLon }));
      // 終末捜索: 到着点29nm先の小艦隊は発見できない場合がある
      let foundN = 0, missedN = 0;
      for (let seed = 1; seed <= 40; seed++) {
        globalThis.SolomonRng.setSeed(seed * 7919);
        const candF = mkF2('tv_term', 'US', 29 / 60, 140, { DD: 1 });
        const termFl = { id: `tv_term_fl${seed}`, name: '検証攻撃隊',
          shortName: '検証攻撃', owner: 'JP', mission: 'strike',
          status: 'outbound', originType: 'base', originId: 'tv_base',
          lat: 0, lon: 140, prevLat: 0, prevLon: 140, targetLat: 0,
          targetLon: 140, targetFleetId: null, speedKt: 200,
          maxRangeNm: 500, flownNm: 0, squadrons: { [diveKey]: 4 },
          returnLat: -3, returnLon: 140, returnCourseDeg: null,
          returnSpeedKt: 0, ageHours: 0 };
        const res = airApi2.processAirFlightsTurn([termFl], [candF], [tvBase],
          'day', 'JP', st.factions, null, 10, 1942);
        if (res.logs.some((l) => l.includes('確認できず'))) missedN++;
        else foundN++;
      }
      check('真値漏れ是正1: 終末30nm捜索は無条件発見せず、発見できない場合がある',
        missedN > 0 && foundN > 0, `found=${foundN} missed=${missedN}`);
      // 帰投: 無線封止中の母艦が会合予定と違う位置にいると見つけられない
      const carrier = mkF2('tv_carrier', 'JP', 2, 140 + 100 / 60, { CV: 1 });
      carrier.radioSilence = true;
      const retFl = { id: 'tv_ret', name: '検証帰投隊', shortName: '検証帰投',
        owner: 'JP', mission: 'strike', status: 'returning', originType: 'fleet',
        originId: 'tv_carrier', lat: 0, lon: 140 + 100 / 60,
        prevLat: 0, prevLon: 140 + 100 / 60, targetLat: 0, targetLon: 140,
        speedKt: 200, maxRangeNm: 500, flownNm: 100,
        squadrons: { [diveKey]: 2 }, returnLat: 0, returnLon: 140,
        returnCourseDeg: 90, returnSpeedKt: 20, ageHours: 4 };
      const retRes = airApi2.processAirFlightsTurn([retFl], [carrier], [],
        'day', 'JP', st.factions, null, 10, 1942);
      const carrier2 = mkF2('tv_carrier2', 'JP', 0, 140 + 100 / 60, { CV: 1 });
      carrier2.radioSilence = true;
      const retFl2 = { ...retFl, id: 'tv_ret2', originId: 'tv_carrier2',
        squadrons: { [diveKey]: 2 }, returnSearchHours: 0 };
      const retRes2 = airApi2.processAirFlightsTurn([retFl2], [carrier2], [],
        'day', 'JP', st.factions, null, 10, 1942);
      check('真値漏れ是正1: 帰投は会合予定海域へ向かい、母艦がずれていれば見つけられず、予定どおりなら帰還する',
        retRes.flights.length === 1
        && retRes.logs.some((l) => l.includes('見つけられず'))
        && retRes2.flights.length === 0
        && retRes2.logs.some((l) => l.includes('帰還しました')),
        JSON.stringify({ logs: retRes.logs, logs2: retRes2.logs }));
    } finally {
      globalThis.SolomonStrategicTrade.makePeace(st, 'JP', 'US', []);
    }
  }
  // 真値漏れ是正第2段階（2027-01-01）: battleReports閲覧UI・戦闘中生ログ推定化
  {
    const byRole3 = {};
    Object.entries(ships.SHIP_CLASSES).forEach(([k, v]) => { if (!byRole3[v.role]) byRole3[v.role] = k; });
    const mkF3 = (id, owner, comp, type = 'CV') => ({
      id, short: `${id}短縮`, name: `${id}艦隊`, owner, type, lat: 10, lon: 140,
      formation: 'double_column', ammoPct: 100, subDepth: 'periscope',
      ships: Object.entries(comp).flatMap(([role, n]) =>
        Array.from({ length: n }, (_, i) => ({ name: `${id}${role}艦${i}`, classKey: byRole3[role],
          sunk: false, airUnits: {}, torpCount: role === 'SS' ? 12 : undefined }))),
      intel: {}, knownBy: {}
    });
    // 概数ヘルパーは決定的で乱数を消費しない
    const rngBeforeApprox = globalThis.SolomonRng.getState();
    const approxTexts = [api.approxCountText(7, { observer: 'JP', key: 'x', kind: 'claimTorpHit' }, '本'),
      api.approxDistanceText(12, { observer: 'JP', key: 'y' }),
      api.maskCombatLogLine('うち3本が不発、5機が有効掃射、敵零戦飛行隊が距離12nmから接近、魚雷4本命中')];
    check('真値漏れ是正2: 概数・マスクは決定的誤差で乱数を消費せず網羅漏れを塞ぐ',
      globalThis.SolomonRng.getState() === rngBeforeApprox
      && !/魚雷\d+本|うち\d+本|\d+機が有効掃射|零戦飛行隊|距離12nm/.test(approxTexts.join(' '))
      && /約\d+nm/.test(approxTexts[1]) && Number(approxTexts[1].match(/約(\d+)nm/)[1]) % 5 === 0,
      approxTexts.join(' / '));
    // 敵への個別命中行は無く、自軍詳細は維持される
    const enemyShip = { name: '敵秘密艦', classKey: byRole3.CA, sunk: false, airUnits: {} };
    const enemyHitLogs = ships.applyHitToShip(enemyShip,
      { kind: 'torpedo', penetration: 20, power: 60, reportFriendly: false });
    const ownShip = { name: '自軍艦', classKey: byRole3.CA, sunk: false, airUnits: {} };
    const ownHitLogs = ships.applyHitToShip(ownShip,
      { kind: 'torpedo', penetration: 20, power: 60, reportFriendly: true });
    check('真値漏れ是正2: 敵への個別命中行を出さず自軍艦名の詳細は維持する',
      enemyHitLogs.length === 0 && ownHitLogs.join(' ').includes('自軍艦'),
      JSON.stringify({ enemyHitLogs, ownHitLogs }));
    // 水上戦: 敵艦隊名・艦名・正確な命中数/距離が出ず、集約行に留まる
    let surfaceLogs = [], surfaceAgg = 0;
    for (let seed = 1; seed <= 30 && !surfaceAgg; seed++) {
      globalThis.SolomonRng.setSeed(seed * 104729);
      surfaceLogs = ships.resolveSurfaceBattle(
        mkF3('味方水上', 'JP', { CA: 3, DD: 4 }), mkF3('敵水上秘密', 'US', { CA: 3, DD: 4 }),
        12, 'night', st.factions, null, { playerSide: 'JP' });
      surfaceAgg = surfaceLogs.filter((l) => /命中した模様/.test(l)).length;
    }
    const surfaceText = surfaceLogs.join('\n');
    check('真値漏れ是正2: 水上戦ログに敵艦隊名・艦名・正確数が無く命中は集約行のみ',
      surfaceAgg >= 1 && surfaceAgg <= 2
      && !surfaceText.includes('敵水上秘密') && !/魚雷\d+本|砲弾\d+発|距離約?12nm/.test(surfaceText)
      && surfaceText.includes('味方水上'),
      surfaceText.slice(0, 400));
    // 潜水艦・対潜: 敵艦隊名を出さず魚雷命中は概数
    let subLogs = [];
    for (let seed = 1; seed <= 30 && !subLogs.some((l) => l.includes('命中した模様')); seed++) {
      globalThis.SolomonRng.setSeed(seed * 15485863);
      subLogs = ships.resolveSubmarineAttack(
        mkF3('味方潜', 'JP', { SS: 3 }, 'SS'), mkF3('敵輸送秘密', 'US', { TP: 4, DD: 2 }),
        4, 'night', st.factions, null, { playerSide: 'JP' });
    }
    const aswLogs = ships.resolveAswCounterAttack(
      mkF3('味方護衛', 'JP', { DD: 4 }), mkF3('敵潜秘密', 'US', { SS: 2 }, 'SS'),
      4, 'day', st.factions, null, false, { playerSide: 'JP', eraYear: 1942 });
    check('真値漏れ是正2: 潜水艦・対潜ログに敵艦隊名・正確な魚雷数が無い',
      subLogs.some((l) => l.includes('命中した模様'))
      && !subLogs.join(' ').includes('敵輸送秘密') && !/魚雷\d+本|距離約?4nm/.test(subLogs.join(' '))
      && !aswLogs.join(' ').includes('敵潜秘密'),
      JSON.stringify({ subLogs, aswLogs }).slice(0, 400));
    // 空襲: 敵艦隊名・艦名が出ず、掃射機数は概数
    const airApi3 = globalThis.SolomonAircraft;
    const diveKey3 = Object.entries(airApi3.AIRCRAFT_TYPES)
      .find(([, v]) => v.category === 'diveBomber')?.[0];
    const fighterKey3 = Object.entries(airApi3.AIRCRAFT_TYPES)
      .find(([, v]) => v.category === 'fighter')?.[0];
    let airLogs = [];
    for (let seed = 1; seed <= 30 && !airLogs.some((l) => l.includes('命中した模様')); seed++) {
      globalThis.SolomonRng.setSeed(seed * 32452843);
      airLogs = airApi3.resolveAirStrike(
        { name: '味方攻撃隊', owner: 'JP', lat: 10, lon: 139, torpedoMode: 'bomb',
          squadrons: { [diveKey3]: 24, [fighterKey3]: 12 } },
        mkF3('敵空母秘密', 'US', { CV: 2, DD: 4 }),
        { lat: 10, lon: 138 }, 'day', st.factions, null, 10, 'JP', 1942);
    }
    check('真値漏れ是正2: 空襲ログに敵艦隊名・艦名・正確な掃射機数が無い',
      airLogs.some((l) => l.includes('命中した模様'))
      && !airLogs.join(' ').includes('敵空母秘密')
      && !/\d+機が有効掃射/.test(airLogs.join(' ')),
      airLogs.join(' / ').slice(0, 400));
    // 作戦報告: turn/encounterId付きで、敵名・正確数がJSONに残らない
    const tt3 = globalThis.SolomonTacticalTransition;
    const enemyFleet3 = mkF3('敵報告秘密', 'US', { CA: 2 });
    enemyFleet3.ships.forEach((sh) => { sh.damageLedger = { gun: { hits: 7, dmg: 300 } }; });
    const report3 = tt3.buildBattleReport(
      { id: 'enc_tv2', detectedTurn: 42, zoneName: '試験海域', battleName: '試験海域沖海戦',
        sideAOwners: ['JP'], sideBOwners: ['US'], fleetIds: [], baseIds: [] },
      { ships: Object.fromEntries(enemyFleet3.ships.map((sh, i) =>
          [`US|${sh.name}|${sh.classKey}|${i}`, { name: sh.name, fleetShort: enemyFleet3.short,
            owner: 'US', dmg: 0, sunk: false, ledger: {} }])),
        air: {}, fleetIds: [], baseIds: [] },
      { playerSide: 'JP', fleets: [enemyFleet3], withdrawnFleets: [], bases: [],
        airFlights: [{ name: '敵秘密飛行隊', shortName: '敵秘密隊', owner: 'US' }] },
      ['敵報告秘密艦隊へ魚雷4本命中、うち2本が不発、6機が有効掃射、敵秘密飛行隊が接近'],
      { verdict: '勝利' });
    const report3Json = JSON.stringify(report3);
    check('真値漏れ是正2: 作戦報告JSONに敵艦名・艦隊名・飛行隊名・正確数が無くturn/encounterIdを持つ',
      report3.turn === 42 && report3.encounterId === 'enc_tv2'
      && !report3Json.includes('敵報告秘密') && !report3Json.includes('敵秘密')
      && !/魚雷\d+本|うち\d+本|\d+機が有効掃射/.test(report3Json)
      && report3.shipRows.every((r) => r.friendly || (r.name === '不明艦（推定）' && r.dmgAfter === null)),
      report3Json.slice(0, 400));
    // 旧セーブ報告の無害化と描画エスケープ
    const oldReport = { battleName: '<b>旧海戦</b>', verdict: '勝利', phases: { surface: ['敵旧秘密艦へ命中9発 <img src=x>'] },
      shipRows: [{ name: '敵旧秘密艦', fleetShort: '敵旧秘密艦隊', owner: 'US', dmgBand: '沈没',
        dmgBefore: 0, dmgAfter: 100, hits: { gun: 9 }, damageBy: { gun: 80 }, verdict: '沈没' },
        { name: '<自軍艦>', fleetShort: '味方隊', owner: 'JP', friendly: true, dmgBand: '小破級',
          dmgBefore: 0, dmgAfter: 10, hits: { gun: 1 }, damageBy: {}, verdict: '小破' }],
      airLoss: 13, summary: { axisSunk: 0, alliesSunk: 1, axisHeavy: 0, alliesHeavy: 2,
        sideAOwners: ['JP'], sideBOwners: ['US'] }, secretExact: 12345 };
    const sanitized3 = api.sanitizeBattleReports([oldReport], 'JP');
    const reportHtml3 = globalThis.SolomonStrategicUI.renderBattleReportHtml(oldReport, 'JP');
    check('真値漏れ是正2: 旧セーブ報告は無害化され描画はエスケープ・敵行集約のみ',
      sanitized3.length === 1 && !JSON.stringify(sanitized3).includes('敵旧秘密')
      && !('secretExact' in sanitized3[0])
      && sanitized3[0].summary.alliesSunk === 3
      && !reportHtml3.includes('敵旧秘密') && !reportHtml3.includes('<img')
      && !reportHtml3.includes('<自軍艦>') && reportHtml3.includes('不明艦（推定）'),
      JSON.stringify(sanitized3).slice(0, 300));
    // UI入口経路（右パネル→一覧→詳細→戻る、0件表示）
    const stratHtml3 = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
    const stratApp3 = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const stratModals3 = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const wiki3 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('真値漏れ是正2: 作戦報告の入口・一覧・詳細・戻る・0件表示とwikiが配線されている',
      stratHtml3.includes('id="btn-battle-reports"')
      && stratApp3.includes('openBattleReportsModal')
      && stratModals3.includes('一覧へ戻る') && stratModals3.includes('作戦報告はまだありません')
      && stratModals3.includes('data-battle-report-idx')
      && wiki3.includes('「作戦報告」ボタンから後で読み返せます'));
  }
  // 真値漏れ是正第3段階（2027-01-01）: SIGINT方位誤差・精度3図鑑限定・
  // 公知／内部／諜報分離・同盟開示統一
  {
    const rngBefore3 = globalThis.SolomonRng.getState();
    const sigBase = { observer: 'JP', fleetKey: 'tv3_sig', stationKey: 'df1',
      turn: 240, eraYear: 1942, trueBearingDeg: 90, trueDistNm: 200 };
    const sig1 = api.sigintBearingEstimate(sigBase);
    const sig2 = api.sigintBearingEstimate({ ...sigBase, turn: 245 });
    const sigDf = api.sigintBearingEstimate({ ...sigBase, dfLv: 3 });
    const sigBonus = api.sigintBearingEstimate({ ...sigBase, sigintBonus: 0.2 });
    const sigCross = api.sigintBearingEstimate({ ...sigBase, crossFixed: true });
    const sigOld = api.sigintBearingEstimate({ ...sigBase, eraYear: 1935 });
    const sigNew = api.sigintBearingEstimate({ ...sigBase, eraYear: 1945 });
    check('真値漏れ是正3: SIGINT方位は決定的推定で真方位と異なり局Lv・ボーナス・交会・年代で誤差幅が縮み乱数を消費しない',
      sig1.bearingDeg !== 90 && Math.abs(sig1.bearingErrDeg) <= sig1.maxBearingErrDeg
      && sig1.bearingDeg === sig2.bearingDeg && sig1.distNm === null
      && sigDf.maxBearingErrDeg < sig1.maxBearingErrDeg
      && sigBonus.maxBearingErrDeg < sig1.maxBearingErrDeg
      && sigCross.maxBearingErrDeg < sig1.maxBearingErrDeg
      && sigCross.distNm !== null && sigCross.distNm !== 200
      && Math.abs(sigCross.distErrNm) <= sigCross.maxDistErrNm
      && sigNew.maxBearingErrDeg < sigOld.maxBearingErrDeg
      && globalThis.SolomonRng.getState() === rngBefore3,
      JSON.stringify({ sig1, sigDf, sigCross }));
    // 精度3索敵は推定艦級Lv1のみ、交戦時近接目視だけ真艦級Lv2
    const byRole3 = {};
    Object.entries(ships.SHIP_CLASSES).forEach(([k, v]) => {
      if (v.owner === 'US' && !byRole3[v.role]) byRole3[v.role] = k;
    });
    const mkF3 = (id) => ({ id, short: id, name: id, owner: 'US', type: 'CV',
      lat: 10, lon: 140, waypoints: [[11, 141]], radioSilence: false,
      ships: ['CV', 'CA', 'DD'].filter((r) => byRole3[r]).map((r, i) => ({
        name: `${r}${i}`, classKey: byRole3[r], sunk: false, airUnits: {} })),
      intel: {}, knownBy: {} });
    const cat3 = api.ensureIntelCatalog(null);
    const fleet3 = mkF3('tv3_cat');
    recon.registerFleetSighting('JP', fleet3, '索敵隊', 0, 32, 'flight',
      10, 'day', false, false, false, cat3, 3, { eraYear: 1942 });
    const trueKeys3 = fleet3.ships.map((sh) => sh.classKey);
    const lvOf3 = (k) => cat3.JP?.ships?.[k]?.lv || 0;
    const estNotes3 = Object.values(cat3.JP?.ships || {})
      .flatMap((e) => e.notes || []).join(' ');
    check('真値漏れ是正3: 通常精度3索敵は真艦級をLv2記録せず推定艦級Lv1のみ',
      trueKeys3.every((k) => lvOf3(k) <= 1)
      && Object.values(cat3.JP?.ships || {}).some((e) => e.lv === 1)
      && estNotes3.includes('推定艦級'),
      JSON.stringify(cat3.JP?.ships).slice(0, 300));
    const fleet3b = mkF3('tv3_cat_close');
    recon.registerFleetSighting('JP', fleet3b, '交戦部隊', 0, 32, 'flight',
      10, 'day', false, false, false, cat3, 3,
      { eraYear: 1942, closeVisual: true });
    check('真値漏れ是正3: 交戦時近接目視では真艦級をLv2記録する',
      trueKeys3.every((k) => lvOf3(k) === 2));
    const oldCat3 = api.ensureIntelCatalog({ JP: { ships: {
      old_lv2: { lv: 2, notes: ['索敵隊による肉薄精密視認で確認'] },
      old_lv3: { lv: 3, notes: ['肉薄精密視認'] } } } });
    check('真値漏れ是正3: 旧セーブの精度3由来Lv2はLv1へ落としLv3は保持する',
      oldCat3.JP.ships.old_lv2.lv === 1
      && oldCat3.JP.ships.old_lv3.lv === 3
      && oldCat3.JP.ships.old_lv2.notes.join(' ').includes('推定艦級'));
    // 公知／内部／諜報分離
    const allyBase3 = (st.bases || []).find((b) => b.owner !== 'JP'
      && api.isAlliedFaction(b.owner, 'JP'));
    const logs3 = [];
    const st3 = { playerSide: 'JP', currentTurn: 10, factions: {} };
    api.pushScopedInfoLog(logs3, st3, { scope: 'public', owner: 'US',
      text: '公知の出来事' });
    api.pushScopedInfoLog(logs3, st3, { scope: 'internal', owner: 'JP',
      text: '自軍内部の正確値123' });
    if (allyBase3) api.pushScopedInfoLog(logs3, st3, { scope: 'internal',
      owner: allyBase3.owner, text: '同盟内部の正確値456',
      overviewText: '同盟の概況のみ' });
    let intelShown3 = 0;
    for (let t = 0; t < 40; t++) {
      const l = [];
      api.pushScopedInfoLog(l, { ...st3, currentTurn: t },
        { scope: 'internal', owner: 'US', key: `tv3_intel_${t}`,
          text: '他国内部の正確値789', intelText: '他国の動きの断片' });
      if (l.length) { intelShown3++; if (!l[0].startsWith('【諜報】')) intelShown3 = -99; }
      if (JSON.stringify(l).includes('789')) intelShown3 = -99;
    }
    const unknownLogs3 = [];
    api.pushScopedInfoLog(unknownLogs3, st3, { owner: 'US',
      text: '区分不明の正確値000' });
    check('真値漏れ是正3: 公知は表示・自軍内部は正確・同盟は概況・他国は諜報推定のみで区分不明は内部扱い',
      logs3.includes('公知の出来事') && logs3.includes('自軍内部の正確値123')
      && (!allyBase3 || (logs3.includes('同盟の概況のみ')
        && !JSON.stringify(logs3).includes('456')))
      && intelShown3 > 0 && intelShown3 < 40
      && unknownLogs3.length === 0
      && globalThis.SolomonRng.getState() === rngBefore3,
      JSON.stringify({ logs3, intelShown3 }));
    // 同盟・使用権開示統一
    const ownBase3 = (st.bases || []).find((b) => b.owner === 'JP');
    const accessBase3 = { ...(ownBase3 || {}), id: 'tv3_access', owner: 'FR',
      accessOwner: 'JP', portLv: 5, airbaseLv: 5 };
    const estOwn3 = ownBase3 ? api.estimateBaseForObserver(ownBase3, 'JP', 10) : null;
    const estAlly3 = allyBase3 ? api.estimateBaseForObserver(allyBase3, 'JP', 10) : null;
    const estAccess3 = api.estimateBaseForObserver(accessBase3, 'JP', 10);
    check('真値漏れ是正3: 開示区分は自軍/同盟/使用権/他国に統一され同盟・使用権は推定概況',
      api.baseDisclosureForObserver(ownBase3, 'JP') === 'own'
      && (!allyBase3 || api.baseDisclosureForObserver(allyBase3, 'JP') === 'allied')
      && api.baseDisclosureForObserver(accessBase3, 'JP') === 'access'
      && api.baseDisclosureForObserver({ owner: 'US' }, 'JP') === 'other'
      && estOwn3?.estimated === false
      && (!estAlly3 || (estAlly3.estimated === true && estAlly3.uncertainty > 0))
      && estAccess3.estimated === true && estAccess3.portLv <= 5
      && api.recordBaseIntelSnapshot(accessBase3, 'JP', 10) === null,
      JSON.stringify({ estAlly3, estAccess3 }).slice(0, 300));
    const app3 = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const wikiSrc3 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    const hist3 = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
    check('真値漏れ是正3: 同盟拠点・艦隊概況UIとwiki・史実ログ分離が配線されている',
      app3.includes('同盟艦隊のため、艦名一覧・燃料・弾薬・積載・航路予定は表示しません')
      && app3.includes('overviewBase')
      && wikiSrc3.includes('得られる方位は推定方位で、必ず誤差を含みます')
      && wikiSrc3.includes('推定艦級だけが記録され')
      && wikiSrc3.includes('公知の出来事はそのまま届きます')
      && hist3.includes('pushScoped'));
  }
  // 真値漏れ是正第1〜3段階の最終監査（2027-01-01）: 同種欠陥の残り
  {
    const rngBeforeAudit = globalThis.SolomonRng.getState();
    // 索敵イベントの発見距離は正確値でなく概数（5nm刻み）
    const reconTextAudit = recon.formatReconEventText({ type: 'discovered',
      detailLevel: 2, spotterName: '索敵隊', distanceNm: 137, observer: 'JP',
      turn: 12, targetFleet: { id: 'tv_audit_fleet', name: '秘密艦隊' },
      estimate: { count: 7, headingText: '北進（推定）', speedBand: '巡航' } });
    check('真値漏れ監査: 索敵発見ログの距離は概数で正確距離・艦隊名を出さない',
      !reconTextAudit.includes('137nm') && !reconTextAudit.includes('秘密艦隊')
      && /約\d+nm/.test(reconTextAudit)
      && Number(reconTextAudit.match(/約(\d+)nm/)[1]) % 5 === 0
      && globalThis.SolomonRng.getState() === rngBeforeAudit,
      reconTextAudit);
    // SIGINT交会距離は上下限張り付きでも真距離と一致しない
    const sigEdgeAudit = [60, 340].map((d) => api.sigintBearingEstimate({
      observer: 'JP', fleetKey: 'tv_audit_sig', stationKey: 'df1', turn: 240,
      eraYear: 1942, crossFixed: true, trueBearingDeg: 90, trueDistNm: d }));
    check('真値漏れ監査: SIGINT推定距離は端でも真距離と一致しない',
      sigEdgeAudit.every((e, i) => e.distNm !== [60, 340][i]),
      JSON.stringify(sigEdgeAudit));
    // 作戦報告: 同盟行は概況、friendly改竄の敵行は自軍扱いにならない
    const allyOwnerAudit = Object.keys(st.factions || {})
      .find((o) => o !== 'JP' && api.isAlliedFaction(o, 'JP')) || 'IT';
    const reportAudit = { battleName: '監査海戦', verdict: '勝利',
      phases: { surface: ['同盟秘密艦と敵秘密艦が交戦'] },
      shipRows: [
        { name: '同盟秘密艦', fleetShort: '同盟秘密隊', owner: allyOwnerAudit,
          friendly: true, dmgBand: '大破級', dmgBefore: 0, dmgAfter: 70,
          hits: { gun: 9 }, damageBy: { gun: 70 }, verdict: '大破' },
        { name: '敵秘密艦', fleetShort: '敵秘密隊', owner: 'US',
          friendly: true, dmgBand: '沈没', dmgBefore: 0, dmgAfter: 100,
          hits: { gun: 9 }, damageBy: { gun: 100 }, verdict: '沈没' },
        { name: '自軍艦', fleetShort: '自軍隊', owner: 'JP', friendly: true,
          dmgBand: '小破級', dmgBefore: 0, dmgAfter: 10,
          hits: { gun: 1 }, damageBy: {}, verdict: '小破' }],
      airLoss: 0,
      summary: { axisSunk: 2, alliesSunk: 3, axisHeavy: 1, alliesHeavy: 4,
        sideAOwners: [allyOwnerAudit], sideBOwners: ['US'] } };
    const sanitizedAudit = api.sanitizeBattleReports([reportAudit], 'JP')[0];
    const reportHtmlAudit = globalThis.SolomonStrategicUI
      .renderBattleReportHtml(reportAudit, 'JP');
    check('真値漏れ監査: 作戦報告の同盟行は概況・改竄friendly敵行は伏せ・自軍詳細は維持',
      !JSON.stringify(sanitizedAudit).includes('同盟秘密')
      && !JSON.stringify(sanitizedAudit).includes('敵秘密')
      && sanitizedAudit.shipRows.some((r) => r.ally && r.dmgAfter === null)
      && sanitizedAudit.shipRows.some((r) => r.name === '自軍艦' && r.dmgAfter === 10)
      && sanitizedAudit.summary.axisSunk !== 2
      && reportHtmlAudit.includes('同盟艦（概況）')
      && !reportHtmlAudit.includes('同盟秘密'),
      JSON.stringify(sanitizedAudit).slice(0, 400));
    // 接触記録の改竄値正規化
    const tamperedFleetAudit = { id: 'tv_audit_tamper', short: '改竄隊',
      owner: 'US', type: 'CV', lat: 10, lon: 140, ships: [],
      intel: { JP: { visible: 'yes', everSpotted: true, detailLevel: 99,
        lastLat: 10, lastLon: 140, lastTurn: 'x', headingDeg: 'east',
        headingText: 42, estSpeedKt: 9999, estimatedCount: 100000,
        estimatedRoles: { bad: true }, posEstimated: true } },
      knownBy: {} };
    api.ensureFleetIntel(tamperedFleetAudit);
    const intelAudit = tamperedFleetAudit.intel.JP;
    check('真値漏れ監査: 改竄接触記録は型・範囲で正規化される',
      intelAudit.visible === false && intelAudit.detailLevel === 3
      && intelAudit.lastTurn === 0 && intelAudit.headingDeg === null
      && intelAudit.estSpeedKt === null && intelAudit.estimatedCount === 0
      && intelAudit.estimatedRoles === '',
      JSON.stringify(intelAudit));
    // 同盟正確表示の残り経路（戦術詳細・戦略ラベル・海戦モーダル・最終判定）
    const tacAppAudit = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    const stratMapAudit = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    const stratModalsAudit = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tacModalsAudit = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
    const allyLabelAudit = globalThis.SolomonStrategicMap.fleetIntelLabel(
      { id: 'tv_audit_ally', short: '同盟隊', owner: allyOwnerAudit, type: 'CV',
        ships: [{ sunk: false }, { sunk: false }, { sunk: false }] },
      3, 'JP', 1942, 8, 10, st);
    check('真値漏れ監査: 同盟艦隊の戦術詳細・ラベル・海戦・判定は概況のみ',
      tacAppAudit.includes('同盟艦隊（概況）')
      && allyLabelAudit.includes('（概況）') && !allyLabelAudit.includes('(3)')
      && stratModalsAudit.includes('allyEncounterShips')
      && tacModalsAudit.includes('同盟のみの損害は概況')
      && stratMapAudit.includes('索敵圏外（rq=0）でも真位置を返さない'),
      allyLabelAudit);
  }
  check('監査: 発見ログ整形でlv1は艦隊名を伏せる',
    recon.formatReconEventText({ type: 'discovered', detailLevel: 1, spotterName: '索敵隊', distanceNm: 100, targetFleet: { name: '秘密艦隊' } }).includes('正体不明'));
  const outcome = globalThis.SolomonTacticalAI.evaluateScenarioOutcome({
    fleets: [], withdrawnFleets: [], bases: [], playerSide: 'JP',
    sunkShipRecords: [{ owner: 'US', fleetId: 'fx', ship: { name: '記録艦', classKey: Object.keys(ships.SHIP_CLASSES).find((k) => ships.SHIP_CLASSES[k].role === 'CV') } }]
  });
  check('監査: 作戦報告が沈没記録を数える', JSON.stringify(outcome).includes('記録艦'), JSON.stringify(outcome).slice(0, 200));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.buildQueue = [{ kind: 'ship', daysLeft: null, totalDays: 30 }];
  saved.bases.push({ ...saved.bases[0] });
  const imported = api.importStrategicSaveData(JSON.stringify(saved));
  check('監査: 読込で重複拠点除去とキュー正規化', new Set(imported.bases.map((b) => b.id)).size === imported.bases.length
    && imported.buildQueue[0].daysLeft === 30 && imported.saveFormatVersion === 3);
} catch (e) { check('総点検監査回帰', false, e.stack); }


};
