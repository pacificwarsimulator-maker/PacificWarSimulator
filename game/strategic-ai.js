(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};
  const getEcon = () => global.SolomonStrategicEconomy || {};

  // 国家別AIドクトリン（重点目標海域・重点艦種・軍拡積極度）
  const AI_FACTION_DOCTRINES = {
    US: {
      priorityZones: ['zone_central_pacific', 'zone_solomons', 'zone_coral_sea', 'zone_marshalls', 'zone_marianas', 'zone_philippines'],
      shipPriority: ['CV', 'CVL', 'BB', 'CA', 'CL', 'DD', 'SS', 'TP'],
      desiredFleetCount: 6,
      mobilizationYear: 1940
    },
    UK: {
      priorityZones: ['zone_malacca', 'zone_indian_ocean', 'zone_south_china_sea', 'zone_java_sea'],
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'TP'],
      desiredFleetCount: 4,
      mobilizationYear: 1939
    },
    NL: {
      priorityZones: ['zone_java_sea', 'zone_malacca', 'zone_timor_sea'],
      shipPriority: ['CL', 'DD', 'SS', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1940
    },
    AU: {
      priorityZones: ['zone_coral_sea', 'zone_solomons', 'zone_tasman', 'zone_timor_sea'],
      shipPriority: ['CA', 'CL', 'DD', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1939
    },
    CN: {
      priorityZones: ['zone_east_china_sea', 'zone_yellow_sea', 'zone_china_inland'],
      shipPriority: ['CL', 'PB', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1937
    },
    CCP: {
      priorityZones: ['zone_china_inland'],
      shipPriority: [],
      desiredFleetCount: 0,
      mobilizationYear: 1937
    },
    MAN: {
      priorityZones: ['zone_yellow_sea', 'zone_manchuria'],
      shipPriority: ['TP', 'PB', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1937
    },
    TH: {
      priorityZones: ['zone_gulf_of_thailand', 'zone_south_china_sea', 'zone_malacca'],
      shipPriority: ['CL', 'DD', 'PB', 'TP'],
      desiredFleetCount: 2,
      mobilizationYear: 1940
    },
    DE: {
      priorityZones: ['zone_indian_ocean', 'zone_malacca'],
      shipPriority: ['SS', 'CA'],
      desiredFleetCount: 2,
      mobilizationYear: 1939
    },
    IT: {
      priorityZones: ['zone_indian_ocean'],
      shipPriority: ['SS', 'CL', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1940
    },
    SU: {
      priorityZones: ['zone_sea_of_japan', 'zone_kurils'],
      shipPriority: ['CL', 'DD', 'SS', 'CA', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1941
    },
    FR: {
      priorityZones: ['zone_south_china_sea', 'zone_gulf_of_thailand'],
      shipPriority: ['CL', 'DD', 'PB'],
      desiredFleetCount: 2,
      mobilizationYear: 1939
    },
    JP: {
      priorityZones: ['zone_east_china_sea', 'zone_south_china_sea', 'zone_marianas', 'zone_carolines', 'zone_solomons'],
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'SS', 'TP'],
      desiredFleetCount: 6,
      mobilizationYear: 1937
    }
  };

  function isFactionAtWarWithAnyone(side, eraYear, eraMonth) {
    const logi = getLogi();
    const all = logi.ALL_FACTIONS || ['JP', 'US'];
    return all.some((other) => other !== side && logi.areFactionsAtWar?.(side, other, eraYear, eraMonth));
  }

  // 1. AIの産業施設建設・大鉱床試掘
  function runAiIndustry(strategicState, side, eraYear, logs) {
    const econ = getEcon(), world = getWorld();
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side);
    if (!ownBases.length) return;

    // 潜在大規模鉱床（大慶油田・スマトラミナス等）があれば優先試掘
    for (const b of ownBases) {
      const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[b.id];
      if (dep && eraYear >= dep.minYear && !(b.discoveredDepositIds || []).includes(dep.id)) {
        const res = econ.startDepositSurvey?.(strategicState, b);
        if (res?.ok && side === 'MAN') {
          logs.push(`【同盟国報告】${b.short}にて「${dep.name}」の地質試掘計画が開始されました。`);
        }
        break;
      }
    }

    // 原料不足が起きている拠点、または主要拠点の工業力を増強
    const targetBase = ownBases
      .slice()
      .sort((a, b) => {
        const aShort = Object.values(a.industryStatus || {}).some((st) => st?.shortageKey) ? 1 : 0;
        const bShort = Object.values(b.industryStatus || {}).some((st) => st?.shortageKey) ? 1 : 0;
        if (aShort !== bShort) return bShort - aShort;
        return (a.tier || 2) - (b.tier || 2);
      })[0];

    if (!targetBase || (targetBase.cement || 0) < 260 || (targetBase.iron || 0) < 220) return;

    const ind = targetBase.industry || {};
    const candidates = [];
    if ((ind.oilField || 0) > 0) candidates.push('oilField');
    if ((ind.ironMine || 0) > 0) candidates.push('ironMine');
    if ((ind.bauxiteMine || 0) > 0) candidates.push('bauxiteMine');
    if ((targetBase.crudeOil || 0) > 400 && (ind.refinery || 0) < 4) candidates.push('refinery');
    if ((targetBase.ironOre || 0) > 400 && (ind.steelWorks || 0) < 4) candidates.push('steelWorks');
    if ((ind.militaryFactory || 0) < 4 && (targetBase.tier || 2) <= 2) candidates.push('militaryFactory');
    if ((ind.civilianFactory || 0) < 3 && (targetBase.tier || 2) <= 2) candidates.push('civilianFactory');

    for (const fk of candidates) {
      const r = econ.startFacilityConstruction?.(strategicState, targetBase, fk);
      if (r?.ok) break;
    }
  }

  // 2. AIの造船・艦隊補充
  function runAiShipbuilding(strategicState, side, doctrine, atWar) {
    const econ = getEcon(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const dockyards = (strategicState.bases || []).filter((b) => b.owner === side && b.isDockyard && (b.portLv || 0) >= 4);
    if (!dockyards.length) return;


    const catalog = world.getAvailableBuildCatalog?.(strategicState, side) || [];
    if (!catalog.length) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    const totalShips = ownFleets.reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk).length, 0);
    const tpCount = ownFleets.filter((f) => f.type === 'TP').length;

    // 総艦数上限（建造中を含む）。上限がないと単艦艦隊が無限に増殖する
    const maxTotalShips = Math.max(12, (doctrine.desiredFleetCount || 2) * 8);
    const queuedShips = (strategicState.buildQueue || []).filter((q) => q.owner === side).length;
    if (totalShips + queuedShips >= maxTotalShips) return;

    const roleOrder = tpCount < 2
      ? ['TP', ...(doctrine.shipPriority || [])]
      : (doctrine.shipPriority || ['DD', 'CL', 'CA', 'CV', 'BB']);

    for (const dy of dockyards) {
      const queuedHere = (strategicState.buildQueue || []).filter((q) => q.baseId === dy.id).length;
      const maxSlots = atWar ? 3 : 1;
      if (queuedHere >= maxSlots) continue;
      if ((dy.iron || 0) < 260 || (dy.heavyOil || 0) < 180 || (dy.cement || 0) < 140) continue;

      let chosen = null;
      for (const role of roleOrder) {
        const matches = catalog.filter((c) => {
          const r = shipApi.SHIP_CLASSES[c.classKey]?.role || c.role || 'DD';
          return r === role && (dy.iron || 0) >= (c.resourceCost?.iron || 150) && (dy.heavyOil || 0) >= (c.resourceCost?.heavyOil || 100);
        });
        if (matches.length) {
          chosen = matches[matches.length - 1];
          break;
        }
      }
      if (!chosen && totalShips < 18) chosen = catalog[0];
      if (chosen) econ.startShipConstruction?.(strategicState, dy, chosen.classKey);
    }
  }

  // 3. AIの航空機・陸戦兵器生産＆前線配備
  function runAiMilitaryProduction(strategicState, side, atWar) {
    const world = getWorld(), airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const prodBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.industry?.militaryFactory || 0) > 0);
    if (!prodBases.length) return;

    const airCat = world.getAvailableAircraftCatalog?.(strategicState, side) || [];
    const groundCat = world.getAvailableGroundCatalog?.(strategicState, side) || [];
    const prodMul = strategicState.factions?.[side]?.techBonuses?.industryProdMul || 1.0;

    // 拠点で直接航空隊・守備隊を補充（AIは自国拠点の資材を直接消費して配備）
    prodBases.slice(0, 2).forEach((b) => {
      const totalAir = Object.values(b.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
      const airCap = (b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : b.airType === 'seaplane' ? 12 : 0);
      if (airCap > totalAir + 6 && airCat.length && (b.aluminum || 0) >= 80 && (b.avgas || 0) >= 50) {
        const pick = airCat[Math.floor(rngRandom() * airCat.length)];
        const allocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, side, 'aircraft') ?? 1;
        const addCnt = Math.min(Math.max(1, Math.round((pick.lotSize || 6) * allocMul)), airCap - totalAir);
        if (addCnt > 0) {
          b.aluminum = Math.max(0, (b.aluminum || 0) - 65);
          b.avgas = Math.max(0, (b.avgas || 0) - 40);
          airApi?.initBaseAirUnits?.(b);
          b.airUnits[pick.airKey] = (b.airUnits[pick.airKey] || 0) + addCnt;
          getEcon().syncBaseFuelTotal?.(b);
        }
      }

      if (atWar && groundCat.length && (b.iron || 0) >= 70 && (b.ammo || 0) >= 60) {
        const gPick = groundCat[Math.floor(rngRandom() * groundCat.length)];
        const unit = (b.groundUnits || []).find((u) => u.owner === side && !u.marching);
        if (unit) {
          b.iron = Math.max(0, (b.iron || 0) - 55);
          b.ammo = Math.max(0, (b.ammo || 0) - 45);
          if (!unit.equipment) unit.equipment = {};
          const armyAllocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, side, 'army') ?? 1;
          unit.equipment[gPick.weaponKey] = (unit.equipment[gPick.weaponKey] || 0) + Math.max(2, Math.round((gPick.lotSize || 4) * Math.sqrt(prodMul) * armyAllocMul));
        }
      }
    });

    // 前線航空基地への補充（中国・南洋・ハワイ・シンガポール等）
    if (atWar && airCat.length) {
      const frontBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.airbaseLv || 0) >= 2 && (b.runwayDamage || 0) < 70);
      frontBases.forEach((fb) => {
        const cur = Object.values(fb.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const cap = (fb.airbaseLv || 0) * (fb.airType === 'airfield' ? 24 : 12);
        if (cur < cap * 0.5 && (fb.avgas || 0) >= 80) {
          const pick = airCat[airCat.length - 1];
          airApi?.initBaseAirUnits?.(fb);
          fb.airUnits[pick.airKey] = (fb.airUnits[pick.airKey] || 0) + 6;
          fb.avgas = Math.max(0, (fb.avgas || 0) - 45);
          getEcon().syncBaseFuelTotal?.(fb);
        }
      });
    }
  }

  // 3b. 輸入・供与による補充（軍需工場のない蘭印・仏印・タイと、生産基盤の小さい豪州）
  // 平時は輸入購入、共通の敵と交戦中は供与（レンドリース型）で厚くなり、
  // 供給国と交戦・供給国の輸出プール枯渇・船腹低下で細る。減耗のみにならないための経路。
  const IMPORT_SUPPLIERS = { NL: ['US', 'UK'], AU: ['UK', 'US'], FR: ['UK', 'US'], TH: ['US', 'JP'] };
  const IMPORT_BASE_RATE = { NL: 0.12, AU: 0.08, FR: 0.11, TH: 0.09 };
  function importSupplyFactor(strategicState, side, supplier) {
    const hist = global.SolomonHistorical;
    const year = strategicState.eraYear || 1935, month = strategicState.eraMonth || 1;
    // 仏印は1940年6月の仏陥落以降、英米からの供与・輸入が止まる（ヴィシー化・日本進駐）
    if (side === 'FR' && (year > 1940 || (year === 1940 && month >= 6))) return 0;
    if (!hist?.isWarPair) return 0.75;
    if (hist.isWarPair(side, supplier, strategicState)) return 0;
    const others = (getLogi().ALL_FACTIONS || []).filter((o) => o !== side && o !== supplier);
    const commonEnemy = others.some((o) => hist.isWarPair(side, o, strategicState) && hist.isWarPair(supplier, o, strategicState));
    if (commonEnemy) return 1.15;
    const sideAtWar = others.some((o) => hist.isWarPair(side, o, strategicState));
    const supplierAtWar = others.some((o) => hist.isWarPair(supplier, o, strategicState));
    if (sideAtWar && !supplierAtWar) return 0.45; // 中立国の輸出制限
    if (supplierAtWar) return 0.55; // 供給国自身の戦時需要
    return 0.75; // 平時輸入
  }
  // 供給国の供与原資: 工作機械輸出プール。プールを持たない供給国（タイへの日本等）は
  // 自国拠点の工作機械備蓄を原資とし、実際に差し引く（無原資で供与しない）。
  function supplierMachineToolStock(strategicState, supplier) {
    const pool = global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.[supplier]?.machineTools;
    if (pool) return { pool, stock: Math.max(0, pool.stock || 0) };
    const stock = (strategicState.bases || []).filter((b) => b.owner === supplier)
      .reduce((a, b) => a + Math.max(0, b.machineTools || 0), 0);
    return { pool: null, stock };
  }
  function consumeSupplierMachineTools(strategicState, supplier, amount) {
    const { pool } = supplierMachineToolStock(strategicState, supplier);
    if (pool) { pool.stock = Math.max(0, pool.stock - amount); return; }
    let left = amount;
    (strategicState.bases || []).filter((b) => b.owner === supplier && (b.machineTools || 0) > 0)
      .sort((a, b) => (b.machineTools || 0) - (a.machineTools || 0))
      .forEach((b) => {
        if (left <= 0) return;
        const take = Math.min(left, b.machineTools || 0);
        b.machineTools -= take;
        left -= take;
      });
  }
  const IMPORT_POOL_COST = 30; // 1回（航空機最大4機＋装備）の供与に要する工作機械原資
  function runImportedReplenishment(strategicState, side) {
    const suppliers = IMPORT_SUPPLIERS[side];
    if (!suppliers || side === (strategicState.playerSide || 'JP')) return null;
    const world = getWorld(), airApi = global.SolomonAircraft;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.airbaseLv || 0) > 0
      && ['airfield', 'seaplane'].includes(b.airType));
    if (!ownBases.length) return null;
    if (!strategicState.importReplenishment || typeof strategicState.importReplenishment !== 'object') strategicState.importReplenishment = {};
    const rec = strategicState.importReplenishment[side]
      || (strategicState.importReplenishment[side] = { credit: 0, totalAircraft: 0, totalEquipment: 0, lastSupplier: null });
    rec.credit = Number.isFinite(rec.credit) ? Math.max(0, Math.min(1.5, rec.credit)) : 0;
    rec.totalAircraft = Number.isFinite(rec.totalAircraft) ? Math.max(0, rec.totalAircraft) : 0;
    rec.totalEquipment = Number.isFinite(rec.totalEquipment) ? Math.max(0, rec.totalEquipment) : 0;

    // 船腹が尽きれば輸送できない（下限で誤魔化さず停止）。低下時は比例して減衰する。
    const ship = strategicState.historical?.shipping?.[side];
    const cargoTonnage = ship ? Math.max(0, ship.cargo || 0) : null;
    const shippingMul = cargoTonnage === 0 ? 0
      : Math.max(0, Math.min(1, global.SolomonHistorical?.shippingMultiplier?.(strategicState, side, 'iron') ?? 1));
    if (shippingMul <= 0) return { side, factor: 0, delivered: 0, reason: 'noShipping' };

    // 供給国は原資（プール/備蓄）が実在する候補から選ぶ。枯渇した供給国では継続しない。
    const scored = suppliers.map((supplier) => ({
      supplier,
      factor: importSupplyFactor(strategicState, side, supplier),
      stock: supplierMachineToolStock(strategicState, supplier).stock
    })).filter((x) => x.factor > 0 && x.stock >= IMPORT_POOL_COST)
      .sort((a, b) => b.factor - a.factor);
    if (!scored.length) return { side, factor: 0, delivered: 0, reason: 'noSupplierStock' };
    const { supplier, factor } = scored[0];
    // 原資が薄いほど減衰（30で0.5倍、60以上で等倍）
    const poolMul = Math.min(1, 0.5 + scored[0].stock / 120);
    rec.credit = Math.min(1.5, rec.credit + (IMPORT_BASE_RATE[side] || 0.25) * factor * shippingMul * poolMul);
    if (rec.credit < 1) return { side, supplier, factor, credit: rec.credit, delivered: 0 };

    const airCat = world.getAvailableAircraftCatalog?.(strategicState, side) || [];
    if (!airCat.length) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    const capOf = (b) => (b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12);
    const totalCap = ownBases.reduce((a, b) => a + capOf(b), 0);
    const totalAir = ownBases.reduce((a, b) => a + Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0), 0);
    const sideAtWar = (getLogi().ALL_FACTIONS || []).some((o) => o !== side && global.SolomonHistorical?.isWarPair?.(side, o, strategicState));
    if (totalAir >= totalCap * (sideAtWar ? 0.85 : 0.65)) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    const target = ownBases.slice().sort((a, b) => {
      const ra = Object.values(a.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0) / Math.max(1, capOf(a));
      const rb = Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0) / Math.max(1, capOf(b));
      return ra - rb;
    })[0];
    const room = capOf(target) - Object.values(target.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0);
    if (room <= 0) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    // 到着拠点の資材（鉄鋼・弾薬）が無ければ受け入れ整備ができず停止、不足時は比例減衰
    const materialMul = Math.min(1, Math.max(0, target.iron || 0) / 40, Math.max(0, target.ammo || 0) / 30);
    if (materialMul <= 0) return { side, supplier, factor, credit: rec.credit, delivered: 0, reason: 'noMaterial' };
    const compatible = airCat.filter((c) => {
      const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey];
      return target.airType !== 'seaplane' || sp?.isSeaplane;
    });
    if (!compatible.length) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    // 既存配備機種を優先（整備・補給の共通化）、なければカタログ先頭
    const existing = compatible.find((c) => (target.airUnits?.[c.airKey] || 0) > 0);
    const pick = existing || compatible[0];
    const delivered = Math.max(1, Math.min(4, room, Math.round(4 * materialMul)));
    rec.credit -= 1;
    rec.totalAircraft += delivered;
    rec.lastSupplier = supplier;
    consumeSupplierMachineTools(strategicState, supplier, IMPORT_POOL_COST);
    target.iron = Math.max(0, (target.iron || 0) - Math.min(target.iron || 0, 40));
    target.ammo = Math.max(0, (target.ammo || 0) - Math.min(target.ammo || 0, 30));
    airApi?.initBaseAirUnits?.(target);
    target.airUnits[pick.airKey] = (target.airUnits[pick.airKey] || 0) + delivered;
    // 装備も少量供与。部隊規模に応じた上限を超えて積み増さない。
    const equipmentCapOf = (u) => Math.max(12, Math.min(80, Math.round((u.manpower || 0) / 200)));
    const equipmentTotalOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
    const unitCandidates = [
      ...(target.groundUnits || []).filter((u) => u.owner === side && !u.marching),
      ...(strategicState.bases || []).filter((b) => b.owner === side)
        .flatMap((b) => (b.groundUnits || []).filter((u) => u.owner === side && !u.marching))
    ];
    const unit = unitCandidates.find((u) => equipmentTotalOf(u) < equipmentCapOf(u));
    let equipmentDelivered = 0;
    if (unit) {
      if (!unit.equipment) unit.equipment = {};
      const existingKeys = Object.entries(unit.equipment).filter(([, v]) => (v || 0) > 0);
      // 既存装備がなければ供与装備。ボフォース40mmは1942年以降のみ（それ以前は輸出実績のある20mm機関砲）
      const year = strategicState.eraYear || 1935;
      const key = existingKeys.length
        ? existingKeys.sort((a, b) => (b[1] || 0) - (a[1] || 0))[0][0]
        : (year >= 1942 ? 'bofors_40mm' : 'cn_20mm_aa');
      equipmentDelivered = Math.min(3, equipmentCapOf(unit) - equipmentTotalOf(unit));
      if (equipmentDelivered > 0) {
        unit.equipment[key] = (unit.equipment[key] || 0) + equipmentDelivered;
        rec.totalEquipment += equipmentDelivered;
      }
    }
    getEcon().syncBaseFuelTotal?.(target);
    return { side, supplier, factor, credit: rec.credit, delivered, equipmentDelivered, baseId: target.id, airKey: pick.airKey };
  }

  // 4. AIの単艦新造艦統合＆艦隊戦略移動
  function runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth) {
    const logi = getLogi(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    if (!ownFleets.length) return;

    // 同じ港に入港中の小規模艦隊を主力艦隊へ統合（艦数上限まで）
    const mainFleets = ownFleets.filter((f) => f.type !== 'TP' && f.type !== 'SS');
    const tinyFleets = ownFleets.filter((f) => f.dockedBaseId && f.type !== 'TP' && f.type !== 'SS' && (f.ships || []).filter((s) => !s.sunk).length <= 2);
    tinyFleets.forEach((tf) => {
      const host = mainFleets.find((mf) => mf.id !== tf.id && mf.dockedBaseId === tf.dockedBaseId && (mf.ships || []).filter((s) => !s.sunk).length <= 10);
      if (host) shipApi.mergeFleets?.(host, tf, strategicState);
    });

    const ownPorts = (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false && (b.portLv || 0) >= 2);
    const enemyFleets = (strategicState.fleets || []).filter((f) => !f.dockedBaseId && logi.areFactionsAtWar?.(side, f.owner, eraYear, eraMonth) && (f.ships || []).some((s) => !s.sunk));
    const priorityZones = (world.STRATEGIC_SEA_ZONES || []).filter((z) => (doctrine.priorityZones || []).includes(z.id));

    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side || f.aiInvasionTargetId) return; // 侵攻作戦中の艦隊は通常運用で転進させない
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      if (alive.some((sh) => sh.refitJob || sh.repairJob)) return;
      if (f.waypoints?.length) return;

      // 損傷艦や弾薬・燃料低下時は最寄り味方軍港へ帰投して自動補給
      const needsResupply = (f.fuel || 0) < (f.maxFuel || 1000) * 0.42 || (f.ammoPct ?? 100) < 55;
      const hasDamaged = alive.some((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2);

      if ((needsResupply || hasDamaged) && ownPorts.length) {
        const nearestPort = ownPorts
          .slice()
          .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0];
        if (nearestPort) {
          const dist = logi.calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon);
          if (dist <= 30) {
            f.dockedBaseId = nearestPort.id;
            f.lat = nearestPort.lat;
            f.lon = nearestPort.lon;
          } else {
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[nearestPort.lat,nearestPort.lon]) || [[nearestPort.lat,nearestPort.lon]];
          }
        }
        return;
      }

      // 平時は軍港待機（必要時のみ哨戒移動）。交戦相手がこの戦域にいない場合
      // （例: 1941年ソ連の対独交戦のみ）も平時運用とし、燃料枯渇出撃を防ぐ
      const theaterWar = atWar && (enemyFleets.length > 0
        || (strategicState.bases || []).some((b) => logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)
          && ownPorts.some((p) => logi.calcNauticalMiles(p.lat, p.lon, b.lat, b.lon) <= 1500)));
      if (!theaterWar) {
        if (!f.dockedBaseId && ownPorts.length) {
          const home = ownPorts.slice().sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0];
          if (home) {
            if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 30) {
              f.dockedBaseId = home.id; f.lat = home.lat; f.lon = home.lon;
            } else {
              f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[home.lat,home.lon]) || [[home.lat,home.lon]];
            }
          }
        }
        return;
      }

      // 戦時：輸送船団は自軍拠点間を移動、戦闘艦隊・潜水艦は重点海域または敵艦隊海域へ出撃
      if (f.type === 'TP') {
        if (ownPorts.length >= 2 && rngRandom() < 0.35) {
          const dest = ownPorts[Math.floor(rngRandom() * ownPorts.length)];
          if (dest && dest.id !== f.dockedBaseId) {
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[dest.lat,dest.lon]) || [[dest.lat,dest.lon]];
          }
        }
        return;
      }

      // 交戦相手の艦隊が近くにいる場合は迎撃へ
      const nearbyEnemy = enemyFleets
        .map((ef) => ({ ef, dist: logi.calcNauticalMiles(f.lat, f.lon, ef.lat, ef.lon) }))
        .filter((x) => x.dist <= 950)
        .sort((a, b) => a.dist - b.dist)[0];

      if (nearbyEnemy && rngRandom() < 0.55) {
        f.dockedBaseId = null;
        f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]) || [[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]];
        return;
      }

      if (priorityZones.length && rngRandom() < 0.45) {
        const targetZone = priorityZones[Math.floor(rngRandom() * priorityZones.length)];
        if (targetZone && targetZone.id !== f.strategicZoneId) {
          f.dockedBaseId = null;
          f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[targetZone.lat,targetZone.lon]) || [[targetZone.lat,targetZone.lon]];
        }
      }
    });
  }

  // 5. AI侵攻: 交戦中のAIが揚陸部隊を積んで敵拠点へ上陸する最小ループ
  function runAiInvasion(strategicState, side, eraYear, eraMonth, logs) {
    const logi = getLogi(), econ = getEcon(), shipApi = global.SolomonShips;
    if (!shipApi?.executeAmphibiousLanding) return;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && f.type !== 'SS' && (f.ships || []).some((sh) => !sh.sunk));

    // 到着判定: 侵攻目標の近傍に着いたら強襲上陸を実行
    ownFleets.forEach((f) => {
      if (!f.aiInvasionTargetId) return;
      const target = (strategicState.bases || []).find((b) => b.id === f.aiInvasionTargetId);
      if (!target || target.owner === side || logi.isAlliedFaction?.(target.owner, side)) { f.aiInvasionTargetId = null; return; }
      if (logi.calcNauticalMiles(f.lat, f.lon, target.lat, target.lon) <= 45) {
        f.dockedBaseId = null; f.waypoints = [];
        const r = shipApi.executeAmphibiousLanding(f, target, 'day', turn, strategicState.factions, null, strategicState);
        if (r.ok) logs.push(...(r.logs || []));
        // 揚陸上限で降り切れなかった部隊は次ターン以降も波状揚陸を続ける
        const troopsLeft = (f.troopLoad || []).some((u) => (u.manpower || 0) > 0);
        if (!troopsLeft || target.owner === side) f.aiInvasionTargetId = null;
      }
    });
    if (ownFleets.some((f) => f.aiInvasionTargetId)) return; // 同時侵攻は1作戦まで
    if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
    if ((strategicState.aiInvasionCooldown[side] || 0) > turn) return;

    // 出撃可能な艦隊（自軍港に在泊し、積める部隊がある）
    const candidates = ownFleets.filter((f) => f.dockedBaseId && !f.waypoints?.length);
    for (const fleet of candidates) {
      const home = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId && b.owner === side);
      if (!home) continue;
      const unit = (home.groundUnits || []).filter((u) => u.owner === side && !u.marching && (u.manpower || 0) >= 1500)
        .sort((a, b) => (b.manpower || 0) - (a.manpower || 0))[0];
      if (!unit) continue;
      const targets = (strategicState.bases || [])
        .filter((b) => b.owner !== side && b.owner !== 'NEUTRAL' && !logi.isAlliedFaction?.(b.owner, side) && b.canLand !== false && isWar(b.owner))
        .map((b) => {
          const defMen = (b.groundUnits || []).filter((u) => !u.marching).reduce((a, u) => a + (u.manpower || 0), 0);
          const dist = logi.calcNauticalMiles(home.lat, home.lon, b.lat, b.lon);
          const value = (b.portLv || 0) * 2 + (b.airbaseLv || 0) * 2 + Object.values(b.industry || {}).reduce((a, v) => a + (v || 0), 0);
          return { b, defMen, dist, score: value * 60 - dist * 0.35 - defMen * 0.15 };
        })
        .filter((x) => x.dist <= 1800 && x.defMen < unit.manpower * 0.85)
        .sort((a, b) => b.score - a.score);
      const target = targets[0]?.b;
      if (!target) continue;
      home.groundUnits = home.groundUnits.filter((u) => u !== unit);
      fleet.troopLoad = [...(fleet.troopLoad || []), unit];
      fleet.dockedBaseId = null;
      fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat,fleet.lon],[target.lat,target.lon]) || [[target.lat,target.lon]];
      fleet.aiInvasionTargetId = target.id;
      strategicState.aiInvasionCooldown[side] = turn + 40;
      if (side === (strategicState.playerSide || 'JP') || logi.isAlliedFaction?.(side, strategicState.playerSide || 'JP')) logs.push(`【侵攻作戦】${logi.ownerLabel?.(side) || side}の${fleet.short}が${unit.name}（${unit.manpower}名）を積載し、${target.short}へ向けて出撃しました。`);
      return;
    }
  }

  // 戦略AIメイン実行（輪番評価で軽量動作）
  function processStrategicAITurn(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || strategicState.mode !== 'strategic') return logs;

    const playerSide = strategicState.playerSide || 'JP';
    const turn = strategicState.currentTurn || 1;
    const eraYear = strategicState.eraYear || 1935;
    const eraMonth = strategicState.eraMonth || 1;
    const aiFactions = (logi.ALL_FACTIONS || []).filter((code) => code !== playerSide);

    aiFactions.forEach((side, idx) => {
      runAiInvasion(strategicState, side, eraYear, eraMonth, logs);
      // 3ターン周期の輪番評価（全陣営の負荷分散）
      if ((turn + idx) % 3 !== 0) return;

      const doctrine = AI_FACTION_DOCTRINES[side] || AI_FACTION_DOCTRINES.UK;
      const atWar = isFactionAtWarWithAnyone(side, eraYear, eraMonth);
      const isMobilizing = atWar || eraYear >= (doctrine.mobilizationYear || 1939);

      // 輸入・供与補充は平時から細く続く（動員前でも減耗のみにしない）
      runImportedReplenishment(strategicState, side);
      if (isMobilizing) {
        runAiIndustry(strategicState, side, eraYear, logs);
        runAiShipbuilding(strategicState, side, doctrine, atWar);
        runAiMilitaryProduction(strategicState, side, atWar);
      }
      runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth);
    });

    return logs;
  }

  global.SolomonStrategicAI = {
    AI_FACTION_DOCTRINES,
    processStrategicAITurn,
    runImportedReplenishment,
    importSupplyFactor
  };
})(window);