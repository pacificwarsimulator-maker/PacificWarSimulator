'use strict';
// スモークテスト分割: core セクション（tools/smoke-test.js が子プロセスで並行実行する）
module.exports = function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
console.log('[2] 初期状態と回帰確認');

// 海戦移行の回帰用: 通常ロング状態から日米交戦・マリアナ沖近接配置を直接構築する
// （旧「海戦テスト開始」シナリオは破棄済み。本機能の回帰はこの構築で維持する）
function makeNavalEncounterState() {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const extra = JSON.parse(JSON.stringify(st.fleets.find((f) => f.id === 'us_1935_pacific')));
  extra.id = 'us_encounter_battleships'; extra.name = '米戦艦部隊'; extra.short = '米戦艦部隊';
  st.fleets.push(extra);
  const deploy = (id, lat, lon, mission, stance) => {
    const f = st.fleets.find((x) => x.id === id);
    if (f) Object.assign(f, { lat, lon, dockedBaseId: null, waypoints: [], strategicZoneId: 'zone_marianas', radioSilence: false, mission, stance, ammoPct: 100, waterPct: 100, fuel: f.maxFuel });
  };
  deploy('jp_1935_1st_fleet', 16.5, 144.0, 'decisive', 'aggressive');
  deploy('jp_1935_2nd_fleet', 14.0, 144.2, 'decisive', 'aggressive');
  deploy('jp_1935_3rd_fleet', 15.2, 143.6, 'patrol', 'cautious');
  deploy('us_1935_pacific', 16.0, 147.5, 'patrol', 'cautious');
  deploy('us_encounter_battleships', 14.5, 147.8, 'decisive', 'aggressive');
  deploy('us_1935_asiatic', 15.0, 146.8, 'patrol', 'cautious');
  const saipan = st.bases.find((b) => b.id === 'saipan');
  if (saipan) {
    saipan.airbaseLv = Math.max(saipan.airbaseLv || 0, 3);
    saipan.airUnits = { a2n_90: 18, d1a1_94: 12, h4h_91: 4 };
    globalThis.SolomonAircraft?.initBaseAirUnits?.(saipan);
    saipan.airStandingOrder = { mission: 'recon', bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, maxLossPct: 30, stats: { sorties: 0, launched: 0, lost: 0 } };
    ['heavyOil', 'diesel', 'avgas', 'ammo', 'food', 'water'].forEach((k) => { if (typeof saipan[k] === 'number') saipan[k] = Math.max(saipan[k], 1500); });
  }
  globalThis.SolomonHistorical?.ensureHistoricalSystems?.(st);
  return st;
}
const state = world.createStrategicScenarioState('long_1935_01_01', 'JP');
check('初期ターン/拠点/艦隊', state.currentTurn === 1 && state.bases.length > 0 && state.fleets.length > 0,
  `turn=${state.currentTurn} bases=${state.bases.length} fleets=${state.fleets.length}`);
for (const id of ['rabaul', 'guadalcanal']) {
  const b = state.bases.find((x) => x.id === id);
  const air = Object.values(b?.airUnits || {}).reduce((a, c) => a + c, 0);
  check(`1935年 ${id} に時代錯誤の航空機がいない`, air === 0, `air=${air}`);
}
// 1935年歴史考証A段階（所有者・時代錯誤機・使えない艦）
{
  const ownerOf = (id) => state.bases.find((x) => x.id === id)?.owner;
  check('仏印はFR所有', ['hanoi','haiphong','saigon','cam_ranh'].every((id) => ownerOf(id) === 'FR'));
  check('関東州はJP所有', ownerOf('dalian') === 'JP');
  check('エスピリトゥサントは中立', ownerOf('espiritu_santo') === 'NEUTRAL');
  // 地図ラベル（short）は地名の後半だけにしない。集約拠点で位置側の地名を採る例外のみ許可する
  const shortExceptions = new Set(['jixi', 'roi_namur', 'darwin', 'port_moresby', 'san_diego']);
  const suffixOnly = state.bases.filter((b) => !shortExceptions.has(b.id) && !b.name.split('（')[0].startsWith(b.short));
  check('拠点ラベル: エスピリトゥサントと表示され後半だけの短縮がない',
    state.bases.find((x) => x.id === 'espiritu_santo')?.short === 'エスピリトゥサント' && suffixOnly.length === 0,
    suffixOnly.map((b) => `${b.id}:${b.short}`).join(','));
  // 地図ラベル（short）は正式な地名の前半だけに切り詰めない。
  // 「・」で結ぶ集約拠点の代表地名選択と、島・湾・飛行場等の種別接尾辞の省略は意図した表記として除く
  const labelSuffixes = ['海軍基地', '航空基地', '工業地帯', '飛行場', '環礁', '諸島', '軍港', '要港', '要塞', '泊地', '基地', '油田', '炭鉱', '炭田', '製鉄所', '精油所', '燃料廠', '造船所', '工廠', '島', '湾', '港'];
  const prefixTruncated = state.bases.filter((b) => {
    let core = b.name.split('（')[0];
    if (core.includes('・')) return false;
    let stripped = true;
    while (stripped) {
      stripped = false;
      for (const suf of labelSuffixes) {
        if (core.length > suf.length && core.endsWith(suf)) { core = core.slice(0, -suf.length); stripped = true; }
      }
    }
    return core !== b.short && core.startsWith(b.short);
  });
  check('拠点ラベル: プラチュアップキーリーカン・フィンシュハーフェンと表示され前半だけの切り詰めがない',
    state.bases.find((x) => x.id === 'prachuap')?.short === 'プラチュアップキーリーカン'
    && state.bases.find((x) => x.id === 'finschhafen')?.short === 'フィンシュハーフェン'
    && prefixTruncated.length === 0,
    prefixTruncated.map((b) => `${b.id}:${b.short}`).join(','));
  check('延安は1935年1月時点でCN', ownerOf('yanan') === 'CN');
  const allAir = state.bases.flatMap((b) => Object.keys(b.airUnits || {}));
  check('1935年に九五陸攻・ホークIII・PBY-5がいない',
    !allAir.includes('g2h_95') && !allAir.includes('hawk_3') && !allAir.includes('pby_5'), allAir.join(','));
  const shipNames = state.fleets.flatMap((f) => f.ships.map((sh) => sh.name));
  check('加賀・比叡・最上・三隈は初期艦隊にいない',
    !['加賀', '比叡', '最上', '三隈'].some((n) => shipNames.includes(n)), shipNames.join(','));
  check('大改装中の長門・陸奥・霧島・日向は初期艦隊にいず、扶桑・山城・伊勢・金剛・榛名がいる', !['長門','陸奥','霧島','日向'].some((n)=>shipNames.includes(n)) && ['扶桑','山城','伊勢','金剛','榛名'].every((n)=>shipNames.includes(n)));
  check('加賀・最上・三隈は建造キューにある',
    ['加賀', '最上', '三隈'].every((n) => (state.buildQueue || []).some((q) => q.shipName === n)));
  const freshA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sg = freshA.bases.find((x) => x.id === 'singapore');
  check('1935監査: シンガポール航路・工場が破損していない', sg.routes.some((r) => r.to === 'bangkok') && (sg.industry.militaryFactory || 0) === 1 && !(sg.industry.refinery > 0));
  check('1935監査: 加賀キューは1935年6月完成・平海はキュー・オーガスタ在籍',
    freshA.buildQueue.find((q) => q.shipName === '加賀')?.daysLeft === 175
    && freshA.buildQueue.some((q) => q.shipName === '平海')
    && freshA.fleets.flatMap((f) => f.ships.map((sh) => sh.name)).includes('オーガスタ')
    && !freshA.fleets.flatMap((f) => f.ships.map((sh) => sh.name)).includes('平海'));
  check('1935監査: 宋哲元第29軍は平津・張家口、山海関は保安隊＋支那駐屯軍分遣隊',
    freshA.bases.find((x) => x.id === 'beiping').groundUnits.some((u) => u.owner === 'CN' && u.name.includes('第29軍'))
    && freshA.bases.find((x) => x.id === 'tianjin').groundUnits.some((u) => u.owner === 'CN' && u.name.includes('第29軍'))
    && freshA.bases.find((x) => x.id === 'zhangjiakou').groundUnits.some((u) => u.name.includes('第29軍'))
    && freshA.bases.find((x) => x.id === 'shanhaiguan').groundUnits.every((u) => u.manpower <= 1000));
  check('1935監査: 錦承線は1936年開通、仏印縦貫は北半分既開通・南半分1936年全通',
    freshA.bases.find((x) => x.id === 'jinzhou').landRoutes.find((r) => r.to === 'chengde')?.openedYear === 1936
    && (freshA.bases.find((x) => x.id === 'hanoi').landRoutes.find((r) => r.to === 'da_nang')?.openedYear || 0) <= 1935
    && freshA.bases.find((x) => x.id === 'da_nang').landRoutes.find((r) => r.to === 'qui_nhon')?.openedYear === 1936
    && freshA.bases.find((x) => x.id === 'qui_nhon').landRoutes.find((r) => r.to === 'cam_ranh')?.openedYear === 1936
    && freshA.bases.find((x) => x.id === 'cam_ranh').landRoutes.find((r) => r.to === 'saigon')?.openedYear === 1913
    && freshA.bases.find((x) => x.id === 'sapporo').landRoutes.some((r) => r.to === 'muroran'));
  check('1935監査: 外交ペア関係値が初期値と同期し独伊中立',
    globalThis.SolomonHistorical.pair(freshA, 'JP', 'MAN').relation === 80
    && globalThis.SolomonHistorical.pair(freshA, 'JP', 'DE').relation === 0);
  const lanzhou = state.bases.find((x) => x.id === 'lanzhou');
  check('蘭州に玉門油田が稼働していない', !(lanzhou.industry?.oilField > 0));
}
// 1935年監査提案の段階実装（初期戦力・建造キュー・条約・改装・関東軍・カタログ共有）
{
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const names = st.fleets.flatMap((f) => f.ships.map((sh) => sh.name));
  check('提案1: 米戦艦・サラトガと英蘭豪仏タイ艦隊が在籍',
    ['ペンシルベニア', 'サラトガ', 'サフォーク', 'ジャワ', 'オーストラリア', 'プリモゲ', 'ラタナコーシン'].every((n) => names.includes(n)), names.join(','));
  check('提案2: 建造中艦キュー（蒼龍・利根・ヨークタウン・長門改装）',
    ['蒼龍', '利根', '千歳', '鈴谷', '熊野', '神州丸', 'ヨークタウン', 'エンタープライズ', '長門', '陸奥'].every((n) => st.buildQueue.some((q) => q.shipName === n)));
  const hist = globalThis.SolomonHistorical;
  const kure = st.bases.find((b) => b.id === 'kure');
  check('提案3: 条約下は戦艦・重巡を起工不可、蒼龍は例外1隻のみ',
    hist.canStartShipConstruction(st, kure, 'nagato_bb').ok === false
    && hist.canStartShipConstruction(st, kure, 'myoko_ca').ok === false
    && hist.canStartShipConstruction(st, kure, 'soryu_cv').ok === false);
  const st37 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st37.eraYear = 1937;
  check('提案3: 1937年は条約制限が解ける',
    hist.canStartShipConstruction(st37, st37.bases.find((b) => b.id === 'kure'), 'nagato_bb').ok === true);
  check('提案3: 建造工期が艦種別係数で史実寄り（戦艦700日超）',
    (world.SHIP_BUILD_CATALOG.find((c) => c.classKey === 'nagato_bb')?.buildDays || 0) > 700);
  const kwantung = st.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.name.startsWith('関東軍')).reduce((a, u) => a + u.manpower, 0);
  check('提案6: 関東軍総兵力が史実約40,000名規模', kwantung <= 41000 && kwantung >= 35000, `kwantung=${kwantung}`);
  check('提案7: 内地常備師団・朝鮮第19師団・台湾混成旅団が配備',
    ['home_1div', 'home_2div', 'home_4div', 'home_5div', 'home_12div', 'home_7div', 'korea_19div', 'taiwan_mixed_bde']
      .every((id) => st.bases.some((b) => (b.groundUnits || []).some((u) => u.id.startsWith(id)))));
  const ccpCatalog = world.getAvailableBuildCatalog(st, 'CCP');
  const manCatalog = world.getAvailableBuildCatalog(st, 'MAN');
  check('提案9: 同盟カタログ共有の逆転がなく、満州国軍の日本艦級共有は河川砲艦・特設砲艦・輸送船級のみ',
    ccpCatalog.every((c) => c.owner === 'CCP') && manCatalog.some((c) => c.owner === 'JP')
    && manCatalog.filter((c) => c.owner === 'JP').every((c) => world.manSharedShipClass(c)));
  // 満州国軍装備（2026-12-26）: 専用カタログ・初期編成・江防艦隊・奉天航空
  const manGroundCat = world.getAvailableGroundCatalog(st, 'MAN');
  const manAirCat1935 = world.getAvailableAircraftCatalog(st, 'MAN');
  const manUnits = st.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.owner === 'MAN');
  const manManpower = manUnits.reduce((a, u) => a + (u.manpower || 0), 0);
  const manEqKeys = new Set(manUnits.flatMap((u) => Object.keys(u.equipment || {})));
  check('満州国軍: 陸上生産カタログ12件・1935年航空カタログ0件',
    manGroundCat.length === 12 && manAirCat1935.length === 0,
    `ground=${manGroundCat.length} air=${manAirCat1935.length}`);
  check('満州国軍: 初期兵力7〜8万人規模で靖安軍・興安軍が精鋭として配備',
    manManpower >= 70000 && manManpower <= 85000
    && manUnits.some((u) => u.id.startsWith('man_jingan_army'))
    && manUnits.some((u) => u.id.startsWith('man_xingan_army')),
    `manpower=${manManpower}`);
  check('満州国軍: 初期装備は三年式・75mm級中心で九二式重機・九一式十糎を持たない',
    manEqKeys.has('man_type3_hmg') && manEqKeys.has('man_renault_ft')
    && !manEqKeys.has('type92_hmg') && !manEqKeys.has('type91_10cm'));
  check('満州国軍: 江防艦隊4隻が佳木斯に停泊し奉天に日本機が残らない',
    st.fleets.some((f) => f.owner === 'MAN' && f.dockedBaseId === 'jiamusi' && f.ships.length === 4)
    && !(st.bases.find((b) => b.id === 'mukden')?.airUnits?.type88_recon > 0));
  // 満州国軍監査修正（2026-12-26）: 供与到達・上限・台帳・イベント・移行・艦級共有
  {
    const ai = globalThis.SolomonStrategicAI;
    const stock = globalThis.SolomonStrategicStockpile;
    const prepMan = (y, m) => {
      const s = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      hist.ensureHistoricalSystems(s);
      globalThis.SolomonStrategicTrade.ensureTradePools(s);
      s.eraYear = y; s.eraMonth = m;
      s.bases.filter((b) => b.owner === 'MAN').forEach((b) => { b.iron = 2000; b.ammo = 2000; });
      s.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = 1000; });
      hist.setAllyAidCap(s, 'MAN', 300);
      return s;
    };
    const runManAid = (s) => {
      s.importReplenishment = { MAN: { credit: 1.5, totalAircraft: 0, totalEquipment: 0 } };
      return ai.runImportedReplenishment(s, 'MAN');
    };
    check('満州国軍監査: 九七式戦は1942年9月解禁・保有40、九二式重機は保有120',
      world.LIMITED_UNIT_CAPS.aircraft.man_ki27.total === 40
      && world.LIMITED_UNIT_CAPS.ground.man_type92_hmg.total === 120
      && JSON.stringify(globalThis.SolomonAircraft.AIRCRAFT_TYPES.man_ki27.procurement.from) === '[1942,9]');
    // 日本供与陸装備3件への到達（国内生産装備を供与名目で増やさない）
    const stAid = prepMan(1940, 6);
    const aidKeys = [];
    for (let i = 0; i < 8; i++) aidKeys.push(runManAid(stAid)?.groundKey);
    check('満州国軍監査: 自動供与で八九式重擲弾筒・九二式重機・九四式37mmが届く',
      ['man_type89_grenade_discharger', 'man_type92_hmg', 'man_type94_37mm_at'].every((k) => aidKeys.includes(k))
      && aidKeys.filter(Boolean).every((k) => globalThis.SolomonGround.GROUND_WEAPON_TYPES[k]?.procurement?.mode === 'aid'),
      aidKeys.join(','));
    // 1937年以前は陸装備のみ、航空満杯でも陸装備は止まらない
    const stPre = prepMan(1935, 1);
    const preRes = runManAid(stPre);
    const stFull = prepMan(1940, 6);
    stFull.bases.filter((b) => b.owner === 'MAN').forEach((b) => { b.airUnits = { man_type91_fighter: 999 }; });
    const fullRes = runManAid(stFull);
    check('満州国軍監査: 1937年以前は陸装備のみ届き、航空満杯でも陸装備が届く',
      preRes?.delivered === 0 && preRes?.groundDelivered > 0
      && fullRes?.delivered === 0 && fullRes?.groundDelivered > 0,
      JSON.stringify([preRes, fullRes]));
    // 上限超過防止: FT生涯12・タイのボフォース生涯1
    const stFt = prepMan(1940, 6);
    for (let i = 0; i < 6; i++) runManAid(stFt);
    const stThB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stThB);
    globalThis.SolomonStrategicTrade.ensureTradePools(stThB);
    let thBoforsPlaced = false;
    stThB.bases.filter((b) => b.owner === 'TH').forEach((b) => {
      b.airUnits = {}; b.iron = 2000; b.ammo = 2000;
      (b.groundUnits || []).forEach((u) => {
        u.manpower = 5000; u.marching = false;
        u.equipment = thBoforsPlaced ? {} : { th_bofors_40_aa: 1 };
        thBoforsPlaced = true;
      });
    });
    stThB.importReplenishment = { TH: { credit: 1.5, totalAircraft: 0, totalEquipment: 0 } };
    ai.runImportedReplenishment(stThB, 'TH');
    check('満州国軍監査: 自動供与はFT生涯12・ボフォース生涯1の上限を超えない',
      world.countLimitedHoldings(stFt, 'MAN', 'ground', 'man_renault_ft') === 12
      && world.countLimitedHoldings(stThB, null, 'ground', 'th_bofors_40_aa') <= 1,
      `ft=${world.countLimitedHoldings(stFt, 'MAN', 'ground', 'man_renault_ft')} bofors=${world.countLimitedHoldings(stThB, null, 'ground', 'th_bofors_40_aa')}`);
    // 台帳二重計上なし（自動供与の航空・輸送納入の陸装備）
    const stLed = prepMan(1937, 3);
    const ledRes = runManAid(stLed);
    const ledKey = ledRes?.airKey;
    const stTr = prepMan(1935, 1);
    const trDelivered = globalThis.SolomonStrategicTransport.deliverGroundEquipment(
      stTr, 'MAN', ['mukden'], 'man_type94_tankette', 3);
    check('満州国軍監査: 生涯上限台帳が納入分を二重計上しない',
      ledKey && stLed.limitedUnitLedger?.MAN?.[`aircraft:${ledKey}`]
        === world.countLimitedHoldings(stLed, 'MAN', 'aircraft', ledKey)
      && trDelivered === 3
      && stTr.limitedUnitLedger?.MAN?.['ground:man_type94_tankette']
        === world.countLimitedHoldings(stTr, 'MAN', 'ground', 'man_type94_tankette'),
      JSON.stringify({ ledKey, led: stLed.limitedUnitLedger?.MAN, tr: stTr.limitedUnitLedger?.MAN }));
    // イベント: 飛行隊は新京に数機、海威は営口の新規艦隊、九七式戦は1942年9月
    const stEv = prepMan(1937, 2);
    hist.processHistoricalSystems(stEv, { year: 1937, month: 2 }, []);
    const hsinkingAir = stEv.bases.find((b) => b.id === 'hsinking')?.airUnits || {};
    const stHai = prepMan(1937, 1);
    hist.processHistoricalSystems(stHai, { year: 1937, month: 1 }, []);
    const haiweiFleet = stHai.fleets.find((f) => (f.ships || []).some((sh) => sh.name === '海威'));
    const stKiAug = prepMan(1942, 8);
    hist.processHistoricalSystems(stKiAug, { year: 1942, month: 8 }, []);
    const stKiSep = prepMan(1942, 9);
    hist.processHistoricalSystems(stKiSep, { year: 1942, month: 9 }, []);
    check('満州国軍監査: 飛行隊は1937年2月に新京で数機、海威は営口、九七式戦は1942年9月',
      hsinkingAir.man_type91_fighter === 3 && hsinkingAir.man_type88_light_bomber === 3
      && haiweiFleet?.dockedBaseId === 'yingkou' && haiweiFleet?.id !== 'man_1935_jiangfang'
      && !(stKiAug.bases.find((b) => b.id === 'mukden')?.airUnits?.man_ki27 > 0)
      && stKiSep.bases.find((b) => b.id === 'mukden')?.airUnits?.man_ki27 === 24,
      JSON.stringify({ hsinkingAir, haiwei: haiweiFleet?.id }));
    // イベント上限: 高射砲保有176で頭打ち、TKは機甲以外へ直接配備しない
    const stAa = prepMan(1940, 4);
    stock.getFactionStockpile(stAa, 'MAN').weapons.man_type88_75mm_aa = 176;
    hist.processHistoricalSystems(stAa, { year: 1940, month: 4 }, []);
    const stTk = prepMan(1943, 1);
    hist.processHistoricalSystems(stTk, { year: 1943, month: 1 }, []);
    const tkUnits = stTk.bases.flatMap((b) => b.groundUnits || [])
      .filter((u) => (u.equipment?.man_type94_tankette || 0) > 0);
    check('満州国軍監査: イベント供与は上限で止まり、TKは機甲サブユニット以外へ入らない',
      world.countLimitedHoldings(stAa, null, 'ground', 'man_type88_75mm_aa') === 176
      && tkUnits.every((u) => u.category === 'armor')
      && world.countLimitedHoldings(stTk, 'MAN', 'ground', 'man_type94_tankette') <= 10,
      JSON.stringify(tkUnits.map((u) => [u.id, u.category])));
    // 艦級共有の起工拒否（表示・実行API一致）とTHホーク上限迂回防止
    const stShip = prepMan(1937, 1);
    const dalianMan = stShip.bases.find((b) => b.id === 'dalian');
    dalianMan.owner = 'MAN'; dalianMan.isDockyard = true; dalianMan.portLv = 5;
    const econ = globalThis.SolomonStrategicEconomy;
    const thBase = stShip.bases.find((b) => b.owner === 'TH');
    thBase.industry = { ...(thBase.industry || {}), militaryFactory: 2 };
    ['aluminum', 'iron', 'avgas', 'ammo', 'machineTools'].forEach((k) => { thBase[k] = 99999; });
    check('満州国軍監査: 水雷艇・掃海艇等の起工を拒否し、THホークII/IIIは工場生産できない',
      ['chidori_tb', 'type1_torpedo_boat', 'minesweeper_w19', 'subchaser_no13', 'pb_patrol', 'aux_subchaser']
        .every((k) => !world.manSharedShipClass(k)
          && !hist.canStartShipConstruction(stShip, dalianMan, k).ok
          && !econ.startShipConstruction(stShip, dalianMan, k, '試験', null).ok)
      && world.manSharedShipClass('aux_gunboat') && world.manSharedShipClass('seta_gunboat')
      && world.manSharedShipClass('tp_transport')
      && !world.getAvailableAircraftCatalog(stShip, 'TH').some((c) => ['hawk_2', 'hawk_3'].includes(c.airKey))
      && !stock.startFactoryProduction(stShip, thBase, 'aircraft', 'hawk_2', 'TH').ok
      && !stock.startFactoryProduction(stShip, thBase, 'aircraft', 'hawk_3', 'TH').ok);
    // 旧セーブ移行: 備蓄・乗船部隊・施設キュー・null要素・冪等・京城条件
    const saveApi = globalThis.SolomonStrategicSave;
    const mkOldSave = () => {
      const s = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      delete s.manArmyMigration20261226;
      const mukden = s.bases.find((b) => b.id === 'mukden');
      mukden.airUnits = { type88_recon: 9, ki3_93_light: 6 };
      s.stockpile = { aircraft: {}, weapons: { type92_hmg: 5 } };
      s.stockpileBySide = { MAN: { aircraft: {}, weapons: { type38_75mm: 7 } } };
      s.fleets.push({ id: 'test_troop', owner: 'MAN', ships: [],
        troopLoad: [{ id: 'u1', owner: 'MAN', equipment: { type91_10cm: 4 } }, null] });
      s.facilityQueue = [{ id: 'q1', kind: 'unitFormation', owner: 'MAN', equipment: { type92_hmg: 3 } }, null];
      s.bases.push(null);
      return s;
    };
    const migrated = saveApi.importStrategicSaveData(JSON.stringify(mkOldSave()));
    const migPool = migrated.stockpileBySide?.MAN?.weapons || {};
    const migTroop = migrated.fleets.find((f) => f.id === 'test_troop')?.troopLoad?.[0]?.equipment || {};
    const migQueue = (migrated.facilityQueue || []).find((q) => q?.id === 'q1')?.equipment || {};
    // 移行後に正規取得した日本装備は再読込で変換しない（マーカー）
    migrated.stockpileBySide.MAN.weapons.type92_hmg = 2;
    const remigrated = saveApi.importStrategicSaveData(saveApi.exportStrategicSaveData(migrated));
    const manPlayerSave = mkOldSave();
    manPlayerSave.playerSide = 'MAN';
    delete manPlayerSave.stockpileBySide;
    const manPlayerMigrated = saveApi.importStrategicSaveData(JSON.stringify(manPlayerSave));
    check('満州国軍監査: 旧セーブ移行が備蓄・乗船・キューへ届き冪等で形式v3不変',
      migPool.man_type38_75mm_field === 7 && !migPool.type38_75mm
      && migTroop.man_type38_75mm_field === 4 && migQueue.man_type3_hmg === 3
      && (manPlayerMigrated.stockpile?.weapons?.man_type3_hmg || 0) === 5
      && remigrated.stockpileBySide.MAN.weapons.type92_hmg === 2
      && remigrated.manArmyMigration20261226 === true
      && JSON.parse(saveApi.exportStrategicSaveData(migrated)).saveFormatVersion === 3,
      JSON.stringify({ migPool, migTroop, migQueue }));
  }
  const rangoon = st.bases.find((b) => b.id === 'rangoon');
  const yenang = st.bases.find((b) => b.id === 'yenangyaung');
  check('提案12: ビルマ原油（イェナンジャウン油田→シリアム精油所）が稼働', (yenang.industry?.oilField || 0) >= 1 && (rangoon.industry?.oilField || 0) === 0 && (rangoon.industry?.refinery || 0) >= 1);
  const jpCrude = st.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.crudeOil || 0), 0);
  const homeCrude = st.bases.filter((b) => b.owner === 'JP' && b.zoneId === 'zone_home_islands').reduce((a, b) => a + (b.crudeOil || 0), 0);
  check('提案11: 初期原油備蓄が本土へ集積し総量維持', jpCrude >= 40000 && homeCrude / Math.max(1, jpCrude) > 0.6, `jp=${jpCrude} home=${homeCrude}`);
  const fuso = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '扶桑');
  const akagi = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '赤城');
  check('提案13: 年代別艦級（扶桑改装前・榛名は改装後）',
    fuso?.classKey === 'fuso_1935_bb' && st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '榛名')?.classKey === 'kongo_bb');
  st.eraYear = 1935; st.eraMonth = 11; const refitLogs = [];
  const r1 = hist.applyDecision(st, 'refit_akagi_1935', false, refitLogs);
  check('提案5: 改装見送りは約1年後に再提示', r1.ok && (st.historical.decisionRetryAfter?.refit_akagi_1935 || 0) > (st.currentTurn || 1) + 100);
  st.historical.decisionRetryAfter.refit_akagi_1935 = 0;
  const r2 = hist.applyDecision(st, 'refit_akagi_1935', true, refitLogs);
  check('提案5: 改装受諾で着工（停泊中・540日）', r2.ok && akagi.refitJob?.daysLeft === 540, JSON.stringify(akagi.refitJob));
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  check('提案14: 解禁年前倒し是正（F2A-3は1941年・二式水戦は1942年）',
    airTypes.f2a_buffalo.build.minYear === 1941 && airTypes.rufe_2.build.minYear === 1942);
  check('提案14: 米駆逐艦1936〜38年の空白が埋まる',
    ['porter_dd', 'gridley_dd', 'bagley_dd', 'benham_dd'].every((k) => world.SHIP_BUILD_CATALOG.some((c) => c.classKey === k)));
  check('提案10: 石炭貿易枠と品目別禁輸フラグ',
    (world.TRADE_EXPORT_CAPACITY.MAN.coal || 0) > 0 && world.TRADE_PRICES.coal > 0);
}
// 消費システムと初期備蓄（原料は数ヶ月分、維持消費が収支に含まれる）
{
  const jpBases = state.bases.filter((b) => b.owner === 'JP');
  const crude = jpBases.reduce((a, b) => a + (b.crudeOil || 0), 0);
  check('日本の初期原油備蓄が数ヶ月分ある', crude >= 40000, `crude=${crude}`);
  const yokosuka2 = state.bases.find((b) => b.id === 'yokosuka');
  const upkeep = api.getBaseUpkeepConsumption(yokosuka2);
  check('横須賀の維持消費が正の値', upkeep.food > 0 && upkeep.avgas > 0, JSON.stringify(upkeep));
  const bd2 = api.getBaseResourceBreakdown(yokosuka2, state.factions);
  check('収支に維持消費が含まれる', bd2.food.consumed >= upkeep.food && bd2.avgas.consumed >= upkeep.avgas);
}
// 貿易契約（初期契約・交渉上限・輸出余力・毎ターン到着）
{
  check('初期貿易契約がある', (state.tradeContracts || []).length >= 5);
  const capUS = api.getTradeCap(state, 'US', 'crudeOil');
  check('米国原油の輸入上限が正の値', capUS >= 600, `cap=${capUS}`);
  const r1 = api.setTradeContract(state, 'US', 'crudeOil', 100000);
  check('上限を超える交渉は上限で頭打ち', r1.ok && r1.amount === capUS, JSON.stringify(r1));
  api.setTradeContract(state, 'US', 'crudeOil', 600);
  const tokyo = state.bases.find((b) => b.id === 'tokyo');
  const before = tokyo.crudeOil;
  api.processTradeContracts(state, []);
  check('輸入原油が主要港へ到着する', tokyo.crudeOil > before, `before=${before} after=${tokyo.crudeOil}`);
  check('輸出余力の範囲内に収まっている', api.getTradeContractCost(state, 'JP') <= api.getExportCapacity(state, 'JP'),
    `cost=${api.getTradeContractCost(state, 'JP')} cap=${api.getExportCapacity(state, 'JP')}`);
}
// ステップ2第1段階: 輸出プール・屑鉄/工作機械15物資・石炭貿易本格化
{
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('15物資化（屑鉄・工作機械を含む）',
    world.RESOURCE_TYPES.length === 15
    && world.RESOURCE_CATEGORIES.flatMap((c) => c.keys).includes('scrapIron')
    && world.RESOURCE_CATEGORIES.flatMap((c) => c.keys).includes('machineTools')
    && st.bases.every((b) => Number.isFinite(b.scrapIron) && Number.isFinite(b.machineTools)
      && Number.isFinite(b.maxStock?.scrapIron) && Number.isFinite(b.maxStock?.machineTools)
      && Number.isFinite(b.prodPerTurn?.scrapIron) && Number.isFinite(b.prodPerTurn?.machineTools)));
  check('初期契約に屑鉄・工作機械・石炭があり輸出枠内',
    ['scrapIron', 'machineTools', 'coal'].every((k) => st.tradeContracts.some((c) => c.resourceKey === k && c.amountPerTurn > 0))
    && api.getTradeContractCost(st, 'JP') <= api.getExportCapacity(st, 'JP'),
    `cost=${api.getTradeContractCost(st, 'JP')} cap=${api.getExportCapacity(st, 'JP')}`);
  const poolUS = api.getTradePoolInfo(st, 'US', 'scrapIron');
  check('輸出プール残量・供給率・価格が取得できる',
    poolUS && poolUS.stock > 0 && poolUS.supplyPerTurn > 0 && poolUS.supplyRate > 0.5 && poolUS.price > 0,
    JSON.stringify(poolUS));
  // プール枯渇で配送が制限され、相手国在庫も消費される
  const stPool = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.ensureTradePools(stPool);
  stPool.tradePools.US.scrapIron.stock = 0;
  const usScrapContract = stPool.tradeContracts.find((c) => c.partner === 'US' && c.resourceKey === 'scrapIron');
  usScrapContract.amountPerTurn = 550;
  stPool.tradeContracts = [usScrapContract]; // プール制限だけを分離して見る（輸出枠制限は別回帰）
  const jpScrapBefore = stPool.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.scrapIron || 0), 0);
  const usScrapBefore = stPool.bases.filter((b) => b.owner === 'US').reduce((a, b) => a + (b.scrapIron || 0), 0);
  api.processTradeContracts(stPool, []);
  const jpScrapAfter = stPool.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.scrapIron || 0), 0);
  const usScrapAfter = stPool.bases.filter((b) => b.owner === 'US').reduce((a, b) => a + (b.scrapIron || 0), 0);
  check('輸出プール残量で配送が制限される（無限に買えない）',
    stPool.tradePools.US.scrapIron.lastDelivered < 550 && stPool.tradePools.US.scrapIron.lastDelivered <= api.getTradeSupplyPerTurn(stPool, 'US', 'scrapIron')
    && jpScrapAfter - jpScrapBefore <= stPool.tradePools.US.scrapIron.lastDelivered + 1,
    `delivered=${stPool.tradePools.US.scrapIron.lastDelivered} jpDelta=${jpScrapAfter - jpScrapBefore}`);
  check('配送分が相手国在庫からも消費される', usScrapAfter < usScrapBefore,
    `before=${usScrapBefore} after=${usScrapAfter}`);
  // 相手国拠点の占領で供給が細る
  const supplyBefore = api.getTradeSupplyPerTurn(st, 'NL', 'crudeOil');
  const stOcc = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOcc.bases.filter((b) => b.owner === 'NL').forEach((b) => { b.owner = 'JP'; });
  check('相手国拠点の占領で輸出供給が細る',
    api.getTradeSupplyPerTurn(stOcc, 'NL', 'crudeOil') < supplyBefore,
    `before=${supplyBefore} after=${api.getTradeSupplyPerTurn(stOcc, 'NL', 'crudeOil')}`);
  // 屑鉄は製鉄原料（不足で効率低下）
  const kita = st.bases.find((b) => b.id === 'kitakyushu');
  const bdFull = api.getBaseResourceBreakdown(kita, st.factions);
  const scrapSaved = kita.scrapIron; kita.scrapIron = 0;
  const bdNone = api.getBaseResourceBreakdown(kita, st.factions);
  kita.scrapIron = scrapSaved;
  check('屑鉄が製鉄で消費され、不足で鉄鋼生産が低下する',
    bdFull.scrapIron.consumed > 0 && bdNone.iron.produced < bdFull.iron.produced,
    `full=${JSON.stringify(bdFull.iron)} none=${JSON.stringify(bdNone.iron)}`);
  // 工作機械は工場効率・輸出余力に効く
  const machSaved = kita.machineTools;
  kita.machineTools = 100000;
  const factorFull = api.getMachineToolFactor(kita);
  kita.machineTools = 0;
  const factorNone = api.getMachineToolFactor(kita);
  kita.machineTools = machSaved;
  const exportBefore = api.getExportCapacity(st, 'JP');
  st.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = 0; });
  check('工作機械不足で工場効率と輸出余力が低下する',
    factorFull === 1 && factorNone < 0.7 && api.getExportCapacity(st, 'JP') < exportBefore,
    `full=${factorFull} none=${factorNone} export=${exportBefore}->${api.getExportCapacity(st, 'JP')}`);
  // 禁輸フラグの新品目接続
  const stEmb = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  hist.ensureHistoricalSystems(stEmb);
  stEmb.historical.flags.usMoralEmbargo1938 = true;
  const moralMachine = hist.embargoMultiplier(stEmb, 'US', 'machineTools');
  stEmb.historical.flags.usScrapEmbargo1940 = true;
  check('1938道徳禁輸・1940屑鉄禁輸が新品目へ接続',
    moralMachine < 1 && moralMachine > 0.35
    && hist.embargoMultiplier(stEmb, 'US', 'scrapIron') <= 0.02
    && hist.embargoMultiplier(stEmb, 'US', 'machineTools') <= 0.35
    && api.getTradeCap(stEmb, 'US', 'scrapIron') <= 11,
    `moral=${moralMachine} scrapCap=${api.getTradeCap(stEmb, 'US', 'scrapIron')}`);
  // 石炭貿易の実到着（プール消費・鉄道備蓄・商船燃料）
  const stCoal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.ensureTradePools(stCoal);
  const manPoolBefore = stCoal.tradePools.MAN.coal.stock;
  const railBefore = stCoal.historical.railStock.JP.coal;
  api.processTradeContracts(stCoal, []);
  check('石炭輸入が到着しプール・鉄道備蓄・商船へ接続',
    stCoal.tradePools.MAN.coal.stock < manPoolBefore + api.getTradeSupplyPerTurn(stCoal, 'MAN', 'coal')
    && (stCoal.historical.shipping.JP.lastCoalImport || 0) > 0
    && stCoal.historical.railStock.JP.coal > railBefore,
    `import=${stCoal.historical.shipping.JP.lastCoalImport} rail=${railBefore}->${stCoal.historical.railStock.JP.coal}`);
  // 鉄道自動配分が屑鉄を製鉄拠点へ運ぶ
  const stRail = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyoR = stRail.bases.find((b) => b.id === 'tokyo');
  const sendaiR = stRail.bases.find((b) => b.id === 'sendai');
  tokyoR.scrapIron = 0; sendaiR.scrapIron = 2000;
  globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stRail);
  check('鉄道自動配分で屑鉄が製鉄拠点へ流れる', (tokyoR.scrapIron || 0) > 0,
    `tokyo=${tokyoR.scrapIron} sendai=${sendaiR.scrapIron}`);
  // 旧セーブ補完（新品目・プール欠落、現行 saveFormatVersion=3）
  const legacy = JSON.parse(api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  delete legacy.baseDefaultsOmitted; // 既定値省略マーカーの無い旧形式として欠落を再現する（2027-01-01）
  legacy.bases.forEach((b) => { delete b.scrapIron; delete b.machineTools; });
  delete legacy.tradePools;
  const restoredLegacy2 = api.importStrategicSaveData(JSON.stringify(legacy));
  check('旧セーブへ屑鉄・工作機械・輸出プールが補完される',
    restoredLegacy2.saveFormatVersion === 3
    && restoredLegacy2.bases.every((b) => Number.isFinite(b.scrapIron) && Number.isFinite(b.machineTools))
    && api.getTradePoolInfo(restoredLegacy2, 'US', 'scrapIron')?.stock > 0);
}
// 占領ループ（宣戦布告・強襲上陸・地上戦解決）
{
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const palau = st2.bases.find((b) => b.id === 'palau');
  const fleet = st2.fleets.find((f) => f.owner === 'JP');
  fleet.troopLoad = [{ id: 'test_unit', name: 'テスト上陸隊', owner: 'JP', category: 'infantry', manpower: 3000, orgPct: 100, equipment: {} }];
  fleet.dockedBaseId = null; fleet.lat = palau.lat; fleet.lon = palau.lon;
  const warLogs = [];
  const wr = api.declareWar(st2, 'JP', 'NL', warLogs);
  check('宣戦布告できる', wr.ok && api.isAtWar(st2, 'JP', 'NL'));
  check('宣戦で貿易契約が停止する', st2.tradeContracts.filter((c) => c.partner === 'NL').length > 0 && st2.tradeContracts.filter((c) => c.partner === 'NL').every((c) => c.status === 'suspended'));
  const neutral = st2.bases.find((b) => b.owner === 'NEUTRAL' && b.canLand !== false);
  fleet.lat = neutral.lat; fleet.lon = neutral.lon;
  const lr = globalThis.SolomonShips.executeAmphibiousLanding(fleet, neutral, 'day', 1, st2.factions, null, st2);
  check('中立拠点を上陸占領できる', lr.ok && neutral.owner === 'JP', JSON.stringify(lr.reason || neutral.owner));
  // 地上戦: 優勢な攻撃側が数ターンで占領する（占領は交戦中のみのため宣戦しておく）
  api.declareWar(st2, 'JP', 'CN', []);
  const target = st2.bases.find((b) => b.owner === 'CN');
  target.groundUnits = [
    { id: 'def1', name: '守備隊', owner: 'CN', category: 'infantry', manpower: 800, orgPct: 90, equipment: {} },
    { id: 'att1', name: '攻撃隊', owner: 'JP', category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }
  ];
  let captured = false;
  for (let i = 0; i < 12 && !captured; i++) {
    api.processStrategicTurn(st2);
    captured = target.owner === 'JP';
  }
  check('地上戦で優勢側が占領する', captured, `owner=${target.owner}`);
}

