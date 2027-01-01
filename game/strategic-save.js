// セーブ／移行: game/strategic-economy.js から切り出し（2026-12-24 保守性）
// 経済側の補助関数は SolomonStrategicEconomy 公開API経由で遅延参照する
// （読み込み順: strategic-economy.js の直後）。公開APIは経済モジュール側の
// 委譲ラッパー経由で従来どおり SolomonLogistics / SolomonStrategicEconomy から使える。
(function(global) {
  // 在庫キー列（順序は従来どおり。RESOURCE_KEYSとは順序が違うため別定数。全体点検2026-12-29）
  const SAVE_STOCK_KEYS = Object.freeze(['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel']);
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const syncBaseFuelTotal = (...a) => global.SolomonStrategicEconomy.syncBaseFuelTotal(...a);
  const innateCementOf = (...a) => global.SolomonStrategicEconomy.innateCementOf(...a);
  const recalculateBaseIndustrialCapacity = (...a) => global.SolomonStrategicEconomy.recalculateBaseIndustrialCapacity(...a);
  const ensureUsedShipNames = (...a) => global.SolomonStrategicEconomy.ensureUsedShipNames(...a);

  // freshBasesOverride: 読込側で既に生成した現行定義拠点を渡すと再生成しない
  // （2026-12-24軽量化。渡された配列は移行で書き換え・補完に使われるため、
  // 呼び出し側で使い回さないこと）。
  function migrateStrategicBasesTo12Resources(st, freshBasesOverride = null) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    if (!st || !world?.createStrategicBases) return;
    if (!Array.isArray(st.bases)) st.bases = [];
    if (!Array.isArray(st.facilityQueue)) st.facilityQueue = [];
    if (!Array.isArray(st.landConvoys)) st.landConvoys = [];
    if (!st.aidRoutes && world.createInitialAidRouteStates) st.aidRoutes = world.createInitialAidRouteStates(st.eraYear || 1935);
    const freshBases = Array.isArray(freshBasesOverride) && freshBasesOverride.length
      ? freshBasesOverride
      : world.createStrategicBases(st.scenarioId || 'long_1935_01_01');
    const freshMap = new Map(freshBases.map((fb) => [fb.id, fb]));
    const existingIds = new Set(st.bases.map((b) => b.id));
    const oldHanoiPortLv = st.bases.find((b) => b.id === 'hanoi')?.portLv || 0; // 内陸化クランプ前に旧集約港Lvを保持
    const oldBeipingPortLv = st.bases.find((b) => b.id === 'beiping')?.portLv || 0; // 天津分割前の集約港Lv

    st.bases.forEach((b) => {
      const ref = freshMap.get(b.id);
      if (ref) {
        ['lat', 'lon', 'zoneId', 'terrainSize', 'battleTerrain', 'waterSource', 'isPort', 'canLand', 'riverPort', 'riverClass', 'tier', 'maxAirType', 'maxAirbaseLv', 'maxPortLv', 'relayHub'].forEach((k) => {
          // 仏印分割で既存IDが都市側へ移るため、hanoi/saigonの座標は旧セーブでも現行定義へ寄せる
          if (b[k] === undefined || ['lat', 'lon', 'battleTerrain', 'zoneId', 'isPort', 'canLand', 'riverPort', 'riverClass', 'tier', 'maxAirType', 'maxAirbaseLv', 'maxPortLv', 'relayHub'].includes(k)) b[k] = ref[k];
        });
        b.name = ref.name; b.short = ref.short; // 拠点改称（興南・清津等）を旧セーブへ反映
        b.population = ref.population || 0; // 人口は静的値。旧セーブの欠落・旧定義で都市消費がずれないよう同期
        // 拠点拡充・路線分割を旧セーブへ反映する: 新規路線を補い、廃止された直通路線を除く（工事で作った新線は customRailways 側で保持）
        const customPairs = new Set(((st.historical?.customRailways) || []).flatMap((rw) => [`${rw.from}|${rw.to}`, `${rw.to}|${rw.from}`]));
        const freshLandIds = new Set(ref.landRoutes.map((lr) => lr.railwayId));
        const freshLandPeers = new Set(ref.landRoutes.map((lr) => lr.to));
        b.landRoutes = (Array.isArray(b.landRoutes) ? b.landRoutes : []).filter((lr) => (lr.railwayId ? freshLandIds.has(lr.railwayId) : freshLandPeers.has(lr.to)) || customPairs.has(`${b.id}|${lr.to}`));
        // ID無し旧陸路と同一peerの新規路線を二重に足さない。既存路線は
        // 距離（via実経路長）・容量・軌間・要衝を現行定義へ同期する。
        ref.landRoutes.forEach((lr) => {
          const existing = b.landRoutes.find((x) => x.railwayId === lr.railwayId)
            || b.landRoutes.find((x) => !x.railwayId && x.to === lr.to);
          if (!existing) b.landRoutes.push({ ...lr });
          else Object.assign(existing, { railwayId: lr.railwayId, name: lr.name, nm: lr.nm,
            capacity: lr.capacity, gauge: lr.gauge, mixedGauges: lr.mixedGauges || null,
            gaugeHistory: lr.gaugeHistory || null, chokepoint: lr.chokepoint,
            kind: lr.kind, terrain: lr.terrain, openedYear: lr.openedYear });
        });
        if (!Array.isArray(b.routes)) b.routes = [];
        const freshSea = new Set(ref.routes.map((rt) => rt.to));
        const seenSea = new Set();
        b.routes = b.routes.filter((rt) => freshSea.has(rt.to) && !seenSea.has(rt.to) && seenSea.add(rt.to)); // 重複辺は古いkindの並行辺として残るため除去
        ref.routes.forEach((rt) => { const existing = b.routes.find((x) => x.to === rt.to); if (!existing) b.routes.push({ ...rt, waypoints: (rt.waypoints || []).map((w) => [...w]) }); else Object.assign(existing, { nm: rt.nm, kind: rt.kind || 'sea', seaSegment: Boolean(rt.seaSegment), riverClass: rt.riverClass || null, waypoints: (rt.waypoints || []).map((w) => [...w]) }); });
        if (['kuala_lumpur', 'keijo', 'sapporo', 'gwangju', 'perth', 'clark', 'hat_yai', 'hanoi', 'beiping', 'bandung', 'dimapur', 'tangshan', 'yumen', 'baoshan', 'hanzhong', 'alice_springs'].includes(b.id)) { b.portLv = 0; b.isPort = false; b.canLand = false; } // 内陸都市（外港は仁川・小樽・木浦等で表現）
        if (b.id === 'mandalay' && (b.portLv || 0) < 2) b.portLv = 2;
        if (b.id === 'khabarovsk' && (b.portLv || 0) < 1) b.portLv = 1; // アムール川河川港化（2026-12-22） // イラワジ川河川港（旧セーブは港Lv0・拡張不可だったため引き上げてよい。守備隊は上書きしない）
        if (b.id === 'fairbanks' && (b.portLv || 0) < 1) b.portLv = 1; // タナナ川河川港化（2026-12-26。旧セーブは港Lv0・上限0だったため引き上げてよい）
      }

      if (typeof b.heavyOil !== 'number' || typeof b.iron !== 'number' || !b.industry) {
        const oldFuel = b.fuel || 0, oldCement = b.cement || 0;
        b.crudeOil = typeof b.crudeOil === 'number' ? b.crudeOil : (ref?.crudeOil || 0);
        b.heavyOil = typeof b.heavyOil === 'number' ? b.heavyOil : Math.max(ref?.heavyOil || 0, Math.round(oldFuel * 0.55));
        b.diesel = typeof b.diesel === 'number' ? b.diesel : Math.max(ref?.diesel || 0, Math.round(oldFuel * 0.25));
        b.avgas = typeof b.avgas === 'number' ? b.avgas : Math.max(ref?.avgas || 0, Math.round(oldFuel * 0.20));
        b.ironOre = typeof b.ironOre === 'number' ? b.ironOre : (ref?.ironOre || 0);
        b.iron = typeof b.iron === 'number' ? b.iron : Math.max(ref?.iron || 0, Math.round(oldCement * 0.6));
        b.bauxite = typeof b.bauxite === 'number' ? b.bauxite : (ref?.bauxite || 0);
        b.aluminum = typeof b.aluminum === 'number' ? b.aluminum : Math.max(ref?.aluminum || 0, Math.round(oldCement * 0.25));
        if (ref) {
          b.industry = { ...ref.industry, ...(b.industry || {}) };
          b.industryDamage = b.industryDamage || {};
          b.prodPerTurn = { ...ref.prodPerTurn };
          b.maxStock = { ...ref.maxStock };
        }
      }
      if (typeof b.coal !== 'number') b.coal = ref?.coal || 200;
      if (typeof b.scrapIron !== 'number') b.scrapIron = ref?.scrapIron || 30;
      if (typeof b.machineTools !== 'number') b.machineTools = ref?.machineTools || 20;
      // 史実セメント工場の追加（唐山・メダン等）を旧セーブへ反映する（投資超過分は保持）。
      // デンバーは拠点とセメント工場が同時追加のため対象外とし、解体した
      // 工場が読込で復活して屑鉄回収と循環しないようにする（監査2027-01-01）
      if (b.id !== 'denver' && ref?.industry?.cementPlant && (b.industry?.cementPlant || 0) < ref.industry.cementPlant) {
        b.industry = { ...(b.industry || {}), cementPlant: ref.industry.cementPlant };
      }
      if (ref?.industry?.coalMine && !b.industry?.coalMine) { b.industry={...(b.industry||{}),coalMine:ref.industry.coalMine}; if(b.maxStock)b.maxStock.coal=Math.max(b.maxStock.coal||0,ref.maxStock?.coal||0); }
      // ロサンゼルスtier2化（2026-12-25）: tier3時代のセーブでも初期施設・港Lvを
      // 現行定義の下限まで引き上げる（投資超過分は保持し二重化しない）。
      // tier・人口・上限は上の正規化で同期済み。産出・備蓄上限は後段の再計算で追随する
      // 全拠点規模点検（2026-12-25）: 史実施設の追加・格上げ分を旧セーブへ下限として反映
      // （投資超過分は保持。削減分は既存投資を消さないため遡及しない）
      const AUDIT_FLOOR_20261225 = { taipei: ['coalMine'], takao_tw: ['civilianFactory'], tokyo: ['aluminumSmelter'], sydney: ['steelWorks', 'civilianFactory'], calcutta: ['coalMine'], padang: ['coalMine'], kuala_lumpur: ['coalMine'], liaoyang: ['coalMine'], semarang: ['civilianFactory'], phnom_penh: ['civilianFactory'], jinan: ['ammoFactory'], zhengzhou: ['ammoFactory'], xian: ['ammoFactory'], chengdu: ['ammoFactory'], fuzhou: ['civilianFactory'], hangzhou: ['militaryFactory'], qingdao: ['civilianFactory'], tianjin: ['civilianFactory'], beiping: ['civilianFactory'], wuhan: ['civilianFactory'], portland: ['civilianFactory'] };
      if (ref && AUDIT_FLOOR_20261225[b.id]) {
        b.industry = { ...(b.industry || {}) };
        AUDIT_FLOOR_20261225[b.id].forEach((k) => { if ((b.industry[k] || 0) < (ref.industry?.[k] || 0)) b.industry[k] = ref.industry[k]; });
      }
      if (b.id === 'los_angeles' && ref) {
        b.industry = { ...(b.industry || {}) };
        Object.entries(ref.industry || {}).forEach(([k, v]) => { if ((b.industry[k] || 0) < v) b.industry[k] = v; });
        if ((b.portLv || 0) < (ref.portLv || 0)) b.portLv = ref.portLv;
        if ((b.airbaseLv || 0) < (ref.airbaseLv || 0)) b.airbaseLv = ref.airbaseLv;
      }
      if (ref && !b.prodPerTurn) b.prodPerTurn = { ...ref.prodPerTurn };
      // 旧セーブの固有産出は現行定義へ寄せる（tier3ゼロ化・最低15/T廃止を遡及適用。
      // 固有産出はプレイヤー投資の対象ではないため、投資超過の保持は不要）
      if (ref) {
        b.innateCementProd = ref.innateCementProd || 0;
        if (b.prodPerTurn && ref.prodPerTurn) {
          b.prodPerTurn.food = ref.prodPerTurn.food;
          b.prodPerTurn.water = ref.prodPerTurn.water;
          b.prodPerTurn.fuel = ref.prodPerTurn.fuel;
        }
      } else if (typeof b.innateCementProd !== 'number') {
        b.innateCementProd = innateCementOf(b);
      }
      // 型違いコンテナは正本値へ差し替える（文字列spreadで壊れたキーが残るのを防ぐ）
      ['maxStock', 'prodPerTurn', 'resourceCaps'].forEach((k) => {
        if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) b[k] = { ...(ref?.[k] || {}) };
      });
      if (world.buildInitialResourceCaps) b.resourceCaps = { ...world.buildInitialResourceCaps(b.industry || {}), ...b.resourceCaps };
      if (!Array.isArray(b.discoveredDepositIds)) b.discoveredDepositIds = [];
      if (!b.industryStatus) b.industryStatus = {};
      // 旧セーブ補完・改竄クランプ: 所有者・施設Lv・在庫・部隊数値を妥当範囲へ正規化する
      {
        const FACTION_SET = new Set([...global.SolomonConstants.ALL_FACTIONS, 'NEUTRAL']);
        if (!FACTION_SET.has(b.owner)) { b.owner = ref?.owner || 'NEUTRAL'; delete b.airRepairQueue; } // 所有者差し替え時は修理中機を持ち越さない
        // 中立首都・ディリに使用権は残さない（改竄で中立侵犯ペナルティと守備戦を
        // 回避できないようにする。ウランバートルのソ連使用権だけが正規。拠点追加
        // 第2段階監査2027-01-01: カブール・ラサも同種）
        if (b.accessOwner != null && (!FACTION_SET.has(b.accessOwner) || b.accessOwner === b.owner || b.accessOwner === 'NEUTRAL'
          || (['dili', 'lhasa', 'kabul'].includes(b.id) && b.owner === 'NEUTRAL')
          || (b.id === 'ulaanbaatar' && b.owner === 'NEUTRAL' && b.accessOwner !== 'SU'))) delete b.accessOwner;
        // 型異常の残留是正（監査2027-01-01）: null既定項目へ文字列・数値・
        // オブジェクトが入った改竄セーブでも、後段の任意連鎖に頼らず型を
        // 揃える。knownByは陣営キー・真偽値へ、兵装転換は正規形へ寄せる
        // （rearmTurnsLeftの正規値は0/1。巨大値で転換が永久に終わらない
        // 状態を残さない）。fortIntegrityは欠落=100%・0=枯渇のため、
        // 非有限は消して欠落扱い、有限値は0〜100へ寄せる。
        if (b.groundBattle != null && (typeof b.groundBattle !== 'object' || Array.isArray(b.groundBattle))) b.groundBattle = null;
        if (b.lastOperationReport != null && (typeof b.lastOperationReport !== 'object' || Array.isArray(b.lastOperationReport))) b.lastOperationReport = null;
        if (!b.knownBy || typeof b.knownBy !== 'object' || Array.isArray(b.knownBy)) b.knownBy = {};
        else Object.keys(b.knownBy).forEach((k) => {
          if (!FACTION_SET.has(k)) delete b.knownBy[k];
          else b.knownBy[k] = b.knownBy[k] === true;
        });
        if (b.ordnanceState != null) {
          if (typeof b.ordnanceState !== 'object' || Array.isArray(b.ordnanceState)) delete b.ordnanceState;
          else {
            const r = typeof b.ordnanceState.rearmTurnsLeft === 'string'
              && b.ordnanceState.rearmTurnsLeft.trim() !== ''
              ? Number(b.ordnanceState.rearmTurnsLeft) : b.ordnanceState.rearmTurnsLeft;
            b.ordnanceState.rearmTurnsLeft = Number.isFinite(r)
              ? Math.min(72, Math.max(0, Math.round(r))) : 0;
          }
        }
        if (b.fortIntegrity != null) {
          if (Number.isFinite(b.fortIntegrity)) b.fortIntegrity = Math.min(100, Math.max(0, b.fortIntegrity));
          else delete b.fortIntegrity;
        }
        const clampNum = (v, lo, hi, dflt = lo) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
        // 河川港の拡張上限は既存仕様で一律Lv3（cap表のmaxPortLvより優先。
        // クラスノヤルスク監査2027-01-01: maxPortLv2のままクランプすると
        // Lv3へ拡張した河川港が読込のたびにLv2/Lv1へ戻っていた。同種は
        // フェアバンクス・サクラメント・蚌埠・サワンナケートも同じ）
        // 再監査2027-01-01: maxPortLv5の河川港でも拡張上限はLv3のため、
        // 上限は max(3, 初期portLv) とし改竄Lv4-5を残さない（初期Lv4の
        // サイゴン等の正規値は保持する）。
        const portCap = b.riverPort ? Math.max(3, ref?.portLv || 0)
          : (b.maxPortLv ?? ref?.maxPortLv ?? 5);
        b.portLv = Math.round(clampNum(b.portLv, 0, portCap, ref?.portLv || 0));
        b.airbaseLv = Math.round(clampNum(b.airbaseLv, 0, b.maxAirbaseLv ?? ref?.maxAirbaseLv ?? 5, ref?.airbaseLv || 0));
        if (ref) b.isDockyard = Boolean(ref.isDockyard);
        b.fortLevel = Math.round(clampNum(b.fortLevel || 0, 0, 5));
        b.minefields = Math.round(clampNum(b.minefields || 0, 0, 10));
        if (b.security != null) b.security = clampNum(b.security, 0, 100, 70);
        // 滑走路被害・水際制圧の異常値正規化（監査2026-12-29）:
        // 巨大値だと毎時4pt復旧でも事実上永久に使用不能になる。
        b.runwayDamage = clampNum(Number(b.runwayDamage), 0, 100, 0);
        // 上陸受入・滑走路長の異常値で受入が無制限にならないよう上限を
        // 掛ける（欠落は旧セーブ再計算に任せるため触らない。2027-01-01）
        if (b.beachThroughput != null) b.beachThroughput = clampNum(Number(b.beachThroughput), 0, 10000, 0);
        if (b.runwayLength != null) b.runwayLength = clampNum(Number(b.runwayLength), 0, 10000, 0);
        b.prepSuppressTurns = Math.round(clampNum(Number(b.prepSuppressTurns), 0, 72, 0));
        b.prepSuppressPower = clampNum(Number(b.prepSuppressPower), 0, 200, 0);
        if (!Number.isFinite(b.lastBaseRepairHour)) delete b.lastBaseRepairHour;
        if (b.occupationResistance != null) b.occupationResistance = clampNum(b.occupationResistance, 0, 100, 0);
        if (!b.industry || typeof b.industry !== 'object' || Array.isArray(b.industry)) b.industry = { ...(ref?.industry || {}) };
        if (!Array.isArray(b.groundUnits)) b.groundUnits = [];
        b.groundUnits = b.groundUnits.filter((u) => u && typeof u === 'object');
        if (!b.airUnits || typeof b.airUnits !== 'object' || Array.isArray(b.airUnits)) b.airUnits = {};
        // 受入量記録の正規化（2026-12-23判断待ち）: 異常セーブの負数・
        // 非有限・未来ターン・上限超過で揚陸が永久に止まる／無制限に
        // なるのを防ぐ。使用量は港Lv受入量（物資枠は×0.3+60）で頭打ちし、
        // 記録ターンが未来・不正なら記録自体を消す。戦術ウィンドウ
        // （landingThroughputWindowEndTurn）は戦略セーブでは残さない。
        {
          const curTurn = Math.max(1, Math.floor(Number(st.currentTurn)) || 1);
          const usedTurn = Number(b.landingThroughputUsedTurn);
          if (!Number.isFinite(usedTurn) || usedTurn < 1 || usedTurn > curTurn) {
            delete b.landingThroughputUsedTurn;
            delete b.landingThroughputUsedMen;
            delete b.landingThroughputUsedSupply;
          } else {
            b.landingThroughputUsedTurn = Math.floor(usedTurn);
            const capMen = b.riverPort ? Math.max(0, Math.floor(b.portLv || 0)) * 150
              : Math.max(120, Math.round((650 + (b.portLv || 0) * 260) * 2.2));
            b.landingThroughputUsedMen = Math.min(capMen,
              Math.max(0, Math.floor(Number(b.landingThroughputUsedMen)) || 0));
            b.landingThroughputUsedSupply = Math.min(Math.round(capMen * 0.30) + 60,
              Math.max(0, Math.floor(Number(b.landingThroughputUsedSupply)) || 0));
          }
          delete b.landingThroughputWindowEndTurn;
        }
      }
      // 工業・在庫の厳密クランプは再同期（集約側からの移転）後に行う。ここでは型と極端値だけ抑える
      SAVE_STOCK_KEYS.forEach((k) => {
        b[k] = Number.isFinite(b[k]) ? Math.max(0, b[k]) : 0;
      });
      if (b.industry) Object.keys(b.industry).forEach((k) => { b.industry[k] = Number.isFinite(b.industry[k]) ? Math.min(20, Math.max(0, Math.round(b.industry[k]))) : 0; });
      if (!b.industryDamage || typeof b.industryDamage !== 'object') b.industryDamage = {};
      Object.keys(b.industryDamage).forEach((k) => {
        b.industryDamage[k] = Math.min(b.industry?.[k] || 0, Number.isFinite(b.industryDamage[k]) ? Math.max(0, b.industryDamage[k]) : 0);
      });
      // airUnits 欠落は空として補完する（参照時の初期配備シードで機体が湧くのを防ぐ）
      if (!b.airUnits || typeof b.airUnits !== 'object') b.airUnits = {};
      Object.keys(b.airUnits).forEach((k) => {
        if (global.SolomonAircraft?.AIRCRAFT_TYPES && !Object.hasOwn(global.SolomonAircraft.AIRCRAFT_TYPES, k)) { delete b.airUnits[k]; return; }
        b.airUnits[k] = Number.isFinite(b.airUnits[k]) ? Math.min(2000, Math.max(0, Math.round(b.airUnits[k]))) : 0;
      });
      // 損傷機修理キュー（2026-12-27）: 旧セーブは欠落＝修理中なし。
      // 異常値は正規化し、空なら項目を消す（セーブ形式v3不変）。
      global.SolomonLogistics?.normalizeAirRepairQueue?.(b);
      // 修理部品不足警告の間引き記録（2026-12-27）: 未来・異常値は消して
      // 警告が永久に止まらないようにする（セーブ形式v3不変）。
      {
        const warnTurn = Number(b.airRepairPartsWarnTurn);
        const curTurn = Math.max(1, Math.floor(Number(st.currentTurn)) || 1);
        if (!Number.isFinite(warnTurn) || warnTurn < 1 || warnTurn > curTurn) delete b.airRepairPartsWarnTurn;
        else b.airRepairPartsWarnTurn = Math.floor(warnTurn);
      }
      const FACTION_SET_GUARD = new Set([...global.SolomonConstants.ALL_FACTIONS, 'NEUTRAL']);
      if ((b.groundUnits || []).length > 80) b.groundUnits = b.groundUnits.slice(0, 80);
      (b.groundUnits || []).forEach((u) => {
        if (!FACTION_SET_GUARD.has(u.owner)) u.owner = b.owner;
        u.manpower = Number.isFinite(u.manpower) ? Math.min(100000, Math.max(0, u.manpower)) : 0;
        if (u.orgPct != null) u.orgPct = Number.isFinite(u.orgPct) ? Math.min(100, Math.max(0, u.orgPct)) : 100;
        if (!u.equipment || typeof u.equipment !== 'object' || Array.isArray(u.equipment)) u.equipment = {};
        Object.keys(u.equipment).forEach((k) => { u.equipment[k] = Number.isFinite(u.equipment[k]) ? Math.min(10000, Math.max(0, u.equipment[k])) : 0; });
      });
      recalculateBaseIndustrialCapacity(b);
      syncBaseFuelTotal(b);
      logi.ensureBaseIntel?.(b);
    });

    // 旧直通路線の状態を分割区間へ引き継ぐ
    const railSplitMap = { 'changsha|guangzhou': ['changsha|hengyang','hengyang|shaoguan','shaoguan|guangzhou'], 'pyongyang|mukden': ['pyongyang|sinuiju','sinuiju|andong','andong|benxi','benxi|mukden'], 'lashio|kunming': ['lashio|baoshan','baoshan|dali','dali|kunming'], 'lashio|dali': ['lashio|baoshan','baoshan|dali'], 'vladivostok|khabarovsk': ['vladivostok|ussuriysk','ussuriysk|khabarovsk'], 'khabarovsk|chita': ['khabarovsk|svobodny','svobodny|chita'], 'chita|irkutsk': ['chita|ulan_ude','ulan_ude|irkutsk'], 'chita|tsitsihar': ['chita|hailar','hailar|tsitsihar'], 'hsinking|botanko': ['hsinking|jilin','jilin|yanji','yanji|botanko'], 'changsha|guilin': ['hengyang|guilin'], 'bangkok|singapore': ['bangkok|prachuap','prachuap|chumphon','chumphon|nakhon_si_thammarat','nakhon_si_thammarat|hat_yai','hat_yai|alor_setar','alor_setar|ipoh','ipoh|kuala_lumpur','kuala_lumpur|singapore'], 'bangkok|hat_yai': ['bangkok|prachuap','prachuap|chumphon','chumphon|nakhon_si_thammarat','nakhon_si_thammarat|hat_yai'], 'bangkok|saigon': ['bangkok|phnom_penh','phnom_penh|saigon'], 'manila|baguio': ['manila|clark','clark|lingayen','lingayen|baguio'], 'rangoon|lashio': ['rangoon|toungoo','toungoo|mandalay','mandalay|lashio'], 'hanoi|saigon': ['hanoi|da_nang','da_nang|qui_nhon','qui_nhon|cam_ranh','cam_ranh|saigon'], 'da_nang|saigon': ['da_nang|qui_nhon','qui_nhon|cam_ranh','cam_ranh|saigon'], 'da_nang|cam_ranh': ['da_nang|qui_nhon','qui_nhon|cam_ranh'],
      'osaka|nagoya': ['osaka|kyoto','kyoto|nagoya'], 'maizuru|niigata': ['maizuru|kanazawa','kanazawa|niigata'],
      'niigata|ominato': ['niigata|akita','akita|aomori','aomori|ominato'], 'ominato|muroran': ['aomori|hakodate','hakodate|muroran'],
      'hiroshima|osaka': ['hiroshima|okayama','okayama|kobe','kobe|osaka'], 'kagoshima|sasebo': ['kagoshima|kumamoto','kumamoto|kitakyushu'],
      'busan|keijo': ['busan|daegu','daegu|daejeon','daejeon|keijo'], 'pyongyang|andong': ['pyongyang|sinuiju','sinuiju|andong'],
      'keijo|konan': ['keijo|wonsan','wonsan|hamhung','hamhung|konan'], 'anzan|mukden': ['anzan|liaoyang','liaoyang|mukden'],
      'mukden|hsinking': ['mukden|siping','siping|hsinking'], 'chita|hailar': ['chita|manzhouli','manzhouli|hailar'],
      'vladivostok|botanko': ['vladivostok|ussuriysk','ussuriysk|suifenhe','suifenhe|botanko'], 'kure|osaka': ['hiroshima|okayama','okayama|kobe','kobe|osaka'], 'asahikawa|hakodate': ['sapporo|hakodate'], 'kitakyushu|ube': ['moji|kitakyushu','ube|moji'], 'andong|mukden': ['andong|benxi','benxi|mukden'], 'anzan|benxi': ['benxi|mukden'], 'vladivostok|suifenhe': ['ussuriysk|suifenhe'], 'rajin|yanji': ['seishin|rajin','seishin|yanji'], 'jixi|jiamusi': ['botanko|jixi'], 'blagoveshchensk|tsitsihar': ['blagoveshchensk|heihe','heihe|tsitsihar'], 'townsville|brisbane': ['townsville|rockhampton','rockhampton|brisbane'], 'jakarta|soerabaja': ['jakarta|semarang','semarang|soerabaja'], 'medan|batavia': ['medan|pekanbaru','pekanbaru|batavia'], 'rangoon|mandalay': ['rangoon|yenangyaung','yenangyaung|mandalay'], 'brisbane|sydney': ['brisbane|newcastle_au','newcastle_au|sydney'], 'sydney|perth': ['sydney|melbourne','melbourne|adelaide','adelaide|kalgoorlie','kalgoorlie|perth'],
      // 拠点拡充第1段階（299→311）の路線分割引き継ぎ
      'shanhaiguan|beiping': ['shanhaiguan|tangshan','tangshan|tianjin','tianjin|beiping'], 'beiping|jinan': ['tianjin|jinan'],
      'hat_yai|ipoh': ['hat_yai|alor_setar','alor_setar|ipoh'], 'dibrugarh|imphal': ['dimapur|dibrugarh','dimapur|imphal'], 'calcutta|dibrugarh': ['calcutta|dimapur','dimapur|dibrugarh'],
      // 拠点拡充第2段階（311→321）の路線分割引き継ぎ
      'shanhaiguan|tianjin': ['shanhaiguan|tangshan','tangshan|tianjin'],
      'nanchang|wuhan': ['nanchang|jiujiang','jiujiang|wuhan'], 'nanjing|wuhan': ['jiujiang|nanjing','jiujiang|wuhan'],
      'urumqi|lanzhou': ['urumqi|hami','hami|dunhuang','dunhuang|yumen','yumen|zhangye','zhangye|wuwei','wuwei|lanzhou'], 'urumqi|yumen': ['urumqi|hami','hami|dunhuang','dunhuang|yumen'], // 第1候補群で哈密分割（2027-01-01）
      'xian|chongqing': ['xian|baoji','baoji|hanzhong','hanzhong|chongqing'], 'baoji|chengdu': ['baoji|hanzhong','hanzhong|chengdu'],
      // 拠点拡充第4段階A（331→345）の路線分割引き継ぎ
      'datong|baotou': ['datong|guisui','guisui|baotou'],
      'xuzhou|nanjing': ['xuzhou|bengbu','bengbu|nanjing'], 'hefei|xuzhou': ['hefei|bengbu','xuzhou|bengbu'],
      'wuhan|changsha': ['wuhan|yueyang','yueyang|changsha'], 'yichang|wuhan': ['yichang|yueyang','yueyang|wuhan'],
      'nanning|hanoi': ['nanning|lang_son','lang_son|hanoi'],
      'toungoo|mandalay': ['toungoo|meiktila','meiktila|mandalay'], 'yenangyaung|toungoo': ['yenangyaung|meiktila','toungoo|meiktila'],
      'miri|sandakan': ['miri|jesselton','jesselton|sandakan'],
      // 拠点拡充第4段階B（345→355）の路線分割引き継ぎ（区間IDは実在キーと一致させる）
      'ussuriysk|khabarovsk': ['ussuriysk|iman','iman|khabarovsk'],
      'khabarovsk|svobodny': ['khabarovsk|birobidzhan','birobidzhan|svobodny'],
      'chita|manzhouli': ['chita|borzya','borzya|manzhouli'],
      'vladivostok|seishin': ['vladivostok|posyet'],
      // アメリカ本土追加（357→367）の路線分割引き継ぎ
      'portland|san_francisco': ['portland|sacramento','sacramento|san_francisco'],
      // 拠点拡充第4段階C（367→374）の路線分割引き継ぎ
      'yumen|lanzhou': ['yumen|zhangye','zhangye|wuwei','wuwei|lanzhou'], // 第2群で武威分割を連鎖
      'chumphon|hat_yai': ['chumphon|nakhon_si_thammarat','nakhon_si_thammarat|hat_yai'],
      'zamboanga|davao': ['zamboanga|cagayan_de_oro','cagayan_de_oro|davao'],
      // 拠点追加第2段階（382→392）の路線分割引き継ぎ
      'calcutta|delhi': ['calcutta|patna','patna|delhi'],
      'adelaide|perth': ['adelaide|kalgoorlie','kalgoorlie|perth'],
      'perth|port_hedland': ['perth|geraldton','geraldton|port_hedland'],
      // 第1候補群8件（401→409）の路線分割引き継ぎ
      'calcutta|madras': ['calcutta|visakhapatnam','visakhapatnam|madras'],
      'denver|el_paso': ['denver|albuquerque','albuquerque|el_paso'],
      'kuching|miri': ['sibu|miri'],
      // 中国本土推し8件（409→417）の路線分割引き継ぎ
      'kashgar|urumqi': ['kashgar|aksu','aksu|kuqa','kuqa|urumqi'],
      'lanzhou|lhasa': ['lanzhou|xining','xining|lhasa'],
      'nanning|kunming': ['nanning|baise','baise|kunming'],
      'yichang|chongqing': ['yichang|wanxian','wanxian|chongqing'],
      'hanoi|kunming': ['hanoi|gejiu','gejiu|kunming'],
      // 中国本土第2群（417→432）の路線分割引き継ぎ
      'aksu|urumqi': ['aksu|kuqa','kuqa|urumqi'],
      'hami|yumen': ['hami|dunhuang','dunhuang|yumen'],
      'zhangye|lanzhou': ['zhangye|wuwei','wuwei|lanzhou'],
      'zhengzhou|wuhan': ['zhengzhou|xinyang','xinyang|wuhan'],
      'zhengzhou|xiangyang': ['zhengzhou|xinyang','xinyang|xiangyang'],
      'hangzhou|nanchang': ['hangzhou|shangrao','shangrao|nanchang'],
      // 追加拠点残り18件（432→450）の路線分割引き継ぎ
      'yakutsk|svobodny': ['yakutsk|aldan','aldan|svobodny'],
      'barnaul|alma_ata': ['barnaul|semipalatinsk','semipalatinsk|alma_ata'],
      'borzya|ulaanbaatar': ['borzya|choibalsan','choibalsan|ulaanbaatar'] };
    if (!st.historical || typeof st.historical !== 'object') st.historical = {};
    if (!st.historical.railways || typeof st.historical.railways !== 'object') st.historical.railways = {};
    Object.entries(railSplitMap).forEach(([oldId, newIds]) => {
      const rec = st.historical.railways[oldId];
      const hasQueue = (st.facilityQueue || []).some((q) => q.railwayId === oldId);
      if (!rec && !hasQueue) return;
      if (rec) {
      // 旧直通レコードの異常値を分割区間へ複製しない（拠点追加第2段階監査
      // 2027-01-01: damagePct9999・destroyed文字列がそのまま残っていた）
      const cleanRec = { ...rec,
        condition: Number.isFinite(rec.condition) ? Math.min(100, Math.max(0, rec.condition)) : 100,
        damagePct: Number.isFinite(rec.damagePct) ? Math.min(100, Math.max(0, rec.damagePct)) : 0,
        destroyed: rec.destroyed === true };
      newIds.forEach((nid) => { const def = (global.SolomonHistorical?.allRailwayDefs?.(st) || []).find((r) => r.id === nid);
        if (!st.historical.railways[nid]) st.historical.railways[nid] = def ? { ...cleanRec, kind: def.kind || cleanRec.kind, gauge: def.gauge || cleanRec.gauge } : { ...cleanRec };
        else { // 既存区間がある場合も旧直通の悪い方の損傷状態を引き継ぐ（経路の一部だけ回復扱いにしない）
          const cur = st.historical.railways[nid];
          if (cleanRec.damagePct > (Number.isFinite(cur.damagePct) ? cur.damagePct : 0)) cur.damagePct = cleanRec.damagePct;
          if (cleanRec.condition < (Number.isFinite(cur.condition) ? cur.condition : 100)) cur.condition = cleanRec.condition;
          if (cleanRec.destroyed) cur.destroyed = true;
        } });
      delete st.historical.railways[oldId];
      if (st.historical.railwayRepairPriority === oldId) st.historical.railwayRepairPriority = newIds[0];
      }
      // 工事キューは全区間へ複製し、起点・終点を区間端点へ付け替える（支払い済み工事の半分が消えないように）
      const railQueues = (st.facilityQueue || []).filter((q) => q.railwayId === oldId);
      const shortOf = (bid) => freshMap.get(bid)?.short || st.bases.find((b) => b.id === bid)?.short || bid;
      const retargetRailQueue = (q, nid) => { const [f, t] = nid.split('|'); q.railwayId = nid;
        if (q.fromBaseId) q.fromBaseId = f; if (q.toBaseId) q.toBaseId = t; if (q.targetBaseId) q.targetBaseId = t;
        // baseId・表示名も区間端点へ付け替える（完成判定が中間拠点を跨がない・表示が旧直通のまま残らない）
        if (q.baseId) { q.baseId = f; q.baseShort = shortOf(f); }
        if (q.label) q.label = q.label.replace(/([:：]\s*)?[^:：]+$/, `: ${shortOf(f)}—${shortOf(t)}`); };
      railQueues.forEach((q) => { retargetRailQueue(q, newIds[0]);
        newIds.slice(1).forEach((nid) => { const copy = { ...q, id: `${q.id || 'railq'}_${nid}` };
          retargetRailQueue(copy, nid);
          st.facilityQueue.push(copy); }); });
    });
    // 南方拡充前のセーブでは集約拠点の資源を分割分だけ減らし、新拠点補完で総量が膨らまないようにする
    if (!existingIds.has('tarakan') && !existingIds.has('medan')) {
      const splitAdjust = [['balikpapan', 'oilField', 2], ['batavia', 'bauxiteMine', 1]];
      splitAdjust.forEach(([bid, key, amt]) => {
        const b = st.bases.find((x) => x.id === bid);
        if (b?.industry && (b.industry[key] || 0) > amt) { b.industry[key] -= amt; recalculateBaseIndustrialCapacity(b); }
      });
    }
    // インド・豪州分割前のセーブ: 集約側から分割分を差し引き（投資超過分は保持）、造船可否・港Lvも現行定義へ寄せる
    {
      const iaAdjust = [
        ['trincomalee', 'colombo', {}], ['melbourne', 'sydney', { steelWorks: 1, ammoFactory: 1, militaryFactory: 1, civilianFactory: 4 }],
        ['fremantle', 'perth', {}], ['nagpur', 'calcutta', { coalMine: 1 }], ['ahmedabad', 'bombay', { civilianFactory: 1 }],
        ['wellington', 'auckland', { civilianFactory: 1 }], ['newcastle_au', 'brisbane', { coalMine: 2 }]
      ];
      iaAdjust.forEach(([newId, aggId, amounts]) => {
        if (existingIds.has(newId)) return;
        const agg = st.bases.find((b) => b.id === aggId), ref = freshMap.get(aggId);
        if (!agg || !ref) return;
        agg.isDockyard = Boolean(ref.isDockyard);
        if ((ref.portLv || 0) === 0) agg.portLv = 0;
        Object.entries(amounts).forEach(([k, amt]) => {
          const floor = ref.industry?.[k] || 0;
          agg.industry[k] = Math.max(floor, (agg.industry?.[k] || 0) - Math.min(amt, Math.max(0, (agg.industry?.[k] || 0) - floor)));
        });
        recalculateBaseIndustrialCapacity(agg);
      });
    }
    // 太平洋分割（サイパン/テニアン・エスピリトゥサント/ヌメア・ブリスベン/シドニー）前のセーブでは
    // 集約側の名称・人口・工業を現行定義へ再同期し、新拠点補完で総量が膨らまないようにする
    // 第2段階: イェナンジャウン油田移転前のセーブではラングーンの油田を1Lv減らし、補完される新拠点の油田Lv1と総量を合わせる（投資超過分はラングーンに残る）
    if (!existingIds.has('yenangyaung')) {
      const rg = st.bases.find((x) => x.id === 'rangoon');
      if (rg?.industry && (rg.industry.oilField || 0) > 0) {
        rg.industry.oilField -= 1;
        // 損傷も移転分へ按分し、損傷＞Lvの不正状態と上限の二重化を防ぐ
        const dmg = rg.industryDamage?.oilField || 0;
        if (dmg > 0) { const move = Math.min(dmg, 1); rg.industryDamage.oilField = dmg - move; const yen = freshMap.get('yenangyaung'); if (yen) { yen.industryDamage = yen.industryDamage || {}; yen.industryDamage.oilField = (yen.industryDamage.oilField || 0) + move; } }
        if (rg.resourceCaps?.oilField) rg.resourceCaps.oilField = rg.industry.oilField;
        recalculateBaseIndustrialCapacity(rg);
      }
    }
    // 仏印分割: ハイフォン・セメント工場はハノイ集約から実地へ移転（総量不変、投資超過分はハノイに残る）
    if (!existingIds.has('haiphong')) {
      const hn = st.bases.find((x) => x.id === 'hanoi');
      if (hn?.industry && (hn.industry.cementPlant || 0) > 0) {
        hn.industry.cementPlant -= 1;
        const dmg = hn.industryDamage?.cementPlant || 0;
        if (dmg > 0) { const move = Math.min(dmg, 1); hn.industryDamage.cementPlant = dmg - move; const hp = freshMap.get('haiphong'); if (hp) { hp.industryDamage = hp.industryDamage || {}; hp.industryDamage.cementPlant = (hp.industryDamage.cementPlant || 0) + move; } }
        if (hn.resourceCaps?.cementPlant) hn.resourceCaps.cementPlant = hn.industry.cementPlant;
        recalculateBaseIndustrialCapacity(hn);
      }
      // 旧集約拠点の港湾拡張工事は外港側へ移す（飛行場拡張はハノイに残す）
      (st.facilityQueue || []).forEach((q) => { if (q.kind === 'baseExpansion' && q.expansionKind === 'port' && q.baseId === 'hanoi') { q.baseId = 'haiphong'; q.baseShort = 'ハイフォン'; q.targetLv = Math.max(4, oldHanoiPortLv + 1); if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); } });
      // セメント工場の建設工事も実地ハイフォンへ移す
      (st.facilityQueue || []).forEach((q) => { if (q.kind === 'facility' && q.facilityKey === 'cementPlant' && q.baseId === 'hanoi') { q.baseId = 'haiphong'; q.baseShort = 'ハイフォン'; const hpLv = (freshMap.get('haiphong')?.industry?.cementPlant || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${hpLv}`); } });
      // 完了済みの港湾拡張（旧ハノイ港Lv4以上）はハイフォンへ引き継ぐ
      const hpFresh = freshMap.get('haiphong');
      if (hpFresh && oldHanoiPortLv > (hpFresh.portLv || 0)) hpFresh.portLv = oldHanoiPortLv;
    }
    // 拠点拡充第4段階A: パダンのセメント工場はメダン集約から実地へ移転（総量不変、投資超過分はメダンに残る）
    if (!existingIds.has('padang')) {
      const md = st.bases.find((x) => x.id === 'medan');
      if (md?.industry && (md.industry.cementPlant || 0) > 0) {
        md.industry.cementPlant -= 1;
        const dmg = md.industryDamage?.cementPlant || 0;
        if (dmg > 0) { const move = Math.min(dmg, 1); md.industryDamage.cementPlant = dmg - move; const pd = freshMap.get('padang'); if (pd) { pd.industryDamage = pd.industryDamage || {}; pd.industryDamage.cementPlant = (pd.industryDamage.cementPlant || 0) + move; } }
        if (md.resourceCaps?.cementPlant) md.resourceCaps.cementPlant = md.industry.cementPlant;
        recalculateBaseIndustrialCapacity(md);
      }
      // セメント工場の建設工事も実地パダンへ移す
      (st.facilityQueue || []).forEach((q) => { if (q.kind === 'facility' && q.facilityKey === 'cementPlant' && q.baseId === 'medan') { q.baseId = 'padang'; q.baseShort = 'パダン'; const pdLv = (freshMap.get('padang')?.industry?.cementPlant || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${pdLv}`); } });
    }
    // 仏印分割: 旧サイゴン飛行場Lv3はサイゴン2+カムラン湾1へ分割し純増を防ぐ。港湾拡張工事はカムラン湾へ移す
    if (!existingIds.has('cam_ranh')) {
      const sg = st.bases.find((x) => x.id === 'saigon');
      if (sg && (sg.airbaseLv || 0) > 0) sg.airbaseLv -= 1;
      (st.facilityQueue || []).forEach((q) => {
        if (q.kind === 'baseExpansion' && q.expansionKind === 'port' && q.baseId === 'saigon') { q.baseId = 'cam_ranh'; q.baseShort = 'カムラン湾'; q.targetLv = 3; if (q.label) q.label = q.label.replace(/Lv\.\d+/, 'Lv.3'); }
        else if (q.kind === 'baseExpansion' && q.expansionKind === 'airfield' && q.baseId === 'saigon' && sg) { q.targetLv = (sg.airbaseLv || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); }
      });
    }
    // 拠点拡充第1段階: 資源の実産地移転（総量不変、投資超過分は移転元に残る）。
    // クアラルンプール鉄鉱→クアンタン（東海岸）、シンガポール・ボーキサイト→クアラルンプール（ジョホール）、
    // マニラ鉄鉱→レガスピ（ビコール）、パレンバン・ボーキサイト→ビンタン島。
    // オハ油田は集約元が無いため、ニコラエフスク民需工場1を相殺として差し引く（工業総量不変）。
    // アメリカ本土追加（2026-12-25）: カーン郡油田1Lvをサンフランシスコ集約から
    // ベーカーズフィールドへ移転し、旧セーブ補完で原油総量が膨らまないようにする。
    [['kuala_lumpur', 'kuantan', 'ironMine'], ['singapore', 'kuala_lumpur', 'bauxiteMine'],
     ['manila', 'legazpi', 'ironMine'], ['batavia', 'bintan', 'bauxiteMine'],
     ['takao_tw', 'taipei', 'civilianFactory'], ['jakarta', 'bandung', 'civilianFactory'], ['beiping', 'tianjin', 'civilianFactory'],
     ['beiping', 'tangshan', 'coalMine', 2],
     ['san_francisco', 'bakersfield', 'oilField'],
     // デンバー・エルパソ追加（2027-01-01）: 西海岸集約分を実地へ移転し総量不変
     // （製鉄・セメント・炭鉱は地図外流入側の相殺で賄うため移転しない）
     // デンバー・エルパソは拠点と施設が同時追加のため第5要素onlyMissingを付け、
     // 現行セーブで解体した施設を読込のたびに集約側から再移転しない
     // （解体で屑鉄を得て読込で復活させる循環と、SF・サンディエゴの工場が
     // 読込ごとに減る欠陥の防止。デンバー・エルパソ監査2027-01-01）
     ['san_francisco', 'denver', 'ironMine', 1, true], ['san_francisco', 'denver', 'militaryFactory', 1, true],
     ['san_francisco', 'denver', 'civilianFactory', 2, true],
     ['san_diego', 'el_paso', 'militaryFactory', 1, true], ['san_diego', 'el_paso', 'civilianFactory', 1, true]
    ].forEach(([fromId, toId, key, amt = 1, onlyMissing = false]) => { // 唐山は開灤炭鉱2Lvを北平集約から移転
      const from = st.bases.find((x) => x.id === fromId);
      const toExisting = st.bases.find((x) => x.id === toId);
      if (!from?.industry || (from.industry[key] || 0) <= 0) return;
      const toMissing = !existingIds.has(toId);
      if (onlyMissing && !toMissing) return; // 工事キューの付け替えも含め現行セーブでは触らない
      // 移転先が既に当該施設を持つ現行セーブでは触らない（プレイヤー投資を消さない）
      if (!toMissing && (toExisting?.industry?.[key] || 0) > 0) return;
      if (!toMissing && toId === 'okha') return; // 相殺は補完時のみ
      const moveAmt = Math.min(amt, from.industry[key] || 0);
      from.industry[key] -= moveAmt;
      const dmg = from.industryDamage?.[key] || 0;
      const toBase = toMissing ? freshMap.get(toId) : toExisting;
      if (dmg > 0) { const move = Math.min(dmg, moveAmt); from.industryDamage[key] = dmg - move; if (toBase) { toBase.industryDamage = toBase.industryDamage || {}; toBase.industryDamage[key] = (toBase.industryDamage[key] || 0) + move; } }
      if (!toMissing && toBase) { toBase.industry = toBase.industry || {}; toBase.industry[key] = (toBase.industry[key] || 0) + moveAmt;
        toBase.resourceCaps = toBase.resourceCaps || {}; toBase.resourceCaps[key] = Math.max(toBase.resourceCaps[key] || 0, toBase.industry[key] * 2, 2); // 移転先の拡張上限を新規作成時と揃える
        recalculateBaseIndustrialCapacity(toBase); }
      if (from.resourceCaps?.[key]) from.resourceCaps[key] = from.industry[key] > 0 ? Math.max(from.industry[key], from.resourceCaps[key] - moveAmt) : 0; // 拡張上限は移転分だけ下げ、施設が無くなれば上限表示も消す
      recalculateBaseIndustrialCapacity(from);
      if (toId !== 'okha') (st.facilityQueue || []).forEach((q) => { if (q.kind === 'facility' && q.facilityKey === key && q.baseId === fromId) { q.baseId = toId; q.baseShort = freshMap.get(toId)?.short || q.baseShort; if (toBase) { q.targetLv = (toBase.industry?.[key] || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); } } }); // オハは相殺であり工事は移さない
    });
    // 炭鉱格付け是正（開灤3・大同2・太原4、CN石炭総量不変）: 旧格付けのままのセーブだけ寄せる
    {
      const dt = st.bases.find((x) => x.id === 'datong'), ty = st.bases.find((x) => x.id === 'taiyuan');
      const ts = st.bases.find((x) => x.id === 'tangshan');
      if (dt?.industry?.coalMine === 4 && ty?.industry?.coalMine === 3 && (!ts || ts.industry?.coalMine === 2)) {
        dt.industry.coalMine = 2; ty.industry.coalMine = 4;
        if (ts) ts.industry.coalMine = 3;
        [dt, ty, ts].forEach((b) => { if (b) recalculateBaseIndustrialCapacity(b); });
      }
    }
    // 拠点拡充第1段階: 集約飛行場・港の分割（純増防止）と工事・船団・停泊の付け替え
    [['bandung', 'jakarta', 2], ['alor_setar', 'penang', 1], ['tianjin', 'beiping', 2]].forEach(([newId, aggId, refAir]) => {
      if (existingIds.has(newId)) return;
      const agg = st.bases.find((x) => x.id === aggId);
      if (agg && (agg.airbaseLv || 0) > refAir) agg.airbaseLv -= 1;
      (st.facilityQueue || []).forEach((q) => {
        if (q.kind === 'baseExpansion' && q.expansionKind === 'airfield' && q.baseId === aggId && agg) { q.targetLv = (agg.airbaseLv || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); }
      });
    });
    if (!existingIds.has('tianjin')) {
      const tjFresh = freshMap.get('tianjin');
      if (tjFresh && oldBeipingPortLv > (tjFresh.portLv || 0)) tjFresh.portLv = oldBeipingPortLv;
      (st.facilityQueue || []).forEach((q) => { if (q.kind === 'baseExpansion' && q.expansionKind === 'port' && q.baseId === 'beiping') { q.baseId = 'tianjin'; q.baseShort = '天津'; q.targetLv = Math.max(4, oldBeipingPortLv + 1); if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); } });
      (st.autoConvoys || []).forEach((ac) => { if (ac.fromBaseId === 'beiping') ac.fromBaseId = 'tianjin'; if (ac.toBaseId === 'beiping') ac.toBaseId = 'tianjin'; });
      (st.fleets || []).forEach((f) => { if (f.dockedBaseId === 'beiping') { f.dockedBaseId = 'tianjin'; const b = freshMap.get('tianjin'); if (b) { f.lat = b.lat; f.lon = b.lon; } } });
    }
    // 河川港化（ペカンバル・ハバロフスク）: 定期輸送の河川港宛先が
    // 解禁されたため（2026-12-23第2段階2c）、遡航区分内で運航できる
    // 航路はそのまま残す。区分超過・経路なしの旧航路だけ端点を外港へ
    // 付け替える防御を残す。停泊艦隊も入港可ならそのまま残し、
    // 区分超過の艦隊だけ外港へ移す（2026-12-23監査）。
    [['pekanbaru', 'singapore'], ['khabarovsk', 'vladivostok']].forEach(([riverId, seaId]) => {
      const seaBase = st.bases.find((x) => x.id === seaId);
      const riverBase = st.bases.find((x) => x.id === riverId);
      if (!seaBase || !riverBase) return;
      (st.autoConvoys || []).forEach((ac) => {
        if (ac.fromBaseId !== riverId && ac.toBaseId !== riverId) return;
        const fleet = (st.fleets || []).find((f) => f.id === ac.fleetId);
        const fromBase = st.bases.find((x) => x.id === ac.fromBaseId);
        const toBase = st.bases.find((x) => x.id === ac.toBaseId);
        const plan = fleet && fromBase && toBase
          ? global.SolomonStrategicTransport?.planConvoyLeg?.(st, fleet, fromBase, toBase)
          : null;
        const operable = plan ? plan.ok : Boolean(fleet && logi.canFleetDock?.(fleet, riverBase).ok);
        if (operable) return; // 新規河川航路を読込で消さない
        if (ac.fromBaseId === riverId) ac.fromBaseId = seaId;
        if (ac.toBaseId === riverId) ac.toBaseId = seaId;
        delete ac.pathNodeIds; delete ac.legPass; delete ac.riverReserve;
        const newFrom = st.bases.find((x) => x.id === ac.fromBaseId);
        const newTo = st.bases.find((x) => x.id === ac.toBaseId);
        if (newFrom && newTo) {
          ac.name = `${newFrom.short}${ac.oneWay ? '→' : '⇔'}${newTo.short} ${ac.oneWay ? '片道輸送便' : '定期船団'}`;
        }
        if (ac.fromBaseId === ac.toBaseId) { ac.active = false; ac.suspended = true; } // 両端が同一港になった航路は停止
      });
      (st.fleets || []).forEach((f) => {
        if (f.dockedBaseId === riverId && !(riverBase && logi.canFleetDock?.(f, riverBase).ok)) {
          f.dockedBaseId = seaId; f.lat = seaBase.lat; f.lon = seaBase.lon;
        }
      });
    });
    // 仏印分割: 自動船団の端点を内陸・河川港から外港へ付け替える（旧セーブのみ）
    (st.autoConvoys || []).forEach((ac) => {
      if (!existingIds.has('haiphong')) { if (ac.fromBaseId === 'hanoi') ac.fromBaseId = 'haiphong'; if (ac.toBaseId === 'hanoi') ac.toBaseId = 'haiphong'; }
      if (!existingIds.has('cam_ranh')) { if (ac.fromBaseId === 'saigon') ac.fromBaseId = 'cam_ranh'; if (ac.toBaseId === 'saigon') ac.toBaseId = 'cam_ranh'; }
    });
    // 工事キューの表示名・鉄道工事の対象拠点を現行定義へ追随させる
    (st.facilityQueue || []).forEach((q) => {
      if (q.baseId && freshMap.has(q.baseId)) q.baseShort = freshMap.get(q.baseId).short;
      if (q.railwayId === 'da_nang|cam_ranh' && q.targetBaseId === 'saigon') q.targetBaseId = 'cam_ranh';
    });
    const resyncedAggIds = new Set(); // 同じ集約側を複数分割で二重に差し引かない
    // 集約側自体が旧セーブに無い連鎖補完（例: 第1段階前のセーブでノボシビルスク・
    // オムスクが欠落し、その集約側とするバルナウル等も欠落）では、補完予定の
    // fresh拠点を集約側として扱う。所有者判定は補完で変わる前の初期所有者で
    // 見るため、ここで写し取る（拠点追加第2段階監査2027-01-01）。
    const freshOwnerById = new Map(freshBases.map((fb) => [fb.id, fb.owner]));
    const resyncFollowedIds = new Set(); // 集約側占領へ追随した新拠点（周辺多数派で反転し戻さない）
    const resyncDeductions = new Map(); // 周辺追随で反転した新拠点の差引分を集約側へ返すため記録
    [['tinian', 'saipan'], ['noumea', 'espiritu_santo'], ['sydney', 'brisbane'], ['hakodate', 'sapporo'], ['asahikawa', 'sapporo'], ['aomori', 'sendai'], ['takamatsu', 'kure'], ['okayama', 'hiroshima'],
      ['kobe', 'osaka'], ['kyoto', 'osaka'], ['nagasaki', 'sasebo'], ['moji', 'kitakyushu'], ['kumamoto', 'kagoshima'],
      ['kanazawa', 'niigata'], ['akita', 'niigata'], ['incheon', 'keijo'], ['hamhung', 'konan'], ['sinuiju', 'andong'],
      ['benxi', 'anzan'], ['fuxin', 'fushun'], ['jixi', 'seishin'], ['liaoyang', 'mukden'], ['siping', 'hsinking'], ['manzhouli', 'hailar'],
      ['trincomalee', 'colombo'], ['melbourne', 'sydney'], ['fremantle', 'perth'], ['nagpur', 'calcutta'], ['ahmedabad', 'bombay'], ['wellington', 'auckland'], ['newcastle_au', 'brisbane'],
      // 第1段階20件は新拠点の工業がゼロで集約側工業も減らしていないため、工業は差し引かず保持する（第3要素）
      ['buin', 'bougainville', true], ['cape_gloucester', 'rabaul', true], ['biak', 'hollandia', true], ['morotai', 'ambon', true], ['efate', 'espiritu_santo', true], ['pago_pago', 'apia', true], ['nauru', 'tarawa', true], ['majuro', 'jaluit', true], ['roi_namur', 'kwajalein', true], ['woleai', 'yap', true],
      ['phnom_penh', 'saigon', true], ['kota_bharu', 'kuala_lumpur', true], ['songkhla', 'hat_yai', true], ['prachuap', 'bangkok', true], ['chumphon', 'bangkok', true], ['akyab', 'rangoon', true], ['clark', 'manila', true], ['lingayen', 'manila', true], ['kendari', 'makassar', true], ['pontianak', 'banjarmasin', true],
      // 第2段階20件（イェナンジャウン油田は上の移行で総量を合わせ、工業は保持する）
      ['sarmi_wakde', 'sorong', true], ['aitape', 'wewak', true], ['finschhafen', 'lae', true], ['kiriwina', 'milne_bay', true], ['merauke', 'kupang', true], ['green_island', 'bougainville', true], ['emirau', 'kavieng', true], ['vella_lavella', 'new_georgia', true], ['abemama', 'tarawa', true], ['peleliu', 'palau', true],
      ['yenangyaung', 'rangoon', true], ['pekanbaru', 'medan', true], ['kalewa', 'mandalay', true], ['kuantan', 'kuala_lumpur', true], ['pattani', 'bangkok', true], ['tavoy', 'moulmein', true], ['aparri', 'manila', true], ['tacloban', 'cebu', true], ['semarang', 'jakarta', true], ['bali', 'soerabaja', true],
      // 仏印分割2件（セメント工場移転は上の移行で総量を合わせ、工業は保持する）
      ['haiphong', 'hanoi', true], ['cam_ranh', 'saigon', true],
      // 拠点拡充第1段階12件（資源移転・オハ相殺は上の移行で総量を合わせ、工業は保持する）
      ['sanya', 'guangzhou', true], ['haikou', 'guangzhou', true], ['taipei', 'takao_tw', true], ['tianjin', 'beiping', true],
      ['okha', 'nikolaevsk', true], ['bandung', 'jakarta', true], ['bintan', 'batavia', true], ['alor_setar', 'penang', true],
      ['sabang', 'medan', true], ['jolo', 'zamboanga', true], ['chittagong', 'calcutta', true], ['dimapur', 'calcutta', true],
      // 拠点拡充第2段階10件（唐山炭鉱・玉門油田は上の移行で総量を合わせ、工業は保持する）
      ['xiamen', 'fuzhou', true], ['jiujiang', 'nanchang', true], ['lianyungang', 'xuzhou', true], ['tangshan', 'beiping', true],
      ['yumen', 'lanzhou', true], ['baoshan', 'dali', true], ['hanzhong', 'xian', true],
      ['miyako', 'naha', true], ['ishigaki', 'naha', true], ['mokpo', 'gwangju', true],
      // 拠点拡充第3段階8件（321→329、工業なし・工業は保持）
      ['adak', 'dutch_harbor', true], ['kiska', 'attu', true], ['kodiak', 'seattle', true],
      ['thursday_island', 'cairns', true], ['manokwari', 'sorong', true],
      ['alice_springs', 'adelaide', true], ['qui_nhon', 'da_nang', true], ['ternate', 'ambon', true],
      // ディリ後追い（329→330、集約側クパンNLと所有NEUTRALが異なる。クパン占領済みなら追随）
      ['dili', 'kupang', true],
      // コロンバンガラ後追い（330→331、集約側ニュージョージア、工業なし・工業は保持）
      ['kolombangara', 'new_georgia', true],
      // 拠点拡充第4段階A14件（331→345、パダンのセメント工場移転は上の移行で総量を合わせ、工業は保持）
      ['etorofu', 'paramushiro', true], ['amami_oshima', 'kagoshima', true],
      ['guisui', 'baotou', true], ['bengbu', 'hefei', true], ['yueyang', 'changsha', true],
      ['lang_son', 'hanoi', true], ['savannakhet', 'vientiane', true],
      ['meiktila', 'toungoo', true], ['padang', 'medan', true],
      ['labuan', 'miri', true], ['jesselton', 'sandakan', true],
      ['santa_isabel', 'tulagi', true], ['port_blair', 'rangoon', true],
      ['kokoda', 'buna', true],
      // 拠点拡充第4段階B10件（345→355、工業移転なし・工業は保持）
      ['los_angeles', 'san_diego', true], ['portland', 'seattle', true],
      ['sitka', 'seattle', true], ['cold_bay', 'dutch_harbor', true],
      ['sovetskaya_gavan', 'komsomolsk', true], ['posyet', 'vladivostok', true],
      ['iman', 'ussuriysk', true], ['borzya', 'chita', true],
      ['alexandrovsk_sakhalinsky', 'nikolaevsk', true],
      ['birobidzhan', 'khabarovsk', true],
      // 拠点拡充第4段階C7件（367→374、工業なし・工業は保持）
      ['saiki', 'sasebo', true], ['zhangye', 'lanzhou', true],
      ['nakhon_si_thammarat', 'bangkok', true], ['cagayan_de_oro', 'manila', true],
      ['shemya', 'dutch_harbor', true], ['hilo', 'pearl_harbor', true],
      ['howland_baker', 'canton', true],
      // クラスノヤルスク追加（374→375、2027-01-01）: 相殺なし純増のため工業は
      // 保持（イルクーツクから差し引かない）。集約側イルクーツク占領済みの
      // 旧セーブでは所有追随し、ソ連守備を復活させない。守備・在庫の分割差引は
      // 既存パターンどおり集約側から行う（二重化防止）。
      ['krasnoyarsk', 'irkutsk', true],
      // 拠点追加第1段階（375→382、2027-01-01）: 相殺なし純増のため工業は保持。
      // 集約側占領済みの旧セーブでは所有追随し守備を復活させない（同盟・中立
      // 所有時は下の stage1AllyFollow で追随させない）。
      ['novosibirsk', 'irkutsk', true], ['omsk', 'irkutsk', true],
      ['kemerovo', 'irkutsk', true], ['magadan', 'okha', true],
      ['yakutsk', 'irkutsk', true], ['anadyr', 'petropavlovsk', true],
      ['nome', 'fairbanks', true],
      // 拠点追加第2段階（382→392、2027-01-01）: 相殺なし純増のため工業は保持。
      // タヒチ・クリスマス島・カブールは集約側占領で無血追随させない（下の noFollow）。
      ['barnaul', 'novosibirsk', true], ['karaganda', 'omsk', true],
      ['alma_ata', 'novosibirsk', true], ['tashkent', 'omsk', true],
      ['tahiti', 'noumea', true], ['kalgoorlie', 'perth', true],
      ['geraldton', 'perth', true], ['patna', 'calcutta', true],
      ['christmas_island', 'palmyra', true], ['kabul', 'lahore', true],
      // デンバー・エルパソ追加（392→394、2027-01-01）: 工業は上の移転リストと
      // 地図外流入相殺で総量不変のため保持。守備・在庫の分割差引は隣接する
      // ソルトレイクシティ／フェニックスから（集約側SF・サンディエゴの沿岸
      // 守備を空にしない）。集約側占領済みの旧セーブでは所有追随する。
      ['denver', 'salt_lake_city', true], ['el_paso', 'phoenix', true],
      // 日本本土7拠点追加（394→401、2027-01-01）: 相殺なし純増のため工業は保持。
      // 集約側占領済みの旧セーブでは所有追随し守備を復活させない。
      ['hamamatsu', 'nagoya', true], ['matsuyama', 'takamatsu', true],
      ['miyazaki', 'kagoshima', true], ['kushiro', 'muroran', true],
      ['obihiro', 'sapporo', true], ['wakkanai', 'toyohara', true],
      ['rumoi', 'sapporo', true],
      // 第1候補群8件（401→409、2027-01-01）: 工業ゼロ純増のため保持。集約側占領時は
      // 所有追随、同盟・中立所有時は非追随（下のリスト）、多数派無血反転の対象外
      ['hami', 'urumqi', true], ['kashgar', 'urumqi', true],
      ['tongliao', 'siping', true], ['gangneung', 'keijo', true],
      ['sibu', 'kuching', true], ['visakhapatnam', 'madras', true],
      ['mount_isa', 'townsville', true], ['albuquerque', 'el_paso', true],
      // 中国本土推し8件（409→417、2027-01-01）: 工業ゼロ純増のため保持
      ['yining', 'urumqi', true], ['aksu', 'urumqi', true],
      ['xining', 'lanzhou', true], ['yantai', 'qingdao', true],
      ['wuzhou', 'guangzhou', true], ['baise', 'nanning', true],
      ['wanxian', 'chongqing', true], ['gejiu', 'kunming', true],
      // 中国本土第2群15件（417→432、2027-01-01）: 工業ゼロ純増のため保持
      ['kuqa', 'urumqi', true], ['hotan', 'kashgar', true],
      ['tacheng', 'urumqi', true], ['altay', 'urumqi', true],
      ['dunhuang', 'yumen', true], ['wuwei', 'lanzhou', true],
      ['duolun', 'chengde', true], ['beihai', 'nanning', true],
      ['yibin', 'chongqing', true], ['simao', 'kunming', true],
      ['xingyi', 'guiyang', true], ['linfen', 'taiyuan', true],
      ['xinyang', 'wuhan', true], ['shangrao', 'nanchang', true],
      ['zhijiang', 'guiyang', true]].forEach(([newId, aggId, keepIndustry]) => {
      if (existingIds.has(newId)) return;
      const ref = freshMap.get(aggId);
      // 連鎖補完: 集約側も欠落している場合は補完予定のfresh拠点が集約側になる
      // （先行ペアで所有追随・差引済みの状態を引き継ぐ）。従来はここで素通りし、
      // 占領追随も守備差引も効かず旧所有者の守備が敵後方に湧いていた。
      const agg = st.bases.find((b) => b.id === aggId) || (!existingIds.has(aggId) ? ref : null);
      if (!agg || !ref) return;
      const prevMaxFood = agg.maxStock?.food || 0, prevMaxWater = agg.maxStock?.water || 0;
      agg.name = ref.name; agg.short = ref.short; agg.population = ref.population;
      if (keepIndustry) {
        // 旧セーブ補完で守備・航空機・在庫が純増しないよう、集約側から分割分を差し引く
        // （進行年セーブは補完側が圧縮されるため同じ率で差し引く。プレイヤー編成部隊は触らない）
        const freshNew = freshMap.get(newId);
        if (freshNew) {
          const aggMenBefore = (agg.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
          const aggStockBefore = {}; SAVE_STOCK_KEYS.forEach((k) => { aggStockBefore[k] = agg[k] || 0; });
          const freshOwnerBefore = freshNew.owner;
          const era = st.eraYear || 1935, gScale = era >= 1937 ? 0.5 : 1, sScale = era >= 1937 ? 0.4 : 1;
          // 集約側が占領等で所有者を変えている場合は新拠点も追随させ、旧所有者の守備・使用権を復活させない
          // （初期定義で所有者が異なる分割ペアは対象外）。ただしハウランド・ベーカー島は
          // 集約側カントン（英領）から354nm離れた米領であり、カントン占領だけで
          // 無血で占領側へ移らないよう追随させない（第4段階C監査2026-12-26）
          // 再監査2027-01-01: クラスノヤルスクは集約側イルクーツクが同盟・
          // 中立所有のときに追随すると、ソ連所有厳密判定のALSIB・疎開が
          // 永久に成立しなくなる。交戦相手所有の場合だけ追随させる。
          const krasAllyFollow = ['krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo',
            'magadan', 'yakutsk', 'anadyr', 'nome', 'barnaul', 'karaganda',
            'alma_ata', 'tashkent', 'tahiti', 'kalgoorlie', 'geraldton',
            'patna', 'christmas_island', 'kabul', 'denver', 'el_paso', 'hamamatsu', 'matsuyama', 'miyazaki', 'kushiro', 'obihiro', 'wakkanai', 'rumoi', 'hami','kashgar','tongliao','gangneung','sibu','visakhapatnam','mount_isa','albuquerque','yining','aksu','xining','yantai','wuzhou','baise','wanxian','gejiu','kuqa','hotan','tacheng','altay','dunhuang','wuwei','duolun','beihai','yibin','simao','xingyi','linfen','xinyang','shangrao','zhijiang'].includes(newId)
            && !global.SolomonHistorical?.isHostilePair?.(freshNew.owner, agg.owner, st)
            && !['JP', 'DE', 'IT', 'MAN'].includes(agg.owner); // 枢軸占領時は外交状態によらず追随
          if (!['howland_baker', 'tahiti', 'christmas_island', 'kabul'].includes(newId) && !krasAllyFollow && agg.owner !== freshOwnerById.get(aggId) && agg.owner !== freshNew.owner) { // タヒチ・クリスマス島は遠方、カブールは守備あり中立首都のため集約側占領で無血追随させない（拠点追加第2段階。連鎖補完では集約側の初期所有者と比較する）
            freshNew.owner = agg.owner; freshNew.groundUnits = []; freshNew.airUnits = {};
            resyncFollowedIds.add(newId);
            delete freshNew.airStandingOrder; delete freshNew.accessOwner; delete freshNew.airRepairQueue;
          }
          // 進行年圧縮では定員も同率で圧縮し、守備成長の到達定員が純増しないようにする
          if (gScale < 1) (freshNew.groundUnits || []).forEach((u) => {
            if (u.establishment) u.establishment = Math.round(u.establishment * gScale);
            if (u.garrisonBaseEst) u.garrisonBaseEst = Math.round(u.garrisonBaseEst * gScale);
          });
          let deduct = Math.ceil((freshNew.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0) * gScale);
          const stage1New = ['novosibirsk','omsk','kemerovo','magadan','yakutsk','anadyr','nome','barnaul','karaganda','alma_ata','tashkent','tahiti','kalgoorlie','geraldton','patna','christmas_island','kabul','denver','el_paso','hamamatsu','matsuyama','miyazaki','kushiro','obihiro','wakkanai','rumoi','hami','kashgar','tongliao','gangneung','sibu','visakhapatnam','mount_isa','albuquerque','yining','aksu','xining','yantai','wuzhou','baise','wanxian','gejiu','kuqa','hotan','tacheng','altay','dunhuang','wuwei','duolun','beihai','yibin','simao','xingyi','linfen','xinyang','shangrao','zhijiang'].includes(newId); // 拠点追加第1・第2段階とデンバー／エルパソ・日本本土7件は集約側最低守備を残し補完側を圧縮しない
          if (stage1New) { const aggInitMen = (agg.groundUnits || []).filter((u) => u.initialGarrison !== false).reduce((a, u) => a + (u.manpower || 0), 0); deduct = Math.min(deduct, Math.max(0, aggInitMen - 100)); } // 集約側を空にしない（監査2027-01-01）
          // 差引は新拠点守備と同国の初期守備のみ（天津の支那駐屯軍のように所有国と守備国が異なる分割にも対応）
          const deductOwners = new Set((freshNew.groundUnits || []).map((u) => u.owner));
          if (!deductOwners.size) deductOwners.add(freshNew.owner);
          (agg.groundUnits || []).filter((u) => u.initialGarrison !== false && deductOwners.has(u.owner)).sort((a, b) => (b.manpower || 0) - (a.manpower || 0)).forEach((u) => {
            const take = Math.min(deduct, u.manpower || 0); u.manpower -= take; deduct -= take;
            if (u.establishment) u.establishment = Math.max(u.manpower, u.establishment - take);
            if (u.garrisonBaseEst) u.garrisonBaseEst = Math.max(0, u.garrisonBaseEst - take);
            else if (take > 0) u.garrisonBaseEst = u.establishment || u.manpower || 0;
          });
          agg.groundUnits = (agg.groundUnits || []).filter((u) => (u.manpower || 0) > 0 || u.initialGarrison === false);
          // 装備も集約側初期守備から新拠点分を差し引く（沿岸砲等の二重化防止。不足分は新拠点側を圧縮）
          {
            const equipWant = {};
            (freshNew.groundUnits || []).forEach((u) => Object.entries(u.equipment || {}).forEach(([k, v]) => { equipWant[k] = (equipWant[k] || 0) + v; }));
            Object.entries(equipWant).forEach(([k, want]) => {
              let rest = want;
              (agg.groundUnits || []).filter((u) => u.initialGarrison !== false && deductOwners.has(u.owner)).forEach((u) => {
                if (rest <= 0 || !u.equipment?.[k]) return;
                const take = Math.min(rest, u.equipment[k]); u.equipment[k] -= take; rest -= take;
                if (u.equipment[k] <= 0) delete u.equipment[k];
              });
              if (rest > 0) (freshNew.groundUnits || []).forEach((u) => {
                if (rest <= 0 || !u.equipment?.[k]) return;
                const take = Math.min(rest, u.equipment[k]); u.equipment[k] -= take; rest -= take;
                if (u.equipment[k] <= 0) delete u.equipment[k];
              });
            });
          }
          // 集約側が枯渇している場合は不足分だけ補完側の守備を圧縮し純増を防ぐ
          if (deduct > 0 && !stage1New) { let short = Math.ceil(deduct / gScale);
            (freshNew.groundUnits || []).forEach((u) => { const take = Math.min(short, u.manpower || 0); u.manpower -= take; short -= take; if (u.establishment) u.establishment = Math.max(u.manpower, u.establishment - take); }); freshNew.groundUnits = (freshNew.groundUnits || []).filter((u) => (u.manpower || 0) > 0); }
          Object.entries(freshNew.airUnits || {}).forEach(([k, v]) => { const want = Math.round(v * sScale), have = agg.airUnits?.[k] || 0, take = Math.min(have, want); if (agg.airUnits?.[k]) agg.airUnits[k] = have - take; if (want > take) freshNew.airUnits[k] = Math.max(0, v - Math.ceil((want - take) / sScale)); });
          SAVE_STOCK_KEYS.forEach((k) => {
            if (typeof agg[k] === 'number' && typeof freshNew[k] === 'number') { const want = Math.round(freshNew[k] * sScale), take = Math.min(agg[k], want); agg[k] -= take; if (want > take) freshNew[k] = Math.max(0, freshNew[k] - Math.ceil((want - take) / sScale)); }
          });
          const stockDeducted = {}; Object.keys(aggStockBefore).forEach((k) => { stockDeducted[k] = Math.max(0, aggStockBefore[k] - (agg[k] || 0)); });
          resyncDeductions.set(newId, { aggId, freshOwnerBefore, menDeducted: Math.max(0, aggMenBefore - (agg.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0)), stockDeducted });
        }
      }
      if (!keepIndustry && !resyncedAggIds.has(aggId)) {
        resyncedAggIds.add(aggId);
        // 非破壊再同期: 分割分だけ差し引き、プレイヤー投資の超過分は保持する
        const mergedIndustry = {};
        new Set([...Object.keys(ref.industry || {}), ...Object.keys(agg.industry || {})]).forEach((k) => {
          mergedIndustry[k] = Math.max(ref.industry?.[k] || 0, (agg.industry?.[k] || 0) - (ref.industry?.[k] || 0));
        });
        agg.industry = mergedIndustry;
      }
      agg.prodPerTurn = { ...ref.prodPerTurn }; agg.maxStock = { ...ref.maxStock }; agg.innateCementProd = ref.innateCementProd;
      agg.tier = ref.tier; agg.airbaseLv = Math.max(agg.airbaseLv || 0, ref.airbaseLv || 0);
      agg.portLv = (ref.portLv || 0) === 0 ? 0 : Math.max(agg.portLv || 0, ref.portLv || 0);
      recalculateBaseIndustrialCapacity(agg);
      // 港湾・飛行場を拡張済みの旧セーブで食料・真水の在庫上限が初期値へ戻らないようにする
      const pLv = Math.max(1, agg.portLv || 1), aLv = agg.airbaseLv || 0;
      agg.maxStock.food = Math.max(prevMaxFood, pLv * 1000 + aLv * 350);
      agg.maxStock.water = Math.max(prevMaxWater, pLv * 900 + aLv * 300);
    });
    const preExistingBases = st.bases.slice(); // 連鎖反転防止の基礎（旧セーブ実在拠点）
    const missingBases = freshBases.filter((fb) => !existingIds.has(fb.id));
    if ((st.eraYear || 1935) > 1935) {
      // 進行年セーブ: 周辺所有へ追随する拠点を依存順に判定し、追随結果を次の判定へ反映する
      // （全州のように隣接が全て新拠点の飛び地湧きを防ぐ）。陸海の重複カウントは除去し、
      // 自国側の隣接が残る国境拠点（綏芬河等）は過半程度では反転させない。
      const pool = new Map(preExistingBases.map((b) => [b.id, b]));
      const flipDist = new Map(); // 追随の連鎖距離上限（単独占領拠点から内陸全域へ無血反転するのを防ぐ）
      const pending = new Set(missingBases.map((fb) => fb.id));
      // 集約側占領へ追随済みの新拠点は確定として扱い、周辺多数派判定の対象から外す
      // （アメリカ本土追加でロサンゼルスの内陸隣接が増え、追随後に反転し戻るのを防ぐ）
      missingBases.forEach((fb) => {
        if (resyncFollowedIds.has(fb.id) && pending.has(fb.id)) {
          pending.delete(fb.id); pool.set(fb.id, fb); st.bases.push(fb);
        }
      });
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (const fb of missingBases) {
          if (fb.id === 'dili') continue; // ディリはクパン追随を正とし、周辺多数派の汎用反転で上書きしない
          if (['novosibirsk','omsk','kemerovo','magadan','yakutsk','anadyr','nome','barnaul','karaganda','alma_ata','tashkent','tahiti','kalgoorlie','geraldton','patna','christmas_island','kabul','denver','el_paso','hamamatsu','matsuyama','miyazaki','kushiro','obihiro','wakkanai','rumoi','hami','kashgar','tongliao','gangneung','sibu','visakhapatnam','mount_isa','albuquerque','yining','aksu','xining','yantai','wuzhou','baise','wanxian','gejiu','kuqa','hotan','tacheng','altay','dunhuang','wuwei','duolun','beihai','yibin','simao','xingyi','linfen','xinyang','shangrao','zhijiang'].includes(fb.id)) continue; // 拠点追加第1・第2段階とデンバー／エルパソ・日本本土7件は集約側追随のみ（単独隣接・連鎖の無血反転防止、監査2027-01-01）
          if (!pending.has(fb.id)) continue;
          const neighborWeights = new Map(); // 陸路隣接を海路より重く見る（仁川—京城・羅津—清津等）
          (fb.routes || []).forEach((lr) => neighborWeights.set(lr.to, Math.max(neighborWeights.get(lr.to) || 0, 1)));
          (fb.landRoutes || []).forEach((lr) => neighborWeights.set(lr.to, Math.max(neighborWeights.get(lr.to) || 0, 2)));
          const neighborOwners = [...neighborWeights.entries()].filter(([id]) => pool.has(id));
          if (!neighborOwners.length) continue;
          const counts = {}; neighborOwners.forEach(([id, w]) => { const o = pool.get(id).owner; counts[o] = (counts[o] || 0) + w; });
          const majority = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
          const histApi = global.SolomonHistorical;
          const atWarWithMajority = majority ? (histApi?.isWarPair ? histApi.isWarPair(fb.owner, majority[0], st) : false) : false;
          const alliedWithMajority = majority ? Boolean(getLogi().isAlliedFaction?.(fb.owner, majority[0])) : false;
          const ownSideNeighbors = counts[fb.owner] || 0;
          const totalWeight = Object.values(counts).reduce((a, v) => a + v, 0);
          const share = majority ? majority[1] / totalWeight : 0;
          const threshold = ownSideNeighbors >= 2 ? 0.75 : 0.5; // 自国側の陸路隣接が残る国境拠点だけ厳しく見る
          const chainDist = majority ? Math.min(...neighborOwners.filter(([id]) => pool.get(id).owner === majority[0]).map(([id]) => (flipDist.get(id) || 0) + Math.hypot((fb.lat - pool.get(id).lat) * 60, (fb.lon - pool.get(id).lon) * 48))) : Infinity;
          if (majority && atWarWithMajority && !alliedWithMajority && share >= threshold && (neighborOwners.length === 1 || majority[1] >= 2) && majority[0] !== fb.owner && chainDist <= 650) {
            flipDist.set(fb.id, chainDist);
            fb.owner = majority[0];
            fb.groundUnits = (fb.groundUnits || []).filter((u) => u.owner === fb.owner);
            // 旧所有者の航空機・常設命令・使用権を敵拠点に残さない
            fb.airUnits = {};
            delete fb.airStandingOrder; delete fb.airRepairQueue;
            if (fb.accessOwner && fb.accessOwner !== fb.owner) delete fb.accessOwner;
            pending.delete(fb.id); pool.set(fb.id, fb); st.bases.push(fb); progressed = true;
          }
        }
      }
      // 追随しなかった新拠点も、進行年セーブでは初期在庫・守備を圧縮して湧かせる（総兵力・在庫の純増抑制）。
      // 1936年程度の平時セーブでは初期配備をそのまま補完する。
      missingBases.forEach((fb) => {
        if ((st.eraYear || 1935) >= 1937) {
          SAVE_STOCK_KEYS.forEach((k) => { if (typeof fb[k] === 'number') fb[k] = Math.round(fb[k] * 0.4); });
          (fb.groundUnits || []).forEach((u) => { u.manpower = Math.round((u.manpower || 0) * 0.5); });
          Object.keys(fb.airUnits || {}).forEach((k) => { fb.airUnits[k] = Math.round((fb.airUnits[k] || 0) * 0.4); });
        }
        if (pending.has(fb.id)) st.bases.push(fb);
      });
    } else {
      missingBases.forEach((fb) => st.bases.push(fb));
    }
    // 全拠点規模点検（2026-12-25）: パレンバン油田5→4・タラカン1→2の再配分を
    // 旧セーブへ反映（総量不変）。年代分岐の外で、旧配分5/1のときだけ4/2へ
    // 移す冪等形にする（1937年セーブでも走り、投資済み6/1は読込を繰り返しても
    // 投資分が消えない。タラカン自体が無い旧セーブは補完分2Lvと合わせて
    // パレンバン5→4だけ行う）。
    {
      const pal = st.bases.find((x) => x.id === 'batavia'), tar = st.bases.find((x) => x.id === 'tarakan');
      if (pal?.industry && tar?.industry && pal.industry.oilField === 5 && tar.industry.oilField === 1) {
        pal.industry.oilField = 4; tar.industry.oilField = 2;
        recalculateBaseIndustrialCapacity(pal); recalculateBaseIndustrialCapacity(tar);
      } else if (pal?.industry && tar?.industry && !existingIds.has('tarakan')
        && pal.industry.oilField >= 5 && tar.industry.oilField === 2) {
        // タラカン補完前セーブでは集約分1Lvだけパレンバンから差し引く
        // （ミナス発見済み・投資超過分はパレンバン側に残し、後段の移転で扱う）
        pal.industry.oilField -= 1;
        recalculateBaseIndustrialCapacity(pal);
      }
    }
    // 周辺追随で反転した新拠点は守備が消えるため、集約側から差し引いた分を返す（消失防止）
    resyncDeductions.forEach((rec, newId) => {
      const nb = st.bases.find((b) => b.id === newId), agg = st.bases.find((b) => b.id === rec.aggId);
      if (!nb || !agg || nb.owner === rec.freshOwnerBefore) return;
      if (rec.menDeducted > 0) {
        let u = (agg.groundUnits || []).find((x) => x.owner === agg.owner && x.initialGarrison !== false);
        if (!u) { u = { id: `${agg.id}_garrison`, name: `${agg.short}警備隊`, owner: agg.owner, category: 'infantry', manpower: 0, orgPct: 100, equipment: {}, initialGarrison: true }; agg.groundUnits = [...(agg.groundUnits || []), u]; }
        u.manpower = (u.manpower || 0) + rec.menDeducted;
        if (u.establishment) u.establishment = Math.max(u.manpower, u.establishment);
      }
      Object.entries(rec.stockDeducted || {}).forEach(([k, v]) => { const take = Math.min(v, nb[k] || 0); if (take > 0) { nb[k] -= take; agg[k] = (agg[k] || 0) + take; } });
    });
    // ディリ旧セーブ補完の整合: クパンがAU化していた場合は連合軍進駐済みとして
    // 扱い（名称・飛行場・守備・フラグ）、1943年以降のNEUTRAL補完は進駐失効済みとする
    if (!existingIds.has('dili')) {
      const dili = st.bases.find((b) => b.id === 'dili');
      if (dili && dili.owner === 'AU') {
        st.historical = st.historical || {}; st.historical.flags = st.historical.flags || {};
        st.historical.timelineDone = st.historical.timelineDone || {};
        st.historical.flags.diliAlliedOccupation = true;
        st.historical.timelineDone.dili_allied_occupation1941 = true;
        dili.name = 'ディリ（ポルトガル領ティモール・連合軍進駐）';
        dili.airbaseLv = Math.max(dili.airbaseLv || 0, 1); dili.portLv = Math.max(dili.portLv || 0, 1);
        delete dili.accessOwner;
        dili.groundUnits = dili.groundUnits || [];
        const existingAu = dili.groundUnits.filter((u) => u.owner === 'AU').reduce((a, u) => a + (u.manpower || 0), 0);
        const need = Math.max(0, 400 - existingAu);
        const mob = st.historical.mobilization?.AU;
        const actual = mob ? Math.min(need, Math.max(0, mob.manpower || 0)) : need;
        if (mob) mob.manpower = Math.max(0, (mob.manpower || 0) - actual);
        if (actual > 0 && !dili.groundUnits.some((u) => u.id === 'au_dili_sparrow_force')) {
          dili.groundUnits.push({ id: 'au_dili_sparrow_force', name: '豪州軍 スパロー・フォース分遣隊（蘭印軍分遣隊含む）', owner: 'AU', category: 'infantry', manpower: actual, establishment: actual, orgPct: 90, equipment: { au_lee_enfield_set: 2, au_bren_lmg: 2, au_vickers_mmg: 1 }, initialGarrison: false });
        }
      } else if (dili && dili.owner === 'NEUTRAL' && (st.eraYear || 1935) >= 1943) {
        st.historical = st.historical || {}; st.historical.timelineDone = st.historical.timelineDone || {};
        st.historical.timelineDone.dili_allied_occupation1941 = true; // 1943年以降は進駐失効
        delete dili.accessOwner;
      }
    }
    // クラスノヤルスク監査（2027-01-01）: ALSIB開始済み（alsibRoute）の
    // 旧セーブでは開始イベントが消費済みで飛行場Lv3化が二度と走らないため、
    // 補完側・既存側ともLv3を下限として反映する（投資超過分は保持）。
    // 疎開工場は未発火なら次ターン処理で発火するためここでは足さない
    // （期限切れで失効済みのセーブへ工場を復活させない）。
    // 再監査2027-01-01: 1942年9月の開始より前の年代ではフラグが真でも
    // Lv3化しない（改竄フラグで1935年から効くのを防ぐ。所有者は問わない。
    // ALSIB開始後に占領された正規セーブの補完を壊さないため）。
    if (st.historical?.flags?.alsibRoute
      && ((st.eraYear || 1935) > 1942 || ((st.eraYear || 1935) === 1942 && (st.eraMonth || 1) >= 9))) {
      const kras = st.bases.find((b) => b.id === 'krasnoyarsk');
      if (kras) kras.airbaseLv = Math.max(kras.airbaseLv || 0, 3);
      const yak = st.bases.find((b) => b.id === 'yakutsk');
      if (yak) yak.airbaseLv = Math.max(yak.airbaseLv || 0, 2);
    }
    // 仏印分割: 進駐済みセーブでは使用権を新拠点へ継承し、旧ハノイ停泊艦隊は外港ハイフォンへ移す
    {
      const byId = new Map(st.bases.map((b) => [b.id, b]));
      const flags = st.historical?.flags || {};
      [['haiphong', 'hanoi', flags.northernIndochina || flags.southernIndochina], ['cam_ranh', 'saigon', flags.southernIndochina], ['qui_nhon', 'da_nang', flags.southernIndochina], ['lang_son', 'hanoi', flags.northernIndochina]].forEach(([newId, aggId, progressed]) => {
        if (existingIds.has(newId)) return; // 現行セーブで消した使用権を復活させない
        const nb = byId.get(newId), agg = byId.get(aggId);
        if (progressed && nb && agg && nb.owner === 'FR' && agg.accessOwner === 'JP') nb.accessOwner = 'JP'; // 進駐フラグと集約側使用権の両方が残る場合のみ継承
      });
      (st.fleets || []).forEach((f) => {
        // 内陸ハノイへは停泊できないため外港へ移す。サイゴンは下流河川港のため
        // 遡航区分内で入港可な艦隊はそのまま残し、区分超過だけ外港へ移す
        // （2026-12-23監査: 無条件だと現行セーブの仏印艦隊が読込のたびに移動していた）。
        const docked = f.dockedBaseId ? byId.get(f.dockedBaseId) : null;
        const moveTo = f.dockedBaseId === 'hanoi' ? 'haiphong'
          : (f.dockedBaseId === 'saigon' && !(docked && logi.canFleetDock?.(f, docked).ok)) ? 'cam_ranh' : null;
        if (moveTo && byId.has(moveTo)) { const b = byId.get(moveTo); f.dockedBaseId = moveTo; f.lat = b.lat; f.lon = b.lon; }
        else if (f.dockedBaseId && byId.has(f.dockedBaseId) && ['haiphong', 'cam_ranh'].includes(f.dockedBaseId)) { const b = byId.get(f.dockedBaseId); f.lat = b.lat; f.lon = b.lon; }
      });
    }
    // 第2段階: ミナス潜在鉱床はパレンバン（batavia）集約からペカンバル実地へ移転。旧セーブで発見済みなら発見状態・油田超過分・上限・試掘キューを移し二重発見を防ぐ
    {
      const pal = st.bases.find((x) => x.id === 'batavia'), pek = st.bases.find((x) => x.id === 'pekanbaru');
      const palFound = (pal?.discoveredDepositIds || []).includes('sumatra_minas_oil');
      const pekFound = (pek?.discoveredDepositIds || []).includes('sumatra_minas_oil');
      if (pal && pek && palFound) {
        // 両方に発見IDがある場合も超過分・上限を一本化する
        pal.discoveredDepositIds = pal.discoveredDepositIds.filter((d) => d !== 'sumatra_minas_oil');
        if (!pekFound) pek.discoveredDepositIds = [...(pek.discoveredDepositIds || []), 'sumatra_minas_oil'];
        const palLv = pal.industry?.oilField || 0;
        // 発見済み移転でペカンバルが油田Lv0に固定されないよう最低1Lvを移す（Lv0時は総量+1を許容）
        const excess = palLv > 0 ? Math.min(palLv, Math.max(1, palLv - 4)) : 0; // パレンバン基礎油田は全拠点点検で4Lv
        if (excess > 0) pal.industry.oilField -= excess;
        pek.industry = pek.industry || {};
        pek.industry.oilField = (pek.industry.oilField || 0) + Math.max(excess, pekFound ? 0 : 1);
        pek.resourceCaps = pek.resourceCaps || {};
        pek.resourceCaps.oilField = Math.max(pek.resourceCaps.oilField || 0, pal.resourceCaps?.oilField || 0, 16);
        // パレンバン側の拡張上限は現在Lvへ固定し、総上限の純増を防ぐ
        if (pal.resourceCaps?.oilField) pal.resourceCaps.oilField = pal.industry?.oilField || 0;
        recalculateBaseIndustrialCapacity(pal); recalculateBaseIndustrialCapacity(pek);
      }
      // 試掘キューは未発見の場合のみ移す（発見済みと併存する異常セーブで油田が跳ねないように）
      if (!(pek?.discoveredDepositIds || []).includes('sumatra_minas_oil')) {
        (st.facilityQueue || []).forEach((q) => { if (q.kind === 'survey' && q.depositId === 'sumatra_minas_oil' && q.baseId === 'batavia') q.baseId = 'pekanbaru'; });
      }
    }
    // 第2段階: 玉門潜在油田は蘭州集約から玉門実地へ移転。旧セーブで発見済みなら発見状態・油田・上限・試掘キューを移し二重発見を防ぐ
    {
      const lz = st.bases.find((x) => x.id === 'lanzhou'), ym = st.bases.find((x) => x.id === 'yumen');
      const lzFound = (lz?.discoveredDepositIds || []).includes('yumen_oil_field');
      const ymFound = (ym?.discoveredDepositIds || []).includes('yumen_oil_field');
      if (lz && ym && lzFound) {
        lz.discoveredDepositIds = lz.discoveredDepositIds.filter((d) => d !== 'yumen_oil_field');
        if (!ymFound) ym.discoveredDepositIds = [...(ym.discoveredDepositIds || []), 'yumen_oil_field'];
        const moveOil = lz.industry?.oilField || 0; // 投資超過分も実地玉門へ全て移す（蘭州に原油生産を残さない）
        if (moveOil > 0) lz.industry.oilField -= moveOil;
        ym.industry = ym.industry || {};
        ym.industry.oilField = Math.max(ym.industry.oilField || 0, moveOil, ymFound ? 0 : 1); // 発見済みは解禁Lv1が最低（1939年産出は小規模）
        const dmg = lz.industryDamage?.oilField || 0;
        if (dmg > 0 && moveOil > 0) { const move = Math.min(dmg, moveOil); lz.industryDamage.oilField = dmg - move; ym.industryDamage = ym.industryDamage || {}; ym.industryDamage.oilField = (ym.industryDamage.oilField || 0) + move; }
        ym.resourceCaps = ym.resourceCaps || {};
        ym.resourceCaps.oilField = Math.max(ym.resourceCaps.oilField || 0, lz.resourceCaps?.oilField || 0, 3, ym.industry.oilField || 0);
        if (lz.resourceCaps?.oilField) lz.resourceCaps.oilField = lz.industry?.oilField || 0;
        recalculateBaseIndustrialCapacity(lz); recalculateBaseIndustrialCapacity(ym);
      }
      if (lz && ym && !existingIds.has('yumen')) {
        // 旧集約で建てられた精油所1Lvは実地玉門へ移す（投資超過分は蘭州に残る）
        if ((lz.industry?.refinery || 0) > 0) {
          lz.industry.refinery -= 1;
          ym.industry = ym.industry || {}; ym.industry.refinery = (ym.industry.refinery || 0) + 1;
          const dmg = lz.industryDamage?.refinery || 0;
          if (dmg > 0) { const move = Math.min(dmg, 1); lz.industryDamage.refinery = dmg - move; ym.industryDamage = ym.industryDamage || {}; ym.industryDamage.refinery = (ym.industryDamage.refinery || 0) + move; }
          if (lz.resourceCaps?.refinery) lz.resourceCaps.refinery = Math.max(lz.industry.refinery, lz.resourceCaps.refinery - 1);
          recalculateBaseIndustrialCapacity(lz); recalculateBaseIndustrialCapacity(ym);
        }
        (st.facilityQueue || []).forEach((q) => {
          if (q.kind === 'facility' && q.facilityKey === 'refinery' && q.baseId === 'lanzhou') { q.baseId = 'yumen'; q.baseShort = '玉門'; q.targetLv = (ym.industry?.refinery || 0) + 1; if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`); }
        });
      }
    }
    // 異常系セーブの残留キュー対策: 玉門試掘は蘭州に残さず、発見済みなら無駄な試掘を取り消す。
    // 北平に残った炭鉱工事は実地唐山へ移し、北平へ炭鉱が復活して二重化しないようにする。
    {
      const lz = st.bases.find((x) => x.id === 'lanzhou'), ym = st.bases.find((x) => x.id === 'yumen');
      const discovered = (lz?.discoveredDepositIds || []).includes('yumen_oil_field')
        || (ym?.discoveredDepositIds || []).includes('yumen_oil_field');
      if (ym) st.facilityQueue = (st.facilityQueue || []).filter((q) => {
        if (q.kind === 'survey' && q.depositId === 'yumen_oil_field' && q.baseId === 'lanzhou') {
          if (discovered) return false;
          q.baseId = 'yumen'; q.baseShort = '玉門';
        }
        return true;
      });
      const bp = st.bases.find((x) => x.id === 'beiping'), ts = st.bases.find((x) => x.id === 'tangshan');
      if (bp && ts && !(bp.industry?.coalMine > 0) && (ts.industry?.coalMine > 0)) {
        (st.facilityQueue || []).forEach((q) => {
          if (q.kind === 'facility' && q.facilityKey === 'coalMine' && q.baseId === 'beiping') {
            q.baseId = 'tangshan'; q.baseShort = '唐山'; q.targetLv = (ts.industry.coalMine || 0) + 1;
            if (q.label) q.label = q.label.replace(/Lv\.\d+/, `Lv.${q.targetLv}`);
          }
        });
      }
    }
    // 最終クランプ: 再同期・移転が終わった後に、工業Lv・埋蔵上限・在庫を正本上限へ寄せる
    st.bases.forEach((b) => {
      const ref = freshMap.get(b.id);
      if (!b.industry || typeof b.industry !== 'object' || Array.isArray(b.industry)) b.industry = { ...(ref?.industry || {}) };
      ['maxStock', 'prodPerTurn', 'resourceCaps'].forEach((k) => {
        if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) b[k] = { ...(ref?.[k] || {}) };
      });
        // 工業Lvは施設定義の上限へクランプする（一次産業は埋蔵上限まで。未知キーは除去）。
        // 在庫上限もセーブ側maxStockではなく正本式で判定し、改竄した上限で回避できないようにする
        // （コロンバンガラ監査で発見した全拠点共通の穴）。
        {
          const FACILITY_TYPES = world.INDUSTRIAL_FACILITY_TYPES || {};
          const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[b.id];
          const legacyCap = { batavia: { oilField: 16 }, lanzhou: { oilField: 6 } }[b.id] || {}; // 分割前の集約上限（ミナス・玉門）
          const depFound = dep && (b.discoveredDepositIds || []).includes(dep.id); // 発見状態はセーブが正本（旧セーブ移転では年代前でも保持）
          Object.keys(b.industry || {}).forEach((k) => {
            const def = FACILITY_TYPES[k];
            if (!def) { delete b.industry[k]; return; }
            let limit = def.category === 'primary' ? 0 : (def.maxLv || 8);
            if (def.category === 'primary') {
              limit = ref?.resourceCaps?.[k] || 0;
              if (depFound && dep.facilityKey === k) limit = Math.max(limit, dep.newMaxLv || 0);
              // セーブ側の上限が正本より低い場合はそちらを尊重する（ミナス発見時のパレンバン上限固定など）
              if (Number.isFinite(b.resourceCaps?.[k])) limit = Math.min(limit, Math.max(0, b.resourceCaps[k]));
              limit = Math.max(limit, Math.min(b.industry[k] || 0, (ref?.industry?.[k] || 0) + 1)); // 旧集約投資の残存許容
              if (legacyCap[k]) limit = Math.max(limit, Math.min(b.resourceCaps[k] || 0, legacyCap[k]));
              b.resourceCaps[k] = limit;
            }
            b.industry[k] = Number.isFinite(b.industry[k]) ? Math.min(limit, Math.max(0, Math.round(b.industry[k]))) : 0;
          });
          // 産業キー欠落時も埋蔵上限だけ改竄して新規建設できないよう、全一次施設を正本へ寄せる
          Object.keys(FACILITY_TYPES).forEach((k) => {
            const def = FACILITY_TYPES[k];
            if (def.category !== 'primary') { delete b.resourceCaps[k]; return; }
            let limit = ref?.resourceCaps?.[k] || 0;
            if (depFound && dep.facilityKey === k) limit = Math.max(limit, dep.newMaxLv || 0);
            if (Number.isFinite(b.resourceCaps?.[k])) limit = Math.min(limit, Math.max(0, b.resourceCaps[k]));
            // 旧集約拠点に残った投資分（ラングーン油田など）は現在Lvまで許容する（上限は現在Lvで固定）
            limit = Math.max(limit, Math.min(b.industry[k] || 0, (ref?.industry?.[k] || 0) + 1));
            if (legacyCap[k]) limit = Math.max(limit, Math.min(b.resourceCaps[k] || 0, legacyCap[k]));
            b.resourceCaps[k] = limit;
            if ((b.industry[k] || 0) > limit) b.industry[k] = limit;
          });
        }
        {
          const canonicalMax = world.buildMaxStockOf
            ? world.buildMaxStockOf(b.industry || {}, b.portLv, b.airbaseLv, b.isDockyard) : {};
          SAVE_STOCK_KEYS.forEach((k) => {
            const cap = Math.max(20000, (canonicalMax[k] || 0) * 4);
            b[k] = Number.isFinite(b[k]) ? Math.min(cap, Math.max(0, b[k])) : 0;
          });
        }
      recalculateBaseIndustrialCapacity(b);
      syncBaseFuelTotal(b);
    });
    global.SolomonHistorical?.ensureRailways?.(st);
  }

  const STATIC_BASE_KEYS = new Set([
    'lat', 'lon', 'zoneId', 'terrainSize', 'battleTerrain', 'waterSource', 'isPort', 'canLand', 'riverPort',
    'tier', 'maxAirType', 'maxAirbaseLv', 'maxPortLv', 'relayHub', 'routes', 'landRoutes', 'maxStock', 'riverClass',
    'innateCementProd', 'prodPerTurn', 'name', 'short', 'fuel', 'population'
  ]);

  // 拠点の既定値省略（2027-01-01、拠点追加の前提でセーブ余裕を作る）:
  // 書き出しで既定値と一致する項目だけを落とし、読込で補完する。欠落と
  // 既定値が同義でない項目（在庫・工業の古代セーブ種付け、portLv等の
  // 初期Lv復帰、beachThroughput/runwayLengthの再計算、securityの都市別
  // 既定）があるため、省略形式マーカー baseDefaultsOmitted のある
  // セーブだけ補完し、マーカーの無い旧セーブは従来移行をそのまま通す。
  // fortIntegrity（欠落=100%・0=枯渇）やターン刻印類は同義でないため
  // 対象外。形式はv3のまま追加マーカーで表す。
  const BASE_SAVE_DEFAULTS = {
    portLv: 0, airbaseLv: 0, runwayLength: 0, beachThroughput: 0, runwayDamage: 0,
    fortLevel: 0, minefields: 0, prepSuppressTurns: 0, prepSuppressPower: 0,
    occupationResistance: 0, operationResolvedTurn: 0, operationExecutedTurn: 0,
    security: 70, allyBurdenFactor: 1, isDockyard: false,
    groundBattle: null, lastOperationReport: null, accessOwner: null,
    industry: {}, airUnits: {}, equipmentStock: {}, facilities: {}, knownBy: {},
    groundUnits: [], airRepairQueue: []
  };
  SAVE_STOCK_KEYS.forEach((k) => { BASE_SAVE_DEFAULTS[k] = 0; });
  const isBaseSaveDefault = (v, def) => {
    if (Array.isArray(def)) return Array.isArray(v) && !v.length;
    if (def && typeof def === 'object') {
      return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length;
    }
    return v === def;
  };
  // 省略形式セーブの拠点欠落・型異常を既定値へ寄せる（移行・種付けより前。
  // 数値文字列は数値化し、非有限・型違いは既定値にして初期定義からの
  // 復活や暴走を防ぐ。範囲クランプは後段の既存正規化に任せる）
  const TEMPLATE_LABELS = { marine: '海軍陸戦隊', garrison: '治安・守備部隊',
    independent_brigade: '独立混成旅団', type_a_division: '甲師団',
    type_b_division: '乙師団', infantry_division: '歩兵師団' };
  function fillBaseSaveDefaults(b) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return;
    Object.entries(BASE_SAVE_DEFAULTS).forEach(([k, def]) => {
      const v = b[k];
      if (v === undefined) { b[k] = Array.isArray(def) ? [] : (def && typeof def === 'object' ? {} : def); return; }
      if (typeof def === 'number') {
        const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
        b[k] = Number.isFinite(n) ? n : def;
      } else if (typeof def === 'boolean') {
        if (typeof v !== 'boolean') b[k] = def;
      } else if (Array.isArray(def)) {
        if (!Array.isArray(v)) b[k] = [];
      } else if (def && typeof def === 'object') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) b[k] = {};
      }
      // null既定（groundBattle等）は値があればそのまま後段の検証に任せる
    });
    // 入れ子の既定省略分: rearmTurnsLeft欠落は <=0 / ===0 判定が偽になる
    // ため0へ戻す（型異常も0。兵装転換中でない状態として扱う）
    if (b.ordnanceState && typeof b.ordnanceState === 'object' && !Array.isArray(b.ordnanceState)) {
      const r = b.ordnanceState.rearmTurnsLeft;
      const n = typeof r === 'string' && r.trim() !== '' ? Number(r) : r;
      b.ordnanceState.rearmTurnsLeft = Number.isFinite(n) ? n : 0;
    }
    // セーブ圧縮分の補完（2027-01-01。マーカー付きセーブのみここを通る）
    if (b.knownBy && typeof b.knownBy === 'object' && !Object.keys(b.knownBy).length) {
      b.knownBy = { JP: true, US: true, CN: true };
    }
    if (b.ordnanceState === undefined) b.ordnanceState = { mode: 'torpedo', rearmTurnsLeft: 0 };
    if (Array.isArray(b.groundUnits)) b.groundUnits.forEach((u) => {
      if (!u || typeof u !== 'object' || Array.isArray(u)) return;
      if (u.operationOrder && u.operationOrderSource === undefined) u.operationOrderSource = 'auto';
      if (u.equipmentFill != null && u.equipmentFillSeeded === undefined) u.equipmentFillSeeded = true;
      if (u.equipmentFill != null && u.equipmentFillBaseline === undefined) u.equipmentFillBaseline = u.equipmentFill;
      if (u.templateKey && u.templateLabel === undefined && TEMPLATE_LABELS[u.templateKey]) {
        u.templateLabel = TEMPLATE_LABELS[u.templateKey];
      }
    });
  }

  function exportStrategicSaveData(strategicState) {
    if (!strategicState) return '{}';
    // 未確認intel（拠点・艦隊とも全体の約半分）は保存せず、読込時に再生成する（localStorage上限対策）
    const slimIntel = (intel, keep) => {
      if (!intel || typeof intel !== 'object') return intel;
      const out = {};
      Object.entries(intel).forEach(([side, v]) => { if (v && keep(v)) out[side] = v; });
      return Object.keys(out).length ? out : undefined;
    };
    const world = global.SolomonStrategicWorld;
    const slimBases = (strategicState.bases || []).map((b) => {
      const out = {};
      Object.keys(b).forEach((k) => { if (!STATIC_BASE_KEYS.has(k)) out[k] = b[k]; });
      // 0値・空コンテナ・既定値一致分は保存しない（読込時に補完・再導出。元状態は変更しない）
      if (out.industry) { out.industry = { ...out.industry }; Object.keys(out.industry).forEach((k) => { if (!out.industry[k]) delete out.industry[k]; }); }
      if (out.resourceCaps && world?.buildInitialResourceCaps) {
        const def = world.buildInitialResourceCaps(b.industry || {});
        out.resourceCaps = { ...out.resourceCaps };
        Object.keys(out.resourceCaps).forEach((k) => { if (out.resourceCaps[k] === def[k]) delete out.resourceCaps[k]; });
        if (!Object.keys(out.resourceCaps).length) delete out.resourceCaps;
      }
      if (out.industryDamage && !Object.keys(out.industryDamage).length) delete out.industryDamage;
      delete out.industryStatus; // 表示キャッシュ（毎ターン再計算）。読込直後は空で、次ターンで再生成される
      if (Array.isArray(out.discoveredDepositIds) && !out.discoveredDepositIds.length) delete out.discoveredDepositIds;
      out.intel = slimIntel(b.intel, (v) => v.everInspected || (v.detailLevel || 0) > 0 || v.dockyardKnown != null || v.dockyardActivityLv != null);
      if (!out.intel) delete out.intel;
      // 陸上部隊は既定値（行軍なし・予備でない・抽象装備空）と長小数を削る（読込側は既定値前提で読む）
      if (Array.isArray(out.groundUnits)) out.groundUnits = out.groundUnits.map((u) => {
        if (!u || typeof u !== 'object') return u;
        const unitOut = { ...u };
        if (!unitOut.marching) delete unitOut.marching;
        if (!unitOut.reserve) delete unitOut.reserve;
        // 既定値・導出可能な部隊項目は保存しない（読込時にマーカーを見て
        // 補完する。セーブ圧縮2027-01-01、拠点追加の容量確保）
        if (unitOut.operationOrderSource === 'auto') delete unitOut.operationOrderSource;
        if (unitOut.equipmentFillSeeded === true && unitOut.equipmentFill != null) delete unitOut.equipmentFillSeeded;
        if (unitOut.equipmentFillBaseline != null && unitOut.equipmentFillBaseline === unitOut.equipmentFill) delete unitOut.equipmentFillBaseline;
        if (unitOut.templateKey && unitOut.templateLabel
          && TEMPLATE_LABELS[unitOut.templateKey] === unitOut.templateLabel) delete unitOut.templateLabel;
        if (unitOut.abstractEquipment && !Object.keys(unitOut.abstractEquipment).length) delete unitOut.abstractEquipment;
        ['equipmentNeedProfile', 'equipmentCreditByCat'].forEach((k) => {
          if (unitOut[k] && typeof unitOut[k] === 'object') {
            unitOut[k] = Object.fromEntries(Object.entries(unitOut[k])
              .map(([cat, v]) => [cat, typeof v === 'number' ? Math.round(v * 10000) / 10000 : v]));
          }
        });
        return unitOut;
      });
      // 入れ子の0項目も保存しない（industryの0省略と同方式。元状態は
      // 変更しないよう複製してから落とす）
      ['airUnits', 'equipmentStock'].forEach((k) => {
        if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
          out[k] = { ...out[k] };
          Object.keys(out[k]).forEach((kk) => { if (!out[k][kk]) delete out[k][kk]; });
        }
      });
      if (out.ordnanceState && typeof out.ordnanceState === 'object' && !Array.isArray(out.ordnanceState)
        && out.ordnanceState.rearmTurnsLeft === 0) {
        out.ordnanceState = { ...out.ordnanceState };
        delete out.ordnanceState.rearmTurnsLeft;
      }
      // 全拠点共通の既定値も保存しない（セーブ圧縮2027-01-01）
      if (out.knownBy && Object.keys(out.knownBy).length === 3
        && out.knownBy.JP === true && out.knownBy.US === true && out.knownBy.CN === true) delete out.knownBy;
      if (out.ordnanceState && typeof out.ordnanceState === 'object' && !Array.isArray(out.ordnanceState)
        && Object.keys(out.ordnanceState).length === 1 && out.ordnanceState.mode === 'torpedo') delete out.ordnanceState;
      // 既定値と一致する拠点項目は保存しない（読込時にマーカーを見て
      // 補完する。2027-01-01）
      Object.entries(BASE_SAVE_DEFAULTS).forEach(([k, def]) => {
        if (k in out && isBaseSaveDefault(out[k], def)) delete out[k];
      });
      return out;
    });
    const slimFleets = (strategicState.fleets || []).map((f) => {
      const out = { ...f };
      const intel = slimIntel(f.intel, (v) => v.visible || v.everSpotted || (v.detailLevel || 0) > 0);
      if (intel) out.intel = intel; else delete out.intel;
      // 艦区画は差分保存: 無傷艦は省略、損傷区画のみ可変値(hp/fire/flood/submerged)を保存し読込時に再生成する
      if (Array.isArray(f.ships)) out.ships = f.ships.map((sh) => {
        if (!sh || typeof sh !== 'object') return sh;
        const shipOut = { ...sh };
        // 空コンテナは保存しない（読込時に既定値で補完。河川艦艇・艦隊追加分の容量相殺。2026-12-22）
        global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => { if (Array.isArray(shipOut[k]) && !shipOut[k].length) delete shipOut[k]; });
        if (shipOut.airUnits && !Object.keys(shipOut.airUnits).length) delete shipOut.airUnits;
        // 既定値（0・false・null）も保存しない（読込時に補完。初期配備追加分の容量相殺。2026-12-23監査）
        ['landingCraftLost', 'listDeg', 'counterFloodCount'].forEach((k) => { if (!shipOut[k]) delete shipOut[k]; });
        if (!shipOut.sunk) delete shipOut.sunk;
        if (!shipOut.sunkReason) delete shipOut.sunkReason;
        if (shipOut.equipment && Object.values(shipOut.equipment).every((v) => v == null)) delete shipOut.equipment;
        if (Array.isArray(sh.parts)) {
          const damaged = sh.parts.filter((p) => p && ((p.hp ?? 100) < 100 || (p.fire || 0) > 0 || (p.flood || 0) > 0 || p.submerged));
          if (!damaged.length) delete shipOut.parts;
          else shipOut.parts = damaged.map((p) => ({ id: p.id, hp: p.hp, fire: p.fire || 0, flood: p.flood || 0, submerged: Boolean(p.submerged) }));
        }
        return shipOut;
      });
      return out;
    });
    // intelCatalog は開戦前既定分を保存せず、既定から進んだ分だけ差分保存する（読込時に既定へ重ねる）
    let slimCatalog;
    if (strategicState.intelCatalog && global.SolomonLogistics?.createDefaultIntelCatalog) {
      const def = global.SolomonLogistics.createDefaultIntelCatalog();
      slimCatalog = {};
      Object.entries(strategicState.intelCatalog).forEach(([obs, groups]) => {
        ['ships', 'aircraft', 'weapons'].forEach((grp) => {
          Object.entries(groups?.[grp] || {}).forEach(([k, v]) => {
            const d = def[obs]?.[grp]?.[k];
            const extraNotes = (v?.notes || []).filter((n) => !(d?.notes || []).includes(n));
            if ((v?.lv || 0) > (d?.lv || 0) || extraNotes.length) {
              if (!slimCatalog[obs]) slimCatalog[obs] = { ships: {}, aircraft: {}, weapons: {} };
              slimCatalog[obs][grp][k] = { lv: v.lv || 0, notes: extraNotes };
            }
          });
        });
      });
    }
    // 生涯上限台帳は0値を保存しない（読込側は欠落を0として種付けし直す。
    // 拠点追加第1段階の前提単位2027-01-01。旧セーブの0明示形式も従来どおり読める。
    // 正の値は累計として保持し、元状態は変更しない）
    let slimLedger;
    if (strategicState.limitedUnitLedger && typeof strategicState.limitedUnitLedger === 'object'
      && !Array.isArray(strategicState.limitedUnitLedger)) {
      slimLedger = {};
      Object.entries(strategicState.limitedUnitLedger).forEach(([side, table]) => {
        if (!table || typeof table !== 'object' || Array.isArray(table)) return;
        const kept = {};
        Object.entries(table).forEach(([k, v]) => {
          if (Number.isFinite(v) && Math.floor(v) > 0) kept[k] = Math.min(100000, Math.floor(v)); // 0.5等の小数で保存値0を作らない（監査2027-01-01）
        });
        if (Object.keys(kept).length) slimLedger[side] = kept;
      });
    }
    const slimBySide = { ...(strategicState.stockpileBySide || {}) };
    delete slimBySide[strategicState.playerSide || 'JP']; // プレイヤー分は stockpile 本体と重複保存しない
    // saveFormatVersion 3: 外交は diplomacyPairs のみ保存し、旧ミラーは保存しない
    const outState = { ...strategicState };
    // 鉄道レコードの既定省略（監査2027-01-01）: 読込時に ensureRailways が
    // 全367区間分を生成するため、無損傷で定義どおりのレコードまで保存すると
    // 読込→再保存で約39,500文字増え、409拠点では再々保存が760,000文字
    // ガードを超えた（761,577文字）。既定と一致するレコードだけ落とし、
    // 損傷・改軌・複線化・容量上書き等のあるレコードは残す。読込側は
    // 欠落を定義から再生成する（旧ビルドでも同じ再生成が走るため互換）。
    // 元状態は変更しない（historicalとrailwaysを複製してから落とす）。
    if (strategicState.historical?.railways
      && typeof strategicState.historical.railways === 'object'
      && !Array.isArray(strategicState.historical.railways)) {
      const railDefs = Array.isArray(strategicState.historical.customRailways)
        ? (global.SolomonHistorical?.allRailwayDefs?.(strategicState) || [])
        : (world?.STRATEGIC_RAILWAYS || []);
      const gaugeMul = { broad: 1, standard: 0.9, metre: 0.65, narrow: 0.7, light: 0.45 };
      const ym = (strategicState.eraYear || 1935) * 12 + (strategicState.eraMonth || 1);
      const slimRailways = { ...strategicState.historical.railways };
      railDefs.forEach((rw) => {
        const rec = slimRailways[rw.id];
        if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return;
        const exp = { condition: 100, capacityMul: 1, doubleTrack: Boolean(rw.doubleTrack),
          gauge: rw.gauge || 'standard', kind: rw.kind || 'railway', gaugeEraState: undefined };
        const ge = rw.gaugeEraChange;
        if (ge && exp.kind === 'railway' && ym < ge.year * 12 + ge.month) {
          exp.gauge = ge.from;
          exp.capacityMul = (gaugeMul[ge.from] || 0.9) / (gaugeMul[ge.to] || 0.9);
          exp.gaugeEraState = 'before';
        }
        const isDefault = Object.keys(rec).every((k) => ['condition', 'capacityMul',
          'doubleTrack', 'gauge', 'kind', 'gaugeEraState', 'damagePct', 'destroyed'].includes(k))
          && (rec.condition === undefined || rec.condition === 100)
          && (rec.capacityMul === undefined || Math.abs(rec.capacityMul - exp.capacityMul) < 1e-9)
          && (rec.doubleTrack === undefined || rec.doubleTrack === exp.doubleTrack)
          && (rec.gauge === undefined || rec.gauge === exp.gauge)
          && (rec.kind === undefined || rec.kind === exp.kind)
          && (rec.gaugeEraState === undefined || rec.gaugeEraState === exp.gaugeEraState
            || (ge && ym >= ge.year * 12 + ge.month && rec.gaugeEraState === 'after'))
          && !(rec.damagePct > 0) && rec.destroyed !== true;
        if (isDefault) delete slimRailways[rw.id];
      });
      outState.historical = { ...strategicState.historical, railways: slimRailways };
    }
    // 輸出枠在庫のnull項目省略（監査2027-01-01）: 読込時の ensureTradePools が
    // lastImportFactor/lastExportFactor のnullを補い、再保存のたびに増殖して
    // いた（2巡目+2,304文字）。nullは欠落と同義（読手は有限値判定のみ）な
    // ため落とす。元状態は変更しない。
    if (strategicState.tradePools && typeof strategicState.tradePools === 'object'
      && !Array.isArray(strategicState.tradePools)) {
      const slimPools = {};
      Object.entries(strategicState.tradePools).forEach(([side, pools]) => {
        if (!pools || typeof pools !== 'object' || Array.isArray(pools)) { slimPools[side] = pools; return; }
        slimPools[side] = {};
        Object.entries(pools).forEach(([k, pool]) => {
          if (!pool || typeof pool !== 'object' || Array.isArray(pool)) { slimPools[side][k] = pool; return; }
          slimPools[side][k] = Object.fromEntries(Object.entries(pool).filter(([, v]) => v !== null));
        });
      });
      outState.tradePools = slimPools;
    }
    // 作戦報告は保存時にも無害化し、敵艦名・正確値をセーブへ残さない（第2段階）
    if (global.SolomonLogistics?.sanitizeBattleReports) {
      outState.battleReports = global.SolomonLogistics.sanitizeBattleReports(
        strategicState.battleReports, strategicState.playerSide || 'JP');
    }
    outState.difficulty = strategicState.difficulty === 'EASY' ? 'EASY' : 'NORMAL';
    delete outState.aiPersonalityDisabled; // 比較・検証専用フラグはセーブへ残さない（監査2026-12-27）
    delete outState.diplomacy;
    delete outState.declaredWars;
    // 乱数の内部状態も保存する（ターン途中の即時解決＝委任戦闘・艦砲射撃・
    // 上陸等をセーブ＆ロードで引き直せないように。形式はv3のまま追加項目で、
    // 旧セーブには無いため読込側で補う。2026-12-20）
    if (global.SolomonRng?.getState) outState.rngState = global.SolomonRng.getState();
    else delete outState.rngState;
    // 廃棄機の搭乗員基準調整（未消費分）も保存する。形式v3の追加項目で、
    // 旧セーブには無いため読込側で空に寄せる（監査2026-12-28）。
    const pendingScrap = global.SolomonLogistics?.exportPendingAirScrap?.() || [];
    if (pendingScrap.length) outState.pendingAirScrap = pendingScrap;
    else delete outState.pendingAirScrap;
    delete outState.baseDefaultsOmitted; // 下で明示する（読込済み状態の持ち越しと二重にしない）
    return JSON.stringify({ ...outState, saveFormatVersion: 3, savedAt: new Date().toISOString(), bases: slimBases, fleets: slimFleets,
      stockpileBySide: slimBySide, ...(slimCatalog ? { intelCatalog: slimCatalog } : {}),
      // 拠点既定値省略のマーカー（読込側はこれを見て欠落を補完する。
      // マーカーの無い旧セーブは従来移行のまま。2027-01-01）
      baseDefaultsOmitted: 1,
      limitedUnitLedger: slimLedger || {} }); // 異常な台帳全体もそのまま残さない（監査2027-01-01）
  }

  function importStrategicSaveData(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.bases) || !Array.isArray(parsed.fleets) || !parsed.bases.length) {
      throw new Error('セーブデータの形式が正しくありません（拠点・艦隊データがありません）。');
    }
    // 破棄済みシナリオ（海戦テスト開始等）や準備中（disabled）シナリオを
    // 名乗るセーブは通常ロングとして扱う（改変セーブで真珠湾等の
    // 未実装シナリオ状態へ入らないため。2026-12-30真珠湾マップ監査）
    const knownScenarios = global.SolomonStrategicWorld?.STRATEGIC_SCENARIOS || [];
    if (parsed.scenarioId && knownScenarios.length && !knownScenarios.some((sc) => sc.id === parsed.scenarioId && !sc.disabled && sc.kind === 'long')) {
      parsed.scenarioId = 'long_1935_01_01';
      parsed.scenarioTitle = knownScenarios.find((sc) => sc.id === 'long_1935_01_01')?.title || parsed.scenarioTitle;
    }
    if (Number.isFinite(parsed.saveFormatVersion) && parsed.saveFormatVersion > 3) {
      parsed.saveLoadWarning = `セーブ形式 v${parsed.saveFormatVersion} は現行 v3 より新しいため、一部データが正しく読み込めない可能性があります。`;
      console.warn(parsed.saveLoadWarning);
    }
    // 拠点既定値省略形式（2027-01-01）: マーカーのあるセーブだけ、移行・
    // 種付けより前に欠落項目を既定値で補完する。マーカーの無い旧セーブは
    // 欠落を従来どおり古代移行（初期定義からの種付け等）で解釈する。
    if (parsed.baseDefaultsOmitted) {
      parsed.bases.forEach(fillBaseSaveDefaults);
      delete parsed.baseDefaultsOmitted;
    }
    // 廃止艦級（長鯨→迅鯨型等）の旧セーブ移行。区画再生成・台帳種付けより前に通す
    global.SolomonLogistics?.migrateRemovedShipClasses?.(parsed);
    // 満州国軍装備（2026-12-26、監査修正）: 旧セーブのMAN部隊・備蓄が持つ
    // 日本装備キーを満州国軍専用キーへ移す（九二式重機→三年式、九一式十糎→
    // 三八式野砲、三八式野砲→満州国軍三八式）。対象は拠点部隊・艦隊乗船部隊
    // （troopLoad）・施設キュー編成装備・stockpileBySide.MANと、プレイヤーが
    // 満州国担当時のstockpile本体。奉天の日本機は関東軍機として京城へ寄せるが、
    // 京城が日本所有のときだけ転送する。移行マーカーで一度だけ行い、正規に
    // 取得した日本装備・奉天の日本機を毎回変換・転送しない。冪等・形式v3不変。
    if (!parsed.manArmyMigration20261226) {
      const manEqMap = { type92_hmg: 'man_type3_hmg', type91_10cm: 'man_type38_75mm_field', type38_75mm: 'man_type38_75mm_field' };
      const renameEq = (eq) => {
        if (!eq || typeof eq !== 'object' || Array.isArray(eq)) return;
        Object.entries(manEqMap).forEach(([from, to]) => {
          if (Number.isFinite(eq[from]) && eq[from] > 0) {
            eq[to] = (Number.isFinite(eq[to]) ? eq[to] : 0) + eq[from];
            delete eq[from];
          }
        });
      };
      const renameUnit = (u) => { if (u && typeof u === 'object' && u.owner === 'MAN') renameEq(u.equipment); };
      (Array.isArray(parsed.bases) ? parsed.bases : []).forEach((b) => {
        if (!b || typeof b !== 'object') return;
        (Array.isArray(b.groundUnits) ? b.groundUnits : []).forEach(renameUnit);
      });
      const fleetLists = [
        ...(Array.isArray(parsed.fleets) ? parsed.fleets : []),
        ...(Array.isArray(parsed.withdrawnFleets) ? parsed.withdrawnFleets : []),
        ...(Array.isArray(parsed.pendingReinforcements) ? parsed.pendingReinforcements : [])
          .map((r) => (r && typeof r === 'object' ? r.fleet : null)).filter(Boolean)
      ];
      fleetLists.forEach((f) => {
        if (!f || typeof f !== 'object') return;
        (Array.isArray(f.troopLoad) ? f.troopLoad : []).forEach(renameUnit);
        // 艦隊貨物の武器備蓄もMAN艦隊分は移行対象にする
        if (f.owner === 'MAN') renameEq(f.equipmentCargo?.weapons);
      });
      (Array.isArray(parsed.facilityQueue) ? parsed.facilityQueue : []).forEach((q) => {
        if (q && typeof q === 'object' && q.owner === 'MAN') renameEq(q.equipment);
      });
      renameEq(parsed.stockpileBySide?.MAN?.weapons);
      renameEq(parsed.factionStockpiles?.MAN?.weapons); // 旧形式の互換
      if (parsed.playerSide === 'MAN') renameEq(parsed.stockpile?.weapons);
      const mukden = (Array.isArray(parsed.bases) ? parsed.bases : [])
        .find((b) => b && typeof b === 'object' && b.id === 'mukden');
      const keijo = (Array.isArray(parsed.bases) ? parsed.bases : [])
        .find((b) => b && typeof b === 'object' && b.id === 'keijo');
      if (mukden?.owner === 'MAN' && keijo?.owner === 'JP'
        && mukden.airUnits && typeof mukden.airUnits === 'object') {
        ['type88_recon', 'ki3_93_light'].forEach((k) => {
          if (Number.isFinite(mukden.airUnits[k]) && mukden.airUnits[k] > 0) {
            if (!keijo.airUnits || typeof keijo.airUnits !== 'object') keijo.airUnits = {};
            keijo.airUnits[k] = (Number.isFinite(keijo.airUnits[k]) ? keijo.airUnits[k] : 0) + mukden.airUnits[k];
            delete mukden.airUnits[k];
          }
        });
      }
      parsed.manArmyMigration20261226 = true;
    }
    // 重複・未知の拠点IDを除去してから補完する。ここで生成した現行定義拠点は
    // 後段の移行（migrateStrategicBasesTo12Resources）へ渡して二重生成を避ける。
    const freshBasesForLoad = global.SolomonStrategicWorld?.createStrategicBases?.(parsed.scenarioId || 'long_1935_01_01') || [];
    const knownBaseIds = new Set(freshBasesForLoad.map((b) => b.id));
    if (knownBaseIds.size) {
      const seenBaseIds = new Set();
      parsed.bases = parsed.bases.filter((b) => b && knownBaseIds.has(b.id) && !seenBaseIds.has(b.id) && seenBaseIds.add(b.id));
    }
    // 担当陣営・艦隊・遭遇の異常値で読込やターン処理が例外死しないよう先に寄せる
    if (!(getLogi().ALL_FACTIONS || []).includes(parsed.playerSide)) parsed.playerSide = 'JP';
    // 旧セーブの作戦報告を無害化（敵艦名・正確値・未知項目を落とす。第2段階）
    parsed.battleReports = getLogi().sanitizeBattleReports
      ? getLogi().sanitizeBattleReports(parsed.battleReports, parsed.playerSide) : [];
    parsed.fleets = parsed.fleets.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    parsed.fleets.forEach((x) => { x.ships = (Array.isArray(x.ships) ? x.ships : []).filter((sh) => sh && typeof sh === 'object' && !Array.isArray(sh)); });
    // セーブ正規化: 配列null・年月/ターン異常値・艦隊数値を有限・範囲内へ寄せる（v2維持）
    const numOr = (v, d) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return Number.isFinite(n) ? n : d; };
    ['tradeContracts', 'landConvoys', 'autoConvoys', 'airFlights', 'combatMarkers',
     'declaredWars', 'pendingEncounters', 'triggeredEventIds', 'buildQueue',
     'facilityQueue', 'factoryQueue', 'railAutoBottlenecks'].forEach((k) => {
      if (!Array.isArray(parsed[k])) parsed[k] = [];
      parsed[k] = parsed[k].filter((x) => x && typeof x === 'object');
    });
    // 飛行中編隊の機数も有限非負へ（異常値のまま帰還加算で在庫が膨らむのを防ぐ）。
    // 損傷帰還機・発進/帰還記録も同じ正規化を通す（監査2026-12-27）。
    (parsed.airFlights || []).forEach((fl) => {
      if (global.SolomonLogistics?.normalizeAirFlightCounts) global.SolomonLogistics.normalizeAirFlightCounts(fl);
      else {
        if (!fl.squadrons || typeof fl.squadrons !== 'object') fl.squadrons = {};
        Object.keys(fl.squadrons).forEach((k) => { fl.squadrons[k] = Math.max(0, Math.min(2000, Math.round(numOr(fl.squadrons[k], 0)))); if (!fl.squadrons[k]) delete fl.squadrons[k]; });
        fl.damagedSquadrons = {};
      }
    });
    parsed.eraYear = Math.max(1935, Math.min(1949, Math.round(numOr(parsed.eraYear, 1935))));
    global.SolomonShips?.setEraYear?.(parsed.eraYear);
    parsed.eraMonth = Math.max(1, Math.min(12, Math.round(numOr(parsed.eraMonth, 1))));
    parsed.currentTurn = Math.max(1, Math.min(4000, Math.round(numOr(parsed.currentTurn, 1))));
    // 戦略1ターン=3日固定（移動・航空は72時間固定のため、可変にすると暦とずれる。全体点検2026-12-29）
    parsed.strategicTurnDays = 3;
    if (!Number.isFinite(parsed.rngSeed)) parsed.rngSeed = 20261216;
    // 天候第1段階: 旧セーブは既定seedで補完（形式v3不変・個体は保存しない）
    parsed.weatherSeed = global.SolomonWeather?.normalizeSeed?.(parsed.weatherSeed) ?? 20261223;
    // 地図外流入（2026-12-25判断1・4）: 旧セーブには無い追加項目（形式v3不変）。
    // 異常値で流入が二重化・永久停止しないよう、ターン記録は現在ターン以下へ寄せる
    parsed.offmapInflowTurn = Number.isFinite(parsed.offmapInflowTurn)
      ? Math.max(0, Math.min(parsed.currentTurn, Math.round(parsed.offmapInflowTurn))) : 0;
    if (!parsed.lastOffmapInflow || typeof parsed.lastOffmapInflow !== 'object'
      || Array.isArray(parsed.lastOffmapInflow)) delete parsed.lastOffmapInflow;
    if (!parsed.mapLayers || typeof parsed.mapLayers !== 'object' || Array.isArray(parsed.mapLayers)) parsed.mapLayers = {};
    if (!['normal', 'forecast', 'off'].includes(parsed.mapLayers.weatherMode)) parsed.mapLayers.weatherMode = 'normal';
    parsed.mapLayers.weatherAnim = parsed.mapLayers.weatherAnim !== false;
    // 情報レイヤー追加（2026-12-25）: 補給・索敵3状態化の旧真偽値移行（形式v3不変）
    parsed.mapLayers.supply = parsed.mapLayers.supply === 'arrival' ? 'arrival'
      : (parsed.mapLayers.supply === true || parsed.mapLayers.supply === 'routes') ? 'routes' : 'off';
    parsed.mapLayers.recon = parsed.mapLayers.recon === 'freshness' ? 'freshness'
      : (parsed.mapLayers.recon === true || parsed.mapLayers.recon === 'range') ? 'range' : 'off';
    parsed.mapLayers.watch = parsed.mapLayers.watch === true; // 監視レイヤー（2026-12-29）
    // 乱数内部状態の正規化だけ先に行い、実際の復元は読込処理の最後
    // （return 直前）へ遅らせる。正規化の途中で例外になっても現行ゲームの
    // 乱数列を壊さず、正規化側の乱数消費で保存時点の列がずれないため。
    // 保存が無い旧セーブ・異常値は rngSeed＋現在ターンから決定的に再開する
    // （読込のたびに違う乱数列にならない＝同じ旧セーブから引き直せない）。
    {
      const savedRngState = typeof parsed.rngState === 'string' && parsed.rngState.trim() !== ''
        ? Number(parsed.rngState) : parsed.rngState;
      if (Number.isFinite(savedRngState)) parsed.rngState = Math.floor(savedRngState) >>> 0;
      else delete parsed.rngState;
    }
    parsed.pendingEncounters = (parsed.pendingEncounters || []).filter((e) => e && typeof e === 'object')
      .map((e) => ({ ...e, involvesPlayer: Boolean(e.involvesPlayer),
        fleetIds: (Array.isArray(e.fleetIds) ? e.fleetIds : []).filter((x) => typeof x === 'string'),
        axisFleets: (Array.isArray(e.axisFleets) ? e.axisFleets : []).filter((x) => typeof x === 'string'),
        alliesFleets: (Array.isArray(e.alliesFleets) ? e.alliesFleets : []).filter((x) => typeof x === 'string'),
        sideAOwners: (Array.isArray(e.sideAOwners) ? e.sideAOwners : []).filter((x) => typeof x === 'string'),
        sideBOwners: (Array.isArray(e.sideBOwners) ? e.sideBOwners : []).filter((x) => typeof x === 'string') }))
      // 判断待ちとして残すのは、プレイヤー関与で両軍の参加艦隊が実在する
      // ものだけ（AI同士・参加者不在の残留で「3日進める」が永久に
      // 無効化される詰みを防ぐ。2026-12-20監査）
      .filter((e) => {
        if (!e.involvesPlayer) return false;
        const existing = new Set((parsed.fleets || []).map((f) => f.id));
        const axisAlive = e.axisFleets.some((id) => existing.has(id));
        const alliesAlive = e.alliesFleets.some((id) => existing.has(id));
        if (!axisAlive || !alliesAlive) return false;
        if (!Number.isFinite(e.lat) || !Number.isFinite(e.lon)) {
          const members = (parsed.fleets || []).filter((f) => e.fleetIds.includes(f.id));
          if (!members.length) return false;
          e.lat = members.reduce((sum, f) => sum + (Number.isFinite(f.lat) ? f.lat : 0), 0) / members.length;
          e.lon = global.SolomonConstants.meanLon(members.map((f) => f.lon));
        }
        return true;
      });
    // AI人間らしさ第1段階: 個性無効化は比較・検証専用で、セーブからは
    // 常に除く（通常プレイへ無言で持ち込まれないように。監査2026-12-27）
    delete parsed.aiPersonalityDisabled;
    // 諜報戦第1段階: 機関・解読度・防諜の正規化（旧セーブは初期値、形式v3不変）
    global.SolomonIntelligence?.ensureIntelligence?.(parsed);
    // AI人間らしさ第2段階: 学習状態の正規化（旧セーブは欠落＝未学習。
    // 異常値は上限・範囲へ丸め、形式v3は不変）
    if (!parsed.aiLearning || typeof parsed.aiLearning !== 'object' || Array.isArray(parsed.aiLearning)) {
      parsed.aiLearning = {};
    } else {
      const normalize = global.SolomonStrategicAI?.normalizeAiLearningEntry;
      const knownSides = new Set(global.SolomonConstants?.ALL_FACTIONS || []);
      Object.keys(parsed.aiLearning).forEach((side) => {
        if (knownSides.size && !knownSides.has(side)) { delete parsed.aiLearning[side]; return; }
        parsed.aiLearning[side] = normalize
          ? normalize(parsed.aiLearning[side], parsed.currentTurn || 1)
          : {};
      });
    }
    // AI人間らしさ第3段階: 疲労・士気の正規化（旧セーブは欠落＝平常。
    // 異常値は範囲へ丸め、形式v3は不変）と難易度（旧セーブはNORMAL）
    parsed.difficulty = parsed.difficulty === 'EASY' ? 'EASY' : 'NORMAL';
    if (!parsed.aiCondition || typeof parsed.aiCondition !== 'object' || Array.isArray(parsed.aiCondition)) {
      parsed.aiCondition = {};
    } else {
      const normalizeCond = global.SolomonStrategicAI?.normalizeAiConditionEntry;
      const knownSidesCond = new Set(global.SolomonConstants?.ALL_FACTIONS || []);
      Object.keys(parsed.aiCondition).forEach((side) => {
        if (knownSidesCond.size && !knownSidesCond.has(side)) { delete parsed.aiCondition[side]; return; }
        parsed.aiCondition[side] = normalizeCond
          ? normalizeCond(parsed.aiCondition[side], parsed.currentTurn || 1)
          : {};
      });
    }
    ['aiEvacuationCooldown', 'aiRatCooldown', 'aiInvasionCooldown',
      'aiLandOffensiveCooldown', 'aiAllyOffensiveCooldown'].forEach((k) => {
      if (!parsed[k] || typeof parsed[k] !== 'object' || Array.isArray(parsed[k])) { parsed[k] = {}; return; }
      Object.keys(parsed[k]).forEach((key) => {
        parsed[k][key] = Math.max(0, Math.min((parsed.currentTurn || 1) + 100,
          Math.round(numOr(parsed[k][key], 0))));
      });
    });
    // 地上進撃AIの進撃準備（2026-12-31）: 既知陣営・陸路で隣接する
    // 実在拠点の組だけ残し、開始ターンは現在ターンへ寄せる
    // （改竄で準備1ターンを飛ばして即時発動させない。再開時は準備し直し）
    if (!parsed.aiGroundAdvancePrep || typeof parsed.aiGroundAdvancePrep !== 'object'
      || Array.isArray(parsed.aiGroundAdvancePrep)) {
      parsed.aiGroundAdvancePrep = {};
    } else {
      const knownSidesPrep = new Set(global.SolomonConstants?.ALL_FACTIONS || []);
      const baseIdsPrep = new Set((parsed.bases || []).map((b) => b?.id));
      Object.keys(parsed.aiGroundAdvancePrep).forEach((side) => {
        if ((knownSidesPrep.size && !knownSidesPrep.has(side))
          || !parsed.aiGroundAdvancePrep[side]
          || typeof parsed.aiGroundAdvancePrep[side] !== 'object'
          || Array.isArray(parsed.aiGroundAdvancePrep[side])) {
          delete parsed.aiGroundAdvancePrep[side]; return;
        }
        const adjacentPrep = new Set();
        (parsed.bases || []).forEach((b) => (b?.landRoutes || []).forEach((lr) => {
          if (b?.id && lr?.to && b.id !== lr.to) adjacentPrep.add(`${b.id}>${lr.to}`);
        }));
        Object.keys(parsed.aiGroundAdvancePrep[side]).slice(0, 200).forEach((key) => {
          const parts = key.split('>');
          const since = parsed.aiGroundAdvancePrep[side][key]?.sinceTurn;
          if (parts.length !== 2 || !baseIdsPrep.has(parts[0])
            || !baseIdsPrep.has(parts[1]) || parts[0] === parts[1]
            || !adjacentPrep.has(key) || !Number.isFinite(since)) {
            delete parsed.aiGroundAdvancePrep[side][key]; return;
          }
          parsed.aiGroundAdvancePrep[side][key] = {
            sinceTurn: parsed.currentTurn || 1,
            lastSeenTurn: parsed.currentTurn || 1
          };
        });
        Object.keys(parsed.aiGroundAdvancePrep[side]).slice(200).forEach((key) => {
          delete parsed.aiGroundAdvancePrep[side][key];
        });
      });
    }
    (parsed.fleets || []).forEach((f) => {
      if (!f || typeof f !== 'object') return;
      f.lat = Math.max(-90, Math.min(90, numOr(f.lat, 0)));
      f.lon = Math.max(-180, Math.min(180, numOr(f.lon, 0)));
      f.fuel = Math.max(0, numOr(f.fuel, 0));
      f.maxFuel = Math.max(0, numOr(f.maxFuel, f.fuel));
      if (f.maxFuel > 0) f.fuel = Math.min(f.fuel, f.maxFuel);
      // 損傷分離の帰投指令・再分離制限の正規化（第4段階監査2026-12-29）:
      // 型違いは落とし、入港中は指令を解いて姿勢を戻す（プレイヤー艦隊の
      // 永久ラッチ防止）。制限時刻は戦略絶対時刻の妥当範囲外を落とす。
      if (f.aiRetreatOrder !== true || f.dockedBaseId) {
        delete f.aiRetreatOrder;
        if (f.dockedBaseId && typeof f.aiRetreatPrevStance === 'string') {
          f.stance = f.aiRetreatPrevStance;
        }
        delete f.aiRetreatPrevStance;
      } else if (typeof f.aiRetreatPrevStance !== 'string') {
        delete f.aiRetreatPrevStance;
      }
      if (!Number.isFinite(f.aiLastDetachTurn)
        || f.aiLastDetachTurn < 0
        || f.aiLastDetachTurn > (parsed.currentTurn || 1) * 72 + 72) {
        delete f.aiLastDetachTurn;
      } else {
        f.aiLastDetachTurn = Math.floor(f.aiLastDetachTurn);
      }
      if (f.baseFuelPerHour !== undefined) {
        f.baseFuelPerHour = Math.max(0, Math.min(1000, numOr(f.baseFuelPerHour, 10)));
      }
      if (f.ecoFuelMultiplier !== undefined) {
        f.ecoFuelMultiplier = Math.max(0.1, Math.min(3, numOr(f.ecoFuelMultiplier, 1)));
      }
      f.ammoPct = Math.max(0, Math.min(100, numOr(f.ammoPct, 100)));
      f.waterPct = Math.max(0, Math.min(100, numOr(f.waterPct, 100)));
      if (!Array.isArray(f.ships)) f.ships = [];
      // waypoint要素も検証する（異常値で座標がNaN化・地図外へ飛ぶのを防ぐ。全体点検2026-12-29）
      f.waypoints = (Array.isArray(f.waypoints) ? f.waypoints : [])
        .filter((wp) => Array.isArray(wp) && Number.isFinite(wp[0]) && Number.isFinite(wp[1]))
        .map((wp) => [Math.max(-90, Math.min(90, wp[0])), global.SolomonConstants.normalizeLon180(wp[1])]);
      if (f.cargoLoad && typeof f.cargoLoad === 'object') {
        Object.keys(f.cargoLoad).forEach((k) => { f.cargoLoad[k] = Math.max(0, numOr(f.cargoLoad[k], 0)); });
      }
      // 鼠輸送任務（封鎖第3段階）の正規化。宛先・積出港が実在しない任務は解く
      if (f.ratTransport !== undefined && f.ratTransport !== null) {
        const op = f.ratTransport;
        const baseIds = new Set((parsed.bases || []).map((b) => b?.id));
        if (!op || typeof op !== 'object' || !baseIds.has(op.homeId) || !baseIds.has(op.targetId)
          || op.homeId === op.targetId) f.ratTransport = null;
        else {
          op.phase = op.phase === 'return' ? 'return' : 'outbound';
          op.launchedTurn = Math.max(1, Math.min(parsed.currentTurn || 1, Math.round(numOr(op.launchedTurn, parsed.currentTurn || 1))));
          if (!['decisive', 'patrol', 'escort', 'raiding', 'avoid'].includes(op.prevMission)) op.prevMission = 'patrol';
          if (!['eco', 'cruise', 'max'].includes(op.prevSpeedMode)) op.prevSpeedMode = 'cruise';
          if (!['aggressive', 'cautious', 'avoid'].includes(op.prevStance)) op.prevStance = 'cautious';
          op.cargo = { ammo: Math.max(0, numOr(op.cargo?.ammo, 0)), food: Math.max(0, numOr(op.cargo?.food, 0)) };
          op.delivered = op.delivered === true;
        }
      }
      // 輸送任務・高速艦輸送優先権の正規化（監査2026-12-31 L2）
      if (f.aiTpMission !== undefined && f.aiTpMission !== null) {
        const m = f.aiTpMission;
        const baseIds = new Set((parsed.bases || []).map((b) => b?.id));
        if (!m || typeof m !== 'object' || Array.isArray(m)
          || typeof m.destId !== 'string'
          || (m.destId !== '' && !baseIds.has(m.destId))) f.aiTpMission = null;
        else {
          m.escort0 = Math.max(0, Math.min(100, numOr(m.escort0, 0)));
          m.tp0 = Math.max(0, Math.min(100, Math.floor(numOr(m.tp0, 0))));
          m.aborted = m.aborted === true;
          m.waitSinceTurn = Number.isFinite(m.waitSinceTurn) && m.waitSinceTurn >= 0
            ? Math.floor(m.waitSinceTurn) : null;
          m.stagingWaitDone = m.stagingWaitDone === true;
          m.waitDanger0 = Number.isFinite(m.waitDanger0)
            ? Math.max(0, Math.min(200, m.waitDanger0)) : null;
          m.waitDecision = ['press', 'abort', 'extend', 'rat']
            .includes(m.waitDecision) ? m.waitDecision : null;
          m.waitExtended = m.waitExtended === true;
          m.waitUntilTurn = Number.isFinite(m.waitUntilTurn) && m.waitUntilTurn >= 0
            ? Math.floor(m.waitUntilTurn) : null;
          m.unloadFail = Math.max(0, Math.min(10, Math.floor(numOr(m.unloadFail, 0))));
        }
      }
      if (f.aiPreferRatTransport !== undefined && f.aiPreferRatTransport !== null) {
        const pref = f.aiPreferRatTransport;
        const baseIds = new Set((parsed.bases || []).map((b) => b?.id));
        if (!pref || typeof pref !== 'object' || Array.isArray(pref)
          || !baseIds.has(pref.destId)) delete f.aiPreferRatTransport;
        else if (!Number.isFinite(pref.sinceTurn) || pref.sinceTurn < 0
          || pref.sinceTurn > (parsed.currentTurn || 1)) {
          pref.sinceTurn = parsed.currentTurn || 1;
        }
      }
      // 孤立撤収任務・クールダウンの正規化（2026-12-24監査）
      if (f.aiEvacuation !== undefined && f.aiEvacuation !== null) {
        const op = f.aiEvacuation;
        const baseIds = new Set((parsed.bases || []).map((b) => b?.id));
        if (!op || typeof op !== 'object' || !baseIds.has(op.toId)
          || f.owner === (parsed.playerSide || 'JP')) f.aiEvacuation = null;
        else {
          if (!baseIds.has(op.fromId)) op.fromId = null;
          op.launchedTurn = Math.max(1, Math.min(parsed.currentTurn || 1,
            Math.round(numOr(op.launchedTurn, parsed.currentTurn || 1))));
        }
      }
      f.ships.forEach((sh) => {
        if (!sh || typeof sh !== 'object') return;
        // 区画の null・非オブジェクト要素は、艦載機修理キュー正規化など
        // 区画を読む処理より前に落とす（改竄セーブで読込が例外死しない）
        if (Array.isArray(sh.parts)) {
          sh.parts = sh.parts.filter((p) => p && typeof p === 'object' && !Array.isArray(p));
        }
        ['torpCount', 'midgetCount', 'landingCraftLost', 'counterFloodCount'].forEach((k) => {
          if (sh[k] !== undefined) sh[k] = Math.max(0, Math.round(numOr(sh[k], 0)));
        });
        if (sh.listDeg !== undefined) sh.listDeg = Math.max(-45, Math.min(45, numOr(sh.listDeg, 0)));
        ['repairJob', 'refitJob'].forEach((jk) => {
          if (sh[jk] && typeof sh[jk] === 'object') {
            sh[jk].daysLeft = Math.max(0, Math.min(2000, numOr(sh[jk].daysLeft, 0)));
            if (jk === 'refitJob' && sh[jk].presetKey && !global.SolomonShips?.REFIT_PRESETS?.[sh[jk].presetKey]) sh[jk] = null;
            // 改装名の改称（2026-12-23: 1943年型→第一段階等）に合わせ、旧セーブの
            // 工事中ラベル（スナップショット）をプリセットから引き直す
            if (jk === 'refitJob' && sh[jk]?.presetKey) sh[jk].label = global.SolomonShips.REFIT_PRESETS[sh[jk].presetKey].label;
          } else if (sh[jk] !== undefined) sh[jk] = null;
        });
        // 徴用支払い記録は艦級定額へクランプ（異常セーブで徴用解除の
        // 船腹返還が膨らまない。徴用系でない艦級では0）
        const reqCargoCap = global.SolomonHistorical?.requisitionedClassTonnage?.(sh.classKey) || 0;
        const reqTankerCap = global.SolomonHistorical?.requisitionedTankerTonnage?.(sh.classKey) || 0;
        if (sh.paidShippingTonnage !== undefined) {
          sh.paidShippingTonnage = reqCargoCap
            ? Math.min(Math.max(0, numOr(sh.paidShippingTonnage, 0)), reqCargoCap) : 0;
        }
        if (sh.paidTankerTonnage !== undefined) {
          sh.paidTankerTonnage = reqTankerCap
            ? Math.min(Math.max(0, numOr(sh.paidTankerTonnage, 0)), reqTankerCap) : 0;
        }
        global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => { if (!Array.isArray(sh[k])) sh[k] = []; });
        if (!sh.airUnits || typeof sh.airUnits !== 'object' || Array.isArray(sh.airUnits)) sh.airUnits = {};
        // 保存省略した既定値を再補完する（2026-12-23監査）
        ['landingCraftLost', 'listDeg', 'counterFloodCount'].forEach((k) => { if (typeof sh[k] !== 'number') sh[k] = 0; });
        sh.sunk = Boolean(sh.sunk);
        if (!sh.sunkReason) sh.sunkReason = null;
        if (!sh.equipment || typeof sh.equipment !== 'object') sh.equipment = { surfaceRadar: null, airRadar: null };
        const aircraftTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
        Object.keys(sh.airUnits).forEach((k) => {
          if (aircraftTypes && !Object.hasOwn(aircraftTypes, k)) { delete sh.airUnits[k]; return; }
          sh.airUnits[k] = Math.min(2000, Math.max(0, Math.round(numOr(sh.airUnits[k], 0))));
          if (!sh.airUnits[k]) delete sh.airUnits[k];
        });
        // 外国機種の修理中機も所有者整合を取る
        global.SolomonAircraft?.initShipAirUnits?.(sh, f.owner, false);
        // 艦載機修理キュー・予備部品（第2段階）: 旧セーブは欠落＝修理中なし・
        // 部品満載。異常値は正規化し、空キューは項目を消す（形式v3不変）。
        global.SolomonLogistics?.normalizeShipAirRepairQueue?.(sh);
        // 保有（稼働＋修理中）が搭載上限を超える改竄状態は、修理中機を
        // 優先して残し稼働機側から上限へ寄せる。改装工事中は完了時の
        // 備蓄退避で解消するため寄せない。
        if (!sh.refitJob && global.SolomonShips?.shipAirCap) {
          const airCap = global.SolomonShips.shipAirCap(sh);
          if (airCap > 0) {
            let held = global.SolomonLogistics?.shipAirHeldCount?.(sh) || 0;
            Object.keys(sh.airUnits).forEach((k) => {
              if (held <= airCap) return;
              const cut = Math.min(sh.airUnits[k] || 0, held - airCap);
              sh.airUnits[k] -= cut; held -= cut;
              if (!sh.airUnits[k]) delete sh.airUnits[k];
            });
          }
        }
        if (Array.isArray(sh.airSpareParts)) sh.airSpareParts = { aluminum: 0, iron: 0 };
        else if (sh.airSpareParts && typeof sh.airSpareParts === 'object') {
          const partsCap = global.SolomonLogistics?.shipAirSparePartsCap?.(sh) || { aluminum: 0, iron: 0 };
          ['aluminum', 'iron'].forEach((k) => { sh.airSpareParts[k] = Math.min(partsCap[k], Math.max(0, Math.round(numOr(sh.airSpareParts[k], partsCap[k])))); });
        } else delete sh.airSpareParts;
        if (sh.airDeckFireStageApplied !== undefined) {
          const stage = Math.round(numOr(sh.airDeckFireStageApplied, 0));
          if (stage > 0) sh.airDeckFireStageApplied = Math.min(2, stage);
          else delete sh.airDeckFireStageApplied;
        }
        {
          const shipApi = global.SolomonShips;
          const savedParts = Array.isArray(sh.parts) ? sh.parts.filter((p) => p && typeof p === 'object') : [];
          // 差分保存区画は type を持たない。label の有無で判定すると、移行で
          // label を付けられた差分区画が完全形式と誤認され区画が1個だけになる
          const isDiff = savedParts.length && savedParts.every((p) => p.type === undefined);
          if (shipApi?.createShipParts && (!savedParts.length || isDiff)) {
            sh.parts = shipApi.createShipParts(sh.classKey, shipApi.getShipAppliedMods ? shipApi.getShipAppliedMods(sh) : sh.mods);
            const byId = new Map(sh.parts.map((p) => [p.id, p]));
            savedParts.forEach((sp) => { const p = byId.get(sp.id); if (p) { p.hp = sp.hp; p.fire = sp.fire; p.flood = sp.flood; p.submerged = Boolean(sp.submerged); } });
          } else sh.parts = savedParts;
          sh.parts.forEach((p) => {
            p.hp = Math.max(0, Math.min(100, numOr(p.hp, 100)));
            p.fire = Math.max(0, Math.min(2, Math.round(numOr(p.fire, 0))));
            p.flood = Math.max(0, Math.min(2, Math.round(numOr(p.flood, 0))));
            p.submerged = Boolean(p.submerged);
          });
        }
      });
    });
    migrateStrategicBasesTo12Resources(parsed, freshBasesForLoad);
    // 少数上限台帳の正規化＋一括種付け（異常値・欠落でlifetime枠が復活しないように）
    if (parsed.limitedUnitLedger && (typeof parsed.limitedUnitLedger !== 'object' || Array.isArray(parsed.limitedUnitLedger))) {
      parsed.limitedUnitLedger = {};
    }
    global.SolomonStrategicWorld?.seedLimitedUnitLedger?.(parsed);
    // 各種キューの工期を有限・非負へ正規化（NaNで永久に完了しない事故防止）
    ['buildQueue', 'facilityQueue', 'factoryQueue'].forEach((qk) => {
      if (!Array.isArray(parsed[qk])) { parsed[qk] = []; return; }
      parsed[qk].forEach((job) => {
        if (!job || typeof job !== 'object') return;
        job.daysLeft = Number.isFinite(job.daysLeft) ? Math.max(0, job.daysLeft) : (Number.isFinite(job.totalDays) ? Math.max(0, job.totalDays) : 0);
        if (job.totalDays !== undefined) job.totalDays = Number.isFinite(job.totalDays) ? Math.max(job.daysLeft, job.totalDays) : job.daysLeft;
        // 取消返還の原資（paidCost/cost等）を有限・非負・上限内へ寄せる
        // （改竄セーブで取消返還が増殖しないようにする）
        const clampCost = (obj) => {
          if (!obj || typeof obj !== 'object') return;
          const RES_KEYS = new Set([...global.SolomonConstants.RESOURCE_KEYS, 'materialEquivalent', 'manpower', 'skilled']);
          Object.keys(obj).forEach((k) => {
            if (!RES_KEYS.has(k)) { delete obj[k]; return; }
            const v = Number(obj[k]);
            obj[k] = Number.isFinite(v) ? Math.max(0, Math.min(10000, v)) : 0;
          });
        };
        clampCost(job.paidCost); clampCost(job.cost);
        ['paidSkilled', 'paidManpower', 'paidMachineTools'].forEach((k) => {
          if (job[k] !== undefined) {
            const v = Number(job[k]);
            job[k] = Number.isFinite(v) ? Math.max(0, Math.min(30000, v)) : 0;
          }
        });
        if (job.resourceSources && typeof job.resourceSources === 'object') {
          Object.values(job.resourceSources).forEach(clampCost);
          // 調達元合計が支払い総額を超えないよう按分で切り詰める
          if (job.paidCost) {
            const totals = {};
            Object.values(job.resourceSources).forEach((c) => Object.entries(c || {}).forEach(([k, v]) => { totals[k] = (totals[k] || 0) + v; }));
            Object.entries(totals).forEach(([k, tot]) => {
              const cap = job.paidCost[k] || 0;
              if (tot > cap && tot > 0) Object.values(job.resourceSources).forEach((c) => { if (c?.[k]) c[k] = Math.floor(c[k] * cap / tot); });
            });
          }
        }
        if (job.chinaReserveCount !== undefined) {
          job.chinaReserveCount = Math.max(0, Math.min(job.lotSize || 24, Math.floor(numOr(job.chinaReserveCount, 0))));
        }
        // owner欠落の旧セーブジョブは拠点所有者で補完（取消も完了もできない孤児防止）
        if (!job.owner && job.baseId) {
          const ob = (parsed.bases || []).find((b) => b.id === job.baseId);
          if (ob?.owner) job.owner = ob.owner;
        }
      });
      parsed[qk] = parsed[qk].filter((job) => job && typeof job === 'object');
    });
    // 編成ジョブの異常値正規化: 人的資源・熟練工・装備を有限非負へ
    // （負数のまま取消・中断すると返還表示や備蓄が壊れるため。v2維持）
    const nonNeg = (v) => Math.max(0, numOr(v, 0));
    (parsed.factoryQueue || []).forEach((job) => {
      if (!job || typeof job !== 'object') return;
      // 工場ロットの異常値はカタログ既定ロットの2倍までに寄せる
      const world = global.SolomonStrategicWorld;
      const catalog = job.kind === 'aircraft' ? (world?.AIRCRAFT_BUILD_CATALOG || []) : (world?.GROUND_BUILD_CATALOG || []);
      const entry = catalog.find((c) => (job.kind === 'aircraft' ? c.airKey : c.weaponKey) === job.itemKey && c.owner === job.owner);
      const defLot = entry?.lotSize || entry?.lot || 12;
      if (job.lotSize !== undefined) job.lotSize = Math.max(1, Math.min(defLot * 2, Math.round(numOr(job.lotSize, defLot))));
    });
    (parsed.facilityQueue || []).forEach((job) => {
      if (!job || job.kind !== 'unitFormation') return;
      ['manpower', 'supportManpower', 'skilledNeed', 'mainSkilledNeed', 'supportSkilledNeed']
        .forEach((k) => { if (job[k] !== undefined) job[k] = Math.min(30000, nonNeg(job[k])); });
      ['equipmentFill', 'mainEquipmentFill'].forEach((k) => {
        if (job[k] !== undefined) job[k] = Math.max(0, Math.min(1, numOr(job[k], 1)));
      });
      const normEq = (eq) => {
        if (!eq || typeof eq !== 'object') return {};
        Object.keys(eq).forEach((k) => { eq[k] = Math.min(2000, nonNeg(eq[k])); if (!eq[k]) delete eq[k]; });
        return eq;
      };
      job.equipment = normEq(job.equipment);
      job.abstractEquipment = normEq(job.abstractEquipment);
      if (job.supportAbstractEquipment && typeof job.supportAbstractEquipment === 'object') {
        Object.keys(job.supportAbstractEquipment).forEach((k) => { job.supportAbstractEquipment[k] = normEq(job.supportAbstractEquipment[k]); });
      } else job.supportAbstractEquipment = {};
      if (job.supportEquipment && typeof job.supportEquipment === 'object') {
        Object.keys(job.supportEquipment).forEach((k) => { job.supportEquipment[k] = normEq(job.supportEquipment[k]); });
      }
      if (job.supportEquipmentFills && typeof job.supportEquipmentFills === 'object') {
        Object.keys(job.supportEquipmentFills).forEach((k) => {
          job.supportEquipmentFills[k] = Math.max(0, Math.min(1, numOr(job.supportEquipmentFills[k], 1)));
        });
      }
    });
    // 駐留部隊の組織率・兵力を範囲内へ（orgPct未正規化だと返還率・戦力が異常値になる）
    (parsed.bases || []).forEach((b) => {
      (b?.groundUnits || []).forEach((u) => {
        if (!u || typeof u !== 'object') return;
        u.orgPct = Math.max(0, Math.min(100, numOr(u.orgPct, 100)));
        u.manpower = nonNeg(u.manpower);
        if (u.establishment !== undefined) u.establishment = nonNeg(u.establishment);
        if (u.skilledInvested !== undefined) u.skilledInvested = nonNeg(u.skilledInvested);
        if (u.equipmentFill !== undefined) u.equipmentFill = Math.max(0, Math.min(1, numOr(u.equipmentFill, 1)));
        if (u.equipmentFillBaseline !== undefined) u.equipmentFillBaseline = Math.max(0, Math.min(1, numOr(u.equipmentFillBaseline, u.equipmentFill ?? 1)));
        ['equipmentCreditByCat', 'equipmentNeedProfile'].forEach((k) => {
          if (u[k] !== undefined) {
            if (!u[k] || typeof u[k] !== 'object') delete u[k];
            else Object.keys(u[k]).forEach((cat) => { u[k][cat] = nonNeg(u[k][cat]); if (!u[k][cat]) delete u[k][cat]; });
          }
        });
        if (u.abstractEquipment !== undefined) {
          if (!u.abstractEquipment || typeof u.abstractEquipment !== 'object') u.abstractEquipment = {};
          else Object.keys(u.abstractEquipment).forEach((k) => {
            u.abstractEquipment[k] = Math.min(nonNeg(u.abstractEquipment[k]), nonNeg(u.equipment?.[k]));
            if (!u.abstractEquipment[k]) delete u.abstractEquipment[k];
          });
        }
        if (u.garrisonBaseEst !== undefined) u.garrisonBaseEst = nonNeg(u.garrisonBaseEst);
        if (u.garrisonGrowth !== undefined) u.garrisonGrowth = nonNeg(u.garrisonGrowth);
        // 旧セーブ互換: initialGarrison未定義（フラグ導入前セーブ）は、編成部隊でなければ
        // 初期配置として扱う。未定義のままだと平時駐屯が攻撃側に回り地上戦が始まる。
        u.initialGarrison = u.initialGarrison !== undefined ? u.initialGarrison === true : !u.formedViaFormation;
      });
    });
    // 旧セーブ補完: 新陣営（ソ連等）の faction 状態を補う（外交関係値はペア側で補完）
    if (!parsed.factions || typeof parsed.factions !== 'object') parsed.factions = {};
    (getLogi().ALL_FACTIONS || []).forEach((code) => {
      if (!parsed.factions[code] || typeof parsed.factions[code] !== 'object') {
        parsed.factions[code] = { techBonuses: {}, doctrine: { formationBonuses: {} } };
      }
      // 既存陣営も冪等に補完・正規化する
      getLogi().ensureFactionProgression?.(parsed.factions[code], code, parsed.eraYear || 1935);
      const f = parsed.factions[code];
      if (f.techProgress) Object.keys(f.techProgress).forEach((k) => {
        f.techProgress[k] = Number.isFinite(f.techProgress[k]) ? Math.max(0, f.techProgress[k]) : 0;
      });
      f.doctrinePoints = Number.isFinite(f.doctrinePoints) ? Math.max(0, f.doctrinePoints) : 0;
    });
    // 旧セーブの diplomacy/declaredWars は ensureHistoricalSystems が
    // diplomacyPairs へ取り込んで削除する（欠落時は初期関係値でペアを補完）
    if (Array.isArray(parsed.tradeContracts)) parsed.tradeContracts.forEach((c) => {
      c.amountPerTurn = Number.isFinite(c.amountPerTurn) ? Math.max(0, c.amountPerTurn) : 0;
    });
    // 抽象生産ジョブ・航路・配備予約の異常値正規化（上限回避・孤児予約防止。v2維持）
    {
      const histApi = global.SolomonHistorical;
      const factions = new Set(getLogi().ALL_FACTIONS || []);
      const baseIds = new Set((parsed.bases || []).map((b) => b.id));
      // レンジャー初期到着ジョブの旧セーブ補完（編入先・艦載機）
      // 判断14: 東海岸建造6隻の進行中ジョブも回航方式へ読み替える（残日数は保持し、
      // 建造消費・船台占有から外す。就役済みでジョブが無いセーブには再出現させない）。
      const HISTORICAL_ARRIVAL_INIT = {
        build_init_ranger: { preferredFleetId: 'us_1935_pacific', airUnits: { f4b_4: 18, sbu_1: 18 } },
        build_init_phelps: { fromShipyard: 'ベスレヘム（フォアリバー）' },
        build_init_quincy: { fromShipyard: 'ベスレヘム（クインシー）' },
        build_init_porter: { fromShipyard: 'ニューヨーク・シップビルディング（カムデン）' },
        build_init_vincennes: { fromShipyard: 'ベスレヘム（クインシー）' },
        build_init_yorktown: { fromShipyard: 'ニューポート・ニューズ', airUnits: { f3f: 18, sb2u: 18 } },
        build_init_enterprise: { fromShipyard: 'ニューポート・ニューズ', airUnits: { f3f: 18, sb2u: 18 } }
      };
      (parsed.buildQueue || []).forEach((q) => {
        if (q && HISTORICAL_ARRIVAL_INIT[q.id] && !q.historicalArrival) {
          q.historicalArrival = { ...HISTORICAL_ARRIVAL_INIT[q.id] };
        }
      });
      parsed.buildQueue = (parsed.buildQueue || []).filter((q) => {
        // 徴用系ジョブの船腹支払い記録を艦級の定額でクランプ（改竄セーブで
        // 取消返還が船腹上限まで膨らまないようにする）
        const reqTon = histApi?.requisitionedClassTonnage?.(q.classKey) || 0;
        const reqTank = histApi?.requisitionedTankerTonnage?.(q.classKey) || 0;
        // 旧汎用徴用輸送船のジョブは6,000トン支払い済みのため、国別
        // トン数がそれより小さい陣営でも記録どおり返還できるよう上限を取る
        // 河川艦艇の配備先（2026-12-23）: 実在拠点・河川艦艇のみ残し、
        // 異常値は落として最寄り自動配備へフォールバックさせる。
        {
          const sc = global.SolomonShips?.SHIP_CLASSES?.[q.classKey];
          if (!sc?.riverine || sc.riverDeploy === 'local') {
            delete q.riverDeployBaseId; delete q.riverDeployMode;
            delete q.riverDeployExtraDays; delete q.riverDeployCostMul;
            delete q.riverDeployChoice; delete q.waitingRiverDeploy;
          } else {
            if (q.riverDeployBaseId !== undefined && !baseIds.has(q.riverDeployBaseId)) {
              delete q.riverDeployBaseId;
            }
            // 方式は艦級の区分と一致させる（改竄・旧セーブの不一致を残さない）
            if (q.riverDeployMode !== undefined) q.riverDeployMode = sc.riverDeploy || 'kit';
            if (q.riverDeployChoice !== undefined
              && !['yard', 'deploy'].includes(q.riverDeployChoice)) delete q.riverDeployChoice;
            if (q.waitingRiverDeploy !== undefined) {
              q.waitingRiverDeploy = q.waitingRiverDeploy === true || q.waitingRiverDeploy === 'true';
            }
            if (q.riverDeployWaitTurns !== undefined) {
              const w = Number(q.riverDeployWaitTurns);
              q.riverDeployWaitTurns = Number.isFinite(w)
                ? Math.min(40, Math.max(0, Math.floor(w))) : 0;
            }
          }
        }
        if (q.riverDeployExtraDays !== undefined) {
          q.riverDeployExtraDays = Math.min(60, nonNeg(q.riverDeployExtraDays));
        }
        if (q.riverDeployCostMul !== undefined) {
          const v = Number(q.riverDeployCostMul);
          q.riverDeployCostMul = Number.isFinite(v) ? Math.max(1, Math.min(1.3, v)) : 1;
        }
        const reqCap = (q.kind === 'requisition' && q.legacyRequisitionPaid) ? Math.max(reqTon, 6000) : reqTon;
        if (q.paidShippingTonnage !== undefined) q.paidShippingTonnage = reqCap ? Math.min(nonNeg(q.paidShippingTonnage), reqCap) : 0;
        if (q.paidTankerTonnage !== undefined) q.paidTankerTonnage = reqTank ? Math.min(nonNeg(q.paidTankerTonnage), reqTank) : 0;
        if (q.kind === 'requisition') {
          const valid = factions.has(q.owner) && baseIds.has(q.baseId)
            && Boolean(histApi?.requisitionedTransportSpec?.(q.owner, q.classKey));
          if (!valid && factions.has(q.owner)) { // 除去するジョブの支払い船腹は返還する
            if (q.paidShippingTonnage) histApi?.refundShippingTonnage?.(parsed, q.owner, q.paidShippingTonnage);
            if (q.paidTankerTonnage) histApi?.refundShippingTonnage?.(parsed, q.owner, q.paidTankerTonnage, 'tanker');
          }
          return valid;
        }
        if (!['merchantCargo', 'merchantTanker'].includes(q.kind)) return true;
        const ton = numOr(q.tonnage, 0);
        if (!factions.has(q.owner) || !baseIds.has(q.baseId) || !(ton > 0)) {
          if (factions.has(q.owner) && q.paidSkilled) histApi?.refundManpower?.(parsed, q.owner, { skilled: Math.floor(nonNeg(q.paidSkilled) * 0.5) });
          return false;
        }
        q.tonnage = Math.min(ton, 120000); // 緊急造船ロット（米9万t）を含む竣工時上限と一致させる
        ['paidSkilled', 'paidMachineTools', 'paidIronPool', 'paidScrapPool'].forEach((k) => { if (q[k] !== undefined) q[k] = nonNeg(q[k]); });
        if (q.paidCost && typeof q.paidCost === 'object') Object.keys(q.paidCost).forEach((k) => { q.paidCost[k] = nonNeg(q.paidCost[k]); });
        return true;
      });
      // 史実艦名プールの使用済み台帳（沈んだ名を再使用しない）。異常値は
      // 落とし、台帳が無い旧セーブでは現存・沈没記録の同級艦名から種付けする。
      {
        const rawUsed = (parsed.usedShipNames && typeof parsed.usedShipNames === 'object'
          && !Array.isArray(parsed.usedShipNames)) ? parsed.usedShipNames : {};
        const cleanUsed = {};
        Object.entries(rawUsed).forEach(([k, v]) => {
          if (!Array.isArray(v)) return;
          const names = [...new Set(v.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.slice(0, 40)))];
          if (names.length) cleanUsed[k] = names;
        });
        parsed.usedShipNames = cleanUsed;
        ensureUsedShipNames(parsed);
      }
      (parsed.factoryQueue || []).forEach((q) => {
        if (!['railLocomotive', 'railWagon'].includes(q.kind)) return;
        q.itemKey = q.kind;
        q.lotSize = Math.max(1, Math.min(Math.round(numOr(q.lotSize, 1)),
          histApi?.ABSTRACT_PRODUCTION?.[q.kind]?.lotMax || 20000));
        ['paidSkilled', 'paidManpower', 'paidMachineTools'].forEach((k) => { if (q[k] !== undefined) q[k] = nonNeg(q[k]); });
      });
      const fleetById = new Map(); const seenFleet = new Set();
      (parsed.fleets || []).forEach((f) => {
        if (!f.id || seenFleet.has(f.id)) f.id = `fleet_norm_${seenFleet.size}_${Math.floor(rngRandom() * 99999)}`;
        seenFleet.add(f.id); fleetById.set(f.id, f);
      });
      const validRes = new Set((getLogi().getAllResourceTypes?.() || []).map((t) => t.key));
      const seenRoute = new Set(), seenRouteFleet = new Set();
      parsed.autoConvoys = (parsed.autoConvoys || []).filter((ac) => {
        const fleet = fleetById.get(ac.fleetId);
        if (!ac.id || seenRoute.has(ac.id) || seenRouteFleet.has(ac.fleetId) || !fleet
          || fleet.owner !== ac.owner || !baseIds.has(ac.fromBaseId) || !baseIds.has(ac.toBaseId)
          || ac.fromBaseId === ac.toBaseId) return false;
        seenRoute.add(ac.id); seenRouteFleet.add(ac.fleetId);
        const normRes = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((k) => validRes.has(k)))];
        ac.outboundResources = normRes(ac.outboundResources);
        ac.returnResources = ac.oneWay ? [] : normRes(ac.returnResources);
        if (!ac.outboundResources.length) return false;
        ac.suspended = Boolean(ac.suspended);
        ac.active = Boolean(ac.active) || ac.suspended;
        if (Number.isFinite(ac.legPass)) ac.legPass = Math.max(0.05, Math.min(1, ac.legPass));
        else delete ac.legPass;
        if (Array.isArray(ac.pathNodeIds)) {
          ac.pathNodeIds = ac.pathNodeIds.filter((id) => baseIds.has(id));
          if (ac.pathNodeIds.length < 2) delete ac.pathNodeIds;
        } else delete ac.pathNodeIds;
        if (ac.riverReserve && typeof ac.riverReserve === 'object'
          && Number.isFinite(ac.riverReserve.turn) && Number.isFinite(ac.riverReserve.amount)) {
          ac.riverReserve.amount = Math.max(0, Math.min(100000, ac.riverReserve.amount));
          ac.riverReserve.resources = normRes(ac.riverReserve.resources);
          ac.riverReserve.railwayIds = (Array.isArray(ac.riverReserve.railwayIds)
            ? ac.riverReserve.railwayIds : []).filter((id) => typeof id === 'string');
          if (!baseIds.has(ac.riverReserve.fromBaseId)) delete ac.riverReserve;
        } else delete ac.riverReserve;
        if (typeof ac.suspendReason !== 'string') delete ac.suspendReason;
        else ac.suspendReason = ac.suspendReason.slice(0, 200);
        return ac.active || ac.suspended;
      });
      const routeById = new Map(parsed.autoConvoys.map((ac) => [ac.id, ac]));
      (parsed.fleets || []).forEach((f) => (f.ships || []).forEach((sh) => {
        [sh.repairJob, sh.refitJob].forEach((job) => {
          if (!job || typeof job !== 'object') return;
          job.daysLeft = Number.isFinite(job.daysLeft) ? Math.max(0, job.daysLeft) : 0;
          if (job.totalDays !== undefined) job.totalDays = Number.isFinite(job.totalDays) ? Math.max(job.daysLeft, job.totalDays) : job.daysLeft;
          else if (job.presetKey && Number.isFinite(global.SolomonShips?.REFIT_PRESETS?.[job.presetKey]?.days)) {
            job.totalDays = Math.max(job.daysLeft,
              global.SolomonShips.REFIT_PRESETS[job.presetKey].days);
          }
          if (job.paidCost && typeof job.paidCost === 'object') Object.keys(job.paidCost).forEach((k) => {
            const RES_KEYS = new Set(global.SolomonConstants.RESOURCE_KEYS);
            if (!RES_KEYS.has(k)) { delete job.paidCost[k]; return; }
            const v = Number(job.paidCost[k]);
            job.paidCost[k] = Number.isFinite(v) ? Math.max(0, Math.min(10000, v)) : 0;
          });
          if (job.paidSkilled !== undefined) {
            const v = Number(job.paidSkilled);
            job.paidSkilled = Number.isFinite(v) ? Math.max(0, Math.min(30000, v)) : 0;
          }
        });
        if (sh.pendingConvoyRouteId && !routeById.has(sh.pendingConvoyRouteId)) delete sh.pendingConvoyRouteId;
        const inRoute = parsed.autoConvoys.some((ac) => ac.fleetId === f.id);
        if (sh.pendingDetach && !inRoute) delete sh.pendingDetach;
      }));
    }
    // 工場ジョブの種別欠落（旧セーブ）は対象キーから補完する。未知キーのジョブは
    // 取消・返還の対象として残し、竣工時に実体が無ければ何も生まない（下の竣工ガード）。
    (parsed.factoryQueue || []).forEach((job) => {
      if (!job.kind && global.SolomonAircraft?.AIRCRAFT_TYPES?.[job.itemKey]) job.kind = 'aircraft';
      else if (!job.kind && global.SolomonGround?.GROUND_WEAPON_TYPES?.[job.itemKey]) job.kind = 'ground';
    });
    // 全陣営プール・工場ジョブ（owner/lotSize等）を正規化
    global.SolomonStrategicStockpile?.ensureStrategicStockpile?.(parsed);
    if (Array.isArray(parsed.landConvoys)) parsed.landConvoys.forEach((lc) => {
      lc.backlog = Number.isFinite(lc.backlog) ? Math.max(0, lc.backlog) : 0;
      lc.hasPendingBacklog = Boolean(lc.hasPendingBacklog) || lc.backlog > 0;
      if (!lc.backlogInfo || typeof lc.backlogInfo !== 'object') lc.backlogInfo = null;
      else lc.backlogInfo.shortfall = Number.isFinite(lc.backlogInfo.shortfall) ? Math.max(0, lc.backlogInfo.shortfall) : lc.backlog;
    });
    // 自動配分隘路の品目内訳も検証し、NaN・負数・文字列混入が報告文へ出ないようにする
    parsed.railAutoBottlenecks = (parsed.railAutoBottlenecks || [])
      .filter((r) => r && typeof r === 'object' && Number.isFinite(numOr(r.shortfall, NaN)) && numOr(r.shortfall, 0) > 0)
      .slice(0, 12)
      .map((r) => {
        r.shortfall = Math.max(0, numOr(r.shortfall, 0));
        const resources = {};
        if (r.resources && typeof r.resources === 'object' && !Array.isArray(r.resources)) {
          Object.entries(r.resources).forEach(([k, v]) => {
            const n = numOr(v, NaN);
            if (Number.isFinite(n) && n > 0) resources[k] = n;
          });
        }
        r.resources = resources;
        r.capacity = Number.isFinite(numOr(r.capacity, NaN)) ? Math.max(0, numOr(r.capacity, 0)) : null;
        if (r.turn !== undefined) r.turn = Math.max(0, Math.round(numOr(r.turn, 0)));
        ['railwayId', 'directionKey', 'routeName', 'fromBaseId', 'toBaseId', 'fromShort', 'toShort']
          .forEach((k) => { if (r[k] !== undefined && typeof r[k] !== 'string') delete r[k]; });
        return r;
      });
    parsed.lastRailBottleneckReportTurn = Math.max(0, Math.round(numOr(parsed.lastRailBottleneckReportTurn, 0)));
    parsed.lastRailBottleneckIds = Array.isArray(parsed.lastRailBottleneckIds)
      ? parsed.lastRailBottleneckIds.filter((x) => typeof x === 'string').slice(0, 40) : [];
    (parsed.fleets || []).forEach((f) => getLogi().ensureFleetIntel?.(f)); // 保存時に落とした未確認intelを再生成
    // 旧セーブ正規化: 中国調達・援蒋ルートの欠落/文字列/負数を有限非負へ（表示停止・累計破壊防止）
    global.SolomonStrategicTransport?.ensureChinaProcurement?.(parsed);
    global.SolomonStrategicTransport?.ensureAidRoutes?.(parsed, parsed.eraYear || 1935);
    global.SolomonHistorical?.ensureHistoricalSystems?.(parsed);
    if (getLogi().ensureIntelCatalog) parsed.intelCatalog = getLogi().ensureIntelCatalog(parsed.intelCatalog); // 差分保存した図譜へ開戦前既定を重ねる
    global.SolomonStrategicTrade?.ensureTradePools?.(parsed); // 旧セーブへ輸出枠在庫を補完
    // 旧セーブ補完: ソ連艦隊が無い場合は初期艦隊を復元する（ID重複チェック付き）
    if (!(parsed.fleets || []).some((f) => f.owner === 'SU')) {
      const world = global.SolomonStrategicWorld;
      const init = world?.createScenarioInitialFleets?.('long_1935_01_01', parsed.bases) || [];
      const existingIds = new Set((parsed.fleets || []).map((f) => f.id));
      init.filter((f) => f.owner === 'SU' && !existingIds.has(f.id)).forEach((f) => parsed.fleets.push(f));
    }
    // 関係値は外交ペア状態に合わせて推定する（交戦中なら-100等）
    if (global.SolomonHistorical?.isWarPair?.('JP', 'SU', parsed)) {
      global.SolomonHistorical.setRelationValue(parsed, 'SU', -100);
    }
    // 乱数内部状態の復元は全正規化が成功した最後に行う（上記コメント参照）
    // 異常値の軽微残留是正: 英原資在庫・拠点装備在庫の負数/非有限を寄せる
    // （ensureUkOffmap 実行前でも要約・表示へ負数が漏れないようにする）
    if (parsed.ukOffmap?.stock && typeof parsed.ukOffmap.stock === 'object') {
      const cap = global.SolomonStrategicAI?.UK_OFFMAP?.stockCap || {};
      Object.keys(parsed.ukOffmap.stock).forEach((k) => {
        const v = Number(parsed.ukOffmap.stock[k]);
        parsed.ukOffmap.stock[k] = Number.isFinite(v) ? Math.max(0, Math.min(cap[k] ?? v, v)) : 0;
      });
    }
    (parsed.bases || []).forEach((b) => {
      if (b?.equipmentStock && typeof b.equipmentStock === 'object') {
        Object.keys(b.equipmentStock).forEach((k) => {
          const v = Number(b.equipmentStock[k]);
          b.equipmentStock[k] = Number.isFinite(v) ? Math.max(0, v) : 0;
          if (!b.equipmentStock[k]) delete b.equipmentStock[k];
        });
      }
    });
    if (Number.isFinite(parsed.rngState)) global.SolomonRng?.setState?.(parsed.rngState);
    else global.SolomonRng?.setSeed?.((parsed.rngSeed + parsed.currentTurn * 7919) >>> 0);
    // 廃棄調整はこのセーブの値で置き換える（別セーブからの持ち越し防止。
    // 旧セーブは空）。正規化済みの値を state にも戻す。
    parsed.pendingAirScrap = global.SolomonLogistics?.importPendingAirScrap?.(parsed.pendingAirScrap) || [];
    if (!parsed.pendingAirScrap.length) delete parsed.pendingAirScrap;
    return parsed;
  }


  global.SolomonStrategicSave = { migrateStrategicBasesTo12Resources, exportStrategicSaveData, importStrategicSaveData };
})(window);
