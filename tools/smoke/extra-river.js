'use strict';
// スモークテスト分割: extra: 河川港（tools/smoke/extra.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
// 全滅時は直線フォールバックせず待機＋再試行間隔。統合で混ぜない。
console.log('[河川港2a] AI素通り封鎖回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const mkState = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, type, classes, at, st, extra = {}) => {
    const b = byIdOf(st).get(at);
    return { id, owner, type, short: id, name: id, lat: b.lat, lon: b.lon, dockedBaseId: null,
      waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })), ...extra };
  };
  // 停泊中の混成艦隊は敵艦隊近傍・重点海域があっても出撃しない
  {
    const st = mkState();
    api.declareWar(st, 'JP', 'CN', []);
    const mixed = mkFleet('mixed', 'JP', 'CL', ['seta_gunboat', 'mutsuki_dd', 'mutsuki_dd'], 'sasebo', st, { dockedBaseId: 'sasebo' });
    const enemy = mkFleet('enemy', 'CN', 'CL', ['ninghai_cl'], 'qingdao', st);
    st.fleets = [mixed, enemy]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'JP', { priorityZones: ['zone_east_china_sea'] }, true, 1937, 8);
    check('河川港2a: 停泊中の混成艦隊は迎撃・哨戒に出ず停泊を維持する',
      mixed.dockedBaseId === 'sasebo' && mixed.waypoints.length === 0
      && ai.fleetHasRiverineShips(mixed) && !ai.fleetHasRiverineShips(enemy));
  }
  // 洋上の混成艦隊の帰投は候補港を距離順に全件試す（最寄りの
  // プエルトプリンセサは計画不可、次点リンガエンへ計画経由で戻る）
  {
    const st = mkState();
    const mixed = mkFleet('mixed', 'US', 'DD', ['luzon_gunboat', 'clemson_dd'], 'saigon', st);
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'US', { priorityZones: ['zone_central_pacific'] }, true, 1942, 1);
    const lingayen = byIdOf(st).get('lingayen');
    const last = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 混成艦隊の帰投は最寄り港の計画失敗で止まらず次点港へ計画経由する',
      !mixed.dockedBaseId && last && last[0] === lingayen.lat && last[1] === lingayen.lon
      && mixed.aiRiverineHomeRetryTurn === undefined,
      `last=${JSON.stringify(last)}`);
  }
  // 帰投計画が全候補港で失敗したら直線で進まず待機し、再試行間隔を空ける
  {
    const st = mkState();
    st.currentTurn = 10;
    const mixed = mkFleet('mixed', 'CN', 'CL', ['chuyou_pb', 'ninghai_cl'], 'wuhan', st);
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'CN', { priorityZones: ['zone_east_china_sea'] }, true, 1937, 8);
    const retryTurn = mixed.aiRiverineHomeRetryTurn;
    st.currentTurn = 12;
    ai.runAiFleetOperations(st, 'CN', { priorityZones: [] }, true, 1937, 8);
    const duringCooldown = mixed.aiRiverineHomeRetryTurn;
    st.currentTurn = retryTurn + 1;
    ai.runAiFleetOperations(st, 'CN', { priorityZones: [] }, true, 1937, 8);
    check('河川港2a: 帰投計画全滅時は待機し再試行間隔後に再試行する',
      mixed.waypoints.length === 0 && !mixed.dockedBaseId
      && retryTurn === 16 && duringCooldown === 16 && mixed.aiRiverineHomeRetryTurn > retryTurn,
      `retry=${retryTurn} during=${duringCooldown} after=${mixed.aiRiverineHomeRetryTurn}`);
  }
  // AI統合で河川艦艇と海洋艦を混ぜない（海洋艦同士・純河川同士は統合可）
  {
    const st = mkState();
    const host = mkFleet('host', 'UK', 'DD', ['uk_vw_dd', 'uk_vw_dd', 'uk_vw_dd'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    const tinyR = mkFleet('tinyR', 'UK', 'PB', ['uk_insect_gunboat'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    const tinyO = mkFleet('tinyO', 'UK', 'DD', ['uk_vw_dd'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    st.fleets = [host, tinyR, tinyO]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'UK', { priorityZones: [] }, false, 1935, 1);
    const st2 = mkState();
    const host2 = mkFleet('host2', 'UK', 'PB', ['uk_insect_gunboat', 'uk_insect_gunboat'], 'hong_kong', st2, { dockedBaseId: 'hong_kong' });
    const tinyR2 = mkFleet('tinyR2', 'UK', 'PB', ['uk_falcon_gunboat'], 'hong_kong', st2, { dockedBaseId: 'hong_kong' });
    st2.fleets = [host2, tinyR2]; st2.autoConvoys = [];
    ai.runAiFleetOperations(st2, 'UK', { priorityZones: [] }, false, 1935, 1);
    check('河川港2a: AI統合で河川艦艇と海洋艦を混ぜず、同種同士は統合する',
      host.ships.length === 4 && !ai.fleetHasRiverineShips(host)
      && st.fleets.includes(tinyR) && tinyR.ships.length === 1
      && st2.fleets.length === 1 && st2.fleets[0].ships.length === 3,
      `host=${host.ships.length} fleets=${st.fleets.map((f) => f.id).join(',')} pure=${st2.fleets.map((f) => `${f.id}:${f.ships.length}`).join(',')}`);
  }
  // 侵攻候補から含有艦隊を除外する（輸送船を積める混成でも出撃しない）
  {
    const st = mkState();
    api.declareWar(st, 'JP', 'US', []);
    const mixed = mkFleet('mixed', 'US', 'TP',
      ['panay_gunboat', 'liberty_tp', 'liberty_tp', 'liberty_tp', 'clemson_dd'], 'manila', st, { dockedBaseId: 'manila' });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'US', 1942, 1, []);
    check('河川港2a: 河川艦艇を含む艦隊は侵攻候補から除外される',
      !mixed.aiInvasionTargetId && !(mixed.troopLoad || []).length && mixed.dockedBaseId === 'manila');
  }
  // 進行中侵攻の含有艦隊は中止帰投し、候補港を全件試す
  {
    const st = mkState();
    st.currentTurn = 20;
    api.declareWar(st, 'JP', 'US', []);
    byIdOf(st).get('manila').owner = 'JP';
    const mixed = mkFleet('mixed', 'US', 'DD', ['luzon_gunboat', 'clemson_dd'], 'saigon', st, {
      aiInvasionTargetId: 'manila',
      aiInvasion: { targetId: 'manila', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 18, landedOnce: false },
      troopLoad: [{ id: 't1', name: 't', owner: 'US', category: 'infantry', manpower: 1000, equipment: {} }]
    });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'US', 1942, 1, []);
    const lingayen = byIdOf(st).get('lingayen');
    const last = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 進行中侵攻の混成艦隊は中止し次点港へ計画経由で帰投する',
      !mixed.aiInvasionTargetId && last && last[0] === lingayen.lat && last[1] === lingayen.lon,
      `target=${mixed.aiInvasionTargetId} last=${JSON.stringify(last)}`);
  }
  // 中止帰投の計画が全滅したら直線フォールバックせず待機する
  {
    const st = mkState();
    st.currentTurn = 20;
    api.declareWar(st, 'JP', 'CN', []);
    byIdOf(st).get('shanghai').owner = 'JP';
    const mixed = mkFleet('mixed', 'CN', 'CL', ['chuyou_pb', 'ninghai_cl'], 'wuhan', st, {
      aiInvasionTargetId: 'shanghai',
      aiInvasion: { targetId: 'shanghai', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 18, landedOnce: false },
      troopLoad: [{ id: 't1', name: 't', owner: 'CN', category: 'infantry', manpower: 1000, equipment: {} }]
    });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'CN', 1937, 8, []);
    check('河川港2a: 中止帰投の計画全滅時は直線で進まず待機し再試行時刻を持つ',
      !mixed.aiInvasionTargetId && mixed.waypoints.length === 0 && mixed.aiRiverineHomeRetryTurn === 26,
      `wp=${JSON.stringify(mixed.waypoints)} retry=${mixed.aiRiverineHomeRetryTurn}`);
  }
  // 侵攻目標フィルタ: 河川港は限定版河川揚陸の条件を満たす場合のみ（3c。
  // 旧2aの !riverPort 一律除外から更新。データ依存にしない）
  {
    const src = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3c: 侵攻目標フィルタは河川港を riverLandingCheck 通過時のみ含める',
      src.includes('logi.riverLandingCheck?.(strategicState, fleet, b)?.ok')
      && !src.includes('b.canLand !== false && !b.riverPort && isWar(b.owner)'));
  }
  // 戦術AI: 含有艦隊は哨戒へ出ず最寄り自軍港へ寄せ、海洋艦隊は従来どおり動く
  {
    // 外交のアクティブ状態を日米開戦へ寄せる（先行テストの平時状態では
    // runEnemyAI が米軍を敵として処理しない）
    const warState = mkState();
    api.declareWar(warState, 'JP', 'US', []);
    globalThis.SolomonRng.setSeed(424242);
    const bs = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    // 先行テストの拠点状態変更に左右されないよう、拠点は最小構成で固定する
    bs.bases = [
      { id: 'guadalcanal', owner: 'US', short: 'ガダルカナル', lat: -9.44, lon: 160.05, portLv: 2, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] },
      { id: 'tulagi', owner: 'US', short: 'ツラギ', lat: -9.1, lon: 160.15, portLv: 3, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] },
      { id: 'buin_shortland', owner: 'JP', short: 'ブイン', lat: -6.8, lon: 155.8, portLv: 3, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] }
    ];
    const mkTac = (id, classes) => ({ id, owner: 'US', type: 'DD', short: id, name: id,
      lat: -9.5, lon: 160.5, waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      radioSilence: true, ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })) });
    const mixed = mkTac('mixed', ['luzon_gunboat', 'clemson_dd']);
    const ocean = mkTac('ocean', ['clemson_dd', 'clemson_dd']);
    bs.fleets = [mixed, ocean];
    globalThis.SolomonTacticalAI.runEnemyAI(bs, null, null);
    const guadalcanal = bs.bases.find((b) => b.id === 'guadalcanal');
    const mixedLast = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 戦術AIで混成艦隊は哨戒に出ず帰投先へ寄り、海洋艦隊は従来どおり動く',
      mixedLast && mixedLast[0] === guadalcanal.lat && mixedLast[1] === guadalcanal.lon
      && ocean.waypoints.length > 0
      && JSON.stringify(ocean.waypoints[ocean.waypoints.length - 1]) !== JSON.stringify(mixedLast),
      `mixed=${JSON.stringify(mixed.waypoints)} ocean=${JSON.stringify(ocean.waypoints)}`);
  }
} catch (e) { check('河川港2a回帰', false, e.stack); }