// 作戦命令型陸戦（砲撃・対抗射撃・逆襲・掩護・占領条件）
{
  const ground = globalThis.SolomonGround;
  const mkBombardState = (withScreen) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 987654321;
    globalThis.SolomonRng.setSeed(st.rngSeed);
    const target = st.bases.find((b) => b.id === 'beiping');
    target.fortLevel = 3; target.fortIntegrity = 100; target.minefields = 3;
    target.ammo = 800; target.food = 800; target.cement = 800; target.iron = 800;
    const supply = st.bases.find((b) => b.id === 'chengde');
    supply.owner = 'JP'; supply.ammo = 1000;
    const jpArty = { id: 'jp_arty', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
    ground.setOperationOrder(jpArty, 'bombard');
    target.groundUnits = [
      { id: 'cn_inf', name: '中国歩兵隊', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 95, equipment: { type92_hmg: 12 } },
      { id: 'cn_arty', name: '中国砲兵隊', owner: 'CN', category: 'artillery', manpower: 1000, orgPct: 95, equipment: { cn_75mm_field: 24, cn_82mm_mortar: 24 } },
      jpArty
    ];
    if (withScreen) {
      const screen = { id: 'jp_inf', name: '日本歩兵隊', owner: 'JP', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { type92_hmg: 18 } };
      ground.setOperationOrder(screen, 'defense');
      target.groundUnits.push(screen);
    }
    return { st, target, jpArty, supply };
  };

  const unscreened = mkBombardState(false);
  const before = {
    cnMen: unscreened.target.groundUnits.filter((u) => u.owner === 'CN').reduce((a, u) => a + u.manpower, 0),
    jpMen: unscreened.jpArty.manpower,
    resources: unscreened.target.ammo + unscreened.target.food + unscreened.target.cement + unscreened.target.iron,
    fort: unscreened.target.fortLevel * 100 + unscreened.target.fortIntegrity,
    supplyAmmo: unscreened.supply.ammo
  };
  const res = ground.resolveBaseGroundBattle(unscreened.target, unscreened.st, 'JP', 72);
  const afterCnMen = unscreened.target.groundUnits.filter((u) => u.owner === 'CN').reduce((a, u) => a + u.manpower, 0);
  const afterResources = unscreened.target.ammo + unscreened.target.food + unscreened.target.cement + unscreened.target.iron;
  const afterFort = unscreened.target.fortLevel * 100 + unscreened.target.fortIntegrity;
  check('砲撃で敵兵力・要塞・資源を破壊する', afterCnMen < before.cnMen && afterFort < before.fort && afterResources < before.resources,
    `cn ${before.cnMen}->${afterCnMen}, fort ${before.fort}->${afterFort}, res ${before.resources}->${afterResources}`);
  check('砲撃は隣接同盟拠点の弾薬を消費する', unscreened.supply.ammo < before.supplyAmmo);
  check('敵砲兵が対抗射撃する', res.logs.some((l) => l.includes('対抗射撃')) && unscreened.jpArty.manpower < before.jpMen);
  check('掩護不足の砲兵へ敵歩兵が逆襲する', res.logs.some((l) => l.includes('逆襲')));
  check('砲撃だけでは直接戦闘にならず占領もできない', res.logs.some((l) => l.includes('直接戦闘回避')) && unscreened.target.owner === 'CN');

  const screened = mkBombardState(true);
  const screenedRes = ground.resolveBaseGroundBattle(screened.target, screened.st, 'JP', 72);
  check('掩護歩兵がいれば逆襲されない', !screenedRes.logs.some((l) => l.includes('【逆襲】')));
  check('掩護歩兵がいても敵砲兵の対抗射撃はある', screenedRes.logs.some((l) => l.includes('対抗射撃')));

  const empty = mkBombardState(false);
  empty.target.groundUnits = [empty.jpArty];
  ground.resolveBaseGroundBattle(empty.target, empty.st, 'JP', 72);
  check('守備隊不在でも砲兵だけでは占領できない', empty.target.owner === 'CN' && empty.target.groundBattle?.awaitingOccupation === true);
}


