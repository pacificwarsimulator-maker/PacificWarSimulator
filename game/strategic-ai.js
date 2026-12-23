(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};
  const getEcon = () => global.SolomonStrategicEconomy || {};
  // 同盟国への要請（第2段階）: 効果量と内容（方面・方向）をまとめて読む。
  // 要請は命令ではなく優先順位への重み付けであり、実行可否の条件は変えない。
  const allyReq = (state, side, category) => {
    const hist = global.SolomonHistorical;
    const mag = hist?.allyRequestEffect?.(state, side, category) || 0;
    return { mag, option: mag > 0 ? (hist?.allyRequestOption?.(state, side, category) || null) : null };
  };

  // 天候第2段階: AIの出発判断用。状態の年月を正とし、日はターン日付と
  // 年月が一致する場合だけその日を使う。敵の正確な倍率ではなく、
  // 自軍の出撃・輸送の優先度付けに必要な荒天の程度だけを見る。
  const aiWeatherAt = (state, lat, lon) => {
    const derived = global.SolomonStrategicWorld?.getStrategicDateInfo?.(state?.currentTurn || 1, state?.strategicTurnDays || 3);
    const year = state?.eraYear || derived?.year || 1935;
    const month = state?.eraMonth || derived?.month || 1;
    const day = (derived && derived.year === year && derived.month === month) ? derived.day : 15;
    return global.SolomonWeather?.getWeatherAt?.(lat, lon, month, day, year, { seed: global.SolomonWeather?.normalizeSeed?.(state?.weatherSeed) })
      || { navMul: 1, sortieMul: 1, supplyMul: 1, hazard: 0, intensity: 0 };
  };

  // 国家別AIドクトリン（重点目標海域・重点艦種・軍拡積極度）
  const AI_FACTION_DOCTRINES = {
    US: {
      priorityZones: ['zone_central_pacific', 'zone_solomons', 'zone_coral_sea', 'zone_marshalls', 'zone_marianas', 'zone_philippines', 'zone_south_pacific'],
      shipPriority: ['CV', 'CVL', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'],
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
      priorityZones: ['zone_coral_sea', 'zone_solomons', 'zone_tasman', 'zone_timor_sea', 'zone_south_pacific'],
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
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'],
      desiredFleetCount: 6,
      mobilizationYear: 1937
    }
  };

  function isFactionAtWarWithAnyone(side, eraYear, eraMonth) {
    const logi = getLogi();
    const all = logi.ALL_FACTIONS || ['JP', 'US'];
    return all.some((other) => other !== side && logi.areFactionsAtWar?.(side, other, eraYear, eraMonth));
  }


  // === 英国オフマップ化（A案・2026-12-16） ===
  // 英国本土は地図外の生産枠として扱う。東洋の造船所・工場で主力艦/航空機/重装備を
  // 現地資源から量産する旧抽象化をやめ、本土枠（年代・欧州情勢で東洋配分が細る）→
  // 船腹を占有する輸送（喜望峰回り・通商破壊で遅延/減衰）→到着港→備蓄在庫/艦隊、
  // という因果に置き換える。インド現地工場は英印軍向け軽装備（歩兵火器・輜重）のみ、
  // 東洋造船所は小艦艇（哨戒艦・護衛艦・輸送/高速輸送艦）の建造と修理のみ。
  // 定数はここに集約し、根拠は docs/uk-offmap-2026-12-16.md に記録する。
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
  function ukOffmapArrivalPort(st) {
    const bases = st?.bases || [];
    const order = ukYm(st) < 1942 * 12 + 4 ? UK_OFFMAP.arrivalPortsEarly : UK_OFFMAP.arrivalPorts;
    for (const id of order) {
      const b = bases.find((x) => x.id === id);
      if (b && b.owner === 'UK' && b.isPort !== false && (b.portLv || 0) >= 2
        && !global.SolomonHistorical?.hostilePresentAt?.(st, b, 'UK')) return b;
    }
    return null;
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
      ...(kind === 'ship' ? { classKey: entry.classKey, shipName: `${catalogEntry.defaultPrefix || itemName}${seq}号` } : { itemKey: entryKey }),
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
      const newShip = shipApi.ensureShipState({ name: job.shipName || job.itemName, classKey: job.classKey, mods: [], airUnits: {} });
      const maxShips = logi.getEraMaxShips ? logi.getEraMaxShips(st.eraYear || 1935, isSub, st.factions?.UK) : 10;
      const isTransportShip = ['TP', 'AO', 'LSV', 'APD', 'AF'].includes(sc?.role);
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
    if (!o.queue.length) return o;
    const era = ukOffmapEra(st);
    const shipInfo = ukOffmapShipping(st);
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
          job.transitTotalDays = ukOffmapTransitDays(st, ukOffmapArrivalPort(st));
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
        job.daysLeft = Math.max(0, job.daysLeft - days * shipInfo.factor * share);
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
        let port = ukOffmapArrivalPort(st);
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
    const port = ukOffmapArrivalPort(st);
    const etaDays = (j) => {
      if (j.phase === 'transit') {
        // 船腹ゼロ・港待ちでは到着目安を出さない（900日等の誤表示防止）。
        if (shipInfo.factor <= 0 || shipInfo.capacity <= 0 || j.waitingPort) return null;
        const share = Math.sqrt(Math.min(1, shipInfo.capacity / Math.max(1, j.tonnage)));
        return Math.ceil(j.daysLeft / (shipInfo.factor * share));
      }
      return Math.ceil(j.daysLeft / Math.max(0.05, era.alloc * (j.kind === 'ship' ? UK_OFFMAP.shipProgressMul : 1)))
        + ukOffmapTransitDays(st, port);
    };
    const yearNow = st?.eraYear || 1935;
    const replaceAge = global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5;
    const obsoleteAircraft = (st?.bases || []).filter((b) => b.owner === 'UK')
      .reduce((a, b) => a + Object.entries(b.airUnits || {}).reduce((x, [k, n]) =>
        x + (((global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]?.build?.minYear || 1935) <= yearNow - replaceAge)
          ? Math.max(0, n || 0) : 0), 0), 0);
    return {
      eraLabel: era.label, alloc: era.alloc, emergencyAirSlot: Boolean(era.emergencyAirSlot),
      obsoleteAircraft,
      slots: { ship: [ukOffmapBuildingCount(st, 'ship'), era.shipSlots],
        aircraft: [ukOffmapBuildingCount(st, 'aircraft'), era.airSlots],
        ground: [ukOffmapBuildingCount(st, 'ground'), era.heavySlots] },
      queue: (o?.queue || []).map((j) => ({ ...j, etaDays: etaDays(j) })),
      arrivalPort: port ? { id: port.id, short: port.short } : null,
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
        return { ok: false, reason: `米国の建造資材が不足しています（${key} 必要${spec.cost[key]}・調達可能${Math.floor(avail)}）。`};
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
    // tier3生産ゼロ化後もAIが詰まらないよう、資材のある拠点の中から対象を選ぶ
    // （最優先拠点のセメント不足で全国の建設が止まらないようにする）
    // 名目産出ではなく損傷を差し引いた実効産出で判定する（工場損傷時の誤判定防止）
    const cementPerLv = world.REFINING_RECIPES?.cementPlant?.outputsPerLv?.cement ?? 0;
    const nationalCementProd0 = ownBases.reduce((a, b) => a + (econ.innateCementOf ? econ.innateCementOf(b) : (b.innateCementProd || 0))
      + (econ.effectiveIndustryLv ? econ.effectiveIndustryLv(b, 'cementPlant')
        : Math.max(0, (b.industry?.cementPlant || 0) - (b.industryDamage?.cementPlant || 0))) * cementPerLv, 0);
    // セメント自給が細い国はセメント工場の実費用で着工を許す（費用は施設定義が正本。在庫も併用）
    const cementDef = world.INDUSTRIAL_FACILITY_TYPES?.cementPlant?.cost || {};
    const cementStock = ownBases.reduce((a, b) => a + Math.max(0, b.cement || 0), 0);
    const cementThin = nationalCementProd0 < 120 && cementStock < 2000;
    const cementNeed = cementThin ? (cementDef.cement || 160) : 260;
    const ironNeed = cementThin ? (cementDef.iron || 140) : 220;
    const targetBases = ownBases
      .filter((b) => (b.cement || 0) >= cementNeed && (b.iron || 0) >= ironNeed)
      .sort((a, b) => {
        // 建設優先の傾きは効果量に比例させる（軽い要請が最弱で最適にならないように）。
        // 仏印は使用権範囲内の拠点だけが対象。
        const allyMag = global.SolomonHistorical?.allyRequestEffect?.(strategicState, side, 'construction') || 0;
        if (allyMag > 0) {
          const pref = { MAN: ['steelWorks', 'ironMine', 'coalMine'], TH: ['civilianFactory', 'cementPlant'], FR: ['cementPlant', 'civilianFactory'] }[side] || [];
          const has = (base) => (global.SolomonHistorical?.allyBaseInScope
            ? global.SolomonHistorical.allyBaseInScope(strategicState, side, base) : true)
            && pref.some((fk) => (base.industry?.[fk] || 0) > 0) ? allyMag : 0;
          if (has(a) !== has(b)) return has(b) - has(a);
        }
        const aShort = Object.values(global.SolomonLogistics?.simulateBaseIndustry ? global.SolomonLogistics.simulateBaseIndustry(a, strategicState.factions).industryStatus : (a.industryStatus || {})).some((st) => st?.shortageKey) ? 1 : 0;
        const bShort = Object.values(global.SolomonLogistics?.simulateBaseIndustry ? global.SolomonLogistics.simulateBaseIndustry(b, strategicState.factions).industryStatus : (b.industryStatus || {})).some((st) => st?.shortageKey) ? 1 : 0;
        if (aShort !== bShort) return bShort - aShort;
        return (a.tier || 2) - (b.tier || 2);
      })
      .slice(0, 3); // 候補なし拠点で詰まらないよう上位3件まで順に試す

    // 同盟国への建設優先要請: 受諾中は希望施設を候補の先頭へ寄せる（AIの実行経路は変えない）
    const allyConstructionMag = global.SolomonHistorical?.allyRequestEffect?.(strategicState, side, 'construction') || 0;
    const allyPreferred = allyConstructionMag > 0
      ? ({ MAN: ['steelWorks', 'ironMine', 'coalMine', 'militaryFactory'],
           TH: ['civilianFactory', 'cementPlant', 'militaryFactory'],
           FR: ['cementPlant', 'civilianFactory', 'steelWorks'] }[side] || [])
      : [];
    // 基地協力の要請: 飛行場・港湾の拡張を優先する（費用は相手国持ちで負担になる）。
    // 条件付きの弱い受諾（効果量0.6未満）では着工せず、同じ拡張の重複着工もしない。
    const allyBase = allyReq(strategicState, side, 'base');
    if (allyBase.mag >= 0.6 && allyBase.option) { // 条件付きの弱い受諾（通常・条件付き=0.5）では着工しない
      const kind = allyBase.option === 'port' ? 'port' : 'airfield';
      const already = (strategicState.facilityQueue || [])
        .some((q) => q.owner === side && q.kind === 'baseExpansion' && q.expansionKind === kind);
      if (!already) {
        const cands = ownBases
          .filter((b) => !global.SolomonHistorical?.allyBaseInScope
            || global.SolomonHistorical.allyBaseInScope(strategicState, side, b))
          .filter((b) => !b.groundBattle?.active)
          .sort((a, b) => (kind === 'port'
            ? ((b.portLv || 0) - (a.portLv || 0)) || ((a.tier || 2) - (b.tier || 2))
            : ((b.airbaseLv || 0) - (a.airbaseLv || 0)) || ((a.tier || 2) - (b.tier || 2))));
        for (const b of cands) {
          const r = econ.startBaseExpansion?.(strategicState, b, kind, side);
          if (r?.ok) {
            if (r.job) r.job.allyRequestOrigin = true; // 自発開発の同時2件上限の外側
            logs.push(`【同盟国報告】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}が要請に応え、${b.short}の${kind === 'port' ? '港湾' : '飛行場'}拡張に着工しました。`);
            return;
          }
        }
      }
    }
    // AI自発の小拠点開発（2026-12-20）: 従来、港湾・飛行場拡張は同盟国要請の
    // ときだけ着工し、AIは占領・保有する港1前線港を育てなかった。交戦中（または
    // 1939年以降の動員期）に、需要のある小拠点へ同時2件まで拡張を着工する。
    // 資材・労働力・施工枠は見積もり（baseExpansionQuote）が正本で、不足時は
    // 輸送船配備（aiFrontPortNeed）が資材を運ぶ前提になる。
    const expansionAtWar = isFactionAtWarWithAnyone(side, eraYear, strategicState.eraMonth || 1);
    if (expansionAtWar || eraYear >= 1939) {
      const runningExpansions = (strategicState.facilityQueue || [])
        .filter((q) => q.owner === side && q.kind === 'baseExpansion' && !q.allyRequestOrigin).length;
      if (runningExpansions < 2) {
        // 拠点×拡張種別で評価する。飛行場新設ばかりが選ばれて港1→2が
        // 永久に後回しにならないよう、港拡張には揚陸能力の価値分を上乗せする。
        const pairs = [];
        ownBases
          // 小拠点のみ（主要港の飛行場拡張で枠を食わない）。港0でも飛行場新設は対象。
          // 需要は不足量だけでなく開発余地でも立つ（満在庫の小拠点ほど育たない逆転の防止）。
          .filter((b) => !b.groundBattle?.active && !b.riverPort
            && (b.portLv || 0) <= 2 && (b.airbaseLv || 0) <= 2
            && ((b.portLv || 0) <= 1 || (b.airbaseLv || 0) <= 1)
            && (((b.portLv || 0) >= 1 && aiFrontPortNeed(strategicState, b) > 0)
              || (Array.isArray(b.groundUnits) && b.groundUnits.some((u) => u && !u.marching && u.owner === side && (u.manpower || 0) > 0))
              || Object.values(b.airUnits || {}).some((v) => (Number(v) || 0) > 0)))
          .forEach((b) => {
            const need = Math.max(aiFrontPortNeed(strategicState, b), 200);
            if ((b.airbaseLv || 0) === 0 && (b.maxAirbaseLv || 0) >= 1 && b.maxAirType === 'airfield') {
              pairs.push({ b, kind: 'airfield', score: need + 120 });
            }
            if ((b.portLv || 0) === 1 && (b.maxPortLv || 0) >= 2) {
              pairs.push({ b, kind: 'port', score: need + 220 });
            }
            if ((b.airbaseLv || 0) === 1 && (b.maxAirbaseLv || 0) >= 2) {
              pairs.push({ b, kind: 'airfield', score: need });
            }
          });
        pairs.sort((a, b) => b.score - a.score);
        for (const { b, kind } of pairs) {
          const r = econ.startBaseExpansion?.(strategicState, b, kind, side);
          if (r?.ok) return;
        }
      }
    }
    for (const targetBase of targetBases) {
      const ind = targetBase.industry || {};
      const candidates = [];
      // 全国のセメント産出が細い国（タイ等）はセメント工場を優先し、建設の原資を自給する
      if (cementThin && (ind.cementPlant || 0) < 3) candidates.push('cementPlant');
      if ((ind.oilField || 0) > 0) candidates.push('oilField');
      if ((ind.ironMine || 0) > 0) candidates.push('ironMine');
      if ((ind.bauxiteMine || 0) > 0) candidates.push('bauxiteMine');
      if ((targetBase.crudeOil || 0) > 400 && (ind.refinery || 0) < 4) candidates.push('refinery');
      if ((targetBase.ironOre || 0) > 400 && (ind.steelWorks || 0) < 4) candidates.push('steelWorks');
      if ((ind.militaryFactory || 0) < 4 && (targetBase.tier || 2) <= 2) candidates.push('militaryFactory');
      if ((ind.civilianFactory || 0) < 3 && (targetBase.tier || 2) <= 2) candidates.push('civilianFactory');
      const inAllyScope = !global.SolomonHistorical?.allyBaseInScope
        || global.SolomonHistorical.allyBaseInScope(strategicState, side, targetBase);
      if (allyPreferred.length && inAllyScope) {
        // 選定の傾きは効果量に比例: 強いほど希望施設が前に来る
        const rank = (fk) => { const i = allyPreferred.indexOf(fk); return i < 0 ? 99 : i; };
        const indexed = candidates.map((fk, i) => ({ fk, i }));
        indexed.sort((x, y) => {
          const score = (e) => e.i - (rank(e.fk) < 99
            ? allyConstructionMag * (allyPreferred.length - rank(e.fk)) : 0);
          return score(x) - score(y);
        });
        candidates.length = 0;
        candidates.push(...indexed.map((e) => e.fk));
        // 希望施設が候補に無い拠点でも、効果量が十分なら増築可能施設を先頭へ足す
        if (allyConstructionMag >= 1) {
          const missing = allyPreferred.filter((fk) => !candidates.includes(fk) && (ind[fk] || 0) > 0);
          candidates.unshift(...missing);
        }
      }
      let started = false;
      for (const fk of candidates) {
        const r = econ.startFacilityConstruction?.(strategicState, targetBase, fk);
        if (r?.ok) { started = true; break; }
      }
      if (started) break;
    }
  }

  // 2. AIの造船・艦隊補充
  function runAiShipbuilding(strategicState, side, doctrine, atWar, offmapOnly = false) {
    const econ = getEcon(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const dockyards = (strategicState.bases || []).filter((b) => b.owner === side && b.isDockyard && (b.portLv || 0) >= 4);
    // 英国は東洋造船所を全て失っても本土枠で主力艦を回航できる。
    if (!dockyards.length && side !== 'UK') return;


    // 河川艦艇は遡航封鎖ミッション（3b）の実装に合わせて建造解禁する。
    // ただし無意味な量産を防ぐため、河川正面（交戦相手の河川辺・自軍河川港）
    // がある場合だけ、陣営別上限と需要目標の範囲で建造する（下の
    // riverineTarget）。配備先は kit/coastal/rail 共通の
    // riverDeployCandidates で選び、配備先が無い艦級は起工しない。
    const catalog = world.getAvailableBuildCatalog?.(strategicState, side) || [];
    if (!catalog.length) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    const totalShips = ownFleets.reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk).length, 0);
    // 輸送・揚陸艦艇の保有数（艦隊数ではなく隻数＋建造中）。侵攻には輸送船団が要るため、
    // 戦時には一定数を確保するまで特殊船・高速輸送艦・輸送船を優先建造する。
    const transportRoles = ['LSV', 'APD', 'TP'];
    const transportShips = ownFleets.reduce((acc, f) => acc + (f.ships || [])
      .filter((sh) => !sh.sunk && transportRoles.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role)).length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side
        && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship'
          && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length : 0);
    // 配備側の侵攻用予備（戦時3・平時2）より常に多くし、小国・平時でも
    // 小拠点航路へ回せる余剰が出るようにする（従来は目標＝予備で余剰ゼロ）
    const desiredTransportShips = atWar
      ? (['US', 'UK', 'JP', 'SU'].includes(side) ? 6 : 4)
      : 3;

    // 河川艦艇の需要・上限（3b）: 保有＋建造中が目標未満のときだけ建造する。
    // 河川正面が無い陣営（交戦相手の河川辺も自軍・同盟河川港も無い）は目標0。
    const isRiverineClass = (classKey) => Boolean(shipApi.SHIP_CLASSES[classKey]?.riverine);
    const riverineHeld = ownFleets.reduce((acc, f) => acc + (f.ships || [])
      .filter((sh) => !sh.sunk && isRiverineClass(sh.classKey)).length, 0);
    const riverineQueued = (strategicState.buildQueue || [])
      .filter((q) => q.owner === side && isRiverineClass(q.classKey)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship' && isRiverineClass(q.classKey)).length : 0);
    let riverineCountNow = riverineHeld + riverineQueued;
    const riverineCap = { JP: 8, SU: 8, US: 6, UK: 6, FR: 4, MAN: 2, CN: 4 }[side] ?? 3;
    const riverFront = (() => {
      const logi = getLogi();
      const eraYear = strategicState.eraYear || 1935, eraMonth = strategicState.eraMonth || 1;
      const ownRiverPort = (strategicState.bases || []).some((b) => b.riverPort
        && (b.owner === side || logi.isAlliedFaction?.(b.owner, side)));
      const enemyRiverEdge = riverBlockadeEdges(strategicState).some((e) => [e.a, e.b]
        .some((b) => b.owner !== side && !logi.isAlliedFaction?.(b.owner, side)
          && logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)));
      return { ownRiverPort, enemyRiverEdge };
    })();
    const riverineTarget = (riverFront.enemyRiverEdge || (atWar && riverFront.ownRiverPort))
      ? Math.min(riverineCap, 4 + (riverFront.enemyRiverEdge ? 2 : 0)) : 0;
    // 配備先候補・回航可否は工廠×艦級でキャッシュする（経路探索の繰り返し回避）
    const riverDeployCache = new Map();
    const riverDeployInfo = (dy, classKey) => {
      const key = `${dy.id}|${classKey}`;
      if (!riverDeployCache.has(key)) {
        const logi = getLogi();
        const eraYear = strategicState.eraYear || 1935;
        const eraMonth = strategicState.eraMonth || 1;
        const edges = riverBlockadeEdges(strategicState);
        // 配備先は正面のある候補に限る（自軍港・条約港組立・敵河川辺に
        // 接する港）。正面のない同盟河川港へ配備すると死蔵される
        // （勢多型が佳木斯へ。2026-12-23監査）。自軍＞条約＞正面の順。
        const rankOf = (c) => {
          if (c.base.owner === side) return 0;
          if (c.kind === 'treaty') return 1;
          const front = edges.some((e) => (e.fromId === c.baseId || e.toId === c.baseId)
            && [e.a, e.b].some((b) => b.owner !== side
              && !logi.isAlliedFaction?.(b.owner, side)
              && logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)));
          return front ? 2 : 3;
        };
        const candidates = (logi.riverDeployCandidates?.(strategicState, side, classKey, dy) || [])
          .map((c, i) => ({ c, i, rank: rankOf(c) }))
          .filter((x) => x.rank < 3)
          .sort((a, b) => a.rank - b.rank || a.i - b.i)
          .map((x) => x.c);
        riverDeployCache.set(key, {
          candidates,
          yardReachable: riverineYardReachable(strategicState, dy, classKey)
        });
      }
      return riverDeployCache.get(key);
    };

    // 総艦数上限（建造中を含む）。上限がないと単艦艦隊が無限に増殖する
    // 英国平時は東洋艦隊の維持規模まで（本土枠で開戦前に膨らませない）。
    const maxTotalShips = side === 'UK' && ukYm(strategicState) < 1939 * 12 + 9
      ? 22 : Math.max(12, (doctrine.desiredFleetCount || 2) * 8);
    const queuedShips = (strategicState.buildQueue || []).filter((q) => q.owner === side && q.classKey).length // 商船抽象生産は艦数に数えない
      + (side === 'UK' ? (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship').length : 0);
    // 英国1940年以降のEmpire船2隻枠は総艦数上限でも確保する（後段参照）
    const ukEmpireReserve = side === 'UK' && (strategicState.eraYear || 1935) >= 1940
      && catalog.some((c) => c.classKey === 'uk_empire_tp');
    if (totalShips + queuedShips >= maxTotalShips && !ukEmpireReserve) return;

    let transportCountNow = transportShips;
    const roleTargets = { CV: 2, CVL: 1, CVE: 2, BB: 2, BC: 1, CA: 3, CL: 4, DD: 8, DE: 12, SS: 4, PB: 12, LSV: 2, APD: 2, AO: 1, AV: 1, CS: 1, AS: 1, AMC: 1, TP: desiredTransportShips };
    // 船舶・護衛の要請: 護衛艦艇・輸送船の目標数を効果量に応じて引き上げる
    const allyShip = allyReq(strategicState, side, 'shipping');
    if (allyShip.option === 'escort') {
      // 満州国は哨戒艇のみ（駆逐艦・海防艦の建造目標は史実を超えるため増やさない）
      if (side !== 'MAN') { roleTargets.DD += Math.round(4 * allyShip.mag); roleTargets.DE += Math.round(4 * allyShip.mag); }
      roleTargets.PB += Math.round(4 * allyShip.mag);
    } else if (allyShip.option === 'transport') {
      roleTargets.TP += Math.round(3 * allyShip.mag);
    }
    const roleCounts = {};
    ownFleets.forEach((f) => (f.ships || []).filter((sh) => !sh.sunk)
      .forEach((sh) => { const r = shipApi.SHIP_CLASSES[sh.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; }));
    (strategicState.buildQueue || []).filter((q) => q.owner === side)
      .forEach((q) => { const r = shipApi.SHIP_CLASSES[q.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; });
    if (side === 'UK') (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship')
      .forEach((j) => { const r = shipApi.SHIP_CLASSES[j.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; });
    // カタログ拡充後も末尾・最新型だけへ偏らないよう、能力・費用・年代・保有数で選ぶ。
    const shipCountByClass = {};
    ownFleets.forEach((f) => (f.ships || []).filter((sh) => !sh.sunk)
      .forEach((sh) => { shipCountByClass[sh.classKey] = (shipCountByClass[sh.classKey] || 0) + 1; }));
    (strategicState.buildQueue || []).filter((q) => q.owner === side)
      .forEach((q) => { shipCountByClass[q.classKey] = (shipCountByClass[q.classKey] || 0) + 1; });
    if (side === 'UK') (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship')
      .forEach((j) => { shipCountByClass[j.classKey] = (shipCountByClass[j.classKey] || 0) + 1; });
    const shipScore = (c) => {
      const sc = shipApi.SHIP_CLASSES[c.classKey] || {};
      const carrier = ['CV', 'CVL', 'CVE', 'CS', 'AV'].includes(sc.role);
      const capability = carrier
        ? (sc.airCap || 0) * 2.2 + (sc.aa || 0) + (sc.maxKt || 0) + (sc.buoyancy || 0) * 0.12
        : (sc.gunPower || 0) * 1.15 + (sc.gunPen || 0) + (sc.aa || 0) * 0.75 + (sc.asw || 0) * 0.55
          + (sc.torpPower || 0) * 0.45 + (sc.airCap || 0) * 0.8 + (sc.maxKt || 0) * 0.7 + (sc.buoyancy || 0) * 0.14
          + (sc.cargo || 0) * 0.7 + (sc.landingCraftCap || 0) * 2;
      const cost = Math.max(80, (c.resourceCost?.iron || 150) + (c.resourceCost?.cement || 100) + (c.resourceCost?.heavyOil || 80));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * 0.035;
      return capability * recency / Math.pow(cost, 0.32) / (1 + (shipCountByClass[c.classKey] || 0) * 0.38);
    };

    // 英国: 主力艦・巡洋艦・駆逐艦・潜水艦等は本土枠へ発注し、東洋造船所は小艦艇のみ。
    if (side === 'UK') {
      let totalNow = totalShips + queuedShips;
      // Empire型標準貨物船は徴用船で輸送目標が埋まっていても1940年以降
      // 2隻分は新造枠を確保する（徴用目標を2隻抑えた分に対応）。
      // これがないとTP目標=徴用船保有数で常に充足し標準船が発注されない。
      // 総艦数上限・原資不足でも枠を譲らない（上限到達・安い艦の発注で
      // 永久に後回しになるため。原資不足時は貯まるまで他艦を発注しない）。
      const empireEntry = (strategicState.eraYear || 1935) >= 1940
        ? catalog.find((c) => c.classKey === 'uk_empire_tp') : null;
      const empireNeed = () => Boolean(empireEntry
        && (shipCountByClass.uk_empire_tp || 0) < 2);
      while (ukOffmapBuildingCount(strategicState, 'ship') < ukOffmapSlotCap(strategicState, 'ship')
        && (totalNow < maxTotalShips || empireNeed())) {
        const priority = doctrine.shipPriority || ['DD', 'CL', 'CA', 'CV', 'BB'];
        const roleOrder = [...new Set([...priority, ...Object.keys(roleTargets)])]
          .filter((r) => !['DE', 'APD'].includes(r)) // TPは本土建造・供与艦（Empire船・LCI）のみ後段で絞る
          .sort((a, b) => ((roleTargets[b] ?? 2) - (roleCounts[b] || 0) + Math.max(0, 6 - priority.indexOf(b)) * 0.1)
            - ((roleTargets[a] ?? 2) - (roleCounts[a] || 0) + Math.max(0, 6 - priority.indexOf(a)) * 0.1));
        let chosen = null;
        if (empireNeed()) {
          if (!ukOffmapAffordable(strategicState, 'ship', empireEntry)) break;
          chosen = empireEntry;
        } else if (totalNow >= maxTotalShips) break;
        for (const role of chosen ? [] : roleOrder) {
          if ((roleCounts[role] || 0) >= (roleTargets[role] ?? 2) && roleOrder.length > 1) continue;
          const classCap = ['CV', 'CVL', 'CVE', 'BB', 'BC'].includes(role) ? 2 : ['CA', 'CL'].includes(role) ? 3 : 6;
          const matches = catalog.filter((c) => (shipApi.SHIP_CLASSES[c.classKey]?.role || c.role) === role
            && !isUkLocalShipClass(c.classKey)
            && ukOffmapAffordable(strategicState, 'ship', c) // 原資不足時は安い艦級へ切り替える
            && (shipCountByClass[c.classKey] || 0) < classCap);
          if (matches.length) { chosen = matches.slice().sort((a, b) => shipScore(b) - shipScore(a))[0]; break; }
        }
        if (!chosen) break;
        const res = startUkOffmapJob(strategicState, 'ship', chosen);
        if (!res.ok) break;
        totalNow += 1;
        shipCountByClass[chosen.classKey] = (shipCountByClass[chosen.classKey] || 0) + 1;
        const r = shipApi.SHIP_CLASSES[chosen.classKey]?.role;
        if (r) roleCounts[r] = (roleCounts[r] || 0) + 1;
      }
      if (offmapOnly || totalNow >= maxTotalShips) return;
    }
    const localCatalog = side === 'UK'
      ? catalog.filter((c) => isUkLocalShipClass(c.classKey))
      : catalog;
    for (const dy of dockyards) {
      const queuedHere = (strategicState.buildQueue || []).filter((q) => q.baseId === dy.id).length;
      const maxSlots = atWar ? 3 : 1;
      if (queuedHere >= maxSlots) continue;

      let chosen = null;
      const priority = doctrine.shipPriority || ['DD', 'CL', 'CA', 'CV', 'BB'];
      const roleOrder = [...new Set([...transportRoles, ...priority, ...Object.keys(roleTargets)])]
        .sort((a, b) => {
          const deficit = (r) => (roleTargets[r] ?? 2) - (roleCounts[r] || 0)
            // 河川艦艇は全てPB役割。需要がある間は輸送不足（+10）に次ぐ
            // 優先度でPB枠を確保する（役割優先度。2026-12-23判断待ち）
            + (r === 'PB' && riverineCountNow < riverineTarget ? 12 : 0)
            + (transportRoles.includes(r) && transportCountNow < desiredTransportShips ? 10 : 0)
            + Math.max(0, 6 - priority.indexOf(r)) * 0.1;
          return deficit(b) - deficit(a);
        });
      for (const role of roleOrder) {
        const classCap = ['CV', 'CVL', 'CVE', 'BB', 'BC'].includes(role) ? 2 : ['CA', 'CL'].includes(role) ? 3 : 6;
        const matches = localCatalog.filter((c) => {
          const r = shipApi.SHIP_CLASSES[c.classKey]?.role || c.role || 'DD';
          if (r !== role || (shipCountByClass[c.classKey] || 0) >= classCap) return false;
          // 河川艦艇は需要目標の範囲内かつ配備先候補がある場合だけ（3b）
          let costMul = 1;
          if (isRiverineClass(c.classKey)) {
            if (riverineCountNow >= riverineTarget) return false;
            const quote = getLogi().riverDeployQuote?.(c.classKey);
            if (!quote?.canDeploy) return false;
            const deployInfo = riverDeployInfo(dy, c.classKey);
            if (quote.requiresDeploy && !deployInfo.candidates.length) return false;
            if (deployInfo.candidates.length && (quote.requiresDeploy || !deployInfo.yardReachable)) {
              // 配備先＝工廠そのものなら増分は掛からない（経済側と一致）
              costMul = deployInfo.candidates[0].baseId === dy.id
                ? 1 : (quote.costMul || 1);
            } else if (!deployInfo.candidates.length && !deployInfo.yardReachable) return false;
          }
          return (dy.iron || 0) >= (c.resourceCost?.iron || 150) * costMul
            && (dy.heavyOil || 0) >= (c.resourceCost?.heavyOil || 100) * costMul
            && (dy.ammo || 0) >= (c.resourceCost?.ammo || 0) * costMul
            && (dy.cement || 0) >= (c.resourceCost?.cement || 80) * costMul;
        });
        if (matches.length) {
          // 輸送系は揚陸能力（舟艇搭載数・貨物量）の高い艦級を優先する
          chosen = transportRoles.includes(role)
            ? matches.slice().sort((a, b) => {
                const sa = shipApi.SHIP_CLASSES[a.classKey] || {}, sb = shipApi.SHIP_CLASSES[b.classKey] || {};
                const scoreA = ((sa.landingCraftCap || 0) * 3 + (sa.cargo || 0)) / (1 + (shipCountByClass[a.classKey] || 0) * 0.45);
                const scoreB = ((sb.landingCraftCap || 0) * 3 + (sb.cargo || 0)) / (1 + (shipCountByClass[b.classKey] || 0) * 0.45);
                return scoreB - scoreA;
              })[0]
            : matches.slice().sort((a, b) => {
                // 河川艦艇の需要がある間はPB枠を河川艦艇へ優先配分する
                const riverBonus = (c) => (isRiverineClass(c.classKey) && riverineCountNow < riverineTarget ? 1000 : 0);
                return (riverBonus(b) + shipScore(b)) - (riverBonus(a) + shipScore(a));
              })[0];
          break;
        }
      }
      if (chosen) {
        // 河川艦艇の配備先選択（kit/coastal/rail共通ロジック）:
        // kit/railは工廠に最も近い配備先候補へ現地組立配備し、coastalは
        // 工廠から河川港へ自力回航できる場合は工廠就役、できない場合だけ
        // 配備先候補へ現地組立配備する（増分費用の無駄払いを避ける）。
        let buildOptions = {};
        if (isRiverineClass(chosen.classKey)) {
          const quote = getLogi().riverDeployQuote?.(chosen.classKey);
          const deployInfo = riverDeployInfo(dy, chosen.classKey);
          if (deployInfo.candidates.length && (quote?.requiresDeploy || !deployInfo.yardReachable)) {
            buildOptions = { riverDeployBaseId: deployInfo.candidates[0].baseId, riverDeployMode: 'deploy' };
          }
        }
        const res = econ.startShipConstruction?.(strategicState, dy, chosen.classKey, '', null, buildOptions);
        if (res?.ok) {
          shipCountByClass[chosen.classKey] = (shipCountByClass[chosen.classKey] || 0) + 1;
          const chosenRole = shipApi.SHIP_CLASSES[chosen.classKey]?.role;
          if (chosenRole) roleCounts[chosenRole] = (roleCounts[chosenRole] || 0) + 1;
          if (transportRoles.includes(chosenRole)) transportCountNow += 1;
          if (isRiverineClass(chosen.classKey)) riverineCountNow += 1;
        }
      }
    }
  }

  // 3. AIの航空機・陸戦兵器生産＆配備（生産統一: 工場キュー→陣営別備蓄→配備）
  // 即時生成は廃止。需要と資源・熟練工予算で発注し、完成品を備蓄から配る。
  // 輸入・供与・鹵獲（蘭豪仏タイ／中国）は史実調達経路として別途残す。
  function runAiMilitaryProduction(strategicState, side, atWar, allowOrder = true) {
    const world = getWorld(), airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const stockApi = global.SolomonStrategicStockpile;
    if (!stockApi?.startFactoryProduction || !stockApi?.getFactionStockpile) return;
    global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
    const prodBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.industry?.militaryFactory || 0) > 0);
    const pool = stockApi.getFactionStockpile(strategicState, side);
    const domesticOk = (c) => !(c.procurement?.assemblyOnly && c.procurement.owner && c.procurement.owner !== side);
    const airCat = (world.getAvailableAircraftCatalog?.(strategicState, side) || []).filter(domesticOk);
    const groundCat = (world.getAvailableGroundCatalog?.(strategicState, side) || []).filter(domesticOk);
    const productionCapLeft = (entry, key) => {
      const pr = entry?.procurement;
      if (!pr) return Infinity;
      const cap = pr.domesticCopy ? pr.domesticCap : pr.totalCap;
      if (!cap) return Infinity;
      const counterKey = pr.domesticCopy ? `${key}_domestic` : key;
      const done = (strategicState.chinaProcurement?.deliveredByKey?.[counterKey] || 0)
        + (strategicState.chinaProcurement?.reservedByKey?.[counterKey] || 0);
      return Math.max(0, cap - done);
    };
    const factionAirCap = (strategicState.bases || []).filter((b) => b.owner === side)
      .reduce((a, b) => a + (b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : b.airType === 'seaplane' ? 12 : 0), 0);
    const factionAirTotal = global.SolomonHistorical?.countAircraft
      ? global.SolomonHistorical.countAircraft(strategicState, side)
      : (strategicState.bases || []).filter((b) => b.owner === side)
        .reduce((a, b) => a + Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0), 0);
    // 搭乗員0/欠落では配備しない（欠落を無制限とみなさない）
    const aircrewPool = strategicState.historical?.mobilization?.[side]?.aircrew;
    const crewCap = Number.isFinite(aircrewPool) ? Math.floor(Math.max(0, aircrewPool) * 1.1 / 2) : 0;
    let factionAirRoom = Math.max(0, Math.min(Math.floor(factionAirCap * 0.85), crewCap) - factionAirTotal);
    const deployableBase = (b) => b.owner === side && !b.groundBattle?.active
      && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side);

    // --- 配備: プール完成品を基地航空隊・空母・部隊装備へ（動員前でも既存プールは配備可） ---
    const deployAircraftFromPool = () => {
      Object.entries(pool.aircraft || {}).forEach(([airKey, cnt]) => {
        let left = Math.floor(cnt || 0);
        if (left <= 0 || factionAirRoom <= 0) return;
        const sp = airApi?.AIRCRAFT_TYPES?.[airKey];
        if (!sp) return;
        // 空母艦載機を優先。艦載適合カテゴリのみ（陸上爆撃機等を空母へ積まない）
        if (!sp.isSeaplane && !sp.isLarge && ['fighter', 'diveBomber', 'torpedoBomber', 'recon'].includes(sp.category)) {
          (strategicState.fleets || []).filter((f) => f.owner === side).forEach((f) => {
            (f.ships || []).filter((sh) => !sh.sunk).forEach((sh) => {
              if (left <= 0 || factionAirRoom <= 0) return;
              const sc = global.SolomonShips?.SHIP_CLASSES?.[sh.classKey];
              if (!['CV', 'CVL', 'CVE'].includes(sc?.role)) return;
              const cap = global.SolomonShips?.getShipEffectiveStats?.(sh)?.airCap || sc?.airCap || 0;
              const cur = Object.values(sh.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
              const move = Math.min(left, Math.max(0, cap - cur), factionAirRoom);
              if (move > 0) {
                if (!sh.airUnits) sh.airUnits = {};
                sh.airUnits[airKey] = (sh.airUnits[airKey] || 0) + move;
                left -= move; factionAirRoom -= move;
                global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, move);
              }
            });
          });
        }
        const bases = (strategicState.bases || []).filter((b) => deployableBase(b) && (b.airbaseLv || 0) > 0
          && (b.airType !== 'seaplane' || sp.isSeaplane) && (b.runwayDamage || 0) < 70)
          .sort((a, b) => ((b.airbaseLv || 0) - (a.airbaseLv || 0)));
        bases.forEach((b) => {
          if (left <= 0 || factionAirRoom <= 0) return;
          const cap = global.SolomonStrategicStockpile?.effectiveAirCap?.(b) ?? ((b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12));
          const cur = Object.values(b.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
          const fillTarget = atWar ? cap : Math.floor(cap * 0.65);
          const move = Math.min(left, Math.max(0, fillTarget - cur), factionAirRoom);
          if (move > 0) {
            airApi?.initBaseAirUnits?.(b);
            b.airUnits[airKey] = (b.airUnits[airKey] || 0) + move;
            left -= move; factionAirRoom -= move;
            global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, move);
          }
        });
        if (left <= 0) delete pool.aircraft[airKey]; else pool.aircraft[airKey] = left;
      });
    };
    const deployWeaponsFromPool = () => {
      Object.entries(pool.weapons || {}).forEach(([weaponKey, cnt]) => {
        let left = Math.floor(cnt || 0);
        if (left <= 0) return;
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[weaponKey]?.category;
        if (!cat) { delete pool.weapons[weaponKey]; return; }
        const allowed = stockApi.EQUIP_UNIT_CATEGORIES?.[cat] || null;
        (strategicState.bases || []).filter(deployableBase).forEach((b) => {
          (b.groundUnits || []).filter((u) => u.owner === side && !u.marching
            && (!allowed || allowed.includes(u.category || 'infantry'))).forEach((u) => {
            if (left <= 0) return;
            const heldCat = Object.entries(u.equipment || {})
              .reduce((a, [wk, c]) => a + (groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category === cat ? (c || 0) : 0), 0);
            const shortCat = global.SolomonHistorical?.equipmentShortfall?.(u)?.[cat] ?? Math.max(0, Math.round((u.manpower || 0) / 60) - heldCat);
            const capTotal = stockApi.equipUnitCap ? stockApi.equipUnitCap(u) : 160;
            const heldTotal = stockApi.equipHeldTotal ? stockApi.equipHeldTotal(u) : heldCat;
            const move = Math.min(left, shortCat, Math.max(0, capTotal - heldTotal));
            if (move > 0) {
              if (!u.equipment) u.equipment = {};
              u.equipment[weaponKey] = (u.equipment[weaponKey] || 0) + move;
              left -= move;
              stockApi.recalcEquipmentFill?.(u);
            }
          });
        });
        if (left <= 0) delete pool.weapons[weaponKey]; else pool.weapons[weaponKey] = left;
      });
    };
    // 旧式機の置換: 新型がプールへ届いた分だけ7年以上前の機種を退役させて配備枠を作る。
    // 先に退役だけ進めて航空戦力が崩壊しないよう、退役数は備蓄在庫で上限を切る。
    if ((allowOrder || side === 'UK') && (prodBases.length || side === 'UK')) {
      const yearNow = strategicState.eraYear || 1935;
      // 英国は置換優先: 5年以上前の機種を対象にし、新型到着分まで最古機種を退役させる。
      const replaceAge = side === 'UK'
        ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5) : 7;
      const retireCap = side === 'UK'
        ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.retirePerEvaluationCap ?? 24) : 12;
      let retireBudget = Math.min(retireCap, Object.values(pool.aircraft || {}).reduce((a, c) => a + Math.max(0, c || 0), 0));
      (strategicState.bases || []).filter((b) => b.owner === side && deployableBase(b)).forEach((b) => {
        Object.entries(b.airUnits || {}).forEach(([k, n]) => {
          if (retireBudget <= 0 || !(n > 0)) return;
          const sp = airApi?.AIRCRAFT_TYPES?.[k];
          if (!sp || (sp.build?.minYear || 1935) > yearNow - replaceAge) return;
          const newerExists = airCat.some((c) => c.airKey !== k
            && airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category === sp.category
            && (c.minYear || 1935) >= yearNow - 3);
          if (!newerExists) return;
          const retire = Math.min(retireBudget, Math.floor(n));
          if (retire > 0) {
            b.airUnits[k] -= retire;
            if (b.airUnits[k] <= 0) delete b.airUnits[k];
            retireBudget -= retire;
            factionAirRoom += retire;
            global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, -retire);
          }
        });
      });
    }
    deployAircraftFromPool();
    deployWeaponsFromPool();
    // 英国は現地工場を全て失っても本土枠（航空機・重装備）の発注を続ける。
    if ((!allowOrder && side !== 'UK') || (!prodBases.length && side !== 'UK')) return;

    // --- 発注: 役割別不足で機種・装備カテゴリを選ぶ（カタログ末尾単一化の解消） ---
    const queued = (strategicState.factoryQueue || []).filter((q) => q.owner === side);
    const ukQueued = side === 'UK' ? (ensureUkOffmap(strategicState)?.queue || []) : [];
    const queuedAir = queued.filter((q) => q.kind === 'aircraft').reduce((a, q) => a + (q.lotSize || 0), 0)
      + ukQueued.filter((j) => j.kind === 'aircraft').reduce((a, j) => a + (j.lotSize || 0), 0);
    const poolAir = Object.values(pool.aircraft || {}).reduce((a, c) => a + (c || 0), 0);
    const obsoleteAge = side === 'UK'
      ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5) : 7;
    const obsoleteAir = (strategicState.bases || []).filter((b) => b.owner === side)
      .reduce((a, b) => a + Object.entries(b.airUnits || {}).reduce((x, [k, n]) =>
        x + (((airApi?.AIRCRAFT_TYPES?.[k]?.build?.minYear || 1935) <= (strategicState.eraYear || 1935) - obsoleteAge) ? Math.max(0, n || 0) : 0), 0), 0);
    const replacementCap = side === 'UK'
      ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementDemandCap ?? 36) : 24;
    let airDemand = Math.max(0, factionAirRoom - queuedAir - poolAir) + Math.min(replacementCap, obsoleteAir);
    // 英国平時（1939年9月前）は本土枠でも増勢せず旧式置換分だけに絞る。
    if (side === 'UK' && !allowOrder) airDemand = Math.min(airDemand, Math.min(replacementCap, obsoleteAir));
    if (side === 'UK') {
      // 本土枠は資源制約を受けないため、東洋航空戦力の年代目標で需要に上限を付ける
      // （現地生産時代の到達水準を大きく超えて膨らませない）。
      const y = strategicState.eraYear || 1935;
      const ukAirTarget = y < 1939 ? 80 : y < 1941 ? 128 : y < 1942 ? 160 : y < 1944 ? 192 : 240;
      // 総数上限に達していても置換需要は残す（旧式退役→新型配備で総数を増やさず更新）
      airDemand = Math.min(airDemand,
        Math.max(0, ukAirTarget - factionAirTotal - queuedAir - poolAir) + Math.min(replacementCap, obsoleteAir));
    }
    const airRoleShare = { fighter: 0.38, diveBomber: 0.18, torpedoBomber: 0.16, levelBomber: 0.18, recon: 0.10 };
    const airByRole = {}, airByItem = {};
    const addAirCount = (key, n) => {
      const cat = airApi?.AIRCRAFT_TYPES?.[key]?.category || 'fighter';
      airByRole[cat] = (airByRole[cat] || 0) + Math.max(0, n || 0);
      airByItem[key] = (airByItem[key] || 0) + Math.max(0, n || 0);
    };
    (strategicState.bases || []).filter((b) => b.owner === side)
      .forEach((b) => Object.entries(b.airUnits || {}).forEach(([k, n]) => addAirCount(k, n)));
    (strategicState.fleets || []).filter((f) => f.owner === side)
      .forEach((f) => (f.ships || []).forEach((sh) => Object.entries(sh.airUnits || {}).forEach(([k, n]) => addAirCount(k, n))));
    Object.entries(pool.aircraft || {}).forEach(([k, n]) => addAirCount(k, n));
    queued.filter((q) => q.kind === 'aircraft').forEach((q) => addAirCount(q.itemKey, q.lotSize));
    ukQueued.filter((j) => j.kind === 'aircraft').forEach((j) => addAirCount(j.itemKey, j.lotSize));
    const airTargetTotal = Math.max(1, Math.min(Math.floor(factionAirCap * 0.85), crewCap));
    const aircraftScore = (c) => {
      const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey] || {};
      const capability = sp.category === 'fighter'
        ? (sp.airCombat || 0) * 1.5 + (sp.defense || 0) + (sp.speedKt || 0) / 9 + (sp.rangeNm || 0) / 90 + (sp.bombPower || 0) * 0.25
        : sp.category === 'recon'
          ? (sp.reconPower || 0) * 2.4 + (sp.reconWidthNm || 0) + (sp.rangeNm || 0) / 45 + (sp.defense || 0) + (sp.bombPower || 0) * 0.2
          : (sp.bombPower || 0) * 1.15 + (sp.penetration || 0) * 1.4 + (sp.antiShipHit || 0) * 55
            + (sp.defense || 0) + (sp.rangeNm || 0) / 70 + (sp.airCombat || 0) * 0.45;
      const cost = Math.max(80, (c.cost?.fuel || 100) + (c.cost?.ammo || 100) + (c.cost?.cement || 120));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * (side === 'UK' ? 0.09 : 0.045);
      // 型式が増えても最新型だけを量産せず、保有数の多い型は徐々に後回しにする。
      return capability * recency / Math.pow(cost, 0.28) / (1 + (airByItem[c.airKey] || 0) / 90);
    };
    const pickAircraft = (compat) => {
      const roles = [...new Set(compat.map((c) => airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category || 'fighter'))];
      const roleDeficit = (role) => (airTargetTotal * (airRoleShare[role] ?? 0.08)) - (airByRole[role] || 0);
      roles.sort((a, b) => roleDeficit(b) - roleDeficit(a));
      for (const role of roles) {
        if (roleDeficit(role) <= 0 && roles.length > 1) continue;
        const inRole = compat.filter((c) => (airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category || 'fighter') === role)
          .sort((a, b) => aircraftScore(b) - aircraftScore(a));
        if (inRole.length) return inRole[0];
      }
      return compat.slice().sort((a, b) => aircraftScore(b) - aircraftScore(a))[0] || null;
    };
    const groundShare = { artillery: 0.28, armor: 0.16, antiAir: 0.14, infantryWeapon: 0.20, logistics: 0.12, landingCraft: atWar ? 0.10 : 0.02, coastalArtillery: 0.04, heavyMachinery: 0.04 };
    const groundByCat = {}, groundByItem = {};
    let totalMen = 0;
    (strategicState.bases || []).filter((b) => b.owner === side).forEach((b) => {
      (b.groundUnits || []).filter((u) => u.owner === side).forEach((u) => {
        totalMen += Math.max(0, u.manpower || 0);
        Object.entries(u.equipment || {}).forEach(([wk, n]) => {
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
          groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, n || 0);
          groundByItem[wk] = (groundByItem[wk] || 0) + Math.max(0, n || 0);
        });
      });
    });
    Object.entries(pool.weapons || {}).forEach(([wk, n]) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, n || 0);
      groundByItem[wk] = (groundByItem[wk] || 0) + Math.max(0, n || 0);
    });
    queued.filter((q) => q.kind === 'ground').forEach((q) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[q.itemKey]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, q.lotSize || 0);
      groundByItem[q.itemKey] = (groundByItem[q.itemKey] || 0) + Math.max(0, q.lotSize || 0);
    });
    ukQueued.filter((j) => j.kind === 'ground').forEach((j) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[j.itemKey]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, j.lotSize || 0);
      groundByItem[j.itemKey] = (groundByItem[j.itemKey] || 0) + Math.max(0, j.lotSize || 0);
    });
    const groundTargetTotal = Math.max(60, Math.round(totalMen / 55));
    const poolByCat = {};
    Object.entries(pool.weapons || {}).forEach(([wk, n]) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
      poolByCat[cat] = (poolByCat[cat] || 0) + Math.max(0, n || 0);
    });
    const groundScore = (c) => {
      const sp = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey] || {};
      const capability = (sp.softAttack || 0) * 1.15 + (sp.hardAttack || 0) + (sp.airAttack || 0) * 0.9
        + (sp.coastalAttack || 0) * 0.45 + (sp.defense || 0) * 0.55 + (sp.armor || 0) * 0.7
        + (sp.towCap || 0) * 5 + (sp.buildPower || 0) * 0.8 + Math.max(0, (sp.speedMul || 1) - 0.8) * 5;
      const cost = Math.max(70, (c.cost?.fuel || 80) + (c.cost?.ammo || 80) + (c.cost?.cement || 100));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * 0.04;
      return Math.max(1, capability) * recency / Math.pow(cost, 0.30) / (1 + (groundByItem[c.weaponKey] || 0) / 75);
    };
    const pickGround = (usable) => {
      const year = strategicState.eraYear || 1935;
      const filtered = usable.filter((c) => {
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category;
        if ((poolByCat[cat] || 0) > 120) return false; // プール上限
        if (c.weaponKey === 'horse' || c.weaponKey.endsWith('_pack_horse')) {
          if ((pool.weapons.horse || 0) > 40) return false;
          if (year >= 1940 && usable.some((x) => x.weaponKey.includes('truck'))) return false; // 馬偏り抑制（国別トラック）
        }
        return true;
      });
      const list = filtered.length ? filtered : usable;
      const cats = [...new Set(list.map((c) => groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category || 'infantryWeapon'))];
      const deficit = (cat) => (groundTargetTotal * (groundShare[cat] ?? 0.05)) - (groundByCat[cat] || 0);
      cats.sort((a, b) => deficit(b) - deficit(a));
      for (const cat of cats) {
        if (deficit(cat) <= 0 && cats.length > 1) continue;
        const inCat = list.filter((c) => (groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category || 'infantryWeapon') === cat)
          .sort((a, b) => groundScore(b) - groundScore(a));
        if (inCat.length) return inCat[0];
      }
      return list[0] || null;
    };
    const topBases = prodBases.slice()
      .sort((a, b) => ((b.industry?.militaryFactory || 0) - (a.industry?.militaryFactory || 0)) || ((b.portLv || 0) - (a.portLv || 0)))
      .slice(0, 3);
    // 英国は現地工場数に依らず本土枠チャネル（最大3）で発注し、軽装備だけ現地工場を使う。
    const channels = side === 'UK' ? [0, 1, 2].map((idx) => ({ b: topBases[idx] || null, idx }))
      : topBases.map((b, idx) => ({ b, idx }));
    channels.forEach(({ b, idx }) => {
      if (b && (strategicState.factoryQueue || []).filter((q) => q.baseId === b.id && q.owner === side).length >= 1
        && side !== 'UK') return;
      const ukTransitBacklog = side === 'UK'
        ? (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.phase === 'transit')
          .reduce((a, j) => a + (j.tonnage || 0), 0) : 0;
      const ukBacklogOk = side !== 'UK' || ukTransitBacklog < ukOffmapShipping(strategicState).capacity * 1.5;
      const ukAirSlotFree = side !== 'UK'
        || (ukBacklogOk && ukOffmapBuildingCount(strategicState, 'aircraft') < ukOffmapSlotCap(strategicState, 'aircraft'));
      const wantAir = airDemand > 6 && airCat.length && (idx < 2 || !atWar) && ukAirSlotFree;
      if (wantAir) {
        const compat = airCat.filter((c) => (side === 'UK' || b.airType !== 'seaplane' || airApi?.AIRCRAFT_TYPES?.[c.airKey]?.isSeaplane)
          && (side !== 'UK' || ukOffmapAffordable(strategicState, 'aircraft', c))
          && productionCapLeft(c, c.airKey) > 0);
        const pick = compat.length ? pickAircraft(compat) : null;
        if (pick) {
          // 英国航空機は全て本土生産→輸送。現地工場では作らない。
          const res = side === 'UK' ? startUkOffmapJob(strategicState, 'aircraft', pick)
            : stockApi.startFactoryProduction(strategicState, b, 'aircraft', pick.airKey, side);
          if (res?.ok) {
            const cat = airApi?.AIRCRAFT_TYPES?.[pick.airKey]?.category || 'fighter';
            airByRole[cat] = (airByRole[cat] || 0) + (res.job.lotSize || pick.lotSize || 6);
            airByItem[pick.airKey] = (airByItem[pick.airKey] || 0) + (res.job.lotSize || pick.lotSize || 6);
            airDemand -= (res.job.lotSize || pick.lotSize || 6);
          }
          return;
        }
      }
      if (atWar && groundCat.length) {
        const ukPoolWeapons = side === 'UK'
          ? Object.values(pool.weapons || {}).reduce((a, c) => a + Math.max(0, c || 0), 0) : 0;
        const ukGroundHeld = Object.values(groundByCat).reduce((a, c) => a + Math.max(0, c || 0), 0);
        const ukGroundDemandOk = side !== 'UK'
          || (ukPoolWeapons < 150 && ukGroundHeld < groundTargetTotal * 1.15);
        const ukHeavySlotFree = side !== 'UK'
          || (ukBacklogOk && ukGroundDemandOk
            && ukOffmapBuildingCount(strategicState, 'ground') < ukOffmapSlotCap(strategicState, 'ground'));
        const localFree = Boolean(b) && (strategicState.factoryQueue || [])
          .filter((q) => q.baseId === b.id && q.owner === side).length < 1;
        const usable = groundCat.filter((c) => {
          if (productionCapLeft(c, c.weaponKey) <= 0) return false;
          if (side !== 'UK') return true;
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category;
          // 重装備は本土枠、軽装備（歩兵火器・輜重）はインド現地工場。
          return isUkHeavyGroundCategory(cat)
            ? (ukHeavySlotFree && ukOffmapAffordable(strategicState, 'ground', c))
            : (localFree && ukGroundDemandOk);
        });
        if (!usable.length) return;
        const pick = pickGround(usable);
        if (!pick) return;
        const pickCat = groundApi?.GROUND_WEAPON_TYPES?.[pick.weaponKey]?.category;
        const res = side === 'UK' && isUkHeavyGroundCategory(pickCat)
          ? startUkOffmapJob(strategicState, 'ground', pick)
          : (b ? stockApi.startFactoryProduction(strategicState, b, 'ground', pick.weaponKey, side) : { ok: false });
        if (res?.ok) {
          const cat = pickCat || 'infantryWeapon';
          groundByCat[cat] = (groundByCat[cat] || 0) + (res.job.lotSize || pick.lotSize || 4);
          groundByItem[pick.weaponKey] = (groundByItem[pick.weaponKey] || 0) + (res.job.lotSize || pick.lotSize || 4);
          poolByCat[cat] = (poolByCat[cat] || 0) + (res.job.lotSize || pick.lotSize || 4);
        }
      }
    });
  }

  // 3b. 輸入・供与による補充（軍需工場のない蘭印・仏印・タイと、生産基盤の小さい豪州）
  // 平時は輸入購入、共通の敵と交戦中は供与（レンドリース型）で厚くなり、
  // 供給国と交戦・供給国の輸出枠在庫枯渇・船腹低下で細る。減耗のみにならないための経路。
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
    // 受入国が供給国の敵と同盟・共同交戦している場合（日本同盟タイへの米供与等）は遮断する。
    // 逆に供給国が受入国の敵と同盟している場合も同様。
    const alliedWithEnemy = others.some((o) =>
      (hist.isWarPair(supplier, o, strategicState) && hist.isAlliedPair?.(side, o, strategicState))
      || (hist.isWarPair(side, o, strategicState) && hist.isAlliedPair?.(supplier, o, strategicState)));
    if (alliedWithEnemy) return 0;
    const commonEnemy = others.some((o) => hist.isWarPair(side, o, strategicState) && hist.isWarPair(supplier, o, strategicState));
    if (commonEnemy) return 1.15;
    const sideAtWar = others.some((o) => hist.isWarPair(side, o, strategicState));
    const supplierAtWar = others.some((o) => hist.isWarPair(supplier, o, strategicState));
    if (sideAtWar && !supplierAtWar) return 0.45; // 中立国の輸出制限
    if (supplierAtWar) return 0.55; // 供給国自身の戦時需要
    return 0.75; // 平時輸入
  }
  // 供給国の供与原資: 工作機械輸出枠在庫。プールを持たない供給国（タイへの日本等）は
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
    const playerSide = strategicState.playerSide || 'JP';
    const scored = suppliers.filter((supplier) => supplier !== playerSide
      || global.SolomonHistorical?.isAlliedPair?.(side, supplier, strategicState)).map((supplier) => ({ // プレイヤー国は同盟供与の場合のみ原資を引く
      supplier,
      factor: importSupplyFactor(strategicState, side, supplier),
      stock: supplierMachineToolStock(strategicState, supplier).stock,
      // プレイヤーの工作機械は外交画面で設定した供与上限の範囲内だけ消費する（無断消費の解消）
      aidRemaining: supplier === playerSide
        ? (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) : Infinity
    })).filter((x) => x.factor > 0 && x.stock >= IMPORT_POOL_COST && x.aidRemaining >= IMPORT_POOL_COST
      // 英国供与は東洋配分原資の工作機械も同じ勘定から引くため、枯渇時は供与元になれない
      && (x.supplier !== 'UK'
        || (ensureUkOffmap(strategicState)?.stock?.machineTools || 0) >= UK_OFFMAP.supplyAidMachineTools))
      .sort((a, b) => b.factor - a.factor);
    if (!scored.length) {
      const aidBlocked = suppliers.includes(playerSide)
        && global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState)
        && importSupplyFactor(strategicState, side, playerSide) > 0
        && supplierMachineToolStock(strategicState, playerSide).stock >= IMPORT_POOL_COST
        && (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) < IMPORT_POOL_COST;
      return { side, factor: 0, delivered: 0, reason: aidBlocked ? 'aidCap' : 'noSupplierStock' };
    }
    const { supplier, factor } = scored[0];
    // 原資が薄いほど減衰（30で0.5倍、60以上で等倍）
    const poolMul = Math.min(1, 0.5 + scored[0].stock / 120);
    rec.credit = Math.min(1.5, rec.credit + (IMPORT_BASE_RATE[side] || 0.25) * factor * shippingMul * poolMul);
    if (rec.credit < 1) return { side, supplier, factor, credit: rec.credit, delivered: 0 };

    const airCat = world.getAvailableAircraftCatalog?.(strategicState, side) || [];
    if (!airCat.length) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    const capOf = (b) => global.SolomonStrategicStockpile?.effectiveAirCap?.(b) ?? ((b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12));
    const totalCap = ownBases.reduce((a, b) => a + capOf(b), 0);
    const poolAir = Object.values(global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side)?.aircraft || {})
      .reduce((a, v) => a + Math.max(0, v || 0), 0);
    const queuedAir = (strategicState.factoryQueue || []).filter((q) => q.owner === side && q.kind === 'aircraft')
      .reduce((a, q) => a + Math.max(0, q.lotSize || 0), 0);
    // 工場生産と輸入の二重経路（豪州等）は需要上限で抑制する
    const totalAir = ownBases.reduce((a, b) => a + Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0), 0)
      + poolAir + queuedAir;
    const sideAtWar = (getLogi().ALL_FACTIONS || []).some((o) => o !== side && global.SolomonHistorical?.isWarPair?.(side, o, strategicState));
    if (totalAir >= totalCap * (sideAtWar ? 0.85 : 0.65)) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    const compatibleBases = ownBases.filter((b) => (b.iron || 0) > 0 && (b.ammo || 0) > 0
      && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side)
      && airCat.some((c) => b.airType !== 'seaplane' || airApi?.AIRCRAFT_TYPES?.[c.airKey]?.isSeaplane));
    if (!compatibleBases.length) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    const target = compatibleBases.slice().sort((a, b) => {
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
      // 他国専用の国内組立機（ホークII/III等）は輸入補充の対象にしない（総数上限の迂回防止）
      if (sp?.procurement?.assemblyOnly && sp.procurement.owner && sp.procurement.owner !== side) return false;
      // 供与機は供給国が今回の供給元の場合のみ届く（日本供与機が米供給で届かない）
      if (sp?.procurement?.mode === 'aid' && sp.procurement.supplier && sp.procurement.supplier !== supplier) return false;
      if (world.limitedCapRoom && world.limitedCapRoom(strategicState, side, 'aircraft', c.airKey) <= 0) return false;
      return target.airType !== 'seaplane' || sp?.isSeaplane;
    });
    if (!compatible.length) return { side, supplier, factor, credit: rec.credit, delivered: 0 };
    // 機種選択: 既存配備機種に整備共通化ボーナスを与えつつ、能力・年代で評価する。
    // カタログ先頭固定だと新型（バッファロー以降等）が永遠に選ばれないため。
    const yearNow = strategicState.eraYear || 1935;
    const airScore = (c) => {
      const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey] || {};
      const power = (sp.airCombat || 0) * 2 + (sp.bombPower || 0) * 0.6 + (sp.reconPower || 0) * 1.5 + (sp.defense || 0);
      const recency = Math.max(0, 6 - Math.max(0, yearNow - (sp.build?.minYear || 1935)) * 1.2);
      const commonality = (target.airUnits?.[c.airKey] || 0) > 0 ? 10 : 0;
      return power + recency + commonality;
    };
    const pick = compatible.slice().sort((a, b) => airScore(b) - airScore(a))[0];
    global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
    const crewRoom = global.SolomonStrategicStockpile?.aircrewSupportedDeploy
      ? global.SolomonStrategicStockpile.aircrewSupportedDeploy(strategicState, side) : 0;
    const delivered = Math.max(0, Math.min(4, room, Math.round(4 * materialMul), crewRoom, world.limitedCapRoom ? world.limitedCapRoom(strategicState, side, 'aircraft', pick.airKey) : Infinity));
    if (delivered <= 0) return { side, supplier, factor, credit: rec.credit, delivered: 0, reason: 'noAircrew' };
    rec.credit -= 1;
    rec.totalAircraft += delivered;
    rec.lastSupplier = supplier;
    consumeSupplierMachineTools(strategicState, supplier, IMPORT_POOL_COST);
    let aidConsumed = 0;
    if (supplier === playerSide) {
      const aid = global.SolomonHistorical?.consumeAllyAid?.(strategicState, side, IMPORT_POOL_COST);
      aidConsumed = aid?.ok ? IMPORT_POOL_COST : 0;
    }
    if (supplier === 'UK') {
      // 統合勘定: 供与の工作機械は東洋補充・商船建造と同じ原資プールからも引く
      const o = ensureUkOffmap(strategicState);
      if (o) {
        o.stock.machineTools = Math.max(0, (o.stock.machineTools || 0) - UK_OFFMAP.supplyAidMachineTools);
        o.spent.machineTools = (o.spent.machineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
        o.spent.aidMachineTools = (o.spent.aidMachineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
      }
    }
    target.iron = Math.max(0, (target.iron || 0) - Math.min(target.iron || 0, 40));
    target.ammo = Math.max(0, (target.ammo || 0) - Math.min(target.ammo || 0, 30));
    airApi?.initBaseAirUnits?.(target);
    target.airUnits[pick.airKey] = (target.airUnits[pick.airKey] || 0) + delivered;
    global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, delivered);
    world.commitLimitedCap?.(strategicState, side, 'aircraft', pick.airKey, delivered);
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
    {
      const year = strategicState.eraYear || 1935;
      const defaultKey = year >= 1942 ? 'bofors_40mm' : 'cn_20mm_aa';
      let key = defaultKey;
      let toUnit = 0;
      if (unit) {
        if (!unit.equipment) unit.equipment = {};
        const existingKeys = Object.entries(unit.equipment).filter(([, v]) => (v || 0) > 0);
        const groundApi = global.SolomonGround;
        const allowedFor = (k) => {
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[k]?.category;
          const allowed = global.SolomonStrategicStockpile?.EQUIP_UNIT_CATEGORIES?.[cat] || null;
          return !allowed || allowed.includes(unit.category || 'infantry');
        };
        // 生産終了済みの既存装備は輸入・供与でも新規補充しない（終了年の迂回防止）。
        // 自陣営カタログに無い供与・汎用装備は調達期間・既定装備の抽象として残す。
        const productionOpenForImport = (k) => {
          const entry = world.getProductionWindow?.('ground', k, side)
            || world.getProductionWindow?.('ground', k, null);
          return !entry || !Number.isFinite(entry.maxYear) || year <= entry.maxYear;
        };
        const suitable = existingKeys.filter(([k]) => allowedFor(k) && productionOpenForImport(k))
          .sort((a, b) => (b[1] || 0) - (a[1] || 0));
        // 既存装備がなければ自陣営カタログ（解禁済み）から選ぶ。蘭仏固有装備が輸入で届く経路。
        // 自陣営カタログが無い陣営（豪州等）は従来の既定装備にフォールバックする。
        const ownGround = (world.getAvailableGroundCatalog?.(strategicState, side) || [])
          .filter((c) => allowedFor(c.weaponKey))
          .sort((a, b) => {
            const ga = groundApi?.GROUND_WEAPON_TYPES?.[a.weaponKey] || {}, gb = groundApi?.GROUND_WEAPON_TYPES?.[b.weaponKey] || {};
            const score = (g) => (g.softAttack || 0) + (g.hardAttack || 0) + (g.airAttack || 0) + (g.coastalAttack || 0) * 0.5
              + Math.max(0, 6 - Math.max(0, yearNow - (g.build?.minYear || 1935)) * 1.2);
            return score(gb) - score(ga);
          });
        key = suitable.length ? suitable[0][0] : (ownGround.length ? ownGround[0].weaponKey : defaultKey);
        if (allowedFor(key)) toUnit = Math.max(0, Math.min(3, equipmentCapOf(unit) - equipmentTotalOf(unit)));
        if (toUnit > 0) {
          unit.equipment[key] = (unit.equipment[key] || 0) + toUnit;
          global.SolomonStrategicStockpile?.recalcEquipmentFill?.(unit);
        }
      }
      const surplus = 3 - toUnit;
      if (surplus > 0) {
        const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side);
        if (pool) pool.weapons[key] = (pool.weapons[key] || 0) + surplus;
      }
      equipmentDelivered = toUnit;
      rec.totalEquipment += equipmentDelivered;
      rec.totalEquipmentPooled = (rec.totalEquipmentPooled || 0) + surplus;
    }
    getEcon().syncBaseFuelTotal?.(target);
    return { side, supplier, factor, credit: rec.credit, delivered, equipmentDelivered, baseId: target.id, airKey: pick.airKey, aidConsumed };
  }

  // 河川艦艇を含む艦隊か（河川港第2段階2a。純河川だけでなく海洋艦との
  // 混成艦隊も、河川艦艇が外洋航行不可のため通常出撃・護衛・迎撃・哨戒・
  // 侵攻には出さず、帰投のみ行う。判定は logistics の公開APIに寄せる）
  const fleetHasRiverineShips = (f) => {
    const logi = getLogi();
    if (logi.fleetRiverineShips) return logi.fleetRiverineShips(f).length > 0;
    return (f?.ships || []).some((sh) => !sh.sunk && global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.riverine);
  };
  // 帰投計画が全候補港で失敗したときの再試行間隔（ターン）。艦隊運用は
  // 3ターン輪番のため約2回分空け、毎回の全港Dijkstraを避ける。
  // 保持先は艦隊の aiRiverineHomeRetryTurn（数値のみ）。セーブは艦隊
  // オブジェクトの展開保存なのでそのまま残り、旧セーブでは未定義＝
  // 即時再試行として読める。成功・入港時は削除して保存容量を増やさない。
  const RIVERINE_HOME_RETRY_TURNS = 6;

  // 河川港第3段階3a AI艦隊分離（2026-12-23）:
  // AI陣営の混成艦隊（河川艦艇＋海洋艦）は、河川艦艇の外洋航行不可に
  // 引きずられて艦隊全体が帰投のみになる（第2段階2a）ため、AIターン
  // 冒頭（侵攻処理の前）に二分割する。海洋艦＝本隊（元のID・名前・
  // 停泊・waypoint・侵攻作戦・積載部隊・貨物・機材を保持）、河川艦艇＝
  // 新艦隊（停泊地・海域・mission・stance・intelを引き継ぐ）。
  // 既存 splitFleet は停泊状態が落ちる・貨物で拒否・修理中拒否・
  // mission/intel非引継ぎのため使わず、AI専用処理をここに新設する。
  // 初期配備は分けず、初回AIターンで解く（史実編成の表示と旧セーブを
  // 同じ経路で処理する）。プレイヤー艦隊は自動分離しない。
  // 定期輸送船団（配備予約中の艦を含む）・海戦判断待ち参加艦隊・
  // 戦域離脱中は後回し。修理・改装中の河川艦艇は工事港に停泊中なら
  // 工事継続で分離可、それ以外は後回し。燃料は隻数比按分（合計保存）、
  // 弾薬・真水は%複写。条約港停泊中だった場合、海洋艦側は資格
  // （河川艦艇含有）を失うので停泊を引き継がず出港・帰投し、河川側は
  // 条約港停泊を継続する。分離後は両艦隊とも再試行印を消し、同ターン
  // の侵攻・艦隊運用で即時再計画できる状態にする。
  let riverineSplitSeq = 0;
  function runAiRiverineFleetSeparation(strategicState, side, logs = []) {
    const logi = getLogi(), shipApi = global.SolomonShips;
    if (!strategicState || !shipApi || side === (strategicState.playerSide || 'JP')) return [];
    const turn = strategicState.currentTurn || 1;
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const encounterFleetIds = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const isRiverine = (sh) => Boolean(shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    const oceanFleetType = (ships) => {
      const roles = ships.map((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.role || 'DD');
      if (roles.some((r) => ['CV', 'CVL', 'CVE'].includes(r))) return 'CV';
      if (roles.includes('TP')) return 'TP';
      for (const r of ['BB', 'CA', 'CL', 'DD']) if (roles.includes(r)) return r;
      if (roles.some((r) => ['AMC', 'CS', 'AV'].includes(r))) return 'CA';
      if (roles.some((r) => ['LSV', 'AO', 'AR', 'AF'].includes(r))) return 'TP';
      return 'DD';
    };
    const split = [];
    // 分離で艦隊一覧が増えるため、対象は開始時点の複写で回す
    [...(strategicState.fleets || [])].forEach((fleet) => {
      if (fleet.owner !== side || fleet.withdrawDest || fleet.aiRiverBlockade
        || routeFleetIds.has(fleet.id) || encounterFleetIds.has(fleet.id)) return; // 封鎖ミッション中は分離しない（3b）
      const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
      const riverine = alive.filter(isRiverine);
      const ocean = alive.filter((sh) => !isRiverine(sh));
      if (!riverine.length || !ocean.length) return;
      if (alive.some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach)) return;

      const dockBase = fleet.dockedBaseId
        ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
      // 修理・改装中の艦は、工事港に友好停泊を継続できる側だけ分離可
      // （2026-12-23監査: 条約港・非友好港・入港不可港で分離すると、
      // 工事側は移動も工事進行もできず永久に詰む。海洋艦側も同じ）。
      const jobSideOk = (ships) => {
        if (!ships.some((sh) => sh.repairJob || sh.refitJob)) return true;
        if (!dockBase || !(dockBase.owner === side
          || logi.isAlliedFaction?.(dockBase.owner, side))) return false;
        const probe = { owner: side, lat: fleet.lat, lon: fleet.lon, ships };
        if (!logi.canFleetDock?.(probe, dockBase).ok) return false;
        return ships.every((sh) => {
          const job = sh.repairJob || sh.refitJob;
          if (!job) return true;
          if (job.baseId !== dockBase.id) return false;
          const preset = sh.refitJob
            ? shipApi.REFIT_PRESETS?.[sh.refitJob.presetKey] : null;
          return !preset?.requiresDockyard
            || (dockBase.isDockyard && (dockBase.portLv || 0) >= 4);
        });
      };
      if (!jobSideOk(riverine) || !jobSideOk(ocean)) return;
      // 積載は海洋艦側に残るため、分離後の容量を超える場合は後回し
      // （河川艦艇の即席輸送枠が消えて容量不変条件が壊れる。監査）
      const oceanProbe = { ...fleet, ships: ocean };
      const oceanCap = logi.getFleetCargoCapacity?.(oceanProbe);
      if (oceanCap) {
        const troopMen = (fleet.troopLoad || [])
          .reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const cargoWeight = logi.getFleetUsedCargoWeight?.(fleet) || 0;
        if (troopMen > (oceanCap.maxTroops || 0)
          || cargoWeight > (oceanCap.maxSupply || 0)) return;
      }
      // 洋上分離は河川側が帰投計画を引ける場合だけ（沿岸上限の外で
      // 分離すると河川側が永久漂流する。停泊中は停泊資格で判定済み）
      if (!dockBase) {
        const riverProbe = { owner: side, lat: fleet.lat, lon: fleet.lon, ships: riverine };
        const homes = (strategicState.bases || [])
          .filter((b) => b.isPort !== false && (b.portLv || 0) >= 1
            && logi.canFleetDock?.(riverProbe, b).ok
            && (b.owner === side || b.accessOwner === side
              || logi.isAlliedFaction?.(b.owner, side)
              || logi.canFleetTreatyDock?.(strategicState, riverProbe, b)))
          .sort((a, b) => logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
            - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon))
          .slice(0, 8);
        const canHome = homes.some((b) =>
          logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) <= 30
          || logi.planFleetRouteToBase?.(strategicState, riverProbe, b).ok);
        if (!canHome) return;
      }
      const wasTreatyDock = Boolean(dockBase && logi.canFleetTreatyDock?.(strategicState, fleet, dockBase));
      const ratio = riverine.length / alive.length;
      // 燃料按分は合計保存を優先する（0・1・負数・上限超過の異常値でも
      // 水増し・負燃料を作らない。2026-12-23監査）
      const finiteOr = (v, dflt) => (Number.isFinite(Number(v)) && v !== null && v !== ''
        ? Number(v) : dflt);
      const totalMaxFuel = Math.max(0, Math.round(finiteOr(fleet.maxFuel, 1000)));
      const riverMaxFuel = totalMaxFuel >= 2
        ? Math.max(1, Math.min(totalMaxFuel - 1, Math.round(totalMaxFuel * ratio)))
        : Math.round(totalMaxFuel * ratio);
      const totalFuel = Math.max(0, Math.min(totalMaxFuel,
        Math.round(finiteOr(fleet.fuel, 0))));
      const riverFuel = Math.min(riverMaxFuel, Math.round(totalFuel * ratio));
      const totalBaseFuel = Math.max(0, Math.round(finiteOr(fleet.baseFuelPerHour, 10)));
      const riverBaseFuel = totalBaseFuel >= 2
        ? Math.max(1, Math.min(totalBaseFuel - 1, Math.round(totalBaseFuel * ratio)))
        : Math.round(totalBaseFuel * ratio);
      let riverId;
      do {
        riverId = `${fleet.id}_river_${turn}_${++riverineSplitSeq}`;
      } while ((strategicState.fleets || []).some((f) => f.id === riverId));
      const clonePlain = (v) => (v ? JSON.parse(JSON.stringify(v)) : undefined);
      // 名前欠落・再分離でも「undefined」や「（河川部隊）（河川部隊）」を
      // 作らない（2026-12-23監査）
      const baseName = String(fleet.name || fleet.short || '艦隊')
        .replace(/(?:（河川部隊）)+$/, '');
      const baseShort = String(fleet.short || fleet.name || '艦隊')
        .replace(/(?:河川隊)+$/, '');
      const riverFleet = {
        id: riverId, name: `${baseName}（河川部隊）`, short: `${baseShort}河川隊`,
        owner: side, type: 'PB',
        formation: fleet.formation === 'ring' ? 'double_column' : (fleet.formation || 'double_column'),
        spawnTurn: fleet.spawnTurn ?? turn, lat: fleet.lat, lon: fleet.lon,
        strategicZoneId: fleet.strategicZoneId, dockedBaseId: null,
        speedMode: fleet.speedMode || 'cruise', radioSilence: fleet.radioSilence !== false,
        fuel: riverFuel, maxFuel: riverMaxFuel,
        ammoPct: fleet.ammoPct ?? 100, waterPct: fleet.waterPct ?? 100,
        baseFuelPerHour: riverBaseFuel, ecoFuelMultiplier: fleet.ecoFuelMultiplier ?? 0.55,
        maxFuelMultiplier: fleet.maxFuelMultiplier || 1.8,
        ...(fleet.maxShips ? { maxShips: fleet.maxShips } : {}),
        ...(fleet.mission ? { mission: fleet.mission } : {}),
        ...(fleet.stance ? { stance: fleet.stance } : {}),
        ...(fleet.portOpDoneTurn !== undefined ? { portOpDoneTurn: fleet.portOpDoneTurn } : {}),
        ...(fleet.aiLastReconTurn !== undefined ? { aiLastReconTurn: fleet.aiLastReconTurn } : {}),
        zigzag: Boolean(fleet.zigzag), aswSweepMode: Boolean(fleet.aswSweepMode),
        tacticalCommand: false, cargoLoad: null, equipmentCargo: null, troopLoad: null,
        waypoints: [], collisionIsland: null, withdrawDest: null,
        knownBy: clonePlain(fleet.knownBy) || {}, intel: clonePlain(fleet.intel),
        ships: riverine
      };

      // 本隊（海洋艦）: ID・名前・waypoint・侵攻作戦・積載はそのまま。
      // 撃沈艦は本隊に残す（splitFleet と同じ扱い）。
      fleet.ships = [...ocean, ...(fleet.ships || []).filter((sh) => sh.sunk)];
      fleet.maxFuel = totalMaxFuel - riverMaxFuel;
      fleet.fuel = Math.max(0, Math.min(fleet.maxFuel, totalFuel - riverFuel));
      fleet.baseFuelPerHour = totalBaseFuel - riverBaseFuel;
      if (!['TP', 'SS'].includes(fleet.type)) fleet.type = oceanFleetType(ocean);
      if (fleet.type === 'TP') {
        fleet.tacticalCommand = Boolean(fleet.tacticalCommand) && Boolean(logi.hasConvoyEscortShip?.(fleet));
      }
      delete fleet.aiRiverineHomeRetryTurn;

      // 停泊の引き継ぎ判定。友好港で遡航区分内なら両艦隊とも停泊継続。
      // 条約港は河川側だけが資格を持つ。入港不可の停泊（遡航区分超過・
      // 非友好港の旧セーブ等）は該当側だけ解除する。
      const friendlyDock = Boolean(dockBase && (dockBase.owner === side
        || dockBase.accessOwner === side || logi.isAlliedFaction?.(dockBase.owner, side)));
      const riverDockValid = Boolean(dockBase && logi.canFleetDock?.(riverFleet, dockBase).ok
        && (friendlyDock || logi.canFleetTreatyDock?.(strategicState, riverFleet, dockBase)));
      riverFleet.dockedBaseId = riverDockValid ? dockBase.id : null;
      const oceanDockValid = Boolean(dockBase && !wasTreatyDock && friendlyDock
        && logi.canFleetDock?.(fleet, dockBase).ok);
      if (!dockBase && fleet.dockedBaseId) fleet.dockedBaseId = null; // 消えた停泊先
      if (dockBase && !oceanDockValid) {
        fleet.dockedBaseId = null;
        // 侵攻作戦中・航路保持中はその計画を優先し、帰投航路で上書きしない
        if (!fleet.aiInvasionTargetId && !fleet.waypoints?.length) {
          // 帰投は河川via経路を含む計画経由を優先する（内陸河川港・
          // 条約港から海路直行生成すると陸地を横断する。2026-12-23監査）
          const homeCandidates = (strategicState.bases || [])
            .filter((b) => b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 1
              && (b.owner === side || logi.isAlliedFaction?.(b.owner, side)))
            .sort((a, b) => ((b.owner === side) - (a.owner === side))
              || ((b.portLv || 0) >= 2) - ((a.portLv || 0) >= 2)
              || logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
                - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon))
            .slice(0, 10);
          let routed = false;
          for (const home of homeCandidates) {
            if (logi.calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) <= 30) {
              fleet.dockedBaseId = home.id; fleet.lat = home.lat; fleet.lon = home.lon;
              fleet.waypoints = []; routed = true; break;
            }
            const plan = logi.planFleetRouteToBase?.(strategicState, fleet, home);
            if (plan?.ok) { fleet.waypoints = plan.waypoints; routed = true; break; }
          }
          if (!routed && homeCandidates[0] && !dockBase.riverPort) {
            // 沿岸・海洋港からのみ海路生成へフォールバックする
            const home = homeCandidates[0];
            fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
              [fleet.lat, fleet.lon], [home.lat, home.lon]) || [[home.lat, home.lon]];
          }
        }
      }
      // 索敵推定の写し（2026-12-23判断待ち）: 混成艦隊の推定隻数を
      // 両艦隊へそのまま写すと合計が水増しされるため、隻数比で按分
      // する（推定役割・誤認メモは分離で無効化し再索敵で更新させる）。
      const scaleIntel = (fl, share) => {
        Object.values(fl.intel || {}).forEach((intel) => {
          if (!intel || typeof intel !== 'object') return;
          if (Number.isFinite(intel.estimatedCount) && intel.estimatedCount > 0) {
            intel.estimatedCount = Math.max(1, Math.round(intel.estimatedCount * share));
          }
          intel.estimatedRoles = '';
          intel.misidentifiedNote = '';
        });
      };
      scaleIntel(riverFleet, ratio);
      scaleIntel(fleet, 1 - ratio);
      logi.ensureFleetIntel?.(riverFleet);
      strategicState.fleets.push(riverFleet);
      split.push({ fleet, riverineFleet: riverFleet });
      // 敵・中立陣営の内部編成変更は情報公開範囲を超えるため、同盟陣営だけ知らせる
      if (logi.isAlliedFaction?.(side, strategicState.playerSide || 'JP')) {
        logs.push(`【艦隊再編】${logi.ownerLabel?.(side) || side}の${fleet.short}は河川艦艇（${riverine.map((sh) => sh.name).join('・')}）を${riverFleet.short}として切り離し、海洋艦は通常運用へ戻りました。`);
      }
    });
    return split;
  }

  // 4. AIの単艦新造艦統合＆艦隊戦略移動
  function runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth) {
    const logi = getLogi(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    if (!ownFleets.length) return;

    // 同じ港に入港中の小規模艦隊を主力艦隊へ統合（艦数上限まで）。
    // 河川艦艇と海洋艦は統合で混ぜない（混成艦隊を新規発生させると
    // その艦隊全体が帰投のみになってしまう。純河川同士・海洋艦同士は可）
    const mixesRiverineAndOcean = (a, b) => {
      const ships = [...(a?.ships || []), ...(b?.ships || [])].filter((sh) => !sh.sunk);
      return ships.some((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine)
        && ships.some((sh) => !shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    };
    const mainFleets = ownFleets.filter((f) => f.type !== 'TP' && f.type !== 'SS');
    const tinyFleets = ownFleets.filter((f) => f.dockedBaseId && f.type !== 'TP' && f.type !== 'SS' && !f.aiInvasionTargetId && !f.aiRiverBlockade
      && !(f.ships || []).some((sh) => sh.pendingConvoyRouteId)
      && (f.ships || []).filter((s) => !s.sunk).length <= 2);
    tinyFleets.forEach((tf) => {
      // 統合済みで艦隊一覧から消えた艦隊を再度統合先にしない（小規模艦隊
      // 同士が互いに吸収し合い、両方とも一覧から消える事故の防止）
      if (!(strategicState.fleets || []).includes(tf)) return;
      const host = mainFleets.find((mf) => mf.id !== tf.id && mf.dockedBaseId === tf.dockedBaseId && !mf.aiInvasionTargetId && !mf.aiRiverBlockade
        && !(mf.ships || []).some((sh) => sh.pendingConvoyRouteId)
        && (strategicState.fleets || []).includes(mf)
        && (mf.ships || []).filter((s) => !s.sunk).length <= 10 && !mixesRiverineAndOcean(mf, tf));
      if (host) shipApi.mergeFleets?.(host, tf, strategicState);
    });

    const ownPorts = (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 2);
    // 帰投候補港。河川艦艇を含む艦隊は、遡航区分内で入港可な自軍河川港と
    // 港Lv1の海洋港も候補に含める（帰れる港を少しでも増やす。中止帰投と
    // 同じ下限）。非含有艦隊は従来どおり港Lv2以上の海洋港のみ。
    const homePortsFor = (f) => {
      if (!fleetHasRiverineShips(f)) return ownPorts.slice();
      return (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false
        && (b.portLv || 0) >= 1 && (!b.riverPort || logi.canFleetDock(f, b).ok));
    };
    // 帰投。河川艦艇を含む艦隊は候補港を距離順に全件試し、計画経由
    // （planFleetRouteToBase）を必須とする。全滅時は直線・海路生成へ
    // フォールバックせず現位置で待機し、再試行間隔を空ける。
    // 非含有艦隊は従来どおり最寄り港へ海路生成で戻る。
    const sailHome = (f) => {
      const candidates = homePortsFor(f)
        .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon));
      if (!fleetHasRiverineShips(f)) {
        const home = candidates[0];
        if (!home) return false;
        if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 30) {
          f.dockedBaseId = home.id; f.lat = home.lat; f.lon = home.lon;
          return true;
        }
        f.dockedBaseId = null;
        // 河川港圏内（内陸）からは計画経由を優先し陸地横断を避ける（監査）
        const nearRiverPort = (strategicState.bases || []).some((b) => b.riverPort
          && logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 45);
        if (nearRiverPort) {
          for (const cand of candidates.slice(0, 10)) {
            const plan = logi.planFleetRouteToBase?.(strategicState, f, cand);
            if (plan?.ok) { f.waypoints = plan.waypoints; return true; }
          }
        }
        f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat, f.lon], [home.lat, home.lon]) || [[home.lat, home.lon]];
        return true;
      }
      const turn = strategicState.currentTurn || 1;
      if (!Number.isFinite(f.aiRiverineHomeRetryTurn) || f.aiRiverineHomeRetryTurn > turn + 60) {
        delete f.aiRiverineHomeRetryTurn; // 異常値セーブで永久待機しない
      }
      if ((f.aiRiverineHomeRetryTurn || 0) > turn) return false; // 再試行間隔中は待機
      for (const home of candidates) {
        if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 30) {
          f.dockedBaseId = home.id; f.lat = home.lat; f.lon = home.lon; f.waypoints = [];
          delete f.aiRiverineHomeRetryTurn;
          return true;
        }
        const plan = logi.planFleetRouteToBase(strategicState, f, home);
        if (plan.ok) {
          f.dockedBaseId = null; f.waypoints = plan.waypoints;
          delete f.aiRiverineHomeRetryTurn;
          return true;
        }
      }
      f.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
      return false;
    };
    const enemyFleets = (strategicState.fleets || []).filter((f) => !f.dockedBaseId && logi.areFactionsAtWar?.(side, f.owner, eraYear, eraMonth) && (f.ships || []).some((s) => !s.sunk));
    const priorityZones = (world.STRATEGIC_SEA_ZONES || []).filter((z) => (doctrine.priorityZones || []).includes(z.id));

    const routeFleetIds = new Set((strategicState.autoConvoys || []).filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    // 要請（第2段階）: 護衛協力は船団への随伴を、戦力温存・防衛は出撃抑制を優先する
    const allyShipOps = allyReq(strategicState, side, 'shipping');
    const allyMilOps = allyReq(strategicState, side, 'military');
    const convoyFleets = (strategicState.fleets || []).filter((cf) => routeFleetIds.has(cf.id)
      && (cf.owner === side || cf.owner === (strategicState.playerSide || 'JP')));
    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side || f.aiInvasionTargetId || f.aiRiverBlockade) return; // 侵攻・河川封鎖作戦中の艦隊は通常運用で転進させない
      if (routeFleetIds.has(f.id)) return; // 定期・都度輸送船団は航路処理が運航する（二重指揮防止）
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      // 河川艦艇を含む艦隊（純河川・混成とも）は通常出撃・護衛・迎撃・
      // 哨戒・輸送移動に出さず帰投のみ。waypoint保持・修理中・燃料0でも
      // 帰投判定へ入れる（除外条件が先だと永久待機になる。2026-12-23監査）
      if (fleetHasRiverineShips(f)) {
        if (!f.dockedBaseId) sailHome(f);
        else {
          // 帰投先に停泊したら積載部隊・貨物を降ろす（侵攻中止後の残留防止）
          const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
          if (dockBase && (dockBase.owner === side || logi.isAlliedFaction?.(dockBase.owner, side))
            && ((f.troopLoad || []).length || Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0))) {
            logi.unloadFleetCargoToBase?.(f, dockBase, strategicState.currentTurn || 1, strategicState);
          }
        }
        return;
      }
      if (alive.some((sh) => sh.refitJob || sh.repairJob)) return;
      if (f.waypoints?.length) return;

      // 損傷艦や弾薬・燃料低下時は最寄り味方軍港へ帰投して自動補給
      const needsResupply = (f.fuel || 0) < (f.maxFuel || 1000) * 0.42 || (f.ammoPct ?? 100) < 55;
      const hasDamaged = alive.some((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2);

      if (needsResupply || hasDamaged) {
        sailHome(f);
        return;
      }

      // 平時は軍港待機（必要時のみ哨戒移動）。交戦相手がこの戦域にいない場合
      // （例: 1941年ソ連の対独交戦のみ）も平時運用とし、燃料枯渇出撃を防ぐ
      const theaterWar = atWar && (enemyFleets.length > 0
        || (strategicState.bases || []).some((b) => logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)
          && ownPorts.some((p) => logi.calcNauticalMiles(p.lat, p.lon, b.lat, b.lon) <= 1500)));
      if (!theaterWar) {
        if (!f.dockedBaseId) sailHome(f);
        return;
      }

      // 天候第3段階: 暴風域中心級では新規出撃・任意移動を見送る。
      // 損傷・燃料不足の帰投（上段）と進行中作戦は止めない。
      // 敵艦隊位置など自軍外の地点は危険度の帯（0.5以上）でだけ見る。
      const submergedAi = f.type === 'SS' && f.subDepth !== 'surface';
      const ownHazard = submergedAi ? 0 : (aiWeatherAt(strategicState, f.lat, f.lon).hazard || 0);
      if (ownHazard >= 0.3) return;
      const destStormy = (lat, lon) => {
        if (submergedAi) return false;
        let midLon2 = (f.lon + lon) / 2;
        if (Math.abs(f.lon - lon) > 180) midLon2 += midLon2 < 0 ? 180 : -180;
        return (aiWeatherAt(strategicState, lat, lon).hazard || 0) >= 0.5
          || (aiWeatherAt(strategicState, (f.lat + lat) / 2, midLon2).hazard || 0) >= 0.5;
      };
      // 戦力温存・防衛の要請中は、輸送船の任意移動も控える
      const allyDefensive = ['preserve', 'homeland_defense', 'soviet_defense', 'security'].includes(allyMilOps.option);
      // 戦時：輸送船団は自軍拠点間を移動、戦闘艦隊・潜水艦は重点海域または敵艦隊海域へ出撃
      if (f.type === 'TP') {
        if (allyDefensive && f.dockedBaseId) return;
        const tpMoveP = 0.35 + (allyShipOps.option === 'transport' ? 0.3 * Math.min(1, allyShipOps.mag) : 0);
        if (ownPorts.length >= 2 && rngRandom() < tpMoveP) {
          const dest = ownPorts[Math.floor(rngRandom() * ownPorts.length)];
          if (dest && dest.id !== f.dockedBaseId && !destStormy(dest.lat, dest.lon)) {
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[dest.lat,dest.lon]) || [[dest.lat,dest.lon]];
          }
        }
        return;
      }

      // 護衛協力の要請中は、重点海域への出撃より船団への随伴を優先する
      if (!allyDefensive && allyShipOps.option === 'escort' && f.type !== 'SS' && convoyFleets.length) {
        const convoy = convoyFleets
          .map((cf) => ({ cf, dist: logi.calcNauticalMiles(f.lat, f.lon, cf.lat, cf.lon) }))
          .filter((x) => x.dist > 60 && x.dist <= 1100)
          .sort((a, b) => a.dist - b.dist)[0];
        if (convoy && !destStormy(convoy.cf.lat, convoy.cf.lon) && rngRandom() < 0.45 + 0.35 * Math.min(1, allyShipOps.mag)) {
          f.dockedBaseId = null;
          f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[convoy.cf.lat,convoy.cf.lon]) || [[convoy.cf.lat,convoy.cf.lon]];
          return;
        }
      }
      // 戦力温存・防衛の要請中は、遠方への出撃を控えて港に留まる
      if (allyDefensive && f.dockedBaseId
        && rngRandom() < Math.min(0.9, 0.45 + 0.3 * allyMilOps.mag)) return;

      // 交戦相手の艦隊が近くにいる場合は迎撃へ
      const nearbyEnemy = enemyFleets
        .map((ef) => ({ ef, dist: logi.calcNauticalMiles(f.lat, f.lon, ef.lat, ef.lon) }))
        .filter((x) => x.dist <= 950)
        .sort((a, b) => a.dist - b.dist)[0];

      if (nearbyEnemy && !destStormy(nearbyEnemy.ef.lat, nearbyEnemy.ef.lon) && rngRandom() < 0.55) {
        f.dockedBaseId = null;
        f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]) || [[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]];
        return;
      }

      if (priorityZones.length && rngRandom() < 0.45) {
        const targetZone = priorityZones[Math.floor(rngRandom() * priorityZones.length)];
        if (targetZone && targetZone.id !== f.strategicZoneId && !destStormy(targetZone.lat, targetZone.lon)) {
          f.dockedBaseId = null;
          f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[targetZone.lat,targetZone.lon]) || [[targetZone.lat,targetZone.lon]];
        }
      }
    });
  }

  // 5. AI侵攻: 揚陸能力・守備規模・準備砲撃・航空支援を見積もってから出撃する。
  // 輸送船なしの即席上陸は守備の薄い拠点への奇襲に限り、守備の固い拠点へは
  // 輸送船団と準備が整うまで出撃しない（各個撃破の防止）。本土拠点へは
  // 前進基地と圧倒的兵力が揃うまで進まない（本土素通りの防止）。
  const INVASION_COOLDOWN_TURNS = { success: 24, raid: 18, failure: 40 };
  // 侵攻バランス定数（2026-12-16調整）: 守備成長・役割配分に合わせ派遣上限を拡大し、
  // 準備砲撃・航空/空母支援で必要比率を下げる。本土ゲートは従来どおり厳格に保つ。
  const INVASION_BALANCE = {
    maxEmbark: { before1940: 12000, from1940: 20000, from1942: 26000 },
    reserveFrac: 0.35, reserveMin: 600,
    requiredRatio: { fortified: 1.5, medium: 1.3, light: 1.1 },
    requiredRatioFloor: { fortified: 1.2, medium: 1.1, light: 0.95 },
    prepBonusPerTurn: 0.09, airSupportBonus: 0.12,
    homelandRatio: 1.7, homelandFirstWaveRatio: 0.55, homelandMinYear: 1944, homelandMaxStagingNm: 1000
  };
  const JP_HOMELAND_IDS = new Set(['tokyo', 'yokosuka', 'nagoya', 'osaka', 'kure', 'ube', 'kitakyushu', 'sasebo', 'maizuru', 'niigata', 'kamaishi', 'ominato', 'muroran', 'sendai', 'hiroshima', 'kagoshima', 'sapporo', 'hakodate', 'asahikawa', 'aomori', 'akita', 'kanazawa', 'kyoto', 'kobe', 'okayama', 'takamatsu', 'moji', 'nagasaki', 'kumamoto', 'toyohara']);
  function defenderMenOf(base, attackerSide = null, state = null) {
    const logi = getLogi(), hist = global.SolomonHistorical;
    return (base.groundUnits || [])
      .filter((u) => {
        if (u.marching || (u.manpower || 0) <= 0) return false;
        if (u.owner === base.owner || logi.isAlliedFaction?.(u.owner, base.owner)) return true;
        // 攻撃側と交戦中の外国駐留軍も守備に数える（同盟でなくても上陸時に抵抗するため）
        return Boolean(attackerSide && u.owner !== attackerSide
          && !logi.isAlliedFaction?.(u.owner, attackerSide)
          && hist?.isWarPair?.(u.owner, attackerSide, state));
      })
      .reduce((a, u) => a + (u.manpower || 0), 0);
  }
  function friendlyMenAt(base, side) {
    const logi = getLogi();
    return (base.groundUnits || [])
      .filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === side || logi.isAlliedFaction?.(u.owner, side)))
      .reduce((a, u) => a + (u.manpower || 0), 0);
  }
  function isHomelandTarget(base) {
    if (base.owner === 'JP' && JP_HOMELAND_IDS.has(base.id)) return true;
    return Boolean(getWorld().isHomelandBase?.(base, base.owner));
  }
  // 目標近傍の友軍基地航空（攻撃機）の支援可能数。艦載機は艦隊側で別途評価する。
  function airSupportNear(strategicState, side, target) {
    const logi = getLogi(), airApi = global.SolomonAircraft;
    let strike = 0;
    (strategicState.bases || []).forEach((b) => {
      if (!(b.owner === side || logi.isAlliedFaction?.(b.owner, side))) return;
      if ((b.airbaseLv || 0) <= 0 || (b.runwayDamage || 0) >= 80) return;
      if (logi.calcNauticalMiles(b.lat, b.lon, target.lat, target.lon) > 650) return;
      Object.entries(b.airUnits || {}).forEach(([k, cnt]) => {
        if (cnt > 0 && airApi?.AIRCRAFT_TYPES?.[k]?.isStrike) strike += cnt;
      });
    });
    return strike;
  }
  let detachmentSeq = 0;
  function splitDetachment(unit, men, turn, suffix) {
    const take = Math.max(0, Math.min(unit.manpower || 0, Math.round(men)));
    if (take <= 0) return null;
    if (take >= (unit.manpower || 0)) return { unit, whole: true }; // 上限突破防止: 全体扱いは全兵力時のみ
    const ratio = take / Math.max(1, unit.manpower);
    const eq = {}, abstractEq = {};
    Object.entries(unit.equipment || {}).forEach(([wk, cnt]) => {
      const mc = Math.floor((cnt || 0) * ratio);
      if (mc > 0) { eq[wk] = mc; unit.equipment[wk] = cnt - mc; }
      const abs = Math.min(eq[wk] || 0, Math.floor((unit.abstractEquipment?.[wk] || 0) * ratio));
      if (abs > 0) { abstractEq[wk] = abs; unit.abstractEquipment[wk] -= abs; }
    });
    const skilledTake = Math.floor((unit.skilledInvested || 0) * ratio);
    if (skilledTake > 0) unit.skilledInvested -= skilledTake;
    global.SolomonHistorical?.ensureEquipmentFill?.(unit);
    const creditTake = {};
    Object.entries(unit.equipmentCreditByCat || {}).forEach(([cat, n]) => {
      const move = Math.max(0, (n || 0) * ratio);
      if (move > 0) { creditTake[cat] = Number(move.toFixed(2)); unit.equipmentCreditByCat[cat] = Number(Math.max(0, n - move).toFixed(2)); }
    });
    unit.manpower -= take;
    global.SolomonHistorical?.computeEquipmentFill?.(unit);
    return {
      whole: false,
      unit: {
        id: `${unit.id}_${suffix}_${turn}_${++detachmentSeq}`, name: `${unit.name}（派遣隊）`, owner: unit.owner,
        category: unit.category, manpower: take, orgPct: unit.orgPct ?? 100, equipment: eq,
        abstractEquipment: abstractEq, skilledInvested: skilledTake,
        equipmentFill: unit.equipmentFill ?? 1, equipmentFillBaseline: unit.equipmentFillBaseline,
        equipmentNeedProfile: unit.equipmentNeedProfile ? { ...unit.equipmentNeedProfile } : undefined,
        equipmentCreditByCat: creditTake, equipmentFillSeeded: unit.equipmentFillSeeded, establishment: take, initialGarrison: false
      }
    };
  }
  function invasionRelevant(strategicState, side, target) {
    const logi = getLogi(), playerSide = strategicState.playerSide || 'JP';
    return side === playerSide || logi.isAlliedFaction?.(side, playerSide)
      || target?.owner === playerSide || logi.isAlliedFaction?.(target?.owner, playerSide);
  }
  function finishInvasion(strategicState, side, fleet, outcome, logs, target, reason) {
    const turn = strategicState.currentTurn || 1;
    if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
    strategicState.aiInvasionCooldown[side] = turn + (INVASION_COOLDOWN_TURNS[outcome] || 30);
    const playerSide = strategicState.playerSide || 'JP';
    const ownSide = side === playerSide || getLogi().isAlliedFaction?.(side, playerSide);
    const contacted = /占領|揚陸|橋頭堡/.test(reason || '');
    if (reason && invasionRelevant(strategicState, side, target)) {
      if (ownSide || contacted) {
        logs.push(`【侵攻作戦】${getLogi().ownerLabel?.(side) || side}の${fleet.short}は${target?.short || '目標'}への作戦を${reason}（次作戦まで再準備期間）。`);
      } else {
        logs.push(`【諜報】${getLogi().ownerLabel?.(side) || side}の輸送船団の動きが途絶えた模様です（目標不明）。`);
      }
    }
    fleet.aiInvasion = null;
    fleet.aiInvasionTargetId = null;
  }
  function abortInvasion(strategicState, side, fleet, target, logs, reason) {
    const logi = getLogi();
    // 帰投候補は入港可な自軍河川港も含む港Lv1以上の自軍港を距離順に。
    const candidates = (strategicState.bases || [])
      .filter((b) => b.owner === side && b.isPort !== false && (b.portLv || 0) >= 1
        && (!b.riverPort || logi.canFleetDock(fleet, b).ok))
      .sort((a, b) => logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon) - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon));
    if (fleetHasRiverineShips(fleet)) {
      // 河川艦艇を含む艦隊は候補港を全件試し計画経由を必須とする。
      // 全滅時は直線・海路生成へフォールバックせず現位置で待機し、
      // 通常運用側の帰投再試行（間隔付き）に委ねる。
      let routed = false;
      for (const home of candidates) {
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) <= 30) {
          fleet.dockedBaseId = home.id; fleet.lat = home.lat; fleet.lon = home.lon; fleet.waypoints = [];
          routed = true;
          break;
        }
        const plan = logi.planFleetRouteToBase(strategicState, fleet, home);
        if (plan.ok) {
          fleet.dockedBaseId = null; fleet.waypoints = plan.waypoints;
          routed = true;
          break;
        }
      }
      if (routed) delete fleet.aiRiverineHomeRetryTurn;
      else {
        fleet.dockedBaseId = null; fleet.waypoints = [];
        fleet.aiRiverineHomeRetryTurn = (strategicState.currentTurn || 1) + RIVERINE_HOME_RETRY_TURNS;
      }
    } else if (candidates[0]) {
      // 非含有艦隊は従来どおり（河川港宛だけ計画経由、失敗時は海路生成）
      const home = candidates[0];
      const plan = home.riverPort ? logi.planFleetRouteToBase(strategicState, fleet, home) : null;
      fleet.dockedBaseId = null;
      fleet.waypoints = plan?.ok ? plan.waypoints
        : (global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat, fleet.lon], [home.lat, home.lon]) || [[home.lat, home.lon]]);
    }
    finishInvasion(strategicState, side, fleet, 'failure', logs, target, reason);
  }

  function runAiInvasion(strategicState, side, eraYear, eraMonth, logs) {
    const logi = getLogi(), econ = getEcon(), shipApi = global.SolomonShips;
    if (!shipApi?.executeAmphibiousLanding || !shipApi.computeLandingLift) return;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && f.type !== 'SS' && (f.ships || []).some((sh) => !sh.sunk));

    // --- 進行中の作戦: 準備砲撃 → 波状揚陸 → 完了/中止判定 ---
    ownFleets.forEach((f) => {
      if (!f.aiInvasionTargetId) return;
      // 封鎖ミッションとの二重所属（異常セーブ）は封鎖側正規化で先に
      // 解除するまで侵攻継続を止める（解除前に1ターン実行しない。監査）
      if (f.aiRiverBlockade) return;
      if (!f.aiInvasion || typeof f.aiInvasion !== 'object') {
        // 旧セーブ互換: 目標IDだけの作戦を現在の形へ補完する
        f.aiInvasion = { targetId: f.aiInvasionTargetId, phase: 'sail', prepTurnsLeft: 0, launchedTurn: turn, landedOnce: false };
      }
      const op = f.aiInvasion;
      const target = (strategicState.bases || []).find((b) => b.id === f.aiInvasionTargetId);
      if (!target || target.owner === side || logi.isAlliedFaction?.(target.owner, side)) {
        finishInvasion(strategicState, side, f, target ? 'success' : 'raid', logs, target,
          target ? '完了しました' : '中止しました（目標喪失）');
        return;
      }
      if (!isWar(target.owner)) { abortInvasion(strategicState, side, f, target, logs, '中止しました（停戦）'); return; }
      if (target.canLand === false && !target.riverPort) { abortInvasion(strategicState, side, f, target, logs, '中止しました（海上上陸不可の目標）'); return; }
      // 河川揚陸・限定版（3c）: 進行中でも下流港を失えば中止する
      if (target.riverPort && !logi.riverLandingCheck?.(strategicState, f, target)?.ok) {
        abortInvasion(strategicState, side, f, target, logs, '中止しました（河川揚陸条件を喪失）'); return;
      }
      const troopsLeft = (f.troopLoad || []).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      const beachheadMen = friendlyMenAt(target, side);
      // 橋頭堡が全滅したら残存部隊を各個に投入せず撤退する
      if (op.landedOnce && beachheadMen <= 0 && troopsLeft > 0) {
        abortInvasion(strategicState, side, f, target, logs, '中止し撤退しました（橋頭堡喪失）');
        return;
      }
      if (troopsLeft <= 0) {
        finishInvasion(strategicState, side, f, beachheadMen > 0 ? 'raid' : 'failure', logs, target,
          beachheadMen > 0 ? '完了しました（揚陸完了）' : '終了しました（揚陸部隊なし）');
        return;
      }
      // 河川艦艇を含む艦隊の海上侵攻は中止して帰投させる（旧セーブや
      // 統合で混成になった艦隊をそのまま外洋へ進ませない。完了済みの
      // 作戦は上の完了判定で先に終わる）。河川港目標の河川揚陸だけは
      // 遡航区分内なら継続できる（3c）。
      if (fleetHasRiverineShips(f) && !target.riverPort) {
        abortInvasion(strategicState, side, f, target, logs, '中止しました（河川艦艇を含むため帰投）');
        return;
      }
      const dist = logi.calcNauticalMiles(f.lat, f.lon, target.lat, target.lon);
      if (dist > 45) {
        if (!f.waypoints?.length) {
          f.dockedBaseId = null;
          if (target.riverPort) {
            const plan = logi.planFleetRouteToBase?.(strategicState, f, target);
            if (!plan?.ok) { abortInvasion(strategicState, side, f, target, logs, '中止しました（河川経路なし）'); return; }
            f.waypoints = plan.waypoints;
          } else {
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat, f.lon], [target.lat, target.lon]) || [[target.lat, target.lon]];
          }
        }
        return;
      }
      f.dockedBaseId = null; f.waypoints = [];
      const defMen = defenderMenOf(target, side, strategicState);
      // 守備が固ければ先に準備砲撃で水際陣地を制圧してから上陸する
      if ((op.prepTurnsLeft || 0) > 0 && defMen > 0 && (f.ammoPct ?? 100) >= 30 && f.portOpDoneTurn !== turn) {
        const r = shipApi.bombardBase?.(f, target, 'day', turn, strategicState.factions, 'amphib_prep', null, strategicState);
        if (r?.ok) {
          op.prepTurnsLeft -= 1;
          op.phase = 'prep';
          if (invasionRelevant(strategicState, side, target)) logs.push(...(r.logs || []));
          return;
        }
        op.prepTurnsLeft = 0; // 砲撃できない艦隊はそのまま上陸判断へ
      }
      if (f.portOpDoneTurn === turn) return;
      const r = shipApi.executeAmphibiousLanding(f, target, 'day', turn, strategicState.factions, null, strategicState);
      if (!r.ok) {
        // 受入量・浜辺処理の枯渇は翌ターン回復するため中止せず待機する
        if (r.code === 'throughput') return;
        abortInvasion(strategicState, side, f, target, logs, `中止しました（${r.reason || '上陸不可'}）`);
        return;
      }
      op.landedOnce = true;
      op.phase = 'land';
      if (invasionRelevant(strategicState, side, target)) logs.push(...(r.logs || []));
      const troopsAfter = (f.troopLoad || []).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      if (target.owner === side || logi.isAlliedFaction?.(target.owner, side)) {
        finishInvasion(strategicState, side, f, 'success', logs, target, '完了しました（拠点占領）');
        return;
      }
      if (troopsAfter <= 0) {
        finishInvasion(strategicState, side, f, 'raid', logs, target, '完了しました（全軍揚陸）');
        return;
      }
      // 艦隊損傷・弾薬枯渇時は波状揚陸を打ち切って帰投する
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      const damaged = alive.filter((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2).length;
      if (damaged >= Math.max(1, Math.ceil(alive.length / 2)) || (f.ammoPct ?? 100) < 12) {
        abortInvasion(strategicState, side, f, target, logs, '打ち切り帰投しました（艦隊損傷・弾薬不足）');
      }
    });
    if (ownFleets.some((f) => f.aiInvasionTargetId)) return; // 同時侵攻は1陣営1作戦まで
    // 軍事方向性の要請: 防衛・戦力温存では新しい進出作戦を始めない（進行中は止めない）
    const allyMil = allyReq(strategicState, side, 'military');
    if (['preserve', 'homeland_defense', 'soviet_defense', 'security'].includes(allyMil.option) && allyMil.mag >= 0.6) return; // 条件付きの弱い受諾では完全停止にしない
    if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
    if ((strategicState.aiInvasionCooldown[side] || 0) > turn) return;

    // 同一防衛国への同時侵攻は最大2陣営まで（多国籍の本土集中を防ぐ）
    const activeVsOwner = {};
    (strategicState.fleets || []).forEach((f) => {
      if (!f.aiInvasionTargetId) return;
      const t = (strategicState.bases || []).find((b) => b.id === f.aiInvasionTargetId);
      if (t) activeVsOwner[t.owner] = (activeVsOwner[t.owner] || 0) + 1;
    });

    // --- 出撃計画: 輸送能力のある艦隊を優先し、勝てる目標だけを選ぶ ---
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const candidates = ownFleets
      .filter((f) => f.dockedBaseId && !f.waypoints?.length && (f.ammoPct ?? 100) >= 35 && !routeFleetIds.has(f.id) && !f.aiRiverBlockade)
      // 河川艦艇を含む艦隊は海上侵攻には出さず、河川揚陸目標だけに限る（3c。
      // 目標フィルタ側で fleetHasRiverineShips を見る）
      .map((f) => {
        const home = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId && b.owner === side);
        if (!home) return null;
        const lift0 = shipApi.computeLandingLift(f, home, strategicState.factions, turn, []);
        return { f, home, transportShips: lift0.transportShips, escort: lift0.escortGunPower };
      })
      .filter(Boolean)
      // 河川艦艇含有艦隊は河川目標しか狙えないため先に評価する
      // （輸送船の多い海洋艦隊が先に海上侵攻を決めると、同時1作戦の
      // 枠で河川揚陸機会が埋もれる。2026-12-23判断待ち）
      .sort((a, b) => (Number(fleetHasRiverineShips(b.f)) - Number(fleetHasRiverineShips(a.f)))
        || (b.transportShips - a.transportShips) || (b.escort - a.escort));

    const riverPlanCache = new Map();
    for (const { f: fleet, home } of candidates) {
      const homeUnits = (home.groundUnits || []).filter((u) => u.owner === side && !u.marching && (u.manpower || 0) >= 800);
      if (!homeUnits.length) continue;
      const groundApi = global.SolomonGround;
      const embarkUnits = homeUnits.slice().sort((a, b) => {
        const sa = groundApi?.getUnitBranchProfile?.(a)?.isScreenBranch ? 1 : 0;
        const sb = groundApi?.getUnitBranchProfile?.(b)?.isScreenBranch ? 1 : 0;
        return (sb - sa) || ((b.manpower || 0) - (a.manpower || 0));
      }).slice(0, 3); // 主要拠点（守備15,000級）へ複数部隊で対抗できるよう最大3部隊から積載
      // 本拠地の守備を引き抜きすぎない（残留守備を確保して派遣隊を編成）
      const homeDefTotal = friendlyMenAt(home, side);
      const reserveMen = Math.max(INVASION_BALANCE.reserveMin, Math.round(homeDefTotal * INVASION_BALANCE.reserveFrac));
      const capMen = logi.getFleetCargoCapacity?.(fleet)?.maxTroops ?? Infinity;
      const loadedMen = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      const reserveCap = Math.max(0, homeDefTotal - reserveMen);
      const embarkPoolMen = embarkUnits.reduce((a, u) => a + (u.manpower || 0), 0);
      // 守備成長に合わせ派遣上限も年代で拡大する（単一部隊上限で主要拠点が凍結しない）
      const maxEmbark = Math.min(eraYear >= 1942 ? INVASION_BALANCE.maxEmbark.from1942 : eraYear >= 1940 ? INVASION_BALANCE.maxEmbark.from1940 : INVASION_BALANCE.maxEmbark.before1940, embarkPoolMen, reserveCap, Math.max(0, capMen - loadedMen));
      if (maxEmbark < 240) continue; // 即席上陸（収容360名）でも弱い目標には出撃できる
      const embarkEq = {};
      embarkUnits.forEach((u) => {
        const share = Math.min(1, maxEmbark / Math.max(1, embarkPoolMen));
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          embarkEq[wk] = (embarkEq[wk] || 0) + Math.floor((cnt || 0) * share);
        });
      });

      const ownBases = (strategicState.bases || []).filter((b) => b.owner === side || logi.isAlliedFaction?.(b.owner, side));
      const fleetRiverine = fleetHasRiverineShips(fleet);
      const homeWx = aiWeatherAt(strategicState, home.lat, home.lon);
      const targets = (strategicState.bases || [])
        .filter((b) => b.owner !== side && b.owner !== 'NEUTRAL' && !logi.isAlliedFaction?.(b.owner, side)
          && isWar(b.owner) && (activeVsOwner[b.owner] || 0) < 2
          // 通常上陸は canLand 拠点のみ。河川港は限定版河川揚陸の条件
          // （遡航区分・下流河川港の確保）を満たす場合だけ目標化する（3c）。
          // 河川艦艇含有艦隊は河川目標のみ（外洋侵攻に出さない）。
          && (b.riverPort
            ? logi.riverLandingCheck?.(strategicState, fleet, b)?.ok
            : b.canLand !== false && !fleetRiverine))
        .map((b) => {
          const defMen = defenderMenOf(b, side, strategicState);
          const straightDist = logi.calcNauticalMiles(home.lat, home.lon, b.lat, b.lon);
          const distStaging = ownBases.reduce((m, ob) => Math.min(m, logi.calcNauticalMiles(ob.lat, ob.lon, b.lat, b.lon)), Infinity);
          const defSpec = logi.summarizeBaseDefense?.(b, strategicState.factions?.[b.owner]) || { coastalDefense: 0 };
          const coastal = defSpec.coastalDefense || 0;
          const airSupport = airSupportNear(strategicState, side, b);
          const carrierSupport = (fleet.ships || []).some((sh) => !sh.sunk && ['CV', 'CVL', 'CVE'].includes(shipApi.SHIP_CLASSES[sh.classKey]?.role));
          // 守備規模に応じた準備砲撃計画（航空支援があれば1回分を代替）
          let prepTurns = (defMen >= 700 || coastal >= 45) ? 2 : (defMen >= 350 || coastal >= 25) ? 1 : 0;
          if (airSupport >= 12 || carrierSupport) prepTurns = Math.max(0, prepTurns - 1);
          // 初波見積もりの準備砲撃前提を実効可能分に限る（2026-12-23
          // 判断待ち）: 実行側は弾薬30%以上で1回約24%消費し、砲撃力の
          // 無い艦隊は準備砲撃できない。できない準備を前提に揚陸量を
          // 見積もると第一波が過大評価になる。
          const fleetGunPower = (fleet.ships || []).filter((sh) => !sh.sunk)
            .reduce((s2, sh) => s2 + (shipApi.SHIP_CLASSES?.[sh.classKey]?.gunPower || 0), 0);
          if (fleetGunPower <= 0) prepTurns = 0;
          while (prepTurns > 0 && (fleet.ammoPct ?? 100) - (prepTurns - 1) * 24 < 30) prepTurns -= 1;
          const lift = shipApi.computeLandingLift(fleet, b, strategicState.factions, turn,
            [{ manpower: maxEmbark, equipment: embarkEq }], prepTurns * 2);
          const fortified = coastal >= 70 || (b.facilities?.bunker?.lv || 0) >= 2 || defMen >= 3500;
          // 準備砲撃・航空/空母支援で必要比率を下げる（主要拠点で永久凍結しない）
          const supportBonus = (prepTurns * INVASION_BALANCE.prepBonusPerTurn) + ((airSupport >= 12 || carrierSupport) ? INVASION_BALANCE.airSupportBonus : 0);
          const ratioKey = fortified ? 'fortified' : defMen >= 1200 ? 'medium' : 'light';
          const requiredRatio = Math.max(INVASION_BALANCE.requiredRatioFloor[ratioKey],
            INVASION_BALANCE.requiredRatio[ratioKey] - supportBonus);
          // 河川揚陸は受入量（港Lv×150名）が小さいため第一波の必要量も
          // 受入量の範囲で見る（波状揚陸で橋頭堡を太らせる前提）
          const firstWaveNeed = b.riverPort
            ? Math.min(lift.beachCapTotal || 0, defMen <= 250 ? 240 : Math.max(240, Math.round(defMen * 0.25)))
            : defMen <= 250 ? 240 : Math.max(320, Math.round(defMen * 0.42));
          const homeland = isHomelandTarget(b);
          // 非海軍国（中国・タイ・共産党・満州）は遠距離外征を行わない。制海権のない海域への侵攻も行わない
          const expeditionary = ['JP', 'US', 'UK', 'NL', 'AU', 'FR', 'IT', 'DE', 'SU'].includes(side);
          // 河川目標は直線距離でなく河川経路の距離で見る。経路探索は重いため、
          // 揚陸量・第一波・距離の事前条件を満たす場合だけ実行し、同ターン内は
          // 本拠地・目標・編成でキャッシュする（性能対策）
          let riverPlan = null, distHome = straightDist;
          if (b.riverPort) {
            const worthPlanning = maxEmbark > defMen && lift.maxLiftMen >= firstWaveNeed
              && straightDist <= (expeditionary ? 1800 : 650);
            if (worthPlanning) {
              const cacheKey = `${home.id}|${b.id}|${(fleet.ships || []).filter((sh) => !sh.sunk).map((sh) => sh.classKey).sort().join(',')}`;
              if (!riverPlanCache.has(cacheKey)) {
                riverPlanCache.set(cacheKey, logi.planFleetRouteToBase?.(strategicState, fleet, b) || null);
              }
              riverPlan = riverPlanCache.get(cacheKey);
            }
            distHome = riverPlan?.ok ? riverPlan.nm : Infinity;
          }
          const enemyNavalNear = (strategicState.fleets || []).filter((ef) => ef.owner === b.owner && !ef.dockedBaseId
            && logi.calcNauticalMiles(ef.lat, ef.lon, b.lat, b.lon) <= 420)
            .reduce((a, ef) => a + (ef.ships || []).filter((sh) => !sh.sunk).length, 0);
          const ownNavalNear = (strategicState.fleets || []).filter((ef) => ef.owner === side
            && logi.calcNauticalMiles(ef.lat, ef.lon, b.lat, b.lon) <= 600)
            .reduce((a, ef) => a + (ef.ships || []).filter((sh) => !sh.sunk).length, 0);
          let feasible = distHome <= (expeditionary ? 1800 : 650)
            && maxEmbark >= defMen * requiredRatio
            && lift.maxLiftMen >= firstWaveNeed
            && !(enemyNavalNear >= 6 && ownNavalNear < enemyNavalNear);
          // 河川揚陸のAI目標化は「下流隣接港を確保済み（フィルタで確認済み）
          // ＋揚陸量（積載可能兵力）が守備を上回る」場合のみ（3c）。
          // 受入量が小さい分、第一波で橋頭堡を維持できる兵力も要る。
          if (b.riverPort && !(maxEmbark > defMen && lift.maxLiftMen >= Math.min(240, lift.beachCapTotal || 0))) feasible = false;
          // 輸送船団なし・護衛なしでは守備の固い拠点へ行かない
          if (lift.transportShips === 0 && (defMen > 700 || coastal > 40)) feasible = false;
          if (lift.transportShips > 0 && lift.escortGunPower < 8 && defMen > 800 && airSupport < 12 && !carrierSupport) feasible = false;
          // 前進基地から遠い深部目標は守備が薄い場合のみ
          if (distStaging > 1300 && defMen > 600) feasible = false;
          // 本土決戦は前進基地・圧倒的兵力・1944年以降が揃うまで行わない。
          // 下流港を確保して進んだ河川揚陸（連鎖あり）だけ対象外とする。
          // 最下流港（南京等）は下流確保条件自体が無いため通常ゲートを
          // 適用する（2026-12-23監査）。
          const sequentialRiver = Boolean(b.riverPort
            && logi.riverDownstreamChain?.(b, strategicState.bases)?.length);
          if (homeland && !sequentialRiver) {
            feasible = feasible && eraYear >= INVASION_BALANCE.homelandMinYear && distStaging <= INVASION_BALANCE.homelandMaxStagingNm
              && maxEmbark >= defMen * INVASION_BALANCE.homelandRatio && lift.maxLiftMen >= defMen * INVASION_BALANCE.homelandFirstWaveRatio;
          }
          // 小拠点の作戦価値: 現在の港/飛行場だけでなく、拡張余地（潜在上限）と
          // 無守備で足場にできる点を数える。従来は港1・飛行場0・工業なしが
          // value=2 で距離減点に埋もれ、島伝いの前進がほぼ選ばれなかった。
          // ただし主要拠点の価値差（数百点）を覆すほどにはしない。
          const terrainCap = { atoll: 1, small_island: 2, medium_island: 4, major_island: 5 }[b.terrainSize] || 5;
          const portCap = Math.min(b.maxPortLv || terrainCap, terrainCap);
          const airCap = b.maxAirType && b.maxAirType !== 'airfield' ? (b.airbaseLv || 0)
            : Math.min(b.maxAirbaseLv || terrainCap, terrainCap);
          const expansionPotential = Math.min(4,
            Math.max(0, portCap - (b.portLv || 0)) + Math.max(0, airCap - (b.airbaseLv || 0)));
          const steppingStone = (b.portLv || 0) >= 1 && defMen < 100 ? 1.2 : 0;
          const airfieldPotential = (b.airbaseLv || 0) === 0 && airCap >= 2 ? 0.8 : 0;
          const value = (b.portLv || 0) * 2 + (b.airbaseLv || 0) * 2
            + Object.values(b.industry || {}).reduce((a, v) => a + (v || 0), 0)
            + expansionPotential * 0.7 + steppingStone + airfieldPotential;
          // 攻勢要請は方面内の目標の優先順位だけを傾ける（実行可否の条件は緩めない）
          // 方面は史実の作戦範囲に限る: タイはシャン州方面（ラシオ）のみで海上侵攻
          // ボーナスは付けず、満州国は対ソ国境拠点のみ。
          const sovietBorderIds = ['chita', 'ulan_ude', 'blagoveshchensk', 'svobodny', 'khabarovsk', 'komsomolsk', 'nikolaevsk', 'ussuriysk', 'vladivostok'];
          const theaterBonus = allyMil.option === 'soviet_pressure' && sovietBorderIds.includes(b.id) ? 450 * allyMil.mag : 0;
          // 天候第2段階: 出発地・目標・中点の荒天で優先度を下げ、
          // 出発地または目標が暴風域中心級（航行×0.70以下）なら
          // そのターンの新規侵攻出撃を見送る（進行中の作戦は止めない）。
          // 敵目標・中点は正確値ではなく0.1刻みの帯で見る（情報公開の非対称を避ける）。
          // 中点経度は日付変更線を跨ぐ場合に補正する。
          const bandNav = (wx) => Math.ceil((wx.navMul ?? 1) * 10) / 10;
          let midLon = (home.lon + b.lon) / 2;
          if (Math.abs(home.lon - b.lon) > 180) midLon += midLon < 0 ? 180 : -180;
          const targetNav = bandNav(aiWeatherAt(strategicState, b.lat, b.lon));
          const midNav = bandNav(aiWeatherAt(strategicState, (home.lat + b.lat) / 2, midLon));
          const wxSeverity = Math.max(1 - (homeWx.navMul ?? 1), 1 - targetNav, (1 - midNav) * 0.7);
          const targetWx = aiWeatherAt(strategicState, b.lat, b.lon);
          if ((homeWx.navMul ?? 1) <= 0.70 || targetNav <= 0.70
            || (homeWx.hazard || 0) >= 0.3 || (targetWx.hazard || 0) >= 0.5) feasible = false;
          const score = value * 55 - distHome * 0.15 - Math.min(2000, distStaging) * 0.30
            - Math.min(defMen, 6000) * 0.10 - coastal * 1.2 + (airSupport >= 12 ? 120 : 0) + (carrierSupport ? 60 : 0)
            - (homeland && !sequentialRiver ? 500 : 0) + theaterBonus - wxSeverity * 260;
          return { b, defMen, distHome, distStaging, coastal, airSupport, carrierSupport, prepTurns, lift, requiredRatio, homeland, feasible, score, riverPlan, wxSeverity };
        })
        .filter((x) => x.feasible)
        .sort((a, b) => b.score - a.score);
      const chosen = targets[0];
      if (!chosen) continue;
      const target = chosen.b;
      // 目標に見合う兵力だけを積む（本拠地守備の過剰な引き抜き防止）
      const embarkMen = Math.round(Math.min(maxEmbark,
        Math.max(240, chosen.defMen * chosen.requiredRatio * 1.15, chosen.lift.maxLiftMen * 2.2,
          target.riverPort ? chosen.defMen + 1 : 0))); // 河川揚陸は揚陸量が守備を上回る形で積む
      const detachments = [];
      let embarkLeft = embarkMen;
      for (const srcUnit of embarkUnits) {
        if (embarkLeft <= 0) break;
        const takeMen = Math.min(embarkLeft, srcUnit.manpower || 0);
        const detachment = splitDetachment(srcUnit, takeMen, turn, 'exp');
        if (!detachment) continue;
        if (detachment.whole) home.groundUnits = home.groundUnits.filter((u) => u !== srcUnit);
        detachments.push(detachment.unit);
        embarkLeft -= detachment.unit.manpower || 0;
      }
      if (!detachments.length) continue;
      const detachment = { unit: detachments[0] };
      const embarkedTotal = detachments.reduce((a, u) => a + (u.manpower || 0), 0);
      fleet.troopLoad = [...(fleet.troopLoad || []), ...detachments];
      // 橋頭堡用の初期物資を本拠地備蓄から積載する
      const supplyEach = Math.round(embarkMen * 0.22);
      fleet.cargoLoad = fleet.cargoLoad || {};
      ['ammo', 'food'].forEach((k) => {
        const take = Math.min(Math.max(0, (home[k] || 0) - 200), supplyEach);
        if (take > 0) { home[k] -= take; fleet.cargoLoad[k] = (fleet.cargoLoad[k] || 0) + take; }
      });
      fleet.dockedBaseId = null;
      fleet.waypoints = target.riverPort && chosen.riverPlan?.ok ? chosen.riverPlan.waypoints.slice()
        : (global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat, fleet.lon], [target.lat, target.lon]) || [[target.lat, target.lon]]);
      fleet.aiInvasionTargetId = target.id;
      fleet.aiInvasion = {
        targetId: target.id, homeId: home.id, phase: 'sail',
        prepTurnsLeft: chosen.prepTurns, launchedTurn: turn,
        embarkedMen: embarkedTotal, airSupport: chosen.airSupport, landedOnce: false
      };
      if (invasionRelevant(strategicState, side, target)) {
        const playerSide = strategicState.playerSide || 'JP';
        if (side === playerSide || logi.isAlliedFaction?.(side, playerSide)) {
          logs.push(`【侵攻作戦】${logi.ownerLabel?.(side) || side}の${fleet.short}が${detachment.unit.name}ほか${detachments.length}隊（計${embarkedTotal}名・輸送/特殊船${chosen.lift.transportShips}隻・1回揚陸上限約${chosen.lift.maxLiftMen}名）を積載し、${target.short}へ向けて出撃しました${chosen.prepTurns ? `（到着後に準備砲撃${chosen.prepTurns}回を予定）` : ''}${chosen.airSupport >= 12 ? '。近傍基地航空隊の支援も予定されています' : ''}。`);
        } else {
          logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の輸送船団が出撃した模様です（目標・規模不明）。`);
        }
      }
      return;
    }
  }

  // 5b. AI遡航封鎖ミッション（河川港第3段階3b・2026-12-23）:
  // 純河川艦隊（3a分離後の河川側を含む）が交戦相手の河川辺へ遡航し、
  // 辺のvia中点付近に未停泊・patrolで滞留して河川封鎖圧を出す。
  // 侵攻AIと同型の独立ミッションで、艦隊に aiRiverBlockade
  // {edgeFromId, edgeToId, phase: sail/blockade/return, homeId, untilTurn}
  // を持たせ、通常運用・侵攻候補・統合・3a分離・輸送配備から除外する。
  // 目標は辺単位スコア（敵側拠点の侵攻目標value＋定期輸送需要＋水運
  // 容量枠−距離−危険）。敵到達率の正確値はAIが読まない（情報公開範囲）。
  // 自軍河川港と敵港を結ぶ辺は防御的封鎖として同じ仕組みで扱い、自軍
  // 定期輸送が同じ辺を通る場合は相殺をスコアへ入れる。結氷期の辺は
  // 対象外で、結氷期入り・停戦・辺両端の自軍化・燃料42%・弾薬55%・
  // 重損傷・期限到達で帰投する。45nm圏の敵河川港へは艦砲射撃を任意
  // 実行する（既存 bombardBase 流用。弾薬消費と反撃あり）。
  const RIVER_BLOCKADE_BALANCE = {
    maxMissions: 2, durationTurns: 45,
    cooldownComplete: 18, cooldownAbort: 30,
    launchFuelFrac: 0.6, launchAmmoPct: 65,
    retreatFuelFrac: 0.42, retreatAmmoPct: 55,
    bombardAmmoPct: 75, bombardGapTurns: 6,
    maxDistNm: 1500, scoreThreshold: 20
  };
  const RIVER_FROZEN_EDGE_IDS = new Set(['heihe', 'blagoveshchensk', 'khabarovsk',
    'jiamusi', 'komsomolsk', 'nikolaevsk']);
  // 純河川辺の一覧（海峡区間を含むペカンバル—シンガポールは洋上艦隊圧の
  // 対象のため除く）。viaポリラインの弧長中点を滞留点にする。港ちょうど
  // に滞留すると封鎖圧が接続する辺のうち最寄り1辺にしか効かないため。
  function riverBlockadeEdges(strategicState) {
    const logi = getLogi();
    const byId = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
    const seen = new Set(), edges = [];
    (strategicState?.bases || []).forEach((a) => {
      (a.routes || []).forEach((r) => {
        if (r.kind !== 'river' || r.seaSegment) return;
        const b = byId.get(r.to);
        if (!b) return;
        const key = [a.id, b.id].sort().join('|');
        if (seen.has(key)) return;
        seen.add(key);
        const pts = [[a.lat, a.lon], ...(r.waypoints || []).map((p) => [p[0], p[1]]), [b.lat, b.lon]];
        const segNm = [];
        let totalNm = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
          segNm.push(d); totalNm += d;
        }
        let mid = pts[Math.floor(pts.length / 2)], acc = 0;
        for (let i = 0; i < segNm.length; i++) {
          if (acc + segNm[i] >= totalNm / 2) {
            const t = segNm[i] > 0 ? (totalNm / 2 - acc) / segNm[i] : 0;
            mid = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
            break;
          }
          acc += segNm[i];
        }
        const water = (a.landRoutes || []).find((lr) => lr.to === b.id && /水運/.test(lr.name || ''))
          || (b.landRoutes || []).find((lr) => lr.to === a.id && /水運/.test(lr.name || ''));
        edges.push({ fromId: a.id, toId: b.id, a, b, pts, mid,
          riverClass: r.riverClass || 'upper', nm: r.nm || Math.round(totalNm),
          waterCapacity: water?.capacity || 0 });
      });
    });
    return edges;
  }
  function riverEdgeFrozen(strategicState, edge) {
    const month = strategicState?.eraMonth || 1;
    if (![11, 12, 1, 2, 3, 4].includes(month)) return false;
    return edge.mid[0] >= 47 || RIVER_FROZEN_EDGE_IDS.has(edge.fromId)
      || RIVER_FROZEN_EDGE_IDS.has(edge.toId);
  }
  // 工廠から河川港へ自力回航できるか（沿岸自力艦の工廠就役可否。造船側と
  // 同じ判定をAI造船でも使う）
  function riverineYardReachable(strategicState, yardBase, classKey) {
    const logi = getLogi(), shipApi = global.SolomonShips;
    if (!yardBase || !shipApi?.SHIP_CLASSES?.[classKey]) return false;
    if (yardBase.riverPort) return true;
    const probe = { lat: yardBase.lat, lon: yardBase.lon, owner: yardBase.owner,
      ships: [{ name: shipApi.SHIP_CLASSES[classKey].name, classKey }] };
    // 友好河川港へ戻れる場合だけ到達可能と数える（敵河川港への回航を
    // 数えると配備増分回避の判定が甘くなる。2026-12-23監査）
    return (strategicState.bases || []).some((b) => b.riverPort && (b.portLv || 0) > 0
      && (b.owner === yardBase.owner || b.accessOwner === yardBase.owner
        || logi.isAlliedFaction?.(b.owner, yardBase.owner))
      && logi.canFleetDock?.(probe, b).ok && logi.planFleetRouteToBase?.(strategicState, probe, b).ok);
  }
  function runAiRiverBlockade(strategicState, side, eraYear, eraMonth, logs = []) {
    const logi = getLogi(), econ = getEcon(), shipApi = global.SolomonShips;
    if (!strategicState || !shipApi || side === (strategicState.playerSide || 'JP')) return [];
    const turn = strategicState.currentTurn || 1;
    const bal = RIVER_BLOCKADE_BALANCE;
    const playerSide = strategicState.playerSide || 'JP';
    const isWar = (other) => Boolean(other && other !== side
      && (econ.isAtWar ? econ.isAtWar(strategicState, side, other)
        : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth)));
    const isFriendlyOwner = (owner) => owner === side || logi.isAlliedFaction?.(owner, side);
    const edges = riverBlockadeEdges(strategicState);
    const edgeOf = (op) => edges.find((e) => (e.fromId === op.edgeFromId && e.toId === op.edgeToId)
      || (e.fromId === op.edgeToId && e.toId === op.edgeFromId)) || null;
    const aliveOf = (f) => (f.ships || []).filter((sh) => !sh.sunk);
    const isPureRiverine = (f) => {
      const alive = aliveOf(f);
      return alive.length > 0
        && alive.every((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    };
    if (!strategicState.aiRiverBlockadeCooldown
      || typeof strategicState.aiRiverBlockadeCooldown !== 'object') {
      strategicState.aiRiverBlockadeCooldown = {};
    }
    const cooldown = strategicState.aiRiverBlockadeCooldown;
    if (!Number.isFinite(cooldown[side]) || cooldown[side] > turn + 120) delete cooldown[side];
    const ownSide = Boolean(logi.isAlliedFaction?.(side, playerSide));
    const relevant = (edge) => ownSide
      || [edge?.a, edge?.b].some((b) => b && (b.owner === playerSide
        || logi.isAlliedFaction?.(b.owner, playerSide)));
    const finishMission = (fleet, edge, outcome, reason) => {
      cooldown[side] = turn + (outcome === 'complete' ? bal.cooldownComplete : bal.cooldownAbort);
      if (reason && edge && relevant(edge)) {
        if (ownSide) {
          logs.push(`【河川封鎖】${logi.ownerLabel?.(side) || side}の${fleet.short}は${edge.a.short}―${edge.b.short}間の封鎖作戦を${reason}。`);
        } else {
          logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の河川部隊の動きが途絶えた模様です（詳細不明）。`);
        }
      }
      fleet.aiRiverBlockade = null;
    };
    // 滞留点への航路: 近い側の端点港まで河川via経路を引き、そこから辺の
    // ポリラインを中点まで辿る。端点港ちょうどで止まらない。
    const routeToMidpoint = (fleet, edge) => {
      // 両端点を計画し、敵港素通り（逐次性違反）のない経路を優先する。
      // 近端だけ見ると、遠端経由なら出られる辺を捨てる（2026-12-23監査）
      const ends = [edge.a, edge.b].sort((x, y) =>
        logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
        - logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon));
      const byId = new Map((strategicState.bases || []).map((b) => [b.id, b]));
      const plans = ends.map((end) => {
        const plan = logi.planFleetRouteToBase?.(strategicState, fleet, end);
        if (!plan?.ok) return null;
        const sequential = !(plan.path || []).some((id) =>
          id !== edge.fromId && id !== edge.toId && isWar(byId.get(id)?.owner));
        return { end, plan, distNm: plan.nm + edge.nm / 2, sequential };
      }).filter(Boolean);
      const best = plans.find((p) => p.sequential) || plans[0] || null;
      if (!best) return null;
      const pts = best.end.id === edge.fromId ? edge.pts : edge.pts.slice().reverse();
      const waypoints = [...best.plan.waypoints];
      let acc = 0;
      const segTotal = pts.reduce((s, p, i) => (i
        ? s + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : s), 0);
      for (let i = 1; i < pts.length; i++) {
        const d = logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (acc + d >= segTotal / 2) break;
        acc += d;
        waypoints.push([pts[i][0], pts[i][1]]);
      }
      waypoints.push([edge.mid[0], edge.mid[1]]);
      return { waypoints, distNm: Math.round(best.distNm), viaId: best.end.id,
        pathIds: best.plan.path || [], sequential: best.sequential };
    };
    const routeHome = (fleet, op) => {
      const candidates = (strategicState.bases || [])
        .filter((b) => b.isPort !== false && (b.portLv || 0) >= 1
          && logi.canFleetDock?.(fleet, b).ok
          && (isFriendlyOwner(b.owner) || logi.canFleetTreatyDock?.(strategicState, fleet, b)))
        // 出撃港は近さで割引いて優先するだけにし、遠い帰投先を
        // 無条件に選んで燃料切れを招かない（2026-12-23監査）
        .sort((x, y) => {
          const dx = logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
            * (x.id === op?.homeId ? 0.7 : 1);
          const dy = logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon)
            * (y.id === op?.homeId ? 0.7 : 1);
          return dx - dy;
        })
        .slice(0, 24);
      for (const home of candidates) {
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) <= 30) {
          return { dock: home };
        }
        const plan = logi.planFleetRouteToBase?.(strategicState, fleet, home);
        if (plan?.ok) return { home, waypoints: plan.waypoints };
      }
      return null;
    };
    const startReturn = (fleet, op, edge, reason) => {
      op.phase = 'return';
      op.returnReason = reason;
      fleet.dockedBaseId = null;
      fleet.waypoints = [];
      const home = routeHome(fleet, op);
      if (!home) {
        // 帰投先が無い（勢多型の上海ケース等）: ミッションを安全に解除し、
        // 通常運用の帰投再試行（間隔付き）に委ねる
        fleet.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
        finishMission(fleet, edge, 'abort', `終了しました（${reason}・帰投先なし）`);
        return;
      }
      if (home.dock) {
        fleet.dockedBaseId = home.dock.id;
        fleet.lat = home.dock.lat; fleet.lon = home.dock.lon; fleet.waypoints = [];
        delete fleet.aiRiverineHomeRetryTurn;
        finishMission(fleet, edge, 'complete', `終了し${home.dock.short}へ帰投しました（${reason}）`);
        return;
      }
      op.homeId = home.home.id;
      fleet.waypoints = home.waypoints;
    };
    const maybeBombard = (fleet, op, edge) => {
      if ((fleet.ammoPct ?? 100) < bal.bombardAmmoPct || fleet.portOpDoneTurn === turn) return;
      if (Number.isFinite(op.lastBombardTurn) && turn - op.lastBombardTurn < bal.bombardGapTurns) return;
      const target = [edge.a, edge.b]
        .filter((b) => b.riverPort && isWar(b.owner)
          && logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) <= 45)
        .sort((x, y) => logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
          - logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon))[0];
      if (!target) return;
      const r = shipApi.bombardBase?.(fleet, target, 'day', turn,
        strategicState.factions, 'troops', null, strategicState);
      if (!r?.ok) return;
      op.lastBombardTurn = turn;
      // bombardBase は waypoint を消すため、滞留点へ戻る航路を引き直す
      fleet.dockedBaseId = null;
      fleet.waypoints = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) > 25
        ? (routeToMidpoint(fleet, edge)?.waypoints || [[edge.mid[0], edge.mid[1]]]) : [];
      if (relevant(edge) && (ownSide || target.owner === playerSide
        || logi.isAlliedFaction?.(target.owner, playerSide))) {
        logs.push(...(r.logs || []));
      }
    };

    // --- 進行中ミッションの正規化・継続・撤退判定 ---
    const ownFleets = (strategicState.fleets || [])
      .filter((f) => f.owner === side && aliveOf(f).length);
    const encounterIdsNow = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const convoyIdsNow = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    // 同一辺重複・同時上限は正規化でも強制する（異常セーブ対策。監査）。
    // 海戦判断待ちの艦隊は動かさないが、枠と辺は占有として数える。
    const keptEdgeKeys = new Set();
    let keptMissions = 0;
    ownFleets.forEach((fleet) => {
      if (!fleet.aiRiverBlockade || !encounterIdsNow.has(fleet.id)) return;
      const op = fleet.aiRiverBlockade;
      if (op && typeof op === 'object' && op.edgeFromId && op.edgeToId) {
        keptEdgeKeys.add([op.edgeFromId, op.edgeToId].sort().join('|'));
        keptMissions++;
      }
    });
    const abortNormalize = (fleet, op) => {
      // 異常解除でも中止クールダウンを入れ、同ターン即再出撃を防ぐ。
      // 侵攻・船団との二重所属では他作戦の航路を消さない（監査）。
      cooldown[side] = Math.max(cooldown[side] || 0, turn + bal.cooldownAbort);
      fleet.aiRiverBlockade = null;
      if (op?.phase !== 'return' && !fleet.aiInvasionTargetId
        && !convoyIdsNow.has(fleet.id)) fleet.waypoints = [];
      if (fleet.dockedBaseId
        && !(strategicState.bases || []).some((b) => b.id === fleet.dockedBaseId)) {
        fleet.dockedBaseId = null;
      }
    };
    ownFleets.forEach((fleet) => {
      if (!fleet.aiRiverBlockade || encounterIdsNow.has(fleet.id)) return; // 海戦判断待ちは動かさない
      const op = fleet.aiRiverBlockade;
      // セーブ互換: 欠落・異常値・対象辺消失・混成化は安全に解除する
      if (typeof op !== 'object' || Array.isArray(op)
        || typeof op.edgeFromId !== 'string' || typeof op.edgeToId !== 'string'
        || !['sail', 'blockade', 'return'].includes(op.phase)
        || !isPureRiverine(fleet)
        || fleet.aiInvasionTargetId || convoyIdsNow.has(fleet.id)) {
        abortNormalize(fleet, op);
        return;
      }
      const edge = edgeOf(op);
      if (!edge) {
        abortNormalize(fleet, op);
        return;
      }
      const edgeKey = [edge.fromId, edge.toId].sort().join('|');
      if (keptEdgeKeys.has(edgeKey) || keptMissions >= bal.maxMissions) {
        abortNormalize(fleet, op);
        return;
      }
      keptEdgeKeys.add(edgeKey);
      keptMissions++;
      op.edgeFromId = edge.fromId; op.edgeToId = edge.toId;
      if (op.homeId !== null && op.homeId !== undefined
        && !(strategicState.bases || []).some((b) => b.id === op.homeId)) op.homeId = null;
      if (!Number.isFinite(op.launchedTurn) || op.launchedTurn > turn) op.launchedTurn = turn;
      op.launchedTurn = Math.max(0, op.launchedTurn);
      if (!Number.isFinite(op.untilTurn)) op.untilTurn = turn + bal.durationTurns;
      op.untilTurn = Math.min(op.untilTurn, op.launchedTurn + 120);
      if (op.returnReason !== undefined && typeof op.returnReason !== 'string') delete op.returnReason;
      if (op.lastBombardTurn !== undefined
        && (!Number.isFinite(op.lastBombardTurn) || op.lastBombardTurn > turn)) {
        delete op.lastBombardTurn;
      }
      // modeは端点所有の変化に追随させる（両端敵化で防御的のまま残さない）
      op.mode = [edge.a, edge.b].some((b) => isFriendlyOwner(b.owner))
        ? 'defensive' : 'offensive';
      if (op.phase === 'return') {
        const dockBase = fleet.dockedBaseId
          ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
        if (dockBase && (isFriendlyOwner(dockBase.owner)
          || logi.canFleetTreatyDock?.(strategicState, fleet, dockBase))) {
          delete fleet.aiRiverineHomeRetryTurn;
          finishMission(fleet, edge, 'complete',
            `終了し${dockBase.short}へ帰投しました（${op.returnReason || '作戦終了'}）`);
          return;
        }
        // 帰投中に燃料が尽きたら永久停滞させず、通常運用の帰投再試行へ
        if ((fleet.fuel || 0) <= 0 && fleet.waypoints?.length) {
          fleet.waypoints = [];
          fleet.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
          finishMission(fleet, edge, 'abort', '終了しました（帰投中燃料枯渇）');
          return;
        }
        if (!fleet.waypoints?.length) startReturn(fleet, op, edge, op.returnReason || '作戦終了');
        return;
      }
      // 撤退条件（既存帰投閾値＋結氷期入り・停戦・辺両端の自軍化・期限）
      const alive = aliveOf(fleet);
      const heavyDamage = alive.some((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2);
      const bothFriendly = [edge.a, edge.b].every((b) => isFriendlyOwner(b.owner));
      const anyEnemy = [edge.a, edge.b].some((b) => isWar(b.owner));
      const anyThird = [edge.a, edge.b].some((b) =>
        !isWar(b.owner) && !isFriendlyOwner(b.owner));
      const retreatReason = bothFriendly ? '辺の両端を確保'
        : anyThird ? '第三国端点の発生'
        : !anyEnemy ? '停戦・目標喪失'
        : riverEdgeFrozen(strategicState, edge) ? '結氷期入り'
        : (fleet.fuel || 0) < (fleet.maxFuel || 1000) * bal.retreatFuelFrac ? '燃料不足'
        : (fleet.ammoPct ?? 100) < bal.retreatAmmoPct ? '弾薬不足'
        : heavyDamage ? '重損傷'
        : turn >= op.untilTurn ? '作戦期限到達' : null;
      if (retreatReason) { startReturn(fleet, op, edge, retreatReason); return; }
      const distMid = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]);
      if (op.phase === 'sail') {
        if (distMid <= 25) {
          op.phase = 'blockade';
          fleet.dockedBaseId = null; fleet.waypoints = []; fleet.mission = 'patrol';
        } else if (!fleet.waypoints?.length) {
          const route = routeToMidpoint(fleet, edge);
          if (!route) { startReturn(fleet, op, edge, '航路喪失'); return; }
          fleet.dockedBaseId = null;
          fleet.waypoints = route.waypoints;
          fleet.mission = 'patrol';
        }
      }
      if (op.phase === 'blockade') {
        // 未停泊・patrolで滞留して封鎖圧を出す（停泊中は圧に数えない）
        fleet.dockedBaseId = null;
        fleet.mission = 'patrol';
        if (distMid > 25 && !fleet.waypoints?.length) {
          const route = routeToMidpoint(fleet, edge);
          if (!route) { startReturn(fleet, op, edge, '航路喪失'); return; }
          op.phase = 'sail';
          fleet.waypoints = route.waypoints;
          return;
        }
        if (distMid <= 25) fleet.waypoints = [];
        maybeBombard(fleet, op, edge);
      }
    });

    // --- 新規ミッション開始（1陣営同時1〜2・クールダウンは侵攻と同型） ---
    const active = ownFleets.filter((f) => f.aiRiverBlockade);
    if (active.length >= bal.maxMissions) return [];
    if ((cooldown[side] || 0) > turn) return [];
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const encounterFleetIds = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const candidates = ownFleets.filter((f) => {
      if (!isPureRiverine(f) || f.aiRiverBlockade || f.aiInvasionTargetId
        || f.withdrawDest || routeFleetIds.has(f.id) || encounterFleetIds.has(f.id)) return false;
      if ((f.troopLoad || []).length) return false;
      // 貨物積載中は出さない（最大45ターン滞留して貨物が死蔵する。監査）
      if (Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)) return false;
      if (aliveOf(f).some((sh) => sh.repairJob || sh.refitJob
        || sh.pendingConvoyRouteId || sh.pendingDetach
        // 重損傷艦隊は出撃させない（翌ターン即撤退でクールダウン浪費）
        || (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2)) return false;
      if ((f.fuel || 0) < (f.maxFuel || 1000) * bal.launchFuelFrac
        || (f.ammoPct ?? 100) < bal.launchAmmoPct) return false;
      // 停泊中は自軍・同盟・条約港停泊だけ。未停泊は帰投できず待機中のみ
      if (f.dockedBaseId) {
        const dock = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
        return Boolean(dock && (isFriendlyOwner(dock.owner)
          || dock.accessOwner === side
          || logi.canFleetTreatyDock?.(strategicState, f, dock)));
      }
      return !f.waypoints?.length;
    });
    if (!candidates.length) return [];
    const allyMil = allyReq(strategicState, side, 'military');
    const defensiveOnly = ['preserve', 'homeland_defense', 'soviet_defense', 'security']
      .includes(allyMil.option) && allyMil.mag >= 0.6;
    // 同盟陣営の封鎖中の辺にも重ねない（同盟で二重張り・圧二重化。監査）
    const targetedKeys = new Set((strategicState.fleets || [])
      .filter((f) => f.aiRiverBlockade?.edgeFromId && f.aiRiverBlockade?.edgeToId
        && isFriendlyOwner(f.owner))
      .map((f) => [f.aiRiverBlockade.edgeFromId,
        f.aiRiverBlockade.edgeToId].sort().join('|')));
    const convoyUsesEdge = (ac, edge) => {
      const nodes = Array.isArray(ac.pathNodeIds) && ac.pathNodeIds.length >= 2
        ? ac.pathNodeIds : [ac.fromBaseId, ac.toBaseId];
      return nodes.some((id, i) => i > 0
        && [nodes[i - 1], id].sort().join('|') === [edge.fromId, edge.toId].sort().join('|'));
    };
    const baseValue = (b) => {
      const terrainCap = { atoll: 1, small_island: 2, medium_island: 4, major_island: 5 }[b.terrainSize] || 5;
      const portCap = Math.min(b.maxPortLv || terrainCap, terrainCap);
      const airCap = Math.min(b.maxAirbaseLv || terrainCap, terrainCap);
      const expansion = Math.min(4, Math.max(0, portCap - (b.portLv || 0))
        + Math.max(0, airCap - (b.airbaseLv || 0)));
      return (b.portLv || 0) * 2 + (b.airbaseLv || 0) * 2
        + Object.values(b.industry || {}).reduce((s, v) => s + (v || 0), 0)
        + expansion * 0.7;
    };
    let best = null;
    candidates.forEach((fleet) => {
      edges.forEach((edge) => {
        if (targetedKeys.has([edge.fromId, edge.toId].sort().join('|'))) return;
        if (riverEdgeFrozen(strategicState, edge)) return; // 結氷期の辺は対象外
        if (!logi.canFleetUseRouteEdge?.(fleet, { kind: 'river', riverClass: edge.riverClass })) return;
        const enemyEnds = [edge.a, edge.b].filter((b) => isWar(b.owner));
        if (!enemyEnds.length) return; // 交戦中の相手の辺のみ
        const friendlyEnds = [edge.a, edge.b].filter((b) => isFriendlyOwner(b.owner));
        const otherEnds = [edge.a, edge.b].filter((b) => !isWar(b.owner) && !isFriendlyOwner(b.owner));
        if (otherEnds.length) return; // 中立・非交戦第三国の端点を含む辺は出さない
        const mode = friendlyEnds.length ? 'defensive' : 'offensive';
        if (defensiveOnly && mode === 'offensive') return;
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) > 1800) return;
        const route = routeToMidpoint(fleet, edge);
        if (!route || route.distNm > bal.maxDistNm) return;
        // 逐次性: 下流の敵河川港を素通りして深部の辺を封鎖しない
        if (!route.sequential) return;
        // 価値: 敵側拠点の侵攻目標value＋定期輸送需要＋水運容量枠。
        // 防御的封鎖では守る自軍河川港の価値・需要も数える。
        const enemyValues = enemyEnds.map(baseValue).sort((x, y) => y - x);
        // 敵需要は在庫・守備・航空機の正確値から読まず、港・飛行場・
        // 工業規模から推定帯（0/300/600/900）で見る（情報公開を厳しく
        // する。2026-12-23判断待ち）。自軍側の需要は正確値のまま。
        const enemyNeedEst = (b) => {
          const scale = (b.portLv || 0) * 90 + (b.airbaseLv || 0) * 60
            + Object.values(b.industry || {}).reduce((s2, v) => s2 + (v || 0), 0) * 40
            + (b.groundBattle?.active ? 300 : 0);
          return scale >= 750 ? 900 : scale >= 450 ? 600 : scale >= 200 ? 300 : 0;
        };
        const enemyNeed = Math.max(...enemyEnds.map(enemyNeedEst));
        let score = (enemyValues[0] + (enemyValues[1] || 0) * 0.4) * 18
          + Math.min(90, enemyNeed / 18)
          + Math.min(60, edge.waterCapacity / 8)
          + (mode === 'defensive' ? 25 : 15);
        if (mode === 'defensive') {
          score += Math.max(...friendlyEnds.map(baseValue)) * 10
            + Math.min(60, Math.max(...friendlyEnds.map((b) => aiFrontPortNeed(strategicState, b))) / 25);
        }
        // 定期輸送: 敵船団が使う辺は価値増、自軍船団が使う辺は相殺減
        (strategicState.autoConvoys || []).forEach((ac) => {
          if (!ac.active || ac.suspended || !convoyUsesEdge(ac, edge)) return;
          if (isWar(ac.owner)) score += 35;
          else if (isFriendlyOwner(ac.owner)) score -= 45;
        });
        // 危険: 守備・沿岸防御・敵航空も推定帯で見る（守備500名刻み・
        // 沿岸防御25刻み・航空12機刻みで切り上げ。到達率の正確値は
        // 読まない。2026-12-23判断待ち）
        const bandUp = (v, step) => Math.ceil(Math.max(0, v || 0) / step) * step;
        const defMen = bandUp(Math.max(...enemyEnds.map((b) => defenderMenOf(b, side, strategicState))), 500);
        const coastal = bandUp(Math.max(...enemyEnds.map((b) => logi.summarizeBaseDefense?.(
          b, strategicState.factions?.[b.owner])?.coastalDefense || 0)), 25);
        const enemyAir = bandUp(Math.max(...enemyEnds.map((b) => airSupportNear(strategicState, b.owner,
          { lat: edge.mid[0], lon: edge.mid[1] }))), 12);
        // 沿岸防御は数百〜千級の尺度のため上限付きで効かせる
        const danger = Math.min(70, defMen / 180) + Math.min(80, coastal * 0.12) + Math.min(60, enemyAir * 0.9);
        const gunPower = aliveOf(fleet).reduce((s, sh) => s
          + (shipApi.SHIP_CLASSES?.[sh.classKey]?.gunPower || 0), 0);
        score += Math.min(30, gunPower) - route.distNm * 0.09 - danger
          - Math.max(0, danger - 40) * (aliveOf(fleet).length < 2 ? 0.5 : 0.2);
        // NaNスコアがbestに固着して閾値を素通りしない（監査）
        if (!Number.isFinite(score)) return;
        if (!best || score > best.score) best = { fleet, edge, route, mode, score };
      });
    });
    if (!best || best.score < bal.scoreThreshold) return [];
    // 荒天中心級では新規封鎖出撃を見送る（進行中作戦は止めない）
    if ((aiWeatherAt(strategicState, best.fleet.lat, best.fleet.lon).hazard || 0) >= 0.3
      || (aiWeatherAt(strategicState, best.edge.mid[0], best.edge.mid[1]).hazard || 0) >= 0.5) return [];
    const { fleet, edge, route, mode } = best;
    const dockBase = fleet.dockedBaseId
      ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
    const homeId = dockBase && (isFriendlyOwner(dockBase.owner)
      || logi.canFleetTreatyDock?.(strategicState, fleet, dockBase)) ? dockBase.id : null;
    const atMid = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) <= 25;
    fleet.aiRiverBlockade = {
      edgeFromId: edge.fromId, edgeToId: edge.toId,
      phase: atMid ? 'blockade' : 'sail', homeId,
      untilTurn: turn + bal.durationTurns, launchedTurn: turn, mode
    };
    fleet.dockedBaseId = null;
    fleet.mission = 'patrol';
    fleet.waypoints = atMid ? [] : route.waypoints;
    delete fleet.aiRiverineHomeRetryTurn;
    if (relevant(edge)) {
      if (ownSide) {
        logs.push(`【河川封鎖】${logi.ownerLabel?.(side) || side}の${fleet.short}が${edge.a.short}―${edge.b.short}間の${mode === 'defensive' ? '防御的封鎖' : '遡航封鎖'}へ出撃しました。`);
      } else {
        logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の河川部隊が遡航を開始した模様です（目標不明）。`);
      }
    }
    return [{ fleet, edge, mode, score: Math.round(best.score) }];
  }

  // 5a. 同盟国の陸路進出（要請の攻勢方向を受けた場合のみ）。
  // タイのビルマ方面・満州国の対ソ国境方面が対象。要請がない間は動かず、
  // 守備を残し、目標守備を上回る兵力と補給がある場合だけ進撃する。
  function runAiAllyLandOffensive(strategicState, side, eraYear, eraMonth, logs) {
    const allyMil = allyReq(strategicState, side, 'military');
    if (!['burma_offensive', 'soviet_pressure'].includes(allyMil.option)) return 0;
    const logi = getLogi(), econ = getEcon(), groundApi = global.SolomonGround;
    if (!groundApi?.startLandMarch) return 0;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    if (!strategicState.aiAllyOffensiveCooldown) strategicState.aiAllyOffensiveCooldown = {};
    if ((strategicState.aiAllyOffensiveCooldown[side] || 0) > turn) return 0;
    // シャン州方面（ラシオ）のみ。ラングーン等ビルマ中南部は日本軍の担当で対象外。
    const sovietBorderIds = new Set(['chita', 'ulan_ude', 'blagoveshchensk', 'svobodny', 'khabarovsk', 'komsomolsk', 'nikolaevsk', 'ussuriysk', 'vladivostok']);
    const inTheater = (dst) => allyMil.option === 'burma_offensive'
      ? dst.id === 'lashio'
      : sovietBorderIds.has(dst.id);
    let launched = 0;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side && !b.groundBattle?.active)
      .sort((a, b) => friendlyMenAt(b, side) - friendlyMenAt(a, side));
    for (const base of ownBases) {
      if (launched >= 1) break; // 1評価で1軸まで（各個投入の防止）
      // 補給が薄い拠点からは進撃しない（投入規模に見合う備蓄を要求する）
      const ownMenTotal = (base.groundUnits || []).filter((u) => u.owner === side && !u.marching)
        .reduce((a, u) => a + (u.manpower || 0), 0);
      if ((base.food || 0) < Math.max(200, ownMenTotal * 0.03)
        || (base.ammo || 0) < Math.max(150, ownMenTotal * 0.02)) continue;
      const routes = (base.landRoutes || []).filter((lr) => {
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        return dst && dst.owner !== side && !logi.isAlliedFaction?.(dst.owner, side)
          && isWar(dst.owner) && inTheater(dst);
      });
      for (const lr of routes) {
        if (launched >= 1) break;
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        const defMen = defenderMenOf(dst, side, strategicState);
        // 守備残留は同盟国軍自身で判定する（日本軍を分母に入れて同盟国軍を
        // 全て引き抜く「盾」運用を防ぐ）
        const ownMen = (base.groundUnits || []).filter((u) => u.owner === side && !u.marching)
          .reduce((a, u) => a + (u.manpower || 0), 0);
        const reserveMen = Math.max(800, Math.round(ownMen * 0.35));
        const available = ownMen - reserveMen;
        // 効果量が小さい（軽い・条件付き）ほど慎重に、強い受諾ほど踏み込む
        const ratio = allyMil.mag >= 1.6 ? 1.3 : allyMil.mag >= 1 ? 1.45 : 1.7;
        const needMen = Math.max(1200, Math.round(defMen * ratio));
        if (available < needMen) continue;
        const capMen = Math.min(available, Math.max(6000, Math.round(defMen * 2.2)));
        const units = (base.groundUnits || [])
          .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0 && (u.orgPct ?? 100) >= 50)
          .sort((a, b) => (b.manpower || 0) - (a.manpower || 0));
        const marchIds = [];
        const splits = [];
        let marchMen = 0;
        for (const u of units) {
          if (marchMen >= needMen) break;
          const take = Math.min(u.manpower || 0, capMen - marchMen);
          if (take < 400) continue; // 断片化した部隊でも総兵力が足りれば投入できる
          const detachment = splitDetachment(u, take, turn, 'allyoff');
          if (!detachment) continue;
          if (!detachment.whole) { base.groundUnits.push(detachment.unit); splits.push({ from: u, det: detachment.unit }); }
          marchIds.push(detachment.unit.id);
          marchMen += detachment.unit.manpower || 0;
        }
        const rollback = () => splits.forEach(({ from, det }) => {
          from.manpower = (from.manpower || 0) + (det.manpower || 0);
          Object.entries(det.equipment || {}).forEach(([wk, cnt]) => { from.equipment[wk] = (from.equipment[wk] || 0) + cnt; });
          if (det.abstractEquipment) {
            from.abstractEquipment = from.abstractEquipment || {};
            Object.entries(det.abstractEquipment).forEach(([wk, cnt]) => { from.abstractEquipment[wk] = (from.abstractEquipment[wk] || 0) + cnt; });
          }
          from.skilledInvested = (from.skilledInvested || 0) + (det.skilledInvested || 0);
          if (det.equipmentCreditByCat) {
            from.equipmentCreditByCat = from.equipmentCreditByCat || {};
            Object.entries(det.equipmentCreditByCat).forEach(([cat, n]) => {
              from.equipmentCreditByCat[cat] = Number(((from.equipmentCreditByCat[cat] || 0) + n).toFixed(2));
            });
          }
          base.groundUnits = base.groundUnits.filter((x) => x !== det);
        });
        if (marchMen < needMen || !marchIds.length) { rollback(); continue; }
        const r = groundApi.startLandMarch(base, dst.id, marchIds, strategicState, side);
        if (r?.ok) {
          launched++;
          logs.push(`【同盟国作戦】${logi.ownerLabel?.(side) || side}軍が要請に応え、${base.short}から${dst.short}へ進撃を開始しました（投入約${marchMen}名）。`);
        } else {
          rollback();
        }
      }
    }
    if (launched > 0) strategicState.aiAllyOffensiveCooldown[side] = turn + 8;
    return launched;
  }

  // 5b. ソ連の陸上攻勢（1945年満州進攻の圧力）。
  // 交戦中のソ連が国境拠点から陸路で満州・朝鮮へ進撃する。守備を残し、
  // 目標守備を上回る兵力がある場合のみ、数ターン間隔で最大2軸まで。
  function runAiLandOffensive(strategicState, side, eraYear, eraMonth, logs) {
    if (side !== 'SU') return;
    const logi = getLogi(), econ = getEcon(), groundApi = global.SolomonGround;
    if (!groundApi?.startLandMarch) return;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    if (!['JP', 'MAN'].some((o) => isWar(o))) return;
    if (!strategicState.aiLandOffensiveCooldown) strategicState.aiLandOffensiveCooldown = {};
    if ((strategicState.aiLandOffensiveCooldown[side] || 0) > turn) return;
    let launched = 0;
    const frontOf = (b) => ['chita','ulan_ude','irkutsk','manzhouli','hailar','ulanhot','chifeng'].includes(b.id) ? 'zabaikal' : ['blagoveshchensk','khabarovsk','svobodny','komsomolsk','heihe','tsitsihar','jiamusi','nikolaevsk'].includes(b.id) ? 'amur' : 'primorye';
    const usedFronts = new Set();
    const borderTargets = new Set(['suifenhe', 'manzhouli', 'heihe']);
    const borderScore = (b) => (b.landRoutes || []).some((lr) => borderTargets.has(lr.to)) ? 1 : 0;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side)
      .sort((a,b)=>{const order={zabaikal:0,amur:1,primorye:2};return (order[frontOf(a)]-order[frontOf(b)])||(borderScore(b)-borderScore(a))||((friendlyMenAt(b,side))-(friendlyMenAt(a,side)));}); // 国境駅へ接する拠点を正面の先鋒にする
    for (const base of ownBases) {
      if (launched >= 3) break;
      if (usedFronts.has(frontOf(base))) continue;
      const borderPriority = { suifenhe: 0, manzhouli: 0, heihe: 0, hailar: 1, botanko: 1, tsitsihar: 1 };
      const routes = (base.landRoutes || []).filter((lr) => {
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        return dst && dst.owner !== side && !logi.isAlliedFaction?.(dst.owner, side) && isWar(dst.owner);
      }).sort((a, b) => (borderPriority[a.to] ?? 2) - (borderPriority[b.to] ?? 2)); // 国境駅（綏芬河・満洲里・黒河）経由を優先
      for (const lr of routes) {
        if (launched >= 3 || usedFronts.has(frontOf(base))) break;
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        const defMen = defenderMenOf(dst, side, strategicState);
        const ownMen = friendlyMenAt(base, side);
        const reserveMen = Math.max(800, Math.round(ownMen * 0.30));
        const available = ownMen - reserveMen;
        const needMen = Math.max(1200, Math.round(defMen * 1.45));
        if (available < needMen) continue;
        const capMen = Math.min(available, Math.max(6000, Math.round(defMen * 2.2)));
        const units = (base.groundUnits || [])
          .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0)
          .sort((a, b) => {
            const rank = (u) => {
              const prof = groundApi.getUnitBranchProfile?.(u);
              return prof?.isScreenBranch ? 0 : prof?.dominantBranch === 'armor' ? 0 : prof?.dominantBranch === 'artillery' ? 1 : 2;
            };
            return (rank(a) - rank(b)) || ((b.manpower || 0) - (a.manpower || 0));
          });
        const marchIds = [];
        const splits = [];
        let marchMen = 0;
        for (const u of units) {
          if (marchMen >= needMen) break;
          const take = Math.min(u.manpower || 0, capMen - marchMen);
          if (take < 800) continue;
          const detachment = splitDetachment(u, take, turn, 'off');
          if (!detachment) continue;
          if (!detachment.whole) { base.groundUnits.push(detachment.unit); splits.push({ from: u, det: detachment.unit }); }
          marchIds.push(detachment.unit.id);
          marchMen += detachment.unit.manpower || 0;
        }
        const rollback = () => splits.forEach(({ from, det }) => {
          from.manpower = (from.manpower || 0) + (det.manpower || 0);
          Object.entries(det.equipment || {}).forEach(([wk, cnt]) => { from.equipment[wk] = (from.equipment[wk] || 0) + cnt; });
          if (det.abstractEquipment) {
            from.abstractEquipment = from.abstractEquipment || {};
            Object.entries(det.abstractEquipment).forEach(([wk, cnt]) => { from.abstractEquipment[wk] = (from.abstractEquipment[wk] || 0) + cnt; });
          }
          from.skilledInvested = (from.skilledInvested || 0) + (det.skilledInvested || 0);
          base.groundUnits = base.groundUnits.filter((x) => x !== det);
        });
        if (marchMen < needMen || !marchIds.length) { rollback(); continue; }
        const r = groundApi.startLandMarch(base, dst.id, marchIds, strategicState);
        if (r?.ok) {
          launched++; usedFronts.add(frontOf(base));
          if (invasionRelevant(strategicState, side, dst)) {
            const playerSide = strategicState.playerSide || 'JP';
            if (side === playerSide || logi.isAlliedFaction?.(side, playerSide)) {
              logs.push(`【陸上攻勢】ソ連軍が${base.short}から${dst.short}へ進撃を開始しました（投入約${marchMen}名）。`);
            } else {
              logs.push('【諜報】国境方面でソ連軍の大規模な動きが確認されています（進撃先・規模不明）。');
            }
          }
        } else {
          rollback();
        }
      }
    }
    if (launched > 0) strategicState.aiLandOffensiveCooldown[side] = turn + 5;
  }

  // 戦略AIメイン実行（輪番評価で軽量動作）

  // 商船・鉄道車両の抽象生産発注（プレイヤーと同一キュー・同一費用）。
  // 船腹・車両の不足率で発注し、通商破壊で船腹が減るほど、鉄道隘路
  // （車両不足）で容量が落ちるほど優先度が上がる。1評価で各1ロットまで。
  // 陣営・年代別のAI目標比率（史実の船腹・車両推移に寄せる）
  function aiAbstractTargetRatio(strategicState, side, kind, atWar) {
    const y = strategicState.eraYear || 1935;
    // 米国目標比率も総動員条件付き（未開戦では1943年ピーク目標へ進まない）
    const usPeaceCap = side === 'US' && !global.SolomonHistorical?.usTotalWar?.(strategicState)
      ? global.SolomonHistorical?.CONDITION_LINKAGE?.us?.peaceAiTargetCap?.[kind] : null;
    if (kind === 'merchantCargo') {
      if (side === 'JP') return y < 1937 ? 1.05 : y < 1940 ? 1.2 : y < 1942 ? 1.45 : 1.55;
      if (side === 'US') return Math.min(usPeaceCap ?? Infinity, y < 1942 ? 1.05 : y < 1943 ? 1.5 : y < 1944 ? 2.3 : y < 1945 ? 3.1 : 3.5);
      if (side === 'UK') return 0.95;
      return atWar ? 1.02 : 0.99;
    }
    if (kind === 'merchantTanker') {
      if (side === 'JP') return y < 1940 ? 1.5 : y < 1942 ? 2.2 : 2.6; // タンカー偏重で貨物建造を止めない水準
      if (side === 'US') return Math.min(usPeaceCap ?? Infinity, y < 1942 ? 1.2 : y < 1943 ? 1.6 : y < 1944 ? 2.1 : y < 1945 ? 2.6 : 2.9);
      if (side === 'UK') return 0.95;
      return atWar ? 1.02 : 0.99;
    }
    if (kind === 'railLocomotive') {
      if (side === 'JP') return y < 1940 ? 1.15 : y < 1942 ? 1.3 : 1.45;
      if (side === 'US') return 1.05;
      if (side === 'UK') return 0.95;
      return atWar ? 1.0 : 0.98;
    }
    if (side === 'JP') return y < 1940 ? 1.2 : y < 1942 ? 1.4 : 1.6;
    if (side === 'US') return 1.1;
    if (side === 'UK') return 0.95;
    return atWar ? 1.0 : 0.98;
  }

  function runAiAbstractProduction(strategicState, side, atWar, isMobilizing) {
    const hist = global.SolomonHistorical, econ = getEcon();
    if (!hist?.abstractProductionSpec) return;
    hist.ensureHistoricalSystems?.(strategicState);
    const eraYear = strategicState.eraYear || 1935;
    // --- 商船・タンカー ---
    const dockyards = (strategicState.bases || []).filter((b) => b.owner === side && b.isDockyard && (b.portLv || 0) >= 4);
    if (dockyards.length && econ.startMerchantConstruction) {
      const usWar = global.SolomonHistorical?.usTotalWar?.(strategicState);
      const maxOrders = side === 'US' && eraYear >= 1943 && usWar ? 4
        : side === 'US' && eraYear >= 1942 && usWar ? 3
        : side === 'JP' && eraYear >= 1944 ? 3 : 2;
      for (let n = 0; n < maxOrders; n++) {
        const specs = ['merchantCargo', 'merchantTanker'].map((kind) => hist.abstractProductionSpec(strategicState, side, kind))
          .filter(Boolean)
          .map((spec) => ({ spec, ratio: (spec.current + spec.queued) / Math.max(1, spec.base),
            target: aiAbstractTargetRatio(strategicState, side, spec.kind, atWar) }))
          .filter((x) => x.ratio < x.target && (isMobilizing || x.ratio < Math.min(0.92, x.target)))
          // 不足ロット数順（比率順だと日本タンカー目標の高さで貨物が永遠に後回しになる）
          .sort((a, b) => side === 'US'
            ? (b.target - b.ratio) - (a.target - a.ratio)
            : ((b.target * b.spec.base - b.spec.current - b.spec.queued) / Math.max(1, b.spec.lotSize))
              - ((a.target * a.spec.base - a.spec.current - a.spec.queued) / Math.max(1, a.spec.lotSize)));
        if (!specs.length) break;
        let ordered = false;
        for (const { spec } of specs) {
          // 米国緊急造船の増設船台は鉄鋼を輸出枠在庫から引くため、拠点鉄鋼ゼロでも起工できる
          const yards = dockyards.slice().sort((a, b) => (b.iron || 0) - (a.iron || 0))
            .filter((b) => (b.cement || 0) >= spec.cost.cement
              && (b.heavyOil || 0) >= spec.cost.heavyOil && (b.machineTools || 0) >= spec.machineTools);
          for (const yard of yards) {
            if (econ.startMerchantConstruction(strategicState, yard, spec.kind).ok) { ordered = true; break; }
          }
          if (ordered) break;
        }
        if (!ordered) break;
      }
    }
    // --- 米国緊急造船: 大西洋岸オフマップ船台枠を目標比率まで埋める ---
    if (side === 'US') {
      const era = hist.usEmergencyEra?.(strategicState);
      let guard = 0;
      while (era && era.ways > 0 && usEmergencyBuildingCount(strategicState) < era.ways && guard++ < 20) {
        const specs = ['merchantCargo', 'merchantTanker'].map((kind) => hist.abstractProductionSpec(strategicState, side, kind))
          .filter(Boolean)
          .map((spec) => ({ spec, ratio: (spec.current + spec.queued) / Math.max(1, spec.base),
            target: aiAbstractTargetRatio(strategicState, side, spec.kind, atWar) }))
          .filter((x) => x.ratio < x.target && (isMobilizing || x.ratio < Math.min(0.92, x.target)))
          .sort((a, b) => side === 'US'
            ? (b.target - b.ratio) - (a.target - a.ratio)
            : ((b.target * b.spec.base - b.spec.current - b.spec.queued) / Math.max(1, b.spec.lotSize))
              - ((a.target * a.spec.base - a.spec.current - a.spec.queued) / Math.max(1, a.spec.lotSize)));
        if (!specs.length) break;
        // 第一候補が資材不足等で落ちたら次候補も試す（貨物だけ見て止まらない）
        if (!specs.some((x) => startUsEmergencyMerchantJob(strategicState, x.spec.kind).ok)) break;
      }
    }
    // --- 鉄道車両 ---
    const stockApi = global.SolomonStrategicStockpile;
    const factories = (strategicState.bases || []).filter((b) => b.owner === side && (b.industry?.militaryFactory || 0) > 0);
    if (factories.length && stockApi?.startRailVehicleProduction) {
      // 機関車・貨車とも不足していれば各1ロットずつ発注する
      ['railLocomotive', 'railWagon'].forEach((kind) => {
        const spec = hist.abstractProductionSpec(strategicState, side, kind);
        if (!spec) return;
        const ratio = (spec.current + spec.queued) / Math.max(1, spec.base);
        const target = aiAbstractTargetRatio(strategicState, side, kind, atWar);
        if (ratio >= target || (!isMobilizing && ratio >= Math.min(0.9, target))) return;
        const bases = factories.slice().sort((a, b) => (b.iron || 0) - (a.iron || 0))
          .filter((b) => (strategicState.factoryQueue || []).filter((q) => q.baseId === b.id).length
            < (econ.getFactoryMaxLines?.(b) ?? 0));
        for (const base of bases) {
          if (stockApi.startRailVehicleProduction(strategicState, base, kind, side).ok) break;
        }
      });
    }
  }

  // 小拠点（港1等）の補給・建設需要スコア（2026-12-20 小拠点利用）。
  // 無守備・無航空・非交戦・無工事の拠点は需要0とし、空の島へ船を回さない。
  // 需要がある小拠点は、弾薬・糧食不足に加えて港/飛行場拡張の資材不足も数える。
  function aiFrontPortNeed(strategicState, base) {
    // 河川港も定期輸送の宛先として需要を数える（2026-12-23第2段階2c）
    if (!base || (base.portLv || 0) < 1 || base.isPort === false) return 0;
    // 敵・行軍中部隊と他陣営の工事は需要に数えない（占領直後・通過部隊で船を回さない）
    const men = (Array.isArray(base.groundUnits) ? base.groundUnits : [])
      .filter((u) => u && !u.marching && (u.owner === base.owner || base.accessOwner === u.owner
        || global.SolomonHistorical?.isAlliedPair?.(u.owner, base.owner, strategicState)))
      .reduce((a, u) => a + Math.max(0, Number.isFinite(Number(u.manpower)) ? Number(u.manpower) : 0), 0);
    const aircraft = Object.values(base.airUnits && typeof base.airUnits === 'object' ? base.airUnits : {})
      .reduce((a, v) => a + Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0), 0);
    const battle = base.groundBattle?.active === true || base.groundBattle?.active === 1;
    const construction = (Array.isArray(strategicState?.facilityQueue) ? strategicState.facilityQueue : [])
      .some((q) => q && q.baseId === base.id && (!q.owner || q.owner === base.owner)
        && (q.kind === 'baseExpansion' || q.kind === 'facility'));
    if (!battle && men <= 0 && aircraft <= 0 && !construction) return 0;
    let need = 0;
    if (battle) need += 600;
    need += Math.max(0, 360 - (base.ammo || 0)) + Math.max(0, 420 - (base.food || 0));
    const canExpand = (base.portLv || 0) < (base.maxPortLv || base.portLv || 0)
      || (base.airbaseLv || 0) < (base.maxAirbaseLv || base.airbaseLv || 0);
    if (canExpand && (base.portLv || 0) <= 2) {
      need += Math.max(0, 260 - (base.cement || 0)) * 0.8 + Math.max(0, 180 - (base.iron || 0)) * 0.8; // 小規模拡張の現行費用
    }
    if (construction) need += 240;
    // 需要の担い手が大きいほど優先する（小拠点でも守備・航空機があれば埋もれない）
    need *= 1 + Math.min(1.5, men / 2000 + aircraft / 60);
    return need;
  }

  // AIの輸送船配備: 侵攻用に一定数を残し、余剰の待機輸送船を定期航路へ増強、
  // 航路がなければ前線への都度輸送（片道）か自軍港間の定期航路を新設する。
  // 宛先は港1も対象にする（需要のある小拠点のみ。aiFrontPortNeed参照）。
  function runAiTransportAssignment(strategicState, side, atWar) {
    const tp = global.SolomonStrategicTransport, logi = getLogi();
    if (!tp?.listUnassignedTransportShips) return;
    const routes = (strategicState.autoConvoys || []).filter((ac) => ac.owner === side && (ac.active || ac.suspended));
    const routeFleetIds = new Set(routes.map((ac) => ac.fleetId));
    const routeDestIds = new Set(routes.flatMap((ac) => [ac.fromBaseId, ac.toBaseId]));
    // 部隊・貨物を積んだ船は配備対象から外す（先頭1隻の失敗で全配備が止まる防止）
    const shipFree = (fleetId) => {
      const f = (strategicState.fleets || []).find((x) => x.id === fleetId);
      return f && !f.aiRiverBlockade && !(f.troopLoad || []).length
        && !Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0);
    };
    let waiting = tp.listUnassignedTransportShips(strategicState, side)
      .filter((w) => !w.pendingRouteId && shipFree(w.fleetId));
    // 洋上の単艦輸送船団も配備対象にする（積出港へ向かって運航を始める）
    const atSea = (strategicState.fleets || []).filter((f) => f.owner === side && f.type === 'TP'
      && !f.dockedBaseId && !routeFleetIds.has(f.id) && !f.aiInvasionTargetId && !f.aiRiverBlockade && !(f.troopLoad || []).length
      && !Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)
      && (f.fuel || 0) > 0
      && (f.ships || []).filter((sh) => !sh.sunk).length === 1
      && tp.isTransportShip?.((f.ships || []).find((sh) => !sh.sunk))
      && !(f.ships || []).some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach || sh.repairJob || sh.refitJob));
    // 輸送船融通の要請中は予備を薄くして航路配備を増やす（最低1隻は残す）
    const allyShipTp = allyReq(strategicState, side, 'shipping');
    // 需要の大きい小拠点（航路未整備）があるときは予備を1隻分だけ融通する
    const needySmall = (strategicState.bases || []).filter((b) => b.owner === side
      && b.isPort !== false
      && (b.portLv || 0) >= 1 && (b.portLv || 0) <= 2 && !routeDestIds.has(b.id)
      && aiFrontPortNeed(strategicState, b) > 320
      // 到達不能な河川港（遡航区分外の船しかいない等）で予備削減・増強
      // スキップを働かせない
      && (!b.riverPort || [...waiting, ...atSea.map((f) => ({ fleetId: f.id }))].some((w) => {
        const f = (strategicState.fleets || []).find((x) => x.id === w.fleetId);
        return f && logi.canFleetDock(f, b).ok
          && logi.planFleetRouteToBase?.(strategicState, f, b).ok;
      })));
    const reserve = Math.max(1, (allyShipTp.option === 'transport'
      ? Math.max(1, (atWar ? 3 : 2) - Math.round(allyShipTp.mag))
      : (atWar ? 3 : 2)) - (needySmall.length ? 1 : 0)); // 侵攻・上陸用に残す輸送船
    if (waiting.length + atSea.length <= reserve) return;
    if (!waiting.length) {
      if (!atSea.length) return;
      const f = atSea[0];
      const ship = (f.ships || []).find((sh) => !sh.sunk);
      // 積出港候補に河川港も含める。距離は河川経路nmで測り、
      // 遡航できない河川港は候補から外す（2026-12-23第2段階2c）。
      const portDist = (b) => {
        if (!b.riverPort) return logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon);
        const plan = logi.planFleetRouteToBase ? logi.planFleetRouteToBase(strategicState, f, b) : null;
        return plan?.ok ? plan.nm : Infinity;
      };
      const ports = (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false
        && (b.portLv || 0) >= 2)
        .map((b) => ({ b, d: portDist(b) }))
        .filter((x) => Number.isFinite(x.d))
        .sort((a, b) => a.d - b.d)
        .map((x) => x.b);
      if (!ports.length) return;
      waiting = [{ fleetId: f.id, shipName: ship.name, baseId: ports[0].id }];
    }
    // 需要の大きい小拠点へ航路が無い間は、既存航路への増強より新規航路を優先する
    // （主要港竣工船が主要港間航路へ吸収され続け、小拠点が永久に後回しになる防止）
    if (!needySmall.length) {
      for (const w of waiting) {
        const matching = routes.filter((ac) => ac.fromBaseId === w.baseId || ac.toBaseId === w.baseId);
        for (const route of matching) {
          const r = tp.assignShipToConvoyRoute(strategicState, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
          if (r.ok) return;
        }
      }
    }
    // 寄港地が一致しない場合は航路数によらず新規航路を許可する（永久待機防止）
    const routeCap = 4 + (allyShipTp.option === 'transport' ? Math.round(2 * allyShipTp.mag) : 0);
    if (routes.length >= routeCap && !needySmall.length) return;
    // 積出港は在庫のある主要港を優先し、空の港1小拠点から積み出さない・幽閉させない。
    // 待機船は全件順に試し、1隻の失敗で止まらないようにする。
    const originScore = (baseId) => {
      const b = (strategicState.bases || []).find((x) => x.id === baseId);
      if (!b) return -1;
      // 需要のある小拠点は積出港にしない（補給先から吸い出す逆転の防止）
      if ((b.portLv || 0) <= 2 && aiFrontPortNeed(strategicState, b) > 120) return -1;
      // 備蓄下限（上限12%・最大250）を超えて実際に積める量だけを数える
      // （空の主要港を積出港にして船を幽閉させない）
      const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(b) : (b.maxStock || {});
      const loadable = ['ammo', 'food', 'cement', 'iron'].reduce((a, k) => {
        const reserve = Math.min(250, Math.round((maxS[k] || 0) * 0.12));
        return a + Math.max(0, (Number.isFinite(b[k]) ? b[k] : 0) - reserve);
      }, 0);
      return loadable > 0 ? ((b.portLv || 0) >= 2 ? 100000 : 0) + loadable : -1;
    };
    const orderedWaiting = waiting.slice().sort((a, b) => originScore(b.baseId) - originScore(a.baseId));
    for (const w of orderedWaiting) {
      const fromBase = (strategicState.bases || []).find((b) => b.id === w.baseId);
      if (!fromBase || originScore(w.baseId) < 0) continue;
      const ownPorts = (strategicState.bases || []).filter((b) => b.owner === side && b.id !== fromBase.id
        && b.isPort !== false && (b.portLv || 0) >= 1);
      if (!ownPorts.length) continue;
      // 宛先選定の距離は直線ではなく河川経路nmで測る（上海—重慶は河川984nm）。
      // 切り離す1隻で遡航できない河川港は距離無限大として候補から外れる。
      const wFleet = (strategicState.fleets || []).find((f) => f.id === w.fleetId);
      const wShip = (wFleet?.ships || []).find((sh) => !sh.sunk && sh.name === w.shipName);
      const distCache = new Map();
      const dist = (b) => {
        if (!distCache.has(b.id)) {
          let d;
          if (fromBase.riverPort || b.riverPort) {
            const leg = wShip && tp.planConvoyLeg
              ? tp.planConvoyLeg(strategicState, { ...wFleet, ships: [wShip] }, fromBase, b) : null;
            d = leg?.ok ? leg.nm : Infinity;
          } else {
            d = logi.calcNauticalMiles(fromBase.lat, fromBase.lon, b.lat, b.lon);
          }
          distCache.set(b.id, d);
        }
        return distCache.get(b.id);
      };
      // 戦時は需要の大きい前線港（港1含む）へ都度輸送（片道）。距離で割り、
      // 近い小拠点が遠い大拠点に常に負ける／空の島が最優先になる両極端を避ける。
      // 既に航路のある宛先への重複作成はしない。
      const arrivalOf = (b) => global.SolomonHistorical?.supplyArrivalRate?.(strategicState, side, b.id) ?? 1;
      // 天候第2段階: 荒天方面の宛先は優先度を軽く下げる（航路作成は止めない。
      // 到達率側の天候と重なるため係数は控えめにする）。
      const wxDestFactor = (b) => 0.85 + 0.15 * (aiWeatherAt(strategicState, b.lat, b.lon).navMul ?? 1);
      const frontPort = atWar ? ownPorts
        .map((b) => { const needRaw = aiFrontPortNeed(strategicState, b) * (0.3 + 0.7 * arrivalOf(b)); return { b, needRaw, need: needRaw * wxDestFactor(b), d: dist(b), rate: arrivalOf(b) }; })
        .filter((x) => x.rate >= 0.15)
        .filter((x) => x.needRaw > 120 && x.d <= 2500 && !routeDestIds.has(x.b.id))
        .sort((a, b) => (b.need / (1 + b.d / 900)) - (a.need / (1 + a.d / 900)))[0]?.b : null;
      if (frontPort) {
        const r = tp.createConvoyRouteForShip(strategicState, { fleetId: w.fleetId, shipName: w.shipName,
          fromBaseId: fromBase.id, toBaseId: frontPort.id,
          outboundResources: ['ammo', 'food', 'cement', 'iron'], returnResources: [], oneWay: true });
        if (r?.ok !== false) return;
        continue;
      }
      // 輸送船融通の要請中は、こちら側（プレイヤー国）の港への航路を優先する
      const playerPorts = allyShipTp.option === 'transport'
        ? (strategicState.bases || []).filter((b) => b.owner === (strategicState.playerSide || 'JP')
          && b.isPort !== false && (b.portLv || 0) >= 2
          && dist(b) >= 300 && dist(b) <= 2500)
          .sort((a, b) => dist(a) - dist(b))
        : [];
      // 需要の大きい小拠点へは、主要港より先に定期航路を引いて建設資材・補給を
      // 運ぶ。港1→2拡張は現地在庫だけでは資材が足りず、輸送が来なければ
      // 着工できないため（平時の小拠点開発の足）。
      const smallDest = ownPorts
        .map((b) => { const needRaw = aiFrontPortNeed(strategicState, b) * (0.3 + 0.7 * arrivalOf(b)); return { b, needRaw, need: needRaw * wxDestFactor(b), d: dist(b), rate: arrivalOf(b) }; })
        .filter((x) => x.rate >= 0.15)
        .filter((x) => (x.b.portLv || 0) <= 2 && x.d >= 120 && x.d <= 2500 && x.needRaw > 320
          && !routeDestIds.has(x.b.id))
        .sort((a, b) => (b.need / (1 + b.d / 900)) - (a.need / (1 + a.d / 900)))[0]?.b;
      const dest = playerPorts[0] || smallDest
        || ownPorts.filter((b) => (b.portLv || 0) >= 3 && dist(b) >= 300 && dist(b) <= 2500)
          .sort((a, b) => dist(a) - dist(b))[0];
      if (!dest) continue;
      // 日本の港への航路は、相手国の産品を日本へ運ぶ向きにする。
      // 小拠点宛の復路では糧食等を持ち帰らない（補給先から吸い出す逆転の防止）。
      const toPlayer = dest.owner === (strategicState.playerSide || 'JP');
      const outbound = toPlayer
        ? (side === 'TH' ? ['food'] : side === 'MAN' ? ['ironOre', 'coal', 'food'] : ['food', 'ironOre'])
        : ['ammo', 'food', 'cement', 'iron'];
      const inbound = toPlayer ? ['ammo', 'cement']
        : (dest.portLv || 0) <= 2 ? [] : ['ironOre', 'crudeOil', 'food'];
      const r = tp.createConvoyRouteForShip(strategicState, { fleetId: w.fleetId, shipName: w.shipName,
        fromBaseId: fromBase.id, toBaseId: dest.id,
        outboundResources: outbound, returnResources: inbound, oneWay: false });
      if (r?.ok !== false) return;
    }
  }

  // 徴用輸送船の確保（2026-12-20）: 輸送船を建造できない陣営でも、船腹から
  // 転換して保有目標まで確保する。建造可能陣営も、工廠が無い・目標に大きく
  // 足りない場合の補完として使う（造船側の目標判定と同じ数え方で二重確保を防ぐ）。
  function runAiRequisition(strategicState, side, atWar) {
    const econ = getEcon(), shipApi = global.SolomonShips;
    if (!econ?.startRequisitionedTransport || !shipApi) return 0;
    const transportRoles = ['LSV', 'APD', 'TP'];
    const countTransport = () => (strategicState.fleets || []).filter((f) => f.owner === side)
      .reduce((acc, f) => acc + (f.ships || [])
        .filter((sh) => !sh.sunk && transportRoles.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role)).length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side
        && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship'
          && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length : 0);
    let desired = atWar ? (['US', 'UK', 'JP', 'SU'].includes(side) ? 6 : 4) : 3;
    const allyShip = allyReq(strategicState, side, 'shipping');
    if (allyShip.option === 'transport') desired += Math.round(3 * allyShip.mag);
    // 英国は1940年以降、Empire型標準貨物船の新造枠を残すため徴用だけで
    // 目標を埋めない（徴用船は速く安いので、放っておくと標準船が永遠に
    // 発注されない。残りは本土枠の新造で埋まる）。
    if (side === 'UK' && atWar && (strategicState.eraYear || 1935) >= 1940) {
      desired = Math.max(3, desired - 2);
    }
    // 船腹を削り過ぎない下限: 初期船腹の25%を切る徴用はしない
    // （貿易・前線補給が止まるほど船を軍へ回さない）。
    const hist = global.SolomonHistorical;
    const cargoNow = strategicState.historical?.shipping?.[side]?.cargo || 0;
    const cargoFloor = (hist?.SHIPPING_BASE?.[side]?.cargo || 0) * 0.25;
    const tonnage = hist?.requisitionedTransportSpec?.(side)?.tonnage;
    if (!tonnage) return 0;
    // 転換港は港湾Lvの高い自軍港を優先（主要港で艤装し、配備側が小拠点へ運ぶ）
    const ports = (strategicState.bases || [])
      .filter((b) => b.owner === side && b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 2)
      .sort((a, b) => (b.portLv || 0) - (a.portLv || 0));
    let started = 0;
    // 英国は開戦後、大型客船（徴用兵員輸送船）を優先して1隻確保する。
    // 高速・大容量だが船腹15,000トンと生涯6隻の貴重船のため、
    // 同時保有が無い場合だけ試み、失敗したら通常の徴用船へ進む。
    const linerSpec = side === 'UK' && atWar && (strategicState.eraYear || 1935) >= 1939
      ? hist?.requisitionedTransportSpec?.('UK', 'uk_hmt_liner_tp') : null;
    const linerHeld = linerSpec ? (strategicState.fleets || []).filter((f) => f.owner === side)
      .reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk && sh.classKey === 'uk_hmt_liner_tp').length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side && q.classKey === 'uk_hmt_liner_tp').length : 0;
    // 1回の輪番で最大2隻まで（船腹の急減と単艦艦隊の増殖を防ぐ）。
    // 下限判定は実際に引き出した合計トン数で行う（客船15,000tの後に
    // 通常船を続けると、隻数×通常トン数では過小評価になる）。
    let spentTonnage = 0;
    while (countTransport() < desired && started < 2) {
      const tryLiner = Boolean(linerSpec && linerHeld + started === 0
        && cargoNow - spentTonnage - linerSpec.tonnage >= cargoFloor);
      if (!tryLiner && cargoNow - spentTonnage - tonnage < cargoFloor) break;
      let done = false;
      for (const port of ports) {
        const r = econ.startRequisitionedTransport(strategicState, port, null,
          tryLiner ? 'uk_hmt_liner_tp' : null);
        if (r.ok) {
          started++; done = true;
          spentTonnage += tryLiner ? linerSpec.tonnage : tonnage;
          break;
        }
      }
      if (!done && tryLiner && cargoNow - spentTonnage - tonnage >= cargoFloor) {
        // 客船が取れない（資材・乗員・上限）場合は通常船で埋める
        for (const port of ports) {
          const r = econ.startRequisitionedTransport(strategicState, port);
          if (r.ok) { started++; done = true; spentTonnage += tonnage; break; }
        }
      }
      if (!done) break;
    }
    return started;
  }

  function processStrategicAITurn(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || strategicState.mode !== 'strategic') return logs;

    const playerSide = strategicState.playerSide || 'JP';
    const turn = strategicState.currentTurn || 1;
    const eraYear = strategicState.eraYear || 1935;
    const eraMonth = strategicState.eraMonth || 1;
    const aiFactions = (logi.ALL_FACTIONS || []).filter((code) => code !== playerSide);

    aiFactions.forEach((side, idx) => {
      // 河川港第3段階3a: 混成艦隊を侵攻処理の前に分離し、海洋艦を
      // 同ターンの侵攻・通常運用へ解放する（プレイヤー艦隊は対象外）
      runAiRiverineFleetSeparation(strategicState, side, logs);
      runAiInvasion(strategicState, side, eraYear, eraMonth, logs);
      // 河川港第3段階3b: 遡航封鎖ミッション（分離後の河川側が同ターンに出撃可）
      runAiRiverBlockade(strategicState, side, eraYear, eraMonth, logs);
      runAiAllyLandOffensive(strategicState, side, eraYear, eraMonth, logs);
      runAiLandOffensive(strategicState, side, eraYear, eraMonth, logs);
      // 3ターン周期の輪番評価（全陣営の負荷分散）
      if ((turn + idx) % 3 !== 0) return;

      const doctrine = AI_FACTION_DOCTRINES[side] || AI_FACTION_DOCTRINES.UK;
      const atWar = isFactionAtWarWithAnyone(side, eraYear, eraMonth);
      const isMobilizing = atWar || eraYear >= (doctrine.mobilizationYear || 1939);
      // プレイヤーと同盟関係にある陣営（満州国等）は動員ゲートを免除して産業AIを回す。
      // 1935〜36年に満州の産業が完全停止するのを解消する。敵・中立の平時ゲートは維持し、
      // 軍事生産の発注ゲート（isMobilizing）は従来どおりとする。
      const alliedWithPlayer = Boolean(global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState));
      const industryActive = isMobilizing || alliedWithPlayer;

      // 輸入・供与補充は平時から細く続く（動員前でも減耗のみにしない）
      const importRes = runImportedReplenishment(strategicState, side);
      if (importRes?.aidConsumed > 0) {
        const summary = global.SolomonHistorical?.allyRequestSummary?.(strategicState, side);
        logs.push(`【同盟国支援】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}への航空機・装備供与のため、工作機械${importRes.aidConsumed}を供与しました（今月の供与 ${summary?.aidUsed ?? importRes.aidConsumed}／上限${summary?.aidCapMonthly ?? '-'}）。上限は外交画面で変更できます。`);
      } else if (importRes?.reason === 'aidCap') {
        const rec = global.SolomonHistorical?.ensureAllyRequest?.(strategicState, side);
        const monthKey = eraYear * 12 + eraMonth;
        if (rec && rec.aidCapNotifiedMonth !== monthKey) {
          rec.aidCapNotifiedMonth = monthKey;
          logs.push(`【同盟国支援】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}への供与は、今月の支援上限に達したため止まっています。外交画面で上限を上げると再開します。`);
        }
      }
      // 動員前でも既存プールの配備は行う。発注は動員後（または交戦中）のみ。
      runAiMilitaryProduction(strategicState, side, atWar, isMobilizing);
      runAiAbstractProduction(strategicState, side, atWar, isMobilizing);
      // 徴用は配備の直前（抽象生産で増えた船腹を即座に削らない順序）
      if (isMobilizing || alliedWithPlayer) runAiRequisition(strategicState, side, atWar);
      runAiTransportAssignment(strategicState, side, atWar);
      if (industryActive) {
        runAiIndustry(strategicState, side, eraYear, logs);
        runAiShipbuilding(strategicState, side, doctrine, atWar);
      } else if (side === 'UK') {
        // 平時も本土枠の東洋向け建造だけは細く続く（現地建造は動員後）。
        runAiShipbuilding(strategicState, side, doctrine, atWar, true);
      }
      runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth);
    });

    return logs;
  }

  global.SolomonStrategicAI = {
    processStrategicAITurn,
    runAiAbstractProduction, runAiTransportAssignment, runAiRequisition, aiFrontPortNeed,
    runImportedReplenishment,
    importSupplyFactor,
    runAiInvasion,
    runAiFleetOperations, fleetHasRiverineShips, runAiRiverineFleetSeparation,
    runAiRiverBlockade, riverBlockadeEdges, runAiShipbuilding,
    runAiAllyLandOffensive,
    runAiLandOffensive,
    defenderMenOf,
    INVASION_BALANCE,
    UK_OFFMAP, ensureUkOffmap, ukOffmapEra, ukOffmapSummary, processUkOffmap,
    startUkOffmapJob, ukOffmapArrivalPort, ukOffmapOrderCost,
    ukOffmapMerchantIron,
    isUkLocalShipClass, isUkHeavyGroundCategory,
    ensureUsEmergency, startUsEmergencyMerchantJob, processUsEmergencyShipbuilding,
    usEmergencySummary, usEmergencyBuildingCount
  };
})(window);