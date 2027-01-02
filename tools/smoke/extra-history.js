'use strict';
// スモークテスト分割: extra: 歴史考証・徴用輸送船・海路データ（tools/smoke/extra.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
console.log('[歴史考証] 2026-12-20 全体考証回帰');
try {
  const ships = globalThis.SolomonShips, air = globalThis.SolomonAircraft, ground = globalThis.SolomonGround;
  const tech = globalThis.SolomonTechTree, hist = globalThis.SolomonHistorical;
  const st1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseOf = (id) => st1935.bases.find((b) => b.id === id);
  const fleetShips = st1935.fleets.flatMap((f) => f.ships);
  check('歴史考証: 1935年初期編成に神川丸がおらず出雲は装甲巡洋艦',
    !fleetShips.some((sh) => sh.name === '神川丸')
    && fleetShips.find((sh) => sh.name === '出雲')?.classKey === 'armored_cruiser');
  check('歴史考証: 平海・千代田・シドニーの建造キューと豪州艦隊母港',
    st1935.buildQueue.find((q) => q.id === 'build_init_pinghai')?.daysLeft === 534
    && st1935.buildQueue.some((q) => q.shipName === '千代田' && q.daysLeft === 1460)
    && st1935.buildQueue.find((q) => q.id === 'build_init_sydney')?.baseId === 'sydney'
    && st1935.fleets.find((f) => f.id === 'au_1935_fleet')?.dockedBaseId === 'sydney');
  check('歴史考証: ウェーク/ミッドウェー/ビルマ飛行場と延安・資源産地',
    baseOf('wake').airbaseLv === 0 && baseOf('midway').airbaseLv === 0
    && ['lashio', 'myitkyina', 'mandalay', 'toungoo'].every((id) => baseOf(id).airbaseLv === 1)
    && (baseOf('yanan').industry.ammoFactory || 0) === 0
    && baseOf('haiphong').industry.coalMine === 1 && baseOf('adelaide').industry.ironMine === 1
    && !baseOf('kunming').name.includes('滇緬公路') && !baseOf('lashio').name.includes('滇緬公路'));
  check('歴史考証: 英潜水艦諸元と速力・タンカー・兵装文面',
    ['uk_porpoise_ss', 'uk_s_ss', 'uk_t_ss', 'uk_u_ss', 'uk_xe_midget'].every((k) => Number.isFinite(ships.SHIP_CLASSES[k].airCap) && ships.SHIP_CLASSES[k].buoyancy > 0)
    && ships.SHIP_CLASSES.takao_ca.maxKt === 34 && ships.SHIP_CLASSES.kuma_cl.maxKt === 36
    && ships.SHIP_CLASSES.lexington_cv.maxKt === 33 && ships.SHIP_CLASSES.t2_tanker_ao.maxKt === 16
    && ships.SHIP_CLASSES.ao_tl1.cruiseKt === 16
    && ships.SHIP_CLASSES.gridley_dd.armament.torp.includes('16門')
    && ships.SHIP_CLASSES.th_rattanakosin_gunboat.torpPower === 0);
  // 電探年代ゲート: 1935年は米巡洋艦も電探なし、1940年以降有効、日本は1943年から
  const mkShip = (classKey) => ships.ensureShipState({ name: 'test', classKey, mods: [] });
  ships.setEraYear(1935);
  const radar1935 = ships.getShipEffectiveStats(mkShip('neworleans_ca')).airRadarNm;
  ships.setEraYear(1941);
  const radar1941 = ships.getShipEffectiveStats(mkShip('neworleans_ca')).airRadarNm;
  const jpRadar1941 = ships.getShipEffectiveStats(mkShip('fuso_1944_bb')).airRadarNm;
  ships.setEraYear(1944);
  const jpRadar1944 = ships.getShipEffectiveStats(mkShip('fuso_1944_bb')).airRadarNm;
  ships.setEraYear(1945);
  check('歴史考証: 電探は年代ゲートで1935年に効かない',
    radar1935 === 0 && radar1941 > 0 && jpRadar1941 === 0 && jpRadar1944 > 0,
    `us1935=${radar1935} us1941=${radar1941} jp1941=${jpRadar1941} jp1944=${jpRadar1944}`);
  // 高雄型改装前は電探なし（諸元0）で、文面もソロモン投入時の電探装備を
  // うたわない。電探増備は1943年以降として明記する（艦影は1943年から描画）。
  check('歴史考証: 高雄型改装前の電探文面は1943年以降の増備として明記',
    ships.SHIP_CLASSES.takao_early_ca.airRadarNm === 0
    && ships.SHIP_CLASSES.takao_early_ca.surfaceRadarNm === 0
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('電探はなかった')
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('電探は1943年以降に増備')
    && !ships.SHIP_CLASSES.takao_early_ca.note.includes('機銃・電探の小規模な増備のみでソロモン')
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('ソロモン戦線投入時も電探はなかった')
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('電探は1943年以降に増備')
    && ships.SHIP_CLASSES.portland_ca.note.includes('レーダーの増設は1940年代に入ってから'));
  // 間宮の対空兵装（2026-12-24）: 1935年基礎は8cm高角砲2門級で対空3、
  // aa_defense（1938年〜+3）で6、aa_1944（1944年〜AF+5）を重ねて11。
  // 伊良湖は基礎8→aa_1944で13。間宮派生の迅鯨型・大鯨型・樫野型へ
  // 基礎値・改装候補・兵装文面が漏れないことも固定する。
  const aaWithMods = (classKey, mods) => ships.getShipEffectiveStats(
    ships.ensureShipState({ name: '検証艦', classKey, mods })).aa;
  check('歴史考証: 間宮の対空は1935年基礎3から段階改装で1944年11へ',
    ships.SHIP_CLASSES.mamiya_af.aa === 3
    && ships.SHIP_CLASSES.mamiya_af.build.minYear === 1935
    && JSON.stringify(ships.SHIP_CLASSES.mamiya_af.refitOptions) === '["aa_defense","aa_1944"]'
    && ships.SHIP_CLASSES.mamiya_af.armament.aaGun.includes('8cm単装高角砲×2門')
    && ships.SHIP_CLASSES.mamiya_af.armament.mg.includes('1944年時は三連装2基・連装2基・単装4挺')
    && aaWithMods('mamiya_af', []) === 3
    && aaWithMods('mamiya_af', ['aa_defense']) === 6
    && aaWithMods('mamiya_af', ['aa_defense', 'aa_1944']) === 11
    && ships.SHIP_CLASSES.irako_af.aa === 8
    && aaWithMods('irako_af', ['aa_1944']) === 13
    && ships.SHIP_CLASSES.irako_af.armament.mg.includes('1944年6月以降に25mm三連装機銃×3基を増設')
    && ships.SHIP_CLASSES.jingei_as.aa === 6
    && JSON.stringify(ships.SHIP_CLASSES.jingei_as.refitOptions) === '["aa_defense"]'
    && ships.SHIP_CLASSES.taigei_as.aa === 10
    && JSON.stringify(ships.SHIP_CLASSES.taigei_as.refitOptions) === '["aa_defense"]'
    && ships.SHIP_CLASSES.taigei_as.armament.mg.includes('毘式40mm連装機銃×2基')
    && ships.SHIP_CLASSES.kashino_af.aa === 5
    && ships.SHIP_CLASSES.kashino_af.refitOptions.length === 0
    && ships.SHIP_CLASSES.kashino_af.armament.main.includes('12cm単装高角砲×2門')
    && ships.SHIP_CLASSES.kashino_af.armament.mg.includes('13mm連装機銃×2基'));
  // 高速貨物船・沖島型の対空兵装（2026-12-24史実検証）: 高速貨物船は
  // 民間船で1935年は無武装、徴用武装化は1941年（同型山陽丸は特設運送船時
  // 12cm砲2門・25mm機銃2基2門・7.7mm機銃2基）。基礎対空2から
  // aa_defense（TP+3）で5へ。沖島は1936年竣工時13mm連装2基で25mm未装備
  // （1942年戦没）。特設巡洋艦から継承した対空10を基礎7へ戻し、
  // aa_defense（AMC+3）で10へ到達させる。土台の特設巡洋艦・津軽型は不変。
  check('歴史考証: 高速貨物船・沖島型の対空は基礎姿から段階改装で戦時姿へ',
    ships.SHIP_CLASSES.tp_high_speed_cargo.aa === 2
    && ships.SHIP_CLASSES.tp_high_speed_cargo.build.minYear === 1935
    && JSON.stringify(ships.SHIP_CLASSES.tp_high_speed_cargo.refitOptions) === '["aa_defense"]'
    && ships.SHIP_CLASSES.tp_high_speed_cargo.armament.mg.startsWith('13mm')
    && aaWithMods('tp_high_speed_cargo', []) === 2
    && aaWithMods('tp_high_speed_cargo', ['aa_defense']) === 5
    && ships.SHIP_CLASSES.minelayer_okijima.aa === 7
    && ships.SHIP_CLASSES.minelayer_okijima.build.minYear === 1936
    && JSON.stringify(ships.SHIP_CLASSES.minelayer_okijima.refitOptions) === '["aa_defense","asw_upgrade"]'
    && ships.SHIP_CLASSES.minelayer_okijima.armament.mg.startsWith('13mm連装機銃×2基')
    && ships.SHIP_CLASSES.minelayer_okijima.armament.mg.startsWith('13mm連装機銃×2基')
    && aaWithMods('minelayer_okijima', []) === 7
    && aaWithMods('minelayer_okijima', ['aa_defense']) === 10
    && ships.SHIP_CLASSES.minelayer_tsugaru.aa === 10);
  // 1939年以前解禁の日本補助艦 竣工時兵装切り分け（2026-12-24）:
  // 竣工時姿と一致する千歳型・伏見型・明石は文面の年代明記のみ。
  // 瑞穂型・日進型は派生上書きで竣工時兵装へ。特設砲艦・神州丸・
  // 神川丸級・特設巡洋艦は基礎対空を下げ汎用改装で戦時姿へ到達。
  // 鴻型は竣工時40mm機銃へ是正し aa_1944 を到達手段に加える。
  // 派生漏れ（秋津洲型・沖島型・津軽型・一等／二等輸送艦）も固定する。
  check('歴史考証: 日本補助艦の竣工時兵装切り分けと段階改装の到達値',
    ships.SHIP_CLASSES.chitose_cs.aa === 10
    && ships.SHIP_CLASSES.chitose_cs.armament.mg.includes('1938年竣工時')
    && ships.SHIP_CLASSES.mizuho_cs.aa === 12
    && ships.SHIP_CLASSES.mizuho_cs.armament.main.includes('12.7cm連装高角砲×3基')
    && ships.SHIP_CLASSES.mizuho_cs.armament.mg.includes('25mm連装機銃×10基(20挺)（1939年竣工時）')
    && aaWithMods('mizuho_cs', ['aa_1944']) === 19
    && ships.SHIP_CLASSES.nisshin_cs.aa === 11
    && ships.SHIP_CLASSES.nisshin_cs.armament.main.includes('14cm連装砲×3基')
    && ships.SHIP_CLASSES.nisshin_cs.armament.mg.includes('25mm三連装機銃×8基(24挺)（1942年竣工時）')
    && aaWithMods('nisshin_cs', ['aa_1944']) === 18
    && ships.SHIP_CLASSES.aux_gunboat.aa === 3
    && JSON.stringify(ships.SHIP_CLASSES.aux_gunboat.refitOptions) === '["aa_defense","asw_upgrade"]'
    && ships.SHIP_CLASSES.aux_gunboat.armament.mg.startsWith('13mm機銃')
    && aaWithMods('aux_gunboat', ['aa_defense']) === 5
    && ships.SHIP_CLASSES.fushimi_gunboat.aa === 5
    && ships.SHIP_CLASSES.fushimi_gunboat.armament.mg.includes('25mm連装機銃×1基(2挺)（1939年竣工時）')
    && ships.SHIP_CLASSES.lsv_shinshumaru.aa === 7
    && JSON.stringify(ships.SHIP_CLASSES.lsv_shinshumaru.refitOptions) === '["aa_defense","aa_1944"]'
    && ships.SHIP_CLASSES.lsv_shinshumaru.armament.mg.includes('1939年制式後に装備')
    && aaWithMods('lsv_shinshumaru', ['aa_defense']) === 10
    && aaWithMods('lsv_shinshumaru', ['aa_defense', 'aa_1944']) === 17
    && ships.SHIP_CLASSES.av_kamikawa.aa === 7
    && JSON.stringify(ships.SHIP_CLASSES.av_kamikawa.refitOptions) === '["aa_defense","aa_1944"]'
    && ships.SHIP_CLASSES.av_kamikawa.armament.mg.startsWith('九二式7.7mm機銃')
    && aaWithMods('av_kamikawa', ['aa_defense']) === 10
    && aaWithMods('av_kamikawa', ['aa_defense', 'aa_1944']) === 16
    && ships.SHIP_CLASSES.aux_cruiser.aa === 6
    && JSON.stringify(ships.SHIP_CLASSES.aux_cruiser.refitOptions) === '["aa_1943","asw_upgrade"]'
    && ships.SHIP_CLASSES.aux_cruiser.armament.main.includes('安式15cm単装砲×8門')
    && ships.SHIP_CLASSES.aux_cruiser.armament.aaGun === 'なし'
    && ships.SHIP_CLASSES.aux_cruiser.armament.mg.startsWith('13mm連装機銃×2基')
    && aaWithMods('aux_cruiser', ['aa_1943']) === 10
    && ships.SHIP_CLASSES.akashi_ar.aa === 10
    && ships.SHIP_CLASSES.akashi_ar.armament.mg.includes('1939年竣工時')
    && ships.SHIP_CLASSES.otori_tb.aa === 6
    && JSON.stringify(ships.SHIP_CLASSES.otori_tb.refitOptions) === '["aa_1944","asw_upgrade"]'
    && ships.SHIP_CLASSES.otori_tb.armament.mg.startsWith('毘式40mm単装機銃×1挺')
    && aaWithMods('otori_tb', ['aa_1944']) === 10
    && ships.SHIP_CLASSES.akitsushima_av.aa === 10
    && JSON.stringify(ships.SHIP_CLASSES.akitsushima_av.refitOptions) === '["aa_1944"]'
    && JSON.stringify(ships.SHIP_CLASSES.minelayer_okijima.refitOptions) === '["aa_defense","asw_upgrade"]'
    && JSON.stringify(ships.SHIP_CLASSES.minelayer_tsugaru.refitOptions) === '["aa_1944","asw_upgrade"]'
    && aaWithMods('minelayer_tsugaru', ['aa_1944']) === 17
    && ships.SHIP_CLASSES.minelayer_tsugaru.armament.mg.includes('25mm連装機銃×2基(4挺)（1941年竣工時')
    && ships.SHIP_CLASSES.akitsushima_av.armament.mg.includes('25mm連装機銃×2基(4挺)（1942年竣工時')
    && ships.SHIP_CLASSES.transport_no1.aa === 10
    && ships.SHIP_CLASSES.transport_no1.armament.main.includes('12.7cm連装高角砲×1基')
    && ships.SHIP_CLASSES.transport_no2.aa === 8
    && ships.SHIP_CLASSES.transport_no2.armament.main.includes('8cm単装高角砲×1門')
    // 同種検索の固定: 1939年以前解禁の日本補助艦で基礎機銃文面に
    // 25mm／20mmを含む艦級は、全て年代明記（竣工時・戦時増備・
    // 制式後・改装時・換装）を持つこと。
    && Object.values(ships.SHIP_CLASSES).every((cls) => {
      const auxRoles = ['CS', 'AV', 'AMC', 'AR', 'AS', 'AO', 'AF', 'LSV', 'PB', 'TP', 'APD'];
      if (cls.owner !== 'JP' || !auxRoles.includes(cls.role)) return true;
      if (!(cls.build?.minYear <= 1939)) return true;
      const mg = cls.armament?.mg || '';
      if (!/25mm|20mm/.test(mg)) return true;
      return /竣工時|戦時増備|制式後|改装時|換装/.test(mg);
    }));
  // 補助艦切り分け監査（2026-12-24）: 区画ラベルが基礎姿とずれていた
  // 3件（特設砲艦・神川丸級・鴻型）と秋津洲型の主砲ラベルを是正。
  // 神州丸の aa_defense 実効機銃文面は九八式20mmで表示する。
  check('バグチェック: 補助艦の区画ラベルは基礎姿と一致し神州丸は20mm表示',
    ships.SHIP_CLASSES.aux_gunboat.weaponLabels.sec_m === '艦首12cm単装砲・13mm機銃'
    && ships.SHIP_CLASSES.av_kamikawa.weaponLabels.sec_p === '12cm高角砲・7.7mm機銃'
    && ships.SHIP_CLASSES.otori_tb.weaponLabels.sec_m === '毘式40mm単装機銃'
    && ships.SHIP_CLASSES.akitsushima_av.weaponLabels.mg1 === '前部12.7cm連装高角砲'
    && ships.SHIP_CLASSES.akitsushima_av.weaponLabels.sec_p.includes('25mm機銃')
    && ships.getShipEffectiveStats(ships.ensureShipState(
      { name: '検証艦', classKey: 'lsv_shinshumaru', mods: ['aa_defense'] }))
      .armament.mg.includes('九八式20mm高射機関砲増設')
    && !ships.getShipEffectiveStats(ships.ensureShipState(
      { name: '検証艦', classKey: 'lsv_shinshumaru', mods: ['aa_defense'] }))
      .armament.mg.includes('25mm連装機銃増設')
    // 神州丸監査（2026-12-25）: aa_1944単独・併用でも陸軍特殊船の
    // 実効機銃文面は25mmでなく九八式20mm（あきつ丸・にぎつ丸も同種）。
    && [['lsv_shinshumaru', ['aa_1944']], ['lsv_shinshumaru', ['aa_defense', 'aa_1944']],
      ['lsv_akitsumaru', ['aa_1944']], ['lsv_nigitsumaru', ['aa_1944']]].every(([ck, mods]) => {
      const mg = ships.getShipEffectiveStats(ships.ensureShipState(
        { name: '検証艦', classKey: ck, mods })).armament.mg;
      return mg.includes('九八式20mm') && !mg.includes('25mm');
    }));
  // 千歳型軽空母化の到達可能性（2026-12-24補助艦監査）: 変換元が変換先の
  // 別名合算対象のため、千歳・千代田2隻保有（建造キュー含む）でも自艦分を
  // 戻して見積りが通ること。変換先4型の汎用改装吸収は実経路で固定する。
  {
    const econ = globalThis.SolomonStrategicEconomy;
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1944;
    st.factions.JP.unlockedTechs = [...(st.factions.JP.unlockedTechs || []), 'jp_25mm_aa_net'];
    const kure = st.bases.find((b) => b.id === 'kure');
    Object.assign(kure, { iron: 10000, cement: 10000, ammo: 10000, heavyOil: 10000 });
    const mk = (name, classKey, mods = []) => ({ name, classKey, sunk: false, mods, refits: [...mods], airUnits: {} });
    const chitose = mk('千歳', 'chitose_cs', ['aa_1944']);
    const maya = mk('摩耶', 'takao_early_ca', ['aa_defense']);
    const isuzu = mk('五十鈴', 'nagara_cl', ['aa_1944', 'asw_upgrade']);
    st.fleets.push({ id: 'aux_audit_f', name: '監査検証隊', short: '監査検証', owner: 'JP', type: 'CV',
      dockedBaseId: kure.id, lat: kure.lat, lon: kure.lon, ships: [chitose, maya, isuzu] });
    const qChitose = econ.quoteShipRefit(chitose, 'chitose_carrier_refit', kure, st, { ownerSide: 'JP' });
    const rChitose = econ.startShipRefit(chitose, 'chitose_carrier_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    if (chitose.refitJob) chitose.refitJob.daysLeft = 1;
    api.processStrategicTurn(st);
    st.eraYear = 1944;
    const rMaya = econ.startShipRefit(maya, 'maya_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    if (maya.refitJob) maya.refitJob.daysLeft = 1;
    api.processStrategicTurn(st);
    st.eraYear = 1944;
    const rIsuzu = econ.startShipRefit(isuzu, 'isuzu_aa_refit', kure, st, { waiveCost: true, ownerSide: 'JP' });
    if (isuzu.refitJob) isuzu.refitJob.daysLeft = 1;
    api.processStrategicTurn(st);
    check('バグチェック: 千歳型軽空母化は2隻保有でも施工でき変換先で汎用改装を吸収',
      qChitose.ok && rChitose.ok && rMaya.ok && rIsuzu.ok
      && chitose.classKey === 'chitose_cvl'
      && ships.getShipEffectiveStats(chitose).aa === 17
      && !(chitose.mods || []).includes('aa_1944')
      && maya.classKey === 'maya_aa_ca' && ships.getShipEffectiveStats(maya).aa === 30
      && isuzu.classKey === 'isuzu_aa_cl' && ships.getShipEffectiveStats(isuzu).aa === 28
      && !(isuzu.mods || []).includes('asw_upgrade'),
      JSON.stringify([qChitose, rChitose, rMaya, rIsuzu, chitose.classKey, maya.classKey, isuzu.classKey]));
  }
  // 変換型改装の候補漏れ（2026-12-24 間宮対空是正のバグチェック）:
  // 派生艦級が土台の変換候補を継承すると、艦級が変わらないまま
  // deltaだけ付く工事になる。登録時正規化で変換元以外の候補を落とし、
  // 全艦級で変換型候補は convertMap の変換元だけに限る。
  check('バグチェック: 変換型改装の候補は変換元艦級だけに付く',
    Object.entries(ships.SHIP_CLASSES).every(([key, cls]) => (cls.refitOptions || [])
      .every((rk) => !ships.REFIT_PRESETS[rk]?.convertMap
        || Boolean(ships.REFIT_PRESETS[rk].convertMap[key])))
    && !ships.SHIP_CLASSES.mizuho_cs.refitOptions.includes('chitose_carrier_refit')
    && !ships.SHIP_CLASSES.nisshin_cs.refitOptions.includes('chitose_carrier_refit')
    && ships.SHIP_CLASSES.chitose_cs.refitOptions.includes('chitose_carrier_refit')
    && ships.SHIP_CLASSES.maya_aa_ca.refitOptions.length === 0
    && ships.SHIP_CLASSES.isuzu_aa_cl.refitOptions.length === 0
    && ships.SHIP_CLASSES.takao_early_ca.refitOptions.includes('maya_aa_refit')
    && !ships.SHIP_CLASSES.takao_ca.refitOptions.includes('maya_aa_refit')
    && ships.SHIP_CLASSES.nagara_cl.refitOptions.includes('isuzu_aa_refit'));
  check('歴史考証: 上限（改装形態・試作・高速タンカー・千歳型別名）',
    world.LIMITED_UNIT_CAPS.ship.ise_hybrid_bb.total === 2
    && world.LIMITED_UNIT_CAPS.ship.chitose_cvl.total === 2
    && world.LIMITED_UNIT_CAPS.ship.ao_high_speed.total === 8
    && world.LIMITED_UNIT_CAPS.aircraft.a7m_reppu.mode === 'holding'
    && world.LIMITED_UNIT_CAPS.ground.th_bofors_40_aa.total === 1);
  check('歴史考証: 航空・陸上装備の解禁年と型式',
    air.AIRCRAFT_TYPES.kate_12.build.minYear === 1939
    && air.AIRCRAFT_TYPES.kikka_jet.airCombat <= 6
    && air.AIRCRAFT_TYPES.ki102_b.name.includes('甲型')
    && air.AIRCRAFT_TYPES.sb2c_helldiver.build.minYear === 1944
    && ground.GROUND_WEAPON_TYPES.type88_75mm_aa.build.minYear === 1935
    && ground.GROUND_WEAPON_TYPES.type99_105.name.includes('山砲')
    && !baseOf('nanjing').airUnits?.he66);
  const jpNode = (k) => tech.TECH_TREE_DEFS.JP.find((n) => n.key === k);
  const usNode = (k) => tech.TECH_TREE_DEFS.US.find((n) => n.key === k);
  const jpDoc = (k) => tech.DOCTRINE_TREE_DEFS.JP.find((n) => n.key === k);
  check('歴史考証: 技術・戦訓の無効効果と前提是正',
    jpDoc('jp_doc_sub_attrition').bonus.evasionMul > 1.04
    && jpNode('jp_nav_escort_kaibokan').effect.shipAswMul > 1.17
    && jpNode('jp_nav_escort_kaibokan').effect.unlockHulls.includes('ao_tl2')
    && jpNode('jp_nav_shinano_conv').prereq.includes('jp_yamato_design')
    && !jpNode('jp_nav_oxygen_torp').effect.shipAswMul
    && usNode('us_air_std_44').effect.airSurvivabilityMul > 1.08
    && !usNode('us_nuclear_sub_plan').effect.unlockUnits);
  const dipState = (y, m) => { const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(s2); s2.eraYear = y; s2.eraMonth = m; hist.processHistoricalSystems(s2, { year: y, month: m }, []); return s2; };
  check('歴史考証: 外交年代（独蘭1940年5月・仏休戦・ソ連援助は共同交戦でない）',
    hist.isWarPair('DE', 'NL', dipState(1939, 9)) === false
    && hist.isWarPair('DE', 'NL', dipState(1940, 5)) === true
    && hist.isWarPair('DE', 'FR', dipState(1940, 8)) === false
    && hist.isWarPair('SU', 'CCP', dipState(1938, 1)) === false
    && hist.isWarPair('SU', 'CN', dipState(1938, 1)) === false);
} catch (e) { check('歴史考証回帰', false, e.stack); }


// 小拠点・前線補給バランス（2026-12-20 優先度2）
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  const byId = (id) => st.bases.find((b) => b.id === id);
  // 無守備・無航空・非交戦の港1（コロンバンガラ）は前線補給の対象にならない
  const ukPlan = hist.frontlineSupplyPlan(st, 'UK', 1000);
  check('小拠点: 無人の港1は前線補給を受けず、需要のある拠点が受ける',
    !ukPlan.some((x) => x.baseId === 'kolombangara') && ukPlan.length > 0
    && ukPlan.every((x) => x.ammo <= x.throughput && x.food <= x.throughput),
    JSON.stringify(ukPlan));
  check('小拠点: 前線補給の配達総量がプールを超えない',
    ukPlan.reduce((a, x) => a + x.ammo, 0) <= 1000
    && ukPlan.reduce((a, x) => a + x.food, 0) <= 1000);
  // 交戦中の大拠点が、弾薬絶対量の少ない無人小拠点より優先される
  const sing = byId('singapore');
  sing.groundBattle = { active: true }; sing.ammo = 200; sing.food = 200;
  const ukPlan2 = hist.frontlineSupplyPlan(st, 'UK', 1000);
  const singPlan = ukPlan2.find((x) => x.baseId === 'singapore');
  check('小拠点: 交戦中の大拠点が最大シェアを受ける',
    Boolean(singPlan) && ukPlan2.every((x) => x.ammo <= singPlan.ammo),
    JSON.stringify(ukPlan2));
  // 港1の揚陸上限（65）を超えず、余りは他拠点へ再配分される
  const ishigaki = byId('ishigaki');
  ishigaki.ammo = 0; ishigaki.food = 0;
  const jpPlan = hist.frontlineSupplyPlan(st, 'JP', 1000);
  const ishiPlan = jpPlan.find((x) => x.baseId === 'ishigaki');
  check('小拠点: 港1の受取は揚陸上限以内で余りが再配分される',
    (!ishiPlan || (ishiPlan.ammo <= 65 && ishiPlan.food <= 65))
    && jpPlan.reduce((a, x) => a + x.ammo, 0) > 65,
    JSON.stringify(jpPlan));
  // AI輸送の需要判定: 無人小拠点は0、守備のある小拠点は正
  check('小拠点: AI輸送需要は無人0・守備あり正',
    ai.aiFrontPortNeed(st, byId('kolombangara')) === 0
    && ai.aiFrontPortNeed(st, byId('manokwari')) > 0);
  byId('kolombangara').groundUnits = [{ id: 'g_kolo', name: '守備隊', owner: 'UK', manpower: 800, equipment: {} }];
  check('小拠点: 守備を置くとAI輸送・前線補給の需要が生まれる',
    ai.aiFrontPortNeed(st, byId('kolombangara')) > 0
    && hist.frontlineSupplyPlan(st, 'UK', 1000).some((x) => x.baseId === 'kolombangara'));
  // 小規模拡張の費用・工期（Lv0→1 / 1→2 は抑え、Lv2→3 は従来）
  const adakAir = hist.baseExpansionQuote(st, byId('adak'), 'airfield');
  const koloAir = hist.baseExpansionQuote(st, byId('kolombangara'), 'airfield');
  const trukPort = hist.baseExpansionQuote(st, byId('truk'), 'port');
  check('小拠点: 小規模拡張は応急設営として費用・工期が抑えられる',
    adakAir.cost.cement === 140 && adakAir.cost.iron === 90 && adakAir.days <= 115
    && koloAir.cost.cement === 140 && trukPort.cost.cement === 460,
    JSON.stringify({ adakAir, koloAir, trukPort }));
  // AI自発の小拠点開発: 資材のある需要拠点へ拡張が着工される
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st2);
  st2.eraYear = 1942; st2.eraMonth = 6;
  const adak = st2.bases.find((b) => b.id === 'adak');
  adak.groundUnits = [{ id: 'g_adak', name: '守備隊', owner: 'US', manpower: 1000, equipment: {} }];
  adak.cement = 600; adak.iron = 600;
  for (let i = 0; i < 3; i++) { st2.currentTurn = i + 1; globalThis.SolomonStrategicAI.processStrategicAITurn(st2, []); }
  check('小拠点: AIが需要のある小拠点の拡張に自発着工する',
    (st2.facilityQueue || []).some((q) => q.owner === 'US' && q.kind === 'baseExpansion'),
    JSON.stringify((st2.facilityQueue || []).filter((q) => q.kind === 'baseExpansion')));
  // 拡張完了で備蓄上限が新しいLvへ即時追随する
  const adak2 = byId('adak');
  const ammoCapBefore = adak2.maxStock.ammo;
  hist.completeBaseExpansion(st, { expansionKind: 'airfield', label: '飛行場 Lv.1' }, adak2, [], 'JP');
  check('小拠点: 拡張完了で備蓄上限が追随する',
    adak2.airbaseLv === 1 && adak2.maxStock.ammo > ammoCapBefore,
    JSON.stringify({ before: ammoCapBefore, after: adak2.maxStock.ammo }));

  // --- バグチェック回帰（2026-12-20） ---
  const mkBase = (id, over = {}) => ({ id, owner: 'UK', portLv: 1, tier: 3, isPort: true,
    groundUnits: [{ owner: 'UK', manpower: 1000 }], airUnits: {},
    ammo: 0, food: 0, maxStock: { ammo: 1000, food: 1000 }, ...over });
  // 交戦拠点が大不足の非交戦拠点に選出枠から押し出されない
  const battleBases = Array.from({ length: 8 }, (_, i) => mkBase(`battle_${i}`,
    { groundUnits: [], groundBattle: { active: true }, ammo: 476, food: 1000 }));
  const battlePlan = hist.frontlineSupplyPlan(
    { bases: [...battleBases, mkBase('big_rear', { groundUnits: [{ owner: 'UK', manpower: 10000 }] })], facilityQueue: [] },
    'UK', 1000);
  check('小拠点監査: 交戦拠点が選出枠から押し出されない',
    battleBases.every((b) => battlePlan.some((x) => x.baseId === b.id)),
    JSON.stringify(battlePlan));
  // 片品目のプールが選出枠の都合で丸ごと未使用にならない
  const foodBases = Array.from({ length: 8 }, (_, i) => mkBase(`food_${i}`, { ammo: 1000, food: 0 }));
  const itemPlan = hist.frontlineSupplyPlan(
    { bases: [...foodBases, mkBase('ammo_only', { ammo: 0, food: 1000 })], facilityQueue: [] }, 'UK', 1000);
  check('小拠点監査: 品目別プールが未使用にならない',
    itemPlan.some((x) => x.baseId === 'ammo_only' && x.ammo > 0)
    && itemPlan.reduce((a, x) => a + x.ammo, 0) <= 1000
    && itemPlan.reduce((a, x) => a + x.food, 0) <= 1000,
    JSON.stringify(itemPlan));
  // 壊れた入力・敵部隊のみ・重複拠点で壊れない
  check('小拠点監査: 壊れたプール・非配列・敵部隊のみは配達なし',
    hist.frontlineSupplyPlan({ bases: [mkBase('a')], facilityQueue: [] }, 'UK', 'abc').length === 0
    && hist.frontlineSupplyPlan({ bases: {}, facilityQueue: {} }, 'UK', 100).length === 0
    && hist.frontlineSupplyPlan({ bases: [mkBase('enemy_only',
      { groundUnits: [{ owner: 'JP', manpower: 5000 }] })], facilityQueue: [] }, 'UK', 100).length === 0);
  const dupPlan = hist.frontlineSupplyPlan(
    { bases: [mkBase('dup'), mkBase('dup')], facilityQueue: [] }, 'UK', 1000);
  check('小拠点監査: 重複拠点で揚陸上限が二重にならない',
    dupPlan.length === 1 && dupPlan[0].ammo <= 65 && dupPlan[0].food <= 65,
    JSON.stringify(dupPlan));
  // AI需要: 敵・行軍中・他陣営工事は数えない
  const kolo = byId('kolombangara');
  kolo.groundUnits = [{ owner: 'JP', manpower: 2000 }, { owner: 'UK', manpower: 2000, marching: true }];
  check('小拠点監査: AI需要は敵・行軍中部隊を数えない', ai.aiFrontPortNeed(st, kolo) === 0);
  // AI輸送: 需要の大きい小拠点への新規航路が既存航路の増強より優先され、復路で糧食を持ち帰らない
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st3);
  const sf3 = st3.bases.find((b) => b.id === 'san_francisco');
  const adak3 = st3.bases.find((b) => b.id === 'adak');
  adak3.groundUnits = [{ id: 'g_adak3', name: '守備隊', owner: 'US', manpower: 1000, equipment: {} }];
  adak3.ammo = 0; adak3.food = 0; adak3.cement = 0; adak3.iron = 0;
  for (let i = 1; i <= 6; i++) {
    st3.fleets.push({ id: `us_audit_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
      type: 'TP', formation: 'double_column', lat: sf3.lat, lon: sf3.lon, dockedBaseId: sf3.id,
      speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
      maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
  }
  const tp3 = globalThis.SolomonStrategicTransport;
  tp3.createConvoyRouteForShip(st3, { fleetId: 'us_audit_tp_1', shipName: '米輸送船1号',
    fromBaseId: 'san_francisco', toBaseId: 'pearl_harbor',
    outboundResources: ['ammo', 'food'], returnResources: [], oneWay: false });
  ai.runAiTransportAssignment(st3, 'US', false);
  const adakRoute = (st3.autoConvoys || []).find((ac) => ac.owner === 'US' && ac.toBaseId === 'adak');
  check('小拠点監査: 小拠点新規航路が増強より優先され復路で糧食を持ち帰らない',
    Boolean(adakRoute) && !(adakRoute.returnResources || []).includes('food'),
    JSON.stringify((st3.autoConvoys || []).map((ac) => [ac.fromBaseId, ac.toBaseId, ac.returnResources])));
  // 拡張完了が目標Lvを超えない
  const kolo2 = byId('kolombangara');
  const portBefore = kolo2.portLv;
  hist.completeBaseExpansion(st, { expansionKind: 'port', label: '港湾 Lv.1', targetLv: portBefore }, kolo2, [], 'JP');
  check('小拠点監査: 拡張完了が目標Lvを超えない', kolo2.portLv === portBefore);
} catch (e) { check('小拠点・前線補給回帰', false, e.stack); }


// 国別徴用輸送船（2026-12-20）: 全陣営転換・船腹勘定・AI確保・旧セーブ移行
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 日本初期貨物船腹は特設輸送船5隻分（30,000トン）を差し引いた387万トン
  check('徴用: 日本初期船腹は特設輸送船5隻分を差し引く',
    st.historical.shipping.JP.cargo === 3870000, String(st.historical.shipping.JP.cargo));
  // 移行は冪等（再実行で二重に引かない）
  hist.ensureHistoricalSystems(st);
  check('徴用: 船腹勘定移行は冪等', st.historical.shipping.JP.cargo === 3870000);
  // 輸送船を建造できない陣営（蘭）でも徴用できる。蘭印船は5,000トン
  const batavia = st.bases.find((b) => b.owner === 'NL' && (b.portLv || 0) >= 2 && !b.riverPort);
  const nlBefore = st.historical.shipping.NL.cargo;
  const r1 = api.startRequisitionedTransport(st, batavia, 'NL');
  check('徴用: 蘭でも転換でき国別艦級で船腹が5,000トン減る',
    r1.ok && r1.job.classKey === 'nl_requisitioned_tp'
    && st.historical.shipping.NL.cargo === nlBefore - 5000, r1.reason || '');
  // 取消で船腹は全額戻る
  const c1 = api.cancelRequisitionedTransport(st, r1.job.id, 'NL');
  check('徴用: 取消で船腹が全額戻る',
    c1.ok && c1.tonnageBack === 5000 && st.historical.shipping.NL.cargo === nlBefore);
  // 港湾Lv1・同盟国港・船腹不足では不可
  const kolo = st.bases.find((b) => b.id === 'kolombangara');
  check('徴用: 港湾Lv1では不可', !api.startRequisitionedTransport(st, kolo, 'UK').ok);
  check('徴用: 同盟国港では不可（同盟国が担当）',
    !api.startRequisitionedTransport(st, batavia, 'JP').ok);
  const stPoor = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPoor);
  stPoor.historical.shipping.TH.cargo = 2000;
  const bangkok = stPoor.bases.find((b) => b.owner === 'TH' && (b.portLv || 0) >= 2 && !b.riverPort);
  check('徴用: 船腹不足では不可',
    !api.startRequisitionedTransport(stPoor, bangkok, 'TH').ok
    && stPoor.historical.shipping.TH.cargo === 2000);
  // 日本の特設輸送船建造でも船腹から引き、取消で戻る（二重計上解消）
  const stJp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stJp);
  const jpDock = stJp.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4);
  const jpBefore = stJp.historical.shipping.JP.cargo;
  const rJp = api.startShipConstruction(stJp, jpDock, 'tp_transport', '', 'JP');
  check('徴用: 特設輸送船建造で船腹から6,000トン引く',
    rJp.ok && stJp.historical.shipping.JP.cargo === jpBefore - 6000
    && rJp.job.paidShippingTonnage === 6000, rJp.reason || '');
  const cJp = api.cancelShipConstruction(stJp, rJp.job.id, 'JP');
  check('徴用: 特設輸送船建造取消で船腹が戻る',
    cJp.ok && stJp.historical.shipping.JP.cargo === jpBefore);
  // 高速タンカー（川崎型）も徴用船のためタンカー船腹から引く
  const tankerBefore = stJp.historical.shipping.JP.tanker;
  const rAo = api.startShipConstruction(stJp, jpDock, 'ao_high_speed', '', 'JP');
  check('徴用: 高速タンカー建造でタンカー船腹から10,000トン引く',
    rAo.ok && stJp.historical.shipping.JP.tanker === tankerBefore - 10000, rAo.reason || '');
  api.cancelShipConstruction(stJp, rAo.job.id, 'JP');
  check('徴用: 高速タンカー建造取消でタンカー船腹が戻る',
    stJp.historical.shipping.JP.tanker === tankerBefore);
  // AIが輸送船ゼロの陣営で徴用により確保する（蘭・タイ・満州国・豪州）
  const stAi = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAi);
  const started = ['NL', 'TH', 'MAN', 'AU'].map((side) => ai.runAiRequisition(stAi, side, true));
  check('徴用: AIが輸送船ゼロ陣営で国別艦級の徴用を開始する',
    started.every((n) => n >= 1)
    && stAi.buildQueue.filter((q) => q.kind === 'requisition').length >= 4
    && stAi.buildQueue.filter((q) => q.kind === 'requisition')
      .every((q) => q.classKey === hist.requisitionedTransportSpec(q.owner)?.classKey),
    JSON.stringify(started));
  // 艤装完了で港待機の単艦輸送船団として就役する
  const stDone = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stDone);
  const bkk = stDone.bases.find((b) => b.owner === 'TH' && (b.portLv || 0) >= 2 && !b.riverPort);
  const rDone = api.startRequisitionedTransport(stDone, bkk, 'TH');
  rDone.job.daysLeft = 1;
  api.processStrategicTurn(stDone);
  const commissioned = stDone.fleets.some((f) => f.owner === 'TH' && f.dockedBaseId === bkk.id
    && (f.ships || []).some((sh) => sh.classKey === 'th_requisitioned_tp' && !sh.sunk));
  check('徴用: 艤装完了で港待機輸送船として就役する', commissioned);
  // 旧セーブ移行: 旗が無く特設輸送船を持つ状態から一度だけ差し引く
  const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stOld);
  delete stOld.historical.requisitionAccountingV1;
  stOld.historical.shipping.JP.cargo = 3900000;
  hist.ensureHistoricalSystems(stOld);
  const once = stOld.historical.shipping.JP.cargo;
  hist.ensureHistoricalSystems(stOld);
  check('徴用: 旧セーブ移行は一度だけ差し引く',
    once === 3870000 && stOld.historical.shipping.JP.cargo === 3870000, String(once));
  // 国別艦級は建造カタログに入らず、各陣営の図鑑・識別図譜対象になる
  const catalogKeys = (world.getAvailableBuildCatalog(st, 'JP') || []).map((c) => c.classKey);
  const shipApiReq = globalThis.SolomonShips;
  const reqDefs = shipApiReq.REQUISITIONED_TRANSPORT_DEFS;
  const reqClasses = Object.entries(reqDefs).map(([side, def]) => [side, def, shipApiReq.SHIP_CLASSES[def.classKey]]);
  check('徴用: 国別13艦級が新造カタログ外・所有陣営と転換条件が一致する',
    reqClasses.length === 13 && !shipApiReq.SHIP_CLASSES.requisitioned_tp
    && reqClasses.every(([side, def, cls]) => cls && cls.owner === side
      && JSON.stringify(cls.owners) === JSON.stringify([side]) && cls.role === 'TP'
      && cls.catalogYear === 1935 && !cls.build && !catalogKeys.includes(def.classKey)
      && hist.requisitionedTransportSpec(side)?.classKey === def.classKey
      && hist.requisitionedClassTonnage(def.classKey) === def.tonnage
      && cls.requisition.tonnage === def.tonnage && cls.requisition.days === def.days));
  // 戦時標準船との序列: 徴用船は積載12以下・対空1以下・揚陸艇2以下に抑える
  const liberty = shipApiReq.SHIP_CLASSES.liberty_tp;
  const victory = shipApiReq.SHIP_CLASSES.victory_tp;
  const t2 = shipApiReq.SHIP_CLASSES.t2_tanker_ao;
  const jpReq = shipApiReq.SHIP_CLASSES.jp_requisitioned_tp;
  const jpSpecial = shipApiReq.SHIP_CLASSES.tp_transport;
  check('徴用: 戦時標準船・特設輸送船との序列が逆転しない',
    reqClasses.every(([, , cls]) => cls.cargo <= 12 && cls.aa <= 1
      && cls.landingCraftCap <= 2 && cls.buoyancy <= 35
      && cls.cruiseKt <= 11 && cls.maxKt <= 14)
    && jpReq.cargo < jpSpecial.cargo && jpReq.aa < jpSpecial.aa
    && jpReq.buoyancy < jpSpecial.buoyancy && jpReq.cruiseKt < jpSpecial.cruiseKt
    && reqClasses.every(([, , cls]) => cls.cargo < liberty.cargo && cls.aa < liberty.aa
      && cls.landingCraftCap < liberty.landingCraftCap && cls.cargo < victory.cargo
      && cls.maxKt < victory.maxKt && cls.cargo < t2.cargo && cls.aa < t2.aa));
  // 国別特色と燃費・乗員の配線
  const fleetOf = (classKey) => ({ owner: 'JP', type: 'TP', formation: 'double_column',
    speedMode: 'cruise', baseFuelPerHour: 10, ecoFuelMultiplier: 0.55, maxFuelMultiplier: 1.8,
    ships: [shipApiReq.ensureShipState({ name: '検証船', classKey, mods: [], airUnits: {} })] });
  const jpFuel = api.getFleetMovementSpec(fleetOf('jp_requisitioned_tp'), null).fuelPerHour;
  const deFuel = api.getFleetMovementSpec(fleetOf('de_requisitioned_tp'), null).fuelPerHour;
  check('徴用: 国別特色（米英大型・蘭独高速効率・日本揚陸艇と燃費・小国小型）と乗員',
    shipApiReq.SHIP_CLASSES.us_requisitioned_tp.cargo === 12
    && shipApiReq.SHIP_CLASSES.uk_requisitioned_tp.cargo === 12
    && shipApiReq.SHIP_CLASSES.nl_requisitioned_tp.cruiseKt === 11
    && shipApiReq.SHIP_CLASSES.de_requisitioned_tp.cruiseKt === 11
    && jpReq.landingCraftCap === 2 && jpReq.fuelUseMul > 1.1
    && shipApiReq.SHIP_CLASSES.th_requisitioned_tp.cargo < jpReq.cargo
    && shipApiReq.SHIP_CLASSES.ccp_requisitioned_tp.landingCraftCap === 0
    && Math.abs(jpFuel / deFuel - 1.15 / 0.9) < 0.001
    && hist.shipCrewNeed('us_requisitioned_tp') === 180
    && hist.shipCrewNeed('ccp_requisitioned_tp') === 60);
  // 旧汎用艦級の移行: 全容器・台帳・図譜・スナップショット・冪等性
  const stMigReq = {
    bases: [{ id: 'batavia', owner: 'NL' }, { id: 'bangkok', owner: 'TH' }],
    fleets: [
      { id: 'f-nl', owner: 'NL', ships: [{ name: '旧蘭船', classKey: 'requisitioned_tp' }] },
      { id: 'f-th', owner: 'TH', ships: [{ name: '旧泰船', classKey: 'requisitioned_tp' }] }
    ],
    withdrawnFleets: [{ owner: 'JP', ships: [{ name: '旧日船', classKey: 'requisitioned_tp' }] }],
    pendingReinforcements: [{ fleet: { owner: 'US', ships: [{ name: '旧米船', classKey: 'requisitioned_tp' }] } }],
    sunkShipRecords: [{ owner: 'UK', ship: { name: '旧英船', classKey: 'requisitioned_tp' } }],
    buildQueue: [
      { id: 'q-th', kind: 'requisition', owner: 'TH', baseId: 'bangkok', classKey: 'requisitioned_tp', paidShippingTonnage: 6000 },
      { id: 'q-nl', kind: 'requisition', baseId: 'batavia', classKey: 'requisitioned_tp', paidShippingTonnage: 6000 }
    ],
    ukOffmap: { queue: [{ classKey: 'requisitioned_tp' }] },
    limitedUnitLedger: { TH: { 'ship:requisitioned_tp': 2, 'ship:th_requisitioned_tp': 1 } },
    intelCatalog: { JP: { ships: { requisitioned_tp: { lv: 2, notes: ['旧識別'] } } } },
    beforeSnapshot: { ships: {
      'TH|旧泰船|requisitioned_tp|0': { owner: 'TH', name: '旧泰船', classKey: 'requisitioned_tp' },
      'NL|旧蘭船|requisitioned_tp|0': { owner: 'NL', name: '旧蘭船', classKey: 'requisitioned_tp' }
    } }
  };
  api.migrateRemovedShipClasses(stMigReq);
  const migOnceReq = JSON.stringify(stMigReq);
  api.migrateRemovedShipClasses(stMigReq);
  check('徴用: 旧汎用艦級が所有者別の国別艦級へ移行し冪等（支払い記録保持・曖昧な図譜は落とす）',
    stMigReq.fleets[0].ships[0].classKey === 'nl_requisitioned_tp'
    && stMigReq.fleets[1].ships[0].classKey === 'th_requisitioned_tp'
    && stMigReq.withdrawnFleets[0].ships[0].classKey === 'jp_requisitioned_tp'
    && stMigReq.pendingReinforcements[0].fleet.ships[0].classKey === 'us_requisitioned_tp'
    && stMigReq.sunkShipRecords[0].ship.classKey === 'uk_requisitioned_tp'
    && stMigReq.buildQueue[0].classKey === 'th_requisitioned_tp'
    && stMigReq.buildQueue[0].paidShippingTonnage === 6000
    && stMigReq.buildQueue[1].owner === 'NL'
    && stMigReq.buildQueue[1].classKey === 'nl_requisitioned_tp'
    && stMigReq.ukOffmap.queue.length === 0
    && stMigReq.limitedUnitLedger.TH['ship:th_requisitioned_tp'] === 3
    && !('ship:requisitioned_tp' in stMigReq.limitedUnitLedger.TH)
    && !stMigReq.intelCatalog.JP.ships.requisitioned_tp
    && Object.keys(stMigReq.beforeSnapshot.ships).every((k) => !k.includes('|requisitioned_tp|'))
    && JSON.stringify(stMigReq) === migOnceReq);
  // 所有者不明の旧汎用船・ジョブは未知艦級として残さず、英国本土枠へも入れない
  const stMigBrokenReq = {
    fleets: [{ id: 'f-broken', owner: 'NEUTRAL', ships: [{ name: '所有者不明船', classKey: 'requisitioned_tp' }] }],
    buildQueue: [
      { id: 'q-broken-owner', kind: 'requisition', owner: 'NEUTRAL', baseId: 'nowhere', classKey: 'requisitioned_tp' },
      { id: 'q-broken-kind', kind: 'ship', owner: 'TH', baseId: 'bangkok', classKey: 'requisitioned_tp' }
    ],
    bases: [{ id: 'bangkok', owner: 'TH' }],
    sunkShipRecords: [{ owner: 'NEUTRAL', ship: { name: '所有者不明沈没船', classKey: 'requisitioned_tp' } }],
    limitedUnitLedger: { NEUTRAL: { 'ship:requisitioned_tp': 1 } },
    beforeSnapshot: { ships: {
      'NEUTRAL|所有者不明船|requisitioned_tp|0': { owner: 'NEUTRAL', name: '所有者不明船', classKey: 'requisitioned_tp' },
      'TH|キーから推定|requisitioned_tp|0': { name: 'キーから推定', classKey: 'requisitioned_tp' }
    } }
  };
  api.migrateRemovedShipClasses(stMigBrokenReq);
  const stUkBadReq = { ukOffmap: { migratedLegacy: true, queue: [
    { id: 'bad-req', kind: 'ship', classKey: 'uk_requisitioned_tp', daysLeft: 1, totalDays: 1 }
  ] } };
  ai.ensureUkOffmap(stUkBadReq);
  check('徴用: 所有者不明の旧汎用船は除去され英国本土枠へ徴用船が入らない',
    stMigBrokenReq.fleets[0].ships.length === 0
    && stMigBrokenReq.buildQueue.length === 0
    && stMigBrokenReq.sunkShipRecords.length === 0
    && !('ship:requisitioned_tp' in stMigBrokenReq.limitedUnitLedger.NEUTRAL)
    && Boolean(stMigBrokenReq.beforeSnapshot.ships['TH|キーから推定|th_requisitioned_tp|0'])
    && Object.keys(stMigBrokenReq.beforeSnapshot.ships).length === 1
    && stUkBadReq.ukOffmap.queue.length === 0);
  // 戦術ハンドオフでは区画生成より前に移行し、輸送船の区画になる
  const tacReq = api.createBattleState({
    eraYear: 1942, eraMonth: 8, playerSide: 'JP', currentTurn: 1, bases: [],
    fleets: [{ id: 'f-th-tac', name: 'タイ輸送船団', short: 'タイ輸送', owner: 'TH', type: 'TP',
      formation: 'double_column', lat: 0, lon: 100, speedMode: 'cruise', fuel: 100, maxFuel: 100,
      baseFuelPerHour: 5, maxShips: 4,
      ships: [{ name: '旧タイ徴用船', classKey: 'requisitioned_tp', mods: [], airUnits: {} }] }]
  });
  check('徴用: 戦術ハンドオフの旧汎用船は国別艦級と輸送船区画で再開する',
    tacReq.fleets[0].ships[0].classKey === 'th_requisitioned_tp'
    && tacReq.fleets[0].ships[0].parts.some((p) => p.id === 'hull_p')
    && !tacReq.fleets[0].ships[0].parts.some((p) => p.type === 'torpedo'));
  // 識別図譜は所有者が1陣営だけ特定できる場合に引き継ぐ
  const stMigIntel = {
    fleets: [{ owner: 'TH', ships: [{ name: '旧泰船', classKey: 'requisitioned_tp' }] }],
    intelCatalog: { JP: { ships: {
      requisitioned_tp: { lv: 2, notes: ['旧識別'] },
      th_requisitioned_tp: { lv: 1, notes: ['新識別'] }
    } } }
  };
  api.migrateRemovedShipClasses(stMigIntel);
  check('徴用: 特定できる旧識別記録は国別艦級へ合算される',
    stMigIntel.intelCatalog.JP.ships.th_requisitioned_tp.lv === 2
    && JSON.stringify(stMigIntel.intelCatalog.JP.ships.th_requisitioned_tp.notes) === '["新識別","旧識別"]'
    && !stMigIntel.intelCatalog.JP.ships.requisitioned_tp);
} catch (e) { check('徴用輸送船回帰', false, e.stack); }

// 英国輸送船（2026-12-20）: Empire船・徴用客船・史実艦名プール・年代是正
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const shipApiUk = globalThis.SolomonShips;
  const empire = shipApiUk.SHIP_CLASSES.uk_empire_tp;
  const liner = shipApiUk.SHIP_CLASSES.uk_hmt_liner_tp;
  check('英国輸送船: Empire船は1940年新造・客船は1939年徴用で諸元が推し案どおり',
    empire && empire.owner === 'UK' && empire.role === 'TP' && empire.catalogYear === 1940
    && empire.build?.minYear === 1940 && empire.ecoKt === 8.5 && empire.cruiseKt === 10 && empire.maxKt === 11.5
    && empire.aa === 3 && empire.cargo === 14 && empire.landingCraftCap === 2 && empire.buoyancy === 36
    && empire.build.resourceCost.iron === 100 && empire.build.resourceCost.cement === 40
    && empire.build.resourceCost.ammo === 60
    && liner && liner.owner === 'UK' && liner.role === 'TP' && liner.catalogYear === 1939 && !liner.build
    && liner.ecoKt === 14 && liner.cruiseKt === 17 && liner.maxKt === 20
    && liner.aa === 4 && liner.cargo === 16 && liner.landingCraftCap === 1 && liner.buoyancy === 50
    && liner.crewNeed === 400 && liner.fuelUseMul === 1.6
    && liner.requisition.tonnage === 15000 && liner.requisition.days === 45
    && liner.requisition.cost.iron === 30 && liner.requisition.cost.cement === 15
    && liner.requisition.cost.ammo === 20
    && JSON.stringify(liner.requisition.namePool) === JSON.stringify(
      ['エンプレス・オブ・オーストラリア', 'エンプレス・オブ・ジャパン', 'エンプレス・オブ・カナダ',
       'エンプレス・オブ・ロシア', 'エンプレス・オブ・アジア', 'アクィタニア'])
    && !liner.requisition.namePool.includes('エンプレス・オブ・ブリテン'));
  check('英国輸送船: デール1937・グレン1940・LST/LCI1943へ年代是正し上限が付く',
    shipApiUk.SHIP_CLASSES.uk_dale_tanker.catalogYear === 1937
    && shipApiUk.SHIP_CLASSES.uk_dale_tanker.build.minYear === 1937
    && shipApiUk.SHIP_CLASSES.uk_glen_lsi.catalogYear === 1940
    && shipApiUk.SHIP_CLASSES.uk_glen_lsi.build.minYear === 1940
    && shipApiUk.SHIP_CLASSES.uk_lst2.build.minYear === 1943
    && shipApiUk.SHIP_CLASSES.uk_lci_l.build.minYear === 1943
    && /米国で量産され英国へ供与/.test(shipApiUk.SHIP_CLASSES.uk_lst2.note)
    && /米国で量産され英国へ供与/.test(shipApiUk.SHIP_CLASSES.uk_lci_l.note)
    && world.limitedCapOf('ship', 'uk_hmt_liner_tp')?.total === 6
    && world.limitedCapOf('ship', 'uk_hmt_liner_tp')?.mode === 'lifetime'
    && world.limitedCapOf('ship', 'uk_glen_lsi')?.total === 4
    && world.limitedCapOf('ship', 'uk_dale_tanker')?.total === 4
    && world.limitedCapOf('ship', 'uk_dale_tanker')?.mode === 'holding');
  check('英国輸送船: Empire船・LCIは現地建造不可で本土枠のみ、客船は本土枠に入らない',
    !ai.isUkLocalShipClass('uk_empire_tp') && !ai.isUkLocalShipClass('uk_lci_l')
    && !ai.isUkLocalShipClass('uk_glen_lsi') && !ai.isUkLocalShipClass('uk_dale_tanker'));
  // Empire船の本土枠発注: 船腹は引かず、商船鉄鋼原資へ計上する
  const stEmp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stEmp);
  stEmp.eraYear = 1940;
  const cargoBeforeEmp = stEmp.historical.shipping.UK.cargo;
  const offEmp = ai.ensureUkOffmap(stEmp);
  offEmp.stock = { iron: 5000, aluminum: 5000, ammo: 5000, machineTools: 5000 };
  const entryEmp = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === 'uk_empire_tp');
  const rEmp = ai.startUkOffmapJob(stEmp, 'ship', entryEmp);
  check('英国輸送船: Empire船発注は船腹を引かず商船鉄鋼原資と競合する',
    rEmp.ok && stEmp.historical.shipping.UK.cargo === cargoBeforeEmp
    && (offEmp.spent.merchantIron || 0) >= 100
    && offEmp.queue.some((j) => j.classKey === 'uk_empire_tp'), rEmp.reason || '');
  // 客船: 1938年は不可、1939年は史実艦名で艤装開始・取消で名が戻る
  const stLin = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLin);
  const ukPort = stLin.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  stLin.eraYear = 1938;
  check('英国輸送船: 客船は1939年前に徴用できない',
    !api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp').ok);
  stLin.eraYear = 1939;
  const cargoBeforeLin = stLin.historical.shipping.UK.cargo;
  const rLin = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 客船艤装は船腹15,000トンを引き史実艦名が付く',
    rLin.ok && rLin.job.shipName === 'エンプレス・オブ・オーストラリア'
    && rLin.job.paidShippingTonnage === 15000
    && stLin.historical.shipping.UK.cargo === cargoBeforeLin - 15000, rLin.reason || '');
  const cLin = api.cancelRequisitionedTransport(stLin, rLin.job.id, 'UK');
  const qLin2 = api.requisitionedTransportQuote(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 艤装取消で船腹全額返還され艦名も戻る',
    cLin.ok && stLin.historical.shipping.UK.cargo === cargoBeforeLin
    && qLin2.pooledName === 'エンプレス・オブ・オーストラリア');
  // 就役で台帳へ記録され、沈んでも名は再使用されない
  const rLin2 = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  rLin2.job.daysLeft = 1;
  api.processStrategicTurn(stLin);
  const linerShip = stLin.fleets.flatMap((f) => f.ships || [])
    .find((sh) => sh.classKey === 'uk_hmt_liner_tp' && !sh.sunk);
  check('英国輸送船: 客船が港待機で就役し使用済み艦名台帳へ記録される',
    Boolean(linerShip) && linerShip.name === 'エンプレス・オブ・オーストラリア'
    && (stLin.usedShipNames?.uk_hmt_liner_tp || []).includes('エンプレス・オブ・オーストラリア'));
  if (linerShip) linerShip.sunk = true;
  const qLin3 = api.requisitionedTransportQuote(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 沈んだ客船の名は再使用されず次の名になる',
    qLin3.pooledName === 'エンプレス・オブ・ジャパン');
  // セーブ往復で台帳と客船ジョブが残る
  stLin.eraYear = 1939; // ターン処理で実日付（1935年）へ戻るため再設定
  const rLin3 = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  const savedLin = api.exportStrategicSaveData(stLin);
  const loadedLin = api.importStrategicSaveData(savedLin);
  check('英国輸送船: セーブ往復で艦名台帳と客船艤装ジョブが保持される',
    rLin3.ok && loadedLin
    && (loadedLin.usedShipNames?.uk_hmt_liner_tp || []).includes('エンプレス・オブ・オーストラリア')
    && (loadedLin.buildQueue || []).some((q) => q.kind === 'requisition'
      && q.classKey === 'uk_hmt_liner_tp' && q.shipName === 'エンプレス・オブ・ジャパン'
      && q.paidShippingTonnage === 15000),
    JSON.stringify({ r: rLin3.reason, used: loadedLin?.usedShipNames,
      jobs: (loadedLin?.buildQueue || []).filter((q) => q.kind === 'requisition') }));
  // 生涯上限6隻に達したら徴用不可
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCap);
  stCap.eraYear = 1942;
  stCap.limitedUnitLedger = stCap.limitedUnitLedger || {};
  stCap.limitedUnitLedger.UK = { ...(stCap.limitedUnitLedger.UK || {}), 'ship:uk_hmt_liner_tp': 6 };
  const ukPortCap = stCap.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  check('英国輸送船: 客船は生涯6隻で打ち止めになる',
    !api.requisitionedTransportQuote(stCap, ukPortCap, 'UK', 'uk_hmt_liner_tp').ok);
  // AI英国は開戦後に客船を優先確保する
  const stAiUk = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiUk);
  stAiUk.eraYear = 1940;
  const startedUk = ai.runAiRequisition(stAiUk, 'UK', true);
  check('英国輸送船: AI英国が客船を徴用確保する',
    startedUk >= 1 && stAiUk.buildQueue.some((q) => q.kind === 'requisition'
      && q.classKey === 'uk_hmt_liner_tp' && q.shipName === 'エンプレス・オブ・オーストラリア'),
    JSON.stringify(startedUk));
  // AI英国は1940年以降、Empire船の新造枠を残して徴用を抑える
  const stAiCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiCap);
  stAiCap.eraYear = 1940;
  const ukFleetCap = stAiCap.fleets.find((f) => f.owner === 'UK');
  ukFleetCap.ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船1号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船2号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船3号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} });
  check('英国輸送船: AI英国はEmpire船枠を残し徴用だけで埋めない',
    ai.runAiRequisition(stAiCap, 'UK', true) === 0);
  // AI船腹下限は実トン数で判定（客船15,000t後に通常船7,000tを重ねない）
  const stAiFloor = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiFloor);
  stAiFloor.eraYear = 1940;
  stAiFloor.historical.shipping.UK.cargo = hist.SHIPPING_BASE.UK.cargo * 0.25 + 20000;
  // 客船15,000tの後は通常船7,000tは下限を切るが、沿岸船3,000tだけは入る
  check('英国輸送船: AI徴用の船腹下限は客船分を含め実トン数で止まる（沿岸船のみ可）',
    ai.runAiRequisition(stAiFloor, 'UK', true) === 2
    && stAiFloor.buildQueue.some((q) => q.classKey === 'uk_india_coastal_tp')
    && stAiFloor.historical.shipping.UK.cargo >= hist.SHIPPING_BASE.UK.cargo * 0.25);
  // migratedLegacy済みセーブでも現地建造不可になったLCI（L）ジョブは本土枠へ移る
  const stLegacyLci = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLegacyLci);
  ai.ensureUkOffmap(stLegacyLci);
  stLegacyLci.buildQueue.push({ id: 'legacy_lci', baseId: 'singapore', owner: 'UK',
    classKey: 'uk_lci_l', shipName: 'LCI旧', daysLeft: 40, totalDays: 80 });
  ai.ensureUkOffmap(stLegacyLci);
  ai.ensureUkOffmap(stLegacyLci);
  check('英国輸送船: 移行済みセーブのLCI（L）現地ジョブも本土枠へ移り二重化しない',
    !stLegacyLci.buildQueue.some((q) => q.id === 'legacy_lci')
    && stLegacyLci.ukOffmap.queue.filter((q) => q.classKey === 'uk_lci_l').length === 1);
  // 本土枠キュー内のEmpire船も輸送目標に数え、徴用で二重確保しない
  const stAiQueue = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiQueue);
  stAiQueue.eraYear = 1940;
  ai.ensureUkOffmap(stAiQueue);
  stAiQueue.fleets.find((f) => f.owner === 'UK').ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船1号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} });
  stAiQueue.ukOffmap.queue.push(
    { id: 'emp_q1', kind: 'ship', classKey: 'uk_empire_tp', shipName: 'Empire型1号', phase: 'building', daysLeft: 50, totalDays: 90, lotSize: 1 },
    { id: 'emp_q2', kind: 'ship', classKey: 'uk_empire_tp', shipName: 'Empire型2号', phase: 'building', daysLeft: 60, totalDays: 90, lotSize: 1 });
  check('英国輸送船: AI徴用は本土枠キューのEmpire船も数えて止まる',
    ai.runAiRequisition(stAiQueue, 'UK', true) === 0);
  // 徴用船で輸送目標が埋まっていてもAI英国はEmpire船を発注する
  const stAiEmp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiEmp);
  stAiEmp.eraYear = 1940; stAiEmp.eraMonth = 6;
  ai.ensureUkOffmap(stAiEmp);
  Object.keys(stAiEmp.ukOffmap.stock).forEach((k) => { stAiEmp.ukOffmap.stock[k] = 99999; });
  stAiEmp.fleets.find((f) => f.owner === 'UK').ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    ...[1, 2, 3, 4, 5].map((i) => ({ name: `英国徴用輸送船${i}号`, classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} })),
    // 総艦数上限（32隻）に達していてもEmpire船枠は確保される
    ...[1, 2, 3, 4, 5, 6, 7].map((i) => ({ name: `英国駆逐艦${i}号`, classKey: 'uk_vw_dd', mods: [], airUnits: {} })));
  for (let i = 0; i < 3 && !stAiEmp.ukOffmap.queue.some((q) => q.classKey === 'uk_empire_tp'); i++) {
    stAiEmp.currentTurn = i + 1;
    ai.processStrategicAITurn(stAiEmp, []);
  }
  check('英国輸送船: AI英国は徴用船充足時もEmpire船を本土枠へ発注する',
    stAiEmp.ukOffmap.queue.some((q) => q.classKey === 'uk_empire_tp'),
    JSON.stringify(stAiEmp.ukOffmap.queue.map((q) => q.classKey)));
  // 使用済み艦名台帳は実在プール外のキー・名前を保持しない
  const stUsedJunk = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stUsedJunk.usedShipNames = { uk_hmt_liner_tp: ['エンプレス・オブ・アジア', '存在しない船'],
    junk_key: Array.from({ length: 500 }, (_, i) => `junk${i}`) };
  const loadedJunk = api.importStrategicSaveData(api.exportStrategicSaveData(stUsedJunk));
  check('英国輸送船: 使用済み艦名台帳は実在プールだけに正規化される',
    JSON.stringify(loadedJunk.usedShipNames) === JSON.stringify({ uk_hmt_liner_tp: ['エンプレス・オブ・アジア'] }),
    JSON.stringify(loadedJunk.usedShipNames).slice(0, 200));
  // 生涯上限の旧セーブ種付けは沈没分も数える（グレン級5隻目を復活させない）
  const stGlenSeed = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stGlenSeed);
  stGlenSeed.eraYear = 1944;
  const ukFleetSeed = stGlenSeed.fleets.find((f) => f.owner === 'UK');
  ukFleetSeed.ships.push(
    ...[1, 2, 3].map((i) => ({ name: `グレン級${i}号`, classKey: 'uk_glen_lsi', mods: [], airUnits: {} })));
  stGlenSeed.sunkShipRecords = [{ owner: 'UK', fleetId: 'old_fleet',
    ship: { name: 'グレン級4号', classKey: 'uk_glen_lsi' } }];
  if (stGlenSeed.limitedUnitLedger?.UK) delete stGlenSeed.limitedUnitLedger.UK['ship:uk_glen_lsi'];
  const glenOrder = ai.startUkOffmapJob(stGlenSeed, 'ship', { classKey: 'uk_glen_lsi' });
  check('英国輸送船: グレン級生涯上限は沈没記録込みで種付けされ5隻目を拒否する',
    !glenOrder.ok && glenOrder.reason.includes('総数上限'),
    JSON.stringify(glenOrder));
  // 徴用客船の除籍は商船への返還として船腹へ戻る
  const stScrap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stScrap);
  const ukPortScrap = stScrap.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  const ukFleetScrap = stScrap.fleets.find((f) => f.owner === 'UK');
  ukFleetScrap.dockedBaseId = ukPortScrap.id;
  ukFleetScrap.ships.push({ name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} });
  const cargoBeforeScrap = stScrap.historical.shipping.UK.cargo;
  const scrapRes = api.scrapShip(stScrap, ukFleetScrap.id, 'エンプレス・オブ・アジア', 'UK');
  check('英国輸送船: 徴用客船の除籍で船腹15,000トンが商船へ返還される',
    scrapRes.ok && scrapRes.tonnageBack === 15000
    && stScrap.historical.shipping.UK.cargo === cargoBeforeScrap + 15000,
    JSON.stringify(scrapRes).slice(0, 200));
  // 表示監査: 本土枠艦は造船画面の一覧から外し、図鑑・識別点・艦種名を実態へ合わせる
  const encUk = globalThis.SolomonWeaponEncyclopedia;
  const encDetail = (k) => encUk.detailHtml(encUk.collectEntries().find((e) => e.kind === 'ship' && e.key === k));
  const modalSrcUk = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const tacticalSrcUk = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
  check('英国輸送船: 本土枠艦は現地建造一覧に出ず図鑑に入手方法・上限・実工期が出る',
    modalSrcUk.includes("side !== 'UK' || window.SolomonStrategicAI?.isUkLocalShipClass?.(c.classKey)")
    && encDetail('uk_empire_tp').includes('英国本土で新造し東洋へ回航')
    && encDetail('uk_empire_tp').includes('90日＋東洋への回航')
    && encDetail('uk_glen_lsi').includes('生涯上限') && encDetail('uk_glen_lsi').includes('4隻')
    && encDetail('uk_glen_lsi').includes('英国／揚陸艦')
    && encDetail('uk_dale_tanker').includes('同時保有上限')
    && encDetail('uk_lst2').includes('米国で建造され英国へ供与')
    && tacticalSrcUk.includes("uk_glen_lsi: '識別点: 高速貨物船型船体")
    && tacticalSrcUk.includes("uk_lst2: '識別点: 低い船体・艦首の大きな扉")
    && tacticalSrcUk.includes("uk_lci_l: '識別点: 小型で低い船体"));

  // --- バグチェック・歴史考証回帰（2026-12-20 夜） ---
  // 徴用船の除籍は船腹返還のみで屑鉄等を併給しない（資源ファーム封鎖）
  check('監査: 徴用客船除籍は船腹返還のみでスクラップ併給なし',
    scrapRes.tonnageBack === 15000 && !scrapRes.refunded.scrapIron
    && !scrapRes.refunded.iron && !scrapRes.refunded.ammo,
    JSON.stringify(scrapRes).slice(0, 200));
  // 移行: 沈没した徴用系艦も差し引き、旧ジョブへ支払い記録を補記する
  const stMig = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stMig);
  const jpShipsMig = stMig.fleets.filter((f) => f.owner === 'JP')
    .flatMap((f) => f.ships || []).filter((sh) => sh.classKey === 'tp_transport');
  jpShipsMig.slice(0, 2).forEach((sh) => { sh.sunk = true; });
  stMig.historical.shipping.JP.cargo = 3900000;
  delete stMig.historical.requisitionAccountingV1;
  const oldJob = { id: 'old_tp_job', owner: 'JP', classKey: 'tp_transport', shipName: '旧特設輸送船',
    baseId: stMig.bases.find((b) => b.owner === 'JP' && b.isDockyard)?.id, daysLeft: 30, totalDays: 60 };
  stMig.buildQueue.push(oldJob);
  hist.ensureHistoricalSystems(stMig);
  check('監査: 移行は沈没分も差し引き旧ジョブへ支払い記録を補記する',
    jpShipsMig.length === 5 && stMig.historical.shipping.JP.cargo === 3900000 - 36000
    && oldJob.paidShippingTonnage === 6000,
    JSON.stringify({ n: jpShipsMig.length, cargo: stMig.historical.shipping.JP.cargo, paid: oldJob.paidShippingTonnage }));
  // 生涯上限台帳が実保有より小さい異常セーブでも除籍で枠が復活しない
  const stLed = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLed);
  const ukFleetLed = stLed.fleets.find((f) => f.owner === 'UK');
  for (let i = 1; i <= 4; i++) ukFleetLed.ships.push({ name: `グレン級${i}号`, classKey: 'uk_glen_lsi', mods: [], airUnits: {} });
  stLed.limitedUnitLedger = { UK: { 'ship:uk_glen_lsi': 0 } };
  const roomBefore = world.limitedCapRoom(stLed, 'UK', 'ship', 'uk_glen_lsi');
  ukFleetLed.ships = ukFleetLed.ships.filter((sh) => sh.classKey !== 'uk_glen_lsi');
  check('監査: 台帳が小さい異常セーブでも生涯枠は復活しない',
    roomBefore === 0 && world.limitedCapRoom(stLed, 'UK', 'ship', 'uk_glen_lsi') === 0);
  // AI積出港: 空の主要港・需要のある小拠点からは航路を作らない
  const stOrigin = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stOrigin);
  const sfO = stOrigin.bases.find((b) => b.id === 'san_francisco');
  const adakO = stOrigin.bases.find((b) => b.id === 'adak');
  ['ammo', 'food', 'cement', 'iron'].forEach((k) => { sfO[k] = 0; });
  adakO.groundUnits = [{ id: 'g_adak_o', name: '守備隊', owner: 'US', manpower: 2000, equipment: {} }];
  adakO.ammo = 0; adakO.food = 0;
  for (let i = 1; i <= 6; i++) {
    stOrigin.fleets.push({ id: `us_origin_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
      type: 'TP', formation: 'double_column', lat: sfO.lat, lon: sfO.lon, dockedBaseId: sfO.id,
      speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
      maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
  }
  ai.runAiTransportAssignment(stOrigin, 'US', true);
  check('監査: AIは空の主要港を積出港に航路を作らない',
    !(stOrigin.autoConvoys || []).some((ac) => ac.owner === 'US' && ac.fromBaseId === 'san_francisco'),
    JSON.stringify((stOrigin.autoConvoys || []).map((ac) => `${ac.fromBaseId}->${ac.toBaseId}`)));
  // 歴史文面: グレン級改装3隻・ブリテン排除理由・艦名プール徴用順
  check('監査: グレン級文面と艦名プール順が史実に合う',
    shipApiUk.SHIP_CLASSES.uk_glen_lsi.note.includes('高速貨物船を改装した歩兵揚陸艦')
    && !shipApiUk.SHIP_CLASSES.uk_glen_lsi.note.includes('ビルマ・マレー上陸作戦に参加')
    && liner.requisition.namePool[0] === 'エンプレス・オブ・オーストラリア'
    && liner.requisition.namePool[4] === 'エンプレス・オブ・アジア');

} catch (e) { check('英国輸送船回帰', false, e.stack); }


// 海路グラフと補給・封鎖の接続 第1段階（2026-12-22）
try {
  const hist = globalThis.SolomonHistorical;
  const mkWar = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = 1943; st.eraMonth = 8;
    const pairs = st.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) {
      const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
    }
    return st;
  };
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  // 平時（交戦相手なし）は全拠点満額で現行と同一
  const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPeace);
  const peace = hist.seaSupplyArrival(stPeace, 'UK');
  check('封鎖: 交戦相手なしは全拠点到達率1.00',
    Object.values(peace.byBase).every((v) => v.rate === 1));
  // A: ムンダ・ベララベラ保持時は補給成立、B: 両隣接が敵で孤立（下限）
  const st = mkWar();
  for (const id of ['kolombangara', 'new_georgia', 'vella_lavella', 'buin', 'bougainville', 'rabaul']) byId(st, id).owner = 'JP';
  byId(st, 'kolombangara').airbaseLv = 1; byId(st, 'new_georgia').airbaseLv = 1; byId(st, 'vella_lavella').airbaseLv = 1;
  byId(st, 'guadalcanal').owner = 'US'; byId(st, 'guadalcanal').airbaseLv = 3;
  byId(st, 'guadalcanal').airUnits = { f4f_4: 60 };
  byId(st, 'kolombangara').groundUnits = [{ id: 'g_kolo_jp', owner: 'JP', manpower: 5000, equipment: {} }];
  byId(st, 'kolombangara').ammo = 0; byId(st, 'kolombangara').food = 0;
  const rateA = hist.supplyArrivalRate(st, 'JP', 'kolombangara');
  byId(st, 'new_georgia').owner = 'US'; byId(st, 'new_georgia').airbaseLv = 2;
  byId(st, 'new_georgia').airUnits = { f4f_4: 40 };
  byId(st, 'vella_lavella').owner = 'US'; byId(st, 'vella_lavella').airbaseLv = 2;
  byId(st, 'vella_lavella').airUnits = { f4f_4: 40 };
  st.currentTurn = 99;
  const infoB = hist.seaSupplyArrival(st, 'JP').byBase.kolombangara;
  check('封鎖: コロンバンガラは保持時成立・両隣接陥落で孤立（0.35未満・下限0.05以上）',
    rateA > 0.6 && infoB.rate < 0.35 && infoB.rate >= 0.05 && Boolean(infoB.bottleneck),
    JSON.stringify({ rateA, infoB }));
  // 前線補給は到達率で細り、未達分は再配分されない
  const plan = hist.frontlineSupplyPlan(st, 'JP', 1000);
  const koloPlan = plan.find((x) => x.baseId === 'kolombangara');
  check('封鎖: 前線補給が到達率で細り未達分が記録される',
    Boolean(koloPlan) && koloPlan.arrivalRate < 0.35
    && (koloPlan.blockedAmmo + koloPlan.blockedFood) > (koloPlan.ammo + koloPlan.food)
    && plan.reduce((a, x) => a + x.ammo, 0) <= 1000,
    JSON.stringify(koloPlan));
  // 護衛艦隊（護衛任務・洋上）を海路沿いに置くと到達率が回復する
  const kolo = byId(st, 'kolombangara'), buin = byId(st, 'buin');
  st.fleets.push({ id: 'jp_escort_test', name: '護衛隊', short: '護衛隊', owner: 'JP', type: 'DD',
    formation: 'double_column', lat: (kolo.lat + buin.lat) / 2, lon: (kolo.lon + buin.lon) / 2,
    dockedBaseId: null, mission: 'escort', speedMode: 'cruise', fuel: 1000, maxFuel: 1200,
    waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: 8 }, (_, i) => ({ name: `駆逐艦${i}`, classKey: 'kagero_dd', mods: [], airUnits: {} })) });
  st.currentTurn = 100;
  const rateEscort = hist.supplyArrivalRate(st, 'JP', 'kolombangara');
  check('封鎖: 護衛艦隊で到達率が回復する', rateEscort > infoB.rate,
    JSON.stringify({ before: infoB.rate, after: rateEscort }));
  // 補充供給係数にも到達率が効く
  const unit = { owner: 'JP', operationOrder: 'defense' };
  const repl = hist.replenishmentSupplyFactor
    ? hist.replenishmentSupplyFactor(st, kolo, unit) : null;
  check('封鎖: 補充供給係数に到達率が反映される',
    !repl || (repl.arrivalRate != null && repl.arrivalRate < 0.5),
    JSON.stringify(repl));
  // 壊れた入力で壊れない
  check('封鎖: 壊れた入力でも例外にならない',
    hist.seaSupplyArrival(null, 'JP').edges.length === 0
    && hist.supplyArrivalRate({ bases: [] }, 'JP', 'x') === 1
    && hist.frontlineSupplyPlan({ bases: [{ id: 'a', owner: 'UK', portLv: 1, tier: 3, isPort: true, groundUnits: [{ owner: 'UK', manpower: 1000 }], airUnits: {}, ammo: 0, food: 0, maxStock: { ammo: 1000, food: 1000 } }], facilityQueue: [] }, 'UK', 100).length >= 0);
  // 監査2026-12-22: ターン内の開戦・所有変更がキャッシュに即反映される
  const stCache = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCache);
  const peaceRate = hist.supplyArrivalRate(stCache, 'JP', 'kolombangara');
  const pairsC = stCache.historical.diplomacyPairs;
  for (const o of ['US', 'UK', 'AU', 'NL']) {
    const k = ['JP', o].sort().join('-');
    if (pairsC[k]) { pairsC[k].war = true; pairsC[k].alignment = 'hostile'; }
  }
  byId(stCache, 'kolombangara').owner = 'JP';
  byId(stCache, 'new_georgia').owner = 'US'; byId(stCache, 'new_georgia').airbaseLv = 3;
  byId(stCache, 'new_georgia').airUnits = { f4f_4: 80 };
  byId(stCache, 'vella_lavella').owner = 'US'; byId(stCache, 'vella_lavella').airbaseLv = 3;
  byId(stCache, 'vella_lavella').airUnits = { f4f_4: 80 };
  const warRateSameTurn = hist.supplyArrivalRate(stCache, 'JP', 'kolombangara');
  check('封鎖監査: ターン内の開戦・陥落が到達率へ即反映される（平時キャッシュを返さない）',
    peaceRate === 1 && warRateSameTurn < 0.35,
    JSON.stringify({ peaceRate, warRateSameTurn }));
  // 監査2026-12-22: 中立中継の主因表示と陸路の二重計上なし
  const stLand = mkWar();
  const landInfo = hist.seaSupplyArrival(stLand, 'JP');
  const neutralCauses = Object.values(landInfo.byBase)
    .map((v) => v.bottleneck?.cause || '').filter((c) => c.includes('中継'));
  check('封鎖監査: 中立中継を敵支配下と表示しない',
    neutralCauses.every((c) => !c.includes('（敵支配下）') || c.length > 0)
    && !neutralCauses.some((c) => c.includes('中立') && c.includes('敵支配下')),
    JSON.stringify(neutralCauses.slice(0, 5)));
  const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('封鎖監査: 敵・中立拠点の詳細と地図に正確な到達率・孤立バッジを出さない',
    appSrc.includes('isFriendlyDisclosureBase(b, playerSide)')
    && appSrc.includes('window.SolomonHistorical?.seaSupplyArrival')
    && mapSrc.includes('isolatedBaseIds && isFriendlyBase && isolatedBaseIds.has(b.id)')
    && mapSrc.includes('cFriendly(cb) && isolatedBaseIds.has(cb.id)'));
} catch (e) { check('封鎖・補給到達率回帰', false, e.stack); }


