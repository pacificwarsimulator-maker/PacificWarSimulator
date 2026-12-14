// 貿易契約・外交関係・宣戦布告（strategic-economy.js から分離）
(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};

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
    const hp=global.SolomonHistorical?.pair?.(strategicState,sideA,sideB); if(hp){hp.war=true;hp.alignment='hostile';hp.access=false;}
    (strategicState.tradeContracts || []).forEach((c) => {
      if ((c.owner === sideA && c.partner === sideB) || (c.owner === sideB && c.partner === sideA)) c.status = 'suspended';
    });
    logs.push(`【宣戦布告】${getLogi().ownerLabel?.(sideA) || sideA}は${getLogi().ownerLabel?.(sideB) || sideB}に対して宣戦を布告しました。両国間の貿易契約は停止し、関係は決裂しました。`);
    return { ok: true };
  }

  // === 貿易契約（外交画面で交渉、対価は民需工場の輸出余力） ===
  function getExportCapacity(strategicState, owner = 'JP') {
    // 民需工場の輸出余力。工作機械不足の拠点は効率が下がる
    const econ = global.SolomonStrategicEconomy;
    const weighted = (strategicState.bases || []).filter((b) => b.owner === owner)
      .reduce((a, b) => a + Math.max(0, (b.industry?.civilianFactory || 0) - (b.industryDamage?.civilianFactory || 0))
        * (econ?.getMachineToolFactor ? econ.getMachineToolFactor(b) : 1), 0);
    const civilianAllocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, owner, 'civilian') ?? 1;
    return Math.round(weighted * 60 * civilianAllocMul);
  }

  // === 輸出プール（相手国×品目）: 相手国の産出・在庫・輸出枠で制限され無限に買えない ===
  // プールは輸出枠の24ターン分を上限とし、毎ターン相手国の供給力ぶんだけ補充される。
  // 供給力は相手国拠点の産出（占領で減少）と地図外供給（米本土・独伊等）の合成で、
  // 相手国が第三国と交戦中は7割に細る。禁輸・交戦は配送側（getTradeCap/契約停止）で効く。
  const OFFMAP_SHARE = { US: 0.72, UK: 0.55, DE: 1, IT: 1, FR: 0.5, SU: 0.6, NL: 0.25, AU: 0.3, CN: 0.2, MAN: 0.1, TH: 0.2 };
  function partnerOutputEstimate(strategicState, partner, resourceKey) {
    const recipes = global.SolomonStrategicWorld?.REFINING_RECIPES || {};
    return (strategicState.bases || []).filter((b) => b.owner === partner).reduce((a, b) => {
      let out = b.prodPerTurn?.[resourceKey] || 0;
      Object.values(recipes).forEach((rec) => {
        const perLv = rec.outputsPerLv?.[resourceKey];
        if (perLv) out += perLv * Math.max(0, (b.industry?.[rec.facilityKey] || 0) - (b.industryDamage?.[rec.facilityKey] || 0));
      });
      return a + out;
    }, 0);
  }
  function getTradeSupplyPerTurn(strategicState, partner, resourceKey) {
    const baseCap = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    if (!baseCap) return 0;
    const offmap = OFFMAP_SHARE[partner] ?? 0.3;
    const outputRatio = Math.min(1.2, partnerOutputEstimate(strategicState, partner, resourceKey) / baseCap);
    let supply = baseCap * (offmap + (1 - offmap) * Math.min(1, outputRatio));
    const hist = global.SolomonHistorical;
    const atWarThird = hist?.FACTIONS?.some((o) => o !== partner && o !== (strategicState.playerSide || 'JP') && hist.isWarPair?.(partner, o, strategicState));
    if (atWarThird) supply *= 0.7;
    return Math.round(supply);
  }
  function ensureTradePools(strategicState) {
    if (!strategicState) return {};
    if (!strategicState.tradePools || typeof strategicState.tradePools !== 'object') strategicState.tradePools = {};
    const capacity = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY || {};
    Object.entries(capacity).forEach(([partner, items]) => {
      if (!strategicState.tradePools[partner]) strategicState.tradePools[partner] = {};
      Object.entries(items).forEach(([resourceKey, baseCap]) => {
        const cap = baseCap * 24;
        const rec = strategicState.tradePools[partner][resourceKey];
        if (!rec || typeof rec !== 'object') {
          strategicState.tradePools[partner][resourceKey] = { stock: Math.round(cap * 0.75), cap, lastDelivered: 0, lastSupplyRate: null };
        } else {
          rec.cap = cap;
          rec.stock = Math.max(0, Math.min(cap, Number.isFinite(rec.stock) ? rec.stock : Math.round(cap * 0.75)));
          if (!Number.isFinite(rec.lastDelivered)) rec.lastDelivered = 0;
        }
      });
    });
    return strategicState.tradePools;
  }
  function getTradePoolInfo(strategicState, partner, resourceKey) {
    const pools = ensureTradePools(strategicState);
    const rec = pools?.[partner]?.[resourceKey];
    if (!rec) return null;
    const supplyPerTurn = getTradeSupplyPerTurn(strategicState, partner, resourceKey);
    const baseCap = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    return {
      stock: Math.round(rec.stock), cap: rec.cap, supplyPerTurn,
      supplyRate: baseCap > 0 ? supplyPerTurn / baseCap : 0,
      lastDelivered: rec.lastDelivered || 0,
      price: global.SolomonStrategicWorld?.TRADE_PRICES?.[resourceKey] || 1
    };
  }
  function replenishTradePools(strategicState) {
    const pools = ensureTradePools(strategicState);
    const turn = strategicState.currentTurn || 1;
    if (strategicState.tradePoolTurn === turn) return; // 同ターン内の再呼び出しで二重補充しない
    strategicState.tradePoolTurn = turn;
    Object.entries(pools).forEach(([partner, items]) => {
      Object.entries(items).forEach(([resourceKey, rec]) => {
        const supply = getTradeSupplyPerTurn(strategicState, partner, resourceKey);
        rec.stock = Math.min(rec.cap, rec.stock + supply);
        rec.lastSupplyRate = supply;
      });
    });
  }
  // 配送分の一部を相手国拠点の在庫から実際に差し引く（備蓄下限を割らない範囲）
  function consumePartnerStock(strategicState, partner, resourceKey, amount) {
    let left = Math.round(amount * 0.5);
    if (left <= 0) return 0;
    const bases = (strategicState.bases || []).filter((b) => b.owner === partner && (b[resourceKey] || 0) > 0)
      .sort((a, b) => (b[resourceKey] || 0) - (a[resourceKey] || 0));
    let taken = 0;
    bases.forEach((b) => {
      if (left <= 0) return;
      const reserve = Math.round((b.maxStock?.[resourceKey] || 0) * 0.2);
      const take = Math.min(left, Math.max(0, (b[resourceKey] || 0) - reserve));
      if (take > 0) { b[resourceKey] -= take; left -= take; taken += take; }
    });
    return taken;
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
    // 外交ペア基準の貿易優遇: 同盟・共同交戦は上限+15%、敵対は-30%（1935年の米英蘭豪は中立=等倍）
    const alignment = global.SolomonHistorical?.pair?.(strategicState, playerSide, partner)?.alignment;
    const alignMul = ['ally','co_belligerent','puppet'].includes(alignment) ? 1.15 : alignment === 'hostile' ? 0.7 : 1;
    return Math.round(baseCap * Math.max(0.2, Math.min(1.5, 1 + relation / 200)) * alignMul * (global.SolomonHistorical?.embargoMultiplier?.(strategicState,partner,resourceKey) ?? 1));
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
      return { ok: false, reason: `輸出枠不足（必要${cost} / 上限${capacity}）。民需工場を増やすか他の契約を減らしてください。` };
    }
    strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => c.amountPerTurn > 0);
    return { ok: true, amount, cap, cost, capacity };
  }
  function processTradeContracts(strategicState, logs = []) {
    const logi = getLogi();
    replenishTradePools(strategicState);
    const pools = ensureTradePools(strategicState);
    const coalImported = {};
    (strategicState.tradeContracts || []).forEach((c) => {
      if (c.status !== 'active' || c.amountPerTurn <= 0) return;
      if (isAtWar(strategicState, c.owner, c.partner)) {
        c.status = 'suspended';
        if (c.owner === (strategicState.playerSide || 'JP')) logs.push(`【貿易遮断】${logi.ownerLabel?.(c.partner) || c.partner}との${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸入契約は交戦により停止しました。`);
        return;
      }
      // 配送量 = 契約量・交渉上限（関係値・禁輸）・船腹・相手国輸出プール残量の最小値
      const shipMul = Math.min(1, global.SolomonHistorical?.shippingMultiplier?.(strategicState, c.owner, c.resourceKey) ?? 1);
      const desired = Math.round(Math.min(c.amountPerTurn, getTradeCap(strategicState, c.partner, c.resourceKey)) * shipMul);
      const pool = pools?.[c.partner]?.[c.resourceKey];
      const delivered = pool ? Math.min(desired, Math.floor(pool.stock)) : desired;
      if (pool) { pool.stock = Math.max(0, pool.stock - delivered); pool.lastDelivered = delivered; }
      if (delivered <= 0) {
        if (desired > 0 && c.owner === (strategicState.playerSide || 'JP') && (strategicState.currentTurn || 1) % 10 === 0) {
          logs.push(`【輸出プール枯渇】${logi.ownerLabel?.(c.partner) || c.partner}の${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸出余力が尽き、輸入が止まっています。`);
        }
        return;
      }
      consumePartnerStock(strategicState, c.partner, c.resourceKey, delivered);
      if (c.resourceKey === 'coal') coalImported[c.owner] = (coalImported[c.owner] || 0) + delivered;
      // 輸入分は自国港へ備蓄上限に比例して配分する（一港集中による上限廃棄を防ぐ）
      const ports = (strategicState.bases || []).filter((b) => b.owner === c.owner && (b.portLv || 0) >= 3);
      // 屑鉄・石炭は製鉄所、工作機械は工場のある港へ寄せて配分する
      const weightOf = (b) => {
        const ind = b.industry || {}, port = b.portLv || 0;
        if (c.resourceKey === 'scrapIron' || c.resourceKey === 'ironOre') return (ind.steelWorks || 0) * 3000 + port * 100;
        if (c.resourceKey === 'coal') return ((ind.steelWorks || 0) + (ind.syntheticFuel || 0)) * 4000 + port * 100;
        if (c.resourceKey === 'machineTools') return (ind.militaryFactory || 0) * 2000 + (ind.civilianFactory || 0) * 800 + port * 100;
        return b.maxStock?.[c.resourceKey] || 0;
      };
      const capTotal = ports.reduce((a, b) => a + weightOf(b), 0);
      if (ports.length && capTotal > 0) {
        let assigned = 0;
        ports.forEach((b, idx) => {
          const share = idx === ports.length - 1 ? delivered - assigned
            : Math.round(delivered * weightOf(b) / capTotal);
          assigned += share;
          if (share > 0) { global.SolomonStrategicEconomy.addToBaseMax(b, c.resourceKey, share); global.SolomonStrategicEconomy.syncBaseFuelTotal(b); }
        });
      }
    });
    // 石炭輸入の実到着を鉄道石炭備蓄と商船燃料へ接続する
    Object.entries(coalImported).forEach(([owner, amount]) => {
      const hist = global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
      if (!hist) return;
      const rs = hist.railStock?.[owner], railBase = global.SolomonHistorical.RAIL_STOCK_BASE?.[owner];
      if (rs && railBase) rs.coal = Math.min(railBase.coal * 1.6, (rs.coal || 0) + Math.round(amount * 0.35));
      if (hist.shipping?.[owner]) hist.shipping[owner].lastCoalImport = amount;
    });
    // 輸入が止まった国は前ターンの石炭輸入量を残さない
    const histAll = strategicState.historical;
    if (histAll?.shipping) Object.entries(histAll.shipping).forEach(([owner, ship]) => {
      if (!coalImported[owner]) ship.lastCoalImport = 0;
    });
  }

  const tradeExports = { getExportCapacity, getTradeContractCost, getTradeCap, setTradeContract, processTradeContracts, isAtWar, declareWar, ensureTradePools, getTradePoolInfo, getTradeSupplyPerTurn };
  global.SolomonStrategicTrade = tradeExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, tradeExports);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, tradeExports);
})(window);