// 河川港第2段階2b 封鎖圧の河川接続（2026-12-23）回帰:
// 純河川辺へ艦隊圧（ポリライン45nm以内の最寄り1辺・狭窄倍率2.0）、
// 並行水運陸路辺へも同圧、護衛加算の河川拡張、結氷期ゼロ、停泊中除外。
console.log('[河川港2b] 封鎖圧の河川接続回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkWar = (side, enemies, month = 8) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = 1943; st.eraMonth = month;
    st.weatherSeed = 20261223; // 新規ゲームのseedは時刻依存のため、天候倍率を固定する
    enemies.forEach((o) => {
      const k = [side, o].sort().join('-');
      if (st.historical.diplomacyPairs[k]) {
        st.historical.diplomacyPairs[k].war = true;
        st.historical.diplomacyPairs[k].alignment = 'hostile';
      }
    });
    st.fleets = []; st.autoConvoys = [];
    // 航空・守備圧を消して艦隊圧だけを測る
    st.bases.forEach((b) => { b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0; });
    return st;
  };
  const pbFleet = (owner, lat, lon, extra = {}) => ({ id: `pb_${owner}_${lat}`, owner, mission: 'patrol',
    lat, lon, dockedBaseId: null,
    ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })), ...extra });
  const edgeOf = (st, side, a, b) => hist.seaSupplyArrival(st, side).edges
    .find((e) => [e.from, e.to].sort().join('|') === [a, b].sort().join('|'));
  // 九江—武漢間 via [30.22,115.05] に敵PB×4: 通過率0.776・隣接辺は不変
  {
    const st = mkWar('CN', ['JP']);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang']
      .forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    st.fleets = [pbFleet('JP', 30.22, 115.05)];
    const e = edgeOf(st, 'CN', 'jiujiang', 'wuhan');
    // 天候第2段階で辺通過率へ荒天倍率が入るため、隣接辺は艦隊なし基準と比べる
    const base = mkWar('CN', ['JP']);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang']
      .forEach((id) => { byIdOf(base).get(id).owner = 'CN'; });
    check('河川港2b: 敵艦隊近傍の河川辺通過率が下がり、最寄り1辺だけに効く',
      Math.abs(e.pass - 0.776) < 0.01 && /敵河川艦隊圧（推定）/.test(e.cause || '')
      && edgeOf(st, 'CN', 'nanjing', 'jiujiang').pass === edgeOf(base, 'CN', 'nanjing', 'jiujiang').pass
      && edgeOf(st, 'CN', 'wuhan', 'yueyang').pass === edgeOf(base, 'CN', 'wuhan', 'yueyang').pass,
      JSON.stringify(e));
  }
  // 45nm外・停泊中・回避任務は効かない
  {
    const passes = [[31.22, 115.05, {}], [30.22, 115.05, { dockedBaseId: 'wuhan' }],
      [30.22, 115.05, { mission: 'avoid' }]].map(([lat, lon, extra]) => {
      const st = mkWar('CN', ['JP']);
      ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
      st.fleets = [pbFleet('JP', lat, lon, extra)];
      return edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    });
    // 天候第2段階で辺通過率へ荒天倍率が入るため、艦隊なし基準と比べる
    const baseState = mkWar('CN', ['JP']);
    ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(baseState).get(id).owner = 'CN'; });
    const basePass = edgeOf(baseState, 'CN', 'jiujiang', 'wuhan').pass;
    check('河川港2b: 45nm外・停泊中・回避任務の敵艦隊は河川辺に効かない',
      passes.every((p) => p === basePass), JSON.stringify({ passes, basePass }));
  }
  // 並行水運辺への迂回無効化防止: 長江連鎖のみで武漢到達率が下がる
  {
    const rates = [false, true].map((withFleet) => {
      const st = mkWar('JP', ['CN']);
      ['shanghai', 'nanjing', 'jiujiang', 'wuhan']
        .forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
      const keep = new Set(['nanjing|shanghai', 'jiujiang|nanjing', 'jiujiang|wuhan']);
      st.bases.forEach((b) => {
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      if (withFleet) st.fleets = [pbFleet('CN', 30.22, 115.05)];
      return hist.supplyArrivalRate(st, 'JP', 'wuhan');
    });
    check('河川港2b: 並行水運辺へ迂回しても封鎖が無効化されない',
      Math.abs(rates[0] - 0.85) < 0.01 && Math.abs(rates[1] - 0.66) < 0.01,
      JSON.stringify(rates));
  }
  // 河川辺と対にならない松花江水運（鉄道開通前）も単独で封鎖できる
  {
    const rates = [false, true].map((withFleet) => {
      const st = mkWar('SU', ['JP']);
      st.eraYear = 1938; // 綏佳線（1940年開通）前は水運辺だけが陸路接続
      ['jiamusi', 'harbin', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      const khab = byIdOf(st).get('khabarovsk');
      khab.riverPort = false; khab.tier = 1; khab.portLv = 5; // 補給源にする
      const keep = new Set(['harbin|jiamusi', 'jiamusi|khabarovsk']);
      st.bases.forEach((b) => {
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      const j = byIdOf(st).get('jiamusi'), h = byIdOf(st).get('harbin');
      if (withFleet) st.fleets = [pbFleet('JP', (j.lat + h.lat) / 2, (j.lon + h.lon) / 2)];
      return [hist.supplyArrivalRate(st, 'SU', 'harbin'), hist.supplyArrivalRate(st, 'SU', 'jiamusi')];
    });
    check('河川港2b: 松花江水運辺も封鎖でき、隣接河川辺へは波及しない',
      Math.abs(rates[0][0] - 0.85) < 0.01 && Math.abs(rates[1][0] - 0.66) < 0.01
      && Math.abs(rates[1][1] - 0.85) < 0.01,
      JSON.stringify(rates));
  }
  // 結氷期（アムール11〜4月）は艦隊圧ゼロ（通過率は結氷×0.4のみ）
  {
    const passes = [[8, false], [8, true], [1, false], [1, true]].map(([month, withFleet]) => {
      const st = mkWar('SU', ['JP'], month);
      ['komsomolsk', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      if (withFleet) st.fleets = [pbFleet('JP', 49.55, 136.65)];
      return edgeOf(st, 'SU', 'komsomolsk', 'khabarovsk').pass;
    });
    check('河川港2b: 結氷期は艦隊圧ゼロで、夏期だけ河川辺通過率が下がる',
      passes[0] === 1 && Math.abs(passes[1] - 0.776) < 0.01
      && Math.abs(passes[2] - 0.4) < 0.01 && Math.abs(passes[3] - 0.4) < 0.01,
      JSON.stringify(passes));
  }
  // 定期輸送の護衛加算と味方護衛艦隊で河川辺通過率が回復する
  {
    const mk = (extra) => {
      const st = mkWar('CN', ['JP']);
      ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
      st.fleets = [pbFleet('JP', 30.22, 115.05)];
      extra(st);
      return edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    };
    const base = mk(() => {});
    const convoy = mk((st) => {
      st.fleets.push({ id: 'cn_convoy', owner: 'CN', dockedBaseId: 'jiujiang',
        ships: [{ name: '輸送船', classKey: 'cn_requisitioned_tp' }] });
      st.autoConvoys = [{ owner: 'CN', fleetId: 'cn_convoy', fromBaseId: 'jiujiang', toBaseId: 'wuhan', active: true, suspended: false }];
    });
    const escort = mk((st) => { st.fleets.push(pbFleet('CN', 30.22, 115.05, { mission: 'escort' })); });
    check('河川港2b: 定期輸送の護衛加算と味方護衛艦隊が河川辺にも効く',
      convoy > base && Math.abs(escort - 0.817) < 0.01,
      JSON.stringify({ base, convoy, escort }));
  }
  // キャッシュ署名: 同ターンで45nm境界を跨ぐ艦隊移動が即反映される
  {
    const st = mkWar('CN', ['JP']);
    ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const fleet = pbFleet('JP', 30.82, 115.05); // viaから北へ約36nm
    st.fleets = [fleet];
    const inside = edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    fleet.lat = 31.12; // 約54nm（旧0.5度刻み署名では同セル）
    const outside = edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    check('河川港2b: 45nm境界を跨ぐ艦隊移動が同ターンの到達率へ即反映される',
      inside < 1 && outside === 1, JSON.stringify({ inside, outside }));
  }
  // 情報公開: 表示側は到達率％・主因・通過率色分けのみで敵圧の正確値を出さない
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    check('河川港2b: 表示側に敵圧の正確値（P/E）を出さない',
      !/arrivalInfo\.(P|E)\b/.test(appSrc) && !/e\.(P|E)\b/.test(mapSrc)
      && mapSrc.includes('e.pass'));
  }
} catch (e) { check('河川港2b回帰', false, e.stack); }


// 河川港第2段階2c 定期輸送の河川港宛先（2026-12-23）回帰:
// 容量枠共有（自動配分前の予約）、遡航区分、通過率減衰、読込防御、
// 待機一覧・AI宛先・UI候補の解禁。
console.log('[河川港2c] 定期輸送の河川港宛先回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (st, id, owner, classKeys, baseId) => {
    const b = byIdOf(st).get(baseId);
    const f = { id, name: id, short: id, owner, type: 'TP', formation: 'double_column',
      lat: b.lat, lon: b.lon, dockedBaseId: baseId, speedMode: 'cruise', radioSilence: true,
      fuel: 2000, maxFuel: 2000, baseFuelPerHour: 8, maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: classKeys.map((c, i) => ({ name: `${id}_${i}`, classKey: c, mods: [], airUnits: {} })) };
    st.fleets.push(f);
    return f;
  };
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  // 河川港宛先航路の作成と河川via経由の出港
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'river_tp', 'JP', ['jp_requisitioned_tp', 'jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    st.currentTurn = 5;
    tp.reserveAutoConvoyRiverCapacity(st);
    tp.processAutoConvoyRoutes(st, []);
    check('河川港2c: 河川港宛先航路を作成でき河川via経由で出港する',
      r.ok && JSON.stringify(r.route.pathNodeIds) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan'])
      && (f.cargoLoad.ammo || 0) > 0 && !f.dockedBaseId
      && f.waypoints.some((p) => p[0] === 30.22 && p[1] === 115.05)
      && f.waypoints[f.waypoints.length - 1][0] === byIdOf(st).get('wuhan').lat,
      JSON.stringify({ r: r.reason, cargo: f.cargoLoad, wp: f.waypoints }));
  }
  // 容量枠共有: 予約を自動配分より前に寄せ、合計が枠を超えない
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const sh = byIdOf(st).get('shanghai'), wh = byIdOf(st).get('wuhan');
    ['ammo', 'food', 'cement', 'iron', 'heavyOil', 'diesel'].forEach((k) => { sh[k] = 5000; wh[k] = 0; });
    const f = mkFleet(st, 'river_big', 'JP', Array(10).fill('jp_requisitioned_tp'), 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    st.currentTurn = 5;
    const cap = hist.effectiveRailCapacity(st, 'jiujiang|wuhan', 'JP');
    tp.reserveAutoConvoyRiverCapacity(st);
    const reserved = r.route.riverReserve?.amount;
    tp.processRailwayNetworkDistribution(st);
    const shAmmoAfterAuto = sh.ammo;
    tp.processAutoConvoyRoutes(st, []);
    const usage = hist.railUsageInfo(st, 'jiujiang|wuhan', 'JP');
    check('河川港2c: 容量枠予約で自動配分と合わせても枠を超えず積載は予約量まで',
      r.ok && reserved === cap && shAmmoAfterAuto === 5000
      && (f.cargoLoad.ammo || 0) === cap && usage.used <= usage.capacity,
      JSON.stringify({ cap, reserved, cargo: f.cargoLoad, usage, shAmmoAfterAuto }));
  }
  // 予約なし単独呼び出し（旧セーブ形式の航路）でも残枠上限で二重計上しない
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'river_old', 'JP', Array(10).fill('jp_requisitioned_tp'), 'shanghai');
    st.autoConvoys = [{ id: 'old_river', name: '上海⇔武漢 定期船団', owner: 'JP', fleetId: f.id,
      fromBaseId: 'shanghai', toBaseId: 'wuhan', outboundResources: ['ammo'], returnResources: [],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true }];
    st.currentTurn = 5;
    const cap = hist.effectiveRailCapacity(st, 'jiujiang|wuhan', 'JP');
    tp.processAutoConvoyRoutes(st, []);
    const usage = hist.railUsageInfo(st, 'jiujiang|wuhan', 'JP');
    check('河川港2c: 旧形式航路でも残枠上限で積み枠を超えない',
      (f.cargoLoad.ammo || 0) === cap && usage.used <= usage.capacity
      && JSON.stringify(st.autoConvoys[0].pathNodeIds) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan']),
      JSON.stringify({ cap, cargo: f.cargoLoad, usage }));
  }
  // 遡航区分: 上流は小型輸送船のみ（JP徴用10は不可、CN徴用5は可）
  {
    const st = mkState();
    ['shanghai', 'chongqing'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const jp = mkFleet(st, 'jp_tp', 'JP', ['jp_requisitioned_tp'], 'shanghai');
    const bad = tp.createAutoConvoyRoute(st, { fleetId: jp.id, fromBaseId: 'shanghai', toBaseId: 'chongqing',
      outboundResources: ['ammo'] });
    ['shanghai', 'chongqing'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const cn = mkFleet(st, 'cn_tp', 'CN', ['cn_requisitioned_tp'], 'shanghai');
    const good = tp.createAutoConvoyRoute(st, { fleetId: cn.id, fromBaseId: 'shanghai', toBaseId: 'chongqing',
      outboundResources: ['ammo'], owner: 'CN' });
    const leg = tp.planConvoyLeg(st, cn, byIdOf(st).get('shanghai'), byIdOf(st).get('chongqing'));
    check('河川港2c: 遡航区分超過船団は拒否され小型輸送船は上流へ入れる',
      bad.ok === false && /遡航できません/.test(bad.reason || '')
      && good.ok && leg.ok && leg.nm === 984 /* 宜賓追加で実経路長を再計算 */,
      JSON.stringify({ bad: bad.reason, good: good.reason, nm: leg.nm }));
  }
  // 通過率減衰: 航路辺通過率の積で到達量が減り、護衛加算は全区間に効く
  {
    const st = mkState();
    st.eraYear = 1943; st.eraMonth = 8;
    const k = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
    st.fleets = [];
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    st.bases.forEach((b) => { b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'cn_river', 'CN', ['cn_requisitioned_tp', 'cn_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [], owner: 'CN' });
    st.fleets.push({ id: 'jp_pb', owner: 'JP', mission: 'patrol', lat: 30.22, lon: 115.05, dockedBaseId: null,
      ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) });
    st.currentTurn = 5;
    tp.processAutoConvoyRoutes(st, []);
    const loaded = f.cargoLoad.ammo || 0, legPass = r.route.legPass;
    const wh = byIdOf(st).get('wuhan');
    f.lat = wh.lat; f.lon = wh.lon; f.waypoints = [];
    st.currentTurn = 6;
    tp.processAutoConvoyRoutes(st, []);
    const edgePass = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => [e.from, e.to].sort().join('|') === 'jiujiang|wuhan').pass;
    const withPath = edgePass();
    r.route.pathNodeIds = ['shanghai', 'wuhan'];
    const directOnly = edgePass();
    check('河川港2c: 到達量は航路辺通過率の積で減衰し護衛加算は全区間に効く',
      // 積載量は港湾天候倍率で満載450から僅かに細る場合があるため下限で見る
      loaded >= 300 && legPass < 0.9 && wh.ammo === Math.floor(loaded * legPass) && wh.ammo < loaded
      && withPath > directOnly,
      JSON.stringify({ loaded, legPass, delivered: wh.ammo, withPath, directOnly }));
  }
  // 読込: 新規河川航路は消えず、遡航できない旧航路だけ外港へ付け替える
  {
    const st = mkState();
    ['singapore', 'pekanbaru'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f = mkFleet(st, 'peka_tp', 'JP', ['jp_requisitioned_tp'], 'singapore');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'singapore', toBaseId: 'pekanbaru',
      outboundResources: ['ammo'] });
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const kept = back.autoConvoys.find((ac) => ac.fleetId === 'peka_tp');
    const st2 = mkState();
    ['medan', 'pekanbaru', 'singapore'].forEach((id) => { byIdOf(st2).get(id).owner = 'JP'; });
    mkFleet(st2, 'old_big', 'JP', ['liberty_tp'], 'medan');
    st2.autoConvoys = [{ id: 'old_peka', name: 'メダン⇔ペカンバル 定期船団', owner: 'JP',
      fleetId: 'old_big', fromBaseId: 'medan', toBaseId: 'pekanbaru',
      outboundResources: ['ammo'], returnResources: [], oneWay: false, phase: 'outbound',
      departedTurn: -1, active: true }];
    const back2 = econ.importStrategicSaveData(econ.exportStrategicSaveData(st2));
    const moved = back2.autoConvoys.find((ac) => ac.id === 'old_peka');
    check('河川港2c: 読込で河川航路が消えず遡航不可の旧航路だけ付け替える',
      r.ok && kept && kept.toBaseId === 'pekanbaru' && !kept.suspended
      && moved && moved.fromBaseId === 'medan' && moved.toBaseId === 'singapore',
      JSON.stringify({ kept: kept && [kept.fromBaseId, kept.toBaseId, kept.suspended],
        moved: moved && [moved.fromBaseId, moved.toBaseId, moved.suspended] }));
  }
  // 待機一覧・配備: 河川港待機艦が出て、区分超過艦の合流は拒否される
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f = mkFleet(st, 'river_main', 'JP', ['jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    mkFleet(st, 'wait_big', 'JP', ['liberty_tp'], 'wuhan');
    mkFleet(st, 'wait_small', 'JP', ['jp_requisitioned_tp'], 'wuhan');
    const waiting = tp.listUnassignedTransportShips(st, 'JP').filter((w) => w.baseId === 'wuhan');
    const big = waiting.find((w) => w.fleetId === 'wait_big');
    const small = waiting.find((w) => w.fleetId === 'wait_small');
    const badAssign = big && tp.assignShipToConvoyRoute(st,
      { fleetId: big.fleetId, shipName: big.shipName, routeId: r.route.id });
    const goodAssign = small && tp.assignShipToConvoyRoute(st,
      { fleetId: small.fleetId, shipName: small.shipName, routeId: r.route.id });
    check('河川港2c: 待機一覧に河川港停泊艦が出て区分超過艦の配備は拒否される',
      waiting.length === 2 && badAssign && badAssign.ok === false
      && goodAssign && goodAssign.ok === true && goodAssign.reserved === true,
      JSON.stringify({ waiting: waiting.map((w) => w.fleetId), badAssign, goodAssign }));
  }
  // AI配備: 需要のある河川港へ航路を新設する（距離は河川経路nm）
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang', 'chongqing']
      .forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const sh = byIdOf(st).get('shanghai'), wh = byIdOf(st).get('wuhan');
    ['ammo', 'food', 'cement', 'iron'].forEach((k2) => { sh[k2] = 3000; });
    wh.ammo = 0; wh.food = 0; wh.cement = 0; wh.iron = 0;
    wh.groundUnits = [{ id: 'g1', owner: 'CN', manpower: 5000, category: 'infantry' }];
    for (let i = 1; i <= 5; i++) mkFleet(st, `cn_wait_${i}`, 'CN', ['cn_requisitioned_tp'], 'shanghai');
    const need = ai.aiFrontPortNeed(st, wh);
    ai.runAiTransportAssignment(st, 'CN', true);
    check('河川港2c: AIが需要のある河川港へ定期輸送を配備する',
      need > 320 && st.autoConvoys.some((ac) => ac.owner === 'CN' && ac.toBaseId === 'wuhan'),
      JSON.stringify({ need, routes: st.autoConvoys.map((ac) => [ac.fromBaseId, ac.toBaseId]) }));
  }
  // UI候補・貿易の扱い（表示と対象外の固定）
  {
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tradeSrc = fs.readFileSync(path.join(root, 'game/strategic-trade.js'), 'utf8');
    check('河川港2c: UI候補に河川港が出て貿易は海洋港のみのまま',
      modalSrc.includes('portLabel') && modalSrc.includes('（河川港）')
      && !modalSrc.includes('!b.riverPort && (b.portLv || 0) > 0')
      && tradeSrc.includes('!b.riverPort && (b.portLv || 0) >= 3'));
  }
  // 短いターン進行で例外なく河川航路が残る
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    const f = mkFleet(st, 'river_turn', 'JP', ['jp_requisitioned_tp', 'jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    for (let i = 0; i < 3; i++) econ.processStrategicTurn(st);
    check('河川港2c: 短いターン進行で例外なく河川航路が残る',
      r.ok && st.autoConvoys.some((ac) => ac.id === r.route.id && (ac.active || ac.suspended)),
      JSON.stringify(st.autoConvoys.filter((ac) => ac.id === r.route.id)
        .map((ac) => [ac.active, ac.suspended, ac.phase])));
  }
} catch (e) { check('河川港2c回帰', false, e.stack); }


// 河川港第2段階監査（2026-12-23）回帰
console.log('[河川港2監査] 監査修正回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const mkFleet = (st, id, owner, type, classes, baseId, extra = {}) => {
    const b = byIdOf(st).get(baseId);
    const f = { id, name: id, short: id, owner, type, formation: 'double_column',
      lat: b.lat, lon: b.lon, dockedBaseId: baseId, speedMode: 'cruise', radioSilence: true,
      fuel: 2000, maxFuel: 2000, ammoPct: 100, waterPct: 100, baseFuelPerHour: 8, maxShips: 20,
      waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: classes.map((c, i) => ({ name: `${id}_${i}`, classKey: c, mods: [], airUnits: {} })), ...extra };
    st.fleets.push(f);
    return f;
  };
  // 河川中途から陸地を横切って海洋港へ湧かない
  {
    const st = mkState();
    const f = mkFleet(st, 'mid_river', 'JP', 'PB', ['seta_gunboat'], 'nanjing', { dockedBaseId: null, lat: 30.53, lon: 117.06 });
    const plan = api.planFleetRouteToBase(st, f, byIdOf(st).get('nanjing'));
    check('河川港2監査: 河川中途の経路は河川辺の両端港へ戻る',
      plan.ok && ['nanjing', 'jiujiang'].includes(plan.path[0])
      && !plan.waypoints.some((p) => p[0] === byIdOf(st).get('shanghai').lat && p[1] === byIdOf(st).get('shanghai').lon),
      JSON.stringify(plan.path));
  }
  // 定期輸送: 河川艦艇の外洋便拒否・敵中継拒否・海洋便の減衰辺列
  {
    const st = mkState();
    const f = mkFleet(st, 'escort_river', 'JP', 'TP', ['jp_requisitioned_tp', 'seta_gunboat'], 'sasebo');
    const bad = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'sasebo', toBaseId: 'palau', outboundResources: ['ammo'] });
    ['shanghai', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f2 = mkFleet(st, 'river_tp2', 'JP', 'TP', ['jp_requisitioned_tp'], 'shanghai');
    const enemyRelay = tp.planConvoyLeg(st, f2, byIdOf(st).get('shanghai'), byIdOf(st).get('wuhan'));
    const ocean = tp.planConvoyLeg(st, f2, byIdOf(st).get('shanghai'), byIdOf(st).get('tokyo'));
    check('河川港2監査: 河川艦艇の外洋定期便と敵中継河川便を拒否し海洋便はグラフ辺列を持つ',
      bad.ok === false && enemyRelay.ok === false && ocean.ok && ocean.edges.length > 1,
      JSON.stringify({ bad: bad.reason, relay: enemyRelay.reason, oceanEdges: ocean.edges?.length }));
  }
  // AIゲート: waypoint保持・修理中でも帰投し、停泊後は積載を降ろす
  {
    const st = mkState();
    const f = mkFleet(st, 'mixed_stuck', 'JP', 'DD', ['seta_gunboat', 'mutsuki_dd'], 'sasebo',
      { dockedBaseId: null, fuel: 0, waypoints: [[0, 0]] });
    f.ships[1].repairJob = { daysLeft: 3 };
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1937, 8);
    const routedHome = f.dockedBaseId === 'sasebo' || f.waypoints.some((p) => p[0] !== 0);
    const st2 = mkState();
    const g = mkFleet(st2, 'mixed_cargo', 'JP', 'TP', ['jp_requisitioned_tp', 'seta_gunboat'], 'sasebo',
      { cargoLoad: { ammo: 100 }, troopLoad: [{ id: 'u1', name: '部隊', owner: 'JP', manpower: 500, category: 'infantry' }] });
    ai.runAiFleetOperations(st2, 'JP', { priorityZones: [] }, false, 1935, 1);
    check('河川港2監査: 含有艦隊はwaypoint・修理中でも帰投判定へ入り停泊後に積載を降ろす',
      routedHome && !(g.cargoLoad.ammo > 0) && !(g.troopLoad || []).length,
      JSON.stringify({ wp: f.waypoints, dock: f.dockedBaseId, cargo: g.cargoLoad, troops: g.troopLoad }));
  }
  // 建造: 回航不能工廠では起工拒否、ソ連は起工可（完成時鉄道輸送配備）
  {
    const st = mkState();
    st.eraYear = 1936;
    const sf = byIdOf(st).get('san_francisco');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { sf[k] = 9999; });
    // 現地配備方式（2026-12-23）: 分解組立は配備先候補（平時の条約港
    // 上海を含む）があれば外洋工廠でも起工でき、候補が無ければ起工不可。
    const bad = econ.startShipConstruction(st, sf, 'luzon_gunboat');
    const stWar = mkState(); stWar.eraYear = 1936;
    const sfWar = byIdOf(stWar).get('san_francisco');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { sfWar[k] = 9999; });
    stWar.bases.forEach((b) => { if (b.riverPort) b.owner = 'JP'; });
    byIdOf(stWar).get('hong_kong').owner = 'JP';
    ['CN-JP', 'JP-US'].forEach((k) => {
      if (stWar.historical.diplomacyPairs[k]) {
        stWar.historical.diplomacyPairs[k].war = true;
        stWar.historical.diplomacyPairs[k].alignment = 'hostile';
      }
    });
    const warPair = ['CN', 'US'].sort().join('-');
    if (stWar.historical.diplomacyPairs[warPair]) {
      stWar.historical.diplomacyPairs[warPair].war = true;
      stWar.historical.diplomacyPairs[warPair].alignment = 'hostile';
    }
    const noCand = econ.startShipConstruction(stWar, sfWar, 'luzon_gunboat');
    const vl = byIdOf(st).get('vladivostok');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { vl[k] = 9999; });
    const good = econ.startShipConstruction(st, vl, 'bka1124_gunboat');
    check('河川港2監査: 河川艦艇は配備先候補があれば起工でき無ければ不可、ソ連は鉄道輸送で起工できる',
      bad.ok !== false && bad.job?.riverDeployBaseId === 'sacramento' /* アメリカ本土追加: SF建造の河川艦艇配備先は自国河川港サクラメント */
      && noCand.ok === false && /配備先/.test(noCand.reason || '')
      && good.ok !== false && good.job?.riverDeployMode === 'rail',
      JSON.stringify({ bad: bad.reason, deploy: bad.job?.riverDeployBaseId,
        noCand: noCand.reason, good: good.reason }));
  }
  // 封鎖: 実在しない船団の航路で護衛加算が効かず、P/Eを返さない
  {
    const st = mkState();
    st.eraYear = 1943; st.eraMonth = 8;
    const k = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
    st.fleets = [{ id: 'jp_pb', owner: 'JP', mission: 'patrol', lat: 30.22, lon: 115.05, dockedBaseId: null,
      ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) }];
    const passOf = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => [e.from, e.to].sort().join('|') === 'jiujiang|wuhan');
    const before = passOf();
    st.autoConvoys = [{ id: 'ghost', owner: 'CN', fleetId: 'nonexistent', fromBaseId: 'shanghai',
      toBaseId: 'wuhan', active: true, pathNodeIds: ['shanghai', 'nanjing', 'jiujiang', 'wuhan'] }];
    const after = passOf();
    check('河川港2監査: 実在しない船団の航路は護衛加算されず敵圧正確値を返さない',
      before.pass === after.pass && before.P === undefined && before.E === undefined,
      JSON.stringify({ before, after }));
  }
  // 読込正規化: suspended維持・legPass範囲・異常値除去
  {
    const st = mkState();
    const f = mkFleet(st, 'norm_tp', 'JP', 'TP', ['jp_requisitioned_tp'], 'shanghai');
    st.autoConvoys = [{ id: 'norm_route', name: 'x', owner: 'JP', fleetId: f.id,
      fromBaseId: 'shanghai', toBaseId: 'sasebo', outboundResources: ['ammo'], returnResources: [],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true, suspended: true,
      suspendReason: '編成超過', legPass: -5, pathNodeIds: ['shanghai', 'nope', 'sasebo'],
      riverReserve: { turn: 3, amount: -10, fromBaseId: 'shanghai', resources: ['ammo', 'bad'], railwayIds: ['x', 5] } }];
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const ac = back.autoConvoys.find((x) => x.id === 'norm_route');
    check('河川港2監査: 読込で一時停止と理由を維持し異常値を正規化する',
      ac && ac.suspended === true && ac.suspendReason === '編成超過' && ac.legPass === 0.05
      && JSON.stringify(ac.pathNodeIds) === JSON.stringify(['shanghai', 'sasebo'])
      && ac.riverReserve.amount === 0 && JSON.stringify(ac.riverReserve.resources) === JSON.stringify(['ammo']),
      JSON.stringify(ac));
  }
  // 歴史・表示の固定
  {
    const ships = globalThis.SolomonShips.SHIP_CLASSES;
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    check('河川港2監査: 1124型終了年・諸元と河川港グリフ・砲撃ボタン',
      ships.bka1124_gunboat.maxKt === 21 && ships.uji_gunboat.maxKt === 19
      && mapSrc.includes("kind === 'river'") && appSrc.includes('btn-river-bombard'));
  }
} catch (e) { check('河川港2監査回帰', false, e.stack); }