// 封鎖第2段階（2026-12-24）: 貿易輸入の港ごと減衰・中国封鎖係数の統合
try {
  const hist = globalThis.SolomonHistorical;
  const trade = globalThis.SolomonStrategicTrade;
  const transport = globalThis.SolomonStrategicTransport;
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  const setWar = (st, a, b) => {
    const p = st.historical.diplomacyPairs[[a, b].sort().join('-')];
    if (p) { p.war = true; p.alignment = 'hostile'; }
  };
  const mk = (year, month) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = year; st.eraMonth = month;
    return st;
  };
  const patrolFleet = (id, owner, base, n = 8) => ({
    id, name: id, short: id, owner, type: 'DD', formation: 'double_column',
    lat: base.lat + 0.4, lon: base.lon + 0.4, dockedBaseId: null, mission: 'patrol',
    speedMode: 'cruise', fuel: 1000, maxFuel: 1200, waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: n }, (_, i) => ({ name: `${id}${i}`, classKey: 'kagero_dd', mods: [], airUnits: {} }))
  });
  // 平時は接近率・貿易係数とも満額（現行と同一）
  const stPeace = mk(1935, 1);
  check('封鎖第2段階: 平時は港接近率と貿易到着係数が満額',
    hist.portApproachRate(stPeace, 'JP', 'tokyo') === 1
    && trade.tradeImportBlockadeInfo(stPeace, 'JP', 'crudeOil').factor === 1);
  // 敵哨戒艦隊を港近海に置くと接近率が下がり、自軍護衛で回復する
  const stPort = mk(1943, 8);
  ['US', 'UK', 'AU', 'NL', 'CN'].forEach((o) => setWar(stPort, 'JP', o));
  const tokyoSafe = hist.portApproachRate(stPort, 'JP', 'tokyo');
  stPort.fleets.push(patrolFleet('us_patrol_tokyo', 'US', byId(stPort, 'tokyo')));
  const tokyoThreatened = hist.portApproachInfo(stPort, 'JP', 'tokyo');
  const escort = patrolFleet('jp_escort_tokyo', 'JP', byId(stPort, 'tokyo'));
  escort.mission = 'escort';
  stPort.fleets.push(escort);
  const tokyoEscorted = hist.portApproachRate(stPort, 'JP', 'tokyo');
  check('封鎖第2段階: 敵哨戒で港接近率が下がり護衛で回復する（主因表示あり）',
    tokyoSafe > 0.95 && tokyoThreatened.rate < tokyoSafe - 0.05
    && tokyoEscorted > tokyoThreatened.rate && tokyoThreatened.cause.length > 0,
    JSON.stringify({ tokyoSafe, tokyoThreatened, tokyoEscorted }));
  // 貿易輸入: 受け入れ港を東京だけに絞り、敵哨戒の有無で到着量とプール消費を比べる
  const mkTrade = (withEnemy) => {
    const st = mk(1943, 8);
    ['US', 'UK', 'AU', 'NL', 'CN'].forEach((o) => setWar(st, 'JP', o));
    st.bases.forEach((b) => {
      if (b.owner === 'JP' && b.id !== 'tokyo' && !b.riverPort && (b.portLv || 0) >= 3) b.owner = 'NEUTRAL';
    });
    byId(st, 'tokyo').coal = 0;
    st.tradeContracts = [{ id: 't_man_coal', owner: 'JP', partner: 'MAN', resourceKey: 'coal', amountPerTurn: 500, status: 'active' }];
    trade.ensureTradePools(st);
    st.tradePools.MAN.coal.stock = 1000;
    st.tradePoolTurn = st.currentTurn; // 補充を止めて配送だけを見る
    if (withEnemy) st.fleets.push(patrolFleet('us_patrol_tokyo2', 'US', byId(st, 'tokyo')));
    const logs = [];
    trade.processTradeContracts(st, logs);
    return { st, logs, factor: st.tradePools.MAN.coal.lastImportFactor,
      delivered: st.tradePools.MAN.coal.lastDelivered, poolStock: st.tradePools.MAN.coal.stock };
  };
  const tradeSafe = mkTrade(false);
  const tradeBlocked = mkTrade(true);
  check('封鎖第2段階: 港湾封鎖で貿易輸入が細り未達分はプールを消費しない',
    tradeSafe.factor > 0.99 && tradeBlocked.factor < tradeSafe.factor - 0.03
    && tradeBlocked.delivered < tradeSafe.delivered
    && tradeBlocked.poolStock > tradeSafe.poolStock,
    JSON.stringify({ safe: tradeSafe.factor, blocked: tradeBlocked.factor,
      dSafe: tradeSafe.delivered, dBlocked: tradeBlocked.delivered,
      pSafe: tradeSafe.poolStock, pBlocked: tradeBlocked.poolStock }));
  // 中国封鎖係数: 1937年は上限、港喪失で細り、哨戒圧でも細る。年次減衰はない
  const stCn37 = mk(1937, 9);
  setWar(stCn37, 'JP', 'CN'); setWar(stCn37, 'MAN', 'CN');
  const cn37 = transport.chinaProcurementStatus(stCn37, { year: 1937, month: 9 });
  const mkCn38 = (withFleet) => {
    const st = mk(1938, 6);
    setWar(st, 'JP', 'CN'); setWar(st, 'MAN', 'CN');
    ['shanghai', 'nanjing', 'tianjin', 'qingdao', 'hangzhou', 'lianyungang']
      .forEach((id) => { byId(st, id).owner = 'JP'; });
    byId(st, 'shanghai').airbaseLv = 3;
    byId(st, 'shanghai').airUnits = { a6m2: 60 };
    if (withFleet) {
      st.fleets.push(patrolFleet('jp_patrol_guangzhou', 'JP', byId(st, 'guangzhou'), 12));
      st.fleets.push(patrolFleet('jp_patrol_hk', 'JP', byId(st, 'hong_kong'), 12));
    }
    return st;
  };
  const cn38 = transport.chinaProcurementStatus(mkCn38(false), { year: 1938, month: 6 });
  const cn38Fleet = transport.chinaProcurementStatus(mkCn38(true), { year: 1938, month: 6 });
  const cn44Same = transport.chinaProcurementStatus(mkCn38(false), { year: 1944, month: 6 });
  const stCn40 = mk(1940, 6);
  setWar(stCn40, 'JP', 'CN'); setWar(stCn40, 'MAN', 'CN');
  ['shanghai', 'nanjing', 'tianjin', 'qingdao', 'hangzhou', 'lianyungang', 'guangzhou', 'xiamen', 'shantou']
    .forEach((id) => { byId(stCn40, id).owner = 'JP'; });
  byId(stCn40, 'guangzhou').airbaseLv = 3;
  byId(stCn40, 'guangzhou').airUnits = { a6m2: 60 };
  const cn40 = transport.chinaProcurementStatus(stCn40, { year: 1940, month: 6 });
  check('封鎖第2段階: 中国輸入係数は港喪失と哨戒圧で細り年次減衰で細らない',
    cn37.importFactor >= 0.44 && cn38.importFactor <= cn37.importFactor
    && cn38Fleet.importFactor < cn38.importFactor - 0.02
    && Math.abs(cn44Same.importFactor - cn38.importFactor) < 1e-9
    && cn40.importFactor > 0 && cn40.importFactor < 0.08,
    JSON.stringify({ cn37: cn37.importFactor, cn38: cn38.importFactor,
      cn38Fleet: cn38Fleet.importFactor, cn40: cn40.importFactor }));
  // 情報公開: 中国輸入は推定帯のみ（正確な％を出さない）、自軍貿易は到着推定と主因
  const cnSummary = transport.chinaProcurementSummary(mkCn38(true));
  const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('封鎖第2段階: 中国輸入は推定帯のみ・自軍貿易は到着推定と主因・wiki説明あり',
    cnSummary.importText.includes('模様') && !/\d+%/.test(cnSummary.importText)
    && modalSrc.includes('tradeBlockadeInfo') && modalSrc.includes('港湾封鎖・荒天で到着推定')
    && wikiSrc.includes('港湾封鎖') && wikiSrc.includes('港ごとの沿岸封鎖'),
    cnSummary.importText);
  // 監査（2026-12-24）: 受け入れ港が無い石炭輸入は鉄道備蓄へ直接届かない
  const stNoPort = mk(1943, 8);
  stNoPort.bases.forEach((b) => {
    if (b.owner === 'JP' && !b.riverPort && (b.portLv || 0) >= 3) b.owner = 'NEUTRAL';
  });
  stNoPort.tradeContracts = [{ id: 't_noport_coal', owner: 'JP', partner: 'MAN', resourceKey: 'coal', amountPerTurn: 500, status: 'active' }];
  trade.ensureTradePools(stNoPort);
  stNoPort.tradePools.MAN.coal.stock = 1000;
  stNoPort.tradePoolTurn = stNoPort.currentTurn;
  const railBefore = stNoPort.historical.railStock.JP.coal;
  trade.processTradeContracts(stNoPort, []);
  check('封鎖第2段階監査: 受け入れ港なしの石炭輸入は鉄道備蓄へ届かずプールも減らない',
    stNoPort.historical.railStock.JP.coal === railBefore
    && stNoPort.tradePools.MAN.coal.stock === 1000
    && stNoPort.tradePools.MAN.coal.lastDelivered === 0,
    JSON.stringify({ railBefore, railAfter: stNoPort.historical.railStock.JP.coal,
      pool: stNoPort.tradePools.MAN.coal.stock, delivered: stNoPort.tradePools.MAN.coal.lastDelivered }));
  // 監査: 戦時全陣営で接近率は下限0.05〜1.00・有限、敵圧の正確値P/Eを返さない
  const stWar = mk(1943, 8);
  [['JP', 'US'], ['JP', 'UK'], ['JP', 'CN'], ['JP', 'AU'], ['JP', 'NL'], ['DE', 'SU']]
    .forEach(([a, b]) => setWar(stWar, a, b));
  let approachOk = true;
  for (const side of ['JP', 'US', 'UK', 'CN', 'AU', 'NL', 'SU', 'DE']) {
    const r = hist.seaSupplyArrival(stWar, side);
    for (const v of Object.values(r.byBase)) {
      if (!Number.isFinite(v.approachRate) || v.approachRate < 0.05 || v.approachRate > 1
        || v.P !== undefined || v.E !== undefined) approachOk = false;
    }
    for (const e of r.edges) if (e.P !== undefined || e.E !== undefined) approachOk = false;
  }
  check('封鎖第2段階監査: 接近率は0.05〜1.00で敵圧の正確値を返さない', approachOk);
} catch (e) { check('封鎖第2段階回帰', false, e.stack); }

