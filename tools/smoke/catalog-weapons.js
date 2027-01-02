'use strict';
// スモークテスト分割: catalog: 兵器カタログ・技術ツリー・表示監査（tools/smoke/catalog.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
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
  }
  // 零戦if改修廃止（2026-12-26）: カタログ・キット・技術ノードから消え、
  // 旧セーブの施工済み機は五二型へ寄り、研究状態は除去される（冪等）
  {
    const jpNodes = tree.TECH_TREE_DEFS.JP.map((n) => n.key);
    const oldSave = {
      playerSide: 'JP', saveFormatVersion: 3,
      stockpile: { aircraft: { zero_52: 3, zero_armor: 10, zero_engine: 4 }, weapons: {} },
      stockpileBySide: { JP: { aircraft: { zero_armor: 2 }, weapons: {} } },
      bases: [{ id: 'tokyo', owner: 'JP', airUnits: { zero_armor: 6, zero_21: 9 } }],
      fleets: [{ id: 'f1', owner: 'JP', ships: [{ name: '赤城', classKey: 'akagi_cv', airUnits: { zero_engine: 5 } }],
        equipmentCargo: { aircraft: { zero_armor: 1 }, weapons: {} } }],
      airFlights: [{ id: 'fl1', squadrons: { zero_armor: 2, zero_52: 1 } }],
      factoryQueue: [{ id: 'fq1', owner: 'JP', kind: 'aircraft', itemKey: 'zero_engine', itemName: '零戦 エンジン換装型（if改修）', lotSize: 6 }],
      factions: { JP: { unlockedTechs: ['jp_wpn_zero_52', 'jp_mod_zero_armor'],
        activeResearchKeys: ['jp_mod_zero_engine'], techProgress: { jp_mod_zero_armor: 50, jp_wpn_zero_52c: 10 } } },
      fieldRefitCooldowns: { 'JP:jp_mod_zero_armor': 12, 'JP:jp_mod_chiha_long': 3 },
      intelCatalog: { US: { aircraft: { zero_armor: { lv: 2, notes: ['防弾'] }, zero_52: { lv: 1, notes: [] } } } },
      battleLog: ['同じ記録', '同じ記録']
    };
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave);
    const snapshot = JSON.stringify(oldSave);
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave); // 冪等
    check('零戦if改修廃止: カタログ・キット・ノードから消え旧セーブは五二型へ移行（冪等）',
      !air.zero_armor && !air.zero_engine
      && !tree.WEAPON_MOD_KITS && !tree.applyFieldRefit
      && !jpNodes.includes('jp_mod_zero_armor') && !jpNodes.includes('jp_mod_zero_engine')
      && oldSave.stockpile.aircraft.zero_52 === 17 && !('zero_armor' in oldSave.stockpile.aircraft)
      && oldSave.stockpileBySide.JP.aircraft.zero_52 === 2
      && oldSave.bases[0].airUnits.zero_52 === 6 && oldSave.bases[0].airUnits.zero_21 === 9
      && oldSave.fleets[0].ships[0].airUnits.zero_52 === 5
      && oldSave.fleets[0].equipmentCargo.aircraft.zero_52 === 1
      && oldSave.airFlights[0].squadrons.zero_52 === 3
      && oldSave.factoryQueue[0].itemKey === 'zero_52'
      && oldSave.factoryQueue[0].itemName === air.zero_52.name
      && JSON.stringify(oldSave.factions.JP.unlockedTechs) === JSON.stringify(['jp_wpn_zero_52'])
      && oldSave.factions.JP.activeResearchKeys.length === 0
      && !('jp_mod_zero_armor' in oldSave.factions.JP.techProgress)
      && oldSave.factions.JP.techProgress.jp_wpn_zero_52c === 10
      && !('JP:jp_mod_zero_armor' in oldSave.fieldRefitCooldowns)
      && !('JP:jp_mod_chiha_long' in oldSave.fieldRefitCooldowns)
      && oldSave.intelCatalog.US.aircraft.zero_52.lv === 2
      && !('zero_armor' in oldSave.intelCatalog.US.aircraft)
      && oldSave.battleLog.length === 2
      && JSON.stringify(oldSave) === snapshot,
      snapshot);
  }
  // 残存if改修4件の廃止（2026-12-26）: 3件は削除、M4は史実型式M4A3E2へ寄せ替え。
  // 旧セーブの施工・生産済みは改修元／史実型式へ移り、キット技術は消える（冪等）。
  {
    const ground = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    const jpNodes = tree.TECH_TREE_DEFS.JP.map((n) => n.key);
    const usNodes = tree.TECH_TREE_DEFS.US.map((n) => n.key);
    const oldSave = {
      playerSide: 'US', saveFormatVersion: 3,
      stockpile: { aircraft: { f4u_corsair: 2, f4u_rocket: 10, b29_incendiary: 3 },
        weapons: { type97_chiha: 1, type97_longgun: 7, m4_jumbo: 8 } },
      stockpileBySide: {
        JP: { aircraft: {}, weapons: { type97_longgun: 2 } },
        US: { aircraft: { b29_incendiary: 2 }, weapons: { m4_jumbo: 4 } }
      },
      bases: [{ id: 'tokyo', owner: 'JP', airUnits: { f4u_rocket: 3 },
        groundUnits: [{ id: 'u1', owner: 'JP', equipment: { type97_longgun: 5 } },
          { id: 'u2', owner: 'US', equipment: { m4_jumbo: 6 } }] }],
      fleets: [{ id: 'f1', owner: 'US', ships: [{ name: 'エセックス', classKey: 'essex_cv', airUnits: { f4u_rocket: 2 } }],
        equipmentCargo: { aircraft: { b29_incendiary: 1 }, weapons: { m4_jumbo: 3 } },
        troopLoad: [{ id: 't1', owner: 'US', equipment: { m4_jumbo: 2 } }] }],
      airFlights: [{ id: 'fl1', owner: 'US', squadrons: { f4u_rocket: 2, b29_incendiary: 1 } }],
      factoryQueue: [
        { id: 'q1', owner: 'JP', kind: 'ground', itemKey: 'type97_longgun', itemName: '九七式中戦車 長砲身換装型（if改修）', lotSize: 6 },
        { id: 'q2', owner: 'US', kind: 'aircraft', itemKey: 'f4u_rocket', itemName: 'F4U ロケット・爆装強化型（if改修）', lotSize: 12 },
        { id: 'q3', owner: 'US', kind: 'aircraft', itemKey: 'b29_incendiary', itemName: 'B-29 焼夷特化型（if改修）', lotSize: 6 },
        { id: 'q4', owner: 'US', kind: 'ground', itemKey: 'm4_jumbo', itemName: 'M4シャーマン 装甲増強型（if改修）', lotSize: 6 }
      ],
      factions: {
        JP: { unlockedTechs: ['jp_wpn_chiha', 'jp_mod_chiha_long'],
          activeResearchKeys: ['jp_mod_chiha_long'], techProgress: { jp_mod_chiha_long: 40 } },
        US: { unlockedTechs: ['us_wpn_sherman', 'us_mod_f4u_rocket', 'us_mod_m4_jumbo'],
          activeResearchKeys: ['us_mod_b29_inc', 'us_mod_m4_jumbo'],
          techProgress: { us_mod_f4u_rocket: 30, us_mod_m4_jumbo: 70, us_wpn_m4a3e2: 20 } }
      },
      fieldRefitCooldowns: { 'JP:jp_mod_chiha_long': 3, 'US:us_mod_f4u_rocket': 4,
        'US:us_mod_b29_inc': 5, 'US:us_mod_m4_jumbo': 6 },
      intelCatalog: {
        JP: { ground: { type97_longgun: { lv: 2, notes: ['長砲身'] }, type97_chiha: { lv: 1, notes: [] } } },
        US: { aircraft: { f4u_rocket: { lv: 3, notes: ['ロケット'] } },
          ground: { m4_jumbo: { lv: 2, notes: ['装甲'] }, m4a3e2_jumbo: { lv: 1, notes: [] } } }
      },
      limitedUnitLedger: { US: { 'ground:m4_jumbo': 100, 'ground:m4a3e2_jumbo': 20 } },
      battleLog: ['同じ記録', '同じ記録']
    };
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave);
    const snapshot = JSON.stringify(oldSave);
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave); // 冪等
    const m4Node = tree.TECH_TREE_DEFS.US.find((n) => n.key === 'us_wpn_m4a3e2');
    check('残存if改修廃止: 3件削除・M4A3E2史実型式化・旧セーブ移行（冪等）',
      !ground.type97_longgun && !air.f4u_rocket && !air.b29_incendiary && !ground.m4_jumbo
      && ground.m4a3e2_jumbo?.name === 'M4A3E2シャーマン（ジャンボ）'
      && ground.m4a3e2_jumbo.build.reqTech === 'us_wpn_m4a3e2'
      && ground.m4a3e2_jumbo.build.maxYear === 1944
      && world.limitedCapOf('ground', 'm4a3e2_jumbo')?.total === 254
      && world.limitedCapOf('ground', 'm4a3e2_jumbo')?.mode === 'lifetime'
      && world.getProductionWindow('ground', 'm4a3e2_jumbo', 'US')?.maxYear === 1944
      && m4Node?.prereq.includes('us_wpn_sherman')
      && !jpNodes.includes('jp_mod_chiha_long')
      && !['us_mod_f4u_rocket', 'us_mod_b29_inc', 'us_mod_m4_jumbo'].some((k) => usNodes.includes(k))
      && oldSave.stockpile.aircraft.f4u_corsair === 12
      && oldSave.stockpile.aircraft.b29_superfortress === 3
      && oldSave.stockpile.weapons.type97_chiha === 8
      && oldSave.stockpile.weapons.m4a3e2_jumbo === 8
      && oldSave.stockpileBySide.JP.weapons.type97_chiha === 2
      && oldSave.stockpileBySide.US.aircraft.b29_superfortress === 2
      && oldSave.stockpileBySide.US.weapons.m4a3e2_jumbo === 4
      && oldSave.bases[0].airUnits.f4u_corsair === 3
      && oldSave.bases[0].groundUnits[0].equipment.type97_chiha === 5
      && oldSave.bases[0].groundUnits[1].equipment.m4a3e2_jumbo === 6
      && oldSave.fleets[0].ships[0].airUnits.f4u_corsair === 2
      && oldSave.fleets[0].equipmentCargo.aircraft.b29_superfortress === 1
      && oldSave.fleets[0].equipmentCargo.weapons.m4a3e2_jumbo === 3
      && oldSave.fleets[0].troopLoad[0].equipment.m4a3e2_jumbo === 2
      && oldSave.airFlights[0].squadrons.f4u_corsair === 2
      && oldSave.airFlights[0].squadrons.b29_superfortress === 1
      && JSON.stringify(oldSave.factoryQueue.map((q) => q.itemKey))
        === JSON.stringify(['type97_chiha', 'f4u_corsair', 'b29_superfortress', 'm4a3e2_jumbo'])
      && oldSave.factoryQueue[3].itemName === ground.m4a3e2_jumbo.name
      && JSON.stringify(oldSave.factions.JP.unlockedTechs) === JSON.stringify(['jp_wpn_chiha'])
      && oldSave.factions.JP.activeResearchKeys.length === 0
      && !('jp_mod_chiha_long' in oldSave.factions.JP.techProgress)
      && JSON.stringify(oldSave.factions.US.unlockedTechs)
        === JSON.stringify(['us_wpn_sherman', 'us_wpn_m4a3e2'])
      && JSON.stringify(oldSave.factions.US.activeResearchKeys) === JSON.stringify(['us_wpn_m4a3e2'])
      && oldSave.factions.US.techProgress.us_wpn_m4a3e2 === 70
      && !('us_mod_f4u_rocket' in oldSave.factions.US.techProgress)
      && Object.keys(oldSave.fieldRefitCooldowns).length === 0
      && oldSave.intelCatalog.JP.ground.type97_chiha.lv === 2
      && oldSave.intelCatalog.US.aircraft.f4u_corsair.lv === 3
      && oldSave.intelCatalog.US.ground.m4a3e2_jumbo.lv === 2
      && oldSave.limitedUnitLedger.US['ground:m4a3e2_jumbo'] === 120
      && !('ground:m4_jumbo' in oldSave.limitedUnitLedger.US)
      && oldSave.battleLog.length === 2
      && JSON.stringify(oldSave) === snapshot,
      snapshot);
  }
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
        && !(k === 'rin_bathurst_corvette' && rk === 'asw_upgrade')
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
      aaOf('nc_bb', ['aa_1943', 'aa_1944']) === 40
      && aaOf('southdakota_bb', ['aa_1943', 'aa_1944']) === 41
      && aaOf('essex_cv', ['aa_1944']) === 40
      && aaOf('lexington_cv', ['aa_1943', 'aa_1944']) === 32
      && aaOf('pennsylvania_bb', ['aa_1943', 'aa_1944']) === 32
      && aaOf('cleveland_cl', ['aa_1944']) === 32
      && aaOf('atlanta_cl', ['aa_1943']) === 34
      && aaOf('uk_king_george_v_bb', ['aa_1944']) === 36
      && aaOf('uk_illustrious_cv', ['aa_1944']) === 34
      && aaOf('uk_dido_cl', ['aa_1944']) === 30
      && aaOf('uk_town_southampton_cl', ['aa_1944']) === 26);
    // 米英主力艦の後期諸元と対空改装の史実照合（2026-12-25）
    check('米英主力艦照合: 標準型電探・英主力艦電探統一・ネルソン魚雷文面・レキシントン1935年姿',
      classes.pennsylvania_bb.surfaceRadarNm === 16 && classes.pennsylvania_bb.airRadarNm === 60
      && classes.newyork_bb.airRadarNm === 60 && classes.wyoming_bb.airRadarNm === 60
      && classes.uk_king_george_v_bb.surfaceRadarNm === 16 && classes.uk_king_george_v_bb.airRadarNm === 50
      && classes.uk_nelson_bb.surfaceRadarNm === 16 && classes.uk_nelson_bb.aa === 28
      && classes.uk_nelson_bb.armament.torp.includes('62.2cm水中魚雷発射管')
      && classes.uk_revenge_bb.aa === 12 && aaOf('uk_revenge_bb', ['aa_1944']) === 22
      && classes.uk_renown_bc.aa === 30 && classes.uk_renown_bc.refitOptions.length === 0
      && classes.uk_repulse_bc.aa === 13 && aaOf('uk_repulse_bc', ['aa_1942', 'aa_1944']) === 23
      && classes.uk_warspite_bb.aa === 17 && aaOf('uk_warspite_bb', ['aa_1944']) === 27
      && classes.uk_queen_elizabeth_bb.aa === 31
      && classes.lexington_cv.armament.main.includes('20.3cm連装砲')
      && !classes.lexington_cv.armament.mg.includes('28mm')
      && classes.ranger_cv.airRadarNm === 65 && classes.wasp_cv.maxKt === 29
      && classes.midway_cv.maxKt === 33 && classes.alaska_ca.buoyancy === 140
      && classes.uk_hermes_cv.refitOptions.length === 0 && classes.uk_hermes_cv.torpedoDefense === 1
      && classes.uk_attacker_cve.airCap === 24 && classes.uk_ruler_cve.aa === 16
      && classes.uk_ruler_cve.note.includes('カサブランカ級')
      && classes.charger_cve.airCap === 21 && classes.charger_cve.refitOptions.length === 0
      && classes.independence_cvl.airCap === 34,
      JSON.stringify({ penn: classes.pennsylvania_bb.airRadarNm, nelson: classes.uk_nelson_bb.aa }));
    check('対空整合: 小型艦・護衛空母・日本艦の累積は艦種別に逓減する',
      aaOf('kagero_dd', ['aa_1944', 'asw_upgrade']) === 17
      && aaOf('pt_boat', ['aa_1944']) === 10
      && aaOf('lst_2', ['aa_1944']) === 12
      && aaOf('taiyo_cve', ['aa_1944']) === 15
      && aaOf('soryu_cv', ['aa_1944']) === 24
      && aaOf('agano_cl', ['aa_1943', 'asw_upgrade']) === 20
      && aaOf('oyodo_cl', ['aa_1943', 'asw_upgrade']) === 24
      && aaOf('sangamon_cve', ['aa_1943', 'aa_1944']) === 19);
    // 日本戦闘艦全体の年代粒度（2026-12-24）: 全105艦級の機銃文面に
    // 年代明記があり、解禁1939年以前で25mm文面に年代明記なしは0件。
    const jpCombat = Object.entries(classes).filter(([, c]) => c.owner === 'JP'
      && ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'SS'].includes(c.role));
    const eraMarker = /竣工時|改装完了時|改装前の姿|戦時増備|年時点|年以降|年改装時|後に.*換装|新造時/;
    check('年代粒度: 日本戦闘艦105艦級の機銃文面に年代明記がある',
      jpCombat.length === 105
      && jpCombat.every(([, c]) => eraMarker.test(c.armament?.mg || ''))
      && jpCombat.filter(([, c]) => c.build && c.build.minYear <= 1939
        && /25mm/.test(c.armament?.mg || '') && !eraMarker.test(c.armament.mg)).length === 0,
      JSON.stringify(jpCombat.filter(([, c]) => !eraMarker.test(c.armament?.mg || '')).map(([k]) => k)));
    check('年代粒度: 朝潮型は13mm姿・夕張型ラベル・潜水艦文面が竣工時へ寄る',
      classes.asashio_dd.aa === 7
      && classes.asashio_dd.armament.mg.includes('13mm連装機銃×2基')
      && classes.asashio_dd.weaponLabels.sec_f.includes('13mm')
      && classes.yubari_cl.weaponLabels.sec_f === '前部13mm連装機銃'
      && classes.yubari_cl.armament.mg.includes('1934年改装後')
      && classes.kuma_cl.armament.mg.includes('1930年代改装後')
      && classes.nagato_bb.armament.mg.includes('開戦前増備')
      && classes.mutsuki_dd.armament.mg.includes('7.7mm単装機銃')
      && classes.junseisen1_ss.armament.mg.includes('竣工時')
      && classes.junseisen1_ss.aa === 4 && classes.ro_boat_ss.aa === 3);
    check('年代粒度: aa_defenseは戦闘艦へ拡張し積載-1なし・三重累積なし・死んだ候補なし',
      ships.getRefitAaDelta('aa_defense', 'kuma_cl') === 3
      && ships.getRefitAaDelta('aa_defense', 'asashio_dd') === 2
      && ships.getRefitAaDelta('aa_defense', 'junseisen1_ss') === 1
      && aaOf('asashio_dd', ['aa_defense']) === 9
      && ships.getShipEffectiveStats({ name: '球磨', classKey: 'kuma_cl', mods: ['aa_defense'] }).cargo === classes.kuma_cl.cargo
      && ships.getRefitEffectText('aa_defense', 'kuma_cl', []) === '対空+3'
      && Object.values(classes).every((c) => !(['aa_defense', 'aa_1943', 'aa_1944']
        .every((rk) => (c.refitOptions || []).includes(rk))))
      && Object.values(classes).every((c) => !(c.refitOptions || []).includes('aa_defense')
        || !c.build || c.build.minYear < 1938));
    check('年代粒度: 後期竣工艦の上積みは同世代最終形を超えない',
      aaOf('akizuki_dd', ['aa_1944', 'asw_upgrade']) === 27
      && classes.fuyutsuki_dd.aa === 27
      && aaOf('matsu_dd', ['aa_1944']) === 17 && classes.tachibana_dd.aa === 17
      && aaOf('oyodo_cl', ['aa_1943', 'asw_upgrade']) === 24
      && aaOf('hiyo_cv', ['aa_1944']) === 24 && classes.unryu_cv.aa === 24
      && aaOf('agano_cl', ['aa_1943', 'asw_upgrade']) === 20
      && aaOf('zuiho_cvl', ['aa_1944']) === 17 && aaOf('ryuho_cvl', ['aa_1944']) === 19 && classes.ryuho_cvl.aa === 12
      && aaOf('taiyo_cve', ['aa_1944']) === 15 && classes.unyo_cve.aa === 9
      && classes.chuyo_cve.aa === 14 && classes.shinyo_cve.aa === 14 && classes.kaiyo_cve.aa === 13
      && classes.chitose_cvl.aa === 17 && aaOf('zuiho_cvl', ['aa_1944']) === classes.chitose_cvl.aa
      && aaOf('ryuho_cvl', ['aa_1944']) > classes.chitose_cvl.aa
      && classes.kaiyo_cve.aa < aaOf('taiyo_cve', ['aa_1944'])
      && classes.shinyo_cve.aa < aaOf('unyo_cve', ['aa_1944'])
      && !['kaiyo_cve','shinyo_cve','chuyo_cve','chitose_cvl'].some((k) => (classes[k].refitOptions || []).includes('aa_1944'))
      && !(classes.shinyo_cve.refitOptions || []).includes('aa_1944')
      && aaOf('shimakaze_dd', ['aa_1944', 'asw_upgrade']) === 18);
    // 監査2027-01-01: 島根丸12（12cm単装2門＋25mm三連装9基・単装22挺級）・
    // 山汐丸10（高角砲なし・25mm連装8基）の明示値と兵装全項目、
    // 千歳型含め改装候補なしの明示（解禁年フィルタ依存にしない）
    check('護衛空母対空監査: 島根丸・山汐丸の明示値と兵装、候補なし明示',
      classes.shimane_maru_cve.aa === 12 && classes.yamashio_maru_cve.aa === 10
      && ['chitose_cvl','shimane_maru_cve','yamashio_maru_cve']
        .every((k) => (classes[k].refitOptions || []).length === 0)
      && ['shimane_maru_cve','yamashio_maru_cve'].every((k) =>
        ['main','aaGun','mg','torp','depthCharge'].every((f) => classes[k].armament?.[f]))
      && classes.yamashio_maru_cve.armament.aaGun === 'なし'
      && classes.shimane_maru_cve.armament.mg.includes('三連装機銃×9基'));
    check('年代粒度: 1935年は日本戦闘艦全艦級で電探なし',
      jpCombat.every(([k]) => !ships.radarActiveInEra(k, [], 1935)));
    // 監査2026-12-24: ソロモン日本戦闘艦61隻の実効対空合計601と、
    // 旧式駆逐艦の到達値（aa_defense+apd_transport+対潜改装=11）。
    const solomonJp = (ships.INITIAL_FLEET_DEFS || [])
      .filter((f) => f.owner === 'JP').flatMap((f) => f.ships || [])
      .filter((sh) => ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'SS']
        .includes(classes[sh.classKey]?.role));
    check('年代粒度監査: ソロモン合計601・旧式駆逐艦到達11・護衛空母差別化',
      solomonJp.length === 61
      && solomonJp.reduce((sum, sh) => sum
        + ships.getShipEffectiveStats(sh).aa, 0) === 601
      && aaOf('mutsuki_dd', ['aa_defense', 'apd_transport', 'asw_upgrade']) === 11
      && ships.getRefitAaDelta('apd_transport', 'mutsuki_dd') === 2,
      JSON.stringify({ n: solomonJp.length }));
    // カタログ・文面の残り第1段階（2027-01-01）: 艦艇諸元・文面の是正回帰。
    check('カタログ残り1: 中間増備+1944累積の小逆転が解消（軽巡20以下・駆逐艦は陽炎17が上限側）',
      aaOf('kuma_cl', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 20
      && aaOf('nagara_cl', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 20
      && aaOf('sendai_cl', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 20
      && aaOf('yubari_cl', ['aa_defense', 'aa_1944']) === 20
      && aaOf('mogami_cl', ['aa_1944']) === 20
      && aaOf('tenryu_cl', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 19
      && aaOf('agano_cl', ['aa_1943', 'asw_upgrade']) === 20
      && classes.tama_aa_cl.aa === 20
      && aaOf('asashio_dd', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 15
      && aaOf('shiratsuyu_dd', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 16
      && aaOf('hatsuharu_dd', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 16
      && aaOf('fubuki_dd', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 15
      && aaOf('akatsuki_dd', ['aa_defense', 'aa_1944', 'asw_upgrade']) === 15
      && aaOf('kagero_dd', ['aa_1944', 'asw_upgrade']) === 17
      && aaOf('yugumo_dd', ['aa_1944', 'asw_upgrade']) === 17);
    check('暁型図鑑: 次発装填装置の誤記なし・防楯と13mm機銃',
      !classes.akatsuki_dd.note.includes('次発装填') && classes.akatsuki_dd.note.includes('防楯')
      && classes.akatsuki_dd.armament.mg.includes('13mm単装機銃×2挺'));
    check('初春型図鑑: 機銃40mm・区画ラベル40mm・爆雷諸元',
      classes.hatsuharu_dd.armament.mg.includes('40mm単装機銃×2挺')
      && classes.hatsuharu_dd.weaponLabels.sec_f.includes('40mm')
      && classes.hatsuharu_dd.weaponLabels.sec_a.includes('40mm')
      && classes.hatsuharu_dd.armament.depthCharge.includes('九一式爆雷36個'));
    check('カタログ残り1: 高雄型改装前は対空9+中間増備でソロモン姿12、摩耶改装は改装前からだけ',
      classes.takao_early_ca.aa === 9
      && aaOf('takao_early_ca', ['aa_defense']) === 12
      && ships.REFIT_PRESETS.takao_modernize.deltaAa === 5
      && ships.REFIT_PRESETS.maya_aa_refit.convertMap.takao_early_ca === 'maya_aa_ca'
      && !ships.REFIT_PRESETS.maya_aa_refit.convertMap.takao_ca
      && classes.takao_early_ca.refitOptions.includes('maya_aa_refit')
      && !classes.takao_ca.refitOptions.includes('maya_aa_refit')
      && ships.getRefitEffectText('maya_aa_refit', 'takao_early_ca', ['aa_defense']).includes('対空30')
      && solomonJp.filter((sh) => sh.name === '摩耶' || sh.name === '鳥海')
        .every((sh) => (sh.mods || []).includes('aa_defense')
          && ships.getShipEffectiveStats(sh).aa === 12));
    check('カタログ残り1: 搭載機数・砲撃力・松橘・複数型まとめの是正と文面明記',
      classes.minelayer_okijima.airCap === 1 && classes.minelayer_okijima.gunPower === 16
      && classes.minelayer_okijima.note.includes('水上偵察機1機')
      && classes.ise_hybrid_bb.airCap === 22 && classes.ise_hybrid_bb.note.includes('計画値')
      && classes.av_kamikawa.airCap === 12 && classes.av_kamikawa.note.includes('代表値')
      && classes.hayasui_ao.airCap === 0 && classes.hayasui_ao.note.includes('数えない')
      && classes.super_yamato_bb.gunPower === 138 && classes.super_yamato_bb.gunPen === 54
      && classes.agano_cl.gunPower === 24 && classes.oyodo_cl.gunPower === 25
      && classes.matsu_dd.aa === 13 && classes.tachibana_dd.aa === 17
      && classes.matsu_dd.armament.main.includes('(3門)')
      && classes.tachibana_dd.armament.main.includes('(3門)')
      && classes.tachibana_dd.armament.mg.includes('単装×12挺級')
      && classes.ro_boat_ss.name.includes('海中5・6型')
      && !classes.ro_boat_ss.name.includes('呂百型')
      && classes.ro100_ss.name.includes('呂百型'));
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
      && qKgv.ok && qKgv.requirements.some((r) => r.includes('後方での対空機銃増備'))
      && !qKgv.requirements.some((r) => r.includes('25mm'))
      && qKagero.ok && qKagero.effectText === '対空+8'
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
      && aaOf('tenryu_cl', ['aa_1944', 'asw_upgrade']) === 16
      && !ships.createShipParts('essex_cv', []).some((pt) => pt.label.includes('28mm'))
      && classes.porter_dd.armament.mg.includes('28mm')
      && classes.southdakota_bb.armament.mg.includes('40mm'));
    check('対空整合監査: 第二段階先行施工時の効果文は相手段階を正しく出す',
      ships.getRefitEffectText('aa_1943', 'nc_bb', ['aa_1944']).includes('第二段階と合わせて対空+16')
      && ships.getRefitEffectText('aa_1944', 'nc_bb', ['aa_1943']).includes('第一段階と合わせて対空+16'));
    // 米英主力艦 判断1・3・5・13（2026-12-25）: 1942年中間増備の吸収、
    // aa相対順序、VT信管フラグ、英主力艦電探ゲート1941年。
    {
      const solomonUs = (ships.INITIAL_FLEET_DEFS || [])
        .filter((f) => f.owner === 'US').flatMap((f) => f.ships || []);
      const byName = Object.fromEntries(solomonUs.map((sh) => [sh.name, sh]));
      const qMid = econ.quoteShipRefit({ name: 'ノースカロライナ', classKey: 'nc_bb', mods: [] },
        'aa_1942', richBase, { eraYear: 1942, fleets: [], factions: { US: { unlockedTechs: ['us_bofors_oerlikon'] } } },
        { ownerSide: 'US' });
      const qMidLate = econ.quoteShipRefit({ name: 'ノースカロライナ', classKey: 'nc_bb', mods: ['aa_1943'] },
        'aa_1942', richBase, quoteState, { ownerSide: 'US' });
      const qMid1941 = econ.quoteShipRefit({ name: 'ノースカロライナ', classKey: 'nc_bb', mods: [] },
        'aa_1942', richBase, { eraYear: 1941, fleets: [], factions: { US: { unlockedTechs: ['us_bofors_oerlikon'] } } },
        { ownerSide: 'US' });
      check('判断1: 1942年中間増備は後段へ吸収され到達値は従来配分のまま',
        ships.REFIT_PRESETS.aa_1942.minYear === 1942
        && aaOf('nc_bb', []) === 24 && aaOf('nc_bb', ['aa_1942']) === 28
        && aaOf('nc_bb', ['aa_1942', 'aa_1943']) === 30
        && aaOf('nc_bb', ['aa_1942', 'aa_1943', 'aa_1944']) === 40
        && aaOf('uk_king_george_v_bb', ['aa_1942', 'aa_1944']) === 36
        && ships.getAaRefitDeltaTotal('nc_bb', ['aa_1942', 'aa_1943', 'aa_1944']) === 16
        && ships.getRefitEffectText('aa_1943', 'nc_bb', ['aa_1942']).includes('対空+2')
        && qMid.ok && !qMidLate.ok && !qMid1941.ok
        && !classes.essex_cv.refitOptions.includes('aa_1942')
        && !classes.cleveland_cl.refitOptions.includes('aa_1942')
        && !classes.uk_queen_elizabeth_bb.refitOptions.includes('aa_1942')
        && Object.values(classes).every((c) => c.owner !== 'JP'
          || !(c.refitOptions || []).includes('aa_1942')),
        JSON.stringify({ qMid: qMid.ok, qMidLate: qMidLate.reason, qMid1941: qMid1941.reason }));
      check('判断1: ソロモンのサラトガ・エンタープライズ等は1942年型で対空20',
        JSON.stringify(byName['サラトガ'].mods) === '["lexington_aa_refit_1942"]'
        && JSON.stringify(byName['エンタープライズ'].mods) === '["aa_1942"]'
        && solomonUs.every((sh) => !(sh.mods || []).includes('aa_1943'))
        && ships.getShipEffectiveStats(byName['サラトガ']).aa === 20
        && ships.getShipEffectiveStats(byName['エンタープライズ']).aa === 20
        && ships.getShipEffectiveStats(byName['ノースカロライナ']).aa === 28);
      // レキシントン級専用1942年改装（2026-12-28）: 工期60日・費用・
      // 対空16→20→32、前提条件で1943／1944年型の迂回を遮断する。
      const lexState = { eraYear: 1944, fleets: [],
        factions: { US: { unlockedTechs: ['us_bofors_oerlikon'] } } };
      const qLex = econ.quoteShipRefit({ name: 'サラトガ', classKey: 'lexington_cv', mods: [] },
        'lexington_aa_refit_1942', richBase,
        { ...lexState, eraYear: 1942 }, { ownerSide: 'US' });
      const qLexBypass43 = econ.quoteShipRefit({ name: 'サラトガ', classKey: 'lexington_cv', mods: [] },
        'aa_1943', richBase, lexState, { ownerSide: 'US' });
      const qLexBypass44 = econ.quoteShipRefit({ name: 'サラトガ', classKey: 'lexington_cv', mods: [] },
        'aa_1944', richBase, lexState, { ownerSide: 'US' });
      const qLexAfter = econ.quoteShipRefit(
        { name: 'サラトガ', classKey: 'lexington_cv', mods: ['lexington_aa_refit_1942'] },
        'aa_1943', richBase, lexState, { ownerSide: 'US' });
      const migLex = { eraYear: 1943, bases: [{ id: 'mig_lex_base', short: '真珠湾',
        iron: 0, cement: 0, ammo: 0 }], fleets: [{ id: 'mig_lex_f', owner: 'US', ships: [
        { name: 'サラトガ旧1942', classKey: 'lexington_cv', mods: ['aa_1942'], refits: ['aa_1942'], parts: [] },
        { name: 'レキシントン旧工事', classKey: 'lexington_cv', mods: [], refits: [], parts: [],
          refitJob: { presetKey: 'aa_1943', label: '対空兵装強化（第一段階）', daysLeft: 9,
            baseId: 'mig_lex_base', paidBy: 'US',
            paidCost: { iron: 100, cement: 80, ammo: 80 }, paidSkilled: 350 } }
      ] }] };
      api.migrateRemovedShipClasses(migLex); api.migrateRemovedShipClasses(migLex);
      check('レキシントン専用改装: 60日・費用・対空到達・前提遮断・旧セーブ移行',
        ships.REFIT_PRESETS.lexington_aa_refit_1942.days === 60
        && JSON.stringify(classes.lexington_cv.refitOptions)
          === '["lexington_aa_refit_1942","aa_1943","aa_1944"]'
        && qLex.ok && qLex.days === 60
        && qLex.cost.iron === 180 && qLex.cost.cement === 100
        && qLex.cost.ammo === 140 && qLex.cost.skilled === 650
        && aaOf('lexington_cv', []) === 16
        && aaOf('lexington_cv', ['lexington_aa_refit_1942']) === 20
        && aaOf('lexington_cv', ['lexington_aa_refit_1942', 'aa_1943']) === 22
        && aaOf('lexington_cv', ['lexington_aa_refit_1942', 'aa_1944']) === 26
        && aaOf('lexington_cv', ['lexington_aa_refit_1942', 'aa_1943', 'aa_1944']) === 32
        && ships.getAaRefitDeltaTotal('lexington_cv',
          classes.lexington_cv.refitOptions) === 16
        && !qLexBypass43.ok && qLexBypass43.reason.includes('前提改装を迂回できません')
        && !qLexBypass44.ok && qLexAfter.ok && qLexAfter.days === 18
        && ships.getShipEffectiveStats({ name: 'サラトガ', classKey: 'lexington_cv',
          mods: ['lexington_aa_refit_1942'] }).armament.main.includes('撤去')
        && JSON.stringify(migLex.fleets[0].ships[0].mods) === '["lexington_aa_refit_1942"]'
        && ships.getShipEffectiveStats(migLex.fleets[0].ships[0]).aa === 20
        && migLex.fleets[0].ships[1].refitJob === null
        && migLex.bases[0].iron === 100 && migLex.bases[0].cement === 80,
        JSON.stringify({ qLex: [qLex.ok, qLex.days, qLex.cost],
          bypass: [qLexBypass43.reason, qLexBypass44.reason],
          mig: migLex.fleets[0].ships.map((sh) => [sh.mods, sh.refitJob]) }));
      check('判断3: aa相対順序はノースカロライナ40＜サウスダコタ41＜アイオワ42',
        classes.nc_bb.aa === 24 && classes.southdakota_bb.aa === 28
        && aaOf('nc_bb', ['aa_1943', 'aa_1944']) === 40
        && aaOf('southdakota_bb', ['aa_1943', 'aa_1944']) === 41
        && classes.iowa_bb.aa === 42
        && classes.tennessee_bb.aa === 13
        && aaOf('tennessee_bb', ['aa_1943', 'aa_1944']) === 36
        && classes.pennsylvania_bb.aa === 13
        && classes.pennsylvania_bb.aa === classes.nagato_1935_bb.aa
        && aaOf('pennsylvania_bb', ['aa_1943', 'aa_1944']) === 32
        && aaOf('newmexico_bb', ['aa_1943', 'aa_1944']) === 30
        && aaOf('ranger_cv', ['aa_1942', 'aa_1944']) === 22
        && aaOf('sangamon_cve', ['aa_1943', 'aa_1944']) === 19
        && classes.commencement_bay_cve.aa === 20);
      const vtNode = tree.TECH_TREE_DEFS.US.find((n) => n.key === 'us_vt_fuze');
      const vtFact = { unlockedTechs: ['us_sci_base_eng', 'us_seabees_heavy', 'us_bofors_oerlikon', 'us_vt_fuze'] };
      tree.recalculateFactionModifiers(vtFact, 'US');
      const aaVt = (key, mods) => ships.getShipEffectiveStats(
        { name: '検証艦', classKey: key, mods }, vtFact).aa;
      check('判断5: VT信管は12.7cm/38・54口径両用砲艦にだけ効く',
        vtNode.effect.shipAaMulVt === 1.26 && vtNode.effect.shipAaMul === undefined
        && vtFact.techBonuses.shipAaMul === 1.16
        && vtFact.techBonuses.shipAaMulVt === 1.26
        && classes.nc_bb.vtCapable === true && classes.pennsylvania_bb.vtCapable === true
        && classes.newmexico_bb.vtCapable === false
        && classes.ranger_cv.vtCapable === false && classes.omaha_cl.vtCapable === false
        && aaVt('nc_bb', ['aa_1943', 'aa_1944']) === 50
        && aaVt('pennsylvania_bb', ['aa_1943', 'aa_1944']) === 40
        && aaVt('newmexico_bb', ['aa_1943', 'aa_1944']) === 35
        && aaVt('ranger_cv', ['aa_1942', 'aa_1944']) === 26,
        JSON.stringify({ tb: vtFact.techBonuses, nc: aaVt('nc_bb', ['aa_1943', 'aa_1944']) }));
      // 再監査2027-01-01: VT信管（1943年導入）は設計開始年未到達の
      // 解禁が残っていても、その年が来るまで効果を効かせない。
      const vtEarlyFact = { unlockedTechs: ['us_sci_base_eng', 'us_bofors_oerlikon', 'us_vt_fuze'] };
      tree.recalculateFactionModifiers(vtEarlyFact, 'US', 1942);
      const vtEarlyMul = vtEarlyFact.techBonuses.shipAaMulVt;
      tree.recalculateFactionModifiers(vtEarlyFact, 'US', 1943);
      check('直掩再監査: VT信管は1943年まで効かない',
        vtEarlyMul === 1 && vtEarlyFact.techBonuses.shipAaMulVt === 1.26,
        JSON.stringify({ early: vtEarlyMul, later: vtEarlyFact.techBonuses.shipAaMulVt }));
      check('判断13: 英主力艦の電探ゲートは1941年（空母・米主力艦は1940年）',
        ships.radarFromYear('uk_king_george_v_bb', []) === 1941
        && ships.radarFromYear('uk_queen_elizabeth_bb', []) === 1941
        && ships.radarFromYear('uk_renown_bc', []) === 1941
        && ships.radarFromYear('uk_illustrious_cv', []) === 1940
        && ships.radarFromYear('nc_bb', []) === 1940
        && !ships.radarActiveInEra('uk_king_george_v_bb', [], 1940)
        && ships.radarActiveInEra('uk_king_george_v_bb', [], 1941));
      // 旧セーブ: 1943年型施工済み艦は移行後も壊れず到達値のまま。
      const migOld = { eraYear: 1944, bases: [], fleets: [{ id: 'mig_old_f', owner: 'US', ships: [
        { name: 'サラトガ旧', classKey: 'lexington_cv', mods: ['aa_1943'], refits: ['aa_1943'], parts: [] },
        { name: 'ノースカロライナ旧', classKey: 'nc_bb', mods: ['aa_1943', 'aa_1944'], refits: ['aa_1943', 'aa_1944'], parts: [] }
      ] }] };
      api.migrateRemovedShipClasses(migOld); api.migrateRemovedShipClasses(migOld);
      check('判断1: 旧セーブの1943年型施工済み艦は移行で壊れない',
        ships.getShipEffectiveStats(migOld.fleets[0].ships[0]).aa === 22
        && ships.getShipEffectiveStats(migOld.fleets[0].ships[1]).aa === 40
        && migOld.fleets[0].ships[0].mods.includes('aa_1943')
        && migOld.fleets[0].ships[0].mods.includes('lexington_aa_refit_1942'),
        JSON.stringify(migOld.fleets[0].ships.map((sh) => sh.mods)));
      // 監査2027-01-01: バサースト級RIN型の対潜改装は移行で剥がれず、
      // レキシントン専用改装は他艦級（海鷹）からは剥がれる
      const migAudit = { eraYear: 1944, bases: [], fleets: [{ id: 'mig_audit_f', owner: 'JP', ships: [
        { name: 'バサースト検証', classKey: 'rin_bathurst_corvette', mods: ['asw_upgrade'], parts: [] },
        { name: '海鷹検証', classKey: 'kaiyo_cve', mods: ['lexington_aa_refit_1942'], parts: [] }
      ] }] };
      api.migrateRemovedShipClasses(migAudit); api.migrateRemovedShipClasses(migAudit);
      check('護衛空母対空監査: 移行でバサースト対潜改装保持・専用改装は他艦級から剥離',
        migAudit.fleets[0].ships[0].mods.includes('asw_upgrade')
        && !migAudit.fleets[0].ships[1].mods.includes('lexington_aa_refit_1942')
        && ships.getShipEffectiveStats(migAudit.fleets[0].ships[1]).aa === 13,
        JSON.stringify(migAudit.fleets[0].ships.map((sh) => sh.mods)));
      // 判断2・4・9（2026-12-25）: 艦級分割・ワイオミング建造不可・
      // 沈没艦の仮想改装。Force Zは1941年解禁のレパルス型と
      // キング・ジョージ5世級（プリンス・オブ・ウェールズ）で再現できる。
      const winOf = (k) => world.getProductionWindow('ship', k, 'UK');
      check('判断2: リナウン級・QE級分割と派遣年・対空・電探・生涯上限',
        classes.uk_repulse_bc.build.minYear === 1941 && winOf('uk_repulse_bc').maxYear === 1941
        && classes.uk_renown_bc.build.minYear === 1944 && winOf('uk_renown_bc').maxYear === 1945
        && classes.uk_warspite_bb.build.minYear === 1942 && winOf('uk_warspite_bb').maxYear === 1943
        && classes.uk_queen_elizabeth_bb.build.minYear === 1944
        && winOf('uk_queen_elizabeth_bb').maxYear === 1945
        && classes.uk_king_george_v_bb.build.minYear === 1941
        && aaOf('uk_repulse_bc', []) === 13 && aaOf('uk_repulse_bc', ['aa_1942']) === 17
        && aaOf('uk_repulse_bc', ['aa_1942', 'aa_1944']) === 23
        && classes.uk_repulse_bc.refitOptions.includes('aa_1942')
        && !classes.uk_warspite_bb.refitOptions.includes('aa_1942')
        && !classes.uk_queen_elizabeth_bb.refitOptions.includes('aa_1942')
        && !classes.uk_renown_bc.refitOptions.includes('aa_1942')
        && aaOf('uk_warspite_bb', ['aa_1944']) === 27
        && classes.uk_queen_elizabeth_bb.aa === 31 && classes.uk_renown_bc.aa === 30
        && classes.uk_repulse_bc.maxKt === 29 && classes.uk_renown_bc.maxKt === 31
        && classes.uk_repulse_bc.surfaceRadarNm === 8 && classes.uk_repulse_bc.airRadarNm === 0
        && ships.radarFromYear('uk_repulse_bc', []) === 1941
        && ships.radarFromYear('uk_warspite_bb', []) === 1941
        && world.LIMITED_UNIT_CAPS.ship.uk_repulse_bc.total === 1
        && world.LIMITED_UNIT_CAPS.ship.uk_renown_bc.total === 1
        && world.LIMITED_UNIT_CAPS.ship.uk_warspite_bb.total === 1
        && world.LIMITED_UNIT_CAPS.ship.uk_queen_elizabeth_bb.total === 2
        && Object.values(classes).filter((c) => (c.refitOptions || []).includes('aa_1942')).length === 63,
        JSON.stringify([classes.uk_repulse_bc.refitOptions, classes.uk_warspite_bb.refitOptions]));
      const migSplit = { eraYear: 1944, bases: [], fleets: [{ id: 'mig_split_f', owner: 'UK', ships: [
        { name: 'レパルス', classKey: 'uk_renown_bc', mods: ['aa_1942'], refits: ['aa_1942'], parts: [] },
        { name: 'リナウン級巡洋戦艦1号', classKey: 'uk_renown_bc', mods: ['aa_1944'], refits: ['aa_1944'], parts: [] },
        { name: 'ウォースパイト', classKey: 'uk_queen_elizabeth_bb', mods: ['aa_1944'], refits: ['aa_1944'], parts: [] },
        { name: 'クイーン・エリザベス', classKey: 'uk_queen_elizabeth_bb', mods: ['aa_1944'], refits: ['aa_1944'], parts: [] }
      ] }], buildQueue: [{ classKey: 'uk_renown_bc', shipName: 'レパルス' }],
        sunkShipRecords: [{ owner: 'UK', ship: { name: 'ウォースパイト', classKey: 'uk_queen_elizabeth_bb' } }] };
      api.migrateRemovedShipClasses(migSplit); api.migrateRemovedShipClasses(migSplit);
      const msSplit = migSplit.fleets[0].ships;
      check('判断2: 旧セーブは艦名で艦級移行し汎用名は旧キーのまま・吸収で二重計上なし',
        msSplit[0].classKey === 'uk_repulse_bc'
        && ships.getShipEffectiveStats(msSplit[0]).aa === 17
        && msSplit[1].classKey === 'uk_renown_bc' && msSplit[1].mods.length === 0
        && ships.getShipEffectiveStats(msSplit[1]).aa === 30
        && msSplit[2].classKey === 'uk_warspite_bb'
        && ships.getShipEffectiveStats(msSplit[2]).aa === 27
        && msSplit[3].classKey === 'uk_queen_elizabeth_bb' && msSplit[3].mods.length === 0
        && ships.getShipEffectiveStats(msSplit[3]).aa === 31
        && migSplit.buildQueue[0].classKey === 'uk_repulse_bc'
        && migSplit.sunkShipRecords[0].ship.classKey === 'uk_warspite_bb',
        JSON.stringify(msSplit.map((sh) => [sh.name, sh.classKey, sh.mods])));
      const stWy = world.createStrategicScenarioState('long_1935_01_01', 'US');
      const wyWin = world.getProductionWindow('ship', 'wyoming_bb', 'US');
      check('判断4・9: ワイオミング建造不可・訓練艦として残り、ワスプ/イーグル仮想改装可・ハーミーズ不可',
        wyWin.noNewBuild === true && wyWin.maxYear < wyWin.minYear
        && !world.getAvailableBuildCatalog(stWy, 'US').some((c) => c.classKey === 'wyoming_bb')
        && !stWy.fleets.some((f) => (f.ships || []).some((sh) => sh.classKey === 'wyoming_bb'))
        && classes.wyoming_bb.note.includes('訓練艦')
        && classes.wasp_cv.refitOptions.includes('aa_1944')
        && aaOf('wasp_cv', ['aa_1942', 'aa_1944']) === 26
        && classes.uk_eagle_cv.refitOptions.includes('aa_1944')
        && aaOf('uk_eagle_cv', ['aa_1942', 'aa_1944']) === 24
        && classes.uk_hermes_cv.refitOptions.length === 0,
        JSON.stringify({ wyWin, wasp: classes.wasp_cv.refitOptions, eagle: classes.uk_eagle_cv.refitOptions }));
      // 判断6・7・8・10・11・12（2026-12-25）: 搭載機数は甲板駐機込み
      // 実運用数。建造解禁年＋工期の約1年前倒し、英国艦の太平洋派遣範囲、
      // 装甲係数の全体防御としての意味付け、ネルソン級魚雷は文面のみ、
      // レキシントン級巡洋戦艦形態は置かない、を記録して閉じる。
      const airApi7 = globalThis.SolomonAircraft;
      const initAirOf = (k) => Object.values(
        airApi7.initShipAirUnits({ classKey: k }, classes[k].owner).airUnits)
        .reduce((a, c) => a + c, 0);
      const carrierKeys = Object.keys(classes)
        .filter((k) => ['CV', 'CVL', 'CVE'].includes(classes[k].role));
      check('判断7: 搭載機数は実運用数（ヨークタウン80・ミッドウェイ100・ボーグ24・イラストリアス54・インドミタブル56・インプラカブル72・コロッサス37）',
        classes.yorktown_cv.airCap === 80 && classes.midway_cv.airCap === 100
        && classes.bogue_cve.airCap === 24 && classes.sangamon_cve.airCap === 28
        && classes.uk_attacker_cve.airCap === 24 && classes.uk_ruler_cve.airCap === 24
        && classes.uk_illustrious_cv.airCap === 54
        && classes.uk_indomitable_cv.airCap === 56
        && classes.uk_implacable_cv.airCap === 72
        && classes.uk_colossus_cv.airCap === 37
        && classes.essex_cv.airCap === 90 && classes.casablanca_cve.airCap === 28
        && initAirOf('midway_cv') === 100
        && carrierKeys.every((k) => initAirOf(k) <= classes[k].airCap),
        JSON.stringify(carrierKeys.filter((k) => initAirOf(k) > classes[k].airCap)));
      const migCap = { eraYear: 1945, bases: [], fleets: [{ id: 'mig_cap_f', owner: 'US', ships: [
        { name: 'ミッドウェイ旧', classKey: 'midway_cv', mods: [], refits: [], parts: [],
          airUnits: { f6f_hellcat: 126 } }
      ] }] };
      api.migrateRemovedShipClasses(migCap); api.migrateRemovedShipClasses(migCap);
      const wikiCatalog = ((globalThis.SolomonWiki || globalThis.window?.SolomonWiki)?.ENTRIES || [])
        .find((e) => e.id === 'catalog')?.body?.join('') || '';
      const armorSum = (k) => ships.createShipParts(k)
        .reduce((a, pt) => a + pt.armor, 0);
      check('判断6・8・10・11・12: 工期抽象・英派遣範囲・装甲全体防御・ネルソン魚雷文面のみ・レキシントン巡戦形態なし',
        classes.nc_bb.build.minYear === 1939 && classes.iowa_bb.build.minYear === 1940
        && wikiCatalog.includes('実運用数') && wikiCatalog.includes('史実就役より早く完成')
        && wikiCatalog.includes('太平洋・東洋派遣範囲')
        && wikiCatalog.includes('舷側・甲板全体の防御')
        && !Object.keys(classes).some((k) => /^uk_(ark_royal|courageous|furious|argus|hood|vanguard)/.test(k))
        && armorSum('lexington_cv') >= armorSum('uk_illustrious_cv')
        && classes.uk_nelson_bb.torpPower === 0
        && classes.uk_nelson_bb.armament.torp.includes('魚雷攻撃力には数えない')
        && classes.lexington_cv.role === 'CV'
        && !Object.keys(classes).some((k) => k.startsWith('lexington_') && k !== 'lexington_cv')
        && migCap.fleets[0].ships[0].airUnits.f6f_hellcat === 126,
        JSON.stringify({ armorLex: armorSum('lexington_cv'),
          armorIll: armorSum('uk_illustrious_cv') }));
      // 監査2026-12-25（判断13件のバグチェック）: VT漏れ・換装前VT・
      // 大改装工期連動・吸収時効果文・魚雷区画・初期搭載上限・派遣工期。
      const qTenn = econ.quoteShipRefit({ name: 'テネシー', classKey: 'tennessee_bb', mods: ['aa_1943'] },
        'aa_1944', richBase, { eraYear: 1944, fleets: [], factions: { US: { unlockedTechs: ['us_bofors_oerlikon'] } } },
        { ownerSide: 'US' });
      const migGeneric = { eraYear: 1942, bases: [], fleets: [{ id: 'mig_gen_f', owner: 'UK', ships: [
        { name: 'リナウン級巡洋戦艦1号', classKey: 'uk_renown_bc', mods: [], refits: [], parts: [] },
        { name: 'クイーン・エリザベス級戦艦1号', classKey: 'uk_queen_elizabeth_bb', mods: [], refits: [], parts: [] }
      ] }], intelCatalog: { JP: { ships: { uk_renown_bc: { lv: 2, notes: ['観測'] } } } } };
      api.migrateRemovedShipClasses(migGeneric); api.migrateRemovedShipClasses(migGeneric);
      check('監査: VTはデモイン級対応・換装前は効かず、大改装は工期連動、魚雷区画と初期搭載上限が成立',
        classes.desmoines_ca.vtCapable === true
        && ships.vtCapableKeys.length === 44
        && aaVt('pennsylvania_bb', []) === 15
        && aaVt('lexington_cv', []) === 19
        && aaVt('lexington_cv', ['lexington_aa_refit_1942']) === 25
        && aaVt('lexington_cv', ['aa_1942']) === 25
        && ships.getRefitEffectText('aa_1942', 'nc_bb', ['aa_1944']).includes('対空+0')
        && qTenn.ok && qTenn.days >= 28
        && Object.entries(classes).every(([k, c]) => !(c.torpPower > 0)
          || ships.createShipParts(k).some((pt) => pt.type === 'torpedo'))
        && Object.keys(classes).every((k) => initAirOf(k) <= classes[k].airCap)
        && byName['ワスプ'].mods.includes('aa_1942')
        && Object.values(byName['サラトガ'].airUnits).reduce((a, c) => a + c, 0) === 72
        && classes.uk_nelson_bb.aa === 28
        && migGeneric.fleets[0].ships[0].classKey === 'uk_repulse_bc'
        && migGeneric.fleets[0].ships[0].name === 'レパルス'
        && migGeneric.fleets[0].ships[1].classKey === 'uk_warspite_bb'
        && migGeneric.intelCatalog.JP.ships.uk_repulse_bc.lv === 2,
        JSON.stringify({ penn: aaVt('pennsylvania_bb', []), lex: aaVt('lexington_cv', []),
          lex42: aaVt('lexington_cv', ['aa_1942']), tennDays: qTenn.days,
          mig: migGeneric.fleets[0].ships.map((sh) => [sh.name, sh.classKey]) }));
    }
  }
  // 対潜改装の序列是正（2026-12-23 推し案B）: 艦種別逓減・基礎是正・
  // 爆雷なし巡洋艦の対象外・香取型専用改装
  {
    // 対潜実効値は年代係数で変わるため、到達値の序列確認は1945年へ同期する
    // （2026-12-25 対潜値の年代粒度）。
    ships.setEraYear(1945);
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
    // 対潜値の年代粒度（2026-12-25）: 基礎値は到達値、実効値は年代係数で
    // 段階化。1935年は英＞米＞日、1944年に到達、改装デルタは係数の後に加算。
    check('対潜年代粒度: 1935年は英7・米6・日5、1941年は日9・米11、1944年到達',
      ships.aswValueInYear('uk_vw_dd', 1935, []) === 7
      && ships.aswValueInYear('bagley_dd', 1935, []) === 6
      && ships.aswValueInYear('fubuki_dd', 1935, []) === 5
      && ships.aswValueInYear('kuma_cl', 1935, []) === 3
      && ships.aswValueInYear('fubuki_dd', 1941, []) === 9
      && ships.aswValueInYear('bagley_dd', 1941, []) === 11
      && ships.aswValueInYear('fubuki_dd', 1944, []) === 10
      && ships.aswValueInYear('fletcher_dd', 1941, []) === 13
      && ships.aswValueInYear('cannon_de', 1942, []) === 19
      && ships.aswValueInYear('cannon_de', 1943, []) === 20
      && ships.aswValueInYear('uk_flower_corvette', 1941, []) === 13);
    check('対潜年代粒度: 全艦級で単調非減少・到達値以内、1944年以降解禁艦は係数1',
      Object.entries(classes).every(([k, c]) => {
        let prev = -1;
        for (let y = 1935; y <= 1949; y++) {
          const v = ships.aswValueInYear(k, y, []);
          if (v < prev || (c.asw > 0 && (v < 1 || v > c.asw))) return false;
          prev = v;
        }
        return (c.build?.minYear || 0) < 1944 || ships.aswValueInYear(k, 1935, []) === (c.asw || 0);
      })
      && ships.aswValueInYear('uk_loch_ff', 1945, []) === 20
      && ships.aswValueInYear('john_butler_de', 1944, []) === 24
      && ships.aswValueInYear('hiburi_de', 1944, []) === 18);
    check('対潜年代粒度: 改装デルタは係数の後に加算し二重計上しない',
      ships.aswValueInYear('fubuki_dd', 1942, ['asw_upgrade']) === 15
      && ships.aswValueInYear('fubuki_dd', 1944, ['asw_upgrade']) === 16
      && ships.aswValueInYear('subchaser_no13', 1944, ['asw_upgrade']) === 20
      && ships.aswValueInYear('kuma_cl', 1942, ['asw_upgrade']) === 9);
    check('対潜年代粒度: 実効値がsetEraYearに同期し1945年既定へ戻せる',
      (() => {
        ships.setEraYear(1935);
        const v1935 = aswOf('fubuki_dd');
        ships.setEraYear(1944);
        const v1944 = aswOf('fubuki_dd');
        ships.setEraYear(1945);
        return v1935 === 5 && v1944 === 10 && aswOf('subchaser_no13', ['asw_upgrade']) === 20;
      })());
    // 監査2026-12-25: catalogYear1944の変換艦級も係数1、兵装文面の史実是正。
    check('対潜年代粒度監査: 香取型対潜掃討艦は1944年姿で係数1、占守18個・PC級マウストラップ・K砲1941〜42年',
      ships.aswValueInYear('katori_asw_cl', 1944, []) === 14
      && ships.aswEraFactor('katori_asw_cl', 1935, []) === 1
      && classes.shimushu_de.armament.depthCharge.includes('爆雷18個')
      && classes.kagero_dd.armament.depthCharge.includes('投射機×1')
      && classes.subchaser_pc.armament.depthCharge.includes('マウストラップ')
      && !classes.subchaser_pc.armament.depthCharge.includes('ヘッジホッグ')
      && classes.bagley_dd.armament.depthCharge.includes('1941〜42年増備'));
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
      ships.setEraYear(1944); // 人工的に1944年着工とした検証のため年代を戻す（対潜年代粒度）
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
      && enc.detailHtml(entry1944).includes('史実では練習空母だったが、本作では実戦にも投入できる')
      && classes.hosho_cv.armament.mg.includes('1936年以降13mm連装機銃×6基')
      && classes.hosho_1944_cv.armament.aaGun.includes('1940年に撤去'),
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
      && classes.ise_hybrid_bb.note.includes('搭載機不足で航空戦艦としては実戦投入されず')
      && !qIse42.ok && qIse43.ok && qIse43.days === 256 && qIse43.occupiesShipyard
      && qIse43.effectText.includes('搭載機22機')
      && qIse43.requirements.some((r) => r.includes('生涯2隻まで'))
      && (classes.kuma_cl.refitOptions || []).includes('kitakami_torpedo_refit')
      && ships.REFIT_PRESETS.kitakami_torpedo_refit.minYear === 1941
      && ships.REFIT_PRESETS.kitakami_torpedo_refit.days === 90
      && JSON.stringify(ships.REFIT_PRESETS.kitakami_torpedo_refit.convertMap) === '{"kuma_cl":"kitakami_torpedo_cl"}'
      && classes.kitakami_torpedo_cl.torpPower === 92 && classes.kitakami_torpedo_cl.aa === 12
      && classes.kitakami_torpedo_cl.airCap === 0 && classes.kitakami_torpedo_cl.refitOptions.length === 0
      && classes.kitakami_torpedo_cl.note.includes('夜戦の一斉雷撃を狙った')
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
      && enc.detailHtml(hybridEntry).includes('搭載機不足で航空戦艦としては実戦投入されず')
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
      && ships.REFIT_PRESETS.furutaka_modernize.minYear === 1936 && ships.REFIT_PRESETS.aoba_modernize.minYear === 1938 && ships.REFIT_PRESETS.aoba_modernize.days === 300 && !ships.REFIT_PRESETS.ca_early_modernize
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
      econ.startShipRefit(aob1, 'aoba_modernize', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(fur1, 'furutaka_modernize', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(kuma1, 'tama_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' }),
      econ.startShipRefit(kuma2, 'tama_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' })
    ];
    const qKuma3 = econ.quoteShipRefit(kuma3, 'tama_aa_refit', kure, st, { ownerSide: 'JP' });
    [nag1, nag2, kon1, aob1, fur1, kuma1, kuma2].forEach((sh) => { if (sh.refitJob) sh.refitJob.daysLeft = 1; });
    api.processStrategicTurn(st);
    ships.setEraYear(1944); // 人工的に1944年着工とした検証のため年代を戻す（対潜年代粒度）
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
    // 改装第3段階: 艦種係数・上限・開発ノード削除・AI自発改装・分離移行
    {
      const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      st3.eraYear = 1944;
      const kure3 = st3.bases.find((b) => b.id === 'kure');
      Object.assign(kure3, { iron: 10000, cement: 10000, ammo: 10000 });
      st3.factions.JP.unlockedTechs = [...(st3.factions.JP.unlockedTechs || []),
        'jp_25mm_aa_net', 'jp_nav_type3_dc'];
      const q = (classKey, rk) => econ.quoteShipRefit(
        { name: '検証艦', classKey, sunk: false, mods: [] }, rk, kure3, st3, { ownerSide: 'JP' });
      const qBb = q('ise_bb', 'aa_1944'), qCl = q('kuma_cl', 'aa_1944');
      const qDd = q('kagero_dd', 'aa_1944'), qPb = q('subchaser_no13', 'asw_upgrade');
      const qConv = q('nagato_bb', 'nagato_aa_refit_1944');
      check('改装第3段階: 汎用改装の費用・工期が艦種係数で逓減し変換型は不変',
        qBb.ok && qBb.cost.iron === 100 && qBb.cost.skilled === 350 && qBb.days === 18 && qBb.roleFactor === 1
        && qCl.ok && qCl.cost.iron === 60 && qCl.cost.cement === 48 && qCl.cost.skilled === 210 && qCl.days === 11
        && qDd.ok && qDd.cost.iron === 47 && qDd.cost.skilled === 163 && qDd.days === 8 /* 陽炎型は艦級別delta8のため費用・工期も比例 */
        && qPb.ok && qPb.cost.iron === 30 && qPb.cost.skilled === 105 && qPb.days === 5
        && qConv.ok && qConv.cost.iron === 120 && qConv.days === 60 && qConv.roleFactor === 1,
        JSON.stringify({ qBb: [qBb.cost, qBb.days], qCl: [qCl.cost, qCl.days],
          qDd: [qDd.cost, qDd.days], qPb: [qPb.cost, qPb.days], qConv: [qConv.cost, qConv.days] }));
      const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      check('改装第3段階: 最上型4隻・長門型2隻・金剛型4隻の合算上限（初期配備で満枠）',
        world.limitedCapOf('ship', 'mogami_ca').total === 4
        && world.limitedCapOf('ship', 'nagato_bb').total === 2
        && world.limitedCapOf('ship', 'kongo_bb').total === 4
        && world.limitedCapRoom(stCap, 'JP', 'ship', 'mogami_cl') === 0
        && world.limitedCapRoom(stCap, 'JP', 'ship', 'nagato_1935_bb') === 0
        && world.limitedCapRoom(stCap, 'JP', 'ship', 'kongo_1944_bb') === 1 /* 比叡分が空き1 */
        && world.limitedCapRoom(stCap, 'JP', 'ship', 'mogami_aviation_ca') === 1,
        JSON.stringify([world.limitedCapRoom(stCap, 'JP', 'ship', 'mogami_cl'),
          world.limitedCapRoom(stCap, 'JP', 'ship', 'nagato_bb'),
          world.limitedCapRoom(stCap, 'JP', 'ship', 'kongo_bb')]));
      const removedNodes = ['jp_wpn_chitose_cvl', 'jp_wpn_ise_hybrid_bb', 'jp_wpn_mogami_aviation_ca',
        'jp_wpn_maya_aa_ca', 'jp_wpn_kitakami_torpedo_cl', 'jp_wpn_tama_aa_cl', 'jp_wpn_isuzu_aa_cl'];
      const refitOnlyDev = ['chitose_cvl', 'ise_hybrid_bb', 'mogami_aviation_ca', 'maya_aa_ca',
        'kitakami_torpedo_cl', 'tama_aa_cl', 'isuzu_aa_cl'];
      check('改装第3段階: 改装専用艦級の派生開発ノード7件を削除',
        removedNodes.every((k) => !tree.TECH_TREE_DEFS.JP.some((n) => n.key === k))
        && refitOnlyDev.every((k) => !classes[k].build?.dev && !classes[k].build?.reqTech),
        removedNodes.filter((k) => tree.TECH_TREE_DEFS.JP.some((n) => n.key === k)).join(','));
      // AI自発改装: 米AIは1942年に中間増備のみ、1943年以降は汎用改装。
      // 同時2隻まで・敵陣営はログなし・出撃予定除外
      const ai = globalThis.SolomonStrategicAI;
      const stAi3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      const usPort = stAi3.bases.find((b) => b.owner === 'US' && (b.portLv || 0) >= 4);
      Object.assign(usPort, { iron: 10000, cement: 10000, ammo: 10000 });
      stAi3.factions.US.unlockedTechs = [...(stAi3.factions.US.unlockedTechs || []), 'us_bofors_oerlikon'];
      const mkUs = (name) => ({ name, classKey: 'nc_bb', sunk: false, mods: [], airUnits: {} });
      const usShips = [mkUs('検証戦艦1'), mkUs('検証戦艦2'), mkUs('検証戦艦3')];
      stAi3.fleets = [{ id: 'ai_refit_f', name: '検証艦隊', short: '検証', owner: 'US', type: 'BB',
        dockedBaseId: usPort.id, lat: usPort.lat, lon: usPort.lon, ships: usShips }];
      stAi3.eraYear = 1942;
      const gate1942 = ai.runAiShipRefits(stAi3, 'US', []);
      stAi3.eraYear = 1944;
      const aiLogs = [];
      const started1 = ai.runAiShipRefits(stAi3, 'US', aiLogs);
      const started2 = ai.runAiShipRefits(stAi3, 'US', aiLogs);
      const started3 = ai.runAiShipRefits(stAi3, 'US', aiLogs);
      check('改装第3段階: 米AIは1942年に中間増備を施工し、同時2隻まで・敵着工は無言',
        gate1942 === 1 && started1 === 1 && started2 === 0 && started3 === 0
        && usShips.filter((sh) => sh.refitJob?.presetKey === 'aa_1942').length === 1
        && usShips.filter((sh) => sh.refitJob?.presetKey === 'aa_1944').length === 1
        && aiLogs.length === 0,
        JSON.stringify({ gate1942, started1, started2, started3, aiLogs }));
      // レキシントン級専用改装も1942年の米AI候補に入る（2026-12-28）
      const stAiLex = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      const usPortLex = stAiLex.bases.find((b) => b.owner === 'US' && (b.portLv || 0) >= 4);
      Object.assign(usPortLex, { iron: 10000, cement: 10000, ammo: 10000 });
      stAiLex.factions.US.unlockedTechs = [...(stAiLex.factions.US.unlockedTechs || []),
        'us_bofors_oerlikon'];
      const lexShip = { name: 'サラトガ検証', classKey: 'lexington_cv', sunk: false,
        mods: [], airUnits: {} };
      stAiLex.fleets = [{ id: 'ai_lex_f', name: '検証艦隊', short: '検証', owner: 'US',
        type: 'CV', dockedBaseId: usPortLex.id, lat: usPortLex.lat, lon: usPortLex.lon,
        ships: [lexShip] }];
      stAiLex.eraYear = 1942;
      check('レキシントン専用改装: 米AIは1942年に専用改装を自発施工する',
        ai.runAiShipRefits(stAiLex, 'US', []) === 1
        && lexShip.refitJob?.presetKey === 'lexington_aa_refit_1942'
        && lexShip.refitJob?.daysLeft === 60,
        JSON.stringify(lexShip.refitJob));
      const migSplit = { eraYear: 1939, bases: [], fleets: [{ id: 'mig_split_f', owner: 'JP', ships: [
        { name: '青葉', classKey: 'aoba_early_ca', mods: [], refits: [], parts: [],
          refitJob: { presetKey: 'ca_early_modernize', daysLeft: 100 } },
        { name: '古鷹', classKey: 'furutaka_early_ca', mods: [], refits: [], parts: [],
          refitJob: { presetKey: 'ca_early_modernize', daysLeft: 100 } }
      ] }] };
      api.migrateRemovedShipClasses(migSplit); api.migrateRemovedShipClasses(migSplit);
      check('改装第3段階: 旧セーブ共通プリセット工事中を型別へ読み替え（冪等）',
        migSplit.fleets[0].ships[0].refitJob?.presetKey === 'aoba_modernize'
        && migSplit.fleets[0].ships[1].refitJob?.presetKey === 'furutaka_modernize',
        JSON.stringify(migSplit.fleets[0].ships.map((sh) => sh.refitJob?.presetKey)));
      // 第3段階監査（2026-12-24）: 古鷹型改装後は青葉型と同水準の対空兵装
      // （12cm高角砲4門・25mm連装4基）で対空12・最高速力33kt。
      // 読み替え先の無い旧工事は返還取消。AI同時工事は退避艦隊分も数える。
      const migOrphan = { eraYear: 1940, bases: [{ id: 'kure', iron: 0, cement: 0, ammo: 0 }],
        fleets: [{ id: 'mig_orphan_f', owner: 'JP', ships: [
          { name: '青葉', classKey: 'aoba_ca', mods: ['ca_early_modernize'], refits: [], parts: [],
            refitJob: { presetKey: 'ca_early_modernize', daysLeft: 10, baseId: 'kure',
              paidCost: { iron: 300, cement: 180, ammo: 120 } } }
        ] }] };
      api.migrateRemovedShipClasses(migOrphan); api.migrateRemovedShipClasses(migOrphan);
      const stAiW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      stAiW.eraYear = 1944;
      const usPortW = stAiW.bases.find((b) => b.owner === 'US' && (b.portLv || 0) >= 4);
      Object.assign(usPortW, { iron: 10000, cement: 10000, ammo: 10000 });
      stAiW.factions.US.unlockedTechs = [...(stAiW.factions.US.unlockedTechs || []), 'us_bofors_oerlikon'];
      stAiW.fleets = [{ id: 'ai_refit_w', name: '検証艦隊', short: '検証', owner: 'US', type: 'BB',
        dockedBaseId: usPortW.id, lat: usPortW.lat, lon: usPortW.lon,
        ships: [{ name: '検証戦艦', classKey: 'nc_bb', sunk: false, mods: [], airUnits: {} }] }];
      stAiW.withdrawnFleets = [{ id: 'ai_refit_wd', owner: 'US', ships: [
        { name: '退避艦1', classKey: 'nc_bb', sunk: false, refitJob: { presetKey: 'aa_1943', daysLeft: 5 } },
        { name: '退避艦2', classKey: 'nc_bb', sunk: false, refitJob: { presetKey: 'aa_1943', daysLeft: 5 } }
      ] }];
      check('改装第3段階監査: 古鷹型対空・速力是正、旧工事取消、AI同時数に退避分を含む',
        classes.furutaka_ca.aa === 12 && classes.furutaka_ca.maxKt === 33
        && classes.furutaka_ca.armament.mg.includes('25mm連装機銃×4基')
        && ships.REFIT_PRESETS.furutaka_modernize.deltaAa === 6
        && ships.REFIT_PRESETS.aoba_modernize.deltaAa === 5
        && !migOrphan.fleets[0].ships[0].refitJob
        && migOrphan.bases[0].iron === 300 && migOrphan.bases[0].cement === 180
        && ai.runAiShipRefits(stAiW, 'US', []) === 0,
        JSON.stringify({ furutaka: [classes.furutaka_ca.aa, classes.furutaka_ca.maxKt],
          orphan: migOrphan.fleets[0].ships[0].refitJob, base: migOrphan.bases[0] }));
    }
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
      && ships.SHIP_CLASSES.zuiho_cvl.airCap === 32 && ships.SHIP_CLASSES.oyodo_cl.gunPower === 25
      && ships.SHIP_CLASSES.sargo_ss.torpPower < ships.SHIP_CLASSES.gato_ss.torpPower
      && air.b26_b.speedKt === 205 && air.zero_52.defense === 16 && !air.zero_armor && !air.zero_engine && !air.f4u_rocket && !air.b29_incendiary);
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
    check('日米兵器精査で艦艇120・航空機150・陸上130件を追加し英蘭仏・豪州英印タイ追加後の総数が437/414/391（後継拡充6件追加後。真珠湾不足カタログ4件・タイ専用ホークII追加後。インド・海峡植民地沿岸徴用船追加・長鯨統合・大和型3時期化・扶桑型対空強化・国別徴用輸送船13件・英国輸送船2件・河川艦艇12艦級・特設砲艦分割とソ連哨戒艦・香取型対潜掃討艦・改装第2段階6艦級追加後）',
      added.length === 395
      && Object.keys(ships.SHIP_CLASSES).length === 437
      && Object.keys(air).length === 414
      && Object.keys(groundAll).length === 391,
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
          && dF('kongo_1935_bb').funnels === 2
          && dF('yatsen_cl').funnels === 2
          && dF('yongsui_gunboat').funnels === 2 && dF('yongsui_gunboat').masts === 2
          && dF('yongjian_pb').funnels === 2 && dF('yongjian_pb').masts === 1
          && f2.name === '扶桑型戦艦（近代化改装後）' && f2.note.includes('近代化改装後の扶桑型')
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
          y2.note.includes('武蔵は高角砲増設が間に合わず')
          && (ep.yamato_1944_bb || '').includes('高角砲の増設が間に合わず6基のまま')
          && y2.armament.mg.includes('約110挺級') && y2.armament.mg.includes('13mm連装機銃×2基')
          && y3.armament.mg.includes('約160挺級') && y3.armament.mg.includes('13mm連装機銃×2基')
          && y1.armament.mg.includes('武蔵は12基36挺')
          && (ep.yamato_bb || '').includes('電探も対空火器も後から追いかけるように増えていく')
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
    // index.html は早期リダイレクト（2026-12-24スリム化）のインラインだけ許可し、
    // ハンドオフ/ショート開始の両キーを判定していることを内容で固定する。
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    check('app本体が切り出され構文が正しく、HTML内インラインはブート用のみ',
      appOk && inlineLines[0] < 60 && inlineLines[1] > 0 && inlineLines[1] < 20
      && indexHtml.includes('pacificwar_tactical_handoff')
      && indexHtml.includes('pacificwar_short_scenario_start')
      && indexHtml.indexOf('pacificwar_tactical_handoff') < indexHtml.indexOf('<script src='),
      `${appDetail} inline=${inlineLines.join('/')}`);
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


// カタログ整合A案 2026-12-26 回帰: 同一型式は国が違っても同性能（国差は解禁年・日数・コスト・上限）
try {
  const airAll = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const groundAll2 = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const shipsAll2 = globalThis.SolomonShips.SHIP_CLASSES;
  const sig = (o, fields) => fields.map((f) => {
    const v = o?.[f];
    // 撒布弾特性は日本所有機のみの兵装特性のため同型同性能の比較から除く（2026-12-26）
    if (f === 'traits' && v) return JSON.stringify(Object.keys(v).filter((k) => k !== 'clusterBomb').sort().map((k) => [k, v[k]]));
    return v && typeof v === 'object' ? JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]])) : String(v ?? 0);
  }).join('|');
  const airFields = ['category','isStrike','isCapFighter','canRecon','canTorpedo','isSeaplane','isLarge','speedKt','rangeNm','airCombat','defense','reconPower','reconWidthNm','attackKind','bombPower','penetration','antiShipHit','traits','strafePower','levelBombPower','levelBombPen','levelBombHit','reconPriority','reconFallbackOrder'];
  const airPairs = [['b25c_mitchell_nl','b25_c'],['b25d_mitchell_nl','b25_c'],['uk_mitchell_2','b25_c'],['b25j_mitchell_nl','b25_j'],['in_hurricane','uk_hurricane_2b'],['th_ki30','ki30'],['th_ki21','ki21_1'],['th_ki27','ki27_97'],['th_ki43','ki43_2'],['au_mosquito','uk_mosquito_fb6'],['au_beaufighter','uk_beaufighter_10'],['in_lysander','uk_lysander_3'],['in_vengeance','uk_vengeance_2'],['p51d_mustang_nl','p51_mustang'],['p40n_warhawk_nl','p40_n'],['au_kittyhawk','p40_n'],['p40e_kittyhawk_nl','p40_e'],['i16_cn','i16'],['sbd5_fr','sbd_5'],['au_hudson','uk_hudson_6'],['uk_liberator_6','b24_j'],['pby5_catalina_nl','pby_5'],['pby_fr','pby_5'],['au_catalina','pby_5'],['uk_dakota_4','c47'],['dc3_c47_nl','c47'],['c47_fr','c47'],['th_hawk_3','hawk_3'],['th_hawk_2','hawk_2'],['p40_b','p40b_avg'],['in_wapiti','westland_wapiti'],['au_b24','b24_j'],['mosquito_fb6_fr','uk_mosquito_fb6'],['uk_catalina_4a','pby_5'],['fairey_firefly_fr1','uk_firefly_1']];
  const airBad = airPairs.filter(([a,b]) => !airAll[a] || !airAll[b] || sig(airAll[a], airFields) !== sig(airAll[b], airFields)).map(([a,b]) => `${a}=${b}`);
  check('カタログ整合A案: 航空同型35対が同性能（偵察優先順位含む）', airBad.length === 0, airBad.join(','));
  // ホーク/ワピチ区分修正（2026-12-31）: 同一型式の所有陣営が重ならず、
  // 初期配備機数と生産カタログの陣営別出し分けが意図どおりであること。
  {
    const ownersOf = (k) => airAll[k].owners || [airAll[k].owner];
    const overlap = (a, b) => ownersOf(a).some((o) => ownersOf(b).includes(o));
    const stInit = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const initCount = (owner, key) => stInit.bases.filter((b) => b.owner === owner)
      .reduce((s, b) => s + (b.airUnits?.[key] || 0), 0);
    const airCat = (year, owner) => world.getAvailableAircraftCatalog(
      { eraYear: year, factions: {} }, owner).map((c) => c.airKey);
    const shipCat = (year) => world.getAvailableBuildCatalog(
      { eraYear: year, factions: {} }, 'US').map((c) => c.classKey);
    check('区分修正: ホーク/ワピチの所有陣営が重ならず初期機数不変（CN36・TH18・豪12・英12）',
      !overlap('hawk_2', 'th_hawk_2') && !overlap('hawk_3', 'th_hawk_3')
      && !overlap('westland_wapiti', 'in_wapiti')
      && initCount('CN', 'hawk_2') === 36 && initCount('TH', 'th_hawk_2') === 18
      && initCount('TH', 'hawk_2') === 0 && initCount('AU', 'westland_wapiti') === 12
      && initCount('UK', 'in_wapiti') === 12 && initCount('UK', 'westland_wapiti') === 0);
    check('区分修正: 生産カタログ（タイはホークII不可・III可、英は英印ワピチのみ、ギャンブル級1937〜38年・上限8隻）',
      !airCat(1935, 'TH').includes('th_hawk_2') && !airCat(1936, 'TH').includes('hawk_2')
      && !airCat(1936, 'TH').includes('hawk_3') && airCat(1936, 'TH').includes('th_hawk_3')
      && airCat(1935, 'UK').includes('in_wapiti') && !airCat(1935, 'UK').includes('westland_wapiti')
      && airCat(1935, 'AU').includes('westland_wapiti')
      && !shipCat(1935).includes('gamble_dm') && shipCat(1937).includes('gamble_dm')
      && shipCat(1938).includes('gamble_dm') && !shipCat(1939).includes('gamble_dm')
      && !shipCat(1935).includes('utah_target') && !shipCat(1935).includes('oglala_cm'));
    // 旧セーブ移行の冪等性: タイ/英国所有文脈だけ付け替え、CN/豪州と
    // chinaProcurement 台帳は変換しない。再実行で二重加算しない。
    const oldSave = {
      playerSide: 'TH',
      bases: [
        { id: 'bangkok', owner: 'TH', airUnits: { hawk_2: 5, th_hawk_2: 2, hawk_3: 3 },
          airRepairQueue: [{ key: 'hawk_2', count: 1 }, { key: 'hawk_3', count: 1 }] },
        { id: 'nanjing', owner: 'CN', airUnits: { hawk_2: 9, hawk_3: 4 }, airRepairQueue: [] },
        { id: 'delhi', owner: 'UK', airUnits: { westland_wapiti: 6 }, airRepairQueue: [] },
        { id: 'sydney', owner: 'AU', airUnits: { westland_wapiti: 6 }, airRepairQueue: [] }
      ],
      fleets: [{ id: 'f_th', owner: 'TH', equipmentCargo: { aircraft: { hawk_3: 2 } },
        ships: [{ name: 'タイ艦', airUnits: { hawk_2: 1 }, airRepairQueue: [{ key: 'hawk_3', count: 1 }] }] },
      { id: 'f_uk', owner: 'UK', equipmentCargo: { aircraft: { westland_wapiti: 3 } }, ships: [] }],
      stockpileBySide: { TH: { aircraft: { hawk_2: 4 } }, UK: { aircraft: { westland_wapiti: 2 } },
        CN: { aircraft: { hawk_2: 7 } } },
      stockpile: { aircraft: { hawk_3: 1 } },
      factoryQueue: [
        { owner: 'TH', kind: 'aircraft', itemKey: 'hawk_2', itemName: 'カーチス・ホークII' },
        { owner: 'UK', kind: 'aircraft', itemKey: 'westland_wapiti', itemName: 'ウェストランド・ワピチ' },
        { owner: 'CN', kind: 'aircraft', itemKey: 'hawk_2', itemName: 'カーチス・ホークII' }
      ],
      airFlights: [
        { owner: 'TH', squadrons: { hawk_2: 6 }, damagedSquadrons: { hawk_3: 1 } },
        { owner: 'UK', squadrons: { westland_wapiti: 6 }, damagedSquadrons: {} }
      ],
      chinaProcurement: { deliveredByKey: { hawk_2: 10 }, reservedByKey: { hawk_3: 2 } },
      intelCatalog: { JP: { aircraft: {
        hawk_2: { lv: 2, notes: ['a'] }, th_hawk_2: { lv: 1, notes: ['b', 'a'] },
        westland_wapiti: { lv: 3, notes: ['c'] } } } }
    };
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave);
    const once = JSON.stringify(oldSave);
    globalThis.SolomonLogistics.migrateRemovedShipClasses(oldSave);
    check('区分修正: 旧セーブ移行が冪等で所有文脈外と調達台帳を変換しない',
      JSON.stringify(oldSave) === once
      && oldSave.bases[0].airUnits.th_hawk_2 === 7 && !('hawk_2' in oldSave.bases[0].airUnits)
      && oldSave.bases[0].airUnits.th_hawk_3 === 3
      && oldSave.bases[0].airRepairQueue[0].key === 'th_hawk_2'
      && oldSave.bases[1].airUnits.hawk_2 === 9 && oldSave.bases[1].airUnits.hawk_3 === 4
      && oldSave.bases[2].airUnits.in_wapiti === 6 && oldSave.bases[3].airUnits.westland_wapiti === 6
      && oldSave.fleets[0].equipmentCargo.aircraft.th_hawk_3 === 2
      && oldSave.fleets[0].ships[0].airUnits.th_hawk_2 === 1
      && oldSave.fleets[1].equipmentCargo.aircraft.in_wapiti === 3
      && oldSave.stockpileBySide.TH.aircraft.th_hawk_2 === 4
      && oldSave.stockpileBySide.UK.aircraft.in_wapiti === 2
      && oldSave.stockpileBySide.CN.aircraft.hawk_2 === 7
      && oldSave.stockpile.aircraft.th_hawk_3 === 1
      && oldSave.factoryQueue[0].itemKey === 'th_hawk_2'
      && oldSave.factoryQueue[1].itemKey === 'in_wapiti'
      && oldSave.factoryQueue[2].itemKey === 'hawk_2'
      && oldSave.airFlights[0].squadrons.th_hawk_2 === 6
      && oldSave.airFlights[0].damagedSquadrons.th_hawk_3 === 1
      && oldSave.airFlights[1].squadrons.in_wapiti === 6
      && oldSave.chinaProcurement.deliveredByKey.hawk_2 === 10
      && oldSave.intelCatalog.JP.aircraft.th_hawk_2.lv === 2
      && JSON.stringify(oldSave.intelCatalog.JP.aircraft.th_hawk_2.notes.sort())
        === JSON.stringify(['a', 'b'])
      && oldSave.intelCatalog.JP.aircraft.hawk_2.lv === 2
      && oldSave.intelCatalog.JP.aircraft.in_wapiti.lv === 3,
      once);
  }
  const gFields = ['category','cargoWeight','speedMul','softAttack','hardAttack','airAttack','coastalAttack','armor','defense','towWeight','towCap','buildPower','needsEmplacement'];
  const gGroups = [['m4_sherman','uk_sherman_5','cn_m4_sherman','in_sherman'],['bofors_40mm','uk_bofors_40mm','bofors_40_aa_nl','au_bofors_40','th_bofors_40_aa'],['cn_75mm_mountain','bofors_75_m21_mountain','th_bofors_75_mountain'],['uk_25pdr','au_25pdr','in_25pdr'],['uk_bren_lmg','au_bren_lmg'],['uk_2pdr_at','au_2pdr_at'],['uk_valentine_3','in_valentine'],['uk_universal_carrier','in_universal_carrier'],['thompson_smg','uk_thompson_smg'],['uk_vickers_berthier','in_vickers_berthier'],['uk_37in_mountain','in_37in_mountain'],['su_t26','cn_t26'],['m3_stuart','cn_m3_stuart','uk_stuart_1'],['m3_lee','uk_lee_grant'],['uk_vickers_mmg','au_vickers_mmg','th_vickers_hmg'],['m4a3_76','su_m4a2_76_sherman']];
  const gBad = gGroups.filter((g) => g.some((k) => !groundAll2[k]) || new Set(g.map((k) => sig(groundAll2[k], gFields))).size !== 1).map((g) => g.join('='));
  check('カタログ整合A案: 陸上同型16系統が同性能（シャーマン英印のコスト逆転も解消）',
    gBad.length === 0 && JSON.stringify(groundAll2.in_sherman.build.cost) === JSON.stringify(groundAll2.uk_sherman_5.build.cost), gBad.join(','));
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('カタログ整合A案: 砲撃力は斉射総量・貫通は口径の質（モンタナ124=大和124、貫通38<46）',
    shipsAll2.montana_bb.gunPower === 124 && shipsAll2.yamato_bb.gunPower === 124
    && shipsAll2.montana_bb.gunPen === 38 && shipsAll2.montana_bb.gunPen === shipsAll2.iowa_bb.gunPen && shipsAll2.yamato_bb.gunPen === 46
    && wikiSrc.includes('斉射総量'));
  check('カタログ整合A案: トライバル級英型の逆転解消（砲撃22・魚雷42・36kt）',
    shipsAll2.uk_tribal_dd.gunPower === 22 && shipsAll2.uk_tribal_dd.torpPower === 42 && shipsAll2.uk_tribal_dd.maxKt >= 36);
  // 監査是正 2026-12-26: 艦艇10系統・スピットファイア混合・兵装文面の回帰固定
  const shipSig = (k, fields) => sig(shipsAll2[k], fields);
  const hullFields = ['ecoKt','cruiseKt','maxKt','buoyancy','gunPower','gunPen','torpPower'];
  const shipGroups = [
    ['uk_jkn_dd','n_class_destroyer_nl'], ['zwaardvisch_class','uk_t_ss'],
    ['uk_colossus_cv','arromanches_cv'], ['bogue_cve','uk_ruler_cve'],
  ];
  const shipBad = shipGroups.filter((g) => g.some((k) => !shipsAll2[k])
    || new Set(g.map((k) => shipSig(k, hullFields))).size !== 1).map((g) => g.join('='));
  const mono = (keys, field) => keys.every((k, i) => i === 0 || shipsAll2[k][field] >= shipsAll2[keys[i - 1]][field]);
  check('カタログ整合監査: 艦艇同型の船体・主砲・魚雷同値と対空単調（N級/ズワールトフィス/コロッサス/ボーグ系）',
    shipBad.length === 0
    && mono(['au_n_dd','n_class_destroyer_nl','uk_jkn_dd'], 'aa')
    && shipsAll2.uk_county_london_ca.gunPower === shipsAll2.uk_county_kent_ca.gunPower
    && shipsAll2.rin_river_ff.asw === shipsAll2.uk_river_ff.asw
    && shipsAll2.ternate_class.asw === shipsAll2.au_bathurst_corvette.asw
    && shipsAll2.uk_lst2.cargo === shipsAll2.lst_2.cargo
    && shipsAll2.uk_lci_l.cargo === shipsAll2.lci_tp.cargo
    && shipsAll2.uk_lci_l.airRadarNm === shipsAll2.lci_tp.airRadarNm, shipBad.join(',') + JSON.stringify({aa:[shipsAll2.au_n_dd.aa,shipsAll2.n_class_destroyer_nl.aa,shipsAll2.uk_jkn_dd.aa],county:[shipsAll2.uk_county_london_ca.gunPower,shipsAll2.uk_county_kent_ca.gunPower],river:[shipsAll2.rin_river_ff.asw,shipsAll2.uk_river_ff.asw],tern:[shipsAll2.ternate_class.asw,shipsAll2.au_bathurst_corvette.asw],lst:[shipsAll2.uk_lst2.cargo,shipsAll2.lst_2.cargo],lci:[shipsAll2.uk_lci_l.cargo,shipsAll2.lci_tp.cargo,shipsAll2.uk_lci_l.airRadarNm,shipsAll2.lci_tp.airRadarNm]}));
  check('カタログ整合監査: スピットファイア混合型は両側型式の間・解禁年は後期型に寄せる',
    airAll.uk_spitfire_5c.speedKt < airAll.au_spitfire.speedKt && airAll.au_spitfire.speedKt < airAll.uk_spitfire_8.speedKt
    && airAll.uk_spitfire_8.speedKt < airAll.in_spitfire.speedKt && airAll.in_spitfire.speedKt < airAll.uk_spitfire_14.speedKt
    && airAll.au_spitfire.build.minYear >= 1943 && airAll.in_spitfire.build.minYear >= 1945
    && airAll.au_kittyhawk.build.minYear >= airAll.p40_n.build.minYear);
  const armBad = Object.entries(shipsAll2).filter(([, c]) => /^高角砲/.test(c.armament?.aaGun || '')
    || c.armament?.torp === '魚雷発射管' || /後部[^']*×\d+基/.test(c.weaponLabels?.mg2 || '')).map(([k]) => k);
  check('カタログ整合監査: 兵装文面に門数なし高角砲・魚雷発射管・後部全基数ラベルが残らない',
    armBad.length === 0, armBad.join(','));
  check('カタログ整合監査: バサースト級RIN型に対潜改装候補が残り到達値を揃えられる',
    (shipsAll2.rin_bathurst_corvette.refitOptions || []).includes('asw_upgrade'));
} catch (e) { check('カタログ整合A案回帰', false, e.stack); }


// エムチャ＋撒布弾 2026-12-26 回帰
try {
  const tree2 = globalThis.SolomonTechTree;
  const airApi = globalThis.SolomonAircraft;
  const ground2 = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const emcha = ground2.su_m4a2_76_sherman;
  const catAt = (year) => world.getAvailableGroundCatalog({ eraYear: year, factions: { SU: { unlockedTechs: [] } } }, 'SU').some((c) => c.weaponKey === 'su_m4a2_76_sherman');
  check('エムチャ: SU供与型・原機同値・1944〜45年のみ・生涯上限240・入手経路あり',
    emcha?.owner === 'SU' && emcha.softAttack === 20 && emcha.hardAttack === 28 && emcha.armor === 14
    && emcha.build.minYear === 1944 && emcha.build.maxYear === 1945 && emcha.build.buildDays === 30
    && !emcha.build.reqTech && !emcha.build.dev && !emcha.procurement?.owner
    && world.limitedCapOf('ground', 'su_m4a2_76_sherman')?.total === 240
    && world.limitedCapOf('ground', 'su_m4a2_76_sherman')?.mode === 'lifetime'
    && !catAt(1943) && catAt(1944) && catAt(1945) && !catAt(1946));
  const node = tree2.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_air_cluster_bomb');
  const fact = { unlockedTechs: ['jp_air_cluster_bomb'] };
  tree2.recalculateFactionModifiers(fact, 'JP');
  const traitKeys = Object.keys(airApi.AIRCRAFT_TYPES).filter((k) => airApi.AIRCRAFT_TYPES[k].traits?.clusterBomb).sort();
  check('撒布弾: 1943年技術・効果1.20・対象27キーちょうど（派生継承漏れなし）',
    node?.minYear === 1943 && node.effect.clusterBombMul === 1.20
    && fact.techBonuses.clusterBombMul === 1.20
    && JSON.stringify(traitKeys) === JSON.stringify([...airApi.CLUSTER_BOMB_KEYS].sort())
    && traitKeys.length === 27
    && !['j1n_gekko', 'ki74', 'c5m_98', 'ki15', 'th_ki43', 'man_ki43'].some((k) => traitKeys.includes(k)));
  const lb = { b17_g: 20 }, lbEsc = { b17_g: 20, p51_mustang: 8 };
  const mul = airApi.clusterBombMulFor;
  check('撒布弾: 迎撃倍率は水平爆撃機のみ・護衛で半減・按分・所有者JP限定',
    Math.abs(mul('JP', fact, { zero_52: 12 }, lb) - 1.20) < 1e-9
    && Math.abs(mul('JP', fact, { zero_52: 12 }, lbEsc) - 1.10) < 1e-9
    && Math.abs(mul('JP', fact, { zero_52: 6, a5m_96: 6 }, lb) - 1.10) < 1e-9
    && mul('JP', fact, { zero_52: 12 }, { sbd_5: 12 }) === 1
    && mul('JP', fact, { zero_52: 12 }, { p51_mustang: 12 }) === 1
    && mul('JP', fact, { zero_52: 12 }, { c47: 12 }) === 1
    && mul('JP', { techBonuses: {} }, { zero_52: 12 }, lb) === 1
    && mul('TH', fact, { zero_52: 12 }, lb) === 1
    && airApi.clusterGroundMulFor('JP', fact) === 1.10
    && airApi.clusterGroundMulFor('US', fact) === 1);
  const wikiSrc2 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const airSrc = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const standingSrc = fs.readFileSync(path.join(root, 'game/air-standing-orders.js'), 'utf8');
  check('撒布弾: 直掩・防空戦闘・対地・弾薬消費へ配線されwikiに明記',
    airSrc.includes('attRateLb') && standingSrc.includes('clusterBombMulFor')
    && airSrc.includes('clusterGroundMulFor') && airSrc.includes('clusterCount * 0.5')
    && wikiSrc2.includes('撒布弾（タ弾・三号爆弾）') && wikiSrc2.includes('エムチャ'));
} catch (e) { check('エムチャ＋撒布弾回帰', false, e.stack); }

// カタログ・文面の残り第2段階 2027-01-01 回帰
try {
  const ground2 = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const win = (kind, key, owner) => world.getProductionWindow(kind, key, owner);
  check('後継拡充: M4A3(75)Wは無印M4同値・1944年〜・後継表示と無印M4終了1945年',
    ground2.m4a3_75w?.softAttack === 20 && ground2.m4a3_75w?.hardAttack === 22
    && ground2.m4a3_75w?.armor === 14 && win('ground', 'm4a3_75w', 'US')?.minYear === 1944
    && win('ground', 'm4_sherman', 'US')?.successorKey === 'm4a3_75w'
    && win('ground', 'm4_sherman', 'US')?.maxYear === 1945);
  check('後継拡充: ソ連戦闘機・爆撃・機甲の生産空白が埋まる',
    win('aircraft', 'i16', 'SU')?.successorKey === 'su_yak1'
    && win('aircraft', 'su_yak1', 'SU')?.maxYear === 1944
    && win('aircraft', 'su_yak1', 'SU')?.successorKey === 'su_yak9'
    && win('aircraft', 'su_yak9', 'SU')?.minYear === 1943
    && win('aircraft', 'tb3', 'SU')?.successorKey === 'su_il4'
    && win('aircraft', 'su_il4', 'SU')?.minYear === 1940
    && win('ground', 'su_bt5', 'SU')?.successorKey === 'su_t34_76'
    && win('ground', 'su_t34_76', 'SU')?.maxYear === 1944
    && win('ground', 'su_t34_76', 'SU')?.successorKey === 'su_t34_85'
    && win('ground', 'su_t34_85', 'SU')?.minYear === 1944);
  check('終了年上書き監査: 神州丸は後継なし明示・P-36後継はP-40E・開始年より前の終了なし',
    !win('ship', 'lsv_shinshumaru', 'JP')?.successorKey
    && win('aircraft', 'p36', 'US')?.successorKey === 'p40_e'
    && [...world.SHIP_BUILD_CATALOG, ...world.AIRCRAFT_BUILD_CATALOG, ...world.GROUND_BUILD_CATALOG]
      .every((e) => e.noNewBuild || e.maxYear >= e.minYear));
  const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const encSrc = fs.readFileSync(path.join(root, 'ui/weapon-encyclopedia.js'), 'utf8');
  check('1949年以降表示: 工場・造船・図鑑とも終了予定なしに統一',
    modalSrc.includes('生産可能：${entry.minYear}年〜（終了予定なし）')
    && modalSrc.includes('建造可能${c.minYear}年〜（終了予定なし）')
    && encSrc.includes("s.build.maxYear < 1949 ? `${s.build.maxYear}年まで` : '終了予定なし'"));
  check('兵装文面: 門数化した代表例と読み方明記・図鑑電探方針のwiki明記',
    globalThis.SolomonShips.SHIP_CLASSES.bogue_cve.armament.aaGun.includes('×2門')
    && globalThis.SolomonShips.SHIP_CLASSES.richelieu_bb.armament.aaGun.includes('×3基(9門)')
    && encSrc.includes('兵装の読み方')
    && fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8').includes('電探の索敵距離と有効年も同じ扱い'));
} catch (e) { check('カタログ・文面第2段階回帰', false, e.stack); }

// カタログ・文面の残り監査 2027-01-01 回帰（docs/catalog-text-remaining-audit-2027-01-01.md）
try {
  const clsA = globalThis.SolomonShips.SHIP_CLASSES;
  check('監査: 松型・橘型・摩耶型防空の機銃文面が単装機銃を含む史実寄り表記',
    clsA.matsu_dd.armament.mg.includes('単装×8挺級')
    && clsA.tachibana_dd.armament.mg.includes('単装×12挺級')
    && clsA.maya_aa_ca.armament.mg.includes('13mm機銃×36挺'));
  const winA = (kind, key, owner) => world.getProductionWindow(kind, key, owner);
  const succBad = [];
  for (const [kind, catalog, keyField] of [['ship', world.SHIP_BUILD_CATALOG, 'classKey'],
    ['aircraft', world.AIRCRAFT_BUILD_CATALOG, 'airKey'], ['ground', world.GROUND_BUILD_CATALOG, 'weaponKey']]) {
    for (const e of catalog) {
      if (!e.successorKey) continue;
      const succ = winA(kind, e.successorKey, e.owner);
      if (!succ || succ.minYear < e.minYear || succ.maxYear < e.maxYear) succBad.push(`${kind}:${e[keyField]}->${e.successorKey}`);
    }
  }
  check('監査: 後継は前任より先に開始・終了せず同陣営で生産可能（全体検索）',
    succBad.length === 0, succBad.slice(0, 5).join(' / '));
  const encA = globalThis.SolomonWeaponEncyclopedia;
  check('監査: 新規6件と海中5・6型が図鑑検索で到達できる',
    ['M4A3(75)W', 'Yak-1', 'Yak-9', 'Il-4', 'T-34/76', 'T-34-85', '海中5・6型']
      .every((q) => encA.filterEntries({ query: q }).length > 0));
  check('監査: 図鑑全件の詳細描画にundefined・NaN・[objectが露出しない',
    encA.collectEntries().every((e) => {
      const html = encA.detailHtml(e);
      return html && !/undefined|NaN|\[object/.test(html);
    }));
} catch (e) { check('カタログ・文面監査回帰', false, e.stack); }

// 駐機機掃射被害の修正1〜3 2026-12-26 回帰
try {
  const airSrc3 = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const wikiSrc3 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('駐機掃射: 護衛戦闘機は係数0.35で寄与し掃射特性0.65・戦闘機のみ1.15と二重計上しない',
    airSrc3.includes("const coef = isFighterSweep ? 1.15 : (tr.strafeBonus ? 0.65 : 0.35);")
    && airSrc3.includes('clusterActive ? clusterGroundMulFor(flight.owner, attFact) : 1'));
  check('駐機掃射: 撃破率上限0.38・除数2400（第5段階較正）',
    airSrc3.includes('Math.min(0.38, (((totalGroundStrike / Math.min(1, traitShellingMul)) * (isFighterSweep ? 1.45 : 1.0)) / 2400)'));
  check('駐機掃射: 撃破ゼロでも報告行・攻撃側は駐機有無を漏らさず防御側プレイヤーは正確表示',
    airSrc3.includes('駐機被害は確認されず（駐機の有無・被害の有無は未確認）')
    && airSrc3.includes('自軍駐機${destroyedPlanes}機（${destroyedDetail.join')
    && airSrc3.includes('駐機被害はありませんでした')
    && airSrc3.includes('playerSide);')
    && wikiSrc3.includes('駐機被害は確認されず'));
} catch (e) { check('駐機機掃射修正1〜3回帰', false, e.stack); }

// 駐機機の損傷・修理 案A分割型 2026-12-27 回帰
try {
  const logiDR = globalThis.SolomonLogistics;
  const bal = logiDR.AIR_REPAIR_BALANCE;
  check('損傷修理: 案A定数＋基地廃棄枠（撃破0.65p・損傷1.05p・基地帰還小破60/中破30/廃棄10・駐機小破50/中破35/廃棄15・整備能力2+飛行場Lv）',
    bal.killShare === 0.65 && bal.damageShare === 1.05 && bal.lightShare === 0.60
    && bal.heavyShare === 0.30 && bal.scrapShare === 0.10
    && bal.parkedLightShare === 0.50 && bal.parkedHeavyShare === 0.35 && bal.parkedScrapShare === 0.15
    && bal.lightTurns === 1 && bal.heavyTurnsMin === 2 && bal.heavyTurnsMax === 4
    && bal.lightCost.aluminum === 1 && bal.heavyCost.aluminum === 3 && bal.heavyCost.iron === 2
    && logiDR.airRepairCapacityOf({ airbaseLv: 1 }) === 3
    && logiDR.airRepairCapacityOf({ airbaseLv: 5 }) === 7);
  // 決定的分け方: p=0.2で撃破帯0.13・損傷帯0.21。ロール0.15は損傷、軽重ロール0.15は小破
  const bLight = { owner: 'JP', short: '試験', airbaseLv: 1, airUnits: { zero_52: 10 }, aluminum: 10, iron: 10 };
  const rLight = logiDR.applyParkedAirDamage(bLight, 0.2, () => 0.15);
  check('損傷修理: 損傷機はairUnitsから修理キューへ移り稼働機のみ残る',
    rLight.destroyed === 0 && rLight.damaged === 10 && rLight.light === 10 && rLight.heavy === 0
    && bLight.airUnits.zero_52 === 0 && logiDR.airRepairQueueCount(bLight) === 10
    && logiDR.baseAirHeldCount(bLight) === 10);
  // 非対称是正2026-12-28: 新規損傷は直後のターン開始では点検・搬入のみで
  // 進まず（容量・部品も消費しない）、その次から修理が進む
  check('修理タイミング: 新規損傷はfresh刻印付きで次ターン復帰見込み0',
    bLight.airRepairQueue.every((e) => e.fresh === true)
    && logiDR.airRepairNextTurnReturnCount(bLight) === 0);
  const logsFreshDR = logiDR.processAirRepairTurn([bLight], 'JP');
  check('修理タイミング: 直後のターン開始では小破も復帰せず部品も消費しない',
    bLight.airUnits.zero_52 === 0 && logiDR.airRepairQueueCount(bLight) === 10
    && bLight.aluminum === 10 && logsFreshDR.length === 0
    && bLight.airRepairQueue.every((e) => !e.fresh)
    && logiDR.airRepairNextTurnReturnCount(bLight) === 3);
  const logsDR = logiDR.processAirRepairTurn([bLight], 'JP');
  check('損傷修理: 同時修理上限（Lv1=3機）で小破が1ターン復帰しアルミを消費',
    bLight.airUnits.zero_52 === 3 && logiDR.airRepairQueueCount(bLight) === 7
    && bLight.aluminum === 7 && logsDR.some((l) => l.includes('修理が完了')));
  // 中破: ロール列0.15（損傷）→0.7（中破帯0.50〜0.85）→0.5（3ターン）
  const seq = [0.15, 0.7, 0.5]; let si = 0;
  const bHeavy = { owner: 'JP', short: '試験', airbaseLv: 2, airUnits: { zero_52: 4 }, aluminum: 0, iron: 0 };
  const rHeavy = logiDR.applyParkedAirDamage(bHeavy, 0.2, () => seq[si++ % 3]);
  logiDR.processAirRepairTurn([bHeavy], 'JP');
  check('損傷修理: 中破は2〜4ターン・部品不足では着手待ちで進まない',
    rHeavy.heavy === 4 && bHeavy.airRepairQueue[0].turnsLeft === 3
    && bHeavy.airRepairQueue[0].started === false && bHeavy.airUnits.zero_52 === 0);
  bHeavy.aluminum = 20; bHeavy.iron = 20;
  logiDR.processAirRepairTurn([bHeavy], 'JP');
  check('損傷修理: 部品が揃うと着手時に消費して修理が進む（同時4機・アルミ3+鉄鋼2/機）',
    bHeavy.aluminum === 8 && bHeavy.iron === 12
    && bHeavy.airRepairQueue[0].turnsLeft === 2 && bHeavy.airRepairQueue[0].started === true);
  // 修理中機も低率で再攻撃被害を受ける（2027-01-01 項目2）:
  // ロール0は稼働機の4割の影響率でも撃破帯に入り、中破4機が失われる
  const rAgain = logiDR.applyParkedAirDamage(bHeavy, 0.30, () => 0);
  check('損傷修理: 修理中機は低率で再攻撃被害を受ける', rAgain.queueDestroyed === 4
    && logiDR.airRepairQueueCount(bHeavy) === 0);
  // 監査2026-12-29: 共通判定の上限も0.38（下流0.30クランプで第5段階の
  // 引き上げが無効化されていた）。p=0.38・ロール0.22は撃破帯
  // （0.65×0.38=0.247）に入るが旧上限0.30の撃破帯（0.195）では損傷になる。
  const bCap38 = { owner: 'JP', short: '試験', airbaseLv: 2, airUnits: { zero_52: 10 }, aluminum: 99, iron: 99 };
  const rCap38 = logiDR.applyParkedAirDamage(bCap38, 0.38, () => 0.22);
  check('駐機上限監査: p=0.38で撃破帯が0.30上限を超えて効く',
    rCap38.destroyed === 10 && rCap38.damaged === 0,
    `destroyed=${rCap38.destroyed} damaged=${rCap38.damaged}`);
  // 旧セーブ・改竄正規化
  const bNorm = { airUnits: {}, airRepairQueue: [
    { key: 'zero_52', severity: 'heavy', turnsLeft: 99, count: 3, started: true },
    { key: 'unknown_key', severity: 'light', turnsLeft: 1, count: 5 },
    { key: 'zero_52', severity: 'bogus', turnsLeft: -2, count: 2 },
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 0 }] };
  logiDR.normalizeAirRepairQueue(bNorm);
  const bEmpty = { airUnits: {}, airRepairQueue: 'bogus' };
  logiDR.normalizeAirRepairQueue(bEmpty);
  check('損傷修理: キュー正規化（未知機種除去・ターン丸め・空なら項目削除）',
    bNorm.airRepairQueue.length === 2
    && bNorm.airRepairQueue.some((e) => e.severity === 'heavy' && e.turnsLeft === 4 && e.count === 3)
    && bNorm.airRepairQueue.some((e) => e.severity === 'light' && e.turnsLeft === 1 && e.count === 2)
    && !('airRepairQueue' in bEmpty));
  const shipsSrcDR = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const ecoSrcDR = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const saveSrcDR = fs.readFileSync(path.join(root, 'game/strategic-save.js'), 'utf8');
  const logiSrcDR = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
  const wikiSrcDR = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('損傷修理: 艦砲上限0.38・ターン開始修理・セーブ正規化・占領破棄・wiki明記',
    shipsSrcDR.includes('Math.min(0.38, ((totalBombardPower / Math.min(1, traitShellingMul)) / 850)')
    && ecoSrcDR.includes('processAirRepairTurn?.(strategicState.bases, playerSide, nextTurn)')
    && saveSrcDR.includes('normalizeAirRepairQueue?.(b)')
    && logiSrcDR.includes('delete base.airRepairQueue;')
    && wikiSrcDR.includes('駐機被害は撃破と損傷に分かれます'));
  // 監査2026-12-27: 被害率0では乱数を消費しない（上陸準備砲撃で駐機数だけが
  // 後段の砲撃結果を変える隠れた結合の防止）。駐機数は数えるだけ。
  let rngCallsDR = 0;
  const bZero = { owner: 'US', short: '試験', airbaseLv: 3, airUnits: { zero_52: 24 } };
  const rZero = logiDR.applyParkedAirDamage(bZero, 0, () => { rngCallsDR++; return 0; });
  check('損傷修理監査: 被害率0では乱数を消費せず駐機数だけ数える',
    rngCallsDR === 0 && rZero.destroyed === 0 && rZero.damaged === 0
    && rZero.parkedBefore === 24 && bZero.airUnits.zero_52 === 24);
  // 監査2026-12-27: キュー総量上限（項目ごとの上限だけでは機種×軽重×
  // 残りターン×着手の組合せで数百万機まで膨らみ修理進行が固まる）
  const bCap = { airUnits: {}, airRepairQueue: Array.from({ length: 20 }, (_, i) => ({
    key: 'zero_52', severity: 'heavy', turnsLeft: 1 + (i % 4), count: 2000, started: i % 2 === 0 })) };
  logiDR.normalizeAirRepairQueue(bCap);
  check('損傷修理監査: 修理キュー総量は上限2000機で頭打ち',
    logiDR.airRepairQueueCount(bCap) === bal.queueMaxTotal && bal.queueMaxTotal === 2000);
  // 監査2026-12-27: 異常値でも保有数が Infinity にならず判定が終わる
  const bInf = { owner: 'JP', short: '試験', airbaseLv: 1, airUnits: { zero_52: Infinity },
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: Infinity, started: false }] };
  const heldInf = logiDR.baseAirHeldCount(bInf);
  const rInf = logiDR.applyParkedAirDamage(bInf, 0.3, () => 0.99);
  check('損傷修理監査: Infinityでも保有数は有限で駐機判定が終わる',
    Number.isFinite(heldInf) && rInf.parkedBefore === 2000 && rInf.destroyed === 0);
  // 監査2026-12-27（セーブ・戦術・容量担当）: started整合・異常ターン・継承キー
  const bStarted = { airUnits: {}, airRepairQueue: [
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 2, started: true },
    { key: 'zero_52', severity: 'heavy', turnsLeft: 4, count: 3, started: true },
    { key: 'zero_52', severity: 'heavy', turnsLeft: 1, count: 4, started: false },
    { key: 'zero_52', severity: 'heavy', turnsLeft: -5, count: 5, started: 'false' },
    { key: '__proto__', severity: 'light', turnsLeft: 1, count: 9, started: false },
    { key: 'constructor', severity: 'light', turnsLeft: 1, count: 9, started: false }] };
  logiDR.normalizeAirRepairQueue(bStarted);
  check('損傷修理監査: started不整合は部品回避できない側へ倒し継承キーを除去',
    bStarted.airRepairQueue.length === 3
    && bStarted.airRepairQueue.every((e) => e.started === false)
    && bStarted.airRepairQueue.some((e) => e.severity === 'light' && e.count === 2)
    && bStarted.airRepairQueue.some((e) => e.severity === 'heavy' && e.turnsLeft === 4 && e.count === 8)
    && bStarted.airRepairQueue.some((e) => e.severity === 'heavy' && e.turnsLeft === 2 && e.count === 4));
  // 次ターン復帰見込み: 整備能力・部品・小破優先を反映し状態を変えない
  const bNext = { airbaseLv: 1, aluminum: 1, iron: 0, airUnits: {}, airRepairQueue: [
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 10, started: false },
    { key: 'zero_52', severity: 'heavy', turnsLeft: 1, count: 1, started: true }] };
  const nextAl2 = logiDR.airRepairNextTurnReturnCount(bNext);
  bNext.aluminum = 10;
  check('損傷修理監査: 次ターン復帰見込みは整備能力と部品で頭打ち',
    nextAl2 === 2 && logiDR.airRepairNextTurnReturnCount(bNext) === 3
    && bNext.aluminum === 10 && logiDR.airRepairQueueCount(bNext) === 11);
  // 艦上も同じ: 新規損傷の直後のターン開始では進まない
  const shipFreshDR = { name: '試験艦', classKey: 'akagi_cv', airUnits: {}, airSpareParts: { aluminum: 9, iron: 9 } };
  logiDR.enqueueAirRepairDamage(shipFreshDR, { zero_52: 4 }, 'ship', () => 0.01, { owner: 'JP' });
  const shipNextFreshDR = logiDR.shipAirRepairNextTurnReturnCount(shipFreshDR);
  logiDR.processShipAirRepairTurn([{ owner: 'JP', ships: [shipFreshDR] }], [], 'JP');
  const shipAfterFreshDR = (shipFreshDR.airUnits.zero_52 || 0);
  logiDR.processShipAirRepairTurn([{ owner: 'JP', ships: [shipFreshDR] }], [], 'JP');
  check('修理タイミング: 艦上小破も直後のターン開始では復帰せず次で全機復帰',
    shipNextFreshDR === 0 && shipAfterFreshDR === 0
    && shipFreshDR.airUnits.zero_52 === 4 && !shipFreshDR.airRepairQueue);
  // freshと非freshは正規化で混ざらない（旧セーブは刻印なし=従来どおり）
  const bFreshMix = { airUnits: {}, airRepairQueue: [
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 2, started: false, fresh: true },
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 3, started: false }] };
  logiDR.normalizeAirRepairQueue(bFreshMix);
  check('修理タイミング: fresh刻印は正規化で保持され非freshと集約されない',
    bFreshMix.airRepairQueue.length === 2
    && bFreshMix.airRepairQueue.some((e) => e.fresh === true && e.count === 2)
    && bFreshMix.airRepairQueue.some((e) => !e.fresh && e.count === 3));
  // 少数配備上限: 修理中機も納入済み保有として数える（台帳種付けでも）
  const worldDR = globalThis.SolomonStrategicWorld;
  const stLimited = { bases: [{ owner: 'JP', airUnits: { zero_52: 2 },
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 3, started: false }] }],
    fleets: [], airFlights: [] };
  check('損傷修理監査: 少数配備の保有数は修理中機を含む',
    worldDR.countLimitedHoldings(stLimited, 'JP', 'aircraft', 'zero_52') === 5
    && worldDR.countLimitedHoldings(stLimited, 'JP', 'aircraft', 'zero_52', false) === 5
    && worldDR.countLimitedHoldings(stLimited, 'US', 'aircraft', 'zero_52') === 0);
  // 作戦報告: 戦闘中に損傷してキューへ移った機を航空機喪失に数えない
  const reportDR = globalThis.SolomonTacticalTransition.buildBattleReport(
    { zoneName: '試験', fleetIds: [], baseIds: ['b1'] },
    { ships: {}, air: { 'base:b1': 10 }, fleetIds: [], baseIds: ['b1'] },
    { playerSide: 'JP', fleets: [], withdrawnFleets: [], airFlights: [],
      bases: [{ id: 'b1', airUnits: { zero_52: 6 },
        airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 4, started: false }] }] },
    [], {});
  check('損傷修理監査: 作戦報告は新規損傷機を喪失に数えない', reportDR.airLoss === 0);
  // 容量照合の配線: 空輸・供与納入・AI配備・艦隊貨物荷下ろし・表示が保有数基準
  const stockSrcDR = fs.readFileSync(path.join(root, 'game/strategic-stockpile.js'), 'utf8');
  const transSrcDR = fs.readFileSync(path.join(root, 'game/strategic-transport.js'), 'utf8');
  const aiSrcDR = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  const modalSrcDR = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const appSrcDR = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('損傷修理監査: 容量・表示は修理中機込みの保有数で照合',
    stockSrcDR.includes('logi.baseAirHeldCount?.(toBase)')
    && transSrcDR.includes('getLogi().baseAirHeldCount?.(dest)')
    && aiSrcDR.includes('global.SolomonLogistics?.baseAirHeldCount?.(b)')
    && logiSrcDR.includes('const curAir = baseAirHeldCount(base);')
    && modalSrcDR.includes('修理中含む')
    && appSrcDR.includes('api.airRepairNextTurnReturnCount(b)'));
} catch (e) { check('駐機機損傷・修理回帰', false, e.stack); }