// 条約港停泊・松花江結氷（2026-12-23 小段階）回帰
console.log('[条約港・松花江] 条約港停泊と結氷判定回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const setWar = (st, a, b) => {
    const k = [a, b].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
  };
  // 定義: 条約港14港のみ・初期配備2艦隊が停泊可・海洋艦のみ不可・交戦で失効
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const usY = st.fleets.find((f) => f.id === 'us_1935_yangtze');
    const oceanOnly = { ...jp3, ships: jp3.ships.filter((sh) => !api.fleetRiverineShips({ ships: [sh] }).length) };
    const nonTreaty = ['qingdao', 'lianyungang', 'zhanjiang', 'sanya', 'xiangyang']
      .map((id) => byIdOf(st).get(id)).filter(Boolean);
    const before = api.canFleetTreatyDock(st, jp3, shanghai) && api.canFleetTreatyDock(st, usY, shanghai)
      && jp3.dockedBaseId === 'shanghai' && usY.dockedBaseId === 'shanghai'
      && shanghai.owner === 'CN'
      && api.TREATY_PORT_IDS.length === 15
      && api.TREATY_PORT_IDS.every((id) => { const b = byIdOf(st).get(id); return b && b.owner === 'CN' && (b.portLv || 0) >= 1; })
      && nonTreaty.every((b) => !api.isTreatyPortBase(b))
      && !api.canFleetTreatyDock(st, oceanOnly, shanghai);
    setWar(st, 'JP', 'CN');
    check('条約港: 定義15港・初期2艦隊停泊可・海洋艦のみ不可・交戦で失効',
      before && !api.canFleetTreatyDock(st, jp3, shanghai) && api.canFleetTreatyDock(st, usY, shanghai));
  }
  // 最低限の補給: 燃料半分・弾薬50%・真水回復・揚陸艇補充なし
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    ['heavyOil', 'diesel', 'avgas', 'ammo', 'water', 'food', 'coal'].forEach((k) => { shanghai[k] = 99999; });
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    jp3.fuel = 0; jp3.ammoPct = 0; jp3.waterPct = 0;
    jp3.ships[0].landingCraftLost = 3;
    const r = api.resupplyFleetAtBase(jp3, shanghai, 99, st);
    check('条約港: 最低限の補給は燃料半分・弾薬50%までで揚陸艇は補充されない',
      r.ok && r.treaty && jp3.fuel <= Math.floor(jp3.maxFuel / 2) && jp3.ammoPct <= 50 && jp3.ammoPct > 0
      && jp3.waterPct === 100 && jp3.ships[0].landingCraftLost === 3,
      JSON.stringify({ r, fuel: jp3.fuel, maxFuel: jp3.maxFuel, ammo: jp3.ammoPct }));
  }
  // ターン処理: 平時は停泊維持、交戦開始で失効しログ・AI帰投判定へ
  {
    const st = mkState();
    econ.processStrategicTurn(st);
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const usY = st.fleets.find((f) => f.id === 'us_1935_yangtze');
    const kept = jp3.dockedBaseId === 'shanghai' && usY.dockedBaseId === 'shanghai';
    setWar(st, 'JP', 'CN');
    const res = econ.processStrategicTurn(st);
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1937, 8);
    // 勢多型（沿岸上限150nm）を含む混成艦隊は上海から沿岸連鎖で帰投
    // できないため、AIは直線で進まず待機＋再試行間隔に入る（艦隊分離は
    // 河川港第3段階）。失効・ログ・帰投判定へ戻ること自体を検証する。
    check('条約港: 平時停泊維持・交戦で失効し失効ログと帰投判定へ戻る',
      kept && jp3.dockedBaseId !== 'shanghai' && usY.dockedBaseId === 'shanghai'
      && (res.logs || []).some((l) => l.includes('条約港停泊の失効'))
      && (jp3.dockedBaseId || (jp3.waypoints || []).length > 0
        || jp3.aiRiverineHomeRetryTurn !== undefined),
      JSON.stringify({ kept, dock: jp3.dockedBaseId, wp: jp3.waypoints,
        retry: jp3.aiRiverineHomeRetryTurn }));
  }
  // 禁止経路: 修理・積載・揚陸・定期輸送宛先
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    ['iron', 'cement', 'ammo', 'food', 'water'].forEach((k) => { shanghai[k] = 99999; });
    shanghai.portLv = Math.max(3, shanghai.portLv || 0);
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const ship = jp3.ships[0];
    ship.parts = (ship.parts || []).map((pt) => ({ ...pt, hp: Math.floor((pt.maxHp || 100) * 0.5) }));
    const repair = econ.startShipRepair(ship, shanghai, st);
    const load = api.loadCargoAndTroopsToFleet(jp3, shanghai, { ammo: 10 }, []);
    const unload = api.unloadFleetCargoToBase(jp3, shanghai, 99);
    const tpFleet = { id: 'tp_treaty', name: 'tp', short: 'tp', owner: 'JP', type: 'TP',
      lat: byIdOf(st).get('sasebo').lat, lon: byIdOf(st).get('sasebo').lon, dockedBaseId: 'sasebo',
      fuel: 2000, maxFuel: 2000, ships: [{ name: '輸送船', classKey: 'jp_requisitioned_tp', mods: [] }] };
    st.fleets.push(tpFleet);
    const convoy = tp.createAutoConvoyRoute(st, { fleetId: tpFleet.id, fromBaseId: 'sasebo',
      toBaseId: 'shanghai', outboundResources: ['ammo'] });
    check('条約港: 修理・積載・揚陸・定期輸送宛先は認められない',
      repair.ok === false && /条約港/.test(repair.reason || '')
      && load.ok === false && unload.ok === false && convoy.ok === false,
      JSON.stringify({ repair: repair.reason, load: load.reason, unload: unload.reason, convoy: convoy.reason }));
  }
  // セーブ読込後も条件を満たせば停泊維持
  {
    const st = mkState();
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const jp3 = back.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    check('条約港: セーブ読込後も上海停泊を維持できる',
      jp3.dockedBaseId === 'shanghai'
      && api.canFleetTreatyDock(back, jp3, back.bases.find((b) => b.id === 'shanghai')));
  }
  // 松花江結氷: 水系名判定で冬期通過率低下・艦隊圧ゼロ・原因表示
  {
    const mkSonghua = (month, withFleet) => {
      const st = mkState();
      st.eraYear = 1938; st.eraMonth = month;
      setWar(st, 'SU', 'JP');
      ['jiamusi', 'harbin', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      const khab = byIdOf(st).get('khabarovsk');
      khab.riverPort = false; khab.tier = 1; khab.portLv = 5;
      const keep = new Set(['harbin|jiamusi', 'jiamusi|khabarovsk']);
      st.bases.forEach((b) => {
        b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0;
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      st.fleets = [];
      if (withFleet) {
        const j = byIdOf(st).get('jiamusi'), h = byIdOf(st).get('harbin');
        st.fleets = [{ id: 'jp_pb_songhua', owner: 'JP', mission: 'patrol',
          lat: (j.lat + h.lat) / 2, lon: (j.lon + h.lon) / 2, dockedBaseId: null,
          ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) }];
      }
      return st;
    };
    const summer = hist.supplyArrivalRate(mkSonghua(8, false), 'SU', 'harbin');
    const summerFleet = hist.supplyArrivalRate(mkSonghua(8, true), 'SU', 'harbin');
    const winterSt = mkSonghua(1, false);
    const winter = hist.supplyArrivalRate(winterSt, 'SU', 'harbin');
    const winterFleet = hist.supplyArrivalRate(mkSonghua(1, true), 'SU', 'harbin');
    const cause = hist.seaSupplyArrival(winterSt, 'SU').byBase.harbin?.bottleneck?.cause || '';
    check('松花江: 結氷期は通過率が落ち艦隊圧ゼロで原因に結氷期が出る',
      winter < summer * 0.5 && Math.abs(winterFleet - winter) < 0.001
      && summerFleet < summer && /結氷期/.test(cause),
      JSON.stringify({ summer, summerFleet, winter, winterFleet, cause }));
  }
  // 海峡連絡船は凍らない（青函・稚泊）
  {
    const rate = (month, srcId, dstId) => {
      const st = mkState();
      st.eraYear = 1943; st.eraMonth = month;
      setWar(st, 'JP', 'US');
      const src = byIdOf(st).get(srcId);
      src.owner = 'JP'; src.tier = 1; src.portLv = 5; src.riverPort = false;
      byIdOf(st).get(dstId).owner = 'JP';
      const keep = new Set([[srcId, dstId].sort().join('|')]);
      st.bases.forEach((b) => {
        b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0;
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      st.fleets = [];
      return hist.supplyArrivalRate(st, 'JP', dstId);
    };
    const seikan = [rate(8, 'aomori', 'hakodate'), rate(1, 'aomori', 'hakodate')];
    const chihaku = [rate(8, 'ominato', 'toyohara'), rate(1, 'ominato', 'toyohara')];
    check('松花江: 青函・稚泊連絡船は冬期でも結氷扱いにならない',
      Math.abs(seikan[0] - seikan[1]) < 0.001 && Math.abs(chihaku[0] - chihaku[1]) < 0.001
      && seikan[1] > 0.5 && chihaku[1] > 0.5,
      JSON.stringify({ seikan, chihaku }));
  }
  // 表示・情報公開: 艦隊詳細文面・造船/積載モーダル遮断・wiki説明
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('条約港: 詳細表示・モーダル遮断・wiki説明が揃っている',
      appSrc.includes('条約港停泊中') && appSrc.includes('canFleetTreatyDock')
      && modalSrc.includes('条約港停泊中でも造船・修理の対象にはしない')
      && modalSrc.includes('非友好港の備蓄正確値も表示しない')
      && wikiSrc.includes('条約港停泊') && wikiSrc.includes('エニセイ川のクラスノヤルスクは結氷期'));
  }
} catch (e) { check('条約港・松花江回帰', false, e.stack); }

// 河川艦艇の現地配備方式（2026-12-23）回帰:
// 区分（kit/coastal/local/rail）・沿岸上限の艦隊内最小値・配備先候補と
// 条約港失効・起工時の組立増分・完成時振替/工廠待機・英国本土枠接続・図鑑。
console.log('[河川艦艇現地配備] 区分・配備先・完成時処理回帰');
try {
  const ships = globalThis.SolomonShips;
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(st); return st; };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const rich = (b) => { ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { b[k] = 99999; }); return b; };
  const riverClasses = Object.entries(ships.SHIP_CLASSES).filter(([, sc]) => sc.riverine);
  const byMode = (m) => riverClasses.filter(([, sc]) => sc.riverDeploy === m).map(([k]) => k).sort();
  check('現地配備: 全23艦級に区分と沿岸上限があり伏見型・インセクト級は沿岸自力',
    riverClasses.length === 23
    && riverClasses.every(([, sc]) => ['kit', 'coastal', 'local', 'rail'].includes(sc.riverDeploy)
      && sc.coastalMaxNm >= 100 && sc.coastalMaxNm <= 450)
    && JSON.stringify(byMode('kit')) === JSON.stringify(['argus_gunboat', 'doudart_gunboat',
      'guam_gunboat', 'luzon_gunboat', 'panay_gunboat', 'seta_gunboat', 'shkval_monitor',
      'uk_falcon_gunboat'].sort())
    && JSON.stringify(byMode('coastal')) === JSON.stringify(['ataka_gunboat', 'fushimi_gunboat',
      'francis_garnier_gunboat', 'uji_gunboat', 'uk_dragonfly_gunboat',
      'uk_insect_gunboat'].sort())
    && byMode('local').length === 8 && JSON.stringify(byMode('rail')) === JSON.stringify(['bka1124_gunboat'])
    && ships.SHIP_CLASSES.seta_gunboat.coastalMaxNm === 150
    && ships.SHIP_CLASSES.ataka_gunboat.coastalMaxNm === 450
    && ships.SHIP_CLASSES.uk_insect_gunboat.coastalMaxNm === 300,
    JSON.stringify(riverClasses.map(([k, sc]) => [k, sc.riverDeploy, sc.coastalMaxNm])));
  check('現地配備: 中国・満州国8艦級は現地専用で新規建造不可、組立増分はkit+20〜45日/+10〜20%・rail+15日/+5%',
    byMode('local').every((k) => !ships.SHIP_CLASSES[k].build
      && api.riverDeployQuote(k).canDeploy === false)
    && byMode('kit').every((k) => { const q = api.riverDeployQuote(k);
      return q.requiresDeploy && q.extraDays >= 20 && q.extraDays <= 45
        && q.costMul >= 1.10 && q.costMul <= 1.20; })
    && api.riverDeployQuote('bka1124_gunboat').extraDays === 15
    && api.riverDeployQuote('bka1124_gunboat').costMul === 1.05
    && api.riverDeployQuote('ataka_gunboat').requiresDeploy === false);
  // 沿岸上限は艦隊内最小値。kit150nmでは香港→マニラ級ホップ不可、
  // 安宅型450nmでは沿岸辺可。混成では小さい方に引きずられる。
  {
    const st = mkState();
    const edge = (nm, kind = 'sea') => ({ to: 'x', kind, nm });
    const fleetOf = (keys) => ({ owner: 'JP', ships: keys.map((c) => ({ name: c, classKey: c })) });
    const hk = byIdOf(st).get('hong_kong'), manila = byIdOf(st).get('manila');
    const setaAtHk = { ...fleetOf(['seta_gunboat']), lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong' };
    check('現地配備: 沿岸上限は艦隊内最小値で辺判定し勢多型は香港→マニラ不可・安宅型は450nm辺可',
      api.fleetCoastalMaxNm(fleetOf(['ataka_gunboat', 'seta_gunboat'])) === 150
      && api.fleetCoastalMaxNm(fleetOf(['mutsuki_dd'])) === null
      && !api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(200))
      && api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(150))
      && api.canFleetUseRouteEdge(fleetOf(['ataka_gunboat']), edge(450))
      && !api.canFleetUseRouteEdge(fleetOf(['ataka_gunboat']), edge(451))
      && api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(900, 'river'))
      && !api.planFleetRouteToBase(st, setaAtHk, manila).ok);
  }
  // 配備先候補: 平時は条約港上海が入り、交戦で消える。自軍河川港が優先。
  {
    const st = mkState();
    const kure = byIdOf(st).get('kure');
    const cands = api.riverDeployCandidates(st, 'JP', 'seta_gunboat', kure);
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    const warCands = api.riverDeployCandidates(st, 'JP', 'seta_gunboat', kure);
    const st2 = mkState();
    byIdOf(st2).get('wuhan').owner = 'JP';
    const cands2 = api.riverDeployCandidates(st2, 'JP', 'seta_gunboat', byIdOf(st2).get('kure'));
    check('現地配備: 候補に平時の条約港上海が入り交戦で消え既定は工廠に近い上海になる',
      cands.some((c) => c.baseId === 'shanghai' && c.kind === 'treaty')
      && !warCands.some((c) => c.kind === 'treaty')
      && cands2.some((c) => c.baseId === 'wuhan' && c.kind === 'friendly')
      && cands[0]?.baseId === 'shanghai' && warCands.every((c) => c.kind === 'friendly')
      && !cands.some((c) => ['chongqing', 'tianjin', 'nanjing'].includes(c.baseId)),
      JSON.stringify({ cands: cands.map((c) => c.baseId), war: warCands.map((c) => c.baseId),
        first2: cands2[0]?.baseId }));
  }
  // 起工: kitは配備先・組立日数・費用増分がジョブに入る。沿岸自力は
  // 工廠就役が既定で、現地組立も選べる。候補なし・localは起工不可。
  {
    const st = mkState(); st.eraYear = 1936;
    const kure = rich(byIdOf(st).get('kure'));
    const q = api.riverDeployQuote('seta_gunboat');
    const r = api.startShipConstruction(st, kure, 'seta_gunboat', '', 'JP',
      { riverDeployBaseId: 'shanghai', riverDeployMode: 'deploy' });
    const baseDays = ships.SHIP_CLASSES.seta_gunboat.build.buildDays;
    st.eraYear = 1941; // 宇治型（1940年解禁・沿岸自力）で工廠就役を確かめる
    const rCoast = api.startShipConstruction(st, kure, 'uji_gunboat', '', 'JP');
    const rCoastDeploy = api.startShipConstruction(st, kure, 'uji_gunboat', '', 'JP',
      { riverDeployBaseId: 'shanghai', riverDeployMode: 'deploy' });
    const rBad = api.startShipConstruction(st, kure, 'seta_gunboat', '', 'JP',
      { riverDeployBaseId: 'tokyo', riverDeployMode: 'deploy' });
    check('現地配備: kit起工で配備先・組立日数・費用増分が入り沿岸自力は工廠就役既定/現地組立選択可',
      r.ok && r.job.riverDeployBaseId === 'shanghai' && r.job.riverDeployMode === 'kit'
      && r.job.riverDeployExtraDays === q.extraDays && r.job.daysLeft > baseDays
      && rCoast.ok && !rCoast.job.riverDeployBaseId
      && rCoastDeploy.ok && rCoastDeploy.job.riverDeployBaseId === 'shanghai'
      && rBad.ok === false,
      JSON.stringify({ r: r.reason, days: r.job?.daysLeft, baseDays,
        coast: rCoast.reason, bad: rBad.reason }));
  }
  // 完成時: 指定先が交戦で無効なら自軍河川港へ振替、無ければ工廠待機。
  {
    const mkJob = (st, name) => ({ id: `river_${name}`, baseId: 'kure', owner: 'JP',
      classKey: 'seta_gunboat', shipName: name, daysLeft: 1, totalDays: 60,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 },
      riverDeployBaseId: 'shanghai', riverDeployMode: 'kit' });
    const st = mkState();
    byIdOf(st).get('wuhan').owner = 'JP';
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    st.buildQueue.push(mkJob(st, '振替勢多'));
    api.processStrategicTurn(st);
    const diverted = st.fleets.some((f) => f.dockedBaseId !== 'shanghai'
      && byIdOf(st).get(f.dockedBaseId)?.riverPort
      && (f.ships || []).some((sh) => sh.name === '振替勢多' && !sh.sunk));
    const stWait = mkState();
    // 同盟（満州国）の河川港も使えない状態にして工廠待機を確かめる
    stWait.bases.forEach((b) => { if (b.riverPort) b.owner = 'CN'; });
    stWait.historical.diplomacyPairs[pair].war = true;
    stWait.historical.diplomacyPairs[pair].alignment = 'hostile';
    stWait.buildQueue.push(mkJob(stWait, '待機勢多'));
    api.processStrategicTurn(stWait);
    const waiting = stWait.buildQueue.find((j) => j.shipName === '待機勢多');
    const stranded = stWait.fleets.some((f) => (f.ships || []).some((sh) => sh.name === '待機勢多'));
    check('現地配備: 完成時に指定先無効なら自軍河川港へ振替、無ければ工廠待機で座礁しない',
      diverted && waiting && waiting.waitingRiverDeploy === true && !stranded,
      JSON.stringify({ diverted, waiting: waiting && waiting.daysLeft, stranded }));
  }
  // 旧ジョブ（配備先なし）は最寄り自動配備へフォールバックする。
  {
    const st = mkState();
    byIdOf(st).get('wuhan').owner = 'JP';
    st.buildQueue.push({ id: 'river_legacy', baseId: 'kure', owner: 'JP',
      classKey: 'seta_gunboat', shipName: '旧勢多', daysLeft: 1, totalDays: 60,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 } });
    api.processStrategicTurn(st);
    check('現地配備: 配備先の無い旧ジョブは最寄りの自軍・同盟河川港へ自動配備される',
      st.fleets.some((f) => byIdOf(st).get(f.dockedBaseId)?.riverPort
        && (f.ships || []).some((sh) => sh.name === '旧勢多' && !sh.sunk)));
  }
  // 英国本土枠: 配備先指定が有効な場合だけ河川艦艇を発注でき、
  // 到着時に配備先へ就役する。指定なしは従来どおり現地建造扱い。
  {
    const st = mkState();
    const entry = { classKey: 'uk_insect_gunboat' };
    const noDest = ai.startUkOffmapJob(st, 'ship', entry);
    const withDest = ai.startUkOffmapJob(st, 'ship', entry, { riverDeployBaseId: 'hong_kong' });
    if (withDest.ok) {
      withDest.job.phase = 'transit'; withDest.job.daysLeft = 1;
      ai.processUkOffmap(st, [], 3);
    }
    check('現地配備: 英国本土枠は配備先指定時のみ河川艦艇を発注でき香港へ就役する',
      noDest.ok === false && withDest.ok
      && withDest.job.riverDeployBaseId === 'hong_kong'
      && st.fleets.some((f) => f.owner === 'UK' && f.dockedBaseId === 'hong_kong'
        && (f.ships || []).some((sh) => sh.classKey === 'uk_insect_gunboat' && !sh.sunk)),
      JSON.stringify({ noDest: noDest.reason, withDest: withDest.reason }));
  }
  // 図鑑表示と建造UIの配備先選択、AI造船の河川艦艇解禁（3bで需要・上限付き）。
  {
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const seta = enc.collectEntries().find((e) => e.key === 'seta_gunboat');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('現地配備: 図鑑に配備方式・沿岸上限が出て建造UIに配備先選択がありAI造船は需要・上限付きで河川艦艇を建造する',
      enc.detailHtml(seta).includes('分解輸送・現地組立')
      && enc.detailHtml(seta).includes('150海里')
      && modalSrc.includes('data-river-deploy') && modalSrc.includes('riverDeployCandidates')
      && aiSrc.includes('riverineTarget') && aiSrc.includes('riverDeployCandidates'));
    // AI造船の実挙動は河川港3b節で検証する
  }

  // 監査2026-12-23回帰: 無料現地配備・海図タップ連鎖・方式別候補・
  // 地上戦闘中候補・沿岸自力の工廠復帰・英国本土枠正規化。
  {
    const st = mkState(); st.eraYear = 1936;
    const bombay = rich(byIdOf(st).get('bombay'));
    const yardTry = api.startShipConstruction(st, bombay, 'uk_insect_gunboat', '', 'UK');
    const deployTry = api.startShipConstruction(st, bombay, 'uk_insect_gunboat', '', 'UK',
      { riverDeployBaseId: 'rangoon', riverDeployMode: 'deploy' });
    const railCands = api.riverDeployCandidates(st, 'SU', 'bka1124_gunboat', byIdOf(st).get('vladivostok'));
    const battleSt = mkState();
    const wuhan = byIdOf(battleSt).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundBattle = { active: true };
    const battleCands = api.riverDeployCandidates(battleSt, 'JP', 'seta_gunboat', byIdOf(battleSt).get('kure'));
    check('現地配備監査: 回航不可工廠の工廠就役は不可で配備先選択必須、rail候補は友好河川港のみ、戦闘中拠点は候補外',
      yardTry.ok === false && deployTry.ok && deployTry.job.riverDeployChoice === 'deploy'
      && railCands.length > 0 && railCands.every((c) => c.kind === 'friendly' && c.base.riverPort)
      && !railCands.some((c) => ['shanghai', 'chongqing'].includes(c.baseId))
      && !battleCands.some((c) => c.baseId === 'wuhan'),
      JSON.stringify({ yard: yardTry.reason, deploy: deployTry.reason,
        rail: railCands.map((c) => c.baseId) }));
  }
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    const fleet = { owner: 'JP', lat: shanghai.lat, lon: shanghai.lon, dockedBaseId: 'shanghai',
      waypoints: [], ships: [{ name: '勢多', classKey: 'seta_gunboat' }] };
    const mid1 = [shanghai.lat + 1.2, shanghai.lon + 1.8];
    const mid2 = [shanghai.lat + 2.4, shanghai.lon + 3.6];
    const tap1 = api.riverineSeaTapCheck(st, fleet, mid1);
    fleet.waypoints = [mid1]; fleet.dockedBaseId = null;
    const tap2 = api.riverineSeaTapCheck(st, fleet, mid2);
    check('現地配備監査: 海図タップ連鎖は寄港圏からの累積で上限を超えると不可',
      tap1.ok && !tap2.ok && tap2.cumulative > 150,
      JSON.stringify({ tap1, tap2 }));
  }
  {
    const st = mkState();
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    st.bases.forEach((b) => { if ((b.riverPort || ['hong_kong', 'haiphong', 'rangoon'].includes(b.id)) && b.owner !== 'CN') b.owner = 'CN'; });
    st.buildQueue.push({ id: 'river_coastal_fallback', baseId: 'kure', owner: 'JP',
      classKey: 'uji_gunboat', shipName: '復帰安宅', daysLeft: 1, totalDays: 90,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 },
      riverDeployBaseId: 'shanghai', riverDeployMode: 'coastal', riverDeployChoice: 'deploy' });
    api.processStrategicTurn(st);
    check('現地配備監査: 沿岸自力艦は配備先失効時に工廠就役へ戻り待機しない',
      st.fleets.some((f) => (f.ships || []).some((sh) => sh.name === '復帰安宅' && !sh.sunk))
      && !st.buildQueue.some((j) => j.shipName === '復帰安宅'));
  }
  {
    const st = mkState();
    st.ukOffmap = { queue: [
      { id: 'uk_bad1', kind: 'ship', classKey: 'kent_ca', phase: 'transit', daysLeft: 1,
        totalDays: 10, lotSize: 1, riverDeployBaseId: 'hong_kong', riverDeployMode: 'coastal' },
      { id: 'uk_bad2', kind: 'ship', classKey: 'uk_insect_gunboat', phase: 'transit', daysLeft: 1,
        totalDays: 10, lotSize: 1, riverDeployBaseId: 'no_such_base', riverDeployMode: 'kit' },
    ] };
    ai.processUkOffmap(st, [], 3);
    const q = st.ukOffmap.queue;
    check('現地配備監査: 英国本土枠は非河川艦の配備先を落とし消えた配備先は振替・待機へ回す',
      !q.some((j) => j.id === 'uk_bad1' && j.riverDeployBaseId)
      && (st.fleets.some((f) => (f.ships || []).some((sh) => sh.classKey === 'uk_insect_gunboat' && !sh.sunk))
        || q.some((j) => j.id === 'uk_bad2' && j.waitingPort)),
      JSON.stringify(q.map((j) => [j.id, j.riverDeployBaseId, j.riverDeployMissing, j.waitingPort])));
  }
} catch (e) { check('河川艦艇現地配備回帰', false, e.stack); }