// 地形・突破口・予備隊
{
  const ground = globalThis.SolomonGround;
  check('拠点地形が割り当てられる',
    ground.getBattleTerrain({ id: 'beiping' }).key === 'urban'
    && ground.getBattleTerrain({ id: 'xuzhou' }).key === 'plain'
    && ground.getBattleTerrain({ id: 'nanjing' }).key === 'river'
    && ground.getBattleTerrain({ id: 'guadalcanal' }).key === 'jungle');

  const mkBattle = ({ terrain = 'plain', withArtillery = true, withEngineer = false, breakthrough = 0, defenderUnits = null, attackerUnits = null } = {}) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 13579;
    globalThis.SolomonRng.setSeed(st.rngSeed);
    const target = st.bases.find((b) => b.id === 'beiping');
    target.battleTerrain = terrain;
    target.fortLevel = 0; target.fortIntegrity = 100; target.minefields = 0;
    target.groundBattle = breakthrough ? { active: true, attackerSide: 'JP', defenderSide: 'CN', breakthrough } : null;
    const supply = st.bases.find((b) => b.id === 'chengde');
    supply.owner = 'JP'; supply.ammo = 1000;
    const jpInf = { id: 'jp_inf_bt', name: '日本歩兵隊', owner: 'JP', category: 'infantry', manpower: 8000, orgPct: 100, equipment: { type92_hmg: 24 } };
    ground.setOperationOrder(jpInf, 'attack');
    const jpUnits = attackerUnits || [jpInf];
    if (!attackerUnits && withArtillery) {
      const jpArty = { id: 'jp_arty_bt', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
      ground.setOperationOrder(jpArty, 'bombard');
      jpUnits.push(jpArty);
    }
    if (!attackerUnits && withEngineer) {
      const jpEng = { id: 'jp_eng_bt', name: '日本工兵隊', owner: 'JP', category: 'engineer', manpower: 800, orgPct: 100, equipment: { bulldozer: 8, grader: 4 } };
      ground.setOperationOrder(jpEng, 'wait');
      jpUnits.push(jpEng);
    }
    const cnInf = { id: 'cn_inf_bt', name: '中国歩兵隊', owner: 'CN', category: 'infantry', manpower: 6000, orgPct: 95, equipment: { type92_hmg: 12 } };
    const cnArty = { id: 'cn_arty_bt', name: '中国砲兵隊', owner: 'CN', category: 'artillery', manpower: 1000, orgPct: 95, equipment: { cn_75mm_field: 24 } };
    target.groundUnits = [...(defenderUnits || [cnInf, cnArty]), ...jpUnits];
    return { st, target };
  };

  const combined = mkBattle({ terrain: 'plain', withArtillery: true });
  const combinedRes = ground.resolveBaseGroundBattle(combined.target, combined.st, 'JP', 72);
  const infantryOnly = mkBattle({ terrain: 'plain', withArtillery: false });
  const infantryRes = ground.resolveBaseGroundBattle(infantryOnly.target, infantryOnly.st, 'JP', 72);
  const urban = mkBattle({ terrain: 'urban', withArtillery: true });
  const urbanRes = ground.resolveBaseGroundBattle(urban.target, urban.st, 'JP', 72);
  check('砲撃と歩兵攻撃で突破が進む', combinedRes.report.breakthroughAfter > infantryRes.report.breakthroughAfter,
    `combined=${combinedRes.report.breakthroughAfter} infantry=${infantryRes.report.breakthroughAfter}`);
  check('市街は平原より突破しにくい', urbanRes.report.breakthroughAfter < combinedRes.report.breakthroughAfter,
    `urban=${urbanRes.report.breakthroughAfter} plain=${combinedRes.report.breakthroughAfter}`);

  const river = mkBattle({ terrain: 'river', withArtillery: true, withEngineer: false });
  const riverRes = ground.resolveBaseGroundBattle(river.target, river.st, 'JP', 72);
  const riverEng = mkBattle({ terrain: 'river', withArtillery: true, withEngineer: true });
  const riverEngRes = ground.resolveBaseGroundBattle(riverEng.target, riverEng.st, 'JP', 72);
  check('河川では工兵がいると突破しやすい', riverEngRes.report.breakthroughAfter > riverRes.report.breakthroughAfter,
    `eng=${riverEngRes.report.breakthroughAfter} noeng=${riverRes.report.breakthroughAfter}`);

  const jpArtyOnly = { id: 'jp_arty_only', name: '日本砲兵隊', owner: 'JP', category: 'artillery', manpower: 1200, orgPct: 100, equipment: { type38_75mm: 36, type91_10cm: 24 } };
  ground.setOperationOrder(jpArtyOnly, 'bombard');
  const bombardOnly = mkBattle({ terrain: 'plain', breakthrough: 45, attackerUnits: [jpArtyOnly] });
  const bombardOnlyRes = ground.resolveBaseGroundBattle(bombardOnly.target, bombardOnly.st, 'JP', 72);
  check('砲撃だけでは突破口を開けない', bombardOnlyRes.report.breakthroughAfter <= 49,
    `breakthrough=${bombardOnlyRes.report.breakthroughAfter}`);

  const cnFront = { id: 'cn_front', name: '中国前線歩兵隊', owner: 'CN', category: 'infantry', manpower: 4000, orgPct: 95, equipment: { type92_hmg: 12 } };
  const cnReserve = { id: 'cn_reserve', name: '中国予備歩兵隊', owner: 'CN', category: 'infantry', manpower: 2000, orgPct: 100, equipment: { type92_hmg: 8 }, operationOrder: 'defense', operationOrderSource: 'player', reserve: true };
  const reserveBattle = mkBattle({ terrain: 'plain', breakthrough: 55, defenderUnits: [cnFront, cnReserve] });
  const reserveRes = ground.resolveBaseGroundBattle(reserveBattle.target, reserveBattle.st, 'JP', 72);
  check('守備側予備隊が突破時に投入される', reserveRes.report.reserve.some((r) => r.isDefender) && reserveRes.logs.some((l) => l.includes('予備隊投入')),
    JSON.stringify(reserveRes.report.reserve));
  check('予備隊投入後は次ターン指定できない', cnReserve.reserve === false && cnReserve.reserveCooldownUntilTurn >= reserveBattle.st.currentTurn + 1);
}

// AI侵攻（交戦中に揚陸部隊を積んで出撃する）
{
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(st3, 'JP', 'US', []);
  let launched = false;
  // 反応遅延（1935年米国の孤立主義期個性）で初手が遅れるため余裕を持たせる（監査2026-12-27）
  for (let i = 0; i < 25 && !launched; i++) {
    api.processStrategicTurn(st3);
    const aiLogs = [];
    globalThis.SolomonStrategicAI.processStrategicAITurn(st3, aiLogs);
    launched = st3.fleets.some((f) => f.aiInvasionTargetId) || aiLogs.some((l) => l.includes('侵攻作戦'));
  }
  check('AIが侵攻作戦を開始する', launched);
}
// シード付き乱数の再現性（同じシード・同じ操作で同じ結果）
{
  const run = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.rngSeed = 125756789;
    st.weatherSeed = 987654321; // 天候も固定し、生成時刻依存の差分を除く
    for (let i = 0; i < 30; i++) { api.processStrategicTurn(st); globalThis.SolomonStrategicAI.processStrategicAITurn(st, []); }
    return st.bases.map((b) => [b.id, b.owner, Math.round(b.crudeOil || 0), Math.round(b.ammo || 0)]);
  };
  const runA = run(), runB = run();
  const diffBases = runA.flatMap((row, i) => (JSON.stringify(row) === JSON.stringify(runB[i])
    ? [] : [`${row[0]}: ${JSON.stringify(row)} != ${JSON.stringify(runB[i])}`]));
  check('同じシードで同じ結果になる', diffBases.length === 0,
    `差分拠点(${diffBases.length}件): ${diffBases.slice(0, 10).join(' / ')}`);
}
// B段階格下げ・都市拠点
{
  const fresh1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const truk = fresh1935.bases.find((b) => b.id === 'truk');
  check('トラックは1935年未開発', truk.portLv === 2 && truk.airbaseLv === 0 && !truk.isDockyard);
  const synTotal = fresh1935.bases.filter((b) => ['JP','MAN'].includes(b.owner)).reduce((a,b)=>a+(b.industry.syntheticFuel||0),0);
  const aluTotal = fresh1935.bases.filter((b) => ['JP','MAN'].includes(b.owner)).reduce((a,b)=>a+(b.industry.aluminumSmelter||0),0);
  check('人造石油は撫順1のみ', synTotal === 1, `syn=${synTotal}`);
  check('アルミ精錬は中京1のみ', aluTotal === 1, `alu=${aluTotal}`);
  check('都市拠点が追加されている', ['sapporo','sendai','hiroshima','kagoshima'].every((id)=>state.bases.some((b)=>b.id===id)));
  const tokyo2 = state.bases.find((b) => b.id === 'tokyo');
  check('都市人口が糧食を消費する', tokyo2.population > 0 && api.getBaseUpkeepConsumption(tokyo2).food > 50);
  const r = api.startFacilityConstruction(state, tokyo2, 'syntheticFuel');
  check('人造石油は1937年まで新規建設不可', !r.ok);
}
for (const fn of ['processStrategicTurn', 'getNationalLogisticsSummary', 'ensureStrategicStockpile',
  'getBaseFacilityLimit', 'startFacilityConstruction', 'startDepositSurvey']) {
  check(`api.${fn}`, typeof api[fn] === 'function');
}
// 同盟拠点への艦砲射撃ガード（日本艦隊 → 満州国拠点）
const jpFleet = state.fleets.find((f) => f.owner === 'JP');
const manBase = state.bases.find((b) => b.owner === 'MAN');
if (jpFleet && manBase) {
  const r = globalThis.SolomonShips.bombardBase(jpFleet, manBase, 'day', 1, state.factions);
  check('同盟拠点へ艦砲射撃できない', r.ok === false, JSON.stringify(r));
}
// セメント固有生産が実際に加算される
const yokosuka = state.bases.find((b) => b.id === 'yokosuka');
if (yokosuka) {
  yokosuka.cement = 0;
  const delta = api.getBaseResourceNetDelta(yokosuka, state.factions);
  api.processBaseIndustryAndRefining(state);
  check('セメント生産が表示と実績で一致する方向', yokosuka.cement > 0 && delta.cement > 0,
    `actual=${yokosuka.cement} delta=${delta.cement}`);
}
// resourceCaps がセーブ往復で化けない
const batavia = state.bases.find((b) => b.id === 'batavia');
if (batavia) {
  batavia.resourceCaps = { ...(batavia.resourceCaps || {}), oilField: 16 };
  const back = api.importStrategicSaveData(api.exportStrategicSaveData(state));
  const backBatavia = back.bases.find((b) => b.id === 'batavia');
  check('resourceCaps がセーブ往復で保持される', backBatavia.resourceCaps?.oilField === 16,
    `oilField cap=${backBatavia.resourceCaps?.oilField}`);
  check('savedAt が記録される', typeof back.savedAt === 'string');
}
const kure = state.bases.find((b) => b.id === 'kure');
if (kure && api.getBaseResourceBreakdown) {
  const bd = api.getBaseResourceBreakdown(kure, state.factions);
  const delta = api.getBaseResourceNetDelta(kure, state.factions);
  check('資源収支の分解が純増減と一致する',
    Object.entries(bd).every(([k, row]) => row.produced - row.consumed === row.net && row.net === delta[k]));
  check('呉の鉄鋼は産出と消費の両方が見える', bd.iron.produced > 0 && bd.iron.consumed > 0,
    JSON.stringify(bd.iron));
}
try {
  api.importStrategicSaveData('{}');
  check('破損セーブを弾く', false, '例外が出なかった');
} catch { check('破損セーブを弾く', true); }
{
  // 改竄セーブ耐性（逸仙監査2027-01-01）: 区画null・原型由来classKey・
  // 識別Lv超過で読込が例外死せず、Lvは0〜3へ寄る
  const tampered = JSON.parse(api.exportStrategicSaveData(state));
  const tShip = tampered.fleets.find((f) => f.ships?.length)?.ships[0];
  if (tShip) { tShip.parts = [null]; tShip.classKey = '__proto__'; }
  tampered.intelCatalog = tampered.intelCatalog || {};
  tampered.intelCatalog.JP = tampered.intelCatalog.JP || {};
  tampered.intelCatalog.JP.ships = { ...(tampered.intelCatalog.JP.ships || {}),
    yatsen_cl: { lv: 999, notes: ['x', 42] } };
  let tamperedBack = null;
  try { tamperedBack = api.importStrategicSaveData(JSON.stringify(tampered)); } catch { /* 下で判定 */ }
  check('改竄セーブ: 区画null・原型由来classKeyでも読込でき識別Lvは3で頭打ち',
    Boolean(tamperedBack)
    && tamperedBack.intelCatalog.JP.ships.yatsen_cl.lv === 3
    && tamperedBack.intelCatalog.JP.ships.yatsen_cl.notes.every((n) => typeof n === 'string'));
}

// 歴史考証5案（外交・船腹・動員・中国統治・上陸/基地建設）
{
  const hs = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  check('1935年タイ・仏印・独伊は枢軸固定でない', api.getAllianceKey('TH')==='NEUTRAL' && api.getAllianceKey('FR')==='NEUTRAL' && api.getAllianceKey('DE')==='NEUTRAL');
  check('1935年国共は統一戦線でない', hist.pair(hs,'CN','CCP').alignment==='hostile');
  check('商船・タンカー船腹が1935年水準（貨物約390万・タンカー約20万トン）', hs.historical.shipping.JP.cargo>3000000 && hs.historical.shipping.JP.cargo<4500000 && hs.historical.shipping.JP.tanker>100000 && hs.historical.shipping.JP.tanker<350000);
  check('動員・搭乗員・熟練工がある', hs.historical.mobilization.JP.aircrew>0 && hs.historical.mobilization.JP.skilled>0);
  check('師団テンプレートが割り当てられる', hs.bases.some(b=>(b.groundUnits||[]).some(u=>u.templateLabel && u.templateQuality>0)));
  hs.eraYear=1941; hs.eraMonth=7; const logs=[]; hist.applyDecision(hs,'southern_indochina',true,logs);
  check('南部仏印進駐で石油禁輸になる', hs.historical.embargo.US===4 && api.getTradeCap(hs,'US','crudeOil')===0);
  const kure2=hs.bases.find(b=>b.id==='kure'); kure2.cement=9999;kure2.iron=9999;
  const exp=api.startBaseExpansion(hs,kure2,'port');
  check('港湾拡張工事を開始できる', exp.ok===true || /最大/.test(exp.reason||''), exp.reason||'');
  const fleet=hs.fleets.find(f=>f.owner==='JP'), target=hs.bases.find(b=>b.id==='guam')||hs.bases[0];
  globalThis.SolomonShips.recordSharedLandingPrep(fleet,target,2,hs.currentTurn||1);
  check('上陸準備度が記録され参照できる', globalThis.SolomonShips.getLandingPrepPoints(fleet,target,hs.currentTurn||1)>=1);
  check('1935年国共は同盟扱いにならない', api.isAlliedFaction('CN','CCP')===false);
  const inland=hs.bases.find(b=>b.owner==='JP'&&b.isPort===false); if(inland)check('内陸拠点で港湾拡張できない',api.startBaseExpansion(hs,inland,'port').ok===false);
  hs.historical.shipping.JP.cargo=NaN; hist.ensureHistoricalSystems(hs); check('壊れた船腹数値を正規化する',Number.isFinite(hs.historical.shipping.JP.cargo));
  const beforeCrude=hs.bases.filter(b=>b.owner==='JP').reduce((a,b)=>a+(b.crudeOil||0),0); api.processTradeContracts(hs,[]); const afterCrude=hs.bases.filter(b=>b.owner==='JP').reduce((a,b)=>a+(b.crudeOil||0),0); check('禁輸後は米英蘭契約が配送されない（北樺太石油のソ連契約60のみ継続）',afterCrude<=beforeCrude+61);
  const seaPts=[[38.9,121.6],...globalThis.SolomonSeaRoute.buildSeaWaypoints([38.9,121.6],[33.9,130.9])];
  check('海上輸送航路が陸地を横切らない',seaPts.every((pt,i)=>i===0||!globalThis.SolomonSeaRoute.segmentCrossesLand(seaPts[i-1],pt)));
  check('鉄道に海岸沿い経由点がある',globalThis.SolomonStrategicWorld.STRATEGIC_RAILWAYS.find(r=>r.from==='maizuru'&&r.to==='kanazawa')?.via.length>=3);
  const railBase=hs.bases.find(b=>b.id==='nanjing');railBase.owner='JP';railBase.cement=100;railBase.iron=100;railBase.groundUnits=[{id:'eng1',name:'工兵隊',owner:'JP',category:'engineer',manpower:800,orgPct:100,equipment:{}}];
  const choke=railBase.landRoutes.find(lr=>lr.chokepoint);const dem=hist.demolishRailway(hs,'nanjing',choke.railwayId);
  check('要衝区間を破壊して不通にできる',dem.ok&&hist.railwayCondition(hs,choke.railwayId)===0);
  hist.setRailwayRepairPriority(hs,choke.railwayId);hist.processHistoricalSystems(hs,{year:1935,month:2},[]);check('工兵が鉄道を復旧する',hist.railwayCondition(hs,choke.railwayId)>=22);
  const oldRoute=railBase.landRoutes[0];delete oldRoute.railwayId;delete oldRoute.chokepoint;hist.ensureRailways(hs);check('旧セーブの陸路へ鉄道IDを補完する',Boolean(oldRoute.railwayId));
  const beforeRail=hist.railwayCondition(hs,choke.railwayId);hist.damageRailwaysByBombardment(hs,railBase,300,1);check('砲撃で鉄道状態が悪化する',hist.railwayCondition(hs,choke.railwayId)<beforeRail);
  hist.ensureRailways(hs);hs.historical.railways[choke.railwayId].condition=100;
  const capMilitary=hist.effectiveRailCapacity(hs,choke,'JP');hist.setRailPriority(hs,'JP','civilian');const capCivilian=hist.effectiveRailCapacity(hs,choke,'JP');
  check('鉄道優先で輸送容量が変わる',capMilitary>capCivilian,`${capMilitary}/${capCivilian}`);
  hist.setRailPriority(hs,'JP','military');const granted1=hist.reserveRailCapacity(hs,choke.railwayId,99999,'JP',999);const granted2=hist.reserveRailCapacity(hs,choke.railwayId,100,'JP',999);
  check('路線容量を超えて予約できない',granted1===capMilitary&&granted2===0,`${granted1}/${granted2}`);
  hs.historical.railStock.JP.coal=NaN;hist.ensureHistoricalSystems(hs);check('壊れた石炭備蓄を正規化する',Number.isFinite(hs.historical.railStock.JP.coal));
  const tokyo=hs.bases.find(b=>b.id==='tokyo'),sendai=hs.bases.find(b=>b.id==='sendai');
  const sapporo=hs.bases.find(b=>b.id==='sapporo'),ominato=hs.bases.find(b=>b.id==='ominato');
  sapporo.cement=9999;sapporo.iron=9999;sapporo.groundUnits.push({id:'eng_test',owner:'JP',name:'工兵隊',category:'engineer',manpower:1000,orgPct:100,equipment:{}});
  const seaLine=hist.startRailwayConstruction(hs,'sapporo','newRail','ominato');
  check('青函海峡の新線鉄道は理由付きで拒否される',!seaLine.ok&&/海峡/.test(seaLine.reason||''),seaLine.reason||'');
  const newLine=hist.startRailwayConstruction(hs,'sapporo','newRoad','ominato');
  check('青函連絡船・港湾整備（公路扱い）は開始できる',newLine.ok,newLine.reason||'');
  if(newLine.ok){hist.completeRailwayConstruction(hs,newLine.job,[],'JP');check('新線完成で陸路が追加される',sapporo.landRoutes.some(lr=>lr.to==='ominato')&&ominato.landRoutes.some(lr=>lr.to==='sapporo'));}
  hs.facilityQueue=hs.facilityQueue.filter(q=>q.kind!=='railwayConstruction');const narrow=tokyo.landRoutes.find(lr=>lr.gauge==='narrow'&&lr.kind==='railway');
  const regauge=narrow?hist.startRailwayConstruction(hs,'tokyo','regauge',narrow.railwayId):{ok:false,reason:'対象なし'};
  check('改軌工事を開始できる',regauge.ok,regauge.reason||'');
  if(regauge.ok){hist.completeRailwayConstruction(hs,regauge.job,[],'JP');check('改軌で標準軌になる',hs.historical.railways[narrow.railwayId].gauge==='standard');}
  check('新線をID参照しても容量がある',hist.effectiveRailCapacity(hs,'sapporo|ominato','JP')>0||hist.effectiveRailCapacity(hs,'ominato|sapporo','JP')>0);
  check('初期鉄道工兵が配備されている',tokyo.groundUnits.some(u=>u.category==='engineer'&&u.manpower>=500));
  hist.reserveRailCapacity(hs,narrow.railwayId,10,'JP',1000);hist.reserveRailCapacity(hs,narrow.railwayId,10,'JP',1001);
  const beforeManpower=hs.historical.mobilization.JP.manpower;const form=hist.startUnitFormation(hs,'tokyo','signals');
  check('支援兵科を編成開始できる',form.ok&&hs.historical.mobilization.JP.manpower===beforeManpower-300,form.reason||'');
  if(form.ok){hist.completeUnitFormation(hs,form.job,[],'JP');check('編成完了で通信隊が現れる',tokyo.groundUnits.some(u=>u.category==='signals'));}
  check('容量予約はターンごとに保持される',hist.railRemainingCapacity(hs,narrow.railwayId,'JP',1000)<hist.effectiveRailCapacity(hs,narrow.railwayId,'JP'));
}


