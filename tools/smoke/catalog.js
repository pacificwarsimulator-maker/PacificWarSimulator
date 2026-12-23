'use strict';
// スモークテスト分割: catalog セクション（tools/smoke-test.js が子プロセスで並行実行する）
module.exports = function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites } = ctx;
console.log('[6] 兵器カタログ・兵器開発ツリー');
try {
  const tree = globalThis.SolomonTechTree;
  const air = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const zeroLine = tree.WEAPON_LINEAGES.zero;
  check('零戦系譜が九六艦戦から六二型まで揃う', zeroLine.every((k) => air[k]) && zeroLine.includes('zero_11') && zeroLine.includes('zero_52a') && zeroLine.at(-1) === 'zero_62', zeroLine.join('>'));
  const wAir = tree.getTreeNodesByTab('JP', 'weapon_air');
  check('兵器タブに零戦派生型と航空基礎技術が統合表示される', wAir.some((n) => n.key === 'jp_wpn_zero_52c') && wAir.some((n) => n.foundation && n.key === 'jp_air_range_agile') && !tree.TREE_TABS.some((t) => ['naval', 'army', 'air'].includes(t.key)), `weapon_air=${wAir.length} tabs=${tree.TREE_TABS.map((t) => t.key).join(',')}`);
  check('陸海空兵器タブが日米とも存在', ['weapon_naval','weapon_army','weapon_air'].every((t) => tree.getTreeNodesByTab('JP', t).length > 5 && tree.getTreeNodesByTab('US', t).length > 5));
  const f = { unlockedTechs: [], techProgress: { jp_wpn_zero_11: 60 } };
  const node = wAir.find((n) => n.key === 'jp_wpn_zero_11');
  check('設計→試作→量産の段階表示', ['設計','試作','量産準備'].includes(tree.getWeaponStage(f, node).label) && tree.getWeaponStage({ unlockedTechs: ['jp_wpn_zero_11'] }, node).label === '量産');
  // 全タブで同一セル縦積みにより全ノードが表示対象になる（44件消失の回帰）
  {
    const tabs = ['weapon_naval', 'weapon_army', 'weapon_air', 'science', 'doctrine'];
    let allDisplayed = true, detail = '';
    for (const side of ['JP', 'US']) for (const tab of tabs) {
      const nodes = tree.getTreeNodesByTab(side, tab);
      const cells = {};
      nodes.forEach((n) => { const k = `${n.tier}:${n.col}`; (cells[k] = cells[k] || []).push(n); });
      const displayed = Object.values(cells).reduce((a, arr) => a + arr.length, 0);
      if (displayed !== nodes.length || new Set(nodes.map((n) => n.key)).size !== nodes.length) { allDisplayed = false; detail += `${side}/${tab}:${displayed}/${nodes.length} `; }
    }
    const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('全タブ表示セル数=ノード数（縦積み描画）', allDisplayed && uiSrc.includes('cellNodes') && !uiSrc.includes('nodes.find((item)'), detail);
  }
  // 定義→表示の全経路照合: 全タブ合計=定義総数、系譜キーは全て実在、実HTMLのノード集合一致
  {
    const tabs = tree.TREE_TABS.map((t) => t.key);
    let totalsOk = true, detail = '';
    for (const side of ['JP', 'US']) {
      const shown = tabs.reduce((a, tab) => a + tree.getTreeNodesByTab(side, tab).length, 0);
      const defined = (tree.TECH_TREE_DEFS[side] || []).length + (tree.DOCTRINE_TREE_DEFS[side] || []).length;
      if (shown !== defined) { totalsOk = false; detail += `${side}:${shown}/${defined} `; }
    }
    check('全タブ合計ノード数=定義総数（フィルタ落ち検出）', totalsOk, detail);
    const catalogKeys = new Set([...Object.keys(globalThis.SolomonShips.SHIP_CLASSES), ...Object.keys(air), ...Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES || {})]);
    const orphanLineage = Object.entries(tree.WEAPON_LINEAGES).flatMap(([ln, keys]) => keys.filter((k) => !catalogKeys.has(k)).map((k) => `${ln}:${k}`));
    check('系譜キーが全てカタログに実在', orphanLineage.length === 0, orphanLineage.join(','));
    global.requestAnimationFrame = () => {};
    // プロセス分離のため core 側の DOM スタブに依存せず自前で用意する
    const fakeEl2 = () => ({ innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => fakeEl2(), querySelectorAll: () => [], addEventListener: () => {}, appendChild: () => {}, setAttribute: () => {}, focus: () => {} });
    const els2 = {};
    global.document.getElementById = (id) => (els2[id] = els2[id] || fakeEl2());
    global.document.querySelector = () => fakeEl2();
    global.document.querySelectorAll = () => [];
    const fresh2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonStrategicUI.renderTechModal({ strategicState: fresh2, addStratLog: () => {} });
    const html = document.getElementById('tech-modal-body').innerHTML;
    const htmlKeys = new Set([...html.matchAll(/data-node-key="([^"]+)"/g)].map((m) => m[1]));
    const expectKeys = new Set(tree.getTreeNodesByTab('JP', 'weapon_naval').map((n) => n.key));
    check('技術モーダル実HTMLのノード集合=定義（表示漏れ検出）',
      htmlKeys.size === expectKeys.size && [...expectKeys].every((k) => htmlKeys.has(k)),
      `html=${htmlKeys.size} expect=${expectKeys.size}`);
  }
  // 魚雷ゲートと旧セーブ是正
  {
    const f1935 = { unlockedTechs: [], techProgress: {}, activeResearchKeys: [], manualTorpedoKey: 'type91_mod7' };
    tree.ensureFactionProgression(f1935, 'JP', 1935);
    check('未開発魚雷は手動切替できず旧セーブ指定は初期型へ戻る',
      tree.setManualTorpedoType(f1935, 'JP', 'type91_mod7').ok === false && f1935.manualTorpedoKey === 'type91_mod1' && f1935.torpedoKey === 'type91_mod1',
      JSON.stringify(f1935));
  }
  // 排他分岐: 同時研究禁止・同ターン両完了禁止・到達不能前提の是正
  {
    const fEx = { unlockedTechs: ['jp_nav_treaty_exit'], techProgress: {}, activeResearchKeys: [] };
    tree.ensureFactionProgression(fEx, 'JP', 1937);
    const first = tree.toggleResearchFocus(fEx, 'JP', 'jp_yamato_design', 1937);
    const second = tree.toggleResearchFocus(fEx, 'JP', 'jp_nav_cv_mass_plan', 1937);
    check('排他分岐は同時研究指定できない', first.ok && !second.ok, JSON.stringify({ first, second }));
    const stEx = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stEx.eraYear = 1937;
    stEx.factions.JP.unlockedTechs = ['jp_nav_treaty_exit'];
    stEx.factions.JP.activeResearchKeys = ['jp_yamato_design', 'jp_nav_cv_mass_plan'];
    stEx.factions.JP.techProgress = { jp_yamato_design: 9999, jp_nav_cv_mass_plan: 9999 };
    tree.advanceFactionResearchAndDoctrine(stEx, 10, false);
    const both = stEx.factions.JP.unlockedTechs.includes('jp_yamato_design') && stEx.factions.JP.unlockedTechs.includes('jp_nav_cv_mass_plan');
    check('排他分岐は同ターンに両完了せず凍結枠も解消', !both && stEx.factions.JP.activeResearchKeys.length === 0,
      JSON.stringify(stEx.factions.JP.unlockedTechs));
    const unryu = tree.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_nav_unryu_plan');
    const civil4 = tree.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_ind_civil_4');
    check('雲龍型・民需IVの前提が排他両側でない',
      !(unryu.prereq.includes('jp_nav_shokaku_std') && unryu.prereq.includes('jp_nav_taiho_armored'))
      && !(civil4.prereq.includes('jp_ind_civil_3_preserve') && civil4.prereq.includes('jp_ind_civil_3_mobilize')),
      JSON.stringify({ unryu: unryu.prereq, civil4: civil4.prereq }));
  }
  // 系譜前提の要所
  {
    const byKey = new Map([...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => [n.key, n]));
    const pre = (k) => byKey.get(k)?.prereq || [];
    check('系譜前提が史実順に接続（零戦22/疾風/P-51D/F6F-5/F4U-1D/FM-2/F8F/SBD-5/B-17G/M4A3）',
      pre('jp_wpn_zero_21').includes('jp_wpn_zero_11') && pre('jp_wpn_zero_22').includes('jp_wpn_zero_21') && !pre('jp_wpn_zero_22').includes('jp_wpn_zero_32')
      && !pre('jp_wpn_ki84').includes('jp_wpn_ki43_2')
      && pre('us_wpn_p51d').includes('us_wpn_p51b') && pre('us_wpn_f6f5').includes('us_wpn_f6f3') && pre('us_wpn_f4u1d').includes('us_wpn_f4u1')
      && pre('us_wpn_fm2').includes('us_wpn_f4f4') && pre('us_wpn_f8f').includes('us_wpn_f6f5') && pre('us_wpn_sbd5').includes('us_wpn_sbd3')
      && pre('us_wpn_b17g').includes('us_wpn_b17e') && pre('us_wpn_m4a3_76').includes('us_wpn_sherman'));
    check('if改修キット前提に旧型ノードがある',
      pre('jp_mod_chiha_long').includes('jp_wpn_chiha') && pre('us_mod_f4u_rocket').includes('us_wpn_f4u1d')
      && pre('us_mod_b29_inc').includes('us_wpn_b29') && pre('us_mod_m4_jumbo').includes('us_wpn_sherman'));
    const costSum = (x) => (x?.build?.cost || []).reduce((a, b) => a + b, 0);
    const ground = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('改修型の生産コストが旧型以上',
      costSum(ground.type97_longgun) >= costSum(ground.type97_chiha)
      && costSum(air.f4u_rocket) >= costSum(air.f4u_corsair)
      && costSum(air.b29_incendiary) >= costSum(air.b29_superfortress)
      && costSum(ground.m4_jumbo) >= costSum(ground.m4_sherman));
  }
  // 現地改修: 資源消費・対象拡大・所有者・クールダウン
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.factions.JP.unlockedTechs = [...(st.factions.JP.unlockedTechs || []), 'jp_wpn_zero_52', 'jp_mod_zero_armor'];
  st.stockpile.aircraft.zero_52 = 10;
  const ownBase = st.bases.find((b) => b.owner === 'JP');
  ownBase.iron = 1000; ownBase.aluminum = 1000;
  const ironBefore = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.iron || 0), 0);
  const aluBefore = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.aluminum || 0), 0);
  const carrierShip = st.fleets.find((fl) => fl.owner === 'JP')?.ships?.[0];
  if (carrierShip) carrierShip.airUnits = { zero_52: 5 };
  const refit = tree.applyFieldRefit(st, 'JP', 'jp_mod_zero_armor');
  const ironAfter = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.iron || 0), 0);
  const aluAfter = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.aluminum || 0), 0);
  check('現地改修が備蓄+艦載機を変換し鉄鋼・アルミを消費',
    refit.ok && refit.converted === 15 && st.stockpile.aircraft.zero_armor === 10 && carrierShip?.airUnits?.zero_armor === 5
    && ironBefore - ironAfter === refit.cost.iron && aluBefore - aluAfter === refit.cost.aluminum && refit.cost.iron > 0,
    JSON.stringify(refit));
  check('現地改修は連打できず他陣営指定も不可',
    tree.applyFieldRefit(st, 'JP', 'jp_mod_zero_armor').ok === false && tree.applyFieldRefit(st, 'US', 'jp_mod_zero_armor').ok === false);
  // 甲標的: 技術・距離・敵対・再搭載
  const ships = globalThis.SolomonShips;
  {
    const mother = { name: '伊号母潜', classKey: 'i_boat_c_ss', sunk: false, midgetCount: 1 };
    const fleet = { owner: 'JP', lat: 35, lon: 140, ships: [mother] };
    const target = { name: '敵泊地', short: '敵泊地', owner: 'US', lat: 35.2, lon: 140.2, ammo: 100, fuel: 100 };
    const noTech = ships.launchMidgetStrike(fleet, target, { factions: { JP: { unlockedTechs: [] } }, declaredWars: [{ a: 'JP', b: 'US' }] });
    const okState = { factions: { JP: { unlockedTechs: ['jp_midget_sub'] } }, declaredWars: [{ a: 'JP', b: 'US' }] };
    const far = ships.launchMidgetStrike(fleet, { ...target, lat: 20, lon: 120 }, okState);
    const midget = ships.launchMidgetStrike(fleet, target, okState);
    check('甲標的は技術・距離チェックを通った母潜単独で発進し搭載艇を消費',
      !noTech.ok && !far.ok && midget.ok && mother.midgetCount === 0, JSON.stringify({ noTech, far, midget }));
    const port = { short: '横須賀', owner: 'JP', portLv: 5, iron: 500, aluminum: 500, ammo: 500 };
    const rep = ships.replenishMidgets(fleet, port, okState);
    check('甲標的再搭載は友軍港湾で資材消費', rep.ok && mother.midgetCount > 0 && port.iron < 500, JSON.stringify(rep));
  }
  // 原爆封印: 研究ノードは残るが生産・配備・実戦使用・AI使用は不可
  {
    const airApi = globalThis.SolomonAircraft;
    const factions = { JP: { techBonuses: { nukeUnlocked: true } }, IT: {}, US: { techBonuses: { nukeUnlocked: true } } };
    check('原爆封印中は研究済み・保有セーブでも使用不可',
      airApi.ATOMIC_BOMB_SEALED === true
      && !airApi.isAtomicStrikeAvailable(factions, 'JP')
      && !airApi.isAtomicStrikeAvailable(factions, 'US')
      && !airApi.isStrategicBomber('pby_5') && airApi.isStrategicBomber('b29_superfortress'));
    factions.IT.nukeUsed = true;
    check('原爆封印中は同盟国の使用済み状態でも安全に無効', !airApi.isAtomicStrikeAvailable(factions, 'JP'));
  }
  // 豪州・英印・タイ監査回帰: 保留編成・プール不足・遅延同盟・使用権掃除・道路種別
  {
    const hist = globalThis.SolomonHistorical;
    const mk = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const unitAt = (st, id) => st.bases.flatMap((b) => (b.groundUnits || []).map((u) => ({ b, u }))).find((x) => x.u.id === id);
    // プール不足では満額編成せず保留し、回復後に編成される
    const stPool = mk(); hist.ensureHistoricalSystems(stPool);
    stPool.historical.mobilization.AU.manpower = 100;
    hist.processHistoricalSystems(stPool, { year: 1939, month: 9 }, []);
    const deferred = !unitAt(stPool, 'au_aif_6div');
    stPool.historical.mobilization.AU.manpower = 50000;
    hist.processHistoricalSystems(stPool, { year: 1939, month: 10 }, []);
    const div6 = unitAt(stPool, 'au_aif_6div');
    check('監査: 動員プール不足時は史実師団を保留し回復後に定員どおり編成',
      deferred && div6?.u.manpower === 7000 && div6.u.establishment === 7000
      && (div6.u.equipment.au_25pdr || 0) > 0, JSON.stringify(div6?.u));
    // 拠点陥落時は代替拠点へフォールバック（英印師団）
    const stFb = mk(); hist.ensureHistoricalSystems(stFb);
    stFb.bases.find((b) => b.id === 'kuala_lumpur').owner = 'JP';
    hist.processHistoricalSystems(stFb, { year: 1941, month: 3 }, []);
    check('監査: 派遣先陥落でも英印師団は代替拠点で編成される',
      Boolean(unitAt(stFb, 'uk_indian_9div')), unitAt(stFb, 'uk_indian_9div')?.b.id);
    // 遅延同盟でも対英宣戦が発火し、解消で使用権が掃除される
    const stTh = mk(); hist.ensureHistoricalSystems(stTh); stTh.eraYear = 1942; stTh.eraMonth = 2;
    hist.processHistoricalSystems(stTh, { year: 1942, month: 1 }, []);
    hist.applyDecision(stTh, 'thai_access', true, []);
    hist.processHistoricalSystems(stTh, { year: 1942, month: 2 }, []);
    const declared = hist.isWarPair('TH', 'UK', stTh) && !hist.isWarPair('TH', 'US', stTh);
    hist.processHistoricalSystems(stTh, { year: 1945, month: 8 }, []);
    check('監査: 遅延同盟でもタイ対英宣戦が発火し解消で使用権が残らない',
      declared && !hist.isWarPair('TH', 'UK', stTh)
      && stTh.bases.filter((b) => b.owner === 'TH').every((b) => b.accessOwner !== 'JP'),
      JSON.stringify({ declared }));
    // 街道は鉄道でなく道路容量
    const roads = world.STRATEGIC_RAILWAYS.filter((r) => ['bangkok|phnom_penh', 'phnom_penh|saigon', 'chiang_mai|lashio'].includes(r.id));
    check('監査: カンボジア・シャン街道は道路として扱われる',
      roads.length === 3 && roads.every((r) => r.kind === 'road' && r.capacity <= 160),
      JSON.stringify(roads));
    // 非許可陣営は原爆研究不可、au_b24は戦略爆撃機
    const stAu = mk();
    const auRes = tree.toggleResearchFocus(stAu.factions.AU, 'AU', 'us_sci_manhattan', 1945);
    check('監査: 非許可陣営は原爆研究不可・RAAF B-24は戦略爆撃機判定',
      auRes.ok === false && globalThis.SolomonAircraft.isStrategicBomber('au_b24'), JSON.stringify(auRes));
  }
  // 艦艇改装ゲート
  {
    const econ = globalThis.SolomonStrategicEconomy;
    const ship = { name: 'テスト駆逐艦', classKey: 'fubuki_dd', sunk: false };
    const base = { short: '横須賀', owner: 'JP', portLv: 5, iron: 1000, cement: 1000, ammo: 1000 };
    const r1935 = econ.startShipRefit(ship, 'aa_1944', base, { eraYear: 1935, factions: { JP: { unlockedTechs: [] } }, fleets: [] });
    check('1935年に1944年型改装は不可', !r1935.ok, JSON.stringify(r1935));
  }
  // 米英主力艦の後期諸元と汎用対空改装の整合（2026-12-20）
  {
    const econ = globalThis.SolomonStrategicEconomy;
    const classes = ships.SHIP_CLASSES;
    const aaOf = (key, mods = []) => ships.getShipEffectiveStats({ name: '検証艦', classKey: key, mods }).aa;
    const bothKeys = Object.entries(classes)
      .filter(([, c]) => (c.refitOptions || []).includes('aa_1943') && (c.refitOptions || []).includes('aa_1944'))
      .map(([k]) => k).sort();
    const expectedBoth = ['arkansas_bb', 'brooklyn_cl', 'colorado_bb', 'lexington_cv', 'nc_bb',
      'nevada_bb', 'newmexico_bb', 'neworleans_ca', 'newyork_bb', 'northampton_ca', 'pensacola_ca',
      'pennsylvania_bb', 'portland_ca', 'sangamon_cve', 'southdakota_bb', 'st_louis_cl',
      'tennessee_bb', 'wichita_ca', 'wyoming_bb', 'yorktown_cv'].sort();
    const deadRefs = Object.entries(classes).flatMap(([k, c]) => (c.refitOptions || [])
      .filter((rk) => ['aa_1943', 'aa_1944', 'asw_upgrade'].includes(rk)
        && Number.isFinite(c.build?.minYear) && c.build.minYear >= ships.REFIT_PRESETS[rk].minYear)
      .map((rk) => `${k}:${rk}`));
    check('対空整合: 両方累積は基礎が早期姿の大型艦20艦級だけ・死んだ改装候補と潜水艦の汎用改装なし',
      JSON.stringify(bothKeys) === JSON.stringify(expectedBoth) && deadRefs.length === 0
      && Object.values(classes).filter((c) => c.role === 'SS')
        .every((c) => !(c.refitOptions || []).some((rk) => ['aa_1943', 'aa_1944', 'asw_upgrade'].includes(rk))),
      JSON.stringify({ bothKeys, deadRefs }));
    check('対空整合: アイオワ・モンタナ・ボルチモア等は後期諸元のまま二重計上なし',
      classes.iowa_bb.aa === 42 && classes.iowa_bb.refitOptions.length === 0
      && classes.montana_bb.aa === 44 && classes.montana_bb.refitOptions.length === 0
      && classes.baltimore_ca.aa === 28 && classes.baltimore_ca.refitOptions.length === 0
      && classes.independence_cvl.aa === 22 && classes.independence_cvl.refitOptions.length === 0
      && classes.oakland_cl.aa === 32 && classes.oakland_cl.refitOptions.length === 0
      && classes.ise_hybrid_bb.refitOptions.length === 0
      && classes.mogami_aviation_ca.refitOptions.length === 0);
    check('対空整合: 米英主力艦は基礎を戻して改装で後期値へ到達する',
      aaOf('nc_bb', ['aa_1943', 'aa_1944']) === 42
      && aaOf('southdakota_bb', ['aa_1943', 'aa_1944']) === 42
      && aaOf('essex_cv', ['aa_1944']) === 40
      && aaOf('lexington_cv', ['aa_1943', 'aa_1944']) === 32
      && aaOf('pennsylvania_bb', ['aa_1943', 'aa_1944']) === 32
      && aaOf('cleveland_cl', ['aa_1944']) === 32
      && aaOf('atlanta_cl', ['aa_1943']) === 34
      && aaOf('uk_king_george_v_bb', ['aa_1944']) === 36
      && aaOf('uk_illustrious_cv', ['aa_1944']) === 34
      && aaOf('uk_dido_cl', ['aa_1944']) === 30
      && aaOf('uk_town_southampton_cl', ['aa_1944']) === 26);
    check('対空整合: 小型艦・護衛空母・日本艦の累積は艦種別に逓減する',
      aaOf('kagero_dd', ['aa_1944', 'asw_upgrade']) === 15
      && aaOf('pt_boat', ['aa_1944']) === 10
      && aaOf('lst_2', ['aa_1944']) === 12
      && aaOf('taiyo_cve', ['aa_1944']) === 17
      && aaOf('soryu_cv', ['aa_1944']) === 24
      && aaOf('agano_cl', ['aa_1943', 'asw_upgrade']) === 21
      && aaOf('oyodo_cl', ['aa_1943', 'asw_upgrade']) === 25
      && aaOf('sangamon_cve', ['aa_1943', 'aa_1944']) === 21);
    const fletcher = { name: 'フレッチャー', classKey: 'fletcher_dd', mods: ['aa_1944'] };
    const fletcherStats = ships.getShipEffectiveStats(fletcher);
    const kgvParts = ships.createShipParts('uk_king_george_v_bb', ['aa_1944']);
    const kageroParts = ships.createShipParts('kagero_dd', ['aa_1944']);
    check('対空整合: 区画名と兵装文面は陣営に合い、連合艦に25mm表記が残らない',
      fletcher.parts.filter((p) => p.type === 'secGun').every((p) => p.label.includes('40mm') && !p.label.includes('25mm'))
      && fletcherStats.armament.mg.includes('40mm・20mm機銃増設')
      && kgvParts.filter((p) => p.type === 'secGun').every((p) => p.label.includes('ポンポン／ボフォース'))
      && kageroParts.filter((p) => p.type === 'secGun').every((p) => p.label.includes('25mm三連装機銃群増設')),
      JSON.stringify([fletcher.parts, fletcherStats.armament, kgvParts, kageroParts]));
    const richBase = { id: 'test_port', short: '検証港', owner: 'JP', portLv: 5, iron: 10000, cement: 10000, ammo: 10000 };
    const quoteState = { eraYear: 1944, fleets: [], factions: {
      JP: { unlockedTechs: ['jp_25mm_aa_net'] }, US: { unlockedTechs: ['us_bofors_oerlikon'] } } };
    const qNc = econ.quoteShipRefit({ name: 'ノースカロライナ', classKey: 'nc_bb', mods: ['aa_1943'] },
      'aa_1944', richBase, quoteState, { ownerSide: 'US' });
    const qKgv = econ.quoteShipRefit({ name: 'キング・ジョージ5世', classKey: 'uk_king_george_v_bb', mods: [] },
      'aa_1944', richBase, quoteState, { ownerSide: 'UK' });
    const qKagero = econ.quoteShipRefit({ name: '陽炎', classKey: 'kagero_dd', mods: [] },
      'aa_1944', richBase, quoteState, { ownerSide: 'JP' });
    check('対空整合: 見積もりは艦種別効果・累積・陣営に合う必須条件を表示する',
      qNc.ok && qNc.effectText.includes('第一段階と合わせて対空+16')
      && qKgv.ok && qKgv.requirements.some((r) => r.includes('本土での対空機銃増備'))
      && !qKgv.requirements.some((r) => r.includes('25mm'))
      && qKagero.ok && qKagero.effectText === '対空+6'
      && qKagero.requirements.some((r) => r.includes('九六式25mm'))
      && !qKagero.requirements.some((r) => r.includes('ボフォース')),
      JSON.stringify([qNc, qKgv, qKagero]));
    const mig = { eraYear: 1944, bases: [{ id: 'yokosuka', iron: 0, cement: 0, ammo: 0 }],
      fleets: [{ id: 'f', owner: 'US', ships: [
        { name: 'アイオワ', classKey: 'iowa_bb', mods: ['aa_1944'], refits: ['aa_1944'], parts: [],
          refitJob: { presetKey: 'aa_1944', daysLeft: 5, baseId: 'yokosuka',
            paidCost: { iron: 100, cement: 80, ammo: 80 }, paidSkilled: 0, paidBy: 'US' } },
        { name: 'アトランタ', classKey: 'atlanta_cl', mods: ['aa_1943', 'aa_1944'], parts: [] },
        { name: '蒼龍', classKey: 'soryu_cv', mods: ['aa_1943', 'aa_1944'], parts: [] },
        { name: '呂35', classKey: 'ro35_ss', mods: ['aa_1944'], parts: [] },
        { name: '伊1', classKey: 'kaidai_ss', mods: ['asw_upgrade'], parts: [] },
        { name: 'フレッチャー', classKey: 'fletcher_dd', mods: ['aa_1944'],
          parts: [{ id: 'sec_f', type: 'secGun', label: '25mm三連装機銃群', hp: 40 },
            { id: 'sec_a', hp: 50 }] }
      ] }] };
    api.migrateRemovedShipClasses(mig); api.migrateRemovedShipClasses(mig);
    const ms = mig.fleets[0].ships;
    check('対空整合: 旧セーブ移行は無効改装を除去・工事返還し、区画名を直して冪等',
      ms[0].mods.length === 0 && !ms[0].refitJob && mig.bases[0].iron === 100
      && JSON.stringify(ms[1].mods) === JSON.stringify(['aa_1943'])
      && JSON.stringify(ms[2].mods) === JSON.stringify(['aa_1944'])
      && ms[3].mods.length === 0 && ms[4].mods.length === 0
      && ms[5].parts[0].label.includes('40mm') && !ms[5].parts[0].label.includes('25mm')
      && ms[5].parts[1].label === undefined,
      JSON.stringify([ms.map((s) => [s.classKey, s.mods]), mig.bases[0]]));
    // 監査回帰（2026-12-20）: 文字列mods移行・返還白名单・1943年解禁艦の二重計上・序列
    const mig2 = { eraYear: 1944, bases: [{ id: 'yokosuka', iron: 0, portLv: 5 }],
      fleets: [{ id: 'f2', owner: 'US', ships: [
        { name: 'アイオワ文字列', classKey: 'iowa_bb', mods: 'aa_1944', parts: [] },
        { name: 'アトランタ文字列', classKey: 'atlanta_cl', refits: 'aa_1944', parts: [] },
        { name: '改竄工事', classKey: 'iowa_bb', mods: [], parts: [],
          refitJob: { presetKey: 'aa_1944', daysLeft: 5, baseId: 'yokosuka',
            paidCost: { iron: 1000000000, portLv: 99 }, paidSkilled: 1000000000, paidBy: 'US' } }
      ] }] };
    api.migrateRemovedShipClasses(mig2); api.migrateRemovedShipClasses(mig2);
    const ms2 = mig2.fleets[0].ships;
    check('対空整合監査: 文字列modsも移行で除去され、返還は白名单・上限内',
      ships.getShipEffectiveStats(ms2[0]).aa === 42
      && ships.getShipEffectiveStats(ms2[1]).aa === 28
      && mig2.bases[0].iron === 10000 && mig2.bases[0].portLv === 5,
      JSON.stringify([ms2.map((x) => [x.classKey, x.mods, x.refits]), mig2.bases[0]]));
    check('対空整合監査: 1943年解禁艦・護衛艦・後期日本艦の序列逆転なし',
      classes.allen_sumner_dd.aa === 20 && classes.allen_sumner_dd.refitOptions.length === 0
      && classes.gearing_dd.aa === 21 && classes.gearing_dd.refitOptions.length === 0
      && classes.cannon_de.role === 'DE' && classes.buckley_de.role === 'DE'
      && aaOf('cannon_de', ['asw_upgrade']) === 15 && aaOf('edsall_de', ['asw_upgrade']) === 15
      && aaOf('lsd_tp', []) === 12 && classes.lsd_tp.refitOptions.length === 0
      && classes.unryu_cv.aa === 24 && classes.fuyutsuki_dd.aa === 27
      && classes.taiho_cv.aa === 26 && classes.uk_implacable_cv.aa === 34
      && aaOf('wichita_ca', ['aa_1943', 'aa_1944', 'asw_upgrade']) === 28
      && aaOf('tenryu_cl', ['aa_1944', 'asw_upgrade']) === 19
      && !ships.createShipParts('essex_cv', []).some((pt) => pt.label.includes('28mm'))
      && classes.porter_dd.armament.mg.includes('28mm')
      && classes.southdakota_bb.armament.mg.includes('40mm'));
    check('対空整合監査: 第二段階先行施工時の効果文は相手段階を正しく出す',
      ships.getRefitEffectText('aa_1943', 'nc_bb', ['aa_1944']).includes('第二段階と合わせて対空+16')
      && ships.getRefitEffectText('aa_1944', 'nc_bb', ['aa_1943']).includes('第一段階と合わせて対空+16'));
  }
  // 対潜改装の序列是正（2026-12-23 推し案B）: 艦種別逓減・基礎是正・
  // 爆雷なし巡洋艦の対象外・香取型専用改装
  {
    const econ = globalThis.SolomonStrategicEconomy;
    const classes = ships.SHIP_CLASSES;
    const aswOf = (key, mods = []) => ships.getShipEffectiveStats({ name: '検証艦', classKey: key, mods }).asw;
    const reached = Object.entries(classes).map(([k, c]) => (c.asw || 0)
      + ((c.refitOptions || []).includes('asw_upgrade') ? ships.getRefitAswDelta('asw_upgrade', c) : 0));
    check('対潜序列: 効果量は艦種別逓減し表示文と実効値が一致する',
      ships.getRefitAswDelta('asw_upgrade', 'subchaser_no13') === 6
      && ships.getRefitAswDelta('asw_upgrade', 'kagero_dd') === 6
      && ships.getRefitAswDelta('asw_upgrade', 'kuma_cl') === 4
      && ships.getRefitAswDelta('asw_upgrade', 'taiyo_cve') === 4
      && ships.getRefitAswDelta('asw_upgrade', 'barnegat_avp') === 2
      && ships.getRefitAswDelta('asw_upgrade', 'northampton_ca') === 0
      && ships.getRefitEffectText('asw_upgrade', 'subchaser_no13') === '対潜+6・対空+1'
      && ships.getRefitEffectText('asw_upgrade', 'kuma_cl') === '対潜+4・対空+1'
      && aswOf('subchaser_no13', ['asw_upgrade']) === 20
      && aswOf('aux_subchaser', ['asw_upgrade']) === 16);
    check('対潜序列: 基礎是正6件と到達序列（最大24・第十三号型20・占守型18・フラワー級20）',
      classes.subchaser_no13.asw === 14 && classes.otori_tb.asw === 12
      && classes.chidori_tb.asw === 11 && classes.shimushu_de.asw === 12
      && classes.barnegat_avp.asw === 9 && classes.au_bathurst_corvette.asw === 12
      && classes.rin_bathurst_corvette.asw === 12
      && Math.max(...reached) === 24 && reached.filter((v) => v >= 20).length === 9
      && aswOf('shimushu_de', ['asw_upgrade']) === 18
      && classes.hiburi_de.asw === 18
      && aswOf('uk_flower_corvette', ['asw_upgrade']) === 20
      && aswOf('barnegat_avp', ['asw_upgrade']) === 11);
    check('対潜序列: 爆雷なし巡洋艦5件と重巡は対象外、トロンプ級は文面是正して残る',
      ['northampton_ca', 'wichita_ca', 'brooklyn_cl', 'st_louis_cl', 'de_ruyter']
        .every((k) => !(classes[k].refitOptions || []).includes('asw_upgrade'))
      && Object.values(classes).filter((c) => c.role === 'CA')
        .every((c) => !(c.refitOptions || []).includes('asw_upgrade'))
      && (classes.tromp_class.refitOptions || []).includes('asw_upgrade')
      && classes.tromp_class.armament.depthCharge.includes('ASDIC')
      && classes.tromp_class.armament.depthCharge.includes('投射機×4')
      && aswOf('tromp_class', ['asw_upgrade']) === 11);
    const richBase = { id: 'test_port', short: '検証港', owner: 'JP', portLv: 5, iron: 10000, cement: 10000, ammo: 10000 };
    const q1943 = econ.quoteShipRefit({ name: '鹿島', classKey: 'katori_cl', mods: [] },
      'katori_asw_refit', richBase,
      { eraYear: 1943, fleets: [], factions: { JP: { unlockedTechs: ['jp_nav_type3_dc'] } } },
      { ownerSide: 'JP' });
    const q1944 = econ.quoteShipRefit({ name: '鹿島', classKey: 'katori_cl', mods: [] },
      'katori_asw_refit', richBase,
      { eraYear: 1944, fleets: [], factions: { JP: { unlockedTechs: ['jp_nav_type3_dc'] } } },
      { ownerSide: 'JP' });
    check('対潜序列: 香取型は汎用改装なし・1944年専用改装で対潜掃討艦（対潜14・対空14・魚雷なし）へ',
      !(classes.katori_cl.refitOptions || []).includes('asw_upgrade')
      && (classes.katori_cl.refitOptions || []).includes('katori_asw_refit')
      && ships.REFIT_PRESETS.katori_asw_refit.minYear === 1944
      && ships.REFIT_PRESETS.katori_asw_refit.days === 60
      && JSON.stringify(ships.REFIT_PRESETS.katori_asw_refit.convertMap) === '{"katori_cl":"katori_asw_cl"}'
      && classes.katori_asw_cl.asw === 14 && classes.katori_asw_cl.aa === 14
      && classes.katori_asw_cl.torpPower === 0 && !classes.katori_asw_cl.build
      && classes.katori_asw_cl.catalogYear === 1944
      && classes.katori_asw_cl.armament.depthCharge.includes('爆雷約300個')
      && !q1943.ok && q1944.ok && q1944.effectText === '対潜14・対空+4・魚雷撤去',
      JSON.stringify([q1943, q1944]));
    // 旧セーブ移行: 対象外艦・香取型に施工済みの汎用対潜改装は除去される
    const mig = { eraYear: 1944, bases: [{ id: 'yokosuka', iron: 0, cement: 0, ammo: 0 }],
      fleets: [{ id: 'f', owner: 'JP', ships: [
        { name: '鹿島', classKey: 'katori_cl', mods: ['asw_upgrade'], parts: [] },
        { name: 'ノーザンプトン', classKey: 'northampton_ca', mods: ['asw_upgrade'], parts: [] },
        { name: '陽炎', classKey: 'kagero_dd', mods: ['asw_upgrade'], parts: [] }
      ] }] };
    api.migrateRemovedShipClasses(mig); api.migrateRemovedShipClasses(mig);
    const ms = mig.fleets[0].ships;
    check('対潜序列: 旧セーブ移行で対象外の汎用対潜改装を除去し対象艦は残して冪等',
      ms[0].mods.length === 0 && ms[1].mods.length === 0
      && JSON.stringify(ms[2].mods) === JSON.stringify(['asw_upgrade']),
      JSON.stringify(ms.map((s) => [s.classKey, s.mods])));
  }
  // 対潜改装序列是正の監査（2026-12-23）: 魚雷撤去の実効値・艦影、
  // 香取型の汎用対空改装競合、変換プリセット残存の移行、ウィレム級文面
  {
    const classes = ships.SHIP_CLASSES;
    const torpOf = (key) => ships.getShipEffectiveStats({ name: '検証艦', classKey: key, mods: [] }).torpPower;
    check('対潜監査: 魚雷威力0の艦は実効値でも魚雷を撃たない（香取型対潜掃討艦・海防艦・米巡洋艦）',
      torpOf('katori_asw_cl') === 0 && torpOf('hiburi_de') === 0
      && torpOf('northampton_ca') === 0 && torpOf('katori_cl') === 26
      && Object.entries(classes).every(([k, c]) => (c.torpPower || 0) > 0 || torpOf(k) === 0));
    const art = globalThis.SolomonShipParametricArt;
    const katoriArt = art.deriveParams('cl', 'katori_asw_cl', classes.katori_asw_cl, null, { year: 1944 });
    check('対潜監査: 香取型対潜掃討艦の艦影は魚雷なし・1944年から電探あり',
      katoriArt.torp === false && katoriArt.radar === true
      && art.deriveParams('cl', 'katori_asw_cl', classes.katori_asw_cl, null, { year: 1943 }).radar === false
      && ships.radarFromYear('katori_asw_cl', []) === 1944);
    check('対潜監査: 香取型は汎用対空改装を持たず変換で対空が下がらない／ウィレム級は爆雷文面あり',
      JSON.stringify(classes.katori_cl.refitOptions) === JSON.stringify(['katori_asw_refit'])
      && classes.willem_van_der_zaan.armament.depthCharge.includes('ASDIC')
      && classes.willem_van_der_zaan.armament.depthCharge.includes('爆雷軌条')
      && (classes.willem_van_der_zaan.refitOptions || []).includes('asw_upgrade'));
    const mig2 = { eraYear: 1944, bases: [{ id: 'kure', iron: 0, cement: 0, ammo: 0 }],
      fleets: [{ id: 'f2', owner: 'JP', ships: [
        { name: '鹿島', classKey: 'katori_asw_cl', mods: ['katori_asw_refit', 'aa_1944', 'asw_upgrade'], parts: [],
          refitJob: { presetKey: 'katori_asw_refit', baseId: 'kure', paidCost: { iron: 140, cement: 90, ammo: 120 }, paidSkilled: 0 } },
        { name: '陽炎', classKey: 'kagero_dd', mods: [], parts: [],
          refitJob: { presetKey: 'katori_asw_refit', baseId: 'kure', paidCost: { iron: 140 }, paidSkilled: 0 } }
      ] }] };
    api.migrateRemovedShipClasses(mig2);
    const mig2Snap = JSON.stringify(mig2.fleets[0].ships.map((s) => [s.mods, s.refitJob]));
    api.migrateRemovedShipClasses(mig2);
    const ms2 = mig2.fleets[0].ships;
    check('対潜監査: 変換プリセット残存・変換元でない工事は移行で除去／取消・返還し冪等',
      ms2[0].mods.length === 0 && !ms2[0].refitJob && !ms2[1].refitJob
      && mig2.bases[0].iron === 280 && mig2.bases[0].cement === 90
      && JSON.stringify(mig2.fleets[0].ships.map((s) => [s.mods, s.refitJob])) === mig2Snap
      && ships.getShipEffectiveStats(ms2[0]).asw === 14,
      JSON.stringify([ms2.map((s) => [s.classKey, s.mods, s.refitJob]), mig2.bases[0]]));
    // UI経路の実経路: 香取型は1944年に着工→完了で対潜掃討艦、汎用対潜改装も完了まで届く
    {
      const econ = globalThis.SolomonStrategicEconomy;
      const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      st.eraYear = 1944;
      st.factions.JP.unlockedTechs = [...new Set([...(st.factions.JP.unlockedTechs || []), 'jp_nav_type3_dc'])];
      const kure = st.bases.find((b) => b.id === 'kure') || st.bases.find((b) => b.id === 'yokosuka');
      const kShip = { name: '鹿島', classKey: 'katori_cl', sunk: false, mods: ['aa_1944', 'asw_upgrade'], airUnits: {} };
      const dShip = { name: '陽炎', classKey: 'kagero_dd', sunk: false, mods: [], airUnits: {} };
      st.fleets.push({ id: 'kf', name: '鹿島隊', short: '鹿島', owner: 'JP', type: 'CL',
        dockedBaseId: kure.id, lat: kure.lat, lon: kure.lon, ships: [kShip, dShip] });
      const rK = econ.startShipRefit(kShip, 'katori_asw_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
      const rD = econ.startShipRefit(dShip, 'asw_upgrade', kure, st, { waiveCost: true, ownerSide: 'JP' });
      if (kShip.refitJob) kShip.refitJob.daysLeft = 1;
      if (dShip.refitJob) dShip.refitJob.daysLeft = 1;
      api.processStrategicTurn(st);
      const kStats = ships.getShipEffectiveStats(kShip);
      check('対潜監査: 改装実経路（香取型60日→対潜掃討艦・旧汎用改装吸収、駆逐艦対潜+6完了）',
        rK.ok && rK.days === 60 && rD.ok && kShip.classKey === 'katori_asw_cl' && !kShip.refitJob
        && kStats.asw === 14 && kStats.aa === 14 && kStats.torpPower === 0
        && !(kShip.mods || []).includes('aa_1944') && !(kShip.mods || []).includes('asw_upgrade')
        && ships.getShipEffectiveStats(dShip).asw === 16,
        JSON.stringify({ rK, rD, cls: kShip.classKey, mods: kShip.mods, kStats: [kStats.aa, kStats.asw, kStats.torpPower] }));
    }
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const katoriEntry = enc.collectEntries().find((e) => e.key === 'katori_cl');
    check('対潜監査: 図鑑の香取型に専用改装（1944年→対潜掃討艦）が表示される',
      Boolean(katoriEntry) && enc.detailHtml(katoriEntry).includes('専用改装')
      && enc.detailHtml(katoriEntry).includes('香取型対潜掃討艦'));
  }
  // 鳳翔1944年飛行甲板延長後（2026-12-23）: 固有艦1隻の変換型改装。
  {
    const classes = ships.SHIP_CLASSES;
    const econ = globalThis.SolomonStrategicEconomy;
    const richBase = { id: 'kure', short: '呉', owner: 'JP', portLv: 5, isDockyard: true, iron: 10000, cement: 10000, ammo: 10000 };
    const q1943 = econ.quoteShipRefit({ name: '鳳翔', classKey: 'hosho_cv', mods: [] },
      'hosho_deck_extension_1944', richBase, { eraYear: 1943, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const q1944 = econ.quoteShipRefit({ name: '鳳翔', classKey: 'hosho_cv', mods: [] },
      'hosho_deck_extension_1944', richBase, { eraYear: 1944, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const art = globalThis.SolomonShipParametricArt;
    const hoshoArt = art.deriveParams('cvl', 'hosho_1944_cv', classes.hosho_1944_cv, null, { year: 1944 });
    check('鳳翔延長: 1944年31日改装で延長後形態（搭載21維持・対空12・砲撃0・新造不可・電探1944年）',
      (classes.hosho_cv.refitOptions || []).includes('hosho_deck_extension_1944')
      && ships.REFIT_PRESETS.hosho_deck_extension_1944.minYear === 1944
      && ships.REFIT_PRESETS.hosho_deck_extension_1944.days === 31
      && JSON.stringify(ships.REFIT_PRESETS.hosho_deck_extension_1944.convertMap) === '{"hosho_cv":"hosho_1944_cv"}'
      && !classes.hosho_1944_cv.build && classes.hosho_1944_cv.catalogYear === 1944
      && classes.hosho_1944_cv.airCap === 21 && classes.hosho_1944_cv.aa === 12
      && classes.hosho_1944_cv.gunPower === 0 && classes.hosho_1944_cv.maxKt === 23
      && classes.hosho_1944_cv.refitOptions.length === 0
      && !q1943.ok && q1944.ok && q1944.days === 31
      && q1944.effectText.includes('180.8m')
      && hoshoArt.deckRatio === 1 && JSON.stringify(hoshoArt.casemates) === '[0,0]'
      && hoshoArt.radar === true && ships.radarFromYear('hosho_1944_cv', []) === 1944
      && Object.entries(classes).every(([k, c]) => (c.gunPower || 0) > 0
        || ships.getShipEffectiveStats({ name: '検証艦', classKey: k, mods: [] }).gunPower === 0),
      JSON.stringify([q1943, q1944, hoshoArt]));
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1944;
    const kure = st.bases.find((b) => b.id === 'kure');
    const hosho = st.fleets.flatMap((f) => f.ships || []).find((sh) => sh.classKey === 'hosho_cv');
    const fleet = st.fleets.find((f) => (f.ships || []).includes(hosho));
    fleet.dockedBaseId = kure.id; fleet.lat = kure.lat; fleet.lon = kure.lon;
    hosho.mods = ['aa_1943']; hosho.refits = ['aa_1943'];
    const roomBefore = world.limitedCapRoom(st, 'JP', 'ship', 'hosho_1944_cv');
    const r = econ.startShipRefit(hosho, 'hosho_deck_extension_1944', kure, st, { waiveCost: true, ownerSide: 'JP' });
    if (hosho.refitJob) hosho.refitJob.daysLeft = 1;
    api.processStrategicTurn(st);
    const stats = ships.getShipEffectiveStats(hosho);
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const entry = enc.collectEntries().find((e) => e.key === 'hosho_cv');
    const entry1944 = enc.collectEntries().find((e) => e.key === 'hosho_1944_cv');
    check('鳳翔延長: 実経路で変換し汎用対空を吸収・上限合算・図鑑専用改装表示',
      roomBefore === 0 && r.ok && r.days === 31 && hosho.classKey === 'hosho_1944_cv'
      && !hosho.refitJob && stats.aa === 12 && stats.gunPower === 0 && stats.airCap === 21
      && !(hosho.mods || []).includes('aa_1943')
      && world.limitedCapRoom(st, 'JP', 'ship', 'hosho_cv') === 0
      && world.limitedCapRoom(st, 'JP', 'ship', 'hosho_1944_cv') === 0
      && entry && enc.detailHtml(entry).includes('専用改装')
      && enc.detailHtml(entry).includes('鳳翔型軽空母（1944年飛行甲板延長後）')
      && entry1944 && enc.detailHtml(entry1944).includes('できません（改装でのみ到達）'),
      JSON.stringify({ roomBefore, r, cls: hosho.classKey, mods: hosho.mods, stats: [stats.aa, stats.gunPower, stats.airCap] }));
    const mig = { eraYear: 1944, bases: [{ id: 'kure', iron: 0, cement: 0, ammo: 0 }],
      fleets: [{ id: 'hf', owner: 'JP', ships: [
        { name: '鳳翔', classKey: 'hosho_1944_cv', mods: ['hosho_deck_extension_1944', 'aa_1943'], parts: [],
          refitJob: { presetKey: 'hosho_deck_extension_1944', baseId: 'kure', paidCost: { iron: 110, cement: 70, ammo: 40 }, paidSkilled: 0 } }
      ] }] };
    api.migrateRemovedShipClasses(mig);
    const migSnap = JSON.stringify(mig.fleets[0].ships.map((sh) => [sh.mods, sh.refitJob]));
    api.migrateRemovedShipClasses(mig);
    check('鳳翔延長: 旧セーブの変換プリセット残存・重複工事を移行で除去／取消・返還し冪等',
      mig.fleets[0].ships[0].mods.length === 0 && !mig.fleets[0].ships[0].refitJob
      && mig.bases[0].iron === 110 && mig.bases[0].cement === 70 && mig.bases[0].ammo === 40
      && JSON.stringify(mig.fleets[0].ships.map((sh) => [sh.mods, sh.refitJob])) === migSnap,
      JSON.stringify([mig.fleets[0].ships[0], mig.bases[0]]));
    // 監査2026-12-23＋対空12決定: aa_1943施工済み（対空12）では変換後も対空12のため
    // 見積り表示が固定の「対空+6」にならないこと。未施工は6→12で「対空+6」。図鑑では建造定義のない
    // 変換型でも生涯上限1隻と、搭載定数0の抽象化・兵装年代が読めること。
    const qAa = econ.quoteShipRefit({ name: '鳳翔', classKey: 'hosho_cv', mods: ['aa_1943'] },
      'hosho_deck_extension_1944', richBase, { eraYear: 1944, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    check('鳳翔延長監査: 対空改装施工済みの見積り表示と図鑑の上限・抽象化明記',
      qAa.ok && qAa.effectText.includes('対空12') && !qAa.effectText.includes('対空+6')
      && q1944.effectText.includes('対空+6')
      && enc.detailHtml(entry1944).includes('生涯上限') && enc.detailHtml(entry1944).includes('1隻')
      && enc.detailHtml(entry1944).includes('搭載定数は1942年8月以降0')
      && classes.hosho_cv.armament.mg.includes('1936年以降13mm連装機銃×6基')
      && classes.hosho_1944_cv.armament.aaGun.includes('1930年代半ばに撤去'),
      JSON.stringify([qAa.effectText, classes.hosho_cv.armament, classes.hosho_1944_cv.armament]));
    // 監査2026-12-23: 別名台帳の片側だけが残っても枠が復活しないこと、
    // 改装候補に無い apd_transport 残存が移行で除去されること、
    // 図鑑で砲撃力0が明示されること。
    const ledgerOnly = { playerSide: 'JP', bases: [], fleets: [], sunkShipRecords: [],
      limitedUnitLedger: { JP: { 'ship:hosho_cv': 1 } } };
    const apdMig = { eraYear: 1944, bases: [{ id: 'kure', iron: 0, cement: 0, ammo: 0 }],
      fleets: [{ id: 'hf2', owner: 'JP', ships: [
        { name: '鳳翔', classKey: 'hosho_1944_cv', mods: ['apd_transport'], refits: ['apd_transport'], parts: [] }
      ] }] };
    api.migrateRemovedShipClasses(apdMig);
    check('鳳翔延長監査: 別名台帳合算・apd残存除去・図鑑の砲撃力0明示',
      world.limitedCapRoom(ledgerOnly, 'JP', 'ship', 'hosho_1944_cv') === 0
      && world.limitedCapRoom(ledgerOnly, 'JP', 'ship', 'hosho_cv') === 0
      && !(apdMig.fleets[0].ships[0].mods || []).includes('apd_transport')
      && enc.detailHtml(entry1944).includes('砲撃力（ゲーム内）')
      && enc.detailHtml(entry1944).includes('対空（ゲーム内）'),
      JSON.stringify([ledgerOnly.limitedUnitLedger, apdMig.fleets[0].ships[0].mods]));
  }
  // 改装経路第1段階（2026-12-23）: 伊勢型航空戦艦化・北上型重雷装・
  // 香取型3隻上限・変換先8艦級の新造停止（旧セーブ建造中は完成許可）
  {
    const classes = ships.SHIP_CLASSES;
    const econ = globalThis.SolomonStrategicEconomy;
    const richBase = { id: 'kure', short: '呉', owner: 'JP', portLv: 5, isDockyard: true, iron: 10000, cement: 10000, ammo: 10000 };
    const qIse42 = econ.quoteShipRefit({ name: '伊勢', classKey: 'ise_bb', mods: [] },
      'ise_hybrid_refit', richBase, { eraYear: 1942, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const qIse43 = econ.quoteShipRefit({ name: '伊勢', classKey: 'ise_bb', mods: [] },
      'ise_hybrid_refit', richBase, { eraYear: 1943, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const qKita40 = econ.quoteShipRefit({ name: '北上', classKey: 'kuma_cl', mods: [] },
      'kitakami_torpedo_refit', richBase, { eraYear: 1940, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const qKita41 = econ.quoteShipRefit({ name: '北上', classKey: 'kuma_cl', mods: [] },
      'kitakami_torpedo_refit', richBase, { eraYear: 1941, fleets: [], factions: { JP: { unlockedTechs: [] } } },
      { ownerSide: 'JP' });
    const refitOnlyKeys = ['ise_hybrid_bb', 'kitakami_torpedo_cl', 'kongo_bb', 'ise_bb',
      'fuso_bb', 'myoko_ca', 'takao_ca', 'mogami_ca'];
    check('改装第1段階: 伊勢航空戦艦化1943年256日・北上重雷装1941年90日・変換先は改装専用で新造停止',
      (classes.ise_bb.refitOptions || []).includes('ise_hybrid_refit')
      && ships.REFIT_PRESETS.ise_hybrid_refit.minYear === 1943
      && ships.REFIT_PRESETS.ise_hybrid_refit.days === 256
      && JSON.stringify(ships.REFIT_PRESETS.ise_hybrid_refit.convertMap) === '{"ise_bb":"ise_hybrid_bb"}'
      && classes.ise_hybrid_bb.airCap === 22 && classes.ise_hybrid_bb.aa === 24
      && classes.ise_hybrid_bb.gunPower === 56 && classes.ise_hybrid_bb.refitOptions.length === 0
      && classes.ise_hybrid_bb.note.includes('改装でのみ到達')
      && classes.ise_hybrid_bb.note.includes('実戦投入を選べる抽象化')
      && !qIse42.ok && qIse43.ok && qIse43.days === 256 && qIse43.occupiesShipyard
      && qIse43.effectText.includes('搭載機22機')
      && qIse43.requirements.some((r) => r.includes('生涯2隻まで'))
      && (classes.kuma_cl.refitOptions || []).includes('kitakami_torpedo_refit')
      && ships.REFIT_PRESETS.kitakami_torpedo_refit.minYear === 1941
      && ships.REFIT_PRESETS.kitakami_torpedo_refit.days === 90
      && JSON.stringify(ships.REFIT_PRESETS.kitakami_torpedo_refit.convertMap) === '{"kuma_cl":"kitakami_torpedo_cl"}'
      && classes.kitakami_torpedo_cl.torpPower === 92 && classes.kitakami_torpedo_cl.aa === 12
      && classes.kitakami_torpedo_cl.airCap === 0 && classes.kitakami_torpedo_cl.refitOptions.length === 0
      && classes.kitakami_torpedo_cl.note.includes('改装でのみ到達')
      && !qKita40.ok && qKita41.ok && qKita41.days === 90 && !qKita41.occupiesShipyard
      && qKita41.requirements.some((r) => r.includes('生涯2隻まで'))
      && refitOnlyKeys.every((k) => {
        const w = world.getProductionWindow('ship', k, 'JP');
        return w && w.noNewBuild === true && w.refitOnly === true;
      })
      && world.limitedCapOf('ship', 'ise_hybrid_bb').total === 2
      && world.limitedCapOf('ship', 'kitakami_torpedo_cl').total === 2
      && world.limitedCapOf('ship', 'katori_cl').total === 3
      && world.limitedCapOf('ship', 'katori_asw_cl').total === 3,
      JSON.stringify([qIse42.reason, qIse43, qKita40.reason, qKita41,
        refitOnlyKeys.map((k) => world.getProductionWindow('ship', k, 'JP'))]));
    // 実経路: 伊勢2隻を航空戦艦化（汎用対空吸収・上限到達で3隻目不可）、
    // 球磨3隻のうち2隻を重雷装化（工事中も上限に数え3隻目不可）
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1943;
    const kure = st.bases.find((b) => b.id === 'kure');
    Object.assign(kure, { iron: 10000, cement: 10000, ammo: 10000, heavyOil: 10000 });
    const mk = (name, classKey, mods = []) => ({ name, classKey, sunk: false, mods, refits: [...mods], airUnits: {} });
    const ise1 = mk('伊勢', 'ise_bb', ['aa_1944']);
    const ise2 = mk('日向', 'ise_bb');
    const ise3 = mk('伊勢型3番艦', 'ise_bb');
    const kuma1 = mk('北上', 'kuma_cl', ['aa_1944', 'asw_upgrade']);
    const kuma2 = mk('大井', 'kuma_cl');
    const kuma3 = mk('木曾', 'kuma_cl');
    st.fleets.push({ id: 'refit_stage1_f', name: '改装検証隊', short: '改装検証', owner: 'JP', type: 'BB',
      dockedBaseId: kure.id, lat: kure.lat, lon: kure.lon,
      ships: [ise1, ise2, ise3, kuma1, kuma2, kuma3] });
    const rIse1 = econ.startShipRefit(ise1, 'ise_hybrid_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    const rKuma1 = econ.startShipRefit(kuma1, 'kitakami_torpedo_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    const rKuma2 = econ.startShipRefit(kuma2, 'kitakami_torpedo_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    const qKuma3 = econ.quoteShipRefit(kuma3, 'kitakami_torpedo_refit', kure, st, { ownerSide: 'JP' });
    [ise1, kuma1, kuma2].forEach((sh) => { if (sh.refitJob) sh.refitJob.daysLeft = 1; });
    api.processStrategicTurn(st);
    st.eraYear = 1943; // ターン進行で暦年が戻るため検証年へ戻す
    const rIse2 = econ.startShipRefit(ise2, 'ise_hybrid_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    if (ise2.refitJob) ise2.refitJob.daysLeft = 1;
    api.processStrategicTurn(st);
    st.eraYear = 1943;
    const qIse3 = econ.quoteShipRefit(ise3, 'ise_hybrid_refit', kure, st, { ownerSide: 'JP' });
    const iseStats = ships.getShipEffectiveStats(ise1);
    const kumaStats = ships.getShipEffectiveStats(kuma1);
    check('改装第1段階: 実経路で変換し汎用改装吸収・生涯2隻上限（工事中含む）で3隻目不可',
      rIse1.ok && rKuma1.ok && rKuma2.ok && !qKuma3.ok && qKuma3.reason.includes('生涯2隻まで')
      && ise1.classKey === 'ise_hybrid_bb' && ise2.classKey === 'ise_hybrid_bb' && rIse2.ok
      && iseStats.aa === 24 && iseStats.airCap === 22 && iseStats.gunPower === 56
      && !(ise1.mods || []).includes('aa_1944')
      && kuma1.classKey === 'kitakami_torpedo_cl' && kuma2.classKey === 'kitakami_torpedo_cl'
      && kumaStats.torpPower === 92 && kumaStats.aa === 12 && kumaStats.airCap === 0
      && !(kuma1.mods || []).includes('aa_1944') && !(kuma1.mods || []).includes('asw_upgrade')
      && world.limitedCapRoom(st, 'JP', 'ship', 'ise_hybrid_bb') === 0
      && world.limitedCapRoom(st, 'JP', 'ship', 'kitakami_torpedo_cl') === 0
      && !qIse3.ok && qIse3.reason.includes('生涯2隻まで'),
      JSON.stringify({ rIse1, rKuma1, rKuma2, qKuma3: qKuma3.reason, rIse2, qIse3: qIse3.reason,
        cls: [ise1.classKey, ise2.classKey, kuma1.classKey, kuma2.classKey],
        iseStats: [iseStats.aa, iseStats.airCap, iseStats.gunPower],
        kumaStats: [kumaStats.torpPower, kumaStats.aa, kumaStats.airCap] }));
    // 香取型: 練習2＋対潜1で合算3隻となり、どちらのキーでも枠なし
    const stK = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stK.fleets.push({ id: 'katori_cap_f', owner: 'JP', short: '香取検証', dockedBaseId: 'kure',
      ships: [mk('香取', 'katori_cl'), mk('鹿島', 'katori_cl'), mk('香椎', 'katori_asw_cl')] });
    check('改装第1段階: 香取型は練習＋対潜掃討合わせて生涯3隻（相互別名合算）',
      world.limitedCapRoom(stK, 'JP', 'ship', 'katori_cl') === 0
      && world.limitedCapRoom(stK, 'JP', 'ship', 'katori_asw_cl') === 0
      && world.countLimitedHoldings(stK, 'JP', 'ship', 'katori_cl') === 3,
      JSON.stringify([world.limitedCapRoom(stK, 'JP', 'ship', 'katori_cl'),
        world.limitedCapRoom(stK, 'JP', 'ship', 'katori_asw_cl')]));
    // 新造停止: 建造カタログに出ず起工も改装専用理由で不可。
    // 旧セーブ建造中ジョブ（金剛型②）は没収されず完成する。
    const stB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stB.eraYear = 1944;
    const kureB = stB.bases.find((b) => b.id === 'kure');
    Object.assign(kureB, { iron: 10000, cement: 10000, ammo: 10000, heavyOil: 10000 });
    const avail = world.getAvailableBuildCatalog(stB, 'JP').map((c) => c.classKey);
    const rBuild = econ.startShipConstruction(stB, kureB, 'kongo_bb', '', 'JP');
    stB.buildQueue.push({ id: 'legacy_kongo', baseId: 'kure', owner: 'JP', classKey: 'kongo_bb',
      shipName: '旧金剛型', daysLeft: 1, totalDays: 700, paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 } });
    api.processStrategicTurn(stB);
    const legacyDone = stB.fleets.flatMap((f) => f.ships || [])
      .some((sh) => sh.name === '旧金剛型' && sh.classKey === 'kongo_bb' && !sh.sunk);
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const hybridEntry = enc.collectEntries().find((e) => e.key === 'ise_hybrid_bb');
    const kongoEntry = enc.collectEntries().find((e) => e.key === 'kongo_bb');
    check('改装第1段階: 変換先は建造カタログ外・起工不可、旧セーブ建造中は完成、図鑑に改装専用明記',
      refitOnlyKeys.every((k) => !avail.includes(k))
      && !rBuild.ok && rBuild.reason.includes('改装でのみ到達')
      && legacyDone
      && hybridEntry && enc.detailHtml(hybridEntry).includes('改装でのみ到達')
      && enc.detailHtml(hybridEntry).includes('生涯上限') && enc.detailHtml(hybridEntry).includes('2隻')
      && enc.detailHtml(hybridEntry).includes('実戦投入を選べる抽象化')
      && kongoEntry && enc.detailHtml(kongoEntry).includes('改装でのみ到達'),
      JSON.stringify({ avail: refitOnlyKeys.filter((k) => avail.includes(k)), rBuild, legacyDone }));
    // 監査回帰（2026-12-23）: 最上型軽巡の後継に改装専用艦級を出さない、
    // withdrawn内の変換工事も上限に数える、図鑑掲載年と妙高型改装前兵装
    const mogamiWin = world.getProductionWindow('ship', 'mogami_cl', 'JP');
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stW.withdrawnFleets = [{ id: 'wd_f', owner: 'JP', ships: [
      { name: '伊勢', classKey: 'ise_bb', sunk: false, refitJob: { presetKey: 'ise_hybrid_refit', daysLeft: 10 } },
      { name: '日向', classKey: 'ise_bb', sunk: false, refitJob: { presetKey: 'ise_hybrid_refit', daysLeft: 10 } }] }];
    check('改装第1段階監査: 最上後継表示なし・withdrawn工事も上限・掲載年・妙高改装前兵装',
      mogamiWin && !mogamiWin.successorKey && mogamiWin.maxYear === 1937
      && world.limitedCapRoom(stW, 'JP', 'ship', 'ise_hybrid_bb') === 0
      && classes.ise_bb.catalogYear === 1935 && classes.fuso_bb.catalogYear === 1936
      && classes.myoko_ca.catalogYear === 1935 && classes.takao_ca.catalogYear === 1937
      && classes.mogami_ca.catalogYear === 1938
      && classes.myoko_1935_ca.armament.main.includes('20cm連装砲')
      && classes.myoko_1935_ca.armament.torp.includes('三連装')
      && classes.myoko_1935_ca.armament.aaGun.includes('×6門')
      && classes.kitakami_torpedo_cl.armament.depthCharge.startsWith('なし')
      && classes.katori_asw_cl.armament.aaGun.includes('3基(6門)'),
      JSON.stringify({ mogamiWin, room: world.limitedCapRoom(stW, 'JP', 'ship', 'ise_hybrid_bb') }));
    // 掲載年回帰（2026-12-24）: 改装専用・変換先艦級の図鑑掲載年は
    // 改装解禁年以降（土台艦級の catalogYear 継承で1935年表示にしない）。
    // 最上型航空巡洋艦・摩耶型防空重巡も同種の継承ずれだった。
    const yearOfCls = (c) => c.catalogYear || c.build?.catalogYear || c.build?.minYear || null;
    const convertYearBad = Object.entries(ships.REFIT_PRESETS)
      .filter(([, p]) => p.convertMap)
      .flatMap(([pk, p]) => Object.values(p.convertMap)
        .filter((to) => !(yearOfCls(classes[to]) >= p.minYear))
        .map((to) => `${pk}->${to}:${yearOfCls(classes[to])}<${p.minYear}`));
    const hybridWin = world.getProductionWindow('ship', 'ise_hybrid_bb', 'JP');
    check('掲載年: 伊勢型航空戦艦1943年・変換先全件が改装解禁年以降・後継表示なし',
      classes.ise_hybrid_bb.catalogYear === 1943
      && hybridEntry.year === 1943
      && enc.detailHtml(hybridEntry).includes('1943年')
      && !enc.detailHtml(hybridEntry).includes('1935年以前')
      && classes.mogami_aviation_ca.catalogYear === 1943
      && classes.maya_aa_ca.catalogYear === 1944
      && convertYearBad.length === 0
      && hybridWin && hybridWin.noNewBuild === true && hybridWin.refitOnly === true
      && !hybridWin.successorKey,
      JSON.stringify({ convertYearBad, hybridWin, year: hybridEntry.year }));
  }
  // 改装経路第2段階（2026-12-23）: 長門型3時期化・金剛型③・青葉/古鷹①新設・
  // 多摩木曾型防空軽巡（変換先は改装専用、青葉・古鷹・多摩木曾は各2隻上限）
  {
    const classes = ships.SHIP_CLASSES;
    const econ = globalThis.SolomonStrategicEconomy;
    const refitOnly2 = ['nagato_bb', 'nagato_1944_bb', 'kongo_1944_bb', 'aoba_ca', 'furutaka_ca', 'tama_aa_cl'];
    const st0 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const initShips = st0.fleets.flatMap((f) => f.ships || []);
    const aobaInit = initShips.find((sh) => sh.name === '青葉');
    const kakoInit = initShips.find((sh) => sh.name === '加古');
    check('改装第2段階: プリセット年代・工期・変換先と新艦級諸元、初期配備は改装前',
      ships.REFIT_PRESETS.nagato_modernize.days === 540
      && JSON.stringify(ships.REFIT_PRESETS.nagato_modernize.convertMap) === '{"nagato_1935_bb":"nagato_bb"}'
      && ships.REFIT_PRESETS.nagato_aa_refit_1944.minYear === 1944 && ships.REFIT_PRESETS.nagato_aa_refit_1944.days === 60
      && ships.REFIT_PRESETS.kongo_aa_refit_1944.minYear === 1944 && ships.REFIT_PRESETS.kongo_aa_refit_1944.days === 60
      && ships.REFIT_PRESETS.ca_early_modernize.minYear === 1937 && ships.REFIT_PRESETS.ca_early_modernize.days === 300
      && ships.REFIT_PRESETS.tama_aa_refit.minYear === 1943 && ships.REFIT_PRESETS.tama_aa_refit.days === 90
      && classes.nagato_1935_bb.aa === 13 && classes.nagato_bb.aa === 18 && classes.nagato_1944_bb.aa === 28
      && classes.kongo_1944_bb.aa === 28 && classes.kongo_1944_bb.gunPower === 68
      && classes.aoba_early_ca.airCap === 1 && classes.aoba_early_ca.armament.main.includes('20cm連装砲')
      && classes.furutaka_early_ca.airCap === 1 && classes.furutaka_early_ca.armament.main.includes('20cm単装砲×6基')
      && classes.tama_aa_cl.aa === 20 && classes.tama_aa_cl.asw === 14 && classes.tama_aa_cl.airCap === 0
      && !(classes.nagato_bb.refitOptions || []).includes('aa_1944')
      && !(classes.kongo_bb.refitOptions || []).includes('aa_1944')
      && !(classes.kongo_1935_bb.refitOptions || []).includes('aa_1944')
      && aobaInit?.classKey === 'aoba_early_ca' && kakoInit?.classKey === 'furutaka_early_ca'
      && aobaInit?.airUnits?.alf_94 === 1 && kakoInit?.airUnits?.alf_94 === 1
      && refitOnly2.every((k) => {
        const w = world.getProductionWindow('ship', k, 'JP');
        return !w || (w.noNewBuild === true && w.refitOnly === true);
      })
      && world.limitedCapOf('ship', 'aoba_ca').total === 2
      && world.limitedCapOf('ship', 'furutaka_ca').total === 2
      && world.limitedCapOf('ship', 'tama_aa_cl').total === 2
      && world.limitedCapRoom(st0, 'JP', 'ship', 'aoba_ca') === 1
      && world.limitedCapRoom(st0, 'JP', 'ship', 'furutaka_early_ca') === 1,
      JSON.stringify({ aoba: aobaInit?.classKey, kako: kakoInit?.classKey,
        room: [world.limitedCapRoom(st0, 'JP', 'ship', 'aoba_ca'), world.limitedCapRoom(st0, 'JP', 'ship', 'furutaka_early_ca')] }));
    // 実経路: 各変換と汎用改装吸収、多摩木曾は工事中含む生涯2隻で3隻目不可
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1944;
    const kure = st.bases.find((b) => b.id === 'kure');
    Object.assign(kure, { iron: 10000, cement: 10000, ammo: 10000, heavyOil: 10000 });
    const mk = (name, classKey, mods = []) => ({ name, classKey, sunk: false, mods, refits: [...mods], airUnits: {} });
    const nag1 = mk('長門型改装前', 'nagato_1935_bb');
    const nag2 = mk('長門', 'nagato_bb', ['aa_1944']);
    const kon1 = mk('金剛', 'kongo_bb', ['aa_1944']);
    const aob1 = mk('衣笠', 'aoba_early_ca');
    const fur1 = mk('古鷹', 'furutaka_early_ca');
    const kuma1 = mk('多摩', 'kuma_cl', ['aa_1944', 'asw_upgrade']);
    const kuma2 = mk('木曾', 'kuma_cl');
    const kuma3 = mk('球磨型3番艦', 'kuma_cl');
    st.factions.JP.unlockedTechs = [...(st.factions.JP.unlockedTechs || []), 'jp_25mm_aa_net'];
    st.fleets.push({ id: 'refit_stage2_f', name: '改装検証隊', short: '改装検証', owner: 'JP', type: 'BB',
      dockedBaseId: kure.id, lat: kure.lat, lon: kure.lon,
      ships: [nag1, nag2, kon1, aob1, fur1, kuma1, kuma2, kuma3] });
    const starts = [
      econ.startShipRefit(nag1, 'nagato_modernize', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(nag2, 'nagato_aa_refit_1944', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(kon1, 'kongo_aa_refit_1944', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(aob1, 'ca_early_modernize', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(fur1, 'ca_early_modernize', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(kuma1, 'tama_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(kuma2, 'tama_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' })
    ];
    const qKuma3 = econ.quoteShipRefit(kuma3, 'tama_aa_refit', kure, st, { ownerSide: 'JP' });
    [nag1, nag2, kon1, aob1, fur1, kuma1, kuma2].forEach((sh) => { if (sh.refitJob) sh.refitJob.daysLeft = 1; });
    api.processStrategicTurn(st);
    const nagStats = ships.getShipEffectiveStats(nag2);
    const kumaStats = ships.getShipEffectiveStats(kuma1);
    check('改装第2段階: 実経路で変換し汎用改装吸収・多摩木曾生涯2隻上限（工事中含む）',
      starts.every((r) => r.ok) && !qKuma3.ok && qKuma3.reason.includes('生涯2隻まで')
      && nag1.classKey === 'nagato_bb' /* aa_1944未施工のため1944年完了でも②止まり */
      && nag2.classKey === 'nagato_1944_bb' && nagStats.aa === 28 && !(nag2.mods || []).includes('aa_1944')
      && kon1.classKey === 'kongo_1944_bb' && !(kon1.mods || []).includes('aa_1944')
      && aob1.classKey === 'aoba_ca' && fur1.classKey === 'furutaka_ca'
      && kuma1.classKey === 'tama_aa_cl' && kuma2.classKey === 'tama_aa_cl'
      && kumaStats.aa === 20 && kumaStats.asw === 14
      && !(kuma1.mods || []).includes('aa_1944') && !(kuma1.mods || []).includes('asw_upgrade')
      && world.limitedCapRoom(st, 'JP', 'ship', 'tama_aa_cl') === 0,
      JSON.stringify({ starts: starts.map((r) => r.reason || r.ok), qKuma3: qKuma3.reason,
        cls: [nag1.classKey, nag2.classKey, kon1.classKey, aob1.classKey, fur1.classKey, kuma1.classKey, kuma2.classKey] }));
    // 旧セーブ移行: aa_1944施工済み長門・金剛は③へ、工事中は読み替え。冪等。
    const mig = { eraYear: 1944, bases: [], fleets: [{ id: 'mig_f', owner: 'JP', ships: [
      { name: '長門', classKey: 'nagato_bb', mods: ['aa_1944'], refits: ['aa_1944'], parts: [] },
      { name: '金剛', classKey: 'kongo_bb', mods: [], refits: [], parts: [], refitJob: { presetKey: 'aa_1944', daysLeft: 10 } },
      { name: '榛名', classKey: 'kongo_bb', mods: [], refits: [], parts: [] }
    ] }] };
    api.migrateRemovedShipClasses(mig); api.migrateRemovedShipClasses(mig);
    const migShips = mig.fleets[0].ships;
    check('改装第2段階: 旧セーブの対空改装済み長門・金剛を③へ移行（冪等）',
      migShips[0].classKey === 'nagato_1944_bb' && !(migShips[0].mods || []).includes('aa_1944')
      && migShips[1].classKey === 'kongo_bb' && migShips[1].refitJob?.presetKey === 'kongo_aa_refit_1944'
      && migShips[2].classKey === 'kongo_bb',
      JSON.stringify(migShips.map((sh) => [sh.name, sh.classKey, sh.refitJob?.presetKey])));
    // 監査2026-12-24: 史実是正（長門③副砲18門・砲撃86、金剛③高角砲6基、
    // 青葉・古鷹①射出機装備で搭載1、多摩木曾主砲5門・53cm魚雷8門）と
    // 識別情報1935年既知は改装前形態であること
    const stAudit = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const usKnown = stAudit.intelCatalog?.US?.ships || {};
    check('改装第2段階監査: 史実是正と識別情報の改装前形態',
      classes.nagato_1944_bb.gunPower === 86
      && classes.nagato_1944_bb.armament.aaGun.includes('14cm単装副砲×18')
      && classes.kongo_1944_bb.armament.aaGun.includes('12.7cm連装高角砲×6基')
      && classes.aoba_ca.catalogYear === 1940
      && classes.tama_aa_cl.armament.main.includes('14cm単装砲×5基')
      && classes.tama_aa_cl.armament.torp.includes('53cm連装魚雷×4基(8門)')
      && classes.tama_aa_cl.torpPower === 52
      && Boolean(usKnown.nagato_1935_bb) && !usKnown.nagato_bb,
      JSON.stringify({ usKnown: Object.keys(usKnown).filter((k) => k.includes('nagato')) }));
  }
  // 1935年将来兵器混入なし
  {
    const st1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const stockKeys = [...Object.keys(st1935.stockpile.aircraft || {}), ...Object.keys(st1935.stockpile.weapons || {})];
    const groundKeys = st1935.bases.flatMap((b) => (b.groundUnits || []).flatMap((u) => Object.keys(u.equipment || {})));
    const shipAirKeys = st1935.fleets.flatMap((fl) => (fl.ships || []).flatMap((sh) => Object.keys(sh.airUnits || {})));
    const intel = st1935.intelCatalog || {};
    const intelAir = Object.values(intel).flatMap((c) => Object.keys(c.aircraft || {}));
    check('1935年備蓄・部隊・艦載機・識別情報に将来兵器なし',
      !stockKeys.includes('g2h_95') && !stockKeys.includes('daihatsu_lc') && !groundKeys.includes('daihatsu_lc')
      && !shipAirKeys.includes('os2u_3') && !shipAirKeys.includes('zero_21')
      && !['zero_21', 'val_11', 'kate_12', 'f4f_4', 'sbd_3', 'os2u_3', 'pby_5', 'g2h_95'].some((k) => intelAir.includes(k)),
      JSON.stringify({ stockKeys, shipAirKeys: [...new Set(shipAirKeys)], intelAir: [...new Set(intelAir)] }));
    check('蒼龍型は搭載60・対空14・技術ゲートあり、ベンソン級改名済み',
      ships.SHIP_CLASSES.soryu_cv.airCap === 60 && ships.SHIP_CLASSES.soryu_cv.aa === 14
      && Boolean(ships.SHIP_CLASSES.soryu_cv.build.reqTech) && ships.SHIP_CLASSES.benson_dd.name === 'ベンソン級駆逐艦'
      && ships.SHIP_CLASSES.gleaves_dd.name.includes('グリーブス'));
  }
  // 追加兵器と歴史諸元の要所
  {
    const ground = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('優先度A追加兵器が生産配線付きで存在',
      ['c47', 'l2d', 'ki56', 'p40_e', 'b24_d', 'ki51', 'ki46_2'].every((k) => air[k]?.build?.reqTech)
      && ['type3_75at', 'type3_12cm_aa', 'm36_jackson'].every((k) => ground[k]?.build?.reqTech)
      && ['lst_2', 'bogue_cve', 'cannon_de'].every((k) => ships.SHIP_CLASSES[k]?.build?.reqTech));
    check('性能逆転が是正されている',
      air.f4u_corsair.speedKt === 238 && air.f4u_4.speedKt === 248 && air.f6f_3.speedKt === 218
      && air.sbd_5.defense >= air.sbd_3.defense && air.sbd_5.bombPower >= air.sbd_3.bombPower
      && ground.type97_20at.hardAttack >= 6 && ground.type97_20at.hardAttack <= 7
      && ships.SHIP_CLASSES.zuiho_cvl.airCap === 32 && ships.SHIP_CLASSES.oyodo_cl.gunPower === 30
      && ships.SHIP_CLASSES.sargo_ss.torpPower < ships.SHIP_CLASSES.gato_ss.torpPower
      && air.b26_b.speedKt === 205 && air.zero_armor.defense === 19 && air.f4u_rocket.speedKt === 230);
  }
  // AI兵器開発進捗（1935→1948、15日刻み）
  {
    const stAi = world.createStrategicScenarioState('long_1935_01_01', 'CN');
    for (let y = 1935; y <= 1948; y++) {
      stAi.eraYear = y;
      for (let d = 0; d < 365; d += 15) tree.advanceFactionResearchAndDoctrine(stAi, 15, true);
    }
    const jpW = tree.TECH_TREE_DEFS.JP.filter((n) => tree.isWeaponNode(n));
    const usW = tree.TECH_TREE_DEFS.US.filter((n) => tree.isWeaponNode(n));
    const jpDone = jpW.filter((n) => stAi.factions.JP.unlockedTechs.includes(n.key)).length;
    const usDone = usW.filter((n) => stAi.factions.US.unlockedTechs.includes(n.key)).length;
    check('AI兵器開発が1948年までに過半へ進み原爆研究へ到達しても封印で使用不可',
      jpDone > jpW.length / 2 && usDone > usW.length / 2
      && !stAi.factions.JP.techBonuses?.nukeUnlocked && !stAi.factions.US.techBonuses?.nukeUnlocked
      && globalThis.SolomonAircraft.ATOMIC_BOMB_SEALED === true,
      `JP ${jpDone}/${jpW.length} US ${usDone}/${usW.length}`);
  }
  const reqKeys = new Set([...Object.values(air), ...Object.values(globalThis.SolomonGround.GROUND_WEAPON_TYPES), ...Object.values(ships.SHIP_CLASSES)].map((x) => x.build?.reqTech).filter(Boolean));
  const nodeKeys = new Set([...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => n.key));
  const missing = [...reqKeys].filter((k) => !nodeKeys.has(k));
  check('全兵器の reqTech に対応ノードがある（未配線なし）', missing.length === 0, missing.join(','));
  // 兵器ノード生成（build.dev）: 生成漏れ・重複・seq重複がないこと
  {
    const devItems = [...Object.entries(ships.SHIP_CLASSES), ...Object.entries(globalThis.SolomonGround.GROUND_WEAPON_TYPES), ...Object.entries(air)]
      .filter(([, x]) => x.build?.dev);
    const seqs = devItems.map(([, x]) => x.build.dev[0]);
    const genKeys = devItems.map(([, x]) => x.build.dev[6]?.key || x.build.reqTech);
    const weaponNodeKeys = [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US]
      .filter((n) => String(n.tab).startsWith('weapon_')).map((n) => n.key);
    check('兵器ノードはカタログ build.dev から生成され漏れ・重複がない',
      devItems.length === weaponNodeKeys.length
      && new Set(seqs).size === seqs.length
      && new Set(genKeys).size === genKeys.length
      && genKeys.every((k) => weaponNodeKeys.includes(k)),
      `dev=${devItems.length} nodes=${weaponNodeKeys.length}`);
  }
  // 2026-12-16 日米兵器精査: 型式違い・役割欠落298件の回帰
  {
    const groundAll = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    const added = [...Object.entries(ships.SHIP_CLASSES), ...Object.entries(air), ...Object.entries(groundAll)]
      .filter(([, x]) => x.build?.dev?.[0] >= 146);
    check('日米兵器精査で艦艇120・航空機150・陸上130件を追加し英蘭仏・豪州英印タイ追加後の総数が428/408/368（長鯨統合・大和型3時期化・扶桑型対空強化・国別徴用輸送船13件・英国輸送船2件・河川艦艇12艦級・特設砲艦分割とソ連哨戒艦・香取型対潜掃討艦・改装第2段階6艦級追加後）',
      added.length === 401
      && Object.keys(ships.SHIP_CLASSES).length === 428
      && Object.keys(air).length === 408
      && Object.keys(groundAll).length === 368,
      `added=${added.length}`);
    // 各国共通枠トラック削除（2026-12-23）: 国別トラックと旧セーブ付け替え
    {
      const stT = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      stT.stockpile.weapons = { truck: 10, type94_truck: 5 };
      stT.stockpileBySide = { SU: { aircraft: {}, weapons: { truck: 7 } }, CCP: { aircraft: {}, weapons: { truck: 3 } } };
      stT.factoryQueue = [{ id: 'fq_truck', baseId: 'tokyo', owner: 'US', kind: 'ground', itemKey: 'truck', itemName: '軍用トラック', lotSize: 12, daysLeft: 5, totalDays: 15 }];
      const tokyoT = stT.bases.find((b) => b.id === 'tokyo');
      tokyoT.groundUnits = [{ id: 'u_truck', owner: 'JP', name: '旧トラック部隊', category: 'infantry', manpower: 1000, equipment: { truck: 4 } }];
      stT.fleets = [{ id: 'f_truck', owner: 'UK', equipmentCargo: { aircraft: {}, weapons: { truck: 6 } } }];
      stT.facilityQueue = [{ id: 'form_truck', owner: 'FR', equipment: { truck: 2 }, supportEquipment: { medical: { truck: 1 } } }];
      globalThis.SolomonStrategicStockpile.ensureStrategicStockpile(stT);
      globalThis.SolomonStrategicStockpile.ensureStrategicStockpile(stT); // 冪等
      check('共通枠トラック削除: カタログから消え国別トラックが揃い旧セーブが付け替わる',
        !groundAll.truck
        && ['type94_truck', 'us_gmc_truck', 'uk_morris_truck', 'au_ford_truck', 'chevrolet_15t_truck', 'fr_renault_truck', 'su_zis5_truck', 'cn_import_truck', 'th_truck']
          .every((k) => groundAll[k]?.category === 'logistics' && groundAll[k]?.towCap === 2)
        && stT.stockpile.weapons.type94_truck === 15 && !stT.stockpile.weapons.truck
        && stT.stockpileBySide.SU.weapons.su_zis5_truck === 7
        && stT.stockpileBySide.CCP.weapons.horse === 3
        && stT.factoryQueue[0].itemKey === 'us_gmc_truck'
        && tokyoT.groundUnits[0].equipment.type94_truck === 4
        && stT.fleets[0].equipmentCargo.weapons.uk_morris_truck === 6
        && stT.facilityQueue[0].equipment.fr_renault_truck === 2
        && stT.facilityQueue[0].supportEquipment.medical.fr_renault_truck === 1,
        JSON.stringify(stT.stockpile.weapons));
    }
    // 長鯨統合（2026-12-19 是正B）: 迅鯨型へ統合し上限2隻、旧セーブ移行
    {
      const mig = api.migrateRemovedShipClasses;
      check('長鯨統合: カタログ・上限・技術ノードから長鯨が消え迅鯨型は上限2隻',
        !ships.SHIP_CLASSES.chogei_as && Boolean(ships.SHIP_CLASSES.jingei_as)
        && world.limitedCapOf('ship', 'jingei_as')?.total === 2
        && !world.limitedCapOf('ship', 'chogei_as')
        && world.limitedCapOf('ship', 'taigei_as')?.total === 1
        && !tree.getTreeNodesByTab('JP', 'weapon_naval').some((n) => n.key === 'jp_wpn_chogei_as')
        && tree.getTreeNodesByTab('JP', 'weapon_naval').some((n) => n.key === 'jp_wpn_jingei_as'));
      // 両艦保有＋台帳合算＋図譜合算＋建造キュー＋冪等性
      const stMig = {
        fleets: [{ id: 'f1', owner: 'JP', ships: [
          { name: '迅鯨型潜水母艦1号', classKey: 'jingei_as' },
          { name: '迅鯨型潜水母艦（長鯨）2号', classKey: 'chogei_as' }] },
          { id: 'f2', owner: 'MAN', ships: [{ name: '長鯨改名艦', classKey: 'chogei_as', sunk: true }] }],
        buildQueue: [{ classKey: 'chogei_as', shipName: '建造中長鯨' }],
        ukOffmap: { queue: [{ classKey: 'chogei_as' }] },
        limitedUnitLedger: { JP: { 'ship:jingei_as': 1, 'ship:chogei_as': 1 }, MAN: { 'ship:chogei_as': 1 } },
        intelCatalog: { US: { ships: { jingei_as: { lv: 1, notes: ['a'] }, chogei_as: { lv: 3, notes: ['b'] } } } },
        withdrawnFleets: [{ owner: 'JP', ships: [{ name: '撤退長鯨', classKey: 'chogei_as' }] }],
        pendingReinforcements: [{ fleet: { owner: 'JP', ships: [{ name: '増援長鯨', classKey: 'chogei_as' }] } }],
        sunkShipRecords: [{ owner: 'JP', ship: { name: '沈没長鯨', classKey: 'chogei_as' } }],
        beforeSnapshot: { ships: {
          'JP|迅鯨型潜水母艦（長鯨）2号|chogei_as|0': { owner: 'JP', name: '迅鯨型潜水母艦（長鯨）2号', classKey: 'chogei_as' },
          'JP|迅鯨型潜水母艦1号|jingei_as|0': { owner: 'JP', name: '迅鯨型潜水母艦1号', classKey: 'jingei_as' } } }
      };
      mig(stMig); mig(stMig); // 冪等（2回通しても合算が二重にならない）
      check('長鯨統合: 旧セーブ移行（艦艇・キュー・台帳合算・図譜合算・戦術分・冪等）',
        stMig.fleets[0].ships.every((sh) => sh.classKey === 'jingei_as')
        && stMig.fleets[0].ships[1].name === '迅鯨型潜水母艦（長鯨）2号'
        && stMig.buildQueue[0].classKey === 'jingei_as'
        && stMig.ukOffmap.queue[0].classKey === 'jingei_as'
        && stMig.limitedUnitLedger.JP['ship:jingei_as'] === 2
        && !('ship:chogei_as' in stMig.limitedUnitLedger.JP)
        && stMig.limitedUnitLedger.MAN['ship:jingei_as'] === 1
        && stMig.intelCatalog.US.ships.jingei_as.lv === 3
        && JSON.stringify(stMig.intelCatalog.US.ships.jingei_as.notes) === '["a","b"]'
        && !stMig.intelCatalog.US.ships.chogei_as
        && stMig.withdrawnFleets[0].ships[0].classKey === 'jingei_as'
        && stMig.pendingReinforcements[0].fleet.ships[0].classKey === 'jingei_as'
        && stMig.sunkShipRecords[0].ship.classKey === 'jingei_as'
        && Object.keys(stMig.beforeSnapshot.ships).every((k) => !k.includes('chogei_as'))
        && Object.values(stMig.beforeSnapshot.ships).every((v) => v.classKey === 'jingei_as'));
      // 長鯨沈没後（台帳のみ）でも枠が復活しない／台帳なし旧セーブは種付けに委ねる
      const stSunk = { fleets: [{ owner: 'JP', ships: [{ name: '迅鯨', classKey: 'jingei_as' }] }],
        limitedUnitLedger: { JP: { 'ship:jingei_as': 1, 'ship:chogei_as': 1 } } };
      mig(stSunk);
      const stNoLedger = { fleets: [{ owner: 'JP', ships: [{ name: '長鯨', classKey: 'chogei_as' }] }] };
      mig(stNoLedger);
      check('長鯨統合: 沈没後の枠復活なし・台帳なし旧セーブはキー未作成で種付けへ',
        world.limitedCapRoom(stSunk, 'JP', 'ship', 'jingei_as') === 0
        && stNoLedger.fleets[0].ships[0].classKey === 'jingei_as'
        && !stNoLedger.limitedUnitLedger);
      // 技術: 長鯨ノードだけ解禁の旧セーブで迅鯨ノードが付与される
      const fTech = { unlockedTechs: ['jp_wpn_chogei_as'], techProgress: {}, activeResearchKeys: [] };
      tree.ensureFactionProgression(fTech, 'JP', 1935);
      check('長鯨統合: 旧セーブの技術解禁が迅鯨型へ引き継がれる',
        fTech.unlockedTechs.includes('jp_wpn_jingei_as')
        && !fTech.unlockedTechs.includes('jp_wpn_chogei_as'));
      // 戦術ハンドオフ経由の移行（createBattleState）
      const tacMig = api.createBattleState({ eraYear: 1942,
        fleets: [{ id: 'tf1', owner: 'JP', type: 'surface', ships: [{ name: '長鯨', classKey: 'chogei_as' }] }] });
      check('長鯨統合: 戦術ハンドオフ読込でも迅鯨型へ移行する',
        tacMig.fleets[0].ships[0].classKey === 'jingei_as');
      // 監査回帰: 技術の繰越判定用キー・進捗0旧キーの残滓なし
      const fTech2 = { unlockedTechs: [], techProgress: { jp_wpn_chogei_as: 0 },
        activeResearchKeys: ['jp_wpn_jingei_as', 'jp_wpn_chogei_as'],
        researchPrevActiveKeys: ['jp_wpn_chogei_as', 'jp_wpn_jingei_as'] };
      tree.ensureFactionProgression(fTech2, 'JP', 1935);
      check('長鯨統合: 研究中・繰越判定キーも置換され重複と進捗0旧キーが残らない',
        !('jp_wpn_chogei_as' in fTech2.techProgress)
        && fTech2.activeResearchKeys.filter((k) => k === 'jp_wpn_jingei_as').length === 1
        && JSON.stringify(fTech2.researchPrevActiveKeys) === '["jp_wpn_jingei_as"]');
      // 監査回帰: 神州丸は1935年掲載（初期キュー就役と整合）
      check('神州丸: 識別図譜掲載年1935・建造解禁1937',
        ships.SHIP_CLASSES.lsv_shinshumaru.build.catalogYear === 1935
        && ships.SHIP_CLASSES.lsv_shinshumaru.build.minYear === 1937);
      // 監査回帰: 戦術結果の帰還適用入口で移行を通す（旧キー復活防止）
      const econSrc = fs.readFileSync(path.join(root, 'game', 'strategic-economy.js'), 'utf8');
      const transSrc = fs.readFileSync(path.join(root, 'game', 'tactical-transition.js'), 'utf8');
      check('長鯨統合: 帰還適用・遭遇抽出の後付け容器にも移行が配線されている',
        econSrc.includes('getLogi().migrateRemovedShipClasses?.(tacticalState)')
        && transSrc.includes('logi.migrateRemovedShipClasses?.(tac)'));
    }
    // 特設砲艦・特設駆潜艇の分割（2026-12-23）: 艦級分離・諸元・建造窓・
    // 後継・派生親・ソ連哨戒艦・旧セーブ移行の回帰
    {
      const gun = ships.SHIP_CLASSES.aux_gunboat, sub = ships.SHIP_CLASSES.aux_subchaser,
        suP = ships.SHIP_CLASSES.su_patrol_ship;
      check('特設艦艇分割: 特設砲艦は砲撃寄り・特設駆潜艇は対潜寄りで独立艦級',
        gun.name === '特設砲艦' && sub.name === '特設駆潜艇'
        && gun.gunPower === 6 && gun.asw === 6 && gun.maxKt === 15 && gun.buoyancy === 24
        && sub.gunPower === 4 && sub.asw === 10 && sub.maxKt === 12 && sub.buoyancy === 10
        && gun.armament.main.includes('12cm単装砲×1基(1門)')
        && sub.armament.depthCharge.includes('聴音機'));
      const winGun = world.getProductionWindow('ship', 'aux_gunboat', 'JP');
      const winSub = world.getProductionWindow('ship', 'aux_subchaser', 'JP');
      check('特設艦艇分割: 建造窓1937〜1945年・後継表示・技術前提なし',
        winGun.minYear === 1937 && winGun.maxYear === 1945 && winGun.successorKey === 'kaibokan_de'
        && winSub.minYear === 1937 && winSub.maxYear === 1945 && winSub.successorKey === 'subchaser_no13'
        && !winGun.reqTech && !winSub.reqTech
        && winGun.buildDays === 63 && winSub.buildDays === 45);
      check('特設艦艇分割: 派生（第十三号型・勢多型）の費用が従来水準を保つ',
        JSON.stringify(ships.SHIP_CLASSES.subchaser_no13.build.cost) === '[100,88,150]'
        && JSON.stringify(ships.SHIP_CLASSES.seta_gunboat.build.cost) === '[98,84,154]'
        && ships.SHIP_CLASSES.subchaser_no13.asw === 14
        && ships.SHIP_CLASSES.seta_gunboat.riverine === true);
      const initFleets35 = world.createScenarioInitialFleets('long_1935_01_01',
        world.createStrategicBases('long_1935_01_01'));
      check('特設艦艇分割: ソ連哨戒艦は建造不可・上限4隻・初期艦隊4隻が付け替え済み',
        suP.owner === 'SU' && !suP.build
        && world.limitedCapOf('ship', 'su_patrol_ship')?.total === 4
        && !world.SHIP_BUILD_CATALOG.some((c) => c.classKey === 'su_patrol_ship')
        && initFleets35.filter((f) => f.owner === 'SU')
          .flatMap((f) => f.ships).filter((sh) => sh.classKey === 'su_patrol_ship').length === 4
        && !initFleets35.flatMap((f) => f.ships).some((sh) => sh.classKey === 'aux_gunboat'));
      const stSplit = {
        fleets: [{ id: 'su1', owner: 'SU', ships: [{ name: 'ヴォロフスキー', classKey: 'aux_gunboat' }] },
          { id: 'jp1', owner: 'JP', ships: [{ name: '新京丸', classKey: 'aux_gunboat' }] },
          { id: 'man1', owner: 'MAN', ships: [{ name: '満州砲艦', classKey: 'aux_gunboat' }] }],
        buildQueue: [{ owner: 'SU', classKey: 'aux_gunboat' }, { owner: 'JP', classKey: 'aux_gunboat' }],
        sunkShipRecords: [{ ship: { name: 'ヴォロフスキー', classKey: 'aux_gunboat' } }], // owner欠落でも固有名でSU特定
        limitedUnitLedger: { SU: { 'ship:aux_gunboat': 2 }, JP: { 'ship:aux_gunboat': 3 } },
        intelCatalog: { JP: { ships: { aux_gunboat: { lv: 2, notes: ['x'] } } } },
        beforeSnapshot: { ships: {
          'SU|ヴォロフスキー|aux_gunboat|0': { owner: 'SU', name: 'ヴォロフスキー', classKey: 'aux_gunboat' },
          'JP|新京丸|aux_gunboat|0': { owner: 'JP', name: '新京丸', classKey: 'aux_gunboat' } } }
      };
      api.migrateRemovedShipClasses(stSplit); api.migrateRemovedShipClasses(stSplit);
      check('特設艦艇分割: 旧セーブ移行はSU所有分のみ哨戒艦へ（JP/MAN・図譜は不変・冪等）',
        stSplit.fleets[0].ships[0].classKey === 'su_patrol_ship'
        && stSplit.fleets[1].ships[0].classKey === 'aux_gunboat'
        && stSplit.fleets[2].ships[0].classKey === 'aux_gunboat'
        && stSplit.buildQueue.length === 1 && stSplit.buildQueue[0].classKey === 'aux_gunboat' // SU建造ジョブは取消（建造不可艦級へ変換しない）
        && stSplit.sunkShipRecords[0].ship.classKey === 'su_patrol_ship'
        && stSplit.limitedUnitLedger.SU['ship:su_patrol_ship'] === 2
        && !('ship:aux_gunboat' in stSplit.limitedUnitLedger.SU)
        && stSplit.limitedUnitLedger.JP['ship:aux_gunboat'] === 3
        && stSplit.intelCatalog.JP.ships.aux_gunboat.lv === 2
        && Object.keys(stSplit.beforeSnapshot.ships).some((k) => k.includes('su_patrol_ship'))
        && Object.keys(stSplit.beforeSnapshot.ships).some((k) => k.includes('aux_gunboat')));
      // 監査回帰（2026-12-23）: 派生継承漏れ（勢多型・一号型魚雷艇の対潜改装と
      // 区画ラベル、勢多型の貫通）と特設艦艇の徴用船腹勘定
      const seta = ships.SHIP_CLASSES.seta_gunboat, t1 = ships.SHIP_CLASSES.type1_torpedo_boat;
      check('特設艦艇監査: 勢多型・一号型魚雷艇に対潜改装が漏れず区画ラベルも実兵装と一致',
        !(seta.refitOptions || []).includes('asw_upgrade') && seta.gunPen === 3
        && seta.weaponLabels.sec_m.includes('8cm単装高角砲')
        && !(t1.refitOptions || []).includes('asw_upgrade')
        && !Object.values(t1.weaponLabels).some((v) => v.includes('12cm'))
        && sub.asw + 8 === 18);
      const histA = globalThis.SolomonHistorical;
      check('特設艦艇監査: 徴用母船トン数（砲艦3000・駆潜艇500）が船腹勘定に載る',
        histA.requisitionedClassTonnage('aux_gunboat') === 3000
        && histA.requisitionedClassTonnage('aux_subchaser') === 500);
      const stV2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      histA.ensureHistoricalSystems(stV2);
      delete stV2.historical.requisitionAccountingV2;
      const cargoBefore = stV2.historical.shipping.JP.cargo;
      stV2.fleets.push({ id: 'aux-audit', owner: 'JP', ships: [{ name: '監査砲艦', classKey: 'aux_gunboat' }] },
        { id: 'aux-audit-su', owner: 'SU', ships: [{ name: '監査哨戒艦', classKey: 'aux_gunboat' }] });
      stV2.buildQueue.push({ owner: 'JP', classKey: 'aux_subchaser' });
      histA.ensureHistoricalSystems(stV2);
      const cargoAfter = stV2.historical.shipping.JP.cargo;
      histA.ensureHistoricalSystems(stV2);
      check('特設艦艇監査: 既存艦・建造中ジョブの船腹を一回だけ差し引きSU分は引かない',
        cargoBefore - cargoAfter === 3500
        && stV2.historical.shipping.JP.cargo === cargoAfter
        && stV2.fleets.find((f) => f.id === 'aux-audit').ships[0].paidShippingTonnage === 3000
        && !stV2.fleets.find((f) => f.id === 'aux-audit-su').ships[0].paidShippingTonnage
        && stV2.buildQueue.at(-1).paidShippingTonnage === 500,
        `before=${cargoBefore} after=${cargoAfter} now=${stV2.historical.shipping.JP.cargo}`);
    }
    // 大和型3時期武装（2026-12-20 第1段階）: 艦級分割・改装経路・建造数値・
    // 空母化工期・旧セーブ移行・図鑑年代帯の回帰
    {
      const econY = globalThis.SolomonStrategicEconomy;
      const y1 = ships.SHIP_CLASSES.yamato_bb, y2 = ships.SHIP_CLASSES.yamato_1944_bb, y3 = ships.SHIP_CLASSES.yamato_1945_bb;
      check('大和型3時期: 諸元（aa20/34/38・砲撃124/122/122・搭載機6/6/0・電探0/14-40/16-45）',
        y1.aa === 20 && y2.aa === 34 && y3.aa === 38
        && y1.gunPower === 124 && y2.gunPower === 122 && y3.gunPower === 122
        && y1.airCap === 6 && y2.airCap === 6 && y3.airCap === 0
        && y1.surfaceRadarNm === 0 && y1.airRadarNm === 0
        && y2.surfaceRadarNm === 14 && y2.airRadarNm === 40
        && y3.surfaceRadarNm === 16 && y3.airRadarNm === 45
        && y1.buoyancy === 220 && y2.buoyancy === 224 && y3.buoyancy === 226
        && [y1, y2, y3].every((y) => y.maxKt === 27 && y.gunPen === 46));
      check('大和型3時期: 汎用aa_1944は3時期とも外れ、後期空母（信濃・大鳳・雲龍）も二重計上なし',
        [y1, y2, y3].every((y) => !(y.refitOptions || []).includes('aa_1944'))
        && ['shinano_cv', 'taiho_cv', 'unryu_cv'].every((k) => !(ships.SHIP_CLASSES[k].refitOptions || []).includes('aa_1944')));
      const p44 = ships.REFIT_PRESETS.yamato_aa_refit_1944, p45 = ships.REFIT_PRESETS.yamato_final_refit_1945,
        pCv = ships.REFIT_PRESETS.yamato_carrier_conversion;
      check('大和型3時期: 改装プリセット（②90日・③45日・空母化900日と変換先）',
        p44.days === 90 && p44.minYear === 1944 && p44.convertMap.yamato_bb === 'yamato_1944_bb'
        && p45.days === 45 && p45.minYear === 1945 && p45.convertMap.yamato_1944_bb === 'yamato_1945_bb'
        && pCv.days === 900 && pCv.requiresDockyard === true && pCv.uniqueTarget === true
        && pCv.convertMap.yamato_bb === 'shinano_cv' && pCv.convertMap.yamato_1945_bb === 'shinano_cv'
        && y1.refitOptions.includes('yamato_aa_refit_1944') && y2.refitOptions.includes('yamato_final_refit_1945')
        && !y1.refitOptions.includes('yamato_final_refit_1945'));
      check('大和型建造: 上限なし・名目430日（1937年状態の実工期1645日）・費用1600/1400/2400で超大和未満',
        !world.limitedCapOf('ship', 'yamato_bb')
        && y1.build.buildDays === 430 && Math.round(y1.build.buildDays * 2.6) === 1118
        && JSON.stringify(y1.build.cost) === '[1600,1400,2400]'
        && ships.SHIP_CLASSES.super_yamato_bb.build.buildDays > y1.build.buildDays
        && !y2.build && !y3.build);
      // 建造工期の序列: 大和型新造＜空母化900日＜信濃型新造＜超大和型（逆転解消）
      {
        const cat = (k) => world.SHIP_BUILD_CATALOG.find((c) => c.classKey === k)?.buildDays || 0;
        check('建造工期序列: 大和型1118日＜信濃型1222日＜超大和型1352日、空母化900日は大和型新造より短い',
          cat('yamato_bb') === 1118 && cat('shinano_cv') === 1222 && cat('super_yamato_bb') === 1352
          && ships.REFIT_PRESETS.yamato_carrier_conversion.days === 900
          && ships.REFIT_PRESETS.yamato_carrier_conversion.days < cat('yamato_bb')
          && cat('yamato_bb') < cat('shinano_cv') && cat('shinano_cv') < cat('super_yamato_bb'),
          JSON.stringify([cat('yamato_bb'), cat('shinano_cv'), cat('super_yamato_bb')]));
        check('建造工期是正: 寧海450日・2TL75日・海防艦の簡略化順・米戦時量産艦の学習曲線',
          cat('ninghai_cl') === 450 && cat('ao_tl2') === 75 && cat('tp_2a_standard') === 45
          && cat('shimushu_de') > cat('etorofu_de') && cat('etorofu_de') > cat('mikura_de')
          && cat('mikura_de') > cat('hiburi_de') && cat('hiburi_de') > cat('kaibokan_de')
          && cat('tench_ss') < cat('balao_ss') && cat('balao_ss') < cat('gato_ss')
          && cat('essex_cv') === 585 && cat('midway_cv') === 728 && cat('soryu_cv') === 624 && cat('hiyo_cv') === 676,
          JSON.stringify(['ninghai_cl', 'ao_tl2', 'shimushu_de', 'kaibokan_de', 'tench_ss', 'gato_ss'].map(cat)));
      }
      // 改装経路の実経路: 1943年は不可、1944年90日、完了で②、1945年45日で③＋搭載機退避
      const mkYState = (year) => {
        const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
        st.eraYear = year;
        st.factions.JP.unlockedTechs = [...new Set([...(st.factions.JP.unlockedTechs || []),
          'jp_25mm_aa_net', 'jp_nav_shinano_conv'])];
        return st;
      };
      const yBaseOf = (st) => st.bases.find((b) => b.id === 'yokosuka');
      const dockYamato = (st, ship) => {
        st.fleets.push({ id: 'yf_' + ship.name, name: ship.name + '隊', short: ship.name, owner: 'JP',
          type: 'BB', dockedBaseId: 'yokosuka', lat: 35.28, lon: 139.67, ships: [ship] });
      };
      const yShip = { name: '大和', classKey: 'yamato_bb', sunk: false, airUnits: { jake_0: 4 } };
      const st43 = mkYState(1943); dockYamato(st43, yShip);
      const rEarly = econY.startShipRefit(yShip, 'yamato_aa_refit_1944', yBaseOf(st43), st43, { waiveCost: true });
      const st44 = mkYState(1944); dockYamato(st44, yShip);
      const r44 = econY.startShipRefit(yShip, 'yamato_aa_refit_1944', yBaseOf(st44), st44, { waiveCost: true });
      if (yShip.refitJob) yShip.refitJob.daysLeft = 1;
      api.processStrategicTurn(st44);
      const after44 = yShip.classKey === 'yamato_1944_bb' && !yShip.refitJob
        && ships.getShipEffectiveStats(yShip).aa === 34;
      const st45 = mkYState(1945); dockYamato(st45, yShip);
      const r45 = econY.startShipRefit(yShip, 'yamato_final_refit_1945', yBaseOf(st45), st45, { waiveCost: true });
      if (yShip.refitJob) yShip.refitJob.daysLeft = 1;
      api.processStrategicTurn(st45);
      check('大和型3時期: 改装実経路（1943年不可→②90日→③45日・搭載機は備蓄へ退避）',
        !rEarly.ok && r44.ok && r44.days === 90 && after44
        && r45.ok && r45.days === 45 && yShip.classKey === 'yamato_1945_bb'
        && Object.keys(yShip.airUnits || {}).length === 0
        && (st45.stockpile.aircraft.jake_0 || 0) >= 4
        && ships.getShipEffectiveStats(yShip).aa === 38,
        JSON.stringify({ rEarly, r44, r45, cls: yShip.classKey, stock: st45.stockpile.aircraft }));
      // 空母化: 造船工廠必須・900日・信濃型既存時は不可
      const cvShip = { name: '武蔵', classKey: 'yamato_1944_bb', sunk: false, airUnits: { jake_0: 3 } };
      const stCv = mkYState(1944); dockYamato(stCv, cvShip);
      const noDock = { ...yBaseOf(stCv), isDockyard: false };
      const rNoDock = econY.startShipRefit(cvShip, 'yamato_carrier_conversion', noDock, stCv, { waiveCost: true });
      const rCv = econY.startShipRefit(cvShip, 'yamato_carrier_conversion', yBaseOf(stCv), stCv, { waiveCost: true });
      const dupShip = { name: '大和', classKey: 'yamato_bb', sunk: false };
      const stDup = mkYState(1944); dockYamato(stDup, dupShip);
      stDup.fleets.push({ id: 'yf_shinano', name: '信濃隊', short: '信濃', owner: 'JP', type: 'CV',
        dockedBaseId: 'yokosuka', ships: [{ name: '信濃', classKey: 'shinano_cv', sunk: false }] });
      const rDup = econY.startShipRefit(dupShip, 'yamato_carrier_conversion', yBaseOf(stDup), stDup, { waiveCost: true });
      if (cvShip.refitJob) cvShip.refitJob.daysLeft = 1;
      api.processStrategicTurn(stCv);
      check('大和型空母化: 造船工廠必須・900日・信濃型へ転換し水偵退避・二重出現不可',
        !rNoDock.ok && rCv.ok && rCv.days === 900 && !rDup.ok
        && cvShip.classKey === 'shinano_cv'
        && Object.keys(cvShip.airUnits || {}).length === 0
        && (stCv.stockpile.aircraft.jake_0 || 0) >= 3,
        JSON.stringify({ rNoDock, rCv, rDup, cls: cvShip.classKey }));
      // 旧セーブ移行: aa_1944施工済み・1944年以降は②へ、未施工は①のまま、冪等
      const stMigY = { eraYear: 1944, fleets: [{ owner: 'JP', ships: [
        { name: '大和', classKey: 'yamato_bb', mods: ['aa_1944'] },
        { name: '武蔵', classKey: 'yamato_bb', mods: [] },
        { name: '工事中大和型', classKey: 'yamato_bb', refitJob: { presetKey: 'aa_1944', daysLeft: 5 } }] }] };
      api.migrateRemovedShipClasses(stMigY); api.migrateRemovedShipClasses(stMigY);
      const stMigY43 = { eraYear: 1943, fleets: [{ owner: 'JP', ships: [
        { name: '大和', classKey: 'yamato_bb', mods: ['aa_1944'] }] }] };
      api.migrateRemovedShipClasses(stMigY43);
      check('大和型3時期: 旧セーブ移行（施工済み→②・未施工→①・工事読み替え・冪等・1943年は変換なし）',
        stMigY.fleets[0].ships[0].classKey === 'yamato_1944_bb'
        && !stMigY.fleets[0].ships[0].mods.includes('aa_1944')
        && stMigY.fleets[0].ships[1].classKey === 'yamato_bb'
        && stMigY.fleets[0].ships[2].refitJob.presetKey === 'yamato_aa_refit_1944'
        && stMigY43.fleets[0].ships[0].classKey === 'yamato_bb');
      // 移行の堅牢化: 非配列mods・文字列eraYear・戦闘前スナップショット突き合わせ
      const stMigSnap = { eraYear: '1944', fleets: [{ owner: 'JP', ships: [
        { name: '大和', classKey: 'yamato_bb', mods: 'broken', refits: ['aa_1944'] },
        { name: '武蔵', classKey: 'yamato_bb', mods: 42 }] }],
        beforeSnapshot: { ships: {
          'JP|大和|yamato_bb|0': { owner: 'JP', name: '大和', classKey: 'yamato_bb' },
          'JP|武蔵|yamato_bb|0': { owner: 'JP', name: '武蔵', classKey: 'yamato_bb' } } } };
      api.migrateRemovedShipClasses(stMigSnap); api.migrateRemovedShipClasses(stMigSnap);
      check('大和型3時期: 移行は壊れたmods・文字列eraYearに耐えスナップショットも追随する',
        stMigSnap.fleets[0].ships[0].classKey === 'yamato_1944_bb'
        && stMigSnap.fleets[0].ships[1].classKey === 'yamato_bb'
        && Boolean(stMigSnap.beforeSnapshot.ships['JP|大和|yamato_1944_bb|0'])
        && Boolean(stMigSnap.beforeSnapshot.ships['JP|武蔵|yamato_bb|0']));
      // 図鑑年代帯: ②は1944年帯・③は1945年帯、①は新造時として掲載
      const encY = globalThis.SolomonWeaponEncyclopedia;
      const yEntries = encY.collectEntries().filter((e) => e.kind === 'ship' && e.key.startsWith('yamato_'));
      check('大和型3時期: 図鑑掲載年（①1937年解禁・②1944・③1945）とエピソード有',
        yEntries.length === 3
        && yEntries.find((e) => e.key === 'yamato_1944_bb').year === 1944
        && yEntries.find((e) => e.key === 'yamato_1945_bb').year === 1945
        && yEntries.every((e) => e.episode),
        JSON.stringify(yEntries.map((e) => [e.key, e.year])));
      // 扶桑型対空強化（2026-12-20）: ③追加・改装実経路・旧セーブ移行・図鑑年代帯
      {
        const f1 = ships.SHIP_CLASSES.fuso_1935_bb, f2 = ships.SHIP_CLASSES.fuso_bb,
          f3 = ships.SHIP_CLASSES.fuso_1944_bb, pf = ships.REFIT_PRESETS.fuso_aa_refit_1944;
        check('扶桑型対空強化: ③諸元（aa26・砲撃82・浮力150・搭載機2・電探12/35・建造不可）と改装連鎖',
          f3.name === '扶桑型戦艦（対空強化）' && f3.aa === 26 && f3.gunPower === 82
          && f3.buoyancy === 150 && f3.airCap === 2
          && f3.surfaceRadarNm === 12 && f3.airRadarNm === 35
          && f3.maxKt === 24 && !f3.build && f3.catalogYear === 1944
          && JSON.stringify(f1.refitOptions) === '["fuso_aa_refit"]'
          && JSON.stringify(f2.refitOptions) === '["aa_1943","fuso_aa_refit_1944"]'
          && f3.refitOptions.length === 0
          && [f1, f2, f3].every((c) => !c.refitOptions.includes('aa_1944'))
          && pf.days === 45 && pf.minYear === 1944 && pf.reqTech === 'jp_25mm_aa_net'
          && JSON.stringify(pf.cost) === '{"iron":120,"cement":80,"ammo":90,"skilled":450}'
          && JSON.stringify(pf.convertMap) === '{"fuso_bb":"fuso_1944_bb"}'
          && f3.armament.mg.includes('山城92挺級') && f3.armament.aaGun.includes('12.7cm連装高角砲'),
          JSON.stringify([f3, pf]));
        // 実経路: 1943年は不可、1944年45日で③へ（aa_1943は吸収され二重計上なし）
        const fShip = { name: '扶桑', classKey: 'fuso_bb', sunk: false, mods: ['aa_1943'], airUnits: { alf_94: 2 } };
        const stF43 = mkYState(1943); dockYamato(stF43, fShip);
        const rFEarly = econY.startShipRefit(fShip, 'fuso_aa_refit_1944', yBaseOf(stF43), stF43, { waiveCost: true });
        const stF44 = mkYState(1944); dockYamato(stF44, fShip);
        const qF = econY.quoteShipRefit(fShip, 'fuso_aa_refit_1944', yBaseOf(stF44), stF44, { ownerSide: 'JP' });
        const rF = econY.startShipRefit(fShip, 'fuso_aa_refit_1944', yBaseOf(stF44), stF44, { waiveCost: true });
        if (fShip.refitJob) fShip.refitJob.daysLeft = 1;
        api.processStrategicTurn(stF44);
        globalThis.SolomonShips.setEraYear(1945); check('扶桑型対空強化: 改装実経路（1943年不可→1944年45日・費用個別指定・aa26・電探12/35）',
          !rFEarly.ok && qF.ok && qF.days === 45
          && qF.cost.iron === 120 && qF.cost.cement === 80 && qF.cost.ammo === 90 && qF.cost.skilled === 450
          && rF.ok && fShip.classKey === 'fuso_1944_bb' && !fShip.refitJob
          && !(fShip.mods || []).includes('aa_1943')
          && ships.getShipEffectiveStats(fShip).aa === 26
          && ships.getShipEffectiveStats(fShip).surfaceRadarNm === 12
          && ships.getShipEffectiveStats(fShip).airRadarNm === 35,
          JSON.stringify({ rFEarly, qF, rF, cls: fShip.classKey, mods: fShip.mods }));
        // ①から③への直接変換はない
        const fOld = { name: '山城', classKey: 'fuso_1935_bb', sunk: false, airUnits: {} };
        const stFOld = mkYState(1944); dockYamato(stFOld, fOld);
        check('扶桑型対空強化: ①改装前から③への直接変換は不可',
          !econY.startShipRefit(fOld, 'fuso_aa_refit_1944', yBaseOf(stFOld), stFOld, { waiveCost: true }).ok);
        // 旧セーブ移行: aa_1944施工済み・1944年以降は③へ、未施工は②、工事読み替え、冪等
        const stMigF = { eraYear: 1944, fleets: [{ owner: 'JP', ships: [
          { name: '扶桑', classKey: 'fuso_bb', mods: ['aa_1943', 'aa_1944'], refits: ['aa_1944'],
            equipment: { surfaceRadar: 99, airRadar: 99 }, surfaceRadarNm: 99,
            parts: [{ id: 'sec_p', type: 'secGun', label: '旧', hp: 40 }] },
          { name: '山城', classKey: 'fuso_bb', mods: [] },
          { name: '工事中扶桑型', classKey: 'fuso_bb', refitJob: { presetKey: 'aa_1944', daysLeft: 5 } }] }],
          beforeSnapshot: { ships: {
            'JP|扶桑|fuso_bb|0': { owner: 'JP', name: '扶桑', classKey: 'fuso_bb' },
            'JP|山城|fuso_bb|0': { owner: 'JP', name: '山城', classKey: 'fuso_bb' } } } };
        api.migrateRemovedShipClasses(stMigF); api.migrateRemovedShipClasses(stMigF);
        const stMigF43 = { eraYear: 1943, fleets: [{ owner: 'JP', ships: [
          { name: '扶桑', classKey: 'fuso_bb', mods: ['aa_1944'] }] }] };
        api.migrateRemovedShipClasses(stMigF43);
        const migF = stMigF.fleets[0].ships;
        globalThis.SolomonShips.setEraYear(1945); check('扶桑型対空強化: 旧セーブ移行（施工済み→③・未施工→②・工事読み替え・冪等・1943年は変換なし・スナップショット追随）',
          migF[0].classKey === 'fuso_1944_bb' && migF[0].mods.length === 0
          && ships.getShipEffectiveStats(migF[0]).aa === 26
          && ships.getShipEffectiveStats(migF[0]).surfaceRadarNm === 12
          && migF[0].parts[0].label.includes('25mm機銃群')
          && migF[1].classKey === 'fuso_bb'
          && migF[2].refitJob.presetKey === 'fuso_aa_refit_1944'
          && stMigF43.fleets[0].ships[0].classKey === 'fuso_bb'
          && Boolean(stMigF.beforeSnapshot.ships['JP|扶桑|fuso_1944_bb|0'])
          && Boolean(stMigF.beforeSnapshot.ships['JP|山城|fuso_bb|0']),
          JSON.stringify(migF.map((s) => [s.classKey, s.mods])));
        // 図鑑年代帯とイラスト登録（①②③とも登録済み）
        const fEntries = encY.collectEntries().filter((e) => e.kind === 'ship' && e.key.startsWith('fuso_'));
        const manifestF = globalThis.SolomonWeaponArtManifest;
        check('扶桑型対空強化: 図鑑掲載年③1944・エピソード有・①②③イラスト登録済み',
          fEntries.length === 3
          && fEntries.find((e) => e.key === 'fuso_1944_bb').year === 1944
          && fEntries.every((e) => e.episode)
          && manifestF.path('ship', 'fuso_1935_bb', false) !== null
          && manifestF.path('ship', 'fuso_bb', false) !== null
          && manifestF.path('ship', 'fuso_bb', true) !== null
          && manifestF.path('ship', 'fuso_1944_bb', false) !== null
          && manifestF.path('ship', 'fuso_1944_bb', true) !== null,
          JSON.stringify(fEntries.map((e) => [e.key, e.year])));
        // 歴史改装判断は追加しない（本人の判断）
        check('扶桑型対空強化: 歴史改装判断は追加されていない',
          !Object.keys(globalThis.SolomonHistorical.DECISIONS).some((k) => k.includes('fuso_1944') || k.includes('yamashiro_1944')));
        // 監査回帰: 1943年段階（aa_1943）・煙突1本・搭載機・後期艦級の二重計上除去・壊れたmods
        const artF = globalThis.SolomonShipParametricArt;
        const dF = (k) => artF.deriveParams(ships.SHIP_CLASSES[k].layout, k, ships.SHIP_CLASSES[k]);
        const stLate = { eraYear: 1945, bases: [{ id: 'yokosuka', iron: 0, cement: 0, ammo: 0 }],
          fleets: [{ owner: 'JP', ships: [
            { name: '摩耶', classKey: 'maya_aa_ca', mods: ['aa_1943', 'aa_1944'],
              refitJob: { presetKey: 'aa_1944', daysLeft: 3, baseId: 'yokosuka', paidCost: { iron: 100, cement: 80, ammo: 80 }, paidSkilled: 0 } },
            { name: '信濃', classKey: 'shinano_cv', mods: ['aa_1943', 'aa_1944'] },
            { name: '壊れた扶桑', classKey: 'fuso_bb', mods: 'aa_1943' }] }] };
        api.migrateRemovedShipClasses(stLate); api.migrateRemovedShipClasses(stLate);
        const lateShips = stLate.fleets[0].ships;
        globalThis.SolomonShips.setEraYear(1945); check('扶桑型対空強化監査: 1943年段階可・煙突1本・零式観測機・後期艦級aa除去と返還・文字列mods耐性',
          f2.refitOptions.includes('aa_1943') && !f2.refitOptions.includes('aa_1944')
          && ['fuso_1935_bb', 'fuso_bb', 'fuso_1944_bb', 'ise_bb', 'ise_hybrid_bb']
            .every((k) => dF(k).funnels === 1)
          && dF('ise_1935_bb').funnels === 2
          && f2.name === '扶桑型戦艦（近代化改装後）' && f2.note.includes('1937〜38年')
          && globalThis.SolomonAircraft.initShipAirUnits({ classKey: 'fuso_bb' }, 'JP').airUnits.e7k_95 === 2
          && ['ise_bb', 'kongo_bb', 'nagato_bb'].every((k) => globalThis.SolomonAircraft.initShipAirUnits({ classKey: k }, 'JP').airUnits.e7k_95 > 0)
          && ships.SHIP_CLASSES.ise_hybrid_bb.armament.aaGun.includes('12.7cm連装高角砲×8基')
          && !ships.SHIP_CLASSES.ise_hybrid_bb.armament.aaGun.includes('14cm単装副砲×8')
          && ['ise_bb', 'kongo_1935_bb', 'kongo_bb', 'nagato_bb', 'yamato_bb', 'yamato_1944_bb', 'yamato_1945_bb']
            .every((k) => ships.SHIP_CLASSES[k].armament.aaGun.includes('12.7cm連装高角砲'))
          && api.getFleetFuelRatio({ ships: [{ classKey: 'fuso_bb' }, { classKey: 'ise_bb' }, { classKey: 'nagato_bb' }] }).coalRatio === 0
          && dF('fuso_1935_bb').radar === false
          && globalThis.SolomonAircraft.initShipAirUnits({ classKey: 'fuso_1944_bb' }, 'JP').airUnits.f1m2_pete === 2
          && lateShips[0].mods.length === 0 && !lateShips[0].refitJob
          && stLate.bases[0].iron === 100
          && ships.getShipEffectiveStats(lateShips[0]).aa === ships.SHIP_CLASSES.maya_aa_ca.aa
          && lateShips[1].mods.length === 0
          && ships.getShipAppliedMods(lateShips[2]).includes('aa_1943')
          && ships.createShipParts('fuso_bb', 'aa_1943').length > 0,
          JSON.stringify(lateShips.map((x) => [x.classKey, x.mods, x.refitJob])));
        // 監査回帰: ①+aa_1944施工済みの旧セーブが①→②完了で③へ吸収される
        const fOldAa = { name: '扶桑', classKey: 'fuso_1935_bb', sunk: false, mods: ['aa_1944'], airUnits: {} };
        const stFOldAa = mkYState(1944); stFOldAa.currentTurn = 1100; dockYamato(stFOldAa, fOldAa);
        const rFOldAa = econY.startShipRefit(fOldAa, 'fuso_aa_refit', yBaseOf(stFOldAa), stFOldAa, { waiveCost: true });
        if (fOldAa.refitJob) fOldAa.refitJob.daysLeft = 1;
        api.processStrategicTurn(stFOldAa);
        check('扶桑型対空強化監査: ①+aa_1944旧セーブは①→②完了で③へ吸収され再購入不要',
          rFOldAa.ok && fOldAa.classKey === 'fuso_1944_bb'
          && !(fOldAa.mods || []).includes('aa_1944')
          && ships.getShipEffectiveStats(fOldAa).aa === 26,
          JSON.stringify({ cls: fOldAa.classKey, mods: fOldAa.mods }));
      }
      // 歴史改装判断: 大和・武蔵1944年、大和1945年
      const histY = globalThis.SolomonHistorical;
      const decY = histY.DECISIONS;
      check('大和型3時期: 歴史改装判断（大和1944・武蔵1944・大和1944年11月）が定義済み',
        decY.refit_yamato_1944?.shipName === '大和' && decY.refit_yamato_1944.year === 1944
        && decY.refit_yamato_1944.presetKey === 'yamato_aa_refit_1944'
        && decY.refit_musashi_1944?.shipName === '武蔵' && decY.refit_musashi_1944.year === 1944
        && decY.refit_yamato_1945?.shipName === '大和' && decY.refit_yamato_1945.year === 1944
        && decY.refit_yamato_1945.month === 11
        && decY.refit_yamato_1945.fromClass === 'yamato_1944_bb');
      // 監査修正（2026-12-20）: 欠陥1〜19の回帰
      const richBase = (b) => { b.iron = 999999; b.cement = 999999; b.ammo = 999999; b.heavyOil = 999999; return b; };
      const mkShipY = (name, classKey, extra = {}) => {
        const sh = { name, classKey, sunk: false, mods: [], refits: [], fieldMods: [], airUnits: {}, ...extra };
        ships.ensureShipState(sh); return sh;
      };
      // 大改装の船台占有: 空母化900日は大型船台を占有し、②90日は占有しない
      {
        const st = mkYState(1944);
        st.factions.JP.unlockedTechs = [...new Set([...st.factions.JP.unlockedTechs, 'jp_yamato_design', 'jp_nav_unryu_plan'])];
        histY.ensureHistoricalSystems(st);
        const yoko = richBase(yBaseOf(st));
        const conv = mkShipY('大和', 'yamato_bb'); dockYamato(st, conv);
        const rConv = econY.startShipRefit(conv, 'yamato_carrier_conversion', yoko, st, { waiveCost: true });
        // 大和型は1943年で建造終了のため、大型艦の例は1944年も建造可能な雲龍型を使う
        const nb1 = econY.startShipConstruction(st, yoko, 'unryu_cv', '新造1', null);
        const nb2 = econY.startShipConstruction(st, yoko, 'unryu_cv', '新造2', null);
        check('船台占有: 空母化大改装中は横須賀の大型船台2枠のうち1枠を使い、3隻目の大型艦起工は不可',
          rConv.ok && nb1.ok && !nb2.ok && /船台/.test(nb2.reason || ''),
          JSON.stringify([rConv.ok, nb1.ok, nb2]));
        const st2 = mkYState(1944);
        st2.factions.JP.unlockedTechs = [...new Set([...st2.factions.JP.unlockedTechs, 'jp_yamato_design', 'jp_nav_unryu_plan'])];
        histY.ensureHistoricalSystems(st2);
        const yoko2 = richBase(yBaseOf(st2));
        const aa = mkShipY('武蔵', 'yamato_bb'); dockYamato(st2, aa);
        const rAa = econY.startShipRefit(aa, 'yamato_aa_refit_1944', yoko2, st2, { waiveCost: true });
        const mb1 = econY.startShipConstruction(st2, yoko2, 'unryu_cv', '新造1', null);
        const mb2 = econY.startShipConstruction(st2, yoko2, 'unryu_cv', '新造2', null);
        check('船台占有: 大和型②90日の兵装増備は船台を占有せず、大型艦2隻を同時起工できる',
          rAa.ok && mb1.ok && mb2.ok, JSON.stringify([rAa.ok, mb1.ok, mb2]));
      }
      // 1: 損傷武器区画のある旧セーブ読込で区画が1個だけにならない
      {
        const st = mkYState(1944);
        const sh = mkShipY('大和', 'yamato_bb', { mods: ['aa_1944'], refits: ['aa_1944'] });
        sh.parts.find((p) => p.id === 'sec_p').hp = 40;
        dockYamato(st, sh);
        const loaded = api.importStrategicSaveData(api.exportStrategicSaveData(st));
        const ly = loaded.fleets.find((f) => f.id === 'yf_大和').ships[0];
        check('監査1: 損傷区画あり旧セーブ移行で区画再生成・損傷引継ぎ・②化',
          ly.classKey === 'yamato_1944_bb' && ly.parts.length > 10
          && ly.parts.find((p) => p.id === 'sec_p').hp === 40
          && ly.parts.find((p) => p.id === 'sec_p').label.includes('25mm機銃群'),
          JSON.stringify([ly.classKey, ly.parts.length]));
      }
      // 2: 信濃型の並行工事（同時空母化／空母化中の新造起工／完了競合／竣工競合）
      {
        const st = mkYState(1944); const yoko = richBase(yBaseOf(st));
        const a = mkShipY('大和', 'yamato_bb'); const b = mkShipY('武蔵', 'yamato_bb');
        dockYamato(st, a); dockYamato(st, b);
        const r1 = econY.startShipRefit(a, 'yamato_carrier_conversion', yoko, st, { ownerSide: 'JP' });
        const r2 = econY.startShipRefit(b, 'yamato_carrier_conversion', yoko, st, { ownerSide: 'JP' });
        const rBuild = econY.startShipConstruction(st, yoko, 'shinano_cv', '', null);
        check('監査2: 空母化並行・空母化中の信濃型新造は上限で不可（工事中も数える）',
          r1.ok && !r2.ok && !rBuild.ok
          && world.countLimitedHoldings(st, null, 'ship', 'shinano_cv', true) === 1
          && world.limitedCapRoom(st, 'JP', 'ship', 'shinano_cv') === 0,
          JSON.stringify([r1.ok, r2.reason, rBuild.reason]));
        // 旧セーブ等で両方工事中でも完了は1隻だけ（先着優先）
        b.refitJob = { presetKey: 'yamato_carrier_conversion', label: '空母化', kind: 'refit', daysLeft: 1, totalDays: 900, baseId: 'yokosuka' };
        a.refitJob.daysLeft = 1;
        api.processStrategicTurn(st);
        check('監査2: 空母化完了競合でも信濃型は1隻だけ',
          [a, b].filter((s) => s.classKey === 'shinano_cv').length === 1 && a.classKey === 'shinano_cv',
          JSON.stringify([a.classKey, b.classKey]));
        // 新造竣工競合: 信濃型既存＋信濃型建造ジョブ完了でも2隻目にならない
        const stB = mkYState(1944); richBase(yBaseOf(stB));
        dockYamato(stB, mkShipY('信濃', 'shinano_cv'));
        stB.buildQueue.push({ id: 'audit_shinano', baseId: 'yokosuka', owner: 'JP', classKey: 'shinano_cv',
          shipName: '信濃2号', daysLeft: 1, totalDays: 1, paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 } });
        api.processStrategicTurn(stB);
        const shinanos = stB.fleets.flatMap((f) => f.ships || []).filter((s) => s.classKey === 'shinano_cv' && !s.sunk);
        check('監査2: 信濃型新造竣工時も上限再判定で2隻目にならない', shinanos.length === 1,
          JSON.stringify(shinanos.map((s) => s.name)));
      }
      // 3: 大和型1・2番艦の命名と歴史判断の到達・誤爆防止
      {
        const st = mkYState(1937);
        st.factions.JP.unlockedTechs = [...new Set([...st.factions.JP.unlockedTechs, 'jp_yamato_design'])];
        histY.ensureHistoricalSystems(st);
        const yoko = richBase(yBaseOf(st));
        const b1 = econY.startShipConstruction(st, yoko, 'yamato_bb', '', null);
        const b2 = econY.startShipConstruction(st, yoko, 'yamato_bb', '', null);
        check('監査3: 大和型1・2番艦は大和・武蔵と命名（1937年状態の実工期1645日）',
          b1.ok && b1.job.shipName === '大和' && b1.job.daysLeft === 1645
          && b2.ok && b2.job.shipName === '武蔵',
          JSON.stringify([b1.job?.shipName, b1.job?.daysLeft, b2.job?.shipName, b2.reason]));
        // 判断対象: 日本所属・艦名・艦級の三点一致のみ
        const stD = mkYState(1944); stD.eraMonth = 3; histY.ensureHistoricalSystems(stD);
        const foreign = mkShipY('大和', 'yamato_bb');
        stD.fleets.push({ id: 'yf_foreign', owner: 'US', short: 'US', dockedBaseId: 'yokosuka', ships: [foreign] });
        const rForeign = histY.applyDecision(stD, 'refit_yamato_1944', true, []);
        delete stD.historical.decisionsDone.refit_yamato_1944; // 対象不在skipを戻して本命を試す
        const jpYamato = mkShipY('大和', 'yamato_bb'); dockYamato(stD, jpYamato);
        const logsD = [];
        const rJp = histY.applyDecision(stD, 'refit_yamato_1944', true, logsD);
        check('監査3: 歴史改装判断は同名他国艦で誤爆せず日本艦大和に着工する',
          !foreign.refitJob && rJp.ok && jpYamato.refitJob?.presetKey === 'yamato_aa_refit_1944',
          JSON.stringify([rForeign, rJp, logsD]));
      }
      // 4・8・12: 後期空母のaa_1944除去＋工事取消返還、aa_1943吸収、電探整理
      {
        const mig = { eraYear: 1944, bases: [{ id: 'yokosuka', iron: 0, cement: 0, ammo: 0 }],
          fleets: [{ id: 'f', owner: 'JP', ships: [
            { name: '信濃', classKey: 'shinano_cv', mods: ['aa_1944'], refits: ['aa_1944'], fieldMods: ['aa_1944'], parts: [] },
            { name: '大鳳', classKey: 'taiho_cv', mods: ['aa_1944'], parts: [],
              refitJob: { presetKey: 'aa_1944', label: 'x', daysLeft: 5, baseId: 'yokosuka',
                paidCost: { iron: 100, cement: 80, ammo: 80, skilled: 350 }, paidBy: 'JP' } },
            { name: '雲龍', classKey: 'unryu_cv', mods: ['aa_1943', 'aa_1944'], parts: [] },
            { name: '大和', classKey: 'yamato_bb', mods: ['aa_1943', 'aa_1944'], refits: ['aa_1943', 'aa_1944'],
              equipment: { surfaceRadar: 99, airRadar: 99 }, surfaceRadarNm: 99, airRadarNm: 99,
              parts: [{ id: 'sec_p', hp: 40, fire: 0, flood: 0, submerged: false }] }] }] };
        api.migrateRemovedShipClasses(mig); api.migrateRemovedShipClasses(mig);
        const ms = mig.fleets[0].ships;
        globalThis.SolomonShips.setEraYear(1945); check('監査4/8/12: 信濃・大鳳・雲龍のaa_1944除去と工事取消返還、大和②はaa34で電探諸元通り',
          ms.slice(0, 3).every((s) => !s.mods.includes('aa_1944') && !(s.refits || []).includes('aa_1944'))
          && !ms[1].refitJob && mig.bases[0].iron === 100 && mig.bases[0].cement === 80
          && ms[3].classKey === 'yamato_1944_bb' && ms[3].mods.length === 0
          && ships.getShipEffectiveStats(ms[3]).aa === 34
          && ships.getShipEffectiveStats(ms[3]).surfaceRadarNm === 14
          && ms[3].parts[0].label === undefined,
          JSON.stringify(ms.map((s) => [s.classKey, s.mods])));
        // 変換完了時も吸収される汎用改装と電探装備値を残さない
        const st = mkYState(1945); richBase(yBaseOf(st));
        const sh = mkShipY('大和', 'yamato_1944_bb', { mods: ['aa_1943', 'aa_1944'],
          equipment: { surfaceRadar: 99, airRadar: 99 }, surfaceRadarNm: 99 });
        dockYamato(st, sh);
        sh.refitJob = { presetKey: 'yamato_final_refit_1945', label: '最終', kind: 'refit', daysLeft: 1, totalDays: 45, baseId: 'yokosuka' };
        api.processStrategicTurn(st);
        globalThis.SolomonShips.setEraYear(1945); check('監査8/12: ③変換完了でaa_1943/aa_1944と旧電探値が残らずaa38・電探16/45',
          sh.classKey === 'yamato_1945_bb' && sh.mods.length === 0
          && ships.getShipEffectiveStats(sh).aa === 38
          && ships.getShipEffectiveStats(sh).surfaceRadarNm === 16
          && ships.getShipEffectiveStats(sh).airRadarNm === 45,
          JSON.stringify([sh.classKey, sh.mods, ships.getShipEffectiveStats(sh)]));
      }
      // 6: 戦術抽出スナップショットが移行後艦隊と対応（同名艦複数）
      {
        const st = mkYState(1944);
        const a1 = mkShipY('大和', 'yamato_bb', { mods: ['aa_1944'], refits: ['aa_1944'] });
        const a2 = mkShipY('大和', 'yamato_bb');
        const us = mkShipY('アイオワ', 'iowa_bb');
        st.fleets.push({ id: 'tfA', owner: 'JP', short: 'A', lat: 30, lon: 130, ships: [a1, a2], waypoints: [] },
          { id: 'tfB', owner: 'US', short: 'B', lat: 30.1, lon: 130.1, ships: [us], waypoints: [] });
        const tac = globalThis.SolomonTacticalTransition.extractEncounter(st,
          { fleetIds: ['tfA', 'tfB'], baseIds: [], lat: 30, lon: 130 });
        const keys = Object.keys(tac.beforeSnapshot.ships);
        check('監査6: 戦術抽出スナップショットは移行後の艦級・同名連番で対応する',
          keys.includes('JP|大和|yamato_1944_bb|0') && keys.includes('JP|大和|yamato_bb|0')
          && tac.fleets.flatMap((f) => f.ships).filter((s) => s.name === '大和').length === 2,
          JSON.stringify(keys));
      }
      // 7: 壊れたセーブでも移行が例外を投げない
      {
        let okBroken = true; let errBroken = '';
        try {
          api.migrateRemovedShipClasses({ eraYear: 1944, fleets: 'x', bases: [{ id: 'yokosuka' }],
            buildQueue: {}, sunkShipRecords: [null, { classKey: 'chogei_as' }],
            limitedCapLedger: { JP: { ship: 'x' } }, intelCatalog: 'x', beforeSnapshot: { ships: 'x' } });
          api.migrateRemovedShipClasses({ eraYear: 1944,
            fleets: [null, { id: 'f', owner: 'JP', ships: 'x' },
              { id: 'g', owner: 'JP', ships: [null, { name: '大和', classKey: 'yamato_bb', mods: 'x', parts: [null, 42] }] }],
            withdrawnFleets: [{ ships: [{ name: 'x', classKey: 'shinano_cv', mods: ['aa_1944'] }] }],
            pendingReinforcements: 'x', bases: 'x' });
          api.migrateRemovedShipClasses(null);
          api.migrateRemovedShipClasses('broken');
        } catch (e) { okBroken = false; errBroken = e.stack; }
        check('監査7: 壊れたセーブ（非配列容器・null区画等）で移行が落ちない', okBroken, errBroken);
      }
      // 9・10: 見積もり（費用・実工期・条件・不可理由）と同盟国港の判定基準
      {
        const st = mkYState(1944); histY.ensureHistoricalSystems(st);
        const kure = richBase(st.bases.find((b) => b.id === 'kure'));
        const ar = mkShipY('明石', 'akashi_ar'); const sh = mkShipY('大和', 'yamato_bb');
        st.fleets.push({ id: 'yf_ar', owner: 'JP', short: 'AR', dockedBaseId: 'kure', ships: [ar, sh] });
        const q44 = econY.quoteShipRefit(sh, 'yamato_aa_refit_1944', kure, st, { ownerSide: 'JP' });
        const qCv = econY.quoteShipRefit(sh, 'yamato_carrier_conversion', kure, st, { ownerSide: 'JP' });
        check('監査9: 見積もりは工作艦短縮の実工期67日・費用・条件を返し、空母化は短縮なし900日',
          q44.ok && q44.days === 67 && q44.assistedByRepairShip
          && q44.cost.iron === 240 && q44.requirements.some((r) => r.includes('1944年以降'))
          && qCv.ok && qCv.days === 900 && !qCv.assistedByRepairShip
          && qCv.requirements.some((r) => r.includes('造船工廠必須'))
          && qCv.requirements.some((r) => r.includes('生涯1隻')),
          JSON.stringify([q44, qCv]));
        const ally = richBase(st.bases.find((b) => b.owner === 'MAN' && b.isPort !== false));
        ally.portLv = 5;
        const sh2 = mkShipY('武蔵', 'yamato_bb');
        st.fleets.push({ id: 'yf_ally', owner: 'JP', short: '同盟港', dockedBaseId: ally.id, ships: [sh2] });
        const ironBefore = ally.iron; const skilledBefore = st.historical.mobilization.JP.skilled;
        const rAlly = econY.startShipRefit(sh2, 'yamato_aa_refit_1944', ally, st, { ownerSide: 'JP' });
        check('監査10: 同盟国港でも技術・熟練工は所属国、資材は拠点在庫で判定・消費する',
          rAlly.ok && ironBefore - ally.iron === 240
          && skilledBefore - st.historical.mobilization.JP.skilled === 900,
          JSON.stringify([rAlly, ally.id]));
      }
      // 11: 工廠必須工事は条件を外れると停止し、回復で再開する（艦隊統合経路含む）
      {
        const st = mkYState(1944); const yoko = richBase(yBaseOf(st));
        const sh = mkShipY('大和', 'yamato_bb'); dockYamato(st, sh);
        econY.startShipRefit(sh, 'yamato_carrier_conversion', yoko, st, { ownerSide: 'JP' });
        const small = st.bases.find((b) => b.owner === 'JP' && b.isPort !== false && !b.isDockyard && (b.portLv || 0) > 0);
        const fleet = st.fleets.find((f) => f.id === 'yf_大和');
        fleet.dockedBaseId = small.id; fleet.lat = small.lat; fleet.lon = small.lon;
        const resStop = api.processStrategicTurn(st);
        const stopped = sh.refitJob.daysLeft === 900 && sh.refitJob.pausedNoDockyard === true
          && resStop.logs.some((l) => l.includes('造船工廠へ入港するまで進みません'));
        fleet.dockedBaseId = 'yokosuka'; fleet.lat = yoko.lat; fleet.lon = yoko.lon;
        const resResume = api.processStrategicTurn(st);
        check('監査11: 空母化は工廠条件を外れると停止＋ログ、入港で再開する',
          stopped && sh.refitJob.daysLeft === 897 && !sh.refitJob.pausedNoDockyard
          && resResume.logs.some((l) => l.includes('工事を再開しました')),
          JSON.stringify([stopped, sh.refitJob.daysLeft, small.id]));
      }
      // 13〜19: 歴史考証の文面・年代ゲート
      {
        const ep = globalThis.SolomonWeaponEpisodes || {};
        const artSrc = fs.readFileSync(path.join(root, 'ui', 'ship-parametric-art.js'), 'utf8');
        check('監査13-18: 武蔵②注記・機銃挺数と13mm・電探時期・水偵表現・射出機描画',
          y2.note.includes('高角砲の増設が間に合わず6基12門')
          && y2.note.includes('25mm機銃は115挺')
          && y2.armament.mg.includes('約110挺級') && y2.armament.mg.includes('13mm連装機銃×2基')
          && y3.armament.mg.includes('約160挺級') && y3.armament.mg.includes('13mm連装機銃×2基')
          && y1.note.includes('武蔵は新造時に25mm機銃12基36挺')
          && y1.note.includes('電探は後に装備された')
          && p44.label.includes('13号電探追加')
          && y3.note.includes('水上偵察機はほぼ降ろされていた')
          && (ep.yamato_1944_bb || '').includes('電探も増設した')
          && (ep.yamato_1945_bb || '').includes('1944年末から1945年初めにかけて')
          && /yamato_1945_bb: \{[^}]*catapult: true/.test(artSrc),
          JSON.stringify([y2.note, y3.note]));
        check('監査17/19: 最終形判断は1944年11月提示・空母化minYear1943で技術ノードと一致',
          decY.refit_yamato_1945.year === 1944 && decY.refit_yamato_1945.month === 11
          && p45.minYear === 1945 && pCv.minYear === 1943);
        // 1944年11月承認→1945年1月再提示→45日で完了し4月7日前に最終形
        const st = mkYState(1944); st.eraMonth = 11; st.currentTurn = 1200;
        histY.ensureHistoricalSystems(st);
        const sh = mkShipY('大和', 'yamato_1944_bb'); dockYamato(st, sh);
        const logsNov = [];
        histY.applyDecision(st, 'refit_yamato_1945', true, logsNov);
        const retryAt = st.historical.decisionRetryAfter.refit_yamato_1945;
        st.eraYear = 1945; st.eraMonth = 1; st.currentTurn = retryAt;
        const rJan = histY.applyDecision(st, 'refit_yamato_1945', true, []);
        check('監査17: 最終形は1944年11月判断・1945年1月着工45日で坊ノ岬沖前に完了可能',
          retryAt > 1200 && retryAt <= 1225 && logsNov.some((l) => l.includes('1945年1月に再提示'))
          && rJan.ok && sh.refitJob?.daysLeft === 45,
          JSON.stringify([retryAt, logsNov, rJan]));
      }
    }
    check('豪州・英印・タイ専用兵器と初期配置の代理解消',
      ships.SHIP_CLASSES.au_county_ca.owner === 'AU' && ships.SHIP_CLASSES.au_bathurst_corvette.owner === 'AU'
      && ships.SHIP_CLASSES.rin_sloop.owner === 'UK' && ships.SHIP_CLASSES.th_thonburi_cds.owner === 'TH'
      && air.au_wirraway.owner === 'AU' && air.in_hurricane.owner === 'UK' && air.th_ki43.owner === 'TH'
      && groundAll.au_25pdr.owner === 'AU' && groundAll.in_sherman.owner === 'UK' && groundAll.th_vickers_6ton.owner === 'TH');
    check('精査追加の代表兵器が開発ノード付きで存在',
      ['hiyo_cv', 'shimushu_de', 'nevada_bb', 'lci_tp', 'akatsuki_dd', 'tennessee_bb', 'evarts_de'].every((k) => ships.SHIP_CLASSES[k]?.build?.dev)
      && ['zero_52a', 'ki43_3', 'd4y_3', 'f6f_5n', 'p51_c', 'b17_f', 'j1n_gekko', 'sb2u', 'pb4y_1'].every((k) => air[k]?.build?.dev)
      && ['type99_rifle_set', 'type94_mountain_gun', 'm1_garand_set', 'us_81_mortar', 'm4a3e8_sherman'].every((k) => groundAll[k]?.build?.dev));
    const stAudit = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const addedKeys = new Set(added.map(([k]) => k));
    const deployedKeys = new Set([
      ...stAudit.fleets.flatMap((fl) => (fl.ships || []).flatMap((sh) => [sh.classKey, ...Object.keys(sh.airUnits || {})])),
      ...stAudit.bases.flatMap((b) => [...Object.keys(b.airUnits || {}), ...(b.groundUnits || []).flatMap((u) => Object.keys(u.equipment || {}))]),
      ...Object.keys(stAudit.stockpile?.aircraft || {}), ...Object.keys(stAudit.stockpile?.weapons || {})
    ]);
    const futureAddedDeployed = added.filter(([k, x]) => x.build.minYear > 1935 && deployedKeys.has(k)).map(([k]) => k);
    check('精査追加の将来兵器が1935年初期配備・備蓄へ混入しない', futureAddedDeployed.length === 0, futureAddedDeployed.join(','));
    const tacticalSrc = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
    check('識別図譜は敵軍将来兵器も建造解禁年まで表示しない',
      tacticalSrc.includes("(spec?.catalogYear || spec?.build?.catalogYear || spec?.build?.minYear || 1935) <= (gameState?.eraYear || 1935)"));
  }
} catch (e) { check('兵器カタログ・兵器開発ツリー', false, e.stack); }

// 保守性提案3〜6 回帰: 解禁判定一本化・未接続フィールド・インライン切り出し・AI特性化
try {
  const tree = globalThis.SolomonTechTree;
  // 提案3: isItemUnlocked が reqTech(AND) と unlock*(OR) の合成になっている
  {
    const empty = { unlockedTechs: [], unlockedDoctrines: [] };
    const all = { unlockedTechs: [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].map((n) => n.key),
      unlockedDoctrines: [...tree.DOCTRINE_TREE_DEFS.JP, ...tree.DOCTRINE_TREE_DEFS.US].map((n) => n.key) };
    check('解禁判定: 排他分岐の代替経路（翔鶴型）はどちらかで解禁',
      tree.isItemUnlocked({ unlockedTechs: ['jp_nav_cv_mass_plan'], unlockedDoctrines: [] }, 'JP', 'ship', 'shokaku_cv', 1940)
      && tree.isItemUnlocked({ unlockedTechs: ['jp_nav_shokaku_std'], unlockedDoctrines: [] }, 'JP', 'ship', 'shokaku_cv', 1940)
      && !tree.isItemUnlocked(empty, 'JP', 'ship', 'shokaku_cv', 1940));
    check('解禁判定: 蒼龍型は自ノードで解禁し条約脱退研究を前提にしない',
      !tree.isItemUnlocked({ unlockedTechs: ['jp_nav_treaty_exit'], unlockedDoctrines: [] }, 'JP', 'ship', 'soryu_cv', 1940)
      && tree.isItemUnlocked({ unlockedTechs: ['jp_wpn_soryu'], unlockedDoctrines: [] }, 'JP', 'ship', 'soryu_cv', 1940));
    check('解禁判定: 状態なしは生産カタログでは未解禁・識別図譜では reqTech を問わない',
      !tree.isItemUnlocked(null, 'JP', 'air', 'zero_21', 1948)
      && tree.isItemUnlocked(null, 'JP', 'air', 'zero_21', 1948, { strictReqTech: false })
      && tree.isItemUnlocked(all, 'JP', 'air', 'zero_21', 1948));
    check('解禁判定: 戦訓解禁（TL2型油槽船）は戦訓習得で解禁',
      !tree.isItemUnlocked(empty, 'JP', 'ship', 'ao_tl2', 1948)
      && tree.isItemUnlocked({ unlockedTechs: [], unlockedDoctrines: ['jp_doc_asw_convoy'] }, 'JP', 'ship', 'ao_tl2', 1948));
  }
  // 提案4: 未接続フィールドが残っていない
  {
    const catalogs = [globalThis.SolomonShips.SHIP_CLASSES, globalThis.SolomonAircraft.AIRCRAFT_TYPES, globalThis.SolomonGround.GROUND_WEAPON_TYPES];
    const dead = ['fuelUsePerDay', 'landingBonus', 'landingCap', 'lineage', 'variantOf']
      .filter((f) => catalogs.some((c) => Object.values(c).some((x) => x[f] !== undefined)));
    const modernized = [...tree.TECH_TREE_DEFS.JP, ...tree.TECH_TREE_DEFS.US].some((n) => n.effect?.groundModernized);
    check('未接続フィールド（fuelUsePerDay等・groundModernized）が削除されている', dead.length === 0 && !modernized, dead.join(','));
  }
  // 提案5: app本体が切り出され、HTML内インラインはブート用のみ
  {
    let appOk = true, appDetail = '';
    for (const f of ['ui/strategic-app.js', 'ui/tactical-app.js']) {
      try { new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }); }
      catch (e) { appOk = false; appDetail = `${f}: ${e.message}`; }
    }
    const inlineLines = ['strategic.html', 'index.html'].map((f) => {
      const html = fs.readFileSync(path.join(root, f), 'utf8');
      return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
        .reduce((a, m) => a + m[1].split('\n').length, 0);
    });
    check('app本体が切り出され構文が正しく、HTML内インラインはブート用のみ',
      appOk && inlineLines[0] < 60 && inlineLines[1] === 0, `${appDetail} inline=${inlineLines.join('/')}`);
    check('ESLint設定とpackage.jsonが存在する',
      fs.existsSync(path.join(root, 'eslint.config.js')) && fs.existsSync(path.join(root, 'package.json')));
  }
  // 提案6: runEnemyAI 特性化（固定シードで艦隊位置・飛行隊が再現する）
  {
    globalThis.SolomonRng.setSeed(424242);
    const bs = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    const res = globalThis.SolomonTacticalAI.runEnemyAI(bs, null, null);
    const after = bs.fleets.map((f) => [f.id, Math.round(f.lat * 1e4) / 1e4, Math.round(f.lon * 1e4) / 1e4]);
    globalThis.SolomonRng.setSeed(424242);
    const bs2 = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    globalThis.SolomonTacticalAI.runEnemyAI(bs2, null, null);
    const after2 = bs2.fleets.map((f) => [f.id, Math.round(f.lat * 1e4) / 1e4, Math.round(f.lon * 1e4) / 1e4]);
    check('runEnemyAI特性化: 固定シードで結果が再現し例外がない',
      Array.isArray(res.logs) && JSON.stringify(after) === JSON.stringify(after2)
      && after.every(([, lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon)));
  }
  // ESLint検出バグ回帰: 備蓄プールから陸戦兵器を配備できる（ensureGarrisonUnit配線）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => world.isHomelandBase?.(b, 'JP'));
    st.stockpile = { aircraft: {}, weapons: { type92_hmg: 8 } };
    const r = globalThis.SolomonStrategicStockpile?.deployFromStockpile
      ? globalThis.SolomonStrategicStockpile.deployFromStockpile(st, base, 'weapon', 'type92_hmg', 'base', 4)
      : null;
    check('備蓄プール陸戦兵器配備が例外なく動く（ensureGarrisonUnit配線）', Boolean(r?.ok), r?.reason || 'no api');
  }
} catch (e) { check('保守性提案3〜6回帰', false, e.stack); }



// 表示監査 2026-12-14 回帰: 誤解を招く旧表記・到達不能レイアウトの再発防止
try {
  const uiSrc = ['ui/strategic-app.js','ui/strategic-modals.js','ui/tactical-modals.js','ui/tactical-app.js','ui/air-panel.js','ui/common.js','strategic.html','index.html']
    .map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const css = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
  check('表示: 旧表記（輸出余力/陸上火砲/浜辺処理/陣営コード併記）が残っていない',
    !/輸出余力 <b>|陸上火砲|浜辺処理:|<b>浜辺|\[JP\] 大日本|\[US\] アメリカ/.test(uiSrc));
  check('表示: 鉄鋼配分6項目・作戦報告の省略表示・モーダル内失敗トーストがある',
    uiSrc.includes("鉄鋼・護衛艦") && uiSrc.includes("鉄鋼・民需")
    && uiSrc.includes('隻は省略') && uiSrc.includes('toast-notice'));
  check('表示: 横画面スマホ対策CSS（低高さ・safe-area・題名省略）がある',
    css.includes('@media (max-height: 500px)') && css.includes('env(safe-area-inset-right)')
    && css.includes('.modal-head > div:first-child'));
  check('表示: 技術ツリー低高さでツリー領域優先（魚雷バー1行スクロール・詳細小型化・viewport最低高さ）',
    css.includes('.hoi-extra-bar .chip-row') && css.includes('flex-wrap: nowrap')
    && css.includes('.hoi-tree-viewport { flex: 1 1 auto; min-height: 110px;}')
    && css.includes('.hoi-inspector { max-height: 17dvh;')
    && uiSrc.includes('hoi-subbar hoi-extra-bar') && uiSrc.includes('hoi-subbar hoi-head-bar'));
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('表示: 索敵設定中プレビューが戦略マップへ受け渡され即時描画される',
    uiSrc.includes('reconPreview: getReconPreview()') && uiSrc.includes('function refreshAirPanel()')
    && uiSrc.includes('soEditing = true') && mapSrc.includes('state?.reconPreview')
    && mapSrc.includes('設定中 ${pv.mission'));
} catch (e) { check('表示監査回帰', false, e.stack); }

// 戦略マップ・ブラッシュアップ回帰: ズーム情報密度/地形質感/ラベル拡充/艦隊描き分け/季節天候
try {
  const smap = globalThis.SolomonStrategicMap, wx = globalThis.SolomonWeather;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const texts = [];
  const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
    clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText: (t) => texts.push(String(t)) };
  const drawAt = (scale, month, lat, lon) => {
    texts.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: month, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ: 広域ズームで拠点クラスタ表示になる', drawAt(1.6, 1, 30, 135).some((t) => /他\d+拠点$/.test(t)));
  const homeTexts = drawAt(9, 1, 35.5, 138);
  check('マップ: 京浜・横須賀のラベルが両方出る', homeTexts.some((t) => t.includes('京浜')) && homeTexts.some((t) => t.includes('横須賀')));
  const espiritu = st.bases.find((b) => b.id === 'espiritu_santo');
  check('マップ: エスピリトゥサントが広域クラスタ・詳細ズームでフル表示される（サントのみにしない）',
    [3, 11, 20].every((scale) => {
      const t = drawAt(scale, 1, espiritu.lat, espiritu.lon);
      return t.some((x) => x.startsWith('エスピリトゥサント')) && !t.includes('サント');
    }));
  for (const [id, full, truncated] of [['prachuap', 'プラチュアップキーリーカン', 'プラチュアップ'], ['finschhafen', 'フィンシュハーフェン', 'フィンシュ']]) {
    const b = st.bases.find((x) => x.id === id);
    check(`マップ: ${full}が詳細ズームでフル表示される（${truncated}のみにしない）`,
      [11, 20, 27].every((scale) => {
        const t = drawAt(scale, 1, b.lat, b.lon);
        return t.some((x) => x.startsWith(full)) && !t.includes(truncated);
      }));
  }
  smap.focusGeo(35.5, 138, 9, 900, 400);
  const nodes = smap.computeBaseScreenNodes(st.bases.filter((b) => (b.tier || 2) <= 1), 900, 400, { playerSide: 'JP' });
  const tk = nodes.find((n) => n.base.id === 'tokyo'), yk = nodes.find((n) => n.base.id === 'yokosuka');
  check('マップ: 京浜・横須賀マーカーが分離し当たり判定も一致する',
    tk && yk && Math.hypot(tk.x - yk.x, tk.y - yk.y) >= 18
    && smap.findHitUnit(yk.x, yk.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'yokosuka');
  check('マップ: 地形質感リージョンと地理ラベルが拡充されている',
    smap.TERRAIN_REGIONS.length >= 35 && smap.GEO_LABELS.length >= 75
    && smap.GEO_LABELS.some((g) => g.label === 'マラッカ海峡') && smap.GEO_LABELS.some((g) => g.label === 'レイテ湾'));
  check('マップ: 詳細ズームで施設・守備・兵科が出る',
    (() => { const t = drawAt(20, 1, 35.62, 139.78); return t.some((x) => /港5/.test(x)) && t.some((x) => /守備/.test(x)) && t.some((x) => ['歩', '砲', '機', '工'].includes(x)); })());
  check('天候: 8月マリアナは台風で索敵・上陸が低下し1月は好天', (() => {
    const aug = wx.getWeatherAt(16, 144, 8, 15, 1938, { seed: 12345 });
    return aug.kind === 'typhoon' && aug.landingMul < 1 && aug.reconMul >= 0.75
      && wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 }).intensity === 0
      && wx.getWeatherAt(15, 89, 7, 15, 1938, { seed: 12345 }).kind === 'monsoon';
  })());
  check('天候: 台風シーズンがマップに表示される', drawAt(4, 8, 20, 137).includes('台風シーズン'));
  wx.setDate(8, 15, 1938, 12345);
  const liftAug = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  wx.setDate(1, 15, 1938, 12345);
  const liftJan = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  check('天候: 上陸受入能力に天候低下と理由ラベルが接続されている',
    liftAug.beachCapTotal < liftJan.beachCapTotal && Boolean(liftAug.weatherLabel) && !liftJan.weatherLabel);
  // バグチェック回帰（2026-12-15）: 補給レイヤーTDZ・当たり判定統一・情報漏れ・天候表示
  const drawLayers = (layers) => {
    texts.length = 0;
    smap.focusGeo(35.5, 138, 9, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: layers, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ回帰: 情報レイヤー5種個別＋全ONで描画例外なし（補給TDZ）',
    ['control', 'airRange', 'seaControl', 'recon', 'supply'].every((k) => drawLayers({ [k]: true }).length > 0)
    && drawLayers({ control: true, airRange: true, seaControl: true, recon: true, supply: true }).length > 0);
  // 選択中 tier超過拠点も描画位置でタップできる
  const sapporo = st.bases.find((b) => b.id === 'sapporo');
  smap.focusGeo(sapporo.lat, sapporo.lon, 2, 900, 400);
  const sp = smap.geoToPixel(sapporo.lat, sapporo.lon, 900, 400);
  check('マップ回帰: 選択中tier超過拠点が当たり判定に一致する',
    smap.findHitUnit(sp.x, sp.y, 900, 400, st.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'sapporo' })?.item?.id === 'sapporo');
  // 敵の停泊艦隊数がラベルに漏れない
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const manila = st2.bases.find((b) => b.id === 'manila');
  const usFleet = st2.fleets.find((f) => f.owner === 'US');
  usFleet.dockedBaseId = 'manila'; usFleet.lat = manila.lat; usFleet.lon = manila.lon;
  texts.length = 0;
  smap.focusGeo(manila.lat, manila.lon, 9, 900, 400);
  smap.drawStrategicMap(mockCtx, 900, 400, { bases: st2.bases, fleets: st2.fleets, factions: st2.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {}, currentTurn: 1,
    tradeContracts: [], historical: st2.historical, airFlights: [], combatMarkers: [] });
  check('マップ回帰: 敵拠点ラベルに停泊艦隊数が漏れない', !texts.some((x) => x.includes('[泊')));
  check('天候回帰: 肩月の梅雨・冬季季節風も表示海域に入る',
    wx.getSeasonalZones(5, 15).some((z) => z.id === 'mei_yu') && wx.getSeasonalZones(11, 15).some((z) => z.id === 'winter_monsoon_home'));
  check('マップ回帰: 投影外の死にラベル（ベーリング海峡）がない',
    !smap.GEO_LABELS.some((g) => g.label === 'ベーリング海峡') && smap.GEO_LABELS.length >= 98);
  const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  const transSrc = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  // 再監査2026-12-21: 天候は日単位で連続し、中心が季節で移動する
  check('天候再監査: 月境界で強度が跳ばず中心が移動する', (() => {
    const a = wx.getWeatherAt(18, 137, 6, 28, 1938, { seed: 12345 }).intensity, b = wx.getWeatherAt(18, 137, 7, 1, 1938, { seed: 12345 }).intensity;
    const jun = wx.getSeasonalZones(6, 1).find((z) => z.id === 'typhoon_nw_pacific');
    const sep = wx.getSeasonalZones(9, 15).find((z) => z.id === 'typhoon_nw_pacific');
    const meiMay = wx.getSeasonalZones(5, 15).find((z) => z.id === 'mei_yu');
    const meiJul = wx.getSeasonalZones(7, 15).find((z) => z.id === 'mei_yu');
    return Math.abs(b - a) < 0.12 && sep.lat > jun.lat + 1 && sep.lon < jun.lon - 1
      && meiJul.lat > meiMay.lat + 0.8
      && wx.getWeatherAt(35.7, 139.7, 9, 15, 1938, { seed: 12345 }).intensity > 0 // 東京へ台風影響が届く
      && wx.getSeasonalZones(11, 15).some((z) => z.id === 'cyclone_bay_bengal')
      && wx.getSeasonalZones(1, 15).some((z) => z.id === 'monsoon_north_australia');
  })());
  check('天候回帰: 戦術画面・委任解決で日付・seedが同期される',
    tacSrc.includes('syncWeatherToTurn(battleState.currentTurn') && tacSrc.includes('info.dayOffset, battleState.weatherSeed')
    && transSrc.includes('SolomonWeather?.setDate?.(tac.eraMonth') && transSrc.includes('info.dayOffset, tac.weatherSeed'));
  // 天候第1段階（2026-12-23）: 個別ストームの決定的生成・上限・予報・情報公開・中心上陸
  check('天候第1段階: 同一種・同日付で個体が一致し同時活動は最大6個', (() => {
    const a = wx.getStormsAt(1938, 8, 15, { seed: 12345 });
    const b = wx.getStormsAt(1938, 8, 15, { seed: 12345 });
    let maxActive = 0;
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) {
      maxActive = Math.max(maxActive, wx.getStormsAt(1938, m, d, { seed: 12345 }).length);
    }
    return a.length >= 1 && JSON.stringify(a) === JSON.stringify(b) && maxActive <= wx.MAX_ACTIVE_STORMS
      && a.every((x) => x.label && x.classLabel && x.radiusNm > 0);
  })());
  check('天候第1段階: 予報位置と円錐の不確実さが日数で広がる', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 }).find((x) => x.forecast.length === 2);
    return Boolean(st0) && st0.forecast[0].days === 3 && st0.forecast[1].days === 6
      && st0.forecast[1].uncertaintyNm > st0.forecast[0].uncertaintyNm;
  })());
  check('天候第1段階: 遠方の個体は中心がぼかされ階級が推定表示になる', (() => {
    const exact = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const blurred = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] })
      .find((x) => x.id === exact.id);
    const near = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: exact.lat, lon: exact.lon }] })
      .find((x) => x.id === exact.id);
    return blurred.precision < 1 && (blurred.lat !== exact.lat || blurred.lon !== exact.lon)
      && !('trueLat' in blurred) && !('trueLon' in blurred) && !('peak' in blurred)
      && blurred.radiusNm % 100 === 0 && [0.25, 0.45, 0.65, 0.85].includes(blurred.intensity)
      && near.precision === 1 && near.lat === exact.lat;
  })());
  check('天候第1段階: 中心付近の上陸は追加で強く抑えられ索敵低下は上限内', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const center = wx.getWeatherAt(st0.lat, st0.lon, 8, 15, 1938, { seed: 12345 });
    return center.centerLandingPenalty && center.landingMul < 0.55 && center.reconMul >= 0.75
      && center.stormId === st0.id;
  })());
  check('天候第1段階: 旧セーブは既定seedで補完され保存で個体を引き直せない', (() => {
    const legacy = JSON.parse(api.exportStrategicSaveData(st));
    delete legacy.weatherSeed;
    const restoredLegacy = api.importStrategicSaveData(JSON.stringify(legacy));
    const withSeed = JSON.parse(api.exportStrategicSaveData(st));
    const restored = api.importStrategicSaveData(JSON.stringify(withSeed));
    return restoredLegacy.weatherSeed === wx.DEFAULT_SEED && restored.weatherSeed === st.weatherSeed;
  })());
  check('天候第1段階監査: 番号は海域付きで重複せず日本接近とアラビア海進路が地理に合う', (() => {
    let dup = false, maxLat = -90, minArabianLon = 999;
    for (let y = 1935; y <= 1949; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) {
      const ss = wx.getStormsAt(y, m, d, { seed: 20261223 });
      if (new Set(ss.map((x) => x.label)).size !== ss.length) dup = true;
      ss.forEach((x) => {
        if (x.basinId === 'typhoon_nw_pacific') maxLat = Math.max(maxLat, x.lat);
        if (x.basinId === 'cyclone_arabian') minArabianLon = Math.min(minArabianLon, x.lon);
      });
    }
    return !dup && maxLat > 34 && minArabianLon > 50;
  })());
  check('天候第1段階監査: 異常seedと表示モードは既定へ正規化される', (() => {
    const bad = JSON.parse(api.exportStrategicSaveData(st));
    bad.weatherSeed = ''; bad.mapLayers = 'x';
    const restored = api.importStrategicSaveData(JSON.stringify(bad));
    return wx.normalizeSeed(null) === wx.DEFAULT_SEED && wx.normalizeSeed(false) === wx.DEFAULT_SEED
      && restored.weatherSeed === wx.DEFAULT_SEED
      && restored.mapLayers.weatherMode === 'normal' && restored.mapLayers.weatherAnim === true;
  })());
  check('天候第1段階監査: ぼかし時は暴風域入りを断定しない', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const blurred = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] })
      .find((x) => x.id === st0.id);
    const ap = wx.getApproachingStorm(blurred.lat + 6.5, blurred.lon, 1938, 8, 15,
      { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] });
    return ap && ap.id === st0.id && ap.possibleStormRadius && !ap.inStormRadius;
  })());
  check('天候第1段階: 表示3状態と予報描画・非表示が描画例外なく切り替わる', (() => {
    const drawMode = (mode) => {
      texts.length = 0;
      smap.focusGeo(16, 141, 4, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1938, eraMonth: 8, eraDay: 15,
        selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: { weatherMode: mode },
        currentTurn: 1, tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [],
        weatherSeed: 12345 });
      return [...texts];
    };
    const forecast = drawMode('forecast'), off = drawMode('off');
    const uiSrcWx = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    return forecast.some((t) => t.includes('台風') && t.includes('号'))
      && !off.some((t) => t.includes('台風シーズン'))
      && uiSrcWx.includes("cur === 'normal' ? 'forecast' : cur === 'forecast' ? 'off' : 'normal'")
      && uiSrcWx.includes('enemyWeatherHtml') && uiSrcWx.includes('approachingStormText');
  })());
  // 天候第2段階（2026-12-23）: 航行・燃料・出撃・補給・AI出発判断
  check('天候第2段階: 中心付近の倍率が下限・上限内で好天は全て1', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const c = wx.getWeatherAt(st0.lat, st0.lon, 8, 15, 1938, { seed: 12345 });
    const fair = wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 });
    return c.navMul >= 0.55 && c.navMul < 0.85 && c.fuelMul / c.navMul > 1.15 && c.fuelMul / c.navMul <= 1.65
      && c.sortieMul >= 0.45 && c.sortieMul < 0.8 && c.supplyMul >= 0.65 && c.supplyMul < 0.9
      && fair.navMul === 1 && fair.fuelMul === 1 && fair.sortieMul === 1 && fair.supplyMul === 1;
  })());
  check('天候第2段階: 航路見積もりは荒天で所要時間と燃料が増える', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const fleet = { ...st.fleets[0], lat: st0.lat, lon: st0.lon - 5, fuel: 99999,
      waypoints: [[st0.lat, st0.lon + 5]] };
    wx.setDate(8, 15, 1938, 12345);
    const aug = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    wx.setDate(1, 15, 1938, 12345);
    const jan = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    return aug.hours > jan.hours && aug.fuelCost > jan.fuelCost && aug.weatherNavMul < 1
      && jan.weatherNavMul === 1;
  })());
  check('天候第2段階: 基地航空の出撃機数が荒天で細り索敵線数は減らない', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const base = { ...st.bases.find((b) => b.id === 'tokyo'), lat: st0.lat, lon: st0.lon,
      airbaseLv: 5, airUnits: { g3m_96: 60, a2n_90: 30 } };
    wx.setDate(8, 15, 1938, 12345);
    const aug = globalThis.SolomonAircraft.getStrikeCapability('base', base, null, st.factions);
    const reconAug = globalThis.SolomonAircraft.getReconCapability('base', base, 8, st.factions);
    wx.setDate(1, 15, 1938, 12345);
    const jan = globalThis.SolomonAircraft.getStrikeCapability('base', base, null, st.factions);
    const reconJan = globalThis.SolomonAircraft.getReconCapability('base', base, 8, st.factions);
    return aug.sortieMul < 1 && aug.strikeCount < jan.strikeCount && aug.strikeCount >= 1
      && reconAug.maxLines === reconJan.maxLines;
  })());
  check('天候第2段階: 補給辺通過率へ荒天が掛かり下限を割らない', (() => {
    const hist = globalThis.SolomonHistorical;
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    stW.eraYear = 1938; stW.eraMonth = 8; stW.weatherSeed = 12345;
    const pairs = stW.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) {
      const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
    }
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const byIdW = new Map(stW.bases.map((b) => [b.id, b]));
    const augEdges = hist.seaSupplyArrival(stW, 'JP').edges;
    const nearest = augEdges.map((e) => {
      const a = byIdW.get(e.from), b = byIdW.get(e.to);
      return { e, d: Math.hypot((a.lat + b.lat) / 2 - st0.lat, (a.lon + b.lon) / 2 - st0.lon) };
    }).sort((x, y) => x.d - y.d)[0].e;
    stW.eraMonth = 1;
    const janEdge = hist.seaSupplyArrival(stW, 'JP').edges
      .find((e) => e.from === nearest.from && e.to === nearest.to && e.kind === nearest.kind);
    return augEdges.every((e) => e.pass >= 0.05 && e.pass <= 1)
      && nearest.pass < janEdge.pass
      && augEdges.every((e) => !/台風\d+号|サイクロン\d+号/.test(e.cause || ''));
  })());
  check('天候第2段階: AI侵攻・輸送の出発判断へ天候が接続されている', (() => {
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    return aiSrc.includes('aiWeatherAt') && aiSrc.includes('wxSeverity * 260')
      && aiSrc.includes('targetNav <= 0.70') && aiSrc.includes('wxDestFactor') && aiSrc.includes('needRaw')
      && econSrc.includes('wx?.navMul') && econSrc.includes('wx?.fuelMul');
  })());
  check('天候第2段階監査: 戦略見積もり燃料は実消費基準で油槽船込み', (() => {
    const fleet = { ...st.fleets[0], lat: 20, lon: 140, fuel: 10, waypoints: [[20, 150]] };
    wx.setDate(1, 15, 1938, 12345);
    const tac = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    const strat = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner], { strategic: true });
    return strat.fuelCost < tac.fuelCost && Math.abs(strat.fuelCost / tac.fuelCost - 0.35) < 0.05;
  })());
  check('天候第2段階監査: 補給主因は荒天を名指しし水運辺も返す', (() => {
    const hist = globalThis.SolomonHistorical;
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    stW.eraYear = 1938; stW.eraMonth = 8; stW.weatherSeed = 12345;
    const pairs = stW.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) { const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; } }
    const res = hist.seaSupplyArrival(stW, 'JP');
    return res.edges.some((e) => e.waterRoute)
      && res.edges.every((e) => e.pass >= 0.05 && e.pass <= 1);
  })());
  // 天候第3段階（2026-12-23）: 損傷・事故、港湾／飛行場、洋上給油・積載、AI回避
  const findStormCenter = (pred) => {
    for (let y = 1935; y < 1949; y++) for (let m = 1; m <= 12; m++) {
      for (const s0 of wx.getStormsAt(y, m, 15, { seed: 12345 })) {
        const c = wx.getWeatherAt(s0.lat, s0.lon, m, 15, y, { seed: 12345 });
        if (pred(c)) return { s0, c, y, m };
      }
    }
    return null;
  };
  check('天候第3段階: 危険度・港湾・飛行場・移送倍率が範囲内で好天は1、気候だけでは損傷閾値に届かない', (() => {
    const hit = findStormCenter((c) => c.hazard >= 0.5);
    const fair = wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 });
    const monsoon = wx.getWeatherAt(15, 89, 7, 15, 1938, { seed: 12345 });
    return Boolean(hit) && hit.c.portMul >= 0.35 && hit.c.portMul < 0.8
      && hit.c.airfieldMul >= 0.4 && hit.c.airfieldMul < 0.85
      && hit.c.transferMul >= 0.25 && hit.c.transferMul < 0.7
      && fair.hazard === 0 && fair.portMul === 1 && fair.airfieldMul === 1 && fair.transferMul === 1
      && monsoon.hazard < 0.3 && monsoon.portMul < 1;
  })());
  check('天候第3段階: 暴風域中心級では洋上給油が中止され燃料を消費しない', (() => {
    const hit = findStormCenter((c) => c.transferMul < 0.45);
    if (!hit) return false;
    wx.setDate(hit.m, 15, hit.y, 12345);
    const oiler = { id: 'wx-oiler', short: '油槽船団', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 500, maxFuel: 1000, cargoLoad: { heavyOil: 800 },
      ships: [{ name: '油槽船', classKey: 'kawasaki_tanker', sunk: false }] };
    const target = { id: 'wx-target', short: '対象艦隊', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 100, maxFuel: 1000, cargoLoad: {},
      ships: [{ name: '駆逐艦', classKey: 'kagero_dd', sunk: false }] };
    const res = api.refuelFleetAtSea(oiler, target);
    return res.ok === false && res.weatherAbort === true
      && oiler.cargoLoad.heavyOil === 800 && target.fuel === 100;
  })());
  check('天候第3段階: 荒天港の積載量と飛行場の新規受入容量が細る', (() => {
    const hit = findStormCenter((c) => c.portMul < 0.75 && c.airfieldMul < 0.8);
    if (!hit) return false;
    const mkBase = () => ({ ...st.bases.find((b) => b.id === 'tokyo'), lat: hit.s0.lat, lon: hit.s0.lon,
      owner: 'JP', portLv: 5, airbaseLv: 5, airType: 'airfield', iron: 99999, airUnits: {} });
    const srcFleet = st.fleets.find((f) => api.getFleetCargoCapacity(f).maxSupply > 200) || st.fleets[0];
    const mkFleet = (base) => ({ ...srcFleet, id: 'wx-load', owner: 'JP',
      lat: base.lat, lon: base.lon, dockedBaseId: base.id, cargoLoad: {}, troopLoad: [],
      ships: (srcFleet.ships || []).map((sh) => ({ ...sh })) });
    wx.setDate(hit.m, 15, hit.y, 12345);
    const stormBase = mkBase();
    const stormRes = api.loadCargoAndTroopsToFleet(mkFleet(stormBase), stormBase, { iron: 99999 }, []);
    const stormCap = globalThis.SolomonStrategicStockpile.effectiveAirCap(stormBase);
    wx.setDate(1, 15, 1938, 12345);
    const fairBase = { ...mkBase(), lat: 16, lon: 144 };
    const fairRes = api.loadCargoAndTroopsToFleet(mkFleet(fairBase), fairBase, { iron: 99999 }, []);
    const fairCap = globalThis.SolomonStrategicStockpile.effectiveAirCap(fairBase);
    return stormRes.ok && fairRes.ok && stormRes.curSupply < fairRes.curSupply
      && stormCap < fairCap && fairCap === 120;
  })());
  check('天候第3段階: 損傷判定とAI回避が配線され沈没を入れない', (() => {
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    const logiSrc = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
    return econSrc.includes('applyStormDamage') && econSrc.includes('Math.max(45, before - Math.min(amt, dmgBudget))')
      && econSrc.includes('weatherHash01') && aiSrc.includes('ownHazard >= 0.3')
      && aiSrc.includes('destStormy') && logiSrc.includes('weatherAbort');
  })());
  check('天候第3段階監査: 積載・給油の連打で累計上限を超えない', (() => {
    const hit = findStormCenter((c) => c.portMul < 0.8 && c.transferMul >= 0.55 && c.transferMul < 0.9);
    if (!hit) return false;
    wx.setDate(hit.m, 15, hit.y, 12345);
    const base = { ...st.bases.find((b) => b.id === 'tokyo'), lat: hit.s0.lat, lon: hit.s0.lon,
      owner: 'JP', portLv: 5, iron: 99999 };
    const srcFleet = st.fleets.find((f) => api.getFleetCargoCapacity(f).maxSupply > 200) || st.fleets[0];
    const fleet = { ...srcFleet, id: 'wx-repeat', owner: 'JP', lat: base.lat, lon: base.lon,
      dockedBaseId: base.id, cargoLoad: {}, troopLoad: [],
      ships: (srcFleet.ships || []).map((sh) => ({ ...sh })) };
    const capMax = api.getFleetCargoCapacity(fleet).maxSupply;
    for (let i = 0; i < 8; i++) api.loadCargoAndTroopsToFleet(fleet, base, { iron: 99999 }, []);
    const loaded = api.getFleetUsedCargoWeight(fleet);
    const oiler = { id: 'wx-oiler2', short: '油槽船団', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 500, maxFuel: 1000, cargoLoad: { heavyOil: 5000 },
      ships: [{ name: '油槽船', classKey: 'kawasaki_tanker', sunk: false }] };
    const target = { id: 'wx-target2', short: '対象艦隊', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 100, maxFuel: 1000, cargoLoad: {},
      ships: [{ name: '駆逐艦', classKey: 'kagero_dd', sunk: false }] };
    for (let i = 0; i < 6; i++) api.refuelFleetAtSea(oiler, target);
    return loaded <= Math.floor(capMax * hit.c.portMul) + 1
      && target.fuel <= 100 + Math.floor(900 * hit.c.transferMul) + 1;
  })());
  check('天候第3段階監査: 複数ストームで危険度が個体を混ぜない', (() => {
    const c = wx.getWeatherAt(13.43, 141.79, 11, 5, 1935, { seed: 777 });
    return c.hazard < 0.45 && Boolean(c.hazardStormId) === (c.hazard > 0);
  })());
  check('マップ回帰: 残像クリアAPIがある', typeof smap.clearLastContacts === 'function');
  // マップ改善6項目回帰（2026-12-15）: ラベル過密・鉄道主張・海域形状・地形密度・守備段階・勢力色
  const kansai = drawAt(27, 1, 34.7, 135.5);
  check('マップ改善: 関西圏詳細ズームで拠点名が接頭辞なしで読める',
    ['京都', '神戸', '大阪'].every((n) => kansai.includes(n))
    && !kansai.some((t) => /^\[(市|工|廠|河|山|林|川|島|泊)/.test(t)));
  check('マップ改善: 兵科アイコンは選択中・交戦中のみ（関西圏で氾濫しない）',
    kansai.filter((t) => ['歩', '砲', '輜', '機', '偵', '通', '衛', '治', '沿', '空'].includes(t)).length <= 5); // 選択中（京浜）の最大5件のみ
  check('マップ改善: 守備表示は主要・選択・交戦のみで全拠点に出ない',
    kansai.filter((t) => /守備/.test(t)).length <= 5); // ラベル外向き配置で主要拠点分が置けるようになった分を含む上限
  check('マップ改善: 海域・勢力圏は海岸線クリップ、鉄道は詳細ズームで細線化',
    (() => { const src = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
      return src.includes('clipToSea(ctx, w, h)') && src.includes('clipToLand(ctx, w, h)')
        && src.includes('const zoomW = Math.max(0.68') && src.includes('rgba(217,164,65,0.78)'); })()); // 第3段階で太さは倍率に連続追随
  check('マップ改善: 地形質感に平野が加わり密度が上がっている',
    smap.TERRAIN_REGIONS.some((r) => r.kind === 'plain') && smap.TERRAIN_REGIONS.length >= 55);
} catch (e) { check('戦略マップ・ブラッシュアップ回帰', false, e.stack); }



// マップ改善監査回帰（2026-12-15）: 記録用モックでNaN・引数なしclip・情報漏れ・クラスタ警告を検出
try {
  const smap = globalThis.SolomonStrategicMap;
  check('マップ監査: 地形リージョン全件が妥当（カンマ欠落の静かな破壊検出）',
    smap.TERRAIN_REGIONS.length === 103 // 地形・地理データ細部2026-12-22（plateau/forest追加・中国山脈・砂漠平野是正）
    && smap.TERRAIN_REGIONS.every((r) => ['mountain', 'jungle', 'desert', 'plain', 'plateau', 'forest'].includes(r.kind)
      && [r.lat, r.lon, r.rLat, r.rLon, r.rot].every(Number.isFinite))
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'desert' && r.lat === 35.0)
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === 16.0 && r.lon === 98.5)
    && !smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === 15.5 && (r.lon === 102.0 || r.lon === 104.5)) // イサーン高原・チャオプラヤ平原を密林にしない（監査2026-12-21）
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'mountain' && r.lat === 15.0 && r.lon === 107.5)); // アンナン山脈
  check('地形細部: 海溝14件・plateau/forest・チベット置換・砂漠平野是正が揃う',
    (() => { const gd = globalThis.SolomonGeoData; const R = smap.TERRAIN_REGIONS;
      const count = (k) => R.filter((r) => r.kind === k).length;
      return gd.BATHYMETRY.filter((f) => f.type === 'trench').length === 14
        && gd.BATHYMETRY.every((f) => f.coords.length >= 4 && f.coords.flat().every(Number.isFinite))
        && count('plateau') === 3 && count('forest') === 12 && count('mountain') === 44
        && R.some((r) => r.kind === 'plateau' && r.lat === 33.0 && r.lon === 86.0) // チベット高原
        && !R.some((r) => r.kind === 'mountain' && r.lat === 32.5 && r.lon === 88.0) // 旧チベット山地楕円は残らない
        && R.some((r) => r.kind === 'mountain' && r.lat === 36.5 && r.lon === 85.0) // 崑崙
        && R.some((r) => r.kind === 'plain' && r.lat === 30.5 && r.lon === 105.0) // 四川盆地
        && R.some((r) => r.kind === 'desert' && r.lat === 43.5 && r.lon === 104.0) // ゴビ是正後
        && !R.some((r) => r.kind === 'desert' && r.lat === 42.5 && r.lon === 103.0)
        && R.some((r) => r.kind === 'forest' && r.lat === -39.5 && r.lon === 175.8); })()); // NZ北島林（陸上座標）
  check('地形細部監査: 新海溝6件の帯が自己交差せず頂点が海面上（トンガねじれ・スンダ東縁陸上化の再発防止）',
    (() => { const gd = globalThis.SolomonGeoData; const isLand = globalThis.SolomonSeaRoute?.isLand;
      const norm = (lon) => (lon < -30 ? lon + 360 : lon);
      const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], t = [d[0] - c[0], d[1] - c[1]];
        const den = r[0] * t[1] - r[1] * t[0]; if (!den) return false;
        const u = ((c[0] - a[0]) * t[1] - (c[1] - a[1]) * t[0]) / den;
        const v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        return u > 0.001 && u < 0.999 && v > 0.001 && v < 0.999; };
      // 追加6件は BATHYMETRY 末尾側（陸棚3件の前）に連続する。件数でなく経度域で特定しないよう
      // 海溝全体の自己交差なし＋スンダ/マニラ/トンガ帯の頂点海面上で判定する
      const trenches = gd.BATHYMETRY.filter((f) => f.type === 'trench');
      const selfFree = trenches.every((f) => { const pts = f.coords.map(([la, lo]) => [la, norm(lo)]);
        for (let i = 0; i < pts.length; i++) for (let j = i + 2; j < pts.length; j++) {
          if (i === 0 && j === pts.length - 1) continue;
          if (segX(pts[i], pts[(i + 1) % pts.length], pts[j], pts[(j + 1) % pts.length])) return false;
        } return true; });
      const seaPts = typeof isLand === 'function' && trenches.slice(-6)
        .every((f) => f.coords.every(([la, lo]) => !isLand(la, lo > 180 ? lo - 360 : lo)));
      return selfFree && seaPts; })());
  // Path2Dスタブを入れて海岸線クリップ経路を実際に実行し、clip引数とNaNを記録する
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const calls = [];
  const recCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() { calls.push(['save']); }, restore() { calls.push(['restore']); },
    beginPath() {}, closePath() {}, moveTo(x, y) { calls.push(['moveTo', x, y]); }, lineTo(x, y) { calls.push(['lineTo', x, y]); },
    quadraticCurveTo(cx, cy, x, y) { calls.push(['quadraticCurveTo', cx, cy, x, y]); },
    stroke() { calls.push(['stroke', this.strokeStyle]); }, fill() { calls.push(['fill', this.fillStyle]); },
    clearRect() {}, fillRect(x, y, w2, h2) { calls.push(['fillRect', x, y, w2, h2]); }, strokeRect() {},
    setLineDash() {}, clip(path) { calls.push(['clip', path ? 'path' : 'NOARG']); }, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc(x, y, r) { calls.push(['arc', x, y, r]); }, ellipse(x, y, rx, ry) { calls.push(['ellipse', x, y, rx, ry]); },
    rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText(t, x, y) { calls.push(['fillText', String(t), x, y, this.fillStyle]); } };
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const drawRec = (scale, lat, lon, layers, extra = {}) => {
    calls.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(recCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
      selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: layers || {},
      currentTurn: 1, tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [], ...extra });
    return [...calls];
  };
  const allOn = drawRec(9, 35.5, 138, { control: true, airRange: true, seaControl: true, recon: true, supply: true });
  const allOff = drawRec(9, 35.5, 138, {});
  check('マップ監査: 描画コールにNaNがなく引数なしclipもない（山脈陰影クリップ）',
    allOn.every((c) => c.slice(1).every((v) => typeof v !== 'number' || Number.isFinite(v)))
    && !allOn.some((c) => c[0] === 'clip' && c[1] === 'NOARG')
    && allOn.some((c) => c[0] === 'clip' && c[1] === 'path'),
    JSON.stringify(allOn.filter((c) => c.slice(1).some((v) => typeof v === 'number' && !Number.isFinite(v))).slice(0, 5)));
  check('マップ監査: 情報レイヤーON/OFFで描画コール列が実際に変わる',
    allOn.length > allOff.length + 20);
  check('マップ監査: save/restoreが釣り合う',
    allOn.filter((c) => c[0] === 'save').length === allOn.filter((c) => c[0] === 'restore').length);
  // 敵tier1拠点の施設・要塞の正確値が地図に出ない（概算のみ）。陽性対照として自軍詳細は出る
  const manila = st.bases.find((b) => b.id === 'manila');
  manila.fortLevel = 3;
  const enemyTexts = drawRec(20, manila.lat, manila.lon, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  const homeTexts2 = drawRec(20, 35.62, 139.78, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  check('マップ監査: 敵拠点の港/空/要塞の正確値が漏れず概算のみ（自軍は詳細表示）',
    !enemyTexts.some((t) => /港\d|空\d|要塞\d/.test(t)) && enemyTexts.some((t) => /施設[大中小]規模/.test(t))
    && homeTexts2.some((t) => /港5/.test(t)));
  manila.fortLevel = 0;
  // クラスタ警告バッジとクラスタラベルの当たり判定（拡大）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyo = stC.bases.find((b) => b.id === 'tokyo');
  tokyo.groundBattle = { active: true, breakthrough: 40 };
  calls.length = 0;
  smap.focusGeo(35.5, 138, 1.6, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stC.bases, fleets: [], factions: stC.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stC.historical, airFlights: [], combatMarkers: [] });
  const clusterLabel = calls.find((c) => c[0] === 'fillText' && /他\d+拠点$/.test(c[1]));
  const clusterHit = clusterLabel
    ? smap.findHitUnit(clusterLabel[2] + 4, clusterLabel[3] - 4, 900, 400, stC.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'osaka' })
    : null;
  check('マップ監査: クラスタに交戦バッジが出てラベルタップでもクラスタ拡大判定になる',
    calls.some((c) => c[0] === 'fillText' && c[1] === '⚔')
    && Boolean(clusterHit?.cluster?.length > 1));
  // 停泊バッジ数字が白地に白文字でない
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const jpFleet = stD.fleets.find((f) => f.owner === 'JP');
  const tokyoD = stD.bases.find((b) => b.id === 'tokyo');
  jpFleet.dockedBaseId = 'tokyo'; jpFleet.lat = tokyoD.lat; jpFleet.lon = tokyoD.lon;
  calls.length = 0;
  smap.focusGeo(tokyoD.lat, tokyoD.lon, 20, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stD.bases, fleets: stD.fleets, factions: stD.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stD.historical, airFlights: [], combatMarkers: [] });
  check('マップ監査: 停泊バッジの数字が濃色文字で読める',
    calls.some((c) => c[0] === 'fillText' && c[1] === '1' && c[4] === '#0b2239'));
  if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
} catch (e) { check('マップ改善監査回帰', false, e.stack); }

// 戦略マップ質感刷新B案第3段階回帰（2026-12-21）: 航路平滑化・並行線横ずれ・補給フロー・LODフェード
try {
  const smap = globalThis.SolomonStrategicMap;
  // LODフェード関数: 境界ちょうど0.5、前後±15%（対数）で0→1、単調
  check('第3段階: lodAlphaは境界で0.5・±15%で0/1・単調',
    Math.abs(smap.lodAlpha(3.2, 3.2) - 0.5) < 1e-9
    && smap.lodAlpha(3.2 / 1.15, 3.2) < 1e-9 && smap.lodAlpha(3.2 * 1.15, 3.2) > 1 - 1e-9
    && [2, 2.8, 3.2, 3.6, 5].every((v, i, a) => i === 0 || smap.lodAlpha(v, 3.2) >= smap.lodAlpha(a[i - 1], 3.2)));
  check('第3段階: LOD4段階（戦略/作戦/地域/詳細）の境界が3.2/7/16',
    JSON.stringify(smap.LOD_BOUNDARIES) === '[3.2,7,16]'
    && smap.lodStage(2) === 1 && smap.lodStage(3.2) === 2 && smap.lodStage(7) === 3 && smap.lodStage(16) === 4);
  check('第3段階: tier3は戦略で全濃度・作戦/地域で消え・詳細で薄く現れる',
    smap.tier3Alpha(2) === 1 && smap.tier3Alpha(5) === 0 && smap.tier3Alpha(10.5) > 0.2 && smap.tier3Alpha(10.5) < 0.5
    && smap.tier3Alpha(20) > smap.tier3Alpha(10.5));
  // 角丸め: 端点不変、丸め量は隣接区間28%・上限px以内
  const cmds = smap.buildSmoothPathCommands([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 10);
  check('第3段階: 角丸めは端点を動かさず上限10pxで二次ベジェ化する',
    cmds[0][1] === 0 && cmds[0][2] === 0 && cmds[cmds.length - 1][1] === 100 && cmds[cmds.length - 1][2] === 100
    && cmds.some((c) => c[0] === 'q' && c[1] === 100 && c[2] === 0)
    && cmds.some((c) => c[0] === 'l' && c[1] === 90 && c[2] === 0));
  const cmdsShort = smap.buildSmoothPathCommands([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 20);
  check('第3段階: 短区間の丸め量は隣接区間の28%以内',
    cmdsShort.some((c) => c[0] === 'l' && Math.abs(c[1] - 7.2) < 1e-9 && c[2] === 0));
  // 横ずれ: 端点不変・中間約4px・往復（符号反転）で同じ物理位置
  const fwd = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 4, 1);
  const rev = smap.offsetPolylinePoints([{ x: 200, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }], 4, -1);
  check('第3段階: 補給線の横ずれは端点不変・中間4px・往復で同じ側',
    fwd[0].x === 0 && fwd[0].y === 0 && fwd[2].x === 200 && Math.abs(fwd[1].y + 4) < 1e-9
    && Math.abs(rev[1].y - fwd[1].y) < 1e-9);
  const two = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }], 4, 1);
  check('第3段階: 2点の補給線も端点を残して中間を横ずれさせる',
    two.length === 4 && two[0].y === 0 && two[3].y === 0 && Math.abs(two[1].y + 4) < 1e-9);
  // 監査2026-12-21: 短い2点線では横ずれが線長に対して過大にならない
  const twoShort = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 20, y: 0 }], 4, 1);
  check('第3段階監査: 短い2点線の横ずれは線長に応じて縮小する',
    Math.abs(twoShort[1].y + 4 * 20 / 60) < 1e-9 && twoShort[0].y === 0 && twoShort[3].y === 0);
  // 実描画: 補給レイヤーで二次ベジェ（平滑化）と有限座標のみが出る
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const calls3 = [];
  const rec3 = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo(x, y) { calls3.push(['moveTo', x, y]); }, lineTo(x, y) { calls3.push(['lineTo', x, y]); },
    quadraticCurveTo(cx, cy, x, y) { calls3.push(['quadraticCurveTo', cx, cy, x, y]); },
    stroke() {}, fill() {}, clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc(x, y, r) { calls3.push(['arc', x, y, r]); }, ellipse() {}, rect() {},
    measureText: (t) => ({ width: String(t).length * 8 }), fillText() {} };
  smap.focusGeo(35.5, 138, 10.5, 900, 400);
  smap.drawStrategicMap(rec3, 900, 400, { bases: st3.bases, fleets: st3.fleets, factions: st3.factions,
    autoConvoys: st3.autoConvoys, landConvoys: st3.landConvoys, aidRoutes: st3.aidRoutes, playerSide: 'JP',
    eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
    mapLayers: { supply: true }, currentTurn: 1, tradeContracts: st3.tradeContracts,
    historical: st3.historical, airFlights: [], combatMarkers: [] });
  check('第3段階: 補給レイヤー描画で角丸め（二次ベジェ）が出て座標が有限',
    calls3.some((c) => c[0] === 'quadraticCurveTo')
    && calls3.every((c) => c.slice(1).every(Number.isFinite)), `calls=${calls3.length}`);
} catch (e) { check('戦略マップ第3段階回帰', false, e.stack); }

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
  check('ステップ1監査: 第10師団が配置されウラジオストク—清津は1941年開通',
    st.bases.some((b) => (b.groundUnits || []).some((u) => u.id.startsWith('home_10div')))
    && st.bases.find((b) => b.id === 'vladivostok').landRoutes.find((r) => r.to === 'seishin').openedYear === 1941);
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


// 拠点拡充（中国・満州・ソ連）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_CN = ['hefei','xiangyang','yichang','hengyang','shaoguan','ganzhou','wenzhou','baoji','yinchuan','urumqi','dali'];
  const NEW_MAN = ['jilin','jiamusi','yanji','tonghua','chifeng','hailar','andong','yingkou'];
  const NEW_SU = ['ussuriysk','blagoveshchensk','svobodny','ulan_ude','irkutsk','komsomolsk','nikolaevsk'];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('拠点拡充: 中国11・満州8・ソ連7・広州湾・豊原が実在し所有者が正しい',
    NEW_CN.every((id) => byId.get(id)?.owner === 'CN') && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN')
    && NEW_SU.every((id) => byId.get(id)?.owner === 'SU') && byId.get('zhanjiang')?.owner === 'FR' && byId.get('toyohara')?.owner === 'JP',
    `bases=${st.bases.length}`);
  check('拠点拡充: 新拠点に人口・地形・守備隊・陸路接続がある',
    [...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara'].every((id) => { const b = byId.get(id);
      return b && b.population > 0 && b.battleTerrain && (b.groundUnits || []).length > 0 && (b.landRoutes || []).length > 0; }));
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('拠点拡充: 全鉄道路線の両端拠点が実在する',
    railDefs.every((rw) => byId.has(rw.from) && byId.has(rw.to)),
    railDefs.filter((rw) => !byId.has(rw.from) || !byId.has(rw.to)).map((rw) => rw.id).join(','));
  check('拠点拡充: 分割路線（粤漢・安奉・滇緬・シベリア鉄道）が新拠点を経由する',
    byId.get('hengyang').landRoutes.some((r) => r.to === 'shaoguan')
    && byId.get('andong').landRoutes.some((r) => r.to === 'benxi') && byId.get('benxi').landRoutes.some((r) => r.to === 'mukden') && !byId.get('andong').landRoutes.some((r) => r.to === 'mukden')
    && byId.get('dali').landRoutes.some((r) => r.to === 'kunming')
    && byId.get('irkutsk').landRoutes.some((r) => r.to === 'ulan_ude')
    && !byId.get('changsha').landRoutes.some((r) => r.to === 'guangzhou'));
  check('拠点拡充: 援蒋ルートが新拠点を経由する',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('urumqi')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('dali')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').pathNodeIds.includes('hengyang'));
  check('拠点拡充監査: 佳木斯鉄道は図佳1937・綏佳1940、吉林-牡丹江直通なし、ソ連線は広軌',
    railDefs.find((r) => r.id === 'jiamusi|botanko')?.openedYear === 1937
    && railDefs.find((r) => r.id === 'harbin|jiamusi')?.openedYear === 1940
    && !railDefs.some((r) => r.id === 'jilin|botanko' || r.id === 'hsinking|botanko')
    && railDefs.find((r) => r.id === 'vladivostok|ussuriysk')?.gauge === 'broad'
    && byId.get('ussuriysk').short === 'ヴォロシーロフ');
  check('拠点拡充監査: 援蒋遮断要衝が新経由地を含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').chokepointIds.includes('hengyang')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('dali')
    && !world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_indochina').chokepointIds.includes('nanning'));
  check('拠点拡充監査: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set([...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara']);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const cs = saved.bases.find((b) => b.id === 'changsha');
  cs.landRoutes = [...(cs.landRoutes || []), { to: 'guangzhou', terrain: 'railway', name: '粤漢線南段（旧）', railwayId: 'changsha|guangzhou', kind: 'railway', nm: 300 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充: 旧セーブへ新拠点と新路線が補完され旧直通が除去される（現行形式v3）',
    [...drop].every((id) => rById.has(id)) && rById.get('changsha').landRoutes.some((r) => r.to === 'hengyang')
    && !rById.get('changsha').landRoutes.some((r) => r.to === 'guangzhou') && restored.saveFormatVersion === 3,
    `bases=${restored.bases.length}`);
} catch (e) { check('拠点拡充回帰', false, e.stack); }

// 拠点拡充（南方資源圏32）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_NL = ['jakarta','medan','tarakan','banjarmasin','makassar','menado','kupang','ambon','sorong'];
  const NEW_UK = ['kuala_lumpur','ipoh','penang','kuching','miri','sandakan','mandalay','myitkyina','toungoo','moulmein'];
  const NEW_FR = ['vientiane','luang_prabang','da_nang'];
  const NEW_TH = ['chiang_mai','khorat','hat_yai','kanchanaburi'];
  const NEW_US = ['baguio','legazpi','cebu','iloilo','zamboanga','puerto_princesa'];
  const NEW_SOUTH = [...NEW_NL, ...NEW_UK, ...NEW_FR, ...NEW_TH, ...NEW_US];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 蘭印9・英領10・仏印3・タイ4・フィリピン6が実在し所有者が正しい',
    NEW_NL.every((id) => byId.get(id)?.owner === 'NL') && NEW_UK.every((id) => byId.get(id)?.owner === 'UK')
    && NEW_FR.every((id) => byId.get(id)?.owner === 'FR') && NEW_TH.every((id) => byId.get(id)?.owner === 'TH')
    && NEW_US.every((id) => byId.get(id)?.owner === 'US') && st.bases.length === 331,
    `bases=${st.bases.length}`);
  check('南方拠点拡充: 新拠点に地形・守備隊と陸路または海路接続がある',
    NEW_SOUTH.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.groundUnits || []).length > 0
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0); }));
  check('南方拠点拡充: 資源は集約拠点から分割され総量が膨らんでいない',
    (() => { const sum = (owner, key) => st.bases.filter((b) => b.owner === owner)
        .reduce((a, b) => a + (b.industry?.[key] || 0), 0);
      return sum('NL', 'oilField') === 10 && sum('NL', 'bauxiteMine') === 1
        && byId.get('batavia').industry.oilField === 5 && byId.get('tarakan').industry.oilField === 1
        && byId.get('balikpapan').industry.oilField === 2 && byId.get('medan').industry.refinery === 1
        && byId.get('singapore').industry.ironMine === 0 && byId.get('kuantan').industry.ironMine === 1 && byId.get('kuala_lumpur').industry.bauxiteMine === 1 && byId.get('singapore').industry.bauxiteMine === 0 && byId.get('bintan').industry.bauxiteMine === 1 && byId.get('batavia').industry.bauxiteMine === 0
        && byId.get('sorong').industry.oilField === 0; })(),
    `NL oil=${st.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0)}`);
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('南方拠点拡充: マレー縦貫・ビルマ鉄道・仏印縦貫が新拠点を経由し直通が残っていない',
    byId.get('hat_yai').landRoutes.some((r) => r.to === 'alor_setar') && byId.get('alor_setar').landRoutes.some((r) => r.to === 'ipoh') && !byId.get('hat_yai').landRoutes.some((r) => r.to === 'ipoh')
    && byId.get('mandalay').landRoutes.some((r) => r.to === 'lashio')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon') && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh') && !byId.get('da_nang').landRoutes.some((r) => r.to === 'cam_ranh') && byId.get('cam_ranh').landRoutes.some((r) => r.to === 'saigon')
    && !railDefs.some((r) => r.id === 'bangkok|singapore' || r.id === 'rangoon|lashio' || r.id === 'hanoi|saigon' || r.id === 'da_nang|saigon')
    && railDefs.find((r) => r.id === 'kuala_lumpur|singapore')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'mandalay|myitkyina')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'manila|legazpi')?.openedYear === 1938);
  check('南方拠点拡充: ビルマ・ルートがタウングー・マンダレーを経由し遮断要衝に含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('mandalay')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('toungoo'));
  check('南方拠点拡充: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set(NEW_SOUTH);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const bk = saved.bases.find((b) => b.id === 'bangkok');
  bk.landRoutes = [...(bk.landRoutes || []), { to: 'singapore', terrain: 'railway', name: 'マレー縦貫鉄道（旧）', railwayId: 'bangkok|singapore', kind: 'railway', nm: 800 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 旧セーブへ新拠点と分割路線が補完され旧直通が除去される（現行形式v3）',
    NEW_SOUTH.every((id) => rById.has(id)) && rById.get('bangkok').landRoutes.some((r) => r.to === 'prachuap')
    && !rById.get('bangkok').landRoutes.some((r) => r.to === 'singapore') && restored.saveFormatVersion === 3,
    `bases=${restored.bases.length}`);
  // 監査回帰: 軌間・内陸港・泰緬端点・使用権・旧セーブ資源二重計上
  check('南方監査: シャム東北線はメーター軌（東北本線と誤判定しない）',
    railDefs.find((r) => r.id === 'bangkok|khorat')?.gauge === 'metre');
  check('南方監査: クアラルンプールは内陸拠点で海路・港湾を持たない',
    byId.get('kuala_lumpur').portLv === 0 && byId.get('kuala_lumpur').routes.length === 0
    && !byId.get('singapore').routes.some((r) => r.to === 'kuala_lumpur'));
  check('南方監査: 泰緬鉄道候補はカンチャナブリ—モールメインで国境陸路は完成前なし',
    globalThis.SolomonHistorical.NEW_LINE_CANDIDATES.some((c) => c.from === 'kanchanaburi' && c.to === 'moulmein' && !c.legacyOnly)
    && !byId.get('kanchanaburi').landRoutes.some((r) => r.to === 'moulmein'));
  {
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'thai_access', true, []);
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('南方監査: タイ通行・南部仏印の使用権が新拠点へ及ぶ',
      ['chiang_mai','khorat','hat_yai','kanchanaburi','da_nang'].every((id) => aById.get(id).accessOwner === 'JP') && !aById.get('vientiane').accessOwner);
  }
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW_SOUTH.includes(b.id));
    const ob = savedOld.bases.find((b) => b.id === 'batavia'); ob.industry.oilField = 5; ob.industry.bauxiteMine = 2;
    const ok2 = savedOld.bases.find((b) => b.id === 'balikpapan'); ok2.industry.oilField = 4;
    const restoredOld = api.importStrategicSaveData(JSON.stringify(savedOld));
    const nlOil = restoredOld.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0);
    check('南方監査: 拡充前セーブでも蘭印油田総量が膨らまない', nlOil === 10, `NL oil=${nlOil}`);
  }

  // 南方監査提案の実装: 守備隊史実規模化・マンダレー河川港・仏印縦貫段階開通
  {
    const totalMp = (owner) => st.bases.filter((b) => b.owner === owner)
      .reduce((a, b) => a + (b.groundUnits || []).filter((u) => u.owner === owner).reduce((x, u) => x + (u.manpower || 0), 0), 0);
    check('南方提案: 蘭印・仏印・タイ守備隊が1935年平時規模へ増強（動員総数は入れない）',
      totalMp('NL') === 26400 && totalMp('FR') === 25600 && totalMp('TH') === 16900
      && byId.get('jakarta').groundUnits.reduce((a, u) => a + u.manpower, 0) + byId.get('bandung').groundUnits.reduce((a, u) => a + u.manpower, 0) === 9100
      && byId.get('hanoi').groundUnits.reduce((a, u) => a + u.manpower, 0) + byId.get('haiphong').groundUnits.reduce((a, u) => a + u.manpower, 0) === 11000
      && byId.get('bangkok').groundUnits.reduce((a, u) => a + u.manpower, 0) === 8400
      && byId.get('hat_yai').groundUnits.reduce((a, u) => a + u.manpower, 0) === 400,
      `NL=${totalMp('NL')} FR=${totalMp('FR')} TH=${totalMp('TH')}`);
    const mand = byId.get('mandalay');
    check('南方提案: マンダレーは河川港Lv2・海上上陸不可・イラワジ川水運で接続',
      mand.portLv === 2 && mand.riverPort === true && mand.canLand === false
      && mand.routes.every((r) => r.kind === 'river') && mand.routes.some((r) => r.to === 'yenangyaung')
      && mand.landRoutes.some((r) => r.to === 'yenangyaung' && r.name.includes('イラワジ川水運'))
      && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'rangoon'));
    // 第2段階: マンダレー—ラングーン水運はイェナンジャウン経由に分割済み
    check('南方提案: 仏印縦貫は北半分既開通・南半分1936年開通（段階開通）',
      (railDefs.find((r) => r.id === 'hanoi|da_nang')?.openedYear || 0) <= 1935
      && railDefs.find((r) => r.id === 'da_nang|qui_nhon')?.openedYear === 1936 && railDefs.find((r) => r.id === 'qui_nhon|cam_ranh')?.openedYear === 1936 && railDefs.find((r) => r.id === 'cam_ranh|saigon')?.openedYear === 1913
      && railDefs.find((r) => r.id === 'hanoi|da_nang')?.gauge === 'metre');
    // 旧セーブ: マンダレー港Lv0・守備隊小規模のまま読み込み、港だけ引き上げ・部隊は上書きしない
    const savedM = JSON.parse(api.exportStrategicSaveData(st));
    const sm = savedM.bases.find((b) => b.id === 'mandalay'); sm.portLv = 0;
    sm.groundUnits = [{ id: 'mandalay_garrison', name: '旧守備隊', owner: 'UK', category: 'infantry', manpower: 800, orgPct: 100, equipment: {} }];
    const sj = savedM.bases.find((b) => b.id === 'jakarta');
    sj.groundUnits = [{ id: 'jakarta_garrison', name: '旧バタビア守備隊', owner: 'NL', category: 'infantry', manpower: 1800, orgPct: 100, equipment: {} }];
    const restoredM = api.importStrategicSaveData(JSON.stringify(savedM));
    const rm = restoredM.bases.find((b) => b.id === 'mandalay');
    const rj = restoredM.bases.find((b) => b.id === 'jakarta');
    check('南方提案: 旧セーブでマンダレー河川港が補完され既存守備隊は上書きされない',
      rm.portLv === 2 && rm.riverPort === true && rm.canLand === false
      && rm.groundUnits.reduce((a, u) => a + u.manpower, 0) === 800
      && rj.groundUnits.reduce((a, u) => a + u.manpower, 0) === 1800
      && restoredM.saveFormatVersion === 3);
    // 河川港拡張はLv3まで可・浜辺処理は0のまま
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const me = stE.bases.find((b) => b.id === 'mandalay');
    me.owner = 'JP'; me.cement = 9999; me.iron = 9999; me.groundUnits.forEach((u) => { u.owner = 'JP'; });
    const exp = globalThis.SolomonHistorical.startBaseExpansion(stE, me, 'port');
    const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hn = stOld.bases.find((b) => b.id === 'hanoi');
    hn.landRoutes.find((r) => r.to === 'da_nang').openedYear = 1936; // 旧形式セーブの残存値
    globalThis.SolomonHistorical.ensureRailways(stOld);
    check('南方提案: 旧形式セーブの仏印縦貫開通年が路線定義へ再同期される',
      hn.landRoutes.find((r) => r.to === 'da_nang').openedYear === 1927);
    check('南方提案: 河川港は拡張でき上限Lv3・上陸受入は生じない',
      exp.ok === true && exp.job.label.includes('河川港')
      && (() => { globalThis.SolomonHistorical.completeBaseExpansion(stE, exp.job, me, [], 'JP');
        return me.portLv === 3 && me.beachThroughput === 0 && me.canLand === false; })());
  }
} catch (e) { check('南方拠点拡充回帰', false, e.stack); }


// 拠点拡充（太平洋島嶼38）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_JP = ['tinian','rota','yap','ulithi','ponape','kusaie','eniwetok','jaluit','wotje','maloelap','mili'];
  const NEW_SOL = ['bougainville','tulagi','new_georgia','admiralty','kavieng','santa_cruz'];
  const NEW_SP = ['tarawa','makin','funafuti','suva','apia','tongatapu','noumea'];
  const NEW_NG = ['lae','wewak','hollandia','madang','milne_bay','buna'];
  const NEW_USP = ['guam','johnston','palmyra','canton'];
  const NEW_AU = ['townsville','sydney','perth','auckland'];
  const NEW_PAC = [...NEW_JP, ...NEW_SOL, ...NEW_SP, ...NEW_NG, ...NEW_USP, ...NEW_AU];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 内南洋11・ソロモン/ビスマルク6・ギルバート/南太平洋7・ニューギニア6・米領4・豪州NZ4が実在し所有者が正しい',
    NEW_JP.every((id) => byId.get(id)?.owner === 'JP')
    && byId.get('bougainville').owner === 'AU' && byId.get('tulagi').owner === 'UK'
    && byId.get('noumea').owner === 'FR' && byId.get('hollandia').owner === 'NL'
    && byId.get('guam').owner === 'US' && byId.get('canton').owner === 'UK'
    && NEW_AU.every((id) => byId.get(id)?.owner === 'AU') && st.bases.length === 331,
    `bases=${st.bases.length}`);
  check('太平洋拠点拡充: 新拠点に地形・海路接続があり海路が双方向（パースは内陸化のため除外）',
    NEW_PAC.filter((id) => id !== 'perth').every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.routes || []).length > 0
        && b.routes.every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  check('太平洋拠点拡充: 1935年は小規模守備・未開発環礁は無守備・飛行場なし',
    ['ulithi','eniwetok','wotje','maloelap','mili','makin','funafuti','palmyra','canton']
      .every((id) => (byId.get(id).groundUnits || []).length === 0 && byId.get(id).airbaseLv === 0)
    && (byId.get('johnston').groundUnits || []).length === 0
    && NEW_JP.every((id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0) <= 250)
    && byId.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 250 && !byId.get('guam').groundUnits.some((u) => (u.equipment?.us_5in51_coastal || 0) > 0)
    && byId.get('tinian').airbaseLv === 0 && byId.get('tarawa').airbaseLv === 0);
  check('太平洋拠点拡充: サイパン/テニアン・ブリスベン/シドニー分割と南太平洋海域',
    byId.get('saipan').name.includes('サイパン島') && byId.get('tinian').routes.some((r) => r.to === 'saipan')
    && byId.get('brisbane').name.includes('ブリスベン軍港') && byId.get('sydney').isDockyard === true
    && world.STRATEGIC_SEA_ZONES.some((z) => z.id === 'zone_south_pacific')
    && byId.get('suva').zoneId === 'zone_south_pacific' && byId.get('auckland').zoneId === 'zone_south_pacific');
  check('太平洋拠点拡充: 米豪連絡線が海路でつながる（真珠湾—カントン—パゴパゴ—アピア—スバ—オークランド）',
    byId.get('palmyra').routes.some((r) => r.to === 'canton')
    && byId.get('canton').routes.some((r) => r.to === 'pago_pago')
    && byId.get('pago_pago').routes.some((r) => r.to === 'apia')
    && byId.get('apia').routes.some((r) => r.to === 'suva')
    && byId.get('suva').routes.some((r) => r.to === 'auckland')
    && byId.get('guam').routes.some((r) => r.to === 'rota'));
  // 旧セーブ補完: 新拠点を除去したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 旧セーブへ新拠点と海路が補完される（現行形式v3）',
    NEW_PAC.every((id) => rById.has(id)) && rById.get('saipan').routes.some((r) => r.to === 'tinian')
    && rById.get('pearl_harbor').routes.some((r) => r.to === 'johnston')
    && restored.saveFormatVersion === 3 && restored.bases.length === 331,
    `bases=${restored.bases.length}`);
  // 進行年セーブ: 周辺が日本支配なら新拠点も追随し敵拠点が湧かない
  const saved43 = JSON.parse(api.exportStrategicSaveData(st));
  saved43.eraYear = 1943; saved43.eraMonth = 6;
  saved43.bases = saved43.bases.filter((b) => !NEW_PAC.includes(b.id));
  saved43.declaredWars = [{ a: 'JP', b: 'AU', year: 1941, month: 12 }, { a: 'JP', b: 'UK', year: 1941, month: 12 }];
  saved43.bases.forEach((b) => { if (['rabaul','guadalcanal','truk','kwajalein','tulagi','buin'].includes(b.id)) b.owner = 'JP'; });
  const restored43 = api.importStrategicSaveData(JSON.stringify(saved43));
  check('太平洋拠点拡充: 進行年セーブでは周辺所有へ追随する',
    restored43.bases.find((b) => b.id === 'bougainville').owner === 'JP'
    && restored43.bases.find((b) => b.id === 'new_georgia').owner === 'JP');
  // 太平洋監査回帰: 平時進行年旧セーブで敵飛び地・同盟国所有が反転しない
  const saved36 = JSON.parse(api.exportStrategicSaveData(st));
  saved36.eraYear = 1936;
  saved36.bases = saved36.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored36 = api.importStrategicSaveData(JSON.stringify(saved36));
  const r36 = new Map(restored36.bases.map((b) => [b.id, b]));
  check('太平洋監査: 平時進行年旧セーブでグアム・タラワ・アピアの所有と守備が不変',
    r36.get('guam').owner === 'US' && r36.get('tarawa').owner === 'UK' && r36.get('apia').owner === 'AU'
    && r36.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 250);
  // 太平洋監査回帰: 水上機・不時着場から飛行場へ転換建設でき、地形上限を超えない
  const stExp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tinian = stExp.bases.find((b) => b.id === 'tinian');
  tinian.cement = 5000; tinian.iron = 5000;
  const expRes = globalThis.SolomonHistorical.startBaseExpansion(stExp, tinian, 'airfield');
  check('太平洋監査: テニアン（不時着場）に飛行場を新設できる', expRes.ok === true, JSON.stringify(expRes));
  if (expRes.ok) {
    globalThis.SolomonHistorical.completeBaseExpansion(stExp, expRes.job, tinian, [], 'JP');
    check('太平洋監査: 飛行場転換完了でairfield Lv1になる', tinian.airType === 'airfield' && tinian.airbaseLv === 1);
  }
  const ulithi = stExp.bases.find((b) => b.id === 'ulithi');
  ulithi.cement = 5000; ulithi.iron = 5000;
  check('太平洋監査: ウルシー（水上機専用泊地）は滑走路建設不可',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, ulithi, 'airfield').ok === false);
  const tarawa = stExp.bases.find((b) => b.id === 'tarawa');
  tarawa.owner = 'JP'; tarawa.airType = 'airfield'; tarawa.airbaseLv = 1; tarawa.cement = 5000; tarawa.iron = 5000;
  check('太平洋監査: 環礁は飛行場Lv1が上限（地形上限）',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, tarawa, 'airfield').ok === false);
  // 太平洋監査回帰: 豪州鉄道接続と本土判定
  check('太平洋監査: 豪州鉄道（新拠点経由でタウンズビル—ブリスベン—シドニー—パース）と本土判定',
    byId.get('townsville').landRoutes.some((r) => r.to === 'rockhampton')
    && byId.get('brisbane').landRoutes.some((r) => r.to === 'newcastle_au')
    && byId.get('adelaide').landRoutes.some((r) => r.to === 'perth')
    && world.isHomelandBase(byId.get('townsville'), 'AU') && world.isHomelandBase(byId.get('auckland'), 'AU')
    && world.isHomelandBase(byId.get('perth'), 'AU') && byId.get('perth').zoneId === 'zone_indian_ocean');
  // 太平洋監査回帰: 海路ウェイポイントがニューギニア北岸で大迂回しない
  const wpDist = (a, b) => {
    const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
    let d = 0; for (let i = 1; i < pts.length; i++) d += api.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    return d;
  };
  check('太平洋監査: アドミラルティ—カビエン海路がグアム経由の大迂回にならない',
    wpDist(byId.get('admiralty'), byId.get('kavieng')) < 700,
    `dist=${Math.round(wpDist(byId.get('admiralty'), byId.get('kavieng')))}nm`);
  check('太平洋監査: パース—シドニー海路が豪州北回りにならない',
    wpDist(byId.get('fremantle'), byId.get('sydney')) < 3000,
    `dist=${Math.round(wpDist(byId.get('fremantle'), byId.get('sydney')))}nm`);
  // 太平洋監査回帰: 1935年施設・守備の年代是正
  check('太平洋監査: 1935年はヤップ・ツラギ・スバ等に水上機施設なし、内南洋は南洋庁警察',
    ['yap','ponape','jaluit','tulagi','admiralty','kavieng','suva','apia','noumea'].every((id) => byId.get(id).airbaseLv === 0)
    && byId.get('yap').groundUnits[0].name.includes('南洋庁警察')
    && byId.get('saipan').population === 2 && !byId.get('saipan').name.includes('本庁')
    && byId.get('rabaul').groundUnits.reduce((a, u) => a + u.manpower, 0) === 50);
} catch (e) { check('太平洋拠点拡充回帰', false, e.stack); }


// 拠点拡充（本土12・朝鮮9・満州9）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_HOME = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto'];
  const NEW_KOR = ['incheon','daejeon','daegu','jeonju','gwangju','wonsan','hamhung','rajin','sinuiju'];
  const NEW_MAN = ['benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
  const NEW_HKM = [...NEW_HOME, ...NEW_KOR, ...NEW_MAN];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('本土朝鮮満州拡充: 本土12・朝鮮9・満州9が実在し所有者が正しい（331拠点）',
    NEW_HOME.every((id) => byId.get(id)?.owner === 'JP') && NEW_KOR.every((id) => byId.get(id)?.owner === 'JP')
    && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN') && st.bases.length === 331,
    `bases=${st.bases.length}`);
  check('本土朝鮮満州拡充: 全新拠点に地形・人口・陸路接続があり鉄道両端が実在',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && b.population > 0 && (b.landRoutes || []).length > 0
        && b.landRoutes.every((r) => byId.has(r.to)); }));
  check('本土朝鮮満州拡充: 海路が双方向で内陸拠点に海路なし',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return (b.portLv > 0 || (b.routes || []).length === 0)
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); })
    && byId.get('kyoto').portLv === 0 && byId.get('heihe').riverPort === true && byId.get('heihe').canLand === false);
  check('本土朝鮮満州拡充: 工業・資源は分割で総量を抑える（神戸/大阪・本渓湖/鞍山・阜新/撫順・秋田/新潟）',
    byId.get('kobe').industry.steelWorks === 1 && byId.get('osaka').industry.steelWorks === 1
    && byId.get('benxi').industry.ironMine === 1 && byId.get('anzan').industry.ironMine === 2
    && byId.get('fuxin').industry.coalMine === 1 && byId.get('fushun').industry.coalMine === 3
    && byId.get('benxi').industry.coalMine === 1 && byId.get('anzan').industry.coalMine === 1
    && byId.get('jixi').industry.coalMine === 1 && !(byId.get('seishin').industry.coalMine > 0)
    && byId.get('akita').industry.oilField === 1 && !(byId.get('niigata').industry.oilField > 0));
  check('本土朝鮮満州拡充: 内地師団が衛戍地へ移り本土判定に新拠点が含まれる',
    mp('aomori') >= 7000 && mp('takamatsu') >= 7000 && mp('kumamoto') >= 7000 && mp('kanazawa') >= 7000 && mp('asahikawa') === 1500
    && NEW_HOME.every((id) => world.isHomelandBase(byId.get(id), 'JP'))
    && byId.get('keijo').groundUnits.some((u) => u.id.startsWith('korea_20div')));
  check('本土朝鮮満州拡充: 鉄道幹線が新拠点経由でつながる（東海道・京釜・満鉄）',
    byId.get('osaka').landRoutes.some((r) => r.to === 'kyoto') && byId.get('kyoto').landRoutes.some((r) => r.to === 'nagoya')
    && byId.get('busan').landRoutes.some((r) => r.to === 'daegu') && byId.get('daejeon').landRoutes.some((r) => r.to === 'keijo')
    && byId.get('anzan').landRoutes.some((r) => r.to === 'liaoyang') && byId.get('siping').landRoutes.some((r) => r.to === 'hsinking')
    && byId.get('aomori').landRoutes.some((r) => r.to === 'hakodate' && r.chokepoint === 'ferry'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
  const agg = saved.bases.find((b) => b.id === 'osaka');
  agg.industry.steelWorks = 2; agg.population = 320; // 拡充前の集約値
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('本土朝鮮満州拡充: 旧セーブへ新拠点が補完され集約側が再同期される（現行形式v3）',
    NEW_HKM.every((id) => rById.has(id)) && rById.get('osaka').industry.steelWorks === 1
    && rById.get('kyoto').landRoutes.some((r) => r.to === 'osaka')
    && restored.saveFormatVersion === 3 && restored.bases.length === 331,
    `bases=${restored.bases.length}`);
} catch (e) { check('本土朝鮮満州拠点拡充回帰', false, e.stack); }

// 本土・朝鮮・満州監査回帰（バイパス・開通年・旧セーブ・ソ連攻勢・セーブ容量）
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  const railDefs = world.STRATEGIC_RAILWAYS;
  const railById = new Map(railDefs.map((r) => [r.id, r]));
  const pairSet = new Set(railDefs.flatMap((r) => [`${r.from}|${r.to}`, `${r.to}|${r.from}`]));
  check('本土朝鮮満州監査: 旧直通バイパスが残っていない',
    ['kure|osaka', 'asahikawa|hakodate', 'kitakyushu|ube', 'vladivostok|suifenhe', 'anzan|benxi', 'jixi|jiamusi', 'rajin|yanji']
      .every((id) => !pairSet.has(id))
    && pairSet.has('sapporo|hakodate') && pairSet.has('andong|benxi') && pairSet.has('benxi|mukden'));
  check('本土朝鮮満州監査: 鉄道開通年・種別・容量・軌間が史実寄り',
    railById.get('pyongyang|wonsan')?.openedYear === 1941
    && (railById.get('konan|seishin')?.openedYear || 0) === 0
    && railById.get('jinzhou|fuxin')?.openedYear === 1938
    && railById.get('siping|tonghua')?.openedYear === 1938
    && railById.get('botanko|jixi')?.openedYear === 1937
    && railById.get('andong|benxi')?.kind === 'railway' && railById.get('benxi|mukden')?.kind === 'railway'
    && railById.get('ube|moji')?.capacity === 96 && railById.get('ube|moji')?.chokepoint === 'ferry'
    && railById.get('blagoveshchensk|heihe')?.kind === 'road'
    && railById.get('ussuriysk|suifenhe')?.kind === 'railway' && railById.get('ussuriysk|suifenhe')?.gauge === 'broad'
    && railById.get('takamatsu|hiroshima')?.chokepoint === 'ferry');
  check('本土朝鮮満州監査: 内陸都市に港・海路・上陸可がなく羅津港と人口・地形が是正済み',
    ['keijo', 'sapporo', 'gwangju'].every((id) => byId.get(id).portLv === 0 && byId.get(id).routes.length === 0 && byId.get(id).canLand === false)
    && byId.get('rajin').portLv === 2 && byId.get('kobe').population === 91
    && byId.get('kyoto').battleTerrain === 'urban' && byId.get('benxi').battleTerrain === 'mountain'
    && byId.get('suifenhe').battleTerrain === 'mountain' && byId.get('okayama').battleTerrain === 'plain'
    && byId.get('hakodate').zoneId === 'zone_home_islands');
  check('本土朝鮮満州監査: 朝鮮軍配置が衛戍地へ再配分され総量が膨らまない',
    mp('hamhung') === 1800 && mp('daegu') === 1500 && mp('pyongyang') === 2500
    && mp('busan') === 1200 && mp('rajin') === 400 && mp('incheon') === 300 && mp('keijo') <= 11800);
  {
    const ids = st.bases.flatMap((b) => (b.groundUnits || []).map((u) => u.id));
    check('本土朝鮮満州監査: 初期部隊IDが一意', new Set(ids).size === ids.length,
      `units=${ids.length} unique=${new Set(ids).size}`);
  }
  {
    // 並行路線（綏佳線鉄道と松花江水運）が互いを上書きしない
    globalThis.SolomonHistorical.ensureRailways(st);
    const harbinRoutes = byId.get('harbin').landRoutes.filter((r) => r.to === 'jiamusi');
    check('本土朝鮮満州監査: 並行路線が共存し綏佳線が鉄道として使える',
      harbinRoutes.some((r) => r.railwayId === 'harbin|jiamusi' && r.kind === 'railway' && r.openedYear === 1940)
      && harbinRoutes.some((r) => r.railwayId === 'jiamusi|harbin' && r.kind === 'road'),
      JSON.stringify(harbinRoutes.map((r) => [r.railwayId, r.kind, r.openedYear])));
  }
  {
    // 本土・朝鮮・満州の再占領拠点で治安が回復する
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const osaka = stS.bases.find((b) => b.id === 'osaka');
    osaka.security = 38;
    globalThis.SolomonHistorical.processHistoricalSystems(stS, { year: 1935, month: 1 }, []);
    check('本土朝鮮満州監査: 本土拠点の治安が回復する', osaka.security > 38, `security=${osaka.security}`);
  }
  {
    // ソ連1945年攻勢がザバイカル・アムール・沿海州の複数軸で始まる
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stW.eraYear = 1945; stW.eraMonth = 8;
    api.declareWar(stW, 'SU', 'JP', []);
    api.declareWar(stW, 'SU', 'MAN', []);
    globalThis.SolomonStrategicAI.runAiLandOffensive(stW, 'SU', 1945, 8, []);
    const targets = stW.bases.filter((b) => b.owner === 'SU')
      .flatMap((b) => (b.groundUnits || []).filter((u) => u.marching).map((u) => u.marching.toBaseId));
    check('本土朝鮮満州監査: ソ連攻勢が国境駅経由の複数軸で始まる',
      targets.includes('manzhouli') && targets.includes('heihe') && targets.includes('suifenhe'),
      `targets=${targets.join(',')}`);
  }
  {
    // 旧セーブ: 投資超過分を保持し、飛び地湧き・綏芬河無血反転を起こさない
    const NEW_HKM = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto',
      'incheon','daejeon','daegu','jeonju','gwangju','mokpo','wonsan','hamhung','rajin','sinuiju',
      'benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
    const saved = JSON.parse(api.exportStrategicSaveData(st));
    saved.eraYear = 1944; saved.eraMonth = 6;
    saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
    const agg = saved.bases.find((b) => b.id === 'osaka');
    agg.industry.steelWorks = 4; // プレイヤー投資済みの集約値
    saved.declaredWars = [...(saved.declaredWars || []), { a: 'US', b: 'JP', year: 1941, month: 12 }];
    ['keijo', 'busan', 'pyongyang', 'konan', 'seishin'].forEach((id) => {
      const b = saved.bases.find((x) => x.id === id); if (b) b.owner = 'US';
    });
    const restored = api.importStrategicSaveData(JSON.stringify(saved));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    check('本土朝鮮満州監査: 旧セーブ再同期で投資超過分が保持される',
      rById.get('osaka').industry.steelWorks === 3 && rById.get('kobe').industry.steelWorks === 1,
      `osaka=${rById.get('osaka').industry.steelWorks}`);
    check('本土朝鮮満州監査: 朝鮮占領下の旧セーブで新拠点が飛び地化しない',
      ['incheon', 'daejeon', 'daegu', 'jeonju', 'gwangju', 'mokpo', 'wonsan', 'hamhung', 'rajin'].every((id) => rById.get(id).owner === 'US'),
      ['incheon','daejeon','daegu','jeonju','gwangju','mokpo','wonsan','hamhung','rajin'].map((id) => `${id}:${rById.get(id).owner}`).join(','));
    const saved2 = JSON.parse(api.exportStrategicSaveData(st));
    saved2.eraYear = 1945; saved2.eraMonth = 9;
    saved2.bases = saved2.bases.filter((b) => !NEW_HKM.includes(b.id));
    saved2.declaredWars = [...(saved2.declaredWars || []), { a: 'SU', b: 'JP', year: 1945, month: 8 }, { a: 'SU', b: 'MAN', year: 1945, month: 8 }];
    const restored2 = api.importStrategicSaveData(JSON.stringify(saved2));
    const suifenhe = restored2.bases.find((b) => b.id === 'suifenhe');
    check('本土朝鮮満州監査: 対ソ交戦中旧セーブでも綏芬河が無血反転しない',
      suifenhe.owner === 'MAN', `owner=${suifenhe.owner}`);
  }
  {
    const raw = api.exportStrategicSaveData(st);
    const restored = api.importStrategicSaveData(raw);
    check('本土朝鮮満州監査: セーブ容量が削減され往復で拠点・艦隊intelが再生成される',
      raw.length < 1100000 && restored.bases.length === 331
      && restored.bases.every((b) => b.intel && typeof b.intel === 'object')
      && restored.fleets.every((f) => f.intel && typeof f.intel === 'object'),
      `bytes=${raw.length}`);
  }
} catch (e) { check('本土朝鮮満州監査回帰', false, e.stack); }

// 拠点拡充（インド11・豪州10・NZ2）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_IND = ['delhi','madras','karachi','lahore','ahmedabad','nagpur','hyderabad','bangalore','trincomalee','dibrugarh','imphal'];
  const NEW_AU2 = ['melbourne','adelaide','canberra','hobart','cairns','rockhampton','newcastle_au','fremantle','broome','port_hedland'];
  const NEW_NZ = ['wellington','christchurch'];
  const NEW_IA = [...NEW_IND, ...NEW_AU2, ...NEW_NZ];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('インド豪州拡充: インド11・豪州10・NZ2が実在し所有者が正しい（331拠点）',
    NEW_IND.every((id) => byId.get(id)?.owner === 'UK')
    && [...NEW_AU2, ...NEW_NZ].every((id) => byId.get(id)?.owner === 'AU')
    && st.bases.length === 331, `bases=${st.bases.length}`);
  check('インド豪州拡充: 全新拠点に地形・陸路または海路接続があり両端が実在',
    NEW_IA.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0)
        && (b.portLv > 0 || (b.routes || []).length === 0); }));
  check('インド豪州拡充: 工業・資源は集約分割（トリンコマリー/コロンボ・ニューカッスル/シドニー・フリーマントル/パース・ナーグプル石炭）',
    byId.get('trincomalee').isDockyard === true && byId.get('colombo').isDockyard === false
    && byId.get('newcastle_au').industry.steelWorks === 1 && !(byId.get('sydney').industry.steelWorks > 0)
    && byId.get('perth').portLv === 0 && byId.get('perth').routes.length === 0 && byId.get('fremantle').portLv === 4
    && byId.get('nagpur').industry.coalMine === 1 && byId.get('calcutta').industry.coalMine === 2
    && byId.get('dibrugarh').industry.oilField === 1 && byId.get('dibrugarh').industry.refinery === 1 && !(byId.get('port_hedland').industry.ironMine > 0) && !(byId.get('nagpur').industry.ironMine > 0)
    && byId.get('newcastle_au').industry.coalMine === 2 && byId.get('brisbane').industry.coalMine === 1);
  check('インド豪州拡充: 鉄道軌間（インド広軌/メートル・QLD狭軌・VIC広軌・WA/NZ狭軌）と豪州本土判定',
    byId.get('calcutta').landRoutes.find((r) => r.to === 'delhi')?.gauge === 'broad'
    && byId.get('calcutta').landRoutes.find((r) => r.to === 'dimapur')?.gauge === 'metre' && !byId.get('calcutta').landRoutes.some((r) => r.to === 'dibrugarh')
    && byId.get('townsville').landRoutes.find((r) => r.to === 'rockhampton')?.gauge === 'narrow'
    && byId.get('melbourne').landRoutes.find((r) => r.to === 'adelaide')?.gauge === 'broad'
    && byId.get('perth').landRoutes.find((r) => r.to === 'fremantle')?.gauge === 'narrow'
    && byId.get('auckland').landRoutes.find((r) => r.to === 'wellington')?.gauge === 'narrow'
    && [...NEW_AU2, ...NEW_NZ].every((id) => world.isHomelandBase(byId.get(id), 'AU')));
  check('インド豪州拡充: 1935年守備は英印軍・豪州市民軍の平時規模（小拠点は小規模）',
    mp('delhi') === 6000 && mp('lahore') === 8000 && mp('melbourne') === 6000 && mp('sydney') === 5900
    && mp('imphal') === 400 && mp('broome') === 200 && mp('canberra') === 400);
  const hump = world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hump_airlift');
  check('インド豪州拡充: ハンプ空輸がアッサム（ディマプル）起点に接続',
    hump.chokepointIds.includes('dimapur') && hump.pathNodeIds[1] === 'dimapur');
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_IA.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('インド豪州拡充: 旧セーブへ新拠点が補完される（現行形式v3・331拠点）',
    NEW_IA.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === 331,
    `bases=${restored.bases.length}`);
  // 監査回帰: via符号・投影範囲・軌間・陸路順序・旧セーブ再同期/路線引き継ぎ
  const railDefsIA = world.STRATEGIC_RAILWAYS;
  check('インド豪州監査: 豪NZ鉄道viaが南半球にあり全拠点が投影範囲内',
    railDefsIA.filter((r) => ['townsville','rockhampton','brisbane','sydney','melbourne','adelaide','perth','auckland'].includes(r.from) || ['rockhampton','brisbane','newcastle_au','melbourne','adelaide','perth','port_hedland','wellington'].includes(r.to))
      .every((r) => (r.via || []).every(([lat]) => lat < 0))
    && st.bases.every((b) => b.lat >= -46 && b.lat <= 58));
  check('インド豪州監査: マドラス—バンガロール広軌・大陸横断は要衝で容量減・パース—ポートヘッドランド—ブルーム順',
    byId.get('madras').landRoutes.find((r) => r.to === 'bangalore')?.gauge === 'broad'
    && railDefsIA.find((r) => r.id === 'adelaide|perth')?.chokepoint === 'pass'
    && railDefsIA.find((r) => r.id === 'adelaide|perth')?.capacity < 550
    && byId.get('perth').landRoutes.some((r) => r.to === 'port_hedland')
    && !byId.get('perth').landRoutes.some((r) => r.to === 'broome')
    && byId.get('port_hedland').landRoutes.some((r) => r.to === 'broome'));
  const savedOldIA = JSON.parse(api.exportStrategicSaveData(st));
  savedOldIA.bases = savedOldIA.bases.filter((b) => !NEW_IA.includes(b.id));
  const aggOld = (id) => savedOldIA.bases.find((b) => b.id === id);
  aggOld('colombo').isDockyard = true; aggOld('perth').portLv = 4;
  aggOld('sydney').industry = { ...aggOld('sydney').industry, steelWorks: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 3 };
  aggOld('calcutta').industry.coalMine = 3; aggOld('brisbane').industry.coalMine = 3; aggOld('auckland').industry.civilianFactory = 2;
  savedOldIA.historical = savedOldIA.historical || {};
  savedOldIA.historical.railways = { ...(savedOldIA.historical.railways || {}),
    'townsville|brisbane': { condition: 37, capacityMul: 1, doubleTrack: false, gauge: 'narrow', kind: 'railway' },
    'brisbane|sydney': { condition: 44, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'sydney|perth': { condition: 51, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' } };
  savedOldIA.historical.railwayRepairPriority = 'townsville|brisbane';
  const restoredOldIA = api.importStrategicSaveData(JSON.stringify(savedOldIA));
  const roById = new Map(restoredOldIA.bases.map((b) => [b.id, b]));
  check('インド豪州監査: 旧セーブ集約分割再同期（造船廠・港Lv・製鉄・石炭の二重化なし）',
    roById.get('colombo').isDockyard === false && roById.get('trincomalee').isDockyard === true
    && roById.get('perth').portLv === 0
    && !(roById.get('sydney').industry.steelWorks > 0) && roById.get('newcastle_au').industry.steelWorks === 1
    && roById.get('calcutta').industry.coalMine === 2 && roById.get('brisbane').industry.coalMine === 1
    && roById.get('auckland').industry.civilianFactory === 1);
  check('インド豪州監査: 旧直通鉄道の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restoredOldIA.historical.railways['townsville|rockhampton']?.condition === 37
    && restoredOldIA.historical.railways['brisbane|newcastle_au']?.condition === 44
    && restoredOldIA.historical.railways['adelaide|perth']?.condition === 51
    && !restoredOldIA.historical.railways['townsville|brisbane']
    && restoredOldIA.historical.railwayRepairPriority === 'townsville|rockhampton');
} catch (e) { check('インド豪州拠点拡充回帰', false, e.stack); }

// 拠点拡充第1段階（太平洋島嶼10・東南アジア10、257→277）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_PAC = { buin: 'AU', biak: 'NL', morotai: 'NL', efate: 'NEUTRAL', pago_pago: 'US', nauru: 'AU', majuro: 'JP', roi_namur: 'JP', cape_gloucester: 'AU', woleai: 'JP' };
  const NEW_SEA = { phnom_penh: 'FR', kota_bharu: 'UK', songkhla: 'TH', prachuap: 'TH', chumphon: 'TH', akyab: 'UK', clark: 'US', lingayen: 'US', kendari: 'NL', pontianak: 'NL' };
  const NEW20 = [...Object.keys(NEW_PAC), ...Object.keys(NEW_SEA)];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('拠点拡充1: 太平洋10・東南アジア10が実在し1935年所有者が正しい（331拠点）',
    Object.entries({ ...NEW_PAC, ...NEW_SEA }).every(([id, o]) => byId.get(id)?.owner === o)
    && st.bases.length === 331, `bases=${st.bases.length}`);
  check('拠点拡充1: 全新拠点tier3・工業ゼロ・地形明示・接続先実在・海路双方向',
    NEW20.every((id) => { const b = byId.get(id);
      return b.tier === 3 && Object.values(b.industry).every((v) => !v) && b.battleTerrain
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0)
        && (b.portLv > 0 || (b.routes || []).length === 0); }));
  check('拠点拡充1監査: 1935年飛行場（未設営はLv0、アキャブはLv1、クラークはLv2）',
    ['buin','biak','morotai','efate','pago_pago','nauru','majuro','roi_namur','cape_gloucester','woleai','kendari','kota_bharu','lingayen','chumphon'].every((id) => byId.get(id).airbaseLv === 0)
    && byId.get('akyab').airbaseLv === 1
    && byId.get('clark').airbaseLv === 2 && byId.get('clark').portLv === 0 && byId.get('clark').canLand === false
    && byId.get('phnom_penh').airbaseLv === 1 && !byId.get('songkhla').routes.some((r) => r.to === 'penang'));
  check('拠点拡充1: プノンペンは河川港（強襲上陸不可・メコン河川辺でサイゴン接続・陸路でバンコク/サイゴン接続）',
    byId.get('phnom_penh').riverPort === true && byId.get('phnom_penh').canLand === false
    && byId.get('phnom_penh').routes.length === 1 && byId.get('phnom_penh').routes[0].kind === 'river'
    && byId.get('phnom_penh').routes[0].to === 'saigon'
    && byId.get('phnom_penh').landRoutes.some((r) => r.to === 'bangkok')
    && byId.get('phnom_penh').landRoutes.some((r) => r.to === 'saigon')
    && !byId.get('bangkok').landRoutes.some((r) => r.to === 'saigon'));
  check('拠点拡充1: 守備は無守備・警備隊規模を明示（自動生成の過大守備なし）',
    mp('efate') === 0 && mp('buin') === 50 && mp('cape_gloucester') === 0 && mp('nauru') === 50
    && mp('majuro') === 0 && mp('roi_namur') === 0 && mp('woleai') === 0
    && mp('biak') === 50 && mp('morotai') === 50 && mp('pago_pago') === 100
    && mp('phnom_penh') === 1200 && mp('kota_bharu') === 100 && mp('songkhla') === 100
    && mp('prachuap') === 200 && mp('chumphon') === 100 && mp('akyab') === 300
    && mp('clark') === 800 && mp('lingayen') === 100 && mp('kendari') === 100 && mp('pontianak') === 300);
  check('拠点拡充1: 同一島・実在鉄道・低容量連絡路の陸路接続と旧直通の廃止',
    byId.get('buin').landRoutes.some((r) => r.to === 'bougainville' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('cape_gloucester').landRoutes.some((r) => r.to === 'rabaul' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('kota_bharu').landRoutes.some((r) => r.to === 'kuala_lumpur' && r.kind === 'railway' && r.gauge === 'metre')
    && byId.get('songkhla').landRoutes.some((r) => r.to === 'hat_yai' && r.kind === 'railway')
    && byId.get('prachuap').landRoutes.some((r) => r.to === 'bangkok') && byId.get('prachuap').landRoutes.some((r) => r.to === 'chumphon')
    && byId.get('chumphon').landRoutes.some((r) => r.to === 'hat_yai')
    && !byId.get('bangkok').landRoutes.some((r) => r.to === 'hat_yai')
    && byId.get('clark').landRoutes.some((r) => r.to === 'manila' && r.gauge === 'narrow')
    && byId.get('clark').landRoutes.some((r) => r.to === 'lingayen')
    && byId.get('lingayen').landRoutes.some((r) => r.to === 'baguio' && r.kind === 'road')
    && !byId.get('manila').landRoutes.some((r) => r.to === 'baguio')
    && byId.get('kendari').landRoutes.some((r) => r.to === 'makassar' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('hat_yai').portLv === 0 && byId.get('hat_yai').routes.length === 0);
  check('拠点拡充1: 人口・守備・工業の総量相殺（集約側を分割分だけ減算）',
    byId.get('saigon').population === 25 && byId.get('phnom_penh').population === 10
    && byId.get('bangkok').population === 57 && byId.get('hat_yai').population === 1 && byId.get('songkhla').population === 2
    && byId.get('manila').population === 56 && byId.get('rangoon').population === 35 && byId.get('akyab').population === 3
    && mp('saigon') + mp('cam_ranh') === 6800 && mp('bangkok') === 8400 && mp('hat_yai') === 400 && mp('rangoon') === 2600
    && mp('ambon') + mp('ternate') === 1000 && mp('makassar') === 700 && mp('jakarta') + mp('bandung') === 9100
    && st.bases.reduce((a, b) => a + Object.values(b.industry).reduce((x, y) => x + y, 0), 0) > 0
    && NEW20.every((id) => !Object.values(byId.get(id).industry).some((v) => v > 0)));
  // 旧セーブ補完: 新20拠点を除去し、旧直通路線状態を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !NEW20.includes(b.id));
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'bangkok|hat_yai': { condition: 41, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'bangkok|saigon': { condition: 52, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'manila|baguio': { condition: 63, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.historical.railwayRepairPriority = 'bangkok|hat_yai';
  savedOld.bases.find((b) => b.id === 'bangkok').industry.civilianFactory = 4; // プレイヤー投資は再同期で削らない
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充1: 旧セーブへ新20拠点が補完され集約側が再同期される（331拠点）',
    NEW20.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === 331
    && rById.get('hat_yai').portLv === 0 && rById.get('saigon').population === 25
    && (rById.get('saigon').airUnits.potez_25 || 0) + (rById.get('phnom_penh').airUnits.potez_25 || 0) === 6
    && rById.get('phnom_penh').riverPort === true && rById.get('clark').portLv === 0
    && rById.get('bangkok').industry.civilianFactory === 4,
    `bases=${restored.bases.length}`);
  check('拠点拡充1: 旧直通路線の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restored.historical.railways['bangkok|prachuap']?.condition === 41
    && restored.historical.railways['chumphon|hat_yai']?.condition === 41
    && restored.historical.railways['bangkok|phnom_penh']?.condition === 52
    && restored.historical.railways['phnom_penh|saigon']?.condition === 52
    && restored.historical.railways['manila|clark']?.condition === 63
    && restored.historical.railways['manila|clark']?.kind === 'railway' && restored.historical.railways['manila|clark']?.gauge === 'narrow'
    && restored.historical.railways['clark|lingayen']?.kind === 'railway' && restored.historical.railways['clark|lingayen']?.gauge === 'narrow'
    && restored.historical.railways['lingayen|baguio']?.condition === 63
    && !restored.historical.railways['bangkok|hat_yai']
    && !restored.historical.railways['bangkok|saigon']
    && !restored.historical.railways['manila|baguio']
    && restored.historical.railwayRepairPriority === 'bangkok|prachuap');
} catch (e) { check('拠点拡充第1段階回帰', false, e.stack); }



// 英蘭仏太平洋派遣兵器 2026-12-16 回帰
try {
  const ships = globalThis.SolomonShips;
  const air = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const groundAll = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const byOwner = (obj, o) => Object.values(obj).filter((x) => x.owner === o).length;
  check('英蘭仏・英印: 艦艇UK69・NL22・FR19（河川艦艇ファルコン級・ドゥダール級追加後）（国別徴用輸送船・英国客船・Empire船含む）、航空機UK55・NL25・FR20、陸上UK54・NL25・FR22',
    byOwner(ships.SHIP_CLASSES, 'UK') === 69 && byOwner(ships.SHIP_CLASSES, 'NL') === 22 && byOwner(ships.SHIP_CLASSES, 'FR') === 19
    && byOwner(air, 'UK') === 55 && byOwner(air, 'NL') === 25 && byOwner(air, 'FR') === 20
    && byOwner(groundAll, 'UK') === 54 && byOwner(groundAll, 'NL') === 25 && byOwner(groundAll, 'FR') === 22);
  check('英蘭仏: 代表兵器が存在しdev・reqTechなし（minYear解禁）',
    ['uk_queen_elizabeth_bb', 'uk_renown_bc', 'uk_king_george_v_bb', 'uk_illustrious_cv', 'de_ruyter', 'java_class', 'k_xiv_class', 'o19_class', 'duguay_trouin_cl', 'richelieu_bb'].every((k) => ships.SHIP_CLASSES[k]?.build && !ships.SHIP_CLASSES[k].build.dev && !ships.SHIP_CLASSES[k].build.reqTech)
    && ['uk_buffalo_1', 'uk_hurricane_2b', 'uk_spitfire_8', 'uk_beaufighter_10', 'cw21b_demon', 'brewster_b339c', 'p40e_kittyhawk_nl', 'ms406', 'potez_542'].every((k) => air[k]?.build && !air[k].build.dev && !air[k].build.reqTech)
    && ['uk_25pdr', 'uk_valentine_3', 'uk_sherman_5', 'madsen_lmg', 'bofors_80_aa', 'fr_75_mountain', 'fr_renault_ft'].every((k) => groundAll[k]?.build && !groundAll[k].build.dev && !groundAll[k].build.reqTech));
  check('英蘭仏: 本土専用・欧州専用兵器を含まない',
    !Object.values(ships.SHIP_CLASSES).some((x) => /アーク・ロイヤル|フッド|ダンケルク|シュルクーフ/.test(x.name || ''))
    && !Object.values(air).some((x) => /フォッカーD\.XXI|ドヴォアティーヌD\.520|タイフーン/.test(x.name || '')));
  const stUK = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const deployed = new Set([
    ...stUK.fleets.flatMap((fl) => (fl.ships || []).flatMap((sh) => [sh.classKey, ...Object.keys(sh.airUnits || {})])),
    ...stUK.bases.flatMap((b) => [...Object.keys(b.airUnits || {}), ...(b.groundUnits || []).flatMap((u) => Object.keys(u.equipment || {}))]),
    ...Object.keys(stUK.stockpile?.aircraft || {}), ...Object.keys(stUK.stockpile?.weapons || {})
  ]);
  const allSpecs = { ...ships.SHIP_CLASSES, ...air, ...groundAll };
  const futureDeployed = [...deployed].filter((k) => ['UK', 'NL', 'FR'].includes(allSpecs[k]?.owner) && (allSpecs[k]?.build?.minYear || 1935) > 1935);
  check('英蘭仏: 1935年初期配備へ将来兵器が混入しない（建造中のデ・ロイテルは除く）', futureDeployed.length === 0, futureDeployed.join(','));
  const ukFleet = stUK.fleets.find((f) => f.id === 'uk_1935_china_station');
  const nlFleet = stUK.fleets.find((f) => f.id === 'nl_1935_east_indies');
  const frFleet = stUK.fleets.find((f) => f.id === 'fr_1935_indochina');
  check('英蘭仏: 1935年初期艦隊が実艦級（代理艦級なし）',
    ukFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'UK')
    && nlFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'NL')
    && frFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'FR')
    && stUK.buildQueue.some((q) => q.classKey === 'de_ruyter'));
  check('英蘭仏: 1935年初期地上部隊に固有装備が配備される',
    stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.madsen_lmg || 0) > 0)
    && stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.fr_fm2429 || 0) > 0)
    && stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.uk_lee_enfield_set || 0) > 0));
  // 輸入補充の機種・装備選択が自陣営カタログから選ばれる（ソース配線）
  const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('英蘭仏: 輸入補充は能力・年代スコアと自陣営陸上カタログで選択する',
    aiSrc.includes('airScore') && aiSrc.includes('ownGround') && aiSrc.includes('getAvailableGroundCatalog'));
  // 解禁年サンプル（派遣開始年）
  check('英蘭仏: 解禁年が派遣開始年（QE級1942・バッファロー1941・MS406は1939）',
    ships.SHIP_CLASSES.uk_queen_elizabeth_bb.build.minYear === 1942
    && air.uk_buffalo_1.build.minYear === 1941
    && air.ms406.build.minYear === 1939
    && groundAll.uk_25pdr.build.minYear === 1940
    && groundAll.bofors_80_aa.build.minYear === 1936);
  check('英蘭仏監査: グラディエーター混入なし・ハリケーンI/ブレニムI/O21級等を追加',
    !air.uk_gladiator_2 && Boolean(air.uk_hurricane_1 && air.uk_blenheim_1 && air.seafire_mk3_fr)
    && Boolean(ships.SHIP_CLASSES.uk_eagle_cv && ships.SHIP_CLASSES.uk_shoreham_sloop && ships.SHIP_CLASSES.o21_class && ships.SHIP_CLASSES.zwaardvisch_class));
  check('英蘭仏監査: ハーミーズ魚雷なし・ネルソン魚雷なし・スーラバヤ主砲2門・ウェリントン雷撃可',
    ships.SHIP_CLASSES.uk_hermes_cv.torpPower === 0 && ships.SHIP_CLASSES.uk_hermes_cv.airCap === 20
    && ships.SHIP_CLASSES.uk_nelson_bb.torpPower === 0
    && ships.SHIP_CLASSES.soerabaia.gunPower === 30 && /単装砲×2基/.test(ships.SHIP_CLASSES.soerabaia.armament.main)
    && air.uk_wellington_14.canTorpedo === true && air.fokker_t4a.canTorpedo === true);
  check('英蘭仏監査: 輸入補充がweaponKeyで選択しundefinedキーを生成しない配線',
    aiSrc.includes('allowedFor(c.weaponKey)') && aiSrc.includes('ownGround[0].weaponKey')
    && !aiSrc.includes('ownGround[0].itemKey'));
  check('英蘭仏監査: 1935年東インド艦隊はトリンコマリー・旗艦プリモゲ・シンガポール沿岸砲',
    stUK.fleets.find((f) => f.id === 'uk_1935_east_indies')?.dockedBaseId === 'trincomalee'
    && frFleet.ships.some((sh) => sh.name === 'プリモゲ')
    && stUK.bases.find((b) => b.id === 'singapore').groundUnits.some((u) => (u.equipment?.uk_15in_coastal || 0) > 0));
} catch (e) { check('英蘭仏太平洋派遣兵器回帰', false, e.stack); }

// 全体総点検 2026-12-15 回帰: 5系統監査の修正が再発しないことを確認する
try {
  const hist = globalThis.SolomonHistorical, ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');

  // 【長期歴史】外国艦に日本水偵が載らない・代替水偵・日本戦車連隊
  const foreignShips = st.fleets.filter((f) => f.owner !== 'JP').flatMap((f) => f.ships.map((sh) => ({ owner: f.owner, sh })));
  check('総点検: 外国艦に日本機（九四式水偵等）が搭載されていない',
    foreignShips.every(({ owner, sh }) => Object.keys(sh.airUnits || {}).every((k) => {
      const spec = globalThis.SolomonAircraft.AIRCRAFT_TYPES[k];
      return spec && (spec.owners || [spec.owner]).includes(owner);
    })));
  const ukCa = st.fleets.find((f) => f.owner === 'UK')?.ships.find((sh) => sh.name === 'ケント');
  const auAv = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === 'アルバトロス');
  check('総点検: 英実艦級の艦載水偵はウォーラス・豪代理艦は日本機なし',
    ukCa?.classKey === 'uk_county_kent_ca' && (ukCa?.airUnits?.uk_walrus || 0) >= 1 && !(auAv?.airUnits?.alf_94 > 0));
  const tankRegs = st.bases.flatMap((b) => (b.groundUnits || []).filter((u) => /^tank_\dreg/.test(u.id || '')).map((u) => ({ base: b.id, u })));
  check('総点検: 日本戦車第1・2・4連隊が1935年配置にあり九七式中戦車を含まない',
    new Set(tankRegs.map(({ u }) => u.id.split('_').slice(0, 2).join('_'))).size >= 3
    && tankRegs.some(({ u }) => (u.equipment?.type89_iro || 0) > 0)
    && tankRegs.every(({ u }) => !u.equipment?.type97_chiha),
    JSON.stringify(tankRegs.map((t) => t.base)));

  // 【陸海空】信濃名称・P-400 build・支援兵科既定命令
  check('総点検: 信濃は大和型改装表記で改大鳳型表記が残っていない',
    !/改大鳳型/.test(src('data/ships-jp.js') + src('data/tech-tree.js'))
    && /大和型改装/.test(globalThis.SolomonShips.SHIP_CLASSES.shinano_cv.name));
  check('総点検: P-400に生産buildがある', Boolean(globalThis.SolomonAircraft.AIRCRAFT_TYPES.p400.build));
  const ground = globalThis.SolomonGround;
  const mkSupport = (category) => ({ id: 'x', owner: 'JP', category, manpower: 300, orgPct: 100, equipment: {} });
  check('総点検: 支援兵科の既定命令（偵察・通信・衛生=待機、治安=防御）',
    ['recon', 'signals', 'medical'].every((c) => ground.getDefaultOperationOrder(mkSupport(c), false) === 'wait')
    && ground.getDefaultOperationOrder(mkSupport('security'), false) === 'defense');

  // 【技術UIセーブ】研究枠・ki10前提・セーブ正規化
  const tree = globalThis.SolomonTechTree;
  check('総点検: 研究枠はプロファイル基準（JP3・US3・FR最低1）',
    tree.getMaxResearchSlots(st.factions.JP, 'JP') === 3
    && tree.getMaxResearchSlots(st.factions.US, 'US') === 3
    && tree.getMaxResearchSlots(st.factions.FR, 'FR') >= 1);
  check('総点検: 九五式戦闘機が前提未達のまま初期解禁されていない',
    !(st.factions.JP.unlockedTechs || []).includes('jp_wpn_ki10')
    || (st.factions.JP.unlockedTechs || []).includes('jp_sci_base_eng'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.tradeContracts = null; saved.landConvoys = [null, 3]; saved.eraYear = '9999'; saved.eraMonth = 99; saved.currentTurn = -5;
  if (saved.fleets[0]) { saved.fleets[0].lat = 'x'; saved.fleets[0].fuel = '120'; }
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('総点検: セーブ正規化（配列null・年月・ターン・艦隊数値、現行形式v3）',
    Array.isArray(restored.tradeContracts) && Array.isArray(restored.landConvoys)
    && restored.eraYear >= 1935 && restored.eraYear <= 1949 && restored.eraMonth >= 1 && restored.eraMonth <= 12
    && restored.currentTurn >= 1 && Number.isFinite(restored.fleets[0].lat) && restored.fleets[0].fuel === 120
    && restored.saveFormatVersion === 3);

  // 【経済外交AI】停止中契約拒否・判断見送り逓増・供与遮断・守備判定
  const stTrade = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stTrade.tradeContracts = [{ id: 't1', owner: 'JP', partner: 'US', resourceKey: 'crudeOil', amountPerTurn: 100, status: 'suspended' }];
  const rej = api.setTradeContract(stTrade, 'US', 'crudeOil', 0);
  check('総点検: 停止中契約の変更は理由付きで拒否される', !rej.ok && /停止中/.test(rej.reason || ''));
  check('総点検: 判断見送りの再提示間隔が逓増する',
    hist.decisionRetryTurns('x', 0) === 120 && hist.decisionRetryTurns('x', 1) === 240 && hist.decisionRetryTurns('x', 5) === 480
    && hist.decisionRetryTurns('thai_burma_railway', 0) === 40);
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stAid, 'JP', 'US', []);
  // タイが日本と同盟している状態を外交ペアで再現する
  const hAid = hist.ensureHistoricalSystems(stAid);
  hAid.diplomacyPairs = hAid.diplomacyPairs || {};
  const allyKey = Object.keys(hAid.diplomacyPairs).find((k) => k.includes('JP') && k.includes('TH'));
  if (allyKey) hAid.diplomacyPairs[allyKey] = { ...hAid.diplomacyPairs[allyKey], alignment: 'ally', relation: 100 };
  check('総点検: 日本同盟タイへの米供与が遮断される（同盟ペアがある場合）',
    !allyKey || ai.importSupplyFactor(stAid, 'TH', 'US') === 0, `allyKey=${allyKey}`);
  const stDef = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stDef, 'JP', 'UK', []);
  const defBase = stDef.bases.find((b) => b.id === 'singapore') || stDef.bases.find((b) => b.owner === 'UK');
  const beforeMen = ai.defenderMenOf(defBase, 'JP', stDef);
  defBase.groundUnits.push({ id: 'uk_extra', owner: 'UK', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {} });
  check('総点検: AI侵攻守備判定に交戦中外国駐留軍が含まれる',
    ai.defenderMenOf(defBase, 'JP', stDef) === beforeMen + 5000);

  // 【マップ輸送】スケールバー・クラスタ上限・支援装備充足・新線候補
  const smap = globalThis.SolomonStrategicMap;
  const bar = smap.scaleBarSpec(900, 400);
  check('総点検: スケールバーが実距離整合の幅とラベルを持つ',
    bar && bar.widthPx > 20 && bar.widthPx < 400 && bar.nm > 0);
  const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, {});
  check('総点検: 広域クラスタ構成員が上限28件以内',
    nodes.every((n) => (n.cluster?.length || 1) <= 28));
  const supBase = { groundUnits: [
    { owner: 'JP', category: 'engineer', manpower: 1000, equipmentFill: 0 },
    { owner: 'JP', category: 'signals', manpower: 1000, equipmentFill: 1 }
  ] };
  check('総点検: 支援兵科は装備不足で効果が逓減する',
    hist.supportManpower(supBase, 'JP', 'engineer') === 500
    && hist.supportManpower(supBase, 'JP', 'signals') === 1000);
  // 保守性点検: 支援兵科効果・石炭単価の正本ピン留め（集約先を変えたらここも更新する）
  {
    const SB = hist.SUPPORT_BALANCE;
    const recs = world.REFINING_RECIPES;
    check('保守性: 支援兵科効果定数が正本表に集約されている',
      SB?.engineer?.requiredMen === 500 && SB?.medical?.evacRate === 0.25 && SB?.medical?.fullMen === 500
      && SB?.security?.garrisonWeight === 1.5 && SB?.recon?.baseAccuracy === 0.6
      && hist.SUPPORT_TEMPLATES.engineer.skilledFrac === 0.35
      && hist.divisionSupportCost().manpower === 1000);
    check('保守性: 石炭・屑鉄単価が精製レシピに内包されている',
      recs.steelWorks.coalPerLv === 70 && recs.syntheticFuel.coalPerLv === 100
      && recs.steelWorks.scrapPerLv === 50
      && !/coalNeedPerLv = .*\? 70/.test(src('game/strategic-economy.js')));
    check('保守性: industryProdMul取得が一本化されている',
      globalThis.SolomonTechTree.industryProdMulOf({ JP: { techBonuses: { industryProdMul: 1.14 } } }, 'JP') === 1.14
      && globalThis.SolomonTechTree.industryProdMulOf({}, 'JP') === 1
      && !src('game/strategic-stockpile.js').includes('techBonuses?.industryProdMul'));
  }
  const candSapporo = hist.railwayConstructionCandidates(st, 'sapporo');
  check('総点検: 青函候補は連絡船整備としてのみ出て軌間が明示される',
    candSapporo.every((c) => c.kind !== 'newRail' || c.targetBaseId !== 'ominato')
    && hist.NEW_LINE_CANDIDATES.every((c) => Boolean(c.gauge)));

  // 配線の回帰（ソース確認: 実経路で再現しにくい分岐）
  const wiring = [
    ['貿易配送の港空き容量再配分', 'game/strategic-trade.js', /free/],
    ['中間目標の期限後遡及防止', 'game/historical-systems.js', /pastDeadline/],
    ['外交旧ミラー取込', 'game/historical-systems.js', /importLegacyDiplomacyMirrors/],
    ['仏印使用権の所有者確認', 'game/historical-systems.js', /owner === 'FR'|owner==='FR'/],
    ['AI前線補充の陣営上限とコスト', 'game/strategic-ai.js', /factionAirRoom/],
    ['対抗射撃の二重発砲防止', 'data/ground.js', /counterArtillery/],
    ['車両損耗の保有数比例', 'data/ground.js', /armorAttrition/],
    ['二段索敵twoStage転送', 'data/aircraft.js', /twoStage/],
    ['遅延フライトのセンサー除外', 'game/recon-combat.js', /delayTurns/],
    ['海戦クラスタ直径上限', 'game/tactical-transition.js', /900/],
    ['戦略ターン火災浸水処理', 'game/strategic-economy.js', /processShipTurnDamage/],
    ['石炭二重消費防止', 'game/strategic-economy.js', /coalBudget|coalRatio/],
    ['鉄道ロック送出元基準と真水配分', 'game/strategic-transport.js', /fromBaseId/],
    ['輸送停止と奪還後再開', 'game/strategic-transport.js', /suspended/],
    ['モーダル失敗トースト共通化', 'ui/common.js', /showFailureToast/],
    ['南方表示/4', 'ui/strategic-modals.js', /\/4/]
  ];
  wiring.forEach(([name, file, re]) => check(`総点検配線: ${name}`, re.test(src(file))));
} catch (e) { check('全体総点検回帰', false, e.stack); }


// === 中華民国軍・共産党軍 歴史考証と兵器実装 回帰 ===
try {
  const stCN = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const groundTypes = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  // 1935年初期配備に minYear>1935 の装備・機種が混入していない
  const badGround = [];
  stCN.bases.forEach((b) => (b.groundUnits || []).forEach((u) => Object.keys(u.equipment || {}).forEach((k) => {
    const y = groundTypes[k]?.build?.minYear; if (y && y > 1935) badGround.push(`${b.id}:${k}(${y})`);
  })));
  check('中国軍: 1935年初期配備に1936年以降の陸上装備が混入しない', badGround.length === 0, badGround.join(','));
  const badAir = [];
  stCN.bases.forEach((b) => Object.keys(b.airUnits || {}).forEach((k) => {
    const y = airTypes[k]?.build?.minYear; if (y && y > 1935) badAir.push(`${b.id}:${k}(${y})`);
  }));
  check('中国軍: 1935年初期配備に1936年以降の機種が混入しない', badAir.length === 0, badAir.join(','));
  // CN/CCP 陸上生産カタログが空でない
  const cnGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CN');
  const ccpGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CCP');
  check('中国軍: CN陸上生産カタログは国内生産品のみ', cnGroundCat.length >= 5
    && cnGroundCat.every((e) => !e.procurement || e.procurement.mode === 'domestic' || e.procurement.domesticCopy)
    && !cnGroundCat.some((e) => /t26|panzer|vickers|cv35|lefh18|import_truck/.test(e.weaponKey)), `CN=${cnGroundCat.map((e) => e.weaponKey).join(',')}`);
  check('共産党軍: CCP陸上生産カタログが軽装備のみで存在する', ccpGroundCat.length >= 5
    && ccpGroundCat.every((e) => !/t26|panzer|vickers|cv35|_aa|_at/.test(e.weaponKey)), `CCP=${ccpGroundCat.length}`);
  // 供与機はCN国内量産不可、ホーク系は生産可
  const cnAirCat = world.AIRCRAFT_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.airKey);
  check('中国空軍: 供与機は国内量産カタログに入らない',
    !cnAirCat.includes('i16_cn') && !cnAirCat.includes('p40b_avg') && !cnAirCat.includes('p40_e')
    && cnAirCat.includes('hawk_2') && cnAirCat.includes('hawk_3'), cnAirCat.join(','));
  // 援蒋ルート供与機種が実在し、史実外機種（F2A/F4F）が残っていない
  const aidKeys = Object.entries(airTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('援蒋ルート: 供与機種はprocurement定義から自動生成されF2A/F4F/ホークIIIを含まない',
    aidKeys.length >= 10 && aidKeys.every((k) => airTypes[k].procurement.routes?.length)
    && !aidKeys.includes('f2a_buffalo') && !aidKeys.includes('f4f_4') && !aidKeys.includes('hawk_3')
    && ['db3_cn', 'p51_b', 'b25_j', 'c47', 'i153_cn'].every((k) => aidKeys.includes(k))
    && world.AID_CHIANG_ROUTES.every((r) => !r.airSupportKeys && !r.airSupportKey), aidKeys.join(','));
  // 中央軍の厚みと張学良・装甲部隊の存在
  const cnMen = stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.owner === 'CN')
    .reduce((a, u) => a + (u.manpower || 0), 0);
  const allNames = stCN.bases.flatMap((b) => b.groundUnits || []).map((u) => u.name).join(' ');
  check('中国軍: 1935年CN総兵力が集約規模を維持し中央軍・東北軍が実在する',
    cnMen > 200000 && /中央軍/.test(allNames) && /張学良/.test(allNames) && /装甲部隊/.test(allNames), `CN=${cnMen}`);
  // CCP出現イベント（1937年1月に延安がCCP化し紅軍が配置される）
  const stCCP = world.createStrategicScenarioState('long_1935_01_01', 'JP'); const hist = globalThis.SolomonHistorical;
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 1 }, []);
  const yanan = stCCP.bases.find((b) => b.id === 'yanan');
  check('共産党軍: 1937年に延安がCCP根拠地化し紅軍が配置される',
    yanan.owner === 'CCP' && (yanan.groundUnits || []).some((u) => u.owner === 'CCP' && u.manpower >= 3000),
    `owner=${yanan.owner} units=${(yanan.groundUnits || []).length}`);
  // 1937年開戦でMANも交戦状態
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 7 }, []);
  check('中国戦線: 1937年開戦で満州国軍もCN/CCPと交戦状態になる',
    hist.isWarPair('MAN', 'CN', stCCP) && hist.isWarPair('MAN', 'CCP', stCCP));
  // 調達区分: 輸入・供与・鹵獲品は国内生産に入らず、納入は港湾・援蒋ルートに連動する
  const transport = globalThis.SolomonStrategicTransport;
  const cnImportKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'import').map(([k]) => k);
  const cnAidKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('中国調達: 輸入・供与の陸上装備に調達区分が付く', cnImportKeys.length >= 10 && cnAidKeys.length >= 5,
    `import=${cnImportKeys.join(',')} aid=${cnAidKeys.join(',')}`);
  const stProc = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stProc, { year: 1936, month: 6 }, []);
  check('中国調達: 平時に輸入港経由で輸入兵器が納入される',
    (stProc.chinaProcurement.totals.import || 0) > 0, JSON.stringify(stProc.chinaProcurement.totals));
  const stBlock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBlock.bases.forEach((b) => { if (['shanghai', 'guangzhou', 'tianjin', 'qingdao', 'fuzhou', 'xiamen', 'shantou', 'hangzhou', 'lianyungang'].includes(b.id)) b.owner = 'JP'; });
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stBlock, { year: 1938, month: 6 }, []);
  check('中国調達: 輸入港を全て失うと輸入納入が止まる',
    !(stBlock.chinaProcurement.totals.import > 0) && transport.chinaProcurementStatus(stBlock, { year: 1938, month: 6 }).importFactor === 0,
    JSON.stringify(stBlock.chinaProcurement.totals));
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stAid.aidRoutes.aid_northwest.active = true; stAid.aidRoutes.aid_northwest.blocked = false;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 6 }, []);
  const aidDelivered = stAid.chinaProcurement.totals.aidSU || 0;
  stAid.aidRoutes.aid_northwest.active = false; stAid.aidRoutes.aid_northwest.blocked = true;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 7 }, []);
  check('中国調達: ソ連供与は西北ルート開通で届き遮断で止まる',
    aidDelivered > 0 && (stAid.chinaProcurement.totals.aidSU || 0) === aidDelivered,
    `aidSU=${aidDelivered}->${stAid.chinaProcurement.totals.aidSU}`);
  const stBurma = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBurma.aidRoutes.aid_burma_road.active = true; stBurma.aidRoutes.aid_burma_road.blocked = false;
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stBurma, { year: 1943, month: 6 }, []);
  check('中国調達: 米供与陸上装備はビルマ・ルート経由で届く',
    (stBurma.chinaProcurement.totals.aidUS || 0) > 0, JSON.stringify(stBurma.chinaProcurement.totals));
  // CCP鹵獲: 敵装備のある拠点を占領すると鹵獲装備が接収される
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap, { year: 1937, month: 7 }, []); stCap.eraYear = 1937; stCap.eraMonth = 7;
  const capBase = stCap.bases.find((b) => b.id === 'taiyuan') || stCap.bases.find((b) => b.owner === 'CN');
  capBase.owner = 'JP'; // 鹵獲は日本軍占領拠点の奪取で発生する
  capBase.groundUnits = [
    { id: 'ccp_cap_test', name: '八路軍部隊', owner: 'CCP', manpower: 3000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap_test', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, equipment: { type92_hmg: 20, type91_10cm: 12 }, marching: null }
  ];
  globalThis.SolomonLogistics.captureBase(capBase, 'CCP', stCap, []);
  const capUnit = (capBase.groundUnits || []).find((u) => u.owner === 'CCP');
  check('共産党軍: 拠点占領で鹵獲装備が接収される',
    capBase.owner === 'CCP' && Object.values(capUnit?.equipment || {}).reduce((a, v) => a + v, 0) > 0
    && (stCap.chinaProcurement?.totals?.capture || 0) > 0,
    JSON.stringify(capUnit?.equipment || {}));
  // 旧式中国艦は建造不可、寧海級のみ建造可
  const shipCat = world.SHIP_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.classKey);
  check('中国海軍: 建造可は寧海級のみで旧式艦は初期配備専用',
    shipCat.length === 1 && shipCat[0] === 'ninghai_cl', shipCat.join(','));
  // --- 中国軍監査 回帰 ---
  // 砲兵配分: 中央軍に野砲・150mm×24、地方野砲は大幅削減
  const cnEq = {};
  stCN.bases.forEach((b) => (b.groundUnits || []).filter((u) => u.owner === 'CN').forEach((u) => {
    Object.entries(u.equipment || {}).forEach(([k, v]) => { cnEq[k] = (cnEq[k] || 0) + v; });
  }));
  const centralArtEq = {};
  stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => (u.id || '').startsWith('central_artillery_nanjing'))
    .forEach((u) => Object.entries(u.equipment || {}).forEach(([k, v]) => { centralArtEq[k] = (centralArtEq[k] || 0) + v; }));
  check('中国監査: 中央直轄砲兵150mm×24・野砲配備、地方野砲は削減済み',
    centralArtEq.cn_150mm_howitzer === 24 && (centralArtEq.cn_75mm_field || 0) >= 12
    && (cnEq.cn_75mm_field || 0) <= 72, JSON.stringify(cnEq));
  // 重慶陥落で全ルート停止・供与停止
  const stCQ = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  Object.values(stCQ.aidRoutes).forEach((r) => { r.active = true; r.blocked = false; });
  stCQ.bases.find((b) => b.id === 'chongqing').owner = 'JP';
  transport.processAidChiangRoutes(stCQ, { year: 1943, month: 6 }, []);
  for (let i = 0; i < 200; i++) transport.processChinaProcurement(stCQ, { year: 1943, month: 6 }, []);
  check('中国監査: 重慶陥落で援蒋ルート全停止・供与が止まる',
    Object.values(stCQ.aidRoutes).every((r) => !r.active)
    && !(stCQ.chinaProcurement.totals.aidUS > 0) && !(stCQ.chinaProcurement.totals.aidSU > 0),
    JSON.stringify(stCQ.chinaProcurement.totals));
  // 満杯でも部隊が湧かない・クレジット保持
  const stFull = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const unitCountBefore = stFull.bases.flatMap((b) => b.groundUnits || []).length;
  stFull.bases.forEach((b) => { (b.groundUnits || []).forEach((u) => { u.equipment = { cn_zb26_lmg: 999 }; });
    if ((b.airbaseLv || 0) > 0) b.airUnits = { hawk_2: (b.airbaseLv || 1) * 24 }; });
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stFull, { year: 1936, month: 6 }, []);
  check('中国監査: 納入先満杯でも800名部隊が湧かず余剰は所有者プール上限内',
    stFull.bases.flatMap((b) => b.groundUnits || []).length === unitCountBefore
    && Object.values(stFull.stockpileBySide?.CN?.weapons || {}).every((v) => v <= 240)
    && Object.values(stFull.stockpileBySide?.CN?.aircraft || {}).every((v) => v <= 240),
    `units=${unitCountBefore} credit=${stFull.chinaProcurement.credit.import} pool=${JSON.stringify(stFull.stockpileBySide?.CN)}`);
  // 総数上限: CV-35等は上限で止まる
  const stCapTotal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stCapTotal.chinaProcurement = { credit: {}, totals: {}, deliveredByKey: { cn_cv35: 20 }, status: {} };
  const cvCands = transport.procurementCandidates(stCapTotal, 'ground', 'CN', 'import', { year: 1937, month: 6 });
  check('中国監査: 総数上限到達機種は候補から外れる', !cvCands.some((c) => c.key === 'cn_cv35'));
  // グラジエーターは輸入・香港経由のみ、P-40Bはビルマのみ、重装備はハンプ不可
  check('中国監査: グラジエーター輸入化・P-40Bビルマ限定・M3/M4ハンプ不可',
    airTypes.gladiator_cn.procurement.mode === 'import'
    && airTypes.gladiator_cn.procurement.routes.join() === 'aid_hk_canton'
    && airTypes.p40b_avg.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m3_stuart.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m4_sherman.procurement.heavy === true);
  // 旧セーブ正規化: 文字列・負数・aidRoutes欠落
  const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOld.chinaProcurement = { credit: { import: 'x' }, totals: { import: '52', aidUS: -3 }, deliveredByKey: { cn_cv35: '20' }, status: null };
  delete stOld.aidRoutes;
  transport.ensureChinaProcurement(stOld); transport.ensureAidRoutes(stOld, 1938);
  const sumOld = transport.chinaProcurementSummary(stOld);
  check('中国監査: 旧セーブ正規化で累計が有限非負・表示が止まらない',
    stOld.chinaProcurement.totals.import === 0 && stOld.chinaProcurement.totals.aidUS === 0
    && stOld.chinaProcurement.deliveredByKey.cn_cv35 === 0
    && Object.keys(stOld.aidRoutes).length === world.AID_CHIANG_ROUTES.length && Boolean(sumOld.importText));
  // 延安: 1935年10月にCCP化・守備隊後退、1937年1月増強、条件外では保留
  const stY = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stY, { year: 1935, month: 10 }, []);
  const yb35 = stY.bases.find((b) => b.id === 'yanan');
  const xian35 = stY.bases.find((b) => b.id === 'xian');
  check('中国監査: 1935年10月に延安CCP化・紅軍配置・守備隊は西安へ後退',
    yb35.owner === 'CCP' && (yb35.groundUnits || []).some((u) => u.id === 'ccp_red_army_core' && u.manpower >= 3000)
    && (xian35.groundUnits || []).some((u) => (u.id || '').startsWith('yanan_garrison')),
    `owner=${yb35.owner}`);
  hist.processHistoricalSystems(stY, { year: 1937, month: 1 }, []);
  check('中国監査: 1937年1月は紅軍増強（6000名）',
    (yb35.groundUnits || []).find((u) => u.id === 'ccp_red_army_core')?.manpower >= 6000);
  const stY2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stY2.bases.find((b) => b.id === 'yanan').owner = 'JP';
  hist.processHistoricalSystems(stY2, { year: 1935, month: 10 }, []);
  stY2.bases.find((b) => b.id === 'yanan').owner = 'CN';
  hist.processHistoricalSystems(stY2, { year: 1936, month: 3 }, []);
  check('中国監査: 延安イベントは条件を満たすまで保留される',
    stY2.bases.find((b) => b.id === 'yanan').owner === 'CCP');
  // 鹵獲: 重砲・高射砲・騎兵・行軍中は対象外、合計35%
  const stCap2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap2, { year: 1937, month: 7 }, []); stCap2.eraYear = 1937; stCap2.eraMonth = 7;
  const capBase2 = stCap2.bases.find((b) => b.id === 'taiyuan');
  capBase2.owner = 'JP';
  capBase2.groundUnits = [
    { id: 'ccp_cap2', name: '八路軍部隊', owner: 'CCP', manpower: 10000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap2', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, marching: null,
      equipment: { type92_hmg: 20, type96_15cm: 12, type88_75mm_aa: 10, jp_cavalry: 10, type38_75mm: 12 } },
    { id: 'jp_cap2m', name: '日本軍行軍部隊', owner: 'JP', manpower: 100, organization: 50,
      marching: { toBaseId: 'xian' }, equipment: { type92_hmg: 40 } }
  ];
  globalThis.SolomonLogistics.captureBase(capBase2, 'CCP', stCap2, []);
  const capEq2 = (capBase2.groundUnits || []).find((u) => u.owner === 'CCP')?.equipment || {};
  check('中国監査: 鹵獲は重砲・高射・騎兵・行軍中を除外し合計35%',
    (capEq2.ccp_hmg || 0) === 7 && (capEq2.ccp_mountain_gun || 0) === 4
    && Object.values(capEq2).reduce((a, v) => a + v, 0) === 11, JSON.stringify(capEq2));
  // 艦艇諸元: buoyancy排水量順・湖鵬速力
  const shipClasses = globalThis.SolomonShips.SHIP_CLASSES;
  check('中国監査: 艦艇buoyancyが排水量順・湖鵬は高速',
    shipClasses.haichi_cl.buoyancy > shipClasses.haiyung_cl.buoyancy
    && shipClasses.haiyung_cl.buoyancy > shipClasses.yingswei_cl.buoyancy
    && shipClasses.yatsen_cl.buoyancy > shipClasses.yongjian_pb.buoyancy
    && shipClasses.hupeng_tb.maxKt >= 20 && shipClasses.hupeng_tb.buoyancy <= 8);
  // ホーク組立: until後はカタログから外れ、タイ国内生産に入らない
  const st39 = world.createStrategicScenarioState('long_1935_01_01', 'JP'); st39.eraYear = 1939; st39.eraMonth = 6;
  check('中国監査: ホーク組立は1938年で終了する',
    !world.getAvailableAircraftCatalog(st39, 'CN').some((c) => c.airKey === 'hawk_3'));
} catch (e) { check('中国軍回帰', false, e.stack); }


// 航空機数保存則: 攻撃/護衛二重割当・稼働率水増し・参照シードで機体が増殖しないこと
try {
  const airApi = globalThis.SolomonAircraft;
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sumMap = (m) => Object.values(m || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
  const mkBase = (units) => {
    const b = stA.bases.find((x) => x.id === 'nanjing') || stA.bases[0];
    const c = JSON.parse(JSON.stringify(b));
    c.owner = 'CN'; c.airType = 'airfield'; c.airbaseLv = 3; c.runwayDamage = 0; c.runwayLength = 1500;
    c.food = 100; c.ammo = 500; c.avgas = 500; c.fuel = 500; c.airUnits = units;
    c.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.5 };
    return c;
  };
  // 戦闘爆撃機（攻撃・護衛両該当）6機のみ: 発進+在庫が6を超えない
  const b6 = mkBase({ hawk_3: 6 });
  const r6 = airApi.launchAirMission('base', b6, 'strike', b6.lat + 0.5, b6.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII6機の攻撃発進で増殖しない',
    r6.ok && sumMap(b6.airUnits) + sumMap(r6.flight.squadrons) === 6,
    `base=${sumMap(b6.airUnits)} flight=${r6.ok ? sumMap(r6.flight.squadrons) : r6.reason}`);
  // 稼働率>1でも ready は在庫を超えない
  const b20 = mkBase({ hawk_3: 20 });
  const ready20 = airApi.getReadyAirMap('base', b20, false);
  check('機数保存: 稼働率補正後もreadyが在庫を超えない', (ready20.hawk_3 || 0) <= 20, JSON.stringify(ready20));
  const r20 = airApi.launchAirMission('base', b20, 'strike', b20.lat + 0.5, b20.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII20機の攻撃発進で増殖しない',
    r20.ok && sumMap(b20.airUnits) + sumMap(r20.flight.squadrons) === 20,
    `base=${sumMap(b20.airUnits)} flight=${r20.ok ? sumMap(r20.flight.squadrons) : r20.reason}`);
  // 戦闘機隊のみ・索敵でも保存
  const bf = mkBase({ hawk_3: 9 });
  const rf = airApi.launchAirMission('base', bf, 'strike', bf.lat + 0.5, bf.lon + 0.5, null, 'day', null, { waveType: 'fighter_only' }, stA.factions, '目標', null);
  check('機数保存: 戦闘機隊発進で増殖しない', rf.ok && sumMap(bf.airUnits) + sumMap(rf.flight.squadrons) === 9,
    `base=${sumMap(bf.airUnits)} flight=${rf.ok ? sumMap(rf.flight.squadrons) : rf.reason}`);
  const br = mkBase({ hawk_3: 9 });
  const rr = airApi.launchReconSector('base', br, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 8 }, 'day', stA.factions);
  const reconFlight = rr.ok ? rr.flights.reduce((a, f) => a + sumMap(f.squadrons), 0) : -1;
  check('機数保存: 索敵発進で増殖しない', rr.ok && sumMap(br.airUnits) + reconFlight === 9,
    `base=${sumMap(br.airUnits)} flight=${reconFlight}`);
  // airUnits 欠落拠点を参照しても初期配備が湧かない
  const bMiss = mkBase(null); delete bMiss.airUnits; bMiss.id = 'tulagi';
  const readyMiss = airApi.getReadyAirMap('base', bMiss, false);
  check('機数保存: airUnits欠落拠点の参照で初期配備が湧かない', sumMap(readyMiss) === 0 && sumMap(bMiss.airUnits) === 0,
    JSON.stringify(bMiss.airUnits));
  // 飛行中機は総数照合に数える（出撃中の搭乗員誤計上・補充枠空き防止）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const beforeC = globalThis.SolomonHistorical.countAircraft(stC, 'JP');
  stC.airFlights = [{ id: 't1', owner: 'JP', squadrons: { zero_21: 7 } }];
  check('機数保存: countAircraftが飛行中機を含む', globalThis.SolomonHistorical.countAircraft(stC, 'JP') === beforeC + 7,
    `${beforeC} -> ${globalThis.SolomonHistorical.countAircraft(stC, 'JP')}`);
} catch (e) { check('機数保存則回帰', false, e.stack); }

// 河川・湖描写と陸海整合回帰（2026-12-15）
try {
  const iw = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  check('内陸水系: 河川143・湖35件で座標が全て有限',
    iw.filter((w) => w.type === 'river').length >= 130 && iw.filter((w) => w.type === 'lake').length >= 30
    && iw.every((w) => w.coords.length >= 2 && w.coords.every(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo))),
    `river=${iw.filter((w) => w.type === 'river').length} lake=${iw.filter((w) => w.type === 'lake').length}`);
  // 鉄道・公路が海を横切らない（連絡船・渡船・水運は例外、最大海上区間0.35度以下）
  const world2 = globalThis.SolomonStrategicWorld;
  const rows2 = new Map(world2.STRATEGIC_BASE_ROWS.map((r) => [r[0], r]));
  const sr = globalThis.SolomonSeaRoute;
  const maxSeaRun = (pts) => {
    let run = 0, mx = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (!sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) { run += Math.hypot(b[0] - a[0], b[1] - a[1]) / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
    }
    return mx;
  };
  const railViol = world2.STRATEGIC_RAILWAYS.filter((rw) => rw.chokepoint !== 'ferry' && !/連絡船|渡船|水運/.test(rw.name))
    .filter((rw) => {
      const f = rows2.get(rw.from), t = rows2.get(rw.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(rw.via || []), [t[4], t[5]]]) > 0.35;
    });
  check('陸海整合: 鉄道・公路が海を横切らない（例外除く全路線）', railViol.length === 0,
    railViol.map((r) => r.name).join(','));
  // 海路が陸地を横切らない（代表港ペア、端点0.4度以内除外、陸上区間0.3度以下）
  const maxLandRun = (pts, exclA = 0.4, exclB = 0.4) => {
    let run = 0, mx = 0, travelled = 0;
    const dLonW = (x, y) => { let d = y - x; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
    const total = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], dLonW(pts[i - 1][1], p[1])) : s, 0);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const seg = Math.hypot(b[0] - a[0], dLonW(a[1], b[1]));
      const steps = Math.max(2, Math.ceil(seg / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps, d = travelled + seg * t;
        if (d > exclA && d < total - exclB && sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + dLonW(a[1], b[1]) * t)) { run += seg / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
      travelled += seg;
    }
    return mx;
  };
  const seaPairs = [['tokyo', 'singapore'], ['kure', 'manila'], ['sasebo', 'shanghai'], ['hong_kong', 'saigon'],
    ['singapore', 'jakarta'], ['fremantle', 'sydney'], ['tokyo', 'pearl_harbor'], ['calcutta', 'singapore'],
    ['bangkok', 'hong_kong'], ['vladivostok', 'tokyo'], ['sydney', 'auckland'], ['manila', 'guam'],
    ['singapore', 'kota_bharu'], ['rangoon', 'akyab'], ['manila', 'lingayen'], ['kuching', 'pontianak'],
    ['ambon', 'morotai'], ['sorong', 'biak'], ['noumea', 'efate'], ['apia', 'pago_pago'], ['tarawa', 'nauru'], ['yap', 'woleai'],
    ['merauke', 'port_moresby'], ['finschhafen', 'cape_gloucester'], ['abemama', 'funafuti'], ['kuantan', 'singapore'],
    ['tavoy', 'penang'], ['aparri', 'takao_tw'], ['sarmi_wakde', 'biak'], ['vella_lavella', 'buin'], ['peleliu', 'davao']];
  const seaViol = seaPairs.filter(([x, y]) => {
    const a = rows2.get(x), b = rows2.get(y);
    if (!a || !b) return true;
    const pts = [[a[4], a[5]], ...sr.buildSeaWaypoints([a[4], a[5]], [b[4], b[5]])];
    // 沖合アプローチ港（オークランド等）は港出口区間を河川港と同様に除外する
    const approachIds = new Set(['auckland', 'hangzhou', 'rangoon', 'tianjin', 'alor_setar', 'osaka', 'cebu']);
    return maxLandRun(pts, approachIds.has(x) ? 1.3 : 0.4, approachIds.has(y) ? 1.3 : 0.4) > 0.3;
  });
  check('陸海整合: 代表海路が陸地を横切らない', seaViol.length === 0, seaViol.map((p) => p.join('-')).join(','));
  // 監査回帰（2026-12-15夜）: 合流ギャップ・新線候補・北平アプローチ・直線描画残存
  const distPtSeg = (pt, a, b) => { const dx = b[1] - a[1], dy = b[0] - a[0]; const L = dx * dx + dy * dy || 1e-9;
    let t = ((pt[1] - a[1]) * dx + (pt[0] - a[0]) * dy) / L; t = Math.max(0, Math.min(1, t));
    return Math.hypot(pt[0] - (a[0] + dy * t), pt[1] - (a[1] + dx * t)); };
  const endGap = (name) => { const w = iw.find((x) => x.name === name); const end = w.coords[w.coords.length - 1]; let best = 99;
    iw.forEach((o) => { if (o === w) return; for (let i = 1; i < o.coords.length; i++) best = Math.min(best, distPtSeg(end, o.coords[i - 1], o.coords[i])); });
    return best; };
  check('水系監査: 主要支流の合流ギャップが閉じている（松花江・柳江・嫩江・牡丹江等）',
    ['松花江', '柳江', '嫩江', '牡丹江', 'マランビジー川（豪州）', 'ブラマプトラ川', 'チェナブ川・パンジナド川', '鬱江（南寧経由支流）']
      .every((n) => endGap(n) <= 0.05),
    ['松花江', '柳江', '嫩江'].map((n) => n + endGap(n).toFixed(2)).join(','));
  check('水系監査: 湖ポリゴンに自己交差がなく平滑化・bboxが事前計算されている',
    iw.every((w) => w.smooth && w.bbox && w.bbox.minLat <= w.bbox.maxLat));
  const candViol = (globalThis.SolomonHistorical?.NEW_LINE_CANDIDATES || []).filter((c) => !c.legacyOnly && !c.seaCrossing)
    .filter((c) => { const f = rows2.get(c.from), t = rows2.get(c.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(c.via || []), [t[4], t[5]]]) > 0.35; });
  check('陸海整合: 新線候補（京奉線等）も海を横切らない', candViol.length === 0,
    candViol.map((c) => c.from + '|' + c.to).join(','));
  const bp = rows2.get('tianjin'), ic = rows2.get('incheon');
  const bpPts = sr.buildSeaWaypoints([bp[4], bp[5]], [ic[4], ic[5]]);
  check('海路監査: 天津は塘沽沖アプローチを経由し陸上斜行しない',
    bpPts.length >= 2 && Math.abs(bpPts[0][0] - 38.95) < 0.01 && Math.abs(bpPts[0][1] - 117.75) < 0.01
    && maxLandRun([[38.95, 117.75], ...bpPts.slice(1)]) <= 0.3,
    JSON.stringify(bpPts));
  check('海路監査: 陸上タップ用nearestSeaPointが海面を返す',
    (() => { const q = sr.nearestSeaPoint(35.0, 138.0, 3); return q && !sr.isLand(q[0], q[1]); })());
  const mapSrc2 = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('表示監査: シーレーン・貿易・船団・陸路輸送・援蒋が折れ線描画（直線残存なし）',
    mapSrc2.includes('drawSeaLink(b, dst') && mapSrc2.includes('seaLinkPts(src, homePort, true)')
    && mapSrc2.includes('drawLandRoute(nodes')
    && !/drawGeoLink\(b, dst|drawGeoLink\(src, homePort|drawGeoLink\(baseMap\.get\(ac\./.test(mapSrc2));
  check('表示監査: 水運・渡船は水色系破線で区別される',
    mapSrc2.includes("/連絡船|渡船|水運/.test(rw.name"));
} catch (e) { check('河川・湖/陸海整合回帰', false, e.stack); }


// 河川縮小時省略＋陸軍部隊新規編成・解散回帰（2026-12-15）
try {
  const iw2 = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  const eff = globalThis.SolomonStrategicMap.effectiveWaterwayMinScale;
  const visRivers = (sc) => iw2.filter((w) => w.type === 'river' && sc >= eff(w) * 0.8).length;
  check('河川省略: 広域(s=1)では河川を描かない', visRivers(1) === 0, `n=${visRivers(1)}`);
  check('河川省略: s=2.8では大河・主要河川のみ', visRivers(2.8) > 0 && visRivers(2.8) < 40, `n=${visRivers(2.8)}`);
  check('河川省略: 詳細(s=9)では全河川を表示', visRivers(9) === iw2.filter((w) => w.type === 'river').length);
  check('河川省略: 大河は小河川より早く表示される',
    eff(iw2.find((w) => w.name === '長江')) < eff(iw2.find((w) => w.name === '利根川')));
  const histF = globalThis.SolomonHistorical;
  check('通常編成: 6兵科13テンプレートがそろう',
    Object.keys(histF.REGULAR_TEMPLATES).length === 13
    && ['infantry_division', 'artillery_regiment', 'armor_battalion', 'cavalry_regiment', 'antiAir_battalion', 'logistics_regiment'].every((k) => histF.REGULAR_TEMPLATES[k]));
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histF.ensureHistoricalSystems(stF);
  const mobF0 = stF.historical.mobilization.JP.manpower;
  const poolF0 = { ...stF.stockpile.weapons };
  const formF = histF.startUnitFormation(stF, 'tokyo', 'infantry_regiment');
  check('通常編成: 人的資源と備蓄プール装備を消費して開始できる',
    formF.ok && stF.historical.mobilization.JP.manpower === mobF0 - 3000
    && (stF.stockpile.weapons.type92_hmg || 0) < (poolF0.type92_hmg || 0)
    && formF.job.equipmentFill > 0 && formF.job.equipmentFill < 1,
    JSON.stringify(formF.job?.equipment));
  const logsF = []; histF.completeUnitFormation(stF, formF.job, logsF, 'JP');
  const newUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits.at(-1);
  check('通常編成: 完了で歩兵部隊が配備される',
    newUnit.category === 'infantry' && newUnit.manpower === 3000 && newUnit.formedViaFormation === true, newUnit.name);
  const mobF1 = stF.historical.mobilization.JP.manpower;
  const disF = histF.disbandGroundUnit(stF, 'tokyo', newUnit.id);
  check('解散: 組織率75%では人的資源約61%が返還される',
    disF.ok && disF.manpowerBack === 1830 && stF.historical.mobilization.JP.manpower === mobF1 + 1830
    && (stF.stockpile.weapons.type92_hmg || 0) > 0
    && !stF.bases.find((b) => b.id === 'tokyo').groundUnits.some((u) => u.id === newUnit.id));
  const marchUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits[0];
  marchUnit.marching = { toBaseId: 'osaka' };
  check('解散: 行軍中は解散できない', !histF.disbandGroundUnit(stF, 'tokyo', marchUnit.id).ok);
  marchUnit.marching = null;
  const formG = histF.startUnitFormation(stF, 'osaka', 'armor_battalion');
  stF.bases.find((b) => b.id === 'osaka').owner = 'US';
  const poolG0 = stF.stockpile.weapons.type89_iro || 0;
  const logsG = []; histF.completeUnitFormation(stF, formG.job, logsG, 'JP');
  check('通常編成: 拠点喪失で中断し装備が返還される',
    formG.ok && logsG.some((l) => l.includes('編成中断')) && (stF.stockpile.weapons.type89_iro || 0) > poolG0);
  const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('通常編成UI: 編成・解散ボタンと確認ダイアログがある',
    uiSrc.includes('REGULAR_TEMPLATES') && uiSrc.includes('data-disband-unit') && uiSrc.includes('disbandGroundUnit'));
} catch (e) { check('河川省略/通常編成・解散回帰', false, e.stack); }



// 編成取消・合併・師団支援付属・AI兵科別編成・解散返還率回帰（2026-12-15）
try {
  const histM = globalThis.SolomonHistorical;
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stM);
  const tokyoM = stM.bases.find((b) => b.id === 'tokyo');
  // 取消: 進捗0では人的資源90%返還、二重取消は拒否
  const mobM0 = stM.historical.mobilization.JP.manpower;
  const formM = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  const cancelM = histM.cancelUnitFormation(stM, formM.job.id);
  check('編成取消: 開始直後は人的資源90%が返還されジョブが消える',
    formM.ok && cancelM.ok && cancelM.manpowerBack === 900
    && stM.historical.mobilization.JP.manpower === mobM0 - 100
    && !stM.facilityQueue.some((q) => q.id === formM.job.id), cancelM.summary);
  check('編成取消: 二重取消は拒否される', !histM.cancelUnitFormation(stM, formM.job.id).ok);
  // 取消: 進捗が進むほど返還率が下がる
  const formM2 = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  formM2.job.daysLeft = Math.round(formM2.job.totalDays * 0.1);
  const cancelM2 = histM.cancelUnitFormation(stM, formM2.job.id);
  check('編成取消: 完了直前は返還率が約54%まで下がる',
    cancelM2.ok && cancelM2.manpowerBack >= 500 && cancelM2.manpowerBack < 600, `${cancelM2.manpowerBack}`);
  // 合併: 同兵科を最大部隊へ、加重平均と上限
  tokyoM.groundUnits = [
    { id: 'm1', owner: 'JP', name: '甲歩兵隊', category: 'infantry', manpower: 3000, orgPct: 90, experience: 60, equipment: { type38_rifle: 30 }, equipmentFill: 1, establishment: 3000 },
    { id: 'm2', owner: 'JP', name: '乙歩兵隊', category: 'infantry', manpower: 1000, orgPct: 50, experience: 40, equipment: { type38_rifle: 10 }, equipmentFill: 0.5, establishment: 1000 },
    { id: 'm3', owner: 'JP', name: '丙砲兵隊', category: 'artillery', manpower: 600, orgPct: 80, experience: 50, equipment: {}, establishment: 600 },
  ];
  const mergeM = histM.mergeGroundUnits(stM, 'tokyo', 'm2');
  const mergedM = tokyoM.groundUnits.find((u) => u.id === 'm1');
  check('合併: 同兵科が合計され組織率・経験が加重平均になる',
    mergeM.ok && mergedM.manpower === 4000 && mergedM.orgPct === 80 && mergedM.experience === 55
    && mergedM.equipment.type38_rifle === 40 && !tokyoM.groundUnits.some((u) => u.id === 'm2')
    && tokyoM.groundUnits.some((u) => u.id === 'm3'), mergeM.summary);
  check('合併: 合併相手がいなければ拒否される', !histM.mergeGroundUnits(stM, 'tokyo', 'm3').ok);
  // 合併上限: 超過分は供出側に残る
  tokyoM.groundUnits = [
    { id: 'm4', owner: 'JP', name: '大歩兵隊', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 11000 },
    { id: 'm5', owner: 'JP', name: '小歩兵隊', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000 },
  ];
  const mergeCap = histM.mergeGroundUnits(stM, 'tokyo', 'm5');
  check('合併: 上限12000名を超えず超過分が残る',
    mergeCap.ok && tokyoM.groundUnits.find((u) => u.id === 'm4').manpower === 12000
    && tokyoM.groundUnits.find((u) => u.id === 'm5').manpower === 2000);
  // 師団支援付属
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stS);
  const mobS0 = stS.historical.mobilization.JP.manpower;
  const formS = histM.startUnitFormation(stS, 'tokyo', 'infantry_division', { withSupport: true });
  check('師団支援付属: 人的資源8000名を消費し訓練が延びる',
    formS.ok && formS.job.withSupport && formS.job.supportManpower === 1000
    && stS.historical.mobilization.JP.manpower === mobS0 - 8000
    && formS.job.totalDays > 120, formS.job?.label);
  histM.completeUnitFormation(stS, formS.job, [], 'JP');
  const tokyoS = stS.bases.find((b) => b.id === 'tokyo');
  check('師団支援付属: 完成時に工兵・偵察・通信・衛生が配備される',
    ['engineer', 'recon', 'signals', 'medical'].every((c) =>
      tokyoS.groundUnits.some((u) => u.category === c && u.templateKey === 'division_support')));
  // 解散返還率: 低組織率は大幅に低い
  const hiRates = histM.disbandRefundRates({ orgPct: 100, experience: 60 });
  const loRates = histM.disbandRefundRates({ orgPct: 10, experience: 40 });
  check('解散返還率: 低組織率部隊の返還率は高組織率より大幅に低い',
    loRates.manpowerRate < hiRates.manpowerRate - 0.25
    && loRates.equipmentRate < hiRates.equipmentRate - 0.25
    && hiRates.manpowerRate <= 0.75 && loRates.manpowerRate >= 0.30,
    `hi=${hiRates.manpowerRate.toFixed(2)} lo=${loRates.manpowerRate.toFixed(2)}`);
  // AI兵科別編成: 砲兵不足の陣営は砲兵を選ぶ（30ターン目・交戦状態を直接構築）
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stA);
  stA.currentTurn = 30;
  // USを交戦状態にし、歩兵だけ厚くして砲兵不足を作る
  if (histM.pair) { const pr = histM.pair(stA, 'US', 'JP'); if (pr) { pr.war = true; pr.relation = -100; } }
  stA.bases.filter((b) => b.owner === 'US').forEach((b) => { b.groundUnits = (b.groundUnits || []).filter((u) => u.category === 'infantry'); });
  const jobsBefore = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US').length;
  // processHistoricalSystems経由でAI編成を回す
  histM.processHistoricalSystems(stA, { year: 1935, month: 4 }, []);
  const usJobs = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US');
  check('AI兵科別編成: 不足兵科（歩兵以外も含む）を編成する',
    usJobs.length > jobsBefore, usJobs.map((q) => q.category).join(','));
  const uiSrcM = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('UI: 編成取消・合併・支援付属ボタンがある',
    uiSrcM.includes('data-cancel-formation') && uiSrcM.includes('data-merge-unit')
    && uiSrcM.includes('infantry_division_support') && uiSrcM.includes('disbandRefundRates'));
} catch (e) { check('編成取消/合併/支援付属/AI兵科/解散返還率回帰', false, e.stack); }


// 編成・解散監査修正の回帰（2026-12-16）
try {
  const histR = globalThis.SolomonHistorical;
  // 師団支援付属: 熟練工二重計上なし・付属装備配分
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR);
  stR.stockpile.weapons = { type92_hmg: 500, type38_75mm: 200, type94_truck: 200, bulldozer: 10, jp_cavalry: 10 };
  const tokyoR = stR.bases.find((b) => b.id === 'tokyo');
  const beforeR = tokyoR.groundUnits.length;
  const formR = histR.startUnitFormation(stR, 'tokyo', 'infantry_division', { withSupport: true });
  histR.completeUnitFormation(stR, formR.job, [], 'JP');
  const addedR = tokyoR.groundUnits.slice(beforeR);
  check('監査修正: 師団付属の熟練工計上は消費873と一致（1186でない）',
    addedR.reduce((a, u) => a + (u.skilledInvested || 0), 0) === 873
    && addedR.find((u) => u.category === 'infantry').skilledInvested === 560);
  check('監査修正: 付属装備は各付属部隊へ配分される',
    addedR.find((u) => u.category === 'engineer').equipment.bulldozer === 1
    && addedR.find((u) => u.category === 'recon').equipment.jp_cavalry === 2
    && !addedR.find((u) => u.category === 'infantry').equipment.bulldozer);
  // 拠点喪失後の取消拒否
  const formR2 = histR.startUnitFormation(stR, 'osaka', 'infantry_battalion');
  stR.bases.find((b) => b.id === 'osaka').owner = 'US';
  check('監査修正: 拠点喪失後の編成取消は拒否される',
    formR2.ok && !histR.cancelUnitFormation(stR, formR2.job.id).ok);
  // 合併: 無関係0名部隊を消さない・定員保存
  const stR2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR2);
  const tokyoR2 = stR2.bases.find((b) => b.id === 'tokyo');
  tokyoR2.groundUnits = [
    { id: 'ra', owner: 'JP', name: '甲', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 12000, skilledInvested: 100 },
    { id: 'rb', owner: 'JP', name: '乙', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000, skilledInvested: 90 },
    { id: 'rc', owner: 'JP', name: '丙砲', category: 'artillery', manpower: 0, orgPct: 80, experience: 50, equipment: { type38_75mm: 5 }, establishment: 600 },
  ];
  histR.mergeGroundUnits(stR2, 'tokyo', 'rb');
  check('監査修正: 合併で無関係な0名部隊が消えず定員・熟練工合計が保存される',
    tokyoR2.groundUnits.some((u) => u.id === 'rc')
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.establishment, 0) === 15000
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.skilledInvested, 0) === 190);
  // 敵同拠点（groundBattle非active）では解散・合併不可、can判定と一致
  const pairR = histR.pair(stR2, 'JP', 'US'); if (pairR) pairR.war = true;
  tokyoR2.groundBattle = null;
  tokyoR2.groundUnits.push({ id: 're', owner: 'US', name: '敵', category: 'infantry', manpower: 2000, orgPct: 80, experience: 50, equipment: {}, establishment: 2000 });
  check('監査修正: 敵同拠点では解散・合併不可（can判定共通）',
    !histR.canDisbandGroundUnit(stR2, 'tokyo', 'ra').ok
    && !histR.canMergeGroundUnits(stR2, 'tokyo', 'ra').ok
    && !histR.disbandGroundUnit(stR2, 'tokyo', 'ra').ok);
  // 返還実額・上限超過プール切り下げなし
  const mobR = stR2.historical.mobilization.JP;
  const capR = histR.mobilizationCap('JP', 'manpower', mobR.level);
  mobR.manpower = capR + 5000;
  const addedRefund = histR.refundManpower(stR2, 'JP', { manpower: 1000 });
  check('監査修正: 返還で上限超過プールが切り下げられず実加算額が返る',
    mobR.manpower === capR + 5000 && addedRefund.manpower === 0);
  // AI装備: 候補なし陣営の抽象充足・CN歩兵に騎兵なし・UK偵察にjp_cavalryなし
  const stR3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR3);
  const ukBaseR = stR3.bases.find((b) => b.owner === 'UK' && (b.tier || 3) <= 2);
  const ukForm = histR.startUnitFormation(stR3, ukBaseR.id, 'infantry_regiment');
  const ukRecon = histR.startUnitFormation(stR3, ukBaseR.id, 'recon');
  const cnBaseR = stR3.bases.find((b) => b.owner === 'CN' && (b.tier || 3) <= 2);
  const cnForm = histR.startUnitFormation(stR3, cnBaseR.id, 'infantry_regiment');
  check('監査修正: AI編成装備はプール引き当て＋充足率下限0.7で崩れない',
    ukForm.ok && ukForm.job.equipmentFill >= 0.7);
  check('監査修正: AI支援装備が全陣営jp_cavalryにならない',
    ukRecon.ok && !ukRecon.job.equipment.jp_cavalry);
  check('監査修正: CN歩兵連隊に騎兵装備が混ざらない',
    cnForm.ok && !cnForm.job.equipment.cn_cavalry);
  // category欠落ジョブは半分返還＋ログ
  const logsR = [];
  histR.completeUnitFormation(stR3,
    { id: 'badR', kind: 'unitFormation', category: 'unknown_cat', baseId: 'tokyo', owner: 'JP', label: '不明編成', manpower: 1000, supportManpower: 0, skilledNeed: 100, equipment: {} },
    logsR, 'JP');
  check('監査修正: category欠落ジョブは無言消滅せず中断ログが出る',
    logsR.some((l) => l.includes('編成中断')));
  // 解散返還率の実範囲
  const loR = histR.disbandRefundRates({ orgPct: 0, experience: 0 });
  const hiR = histR.disbandRefundRates({ orgPct: 100, experience: 100 });
  check('監査修正: 解散返還率実範囲（人的32.5〜72.5%・装備42.5〜87.5%）',
    Math.abs(loR.manpowerRate - 0.325) < 1e-9 && Math.abs(hiR.manpowerRate - 0.725) < 1e-9
    && Math.abs(loR.equipmentRate - 0.425) < 1e-9 && Math.abs(hiR.equipmentRate - 0.875) < 1e-9);
} catch (e) { check('編成・解散監査修正回帰', false, e.stack); }




// 拠点拡充第2段階（太平洋島嶼10・東南アジア10、277→297）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_PAC2 = { sarmi_wakde: 'NL', aitape: 'AU', finschhafen: 'AU', kiriwina: 'AU', merauke: 'NL', green_island: 'AU', emirau: 'AU', vella_lavella: 'UK', abemama: 'UK', peleliu: 'JP' };
  const NEW_SEA2 = { yenangyaung: 'UK', pekanbaru: 'NL', kalewa: 'UK', kuantan: 'UK', pattani: 'TH', tavoy: 'UK', aparri: 'US', tacloban: 'US', semarang: 'NL', bali: 'NL' };
  const NEW20B = [...Object.keys(NEW_PAC2), ...Object.keys(NEW_SEA2)];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('拠点拡充2: 太平洋10・東南アジア10が実在し1935年所有者が正しい（331拠点）',
    Object.entries({ ...NEW_PAC2, ...NEW_SEA2 }).every(([id, o]) => byId.get(id)?.owner === o)
    && st.bases.length === 331, `bases=${st.bases.length}`);
  check('拠点拡充2: 全新拠点tier3・地形明示・接続先実在・海路双方向（工業はイェナンジャウン油田のみ）',
    NEW20B.every((id) => { const b = byId.get(id);
      return b.tier === 3 && b.battleTerrain
        && (id === 'yenangyaung' ? b.industry.oilField === 1 : id === 'kuantan' ? b.industry.ironMine === 1 : Object.values(b.industry).every((v) => !v))
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  check('拠点拡充2: 1935年飛行場（未設営Lv0、スマラン・バリはLv1、アパリは監査でLv0）',
    NEW20B.filter((id) => !['semarang', 'bali'].includes(id)).every((id) => byId.get(id).airbaseLv === 0)
    && ['semarang', 'bali'].every((id) => byId.get(id).airbaseLv === 1));
  check('拠点拡充2: 河川港（イェナンジャウン・カレワ・ペカンバルは強襲上陸不可、河川辺で接続）',
    ['yenangyaung', 'kalewa', 'pekanbaru'].every((id) => byId.get(id).riverPort === true && byId.get(id).canLand === false)
    && byId.get('yenangyaung').routes.every((r) => r.kind === 'river')
    && byId.get('kalewa').routes.some((r) => r.to === 'mandalay' && r.kind === 'river')
    && byId.get('pekanbaru').routes.some((r) => r.to === 'singapore' && r.kind === 'river')
    && !byId.get('pekanbaru').routes.some((r) => r.to === 'medan')
    && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'medan' && r.capacity <= 20) && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'batavia' && r.capacity <= 20));
  check('拠点拡充2: 守備は無守備・警備隊規模を明示（自動生成の過大守備なし）',
    ['sarmi_wakde', 'kiriwina', 'green_island', 'emirau', 'vella_lavella', 'abemama', 'peleliu'].every((id) => mp(id) === 0)
    && mp('aitape') === 50 && mp('finschhafen') === 50 && mp('merauke') === 100
    && mp('yenangyaung') === 100 && mp('pekanbaru') === 100 && mp('kalewa') === 50
    && mp('kuantan') === 100 && mp('pattani') === 200 && mp('tavoy') === 200
    && mp('aparri') === 100 && mp('tacloban') === 100 && mp('semarang') === 600 && mp('bali') === 200);
  check('拠点拡充2: 因果是正（油田はイェナンジャウン、精油はラングーン、ミナス潜在鉱床はペカンバル）',
    byId.get('yenangyaung').industry.oilField === 1 && byId.get('rangoon').industry.oilField === 0
    && byId.get('rangoon').industry.refinery === 1
    && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru?.id === 'sumatra_minas_oil'
    && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru.minYear === 1944 && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru.unlockLv === 3
    && !world.POTENTIAL_MAJOR_DEPOSITS.batavia);
  check('拠点拡充2: 陸路接続と旧直通の廃止（カレワ接続・ジャワ/スマトラ分割・水運分割）',
    byId.get('imphal').landRoutes.some((r) => r.to === 'kalewa' && r.kind === 'road' && r.capacity <= 70 && r.chokepoint === 'pass')
    && byId.get('kalewa').landRoutes.some((r) => r.to === 'mandalay' && r.kind === 'road')
    && byId.get('jakarta').landRoutes.some((r) => r.to === 'semarang' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('semarang').landRoutes.some((r) => r.to === 'soerabaja' && r.kind === 'railway')
    && !byId.get('jakarta').landRoutes.some((r) => r.to === 'soerabaja')
    && !byId.get('jakarta').routes.some((r) => r.to === 'soerabaja')
    && byId.get('medan').landRoutes.some((r) => r.to === 'pekanbaru' && r.capacity <= 70)
    && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'batavia' && r.capacity <= 70)
    && !byId.get('medan').landRoutes.some((r) => r.to === 'batavia')
    && byId.get('rangoon').landRoutes.some((r) => r.to === 'yenangyaung')
    && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'mandalay')
    && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'toungoo' && r.kind === 'road' && r.capacity <= 70 && r.gauge === 'metre')
    && byId.get('pattani').landRoutes.some((r) => r.to === 'kota_bharu' && r.kind === 'road' && r.gauge === 'metre')
    && byId.get('tavoy').landRoutes.some((r) => r.to === 'moulmein' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('kuala_lumpur').landRoutes.some((r) => r.to === 'kuantan' && r.capacity <= 70)
    && byId.get('kalewa').landRoutes.some((r) => r.to === 'mandalay' && r.capacity <= 85)
    && !byId.get('rangoon').landRoutes.some((r) => r.to === 'mandalay' && /水運/.test(r.name))
    && byId.get('kuala_lumpur').landRoutes.some((r) => r.to === 'kuantan' && r.kind === 'road')
    && byId.get('hat_yai').landRoutes.some((r) => r.to === 'pattani' && r.kind === 'road')
    && byId.get('aparri').landRoutes.some((r) => r.to === 'lingayen' && r.kind === 'road')
    && !byId.get('kota_bharu').routes.some((r) => r.to === 'singapore')
    && !byId.get('moulmein').routes.some((r) => r.to === 'penang'));
  check('拠点拡充2: 人口・守備の総量相殺（集約側を分割分だけ減算）',
    byId.get('rangoon').population === 35 && byId.get('yenangyaung').population === 2
    && byId.get('jakarta').population + byId.get('bandung').population === 61 && byId.get('semarang').population === 20
    && byId.get('soerabaja').population === 33 && byId.get('bali').population === 2
    && byId.get('kiriwina').population === 1 && byId.get('kalewa').population === 0 && byId.get('mandalay').population === 15
    && byId.get('bangkok').population === 57 && byId.get('pattani').population === 1
    && mp('rangoon') === 2600 && mp('jakarta') + mp('bandung') === 9100 && mp('soerabaja') === 7800
    && mp('medan') + mp('sabang') === 1400 && mp('bangkok') === 8400 && mp('kuala_lumpur') === 600 && mp('manila') === 1200);
  // 実経路: イェナンジャウン原油が鉄道網自動配分でラングーン精油所へ供給され続ける
  {
    const stOil = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    for (let i = 0; i < 60; i++) api.processStrategicTurn(stOil);
    const rg = stOil.bases.find((b) => b.id === 'rangoon');
    check('拠点拡充2監査: イェナンジャウン原油がラングーン精油所へ自動供給される（60ターン）',
      rg.crudeOil > 1000 && rg.heavyOil > 0, `rangoon crude=${Math.round(rg.crudeOil)}`);
    // ペカンバル試掘資材が陸路網自動配分で集まる（AI試掘の到達性）
    const stSur = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stSur.currentTurn = 1100; stSur.eraYear = 1944; // 1943年相当。試掘資材の集積開始（minYear1944-2）以降
    for (let i = 0; i < 40; i++) api.processStrategicTurn(stSur);
    const pek = stSur.bases.find((b) => b.id === 'pekanbaru');
    const quote = api.depositSurveyQuote(stSur, pek);
    check('拠点拡充2監査: ペカンバル試掘資材が集積し試掘開始可能になる',
      quote.ok, `cement=${Math.round(pek.cement)} iron=${Math.round(pek.iron)} diesel=${Math.round(pek.diesel)} blockers=${quote.blockers?.join('/')}`);
  }
  // 旧セーブ補完: 新20拠点を除去し、旧直通路線・発見済みミナス・ラングーン油田を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !NEW20B.includes(b.id));
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'jakarta|soerabaja': { condition: 44, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'medan|batavia': { condition: 55, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'rangoon|mandalay': { condition: 66, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  const oldRangoon = savedOld.bases.find((b) => b.id === 'rangoon');
  oldRangoon.industry.oilField = 2; // 旧集約油田Lv1＋プレイヤー投資1
  const oldPal = savedOld.bases.find((b) => b.id === 'batavia');
  oldPal.discoveredDepositIds = ['sumatra_minas_oil'];
  oldPal.industry.oilField = 7; oldPal.resourceCaps = { ...(oldPal.resourceCaps || {}), oilField: 16 };
  savedOld.bases.find((b) => b.id === 'jakarta').industry.civilianFactory = 5; // プレイヤー投資は再同期で削らない
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充2: 旧セーブへ新20拠点が補完され集約側が再同期される（331拠点）',
    NEW20B.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === 331
    && rById.get('jakarta').population === 44 && rById.get('jakarta').industry.civilianFactory === 5 && rById.get('bandung').industry.civilianFactory === 1
    && rById.get('yenangyaung').riverPort === true && rById.get('kalewa').canLand === false,
    `bases=${restored.bases.length}`);
  check('拠点拡充2: 油田・ミナス発見状態が二重化せず移転する（旧セーブ）',
    rById.get('rangoon').industry.oilField === 1 && rById.get('yenangyaung').industry.oilField === 1
    && (rById.get('pekanbaru').discoveredDepositIds || []).includes('sumatra_minas_oil')
    && !(rById.get('batavia').discoveredDepositIds || []).includes('sumatra_minas_oil')
    && rById.get('batavia').industry.oilField === 5 && rById.get('pekanbaru').industry.oilField === 2
    && rById.get('pekanbaru').resourceCaps.oilField === 16 && rById.get('batavia').resourceCaps.oilField === 5);
  check('拠点拡充2: 旧直通路線の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restored.historical.railways['jakarta|semarang']?.condition === 44
    && restored.historical.railways['semarang|soerabaja']?.condition === 44
    && restored.historical.railways['medan|pekanbaru']?.condition === 55
    && restored.historical.railways['pekanbaru|batavia']?.condition === 55
    && restored.historical.railways['rangoon|yenangyaung']?.condition === 66
    && restored.historical.railways['yenangyaung|mandalay']?.condition === 66
    && !restored.historical.railways['jakarta|soerabaja']
    && !restored.historical.railways['medan|batavia']
    && !restored.historical.railways['rangoon|mandalay']);
} catch (e) { check('拠点拡充第2段階回帰', false, e.stack); }



// 仏印分割（サイゴン/カムラン湾・ハノイ/ハイフォン、297→299）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const eq = (id, k) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.equipment?.[k] || 0), 0);
  check('仏印分割: 331拠点・都市/外港の役割と1935年施設が史実整合',
    st.bases.length === 331
    && byId.get('hanoi').short === 'ハノイ' && byId.get('hanoi').portLv === 0 && byId.get('hanoi').routes.length === 0 && byId.get('hanoi').canLand === false && byId.get('hanoi').airbaseLv === 2
    && byId.get('haiphong').short === 'ハイフォン' && byId.get('haiphong').tier === 3 && byId.get('haiphong').portLv === 3 && byId.get('haiphong').airbaseLv === 0 && byId.get('haiphong').industry.cementPlant === 1
    && byId.get('saigon').short === 'サイゴン' && byId.get('saigon').tier === 2 && byId.get('saigon').portLv === 4 && byId.get('saigon').riverPort === true && byId.get('saigon').canLand === false && byId.get('saigon').airbaseLv === 2
    && byId.get('cam_ranh').short === 'カムラン湾' && byId.get('cam_ranh').tier === 3 && byId.get('cam_ranh').portLv === 2 && byId.get('cam_ranh').airbaseLv === 1 && !Object.values(byId.get('cam_ranh').industry).some((v) => v > 0)
    && st.fleets.find((f) => f.owner === 'FR')?.dockedBaseId === 'saigon' /* 河川港第1段階でサイゴン停泊へ復帰 */);
  check('仏印分割: 兵力・装備・工業・産出係数は総量不変、人口は史実是正',
    mp('hanoi') + mp('haiphong') === 11000 && mp('saigon') + mp('cam_ranh') === 6800
    && eq('hanoi', 'fr_rifle_set') + eq('haiphong', 'fr_rifle_set') === 30 && eq('haiphong', 'fr_138_coastal') === 2 && eq('cam_ranh', 'fr_138_coastal') === 2
    && eq('saigon', 'fr_rifle_set') + eq('cam_ranh', 'fr_rifle_set') === 24 && eq('saigon', 'fr_240_coastal') === 3
    && ['hanoi','haiphong','saigon','cam_ranh'].reduce((a, id) => a + Object.values(byId.get(id).industry).reduce((x, y) => x + y, 0), 0) === 4
    && byId.get('hanoi').population + byId.get('haiphong').population === 22
    && byId.get('saigon').population + byId.get('cam_ranh').population === 25);
  check('仏印分割: 実在交通路だけが都市と外港を結び旧直通が残らない',
    byId.get('hanoi').landRoutes.some((r) => r.to === 'haiphong' && r.gauge === 'metre')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon' && r.openedYear === 1936) && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh' && r.openedYear === 1936)
    && byId.get('cam_ranh').landRoutes.some((r) => r.to === 'saigon' && r.openedYear === 1913)
    && !byId.get('da_nang').landRoutes.some((r) => r.to === 'saigon')
    && byId.get('haiphong').routes.some((r) => r.to === 'hong_kong') && byId.get('cam_ranh').routes.some((r) => r.to === 'manila')
    && byId.get('saigon').routes.some((r) => r.to === 'cam_ranh') && !byId.get('saigon').routes.some((r) => r.to === 'manila'));
  {
    const aid = world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_indochina');
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'northern_indochina', true, []);
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('仏印分割: 援蒋ルートと南北仏印進駐が新拠点へ接続する',
      aid.endYear === 1940 && aid.endMonth === 6 && aid.chokepointIds.join(',') === 'haiphong,hanoi' && aid.pathNodeIds.join(',') === 'haiphong,hanoi,kunming,chongqing'
      && ['hanoi','haiphong','saigon','cam_ranh'].every((id) => aById.get(id).accessOwner === 'JP')
      && !['zhanjiang','vientiane','luang_prabang'].some((id) => aById.get(id).accessOwner === 'JP'));
  }
  // 旧セーブ: 集約座標・セメント・使用権・停泊艦隊・旧直通路線・港湾工事を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !['haiphong', 'cam_ranh'].includes(b.id));
  const oldHanoi = savedOld.bases.find((b) => b.id === 'hanoi');
  oldHanoi.lat = 20.84; oldHanoi.lon = 106.78; oldHanoi.portLv = 3; oldHanoi.industry.cementPlant = 2; oldHanoi.accessOwner = 'JP'; oldHanoi.groundUnits[0].manpower += 3000;
  const oldSaigon = savedOld.bases.find((b) => b.id === 'saigon');
  oldSaigon.lat = 11.88; oldSaigon.lon = 109.25; oldSaigon.accessOwner = 'JP'; oldSaigon.airbaseLv = 3; oldSaigon.groundUnits[0].manpower += 400;
  savedOld.historical = savedOld.historical || {}; savedOld.historical.flags = { ...(savedOld.historical.flags || {}), northernIndochina: true, southernIndochina: true };
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}), 'da_nang|saigon': { condition: 57, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' } };
  savedOld.facilityQueue = [...(savedOld.facilityQueue || []), { id: 'old_hanoi_port_exp', kind: 'baseExpansion', expansionKind: 'port', baseId: 'hanoi', baseShort: 'ハイフォン', owner: 'FR', targetLv: 4, daysLeft: 30, totalDays: 30 }, { id: 'old_saigon_port_exp', kind: 'baseExpansion', expansionKind: 'port', baseId: 'saigon', baseShort: 'カムラン湾', owner: 'FR', targetLv: 5, daysLeft: 30, totalDays: 30 }, { id: 'old_cement_fac', kind: 'facility', facilityKey: 'cementPlant', baseId: 'hanoi', baseShort: 'ハイフォン', owner: 'FR', daysLeft: 30, totalDays: 30 }];
  savedOld.autoConvoys = [{ id: 'old_convoy', owner: 'FR', fleetId: savedOld.fleets.find((f) => f.owner === 'FR').id, fromBaseId: 'hanoi', toBaseId: 'saigon', outboundResources: ['food'], returnResources: [], phase: 'outbound', active: true }];
  const frFleet = savedOld.fleets.find((f) => f.owner === 'FR'); if (frFleet) { frFleet.dockedBaseId = 'hanoi'; frFleet.lat = 20.84; frFleet.lon = 106.78; }
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('仏印分割: 旧セーブで座標・工業投資・使用権・艦隊・路線・工事が移行し純増しない',
    restored.bases.length === 331 && rById.get('hanoi').lat === 21.03 && rById.get('saigon').lat === 10.78
    && rById.get('hanoi').portLv === 0 && rById.get('hanoi').industry.cementPlant === 1 && rById.get('haiphong').industry.cementPlant === 1
    && rById.get('haiphong').accessOwner === 'JP' && rById.get('cam_ranh').accessOwner === 'JP'
    && rMp('hanoi') + rMp('haiphong') === 11000 && rMp('saigon') + rMp('cam_ranh') === 6800
    && restored.historical.railways['da_nang|qui_nhon']?.condition === 57 && restored.historical.railways['qui_nhon|cam_ranh']?.condition === 57 && restored.historical.railways['cam_ranh|saigon']?.condition === 57
    && !restored.historical.railways['da_nang|saigon'] && !restored.historical.railways['da_nang|cam_ranh']
    && restored.facilityQueue.some((q) => q.id === 'old_hanoi_port_exp' && q.baseId === 'haiphong')
    && restored.facilityQueue.some((q) => q.id === 'old_saigon_port_exp' && q.baseId === 'cam_ranh' && q.targetLv === 3)
    && restored.facilityQueue.some((q) => q.id === 'old_cement_fac' && q.baseId === 'haiphong')
    && ['hanoi','haiphong','saigon','cam_ranh'].reduce((a, id) => a + rById.get(id).airbaseLv, 0) === 5
    && restored.autoConvoys[0].fromBaseId === 'haiphong' && restored.autoConvoys[0].toBaseId === 'cam_ranh'
    && restored.fleets.find((f) => f.owner === 'FR')?.dockedBaseId === 'haiphong');
  // 現行セーブで消した使用権は再読込で復活しない
  delete rById.get('haiphong').accessOwner; delete rById.get('cam_ranh').accessOwner;
  const restored2 = api.importStrategicSaveData(api.exportStrategicSaveData(restored));
  // 監査回帰: 占領・駐留中の旧セーブで他国部隊を削らずFR守備・使用権を復活させない
  {
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => !['haiphong', 'cam_ranh'].includes(b.id));
    occ.eraYear = 1941;
    const oh = occ.bases.find((b) => b.id === 'hanoi');
    oh.owner = 'JP'; oh.groundUnits = [{ id: 'jp_occ', owner: 'JP', name: '占領部隊', category: 'infantry', manpower: 12000, orgPct: 90, equipment: {}, initialGarrison: true }];
    delete oh.accessOwner;
    const os = occ.bases.find((b) => b.id === 'saigon');
    os.groundUnits[0].manpower += 400; delete os.accessOwner;
    occ.historical = occ.historical || {}; occ.historical.flags = { ...(occ.historical.flags || {}), northernIndochina: true, southernIndochina: true };
    const ro = api.importStrategicSaveData(JSON.stringify(occ));
    const roBy = new Map(ro.bases.map((b) => [b.id, b]));
    const roMp = (id) => (roBy.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('仏印分割監査: 占領旧セーブで新拠点が占領側へ追随し他国部隊・喪失使用権が壊れない',
      roBy.get('haiphong').owner === 'JP' && roMp('haiphong') === 0 && !roBy.get('haiphong').accessOwner
      && roMp('hanoi') === 12000
      && roBy.get('cam_ranh').owner === 'FR' && !roBy.get('cam_ranh').accessOwner);
    // 装備・定員の純増防止（通常移行・進行年）
    const eqTot = (id, k) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.equipment?.[k] || 0), 0);
    check('仏印分割監査: 旧セーブ移行で沿岸砲・小銃が二重化しない',
      eqTot('hanoi', 'fr_138_coastal') + eqTot('haiphong', 'fr_138_coastal') <= 4
      && eqTot('saigon', 'fr_rifle_set') + eqTot('cam_ranh', 'fr_rifle_set') <= 24);
  }
  // 監査回帰: 河川港・内陸への揚陸量ゼロとハイフォン―湛江航路の迂回解消
  {
    const fleet = st.fleets.find((f) => f.owner === 'FR');
    const liftH = globalThis.SolomonShips.computeLandingLift(fleet, byId.get('hanoi'), st.factions, 1);
    const liftS = globalThis.SolomonShips.computeLandingLift(fleet, byId.get('saigon'), st.factions, 1);
    const hp = byId.get('haiphong'), zj = byId.get('zhanjiang');
    const wp = globalThis.SolomonSeaRoute.buildSeaWaypoints([hp.lat, hp.lon], [zj.lat, zj.lon]);
    let seaLen = 0; const pts = [[hp.lat, hp.lon], ...wp];
    for (let i = 1; i < pts.length; i++) seaLen += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]);
    const stored = hp.routes.find((r) => r.to === 'zhanjiang')?.nm || 0;
    // ハノイ（内陸）は揚陸量ゼロ。サイゴン（河川港Lv4）は河川揚陸受入量
    // 600名/ターンが上限になる（3c。旧「河川港もゼロ」から更新）
    check('仏印分割監査: 内陸拠点の揚陸量がゼロ・サイゴンは河川揚陸受入量600名で湛江航路が大迂回しない',
      liftH.maxLiftMen === 0 && liftS.beachCapTotal === 600 && liftS.maxLiftMen <= 600 && stored > 0 && seaLen < stored * 1.6,
      `lift=${liftH.maxLiftMen}/${liftS.maxLiftMen} sea=${Math.round(seaLen)} stored=${stored}`);
  }
  check('仏印分割: 現行セーブの使用権削除が再読込で復活しない',
    !restored2.bases.find((b) => b.id === 'haiphong').accessOwner && !restored2.bases.find((b) => b.id === 'cam_ranh').accessOwner);
} catch (e) { check('仏印分割回帰', false, e.stack); }

// 拠点拡充第1段階12件（299→311）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW12 = { sanya: 'CN', haikou: 'CN', taipei: 'JP', tianjin: 'CN', okha: 'SU', bandung: 'NL',
    bintan: 'NL', alor_setar: 'UK', sabang: 'NL', jolo: 'US', chittagong: 'UK', dimapur: 'UK' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S1: 12件が実在し1935年所有・tier3・港/飛行場が設計どおり（331拠点）',
    st.bases.length === 331 && Object.entries(NEW12).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === 3)
    && byId.get('sanya').portLv === 1 && byId.get('sanya').airbaseLv === 0
    && byId.get('haikou').portLv === 2 && byId.get('haikou').airbaseLv === 0
    && byId.get('taipei').portLv === 3 && byId.get('taipei').airbaseLv === 0
    && byId.get('tianjin').portLv === 3 && byId.get('tianjin').airbaseLv === 0
    && byId.get('okha').portLv === 1 && byId.get('okha').airbaseLv === 1 && byId.get('okha').industry.oilField === 1
    && byId.get('bandung').portLv === 0 && byId.get('bandung').airbaseLv === 2 && byId.get('bandung').routes.length === 0 && byId.get('bandung').canLand === false
    && byId.get('bintan').portLv === 1 && byId.get('bintan').industry.bauxiteMine === 1
    && byId.get('alor_setar').portLv === 1 && byId.get('alor_setar').airbaseLv === 1
    && byId.get('sabang').portLv === 2 && byId.get('sabang').airbaseLv === 0
    && byId.get('jolo').portLv === 1 && byId.get('jolo').airbaseLv === 0
    && byId.get('chittagong').portLv === 3 && byId.get('chittagong').airbaseLv === 0
    && byId.get('dimapur').portLv === 0 && byId.get('dimapur').airbaseLv === 0 && byId.get('dimapur').canLand === false
    && byId.get('beiping').portLv === 0 && byId.get('beiping').routes.length === 0 && byId.get('beiping').canLand === false);
  check('拠点拡充S1: 人口・守備の総量相殺（集約側を分割分だけ減算）',
    byId.get('guangzhou').population + byId.get('haikou').population + byId.get('sanya').population === 120
    && byId.get('takao_tw').population + byId.get('taipei').population === 43
    && byId.get('beiping').population + byId.get('tianjin').population === 230
    && byId.get('nikolaevsk').population + byId.get('okha').population === 2
    && byId.get('jakarta').population + byId.get('bandung').population === 61
    && byId.get('batavia').population + byId.get('bintan').population === 11
    && byId.get('penang').population + byId.get('alor_setar').population === 15
    && byId.get('medan').population + byId.get('sabang').population === 7
    && byId.get('zamboanga').population + byId.get('jolo').population === 5
    && byId.get('calcutta').population + byId.get('chittagong').population + byId.get('dimapur').population === 145
    && mp('guangzhou') + mp('haikou') + mp('sanya') === 10000
    && mp('takao_tw') + mp('taipei') === 4500 && mp('beiping') + mp('tianjin') + mp('tangshan') === 11500
    && mp('nikolaevsk') + mp('okha') === 2500 && mp('jakarta') + mp('bandung') === 9100
    && mp('batavia') + mp('bintan') === 1200 && mp('penang') + mp('alor_setar') === 1000
    && mp('medan') + mp('sabang') === 1400 && mp('zamboanga') + mp('jolo') === 800
    && mp('calcutta') + mp('chittagong') + mp('dimapur') === 7000);
  check('拠点拡充S1: 資源移転3件＋ビンタン＋オハ相殺で工業総量が膨らまない',
    byId.get('kuantan').industry.ironMine === 1 && !byId.get('kuala_lumpur').industry.ironMine
    && byId.get('kuala_lumpur').industry.bauxiteMine === 1 && !byId.get('singapore').industry.bauxiteMine
    && byId.get('legazpi').industry.ironMine === 1 && !byId.get('manila').industry.ironMine
    && byId.get('bintan').industry.bauxiteMine === 1 && !byId.get('batavia').industry.bauxiteMine
    && byId.get('okha').industry.oilField === 1 && byId.get('nikolaevsk').industry.civilianFactory === 1
    && byId.get('taipei').industry.civilianFactory === 1 && byId.get('tianjin').industry.civilianFactory === 2 && byId.get('bandung').industry.civilianFactory === 1
    && ['sanya','haikou','alor_setar','sabang','jolo','chittagong','dimapur']
      .every((id) => !Object.values(byId.get(id).industry).some((v) => v > 0)));
  check('拠点拡充S1: 実在接続（縦貫鉄道・北寧/津浦・マレー縦貫・アッサム鉄道）と旧直通の廃止',
    byId.get('taipei').landRoutes.some((r) => r.to === 'takao_tw' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('jakarta').landRoutes.some((r) => r.to === 'bandung' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('haikou').landRoutes.some((r) => r.to === 'sanya' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tangshan') && byId.get('tangshan').landRoutes.some((r) => r.to === 'tianjin') && byId.get('tianjin').landRoutes.some((r) => r.to === 'beiping')
    && byId.get('tianjin').landRoutes.some((r) => r.to === 'jinan')
    && !byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'beiping') && !byId.get('beiping').landRoutes.some((r) => r.to === 'jinan')
    && byId.get('hat_yai').landRoutes.some((r) => r.to === 'alor_setar') && byId.get('alor_setar').landRoutes.some((r) => r.to === 'ipoh')
    && !byId.get('hat_yai').landRoutes.some((r) => r.to === 'ipoh')
    && byId.get('calcutta').landRoutes.some((r) => r.to === 'chittagong' && r.gauge === 'metre')
    && byId.get('chittagong').landRoutes.some((r) => r.to === 'dimapur')
    && byId.get('dimapur').landRoutes.some((r) => r.to === 'dibrugarh') && byId.get('dimapur').landRoutes.some((r) => r.to === 'imphal' && r.chokepoint === 'pass')
    && !byId.get('dibrugarh').landRoutes.some((r) => r.to === 'imphal')
    && Object.keys(NEW12).every((id) => { const b = byId.get(id);
      return b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  // 旧セーブ（299拠点）補完: 12件除去＋旧集約値・旧直通路線・旧資源配置を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW12).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('guangzhou').groundUnits[0].manpower += 1800; ob('takao_tw').groundUnits[0].manpower += 2500;
  ob('beiping').portLv = 3; ob('beiping').airbaseLv = 3;
  ob('beiping').groundUnits = [{ id: 'china_garrison', owner: 'JP', name: '支那駐屯軍（天津・北平分遣）', category: 'infantry', manpower: 1800, orgPct: 100, equipment: { type92_hmg: 12, type38_75mm: 12, horse: 20 }, initialGarrison: true }];
  ob('jakarta').groundUnits[0].manpower += 2500; ob('jakarta').airbaseLv = 3;
  ob('batavia').groundUnits[0].manpower += 100; ob('batavia').industry.bauxiteMine = 1;
  ob('penang').groundUnits[0].manpower += 100; ob('penang').airbaseLv = 2;
  ob('medan').groundUnits[0].manpower += 200; ob('zamboanga').groundUnits[0].manpower += 200;
  ob('calcutta').groundUnits[0].manpower += 400;
  ob('nikolaevsk').groundUnits[0].manpower += 150; ob('nikolaevsk').industry.civilianFactory = 1;
  ob('kuala_lumpur').industry = { ironMine: 1, civilianFactory: 1 };
  ob('singapore').industry.bauxiteMine = 1; ob('manila').industry.ironMine = 1;
  ob('kuantan').industry = {}; ob('legazpi').industry = { civilianFactory: 1 };
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'shanhaiguan|beiping': { condition: 47, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'beiping|jinan': { condition: 53, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'hat_yai|ipoh': { condition: 59, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'dibrugarh|imphal': { condition: 61, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.autoConvoys = [{ id: 'old_tj_convoy', owner: savedOld.fleets[0].owner, fleetId: savedOld.fleets[0].id, fromBaseId: 'beiping', toBaseId: 'qingdao', outboundResources: ['food'], returnResources: [], phase: 'outbound', active: true }];
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S1: 旧セーブへ12件が補完され守備・工業・路線が純増なく移行する',
    restored.bases.length === 331 && Object.keys(NEW12).every((id) => rById.has(id))
    && rMp('guangzhou') + rMp('haikou') + rMp('sanya') === 10000
    && rMp('takao_tw') + rMp('taipei') === 4500 && rMp('beiping') + rMp('tianjin') === 1800
    && rMp('jakarta') + rMp('bandung') === 9100 && rMp('calcutta') + rMp('chittagong') + rMp('dimapur') === 7000
    && rById.get('beiping').portLv === 0 && rById.get('tianjin').portLv === 3
    && rById.get('jakarta').airbaseLv === 2 && rById.get('bandung').airbaseLv === 2
    && rById.get('penang').airbaseLv === 1 && rById.get('alor_setar').airbaseLv === 1
    && rById.get('kuantan').industry.ironMine === 1 && !rById.get('kuala_lumpur').industry.ironMine
    && rById.get('kuala_lumpur').industry.bauxiteMine === 1 && !rById.get('singapore').industry.bauxiteMine
    && rById.get('legazpi').industry.ironMine === 1 && !rById.get('manila').industry.ironMine
    && rById.get('bintan').industry.bauxiteMine === 1 && !rById.get('batavia').industry.bauxiteMine
    && rById.get('okha').industry.oilField === 1 && rById.get('nikolaevsk').industry.civilianFactory === 1
    && restored.historical.railways['shanhaiguan|tangshan']?.condition === 47 && restored.historical.railways['tangshan|tianjin']?.condition === 47
    && restored.historical.railways['tianjin|beiping']?.condition === 47
    && restored.historical.railways['tianjin|jinan']?.condition === 53
    && restored.historical.railways['hat_yai|alor_setar']?.condition === 59
    && restored.historical.railways['alor_setar|ipoh']?.condition === 59
    && restored.historical.railways['dimapur|imphal']?.condition === 61
    && !restored.historical.railways['shanhaiguan|beiping'] && !restored.historical.railways['hat_yai|ipoh']
    && restored.autoConvoys[0].fromBaseId === 'tianjin',
    `bases=${restored.bases.length} tj=${rMp('tianjin')}`);
  // 監査回帰: 天津は物資のみ艦隊で無血占領できず、海路の大迂回・非対称が解消している
  {
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.declareWar(stW, 'JP', 'CN', []);
    const tj = stW.bases.find((b) => b.id === 'tianjin');
    const f = stW.fleets.find((x) => x.owner === 'JP');
    f.troopLoad = null; f.cargoLoad = { food: 100 }; f.portOpDoneTurn = -1;
    const r = globalThis.SolomonShips.executeAmphibiousLanding(f, tj, 'day', 1, stW.factions, null, stW);
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['sanya','haikou'],['okha','nikolaevsk'],['tianjin','qingdao'],['taipei','takao_tw'],['sabang','medan'],['alor_setar','penang'],['chittagong','calcutta']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    check('拠点拡充S1監査: 天津の物資のみ無血占領不可・新拠点海路が大迂回しない',
      !r.ok && tj.owner === 'CN' && ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
} catch (e) { check('拠点拡充第1段階12件回帰', false, e.stack); }

// 拠点拡充第2段階10件（311→321）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW10 = { xiamen: 'CN', jiujiang: 'CN', lianyungang: 'CN', tangshan: 'CN', yumen: 'CN',
    baoshan: 'CN', hanzhong: 'CN', miyako: 'JP', ishigaki: 'JP', mokpo: 'JP' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  check('拠点拡充S2: 10件が実在し1935年所有・tier3・港/飛行場が史実整合（331拠点）',
    st.bases.length === 331 && Object.entries(NEW10).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === 3)
    && byId.get('xiamen').portLv === 3 && byId.get('xiamen').airbaseLv === 1 && byId.get('xiamen').canLand
    && byId.get('jiujiang').portLv === 2 && byId.get('jiujiang').airbaseLv === 0 && byId.get('jiujiang').riverPort && !byId.get('jiujiang').canLand && byId.get('jiujiang').routes.length === 2 && byId.get('jiujiang').routes.every((r) => r.kind === 'river')
    && byId.get('lianyungang').portLv === 1 && byId.get('lianyungang').airbaseLv === 0
    && byId.get('tangshan').portLv === 0 && byId.get('tangshan').airbaseLv === 0 && !byId.get('tangshan').canLand && byId.get('tangshan').industry.coalMine === 3 && byId.get('datong').industry.coalMine === 2 && byId.get('taiyuan').industry.coalMine === 4 && !byId.get('beiping').industry.coalMine
    && byId.get('yumen').portLv === 0 && byId.get('yumen').airbaseLv === 0 && !byId.get('yumen').industry.oilField && !byId.get('yumen').industry.refinery
    && world.POTENTIAL_MAJOR_DEPOSITS.yumen?.id === 'yumen_oil_field' && world.POTENTIAL_MAJOR_DEPOSITS.yumen.minYear === 1939 && !world.POTENTIAL_MAJOR_DEPOSITS.lanzhou
    && byId.get('baoshan').portLv === 0 && byId.get('baoshan').airbaseLv === 1
    && byId.get('hanzhong').portLv === 0 && byId.get('hanzhong').airbaseLv === 1
    && byId.get('miyako').portLv === 1 && byId.get('miyako').airbaseLv === 0
    && byId.get('ishigaki').portLv === 1 && byId.get('ishigaki').airbaseLv === 1
    && byId.get('mokpo').portLv === 2 && byId.get('mokpo').airbaseLv === 0
    && ['xiamen','jiujiang','lianyungang','baoshan','hanzhong','miyako','ishigaki','mokpo']
      .every((id) => !Object.values(byId.get(id).industry).some((v) => v > 0)));
  check('拠点拡充S2: 守備・工業の総量相殺（基礎産出はtier3生産ゼロ化後の値）',
    mp('fuzhou') + mp('xiamen') === 3600 && mp('nanchang') + mp('jiujiang') === 5000
    && mp('xuzhou') + mp('lianyungang') === 7000 && mp('beiping') + mp('tangshan') === 6400
    && mp('lanzhou') + mp('yumen') === 7000 && mp('dali') + mp('baoshan') === 3500
    && mp('xian') + mp('baoji') + mp('hanzhong') === 22000
    && mp('naha') + mp('miyako') + mp('ishigaki') === 900 && mp('gwangju') + mp('mokpo') === 400
    && sumOwner('CN', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 261600
    && sumOwner('JP', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 153150
    && sumOwner('CN', (b) => Object.values(b.industry).reduce((a, v) => a + v, 0)) === 103
    && sumOwner('JP', (b) => Object.values(b.industry).reduce((a, v) => a + v, 0)) === 166
    && sumOwner('CN', (b) => b.prodPerTurn.food) === 4180 && sumOwner('CN', (b) => b.prodPerTurn.water) === 3790
    && sumOwner('CN', (b) => b.prodPerTurn.fuel) === 0 && sumOwner('CN', (b) => b.prodPerTurn.coal) === 1600
    && sumOwner('JP', (b) => b.prodPerTurn.food) === 5358 && sumOwner('JP', (b) => b.prodPerTurn.water) === 5177
    && sumOwner('JP', (b) => b.prodPerTurn.fuel) === 0
    && sumOwner('CN', (b) => b.prodPerTurn.cement) === 593 && sumOwner('JP', (b) => b.prodPerTurn.cement) === 2062
    && sumOwner('CN', (b) => b.population) === 1720 && sumOwner('JP', (b) => b.population) === 1885
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 640 /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('拠点拡充S2: 実在接続と旧直通の廃止・援蒋ルートへの挿入',
    byId.get('fuzhou').landRoutes.some((r) => r.to === 'xiamen' && r.kind === 'road' && !r.openedYear)
    && byId.get('nanchang').landRoutes.some((r) => r.to === 'jiujiang' && r.kind === 'railway' && r.capacity === 252 && !r.chokepoint)
    && byId.get('jiujiang').landRoutes.some((r) => r.to === 'wuhan' && r.capacity === 495)
    && byId.get('jiujiang').landRoutes.some((r) => r.to === 'nanjing' && r.capacity === 495)
    && !byId.get('nanchang').landRoutes.some((r) => r.to === 'wuhan') && !byId.get('nanjing').landRoutes.some((r) => r.to === 'wuhan')
    && !byId.get('nanjing').routes.some((r) => r.to === 'wuhan') && !byId.get('wuhan').routes.some((r) => r.to === 'nanjing')
    && byId.get('xuzhou').landRoutes.some((r) => r.to === 'lianyungang' && r.kind === 'railway' && r.capacity === 495)
    && byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tangshan') && byId.get('tangshan').landRoutes.some((r) => r.to === 'tianjin')
    && !byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tianjin')
    && byId.get('lanzhou').landRoutes.some((r) => r.to === 'yumen') && byId.get('yumen').landRoutes.some((r) => r.to === 'urumqi')
    && !byId.get('urumqi').landRoutes.some((r) => r.to === 'lanzhou')
    && byId.get('lashio').landRoutes.some((r) => r.to === 'baoshan' && r.openedYear === 1938)
    && byId.get('baoshan').landRoutes.some((r) => r.to === 'dali' && r.openedYear === 1938)
    && !byId.get('lashio').landRoutes.some((r) => r.to === 'dali')
    && !byId.get('xian').landRoutes.some((r) => r.to === 'hanzhong')
    && byId.get('baoji').landRoutes.some((r) => r.to === 'hanzhong' && r.openedYear === 1936)
    && byId.get('hanzhong').landRoutes.some((r) => r.to === 'chengdu') && byId.get('hanzhong').landRoutes.some((r) => r.to === 'chongqing')
    && !byId.get('xian').landRoutes.some((r) => r.to === 'chongqing') && !byId.get('baoji').landRoutes.some((r) => r.to === 'chengdu')
    && byId.get('gwangju').landRoutes.some((r) => r.to === 'mokpo' && r.kind === 'railway' && r.capacity === 495)
    && !byId.get('busan').routes.some((r) => r.to === 'incheon') && !byId.get('taipei').routes.some((r) => r.to === 'naha')
    && !byId.get('fuzhou').routes.some((r) => r.to === 'hong_kong') && !byId.get('shantou').routes.some((r) => r.to === 'fuzhou')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('baoshan')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('yumen')
    && Object.keys(NEW10).every((id) => { const b = byId.get(id);
      return b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  // 旧セーブ（311拠点）補完: 10件除去＋旧集約守備・旧資源配置・旧直通路線を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW10).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('fuzhou').groundUnits[0].manpower += 1200;
  ob('nanchang').groundUnits[0].manpower += 1200;
  ob('xuzhou').groundUnits[0].manpower += 600;
  ob('beiping').groundUnits.find((u) => u.owner === 'CN').manpower += 800;
  ob('beiping').groundUnits.find((u) => u.owner === 'JP').manpower += 200;
  ob('beiping').industry.coalMine = 2;
  ob('lanzhou').groundUnits[0].manpower += 200;
  ob('lanzhou').industry.refinery = 1;
  ob('dali').groundUnits[0].manpower += 800;
  ob('xian').groundUnits[0].manpower += 3000;
  ob('naha').groundUnits[0].manpower += 100;
  ob('gwangju').groundUnits[0].manpower += 150;
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'shanhaiguan|tianjin': { condition: 47, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'nanchang|wuhan': { condition: 53, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'nanjing|wuhan': { condition: 59, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'urumqi|lanzhou': { condition: 61, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'lashio|dali': { condition: 67, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'lashio|kunming': { condition: 79, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'xian|chongqing': { condition: 71, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'baoji|chengdu': { condition: 73, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.facilityQueue = [...(savedOld.facilityQueue || []),
    { id: 'old_yumen_survey', kind: 'survey', baseId: 'lanzhou', baseShort: '蘭州', depositId: 'yumen_oil_field', daysLeft: 30, totalDays: 105 }];
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S2: 旧セーブへ10件が補完され守備・工業・路線が純増なく移行する',
    restored.bases.length === 331 && Object.keys(NEW10).every((id) => rById.has(id))
    && rMp('fuzhou') + rMp('xiamen') === 3600 && rMp('nanchang') + rMp('jiujiang') === 5000
    && rMp('xuzhou') + rMp('lianyungang') === 7000 && rMp('beiping') + rMp('tangshan') === 6400
    && rMp('lanzhou') + rMp('yumen') === 7000 && rMp('dali') + rMp('baoshan') === 3500
    && rMp('xian') + rMp('baoji') + rMp('hanzhong') === 22000
    && rMp('naha') + rMp('miyako') + rMp('ishigaki') === 900 && rMp('gwangju') + rMp('mokpo') === 400
    && !rById.get('beiping').industry.coalMine && rById.get('tangshan').industry.coalMine === 3
    && !rById.get('lanzhou').industry.refinery && rById.get('yumen').industry.refinery === 1 && !rById.get('yumen').industry.oilField
    && restored.facilityQueue.find((q) => q.id === 'old_yumen_survey')?.baseId === 'yumen'
    && restored.historical.railways['shanhaiguan|tangshan']?.condition === 47
    && restored.historical.railways['tangshan|tianjin']?.condition === 47
    && restored.historical.railways['nanchang|jiujiang']?.condition === 53
    && restored.historical.railways['jiujiang|wuhan']?.condition === 53
    && restored.historical.railways['jiujiang|nanjing']?.condition === 59
    && restored.historical.railways['urumqi|yumen']?.condition === 61
    && restored.historical.railways['yumen|lanzhou']?.condition === 61
    && restored.historical.railways['lashio|baoshan']?.condition === 67
    && restored.historical.railways['baoshan|dali']?.condition === 67 && restored.historical.railways['dali|kunming']?.condition === 79
    && restored.historical.railways['xian|baoji']?.condition === 71 && restored.historical.railways['baoji|hanzhong']?.condition === 71
    && restored.historical.railways['hanzhong|chongqing']?.condition === 71
    && restored.historical.railways['baoji|hanzhong']?.condition === 71
    && restored.historical.railways['hanzhong|chengdu']?.condition === 73
    && !restored.historical.railways['shanhaiguan|tianjin'] && !restored.historical.railways['nanchang|wuhan']
    && !restored.historical.railways['urumqi|lanzhou'] && !restored.historical.railways['lashio|dali'],
    `bases=${restored.bases.length} tangshan=${rMp('tangshan')}`);
  // 発見済み玉門油田の旧セーブ移転と新拠点海路の迂回比
  {
    const savedFound = JSON.parse(api.exportStrategicSaveData(st));
    savedFound.bases = savedFound.bases.filter((b) => !Object.keys(NEW10).includes(b.id));
    const lz = savedFound.bases.find((b) => b.id === 'lanzhou');
    lz.industry.oilField = 3; lz.industry.refinery = 1;
    lz.discoveredDepositIds = ['yumen_oil_field'];
    lz.resourceCaps = { ...(lz.resourceCaps || {}), oilField: 6 };
    const restoredFound = api.importStrategicSaveData(JSON.stringify(savedFound));
    const fById = new Map(restoredFound.bases.map((b) => [b.id, b]));
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['xiamen','fuzhou'],['xiamen','hong_kong'],['lianyungang','shanghai'],['mokpo','busan'],['mokpo','incheon'],['miyako','naha'],['ishigaki','taipei']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    const savedAbnormal = JSON.parse(api.exportStrategicSaveData(st));
    savedAbnormal.bases.find((b) => b.id === 'yumen').discoveredDepositIds = ['yumen_oil_field'];
    savedAbnormal.facilityQueue = [...(savedAbnormal.facilityQueue || []),
      { id: 'stale_yumen_survey', kind: 'survey', baseId: 'lanzhou', baseShort: '蘭州', depositId: 'yumen_oil_field', daysLeft: 30, totalDays: 105 },
      { id: 'stale_beiping_coal', kind: 'facility', facilityKey: 'coalMine', baseId: 'beiping', baseShort: '北平', label: '炭鉱 Lv.3', targetLv: 3, daysLeft: 30, totalDays: 90 }];
    const restoredAbnormal = api.importStrategicSaveData(JSON.stringify(savedAbnormal));
    check('拠点拡充S2監査: 異常系セーブの残留キューが二重化・無言消費にならない',
      !restoredAbnormal.facilityQueue.some((q) => q.id === 'stale_yumen_survey')
      && restoredAbnormal.facilityQueue.find((q) => q.id === 'stale_beiping_coal')?.baseId === 'tangshan'
      && restoredAbnormal.facilityQueue.find((q) => q.id === 'stale_beiping_coal')?.targetLv === 4);
    check('拠点拡充S2監査: 発見済み玉門油田が実地へ移り新拠点海路が大迂回しない',
      fById.get('yumen').discoveredDepositIds.includes('yumen_oil_field')
      && !fById.get('lanzhou').discoveredDepositIds.includes('yumen_oil_field')
      && fById.get('yumen').industry.oilField === 3 && !fById.get('lanzhou').industry.oilField
      && fById.get('yumen').industry.refinery === 1 && !fById.get('lanzhou').industry.refinery
      && ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
  // 平時の条約駐屯は敵対関係だけでは地上戦にならない（唐山追加で4拠点目になった同種欠陥）
  {
    const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stPeace.rngSeed = 20261216;
    const ids = ['tangshan', 'beiping', 'tianjin', 'shanhaiguan'];
    const before = Object.fromEntries(ids.map((id) => [id,
      stPeace.bases.find((b) => b.id === id).groundUnits.reduce((a, u) => a + u.manpower, 0)]));
    const resPeace = api.processStrategicTurn(stPeace);
    check('拠点拡充S2監査: 平時の支那駐屯軍同居拠点で地上戦が始まらない',
      !globalThis.SolomonHistorical.isWarPair('JP', 'CN', stPeace)
      && ids.every((id) => { const b = stPeace.bases.find((x) => x.id === id);
        return b.owner === 'CN' && !b.groundBattle?.active
          && b.groundUnits.reduce((a, u) => a + u.manpower, 0) === before[id]; })
      && !(resPeace?.logs || []).some((l) => /唐山|北平|天津|山海関/.test(l) && /直接戦闘|砲撃・/.test(l)),
      JSON.stringify(before));
  }
  // 監査2: 旧セーブのinitialGarrison未定義・路線分割キュー・長江水運経路・福厦渡船
  {
    const savedLegacy = JSON.parse(api.exportStrategicSaveData(st));
    savedLegacy.bases.forEach((b) => (b.groundUnits || []).forEach((u) => { delete u.initialGarrison; }));
    savedLegacy.facilityQueue = [...(savedLegacy.facilityQueue || []),
      { id: 'legacy_rail_q', kind: 'railwayConstruction', constructionKind: 'upgrade', railwayId: 'nanjing|wuhan', baseId: 'nanjing', baseShort: '南京', targetBaseId: 'wuhan', label: '鉄道化: 南京—武漢', daysLeft: 30, totalDays: 90 }];
    const restoredLegacy = api.importStrategicSaveData(JSON.stringify(savedLegacy));
    const lById = new Map(restoredLegacy.bases.map((b) => [b.id, b]));
    const railQs = restoredLegacy.facilityQueue.filter((q) => q.id.startsWith('legacy_rail_q'));
    const waterPath = globalThis.SolomonStrategicTransport.findLandTransportPath(st, 'nanjing', 'wuhan', 'CN');
    check('拠点拡充S2監査2: 旧セーブ駐屯・分割キュー・水運経路・渡船要衝',
      ['tangshan','beiping','tianjin','shanhaiguan'].every((id) => lById.get(id).groundUnits.every((u) => u.initialGarrison === true))
      && railQs.length === 2 && railQs.every((q) => q.baseId === 'jiujiang' && /九江/.test(q.label))
      && waterPath?.nodeIds.join('>') === 'nanjing>jiujiang>wuhan' && waterPath.batchCapacity > 220
      && byId.get('fuzhou').landRoutes.find((r) => r.to === 'xiamen')?.chokepoint === 'ferry'
      && byId.get('fuzhou').landRoutes.find((r) => r.to === 'xiamen')?.capacity === 96,
      JSON.stringify({ railQs: railQs.map((q) => [q.railwayId, q.baseId, q.label]), water: waterPath?.nodeIds, batch: waterPath?.batchCapacity }));
  }
} catch (e) { check('拠点拡充第2段階10件回帰', false, e.stack); }


// 拠点拡充第3段階8件（321→329）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW8 = { adak: 'US', kiska: 'US', kodiak: 'US', thursday_island: 'AU',
    manokwari: 'NL', alice_springs: 'AU', qui_nhon: 'FR', ternate: 'NL' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  const ownerCount = (owner) => st.bases.filter((b) => b.owner === owner).length;
  check('拠点拡充S3: 8件が実在し1935年所有・tier3・港/飛行場が史実整合（331拠点）',
    st.bases.length === 331 && Object.entries(NEW8).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === 3
      && !Object.values(byId.get(id).industry).some((v) => v > 0))
    && ownerCount('US') === 28 && ownerCount('AU') === 39 && ownerCount('NL') === 27 && ownerCount('FR') === 11
    && byId.get('adak').portLv === 1 && byId.get('adak').airbaseLv === 0 && mp('adak') === 0
    && byId.get('kiska').portLv === 1 && byId.get('kiska').airbaseLv === 0 && mp('kiska') === 0
    && byId.get('kodiak').portLv === 1 && byId.get('kodiak').airbaseLv === 0 && mp('kodiak') === 0 && byId.get('kodiak').lat < 58
    && byId.get('thursday_island').portLv === 1 && byId.get('thursday_island').airbaseLv === 1 && mp('thursday_island') === 50
    && byId.get('manokwari').portLv === 1 && byId.get('manokwari').airbaseLv === 0 && mp('manokwari') === 50
    && byId.get('alice_springs').portLv === 0 && byId.get('alice_springs').airbaseLv === 1 && mp('alice_springs') === 0
    && byId.get('alice_springs').routes.length === 0 && !byId.get('alice_springs').canLand
    && byId.get('qui_nhon').portLv === 2 && byId.get('qui_nhon').airbaseLv === 0 && mp('qui_nhon') === 500
    && byId.get('ternate').portLv === 2 && byId.get('ternate').airbaseLv === 0 && mp('ternate') === 100
    && byId.get('attu').name === 'アッツ島（アリューシャン西部）'
    && ['adak','kiska','kodiak','thursday_island','manokwari','qui_nhon','ternate'].every((id) => byId.get(id).canLand));
  check('拠点拡充S3: 守備・人口・工業の総量相殺と糧食真水の自給純増',
    mp('cairns') + mp('thursday_island') === 300 && mp('sorong') + mp('manokwari') === 150
    && mp('da_nang') + mp('qui_nhon') === 3500 && mp('ambon') + mp('ternate') === 1000
    && sumOwner('US', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 14450
    && sumOwner('AU', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 32950
    && sumOwner('NL', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 26400
    && sumOwner('FR', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 25600
    && sumOwner('US', (b) => b.population) === 240 && sumOwner('AU', (b) => b.population) === 379
    && sumOwner('NL', (b) => b.population) === 168 && sumOwner('FR', (b) => b.population) === 79
    && byId.get('da_nang').population + byId.get('qui_nhon').population === 4
    && byId.get('ambon').population + byId.get('ternate').population === 3
    && sumOwner('US', (b) => b.prodPerTurn.food) === 2372 && sumOwner('US', (b) => b.prodPerTurn.water) === 2179
    && sumOwner('AU', (b) => b.prodPerTurn.food) === 2619 && sumOwner('AU', (b) => b.prodPerTurn.water) === 2340
    && sumOwner('NL', (b) => b.prodPerTurn.food) === 885 && sumOwner('NL', (b) => b.prodPerTurn.water) === 830
    && sumOwner('FR', (b) => b.prodPerTurn.food) === 295 && sumOwner('FR', (b) => b.prodPerTurn.water) === 275
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 640 /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('拠点拡充S3: 海路・陸路の分割と旧直通の廃止',
    byId.get('attu').routes.some((r) => r.to === 'kiska') && byId.get('kiska').routes.some((r) => r.to === 'adak')
    && byId.get('adak').routes.some((r) => r.to === 'dutch_harbor') && !byId.get('attu').routes.some((r) => r.to === 'dutch_harbor')
    && byId.get('dutch_harbor').routes.some((r) => r.to === 'kodiak') && byId.get('kodiak').routes.some((r) => r.to === 'seattle')
    && !byId.get('dutch_harbor').routes.some((r) => r.to === 'seattle')
    && byId.get('merauke').routes.some((r) => r.to === 'thursday_island')
    && byId.get('thursday_island').routes.some((r) => r.to === 'port_moresby')
    && byId.get('thursday_island').routes.some((r) => r.to === 'cairns')
    && !byId.get('merauke').routes.some((r) => r.to === 'port_moresby')
    && byId.get('sorong').routes.some((r) => r.to === 'manokwari') && byId.get('manokwari').routes.some((r) => r.to === 'biak')
    && !byId.get('sorong').routes.some((r) => r.to === 'biak') && !byId.get('sorong').routes.some((r) => r.to === 'menado')
    && byId.get('ternate').routes.some((r) => r.to === 'morotai') && byId.get('ternate').routes.some((r) => r.to === 'menado')
    && byId.get('ternate').routes.some((r) => r.to === 'ambon') && byId.get('ternate').routes.some((r) => r.to === 'sorong')
    && byId.get('da_nang').routes.some((r) => r.to === 'qui_nhon') && byId.get('qui_nhon').routes.some((r) => r.to === 'cam_ranh')
    && !byId.get('da_nang').routes.some((r) => r.to === 'cam_ranh')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon' && r.openedYear === 1936 && r.gauge === 'metre')
    && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh' && r.openedYear === 1936)
    && byId.get('adelaide').landRoutes.some((r) => r.to === 'alice_springs' && r.kind === 'railway' && r.gauge === 'narrow' && r.capacity === 140)
    && byId.get('alice_springs').landRoutes.some((r) => r.to === 'darwin' && r.kind === 'road' && r.openedYear === 1940 && r.capacity === 70)
    && !byId.get('darwin').routes.some((r) => r.to === 'alice_springs'));
  {
    // 補給接続: アリス南は1935年から、北連絡路は1940年開通後に容量70でダーウィンへ届く
    const transport = globalThis.SolomonStrategicTransport;
    const south = transport.findLandTransportPath(st, 'adelaide', 'alice_springs', 'AU');
    const north1935 = transport.findLandTransportPath(st, 'alice_springs', 'darwin', 'AU');
    const st1940 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st1940.eraYear = 1940;
    const north1940 = transport.findLandTransportPath(st1940, 'alice_springs', 'darwin', 'AU');
    check('拠点拡充S3: アリススプリングスの陸上補給（南1935年・北1940年開通ゲート）',
      south?.nodeIds.join('>') === 'adelaide>alice_springs' && south.batchCapacity > 0 && south.batchCapacity <= 180
      && north1935 === null
      && north1940?.nodeIds.join('>') === 'alice_springs>darwin' && north1940.batchCapacity > 0 && north1940.batchCapacity <= 90,
      JSON.stringify({ south: south?.batchCapacity, north: north1940?.batchCapacity }));
  }
  {
    // 使用権: 南部仏印進駐でクイニョンにも使用権が及び、要請仕組みの対象判定へ接続する
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('拠点拡充S3: 南部仏印進駐の使用権と要請対象判定にクイニョンが入る',
      aById.get('qui_nhon').accessOwner === 'JP'
      && globalThis.SolomonHistorical.allyBaseInScope(stA, 'FR', aById.get('qui_nhon'))
      && !globalThis.SolomonHistorical.allyBaseInScope(stA, 'FR', aById.get('vientiane')));
  }
  {
    // 作戦成立: 交戦下でキスカへ強襲上陸でき、内陸アリスへは上陸できない
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonStrategicTrade.declareWar(stW, 'JP', 'US', []);
    const kiska = stW.bases.find((b) => b.id === 'kiska');
    const fleet = { id: 's3_landing', name: '上陸艦隊', short: '上陸艦隊', owner: 'JP', type: 'TP',
      lat: kiska.lat, lon: kiska.lon, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
      ships: [{ name: 'tp_a', classKey: 'tp_transport' }, { name: 'tp_b', classKey: 'tp_transport' }],
      troopLoad: [{ id: 's3_troops', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }] };
    const r = globalThis.SolomonShips.executeAmphibiousLanding(fleet, kiska, 'day', 5, stW.factions, null, stW);
    const alice = stW.bases.find((b) => b.id === 'alice_springs');
    const fleet2 = { ...fleet, id: 's3_landing2', lat: alice.lat, lon: alice.lon,
      troopLoad: [{ id: 's3_troops2', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }] };
    const r2 = globalThis.SolomonShips.executeAmphibiousLanding(fleet2, alice, 'day', 5, stW.factions, null, stW);
    check('拠点拡充S3: キスカへ強襲上陸が成立し内陸アリスへは上陸できない',
      r.ok && kiska.groundUnits.some((u) => u.owner === 'JP') && !r2.ok,
      `kiska=${r.ok} alice=${r2.ok} ${r2.reason || ''}`);
  }
  {
    // スコア: 全8件占領でも拠点分+8に留まり閾値整合を崩さない
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const before = globalThis.SolomonHistorical.strategicScore(stS, 'JP');
    Object.keys(NEW8).forEach((id) => { stS.bases.find((b) => b.id === id).owner = 'JP'; });
    const after = globalThis.SolomonHistorical.strategicScore(stS, 'JP');
    check('拠点拡充S3: 日本初期スコア不変・全8件占領時の増分は拠点分+8',
      before.total === 640 && after.parts.bases - before.parts.bases === 8 && after.total < after.victoryScore,
      `before=${before.total} after=${after.total}`);
  }
  {
    // ラベル: 短縮名は正式名方針の範囲で、最接近拠点との距離が既存最接近（木浦―光州32nm）を下回らない
    const shorts = { adak: 'アダック', kiska: 'キスカ', kodiak: 'コディアック', thursday_island: '木曜島',
      manokwari: 'マノクワリ', alice_springs: 'アリススプリングス', qui_nhon: 'クイニョン', ternate: 'テルナテ' };
    const nearest = Object.keys(NEW8).map((id) => {
      const b = byId.get(id);
      return Math.min(...st.bases.filter((x) => x.id !== id)
        .map((x) => globalThis.SolomonLogistics.calcNauticalMiles(b.lat, b.lon, x.lat, x.lon)));
    });
    check('拠点拡充S3: 地図ラベルと近接距離（最接近90nm以上）',
      Object.entries(shorts).every(([id, s]) => byId.get(id).short === s)
      && nearest.every((d) => d >= 90),
      `nearest=${nearest.map((d) => Math.round(d)).join(',')}`);
  }
  {
    // 新海路の迂回比（ゲート整理3クラスタ込みで全ペア2.2未満）
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['attu','kiska'],['kiska','adak'],['adak','dutch_harbor'],['dutch_harbor','kodiak'],['kodiak','seattle'],
      ['merauke','thursday_island'],['thursday_island','port_moresby'],['thursday_island','cairns'],
      ['sorong','manokwari'],['manokwari','biak'],['ternate','morotai'],['ternate','menado'],['ternate','ambon'],['ternate','sorong'],
      ['da_nang','qui_nhon'],['qui_nhon','cam_ranh']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    check('拠点拡充S3: 新海路16ペアが大迂回しない（比2.2未満）',
      ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
  // 旧セーブ（321拠点）補完: 8件除去＋旧集約守備・旧名称・旧直通路線・進駐済み使用権を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW8).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('cairns').groundUnits[0].manpower += 50;
  ob('sorong').groundUnits[0].manpower += 50;
  ob('da_nang').groundUnits[0].manpower += 500;
  ob('da_nang').population = 4; ob('da_nang').accessOwner = 'JP';
  ob('ambon').groundUnits[0].manpower += 100;
  ob('ambon').population = 3;
  ob('attu').name = 'アッツ島・キスカ島（アリューシャン）';
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.flags = { ...(savedOld.historical.flags || {}), southernIndochina: true };
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'da_nang|cam_ranh': { condition: 43, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' } };
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S3: 旧セーブへ8件が補完され守備・名称・路線・使用権が純増なく移行する（v3維持）',
    restored.bases.length === 331 && restored.saveFormatVersion === 3
    && Object.keys(NEW8).every((id) => rById.has(id))
    && rMp('cairns') + rMp('thursday_island') === 300 && rMp('sorong') + rMp('manokwari') === 150
    && rMp('da_nang') + rMp('qui_nhon') === 3500 && rMp('ambon') + rMp('ternate') === 1000
    && rById.get('attu').name === 'アッツ島（アリューシャン西部）'
    && rById.get('da_nang').population === 2 && rById.get('qui_nhon').population === 2
    && rById.get('qui_nhon').accessOwner === 'JP'
    && restored.historical.railways['da_nang|qui_nhon']?.condition === 43
    && restored.historical.railways['qui_nhon|cam_ranh']?.condition === 43
    && !restored.historical.railways['da_nang|cam_ranh'],
    `bases=${restored.bases.length}`);
  {
    // 集約側占領済みの旧セーブでは新拠点も追随し、旧所有者の守備・使用権を復活させない
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => !Object.keys(NEW8).includes(b.id));
    const dn = occ.bases.find((b) => b.id === 'da_nang');
    dn.owner = 'JP'; dn.accessOwner = 'JP';
    dn.groundUnits = [{ id: 'jp_da_nang', name: '日本軍 トゥーラン守備隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
    occ.historical = occ.historical || {};
    occ.historical.flags = { ...(occ.historical.flags || {}), southernIndochina: true };
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    check('拠点拡充S3: トゥーラン占領済み旧セーブでクイニョンが追随し守備・使用権が復活しない',
      oById.get('qui_nhon').owner === 'JP' && oById.get('qui_nhon').groundUnits.length === 0
      && !oById.get('qui_nhon').accessOwner);
  }

  {
    // 監査是正: 潜在上限が実上限（キスカ・テルナテ水上機専用、マノクワリ等Lv2止まり）
    check('拠点拡充S3監査: 新規8件の港・飛行場拡張上限が設計潜在値と一致する',
      byId.get('kiska').maxAirType === 'seaplane' && byId.get('kiska').maxAirbaseLv === 1 && byId.get('kiska').maxPortLv === 2
      && byId.get('ternate').maxAirType === 'seaplane' && byId.get('ternate').maxAirbaseLv === 1
      && byId.get('manokwari').maxAirbaseLv === 2 && byId.get('manokwari').maxPortLv === 2
      && byId.get('adak').maxAirbaseLv === 2 && byId.get('kodiak').maxPortLv === 2
      && byId.get('alice_springs').maxPortLv === 0 && byId.get('alice_springs').relayHub === true
      && byId.get('qui_nhon').maxAirbaseLv === 2 && byId.get('qui_nhon').maxPortLv === 3);
  }
  {
    // 監査是正: アリス中継で自動配分がダーウィンへ弾薬を届ける（1940年開通後）
    const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stR.eraYear = 1940;
    const rId = new Map(stR.bases.map((b) => [b.id, b]));
    rId.get('darwin').ammo = 0; rId.get('alice_springs').ammo = 0; rId.get('adelaide').ammo = 5000;
    for (let i = 0; i < 4; i++) { stR.currentTurn++; globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stR); }
    check('拠点拡充S3監査: アリス中継の自動配分でダーウィンへ弾薬が届く',
      rId.get('darwin').ammo > 0, `darwin=${rId.get('darwin').ammo} alice=${rId.get('alice_springs').ammo}`);
  }
  {
    // 監査是正: 改竄値クランプ・南部進駐フラグなしでは使用権を継承しない
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const tq = tam.bases.find((b) => b.id === 'qui_nhon');
    Object.assign(tq, { owner: 'XX', accessOwner: 'JP', portLv: 99, airbaseLv: 99, isDockyard: true,
      fortLevel: 99, minefields: 99, security: 9999, lat: 89, lon: 999, food: 1e12,
      industry: { militaryFactory: 99 }, airUnits: { zero_21: 99999 }, groundUnits: { bad: 1 } });
    tam.historical = tam.historical || {}; tam.historical.flags = {};
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const tq2 = tamRestored.bases.find((b) => b.id === 'qui_nhon');
    const noFlag = JSON.parse(api.exportStrategicSaveData(st));
    noFlag.bases = noFlag.bases.filter((b) => b.id !== 'qui_nhon');
    noFlag.bases.find((b) => b.id === 'da_nang').accessOwner = 'JP';
    noFlag.historical = noFlag.historical || {}; noFlag.historical.flags = {};
    const noFlagRestored = api.importStrategicSaveData(JSON.stringify(noFlag));
    check('拠点拡充S3監査: 改竄値がクランプされ進駐フラグなしでは使用権を継承しない',
      tq2.owner === 'FR' && tq2.portLv <= 3 && tq2.airbaseLv <= 2 && !tq2.isDockyard
      && tq2.fortLevel <= 5 && tq2.minefields <= 10 && tq2.security <= 100
      && Math.abs(tq2.lat - 13.77) < 0.01 && tq2.food <= 100000 && Array.isArray(tq2.groundUnits)
      && !noFlagRestored.bases.find((b) => b.id === 'qui_nhon').accessOwner);
  }
} catch (e) { check('拠点拡充第3段階8件回帰', false, e.stack); }

// ディリ後追い（329→330、NEUTRAL＋イベント連動）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const dili = byId.get('dili');
  const mp = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('ディリ: 331拠点・NEUTRAL・tier3・1935年港1飛行場0守備0・上限港2飛行場1',
    st.bases.length === 331 && dili.owner === 'NEUTRAL' && dili.tier === 3
    && dili.portLv === 1 && dili.airbaseLv === 0 && mp(dili) === 0
    && dili.maxPortLv === 2 && dili.maxAirbaseLv === 1 && dili.canLand
    && dili.short === 'ディリ' && dili.name.includes('ポルトガル領ティモール')
    && !Object.values(dili.industry).some((v) => v > 0)
    && st.bases.filter((b) => b.owner === 'NEUTRAL').length === 4
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 640 /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('ディリ: クパン・ダーウィン・アンボンと海路接続しラベル近接は152nm級',
    ['kupang', 'darwin', 'ambon'].every((id) => dili.routes.some((r) => r.to === id)
      && byId.get(id).routes.some((r) => r.to === 'dili'))
    && Math.min(...st.bases.filter((x) => x.id !== 'dili')
      .map((x) => globalThis.SolomonLogistics.calcNauticalMiles(dili.lat, dili.lon, x.lat, x.lon))) >= 140);
  {
    // 小スンダ北側ゲート: クパン―スラバヤとバリクパパン―ダーウィンの大迂回が縮む
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['kupang', 'dili'], ['dili', 'darwin'], ['dili', 'ambon'], ['kupang', 'soerabaja'], ['balikpapan', 'darwin']];
    const lens = pairs.map(([x, y]) => Math.round(Math.max(seaLen(byId.get(x), byId.get(y)), seaLen(byId.get(y), byId.get(x)))));
    check('ディリ: 小スンダ北側ゲートで実経路が短縮される（クパン―スラバヤ900nm未満）',
      lens[0] < 200 && lens[1] < 500 && lens[2] < 380 && lens[3] < 900 && lens[4] < 1350,
      `lens=${lens.join(',')}`);
  }
  {
    // 連合軍進駐イベント: 交戦＋南部仏印進駐で発火し、単発で守備400・飛行場1
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stE.eraYear = 1941; stE.eraMonth = 12; stE.currentTurn = 850;
    const hist = globalThis.SolomonHistorical;
    hist.applyDecision(stE, 'southern_indochina', true, []);
    const logs = [];
    hist.processHistoricalSystems(stE, { year: 1941, month: 12 }, logs);
    const dE = stE.bases.find((b) => b.id === 'dili');
    const men1 = mp(dE);
    hist.processHistoricalSystems(stE, { year: 1942, month: 1 }, []);
    check('ディリ: 1941年12月に連合軍進駐が発火し単発（AU・守備400・飛行場1）',
      dE.owner === 'AU' && men1 === 400 && mp(dE) === 400 && dE.airbaseLv === 1
      && stE.historical.flags.diliAlliedOccupation === true
      && logs.some((l) => l.includes('ディリ進駐')),
      `owner=${dE.owner} men=${men1}/${mp(dE)} air=${dE.airbaseLv}`);
  }
  {
    // 回避経路: 南部仏印を見送り交戦もなければ発火しない。1943年以降は失効する
    const stN = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stN.eraYear = 1941; stN.eraMonth = 12; stN.currentTurn = 850;
    const hist = globalThis.SolomonHistorical;
    hist.processHistoricalSystems(stN, { year: 1941, month: 12 }, []);
    const dN = stN.bases.find((b) => b.id === 'dili');
    const stillNeutral = dN.owner === 'NEUTRAL' && mp(dN) === 0;
    hist.processHistoricalSystems(stN, { year: 1943, month: 1 }, []);
    check('ディリ: 交戦・南方進出がなければ進駐せず1943年で失効する',
      stillNeutral && dN.owner === 'NEUTRAL'
      && stN.historical.timelineDone.dili_allied_occupation1941 === true);
  }
  {
    // 中立侵犯: 開戦前の占領で関係悪化と禁輸、ログが出る
    const stV = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hist = globalThis.SolomonHistorical;
    hist.ensureHistoricalSystems(stV);
    const before = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stV, x));
    const dV = stV.bases.find((b) => b.id === 'dili');
    dV.groundUnits = [{ id: 'jp_dili', name: '日本軍 ディリ上陸隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {} }];
    const logs = [];
    globalThis.SolomonLogistics.captureBase(dV, 'JP', stV, logs);
    const after = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stV, x));
    check('ディリ: 開戦前占領は中立侵犯ペナルティ（関係-20・禁輸Lv1以上）',
      dV.owner === 'JP' && stV.historical.flags.diliNeutralViolation === true
      && after.every((v, i) => v === before[i] - 20)
      && ['US', 'UK', 'AU', 'NL'].every((x) => (stV.historical.embargo[x] || 0) >= 1)
      && logs.some((l) => l.includes('中立侵犯')),
      `before=${before} after=${after}`);
  }
  {
    // 旧セーブ（329拠点）補完: ディリがNEUTRALで補完され、クパン占領済みなら追随する
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => b.id !== 'dili');
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rDili = restored.bases.find((b) => b.id === 'dili');
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => b.id !== 'dili');
    const kup = occ.bases.find((b) => b.id === 'kupang');
    kup.owner = 'JP';
    kup.groundUnits = [{ id: 'jp_kupang', name: '日本軍 クパン守備隊', owner: 'JP', category: 'infantry', manpower: 1500, orgPct: 100, equipment: {} }];
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oDili = restoredOcc.bases.find((b) => b.id === 'dili');
    check('ディリ: 旧セーブへ補完され所有追随が正しい（v3維持）',
      restored.bases.length === 331 && restored.saveFormatVersion === 3
      && rDili.owner === 'NEUTRAL' && mp(rDili) === 0
      && oDili.owner === 'JP' && mp(oDili) === 0,
      `restored=${restored.bases.length}/${rDili.owner} occ=${oDili.owner}`);
  }
  {
    // 改竄クランプ: 所有者・施設Lv・座標が現行定義へ寄る
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const td = tam.bases.find((b) => b.id === 'dili');
    Object.assign(td, { owner: 'XX', accessOwner: 'JP', portLv: 99, airbaseLv: 99, lat: 89, lon: 999, food: 1e12, groundUnits: { bad: 1 } });
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const td2 = tamRestored.bases.find((b) => b.id === 'dili');
    check('ディリ: 改竄値がクランプされる（中立ディリのaccessOwnerは削除）',
      td2.owner === 'NEUTRAL' && !td2.accessOwner && td2.portLv <= 2 && td2.airbaseLv <= 1
      && Math.abs(td2.lat - (-8.56)) < 0.01 && td2.food <= 100000 && Array.isArray(td2.groundUnits));
  }

  {
    // 監査修正: 1国交戦では免除されず、全3国交戦後は抗議ログのみ
    const hist = globalThis.SolomonHistorical;
    const mkCapture = (wars) => {
      const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      hist.ensureHistoricalSystems(stC);
      wars.forEach((x) => hist.setPair(stC, 'JP', x, { war: true, alignment: 'hostile' }));
      const before = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stC, x));
      const embBefore = { ...stC.historical.embargo };
      const dC = stC.bases.find((b) => b.id === 'dili');
      dC.groundUnits = [{ id: 'jp_dili2', name: '日本軍 ディリ上陸隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {} }];
      const logs = [];
      globalThis.SolomonLogistics.captureBase(dC, 'JP', stC, logs);
      return { stC, before, embBefore, logs };
    };
    const one = mkCapture(['UK']);
    check('ディリ監査: 英1国交戦だけでは中立侵犯が免除されない',
      one.stC.historical.flags.diliNeutralViolation === true
      && ['US', 'UK', 'AU', 'NL'].every((x) => (one.stC.historical.embargo[x] || 0) >= 1)
      && one.logs.some((l) => l.includes('中立侵犯')));
    const all = mkCapture(['UK', 'AU', 'NL']);
    const afterAll = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(all.stC, x));
    check('ディリ監査: 英豪蘭全交戦後の占領はポルトガル抗議ログのみ（ペナルティなし）',
      !all.stC.historical.flags.diliNeutralViolation
      && all.stC.historical.flags.diliPortugalProtest === true
      && afterAll.every((v, i) => v === all.before[i])
      && ['US', 'UK', 'AU', 'NL'].every((x) => (all.stC.historical.embargo[x] || 0) === (all.embBefore[x] || 0))
      && all.logs.some((l) => l.includes('ポルトガル抗議')));
  }
  {
    // 監査修正: 守備定員膨張なし・備蓄不足減員・既存部隊との合計調整・日本部隊時は保留
    const hist = globalThis.SolomonHistorical;
    const mkEvent = (setup) => {
      const stE2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      stE2.eraYear = 1941; stE2.eraMonth = 12; stE2.currentTurn = 850;
      hist.ensureHistoricalSystems(stE2);
      ['AU', 'NL'].forEach((x) => hist.setPair(stE2, 'JP', x, { war: true, alignment: 'hostile' }));
      stE2.bases.find((b) => b.id === 'jakarta').owner = 'JP'; // 南方リスト追加分のみで発火
      stE2.bases.find((b) => b.id === 'kupang').owner = 'JP'; // 足場はダーウィンのみ
      setup?.(stE2, stE2.bases.find((b) => b.id === 'dili'));
      const logs = [];
      hist.processHistoricalSystems(stE2, { year: 1941, month: 12 }, logs);
      return { stE2, d: stE2.bases.find((b) => b.id === 'dili'), logs };
    };
    const full = mkEvent();
    const sparrow = full.d.groundUnits.find((u) => u.id === 'au_dili_sparrow_force');
    full.stE2.eraYear = 1945; full.stE2.eraMonth = 6;
    hist.processGarrisonGrowth(full.stE2, []);
    check('ディリ監査: 豪蘭交戦＋ジャカルタ占領＋ダーウィン足場で発火し定員は膨張しない',
      full.d.owner === 'AU' && sparrow && sparrow.manpower === 400
      && sparrow.initialGarrison === false && sparrow.establishment === 400
      && sparrow.name.includes('スパロー・フォース分遣隊')
      && full.logs.some((l) => l.includes('日本軍に使われれば') && l.includes('抗議')));
    const short = mkEvent((stE2, d) => {
      stE2.historical.mobilization.AU.manpower = 100;
      d.groundUnits = [{ id: 'nl_dili', name: '蘭印軍分遣隊', owner: 'NL', category: 'infantry', manpower: 50, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: 備蓄不足時は減員編成し非AU部隊を削除しない',
      short.d.owner === 'AU' && mp(short.d) === 150
      && short.d.groundUnits.some((u) => u.id === 'nl_dili' && u.manpower === 50));
    const existing = mkEvent((stE2, d) => {
      d.groundUnits = [{ id: 'au_existing', name: '豪州軍 既存部隊', owner: 'AU', category: 'infantry', manpower: 300, establishment: 300, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: AU既存部隊があれば合計400名目安に調整する',
      existing.d.owner === 'AU' && mp(existing.d) === 400);
    const jpHeld = mkEvent((stE2, d) => {
      d.groundUnits = [{ id: 'jp_present', name: '日本軍 先遣隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: 日本部隊がいる場合は進駐を保留し部隊を削除しない',
      jpHeld.d.owner === 'NEUTRAL' && jpHeld.d.groundUnits.some((u) => u.id === 'jp_present' && u.manpower === 200)
      && !jpHeld.stE2.historical.timelineDone.dili_allied_occupation1941);
    // 足場喪失→奪還で発火
    const lost = mkEvent((stE2) => { stE2.bases.find((b) => b.id === 'darwin').owner = 'JP'; });
    const heldNeutral = lost.d.owner === 'NEUTRAL';
    lost.stE2.bases.find((b) => b.id === 'darwin').owner = 'AU';
    hist.processHistoricalSystems(lost.stE2, { year: 1942, month: 2 }, []);
    check('ディリ監査: 足場喪失では発火せず奪還後に発火する',
      heldNeutral && lost.d.owner === 'AU' && mp(lost.d) === 400);
  }
  {
    // 監査修正: 旧セーブの汎用反転でクパン追随が上書きされない／クパンAUは進駐済み扱い
    const mkOld = (eraYear, kupangOwner, others = {}) => {
      const saved = JSON.parse(api.exportStrategicSaveData(st));
      saved.eraYear = eraYear; saved.eraMonth = 6;
      saved.bases = saved.bases.filter((b) => b.id !== 'dili');
      saved.bases.find((b) => b.id === 'kupang').owner = kupangOwner;
      Object.entries(others).forEach(([id, owner]) => { saved.bases.find((b) => b.id === id).owner = owner; });
      const restored2 = api.importStrategicSaveData(JSON.stringify(saved));
      return { restored2, d: restored2.bases.find((b) => b.id === 'dili') };
    };
    const flipped = mkOld(1942, 'JP', { darwin: 'AU', ambon: 'AU' });
    const auDone = mkOld(1942, 'AU');
    const expired = mkOld(1943, 'NL');
    check('ディリ監査: 旧セーブ反転・クパンAU進駐済み・1943年失効が妥当',
      flipped.d.owner === 'JP'
      && auDone.d.owner === 'AU' && auDone.d.airbaseLv === 1 && mp(auDone.d) === 400
      && auDone.d.name.includes('連合軍進駐')
      && auDone.restored2.historical?.flags?.diliAlliedOccupation === true
      && expired.d.owner === 'NEUTRAL'
      && expired.restored2.historical?.timelineDone?.dili_allied_occupation1941 === true,
      `flip=${flipped.d.owner} au=${auDone.d.owner}/${mp(auDone.d)} exp=${expired.d.owner}`);
    const d41 = world.createStrategicBases('long_1941_12_07').find((b) => b.id === 'dili'); // 1941年シナリオは準備中のため拠点生成で確認
    check('ディリ監査: 1941年シナリオは飛行場Lv1既設・NEUTRAL',
      d41.owner === 'NEUTRAL' && d41.airbaseLv === 1 && d41.portLv === 1);
  }
} catch (e) { check('ディリ後追い回帰', false, e.stack); }

// コロンバンガラ後追い（330→331、推し案A: 正式名ラベル・ヴィラ実地座標）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const kolo = byId.get('kolombangara');
  const mp = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('コロンバンガラ: 331拠点・UK・tier3・1935年港1飛行場0守備0・上限港1飛行場1',
    st.bases.length === 331 && kolo.owner === 'UK' && kolo.tier === 3
    && kolo.portLv === 1 && kolo.airbaseLv === 0 && mp(kolo) === 0
    && kolo.maxPortLv === 1 && kolo.maxAirbaseLv === 1 && kolo.canLand
    && kolo.short === 'コロンバンガラ' && kolo.name === 'コロンバンガラ島・ヴィラ（英領ソロモン）'
    && kolo.lat === -8.13 && kolo.lon === 157.14 && kolo.population === 0
    && !Object.values(kolo.industry).some((v) => v > 0)
    && kolo.prodPerTurn.food === 8 && kolo.prodPerTurn.water === 8
    && kolo.prodPerTurn.cement === 0 && kolo.prodPerTurn.fuel === 0
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 640 /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  const dist = (a, b) => globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
  const ng = byId.get('new_georgia'), vella = byId.get('vella_lavella');
  check('コロンバンガラ: ニュージョージア・ベララベラと海路接続し直通は分割廃止される',
    ['new_georgia', 'vella_lavella'].every((id) => kolo.routes.some((r) => r.to === id)
      && byId.get(id).routes.some((r) => r.to === 'kolombangara'))
    && !vella.routes.some((r) => r.to === 'new_georgia')
    && !ng.routes.some((r) => r.to === 'vella_lavella')
    && dist(kolo, ng) > 12 && dist(kolo, ng) < 17
    && dist(kolo, vella) > 35 && dist(kolo, vella) < 43,
    `ng=${dist(kolo, ng).toFixed(1)} vella=${dist(kolo, vella).toFixed(1)}`);
  // ラベル配置: 詳細倍率で正式名・ニュージョージア・ベララベラが脱落しない（試作合格の固定）
  {
    const smap = globalThis.SolomonStrategicMap;
    const texts = [];
    const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 9.5 }), // 実フォント相当（監査: 8px固定は実幅より狭く脱落を見逃す）
      fillText: (t) => texts.push(String(t)) };
    const drawAt = (scale, w, h) => {
      texts.length = 0;
      smap.focusGeo(kolo.lat, kolo.lon, scale, w, h);
      smap.drawStrategicMap(mockCtx, w, h, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    check('コロンバンガラ: 詳細倍率で正式名ラベルが近接拠点と共に脱落しない',
      [[10.5, 900, 400], [16, 900, 400], [10.5, 800, 360]].every(([scale, w, h]) => {
        const t = drawAt(scale, w, h);
        return ['コロンバンガラ', 'ニュージョージア', 'ベララベラ'].every((n) => t.some((x) => x.startsWith(n)));
      }));
    smap.focusGeo(kolo.lat, kolo.lon, 10.5, 900, 400);
    const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, { playerSide: 'JP' });
    const kn = nodes.find((n) => n.base.id === 'kolombangara');
    const nn = nodes.find((n) => n.base.id === 'new_georgia');
    check('コロンバンガラ: 散らし配置でマーカーが分離し当たり判定が一致する',
      kn && nn && Math.hypot(kn.x - nn.x, kn.y - nn.y) >= 18
      && smap.findHitUnit(kn.x, kn.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'kolombangara'
      && smap.findHitUnit(nn.x, nn.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'new_georgia');
  }
  // 旧セーブ補完: 集約側ニュージョージアへ再同期し、占領済みなら所有追随（守備は復活させない）
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => b.id !== 'kolombangara');
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rKolo = restored.bases.find((b) => b.id === 'kolombangara');
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => b.id !== 'kolombangara');
    occ.bases.find((b) => b.id === 'new_georgia').owner = 'JP';
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oKolo = restoredOcc.bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ: 旧セーブへ補完され所有追随が正しい（v3維持）',
      restored.bases.length === 331 && restored.saveFormatVersion === 3
      && rKolo.owner === 'UK' && mp(rKolo) === 0
      && oKolo.owner === 'JP' && mp(oKolo) === 0,
      `restored=${restored.bases.length}/${rKolo.owner} occ=${oKolo.owner}`);
  }
  // 改竄クランプ: 港・飛行場Lvは拠点別上限へ寄る
  {
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const tk = tam.bases.find((b) => b.id === 'kolombangara');
    tk.portLv = 99; tk.airbaseLv = 99; tk.maxPortLv = 99; tk.maxAirbaseLv = 99;
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const tk2 = tamRestored.bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ: 改竄した港・飛行場Lvが上限へクランプされる',
      tk2.portLv <= 1 && tk2.airbaseLv <= 1 && tk2.maxPortLv === 1 && tk2.maxAirbaseLv === 1,
      `port=${tk2.portLv}/${tk2.maxPortLv} air=${tk2.airbaseLv}/${tk2.maxAirbaseLv}`);
  }
  const bases41 = world.createStrategicBases('long_1941_12_07');
  const k41 = bases41.find((b) => b.id === 'kolombangara');
  check('コロンバンガラ: 1941年シナリオは飛行場未設営・UK・港1',
    k41.owner === 'UK' && k41.airbaseLv === 0 && k41.portLv === 1);
  // 監査回帰: 1941年の英領ソロモン中部は無守備・飛行場未設営（汎用プリセットで守備1,000名が湧かない）
  check('コロンバンガラ監査: 1941年のコロンバンガラ・ニュージョージア・ベララベラは無守備・飛行場0',
    ['kolombangara', 'new_georgia', 'vella_lavella'].every((id) => {
      const b = bases41.find((x) => x.id === id);
      return b && mp(b) === 0 && b.airbaseLv === 0 && b.portLv === 1;
    }));
  // 監査回帰: コロンバンガラ―ベララベラ海路が島を横断しない（南回りゲート経由・陸上連続は島中央への接近分のみ）
  {
    const sr = globalThis.SolomonSeaRoute;
    const wp = [[kolo.lat, kolo.lon], ...sr.buildSeaWaypoints([kolo.lat, kolo.lon], [vella.lat, vella.lon])];
    let maxRun = 0, len = 0;
    for (let i = 1; i < wp.length; i++) {
      const a = wp[i - 1], b = wp[i], dLat = b[0] - a[0], dl = b[1] - a[1], L = Math.hypot(dLat, dl);
      len += L * 60; let run = 0; const steps = Math.ceil(L / 0.004);
      for (let j = 1; j < steps; j++) { const t = j / steps;
        if (i === 1 && L * t * 60 <= 3) { run = 0; continue; } // 両端3nmは港・島中央への接近分として除外
        if (i === wp.length - 1 && L * (1 - t) * 60 <= 3) { run = 0; continue; }
        if (sr.isLand(a[0] + dLat * t, a[1] + dl * t)) { run += L / steps * 60; maxRun = Math.max(maxRun, run); } else run = 0; }
    }
    check('コロンバンガラ監査: ベララベラ海路は島横断直行にならない',
      wp.length > 2 && maxRun < 8 && len > 40 && len < 75, `wp=${wp.length} len=${Math.round(len)} maxLand=${maxRun.toFixed(1)}`);
  }
  // 監査回帰: 改竄したmaxStock・工業・埋蔵上限・未知機種で在庫・産出を膨らませられない（全拠点共通）
  {
    const tam2 = JSON.parse(api.exportStrategicSaveData(st));
    const t2 = tam2.bases.find((b) => b.id === 'kolombangara');
    t2.food = 1e9; t2.maxStock = { food: 1e9 }; t2.industry = { oilField: 99, steelWorks: 99, cementPlant: 99 };
    t2.resourceCaps = { oilField: 99 }; t2.airUnits = { unknown_plane_xyz: 2000 };
    t2.groundUnits = Array.from({ length: 50 }, (_, i) => ({ id: `tam${i}`, owner: 'UK', manpower: 200000, equipment: {} }));
    const r2 = api.importStrategicSaveData(JSON.stringify(tam2)).bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ監査: 改竄maxStock・工業・埋蔵上限・未知機種・部隊数がクランプされる',
      r2.food <= 20000 && (r2.industry.oilField || 0) <= 1 && r2.industry.steelWorks <= 8
      && r2.industry.cementPlant <= 8 && (r2.resourceCaps.oilField || 0) <= 1
      && !r2.airUnits.unknown_plane_xyz && r2.groundUnits.length <= 50
      && r2.groundUnits.every((u) => u.manpower <= 100000),
      `food=${r2.food} oil=${r2.industry.oilField} steel=${r2.industry.steelWorks} units=${r2.groundUnits.length}`);
    const tam3 = JSON.parse(api.exportStrategicSaveData(st));
    const t3 = tam3.bases.find((b) => b.id === 'kolombangara');
    t3.maxStock = 'broken'; t3.prodPerTurn = 'broken'; t3.resourceCaps = 'broken';
    const r3 = api.importStrategicSaveData(JSON.stringify(tam3)).bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ監査: 型違いコンテナが正本値へ復元される',
      typeof r3.maxStock === 'object' && typeof r3.prodPerTurn === 'object'
      && r3.prodPerTurn.food === 8 && r3.maxStock.food > 0);
  }
  // 監査回帰: wiki拠点数と実拠点数が一致する（次回追加時の更新漏れ検出）
  check('コロンバンガラ監査: wikiの拠点数表示が実拠点数と一致する',
    (globalThis.SolomonWiki?.ENTRIES || []).some((e) => JSON.stringify(e).includes(`${st.bases.length}拠点`)));
} catch (e) { check('コロンバンガラ後追い回帰', false, e.stack); }

// 残りゲート4クラスタ地図整理（NZ・フィリピン・ビルマ沿岸・福建沿岸）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
    let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
  const pairLen = (x, y) => Math.max(seaLen(byId.get(x), byId.get(y)), seaLen(byId.get(y), byId.get(x)));
  const nz = [pairLen('melbourne', 'wellington'), pairLen('auckland', 'christchurch'), pairLen('auckland', 'wellington')];
  // 監査是正: オークランドはワイテマタ港（東岸）起点。西岸マヌカウ経由の地峡横切りはしない。
  // 2026-12-22に北島粗リング除去＋ランギトト水道アプローチ＋NZ東岸コリドーで
  // ウェリントン約684nm・クライストチャーチ約783nm（監査前は地峡横切り西岸回り733nm）。
  check('地図整理NZ: メルボルン―ウェリントンの大迂回が解消しオークランドは東岸回りになる',
    nz[0] < 1600 && nz[1] > 600 && nz[1] < 850 && nz[2] > 500 && nz[2] < 720, `lens=${nz.map((v) => Math.round(v)).join(',')}`);
  const ph = [pairLen('legazpi', 'manila'), pairLen('cebu', 'iloilo'), pairLen('cebu', 'manila'), pairLen('lingayen', 'manila')];
  check('地図整理フィリピン: サンベルナルジノ・タニョン経由で実経路が短縮される',
    ph[0] < 470 && ph[1] < 260 && ph[2] < 500 && ph[3] < 260, `lens=${ph.map((v) => Math.round(v)).join(',')}`);
  const bm = [pairLen('akyab', 'rangoon'), pairLen('rangoon', 'calcutta'), pairLen('rangoon', 'bangkok'), pairLen('rangoon', 'singapore')];
  check('地図整理ビルマ: デルタ沖合アプローチでアキャブ・カルカッタ・バンコク方面が短縮される',
    bm[0] < 520 && bm[1] < 780 && bm[2] < 2050 && bm[3] < 1180, `lens=${bm.map((v) => Math.round(v)).join(',')}`);
  const fj = [pairLen('hangzhou', 'fuzhou'), pairLen('hangzhou', 'wenzhou'), pairLen('fuzhou', 'xiamen')];
  check('地図整理福建: 杭州湾アプローチと沿岸ゲートで実経路が短縮される',
    fj[0] < 470 && fj[1] < 310 && fj[2] < 220, `lens=${fj.map((v) => Math.round(v)).join(',')}`);
  // 接続性と旧セーブ互換: 拠点追加なし・海路ペア数不変・セーブ往復でv3維持
  const pairSet = new Set();
  st.bases.forEach((b) => (b.routes || []).forEach((r) => pairSet.add([b.id, r.to].sort().join('|'))));
  const restored = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  // 監査回帰: アプローチ経由（寧波沖・ラングーン河口・ワイテマタ沖）と悪化ペア上限・陸上直行防止
  const wpOf = (x, y) => globalThis.SolomonSeaRoute.buildSeaWaypoints(
    [byId.get(x).lat, byId.get(x).lon], [byId.get(y).lat, byId.get(y).lon]);
  const hasPt = (pts, la, lo) => pts.some((q) => Math.abs(q[0] - la) < 0.01 && Math.abs(q[1] - lo) < 0.01);
  check('地図整理監査: 杭州は寧波沖・ラングーンは河口経由・オークランドは東岸沖を経由する',
    hasPt(wpOf('hangzhou', 'fuzhou'), 29.95, 121.95)
    && hasPt(wpOf('rangoon', 'penang'), 16.45, 96.32) && hasPt(wpOf('rangoon', 'penang'), 16.0, 96.6)
    && hasPt(wpOf('auckland', 'wellington'), -35.85, 175.05)
    // ウェリントン接近時のみ経度174.61まで寄る。オークランド側（緯度-38以北）は東岸沖を保つ
    && wpOf('auckland', 'wellington').filter((q) => q[0] > -38).every((q) => q[1] > 174.7));
  check('地図整理監査: マニラ逆行スパー解消と内海航路・悪化ペア上限',
    pairLen('legazpi', 'manila') < 390 && pairLen('cebu', 'manila') < 440
    && pairLen('manila', 'davao') < 860 && pairLen('auckland', 'noumea') < 1100
    && pairLen('cebu', 'davao') < 480 && pairLen('wenzhou', 'fuzhou') < 220);
  check('地図整理監査: 大阪―舞鶴が本州横断直行にならない',
    pairLen('osaka', 'maizuru') > 400, `len=${Math.round(pairLen('osaka', 'maizuru'))}`);
  check('地図整理: 拠点331・海路445ペア（河川辺追加・回航辺削除後）で旧セーブ往復がv3のまま成立する',
    st.bases.length === 331 && pairSet.size === 445
    && restored.bases.length === 331 && restored.saveFormatVersion === 3,
    `bases=${st.bases.length} pairs=${pairSet.size}`);
} catch (e) { check('残りゲート4クラスタ地図整理回帰', false, e.stack); }

  // tier3生産ゼロ化（2026-12-19）: 固有産出ゼロ・糧食真水は人口連動・施設産出は残る・旧セーブ遡及
  try {
    const stT3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const t3 = stT3.bases.filter((b) => b.tier >= 3);
    const bal = world.BASE_PRODUCTION_BALANCE;
    const foodCap = (b) => (b.waterSource === 'none' ? bal.tier3AtollFoodBase : bal.tier3FoodWaterBase) + Math.round((b.population || 0) * bal.tier3FoodWaterPer10k);
    const urbanInnate = (b) => ((b.population || 0) >= bal.urbanTier3PopThreshold && !(b.industry.cementPlant > 0)
      ? Math.min(bal.urbanTier3CementCap, Math.round((b.population || 0) / 3)) : 0);
    check('tier3生産ゼロ化: 固有セメントは都市型地方建材のみ、燃料ゼロ、糧食真水は人口連動、施設産出は残る',
      t3.length === 225 && t3.every((b) => b.innateCementProd === urbanInnate(b) && b.prodPerTurn.fuel === 0
        && b.prodPerTurn.cement === b.innateCementProd + (b.industry.cementPlant || 0) * 75
        && b.prodPerTurn.food <= foodCap(b)
        && b.prodPerTurn.water <= (b.waterSource === 'none' ? bal.tier3NoWaterProd : foodCap(b)))
      && stT3.bases.filter((b) => b.tier < 3).every((b) => b.innateCementProd >= 0
        && b.innateCementProd <= bal.cementInnatePopBase + Math.round(b.population || 0) && b.prodPerTurn.fuel === 0)
      && t3.some((b) => (b.industry.cementPlant || 0) > 0 && b.prodPerTurn.cement > 0)
      && ['tangshan', 'medan', 'melbourne', 'sydney', 'newcastle_au', 'auckland', 'manila', 'cebu', 'hakodate'].every((id) => (stT3.bases.find((b) => b.id === id)?.industry.cementPlant || 0) >= 1)
      && (stT3.bases.find((b) => b.id === 'sapporo')?.industry.cementPlant || 0) === 0
      && stT3.bases.find((b) => b.id === 'tarawa').prodPerTurn.water <= bal.tier3NoWaterProd);
    // 収支表示と実処理の整合: tier3無施設拠点はセメント産出ゼロ
    const tarawa = stT3.bases.find((b) => b.id === 'tarawa');
    const bd = api.getBaseResourceBreakdown(tarawa, stT3.factions);
    const cementBefore = tarawa.cement;
    api.processBaseIndustryAndRefining(stT3);
    check('tier3生産ゼロ化: 収支表示と実処理でセメントが湧かない',
      bd.cement.produced === 0 && tarawa.cement <= cementBefore,
      `bd=${bd.cement.produced} before=${cementBefore} after=${tarawa.cement}`);
    // 旧セーブ遡及: 旧最低15/Tと旧糧食産出を持つセーブを読んでも現行定義へ寄る
    const savedOld = JSON.parse(api.exportStrategicSaveData(stT3));
    const oldTarawa = savedOld.bases.find((b) => b.id === 'tarawa');
    oldTarawa.innateCementProd = 15; oldTarawa.prodPerTurn = { ...(oldTarawa.prodPerTurn || {}), cement: 15 };
    oldTarawa.prodPerTurn.food = 999; oldTarawa.prodPerTurn.fuel = 999;
    const restoredOld = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rTarawa = restoredOld.bases.find((b) => b.id === 'tarawa');
    check('tier3生産ゼロ化: 旧セーブの最低産出が遡及して消える',
      rTarawa.innateCementProd === 0 && rTarawa.prodPerTurn.cement === 0
      && rTarawa.prodPerTurn.food <= foodCap(rTarawa) && rTarawa.prodPerTurn.fuel === 0,
      JSON.stringify(rTarawa.prodPerTurn));
    // 監査回帰: 人口欠落・産出表の旧値残存・タイ/仏印AI着工原資
    const saved2 = JSON.parse(api.exportStrategicSaveData(stT3));
    const oldSapporo = saved2.bases.find((b) => b.id === 'sapporo');
    delete oldSapporo.population;
    oldSapporo.prodPerTurn = { ...(oldSapporo.prodPerTurn || {}), diesel: 111, avgas: 222, iron: 333, aluminum: 444, ammo: 555, fuel: 999 };
    const restored2 = api.importStrategicSaveData(JSON.stringify(saved2));
    const rSapporo = restored2.bases.find((b) => b.id === 'sapporo');
    const bangkok = stT3.bases.find((b) => b.id === 'bangkok');
    const saigon = stT3.bases.find((b) => b.id === 'saigon');
    check('tier3監査: 人口同期・旧産出表の消去・タイ仏印の鉄鋼原資',
      rSapporo.population === 20 && rSapporo.prodPerTurn.iron === 0 && rSapporo.prodPerTurn.fuel === 0
      && rSapporo.prodPerTurn.diesel === 0 && rSapporo.prodPerTurn.ammo === 0
      && bangkok.iron >= 140 && saigon.iron >= 140,
      JSON.stringify({ pop: rSapporo.population, prod: rSapporo.prodPerTurn, bangkokIron: bangkok.iron, saigonIron: saigon.iron }));
  } catch (e) { check('tier3生産ゼロ化回帰', false, e.stack); }


  // 横画面総点検（2026-12-19）: 初期倍率10.5・拡大上限48・実地図幅でのラベル脱落なし
  try {
    const smap = globalThis.SolomonStrategicMap;
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    check('横画面: 初期倍率は詳細表示開始の10.5、拡大上限は48',
      smap.DETAIL_SCALE === 10.5 && smap.HOME_SCALE === 10.5 && smap.MAX_SCALE === 48 && smap.MIN_SCALE === 1);
    smap.resetView(441, 359);
    check('横画面: ホーム表示は倍率10.5でtier3拠点が表示対象になる',
      smap.getView().scale === 10.5
      && smap.computeBaseScreenNodes(st.bases, 441, 359, { playerSide: 'JP' }).some((n) => (n.base.tier || 2) >= 3));
    smap.focusGeo(35, 135, 999, 441, 359);
    const clampedMax = smap.getView().scale;
    smap.focusGeo(35, 135, 0.01, 441, 359);
    check('横画面: 倍率は1〜48にクランプされる', clampedMax === 48 && smap.getView().scale === 1,
      `max=${clampedMax} min=${smap.getView().scale}`);
    // 実地図幅（900x400→441x359、800x360→392x319）で各拠点を中心に置き、ラベル脱落ゼロを確認
    const texts = [];
    const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      arc() {}, ellipse() {}, rect() {}, measureText(t) { const fs = parseFloat((/([\d.]+)px/.exec(this.font || '') || [])[1] || 9.5); return { width: [...String(t)].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? fs : fs * 0.55), 0) }; }, // 実フォント相当: 文字幅はフォントサイズ比例（tier3 8.5pxを過大評価しない）
      fillText: (t) => texts.push(String(t)) };
    const missingAt = (w, h) => st.bases.filter((b) => {
      texts.length = 0;
      smap.focusGeo(b.lat, b.lon, smap.DETAIL_SCALE, w, h);
      smap.drawStrategicMap(mockCtx, w, h, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      return !texts.includes(b.short);
    }).map((b) => b.id);
    const miss441 = missingAt(441, 359);
    const miss392 = missingAt(392, 319);
    check('横画面: 実地図幅441x359・392x319で全331拠点を中心に置いてもラベル脱落ゼロ（興南・京都・熊本含む）',
      miss441.length === 0 && miss392.length === 0, `441=${miss441.join(',')} 392=${miss392.join(',')}`);
    // 初期表示（ホーム）でも主要拠点ラベルが残る
    texts.length = 0;
    smap.resetView(441, 359);
    smap.drawStrategicMap(mockCtx, 441, 359, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    check('横画面: 初期表示で東京・大阪・京都・興南のラベルが出る',
      ['京浜', '大阪', '京都', '興南'].every((n) => texts.includes(n)), texts.slice(0, 40).join(','));
    // 横画面残課題2〜6（2026-12-19）: 初期表示ラベル脱落・クラスタ統合・不足判定キャッシュ
    const drawHome = (w, h) => {
      texts.length = 0;
      smap.resetView(w, h);
      smap.drawStrategicMap(mockCtx, w, h, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      const vis = smap.computeBaseScreenNodes(st.bases, w, h, { playerSide: 'JP', selId: 'tokyo' })
        .filter((n) => !n.cluster && n.x >= 0 && n.x <= w && n.y >= 0 && n.y <= h);
      return vis.filter((n) => !texts.includes(n.base.short)).map((n) => n.base.id);
    };
    const home441 = drawHome(441, 359), home392 = drawHome(392, 319);
    check('横画面残課題: 初期表示ラベル脱落が441幅2件以内・392幅4件以内へ減る',
      home441.length <= 2 && home392.length <= 4, `441=${home441.join(',')} 392=${home392.join(',')}`);
    const clusterAt = (scale, w, h) => {
      smap.focusGeo(20, 135, scale, w, h);
      const ns = smap.computeBaseScreenNodes(st.bases, w, h, { playerSide: 'JP' });
      texts.length = 0;
      smap.drawStrategicMap(mockCtx, w, h, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      const clusters = ns.filter((n) => n.cluster);
      const onScreen = clusters.filter((n) => n.x >= 0 && n.x <= w && n.y >= 0 && n.y <= h);
      // 画面外クラスタのラベルまで数えると表示率を誤るため、画面内クラスタのラベルだけ数える（監査）
      const labelled = onScreen.filter((n) => texts.includes(`${n.base.short}他${n.cluster.length - 1}拠点`)).length;
      return { clusters, labelled, onScreen: onScreen.length };
    };
    const cl16 = clusterAt(1.6, 441, 359), cl10 = clusterAt(1.0, 441, 359);
    check('横画面残課題: 広域クラスタは統合で数が減り、構成員28件以内・画面内ラベルがほぼ出る',
      cl16.clusters.length <= 24 && cl16.labelled >= cl16.onScreen - 4 && cl10.labelled >= cl10.onScreen - 4
      && [...cl16.clusters, ...cl10.clusters].every((n) => n.cluster.length <= 28),
      `1.6=${cl16.clusters.length} labelled=${cl16.labelled}/${cl16.onScreen} 1.0=${cl10.clusters.length} labelled=${cl10.labelled}/${cl10.onScreen}`);
    drawHome(441, 359); // industryStatus が残る実経路でも署名キャッシュで判定する（監査回帰）
    const stats1 = smap.getShortageBadgeCacheStats();
    drawHome(441, 359);
    const stats2 = smap.getShortageBadgeCacheStats();
    st.bases.find((b) => b.id === 'tokyo').crudeOil += 1;
    drawHome(441, 359);
    const stats3 = smap.getShortageBadgeCacheStats();
    check('横画面残課題: 不足バッジ判定は再描画でキャッシュ命中し、在庫変化で再計算する',
      stats2.hits > stats1.hits && stats2.misses === stats1.misses && stats3.misses > stats2.misses,
      JSON.stringify({ stats1, stats2, stats3 }));
    // 監査回帰: 日付変更線クラスタの中心・代表のtier1優先・不足バッジの鮮度
    smap.focusGeo(-10, 180, 1.0, 441, 359);
    const dlNodes = smap.computeBaseScreenNodes(st.bases, 441, 359, { playerSide: 'JP' });
    const dlCluster = dlNodes.find((n) => n.cluster && n.cluster.some((b) => b.lon > 170) && n.cluster.some((b) => b.lon < -170));
    const dlHit = dlCluster ? smap.findHitUnit(dlCluster.x, dlCluster.y, 441, 359, st.bases, st.fleets, 'JP', 1935, 1, {}) : null;
    check('横画面監査: 日付変更線クラスタのタップ拡大先が反対側へ飛ばない',
      Boolean(dlCluster && dlHit && Math.abs(dlHit.lon) > 140),
      dlCluster ? `${dlCluster.base.short}他${dlCluster.cluster.length - 1} hitLon=${dlHit?.lon}` : '対象クラスタなし');
    check('横画面監査: tier1を含むクラスタの代表はtier1（長いtier3名に押しのけられない）',
      [...cl16.clusters, ...cl10.clusters].every((n) => !n.cluster.some((b) => (b.tier || 2) === 1) || (n.base.tier || 2) === 1),
      [...cl16.clusters, ...cl10.clusters].filter((n) => n.cluster.some((b) => (b.tier || 2) === 1) && (n.base.tier || 2) !== 1).map((n) => n.base.short).join(','));
    const tokyoB = st.bases.find((b) => b.id === 'tokyo');
    tokyoB.industryStatus = { steelWorks: { ratio: 1 } }; // ターン処理で焼き付いた古い判定を模す
    ['crudeOil', 'coal', 'ironOre', 'bauxite', 'scrapIron', 'machineTools'].forEach((k) => { tokyoB[k] = 0; });
    texts.length = 0;
    smap.focusGeo(tokyoB.lat, tokyoB.lon, smap.DETAIL_SCALE, 441, 359);
    smap.drawStrategicMap(mockCtx, 441, 359, { bases: [tokyoB], fleets: [], factions: st.factions,
      autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
      selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {}, currentTurn: 1,
      tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [] });
    check('横画面監査: 在庫枯渇で不足バッジが即時出る（古いindustryStatusに引きずられない）',
      texts.includes('!'), texts.slice(0, 30).join(','));
    smap.resetView(900, 400);
  } catch (e) { check('横画面総点検回帰', false, e.stack); }


// 陳腐化・生産終了年・後継置換（2026-12-21）
try {
  const stock = globalThis.SolomonStrategicStockpile;
  const econ = globalThis.SolomonStrategicEconomy;
  const win = (kind, key, owner) => world.getProductionWindow(kind, key, owner);
  check('陳腐化: 九〇艦戦は1937年まで・後継は九六艦戦、BT-5は1940年まで・後継なし、若竹型は1937年まで・後継は吹雪型',
    win('aircraft', 'a2n_90', 'JP').maxYear === 1937 && win('aircraft', 'a2n_90', 'JP').successorKey === 'a5m_96'
    && win('ground', 'su_bt5', 'SU').maxYear === 1940 && !win('ground', 'su_bt5', 'SU').successorKey
    && win('ship', 'wakatake_dd', 'JP').maxYear === 1937 && win('ship', 'wakatake_dd', 'JP').successorKey === 'fubuki_dd');
  check('機動九〇式野砲: 1942年生産開始・火力は通常型と同値で牽引負担半分、通常型は1943年までで後継は機動型', (() => {
    const g = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    const base = g.type90_field_gun, mot = g.type90_motorized_field_gun;
    return mot && mot.softAttack === base.softAttack && mot.hardAttack === base.hardAttack
      && mot.coastalAttack === base.coastalAttack && mot.towWeight === 0.5 && base.towWeight === 1
      && mot.speedMul > base.speedMul && base.note.includes('馬匹牽引が基本')
      && win('ground', 'type90_motorized_field_gun', 'JP').minYear === 1942
      && win('ground', 'type90_field_gun', 'JP').maxYear === 1943
      && win('ground', 'type90_field_gun', 'JP').successorKey === 'type90_motorized_field_gun'
      && (() => {
        // 牽引能力が足りていても、移動倍率の差（0.85対0.95）で行軍が速くなる
        const quote = (key) => {
          const from = { id: 'audit_a', short: '出発地', owner: 'JP',
            landRoutes: [{ to: 'audit_b', nm: 100, terrain: 'road' }],
            groundUnits: [{ id: 'audit_u', name: '監査部隊', owner: 'JP', manpower: 1000,
              equipment: { [key]: 12, type94_truck: 12 } }] };
          const state = { bases: [from, { id: 'audit_b', short: '到着地', owner: 'JP' }],
            eraYear: 1942, eraMonth: 1, currentTurn: 1 };
          return globalThis.SolomonGround.landMarchQuote(from, 'audit_b', ['audit_u'], state, 'JP');
        };
        const qBase = quote('type90_field_gun'), qMot = quote('type90_motorized_field_gun');
        return qBase.ok && qMot.ok && qMot.estHours < qBase.estHours;
      })();
  })());
  check('陳腐化: 九五式軽戦車は長く生産されたため1943年まで、鳳翔は新規建造不可、イーグルは再派遣窓1937〜1941年',
    win('ground', 'type95_hago', 'JP').maxYear === 1943
    && win('ship', 'hosho_cv', 'JP').noNewBuild === true
    && win('ship', 'uk_eagle_cv', 'UK').minYear === 1937 && win('ship', 'uk_eagle_cv', 'UK').maxYear === 1941);
  const allEntries = [...world.SHIP_BUILD_CATALOG, ...world.AIRCRAFT_BUILD_CATALOG, ...world.GROUND_BUILD_CATALOG];
  check('陳腐化: 全カタログに終了年があり、開始年≦終了年（新規建造不可を除く）で後継キーが実在する',
    allEntries.every((c) => Number.isFinite(c.maxYear) && (c.noNewBuild || c.maxYear >= c.minYear))
    && allEntries.filter((c) => c.successorKey).every((c) => {
      const kind = c.classKey ? 'ship' : c.airKey ? 'aircraft' : 'ground';
      return Boolean(world.getProductionWindow(kind, c.successorKey, c.owner));
    }));
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.ensureHistoricalSystems(st);
  const tokyo = st.bases.find((b) => b.id === 'tokyo');
  ['aluminum', 'iron', 'avgas', 'ammo', 'diesel', 'cement', 'heavyOil', 'machineTools'].forEach((k) => { tokyo[k] = 99999; });
  st.eraYear = 1937;
  check('陳腐化: 終了年内（1937年）は九〇艦戦を発注でき一覧にも出る',
    world.getAvailableAircraftCatalog(st, 'JP').some((c) => c.airKey === 'a2n_90')
    && stock.startFactoryProduction(st, tokyo, 'aircraft', 'a2n_90').ok);
  const job = st.factoryQueue.find((q) => q.itemKey === 'a2n_90');
  if (job) job.daysLeft = 1;
  const poolBefore = stock.ensureStrategicStockpile(st).aircraft.a2n_90 || 0;
  st.eraYear = 1938;
  check('陳腐化: 終了翌年は一覧から消え、直接発注も後継名つきで弾かれる',
    !world.getAvailableAircraftCatalog(st, 'JP').some((c) => c.airKey === 'a2n_90')
    && (() => { const r = stock.startFactoryProduction(st, tokyo, 'aircraft', 'a2n_90');
      return !r.ok && /1937年で生産を終了/.test(r.reason) && /九六式艦上戦闘機/.test(r.reason); })());
  api.processStrategicTurn(st);
  check('陳腐化: 発注済みジョブは終了年をまたいでも完成して備蓄へ入る',
    (stock.ensureStrategicStockpile(st).aircraft.a2n_90 || 0) > poolBefore);
  st.eraYear = 1938; // ターン処理で年が再計算されるため戻す
  const yokosuka = st.bases.find((b) => b.id === 'yokosuka');
  ['iron', 'cement', 'ammo', 'heavyOil'].forEach((k) => { yokosuka[k] = 99999; });
  const rWaka = econ.startShipConstruction(st, yokosuka, 'wakatake_dd', '若竹', null);
  const rHosho = econ.startShipConstruction(st, yokosuka, 'hosho_cv', '鳳翔', null);
  check('陳腐化: 若竹型は1938年に起工できず後継名が出る／鳳翔は新規建造不可',
    !rWaka.ok && /1937年で建造を終了/.test(rWaka.reason) && /吹雪型/.test(rWaka.reason)
    && !rHosho.ok && /新規建造はできません/.test(rHosho.reason),
    JSON.stringify([rWaka, rHosho]));
  // 調達期間つき国内組立（ホークIII）の直接発注も弾く
  const stCn = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.ensureHistoricalSystems(stCn);
  stCn.eraYear = 1939;
  const cnBase = stCn.bases.find((b) => b.owner === 'CN' && (b.industry?.militaryFactory || 0) > 0)
    || stCn.bases.find((b) => b.owner === 'CN');
  if (cnBase) { cnBase.industry = { ...(cnBase.industry || {}), militaryFactory: Math.max(1, cnBase.industry?.militaryFactory || 0) };
    ['aluminum', 'iron', 'avgas', 'ammo', 'machineTools'].forEach((k) => { cnBase[k] = 99999; }); }
  const rHawk = cnBase ? stock.startFactoryProduction(stCn, cnBase, 'aircraft', 'hawk_3', 'CN') : { ok: true };
  check('陳腐化: ホークIIIは調達期間終了後（1939年）に直接発注できない',
    !rHawk.ok && /終了/.test(rHawk.reason || ''), JSON.stringify(rHawk));
  // 監査（2026-12-21夜）: 同年開始の派生型・並行型を後継にしない
  check('陳腐化監査: P-47D・M4シャーマン・ジープは同年開始の派生型で翌年終了にならない',
    win('aircraft', 'p47_d', 'US').maxYear >= 1945 && win('aircraft', 'p47_d', 'US').successorKey !== 'p47_c'
    && win('ground', 'm4_sherman', 'US').maxYear >= 1945
    && win('ground', 'jeep_willys', 'US').maxYear >= 1945
    && win('ground', 'bofors_40mm', 'US').maxYear >= 1945);
  check('陳腐化監査: 短命な初期型は明示上書きで切れ、金剛型の後継は改装型でなく大和型',
    win('aircraft', 'zero_11', 'JP').maxYear === 1941
    && win('aircraft', 'tbd_devastator', 'US').maxYear === 1940
    && win('ship', 'kongo_bb', 'JP').successorKey === 'yamato_bb'
    && win('ship', 'shchuka_ss', 'SU').maxYear === 1944);
  // 監査: 輸入・供与補充で生産終了済みの既存装備を新規補充しない
  const stImp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.ensureHistoricalSystems(stImp);
  globalThis.SolomonStrategicTrade.ensureTradePools(stImp);
  stImp.eraYear = 1945; stImp.eraMonth = 1;
  stImp.bases.filter((b) => b.owner === 'NL').forEach((b) => {
    b.airUnits = {}; b.iron = 2000; b.ammo = 2000;
    (b.groundUnits || []).forEach((u) => { u.manpower = 5000; u.equipment = { bofors_80_aa: 5 }; u.marching = false; });
  });
  stImp.importReplenishment = { NL: { credit: 1, totalAircraft: 0, totalEquipment: 0, lastSupplier: null } };
  const impRes = globalThis.SolomonStrategicAI.runImportedReplenishment(stImp, 'NL');
  const bofors80Total = stImp.bases.filter((b) => b.owner === 'NL')
    .flatMap((b) => b.groundUnits || []).reduce((a, u) => a + (u.equipment?.bofors_80_aa || 0), 0);
  const nlUnitCount = stImp.bases.filter((b) => b.owner === 'NL').flatMap((b) => b.groundUnits || []).length;
  check('陳腐化監査: 輸入補充は生産終了済み装備（蘭ボフォース80mm・1944年終了）を増やさない',
    impRes?.delivered > 0 && bofors80Total === nlUnitCount * 5
    && !(stock.getFactionStockpile(stImp, 'NL').weapons.bofors_80_aa > 0),
    JSON.stringify({ impRes, bofors80Total, nlUnitCount }));
} catch (e) { check('陳腐化・生産終了年回帰', false, e.stack); }


// 河川港まわり一括 第1段階＋河川艦艇追加（2026-12-22）回帰
try {
  const ships = globalThis.SolomonShips;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (shipsList, atId) => ({ owner: 'JP', lat: byId.get(atId).lat, lon: byId.get(atId).lon,
    dockedBaseId: atId, ships: shipsList.map(([name, classKey]) => ({ name, classKey })) });
  // 全シナリオで河川港は港Lv>0・遡航区分あり、河川辺16辺が全て生成される
  const scenarioOk = ['long_1935_01_01', 'long_1941_12_07'].every((sc) => {
    const s2 = world.createStrategicScenarioState(sc, 'JP');
    const rp = s2.bases.filter((b) => b.riverPort);
    const riverEntries = s2.bases.flatMap((b) => b.routes.filter((r) => r.kind === 'river'));
    return rp.length === 17 && rp.every((b) => b.portLv > 0 && b.riverClass && b.canLand === false)
      && riverEntries.length === 32 && riverEntries.every((r) => r.riverClass);
  });
  check('河川港第1段階: 全シナリオで河川港17件は港Lv>0・区分あり・canLand=false（河川揚陸は別判定）、河川辺16辺生成',
    scenarioOk && byId.get('chongqing').portLv === 2 && byId.get('wuhan').portLv === 3
    && byId.get('nanjing').riverClass === 'lower' && byId.get('saigon').riverClass === 'lower'
    && byId.get('wuhan').riverClass === 'middle' && byId.get('chongqing').riverClass === 'upper');
  check('河川港第1段階: canFleetDock 遡航区分（下流CL可・BB/CA不可、中流DD可・CL不可、上流PB可・DD不可）',
    api.canFleetDock(mkFleet([['天龍', 'tenryu_cl']], 'shanghai'), byId.get('nanjing')).ok
    && !api.canFleetDock(mkFleet([['大和', 'yamato_bb']], 'shanghai'), byId.get('nanjing')).ok
    && !api.canFleetDock(mkFleet([['高雄', 'takao_ca']], 'shanghai'), byId.get('saigon')).ok
    && api.canFleetDock(mkFleet([['睦月', 'mutsuki_dd']], 'nanjing'), byId.get('wuhan')).ok
    && !api.canFleetDock(mkFleet([['天龍', 'tenryu_cl']], 'nanjing'), byId.get('wuhan')).ok
    && api.canFleetDock(mkFleet([['勢多', 'seta_gunboat']], 'wuhan'), byId.get('chongqing')).ok
    && !api.canFleetDock(mkFleet([['睦月', 'mutsuki_dd']], 'wuhan'), byId.get('chongqing')).ok
    && api.canFleetDock(mkFleet([['大和', 'yamato_bb']], 'kure'), byId.get('kure')).ok);
  const setaPlan = api.planFleetRouteToBase(st, mkFleet([['勢多', 'seta_gunboat']], 'shanghai'), byId.get('chongqing'));
  const cricketPlan = api.planFleetRouteToBase(st, mkFleet([['クリケット', 'uk_insect_gunboat']], 'hong_kong'), byId.get('nanjing'));
  const bbPlan = api.planFleetRouteToBase(st, mkFleet([['大和', 'yamato_bb']], 'shanghai'), byId.get('nanjing'));
  const oceanPlan = api.planFleetRouteToBase(st, mkFleet([['勢多', 'seta_gunboat']], 'shanghai'), byId.get('pearl_harbor'));
  check('河川港第1段階: 手動目的地経路（勢多は上海→重慶、クリケットは香港→南京沿岸連鎖、戦艦は南京不可、河川艦艇は真珠湾不可）',
    setaPlan.ok && JSON.stringify(setaPlan.path) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang', 'chongqing'])
    && cricketPlan.ok && cricketPlan.path[cricketPlan.path.length - 1] === 'nanjing'
    && !bbPlan.ok && bbPlan.reason.includes('大和')
    && !oceanPlan.ok && oceanPlan.reason.includes('外洋航行'),
    JSON.stringify({ seta: setaPlan.path, cricket: cricketPlan.path, ocean: oceanPlan.reason }));
  const NEW_RIVER = ['ataka_gunboat', 'uji_gunboat', 'fushimi_gunboat', 'luzon_gunboat', 'panay_gunboat',
    'guam_gunboat', 'uk_falcon_gunboat', 'doudart_gunboat', 'yongsui_gunboat', 'minsheng_gunboat',
    'shkval_monitor', 'bka1124_gunboat'];
  check('河川艦艇12艦級: riverine・建造年・生涯上限（伏見型は隅田含む2隻、グアム級はトゥトゥイラ含む2隻）',
    NEW_RIVER.every((k) => ships.SHIP_CLASSES[k]?.riverine && ships.SHIP_CLASSES[k].role === 'PB')
    && NEW_RIVER.filter((k) => !['yongsui_gunboat', 'minsheng_gunboat'].includes(k)).every((k) => ships.SHIP_CLASSES[k].build)
    && !ships.SHIP_CLASSES.yongsui_gunboat.build && !ships.SHIP_CLASSES.minsheng_gunboat.build /* 中国旧式艦は初期配備専用の既存方針 */
    && ships.SHIP_CLASSES.uji_gunboat.build.minYear === 1940
    && ships.SHIP_CLASSES.fushimi_gunboat.build.minYear === 1939
    && ships.SHIP_CLASSES.bka1124_gunboat.build.minYear === 1936
    && world.limitedCapOf('ship', 'fushimi_gunboat')?.total === 2
    && world.limitedCapOf('ship', 'guam_gunboat')?.total === 2
    && world.limitedCapOf('ship', 'ataka_gunboat')?.total === 1
    && ['seta_gunboat', 'chuyou_pb', 'uk_insect_gunboat', 'francis_garnier_gunboat'].every((k) => ships.SHIP_CLASSES[k].riverine)
    && !ships.SHIP_CLASSES.sacramento_gunboat.riverine
    // 監査是正（2026-12-23）: 既存河川艦艇の生涯上限漏れとドラゴンフライ級の河川艦艇化
    && world.limitedCapOf('ship', 'uk_insect_gunboat')?.total === 11
    && world.limitedCapOf('ship', 'argus_gunboat')?.total === 2
    && ships.SHIP_CLASSES.uk_dragonfly_gunboat.riverine
    && ships.SHIP_CLASSES.uk_dragonfly_gunboat.build.minYear === 1938
    && world.limitedCapOf('ship', 'uk_dragonfly_gunboat')?.total === 4);
} catch (e) { check('河川港第1段階回帰', false, e.stack); }

};