// 河川港第3段階3a AI艦隊分離（2026-12-23）回帰:
// AI混成艦隊はAIターン冒頭（侵攻前）に二分割され海洋艦が解放される。
// 条約港では河川側だけ停泊継続・海洋艦は出港帰投。プレイヤーは対象外。
console.log('[河川港3a] AI艦隊分離回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const riverShipsOf = (f) => api.fleetRiverineShips(f).map((sh) => sh.name);
  // 初期混成4艦隊（民国第一・第二、英支那、仏印）がAIターンで分離され、
  // プレイヤー（日本第三艦隊）と純河川（米揚子江哨戒隊）は分かれない
  {
    const st = mkState('JP');
    ai.processStrategicAITurn(st, []);
    const oceanOf = (id) => st.fleets.find((f) => f.id === id);
    const riverOf = (id) => st.fleets.find((f) => f.id.startsWith(`${id}_river_`));
    const mixedIds = ['cn_1935_1st_fleet', 'cn_1935_2nd_fleet', 'uk_1935_china_station', 'fr_1935_indochina'];
    check('河川港3a: 初期混成AI艦隊がAIターンで分離され海洋艦が解放される',
      mixedIds.every((id) => {
        const ocean = oceanOf(id), river = riverOf(id);
        return ocean && river && !ai.fleetHasRiverineShips(ocean)
          && river.ships.every((sh) => api.fleetRiverineShips({ ships: [sh] }).length)
          && river.dockedBaseId === ocean.dockedBaseId;
      })
      && oceanOf('uk_1935_china_station').ships.some((sh) => sh.name === 'ハーミーズ')
      && riverShipsOf(riverOf('uk_1935_china_station')).length === 3,
      st.fleets.filter((f) => mixedIds.some((id) => f.id.startsWith(id)))
        .map((f) => `${f.id}:${f.ships.map((s) => s.name).join('/')}`).join(' | '));
    const jp3 = oceanOf('jp_1935_3rd_fleet');
    check('河川港3a: プレイヤー艦隊と純河川艦隊は自動分離されない',
      jp3 && ai.fleetHasRiverineShips(jp3) && !riverOf('jp_1935_3rd_fleet')
      && oceanOf('us_1935_yangtze') && !riverOf('us_1935_yangtze'));
  }
  // 条約港停泊（上海・日本第三艦隊がAIの場合）: 河川側は停泊継続、
  // 海洋艦は停泊を引き継がず帰投航路を持つ。燃料合計・再試行印・
  // mission/stance/intelの引き継ぎも確認する
  {
    const st = mkState('CN');
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    jp3.mission = 'patrol'; jp3.stance = 'cautious'; jp3.aiRiverineHomeRetryTurn = 99;
    const fuelBefore = jp3.fuel, maxFuelBefore = jp3.maxFuel;
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const river = res[0]?.riverineFleet;
    const last = jp3.waypoints[jp3.waypoints.length - 1];
    const homeNearLast = last && st.bases.some((b) => b.owner === 'JP' && !b.riverPort
      && api.calcNauticalMiles(last[0], last[1], b.lat, b.lon) <= 60);
    check('河川港3a: 条約港では河川側が停泊継続し海洋艦は出港・帰投する',
      res.length === 1 && river && river.dockedBaseId === 'shanghai'
      && riverShipsOf(river).join('・') === '安宅・勢多'
      && !jp3.dockedBaseId && !ai.fleetHasRiverineShips(jp3)
      && last && homeNearLast
      && api.canFleetTreatyDock(st, river, byIdOf(st).get('shanghai')),
      `riverDock=${river?.dockedBaseId} oceanDock=${jp3.dockedBaseId} last=${JSON.stringify(last)}`);
    check('河川港3a: 燃料は隻数比按分で合計保存、再試行印は消えmission/stance/intelを引き継ぐ',
      jp3.fuel + river.fuel === fuelBefore && jp3.maxFuel + river.maxFuel === maxFuelBefore
      && jp3.aiRiverineHomeRetryTurn === undefined && river.aiRiverineHomeRetryTurn === undefined
      && river.mission === 'patrol' && river.stance === 'cautious'
      && river.strategicZoneId === jp3.strategicZoneId
      && river.intel && river.intel !== jp3.intel
      && river.ammoPct === jp3.ammoPct && river.waterPct === jp3.waterPct);
  }
  // 洋上・侵攻中: 海洋艦が作戦・積載・waypointを保持し、河川側は空荷で再計画待ち
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mixed = { id: 'mixed_inv', owner: 'UK', type: 'TP', short: '混成侵攻隊', name: '混成侵攻隊',
      lat: hk.lat, lon: hk.lon, dockedBaseId: null, waypoints: [[10, 110]], fuel: 800, maxFuel: 1000,
      ammoPct: 70, waterPct: 60, baseFuelPerHour: 12, mission: 'escort', stance: 'aggressive',
      aiInvasionTargetId: 'manila',
      aiInvasion: { targetId: 'manila', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 1, landedOnce: false },
      cargoLoad: { ammo: 100 }, equipmentCargo: { aircraft: {}, weapons: { type38_rifle: 2 } },
      troopLoad: [{ id: 't1', name: 't', owner: 'UK', category: 'infantry', manpower: 500, equipment: {} }],
      ships: [{ name: 'モス', classKey: 'uk_insect_gunboat' }, { name: '輸送船', classKey: 'liberty_tp' },
        { name: '駆逐艦', classKey: 'uk_vw_dd' }, { name: '軽巡', classKey: 'uk_c_class_cl' }] };
    st.fleets = [mixed];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const river = res[0]?.riverineFleet;
    check('河川港3a: 侵攻中は海洋艦が作戦・積載部隊・貨物・機材・waypointを保持する',
      res.length === 1 && mixed.aiInvasionTargetId === 'manila' && mixed.troopLoad.length === 1
      && mixed.cargoLoad.ammo === 100 && mixed.equipmentCargo.weapons.type38_rifle === 2
      && mixed.waypoints.length === 1 && mixed.fuel === 600 && mixed.maxFuel === 750
      && river && river.fuel === 200 && river.maxFuel === 250 && river.ammoPct === 70 && river.waterPct === 60
      && !river.cargoLoad && !river.troopLoad && !river.equipmentCargo && river.waypoints.length === 0
      && river.mission === 'escort' && river.stance === 'aggressive');
  }
  // 後回し条件: 定期輸送船団・海戦判断待ち・戦域離脱中・工事港外の修理中河川艦艇。
  // 同港停泊中の修理は工事継続で分離できる
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mkMixed = (id, extra = {}) => ({ id, owner: 'UK', type: 'DD', short: id, name: id,
      lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong', waypoints: [], fuel: 500, maxFuel: 500,
      ammoPct: 100, waterPct: 100, baseFuelPerHour: 8,
      ships: [{ name: `${id}砲艦`, classKey: 'uk_insect_gunboat' }, { name: `${id}駆逐艦`, classKey: 'uk_vw_dd' }], ...extra });
    const convoy = mkMixed('convoy_mixed');
    const encounter = mkMixed('encounter_mixed');
    const withdraw = mkMixed('withdraw_mixed', { withdrawDest: '本土' });
    const repairingAway = mkMixed('repair_away');
    repairingAway.ships[0].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'singapore' };
    const repairingHere = mkMixed('repair_here');
    repairingHere.ships[0].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'hong_kong' };
    st.fleets = [convoy, encounter, withdraw, repairingAway, repairingHere];
    st.autoConvoys = [{ id: 'ac1', fleetId: 'convoy_mixed', active: true }];
    st.pendingEncounters = [{ id: 'enc1', fleetIds: ['encounter_mixed'] }];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    check('河川港3a: 船団・海戦判断待ち・離脱中・工事港外修理は後回し、同港修理は工事継続で分離',
      res.length === 1 && res[0].fleet.id === 'repair_here'
      && [convoy, encounter, withdraw, repairingAway].every((f) => ai.fleetHasRiverineShips(f))
      && res[0].riverineFleet.dockedBaseId === 'hong_kong'
      && res[0].riverineFleet.ships[0].repairJob?.baseId === 'hong_kong',
      res.map((r) => r.fleet.id).join(','));
    // プレイヤー陣営を指定しても分離しない
    const stP = mkState('UK');
    stP.fleets = [mkMixed('player_mixed')];
    check('河川港3a: プレイヤー陣営を指定した分離呼び出しでも分かれない',
      ai.runAiRiverineFleetSeparation(stP, 'UK', []).length === 0
      && ai.fleetHasRiverineShips(stP.fleets[0]));
  }
  // プレイヤー向け表示: 分離モーダルの河川艦艇表示と混成合流警告
  {
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tacModalSrc = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3a: 分離モーダルに河川艦艇・沿岸上限、合流に混成警告がある',
      modalSrc.includes('河川艦艇・沿岸') && modalSrc.includes('河川艦艇と海洋艦の混成です')
      && tacModalSrc.includes('河川艦艇・沿岸')
      && appSrc.includes('河川艦艇混成') && appSrc.includes('混成艦隊になります')
      && wikiSrc.includes('AI陣営では自動で河川部隊と海洋艦に分けられ'));
  }
} catch (e) { check('河川港3a AI艦隊分離回帰', false, e.stack); }




