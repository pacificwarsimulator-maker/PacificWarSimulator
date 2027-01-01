'use strict';
// スモークテスト分割: catalog: tier3・横画面・陳腐化・河川港・改装経路（tools/smoke/catalog.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
  // tier3生産ゼロ化（2026-12-19）: 固有産出ゼロ・糧食真水は人口連動・施設産出は残る・旧セーブ遡及
  try {
    const stT3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const t3 = stT3.bases.filter((b) => b.tier >= 3);
    const bal = world.BASE_PRODUCTION_BALANCE;
    const foodCap = (b) => (b.waterSource === 'none' ? bal.tier3AtollFoodBase : bal.tier3FoodWaterBase) + Math.round((b.population || 0) * bal.tier3FoodWaterPer10k);
    const urbanInnate = (b) => ((b.population || 0) >= bal.urbanTier3PopThreshold && !(b.industry.cementPlant > 0)
      ? Math.min(bal.urbanTier3CementCap, Math.round((b.population || 0) * bal.urbanTier3CementPer10k)) /* 判断3 */ : 0);
    check('tier3生産ゼロ化: 固有セメントは都市型地方建材のみ、燃料ゼロ、糧食真水は人口連動、施設産出は残る',
      t3.length === 334 /* 日本本土7件tier3 */ && t3.every((b) => b.innateCementProd === urbanInnate(b) && b.prodPerTurn.fuel === 0
        && b.prodPerTurn.cement === b.innateCementProd + (b.industry.cementPlant || 0) * 40
        && b.prodPerTurn.food <= foodCap(b)
        && b.prodPerTurn.water <= (b.waterSource === 'none' ? bal.tier3NoWaterProd : foodCap(b)))
      && stT3.bases.filter((b) => b.tier < 3).every((b) => b.innateCementProd >= 0
        && b.innateCementProd <= bal.cementInnatePopBase + Math.round(b.population || 0) && b.prodPerTurn.fuel === 0)
      && t3.some((b) => (b.industry.cementPlant || 0) > 0 && b.prodPerTurn.cement > 0)
      && ['tangshan', 'padang', 'melbourne', 'sydney', 'newcastle_au', 'auckland', 'manila', 'cebu', 'hakodate'].every((id) => (stT3.bases.find((b) => b.id === id)?.industry.cementPlant || 0) >= 1)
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
    check('横画面: 実地図幅441x359・392x319で全450拠点を中心に置いてもラベル脱落ゼロ（興南・京都・熊本含む）',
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
    // 文字幅キャッシュ汚染の排除（監査2026-12-24）: 先行チェックのモック（1文字8px固定）で
    // 温まったキャッシュを使うと実フォント相当モックの計測にならず、脱落が実態より少なく見える
    globalThis.SolomonMapHelpers.clearTextWidthCache();
    const home441 = drawHome(441, 359), home392 = drawHome(392, 319);
    check('横画面残課題: 初期表示ラベル脱落が441幅・392幅とも0件（最終フォールバック走査、実フォント相当計測）',
      home441.length === 0 && home392.length === 0, `441=${home441.join(',')} 392=${home392.join(',')}`);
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
      cl16.clusters.length <= 27 /* 中国本土第2群でクラスタ+1 */ && cl16.labelled >= cl16.onScreen - 5 /* 全拠点点検2026-12-25のtier分布変更で1件増 */ && cl10.labelled >= cl10.onScreen - 6 /* 中国本土第2群監査修正でラベル配置が変化 */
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
  check('陳腐化: 九〇艦戦は1937年まで・後継は九六艦戦、BT-5は1940年まで・後継はT-34/76、若竹型は1937年まで・後継は吹雪型',
    win('aircraft', 'a2n_90', 'JP').maxYear === 1937 && win('aircraft', 'a2n_90', 'JP').successorKey === 'a5m_96'
    && win('ground', 'su_bt5', 'SU').maxYear === 1940 && win('ground', 'su_bt5', 'SU').successorKey === 'su_t34_76'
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
    return rp.length === 36 /* 拠点追加第2段階で河川港+2 */ && rp.every((b) => b.portLv > 0 && b.riverClass && b.canLand === false)
      && riverEntries.length === 60 && riverEntries.every((r) => r.riverClass);
  });
  check('河川港第1段階: 全シナリオで河川港36件は港Lv>0・区分あり・canLand=false（河川揚陸は別判定）、河川辺30辺生成',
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
    setaPlan.ok && JSON.stringify(setaPlan.path) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yueyang', 'yichang', 'wanxian', 'chongqing'])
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


// 全体チェック（2026-12-24）: 改装形態4艦級の到達経路と改装専用化。
try {
  const ships = globalThis.SolomonShips;
  const pairs = [['chitose_cs', 'chitose_carrier_refit', 'chitose_cvl'],
    ['mogami_ca', 'mogami_aviation_refit', 'mogami_aviation_ca'],
    ['takao_early_ca', 'maya_aa_refit', 'maya_aa_ca'],
    ['nagara_cl', 'isuzu_aa_refit', 'isuzu_aa_cl']];
  check('全体チェック: 千歳/最上航空/摩耶/五十鈴は改装でのみ到達し新造不可',
    pairs.every(([from, preset, to]) => (ships.SHIP_CLASSES[from].refitOptions || []).includes(preset)
      && ships.REFIT_PRESETS[preset].convertMap[from] === to
      && ships.REFIT_PRESETS[preset].cappedTarget === true
      && world.getProductionWindow('ship', to, 'JP')?.refitOnly === true
      && world.getProductionWindow('ship', to, 'JP')?.noNewBuild === true));
} catch (e) { check('全体チェック改装経路回帰', false, e.stack); }

// 保守性（2026-12-24）: 定数単一化・モジュール分割・confirmDialog二重クリック・
// セーブ異常値残留の回帰
try {
  const consts = globalThis.SolomonConstants;
  check('保守性: 陣営リストと備蓄上限の正本は SolomonConstants で logistics と同一参照',
    consts.ALL_FACTIONS.length === 13 && api.ALL_FACTIONS === consts.ALL_FACTIONS
    && consts.STOCK_CAP_FALLBACK === 99999 && api.capOf({}, 'iron') === consts.STOCK_CAP_FALLBACK
    && api.capOf({ iron: 0 }, 'iron') === 0);
  // 保守性・軽量化（2026-12-25）: 物資キー正本の順序一致とキャッシュ間引き
  const trimProbe = new Map(Array.from({ length: 101 }, (_, i) => [i, i]));
  consts.trimCache(trimProbe, 100);
  const trimHuge = new Map(Array.from({ length: 10000 }, (_, i) => [i, i]));
  consts.trimCache(trimHuge, 4);
  const trimInvalid = new Map([[1, 1], [2, 2]]);
  consts.trimCache(trimInvalid, NaN);
  consts.trimCache(null, 4);
  check('保守性: 物資15種キーの正本が RESOURCE_TYPES と同順で燃料4種が先頭',
    consts.RESOURCE_KEYS.join() === world.RESOURCE_TYPES.map((r) => r.key).join()
    && consts.FUEL_KEYS.join() === 'crudeOil,heavyOil,diesel,avgas'
    && Object.isFrozen(consts.RESOURCE_KEYS) && Object.isFrozen(consts.FUEL_KEYS)
    && Object.isFrozen(consts.ALL_FACTIONS)
    && trimProbe.size === 76 && !trimProbe.has(0) && trimProbe.has(100)
    && trimHuge.size <= 4 && trimInvalid.size === 2);
  // 保守性・軽量化（2026-12-27）: 空母ロール・改装キー・損傷カテゴリの正本化
  check('保守性: 空母ロール・改装キー・損傷カテゴリの正本が凍結され順序不変',
    consts.CARRIER_ROLES.join() === 'CV,CVL,CVE'
    && consts.SHIP_MOD_KEYS.join() === 'mods,refits,fieldMods'
    && consts.DAMAGE_CATEGORIES.join() === 'gun,torp,bomb,strafe,depth,mine,fire,flood,explosion,other'
    && Object.isFrozen(consts.CARRIER_ROLES) && Object.isFrozen(consts.SHIP_MOD_KEYS)
    && Object.isFrozen(consts.DAMAGE_CATEGORIES)
    && world.RESOURCE_CATEGORIES[0].keys.join() === consts.FUEL_KEYS.join()
    && consts.TRANSPORT_SHIP_ROLES.join() === 'TP,AO,LSV,APD,AF'
    && Object.isFrozen(consts.TRANSPORT_SHIP_ROLES)
    && consts.STRATEGIC_TURN_HOURS === 72 && consts.TACTICAL_MAX_TURN === 72);
  // 保守性・軽量化（2026-12-28）: hourTurn換算ヘルパーと諸元二分リスト
  check('保守性: hourTurn換算ヘルパーが従来式と同値（丸め・境界・フォールバック）',
    consts.strategicHourTurn(3) === 216 && consts.strategicHourTurn(3, 5) === 221
    && consts.strategicTurnFromHourBase(216, 9) === 3
    && consts.strategicTurnFromHourBase(250, 9) === 3
    && consts.strategicTurnFromHourBase(0, 9) === 9
    && consts.strategicTurnFromHourBase(null, Number.MAX_SAFE_INTEGER) === Number.MAX_SAFE_INTEGER
    && consts.strategicTurnFromHourTurn(72) === 72
    && consts.strategicTurnFromHourTurn(73) === 1
    && consts.strategicTurnFromHourTurn(221) === 3
    && consts.strategicTurnFromHourTurn(1) === 1
    && consts.hoursToStrategicTurnsCeil(72, 0) === 1
    && consts.hoursToStrategicTurnsCeil(73, 0) === 2
    && consts.hoursToStrategicTurnsCeil(0, 0) === 0
    && consts.hoursToStrategicTurnsCeil(0, 1) === 1
    && consts.hoursToStrategicTurnsCeil(-200, 1) === 1
    // 監査補強（2026-12-28）: round半端・floor境界・負数・非数も従来式どおり
    && consts.strategicTurnFromHourBase(108, 9) === 2
    && consts.strategicTurnFromHourBase(36, 9) === 1
    && consts.strategicTurnFromHourBase(-216, 9) === 1
    && consts.strategicTurnFromHourTurn(143) === 1
    && consts.strategicTurnFromHourTurn(144) === 2
    && consts.hoursToStrategicTurnsCeil(NaN, 1) === 1);
  check('保守性: 諸元二分リストが凍結され従来の直書きと同順（FR・SUはどちらにも含めない）',
    consts.SPEC_AXIS_FACTIONS.join() === 'JP,IT,DE,MAN,TH'
    && consts.SPEC_ALLIED_FACTIONS.join() === 'US,UK,NL,AU,CN,CCP'
    && Object.isFrozen(consts.SPEC_AXIS_FACTIONS) && Object.isFrozen(consts.SPEC_ALLIED_FACTIONS)
    && !consts.SPEC_AXIS_FACTIONS.includes('FR') && !consts.SPEC_ALLIED_FACTIONS.includes('FR')
    && !consts.SPEC_AXIS_FACTIONS.includes('SU') && !consts.SPEC_ALLIED_FACTIONS.includes('SU')
    // 値は同一でも意味が違う原爆消費グループ・外交フォールバックは別定数（参照も別）
    && consts.ATOMIC_USE_GROUP_AXIS.join() === 'JP,IT,DE,MAN,TH'
    && consts.ATOMIC_USE_GROUP_ALLIED.join() === 'US,UK,NL,AU,CN,CCP'
    && consts.FALLBACK_ALLIANCE_AXIS.join() === 'JP,IT,DE,MAN,TH'
    && consts.FALLBACK_ALLIANCE_ALLIED.join() === 'US,UK,NL,AU,CN,CCP'
    && consts.ATOMIC_USE_GROUP_AXIS !== consts.SPEC_AXIS_FACTIONS
    && consts.FALLBACK_ALLIANCE_AXIS !== consts.SPEC_AXIS_FACTIONS
    && consts.ATOMIC_USE_GROUP_ALLIED !== consts.SPEC_ALLIED_FACTIONS
    && consts.FALLBACK_ALLIANCE_ALLIED !== consts.SPEC_ALLIED_FACTIONS
    && consts.ATOMIC_USE_GROUP_AXIS !== consts.FALLBACK_ALLIANCE_AXIS
    && consts.ATOMIC_USE_GROUP_ALLIED !== consts.FALLBACK_ALLIANCE_ALLIED
    && Object.isFrozen(consts.ATOMIC_USE_GROUP_AXIS) && Object.isFrozen(consts.ATOMIC_USE_GROUP_ALLIED)
    && Object.isFrozen(consts.FALLBACK_ALLIANCE_AXIS) && Object.isFrozen(consts.FALLBACK_ALLIANCE_ALLIED));
  check('保守性: 河川艦隊分離の切り出し後も公開APIと再試行間隔を維持',
    typeof globalThis.SolomonStrategicAIRiverine.runAiRiverineFleetSeparation === 'function'
    && typeof globalThis.SolomonStrategicAI.runAiRiverineFleetSeparation === 'function'
    && typeof globalThis.SolomonStrategicAI.fleetHasRiverineShips === 'function'
    && globalThis.SolomonStrategicAIRiverine.RIVERINE_HOME_RETRY_TURNS === 6
    && globalThis.SolomonStrategicAI.fleetHasRiverineShips({ ships: [] }) === false
    && globalThis.SolomonStrategicAI.runAiRiverineFleetSeparation === globalThis.SolomonStrategicAIRiverine.runAiRiverineFleetSeparation
    && globalThis.SolomonStrategicAI.fleetHasRiverineShips === globalThis.SolomonStrategicAIRiverine.fleetHasRiverineShips);
  // 切り出しモジュールの全キー照合: ホストへ再公開される名前は同一参照、
  // 再公開されない名前は内部専用リストと完全一致すること（公開APIの増減も固定）。
  const splitRefBad = (host, mod, internalOnly) => Object.keys(mod).filter((k) =>
    internalOnly.includes(k) ? k in host : host[k] !== mod[k])
    .concat(internalOnly.filter((k) => !(k in mod)));
  const splitRefCases = [
    ['AI人格・学習・士気', globalThis.SolomonStrategicAI, globalThis.SolomonStrategicAIPersonality,
      ['AI_PERSONALITY_NEUTRAL', 'isFactionAtWarWithAnyone']],
    ['AI輸入・供与補充', globalThis.SolomonStrategicAI, globalThis.SolomonStrategicAIImport,
      ['IMPORT_SUPPLIERS', 'IMPORT_BASE_RATE', 'IMPORT_POOL_COST']],
    ['航空損傷・修理', globalThis.SolomonLogistics, globalThis.SolomonAirDamageRepair, []],
    ['同盟国要請', globalThis.SolomonHistorical, globalThis.SolomonAllyRequests,
      ['ALLY_REQUEST_OPTIONS', 'allyOptionDef', 'ALLY_AID_CAP_MAX', 'ALLY_AID_BONUS_THRESHOLD',
        'ALLY_FR_INDOCHINA_BASES', 'allyBurdenApplies', 'pruneIneligibleAllyRequests', 'allyRequestScore']],
  ];
  for (const [label, host, mod, internalOnly] of splitRefCases) {
    const bad = splitRefBad(host, mod, internalOnly);
    check(`保守性: ${label}の切り出し後も公開API全件が同一参照（内部専用${internalOnly.length}件を除く）`,
      bad.length === 0, bad.join(','));
  }
  check('保守性: AI人格パラメータは13個',
    globalThis.SolomonStrategicAI.AI_PERSONALITY_KEYS.length === 13);
  // 保守性・軽量化（2026-12-27）: 艦載機上限参照の一本化
  const shipApiC = globalThis.SolomonShips;
  check('保守性: shipAirCap は全艦級で艦級値と一致し実効0・負値で艦級値へ戻らない',
    Object.entries(shipApiC.SHIP_CLASSES).every(([ck, sc]) =>
      shipApiC.shipAirCap({ classKey: ck }) === Math.max(0, sc.airCap || 0))
    && shipApiC.shipAirCap({ classKey: 'yamato_1945_bb' }) === 0
    && shipApiC.shipAirCap({ classKey: 'yamato_1945_bb', mods: ['yamato_final_refit_1945'] }) === 0
    && shipApiC.shipAirCap({ classKey: 'akagi_cv' }) === shipApiC.SHIP_CLASSES.akagi_cv.airCap);
  check('保守性: 分割モジュール（参謀TODO・セーブ・英米オフマップ）が公開APIを維持',
    typeof globalThis.SolomonStrategicStaffTodo.buildStaffTodoItems === 'function'
    && typeof globalThis.SolomonStrategicUI.buildStaffTodoItems === 'function'
    && typeof globalThis.SolomonStrategicSave.importStrategicSaveData === 'function'
    && typeof api.importStrategicSaveData === 'function'
    && typeof globalThis.SolomonStrategicOffmap.processUkOffmap === 'function'
    && globalThis.SolomonStrategicAI.UK_OFFMAP === globalThis.SolomonStrategicOffmap.UK_OFFMAP);
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const rawC = JSON.parse(api.exportStrategicSaveData(stC));
  rawC.ukOffmap = { stock: { iron: -5, ammo: 999999 }, queue: [] };
  rawC.bases[0].equipmentStock = { x: -2, y: 3 };
  const backC = api.importStrategicSaveData(JSON.stringify(rawC));
  check('保守性: セーブ異常値残留（英原資・装備在庫の負数）が読込時に寄せられる',
    backC.ukOffmap.stock.iron === 0 && backC.ukOffmap.stock.ammo === 800
    && backC.bases[0].equipmentStock.x === undefined && backC.bases[0].equipmentStock.y === 3,
    JSON.stringify({ uk: backC.ukOffmap.stock, eq: backC.bases[0].equipmentStock }));
  const p1 = globalThis.confirmDialog('保守性回帰の確認ですか？');
  const p2 = globalThis.confirmDialog('保守性回帰の確認ですか？');
  const p3 = globalThis.confirmDialog('保守性回帰の別の確認ですか？');
  check('保守性: confirmDialog 同一文面の二重呼び出しは1件に集約される',
    p1 === p2 && p1 !== p3);
  await new Promise((r) => setTimeout(r, 30));
  [...document.body.querySelectorAll('[data-dialog-index]')][1]?.click();
  const r1 = await p1;
  await new Promise((r) => setTimeout(r, 30));
  [...document.body.querySelectorAll('[data-dialog-index]')][0]?.click();
  const r3 = await p3;
  check('保守性: 集約後も別文面の確認は直列に表示され結果が返る', r1 === false && r3 === true);
} catch (e) { check('保守性回帰', false, e.stack); }


  // 全拠点規模点検・歴史考証（2026-12-25）回帰: 格付け逆転・年代先取り・資源産地・内陸港上限
  try {
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const B = (id) => stA.bases.find((b) => b.id === id);
    const sumInd = (owner, key) => stA.bases.filter((b) => b.owner === owner).reduce((a, b) => a + (b.industry?.[key] || 0), 0);
    check('全拠点点検: tier格付け逆転の是正（台北/高雄・天津/昆明・重慶/武漢・ラシオ・フリーマントル・カルカッタ/コロンボ・ハノイ・チタ）',
      B('taipei').tier === 2 && B('takao_tw').tier === 2 && B('tianjin').tier === 1 && B('kunming').tier === 2
      && B('chongqing').tier === 2 && B('wuhan').tier === 1 && B('lashio').tier === 3 && B('fremantle').tier === 3
      && B('calcutta').tier === 1 && B('colombo').tier === 2 && B('hanoi').tier === 2 && B('chita').tier === 2
      && B('guadalcanal').tier === 3 && B('yanan').tier === 3 && B('urumqi').tier === 3);
    check('全拠点点検: 1935年に無い大規模飛行場の先取り是正',
      B('singapore').airbaseLv === 1 && B('colombo').airbaseLv === 0 && B('batavia').airbaseLv === 1
      && B('san_francisco').airbaseLv === 4 && B('san_diego').airbaseLv === 4 && B('san_diego').portLv === 4
      && B('seattle').airbaseLv === 3 && B('johnston').airbaseLv === 0
      && ['iman', 'borzya', 'birobidzhan'].every((id) => B(id).airbaseLv === 1 && B(id).maxAirbaseLv === 2));
    check('全拠点点検: 資源産地の是正（石炭・鉄鉱・油田・アルミの順位逆転解消）',
      sumInd('CN', 'coalMine') === 14 && sumInd('JP', 'coalMine') === 14 /* 釧路炭鉱+1 */ && sumInd('SU', 'coalMine') === 11 /* 判断2＋クラスノヤルスク1＋ケメロヴォ3＋カラガンダ2 */
      && sumInd('CN', 'ironMine') === 3 && sumInd('NL', 'oilField') === 10
      && B('batavia').industry.oilField === 4 && B('tarakan').industry.oilField === 2
      && B('tokyo').industry.aluminumSmelter === 1 && !B('nagoya').industry.aluminumSmelter
      && sumInd('CN', 'civilianFactory') === 41 && sumInd('CN', 'ammoFactory') === 10 /* 判断2 */);
    check('監査修正E: 年代先取り名称の是正（大理・チチハル・シャム湾岸・海域名・米国艦隊停泊）',
      !B('dali').name.includes('滇緬公路') && !B('tsitsihar').name.includes('大慶油田')
      && ['songkhla', 'prachuap', 'chumphon'].every((id) => B(id).name.includes('シャム湾岸'))
      && world.STRATEGIC_SEA_ZONES.find((z) => z.id === 'zone_gulf_of_thailand').name.includes('シャム湾')
      && stA.fleets.find((f) => f.id === 'us_1935_battle_force').dockedBaseId === 'los_angeles'
      && stA.fleets.find((f) => f.id === 'us_1935_pacific').name.includes('サンディエゴ母港'));
    check('監査修正E: 人口是正（ポートランド30万・ウランバートル4万・京浜集約660万）とチチハル糧食黒字',
      B('portland').population === 30 && B('ulaanbaatar').population === 4
      && B('tokyo').population === 660 && B('tokyo').name.includes('京浜工業地帯')
      && B('tsitsihar').prodPerTurn.food > api.getBaseUpkeepConsumption(B('tsitsihar')).food
      && B('keijo').groundUnits.reduce((a, u) => a + u.manpower, 0) === 8800);
    check('全拠点点検: 内陸拠点に港上限がなく、チタ糧食が自給域にある',
      stA.bases.filter((b) => b.portLv === 0).every((b) => b.maxPortLv === 0)
      && B('chita').prodPerTurn.food >= 60);
    check('全拠点点検: 旧セーブへ史実施設下限と油田再配分が反映され総量が膨らまない',
      (() => { const raw = JSON.parse(api.exportStrategicSaveData(stA));
        const pal = raw.bases.find((b) => b.id === 'batavia'); pal.industry.oilField = 5;
        const tar = raw.bases.find((b) => b.id === 'tarakan'); tar.industry.oilField = 1;
        const syd = raw.bases.find((b) => b.id === 'sydney'); syd.industry.steelWorks = 0;
        const back = api.importStrategicSaveData(JSON.stringify(raw));
        const nlOil = back.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0);
        return nlOil === 10 && back.bases.find((b) => b.id === 'sydney').industry.steelWorks === 1
          && back.saveFormatVersion === 3; })());
  } catch (e) { check('全拠点点検回帰', false, e.stack); }

};