// 輸出側封鎖・輸入供与／英国オフマップへの港接近率接続（2026-12-24）
try {
  const hist = globalThis.SolomonHistorical;
  const trade = globalThis.SolomonStrategicTrade;
  const ai = globalThis.SolomonStrategicAI;
  const offmap = globalThis.SolomonStrategicOffmap;
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  const setWar = (st, a, b) => {
    const pair = st.historical.diplomacyPairs[[a, b].sort().join('-')];
    if (pair) { pair.war = true; pair.alignment = 'hostile'; }
  };
  const mk = (year, month) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = year; st.eraMonth = month;
    return st;
  };
  const patrolFleet = (id, owner, base, n = 12) => ({
    id, name: id, short: id, owner, type: 'DD', formation: 'double_column',
    lat: base.lat + 0.4, lon: base.lon + 0.4, dockedBaseId: null, mission: 'patrol',
    speedMode: 'cruise', fuel: 1000, maxFuel: 1200, waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: n }, (_, i) => ({ name: `${id}${i}`, classKey: 'kagero_dd', mods: [], airUnits: {} }))
  });
  // 平時は輸出側も満額、地図外供給国（独）は積出港なしで満額
  const stPeace = mk(1935, 1);
  check('輸出側封鎖: 平時は輸出係数・合算係数とも満額で独は地図外で不変',
    trade.tradeExportBlockadeInfo(stPeace, 'JP', 'NL', 'crudeOil').factor === 1
    && trade.tradeBlockadeInfo(stPeace, 'JP', 'NL', 'crudeOil').factor === 1
    && trade.tradeExportBlockadeInfo(stPeace, 'JP', 'DE', 'iron').factor === 1);
  // 輸入国の敵（米）が積出港（蘭印）近海を封鎖すると輸出係数が細る
  const mkExport = (withEnemy) => {
    const st = mk(1943, 8);
    setWar(st, 'JP', 'US');
    if (withEnemy) {
      st.bases.filter((b) => b.owner === 'NL' && !b.riverPort && (b.portLv || 0) >= 3)
        .forEach((b, i) => st.fleets.push(patrolFleet(`us_patrol_nl${i}`, 'US', b)));
    }
    return st;
  };
  const expSafe = trade.tradeBlockadeInfo(mkExport(false), 'JP', 'NL', 'crudeOil');
  const expBlocked = trade.tradeBlockadeInfo(mkExport(true), 'JP', 'NL', 'crudeOil');
  check('輸出側封鎖: 積出港近海の敵圧で輸出係数が細り合算へ効く',
    expBlocked.exportFactor < expSafe.exportFactor - 0.03
    && expBlocked.factor < expSafe.factor
    && Math.abs(expBlocked.factor - expBlocked.importFactor * expBlocked.exportFactor) < 1e-9,
    JSON.stringify({ safe: expSafe.exportFactor, blocked: expBlocked.exportFactor,
      importF: expBlocked.importFactor, worstSide: expBlocked.worstSide }));
  // 配送: 積出側封鎖で到着が減り、未達分は輸出枠在庫を消費しない
  const mkDelivery = (withEnemy) => {
    const st = mkExport(withEnemy);
    st.bases.forEach((b) => { if (b.owner === 'JP') b.crudeOil = 0; });
    st.tradeContracts = [{ id: 't_nl_crude', owner: 'JP', partner: 'NL', resourceKey: 'crudeOil', amountPerTurn: 500, status: 'active' }];
    trade.ensureTradePools(st);
    st.tradePools.NL.crudeOil.stock = 2000;
    st.tradePoolTurn = st.currentTurn;
    trade.processTradeContracts(st, []);
    return { delivered: st.tradePools.NL.crudeOil.lastDelivered,
      poolStock: st.tradePools.NL.crudeOil.stock,
      exportFactor: st.tradePools.NL.crudeOil.lastExportFactor };
  };
  const delSafe = mkDelivery(false);
  const delBlocked = mkDelivery(true);
  check('輸出側封鎖: 積出側封鎖で配送が減り未達分はプールを消費しない',
    delSafe.delivered > 0 && delBlocked.delivered < delSafe.delivered
    && delBlocked.poolStock > delSafe.poolStock && delBlocked.exportFactor < 1,
    JSON.stringify({ delSafe, delBlocked }));
  // 輸入・供与補充: 受入港（蘭印）近海の敵圧で補充係数が細る
  const mkImport = (withEnemy) => {
    const st = mk(1942, 1);
    setWar(st, 'JP', 'NL'); setWar(st, 'JP', 'US'); setWar(st, 'JP', 'UK');
    if (withEnemy) {
      st.bases.filter((b) => b.owner === 'NL' && !b.riverPort && (b.portLv || 0) >= 2)
        .forEach((b, i) => st.fleets.push(patrolFleet(`jp_patrol_nl${i}`, 'JP', b)));
    }
    return ai.importBlockadeInfo(st, 'NL', 'US');
  };
  const impSafe = mkImport(false);
  const impBlocked = mkImport(true);
  check('輸入供与封鎖: 受入港近海の敵圧で補充係数が細る',
    impBlocked.recipientFactor < impSafe.recipientFactor - 0.03
    && impBlocked.factor < impSafe.factor,
    JSON.stringify({ safe: impSafe.factor, blocked: impBlocked.factor,
      recipientSafe: impSafe.recipientFactor, recipientBlocked: impBlocked.recipientFactor }));
  // 英国オフマップ: 正面港（シンガポール・香港）が封鎖圧を受けると到着港が振り替わり、
  // 全到着港が封鎖圧を受けると輸送進捗が細る
  const mkUk = (patrolIds) => {
    const st = mk(1941, 6);
    setWar(st, 'JP', 'UK');
    // 1艦隊の圧力には上限があるため、封鎖は複数哨戒艦隊で置く
    patrolIds.forEach((id, i) => {
      for (let k = 0; k < 4; k++) st.fleets.push(patrolFleet(`jp_patrol_uk${i}_${k}`, 'JP', byId(st, id), 16));
    });
    return st;
  };
  const ukSafe = offmap.ukOffmapArrivalInfo(mkUk([]));
  const ukFrontBlocked = offmap.ukOffmapArrivalInfo(mkUk(['singapore', 'hong_kong']));
  const mkUkTransit = (patrolIds) => {
    const st = mkUk(patrolIds);
    ai.ensureUkOffmap(st);
    st.ukOffmap.queue.push({ id: 'ukoff_blockade_test', kind: 'aircraft', itemKey: 'uk_buffalo_1',
      itemName: 'バッファロー', lotSize: 6, phase: 'transit', daysLeft: 45, totalDays: 45 });
    ai.processUkOffmap(st, [], 3);
    return st.ukOffmap.queue[0]?.daysLeft;
  };
  const ukTransitSafe = mkUkTransit([]);
  const ukTransitBlocked = mkUkTransit(offmap.UK_OFFMAP.arrivalPortsEarly);
  check('英国オフマップ封鎖: 正面港封鎖で到着港が振り替わり全港封鎖で輸送が細る',
    ukSafe.port?.id === 'singapore'
    && ukFrontBlocked.port && !['singapore', 'hong_kong'].includes(ukFrontBlocked.port.id)
    && ukTransitBlocked > ukTransitSafe,
    JSON.stringify({ safePort: ukSafe.port?.id, blockedPort: ukFrontBlocked.port?.id,
      ukTransitSafe, ukTransitBlocked }));
} catch (e) { check('輸出側封鎖回帰', false, e.stack); }