// 航空常設命令（索敵・基地空爆・艦隊攻撃トリガー・防空・対潜・損耗中止・セーブ）
{
  const so = globalThis.SolomonAirStandingOrders;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const yoko = st.bases.find((b) => b.id === 'yokosuka');
  check('常設命令モジュールが読み込まれる', Boolean(so?.processStandingOrdersHour && so.MISSIONS.airDefense));
  // 索敵: 設定→ターン進行→自動発進→帰投
  so.setStandingOrder(yoko, { mission: 'recon', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  const r1 = api.processStrategicTurn(st);
  check('常設命令・索敵が自動発進する', r1.logs.some((l) => l.includes('常設命令・索敵発進')), r1.logs.filter((l) => l.includes('常設')).join(' / '));
  check('常設命令の出撃統計が記録される', yoko.airStandingOrder.stats.sorties >= 1 && yoko.airStandingOrder.stats.launched >= 2,
    JSON.stringify(yoko.airStandingOrder.stats));
  // セーブ往復で常設命令が残る
  const restoredSo = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復で常設命令が保持される',
    restoredSo.bases.find((b) => b.id === 'yokosuka')?.airStandingOrder?.mission === 'recon');
  // 敵基地空爆: 近傍の敵基地へ毎日攻撃
  const enemyBase = st.bases.find((b) => b.id === 'guam') || st.bases.find((b) => b.owner === 'US');
  enemyBase.owner = 'US'; enemyBase.lat = yoko.lat + 1.5; enemyBase.lon = yoko.lon + 1.5;
  so.setStandingOrder(yoko, { mission: 'baseStrike', targetBaseId: enemyBase.id, baseTargetMode: 'airfield', ordnance: 'bomb', bombType: 'gp', maxLossPct: 0 });
  const r2 = api.processStrategicTurn(st);
  check('常設命令・敵基地空爆が自動発進する', r2.logs.some((l) => l.includes('常設命令・敵基地空爆発進')),
    r2.logs.filter((l) => l.includes('常設')).join(' / '));
  // 防空戦闘: 接近中の敵攻撃隊へ緊急発進迎撃
  so.setStandingOrder(yoko, { mission: 'airDefense', maxLossPct: 0 });
  globalThis.SolomonAircraft.ensureUnitOrdnance('base', yoko).capRatio = 0.5;
  const raid = { id: 'test_raid', name: '敵攻撃隊', shortName: '敵攻撃', owner: 'US', mission: 'strike', status: 'outbound',
    originType: 'base', originId: enemyBase.id, lat: yoko.lat + 0.5, lon: yoko.lon, prevLat: yoko.lat + 1.2, prevLon: yoko.lon,
    targetLat: yoko.lat, targetLon: yoko.lon, targetBaseId: 'yokosuka', targetFleetId: null, speedKt: 150, maxRangeNm: 400, flownNm: 0,
    squadrons: { sbd_3: 12, f4f_4: 6 } };
  st.airFlights = [raid];
  const defLogs = so.processStandingOrdersHour(st, { hour: 10, phase: 'day', hourTurn: 9999, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
  check('防空戦闘が緊急発進迎撃する', defLogs.some((l) => l.includes('防空戦闘')) && Boolean(raid.scrambledBy?.yokosuka),
    defLogs.join(' / '));
  st.airFlights = [];
  // 防空戦闘と無線封止（連動2026-12-31）: 封止は送信の禁止であり、
  // 接近を探知した待機戦闘機の緊急発進そのものは止めない
  {
    const cvDef = st.fleets.find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'CV'));
    if (cvDef) {
      cvDef.dockedBaseId = null;
      so.setStandingOrder(cvDef, { mission: 'airDefense', maxLossPct: 0 });
      globalThis.SolomonAircraft.ensureUnitOrdnance('fleet', cvDef).capRatio = 0.5;
      const mkRaid = (id) => ({ id, name: '敵攻撃隊', shortName: '敵攻撃', owner: 'US', mission: 'strike', status: 'outbound',
        originType: 'base', originId: enemyBase.id, lat: cvDef.lat + 0.5, lon: cvDef.lon, prevLat: cvDef.lat + 1.2, prevLon: cvDef.lon,
        targetLat: cvDef.lat, targetLon: cvDef.lon, targetBaseId: null, targetFleetId: cvDef.id, speedKt: 150, maxRangeNm: 400, flownNm: 0,
        squadrons: { sbd_3: 12, f4f_4: 6 } });
      cvDef.radioSilence = true;
      const raidSilent = mkRaid('test_raid_silent');
      st.airFlights = [raidSilent];
      const silentLogs = so.processStandingOrdersHour(st, { hour: 11, phase: 'day', hourTurn: 10001, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
      const silentScrambled = Boolean(raidSilent.scrambledBy?.[cvDef.id]);
      cvDef.radioSilence = false;
      const raidOpen = mkRaid('test_raid_open');
      st.airFlights = [raidOpen];
      const openLogs = so.processStandingOrdersHour(st, { hour: 12, phase: 'day', hourTurn: 10002, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
      check('防空戦闘は無線封止中でも緊急発進する',
        silentScrambled && silentLogs.some((l) => l.includes('防空戦闘'))
        && Boolean(raidOpen.scrambledBy?.[cvDef.id]),
        `silent=${silentScrambled} open=${JSON.stringify(raidOpen.scrambledBy)} ${openLogs.join(' / ')}`);
      st.airFlights = [];
      so.setStandingOrder(cvDef, null);
    } else check('防空戦闘は無線封止中でも緊急発進する', false, '空母艦隊なし');
  }
  // 船団直掩と委任時の自動付与（制圧・掩護・直掩と突入夜の連動2026-12-31）
  {
    const cvDef2 = st.fleets.find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'CV'));
    const tpFleet = st.fleets.find((f) => f.owner === 'JP' && f.id !== cvDef2?.id
      && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'TP'));
    if (cvDef2 && tpFleet) {
      cvDef2.dockedBaseId = null; cvDef2.radioSilence = false;
      so.setStandingOrder(cvDef2, null);
      // プレイヤー艦隊へは自動付与せず、委任対象では付与する
      so.processStandingOrdersHour(st, { hour: 9, phase: 'day', hourTurn: 10010, playerSide: 'JP', year: 1935, month: 1, firstHour: true });
      const playerNoAuto = !cvDef2.airStandingOrder;
      so.processStandingOrdersHour(st, { hour: 9, phase: 'day', hourTurn: 10011, playerSide: 'JP', year: 1935, month: 1, firstHour: true, delegatedOwners: ['JP'] });
      const delegatedAuto = cvDef2.airStandingOrder?.mission === 'airDefense'
        && cvDef2.airStandingOrder?.auto === true;
      check('空母への防空自動付与は委任時のみ', playerNoAuto && delegatedAuto,
        `playerNoAuto=${playerNoAuto} delegated=${JSON.stringify(cvDef2.airStandingOrder)}`);
      // 手動復帰で自動命令は消える
      so.processStandingOrdersHour(st, { hour: 9, phase: 'day', hourTurn: 10012, playerSide: 'JP', year: 1935, month: 1, firstHour: true });
      check('手動復帰で空母の自動防空命令が消える', !cvDef2.airStandingOrder);
      // 船団上空の迎撃: 空母から約60nmの船団へ接近する敵編隊を迎撃する
      so.setStandingOrder(cvDef2, { mission: 'airDefense', maxLossPct: 0 });
      globalThis.SolomonAircraft.ensureUnitOrdnance('fleet', cvDef2).capRatio = 0.5;
      tpFleet.type = 'TP'; tpFleet.dockedBaseId = null; tpFleet.withdrawDest = null;
      tpFleet.stance = 'cautious'; tpFleet.aiRetreatOrder = false;
      tpFleet.lat = cvDef2.lat + 1.0; tpFleet.lon = cvDef2.lon;
      tpFleet.troopLoad = [{ id: 'test_troop', manpower: 500, owner: 'JP' }];
      tpFleet.aiTpMission = { escort0: 1, tp0: 1, destId: 'yokosuka', aborted: false };
      const convoyRaid = { id: 'test_convoy_raid', name: '敵攻撃隊', shortName: '敵攻撃', owner: 'US', mission: 'strike', status: 'outbound',
        originType: 'base', originId: enemyBase.id, lat: tpFleet.lat + 0.5, lon: tpFleet.lon,
        prevLat: tpFleet.lat + 1.2, prevLon: tpFleet.lon,
        targetLat: tpFleet.lat, targetLon: tpFleet.lon, targetBaseId: null, targetFleetId: tpFleet.id,
        speedKt: 150, maxRangeNm: 400, flownNm: 0, squadrons: { sbd_3: 12, f4f_4: 6 } };
      st.airFlights = [convoyRaid];
      const convoyLogs = so.processStandingOrdersHour(st, { hour: 10, phase: 'day', hourTurn: 10013, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
      check('防空戦闘が味方輸送船団の上空でも迎撃する',
        Boolean(convoyRaid.scrambledBy?.[cvDef2.id])
        && convoyLogs.some((l) => l.includes('上空で')),
        convoyLogs.join(' / '));
      // 監査2026-12-31 H1: 無線封止中の空母も船団直掩に割り当てられ迎撃する
      cvDef2.radioSilence = true;
      tpFleet.fuel = tpFleet.maxFuel || 1000;
      let silentConvoyRaid = null;
      let silentConvoyLogs = [];
      // 探知抽選で落ちる場合があるため、接近編隊を繰り返して割当自体を見る
      for (let attempt = 0; attempt < 6 && !silentConvoyRaid?.scrambledBy?.[cvDef2.id]; attempt++) {
        silentConvoyRaid = { ...convoyRaid, id: `test_convoy_raid_silent_${attempt}`,
          lat: tpFleet.lat + 0.3, squadrons: { sbd_3: 12, f4f_4: 6 } };
        delete silentConvoyRaid.scrambledBy;
        st.airFlights = [silentConvoyRaid];
        silentConvoyLogs = so.processStandingOrdersHour(st, { hour: 10, phase: 'day', hourTurn: 10014 + attempt, playerSide: 'JP', year: 1935, month: 1, firstHour: false });
      }
      check('船団直掩は無線封止中の空母にも割り当てられる',
        Boolean(silentConvoyRaid.scrambledBy?.[cvDef2.id])
        && silentConvoyLogs.some((l) => l.includes('上空で')),
        silentConvoyLogs.join(' / '));
      cvDef2.radioSilence = false;
      // 監査2026-12-31 M1: 緊急度順割当で使用済み源を上書きしない。
      // 不適格源（直掩100%でプール0）が唯一枠を塞がない。
      {
        const tpLight = st.fleets.find((f) => f.owner === 'JP' && f.id !== cvDef2.id
          && f.id !== tpFleet.id
          && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'TP'));
        if (tpLight) {
          // 割当源を空母1隊に固定する（他の自動付与源の影響を除く）
          const savedOrders = new Map();
          [...st.bases, ...st.fleets].forEach((u) => {
            if (u.id !== cvDef2.id && u.airStandingOrder) {
              savedOrders.set(u.id, u.airStandingOrder); delete u.airStandingOrder;
            }
          });
          tpFleet.fuel = tpFleet.maxFuel || 1000;
          tpFleet.troopLoad = [{ id: 'test_troop_heavy', manpower: 2000, owner: 'JP' }];
          tpLight.type = 'TP'; tpLight.dockedBaseId = null; tpLight.withdrawDest = null;
          tpLight.stance = 'cautious'; tpLight.aiRetreatOrder = false;
          tpLight.fuel = tpLight.maxFuel || 1000;
          tpLight.lat = cvDef2.lat + 1.0; tpLight.lon = cvDef2.lon + 0.5;
          tpLight.troopLoad = [{ id: 'test_troop_light', manpower: 100, owner: 'JP' }];
          tpLight.aiTpMission = { escort0: 1, tp0: 1, destId: 'yokosuka', aborted: false };
          const assign1 = so.assignConvoyDefense(st, { phase: 'day' });
          const assignedIds = [...assign1.values()].map((c) => c.id);
          check('船団直掩割当は緊急度順で源を上書きしない',
            assign1.size === 1 && assignedIds[0] === tpFleet.id,
            `assigned=${JSON.stringify(assignedIds)}`);
          globalThis.SolomonAircraft.ensureUnitOrdnance('fleet', cvDef2).capRatio = 1;
          const assign2 = so.assignConvoyDefense(st, { phase: 'day' });
          check('船団直掩割当はプール0の不適格源を割り当てない',
            ![...assign2.keys()].includes(cvDef2.id),
            `keys=${JSON.stringify([...assign2.keys()])}`);
          globalThis.SolomonAircraft.ensureUnitOrdnance('fleet', cvDef2).capRatio = 0.5;
          tpLight.troopLoad = []; tpLight.aiTpMission = null;
          [...st.bases, ...st.fleets].forEach((u) => {
            if (savedOrders.has(u.id)) u.airStandingOrder = savedOrders.get(u.id);
          });
        } else {
          check('船団直掩割当は緊急度順で源を上書きしない', false, '輸送艦隊2隊なし');
          check('船団直掩割当はプール0の不適格源を割り当てない', false, '輸送艦隊2隊なし');
        }
      }
      // 監査2026-12-31 M7: 自動命令の格上げ（対潜哨戒→防空戦闘）と毎時評価
      so.setStandingOrder(yoko, { mission: 'asw', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, auto: true });
      yoko.airStandingOrder.auto = true;
      so.processStandingOrdersHour(st, { hour: 9, phase: 'day', hourTurn: 10015, playerSide: 'JP', year: 1935, month: 1, firstHour: false, delegatedOwners: ['JP'] });
      check('自動命令は戦闘機増加で対潜哨戒から防空戦闘へ格上げされる',
        yoko.airStandingOrder?.mission === 'airDefense'
        && yoko.airStandingOrder?.auto === true,
        JSON.stringify(yoko.airStandingOrder));
      so.setStandingOrder(yoko, null);
      st.airFlights = [];
      so.setStandingOrder(cvDef2, null);
      tpFleet.troopLoad = []; tpFleet.aiTpMission = null;
    } else {
      check('空母への防空自動付与は委任時のみ', false, '空母または輸送艦隊なし');
      check('手動復帰で空母の自動防空命令が消える', false, '空母または輸送艦隊なし');
      check('防空戦闘が味方輸送船団の上空でも迎撃する', false, '空母または輸送艦隊なし');
    }
  }
  // 対潜哨戒: 自動発進
  so.setStandingOrder(yoko, { mission: 'asw', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  const r3 = api.processStrategicTurn(st);
  check('常設命令・対潜哨戒が自動発進する', r3.logs.some((l) => l.includes('常設命令・対潜哨戒発進')),
    r3.logs.filter((l) => l.includes('常設')).join(' / '));
  // 敵艦隊攻撃: 接触トリガーで準備→発進
  const cvFleet = st.fleets.find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk && globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'CV'));
  const usFleet = st.fleets.find((f) => f.owner === 'US' && (f.ships || []).some((sh) => !sh.sunk));
  if (cvFleet && usFleet) {
    cvFleet.radioSilence = false;
    usFleet.lat = cvFleet.lat + 1.2; usFleet.lon = cvFleet.lon + 1.2; usFleet.dockedBaseId = null;
    usFleet.intel = usFleet.intel || {}; usFleet.intel.JP = { ...(usFleet.intel.JP || {}), visible: true, everSpotted: true };
    so.setStandingOrder(cvFleet, { mission: 'fleetStrike', ordnance: 'torpedo', bombType: 'gp', maxLossPct: 0 });
    const r4 = api.processStrategicTurn(st);
    check('常設命令・敵艦隊攻撃が接触で実際に発進する（準備だけでは不合格）',
      r4.logs.some((l) => l.includes('敵艦隊攻撃発進')),
      r4.logs.filter((l) => l.includes('常設')).join(' / '));
  } else check('常設命令・敵艦隊攻撃が接触で発進する', false, '空母艦隊または米艦隊なし');
  // 損耗率上限で自動中止
  so.setStandingOrder(yoko, { mission: 'baseStrike', targetBaseId: enemyBase.id, maxLossPct: 30 });
  yoko.airStandingOrder.stats = { sorties: 1, launched: 10, lost: 3 };
  const cancelLogs = so.reconcileStandingFlights(st,
    [{ id: 'gone1', standingOrder: true, standingMission: 'baseStrike', originId: 'yokosuka', launchedCount: 1, returnedCount: 0 }],
    { hourTurn: 10000, playerSide: 'JP' });
  check('損耗率上限で常設命令が自動中止される', !yoko.airStandingOrder && cancelLogs.some((l) => l.includes('自動中止')),
    cancelLogs.join(' / '));
}

// 偵察ドクトリン進化（技術×戦訓・二段索敵・夜間索敵・陣営差）
{
  const tt2 = globalThis.SolomonTechTree, air2 = globalThis.SolomonAircraft;
  const st = makeNavalEncounterState();
  const jpF = st.factions.JP, usF = st.factions.US;
  tt2.ensureFactionProgression(jpF, 'JP', 1935); tt2.ensureFactionProgression(usF, 'US', 1935);
  check('偵察ドクトリン初期段階と陣営差', jpF.reconDoctrine.stage === 1 && jpF.reconDoctrine.floatplaneSearch
    && usF.reconDoctrine.maxLinesBonus >= 1 && !jpF.reconDoctrine.twoStageSearch,
    JSON.stringify({ jp: jpF.reconDoctrine, us: usF.reconDoctrine }));
  // 戦訓ポイントで二段索敵まで解放（実戦ポイント消費経路）
  jpF.doctrinePoints = 200;
  const u1 = tt2.unlockDoctrineByPlayer(jpF, 'JP', 'jp_doc_floatplane_search', 1935);
  const u2 = tt2.unlockDoctrineByPlayer(jpF, 'JP', 'jp_doc_two_stage_search', 1938);
  check('戦訓で二段索敵が解放される', u1.ok && u2.ok && jpF.reconDoctrine.twoStageSearch && jpF.reconDoctrine.stage >= 2,
    `${u1.reason || ''} ${u2.reason || ''}`);
  // 二段索敵発進: 総機数は設定線数の中で配分し、第二波は近距離・少数で2時間遅れ
  const saipan = st.bases.find((b) => b.id === 'saipan');
  const capR = air2.getReconCapability('base', saipan, 3, st.factions);
  const resR = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 3, twoStage: true }, 'day', st.factions);
  check('二段索敵は総機数を配分し第二波が近距離・少数', resR.ok && resR.flights.length === 3 && resR.totalLines === 3
    && resR.actualLines === 2 && resR.secondWaveLines === 1 && resR.secondRangeNm === 100
    && resR.flights.filter((fl) => fl.twoStageWave === 2).every((fl) => fl.delayTurns === 2 && fl.sectorRangeNm === 100),
    resR.ok ? `flights=${resR.flights.length} first=${resR.actualLines} second=${resR.secondWaveLines} secondRange=${resR.secondRangeNm}` : resR.reason);
  const resR1 = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 1, twoStage: true }, 'day', st.factions);
  check('二段索敵は1機では分割しない', resR1.ok && resR1.flights.length === 1 && resR1.secondWaveLines === 0,
    resR1.ok ? `flights=${resR1.flights.length}` : resR1.reason);
  // 技術で夜間索敵・情報集約
  jpF.unlockedTechs.push('jp_sci_airborne_radar', 'jp_sci_recon_info_center');
  tt2.recalculateFactionModifiers(jpF, 'JP');
  check('電探・情報集約で偵察段階が進む', jpF.reconDoctrine.nightRecon && jpF.reconDoctrine.contactDetailBonus >= 1
    && jpF.reconDoctrine.stage >= 3 && jpF.reconDoctrine.lastContactTurns >= 8,
    JSON.stringify(jpF.reconDoctrine));
  const nightRes = air2.launchReconSector('base', saipan, { bearingDeg: 90, rangeNm: 150, spreadDeg: 30, lineCount: 1 }, 'night', st.factions);
  check('夜間索敵が発進できる', nightRes.ok, nightRes.reason || '');
  // セーブ往復で解放状態が保持される
  const restoredRd = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  tt2.ensureFactionProgression(restoredRd.factions.JP, 'JP', 1935);
  check('セーブ往復で偵察ドクトリンが保持される',
    restoredRd.factions.JP.reconDoctrine.twoStageSearch && restoredRd.factions.JP.reconDoctrine.nightRecon);
}