// 修理部品供給（2026-12-27 部品供給監査）回帰
try {
  const logiPS = globalThis.SolomonLogistics;
  const tpPS = globalThis.SolomonStrategicTransport;
  const histPS = globalThis.SolomonHistorical;
  const aiPS = globalThis.SolomonStrategicAI;
  // 需要判定: 飛行場Lv2以上、または部品待ちキューありで目標在庫まで需要
  const needLv2 = logiPS.airRepairPartsNeed({ airbaseLv: 2, aluminum: 10, iron: 100 });
  const needLv1 = logiPS.airRepairPartsNeed({ airbaseLv: 1, aluminum: 0, iron: 0 });
  const needQueue = logiPS.airRepairPartsNeed({ airbaseLv: 1, aluminum: 0, iron: 0,
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: 2, started: false }] });
  check('部品供給: 需要判定は飛行場Lv2以上／部品待ちキューで目標60・40まで',
    logiPS.AIR_REPAIR_PARTS_TARGET.aluminum === 60 && logiPS.AIR_REPAIR_PARTS_TARGET.iron === 40
    && needLv2.eligible && needLv2.aluminum === 50 && needLv2.iron === 0
    && !needLv1.eligible && needLv1.aluminum === 0
    && needQueue.eligible && needQueue.aluminum === 60 && needQueue.iron === 40
    && needQueue.waiting === 2);
  // 警告ログ: 自軍・同盟のみ正確表示、敵は出さず、5ターンに1回へ間引く
  const mkWarnBase = (owner) => ({ owner, short: '試験飛行場', airbaseLv: 2,
    airUnits: {}, aluminum: 0, iron: 0,
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: 2, started: false }] });
  const ownWarn = mkWarnBase('JP'), allyWarn = mkWarnBase('MAN'), enemyWarn = mkWarnBase('US');
  const warnLogs = [];
  [10, 11, 14, 15].forEach((t) => {
    warnLogs.push(...logiPS.processAirRepairTurn([ownWarn, allyWarn, enemyWarn], 'JP', t));
  });
  const warnOnly = warnLogs.filter((l) => l.includes('航空機修理部品不足'));
  check('部品供給: 部品不足警告は自軍正確・同盟概況・5ターン間引きで敵情報を出さない',
    warnOnly.length === 4
    && warnOnly.filter((l) => l.includes('目標在庫アルミ60・鉄鋼40')).length === 2
    && warnOnly.filter((l) => l.includes('概況のみ')).length === 2,
    warnOnly.join(' / '));
  ownWarn.aluminum = 20; ownWarn.iron = 20;
  logiPS.processAirRepairTurn([ownWarn], 'JP', 16);
  check('部品供給: 部品が揃えば警告記録が消えて着手する',
    ownWarn.airRepairQueue[0].started === true && !('airRepairPartsWarnTurn' in ownWarn));
  // 鉄道自動配分: 軍需工場のない飛行場へ目標在庫まで流れ、超えて溜めない
  const stRailPS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histPS.ensureHistoricalSystems(stRailPS);
  const srcPS = stRailPS.bases.find((b) => b.id === 'tokyo');
  const dstPS = stRailPS.bases.find((b) => b.id === 'sendai');
  stRailPS.bases.forEach((b) => { b.owner = 'NEUTRAL'; b.aluminum = 0; b.iron = 0; delete b.airRepairQueue; });
  srcPS.owner = 'JP'; dstPS.owner = 'JP';
  srcPS.industry = { militaryFactory: 4, steelWorks: 2 };
  srcPS.aluminum = 200; srcPS.iron = 200;
  dstPS.industry = {}; dstPS.airbaseLv = 2; dstPS.isDockyard = false;
  tpPS.processRailwayNetworkDistribution(stRailPS);
  const railOnce = { alu: dstPS.aluminum, iron: dstPS.iron };
  tpPS.processRailwayNetworkDistribution(stRailPS);
  check('部品供給: 鉄道自動配分が飛行場へアルミ60・鉄鋼40まで運び過剰に溜めない',
    railOnce.alu === 60 && railOnce.iron === 40
    && dstPS.aluminum === 60 && dstPS.iron === 40 && srcPS.aluminum === 140,
    JSON.stringify({ railOnce, dstAlu: dstPS.aluminum, dstIron: dstPS.iron, srcAlu: srcPS.aluminum }));
  // 飛行場Lv1・キューなしは需要先にならず、部品待ちキューがあれば需要先になる
  dstPS.airbaseLv = 1; dstPS.aluminum = 0; dstPS.iron = 0;
  tpPS.processRailwayNetworkDistribution(stRailPS);
  const lv1NoQueue = dstPS.aluminum;
  dstPS.airRepairQueue = [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 1, started: false }];
  stRailPS.currentTurn += 10; // 鉄道容量はターン単位のため次ターン扱いにする
  tpPS.processRailwayNetworkDistribution(stRailPS);
  check('部品供給: Lv1はキューなしで需要なし・部品待ちで需要あり',
    lv1NoQueue === 0 && dstPS.aluminum > 0, `lv1=${lv1NoQueue} queue=${dstPS.aluminum}`);
  // 前線補給（海上・抽象船腹）: サイパンと真珠湾（tier1）へ小口配分
  const stFrontPS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histPS.ensureHistoricalSystems(stFrontPS);
  const saipanPS = stFrontPS.bases.find((b) => b.id === 'saipan');
  saipanPS.airbaseLv = 2; // 初期Lv1を前線飛行場として拡張済みの状態で測る
  saipanPS.aluminum = 0; saipanPS.iron = 0; saipanPS.airUnits = { zero_52: 12 };
  const pearlPS = stFrontPS.bases.find((b) => b.id === 'pearl_harbor');
  pearlPS.aluminum = 0; pearlPS.iron = 0;
  const jpFrontPS = histPS.frontlineSupplyPlan(stFrontPS, 'JP', 1000);
  const usFrontPS = histPS.frontlineSupplyPlan(stFrontPS, 'US', 1000);
  const saipanPlanPS = jpFrontPS.find((x) => x.baseId === 'saipan');
  const pearlPlanPS = usFrontPS.find((x) => x.baseId === 'pearl_harbor');
  check('部品供給: 前線補給がサイパン・真珠湾へ修理部品を小口配分し船腹を圧迫しない',
    saipanPlanPS && saipanPlanPS.aluminum > 0 && saipanPlanPS.aluminum <= 8
    && saipanPlanPS.iron > 0 && saipanPlanPS.iron <= 5
    && pearlPlanPS && pearlPlanPS.aluminum > 0
    && jpFrontPS.reduce((a, x) => a + x.ammo, 0) <= 1000
    && jpFrontPS.reduce((a, x) => a + x.food, 0) <= 1000
    && jpFrontPS.reduce((a, x) => a + (x.aluminum || 0), 0) <= 100
    && jpFrontPS.reduce((a, x) => a + (x.iron || 0), 0) <= 50,
    JSON.stringify({ saipanPlanPS, pearlPlanPS }));
  // AI需要判定と定期輸送品目
  const needBeforePS = aiPS.aiFrontPortNeed(stFrontPS, saipanPS);
  saipanPS.aluminum = 60; saipanPS.iron = 40;
  const needAfterPS = aiPS.aiFrontPortNeed(stFrontPS, saipanPS);
  saipanPS.aluminum = 0; saipanPS.iron = 0;
  saipanPS.airRepairQueue = [{ key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: 3, started: false }];
  const aiSrcPS = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('部品供給: AI輸送需要に修理部品が入り航路品目にもアルミを含む',
    needBeforePS > needAfterPS
    && aiPS.aiAirRepairMaterialNeed(stFrontPS, saipanPS) === 100
    && aiSrcPS.includes("outboundResources: ['aluminum', 'iron', 'ammo', 'food', 'cement']"),
    `need ${needAfterPS}->${needBeforePS}`);
  // 定期輸送の積載上限: 修理需要だけの拠点は目標の2倍まで、工場拠点は従来どおり
  const tokyoPS = stFrontPS.bases.find((b) => b.id === 'tokyo');
  check('部品供給: 定期輸送の部品積載は修理需要拠点で頭打ち・工場拠点は無制限',
    tpPS.repairPartsCapRoom(saipanPS, 'aluminum', 0, 60) === 120
    && tpPS.repairPartsCapRoom(tokyoPS, 'aluminum', 0, 60) === Infinity
    && tpPS.repairPartsCapRoom({ airbaseLv: 1, aluminum: 0, industry: {} }, 'aluminum', 0, 60) === Infinity);
  const wikiSrcPS = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('部品供給: wikiに目標在庫と自動輸送の需要先が明記される',
    wikiSrcPS.includes('目標在庫アルミ60・鉄鋼40')
    && wikiSrcPS.includes('軍需工場の有無によらず自動輸送の需要先'));
} catch (e) { check('修理部品供給回帰', false, e.stack); }