// 輸出側封鎖監査（2026-12-24）: 港が無い場合の満額戻り・満州Lv2積出港・
// タイ同盟条件・英国到着港なしとETA
try {
  const hist = globalThis.SolomonHistorical;
  const trade = globalThis.SolomonStrategicTrade;
  const ai = globalThis.SolomonStrategicAI;
  const offmap = globalThis.SolomonStrategicOffmap;
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  const setWar = (st, a, b) => {
    const pair = st.historical.diplomacyPairs[[a, b].sort().join('-')];
    if (pair) { pair.war = true; pair.alignment = 'hostile'; }
  };
  const mk = (year, month) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = year; st.eraMonth = month;
    return st;
  };
  const patrolFleet = (id, owner, base, n = 16) => ({
    id, name: id, short: id, owner, type: 'DD', formation: 'double_column',
    lat: base.lat + 0.4, lon: base.lon + 0.4, dockedBaseId: null, mission: 'patrol',
    speedMode: 'cruise', fuel: 1000, maxFuel: 1200, waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: n }, (_, i) => ({ name: `${id}${i}`, classKey: 'kagero_dd', mods: [], airUnits: {} }))
  });
  // 満州の積出港はLv2（安東・営口）のみ。Lv2港を含めないと常時満額になる
  const stMan = mk(1944, 6); setWar(stMan, 'JP', 'US');
  stMan.bases.filter((b) => b.owner === 'MAN' && !b.riverPort && (b.portLv || 0) >= 2)
    .forEach((b, i) => stMan.fleets.push(patrolFleet(`us_patrol_man${i}`, 'US', b)));
  check('輸出側封鎖監査: 満州Lv2積出港の封鎖で輸出係数が細る',
    trade.tradeExportBlockadeInfo(stMan, 'JP', 'MAN', 'coal').factor < 0.95,
    JSON.stringify(trade.tradeExportBlockadeInfo(stMan, 'JP', 'MAN', 'coal').factor));
  // 積出港・受入港が無い場合は満額に戻らない
  const stNoPort = mk(1943, 8); setWar(stNoPort, 'JP', 'US');
  stNoPort.bases.forEach((b) => {
    if (b.owner === 'NL' && !b.riverPort && (b.portLv || 0) >= 2) b.owner = 'NEUTRAL';
  });
  const noExport = trade.tradeExportBlockadeInfo(stNoPort, 'JP', 'NL', 'crudeOil');
  const noRecipient = ai.importBlockadeInfo(stNoPort, 'NL', 'US');
  check('輸出側封鎖監査: 積出港・受入港なしで係数が満額に戻らない',
    Math.abs(noExport.factor - 0.625) < 1e-9 && noRecipient.recipientFactor === 0.5,
    JSON.stringify({ exportFactor: noExport.factor, recipientFactor: noRecipient.recipientFactor }));
  // タイ同盟条件（日タイ同盟・両国とも米英と交戦）で受入港封鎖が効く
  const mkThai = (withEnemy) => {
    const st = mk(1942, 1);
    const pair = st.historical.diplomacyPairs[['JP', 'TH'].sort().join('-')];
    if (pair) { pair.war = false; pair.alignment = 'ally'; }
    setWar(st, 'JP', 'US'); setWar(st, 'JP', 'UK'); setWar(st, 'TH', 'US'); setWar(st, 'TH', 'UK');
    if (withEnemy) {
      st.bases.filter((b) => b.owner === 'TH' && !b.riverPort && (b.portLv || 0) >= 2)
        .forEach((b, i) => st.fleets.push(patrolFleet(`us_patrol_th${i}`, 'US', b)));
    }
    return ai.importBlockadeInfo(st, 'TH', 'JP');
  };
  const thaiSafe = mkThai(false), thaiBlocked = mkThai(true);
  check('輸入供与封鎖監査: タイ同盟条件で受入港封鎖が効く',
    thaiSafe.factor > 0.9 && thaiBlocked.factor < thaiSafe.factor - 0.03,
    JSON.stringify({ safe: thaiSafe.factor, blocked: thaiBlocked.factor }));
  // 英国到着港なし: 下限係数・帯「到着港なし」・ETAなし
  const stUkNone = mk(1941, 6); setWar(stUkNone, 'JP', 'UK');
  offmap.UK_OFFMAP.arrivalPortsEarly.forEach((id) => { const b = byId(stUkNone, id); if (b) b.owner = 'JP'; });
  ai.ensureUkOffmap(stUkNone);
  stUkNone.ukOffmap.queue.push({ id: 'ukoff_none_test', kind: 'aircraft', itemKey: 'uk_buffalo_1',
    itemName: 'バッファロー', lotSize: 6, phase: 'transit', daysLeft: 45, totalDays: 45, tonnage: 5400, attrition: 0 });
  const ukNone = offmap.ukOffmapArrivalInfo(stUkNone);
  const ukNoneSummary = ai.ukOffmapSummary(stUkNone);
  check('英国オフマップ監査: 到着港なしで下限係数・帯表示・ETAなし',
    ukNone.port === null && ukNone.factor === 0.5
    && ukNoneSummary.arrivalApproach.band === '到着港なし'
    && ukNoneSummary.queue[0]?.etaDays === null,
    JSON.stringify({ factor: ukNone.factor, band: ukNoneSummary.arrivalApproach.band,
      eta: ukNoneSummary.queue[0]?.etaDays }));
  // 英国ETA: 建造中も封鎖で伸び、複数輸送ジョブは容量配分で後続が遅れる
  const mkUkEta = (blocked) => {
    const st = mk(1941, 6); setWar(st, 'JP', 'UK');
    if (blocked) {
      offmap.UK_OFFMAP.arrivalPortsEarly.forEach((id, i) => {
        for (let k = 0; k < 4; k++) st.fleets.push(patrolFleet(`jp_patrol_eta${i}_${k}`, 'JP', byId(st, id)));
      });
    }
    ai.ensureUkOffmap(st);
    st.ukOffmap.queue.push(
      { id: 'ukoff_eta_build', kind: 'aircraft', itemKey: 'uk_buffalo_1', itemName: 'バッファロー',
        lotSize: 6, phase: 'building', daysLeft: 60, totalDays: 60, tonnage: 5400, attrition: 0 },
      { id: 'ukoff_eta_t1', kind: 'aircraft', itemKey: 'uk_buffalo_1', itemName: 'バッファロー',
        lotSize: 20, phase: 'transit', daysLeft: 45, totalDays: 45, tonnage: 18000, attrition: 0 },
      { id: 'ukoff_eta_t2', kind: 'aircraft', itemKey: 'uk_buffalo_1', itemName: 'バッファロー',
        lotSize: 20, phase: 'transit', daysLeft: 45, totalDays: 45, tonnage: 18000, attrition: 0 });
    return ai.ukOffmapSummary(st).queue.map((q) => q.etaDays);
  };
  const etaSafe = mkUkEta(false), etaBlocked = mkUkEta(true);
  check('英国オフマップ監査: 建造中ETAも封鎖で伸び後続ジョブが遅れる',
    etaBlocked[0] > etaSafe[0] && etaSafe[2] > etaSafe[1],
    JSON.stringify({ etaSafe, etaBlocked }));
} catch (e) { check('輸出側封鎖監査回帰', false, e.stack); }



// 封鎖第3段階（2026-12-24）: 補給遮断加算・孤立撤収・敵孤立放置・鼠輸送
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  const mkSolomon = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = 1943; st.eraMonth = 8; st.currentTurn = 200;
    // 鼠輸送見積もりは港湾天候倍率を使うため、前段テストが残した
    // 天候日付・seed（新規ゲームでは時刻依存）に結果を左右されないよう固定する。
    st.weatherSeed = globalThis.SolomonWeather.DEFAULT_SEED;
    globalThis.SolomonWeather.setDate(8, 15, 1943, st.weatherSeed);
    for (const o of ['US', 'UK', 'AU', 'NL']) {
      const pair = st.historical.diplomacyPairs[['JP', o].sort().join('-')];
      if (pair) { pair.war = true; pair.alignment = 'hostile'; }
    }
    for (const id of ['kolombangara', 'buin', 'bougainville', 'rabaul', 'santa_isabel']) byId(st, id).owner = 'JP'; // レカタ湾は1943年10月まで日本保持
    for (const id of ['new_georgia', 'vella_lavella', 'guadalcanal']) {
      byId(st, id).owner = 'US'; byId(st, id).airbaseLv = 3;
      byId(st, id).airUnits = { f4f_4: 60 };
    }
    byId(st, 'kolombangara').airbaseLv = 1;
    byId(st, 'kolombangara').groundUnits = [{ id: 'g_kolo3', owner: 'JP', manpower: 5000, equipment: {} }];
    byId(st, 'kolombangara').ammo = 0; byId(st, 'kolombangara').food = 0;
    byId(st, 'buin').ammo = 1000; byId(st, 'buin').food = 1000;
    return st;
  };
  const mkFleet = (id, base, classKey, n, type) => ({
    id, name: id, short: id, owner: 'JP', type, formation: 'double_column',
    lat: base.lat, lon: base.lon, dockedBaseId: base.id, mission: 'patrol',
    stance: 'cautious', speedMode: 'cruise', fuel: 1000, maxFuel: 1200,
    waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: n }, (_, i) => ({ name: `${id}${i}`, classKey, mods: [], airUnits: {} }))
  });
  // 補給遮断加算: ブインを経由する下流拠点があり、帯表示で評価される
  const stCut = mkSolomon();
  const cutBuin = ai.invasionSupplyCutInfo(stCut, 'US', byId(stCut, 'rabaul'));
  const cutKolo = ai.invasionSupplyCutInfo(stCut, 'US', byId(stCut, 'kolombangara'));
  check('封鎖第3段階: 中継拠点に補給遮断加算が付き孤立拠点は帯で判定される',
    cutBuin.downstreamCount >= 1 && cutBuin.cutScore > 0
    && Math.abs(cutKolo.bandRate * 10 - Math.round(cutKolo.bandRate * 10)) < 1e-9
    && cutKolo.isolated === true,
    JSON.stringify({ cutBuin, cutKolo }));
  const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('封鎖第3段階: 敵孤立・低価値・固守拠点は侵攻対象から外す放置判断がある',
    aiSrc.includes('bypassDefMenMin') && aiSrc.includes('cutInfo.cutScore - bypassPenalty'));
  // 孤立拠点の撤収: 残留守備を残して輸送艦隊で引き揚げ、到着で揚陸する
  const stEvac = mkSolomon();
  const evacFleet = mkFleet('jp_evac_tp', byId(stEvac, 'kolombangara'), 'tp_transport', 2, 'TP');
  stEvac.fleets.push(evacFleet);
  const evacLogs = [];
  const evacActed = ai.runAiIsolatedEvacuation(stEvac, 'JP', evacLogs, true);
  const aboard = (evacFleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const remaining = byId(stEvac, 'kolombangara').groundUnits
    .reduce((a, u) => a + (u.manpower || 0), 0);
  const evacDest = evacFleet.aiEvacuation && byId(stEvac, evacFleet.aiEvacuation.toId);
  check('封鎖第3段階: 孤立拠点から残留守備を残して撤収を開始する',
    evacActed >= 1 && aboard >= 400 && remaining >= 400 && Boolean(evacDest)
    && evacLogs.some((l) => l.includes('孤立拠点撤収')),
    JSON.stringify({ evacActed, aboard, remaining, dest: evacFleet.aiEvacuation?.toId }));
  if (evacDest) {
    evacFleet.lat = evacDest.lat; evacFleet.lon = evacDest.lon; evacFleet.waypoints = [];
    stEvac.currentTurn += 1;
    ai.runAiIsolatedEvacuation(stEvac, 'JP', [], false);
  }
  check('封鎖第3段階: 撤収艦隊は到着先へ入港して揚陸する',
    !evacFleet.aiEvacuation && evacFleet.dockedBaseId === evacDest?.id
    && !(evacFleet.troopLoad || []).length,
    JSON.stringify({ docked: evacFleet.dockedBaseId, dest: evacDest?.id }));
  // 鼠輸送（明示操作）: 高速艦隊で積載・出撃し、揚陸後に帰投する
  const stRat = mkSolomon();
  const ratFleet = mkFleet('jp_rat_dd', byId(stRat, 'buin'), 'kagero_dd', 4, 'DD');
  stRat.fleets.push(ratFleet);
  const ratQuote = api.ratTransportQuote(stRat, ratFleet, 'kolombangara');
  const ratStart = api.startRatTransport(stRat, ratFleet, 'kolombangara');
  check('封鎖第3段階: 鼠輸送は高速艦隊で弾薬・糧食を積んで出撃できる',
    ratQuote.ok && ratQuote.total >= 80 && ratStart.ok // 揚陸上限込み見積もり（監査2026-12-24）
    && ratFleet.ratTransport?.phase === 'outbound' && ratFleet.mission === 'avoid'
    && ratFleet.speedMode === 'max' && ratFleet.waypoints.length > 0
    && byId(stRat, 'buin').ammo < 1000,
    JSON.stringify({ ratQuote, ok: ratStart.ok, reason: ratStart.reason }));
  const koloAmmoBefore = byId(stRat, 'kolombangara').ammo;
  ratFleet.lat = byId(stRat, 'kolombangara').lat;
  ratFleet.lon = byId(stRat, 'kolombangara').lon;
  ratFleet.waypoints = [];
  const ratLogs = [];
  api.processRatTransports(stRat, ratLogs);
  check('封鎖第3段階: 鼠輸送は到着で自動揚陸して帰投へ移る',
    byId(stRat, 'kolombangara').ammo > koloAmmoBefore
    && ratFleet.ratTransport?.phase === 'return'
    && ratLogs.some((l) => l.includes('鼠輸送揚陸')),
    JSON.stringify({ ammo: byId(stRat, 'kolombangara').ammo, phase: ratFleet.ratTransport?.phase }));
  ratFleet.lat = byId(stRat, 'buin').lat; ratFleet.lon = byId(stRat, 'buin').lon;
  ratFleet.waypoints = []; stRat.currentTurn += 1;
  api.processRatTransports(stRat, []);
  check('封鎖第3段階: 鼠輸送は帰投して任務・速度モードを戻す',
    !ratFleet.ratTransport && ratFleet.dockedBaseId === 'buin'
    && ratFleet.mission === 'patrol' && ratFleet.speedMode === 'cruise',
    JSON.stringify({ docked: ratFleet.dockedBaseId, mission: ratFleet.mission }));
  // 鼠輸送の制限: 低速・大型艦混成と補給の通る宛先は不可
  const stRatNg = mkSolomon();
  const bbFleet = mkFleet('jp_rat_bb', byId(stRatNg, 'buin'), 'yamato_bb', 1, 'BB');
  stRatNg.fleets.push(bbFleet);
  const ddFleet2 = mkFleet('jp_rat_dd2', byId(stRatNg, 'buin'), 'kagero_dd', 2, 'DD');
  stRatNg.fleets.push(ddFleet2);
  check('封鎖第3段階: 鼠輸送は大型艦混成と補給の通る宛先を拒否する',
    !api.ratTransportQuote(stRatNg, bbFleet, 'kolombangara').ok
    && !api.ratTransportQuote(stRatNg, ddFleet2, 'rabaul').ok);
  // AI鼠輸送: 孤立拠点へ自発実施し、同時1任務に限る
  const stAiRat = mkSolomon();
  const aiRatFleet = mkFleet('jp_ai_rat_dd', byId(stAiRat, 'buin'), 'kagero_dd', 4, 'DD');
  stAiRat.fleets.push(aiRatFleet);
  const aiRatActed = ai.runAiRatTransport(stAiRat, 'JP', []);
  const aiRatAgain = ai.runAiRatTransport(stAiRat, 'JP', []);
  check('封鎖第3段階: AIが鼠輸送を自発実施し同時1任務に限る',
    aiRatActed === 1 && aiRatFleet.ratTransport?.targetId === 'kolombangara' && aiRatAgain === 0,
    JSON.stringify({ aiRatActed, aiRatAgain, target: aiRatFleet.ratTransport?.targetId }));
  // 高速艦輸送への切替（監査2026-12-31 H2）: 船団が保持した宛先へ
  // 護衛側の高速艦隊が鼠輸送を優先し、優先権は消費される。
  // 失効した優先権は消去される。
  const stPrefRat = mkSolomon();
  const prefConvoy = mkFleet('jp_pref_convoy', byId(stPrefRat, 'buin'), 'kagero_dd', 1, 'TP');
  prefConvoy.aiPreferRatTransport = { destId: 'kolombangara' };
  stPrefRat.fleets.push(prefConvoy);
  const prefDd = mkFleet('jp_pref_dd', byId(stPrefRat, 'buin'), 'kagero_dd', 4, 'DD');
  stPrefRat.fleets.push(prefDd);
  const prefActed = ai.runAiRatTransport(stPrefRat, 'JP', []);
  check('高速艦切替: 船団の宛先へ高速艦隊が鼠輸送し優先権を消費する',
    prefActed === 1
    && stPrefRat.fleets.some((f) => f.ratTransport?.targetId === 'kolombangara')
    && !prefConvoy.aiPreferRatTransport,
    JSON.stringify({ prefActed,
      ratFleets: stPrefRat.fleets.filter((f) => f.ratTransport)
        .map((f) => [f.id, f.ratTransport.targetId]),
      pref: prefConvoy.aiPreferRatTransport }));
  const stPrefExpire = mkSolomon();
  const expireConvoy = mkFleet('jp_expire_convoy', byId(stPrefExpire, 'buin'), 'kagero_dd', 1, 'TP');
  expireConvoy.aiPreferRatTransport = { destId: 'kolombangara',
    sinceTurn: (stPrefExpire.currentTurn || 1) - 9 };
  stPrefExpire.fleets.push(expireConvoy);
  ai.runAiRatTransport(stPrefExpire, 'JP', []);
  check('高速艦切替: 失効した優先権は消去される',
    !expireConvoy.aiPreferRatTransport,
    JSON.stringify(expireConvoy.aiPreferRatTransport));
  // セーブ互換: 有効な鼠輸送任務は保持され、宛先不明の任務は解かれる
  const savedRat = JSON.parse(api.exportStrategicSaveData(stAiRat));
  const savedFleet = savedRat.fleets.find((f) => f.id === 'jp_ai_rat_dd');
  const restoredRat = api.importStrategicSaveData(JSON.stringify(savedRat));
  const restoredFleet = restoredRat.fleets.find((f) => f.id === 'jp_ai_rat_dd');
  if (savedFleet?.ratTransport) savedFleet.ratTransport.targetId = 'no_such_base';
  const restoredBad = api.importStrategicSaveData(JSON.stringify(savedRat));
  check('封鎖第3段階: 鼠輸送任務はセーブ往復で保持され不正任務は解かれる',
    restoredFleet?.ratTransport?.targetId === 'kolombangara'
    && !restoredBad.fleets.find((f) => f.id === 'jp_ai_rat_dd')?.ratTransport,
    JSON.stringify({ restored: restoredFleet?.ratTransport }));
  // UI・wiki: 艦隊詳細に鼠輸送ボタン、wikiに説明
  const appSrc3 = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrc3 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('封鎖第3段階: 艦隊詳細に鼠輸送操作とwiki説明がある',
    appSrc3.includes('data-rat-target') && appSrc3.includes('btn-rat-cancel')
    && wikiSrc3.includes('鼠輸送'));
  // --- 封鎖第3段階監査（2026-12-24）回帰 ---
  // 鼠輸送: 燃料不足・既積載・撤収中は見積もりで拒否する
  const stRatAudit = mkSolomon();
  const auditFleet = mkFleet('jp_rat_audit', byId(stRatAudit, 'buin'), 'kagero_dd', 4, 'DD');
  stRatAudit.fleets.push(auditFleet);
  auditFleet.fuel = 0;
  const fuelNg = !api.ratTransportQuote(stRatAudit, auditFleet, 'kolombangara').ok;
  auditFleet.fuel = 1000; auditFleet.cargoLoad = { steel: 40 };
  const cargoNg = !api.ratTransportQuote(stRatAudit, auditFleet, 'kolombangara').ok;
  auditFleet.cargoLoad = {}; auditFleet.aiEvacuation = { fromId: 'buin', toId: 'rabaul', launchedTurn: 200 };
  const evacNg = !api.ratTransportQuote(stRatAudit, auditFleet, 'kolombangara').ok;
  auditFleet.aiEvacuation = null;
  check('封鎖第3段階監査: 鼠輸送は燃料不足・既積載・撤収中を拒否する',
    fuelNg && cargoNg && evacNg, JSON.stringify({ fuelNg, cargoNg, evacNg }));
  // 鼠輸送: 実積載と任務記録が一致し、揚陸で全量届く
  const ratAuditStart = api.startRatTransport(stRatAudit, auditFleet, 'kolombangara');
  const loadedAudit = (auditFleet.cargoLoad.ammo || 0) + (auditFleet.cargoLoad.food || 0);
  const recordedAudit = (auditFleet.ratTransport?.cargo.ammo || 0) + (auditFleet.ratTransport?.cargo.food || 0);
  auditFleet.lat = byId(stRatAudit, 'kolombangara').lat;
  auditFleet.lon = byId(stRatAudit, 'kolombangara').lon;
  auditFleet.waypoints = [];
  api.processRatTransports(stRatAudit, []);
  const leftAudit = (auditFleet.cargoLoad.ammo || 0) + (auditFleet.cargoLoad.food || 0);
  check('封鎖第3段階監査: 鼠輸送の実積載・記録・揚陸量が一致する',
    ratAuditStart.ok && loadedAudit === recordedAudit && loadedAudit >= 20
    && byId(stRatAudit, 'kolombangara').ammo + byId(stRatAudit, 'kolombangara').food >= loadedAudit
    && (leftAudit === 0 || auditFleet.ratTransport?.phase === 'outbound'),
    JSON.stringify({ loadedAudit, recordedAudit, leftAudit, phase: auditFleet.ratTransport?.phase }));
  // 統合・分離は鼠輸送中を拒否する
  const shipApiAudit = globalThis.SolomonShips;
  const donorAudit = mkFleet('jp_rat_donor', byId(stRatAudit, 'kolombangara'), 'yamato_bb', 1, 'BB');
  stRatAudit.fleets.push(donorAudit);
  check('封鎖第3段階監査: 鼠輸送中の統合・分離を拒否する',
    !shipApiAudit.mergeFleets(auditFleet, donorAudit, stRatAudit).ok
    && !shipApiAudit.splitFleet(auditFleet, [0], stRatAudit).ok);
  // 撤収: 同盟部隊だけでは候補化せず、部分揚陸では任務を保持する
  const stEvacAudit = mkSolomon();
  byId(stEvacAudit, 'kolombangara').groundUnits = [
    { id: 'g_ally_only', owner: 'MAN', manpower: 5000, equipment: {} }];
  const evacFleetAudit = mkFleet('jp_evac_audit', byId(stEvacAudit, 'kolombangara'), 'tp_transport', 2, 'TP');
  stEvacAudit.fleets.push(evacFleetAudit);
  const allyOnlyActed = ai.runAiIsolatedEvacuation(stEvacAudit, 'JP', [], true);
  check('封鎖第3段階監査: 撤収は同盟部隊を自軍守備に数えない',
    allyOnlyActed === 0 && !evacFleetAudit.aiEvacuation
    && !(evacFleetAudit.troopLoad || []).length,
    JSON.stringify({ allyOnlyActed }));
  const stEvacPartial = mkSolomon();
  const evacPartialFleet = mkFleet('jp_evac_partial', byId(stEvacPartial, 'kolombangara'), 'tp_transport', 2, 'TP');
  stEvacPartial.fleets.push(evacPartialFleet);
  ai.runAiIsolatedEvacuation(stEvacPartial, 'JP', [], true);
  const evacPartialDest = evacPartialFleet.aiEvacuation
    && byId(stEvacPartial, evacPartialFleet.aiEvacuation.toId);
  if (evacPartialDest) {
    evacPartialDest.portLv = 1;
    evacPartialFleet.lat = evacPartialDest.lat; evacPartialFleet.lon = evacPartialDest.lon;
    evacPartialFleet.waypoints = [];
    stEvacPartial.currentTurn += 1;
    ai.runAiIsolatedEvacuation(stEvacPartial, 'JP', [], false);
  }
  const partialRemaining = (evacPartialFleet.troopLoad || [])
    .reduce((a, u) => a + (u.manpower || 0), 0);
  check('封鎖第3段階監査: 撤収の部分揚陸では任務を保持して再試行する',
    !evacPartialDest || partialRemaining === 0 || Boolean(evacPartialFleet.aiEvacuation),
    JSON.stringify({ partialRemaining, op: evacPartialFleet.aiEvacuation }));
  // セーブ正規化: 不正な撤収任務・クールダウン・未来の開始ターンを直す
  const savedAudit = JSON.parse(api.exportStrategicSaveData(stRatAudit));
  const savedAuditFleet = savedAudit.fleets.find((f) => f.id === 'jp_rat_audit');
  if (savedAuditFleet?.ratTransport) savedAuditFleet.ratTransport.launchedTurn = 99999;
  savedAuditFleet.aiEvacuation = { fromId: 'buin', toId: 'no_such_base', launchedTurn: 99999 };
  savedAudit.aiEvacuationCooldown = { 'JP:kolombangara': 'abc' };
  savedAudit.aiRatCooldown = 'broken';
  const restoredAudit = api.importStrategicSaveData(JSON.stringify(savedAudit));
  const restoredAuditFleet = restoredAudit.fleets.find((f) => f.id === 'jp_rat_audit');
  check('封鎖第3段階監査: 撤収任務・クールダウン・開始ターンを正規化する',
    !restoredAuditFleet?.aiEvacuation
    && (restoredAuditFleet?.ratTransport?.launchedTurn ?? 0) <= restoredAudit.currentTurn
    && Number.isFinite(restoredAudit.aiEvacuationCooldown?.['JP:kolombangara'])
    && typeof restoredAudit.aiRatCooldown === 'object',
    JSON.stringify({ op: restoredAuditFleet?.aiEvacuation,
      launched: restoredAuditFleet?.ratTransport?.launchedTurn,
      cd: restoredAudit.aiEvacuationCooldown }));
  // 遮断加算: 下流の自軍部隊を数えず、拠点数項も帯で重み付けする
  const histAudit = globalThis.SolomonHistorical;
  const origArrival = histAudit.seaSupplyArrival;
  const stCutAudit = mkSolomon();
  const downstreamAudit = byId(stCutAudit, 'buin');
  downstreamAudit.groundUnits = [{ id: 'g_us_down', owner: 'US', manpower: 6000, equipment: {} }];
  histAudit.seaSupplyArrival = () => ({ byBase: {
    rabaul: { rate: 0.9, path: ['rabaul'] },
    buin: { rate: 0.1, path: ['rabaul', 'buin'] }
  } });
  let cutAudit = null;
  try { cutAudit = ai.invasionSupplyCutInfo(stCutAudit, 'US', byId(stCutAudit, 'rabaul')); }
  finally { histAudit.seaSupplyArrival = origArrival; }
  check('封鎖第3段階監査: 遮断加算は下流の攻撃側部隊と無重み拠点数を数えない',
    cutAudit && cutAudit.cutScore < 30,
    JSON.stringify({ cutAudit }));
  // 表示・判断細部: 鼠輸送候補ゼロ理由と遮断加算の限界価値化（2026-12-26）
  const stRatInfo = mkSolomon();
  const ratInfoFleet = mkFleet('jp_rat_info_dd', byId(stRatInfo, 'buin'), 'kagero_dd', 4, 'DD');
  stRatInfo.fleets.push(ratInfoFleet);
  const ratInfoOk = api.ratTransportCandidateInfo(stRatInfo, ratInfoFleet);
  check('表示細部: 鼠輸送候補ありは総数・適格・理由なしでラッパーと一致する',
    ratInfoOk.eligibleFleet && ratInfoOk.zeroReason === null
    && ratInfoOk.totalCandidates === ratInfoOk.candidates.length && ratInfoOk.totalCandidates >= 1
    && ratInfoOk.candidates.some((x) => x.base.id === 'kolombangara')
    && api.ratTransportCandidates(stRatInfo, ratInfoFleet).length === ratInfoOk.totalCandidates,
    JSON.stringify({ total: ratInfoOk.totalCandidates }));
  check('表示細部: 鼠輸送見積もりは理由コードを持つ',
    api.ratTransportQuote(stRatInfo, ratInfoFleet, 'guadalcanal').reasonCode === 'target_not_friendly'
    && api.ratTransportQuote(stRatInfo, ratInfoFleet, 'rabaul', { arrivalRate: 0.9 }).reasonCode === 'arrival_sufficient'
    && api.ratTransportQuote(stRatInfo, ratInfoFleet, 'tokyo', { arrivalRate: 0.2 }).reasonCode === 'out_of_range');
  const bbInfoFleet = mkFleet('jp_rat_info_bb', byId(stRatInfo, 'buin'), 'yamato_bb', 1, 'BB');
  stRatInfo.fleets.push(bbInfoFleet);
  const ratInfoIneligible = api.ratTransportCandidateInfo(stRatInfo, bbInfoFleet);
  ratInfoFleet.fuel = 0;
  const ratInfoLowFuel = api.ratTransportCandidateInfo(stRatInfo, ratInfoFleet);
  ratInfoFleet.fuel = 1000;
  check('表示細部: 艦隊側前提を宛先より先に判定し不適格艦隊は適格扱いしない',
    !ratInfoIneligible.eligibleFleet && ratInfoIneligible.zeroReason.code === 'ineligible_ships'
    && !ratInfoLowFuel.eligibleFleet && ratInfoLowFuel.zeroReason.code === 'low_fuel',
    JSON.stringify({ ratInfoIneligible: ratInfoIneligible.zeroReason, ratInfoLowFuel: ratInfoLowFuel.zeroReason }));
  // 理由の優先順位は到達率を差し替えて決定的に見る（敵港は集計に入れない）
  const origArrivalRat = hist.seaSupplyArrival;
  const withRates = (rates, fn) => {
    hist.seaSupplyArrival = () => ({ byBase: Object.fromEntries(
      Object.entries(rates).map(([id, rate]) => [id, { rate, path: [id] }])) });
    try { return fn(); } finally { hist.seaSupplyArrival = origArrivalRat; }
  };
  byId(stRatInfo, 'buin').ammo = 100; byId(stRatInfo, 'buin').food = 100;
  const ratInfoBlocked = withRates({ kolombangara: 0.2, guadalcanal: 0.1 },
    () => api.ratTransportCandidateInfo(stRatInfo, ratInfoFleet));
  byId(stRatInfo, 'buin').ammo = 1000; byId(stRatInfo, 'buin').food = 1000;
  const ratInfoOutRange = withRates({ tokyo: 0.2, guadalcanal: 0.1 },
    () => api.ratTransportCandidateInfo(stRatInfo, ratInfoFleet));
  const ratInfoNoDemand = withRates({ guadalcanal: 0.1 },
    () => api.ratTransportCandidateInfo(stRatInfo, ratInfoFleet));
  check('表示細部: 鼠輸送候補ゼロ理由は需要港の阻害・圏外・不要の優先順で敵名を出さない',
    ratInfoBlocked.zeroReason.code === 'demand_blocked'
    && ratInfoBlocked.zeroReason.reasonCode === 'home_stock_insufficient'
    && ratInfoBlocked.zeroReason.targetId === 'kolombangara'
    && ratInfoOutRange.zeroReason.code === 'demand_out_of_range'
    && ratInfoOutRange.zeroReason.targetId === 'tokyo' && ratInfoOutRange.zeroReason.distNm > 1200
    && ratInfoNoDemand.zeroReason.code === 'no_demand_in_range'
    && [ratInfoBlocked, ratInfoOutRange, ratInfoNoDemand]
      .every((x) => !x.zeroReason.text.includes(byId(stRatInfo, 'guadalcanal').short)),
    JSON.stringify({ blocked: ratInfoBlocked.zeroReason, out: ratInfoOutRange.zeroReason,
      noDemand: ratInfoNoDemand.zeroReason }));
  check('表示細部: 艦隊詳細は候補ゼロ理由1行と候補5件以上のほかN件を出す',
    appSrc3.includes('ratTransportCandidateInfo') && appSrc3.includes('鼠輸送: 候補なし')
    && appSrc3.includes('totalCandidates >= 5') && appSrc3.includes('ほか${ratInfo.totalCandidates'));
  // 遮断Δ: 代替経路のある下流はΔゼロ、唯一の中継は大Δで上限内・帯粒度
  const stCutDelta = mkSolomon();
  const cutDeltaBuin = ai.invasionSupplyCutInfo(stCutDelta, 'US', byId(stCutDelta, 'buin'));
  const cutDeltaRabaul = ai.invasionSupplyCutInfo(stCutDelta, 'US', byId(stCutDelta, 'rabaul'));
  check('表示細部: 遮断加算はΔゼロなら0・大Δのラバウルは放置閾値を超え上限内',
    cutDeltaBuin.downstreamCount >= 1 && cutDeltaBuin.downstreamDelta === 0
    && cutDeltaBuin.cutScore === 0
    && cutDeltaRabaul.downstreamDelta > 0 && cutDeltaRabaul.cutScore > 80
    && cutDeltaRabaul.cutScore <= 260
    && cutDeltaRabaul.freshnessConfidence >= 0.75
    && cutDeltaRabaul.freshnessConfidence <= 1,
    JSON.stringify({ cutDeltaBuin, cutDeltaRabaul }));
  // 遮断Δ鮮度割引（2027-01-01）: 未偵察は信頼係数0.75、偵察鮮度が
  // 上がれば係数とcutScoreが増える（下流価値側へは重ねない）
  const stCutFresh = mkSolomon();
  const cutUnseen = ai.invasionSupplyCutInfo(stCutFresh, 'US', byId(stCutFresh, 'rabaul'));
  const rabaulFresh = byId(stCutFresh, 'rabaul');
  rabaulFresh.intel = rabaulFresh.intel || {};
  rabaulFresh.intel.US = { everInspected: true, detailLevel: 2,
    lastTurn: stCutFresh.currentTurn || 1,
    estDefenderMen: 6000, estPortLv: 4, estAirbaseLv: 3,
    estIndustryLv: 6, estAirCount: 40, estBerthedShips: 8 };
  const cutSeen = ai.invasionSupplyCutInfo(stCutFresh, 'US', rabaulFresh);
  check('AI経済残り: 遮断Δ鮮度割引は未偵察0.75・偵察で信頼係数が上がる',
    cutUnseen.freshnessConfidence === 0.75
    && cutSeen.freshnessConfidence > cutUnseen.freshnessConfidence
    && cutSeen.freshnessConfidence <= 1
    && cutSeen.downstreamDelta > cutUnseen.downstreamDelta,
    JSON.stringify({ unseen: [cutUnseen.freshnessConfidence, cutUnseen.downstreamDelta, cutUnseen.cutScore],
      seen: [cutSeen.freshnessConfidence, cutSeen.downstreamDelta, cutSeen.cutScore] }));
  // 反実仮想は状態・通常キャッシュを汚染しない
  const arrivalBefore = hist.seaSupplyArrival(stCutDelta, 'JP');
  const arrivalCounter = hist.seaSupplyArrival(stCutDelta, 'JP',
    { ownerOverride: { rabaul: 'US' } });
  const arrivalAfter = hist.seaSupplyArrival(stCutDelta, 'JP');
  check('表示細部: 所有者上書きは状態を変えず通常キャッシュを汚染しない',
    byId(stCutDelta, 'rabaul').owner === 'JP' && arrivalBefore === arrivalAfter
    && arrivalCounter !== arrivalBefore);
  // 下流なしは反実仮想を計算せず、目標別キャッシュは評価内だけで効く・上限260
  let arrivalCalls = 0;
  hist.seaSupplyArrival = (stArg, sideArg, optsArg) => {
    arrivalCalls += 1;
    const counter = Boolean(optsArg?.ownerOverride);
    return { byBase: Object.fromEntries(stArg.bases.map((b) => [b.id,
      { rate: counter ? 0 : 1, path: ['rabaul', b.id] }])) };
  };
  let cutCap = null, cutCapAgain = null, callsAfterCap = 0, cutNoDownstream = null, callsNoDownstream = 0;
  try {
    const cutCache = new Map();
    cutCap = ai.invasionSupplyCutInfo(stCutDelta, 'US', byId(stCutDelta, 'rabaul'), cutCache);
    cutCapAgain = ai.invasionSupplyCutInfo(stCutDelta, 'US', byId(stCutDelta, 'rabaul'), cutCache);
    callsAfterCap = arrivalCalls;
    arrivalCalls = 0;
    hist.seaSupplyArrival = () => { arrivalCalls += 1; return { byBase: {} }; };
    cutNoDownstream = ai.invasionSupplyCutInfo(stCutDelta, 'US', byId(stCutDelta, 'kolombangara'));
    callsNoDownstream = arrivalCalls;
  } finally { hist.seaSupplyArrival = origArrivalRat; }
  check('表示細部: 遮断加算は上限260・評価内キャッシュ再利用・下流なしは反実仮想なし',
    cutCap.cutScore === 260 && cutCapAgain.cutScore === 260 && callsAfterCap === 2
    && cutNoDownstream.downstreamCount === 0 && callsNoDownstream === 1,
    JSON.stringify({ cutCap, callsAfterCap, callsNoDownstream }));
  // 軽量化回帰（ratesOnly・署名省略・同盟集合候補先行・鼠輸送受け渡し）
  const sameRates = (x, y) => {
    const ids = Object.keys(x.byBase);
    return ids.length === Object.keys(y.byBase).length && ids.every((id) => {
      const a = x.byBase[id], b = y.byBase[id];
      return b && a.rate === b.rate && a.sourceId === b.sourceId
        && JSON.stringify(a.path) === JSON.stringify(b.path)
        && JSON.stringify(a.bottleneck) === JSON.stringify(b.bottleneck);
    });
  };
  const stRates = mkSolomon();
  const ratesFirst = hist.seaSupplyArrival(stRates, 'JP', { ratesOnly: true });
  const normalAfterRates = hist.seaSupplyArrival(stRates, 'JP');
  const counterPlain = hist.seaSupplyArrival(stRates, 'JP',
    { ownerOverride: { rabaul: 'US' } });
  const counterRates = hist.seaSupplyArrival(stRates, 'JP',
    { ownerOverride: { rabaul: 'US' }, ratesOnly: true });
  const normalAgain = hist.seaSupplyArrival(stRates, 'JP');
  check('軽量化: ratesOnlyは通常・反実仮想ともbyBase一致で接近率null・辺なし・不汚染',
    sameRates(ratesFirst, normalAfterRates) && sameRates(counterRates, counterPlain)
    && ratesFirst.edges.length === 0 && counterRates.edges.length === 0
    && Object.values(ratesFirst.byBase)
      .every((v) => v.approachRate === null && v.approachCause === '')
    && Object.values(counterRates.byBase).every((v) => v.approachRate === null)
    && normalAfterRates.edges.length > 0
    && Object.values(normalAfterRates.byBase)
      .every((v) => Number.isFinite(v.approachRate))
    && normalAgain === normalAfterRates && byId(stRates, 'rabaul').owner === 'JP',
    JSON.stringify({ edges: normalAfterRates.edges.length,
      kolo: ratesFirst.byBase.kolombangara?.rate,
      koloNormal: normalAfterRates.byBase.kolombangara?.rate }));
  const stPeaceRates = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPeaceRates);
  const peaceRates = hist.seaSupplyArrival(stPeaceRates, 'UK', { ratesOnly: true });
  const peaceNormal = hist.seaSupplyArrival(stPeaceRates, 'UK');
  check('軽量化: 平時ratesOnlyも接近率nullで通常の満額キャッシュを汚染しない',
    Object.values(peaceRates.byBase)
      .every((v) => v.rate === 1 && v.approachRate === null)
    && peaceRates.edges.length === 0
    && Object.values(peaceNormal.byBase)
      .every((v) => v.rate === 1 && v.approachRate === 1),
    JSON.stringify({ bases: Object.keys(peaceRates.byBase).length }));
  // 侵攻遮断評価の反実仮想は ratesOnly で呼ばれる
  const stInvOpts = mkSolomon();
  const seenOpts = [];
  hist.seaSupplyArrival = (stArg, sideArg, optsArg) => {
    seenOpts.push(optsArg || null);
    return origArrivalRat(stArg, sideArg, optsArg);
  };
  try { ai.invasionSupplyCutInfo(stInvOpts, 'US', byId(stInvOpts, 'rabaul')); }
  finally { hist.seaSupplyArrival = origArrivalRat; }
  check('軽量化: 遮断加算の反実仮想はratesOnlyで計算される',
    seenOpts.length === 2 && !seenOpts[0]
    && seenOpts[1]?.ratesOnly === true && Boolean(seenOpts[1]?.ownerOverride),
    JSON.stringify(seenOpts));
  // 同盟集合（候補先行）: 拠点実在・艦隊のみ実在・所有者上書きで実在する
  // 同盟国が従来どおり効き、中立・敵中継や不在同盟国と混同しない
  const mkAllyState = (midOwner, fleetOwner = null) => {
    const pairs = {};
    for (const o of ['US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU']) {
      pairs[['JP', o].sort().join('-')] = { alignment: 'neutral', war: false, access: false, relation: 0 };
    }
    pairs['JP-US'] = { alignment: 'hostile', war: true, access: false, relation: 0 };
    pairs['JP-MAN'] = { alignment: 'puppet', war: false, access: true, relation: 0 };
    pairs['JP-TH'] = { alignment: 'ally', war: false, access: true, relation: 0 };
    const base = (id, owner, lat, lon, extra = {}) => ({
      id, short: id, owner, lat, lon, zoneId: 'zone_test', tier: 3,
      portLv: 0, airbaseLv: 0, fortLevel: 0, riverPort: false,
      routes: [], landRoutes: [], airUnits: {}, groundUnits: [], industry: {},
      ...extra
    });
    const st = {
      currentTurn: 200, eraYear: 1943, eraMonth: 8,
      weatherSeed: globalThis.SolomonWeather.DEFAULT_SEED,
      bases: [
        base('ally_src', 'JP', 0, 140, { tier: 1, portLv: 5,
          landRoutes: [{ to: 'ally_mid', openedYear: 1900 }] }),
        base('ally_mid', midOwner, 0, 142, {
          landRoutes: [{ to: 'ally_src', openedYear: 1900 },
            { to: 'ally_dst', openedYear: 1900 }] }),
        base('ally_dst', 'JP', 0, 144, { portLv: 1,
          landRoutes: [{ to: 'ally_mid', openedYear: 1900 }] }),
        base('enemy_air', 'US', 1, 142, { airbaseLv: 3, airUnits: { f4f_4: 60 } })
      ],
      fleets: fleetOwner ? [{
        id: 'ally_fleet', owner: fleetOwner, mission: 'escort', lat: 0, lon: 142,
        dockedBaseId: null,
        ships: Array.from({ length: 4 }, (_, i) => (
          { name: `ally_dd${i}`, classKey: 'kagero_dd', mods: [] }))
      }] : [],
      autoConvoys: [],
      historical: { diplomacyPairs: pairs, railways: {} }
    };
    return st;
  };
  const allyBaseRate = hist.seaSupplyArrival(mkAllyState('MAN'), 'JP')
    .byBase.ally_dst.rate;
  const neutralMidRate = hist.seaSupplyArrival(mkAllyState('FR'), 'JP')
    .byBase.ally_dst.rate;
  const enemyMidRate = hist.seaSupplyArrival(mkAllyState('US'), 'JP')
    .byBase.ally_dst.rate;
  const overrideAllyRate = hist.seaSupplyArrival(mkAllyState('US'), 'JP',
    { ownerOverride: { ally_mid: 'MAN' }, ratesOnly: true }).byBase.ally_dst.rate;
  // 艦隊のみ実在する同盟国（MAN拠点なし）の護衛圧が辺通過率へ効く
  const fleetAllyState = mkAllyState('FR', 'MAN');
  fleetAllyState.bases = fleetAllyState.bases.filter((b) => b.id !== 'ally_mid');
  fleetAllyState.bases.forEach((b) => { b.landRoutes = []; });
  fleetAllyState.bases.find((b) => b.id === 'ally_src').routes = [{ to: 'ally_dst', kind: 'sea' }];
  fleetAllyState.bases.find((b) => b.id === 'ally_dst').routes = [{ to: 'ally_src', kind: 'sea' }];
  const fleetNeutralState = mkAllyState('FR', 'FR');
  fleetNeutralState.bases = fleetNeutralState.bases.filter((b) => b.id !== 'ally_mid');
  fleetNeutralState.bases.forEach((b) => { b.landRoutes = []; });
  fleetNeutralState.bases.find((b) => b.id === 'ally_src').routes = [{ to: 'ally_dst', kind: 'sea' }];
  fleetNeutralState.bases.find((b) => b.id === 'ally_dst').routes = [{ to: 'ally_src', kind: 'sea' }];
  const fleetAllyRate = hist.seaSupplyArrival(fleetAllyState, 'JP')
    .byBase.ally_dst.rate;
  const fleetNeutralRate = hist.seaSupplyArrival(fleetNeutralState, 'JP')
    .byBase.ally_dst.rate;
  // 中継係数（同盟1.0・中立0.6・敵0.35）の比で見る（辺圧力は共通）
  check('軽量化: 同盟集合は拠点・艦隊・上書きの実在で従来どおり効く',
    allyBaseRate > 0.4
    && Math.abs(neutralMidRate - allyBaseRate * 0.6) < 1e-9
    && Math.abs(enemyMidRate - allyBaseRate * 0.35) < 1e-9
    && Math.abs(overrideAllyRate - allyBaseRate) < 1e-9
    && fleetAllyRate > fleetNeutralRate + 0.03,
    JSON.stringify({ allyBaseRate, neutralMidRate, enemyMidRate,
      overrideAllyRate, fleetAllyRate, fleetNeutralRate }));
  // 改竄耐性: プロトタイプ名の拠点ID・未知陣営の仕込み外交ペア
  const renameMid = (st, newId) => {
    st.bases.forEach((b) => {
      if (b.id === 'ally_mid') b.id = newId;
      b.landRoutes.forEach((lr) => { if (lr.to === 'ally_mid') lr.to = newId; });
    });
    return st;
  };
  const toStringMidRate = hist.seaSupplyArrival(renameMid(mkAllyState('MAN'), 'toString'),
    'JP', { ownerOverride: { ally_dst: 'JP' }, ratesOnly: true }).byBase.ally_dst.rate;
  const protoMid = hist.seaSupplyArrival(renameMid(mkAllyState('MAN'), '__proto__'),
    'JP', { ratesOnly: true });
  const unknownAllyState = mkAllyState('XX');
  unknownAllyState.historical.diplomacyPairs['JP-XX']
    = { alignment: 'ally', war: false, access: true, relation: 0 };
  const unknownWarState = mkAllyState('XX');
  unknownWarState.historical.diplomacyPairs['JP-XX']
    = { alignment: 'hostile', war: true, access: false, relation: 0 };
  check('軽量化: プロトタイプ名拠点IDでも同盟中継とbyBase保持が壊れない',
    Math.abs(toStringMidRate - allyBaseRate) < 1e-9
    && Object.keys(protoMid.byBase).length === 4
    && Object.hasOwn(protoMid.byBase, '__proto__')
    && Object.getOwnPropertyDescriptor(protoMid.byBase, '__proto__').value.rate
      > protoMid.byBase.ally_dst.rate
    && Math.abs(protoMid.byBase.ally_dst.rate - allyBaseRate) < 1e-9
    && JSON.stringify(protoMid.byBase).includes('"__proto__"'),
    JSON.stringify({ toStringMidRate, keys: Object.keys(protoMid.byBase) }));
  check('軽量化: 未知陣営は仕込み外交ペアで同盟・交戦化しない',
    Math.abs(hist.seaSupplyArrival(unknownAllyState, 'JP').byBase.ally_dst.rate
      - neutralMidRate) < 1e-9
    && !hist.isAlliedPair('XX', 'JP', unknownAllyState)
    && !hist.isWarPair('XX', 'JP', unknownWarState),
    JSON.stringify({ ally: hist.isAlliedPair('XX', 'JP', unknownAllyState) }));
  // AI鼠輸送: 到達率は候補判定の1回だけで、開始側で再計算しない
  const stRatPass = mkSolomon();
  const ratPassFleet = mkFleet('jp_rat_pass_dd', byId(stRatPass, 'buin'), 'kagero_dd', 4, 'DD');
  stRatPass.fleets.push(ratPassFleet);
  let arrivalCallsPass = 0, rateCallsPass = 0;
  const origSupplyRate = hist.supplyArrivalRate;
  hist.seaSupplyArrival = (...args) => {
    arrivalCallsPass += 1; return origArrivalRat(...args);
  };
  hist.supplyArrivalRate = (...args) => {
    rateCallsPass += 1; return origSupplyRate(...args);
  };
  let ratPassActed = 0;
  try { ratPassActed = ai.runAiRatTransport(stRatPass, 'JP', []); }
  finally {
    hist.seaSupplyArrival = origArrivalRat;
    hist.supplyArrivalRate = origSupplyRate;
  }
  check('軽量化: AI鼠輸送は到達率を1回だけ計算して開始へ受け渡す',
    ratPassActed === 1 && ratPassFleet.ratTransport?.targetId === 'kolombangara'
    && arrivalCallsPass === 1 && rateCallsPass === 0,
    JSON.stringify({ ratPassActed, arrivalCallsPass, rateCallsPass }));
  // 明示開始でも到達率受け渡し時は再計算せず、渡さなければ従来どおり計算する
  const stRatDirect = mkSolomon();
  const ratDirectFleet = mkFleet('jp_rat_direct_dd', byId(stRatDirect, 'buin'), 'kagero_dd', 4, 'DD');
  stRatDirect.fleets.push(ratDirectFleet);
  const directRate = hist.seaSupplyArrival(stRatDirect, 'JP')
    .byBase.kolombangara.rate;
  rateCallsPass = 0;
  hist.supplyArrivalRate = (...args) => {
    rateCallsPass += 1; return origSupplyRate(...args);
  };
  let ratDirectStart = null;
  try {
    ratDirectStart = api.startRatTransport(stRatDirect, ratDirectFleet,
      'kolombangara', { arrivalRate: directRate });
  } finally { hist.supplyArrivalRate = origSupplyRate; }
  check('軽量化: 鼠輸送開始は受け渡し到達率で再計算なしに開始できる',
    ratDirectStart?.ok && rateCallsPass === 0
    && ratDirectStart.quote.rate === directRate,
    JSON.stringify({ ok: ratDirectStart?.ok, rateCallsPass, directRate }));
  // 受け渡し到達率の境界: null opts で落ちず、範囲外の値は再計算へ倒す
  const stRatBounds = mkSolomon();
  const ratBoundsFleet = mkFleet('jp_rat_bounds_dd', byId(stRatBounds, 'buin'),
    'kagero_dd', 4, 'DD');
  stRatBounds.fleets.push(ratBoundsFleet);
  check('軽量化: 鼠輸送見積もりはnull optsと範囲外到達率を再計算で受ける',
    api.ratTransportQuote(stRatBounds, ratBoundsFleet, 'kolombangara', null).ok
    && api.ratTransportQuote(stRatBounds, ratBoundsFleet, 'rabaul',
      { arrivalRate: -1 }).reasonCode === 'arrival_sufficient'
    && api.ratTransportQuote(stRatBounds, ratBoundsFleet, 'kolombangara',
      { arrivalRate: 2 }).ok,
    JSON.stringify({
      neg: api.ratTransportQuote(stRatBounds, ratBoundsFleet, 'rabaul',
        { arrivalRate: -1 }).reasonCode
    }));
} catch (e) { check('封鎖第3段階回帰', false, e.stack); }


