(function(global) {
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
        ['lat', 'lon', 'zoneId', 'terrainSize', 'waterSource', 'isPort', 'canLand', 'tier', 'maxAirType', 'maxAirbaseLv'].forEach((k) => {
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
    'lat', 'lon', 'zoneId', 'terrainSize', 'waterSource', 'isPort', 'canLand',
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
    return parsed;
  }

  // 駐留部隊・航空隊の維持消費（1ターン=3日）。糧食・真水は兵員、航燃・弾薬は航空機数に比例
  function getBaseUpkeepConsumption(base) {
    const manpower = (base?.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    const aircraft = Object.values(base?.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
    return {
      food: Math.round(manpower / 500), water: Math.round(manpower / 500),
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
      const primaryFactor = { crudeOil: dmgFactor('oilField'), heavyOil: dmgFactor('oilField'), ironOre: dmgFactor('ironMine'), bauxite: dmgFactor('bauxiteMine') };
      ['crudeOil', 'heavyOil', 'ironOre', 'bauxite', 'food', 'water'].forEach((k) => {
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
        const primaryFactor = { crudeOil: dmgFactor('oilField'), heavyOil: dmgFactor('oilField'), ironOre: dmgFactor('ironMine'), bauxite: dmgFactor('bauxiteMine') };
        ['crudeOil', 'heavyOil', 'ironOre', 'bauxite', 'food', 'water'].forEach((k) => {
          const baseAdd = (b.prodPerTurn[k] || 0) * (primaryFactor[k] ?? 1);
          if (baseAdd > 0) addToBaseMax(b, k, Math.round(baseAdd * prodMul));
        });
        const innateCement = b.innateCementProd || Math.max(0, (b.prodPerTurn.cement || 0) - (ind.cementPlant || 0) * 75);
        if (innateCement > 0) addToBaseMax(b, 'cement', Math.round(innateCement * prodMul));
      }

      ['oilField', 'ironMine', 'bauxiteMine'].forEach((fk) => {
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

        const scale = effLv * inputRatio * prodMul, outParts = [];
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

      b.industryStatus = statusMap;

      const civLv = Math.max(0, (ind.civilianFactory || 0) - (dmg.civilianFactory || 0));
      if (civLv > 0 && (b.cement || 0) >= 30) {
        const damagedKey = Object.keys(dmg).find((fk) => (dmg[fk] || 0) > 0);
        if (damagedKey && Math.random() < Math.min(0.85, 0.25 * civLv)) {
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

  // === 宣戦布告（年代固定の交戦判定に加え、プレイヤーの意思による開戦を記録する） ===
  function isAtWar(strategicState, sideA, sideB) {
    const logi = getLogi();
    if ((strategicState.declaredWars || []).some((w) => (w.a === sideA && w.b === sideB) || (w.a === sideB && w.b === sideA))) return true;
    return Boolean(logi.areFactionsAtWar?.(sideA, sideB, strategicState.eraYear || 1935, strategicState.eraMonth || 1));
  }
  function declareWar(strategicState, sideA, sideB, logs = []) {
    if (!Array.isArray(strategicState.declaredWars)) strategicState.declaredWars = [];
    if (isAtWar(strategicState, sideA, sideB)) return { ok: false, reason: 'すでに交戦状態です。' };
    strategicState.declaredWars.push({ a: sideA, b: sideB, year: strategicState.eraYear || 1935, month: strategicState.eraMonth || 1 });
    if (strategicState.diplomacy?.[sideB]) strategicState.diplomacy[sideB].relation = -100;
    (strategicState.tradeContracts || []).forEach((c) => {
      if ((c.owner === sideA && c.partner === sideB) || (c.owner === sideB && c.partner === sideA)) c.status = 'suspended';
    });
    logs.push(`【宣戦布告】${sideA}は${sideB}に対して宣戦を布告しました。両国間の貿易契約は停止し、関係は決裂しました。`);
    return { ok: true };
  }

  // === 貿易契約（外交画面で交渉、対価は民需工場の輸出余力） ===
  function getExportCapacity(strategicState, owner = 'JP') {
    const civLv = (strategicState.bases || []).filter((b) => b.owner === owner)
      .reduce((a, b) => a + Math.max(0, (b.industry?.civilianFactory || 0) - (b.industryDamage?.civilianFactory || 0)), 0);
    return civLv * 60;
  }
  function getTradeContractCost(strategicState, owner = 'JP') {
    const prices = global.SolomonStrategicWorld?.TRADE_PRICES || {};
    return Math.round((strategicState.tradeContracts || []).filter((c) => c.owner === owner && c.status === 'active')
      .reduce((a, c) => a + c.amountPerTurn * (prices[c.resourceKey] || 1), 0));
  }
  function getTradeCap(strategicState, partner, resourceKey) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const baseCap = world?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    if (!baseCap) return 0;
    const playerSide = strategicState.playerSide || 'JP';
    if (logi.areFactionsAtWar?.(playerSide, partner, strategicState.eraYear || 1935, strategicState.eraMonth || 1)) return 0;
    const relation = strategicState.diplomacy?.[partner]?.relation ?? 0;
    return Math.round(baseCap * Math.max(0.2, Math.min(1.5, 1 + relation / 200)));
  }
  function setTradeContract(strategicState, partner, resourceKey, amountPerTurn) {
    const world = global.SolomonStrategicWorld;
    const owner = strategicState.playerSide || 'JP';
    if (!Array.isArray(strategicState.tradeContracts)) strategicState.tradeContracts = [];
    const cap = getTradeCap(strategicState, partner, resourceKey);
    const amount = Math.max(0, Math.min(cap, Math.round(amountPerTurn / 50) * 50));
    const existing = strategicState.tradeContracts.find((c) => c.owner === owner && c.partner === partner && c.resourceKey === resourceKey);
    const prevAmount = existing?.amountPerTurn || 0;
    if (existing) existing.amountPerTurn = amount;
    else if (amount > 0) strategicState.tradeContracts.push({ id: `trade_${partner}_${resourceKey}`, owner, partner, resourceKey, amountPerTurn: amount, status: 'active' });
    const cost = getTradeContractCost(strategicState, owner), capacity = getExportCapacity(strategicState, owner);
    if (cost > capacity) {
      if (existing) existing.amountPerTurn = prevAmount;
      else strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => !(c.partner === partner && c.resourceKey === resourceKey));
      return { ok: false, reason: `輸出余力不足（必要${cost} / 余力${capacity}）。民需工場を増やすか他の契約を減らしてください。` };
    }
    strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => c.amountPerTurn > 0);
    return { ok: true, amount, cap, cost, capacity };
  }
  function processTradeContracts(strategicState, logs = []) {
    const logi = getLogi();
    (strategicState.tradeContracts || []).forEach((c) => {
      if (c.status !== 'active' || c.amountPerTurn <= 0) return;
      if (isAtWar(strategicState, c.owner, c.partner)) {
        c.status = 'suspended';
        if (c.owner === (strategicState.playerSide || 'JP')) logs.push(`【貿易遮断】${c.partner}との${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸入契約は交戦により停止しました。`);
        return;
      }
      // 輸入分は自国港へ備蓄上限に比例して配分する（一港集中による上限廃棄を防ぐ）
      const ports = (strategicState.bases || []).filter((b) => b.owner === c.owner && (b.portLv || 0) >= 3);
      const capTotal = ports.reduce((a, b) => a + (b.maxStock?.[c.resourceKey] || 0), 0);
      if (ports.length && capTotal > 0) {
        ports.forEach((b) => {
          const share = Math.round(c.amountPerTurn * (b.maxStock?.[c.resourceKey] || 0) / capTotal);
          if (share > 0) { addToBaseMax(b, c.resourceKey, share); syncBaseFuelTotal(b); }
        });
      }
    });
  }

  // === 援蒋ルート稼働・遮断・諜報探知処理 ===
  function processAidChiangRoutes(strategicState, dateInfo, logs = []) {
    const world = global.SolomonStrategicWorld, logi = getLogi(), airApi = global.SolomonAircraft;
    if (!strategicState || !world?.AID_CHIANG_ROUTES) return;

    if (!strategicState.aidRoutes) {
      strategicState.aidRoutes = world.createInitialAidRouteStates(dateInfo.year);
    }

    const bases = strategicState.bases || [];
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const chongqing = baseMap.get('chongqing');
    if (!chongqing || chongqing.owner !== 'CN') return;

    const playerSide = strategicState.playerSide || 'JP';
    const isPastDate = (y, m) => dateInfo.year > y || (dateInfo.year === y && dateInfo.month >= m);
    const sigintBonus = strategicState.factions?.JP?.techBonuses?.sigintBonus || 0;
    const jpFleets = (strategicState.fleets || []).filter((f) => isFriendly(f.owner, 'JP') && (f.ships || []).some((s) => !s.sunk));
    const jpAirBases = bases.filter((b) => isFriendly(b.owner, 'JP') && (b.airbaseLv || 0) >= 1);

    world.AID_CHIANG_ROUTES.forEach((def) => {
      const st = strategicState.aidRoutes[def.id] || (strategicState.aidRoutes[def.id] = {
        id: def.id, discoveredByJP: Boolean(def.initiallyKnown), blocked: false, active: false, totalDelivered: 0
      });

      const started = isPastDate(def.startYear, def.startMonth);
      const ended = def.endYear && isPastDate(def.endYear, def.endMonth);
      if (!started || ended) {
        if (ended && st.active && !st.blocked && st.discoveredByJP && playerSide === 'JP') {
          st.blocked = true;
          logs.push(`【援蒋ルート遮断】戦局の推移により「${def.name}」の物資輸送が停止しました。`);
        }
        st.active = false;
        return;
      }

      if (def.id === 'aid_hump_airlift') {
        const burmaSt = strategicState.aidRoutes.aid_burma_road;
        if (burmaSt && burmaSt.active && !burmaSt.blocked) {
          st.active = false;
          return;
        }
      }

      const blockedByAxis = (def.chokepointIds || []).some((bid) => {
        const b = baseMap.get(bid);
        return b && logi.getAllianceKey?.(b.owner) === 'AXIS';
      });

      if (blockedByAxis) {
        if (!st.blocked && st.discoveredByJP && playerSide === 'JP') {
          logs.push(`【援蒋ルート遮断】要衝の制圧により「${def.name}」の物資輸送路を遮断しました！`);
        }
        st.blocked = true;
        st.active = false;
        return;
      }

      if (st.blocked && !blockedByAxis) {
        st.blocked = false;
        if (st.discoveredByJP && playerSide === 'JP') {
          logs.push(`【援蒋ルート再開】連合軍・中国軍が「${def.name}」の補給輸送を再開しました。`);
        }
      }
      st.active = true;

      if (!st.discoveredByJP) {
        const timeReveal = isPastDate(def.autoRevealYear, def.autoRevealMonth);
        const checkIds = Array.from(new Set([...(def.chokepointIds || []), ...(def.pathNodeIds || [])]));
        const scoutNear = checkIds.some((bid) => {
          const tb = baseMap.get(bid);
          if (!tb) return false;
          return jpFleets.some((f) => logi.calcNauticalMiles(f.lat, f.lon, tb.lat, tb.lon) <= 220)
            || jpAirBases.some((ab) => logi.calcNauticalMiles(ab.lat, ab.lon, tb.lat, tb.lon) <= 160 + (ab.airbaseLv || 1) * 80);
        });
        const sigintRoll = Math.random() < (0.04 + sigintBonus * 0.25);

        if (timeReveal || scoutNear || sigintRoll) {
          st.discoveredByJP = true;
          if (playerSide === 'JP') {
            const reason = scoutNear ? '前線部隊・航空偵察の報告' : sigintRoll ? '大本営通信傍受・暗号解析' : '現地特務機関・領事館の諜報報告';
            logs.push(`【諜報探知・援蒋ルート判明】${reason}により、新たに「${def.name}」（${def.desc}）を通じた対重慶軍需物資流入の実態を把握しました！`);
          }
        }
      }

      const dstBase = baseMap.get(def.destBaseId) || chongqing;
      const targetBase = isFriendly(dstBase.owner, 'CN') ? dstBase : chongqing;
      Object.entries(def.supplyPerTurn || {}).forEach(([rk, amt]) => {
        addToBaseMax(targetBase, rk, amt);
        st.totalDelivered = (st.totalDelivered || 0) + amt;
      });
      syncBaseFuelTotal(targetBase);

      if (def.airSupportKey && Math.random() < (def.airSupportChance || 0.1) && airApi?.initBaseAirUnits) {
        airApi.initBaseAirUnits(targetBase);
        const curAir = Object.values(targetBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const cap = (targetBase.airbaseLv || 1) * 24;
        if (curAir + 3 <= cap) {
          targetBase.airUnits[def.airSupportKey] = (targetBase.airUnits[def.airSupportKey] || 0) + 3;
        }
      }
    });
  }

  function processRailwayNetworkDistribution(strategicState) {
    const logi = getLogi(), railways = global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS || [];
    if (!strategicState || !railways.length) return;

    const lockedExportPairs = new Set();
    (strategicState.landConvoys || []).forEach((lc) => {
      if (!lc.active) return;
      (lc.resources || []).forEach((rk) => lockedExportPairs.add(`${lc.fromBaseId}:${rk}`));
    });

    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const flowRules = [
      { key: 'crudeOil', needFac: 'refinery', batch: 160 },
      { key: 'ironOre',  needFac: 'steelWorks', batch: 180 },
      { key: 'bauxite',  needFac: 'aluminumSmelter', batch: 140 },
      { key: 'iron',     needFac: 'ammoFactory', batch: 110 },
      { key: 'heavyOil', needPort: true, batch: 120 },
      { key: 'diesel',   needPort: true, batch: 80 },
      { key: 'avgas',    needAir: true, batch: 80 },
      { key: 'ammo',     needPort: true, batch: 120 },
      { key: 'cement',   needPort: true, batch: 100 },
      { key: 'food',     needPort: true, batch: 120 }
    ];

    railways.forEach((rw) => {
      const a = baseMap.get(rw.from), b = baseMap.get(rw.to);
      if (!a || !b || a.owner === 'NEUTRAL' || b.owner === 'NEUTRAL' || !isFriendly(a.owner, b.owner)) return;

      flowRules.forEach((rule) => {
        const k = rule.key;
        const aWant = (rule.needFac && (a.industry?.[rule.needFac] || 0) > 0) || (rule.needPort && a.isPort) || (rule.needAir && (a.airbaseLv || 0) >= 3);
        const bWant = (rule.needFac && (b.industry?.[rule.needFac] || 0) > 0) || (rule.needPort && b.isPort) || (rule.needAir && (b.airbaseLv || 0) >= 3);

        let src = null, dst = null;
        if (bWant && !aWant && (a[k] || 0) > 80) { src = a; dst = b; }
        else if (aWant && !bWant && (b[k] || 0) > 80) { src = b; dst = a; }
        else if ((a[k] || 0) - (b[k] || 0) > 220) { src = a; dst = b; }
        else if ((b[k] || 0) - (a[k] || 0) > 220) { src = b; dst = a; }
        if (!src || !dst || lockedExportPairs.has(`${dst.id}:${k}`)) return;

        const maxDst = (logi.getBaseMaxStock ? logi.getBaseMaxStock(dst) : dst.maxStock)?.[k] || 99999;
        const send = Math.min(rule.batch, Math.floor((src[k] || 0) * 0.45), Math.max(0, maxDst - (dst[k] || 0)));
        if (send >= 15) {
          src[k] = Math.max(0, (src[k] || 0) - send);
          dst[k] = (dst[k] || 0) + send;
          syncBaseFuelTotal(src);
          syncBaseFuelTotal(dst);
        }
      });
    });
  }

  function findLandTransportPath(strategicState, fromBaseId, toBaseId, ownerSide) {
    const logi = getLogi();
    const bases = strategicState?.bases || [];
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const start = baseMap.get(fromBaseId), goal = baseMap.get(toBaseId);
    if (!start || !goal || fromBaseId === toBaseId) return null;
    if (!isFriendly(start.owner, ownerSide) || !isFriendly(goal.owner, ownerSide)) return null;

    const distScore = new Map([[fromBaseId, 0]]);
    const prev = new Map();
    const visited = new Set();
    const queue = [fromBaseId];

    while (queue.length > 0) {
      queue.sort((a, b) => (distScore.get(a) ?? Infinity) - (distScore.get(b) ?? Infinity));
      const curId = queue.shift();
      if (visited.has(curId)) continue;
      visited.add(curId);
      if (curId === toBaseId) break;

      const curBase = baseMap.get(curId);
      (curBase?.landRoutes || []).forEach((lr) => {
        const nextBase = baseMap.get(lr.to);
        if (!nextBase || !isFriendly(nextBase.owner, ownerSide)) return;
        const isRail = lr.terrain === 'railway';
        const nm = Math.max(10, lr.nm || logi.calcNauticalMiles(curBase.lat, curBase.lon, nextBase.lat, nextBase.lon) || 80);
        const weight = isRail ? (nm / 4.5) : (nm * (lr.terrain === 'jungle' ? 2.4 : 1.2));
        const cand = (distScore.get(curId) ?? Infinity) + weight;
        if (cand < (distScore.get(lr.to) ?? Infinity)) {
          distScore.set(lr.to, cand);
          prev.set(lr.to, { fromId: curId, nm, isRail, terrain: lr.terrain || 'railway' });
          queue.push(lr.to);
        }
      });
    }

    if (!prev.has(toBaseId)) return null;
    const nodeIds = [toBaseId], edges = [];
    let cur = toBaseId;
    while (cur !== fromBaseId) {
      const step = prev.get(cur);
      edges.unshift({ fromId: step.fromId, toId: cur, nm: step.nm, isRail: step.isRail, terrain: step.terrain });
      nodeIds.unshift(step.fromId);
      cur = step.fromId;
    }

    const totalNm = edges.reduce((a, e) => a + e.nm, 0);
    const allRail = edges.every((e) => e.isRail), hasRail = edges.some((e) => e.isRail);
    const effDistPerTurn = allRail ? 900 : hasRail ? 550 : 240;
    const transitTurns = Math.max(1, Math.ceil(totalNm / effDistPerTurn));
    const batchCapacity = allRail ? 600 : hasRail ? 380 : 220;

    return {
      nodeIds, edges, totalNm, allRail, hasRail, transitTurns, batchCapacity,
      pathSummary: nodeIds.map((id) => baseMap.get(id)?.short || id).join(' → ')
    };
  }

  function createLandConvoyRoute(strategicState, params) {
    if (!strategicState) return { ok: false, reason: '戦略データが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    const fromBase = (strategicState.bases || []).find((b) => b.id === params.fromBaseId);
    const toBase = (strategicState.bases || []).find((b) => b.id === params.toBaseId);
    if (!fromBase || !toBase || fromBase.id === toBase.id) return { ok: false, reason: '積出拠点と集約先拠点を異なる陸続きの拠点に指定してください。' };
    if (!isFriendly(fromBase.owner, playerSide) || !isFriendly(toBase.owner, playerSide)) return { ok: false, reason: '自軍・同盟軍の拠点間でのみ陸路輸送を設定できます。' };

    const pathInfo = findLandTransportPath(strategicState, fromBase.id, toBase.id, playerSide);
    if (!pathInfo) return { ok: false, reason: `${fromBase.short}から${toBase.short}まで支配下の陸路・鉄道網で接続されていません（海路は定期船団を使用してください）。` };

    const resources = Array.isArray(params.resources) && params.resources.length ? params.resources : ['ironOre', 'iron', 'crudeOil'];
    const reserveMin = Math.max(0, Math.min(2000, Math.round(Number(params.reserveMin) || 0)));
    const oneWay = Boolean(params.oneWay);

    if (!Array.isArray(strategicState.landConvoys)) strategicState.landConvoys = [];
    strategicState.landConvoys = strategicState.landConvoys.filter((lc) => !(lc.fromBaseId === fromBase.id && lc.toBaseId === toBase.id));

    const route = {
      id: `landconvoy_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: `${fromBase.short}→${toBase.short} ${pathInfo.allRail ? '鉄道貨物便' : '陸路輸送便'}`,
      owner: playerSide, fromBaseId: fromBase.id, toBaseId: toBase.id, resources, reserveMin, oneWay,
      allRail: pathInfo.allRail, totalNm: pathInfo.totalNm, transitTurns: pathInfo.transitTurns, batchCapacity: pathInfo.batchCapacity,
      pathNodeIds: pathInfo.nodeIds, pathSummary: pathInfo.pathSummary, inTransitCargo: null, etaTurns: 0, active: true
    };
    strategicState.landConvoys.push(route);
    return { ok: true, route, pathInfo };
  }

  function removeLandConvoyRoute(strategicState, landConvoyId) {
    if (!strategicState || !Array.isArray(strategicState.landConvoys)) return false;
    const before = strategicState.landConvoys.length;
    strategicState.landConvoys = strategicState.landConvoys.filter((lc) => lc.id !== landConvoyId);
    return strategicState.landConvoys.length < before;
  }

  function processLandConvoyRoutes(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || !Array.isArray(strategicState.landConvoys)) return;
    const playerSide = strategicState.playerSide || 'JP';
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));

    const remaining = [];
    strategicState.landConvoys.forEach((lc) => {
      if (!lc.active) { remaining.push(lc); return; }
      const fromBase = baseMap.get(lc.fromBaseId), toBase = baseMap.get(lc.toBaseId);
      if (!fromBase || !toBase || !isFriendly(fromBase.owner, lc.owner) || !isFriendly(toBase.owner, lc.owner)) {
        lc.active = false;
        if (lc.owner === playerSide) logs.push(`【陸路輸送停止】${lc.name}の拠点が敵軍に占領されたため輸送を停止しました。`);
        remaining.push(lc);
        return;
      }

      const pathCheck = findLandTransportPath(strategicState, fromBase.id, toBase.id, lc.owner);
      if (!pathCheck) {
        lc.active = false;
        if (lc.owner === playerSide) logs.push(`【陸路遮断】${lc.name}の経由路線が分断されたため輸送を停止しました。`);
        remaining.push(lc);
        return;
      }
      lc.pathNodeIds = pathCheck.nodeIds;
      lc.pathSummary = pathCheck.pathSummary;
      lc.transitTurns = pathCheck.transitTurns;
      lc.batchCapacity = pathCheck.batchCapacity;

      const deliverToDest = (cargoMap) => {
        const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(toBase) : (toBase.maxStock || {});
        const delivered = [];
        Object.entries(cargoMap || {}).forEach(([k, amt]) => {
          if (amt <= 0) return;
          const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
          const add = Math.min(amt, room);
          if (add > 0) {
            toBase[k] = (toBase[k] || 0) + add;
            delivered.push(`${logi.getResourceLabel?.(k) || k}+${add}`);
          }
          const left = amt - add;
          if (left > 0) fromBase[k] = (fromBase[k] || 0) + left;
        });
        syncBaseFuelTotal(fromBase);
        syncBaseFuelTotal(toBase);
        return delivered;
      };

      if (lc.inTransitCargo) {
        lc.etaTurns = Math.max(0, (lc.etaTurns || 1) - 1);
        if (lc.etaTurns <= 0) {
          const delivered = deliverToDest(lc.inTransitCargo);
          lc.inTransitCargo = null;
          if (delivered.length && lc.owner === playerSide) {
            logs.push(`【${lc.allRail ? '鉄道輸送到着' : '陸路輸送到着'}】${fromBase.short}発の貨物便が${toBase.short}へ到着（${delivered.join('・')}）。`);
          }
          if (lc.oneWay) return;
        } else {
          remaining.push(lc);
          return;
        }
      }

      const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(toBase) : (toBase.maxStock || {});
      const resKeys = (lc.resources || []).filter((k) => {
        const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
        const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
        return avail >= 10 && room >= 10;
      });

      if (resKeys.length > 0) {
        let remCap = lc.batchCapacity || 450;
        const perKey = Math.max(20, Math.floor(remCap / resKeys.length));
        const loaded = {};
        let totalLoaded = 0;

        resKeys.forEach((k) => {
          if (remCap <= 0) return;
          const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
          const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
          const take = Math.min(avail, room, perKey, remCap);
          if (take > 0) {
            fromBase[k] = Math.max(0, (fromBase[k] || 0) - take);
            loaded[k] = take;
            remCap -= take;
            totalLoaded += take;
          }
        });
        syncBaseFuelTotal(fromBase);

        if (totalLoaded > 0) {
          if (lc.transitTurns <= 1) {
            const delivered = deliverToDest(loaded);
            if (delivered.length && lc.owner === playerSide) {
              logs.push(`【${lc.allRail ? '鉄道直通輸送' : '陸路輸送完了'}】${fromBase.short}→${toBase.short}へ物資を輸送完了（${delivered.join('・')}）。`);
            }
            if (lc.oneWay) return;
          } else {
            lc.inTransitCargo = loaded;
            lc.etaTurns = lc.transitTurns - 1;
            const sentText = Object.entries(loaded).map(([k, v]) => `${logi.getResourceLabel?.(k) || k}${v}`).join('・');
            if (lc.owner === playerSide) {
              logs.push(`【${lc.allRail ? '鉄道貨物発送' : '陸路輸送発送'}】${fromBase.short}から${toBase.short}へ発送（${sentText}／到着まであと${lc.etaTurns}T）。`);
            }
          }
        }
      }

      remaining.push(lc);
    });
    strategicState.landConvoys = remaining;
  }

  function createAutoConvoyRoute(strategicState, params) {
    if (!strategicState) return { ok: false, reason: '戦略データが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    const fleet = (strategicState.fleets || []).find((f) => f.id === params.fleetId && f.owner === playerSide);
    if (!fleet) return { ok: false, reason: '割り当てる輸送船団が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: false, reason: '自動往復航路には輸送船団・油槽船団（TP）のみ割り当て可能です。' };

    const fromBase = (strategicState.bases || []).find((b) => b.id === params.fromBaseId);
    const toBase = (strategicState.bases || []).find((b) => b.id === params.toBaseId);
    if (!fromBase || !toBase || fromBase.id === toBase.id) return { ok: false, reason: '積出拠点と揚陸拠点を異なる港湾に指定してください。' };
    if (fromBase.isPort === false || (fromBase.portLv || 0) <= 0 || toBase.isPort === false || (toBase.portLv || 0) <= 0) {
      return { ok: false, reason: '自動海上輸送の両端には港湾施設（港Lv1以上）を持つ拠点を指定してください。' };
    }
    if (!isFriendly(fromBase.owner, playerSide) || !isFriendly(toBase.owner, playerSide)) {
      return { ok: false, reason: '自軍・同盟軍の港湾拠点のみ指定できます。' };
    }

    if (!Array.isArray(strategicState.autoConvoys)) strategicState.autoConvoys = [];
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.fleetId !== fleet.id);

    const oneWay = Boolean(params.oneWay);
    const route = {
      id: `autoconvoy_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: `${fromBase.short}${oneWay ? '→' : '⇔'}${toBase.short} ${oneWay ? '片道輸送便' : '定期船団'}`,
      owner: playerSide, fleetId: fleet.id, fromBaseId: fromBase.id, toBaseId: toBase.id,
      outboundResources: Array.isArray(params.outboundResources) && params.outboundResources.length ? params.outboundResources : ['crudeOil', 'ironOre', 'bauxite'],
      returnResources: oneWay ? [] : (Array.isArray(params.returnResources) ? params.returnResources : ['ammo', 'cement']),
      oneWay, phase: 'outbound', departedTurn: -1, active: true
    };
    strategicState.autoConvoys.push(route);
    return { ok: true, route };
  }

  function removeAutoConvoyRoute(strategicState, convoyId) {
    if (!strategicState || !Array.isArray(strategicState.autoConvoys)) return false;
    const before = strategicState.autoConvoys.length;
    strategicState.autoConvoys = strategicState.autoConvoys.filter((c) => c.id !== convoyId);
    return strategicState.autoConvoys.length < before;
  }

  function processAutoConvoyRoutes(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || !Array.isArray(strategicState.autoConvoys)) return;
    const playerSide = strategicState.playerSide || 'JP', curTurn = strategicState.currentTurn || 1;

    strategicState.autoConvoys.forEach((ac) => {
      if (!ac.active) return;
      const fleet = (strategicState.fleets || []).find((f) => f.id === ac.fleetId && (f.ships || []).some((sh) => !sh.sunk));
      const fromBase = (strategicState.bases || []).find((b) => b.id === ac.fromBaseId);
      const toBase = (strategicState.bases || []).find((b) => b.id === ac.toBaseId);
      if (!fleet || !fromBase || !toBase) { ac.active = false; return; }

      if (!isFriendly(fromBase.owner, fleet.owner) || !isFriendly(toBase.owner, fleet.owner)) {
        ac.active = false;
        if (fleet.owner === playerSide) logs.push(`【自動航路停止】${ac.name}の寄港地が敵手に落ちたため運航を停止しました。`);
        return;
      }

      const cap = logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(fleet) : { maxSupply: 400 };
      if (!fleet.cargoLoad) fleet.cargoLoad = {};

      const unloadAt = (base) => {
        const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
        const unloadedList = [];
        Object.keys(fleet.cargoLoad).forEach((k) => {
          const amt = fleet.cargoLoad[k] || 0;
          if (amt <= 0) return;
          const drop = Math.min(amt, Math.max(0, (maxS[k] || 99999) - (base[k] || 0)));
          if (drop > 0) {
            fleet.cargoLoad[k] -= drop;
            base[k] = (base[k] || 0) + drop;
            unloadedList.push(`${logi.getResourceLabel?.(k) || k}+${drop}`);
          }
        });
        syncBaseFuelTotal(base);
        return unloadedList;
      };

      const loadFrom = (base, resKeys) => {
        let used = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0;
        const roomCap = Math.max(0, cap.maxSupply - used);
        if (roomCap <= 0 || !resKeys?.length) return [];
        const perKey = Math.max(20, Math.floor(roomCap / resKeys.length)), loadedList = [];
        resKeys.forEach((k) => {
          const avail = base[k] || 0, take = Math.min(avail, perKey, Math.max(0, cap.maxSupply - used));
          if (take > 0) {
            base[k] = Math.max(0, avail - take);
            fleet.cargoLoad[k] = (fleet.cargoLoad[k] || 0) + take;
            used += take;
            loadedList.push(`${logi.getResourceLabel?.(k) || k}${take}`);
          }
        });
        syncBaseFuelTotal(base);
        return loadedList;
      };

      const targetBase = ac.phase === 'return' ? fromBase : toBase;
      const originBase = ac.phase === 'return' ? toBase : fromBase;
      const distToTarget = logi.calcNauticalMiles(fleet.lat, fleet.lon, targetBase.lat, targetBase.lon);
      const distToOrigin = logi.calcNauticalMiles(fleet.lat, fleet.lon, originBase.lat, originBase.lon);

      if ((ac.departedTurn ?? -1) < curTurn && distToTarget <= 28) {
        fleet.lat = targetBase.lat; fleet.lon = targetBase.lon; fleet.waypoints = [];
        const unloaded = unloadAt(targetBase);
        if (unloaded.length && fleet.owner === playerSide) {
          logs.push(`【${ac.oneWay ? '片道輸送揚陸' : '定期船団揚陸'}】${fleet.short}が${targetBase.short}へ到着し物資（${unloaded.join('・')}）を揚陸しました。`);
        }
        if (ac.oneWay) {
          ac.active = false;
          fleet.dockedBaseId = targetBase.id;
          if (fleet.owner === playerSide) logs.push(`【片道輸送完了】${fleet.short}は${targetBase.short}へ入港し任務を完了しました。`);
          return;
        }
        ac.phase = ac.phase === 'return' ? 'outbound' : 'return';
        ac.departedTurn = curTurn;
        const nextDest = ac.phase === 'return' ? fromBase : toBase;
        const nextLoaded = loadFrom(targetBase, ac.phase === 'return' ? ac.returnResources : ac.outboundResources);
        if (nextLoaded.length && fleet.owner === playerSide) {
          logs.push(`【定期船団積込】${fleet.short}が${targetBase.short}にて復路物資（${nextLoaded.join('・')}）を積載し${nextDest.short}へ出港。`);
        }
        fleet.dockedBaseId = null; fleet.waypoints = [[nextDest.lat, nextDest.lon]];
        return;
      }

      if (distToOrigin <= 28 && !fleet.waypoints?.length) {
        if ((logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0) <= 10) {
          const loaded = loadFrom(originBase, ac.phase === 'return' ? ac.returnResources : ac.outboundResources);
          if (loaded.length && fleet.owner === playerSide) {
            logs.push(`【${ac.oneWay ? '片道輸送積込' : '定期船団積込'}】${fleet.short}が${originBase.short}にて物資（${loaded.join('・')}）を積載し${targetBase.short}へ出港。`);
          }
        }
        ac.departedTurn = curTurn; fleet.dockedBaseId = null; fleet.waypoints = [[targetBase.lat, targetBase.lon]];
        return;
      }

      if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) {
        fleet.dockedBaseId = null; fleet.waypoints = [[targetBase.lat, targetBase.lon]];
      }
    });
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.active);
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
    if (strategicState.buildQueue.filter((q) => q.baseId === base.id).length >= 3) return { ok: false, reason: `${base.short}の建造船台（最大3隻同時）が満杯です。` };

    const rc = entry.resourceCost || { iron: entry.cost?.cement || 200, heavyOil: entry.cost?.fuel || 150, ammo: entry.cost?.ammo || 100, cement: 100 };
    if ((base.iron || 0) < (rc.iron || 0) || (base.heavyOil || 0) < (rc.heavyOil || 0) || (base.ammo || 0) < (rc.ammo || 0) || (base.cement || 0) < (rc.cement || 0)) {
      return { ok: false, reason: `${base.short}の建造資材が不足しています（鉄鋼${rc.iron}・重油${rc.heavyOil}・弾薬${rc.ammo}・セメント${rc.cement}）。` };
    }

    base.iron -= rc.iron || 0; base.heavyOil -= rc.heavyOil || 0; base.ammo -= rc.ammo || 0; base.cement -= rc.cement || 0;
    syncBaseFuelTotal(base);

    const buildSpeedMul = strategicState.factions?.[base.owner]?.techBonuses?.buildSpeedMul || 1.0;
    const effectiveDays = Math.max(15, Math.round(entry.buildDays / buildSpeedMul));
    const seq = (strategicState.buildSeq = (strategicState.buildSeq || 1) + 1);
    const shipName = (customName || '').trim() || `${entry.defaultPrefix}${seq}号`;
    const job = { id: `build_${Date.now()}_${seq}`, baseId: base.id, baseShort: base.short, owner: base.owner, classKey, shipName, daysLeft: effectiveDays, totalDays: effectiveDays };
    strategicState.buildQueue.push(job);
    return { ok: true, job };
  }

  function ensureStrategicStockpile(strategicState) {
    if (!strategicState) return { aircraft: {}, weapons: {} };
    if (!strategicState.stockpile || typeof strategicState.stockpile !== 'object') {
      const world = global.SolomonStrategicWorld;
      strategicState.stockpile = world?.createInitialStockpile
        ? world.createInitialStockpile(strategicState.playerSide || 'JP', strategicState.eraYear || 1935)
        : { aircraft: {}, weapons: {} };
    }
    if (!strategicState.stockpile.aircraft) strategicState.stockpile.aircraft = {};
    if (!strategicState.stockpile.weapons) strategicState.stockpile.weapons = {};
    if (!Array.isArray(strategicState.factoryQueue)) strategicState.factoryQueue = [];
    return strategicState.stockpile;
  }

  const getItemDisplayName = (kind, key) => kind === 'aircraft'
    ? (global.SolomonAircraft?.AIRCRAFT_TYPES?.[key]?.name || key)
    : (global.SolomonGround?.GROUND_WEAPON_TYPES?.[key]?.name || key);

  function validateHomelandPoolOp(strategicState, base, kind, itemKey, requireStock = true, denyMsg = '国家備蓄プールからの出し入れは日本本土の拠点内でのみ実施できます。') {
    const world = global.SolomonStrategicWorld;
    if (!strategicState || !base || !world) return { ok: false, reason: 'システムが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) return { ok: false, reason: denyMsg };
    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (requireStock && avail <= 0) return { ok: false, reason: '国家備蓄プールに該当機材の在庫がありません。' };
    return { ok: true, playerSide, pool, bucket, avail };
  }

  function consumePoolItem(bucket, itemKey, count) {
    const next = Math.max(0, (bucket[itemKey] || 0) - count);
    if (next === 0) delete bucket[itemKey];
    else bucket[itemKey] = next;
  }

  function resolveDockedShip(strategicState, base, playerSide, spec) {
    const [, fleetId, shipName] = String(spec).split(':');
    const fleet = (strategicState.fleets || []).find((f) => f.id === fleetId && f.owner === playerSide && f.dockedBaseId === base.id);
    return fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName) || null;
  }

  function startFactoryProduction(strategicState, base, kind, itemKey) {
    const world = global.SolomonStrategicWorld;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, false, '航空機工場・陸軍工廠の生産発注は日本本土の工業拠点でのみ実施できます。');
    if (!chk.ok) return chk;
    if ((base.industry?.militaryFactory || 0) <= 0) {
      return { ok: false, reason: `${base.short}には軍需工場施設がありません（京浜・横須賀・中京・阪神・呉・北九州・佐世保・舞鶴・室蘭を選択してください）。` };
    }

    const eraYear = strategicState.eraYear || 1935;
    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey) && c.owner === chk.playerSide);
    if (!entry) return { ok: false, reason: '生産対象の設計図が見つかりません。' };
    if (eraYear < entry.minYear || (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear, chk.playerSide))) {
      return { ok: false, reason: '技術研究が未完了のため量産開始できません。' };
    }

    const maxLines = Math.min(6, Math.max(2, base.industry?.militaryFactory || 2));
    if (strategicState.factoryQueue.filter((q) => q.baseId === base.id).length >= maxLines) {
      return { ok: false, reason: `${base.short}の軍需工場ライン（最大${maxLines}ライン同時）が満杯です。` };
    }

    const rc = entry.resourceCost || {};
    if (kind === 'aircraft') {
      const needAl = rc.aluminum || 60, needFe = rc.iron || 25, needAv = rc.avgas || 35, needAm = rc.ammo || 40;
      if ((base.aluminum || 0) < needAl || (base.iron || 0) < needFe || (base.avgas || 0) < needAv || (base.ammo || 0) < needAm) {
        return { ok: false, reason: `${base.short}の資材不足（必要: アルミ${needAl}・鉄鋼${needFe}・航空燃料${needAv}・弾薬${needAm}）。` };
      }
      base.aluminum -= needAl; base.iron -= needFe; base.avgas -= needAv; base.ammo -= needAm;
    } else {
      const needFe = rc.iron || 60, needDi = rc.diesel || 30, needAm = rc.ammo || 45;
      if ((base.iron || 0) < needFe || (base.diesel || 0) < needDi || (base.ammo || 0) < needAm) {
        return { ok: false, reason: `${base.short}の資材不足（必要: 鉄鋼${needFe}・軽油${needDi}・弾薬${needAm}）。` };
      }
      base.iron -= needFe; base.diesel -= needDi; base.ammo -= needAm;
    }
    syncBaseFuelTotal(base);

    const prodMul = strategicState.factions?.[chk.playerSide]?.techBonuses?.industryProdMul || 1.0;
    const effectiveDays = Math.max(6, Math.round(entry.buildDays / Math.sqrt(prodMul)));
    const job = {
      id: `fac_${Date.now()}_${Math.floor(Math.random() * 9999)}`, baseId: base.id, baseShort: base.short, owner: chk.playerSide,
      kind, itemKey, itemName: getItemDisplayName(kind, itemKey), lotSize: entry.lotSize,
      unitLabel: kind === 'aircraft' ? '機' : '門/両', daysLeft: effectiveDays, totalDays: effectiveDays
    };
    strategicState.factoryQueue.push(job);
    return { ok: true, job };
  }

  function deployFromStockpile(strategicState, base, kind, itemKey, targetSpec = 'base', countOverride = null) {
    const airApi = global.SolomonAircraft, groundApi = global.SolomonGround, shipApi = global.SolomonShips;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true);
    if (!chk.ok) return chk;

    if (kind === 'aircraft') {
      const sp = airApi?.AIRCRAFT_TYPES?.[itemKey];
      if (!sp) return { ok: false, reason: '不明な航空機種です。' };
      const reqCount = Math.min(chk.avail, Math.max(1, countOverride || 6));

      if (targetSpec === 'base') {
        if ((base.airbaseLv || 0) <= 0 || !['airfield', 'seaplane'].includes(base.airType)) {
          return { ok: false, reason: `${base.short}には航空機を配備できる飛行場・水上機基地施設がありません。` };
        }
        if (base.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${base.short}は水上機基地のため陸上機・艦上機は配備できません。` };
        airApi?.initBaseAirUnits?.(base);
        const cap = (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12);
        const room = Math.max(0, cap - Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0));
        if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${cap}機）に達しています。` };

        const moveCnt = Math.min(reqCount, room);
        consumePoolItem(chk.bucket, itemKey, moveCnt);
        base.airUnits[itemKey] = (base.airUnits[itemKey] || 0) + moveCnt;
        return { ok: true, moved: moveCnt, summary: `【備蓄配備】国家備蓄プールから「${sp.name}」${moveCnt}機を${base.short}基地航空隊へ配備しました。` };
      }

      if (String(targetSpec).startsWith('ship:')) {
        const ship = resolveDockedShip(strategicState, base, chk.playerSide, targetSpec);
        if (!ship || !shipApi) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };
        const sc = shipApi.SHIP_CLASSES[ship.classKey];
        const airCap = shipApi.getShipEffectiveStats(ship).airCap || sc?.airCap || 0;
        if (airCap <= 0) return { ok: false, reason: `${ship.name}は航空機を搭載できません。` };
        if (sp.isLarge) return { ok: false, reason: `大型機（${sp.name}）は艦艇に搭載できません。` };
        if (sc?.role === 'CV' && sp.isSeaplane) return { ok: false, reason: `正規空母・軽空母（${ship.name}）には水上機を配備できません。` };
        if (sc?.role !== 'CV' && !sp.isSeaplane) return { ok: false, reason: `${ship.name}（${sc?.name}）には水上偵察機・観測機のみ搭載可能です。` };

        airApi?.initShipAirUnits?.(ship);
        const room = Math.max(0, airCap - Object.values(ship.airUnits || {}).reduce((a, c) => a + (c || 0), 0));
        if (room <= 0) return { ok: false, reason: `${ship.name}の搭載機定数（${airCap}機）が満杯です（先に旧式機をプールへ回収してください）。` };

        const moveCnt = Math.min(reqCount, room);
        consumePoolItem(chk.bucket, itemKey, moveCnt);
        ship.airUnits[itemKey] = (ship.airUnits[itemKey] || 0) + moveCnt;
        return { ok: true, moved: moveCnt, summary: `【艦載機配備】国家備蓄プールから「${sp.name}」${moveCnt}機を${base.short}在泊中の${ship.name}へ搭載しました。` };
      }
      return { ok: false, reason: '配備先が正しく指定されていません。' };
    }

    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const moveCnt = Math.min(chk.avail, Math.max(1, countOverride || 4));
    const unit = ensureGarrisonUnit(base, chk.playerSide, `${base.short}防衛部隊`, 800);
    consumePoolItem(chk.bucket, itemKey, moveCnt);
    unit.equipment[itemKey] = (unit.equipment[itemKey] || 0) + moveCnt;
    return { ok: true, moved: moveCnt, summary: `【陸戦兵器配備】国家備蓄プールから「${wp.name}」${moveCnt}門/両を${base.short}の${unit.name}へ配備しました。` };
  }

  function retrieveToStockpile(strategicState, base, kind, itemKey, sourceSpec = 'base', countOverride = null) {
    const airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, false);
    if (!chk.ok) return chk;

    if (kind === 'aircraft') {
      const sp = airApi?.AIRCRAFT_TYPES?.[itemKey];
      if (!sp) return { ok: false, reason: '不明な航空機種です。' };

      if (sourceSpec === 'base') {
        const cur = base.airUnits?.[itemKey] || 0;
        if (cur <= 0) return { ok: false, reason: `${base.short}に該当機体が配備されていません。` };
        const take = Math.min(cur, Math.max(1, countOverride || cur));
        consumePoolItem(base.airUnits, itemKey, take);
        chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【備蓄回収】${base.short}基地航空隊から「${sp.name}」${take}機を国家備蓄プールへ回収しました。` };
      }

      if (String(sourceSpec).startsWith('ship:')) {
        const ship = resolveDockedShip(strategicState, base, chk.playerSide, sourceSpec);
        if (!ship) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };
        const cur = ship.airUnits?.[itemKey] || 0;
        if (cur <= 0) return { ok: false, reason: `${ship.name}に該当機体が搭載されていません。` };
        const take = Math.min(cur, Math.max(1, countOverride || cur));
        consumePoolItem(ship.airUnits, itemKey, take);
        chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【艦載機回収】${ship.name}から「${sp.name}」${take}機を国家備蓄プールへ回収しました。` };
      }
      return { ok: false, reason: '回収元が正しく指定されていません。' };
    }

    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const unit = (base.groundUnits || []).find((u) => u.owner === chk.playerSide && !u.marching && (u.equipment?.[itemKey] || 0) > 0);
    if (!unit) return { ok: false, reason: `${base.short}の駐留部隊に該当装備がありません。` };
    const cur = unit.equipment[itemKey] || 0, take = Math.min(cur, Math.max(1, countOverride || Math.min(cur, 4)));
    consumePoolItem(unit.equipment, itemKey, take);
    chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
    return { ok: true, moved: take, summary: `【装備回収】${base.short}駐留部隊から「${wp.name}」${take}門/両を国家備蓄プールへ回収しました。` };
  }

  function scrapFromStockpile(strategicState, base, kind, itemKey, countOverride = null) {
    const world = global.SolomonStrategicWorld;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true, '国家備蓄プールの機材解体・資源化は日本本土の拠点内でのみ実施できます。');
    if (!chk.ok) return chk;

    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey));
    const lotSize = entry?.lotSize || 6, scrapCnt = Math.min(chk.avail, Math.max(1, countOverride || lotSize));
    const ratio = scrapCnt / Math.max(1, lotSize), gain = entry?.scrapGain || { aluminum: 25, iron: 20, ammo: 20 };

    const addAl = Math.max(0, Math.round((gain.aluminum || 0) * ratio));
    const addFe = Math.max(5, Math.round((gain.iron || 15) * ratio));
    const addAm = Math.max(5, Math.round((gain.ammo || 20) * ratio));

    consumePoolItem(chk.bucket, itemKey, scrapCnt);
    if (addAl > 0) addToBaseMax(base, 'aluminum', addAl);
    addToBaseMax(base, 'iron', addFe);
    addToBaseMax(base, 'ammo', addAm);

    return {
      ok: true,
      summary: `【機材解体・資源回収】国家備蓄プールの「${getItemDisplayName(kind, itemKey)}」${scrapCnt}${kind === 'aircraft' ? '機' : '門/両'}を解体し、${base.short}へ資源還元（${addAl > 0 ? `アルミ+${addAl}・` : ''}鉄鋼+${addFe}・弾薬+${addAm}）。`
    };
  }

  function donateFromStockpile(strategicState, base, targetSide, kind, itemKey, countOverride = null) {
    const logi = getLogi(), world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true, '他国への機材供与は日本本土の拠点内でのみ手続き可能です。');
    if (!chk.ok) return chk;
    if (!targetSide || targetSide === chk.playerSide || !logi.isAlliedFaction?.(targetSide, chk.playerSide)) {
      return { ok: false, reason: '供与先は同盟・友好陣営（満州国・タイ・ドイツ・イタリア）のみ選択できます。' };
    }

    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey));
    const donateCnt = Math.min(chk.avail, Math.max(1, countOverride || (entry?.lotSize || 6)));
    consumePoolItem(chk.bucket, itemKey, donateCnt);

    const dstBase = (strategicState.bases || []).filter((b) => b.owner === targetSide).sort((a, b) => (b.portLv || 0) - (a.portLv || 0))[0] || null;
    if (dstBase) {
      if (kind === 'aircraft') {
        airApi?.initBaseAirUnits?.(dstBase);
        dstBase.airUnits[itemKey] = (dstBase.airUnits[itemKey] || 0) + donateCnt;
      } else {
        const u = ensureGarrisonUnit(dstBase, targetSide, `${logi.ownerLabel(targetSide)} 供与装備隊`, 900);
        u.equipment[itemKey] = (u.equipment[itemKey] || 0) + donateCnt;
      }
    }

    const gainedDocPts = Math.min(4, Math.max(1, Math.round(donateCnt * 0.25)));
    if (strategicState.factions?.[chk.playerSide]) {
      strategicState.factions[chk.playerSide].doctrinePoints = Number(((strategicState.factions[chk.playerSide].doctrinePoints || 0) + gainedDocPts).toFixed(2));
    }
    return {
      ok: true, gainedDocPts,
      summary: `【同盟国供与】国家備蓄プールから「${getItemDisplayName(kind, itemKey)}」${donateCnt}${kind === 'aircraft' ? '機' : '門/両'}を${logi.ownerLabel(targetSide)}${dstBase ? `（${dstBase.short}配備）` : ''}へ供与しました（軍事顧問報告により戦訓ポイント +${gainedDocPts}pt 獲得）。`
    };
  }

  function loadPoolEquipmentToFleet(strategicState, fleet, base, kind, itemKey, count = 6) {
    const logi = getLogi();
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true, '国家備蓄プールからの機材積載は日本本土の拠点でのみ実施できます。');
    if (!chk.ok) return chk;
    if (fleet.dockedBaseId !== base.id) return { ok: false, reason: `${fleet.short}を先に${base.short}へ入港させてください。` };

    const cap = logi.getFleetCargoCapacity(fleet), used = logi.getFleetUsedCargoWeight(fleet);
    const maxByCap = Math.floor(Math.max(0, cap.maxSupply - used) / (kind === 'aircraft' ? 8 : 5));
    if (maxByCap <= 0) return { ok: false, reason: `${fleet.short}の貨物積載容量（${used}/${cap.maxSupply}）に空きがありません。` };

    const moveCnt = Math.min(chk.avail, maxByCap, Math.max(1, count));
    consumePoolItem(chk.bucket, itemKey, moveCnt);

    if (!fleet.equipmentCargo) fleet.equipmentCargo = { aircraft: {}, weapons: {} };
    if (!fleet.equipmentCargo.aircraft) fleet.equipmentCargo.aircraft = {};
    if (!fleet.equipmentCargo.weapons) fleet.equipmentCargo.weapons = {};
    const dstBucket = kind === 'aircraft' ? fleet.equipmentCargo.aircraft : fleet.equipmentCargo.weapons;
    dstBucket[itemKey] = (dstBucket[itemKey] || 0) + moveCnt;

    return {
      ok: true, moved: moveCnt,
      summary: `【輸送機材積載】国家備蓄プールから「${getItemDisplayName(kind, itemKey)}」${moveCnt}${kind === 'aircraft' ? '機（分解梱包）' : '門/両'}を${fleet.short}へ積載しました。`
    };
  }

  function unloadFleetEquipmentToBase(strategicState, fleet, base) {
    const logi = getLogi(), world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    if (!strategicState || !fleet || !base) return { ok: false, reason: '輸送データが見つかりません。' };
    if (base.canLand === false || base.isPort === false) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接揚陸できません。` };
    if (!fleet.dockedBaseId && logi.calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 45) {
      return { ok: false, reason: `${base.short}へ接岸または近接（45nm以内）していません。` };
    }
    if (!isFriendly(base.owner, fleet.owner)) return { ok: false, reason: '自軍・同盟軍の拠点にのみ揚陸できます。' };

    const eqAir = fleet.equipmentCargo?.aircraft || {}, eqWp = fleet.equipmentCargo?.weapons || {};
    const airKeys = Object.keys(eqAir).filter((k) => (eqAir[k] || 0) > 0);
    const wpKeys = Object.keys(eqWp).filter((k) => (eqWp[k] || 0) > 0);
    if (!airKeys.length && !wpKeys.length) return { ok: false, reason: `${fleet.short}に積載中の航空機・陸戦兵器がありません。` };

    const isHomeland = Boolean(world?.isHomelandBase?.(base, fleet.owner)), pool = ensureStrategicStockpile(strategicState), unloadedNotes = [];

    if (airKeys.length) {
      const hasAirFac = ['airfield', 'seaplane'].includes(base.airType) && (base.airbaseLv || 0) > 0;
      const airCap = hasAirFac ? (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12) : 0;
      airApi?.initBaseAirUnits?.(base);

      airKeys.forEach((ak) => {
        const cnt = eqAir[ak] || 0, sp = airApi?.AIRCRAFT_TYPES?.[ak];
        if (hasAirFac && !(base.airType === 'seaplane' && !sp?.isSeaplane)) {
          const curAir = Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
          const take = Math.min(cnt, Math.max(0, airCap - curAir));
          if (take > 0) {
            base.airUnits[ak] = (base.airUnits[ak] || 0) + take;
            eqAir[ak] -= take;
            unloadedNotes.push(`${sp?.short || ak} ${take}機（現地組立・配備）`);
          }
        }
        if ((eqAir[ak] || 0) > 0 && isHomeland) {
          pool.aircraft[ak] = (pool.aircraft[ak] || 0) + eqAir[ak];
          unloadedNotes.push(`${sp?.short || ak} ${eqAir[ak]}機（国家備蓄プールへ返納）`);
          eqAir[ak] = 0;
        }
        if ((eqAir[ak] || 0) <= 0) delete eqAir[ak];
      });
    }

    if (wpKeys.length) {
      if (isHomeland) {
        wpKeys.forEach((wk) => {
          pool.weapons[wk] = (pool.weapons[wk] || 0) + eqWp[wk];
          unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${eqWp[wk]}門/両（備蓄プール返納）`);
          delete eqWp[wk];
        });
      } else {
        const gUnit = ensureGarrisonUnit(base, fleet.owner, `${base.short}防衛部隊`, 600);
        wpKeys.forEach((wk) => {
          gUnit.equipment[wk] = (gUnit.equipment[wk] || 0) + eqWp[wk];
          unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${eqWp[wk]}門/両（守備隊配備）`);
          delete eqWp[wk];
        });
      }
    }

    if (!unloadedNotes.length) return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場施設がないか、収容上限に達しています。` };
    return { ok: true, summary: `【輸送機材揚陸】${fleet.short}から${base.short}へ揚陸完了（${unloadedNotes.join('・')}）。` };
  }

  function transferCarrierAirToBase(fleet, base, airKey, count = 6) {
    const logi = getLogi(), airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    if (!fleet || !base || !airApi || !shipApi) return { ok: false, reason: '艦隊または拠点が見つかりません。' };
    if (!isFriendly(base.owner, fleet.owner)) return { ok: false, reason: '自軍・同盟軍の拠点にのみ補充できます。' };
    if (!fleet.dockedBaseId && logi.calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 85) {
      return { ok: false, reason: `${base.short}の航空発進圏内（85nm以内）に接近していません。` };
    }
    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };
    if (!['airfield', 'seaplane'].includes(base.airType) || (base.airbaseLv || 0) <= 0) {
      return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場・水上機基地がありません。` };
    }
    if (base.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${base.short}は水上機基地のため艦上機は着陸できません。` };

    airApi.initBaseAirUnits?.(base);
    const airCap = (base.airbaseLv || 0) * (base.airType === 'airfield' ? 24 : 12);
    const room = Math.max(0, airCap - Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0));
    if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${airCap}機）が満杯です。` };

    const availOnFleet = (fleet.ships || []).reduce((a, sh) => a + (!sh.sunk ? (sh.airUnits?.[airKey] || 0) : 0), 0);
    if (availOnFleet <= 0) return { ok: false, reason: `${fleet.short}に該当機種が搭載されていません。` };

    const moveCnt = Math.min(availOnFleet, room, Math.max(1, count));
    let rem = moveCnt;
    (fleet.ships || []).forEach((sh) => {
      if (rem <= 0 || sh.sunk || !(sh.airUnits?.[airKey] > 0)) return;
      const take = Math.min(sh.airUnits[airKey], rem);
      consumePoolItem(sh.airUnits, airKey, take);
      rem -= take;
    });
    base.airUnits[airKey] = (base.airUnits[airKey] || 0) + moveCnt;
    return {
      ok: true, moved: moveCnt,
      summary: `【艦載機空輸補充】${fleet.short}から「${sp.name}」${moveCnt}機が発艦し、${base.short}基地航空隊へ着陸・編入しました。`
    };
  }

  function ferryAircraftBetweenBases(strategicState, fromBase, toBase, airKey, count = 6) {
    const logi = getLogi(), airApi = global.SolomonAircraft;
    if (!strategicState || !fromBase || !toBase || !airApi) return { ok: false, reason: '空輸システムが初期化されていません。' };
    if (fromBase.id === toBase.id) return { ok: false, reason: '出発拠点と到着拠点が同じです。' };
    if (!isFriendly(fromBase.owner, toBase.owner)) return { ok: false, reason: '自軍・同盟軍の航空基地間でのみ空輸できます。' };

    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };
    const curFrom = fromBase.airUnits?.[airKey] || 0;
    if (curFrom <= 0) return { ok: false, reason: `${fromBase.short}に該当機体が配備されていません。` };

    if (!['airfield', 'seaplane'].includes(toBase.airType) || (toBase.airbaseLv || 0) <= 0) {
      return { ok: false, reason: `${toBase.short}には着陸可能な飛行場・水上機基地がありません。` };
    }
    if (toBase.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${toBase.short}は水上機基地のため陸上機・艦上機は空輸着陸できません。` };
    if (toBase.airType === 'airfield' && (toBase.runwayDamage || 0) >= 85) return { ok: false, reason: `${toBase.short}は滑走路大破のため空輸着陸できません。` };

    const techRangeMul = strategicState.factions?.[fromBase.owner]?.techBonuses?.airRangeMul || 1.0;
    const maxFerryNm = Math.round((sp.rangeNm || 350) * 2.0 * techRangeMul);
    const distNm = Math.round(logi.calcNauticalMiles(fromBase.lat, fromBase.lon, toBase.lat, toBase.lon));
    if (distNm > maxFerryNm) {
      return { ok: false, reason: `距離${distNm}nmは「${sp.short}」の増槽フェリー航続限界（${maxFerryNm}nm）を超えています。途中の島嶼基地へ中継するか輸送船団で運んでください。` };
    }

    airApi.initBaseAirUnits?.(toBase);
    const toCap = (toBase.airbaseLv || 0) * (toBase.airType === 'airfield' ? 24 : 12);
    const room = Math.max(0, toCap - Object.values(toBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0));
    if (room <= 0) return { ok: false, reason: `${toBase.short}の基地航空隊収容上限（${toCap}機）が満杯です。` };

    const sendCnt = Math.min(curFrom, room, Math.max(1, count));
    const fuelCost = Math.max(10, Math.round(sendCnt * (distNm / 120) * (sp.isLarge ? 4.5 : 2.5)));
    const hasAvgas = typeof fromBase.avgas === 'number', availFuel = hasAvgas ? fromBase.avgas : (fromBase.fuel || 0);
    if (availFuel < fuelCost) {
      return { ok: false, reason: `${fromBase.short}の空輸用${hasAvgas ? '航空機燃料' : '燃料'}が不足しています（必要: ${fuelCost} / 現在: ${availFuel}）。` };
    }

    let lostCnt = 0;
    if (distNm > 600 && !sp.isSeaplane && !sp.isLarge) {
      const riskPerPlane = Math.min(0.14, ((distNm - 600) / 1000) * 0.11);
      for (let i = 0; i < sendCnt; i++) if (Math.random() < riskPerPlane) lostCnt++;
      if (lostCnt >= sendCnt) lostCnt = Math.max(0, sendCnt - 1);
    }

    const arrivedCnt = sendCnt - lostCnt;
    if (hasAvgas) { fromBase.avgas = Math.max(0, fromBase.avgas - fuelCost); syncBaseFuelTotal(fromBase); }
    else fromBase.fuel -= fuelCost;

    consumePoolItem(fromBase.airUnits, airKey, sendCnt);
    toBase.airUnits[airKey] = (toBase.airUnits[airKey] || 0) + arrivedCnt;

    const lossNote = lostCnt > 0 ? `（[注意] 長距離洋上空輸中の悪天候・航法失宜により${lostCnt}機が未着・喪失）` : '';
    return {
      ok: true, arrivedCnt, lostCnt,
      summary: `【基地間空輸完了】${fromBase.short}から${toBase.short}（${distNm}nm）へ「${sp.name}」${sendCnt}機が空輸発進し、${arrivedCnt}機が到着配備されました（${hasAvgas ? '航燃' : '燃料'}-${fuelCost}）${lossNote}。`
    };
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
    strategicState.currentTurn = nextTurn;
    const dateInfo = world.getStrategicDateInfo(nextTurn, days);
    strategicState.eraYear = dateInfo.year; strategicState.eraMonth = dateInfo.month;
    const playerSide = strategicState.playerSide || 'JP', triggeredEvents = [];
    ensureStrategicStockpile(strategicState);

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
    processTradeContracts(strategicState, logs);
    // 地上戦中の拠点を戦略ターン（72時間）スケールで解決する
    (strategicState.bases || []).forEach((b) => {
      const units = (b.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0);
      if (!units.length) return;
      const alliances = new Set(units.map((u) => logi.getAllianceKey?.(u.owner)));
      if (b.owner === 'NEUTRAL' || alliances.size > 1) {
        const res = global.SolomonGround?.resolveBaseGroundBattle?.(b, strategicState, playerSide, 72);
        if (res?.logs) logs.push(...res.logs);
      }
    });
    processAidChiangRoutes(strategicState, dateInfo, logs);
    processLandConvoyRoutes(strategicState, logs);
    processRailwayNetworkDistribution(strategicState);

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
      if (job.kind === 'survey') {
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
      const pool = ensureStrategicStockpile(strategicState);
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
        id: `commissioned_${Date.now()}_${Math.floor(Math.random() * 999)}`, name: `${job.shipName}隊`, short: job.shipName, owner: job.owner,
        type: isSub ? 'SS' : (sc?.role || 'DD'), formation: 'double_column', lat: homeBase.lat, lon: homeBase.lon,
        strategicZoneId: homeBase.zoneId || 'zone_home_islands', dockedBaseId: homeBase.id, speedMode: 'cruise', radioSilence: true,
        fuel: 1200, maxFuel: 1200, baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
      }, logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner])));
      if (job.owner === playerSide) {
        logs.push(`【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工・入港就役しました${(sc?.airCap || 0) > 0 ? '（艦載機未搭載・本土泊地にて備蓄プールから配備可）' : ''}！`);
      }
    });

    processAutoConvoyRoutes(strategicState, logs);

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
      global.SolomonGround?.processHourlyGroundOperations?.(tacticalState);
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
      id: `facility_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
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
      id: `survey_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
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
    exportStrategicSaveData, importStrategicSaveData, getBaseResourceNetDelta, getBaseResourceBreakdown, getBaseUpkeepConsumption, getExportCapacity, getTradeContractCost, getTradeCap, setTradeContract, processTradeContracts, isAtWar, declareWar, getNationalLogisticsSummary,
    getDockedRepairShipBonus, getDockedProvisionShipMul,
    processBaseIndustryAndRefining, processAidChiangRoutes, processRailwayNetworkDistribution, getBaseFacilityLimit,
    startFacilityConstruction, startDepositSurvey,
    findLandTransportPath, createLandConvoyRoute, removeLandConvoyRoute, processLandConvoyRoutes,
    createAutoConvoyRoute, removeAutoConvoyRoute,
    processAutoConvoyRoutes, startShipRefit, startShipRepair, startShipConstruction,
    ensureStrategicStockpile, startFactoryProduction, deployFromStockpile, retrieveToStockpile,
    scrapFromStockpile, donateFromStockpile, loadPoolEquipmentToFleet, unloadFleetEquipmentToBase,
    transferCarrierAirToBase, ferryAircraftBetweenBases, processStrategicTurn, resolveDelegatedBattle,
    extractTacticalScenarioFromStrategic, applyTacticalOutcomeToStrategic
  };

  global.SolomonStrategicEconomy = strategicEconomyExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, strategicEconomyExports);
})(window);