// 艦載機・空戦帰還機の損傷第2段階 案A2 2026-12-27 回帰
try {
  const logiCD = globalThis.SolomonLogistics;
  const airCD = globalThis.SolomonAircraft;
  const balCD = logiCD.CARRIER_AIR_REPAIR_BALANCE;
  check('艦載損傷: 案A2定数（撃破0.70p・損傷0.55p・小破60%・中破25%・廃棄15%・中破2ターン・アルミ2+鉄鋼1）',
    balCD.killShare === 0.70 && balCD.damageShare === 0.55 && balCD.lightShare === 0.60
    && balCD.heavyShare === 0.25 && balCD.scrapShare === 0.15
    && balCD.deckFireLightShare === 0.40 && balCD.deckFireHeavyShare === 0.35 && balCD.deckFireScrapShare === 0.25
    && balCD.lightTurns === 1 && balCD.heavyTurns === 2
    && balCD.heavyCost.aluminum === 2 && balCD.heavyCost.iron === 1
    && balCD.deckFire1.kill === 0.05 && balCD.deckFire1.damage === 0.10
    && balCD.deckFire2.kill === 0.12 && balCD.deckFire2.damage === 0.25);
  // 決定的分け方: 1機ごとの排他抽選（撃破帯→損傷帯→無事の順にロールを配る）
  let splitSeqCD = 0;
  const splitCD = logiCD.splitAirCombatLoss(48, 0.25,
    () => (splitSeqCD++ < 8 ? 0.01 : splitSeqCD <= 14 ? 0.20 : 0.99));
  check('艦載損傷: 48機p=25%は撃破8・損傷6（直後不可14・現行撃破12より全損減）',
    splitCD.killed === 8 && splitCD.damaged === 6, JSON.stringify(splitCD));
  let splitCountSeqCD = 0;
  const splitCountCD = logiCD.splitAirCombatLossCount(10, 24,
    () => (splitCountSeqCD++ < 7 ? 0.01 : splitCountSeqCD <= 12 ? 0.40 : 0.99));
  check('艦載損傷: 機数損失10は撃破7・損傷5へ分かれる',
    splitCountCD.killed === 7 && splitCountCD.damaged === 5, JSON.stringify(splitCountCD));
  // 監査2026-12-27: 少数編隊でも期待値が崩れない（排他抽選）
  let seedCD = 123456789;
  const rngCD = () => { seedCD = (seedCD * 1103515245 + 12345) % 2147483648; return seedCD / 2147483648; };
  let oneKilledCD = 0, oneDamagedCD = 0;
  for (let i = 0; i < 60000; i++) {
    const r = logiCD.splitAirCombatLoss(1, 0.6, rngCD);
    oneKilledCD += r.killed; oneDamagedCD += r.damaged;
  }
  check('艦載損傷監査: 1機p=0.6の期待値は撃破0.42・損傷0.33を保つ',
    Math.abs(oneKilledCD / 60000 - 0.42) < 0.012 && Math.abs(oneDamagedCD / 60000 - 0.33) < 0.012,
    `killed=${oneKilledCD / 60000} damaged=${oneDamagedCD / 60000}`);
  // 参加機数で頭打ち: 迎撃1機・損失判定1機では撃破+損傷は1機まで
  let partTotalCD = 0, partKilledCD = 0, partDamagedCD = 0;
  for (let i = 0; i < 60000; i++) {
    const r = logiCD.splitAirCombatLossCount(1, 12, rngCD, 1);
    partTotalCD += r.killed + r.damaged; partKilledCD += r.killed; partDamagedCD += r.damaged;
  }
  check('艦載損傷監査: 参加外の予備機まで損傷させない（1機参加は最大1機）',
    partTotalCD === 60000 && Math.abs(partKilledCD / 60000 - 0.70) < 0.012
    && Math.abs(partDamagedCD / 60000 - 0.30) < 0.012,
    `total=${partTotalCD} killed=${partKilledCD / 60000} damaged=${partDamagedCD / 60000}`);
  // 艦キュー・修理進行・予備部品
  const shipCD = { name: '試験空母', classKey: 'akagi_cv', airUnits: { zero_52: 10 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipCD);
  const capCD = globalThis.SolomonShips.shipAirCap(shipCD);
  check('艦載損傷: 同時修理枠は1+floor(搭載上限/24)・予備部品上限は搭載上限連動',
    capCD > 0 && logiCD.shipAirRepairCapacityOf(shipCD) === 1 + Math.floor(capCD / 24)
    && logiCD.shipAirSparePartsCap(shipCD).aluminum === Math.floor(capCD / 6)
    && logiCD.shipAirSparePartsCap(shipCD).iron === Math.floor(capCD / 12));
  // 小破は枠外で1ターン復帰、中破は枠・部品で2ターン
  shipCD.airRepairQueue = [
    { key: 'zero_52', severity: 'light', turnsLeft: 1, count: 5, started: false },
    { key: 'zero_52', severity: 'heavy', turnsLeft: 2, count: 3, started: false }];
  shipCD.airSpareParts = { aluminum: 6, iron: 3 };
  const fleetCD = { owner: 'JP', short: '試験艦隊', dockedBaseId: null, ships: [shipCD] };
  const logsCD1 = logiCD.processShipAirRepairTurn([fleetCD], [], 'JP', 2);
  check('艦載損傷: 軽5機は枠外で復帰・重は枠分だけ着手し部品消費',
    shipCD.airUnits.zero_52 === 15
    && logiCD.airRepairQueueCount(shipCD) === 3
    && shipCD.airSpareParts.aluminum === 6 - 2 * Math.min(3, logiCD.shipAirRepairCapacityOf(shipCD))
    && logsCD1.some((l) => l.includes('艦載機修理完了')));
  logiCD.processShipAirRepairTurn([fleetCD], [], 'JP', 3);
  check('艦載損傷: 中破は2ターン目に復帰しキューが消える',
    logiCD.airRepairQueueCount(shipCD) === 0 && !('airRepairQueue' in shipCD)
    && shipCD.airUnits.zero_52 === 18);
  // 部品不足では中破が着手待ち、入港補充で解消
  shipCD.airRepairQueue = [{ key: 'zero_52', severity: 'heavy', turnsLeft: 2, count: 1, started: false }];
  shipCD.airSpareParts = { aluminum: 0, iron: 0 };
  logiCD.processShipAirRepairTurn([fleetCD], [], 'JP', 4);
  const waitingCD = shipCD.airRepairQueue[0].started === false && shipCD.airRepairQueue[0].turnsLeft === 2;
  const portCD = { id: 'test_port', owner: 'JP', aluminum: 100, iron: 100 };
  fleetCD.dockedBaseId = 'test_port';
  logiCD.processShipAirRepairTurn([fleetCD], [portCD], 'JP', 5);
  check('艦載損傷: 部品不足は着手待ち・入港時に港在庫から自動補充して着手',
    waitingCD && shipCD.airRepairQueue[0].started === true
    && portCD.aluminum < 100 && portCD.iron < 100);
  fleetCD.dockedBaseId = null;
  // 甲板・格納被弾: ロール0.01=撃破帯、0.10=火災1段階の損傷帯（0.05〜0.15）
  const shipDeckCD = { name: '試験空母2', classKey: 'akagi_cv', airUnits: { zero_52: 20 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipDeckCD);
  let deckSeq = 0;
  const deckCD = logiCD.applyCarrierDeckDamage(shipDeckCD, 1, () => (deckSeq++ % 2 === 0 ? 0.01 : 0.10));
  check('艦載損傷: 格納火災1段階で艦内搭載機が撃破/損傷へ分かれ修理キューへ',
    deckCD.destroyed === 10 && deckCD.damaged === 10
    && shipDeckCD.airUnits.zero_52 === 0
    && logiCD.shipAirHeldCount(shipDeckCD) === 10);
  // 正規化: 中破ターンは2へ丸め、総量は搭載上限連動で頭打ち
  const shipNormCD = { name: '試験', classKey: 'akagi_cv', airUnits: {}, airRepairQueue: [
    { key: 'zero_52', severity: 'heavy', turnsLeft: 99, count: 3, started: true },
    { key: 'unknown_key', severity: 'light', turnsLeft: 1, count: 5 }] };
  logiCD.normalizeShipAirRepairQueue(shipNormCD);
  check('艦載損傷: 艦キュー正規化（重2ターン丸め・未知機種除去・started整合）',
    shipNormCD.airRepairQueue.length === 1
    && shipNormCD.airRepairQueue[0].turnsLeft === 2
    && shipNormCD.airRepairQueue[0].started === false
    && shipNormCD.airRepairQueue[0].count === 3);
  // 帰還配分: 損傷機は艦キューへ、保有基準で空きを数える
  const shipRetCD = { name: '試験空母3', classKey: 'akagi_cv', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipRetCD);
  const fleetRetCD = { owner: 'JP', short: '試験', type: 'CV', ships: [shipRetCD] };
  const dmgMapCD = { zero_52: 4 };
  const scrapOutCD = { scrapped: 0 };
  const landedCD = airCD.returnDamagedAirToSource('fleet', fleetRetCD, dmgMapCD, scrapOutCD);
  check('艦載損傷: 損傷帰還機は母艦修理キューへ着陸し保有に数える（廃棄分は保有から外れる）',
    landedCD === true && dmgMapCD.zero_52 === 0
    && logiCD.airRepairQueueCount(shipRetCD) + scrapOutCD.scrapped === 4
    && logiCD.shipAirHeldCount(shipRetCD) === logiCD.airRepairQueueCount(shipRetCD),
    JSON.stringify({ scrapOutCD, queue: shipRetCD.airRepairQueue }));
  // 監査2026-12-27: 小搭載艦でも中破1機分の予備部品を積める
  const smallShipCD = { name: '試験特設空母', classKey: 'yamashio_maru_cve', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(smallShipCD);
  const smallCapCD = logiCD.shipAirSparePartsCap(smallShipCD);
  smallShipCD.airRepairQueue = [{ key: 'zero_52', severity: 'heavy', turnsLeft: 2, count: 1, started: false }];
  smallShipCD.airSpareParts = { aluminum: 0, iron: 0 };
  const smallFleetCD = { owner: 'JP', short: '試験', dockedBaseId: 'test_port', ships: [smallShipCD] };
  const smallPortCD = { id: 'test_port', owner: 'NEUTRAL', accessOwner: 'JP', aluminum: 99, iron: 99 };
  logiCD.processShipAirRepairTurn([smallFleetCD], [smallPortCD], 'JP', 6);
  check('艦載損傷監査: 小搭載艦の予備部品下限と使用権港補充で中破が着手できる',
    smallCapCD.aluminum >= 2 && smallCapCD.iron >= 1
    && smallShipCD.airRepairQueue[0].started === true,
    JSON.stringify({ smallCapCD, queue: smallShipCD.airRepairQueue, parts: smallShipCD.airSpareParts }));
  // 甲板火災は区画ごとに繰り返さず、1→2は累計へ届く増分だけ
  const deckRepeatCD = { name: '試験空母4', classKey: 'akagi_cv', airUnits: { zero_52: 100 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(deckRepeatCD);
  const deckFirstCD = logiCD.applyCarrierDeckDamage(deckRepeatCD, 1, () => 0.99);
  const deckSecondHangarCD = logiCD.applyCarrierDeckDamage(deckRepeatCD, 1, () => 0.01);
  const deckStage2CD = logiCD.applyCarrierDeckDamage(deckRepeatCD, 2, () => 0.01);
  check('艦載損傷監査: 格納火災は艦単位で段階ごとに1回だけ判定する',
    deckFirstCD.destroyed === 0 && deckSecondHangarCD.destroyed === 0
    && deckStage2CD.destroyed === 100 && deckRepeatCD.airDeckFireStageApplied === 2,
    JSON.stringify({ deckFirstCD, deckSecondHangarCD, deckStage2CD }));
  // キュー投入上限・未知機種は rejected で返り、無言で消えない
  const queueCapShipCD = { name: '試験巡洋艦', classKey: 'kuma_cl', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(queueCapShipCD);
  const enqCapCD = logiCD.enqueueAirRepairDamage(queueCapShipCD, { alf_94: 30, unknown_key: 2 }, 'ship', () => 0.01);
  check('艦載損傷監査: キュー投入は搭載上限・機種を検証し超過分を返す',
    logiCD.airRepairQueueCount(queueCapShipCD) === 1 && enqCapCD.damaged === 1 && enqCapCD.rejected === 31,
    JSON.stringify(enqCapCD));
  // 次ターン復帰見込みは発着不能艦で0、部分欠落部品は満載補完
  const nextShipCD = { name: '試験空母5', classKey: 'akagi_cv', airUnits: {}, parts: [],
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 1, count: 1, started: true }] };
  globalThis.SolomonShips.ensureShipState(nextShipCD);
  const nextOkCD = logiCD.shipAirRepairNextTurnReturnCount(nextShipCD);
  nextShipCD.parts.forEach((part) => { if (part.type === 'hangar') { part.hp = 0; part.fire = 2; } });
  check('艦載損傷監査: 次ターン復帰見込みは発着不能艦で0になる',
    nextOkCD === 1 && logiCD.shipAirRepairNextTurnReturnCount(nextShipCD) === 0,
    `nextOk=${nextOkCD}`);
  // 飛行中損傷機の正規化（未知機種・巨大値・Infinity）
  const flightNormCD = { squadrons: { zero_52: 3, unknown_key: 9 },
    damagedSquadrons: { zero_52: Infinity, val_11: 2.9, unknown_key: 5 },
    launchedCount: 99999, returnedCount: -2 };
  logiCD.normalizeAirFlightCounts(flightNormCD);
  check('艦載損傷監査: 損傷帰還機もセーブ・戦術往復で正規化される',
    flightNormCD.squadrons.zero_52 === 3 && !flightNormCD.squadrons.unknown_key
    && !flightNormCD.damagedSquadrons.zero_52 && flightNormCD.damagedSquadrons.val_11 === 2
    && flightNormCD.launchedCount === 4000 && flightNormCD.returnedCount === 0,
    JSON.stringify(flightNormCD));
  // 廃棄枠（2026-12-28）: 艦キュー投入の内訳・甲板火災寄せ
  const shipScrapCD = { name: '試験空母6', classKey: 'akagi_cv', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipScrapCD);
  const rollsScrapCD = [0.10, 0.70, 0.90, 0.59, 0.84, 0.85];
  let rollIdxScrapCD = 0;
  const enqScrapCD = logiCD.enqueueAirRepairDamage(shipScrapCD, { zero_52: 6 }, 'ship',
    () => rollsScrapCD[rollIdxScrapCD++], { owner: 'JP' });
  check('廃棄枠: 艦上損傷は小破60%・中破25%・廃棄15%へ分かれ廃棄はキューへ入らない',
    enqScrapCD.minor === 2 && enqScrapCD.moderate === 2 && enqScrapCD.scrapped === 2
    && enqScrapCD.damaged === 4 && logiCD.airRepairQueueCount(shipScrapCD) === 4,
    JSON.stringify(enqScrapCD));
  const shipDeckScrapCD = { name: '試験空母7', classKey: 'akagi_cv', airUnits: { zero_52: 20 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipDeckScrapCD);
  let deckScrapSeqCD = 0;
  // 前半20ロールは全機損傷帯（0.10）、後半は小破0.10・中破0.50・廃棄0.90の循環
  const deckScrapCD = logiCD.applyCarrierDeckDamage(shipDeckScrapCD, 1,
    () => (deckScrapSeqCD++ < 20 ? 0.10 : [0.10, 0.50, 0.90][deckScrapSeqCD % 3]));
  check('廃棄枠: 甲板火災損傷は小破40%・中破35%・廃棄25%へ寄る',
    deckScrapCD.destroyed === 0 && deckScrapCD.damaged + deckScrapCD.scrapped === 20
    && deckScrapCD.scrapped >= 5 && deckScrapCD.minor >= 5 && deckScrapCD.moderate >= 5
    && logiCD.shipAirHeldCount(shipDeckScrapCD) === deckScrapCD.damaged,
    JSON.stringify(deckScrapCD));
  // 基地損傷廃棄枠（2026-12-28）: 基地帰還は小破60%／中破30%／廃棄10%
  const baseScrapCD = { owner: 'JP', airbaseLv: 3, airUnits: {}, aluminum: 99, iron: 99 };
  // 中破は修理ターン抽選でもう1ロール消費する
  const baseRollsCD = [0.10, 0.70, 0.50, 0.95, 0.59, 0.89, 0.50, 0.90];
  let baseRollIdxCD = 0;
  const enqBaseScrapCD = logiCD.enqueueAirRepairDamage(baseScrapCD, { zero_52: 6 }, 'base',
    () => baseRollsCD[baseRollIdxCD++], { owner: 'JP' });
  check('基地廃棄枠: 基地帰還損傷は小破60%・中破30%・廃棄10%へ分かれ廃棄はキューへ入らない',
    enqBaseScrapCD.minor === 2 && enqBaseScrapCD.moderate === 2 && enqBaseScrapCD.scrapped === 2
    && enqBaseScrapCD.damaged === 4 && logiCD.airRepairQueueCount(baseScrapCD) === 4,
    JSON.stringify(enqBaseScrapCD));
  // 駐機被害は小破50%／中破35%／廃棄15%: p=0.2で撃破帯0.13・損傷帯0.21、
  // ロール0.15は損傷、内訳ロール0.9は廃棄帯（>=0.85）
  const bParkedScrapCD = { owner: 'JP', short: '試験', airbaseLv: 2, airUnits: { zero_52: 10 }, aluminum: 99, iron: 99 };
  let parkedSeqCD = 0;
  const rParkedScrapCD = logiCD.applyParkedAirDamage(bParkedScrapCD, 0.2,
    () => (parkedSeqCD++ % 2 === 0 ? 0.15 : 0.9));
  check('基地廃棄枠: 駐機被害の廃棄機は保有から外れキューへ入らない',
    rParkedScrapCD.destroyed === 0 && rParkedScrapCD.damaged === 0 && rParkedScrapCD.scrapped === 10
    && bParkedScrapCD.airUnits.zero_52 === 0 && logiCD.baseAirHeldCount(bParkedScrapCD) === 0,
    JSON.stringify(rParkedScrapCD));
  // 内訳の期待値（基地帰還・駐機）
  let seedBaseCD = 123456789;
  const rngBaseCD = () => { seedBaseCD |= 0; seedBaseCD = (seedBaseCD + 0x6D2B79F5) | 0; let t = Math.imul(seedBaseCD ^ (seedBaseCD >>> 15), 1 | seedBaseCD); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const baseExpectCD = { owner: 'JP', airbaseLv: 3, airUnits: {}, aluminum: 99, iron: 99 };
  let bMinorCD = 0, bModerateCD = 0, bScrapCD = 0;
  for (let i = 0; i < 2000; i++) {
    delete baseExpectCD.airRepairQueue;
    const r = logiCD.enqueueAirRepairDamage(baseExpectCD, { zero_52: 10 }, 'base', rngBaseCD, { owner: 'JP' });
    bMinorCD += r.minor; bModerateCD += r.moderate; bScrapCD += r.scrapped;
  }
  check('基地廃棄枠: 基地帰還内訳の期待値は小破60%・中破30%・廃棄10%（永久損失約0.76pの前提）',
    Math.abs(bMinorCD / 20000 - 0.60) < 0.015 && Math.abs(bModerateCD / 20000 - 0.30) < 0.015
    && Math.abs(bScrapCD / 20000 - 0.10) < 0.015,
    `minor=${bMinorCD / 20000} moderate=${bModerateCD / 20000} scrap=${bScrapCD / 20000}`);
  let pDestroyedCD = 0, pMinorCD = 0, pModerateCD = 0, pScrapCD = 0, pBeforeCD = 0;
  for (let i = 0; i < 2000; i++) {
    const b = { owner: 'JP', short: '試験', airbaseLv: 3, airUnits: { zero_52: 24 }, aluminum: 99, iron: 99 };
    const r = logiCD.applyParkedAirDamage(b, 0.25, rngBaseCD);
    pDestroyedCD += r.destroyed; pMinorCD += r.minor; pModerateCD += r.moderate;
    pScrapCD += r.scrapped; pBeforeCD += r.parkedBefore;
  }
  // p=0.25: 撃破0.1625・小破0.13125・中破0.091875・廃棄0.039375（直後不可0.425・永久約0.202）
  check('基地廃棄枠: 駐機被害の期待値は撃破0.65p・損傷内訳小破50/中破35/廃棄15（直後不可1.70p不変）',
    Math.abs(pDestroyedCD / pBeforeCD - 0.1625) < 0.01
    && Math.abs(pMinorCD / pBeforeCD - 0.13125) < 0.01
    && Math.abs(pModerateCD / pBeforeCD - 0.091875) < 0.01
    && Math.abs(pScrapCD / pBeforeCD - 0.039375) < 0.01,
    `destroyed=${pDestroyedCD / pBeforeCD} minor=${pMinorCD / pBeforeCD} moderate=${pModerateCD / pBeforeCD} scrap=${pScrapCD / pBeforeCD}`);
  // 表示分け: 防御側プレイヤーは廃棄機数を正確表示、攻撃側は機数を漏らさない
  const airSrcBaseCD = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const shipsSrcBaseCD = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const wikiSrcBaseCD = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('基地廃棄枠: 駐機廃棄の表示分けとwiki明記（攻撃側へ廃棄機数を漏らさない）',
    airSrcBaseCD.includes('廃棄${scrappedPlanes}機（${scrappedDetail.join')
    && shipsSrcBaseCD.includes('廃棄${scrappedPlanes}機（${det(parkedDmg.scrappedByKey')
    && airSrcBaseCD.includes('damagedPlanes + scrappedPlanes + worsenedPlanes > 0')
    && wikiSrcBaseCD.includes('基地へ帰還した損傷機は小破（約6割、修理1ターン・アルミ1）・中破（約3割、修理2〜4ターン・アルミ3＋鉄鋼2）・廃棄（約1割')
    && wikiSrcBaseCD.includes('駐機被害は撃破と損傷に分かれます')
    && !wikiSrcBaseCD.includes('廃棄にはならず'));
  // 内訳の期待値（艦上・甲板火災）
  let seedScrapCD = 987654321;
  const rngScrapCD = () => { seedScrapCD = (seedScrapCD * 1103515245 + 12345) % 2147483648; return seedScrapCD / 2147483648; };
  const shipExpectCD = { name: '試験空母8', classKey: 'akagi_cv', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(shipExpectCD);
  let minorSumCD = 0, moderateSumCD = 0, scrapSumCD = 0;
  for (let i = 0; i < 2000; i++) {
    delete shipExpectCD.airRepairQueue;
    const r = logiCD.enqueueAirRepairDamage(shipExpectCD, { zero_52: 10 }, 'ship', rngScrapCD, { owner: 'JP' });
    minorSumCD += r.minor; moderateSumCD += r.moderate; scrapSumCD += r.scrapped;
  }
  check('廃棄枠: 艦上内訳の期待値は小破60%・中破25%・廃棄15%（永久損失約0.78pの前提）',
    Math.abs(minorSumCD / 20000 - 0.60) < 0.015 && Math.abs(moderateSumCD / 20000 - 0.25) < 0.015
    && Math.abs(scrapSumCD / 20000 - 0.15) < 0.015,
    `minor=${minorSumCD / 20000} moderate=${moderateSumCD / 20000} scrap=${scrapSumCD / 20000}`);
  // 監査2026-12-28: 廃棄調整は集約され上限で捨てられず、保存・復元できる
  logiCD.takePendingAirScrap();
  for (let i = 0; i < 501; i++) logiCD.recordAirScrap({ owner: 'JP' }, 1, 'JP');
  const exportedScrapCD = logiCD.exportPendingAirScrap();
  logiCD.importPendingAirScrap([]);
  const clearedScrapCD = logiCD.exportPendingAirScrap().length;
  logiCD.importPendingAirScrap(exportedScrapCD);
  const restoredScrapCD = logiCD.takePendingAirScrap();
  check('基地廃棄枠監査: 廃棄調整は集約・保存復元され別セーブへ持ち越さない',
    exportedScrapCD.length === 1 && exportedScrapCD[0].count === 501
    && clearedScrapCD === 0
    && restoredScrapCD.reduce((a, e) => a + e.count, 0) === 501,
    JSON.stringify(exportedScrapCD));
  // 駐機キュー上限到達時は損傷機を稼働機へ残し無言で消さない
  const bQueueFullCD = { owner: 'JP', short: '試験', airbaseLv: 2, airUnits: { zero_52: 10 },
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 2000, started: false }],
    aluminum: 99, iron: 99 };
  let qSeqCD = 0;
  const rQueueFullCD = logiCD.applyParkedAirDamage(bQueueFullCD, 0.2,
    () => (qSeqCD++ % 2 === 0 ? 0.15 : 0.10));
  check('基地廃棄枠監査: 駐機修理キュー満杯では損傷機が稼働機へ残る',
    rQueueFullCD.damaged === 0 && rQueueFullCD.scrapped === 0
    && bQueueFullCD.airUnits.zero_52 === 10
    && logiCD.airRepairQueueCount(bQueueFullCD) === 2000,
    JSON.stringify(rQueueFullCD));
  // 内訳定数の合計は1（廃棄は残余方式のため）
  const balScrapCD = logiCD.AIR_REPAIR_BALANCE, cbalCD = logiCD.CARRIER_AIR_REPAIR_BALANCE;
  check('基地廃棄枠監査: 小破・中破・廃棄の内訳合計は1',
    Math.abs(balScrapCD.lightShare + balScrapCD.heavyShare + balScrapCD.scrapShare - 1) < 1e-9
    && Math.abs(balScrapCD.parkedLightShare + balScrapCD.parkedHeavyShare + balScrapCD.parkedScrapShare - 1) < 1e-9
    && Math.abs(cbalCD.lightShare + cbalCD.heavyShare + cbalCD.scrapShare - 1) < 1e-9
    && Math.abs(cbalCD.deckFireLightShare + cbalCD.deckFireHeavyShare + cbalCD.deckFireScrapShare - 1) < 1e-9);
  logiCD.takePendingAirScrap();
  logiCD.enqueueAirRepairDamage({ owner: 'JP', airbaseLv: 3, airUnits: {} },
    { zero_52: 1 }, 'base', () => 0.95, { owner: 'JP' });
  // 廃棄分のペンディングは動員照合で消費され、搭乗員損失に数えない前提の記録になる
  const pendingScrapCD = logiCD.takePendingAirScrap();
  check('廃棄枠: 廃棄機は搭乗員基準調整用に記録される',
    pendingScrapCD.length > 0
    && pendingScrapCD.reduce((a, e) => a + e.count, 0) > 0
    && pendingScrapCD.some((e) => e.owner === 'JP'));
  // === 損傷・修理の残り12項目（2027-01-01） ===
  // 項目9: 飛行場Lv・部品枯渇で廃棄率に差（Lv3中央・合計1）
  const sharesLv3 = logiCD.baseScrapShares({ airbaseLv: 3, aluminum: 99, iron: 99 }, 0.5, 0.35, 0.15);
  const sharesLv1 = logiCD.baseScrapShares({ airbaseLv: 1, aluminum: 99, iron: 99 }, 0.5, 0.35, 0.15);
  const sharesLv5 = logiCD.baseScrapShares({ airbaseLv: 5, aluminum: 99, iron: 99 }, 0.5, 0.35, 0.15);
  const sharesDry = logiCD.baseScrapShares({ airbaseLv: 3, aluminum: 0, iron: 0 }, 0.5, 0.35, 0.15);
  check('残り項目9: 廃棄率はLv3で現行値・低Lvと部品枯渇で増え高Lvで減る',
    Math.abs(sharesLv3.scrap - 0.15) < 1e-9 && sharesLv1.scrap > sharesLv3.scrap
    && sharesLv5.scrap < sharesLv3.scrap && sharesDry.scrap > sharesLv3.scrap
    && Math.abs(sharesLv1.light + sharesLv1.heavy + sharesLv1.scrap - 1) < 1e-9);
  // 項目2: 修理中機は稼働機の4割の影響率（小破→中破→廃棄の悪化）
  const bQueueHit = { owner: 'JP', short: '試験', airbaseLv: 3, airUnits: {}, aluminum: 99, iron: 99,
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 2, started: false }] };
  // p=0.25: 稼働撃破帯0.1625・損傷帯0.2625。修理中は4割で撃破0.065・影響0.17。
  // ロール0.10は悪化帯（小破→中破、ターン抽選0.5で3ターン）
  let qHitSeq = 0;
  const rQueueHit = logiCD.applyParkedAirDamage(bQueueHit, 0.25,
    () => [0.10, 0.5, 0.99][qHitSeq++ % 3]);
  check('残り項目2: 修理中の小破は再攻撃で中破へ悪化し無事な機は残る',
    rQueueHit.queueWorsened === 1 && rQueueHit.queueDestroyed === 0
    && logiCD.airRepairQueueCount(bQueueHit) === 2
    && bQueueHit.airRepairQueue.some((e) => e.severity === 'heavy')
    && bQueueHit.airRepairQueue.some((e) => e.severity === 'light'));
  // 項目5・6: 港停泊・工作艦随伴で修理枠+1ずつ、予備部品補充は港規模で速度差
  const capShipR = { name: '試験空母R', classKey: 'akagi_cv', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(capShipR);
  const arShipR = { name: '試験工作艦', classKey: 'akashi_ar', airUnits: {}, parts: [] };
  globalThis.SolomonShips.ensureShipState(arShipR);
  const fleetR = { owner: 'JP', short: '試験', dockedBaseId: 'port_r', ships: [capShipR, arShipR] };
  const portR = { id: 'port_r', owner: 'JP', portLv: 3, aluminum: 99, iron: 99 };
  const bonusR = logiCD.shipAirRepairCapacityBonus(fleetR, [fleetR], portR);
  const bonusSeaR = logiCD.shipAirRepairCapacityBonus(
    { owner: 'JP', ships: [capShipR] }, [{ owner: 'JP', ships: [capShipR] }], null);
  capShipR.airSpareParts = { aluminum: 0, iron: 0 };
  const smallPortR = { id: 'port_small', owner: 'JP', portLv: 1, aluminum: 99, iron: 99 };
  const movedSmallR = logiCD.replenishShipAirSpareParts(capShipR, smallPortR);
  const capPartsR = logiCD.shipAirSparePartsCap(capShipR);
  capShipR.airSpareParts = { aluminum: 0, iron: 0 };
  const bigPortR = { id: 'port_big', owner: 'JP', portLv: 5, aluminum: 99, iron: 99 };
  const movedBigR = logiCD.replenishShipAirSpareParts(capShipR, bigPortR);
  check('残り項目5・6: 港+工作艦で修理枠+2・小港の部品補充は遅く大港は満載',
    bonusR === 2 && bonusSeaR === 0
    && logiCD.shipAirRepairCapacityOf(capShipR, bonusR) === logiCD.shipAirRepairCapacityOf(capShipR) + 2
    && movedSmallR.aluminum < capPartsR.aluminum && movedBigR.aluminum === capPartsR.aluminum);
  // 項目12・3: 同盟基地の他所有機は所有者を保持し、直れば所有者基地へ戻る。
  // 使用権・同盟を失えば所有者基地のキューへ退避する。
  const allyBaseR = { id: 'ally_r', owner: 'MAN', short: '同盟試験', airbaseLv: 3, airType: 'airfield',
    lat: 30, lon: 130, airUnits: {}, aluminum: 99, iron: 99 };
  const homeBaseR = { id: 'home_r', owner: 'JP', short: '自軍試験', airbaseLv: 3, airType: 'airfield',
    lat: 31, lon: 131, airUnits: {}, aluminum: 99, iron: 99 };
  const enqForeignR = logiCD.enqueueAirRepairDamage(allyBaseR, { zero_52: 1 }, 'base', () => 0.10, { owner: 'JP' });
  const foreignTaggedR = allyBaseR.airRepairQueue?.[0]?.owner === 'JP';
  logiCD.processAirRepairTurn([allyBaseR, homeBaseR], 'JP'); // fresh点検
  logiCD.processAirRepairTurn([allyBaseR, homeBaseR], 'JP'); // 小破完了→所有者基地へ
  check('残り項目12: 同盟基地の修理中機は元の所有者のまま直って所有者基地へ戻る',
    enqForeignR.damaged === 1 && foreignTaggedR
    && !(allyBaseR.airUnits.zero_52 > 0) && homeBaseR.airUnits.zero_52 === 1
    && logiCD.airRepairQueueCount(allyBaseR) === 0);
  const strandedBaseR = { id: 'stranded_r', owner: 'FR', short: '使用権試験', airbaseLv: 3, airType: 'airfield',
    lat: 13, lon: 100, airUnits: {}, aluminum: 99, iron: 99,
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: 1, started: false, owner: 'JP' }] };
  logiCD.processAirRepairTurn([strandedBaseR, homeBaseR], 'JP');
  check('残り項目3: 使用権・同盟を失った他所有機は所有者基地のキューへ退避する',
    logiCD.airRepairQueueCount(strandedBaseR) === 0
    && homeBaseR.airRepairQueue?.some((e) => e.key === 'zero_52' && !e.owner));
  // 項目10: 自軍甲板火災は正確値、敵は個別行を出さない（真値漏れなし）
  const rngStateBeforeDeckR = globalThis.SolomonRng.getState();
  globalThis.SolomonRng.setSeed(20270101);
  const deckShipR = { name: '試験空母D', classKey: 'akagi_cv', airUnits: { zero_52: 20 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(deckShipR);
  const hangarR = deckShipR.parts.find((pt) => pt.type === 'hangar');
  hangarR.armor = 0;
  deckShipR.parts = [hangarR];
  const friendlyLogsR = [];
  for (let i = 0; i < 60 && !friendlyLogsR.some((l) => l.includes('格納火災により')); i++) {
    hangarR.hp = 100; hangarR.fire = 0; hangarR.flood = 0;
    deckShipR.sunk = false; deckShipR.airUnits = { zero_52: 20 };
    delete deckShipR.airDeckFireStageApplied; delete deckShipR.airRepairQueue;
    friendlyLogsR.push(...globalThis.SolomonShips.applyHitToShip(deckShipR,
      { kind: 'bomb', penetration: 30, power: 20, reportFriendly: true }));
  }
  const enemyLogsR = globalThis.SolomonShips.applyHitToShip(deckShipR,
    { kind: 'bomb', penetration: 30, power: 60, reportFriendly: false });
  check('残り項目10: 自軍甲板火災は正確な内訳・敵は個別行なし',
    friendlyLogsR.some((l) => /格納火災により搭載機\d+機が炎上|格納火災により.*損傷\d+機/.test(l))
    && enemyLogsR.length === 0);
  globalThis.SolomonRng.setState(rngStateBeforeDeckR); // 後段テストの乱数列をずらさない
  // === 残り項目監査（2027-01-01）回帰 ===
  // fresh刻印でも同一ターンの次の攻撃では修理中機が判定を受ける
  const bFreshHit = { owner: 'JP', airbaseLv: 3, airUnits: {}, aluminum: 99, iron: 99,
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 3, started: false, fresh: true }] };
  const rFreshHit = logiCD.applyParkedAirDamage(bFreshHit, 0.38, () => 0);
  check('残り監査: fresh修理中機も再攻撃で判定を受ける（無敵にならない）',
    rFreshHit.queueDestroyed === 3 && logiCD.airRepairQueueCount(bFreshHit) === 0);
  // 改竄owner・不整合awaitingReturnは正規化で通常修理へ戻る
  const bTamper = { owner: 'MAN', airUnits: {},
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 4, count: 1, started: false, owner: 'ZZ', awaitingReturn: true },
      { key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: -2, started: false, owner: 'JP' },
      { key: 'zero_52', severity: 'heavy', turnsLeft: 3, count: 1, started: false, owner: 'JP', awaitingReturn: true }] };
  const qTamper = logiCD.normalizeAirRepairQueue(bTamper);
  check('残り監査: 改竄owner・不整合帰還待ち・負数は正規化で寄せる',
    qTamper.length === 2 && qTamper.every((e) => !e.awaitingReturn)
    && qTamper.some((e) => !e.owner) && qTamper.some((e) => e.owner === 'JP'));
  // 基地の次ターン復帰見込みは帰還待ちを数えない
  const bAwait = { owner: 'MAN', airbaseLv: 3, airUnits: {}, aluminum: 99, iron: 99,
    airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 1, count: 2, started: true, owner: 'JP', awaitingReturn: true }] };
  check('残り監査: 基地の復帰見込みは帰還待ち機を数えない',
    logiCD.airRepairNextTurnReturnCount(bAwait) === 0);
  // 艦上他所有機は機種所有者整合で消えない（セーブ読込経路）
  const shipForeign = { name: '試験艦F', classKey: 'akagi_cv', airUnits: {}, parts: [],
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 1, started: false, owner: 'JP' }] };
  globalThis.SolomonShips.ensureShipState(shipForeign);
  globalThis.SolomonAircraft.initShipAirUnits(shipForeign, 'US', false);
  check('残り監査: 同盟艦上の他所有修理機は所有者整合で消えない',
    logiCD.airRepairQueueCount(shipForeign) === 1
    && shipForeign.airRepairQueue[0].owner === 'JP');
  // 退避は処理順によらず同ターンに修理完了しない（fresh点検を保持）
  const homeEvac = { id: 'home_evac', owner: 'JP', short: '自軍', airbaseLv: 3, airType: 'airfield',
    lat: 31, lon: 131, airUnits: {}, aluminum: 99, iron: 99 };
  const frEvac = { id: 'fr_evac', owner: 'FR', short: '使用権', airbaseLv: 3, airType: 'airfield',
    lat: 13, lon: 100, airUnits: {}, aluminum: 99, iron: 99,
    airRepairQueue: [{ key: 'zero_52', severity: 'light', turnsLeft: 1, count: 1, started: false, fresh: true, owner: 'JP' }] };
  logiCD.processAirRepairTurn([frEvac, homeEvac], 'JP');
  check('残り監査: 退避機は同ターンに修理完了せずキューに残る',
    logiCD.airRepairQueueCount(homeEvac) === 1 && !(homeEvac.airUnits.zero_52 > 0));
  // 戦略スコア: 同盟艦上の他所有修理中機も半分評価、帰還待ちは満額
  const scoreStateR = { playerSide: 'JP', eraYear: 1935, bases: [], airFlights: [],
    fleets: [{ owner: 'MAN', ships: [{ name: '同盟艦', classKey: 'akagi_cv', airUnits: {},
      airRepairQueue: [{ key: 'zero_52', severity: 'heavy', turnsLeft: 2, count: 100, started: true, owner: 'JP' }] }] }] };
  const scoreRepairR = globalThis.SolomonHistorical.strategicScore(scoreStateR, 'JP');
  scoreStateR.fleets[0].ships[0].airRepairQueue[0].awaitingReturn = true;
  scoreStateR.fleets[0].ships[0].airRepairQueue[0].turnsLeft = 1;
  const scoreAwaitR = globalThis.SolomonHistorical.strategicScore(scoreStateR, 'JP');
  check('残り監査: 同盟艦上の他所有修理中機は半分評価・帰還待ちは満額',
    scoreRepairR.aircraft === 100 && scoreAwaitR.parts.military > scoreRepairR.parts.military);
  // 配線の存在確認（3経路・甲板・wiki・セーブ・戦術）
  const airSrcCD = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const standingSrcCD = fs.readFileSync(path.join(root, 'game/air-standing-orders.js'), 'utf8');
  const shipsSrcCD = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const wikiSrcCD = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const saveSrcCD = fs.readFileSync(path.join(root, 'game/strategic-save.js'), 'utf8');
  const tacSrcCD = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  const ecoSrcCD = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  check('艦載損傷: 直掩・防空・対空・甲板火災・修理進行・wiki・セーブ・戦術へ配線',
    airSrcCD.includes('splitAirCombatLoss') && airSrcCD.includes('damagedSquadrons')
    && standingSrcCD.includes('applyAirCombatDamageToSource')
    && shipsSrcCD.includes('applyCarrierDeckDamage')
    && ecoSrcCD.includes('processShipAirRepairTurn')
    && wikiSrcCD.includes('空戦・対空砲火の被害も撃破と損傷帰還に分かれます')
    && saveSrcCD.includes('normalizeShipAirRepairQueue')
    && saveSrcCD.includes('exportPendingAirScrap') && saveSrcCD.includes('importPendingAirScrap')
    && shipsSrcCD.includes('damagedPlanes + scrappedPlanes + worsenedPlanes > 0')
    && tacSrcCD.includes('shipAirHeld')
    && standingSrcCD.includes('participantMap')
    && saveSrcCD.includes('normalizeAirFlightCounts')
    && wikiSrcCD.includes('1〜5機まで')
    && wikiSrcCD.includes('小破') && wikiSrcCD.includes('廃棄')
    && !wikiSrcCD.includes('軽損傷') && !wikiSrcCD.includes('重損傷（修理'));
} catch (e) { check('艦載機損傷第2段階回帰', false, e.stack); }