// 海路データ是正一括（2026-12-22）回帰: 辺種別・河川辺・nm焼き込み・ゲート/コリドー・軌間
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const edges = new Map();
  st.bases.forEach((b) => (b.routes || []).forEach((r) => {
    const key = [b.id, r.to].sort().join('|');
    if (!edges.has(key)) edges.set(key, r);
  }));
  const kindCount = { sea: 0, river: 0, ferry: 0 };
  edges.forEach((r) => { kindCount[r.kind || 'sea']++; });
  // アメリカ本土追加（2026-12-25）で辺469（sea439・river20）。統合で海路nm表を
  // 再生成済み（新規3辺 anchorage|kodiak=258・anchorage|sitka=721・
  // sacramento|san_francisco=69、既存466辺のnm変化0件を実測）。全辺の完全一致を固定する。
  check('海路是正: 辺538（sea498・river30・ferry10）で全辺の保存nmが焼き込み表と完全一致',
    edges.size === 538 && kindCount.sea === 498 && kindCount.river === 30 && kindCount.ferry === 10
    && Object.keys(globalThis.SolomonSeaRouteNm).length === 538
    && [...edges.entries()].every(([k, r]) => globalThis.SolomonSeaRouteNm[k] === r.nm && r.nm > 0),
    JSON.stringify(kindCount));
  // ウェイポイント焼き込み（軽量化2026-12-29）: sea/ferry456辺の辞書順方向＋
  // 逆方向不一致6辺の逆方向エントリを持ち、両方向とも表の値（反転導出含む）と
  // 完全一致する。表を読んだ状態の buildSeaWaypoints は表そのものを返すため、
  // 鮮度検証は焼き込み・キャッシュを使わない再計算口と比べる（監査2026-12-29。
  // ゲート・海岸線変更後の再生成忘れをスモークでも検出する）
  check('海路是正: ウェイポイント焼き込み515件が両方向とも再計算と完全一致する',
    (() => {
      const table = globalThis.SolomonSeaRouteWaypoints || {};
      const keys = Object.keys(table);
      if (keys.length !== 515) return false;
      const revKeys = keys.filter((k) => { const [x, y] = k.split('|'); return x > y; });
      if (revKeys.length !== 7) return false;
      const wp = (x, y) => globalThis.SolomonSeaRoute._auditComputeSeaWaypoints(
        [byId.get(x).lat, byId.get(x).lon], [byId.get(y).lat, byId.get(y).lon]);
      return keys.every((k) => {
        const [x, y] = k.split('|');
        const pts = table[k];
        const polyNm = Math.round(pts.reduce((acc, q, i) => (i
          ? acc + api.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], q[0], q[1]) : acc), 0));
        return byId.get(x) && byId.get(y)
          && pts[0][0] === byId.get(x).lat && pts[0][1] === byId.get(x).lon
          && pts[pts.length - 1][0] === byId.get(y).lat && pts[pts.length - 1][1] === byId.get(y).lon
          && (x > y || polyNm === globalThis.SolomonSeaRouteNm[k])
          && JSON.stringify(wp(x, y)) === JSON.stringify(pts.slice(1));
      }) && [...edges.entries()].filter(([, r]) => (r.kind || 'sea') !== 'river')
        .every(([k]) => {
          const [x, y] = k.split('|');
          const expected = table[`${y}|${x}`]
            ? table[`${y}|${x}`].slice(1)
            : [...table[k].slice(1, -1)].reverse().concat([[byId.get(x).lat, byId.get(x).lon]]);
          return JSON.stringify(wp(y, x)) === JSON.stringify(expected);
        });
    })(),
    JSON.stringify(Object.keys(globalThis.SolomonSeaRouteWaypoints || {}).length));
  // 補給到達率の平時キャッシュ（軽量化2026-12-29）: 平時は同一結果を返し、
  // 開戦したら満額キャッシュへ戻らず通常経路（辺あり）へ切り替わる
  check('軽量化: 平時満額キャッシュ再利用と開戦時の切替',
    (() => {
      const h = globalThis.SolomonHistorical;
      const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      h.ensureHistoricalSystems(stP);
      const a1 = h.seaSupplyArrival(stP, 'JP');
      const a2 = h.seaSupplyArrival(stP, 'JP');
      if (a1 !== a2 || a1.byBase.tokyo.rate !== 1 || Object.keys(a1.byBase).length !== 450) return false;
      // 拠点数が同じままIDが置換されても古い平時結果を返さない（監査2026-12-29）
      const guamP = stP.bases.find((b) => b.id === 'guam');
      guamP.id = 'guam_renamed';
      const aRenamed = h.seaSupplyArrival(stP, 'JP');
      if (aRenamed === a1 || !aRenamed.byBase.guam_renamed || aRenamed.byBase.guam) return false;
      guamP.id = 'guam';
      const pair = stP.historical.diplomacyPairs['JP-US'];
      if (!pair) return false;
      pair.war = true; pair.alignment = 'hostile';
      const a3 = h.seaSupplyArrival(stP, 'JP');
      return a3 !== a1 && a3.edges.length > 0;
    })());
  // intel署名の粗粒度化（軽量化2026-12-29）: 鮮度内のintel更新では再計算せず、
  // 鮮度切れで既知判定が反転したら再計算する（主因ラベルの鮮度を守る）
  check('軽量化: intel鮮度内の更新は再計算せず鮮度切れで再計算する',
    (() => {
      const h = globalThis.SolomonHistorical;
      const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      h.ensureHistoricalSystems(stW);
      stW.currentTurn = 100;
      const pair = stW.historical.diplomacyPairs['JP-US'];
      pair.war = true; pair.alignment = 'hostile';
      const guam = stW.bases.find((b) => b.id === 'guam');
      guam.intel = { JP: { everInspected: true, lastTurn: 98 } };
      const r1 = h.seaSupplyArrival(stW, 'JP');
      guam.intel.JP.lastTurn = 100;
      const r2 = h.seaSupplyArrival(stW, 'JP');
      if (r1 !== r2) return false;
      guam.intel.JP.lastTurn = 95; // 鮮度5ターン境界（既知のまま）
      if (h.seaSupplyArrival(stW, 'JP') !== r1) return false;
      guam.intel.JP.lastTurn = 94; // 鮮度6ターンで既知判定が反転
      const r3 = h.seaSupplyArrival(stW, 'JP');
      return r3 !== r1;
    })());
  // 船団署名（監査2026-12-29）: 停泊中の定期輸送艦隊の輸送船が沈むと、
  // 艦隊署名（停泊中除外）では拾えないため船団側の真偽値で再計算する
  check('軽量化: 停泊中船団の輸送船沈没で到達率を再計算する',
    (() => {
      const h = globalThis.SolomonHistorical;
      const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      h.ensureHistoricalSystems(stC);
      stC.currentTurn = 100;
      const pair = stC.historical.diplomacyPairs['JP-US'];
      pair.war = true; pair.alignment = 'hostile';
      const tpKey = Object.keys(globalThis.SolomonShips.SHIP_CLASSES)
        .find((k) => globalThis.SolomonShips.SHIP_CLASSES[k].role === 'TP');
      if (!tpKey) return false;
      stC.fleets = [...(stC.fleets || []),
        { id: 'audit-convoy-fleet', owner: 'JP', dockedBaseId: 'tokyo', mission: 'transport',
          lat: 35.7, lon: 139.8, ships: [{ classKey: tpKey, sunk: false }] }];
      stC.autoConvoys = [...(stC.autoConvoys || []),
        { id: 'audit-convoy', active: true, suspended: false, owner: 'JP',
          fromBaseId: 'tokyo', toBaseId: 'osaka', pathNodeIds: ['tokyo', 'osaka'],
          fleetId: 'audit-convoy-fleet' }];
      const c1 = h.seaSupplyArrival(stC, 'JP');
      if (h.seaSupplyArrival(stC, 'JP') !== c1) return false;
      stC.fleets.find((f) => f.id === 'audit-convoy-fleet').ships[0].sunk = true;
      return h.seaSupplyArrival(stC, 'JP') !== c1;
    })());
  check('海路是正: 海路辺ゼロの港がなく、旧9河川港は河川辺で接続する',
    st.bases.every((b) => (b.portLv || 0) <= 0 || (b.routes || []).length > 0 || ['fairbanks', 'krasnoyarsk', 'novosibirsk', 'omsk', 'yakutsk'].includes(b.id)) /* 単独河川港（下流拠点なし） */
    && ['jiujiang', 'xiangyang', 'jiamusi', 'blagoveshchensk', 'heihe', 'mandalay', 'phnom_penh', 'yenangyaung', 'kalewa']
      .every((id) => byId.get(id).routes.some((r) => r.kind === 'river')));
  check('海路是正: 回航辺（大阪—舞鶴）と直行置換辺（武漢—重慶・メダン—ペカンバル）が削除され陸路/河川連鎖で接続',
    !byId.get('osaka').routes.some((r) => r.to === 'maizuru')
    && byId.get('osaka').landRoutes.some((r) => r.to === 'maizuru')
    && !byId.get('wuhan').routes.some((r) => r.to === 'chongqing')
    && byId.get('wuhan').routes.some((r) => r.to === 'yueyang' && r.kind === 'river') && !byId.get('wuhan').routes.some((r) => r.to === 'yichang')
    && !byId.get('medan').routes.some((r) => r.to === 'pekanbaru'));
  check('海路是正: ペカンバル・ハバロフスクは河川港で canLand=false（河川揚陸は別判定）',
    ['pekanbaru', 'khabarovsk'].every((id) => byId.get(id).riverPort === true
      && byId.get(id).canLand === false && byId.get(id).portLv >= 1)
    && byId.get('pekanbaru').routes.some((r) => r.to === 'singapore' && r.kind === 'river')
    && byId.get('khabarovsk').routes.filter((r) => r.kind === 'river').length === 3);
  check('海路是正: 瀬戸内コリドーと朝鮮南岸で実経路長が是正される',
    edges.get('kobe|kure').nm >= 140 && edges.get('kobe|kure').nm <= 155
    && edges.get('busan|mokpo').nm >= 170 && edges.get('busan|mokpo').nm <= 195
    && edges.get('kure|sasebo').nm >= 200 && edges.get('kure|sasebo').nm <= 245
    && edges.get('bangkok|rangoon').nm > 1500,
    JSON.stringify({ kobeKure: edges.get('kobe|kure').nm, mokpoBusan: edges.get('busan|mokpo').nm, kureSasebo: edges.get('kure|sasebo').nm }));
  const wpOf = (x, y) => globalThis.SolomonSeaRoute.buildSeaWaypoints(
    [byId.get(x).lat, byId.get(x).lon], [byId.get(y).lat, byId.get(y).lon]);
  const hasPt = (pts, la, lo) => pts.some((q) => Math.abs(q[0] - la) < 0.01 && Math.abs(q[1] - lo) < 0.01);
  check('海路是正: 杭州・オークランドのアプローチが経由点列になる',
    hasPt(wpOf('hangzhou', 'shanghai'), 30.30, 121.40) && hasPt(wpOf('hangzhou', 'shanghai'), 29.95, 121.95)
    && hasPt(wpOf('auckland', 'wellington'), -36.68, 175.08) && hasPt(wpOf('auckland', 'wellington'), -35.85, 175.05));
  check('海路是正: 軌間監査（ジャワ・ルソンは狭軌、マレー・ビルマはメートル軌、インドは広軌）',
    byId.get('jakarta').landRoutes.find((r) => r.to === 'semarang')?.gauge === 'narrow'
    && byId.get('clark').landRoutes.find((r) => r.to === 'manila')?.gauge === 'narrow'
    && byId.get('kuala_lumpur').landRoutes.find((r) => r.to === 'singapore')?.gauge === 'metre'
    && byId.get('calcutta').landRoutes.find((r) => r.to === 'visakhapatnam')?.gauge === 'broad');
  // 旧セーブ移行: kind/nm を落とした routes と港Lv0ハバロフスクが現行定義へ寄る
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  // exportはroutesを保存しないため、旧形式セーブを模してroutesを注入してから壊す
  saved.bases.forEach((b) => {
    b.routes = JSON.parse(JSON.stringify(byId.get(b.id).routes || []));
    b.routes.forEach((r) => { delete r.kind; delete r.seaSegment; r.nm = 1; r.waypoints = []; });
  });
  const dupBase = saved.bases.find((b) => b.id === 'pekanbaru');
  dupBase.routes.push({ to: 'singapore', kind: 'sea', nm: 999, waypoints: [] }); // 重複辺（古いkind）
  saved.bases.find((b) => b.id === 'osaka').routes.push({ to: 'maizuru', kind: 'sea', nm: 51, waypoints: [] }); // 削除辺の残存
  saved.bases.find((b) => b.id === 'khabarovsk').portLv = 0;
  saved.fleets = saved.fleets || [];
  // 遡航区分超過（戦艦）の停泊だけ外港へ移る。区分内艦隊が残ることは河川港監査で確認済み
  saved.fleets.push({ id: 'audit_river_fleet', name: '監査艦隊', short: '監査', owner: 'JP', type: 'BB', dockedBaseId: 'pekanbaru', lat: 0, lon: 0, ships: [{ name: '大和', classKey: 'yamato_bb' }] });
  saved.autoConvoys = saved.autoConvoys || [];
  saved.autoConvoys.push({ id: 'audit_river_convoy', name: '監査航路', owner: 'JP', fromBaseId: 'pekanbaru', toBaseId: 'khabarovsk', active: true, suspended: false, fleetId: 'audit_river_fleet', shipNames: [], outboundResources: ['ammo'], returnResources: [] });
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('海路是正: 旧セーブのroutes種別・nm・河川viaとハバロフスク港Lvが移行で是正される',
    rById.get('khabarovsk').portLv === 1 && rById.get('khabarovsk').riverPort === true
    && rById.get('jiujiang').routes.every((r) => r.kind === 'river' && r.nm > 50)
    && rById.get('kobe').routes.find((r) => r.to === 'kure')?.nm === edges.get('kobe|kure').nm
    && !rById.get('osaka').routes.some((r) => r.to === 'maizuru')
    && rById.get('pekanbaru').routes.filter((r) => r.to === 'singapore').length === 1
    && rById.get('pekanbaru').routes.find((r) => r.to === 'singapore')?.seaSegment === true
    && restored.fleets.find((f) => f.id === 'audit_river_fleet')?.dockedBaseId === 'singapore'
    && restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy')?.fromBaseId === 'singapore'
    && restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy')?.toBaseId === 'vladivostok',
    JSON.stringify({ khab: rById.get('khabarovsk').portLv, pek: rById.get('pekanbaru').routes,
      fleet: restored.fleets.find((f) => f.id === 'audit_river_fleet')?.dockedBaseId,
      convoy: restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy') }));
  // 封鎖グラフへ河川辺・連絡船辺が種別付きで参加する
  const hist = globalThis.SolomonHistorical;
  hist.ensureHistoricalSystems(st);
  st.eraYear = 1943; st.eraMonth = 8;
  const pairs = st.historical.diplomacyPairs;
  for (const o of ['US', 'UK', 'AU', 'NL']) {
    const k = ['JP', o].sort().join('-');
    if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
  }
  const arrival = hist.seaSupplyArrival(st, 'JP');
  check('海路是正: 封鎖グラフに河川辺30・短距離航路辺10が種別付きで参加する',
    arrival.edges.filter((e) => e.kind === 'river').length === 30 /* 拠点追加第2段階でオビ川・ガンジス川 */
    && arrival.edges.filter((e) => e.kind === 'ferry').length === 10
    && arrival.edges.every((e) => e.pass >= 0.05 && e.pass <= 1));
  // 監査追加: コリドー・アプローチ経由点列が陸上を横断しない
  const sr = globalThis.SolomonSeaRoute;
  const corridorBad = (sr._auditCorridors || []).filter((c) => {
    const pts = c.via;
    // 経由点自体は海面上。区間は小島かすめ（最大連続陸上0.08度未満）まで許容し、
    // 九州横断級（旧呉—佐世保は連続23nm）の陸上横断を検出する
    return pts.some((p) => sr.isLand(p[0], p[1]))
      || pts.some((p, i) => i > 0 && sr.segmentLand(pts[i - 1], p).maxRun >= 0.08);
  });
  check('海路監査: コリドー経由点列は全区間海面上（呉—佐世保の九州横断を是正）',
    corridorBad.length === 0, JSON.stringify(corridorBad.map((c) => c.from + '>' + c.to)));
  // 海岸線第1段階（2026-12-22）: NZ北島の手書き粗リング除去でハウラキ湾が海判定に戻る。
  // 南島・タスマニアは実データが無いため粗リングを残す（消すと陸地ごと消える）。
  // オークランド拠点座標は港湾座標のまま海判定とし、ラベルは既存の陸側寄せで吸収する。
  const akl = byId.get('auckland');
  // 経路全体の両端0.4度だけを除外して陸上連続区間を測る（監査是正: 旧測定は
  // 区間ごとに両端0.4度を除外していたため、経由点近傍の地峡横切りを隠していた）
  const pathLandMaxNm = (pts) => {
    const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0],
      ((q[1] - pts[i][1] + 540) % 360) - 180));
    const total = lens.reduce((a, v) => a + v, 0);
    let acc = 0, run = 0, mx = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], len = lens[i - 1];
      const dLon = ((b[1] - a[1] + 540) % 360) - 180;
      const steps = Math.max(2, Math.ceil(len / 0.01)), sl = len / steps;
      for (let k = 1; k < steps; k++) {
        const t = k / steps, fromStart = acc + len * t;
        if (fromStart <= 0.4 || total - fromStart <= 0.4) { run = 0; continue; }
        if (sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + dLon * t)) { run += sl; mx = Math.max(mx, run); }
        else run = 0;
      }
      acc += len;
    }
    return mx * 60;
  };
  const aklEdgeMaxNm = Math.max(...['sydney', 'suva', 'tongatapu', 'noumea', 'wellington', 'christchurch']
    .flatMap((id) => {
      const dst = byId.get(id);
      return [pathLandMaxNm([[akl.lat, akl.lon], ...wpOf('auckland', id)]),
        pathLandMaxNm([[dst.lat, dst.lon], ...wpOf(id, 'auckland')])];
    }));
  // 第2段階（2026-12-22）: Natural Earth 50m再生成（戦域tol0.01・小島全保持）。
  // 同日夜に切り出しを全球化（1424リング・穴1件）したため件数は全球分。
  // NZ南島・タスマニアの手書き粗リングは実データへ置換され、オークランド拠点座標は
  // 実地形では陸判定になる（港湾座標として正しく、座標は動かさない）。
  check('海岸線第2段階: ハウラキ湾・ウェリントン港が海判定で北島/南島/タスマニア内陸は陸判定',
    globalThis.SolomonCoastline.length === 1454 // 全球1424＋環礁・小島手書き補完30件（2026-12-24＋2026-12-26）
    && globalThis.SolomonCoastline.reduce((acc, r) => acc + r.length / 2, 0) === 34287
    && [[-36.84, 174.78], [-36.65, 174.95], [-36.78, 174.92], [-41.35, 174.85]]
      .every(([la, lo]) => !sr.isLand(la, lo))
    && [[-37.8, 175.3], [-43.6, 171.2], [-42.0, 146.6]].every(([la, lo]) => sr.isLand(la, lo))
    // バンクス半島・タスマニア東岸の実地形（粗リングでは海判定だった沖合の陸側）
    && sr.isLand(-43.75, 173.05) && !sr.isLand(-43.74, 173.3)
    // 地理スポット（海岸線監査）: スチュワート島・トンガは陸、クック海峡・宗谷海峡は海
    && sr.isLand(-46.98, 167.85) && sr.isLand(-21.14, -175.2)
    && !sr.isLand(-41.3, 174.4) && !sr.isLand(45.7, 142.0)
    && akl.lat === -36.85 && akl.lon === 174.76 && sr.isLand(akl.lat, akl.lon)
    && akl.landRoutes.some((r) => r.to === 'wellington'),
    `rings=${globalThis.SolomonCoastline.length}`);
  check('海岸線第2段階: 全アプローチ経由点列が海面上でオークランド発着6辺の陸上横断が小さい',
    // ポートランドはコロンビア川を遡る内陸河港で河川区間が陸判定になるため例外とし、河口沖の最終点が海面上であることだけ固定する（第4段階B監査）
    (sr._auditApproaches || []).every((a) => a.at === '45.52,-122.68'
      ? !sr.isLand(a.via[a.via.length - 1][0], a.via[a.via.length - 1][1])
      : a.via.every((p) => !sr.isLand(p[0], p[1]))
        && a.via.every((p, i) => i === 0 || sr.segmentLand(a.via[i - 1], p, 0, 0, 0.01).maxRun < 0.08))
    // 監査是正後は両方向とも端点除外のみで陸上連続1nm未満（旧: 地峡横切り4.4nm・北岬3.6nm）
    && aklEdgeMaxNm <= 1
    // アプローチはランギトト水道（島北西側・水先位置）を通り、タマキ海峡側へ出ない
    && hasPt(wpOf('auckland', 'suva'), -36.74, 174.85)
    && !hasPt(wpOf('auckland', 'suva'), -36.82, 174.92)
    // 拠点→第1経由点区間も陸上0（旧回帰は via 点間しか見ていなかった）
    && sr.segmentLand([akl.lat, akl.lon], wpOf('auckland', 'suva')[0], 0, 0, 0.01).maxRun === 0
    // 第2段階でオークランドは陸判定になったため、ラベル陸側寄せは不要（null）になる
    && globalThis.SolomonStrategicMap?._auditLandwardLabelAngle?.(akl) === null,
    `aklEdgeMaxNm=${aklEdgeMaxNm.toFixed(2)}`);
  // 海岸線監査: ゲート498点は全て海面上（地形・地理残り2026-12-26でフアン・デ・フカ・紀伊南岸・玄界灘17点追加。陸上ゲートは実行時に黙って除外されるため
  // データ側で固定する）。再生成ツールは未知の引数で生成物を上書きしない
  check('海岸線監査: ゲート全点が海面上で再生成ツールが未知の引数を拒否する',
    (sr._auditGates || []).length === 520
    && sr._auditGates.every(([la, lo]) => !sr.isLand(la, lo))
    && fs.readFileSync(path.join(root, 'tools/build-coastline.js'), 'utf8').includes('未知の引数'));
  // 切り出し境界の是正（2026-12-22夜）: 全球化で旧境界（緯度61°/-49°・経度63°/249°）の
  // 直線が画面内に入らない。継ぎ目（-30°/330°）を跨ぐグリーンランド両側・南極・
  // 北極圏が陸判定で、カスピ海（穴）は海判定。ラベル陸側方位は0°跨ぎでも東を向く。
  check('海岸線全球化: 旧切り出し境界の直線が無く継ぎ目跨ぎ・極地・カスピ海の判定が正しい',
    (globalThis.SolomonCoastlineHoles || []).length === 1
    && !sr.isLand(42, 51) // カスピ海（穴）
    && sr.isLand(72, -40) && sr.isLand(76, -20) // グリーンランド西・東（継ぎ目跨ぎ）
    && sr.isLand(-88, 200) && sr.isLand(-80, 0) // 南極
    && sr.isLand(80, 20) && sr.isLand(65, -18) // スヴァールバル・氷島
    && sr.isLand(48, 2) && sr.isLand(-33, -70) // 仏・智（旧範囲外）
    && globalThis.SolomonCoastline.every((r) => {
      for (let i = 0; i + 3 < r.length; i += 2) {
        // 旧境界上の長い直線区間（5°超）が残っていない
        if (Math.abs(r[i] - 61) < 0.011 && Math.abs(r[i + 2] - 61) < 0.011 && Math.abs(r[i + 3] - r[i + 1]) > 5) return false;
        if (Math.abs(r[i] + 49) < 0.011 && Math.abs(r[i + 2] + 49) < 0.011 && Math.abs(r[i + 3] - r[i + 1]) > 5) return false;
        if (Math.abs(r[i + 1] - 63) < 0.011 && Math.abs(r[i + 3] - 63) < 0.011 && Math.abs(r[i + 2] - r[i]) > 5) return false;
        if (Math.abs(r[i + 1] - 249) < 0.011 && Math.abs(r[i + 3] - 249) < 0.011 && Math.abs(r[i + 2] - r[i]) > 5) return false;
      }
      return true;
    })
    && ['colombo', 'takao_tw', 'incheon'].every((id) => {
      const a = globalThis.SolomonStrategicMap?._auditLandwardLabelAngle?.(byId.get(id));
      return typeof a === 'number' && Math.abs(a) < 0.7; // 東向き（画面角度0付近）
    }));
  check('海路監査: 軌間（同蒲線メートル軌・スマトラ狭軌・咸鏡線は1935年開通済み）',
    byId.get('taiyuan').landRoutes.find((r) => r.to === 'datong')?.gauge === 'metre'
    && byId.get('taiyuan').landRoutes.find((r) => r.to === 'datong')?.openedYear === 1939
    && byId.get('medan').landRoutes.find((r) => r.to === 'pekanbaru')?.gauge === 'narrow'
    && (byId.get('konan').landRoutes.find((r) => r.to === 'seishin')?.openedYear || 0) === 0
    && !byId.get('andong').routes.some((r) => r.to === 'sinuiju')
    && byId.get('bougainville').routes.find((r) => r.to === 'buin')?.kind === 'sea');
  // アムール結氷期は河川辺通過率が落ちる
  const stWinter = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stWinter);
  stWinter.eraYear = 1943;
  for (const o of ['US', 'UK', 'AU', 'NL', 'SU']) {
    const k = ['JP', o].sort().join('-');
    if (stWinter.historical.diplomacyPairs[k]) { stWinter.historical.diplomacyPairs[k].war = true; stWinter.historical.diplomacyPairs[k].alignment = 'hostile'; }
  }
  stWinter.eraMonth = 8;
  const summerPass = hist.seaSupplyArrival(stWinter, 'JP').edges
    .find((x) => [x.from, x.to].sort().join('|') === 'blagoveshchensk|khabarovsk')?.pass;
  stWinter.eraMonth = 1;
  const winterEdge = hist.seaSupplyArrival(stWinter, 'JP').edges
    .find((x) => [x.from, x.to].sort().join('|') === 'blagoveshchensk|khabarovsk');
  check('海路監査: アムール水系河川辺は結氷期に通過率が落ち主因に結氷が出る',
    winterEdge && winterEdge.pass < summerPass && /結氷/.test(winterEdge.cause || ''),
    JSON.stringify({ summerPass, winterPass: winterEdge?.pass, cause: winterEdge?.cause }));
} catch (e) { check('海路データ是正回帰', false, e.stack); }