// 戦術マップ移行（距離クラスタ検出・複数艦隊同一戦闘・委任解決・作戦報告・書き戻し・順次選択）
{
  const tt = globalThis.SolomonTacticalTransition;
  check('戦術移行モジュールが読み込まれる', Boolean(tt?.detectEncounters && tt.resolveDelegated && tt.extractEncounter));
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  st.eraYear = 1942; st.eraMonth = 8;
  const jpFleets = st.fleets.filter((f) => f.owner === 'JP' && f.type !== 'TP' && (f.ships || []).some((sh) => !sh.sunk)).slice(0, 3);
  const usFleets = st.fleets.filter((f) => f.owner === 'US' && f.type !== 'TP' && (f.ships || []).some((sh) => !sh.sunk)).slice(0, 2);
  // 日本3部隊・米2部隊を近接配置 → ひとつの戦闘になる
  jpFleets.forEach((f, i) => { f.dockedBaseId = null; f.lat = 20 + i * 0.4; f.lon = 144 + i * 0.4; f.waypoints = []; });
  usFleets.forEach((f, i) => { f.dockedBaseId = null; f.lat = 21 + i * 0.4; f.lon = 145 + i * 0.4; f.waypoints = []; });
  // 遠方にもう1件（順次選択の対象）
  const jpFar = st.fleets.find((f) => f.owner === 'JP' && f.type !== 'TP' && !jpFleets.includes(f) && (f.ships || []).some((sh) => !sh.sunk));
  const usFar = JSON.parse(JSON.stringify(usFleets[0])); usFar.id = 'us_far_test'; usFar.short = '米遠方部隊'; st.fleets.push(usFar);
  if (jpFar && usFar) {
    jpFar.dockedBaseId = null; jpFar.lat = -8; jpFar.lon = 158; jpFar.waypoints = [];
    usFar.dockedBaseId = null; usFar.lat = -7; usFar.lon = 159; usFar.waypoints = [];
  }
  const encs = tt.detectEncounters(st);
  const main = encs.find((e) => jpFleets.every((f) => e.fleetIds.includes(f.id)));
  check('複数艦隊がひとつの戦闘にまとまる', Boolean(main) && usFleets.every((f) => main.fleetIds.includes(f.id)),
    encs.map((e) => `${e.battleName}:${e.fleetIds.length}`).join(' / '));
  check('複数海戦が順次選択用に複数検出される', encs.length >= 2 && encs.every((e) => e.involvesPlayer),
    `encs=${encs.length}`);
  // 戦術抽出: 実位置・72ターン・基地航空・増援予定
  const tac = tt.extractEncounter(st, main);
  check('戦術状態が72ターン・実位置で抽出される',
    tac.maxTurn === 72 && tac.tacticalCenter && tac.fleets.length === main.fleetIds.length
    && Math.abs(tac.fleets[0].lat - jpFleets[0].lat) < 0.01,
    `fleets=${tac.fleets.length} bases=${tac.bases.length} reinf=${tac.pendingReinforcements.length}`);
  // 増援合流
  tac.currentTurn = 72;
  const reinfLogs = tt.spawnDueReinforcements(tac);
  check('増援が到着時刻に合流する', tac.pendingReinforcements.length === 0, reinfLogs.join(' / '));
  // 委任解決→作戦報告→書き戻し
  st.pendingEncounters = encs;
  const res = tt.resolveDelegated(st, main);
  check('委任解決で作戦報告が生成される', res.ok && Boolean(res.report?.battleName) && Boolean(res.report?.phases)
    && Array.isArray(res.report?.shipRows) && Boolean(res.report?.summary),
    res.report ? `${res.report.battleName} ${res.report.verdict} rows=${res.report.shipRows.length}` : 'no report');
  // 被弾内訳は damageLedger の厳密記録から出る（ログ推定ではない）
  const ledgerRows = res.report?.shipRows || [];
  check('作戦報告の被弾内訳が厳密記録から出る',
    ledgerRows.length > 0 && ledgerRows.every((r) => r.hits && r.damageBy
      && Object.values(r.hits).some((v) => v > 0) || Object.values(r.damageBy || {}).some((v) => v > 0)),
    JSON.stringify(ledgerRows.slice(0, 3).map((r) => ({ name: r.name, hits: r.hits, verdict: r.verdict }))));
  check('沈没艦の被弾内訳が全0にならない',
    ledgerRows.filter((r) => r.verdict === '沈没').every((r) =>
      Object.values(r.hits).some((v) => v > 0) || Object.values(r.damageBy).some((v) => v > 0)),
    JSON.stringify(ledgerRows.filter((r) => r.verdict === '沈没').map((r) => ({ name: r.name, hits: r.hits }))));
  check('委任後に当該海戦だけ選択待ちから消える（順次選択）',
    !st.pendingEncounters.some((e) => e.id === main.id) && st.pendingEncounters.length === encs.length - 1,
    `pending=${st.pendingEncounters.length}`);
  check('書き戻し後も艦隊状態が壊れていない',
    st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && (f.ships || []).every((sh) => !sh.sunk)),
    `fleets=${st.fleets.length}`);
  // 指揮経路: 抽出→数ターン→書き戻し
  const next = st.pendingEncounters[0];
  if (next) {
    const tac2 = tt.extractEncounter(st, next);
    tac2.currentTurn = 5;
    // 監査2026-12-31 H2: 高速艦輸送の優先権が書き戻される
    const prefFleetId = tac2.fleets[0].id;
    tac2.fleets[0].aiPreferRatTransport = { destId: st.bases[0].id };
    const sync = tt.applyOutcome(st, tac2);
    check('高速艦輸送の優先権が戦術から戦略へ書き戻される',
      st.fleets.find((f) => f.id === prefFleetId)?.aiPreferRatTransport?.destId === st.bases[0].id,
      JSON.stringify(st.fleets.find((f) => f.id === prefFleetId)?.aiPreferRatTransport));
    check('指揮経路の書き戻しで残り海戦が消える', sync.survivingCount > 0 && st.pendingEncounters.length === 0,
      JSON.stringify(sync));
  } else check('指揮経路の書き戻しで残り海戦が消える', false, '次の海戦なし');
  // セーブ往復（pendingEncounters / battleReports）
  const restored = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復で作戦報告が保持される', Array.isArray(restored.battleReports) && restored.battleReports.length >= 1);
  // 動的戦闘の離脱海域（ソロモン固定でなく接触点近傍・半径110nmで陣営別生成）
  check('動的戦闘の離脱海域が接触点近傍に陣営別生成される',
    Array.isArray(tac.withdrawalZones) && tac.withdrawalZones.length >= 2
    && tac.withdrawalZones.every((z) => z.radiusNm >= 100
      && api.calcNauticalMiles(main.lat, main.lon, z.lat, z.lon) <= 750)
    && tac.withdrawalZones.some((z) => z.owner === 'JP') && tac.withdrawalZones.some((z) => z.owner === 'US'),
    JSON.stringify(tac.withdrawalZones));
  // 動的マップの陸地判定
  const smap = globalThis.SolomonMap;
  smap.setTacticalArea(35.5, 139.8);
  check('戦術マップ表示範囲が拡大されている（1600x1100nm）',
    smap.getTacticalSpanNm?.().widthNm >= 1600 && smap.getTacticalSpanNm?.().heightNm >= 1100,
    JSON.stringify(smap.getTacticalSpanNm?.()));
  check('動的マップで陸地判定できる', Boolean(smap.isPointOnLand(35.7, 139.7, [])) && !smap.isPointOnLand(34.0, 140.5, []),
    `land=${smap.isPointOnLand(35.7, 139.7, [])} sea=${smap.isPointOnLand(34.0, 140.5, [])}`);
}

// 海戦移行の開始条件（通常ロングから構築した対米交戦・マリアナ沖配置・1ターンで海戦検出）
{
  const tt = globalThis.SolomonTacticalTransition;
  check('破棄済み海戦テストシナリオが選択肢にない', !world.STRATEGIC_SCENARIOS.some((sc) => sc.id === 'long_1935_battle_test'));
  const st = makeNavalEncounterState();
  check('構築状態は対米交戦状態', api.areFactionsAtWar('JP', 'US', st.eraYear, st.eraMonth)
    && globalThis.SolomonHistorical.isWarPair('JP', 'US', st) && !('declaredWars' in st));
  const enc0 = tt.detectEncounters(st);
  check('開始直後に日米複数部隊が1戦闘にまとまる',
    enc0.length === 1 && enc0[0].fleetIds.length >= 6 && enc0[0].baseIds.includes('saipan'),
    enc0.map((e) => `${e.battleName}:${e.fleetIds.length} bases=${e.baseIds.join(',')}`).join(' / '));
  const res = api.processStrategicTurn(st);
  globalThis.SolomonStrategicAI.processStrategicAITurn(st, []);
  check('3日進めると指揮/委任選択待ちになる',
    (res.pendingEncounters || []).length >= 1 && res.pendingEncounters[0].involvesPlayer
    && st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon)),
    `pending=${(res.pendingEncounters || []).length}`);
  const restoredBt = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  check('セーブ往復でシナリオと選択待ちが保持される',
    restoredBt.scenarioId === 'long_1935_01_01' && (restoredBt.pendingEncounters || []).length >= 1);
  const legacySave = JSON.parse(api.exportStrategicSaveData(st));
  legacySave.scenarioId = 'long_1935_battle_test';
  const restoredLegacy = api.importStrategicSaveData(JSON.stringify(legacySave));
  check('破棄済みシナリオの旧セーブは通常ロングとして読み込める',
    restoredLegacy.scenarioId === 'long_1935_01_01' && restoredLegacy.bases.length > 0 && restoredLegacy.fleets.length > 0);
  const tacHandoff = tt.extractEncounter(st, enc0[0]);
  check('指揮経路へ宣戦・外交状態が引き継がれる',
    globalThis.SolomonHistorical.isWarPair('JP', 'US', tacHandoff) && Boolean(tacHandoff.historical)
    && !('declaredWars' in tacHandoff) && !('diplomacy' in tacHandoff)
    && api.areFactionsAtWar('JP', 'US', tacHandoff.eraYear, tacHandoff.eraMonth));
  check('仏印の陣営名が表示される', api.ownerLabel('FR') === '仏印軍', api.ownerLabel('FR'));
  const soNorm = globalThis.SolomonAirStandingOrders.normalizeOrder({ mission: 'airDefense' });
  check('常設命令の開き角がNaNにならない', Number.isFinite(soNorm.spreadDeg), String(soNorm.spreadDeg));
  const normal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('通常1935年開始は平時で海戦検出なし',
    !globalThis.SolomonHistorical.isWarPair('JP', 'US', normal) && tt.detectEncounters(normal).length === 0);
}

// 監査修正の回帰（負経度・委任/指揮ループ・時刻換算・書き戻し・報告・未解決海戦）
{
  const tt = globalThis.SolomonTacticalTransition, so = globalThis.SolomonAirStandingOrders;
  const smap = globalThis.SolomonMap;
  // 1. 負経度（真珠湾）と日付変更線跨ぎの陸地判定
  smap.setTacticalArea(21.35, -157.95);
  check('真珠湾中心で陸地判定できる', Boolean(smap.isPointOnLand(21.5, -158.0, [])) && !smap.isPointOnLand(20.5, -157.0, []),
    `land=${smap.isPointOnLand(21.5, -158.0, [])} sea=${smap.isPointOnLand(20.5, -157.0, [])}`);
  check('真珠湾で進路の陸地接触を検出できる',
    smap.checkRouteLandCollision([[21.5, -158.4], [21.5, -157.6]], []).hasCollision);
  // 海岸線データはゲーム範囲＋余白（北61°まで）で切り出すため、日付変更線の
  // 両岸判定は範囲内のフィジー（東経側）／トンガ（西経側）で確認する（2026-12-22）
  smap.setTacticalArea(-19, 179);
  check('日付変更線跨ぎで両岸の陸地判定ができる',
    Boolean(smap.isPointOnLand(-17.8, 178.4, [])) && Boolean(smap.isPointOnLand(-21.14, -175.2, [])) && !smap.isPointOnLand(-25, -175, []));
  check('経度ラベルが西経表示になる', fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8').includes("'W'"));

  // 8. 未解決海戦はターン進行で消えない
  const stPending = makeNavalEncounterState();
  api.processStrategicTurn(stPending);
  const pendingId = stPending.pendingEncounters[0]?.id;
  api.processStrategicTurn(stPending);
  check('未解決海戦がターン進行後も保持される',
    stPending.pendingEncounters.length >= 1 && stPending.pendingEncounters.some((e) => e.id === pendingId),
    `pending=${stPending.pendingEncounters.length}`);

  // 2/3/4. 委任ループの常設命令・兵装転換・索敵と時刻換算
  const st = makeNavalEncounterState();
  api.processStrategicTurn(st);
  const enc = st.pendingEncounters[0];
  const saipan = st.bases.find((b) => b.id === 'saipan');
  so.setStandingOrder(saipan, { mission: 'recon', bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 2, maxLossPct: 0 });
  saipan.airStandingOrder.cooldownUntilHour = st.currentTurn * 72 + 10;
  saipan.aiLastReconTurn = st.currentTurn * 72 + 3;
  const jpFleet = st.fleets.find((f) => enc.fleetIds.includes(f.id) && f.owner === 'JP');
  jpFleet.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 2, capRatio: 0.5 };
  jpFleet.intel = jpFleet.intel || {};
  jpFleet.intel.US = { ...(jpFleet.intel.US || {}), lastTurn: st.currentTurn * 72 + 5 };
  const tac = tt.extractEncounter(st, enc);
  const tacSaipan = tac.bases.find((b) => b.id === 'saipan');
  check('抽出時に常設命令・AI時刻が戦術時刻へ換算される',
    tacSaipan.airStandingOrder.cooldownUntilHour === 10 && tacSaipan.aiLastReconTurn === 3
    && tac.fleets.find((f) => f.id === jpFleet.id).intel.US.lastTurn === 5,
    `cooldown=${tacSaipan.airStandingOrder.cooldownUntilHour} ai=${tacSaipan.aiLastReconTurn}`);
  const del = tt.resolveDelegated(st, enc);
  const saipanAfter = st.bases.find((b) => b.id === 'saipan');
  check('委任解決で常設命令が実行される', (saipanAfter.airStandingOrder?.stats?.sorties || 0) >= 1,
    JSON.stringify(saipanAfter.airStandingOrder?.stats));
  check('委任解決で兵装転換が進む', (st.fleets.find((f) => f.id === jpFleet.id)?.ordnanceState?.rearmTurnsLeft || 0) === 0);
  check('書き戻し時に常設命令時刻が戦略時刻へ逆換算される',
    saipanAfter.airStandingOrder.cooldownUntilHour === st.currentTurn * 72 + 10,
    `cooldown=${saipanAfter.airStandingOrder.cooldownUntilHour} turn=${st.currentTurn}`);
  check('委任解決で作戦報告と艦隊状態が壊れていない',
    del.ok && st.fleets.every((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon)));

  // 空母航空戦是正（2027-01-01）: 委任解決のAI判断の先手は時間ごとに
  // 交替し、敵AIが毎時先行しない。
  const stAlt = makeNavalEncounterState();
  api.processStrategicTurn(stAlt);
  const encAlt = stAlt.pendingEncounters[0];
  const aiCallOrder = [];
  const savedRunEnemyAI = api.runEnemyAI;
  api.runEnemyAI = (tacState, infoArg, opts) => {
    aiCallOrder.push(opts?.delegatedOwners ? 'own' : 'enemy');
    return { logs: [] };
  };
  try {
    tt.resolveDelegated(stAlt, encAlt);
  } finally {
    api.runEnemyAI = savedRunEnemyAI;
  }
  check('委任解決: AI判断の先手が時間ごとに交替する',
    aiCallOrder.slice(0, 6).join(',') === 'enemy,own,own,enemy,enemy,own',
    aiCallOrder.slice(0, 6).join(','));

  // 3/7. 指揮画面の配線（静的確認）
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const tacticalAppSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  check('指揮画面ターン進行に常設命令が配線されている',
    tacticalAppSrc.includes('processStandingOrdersHour') && tacticalAppSrc.includes('reconcileStandingFlights'));
  const airPanelSrc = fs.readFileSync(path.join(root, 'ui/air-panel.js'), 'utf8');
  check('指揮画面索敵UIが8線・二段索敵・夜間索敵ドクトリンに追随する',
    airPanelSrc.includes('[1, 2, 3, 4, 5, 6, 7, 8]') && airPanelSrc.includes('data-rc-twostage')
    && tacticalAppSrc.includes('reconCap.nightRecon') && tacticalAppSrc.includes('SolomonAirPanel'));
  check('指揮画面が戦略系モジュールを読み込まない',
    !['strategic-economy', 'strategic-stockpile', 'strategic-trade', 'strategic-transport']
      .some((f) => indexHtml.includes(`game/${f}.js`)));

  // 5/6. 書き戻し拡張と作戦報告の突き合わせ
  const st2 = makeNavalEncounterState();
  api.processStrategicTurn(st2);
  const enc2 = st2.pendingEncounters[0];
  const tac2 = tt.extractEncounter(st2, enc2);
  const tacJp = tac2.fleets.find((f) => f.owner === 'JP');
  tacJp.radioSilence = false; tacJp.formation = 'ring'; tacJp.stance = 'aggressive';
  tacJp.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.25 };
  // 艦隊分離を模す: 1隻を新艦隊へ移しても沈没誤判定にならない
  // 沈没艦だけの分遣隊は戦略側へ引き継がれない（正しい挙動）ため、無傷艦を選ぶ
  const movedIdx = tacJp.ships.findIndex((sh) => !sh.sunk);
  const movedShip = tacJp.ships.splice(movedIdx, 1)[0];
  tac2.fleets.push({ ...JSON.parse(JSON.stringify(tacJp)), id: 'split_test_fleet', short: '分遣隊', ships: [movedShip] });
  // 離脱艦隊は目標基地へ入港する
  const tacUs = tac2.fleets.find((f) => f.owner === 'US');
  tac2.fleets = tac2.fleets.filter((f) => f.id !== tacUs.id);
  tac2.withdrawnFleets = [{ ...tacUs, withdrawnTargetBaseId: 'wake', withdrawnZoneId: 'dyn_exit_us' }];
  const tacSaipan2 = tac2.bases.find((b) => b.id === 'saipan');
  tacSaipan2.ammo = 123; tacSaipan2.avgas = 45;
  tacSaipan2.groundUnits = [{ id: 'g1', name: '守備隊', owner: 'JP', category: 'infantry', manpower: 777, orgPct: 90, equipment: {} }];
  const airBefore = Object.values(tacSaipan2.airUnits || {}).reduce((a, c) => a + c, 0);
  const anyAirKey = Object.keys(tacSaipan2.airUnits || {})[0] || 'a6m2_zero';
  tac2.airFlights = [{ id: 'fl_test', owner: 'JP', mission: 'recon', status: 'returning', originType: 'base', originId: 'saipan',
    lat: tacSaipan2.lat, lon: tacSaipan2.lon, squadrons: { [anyAirKey]: 3 } }];
  const report2 = tt.buildBattleReport(enc2, tac2.beforeSnapshot, tac2, [], null);
  check('艦隊分離で沈没誤判定にならない',
    !report2.shipRows.some((r) => r.name === movedShip.name && r.verdict === '沈没'),
    JSON.stringify(report2.shipRows.filter((r) => r.verdict === '沈没').map((r) => r.name)));
  tt.applyOutcome(st2, tac2);
  const usAfter = st2.fleets.find((f) => f.id === tacUs.id);
  const jpAfter = st2.fleets.find((f) => f.id === tacJp.id);
  const saipanAfter2 = st2.bases.find((b) => b.id === 'saipan');
  const guamAfter = st2.bases.find((b) => b.id === 'wake');
  check('離脱艦隊が目標基地へ入港する', usAfter?.dockedBaseId === 'wake'
    && Math.abs(usAfter.lat - guamAfter.lat) < 0.001, JSON.stringify(usAfter?.dockedBaseId));
  check('艦隊の兵装・無線・陣形が書き戻される',
    jpAfter.radioSilence === false && jpAfter.formation === 'ring' && jpAfter.stance === 'aggressive'
    && jpAfter.ordnanceState?.mode === 'bomb' && jpAfter.ordnanceState?.capRatio === 0.25);
  check('基地の弾薬・航燃・地上部隊が書き戻される',
    saipanAfter2.ammo === 123 && saipanAfter2.avgas === 45
    && saipanAfter2.groundUnits.some((u) => u.manpower === 777));
  check('飛行中の機体が母基地へ帰還する',
    Object.values(saipanAfter2.airUnits || {}).reduce((a, c) => a + c, 0) === airBefore + 3);
  check('分離艦隊が戦略側へ引き継がれる', st2.fleets.some((f) => f.id === 'split_test_fleet'));

  // 11. デッドコード削除の確認
  const allSrc = loadOrder.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  check('デッドコードが削除されている',
    !allSrc.includes('findNearbyCarrierSub') && !allSrc.includes('isDynamicArea') && !allSrc.includes('enc_legacy'));
}


console.log('[3] 240ターン進行');
let error = null;
try {
  for (let i = 0; i < 240; i++) {
    api.processStrategicTurn(state);
    const aiLogs = [];
    globalThis.SolomonStrategicAI.processStrategicAITurn(state, aiLogs);
  }
} catch (e) { error = e; }
check('240ターン例外なし', !error, error ? error.stack : '');
const byOwner = {};
for (const f of state.fleets) byOwner[f.owner] = (byOwner[f.owner] || 0) + 1;
console.log('  艦隊数:', Object.entries(byOwner).map(([k, v]) => `${k}:${v}`).join(' '));
check('AI艦隊が増殖していない（各陣営30部隊以下）',
  Object.entries(byOwner).every(([owner, n]) => owner === 'JP' || n <= 30),
  JSON.stringify(byOwner));
let neg = 0, nan = 0;
for (const b of state.bases) {
  for (const k of ['crudeOil', 'heavyOil', 'diesel', 'avgas', 'ironOre', 'iron', 'bauxite', 'aluminum', 'cement', 'ammo', 'food', 'water']) {
    if (typeof b[k] === 'number') { if (b[k] < 0) neg++; if (!Number.isFinite(b[k])) nan++; }
  }
}
check('資源が負数/NaNになっていない', neg === 0 && nan === 0, `neg=${neg} nan=${nan}`);

console.log('[4] セーブ往復');
const raw = api.exportStrategicSaveData(state);
const restored = api.importStrategicSaveData(raw);
check('セーブ往復でターン/拠点/艦隊が一致',
  restored.currentTurn === state.currentTurn && restored.bases.length === state.bases.length && restored.fleets.length === state.fleets.length);
console.log(`  セーブサイズ: ${(raw.length / 1024).toFixed(0)}KB / Turn ${state.currentTurn} (${state.eraYear}/${state.eraMonth})`);


// 監査回帰: HTML内JS・版数・確認ダイアログ・数値異常
{
  const htmlFiles = ['strategic.html', 'index.html'];
  const versions = new Set();
  let inlineOk = true, inlineDetail = '';
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    for (const m of html.matchAll(/\?v=([A-Za-z0-9-]+)/g)) versions.add(m[1]);
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      try { new vm.Script(m[1], { filename: file }); }
      catch (e) { inlineOk = false; inlineDetail = `${file}: ${e.message}`; }
    }
  }
  check('HTML内インラインJSの構文が正しい', inlineOk, inlineDetail);
  check('アセットのバージョンクエリが統一されている', versions.size === 1, [...versions].join(','));
  const common = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
  check('確認ダイアログが自動承認しない', common.includes('confirmDialog') && !common.includes('global.confirm = function(msg){ return true; }'));

  const ground = globalThis.SolomonGround;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const target = st.bases.find((b) => b.id === 'beiping');
  target.battleTerrain = 'plain'; target.fortLevel = 5; target.fortIntegrity = 0; target.minefields = 0;
  target.heavyOil = target.diesel = target.avgas = 1000; target.fuel = 3000; target.ammo = -1000;
  target.groundBattle = { active: true, attackerSide: 'DE', defenderSide: 'CN', breakthrough: NaN };
  const jpArty = { id: 'audit_arty', name: '監査砲兵隊', owner: 'JP', category: 'artillery', manpower: 1000, orgPct: NaN, equipment: { type38_75mm: 12 } };
  const cnInf = { id: 'audit_cn', name: '監査歩兵隊', owner: 'CN', category: 'infantry', manpower: 3000, orgPct: 100, equipment: { type92_hmg: 6 } };
  ground.setOperationOrder(jpArty, 'bombard');
  target.groundUnits = [jpArty, cnInf];
  const res = ground.resolveBaseGroundBattle(target, st, 'JP', 72);
  check('NaN・負数・攻撃側交代でも戦闘計算が壊れない',
    Number.isFinite(res.report.breakthroughAfter) && target.fuel === target.heavyOil + target.diesel + target.avgas && target.fortLevel === 5,
    `bt=${res.report.breakthroughAfter} fuel=${target.fuel}/${target.heavyOil + target.diesel + target.avgas} fort=${target.fortLevel}`);

  const splitBase = { owner: 'JP', groundUnits: [{ id: 'audit_split', name: '監査師団', owner: 'JP', category: 'infantry', manpower: 6000, orgPct: 100, operationOrder: 'defense', reserve: true, equipment: { type92_hmg: 12, type38_75mm: 12, type94_truck: 20 } }] };
  ground.splitUnitByBranch(splitBase, 'audit_split');
  check('兵科分割で予備指定が砲兵・輜重へ残らない',
    splitBase.groundUnits.filter((u) => u.reserve).every((u) => ground.getUnitBranchProfile(u).isScreenBranch && u.operationOrder === 'defense'),
    splitBase.groundUnits.map((u) => `${u.name}:${u.operationOrder}:${u.reserve}`).join('・'));
}