// 索敵センサー軽量集計（summarizeFleetSensorStats）: 現行集計
// （summarizeFleetShips）との値・副作用の一致を、全初期艦隊×年代5点と
// 合成境界ケースで固定する。getFleetSensors の totalAsw 追加・旧API
// フォールバック、recon-combat の深々度判定がキャッシュ済みセンサーを
// 読むことも合わせて確認する。
try {
  const shipsSL = globalThis.SolomonShips;
  const logiSL = globalThis.SolomonLogistics;
  const fleetSL = (ships, extra = {}) => ({ owner: 'JP', type: 'TF', formation: 'double_column', ships, ...extra });
  const shipSL = (classKey, extra = {}) => {
    const sh = { name: '検証艦', classKey, mods: [], ...extra };
    shipsSL.ensureShipState(sh);
    return sh;
  };
  const mismatchSL = [];
  // 同じ艦隊を2つ作り、軽量集計と現行集計の値・副作用（艦隊種別/深度・
  // listDeg・区画数・装備・改装）を比べる。hasCombatShip は従来の別走査式と比べる。
  const compareSL = (label, makeFleet, faction = null, year = 1945) => {
    shipsSL.setEraYear(year);
    const fleetLight = makeFleet(), fleetFull = makeFleet();
    const expectedCombat = (fleetLight.ships || []).some((sh) => !sh.sunk
      && !['TP', 'SS'].includes(shipsSL.SHIP_CLASSES[sh.classKey]?.role || 'DD'));
    const light = shipsSL.summarizeFleetSensorStats(fleetLight, faction);
    const full = shipsSL.summarizeFleetShips(fleetFull, faction);
    const sideOf = (fl) => JSON.stringify({
      type: fl.type, subDepth: fl.subDepth, batteryMax: fl.batteryMax,
      ships: (fl.ships || []).map((sh) => [sh.listDeg, sh.parts?.length, sh.equipment, sh.mods, sh.refits])
    });
    if (Object.keys(light).length !== 4 || light.totalAsw !== full.totalAsw
      || light.maxSurfaceRadarNm !== full.maxSurfaceRadarNm
      || light.maxAirRadarNm !== full.maxAirRadarNm
      || light.hasCombatShip !== expectedCombat
      || sideOf(fleetLight) !== sideOf(fleetFull)) {
      mismatchSL.push(`${label}@${year}: light=${JSON.stringify(light)} full=${full.totalAsw}/${full.maxSurfaceRadarNm}/${full.maxAirRadarNm} combat=${expectedCombat}`);
    }
    return light;
  };
  // 全初期艦隊×年代5点（技術 shipAswMul と陣形補正 aswMul 込み）
  const factionSL = { techBonuses: { shipAswMul: 1.13 },
    doctrine: { formationBonuses: { ring: { aswMul: 1.07 }, line_ahead: { aswMul: 0.93 },
      double_column: { aswMul: 1.11 }, echelon: { aswMul: 0.87 }, dispersed: { aswMul: 1.03 } } } };
  for (const yearSL of [1935, 1939, 1942, 1944, 1945]) {
    for (const defSL of shipsSL.INITIAL_FLEET_DEFS) {
      compareSL(`初期艦隊${defSL.id}`, () => JSON.parse(JSON.stringify(defSL)), factionSL, yearSL);
    }
  }
  check('索敵センサー軽量集計: 全初期艦隊×年代5点で現行集計・副作用と一致',
    mismatchSL.length === 0, mismatchSL.slice(0, 5).join(' / '));
  // 艦橋/通信 hp境界と発電出力比境界（0.5ちょうどは稼働、未満は停止）
  const sensorShipSL = (bridgeHp = 100, commsHp = 100, gens = [{ hp: 100 }]) => shipSL('fletcher_dd', {
    parts: [{ id: 'brg', type: 'bridge', hp: bridgeHp, flood: 0 },
      { id: 'com', type: 'comms', hp: commsHp, flood: 0 },
      ...gens.map((g, i) => ({ id: `gen${i}`, type: 'generator', hp: g.hp ?? 100, flood: 0, submerged: Boolean(g.sub) }))]
  });
  const radarOfSL = (makeFleet, year = 1945) => compareSL('合成電探', makeFleet, null, year);
  check('索敵センサー軽量集計: 艦橋/通信hp40で停止・41で稼働',
    radarOfSL(() => fleetSL([sensorShipSL(40)])).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([sensorShipSL(41)])).maxSurfaceRadarNm === 20
    && radarOfSL(() => fleetSL([sensorShipSL(41)])).maxAirRadarNm === 50
    && radarOfSL(() => fleetSL([sensorShipSL(100, 40)])).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([sensorShipSL(100, 41)])).maxAirRadarNm === 50);
  check('索敵センサー軽量集計: 発電出力比0.5ちょうどは稼働・未満と水没停止は停止・発電区画なしは稼働',
    radarOfSL(() => fleetSL([sensorShipSL(100, 100, [{ hp: 100 }, { hp: 0 }])])).maxAirRadarNm === 50
    && radarOfSL(() => fleetSL([sensorShipSL(100, 100, [{ hp: 49 }])])).maxAirRadarNm === 50
    && radarOfSL(() => fleetSL([sensorShipSL(100, 100, [{ hp: 49 }, { hp: 0 }])])).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([sensorShipSL(100, 100, [{ hp: 100, sub: true }, { hp: 0 }])])).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([sensorShipSL(100, 100, [])])).maxAirRadarNm === 50);
  // 個別装備・年代ゲート・RADAR_NEVER・異常値・優先順位
  check('索敵センサー軽量集計: 個別装備は1940年から有効で艦級普及前でも効く（種別ごと）',
    radarOfSL(() => fleetSL([shipSL('shokaku_cv', { airRadarNm: 30 })]), 1939).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([shipSL('shokaku_cv', { airRadarNm: 30 })]), 1940).maxAirRadarNm === 30
    && radarOfSL(() => fleetSL([shipSL('shokaku_cv', { airRadarNm: 30 })]), 1942).maxSurfaceRadarNm === 0);
  check('索敵センサー軽量集計: 艦級年代ゲートと個別0の明示が艦級値を抑える',
    radarOfSL(() => fleetSL([shipSL('akizuki_dd')]), 1942).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([shipSL('akizuki_dd')]), 1943).maxAirRadarNm === 25
    && radarOfSL(() => fleetSL([shipSL('akizuki_dd', { airRadarNm: 0, surfaceRadarNm: 0 })]), 1944).maxAirRadarNm === 0);
  check('索敵センサー軽量集計: RADAR_NEVER艦級は個別装備でも電探なし',
    radarOfSL(() => fleetSL([shipSL('de_ruyter', { surfaceRadarNm: 40, airRadarNm: 50 })])).maxSurfaceRadarNm === 0
    && radarOfSL(() => fleetSL([shipSL('de_ruyter', { surfaceRadarNm: 40, airRadarNm: 50 })])).maxAirRadarNm === 0);
  const abnormalShipSL = () => {
    const sh = shipSL('fletcher_dd', { surfaceRadarNm: 99, airRadarNm: 99 });
    sh.equipment = { surfaceRadar: { rangeNm: '異常' }, airRadar: { rangeNm: NaN } };
    return sh;
  };
  const nullEquipShipSL = () => {
    const sh = shipSL('fletcher_dd');
    sh.equipment = { surfaceRadar: { rangeNm: null }, airRadar: null };
    sh.surfaceRadarNm = 17; sh.airRadarNm = 23;
    return sh;
  };
  const priorityShipSL = () => {
    const sh = shipSL('fletcher_dd', { surfaceRadarNm: 17, airRadarNm: 23 });
    sh.equipment = { surfaceRadar: { rangeNm: 33 }, airRadar: { rangeNm: 44 } };
    return sh;
  };
  check('索敵センサー軽量集計: 個別装備の優先順位（equipment ?? 艦値 ?? 艦級値）と異常値0',
    radarOfSL(() => fleetSL([abnormalShipSL()])).maxSurfaceRadarNm === 0
    && radarOfSL(() => fleetSL([abnormalShipSL()])).maxAirRadarNm === 0
    && radarOfSL(() => fleetSL([nullEquipShipSL()])).maxSurfaceRadarNm === 17
    && radarOfSL(() => fleetSL([nullEquipShipSL()])).maxAirRadarNm === 23
    && radarOfSL(() => fleetSL([priorityShipSL()])).maxSurfaceRadarNm === 33
    && radarOfSL(() => fleetSL([priorityShipSL()])).maxAirRadarNm === 44);
  // 未知艦級・改装デルタ・技術倍率の艦ごと丸め・陣形aswMul
  check('索敵センサー軽量集計: 未知艦級は基礎4＋改装デルタ・電探なし・戦闘艦扱い',
    (() => {
      const plain = compareSL('未知艦級', () => fleetSL([shipSL('unknown_sensor_class', { surfaceRadarNm: 99, airRadarNm: 99 })]));
      const modded = compareSL('未知艦級改装', () => fleetSL([shipSL('unknown_sensor_class', { mods: ['asw_upgrade', 'cv_flush_deck'] })]));
      const tech = compareSL('未知艦級技術', () => fleetSL([shipSL('unknown_sensor_class', { mods: ['asw_upgrade'] })]),
        { techBonuses: { shipAswMul: 1.13 } });
      return plain.totalAsw === 5 && plain.maxSurfaceRadarNm === 0 && plain.hasCombatShip === true
        && modded.totalAsw === 13 && tech.totalAsw === 13;
    })());
  // 改竄耐性: プロトタイプ名の classKey・formation を継承プロパティと誤認しない
  check('索敵センサー軽量集計: toString等のclassKey・formationは未知扱いでNaNにならない',
    ['toString', 'constructor', '__proto__'].every((ck) => {
      const r = compareSL(`プロトタイプ艦級${ck}`,
        () => fleetSL([shipSL(ck, { surfaceRadarNm: 99, airRadarNm: 99 })]));
      return r.totalAsw === 5 && r.maxSurfaceRadarNm === 0 && r.maxAirRadarNm === 0;
    })
    && compareSL('プロトタイプ陣形',
      () => fleetSL([shipSL('fletcher_dd')], { formation: 'toString' })).totalAsw === 16
    && shipSL('toString').parts.every((p) => Number.isFinite(p.armor) && p.armor >= 1));
  check('索敵センサー軽量集計: 対潜は改装デルタ・技術倍率（艦ごと丸め）・陣形aswMulを通る',
    compareSL('対潜改装', () => fleetSL([shipSL('fletcher_dd', { mods: ['asw_upgrade'] })])).totalAsw === 23
    && compareSL('対潜技術', () => fleetSL([shipSL('fletcher_dd')]), { techBonuses: { shipAswMul: 1.13 } }).totalAsw === 18
    && compareSL('陣形ring', () => fleetSL([shipSL('fletcher_dd')], { formation: 'ring' })).totalAsw === 15
    && compareSL('陣形dispersed', () => fleetSL([shipSL('fletcher_dd')], { formation: 'dispersed' })).totalAsw === 17);
  // 潜航・空艦隊・戦闘艦有無
  check('索敵センサー軽量集計: 潜航中は電探0で対潜は加算、浮上中は電探有効',
    (() => {
      const surface = compareSL('潜水艦浮上', () => fleetSL([shipSL('gato_ss')], { type: 'SS', subDepth: 'surface' }));
      const peri = compareSL('潜水艦潜望鏡', () => fleetSL([shipSL('gato_ss')], { type: 'SS', subDepth: 'periscope' }));
      const deepMixed = compareSL('深々度混成', () => fleetSL([shipSL('fletcher_dd'), shipSL('gato_ss')], { type: 'SS', subDepth: 'deep' }));
      const ddFirst = compareSL('駆逐先頭深々度指定', () => fleetSL([shipSL('fletcher_dd'), shipSL('gato_ss')], { subDepth: 'deep' }));
      return surface.maxSurfaceRadarNm === 18 && surface.maxAirRadarNm === 30 && surface.hasCombatShip === false
        && peri.maxSurfaceRadarNm === 0 && peri.maxAirRadarNm === 0
        && deepMixed.maxAirRadarNm === 0 && deepMixed.totalAsw === 16 && deepMixed.hasCombatShip === true
        && ddFirst.maxSurfaceRadarNm === 20;
    })());
  check('索敵センサー軽量集計: ensureSubmarineState副作用（種別・深度・電池の初期化）',
    (() => {
      shipsSL.setEraYear(1945);
      const fl = fleetSL([shipSL('gato_ss')], { type: undefined });
      const light = shipsSL.summarizeFleetSensorStats(fl);
      const emptySs = fleetSL([], { type: 'SS' });
      const emptyLight = shipsSL.summarizeFleetSensorStats(emptySs);
      return fl.type === 'SS' && fl.subDepth === 'periscope' && fl.batteryMax === 105
        && light.maxAirRadarNm === 0 && emptySs.subDepth === 'periscope'
        && emptyLight.totalAsw === 0 && emptyLight.hasCombatShip === false;
    })());
  check('索敵センサー軽量集計: 空艦隊・null・輸送船のみ・全滅は0で戦闘艦なし',
    (() => {
      const empty = compareSL('空艦隊', () => fleetSL([]));
      const tpOnly = compareSL('輸送船のみ', () => fleetSL([shipSL('tp_transport')]));
      const sunkMix = compareSL('撃沈駆逐＋輸送船', () => fleetSL([
        { ...shipSL('fletcher_dd'), sunk: true }, shipSL('tp_transport')]));
      const nullLight = shipsSL.summarizeFleetSensorStats(null);
      return empty.totalAsw === 0 && empty.hasCombatShip === false
        && tpOnly.hasCombatShip === false && sunkMix.hasCombatShip === false && sunkMix.totalAsw === 0
        && nullLight.totalAsw === 0 && nullLight.maxAirRadarNm === 0 && nullLight.hasCombatShip === false;
    })());
  // listDeg・ensureShipState の副作用
  const floodShipSL = (counterFloodCount = 0) => {
    const sh = shipSL('fletcher_dd', { parts: [
      { id: 'hull_s', type: 'hull', side: 'starboard', pos: 'mid', hp: 100, flood: 1 },
      { id: 'brg', type: 'bridge', hp: 100, flood: 0 },
      { id: 'gen', type: 'generator', hp: 100, flood: 0 }] });
    sh.listDeg = 999; sh.counterFloodCount = counterFloodCount;
    return sh;
  };
  check('索敵センサー軽量集計: listDeg副作用（浸水傾斜の再計算・反対舷注水）',
    (() => {
      shipsSL.setEraYear(1945);
      const fl = fleetSL([floodShipSL()]);
      shipsSL.summarizeFleetSensorStats(fl);
      const flCounter = fleetSL([floodShipSL(1)]);
      shipsSL.summarizeFleetSensorStats(flCounter);
      compareSL('浸水傾斜', () => fleetSL([floodShipSL()]));
      compareSL('浸水傾斜注水', () => fleetSL([floodShipSL(1)]));
      return fl.ships[0].listDeg === 25.2 && flCounter.ships[0].listDeg === 12;
    })());
  check('索敵センサー軽量集計: ensureShipState副作用（区画・装備・改装の初期化）',
    (() => {
      shipsSL.setEraYear(1945);
      const sh = { name: '未初期化艦', classKey: 'fletcher_dd', mods: 'asw_upgrade', surfaceRadarNm: 33 };
      const light = shipsSL.summarizeFleetSensorStats(fleetSL([sh]));
      return sh.parts.length > 0 && sh.equipment.surfaceRadar.rangeNm === 33
        && sh.refits.includes('asw_upgrade') && sh.listDeg === 0
        && light.maxSurfaceRadarNm === 33 && light.maxAirRadarNm === 50 && light.totalAsw === 23;
    })());
  check('索敵センサー軽量集計: 合成ケース全体で現行集計・副作用と一致',
    mismatchSL.length === 0, mismatchSL.slice(0, 5).join(' / '));
  // getFleetSensors: totalAsw 追加・技術電探ボーナスの戦闘艦条件・旧APIフォールバック
  shipsSL.setEraYear(1945);
  const techFactionSL = { techBonuses: { surfaceRadarBonusNm: 60, airRadarBonusNm: 70 } };
  const ddSensorsSL = logiSL.getFleetSensors(fleetSL([shipSL('fletcher_dd')]), 'day', techFactionSL);
  const tpSensorsSL = logiSL.getFleetSensors(fleetSL([shipSL('tp_transport')]), 'day', techFactionSL);
  const deepSensorsSL = logiSL.getFleetSensors(
    fleetSL([shipSL('fletcher_dd'), shipSL('gato_ss')], { type: 'SS', subDepth: 'deep' }), 'day', null);
  const surfaceSensorsSL = logiSL.getFleetSensors(
    fleetSL([shipSL('gato_ss')], { type: 'SS', subDepth: 'surface' }), 'day', null);
  check('索敵センサー軽量集計: getFleetSensorsがtotalAswを返し技術ボーナスは戦闘艦のみ',
    ddSensorsSL.totalAsw === 16 && ddSensorsSL.surfaceRadarNm === 60 && ddSensorsSL.airRadarNm === 70
    && tpSensorsSL.totalAsw === 0 && tpSensorsSL.surfaceRadarNm === 0 && tpSensorsSL.airRadarNm === 0
    && deepSensorsSL.totalAsw === 16 && deepSensorsSL.surfaceRadarNm === 0 && deepSensorsSL.sonarNm === 4
    && surfaceSensorsSL.totalAsw === 0 && surfaceSensorsSL.surfaceRadarNm === 18 && surfaceSensorsSL.airRadarNm === 30,
    JSON.stringify({ ddSensorsSL, tpSensorsSL, deepSensorsSL, surfaceSensorsSL }));
  check('索敵センサー軽量集計: 旧APIフォールバックでもgetFleetSensors結果が同じ',
    (() => {
      const saved = shipsSL.summarizeFleetSensorStats;
      try {
        shipsSL.summarizeFleetSensorStats = undefined;
        const ddOld = logiSL.getFleetSensors(fleetSL([shipSL('fletcher_dd')]), 'day', techFactionSL);
        const tpOld = logiSL.getFleetSensors(fleetSL([shipSL('tp_transport')]), 'day', techFactionSL);
        return JSON.stringify(ddOld) === JSON.stringify(ddSensorsSL)
          && JSON.stringify(tpOld) === JSON.stringify(tpSensorsSL);
      } finally { shipsSL.summarizeFleetSensorStats = saved; }
    })());
  const reconSrcSL = fs.readFileSync(path.join(root, 'game/recon-combat.js'), 'utf8');
  check('索敵センサー軽量集計: 深々度判定はキャッシュ済みfleetSensorsのtotalAswを読む',
    reconSrcSL.includes('fleetSensors(fl).totalAsw')
    && !reconSrcSL.includes('summarizeFleetShips?.(fl'));
  // 水上交戦のセンサーキャッシュも id でなく艦隊オブジェクトをキーにする
  // （id重複した別艦隊が先行艦隊の聴音・電探範囲を共有しない）
  check('索敵センサー軽量集計: 水上交戦センサーキャッシュは艦隊オブジェクトキー',
    reconSrcSL.includes('sensorCache.has(f)')
    && !reconSrcSL.includes('sensorCache.has(f.id)'));
  shipsSL.setEraYear(1945);
} catch (e) {
  globalThis.SolomonShips.setEraYear(1945);
  check('索敵センサー軽量集計回帰', false, e.stack);
}

};
