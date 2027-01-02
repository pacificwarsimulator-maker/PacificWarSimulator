(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(getLogi().isFriendlyFaction?.(owner, side)); // 正本: game/logistics.js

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
    const cap = getLogi().capOf(maxS, key); // 備蓄上限の正本は logistics capOf
    const cur = Number.isFinite(base[key]) ? base[key] : 0;
    const next = Math.max(cur, Math.min(cap, cur + amount));
    base[key] = next;
    return Math.max(0, next - cur);
  }
  // 軍需工場の稼働ライン数（損傷を差し引いた実効Lv基準。実処理と表示で共通）。
  // 占領逓減の第2段階接続（2027-01-01）: 治安由来の逓減だけを作業速度
  // （平方根）でライン数へ反映する。同盟要請負担は産出側で既に効いて
  // いるため、ライン数へ重ねて二重に罰しない。治安70では従来どおり。
  // 実行中ジョブが新しい上限を超えても止めず、新規発注だけを絞る。
  function getFactoryMaxLines(base) {
    const eff = effectiveIndustryLv(base, 'militaryFactory');
    if (eff <= 0) return 0;
    const baseLines = Math.min(6, Math.max(2, eff));
    const rate = occupationSecurityWorkRate(base);
    if (rate >= 1) return baseLines;
    return Math.max(1, Math.min(baseLines, Math.floor(baseLines * rate)));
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
      // 工業・資源の個性: 軍需・民需工場の集積は屑鉄回収・工作機械産出の
      // 施設別重みへ1回だけ掛ける（航空機・造船集積の表し方。第5段階）。
      // 製鉄所の重みには掛けない（製鉄産出側で既に効いており二重計上になる）。
      const traitOut = getLogi().getBaseIndustryTrait?.(base)?.outputMul || {};
      const eff = Object.entries(rate.perFacilityLv).reduce(
        (a, [fk, w]) => a + effectiveIndustryLv(base, fk) * w
          * ((fk === 'militaryFactory' || fk === 'civilianFactory') ? (traitOut[fk] || 1) : 1), 0);
      return total > 0 ? prod * eff / total : prod;
    }
    if (rate?.facilityKey) {
      const lv = ind[rate.facilityKey] || 0;
      // 工業・資源の個性: 対象施設の産出倍率を1回だけ掛ける（施設連動）
      const traitMul = getLogi().getBaseIndustryTrait?.(base)?.outputMul?.[rate.facilityKey] || 1;
      return lv > 0 ? prod * effectiveIndustryLv(base, rate.facilityKey) / lv * traitMul : prod;
    }
    // 食料産地の個性（第7段階）: 糧食の一次産出に1回だけ掛ける。
    // 工業系の産出倍率は糧食に掛からないため重ならず、貿易の産出推定も
    // この正本を読むため自動で追随する。
    if (resourceKey === 'food') {
      // 漁業／火山性土壌の個性（第9段階）も同じ正本へ1回だけ掛ける
      // （食料産地系と対象は重ならない）。
      return prod * (getLogi().getBaseProvisionTrait?.(base)?.foodProdMul || 1)
        * (getLogi().getBaseCivicTrait?.(base)?.foodProdMul || 1);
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

  // セーブ／移行は game/strategic-save.js へ切り出し済み（公開APIは従来どおり）
  const migrateStrategicBasesTo12Resources = (...a) => global.SolomonStrategicSave.migrateStrategicBasesTo12Resources(...a);
  const exportStrategicSaveData = (...a) => global.SolomonStrategicSave.exportStrategicSaveData(...a);
  const importStrategicSaveData = (...a) => global.SolomonStrategicSave.importStrategicSaveData(...a);
  // 駐留部隊・航空隊の維持消費（1ターン=3日）。糧食・真水は兵員、航燃・弾薬は航空機数に比例
  function getBaseUpkeepConsumption(base) {
    // 維持は所有者・同盟国の駐留部隊のみ（敵部隊を行軍中含め所有者在庫で養わない）
    const manpower = (base?.groundUnits || [])
      .filter((u) => !u.marching && (u.owner === base.owner || getLogi().isAlliedFaction?.(u.owner, base.owner)))
      .reduce((a, u) => a + Math.max(0, Number.isFinite(u.manpower) ? u.manpower : 0), 0);
    const aircraft = Object.values(base?.airUnits || {}).reduce((a, c) => a + Math.max(0, Number.isFinite(c) ? c : 0), 0);
    const cityUse = Math.round(Math.max(0, Number.isFinite(base?.population) ? base.population : 0) * 0.15);
    // 港湾・補給の個性: 現地調達の弱い港は糧食維持が重く、米の産地は軽い
    // （収支表示・実処理・貿易の国内需要推定はこの単一正本を読む）
    // 交通結節・軌間系の個性（第2段階）: 倉庫集積の厚さ／結節都市の消費
    // 食料・医療の個性（第7段階）: 病院・首都の糧食消費。港湾系・交通系
    // との合成に上限1.10を置き、大連・青島のような重なりでも膨らませない。
    // 歴史・象徴の個性（第8段階）: 首都・行政都市の消費（合成上限は共通）
    const supplyUseMul = Math.min(1.10, (getLogi().getBasePortTrait?.(base)?.supplyUseMul || 1)
      * (getLogi().getBaseTransportTrait?.(base)?.supplyUseMul || 1)
      * (getLogi().getBaseProvisionTrait?.(base)?.supplyUseMul || 1)
      * (getLogi().getBaseHistoryTrait?.(base)?.supplyUseMul || 1)
      * (getLogi().getBaseCivicTrait?.(base)?.supplyUseMul || 1));
    // 気候の個性: 乾燥地は真水維持が重く、多雨地は軽い（月は天候側の現在月）
    // 食料産地の個性: 灌漑の真水需要（気候系と対象は重ならない）
    const waterUseMul = (getLogi().getBaseClimateTrait?.(base)?.waterUseMul || 1)
      * (getLogi().getBaseProvisionTrait?.(base)?.waterUseMul || 1)
      * (getLogi().getBaseCivicTrait?.(base)?.waterUseMul || 1);
    return {
      food: Math.round((Math.round(manpower / 500) + cityUse) * supplyUseMul), water: Math.round((Math.round(manpower / 500) + cityUse) * waterUseMul),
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
  // 占領後生産逓減: 治安70で満額、日本占領直後（治安38）で約70%。同盟要請負担とは二重に掛けない。
  // 治安由来の占領逓減だけを取り出す（同盟要請負担と分離する正本）。
  function occupationSecurityMul(base) {
    if (!base || base.owner === 'NEUTRAL') return 1;
    const security = Number.isFinite(base.security) ? Math.max(0, Math.min(70, base.security)) : 70;
    return Math.max(0.35, Math.min(1, 0.35 + 0.65 * security / 70));
  }
  function occupationProductionMul(base) {
    if (!base || base.owner === 'NEUTRAL') return 1;
    const occupationMul = occupationSecurityMul(base);
    // 同盟要請負担とは二重に掛けず、効いている方（小さい方）だけを取る。
    // 負担があると占領逓減が消える形にすると負担解消直後に産出が跳ね落ちるため。
    const allyBurdenMul = Number.isFinite(base.allyBurdenFactor)
      ? Math.max(0.82, Math.min(1, base.allyBurdenFactor)) : 1;
    return Math.min(occupationMul, allyBurdenMul);
  }
  // 占領逓減の工期接続（2026-12-26）: 産出逓減をそのまま工期へ掛けると
  // 占領直後の工事が過度に止まるため、平方根を作業速度として使う。
  // 治安70・同盟負担なしでは1で従来工期と一致する。
  function occupationWorkRate(base) {
    return Math.sqrt(Math.max(0.01, occupationProductionMul(base)));
  }
  // ライン数・施工枠用（2027-01-01第2段階）: 同盟負担を含まない治安分
  // だけの作業速度。負担は産出で効いているため枠へ重ねない。
  function occupationSecurityWorkRate(base) {
    return Math.sqrt(Math.max(0.01, occupationSecurityMul(base)));
  }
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
    // 同盟要請負担と占領逓減は occupationProductionMul 内で小さい方を取る
    const occupationMul = occupationProductionMul(base);
    const prodMul = (Number.isFinite(rawMul) ? Math.max(0, rawMul) : 1.0) * battleMul * occupationMul; // occupationMul は同盟負担との小さい方
    const ind = base.industry || {};
    const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
    const addProducedStored = (k, amount) => {
      if (!breakdown[k] || amount <= 0) return 0;
      const cap = getLogi().capOf(maxS, k);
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
        activeLv: effLv, totalLv: lv, ratio: lv > 0 ? Number(((effLv / lv) * battleMul * occupationMul).toFixed(2)) : 0,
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
      // 工業・資源の個性: 主原料消費（inputMul）と産出（outputMul）。
      // 石炭・屑鉄の別勘定には掛けない。
      const indTrait = getLogi().getBaseIndustryTrait?.(base);
      const traitInputMul = indTrait?.inputMul?.[rec.facilityKey] || 1;
      const traitOutputMul = indTrait?.outputMul?.[rec.facilityKey] || 1;
      let inputRatio = 1.0;
      if (rec.inputKey && rec.inputPerLv > 0) {
        const perLvNeed = (isSteel ? rec.inputPerLv - (rec.scrapSubstitutePerLv || 0) * scrapRatio : rec.inputPerLv) * traitInputMul;
        // 稼働率（占領・戦闘・技術）で産出が減る分、主原料の所要も比例して減らす
        const needInput = Math.max(1, Math.round(perLvNeed * effLv * prodMul)), availInput = projected[rec.inputKey] || 0;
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
      let scale = effLv * inputRatio * coalRatio * prodMul * scrapEff * machineMul * traitOutputMul;
      let capRatio = 1;
      Object.entries(rec.outputsPerLv || {}).forEach(([outKey, perLv]) => {
        const gain = perLv * scale;
        if (gain <= 0) return;
        const cap = getLogi().capOf(maxS, outKey);
        capRatio = Math.min(capRatio, Math.max(0, cap - (projected[outKey] || 0)) / gain);
      });
      capRatio = Math.min(1, capRatio);
      if (rec.inputKey && rec.inputPerLv > 0) {
        const perLvNeed = (isSteel ? rec.inputPerLv - (rec.scrapSubstitutePerLv || 0) * scrapRatio : rec.inputPerLv) * traitInputMul;
        addConsumedActual(rec.inputKey, Math.round(perLvNeed * effLv * prodMul * inputRatio * coalRatio * capRatio));
        if (isSteel && scrapPerLv > 0) addConsumedActual('scrapIron', Math.round(scrapPerLv * effLv * prodMul * scrapRatio * inputRatio * coalRatio * capRatio));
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
        ratio: Number(((effLv / totalLv) * inputRatio * scrapEff * coalRatio * machineMul * battleMul * occupationMul).toFixed(2)),
        shortageKey, shortageLabel, outputText: outParts.join('・') || '稼働中'
      };
    });

    ['militaryFactory', 'civilianFactory'].forEach((fk) => {
      const lv = ind[fk] || 0;
      if (lv <= 0) return;
      const effLv = effectiveIndustryLv(base, fk);
      industryStatus[fk] = {
        activeLv: effLv, totalLv: lv, ratio: lv > 0 ? Number(((effLv / lv) * machineFactor * battleMul * occupationMul).toFixed(2)) : 0,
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
    // 自軍のみ正確集計。同盟・使用権拠点は概況件数だけ（真値漏れ是正第3段階）
    const friendlyBases = (strategicState?.bases || []).filter((b) => b.owner === side);
    const alliedBases = (strategicState?.bases || []).filter((b) => b.owner !== side
      && (isFriendly(b.owner, side) || b.accessOwner === side));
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

    const alliedShortageCount = alliedBases.filter((b) => Object.values(
      simulateBaseIndustry(b, strategicState.factions).industryStatus || {})
      .some((st) => Boolean(st?.shortageKey))).length;
    return { baseCount: friendlyBases.length, totals, netDelta, shortageBases,
      alliedOverview: { baseCount: alliedBases.length,
        shortageCount: alliedShortageCount } };
  }

  // 地図外・後方からの資源流入（2026-12-25 判断1・4）。定義は
  // data/strategic-world.js OFFMAP_RESOURCE_INFLOW が正本。需要施設の投入量から
  // 地図内供給施設の名目産出を差し引いた不足分だけを補うため、旧セーブに残る
  // 旧施設Lv（削減前の弾薬工場・鉱山等）とは二重計上しない。援蒋ルートの
  // 鉄鋼供給分は中国分から差し引く。1ターンに1回だけ（再呼び出しで二重化しない）。
  // 収支表示（simulateBaseIndustry）には含めない（貿易輸入と同じ扱い）。
  // 絶対上限 capPerTurn（初期流入の約1.5倍）と在庫連動（需要拠点の在庫が
  // stockTargetTurns 分を超えると逓減し2倍で停止）で、施設増設・転用による
  // 無制限・無償の流入を防ぐ（2026-12-25監査修正E）。
  // 援蒋ルートは流入処理の後に納入されるため、稼働フラグ（前ターンの値）では
  // 開始ターンに差引が1ターン遅れて二重計上になる。今ターンの納入予定を
  // processAidChiangRoutes と同じ条件で判定する（鉄鋼供給ルートのみ係数・差引対象）。
  function aidChiangIronThisTurn(strategicState) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const year = strategicState.eraYear || 1935, month = strategicState.eraMonth || 1;
    const isPastDate = (y, m) => year > y || (year === y && month >= m);
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    if (baseMap.get('chongqing')?.owner !== 'CN') return 0;
    let iron = 0, burmaActive = false;
    (world?.AID_CHIANG_ROUTES || []).forEach((def) => {
      const started = isPastDate(def.startYear, def.startMonth);
      let ended = def.endYear && isPastDate(def.endYear, def.endMonth);
      if (def.id === 'aid_burma_road' && year === 1940 && month >= 7 && month <= 10) ended = true;
      if (def.id === 'aid_burma_road' && isPastDate(1945, 1)
        && ['lashio', 'kunming'].every((id) => baseMap.get(id)?.owner === 'CN')) ended = false;
      if (def.id === 'aid_indochina' && strategicState.historical?.flags?.northernIndochina) ended = true;
      if (def.id === 'aid_northwest' && strategicState.historical?.europe?.barbarossa) ended = true;
      if (!started || ended) return;
      if (def.id === 'aid_hump_airlift' && burmaActive) return;
      const blockedByAxis = (def.chokepointIds || []).some((bid) => {
        const b = baseMap.get(bid);
        return b && (logi.getAllianceKey?.(b.owner) === 'AXIS' || b.accessOwner === 'JP');
      });
      if (blockedByAxis) return;
      if (def.id === 'aid_burma_road') burmaActive = true;
      iron += def.supplyPerTurn?.iron || 0;
    });
    return iron;
  }
  function offmapInflowFactor(strategicState, side, aidIron = 0) {
    const bases = strategicState.bases || [];
    const byId = (id) => bases.find((b) => b.id === id);
    const atWar = (a, b) => Boolean(global.SolomonStrategicTrade?.isAtWar?.(strategicState, a, b)
      ?? getLogi().areFactionsAtWar?.(a, b, strategicState.eraYear || 1935, strategicState.eraMonth || 1));
    if (side === 'SU') {
      // シベリア鉄道の西側入口（イルクーツク／クラスノヤルスク）を両方失うと
      // 流入はほぼ止まる。どちらか保持していれば鉄道は西方と繋がる
      // （2027-01-01クラスノヤルスク追加。海上封鎖・対日開戦では止まらない）。
      const entryHeld = ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'tashkent'].some((id) => { // ケメロヴォは支線単独では西方接続にならない（監査2027-01-01）。タシュケントは中央アジア鉄道で地図外西方へ接続（拠点追加第2段階）
        const entry = byId(id);
        return entry && (isFriendly(entry.owner, 'SU') || entry.accessOwner === 'SU'); // 使用権でも鉄道は使える（再監査2027-01-01）
      });
      return entryHeld ? 1 : 0.15;
    }
    if (side === 'CN') {
      if (!atWar('CN', 'JP')) return 1; // 平時は沿岸輸入
      const portsHeld = ['shanghai', 'guangzhou', 'tianjin', 'qingdao']
        .filter((id) => byId(id)?.owner === 'CN').length;
      const portFactor = portsHeld >= 2 ? 0.7 : portsHeld === 1 ? 0.5 : 0.25;
      // 鉄鋼を運ぶ援蒋ルートが今ターン稼働するときだけ係数を上げる
      // （西北ルートのみ稼働では鉄鋼は届かない）。
      return Math.max(portFactor, aidIron > 0 ? 0.8 : 0.25);
    }
    if (side === 'TH') {
      if (byId('bangkok')?.owner !== 'TH') return 0;
      if (atWar('TH', 'JP')) return 0.6; // 連合国側からの輸入に切替
      if (atWar('TH', 'US') || atWar('TH', 'UK')) return 0.7; // 日本経由のみ
      return 1;
    }
    if (side === 'AU') return atWar('AU', 'JP') ? 0.85 : 1; // 船団護衛下の英米輸入
    if (side === 'UK') {
      // 欧州交戦では本土優先・船団制約で細る。本土陥落相当は船腹崩壊
      // （初期の35%未満）で代替判定し、帝国残存分だけに絞る。
      const cargo = strategicState.historical?.shipping?.UK?.cargo;
      const cargoBase = global.SolomonHistorical?.SHIPPING_BASE?.UK?.cargo || 0;
      if (Number.isFinite(cargo) && cargoBase > 0 && cargo < cargoBase * 0.35) return 0.35;
      return atWar('UK', 'DE') || atWar('UK', 'IT') ? 0.7 : 1;
    }
    if (side === 'NL') {
      // 1940年5月の本国占領以降は亡命政府・連合国供与分だけに細る。
      const ym = (strategicState.eraYear || 1935) * 12 + (strategicState.eraMonth || 1);
      if (byId('jakarta')?.owner !== 'NL' && byId('soerabaja')?.owner !== 'NL') return 0.15;
      if (ym >= 1940 * 12 + 5) return 0.35;
      return atWar('NL', 'DE') ? 0.7 : 1;
    }
    return 1; // US: 東海岸・中西部からの国内輸送は開戦・封鎖で止まらない
  }
  function processOffmapResourceInflow(strategicState) {
    const world = global.SolomonStrategicWorld;
    const defs = world?.OFFMAP_RESOURCE_INFLOW;
    if (!strategicState || !defs) return null;
    const turn = strategicState.currentTurn || 1;
    if (strategicState.offmapInflowTurn === turn) return strategicState.lastOffmapInflow || null;
    strategicState.offmapInflowTurn = turn;
    const recipes = world.REFINING_RECIPES || {};
    const primaryRates = world.PRIMARY_PRODUCTION_RATES || {};
    const aidIron = aidChiangIronThisTurn(strategicState);
    const record = { turn, byFaction: {} };
    Object.entries(defs).forEach(([side, entries]) => {
      const ownBases = (strategicState.bases || []).filter((b) => b.owner === side);
      if (!ownBases.length) return;
      const factor = offmapInflowFactor(strategicState, side, aidIron);
      record.byFaction[side] = entries.map((entry) => {
        const needs = entry.needs || [[entry.needFacility,
          entry.needPerLv ?? recipes[entry.needFacility]?.inputPerLv ?? 0]];
        const supplyPerLv = entry.supplyFacility
          ? (recipes[entry.supplyFacility]?.outputsPerLv?.[entry.resourceKey]
            ?? primaryRates[entry.resourceKey]?.perLv ?? 0)
          : 0;
        const needOf = (b) => needs.reduce((a, [fk, perLv]) => a + effectiveIndustryLv(b, fk) * perLv, 0);
        const need = ownBases.reduce((a, b) => a + needOf(b), 0) + (entry.fixedNeedPerTurn || 0);
        const domesticSupply = entry.supplyFacility
          ? ownBases.reduce((a, b) => a + effectiveIndustryLv(b, entry.supplyFacility) * supplyPerLv, 0)
          : 0;
        const deficit = entry.fixedPerTurn != null
          ? entry.fixedPerTurn
          : Math.max(0, need - domesticSupply);
        // 配分は需要拠点の地元不足（需要−地元供給）に比例させる。
        // 固定量流入（セメント）は weightPerLv×施設Lvを配分重みに使う。
        let weights = ownBases.map((b) => ({
          base: b,
          weight: entry.weightPerLv != null
            ? effectiveIndustryLv(b, entry.needFacility) * entry.weightPerLv
            : Math.max(0, needOf(b)
              - (entry.supplyFacility ? effectiveIndustryLv(b, entry.supplyFacility) * supplyPerLv : 0))
        })).filter((x) => x.weight > 0);
        if (!weights.length && deficit > 0) {
          // 需要施設を全て失っても固定需要分は港湾拠点へ届く（在庫上限で止まる）
          weights = ownBases.map((b) => ({ base: b, weight: (b.portLv || 0) + 1 }));
        }
        // 在庫連動: 需要拠点の在庫が需要の stockTargetTurns 分を超えたら逓減
        const demandProxy = entry.fixedPerTurn != null ? entry.fixedPerTurn : need;
        const stockAtTargets = weights.reduce((a, x) => a + Math.max(0, x.base[entry.resourceKey] || 0), 0);
        const stockTurns = demandProxy > 0 ? stockAtTargets / demandProxy : 0;
        const stockTarget = entry.stockTargetTurns || 10;
        const stockFactor = stockTurns <= stockTarget ? 1
          : Math.max(0, 1 - (stockTurns - stockTarget) / stockTarget);
        const aidOffset = side === 'CN' && entry.resourceKey === 'iron' ? aidIron : 0;
        const capPerTurn = entry.capPerTurn != null ? entry.capPerTurn : Infinity;
        // 上限は援蒋分を含む外部供給全体に掛け、二重計上と上限超過を同時に防ぐ
        const inflow = Math.max(0,
          Math.min(capPerTurn, Math.round(deficit * (entry.coverage ?? 1) * factor * stockFactor))
          - aidOffset);
        let stored = 0, remaining = inflow;
        const wTotal = weights.reduce((a, x) => a + x.weight, 0);
        if (wTotal > 0 && inflow > 0) {
          // 端数は最大の需要拠点へ寄せ、合計が流入量と一致するようにする。
          // 備蓄上限で入り切らない分は、空きのある需要拠点へ順に振り替える。
          const sorted = weights.slice().sort((a, b) => b.weight - a.weight);
          const shares = sorted.map((x) => Math.floor(inflow * x.weight / wTotal));
          shares[0] += inflow - shares.reduce((a, v) => a + v, 0);
          sorted.forEach((x, i) => { if (shares[i] > 0) stored += addToBaseMax(x.base, entry.resourceKey, shares[i]); });
          remaining = inflow - stored;
          for (const x of sorted) {
            if (remaining <= 0) break;
            const got = addToBaseMax(x.base, entry.resourceKey, remaining);
            stored += got; remaining -= got;
          }
        }
        return {
          resourceKey: entry.resourceKey, label: entry.label, need, domesticSupply, deficit,
          coverage: entry.coverage ?? 1, factor, aidOffset, inflow, stored,
          capPerTurn: entry.capPerTurn ?? null,
          stockTurns: Math.round(stockTurns * 10) / 10, stockFactor
        };
      });
    });
    strategicState.lastOffmapInflow = record;
    return record;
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
        // 工業・資源の個性: 火災・事故で止まると復旧が長引く拠点は確率を下げる
        if (damagedKey && rngRandom() < Math.min(0.85, 0.25 * civLv * (getLogi().getBaseIndustryTrait?.(b)?.repairMul || 1))) {
          dmg[damagedKey] = Math.max(0, dmg[damagedKey] - 1);
          b.cement = Math.max(0, b.cement - AUTO_REPAIR_CEMENT_COST);
        }
      }
      // 維持消費の糧食不足は組織率低下として表れる（消費自体はシミュレーション側）
      // 気候の個性: マラリア地帯は組織回復が鈍り、乾燥地は速い。
      // 糧食不足時の低下には掛けない（疾病と飢餓を二重に数えない）。
      // 医療保養の個性（第7段階）: 療養・病院による回復。気候系との
      // 合成に上限1.20を置く（対象は重ねていないが将来の重なりでも抑える）。
      // 歴史・象徴の個性（第8段階）: 首都の行政・補充集積による再編成
      // （気候・医療との合成上限1.20は共通。対象は重ねていない）
      const orgRecoveryMul = Math.min(1.20,
        (getLogi().getBaseClimateTrait?.(b, strategicState.eraMonth)?.orgRecoveryMul || 1)
        * (getLogi().getBaseProvisionTrait?.(b)?.orgRecoveryMul || 1)
        * (getLogi().getBaseHistoryTrait?.(b)?.orgRecoveryMul || 1)
        * (getLogi().getBaseCivicTrait?.(b)?.orgRecoveryMul || 1));
      (b.groundUnits || []).forEach((u) => {
        u.orgPct = Math.max(30, Math.min(100, (u.orgPct ?? 100) + (sim.starved ? -3 : orgRecoveryMul)));
      });
      syncBaseFuelTotal(b);
    });
  }

  // 在泊艦隊の維持消費（燃料・糧食・真水）。出港中は航行消費側で扱う
  function processFleetUpkeep(strategicState) {
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    (strategicState.fleets || []).forEach((f) => {
      if (!f.dockedBaseId) {
        if ((f.ships || []).some((sh) => !sh.sunk)) {
          const hasAF = (f.ships || []).some((sh) => !sh.sunk && global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role === 'AF');
          const cur = Math.max(0, Math.min(100, Number.isFinite(f.waterPct) ? f.waterPct : 100));
          f.waterPct = Math.max(0, cur - (hasAF ? 12 : 24));
        }
        return;
      }
      f.waterPct = 100;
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
    // 汎用改装（変換型でないもの）は艦種係数で費用・工期を逓減する
    // （2026-12-24 改装経路第3段階）。変換型は史実工期・個別費用が正本。
    const roleFactor = isMajor ? 1 : (shipApi.getRefitRoleFactor?.(sc) ?? 1);
    // 艦級別deltaの大改装（テネシー級aa_1944 +17等）は汎用改装の
    // 一律工期・費用では実態に合わないため、艦種標準deltaを超える分を
    // 工期・費用へ比例させる（監査2026-12-25 A3）。
    const aaDelta = shipApi.getRefitAaDelta?.(presetKey, sc) || 0;
    const roleAaDelta = { BB: 10, CV: 10, CA: 10, CL: 10, CVL: 7, CVE: 7, DD: 6, DE: 5 }[sc.role] || 10;
    const deltaFactor = ['aa_1942', 'aa_1943', 'aa_1944'].includes(presetKey) && aaDelta > roleAaDelta
      ? aaDelta / roleAaDelta : 1;
    const scaled = (v) => Math.max(1, Math.round(v * roleFactor * deltaFactor + 1e-9));
    const pc = preset.cost || {};
    const cost = {
      iron: pc.iron ?? scaled(isMajor ? 240 : isFieldMod ? 25 : 100),
      cement: pc.cement ?? scaled(isMajor ? 160 : isFieldMod ? 25 : 80),
      ammo: pc.ammo ?? scaled(isMajor ? 150 : isFieldMod ? 25 : 80),
      skilled: pc.skilled ?? scaled(isMajor ? 900 : isFieldMod ? 60 : 350)
    };
    const arBonus = getDockedRepairShipBonus(strategicState, base);
    const rawDays = preset.days || scaled(isMajor ? 180 : isFieldMod ? 6 : 18);
    // deltaFactor は scaled 経由で工期・費用の両方へ効く
    // 工廠必須の大改装は工作艦の工期短縮を受けない（②③等は既存仕様どおり短縮）
    // 改装工期は史実工期・艦種係数が正本のため、港湾・補給の個性
    // （shipRepairMul）は掛けない。個性は損傷修理の工期だけに効く
    // （監査2027-01-01: 伊勢256日・鳳翔31日等の史実工期を歪めない）。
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
      requirements.push(presetKey === 'asw_upgrade' ? '後方での対潜兵装増備'
        : presetKey === 'apd_transport' ? '後方での揚陸改装' : '後方での対空機銃増備');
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
    const quote = { ok: true, presetKey, label: preset.label, days, rawDays, cost, roleFactor,
      ownerSide, assistedByRepairShip, requirements, effectText, targetKey, occupiesShipyard };
    // 条約港停泊では修理・改装は認めない（停泊と最低限の補給のみ。2026-12-23）
    // 使用権港（進駐先）では修理・改装も認める（条約港の最低限扱いとは
    // 別。2026-12-23判断待ちで統一範囲を記録）
    if (getLogi().isTreatyPortBase?.(base) && ownerSide !== base.owner && base.accessOwner !== ownerSide && !isFriendly(base.owner, ownerSide)) {
      return fail(`${base.short}は条約港のため、停泊と最低限の補給だけが認められています。改装は自軍・同盟国の港へ入港して行ってください。`, quote);
    }
    if (ship.sunk) return fail('撃沈された艦艇は改装できません。', quote);
    // 満州国工廠での主力艦化大改装も起工禁止と同じ趣旨で塞ぐ（条約迂回防止）
    const targetRole = targetKey ? shipApi.SHIP_CLASSES[targetKey]?.role : null;
    if (base.owner === 'MAN' && occupiesShipyard && ['BB', 'CV', 'CVL', 'CVE'].includes(targetRole)) {
      return fail('満州国では戦艦・空母への大改装は実施できません（主力艦工事は日本本土の造船工廠で実施してください）。', quote);
    }
    if (ship.refitJob) return fail(`${ship.name}はすでに改装工事中です（残${ship.refitJob.daysLeft}日）。`, quote);
    if (ship.repairJob) return fail(`${ship.name}は現在修理ドックに入渠中です。`, quote);
    if (!(sc.refitOptions || []).includes(presetKey)) {
      return fail(`${ship.name}（${sc.name}）はこの改装に対応していません。`, quote);
    }
    // 変換型改装は変換元艦級でのみ実施できる。派生艦級が候補を継承した
    // 場合に、艦級が変わらないまま delta だけ付く工事を防ぐ二重防御
    // （登録時正規化でも落とす。2026-12-24 間宮対空是正のバグチェック）。
    if (preset.convertMap && !preset.convertMap[ship.classKey]) {
      return fail(`${ship.name}（${sc.name}）はこの改装に対応していません。`, quote);
    }
    if (shipApi.getShipAppliedMods(ship).includes(presetKey)) return fail('すでに施工済みの改装です。', quote);
    // 艦級別の前提改装（レキシントン級の1943年型・1944年型は専用
    // 1942年改装60日が前提。2026-12-28）。UI・AIともこの見積もりを通る。
    const prereqMods = shipApi.getRefitPrerequisites?.(ship.classKey, presetKey) || [];
    const missingPrereq = prereqMods.filter((mk) => !shipApi.getShipAppliedMods(ship).includes(mk));
    if (missingPrereq.length) {
      const labels = missingPrereq.map((mk) => shipApi.REFIT_PRESETS[mk]?.label || mk);
      return fail(`${ship.name}は先に「${labels.join('」「')}」の施工が必要です（前提改装を迂回できません）。`,
        { ...quote, requirements: [...quote.requirements, `前提改装「${labels.join('」「')}」`] });
    }
    if (prereqMods.length) {
      quote.requirements.push(`前提改装「${prereqMods.map((mk) => shipApi.REFIT_PRESETS[mk]?.label || mk).join('」「')}」施工済み`);
    }
    // 1942年中間増備は後段（1943年型・1944年型）施工済みでは到達値へ
    // 吸収され効果がないため、無駄な工事を着工させない（2026-12-25 判断1）。
    if (presetKey === 'aa_1942'
      && shipApi.getShipAppliedMods(ship).some((mk) => mk === 'aa_1943' || mk === 'aa_1944')) {
      return fail(`${ship.name}は後段の対空改装が施工済みのため、1942年中間増備の効果は到達値へ吸収されています。`, quote);
    }
    // 専用1942年改装も後段施工済み（旧セーブ移行で補われた場合を除く）
    // では対空効果が吸収されるため無駄な工事を着工させない。ただし
    // 砲塔撤去・両用砲換装そのものは未施工なら意味があるため、
    // 後段だけが先行した旧状態では前提として施工を認める。
    const eraYear = strategicState?.eraYear || 1935;
    if (preset.minYear && eraYear < preset.minYear) {
      return fail(`「${preset.label}」は${preset.minYear}年以降の改装です（現在${eraYear}年）。`, quote);
    }
    // 後期艦級は対空・対潜兵装が諸元へ焼き付け済みのため、同年代改装の二重計上を防ぐ
    if (['aa_1942', 'aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense'].includes(presetKey) && !(ship.classKey === 'rin_bathurst_corvette' && presetKey === 'asw_upgrade') && (sc.build?.minYear || 1935) >= (preset.minYear || 0)) {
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
      let room = global.SolomonStrategicWorld?.limitedCapRoom?.(strategicState, ownerSide, 'ship', targetKey);
      // 変換元が変換先の別名合算対象（千歳型水母→軽空母）の場合、自艦は
      // 既に上限カウントへ入っているため、枠を1つ戻して判定する。
      // 戻さないと千歳・千代田の2隻保有で軽空母化が恒常的に施工不能になる
      // （2026-12-24補助艦監査）。
      if (room != null && global.SolomonStrategicWorld?.limitedKeysOf?.('ship', targetKey)?.includes(ship.classKey)) room += 1;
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
    // 港湾・補給の個性: 工廠の修理能力が高い港では損傷修理も速い
    const days = Math.max(2, Math.round(Math.max(3, st.severity * 6) / (arBonus.repairBonus * (getLogi().getBasePortTrait?.(base)?.shipRepairMul || 1))));
    ship.repairJob = { daysLeft: days, totalDays: days, baseId: base.id, paidBy: ownerSide,
      paidCost: { ...(hasIron ? { iron: ironCost } : {}), cement: cementCost },
      paidSkilled: Math.max(40, Math.round(st.severity * 90)) };
    return { ok: true, days, assistedByRepairShip: arBonus.hasRepairShip };
  }

  // 船腹下限（2026-12-26）: 徴用で初期船腹の25%を下回らせない。
  // AI既存判定と同じ境界（ちょうど25%は可）で、客船・沿岸船・特設艦艇・
  // 高速タンカーなど徴用母船を使う全経路に実トン数で適用する。
  function shippingFloorBlocker(owner, kind, now, need) {
    const base = global.SolomonHistorical?.SHIPPING_BASE?.[owner]?.[kind] || 0;
    if (!base || !(need > 0)) return '';
    const floor = base * 0.25;
    if (now - need >= floor) return '';
    const label = kind === 'tanker' ? 'タンカー船腹' : '貨物船腹';
    return `徴用すると${label}が初期船腹の25%（${Math.round(floor).toLocaleString()}トン）を下回るため徴用できません（必要${need.toLocaleString()}トン・現在${Math.round(now).toLocaleString()}トン・徴用後${Math.round(now - need).toLocaleString()}トン）。商船を建造して船腹を増やしてください。`;
  }

  // 艦艇建造の実工期見積もり（副作用なし。2026-12-25 保守性）。
  // 実工期は工作機械を控除した後の在庫で係数を評価するため、表示側が
  // 控除前の係数で計算すると中間在庫帯で表示より長くかかるずれが出ていた。
  // 起工側と表示側でこの関数を共有し、控除の順序・量・係数式は従来どおり
  // （実工期・資源消費は不変で、表示だけが実工期に一致する）。
  // ironCost は河川配備の費用倍率適用後の鉄鋼（未指定時は entry の費用）。
  // 熟練工配属による生産係数の低下も見積もりへ含める（実工期は不変）。
  function quoteShipConstructionDays(strategicState, base, entry, ironCost, options = {}) {
    if (!base || !entry) return null;
    const buildSpeedMul = strategicState?.factions?.[base.owner]?.techBonuses?.buildSpeedMul || 1.0;
    const iron = ironCost != null ? ironCost : (entry.resourceCost?.iron ?? entry.cost?.cement);
    const machineNeed = Math.round((iron || 200) / 25);
    const stockAfter = Math.max(0, (base.machineTools || 0) - Math.min(base.machineTools || 0, machineNeed));
    const shipRole = global.SolomonShips?.SHIP_CLASSES?.[entry.classKey]?.role;
    const allocKind = ['DD', 'PB', 'DE', 'APD'].includes(shipRole) ? 'escort' : 'naval';
    // 起工時は造船熟練工を配属してから生産係数を評価するため、表示側の
    // 見積もりでも同じ配属分を一時的に差し引いて評価し、必ず元へ戻す
    // （差し引かないと係数の丸めで表示が1日短く出る場合がある）。
    // 起工側は配属済みの状態で呼ぶため options.skilledConsumed で二重に引かない。
    const hist = global.SolomonHistorical;
    const mob = strategicState?.historical?.mobilization?.[base.owner];
    let prodMul = 1;
    if (hist?.productionMultiplier) {
      if (mob && !options.skilledConsumed && hist.shipCrewNeed) {
        const skilledBefore = mob.skilled || 0;
        mob.skilled = Math.max(0, skilledBefore - Math.round(hist.shipCrewNeed(entry.classKey) * 1.6));
        try {
          prodMul = hist.productionMultiplier(strategicState, base.owner, allocKind) || 1;
        } finally {
          mob.skilled = skilledBefore;
        }
      } else {
        prodMul = hist.productionMultiplier(strategicState, base.owner, allocKind) || 1;
      }
    }
    return Math.max(15, Math.round(entry.buildDays
      / (buildSpeedMul * machineToolFactorFor(stockAfter, getMachineToolNeed(base)) * prodMul
        * occupationWorkRate(base))));
  }

  // 小型船台（2027-01-01）: 造船工廠の無い陣営（満州国・タイ・仏印等）でも
  // 特設艦艇・小型哨戒艦艇へ到達できるよう、港湾Lv2以上の自軍港では
  // 小型哨戒艦艇（PB・浮力26以下）だけを同時1隻まで艤装・建造できる。
  // 大型艦・商船・AOは従来どおり工廠必須で、工廠の優位は残す。両陣営共通。
  function isSmallYardClass(classKey) {
    const sc = global.SolomonShips?.SHIP_CLASSES?.[classKey];
    return Boolean(sc && sc.role === 'PB' && (sc.buoyancy || 0) <= 26);
  }
  function canBuildAtBase(base, classKey) {
    if (!base) return false;
    if (base.isDockyard && (base.portLv || 0) >= 4) return true;
    return !base.riverPort && (base.portLv || 0) >= 2 && isSmallYardClass(classKey);
  }
  function startShipConstruction(strategicState, base, classKey, customName = '', actorSide = null, options = {}) {
    // 同盟国資産方針: actorSide指定時は自国工廠のみ起工可（省略時は所有国AIの自国運用）
    if (actorSide && base && actorSide !== base.owner) return { ok: false, reason: `${base.short}は同盟国の工廠です。新造艦の起工は同盟国が担当します（自軍艦の入港・補給・修理は可能です）。` };
    const world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    if (!strategicState || !base || !world || !shipApi) return { ok: false, reason: '造船この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    if (!canBuildAtBase(base, classKey)) return { ok: false, reason: isSmallYardClass(classKey)
      ? `${base.short}では小型哨戒艦艇を建造できません。港湾Lv2以上の自軍港が必要です。`
      : `${base.short}には大型造船ドックがありません。小型哨戒艦艇だけは港湾Lv2以上の自軍港でも建造できます。` };
    if (base.groundBattle?.active || global.SolomonHistorical?.hostilePresentAt?.(strategicState, base, base.owner)) return { ok: false, reason: `${base.short}は地上戦闘中のため起工できません。` };

    const eraYear = strategicState.eraYear || 1942;
    // 艦艇カタログ共有は傀儡関係（満州国軍が日本艦級を建造）のみに限定し、同盟国の主力艦建造逆転を防ぐ。
    // 満州国への共有はカタログ表示と同じ判定（河川砲艦・特設砲艦・輸送船級のみ。
    // 水雷艇・魚雷艇・掃海艇・駆潜艇・哨戒艇は含まない）で起工APIでも塞ぐ。
    const entry = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === classKey
      && (c.owner === base.owner || (c.owner === 'JP' && base.owner === 'MAN' && world.manSharedShipClass?.(c))));
    if (!entry) {
      if (base.owner === 'MAN' && shipApi.SHIP_CLASSES[classKey]?.owner === 'JP') {
        return { ok: false, reason: '満州国で建造できる日本艦級は河川砲艦・特設砲艦・輸送船級のみです（水雷艇・魚雷艇・掃海艇・駆潜艇・哨戒艇や主力艦は建造できません）。' };
      }
      return { ok: false, reason: '該当艦級の建造設計図がありません。' };
    }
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
    // 船腹下限は労働力消費より前に判定する（不可時に熟練工を消費しない）
    const floorBlock = shippingFloorBlocker(base.owner, 'cargo',
      strategicState.historical?.shipping?.[base.owner]?.cargo || 0, requisitionTonnage)
      || shippingFloorBlocker(base.owner, 'tanker',
        strategicState.historical?.shipping?.[base.owner]?.tanker || 0, requisitionTankerTonnage);
    if (floorBlock) return { ok: false, reason: floorBlock };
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

    const machineNeed = Math.round((rc.iron || 200) / 25);
    const paidMachineTools = Math.min(base.machineTools || 0, machineNeed);
    // 実工期は表示側と共有する見積もりで決める（控除前在庫から控除後係数を評価）
    const quotedDays = quoteShipConstructionDays(strategicState, base, entry, rc.iron, { skilledConsumed: true });
    base.machineTools = Math.max(0, (base.machineTools || 0) - paidMachineTools);
    const effectiveDays = quotedDays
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
  // 商船建造の実工期見積もり（副作用なし。2026-12-27 保守性・軽量化）。
  // 軍艦の quoteShipConstructionDays と同じ方式で、工作機械・造船熟練工を
  // 控除した後の係数で評価し、起工側と表示側で共有する（実工期・資源消費は
  // 不変で、表示の「名目約○日」が実工期に一致する）。
  // 起工側は控除済みの状態で呼ぶため options で二重に引かない。
  function quoteMerchantConstructionDays(strategicState, base, spec, options = {}) {
    if (!base || !spec) return null;
    const hist = global.SolomonHistorical;
    const owner = base.owner;
    const buildSpeedMul = strategicState?.factions?.[owner]?.techBonuses?.buildSpeedMul || 1.0;
    const machineBefore = base.machineTools || 0;
    const mob = strategicState?.historical?.mobilization?.[owner];
    const skilledBefore = mob?.skilled || 0;
    if (!options.machineToolsConsumed) {
      base.machineTools = Math.max(0, machineBefore - (spec.machineTools || 0));
    }
    if (mob && !options.skilledConsumed) {
      mob.skilled = Math.max(0, skilledBefore - (spec.skilled || 0));
    }
    try {
      return Math.max(30, Math.round(spec.days
        / (buildSpeedMul * getMachineToolFactor(base)
          * (hist?.productionMultiplier?.(strategicState, owner, 'merchant') || 1)
          * occupationWorkRate(base))));
    } finally {
      base.machineTools = machineBefore;
      if (mob) mob.skilled = skilledBefore;
    }
  }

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
    const effectiveDays = quoteMerchantConstructionDays(strategicState, base, spec,
      { machineToolsConsumed: true, skilledConsumed: true });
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
        blockers.push(spec.namePool
          ? `${spec.name}は生涯上限${spec.lifetimeCap}隻に達しています（徴用できる大型客船は残っていません）。`
          : `${spec.name}は生涯上限${spec.lifetimeCap}隻に達しています（徴用解除しても生涯枠は戻りません）。`);
      }
    }
    const pooledName = spec.namePool ? nextPooledShipName(strategicState, spec) : null;
    if (spec.namePool && !pooledName) {
      blockers.push(`${spec.name}として徴用できる大型客船は残っていません（沈んだ船の名は再使用できません）。`);
    }
    if (Array.isArray(spec.allowedBaseIds) && spec.allowedBaseIds.length
      && !spec.allowedBaseIds.includes(base.id)) {
      blockers.push(`${spec.name}はインド・セイロン・海峡植民地方面の港（ボンベイ・カラチ・カルカッタ・マドラス・チッタゴン・コロンボ・トリンコマリー・ペナン・シンガポール）でのみ徴用できます（${base.short}は対象外です）。`);
    }
    if (actorSide && actorSide !== owner) blockers.push(`${base.short}は同盟国の港です。商船の徴用は同盟国が担当します。`);
    if (base.isPort === false || base.riverPort || (base.portLv || 0) < 2) blockers.push(`${base.short}では徴用できません。港湾Lv2以上の港が必要です。`);
    if (base.groundBattle?.active || hist.hostilePresentAt?.(strategicState, base, owner)) blockers.push(`${base.short}は地上戦闘中のため徴用できません。`);
    if (queued >= 2) blockers.push(`${base.short}では同時に2隻までしか艤装できません。進行中の艤装が終わるまで待ってください。`);
    if (cargo < spec.tonnage) blockers.push(`徴用できる貨物船腹が不足しています（必要${spec.tonnage.toLocaleString()}トン・現在${Math.round(cargo).toLocaleString()}トン）。商船を建造して船腹を増やしてください。`);
    else {
      const floorBlock = shippingFloorBlocker(owner, 'cargo', cargo, spec.tonnage);
      if (floorBlock) blockers.push(floorBlock);
    }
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
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, spec, cargo, queued, crewNeed, pooledName,
      cargoFloor: (global.SolomonHistorical?.SHIPPING_BASE?.[owner]?.cargo || 0) * 0.25 };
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
          if (lost > 0) { sh.airUnits[ak] = cnt - lost; aircraftLost += lost;
            // 荒天損耗は機体のみで搭乗員は艦内にいるため、搭乗員損失に数えない（項目11）
            global.SolomonLogistics?.recordAirScrap?.(sh, lost, f.owner); }
        });
      }
    });
    if ((damaged.length || aircraftLost) && isFriendly(f.owner, playerSide)) {
      if (f.owner === playerSide) {
        logs.push(`【荒天損傷】${f.short}は${stormLabel || '台風'}の暴風域中心付近を航行し、${damaged.length ? `${damaged.slice(0, 4).join('・')}${damaged.length > 4 ? `ほか${damaged.length - 4}隻` : ''}に損傷` : '艦艇損傷なし'}${aircraftLost ? `、艦載機${aircraftLost}機を損耗` : ''}しました（荒天だけで沈没はしません。修理が必要です）。`);
      } else {
        // 同盟艦隊は概況のみ（艦名・正確な損耗数は出さない）
        logs.push(`【荒天損傷】同盟艦隊が${stormLabel || '台風'}の影響で損傷した模様です（概況のみ）。`);
      }
    }
  }

  function processFleetOpenSeaMovement(f, strategicState, logs, playerSide) {
    const logi = getLogi();
    // 移動前位置を残す（哨戒区画・監視哨の線分横断判定用。監査2026-12-29）
    f.prevLat = f.lat; f.prevLon = f.lon;
    const moveSpec = logi.getFleetMovementSpec(f, strategicState.factions?.[f.owner]);
    const speedKt = Math.max(0, moveSpec.speedKt || 0);
    if (speedKt <= 0) { applyStationaryStormDamage(f, strategicState, logs, playerSide); return; }

    const fuelPerHour = Math.max(1, (moveSpec.fuelPerHour || 8) * 0.35);
    // 燃料会計統一: 使用可能＝艦隊燃料＋積載燃料×移送倍率（荒天中止域・
    // 潜航中は積載分0）。随伴油槽船のタンク余剰は艦隊燃料そのものなので
    // 加算しない（二重計上解消。2026-12-26）
    const wxStart = (f.type === 'SS' && f.subDepth !== 'surface') ? null
      : global.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
    const transferMul0 = wxStart?.transferMul ?? 1;
    const totalUsableFuel = logi.fleetUsableFuel
      ? logi.fleetUsableFuel(f, { transferMul: transferMul0 }).total
      : Math.max(0, f.fuel || 0);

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
    let hoursLeft = global.SolomonConstants.STRATEGIC_TURN_HOURS, fuelLeft = totalUsableFuel, fuelUsed = 0, movedNm = 0;
    let worstHazard = 0, hazardExposure = 0, hazardStormLabel = null, hazardStormId = null;
    while (hoursLeft > 0.01 && fuelLeft > 0 && f.waypoints.length) {
      const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
      // 改竄・破損セーブの異常waypointで座標がNaN化し続けないよう捨てる（全体点検2026-12-29）
      if (!Number.isFinite(dist) || !Number.isFinite(wp[0]) || !Number.isFinite(wp[1])) { f.waypoints.shift(); continue; }
      if (dist <= 0.5) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); continue; }
      // 区間中点で標本化し、航路見積もり（中点標本）と系統的にずれないようにする
      const guessNm = Math.min(dist, 60, speedKt * hoursLeft);
      const midR = dist > 0 ? (guessNm / 2) / dist : 0;
      const wx = submerged ? null : global.SolomonWeather?.getWeatherAt?.(
        f.lat + (wp[0] - f.lat) * midR, global.SolomonConstants.interpLon(f.lon, wp[1], midR));
      const effSpeed = speedKt * Math.max(0.1, wx?.navMul ?? 1);
      const effFuelPerHour = fuelPerHour * Math.max(0.5, wx?.fuelMul ?? 1);
      const chunkNm = Math.min(dist, 60, effSpeed * hoursLeft, effSpeed * (fuelLeft / effFuelPerHour));
      if (chunkNm <= 0.01) break;
      const r = chunkNm / dist;
      f.lat += (wp[0] - f.lat) * r; f.lon = global.SolomonConstants.interpLon(f.lon, wp[1], r);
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
    // 消費は積載燃料→艦隊燃料の順（共通ヘルパー。タンク余剰の二重引きなし）
    if (fuelSpent > 0 && logi.consumeFleetUsableFuel) {
      logi.consumeFleetUsableFuel(f, fuelSpent, { transferMul: transferMul0 });
    } else if (fuelSpent > 0) {
      f.fuel = Math.max(0, Math.round((f.fuel || 0) - fuelSpent));
    }
    if ((logi.fleetUsableFuel ? logi.fleetUsableFuel(f, { transferMul: transferMul0 }).total
      : Math.max(0, f.fuel || 0)) <= 0 && f.owner === playerSide) {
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
      ((wx.hazard || 0) - 0.3) * global.SolomonConstants.STRATEGIC_TURN_HOURS, wx.hazardStormLabel || wx.stormLabel, wx.hazardStormId || wx.stormId);
  }

  // processStrategicTurn のフェーズ分割: 逐語抽出し、実行順序・乱数消費順序は従来と同一に保つ。
  function turnPhaseAirHourly(ctx) {
    const { strategicState, logi, logs, nextTurn, dateInfo, playerSide } = ctx;
    // 航空作戦はショートシナリオと同じシステムで1時間刻みに解決する。
    // プレイヤーが発進させた攻撃隊・索敵隊（airFlights）と、敵AIの基地・空母航空隊が同じ経路を通る。
    if (!Array.isArray(strategicState.airFlights)) strategicState.airFlights = [];
    if (!Array.isArray(strategicState.combatMarkers)) strategicState.combatMarkers = [];
    strategicState.combatMarkers = [];
    const reconSharedCache = { ensuredFleets: new WeakSet(), baseGuard: new Map() };
    for (let h = 0; h < global.SolomonConstants.STRATEGIC_TURN_HOURS; h++) {
      const hour = (6 + h) % 24;
      const phase = (hour === 5 || hour === 18) ? 'twilight' : (hour >= 19 || hour <= 4) ? 'night' : 'day';
      const hourTurn = global.SolomonConstants.strategicHourTurn(nextTurn, h);
      // 敵AIの発進判断は1日3回（06/10/14時）。毎時回すと全陣営分で重すぎるため
      const anyAirWar = (logi.ALL_FACTIONS || []).some((fc) => (logi.ALL_FACTIONS || []).some((o) => o !== fc && logi.areFactionsAtWar?.(fc, o, dateInfo.year, dateInfo.month))); // AI対AI戦争でも航空戦を進める
      if (anyAirWar && phase !== 'night' && [6, 10, 14].includes(hour)) {
        const aiRes = logi.runEnemyAI?.(strategicState, { phase }, { airOnly: true, turnOverride: hourTurn });
        if (aiRes?.logs?.length) logs.push(...aiRes.logs);
      }
      const soCtx = { hour, phase, hourTurn, playerSide, year: dateInfo.year, month: dateInfo.month, firstHour: h === 0 };
      // 監視哨通報の配信・警報刻印はAI判断（1日3回）から分離して毎時行う
      // （非プレイヤー陣営の警報が期限切れで刻まれる非対称の修正。監査2026-12-28）
      // 戦略監視哨・哨戒区画（拠点ではないセンサー。2026-12-29）
      const watchSensors = global.SolomonIntelligence?.watchSensorsFor
        ? global.SolomonIntelligence.watchSensorsFor(strategicState, phase) : [];
      if (logi.checkWatchtowerDetections) {
        const wtOwners = [...new Set([
          ...(strategicState.bases || [])
            .filter((b) => b.airType === 'watchtower' && b.owner !== playerSide
              && (b.pendingWatchReports || []).length).map((b) => b.owner),
          ...watchSensors.filter((wt) => wt.owner !== playerSide
            && (wt.pendingWatchReports || []).length).map((wt) => wt.owner)
        ])];
        wtOwners.forEach((owner) => logi.checkWatchtowerDetections(
          [], strategicState.bases, phase, dateInfo.year, hourTurn, `ai:${owner}`,
          watchSensors.filter((wt) => wt.owner === owner)));
      }
      // プレイヤー自軍分も毎時冒頭で配信・警報刻印する（常設命令より後で
      // 配信されAIより1時間遅れる非対称の修正。監査2026-12-29）。
      // 消費者キーは processAirFlightsTurn と同じ air:<player> のため
      // 後段では二重配信・二重ログにならない。
      if (logi.checkWatchtowerDetections) {
        (logi.checkWatchtowerDetections([], strategicState.bases, phase,
          dateInfo.year, hourTurn, `air:${playerSide}`, watchSensors) || [])
          .forEach((rep) => {
            if (rep.reporterOwner === playerSide
              || logi.isAlliedFaction?.(rep.reporterOwner, playerSide)) {
              logs.push(`【監視哨通報】${rep.watchtowerName}が敵編隊（推定約${rep.estCount ?? '不明'}機）の通過を探知したとの通報が届いた（距離約${rep.distanceNm}nm / ${rep.headingText}${rep.delayHours > 0 ? ` / 通報遅延${rep.delayHours <= 1 ? '約1時間以内' : rep.delayHours <= 3 ? '数時間' : '半日以上'}` : ''}）。警報：${rep.alertLabel || '警報不成立'}${rep.defendedBaseName ? `（${rep.defendedBaseName}方面）` : ''}。${rep.alertReason || ''}`);
            }
          });
      }
      // 艦隊の目視通報（遅延後に精度1の推定記録のみ）
      if (logi.checkWatchFleetDetections && watchSensors.some((wt) => wt.active
        || (wt.pendingFleetReports || []).length)) {
        (logi.checkWatchFleetDetections(strategicState.fleets, strategicState.bases,
          watchSensors, phase, dateInfo.year, hourTurn) || []).forEach((rep) => {
          if (rep.reporterOwner === playerSide
            || logi.isAlliedFaction?.(rep.reporterOwner, playerSide)) {
            logs.push(`【監視哨通報】${rep.watchtowerName}が敵艦隊（${rep.estSizeBand} / ${rep.headingText}）の通過を通報してきました。`);
          }
        });
      }
      // 滑走路復旧・水際制圧の経過も戦略側の毎時ループで進める
      // （従来は戦術画面・委任解決のみで、戦略側では滑走路被害が
      // 永続していた同種欠陥。第5段階2026-12-29）。順序は戦術・委任と
      // 揃え、常設命令・航空隊解決より前に置く（監査2026-12-29）。
      if ((strategicState.bases || []).some((b) => (b.runwayDamage || 0) > 0 || (b.prepSuppressTurns || 0) > 0)) {
        logs.push(...(logi.processHourlyBaseRepairs?.(strategicState.bases, playerSide, strategicState.factions, { hourStamp: hourTurn }) || []));
      }
      if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.processStandingOrdersHour(strategicState, soCtx));
      if (global.SolomonAircraft?.processAirFlightsTurn
        && (strategicState.airFlights.length
          || (strategicState.bases || []).some((b) => (b.pendingWatchReports || []).length)
          || watchSensors.some((wt) => (wt.pendingWatchReports || []).length))) {
        const beforeFlights = [...strategicState.airFlights];
        const airRes = global.SolomonAircraft.processAirFlightsTurn(strategicState.airFlights, strategicState.fleets, strategicState.bases, phase, playerSide, strategicState.factions, strategicState.intelCatalog, hourTurn, dateInfo.year, null, watchSensors);
        strategicState.airFlights = airRes.flights;
        if (airRes.logs?.length) logs.push(...airRes.logs);
        if (airRes.combatMarkers?.length) strategicState.combatMarkers.push(...airRes.combatMarkers);
        if (global.SolomonAirStandingOrders) logs.push(...global.SolomonAirStandingOrders.reconcileStandingFlights(strategicState, beforeFlights, soCtx));
      }
      if ((strategicState.bases || []).some((b) => b.ordnanceState?.rearmTurnsLeft > 0) || (strategicState.fleets || []).some((f) => f.ordnanceState?.rearmTurnsLeft > 0)) logs.push(...(global.SolomonAircraft?.advanceOrdnanceConversionTurn?.(strategicState.fleets, strategicState.bases, playerSide) || []));
      const reconEvents = (logi.evaluateReconVisibility?.(strategicState.fleets, strategicState.bases, phase, hourTurn, strategicState.airFlights, strategicState.intelCatalog, strategicState.factions, { observers: [playerSide, ...(logi.ALL_FACTIONS || []).filter((fc) => fc !== playerSide && (logi.isAlliedFaction?.(fc, playerSide) || (logi.ALL_FACTIONS || []).some((o) => o !== fc && logi.areFactionsAtWar?.(fc, o, dateInfo.year, dateInfo.month))))], playerSide, eraYear: dateInfo.year,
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
            (logi.pushScopedInfoLog
              ? logi.pushScopedInfoLog(logs, strategicState, { scope: 'internal', owner: 'JP', key: 'asahiAr',
                  text: `【特別艦編入】日中戦争勃発に伴い、呉海軍工廠で工作艦への改装を終えた旧式戦艦「朝日」が${yokosuka.short}で編入されました（木製のダミー砲で工作艦であることを伏せている）。`,
                  overviewText: '同盟国で工作艦が編入された模様です（概況のみ）。',
                  intelText: '日本の工作艦戦力に変化があった模様です（詳細不明）。' })
              : (playerSide === 'JP' && logs.push(`【特別艦編入】日中戦争勃発に伴い、呉海軍工廠で工作艦への改装を終えた旧式戦艦「朝日」が${yokosuka.short}で編入されました（木製のダミー砲で工作艦であることを伏せている）。`)));
          }
        }
        const evText = `【歴史イベント・${ev.year}年${ev.month}月】${ev.title} — ${ev.desc}${rewardPts > 0 ? `（戦訓ポイント +${rewardPts}pt 獲得）` : ''}`;
        if (logi.pushScopedInfoLog) {
          logi.pushScopedInfoLog(logs, strategicState, {
            scope: ev.scope || 'public', owner: ev.owner || null,
            key: `timeline:${ev.id}`, text: evText,
            overviewText: `【歴史イベント・${ev.year}年${ev.month}月】${ev.title}（同盟国の内部事情のため概況のみ）`,
            intelText: `${ev.title}に関する断片的な情報が入りました（詳細不明）。`
          });
        } else logs.push(evText);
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
        const res = global.SolomonGround?.resolveBaseGroundBattle?.(b, strategicState, playerSide, global.SolomonConstants.STRATEGIC_TURN_HOURS, { skipIfResolvedForTurn: nextTurn });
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
          if (logi.pushScopedInfoLog) {
            logi.pushScopedInfoLog(logs, strategicState, { scope: 'internal',
              owner: targetBase.owner, accessOwner: targetBase.accessOwner,
              key: `deposit:${dep.id}`,
              text: `【大鉱床発見・開鉱】${targetBase.short}にて「${dep.name}」の試掘に成功！${world.INDUSTRIAL_FACILITY_TYPES?.[dep.facilityKey]?.label || ''}Lv.${targetBase.industry[dep.facilityKey]}が稼働開始（最大Lv.${dep.newMaxLv}まで拡張可能）！`,
              overviewText: `【大鉱床発見】${targetBase.short}方面で資源開発が進んだ模様です（概況のみ）。`,
              intelText: `${targetBase.short}方面で資源開発の動きがある模様です（詳細不明）。` });
          } else if (targetBase.owner === playerSide) {
            logs.push(`【大鉱床発見・開鉱】${targetBase.short}にて「${dep.name}」の試掘に成功しました！`);
          }
        }
      } else if (job.kind === 'dfStation') {
        targetBase.facilities = targetBase.facilities || {};
        if (!targetBase.facilities.df) targetBase.facilities.df = { lv: 0, maxLv: 3, progress: 0 };
        targetBase.facilities.df.lv = Math.min(3, Math.max(targetBase.facilities.df.lv || 0, job.targetLv || 1));
        if (targetBase.owner === playerSide) logs.push(`【施設竣工】${targetBase.short}にて「${job.label}」が完了し、電波探知の範囲と精度が上がりました！`);
          else if (isFriendly(targetBase.owner, playerSide)) logs.push(`【施設竣工】${targetBase.short}方面で同盟国の施設が完成した模様です（概況のみ）。`);
      } else if (job.kind === 'facility' && world.INDUSTRIAL_FACILITY_TYPES?.[job.facilityKey]) {
        if (!targetBase.industry) targetBase.industry = {};
        // 重複ジョブ（旧セーブ・改竄）で上限を超えないよう目標Lvで止める（全体点検2026-12-29）
        const facCap = Number.isFinite(job.targetLv) ? job.targetLv
          : (targetBase.resourceCaps?.[job.facilityKey] || world.INDUSTRIAL_FACILITY_TYPES[job.facilityKey].maxLv || 99);
        targetBase.industry[job.facilityKey] = Math.min(facCap, (targetBase.industry[job.facilityKey] || 0) + 1);
        recalculateBaseIndustrialCapacity(targetBase);
        if (targetBase.owner === playerSide) logs.push(`【施設竣工】${targetBase.short}にて「${job.label}」が完了し稼働を開始しました！`);
        else if (isFriendly(targetBase.owner, playerSide)) logs.push(`【施設竣工】${targetBase.short}方面で同盟国の施設が完成した模様です（概況のみ）。`);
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
      const arrivalAir = {};
      if (job.historicalArrival?.airUnits && typeof job.historicalArrival.airUnits === 'object') {
        let room = Math.max(0, sc?.airCap || 0);
        Object.entries(job.historicalArrival.airUnits).forEach(([k, v]) => {
          const n = Math.max(0, Math.min(room, Math.floor(Number.isFinite(v) ? v : 0)));
          if (n > 0 && global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]) { arrivalAir[k] = n; room -= n; }
        });
      }
      const newShip = shipApi.ensureShipState({ name: job.shipName, classKey: job.classKey, mods: [], airUnits: arrivalAir,
        ...(job.paidShippingTonnage ? { paidShippingTonnage: job.paidShippingTonnage } : {}),
        ...(job.paidTankerTonnage ? { paidTankerTonnage: job.paidTankerTonnage } : {}) });
      const maxShips = logi.getEraMaxShips(dateInfo.year, isSub, strategicState.factions?.[job.owner]);
      const isTransportShip = global.SolomonConstants.TRANSPORT_SHIP_ROLES.includes(sc?.role);
      // 輸送船は戦闘艦隊へ自動編入せず、港で待機する単艦船団として就役する。
      // 定期輸送・都度輸送への配備は定期輸送画面から明示的に行う。
      const hostCandidates = isTransportShip ? [] : (strategicState.fleets || []).filter((f) => f.owner === job.owner
        && (f.dockedBaseId === deliverBase.id || (job.historicalArrival?.preferredFleetId && f.id === job.historicalArrival.preferredFleetId))
        && (isSub ? f.type === 'SS' : f.type !== 'SS' && f.type !== 'TP')
        && (f.ships || []).filter((sh) => !sh.sunk).length < maxShips
        && (f.ships || []).filter((sh) => !sh.sunk)
          .every((sh) => Boolean(shipApi.SHIP_CLASSES[sh.classKey]?.riverine) === Boolean(sc?.riverine)));
      // 編入先は希望艦隊＞同艦種親和（空母は空母部隊）＞その他。レンジャーが戦艦部隊へ入る事故を防ぐ
      const hostScore = (f) => (job.historicalArrival?.preferredFleetId === f.id ? 100 : 0)
        + (sc?.role === 'CV' && (f.type === 'CV' || (f.ships || []).some((sh) => !sh.sunk && shipApi.SHIP_CLASSES[sh.classKey]?.role === 'CV')) ? 50 : 0)
        + (f.type === sc?.role ? 10 : 0);
      const hostFleet = hostCandidates.sort((a, b) => hostScore(b) - hostScore(a))[0] || null;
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
          ? `【徴用輸送船就役】${homeBase.short}で艤装を終えた「${job.shipName}」が輸送船として就役しました（港で待機中）。`
          : `【新造艦竣工】${homeBase.short}工廠にて「${job.shipName}」が竣工し、${deliverBase.id !== homeBase.id ? `${job.riverDeployMode === 'rail' ? '鉄道輸送・現地組立' : '分解輸送・現地組立'}を経て${deliverBase.short}へ配備され` : '入港'}就役しました${(sc?.airCap || 0) > 0 ? (Object.keys(arrivalAir).length ? '（艦載機搭載済み）' : '（艦載機未搭載・本土泊地にて備蓄在庫から配備可）') : ''}${isTransportShip ? '（港で待機中）' : ''}！`);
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
              // 見積りと同じく、別名合算では自艦分を戻す（千歳型軽空母化）
              if (global.SolomonStrategicWorld?.limitedKeysOf?.('ship', targetKey)?.includes(sh.classKey)) room += 1;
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
              // 別名合算の変換（千歳型水母→軽空母）は台帳へ既に入っているため
              // 加算しない（加算すると生涯枠を二重に消費する）
              if ((preset.uniqueTarget || preset.cappedTarget)
                && !global.SolomonStrategicWorld?.limitedKeysOf?.('ship', effectiveTargetKey)?.includes(sh.classKey)) {
                global.SolomonStrategicWorld?.commitLimitedCap?.(strategicState, f.owner, 'ship', effectiveTargetKey, 1);
              }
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
                : effectiveTargetKey === 'tama_aa_cl' ? [pk, 'aa_1943', 'aa_1944', 'asw_upgrade']
                // 千歳型軽空母・最上型航空巡・摩耶型防空重巡は対空を諸元へ
                // 吸収済み。五十鈴型防空軽巡は対潜も吸収済み。汎用改装を
                // 残すと施工順序で到達値が変わり二重計上になる
                // （2026-12-24補助艦監査）。
                : ['chitose_cvl', 'mogami_aviation_ca', 'maya_aa_ca'].includes(effectiveTargetKey)
                  ? [pk, 'aa_1943', 'aa_1944']
                : effectiveTargetKey === 'isuzu_aa_cl' ? [pk, 'aa_1943', 'aa_1944', 'asw_upgrade'] : [pk];
              // 中間増備（aa_defense）は変換先の改装完了時諸元へ吸収される
              // （2026-12-24 日本戦闘艦の年代粒度。球磨型→北上型・多摩型、
              // 長良型→五十鈴型等で残ると二重計上になる）。
              absorbed.push('aa_defense');
              global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => {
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
              const newCap = shipApi.shipAirCap(sh);
              const isCarrier = global.SolomonConstants.CARRIER_ROLES.includes(newSc?.role);
              const canSeaplane = Boolean(shipApi.SHIP_ROLE_DEFS?.[newSc?.role]?.canOperateSeaplanes);
              const incompatibleAir = (spec) => Boolean(spec) && ((isCarrier && spec.isSeaplane)
                || (!isCarrier && canSeaplane && !spec.isSeaplane));
              let aboard = global.SolomonLogistics?.shipAirHeldCount ? global.SolomonLogistics.shipAirHeldCount(sh) : Object.values(sh.airUnits).reduce((a, c) => a + Math.max(0, c || 0), 0); // 修理中機も保有
              const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, f.owner);
              Object.keys(sh.airUnits).forEach((ak) => {
                  const spec = global.SolomonAircraft?.AIRCRAFT_TYPES?.[ak];
                  let excess = Math.max(0, aboard - newCap);
                  if (incompatibleAir(spec)) excess = Math.max(excess, sh.airUnits[ak] || 0);
                  const take = Math.min(sh.airUnits[ak] || 0, excess);
                  if (take > 0) {
                    sh.airUnits[ak] -= take; aboard -= take;
                    if (sh.airUnits[ak] <= 0) delete sh.airUnits[ak];
                    if (pool?.aircraft) pool.aircraft[ak] = (pool.aircraft[ak] || 0) + take;
                    if (f.owner === playerSide) logs.push(`【艦載機退避】${sh.name}の${spec?.name || ak}${take}機を国家備蓄へ戻しました。`);
                  }
                });
              // 修理中機が変換先定数を超える分・空母で運用できない水上機は備蓄へ
              if (Array.isArray(sh.airRepairQueue)) {
                const kept = [];
                sh.airRepairQueue.forEach((e) => {
                  const spec = global.SolomonAircraft?.AIRCRAFT_TYPES?.[e.key];
                  let excess = Math.max(0, aboard - newCap);
                  if (incompatibleAir(spec)) excess = Math.max(excess, e.count || 0);
                  const take = Math.min(e.count || 0, excess);
                  if (take > 0) {
                    aboard -= take;
                    // 他所有機は所有者の備蓄へ（艦隊所有者の備蓄へ入れない）
                    const destPool = e.owner && e.owner !== f.owner
                      ? global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, e.owner) : pool;
                    if (destPool?.aircraft) destPool.aircraft[e.key] = (destPool.aircraft[e.key] || 0) + take;
                    else if (pool?.aircraft && !e.owner) pool.aircraft[e.key] = (pool.aircraft[e.key] || 0) + take;
                    if (f.owner === playerSide) logs.push(`【艦載機退避】${sh.name}の修理中${spec?.name || e.key}${take}機を国家備蓄へ戻しました。`);
                  }
                  if ((e.count || 0) - take > 0) kept.push({ ...e, count: e.count - take });
                });
                if (kept.length) sh.airRepairQueue = kept; else delete sh.airRepairQueue;
              }
              global.SolomonLogistics?.normalizeShipAirRepairQueue?.(sh);
              if (sh.airSpareParts) global.SolomonLogistics?.ensureShipAirSpareParts?.(sh);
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
            sh.listDeg = 0; sh.counterFloodCount = 0; sh.landingCraftLost = 0; sh.repairJob = null; delete sh.airDeckFireStageApplied;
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
          const lon = global.SolomonConstants.meanLon(members.map((f) => f.lon));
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
          transition.resolveDelegated(strategicState, enc);
          // 第三者同士は観測できている場合だけ要約を出す（監査2026-12-28）
          const ps = strategicState.playerSide || 'JP';
          const observable = (enc.fleetIds || []).some((id) => {
            const f = (strategicState.fleets || []).find((x) => x.id === id);
            return f?.intel?.[ps]?.visible;
          });
          if (observable) logs.push(`【海戦自動解決・${enc.battleName}】交戦があった模様です（損害は不明）。`);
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
    // 損傷機の修理進行（2026-12-27）: ターン開始時に進め、完了機は
    // このターンの航空作戦から稼働機として使える。戦術では進めない。
    logs.push(...(logi.processAirRepairTurn?.(strategicState.bases, playerSide, nextTurn) || []));
    logs.push(...(logi.processShipAirRepairTurn?.(strategicState.fleets, strategicState.bases, playerSide, nextTurn) || [])); // 艦載機修理・入港時予備部品補充（第2段階）
    // 陸上部隊の行軍・地上戦を1ターン=72時間分進める
    for (let h = 0; h < global.SolomonConstants.STRATEGIC_TURN_HOURS; h++) { const r = global.SolomonGround?.processHourlyGroundOperations?.(strategicState); if (r?.logs) logs.push(...r.logs); }

    const ctx = { strategicState, logi, world, shipApi, treeApi, logs, days, nextTurn, dateInfo, playerSide, triggeredEvents };
    turnPhaseAirHourly(ctx);
    turnPhaseShipDamage(ctx);
    turnPhaseTimelineEvents(ctx);
    processOffmapResourceInflow(strategicState); // 地図外流入は産業処理の前に届く（判断1・4）
    processBaseIndustryAndRefining(strategicState);
    processFleetUpkeep(strategicState);
    global.SolomonStrategicTrade?.processTradeContracts(strategicState, logs);
    turnPhaseGroundBattles(ctx);
    global.SolomonHistorical?.processHistoricalSystems?.(strategicState, dateInfo, logs);
    global.SolomonHistoryEvents?.processHistoryEvents?.(strategicState, dateInfo, logs);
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
    // 英国船腹の接収・用船・移管と独伊オフマップ商船建造
    global.SolomonStrategicOffmap?.processUkShippingTransfers?.(strategicState, logs, days);
    global.SolomonStrategicOffmap?.processAxisOffmapShipping?.(strategicState, logs, days);

    global.SolomonStrategicTransport?.processAutoConvoyRoutes(strategicState, logs);
    global.SolomonStrategicTransport?.processLogisticsReport?.(strategicState, logs);

    turnPhaseFleetMovement(ctx);
    // 鼠輸送（封鎖第3段階）: 移動後に到着揚陸・帰投判定を行う
    logi.processRatTransports?.(strategicState, logs);
    const pendingEncounters = turnPhaseEncounters(ctx);
    // 情報公開範囲: ターン末の索敵圏で拠点・鉄道の確認記録を更新する（乱数不消費）
    logi.updateStrategicBaseIntel?.(strategicState, playerSide, nextTurn, dateInfo.year, dateInfo.month);
    global.SolomonIntelligence?.processIntelligenceTurn?.(strategicState, logs, playerSide);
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
    // 戦略画面への帰還適用は最終判定。戦略海戦のため揚陸失敗減点は付かない（監査2027-01-01で明示）。
    const outcome = getLogi().evaluateScenarioOutcome ? getLogi().evaluateScenarioOutcome(tacticalState, { isFinal: true }) : null;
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
    const baseSlots = Math.min(3, Math.max(1, Math.ceil(civLv / 2)));
    // 占領逓減第2段階（2027-01-01）: 治安が低い間は同時施工枠も細る。
    // 実行中工事は止めず、新規着工の見積もりだけがこの枠で絞られる。
    const rate = occupationSecurityWorkRate(base);
    if (rate >= 1) return baseSlots;
    return Math.max(1, Math.min(baseSlots, Math.floor(baseSlots * rate)));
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
    // 工業・資源の個性: 対象施設の増築工期だけに掛ける（遠隔炭田・島嶼鉱山等）
    const indTraitQ = getLogi().getBaseIndustryTrait?.(base);
    const traitBuildMul = (indTraitQ?.facilityKeys?.includes(facilityKey) ? (indTraitQ.buildDaysMul || 1) : 1)
      // 気候の個性: 冬季のシベリアは工事が遅く、夏季の長い昼と乾燥地は速い
      // （見積もり時点の月で固定し、着工後の季節変化で工期は伸縮しない）
      * (getLogi().getBaseClimateTrait?.(base, strategicState.eraMonth)?.buildDaysMul || 1)
      // 火山の個性（第9段階）: 火山灰・地盤への備えで施設工事が重い
      // （気候系と対象は重ならない）。
      * (getLogi().getBaseCivicTrait?.(base)?.buildDaysMul || 1);
    const days = Math.max(24, Math.round(
      (isExpand ? (def.expandDays || 90) : (def.buildDays || 150)) * traitBuildMul / (Math.sqrt(prodMul) * civSpeedBonus * getMachineToolFactor(base) * civilianAllocMul * occupationWorkRate(base))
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
  const REFUND_RESOURCE_KEYS = new Set(global.SolomonConstants.RESOURCE_KEYS);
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
  const CONSTRUCTION_CANCEL_KINDS = ['facility', 'survey', 'baseExpansion', 'railwayConstruction', 'dfStation'];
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
      const afterBaseLines = afterEff <= 0 ? 0 : Math.min(6, Math.max(2, afterEff));
      const occRate = occupationSecurityWorkRate(base);
      const afterLines = afterBaseLines <= 0 || occRate >= 1 ? afterBaseLines
        : Math.max(1, Math.floor(afterBaseLines * occRate));
      const running = (strategicState.factoryQueue || []).filter((q) => q.baseId === base.id).length;
      if (running > afterLines) blockers.push(`生産中ジョブ${running}件が解体後のライン上限${afterLines}件を超えます。先に生産を取り消してください。`);
    }
    if (facilityKey === 'civilianFactory' && curLv > 0) {
      const afterEff = Math.max(0, (curLv - 1) - (base.industryDamage?.civilianFactory || 0));
      const afterBaseSlots = Math.min(3, Math.max(1, Math.ceil(afterEff / 2)));
      const occRate2 = occupationSecurityWorkRate(base);
      const afterSlots = occRate2 >= 1 ? afterBaseSlots
        : Math.max(1, Math.floor(afterBaseSlots * occRate2));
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
    // 徴用系は「除籍・解体」ではなく徴用解除（商船へ返還）。屑鉄は戻らず、
    // 艦名台帳・生涯枠も回復しない（2026-12-26 文面統一）。
    const histQ0 = global.SolomonHistorical;
    const classCargoTon0 = histQ0?.requisitionedClassTonnage?.(ship.classKey) || 0;
    const classTankerTon0 = histQ0?.requisitionedTankerTonnage?.(ship.classKey) || 0;
    const reqCargoTon0 = classCargoTon0 > 0
      ? Math.min(classCargoTon0,
        Number.isFinite(ship.paidShippingTonnage) && ship.paidShippingTonnage > 0
          ? ship.paidShippingTonnage : classCargoTon0)
      : 0;
    const reqTankerTon0 = classTankerTon0 > 0
      ? Math.min(classTankerTon0,
        Number.isFinite(ship.paidTankerTonnage) && ship.paidTankerTonnage > 0
          ? ship.paidTankerTonnage : classTankerTon0)
      : 0;
    const isReq0 = reqCargoTon0 > 0 || reqTankerTon0 > 0;
    const actionLabel = isReq0 ? '徴用解除（商船へ返還）' : '除籍・解体';
    const blockers = [];
    if (actorSide && fleet.owner !== actorSide) blockers.push(`同盟国の艦艇は${actionLabel}できません（同盟国が担当します）。`);
    if (ship.sunk) blockers.push(isReq0 ? '撃沈艦は徴用解除できません。' : '撃沈艦は解体できません。');
    if (!base) blockers.push(`入港中の艦のみ${actionLabel}できます。`);
    else {
      if (base.owner !== fleet.owner) blockers.push(`自軍港でのみ${actionLabel}できます（現在${base.short}は同盟港）。`);
      if ((base.portLv || 0) < 2 && !base.isDockyard) blockers.push('港湾Lv2以上の自軍港が必要です。');
      if (base.groundBattle?.active) blockers.push(`${base.short}は地上戦闘中のため${actionLabel}できません。`);
    }
    if (ship.repairJob || ship.refitJob) blockers.push(`修理・改装中の艦は${actionLabel}できません。先に工事を取り消してください。`);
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
        blockers.push(`積載中の物資・部隊が残りの輸送容量を超えるため、${actionLabel}できません。先に揚陸してください。`);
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
    // 損傷割引（2027-01-01）: 損傷したまま返還すると商船としての価値が
    // 下がるため、返還トン数を損傷度で逓減する（無傷100%・小破90%・
    // 中破70%・大破45%）。修理してから返還すれば満額に戻るため、
    // 修理費用・工期との釣り合いで選べる形にする。両陣営共通規則。
    const reqDamageRate = [1, 0.9, 0.7, 0.45][Math.min(3, Math.max(0, severity))] ?? 1;
    const reqCargoTon = Math.floor(reqCargoTon0 * reqDamageRate);
    const reqTankerTon = Math.floor(reqTankerTon0 * reqDamageRate);
    const isRequisitioned = isReq0;
    const scrapIronBack = isRequisitioned ? 0 : Math.floor(ironBasis * rate * 0.8);
    const ironBack = isRequisitioned ? 0 : Math.floor(ironBasis * rate * 0.15);
    const ammoBack = isRequisitioned ? 0 : Math.floor((entry?.resourceCost?.ammo || ironBasis * 0.2) * rate * 0.3);
    const airCount = global.SolomonLogistics?.shipAirHeldCount ? global.SolomonLogistics.shipAirHeldCount(ship) : Object.values(ship.airUnits || {}).reduce((a, v) => a + Math.max(0, v || 0), 0); // 修理中機含む
    return { ok: !blockers.length, reason: blockers[0] || '', blockers, base, severity, rate,
      scrapIronBack, ironBack, ammoBack, airCount, isRequisitioned, reqCargoTon, reqTankerTon,
      reqCargoTonFull: reqCargoTon0, reqTankerTonFull: reqTankerTon0, reqDamageRate, actionLabel };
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
    let airRoom = Math.max(0, airCapTotal - (global.SolomonLogistics?.baseAirHeldCount?.(base) ?? Object.values(base.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0))); // 修理中機も収容上限に数える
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
    // 修理中機も基地修理キュー／備蓄へ移し、総数を保つ（第2段階）。
    // 艦で着手済みの中破は部品消費済みとして started を保持し、残り
    // ターンも戻さない。小破は艦では部品不要のため、基地へ移しても
    // 着手済み扱いにしてアルミを再消費させない（監査2026-12-27）。
    // 基地正規化は軽の started を落とすため、移送分は正規化後に足す。
    const transferredQueue = [];
    (ship.airRepairQueue || []).forEach((e) => {
      const n = Math.max(0, Math.floor(e.count || 0)); if (!n) return;
      const sp = global.SolomonAircraft?.AIRCRAFT_TYPES?.[e.key];
      const typeOk = base.airType === 'airfield' || (base.airType === 'seaplane' && sp?.isSeaplane);
      const move = typeOk ? Math.min(n, airRoom) : 0;
      if (move > 0) {
        transferredQueue.push({
          key: e.key,
          severity: e.severity === 'heavy' ? 'heavy' : 'light',
          turnsLeft: e.awaitingReturn ? 1 : Math.max(1, Math.floor(e.turnsLeft) || 1),
          count: move,
          started: e.awaitingReturn ? true : e.severity === 'heavy' ? e.started === true : true,
          shipTransferred: true,
          ...(e.fresh === true && !e.awaitingReturn ? { fresh: true } : {}),
          // 他所有機・帰還待ちは除籍移送でも保持する（監査2027-01-01）
          ...(e.owner && e.owner !== base.owner ? { owner: e.owner } : {}),
          ...(e.awaitingReturn && e.owner && e.owner !== base.owner ? { awaitingReturn: true } : {})
        });
        airMoved += move; airRoom -= move;
      }
      const rest = n - move;
      const destPool = e.owner && e.owner !== fleet.owner
        ? global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, e.owner) : pool;
      if (rest > 0 && destPool) { destPool.aircraft = destPool.aircraft || {}; destPool.aircraft[e.key] = (destPool.aircraft[e.key] || 0) + rest; airToPool += rest; }
      else if (rest > 0 && !e.owner) { base.airUnits = base.airUnits || {}; base.airUnits[e.key] = (base.airUnits[e.key] || 0) + rest; airMoved += rest; }
      else if (rest > 0) { transferredQueue.push({ key: e.key, severity: e.severity === 'heavy' ? 'heavy' : 'light', turnsLeft: e.awaitingReturn ? 1 : Math.max(1, Math.floor(e.turnsLeft) || 1), count: rest, started: e.awaitingReturn ? true : e.severity === 'heavy' ? e.started === true : true, shipTransferred: true, owner: e.owner, ...(e.awaitingReturn ? { awaitingReturn: true } : {}) }); airMoved += rest; }
    });
    if (transferredQueue.length) {
      global.SolomonLogistics?.normalizeAirRepairQueue?.(base);
      base.airRepairQueue = [...(Array.isArray(base.airRepairQueue) ? base.airRepairQueue : []), ...transferredQueue];
    }
    delete ship.airRepairQueue;
    // 艦の予備部品は港在庫へ戻す（除籍で消さない）
    if (ship.airSpareParts && typeof ship.airSpareParts === 'object' && !Array.isArray(ship.airSpareParts)) {
      ['aluminum', 'iron'].forEach((k) => {
        const n = Math.max(0, Math.floor(Number(ship.airSpareParts[k])) || 0);
        if (n > 0) addToBaseMax(base, k, n);
      });
    }
    delete ship.airSpareParts;
    delete ship.airDeckFireStageApplied;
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
      summary: quote.isRequisitioned
        ? `${ship.name}を徴用解除し商船へ返還しました${refundText ? `（${refundText}）` : ''}。屑鉄は戻らず、艦名台帳・生涯枠も回復しません。乗員は損失計上されません。`
        : `${ship.name}を除籍・解体しました${refundText ? `（${refundText}）` : ''}${airMoved ? `。艦載機${airMoved}機は${base.short}へ移しました` : ''}${airToPool ? `。収容超過の艦載機${airToPool}機は国家備蓄へ回しました` : ''}。乗員は損失計上されません。` };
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
    processBaseIndustryAndRefining, processOffmapResourceInflow, simulateBaseIndustry, occupationProductionMul, occupationWorkRate, occupationSecurityMul, occupationSecurityWorkRate, AUTO_REPAIR_CEMENT_COST, innateCementOf, getBaseFacilityLimit, getMachineToolNeed, getMachineToolFactor, getEffectivePrimaryProd, effectiveIndustryLv, getFactoryMaxLines, getFacilityConstructionSlots, recalculateBaseIndustrialCapacity,
    startFacilityConstruction, facilityConstructionQuote, startDepositSurvey, depositSurveyQuote, baseExpansionQuote: (...a)=>global.SolomonHistorical?.baseExpansionQuote?.(...a), startBaseExpansion: (...a)=>global.SolomonHistorical?.startBaseExpansion?.(...a),
    shippingFloorBlocker, quoteShipRefit, startShipRefit, startShipRepair, quoteShipConstructionDays, startShipConstruction, isSmallYardClass, canBuildAtBase, quoteMerchantConstructionDays, startMerchantConstruction, cancelMerchantConstruction,
    requisitionedTransportQuote, startRequisitionedTransport, cancelRequisitionedTransport, ensureUsedShipNames, nextPooledShipName,
    cancelShipConstruction, cancelShipRepairOrRefit, cancelConstructionJob,
    facilityDemolitionQuote, demolishFacility, shipScrapQuote, scrapShip, disbandFleet, disbandFleetQuote,
    processStrategicTurn, resolveDelegatedBattle, processFleetOpenSeaMovement,
    extractTacticalScenarioFromStrategic, applyTacticalOutcomeToStrategic
  };

  global.SolomonStrategicEconomy = strategicEconomyExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, strategicEconomyExports);
})(window);