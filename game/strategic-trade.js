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
    return Math.round(baseCap * Math.max(0.2, Math.min(1.5, 1 + relation / 200)) * (global.SolomonHistorical?.embargoMultiplier?.(strategicState,partner,resourceKey) ?? 1));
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
        if (c.owner === (strategicState.playerSide || 'JP')) logs.push(`【貿易遮断】${logi.ownerLabel?.(c.partner) || c.partner}との${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸入契約は交戦により停止しました。`);
        return;
      }
      // 輸入分は自国港へ備蓄上限に比例して配分する（一港集中による上限廃棄を防ぐ）
      const ports = (strategicState.bases || []).filter((b) => b.owner === c.owner && (b.portLv || 0) >= 3);
      const capTotal = ports.reduce((a, b) => a + (b.maxStock?.[c.resourceKey] || 0), 0);
      if (ports.length && capTotal > 0) {
        ports.forEach((b) => {
          const delivered=Math.round(Math.min(c.amountPerTurn,getTradeCap(strategicState,c.partner,c.resourceKey))*(global.SolomonHistorical?.shippingMultiplier?.(strategicState,c.owner,c.resourceKey)??1));
          const share = Math.round(delivered * (b.maxStock?.[c.resourceKey] || 0) / capTotal);
          if (share > 0) { global.SolomonStrategicEconomy.addToBaseMax(b, c.resourceKey, share); global.SolomonStrategicEconomy.syncBaseFuelTotal(b); }
        });
      }
    });
  }

  const tradeExports = { getExportCapacity, getTradeContractCost, getTradeCap, setTradeContract, processTradeContracts, isAtWar, declareWar };
  global.SolomonStrategicTrade = tradeExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, tradeExports);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, tradeExports);
})(window);
