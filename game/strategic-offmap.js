// 英米オフマップ（英国本土枠・米国緊急造船）: game/strategic-ai.js から切り出し（2026-12-24 保守性）
// 読み込み順: strategic-ai.js の直前。AI側は委譲ラッパー経由で従来どおり呼ぶ。
(function(global) {
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};

  // === 英国オフマップ化（A案・2026-12-16） ===
  // 英国本土は地図外の生産枠として扱う。東洋の造船所・工場で主力艦/航空機/重装備を
  // 現地資源から量産する旧抽象化をやめ、本土枠（年代・欧州情勢で東洋配分が細る）→
  // 船腹を占有する輸送（喜望峰回り・通商破壊で遅延/減衰）→到着港→備蓄在庫/艦隊、
  // という因果に置き換える。インド現地工場は英印軍向け軽装備（歩兵火器・輜重）のみ、
  // 東洋造船所は小艦艇（哨戒艦・護衛艦・輸送/高速輸送艦）の建造と修理のみ。
  // 定数はここに集約し、根拠は docs/uk-offmap-2026-12-16.md に記録する。
  // 英国勘定の前提差（2026-12-25判断8）: 貿易の輸出枠（TRADE_EXPORT_CAPACITY.UK）は
  // 英国本土・帝国全体の輸出余力であり、ここの東洋配分原資とは母集団が違う別勘定。
  // 全面統一は校正済みの東洋配分モデルを壊すため行わず、UI・wiki・記録文書で明示する。
  // 資材原資（2026-12-18）: 本土枠の発注は熟練工だけでなく、英連邦・供与込みの
  // 東洋配分原資プール（鉄鋼・アルミ・弾薬・工作機械）を発注時に一括消費する。
  // 英国本土の総生産そのものではなく、枠・配分率が表す東洋向け完成兵器の
  // 原資に限定した上限側の歯止めで、商船建造の鉄鋼と同盟国供与の工作機械も
  // 同じ勘定から引く（統合勘定）。根拠は docs/uk-offmap-resources-2026-12-18.md。
  const UK_OFFMAP = {
    arrivalPorts: ['trincomalee', 'colombo', 'bombay', 'karachi', 'calcutta', 'madras', 'singapore', 'hong_kong'],
    // 1942年4月（東洋艦隊セイロン後退）前はシンガポール・香港が東洋補充の正面到着港。
    arrivalPortsEarly: ['singapore', 'hong_kong', 'trincomalee', 'colombo', 'bombay', 'karachi', 'calcutta', 'madras'],
    localShipRoles: ['PB', 'DE', 'TP', 'APD'],
    // PB/TP分類でも本土建造・回航・供与が史実の艦は現地建造不可。
    localShipClassExceptions: ['uk_roberts_monitor', 'uk_abdiel_ml',
      // Empire型標準貨物船は本土建造、LCI（L）は米国建造・供与のため
      // TP分類でも東洋現地建造は不可（本土枠で回航する）。
      'uk_empire_tp', 'uk_lci_l'],
    localGroundCategories: ['infantryWeapon', 'logistics'],
    heavyGroundCategories: ['artillery', 'armor', 'antiAir', 'coastalArtillery', 'landingCraft', 'heavyMachinery'],
    transitDays: 45, // 本土→セイロン（スエズ経由の船団航行・集結込み）
    capeRoute: { from: [1940, 6], to: [1943, 5], mul: 1.6 }, // 地中海閉鎖期は喜望峰回り（1943年5月チュニジア陥落で船団再開）
    farPortExtraDays: { singapore: 14, hong_kong: 21 },
    tonnage: { ship: 2500, aircraftPerUnit: 900, groundPerUnit: 650 }, // 輸送中に占有する船腹（艦艇は護衛・燃料分）
    eastShippingShare: 0.006, // 軍事配分船腹のうち東洋航路に同時投入できる割合
    shipProgressMul: 1.15, // 造船枠自体が東洋配分のため配分率の二重掛けを緩める
    warWithJapanAllocBonus: 0.08,
    // [開始年, 開始月, {東洋配分率, 艦艇枠, 航空枠, 重装備枠, 情勢}]
    eras: [
      [1935, 1, { alloc: 0.55, shipSlots: 1, airSlots: 1, heavySlots: 1, label: '平時（東洋艦隊維持分）' }],
      [1937, 1, { alloc: 0.65, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '再軍備' }],
      [1939, 9, { alloc: 0.50, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '欧州開戦' }],
      [1940, 6, { alloc: 0.32, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '仏陥落・本土防衛優先' }],
      [1941, 6, { alloc: 0.42, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '独ソ戦開始' }],
      [1941, 12, { alloc: 0.55, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '太平洋開戦・東洋艦隊増強' }],
      [1943, 1, { alloc: 0.62, shipSlots: 3, airSlots: 1, heavySlots: 2, label: '反攻準備' }],
      [1944, 1, { alloc: 0.75, shipSlots: 3, airSlots: 2, heavySlots: 2, label: '欧州反攻・東洋へ回帰' }],
      [1945, 5, { alloc: 0.90, shipSlots: 3, airSlots: 2, heavySlots: 2, label: 'ドイツ降伏' }],
      [1945, 9, { alloc: 0.60, shipSlots: 2, airSlots: 1, heavySlots: 1, label: '終戦・復員' }]
    ],
    // --- 東洋配分原資プール（2026-12-18） ---
    // 対象は鉄鋼・アルミ・弾薬・工作機械のみ。セメント・重油・軽油・航燃は
    // 完成兵器の戦略的律速でないため本土勘定に入れず（国内生産費用の抽象値）、
    // 鉄鉱石・屑鉄・石炭・ボーキサイトは上流として補充率へ折り込む。
    resourceKeys: ['iron', 'aluminum', 'ammo', 'machineTools'],
    resourceLabels: { iron: '鉄鋼', aluminum: 'アルミ', ammo: '弾薬', machineTools: '工作機械' },
    // 在庫上限は最大ジョブ（戦艦の鉄鋼約1,227・工作機械約49）を貯めて発注できる
    // 規模にし、初期在庫は上限の65%（旧セーブ補完も同じ。最大ジョブを最初から
    // 発注できる水準を保証する）。
    stockCap: { iron: 2000, aluminum: 600, ammo: 800, machineTools: 80 },
    initialStockRatio: 0.65,
    // 補充率（1ターン=3日あたり）: [開始年, 開始月, {品目: 量}]
    // 粗鋼は戦時も年約1,300万トン級で横ばい、工作機械は1942年ピーク後に緩和、
    // 航空機は1943〜44年ピーク、という史実の年代形状を緩やかに写す。配分率表と
    // 二重罰にならないよう仏陥落期の落ち込みは小さくした。鉄鋼には英国商船建造
    // （本土年80万〜130万GRT、ゲーム換算で鉄鋼14〜24/ターン級）の原資分を含む。
    supplyEras: [
      [1935, 1, { iron: 19, aluminum: 8, ammo: 13, machineTools: 1.0 }],
      [1937, 1, { iron: 22, aluminum: 10, ammo: 15, machineTools: 1.2 }],
      [1939, 9, { iron: 24, aluminum: 11, ammo: 16, machineTools: 1.3 }],
      [1940, 6, { iron: 20, aluminum: 8, ammo: 12, machineTools: 1.0 }],
      [1941, 6, { iron: 24, aluminum: 10, ammo: 14, machineTools: 1.2 }],
      [1941, 12, { iron: 32, aluminum: 12, ammo: 17, machineTools: 1.5 }],
      [1943, 1, { iron: 40, aluminum: 16, ammo: 21, machineTools: 1.9 }],
      [1944, 1, { iron: 48, aluminum: 24, ammo: 29, machineTools: 2.6 }],
      [1945, 1, { iron: 50, aluminum: 25, ammo: 30, machineTools: 2.7 }],
      [1945, 5, { iron: 54, aluminum: 28, ammo: 34, machineTools: 3.1 }],
      [1945, 9, { iron: 30, aluminum: 14, ammo: 17, machineTools: 1.7 }],
      [1947, 1, { iron: 26, aluminum: 11, ammo: 14, machineTools: 1.4 }]
    ],
    // 船腹係数: 貨物船腹が減るほど鉄鉱石・半製品・アルミ・工作機械の輸入が細る。
    // 東洋輸送自体も船腹で律速されるため平方根で緩め、下限70%を残す
    // （船腹ゼロでも国内鉱石・屑鉄・石炭で本土生産は止まらない）。
    supplyShippingBase: 14000000,
    supplyShippingFloor: 0.7,
    // 米英交戦時はレンドリース・カナダ経由を含む供与分が止まるため補充を絞る。
    // 通常時の供与分は年代表へ織り込み済みで、イベント加算はしない（二重計上防止）。
    supplyUsWarMul: 0.78,
    // 同盟国供与（蘭豪仏への輸入補充）1回あたり、貿易プールの工作機械に加えて
    // 東洋配分原資から引く工作機械量。原資が枯渇している間は供与も細る。
    supplyAidMachineTools: 10,
    // 発注費用の工作機械: 艦艇は国内造船と同じ鉄鋼÷25、航空機8・重装備5は
    // 国内工場生産と同じ固定値。
    machineToolsPerOrder: { aircraft: 8, ground: 5 },
    shipMachineToolsDivisor: 25
  };
  const ukYm = (st) => (st?.eraYear || 1935) * 12 + (st?.eraMonth || 1);
  function ukOffmapEra(st) {
    const now = ukYm(st);
    let cur = UK_OFFMAP.eras[0][2];
    UK_OFFMAP.eras.forEach(([y, m, def]) => { if (now >= y * 12 + m) cur = def; });
    const hist = global.SolomonHistorical;
    let alloc = cur.alloc;
    if (hist?.isWarPair?.('UK', 'JP', st)) alloc = Math.min(0.95, alloc + UK_OFFMAP.warWithJapanAllocBonus);
    // ハリケーン緊急輸送: 日英交戦中の1942年後半〜1943年前半は航空枠+1（条件連動）
    const link = hist?.CONDITION_LINKAGE?.uk;
    const emergencyAirSlot = Boolean(link && hist?.isWarPair?.('UK', 'JP', st)
      && now >= link.emergencyAirSlotFrom[0] * 12 + link.emergencyAirSlotFrom[1]
      && now <= link.emergencyAirSlotTo[0] * 12 + link.emergencyAirSlotTo[1]);
    return { ...cur, alloc, airSlots: cur.airSlots + (emergencyAirSlot ? 1 : 0), emergencyAirSlot };
  }
  // 東洋配分原資の補充率（年代×船腹係数×米英交戦係数）。表示と実補充で共用する。
  function ukOffmapSupplyRates(st) {
    const now = ukYm(st);
    let base = UK_OFFMAP.supplyEras[0][2];
    UK_OFFMAP.supplyEras.forEach(([y, m, def]) => { if (now >= y * 12 + m) base = def; });
    const cargo = Math.max(0, st?.historical?.shipping?.UK?.cargo || 0);
    const shippingMul = Math.max(UK_OFFMAP.supplyShippingFloor,
      Math.min(1, Math.sqrt(cargo / UK_OFFMAP.supplyShippingBase)));
    const usWarMul = global.SolomonHistorical?.isWarPair?.('UK', 'US', st)
      ? UK_OFFMAP.supplyUsWarMul : 1;
    const rates = {};
    UK_OFFMAP.resourceKeys.forEach((k) => { rates[k] = (base[k] || 0) * shippingMul * usWarMul; });
    return { rates, shippingMul, usWarMul };
  }
  // 原資在庫の正規化（ensureUkOffmap から呼ぶ）。欠落・異常値は初期比率で補完し、
  // 建造中ジョブへ遡及課金はしない。上限超過・負数はクランプする。
  function ensureUkOffmapStock(o) {
    if (!o.stock || typeof o.stock !== 'object') o.stock = {};
    if (!o.spent || typeof o.spent !== 'object') o.spent = {};
    UK_OFFMAP.resourceKeys.forEach((k) => {
      const cap = UK_OFFMAP.stockCap[k];
      o.stock[k] = Number.isFinite(o.stock[k])
        ? Math.max(0, Math.min(cap, o.stock[k]))
        : Math.round(cap * UK_OFFMAP.initialStockRatio);
      o.spent[k] = Number.isFinite(o.spent[k]) ? Math.max(0, o.spent[k]) : 0;
    });
    o.stockTurn = Number.isFinite(o.stockTurn) ? Math.max(0, Math.round(o.stockTurn)) : 0;
    o.stockTurnSet = Boolean(o.stockTurnSet);
    o.spent.merchantIron = Number.isFinite(o.spent.merchantIron) ? Math.max(0, o.spent.merchantIron) : 0;
    o.spent.aidMachineTools = Number.isFinite(o.spent.aidMachineTools) ? Math.max(0, o.spent.aidMachineTools) : 0;
    return o;
  }
  // 1ターン分の原資補充。ターン番号で二重補充を防ぐ（processUkOffmap は
  // ターン処理から1回呼ばれるが、テスト・再呼び出しでも増えない）。
  function replenishUkOffmapStock(st) {
    const o = ensureUkOffmap(st);
    if (!o) return null;
    const turn = Math.max(0, Math.round(st.currentTurn || 0));
    if (o.stockTurnSet && o.stockTurn >= turn) return o;
    o.stockTurn = turn;
    o.stockTurnSet = true;
    global.SolomonHistorical?.ensureHistoricalSystems?.(st);
    const { rates } = ukOffmapSupplyRates(st);
    UK_OFFMAP.resourceKeys.forEach((k) => {
      o.stock[k] = Math.min(UK_OFFMAP.stockCap[k], (o.stock[k] || 0) + (rates[k] || 0));
    });
    return o;
  }
  // 発注1回分の原資費用。国内生産のカタログ費用（resourceCost、ロット分）を
  // 対象品目だけ引き、部分ロット（総数上限で削られた場合）は按分する。
  function ukOffmapOrderCost(kind, catalogEntry, lotSize) {
    const rc = catalogEntry?.resourceCost || {};
    const catalogLot = kind === 'ship' ? 1 : Math.max(1, catalogEntry?.lotSize || lotSize || 1);
    const ratio = kind === 'ship' ? 1 : Math.min(1, Math.max(0, (lotSize || catalogLot) / catalogLot));
    const cost = {};
    ['iron', 'aluminum', 'ammo'].forEach((k) => {
      const v = Math.ceil((Number.isFinite(rc[k]) ? Math.max(0, rc[k]) : 0) * ratio);
      if (v > 0) cost[k] = v;
    });
    cost.machineTools = kind === 'ship'
      ? Math.max(1, Math.round((cost.iron || 200) / UK_OFFMAP.shipMachineToolsDivisor))
      : UK_OFFMAP.machineToolsPerOrder[kind];
    return cost;
  }
  // 原資が足りるか。不足品目はプレイヤー向け名称で返す（内部キーを出さない）。
  function ukOffmapCostShortage(st, cost) {
    const o = ensureUkOffmap(st);
    if (!o) return { key: 'iron', label: UK_OFFMAP.resourceLabels.iron, need: 0, have: 0 };
    for (const k of UK_OFFMAP.resourceKeys) {
      const need = cost?.[k] || 0;
      if (need > 0 && (o.stock[k] || 0) < need) {
        return { key: k, label: UK_OFFMAP.resourceLabels[k], need, have: Math.floor(o.stock[k] || 0) };
      }
    }
    return null;
  }
  function ukOffmapAffordable(st, kind, catalogEntry) {
    if (!catalogEntry) return false;
    const lot = kind === 'ship' ? 1 : Math.max(1, catalogEntry.lotSize || 6);
    return !ukOffmapCostShortage(st, ukOffmapOrderCost(kind, catalogEntry, lot));
  }
  // 原資を実際に引く。不足時は引かずに不足情報を返す（部分支払いを残さない）。
  function payUkOffmapCost(st, cost) {
    const shortage = ukOffmapCostShortage(st, cost);
    if (shortage) return { ok: false, shortage };
    const o = ensureUkOffmap(st);
    UK_OFFMAP.resourceKeys.forEach((k) => {
      const v = cost?.[k] || 0;
      if (v > 0) { o.stock[k] = Math.max(0, (o.stock[k] || 0) - v); o.spent[k] = (o.spent[k] || 0) + v; }
    });
    return { ok: true };
  }
  // 英国商船建造の鉄鋼を東洋配分原資から引く（統合勘定）。東洋造船所の拠点鉄鋼と
  // 二重に引かないよう、商船側は拠点鉄鋼の代わりにこちらを払う。
  function ukOffmapMerchantIron(st, ironNeed, dryRun = false) {
    const need = Math.max(0, Math.round(ironNeed || 0));
    if (need <= 0) return { ok: true, need: 0, have: 0 };
    const o = ensureUkOffmap(st);
    const have = Math.floor(o?.stock?.iron || 0);
    if (!o || have < need) return { ok: false, need, have };
    if (!dryRun) {
      o.stock.iron = Math.max(0, o.stock.iron - need);
      o.spent.iron = (o.spent.iron || 0) + need;
      o.spent.merchantIron = (o.spent.merchantIron || 0) + need;
    }
    return { ok: true, need, have };
  }
  function ukOffmapItemName(kind, key) {
    if (kind === 'ship') return global.SolomonShips?.SHIP_CLASSES?.[key]?.name || key;
    if (kind === 'aircraft') return global.SolomonAircraft?.AIRCRAFT_TYPES?.[key]?.name || key;
    return global.SolomonGround?.GROUND_WEAPON_TYPES?.[key]?.name || key;
  }
  // キュー内ジョブが英国カタログの実在兵器か（艦艇=英国艦級、航空=英国機、
  // 重装備=英国の重カテゴリのみ。軽装備は現地生産経路なので本土枠に入れない）。
  function ukOffmapJobCatalogValid(j) {
    if (!j || !['ship', 'aircraft', 'ground'].includes(j.kind)) return false;
    if (j.kind === 'ship') {
      const sc = global.SolomonShips?.SHIP_CLASSES?.[j.classKey];
      // 本土枠は新造できる英国艦級だけ。徴用輸送船や改装でしか
      // 到達できない艦級を入れると、船腹・改装元なしに到着してしまう。
      return Boolean(sc?.build) && !sc.requisition && (sc.owner || 'JP') === 'UK';
    }
    if (j.kind === 'aircraft') {
      const sp = global.SolomonAircraft?.AIRCRAFT_TYPES?.[j.itemKey];
      if (!sp) return false;
      const owners = Array.isArray(sp.owners) && sp.owners.length ? sp.owners : [sp.owner];
      return owners.includes('UK') && !(sp.supplyOnlyOwners || []).includes('UK');
    }
    const sp = global.SolomonGround?.GROUND_WEAPON_TYPES?.[j.itemKey];
    return Boolean(sp) && sp.owner === 'UK' && UK_OFFMAP.heavyGroundCategories.includes(sp.category);
  }
  function ensureUkOffmap(st) {
    if (!st || typeof st !== 'object') return null;
    if (!st.ukOffmap || typeof st.ukOffmap !== 'object') st.ukOffmap = {};
    const o = st.ukOffmap;
    if (!Array.isArray(o.queue)) o.queue = [];
    // 異常セーブ正規化: 未知キー・他陣営兵器・軽装備の混入は到着前に除去し、
    // 備蓄在庫へ未知キーを作らない（輸入補充の equipment["undefined"] と同種欠陥の再発防止）。
    o.queue = o.queue.filter((j) => j && ukOffmapJobCatalogValid(j));
    const seenIds = new Set();
    o.queue.forEach((j) => {
      j.phase = j.phase === 'transit' ? 'transit' : 'building';
      j.daysLeft = Number.isFinite(j.daysLeft) ? Math.min(3650, Math.max(0, j.daysLeft)) : 0;
      j.totalDays = Number.isFinite(j.totalDays) ? Math.min(3650, Math.max(1, j.totalDays)) : Math.max(1, j.daysLeft);
      j.lotSize = j.kind === 'ship' ? 1
        : Math.min(100, Math.max(1, Math.round(Number.isFinite(j.lotSize) ? j.lotSize : 1)));
      j.tonnage = ukOffmapTonnage(j.kind, j.lotSize); // 保存値ではなくロットから再計算
      j.attrition = Number.isFinite(j.attrition) ? Math.min(100, Math.max(0, j.attrition)) : 0;
      j.waitingShipping = Boolean(j.waitingShipping);
      j.waitingPort = Boolean(j.waitingPort);
      j.itemName = ukOffmapItemName(j.kind, j.classKey || j.itemKey);
      if (j.kind === 'ship' && (typeof j.shipName !== 'string' || !j.shipName.trim())) j.shipName = j.itemName;
      if (typeof j.shipName === 'string') j.shipName = j.shipName.slice(0, 40);
      // 河川艦艇の配備先（2026-12-23監査）: 河川艦艇以外では落とす
      // （残すと到着解決が常にnullで永久待機になる）。配備先拠点が
      // 消えた河川艦艇ジョブは missing 印を付け、通常到着港へ黙って
      // 着かず振替・待機へ回す。方式は艦級区分と一致させる。
      {
        const sc = global.SolomonShips?.SHIP_CLASSES?.[j.classKey];
        if (j.kind !== 'ship' || !sc?.riverine || sc.riverDeploy === 'local') {
          delete j.riverDeployBaseId; delete j.riverDeployMode; delete j.riverDeployMissing;
        } else {
          if (j.riverDeployBaseId !== undefined
            && !(st.bases || []).some((b) => b.id === j.riverDeployBaseId)) {
            delete j.riverDeployBaseId;
            j.riverDeployMissing = true;
          }
          if (j.riverDeployMode !== undefined) j.riverDeployMode = sc.riverDeploy || 'kit';
          if (j.riverDeployMissing !== undefined) {
            j.riverDeployMissing = j.riverDeployMissing === true || j.riverDeployMissing === 'true';
            if (!j.riverDeployMissing) delete j.riverDeployMissing;
          }
        }
      }
      if (!j.id || seenIds.has(j.id)) j.id = `ukoff_fix_${seenIds.size + 1}_${j.kind}`;
      seenIds.add(j.id);
    });
    if (!o.totals || typeof o.totals !== 'object') o.totals = {};
    ['ships', 'aircraft', 'ground', 'lostInTransit', 'orders'].forEach((k) => {
      o.totals[k] = Number.isFinite(o.totals[k]) ? Math.max(0, o.totals[k]) : 0;
    });
    ensureUkOffmapStock(o);
    o.seq = Number.isFinite(o.seq) ? Math.max(0, Math.round(o.seq)) : 0;
    // 連番の巻き戻り（異常セーブ）で既存ジョブID・艦名と衝突しないよう引き上げる。
    o.queue.forEach((j) => {
      const m = /(\d+)$/.exec(String(j.id || ''));
      if (m) o.seq = Math.max(o.seq, Number(m[1]));
    });
    // 旧セーブ移行: 東洋で建造/生産中だった主力艦・航空機・重装備は
    // 本土枠の建造中ジョブへ移し、残り工期を引き継ぐ（無償消滅・二重計上を避ける）。
    // migratedLegacy済みのセーブでも、後から現地建造不可になった艦級
    // （LCI（L）・Empire型等）の現地ジョブが残っていれば移すため毎回走らせる。
    // 移したジョブは元キューから消えるので冪等。
    {
      o.migratedLegacy = true;
      (st.buildQueue || []).filter((q) => q.owner === 'UK'
        && ukOffmapJobCatalogValid({ kind: 'ship', classKey: q.classKey })
        && !isUkLocalShipClass(q.classKey))
        .forEach((q) => {
          o.queue.push({ id: `ukoff_legacy_${++o.seq}`, kind: 'ship', classKey: q.classKey,
            itemName: ukOffmapItemName('ship', q.classKey), shipName: q.shipName, lotSize: 1, phase: 'building',
            daysLeft: Math.max(0, q.daysLeft || 0), totalDays: Math.max(1, q.totalDays || q.daysLeft || 1),
            tonnage: UK_OFFMAP.tonnage.ship, attrition: 0, legacy: true,
            ...(q.riverDeployBaseId ? { riverDeployBaseId: q.riverDeployBaseId,
              riverDeployMode: q.riverDeployMode } : {}) });
          q._ukOffmapMigrated = true;
        });
      if (Array.isArray(st.buildQueue)) st.buildQueue = st.buildQueue.filter((q) => !q._ukOffmapMigrated);
      (st.factoryQueue || []).filter((q) => q.owner === 'UK'
        && ukOffmapJobCatalogValid({ kind: q.kind, itemKey: q.itemKey }))
        .forEach((q) => {
          o.queue.push({ id: `ukoff_legacy_${++o.seq}`, kind: q.kind, itemKey: q.itemKey,
            itemName: ukOffmapItemName(q.kind, q.itemKey), lotSize: Math.min(100, Math.max(1, q.lotSize || 1)), phase: 'building',
            daysLeft: Math.max(0, q.daysLeft || 0), totalDays: Math.max(1, q.totalDays || q.daysLeft || 1),
            tonnage: ukOffmapTonnage(q.kind, q.lotSize || 1), attrition: 0, legacy: true });
          q._ukOffmapMigrated = true;
        });
      if (Array.isArray(st.factoryQueue)) st.factoryQueue = st.factoryQueue.filter((q) => !q._ukOffmapMigrated);
    }
    return o;
  }
  function ukOffmapTonnage(kind, lotSize) {
    if (kind === 'ship') return UK_OFFMAP.tonnage.ship;
    return Math.round((kind === 'aircraft' ? UK_OFFMAP.tonnage.aircraftPerUnit : UK_OFFMAP.tonnage.groundPerUnit) * Math.max(1, lotSize || 1));
  }
  function ukOffmapSlotCap(st, kind) {
    const era = ukOffmapEra(st);
    return kind === 'ship' ? era.shipSlots : kind === 'aircraft' ? era.airSlots : era.heavySlots;
  }
  function ukOffmapBuildingCount(st, kind) {
    return (ensureUkOffmap(st)?.queue || []).filter((j) => j.kind === kind && j.phase === 'building').length;
  }
  // 到着港への港接近率接続（2026-12-24 輸出側封鎖）: 優先順候補のうち
  // 接近率0.75以上の最初の港を選び、全て下回れば最も接近しやすい港へ
  // 振り替える（封鎖された正面港を避けてセイロン・インド側へ回る）。
  // 輸送進捗へは係数 0.5＋0.5×接近率 を掛ける（船腹係数とは別要因で
  // 感応度は半分。通商破壊減衰は従来どおり船腹係数側だけに置く）。
  function ukOffmapArrivalInfo(st) {
    const bases = st?.bases || [];
    const order = ukYm(st) < 1942 * 12 + 4 ? UK_OFFMAP.arrivalPortsEarly : UK_OFFMAP.arrivalPorts;
    const arrival = global.SolomonHistorical?.seaSupplyArrival
      ? global.SolomonHistorical.seaSupplyArrival(st, 'UK') : null;
    const candidates = order.map((id, idx) => {
      const b = bases.find((x) => x.id === id);
      if (!b || b.owner !== 'UK' || b.isPort === false || (b.portLv || 0) < 2
        || global.SolomonHistorical?.hostilePresentAt?.(st, b, 'UK')) return null;
      const info = arrival?.byBase?.[b.id];
      return { base: b, idx, approachRate: info?.approachRate ?? 1, cause: info?.approachCause || '' };
    }).filter(Boolean);
    // 到着候補が無い場合は満速・「通常」に戻さず下限係数とする
    // （沖合待機へ向けて輸送が細る形。2026-12-24監査）
    if (!candidates.length) return { port: null, approachRate: 0, factor: 0.5, cause: '到着港なし' };
    const chosen = candidates.find((c) => c.approachRate >= 0.75)
      || candidates.slice().sort((a, b) => b.approachRate - a.approachRate || a.idx - b.idx)[0];
    const factor = 0.5 + 0.5 * Math.max(0, Math.min(1, chosen.approachRate));
    return { port: chosen.base, approachRate: chosen.approachRate, factor, cause: chosen.cause };
  }
  function ukOffmapArrivalPort(st) {
    return ukOffmapArrivalInfo(st).port;
  }
  function ukOffmapShipping(st) {
    global.SolomonHistorical?.ensureHistoricalSystems?.(st);
    const ship = st?.historical?.shipping?.UK;
    const cargo = Math.max(0, ship?.cargo || 0);
    const militaryAlloc = ship?.allocation?.military ?? 0.34;
    const factor = cargo <= 0 ? 0
      : Math.max(0.25, Math.min(1.1, (cargo / 14000000) * (ship?.efficiency || 1) * (militaryAlloc / 0.34))); // 速度下限（容量・減衰との三重罰防止）
    const capacity = Math.round(cargo * militaryAlloc * UK_OFFMAP.eastShippingShare);
    const transit = (ensureUkOffmap(st)?.queue || []).filter((j) => j.phase === 'transit');
    return { cargo, factor, capacity, transitTonnage: transit.reduce((a, j) => a + (j.tonnage || 0), 0), transitCount: transit.length };
  }
  const UK_CREW_NEED = { BB: 1500, CV: 1600, CVL: 900, CVE: 700, BC: 1400, CA: 800, CL: 600, DD: 220, SS: 60, AMC: 300 };
  function startUkOffmapJob(st, kind, entry, options = {}) {
    const o = ensureUkOffmap(st);
    if (!o || !entry || !['ship', 'aircraft', 'ground'].includes(kind)) {
      return { ok: false, reason: 'この操作は現在実行できません。' };
    }
    // 発注API自体でも検証する（AI経路の絞り込みに依存しない）:
    // 実在する英国兵器で、解禁年・技術を満たし、現地建造小艦艇・軽装備でないこと。
    const entryKey = kind === 'ship' ? entry.classKey : kind === 'aircraft' ? entry.airKey : entry.weaponKey;
    if (!ukOffmapJobCatalogValid({ kind, classKey: entryKey, itemKey: entryKey })) {
      return { ok: false, reason: '英国本土枠の対象兵器ではありません。' };
    }
    // 河川艦艇は本土枠建造→現地組立配備（上海・香港等）も可（2026-12-23）。
    // 配備先指定が有効な場合だけ小艦艇の本土枠除外を外す。AIは河川艦艇を
    // 建造対象から外したままなので、これは共通ロジックとしての接続。
    const riverQuote = kind === 'ship' ? getLogi().riverDeployQuote?.(entry.classKey) : null;
    const riverDeployBaseId = riverQuote && options?.riverDeployBaseId
      && getLogi().isRiverDeployCandidate?.(st, 'UK', entry.classKey, options.riverDeployBaseId)
      ? options.riverDeployBaseId : null;
    if (riverQuote && options?.riverDeployBaseId && !riverDeployBaseId) {
      return { ok: false, reason: '指定した配備先は河川艦艇の配備先候補ではありません（自軍・同盟河川港／組立港／平時の条約港）。' };
    }
    if (kind === 'ship' && isUkLocalShipClass(entry.classKey) && !riverDeployBaseId) {
      return { ok: false, reason: '小艦艇は東洋造船所で現地建造します（本土枠の対象外）。' };
    }
    const world = getWorld();
    const catalog = kind === 'ship' ? world.getAvailableBuildCatalog?.(st, 'UK')
      : kind === 'aircraft' ? world.getAvailableAircraftCatalog?.(st, 'UK')
        : world.getAvailableGroundCatalog?.(st, 'UK');
    const catalogEntry = (catalog || []).find((c) => (kind === 'ship' ? c.classKey
      : kind === 'aircraft' ? c.airKey : c.weaponKey) === entryKey);
    const limitedRoom = world.limitedCapRoom ? world.limitedCapRoom(st, 'UK', kind, entryKey) : Infinity;
    if (limitedRoom <= 0) return { ok: false, reason: '少数配備・唯一艦の総数上限に達しているため発注できません。' };
    if (kind === 'ship' && entryKey === 'uk_eagle_cv' && ensureRedeployments(st).eagle.status === 'waiting') {
      return { ok: false, reason: 'イーグルは再派遣の手配中です（二重派遣防止のため発注できません）。' };
    }
    if (!catalogEntry) {
      return { ok: false, reason: '年代・技術研究・生産終了のいずれかにより発注できません。' };
    }
    if (ukOffmapBuildingCount(st, kind) >= ukOffmapSlotCap(st, kind)) {
      return { ok: false, reason: '英国本土の東洋向け生産枠が満杯です。' };
    }
    global.SolomonHistorical?.ensureHistoricalSystems?.(st);
    const mob = st.historical?.mobilization?.UK;
    if (!mob) return { ok: false, reason: 'この操作は現在実行できません。' };
    const shipApi = global.SolomonShips;
    let labor;
    if (kind === 'ship') {
      const role = shipApi?.SHIP_CLASSES?.[entry.classKey]?.role || entry.role || 'DD';
      if ((st.eraYear || 1935) <= 1936 && ['BB', 'CV', 'CA'].includes(role)) {
        return { ok: false, reason: '軍縮条約下（1936年末まで）は主力艦の新規起工が禁止されています。' };
      }
      const crewNeed = UK_CREW_NEED[role] || 300;
      labor = { skilled: Math.round(crewNeed * 1.6), manpower: 0 };
    } else {
      const lot = Math.max(1, catalogEntry.lotSize || 6);
      labor = kind === 'aircraft'
        ? { skilled: Math.round(lot * 55), manpower: Math.round(lot * 90) }
        : { skilled: Math.round(lot * 35), manpower: Math.round(lot * 70) };
    }
    if ((mob.skilled || 0) < labor.skilled || (mob.manpower || 0) < labor.manpower) {
      return { ok: false, reason: '英国の熟練工・人的資源が不足しています。' };
    }
    // 資材原資: 東洋配分原資プールから発注時に一括で引く。不足時は発注不可で、
    // 既発注ジョブは止めない（史実の配分付け替え・新規着手抑制に対応）。
    const lotSize = kind === 'ship' ? 1 : Math.max(1, Math.min(catalogEntry.lotSize || 6, limitedRoom));
    const paidCostBase = ukOffmapOrderCost(kind, catalogEntry, lotSize);
    const paidCost = riverDeployBaseId && riverQuote
      ? Object.fromEntries(Object.entries(paidCostBase).map(([k, v]) => [k, Math.ceil((v || 0) * riverQuote.costMul)]))
      : paidCostBase;
    const shortage = ukOffmapCostShortage(st, paidCost);
    if (shortage) {
      return { ok: false, reason: `英国本土の東洋配分原資（${shortage.label}）が不足しています（必要${shortage.need}・在庫${shortage.have}）。原資の補充を待つか、より安い兵器を選んでください。` };
    }
    mob.skilled = Math.max(0, (mob.skilled || 0) - labor.skilled);
    mob.manpower = Math.max(0, (mob.manpower || 0) - labor.manpower);
    payUkOffmapCost(st, paidCost);
    // Empire型標準貨物船は新造船のため船腹からは引き出さない。代わりに
    // 発注鉄鋼を商船建造と同じ東洋配分原資から払い、抽象商船生産と
    // 競合させる（完成分を船腹へも加算すると二重計上になるため、
    // 到着時は個別艦としてのみ就役する）。
    if (kind === 'ship' && entry.classKey === 'uk_empire_tp') {
      o.spent.merchantIron = (o.spent.merchantIron || 0) + (paidCost.iron || 0);
    }
    const seq = ++o.seq;
    const itemName = kind === 'ship'
      ? (shipApi?.SHIP_CLASSES?.[entry.classKey]?.name || entry.defaultPrefix || entry.classKey)
      : kind === 'aircraft'
        ? (global.SolomonAircraft?.AIRCRAFT_TYPES?.[entry.airKey]?.name || entry.airKey)
        : (global.SolomonGround?.GROUND_WEAPON_TYPES?.[entry.weaponKey]?.name || entry.weaponKey);
    const job = {
      id: `ukoff_${seq}`, kind,
      ...(kind === 'ship' ? { classKey: entry.classKey,
        // 生涯1隻の固有名艦（レパルス・ウォースパイト等）は接頭辞そのものを艦名にする
        shipName: world.limitedCapOf?.('ship', entry.classKey)?.total === 1
          ? (catalogEntry.defaultPrefix || itemName)
          : `${catalogEntry.defaultPrefix || itemName}${seq}号` } : { itemKey: entryKey }),
      itemName, lotSize, phase: 'building',
      daysLeft: Math.max(10, catalogEntry.buildDays || 60) + (riverDeployBaseId && riverQuote ? riverQuote.extraDays : 0),
      totalDays: Math.max(10, catalogEntry.buildDays || 60) + (riverDeployBaseId && riverQuote ? riverQuote.extraDays : 0),
      ...(riverDeployBaseId ? { riverDeployBaseId, riverDeployMode: riverQuote.mode } : {}),
      tonnage: ukOffmapTonnage(kind, lotSize), attrition: 0, paidCost,
      orderedYear: st.eraYear || 1935, orderedMonth: st.eraMonth || 1
    };
    o.queue.push(job);
    o.totals.orders += 1;
    return { ok: true, job };
  }
  function ukOffmapTransitDays(st, port) {
    const now = ukYm(st);
    const cape = now >= UK_OFFMAP.capeRoute.from[0] * 12 + UK_OFFMAP.capeRoute.from[1]
      && now <= UK_OFFMAP.capeRoute.to[0] * 12 + UK_OFFMAP.capeRoute.to[1];
    return Math.round(UK_OFFMAP.transitDays * (cape ? UK_OFFMAP.capeRoute.mul : 1)
      + (port ? (UK_OFFMAP.farPortExtraDays[port.id] || 0) : 0));
  }
  function arriveUkOffmapJob(st, job, port, logs) {
    const o = ensureUkOffmap(st);
    if (!ukOffmapJobCatalogValid(job)) return false;
    // 台帳commitは納入物が保有に入る前に行う（種付けとの二重計上防止）。
    // 竣工時上限: 異常キューで上限超過分は切り捨てる（自ジョブ分を除いて判定）。
    const worldCap = getWorld();
    let deliverLot = job.kind === 'ship' ? 1 : Math.max(0, Math.floor(job.lotSize || 0));
    const capKey = job.kind === 'ship' ? job.classKey : job.itemKey;
    if (worldCap.limitedCapOf?.(job.kind, capKey)) {
      deliverLot = Math.max(0, Math.min(deliverLot,
        worldCap.limitedCapRoom(st, 'UK', job.kind, capKey) + deliverLot));
      if (deliverLot <= 0) return true; // 上限到達のため到着分は編入しない（ジョブは消化）
      job.lotSize = deliverLot;
    }
    if (job.kind === 'ship' && (!global.SolomonShips || !port)) return false; // 台帳commit前に到着可否を確認（再試行で台帳が増えない）
    if (job.kind !== 'ship' && !global.SolomonStrategicStockpile?.getFactionStockpile?.(st, 'UK')) return false;
    worldCap.commitLimitedCap?.(st, 'UK', job.kind, capKey, deliverLot);
    if (job.kind === 'ship') {
      const shipApi = global.SolomonShips, logi = getLogi();
      const sc = shipApi.SHIP_CLASSES[job.classKey], isSub = sc?.role === 'SS';
      const newShip = shipApi.ensureShipState({ name: job.shipName || job.itemName, classKey: job.classKey, mods: [], airUnits: job.historicalRedeploy === 'eagle' ? { uk_osprey: 9 } : {} });
      const maxShips = logi.getEraMaxShips ? logi.getEraMaxShips(st.eraYear || 1935, isSub, st.factions?.UK) : 10;
      const isTransportShip = global.SolomonConstants.TRANSPORT_SHIP_ROLES.includes(sc?.role);
      const host = isTransportShip ? null : (st.fleets || []).find((f) => f.owner === 'UK' && f.dockedBaseId === port.id
        && (isSub ? f.type === 'SS' : f.type !== 'SS' && f.type !== 'TP')
        && (f.ships || []).filter((sh) => !sh.sunk).length < maxShips
        && (f.ships || []).filter((sh) => !sh.sunk)
          .every((sh) => Boolean(shipApi.SHIP_CLASSES[sh.classKey]?.riverine) === Boolean(sc?.riverine)));
      if (host) host.ships.push(newShip);
      else {
        st.fleets.push(logi.cloneFleetDef({
          id: `uk_offmap_${job.id}`, name: `${newShip.name}隊`, short: newShip.name, owner: 'UK',
          type: isSub ? 'SS' : (isTransportShip ? 'TP' : (sc?.role || 'DD')), formation: 'double_column', lat: port.lat, lon: port.lon,
          strategicZoneId: port.zoneId || 'zone_indian_ocean', dockedBaseId: port.id, speedMode: 'cruise',
          radioSilence: true, fuel: 1200, maxFuel: 1200, baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
        }, maxShips));
      }
      o.totals.ships += 1;
    } else {
      const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(st, 'UK');
      if (!pool) return false;
      const bucket = job.kind === 'aircraft' ? pool.aircraft : pool.weapons;
      bucket[job.itemKey] = (bucket[job.itemKey] || 0) + job.lotSize;
      o.totals[job.kind === 'aircraft' ? 'aircraft' : 'ground'] += job.lotSize;
    }
    o.lastArrival = { year: st.eraYear || 1935, month: st.eraMonth || 1, portId: port?.id || null, itemName: job.itemName };
    const playerSide = st.playerSide || 'JP';
    if (logs && playerSide === 'UK') { // 敵の補充到着は索敵なしでは分からないため表示しない
      logs.push(`【英国東洋補充】本土から「${job.itemName}」${job.kind === 'ship' ? 'が回航' : `${job.lotSize}が輸送`}され、${port?.short || '東洋'}へ到着しました。`);
    }
    return true;
  }
  // ターン処理（processStrategicTurn から毎ターン）: 建造→輸送→到着。
  function processUkOffmap(st, logs = [], days = 3) {
    const o = ensureUkOffmap(st);
    if (!o) return o;
    replenishUkOffmapStock(st); // 原資補充はキューが空でも毎ターン進む
    processHistoricalRedeployments(st, logs, days);
    if (!o.queue.length) return o;
    const era = ukOffmapEra(st);
    const shipInfo = ukOffmapShipping(st);
    const arrivalInfo = ukOffmapArrivalInfo(st);
    let capacityLeft = shipInfo.capacity;
    const remaining = [];
    // 輸送中を先に進め（船腹容量は到着順＝キュー順で占有）、次に建造を進める。
    const ordered = [...o.queue.filter((j) => j.phase === 'transit'), ...o.queue.filter((j) => j.phase !== 'transit')];
    ordered.forEach((job) => {
      if (job.phase === 'building') {
        const rate = era.alloc * (job.kind === 'ship' ? UK_OFFMAP.shipProgressMul : 1);
        job.daysLeft = Math.max(0, job.daysLeft - days * rate);
        if (job.daysLeft <= 0) {
          job.phase = 'transit';
          job.transitTotalDays = ukOffmapTransitDays(st, arrivalInfo.port); // 到着港は先頭で1回だけ求める（軽量化2026-12-29）
          job.daysLeft = job.transitTotalDays;
        }
        remaining.push(job);
        return;
      }
      // 輸送: 同時輸送容量を占有して進む。ロット全体が容量を超えても永久停止
      // しないよう、容量不足分は部分輸送として進捗を按分する（船腹ゼロのみ停止）。
      job.waitingPort = false;
      if (shipInfo.factor > 0 && capacityLeft > 0) {
        // 分割輸送の抽象化。船腹係数と二重罰にならないよう按分は平方根で緩める。
        const share = Math.sqrt(Math.min(1, capacityLeft / Math.max(1, job.tonnage)));
        capacityLeft -= Math.min(job.tonnage, capacityLeft);
        job.waitingShipping = share < 1;
        job.daysLeft = Math.max(0, job.daysLeft - days * shipInfo.factor * share * arrivalInfo.factor);
        // 通商破壊が深刻な時期は貨物ロットが減衰する（艦艇は遅延のみ）。
        if (job.kind !== 'ship' && shipInfo.factor < 0.45) {
          job.attrition += (0.45 - shipInfo.factor) * job.lotSize * 0.008 * share;
          while (job.attrition >= 1 && job.lotSize > 1) {
            job.attrition -= 1; job.lotSize -= 1; o.totals.lostInTransit += 1;
          }
          job.tonnage = ukOffmapTonnage(job.kind, job.lotSize);
        }
      } else {
        job.waitingShipping = true;
      }
      if (job.daysLeft <= 0) {
        let port = arrivalInfo.port; // 到着で増えるのは停泊艦・備蓄のみで到達率入力は変わらない（軽量化2026-12-29）
        // 河川艦艇の現地組立配備: 指定先が無効なら最寄りの自軍・同盟
        // 河川港／組立港へ振替え、無ければ沖合待機（消滅しない）。
        if (job.kind === 'ship' && (job.riverDeployBaseId || job.riverDeployMissing)) {
          port = getLogi().resolveRiverDeployBase?.(st, 'UK', job.classKey,
            job.riverDeployBaseId || null, port) || null;
        }
        if (port && arriveUkOffmapJob(st, job, port, logs)) return; // 到着済みはキューから外す
        job.waitingPort = true; // 到着港を全て失えば沖合待機（消滅しない）
      }
      remaining.push(job);
    });
    // 元の発注順へ戻す（表示・容量占有の安定化）
    const order = new Map(o.queue.map((j, i) => [j.id, i]));
    o.queue = remaining.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return o;
  }
  function ukOffmapSummary(st) {
    const o = ensureUkOffmap(st), era = ukOffmapEra(st), shipInfo = ukOffmapShipping(st);
    const arrivalInfo = ukOffmapArrivalInfo(st);
    const port = arrivalInfo.port;
    // ETAは実進捗と同じ係数で見積もる。輸送中ジョブはキュー順の
    // 船腹容量配分（processUkOffmapと同じ按分）で share を決め、
    // 建造中ジョブの輸送区間にも船腹・到着係数を掛ける。
    // 船腹ゼロ・到着港なし・港待ちでは到着目安を出さない（2026-12-24監査）。
    const transitShare = new Map();
    {
      let capacityLeft = shipInfo.capacity;
      (o?.queue || []).filter((j) => j.phase === 'transit').forEach((j) => {
        const share = capacityLeft > 0
          ? Math.sqrt(Math.min(1, capacityLeft / Math.max(1, j.tonnage))) : 0;
        transitShare.set(j.id, share);
        capacityLeft -= Math.min(j.tonnage || 0, capacityLeft);
      });
    }
    const etaDays = (j) => {
      if (shipInfo.factor <= 0 || shipInfo.capacity <= 0 || !port || j.waitingPort) return null;
      if (j.phase === 'transit') {
        const share = transitShare.get(j.id) || 0;
        if (share <= 0) return null;
        return Math.ceil(j.daysLeft / (shipInfo.factor * share * arrivalInfo.factor));
      }
      const share = Math.sqrt(Math.min(1, shipInfo.capacity / Math.max(1, j.tonnage)));
      return Math.ceil(j.daysLeft / Math.max(0.05, era.alloc * (j.kind === 'ship' ? UK_OFFMAP.shipProgressMul : 1)))
        + Math.ceil(ukOffmapTransitDays(st, port) / (shipInfo.factor * share * arrivalInfo.factor));
    };
    const yearNow = st?.eraYear || 1935;
    const replaceAge = global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5;
    const isObsoleteUkKey = (k) => ((global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]?.build?.minYear || 1935) <= yearNow - replaceAge);
    const obsoleteAircraft = (st?.bases || [])
      .reduce((a, b) => a + (b.owner === 'UK' ? Object.entries(b.airUnits || {}).reduce((x, [k, n]) =>
        x + (isObsoleteUkKey(k) ? Math.max(0, n || 0) : 0), 0) : 0)
        + (b.airRepairQueue || []).reduce((x, e) => x + ((e.owner || b.owner) === 'UK' && isObsoleteUkKey(e.key) ? Math.max(0, e.count || 0) : 0), 0), 0)
      + (st?.fleets || [])
        .reduce((a, f) => a + (f.ships || []).filter((sh) => !sh.sunk).reduce((x, sh) =>
          x + (f.owner === 'UK' ? Object.entries(sh.airUnits || {}).reduce((y, [k, n]) => y + (isObsoleteUkKey(k) ? Math.max(0, n || 0) : 0), 0) : 0)
          + (sh.airRepairQueue || []).reduce((y, e) => y + ((e.owner || f.owner) === 'UK' && isObsoleteUkKey(e.key) ? Math.max(0, e.count || 0) : 0), 0), 0), 0); // 基地・艦上とも修理中の旧式機を置換需要に数える（他所有機は所有者へ）
    return {
      eraLabel: era.label, alloc: era.alloc, emergencyAirSlot: Boolean(era.emergencyAirSlot),
      obsoleteAircraft,
      slots: { ship: [ukOffmapBuildingCount(st, 'ship'), era.shipSlots],
        aircraft: [ukOffmapBuildingCount(st, 'aircraft'), era.airSlots],
        ground: [ukOffmapBuildingCount(st, 'ground'), era.heavySlots] },
      queue: (o?.queue || []).map((j) => ({ ...j, etaDays: etaDays(j) })),
      arrivalPort: port ? { id: port.id, short: port.short } : null,
      // 到着港の封鎖具合。正確な接近率は英国担当時だけ画面に出し、他国は帯のみ。
      arrivalApproach: {
        rate: arrivalInfo.approachRate, factor: arrivalInfo.factor,
        band: !port ? '到着港なし'
          : arrivalInfo.factor >= 0.97 ? '通常' : arrivalInfo.factor >= 0.85 ? 'やや細っている' : '大きく細っている'
      },
      shipping: shipInfo, totals: { ...(o?.totals || {}) }, lastArrival: o?.lastArrival || null,
      // 東洋配分原資: 正確な在庫は英国担当時だけ画面に出し、他国からは帯表示に留める。
      resourceStock: Object.fromEntries(UK_OFFMAP.resourceKeys.map((k) => [k, Math.floor(o?.stock?.[k] || 0)])),
      resourceCap: { ...UK_OFFMAP.stockCap },
      resourceLabels: { ...UK_OFFMAP.resourceLabels },
      resourceBand: Object.fromEntries(UK_OFFMAP.resourceKeys.map((k) => {
        const ratio = (o?.stock?.[k] || 0) / Math.max(1, UK_OFFMAP.stockCap[k]);
        return [k, ratio > 0.5 ? '潤沢' : ratio > 0.2 ? '通常' : ratio > 0.02 ? '逼迫' : '枯渇'];
      })),
      supplyRates: Object.fromEntries(Object.entries(ukOffmapSupplyRates(st).rates)
        .map(([k, v]) => [k, Math.round(v * 10) / 10])),
      resourceSpent: { ...(o?.spent || {}) }
    };
  }
  const isUkLocalShipRole = (role) => UK_OFFMAP.localShipRoles.includes(role);
  const isUkLocalShipClass = (classKey) => isUkLocalShipRole(global.SolomonShips?.SHIP_CLASSES?.[classKey]?.role)
    && !UK_OFFMAP.localShipClassExceptions.includes(classKey);
  const isUkHeavyGroundCategory = (cat) => UK_OFFMAP.heavyGroundCategories.includes(cat);

  // === 米国緊急造船・大西洋岸オフマップ商船枠（2026-12-17） ===
  // 英国オフマップ化と同じ型: 地図外の船台枠（年代・総動員条件で増減）→建造→
  // パナマ運河経由の回航→太平洋側到着港→船腹へ編入。無原資生成にせず、発注時に
  // 鉄鋼（米国の輸出枠在庫＝本土製鉄の抽象から引き輸出余力と競合）・セメント・重油
  // （米国拠点在庫から最低在庫を残して引き落とし）と熟練工を消費し、工期は鉄鋼配分
  // （商船）等の生産係数に連動する。定数は歴史システム側の US_EMERGENCY_SHIPBUILDING
  // に集約し、根拠は docs/us-emergency-shipbuilding-2026-12-17.md。
  function ensureUsEmergency(st) {
    if (!st || typeof st!== 'object') return null;
    if (!st.usEmergencyShipbuilding || typeof st.usEmergencyShipbuilding!== 'object') st.usEmergencyShipbuilding = {};
    const o = st.usEmergencyShipbuilding;
    if (!Array.isArray(o.queue)) o.queue = [];
    // 異常セーブ正規化: 未知種別・異常トン数の混入で船腹が膨らまないようにする。
    o.queue = o.queue.filter((j) => j && ['merchantCargo', 'merchantTanker'].includes(j.kind)
      && Number.isFinite(j.tonnage) && j.tonnage > 0);
    const seenIds = new Set();
    o.queue.forEach((j) => {
        j.phase = j.phase === 'transit'? 'transit': 'building';
        j.tonnage = Math.min(120000, Math.max(1000, Math.round(j.tonnage)));
        j.daysLeft = Number.isFinite(j.daysLeft)? Math.min(3650, Math.max(0, j.daysLeft)): 0;
        j.totalDays = Number.isFinite(j.totalDays)? Math.min(3650, Math.max(1, j.totalDays)): Math.max(1, j.daysLeft);
        j.waitingPort = Boolean(j.waitingPort);
        // 回航損耗の記録を正規化（arrivalTonnage が実際に船腹へ入る量）
        j.transitAttritionApplied = Boolean(j.transitAttritionApplied);
        if (Number.isFinite(j.arrivalTonnage)) {
          j.arrivalTonnage = Math.min(j.tonnage, Math.max(0, Math.round(j.arrivalTonnage)));
          j.transitLossTonnage = j.tonnage - j.arrivalTonnage;
        } else if (j.transitAttritionApplied) {
          j.transitLossTonnage = Math.min(j.tonnage, Math.max(0, Math.round(j.transitLossTonnage || 0)));
          j.arrivalTonnage = j.tonnage - j.transitLossTonnage;
        }
        if (!j.id || seenIds.has(j.id)) j.id = `usemg_fix_${seenIds.size + 1}_${j.kind}`;
        seenIds.add(j.id);
      });
    if (!o.totals || typeof o.totals!== 'object') o.totals = {};
    ['cargo', 'tanker', 'orders', 'arrived', 'lostInTransit'].forEach((k) => {
        o.totals[k] = Number.isFinite(o.totals[k])? Math.max(0, o.totals[k]): 0;
      });
    o.seq = Number.isFinite(o.seq)? Math.max(0, Math.round(o.seq)): 0;
    o.queue.forEach((j) => {
        const m = /(\d+)$/.exec(String(j.id || ''));
        if (m) o.seq = Math.max(o.seq, Number(m[1]));
      });
    return o;
  }
  function usEmergencyArrivalPort(st) {
    const ports = global.SolomonHistorical?.US_EMERGENCY_SHIPBUILDING?.arrivalPorts
    || ['san_francisco', 'san_diego', 'seattle', 'pearl_harbor'];
    for (const id of ports) {
      const b = (st?.bases || []).find((x) => x.id === id);
      if (b && b.owner === 'US' && b.isPort!== false && (b.portLv || 0) >= 2
        &&!global.SolomonHistorical?.hostilePresentAt?.(st, b, 'US')) return b;
    }
    return null;
  }
  function usEmergencyBuildingCount(st) {
    return (ensureUsEmergency(st)?.queue || []).filter((j) => j.phase === 'building').length;
  }
  // 沖合待機（到着港なし・編入枠待ちで回航完了後に滞留している）トン数
  function usEmergencyWaitingTonnage(st) {
    return (ensureUsEmergency(st)?.queue || [])
      .filter((j) => j.phase === 'transit' && (j.waitingPort || (j.daysLeft || 0) <= 0))
      .reduce((a, j) => a + (j.arrivalTonnage ?? j.tonnage), 0);
  }
  // 回航損耗を出航時に一度だけ確定する（損耗分は船腹に入らない）。
  function applyUsEmergencyTransitAttrition(st, job) {
    if (job.transitAttritionApplied) return job;
    const table = global.SolomonHistorical?.US_EMERGENCY_SHIPBUILDING?.transitAttritionByYear
      || [[1942, 0.03], [1943, 0.015], [1944, 0.008]];
    const year = st?.eraYear || 1935;
    let rate = 0;
    table.forEach(([y, r]) => { if (year >= y) rate = r; });
    job.transitLossTonnage = Math.round(job.tonnage * rate);
    job.arrivalTonnage = Math.max(0, job.tonnage - job.transitLossTonnage);
    job.transitAttritionRate = rate;
    job.transitAttritionApplied = true;
    return job;
  }
  // 発注API自体で検証する（AI経路の絞り込みに依存しない）。将来の米国担当でも同じ因果。
  function startUsEmergencyMerchantJob(st, kind) {
    const hist = global.SolomonHistorical;
    const o = ensureUsEmergency(st);
    if (!o ||!hist?.abstractProductionSpec || !['merchantCargo', 'merchantTanker'].includes(kind)) {
      return { ok: false, reason: '建造する船の種類を選んでください。'};
    }
    const era = hist.usEmergencyEra(st);
    if (era.ways <= 0) return { ok: false, reason: '緊急造船計画はまだ始動していません（1941年〜）。'};
    // 到着港が無い間は新規発注を止める（回航先のない竣工船を積み上げない）。
    if (!usEmergencyArrivalPort(st)) {
      return { ok: false, reason: '太平洋側の到着港を確保できていないため、緊急造船の新規発注を停止しています。'};
    }
    const waitingCap = hist.US_EMERGENCY_SHIPBUILDING?.waitingPortCapTonnage ?? 3000000;
    if (usEmergencyWaitingTonnage(st) >= waitingCap) {
      return { ok: false, reason: `沖合待機中の商船が上限（${Math.round(waitingCap / 10000)}万トン）に達しているため、新規発注を停止しています。`};
    }
    if (usEmergencyBuildingCount(st) >= era.ways) {
      return { ok: false, reason: `大西洋岸の緊急造船船台（${era.ways}枠）が満杯です。`};
    }
    const spec = hist.abstractProductionSpec(st, 'US', kind);
    if (!spec) return { ok: false, reason: 'この陣営には商船建造の基盤がありません。'};
    if (spec.current + spec.queued + spec.lotSize > spec.cap) {
      return { ok: false, reason: `${spec.label}は上限（${Math.round(spec.cap / 10000)}万トン）に達するため、これ以上発注できません。`};
    }
    hist.ensureHistoricalSystems?.(st);
    const mob = st.historical?.mobilization?.US;
    if (!mob || (mob.skilled || 0) < spec.skilled) {
      return { ok: false, reason: `造船熟練工が不足しています（必要${spec.skilled}名・現在${Math.round(mob?.skilled || 0)}名）。`};
    }
    // 鉄鋼等の原資: 東部製鉄は地図外のため、鉄鋼は米国の輸出枠在庫（本土製鉄の抽象、
    // OFFMAP_SHARE 込みで毎ターン補充される）から引き、輸出余力と競合させる。
    // 西海岸拠点の鉄鋼在庫は弾薬工場・軍艦建造で常時干上がっており、そこから引くと
    // 緊急造船が実経路で一切起きない（2026-12-17長期進行で実測）。セメント・重油は
    // 米国拠点全体の在庫から最低在庫を残して引く。
    const reserve = hist.US_EMERGENCY_SHIPBUILDING.resourceReserve;
    const usBases = (st.bases || []).filter((b) => b.owner === 'US');
    // 鉄鋼は鉄輸出枠在庫に加え屑鉄輸出枠在庫（製鉄原料）からも引く。
    const tradePools = global.SolomonStrategicTrade?.ensureTradePools?.(st)?.US;
    const ironPool = tradePools?.iron, scrapPool = tradePools?.scrapIron;
    // 屑鉄代替は屑鉄2＝鉄鋼1の換算（屑鉄プールの在庫をそのまま鉄鋼1として数えない）。
    const scrapPerSteel = hist.US_EMERGENCY_SHIPBUILDING?.scrapPerSteel ?? 2;
    const steelAvail = (ironPool?.stock || 0) + Math.floor((scrapPool?.stock || 0) / scrapPerSteel);
    if (!ironPool || steelAvail < spec.cost.iron) {
      return { ok: false, reason: `米国の鉄鋼が不足しています（必要${spec.cost.iron}・調達可能${Math.floor(steelAvail)}）。` };
    }
    for (const key of ['cement', 'heavyOil']) {
      const avail = usBases.reduce((a, b) => a + Math.max(0, (b[key] || 0) - (reserve[key] || 0)), 0);
      if (avail < spec.cost[key]) {
        return { ok: false, reason: `米国の建造資材が不足しています（${getLogi().getResourceLabel?.(key) || key} 必要${spec.cost[key]}・調達可能${Math.floor(avail)}）。`};
      }
    }
    const labor = hist.consumeManpower?.(st, 'US', { skilled: spec.skilled});
    if (labor &&!labor.ok) return { ok: false, reason: `造船熟練工不足（${labor.reason}）`};
    const fromIron = Math.min(ironPool.stock || 0, spec.cost.iron);
    const steelFromScrap = spec.cost.iron - fromIron;
    const fromScrap = Math.ceil(steelFromScrap * scrapPerSteel); // 実際に引く屑鉄量
    ironPool.stock = Math.max(0, (ironPool.stock || 0) - fromIron);
    if (scrapPool) scrapPool.stock = Math.max(0, (scrapPool.stock || 0) - fromScrap);
    for (const key of ['cement', 'heavyOil']) {
      let need = spec.cost[key];
      usBases.slice().sort((a, b) => (b[key] || 0) - (a[key] || 0)).forEach((b) => {
          if (need <= 0) return;
          const take = Math.min(need, Math.max(0, (b[key] || 0) - (reserve[key] || 0)));
          b[key] -= take; need -= take;
        });
    }
    const days = Math.max(30, Math.round(spec.days
        / (hist.productionMultiplier?.(st, 'US', 'merchant') || 1)));
    const seq = ++o.seq;
    const job = {
      id: `usemg_${seq}`, kind, tonnage: spec.lotSize, phase: 'building',
      daysLeft: days, totalDays: days, paidCost: {...spec.cost}, paidSkilled: spec.skilled,
      // 支払い内訳: 取消返還（strategic-economy側）が支払い元プールへ戻せるよう記録する。
      // ironPool=鉄輸出枠在庫から引いた鉄鋼量、scrapPool=屑鉄輸出枠在庫から引いた屑鉄量
      // （鉄鋼換算は steelFromScrap、換算率は scrapPerSteel）。
      paidIronBreakdown: { ironPool: fromIron, scrapPool: fromScrap, steelFromScrap, scrapPerSteel },
      paidFromIronPool: fromIron, paidFromScrapPool: fromScrap,
      orderedYear: st.eraYear || 1935, orderedMonth: st.eraMonth || 1
    };
    o.queue.push(job);
    o.totals.orders += 1;
    return { ok: true, job, spec};
  }
  // ターン処理（processStrategicTurn から毎ターン）: 建造→回航→到着。
  function processUsEmergencyShipbuilding(st, logs = [], days = 3) {
    const o = ensureUsEmergency(st);
    if (!o || !o.queue.length) return o;
    const hist = global.SolomonHistorical;
    const conf = hist?.US_EMERGENCY_SHIPBUILDING || {};
    const transitDays = conf.transitDays ?? 30;
    const waitingCap = conf.waitingPortCapTonnage ?? 3000000;
    const arrivalCap = conf.arrivalCapPerTurn ?? 900000;
    let arrivalBudget = arrivalCap; // 1ターンあたりの到着編入上限（残りは翌ターンへ分散）
    let arrivalDeferred = false; // 先行ジョブが枠待ちなら後続も順番待ち（追い越し防止）
    let waitingTonnage = usEmergencyWaitingTonnage(st);
    const remaining = [];
    o.queue.forEach((job) => {
      if (job.phase === 'building') {
        job.daysLeft = Math.max(0, job.daysLeft - days);
        if (job.daysLeft <= 0) {
          // 沖合待機が上限に達している間は竣工船を船台側で止め、待機トン数を膨らませない。
          if (waitingTonnage >= waitingCap) { job.waitingPort = true; remaining.push(job); return; }
          job.phase = 'transit'; job.daysLeft = transitDays; job.transitTotalDays = transitDays;
          job.waitingPort = false;
          applyUsEmergencyTransitAttrition(st, job); // 出航年の損耗率で確定
        }
        remaining.push(job);
        return;
      }
      applyUsEmergencyTransitAttrition(st, job); // 旧セーブの回航中ジョブにも一度だけ適用
      job.daysLeft = Math.max(0, job.daysLeft - days);
      job.waitingPort = false;
      if (job.daysLeft <= 0) {
        const port = usEmergencyArrivalPort(st);
        const arrivalTonnage = job.arrivalTonnage ?? job.tonnage;
        if (!port) { job.waitingPort = true; remaining.push(job); return; } // 到着港を全て失えば沖合待機（消滅しない）
        if (arrivalDeferred || arrivalTonnage > arrivalBudget) {
          job.waitingPort = true; arrivalDeferred = true; remaining.push(job); return;
        }
        arrivalBudget -= arrivalTonnage;
        waitingTonnage = Math.max(0, waitingTonnage - arrivalTonnage);
        hist?.ensureHistoricalSystems?.(st);
        const ship = st.historical?.shipping?.US;
        const key = job.kind === 'merchantCargo' ? 'cargo' : 'tanker';
        const cap = hist?.abstractProductionCap?.('US', job.kind, st) || Infinity;
        const before = ship?.[key] || 0;
        // 条件で上限が下がっても既存船腹を消さない（西海岸竣工と同じ扱い）
        if (ship) ship[key] = Math.max(before,
          Math.min(Math.max(cap, before), before + arrivalTonnage));
        const actualIncrease = Math.max(0, (ship?.[key] || 0) - before);
        // 累計は上限切り捨て後の実増加分だけ計上する（損耗・切り捨て分は数えない）。
        o.totals[key] += actualIncrease;
        o.totals.arrived += 1;
        o.totals.lostInTransit = (o.totals.lostInTransit || 0) + (job.transitLossTonnage || 0);
        o.lastArrival = { year: st.eraYear || 1935, month: st.eraMonth || 1, portId: port.id,
          kind: job.kind, tonnage: actualIncrease, grossTonnage: job.tonnage,
          transitLossTonnage: job.transitLossTonnage || 0 };
        if ((st.playerSide || 'JP') === 'US') {
          logs.push(`大西洋岸で建造された${job.kind === 'merchantCargo' ? '商船' : 'タンカー'}${Math.round(actualIncrease / 10000 * 10) / 10}万トンが${port.short}へ回航し、船腹へ編入されました（現在${Math.round((ship?.[key] || 0) / 10000)}万トン）。`);
        }
        return;
      }
      remaining.push(job);
    });
    o.queue = remaining;
    return o;
  }
  function usEmergencySummary(st) {
    const hist = global.SolomonHistorical;
    if (!hist?.usEmergencyEra) return null;
    const o = ensureUsEmergency(st), era = hist.usEmergencyEra(st);
    if (era.ways <= 0 &&!(o?.queue || []).length) return null;
    const port = usEmergencyArrivalPort(st);
    return {
      eraLabel: era.label, ways: era.ways, totalWar: era.totalWar,
      building: (o.queue || []).filter((j) => j.phase === 'building').length,
      transit: (o.queue || []).filter((j) => j.phase === 'transit').length,
      transitTonnage: (o.queue || []).filter((j) => j.phase === 'transit').reduce((a, j) => a + j.tonnage, 0),
      arrivalPort: port? { id: port.id, short: port.short}: null,
      waitingTonnage: usEmergencyWaitingTonnage(st),
      totals: {...(o.totals || {})}, lastArrival: o.lastArrival || null
    };
  }

  // 1. AIの産業施設建設・大鉱床試掘


  // === 経済・調達残提案（2026-12-24）: 英国船腹移管・独伊商船・再派遣保証 ===
  function shipExistsAnywhere(st, owner, classKey) {
    const inFleets = (st.fleets || []).some((f) => f.owner === owner
      && (f.ships || []).some((sh) => !sh.sunk && sh.classKey === classKey));
    const inBuild = (st.buildQueue || []).some((q) => q.owner === owner && q.classKey === classKey);
    const inUk = owner === 'UK' && (ensureUkOffmap(st)?.queue || []).some((j) => j.classKey === classKey);
    const sunk = (st.sunkShipRecords || []).some((r) => r?.owner === owner && r?.ship?.classKey === classKey);
    return inFleets || inBuild || inUk || sunk;
  }
  function ensureRedeployments(st) {
    if (!st.historicalRedeployments || typeof st.historicalRedeployments !== 'object') st.historicalRedeployments = {};
    const r = st.historicalRedeployments;
    ['eagle', 'bearn'].forEach((k) => {
      if (!r[k] || typeof r[k] !== 'object') r[k] = {};
      r[k].status = ['pending', 'queued', 'waiting', 'done'].includes(r[k].status) ? r[k].status : 'pending';
      r[k].daysLeft = Number.isFinite(r[k].daysLeft) ? Math.max(0, Math.min(3650, r[k].daysLeft)) : 0;
    });
    return r;
  }
  function processHistoricalRedeployments(st, logs = [], days = 3) {
    const hist = global.SolomonHistorical;
    hist?.ensureHistoricalSystems?.(st);
    const r = ensureRedeployments(st);
    const ym = ukYm(st);
    // イーグル: 1937年再派遣を予約し、本土枠の通常発注・船腹容量に食われないよう
    // 専用タイマーで改装・回航（90日・費用35%）する。原資不足時は予約保持。
    if (ym >= 1937 * 12 + 1 && r.eagle.status === 'pending') {
      if (shipExistsAnywhere(st, 'UK', 'uk_eagle_cv')) r.eagle.status = 'done';
      else {
        const cost = { iron: 147, aluminum: 0, ammo: 0, machineTools: 6 };
        const mob = st.historical?.mobilization?.UK;
        if (mob && (mob.skilled || 0) >= 900 && !ukOffmapCostShortage(st, cost)) {
          mob.skilled -= 900;
          payUkOffmapCost(st, cost);
          r.eagle.status = 'waiting';
          r.eagle.daysLeft = 90;
        }
      }
    }
    if (r.eagle.status === 'queued'
      && !(ensureUkOffmap(st)?.queue || []).some((j) => j.historicalRedeploy === 'eagle')) {
      r.eagle.status = 'done';
    }
    if (r.eagle.status === 'waiting') {
      r.eagle.daysLeft = Math.max(0, r.eagle.daysLeft - days);
      if (r.eagle.daysLeft <= 0) {
        if (shipExistsAnywhere(st, 'UK', 'uk_eagle_cv')) { r.eagle.status = 'done'; return r; }
        const port = ['singapore', 'hong_kong', 'trincomalee', 'colombo', 'bombay', 'karachi', 'calcutta', 'madras']
          .map((id) => (st.bases || []).find((b) => b.id === id))
          .find((b) => b && (b.owner === 'UK' || b.accessOwner === 'UK' || hist?.isAlliedPair?.('UK', b.owner, st))
            && b.isPort !== false && (b.portLv || 0) >= 2 && !b.groundBattle?.active
            && !hist?.hostilePresentAt?.(st, b, 'UK'));
        if (port && global.SolomonShips && getLogi().cloneFleetDef) {
          const newShip = global.SolomonShips.ensureShipState({
            name: 'イーグル', classKey: 'uk_eagle_cv', mods: [], airUnits: { uk_osprey: 9 } });
          st.fleets.push(getLogi().cloneFleetDef({
            id: 'uk_eagle_redeploy', name: 'イーグル隊', short: 'イーグル', owner: 'UK',
            type: 'CV', formation: 'double_column', lat: port.lat, lon: port.lon,
            strategicZoneId: port.zoneId || 'zone_malacca', dockedBaseId: port.id,
            speedMode: 'cruise', radioSilence: true, fuel: 1200, maxFuel: 1200,
            baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
          }, 10));
          getWorld().commitLimitedCap?.(st, 'UK', 'ship', 'uk_eagle_cv', 1);
          r.eagle.status = 'done';
          if ((st.playerSide || 'JP') === 'UK') logs.push(`【再派遣】航空母艦イーグルが${port.short}へ到着しました。`);
        }
      }
    }
    // ベアルン: 1945年7月予約、約90日後に仏印の友好港へ到着。敵港へは出さない。
    if (ym >= 1945 * 12 + 7 && r.bearn.status === 'pending') {
      if (shipExistsAnywhere(st, 'FR', 'bearn_cv')) r.bearn.status = 'done';
      else { r.bearn.status = 'waiting'; r.bearn.daysLeft = 90; }
    }
    if (r.bearn.status === 'waiting') {
      r.bearn.daysLeft = Math.max(0, r.bearn.daysLeft - days);
      if (r.bearn.daysLeft <= 0 && ym <= 1947 * 12 + 12
        && !hist?.isWarPair?.('FR', 'JP', st)) {
        if (shipExistsAnywhere(st, 'FR', 'bearn_cv')) { r.bearn.status = 'done'; return r; }
        const port = ['saigon', 'haiphong', 'cam_ranh', 'da_nang']
          .map((id) => (st.bases || []).find((b) => b.id === id))
          .find((b) => b && (b.owner === 'FR' || b.accessOwner === 'FR' || hist?.isAlliedPair?.('FR', b.owner, st))
            && b.isPort !== false && (b.portLv || 0) >= 2 && !b.groundBattle?.active
            && !hist?.hostilePresentAt?.(st, b, 'FR'));
        if (port && global.SolomonShips && getLogi().cloneFleetDef) {
          const shipApi = global.SolomonShips;
          const newShip = shipApi.ensureShipState({ name: 'ベアルン', classKey: 'bearn_cv', mods: [], airUnits: {} });
          st.fleets.push(getLogi().cloneFleetDef({
            id: 'fr_bearn_redeploy', name: 'ベアルン隊', short: 'ベアルン', owner: 'FR',
            type: 'TP', formation: 'double_column', lat: port.lat, lon: port.lon,
            strategicZoneId: port.zoneId || 'zone_south_china_sea', dockedBaseId: port.id,
            speedMode: 'cruise', radioSilence: true, fuel: 1200, maxFuel: 1200,
            baseFuelPerHour: 10, maxFuelMultiplier: 1.8, ships: [newShip]
          }, 10));
          getWorld().commitLimitedCap?.(st, 'FR', 'ship', 'bearn_cv', 1);
          r.bearn.status = 'done';
          if ((st.playerSide || 'JP') === 'FR') logs.push(`【再派遣】航空機輸送艦ベアルンが${port.short}へ到着しました。`);
        }
      }
    }
    return r;
  }

  // 英国船腹移管（2026-12-26 前倒し・総量相殺）:
  // 接収・用船は上限36万→90万トン、蓄積600→1,800/Tへ前倒し増量（+54万）。
  // 相殺はカナダ枠60万→30万（-30万）と英国AI貨物目標0.88→0.86
  // （初期1,400万の2%=28万）で、移管＋AI建造の総量は増やさない。
  // 米国建造144万トンにはOcean型を含む。カナダ枠はFort型中心として
  // 1942年開始。米国建造タンカー枠は型式を断定しない推定枠。
  const UK_TRANSFER = {
    charter: { from: [1939, 9], cap: 900000, perTurn: 1800 },
    usBuilt: { from: [1942, 1], cap: 1440000, perTurn: 6000 },
    canada: { from: [1942, 1], cap: 300000, perTurn: 1500 },
    tanker: { from: [1943, 1], cap: 300000, perTurn: 1000 },
    lot: 30000, transitDays: 45, attrition: 0.02
  };
  function ensureShippingTransfers(st) {
    if (!st.shippingTransfers || typeof st.shippingTransfers !== 'object') st.shippingTransfers = {};
    const t = st.shippingTransfers;
    if (!Array.isArray(t.queue)) t.queue = [];
    t.queue = t.queue.filter((j) => j && ['charter', 'usBuilt', 'canada', 'tanker'].includes(j.source)
      && Number.isFinite(j.tonnage) && j.tonnage > 0).slice(0, 24);
    t.queue.forEach((j) => {
      j.tonnage = Math.min(60000, Math.max(1000, Math.round(j.tonnage)));
      j.daysLeft = Number.isFinite(j.daysLeft) ? Math.max(0, Math.min(3650, j.daysLeft)) : UK_TRANSFER.transitDays;
    });
    // 出典別に台帳＋キューが上限を超える異常キューは切り捨てる
    ['charter', 'usBuilt', 'canada', 'tanker'].forEach((k) => {
      // totals は発送時に加算済みでキュー分を含むため、キュー単体でも上限で切る
      let queuedSum = 0;
      t.queue = t.queue.filter((j) => {
        if (j.source !== k) return true;
        if (queuedSum >= UK_TRANSFER[k].cap) return false;
        j.tonnage = Math.min(j.tonnage, UK_TRANSFER[k].cap - queuedSum);
        queuedSum += j.tonnage;
        return j.tonnage > 0;
      });
    });
    if (!t.credit || typeof t.credit !== 'object') t.credit = {};
    if (!t.totals || typeof t.totals !== 'object') t.totals = {};
    ['charter', 'usBuilt', 'canada', 'tanker'].forEach((k) => {
      t.credit[k] = Number.isFinite(t.credit[k]) ? Math.max(0, Math.min(UK_TRANSFER.lot, t.credit[k])) : 0;
      t.totals[k] = Number.isFinite(t.totals[k]) ? Math.max(0, Math.min(UK_TRANSFER[k].cap, t.totals[k])) : 0;
    });
    t.charterArrived = Number.isFinite(t.charterArrived) ? Math.max(0, Math.min(UK_TRANSFER.charter.cap, t.charterArrived)) : 0;
    t.charterReturned = Number.isFinite(t.charterReturned) ? Math.max(0, Math.min(t.charterArrived, t.charterReturned)) : 0;
    t.lastTurn = Number.isFinite(t.lastTurn) ? Math.max(0, Math.round(t.lastTurn)) : 0;
    return t;
  }
  const UK_TRANSFER_LABEL = { charter: '接収・用船船', usBuilt: '米国建造船（Ocean型・リバティ型等の一部）', canada: 'カナダ建造船（Fort型中心）', tanker: '米国建造タンカー（推定枠）' };
  const fmtTon = (n) => `${Math.round(n).toLocaleString('ja-JP')}トン`;
  function processUkShippingTransfers(st, logs = [], days = 3) {
    if (!Array.isArray(logs)) logs = [];
    const playerSide = st?.playerSide || 'JP';
    const hist = global.SolomonHistorical;
    hist?.ensureHistoricalSystems?.(st);
    const t = ensureShippingTransfers(st);
    const turn = Math.max(0, Math.round(st.currentTurn || 0));
    if (t.lastTurn >= turn && turn > 0) return t;
    t.lastTurn = turn;
    const ym = ukYm(st);
    const shipUK = st.historical?.shipping?.UK, shipUS = st.historical?.shipping?.US;
    if (!shipUK) return t;
    // 到着（回航損耗2%）
    const remaining = [];
    t.queue.forEach((j) => {
      j.daysLeft = Math.max(0, j.daysLeft - days);
      if (j.daysLeft > 0) { remaining.push(j); return; }
      const key = j.source === 'tanker' ? 'tanker' : 'cargo';
      const arrived = Math.round(j.tonnage * (1 - UK_TRANSFER.attrition));
      const cap = hist?.abstractProductionCap?.('UK', key === 'cargo' ? 'merchantCargo' : 'merchantTanker', st) || Infinity;
      const before = shipUK[key] || 0;
      shipUK[key] = Math.max(before, Math.min(Math.max(cap, before), before + arrived));
      const actual = Math.max(0, shipUK[key] - before);
      if (j.source === 'charter') t.charterArrived += actual;
      if (playerSide === 'UK') {
        logs.push(actual > 0
          ? `【船腹移管】${UK_TRANSFER_LABEL[j.source]}${fmtTon(j.tonnage)}が到着し、英国${key === 'tanker' ? 'タンカー' : '貨物'}船腹が実増加${fmtTon(actual)}しました（回航損耗後${fmtTon(arrived)}${actual < arrived ? '。船腹上限で一部は編入されませんでした' : ''}）。`
          : `【船腹移管】${UK_TRANSFER_LABEL[j.source]}${fmtTon(j.tonnage)}が到着しましたが、船腹上限のため英国${key === 'tanker' ? 'タンカー' : '貨物'}船腹の実増加は0トンです（回航損耗後${fmtTon(arrived)}）。`);
      }
    });
    t.queue = remaining;
    const warEuropeNow = hist?.isWarPair?.('UK', 'DE', st) || hist?.isWarPair?.('UK', 'IT', st);
    // 用船返還（1945年9月以降かつ欧州交戦終了後、段階的に）
    if (ym >= 1945 * 12 + 9 && !warEuropeNow && t.charterReturned < t.charterArrived) {
      const back = Math.min(2500, t.charterArrived - t.charterReturned, Math.max(0, (shipUK.cargo || 0) - 5000000));
      const returnedBefore = t.charterReturned;
      shipUK.cargo = Math.max(0, (shipUK.cargo || 0) - back);
      t.charterReturned += back;
      // 用船返還は毎ターンの小口を流さず、累計1万トンの節目を跨いだときだけ知らせる
      if (playerSide === 'UK' && back > 0
        && Math.floor(returnedBefore / 10000) < Math.floor(t.charterReturned / 10000)) {
        logs.push(`【船腹移管】用船船腹の返還が累計${fmtTon(t.charterReturned)}に達しました（今回${fmtTon(back)}）。`);
      }
    }
    const warEurope = warEuropeNow;
    const dispatch = (source) => {
      const def = UK_TRANSFER[source];
      // totals は発送時に加算済み（キュー分を含む）ため二重に数えない
      if (t.totals[source] + UK_TRANSFER.lot > def.cap) return;
      if (t.credit[source] < UK_TRANSFER.lot) return;
      // 米国建造分は米国船腹から同量を差し引く（二重計上防止）
      if ((source === 'usBuilt' || source === 'tanker') && shipUS) {
        const key = source === 'tanker' ? 'tanker' : 'cargo';
        const floor = source === 'tanker' ? 1500000 : 6000000;
        if ((shipUS[key] || 0) - UK_TRANSFER.lot < floor) return;
        shipUS[key] -= UK_TRANSFER.lot;
      }
      if (source === 'canada') {
        // カナダ建造は東洋配分原資の鉄鋼を少量消費する
        if (!ukOffmapMerchantIron(st, 3, true).ok) return;
        ukOffmapMerchantIron(st, 3);
      }
      t.credit[source] -= UK_TRANSFER.lot;
      t.totals[source] += UK_TRANSFER.lot;
      t.queue.push({ source, tonnage: UK_TRANSFER.lot, daysLeft: UK_TRANSFER.transitDays });
      if (playerSide === 'UK') {
        logs.push(`【船腹移管】${UK_TRANSFER_LABEL[source]}${fmtTon(UK_TRANSFER.lot)}が英国へ向けて発送されました（到着まで約${UK_TRANSFER.transitDays}日）。`);
      } else if (playerSide === 'US' && (source === 'usBuilt' || source === 'tanker')) {
        logs.push(`【船腹移管】英国へ移管する${UK_TRANSFER_LABEL[source]}${fmtTon(UK_TRANSFER.lot)}を米国${source === 'tanker' ? 'タンカー' : '貨物'}船腹から差し引きました。`);
      }
    };
    if (warEurope && ym >= 1939 * 12 + 9) {
      t.credit.charter = Math.min(UK_TRANSFER.lot, t.credit.charter + UK_TRANSFER.charter.perTurn);
      dispatch('charter');
    }
    const usEra = hist?.usEmergencyEra?.(st);
    if (warEurope && usEra?.ways > 0 && !hist?.isWarPair?.('UK', 'US', st)) {
      t.credit.usBuilt = Math.min(UK_TRANSFER.lot, t.credit.usBuilt + UK_TRANSFER.usBuilt.perTurn);
      dispatch('usBuilt');
      if (ym >= 1943 * 12 + 1) {
        t.credit.tanker = Math.min(UK_TRANSFER.lot, t.credit.tanker + UK_TRANSFER.tanker.perTurn);
        dispatch('tanker');
      }
    }
    if (warEurope && ym >= UK_TRANSFER.canada.from[0] * 12 + UK_TRANSFER.canada.from[1]) {
      t.credit.canada = Math.min(UK_TRANSFER.lot, t.credit.canada + UK_TRANSFER.canada.perTurn);
      dispatch('canada');
    }
    return t;
  }

  const AXIS_OFFMAP = {
    DE: { lot: 20000, days: 240, target: { cargo: 0.78, tanker: 0.70 } },
    IT: { lot: 15000, days: 270, target: { cargo: 0.82, tanker: 0.75 } }
  };
  function ensureAxisOffmap(st) {
    if (!st.axisOffmapShipping || typeof st.axisOffmapShipping !== 'object') st.axisOffmapShipping = {};
    const o = st.axisOffmapShipping;
    ['DE', 'IT'].forEach((side) => {
      if (!o[side] || typeof o[side] !== 'object') o[side] = {};
      if (!Array.isArray(o[side].queue)) o[side].queue = [];
      o[side].queue = o[side].queue.filter((j) => j && ['cargo', 'tanker'].includes(j.key)
        && Number.isFinite(j.tonnage) && j.tonnage > 0).slice(0, 1); // 同時1ロット
      o[side].queue.forEach((j) => {
        j.tonnage = Math.min(40000, Math.max(1000, Math.round(j.tonnage)));
        j.daysLeft = Number.isFinite(j.daysLeft) ? Math.max(0, Math.min(3650, j.daysLeft)) : AXIS_OFFMAP[side].days;
        // 支払い記録はロット由来の上限へクランプ（異常セーブで返還が膨らまない）
        const lotCap = AXIS_OFFMAP[side].lot;
        j.paidCost = (j.paidCost && typeof j.paidCost === 'object') ? {
          iron: Number.isFinite(j.paidCost.iron)
            ? Math.max(0, Math.min(Math.round(lotCap / 450), j.paidCost.iron)) : 0,
          machineTools: Number.isFinite(j.paidCost.machineTools)
            ? Math.max(0, Math.min(2, j.paidCost.machineTools)) : 0
        } : { iron: 0, machineTools: 0 };
        j.paidSkilled = Number.isFinite(j.paidSkilled)
          ? Math.max(0, Math.min(Math.round(lotCap * 0.02), j.paidSkilled)) : 0;
      });
      o[side].totalBuilt = Number.isFinite(o[side].totalBuilt) ? Math.max(0, o[side].totalBuilt) : 0;
    });
    return o;
  }
  function axisOffmapStopped(st, side) {
    const hist = global.SolomonHistorical, ym = ukYm(st);
    if (side === 'IT') return ym >= 1943 * 12 + 9
      && ['UK', 'US', 'FR'].some((o) => hist?.isWarPair?.('IT', o, st));
    return ym >= 1945 * 12 + 5
      && ['UK', 'US', 'SU'].some((o) => hist?.isWarPair?.('DE', o, st));
  }
  function processAxisOffmapShipping(st, logs = [], days = 3) {
    if (!Array.isArray(logs)) logs = [];
    const playerSide = st?.playerSide || 'JP';
    const axisLabel = { DE: 'ドイツ', IT: 'イタリア' };
    const hist = global.SolomonHistorical;
    hist?.ensureHistoricalSystems?.(st);
    const o = ensureAxisOffmap(st);
    ['DE', 'IT'].forEach((side) => {
      const rec = o[side], ship = st.historical?.shipping?.[side];
      if (!ship) return;
      if (axisOffmapStopped(st, side)) {
        // 休戦・降伏で建造中止: 未完成ロットの支払い済み原資は半分返還する
        rec.queue.forEach((j) => {
          const pools = global.SolomonStrategicTrade?.ensureTradePools?.(st)?.[side];
          const refundIron = pools?.iron && j.paidCost?.iron ? Math.floor(j.paidCost.iron / 2) : 0;
          const refundMt = pools?.machineTools && j.paidCost?.machineTools ? Math.floor(j.paidCost.machineTools / 2) : 0;
          const mob = st.historical?.mobilization?.[side];
          const refundSkilled = mob && j.paidSkilled ? Math.floor(j.paidSkilled / 2) : 0;
          if (refundIron) pools.iron.stock = (pools.iron.stock || 0) + refundIron;
          if (refundMt) pools.machineTools.stock = (pools.machineTools.stock || 0) + refundMt;
          if (refundSkilled) mob.skilled = (mob.skilled || 0) + refundSkilled;
          if (playerSide === side) {
            logs.push(refundIron || refundMt || refundSkilled
              ? `【オフマップ商船】${axisLabel[side]}の${j.key === 'tanker' ? 'タンカー' : '貨物船'}${fmtTon(j.tonnage)}の建造を中止し、原資の半分（鉄鋼${refundIron}・工作機械${refundMt}・熟練工${refundSkilled}名）を返還しました。`
              : `【オフマップ商船】${axisLabel[side]}の${j.key === 'tanker' ? 'タンカー' : '貨物船'}${fmtTon(j.tonnage)}の建造を中止しました（支払い記録がないため返還はありません）。`);
          }
        });
        rec.queue = []; return;
      }
      const remaining = [];
      rec.queue.forEach((j) => {
        j.daysLeft = Math.max(0, j.daysLeft - days);
        if (j.daysLeft > 0) { remaining.push(j); return; }
        const atWar = ['UK', 'US', 'SU', 'FR', 'JP'].some((x) => x !== side && hist?.isWarPair?.(side, x, st));
        const arrived = Math.round(j.tonnage * (atWar ? 0.98 : 1));
        const cap = hist?.abstractProductionCap?.(side, j.key === 'cargo' ? 'merchantCargo' : 'merchantTanker', st) || Infinity;
        const before = ship[j.key] || 0;
        ship[j.key] = Math.max(before, Math.min(Math.max(cap, before), before + arrived));
        const actual = Math.max(0, ship[j.key] - before);
        rec.totalBuilt += actual;
        if (playerSide === side) {
          logs.push(actual > 0
            ? `【オフマップ商船】${axisLabel[side]}の${j.key === 'tanker' ? 'タンカー' : '貨物船'}${fmtTon(j.tonnage)}が完成し、${j.key === 'tanker' ? 'タンカー' : '貨物'}船腹が実増加${fmtTon(actual)}しました${actual < arrived ? '（船腹上限で一部は編入されませんでした）' : ''}。`
            : `【オフマップ商船】${axisLabel[side]}の${j.key === 'tanker' ? 'タンカー' : '貨物船'}${fmtTon(j.tonnage)}が完成しましたが、船腹上限のため実増加は0トンです。`);
        }
      });
      rec.queue = remaining;
      if (rec.queue.length) return; // 同時1ロットまで
      const base = hist?.SHIPPING_BASE?.[side] || {};
      const ratio = (key) => (ship[key] || 0) / Math.max(1, base[key] || 1);
      const atWar = ['UK', 'US', 'SU', 'FR'].some((x) => hist?.isWarPair?.(side, x, st));
      const target = atWar ? AXIS_OFFMAP[side].target : { cargo: 0.95, tanker: 0.95 };
      const key = ratio('tanker') < target.tanker - 0.05 && ratio('tanker') < ratio('cargo') ? 'tanker'
        : ratio('cargo') < target.cargo ? 'cargo' : null;
      if (!key) return;
      const lot = key === 'tanker' ? Math.round(AXIS_OFFMAP[side].lot / 2) : AXIS_OFFMAP[side].lot;
      const ironNeed = Math.round(lot / 450), mtNeed = 2, skilledNeed = Math.round(lot * 0.02);
      const pools = global.SolomonStrategicTrade?.ensureTradePools?.(st)?.[side];
      const mob = st.historical?.mobilization?.[side];
      if (!pools?.iron || (pools.iron.stock || 0) < ironNeed) return;
      if (!pools.machineTools || (pools.machineTools.stock || 0) < mtNeed) return;
      if (!mob || (mob.skilled || 0) < skilledNeed) return;
      pools.iron.stock -= ironNeed;
      pools.machineTools.stock -= mtNeed;
      mob.skilled -= skilledNeed;
      rec.queue.push({ key, tonnage: lot, daysLeft: AXIS_OFFMAP[side].days,
        paidCost: { iron: ironNeed, machineTools: mtNeed }, paidSkilled: skilledNeed });
      if (playerSide === side) {
        logs.push(`【オフマップ商船】${axisLabel[side]}で${key === 'tanker' ? 'タンカー' : '貨物船'}${fmtTon(lot)}を起工しました（費用: 鉄鋼${ironNeed}・工作機械${mtNeed}・熟練工${skilledNeed}名、工期約${AXIS_OFFMAP[side].days}日）。`);
      }
    });
    return o;
  }

  global.SolomonStrategicOffmap = { UK_OFFMAP, ukYm, ukOffmapEra, ukOffmapOrderCost, ukOffmapAffordable, ukOffmapMerchantIron, ensureUkOffmap, ukOffmapSlotCap, ukOffmapBuildingCount, ukOffmapArrivalPort, ukOffmapArrivalInfo, ukOffmapShipping, startUkOffmapJob, processUkOffmap, ukOffmapSummary, isUkLocalShipClass, isUkHeavyGroundCategory, ensureUsEmergency, usEmergencyBuildingCount, startUsEmergencyMerchantJob, processUsEmergencyShipbuilding, usEmergencySummary, processHistoricalRedeployments, ensureRedeployments, processUkShippingTransfers, ensureShippingTransfers, UK_TRANSFER, processAxisOffmapShipping, ensureAxisOffmap, AXIS_OFFMAP };
})(window);