// 河川港第2段階2a AI素通り封鎖（2026-12-23）回帰:
// 河川艦艇を含む艦隊（純河川・混成とも）は通常出撃・護衛・迎撃・哨戒・
// 侵攻に出ず帰投のみ。帰投は候補港を距離順に全件試し計画経由必須、

// 全拠点点検 判断7・13（2026-12-25）回帰＋監査F5・F6是正: 独モンスーン戦隊の
// 段階到着とU-511譲渡、ダリストロイ金・ALSIB空路のオフマップ係数。
try {
  const hist = globalThis.SolomonHistorical;
  const mkState = (year, month) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = year; st.eraMonth = month;
    return st;
  };
  const monsunShips = (st) => (st.fleets || []).filter((f) => f.id === 'de_monsun_squadron')
    .reduce((a, f) => a + (f.ships || []).length, 0);
  const monsunNames = (st) => (st.fleets || []).filter((f) => f.id === 'de_monsun_squadron')
    .flatMap((f) => (f.ships || []).map((sh) => sh.name)).join(',');
  const setupAxis = (st) => {
    st.historical.flags.tripartite = true;
    hist.setPair(st, 'JP', 'DE', { alignment: 'ally' });
    st.bases.find((b) => b.id === 'penang').owner = 'JP';
  };
  // 段階到着: 1943年7月は未到着、8月U-178＋呂500譲渡、10月末3隻、11月U-168
  {
    const st = mkState(1943, 7);
    setupAxis(st);
    hist.processHistoricalSystems(st, { year: 1943, month: 7 }, []);
    const julyNone = monsunShips(st) === 0;
    hist.processHistoricalSystems(st, { year: 1943, month: 8 }, []);
    const augOk = monsunNames(st) === 'U-178'
      && (st.fleets || []).some((f) => f.owner === 'JP' && f.dockedBaseId === 'kure'
        && (f.ships || []).some((sh) => sh.name === '呂500（旧U-511）'));
    hist.processHistoricalSystems(st, { year: 1943, month: 10 }, []);
    const octOk = monsunNames(st) === 'U-178,U-183,U-188,U-532';
    hist.processHistoricalSystems(st, { year: 1943, month: 11 }, []);
    const fleet = st.fleets.find((f) => f.id === 'de_monsun_squadron');
    check('監査F6: モンスーン戦隊は段階到着（8月U-178・10月末3隻・11月U-168）、U-511は呂500として日本へ譲渡',
      julyNone && augOk && octOk && monsunShips(st) === 5 && fleet.owner === 'DE'
      && fleet.dockedBaseId === 'penang' && !monsunNames(st).includes('U-511'),
      `names=${monsunNames(st)}`);
    hist.processHistoricalSystems(st, { year: 1943, month: 12 }, []);
    check('判断7: モンスーン戦隊は二重派遣しない', monsunShips(st) === 5);
    // ドイツ降伏後は解散する
    hist.processHistoricalSystems(st, { year: 1945, month: 5 }, []);
    check('監査F6: ドイツ降伏後（1945年5月）はモンスーン戦隊が解散する',
      monsunShips(st) === 0 && !(st.fleets || []).some((f) => f.id === 'de_monsun_squadron'));
  }
  // 条件未達: 三国同盟なし／ペナン未保持では派遣されず保留、成立後に派遣
  {
    const st = mkState(1943, 7);
    st.bases.find((b) => b.id === 'penang').owner = 'JP';
    hist.processHistoricalSystems(st, { year: 1943, month: 7 }, []);
    const noTripartite = monsunShips(st) === 0;
    st.historical.flags.tripartite = true;
    hist.setPair(st, 'JP', 'DE', { alignment: 'ally' });
    st.bases.find((b) => b.id === 'penang').owner = 'UK';
    hist.processHistoricalSystems(st, { year: 1943, month: 8 }, []);
    const noPenang = monsunShips(st) === 0;
    st.bases.find((b) => b.id === 'penang').owner = 'JP';
    hist.processHistoricalSystems(st, { year: 1944, month: 1 }, []);
    check('判断7: 三国同盟なし・ペナン未保持では派遣されず、条件成立後に保留分が派遣される',
      noTripartite && noPenang && monsunShips(st) === 5, `names=${monsunNames(st)}`);
  }
  // 独降伏後は派遣しない（1945年5月で失効）
  {
    const st = mkState(1945, 6);
    setupAxis(st);
    hist.processHistoricalSystems(st, { year: 1945, month: 6 }, []);
    check('判断7: 独降伏後（1945年5月以降）はモンスーン戦隊を派遣しない', monsunShips(st) === 0);
  }
  // 判断13: ダリストロイ1936年・ALSIB1942年9月の係数
  {
    const st = mkState(1935, 1);
    const f0 = hist.offmapNorthSupplyFactor(st, 'SU');
    st.eraYear = 1936; st.eraMonth = 1;
    hist.processHistoricalSystems(st, { year: 1936, month: 1 }, []);
    const f1 = hist.offmapNorthSupplyFactor(st, 'SU');
    st.eraYear = 1942; st.eraMonth = 9;
    hist.setPair(st, 'SU', 'DE', { alignment: 'hostile', war: true });
    hist.setPair(st, 'US', 'SU', { alignment: 'co_belligerent' });
    hist.processHistoricalSystems(st, { year: 1942, month: 9 }, []);
    const f2 = hist.offmapNorthSupplyFactor(st, 'SU');
    check('判断13: ダリストロイ金（1936年〜×1.03）とALSIB空路（1942年9月〜×1.06）がSU係数に効く',
      f0 === 1 && Math.abs(f1 - 1.03) < 1e-9 && Math.abs(f2 - 1.03 * 1.06) < 1e-9
      && hist.offmapNorthSupplyFactor(st, 'JP') === 1,
      `f=${f0},${f1},${f2}`);
    // 米ソ交戦ではALSIB分が止まる
    hist.setPair(st, 'US', 'SU', { alignment: 'hostile', war: true });
    check('判断13: 米ソ交戦ではALSIB係数が止まりダリストロイ分のみ残る',
      Math.abs(hist.offmapNorthSupplyFactor(st, 'SU') - 1.03) < 1e-9);
    // アメリカ本土追加（2026-12-25）: ALSIBは引渡し地点フェアバンクスの米国保持が
    // 継続条件。沿岸拠点の喪失だけでは止まらず、フェアバンクス喪失で止まる。
    // 1946年以降は失効（ダリストロイ分は維持）
    hist.setPair(st, 'US', 'SU', { alignment: 'co_belligerent', war: false });
    const fRestored = hist.offmapNorthSupplyFactor(st, 'SU');
    ['cold_bay', 'dutch_harbor', 'kodiak', 'sitka', 'anchorage'].forEach((id) => {
      const b = st.bases.find((x) => x.id === id); if (b) b.owner = 'JP';
    });
    const fCoastLost = hist.offmapNorthSupplyFactor(st, 'SU');
    const fb = st.bases.find((x) => x.id === 'fairbanks'); if (fb) fb.owner = 'JP';
    const fNoFairbanks = hist.offmapNorthSupplyFactor(st, 'SU');
    if (fb) fb.owner = 'US';
    st.eraYear = 1946; st.eraMonth = 1;
    const f1946 = hist.offmapNorthSupplyFactor(st, 'SU');
    check('ALSIB: 沿岸喪失では止まらずフェアバンクス喪失で止まり1946年以降失効する（ダリストロイ分は維持）',
      Math.abs(fRestored - 1.03 * 1.06) < 1e-9 && Math.abs(fCoastLost - 1.03 * 1.06) < 1e-9
      && Math.abs(fNoFairbanks - 1.03) < 1e-9 && Math.abs(f1946 - 1.03) < 1e-9,
      `f=${fRestored},${fCoastLost},${fNoFairbanks},${f1946}`);
    // アラスカ防衛強化（1940年6月）: 飛行場Lv2化と守備増強、占領時は発火しない
    const st2 = mkState(1940, 6);
    hist.processHistoricalSystems(st2, { year: 1940, month: 6 }, []);
    const anch = st2.bases.find((x) => x.id === 'anchorage');
    const fair = st2.bases.find((x) => x.id === 'fairbanks');
    const menOf2 = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('アラスカ防衛: 1940年6月にエルメンドルフ／ラッド開設で飛行場Lv2・守備増強',
      anch.airbaseLv === 2 && fair.airbaseLv === 2 && menOf2(anch) >= 1600 && menOf2(fair) >= 900,
      `anch=${anch.airbaseLv}/${menOf2(anch)} fair=${fair.airbaseLv}/${menOf2(fair)}`);
    // 監査担当3（2026-12-25）: ALSIB開始分岐（占領で保留→奪回で開始、米ソ交戦で保留、
    // 失効後の初回処理では開始ログもフラグも出さない）
    {
      const stA = mkState(1942, 9);
      hist.setPair(stA, 'SU', 'DE', { alignment: 'hostile', war: true });
      hist.setPair(stA, 'US', 'SU', { alignment: 'co_belligerent' });
      stA.bases.find((b) => b.id === 'fairbanks').owner = 'JP';
      hist.processHistoricalSystems(stA, { year: 1942, month: 9 }, []);
      const heldOff = !stA.historical.flags.alsibRoute;
      stA.bases.find((b) => b.id === 'fairbanks').owner = 'US';
      hist.processHistoricalSystems(stA, { year: 1943, month: 1 }, []);
      const started = !!stA.historical.flags.alsibRoute
        && Math.abs(hist.offmapNorthSupplyFactor(stA, 'SU') - 1.03 * 1.06) < 1e-9;
      const stB = mkState(1946, 6);
      stB.historical.flags.dalstroyGold = true;
      hist.setPair(stB, 'SU', 'DE', { alignment: 'hostile', war: true });
      hist.setPair(stB, 'US', 'SU', { alignment: 'co_belligerent' });
      const logsB = [];
      hist.processHistoricalSystems(stB, { year: 1946, month: 6 }, logsB);
      check('ALSIB監査: フェアバンクス占領中は開始保留・奪回で開始し、1946年失効後の初回処理では開始しない',
        heldOff && started && !stB.historical.flags.alsibRoute
        && !logsB.some((l) => l.includes('ALSIB空路') && l.includes('始まりました'))
        && Math.abs(hist.offmapNorthSupplyFactor(stB, 'SU') - 1.03) < 1e-9);
    }
    // アラスカ防衛: 二重発火なし（timelineDone消失でも部隊IDで抑止）、占領保留→
    // 期限内奪回で発火、期限（1943年1月）経過後の奪回では発火しない
    {
      const anchMen = menOf2(anch); const fairMen = menOf2(fair);
      delete st2.historical.timelineDone.alaska_defense_anchorage1940;
      delete st2.historical.timelineDone.alaska_defense_fairbanks1940;
      hist.processHistoricalSystems(st2, { year: 1940, month: 7 }, []);
      const noDouble = menOf2(anch) === anchMen && menOf2(fair) === fairMen
        && (anch.groundUnits || []).filter((u) => u.id === 'us_alaska_anchorage1940').length === 1
        && (anch.groundUnits || []).find((u) => u.id === 'us_alaska_anchorage1940').manpower === 1500
        && (fair.groundUnits || []).find((u) => u.id === 'us_alaska_fairbanks1940').manpower === 800;
      const stC = mkState(1940, 6);
      ['anchorage', 'fairbanks'].forEach((id) => { stC.bases.find((b) => b.id === id).owner = 'JP'; });
      hist.processHistoricalSystems(stC, { year: 1940, month: 6 }, []);
      const occupiedOff = stC.bases.find((b) => b.id === 'anchorage').airbaseLv === 1;
      ['anchorage', 'fairbanks'].forEach((id) => { stC.bases.find((b) => b.id === id).owner = 'US'; });
      hist.processHistoricalSystems(stC, { year: 1942, month: 12 }, []);
      const recaptured = stC.bases.find((b) => b.id === 'anchorage').airbaseLv === 2
        && stC.bases.find((b) => b.id === 'fairbanks').airbaseLv === 2;
      const stD = mkState(1940, 6);
      ['anchorage', 'fairbanks'].forEach((id) => { stD.bases.find((b) => b.id === id).owner = 'JP'; });
      hist.processHistoricalSystems(stD, { year: 1943, month: 1 }, []);
      ['anchorage', 'fairbanks'].forEach((id) => { stD.bases.find((b) => b.id === id).owner = 'US'; });
      hist.processHistoricalSystems(stD, { year: 1943, month: 2 }, []);
      const expiredOff = stD.bases.find((b) => b.id === 'anchorage').airbaseLv === 1
        && !(stD.bases.find((b) => b.id === 'anchorage').groundUnits || [])
          .some((u) => u.id === 'us_alaska_anchorage1940');
      check('アラスカ防衛監査: 守備増強は動員プール原資で二重発火せず、占領保留・期限内奪回で発火・期限後は不発',
        noDouble && occupiedOff && recaptured && expiredOff,
        `noDouble=${noDouble} occ=${occupiedOff} recap=${recaptured} exp=${expiredOff}`);
    }
    // 補給到達: 内陸8件は本土補給源で到達率を保ち、アラスカは沿岸・海路喪失で
    // 段階的に細るが孤立下限へ落ち切らない（フェアバンクスは陸路経由）
    {
      const stS = mkState(1942, 1);
      hist.setPair(stS, 'JP', 'US', { alignment: 'hostile', war: true });
      const inland = ['phoenix', 'salt_lake_city', 'sacramento', 'bakersfield', 'boise', 'spokane', 'reno', 'las_vegas'];
      const inlandOk = inland.every((id) => hist.supplyArrivalRate(stS, 'US', id) >= 0.99)
        && hist.supplyArrivalRate(stS, 'US', 'anchorage') >= 0.99
        && hist.supplyArrivalRate(stS, 'US', 'fairbanks') >= 0.99;
      ['kodiak', 'sitka', 'dutch_harbor', 'cold_bay', 'seattle'].forEach((id) => {
        const b = stS.bases.find((x) => x.id === id); if (b) b.owner = 'JP';
      });
      const anchRate = hist.supplyArrivalRate(stS, 'US', 'anchorage');
      const fairRate = hist.supplyArrivalRate(stS, 'US', 'fairbanks');
      check('補給監査: 内陸・アラスカへ補給が届き、沿岸喪失時はアラスカ到達率が段階的に低下する',
        inlandOk && anchRate > 0.2 && anchRate < 0.99 && Math.abs(fairRate - anchRate) < 0.01,
        `anch=${anchRate} fair=${fairRate}`);
    }
  }
} catch (e) { check('判断7・13回帰(extra)', false, e.stack); }


