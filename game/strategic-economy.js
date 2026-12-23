(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(owner) && owner !== 'NEUTRAL' && (owner === side || Boolean(getLogi().isAlliedFaction?.(owner, side)));

  // 正本は logistics.js（戦術画面でも使うため）。同一関数を再公開し上書きを避ける
  const syncBaseFuelTotal = getLogi().syncBaseFuelTotal || ((base) => {
    if (base && (typeof base.heavyOil === 'number' || typeof base.diesel === 'number' || typeof base.avgas === 'number')) {
      base.fuel = Math.max(0, Math.round((base.heavyOil || 0) + (base.diesel || 0) + (base.avgas || 0)));
    }
  });

  function addToBaseMax(base, key, amount) {
    // 加算で在庫を減らさない（上限超過在庫はそのまま）。実際に格納できた量を返す
    if (!base || !Number.isFinite(amount) || amount <= 0) return 0;
    const logi = getLogi();
    const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
    const cap = Number.isFinite(maxS[key]) ? Math.max(0, maxS[key]) : 99999;
    const cur = Number.isFinite(base[key]) ? base[key] : 0;
    const next = Math.max(cur, Math.min(cap, cur + amount));
    base[key] = next;
    return Math.max(0, next - cur);
  }
  // 軍需工場の稼働ライン数（損傷を差し引いた実効Lv基準。実処理と表示で共通）
  function getFactoryMaxLines(base) {
    const eff = effectiveIndustryLv(base, 'militaryFactory');
    if (eff <= 0) return 0;
    return Math.min(6, Math.max(2, eff));
  }

  // 工作機械: 軍需・民需工場と造船の維持消費（摩耗・更新）と効率係数。
  // 備蓄が20ターン分以上あれば効率100%、枯渇すると55%まで低下する（即停止はしない）。
  function effectiveIndustryLv(base, facilityKey) {
    const lv = Math.max(0, Number.isFinite(base?.industry?.[facilityKey]) ? base.industry[facilityKey] : 0);
    const dmg = Number.isFinite(base?.industryDamage?.[facilityKey]) ? base.industryDamage[facilityKey] : 0;
    return Math.max(0, lv - Math.min(lv, Math.max(0, dmg)));
  }
  function getMachineToolNeed(base) {
    // 損傷して止まっている工場は工作機械の維持消費も発生しない
    return effectiveIndustryLv(base, 'militaryFactory') * 3 + effectiveIndustryLv(base, 'civilianFactory') * 2 + (base?.isDockyard ? 4 : 0);
  }
  // 一次産出（採掘・屑鉄回収・工作機械生産）の実効値。施設損傷を反映する。
  function getEffectivePrimaryProd(base, resourceKey) {
    const prod = base?.prodPerTurn?.[resourceKey] || 0;
    if (!prod) return 0;
    const ind = base.industry || {};
    const rate = global.SolomonStrategicWorld?.PRIMARY_PRODUCTION_RATES?.[resourceKey];
    if (rate?.perFacilityLv) {
      const total = Object.entries(rate.perFacilityLv).reduce((a, [fk, w]) => a + (ind[fk] || 0) * w, 0);
      const eff = Object.entries(rate.perFacilityLv).reduce((a, [fk, w]) => a + effectiveIndustryLv(base, fk) * w, 0);
      return total > 0 ? prod * eff / total : prod;
    }
    if (rate?.facilityKey) {
      const lv = ind[rate.facilityKey] || 0;
      return lv > 0 ? prod * effectiveIndustryLv(base, rate.facilityKey) / lv : prod;
    }
    return prod;
  }
  // 収支表示と実処理で共通に使う定数・係数（正本はここ。単価は REFINING_RECIPES）
  const PRIMARY_PRODUCTION_KEYS = ['crudeOil', 'heavyOil', 'ironOre', 'bauxite', 'coal', 'food', 'water', 'scrapIron', 'machineTools'];
  const MACHINE_TOOL_FACTOR_FACILITIES = new Set(['ammoFactory', 'cementPlant']);
  const AUTO_REPAIR_CEMENT_COST = 30; // 民需工場の自動復旧1回分のセメント消費（確率事象のため収支表示には含めない）
  function machineToolFactorFor(stock, need) {
    if (need <= 0) return 1;
    const coverage = Math.max(0, stock || 0) / need;
    return Math.max(0.55, Math.min(1, 0.55 + 0.45 * Math.min(1, coverage / 20)));
  }
  function getMachineToolFactor(base) {
    return machineToolFactorFor(base?.machineTools || 0, getMachineToolNeed(base));
  }
  // セメント工場1Lvあたり産出（正本は REFINING_RECIPES.cementPlant）
  function cementOutputPerLv() {
    return global.SolomonStrategicWorld?.REFINING_RECIPES?.cementPlant?.outputsPerLv?.cement ?? 0;
  }
  // 固有セメント産出。未設定の旧データは産出表から工場分を差し引いて推定する
  // （tier3はゼロ。都市型tier3の地方建材は innateCementProd に明示される）
  function innateCementOf(base) {
    if (typeof base?.innateCementProd === 'number' && Number.isFinite(base.innateCementProd)) return base.innateCementProd;
    if ((base?.tier || 2) >= 3) return 0;
    return Math.max(0, (base?.prodPerTurn?.cement || 0) - (base?.industry?.cementPlant || 0) * cementOutputPerLv());
  }

  function ensureGarrisonUnit(base, owner, defaultName, defaultMp = 800, strategicState = null) {
    if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
    let unit = base.groundUnits.find((u) => u.owner === owner && !u.marching);
    if (!unit) {
      // 新規守備隊は予備兵力備蓄から編成する（人的資源の無償生成を防ぐ）。
      // プール不足時は確保できた人数だけの小規模編成になる（最低50名の基幹要員）。
      const drawn = global.SolomonHistorical?.drawManpower
        ? global.SolomonHistorical.drawManpower(strategicState, owner, defaultMp) : defaultMp;
      // 予備兵力が尽きていれば無原資で基幹要員を湧かせない（0名の受け皿部隊のみ作る）
      unit = { id: `${base.id}_garrison_${Date.now()}`, name: defaultName, owner, category: 'infantry', manpower: Math.max(0, drawn), orgPct: 100, equipment: {}, initialGarrison: false };
      base.groundUnits.push(unit);
    }
    if (!unit.equipment) unit.equipment = {};
    return unit;
  }

  function getDockedRepairShipBonus(strategicState, base) {
    const shipApi = global.SolomonShips;
    if (!strategicState || !base || !shipApi) return { hasRepairShip: false, repairBonus: 1.0, shipNames: [] };
    let bestBonus = 1.0;
    const shipNames = [];
    (strategicState.fleets || []).forEach((f) => {
      if (f.dockedBaseId !== base.id || !isFriendly(f.owner, base.owner)) return;
      (f.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        const sc = shipApi.SHIP_CLASSES?.[sh.classKey];
        if (sc?.role === 'AR') { shipNames.push(sh.name); bestBonus = Math.max(bestBonus, sc.repairBonus || 1.2); }
      });
    });
    return { hasRepairShip: shipNames.length > 0, repairBonus: bestBonus, shipNames };
  }

  function getDockedProvisionShipMul(strategicState, base) {
    const shipApi = global.SolomonShips;
    if (!strategicState || !base || !shipApi) return 1.0;
    let bestMul = 1.0;
    (strategicState.fleets || []).forEach((f) => {
      if (f.dockedBaseId !== base.id || !isFriendly(f.owner, base.owner)) return;
      (f.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        const sc = shipApi.SHIP_CLASSES?.[sh.classKey];
        if (sc?.role === 'AF' && sc.supplySaveMul) bestMul = Math.min(bestMul, sc.supplySaveMul);
      });
    });
    return bestMul;
  }

  function recalculateBaseIndustrialCapacity(base) {
    if (!base || !global.SolomonStrategicWorld) return;
    const world = global.SolomonStrategicWorld, ind = base.industry || {};
    if (!base.prodPerTurn) base.prodPerTurn = {};
    Object.assign(base.prodPerTurn, world.primaryProductionOf(ind));
    // tier3はセメント固有産出ゼロ（都市型の地方建材のみ例外）。最低基礎産出15/Tは廃止（2026-12-19）
    const bal = world.BASE_PRODUCTION_BALANCE;
    if ((base.tier || 2) >= 3) {
      const urban = bal && (base.population || 0) >= bal.urbanTier3PopThreshold && !(ind.cementPlant > 0);
      base.innateCementProd = urban ? Math.min(bal.urbanTier3CementCap, Math.round((base.population || 0) * bal.urbanTier3CementPer10k)) : 0;
    } else if (typeof base.innateCementProd !== 'number' || !Number.isFinite(base.innateCementProd)) {
      base.innateCementProd = innateCementOf({ ...base, innateCementProd: undefined });
    }
    // 施設由来でない品目の旧産出表残存を消す（貿易推定の膨らみ防止）。燃料固有産出は全tierで持たない
    ['diesel', 'avgas', 'iron', 'aluminum', 'ammo', 'fuel'].forEach((k) => { base.prodPerTurn[k] = 0; });
    base.prodPerTurn.cement = base.innateCementProd + (ind.cementPlant || 0) * cementOutputPerLv();
    if (!base.maxStock) base.maxStock = {};
    // 備蓄上限は港湾・飛行場拡張にも追随させる（糧食・真水含め正本式で再計算）
    Object.assign(base.maxStock, world.buildMaxStockOf(ind, base.portLv, base.airbaseLv, base.isDockyard));
  }

  function migrateStrategicBasesTo12Resources(st) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    if (!st || !world?.createStrategicBases) return;
    if (!Array.isArray(st.bases)) st.bases = [];
    if (!Array.isArray(st.facilityQueue)) st.facilityQueue = [];
    if (!Array.isArray(st.landConvoys)) st.landConvoys = [];
    if (!st.aidRoutes && world.createInitialAidRouteStates) st.aidRoutes = world.createInitialAidRouteStates(st.eraYear || 1935);
    const freshBases = world.createStrategicBases(st.scenarioId || 'long_1935_01_01');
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
            capacity: lr.capacity, gauge: lr.gauge, chokepoint: lr.chokepoint,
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
      // 史実セメント工場の追加（唐山・メダン等）を旧セーブへ反映する（投資超過分は保持）
      if (ref?.industry?.cementPlant && (b.industry?.cementPlant || 0) < ref.industry.cementPlant) {
        b.industry = { ...(b.industry || {}), cementPlant: ref.industry.cementPlant };
      }
      if (ref?.industry?.coalMine && !b.industry?.coalMine) { b.industry={...(b.industry||{}),coalMine:ref.industry.coalMine}; if(b.maxStock)b.maxStock.coal=Math.max(b.maxStock.coal||0,ref.maxStock?.coal||0); }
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
        const FACTION_SET = new Set(['JP','US','UK','NL','AU','IT','DE','CN','CCP','MAN','TH','FR','SU','NEUTRAL']);
        if (!FACTION_SET.has(b.owner)) b.owner = ref?.owner || 'NEUTRAL';
        if (b.accessOwner != null && (!FACTION_SET.has(b.accessOwner) || b.accessOwner === b.owner || b.accessOwner === 'NEUTRAL' || (b.id === 'dili' && b.owner === 'NEUTRAL'))) delete b.accessOwner; // 中立ディリに使用権は残さない
        const clampNum = (v, lo, hi, dflt = lo) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
        b.portLv = Math.round(clampNum(b.portLv, 0, b.maxPortLv ?? ref?.maxPortLv ?? 5, ref?.portLv || 0));
        b.airbaseLv = Math.round(clampNum(b.airbaseLv, 0, b.maxAirbaseLv ?? ref?.maxAirbaseLv ?? 5, ref?.airbaseLv || 0));
        if (ref) b.isDockyard = Boolean(ref.isDockyard);
        b.fortLevel = Math.round(clampNum(b.fortLevel || 0, 0, 5));
        b.minefields = Math.round(clampNum(b.minefields || 0, 0, 10));
        if (b.security != null) b.security = clampNum(b.security, 0, 100, 70);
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
      ['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel'].forEach((k) => {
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
        if (global.SolomonAircraft?.AIRCRAFT_TYPES && !global.SolomonAircraft.AIRCRAFT_TYPES[k]) { delete b.airUnits[k]; return; }
        b.airUnits[k] = Number.isFinite(b.airUnits[k]) ? Math.min(2000, Math.max(0, Math.round(b.airUnits[k]))) : 0;
      });
      const FACTION_SET_GUARD = new Set(['JP','US','UK','NL','AU','IT','DE','CN','CCP','MAN','TH','FR','SU','NEUTRAL']);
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
    const railSplitMap = { 'changsha|guangzhou': ['changsha|hengyang','hengyang|shaoguan','shaoguan|guangzhou'], 'pyongyang|mukden': ['pyongyang|sinuiju','sinuiju|andong','andong|benxi','benxi|mukden'], 'lashio|kunming': ['lashio|baoshan','baoshan|dali','dali|kunming'], 'lashio|dali': ['lashio|baoshan','baoshan|dali'], 'vladivostok|khabarovsk': ['vladivostok|ussuriysk','ussuriysk|khabarovsk'], 'khabarovsk|chita': ['khabarovsk|svobodny','svobodny|chita'], 'chita|irkutsk': ['chita|ulan_ude','ulan_ude|irkutsk'], 'chita|tsitsihar': ['chita|hailar','hailar|tsitsihar'], 'hsinking|botanko': ['hsinking|jilin','jilin|yanji','yanji|botanko'], 'changsha|guilin': ['hengyang|guilin'], 'bangkok|singapore': ['bangkok|prachuap','prachuap|chumphon','chumphon|hat_yai','hat_yai|alor_setar','alor_setar|ipoh','ipoh|kuala_lumpur','kuala_lumpur|singapore'], 'bangkok|hat_yai': ['bangkok|prachuap','prachuap|chumphon','chumphon|hat_yai'], 'bangkok|saigon': ['bangkok|phnom_penh','phnom_penh|saigon'], 'manila|baguio': ['manila|clark','clark|lingayen','lingayen|baguio'], 'rangoon|lashio': ['rangoon|toungoo','toungoo|mandalay','mandalay|lashio'], 'hanoi|saigon': ['hanoi|da_nang','da_nang|qui_nhon','qui_nhon|cam_ranh','cam_ranh|saigon'], 'da_nang|saigon': ['da_nang|qui_nhon','qui_nhon|cam_ranh','cam_ranh|saigon'], 'da_nang|cam_ranh': ['da_nang|qui_nhon','qui_nhon|cam_ranh'],
      'osaka|nagoya': ['osaka|kyoto','kyoto|nagoya'], 'maizuru|niigata': ['maizuru|kanazawa','kanazawa|niigata'],
      'niigata|ominato': ['niigata|akita','akita|aomori','aomori|ominato'], 'ominato|muroran': ['aomori|hakodate','hakodate|muroran'],
      'hiroshima|osaka': ['hiroshima|okayama','okayama|kobe','kobe|osaka'], 'kagoshima|sasebo': ['kagoshima|kumamoto','kumamoto|kitakyushu'],
      'busan|keijo': ['busan|daegu','daegu|daejeon','daejeon|keijo'], 'pyongyang|andong': ['pyongyang|sinuiju','sinuiju|andong'],
      'keijo|konan': ['keijo|wonsan','wonsan|hamhung','hamhung|konan'], 'anzan|mukden': ['anzan|liaoyang','liaoyang|mukden'],
      'mukden|hsinking': ['mukden|siping','siping|hsinking'], 'chita|hailar': ['chita|manzhouli','manzhouli|hailar'],
      'vladivostok|botanko': ['vladivostok|ussuriysk','ussuriysk|suifenhe','suifenhe|botanko'], 'kure|osaka': ['hiroshima|okayama','okayama|kobe','kobe|osaka'], 'asahikawa|hakodate': ['sapporo|hakodate'], 'kitakyushu|ube': ['moji|kitakyushu','ube|moji'], 'andong|mukden': ['andong|benxi','benxi|mukden'], 'anzan|benxi': ['benxi|mukden'], 'vladivostok|suifenhe': ['ussuriysk|suifenhe'], 'rajin|yanji': ['seishin|rajin','seishin|yanji'], 'jixi|jiamusi': ['botanko|jixi'], 'blagoveshchensk|tsitsihar': ['blagoveshchensk|heihe','heihe|tsitsihar'], 'townsville|brisbane': ['townsville|rockhampton','rockhampton|brisbane'], 'jakarta|soerabaja': ['jakarta|semarang','semarang|soerabaja'], 'medan|batavia': ['medan|pekanbaru','pekanbaru|batavia'], 'rangoon|mandalay': ['rangoon|yenangyaung','yenangyaung|mandalay'], 'brisbane|sydney': ['brisbane|newcastle_au','newcastle_au|sydney'], 'sydney|perth': ['sydney|melbourne','melbourne|adelaide','adelaide|perth'],
      // 拠点拡充第1段階（299→311）の路線分割引き継ぎ
      'shanhaiguan|beiping': ['shanhaiguan|tangshan','tangshan|tianjin','tianjin|beiping'], 'beiping|jinan': ['tianjin|jinan'],
      'hat_yai|ipoh': ['hat_yai|alor_setar','alor_setar|ipoh'], 'dibrugarh|imphal': ['dimapur|dibrugarh','dimapur|imphal'], 'calcutta|dibrugarh': ['calcutta|dimapur','dimapur|dibrugarh'],
      // 拠点拡充第2段階（311→321）の路線分割引き継ぎ
      'shanhaiguan|tianjin': ['shanhaiguan|tangshan','tangshan|tianjin'],
      'nanchang|wuhan': ['nanchang|jiujiang','jiujiang|wuhan'], 'nanjing|wuhan': ['jiujiang|nanjing','jiujiang|wuhan'],
      'urumqi|lanzhou': ['urumqi|yumen','yumen|lanzhou'],
      'xian|chongqing': ['xian|baoji','baoji|hanzhong','hanzhong|chongqing'], 'baoji|chengdu': ['baoji|hanzhong','hanzhong|chengdu'] };
    if (!st.historical || typeof st.historical !== 'object') st.historical = {};
    if (!st.historical.railways || typeof st.historical.railways !== 'object') st.historical.railways = {};
    Object.entries(railSplitMap).forEach(([oldId, newIds]) => {
      const rec = st.historical.railways[oldId];
      const hasQueue = (st.facilityQueue || []).some((q) => q.railwayId === oldId);
      if (!rec && !hasQueue) return;
      if (rec) {
      newIds.forEach((nid) => { const def = (global.SolomonHistorical?.allRailwayDefs?.(st) || []).find((r) => r.id === nid);
        if (!st.historical.railways[nid]) st.historical.railways[nid] = def ? { ...rec, kind: def.kind || rec.kind, gauge: def.gauge || rec.gauge } : { ...rec };
        else { // 既存区間がある場合も旧直通の悪い方の損傷状態を引き継ぐ（経路の一部だけ回復扱いにしない）
          const cur = st.historical.railways[nid];
          if ((rec.damagePct || 0) > (cur.damagePct || 0)) cur.damagePct = rec.damagePct;
          if ((rec.condition ?? 100) < (cur.condition ?? 100)) cur.condition = rec.condition;
          if (rec.destroyed) cur.destroyed = true;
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
    [['kuala_lumpur', 'kuantan', 'ironMine'], ['singapore', 'kuala_lumpur', 'bauxiteMine'],
     ['manila', 'legazpi', 'ironMine'], ['batavia', 'bintan', 'bauxiteMine'],
     ['takao_tw', 'taipei', 'civilianFactory'], ['jakarta', 'bandung', 'civilianFactory'], ['beiping', 'tianjin', 'civilianFactory'],
     ['beiping', 'tangshan', 'coalMine', 2]].forEach(([fromId, toId, key, amt = 1]) => { // 唐山は開灤炭鉱2Lvを北平集約から移転
      const from = st.bases.find((x) => x.id === fromId);
      const toExisting = st.bases.find((x) => x.id === toId);
      if (!from?.industry || (from.industry[key] || 0) <= 0) return;
      const toMissing = !existingIds.has(toId);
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
      ['kolombangara', 'new_georgia', true]].forEach(([newId, aggId, keepIndustry]) => {
      if (existingIds.has(newId)) return;
      const agg = st.bases.find((b) => b.id === aggId), ref = freshMap.get(aggId);
      if (!agg || !ref) return;
      const prevMaxFood = agg.maxStock?.food || 0, prevMaxWater = agg.maxStock?.water || 0;
      agg.name = ref.name; agg.short = ref.short; agg.population = ref.population;
      if (keepIndustry) {
        // 旧セーブ補完で守備・航空機・在庫が純増しないよう、集約側から分割分を差し引く
        // （進行年セーブは補完側が圧縮されるため同じ率で差し引く。プレイヤー編成部隊は触らない）
        const freshNew = freshMap.get(newId);
        if (freshNew) {
          const aggMenBefore = (agg.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
          const aggStockBefore = {}; ['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel'].forEach((k) => { aggStockBefore[k] = agg[k] || 0; });
          const freshOwnerBefore = freshNew.owner;
          const era = st.eraYear || 1935, gScale = era >= 1937 ? 0.5 : 1, sScale = era >= 1937 ? 0.4 : 1;
          // 集約側が占領等で所有者を変えている場合は新拠点も追随させ、旧所有者の守備・使用権を復活させない
          // （初期定義で所有者が異なる分割ペアは対象外）
          if (agg.owner !== ref.owner && agg.owner !== freshNew.owner) {
            freshNew.owner = agg.owner; freshNew.groundUnits = []; freshNew.airUnits = {};
            delete freshNew.airStandingOrder; delete freshNew.accessOwner;
          }
          // 進行年圧縮では定員も同率で圧縮し、守備成長の到達定員が純増しないようにする
          if (gScale < 1) (freshNew.groundUnits || []).forEach((u) => {
            if (u.establishment) u.establishment = Math.round(u.establishment * gScale);
            if (u.garrisonBaseEst) u.garrisonBaseEst = Math.round(u.garrisonBaseEst * gScale);
          });
          let deduct = Math.ceil((freshNew.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0) * gScale);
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
          if (deduct > 0) { let short = Math.ceil(deduct / gScale); (freshNew.groundUnits || []).forEach((u) => { const take = Math.min(short, u.manpower || 0); u.manpower -= take; short -= take; if (u.establishment) u.establishment = Math.max(u.manpower, u.establishment - take); }); freshNew.groundUnits = (freshNew.groundUnits || []).filter((u) => (u.manpower || 0) > 0); }
          Object.entries(freshNew.airUnits || {}).forEach(([k, v]) => { const want = Math.round(v * sScale), have = agg.airUnits?.[k] || 0, take = Math.min(have, want); if (agg.airUnits?.[k]) agg.airUnits[k] = have - take; if (want > take) freshNew.airUnits[k] = Math.max(0, v - Math.ceil((want - take) / sScale)); });
          ['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel'].forEach((k) => {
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
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (const fb of missingBases) {
          if (fb.id === 'dili') continue; // ディリはクパン追随を正とし、周辺多数派の汎用反転で上書きしない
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
            delete fb.airStandingOrder;
            if (fb.accessOwner && fb.accessOwner !== fb.owner) delete fb.accessOwner;
            pending.delete(fb.id); pool.set(fb.id, fb); st.bases.push(fb); progressed = true;
          }
        }
      }
      // 追随しなかった新拠点も、進行年セーブでは初期在庫・守備を圧縮して湧かせる（総兵力・在庫の純増抑制）。
      // 1936年程度の平時セーブでは初期配備をそのまま補完する。
      missingBases.forEach((fb) => {
        if ((st.eraYear || 1935) >= 1937) {
          ['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel'].forEach((k) => { if (typeof fb[k] === 'number') fb[k] = Math.round(fb[k] * 0.4); });
          (fb.groundUnits || []).forEach((u) => { u.manpower = Math.round((u.manpower || 0) * 0.5); });
          Object.keys(fb.airUnits || {}).forEach((k) => { fb.airUnits[k] = Math.round((fb.airUnits[k] || 0) * 0.4); });
        }
        if (pending.has(fb.id)) st.bases.push(fb);
      });
    } else {
      missingBases.forEach((fb) => st.bases.push(fb));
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
    // 仏印分割: 進駐済みセーブでは使用権を新拠点へ継承し、旧ハノイ停泊艦隊は外港ハイフォンへ移す
    {
      const byId = new Map(st.bases.map((b) => [b.id, b]));
      const flags = st.historical?.flags || {};
      [['haiphong', 'hanoi', flags.northernIndochina || flags.southernIndochina], ['cam_ranh', 'saigon', flags.southernIndochina], ['qui_nhon', 'da_nang', flags.southernIndochina]].forEach(([newId, aggId, progressed]) => {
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
        const excess = palLv > 0 ? Math.min(palLv, Math.max(1, palLv - 5)) : 0;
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
          ['crudeOil','heavyOil','diesel','avgas','ironOre','iron','bauxite','aluminum','cement','coal','scrapIron','machineTools','ammo','food','water','fuel'].forEach((k) => {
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
      out.intel = slimIntel(b.intel, (v) => v.everInspected || (v.detailLevel || 0) > 0);
      if (!out.intel) delete out.intel;
      // 陸上部隊は既定値（行軍なし・予備でない・抽象装備空）と長小数を削る（読込側は既定値前提で読む）
      if (Array.isArray(out.groundUnits)) out.groundUnits = out.groundUnits.map((u) => {
        if (!u || typeof u !== 'object') return u;
        const unitOut = { ...u };
        if (!unitOut.marching) delete unitOut.marching;
        if (!unitOut.reserve) delete unitOut.reserve;
        if (unitOut.abstractEquipment && !Object.keys(unitOut.abstractEquipment).length) delete unitOut.abstractEquipment;
        ['equipmentNeedProfile', 'equipmentCreditByCat'].forEach((k) => {
          if (unitOut[k] && typeof unitOut[k] === 'object') {
            unitOut[k] = Object.fromEntries(Object.entries(unitOut[k])
              .map(([cat, v]) => [cat, typeof v === 'number' ? Math.round(v * 10000) / 10000 : v]));
          }
        });
        return unitOut;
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
        ['mods', 'refits', 'fieldMods'].forEach((k) => { if (Array.isArray(shipOut[k]) && !shipOut[k].length) delete shipOut[k]; });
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
    const slimBySide = { ...(strategicState.stockpileBySide || {}) };
    delete slimBySide[strategicState.playerSide || 'JP']; // プレイヤー分は stockpile 本体と重複保存しない
    // saveFormatVersion 3: 外交は diplomacyPairs のみ保存し、旧ミラーは保存しない
    const outState = { ...strategicState };
    delete outState.diplomacy;
    delete outState.declaredWars;
    // 乱数の内部状態も保存する（ターン途中の即時解決＝委任戦闘・艦砲射撃・
    // 上陸等をセーブ＆ロードで引き直せないように。形式はv3のまま追加項目で、
    // 旧セーブには無いため読込側で補う。2026-12-20）
    if (global.SolomonRng?.getState) outState.rngState = global.SolomonRng.getState();
    else delete outState.rngState;
    return JSON.stringify({ ...outState, saveFormatVersion: 3, savedAt: new Date().toISOString(), bases: slimBases, fleets: slimFleets,
      stockpileBySide: slimBySide, ...(slimCatalog ? { intelCatalog: slimCatalog } : {}) });
  }

  function importStrategicSaveData(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.bases) || !Array.isArray(parsed.fleets) || !parsed.bases.length) {
      throw new Error('セーブデータの形式が正しくありません（拠点・艦隊データがありません）。');
    }
    // 破棄済みシナリオ（海戦テスト開始等）で始めた旧セーブは通常ロングとして扱う
    const knownScenarios = global.SolomonStrategicWorld?.STRATEGIC_SCENARIOS || [];
    if (parsed.scenarioId && knownScenarios.length && !knownScenarios.some((sc) => sc.id === parsed.scenarioId)) {
      parsed.scenarioId = 'long_1935_01_01';
      parsed.scenarioTitle = knownScenarios.find((sc) => sc.id === 'long_1935_01_01')?.title || parsed.scenarioTitle;
    }
    if (Number.isFinite(parsed.saveFormatVersion) && parsed.saveFormatVersion > 3) {
      parsed.saveLoadWarning = `セーブ形式 v${parsed.saveFormatVersion} は現行 v3 より新しいため、一部データが正しく読み込めない可能性があります。`;
      console.warn(parsed.saveLoadWarning);
    }
    // 廃止艦級（長鯨→迅鯨型等）の旧セーブ移行。区画再生成・台帳種付けより前に通す
    global.SolomonLogistics?.migrateRemovedShipClasses?.(parsed);
    // 重複・未知の拠点IDを除去してから補完する
    const knownBaseIds = new Set((global.SolomonStrategicWorld?.createStrategicBases?.(parsed.scenarioId || 'long_1935_01_01') || []).map((b) => b.id));
    if (knownBaseIds.size) {
      const seenBaseIds = new Set();
      parsed.bases = parsed.bases.filter((b) => b && knownBaseIds.has(b.id) && !seenBaseIds.has(b.id) && seenBaseIds.add(b.id));
    }
    // 担当陣営・艦隊・遭遇の異常値で読込やターン処理が例外死しないよう先に寄せる
    if (!(getLogi().ALL_FACTIONS || []).includes(parsed.playerSide)) parsed.playerSide = 'JP';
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
    // 飛行中編隊の機数も有限非負へ（異常値のまま帰還加算で在庫が膨らむのを防ぐ）
    (parsed.airFlights || []).forEach((fl) => {
      if (!fl.squadrons || typeof fl.squadrons !== 'object') fl.squadrons = {};
      Object.keys(fl.squadrons).forEach((k) => { fl.squadrons[k] = Math.max(0, Math.round(numOr(fl.squadrons[k], 0))); if (!fl.squadrons[k]) delete fl.squadrons[k]; });
    });
    parsed.eraYear = Math.max(1935, Math.min(1949, Math.round(numOr(parsed.eraYear, 1935))));
    global.SolomonShips?.setEraYear?.(parsed.eraYear);
    parsed.eraMonth = Math.max(1, Math.min(12, Math.round(numOr(parsed.eraMonth, 1))));
    parsed.currentTurn = Math.max(1, Math.min(4000, Math.round(numOr(parsed.currentTurn, 1))));
    parsed.strategicTurnDays = Math.max(1, Math.min(7, Math.round(numOr(parsed.strategicTurnDays, 3))));
    if (!Number.isFinite(parsed.rngSeed)) parsed.rngSeed = 20261216;
    // 天候第1段階: 旧セーブは既定seedで補完（形式v3不変・個体は保存しない）
    parsed.weatherSeed = global.SolomonWeather?.normalizeSeed?.(parsed.weatherSeed) ?? 20261223;
    if (!parsed.mapLayers || typeof parsed.mapLayers !== 'object' || Array.isArray(parsed.mapLayers)) parsed.mapLayers = {};
    if (!['normal', 'forecast', 'off'].includes(parsed.mapLayers.weatherMode)) parsed.mapLayers.weatherMode = 'normal';
    parsed.mapLayers.weatherAnim = parsed.mapLayers.weatherAnim !== false;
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
          e.lon = members.reduce((sum, f) => sum + (Number.isFinite(f.lon) ? f.lon : 0), 0) / members.length;
        }
        return true;
      });
    (parsed.fleets || []).forEach((f) => {
      if (!f || typeof f !== 'object') return;
      f.lat = Math.max(-90, Math.min(90, numOr(f.lat, 0)));
      f.lon = Math.max(-180, Math.min(180, numOr(f.lon, 0)));
      f.fuel = Math.max(0, numOr(f.fuel, 0));
      f.maxFuel = Math.max(0, numOr(f.maxFuel, f.fuel));
      f.ammoPct = Math.max(0, Math.min(100, numOr(f.ammoPct, 100)));
      f.waterPct = Math.max(0, Math.min(100, numOr(f.waterPct, 100)));
      if (!Array.isArray(f.ships)) f.ships = [];
      if (!Array.isArray(f.waypoints)) f.waypoints = [];
      if (f.cargoLoad && typeof f.cargoLoad === 'object') {
        Object.keys(f.cargoLoad).forEach((k) => { f.cargoLoad[k] = Math.max(0, numOr(f.cargoLoad[k], 0)); });
      }
      f.ships.forEach((sh) => {
        if (!sh || typeof sh !== 'object') return;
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
        ['mods', 'refits', 'fieldMods'].forEach((k) => { if (!Array.isArray(sh[k])) sh[k] = []; });
        if (!sh.airUnits || typeof sh.airUnits !== 'object') sh.airUnits = {};
        // 保存省略した既定値を再補完する（2026-12-23監査）
        ['landingCraftLost', 'listDeg', 'counterFloodCount'].forEach((k) => { if (typeof sh[k] !== 'number') sh[k] = 0; });
        sh.sunk = Boolean(sh.sunk);
        if (!sh.sunkReason) sh.sunkReason = null;
        if (!sh.equipment || typeof sh.equipment !== 'object') sh.equipment = { surfaceRadar: null, airRadar: null };
        Object.keys(sh.airUnits).forEach((k) => { sh.airUnits[k] = Math.max(0, Math.round(numOr(sh.airUnits[k], 0))); });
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
    migrateStrategicBasesTo12Resources(parsed);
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
          const RES_KEYS = new Set(['crudeOil','heavyOil','diesel','avgas','ironOre','scrapIron','iron','bauxite','aluminum','cement','coal','machineTools','ammo','food','water','materialEquivalent','manpower','skilled']);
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
          if (job.paidCost && typeof job.paidCost === 'object') Object.keys(job.paidCost).forEach((k) => {
            const RES_KEYS = new Set(['crudeOil','heavyOil','diesel','avgas','ironOre','scrapIron','iron','bauxite','aluminum','cement','coal','machineTools','ammo','food','water']);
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
    if (Number.isFinite(parsed.rngState)) global.SolomonRng?.setState?.(parsed.rngState);
    else global.SolomonRng?.setSeed?.((parsed.rngSeed + parsed.currentTurn * 7919) >>> 0);
    return parsed;
  }

  // 駐留部隊・航空隊の維持消費（1ターン=3日）。糧食・真水は兵員、航燃・弾薬は航空機数に比例
  function getBaseUpkeepConsumption(base) {
    // 維持は所有者・同盟国の駐留部隊のみ（敵部隊を行軍中含め所有者在庫で養わない）
    const manpower = (base?.groundUnits || [])
      .filter((u) => !u.marching && (u.owner === base.owner || getLogi().isAlliedFaction?.(u.owner, base.owner)))
      .reduce((a, u) => a + Math.max(0, Number.isFinite(u.manpower) ? u.manpower : 0), 0);
    const aircraft = Object.values(base?.airUnits || {}).reduce((a, c) => a + Math.max(0, Number.isFinite(c) ? c : 0), 0);
    const cityUse = Math.round(Math.max(0, Number.isFinite(base?.population) ? base.population : 0) * 0.15);
    return {
      food: Math.round(manpower / 500) + cityUse, water: Math.round(manpower / 500) + cityUse,
      ammo: Math.round(manpower / 2000 + aircraft * 0.4), avgas: Math.round(aircraft * 0.8)
    };
  }

  // 拠点の1ターン産業処理を共通シミュレーションする（収支表示と実処理の単一正本）。
  // 投影在庫に対して一次産出→精製→石炭・工作機械・維持消費の順に適用し、
  // 「実際に格納/消費される量」の内訳（breakdown）・適用後の在庫（projected）・
  // 施設稼働状態（industryStatus）・糧食不足（starved）を返す。拠点自体は変更しない。
  // 表示は breakdown を読むだけ、実処理は projected を適用するだけにし、
  // 単価・係数を変えても表示と実処理がずれないようにする。
  // 意図的に含めないもの: 民需工場の自動復旧（確率事象。UI注記あり）、
  // 在泊艦隊・輸送・工場生産の消費（作戦/生産消費。収支表示の注記どおり対象外）。
  function simulateBaseIndustry(base, factions = null) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const resTypes = logi.getAllResourceTypes ? logi.getAllResourceTypes() : [];
    const recipes = world?.REFINING_RECIPES || {};
    const breakdown = {}, projected = {};
    resTypes.forEach((r) => {
      breakdown[r.key] = { produced: 0, consumed: 0, net: 0 };
      projected[r.key] = Number.isFinite(base?.[r.key]) ? Math.max(0, base[r.key]) : 0;
    });
    const industryStatus = {};
    if (!base || base.owner === 'NEUTRAL') return { breakdown, projected, industryStatus, starved: false };

    const rawMul = global.SolomonTechTree?.industryProdMulOf?.(factions, base.owner);
    // 地上戦中は産業が半減する（占領直後の満額生産も戦闘継続中は抑える）
    const battleMul = base.groundBattle?.active ? 0.5 : 1;
    // 同盟国への要請の負担が積もると産出が細る（満州国は治安・産出へ跳ね返る。表示と実処理は同じ値）
    const allyBurdenMul = Number.isFinite(base.allyBurdenFactor) ? Math.max(0.82, Math.min(1, base.allyBurdenFactor)) : 1;
    const prodMul = (Number.isFinite(rawMul) ? Math.max(0, rawMul) : 1.0) * battleMul * allyBurdenMul;
    const ind = base.industry || {};
    const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
    const addProducedStored = (k, amount) => {
      if (!breakdown[k] || amount <= 0) return 0;
      const cap = Number.isFinite(maxS[k]) ? Math.max(0, maxS[k]) : 99999;
      const stored = Math.max(0, Math.min(Math.round(amount), cap - (projected[k] || 0)));
      projected[k] = (projected[k] || 0) + stored;
      breakdown[k].produced += stored;
      return stored;
    };
    const addConsumedActual = (k, amount) => {
      if (!breakdown[k] || amount <= 0) return 0;
      const used = Math.max(0, Math.min(Math.round(amount), projected[k] || 0));
      projected[k] = (projected[k] || 0) - used;
      breakdown[k].consumed += used;
      return used;
    };

    const primaryStored = {};
    if (base.prodPerTurn) {
      PRIMARY_PRODUCTION_KEYS.forEach((k) => {
        primaryStored[k] = addProducedStored(k, getEffectivePrimaryProd(base, k) * prodMul);
      });
      const innateCement = innateCementOf(base);
      if (innateCement > 0) addProducedStored('cement', innateCement * prodMul);
    }
    ['oilField', 'ironMine', 'bauxiteMine', 'coalMine'].forEach((fk) => {
      const lv = ind[fk] || 0;
      if (lv <= 0) return;
      const effLv = effectiveIndustryLv(base, fk);
      const resKey = world.INDUSTRIAL_FACILITY_TYPES?.[fk]?.resourceKey;
      const theoretical = resKey ? Math.round(getEffectivePrimaryProd(base, resKey) * prodMul) : 0;
      const capped = theoretical > (primaryStored[resKey] || 0);
      industryStatus[fk] = {
        activeLv: effLv, totalLv: lv, ratio: lv > 0 ? Number(((effLv / lv) * battleMul * allyBurdenMul).toFixed(2)) : 0,
        shortageKey: effLv <= 0 ? 'damage' : null,
        shortageLabel: effLv <= 0 ? '空襲損傷停止' : null, capped,
        outputText: effLv <= 0 ? '停止中'
          : resKey ? `${logi.getResourceLabel?.(resKey) || resKey}+${primaryStored[resKey] || 0}/T${capped ? '（備蓄上限）' : ''}` : ''
      };
    });

    const machineNeed = getMachineToolNeed(base);
    const machineFactor = machineToolFactorFor(projected.machineTools || 0, machineNeed);

    let coalBurn = 0;
    // 石炭予算: 製鉄と人造石油で同じ在庫を二重に数えない（残量に対して順に配分）
    let coalBudget = (projected.coal || 0) / Math.max(0.01, prodMul);
    Object.values(recipes).forEach((rec) => {
      const totalLv = ind[rec.facilityKey] || 0;
      if (totalLv <= 0) return;
      const effLv = effectiveIndustryLv(base, rec.facilityKey);
      if (effLv <= 0) {
        industryStatus[rec.facilityKey] = { activeLv: 0, totalLv, ratio: 0, shortageKey: 'damage', shortageLabel: '空襲損傷停止', outputText: '停止中' };
        return;
      }
      // 屑鉄の単価・代替量・効率下限はレシピが正本（製鉄所のみ）
      const isSteel = rec.facilityKey === 'steelWorks';
      const scrapPerLv = rec.scrapPerLv || 0;
      const scrapRatio = isSteel && scrapPerLv > 0
        ? Math.min(1, Math.max(0, projected.scrapIron || 0) / (scrapPerLv * effLv)) : 1;
      const scrapEffFloor = rec.scrapEffFloor ?? 0;
      const scrapEff = isSteel ? scrapEffFloor + (1 - scrapEffFloor) * scrapRatio : 1;
      let shortageKey = null, shortageLabel = null;
      if (isSteel && scrapRatio < 0.99) { shortageKey = 'scrapIron'; shortageLabel = '屑鉄不足'; }
      const coalNeedPerLv = rec.coalPerLv || 0;
      const coalRatio = coalNeedPerLv > 0
        ? Math.min(1, Math.max(0, coalBudget) / Math.max(1, coalNeedPerLv * effLv)) : 1;
      let inputRatio = 1.0;
      if (rec.inputKey && rec.inputPerLv > 0) {
        const perLvNeed = isSteel ? rec.inputPerLv - (rec.scrapSubstitutePerLv || 0) * scrapRatio : rec.inputPerLv;
        const needInput = Math.round(perLvNeed * effLv), availInput = projected[rec.inputKey] || 0;
        if (availInput <= 0) { // 原料切れ停止: 消費も生産もなし
          industryStatus[rec.facilityKey] = {
            activeLv: effLv, totalLv, ratio: 0, shortageKey: rec.inputKey,
            shortageLabel: `${logi.getResourceLabel?.(rec.inputKey) || rec.inputKey}不足`, outputText: '原料切れ停止'
          };
          return;
        }
        inputRatio = Math.min(1.0, availInput / Math.max(1, needInput));
        if (inputRatio < 0.99 && inputRatio <= scrapRatio) {
          shortageKey = rec.inputKey;
          shortageLabel = `${logi.getResourceLabel?.(rec.inputKey) || rec.inputKey}不足`;
        }
      }
      const machineMul = MACHINE_TOOL_FACTOR_FACILITIES.has(rec.facilityKey) ? machineFactor : 1;
      // 石炭不足・工作機械不足も不足として表示する（最も効いている要因を出す）
      const worst = Math.min(scrapRatio, inputRatio, coalRatio, machineMul);
      if (coalRatio < 0.99 && coalRatio <= worst + 1e-9) { shortageKey = 'coal'; shortageLabel = '石炭不足'; }
      else if (machineMul < 0.99 && machineMul <= worst + 1e-9) { shortageKey = 'machineTools'; shortageLabel = '工作機械不足'; }
      // 出力が備蓄上限で格納できない分は原料・石炭も消費しない（廃棄生産の防止）
      let scale = effLv * inputRatio * coalRatio * prodMul * scrapEff * machineMul;
      let capRatio = 1;
      Object.entries(rec.outputsPerLv || {}).forEach(([outKey, perLv]) => {
        const gain = perLv * scale;
        if (gain <= 0) return;
        const cap = Number.isFinite(maxS[outKey]) ? Math.max(0, maxS[outKey]) : 99999;
        capRatio = Math.min(capRatio, Math.max(0, cap - (projected[outKey] || 0)) / gain);
      });
      capRatio = Math.min(1, capRatio);
      if (rec.inputKey && rec.inputPerLv > 0) {
        const perLvNeed = isSteel ? rec.inputPerLv - (rec.scrapSubstitutePerLv || 0) * scrapRatio : rec.inputPerLv;
        addConsumedActual(rec.inputKey, Math.round(perLvNeed * effLv * inputRatio * coalRatio * capRatio));
        if (isSteel && scrapPerLv > 0) addConsumedActual('scrapIron', Math.round(scrapPerLv * effLv * scrapRatio * inputRatio * coalRatio * capRatio));
      }
      if (coalNeedPerLv > 0) {
        const burn = coalNeedPerLv * effLv * inputRatio * scrapEff * machineMul * coalRatio * capRatio;
        coalBurn += burn; coalBudget -= burn;
      }
      scale *= capRatio;
      const outParts = [];
      let capped = capRatio < 0.999;
      Object.entries(rec.outputsPerLv || {}).forEach(([outKey, perLv]) => {
        const gain = Math.round(perLv * scale);
        const stored = addProducedStored(outKey, gain);
        if (stored > 0) outParts.push(`${logi.getResourceLabel?.(outKey) || outKey}+${stored}`);
        if (gain > stored) capped = true;
      });
      if (capped) outParts.push('備蓄上限');
      industryStatus[rec.facilityKey] = {
        activeLv: effLv, totalLv, capped,
        ratio: Number(((effLv / totalLv) * inputRatio * scrapEff * coalRatio * machineMul * battleMul * allyBurdenMul).toFixed(2)),
        shortageKey, shortageLabel, outputText: outParts.join('・') || '稼働中'
      };
    });

    ['militaryFactory', 'civilianFactory'].forEach((fk) => {
      const lv = ind[fk] || 0;
      if (lv <= 0) return;
      const effLv = effectiveIndustryLv(base, fk);
      industryStatus[fk] = {
        activeLv: effLv, totalLv: lv, ratio: lv > 0 ? Number(((effLv / lv) * machineFactor * battleMul * allyBurdenMul).toFixed(2)) : 0,
        shortageKey: effLv <= 0 ? 'damage' : (machineFactor < 0.99 ? 'machineTools' : null),
        shortageLabel: effLv <= 0 ? '空襲損傷停止' : (machineFactor < 0.99 ? '工作機械不足' : null),
        outputText: effLv <= 0 ? '停止中'
          : (fk === 'militaryFactory' ? `生産枠${getFactoryMaxLines(base)}` : `建設枠${getFacilityConstructionSlots(base)}`) + `・工作機械効率${Math.round(machineFactor * 100)}%`
      };
    });

    addConsumedActual('coal', coalBurn * prodMul);
    addConsumedActual('machineTools', machineNeed);
    const upkeep = getBaseUpkeepConsumption(base);
    const starved = (upkeep.food || 0) > 0 && (projected.food || 0) < upkeep.food;
    Object.entries(upkeep).forEach(([k, v]) => addConsumedActual(k, v));
    Object.values(breakdown).forEach((row) => { row.net = row.produced - row.consumed; });
    return { breakdown, projected, industryStatus, starved };
  }

  // 拠点の1ターン資源収支（産出／消費／純増減）。実処理と同じシミュレーション結果を読む
  function getBaseResourceBreakdown(base, factions = null) {
    return simulateBaseIndustry(base, factions).breakdown;
  }

  function getBaseResourceNetDelta(base, factions = null) {
    const breakdown = getBaseResourceBreakdown(base, factions);
    const delta = {};
    Object.entries(breakdown).forEach(([k, row]) => { delta[k] = row.net; });
    return delta;
  }

  function getNationalLogisticsSummary(strategicState) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const side = strategicState?.playerSide || 'JP';
    const friendlyBases = (strategicState?.bases || []).filter((b) => isFriendly(b.owner, side));
    const resTypes = logi.getAllResourceTypes ? logi.getAllResourceTypes() : [];

    const totals = {}, netDelta = {};
    resTypes.forEach((r) => { totals[r.key] = 0; netDelta[r.key] = 0; });

    const shortageBases = [];
    friendlyBases.forEach((b) => {
      resTypes.forEach((r) => { totals[r.key] += Math.round(b[r.key] || 0); });
      const sim = simulateBaseIndustry(b, strategicState.factions);
      resTypes.forEach((r) => { netDelta[r.key] += sim.breakdown[r.key]?.net || 0; });

      const alerts = Object.entries(sim.industryStatus || {})
        .filter(([, st]) => Boolean(st?.shortageKey))
        .map(([fk, st]) => ({
          facilityKey: fk,
          facilityShort: world?.INDUSTRIAL_FACILITY_TYPES?.[fk]?.short || fk,
          shortageLabel: st.shortageLabel,
          ratio: st.ratio
        }));
      if (alerts.length) shortageBases.push({ baseId: b.id, baseShort: b.short, baseName: b.name, alerts });
    });

    return { baseCount: friendlyBases.length, totals, netDelta, shortageBases };
  }

  function processBaseIndustryAndRefining(strategicState) {
    const world = global.SolomonStrategicWorld;
    if (!strategicState || !world) return;
    (strategicState.bases || []).forEach((b) => {
      if (b.owner === 'NEUTRAL') return;
      // 産出・消費・稼働状態は表示と共通のシミュレーションで計算し、ここでは適用だけを行う
      const sim = simulateBaseIndustry(b, strategicState.factions);
      Object.entries(sim.projected).forEach(([k, v]) => { b[k] = v; });
      b.industryStatus = sim.industryStatus;

      const dmg = b.industryDamage || {};
      const civLv = effectiveIndustryLv(b, 'civilianFactory');
      if (civLv > 0 && (b.cement || 0) >= AUTO_REPAIR_CEMENT_COST) {
        const damagedKey = Object.keys(dmg).filter((fk) => (dmg[fk] || 0) > 0).sort((a, b2) => (dmg[b2] || 0) - (dmg[a] || 0))[0];
        if (damagedKey && rngRandom() < Math.min(0.85, 0.25 * civLv)) {
          dmg[damagedKey] = Math.max(0, dmg[damagedKey] - 1);
          b.cement = Math.max(0, b.cement - AUTO_REPAIR_CEMENT_COST);
        }
      }
      // 維持消費の糧食不足は組織率低下として表れる（消費自体はシミュレーション側）
      (b.groundUnits || []).forEach((u) => {
        u.orgPct = Math.max(30, Math.min(100, (u.orgPct ?? 100) + (sim.starved ? -3 : 1)));
      });
      syncBaseFuelTotal(b);
    });
  }

  // 在泊艦隊の維持消費（燃料・糧食・真水）。出港中は航行消費側で扱う
  function processFleetUpkeep(strategicState) {
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    (strategicState.fleets || []).forEach((f) => {
      if (!f.dockedBaseId) return;
      const b = baseMap.get(f.dockedBaseId);
      // 条約港停泊も維持費は停泊先備蓄から引く（最低限の補給と対。2026-12-23）
      if (!b || b.owner === 'NEUTRAL' || (!isFriendly(b.owner, f.owner) && b.accessOwner !== f.owner
        && !getLogi().canFleetTreatyDock?.(strategicState, f, b))) return;
      const ships = (f.ships || []).filter((sh) => !sh.sunk).length;
      if (!ships) return;
      b.heavyOil = Math.max(0, (b.heavyOil || 0) - ships);
      b.food = Math.max(0, (b.food || 0) - ships * 2);
      b.water = Math.max(0, (b.water || 0) - ships * 2);
      syncBaseFuelTotal(b);
    });
  }

  // 艦の所属国（技術・熟練工の判定基準）。同盟国港での改装でも艦の
  // 所属国の技術・熟練工で判定し、資材だけ拠点在庫から引く。
  function shipOwnerSide(ship, base, strategicState = null, options = {}) {
    if (options.ownerSide) return options.ownerSide;
    const fleet = (strategicState?.fleets || []).find((f) => (f.ships || []).includes(ship));
    if (fleet?.owner) return fleet.owner;
    return global.SolomonShips?.SHIP_CLASSES?.[ship?.classKey]?.owner || base?.owner;
  }

  const refitTechName = (techKey) => {
    const defs = global.SolomonTechTree?.TECH_TREE_DEFS || {};
    for (const rows of Object.values(defs)) {
      const hit = (rows || []).find((n) => n.key === techKey);
      if (hit) return hit.name;
    }
    return techKey;
  };

  // 改装の見積もり（表示と着工判定の単一化）。消費はしない。
  // ok=false でも費用・実工期・必須条件を返し、UIで理由と併せて表示できる。
  function quoteShipRefit(ship, presetKey, base, strategicState = null, options = {}) {
    const shipApi = global.SolomonShips;
    const fail = (reason, extra = {}) => ({ ...extra, ok: false, reason, presetKey });
    if (!ship || !base || !shipApi) return fail('艦艇または泊地データが見つかりません。');
    const sc = shipApi.SHIP_CLASSES[ship.classKey], preset = shipApi.REFIT_PRESETS[presetKey];
    if (!sc || !preset) return fail('改装の組み合わせが見つかりません。選び直してください。');
    const ownerSide = shipOwnerSide(ship, base, strategicState, options);
    const isMajor = Boolean(preset.convertMap);
    const isFieldMod = preset.kind === 'fieldMod';
    const pc = preset.cost || {};
    const cost = {
      iron: pc.iron ?? (isMajor ? 240 : isFieldMod ? 25 : 100),
      cement: pc.cement ?? (isMajor ? 160 : isFieldMod ? 25 : 80),
      ammo: pc.ammo ?? (isMajor ? 150 : isFieldMod ? 25 : 80),
      skilled: pc.skilled ?? (isMajor ? 900 : isFieldMod ? 60 : 350)
    };
    const arBonus = getDockedRepairShipBonus(strategicState, base);
    const rawDays = preset.days || (isMajor ? 180 : isFieldMod ? 6 : 18);
    // 工廠必須の大改装は工作艦の工期短縮を受けない（②③等は既存仕様どおり短縮）
    const days = Math.max(3, Math.round(rawDays / (preset.requiresDockyard ? 1 : arBonus.repairBonus)));
    const assistedByRepairShip = Boolean(arBonus.hasRepairShip && !preset.requiresDockyard);
    const reqTechs = preset.reqTech ? (Array.isArray(preset.reqTech) ? preset.reqTech : [preset.reqTech]) : [];
    const ownerReqTechs = reqTechs.filter((tk) => ownerSide === 'JP' ? tk.startsWith('jp_')
      : ownerSide === 'US' ? tk.startsWith('us_') : false);
    const effectText = shipApi.getRefitEffectText?.(presetKey, sc, shipApi.getShipAppliedMods(ship)) || null;
    const requirements = [];
    if (effectText) requirements.push(effectText);
    if (preset.minYear) requirements.push(`${preset.minYear}年以降`);
    if (ownerReqTechs.length) requirements.push(`技術「${ownerReqTechs.map(refitTechName).join('」または「')}」`);
    else if (reqTechs.length && !['JP', 'US'].includes(ownerSide)) {
      requirements.push(presetKey === 'asw_upgrade' ? '本土での対潜兵装増備'
        : presetKey === 'apd_transport' ? '本土での揚陸改装' : '本土での対空機銃増備');
    }
    // 艦級が変わる大改装（工期180日以上）は新造と同じ船台を占有する
    const occupiesShipyard = Boolean(global.SolomonHistorical?.refitOccupiesShipyard?.(presetKey));
    if (preset.requiresDockyard) requirements.push('港湾Lv4以上の造船工廠必須（工作艦では代替不可・工期短縮なし）');
    else if (occupiesShipyard) requirements.push('港湾Lv4以上の造船工廠必須（大改装のため船台を占有します）');
    else requirements.push(`港湾Lv${isFieldMod ? 2 : 4}以上${isFieldMod ? 'の前線泊地' : 'の軍港・工廠（または工作艦の随伴停泊）'}`);
    const targetKey = preset.convertMap?.[ship.classKey] || null;
    if ((preset.uniqueTarget || preset.cappedTarget) && targetKey) {
      const capTotal = global.SolomonStrategicWorld?.limitedCapOf?.('ship', targetKey)?.total || 1;
      requirements.push(`${shipApi.SHIP_CLASSES[targetKey]?.name || targetKey}は生涯${capTotal}隻まで`);
    }
    const quote = { ok: true, presetKey, label: preset.label, days, rawDays, cost,
      ownerSide, assistedByRepairShip, requirements, effectText, targetKey, occupiesShipyard };
    // 条約港停泊では修理・改装は認めない（停泊と最低限の補給のみ。2026-12-23）
    // 使用権港（進駐先）では修理・改装も認める（条約港の最低限扱いとは
    // 別。2026-12-23判断待ちで統一範囲を記録）
    if (getLogi().isTreatyPortBase?.(base) && ownerSide !== base.owner && base.accessOwner !== ownerSide && !isFriendly(base.owner, ownerSide)) {
      return fail(`${base.short}は条約港のため、停泊と最低限の補給だけが認められています。改装は自軍・同盟国の港へ入港して行ってください。`, quote);
    }
    if (ship.sunk) return fail('撃沈された艦艇は改装できません。', quote);
    if (ship.refitJob) return fail(`${ship.name}はすでに改装工事中です（残${ship.refitJob.daysLeft}日）。`, quote);
    if (ship.repairJob) return fail(`${ship.name}は現在修理ドックに入渠中です。`, quote);
    if (!(sc.refitOptions || []).includes(presetKey)) {
      return fail(`${ship.name}（${sc.name}）はこの改装に対応していません。`, quote);
    }
    if (shipApi.getShipAppliedMods(ship).includes(presetKey)) return fail('すでに施工済みの改装です。', quote);
    const eraYear = strategicState?.eraYear || 1935;
    if (preset.minYear && eraYear < preset.minYear) {
      return fail(`「${preset.label}」は${preset.minYear}年以降の改装です（現在${eraYear}年）。`, quote);
    }
    // 後期艦級は対空・対潜兵装が諸元へ焼き付け済みのため、同年代改装の二重計上を防ぐ
    if (['aa_1943', 'aa_1944', 'asw_upgrade'].includes(presetKey) && (sc.build?.minYear || 1935) >= (preset.minYear || 0)) {
      return fail(`${ship.name}（${sc.name}）は就役時から同水準の兵装を備えています。`, quote);
    }
    if (reqTechs.length) {
      const ownerState = strategicState?.factions?.[ownerSide];
      // 技術ツリーを持たない陣営（英蘭仏等）は年代到達で改装可能（本土改装の抽象化）
      const treeLess = !['JP', 'US'].includes(ownerSide);
      if (!treeLess && !reqTechs.some((tk) => (ownerState?.unlockedTechs || []).includes(tk))) {
        const shownTechs = ownerReqTechs.length ? ownerReqTechs : reqTechs;
        return fail(`「${preset.label}」に必要な技術「${shownTechs.map(refitTechName).join('」または「')}」が未開発です。`, quote);
      }
    }
    if (preset.requiresDockyard && (!base.isDockyard || (base.portLv || 0) < 4)) {
      return fail(`「${preset.label}」は港湾Lv4以上の造船工廠でのみ実施できます（工作艦では代替できません）。`, quote);
    }
    if (occupiesShipyard && strategicState) {
      if (!base.isDockyard || (base.portLv || 0) < 4) {
        return fail(`「${preset.label}」は大改装のため、港湾Lv4以上の造船工廠でのみ実施できます。`, quote);
      }
      const hist = global.SolomonHistorical;
      const slots = hist.shipyardSlots(base, sc.role);
      const used = hist.shipyardUse(strategicState, base, sc.role);
      if (used >= slots) {
        return fail(`${base.short}の${['BB', 'CV'].includes(sc.role) ? '大型' : '中小型'}船台（最大${slots}隻同時）が満杯です。新造艦・商船建造や他の大改装が終わるまで着工できません。`, quote);
      }
    }
    // 変換先に生涯上限（信濃型1隻・伊勢型航空戦艦／北上型重雷装2隻等）が
    // ある場合、新造・改装の二重出現を防ぐ。工事中の変換・建造キューも
    // 上限カウントに含まれる（countLimitedHoldings が cappedTarget も数える）。
    if ((preset.uniqueTarget || preset.cappedTarget) && targetKey && strategicState) {
      const room = global.SolomonStrategicWorld?.limitedCapRoom?.(strategicState, ownerSide, 'ship', targetKey);
      if (room != null && room < 1) {
        const targetName = shipApi.SHIP_CLASSES[targetKey]?.name || targetKey;
        const capTotal = global.SolomonStrategicWorld?.limitedCapOf?.('ship', targetKey)?.total || 1;
        return fail(`${targetName}は生涯${capTotal}隻までのため、この改装は実施できません（既存艦・建造中・改装工事中を含みます）。`, quote);
      }
    }
    const reqPortLv = isFieldMod ? 2 : 4;
    const effectivePortLv = Math.max(base.portLv || 0, arBonus.hasRepairShip ? 4 : 0);
    if (effectivePortLv < reqPortLv) {
      return fail(`この改装には港湾Lv${reqPortLv}以上の${isFieldMod ? '前線泊地' : '軍港・工廠（または工作艦の随伴停泊）'}が必要です。`, quote);
    }
    if (!options.waiveCost) {
      const hasIron = typeof base.iron === 'number';
      if ((hasIron && base.iron < cost.iron) || (base.cement || 0) < cost.cement || (base.ammo || 0) < cost.ammo) {
        return fail(`${base.short}の資材が不足しています（必要: ${hasIron ? `鉄鋼${cost.iron}・` : ''}セメント${cost.cement}・弾薬${cost.ammo}）。`, quote);
      }
      const skilledHave = strategicState?.historical?.mobilization?.[ownerSide]?.skilled;
      if (Number.isFinite(skilledHave) && skilledHave < cost.skilled) {
        return fail(`改装熟練工不足（必要${cost.skilled}・現在${Math.floor(skilledHave)}）。`, quote);
      }
    }
    return quote;
  }

  function startShipRefit(ship, presetKey, base, strategicState = null, options = {}) {
    const quote = quoteShipRefit(ship, presetKey, base, strategicState, options);
    if (!quote.ok) return { ok: false, reason: quote.reason };
    const { cost } = quote;
    const hasIron = typeof base.iron === 'number';
    if (!options.waiveCost && strategicState) {
      // 熟練工は艦の所属国から、資材は停泊拠点の在庫から引く
      const labor = global.SolomonHistorical?.consumeManpower?.(strategicState, quote.ownerSide,
        { skilled: cost.skilled });
      if (labor && !labor.ok) return { ok: false, reason: `改装熟練工不足（${labor.reason}）` };
    }
    if (!options.waiveCost) {
      if (hasIron) base.iron -= cost.iron;
      base.cement -= cost.cement; base.ammo -= cost.ammo;
    }
    const preset = global.SolomonShips.REFIT_PRESETS[presetKey];
    ship.refitJob = { presetKey, label: preset.label, kind: preset.kind || 'refit',
      daysLeft: quote.days, totalDays: quote.days, baseId: base.id,
      paidBy: quote.ownerSide,
      paidCost: options.waiveCost ? null : { ...(hasIron ? { iron: cost.iron } : {}), cement: cost.cement, ammo: cost.ammo },
      paidSkilled: options.waiveCost ? 0 : cost.skilled };
    return { ok: true, label: preset.label, days: quote.days, cost,
      assistedByRepairShip: quote.assistedByRepairShip };
  }
  function startShipRepair(ship, base, strategicState = null) {
    const shipApi = global.SolomonShips;
    if (!ship || !base || !shipApi) return { ok: false, reason: '艦艇または港湾が見つかりません。' };
    if (ship.sunk) return { ok: false, reason: '撃沈艦は修理できません。' };
    // 条約港停泊では修理は認めない（停泊と最低限の補給のみ。2026-12-23）
    const repairOwnerSide = shipOwnerSide(ship, base, strategicState);
    if (getLogi().isTreatyPortBase?.(base) && repairOwnerSide !== base.owner && base.accessOwner !== repairOwnerSide && !isFriendly(base.owner, repairOwnerSide)) {
      return { ok: false, reason: `${base.short}は条約港のため、停泊と最低限の補給だけが認められています。修理は自軍・同盟国の港へ入港して行ってください。` };
    }
    if (ship.repairJob || ship.refitJob) return { ok: false, reason: 'すでに入渠・工事中です。' };
    const st = shipApi.getShipEffectiveStats(ship);
    if (st.severity === 0 && (ship.landingCraftLost || 0) <= 0) return { ok: false, reason: `${ship.name}に修理が必要な損傷箇所はありません。` };

    const arBonus = getDockedRepairShipBonus(strategicState, base);
    if ((base.portLv || 0) < 2 && !arBonus.hasRepairShip) {
      return { ok: false, reason: '損傷修理には港湾Lv2以上の施設、または工作艦（明石・朝日）の泊地随伴が必要です。' };
    }

    const ironCost = Math.max(15, st.severity * 35), cementCost = Math.max(15, st.severity * 30), hasIron = typeof base.iron === 'number';
    if ((hasIron && base.iron < ironCost) || (base.cement || 0) < cementCost) {
      return { ok: false, reason: `修理資材が不足しています（${hasIron ? `鉄鋼${ironCost}・` : ''}セメント${cementCost}）。` };
    }
    const ownerSide = shipOwnerSide(ship, base, strategicState);
    if (strategicState) {
      const labor = global.SolomonHistorical?.consumeManpower?.(strategicState, ownerSide,
        { skilled: Math.max(40, Math.round(st.severity * 90)) });
      if (labor && !labor.ok) return { ok: false, reason: `修理熟練工不足（${labor.reason}）` };
    }
    if (hasIron) base.iron -= ironCost;
    base.cement -= cementCost;
    const days = Math.max(2, Math.round(Math.max(3, st.severity * 6) / arBonus.repairBonus));
    ship.repairJob = { daysLeft: days, totalDays: days, baseId: base.id, paidBy: ownerSide,
      paidCost: { ...(hasIron ? { iron: ironCost } : {}), cement: cementCost },
      paidSkilled: Math.max(40, Math.round(st.severity * 90)) };
    return { ok: true, days, assistedByRepairShip: arBonus.hasRepairShip };
  }

  function startShipConstruction(strategicState, base, classKey, customName = '', actorSide = null, options = {}) {
    // 同盟国資産方針: actorSide指定時は自国工廠のみ起工可（省略時は所有国AIの自国運用）
    if (actorSide && base && actorSide !== base.owner) return { ok: false, reason: `${base.short}は同盟国の工廠です。新造艦の起工は同盟国が担当します（自軍艦の入港・補給・修理は可能です）。` };
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    if (!strategicState || !base || !world || !shipApi) return { ok: false, reason: '造船この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    if (!base.isDockyard || (base.portLv || 0) < 4) return { ok: false, reason: `${base.short}には大型造船ドックがありません。` };
    if (base.groundBattle?.active || global.SolomonHistorical?.hostilePresentAt?.(strategicState, base, base.owner)) return { ok: false, reason: `${base.short}は地上戦闘中のため起工できません。` };

    const eraYear = strategicState.eraYear || 1942;
    // 艦艇カタログ共有は傀儡関係（満州国軍が日本艦級を建造）のみに限定し、同盟国の主力艦建造逆転を防ぐ
    const entry = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === classKey && (c.owner === base.owner || (c.owner === 'JP' && base.owner === 'MAN')));
    if (!entry) return { ok: false, reason: '該当艦級の建造設計図がありません。' };
    // 英国オフマップ化: 東洋造船所（シンガポール・香港・トリンコマリー・ボンベイ等）では
    // 小艦艇のみ建造可。主力艦・巡洋艦・駆逐艦・潜水艦は英国本土枠で建造し回航する。
    if (base.owner === 'UK' && !(global.SolomonStrategicAI?.isUkLocalShipClass?.(classKey))) {
      return { ok: false, reason: `${base.short}では哨戒艦・護衛艦・現地輸送艦など小艦艇のみ建造できます。Empire型標準貨物船・LCI（L）を含む主力艦等は英国本土枠で建造・供与され、船腹を使って東洋へ回航されます。` };
    }
    // 建造終了年・新規建造不可（2026-12-21）: 旧式艦と既存の固有艦・戦域到着艦を
    // 後年・再び起工できないようにする。建造中ジョブと既存艦の修理・改装は影響なし。
    // 改装専用艦級（2026-12-23 改装経路第1段階）は年代・技術より先に理由を示す。
    if (entry.noNewBuild) {
      return { ok: false, reason: entry.refitOnly
        ? `${shipApi.SHIP_CLASSES[classKey]?.name || classKey}は改装でのみ到達する艦級のため、新規建造はできません。改装前の艦級を建造・改装してください。`
        : `${shipApi.SHIP_CLASSES[classKey]?.name || classKey}は既存の固有艦のため、新規建造はできません。` };
    }
    if (eraYear < entry.minYear || (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear, base.owner))) {
      return { ok: false, reason: '年代または対応する技術・戦訓ツリーの設計研究が未完了のため起工できません。' };
    }
    if (Number.isFinite(entry.maxYear) && eraYear > entry.maxYear) {
      const successorName = entry.successorKey ? shipApi.SHIP_CLASSES[entry.successorKey]?.name : null;
      return { ok: false, reason: `${shipApi.SHIP_CLASSES[classKey]?.name || classKey}は${entry.maxYear}年で建造を終了しました。${successorName ? `後継の${successorName}を建造してください。` : 'より新しい艦級を建造してください。'}` };
    }

    // 河川艦艇の現地配備方式（2026-12-23）: kit/rail は建造時に配備先を
    // 選び（自軍・同盟河川港／組立港／平時の条約港）、組立日数・費用が
    // 上乗せされる。coastal は工廠就役が既定で現地組立も選択可。配備先
    // 候補が1つ以上あれば起工可（条約港含む）。local は新規建造不可。
    const riverQuote = shipApi.SHIP_CLASSES[classKey]?.riverine
      ? getLogi().riverDeployQuote?.(classKey) : null;
    let riverDeployBaseId = null;
    let riverDeployChoice = null;
    if (riverQuote) {
      if (riverQuote.mode === 'local') {
        return { ok: false, reason: `${shipApi.SHIP_CLASSES[classKey].name}は現地専用の河川艦艇のため、新規建造はできません。` };
      }
      const logi = getLogi();
      const candidates = logi.riverDeployCandidates?.(strategicState, base.owner, classKey, base) || [];
      const wantDeploy = riverQuote.requiresDeploy
        || options?.riverDeployMode === 'deploy' || Boolean(options?.riverDeployBaseId);
      if (wantDeploy) {
        const chosen = options?.riverDeployBaseId
          ? candidates.find((c) => c.baseId === options.riverDeployBaseId)
          : candidates[0];
        if (!chosen) {
          return { ok: false, reason: `${shipApi.SHIP_CLASSES[classKey].name}は${riverQuote.label}のため配備先が必要です。自軍・同盟の河川港か、平時の条約港（上海など）を確保してください。` };
        }
        // 配備先＝工廠そのものなら組立・回航は不要で増分を掛けない
        if (chosen.baseId !== base.id) riverDeployBaseId = chosen.baseId;
        riverDeployChoice = riverDeployBaseId ? 'deploy' : 'yard';
      } else if (!base.riverPort) {
        // 沿岸自力でも、河川港へ沿岸経路が無く配備先候補も無い工廠では
        // 完成後に座礁するため起工しない。
        const probe = { lat: base.lat, lon: base.lon, owner: base.owner,
          ships: [{ name: shipApi.SHIP_CLASSES[classKey].name, classKey }] };
        const reachable = (strategicState.bases || []).some((b) => b.riverPort && (b.portLv || 0) > 0
          && logi.canFleetDock?.(probe, b).ok && logi.planFleetRouteToBase?.(strategicState, probe, b).ok);
        if (!reachable) {
          // 工廠就役を選んでも完成時に無料で現地配備されないよう、
          // 回航できない工廠では配備先選択（増分あり）を必須にする。
          return { ok: false, reason: candidates.length
            ? `${shipApi.SHIP_CLASSES[classKey].name}は河川艦艇のため、${base.short}から河川港へ自力回航できません。配備先を選んで現地配備してください（組立・回航の日数と費用が上乗せされます）。`
            : `${shipApi.SHIP_CLASSES[classKey].name}は河川艦艇のため、${base.short}で完成しても河川港へ回航できません。河川に近い工廠で建造するか、配備先を確保してください。` };
        }
        riverDeployChoice = 'yard';
      } else {
        riverDeployChoice = 'yard';
      }
    }
    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    const historicalCheck=global.SolomonHistorical?.canStartShipConstruction?.(strategicState,base,classKey); if(historicalCheck&&!historicalCheck.ok)return historicalCheck;
    if (world.limitedCapRoom && world.limitedCapRoom(strategicState, base.owner, 'ship', classKey) <= 0) {
      const capTotal = world.limitedCapOf?.('ship', classKey)?.total;
      return { ok: false, reason: `建造上限（累計${capTotal ? `${capTotal}隻` : ''}）に達しているため起工できません。` };
    }

    const rcBase = entry.resourceCost || { iron: entry.cost?.cement || 200, heavyOil: entry.cost?.fuel || 150, ammo: entry.cost?.ammo || 100, cement: 100 };
    const rc = riverDeployBaseId && riverQuote
      ? Object.fromEntries(Object.entries(rcBase).map(([k, v]) => [k, Math.ceil((v || 0) * riverQuote.costMul)]))
      : rcBase;
    if ((base.iron || 0) < (rc.iron || 0) || (base.heavyOil || 0) < (rc.heavyOil || 0) || (base.ammo || 0) < (rc.ammo || 0) || (base.cement || 0) < (rc.cement || 0)) {
      return { ok: false, reason: `${base.short}の建造資材が不足しています（鉄鋼${rc.iron}・重油${rc.heavyOil}・弾薬${rc.ammo}・セメント${rc.cement}）。` };
    }

    // 特設輸送船・高速貨物船は徴用商船のため、船腹から1隻分を引き出す
    // （引かないと商船総量と個別艦で二重計上になる。2026-12-20）。
    const requisitionTonnage = global.SolomonHistorical?.requisitionedClassTonnage?.(classKey) || 0;
    const requisitionTankerTonnage = global.SolomonHistorical?.requisitionedTankerTonnage?.(classKey) || 0;
    if (requisitionTonnage > 0) {
      const cargoNow = strategicState.historical?.shipping?.[base.owner]?.cargo || 0;
      if (cargoNow < requisitionTonnage) {
        return { ok: false, reason: `徴用できる貨物船腹が不足しています（必要${requisitionTonnage.toLocaleString()}トン・現在${Math.round(cargoNow).toLocaleString()}トン）。商船を建造して船腹を増やしてください。` };
      }
    }
    if (requisitionTankerTonnage > 0) {
      const tankerNow = strategicState.historical?.shipping?.[base.owner]?.tanker || 0;
      if (tankerNow < requisitionTankerTonnage) {
        return { ok: false, reason: `徴用できるタンカー船腹が不足しています（必要${requisitionTankerTonnage.toLocaleString()}トン・現在${Math.round(tankerNow).toLocaleString()}トン）。タンカーを建造して船腹を増やしてください。` };
      }
    }
    const laborCheck = global.SolomonHistorical?.consumeShipConstruction?.(strategicState,base,classKey);
    if (requisitionTonnage > 0) {
      const drawn = global.SolomonHistorical.drawShippingTonnage(strategicState, base.owner, requisitionTonnage);
      if (!drawn.ok) return { ok: false, reason: drawn.reason };
    }
    if (requisitionTankerTonnage > 0) {
      const drawn = global.SolomonHistorical.drawShippingTonnage(strategicState, base.owner, requisitionTankerTonnage, 'tanker');
      if (!drawn.ok) return { ok: false, reason: drawn.reason };
    }
    base.iron -= rc.iron || 0; base.heavyOil -= rc.heavyOil || 0; base.ammo -= rc.ammo || 0; base.cement -= rc.cement || 0;
    syncBaseFuelTotal(base);

    const buildSpeedMul = strategicState.factions?.[base.owner]?.techBonuses?.buildSpeedMul || 1.0;
    const machineNeed = Math.round((rc.iron || 200) / 25);
    const paidMachineTools = Math.min(base.machineTools || 0, machineNeed);
    base.machineTools = Math.max(0, (base.machineTools || 0) - paidMachineTools);
    const shipRole = global.SolomonShips?.SHIP_CLASSES?.[classKey]?.role;
    const allocKind = ['DD','PB','DE','APD'].includes(shipRole) ? 'escort' : 'naval';
    const effectiveDays = Math.max(15, Math.round(entry.buildDays / (buildSpeedMul * getMachineToolFactor(base) * (global.SolomonHistorical?.productionMultiplier?.(strategicState,base.owner,allocKind)||1))))
      + (riverDeployBaseId && riverQuote ? riverQuote.extraDays : 0);
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    // 大和型の1・2番艦は「大和」「武蔵」と命名する（歴史改装判断が
    // 艦名で対象を探すため、自動命名のままだと判断に到達できない）。
    // 3番艦以降・同名艦が既にいる場合は従来命名。既存艦名は書き換えない。
    let pooledName = '';
    if (classKey === 'yamato_bb' && !(customName || '').trim()) {
      const usedNames = new Set();
      (strategicState.fleets || []).forEach((f) => (f.ships || []).forEach((sh) => {
        if (!sh.sunk && sh.name) usedNames.add(sh.name);
      }));
      (strategicState.buildQueue || []).forEach((q) => { if (q.shipName) usedNames.add(q.shipName); });
      pooledName = ['大和', '武蔵'].find((n) => !usedNames.has(n)) || '';
    }
    const shipName = (customName || '').trim() || pooledName || `${entry.defaultPrefix}${seq}号`;
    const job = { id: `build_${Date.now()}_${seq}`, baseId: base.id, baseShort: base.short, owner: base.owner, classKey, shipName, daysLeft: effectiveDays, totalDays: effectiveDays,
      paidCost: { iron: rc.iron || 0, heavyOil: rc.heavyOil || 0, ammo: rc.ammo || 0, cement: rc.cement || 0 },
      ...(requisitionTonnage > 0 ? { paidShippingTonnage: requisitionTonnage } : {}),
      ...(requisitionTankerTonnage > 0 ? { paidTankerTonnage: requisitionTankerTonnage } : {}),
      paidMachineTools, paidSkilled: laborCheck?.skilledNeed || 0,
      ...(riverQuote ? { riverDeployChoice } : {}),
      ...(riverDeployBaseId ? { riverDeployBaseId, riverDeployMode: riverQuote.mode,
        riverDeployExtraDays: riverQuote.extraDays, riverDeployCostMul: riverQuote.costMul } : {}) };
    strategicState.buildQueue.push(job);
    return { ok: true, job };
  }

  // 商船・タンカーの抽象生産: 造船所の中小型船台を占有し、鉄鋼・セメント・重油・
  // 工作機械・熟練工を消費する。完成時に船腹トン数へ加算される（個別艦にはならない）。
  // 軍艦建造と同じ buildQueue を使うため、船台と鉄鋼を実際に奪い合う。
  function startMerchantConstruction(strategicState, base, kind, actorSide = null) {
    if (actorSide && base && actorSide !== base.owner) return { ok: false, reason: `${base.short}は同盟国の工廠です。商船・タンカーの起工は同盟国が担当します。` };
    const hist = global.SolomonHistorical;
    if (!strategicState || !base || !hist?.abstractProductionSpec) return { ok: false, reason: '造船この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    if (!['merchantCargo', 'merchantTanker'].includes(kind)) return { ok: false, reason: '建造する船の種類を選んでください。' };
    if (!base.isDockyard || (base.portLv || 0) < 4) return { ok: false, reason: `${base.short}には大型造船ドックがありません。` };
    if (base.groundBattle?.active || global.SolomonHistorical?.hostilePresentAt?.(strategicState, base, base.owner)) {
      return { ok: false, reason: `${base.short}では地上戦・敵部隊同居のため商船を起工できません。` };
    }
    const owner = base.owner;
    const spec = hist.abstractProductionSpec(strategicState, owner, kind);
    if (!spec) return { ok: false, reason: 'この陣営には商船建造の基盤がありません。' };
    if (spec.current + spec.queued + spec.lotSize > spec.cap) {
      return { ok: false, reason: `${spec.label}は上限（${Math.round(spec.cap / 10000)}万トン）に達するため、これ以上発注できません（現在${Math.round(spec.current / 10000)}万トン・建造中${Math.round(spec.queued / 10000)}万トン）。` };
    }
    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    // 中小型船台の競合（軍艦・商船共通）。canStartShipConstruction の船台判定と同じ数え方。
    // 米国緊急造船期は西海岸新規ヤード（カイザー系等）の商船専用増設船台が加わる。
    // 増設船台のジョブは emergencyWay とし、軍艦側の船台判定では数えない。
    const slots = base.portLv >= 4 ? 4 : 0;
    const bonusWays = hist.usEmergencyWestCoastBonusWays?.(strategicState, base) || 0;
    const smallJobs = strategicState.buildQueue.filter((q) => q.baseId === base.id).filter((q) => { // 初期建造艦も船台を占有する
      const r = q.kind === 'merchantCargo' || q.kind === 'merchantTanker' ? 'TP'
        : (global.SolomonShips?.SHIP_CLASSES?.[q.classKey]?.role || 'DD');
      return !['BB', 'CV'].includes(r);
    });
    const used = smallJobs.filter((q) => !q.emergencyWay).length
      + (hist.refitShipyardUse?.(strategicState, base.id, false) || 0); // 大改装中の中小型艦も船台を占有する
    const emergencyUsed = smallJobs.filter((q) => q.emergencyWay).length;
    // 通常船台が空いていても拠点鉄鋼が無い場合は増設船台（鉄鋼は輸出枠在庫）を使う。
    // 西海岸拠点の鉄鋼は常時干上がっており、これが無いと増設船台が実経路で使われない。
    const useEmergencyWay = used >= slots
      || (owner === 'US' && bonusWays > 0 && emergencyUsed < bonusWays && (base.iron || 0) < spec.cost.iron);
    if (useEmergencyWay && emergencyUsed >= bonusWays) return { ok: false, reason: `${base.short}の中小型船台（最大${slots}隻同時${bonusWays ? `＋緊急造船増設船台${bonusWays}枠` : ''}）が満杯です。軍艦・商船建造との競合を避けるため起工できません。` };
    const rc = spec.cost;
    // 米国緊急造船の増設船台は東部製鉄の抽象として鉄鋼を輸出枠在庫から引く
    // （西海岸在庫は常時干上がっており、通常船台の商船建造は従来どおり拠点在庫）。
    const tradePools = useEmergencyWay && owner === 'US'
      ? global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.US : null;
    const ironPool = tradePools?.iron || null;
    const scrapPool = tradePools?.scrapIron || null;
    // 英国商船の鉄鋼は本土造船の抽象として東洋配分原資プールから引く（統合勘定）。
    // 東洋造船所の拠点鉄鋼と二重に引かず、東洋艦隊補充・同盟国供与と競合させる。
    const ukIron = owner === 'UK'
      ? global.SolomonStrategicAI?.ukOffmapMerchantIron?.(strategicState, rc.iron, true) : null;
    const ironAvail = ukIron ? (ukIron.ok ? rc.iron : ukIron.have)
      : ironPool ? (ironPool.stock || 0) + Math.floor((scrapPool?.stock || 0) / 2) : (base.iron || 0); // 屑鉄代替は2:1
    if (ironAvail < rc.iron || (base.cement || 0) < rc.cement || (base.heavyOil || 0) < rc.heavyOil) {
      return { ok: false, reason: ukIron && ironAvail < rc.iron
        ? `英国本土の東洋配分原資（鉄鋼）が不足しています（必要${rc.iron}・在庫${Math.floor(ironAvail)}）。商船建造は東洋艦隊補充と同じ鉄鋼勘定を使います。`
        : `${base.short}の建造資材が不足しています（鉄鋼${rc.iron}・セメント${rc.cement}・重油${rc.heavyOil}）。` };
    }
    if ((base.machineTools || 0) < spec.machineTools) {
      return { ok: false, reason: `${base.short}の工作機械が不足しています（必要${spec.machineTools}・在庫${Math.floor(base.machineTools || 0)}）。` };
    }
    const labor = hist.consumeManpower?.(strategicState, owner, { skilled: spec.skilled });
    if (labor && !labor.ok) return { ok: false, reason: `造船熟練工不足（${labor.reason}）` };
    // 取消返還を支払い元プールへ戻せるよう、鉄プール分・屑鉄プール分の内訳を記録する
    let paidIronPool = 0, paidScrapPool = 0;
    if (ukIron) {
      global.SolomonStrategicAI.ukOffmapMerchantIron(strategicState, rc.iron, false);
    } else if (ironPool) {
      paidIronPool = Math.min(ironPool.stock || 0, rc.iron);
      paidScrapPool = (rc.iron - paidIronPool) * 2; // 屑鉄2＝鉄鋼1
      ironPool.stock = Math.max(0, (ironPool.stock || 0) - paidIronPool);
      if (scrapPool) scrapPool.stock = Math.max(0, (scrapPool.stock || 0) - paidScrapPool);
    } else base.iron -= rc.iron;
    base.cement -= rc.cement; base.heavyOil -= rc.heavyOil;
    syncBaseFuelTotal(base);
    base.machineTools = Math.max(0, (base.machineTools || 0) - spec.machineTools);
    const buildSpeedMul = strategicState.factions?.[owner]?.techBonuses?.buildSpeedMul || 1.0;
    const effectiveDays = Math.max(30, Math.round(spec.days
      / (buildSpeedMul * getMachineToolFactor(base) * (hist.productionMultiplier?.(strategicState, owner, 'merchant') || 1))));
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    const job = {
      id: `merchant_${Date.now()}_${seq}`, kind, baseId: base.id, baseShort: base.short, owner,
      shipName: `${spec.label} ${Math.round(spec.lotSize / 10000 * 10) / 10}万トン`,
      tonnage: spec.lotSize, daysLeft: effectiveDays, totalDays: effectiveDays,
      ...(useEmergencyWay ? { emergencyWay: true } : {}),
      ...(ironPool ? { paidIronPool, paidScrapPool } : {}),
      ...(ukIron ? { paidUkOffmapIron: rc.iron } : {}),
      paidCost: { ...rc }, paidMachineTools: spec.machineTools, paidSkilled: spec.skilled
    };
    strategicState.buildQueue.push(job);
    return { ok: true, job, spec };
  }

  // 国別徴用輸送船への転換（2026-12-20）: 抽象船腹（貨物）から
  // その国の1隻分を引き出し、港湾Lv2以上で艤装工事を経て輸送船として
  // 就役する。造船工廠・船台は不要（商船の改装であり新造ではない）。
  // 輸送船を建造できない陣営でも船腹さえあれば輸送船を確保できる。
  // 代償は船腹そのもの（貿易・前線補給に回る分が細る）＋小額の資材・熟練工。
  // 史実艦名プール（2026-12-20 英国客船が初適用）: 就役した名は
  // usedShipNames 台帳へ記録し、沈没・除籍後も再使用しない。艤装取消
  // （未就役）の名は台帳に入らないため、再び使える。
  function ensureUsedShipNames(strategicState) {
    if (!strategicState || typeof strategicState !== 'object') return {};
    if (!strategicState.usedShipNames || typeof strategicState.usedShipNames !== 'object'
      || Array.isArray(strategicState.usedShipNames)) strategicState.usedShipNames = {};
    const ledger = strategicState.usedShipNames;
    // 台帳欠落の旧セーブ種付け: プールを持つ徴用艦級の現存・沈没艦名を拾う
    const hist = global.SolomonHistorical;
    const poolSpecs = (getLogi().ALL_FACTIONS || [])
      .flatMap((side) => hist?.requisitionedTransportSpecs?.(side) || [])
      .filter((spec) => Array.isArray(spec.namePool) && spec.namePool.length);
    // 異常セーブで台帳が膨らまないよう、実在プールの艦級・艦名だけ残す
    const poolByKey = new Map(poolSpecs.map((spec) => [spec.classKey, spec.namePool]));
    Object.keys(ledger).forEach((k) => {
      const pool = poolByKey.get(k);
      if (!pool) { delete ledger[k]; return; }
      ledger[k] = Array.isArray(ledger[k])
        ? pool.filter((n) => ledger[k].includes(n))
        : [];
      if (!ledger[k].length) delete ledger[k];
    });
    poolSpecs.forEach((spec) => {
      const used = new Set(ledger[spec.classKey] || []);
      const note = (classKey, name) => {
        if (classKey === spec.classKey && spec.namePool.includes(name)) used.add(name);
      };
      (strategicState.fleets || []).forEach((f) => (f.ships || []).forEach((sh) => note(sh.classKey, sh.name)));
      (strategicState.sunkShipRecords || []).forEach((r) => note(r?.ship?.classKey, r?.ship?.name));
      if (used.size) ledger[spec.classKey] = spec.namePool.filter((n) => used.has(n));
    });
    return ledger;
  }
  function nextPooledShipName(strategicState, spec) {
    if (!spec?.namePool?.length) return null;
    const used = new Set(ensureUsedShipNames(strategicState)[spec.classKey] || []);
    (strategicState.fleets || []).forEach((f) => (f.ships || []).forEach((sh) => { if (sh.name) used.add(sh.name); }));
    (strategicState.buildQueue || []).forEach((q) => { if (q.shipName) used.add(q.shipName); });
    (strategicState.sunkShipRecords || []).forEach((r) => { if (r?.ship?.name) used.add(r.ship.name); });
    return spec.namePool.find((n) => !used.has(n)) || null;
  }
  function commitUsedShipName(strategicState, classKey, name) {
    const spec = global.SolomonHistorical?.requisitionedTransportSpecs?.(
      global.SolomonShips?.SHIP_CLASSES?.[classKey]?.owner || '')
      ?.find((x) => x.classKey === classKey);
    if (!spec?.namePool?.includes(name)) return;
    const ledger = ensureUsedShipNames(strategicState);
    ledger[classKey] = spec.namePool.filter((n) => n === name || (ledger[classKey] || []).includes(n));
  }

  function requisitionedTransportQuote(strategicState, base, actorSide = null, classKey = null) {
    const hist = global.SolomonHistorical;
    const spec = hist?.requisitionedTransportSpec?.(base?.owner, classKey);
    if (!strategicState || !base || !spec) return { ok: false, reason: 'この港では商船を徴用できません。自軍の港湾Lv2以上の港を選んでください。', spec: null, cargo: 0, queued: 0, crewNeed: 0 };
    hist.ensureHistoricalSystems?.(strategicState);
    const owner = base.owner;
    const cargo = strategicState.historical?.shipping?.[owner]?.cargo || 0;
    const queued = (strategicState.buildQueue || []).filter((q) => q.kind === 'requisition' && q.baseId === base.id).length;
    const blockers = [];
    if (spec.minYear && (strategicState.eraYear || 1935) < spec.minYear) {
      blockers.push(`${spec.name}は${spec.minYear}年以降に徴用できます（開戦前の平時に大型客船は徴用されません）。`);
    }
    if (spec.lifetimeCap) {
      const room = global.SolomonStrategicWorld?.limitedCapRoom?.(strategicState, owner, 'ship', spec.classKey);
      if (room !== undefined && room <= 0) {
        blockers.push(`${spec.name}は生涯上限${spec.lifetimeCap}隻に達しています（徴用できる大型客船は残っていません）。`);
      }
    }
    const pooledName = spec.namePool ? nextPooledShipName(strategicState, spec) : null;
    if (spec.namePool && !pooledName) {
      blockers.push(`${spec.name}として徴用できる大型客船は残っていません（沈んだ船の名は再使用できません）。`);
    }
    if (actorSide && actorSide !== owner) blockers.push(`${base.short}は同盟国の港です。商船の徴用は同盟国が担当します。`);
    if (base.isPort === false || base.riverPort || (base.portLv || 0) < 2) blockers.push(`${base.short}では徴用できません。港湾Lv2以上の港が必要です。`);
    if (base.groundBattle?.active || hist.hostilePresentAt?.(strategicState, base, owner)) blockers.push(`${base.short}は地上戦闘中のため徴用できません。`);
    if (queued >= 2) blockers.push(`${base.short}では同時に2隻までしか艤装できません。進行中の艤装が終わるまで待ってください。`);
    if (cargo < spec.tonnage) blockers.push(`徴用できる貨物船腹が不足しています（必要${spec.tonnage.toLocaleString()}トン・現在${Math.round(cargo).toLocaleString()}トン）。商船を建造して船腹を増やしてください。`);
    if ((base.iron || 0) < spec.cost.iron || (base.cement || 0) < spec.cost.cement || (base.ammo || 0) < spec.cost.ammo) {
      blockers.push(`${base.short}の艤装資材が不足しています（鉄鋼${spec.cost.iron}・セメント${spec.cost.cement}・弾薬${spec.cost.ammo}）。`);
    }
    const mob = strategicState.historical?.mobilization?.[owner];
    if ((mob?.skilled || 0) < spec.skilled) blockers.push(`艤装の熟練工が不足しています（必要${spec.skilled}名・現在${Math.round(mob?.skilled || 0)}名）。`);
    // 乗員は艦艇乗員の総数管理に乗る（就役後に需要として数えられる）。
    const crewNeed = hist.shipCrewNeed?.(spec.classKey) || 160;
    const queuedCrew = (strategicState.buildQueue || []).filter((q) => q.owner === owner && q.classKey)
      .reduce((a, q) => a + (hist.shipCrewNeed?.(q.classKey) || 0), 0)
      + (owner === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship' && q.classKey)
        .reduce((a, q) => a + (hist.shipCrewNeed?.(q.classKey) || 0), 0) : 0);
    const crewDemand = (hist.embarkedCrewDemand?.(strategicState, owner) || 0) + queuedCrew;
    if ((mob?.navalCrew || 0) < (crewDemand + crewNeed) * 0.92) {
      blockers.push(`艦艇乗員が不足しています（訓練済み${Math.round(mob?.navalCrew || 0)}名／既存・工事中需要${crewDemand}名＋新規${crewNeed}名）。乗員養成が進むまで徴用できません。`);
    }
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, spec, cargo, queued, crewNeed, pooledName };
  }

  function startRequisitionedTransport(strategicState, base, actorSide = null, classKey = null) {
    const hist = global.SolomonHistorical;
    const quote = requisitionedTransportQuote(strategicState, base, actorSide, classKey);
    if (!quote.ok) return { ok: false, reason: quote.reason, quote };
    const spec = quote.spec, owner = base.owner;
    const labor = hist.consumeManpower?.(strategicState, owner, { skilled: spec.skilled });
    if (labor && !labor.ok) return { ok: false, reason: `艤装の熟練工不足（${labor.reason}）`, quote };
    const drawn = hist.drawShippingTonnage(strategicState, owner, spec.tonnage);
    if (!drawn.ok) {
      hist.refundManpower?.(strategicState, owner, { skilled: spec.skilled });
      return { ok: false, reason: drawn.reason, quote };
    }
    base.iron -= spec.cost.iron; base.cement -= spec.cost.cement; base.ammo -= spec.cost.ammo;
    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    const job = {
      id: `requisition_${Date.now()}_${seq}`, kind: 'requisition', baseId: base.id, baseShort: base.short,
      owner, classKey: spec.classKey, shipName: quote.pooledName || `${spec.name}${seq}号`,
      daysLeft: spec.days, totalDays: spec.days,
      paidShippingTonnage: spec.tonnage, paidCost: { ...spec.cost }, paidSkilled: spec.skilled
    };
    strategicState.buildQueue.push(job);
    return { ok: true, job, quote };
  }

  // 徴用艤装の取消: 船は商船へ戻るため船腹は全額返還し、資材・熟練工は
  // 進捗で逓減する返還率で戻す。
  function cancelRequisitionedTransport(strategicState, jobId, actorSide = null) {
    const hist = global.SolomonHistorical;
    const idx = (strategicState?.buildQueue || []).findIndex((q) => q.id === jobId && q.kind === 'requisition');
    if (idx < 0) return { ok: false, reason: '取消できる徴用艤装が見つかりません。' };
    const job = strategicState.buildQueue[idx];
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    const owner = job.owner || base?.owner || null;
    if (actorSide && actorSide !== owner) return { ok: false, reason: '同盟国の徴用艤装は取り消せません（同盟国が担当します）。' };
    if (actorSide && base && owner && base.owner !== owner) return { ok: false, reason: '港を喪失しているため取消はできません（中断として処理されます）。' };
    const { progress, resRate, laborRate } = cancelRefundRates(job);
    const refunded = base && owner && isFriendly(base.owner, owner)
      ? refundPaidCost(base, job.paidCost, resRate) : {};
    const skilled = Math.floor((job.paidSkilled || 0) * laborRate);
    if (skilled > 0 && owner) hist?.refundManpower?.(strategicState, owner, { skilled });
    const tonnageBack = owner ? (hist?.refundShippingTonnage?.(strategicState, owner, job.paidShippingTonnage || 0) || 0) : 0;
    strategicState.buildQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded, refundedSkilled: skilled, tonnageBack,
      summary: `${job.shipName}の徴用艤装を取消しました（進捗${Math.round(progress * 100)}%・船腹${tonnageBack.toLocaleString()}トンは商船へ返還、資材約${Math.round(resRate * 100)}%返還）。` };
  }

  // 商船抽象生産の取消: 進捗で逓減する返還率で資材・工作機械・熟練工を戻す
  function cancelMerchantConstruction(strategicState, jobId, actorSide = null) {
    const hist = global.SolomonHistorical;
    const idx = (strategicState?.buildQueue || []).findIndex((q) => q.id === jobId
      && ['merchantCargo', 'merchantTanker'].includes(q.kind));
    if (idx < 0) return { ok: false, reason: '取消できる商船建造が見つかりません。' };
    const job = strategicState.buildQueue[idx];
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    // job.owner 欠落（旧ジョブ）でも拠点所有者で判定し、他国ジョブを取消できないようにする
    const owner = job.owner || base?.owner || null;
    if (actorSide && (!owner || actorSide !== owner)) return { ok: false, reason: '同盟国の商船建造は取り消せません（同盟国が担当します）。' };
    if (actorSide && base && owner && base.owner !== owner) return { ok: false, reason: '工廠を喪失しているため建造取消はできません（建造中断として処理されます）。' };
    const progress = Math.max(0, Math.min(1, 1 - (job.daysLeft || 0) / Math.max(1, job.totalDays || 1)));
    const resRate = 0.9 - 0.5 * progress, laborRate = 0.9 - 0.4 * progress;
    const refunded = {};
    // 支払い内訳（鉄プール分・屑鉄プール分）が記録されていれば支払い元プールへ戻す。
    // 内訳の無い旧ジョブは従来どおり（増設船台分は鉄プールへ一括返還）。
    const breakdown = (job.paidPoolBreakdown && typeof job.paidPoolBreakdown === 'object') ? job.paidPoolBreakdown
      : (job.poolPayment && typeof job.poolPayment === 'object') ? job.poolPayment
      : (job.paidPoolCost && typeof job.paidPoolCost === 'object') ? job.paidPoolCost
      : (job.paymentBreakdown && typeof job.paymentBreakdown === 'object') ? job.paymentBreakdown : null;
    const finiteOrNull = (v) => (Number.isFinite(v) ? Math.max(0, v) : null);
    const paidIronPool = finiteOrNull(job.paidIronPool ?? job.ironPoolPaid ?? job.paidFromIronPool
      ?? breakdown?.iron ?? breakdown?.ironPool);
    const paidScrapPool = finiteOrNull(job.paidScrapPool ?? job.scrapPoolPaid ?? job.paidFromScrapPool
      ?? breakdown?.scrapIron ?? breakdown?.scrap ?? breakdown?.scrapPool);
    const hasPoolBreakdown = paidIronPool !== null || paidScrapPool !== null;
    if (base && owner && isFriendly(base.owner, owner)) {
      Object.entries(job.paidCost || {}).forEach(([k, v]) => {
        const amt = Math.floor((Number.isFinite(v) ? v : 0) * resRate);
        if (amt <= 0) return;
        if (k === 'iron' && hasPoolBreakdown) {
          const pools = global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.[owner];
          const ironPaid = paidIronPool || 0, scrapPaid = paidScrapPool || 0;
          const paidTotal = ironPaid + scrapPaid / 2; // 鉄鋼換算（屑鉄2＝鉄鋼1）
          if (pools && paidTotal > 0) {
            const scrapRefund = Math.min(scrapPaid, Math.round(amt * scrapPaid / paidTotal));
            const ironRefund = Math.min(ironPaid, Math.max(0, Math.round(amt - scrapRefund / 2)));
            if (ironRefund > 0 && pools.iron) pools.iron.stock = Math.min(pools.iron.cap || Infinity, (pools.iron.stock || 0) + ironRefund);
            if (scrapRefund > 0 && pools.scrapIron) pools.scrapIron.stock = Math.min(pools.scrapIron.cap || Infinity, (pools.scrapIron.stock || 0) + scrapRefund);
            // プールが無い分は拠点へ戻して消滅させない
            const toBase = amt - (pools.iron ? ironRefund : 0) - (pools.scrapIron ? scrapRefund : 0);
            if (toBase > 0) addToBaseMax(base, 'iron', toBase);
            refunded.iron = (refunded.iron || 0) + amt - scrapRefund;
            if (scrapRefund > 0) refunded.scrapIron = (refunded.scrapIron || 0) + scrapRefund;
            return;
          }
        }
        // 英国商船の鉄鋼は東洋配分原資プールへ戻す（支払い勘定と一致させる）
        if (k === 'iron' && job.paidUkOffmapIron && owner === 'UK') {
          const o = global.SolomonStrategicAI?.ensureUkOffmap?.(strategicState);
          const cap = global.SolomonStrategicAI?.UK_OFFMAP?.stockCap?.iron || Infinity;
          if (o) o.stock.iron = Math.min(cap, (o.stock.iron || 0) + amt);
          else addToBaseMax(base, 'iron', amt);
          refunded.iron = (refunded.iron || 0) + amt;
          return;
        }
        // 増設船台の鉄鋼は輸出枠在庫へ戻す（支払い勘定と一致させる）
        const pool = k === 'iron' && job.emergencyWay && owner === 'US'
          ? global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.US?.iron : null;
        if (pool) pool.stock = Math.min(pool.cap || Infinity, (pool.stock || 0) + amt);
        else addToBaseMax(base, k, amt);
        refunded[k] = (refunded[k] || 0) + amt;
      });
      const mt = Math.floor((job.paidMachineTools || 0) * resRate);
      if (mt > 0) { addToBaseMax(base, 'machineTools', mt); refunded.machineTools = mt; }
      syncBaseFuelTotal(base);
    }
    const skilled = Math.floor((job.paidSkilled || 0) * laborRate);
    if (skilled > 0 && owner) hist?.refundManpower?.(strategicState, owner, { skilled });
    strategicState.buildQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded, refundedSkilled: skilled,
      summary: `${job.shipName}の建造を取消しました（進捗${Math.round(progress * 100)}%・資材約${Math.round(resRate * 100)}%返還）。` };
  }

  function advanceQueueItems(queue, days, speedFactorOf = null) {
    if (!Array.isArray(queue) || !queue.length) return [[], []];
    const done = [], active = [];
    const safeDays = Number.isFinite(days) ? Math.max(0, days) : 0;
    queue.forEach((job) => {
      if (!Number.isFinite(job.daysLeft)) job.daysLeft = Number.isFinite(job.totalDays) ? Math.max(0, job.totalDays) : 0;
      const speed = speedFactorOf ? Math.max(0.5, Math.min(2, speedFactorOf(job) || 1)) : 1;
      job.daysLeft = Math.max(0, job.daysLeft - safeDays * speed);
      (job.daysLeft === 0 ? done : active).push(job);
    });
    return [done, active];
  }

  // 天候第3段階: 暴風域中心付近の損傷・事故。判定は艦隊・ターン・個体から
  // 決定的に導き本体乱数を消費しない（セーブ＆ロードで引き直せない）。
  // 沈没は入れず区画HPに下限を残し、火災・浸水も起こさない。
  function weatherHash01(key) {
    let h = 2166136261 >>> 0;
    const str = String(key);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function applyStormDamage(f, strategicState, logs, playerSide, worstHazard, hazardExposure, stormLabel, stormId) {
    if (!(worstHazard >= 0.3) || !(hazardExposure > 0)) return;
    const shipApi = global.SolomonShips;
    const severity = Math.min(1, hazardExposure / 18) * worstHazard;
    const turn = strategicState?.currentTurn ?? 0;
    const damaged = [];
    let aircraftLost = 0;
    (f.ships || []).forEach((sh, shipIdx) => {
      if (!sh || sh.sunk) return;
      const role = shipApi?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD';
      const sizeK = ['DD', 'DE', 'PB', 'TP', 'APD'].includes(role) ? 1
        : ['CL', 'CA', 'AMC', 'AO', 'AF', 'LSV', 'CVE', 'CS', 'AV', 'AS', 'AR'].includes(role) ? 0.7
        : role === 'CVL' ? 0.6
        : role === 'SS' ? 0.8 : 0.45;
      const shipKey = `${sh.name}|${sh.classKey}|${shipIdx}`;
      const roll = weatherHash01(`storm-dmg|${f.id}|${turn}|${stormId || ''}|${shipKey}`);
      if (roll >= Math.min(0.8, severity * sizeK)) return;
      if (!Array.isArray(sh.parts) || !sh.parts.length) {
        if (shipApi?.createShipParts) sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
        else return;
      }
      // 上部構造・船体・推進系を中心に1〜3区画。HP下限45で沈没級にしない
      const candidates = sh.parts.filter((pt) => ['bridge', 'secGun', 'hangar', 'hull', 'propulsion', 'steering', 'comms'].includes(pt.type) && (pt.hp ?? 100) > 45);
      // 既損傷艦でも荒天損傷だけで沈没閾値を跨がないよう総ダメージを制限する
      const buoyancy = shipApi?.SHIP_CLASSES?.[sh.classKey]?.buoyancy || 35;
      const sinkThr = buoyancy <= 30 ? 60 : buoyancy <= 55 ? 48 : 38;
      const avgHp = sh.parts.reduce((a, pt) => a + (pt.hp ?? 100), 0) / Math.max(1, sh.parts.length);
      let dmgBudget = Math.max(0, Math.floor((avgHp - (sinkThr + 2)) * sh.parts.length));
      const hits = 1 + Math.floor(weatherHash01(`storm-hits|${f.id}|${turn}|${stormId || ''}|${shipKey}`) * (severity > 0.6 ? 3 : 2));
      let totalDmg = 0;
      for (let i = 0; i < hits; i++) {
        const pt = candidates[Math.floor(weatherHash01(`storm-part|${f.id}|${turn}|${stormId || ''}|${shipKey}|${i}`) * candidates.length)];
        const amt = Math.round((4 + severity * 14) * (0.7 + weatherHash01(`storm-amt|${f.id}|${turn}|${stormId || ''}|${shipKey}|${i}`) * 0.6));
        const before = pt.hp ?? 100;
        pt.hp = Math.max(45, before - Math.min(amt, dmgBudget));
        dmgBudget -= Math.max(0, before - pt.hp);
        totalDmg += Math.max(0, before - pt.hp);
      }
      if (totalDmg > 0) {
        shipApi?.recordShipDamage?.(sh, 'other', hits, totalDmg);
        damaged.push(sh.name);
      }
      // 空母・水上機母艦は甲板・格納の航空機損耗（最大でも搭載の約1割）
      if (sh.airUnits && typeof sh.airUnits === 'object' && severity > 0.45) {
        Object.keys(sh.airUnits).forEach((ak) => {
          const cnt = Math.max(0, sh.airUnits[ak] || 0);
          if (!cnt) return;
          const lost = Math.min(Math.ceil(cnt * 0.12), Math.floor(cnt * severity * 0.2
            * weatherHash01(`storm-air|${f.id}|${turn}|${stormId || ''}|${shipKey}|${ak}`)));
          if (lost > 0) { sh.airUnits[ak] = cnt - lost; aircraftLost += lost; }
        });
      }
    });
    if ((damaged.length || aircraftLost) && isFriendly(f.owner, playerSide)) {
      logs.push(`【荒天損傷】${f.short}は${stormLabel || '台風'}の暴風域中心付近を航行し、${damaged.length ? `${damaged.slice(0, 4).join('・')}${damaged.length > 4 ? `ほか${damaged.length - 4}隻` : ''}に損傷` : '艦艇損傷なし'}${aircraftLost ? `、艦載機${aircraftLost}機を損耗` : ''}しました（荒天だけで沈没はしません。修理が必要です）。`);
    }
  }

  function processFleetOpenSeaMovement(f, strategicState, logs, playerSide) {
    const logi = getLogi();
    const moveSpec = logi.getFleetMovementSpec(f, strategicState.factions?.[f.owner]);
    const speedKt = Math.max(0, moveSpec.speedKt || 0);
    if (speedKt <= 0) { applyStationaryStormDamage(f, strategicState, logs, playerSide); return; }

    const fuelPerHour = Math.max(1, (moveSpec.fuelPerHour || 8) * 0.35);
    const oilerInfo = logi.getFleetAvailableOilerFuel ? logi.getFleetAvailableOilerFuel(f) : { total: 0 };
    // 同艦隊内の油槽船・積載燃料も荒天移送の対象（中止域では使えない）
    const wxStart = (f.type === 'SS' && f.subDepth !== 'surface') ? null
      : global.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
    const transferMul0 = wxStart?.transferMul ?? 1;
    const usableOiler = transferMul0 < 0.55 ? 0 : Math.floor((oilerInfo.total || 0) * transferMul0);
    const totalUsableFuel = (f.fuel || 0) + usableOiler;

    if (totalUsableFuel <= 0) {
      if (f.owner === playerSide && !f.outOfFuelWarned) {
        f.outOfFuelWarned = true;
        logs.push(`【燃料枯渇・航行不能】${f.short}は外洋にて燃料が完全に尽き、機関停止・漂流状態となりました（油槽船団による洋上給油が必要です）。`);
      }
      applyStationaryStormDamage(f, strategicState, logs, playerSide);
      return;
    }
    f.outOfFuelWarned = false;

    // 天候第2段階: 区間を最大約120nmに割って現在位置の天候を標本化し、
    // 実効速度（navMul）と燃料消費（fuelMul）を変える。潜航中の潜水艦は
    // 水面下のため天候の影響を受けない。好天時は従来と同一の移動・消費。
    const submerged = f.type === 'SS' && f.subDepth !== 'surface';
    let hoursLeft = 72, fuelLeft = totalUsableFuel, fuelUsed = 0, movedNm = 0;
    let worstHazard = 0, hazardExposure = 0, hazardStormLabel = null, hazardStormId = null;
    while (hoursLeft > 0.01 && fuelLeft > 0 && f.waypoints.length) {
      const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
      if (dist <= 0.5) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); continue; }
      // 区間中点で標本化し、航路見積もり（中点標本）と系統的にずれないようにする
      const guessNm = Math.min(dist, 60, speedKt * hoursLeft);
      const midR = dist > 0 ? (guessNm / 2) / dist : 0;
      const wx = submerged ? null : global.SolomonWeather?.getWeatherAt?.(
        f.lat + (wp[0] - f.lat) * midR, f.lon + (wp[1] - f.lon) * midR);
      const effSpeed = speedKt * Math.max(0.1, wx?.navMul ?? 1);
      const effFuelPerHour = fuelPerHour * Math.max(0.5, wx?.fuelMul ?? 1);
      const chunkNm = Math.min(dist, 60, effSpeed * hoursLeft, effSpeed * (fuelLeft / effFuelPerHour));
      if (chunkNm <= 0.01) break;
      const r = chunkNm / dist;
      f.lat += (wp[0] - f.lat) * r; f.lon += (wp[1] - f.lon) * r;
      const chunkHours = chunkNm / effSpeed;
      // 天候第3段階: 暴風域中心付近の滞在を積算し、移動後に損傷判定する
      if (wx && (wx.hazard || 0) >= 0.3) {
        hazardExposure += ((wx.hazard || 0) - 0.3) * chunkHours;
        if ((wx.hazard || 0) > worstHazard) {
          worstHazard = wx.hazard || 0;
          hazardStormLabel = wx.hazardStormLabel || wx.stormLabel || null;
          hazardStormId = wx.hazardStormId || wx.stormId || null;
        }
      }
      hoursLeft -= chunkHours;
      fuelUsed += chunkHours * effFuelPerHour;
      fuelLeft -= chunkHours * effFuelPerHour;
      movedNm += chunkNm;
      if (chunkNm >= dist - 0.01) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); }
    }

    const fuelSpent = movedNm > 0 ? Math.max(1, Math.round(fuelUsed)) : 0;
    let remSpend = fuelSpent;

    if (oilerInfo.total > 0 && logi.consumeFleetOilerFuel) {
      const fromOiler = logi.consumeFleetOilerFuel(f, remSpend);
      remSpend -= fromOiler;
    }
    if (remSpend > 0) f.fuel = Math.max(0, Math.round((f.fuel || 0) - remSpend));
    if ((f.fuel || 0) <= 0 && (logi.getFleetAvailableOilerFuel?.(f)?.total || 0) <= 0 && f.owner === playerSide) {
      f.outOfFuelWarned = true;
      logs.push(`【燃料枯渇警告】${f.short}は外洋航行中に燃料を使い果たし、航行不能となりました！`);
    }
    // 到着後の残り時間も洋上滞在として数える（中心で止まって無傷にならない）
    if (!submerged && !f.waypoints.length && hoursLeft > 0.01) {
      const wxStay = global.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
      if (wxStay && (wxStay.hazard || 0) >= 0.3) {
        hazardExposure += ((wxStay.hazard || 0) - 0.3) * hoursLeft;
        if ((wxStay.hazard || 0) > worstHazard) {
          worstHazard = wxStay.hazard || 0;
          hazardStormLabel = wxStay.hazardStormLabel || wxStay.stormLabel || null;
          hazardStormId = wxStay.hazardStormId || wxStay.stormId || null;
        }
      }
    }
    if (!submerged) applyStormDamage(f, strategicState, logs, playerSide, worstHazard, hazardExposure, hazardStormLabel, hazardStormId);
  }

  // 洋上静止（waypointなし・燃料切れ・速度0）艦隊の荒天滞在判定。
  // 停泊中と潜航中は対象外。
  function applyStationaryStormDamage(f, strategicState, logs, playerSide) {
    if (!f || f.dockedBaseId) return;
    if (f.type === 'SS' && f.subDepth !== 'surface') return;
    if (!(f.ships || []).some((sh) => !sh.sunk)) return;
    const wx = global.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
    if (!wx || (wx.hazard || 0) < 0.3) return;
    applyStormDamage(f, strategicState, logs, playerSide, wx.hazard,
      ((wx.hazard || 0) - 0.3) * 72, wx.hazardStormLabel || wx.stormLabel, wx.hazardStormId || wx.stormId);
  }

  // processStrategicTurn のフェーズ分割: 逐語抽出し、実行順序・乱数消費順序は従来と同一に保つ。
  function turnPhaseAirHourly(ctx) {
    const { strategicState, logi, logs, nextTurn, dateInfo, playerSide } = ctx;
    // 航空作戦はショートシナリオと同じシステムで1時間刻みに解決する。
    // プレイヤーが発進させた攻撃隊・索敵隊（airFlights）と、敵AIの基地・空母航空隊が同じ経路を通る。
    if (!Array.isArray(strategicState.airFlights)) strategicState.airFlights = [];
    if (!Array.isArray(strategicState.combatMarkers)) strategicState.combatMarkers = [];
    strategicState.combatMarkers = [];
    const reconSharedCache = { ensuredFleets: new WeakSet() };
    for (let h = 0; h < 72; h++) {
      const hour = (6 + h) % 24;
      const phase = (hour === 5 || hour === 18) ? 'twilight' : (hour >= 19 || hour <= 4) ? 'night' : 'day';
      const hourTurn = nextTurn * 72 + h;
      // 敵AIの発進判断は1日3回（06/10/14時）。毎時回すと全陣営分で重すぎるため
      const anyAirWar = (logi.ALL_FACTIONS || []).some((fc) => fc !== playerSide && logi.areFactionsAtWar?.(fc, playerSide, dateInfo.year, dateInfo.month));
      if (anyAirWar && phase !== 'night' && [6, 10, 14].includes(hour)) {
        const aiRes = logi.runEnemyAI?.(strategicState, { phase }, { airOnly: true, turnOverride: hourTurn });
        if (aiRes?.logs?.length) logs.push(...aiRes.logs);
      }
      const soCtx = { hour, phase, hourTurn, playerSide, year: dateInfo.year, month: dateInfo.month, firstHour: h === 0 };
      if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.processStandingOrdersHour(strategicState, soCtx));
      if (global.SolomonAircraft?.processAirFlightsTurn && strategicState.airFlights.length) {
        const beforeFlights = [...strategicState.airFlights];
        const airRes = global.SolomonAircraft.processAirFlightsTurn(strategicState.airFlights, strategicState.fleets, strategicState.bases, phase, playerSide, strategicState.factions, strategicState.intelCatalog, hourTurn);
        strategicState.airFlights = airRes.flights;
        if (airRes.logs?.length) logs.push(...airRes.logs);
        if (airRes.combatMarkers?.length) strategicState.combatMarkers.push(...airRes.combatMarkers);
        if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.reconcileStandingFlights(strategicState, beforeFlights, soCtx));
      }
      if ((strategicState.bases || []).some((b) => b.ordnanceState?.rearmTurnsLeft > 0) || (strategicState.fleets || []).some((f) => f.ordnanceState?.rearmTurnsLeft > 0)) logs.push(...(global.SolomonAircraft?.advanceOrdnanceConversionTurn?.(strategicState.fleets, strategicState.bases, playerSide) || []));
      const reconEvents = (logi.evaluateReconVisibility?.(strategicState.fleets, strategicState.bases, phase, hourTurn, strategicState.airFlights, strategicState.intelCatalog, strategicState.factions, { observers: [playerSide, ...(logi.ALL_FACTIONS || []).filter((fc) => logi.areFactionsAtWar?.(fc, playerSide, dateInfo.year, dateInfo.month))], playerSide,
        sharedCache: reconSharedCache, allyIntelMul: 1 + Math.min(0.05, 0.02 * (global.SolomonHistorical?.allyRequestEffect?.(strategicState, 'DE', 'intelligence') || 0)
          + 0.01 * (global.SolomonHistorical?.allyRequestEffect?.(strategicState, 'IT', 'intelligence') || 0)) }) || []);
      reconEvents.forEach((ev) => { if (ev?.text && (ev.observer === playerSide || logi.isAlliedFaction?.(ev.observer, playerSide))) logs.push(ev.text); }); // 敵が自軍を発見した事実は表示しない
    }

  }

  function turnPhaseShipDamage(ctx) {
    const { strategicState, logi, shipApi, logs, playerSide } = ctx;
    // 火災・浸水艦の応急処置を戦略ターンでも進める（従来は永続した）。
    // 72時間分をそのまま回すと鎮火/沈没が確定しすぎるため、1日分相当の24刻みに圧縮する。
    if (shipApi?.processShipTurnDamage) {
      (strategicState.fleets || []).forEach((f) => {
        (f.ships || []).forEach((sh) => {
          if (sh.sunk || !(sh.parts || []).some((p) => (p.fire || 0) > 0 || (p.flood || 0) > 0)) return;
          const shipLogs = [];
          for (let step = 0; step < 24 && !sh.sunk
            && (sh.parts || []).some((p) => (p.fire || 0) > 0 || (p.flood || 0) > 0); step++) {
            shipLogs.push(...shipApi.processShipTurnDamage(sh));
          }
          if (f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide)) {
            logs.push(...shipLogs.slice(0, 6));
            if (sh.sunk) logs.push(`【沈没】${sh.name}は火災・浸水の進行により沈没しました。`);
          }
        });
      });
    }

  }

  function turnPhaseTimelineEvents(ctx) {
    const { strategicState, logi, world, shipApi, logs, dateInfo, playerSide, triggeredEvents } = ctx;
    if (!Array.isArray(strategicState.triggeredEventIds)) strategicState.triggeredEventIds = [];
    (world.STRATEGIC_TIMELINE_EVENTS || []).forEach((ev) => {
      if (!strategicState.triggeredEventIds.includes(ev.id) && (dateInfo.year > ev.year || (dateInfo.year === ev.year && dateInfo.month >= ev.month))) {
        strategicState.triggeredEventIds.push(ev.id); triggeredEvents.push(ev);
        const rewardPts = ev.doctrinePoints || 0;
        if (rewardPts > 0 && strategicState.factions?.[playerSide]) {
          strategicState.factions[playerSide].doctrinePoints = Number(((strategicState.factions[playerSide].doctrinePoints || 0) + rewardPts).toFixed(2));
        }
        if (ev.id === 'ev_1935_4th_fleet' && shipApi) {
          const targetFleet = (strategicState.fleets || []).find((f) => f.owner === 'JP' && (f.ships || []).some((sh) => !sh.sunk));
          const victim = targetFleet?.ships?.find((sh) => !sh.sunk && ['DD', 'CA', 'CL'].includes(shipApi.SHIP_CLASSES[sh.classKey]?.role));
          if (victim) {
            shipApi.ensureShipState(victim);
            const hullPart = victim.parts.find((p) => p.type === 'hull');
            if (hullPart) { const beforeHp = hullPart.hp; hullPart.hp = Math.max(45, hullPart.hp - 35); shipApi.recordShipDamage?.(victim, 'other', 1, beforeHp - hullPart.hp); }
          }
        }
        if (ev.id === 'ev_1937_marco_polo' && shipApi?.SHIP_CLASSES?.asahi_ar) {
          const alreadyHasAsahi = (strategicState.fleets || []).some((fl) => (fl.ships || []).some((s) => s.classKey === 'asahi_ar'));
          const yokosuka = (strategicState.bases || []).find((b) => b.id === 'kure') || (strategicState.bases || []).find((b) => b.id === 'yokosuka') || (strategicState.bases || []).find((b) => b.owner === 'JP' && (b.portLv || 0) >= 3);
          if (!alreadyHasAsahi && yokosuka) {
            const asahiShip = shipApi.ensureShipState({ name: '朝日', classKey: 'asahi_ar', mods: [], airUnits: {} });
            strategicState.fleets.push(logi.cloneFleetDef({
              id: `jp_asahi_ar_${Date.now()}`, name: '特務艦 朝日（工作艦隊）', short: '工作艦朝日', owner: 'JP',
              type: 'TP', formation: 'double_column', lat: yokosuka.lat, lon: yokosuka.lon,
              strategicZoneId: yokosuka.zoneId || 'zone_home_islands', dockedBaseId: yokosuka.id, speedMode: 'cruise', radioSilence: true,
              fuel: 1200, maxFuel: 1200, baseFuelPerHour: 8, maxFuelMultiplier: 1.5, ships: [asahiShip]
            }, logi.getEraMaxShips(dateInfo.year, false, strategicState.factions?.JP)));
            logs.push(`【特別艦編入】日中戦争勃発に伴い、呉海軍工廠で工作艦への改装を終えた旧式戦艦「朝日」が${yokosuka.short}で編入されました（前部には木製のダミー砲を載せ、工作艦であることを伏せています。前線泊地での修理・改装支援が可能）。`);
          }
        }
        logs.push(`【歴史イベント・${ev.year}年${ev.month}月】${ev.title} — ${ev.desc}${rewardPts > 0 ? `（戦訓ポイント +${rewardPts}pt 獲得）` : ''}`);
      }
    });

  }

  function turnPhaseGroundBattles(ctx) {
    const { strategicState, logi, logs, nextTurn, playerSide } = ctx;
    // 作戦命令は戦略ターン末に拠点ごとに1回だけ解決する。
    // 作戦命令画面で即時実行した拠点は operationResolvedTurn で二重解決を防ぐ。
    (strategicState.bases || []).forEach((b) => {
      const units = (b.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0);
      if (!units.length) { b.groundBattle = null; return; }
      const alliances = new Set(units.map((u) => logi.getAllianceKey?.(u.owner)));
      const foreignOccupier = units.some((u) => !logi.isAlliedFaction?.(u.owner, b.owner));
      if (b.owner === 'NEUTRAL' || alliances.size > 1 || foreignOccupier || b.groundBattle?.active) {
        const res = global.SolomonGround?.resolveBaseGroundBattle?.(b, strategicState, playerSide, 72, { skipIfResolvedForTurn: nextTurn });
        if (res?.logs) logs.push(...res.logs);
      }
    });
  }

  function turnPhaseQueues(ctx) {
    const { strategicState, logi, world, shipApi, logs, days, dateInfo, playerSide } = ctx;
    const [doneFacBuilds, remFacBuilds] = advanceQueueItems(strategicState.facilityQueue, days, (job) => {
      // 同盟国への労働力要請: 受諾中はその国の工事（編成を除く）が速くなる。
      // 泰緬鉄道のように所有者が日本でも端点がタイならタイの協力が効く。
      if (!['facility', 'baseExpansion', 'railwayConstruction', 'survey'].includes(job.kind)) return 1;
      const mag = global.SolomonHistorical?.allyLaborEffectForJob?.(strategicState, job)
        ?? global.SolomonHistorical?.allyRequestEffect?.(strategicState, job.owner, 'labor') ?? 0;
      return 1 + 0.15 * mag;
    });
    strategicState.facilityQueue = remFacBuilds;
    doneFacBuilds.forEach((job) => {
      const targetBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
      if (!targetBase) return;
      if (job.kind === 'unitFormation') { // 拠点喪失時の返還処理は completeUnitFormation 側で行う
        global.SolomonHistorical?.completeUnitFormation?.(strategicState,job,logs,playerSide);
        return;
      }
      if (!isFriendly(targetBase.owner, job.owner)) {
        if (isFriendly(job.owner, playerSide)) logs.push(`【工事中断】${targetBase.short}が敵軍に占領されたため「${job.label}」の工事は中止・破棄されました。`);
        return;
      }
      if (job.kind === 'unitFormation') {
        global.SolomonHistorical?.completeUnitFormation?.(strategicState,job,logs,playerSide);
      } else if (job.kind === 'railwayConstruction') {
        global.SolomonHistorical?.completeRailwayConstruction?.(strategicState,job,logs,playerSide);
      } else if (job.kind === 'baseExpansion') {
        global.SolomonHistorical?.completeBaseExpansion?.(strategicState,job,targetBase,logs,playerSide);
        // 拡張の主目的である備蓄上限の拡大を即時反映する（従来はセーブ読込まで追随しなかった）
        recalculateBaseIndustrialCapacity(targetBase);
      } else if (job.kind === 'survey') {
        const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[targetBase.id];
        if (dep) {
          if (!Array.isArray(targetBase.discoveredDepositIds)) targetBase.discoveredDepositIds = [];
          if (!targetBase.discoveredDepositIds.includes(dep.id)) targetBase.discoveredDepositIds.push(dep.id);
          if (!targetBase.resourceCaps) targetBase.resourceCaps = {};
          targetBase.resourceCaps[dep.facilityKey] = Math.max(targetBase.resourceCaps[dep.facilityKey] || 0, dep.newMaxLv || 12);
          if (!targetBase.industry) targetBase.industry = {};
          targetBase.industry[dep.facilityKey] = Math.max(targetBase.industry[dep.facilityKey] || 0, dep.unlockLv || 1);
          // ミナス発見時はパレンバン側の拡張上限を現在Lvへ固定し、総上限の純増を防ぐ
          if (dep.id === 'sumatra_minas_oil') { const pal = (strategicState.bases || []).find((b) => b.id === 'batavia'); if (pal?.resourceCaps?.oilField) { pal.resourceCaps.oilField = pal.industry?.oilField || 0; recalculateBaseIndustrialCapacity(pal); } }
          recalculateBaseIndustrialCapacity(targetBase);
          if (isFriendly(targetBase.owner, playerSide)) {
            logs.push(`【大鉱床発見・開鉱】${targetBase.short}にて「${dep.name}」の試掘に成功！${world.INDUSTRIAL_FACILITY_TYPES?.[dep.facilityKey]?.label || ''}Lv.${targetBase.industry[dep.facilityKey]}が稼働開始（最大Lv.${dep.newMaxLv}まで拡張可能）！`);
          }
        }
      } else if (job.kind === 'facility' && world.INDUSTRIAL_FACILITY_TYPES?.[job.facilityKey]) {
        if (!targetBase.industry) targetBase.industry = {};
        targetBase.industry[job.facilityKey] = (targetBase.industry[job.facilityKey] || 0) + 1;
        recalculateBaseIndustrialCapacity(targetBase);
        if (isFriendly(targetBase.owner, playerSide)) logs.push(`【施設竣工】${targetBase.short}にて「${job.label}」が完了し稼働を開始しました！`);
      }
    });

    const [doneFac, remFac] = advanceQueueItems(strategicState.factoryQueue, days);
    strategicState.factoryQueue = remFac;
    doneFac.forEach((job) => {
      const facBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
      const settleChinaReserve = (deliveredCount) => {
        if (!job.chinaReserveKey) return;
        const cp = global.SolomonStrategicTransport?.ensureChinaProcurement?.(strategicState);
        if (!cp) return;
        const reserved = Math.max(0, job.chinaReserveCount || job.lotSize || 0);
        cp.reservedByKey[job.chinaReserveKey] = Math.max(0, (cp.reservedByKey[job.chinaReserveKey] || 0) - reserved);
        if (deliveredCount > 0) cp.deliveredByKey[job.chinaReserveKey] = Math.max(0, cp.deliveredByKey[job.chinaReserveKey] || 0) + deliveredCount;
      };
      if (!facBase || !isFriendly(facBase.owner, job.owner)) {
        settleChinaReserve(0); // 中断で予約を戻す
        if (['railLocomotive', 'railWagon'].includes(job.kind)) {
          global.SolomonHistorical?.refundManpower?.(strategicState, job.owner,
            { skilled: Math.floor((job.paidSkilled || 0) * 0.5), manpower: Math.floor((job.paidManpower || 0) * 0.5) });
        }
        if (job.owner === playerSide) logs.push(`【生産中断】${job.baseShort}が敵軍に占領されたため「${job.itemName}」の生産は中止されました。`);
        return;
      }
      if (job.kind === 'railLocomotive' || job.kind === 'railWagon') {
        // 鉄道車両の抽象生産: 完成分を陣営の車両保有へ加算（上限は初期値の1.6倍）
        const hist = global.SolomonHistorical;
        hist?.ensureHistoricalSystems?.(strategicState);
        const rs = strategicState.historical?.railStock?.[job.owner || playerSide];
        const key = job.kind === 'railLocomotive' ? 'locomotives' : 'wagons';
        const cap = hist?.abstractProductionCap?.(job.owner || playerSide, job.kind, strategicState) || Infinity;
        // 条件で上限が下がっても既存保有を消さない（完成分は上限超過でも加算し、以後の発注で調整）
        if (rs) rs[key] = Math.max(rs[key] || 0, Math.min(Math.max(cap, rs[key] || 0), (rs[key] || 0) + Math.max(0, Math.min(job.lotSize || 0, 20000))));
        if (job.owner === playerSide) logs.push(`【鉄道車両竣工】${job.baseShort}工場にて「${job.itemName}」${job.lotSize}${job.unitLabel}が竣工し、鉄道輸送能力へ反映されました。`);
        return;
      }
      const itemValid = job.kind === 'aircraft'
        ? Boolean(global.SolomonAircraft?.AIRCRAFT_TYPES?.[job.itemKey])
        : job.kind === 'ground' && Boolean(global.SolomonGround?.GROUND_WEAPON_TYPES?.[job.itemKey]);
      if (!itemValid) { settleChinaReserve(0); return; }
      const pool = global.SolomonStrategicStockpile.getFactionStockpile(strategicState, job.owner || playerSide);
      const bucket = job.kind === 'aircraft' ? pool.aircraft : pool.weapons;
      // 竣工時にも上限で切り捨てる（異常キュー・旧セーブの巨大ロット対策）。
      // 残枠はキュー分を含めて数えるため、自ジョブ分を差し引いて判定する。
      let deliverLot = Math.max(0, Math.floor(Number.isFinite(job.lotSize) ? job.lotSize : 0));
      if (world.limitedCapOf?.(job.kind, job.itemKey)) {
        const roomExclSelf = world.limitedCapRoom(strategicState, job.owner || playerSide, job.kind, job.itemKey) + deliverLot;
        deliverLot = Math.max(0, Math.min(deliverLot, roomExclSelf));
      }
      world.commitLimitedCap?.(strategicState, job.owner || playerSide, job.kind, job.itemKey, deliverLot);
      bucket[job.itemKey] = (bucket[job.itemKey] || 0) + deliverLot;
      settleChinaReserve(deliverLot);
      job.lotSize = deliverLot;
      if (job.owner === playerSide) logs.push(`【工場生産完了】${job.baseShort}工場にて「${job.itemName}」${job.lotSize}${job.unitLabel}が竣工し、国家備蓄へ入庫しました。`);
    });

    const [doneJobs, remJobs] = advanceQueueItems(strategicState.buildQueue, days);
    strategicState.buildQueue = remJobs;
    doneJobs.forEach((job) => {
      const homeBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
      if (!homeBase || !shipApi) { // ジョブを捨てる経路でも支払い船腹・熟練工は返還する
        if (job.paidShippingTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidShippingTonnage);
        if (job.paidTankerTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidTankerTonnage, 'tanker');
        if (['merchantCargo', 'merchantTanker'].includes(job.kind) && job.paidSkilled) {
          global.SolomonHistorical?.refundManpower?.(strategicState, job.owner, { skilled: Math.floor(job.paidSkilled * 0.5) });
        }
        return;
      }
      if (!isFriendly(homeBase.owner, job.owner)) {
        if (['merchantCargo', 'merchantTanker'].includes(job.kind)) {
          global.SolomonHistorical?.refundManpower?.(strategicState, job.owner,
            { skilled: Math.floor((job.paidSkilled || 0) * 0.5) });
        }
        // 徴用系は船自体は残るため、船腹へ戻して消滅させない
        if (job.paidShippingTonnage) {
          global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidShippingTonnage);
        }
        if (job.paidTankerTonnage) {
          global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidTankerTonnage, 'tanker');
        }
        if (job.owner === playerSide) logs.push(`【建造中断】${homeBase.short}が敵軍に占領されたため「${job.shipName}」の建造は中止されました。`);
        return;
      }
      if (job.kind === 'merchantCargo' || job.kind === 'merchantTanker') {
        const hist = global.SolomonHistorical;
        hist?.ensureHistoricalSystems?.(strategicState);
        const ship = strategicState.historical?.shipping?.[job.owner];
        const key = job.kind === 'merchantCargo' ? 'cargo' : 'tanker';
        const cap = hist?.abstractProductionCap?.(job.owner, job.kind, strategicState) || Infinity;
        if (ship) ship[key] = Math.max(ship[key] || 0, Math.min(Math.max(cap, ship[key] || 0), (ship[key] || 0) + Math.max(0, Math.min(job.tonnage || 0, 120000))));
        if (job.owner === playerSide) logs.push(`【商船竣工】${homeBase.short}工廠にて${job.shipName}が竣工し、船腹へ編入されました（現在${Math.round((ship?.[key] || 0) / 10000)}万トン）。`);
        return;
      }
      const sc = shipApi.SHIP_CLASSES[job.classKey], isSub = sc?.role === 'SS';
      if (!sc) { // 未知艦級の旧・改竄ジョブで幽霊艦を就役させない（支払い船腹は返還）
        if (job.paidShippingTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidShippingTonnage);
        if (job.paidTankerTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidTankerTonnage, 'tanker');
        return;
      }
      // 河川艦艇の配備先解決（2026-12-23 現地配備方式）。指定先が陥落・
      // 交戦開始で無効なら最寄りの自軍・同盟河川港／組立港へ振替え、
      // 無ければ工廠で待機する（座礁・消滅させない。上限台帳は待機中は
      // まだ刻まない）。配備先の無い旧ジョブは最寄り自動配備へフォールバック。
      let deliverBase = homeBase;
      if (sc?.riverine) {
        const quote = logi.riverDeployQuote?.(job.classKey);
        const needsDeploy = job.riverDeployChoice !== 'yard'
          && Boolean(job.riverDeployBaseId || quote?.requiresDeploy);
        if (needsDeploy) {
          const resolved = logi.resolveRiverDeployBase?.(strategicState, job.owner,
            job.classKey, job.riverDeployBaseId || null, homeBase);
          const homeIsCandidate = logi.isRiverDeployCandidate?.(strategicState, job.owner,
            job.classKey, homeBase.id, homeBase)
            && isFriendly(homeBase.owner, job.owner);
          if (resolved) deliverBase = resolved;
          else if (quote?.mode === 'coastal') {
            // 沿岸自力艦は配備先が使えなくても工廠就役へ戻す（待機させない。
            // 支払い済みの配備増分は返還しない）。
            deliverBase = homeBase;
          } else if (!homeIsCandidate) {
            // 配備予約が解けない場合の救済（2026-12-23判断待ち）:
            // 待機が長期化したら工廠で就役させ、船台とジョブを永久に
            // 占有させない。就役後は停泊したまま配備先確保を待てる。
            job.riverDeployWaitTurns = (Number.isFinite(job.riverDeployWaitTurns)
              ? job.riverDeployWaitTurns : 0) + 1;
            if (job.riverDeployWaitTurns >= 40) {
              delete job.waitingRiverDeploy;
              delete job.riverDeployWaitTurns;
              deliverBase = homeBase;
              if (job.owner === playerSide) {
                logs.push(`【配備救済】「${job.shipName}」は配備先の河川港を長期間確保できなかったため、${homeBase.short}工廠で就役しました。河川港を確保したら回航・配備してください。`);
              }
            } else {
              const firstWait = !job.waitingRiverDeploy;
              job.waitingRiverDeploy = true;
              job.daysLeft = 3;
              strategicState.buildQueue.push(job);
              if (firstWait && job.owner === playerSide) {
                logs.push(`【配備待機】「${job.shipName}」は配備先の河川港が確保できていないため、${homeBase.short}工廠で待機しています。自軍・同盟の河川港を確保すると配備されます（長期待機の場合は工廠で就役します）。`);
              }
              return;
            }
          }
        } else if (job.riverDeployChoice !== 'yard' && !homeBase.riverPort && logi.planFleetRouteToBase) {
          // 沿岸自力の旧ジョブ（選択記録なし）: 河川港へ回航できない場合のみ
          // 最寄りへ配備。新規の工廠就役選択は工廠就役に固定する。
          const probe = { lat: homeBase.lat, lon: homeBase.lon, owner: job.owner,
            ships: [{ name: job.shipName, classKey: job.classKey }] };
          const reachable = (strategicState.bases || []).some((b) => b.riverPort && (b.portLv || 0) > 0
            && logi.canFleetDock(probe, b).ok && logi.planFleetRouteToBase(strategicState, probe, b).ok);
          if (!reachable) {
            const resolved = logi.resolveRiverDeployBase?.(strategicState, job.owner,
              job.classKey, null, homeBase);
            if (resolved) deliverBase = resolved;
          }
        }
      }
      // 竣工時にも上限を再判定する（異常キュー・空母化転換との競合対策。
      // 自ジョブはキューから除去済みで、工事中の変換・他キューは数えられる）
      if (world.limitedCapOf?.('ship', job.classKey)
        && world.limitedCapRoom(strategicState, job.owner, 'ship', job.classKey) <= 0) {
        if (job.paidShippingTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidShippingTonnage);
        if (job.paidTankerTonnage) global.SolomonHistorical?.refundShippingTonnage?.(strategicState, job.owner, job.paidTankerTonnage, 'tanker');
        // 上限競合で負けた旧建造ジョブも手動取消と同じ逓減返還を受ける
        // （支払い済み資材・熟練工が無返還で消えないように。2026-12-23監査）
        const capRates = cancelRefundRates(job);
        if (homeBase && isFriendly(homeBase.owner, job.owner)) {
          refundPaidCost(homeBase, job.paidCost, capRates.resRate);
          const mtBack = Math.floor((job.paidMachineTools || 0) * capRates.resRate);
          if (mtBack > 0) addToBaseMax(homeBase, 'machineTools', mtBack);
        }
        const skilledBack = Math.floor((job.paidSkilled || 0) * capRates.laborRate);
        if (skilledBack > 0) global.SolomonHistorical?.refundManpower?.(strategicState, job.owner, { skilled: skilledBack });
        if (job.owner === playerSide) logs.push(`【建造取消】「${job.shipName}」は少数配備・唯一艦の総数上限に達しているため就役できませんでした。支払い済み資材・熟練工は逓減返還されました。`);
        return;
      }
      world.commitLimitedCap?.(strategicState, job.owner, 'ship', job.classKey, 1);
      commitUsedShipName(strategicState, job.classKey, job.shipName);
      const newShip = shipApi.ensureShipState({ name: job.shipName, classKey: job.classKey, mods: [], airUnits: {},
        ...(job.paidShippingTonnage ? { paidShippingTonnage: job.paidShippingTonnage } : {}),
        ...(job.paidTankerTonnage ? { paidTankerTonnage: job.paidTankerTonnage } : {}) });
      const maxShips = logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner]);
      const isTransportShip = ['TP', 'AO', 'LSV', 'APD', 'AF'].includes(sc?.role);
      // 輸送船は戦闘艦隊へ自動編入せず、港で待機する単艦船団として就役する。
      // 定期輸送・都度輸送への配備は定期輸送画面から明示的に行う。
      const hostFleet = isTransportShip ? null : (strategicState.fleets || []).find((f) => f.owner === job.owner && f.dockedBaseId === deliverBase.id
        && (isSub ? f.type === 'SS' : f.type !== 'SS' && f.type !== 'TP')
        && (f.ships || []).filter((sh) => !sh.sunk).length < maxShips
        // 河川艦艇と海洋艦を自動編入で混ぜない（混成艦隊はAI運用で停泊固定になる）
        && (f.ships || []).filter((sh) => !sh.sunk)
          .every((sh) => Boolean(shipApi.SHIP_CLASSES[sh.classKey]?.riverine) === Boolean(sc?.riverine)));
      if (hostFleet) {
        hostFleet.ships.push(newShip);
        if (job.owner === playerSide) logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工し、${hostFleet.short}へ編入されました！`);
        return;
      }
      strategicState.fleets.push(logi.cloneFleetDef({
        id: `commissioned_${Date.now()}_${(strategicState.buildSeq = (strategicState.buildSeq || 1) + 1)}`, name: `${job.shipName}隊`, short: job.shipName, owner: job.owner,
        type: isSub ? 'SS' : (isTransportShip ? 'TP' : (sc?.role || 'DD')), formation: 'double_column', lat: deliverBase.lat, lon: deliverBase.lon,
        strategicZoneId: deliverBase.zoneId || 'zone_home_islands', dockedBaseId: deliverBase.id, speedMode: 'cruise', radioSilence: true,
        fuel: 1200, maxFuel: 1200, baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
      }, logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner])));
      if (job.owner === playerSide) {
        logs.push(job.kind === 'requisition'
          ? `【徴用輸送船就役】${homeBase.short}で艤装を終えた「${job.shipName}」が輸送船として就役しました（港で待機中。定期輸送画面から定期航路・都度輸送へ配備できます）。`
          : `【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工し、${deliverBase.id !== homeBase.id ? `${job.riverDeployMode === 'rail' ? '鉄道輸送・現地組立' : '分解輸送・現地組立'}を経て${deliverBase.short}へ配備され` : '入港'}就役しました${(sc?.airCap || 0) > 0 ? '（艦載機未搭載・本土泊地にて備蓄在庫から配備可）' : ''}${isTransportShip ? '（港で待機中。定期輸送画面から定期航路・都度輸送へ配備できます）' : ''}！`);
      }
    });
  }

  function turnPhaseFleetMovement(ctx) {
    const { strategicState, logi, world, shipApi, logs, days, nextTurn, playerSide, dateInfo } = ctx;
    (strategicState.fleets || []).forEach((f) => {
      // 修理・改装は友好港に在泊中のみ進む（洋上・敵地で全回復を受けない）
      const dockBaseForJob = f.dockedBaseId ? (strategicState.bases || []).find((b) => b.id === f.dockedBaseId) : null;
      // 河川港でも遡航区分内で入港可なら修理・改装は進む（2026-12-23監査:
      // 一律除外だと着工だけできて工事が進まず艦隊が詰んでいた）
      const inRepairPort = Boolean(dockBaseForJob && isFriendly(dockBaseForJob.owner, f.owner)
          && dockBaseForJob.isPort!== false && (dockBaseForJob.portLv || 0) > 0
          && logi.canFleetDock(f, dockBaseForJob).ok);
      const inDockyard = Boolean(inRepairPort && dockBaseForJob.isDockyard && (dockBaseForJob.portLv || 0) >= 4);
      (f.ships || []).forEach((sh) => {
          if (sh.sunk) return;
          // 工廠必須の大改装（空母化等）は着工時だけでなく、港湾Lv4以上の
          // 造船工廠に停泊している間だけ進行する。艦隊統合・分離や拠点喪失・
          // 港湾Lv低下で条件を外れたら停止し、条件回復で再開する。
          const refitPreset = sh.refitJob? shipApi.REFIT_PRESETS?.[sh.refitJob.presetKey]: null;
          // 船台占有の大改装（変換型・工期180日以上）は着工条件と同じく
          // 港湾Lv4以上の造船工廠停泊中のみ進行する（艦隊統合・拠点喪失で
          // 条件を外れたら停止。2026-12-23改装第1段階監査）
          const refitNeedsDockyard = Boolean(refitPreset?.requiresDockyard
              || (refitPreset?.convertMap && (refitPreset.days || 180) >= 180));
          const refitCanProgress = Boolean(sh.refitJob && inRepairPort
              && (!refitNeedsDockyard || inDockyard));
          if (sh.refitJob &&!refitCanProgress) {
            if (!sh.refitJob.pausedNoDockyard) {
              sh.refitJob.pausedNoDockyard = true;
              if (f.owner === playerSide) {
                logs.push(refitNeedsDockyard
                    ? `【改装停止】${sh.name}の「${sh.refitJob.label}」は、港湾Lv4以上の造船工廠へ入港するまで進みません（残${sh.refitJob.daysLeft}日）。`
                    : `【改装停止】${sh.name}の「${sh.refitJob.label}」は友好港へ入港するまで進みません（残${sh.refitJob.daysLeft}日）。`);
              }
            }
          } else if (sh.refitJob?.pausedNoDockyard) {
            delete sh.refitJob.pausedNoDockyard;
            if (f.owner === playerSide) logs.push(`【改装再開】${sh.name}の「${sh.refitJob.label}」工事を再開しました（残${sh.refitJob.daysLeft}日）。`);
          }
          if (refitCanProgress && (sh.refitJob.daysLeft = Math.max(0, sh.refitJob.daysLeft - days)) === 0) {
            const { presetKey: pk, label: lbl, kind} = sh.refitJob, preset = shipApi.REFIT_PRESETS?.[pk];
            const targetKey = preset?.convertMap?.[sh.classKey] || null;
            // 生涯上限のある変換先は完了時にも上限を再判定する（自工事を外して数える。
            // 並行工事・新造との競合で上限超過になる場合は転換せず工事を終える。
            // 同じターンに完了する他の変換工事は先着を優先するため差し引く）
            sh.refitJob = null;
            if (targetKey && (preset.uniqueTarget || preset.cappedTarget)) {
              let room = global.SolomonStrategicWorld?.limitedCapRoom?.(strategicState, f.owner, 'ship', targetKey)?? 1;
              if (room <= 0) {
                (strategicState.fleets || []).forEach((of) => (of.ships || []).forEach((osh) => {
                      if (osh === sh || osh.sunk ||!osh.refitJob) return;
                      const op = shipApi.REFIT_PRESETS?.[osh.refitJob.presetKey];
                      if ((op?.uniqueTarget || op?.cappedTarget) && op.convertMap?.[osh.classKey] === targetKey
                          && (osh.refitJob.daysLeft || 0) <= days) room += 1;
                    }));
              }
              if (room <= 0) {
                if (f.owner === playerSide) {
                  const targetName = shipApi.SHIP_CLASSES[targetKey]?.name || targetKey;
                  const capTotal = global.SolomonStrategicWorld?.limitedCapOf?.('ship', targetKey)?.total || 1;
                  logs.push(`【転換中止】${sh.name}の「${lbl}」は、${targetName}が生涯${capTotal}隻までのため転換できませんでした。艦級は改装前のままです。`);
                }
                return;
              }
            }
            if (targetKey) {
              // 旧セーブで①にaa_1944が施工済みのまま①→②改装を完了した艦は、
              // ②+aa_1944（電探なし）の残存や③の再購入にならないよう、
              // 1944年以降ならそのまま対空強化艦級へ進めて吸収する。
              let effectiveTargetKey = targetKey;
              const aaStageTarget = { fuso_bb: 'fuso_1944_bb', nagato_bb: 'nagato_1944_bb', kongo_bb: 'kongo_1944_bb' }[targetKey];
              if (aaStageTarget && (dateInfo?.year || strategicState.eraYear || 1935) >= 1944
                && shipApi.getShipAppliedMods(sh).includes('aa_1944')) {
                effectiveTargetKey = aaStageTarget;
                if (f.owner === playerSide) logs.push(`【対空強化】${sh.name}は対空機銃増設（第二段階）を施工済みのため、${shipApi.SHIP_CLASSES[aaStageTarget]?.name || aaStageTarget}として竣工しました。`);
              }
              // 上限台帳への加算は艦級変更前に行う（変更後だと台帳種付けが
              // 変換済みの自艦を保有として数え、加算と二重計上になって
              // 生涯2隻の2隻目が完了できなくなる。2026-12-23改装第1段階）
              if (preset.uniqueTarget || preset.cappedTarget) global.SolomonStrategicWorld?.commitLimitedCap?.(strategicState, f.owner, 'ship', effectiveTargetKey, 1);
              sh.classKey = effectiveTargetKey;
              // 変換プリセット自体と、変換先諸元に吸収される汎用改装は残さない
              // （残るとdeltaが変換先諸元へ二重計上される）
              const absorbed = ['yamato_1944_bb', 'yamato_1945_bb', 'shinano_cv', 'fuso_1944_bb', 'nagato_1944_bb', 'kongo_1944_bb'].includes(effectiveTargetKey)
                ? [pk, 'aa_1943', 'aa_1944']
                // 香取型対潜掃討艦は対潜14・対空+4を諸元へ吸収済み。旧セーブの
                // 汎用対潜・対空改装が残ると二重計上になるため一緒に外す。
                : effectiveTargetKey === 'katori_asw_cl' ? [pk, 'aa_1943', 'aa_1944', 'asw_upgrade']
                // 鳳翔延長後は25mm機銃群を諸元へ吸収済み。汎用対空改装を残すと二重計上になる。
                : effectiveTargetKey === 'hosho_1944_cv' ? [pk, 'aa_1943', 'aa_1944']
                // 伊勢型航空戦艦は対空24を諸元へ吸収済み。汎用対空改装を残すと二重計上になる。
                : effectiveTargetKey === 'ise_hybrid_bb' ? [pk, 'aa_1943', 'aa_1944']
                // 北上型重雷装は対空12・対潜を諸元へ吸収済み。汎用改装を残すと二重計上になる。
                : effectiveTargetKey === 'kitakami_torpedo_cl' ? [pk, 'aa_1943', 'aa_1944', 'asw_upgrade']
                // 多摩・木曾型防空軽巡は対空20・対潜14を諸元へ吸収済み。
                : effectiveTargetKey === 'tama_aa_cl' ? [pk, 'aa_1943', 'aa_1944', 'asw_upgrade'] : [pk];
              ['mods', 'refits', 'fieldMods'].forEach((k) => {
                  if (Array.isArray(sh[k])) sh[k] = sh[k].filter((m) =>!absorbed.includes(m));
                });
              // 旧艦級の電探装備値を消し、変換先諸元の電探へ寄せる
              delete sh.surfaceRadarNm;
              delete sh.airRadarNm;
              if (sh.equipment && typeof sh.equipment === 'object') {
                delete sh.equipment.surfaceRadar;
                delete sh.equipment.airRadar;
              }
              if (!sh.airUnits) sh.airUnits = {};
              // 変換先の搭載定数を超える艦載機・空母では運用できない水上機は
              // 国家備蓄へ戻す（大和型1945年最終形の搭載機0・空母化転換用）。
              const newSc = shipApi.SHIP_CLASSES[sh.classKey];
              const newCap = Math.max(0, newSc?.airCap || 0);
              const isCarrier = ['CV', 'CVL', 'CVE'].includes(newSc?.role);
              let aboard = Object.values(sh.airUnits).reduce((a, c) => a + Math.max(0, c || 0), 0);
              const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, f.owner);
              Object.keys(sh.airUnits).forEach((ak) => {
                  const spec = global.SolomonAircraft?.AIRCRAFT_TYPES?.[ak];
                  let excess = Math.max(0, aboard - newCap);
                  if (isCarrier && spec?.isSeaplane) excess = Math.max(excess, sh.airUnits[ak] || 0);
                  const take = Math.min(sh.airUnits[ak] || 0, excess);
                  if (take > 0) {
                    sh.airUnits[ak] -= take; aboard -= take;
                    if (sh.airUnits[ak] <= 0) delete sh.airUnits[ak];
                    if (pool?.aircraft) pool.aircraft[ak] = (pool.aircraft[ak] || 0) + take;
                    if (f.owner === playerSide) logs.push(`【艦載機退避】${sh.name}の${spec?.name || ak}${take}機を国家備蓄へ戻しました。`);
                  }
                });
            } else if (kind === 'fieldMod') {
              sh.fieldMods = Array.from(new Set([...(sh.fieldMods || []), pk]));
            } else {
              sh.refits = Array.from(new Set([...(sh.refits || []), pk]));
            }
            sh.mods = shipApi.getShipAppliedMods(sh);
            const oldParts = new Map((sh.parts || []).map((p) => [p.id, p]));
            sh.parts = shipApi.createShipParts(sh.classKey, shipApi.getShipAppliedMods ? shipApi.getShipAppliedMods(sh) : sh.mods);
            // 改装は修理ではない: 既存区画の損傷・火災・浸水を引き継ぐ（新規区画のみ健全）
            sh.parts.forEach((p) => { const o = oldParts.get(p.id); if (o) Object.assign(p, { hp: o.hp, fire: o.fire, flood: o.flood, submerged: o.submerged});});
            if (f.owner === playerSide) logs.push(`【兵装改装完了】${sh.name}の「${lbl}」工事が完了しました！`);
          }
          if (inRepairPort && sh.repairJob && (sh.repairJob.daysLeft = Math.max(0, sh.repairJob.daysLeft - days)) === 0) {
            (sh.parts || []).forEach((p) => Object.assign(p, { hp: 100, fire: 0, flood: 0, submerged: false}));
            sh.listDeg = 0; sh.counterFloodCount = 0; sh.landingCraftLost = 0; sh.repairJob = null;
            if (f.owner === playerSide) logs.push(`【修理完了】${sh.name}の損傷復旧工事が完了し戦列へ復帰しました！`);
          }
        });
      f.type = shipApi.inferFleetTypeFromShips ? shipApi.inferFleetTypeFromShips(f.ships) : f.type;

      const hasBusyShip = (f.ships || []).some((sh) => !sh.sunk && (sh.refitJob || sh.repairJob));
      if (!f.waypoints?.length || hasBusyShip) applyStationaryStormDamage(f, strategicState, logs, playerSide);
      if (f.waypoints?.length && !hasBusyShip) {
        if (f.dockedBaseId) f.dockedBaseId = null;
        processFleetOpenSeaMovement(f, strategicState, logs, playerSide);
        const nearestZone = (world.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: logi.calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) })).sort((a, b) => a.d - b.d)[0]?.z;
        if (nearestZone) f.strategicZoneId = nearestZone.id;
      }

      if (f.dockedBaseId) {
        const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId
          && (isFriendly(b.owner, f.owner) || b.accessOwner === f.owner
            || logi.canFleetTreatyDock?.(strategicState, f, b)));
        // 河川港停泊も遡航区分内で入港可なら維持し自動補給する（2026-12-23監査:
        // 一律除外だと南京・サイゴン・ハバロフスク停泊が毎ターン解除されていた）。
        // 条約港停泊（平時・河川艦艇含有）も維持し最低限だけ補給する。
        // 交戦開始・所有国変更・河川艦艇喪失で失効し、通常の停泊解除へ戻る
        // （AI含有艦隊は同ターンのAI処理で帰投判定へ入る）。
        if (dockBase && (dockBase.portLv || 0) >= 1 && logi.canFleetDock(f, dockBase).ok) {
          f.lat = dockBase.lat; f.lon = dockBase.lon;
          logi.resupplyFleetAtBase(f, dockBase, nextTurn, strategicState);
        } else {
          const lostBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
          if (f.owner === playerSide && lostBase && logi.isTreatyPortBase?.(lostBase)
            && logi.fleetRiverineShips?.(f).length
            && global.SolomonHistorical?.isWarPair?.(f.owner, lostBase.owner, strategicState)) {
            logs.push(`【条約港停泊の失効】${f.short}は${lostBase.short}の所有国と交戦状態になったため、条約港停泊が失効しました。自軍港へ帰投するか、航路を指定してください。`);
          }
          f.dockedBaseId = null;
        }
      }
    });
  }

  function turnPhaseEncounters(ctx) {
    const { strategicState, logi, world, logs, dateInfo } = ctx;
    // 海戦検出は距離クラスタ方式（docs/tactical-battle-transition-design.md）。
    // プレイヤー関与の海戦は指揮/委任の選択待ち（pendingEncounters）、AI同士は自動解決。
    // 未解決の海戦はターン進行で消さない: 再検出分とマージし、接触が続く限り保持する。
    const pendingEncounters = [];
    const transition = global.SolomonTacticalTransition;
    if (transition?.detectEncounters) {
      const detected = transition.detectEncounters(strategicState);
      const unresolved = (strategicState.pendingEncounters || []).filter((e) => e.involvesPlayer);
      const claimed = new Set();
      unresolved.forEach((old) => {
        const fresh = detected.find((e) => e.involvesPlayer && !claimed.has(e.id)
          && e.fleetIds.some((id) => (old.fleetIds || []).includes(id)));
        if (fresh) {
          claimed.add(fresh.id);
          pendingEncounters.push({ ...fresh, id: old.id, detectedTurn: old.detectedTurn || fresh.detectedTurn });
          return;
        }
        // 再検出されなくても、両軍艦隊が健在で接触圏（600nm）内にいれば保持する
        const members = (strategicState.fleets || []).filter((f) => (old.fleetIds || []).includes(f.id)
          && !f.dockedBaseId && (f.ships || []).some((sh) => !sh.sunk));
        const axis = members.filter((f) => (old.sideAOwners?.length ? old.sideAOwners.includes(f.owner) : logi.getAllianceKey(f.owner) === 'AXIS'));
        const allies = members.filter((f) => (old.sideBOwners?.length ? old.sideBOwners.includes(f.owner) : logi.getAllianceKey(f.owner) === 'ALLIES'));
        const stillInContact = axis.some((a) => allies.some((b) => logi.areFactionsAtWar(a.owner, b.owner, dateInfo.year, dateInfo.month)
          && logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon) <= 600));
        if (stillInContact) {
          const lat = members.reduce((sum, f) => sum + f.lat, 0) / members.length;
          const lon = members.reduce((sum, f) => sum + f.lon, 0) / members.length;
          pendingEncounters.push({ ...old, lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)),
            fleetIds: members.map((f) => f.id),
            axisFleets: axis.map((f) => f.id), alliesFleets: allies.map((f) => f.id) });
          logs.push(`【未解決海戦】${old.battleName}は指揮/委任の判断待ちのまま継続しています。`);
        } else {
          logs.push(`【接触喪失】${old.battleName}は両軍が離れたため海戦には至りませんでした。`);
        }
      });
      detected.forEach((enc) => {
        if (claimed.has(enc.id)) return;
        if (enc.involvesPlayer) pendingEncounters.push(enc);
        else {
          const res = transition.resolveDelegated(strategicState, enc);
          logs.push(`【海戦自動解決・${enc.battleName}】判定: ${res.report?.verdict || '戦闘終了'}（枢軸喪失${res.report?.summary.axisSunk || 0}隻 / 連合喪失${res.report?.summary.alliesSunk || 0}隻）`);
        }
      });
    }
    strategicState.pendingEncounters = pendingEncounters;
    // 輸送船団への通商破壊は従来通り海域単位で自動解決する
    (world.STRATEGIC_SEA_ZONES || []).forEach((zone) => {
      logs.push(...(logi.resolveStrategicCommerceRaiding?.(strategicState, [zone], dateInfo.year, dateInfo.month)?.logs || []));
    });

    return pendingEncounters;
  }

  function processStrategicTurn(strategicState) {
    const logi = getLogi(), logs = [], world = global.SolomonStrategicWorld, shipApi = global.SolomonShips, treeApi = global.SolomonTechTree;
    if (!strategicState || !world) return { logs, pendingEncounters: [], triggeredEvents: [] };

    const days = Math.max(1, Math.min(7, Math.round(Number.isFinite(strategicState.strategicTurnDays) ? strategicState.strategicTurnDays : 3))), nextTurn = (strategicState.currentTurn || 1) + 1;
    // ターンごとにシードを固定し、同じセーブ＋同じ操作からは同じ結果になるようにする
    if (global.SolomonRng && Number.isFinite(strategicState.rngSeed)) global.SolomonRng.setSeed((strategicState.rngSeed + nextTurn * 7919) >>> 0);
    const prevDateInfo = world.getStrategicDateInfo(strategicState.currentTurn || 1, days);
    strategicState.currentTurn = nextTurn;
    // 水際制圧（数時間の効果）は戦略ターン（3日）を跨いで持続しない。準備度は別途8ターン有効。
    (strategicState.bases || []).forEach((b) => { if ((b.prepSuppressTurns || 0) > 0) { b.prepSuppressTurns = 0; b.prepSuppressPower = 0; } });
    const dateInfo = world.getStrategicDateInfo(nextTurn, days);
    const prevEraYear = strategicState.eraYear;
    strategicState.eraYear = dateInfo.year; strategicState.eraMonth = dateInfo.month;
    global.SolomonShips?.setEraYear?.(dateInfo.year);
    // 1943年セーブ読込後にセッション内で1944年へ到達した場合も、旧仕様の
    // aa_1944施工済み大和型・扶桑型を時期艦級へ変換する（読込タイミングで
    // ③の再購入要否が変わらないようにする。移行は冪等）。
    if (Number.isFinite(prevEraYear) && prevEraYear < 1944 && dateInfo.year >= 1944) {
      logi.migrateRemovedShipClasses?.(strategicState);
    }
    global.SolomonWeather?.setDatePlusDays?.(prevDateInfo.year, prevDateInfo.month, prevDateInfo.day, Math.floor(days / 2), strategicState.weatherSeed); // 効果はターン中日の天候で評価
    { const mid = new Date(Date.UTC(prevDateInfo.year, prevDateInfo.month - 1, prevDateInfo.day + Math.floor(days / 2)));
      strategicState.weatherEffectDate = { year: mid.getUTCFullYear(), month: mid.getUTCMonth() + 1, day: mid.getUTCDate() }; }
    const playerSide = strategicState.playerSide || 'JP', triggeredEvents = [];
    global.SolomonStrategicStockpile.ensureStrategicStockpile(strategicState);
    // 陸上部隊の行軍・地上戦を1ターン=72時間分進める
    for (let h = 0; h < 72; h++) { const r = global.SolomonGround?.processHourlyGroundOperations?.(strategicState); if (r?.logs) logs.push(...r.logs); }

    const ctx = { strategicState, logi, world, shipApi, treeApi, logs, days, nextTurn, dateInfo, playerSide, triggeredEvents };
    turnPhaseAirHourly(ctx);
    turnPhaseShipDamage(ctx);
    turnPhaseTimelineEvents(ctx);
    processBaseIndustryAndRefining(strategicState);
    processFleetUpkeep(strategicState);
    global.SolomonStrategicTrade?.processTradeContracts(strategicState, logs);
    turnPhaseGroundBattles(ctx);
    global.SolomonHistorical?.processHistoricalSystems?.(strategicState, dateInfo, logs);
    global.SolomonStrategicTransport?.processAidChiangRoutes(strategicState, dateInfo, logs);
    global.SolomonStrategicTransport?.processChinaProcurement?.(strategicState, dateInfo, logs);
    global.SolomonStrategicTransport?.processLandConvoyRoutes(strategicState, logs);
    // 河川定期輸送の容量枠予約は自動配分より前に寄せる（2026-12-23第2段階2c。
    // 明示設定した航路が自動配分に並行水運辺の枠を食われないようにする）
    global.SolomonStrategicTransport?.reserveAutoConvoyRiverCapacity?.(strategicState);
    global.SolomonStrategicTransport?.processRailwayNetworkDistribution(strategicState);

    if (treeApi?.advanceFactionResearchAndDoctrine) {
      logs.push(...treeApi.advanceFactionResearchAndDoctrine(strategicState, days, false));
      treeApi.advanceFactionResearchAndDoctrine(strategicState, days, true);
    }

    turnPhaseQueues(ctx);
    // 英国本土枠の建造・輸送・到着（東洋拠点陥落でも船腹と欧州情勢の範囲で続く）
    global.SolomonStrategicAI?.processUkOffmap?.(strategicState, logs, days);
    // 米国緊急造船・大西洋岸オフマップ枠の建造・回航・到着
    global.SolomonStrategicAI?.processUsEmergencyShipbuilding?.(strategicState, logs, days);

    global.SolomonStrategicTransport?.processAutoConvoyRoutes(strategicState, logs);
    global.SolomonStrategicTransport?.processLogisticsReport?.(strategicState, logs);

    turnPhaseFleetMovement(ctx);
    const pendingEncounters = turnPhaseEncounters(ctx);
    // 情報公開範囲: ターン末の索敵圏で拠点・鉄道の確認記録を更新する（乱数不消費）
    logi.updateStrategicBaseIntel?.(strategicState, playerSide, nextTurn, dateInfo.year, dateInfo.month);
    global.SolomonHistorical?.updateRailIntel?.(strategicState, playerSide);
    delete strategicState.weatherEffectDate;
    return { logs, dateInfo, pendingEncounters, triggeredEvents };
  }

  function findEncounter(strategicState, zoneIdOrEnc) {
    if (zoneIdOrEnc && typeof zoneIdOrEnc === 'object') return zoneIdOrEnc;
    return (strategicState?.pendingEncounters || []).find((e) => e.zoneId === zoneIdOrEnc || e.id === zoneIdOrEnc) || null;
  }

  function extractTacticalScenarioFromStrategic(strategicState, zoneIdOrEnc) {
    const transition = global.SolomonTacticalTransition;
    const enc = findEncounter(strategicState, zoneIdOrEnc);
    if (!transition?.extractEncounter || !enc) return null;
    return transition.extractEncounter(strategicState, enc);
  }

  function resolveDelegatedBattle(strategicState, zoneIdOrEnc) {
    const transition = global.SolomonTacticalTransition;
    const enc = findEncounter(strategicState, zoneIdOrEnc);
    if (!transition?.resolveDelegated || !enc) return { ok: false, reason: '対象海域の戦術データ生成に失敗しました。' };
    return transition.resolveDelegated(strategicState, enc);
  }

  function applyTacticalOutcomeToStrategic(strategicState, tacticalState) {
    const transition = global.SolomonTacticalTransition;
    if (!transition?.applyOutcome) return { zoneId: null, survivingCount: 0, lostCount: 0 };
    // 旧版で保存された戦術結果の帰還適用でも、廃止艦級（長鯨等）と
    // 廃止技術ノードが戦略状態へ復活しないよう、入口で移行を通す。
    getLogi().migrateRemovedShipClasses?.(tacticalState);
    Object.entries(tacticalState?.factions || {}).forEach(([code, f]) => {
      if (f) getLogi().ensureFactionProgression?.(f, code, tacticalState.eraYear || strategicState?.eraYear || 1935);
    });
    const enc = tacticalState.encounter || { zoneId: tacticalState.sourceZoneId, zoneName: tacticalState.sourceZoneId, battleName: '作戦海域沖海戦', fleetIds: [] };
    const outcome = getLogi().evaluateScenarioOutcome ? getLogi().evaluateScenarioOutcome(tacticalState) : null;
    const report = transition.buildBattleReport(enc, tacticalState.beforeSnapshot || { ships: {}, air: {} }, tacticalState, tacticalState.battleLog || [], outcome);
    const sync = transition.applyOutcome(strategicState, tacticalState);
    if (!Array.isArray(strategicState.battleReports)) strategicState.battleReports = [];
    strategicState.battleReports.push(report);
    if (strategicState.battleReports.length > 12) strategicState.battleReports = strategicState.battleReports.slice(-12);
    return { ...sync, report, outcome };
  }

  function getBaseFacilityLimit(base, facilityKey) {
    const world = global.SolomonStrategicWorld;
    const def = world?.INDUSTRIAL_FACILITY_TYPES?.[facilityKey];
    if (!base || !def) return 0;
    if (def.category === 'primary') {
      const cap = base.resourceCaps?.[facilityKey];
      if (typeof cap === 'number') return Math.max(0, cap);
      const curLv = base.industry?.[facilityKey] || 0;
      return curLv > 0 ? Math.max(2, curLv * 2) : 0;
    }
    return def.maxLv || 8;
  }

  function getFacilityConstructionSlots(base) {
    const civLv = effectiveIndustryLv(base, 'civilianFactory');
    return Math.min(3, Math.max(1, Math.ceil(civLv / 2)));
  }

  // 施設建設見積もり: カード表示と実行で同じ費用・工期・労働力を使う
  function facilityConstructionQuote(strategicState, base, facilityKey, actorSide = null) {
    const world = global.SolomonStrategicWorld;
    const def = world?.INDUSTRIAL_FACILITY_TYPES?.[facilityKey];
    if (!strategicState || !base || !def) return { ok: false, reason: '産業施設データが見つかりません。', blockers: ['産業施設データが見つかりません。'] };
    const curLv = base.industry?.[facilityKey] || 0;
    const maxLv = getBaseFacilityLimit(base, facilityKey);
    const isExpand = curLv > 0;
    const costScale = isExpand ? (1 + curLv * 0.15) : 1.0;
    const cost = { cement: Math.round((def.cost?.cement || 200) * costScale),
      iron: Math.round((def.cost?.iron || 150) * costScale),
      manpower: Math.round(700 * costScale), skilled: Math.round(180 * costScale) };
    cost.materialEquivalent = cost.cement + cost.iron;
    const civLv = effectiveIndustryLv(base, 'civilianFactory');
    const prodMul = global.SolomonTechTree?.industryProdMulOf?.(strategicState.factions, base.owner) || 1.0;
    const civSpeedBonus = 1 + Math.min(0.45, civLv * 0.08);
    const civilianAllocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, base.owner, 'civilian') ?? 1;
    const days = Math.max(24, Math.round(
      (isExpand ? (def.expandDays || 90) : (def.buildDays || 150)) / (Math.sqrt(prodMul) * civSpeedBonus * getMachineToolFactor(base) * civilianAllocMul)
    ));
    const queue = (strategicState.facilityQueue || []).filter((q) => q.baseId === base.id);
    const maxSlots = getFacilityConstructionSlots(base);
    const mob = strategicState.historical?.mobilization?.[base.owner] || {};
    const blockers = [];
    if (actorSide && actorSide !== base.owner) blockers.push(`${base.short}は同盟国の拠点です。産業施設の建設・増築は同盟国が担当します。`);
    if (!base.owner || base.owner === 'NEUTRAL') blockers.push(`${base.short}では産業施設を建設できません。`);
    const unlockYear = { syntheticFuel: 1937, aluminumSmelter: 1938 }[facilityKey];
    if (unlockYear && (strategicState.eraYear || 1935) < unlockYear && curLv <= 0) {
      blockers.push(`${def.label}の新規建設は${unlockYear}年以降の国家事業です（現在${strategicState.eraYear || 1935}年）。`);
    }
    if (curLv <= 0 && !def.canBuildNew) blockers.push(`${base.short}には${def.label}を新規建設できる天然資源がありません。`);
    if (curLv >= maxLv) blockers.push(`${base.short}の${def.label}は規模上限（Lv.${maxLv}）に達しています。`);
    if (queue.some((q) => q.kind !== 'survey' && q.facilityKey === facilityKey)) {
      blockers.push(`${base.short}では${def.label}の建設・増築工事がすでに進行中です。`);
    }
    if (queue.length >= maxSlots) blockers.push(`${base.short}の建設施工枠（最大${maxSlots}件同時）が満杯です。`);
    if ((base.cement || 0) < cost.cement) blockers.push(`セメント不足（必要${cost.cement}・現在${Math.floor(base.cement || 0)}・あと${Math.ceil(cost.cement - (base.cement || 0))}）`);
    if ((base.iron || 0) < cost.iron) blockers.push(`鉄鋼不足（必要${cost.iron}・現在${Math.floor(base.iron || 0)}・あと${Math.ceil(cost.iron - (base.iron || 0))}）`);
    if (mob.manpower != null && mob.manpower < cost.manpower) blockers.push(`人的資源不足（必要${cost.manpower}名・現在${Math.round(mob.manpower)}名）`);
    if (mob.skilled != null && mob.skilled < cost.skilled) blockers.push(`熟練工不足（必要${cost.skilled}名・現在${Math.round(mob.skilled)}名）`);
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, def, curLv, maxLv, isExpand, days, cost,
      queueLength: queue.length, maxSlots,
      stock: { cement: Math.round(base.cement || 0), iron: Math.round(base.iron || 0) } };
  }

  function startFacilityConstruction(strategicState, base, facilityKey, actorSide = null) {
    const quote = facilityConstructionQuote(strategicState, base, facilityKey, actorSide);
    if (!quote.ok) return { ok: false, reason: quote.reason, quote };
    if (!Array.isArray(strategicState.facilityQueue)) strategicState.facilityQueue = [];
    const labor = global.SolomonHistorical?.consumeManpower?.(strategicState, base.owner,
      { manpower: quote.cost.manpower, skilled: quote.cost.skilled });
    if (labor && !labor.ok) return { ok: false, reason: `施設建設の労働力不足（${labor.reason}）`, quote };
    base.cement -= quote.cost.cement;
    base.iron -= quote.cost.iron;
    const job = {
      id: `facility_${Date.now()}_${Math.floor(rngRandom() * 9999)}`,
      kind: 'facility', baseId: base.id, baseShort: base.short, owner: base.owner,
      facilityKey, label: `${quote.def.label} Lv.${quote.curLv + 1}`, targetLv: quote.curLv + 1,
      daysLeft: quote.days, totalDays: quote.days,
      cost: { cement: quote.cost.cement, iron: quote.cost.iron, manpower: quote.cost.manpower, skilled: quote.cost.skilled, materialEquivalent: quote.cost.materialEquivalent }
    };
    strategicState.facilityQueue.push(job);
    return { ok: true, job, quote };
  }

  function depositSurveyQuote(strategicState, base, actorSide = null) {
    const world = global.SolomonStrategicWorld;
    const deposit = world?.POTENTIAL_MAJOR_DEPOSITS?.[base?.id];
    if (!strategicState || !base || !deposit) return { ok: false, reason: 'この拠点には試掘対象の大規模鉱床がありません。', blockers: ['この拠点には試掘対象の大規模鉱床がありません。'] };
    const raw = deposit.surveyCost || { cement: 160, iron: 140, diesel: 90 };
    const cost = { cement: raw.cement || 0, iron: raw.iron || 0, diesel: raw.diesel || 0 };
    cost.materialEquivalent = cost.cement + cost.iron + cost.diesel;
    const days = Math.max(1, deposit.surveyDays || 90);
    const queue = (strategicState.facilityQueue || []).filter((q) => q.baseId === base.id);
    const maxSlots = getFacilityConstructionSlots(base);
    const blockers = [];
    if (actorSide && actorSide !== base.owner) blockers.push(`${base.short}は同盟国の拠点です。地質試掘は同盟国が担当します。`);
    if (!base.owner || base.owner === 'NEUTRAL') blockers.push(`${base.short}では地質試掘を実施できません。`);
    if ((base.discoveredDepositIds || []).includes(deposit.id)) blockers.push(`${deposit.name}はすでに発見・開鉱済みです。`);
    if ((strategicState.eraYear || 1935) < deposit.minYear) blockers.push(`${deposit.name}の試掘は${deposit.minYear}年以降に実施できます。`);
    if (queue.some((q) => q.kind === 'survey')) blockers.push(`${base.short}では地質試掘がすでに進行中です。`);
    if (queue.length >= maxSlots) blockers.push(`${base.short}の建設施工枠（最大${maxSlots}件同時）が満杯です。`);
    if ((base.cement || 0) < cost.cement) blockers.push(`セメント不足（必要${cost.cement}・現在${Math.floor(base.cement || 0)}・あと${Math.ceil(cost.cement - (base.cement || 0))}）`);
    if ((base.iron || 0) < cost.iron) blockers.push(`鉄鋼不足（必要${cost.iron}・現在${Math.floor(base.iron || 0)}・あと${Math.ceil(cost.iron - (base.iron || 0))}）`);
    if ((base.diesel || 0) < cost.diesel) blockers.push(`軽油不足（必要${cost.diesel}・現在${Math.floor(base.diesel || 0)}・あと${Math.ceil(cost.diesel - (base.diesel || 0))}）`);
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, deposit, days, cost, queueLength: queue.length, maxSlots };
  }

  function startDepositSurvey(strategicState, base, actorSide = null) {
    const quote = depositSurveyQuote(strategicState, base, actorSide);
    if (!quote.ok) return { ok: false, reason: quote.reason, quote };
    if (!Array.isArray(strategicState.facilityQueue)) strategicState.facilityQueue = [];
    base.cement -= quote.cost.cement;
    base.iron -= quote.cost.iron;
    base.diesel -= quote.cost.diesel;
    syncBaseFuelTotal(base);
    const job = {
      id: `survey_${Date.now()}_${Math.floor(rngRandom() * 9999)}`,
      kind: 'survey', baseId: base.id, baseShort: base.short, owner: base.owner,
      depositId: quote.deposit.id, facilityKey: quote.deposit.facilityKey,
      label: `${quote.deposit.name} 地質試掘`,
      daysLeft: quote.days, totalDays: quote.days,
      cost: { cement: quote.cost.cement, iron: quote.cost.iron, diesel: quote.cost.diesel, materialEquivalent: quote.cost.materialEquivalent }
    };
    strategicState.facilityQueue.push(job);
    return { ok: true, job, deposit: quote.deposit, quote };
  }

  // === 基本操作の欠落群（2026-12-19）: 取消・解体・解散・スクラップ ===
  // 返還率は既存取消系（商船・鉄道車両・編成）と共通: 資材0.9-0.5×進捗、
  // 労働力0.9-0.4×進捗。支払い記録のない旧セーブジョブは返還なしで除去のみ
  // （資源を湧かせない）。同盟国資産は actorSide 一致を必須とする。
  function cancelRefundRates(job) {
    const total = Math.max(1, job?.totalDays || job?.daysLeft || 1);
    const progress = Math.max(0, Math.min(1, 1 - Math.max(0, job?.daysLeft || 0) / total));
    return { progress, resRate: 0.9 - 0.5 * progress, laborRate: 0.9 - 0.4 * progress };
  }
  const REFUND_RESOURCE_KEYS = new Set(['crudeOil','heavyOil','diesel','avgas','ironOre','scrapIron','iron','bauxite','aluminum','cement','coal','machineTools','ammo','food','water']);
  function refundPaidCost(base, paidCost, resRate) {
    const refunded = {};
    if (!base || !paidCost) return refunded;
    Object.entries(paidCost).forEach(([k, v]) => {
      // 資源キー白名单: 改竄セーブの任意キーで拠点フィールド（portLv等）を書き換えさせない
      if (!REFUND_RESOURCE_KEYS.has(k)) return;
      const amt = Math.floor((Number.isFinite(v) ? Math.max(0, v) : 0) * resRate);
      if (amt > 0) { const added = addToBaseMax(base, k, amt); if (added > 0) refunded[k] = added; }
    });
    syncBaseFuelTotal(base);
    return refunded;
  }

  // 軍艦建造取消（商船は既存 cancelMerchantConstruction が担当）。
  // historicalInit（1935年初期キュー: 大改装中艦・回航艦を含む）は取消不可。
  function cancelShipConstruction(strategicState, jobId, actorSide = null) {
    const idx = (strategicState?.buildQueue || []).findIndex((q) => q.id === jobId && q.classKey && !q.kind);
    if (idx < 0) return { ok: false, reason: '取消できる艦艇建造が見つかりません。' };
    const job = strategicState.buildQueue[idx];
    if (job.historicalInit) return { ok: false, reason: `${job.shipName}は開戦前から進行中の工事・回航のため取り消せません。` };
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    const owner = job.owner || base?.owner || null;
    if (actorSide && actorSide !== owner) return { ok: false, reason: '同盟国の艦艇建造は取り消せません（同盟国が担当します）。' };
    if (!base || base.owner !== owner) return { ok: false, reason: '工廠を喪失しているため建造取消はできません（建造中断として処理されます）。' };
    const { progress, resRate, laborRate } = cancelRefundRates(job);
    const refunded = refundPaidCost(base, job.paidCost, resRate);
    const mt = Math.floor((job.paidMachineTools || 0) * resRate);
    if (mt > 0) { const added = addToBaseMax(base, 'machineTools', mt); if (added > 0) refunded.machineTools = added; }
    const skilled = Math.floor((job.paidSkilled || 0) * laborRate);
    const refundedLabor = skilled > 0 && owner
      ? (global.SolomonHistorical?.refundManpower?.(strategicState, owner, { skilled }) || {}) : {};
    // 徴用系輸送船の取消は船が商船へ戻るため船腹を全額返還する
    const tonnageBack = owner && job.paidShippingTonnage
      ? (global.SolomonHistorical?.refundShippingTonnage?.(strategicState, owner, job.paidShippingTonnage) || 0) : 0;
    if (owner && job.paidTankerTonnage) {
      global.SolomonHistorical?.refundShippingTonnage?.(strategicState, owner, job.paidTankerTonnage, 'tanker');
    }
    strategicState.buildQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded, refundedSkilled: refundedLabor.skilled || 0, tonnageBack,
      summary: `${job.shipName}の建造を取消しました（進捗${Math.round(progress * 100)}%・${Object.keys(refunded).length || refundedLabor.skilled ? `資材約${Math.round(resRate * 100)}%返還` : '返還なし（支払い記録なし）'}${tonnageBack ? `・船腹${tonnageBack.toLocaleString()}トンは商船へ返還` : ''}）。船台が空きます。` };
  }

  // 修理・改装取消: 工事中は艦の状態を変更していないため、ジョブ除去で完全に戻る。
  // 損傷はそのまま・改装は未施工のまま出渠する。返還先は支払い者（paidBy）。
  function cancelShipRepairOrRefit(strategicState, fleetId, shipName, actorSide = null) {
    const fleet = (strategicState?.fleets || []).find((f) => f.id === fleetId);
    const ship = fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName);
    if (!fleet || !ship) return { ok: false, reason: '対象艦が見つかりません。' };
    if (actorSide && fleet.owner !== actorSide) return { ok: false, reason: '同盟国の艦艇の工事は取り消せません（同盟国が担当します）。' };
    const jobs = [ship.repairJob, ship.refitJob].filter(Boolean);
    const job = jobs[0];
    if (!job) return { ok: false, reason: `${ship.name}は修理・改装中ではありません。` };
    const isRefit = Boolean(ship.refitJob);
    const base = (strategicState.bases || []).find((b) => b.id === (job.baseId || fleet.dockedBaseId));
    if (!fleet.dockedBaseId || !base) return { ok: false, reason: '入港中の艦のみ工事を取り消せます。' };
    const { progress, resRate } = cancelRefundRates(job);
    let refunded = {}, refundedSkilled = 0;
    // 支払い記録がある場合のみ返還（史実判断の無償改装・旧セーブは返還なし）。
    // 両持ち（改竄・旧セーブ）でも片方の返還を消さず両方を処理する。
    jobs.forEach((j) => {
      const paidBy = j.paidBy || base.owner;
      if (!j.paidCost || !isFriendly(base.owner, paidBy)) return;
      const r = cancelRefundRates(j);
      Object.entries(refundPaidCost(base, j.paidCost, r.resRate)).forEach(([k, v]) => { refunded[k] = (refunded[k] || 0) + v; });
      const skilled = Math.floor((j.paidSkilled || 0) * r.laborRate);
      if (skilled > 0) refundedSkilled += global.SolomonHistorical?.refundManpower?.(strategicState, paidBy, { skilled })?.skilled || 0;
    });
    ship.repairJob = null; ship.refitJob = null;
    const refundText = Object.keys(refunded).length || refundedSkilled
      ? `資材約${Math.round(resRate * 100)}%返還` : '返還なし（無償工事または支払い記録なし）';
    return { ok: true, shipName: ship.name, isRefit, progress, refunded, refundedSkilled,
      summary: isRefit
        ? `${ship.name}の改装「${ship.refitJob?.label || job.label || ''}」を取消しました（進捗${Math.round(progress * 100)}%・${refundText}）。艦級・兵装は改装前のままです。`
        : `${ship.name}の修理を取消しました（進捗${Math.round(progress * 100)}%・${refundText}）。損傷はそのまま残ります。` };
  }

  // 施設建設・試掘・港湾/飛行場拡張・鉄道工事の取消（facilityQueue）。
  // 編成取消は既存 cancelUnitFormation が担当し、ここでは弾く。
  // 効果は完了時に一括適用されるため、取消はジョブ除去＋逓減返還のみでよい。
  const CONSTRUCTION_CANCEL_KINDS = ['facility', 'survey', 'baseExpansion', 'railwayConstruction'];
  function cancelConstructionJob(strategicState, jobId, actorSide = null) {
    const idx = (strategicState?.facilityQueue || []).findIndex((q) => q.id === jobId);
    if (idx < 0) return { ok: false, reason: '取消できる工事が見つかりません。' };
    const job = strategicState.facilityQueue[idx];
    if (!CONSTRUCTION_CANCEL_KINDS.includes(job.kind)) {
      return { ok: false, reason: 'この工事はここでは取り消せません（部隊編成は編成取消を使ってください）。' };
    }
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    if (actorSide && actorSide !== job.owner) return { ok: false, reason: '同盟国の工事は取り消せません（同盟国が担当します）。' };
    if (job.kind === 'railwayConstruction') {
      // 鉄道工事は起点・終点とも友好（自軍/同盟/使用権）であることを要求
      // （泰緬鉄道のように起点が同盟国の工事も取消できる。完了処理と同判定）
      const target = (strategicState.bases || []).find((b) => b.id === job.targetBaseId);
      const friendlyTo = (b) => b && (isFriendly(b.owner, job.owner) || b.accessOwner === job.owner);
      if (!friendlyTo(base) || !friendlyTo(target)) {
        return { ok: false, reason: '起点・終点のいずれかを喪失しているため工事取消はできません（工事中断として処理されます）。' };
      }
    } else if (!base || base.owner !== job.owner) {
      return { ok: false, reason: '拠点を喪失しているため工事取消はできません（工事中断として処理されます）。' };
    }
    const { progress, resRate, laborRate } = cancelRefundRates(job);
    const refunded = refundPaidCost(base, job.cost, resRate);
    const manpower = Math.floor((job.cost?.manpower || 0) * laborRate);
    const skilled = Math.floor((job.cost?.skilled || 0) * laborRate);
    let refundedLabor = {};
    if ((manpower > 0 || skilled > 0) && job.owner) {
      refundedLabor = global.SolomonHistorical?.refundManpower?.(strategicState, job.owner, { manpower, skilled }) || {};
    }
    strategicState.facilityQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded,
      refundedManpower: refundedLabor.manpower || 0, refundedSkilled: refundedLabor.skilled || 0,
      summary: `${job.label}の工事を取消しました（進捗${Math.round(progress * 100)}%・${Object.keys(refunded).length || refundedLabor.manpower || refundedLabor.skilled ? `資材約${Math.round(resRate * 100)}%返還` : '返還なし（支払い記録なし）'}）。施工枠が空きます。` };
  }

  // 施設解体見積もり: 表示と実行で同じ判定・返還を使う。
  // 一次産業はLv1が下限（Lv0にすると再建不能で鉱床が永久喪失するため）。
  // 返還は限界建設費の鉄鋼分の30%を屑鉄としてのみ（往復で必ず赤字）。
  function facilityDemolitionQuote(strategicState, base, facilityKey, actorSide = null) {
    const world = global.SolomonStrategicWorld;
    const def = world?.INDUSTRIAL_FACILITY_TYPES?.[facilityKey];
    if (!strategicState || !base || !def) return { ok: false, reason: '産業施設データが見つかりません。', blockers: ['産業施設データが見つかりません。'] };
    const curLv = base.industry?.[facilityKey] || 0;
    const blockers = [];
    if (actorSide && actorSide !== base.owner) blockers.push(`${base.short}は同盟国の拠点です。施設解体は同盟国が担当します。`);
    if (!base.owner || base.owner === 'NEUTRAL') blockers.push(`${base.short}では施設解体はできません。`);
    if (curLv <= 0) blockers.push(`${def.label}はありません。`);
    if (def.category === 'primary' && curLv <= 1) blockers.push(`${def.label}はLv1が下限です（解体すると鉱床・油田を永久に失い再建できません）。`);
    if (base.groundBattle?.active || global.SolomonHistorical?.hostilePresentAt?.(strategicState, base, base.owner)) {
      blockers.push(`${base.short}は地上戦闘中のため解体できません。`);
    }
    const queue = strategicState.facilityQueue || [];
    if (queue.some((q) => q.baseId === base.id && q.kind === 'facility' && q.facilityKey === facilityKey)) {
      blockers.push(`${def.label}の建設・増築工事が進行中です。先に工事を取り消してください。`);
    }
    if (facilityKey === 'militaryFactory' && curLv > 0) {
      const afterEff = Math.max(0, (curLv - 1) - (base.industryDamage?.militaryFactory || 0));
      const afterLines = afterEff <= 0 ? 0 : Math.min(6, Math.max(2, afterEff));
      const running = (strategicState.factoryQueue || []).filter((q) => q.baseId === base.id).length;
      if (running > afterLines) blockers.push(`生産中ジョブ${running}件が解体後のライン上限${afterLines}件を超えます。先に生産を取り消してください。`);
    }
    if (facilityKey === 'civilianFactory' && curLv > 0) {
      const afterEff = Math.max(0, (curLv - 1) - (base.industryDamage?.civilianFactory || 0));
      const afterSlots = Math.min(3, Math.max(1, Math.ceil(afterEff / 2)));
      const running = queue.filter((q) => q.baseId === base.id).length;
      if (running > afterSlots) blockers.push(`工事中ジョブ${running}件が解体後の施工枠${afterSlots}件を超えます。先に工事を取り消してください。`);
    }
    const marginalIron = Math.round((def.cost?.iron || 0) * (curLv > 1 ? 1 + (curLv - 1) * 0.15 : 1));
    // 損傷施設は焼け跡の換金にならないよう損傷度で逓減する
    const dmgLv = Math.min(curLv, Math.max(0, base.industryDamage?.[facilityKey] || 0));
    const damageMul = curLv > 0 ? Math.max(0.1, 1 - 0.7 * (dmgLv / curLv)) : 1;
    const scrapIronBack = Math.floor(marginalIron * 0.3 * damageMul);
    const unlockYear = { syntheticFuel: 1937, aluminumSmelter: 1938 }[facilityKey];
    const warnings = [];
    if (unlockYear && curLv === 1 && (strategicState.eraYear || 1935) < unlockYear) {
      warnings.push(`解体すると${unlockYear}年まで再建できません。`);
    }
    if (facilityKey === 'civilianFactory' && curLv === 1) warnings.push('民需工場がなくなると空襲損傷の自動復旧が止まります。');
    if (facilityKey === 'cementPlant' && curLv === 1 && (base.tier || 2) >= 3) {
      warnings.push('都市型拠点のため、地方建材の固有セメント産出が復活します。');
    }
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, warnings, def, curLv,
      targetLv: Math.max(0, curLv - 1), scrapIronBack };
  }

  function demolishFacility(strategicState, base, facilityKey, actorSide = null) {
    const quote = facilityDemolitionQuote(strategicState, base, facilityKey, actorSide);
    if (!quote.ok) return { ok: false, reason: quote.reason, quote };
    base.industry[facilityKey] = quote.targetLv;
    if (base.industryDamage && (base.industryDamage[facilityKey] || 0) > quote.targetLv) {
      base.industryDamage[facilityKey] = quote.targetLv;
    }
    if (base.industryStatus) delete base.industryStatus[facilityKey];
    recalculateBaseIndustrialCapacity(base);
    const added = quote.scrapIronBack > 0 ? addToBaseMax(base, 'scrapIron', quote.scrapIronBack) : 0;
    return { ok: true, quote, scrapIronBack: added,
      summary: `${base.short}の${quote.def.label}をLv${quote.curLv}からLv${quote.targetLv}へ解体しました${added > 0 ? `（屑鉄${added}を回収）` : ''}。` };
  }

  // 艦艇スクラップ見積もり: 建造費（鉄鋼）を原資に損傷度で逓減し、
  // 屑鉄主体＋少量の鉄鋼・弾薬で返す（建てて壊す循環の利得を抑える）。
  function shipScrapQuote(strategicState, fleet, ship, actorSide = null) {
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    if (!strategicState || !fleet || !ship) return { ok: false, reason: '対象艦が見つかりません。', blockers: ['対象艦が見つかりません。'] };
    const base = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId);
    const blockers = [];
    if (actorSide && fleet.owner !== actorSide) blockers.push('同盟国の艦艇は除籍・解体できません（同盟国が担当します）。');
    if (ship.sunk) blockers.push('撃沈艦は解体できません。');
    if (!base) blockers.push('入港中の艦のみ除籍・解体できます。');
    else {
      if (base.owner !== fleet.owner) blockers.push(`自軍港でのみ除籍・解体できます（現在${base.short}は同盟港）。`);
      if ((base.portLv || 0) < 2 && !base.isDockyard) blockers.push('港湾Lv2以上の自軍港が必要です。');
      if (base.groundBattle?.active) blockers.push(`${base.short}は地上戦闘中のため解体できません。`);
    }
    if (ship.repairJob || ship.refitJob) blockers.push('修理・改装中の艦は解体できません。先に工事を取り消してください。');
    if (ship.pendingDetach || ship.pendingConvoyRouteId) blockers.push('配備変更の予約中です。先に予約を取り消してください。');
    if ((strategicState.autoConvoys || []).some((ac) => ac.fleetId === fleet.id && (ac.active || ac.suspended))) {
      blockers.push('航路船団に配備中です。先に配備を解除してください。');
    }
    if ((strategicState.pendingEncounters || []).some((pe) => (pe.fleetIds || []).includes(fleet.id))) {
      blockers.push('交戦中の艦隊は解体できません。');
    }
    if ((strategicState.airFlights || []).some((fl) => fl.originId === fleet.id)) {
      blockers.push('飛行中の艦載機飛行隊があります。帰投後に解体してください。');
    }
    const logi = getLogi();
    const rest = { ...fleet, ships: (fleet.ships || []).filter((sh) => sh !== ship) };
    const restAlive = rest.ships.filter((sh) => !sh.sunk);
    const cargo = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0;
    const troops = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
    if (cargo > 0 || troops > 0) {
      const cap = restAlive.length && logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(rest) : { maxSupply: 0, maxTroops: 0 };
      if (cargo > (cap.maxSupply || 0) || troops > (cap.maxTroops || 0)) {
        blockers.push('積載中の物資・部隊が残りの輸送容量を超えるため、先に揚陸してください。');
      }
    }
    const entry = (world?.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === ship.classKey);
    const sc = shipApi?.SHIP_CLASSES?.[ship.classKey];
    // カタログ外艦級（改装前主力艦等）は排水量代理。係数はカタログ実績
    // （鉄鋼費/buoyancy ≒7〜12）に合わせ、主力艦が無価値になる逆転を防ぐ。
    const ironBasis = entry?.resourceCost?.iron || Math.round((sc?.buoyancy || 100) * 7.5);
    const severity = shipApi?.getShipEffectiveStats?.(ship)?.severity || 0;
    const rate = Math.max(0.1, 0.35 - severity * 0.06);
    // 徴用系は除籍＝商船返還（船腹返還のみ）。船体スクラップも併給すると
    // 徴用→除籍の循環で屑鉄を増やせるため排他にする。
    const histQ = global.SolomonHistorical;
    const reqCargoTon = Number.isFinite(ship.paidShippingTonnage) && ship.paidShippingTonnage > 0
      ? ship.paidShippingTonnage : (histQ?.requisitionedClassTonnage?.(ship.classKey) || 0);
    const reqTankerTon = Number.isFinite(ship.paidTankerTonnage) && ship.paidTankerTonnage > 0
      ? ship.paidTankerTonnage : (histQ?.requisitionedTankerTonnage?.(ship.classKey) || 0);
    const isRequisitioned = reqCargoTon > 0 || reqTankerTon > 0;
    const scrapIronBack = isRequisitioned ? 0 : Math.floor(ironBasis * rate * 0.8);
    const ironBack = isRequisitioned ? 0 : Math.floor(ironBasis * rate * 0.15);
    const ammoBack = isRequisitioned ? 0 : Math.floor((entry?.resourceCost?.ammo || ironBasis * 0.2) * rate * 0.3);
    const airCount = Object.values(ship.airUnits || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, base, severity, rate,
      scrapIronBack, ironBack, ammoBack, airCount, isRequisitioned, reqCargoTon, reqTankerTon };
  }

  function scrapShip(strategicState, fleetId, shipName, actorSide = null) {
    const fleet = (strategicState?.fleets || []).find((f) => f.id === fleetId);
    const ship = fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName);
    if (!fleet || !ship) return { ok: false, reason: '対象艦が見つかりません。' };
    const quote = shipScrapQuote(strategicState, fleet, ship, actorSide);
    if (!quote.ok) return { ok: false, reason: quote.reason, quote };
    const base = quote.base;
    // 艦載機は収容上限・種別の範囲で基地へ移し、超過分は国家備蓄へ回す
    // （総数を保ち搭乗員損失にしない。容量無視の保管庫化を防ぐ）
    let airMoved = 0, airToPool = 0;
    const airCapTotal = global.SolomonStrategicStockpile?.effectiveAirCap?.(base) ?? ((base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : base.airType === 'seaplane' ? 12 : 0));
    let airRoom = Math.max(0, airCapTotal - Object.values(base.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0));
    const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, fleet.owner);
    Object.entries(ship.airUnits || {}).forEach(([ak, c]) => {
      const n = Math.max(0, Math.floor(c || 0)); if (!n) return;
      const sp = global.SolomonAircraft?.AIRCRAFT_TYPES?.[ak];
      const typeOk = base.airType === 'airfield' || (base.airType === 'seaplane' && sp?.isSeaplane);
      const move = typeOk ? Math.min(n, airRoom) : 0;
      if (move > 0) { base.airUnits = base.airUnits || {}; base.airUnits[ak] = (base.airUnits[ak] || 0) + move; airMoved += move; airRoom -= move; }
      const rest = n - move;
      if (rest > 0 && pool) { pool.aircraft = pool.aircraft || {}; pool.aircraft[ak] = (pool.aircraft[ak] || 0) + rest; airToPool += rest; }
      else if (rest > 0) { base.airUnits = base.airUnits || {}; base.airUnits[ak] = (base.airUnits[ak] || 0) + rest; airMoved += rest; }
    });
    ship.airUnits = {};
    const demandBefore = global.SolomonHistorical?.embarkedCrewDemand?.(strategicState, fleet.owner);
    fleet.ships = (fleet.ships || []).filter((sh) => sh !== ship);
    // 除籍は撃沈ではない: 乗員需要の基準値を下げ、乗員損失に計上させない
    global.SolomonHistorical?.noteShipScrapped?.(strategicState, fleet.owner, ship.classKey, demandBefore);
    const refunded = {};
    [['scrapIron', quote.scrapIronBack], ['iron', quote.ironBack], ['ammo', quote.ammoBack]].forEach(([k, amt]) => {
      if (amt > 0) { const added = addToBaseMax(base, k, amt); if (added > 0) refunded[k] = added; }
    });
    let fleetRemoved = false;
    if (!(fleet.ships || []).some((sh) => !sh.sunk)) {
      const cargoLeft = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
      if (!cargoLeft && !(fleet.troopLoad || []).length) {
        strategicState.fleets = (strategicState.fleets || []).filter((f) => f.id !== fleet.id);
        (strategicState.autoConvoys || []).forEach((ac) => { if (ac.fleetId === fleet.id) { ac.active = false; ac.suspended = false; } });
        fleetRemoved = true;
      }
    } else if (global.SolomonShips?.inferFleetTypeFromShips) {
      fleet.type = global.SolomonShips.inferFleetTypeFromShips(fleet.ships);
    }
    // 徴用系の除籍は商船への返還として扱い、船腹へ戻す（沈没では戻らない。
    // 艦名台帳・生涯枠は消費されたまま）。
    const histApi = global.SolomonHistorical;
    const tonnageBack = (histApi?.refundShippingTonnage?.(strategicState, fleet.owner,
      quote.reqCargoTon || 0) || 0)
      + (histApi?.refundShippingTonnage?.(strategicState, fleet.owner,
        quote.reqTankerTon || 0, 'tanker') || 0);
    const refundText = [refunded.scrapIron ? `屑鉄${refunded.scrapIron}` : '',
      refunded.iron ? `鉄鋼${refunded.iron}` : '', refunded.ammo ? `弾薬${refunded.ammo}` : '',
      tonnageBack ? `船腹${tonnageBack.toLocaleString()}トンを商船へ返還` : '']
      .filter(Boolean).join('・');
    return { ok: true, shipName: ship.name, quote, refunded, tonnageBack, airMoved, airToPool, fleetRemoved,
      summary: `${ship.name}を除籍・解体しました${refundText ? `（${refundText}）` : ''}${airMoved ? `。艦載機${airMoved}機は${base.short}へ移しました` : ''}${airToPool ? `。収容超過の艦載機${airToPool}機は国家備蓄へ回しました` : ''}。乗員は損失計上されません。` };
  }

  // 艦隊解散（編成解散）: 入港中の艦隊を各艦単艦の待機艦隊へ分ける。
  // 全艦スクラップとは別操作。燃料・弾薬・真水は隻数比で按分し合計を保存する。
  function disbandFleet(strategicState, fleetId, actorSide = null) {
    const fleet = (strategicState?.fleets || []).find((f) => f.id === fleetId);
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    if (actorSide && fleet.owner !== actorSide) return { ok: false, reason: '同盟国の艦隊は解散できません（同盟国が担当します）。' };
    const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
    if (alive.length < 2) return { ok: false, reason: '解散できるのは2隻以上の艦隊です（単艦はそのまま運用・除籍してください）。' };
    const base = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId);
    if (!base) return { ok: false, reason: '入港中の艦隊のみ解散できます。' };
    if (!isFriendly(base.owner, fleet.owner) && base.accessOwner !== fleet.owner) {
      return { ok: false, reason: '味方の港でのみ艦隊を解散できます。' };
    }
    if ((strategicState.autoConvoys || []).some((ac) => ac.fleetId === fleet.id && (ac.active || ac.suspended))) {
      return { ok: false, reason: '航路船団は解散できません。先に航路を閉じてください。' };
    }
    if (alive.some((sh) => sh.repairJob || sh.refitJob)) return { ok: false, reason: '修理・改装中の艦がいるため解散できません。先に工事を取り消してください。' };
    if (alive.some((sh) => sh.pendingDetach || sh.pendingConvoyRouteId)) return { ok: false, reason: '配備変更の予約中の艦がいるため解散できません。' };
    if ((strategicState.pendingEncounters || []).some((pe) => (pe.fleetIds || []).includes(fleet.id))) {
      return { ok: false, reason: '交戦中の艦隊は解散できません。' };
    }
    if ((strategicState.airFlights || []).some((fl) => fl.originId === fleet.id)) {
      return { ok: false, reason: '飛行中の艦載機飛行隊があります。帰投後に解散してください。' };
    }
    const cargo = getLogi().getFleetUsedCargoWeight ? getLogi().getFleetUsedCargoWeight(fleet) : 0;
    if (cargo > 0 || (fleet.troopLoad || []).length) {
      return { ok: false, reason: '積載中の物資・部隊があるため解散できません。先に揚陸してください。' };
    }
    const logi = getLogi();
    if (!logi.cloneFleetDef) return { ok: false, reason: '艦隊解散は現在実行できません。画面を閉じて選び直してください。' };
    const total = alive.length;
    const seqBase = (strategicState.autoConvoySeq = (strategicState.autoConvoySeq || 1) + total);
    // 剰余配分で燃料・最大燃料・消費の合計を厳密に保存する（丸め増殖防止）
    const share = (v, i) => { const t = Math.max(0, Math.round(v || 0)); const q = Math.floor(t / total); return q + (i < t - q * total ? 1 : 0); };
    const newFleets = alive.map((ship, i) => {
      const nf = logi.cloneFleetDef({
        id: `disband_${Date.now()}_${seqBase + i}`,
        name: `${ship.name}隊（港待機）`, short: ship.name, owner: fleet.owner,
        type: 'DD', formation: fleet.formation || 'double_column',
        lat: base.lat, lon: base.lon, strategicZoneId: base.zoneId || fleet.strategicZoneId,
        dockedBaseId: base.id, speedMode: fleet.speedMode || 'cruise',
        radioSilence: fleet.radioSilence ?? true,
        fuel: share(fleet.fuel, i), maxFuel: share(fleet.maxFuel, i),
        baseFuelPerHour: Math.max(0, share(fleet.baseFuelPerHour ?? 8, i)),
        maxFuelMultiplier: fleet.maxFuelMultiplier || 1.8,
        ammoPct: fleet.ammoPct ?? 100, waterPct: fleet.waterPct ?? 100,
        ships: [ship]
      }, fleet.maxShips || 20);
      // 索敵情報・兵装転換待ち等を引き継ぎ、解散で状態を消さない
      if (fleet.intel) nf.intel = JSON.parse(JSON.stringify(fleet.intel));
      if (fleet.knownBy) nf.knownBy = JSON.parse(JSON.stringify(fleet.knownBy));
      if (fleet.ordnanceState) nf.ordnanceState = JSON.parse(JSON.stringify(fleet.ordnanceState));
      nf.type = global.SolomonShips?.inferFleetTypeFromShips
        ? global.SolomonShips.inferFleetTypeFromShips(nf.ships) : 'DD';
      return nf;
    });
    strategicState.fleets = (strategicState.fleets || []).filter((f) => f.id !== fleet.id);
    strategicState.fleets.push(...newFleets);
    return { ok: true, fleetName: fleet.name, count: total, baseId: base.id,
      summary: `${fleet.name}を解散し、${total}隻を${base.short}の単艦待機へ分けました。` };
  }

  function disbandFleetQuote(strategicState, fleetId, actorSide = null) {
    const fleet = (strategicState?.fleets || []).find((f) => f.id === fleetId);
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    if (actorSide && fleet.owner !== actorSide) return { ok: false, reason: '同盟国の艦隊は解散できません（同盟国が担当します）。' };
    const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
    if (alive.length < 2) return { ok: false, reason: '解散できるのは2隻以上の艦隊です。' };
    const base = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId);
    if (!base) return { ok: false, reason: '入港中の艦隊のみ解散できます。' };
    if (!isFriendly(base.owner, fleet.owner) && base.accessOwner !== fleet.owner) return { ok: false, reason: '味方の港でのみ艦隊を解散できます。' };
    if ((strategicState.autoConvoys || []).some((ac) => ac.fleetId === fleet.id && (ac.active || ac.suspended))) return { ok: false, reason: '航路船団は解散できません。先に航路を閉じてください。' };
    if (alive.some((sh) => sh.repairJob || sh.refitJob)) return { ok: false, reason: '修理・改装中の艦がいるため解散できません。' };
    if (alive.some((sh) => sh.pendingDetach || sh.pendingConvoyRouteId)) return { ok: false, reason: '配備変更の予約中の艦がいるため解散できません。' };
    if ((strategicState.pendingEncounters || []).some((pe) => (pe.fleetIds || []).includes(fleet.id))) return { ok: false, reason: '交戦中の艦隊は解散できません。' };
    if ((strategicState.airFlights || []).some((fl) => fl.originId === fleet.id)) return { ok: false, reason: '飛行中の艦載機飛行隊があります。帰投後に解散してください。' };
    const cargo = getLogi().getFleetUsedCargoWeight ? getLogi().getFleetUsedCargoWeight(fleet) : 0;
    if (cargo > 0 || (fleet.troopLoad || []).length) return { ok: false, reason: '積載中の物資・部隊があるため解散できません。先に揚陸してください。' };
    return { ok: true, reason: '', count: alive.length, baseId: base.id };
  }

  const strategicEconomyExports = {
    syncBaseFuelTotal, migrateStrategicBasesTo12Resources,
    exportStrategicSaveData, importStrategicSaveData, getBaseResourceNetDelta, getBaseResourceBreakdown, getBaseUpkeepConsumption, addToBaseMax, ensureGarrisonUnit, getNationalLogisticsSummary,
    getDockedRepairShipBonus, getDockedProvisionShipMul,
    processBaseIndustryAndRefining, simulateBaseIndustry, AUTO_REPAIR_CEMENT_COST, innateCementOf, getBaseFacilityLimit, getMachineToolNeed, getMachineToolFactor, getEffectivePrimaryProd, effectiveIndustryLv, getFactoryMaxLines, getFacilityConstructionSlots, recalculateBaseIndustrialCapacity,
    startFacilityConstruction, facilityConstructionQuote, startDepositSurvey, depositSurveyQuote, baseExpansionQuote: (...a)=>global.SolomonHistorical?.baseExpansionQuote?.(...a), startBaseExpansion: (...a)=>global.SolomonHistorical?.startBaseExpansion?.(...a),
    quoteShipRefit, startShipRefit, startShipRepair, startShipConstruction, startMerchantConstruction, cancelMerchantConstruction,
    requisitionedTransportQuote, startRequisitionedTransport, cancelRequisitionedTransport, ensureUsedShipNames, nextPooledShipName,
    cancelShipConstruction, cancelShipRepairOrRefit, cancelConstructionJob,
    facilityDemolitionQuote, demolishFacility, shipScrapQuote, scrapShip, disbandFleet, disbandFleetQuote,
    processStrategicTurn, resolveDelegatedBattle,
    extractTacticalScenarioFromStrategic, applyTacticalOutcomeToStrategic
  };

  global.SolomonStrategicEconomy = strategicEconomyExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, strategicEconomyExports);
})(window);