// 河川港第3段階3b AI遡航封鎖ミッション＋AI造船解禁（2026-12-23）回帰:
// 純河川艦隊が敵河川辺のvia中点へ遡航・滞留して封鎖圧を出し、撤退条件・
// 結氷期除外・防御的封鎖・艦砲射撃・セーブ正規化・造船上限を守る。
console.log('[河川港3b] AI遡航封鎖ミッション回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = (player = 'CN') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const edgeOf = (st, x, y) => ai.riverBlockadeEdges(st)
    .find((e) => [e.fromId, e.toId].sort().join('|') === [x, y].sort().join('|'));
  const warJpCn = (st) => hist.setPair(st, 'JP', 'CN',
    { war: true, alignment: 'hostile', relation: -100 });
  // 日本第三艦隊を分離した河川側だけを残した状態（上海・対中交戦）
  const mkJpRiver = () => {
    const st = mkState('CN');
    warJpCn(st);
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const fleet = res[0].riverineFleet;
    st.fleets = [fleet];
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    return { st, fleet };
  };

  // ミッション開始・遡航経路（via中点が最終waypoint）・通常運用除外
  {
    const { st, fleet } = mkJpRiver();
    const logs = [];
    const launched = ai.runAiRiverBlockade(st, 'JP', 1935, 1, logs);
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    const last = fleet.waypoints[fleet.waypoints.length - 1];
    check('河川港3b: 純河川艦隊が敵河川辺へ遡航封鎖ミッションを開始しvia中点へ向かう',
      launched.length === 1 && fleet.aiRiverBlockade?.phase === 'sail'
      && fleet.aiRiverBlockade.mode === 'offensive'
      && [fleet.aiRiverBlockade.edgeFromId, fleet.aiRiverBlockade.edgeToId].sort().join('|') === 'nanjing|shanghai'
      && !fleet.dockedBaseId && fleet.mission === 'patrol'
      && last && Math.abs(last[0] - edge.mid[0]) < 1e-9 && Math.abs(last[1] - edge.mid[1]) < 1e-9
      && fleet.aiRiverBlockade.untilTurn > st.currentTurn,
      JSON.stringify({ launched: launched.map((x) => [x.mode, x.score]), op: fleet.aiRiverBlockade, last }));
    const wpBefore = JSON.stringify(fleet.waypoints);
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1935, 1);
    check('河川港3b: ミッション中艦隊は通常運用・分離の対象から外れる',
      JSON.stringify(fleet.waypoints) === wpBefore
      && ai.runAiRiverineFleetSeparation(st, 'JP', []).length === 0
      && fleet.aiRiverBlockade?.phase === 'sail');
    // AIターン統合: 分離→封鎖が同ターンでつながる
    const stTurn = mkState('CN');
    warJpCn(stTurn);
    ai.processStrategicAITurn(stTurn, []);
    check('河川港3b: AIターンで分離後の河川側が同ターンに封鎖へ出撃する',
      stTurn.fleets.some((f) => f.owner === 'JP' && f.aiRiverBlockade
        && f.ships.every((sh) => api.fleetRiverineShips({ ships: [sh] }).length)),
      stTurn.fleets.filter((f) => f.owner === 'JP' && f.aiRiverBlockade).map((f) => f.id).join(','));
  }

  // 滞留で封鎖圧が効く（停泊中は効かず、中点滞留で辺通過率が下がる）
  {
    const { st, fleet } = mkJpRiver();
    const shanghai = byIdOf(st).get('shanghai');
    fleet.dockedBaseId = 'shanghai'; fleet.lat = shanghai.lat; fleet.lon = shanghai.lon;
    const passOf = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => e.kind === 'river'
        && [e.from, e.to].sort().join('|') === 'nanjing|shanghai')?.pass;
    const passDocked = passOf();
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    const launched = ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const passBlockade = passOf();
    check('河川港3b: via中点に未停泊・patrolで滞留すると封鎖圧で辺通過率が下がる',
      launched.length === 1 && fleet.aiRiverBlockade?.phase === 'blockade'
      && !fleet.dockedBaseId && fleet.mission === 'patrol' && fleet.waypoints.length === 0
      && passBlockade < passDocked,
      `passDocked=${passDocked} passBlockade=${passBlockade} phase=${fleet.aiRiverBlockade?.phase}`);
  }

  // 撤退条件: 弾薬不足で帰投→帰投先停泊で完了・クールダウン。
  // 燃料不足・停戦・辺両端の自軍化でも帰投へ移る
  {
    const { st, fleet } = mkJpRiver();
    byIdOf(st).get('shanghai').owner = 'JP'; // 帰投先を確保
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    fleet.ammoPct = 50;
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const returning = fleet.aiRiverBlockade?.phase === 'return' && fleet.waypoints.length > 0;
    const shanghai = byIdOf(st).get('shanghai');
    fleet.lat = shanghai.lat; fleet.lon = shanghai.lon; fleet.waypoints = [];
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    check('河川港3b: 弾薬55%未満で撤退し帰投先停泊で完了・クールダウンが入る',
      returning && !fleet.aiRiverBlockade && fleet.dockedBaseId === 'shanghai'
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn,
      `returning=${returning} dock=${fleet.dockedBaseId} cd=${st.aiRiverBlockadeCooldown?.JP}`);
    // クールダウン中は再出撃しない
    fleet.ammoPct = 100;
    check('河川港3b: クールダウン中は新規ミッションを開始しない',
      ai.runAiRiverBlockade(st, 'JP', 1935, 1, []).length === 0 && !fleet.aiRiverBlockade);

    const retreatCases = [
      ['燃料不足', (s, f) => { f.fuel = f.maxFuel * 0.3; }],
      ['停戦', (s) => hist.setPair(s, 'JP', 'CN', { war: false, alignment: 'neutral', relation: 0 })],
      ['辺両端の自軍化', (s) => { byIdOf(s).get('nanjing').owner = 'JP'; }],
      ['作戦期限', (s, f) => { f.aiRiverBlockade.untilTurn = s.currentTurn; }],
    ];
    const retreatOk = retreatCases.every(([name, mutate]) => {
      const c = mkJpRiver();
      byIdOf(c.st).get('shanghai').owner = 'JP';
      const e = edgeOf(c.st, 'shanghai', 'nanjing');
      c.fleet.dockedBaseId = null; c.fleet.lat = e.mid[0]; c.fleet.lon = e.mid[1];
      ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
      if (!c.fleet.aiRiverBlockade) return false;
      mutate(c.st, c.fleet);
      ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
      return !c.fleet.aiRiverBlockade || c.fleet.aiRiverBlockade.phase === 'return';
    });
    check('河川港3b: 燃料不足・停戦・辺両端の自軍化・期限到達で撤退する', retreatOk);
  }

  // 結氷期対象外＋防御的封鎖（アムール・夏は出撃し冬は出ない。
  // 南京の民国河川部隊が上海陥落後に防御的封鎖へ出る）
  {
    const mkSu = (month) => {
      const st = mkState('JP');
      st.eraMonth = month;
      hist.setPair(st, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
      const fleet = st.fleets.find((f) => f.id === 'su_1935_amur');
      st.fleets = [fleet];
      fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
      return { st, fleet };
    };
    const winter = mkSu(1);
    const winterLaunched = ai.runAiRiverBlockade(winter.st, 'SU', 1935, 1, []);
    const summer = mkSu(7);
    const summerLaunched = ai.runAiRiverBlockade(summer.st, 'SU', 1935, 7, []);
    check('河川港3b: 結氷期のアムール辺は対象外で、夏は防御的封鎖に出撃する',
      winterLaunched.length === 0 && !winter.fleet.aiRiverBlockade
      && summerLaunched.length === 1 && summer.fleet.aiRiverBlockade?.mode === 'defensive',
      JSON.stringify({ winter: winterLaunched.length,
        summer: summerLaunched.map((x) => [x.edge.fromId, x.edge.toId, x.mode, x.score]) }));

    const st = mkState('JP');
    warJpCn(st);
    const res = ai.runAiRiverineFleetSeparation(st, 'CN', []);
    const fleet = res.map((r) => r.riverineFleet).find((f) => f.dockedBaseId === 'nanjing')
      || res[0].riverineFleet;
    st.fleets = [fleet];
    byIdOf(st).get('shanghai').owner = 'JP';
    fleet.dockedBaseId = 'nanjing';
    const nanjing = byIdOf(st).get('nanjing');
    fleet.lat = nanjing.lat; fleet.lon = nanjing.lon;
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    const launched = ai.runAiRiverBlockade(st, 'CN', 1935, 1, []);
    check('河川港3b: 自軍河川港の下流辺への防御的封鎖も同じ仕組みで出撃する',
      launched.length === 1 && fleet.aiRiverBlockade?.mode === 'defensive'
      && [fleet.aiRiverBlockade.edgeFromId, fleet.aiRiverBlockade.edgeToId].sort().join('|') === 'nanjing|shanghai',
      JSON.stringify(launched.map((x) => [x.edge.fromId, x.edge.toId, x.mode, x.score])));
  }

  // 艦砲射撃の任意実行（45nm圏の敵河川港・弾薬消費・間隔）と
  // セーブ互換の正規化（異常値・対象辺消失・混成化の安全な解除）
  {
    const st = mkState('JP');
    st.eraMonth = 7;
    hist.setPair(st, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const fleet = st.fleets.find((f) => f.id === 'su_1935_amur');
    const edge = edgeOf(st, 'heihe', 'blagoveshchensk');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    fleet.waypoints = []; fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    fleet.aiRiverBlockade = { edgeFromId: 'heihe', edgeToId: 'blagoveshchensk', phase: 'blockade' };
    st.fleets = [fleet];
    ai.runAiRiverBlockade(st, 'SU', 1935, 7, []);
    check('河川港3b: 滞留中に45nm圏の敵河川港へ艦砲射撃し弾薬を消費する',
      fleet.aiRiverBlockade?.phase === 'blockade'
      && fleet.aiRiverBlockade.lastBombardTurn === st.currentTurn
      && fleet.ammoPct < 100 && fleet.portOpDoneTurn === st.currentTurn
      && Number.isFinite(fleet.aiRiverBlockade.untilTurn),
      `ammo=${fleet.ammoPct} last=${fleet.aiRiverBlockade?.lastBombardTurn}`);

    const c = mkJpRiver();
    const badEdge = { ...c.fleet, id: 'bad_edge', ships: c.fleet.ships.slice(),
      waypoints: [[0, 0]], aiRiverBlockade: { edgeFromId: 'no_such', edgeToId: 'nanjing', phase: 'sail' } };
    const badPhase = { ...c.fleet, id: 'bad_phase', ships: c.fleet.ships.slice(),
      waypoints: [[0, 0]], aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'bogus' } };
    const mixed = { ...c.fleet, id: 'mixed_mission',
      ships: [...c.fleet.ships, { name: '駆逐艦', classKey: 'fubuki_dd' }],
      waypoints: [[0, 0]],
      aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'sail', untilTurn: 'x' } };
    const valid = { ...c.fleet, id: 'valid_mission', ships: c.fleet.ships.slice(),
      dockedBaseId: null, waypoints: [],
      aiRiverBlockade: { edgeFromId: 'nanjing', edgeToId: 'shanghai', phase: 'blockade',
        homeId: 'no_such_base', untilTurn: NaN } };
    const e2 = edgeOf(c.st, 'shanghai', 'nanjing');
    valid.lat = e2.mid[0]; valid.lon = e2.mid[1];
    c.st.fleets = [badEdge, badPhase, mixed, valid];
    c.st.aiRiverBlockadeCooldown = { JP: c.st.currentTurn + 50 }; // 解除直後の再出撃と切り分ける
    ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
    check('河川港3b: セーブ異常値・対象辺消失・混成化は安全に解除し正常分は正規化される',
      !badEdge.aiRiverBlockade && badEdge.waypoints.length === 0
      && !badPhase.aiRiverBlockade && badPhase.waypoints.length === 0
      && !mixed.aiRiverBlockade
      && valid.aiRiverBlockade?.phase === 'blockade'
      && valid.aiRiverBlockade.homeId === null
      && Number.isFinite(valid.aiRiverBlockade.untilTurn)
      && valid.aiRiverBlockade.edgeFromId === e2.fromId);
  }

  // AI造船の河川艦艇解禁: 河川正面がある場合だけ需要・上限の範囲で建造し、
  // kit/railは配備先候補へ現地組立配備する。正面が無ければ建造しない
  {
    const doctrine = { desiredFleetCount: 6,
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'] };
    const boostYards = (st, side) => (st.bases || [])
      .filter((b) => b.owner === side && b.isDockyard)
      .forEach((b) => { b.iron = 9000; b.heavyOil = 9000; b.cement = 9000; b.ammo = 9000; b.machineTools = 900; });
    const tpFleet = (side, base) => ({ id: `tp_${side}`, owner: side, type: 'TP',
      short: '輸送隊', name: '輸送隊', lat: base.lat, lon: base.lon, dockedBaseId: base.id,
      waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      ships: Array.from({ length: 6 }, (_, i) => ({ name: `輸送船${i}`, classKey: 'liberty_tp' })) });

    // ソ連: 対満交戦・夏。シュクヴァル級（kit）がハバロフスク等へ配備される
    const stSu = mkState('JP');
    stSu.eraYear = 1937; stSu.eraMonth = 7;
    hist.setPair(stSu, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const amur = stSu.fleets.find((f) => f.id === 'su_1935_amur');
    stSu.fleets = [amur, tpFleet('SU', byIdOf(stSu).get('vladivostok'))];
    stSu.buildQueue = [];
    boostYards(stSu, 'SU');
    ai.runAiShipbuilding(stSu, 'SU', doctrine, true);
    const riverJobs = (stSu.buildQueue || []).filter((q) => q.owner === 'SU'
      && globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine);
    check('河川港3b: AI造船は河川正面がある場合に河川艦艇を配備先付きで建造する',
      riverJobs.length >= 1
      && riverJobs.every((q) => q.riverDeployBaseId || q.riverDeployChoice === 'yard'),
      JSON.stringify((stSu.buildQueue || []).map((q) => [q.classKey, q.riverDeployBaseId, q.riverDeployChoice])));

    // 上限到達（保有6隻＝目標）では河川艦艇を追加建造しない
    const stCap = mkState('JP');
    stCap.eraYear = 1937; stCap.eraMonth = 7;
    hist.setPair(stCap, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const amurCap = stCap.fleets.find((f) => f.id === 'su_1935_amur');
    amurCap.ships = Array.from({ length: 6 }, (_, i) => ({ name: `モニター${i}`, classKey: 'shkval_monitor' }));
    stCap.fleets = [amurCap, tpFleet('SU', byIdOf(stCap).get('vladivostok'))];
    stCap.buildQueue = [];
    boostYards(stCap, 'SU');
    ai.runAiShipbuilding(stCap, 'SU', doctrine, true);
    check('河川港3b: 河川艦艇が需要目標に達したらAIは追加建造しない',
      !(stCap.buildQueue || []).some((q) => globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine),
      JSON.stringify((stCap.buildQueue || []).map((q) => q.classKey)));

    // 河川正面が無い平時の日本は河川艦艇を建造しない
    const stJp = mkState('CN');
    const jp3 = stJp.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    stJp.fleets = [jp3, tpFleet('JP', byIdOf(stJp).get('kure'))];
    stJp.buildQueue = [];
    boostYards(stJp, 'JP');
    ai.runAiShipbuilding(stJp, 'JP', doctrine, false);
    check('河川港3b: 河川正面が無い陣営は河川艦艇を建造しない',
      !(stJp.buildQueue || []).some((q) => globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine),
      JSON.stringify((stJp.buildQueue || []).map((q) => q.classKey)));

    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3b: wikiにAI河川封鎖とAI河川艦艇建造の説明がある',
      wikiSrc.includes('AI陣営の河川部隊は') && wikiSrc.includes('AIも河川艦艇を新規建造します'));
  }
} catch (e) { check('河川港3b AI遡航封鎖ミッション回帰', false, e.stack); }

// 河川港第3段階3c 河川揚陸・限定版（2026-12-23）回帰:
// 下流河川港の確保（逐次性）・遡航区分全艦適用・受入量港Lv×150名/ターン・
// 水際損害の重さ・AI目標化条件・前線補給の河川港配分・セーブ互換を守る。
console.log('[河川港3c] 河川揚陸・限定版回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: { ammo: 100, food: 100 }
  });

  // 下流未確保では揚陸不可（武漢は南京→九江、重慶は宜昌が壁）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const wuhan = byId.get('wuhan'), chongqing = byId.get('chongqing');
    const fleet = mkFleet('river_atk', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000);
    const chkWuhan = api.riverLandingCheck(st, fleet, wuhan);
    const resWuhan = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    // 南京・九江・武漢を確保しても宜昌が敵なら重慶へは行けない
    ['nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byId.get(id).owner = 'JP'; });
    const upperFleet = mkFleet('river_upper', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], chongqing, 500);
    const chkChongqing = api.riverLandingCheck(st, upperFleet, chongqing);
    check('河川港3c: 下流河川港未確保では河川揚陸できず理由に確保順序が出る',
      !chkWuhan.ok && chkWuhan.reason.includes('南京→九江')
      && !resWuhan.ok && resWuhan.reason.includes('下流河川港')
      && !chkChongqing.ok && chkChongqing.reason.includes('宜昌'),
      `${chkWuhan.reason} / ${chkChongqing.reason}`);
    check('河川港3c: 下流連鎖は南京→九江→武漢→宜昌→万県→重慶の順で定義される',
      api.riverDownstreamChain(chongqing, st.bases).map((b) => b.id).join(',')
        === 'wanxian,yichang,yueyang,wuhan,jiujiang,nanjing'
      && api.riverDownstreamChain(byId.get('nanjing'), st.bases).length === 0
      && api.riverDownstreamChain(byId.get('kalewa'), st.bases).map((b) => b.id).join(',')
        === 'yenangyaung'
      && api.riverDownstreamChain(byId.get('heihe'), st.bases).map((b) => b.id).join(',')
        === 'khabarovsk,komsomolsk');
  }

  // 確保済みでは揚陸可・受入量は港Lv×150名/ターンで共有上限になる
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    wuhan.groundUnits = []; wuhan.groundBattle = null;
    const fleet = mkFleet('river_atk2', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], wuhan, 2000);
    const lift = shipApi.computeLandingLift(fleet, wuhan, st.factions, 10);
    globalThis.SolomonRng.setSeed(20261223);
    const res = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    const liftAfter = shipApi.computeLandingLift(
      mkFleet('river_atk3', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000),
      wuhan, st.factions, 10);
    check('河川港3c: 下流確保済みでは河川揚陸でき受入量は港Lv×150名/ターン',
      lift.riverLanding && lift.beachCapTotal === (wuhan.portLv || 0) * 150 && lift.maxLiftMen <= lift.beachCapTotal
      && res.ok && res.riverLanding && res.maxLiftMen <= (wuhan.portLv || 0) * 150
      && res.totalLandedMen > 0 && res.remainingMen > 0,
      JSON.stringify({ lift: [lift.maxLiftMen, lift.beachCapTotal], res: [res.ok, res.totalLandedMen, res.remainingMen, res.reason] }));
    check('河川港3c: 受入量は同ターンの他艦隊と共有される',
      liftAfter.beachUsedMen > 0 && liftAfter.beachCap === liftAfter.beachCapTotal - liftAfter.beachUsedMen
      && liftAfter.beachCap < liftAfter.beachCapTotal,
      JSON.stringify([liftAfter.beachCap, liftAfter.beachCapTotal, liftAfter.beachUsedMen]));
  }

  // 遡航区分は全艦に適用（上流はPB＋小型TPのみ、中流はCL不可）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    ['nanjing', 'jiujiang', 'wuhan', 'yueyang', 'yichang', 'wanxian'].forEach((id) => { byId.get(id).owner = 'JP'; });
    const chongqing = byId.get('chongqing');
    const ddFleet = mkFleet('river_dd', 'JP', ['mutsuki_dd', 'cn_requisitioned_tp'], chongqing, 500);
    const pbFleet = mkFleet('river_pb', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], chongqing, 500);
    const clFleet = mkFleet('river_cl', 'JP', ['tenryu_cl'], byId.get('jiujiang'), 500);
    byId.get('nanjing').owner = 'JP';
    check('河川港3c: 遡航区分を全艦に適用し上流はPB＋小型TPのみ可',
      !api.riverLandingCheck(st, ddFleet, chongqing).ok
      && api.riverLandingCheck(st, pbFleet, chongqing).ok
      && api.riverLandingCheck(st, pbFleet, chongqing).capMen === (chongqing.portLv || 0) * 150
      && !api.riverLandingCheck(st, clFleet, byId.get('jiujiang')).ok);
  }

  // 水際損害は通常上陸より重い（同じ守備・同じ艦隊で比較）
  {
    const mkDefended = (st, base) => {
      base.owner = 'CN'; base.ammo = 2000; base.food = 2000; base.fuel = 2000;
      base.facilities = { ...(base.facilities || {}),
        coastal: { lv: 3 }, mines: { lv: 2 }, bunker: { lv: 1 }, aa: { lv: 0 } };
      base.groundUnits = [{ id: `${base.id}_def`, name: '守備隊', owner: 'CN',
        category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
      base.groundBattle = null;
      delete base.landingThroughputUsedTurn; delete base.landingThroughputUsedMen;
      delete base.landingThroughputUsedSupply; delete base.landingThroughputWindowEndTurn;
      return base;
    };
    const stRiver = mkState('JP');
    byIdOf(stRiver).get('nanjing').owner = 'JP'; byIdOf(stRiver).get('jiujiang').owner = 'JP';
    const wuhan = mkDefended(stRiver, byIdOf(stRiver).get('wuhan'));
    const riverFleet = mkFleet('river_dmg', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], wuhan, 3000);
    globalThis.SolomonRng.setSeed(777);
    const resRiver = shipApi.executeAmphibiousLanding(riverFleet, wuhan, 'day', 10, stRiver.factions, null, stRiver);
    const stSea = mkState('JP');
    const shanghai = mkDefended(stSea, byIdOf(stSea).get('shanghai'));
    const seaFleet = mkFleet('sea_dmg', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], shanghai, 3000);
    globalThis.SolomonRng.setSeed(777);
    const resSea = shipApi.executeAmphibiousLanding(seaFleet, shanghai, 'day', 10, stSea.factions, null, stSea);
    check('河川港3c: 機雷・沿岸砲の水際損害は通常上陸より重い',
      resRiver.ok && resSea.ok && resRiver.waterCasRate > resSea.waterCasRate,
      `river=${resRiver.waterCasRate} sea=${resSea.waterCasRate}`);
  }

  // 友好河川港への荷下ろしは既存どおり（港Lv1でも受入量の範囲で降ろせる）
  {
    const st = mkState('JP');
    const heihe = byIdOf(st).get('heihe');
    heihe.owner = 'JP'; heihe.portLv = 1; heihe.groundUnits = [];
    const fleet = mkFleet('river_unload', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe, 500);
    const res = api.unloadFleetCargoToBase(fleet, heihe, 10);
    const landedMen = (heihe.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('河川港3c: 友好河川港への荷下ろしは受入量の範囲で従来どおり可',
      res.ok && landedMen === 150
      && (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0) === 350,
      JSON.stringify({ ok: res.ok, landedMen, reason: res.reason }));
  }

  // AI目標化: 下流隣接港確保済み＋揚陸量が守備を上回る場合のみ。
  // 九江が強固でも武漢へ跳ばない（逐次性）
  {
    const mkAiState = (jiujiangDef) => {
      const st = mkState('CN');
      const byId = byIdOf(st);
      st.bases.forEach((b) => { b.owner = 'JP'; });
      byId.get('jiujiang').owner = 'CN'; byId.get('wuhan').owner = 'CN';
      const nanjing = byId.get('nanjing');
      nanjing.groundUnits = [{ id: 'nanjing_garrison', name: '南京守備隊', owner: 'JP',
        category: 'infantry', manpower: 9000, orgPct: 100, equipment: {} }];
      nanjing.ammo = 3000; nanjing.food = 3000;
      byId.get('jiujiang').groundUnits = [{ id: 'jiujiang_def', name: '九江守備隊', owner: 'CN',
        category: 'infantry', manpower: jiujiangDef, orgPct: 100, equipment: {} }];
      byId.get('wuhan').groundUnits = [{ id: 'wuhan_def', name: '武漢守備隊', owner: 'CN',
        category: 'infantry', manpower: 300, orgPct: 100, equipment: {} }];
      const fleet = mkFleet('ai_river_inv', 'JP',
        ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], nanjing, 0);
      fleet.dockedBaseId = 'nanjing'; fleet.troopLoad = null; fleet.cargoLoad = null;
      st.fleets = [fleet];
      st.aiInvasionCooldown = {};
      return { st, fleet };
    };
    const weak = mkAiState(500);
    ai.runAiInvasion(weak.st, 'JP', 1938, 7, []);
    const embarked = (weak.fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
    const lastWp = weak.fleet.waypoints[weak.fleet.waypoints.length - 1];
    const jiujiang = byIdOf(weak.st).get('jiujiang');
    check('河川港3c: AIは下流確保済み＋揚陸量が守備超えの場合に河川港を目標化する',
      weak.fleet.aiInvasionTargetId === 'jiujiang' && embarked > 500
      && lastWp && api.calcNauticalMiles(lastWp[0], lastWp[1], jiujiang.lat, jiujiang.lon) <= 45,
      JSON.stringify({ target: weak.fleet.aiInvasionTargetId, embarked }));
    const strong = mkAiState(20000);
    ai.runAiInvasion(strong.st, 'JP', 1938, 7, []);
    check('河川港3c: AIは守備が揚陸量を上回る河川港を目標化せず下流を跳ばない',
      !strong.fleet.aiInvasionTargetId,
      `target=${strong.fleet.aiInvasionTargetId}`);
    // 進行中に下流港を失えば中止する
    const lost = mkAiState(500);
    ai.runAiInvasion(lost.st, 'JP', 1938, 7, []);
    byIdOf(lost.st).get('nanjing').owner = 'CN';
    ai.runAiInvasion(lost.st, 'JP', 1938, 7, []);
    check('河川港3c: AI河川揚陸は進行中に下流港を失えば中止する',
      !lost.fleet.aiInvasionTargetId);
  }

  // 前線補給配分: 河川港も配分先になる（受入上限は0.6倍）
  {
    const st = mkState('JP');
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.ammo = 0; wuhan.food = 0;
    wuhan.maxStock = { ...(wuhan.maxStock || {}), ammo: 5000, food: 5000 };
    wuhan.groundUnits = [{ id: 'wuhan_jp', name: '武漢駐留隊', owner: 'JP',
      category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }];
    wuhan.groundBattle = { active: true, attackerSide: 'CN', defenderSide: 'JP' };
    const plan = hist.frontlineSupplyPlan(st, 'JP', 1000);
    const entry = plan.find((x) => x.baseId === 'wuhan');
    check('河川港3c: 前線補給配分に河川港が含まれ受入上限は0.6倍',
      Boolean(entry) && entry.throughput === Math.round((30 + 35 * (wuhan.portLv || 0)) * 0.6
        * api.getBasePortTrait(wuhan).throughputMul), // 武漢の港湾個性（第4段階）込み
      JSON.stringify(entry || plan.map((x) => x.baseId)));
  }

  // セーブ互換: 河川揚陸作戦中の状態が往復し判定も維持される
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    const fleet = mkFleet('river_save', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000);
    fleet.aiInvasionTargetId = 'wuhan';
    fleet.aiInvasion = { targetId: 'wuhan', homeId: 'nanjing', phase: 'sail',
      prepTurnsLeft: 1, launchedTurn: 5, embarkedMen: 1000, landedOnce: false };
    st.fleets = [fleet];
    const back = api.importStrategicSaveData(api.exportStrategicSaveData(st));
    const backFleet = (back.fleets || []).find((f) => f.id === 'river_save');
    const backWuhan = (back.bases || []).find((b) => b.id === 'wuhan');
    check('河川港3c: セーブ往復で河川揚陸作戦と下流確保判定が維持される',
      backFleet?.aiInvasionTargetId === 'wuhan' && backWuhan?.riverPort === true
      && api.riverLandingCheck(back, backFleet, backWuhan).ok);
  }

  // プレイヤー向け表示: 揚陸ボタン・不可理由・wiki説明
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3c: 揚陸UIに河川揚陸ボタンと不可理由、wikiに限定条件の説明がある',
      appSrc.includes('河川揚陸不可') && appSrc.includes('riverLandingCheck')
      && appSrc.includes('受入量は小さい（港規模で変動）')
      && !appSrc.includes('受入${(landingTarget.portLv||0)*150}名/ターン')
      && wikiSrc.includes('下流河川港を全て自軍・同盟が確保')
      && wikiSrc.includes('港Lv×150名/ターン'));
  }
} catch (e) { check('河川港3c 河川揚陸・限定版回帰', false, e.stack); }