// 風船爆弾（2027-01-01）: 技術解禁・任意放球・迎撃コスト・真値漏れ防止・AI発動・図鑑掲載
try {
  const hist = globalThis.SolomonHistorical;
  const tech = globalThis.SolomonTechTree;
  const node = tech.TECH_TREE_DEFS.JP.find((n) => n.key === 'jp_sci_balloon_bomb');
  const mkBalloonState = (playerSide = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', playerSide);
    st.eraYear = 1944; st.eraMonth = 11; st.currentTurn = 1200;
    hist.ensureHistoricalSystems(st);
    hist.setPair(st, 'JP', 'US', { alignment: 'hostile', war: true });
    st.factions.JP.unlockedTechs = [...new Set([...(st.factions.JP.unlockedTechs || []),
      'jp_sci_base_eng', 'jp_sci_balloon_bomb'])];
    tech.recalculateFactionModifiers(st.factions.JP, 'JP', 1944);
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.ammo = 500; tokyo.cement = 500;
    hist.BALLOON_BOMB.targetBaseIds.forEach((id) => {
      const b = st.bases.find((x) => x.id === id);
      if (b) { b.owner = 'US'; b.avgas = 2000; b.ammo = 2000; b.cement = 2000; b.food = 2000; }
    });
    return st;
  };
  const stB = mkBalloonState('JP');
  const before = hist.BALLOON_BOMB.targetBaseIds.reduce((a, id) => {
    const b = stB.bases.find((x) => x.id === id);
    return a + (b.avgas || 0) + (b.ammo || 0);
  }, 0);
  const logsB = [];
  const rB = hist.launchBalloonBombs(stB, logsB);
  const after = hist.BALLOON_BOMB.targetBaseIds.reduce((a, id) => {
    const b = stB.bases.find((x) => x.id === id);
    return a + (b.avgas || 0) + (b.ammo || 0);
  }, 0);
  const dmgTotal = Object.values(rB.damage || {}).reduce((a, v) => a + v, 0);
  check('風船爆弾: 1944年技術で解禁し茨城から放球、迎撃コストが被害より大きい',
    node?.minYear === 1944 && node.effect.balloonBomb === true
    && stB.factions.JP.techBonuses.balloonBomb === true
    && rB.ok && rB.launched === 1500 && rB.arrived > 80 && rB.arrived < 160
    && rB.intercepted > 0 && rB.effective < rB.arrived
    && rB.interceptAvgas + rB.interceptAmmo > dmgTotal * 3
    && before - after >= rB.interceptAvgas + rB.interceptAmmo
    && stB.bases.find((b) => b.id === 'tokyo').ammo === 470,
    `arrived=${rB.arrived} intercept=${rB.interceptAvgas}+${rB.interceptAmmo} dmg=${dmgTotal}`);
  check('風船爆弾: 日本側ログに到達数・被害の真値が出ず、間隔内は再放球できない',
    logsB.length === 1 && logsB[0].includes('茨城県大津')
    && logsB[0].includes('確認できていません')
    && !logsB[0].includes(String(rB.arrived))
    && !hist.balloonBombStatus(stB).ok
    && hist.launchBalloonBombs(stB, []).ok === false);
  // 前提不足（技術なし・1944年10月・非交戦）では発動できない
  const stNoTech = mkBalloonState('JP');
  stNoTech.factions.JP.unlockedTechs = stNoTech.factions.JP.unlockedTechs
    .filter((k) => k !== 'jp_sci_balloon_bomb');
  tech.recalculateFactionModifiers(stNoTech.factions.JP, 'JP', 1944);
  const stEarly = mkBalloonState('JP'); stEarly.eraMonth = 10;
  const stPeace = mkBalloonState('JP');
  hist.setPair(stPeace, 'JP', 'US', { alignment: 'neutral', war: false });
  check('風船爆弾: 技術なし・1944年10月・非交戦では放球できない',
    !hist.balloonBombStatus(stNoTech).ok
    && !hist.balloonBombStatus(stEarly).ok
    && !hist.balloonBombStatus(stPeace).ok);
  // 米側プレイヤーには自軍の迎撃・被害が正確に出る
  const stUs = mkBalloonState('US');
  const logsUs = [];
  const rUs = hist.launchBalloonBombs(stUs, logsUs);
  check('風船爆弾: 米側プレイヤーには迎撃消費と被害が表示される',
    rUs.ok && logsUs.length === 1 && logsUs[0].includes('迎撃')
    && logsUs[0].includes(String(rUs.interceptAvgas)));
  // AI日本側はターン処理で自動放球し、プレイヤー日本側では自動放球しない
  const stAi = mkBalloonState('US');
  hist.processHistoricalSystems(stAi, { year: 1944, month: 11 }, []);
  const stPlayer = mkBalloonState('JP');
  hist.processHistoricalSystems(stPlayer, { year: 1944, month: 11 }, []);
  check('風船爆弾: AI日本側は自動放球しプレイヤー日本側は任意発動に委ねる',
    stAi.historical.balloonBomb.launches === 1
    && stPlayer.historical.balloonBomb.launches === 0);
  // 図鑑掲載（生産不可）と画面入口・wiki
  const enc = globalThis.SolomonWeaponEncyclopedia;
  const entry = enc.collectEntries().find((e) => e.key === 'jp_balloon_bomb');
  const detail = entry ? enc.detailHtml(entry) : '';
  const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const wikiSrc2 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('風船爆弾: 図鑑に特殊兵器として載り生産できず、放球入口とwikiがある',
    entry?.kind === 'ground' && entry.categoryLabel === '特殊兵器'
    && entry.year === 1944 && entry.episode.includes('茨城県大津')
    && detail.includes('新規建造・生産はできません')
    && !globalThis.SolomonGround.GROUND_WEAPON_TYPES.jp_balloon_bomb.build
    && modalSrc.includes('data-balloon-launch')
    && wikiSrc2.includes("'balloon-bomb'"));
  // 監査2027-01-01: 撃墜率は史実水準（総計約20個/到達約1,000個）、
  // 放球は偏西風期（11月〜4月）のみ、迎撃コストは被害の約10倍
  const stSummer = mkBalloonState('JP'); stSummer.eraYear = 1945; stSummer.eraMonth = 7;
  const stSpring = mkBalloonState('JP'); stSpring.eraYear = 1945; stSpring.eraMonth = 4;
  check('風船爆弾: 撃墜は到達の数%で迎撃コストが被害の約10倍、夏季は放球不可',
    hist.BALLOON_BOMB.interceptRate <= 0.03 && rB.intercepted <= Math.ceil(rB.arrived * 0.03)
    && rB.interceptAvgas + rB.interceptAmmo >= dmgTotal * 7
    && !hist.balloonBombStatus(stSummer).ok && hist.balloonBombStatus(stSpring).ok,
    `intercepted=${rB.intercepted}/${rB.arrived} cost=${rB.interceptAvgas + rB.interceptAmmo} dmg=${dmgTotal}`);
  // 滑走路小損傷は同じ拠点に固定されず回ごとに移る
  const rwIds = [2, 5].map((w) => {
    const stRw = mkBalloonState('JP');
    stRw.historical.balloonBomb = { lastTurn: 1100, launches: w, totalLaunched: w * 1500 };
    return hist.launchBalloonBombs(stRw, []).runwayHitBaseId;
  });
  check('風船爆弾: 滑走路小損傷の対象が回ごとに移り、図鑑にユニット諸元を出さない',
    rwIds[0] && rwIds[1] && rwIds[0] !== rwIds[1]
    && entry.episode.includes('福島県勿来') && entry.episode.includes('ブライ')
    && entry.episode.includes('ハンフォード') && entry.episode.includes('対人爆弾')
    && !detail.includes('対歩兵・陣地攻撃') && !detail.includes('移動倍率'),
    `runway=${rwIds.join(',')}`);
  // コード経路監査2027-01-01: 枯れた拠点の負担再配分・記録の整合・
  // 技術前提・在庫不足時の部分消費なし・第三者ログ
  {
    // 先頭12拠点が枯れていても、残り拠点が迎撃・被害の総量を担う
    const stDry = mkBalloonState('US');
    hist.BALLOON_BOMB.targetBaseIds.forEach((id, i) => {
      if (i < 12) {
        const b = stDry.bases.find((x) => x.id === id);
        b.avgas = 0; b.ammo = 0; b.cement = 0; b.food = 0;
      }
    });
    const rDry = hist.launchBalloonBombs(stDry, []);
    // 全拠点枯渇では出撃できず撃墜も成立せず、文面も実態に合う
    const stEmpty = mkBalloonState('US');
    hist.BALLOON_BOMB.targetBaseIds.forEach((id) => {
      const b = stEmpty.bases.find((x) => x.id === id);
      b.avgas = 0; b.ammo = 0; b.cement = 0; b.food = 0;
    });
    const logsEmpty = [];
    const rEmpty = hist.launchBalloonBombs(stEmpty, logsEmpty);
    check('風船爆弾: 枯れた西海岸拠点の迎撃負担は残り拠点へ回り、全枯渇では撃墜しない',
      rDry.ok && rDry.interceptAvgas >= 200 && rDry.interceptAmmo >= 100
      && Object.values(rDry.damage).reduce((a, v) => a + v, 0) > 0
      && rEmpty.ok && rEmpty.interceptAvgas === 0 && rEmpty.intercepted === 0
      && logsEmpty.length === 1 && logsEmpty[0].includes('十分な迎撃出撃ができません')
      && !logsEmpty[0].includes('小被害が出ています'),
      `dry=${rDry.interceptAvgas}+${rDry.interceptAmmo} empty=${rEmpty.intercepted}`);
    // 改竄記録: 未来lastTurn・回数と食い違う累計・放球済みでlastTurn欠落・
    // 未知フィールド・同ターン内書換えを整合形へ戻し、間隔回避を許さない
    const stFuture = mkBalloonState('JP');
    stFuture.historical.balloonBomb = { lastTurn: 99999, launches: 2, totalLaunched: 999999, evil: 1 };
    const futureStatus = hist.balloonBombStatus(stFuture);
    const stNoLast = mkBalloonState('JP');
    stNoLast.historical.balloonBomb = { lastTurn: 0, launches: 5, totalLaunched: 7500 };
    const noLastStatus = hist.balloonBombStatus(stNoLast);
    const stBroken = mkBalloonState('JP');
    hist.launchBalloonBombs(stBroken, []);
    stBroken.historical.balloonBomb = { lastTurn: 'x', launches: 'y', totalLaunched: 'z' };
    const brokenStatus = hist.balloonBombStatus(stBroken);
    check('風船爆弾: 改竄した放球記録は整合形へ丸められ間隔回避できない',
      !futureStatus.ok && futureStatus.nextInTurns <= 10
      && stFuture.historical.balloonBomb.totalLaunched === 3000
      && !('evil' in stFuture.historical.balloonBomb)
      && !noLastStatus.ok && noLastStatus.nextInTurns === 10
      && !brokenStatus.ok && brokenStatus.nextInTurns === 10
      && Number.isInteger(brokenStatus.launches)
      && Number.isInteger(brokenStatus.totalLaunched)
      && !brokenStatus.reason.includes('NaN'),
      `futureNext=${futureStatus.nextInTurns} noLastNext=${noLastStatus.nextInTurns}`);
    // 技術は前提込みの解禁記録が正本（派生値だけでは解禁しない）
    const stBonusOnly = mkBalloonState('JP');
    stBonusOnly.factions.JP.unlockedTechs = stBonusOnly.factions.JP.unlockedTechs
      .filter((k) => k !== 'jp_sci_balloon_bomb');
    stBonusOnly.factions.JP.techBonuses.balloonBomb = true;
    const stNoPrereq = mkBalloonState('JP');
    stNoPrereq.factions.JP.unlockedTechs = stNoPrereq.factions.JP.unlockedTechs
      .filter((k) => k !== 'jp_sci_base_eng');
    check('風船爆弾: 派生値のみ・前提技術なしでは解禁しない',
      !hist.balloonBombStatus(stBonusOnly).checks.tech
      && !hist.balloonBombStatus(stNoPrereq).checks.tech);
    // 在庫不足・異常値では部分消費も記録更新もしない。第三者には出ない
    const stShort = mkBalloonState('JP');
    const tokyoShort = stShort.bases.find((b) => b.id === 'tokyo');
    tokyoShort.ammo = 29; tokyoShort.cement = 500;
    const rShort = hist.launchBalloonBombs(stShort, []);
    const stInf = mkBalloonState('JP');
    const tokyoInf = stInf.bases.find((b) => b.id === 'tokyo');
    tokyoInf.ammo = Infinity; tokyoInf.cement = Infinity;
    const logsThird = [];
    const stThird = mkBalloonState('SU');
    hist.launchBalloonBombs(stThird, logsThird);
    check('風船爆弾: 在庫不足・無限値では消費も記録も進まず、第三者ログに出ない',
      !rShort.ok && tokyoShort.ammo === 29 && tokyoShort.cement === 500
      && stShort.historical.balloonBomb.launches === 0
      && !hist.balloonBombStatus(stInf).checks.stock
      && logsThird.length === 0);
  }
} catch (e) { check('風船爆弾回帰', false, e.stack); }


