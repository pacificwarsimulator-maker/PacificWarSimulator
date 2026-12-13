(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(owner) && owner !== 'NEUTRAL' && (owner === side || Boolean(getLogi().isAlliedFaction?.(owner, side)));

  function syncBaseFuelTotal(base) {
    if (!base) return;
    if (typeof base.heavyOil === 'number' || typeof base.diesel === 'number' || typeof base.avgas === 'number') {
      base.fuel = Math.max(0, Math.round((base.heavyOil || 0) + (base.diesel || 0) + (base.avgas || 0)));
    }
  }

  function addToBaseMax(base, key, amount) {
    if (!base || amount <= 0) return;
    const logi = getLogi();
    const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
    base[key] = Math.min(maxS[key] || 99999, (base[key] || 0) + amount);
  }

  function ensureGarrisonUnit(base, owner, defaultName, defaultMp = 800) {
    if (!Array.isArray(base.groundUnits)) base.groundUnits = [];
    let unit = base.groundUnits.find((u) => isFriendly(u.owner, owner) && !u.marching);
    if (!unit) {
      unit = { id: `${base.id}_garrison_${Date.now()}`, name: defaultName, owner, category: 'infantry', manpower: defaultMp, orgPct: 100, equipment: {} };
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
    const ind = base.industry || {};
    const p = Math.max(1, base.portLv || 1), airLv = base.airbaseLv || 0, isDockyard = Boolean(base.isDockyard);

    if (!base.prodPerTurn) base.prodPerTurn = {};
    base.prodPerTurn.crudeOil = (ind.oilField || 0) * 130;
    base.prodPerTurn.heavyOil = (ind.oilField || 0) >= 4 ? Math.round((ind.oilField || 0) * 9) : 0;
    base.prodPerTurn.ironOre = (ind.ironMine || 0) * 120;
    base.prodPerTurn.coal = (ind.coalMine || 0) * 80;
    base.prodPerTurn.bauxite = (ind.bauxiteMine || 0) * 105;

    if (typeof base.innateCementProd !== 'number') {
      base.innateCementProd = Math.max(15, (base.prodPerTurn.cement || 15) - (ind.cementPlant || 0) * 75);
    }
    base.prodPerTurn.cement = base.innateCementProd + (ind.cementPlant || 0) * 75;

    if (!base.maxStock) base.maxStock = {};
    Object.assign(base.maxStock, {
      crudeOil: p * 1200 + (ind.oilField || 0) * 1500 + (ind.refinery || 0) * 1200,
      heavyOil: p * 1100 + airLv * 250 + (ind.refinery || 0) * 900,
      diesel:   p * 750 + airLv * 180 + (ind.refinery || 0) * 600,
      avgas:    p * 650 + airLv * 450 + (ind.refinery || 0) * 600,
      ironOre:  p * 1100 + (ind.ironMine || 0) * 1500 + (ind.steelWorks || 0) * 1200,
      iron:     p * 950 + (isDockyard ? 1200 : 0) + (ind.steelWorks || 0) * 1000 + (ind.militaryFactory || 0) * 500,
      bauxite:  p * 950 + (ind.bauxiteMine || 0) * 1400 + (ind.aluminumSmelter || 0) * 1100,
      aluminum: p * 750 + (ind.aluminumSmelter || 0) * 900 + (ind.militaryFactory || 0) * 450,
      cement:   p * 850 + (ind.cementPlant || 0) * 900,
      coal:     p * 1000 + (ind.coalMine || 0) * 1600 + (ind.steelWorks || 0) * 800,
      ammo:     p * 1100 + airLv * 450 + (ind.ammoFactory || 0) * 900,
      food:     base.maxStock.food || (p * 1000 + airLv * 350),
      water:    base.maxStock.water || (p * 900 + airLv * 300),
      fuel:     p * 1800 + airLv * 600
    });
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

    st.bases.forEach((b) => {
      const ref = freshMap.get(b.id);
      if (ref) {
        ['lat', 'lon', 'zoneId', 'terrainSize', 'battleTerrain', 'waterSource', 'isPort', 'canLand', 'tier', 'maxAirType', 'maxAirbaseLv'].forEach((k) => {
          if (b[k] === undefined) b[k] = ref[k];
        });
        if (!Array.isArray(b.routes) || !b.routes.length) b.routes = ref.routes.map((rt) => ({ ...rt, waypoints: [...(rt.waypoints || [])] }));
        if (!Array.isArray(b.landRoutes) || !b.landRoutes.length) b.landRoutes = ref.landRoutes.map((lr) => ({ ...lr }));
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
      if (ref?.industry?.coalMine && !b.industry?.coalMine) { b.industry={...(b.industry||{}),coalMine:ref.industry.coalMine}; if(b.prodPerTurn)b.prodPerTurn.coal=ref.industry.coalMine*140; if(b.maxStock)b.maxStock.coal=Math.max(b.maxStock.coal||0,ref.maxStock?.coal||0); }
      if (ref && !b.prodPerTurn) b.prodPerTurn = { ...ref.prodPerTurn };
      if (typeof b.innateCementProd !== 'number') {
        b.innateCementProd = ref?.innateCementProd ?? Math.max(15, (b.prodPerTurn?.cement || 15) - (b.industry?.cementPlant || 0) * 75);
      }
      if (!b.resourceCaps && world.buildInitialResourceCaps) b.resourceCaps = world.buildInitialResourceCaps(b.industry || {});
      if (!Array.isArray(b.discoveredDepositIds)) b.discoveredDepositIds = [];
      if (!b.industryStatus) b.industryStatus = {};
      recalculateBaseIndustrialCapacity(b);
      syncBaseFuelTotal(b);
      logi.ensureBaseIntel?.(b);
    });

    freshBases.forEach((fb) => { if (!existingIds.has(fb.id)) st.bases.push(fb); });
  }

  const STATIC_BASE_KEYS = new Set([
    'lat', 'lon', 'zoneId', 'terrainSize', 'battleTerrain', 'waterSource', 'isPort', 'canLand',
    'tier', 'maxAirType', 'maxAirbaseLv', 'routes', 'landRoutes', 'maxStock',
    'innateCementProd', 'prodPerTurn'
  ]);

  function exportStrategicSaveData(strategicState) {
    if (!strategicState) return '{}';
    const slimBases = (strategicState.bases || []).map((b) => {
      const out = {};
      Object.keys(b).forEach((k) => { if (!STATIC_BASE_KEYS.has(k)) out[k] = b[k]; });
      return out;
    });
    return JSON.stringify({ ...strategicState, saveFormatVersion: 2, savedAt: new Date().toISOString(), bases: slimBases });
  }

  function importStrategicSaveData(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.bases) || !Array.isArray(parsed.fleets) || !parsed.bases.length) {
      throw new Error('セーブデータの形式が正しくありません（拠点・艦隊データがありません）。');
    }
    migrateStrategicBasesTo12Resources(parsed);
    global.SolomonHistorical?.ensureHistoricalSystems?.(parsed);
    return parsed;
  }

  // 駐留部隊・航空隊の維持消費（1ターン=3日）。糧食・真水は兵員、航燃・弾薬は航空機数に比例
  function getBaseUpkeepConsumption(base) {
    const manpower = (base?.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    const aircraft = Object.values(base?.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
    const cityUse = Math.round((base?.population || 0) * 0.15); // 都市人口（万人）の糧食・真水消費
    return {
      food: Math.round(manpower / 500) + cityUse, water: Math.round(manpower / 500) + cityUse,
      ammo: Math.round(manpower / 2000 + aircraft * 0.4), avgas: Math.round(aircraft * 0.8)
    };
  }

  // 拠点の1ターン資源収支を「産出（採掘・精製出力）／消費（精製・工場の原料＋維持消費）／純増減」に分解する
  function getBaseResourceBreakdown(base, factions = null) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const resTypes = logi.getAllResourceTypes ? logi.getAllResourceTypes() : [];
    const recipes = world?.REFINING_RECIPES || {};
    const breakdown = {};
    resTypes.forEach((r) => { breakdown[r.key] = { produced: 0, consumed: 0, net: 0 }; });
    if (!base || base.owner === 'NEUTRAL') return breakdown;

    const prodMul = factions?.[base.owner]?.techBonuses?.industryProdMul || 1.0;
    const ind = base.industry || {}, dmg = base.industryDamage || {};
    const addProduced = (k, v) => { if (breakdown[k] && v > 0) breakdown[k].produced += Math.round(v); };
    const addConsumed = (k, v) => { if (breakdown[k] && v > 0) breakdown[k].consumed += Math.round(v); };

    if (base.prodPerTurn) {
      const dmgFactor = (fk) => {
        const lv = ind[fk] || 0;
        return lv > 0 ? Math.max(0, lv - (dmg[fk] || 0)) / lv : 0;
      };
      const primaryFactor = { crudeOil: dmgFactor('oilField'), heavyOil: dmgFactor('oilField'), ironOre: dmgFactor('ironMine'), bauxite: dmgFactor('bauxiteMine'), coal: dmgFactor('coalMine') };
      ['crudeOil', 'heavyOil', 'ironOre', 'bauxite', 'coal', 'food', 'water'].forEach((k) => {
        addProduced(k, (base.prodPerTurn[k] || 0) * (primaryFactor[k] ?? 1) * prodMul);
      });
      const cementEffLv = Math.max(0, (ind.cementPlant || 0) - (dmg.cementPlant || 0));
      addProduced('cement', ((base.innateCementProd || 0) + cementEffLv * 75) * prodMul);
    }

    Object.values(recipes).forEach((rec) => {
      if (rec.facilityKey === 'cementPlant') return;
      const totalLv = ind[rec.facilityKey] || 0;
      if (totalLv <= 0) return;
      const effLv = Math.max(0, totalLv - (dmg[rec.facilityKey] || 0));
      if (effLv <= 0) return;
      const st = base.industryStatus?.[rec.facilityKey];
      const ratio = st ? st.ratio : 1.0;
      if (rec.inputKey && rec.inputPerLv > 0) addConsumed(rec.inputKey, rec.inputPerLv * effLv * ratio);
      Object.entries(rec.outputsPerLv || {}).forEach(([ok, perLv]) => {
        addProduced(ok, perLv * effLv * ratio * prodMul);
      });
    });

    addConsumed('coal', ((ind.steelWorks||0)*70+(ind.syntheticFuel||0)*100)*prodMul);
    Object.entries(getBaseUpkeepConsumption(base)).forEach(([k, v]) => addConsumed(k, v));
    Object.values(breakdown).forEach((row) => { row.net = row.produced - row.consumed; });
    return breakdown;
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
      const bDelta = getBaseResourceNetDelta(b, strategicState.factions);
      resTypes.forEach((r) => { netDelta[r.key] += bDelta[r.key] || 0; });

      const alerts = Object.entries(b.industryStatus || {})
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
    const world = global.SolomonStrategicWorld, logi = getLogi();
    if (!strategicState || !world) return;

    const recipes = world.REFINING_RECIPES || {};
    (strategicState.bases || []).forEach((b) => {
      if (b.owner === 'NEUTRAL') return;
      const prodMul = strategicState.factions?.[b.owner]?.techBonuses?.industryProdMul || 1.0;
      const ind = b.industry || {}, dmg = b.industryDamage || {}, statusMap = {};

      if (b.prodPerTurn) {
        const dmgFactor = (fk) => {
          const lv = ind[fk] || 0;
          return lv > 0 ? Math.max(0, lv - (dmg[fk] || 0)) / lv : 0;
        };
        const primaryFactor = { crudeOil: dmgFactor('oilField'), heavyOil: dmgFactor('oilField'), ironOre: dmgFactor('ironMine'), bauxite: dmgFactor('bauxiteMine'), coal: dmgFactor('coalMine') };
        ['crudeOil', 'heavyOil', 'ironOre', 'bauxite', 'coal', 'food', 'water'].forEach((k) => {
          const baseAdd = (b.prodPerTurn[k] || 0) * (primaryFactor[k] ?? 1);
          if (baseAdd > 0) addToBaseMax(b, k, Math.round(baseAdd * prodMul));
        });
        const innateCement = b.innateCementProd || Math.max(0, (b.prodPerTurn.cement || 0) - (ind.cementPlant || 0) * 75);
        if (innateCement > 0) addToBaseMax(b, 'cement', Math.round(innateCement * prodMul));
      }

      ['oilField', 'ironMine', 'bauxiteMine', 'coalMine'].forEach((fk) => {
        const lv = ind[fk] || 0;
        if (lv <= 0) return;
        const effLv = Math.max(0, lv - (dmg[fk] || 0));
        const resKey = world.INDUSTRIAL_FACILITY_TYPES?.[fk]?.resourceKey;
        const perTurnGain = resKey ? Math.round((b.prodPerTurn?.[resKey] || 0) * prodMul) : 0;
        statusMap[fk] = {
          activeLv: effLv, totalLv: lv, ratio: lv > 0 ? effLv / lv : 0,
          shortageKey: null, shortageLabel: null,
          outputText: resKey ? `${logi.getResourceLabel?.(resKey) || resKey}+${perTurnGain}/T` : ''
        };
      });

      Object.values(recipes).forEach((rec) => {
        const totalLv = ind[rec.facilityKey] || 0;
        if (totalLv <= 0) return;
        const effLv = Math.max(0, totalLv - (dmg[rec.facilityKey] || 0));
        if (effLv <= 0) {
          statusMap[rec.facilityKey] = { activeLv: 0, totalLv, ratio: 0, shortageKey: 'damage', shortageLabel: '空襲損傷停止', outputText: '停止中' };
          return;
        }

        let inputRatio = 1.0, shortageKey = null, shortageLabel = null;
        if (rec.inputKey && rec.inputPerLv > 0) {
          const needInput = Math.round(rec.inputPerLv * effLv), availInput = b[rec.inputKey] || 0;
          if (availInput <= 0) {
            statusMap[rec.facilityKey] = {
              activeLv: effLv, totalLv, ratio: 0, shortageKey: rec.inputKey,
              shortageLabel: `${logi.getResourceLabel?.(rec.inputKey) || rec.inputKey}不足`, outputText: '原料切れ停止'
            };
            return;
          }
          inputRatio = Math.min(1.0, availInput / Math.max(1, needInput));
          if (inputRatio < 0.99) {
            shortageKey = rec.inputKey;
            shortageLabel = `${logi.getResourceLabel?.(rec.inputKey) || rec.inputKey}不足`;
          }
          b[rec.inputKey] = Math.max(0, availInput - Math.min(availInput, Math.round(needInput * inputRatio)));
        }

        const coalNeedPerLv=rec.facilityKey==='steelWorks'?70:rec.facilityKey==='syntheticFuel'?100:0;const coalRatio=coalNeedPerLv>0?Math.min(1,(b.coal||0)/Math.max(1,coalNeedPerLv*effLv)):1;const scale = effLv * inputRatio * coalRatio * prodMul, outParts = [];
        Object.entries(rec.outputsPerLv || {}).forEach(([outKey, perLv]) => {
          const gain = Math.round(perLv * scale);
          if (gain > 0) {
            addToBaseMax(b, outKey, gain);
            outParts.push(`${logi.getResourceLabel?.(outKey) || outKey}+${gain}`);
          }
        });
        statusMap[rec.facilityKey] = {
          activeLv: effLv, totalLv, ratio: Number(((effLv / totalLv) * inputRatio).toFixed(2)),
          shortageKey, shortageLabel, outputText: outParts.join('・') || '稼働中'
        };
      });

      ['militaryFactory', 'civilianFactory'].forEach((fk) => {
        const lv = ind[fk] || 0;
        if (lv <= 0) return;
        const effLv = Math.max(0, lv - (dmg[fk] || 0));
        statusMap[fk] = {
          activeLv: effLv, totalLv: lv, ratio: lv > 0 ? effLv / lv : 0, shortageKey: null, shortageLabel: null,
          outputText: fk === 'militaryFactory' ? `生産枠${Math.min(6, Math.max(2, effLv))}` : `建設枠${Math.min(3, Math.max(1, Math.ceil(effLv / 2)))}`
        };
      });

      b.coal=Math.max(0,(b.coal||0)-Math.round(((ind.steelWorks||0)*70+(ind.syntheticFuel||0)*100)*prodMul));
      b.industryStatus = statusMap;

      const civLv = Math.max(0, (ind.civilianFactory || 0) - (dmg.civilianFactory || 0));
      if (civLv > 0 && (b.cement || 0) >= 30) {
        const damagedKey = Object.keys(dmg).find((fk) => (dmg[fk] || 0) > 0);
        if (damagedKey && rngRandom() < Math.min(0.85, 0.25 * civLv)) {
          dmg[damagedKey] = Math.max(0, dmg[damagedKey] - 1);
          b.cement = Math.max(0, b.cement - 30);
        }
      }
      // 駐留部隊・航空隊の維持消費。糧食不足は組織率低下として表れる
      const upkeep = getBaseUpkeepConsumption(b);
      let starved = false;
      Object.entries(upkeep).forEach(([k, v]) => {
        if (v <= 0) return;
        if ((b[k] || 0) < v && k === 'food') starved = true;
        b[k] = Math.max(0, (b[k] || 0) - v);
      });
      (b.groundUnits || []).forEach((u) => {
        u.orgPct = Math.max(30, Math.min(100, (u.orgPct ?? 100) + (starved ? -3 : 1)));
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
      if (!b || b.owner === 'NEUTRAL') return;
      const ships = (f.ships || []).filter((sh) => !sh.sunk).length;
      if (!ships) return;
      b.heavyOil = Math.max(0, (b.heavyOil || 0) - ships);
      b.food = Math.max(0, (b.food || 0) - ships * 2);
      b.water = Math.max(0, (b.water || 0) - ships * 2);
      syncBaseFuelTotal(b);
    });
  }

  function startShipRefit(ship, presetKey, base, strategicState = null) {
    const shipApi = global.SolomonShips;
    if (!ship || !base || !shipApi) return { ok: false, reason: '艦艇または泊地データが見つかりません。' };
    if (ship.sunk) return { ok: false, reason: '撃沈された艦艇は改装できません。' };
    if (ship.refitJob) return { ok: false, reason: `${ship.name}はすでに改装工事中です（残${ship.refitJob.daysLeft}日）。` };
    if (ship.repairJob) return { ok: false, reason: `${ship.name}は現在修理ドックに入渠中です。` };

    const sc = shipApi.SHIP_CLASSES[ship.classKey], preset = shipApi.REFIT_PRESETS[presetKey];
    if (!sc || !preset) return { ok: false, reason: '指定された改装プリセットが見つかりません。' };
    if (!(sc.refitOptions || []).includes(presetKey)) return { ok: false, reason: `${ship.name}（${sc.name}）はこの改装に対応していません。` };
    if (shipApi.getShipAppliedMods(ship).includes(presetKey)) return { ok: false, reason: 'すでに施工済みの改装です。' };

    const arBonus = getDockedRepairShipBonus(strategicState, base);
    const isFieldMod = preset.kind === 'fieldMod', reqPortLv = isFieldMod ? 2 : 4;
    const effectivePortLv = Math.max(base.portLv || 0, arBonus.hasRepairShip ? 4 : 0);
    if (effectivePortLv < reqPortLv) {
      return { ok: false, reason: `この改装には港湾Lv${reqPortLv}以上の${isFieldMod ? '前線泊地' : '軍港・工廠（または工作艦の随伴停泊）'}が必要です。` };
    }
    const isMajor = Boolean(preset.convertMap);
    const ironCost = isMajor ? 240 : isFieldMod ? 25 : 100, cementCost = isMajor ? 160 : isFieldMod ? 25 : 80, ammoCost = isMajor ? 150 : isFieldMod ? 25 : 80;
    const rawDays = isMajor ? 180 : isFieldMod ? 6 : 18;
    const days = Math.max(3, Math.round(rawDays / arBonus.repairBonus)), hasIron = typeof base.iron === 'number';
    if ((hasIron && base.iron < ironCost) || (base.cement || 0) < cementCost || (base.ammo || 0) < ammoCost) {
      return { ok: false, reason: `${base.short}の資材が不足しています（必要: ${hasIron ? `鉄鋼${ironCost}・` : ''}セメント${cementCost}・弾薬${ammoCost}）。` };
    }

    if (hasIron) base.iron -= ironCost;
    base.cement -= cementCost; base.ammo -= ammoCost;
    ship.refitJob = { presetKey, label: preset.label, kind: preset.kind || 'refit', daysLeft: days, baseId: base.id };
    return { ok: true, label: preset.label, days, assistedByRepairShip: arBonus.hasRepairShip };
  }

  function startShipRepair(ship, base, strategicState = null) {
    const shipApi = global.SolomonShips;
    if (!ship || !base || !shipApi) return { ok: false, reason: '艦艇または港湾が見つかりません。' };
    if (ship.sunk) return { ok: false, reason: '撃沈艦は修理できません。' };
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
    if (hasIron) base.iron -= ironCost;
    base.cement -= cementCost;
    const days = Math.max(2, Math.round(Math.max(3, st.severity * 6) / arBonus.repairBonus));
    ship.repairJob = { daysLeft: days, baseId: base.id };
    return { ok: true, days, assistedByRepairShip: arBonus.hasRepairShip };
  }

  function startShipConstruction(strategicState, base, classKey, customName = '') {
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    if (!strategicState || !base || !world || !shipApi) return { ok: false, reason: '造船システムが初期化されていません。' };
    if (!base.isDockyard || (base.portLv || 0) < 4) return { ok: false, reason: `${base.short}には大型造船ドックがありません。` };

    const eraYear = strategicState.eraYear || 1942;
    const entry = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === classKey && isFriendly(c.owner, base.owner));
    if (!entry) return { ok: false, reason: '該当艦級の建造設計図がありません。' };
    if (eraYear < entry.minYear || (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear, base.owner))) {
      return { ok: false, reason: '年代または対応する技術・戦訓ツリーの設計研究が未完了のため起工できません。' };
    }

    if (!Array.isArray(strategicState.buildQueue)) strategicState.buildQueue = [];
    const historicalCheck=global.SolomonHistorical?.canStartShipConstruction?.(strategicState,base,classKey); if(historicalCheck&&!historicalCheck.ok)return historicalCheck;

    const rc = entry.resourceCost || { iron: entry.cost?.cement || 200, heavyOil: entry.cost?.fuel || 150, ammo: entry.cost?.ammo || 100, cement: 100 };
    if ((base.iron || 0) < (rc.iron || 0) || (base.heavyOil || 0) < (rc.heavyOil || 0) || (base.ammo || 0) < (rc.ammo || 0) || (base.cement || 0) < (rc.cement || 0)) {
      return { ok: false, reason: `${base.short}の建造資材が不足しています（鉄鋼${rc.iron}・重油${rc.heavyOil}・弾薬${rc.ammo}・セメント${rc.cement}）。` };
    }

    global.SolomonHistorical?.consumeShipConstruction?.(strategicState,base,classKey);
    base.iron -= rc.iron || 0; base.heavyOil -= rc.heavyOil || 0; base.ammo -= rc.ammo || 0; base.cement -= rc.cement || 0;
    syncBaseFuelTotal(base);

    const buildSpeedMul = strategicState.factions?.[base.owner]?.techBonuses?.buildSpeedMul || 1.0;
    const effectiveDays = Math.max(15, Math.round(entry.buildDays / (buildSpeedMul*(global.SolomonHistorical?.productionMultiplier?.(strategicState,base.owner,'naval')||1))));
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    const shipName = (customName || '').trim() || `${entry.defaultPrefix}${seq}号`;
    const job = { id: `build_${Date.now()}_${seq}`, baseId: base.id, baseShort: base.short, owner: base.owner, classKey, shipName, daysLeft: effectiveDays, totalDays: effectiveDays };
    strategicState.buildQueue.push(job);
    return { ok: true, job };
  }

  function advanceQueueItems(queue, days) {
    if (!Array.isArray(queue) || !queue.length) return [[], []];
    const done = [], active = [];
    queue.forEach((job) => {
      job.daysLeft = Math.max(0, job.daysLeft - days);
      (job.daysLeft === 0 ? done : active).push(job);
    });
    return [done, active];
  }

  function processFleetOpenSeaMovement(f, strategicState, logs, playerSide) {
    const logi = getLogi();
    const moveSpec = logi.getFleetMovementSpec(f, strategicState.factions?.[f.owner]);
    const speedKt = Math.max(0, moveSpec.speedKt || 0);
    if (speedKt <= 0) return;

    const fuelPerHour = Math.max(1, (moveSpec.fuelPerHour || 8) * 0.35);
    const oilerInfo = logi.getFleetAvailableOilerFuel ? logi.getFleetAvailableOilerFuel(f) : { total: 0 };
    const totalUsableFuel = (f.fuel || 0) + (oilerInfo.total || 0);

    if (totalUsableFuel <= 0) {
      if (f.owner === playerSide && !f.outOfFuelWarned) {
        f.outOfFuelWarned = true;
        logs.push(`【燃料枯渇・航行不能】${f.short}は外洋にて燃料が完全に尽き、機関停止・漂流状態となりました（油槽船団による洋上給油が必要です）。`);
      }
      return;
    }
    f.outOfFuelWarned = false;

    const maxHours = Math.min(72, totalUsableFuel / fuelPerHour);
    let remNm = speedKt * maxHours, movedNm = 0;

    while (remNm > 0.5 && f.waypoints.length) {
      const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
      if (dist <= remNm) {
        f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift();
        remNm -= dist; movedNm += dist;
      } else {
        const r = remNm / dist;
        f.lat += (wp[0] - f.lat) * r; f.lon += (wp[1] - f.lon) * r;
        movedNm += remNm; remNm = 0;
      }
    }

    const usedHours = movedNm / Math.max(1, speedKt);
    const fuelSpent = Math.max(1, Math.round(usedHours * fuelPerHour));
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
  }

  function processStrategicTurn(strategicState) {
    const logi = getLogi(), logs = [], world = global.SolomonStrategicWorld, shipApi = global.SolomonShips, treeApi = global.SolomonTechTree;
    if (!strategicState || !world) return { logs, pendingEncounters: [], triggeredEvents: [] };

    const days = strategicState.strategicTurnDays || 3, nextTurn = (strategicState.currentTurn || 1) + 1;
    // ターンごとにシードを固定し、同じセーブ＋同じ操作からは同じ結果になるようにする
    if (global.SolomonRng && strategicState.rngSeed) global.SolomonRng.setSeed((strategicState.rngSeed + nextTurn * 7919) >>> 0);
    strategicState.currentTurn = nextTurn;
    const dateInfo = world.getStrategicDateInfo(nextTurn, days);
    strategicState.eraYear = dateInfo.year; strategicState.eraMonth = dateInfo.month;
    const playerSide = strategicState.playerSide || 'JP', triggeredEvents = [];
    global.SolomonStrategicStockpile.ensureStrategicStockpile(strategicState);
    // 陸上部隊の行軍・地上戦を1ターン=72時間分進める
    for (let h = 0; h < 72; h++) { const r = global.SolomonGround?.processHourlyGroundOperations?.(strategicState); if (r?.logs) logs.push(...r.logs); }

    // 航空作戦はショートシナリオと同じシステムで1時間刻みに解決する。
    // プレイヤーが発進させた攻撃隊・索敵隊（airFlights）と、敵AIの基地・空母航空隊が同じ経路を通る。
    if (!Array.isArray(strategicState.airFlights)) strategicState.airFlights = [];
    if (!Array.isArray(strategicState.combatMarkers)) strategicState.combatMarkers = [];
    strategicState.combatMarkers = [];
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
      const reconEvents = strategicState.airFlights.length ? (logi.evaluateReconVisibility?.(strategicState.fleets, strategicState.bases, phase, hourTurn, strategicState.airFlights, strategicState.intelCatalog, strategicState.factions, { observers: [playerSide, ...(logi.ALL_FACTIONS || []).filter((fc) => logi.areFactionsAtWar?.(fc, playerSide, dateInfo.year, dateInfo.month))] }) || []) : [];
      reconEvents.forEach((ev) => { if (ev?.text) logs.push(ev.text); });
    }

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
            if (hullPart) hullPart.hp = Math.max(45, hullPart.hp - 35);
          }
        }
        if (ev.id === 'ev_1937_marco_polo' && shipApi?.SHIP_CLASSES?.asahi_ar) {
          const alreadyHasAsahi = (strategicState.fleets || []).some((fl) => (fl.ships || []).some((s) => s.classKey === 'asahi_ar'));
          const yokosuka = (strategicState.bases || []).find((b) => b.id === 'yokosuka') || (strategicState.bases || []).find((b) => b.owner === 'JP' && (b.portLv || 0) >= 3);
          if (!alreadyHasAsahi && yokosuka) {
            const asahiShip = shipApi.ensureShipState({ name: '朝日', classKey: 'asahi_ar', mods: [], airUnits: {} });
            strategicState.fleets.push(logi.cloneFleetDef({
              id: `jp_asahi_ar_${Date.now()}`, name: '特務艦 朝日（工作艦隊）', short: '工作艦朝日', owner: 'JP',
              type: 'TP', formation: 'double_column', lat: yokosuka.lat, lon: yokosuka.lon,
              strategicZoneId: yokosuka.zoneId || 'zone_home_islands', dockedBaseId: yokosuka.id, speedMode: 'cruise', radioSilence: true,
              fuel: 1200, maxFuel: 1200, baseFuelPerHour: 8, maxFuelMultiplier: 1.5, ships: [asahiShip]
            }, logi.getEraMaxShips(dateInfo.year, false, strategicState.factions?.JP)));
            logs.push(`【特別艦編入】日中戦争勃発に伴い、旧式戦艦を改造した工作艦「朝日」が${yokosuka.short}へ入港・編入されました（前線泊地での修理・改装支援が可能）。`);
          }
        }
        logs.push(`【歴史イベント・${ev.year}年${ev.month}月】${ev.title} — ${ev.desc}${rewardPts > 0 ? `（戦訓ポイント +${rewardPts}pt 獲得）` : ''}`);
      }
    });

    processBaseIndustryAndRefining(strategicState);
    processFleetUpkeep(strategicState);
    global.SolomonStrategicTrade?.processTradeContracts(strategicState, logs);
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
    global.SolomonHistorical?.processHistoricalSystems?.(strategicState, dateInfo, logs);
    global.SolomonStrategicTransport?.processAidChiangRoutes(strategicState, dateInfo, logs);
    global.SolomonStrategicTransport?.processLandConvoyRoutes(strategicState, logs);
    global.SolomonStrategicTransport?.processRailwayNetworkDistribution(strategicState);

    if (treeApi?.advanceFactionResearchAndDoctrine) {
      logs.push(...treeApi.advanceFactionResearchAndDoctrine(strategicState, days, false));
      treeApi.advanceFactionResearchAndDoctrine(strategicState, days, true);
    }

    const [doneFacBuilds, remFacBuilds] = advanceQueueItems(strategicState.facilityQueue, days);
    strategicState.facilityQueue = remFacBuilds;
    doneFacBuilds.forEach((job) => {
      const targetBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
      if (!targetBase) return;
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
      } else if (job.kind === 'survey') {
        const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[targetBase.id];
        if (dep) {
          if (!Array.isArray(targetBase.discoveredDepositIds)) targetBase.discoveredDepositIds = [];
          if (!targetBase.discoveredDepositIds.includes(dep.id)) targetBase.discoveredDepositIds.push(dep.id);
          if (!targetBase.resourceCaps) targetBase.resourceCaps = {};
          targetBase.resourceCaps[dep.facilityKey] = Math.max(targetBase.resourceCaps[dep.facilityKey] || 0, dep.newMaxLv || 12);
          if (!targetBase.industry) targetBase.industry = {};
          targetBase.industry[dep.facilityKey] = Math.max(targetBase.industry[dep.facilityKey] || 0, dep.unlockLv || 1);
          recalculateBaseIndustrialCapacity(targetBase);
          if (isFriendly(targetBase.owner, playerSide)) {
            logs.push(`【大鉱床発見・開鉱】${targetBase.short}にて「${dep.name}」の試掘に成功！${world.INDUSTRIAL_FACILITY_TYPES?.[dep.facilityKey]?.label || ''}Lv.${targetBase.industry[dep.facilityKey]}が稼働開始（最大Lv.${dep.newMaxLv}まで拡張可能）！`);
          }
        }
      } else {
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
      if (!facBase || !isFriendly(facBase.owner, job.owner)) {
        if (job.owner === playerSide) logs.push(`【生産中断】${job.baseShort}が敵軍に占領されたため「${job.itemName}」の生産は中止されました。`);
        return;
      }
      const pool = global.SolomonStrategicStockpile.ensureStrategicStockpile(strategicState);
      const bucket = job.kind === 'aircraft' ? pool.aircraft : pool.weapons;
      bucket[job.itemKey] = (bucket[job.itemKey] || 0) + job.lotSize;
      if (job.owner === playerSide) logs.push(`【工場生産完了】${job.baseShort}工場にて「${job.itemName}」${job.lotSize}${job.unitLabel}が竣工し、国家備蓄プールへ入庫しました。`);
    });

    const [doneJobs, remJobs] = advanceQueueItems(strategicState.buildQueue, days);
    strategicState.buildQueue = remJobs;
    doneJobs.forEach((job) => {
      const homeBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
      if (!homeBase || !shipApi) return;
      if (!isFriendly(homeBase.owner, job.owner)) {
        if (job.owner === playerSide) logs.push(`【建造中断】${homeBase.short}が敵軍に占領されたため「${job.shipName}」の建造は中止されました。`);
        return;
      }
      const sc = shipApi.SHIP_CLASSES[job.classKey], isSub = sc?.role === 'SS';
      const newShip = shipApi.ensureShipState({ name: job.shipName, classKey: job.classKey, mods: [], airUnits: {} });
      const maxShips = logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner]);
      const hostFleet = (strategicState.fleets || []).find((f) => f.owner === job.owner && f.dockedBaseId === homeBase.id
        && (isSub ? f.type === 'SS' : f.type !== 'SS' && f.type !== 'TP')
        && (f.ships || []).filter((sh) => !sh.sunk).length < maxShips);
      if (hostFleet) {
        hostFleet.ships.push(newShip);
        if (job.owner === playerSide) logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工し、${hostFleet.short}へ編入されました！`);
        return;
      }
      strategicState.fleets.push(logi.cloneFleetDef({
        id: `commissioned_${Date.now()}_${Math.floor(rngRandom() * 999)}`, name: `${job.shipName}隊`, short: job.shipName, owner: job.owner,
        type: isSub ? 'SS' : (sc?.role || 'DD'), formation: 'double_column', lat: homeBase.lat, lon: homeBase.lon,
        strategicZoneId: homeBase.zoneId || 'zone_home_islands', dockedBaseId: homeBase.id, speedMode: 'cruise', radioSilence: true,
        fuel: 1200, maxFuel: 1200, baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
      }, logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner])));
      if (job.owner === playerSide) {
        logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工・入港就役しました${(sc?.airCap || 0) > 0 ? '（艦載機未搭載・本土泊地にて備蓄プールから配備可）' : ''}！`);
      }
    });

    global.SolomonStrategicTransport?.processAutoConvoyRoutes(strategicState, logs);

    (strategicState.fleets || []).forEach((f) => {
      (f.ships || []).forEach((sh) => {
        if (sh.sunk) return;
        if (sh.refitJob && (sh.refitJob.daysLeft = Math.max(0, sh.refitJob.daysLeft - days)) === 0) {
          const { presetKey: pk, label: lbl, kind } = sh.refitJob, preset = shipApi.REFIT_PRESETS?.[pk];
          if (preset?.convertMap?.[sh.classKey]) {
            sh.classKey = preset.convertMap[sh.classKey];
            sh.refits = (sh.refits || []).filter((m) => m !== pk);
            if (!sh.airUnits) sh.airUnits = {};
          } else if (kind === 'fieldMod') {
            sh.fieldMods = Array.from(new Set([...(sh.fieldMods || []), pk]));
          } else {
            sh.refits = Array.from(new Set([...(sh.refits || []), pk]));
          }
          sh.mods = shipApi.getShipAppliedMods(sh);
          sh.parts = shipApi.createShipParts(sh.classKey, sh.mods);
          sh.refitJob = null;
          if (f.owner === playerSide) logs.push(`【兵装改装完了】${sh.name}の「${lbl}」工事が完了しました！`);
        }
        if (sh.repairJob && (sh.repairJob.daysLeft = Math.max(0, sh.repairJob.daysLeft - days)) === 0) {
          (sh.parts || []).forEach((p) => Object.assign(p, { hp: 100, fire: 0, flood: 0, submerged: false }));
          sh.listDeg = 0; sh.counterFloodCount = 0; sh.landingCraftLost = 0; sh.repairJob = null;
          if (f.owner === playerSide) logs.push(`【修理完了】${sh.name}の損傷復旧工事が完了し戦列へ復帰しました！`);
        }
      });
      f.type = shipApi.inferFleetTypeFromShips ? shipApi.inferFleetTypeFromShips(f.ships) : f.type;

      const hasBusyShip = (f.ships || []).some((sh) => !sh.sunk && (sh.refitJob || sh.repairJob));
      if (f.waypoints?.length && !hasBusyShip) {
        if (f.dockedBaseId) f.dockedBaseId = null;
        processFleetOpenSeaMovement(f, strategicState, logs, playerSide);
        const nearestZone = (world.STRATEGIC_SEA_ZONES || []).map((z) => ({ z, d: logi.calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) })).sort((a, b) => a.d - b.d)[0]?.z;
        if (nearestZone) f.strategicZoneId = nearestZone.id;
      }

      if (f.dockedBaseId) {
        const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId && isFriendly(b.owner, f.owner));
        if (dockBase && (dockBase.portLv || 0) >= 1) {
          f.lat = dockBase.lat; f.lon = dockBase.lon;
          logi.resupplyFleetAtBase(f, dockBase, nextTurn);
        } else f.dockedBaseId = null;
      }
    });

    const pendingEncounters = [];
    (world.STRATEGIC_SEA_ZONES || []).forEach((zone) => {
      const zoneFleets = (strategicState.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const axisFleets = zoneFleets.filter((f) => logi.getAllianceKey(f.owner) === 'AXIS'), alliesFleets = zoneFleets.filter((f) => logi.getAllianceKey(f.owner) === 'ALLIES');
      if (!axisFleets.length || !alliesFleets.length || !axisFleets.some((af) => alliesFleets.some((bf) => logi.areFactionsAtWar(af.owner, bf.owner, dateInfo.year, dateInfo.month)))) return;

      const isActionable = (f) => { if (f.type !== 'TP') return true; logi.ensureFleetIntel(f); return Boolean(f.tacticalCommand && logi.hasConvoyEscortShip(f)); };
      if (axisFleets.some(isActionable) && alliesFleets.some(isActionable)) {
        pendingEncounters.push({ zoneId: zone.id, zoneName: zone.name, tacticalTheaterId: zone.tacticalTheaterId, axisFleets: axisFleets.map((f) => f.id), alliesFleets: alliesFleets.map((f) => f.id) });
      } else {
        logs.push(...(logi.resolveStrategicCommerceRaiding?.(strategicState, [zone], dateInfo.year, dateInfo.month)?.logs || []));
      }
    });

    return { logs, dateInfo, pendingEncounters, triggeredEvents };
  }

  function findOpenSeaCoord(lat, lon, baseList = []) {
    const mapApi = global.SolomonMap;
    if (!mapApi?.isPointOnLand || !mapApi.isPointOnLand(lat, lon, baseList)) return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
    for (let step = 1; step <= 18; step++) {
      const d = step * 0.08;
      for (const [dLat, dLon] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, d], [d, -d], [-d, -d]]) {
        const cLat = lat + dLat, cLon = lon + dLon;
        if (!mapApi.isPointOnLand(cLat, cLon, baseList)) return [Number(cLat.toFixed(3)), Number(cLon.toFixed(3))];
      }
    }
    return [Number(lat.toFixed(3)), Number(lon.toFixed(3))];
  }

  function extractTacticalScenarioFromStrategic(strategicState, zoneId) {
    const logi = getLogi(), world = global.SolomonStrategicWorld;
    const zone = (world?.STRATEGIC_SEA_ZONES || []).find((z) => z.id === zoneId) || { id: zoneId, lat: -8.55, lon: 158.45, tacticalTheaterId: 'solomon_1942_08' };
    const isSolomons = zone.tacticalTheaterId === 'solomon_1942_08';
    if (isSolomons && !strategicState?.fleets?.length) {
      return logi.createBattleState({ eraYear: strategicState?.eraYear || 1942, eraMonth: strategicState?.eraMonth || 8, playerSide: strategicState?.playerSide || 'JP', mode: 'tactical', sourceZoneId: zone.id });
    }

    const theaterBases = isSolomons ? undefined : [];
    const localFleets = (strategicState?.fleets || []).filter((f) => !f.dockedBaseId && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk)).map((f, idx) => {
      const c = JSON.parse(JSON.stringify(f)), isAxis = logi.getAllianceKey(c.owner) === 'AXIS';
      const [safeLat, safeLon] = findOpenSeaCoord((isAxis ? -8.65 : -9.15) + (idx % 4) * 0.06, (isAxis ? 159.45 : 159.95) + Math.floor(idx / 4) * 0.08, theaterBases || logi.bases);
      return Object.assign(c, { lat: safeLat, lon: safeLon, waypoints: [], collisionIsland: null });
    });

    return logi.createBattleState({
      mode: 'tactical', scenarioId: zone.tacticalTheaterId || zone.id, sourceZoneId: zone.id,
      eraYear: strategicState?.eraYear || 1942, eraMonth: strategicState?.eraMonth || 8,
      playerSide: strategicState?.playerSide || 'JP', currentTurn: 1, maxTurn: 72,
      factions: strategicState?.factions, intelCatalog: strategicState?.intelCatalog, bases: theaterBases, fleets: localFleets
    });
  }

  function resolveDelegatedBattle(strategicState, zoneId) {
    const logi = getLogi(), tacticalState = extractTacticalScenarioFromStrategic(strategicState, zoneId);
    if (!tacticalState) return { ok: false, reason: '対象海域の戦術データ生成に失敗しました。' };

    for (let h = 1; h <= 24; h++) {
      const info = logi.getTurnInfo(h, 24);
      logi.runEnemyAI?.(tacticalState, info);
      if (global.SolomonAircraft?.processAirFlightsTurn && tacticalState.airFlights.length) {
        tacticalState.airFlights = global.SolomonAircraft.processAirFlightsTurn(tacticalState.airFlights, tacticalState.fleets, tacticalState.bases, info.phase, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, h).flights;
      }
      logi.evaluateSurfaceEngagements?.(tacticalState.fleets, info.phase, h, tacticalState.playerSide, tacticalState.factions, tacticalState.intelCatalog, tacticalState.eraYear, tacticalState.eraMonth);
      global.SolomonGround?.processHourlyGroundOperations?.(tacticalState, info);
      if (global.SolomonShips?.processShipTurnDamage) {
        tacticalState.fleets.forEach((f) => { (f.ships || []).forEach((sh) => { if (!sh.sunk) global.SolomonShips.processShipTurnDamage(sh); }); f.ships = (f.ships || []).filter((sh) => !sh.sunk); });
        tacticalState.fleets = tacticalState.fleets.filter((f) => f.ships.length > 0);
      }
    }

    const outcome = logi.evaluateScenarioOutcome ? logi.evaluateScenarioOutcome(tacticalState) : null;
    applyTacticalOutcomeToStrategic(strategicState, tacticalState);
    return { ok: true, outcome };
  }

  function applyTacticalOutcomeToStrategic(strategicState, tacticalState) {
    const logi = getLogi();
    if (!strategicState || !tacticalState) return { zoneId: null, survivingCount: 0, lostCount: 0 };
    const sourceZoneId = tacticalState.sourceZoneId || 'zone_solomons';
    const allTacFleets = [...(tacticalState.fleets || []), ...(tacticalState.withdrawnFleets || [])], tacMap = new Map(allTacFleets.map((f) => [f.id, f]));
    const participatedIds = new Set((strategicState.fleets || []).filter((sf) => (!sf.dockedBaseId && sf.strategicZoneId === sourceZoneId) || tacMap.has(sf.id)).map((sf) => sf.id));

    let survivingCount = 0, lostCount = 0;
    const updatedFleets = [];
    (strategicState.fleets || []).forEach((sf) => {
      if (!participatedIds.has(sf.id)) { updatedFleets.push(sf); return; }
      const tf = tacMap.get(sf.id);
      if (!tf) { lostCount += (sf.ships || []).filter((sh) => !sh.sunk).length; return; }
      const prevAlive = (sf.ships || []).filter((sh) => !sh.sunk).length, alive = (tf.ships || []).filter((sh) => !sh.sunk);
      lostCount += Math.max(0, prevAlive - alive.length); survivingCount += alive.length;
      if (!alive.length) return;
      Object.assign(sf, { ships: alive, fuel: tf.fuel, ammoPct: tf.ammoPct, waterPct: tf.waterPct, cargoLoad: tf.cargoLoad, troopLoad: tf.troopLoad, dockedBaseId: null });
      if (tf.type === 'TP') sf.tacticalCommand = Boolean(tf.tacticalCommand) && logi.hasConvoyEscortShip(sf);
      logi.ensureFleetIntel(sf); updatedFleets.push(sf);
    });

    allTacFleets.forEach((tf) => {
      if (updatedFleets.some((sf) => sf.id === tf.id)) return;
      const alive = (tf.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      const c = Object.assign(JSON.parse(JSON.stringify(tf)), { ships: alive, strategicZoneId: sourceZoneId, dockedBaseId: null, waypoints: [], withdrawDest: null });
      logi.ensureFleetIntel(c); updatedFleets.push(c); survivingCount += alive.length;
    });
    strategicState.fleets = updatedFleets;

    if (Array.isArray(tacticalState.bases) && tacticalState.bases.length && Array.isArray(strategicState.bases)) {
      const tacBaseMap = new Map(tacticalState.bases.map((b) => [b.id, b]));
      strategicState.bases.forEach((sb) => { const tb = tacBaseMap.get(sb.id); if (tb) { sb.owner = tb.owner; sb.runwayDamage = tb.runwayDamage || 0; if (tb.airUnits) sb.airUnits = { ...tb.airUnits }; } });
    }
    if (tacticalState.factions) strategicState.factions = JSON.parse(JSON.stringify(tacticalState.factions));
    if (tacticalState.intelCatalog) strategicState.intelCatalog = JSON.parse(JSON.stringify(tacticalState.intelCatalog));
    strategicState.pendingEncounters = (strategicState.pendingEncounters || []).filter((e) => e.zoneId !== sourceZoneId);
    return { zoneId: sourceZoneId, survivingCount, lostCount };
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
    const civLv = base?.industry?.civilianFactory || 0;
    return Math.min(3, Math.max(1, Math.ceil(civLv / 2)));
  }

  function startFacilityConstruction(strategicState, base, facilityKey) {
    const world = global.SolomonStrategicWorld;
    const def = world?.INDUSTRIAL_FACILITY_TYPES?.[facilityKey];
    if (!strategicState || !base || !def) return { ok: false, reason: '産業施設データが見つかりません。' };
    if (!base.owner || base.owner === 'NEUTRAL') return { ok: false, reason: `${base.short}では産業施設を建設できません。` };
    if (!Array.isArray(strategicState.facilityQueue)) strategicState.facilityQueue = [];

    const curLv = base.industry?.[facilityKey] || 0;
    const maxLv = getBaseFacilityLimit(base, facilityKey);
    const unlockYear = { syntheticFuel: 1937, aluminumSmelter: 1938 }[facilityKey];
    if (unlockYear && (strategicState.eraYear || 1935) < unlockYear && curLv <= 0) {
      return { ok: false, reason: `${def.label}の新規建設は${unlockYear}年以降の国家事業です（現在${strategicState.eraYear || 1935}年）。` };
    }
    if (curLv <= 0 && !def.canBuildNew) {
      return { ok: false, reason: `${base.short}には${def.label}を新規建設できる天然資源がありません。` };
    }
    if (curLv >= maxLv) return { ok: false, reason: `${base.short}の${def.label}は規模上限（Lv.${maxLv}）に達しています。` };

    const baseQueue = strategicState.facilityQueue.filter((q) => q.baseId === base.id);
    if (baseQueue.some((q) => q.kind !== 'survey' && q.facilityKey === facilityKey)) {
      return { ok: false, reason: `${base.short}では${def.label}の建設・増築工事がすでに進行中です。` };
    }
    const maxSlots = getFacilityConstructionSlots(base);
    if (baseQueue.length >= maxSlots) {
      return { ok: false, reason: `${base.short}の建設施工枠（最大${maxSlots}件同時）が満杯です。` };
    }

    const isExpand = curLv > 0;
    const costScale = isExpand ? (1 + curLv * 0.15) : 1.0;
    const needCement = Math.round((def.cost?.cement || 200) * costScale);
    const needIron = Math.round((def.cost?.iron || 150) * costScale);
    if ((base.cement || 0) < needCement || (base.iron || 0) < needIron) {
      return { ok: false, reason: `${base.short}の建設資材が不足しています（必要: セメント${needCement}・鉄鋼${needIron}）。` };
    }

    base.cement -= needCement;
    base.iron -= needIron;

    const civLv = base.industry?.civilianFactory || 0;
    const prodMul = strategicState.factions?.[base.owner]?.techBonuses?.industryProdMul || 1.0;
    const civSpeedBonus = 1 + Math.min(0.45, civLv * 0.08);
    const effectiveDays = Math.max(24, Math.round(
      (isExpand ? (def.expandDays || 90) : (def.buildDays || 150)) / (Math.sqrt(prodMul) * civSpeedBonus)
    ));
    const job = {
      id: `facility_${Date.now()}_${Math.floor(rngRandom() * 9999)}`,
      kind: 'facility', baseId: base.id, baseShort: base.short, owner: base.owner,
      facilityKey, label: `${def.label} Lv.${curLv + 1}`, targetLv: curLv + 1,
      daysLeft: effectiveDays, totalDays: effectiveDays,
      cost: { cement: needCement, iron: needIron }
    };
    strategicState.facilityQueue.push(job);
    return { ok: true, job };
  }

  function startDepositSurvey(strategicState, base) {
    const world = global.SolomonStrategicWorld;
    const deposit = world?.POTENTIAL_MAJOR_DEPOSITS?.[base?.id];
    if (!strategicState || !base || !deposit) return { ok: false, reason: 'この拠点には試掘対象の大規模鉱床がありません。' };
    if (!base.owner || base.owner === 'NEUTRAL') return { ok: false, reason: `${base.short}では地質試掘を実施できません。` };
    if (!Array.isArray(strategicState.facilityQueue)) strategicState.facilityQueue = [];
    if ((base.discoveredDepositIds || []).includes(deposit.id)) {
      return { ok: false, reason: `${deposit.name}はすでに発見・開鉱済みです。` };
    }
    const eraYear = strategicState.eraYear || 1935;
    if (eraYear < deposit.minYear) {
      return { ok: false, reason: `${deposit.name}の試掘は${deposit.minYear}年以降に実施できます。` };
    }

    const baseQueue = strategicState.facilityQueue.filter((q) => q.baseId === base.id);
    if (baseQueue.some((q) => q.kind === 'survey')) {
      return { ok: false, reason: `${base.short}では地質試掘がすでに進行中です。` };
    }
    const maxSlots = getFacilityConstructionSlots(base);
    if (baseQueue.length >= maxSlots) {
      return { ok: false, reason: `${base.short}の建設施工枠（最大${maxSlots}件同時）が満杯です。` };
    }

    const cost = deposit.surveyCost || { cement: 160, iron: 140, diesel: 90 };
    const needCement = cost.cement || 0, needIron = cost.iron || 0, needDiesel = cost.diesel || 0;
    if ((base.cement || 0) < needCement || (base.iron || 0) < needIron || (base.diesel || 0) < needDiesel) {
      return { ok: false, reason: `${base.short}の試掘資材が不足しています（必要: セメント${needCement}・鉄鋼${needIron}・軽油${needDiesel}）。` };
    }

    base.cement -= needCement;
    base.iron -= needIron;
    base.diesel -= needDiesel;
    syncBaseFuelTotal(base);

    const effectiveDays = Math.max(1, deposit.surveyDays || 90);
    const job = {
      id: `survey_${Date.now()}_${Math.floor(rngRandom() * 9999)}`,
      kind: 'survey', baseId: base.id, baseShort: base.short, owner: base.owner,
      depositId: deposit.id, facilityKey: deposit.facilityKey,
      label: `${deposit.name} 地質試掘`,
      daysLeft: effectiveDays, totalDays: effectiveDays,
      cost: { cement: needCement, iron: needIron, diesel: needDiesel }
    };
    strategicState.facilityQueue.push(job);
    return { ok: true, job, deposit };
  }

  const strategicEconomyExports = {
    syncBaseFuelTotal, recalculateBaseIndustrialCapacity, migrateStrategicBasesTo12Resources,
    exportStrategicSaveData, importStrategicSaveData, getBaseResourceNetDelta, getBaseResourceBreakdown, getBaseUpkeepConsumption, addToBaseMax, getNationalLogisticsSummary,
    getDockedRepairShipBonus, getDockedProvisionShipMul,
    processBaseIndustryAndRefining, getBaseFacilityLimit,
    startFacilityConstruction, startDepositSurvey, startBaseExpansion: (...a)=>global.SolomonHistorical?.startBaseExpansion?.(...a),
    startShipRefit, startShipRepair, startShipConstruction,
    processStrategicTurn, resolveDelegatedBattle,
    extractTacticalScenarioFromStrategic, applyTacticalOutcomeToStrategic
  };

  global.SolomonStrategicEconomy = strategicEconomyExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, strategicEconomyExports);
})(window);