console.log('[4.5] 整合性チェック（参照ID・読み込みリスト・禁止API）');
{
  const baseIds = new Set(state.bases.map((b) => b.id));
  const hist = globalThis.SolomonHistorical;
  const badRail = hist.allRailwayDefs(state).filter((d) => !baseIds.has(d.from) || !baseIds.has(d.to));
  check('鉄道路線の両端拠点が実在する', badRail.length === 0, badRail.map((d) => d.id).join(','));
  const badNew = hist.NEW_LINE_CANDIDATES.filter((d) => !baseIds.has(d.from) || !baseIds.has(d.to));
  check('新線候補の両端拠点が実在する', badNew.length === 0, badNew.map((d) => d.name).join(','));
  check('炭鉱拠点が20か所以上ある', state.bases.filter((b) => (b.industry?.coalMine || 0) > 0).length >= 20,
    String(state.bases.filter((b) => (b.industry?.coalMine || 0) > 0).length));
  check('支援兵科テンプレートが5種そろう', ['engineer','recon','signals','medical','security'].every((k) => hist.SUPPORT_TEMPLATES[k]));
  // 読み込みリストの一致: 両HTMLの script src と loadOrder
  const htmlScripts = (f) => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/<script src="([^"?]+)/g)].map((m) => m[1].replace(/^\.\//, '')).filter((x) => x.endsWith('.js'));
  const a = htmlScripts('strategic.html'), b = htmlScripts('index.html');
  // 遅延読込束（2026-12-24スリム化、真珠湾束は2027-01-01追加）: 図鑑・wiki束と
  // 真珠湾束は両画面とも起動時に読まず、艦影・識別図譜束は戦略画面だけ遅延する
  // （戦術画面は読込済み）。一覧は ui/common.js LAZY_BUNDLES から導出し、
  // 束と起動時scriptのどちらかだけ更新した漏れを下の一致チェックで検出する。
  const lazyAll = [...new Set(Object.values(globalThis.SolomonCommonUI.LAZY_BUNDLES)
    .flat().map(([file]) => file))];
  check('ショート画面の読み込みが戦略画面の部分集合である（戦略側遅延束を除く）',
    b.every((x) => a.includes(x) || x === 'map/solomon-map.js' || x === 'ui/tactical-app.js'
      || x === 'ui/ship-parametric-art.js' || x === 'ui/tactical-modals.js'),
    b.filter((x) => !a.includes(x)).join(','));
  check('スモークテストが戦略画面の全モジュールを読み込む（app本体はuiセクションで実行）', a.filter((x) => x !== 'ui/strategic-app.js').every((x) => loadOrder.includes(x)),
    loadOrder.filter((x) => !a.includes(x)).concat(a.filter((x) => !loadOrder.includes(x))).join(','));
  check('読み込みリストに重複がなく順序も一致する（遅延束は起動時リスト外）',
    new Set(a).size === a.length && new Set(b).size === b.length && new Set(loadOrder).size === loadOrder.length
    && JSON.stringify(a.filter((x) => x !== 'ui/strategic-app.js'))
      === JSON.stringify(loadOrder.filter((x) => x !== 'map/solomon-map.js' && !lazyAll.includes(x)))
    && JSON.stringify(b.filter((x) => x !== 'ui/tactical-app.js')) === JSON.stringify(loadOrder.filter((x) => b.includes(x))));
  // 禁止API: シード付き乱数とゲーム内ダイアログを使う
  const offenders = [];
  for (const f of [...loadOrder, 'ui/strategic-app.js', 'ui/tactical-app.js', 'strategic.html', 'index.html']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    if (/Math\.random\s*\(/.test(src.split('\n').filter((l) => !l.includes('rngRandom')).join('\n'))) offenders.push(`${f}:Math.random`);
    if (/(^|[^.\w])(alert|confirm|prompt)\s*\(/.test(src.replace(/\/\/.*$/gm, ''))) offenders.push(`${f}:dialog`);
    if (/window\.(alert|confirm|prompt)\s*\(/.test(src)) offenders.push(`${f}:window-dialog`);
  }
  check('Math.random・標準ダイアログの直接使用がない', offenders.length === 0, offenders.join(','));
  check('モジュール読み込みで同名APIが上書きされない', apiOverwrites.length === 0, apiOverwrites.join(','));
  // 同一ファイル内の同名関数宣言（後勝ちで静かに上書きされる）を検出
  const dupFns = [];
  for (const f of loadOrder) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const names = [...src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
    const seen = new Set();
    for (const n of names) { if (seen.has(n)) dupFns.push(`${f}:${n}`); seen.add(n); }
  }
  check('同一ファイル内に同名関数宣言がない', dupFns.length === 0, dupFns.join(','));
  // 航空パネル共通化（戦略/戦術）: 両variantで索敵・攻撃・直掩の操作要素が描画される
  {
    const airPanel = globalThis.SolomonAirPanel, airApi = globalThis.SolomonAircraft;
    const base = state.bases.find((b) => b.owner === 'JP' && (b.airbaseLv || 0) > 0 && Object.values(b.airUnits || {}).some((c) => c > 0));
    for (const variant of ['strategic', 'tactical']) {
      const rp = { bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, twoStage: false };
      const recon = airPanel.buildReconHtml({ api, airApi, sourceType: 'base', unit: base, reconParams: rp, factions: state.factions, variant });
      check(`航空パネル(${variant})扇形索敵が描画される`, recon.html.includes('扇形索敵指令') && recon.html.includes('data-rc-lines') && recon.html.includes('索敵隊発進'));
      const so = { waveType: 'standard', bombType: 'gp', baseTargetMode: 'airfield' };
      const strike = airPanel.buildStrikeHtml({ api, airApi, sourceType: 'base', unit: base, strikeOrdnance: so, factions: state.factions, variant, getFactionOf: (o) => state.factions[o] });
      check(`航空パネル(${variant})攻撃発進が描画される`, strike.html.includes('data-base-strike-mode') && (strike.html.includes('攻撃発進指令') || strike.html.includes('戦闘機銃撃指令')));
      const capHtml = airPanel.buildCapHtml({ airApi, sourceType: 'base', unit: base, attrName: 'data-x-cap', variant });
      check(`航空パネル(${variant})直掩配分が描画される`, capHtml.includes('data-x-cap'), capHtml.slice(0, 80));
    }
    // 地図ヘルパー共通化: 両profileで海岸線展開が決定的に一致し、ラベル配置が余白で弾かれる
    const mh = globalThis.SolomonMapHelpers;
    const poly = [[0, 140], [1, 141], [2, 140], [1, 139]];
    for (const profile of ['solomon', 'strategic']) {
      const e1 = mh.expandCoastPolygon(poly, 7, 'rias', profile, (lon) => lon);
      const e2 = mh.expandCoastPolygon(poly, 7, 'rias', profile, (lon) => lon);
      check(`地図ヘルパー(${profile})海岸線展開が決定的`, e1.coords.length > poly.length && JSON.stringify(e1.coords) === JSON.stringify(e2.coords) && !!e1.bbox);
    }
    const ctxStub = { font: '', measureText: (t) => ({ width: t.length * 6 }), fillRect() {}, strokeRect() {}, fillText() {} };
    const bounds = { left: 28, right: 10, top: 36, bottom: 22, cornerRight: 54, cornerBottom: 128 };
    const occ = [];
    check('地図ヘルパーラベル配置と余白判定', !!mh.tryPlaceLabel(ctxStub, 'テスト', 100, 100, '9px sans-serif', 400, 400, occ, 12, 2, 9, bounds)
      && mh.tryPlaceLabel(ctxStub, 'テスト', 100, 100, '9px sans-serif', 400, 400, occ, 12, 2, 9, bounds) === null
      && mh.tryPlaceLabel(ctxStub, 'テスト', 5, 100, '9px sans-serif', 400, 400, [], 12, 2, 9, bounds) === null);
  }
}

console.log('[5] UI描画チェック');
try {
  const fakeEl = () => ({ innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => fakeEl(), querySelectorAll: () => [], addEventListener: () => {}, appendChild: () => {}, setAttribute: () => {}, focus: () => {} });
  const els = {};
  global.document.getElementById = (id) => (els[id] = els[id] || fakeEl());
  global.document.querySelector = () => fakeEl();
  global.document.querySelectorAll = () => [];
  const ui = globalThis.SolomonTacticalUI;
  if (ui && ui.renderCatalogModal) ui.renderCatalogModal(state);
  check('識別図譜が描画できる', (els['catalog-body']?.innerHTML || '').length > 200
    && (els['catalog-body']?.innerHTML || '').includes('data-cat-side'),
    (els['catalog-body']?.innerHTML || '').slice(0, 120));
  // 艦影: 全艦級が例外なく描画でき、艦級ごとに形状が異なる（未知艦級はフォールバック）
  const silUi = globalThis.SolomonTacticalUI, silClasses = globalThis.SolomonShips.SHIP_CLASSES;
  const silSvgs = Object.entries(silClasses).map(([ck, sc]) => silUi.buildSideSilhouetteOnly(sc.role === 'CS' ? 'cs' : sc.layout, ck));
  check('艦影が全艦級で描画でき艦級ごとに描き分けられる',
    silSvgs.every((svg) => svg.startsWith('<svg') && !svg.includes('NaN'))
    && new Set(silSvgs).size === silSvgs.length
    && silUi.buildSideSilhouetteOnly('unknown_layout', 'unknown_class').startsWith('<svg')
    && silUi.silhouetteLayoutFor('aux', 't2_tanker_ao') === 'tanker'
    && silUi.silhouetteLayoutFor('aux', 'tp_transport') === 'transport',
    `艦級${silSvgs.length}件・一意${new Set(silSvgs).size}件`);
  // 艦影パラメータ駆動: 全艦級を艦級データから同期描画する（画像・遅延読み込みなし）。
  // 鳳翔・高雄型の考証要点がパラメータに反映され、旧ドット絵経路は残っていないこと。
  check('艦影パラメータ駆動・鳳翔高雄の考証・旧ドット絵経路なし', (() => {
    const art = globalThis.SolomonShipParametricArt || {};
    const hosho = art.deriveParams('cvl', 'hosho_cv', silClasses.hosho_cv);
    const takao = art.deriveParams('ca', 'takao_ca', silClasses.takao_ca);
    const hoshoArt = silUi.buildShipCatalogArt('cvl', 'hosho_cv', '鳳翔型軽空母');
    const takaoArt = silUi.buildShipCatalogArt('ca', 'takao_ca', '高雄型重巡');
    const escapedArt = silUi.buildShipCatalogArt('cvl', 'hosho_cv', 'x" onerror="y');
    const htmlText = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8')
      + fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const noLegacyArt = !htmlText.includes('ship-pixel-art') && !htmlText.includes('ship-art/')
      && !loadOrder.some((f) => f.includes('ship-pixel') || f.includes('ship-art/'))
      && !fs.existsSync(path.join(root, 'ui/ship-pixel-art.js'))
      && !fs.existsSync(path.join(root, 'ui/ship-art'));
    return hosho.bridge === 'underdeck' && hosho.funnels === 3 && hosho.funnelStyle === 'folded'
      && hosho.masts === 1 && JSON.stringify(hosho.casemates) === '[2,2]'
      && takao.turrets[0] === 3 && takao.turrets[1] === 2 && takao.turretTotal === 5
      && JSON.stringify(takao.heights) === '[[0,1,0],[1,0]]'
      && takao.funnels === 2 && takao.funnelWidths[0] > takao.funnelWidths[1]
      && takao.bridge === 'castle'
      && hoshoArt.includes('data-ship-art="parametric"') && hoshoArt.includes('data-funnels="3"')
      && hoshoArt.includes('data-funnel-style="folded"') && hoshoArt.includes('data-bridge="underdeck"')
      && takaoArt.includes('data-turrets="5"') && takaoArt.includes('data-turrets-fore="3"')
      && takaoArt.includes('data-turrets-aft="2"')
      && !hoshoArt.includes('data:image/') && !takaoArt.includes('data:image/')
      && escapedArt.includes('&quot;') && !escapedArt.includes('onerror="y"')
      && (art.overrideKeys || []).length === Object.keys(silClasses).length
      && (art.overrideKeys || []).every((k) => !!silClasses[k])
      && (() => { const d = (k) => art.deriveParams(silClasses[k].layout, k, silClasses[k]);
        const nelson = d('uk_nelson_bb'), kgv = d('uk_king_george_v_bb'), richelieu = d('richelieu_bb');
        const penn = d('pennsylvania_bb'), brooklyn = d('brooklyn_cl'), clemson = d('clemson_dd');
        const hermes = d('uk_hermes_cv'), bearn = d('bearn_cv'), county = d('uk_county_kent_ca');
        return JSON.stringify(nelson.turrets) === '[3,0]' && nelson.funnels === 2
          && JSON.stringify(kgv.turrets) === '[2,1]' && kgv.barrels === 4
          && JSON.stringify(richelieu.turrets) === '[2,0]' && richelieu.funnels === 1 && richelieu.barrels === 4
          && JSON.stringify(penn.turrets) === '[2,2]' && JSON.stringify(county.turrets) === '[2,2]'
          && JSON.stringify(brooklyn.turrets) === '[3,2]' && brooklyn.funnels === 2
          && clemson.funnels === 4 && hermes.bridge === 'island' && hermes.funnels === 1
          && bearn.kind === 'carrier' && bearn.bridge === 'island'; })()
      && noLegacyArt
      && silUi.buildShipCatalogArt('unknown_layout', 'unknown_class').startsWith('<svg');
  })(), JSON.stringify((globalThis.SolomonShipParametricArt || {}).overrideKeys || []));
  check('艦影歴史考証・長門加賀と識別点一致', (() => {
    const art = globalThis.SolomonShipParametricArt;
    const d = (k) => art.deriveParams(silClasses[k].layout, k, silClasses[k]);
    const nagato = d('nagato_bb'), kaga = d('kaga_cv'), akagi = d('akagi_cv');
    const nagatoArt = silUi.buildShipCatalogArt('bb', 'nagato_bb', '長門型戦艦');
    const kagaArt = silUi.buildShipCatalogArt('cv', 'kaga_cv', '加賀型正規空母（近代化改装後）');
    // 全艦級: 日本空母は甲板上煙突なし（side/island/underdeck/folded）、電探は国別実用化年以降のみ
    const jpCvOk = Object.entries(silClasses).filter(([, sc]) => sc.owner === 'JP' && sc.role === 'CV')
      .every(([k, sc]) => { const p = art.deriveParams(sc.layout, k, sc);
        return ['side', 'island', 'folded'].includes(p.funnelStyle); });
    // 電探は陣営×艦種別の実用化年以降のみ（掲載年で判定）
    const radarOk = Object.entries(silClasses).every(([k, sc]) => {
      const p = art.deriveParams(sc.layout, k, sc);
      return !p.radar || (p.radarFromYear != null && p.year >= p.radarFromYear); });
    return nagato.funnels === 2 && nagato.funnelStyle === 'straight' && nagato.bridge === 'pagoda'
      && JSON.stringify(nagato.turrets) === '[2,2]' && nagato.calibre === 41 && nagato.barrels === 2
      && nagatoArt.includes('data-funnels="2"') && nagatoArt.includes('data-bridge="pagoda"')
      && kaga.bridge === 'island' && kaga.islandX >= 0.6 && kaga.islandW <= 32
      && kaga.funnels === 1 && kaga.funnelStyle === 'side'
      && kagaArt.includes('data-part="side-funnel"') && !kagaArt.includes('data-part="deck-funnel"')
      && kagaArt.includes('data-island-x="0.63"')
      && akagi.funnelStyle === 'side' && jpCvOk && radarOk
      && d('yamato_bb').funnels === 1 && d('super_yamato_bb').funnels === 1
      && JSON.stringify(d('ise_hybrid_bb').turrets) === '[2,0]' && d('ise_hybrid_bb').midTurrets === 2 && d('ise_hybrid_bb').turretTotal === 4
      && JSON.stringify(d('montana_bb').turrets) === '[2,2]'
      && d('arkansas_bb').turretTotal === 6 && d('kuma_cl').turretTotal === 5
      && d('shiratsuyu_dd').turretTotal === 3 && d('nevada_bb').turretTotal === 4
      && silClasses.ise_hybrid_bb.armament.main.includes('×4基(8門)')
      && silClasses.ise_hybrid_bb.gunPower === Math.round(silClasses.ise_bb.gunPower * 8 / 12)
      && silClasses.ise_hybrid_bb.airCap === 22 && silClasses.ise_hybrid_bb.aa > silClasses.ise_bb.aa
      && !JSON.stringify(silClasses.ise_hybrid_bb.weaponLabels).includes('5番')
      && JSON.stringify(d('mogami_aviation_ca').turrets) === '[3,0]'
      && JSON.stringify(d('maya_aa_ca').turrets) === '[2,2]'
      && JSON.stringify(d('kirov_ca').turrets) === '[2,1]' && d('ninghai_cl').funnels === 1
      && !fs.readFileSync(path.join(root, 'data/strategic-world.js'), 'utf8').includes("mkShip('ラングレー', 'hosho_cv'");
  })(), '');
  check('艦艇詳細の火災表現が火災発生中のみ差し替わり識別図譜は通常絵のみ', (() => {
    const fireShip = { classKey: 'hosho_cv', parts: [{ fire: 1 }, { fire: 0 }] };
    const calmShip = { classKey: 'hosho_cv', parts: [{ fire: 0 }] };
    const fireArt = silUi.buildShipDetailArt('cvl', fireShip, '鳳翔型軽空母');
    const calmArt = silUi.buildShipDetailArt('cvl', calmShip, '鳳翔型軽空母');
    const catalogArt = silUi.buildShipCatalogArt('cvl', 'hosho_cv', '鳳翔型軽空母');
    const takaoFire = silUi.buildShipDetailArt('ca', { classKey: 'takao_ca', parts: [{ fire: 2 }] }, '高雄型重巡');
    return silUi.isShipOnFire(fireShip) && !silUi.isShipOnFire(calmShip)
      && !silUi.isShipOnFire({ classKey: 'hosho_cv', parts: [] })
      && fireArt.includes('data-fire="1"') && fireArt.includes('data-ship-fire-overlay="1"')
      && fireArt.includes('火災発生中')
      && calmArt.includes('data-fire="0"') && !calmArt.includes('data-ship-fire-overlay')
      && catalogArt.includes('data-fire="0"') && !catalogArt.includes('data-ship-fire-overlay')
      && takaoFire.includes('data-fire="1"') && takaoFire.includes('data-turrets="5"')
      && silUi.buildShipListSvg('cvl', { listDeg: 5, remainingBuoyancy: 50, maxBuoyancy: 100 }, 'hosho_cv').includes('list-svg');
  })(), '');
  check('兵器イラスト: 艦艇詳細は火災あり・大破で火災絵、被弾のみは通常絵、識別図譜はSVG維持', (() => {
    const mkS = (hp, fire = 0) => ({ classKey: 'lsv_shinshumaru',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const calm = silUi.buildShipDetailArt('lsv', mkS(100), '陸軍特殊船 神州丸');
    const hit = silUi.buildShipDetailArt('lsv', mkS(85), '陸軍特殊船 神州丸');
    const burning = silUi.buildShipDetailArt('lsv', mkS(100, 1), '陸軍特殊船 神州丸');
    const heavy = silUi.buildShipDetailArt('lsv', mkS(40), '陸軍特殊船 神州丸');
    const catalog = silUi.buildShipCatalogArt('lsv', 'lsv_shinshumaru', '陸軍特殊船 神州丸');
    const unregistered = silUi.buildShipDetailArt('cvl',
      { classKey: 'hosho_cv', parts: [{ hp: 100, fire: 1 }] }, '鳳翔型軽空母');
    return calm.includes('src="assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && hit.includes('src="assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && burning.includes('src="assets/weapon-art/ship/lsv_shinshumaru_fire.svg?v=')
      && heavy.includes('src="assets/weapon-art/ship/lsv_shinshumaru_fire.svg?v=')
      && calm.includes('ship-detail-art-fallback')
      && !catalog.includes('<img') && catalog.includes('<svg')
      && !unregistered.includes('<img') && unregistered.includes('data-fire="1"')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1935_bb', parts: [{ hp: 100, fire: 0 }] }, '扶桑型戦艦（改装前）')
        .includes('src="assets/weapon-art/ship/fuso_1935_bb.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1935_bb', parts: [{ hp: 100, fire: 1 }] }, '扶桑型戦艦（改装前）')
        .includes('src="assets/weapon-art/ship/fuso_1935_bb_fire.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1935_bb',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '扶桑型戦艦（改装前）')
        .includes('src="assets/weapon-art/ship/fuso_1935_bb_fire.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_bb', parts: [{ hp: 100, fire: 0 }] }, '扶桑型戦艦（近代化改装後）')
        .includes('src="assets/weapon-art/ship/fuso_bb.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_bb', parts: [{ hp: 100, fire: 1 }] }, '扶桑型戦艦（近代化改装後）')
        .includes('src="assets/weapon-art/ship/fuso_bb_fire.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_bb',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '扶桑型戦艦（近代化改装後）')
        .includes('src="assets/weapon-art/ship/fuso_bb_fire.svg?v=')
      && !silUi.buildShipCatalogArt('bb', 'fuso_bb', '扶桑型戦艦（近代化改装後）').includes('<img')
      && !silUi.buildShipCatalogArt('bb', 'fuso_1944_bb', '扶桑型戦艦（対空強化）').includes('<img')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1944_bb', parts: [{ hp: 100, fire: 0 }] }, '扶桑型戦艦（対空強化）')
        .includes('src="assets/weapon-art/ship/fuso_1944_bb.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1944_bb', parts: [{ hp: 100, fire: 1 }] }, '扶桑型戦艦（対空強化）')
        .includes('src="assets/weapon-art/ship/fuso_1944_bb_fire.svg?v=')
      && silUi.buildShipDetailArt('bb', { classKey: 'fuso_1944_bb',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '扶桑型戦艦（対空強化）')
        .includes('src="assets/weapon-art/ship/fuso_1944_bb_fire.svg?v=')
      && !silUi.buildShipCatalogArt('bb', 'fuso_1935_bb', '扶桑型戦艦（改装前）').includes('<img')
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_3deck_cv', parts: [{ hp: 100, fire: 0 }] }, '赤城型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/akagi_3deck_cv.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_3deck_cv', parts: [{ hp: 100, fire: 1 }] }, '赤城型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/akagi_3deck_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_3deck_cv',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '赤城型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/akagi_3deck_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_cv', parts: [{ hp: 100, fire: 0 }] }, '赤城型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/akagi_cv.svg?v=')
      // 被弾のみ（stage 1）は通常絵のまま。イラスト注記は出さない
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_cv',
        parts: Array.from({ length: 10 }, () => ({ hp: 85, fire: 0, flood: 0 })) }, '赤城型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/akagi_cv.svg?v=')
      && !calm.includes('イラストは姿の一例です')
      && !calm.includes("c.classList.contains('enc-art-caption')")
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_cv', parts: [{ hp: 100, fire: 1 }] }, '赤城型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/akagi_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'akagi_cv',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '赤城型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/akagi_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'tp_aa_escort_ship', parts: [{ hp: 100, fire: 0 }] }, '防空基幹船（高角砲・機銃増備船）')
        .includes('src="assets/weapon-art/ship/tp_aa_escort_ship.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'tp_aa_escort_ship', parts: [{ hp: 100, fire: 1 }] }, '防空基幹船（高角砲・機銃増備船）')
        .includes('src="assets/weapon-art/ship/tp_aa_escort_ship_fire.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'tp_aa_escort_ship',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '防空基幹船（高角砲・機銃増備船）')
        .includes('src="assets/weapon-art/ship/tp_aa_escort_ship_fire.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'asahi_ar', parts: [{ hp: 100, fire: 0 }] }, '工作艦 朝日（旧式戦艦改造・追加建造不可）')
        .includes('src="assets/weapon-art/ship/asahi_ar.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'asahi_ar', parts: [{ hp: 100, fire: 1 }] }, '工作艦 朝日（旧式戦艦改造・追加建造不可）')
        .includes('src="assets/weapon-art/ship/asahi_ar_fire.svg?v=')
      && silUi.buildShipDetailArt('aux', { classKey: 'asahi_ar',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '工作艦 朝日（旧式戦艦改造・追加建造不可）')
        .includes('src="assets/weapon-art/ship/asahi_ar_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_3deck_cv', parts: [{ hp: 100, fire: 0 }] }, '加賀型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/kaga_3deck_cv.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_3deck_cv', parts: [{ hp: 100, fire: 1 }] }, '加賀型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/kaga_3deck_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_3deck_cv',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '加賀型空母（三段甲板時代）')
        .includes('src="assets/weapon-art/ship/kaga_3deck_cv_fire.svg?v=')
      // 改装後加賀は改装後の絵へ切替（三段甲板の絵が改装後へ出ない混同防止）
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_cv', parts: [{ hp: 100, fire: 0 }] }, '加賀型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/kaga_cv.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_cv', parts: [{ hp: 100, fire: 1 }] }, '加賀型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/kaga_cv_fire.svg?v=')
      && silUi.buildShipDetailArt('cv', { classKey: 'kaga_cv',
        parts: Array.from({ length: 10 }, () => ({ hp: 40, fire: 0, flood: 0 })) }, '加賀型正規空母（近代化改装後）')
        .includes('src="assets/weapon-art/ship/kaga_cv_fire.svg?v=')
      && !silUi.buildShipCatalogArt('cv', 'kaga_3deck_cv', '加賀型空母（三段甲板時代）').includes('<img')
      && !silUi.buildShipCatalogArt('cv', 'kaga_cv', '加賀型正規空母（近代化改装後）').includes('<img')
      && !silUi.buildShipCatalogArt('cv', 'akagi_3deck_cv', '赤城型空母（三段甲板時代）').includes('<img')
      && !silUi.buildShipCatalogArt('cv', 'akagi_cv', '赤城型正規空母（近代化改装後）').includes('<img')
      && !silUi.buildShipCatalogArt('aux', 'tp_aa_escort_ship', '防空基幹船（高角砲・機銃増備船）').includes('<img')
      // 被弾のみ（stage 1）は通常絵のまま（朝日でも赤城改装後と同条件）
      && silUi.buildShipDetailArt('aux', { classKey: 'asahi_ar',
        parts: Array.from({ length: 10 }, () => ({ hp: 85, fire: 0, flood: 0 })) }, '工作艦 朝日（旧式戦艦改造・追加建造不可）')
        .includes('src="assets/weapon-art/ship/asahi_ar.svg?v=')
      // 明石は未登録のまま現行SVG表示（朝日の絵が明石へ出ない混同防止）
      && !silUi.buildShipDetailArt('aux', { classKey: 'akashi_ar', parts: [{ hp: 100, fire: 0 }] }, '工作艦 明石（制式工作艦）').includes('<img')
      && silUi.buildShipCatalogArt('aux', 'asahi_ar', '工作艦 朝日（旧式戦艦改造・追加建造不可）').includes('<svg')
      && !silUi.buildShipCatalogArt('aux', 'asahi_ar', '工作艦 朝日（旧式戦艦改造・追加建造不可）').includes('<img')
      // 登録艦すべてで通常／被弾のみ／火災／大破の経路と寸法属性を汎用確認
      // （列挙式の個別ケース漏れ防止。加賀三段の被弾のみもここで踏む。
      // 火災絵のない登録艦＝潜水艦は火災・大破でも通常絵のまま）
      && Object.keys(globalThis.SolomonWeaponArtManifest.ship).every((key) => {
        const mk = (hp, fire = 0) => ({ classKey: key,
          parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
        const normal = silUi.buildShipDetailArt('cv', mk(100), key);
        const hitOnly = silUi.buildShipDetailArt('cv', mk(85), key);
        const burning = silUi.buildShipDetailArt('cv', mk(100, 1), key);
        const heavy = silUi.buildShipDetailArt('cv', mk(40), key);
        const hasFire = Boolean(globalThis.SolomonWeaponArtManifest.shipFire[key]);
        const fireOrNormal = hasFire
          ? `src="assets/weapon-art/ship/${key}_fire.svg?v=`
          : `src="assets/weapon-art/ship/${key}.svg?v=`;
        return normal.includes(`src="assets/weapon-art/ship/${key}.svg?v=`)
          && normal.includes('width="1280" height="480"')
          && hitOnly.includes(`src="assets/weapon-art/ship/${key}.svg?v=`)
          && burning.includes(fireOrNormal)
          && heavy.includes(fireOrNormal);
      })
      // 識別図譜SVG: 加賀は排煙路で描き分け、赤城には排煙路を付けない
      && silUi.buildShipCatalogArt('cv', 'kaga_3deck_cv', '加賀型空母（三段甲板時代）')
        .includes('data-part="exhaust-duct"')
      && !silUi.buildShipCatalogArt('cv', 'akagi_3deck_cv', '赤城型空母（三段甲板時代）')
        .includes('data-part="exhaust-duct"');
  })(), '');
  check('兵器イラスト: 潜水艦は潜航中（港外）だけ潜行絵、火災・大破でも状態の絵＋バッジ', (() => {
    const mkL = (hp, fire = 0) => ({ classKey: 'l_type_ss',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const art = (ship, opts) => silUi.buildShipDetailArt('ss', ship, 'L型潜水艦', null, opts);
    const surface = art(mkL(100), { subDepth: 'surface' });
    const periscope = art(mkL(100), { subDepth: 'periscope' });
    const deep = art(mkL(100), { subDepth: 'deep' });
    const docked = art(mkL(100), { subDepth: 'periscope', dockedBaseId: 'yokosuka' });
    const noDepth = art(mkL(100), {});
    const burningSub = art(mkL(100, 1), { subDepth: 'periscope' });
    const heavySub = art(mkL(40), { subDepth: 'deep' });
    const burningSurface = art(mkL(100, 1), { subDepth: 'surface' });
    // 非潜水艦に深度を渡しても潜行絵にならない（火災絵の優先も維持）
    const tankerDeep = silUi.buildShipDetailArt('tanker',
      { classKey: 'ao_high_speed', parts: [{ hp: 100, fire: 0 }] },
      '高速タンカー（川崎型）', null, { subDepth: 'deep' });
    const tankerFireDeep = silUi.buildShipDetailArt('tanker',
      { classKey: 'ao_high_speed', parts: [{ hp: 100, fire: 1 }] },
      '高速タンカー（川崎型）', null, { subDepth: 'deep' });
    // 潜行絵未登録の潜水艦級は現行SVGのまま
    const unregisteredSub = silUi.buildShipDetailArt('ss',
      { classKey: 'ro_boat_ss', parts: [{ hp: 100, fire: 0 }] },
      '呂号潜水艦', null, { subDepth: 'periscope' });
    const manifest = globalThis.SolomonWeaponArtManifest;
    return surface.includes('src="assets/weapon-art/ship/l_type_ss.svg?v=')
      && !surface.includes('l_type_ss_submerged.svg')
      && periscope.includes('src="assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && periscope.includes('alt="L型潜水艦のイラスト（潜航中）"')
      // 読み込み失敗時は通常絵へ落とし、それも失敗したらSVGへ戻す二段フォールバック
      && periscope.includes('dataset.artFallback')
      && periscope.includes("this.src='assets/weapon-art/ship/l_type_ss.svg?v=")
      && tankerFireDeep.includes('dataset.artFallback')
      && !surface.includes('dataset.artFallback')
      && periscope.includes('width="1280" height="480"')
      && deep.includes('src="assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && docked.includes('src="assets/weapon-art/ship/l_type_ss.svg?v=')
      && !docked.includes('l_type_ss_submerged.svg')
      && noDepth.includes('src="assets/weapon-art/ship/l_type_ss.svg?v=')
      && burningSub.includes('src="assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && burningSub.includes('data-fire="1"')
      && heavySub.includes('src="assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && burningSurface.includes('src="assets/weapon-art/ship/l_type_ss.svg?v=')
      && !burningSurface.includes('l_type_ss_fire.svg')
      && tankerDeep.includes('src="assets/weapon-art/ship/ao_high_speed.svg?v=')
      && !tankerDeep.includes('_submerged.svg')
      && tankerFireDeep.includes('src="assets/weapon-art/ship/ao_high_speed_fire.svg?v=')
      && !unregisteredSub.includes('<img')
      && !silUi.buildShipCatalogArt('ss', 'l_type_ss', 'L型潜水艦').includes('<img')
      // manifest variant: 文字列指定と boolean 後方互換、不正 variant は null
      && manifest.path('ship', 'l_type_ss', 'submerged')
        .startsWith('assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && manifest.path('ship', 'l_type_ss', 'normal')
        .startsWith('assets/weapon-art/ship/l_type_ss.svg?v=')
      && manifest.path('ship', 'l_type_ss', false)
        .startsWith('assets/weapon-art/ship/l_type_ss.svg?v=')
      && manifest.path('ship', 'l_type_ss', 'fire') === null
      && manifest.path('ship', 'ao_high_speed', true)
        .startsWith('assets/weapon-art/ship/ao_high_speed_fire.svg?v=')
      && manifest.path('air', 'l_type_ss', 'submerged') === null
      && manifest.path('ship', 'l_type_ss', 'bogus') === null
      && JSON.stringify(manifest.size('ship', 'l_type_ss', 'submerged')) === '[1280,480]'
      && manifest.size('ship', 'l_type_ss', 'bogus') === null;
  })(), '');
  check('被弾・大破オーバーレイが判定条件どおり出て識別図譜は通常絵のみ', (() => {
    const mk = (hp, extra = {}) => ({ classKey: 'takao_ca', parts: Array.from({ length: 10 }, () => ({ hp, fire: 0, flood: 0, ...extra })) });
    const normal = silUi.buildShipDetailArt('ca', mk(100), '高雄型重巡');
    const hit = silUi.buildShipDetailArt('ca', mk(85), '高雄型重巡'); // 損傷率15%
    const heavy = silUi.buildShipDetailArt('ca', mk(40), '高雄型重巡'); // 損傷率60%
    const heavyFire = silUi.buildShipDetailArt('ca', mk(40, { fire: 2 }), '高雄型重巡');
    const floodHeavy = silUi.buildShipDetailArt('ca', mk(95, { flood: 1 }), '高雄型重巡',
      { listDeg: 14, trimDeg: 2.5, remainingBuoyancy: 20, maxBuoyancy: 100 });
    const recovered = silUi.buildShipDetailArt('ca', mk(100), '高雄型重巡');
    const catalog = silUi.buildShipCatalogArt('ca', 'takao_ca', '高雄型重巡');
    return silUi.assessShipDamage(mk(100)).stage === 0
      && silUi.assessShipDamage(mk(91)).stage === 0
      && silUi.assessShipDamage(mk(90)).stage === 1
      && silUi.assessShipDamage(mk(50)).stage === 2
      && normal.includes('data-damage="0"') && !normal.includes('data-ship-damage-overlay')
      && hit.includes('data-damage="1"') && hit.includes('data-ship-damage-overlay="1"') && hit.includes('被弾')
      && heavy.includes('data-damage="2"') && heavy.includes('data-ship-damage-overlay="2"') && heavy.includes('大破')
      && !heavy.includes('rotate(') // 損傷率のみの大破ではトリム・沈下を捏造しない
      && floodHeavy.includes('rotate(') && floodHeavy.includes('translate(0 ')
      && heavyFire.includes('data-damage="2"') && heavyFire.includes('data-fire="1"')
      && heavyFire.includes('data-ship-damage-overlay="2"') && heavyFire.includes('data-ship-fire-overlay="1"')
      && floodHeavy.includes('data-damage="2"')
      && recovered.replace(/u[0-9a-z]+/g, 'U') === normal.replace(/u[0-9a-z]+/g, 'U')
      && catalog.includes('data-damage="0"') && !catalog.includes('data-ship-damage-overlay')
      && hit.replace(/u[0-9a-z]+/g, 'U')
        === silUi.buildShipDetailArt('ca', mk(85), '高雄型重巡').replace(/u[0-9a-z]+/g, 'U');
  })(), '');
  check('被弾・大破判定が状態表示と一致し異常値・煙のはみ出しがない', (() => {
    const shipApi = globalThis.SolomonShips;
    const art = globalThis.SolomonShipParametricArt;
    // 実区画で condition/severity と絵の段階が食い違わないこと
    const stageOf = (mutate) => {
      const ship = { classKey: 'takao_ca', name: '高雄', parts: shipApi.createShipParts('takao_ca') };
      mutate(ship);
      const st = shipApi.getShipEffectiveStats(ship, null);
      return { condition: st.condition, severity: st.severity, stage: silUi.assessShipDamage(ship, st).stage };
    };
    const fireHeavy = stageOf((s) => { s.parts[0].fire = 2; s.parts[1].fire = 1; });
    const engineHeavy = stageOf((s) => s.parts.filter((p) => p.type === 'engine' || p.type === 'boiler').forEach((p) => { p.hp = 0; }));
    const rudderHeavy = stageOf((s) => s.parts.filter((p) => p.type === 'steering').forEach((p) => { p.hp = 0; }));
    const oneDestroyed = stageOf((s) => { s.parts[0].hp = 0; });
    const weird = art.assessDamage({ parts: [{ hp: NaN, flood: -5 }, { hp: '50', flood: '3' }] },
      { buoyancy: 100 }, { maxBuoyancy: 100, listDeg: NaN, trimDeg: NaN });
    const noBuoySpec = art.assessDamage({ parts: [{ hp: 100, flood: 1, pos: 'fore' }] }, {});
    // 全艦級×段階×火災で描画でき、煙がviewBox上端からはみ出さないこと
    const allOk = [0, 1, 2].every((stage) => [false, true].every((fire) => {
      const svgs = Object.entries(silClasses).map(([ck, sc]) =>
        art.renderSvg(sc.role === 'CS' ? 'cs' : sc.layout, ck,
          { spec: sc, damageStage: stage, fire, trimDeg: 3, sinkRatio: 1, className: sc.name }));
      return svgs.every((svg) => !/NaN|undefined|Infinity/.test(svg))
        && new Set(svgs).size === svgs.length
        && svgs.every((svg) => [...svg.matchAll(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"/g)]
          .every((m) => Number(m[2]) - Number(m[4]) >= 0 && Number(m[1]) - Number(m[3]) >= 0
            && Number(m[1]) + Number(m[3]) <= 720));
    }));
    return fireHeavy.severity === 3 && fireHeavy.stage === 2
      && engineHeavy.severity === 3 && engineHeavy.stage === 2
      && rudderHeavy.severity === 3 && rudderHeavy.stage === 2
      && oneDestroyed.severity === 2 && oneDestroyed.stage === 1
      && Number.isFinite(weird.buoyancyRatio) && weird.floodSum === 3
      && noBuoySpec.trimDeg > 0 && Number.isFinite(noBuoySpec.buoyancyRatio)
      && allOk;
  })(), '');
  check('主砲塔バーベットが甲板へ接地し背負い式でも浮かない', (() => {
    const art = globalThis.SolomonShipParametricArt;
    const turretsOf = (svg) => [...svg.matchAll(/data-part="turret" data-base-y="([\d.-]+)" data-support-y="([\d.-]+)"/g)]
      .map((m) => ({ base: Number(m[1]), support: Number(m[2]) }));
    // 全艦級: 砲塔が描かれる艦は全基バーベット下端が砲塔基部より下（甲板側）にある
    const allGrounded = Object.entries(silClasses).every(([ck, sc]) => {
      const svg = art.renderSvg(sc.role === 'CS' ? 'cs' : sc.layout, ck, { spec: sc, className: sc.name });
      return turretsOf(svg).every((t) => t.support - t.base >= 3);
    });
    const takao = turretsOf(silUi.buildShipCatalogArt('ca', 'takao_ca', '高雄型重巡'));
    const nagato = turretsOf(silUi.buildShipCatalogArt('bb', 'nagato_bb', '長門型戦艦'));
    const nelson = turretsOf(silUi.buildShipCatalogArt('bb', 'uk_nelson_bb', 'ネルソン級戦艦'));
    // 高雄型は前3後2の5基、背負い式（2番・4番）は基部が甲板より高く
    // バーベットが長く伸びて接地する（浮き8pxの再発防止）
    const superfiring = takao.filter((t) => t.support - t.base >= 13);
    return allGrounded && takao.length === 5 && superfiring.length === 2
      && nagato.length === 4 && nelson.length === 3;
  })(), '');
  check('艦影第3版・電探の陣営×艦種判定/改装検証/不可視二重なし/軽量予算', (() => {
    const art = globalThis.SolomonShipParametricArt;
    const render = (k, opts) => art.renderSvg(silClasses[k].layout, k, { spec: silClasses[k], ...opts });
    const radarParts = (svg) => (svg.match(/data-part="radar"/g) || []).length;
    const hasRadar = (svg) => svg.includes('data-radar="1"') && radarParts(svg) === 1;
    const noRadar = (svg) => svg.includes('data-radar="0"') && radarParts(svg) === 0;
    const R = (k, year, refits) => art.deriveParams(silClasses[k].layout, k, silClasses[k], null, { year, refits }).radar;
    // 日本: 主力/巡1943、駆逐は性能値あり1943・一般1944、潜水1944、補助は性能値あり1943
    // 大和型新造時形態は1943年から電探あり（武蔵1942・大和1943年初装備。監査2026-12-24）
    const jpOk = !R('yamato_bb', 1942) && R('yamato_bb', 1943) && R('yamato_bb', 1945)
      && !R('yamato_1944_bb', 1943) && R('yamato_1944_bb', 1944)
      && !R('yamato_1945_bb', 1944) && R('yamato_1945_bb', 1945)
      && !R('kagero_dd', 1943) && R('kagero_dd', 1944) && R('akizuki_dd', 1943)
      && !R('i_boat_ss', 1943) && R('i_boat_ss', 1944) && !R('kohyoteki_ss', 1945)
      && R('tp_aa_escort_ship', 1943) && !R('tp_transport', 1945)
      && !R('shokaku_cv', 1935) && R('shokaku_cv', 1943);
    // 米国主力1940・駆逐1942（SC量産装備。監査2026-12-24）・潜水1942、英国主力1941（281型量産。2026-12-25判断13）・駆逐護衛1941、豪1942
    const usUkAuOk = !R('nc_bb', 1939) && R('nc_bb', 1940)
      && !R('benson_dd', 1941) && R('benson_dd', 1942) && !R('clemson_dd', 1941) && R('clemson_dd', 1942)
      && !R('pt_boat', 1942) && R('pt_boat', 1943)
      && !R('langley_cvl', 1945) && !R('uk_hermes_cv', 1945)
      && !R('gato_ss', 1941) && R('gato_ss', 1942)
      && !R('uk_king_george_v_bb', 1940) && R('uk_king_george_v_bb', 1941)
      && !R('uk_vw_dd', 1940) && R('uk_vw_dd', 1941) && R('uk_flower_corvette', 1941)
      && !R('uk_s_ss', 1942) && R('uk_s_ss', 1943) && !R('uk_xe_midget', 1945)
      && !R('au_county_ca', 1941) && R('au_county_ca', 1942) && R('au_bathurst_corvette', 1942);
    // 蘭印原則なし・亡命1942-43・デロイテル等無装備、仏リシュリュー1941例外他1943、
    // ソ連主力/巡1943・駆逐潜水1944、伊特殊潜航艇なし、タイ中国なし
    const otherOk = !R('de_ruyter', 1942) && !R('de_ruyter', 1945) && !R('java_class', 1945)
      && !R('admiralen_group1', 1945) && !R('tromp_class', 1942) && R('tromp_class', 1943)
      && R('n_class_destroyer_nl', 1942) && !R('o21_class', 1942) && R('o21_class', 1943)
      && !R('pelikaan', 1945)
      && !R('richelieu_bb', 1940) && R('richelieu_bb', 1941)
      && !R('suffren_ca', 1942) && R('suffren_ca', 1943)
      && !R('kirov_ca', 1942) && R('kirov_ca', 1943)
      && !R('leningrad_dd', 1943) && R('leningrad_dd', 1944)
      && !R('maiale_ss', 1945) && !R('th_phra_ruang_dd', 1945) && !R('ninghai_cl', 1945);
    // 改装検証: aa改装だけでは電探にならない。asw_upgrade は年代・陣営・艦種・
    // 改装可否を満たす場合のみ前倒し（日本駆逐1943、哨戒艇1943）。
    const refitOk = !R('kagero_dd', 1943, ['aa_1943']) && R('kagero_dd', 1943, ['asw_upgrade'])
      && !R('kagero_dd', 1942, ['asw_upgrade']) && !R('kagero_dd', 1941, ['asw_upgrade'])
      && !R('yamato_bb', 1941, ['asw_upgrade']) && !R('i_boat_ss', 1943, ['asw_upgrade'])
      && !R('de_ruyter', 1943, ['asw_upgrade']) && !R('th_phra_ruang_dd', 1945, ['asw_upgrade'])
      && R('pb_patrol', 1943, ['asw_upgrade']) && !R('pb_patrol', 1945, [])
      && !R('clemson_dd', 1941, ['asw_upgrade']) && R('clemson_dd', 1942, ['asw_upgrade']);
    // 全391艦級×年代: 1935年は全艦なし、data-radar と data-part="radar" 数が一致
    // （不可視9件・二重描画の再発防止）。軽量予算も全艦級で検証。
    const years = [1935, 1940, 1941, 1942, 1943, 1944, 1945];
    let lightMaxBytes = 0, lightMaxElems = 0;
    const allEraOk = years.every((year) => Object.entries(silClasses).every(([k, sc]) => {
      const lay = sc.role === 'CS' ? 'cs' : sc.layout;
      return ['light', 'full'].every((detail) => {
        const svg = art.renderSvg(lay, k, { spec: sc, year, detail });
        const flagged = svg.includes('data-radar="1"');
        if (detail === 'light' && year === 1945) {
          lightMaxBytes = Math.max(lightMaxBytes, svg.length);
          lightMaxElems = Math.max(lightMaxElems, (svg.match(/<[a-zA-Z][^>]*>/g) || []).length);
          if (art.lightBudget.forbidden.some((f) => svg.includes(f))) return false;
        }
        return flagged === (radarParts(svg) === 1)
          && (year !== 1935 || !flagged)
          && !/NaN|undefined/.test(svg);
      });
    }));
    const budgetOk = lightMaxBytes <= art.lightBudget.maxBytes
      && lightMaxElems <= art.lightBudget.maxElements;
    // 不可視だった艦級・二重だった艦級の明示確認
    const visibleOk = ['akagi_3deck_cv', 'kaga_3deck_cv', 'lsv_kumanomaru',
      'au_bathurst_corvette', 'rin_bangor_ms', 'rin_bathurst_corvette',
      'rin_river_ff', 'uk_glen_lsi', 'uk_lst2', 'av_kamikawa', 'akitsushima_av']
      .every((k) => hasRadar(render(k, { year: 1945, detail: 'light' }))
        && hasRadar(render(k, { year: 1945, detail: 'full' })));
    // 第3版要素と軽量/詳細分離、詳細の反射フィルタは水線下帯に限定
    const full = render('yamato_bb', { year: 1943, detail: 'full' });
    const light = render('yamato_bb', { year: 1943, detail: 'light' });
    const v3Ok = full.includes('data-visual="v3"') && full.includes('data-part="sea-reflection"')
      && full.includes('feTurbulence') && full.includes('filterUnits="userSpaceOnUse"')
      && full.includes('y="128"') && full.includes('height="42"')
      && light.includes('data-part="sea-reflection"')
      && art.lightBudget.forbidden.every((f) => !light.includes(f))
      && light.length < full.length && full.includes('data-year="1943"');
    // 艦種別除外: 潜水艦に反射なし、空母甲板下・油槽船に舷窓列なし、
    // 損傷時は航跡なし・炎煙は反射グループ外
    const sub = render('i_boat_ss', { year: 1945, detail: 'full' });
    const dmg = render('takao_ca', { year: 1943, detail: 'full', damageStage: 2, fire: true, trimDeg: 2, sinkRatio: 0.5 });
    const exclusionOk = !sub.includes('data-part="sea-reflection"')
      && !render('shokaku_cv', { year: 1945, detail: 'light' }).includes('stroke-dasharray="0.1 15"')
      && !render('ao_high_speed', { year: 1945, detail: 'full' }).includes('r="1.5"')
      && render('yamato_bb', { year: 1945, detail: 'full' }).includes('r="1.5"')
      && dmg.indexOf('data-ship-fire-overlay') > dmg.indexOf('id="ship-')
      && dmg.includes('data-ship-damage-smoke="2"');
    // 呼び出し側配線とフォールバック（旧シルエットは年代によらず電探なし）
    const cat1935 = silUi.buildShipCatalogArt('bb', 'yamato_bb', '大和型戦艦', { year: 1935 });
    const cat1943 = silUi.buildShipCatalogArt('bb', 'yamato_bb', '大和型戦艦', { year: 1943 });
    const detailRefit = silUi.buildShipDetailArt('dd',
      { classKey: 'kagero_dd', parts: [{ hp: 100, fire: 0, flood: 0 }], mods: ['asw_upgrade'] },
      '陽炎型駆逐艦', null, { year: 1943 });
    const legacy = silUi.buildLegacySilhouette('bb_us', 'iowa_bb', { year: 1945 });
    const cat1944 = silUi.buildShipCatalogArt('bb', 'yamato_1944_bb', '大和型戦艦（1944年改装後）', { year: 1944 });
    const wiringOk = noRadar(cat1935) && hasRadar(cat1943) && hasRadar(cat1944)
      && cat1943.includes('data-art-detail="light"') && !cat1943.includes('data-ship-damage-overlay')
      && hasRadar(detailRefit) && detailRefit.includes('data-art-detail="full"')
      && legacy.includes('data-radar="0"') && legacy.includes('data-year="1945"')
      && !legacy.includes('data-part="radar"');
    // ID一意性: 同じ艦影を2回描いてもIDが重ならず、反射参照が自艦を指す
    const pair = [render('yamato_bb', { year: 1943 }), render('yamato_bb', { year: 1943 })];
    const ids = pair.flatMap((svg) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const idOk = new Set(ids).size === ids.length
      && pair.every((svg) => {
        const shipId = (svg.match(/<g id="(ship-[^"]+)"/) || [])[1];
        return shipId && svg.includes(`href="#${shipId}"`);
      });
    // 兵器図鑑: 掲載年の姿である旨を明示
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const yamatoEntry = enc?.collectEntries?.().find((e) => e.kind === 'ship' && e.key === 'yamato_bb');
    const encOk = !!yamatoEntry && enc.detailHtml(yamatoEntry).includes('掲載年')
      && enc.detailHtml(yamatoEntry).includes('の姿です');
    return jpOk && usUkAuOk && otherOk && refitOk && allEraOk && budgetOk
      && visibleOk && v3Ok && exclusionOk && wiringOk && idOk && encOk;
  })(), '');
  check('艦影第3版監査: 図鑑一致・契約固定・小艇除外・軽量損傷予算', (() => {
    const art = globalThis.SolomonShipParametricArt;
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const layoutOf = (svg) => (svg.match(/data-layout="([^"]+)"/) || [])[1];
    // 図鑑と識別図譜で全艦級の姿（layout）が一致する
    const encOk = enc.collectEntries().filter((e) => e.kind === 'ship').every((e) => {
      const html = enc.detailHtml(e);
      const cat = silUi.buildShipCatalogArt(e.spec.layout || 'dd', e.key, e.name, { year: e.year || 1935 });
      return layoutOf(html) === layoutOf(cat);
    });
    // 契約固定: 図譜は軽量・改装なし、詳細は詳細・実改装のみ
    const catLock = silUi.buildShipCatalogArt('dd', 'kagero_dd', '陽炎型', { year: 1943, detail: 'full', refits: ['asw_upgrade'] });
    const detLock = silUi.buildShipDetailArt('dd', { classKey: 'kagero_dd', parts: [{ hp: 100 }] }, '陽炎型', null, { year: 1943, detail: 'light', refits: ['asw_upgrade'] });
    const lockOk = catLock.includes('data-art-detail="light"') && catLock.includes('data-radar="0"')
      && detLock.includes('data-art-detail="full"') && detLock.includes('data-radar="0"');
    // refits非配列でも例外にならない
    const robustOk = silUi.buildShipCatalogArt('dd', 'kagero_dd', '陽炎型', { year: 1943, refits: 'asw_upgrade' }).startsWith('<svg');
    // 護衛駆逐艦カテゴリ・翔鶴個別電探・小艇細部除外
    const R = (k, year, opts = {}) => art.deriveParams(silClasses[k].layout, k, silClasses[k], null, { year, ...opts }).radar;
    const radarOk = !R('buckley_de', 1942) && R('buckley_de', 1943)
      && !R('cannon_de', 1942) && R('cannon_de', 1943)
      && !R('shokaku_cv', 1942) && R('shokaku_cv', 1942, { radarFitted: true })
      && !R('chidori_tb', 1945, { refits: ['asw_upgrade'] });
    const small = art.renderSvg(silClasses.shinyo_boat.layout, 'shinyo_boat', { spec: silClasses.shinyo_boat, year: 1945, detail: 'full' });
    const smallOk = !small.includes('stroke-dasharray="0.1 15"') && !small.includes('r="1.5"');
    // 軽量＋大破＋火災でも予算内
    let lightDmgOk = true;
    for (const [k, sc] of Object.entries(silClasses)) {
      const svg = art.renderSvg(sc.role === 'CS' ? 'cs' : sc.layout, k,
        { spec: sc, year: 1945, detail: 'light', damageStage: 2, fire: true, trimDeg: 3, sinkRatio: 1 });
      if (svg.length > art.lightBudget.maxBytes
        || (svg.match(/<[a-zA-Z][^>]*>/g) || []).length > art.lightBudget.maxElements) { lightDmgOk = false; break; }
    }
    // 旧シルエットID一意
    const leg1 = silUi.buildLegacySilhouette('bb_us', 'iowa_bb', { year: 1945 });
    const leg2 = silUi.buildLegacySilhouette('bb_us', 'iowa_bb', { year: 1945 });
    const legIds = [leg1, leg2].flatMap((x) => [...x.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const legOk = new Set(legIds).size === legIds.length;
    return encOk && lockOk && robustOk && radarOk && smallOk && lightDmgOk && legOk;
  })(), '');
  check('電探年代正本化: 全艦級で艦影年＝性能年（改装込み）・1935年なし・翔鶴個別・図鑑表示', (() => {
    const art = globalThis.SolomonShipParametricArt;
    const ships = globalThis.SolomonShips;
    // 全艦級×改装有無で艦影の表示年と性能の有効年が一致し、年代ごとの
    // 有無も一致する（不一致98艦級の再発防止）。1935年は全艦なし。
    const allOk = Object.entries(silClasses).every(([k, sc]) => {
      const lay = sc.role === 'CS' ? 'cs' : sc.layout;
      return [[], ['asw_upgrade'], ['aa_1944']].every((refits) => {
        const p = art.deriveParams(lay, k, sc, null, { year: 1949, refits });
        if (p.radarFromYear !== ships.radarFromYear(k, refits)) return false;
        return [1935, 1940, 1941, 1942, 1943, 1944, 1945].every((year) =>
          art.deriveParams(lay, k, sc, null, { year, refits }).radar
            === ships.radarActiveInEra(k, refits, year));
      }) && !art.deriveParams(lay, k, sc, null, { year: 1935 }).radar;
    });
    // 先行組・軽空母・形態例外・補助艦ゲートの代表値
    const spotOk = ships.radarFromYear('akizuki_dd', []) === 1943
      && ships.radarFromYear('kagero_dd', []) === 1944
      && ships.radarFromYear('kagero_dd', ['asw_upgrade']) === 1943
      && ships.radarFromYear('benson_dd', []) === 1942
      && ships.radarFromYear('pt_boat', []) === 1943
      && ships.radarFromYear('langley_cvl', []) === null
      && ships.radarFromYear('uk_hermes_cv', []) === null
      && ships.radarFromYear('yamato_bb', []) === 1943
      && ships.radarFromYear('clemson_dd', []) === 1942
      && ships.radarFromYear('independence_cvl', []) === 1940
      && ships.radarFromYear('fuso_1944_bb', []) === 1944
      && ships.radarFromYear('yamato_1945_bb', []) === 1945
      && ships.radarFromYear('shokaku_cv', []) === 1943
      && ships.radarFromYear('tp_transport', []) === null
      && ships.radarFromYear('pb_patrol', []) === null
      && ships.radarFromYear('pb_patrol', ['asw_upgrade']) === 1943
      && ships.radarFromYear('fulton_as', []) === 1943;
    // 翔鶴個別装備は1942年でも有効、瑞鶴（艦級一般）は1943年から
    ships.setEraYear(1942);
    const shokakuOk = ships.getShipEffectiveStats(
      { classKey: 'shokaku_cv', name: '翔鶴', airRadarNm: 30, mods: [] }, null).airRadarNm === 30
      && ships.getShipEffectiveStats(
        { classKey: 'shokaku_cv', name: '瑞鶴', mods: [] }, null).airRadarNm === 0;
    // 個別装備は種別ごとに解放し、異常値・未知艦級では解放しない（監査2026-12-24）
    ships.setEraYear(1940);
    const indivOk = ships.getShipEffectiveStats(
      { classKey: 'akizuki_dd', name: '秋月', surfaceRadarNm: 9, mods: [] }, null).airRadarNm === 0
      && ships.getShipEffectiveStats(
        { classKey: 'akizuki_dd', name: '秋月', surfaceRadarNm: 9, mods: [] }, null).surfaceRadarNm === 9
      && ships.getShipEffectiveStats(
        { classKey: 'shokaku_cv', name: '翔鶴', airRadarNm: '30', mods: [] }, null).airRadarNm === 30
      && ships.getShipEffectiveStats(
        { classKey: 'shokaku_cv', name: '翔鶴', airRadarNm: NaN, mods: [] }, null).airRadarNm === 0
      && ships.getShipEffectiveStats(
        { classKey: 'unknown_ship', name: '不明', airRadarNm: 30, mods: [] }, null).airRadarNm === 0
      && ships.getShipEffectiveStats(null, null).airRadarNm === 0;
    ships.setEraYear(1945);
    // 図鑑の電探行が正本の有効年と一致する
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const entry = (k) => enc.collectEntries().find((e) => e.kind === 'ship' && e.key === k);
    const encOk = enc.detailHtml(entry('akizuki_dd')).includes('電探（ゲーム内）')
      && enc.detailHtml(entry('akizuki_dd')).includes('1943年以降有効')
      && enc.detailHtml(entry('tp_transport')).includes('電探（ゲーム内）</span><b>なし</b>')
      && enc.detailHtml(entry('pb_patrol')).includes('改装で装備')
      && enc.detailHtml(entry('kagero_dd')).includes('対潜・電探強化改装後は1943年以降');
    return allOk && spotOk && shokakuOk && indivOk && encOk;
  })(), '');
  check('識別図譜で鳳翔パラメータ駆動艦影・識別点・区画表示が併記される', (() => {
    // 同期描画のため再描画でも同じ艦影が出る（検索再描画で点滅しない）
    if (ui && ui.renderCatalogModal) ui.renderCatalogModal(state);
    const html = els['catalog-body']?.innerHTML || '';
    const again = silUi.buildShipCatalogArt('cvl', 'hosho_cv', '鳳翔型軽空母');
    return html.includes('data-ship-art="parametric"') && html.includes('data-class-key="hosho_cv"')
      && html.includes('右舷3本の倒伏煙突') && html.includes('hull-diagram')
      && html.includes('鳳翔型軽空母') && !html.includes('data:image/')
      && again.replace(/u[0-9a-z]+/g, 'U')
        === silUi.buildShipCatalogArt('cvl', 'hosho_cv', '鳳翔型軽空母').replace(/u[0-9a-z]+/g, 'U');
  })(), (els['catalog-body']?.innerHTML || '').slice(0, 120));
  check('識別図譜イラスト案A: 登録通常絵・敵Lv1/Lv2は現行表示・失敗時フォールバック', (() => {
    if (ui && ui.renderCatalogModal) ui.renderCatalogModal(state);
    const html = els['catalog-body']?.innerHTML || '';
    const shipArt = silUi.buildCatalogEntryArt('ship', 'kongo_bb', '金剛型高速戦艦（第二次改装後）',
      { allowArt: true, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const shipHidden = silUi.buildCatalogEntryArt('ship', 'kongo_bb', '金剛型高速戦艦（第二次改装後）',
      { allowArt: false, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const airArt = silUi.buildCatalogEntryArt('air', 'type92_fighter', '九二式戦闘機', { allowArt: true });
    const groundArt = silUi.buildCatalogEntryArt('ground', 'type95_hago', '九五式軽戦車（ハ号）', { allowArt: true });
    const airHidden = silUi.buildCatalogEntryArt('air', 'type92_fighter', '九二式戦闘機', { allowArt: false });
    const ki2Art = silUi.buildCatalogEntryArt('air', 'ki2_93_twinlight', '九三式双発軽爆撃機', { allowArt: true });
    const ki2Hidden = silUi.buildCatalogEntryArt('air', 'ki2_93_twinlight', '九三式双発軽爆撃機', { allowArt: false });
    const a4nArt = silUi.buildCatalogEntryArt('air', 'a4n_95', '九五式艦上戦闘機', { allowArt: true });
    const a4nHidden = silUi.buildCatalogEntryArt('air', 'a4n_95', '九五式艦上戦闘機', { allowArt: false });
    const f4bArt = silUi.buildCatalogEntryArt('air', 'f4b_4', 'F4B-4艦上戦闘機', { allowArt: true });
    const f4bHidden = silUi.buildCatalogEntryArt('air', 'f4b_4', 'F4B-4艦上戦闘機', { allowArt: false });
    const lexArt = silUi.buildCatalogEntryArt('ship', 'lexington_cv', 'レキシントン級空母',
      { allowArt: true, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const lexHidden = silUi.buildCatalogEntryArt('ship', 'lexington_cv', 'レキシントン級空母',
      { allowArt: false, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const unregistered = silUi.buildCatalogEntryArt('ship', 'hosho_cv', '鳳翔型軽空母',
      { allowArt: true, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const refitOnly = silUi.buildCatalogEntryArt('ship', 'mamiya_af', '給糧艦 間宮',
      { allowArt: true, fallbackHtml: '<svg data-fallback="1"></svg>' });
    const escaped = silUi.buildCatalogEntryArt('air', 'type92_fighter', 'x" onerror="y', { allowArt: true });
    const tacticalSrc = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
    return html.includes('cat-art-img') && html.includes('登録イラスト（通常絵）')
      && html.includes('登録イラストがある艦艇は通常絵を表示します')
      && shipArt.includes('src="assets/weapon-art/ship/kongo_bb.svg?v=')
      && !shipArt.includes('kongo_bb_fire') && !shipArt.includes('kongo_bb_refit')
      && shipArt.includes('loading="lazy"') && shipArt.includes('width="1280" height="480"')
      && shipArt.includes('cat-art-fallback') && shipArt.includes('data-fallback="1"')
      && shipArt.includes('onerror=') && shipArt.includes('naturalWidth')
      && shipHidden === '<svg data-fallback="1"></svg>'
      && airArt.includes('src="assets/weapon-art/air/type92_fighter.svg?v=')
      && airArt.includes('width="1280" height="720"') && !airArt.includes('<span class="cat-art-fallback"')
      && ki2Art.includes('src="assets/weapon-art/air/ki2_93_twinlight.svg?v=')
      && ki2Art.includes('width="1280" height="720"') && ki2Art.includes('loading="lazy"')
      && ki2Art.includes('alt="九三式双発軽爆撃機のイラスト"') && ki2Hidden === ''
      && a4nArt.includes('src="assets/weapon-art/air/a4n_95.svg?v=')
      && a4nArt.includes('width="1280" height="720"') && a4nArt.includes('loading="lazy"')
      && a4nArt.includes('alt="九五式艦上戦闘機のイラスト"') && a4nHidden === ''
      && f4bArt.includes('src="assets/weapon-art/air/f4b_4.svg?v=')
      && f4bArt.includes('width="1280" height="720"') && f4bArt.includes('loading="lazy"')
      && f4bArt.includes('alt="F4B-4艦上戦闘機のイラスト"') && f4bHidden === ''
      && lexArt.includes('src="assets/weapon-art/ship/lexington_cv.svg?v=')
      && !lexArt.includes('lexington_cv_fire') && !lexArt.includes('lexington_cv_refit')
      && lexArt.includes('width="1280" height="480"') && lexArt.includes('loading="lazy"')
      && lexArt.includes('alt="レキシントン級空母のイラスト"')
      && lexHidden === '<svg data-fallback="1"></svg>'
      && groundArt.includes('src="assets/weapon-art/ground/type95_hago.svg?v=')
      && airHidden === '' && unregistered === '<svg data-fallback="1"></svg>'
      && refitOnly.includes('src="assets/weapon-art/ship/mamiya_af.svg?v=')
      && !refitOnly.includes('mamiya_af_refit')
      && escaped.includes('&quot;') && !escaped.includes('onerror="y"')
      && (tacticalSrc.match(/allowArt: isFr \|\| lv >= 3/g) || []).length === 3;
  })(), '');
  let createdModal = null;
  global.document.createElement = () => (createdModal = fakeEl());
  global.document.body = { appendChild: () => {} };
  const fresh = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const beiping = fresh.bases.find((b) => b.id === 'beiping');
  const zhangjiakou = fresh.bases.find((b) => b.id === 'zhangjiakou');
  globalThis.SolomonTacticalBattle.openOperationOrders(beiping, fresh, () => {});
  check('初期兵科分割で歩兵が主力になる', (() => { const jpInf = beiping.groundUnits.find((u) => u.owner === 'JP' && u.name.includes('歩兵隊')); const cnInf = zhangjiakou.groundUnits.find((u) => u.owner === 'CN' && u.name.includes('歩兵隊')); const tjInf = fresh.bases.find((b) => b.id === 'tianjin').groundUnits.find((u) => u.owner === 'JP' && u.name.includes('歩兵隊')); return (jpInf?.manpower || 0) + (tjInf?.manpower || 0) > 900 && cnInf?.manpower > 3000; })(), // 支那駐屯軍は天津本隊+北平分遣へ分割
    beiping.groundUnits.concat(zhangjiakou.groundUnits).map((u) => `${u.name}:${u.manpower}`).join('・'));
  check('作戦命令画面が描画できる', !!createdModal && createdModal.innerHTML.includes('作戦命令') && createdModal.innerHTML.includes('砲撃') && createdModal.innerHTML.includes('地形：市街') && createdModal.innerHTML.includes('戦況：') && !createdModal.innerHTML.includes('突破度') && createdModal.innerHTML.includes('予備隊'),
    createdModal?.innerHTML?.slice(0, 120));
} catch (e) { check('識別図譜が描画できる', false, e.stack); }


};