// 歴史イベント体系＋月次会議（2027-01-02試作）
try {
  const hev = globalThis.SolomonHistoryEvents;
  const hist = globalThis.SolomonHistorical;
  const mk = (side = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', side);
    hist.ensureHistoricalSystems(st);
    return st;
  };
  // 月次会議（目標・ボーナス方式）: 1935年1月は五相会議の4択で、
  // 選択自体ではステータスが変わらず目標だけが設定される
  const stC = mk();
  const logsC = [];
  hev.processHistoryEvents(stC, { year: 1935, month: 1 }, logsC);
  hev.processHistoryEvents(stC, { year: 1935, month: 1 }, logsC);
  const janChoices = hev.councilStatus(stC).choices;
  const stockKeys = globalThis.SolomonConstants.RESOURCE_KEYS;
  const stockTotalOf = (st) => st.bases.filter((b) => b.owner === 'JP')
    .reduce((a, b) => a + stockKeys.reduce((x, k) => x + Math.max(0, b[k] || 0), 0), 0);
  const stockBefore = stockTotalOf(stC);
  const relBefore = hist.pair(stC, 'JP', 'US').relation;
  const docBefore = stC.factions.JP.doctrinePoints || 0;
  const rCouncil = hev.chooseCouncilFocus(stC, 'fiscal', logsC);
  const janGoal = hev.councilStatus(stC).goals[0];
  check('月次会議: 1935年1月五相会議の4択・選択で目標設定のみ（無変化）',
    janChoices.title === '1935年1月 五相会議'
    && janChoices.lines.length === 6
    && janChoices.lines[0].startsWith('首相「本年の国策について')
    && janChoices.choices.map((c) => c.key).join(',') === 'manchuria,north_china,armament,fiscal'
    && rCouncil.ok && janGoal?.kind === 'stock_growth'
    && Math.abs(janGoal.target - janGoal.baselineValue * 1.10) < 1
    && janChoices.choices.find((c) => c.key === 'fiscal').goalText.includes('10%増やす')
    && stockTotalOf(stC) === stockBefore
    && hist.pair(stC, 'JP', 'US').relation === relBefore
    && (stC.factions.JP.doctrinePoints || 0) === docBefore
    && logsC.some((l) => l.includes('各国も今月の重点を定めた模様')),
    JSON.stringify(janChoices));
  // 財政目標: 備蓄+10%で達成し、工作機械+200が本土最大拠点へ入る
  // （+6%では達成しないことも境界として確認する）
  const homeBase = stC.bases.filter((b) => b.owner === 'JP')
    .reduce((a, b) => ((b.population || 0) > (a.population || 0) ? b : a));
  const mtBefore = homeBase.machineTools || 0;
  homeBase.food = (homeBase.food || 0) + janGoal.baselineValue * 0.06;
  hev.processHistoryEvents(stC, { year: 1935, month: 1 }, logsC);
  const fiscalNotYet = hev.councilStatus(stC).goals.length === 1
    && hev.councilStatus(stC).goalHistory.length === 0;
  homeBase.food = (homeBase.food || 0) + janGoal.baselineValue * 0.05;
  hev.processHistoryEvents(stC, { year: 1935, month: 1 }, logsC);
  const fiscalDone = hev.councilStatus(stC).goalHistory[0];
  check('月次会議: 財政目標は備蓄+10%で達成し工作機械+200を受け取る（+6%では未達成）',
    fiscalNotYet && fiscalDone?.status === 'achieved'
    && (homeBase.machineTools || 0) === mtBefore + 200
    && fiscalDone.resultText.includes(homeBase.short)
    && logsC.some((l) => l.includes('目標「財政の健全化を図る」を達成')),
    JSON.stringify(fiscalDone));
  // 2月は汎用4択。未決のまま3月へ進むと目標なしで記録される
  hev.processHistoryEvents(stC, { year: 1935, month: 2 }, logsC);
  const febKeys = hev.councilStatus(stC).choices.choices.map((c) => c.key).join(',');
  hev.processHistoryEvents(stC, { year: 1935, month: 3 }, logsC);
  check('月次会議: 汎用月は4択・未決は目標なしで月次が続く',
    febKeys === 'armament,operations,diplomacy,economy'
    && hev.councilStatus(stC).pendingMonth === '1935-3'
    && hev.councilStatus(stC).history.some((h) => h.month === '1935-2' && h.focus === null)
    && hev.councilStatus(stC).goals.length === 0);
  // 満洲目標: 大連の工業施設Lv増で達成し鉄鋼・セメント+500が大連へ
  const stM = mk();
  hev.processHistoryEvents(stM, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stM, 'manchuria', []);
  const dalian = stM.bases.find((b) => b.id === 'dalian');
  const dalianIron = dalian.iron || 0, dalianCement = dalian.cement || 0;
  dalian.industry = { ...(dalian.industry || {}), cementPlant: (dalian.industry?.cementPlant || 0) + 1 };
  hev.processHistoryEvents(stM, { year: 1935, month: 6 }, []);
  check('月次会議: 満洲目標は大連の工業施設建設で達成し大連へ+500ずつ',
    hev.councilStatus(stM).goalHistory[0]?.status === 'achieved'
    && (dalian.iron || 0) === dalianIron + 500
    && (dalian.cement || 0) === dalianCement + 500);
  // 華北目標: 3か所の情報レベル上昇で達成し、さらに1段階上がる
  const stN = mk();
  hev.processHistoryEvents(stN, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stN, 'north_china', []);
  const ncIds = hev.NORTH_CHINA_BASE_IDS.slice(0, 3);
  ncIds.forEach((id) => {
    const b = stN.bases.find((x) => x.id === id);
    b.intel = { ...(b.intel || {}), JP: { ...(b.intel?.JP || {}), detailLevel: 1, everInspected: true } };
  });
  hev.processHistoryEvents(stN, { year: 1935, month: 6 }, []);
  check('月次会議: 華北目標は3か所の情報レベル上昇で達成しさらに上がる',
    hev.councilStatus(stN).goalHistory[0]?.status === 'achieved'
    && ncIds.every((id) => stN.bases.find((x) => x.id === id).intel.JP.detailLevel === 2)
    && hev.councilStatus(stN).goalHistory[0].resultText.includes('情報レベル'));
  // 軍備目標: 艦艇3隻起工（商船は数えない）で戦訓+10
  const stA = mk();
  hev.processHistoryEvents(stA, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stA, 'armament', []);
  const docA = stA.factions.JP.doctrinePoints || 0;
  stA.buildQueue.push({ id: 'test_merchant', owner: 'JP', kind: 'merchant', classKey: 'x' },
    { id: 'test_keel1', owner: 'JP', classKey: 'jp_dd' },
    { id: 'test_keel2', owner: 'JP', classKey: 'jp_dd' });
  hev.processHistoryEvents(stA, { year: 1935, month: 6 }, []);
  const keelProgress = hev.councilStatus(stA).goals[0]?.progress;
  stA.buildQueue.push({ id: 'test_keel3', owner: 'JP', classKey: 'jp_cl' });
  hev.processHistoryEvents(stA, { year: 1935, month: 7 }, []);
  check('月次会議: 軍備目標は艦艇3隻起工で達成し戦訓+10（商船除外）',
    keelProgress === 2
    && hev.councilStatus(stA).goalHistory[0]?.status === 'achieved'
    && (stA.factions.JP.doctrinePoints || 0) === docA + 10);
  // 未達成: 期限を過ぎてもマイナスなしで記録される
  const stMiss = mk();
  hev.processHistoryEvents(stMiss, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stMiss, 'fiscal', []);
  const mtMiss = stMiss.bases.filter((b) => b.owner === 'JP')
    .reduce((a, b) => a + (b.machineTools || 0), 0);
  hev.processHistoryEvents(stMiss, { year: 1935, month: 3 }, []);
  check('月次会議: 未達成は記録のみでマイナスなし',
    hev.councilStatus(stMiss).goalHistory[0]?.status === 'missed'
    && stMiss.bases.filter((b) => b.owner === 'JP')
      .reduce((a, b) => a + (b.machineTools || 0), 0) === mtMiss);
  // セーブ往復: 進行中目標と達成記録が残る
  const saveApi = globalThis.SolomonStrategicSave;
  const restored = saveApi.importStrategicSaveData(
    JSON.parse(saveApi.exportStrategicSaveData(stA)));
  check('月次会議: セーブ往復で目標の達成記録が残る',
    hev.councilStatus(restored).goalHistory.some((g) => g.key === 'armament' && g.status === 'achieved'));
  // 代表イベントは条件で発火し、選択で分岐フラグと記録が残る
  const stE = mk();
  stE.eraYear = 1935; stE.eraMonth = 6;
  hev.processHistoryEvents(stE, { year: 1935, month: 6 }, []);
  const pendingIds = hev.pendingEvents(stE).map((e) => e.id);
  const cnBefore = hist.pair(stE, 'JP', 'CN').relation;
  const rChoice = hev.chooseEvent(stE, 'north_china_policy_1935', 'hold', []);
  check('歴史イベント: 華北工作の方針が発火し現状維持で関係が改善する',
    pendingIds.includes('north_china_policy_1935') && rChoice.ok
    && stE.historyEvents.flags.northChinaHold === true
    && hist.pair(stE, 'JP', 'CN').relation === cnBefore + 4
    && hev.historyRecord(stE).some((r) => r.title === '華北工作の方針'));
  // 条件型: 広州を押さえていなければ援蒋ルート圧力は発火しない
  const stCond = mk();
  stCond.eraYear = 1938; stCond.eraMonth = 10;
  hev.processHistoryEvents(stCond, { year: 1938, month: 10 }, []);
  const noGuangzhou = !hev.pendingEvents(stCond).some((e) => e.id === 'aid_route_pressure_1938');
  stCond.bases.find((b) => b.id === 'guangzhou').owner = 'JP';
  hev.processHistoryEvents(stCond, { year: 1938, month: 11 }, []);
  check('歴史イベント: 援蒋ルート圧力は広州所有が条件',
    noGuangzhou && hev.pendingEvents(stCond).some((e) => e.id === 'aid_route_pressure_1938'));
  // プレイヤーが日本以外なら日本の選択はAIが行い、記録だけが残る
  const stAi = mk('US');
  stAi.eraYear = 1937; stAi.eraMonth = 8;
  hist.setPair(stAi, 'JP', 'CN', { alignment: 'hostile', war: true });
  const logsAi = [];
  hev.processHistoryEvents(stAi, { year: 1937, month: 8 }, logsAi);
  check('歴史イベント: 非日本プレイヤーではAIが分岐を決める',
    Boolean(stAi.historyEvents.done.china_war_scope_1937)
    && hev.pendingEvents(stAi).length === 0
    && hev.historyRecord(stAi).length >= 1
    && logsAi.some((l) => l.includes('歴史の分岐')));
  // 改竄セーブ耐性: 未知ID・未知選択肢・異常な重点は落とす
  const stBad = mk();
  stBad.eraYear = 1935; stBad.eraMonth = 6;
  stBad.historyEvents = {
    pending: ['north_china_policy_1935', 'evil_event', '__proto__'],
    done: { china_war_scope_1937: 'evil_choice', soviet_policy_1939: 'watch' },
    flags: { northChinaPush: true, evilFlag: true },
    record: [{ year: 'x', month: 99, title: '題', text: '文' }, { bad: 1 }],
    council: { lastMonth: 'bad', focus: 'evil', history: [{ month: '1935-1', focus: 'armament' }] },
    councilPending: 'not-a-month', aiFocus: { US: 'armament', XX: 'evil' }
  };
  const heBad = hev.ensureHistoryEvents(stBad);
  check('歴史イベント: 改竄セーブの未知ID・選択肢・重点を落とす',
    heBad.pending.length === 1 && !heBad.done.china_war_scope_1937
    && heBad.done.soviet_policy_1939 === 'watch'
    && heBad.flags.northChinaPush === true && !heBad.flags.evilFlag
    && heBad.record.length === 0 && heBad.council.focus === null
    && heBad.councilPending === null && heBad.aiFocus.US === 'armament'
    && !heBad.aiFocus.XX);
  // 改竄目標: 未知の種類は落とし、ボーナス量は保存値で増やせない
  const stBadGoal = mk();
  stBadGoal.historyEvents = { council: { goals: [
    { kind: 'evil', key: 'manchuria', month: '1935-1', deadlineMonth: '1935-12' },
    { kind: 'dalian_industry', key: 'manchuria', month: '1935-1', deadlineMonth: '1935-12',
      side: 'JP', label: '満洲の育成を急ぐ', target: 1, progress: 0,
      baselineValue: 0, bonusAmount: 99999 }
  ] }, migrated: true };
  const dalianBad = stBadGoal.bases.find((b) => b.id === 'dalian');
  const ironBad = dalianBad.iron || 0;
  hev.processHistoryEvents(stBadGoal, { year: 1935, month: 6 }, []);
  check('月次会議: 改竄目標の未知種類・ボーナス量改竄を落とし付与しない',
    hev.councilStatus(stBadGoal).goalHistory.length === 0
    && (dalianBad.iron || 0) === ironBad);

  // 監査2027-01-02: 期限翌月の最初の判定で確定し、その月ずっと達成扱いにしない
  const stDeadline = mk();
  hev.processHistoryEvents(stDeadline, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stDeadline, 'fiscal', []);
  const deadlineGoal = hev.councilStatus(stDeadline).goals[0];
  hev.processHistoryEvents(stDeadline, { year: 1935, month: 2 }, []);
  const missedAtFeb = hev.councilStatus(stDeadline).goalHistory[0]?.status === 'missed';
  const homeDeadline = stDeadline.bases.filter((b) => b.owner === 'JP')
    .reduce((a, b) => ((b.population || 0) > (a.population || 0) ? b : a));
  const mtDeadline = homeDeadline.machineTools || 0;
  homeDeadline.food = (homeDeadline.food || 0) + deadlineGoal.baselineValue * 0.1;
  hev.processHistoryEvents(stDeadline, { year: 1935, month: 2 }, []);
  check('月次会議監査: 財政目標は2月最初の判定で未達成確定・その後の増加で達成しない',
    missedAtFeb && (homeDeadline.machineTools || 0) === mtDeadline
    && hev.councilStatus(stDeadline).goalHistory.length === 1);
  // 監査2027-01-02: 改竄目標の組み合わせ・重複・達成済み戻しで二重付与しない
  const stTamper = mk();
  const fakeFiscal = { kind: 'stock_growth', key: 'fiscal', month: '1935-1',
    deadlineMonth: '1960-12', side: 'JP', target: 1, baselineValue: 0, bonusAmount: 1000 };
  stTamper.historyEvents = { council: { goals: Array.from({ length: 24 }, () => ({ ...fakeFiscal })) },
    migrated: true };
  const mtTamper = stTamper.bases.reduce((a, b) => a + (b.machineTools || 0), 0);
  hev.processHistoryEvents(stTamper, { year: 1935, month: 6 }, []);
  const stMovedBack = mk();
  hev.processHistoryEvents(stMovedBack, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stMovedBack, 'armament', []);
  stMovedBack.buildQueue.push({ id: 'audit_k1', owner: 'JP', classKey: 'jp_dd' },
    { id: 'audit_k2', owner: 'JP', classKey: 'jp_dd' },
    { id: 'audit_k3', owner: 'JP', classKey: 'jp_dd' },
    { id: 'audit_req', owner: 'JP', kind: 'requisition', classKey: 'jp_tp' });
  hev.processHistoryEvents(stMovedBack, { year: 1935, month: 6 }, []);
  const docMoved = stMovedBack.factions.JP.doctrinePoints || 0;
  const movedSave = JSON.parse(JSON.stringify(stMovedBack.historyEvents));
  movedSave.council.goals = [movedSave.council.goalHistory[0]];
  stMovedBack.historyEvents = movedSave;
  hev.processHistoryEvents(stMovedBack, { year: 1935, month: 7 }, []);
  const stProgressTamper = mk();
  stProgressTamper.historyEvents = { council: { goals: [
    { kind: 'dalian_industry', key: 'manchuria', month: '1935-1', deadlineMonth: '1935-12',
      side: 'JP', target: 1, progress: 1, baselineValue: 99, bonusAmount: 0 }] }, migrated: true };
  const dalianTamper = stProgressTamper.bases.find((b) => b.id === 'dalian');
  const ironTamper = dalianTamper.iron || 0;
  hev.processHistoryEvents(stProgressTamper, { year: 1935, month: 6 }, []);
  check('月次会議監査: 改竄目標・重複・達成済み戻し・進捗改竄でボーナスを増やせない',
    stTamper.bases.reduce((a, b) => a + (b.machineTools || 0), 0) === mtTamper
    && hev.councilStatus(stTamper).goalHistory.length === 0
    && (stMovedBack.factions.JP.doctrinePoints || 0) === docMoved
    && (dalianTamper.iron || 0) === ironTamper);
  // 監査2027-01-02: councilBiasは1935年1月確定ボーナスと非日本プレイヤーに掛からない
  const stBiasJan = mk();
  stBiasJan.historyEvents = { councilBias: 'economy', migrated: true };
  hev.processHistoryEvents(stBiasJan, { year: 1935, month: 1 }, []);
  const janBiasTexts = hev.councilStatus(stBiasJan).choices.choices.map((c) => c.bonusText).join(' ');
  hev.chooseCouncilFocus(stBiasJan, 'fiscal', []);
  const janBiasAmount = hev.councilStatus(stBiasJan).goals[0]?.bonusAmount;
  hev.processHistoryEvents(stBiasJan, { year: 1935, month: 2 }, []);
  const febBiasText = hev.councilStatus(stBiasJan).choices.choices
    .find((c) => c.key === 'economy')?.bonusText || '';
  const stBiasUs = mk('US');
  stBiasUs.eraYear = 1935; stBiasUs.eraMonth = 5;
  stBiasUs.historyEvents = { councilBias: 'economy', migrated: true };
  hev.processHistoryEvents(stBiasUs, { year: 1935, month: 5 }, []);
  const usBiasText = hev.councilStatus(stBiasUs).choices.choices
    .find((c) => c.key === 'economy')?.bonusText || '';
  const usBriefing = hev.councilStatus(stBiasUs).briefing.join(' ');
  check('月次会議監査: 会議バイアスは汎用月・日本担当だけに掛かり敵の節目を漏らさない',
    janBiasTexts.includes('工作機械+200') && janBiasAmount === 200
    && febBiasText.includes('鉄鋼+300') && usBiasText.includes('鉄鋼+200')
    && !usBriefing.includes('華北工作の方針'));
  // 監査2027-01-02: 本土最大拠点は占領した大都市でなく本土拠点を優先する
  const stHome = mk();
  const shanghaiHome = stHome.bases.find((b) => b.id === 'shanghai');
  if (shanghaiHome) { shanghaiHome.owner = 'JP'; shanghaiHome.population = 99999; }
  hev.processHistoryEvents(stHome, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stHome, 'fiscal', []);
  const homeGoal = hev.councilStatus(stHome).goals[0];
  const tokyoHome = stHome.bases.find((b) => b.id === 'tokyo');
  const mtHome = tokyoHome.machineTools || 0;
  tokyoHome.food = (tokyoHome.food || 0) + homeGoal.baselineValue * 0.11;
  hev.processHistoryEvents(stHome, { year: 1935, month: 1 }, []);
  check('月次会議監査: 財政ボーナスは本土最大拠点（京浜）へ入る',
    hev.councilStatus(stHome).goalHistory[0]?.status === 'achieved'
    && (tokyoHome.machineTools || 0) === mtHome + 200
    && hev.councilStatus(stHome).goalHistory[0].resultText.includes(tokyoHome.short));
  // 財政目標10%化2027-01-02: 旧仕様（+5%）の進行中目標は+10%へ移行する
  const stLegacyFiscal = mk();
  hev.processHistoryEvents(stLegacyFiscal, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stLegacyFiscal, 'fiscal', []);
  const legacyGoal = stLegacyFiscal.historyEvents.council.goals[0];
  legacyGoal.target = legacyGoal.baselineValue * 1.05;
  legacyGoal.goalText = '目標: 1935年1月中に備蓄合計を年初より5%増やす';
  stLegacyFiscal.historyEvents = JSON.parse(JSON.stringify(stLegacyFiscal.historyEvents));
  hev.processHistoryEvents(stLegacyFiscal, { year: 1935, month: 1 }, []);
  const migratedGoal = hev.councilStatus(stLegacyFiscal).goals[0];
  check('月次会議: 旧仕様+5%の財政目標は読み込みで+10%へ移行し失われない',
    migratedGoal?.key === 'fiscal'
    && Math.abs(migratedGoal.target - migratedGoal.baselineValue * 1.10) < 1
    && migratedGoal.goalText.includes('10%増やす'));
  // 監査2027-01-02: 大連建設後に失陥しても達成し受け取り先が本土へ振り替わる
  const stDalianLost = mk();
  hev.processHistoryEvents(stDalianLost, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stDalianLost, 'manchuria', []);
  const dalianLost = stDalianLost.bases.find((b) => b.id === 'dalian');
  dalianLost.industry = { ...(dalianLost.industry || {}),
    cementPlant: (dalianLost.industry?.cementPlant || 0) + 1 };
  dalianLost.owner = 'CN';
  const tokyoLost = stDalianLost.bases.find((b) => b.id === 'tokyo');
  const ironLost = tokyoLost.iron || 0;
  hev.processHistoryEvents(stDalianLost, { year: 1935, month: 6 }, []);
  check('月次会議監査: 大連失陥時はボーナスが本土最大拠点へ振り替わる',
    hev.councilStatus(stDalianLost).goalHistory[0]?.status === 'achieved'
    && (tokyoLost.iron || 0) === ironLost + 500
    && hev.councilStatus(stDalianLost).goalHistory[0].resultText.includes(tokyoLost.short));
  // 監査2027-01-02: 汎用目標（作戦・外交・経済）と戦時目標の達成
  const stGeneric = mk();
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 2 }, []);
  hev.chooseCouncilFocus(stGeneric, 'operations', []);
  const enemyBase = stGeneric.bases.find((b) => b.owner === 'CN'
    && (b.intel?.JP?.detailLevel || 0) === 0);
  enemyBase.intel = { ...(enemyBase.intel || {}),
    JP: { ...(enemyBase.intel?.JP || {}), detailLevel: 1, everInspected: true } };
  const tokyoGeneric = stGeneric.bases.find((b) => b.id === 'tokyo');
  const foodGeneric = tokyoGeneric.food || 0;
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 2 }, []);
  const opsDone = hev.councilStatus(stGeneric).goalHistory.at(-1);
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 3 }, []);
  hev.chooseCouncilFocus(stGeneric, 'diplomacy', []);
  const mtGeneric = tokyoGeneric.machineTools || 0;
  hist.pair(stGeneric, 'JP', 'US').relation += 2;
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 3 }, []);
  const dipDone = hev.councilStatus(stGeneric).goalHistory.at(-1);
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 4 }, []);
  hev.chooseCouncilFocus(stGeneric, 'economy', []);
  const econGoal = hev.councilStatus(stGeneric).goals.at(-1);
  const ironGeneric = tokyoGeneric.iron || 0;
  tokyoGeneric.food = (tokyoGeneric.food || 0) + econGoal.baselineValue * 0.06;
  hev.processHistoryEvents(stGeneric, { year: 1935, month: 4 }, []);
  const econDone = hev.councilStatus(stGeneric).goalHistory.at(-1);
  const stWar = mk();
  hist.setPair(stWar, 'JP', 'CN', { alignment: 'hostile', war: true });
  hev.processHistoryEvents(stWar, { year: 1935, month: 8 }, []);
  const warArmText = hev.councilStatus(stWar).choices.choices
    .find((c) => c.key === 'armament');
  hev.chooseCouncilFocus(stWar, 'armament', []);
  const warGoal = hev.councilStatus(stWar).goals[0];
  check('月次会議監査: 汎用作戦・外交・経済目標の達成と戦時目標の拡大',
    opsDone?.status === 'achieved' && (tokyoGeneric.food || 0) >= foodGeneric + 600
    && dipDone?.status === 'achieved' && (tokyoGeneric.machineTools || 0) === mtGeneric + 40
    && econDone?.status === 'achieved' && (tokyoGeneric.iron || 0) === ironGeneric + 200
    && warArmText.goalText.includes('艦艇2隻') && warArmText.bonusText.includes('弾薬+1200')
    && warGoal?.target === 2 && warGoal?.bonusAmount === 1200,
    JSON.stringify({ opsDone, dipDone, econDone, warArmText, warGoal }));
  // 監査2027-01-02: 華北ボーナス上限と進行中目標のセーブ往復
  const stNorthCap = mk();
  const capIds = hev.NORTH_CHINA_BASE_IDS.slice(0, 3);
  const capFirst = stNorthCap.bases.find((b) => b.id === capIds[0]);
  capFirst.intel = { ...(capFirst.intel || {}),
    JP: { ...(capFirst.intel?.JP || {}), detailLevel: 1, everInspected: true } };
  hev.processHistoryEvents(stNorthCap, { year: 1935, month: 1 }, []);
  hev.chooseCouncilFocus(stNorthCap, 'north_china', []);
  capIds.forEach((id) => {
    const b = stNorthCap.bases.find((x) => x.id === id);
    b.intel.JP = { ...(b.intel?.JP || {}), detailLevel: id === capIds[0] ? 2 : 1, everInspected: true };
  });
  const restoredActive = saveApi.importStrategicSaveData(
    JSON.parse(saveApi.exportStrategicSaveData(stNorthCap)));
  const activeKept = hev.councilStatus(restoredActive).goals
    .some((g) => g.key === 'north_china' && g.target === 3);
  hev.processHistoryEvents(stNorthCap, { year: 1935, month: 6 }, []);
  check('月次会議監査: 華北情報レベル上限2で止まり進行中目標がセーブ往復する',
    activeKept
    && hev.councilStatus(stNorthCap).goalHistory[0]?.status === 'achieved'
    && capIds.every((id) => stNorthCap.bases.find((x) => x.id === id).intel.JP.detailLevel === 2));

  // 監査2027-01-02: 会議モーダルを閉じて外交画面から開き直す入口がある
  const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  check('月次会議監査: 会議の閉じる・開き直し入口がある',
    modalsSrc.includes('data-council-defer') && modalsSrc.includes('data-council-reopen')
    && modalsSrc.includes("onDone('deferred')"));
  // 監査2027-01-02: 非日本担当の外交目標でも日本との関係改善を数える
  const stDipUs = mk('US');
  hev.processHistoryEvents(stDipUs, { year: 1935, month: 2 }, []);
  hev.chooseCouncilFocus(stDipUs, 'diplomacy', []);
  hist.pair(stDipUs, 'US', 'JP').relation += 2;
  hev.processHistoryEvents(stDipUs, { year: 1935, month: 2 }, []);
  check('月次会議監査: 非日本担当の外交目標で日本との関係改善を数える',
    hev.councilStatus(stDipUs).goalHistory.at(-1)?.status === 'achieved');

  // 監査修正: 未来イベント直接確定・pendingSince欠落・旧セーブ移行・予告条件
  const stFuture = mk();
  const rFuture = hev.chooseEvent(stFuture, 'us_negotiation_1941', 'compromise', []);
  const stOld = mk();
  stOld.eraYear = 1942; stOld.eraMonth = 1;
  stOld.bases.find((b) => b.id === 'guangzhou').owner = 'JP';
  hev.processHistoryEvents(stOld, { year: 1942, month: 1 }, []);
  const stPend = mk();
  stPend.currentTurn = 100;
  stPend.historyEvents = { pending: ['north_china_policy_1935'], migrated: true };
  hev.processHistoryEvents(stPend, { year: 1935, month: 6 }, []);
  stPend.currentTurn = 161;
  hev.processHistoryEvents(stPend, { year: 1935, month: 7 }, []);
  check('歴史イベント監査: 未来確定不可・旧セーブ失効記録なし・判断待ち自動決定',
    !rFuture.ok && hev.historyRecord(stOld).length === 0
    && hev.pendingEvents(stOld).length === 0
    && Boolean(stPend.historyEvents.done.north_china_policy_1935),
    JSON.stringify({ rFuture, old: hev.historyRecord(stOld), pend: stPend.historyEvents.done }));
  const stBadMonth = mk();
  stBadMonth.historyEvents = { councilPending: '9999-99', council: { lastMonth: '1935-13', history: [{ month: 'x'.repeat(1000), focus: 'armament' }] }, record: [{ year: 1935, month: 1, title: '<img src=x>', text: '<b>x</b>' }] };
  const heBadMonth = hev.ensureHistoryEvents(stBadMonth);
  check('歴史イベント監査: 異常な月キーと記録のHTMLを落とす',
    heBadMonth.councilPending === null && heBadMonth.council.lastMonth === null
    && heBadMonth.council.history.length === 0
    && heBadMonth.record.length === 0);
  // 2月以降の月次会議: 節目専用文章・戦況別汎用・条件落とし・場面保持
  const stScene = mk();
  hev.processHistoryEvents(stScene, { year: 1936, month: 3 }, []);
  const mar1936 = hev.councilStatus(stScene).choices;
  const stNoChina = mk();
  hev.processHistoryEvents(stNoChina, { year: 1937, month: 8 }, []);
  const aug1937Peace = hev.councilStatus(stNoChina).choices;
  const stChina = mk();
  hist.setPair(stChina, 'JP', 'CN', { alignment: 'hostile', war: true });
  hev.processHistoryEvents(stChina, { year: 1937, month: 8 }, []);
  const aug1937War = hev.councilStatus(stChina).choices;
  hev.chooseCouncilFocus(stChina, 'armament', []);
  const chinaGoal = hev.councilStatus(stChina).goals[0];
  const stSouth = mk();
  hist.setPair(stSouth, 'JP', 'UK', { alignment: 'hostile', war: true });
  hev.processHistoryEvents(stSouth, { year: 1935, month: 5 }, []);
  const southScene = hev.councilStatus(stSouth).choices;
  const stPac = mk();
  hist.setPair(stPac, 'JP', 'US', { alignment: 'hostile', war: true });
  hist.setPair(stPac, 'JP', 'CN', { alignment: 'hostile', war: true });
  stPac.historical.flags.tripartite = true;
  const guadPac = stPac.bases.find((b) => b.id === 'guadalcanal');
  if (guadPac) guadPac.owner = 'US';
  hev.processHistoryEvents(stPac, { year: 1942, month: 8 }, []);
  const aug1942 = hev.councilStatus(stPac).choices;
  const stFeb = mk();
  hev.processHistoryEvents(stFeb, { year: 1935, month: 2 }, []);
  const feb1935 = hev.councilStatus(stFeb).choices;
  check('月次会議: 節目専用文章と戦況別汎用文章が出る',
    mar1936.title === '1936年3月 五相会議' && mar1936.lines.length === 6
    && mar1936.choices[0].label === '軍の統制と軍備を固める'
    && mar1936.choices.every((c) => c.goalText.includes('目標:') && c.bonusText.includes('達成ボーナス:'))
    && aug1937Peace.sceneId === 'peace' && !aug1937Peace.title.includes('臨時閣議')
    && aug1937War.title === '1937年8月 臨時閣議' && aug1937War.sceneId === 'm1937_8'
    && chinaGoal?.sceneId === 'm1937_8' && chinaGoal?.label === '戦線への補充を急ぐ'
    && southScene.sceneId === 'south' && southScene.lines.join('').includes('南方')
    && aug1942.title === '1942年8月 大本営政府連絡会議'
    && feb1935.sceneId === 'peace' && feb1935.lines.length === 6
    && feb1935.choices.map((c) => c.key).join(',') === 'armament,operations,diplomacy,economy',
    JSON.stringify({ mar1936, aug1937Peace, aug1937War, southScene, aug1942, feb1935 }));
  // 場面IDのセーブ往復と改竄（月違い節目・未知IDは汎用表示へ、量は増えない）
  stChina.eraYear = 1937; stChina.eraMonth = 8;
  const restoredScene = saveApi.importStrategicSaveData(
    JSON.parse(saveApi.exportStrategicSaveData(stChina)));
  const sceneKept = hev.councilStatus(restoredScene).goals
    .some((g) => g.sceneId === 'm1937_8' && g.label === '戦線への補充を急ぐ');
  const stSceneTamper = mk();
  stSceneTamper.eraYear = 1935; stSceneTamper.eraMonth = 3;
  stSceneTamper.historyEvents = { migrated: true, council: { goals: [
    { month: '1935-2', key: 'armament', kind: 'ship_keel', deadlineMonth: '1935-2',
      target: 1, bonusAmount: 600, sceneId: 'm1944_7', side: 'JP' },
    { month: '1935-3', key: 'economy', kind: 'stock_growth', deadlineMonth: '1935-3',
      baselineValue: 700000, target: 714000, bonusAmount: 200, sceneId: '__proto__', side: 'JP' }
  ] } };
  const tamperGoals = hev.councilStatus(stSceneTamper).goals;
  check('月次会議: 場面IDがセーブ往復し改竄場面は汎用表示へ落ちる',
    sceneKept
    && tamperGoals.length === 2
    && tamperGoals[0].bonusAmount === 600 && tamperGoals[1].bonusAmount === 200 && tamperGoals.every((g) => g.sceneId === null)
    && tamperGoals[0].label === '軍備',
    JSON.stringify({ sceneKept, restored: hev.councilStatus(restoredScene).goals, tamperGoals }));
  // 月次会議監査2027-01-02: 場面IDは担当陣営と一致するものだけ残る
  // （非日本担当へ日本専用場面、日本担当へ非日本用genericを持ち込めない）
  const sceneSideCases = [['US', 'pacific'], ['US', 'm1937_8'], ['US', 'peace'],
    ['US', 'generic'], ['JP', 'generic'], ['JP', 'pacific']].map(([side, sceneId]) => {
    const st = mk(side);
    st.eraYear = 1937; st.eraMonth = 9;
    st.historyEvents = { migrated: true, council: { goals: [
      { month: '1937-8', key: 'armament', kind: 'ship_keel', deadlineMonth: '1937-8',
        target: 1, bonusAmount: 600, sceneId, side }] } };
    const g = hev.councilStatus(st).goals[0];
    return { side, sceneId, kept: g?.sceneId ?? null, label: g?.label };
  });
  check('月次会議監査: 場面IDは担当陣営と一致するものだけ残る',
    sceneSideCases[0].kept === null && sceneSideCases[1].kept === null
    && sceneSideCases[2].kept === null && sceneSideCases[3].kept === 'generic'
    && sceneSideCases[4].kept === null && sceneSideCases[5].kept === 'pacific'
    && sceneSideCases[0].label === '軍備' && sceneSideCases[1].label === '軍備',
    JSON.stringify(sceneSideCases));
  // 月次会議監査: 過去月のpendingで昔の会議を再び開けない（当月だけ有効）
  const stStale = mk();
  stStale.eraYear = 1940; stStale.eraMonth = 5;
  stStale.historyEvents = { migrated: true, councilPending: '1935-1',
    council: { lastMonth: '1940-4', history: [], goals: [], goalHistory: [] } };
  const staleStatus = hev.councilStatus(stStale);
  const stCurrent = mk();
  stCurrent.eraYear = 1940; stCurrent.eraMonth = 5;
  stCurrent.historyEvents = { migrated: true, councilPending: '1940-5',
    council: { lastMonth: '1940-4', history: [], goals: [], goalHistory: [] } };
  check('月次会議監査: 過去月のpendingは無効で当月だけ会議が開く',
    staleStatus.pendingMonth === null && staleStatus.choices === null
    && !hev.chooseCouncilFocus(stStale, 'fiscal', []).ok
    && hev.councilStatus(stCurrent).pendingMonth === '1940-5',
    JSON.stringify({ stale: staleStatus.pendingMonth }));
  // 月次会議監査: 1935年1月専用キーは非日本担当・他月へ漏れない
  const stFocusLeak = mk('US');
  stFocusLeak.eraYear = 1935; stFocusLeak.eraMonth = 2;
  stFocusLeak.historyEvents = { migrated: true, council: {
    lastMonth: '1935-1', focus: 'manchuria',
    history: [{ month: '1935-1', focus: 'manchuria' }], goals: [], goalHistory: [] } };
  const stFocusJan = mk();
  stFocusJan.eraYear = 1935; stFocusJan.eraMonth = 2;
  stFocusJan.historyEvents = { migrated: true, council: {
    lastMonth: '1935-1', focus: 'manchuria',
    history: [{ month: '1935-1', focus: 'manchuria' }], goals: [], goalHistory: [] } };
  check('月次会議監査: 1935年1月専用キーは日本担当のその月だけ残る',
    hev.councilStatus(stFocusLeak).focusLabel === null
    && hev.councilStatus(stFocusLeak).history[0].focus === null
    && hev.councilStatus(stFocusJan).focusLabel === '満洲の育成を急ぐ',
    JSON.stringify({ leak: hev.councilStatus(stFocusLeak).focusLabel }));
  // 月次会議監査: 全陣営との交戦で平時文章にならず、優勢・劣勢は
  // 自国所有拠点数の閾値（125以上／85以下）だけで決まる
  const warSceneIds = ['US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU']
    .map((other) => {
      const st = mk();
      hist.setPair(st, 'JP', other, { alignment: 'hostile', war: true });
      hev.processHistoryEvents(st, { year: 1935, month: 5 }, []);
      return [other, hev.councilStatus(st).choices.sceneId];
    });
  const staffLineOf = (owned) => {
    const st = mk();
    hist.setPair(st, 'JP', 'US', { alignment: 'hostile', war: true });
    const own = st.bases.filter((b) => b.owner === 'JP');
    if (own.length > owned) own.slice(owned).forEach((b) => { b.owner = 'NEUTRAL'; });
    else st.bases.filter((b) => b.owner !== 'JP')
      .slice(0, owned - own.length).forEach((b) => { b.owner = 'JP'; });
    hev.processHistoryEvents(st, { year: 1935, month: 5 }, []);
    return hev.councilStatus(st).choices.lines.find((l) => l.startsWith('参謀')) || null;
  };
  check('月次会議監査: 交戦相手を網羅し優勢・劣勢は所有拠点数だけで決まる',
    warSceneIds.every(([, id]) => id !== 'peace')
    && (staffLineOf(125) || '').startsWith('参謀次長') && (staffLineOf(125) || '').includes('占領地は広く')
    && staffLineOf(124) === null && staffLineOf(86) === null
    && (staffLineOf(85) || '').includes('占領地の維持は重く'),
    JSON.stringify(warSceneIds));
  // 節目一覧の年代整合: 大本営は1937年11月以降、御前会議は1941年以降のみ
  const milestoneTitles = Object.entries(hev.COUNCIL_MILESTONES)
    .map(([month, sc]) => [month, sc.title]);
  check('月次会議: 節目の会議名が年代に合う',
    milestoneTitles.every(([month, title]) => {
      const [y, m] = month.split('-').map(Number);
      if (title.includes('大本営')) return y > 1937 || (y === 1937 && m >= 11);
      if (title.includes('御前会議')) return y >= 1941;
      return true;
    }) && milestoneTitles.length === 13,
    JSON.stringify(milestoneTitles));

  // 月次会議 歴史考証修正2027-01-02: 節目文章の史実前提を条件で守る
  // （中1〜中4・中〜低1・低1〜低5）。前提が無い月は戦況別汎用へ落ちる。
  const sceneOf = (setup, year, month) => {
    const st = mk();
    setup(st);
    hev.processHistoryEvents(st, { year, month }, []);
    return hev.councilStatus(st).choices;
  };
  const warWith = (...others) => (st) => others.forEach((o) =>
    hist.setPair(st, 'JP', o, { alignment: 'hostile', war: true }));
  const apr1941Full = sceneOf((st) => {
    warWith('CN')(st);
    st.historical.flags.sovietNeutrality = true;
    st.historical.flags.tripartite = true;
    st.historical.flags.northernIndochina = true;
  }, 1941, 4);
  const apr1941SovietWar = sceneOf((st) => {
    warWith('CN', 'SU')(st);
    st.historical.flags.sovietNeutrality = true;
    st.historical.flags.tripartite = true;
    st.historical.flags.northernIndochina = true;
  }, 1941, 4);
  const apr1941NoTreaty = sceneOf(warWith('CN'), 1941, 4);
  const jul1940NoChina = sceneOf(() => {}, 1940, 7);
  const jul1940China = sceneOf(warWith('CN'), 1940, 7);
  const sep1941NoChina = sceneOf(() => {}, 1941, 9);
  const apr1938 = sceneOf(warWith('CN'), 1938, 4);
  const aug1942Held = sceneOf((st) => {
    warWith('US', 'CN')(st);
    st.historical.flags.tripartite = true;
    st.bases.find((b) => b.id === 'guadalcanal').owner = 'JP';
  }, 1942, 8);
  const jul1944Held = sceneOf((st) => {
    warWith('US')(st);
    st.historical.flags.tripartite = true;
  }, 1944, 7);
  const jul1944Lost = sceneOf((st) => {
    warWith('US')(st);
    st.historical.flags.tripartite = true;
    st.bases.find((b) => b.id === 'saipan').owner = 'US';
  }, 1944, 7);
  const sep1943NoPact = sceneOf(warWith('US'), 1943, 9);
  check('月次会議歴史考証: 条約・同盟・仏印・日中交戦が前提の1941-4は成立時のみ節目になる',
    apr1941Full.sceneId === 'm1941_4'
    && apr1941Full.title === '1941年4月 大本営政府連絡懇談会'
    && apr1941SovietWar.sceneId !== 'm1941_4'
    && !apr1941SovietWar.lines.join('').includes('日ソ中立条約が結ばれ')
    && apr1941NoTreaty.sceneId === 'china'
    && !apr1941NoTreaty.lines.join('').includes('三国同盟'),
    JSON.stringify({ apr1941Full, apr1941SovietWar, apr1941NoTreaty }));
  check('月次会議歴史考証: 大陸戦線前提の節目は日中非交戦で汎用へ落ちる',
    jul1940NoChina.sceneId === 'peace' && jul1940China.sceneId === 'm1940_7'
    && jul1940China.lines[0].includes('時局処理要綱を定めた')
    && sep1941NoChina.sceneId === 'peace',
    JSON.stringify({ jul1940NoChina, jul1940China, sep1941NoChina }));
  check('月次会議歴史考証: 1938-4は連絡会議休止期のため閣議',
    apr1938.sceneId === 'm1938_4' && apr1938.title === '1938年4月 閣議',
    JSON.stringify(apr1938));
  check('月次会議歴史考証: ガダルカナル・サイパン保持時は失陥・上陸を断定しない',
    aug1942Held.sceneId === 'pacific'
    && !aug1942Held.lines.join('').includes('米軍が上陸した')
    && jul1944Held.sceneId === 'pacific'
    && !jul1944Held.lines.join('').includes('サイパンを失い')
    && jul1944Lost.sceneId === 'm1944_7'
    && jul1944Lost.lines[0].includes('サイパンを失い、本土への空襲も始まった')
    && sep1943NoPact.sceneId === 'pacific'
    && !sep1943NoPact.lines.join('').includes('同盟国'),
    JSON.stringify({ aug1942Held, jul1944Held, jul1944Lost, sep1943NoPact }));
  // 月次会議の実測調整: 旧仕様の進行中目標は新水準へ移行し、
  // 完了済み記録は当時のボーナス量を保持する
  {
    const st = mk();
    st.eraYear = 1935; st.eraMonth = 4;
    st.playerSide = 'JP';
    st.historyEvents = { council: { goals: [
      { month: '1935-2', key: 'economy', kind: 'stock_growth', deadlineMonth: '1935-2',
        baselineValue: 700000, target: 735000, bonusAmount: 60, side: 'JP', status: 'active' }
    ], goalHistory: [
      { month: '1935-3', key: 'armament', kind: 'ship_keel', deadlineMonth: '1935-3',
        target: 1, bonusAmount: 90, side: 'JP', status: 'achieved' }
    ] } };
    const council = hev.ensureHistoryEvents(st).council;
    check('月次会議: 旧仕様の進行中目標は新水準へ移行し完了済み記録は当時の量を保持',
      council.goals[0]?.target === 714000 && council.goals[0]?.bonusAmount === 200
      && council.goalHistory[0]?.bonusAmount === 90);
  }
  // 汎用場面の年代・状態跨ぎと参謀総長の一言（閣議系では出さない）
  const genericChina1935 = sceneOf(warWith('CN'), 1935, 5);
  const genericSouth1935 = sceneOf(warWith('UK'), 1935, 5);
  const genericPeace = sceneOf(() => {}, 1935, 5);
  const genericNorth = sceneOf(warWith('SU'), 1935, 5);
  const cabinetStaff = sceneOf((st) => {
    warWith('CN')(st);
    st.bases.filter((b) => b.owner !== 'JP').slice(0, 60)
      .forEach((b) => { b.owner = 'JP'; });
  }, 1938, 4);
  check('月次会議歴史考証: 汎用場面は年代・所有を跨ぐ断定を避け閣議に参謀総長は出ない',
    !genericChina1935.lines.join('').includes('援蒋ルート')
    && !genericChina1935.lines.join('').includes('物資動員')
    && genericChina1935.choices.every((c) => !c.label.includes('援蒋ルート'))
    && !genericSouth1935.lines.join('').includes('同盟国')
    && !genericPeace.lines.join('').includes('大陸の防衛')
    && !genericNorth.lines.join('').includes('満洲')
    && cabinetStaff.title === '1938年4月 閣議'
    && !cabinetStaff.lines.some((l) => l.startsWith('参謀')),
    JSON.stringify({ genericChina1935, genericSouth1935, cabinetStaff }));
  // 会議モーダルに議事録でない旨の注記がある
  const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  check('月次会議歴史考証: モーダルに実在の議事録ではない旨の注記がある',
    modalSrc.includes('発言は当時の情勢を凝縮した抽象で、実在の議事録ではありません'));


  // 仕上げ2027-01-02: 他国側分岐・1942年以降節目・担当国基準の提示
  const actorCounts = {};
  hev.EVENTS.forEach((e) => { actorCounts[hev.actorOf(e)] = (actorCounts[hev.actorOf(e)] || 0) + 1; });
  const stUsEvent = mk('US');
  const logsUsEvent = [];
  hev.processHistoryEvents(stUsEvent, { year: 1939, month: 11 }, logsUsEvent);
  const usPending = hev.pendingEvents(stUsEvent).map((e) => e.id);
  const ukRelBefore = hist.pair(stUsEvent, 'US', 'UK').relation;
  const rUsEvent = hev.chooseEvent(stUsEvent, 'us_neutrality_1939', 'cash_carry', logsUsEvent);
  const stJpViewUs = mk('JP');
  const logsJpViewUs = [];
  hev.processHistoryEvents(stJpViewUs, { year: 1939, month: 11 }, logsJpViewUs);
  const usRecordForJp = hev.historyRecord(stJpViewUs).find((r) => r.title === '米国の武器輸出方針');
  const stTamperPending = mk('JP');
  stTamperPending.historyEvents = { migrated: true, pending: ['us_neutrality_1939'] };
  const tamperPending = hev.pendingEvents(stTamperPending);
  const rTamperChoose = hev.chooseEvent(stTamperPending, 'us_neutrality_1939', 'cash_carry', []);
  check('歴史イベント仕上げ: 他国側分岐は担当国だけ選択でき他国へは概況のみ',
    actorCounts.JP === 10 && actorCounts.US === 3 && actorCounts.UK === 3
    && actorCounts.CN === 3 && actorCounts.SU === 3
    && usPending.includes('us_neutrality_1939') && rUsEvent.ok
    && hist.pair(stUsEvent, 'US', 'UK').relation > ukRelBefore
    && Boolean(stJpViewUs.historyEvents.done.us_neutrality_1939)
    && !hev.pendingEvents(stJpViewUs).some((e) => e.id === 'us_neutrality_1939')
    && usRecordForJp?.text.includes('概況のみ')
    && !usRecordForJp?.text.includes('現金払い')
    && !logsJpViewUs.some((l) => l.includes('現金払い'))
    && tamperPending.length === 0 && !rTamperChoose.ok,
    JSON.stringify({ actorCounts, usPending, usRecordForJp, logsJpViewUs }));
  const st1945 = mk();
  hist.setPair(st1945, 'JP', 'US', { alignment: 'hostile', war: true });
  st1945.historical.flags.tripartite = true;
  const saipan1945 = st1945.bases.find((b) => b.id === 'saipan');
  if (saipan1945) saipan1945.owner = 'US';
  hev.processHistoryEvents(st1945, { year: 1945, month: 1 }, []);
  const jan1945 = hev.councilStatus(st1945).choices;
  const st1945Jun = mk();
  hist.setPair(st1945Jun, 'JP', 'US', { alignment: 'hostile', war: true });
  st1945Jun.historical.flags.tripartite = true;
  const saipanJun = st1945Jun.bases.find((b) => b.id === 'saipan');
  if (saipanJun) saipanJun.owner = 'US';
  hev.processHistoryEvents(st1945Jun, { year: 1945, month: 6 }, []);
  const jun1945 = hev.councilStatus(st1945Jun).choices;
  check('月次会議仕上げ: 1945年1月・6月の節目文章が出る',
    jan1945.title === '1945年1月 最高戦争指導会議' && jan1945.sceneId === 'm1945_1'
    && jun1945.title === '1945年6月 御前会議' && jun1945.sceneId === 'm1945_6'
    && jan1945.choices.every((c) => c.goalText.includes('目標:') && c.bonusText.includes('達成ボーナス:')),
    JSON.stringify({ jan1945, jun1945 }));
  const aiDist = {};
  ['china_war_scope_1937', 'us_strategy_1942', 'uk_war_cabinet_1940',
    'cn_protracted_1938', 'su_far_east_1945'].forEach((id) => {
    const def = hev.EVENT_BY_ID[id];
    const st = mk('JP');
    st.eraYear = def.year; st.eraMonth = def.month;
    const counts = {};
    for (let i = 0; i < 600; i++) {
      const c = hev.aiChoose(st, def);
      counts[c.stance] = (counts[c.stance] || 0) + 1;
    }
    aiDist[id] = counts;
  });
  check('歴史イベント仕上げ: AI選択は全姿勢に分散し極端に偏らない',
    Object.values(aiDist).every((counts) => ['aggressive', 'balanced', 'cautious']
      .every((stance) => (counts[stance] || 0) >= 30 && (counts[stance] || 0) <= 420)),
    JSON.stringify(aiDist));

  // 仕上げ監査（2027-01-02）: 会議名・条件・断定回避の回帰
  const stJunNoTri = mk();
  hist.setPair(stJunNoTri, 'JP', 'US', { alignment: 'hostile', war: true });
  const saipanNoTri = stJunNoTri.bases.find((b) => b.id === 'saipan');
  if (saipanNoTri) saipanNoTri.owner = 'US';
  hev.processHistoryEvents(stJunNoTri, { year: 1945, month: 6 }, []);
  const junNoTri = hev.councilStatus(stJunNoTri).choices;
  const stGuadNeutral = mk();
  hist.setPair(stGuadNeutral, 'JP', 'US', { alignment: 'hostile', war: true });
  hist.setPair(stGuadNeutral, 'JP', 'CN', { alignment: 'hostile', war: true });
  stGuadNeutral.historical.flags.tripartite = true;
  const guad = stGuadNeutral.bases.find((b) => b.id === 'guadalcanal');
  if (guad) guad.owner = 'NEUTRAL';
  hev.processHistoryEvents(stGuadNeutral, { year: 1942, month: 8 }, []);
  const aug1942Neutral = hev.councilStatus(stGuadNeutral).choices;
  check('仕上げ監査: 1945年6月は三国同盟なしでも御前会議、ガダルカナル中立では1942年8月節目を出さない',
    junNoTri.sceneId === 'm1945_6'
    && junNoTri.lines.some((l) => l.includes('ドイツ降伏後'))
    && aug1942Neutral.sceneId !== 'm1942_8'
    && hev.EVENT_BY_ID.us_strategy_1942.condition.length >= 0
    && !hev.EVENT_BY_ID.su_far_east_1945.choices.some((c) => c.label === '中立の維持を優先する'),
    JSON.stringify({ junNoTri, aug1942Neutral }));

  // 仕上げ監査（2027-01-02）: 基準改竄・同月複数目標・未来pending
  const mkGoal = (key, kind, extra) => ({
    id: `1935-3:${key}`, month: '1935-3', key, kind, side: 'JP',
    deadlineMonth: '1935-3', target: 1, progress: 0, baselineValue: 0,
    baselineLevels: {}, baselineRelations: {}, baselineJobIds: [],
    countedIds: [], countedJobIds: [], excludedIds: [], bonusAmount: 600,
    status: 'active', ...extra
  });
  const stTamperGoals = mk();
  stTamperGoals.eraYear = 1935; stTamperGoals.eraMonth = 3;
  stTamperGoals.historyEvents = { migrated: true, council: { goals: [
    mkGoal('economy', 'stock_growth', { baselineValue: 1, target: 1.02, bonusAmount: 200 }),
    mkGoal('diplomacy', 'relation_gain', { target: 2, bonusAmount: 40, baselineRelations: { US: -100 } }),
    mkGoal('armament', 'ship_keel', {}),
    mkGoal('operations', 'intel_any', {})
  ], goalHistory: [], history: [] } };
  const tamperGoalsAudit = hev.ensureHistoryEvents(stTamperGoals).council.goals;
  const stFuturePending = mk();
  stFuturePending.eraYear = 1935; stFuturePending.eraMonth = 2;
  stFuturePending.historyEvents = { migrated: true, pending: ['homeland_defense_1945'] };
  check('仕上げ監査: 基準改竄目標と同月複数目標・未来pendingを落とす',
    tamperGoalsAudit.length <= 1
    && tamperGoalsAudit.every((g) => g.progress < g.target)
    && hev.pendingEvents(stFuturePending).length === 0
    && !hev.chooseEvent(stFuturePending, 'homeland_defense_1945', 'concentrate', []).ok,
    JSON.stringify({ tamperGoalsAudit, future: hev.pendingEvents(stFuturePending) }));

  // 原爆・敏感な史実へ触れない（文面の固定）
  const hevSrc = fs.readFileSync(path.join(root, 'game/historical-events.js'), 'utf8');
  check('歴史イベント: 原爆の生産・配備・使用や敏感な史実の効果化がない',
    !/atomic|nuclear|原爆を|南京事件|バターン死/.test(hevSrc));
} catch (e) { check('歴史イベント体系回帰', false, e.stack); }

};