// 河川港第3段階監査（2026-12-23）回帰: 監査で直した欠陥の再発防止。
console.log('[河川港3監査] 監査修正回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const stock = globalThis.SolomonStrategicStockpile;
  const transport = globalThis.SolomonStrategicTransport;
  const tt = globalThis.SolomonTacticalTransition;
  const mkState = (player = 'JP', warJpCn = false) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    if (warJpCn) hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 10,
    mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: null
  });
  const mkMixed = (id, at, dockedBaseId, extra = {}) => ({
    id, owner: 'UK', type: 'DD', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId, waypoints: [], fuel: 500, maxFuel: 500,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 8,
    ships: [{ name: `${id}砲艦`, classKey: 'uk_insect_gunboat' },
      { name: `${id}駆逐艦`, classKey: 'uk_vw_dd' }],
    ...extra
  });
  const mkJpRiver = () => {
    const st = mkState('CN', true);
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const fleet = res[0].riverineFleet;
    st.fleets = [fleet];
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    return { st, fleet };
  };
  const edgeOf = (st, x, y) => ai.riverBlockadeEdges(st)
    .find((e) => [e.fromId, e.toId].sort().join('|') === [x, y].sort().join('|'));

  // 3a: 内陸河川港から出る海洋艦は河川via経路で帰投する（陸地横断しない）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const fleet = mkMixed('audit_inland', byId.get('nanjing'), 'nanjing');
    st.fleets = [fleet];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    check('河川港3監査: 内陸河川港分離で海洋艦は複数waypointの計画経路で帰投する',
      res.length === 1 && res[0].riverineFleet.dockedBaseId === 'nanjing'
      && !fleet.dockedBaseId && fleet.waypoints.length > 1,
      JSON.stringify(fleet.waypoints));
  }
  // 3a: 容量超過・工事側が詰む修理・沿岸上限外洋上は分離を後回しする
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const capacity = mkMixed('audit_capacity', byId.get('hong_kong'), 'hong_kong', {
      troopLoad: [{ id: 'cap_unit', name: '部隊', owner: 'UK', category: 'infantry', manpower: 180, orgPct: 100, equipment: {} }]
    });
    const repair = mkMixed('audit_repair', byId.get('shanghai'), 'shanghai');
    repair.ships[1].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'shanghai' };
    const offshore = mkMixed('audit_offshore', { lat: 15, lon: 115 }, null);
    st.fleets = [capacity, repair, offshore];
    check('河川港3監査: 容量超過・条約港修理・沿岸上限外洋上では分離しない',
      ai.runAiRiverineFleetSeparation(st, 'UK', []).length === 0
      && st.fleets.every((f) => ai.fleetHasRiverineShips(f)));
  }
  // 3a: 燃料境界値で合計を保存し、名前欠落・再分離でも壊れない
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const zero = mkMixed('audit_zero', hk, 'hong_kong',
      { fuel: -100, maxFuel: 0, baseFuelPerHour: 0 });
    delete zero.name; delete zero.short;
    const one = mkMixed('audit_one', hk, 'hong_kong',
      { fuel: 1, maxFuel: 1, baseFuelPerHour: 1, name: 'X（河川部隊）（河川部隊）', short: 'X河川隊河川隊' });
    st.fleets = [zero, one];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const riverOf = (id) => res.find((r) => r.fleet.id === id)?.riverineFleet;
    const rz = riverOf('audit_zero'), ro = riverOf('audit_one');
    check('河川港3監査: 燃料0/1境界で合計保存し名前欠落・再分離名が壊れない',
      res.length === 2 && rz && ro
      && zero.maxFuel + rz.maxFuel === 0 && zero.fuel + rz.fuel === 0
      && zero.baseFuelPerHour + rz.baseFuelPerHour === 0
      && one.maxFuel + ro.maxFuel === 1 && one.fuel + ro.fuel === 1
      && one.baseFuelPerHour + ro.baseFuelPerHour === 1
      && !rz.name.includes('undefined') && ro.name === 'X（河川部隊）',
      JSON.stringify([zero.maxFuel, rz?.maxFuel, rz?.name, ro?.name]));
  }

  // 3b: 貨物・重損傷・敵港の古い停泊では封鎖へ出撃しない
  {
    const cases = [
      (f) => { f.cargoLoad = { ammo: 1 }; },
      (f) => {
        shipApi.ensureShipState?.(f.ships[0]);
        if (f.ships[0].parts?.[0]) f.ships[0].parts[0].fire = true;
      },
      (f, st) => {
        const nanjing = byIdOf(st).get('nanjing');
        f.dockedBaseId = 'nanjing'; f.lat = nanjing.lat; f.lon = nanjing.lon;
      }
    ];
    const ok = cases.every((mutate) => {
      const { st, fleet } = mkJpRiver();
      mutate(fleet, st);
      return ai.runAiRiverBlockade(st, 'JP', 1935, 1, []).length === 0
        && !fleet.aiRiverBlockade;
    });
    check('河川港3監査: 貨物積載・重損傷・停泊資格なしでは封鎖出撃しない', ok);
  }
  // 3b: 異常セーブの同一辺重複は1件へ正規化されクールダウンが入る
  {
    const { st, fleet } = mkJpRiver();
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    const clones = [0, 1, 2].map((i) => {
      const f = JSON.parse(JSON.stringify(fleet));
      f.id = `audit_dup_${i}`;
      f.dockedBaseId = null; f.lat = edge.mid[0]; f.lon = edge.mid[1];
      f.waypoints = []; f.mission = 'patrol';
      f.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
        phase: 'blockade', homeId: 'shanghai', launchedTurn: st.currentTurn,
        untilTurn: st.currentTurn + 45, mode: 'offensive', lastBombardTurn: 99999 };
      return f;
    });
    st.fleets = clones;
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const kept = clones.filter((f) => f.aiRiverBlockade);
    check('河川港3監査: 同一辺3重封鎖は1件へ正規化され未来の砲撃印も消える',
      kept.length === 1 && kept[0].aiRiverBlockade.lastBombardTurn === undefined
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn,
      `kept=${kept.length} cd=${st.aiRiverBlockadeCooldown?.JP}`);
  }
  // 3b: 同盟の封鎖辺へ重ねず、帰投燃料枯渇と第三国端点で停滞しない
  {
    const allied = mkJpRiver();
    allied.st.fleets.push({ id: 'audit_man', owner: 'MAN', type: 'PB',
      short: '満州河川隊', name: '満州河川隊', lat: 31, lon: 121,
      dockedBaseId: null, waypoints: [], fuel: 500, maxFuel: 500,
      ammoPct: 100, waterPct: 100,
      ships: [{ name: '満州砲艦', classKey: 'seta_gunboat' }],
      aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'blockade' } });
    const alliedOk = ai.runAiRiverBlockade(allied.st, 'JP', 1935, 1, []).length === 0
      && !allied.fleet.aiRiverBlockade;

    const ret = mkJpRiver();
    ret.fleet.dockedBaseId = null; ret.fleet.fuel = 0;
    ret.fleet.waypoints = [[31, 121]];
    ret.fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'return', homeId: 'shanghai', launchedTurn: ret.st.currentTurn,
      untilTurn: ret.st.currentTurn + 45, mode: 'offensive' };
    ai.runAiRiverBlockade(ret.st, 'JP', 1935, 1, []);
    const returnOk = !ret.fleet.aiRiverBlockade && ret.fleet.waypoints.length === 0
      && (ret.fleet.aiRiverineHomeRetryTurn || 0) > ret.st.currentTurn;

    const third = mkJpRiver();
    const edge = edgeOf(third.st, 'shanghai', 'nanjing');
    byIdOf(third.st).get('shanghai').owner = 'US';
    third.fleet.dockedBaseId = null;
    third.fleet.lat = edge.mid[0]; third.fleet.lon = edge.mid[1];
    third.fleet.waypoints = []; third.fleet.mission = 'patrol';
    third.fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'blockade', homeId: 'shanghai', launchedTurn: third.st.currentTurn,
      untilTurn: third.st.currentTurn + 45, mode: 'defensive' };
    ai.runAiRiverBlockade(third.st, 'JP', 1935, 1, []);
    const thirdOk = !third.fleet.aiRiverBlockade
      || (third.fleet.aiRiverBlockade.phase === 'return'
        && third.fleet.aiRiverBlockade.mode === 'offensive');
    check('河川港3監査: 同盟重複回避・帰投燃料枯渇解除・第三国端点撤退',
      alliedOk && returnOk && thirdOk,
      JSON.stringify({ alliedOk, returnOk, thirdOk, op: third.fleet.aiRiverBlockade }));
  }
  // 3b: 侵攻との二重所属では侵攻を先行実行せず封鎖側を解除する
  {
    const { st, fleet } = mkJpRiver();
    fleet.waypoints = [[31, 121]];
    fleet.aiInvasionTargetId = 'nanjing';
    fleet.aiInvasion = { targetId: 'nanjing', phase: 'sail', prepTurnsLeft: 0,
      launchedTurn: st.currentTurn, landedOnce: false };
    fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'sail', homeId: 'shanghai', launchedTurn: st.currentTurn,
      untilTurn: st.currentTurn + 45, mode: 'offensive' };
    ai.runAiInvasion(st, 'JP', 1935, 1, []);
    const before = JSON.stringify(fleet.waypoints);
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    check('河川港3監査: 侵攻・封鎖の二重所属は侵攻航路を保って封鎖を解除する',
      before === '[[31,121]]' && JSON.stringify(fleet.waypoints) === before
      && !fleet.aiRiverBlockade && fleet.aiInvasionTargetId === 'nanjing'
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn);
  }
  // 3b: AI造船は正面のない同盟河川港へ配備せず、弾薬不足では起工しない
  {
    const doctrine = { desiredFleetCount: 6,
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'] };
    const mkBuildState = (ammo) => {
      const st = mkState('CN', true);
      st.eraYear = 1937; st.eraMonth = 7;
      const byId = byIdOf(st);
      const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
      const kure = byId.get('kure');
      const tp = mkFleet('audit_tp', 'JP', Array(6).fill('liberty_tp'), kure);
      tp.dockedBaseId = 'kure';
      st.fleets = [jp3, tp];
      st.buildQueue = [];
      st.bases.filter((b) => b.owner === 'JP' && b.isDockyard).forEach((b) => {
        b.iron = 9000; b.heavyOil = 9000; b.cement = 9000;
        b.ammo = ammo; b.machineTools = 900;
      });
      ai.runAiShipbuilding(st, 'JP', doctrine, true);
      return (st.buildQueue || []).filter((q) => q.owner === 'JP'
        && shipApi.SHIP_CLASSES[q.classKey]?.riverine);
    };
    const jobs = mkBuildState(9000);
    const noAmmoJobs = mkBuildState(0);
    check('河川港3監査: AI河川艦艇を佳木斯・黒河へ死蔵配備せず弾薬も判定する',
      jobs.every((q) => !['jiamusi', 'heihe'].includes(q.riverDeployBaseId))
      && noAmmoJobs.length === 0,
      JSON.stringify({ jobs: jobs.map((q) => [q.classKey, q.riverDeployBaseId, q.riverDeployChoice]),
        noAmmo: noAmmoJobs.map((q) => q.classKey) }));
  }
  // 同種検索: 作戦中艦隊は統合・輸送候補から外れる
  {
    const st = mkState('JP');
    const kure = byIdOf(st).get('kure');
    const target = mkFleet('audit_merge_a', 'JP', ['mutsuki_dd'], kure);
    const donor = mkFleet('audit_merge_b', 'JP', ['liberty_tp'], kure);
    donor.dockedBaseId = 'kure';
    donor.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'sail' };
    st.fleets = [target, donor];
    const merge = shipApi.mergeFleets(target, donor, st);
    const listed = transport.listUnassignedTransportShips(st, 'JP');
    check('河川港3監査: 封鎖中艦隊は統合できず輸送候補にも出ない',
      !merge.ok && !listed.some((x) => x.fleetId === donor.id),
      JSON.stringify({ merge, listed }));
  }

  // 3c: 友好河川港の部隊・機材荷下ろしは受入量を共有する
  {
    const st = mkState('JP');
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundUnits = []; wuhan.groundBattle = null;
    delete wuhan.landingThroughputUsedTurn; delete wuhan.landingThroughputUsedMen;
    delete wuhan.landingThroughputUsedSupply; delete wuhan.landingThroughputWindowEndTurn;
    const f1 = mkFleet('audit_unload1', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan, 1000);
    const f2 = mkFleet('audit_unload2', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan, 1000);
    api.unloadFleetCargoToBase(f1, wuhan, 10);
    api.unloadFleetCargoToBase(f2, wuhan, 10);
    const landed = (wuhan.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('河川港3監査: 友好河川港の部隊荷下ろしは港Lv3でも受入量450名を共有する',
      landed === 450 && wuhan.landingThroughputUsedMen === 450,
      JSON.stringify({ landed, used: wuhan.landingThroughputUsedMen }));
  }
  {
    const st = mkState('JP');
    st.currentTurn = 10;
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundUnits = []; wuhan.groundBattle = null;
    delete wuhan.landingThroughputUsedTurn; delete wuhan.landingThroughputUsedMen;
    delete wuhan.landingThroughputUsedSupply; delete wuhan.landingThroughputWindowEndTurn;
    const mkEqFleet = (id) => {
      const f = mkFleet(id, 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan);
      f.dockedBaseId = 'wuhan';
      f.equipmentCargo = { aircraft: {}, weapons: { type38_rifle: 100 } };
      return f;
    };
    const f1 = mkEqFleet('audit_eq1'), f2 = mkEqFleet('audit_eq2');
    const r1 = stock.unloadFleetEquipmentToBase(st, f1, wuhan);
    const r2 = stock.unloadFleetEquipmentToBase(st, f2, wuhan);
    check('河川港3監査: 機材荷下ろしは物資枠195を共有し実施済み印も付く',
      r1.ok && !r2.ok && f1.portOpDoneTurn === 10
      && wuhan.landingThroughputUsedSupply === 195
      && f1.equipmentCargo.weapons.type38_rifle === 61,
      JSON.stringify({ r1, r2, used: wuhan.landingThroughputUsedSupply,
        left: f1.equipmentCargo.weapons.type38_rifle }));
  }
  // 3c: 戦術抽出でも受入量ウィンドウは72時間維持される
  {
    const st = mkState('JP');
    const nanjing = byIdOf(st).get('nanjing');
    delete nanjing.landingThroughputUsedTurn; delete nanjing.landingThroughputUsedMen;
    delete nanjing.landingThroughputUsedSupply; delete nanjing.landingThroughputWindowEndTurn;
    const fleet = mkFleet('audit_tac', 'JP', ['mutsuki_dd'], nanjing, 500);
    st.fleets = [fleet];
    const tac = tt.extractEncounter(st, { id: 'audit_enc', zoneId: 'audit',
      battleName: '監査海戦', fleetIds: [fleet.id], baseIds: ['nanjing'],
      lat: nanjing.lat, lon: nanjing.lon, sideAOwners: ['JP'], sideBOwners: ['CN'] });
    const tacBase = tac.bases.find((b) => b.id === 'nanjing');
    check('河川港3監査: 戦術抽出時に河川港受入量ウィンドウが72時間へ張られる',
      tacBase?.landingThroughputWindowEndTurn === 72
      && tacBase.landingThroughputUsedTurn === 1
      && tacBase.landingThroughputUsedMen === 0,
      JSON.stringify(tacBase && [tacBase.landingThroughputUsedTurn,
        tacBase.landingThroughputUsedMen, tacBase.landingThroughputWindowEndTurn]));
  }
  // 3c: 使用権港は確保に数え、地上戦中の下流港は確保に数えない
  {
    const st = mkState('JP', true);
    const byId = byIdOf(st);
    const nanjing = byId.get('nanjing'), jiujiang = byId.get('jiujiang');
    const wuhan = byId.get('wuhan');
    nanjing.owner = 'CN'; nanjing.accessOwner = 'JP'; nanjing.groundBattle = null;
    jiujiang.owner = 'JP'; jiujiang.groundBattle = { active: true };
    const fleet = mkFleet('audit_downstream', 'JP',
      ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 500);
    const blocked = api.riverLandingCheck(st, fleet, wuhan);
    jiujiang.groundBattle = null;
    const allowed = api.riverLandingCheck(st, fleet, wuhan);
    check('河川港3監査: 使用権港は確保、地上戦中の下流港は未確保として扱う',
      !blocked.ok && blocked.reason.includes('九江') && allowed.ok,
      `${blocked.reason} / ${allowed.reason || 'ok'}`);
  }
  // 3c: 受入量枯渇は種別付きで返り、UI/wiki表示も監査修正どおり
  {
    const st = mkState('JP', true);
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    wuhan.landingThroughputUsedTurn = 10;
    wuhan.landingThroughputUsedMen = 450;
    wuhan.landingThroughputUsedSupply = 0;
    delete wuhan.landingThroughputWindowEndTurn;
    const fleet = mkFleet('audit_throughput', 'JP',
      ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 500);
    const res = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3監査: 受入量枯渇は待機種別で返り橋頭堡補給・戦術理由・wikiが一致する',
      !res.ok && res.code === 'throughput'
      && aiSrc.includes("r.code === 'throughput'")
      && aiSrc.includes('sequentialRiver')
      && appSrc.includes('橋頭堡補給揚陸') && appSrc.includes('hasCargoLoad')
      && tacSrc.includes('河川揚陸（受入量は小さい）') && tacSrc.includes('blockedRiverB')
      && wikiSrc.includes('遡航や艦砲射撃自体は下流未確保でもできます')
      && !wikiSrc.includes('三峡を素通りすることはできません'),
      JSON.stringify(res));
  }
} catch (e) { check('河川港3監査 監査修正回帰', false, e.stack); }


// 河川港第3段階 判断待ち全件の推し案実装（2026-12-23）回帰:
// 結氷期揚陸制限・封鎖スコア推定帯・前線補給と定期輸送の二重取り防止・
// 使用権港統一・次回監査項目（混成合流警告／索敵推定写し／配備救済／
// 建造役割優先度／候補順／準備砲撃前提／戦術艦砲射撃／受入量正規化）。
console.log('[河川港3判断待ち] 推し案実装回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const stock = globalThis.SolomonStrategicStockpile;
  const transport = globalThis.SolomonStrategicTransport;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 10,
    mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: null
  });

  // 2. 結氷期: 敵河川港揚陸・友好荷下ろし・機材・AI目標化を止め、夏は可
  {
    const st = mkState('JP');
    hist.setPair(st, 'JP', 'SU', { war: true, alignment: 'hostile', relation: -100 });
    const byId = byIdOf(st);
    byId.get('komsomolsk').owner = 'JP'; byId.get('komsomolsk').groundBattle = null;
    const khab = byId.get('khabarovsk');
    const fleet = mkFleet('frozen_atk', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], khab, 500);
    st.eraMonth = 1;
    const winterChk = api.riverLandingCheck(st, fleet, khab);
    const winterRes = shipApi.executeAmphibiousLanding(fleet, khab, 'day', 10, st.factions, null, st);
    st.eraMonth = 7;
    const summerChk = api.riverLandingCheck(st, fleet, khab);
    check('河川港3判断待ち: 結氷期は河川揚陸不可で理由に結氷が出て夏は可',
      !winterChk.ok && winterChk.frozen && winterChk.reason.includes('結氷期')
      && !winterRes.ok && winterRes.reason.includes('結氷期') && summerChk.ok,
      `${winterChk.reason} / summer=${summerChk.ok}`);

    const st2 = mkState('JP');
    st2.eraMonth = 2;
    const heihe = byIdOf(st2).get('heihe');
    heihe.owner = 'JP'; heihe.groundUnits = [];
    const unloadFleet = mkFleet('frozen_unload', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe, 300);
    unloadFleet.cargoLoad = { ammo: 50 };
    const unloadRes = api.unloadFleetCargoToBase(unloadFleet, heihe, 10, st2);
    const eqFleet = mkFleet('frozen_eq', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe);
    eqFleet.dockedBaseId = 'heihe';
    eqFleet.equipmentCargo = { aircraft: {}, weapons: { type38_rifle: 10 } };
    st2.currentTurn = 10;
    const eqRes = stock.unloadFleetEquipmentToBase(st2, eqFleet, heihe);
    st2.eraMonth = 8;
    const summerUnload = api.unloadFleetCargoToBase(unloadFleet, heihe, 11, st2);
    check('河川港3判断待ち: 友好河川港への荷下ろし・機材も結氷期は止まり夏は可',
      !unloadRes.ok && unloadRes.frozen && !eqRes.ok && eqRes.frozen && summerUnload.ok,
      JSON.stringify([unloadRes.reason, eqRes.reason, summerUnload.ok]));
  }

  // 3. 封鎖スコア推定帯: 敵在庫を大きく変えてもスコアが変わらない
  {
    const mkJpRiver = () => {
      const st = mkState('CN');
      hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
      const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
      const fleet = res[0].riverineFleet;
      st.fleets = [fleet];
      fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
      return { st, fleet };
    };
    const a = mkJpRiver();
    const scoreA = ai.runAiRiverBlockade(a.st, 'JP', 1935, 1, [])[0]?.score;
    const b = mkJpRiver();
    const nanjing = byIdOf(b.st).get('nanjing');
    nanjing.ammo = 99999; nanjing.food = 99999; nanjing.cement = 99999; nanjing.iron = 99999;
    const scoreB = ai.runAiRiverBlockade(b.st, 'JP', 1935, 1, [])[0]?.score;
    check('河川港3判断待ち: 封鎖スコアは敵在庫の正確値に依存しない（推定帯）',
      Number.isFinite(scoreA) && scoreA === scoreB, `a=${scoreA} b=${scoreB}`);
  }

  // 5. 前線補給: 到着見込みの定期輸送分を不足から差し引く
  {
    const mkFront = (withConvoy) => {
      const st = mkState('JP');
      hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
      const wuhan = byIdOf(st).get('wuhan');
      wuhan.owner = 'JP'; wuhan.ammo = 0; wuhan.food = 0;
      wuhan.maxStock = { ...(wuhan.maxStock || {}), ammo: 5000, food: 5000 };
      wuhan.groundUnits = [{ id: 'wuhan_jp2', name: '武漢駐留隊', owner: 'JP',
        category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }];
      wuhan.groundBattle = { active: true, attackerSide: 'CN', defenderSide: 'JP' };
      if (withConvoy) {
        const convoyFleet = mkFleet('front_convoy', 'JP', ['liberty_tp'], wuhan);
        convoyFleet.cargoLoad = { ammo: 100000, food: 100000 };
        st.fleets = [convoyFleet];
        st.autoConvoys = [{ id: 'front_route', owner: 'JP', fleetId: convoyFleet.id,
          fromBaseId: 'shanghai', toBaseId: 'wuhan', phase: 'outbound',
          active: true, departedTurn: (st.currentTurn || 1) - 1 }];
      }
      return hist.frontlineSupplyPlan(st, 'JP', 1000).find((x) => x.baseId === 'wuhan');
    };
    const without = mkFront(false);
    const withC = mkFront(true);
    check('河川港3判断待ち: 前線補給は到着見込みの定期輸送分を差し引き二重取りしない',
      Boolean(without) && (without.ammo > 0 || without.food > 0) && !withC,
      JSON.stringify({ without, withC }));
  }

  // 6. 使用権港: 補給・荷下ろし・定期輸送宛先・修理が認められる
  {
    const st = mkState('JP');
    const saigon = byIdOf(st).get('saigon');
    saigon.owner = 'FR'; saigon.accessOwner = 'JP'; saigon.groundUnits = [];
    st.bases.forEach((b) => { if (b.owner === 'FR') b.accessOwner = 'JP'; });
    saigon.ammo = 5000; saigon.food = 5000; saigon.water = 5000;
    saigon.heavyOil = 5000; saigon.diesel = 5000; saigon.coal = 5000;
    const fleet = mkFleet('access_fleet', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], saigon, 300);
    fleet.dockedBaseId = 'saigon'; fleet.fuel = 100; fleet.ammoPct = 40;
    const resupply = api.resupplyFleetAtBase(fleet, saigon, 10, st);
    fleet.portOpDoneTurn = 0;
    const unload = api.unloadFleetCargoToBase(fleet, saigon, 11, st);
    const tpFleet = mkFleet('access_tp', 'JP', ['cn_requisitioned_tp'], byIdOf(st).get('phnom_penh'));
    tpFleet.dockedBaseId = 'phnom_penh';
    st.fleets = [fleet, tpFleet];
    const route = transport.createAutoConvoyRoute(st, { owner: 'JP', fleetId: tpFleet.id,
      fromBaseId: 'phnom_penh', toBaseId: 'saigon', outboundResources: ['ammo'] });
    check('河川港3判断待ち: 使用権港で補給・荷下ろし・定期輸送宛先が認められる',
      resupply.ok && !resupply.treaty && unload.ok && route.ok,
      JSON.stringify({ resupply, unload: unload.reason, route: route.reason }));
  }

  // 7a. 索敵推定の写し: AI分離・プレイヤー分離とも隻数比で按分される
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mixed = { id: 'intel_mixed', owner: 'UK', type: 'DD', short: '混成隊',
      name: '混成隊', lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong',
      waypoints: [], fuel: 500, maxFuel: 500, ammoPct: 100, waterPct: 100,
      baseFuelPerHour: 8,
      ships: [{ name: '砲艦', classKey: 'uk_insect_gunboat' },
        { name: '駆逐艦', classKey: 'uk_vw_dd' }],
      intel: { JP: { visible: true, everSpotted: true, detailLevel: 2,
        estimatedCount: 10, estimatedRoles: '旧推定', misidentifiedNote: '旧誤認' } },
      knownBy: { JP: true } };
    st.fleets = [mixed];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const river = res[0]?.riverineFleet;
    const aiOk = river && river.intel.JP.estimatedCount === 5
      && mixed.intel.JP.estimatedCount === 5
      && river.intel.JP.estimatedRoles === '';

    const src = mkFleet('intel_split', 'JP', ['mutsuki_dd', 'mutsuki_dd', 'mutsuki_dd', 'mutsuki_dd'], hk);
    src.intel = { CN: { visible: true, everSpotted: true, detailLevel: 2,
      estimatedCount: 8, estimatedRoles: '旧推定', misidentifiedNote: '' } };
    src.knownBy = { CN: true };
    const splitRes = shipApi.splitFleet(src, [0], { fleets: [src], autoConvoys: [] });
    const playerOk = splitRes.ok && splitRes.newFleet.intel.CN.estimatedCount === 2
      && src.intel.CN.estimatedCount === 6;
    check('河川港3判断待ち: 分離時の索敵推定は隻数比で按分され水増しされない',
      aiOk && playerOk,
      JSON.stringify({ river: river?.intel?.JP, main: mixed.intel.JP,
        det: splitRes.newFleet?.intel?.CN, src: src.intel.CN }));
  }

  // 7b. 配備救済: 長期待機ジョブは工廠で就役する
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const kure = byId.get('kure');
    st.bases.forEach((b) => { if (b.riverPort) { b.owner = 'CN'; delete b.accessOwner; } });
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    st.buildQueue = [{ id: 'wait_job', owner: 'JP', baseId: 'kure',
      classKey: 'seta_gunboat', shipName: '待機砲艦', daysLeft: 0, totalDays: 60,
      riverDeployChoice: 'deploy', riverDeployBaseId: 'wuhan',
      waitingRiverDeploy: true, riverDeployWaitTurns: 39 }];
    const econ = globalThis.SolomonStrategicEconomy;
    const logs = [];
    econ.processStrategicTurn(st, logs);
    const commissioned = (st.fleets || []).some((f) => (f.ships || [])
      .some((sh) => sh.name === '待機砲艦'));
    check('河川港3判断待ち: 配備予約が解けないジョブは長期待機後に工廠で就役する',
      commissioned && !(st.buildQueue || []).some((q) => q.id === 'wait_job'),
      JSON.stringify({ commissioned, queue: (st.buildQueue || []).map((q) => q.id) }));
  }

  // 7c. 戦術艦砲射撃対象に河川港が入り、混成合流警告が戦術画面にある
  {
    const st = mkState('JP');
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.knownBy = { ...(wuhan.knownBy || {}), JP: true };
    const fleet = mkFleet('tac_bombard', 'JP', ['mutsuki_dd'], wuhan);
    const found = api.findNearbyEnemyBase(fleet, 15, st.bases, 'JP');
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    check('河川港3判断待ち: 戦術画面で河川港が艦砲射撃対象になり混成合流警告がある',
      found?.base?.id === 'wuhan' && tacSrc.includes('河川艦艇混成')
      && tacSrc.includes('（河川港）'),
      JSON.stringify(found?.base?.id));
    // ソロモン3点（2026-12-28）: 上陸不可でも沿岸港は砲撃対象、内陸と
    // 遡航区分外の河川港は対象外のまま（緩和の副作用固定）
    const bbFleet = mkFleet('tac_bombard_bb', 'JP', ['kongo_bb'], wuhan);
    const coastalNoLand = { id: 'coastal_noland', owner: 'CN', lat: wuhan.lat, lon: wuhan.lon,
      canLand: false, portLv: 2, riverPort: false, knownBy: { JP: true } };
    const inlandNoPort = { ...coastalNoLand, id: 'inland_noport', portLv: 0 };
    check('艦砲射撃対象: 上陸不可の沿岸港は可・内陸港なしと遡航区分外河川港は不可',
      api.findNearbyEnemyBase(bbFleet, 15, [coastalNoLand], 'JP')?.base?.id === 'coastal_noland'
      && api.findNearbyEnemyBase(bbFleet, 15, [inlandNoPort], 'JP') == null
      && api.findNearbyEnemyBase(bbFleet, 15, st.bases, 'JP')?.base?.id !== 'wuhan');
  }

  // 7d. 異常セーブの受入量記録が正規化される
  {
    const st = mkState('JP');
    st.currentTurn = 20;
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.landingThroughputUsedTurn = 9999;
    wuhan.landingThroughputUsedMen = -50;
    wuhan.landingThroughputUsedSupply = 'x';
    wuhan.landingThroughputWindowEndTurn = 72;
    const nanjing = byIdOf(st).get('nanjing');
    nanjing.landingThroughputUsedTurn = 20;
    nanjing.landingThroughputUsedMen = 999999;
    nanjing.landingThroughputUsedSupply = 999999;
    const back = api.importStrategicSaveData(api.exportStrategicSaveData(st));
    const backWuhan = back.bases.find((b) => b.id === 'wuhan');
    const backNanjing = back.bases.find((b) => b.id === 'nanjing');
    check('河川港3判断待ち: 異常セーブの受入量記録は未来・負数・上限超過が正規化される',
      backWuhan.landingThroughputUsedTurn === undefined
      && backWuhan.landingThroughputWindowEndTurn === undefined
      && backNanjing.landingThroughputUsedMen === (backNanjing.portLv || 0) * 150
      && backNanjing.landingThroughputUsedSupply
        === Math.round((backNanjing.portLv || 0) * 150 * 0.30) + 60,
      JSON.stringify([backWuhan.landingThroughputUsedTurn,
        backNanjing.landingThroughputUsedMen, backNanjing.landingThroughputUsedSupply]));
  }

  // 8. wikiに抽象化・結氷・使用権港の明示がある
  {
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3判断待ち: wikiにプノンペン抽象化・結氷期・使用権港の明示がある',
      wikiSrc.includes('プノンペンの下流は、仏印の入口としてサイゴンに結んでいます')
      && wikiSrc.includes('江陰のような河口閉塞線')
      && wikiSrc.includes('結氷期（11月〜4月）には河川が凍結')
      && wikiSrc.includes('使用権のある港では停泊の維持')
      && aiSrc.includes('fleetHasRiverineShips(b.f)')
      && aiSrc.includes('fleetGunPower'));
  }
} catch (e) { check('河川港3判断待ち 推し案実装回帰', false, e.stack); }

};
