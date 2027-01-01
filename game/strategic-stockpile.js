(function(global){
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(getLogi().isFriendlyFaction?.(owner, side)); // 正本: game/logistics.js
  const syncBaseFuelTotal = (b) => global.SolomonLogistics?.syncBaseFuelTotal?.(b);
  const addToBaseMax = (b,k,a) => global.SolomonStrategicEconomy?.addToBaseMax?.(b,k,a);
  const ensureGarrisonUnit = (base, owner, name, mp, strategicState = null) => global.SolomonStrategicEconomy.ensureGarrisonUnit(base, owner, name, mp, strategicState);
  // 各国共通枠トラック削除（2026-12-23）: 旧セーブの `truck` を所有陣営の
  // 国別トラックへ付け替える。国別が無い陣営は軍馬へ（輸送能力を残す）。
  // 正規化（未知キー除去）より前に実行し、同一 state には1回だけ走査する。
  const LEGACY_TRUCK_BY_OWNER = {
    JP: 'type94_truck', US: 'us_gmc_truck', UK: 'uk_morris_truck', AU: 'au_ford_truck',
    NL: 'chevrolet_15t_truck', FR: 'fr_renault_truck', SU: 'su_zis5_truck',
    CN: 'cn_import_truck', TH: 'th_truck'
  };
  const legacyTruckMigrated = new WeakSet();
  function migrateLegacyTruck(strategicState) {
    if (!strategicState || legacyTruckMigrated.has(strategicState)) return;
    legacyTruckMigrated.add(strategicState);
    const targetOf = (owner) => LEGACY_TRUCK_BY_OWNER[owner] || 'horse';
    const moveBag = (bag, owner) => {
      if (!bag || typeof bag !== 'object' || !('truck' in bag)) return;
      const n = Math.floor(Number(bag.truck));
      delete bag.truck;
      if (Number.isFinite(n) && n !== 0) {
        const key = targetOf(owner);
        bag[key] = (Math.floor(Number(bag[key])) || 0) + n;
      }
    };
    moveBag(strategicState.stockpile?.weapons, strategicState.playerSide || 'JP');
    Object.entries(strategicState.stockpileBySide || {}).forEach(([side, pool]) => moveBag(pool?.weapons, side));
    (strategicState.factoryQueue || []).forEach((q) => {
      if (q && q.itemKey === 'truck') {
        q.itemKey = targetOf(q.owner || strategicState.playerSide || 'JP');
        q.itemName = getItemDisplayName('ground', q.itemKey);
      }
    });
    (strategicState.bases || []).forEach((b) => {
      (b.groundUnits || []).forEach((u) => moveBag(u?.equipment, u?.owner || b.owner));
    });
    (strategicState.fleets || []).forEach((f) => moveBag(f?.equipmentCargo?.weapons, f?.owner));
    (strategicState.facilityQueue || []).forEach((q) => {
      if (!q) return;
      moveBag(q.equipment, q.owner);
      moveBag(q.abstractEquipment, q.owner);
      Object.values(q.supportEquipment || {}).forEach((eq) => moveBag(eq, q.owner));
      Object.values(q.supportAbstractEquipment || {}).forEach((eq) => moveBag(eq, q.owner));
    });
  }
  function ensureStrategicStockpile(strategicState) {
    if (!strategicState) return { aircraft: {}, weapons: {} };
    // if改修廃止（2026-12-26）: 未知キー除去で機数・車両数が消える前に改修元／史実型式へ寄せる
    getLogi().migrateRemovedIfRefits?.(strategicState);
    migrateLegacyTruck(strategicState);
    if (!strategicState.stockpile || typeof strategicState.stockpile !== 'object') {
      const world = global.SolomonStrategicWorld;
      strategicState.stockpile = world?.createInitialStockpile
        ? world.createInitialStockpile(strategicState.playerSide || 'JP', strategicState.eraYear || 1935)
        : { aircraft: {}, weapons: {} };
    }
    // 軽量化: 有効カタログの有無は呼び出しごとに1回だけ判定する。従来は備蓄キーごとに
    // Object.keys(validKeys).length（数百件の配列確保）を数え直していた。
    const validAir = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    const validGround = global.SolomonGround?.GROUND_WEAPON_TYPES || null;
    const hasValidAir = Boolean(validAir) && Object.keys(validAir).length > 0;
    const hasValidGround = Boolean(validGround) && Object.keys(validGround).length > 0;
    const normBucket = (bucket, validKeys, hasValidKeys) => {
      if (!bucket || typeof bucket !== 'object') return {};
      const keys = Object.keys(bucket);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = Math.floor(Number(bucket[k]));
        // 未知キー（旧セーブの削除済み兵器・"undefined"等）は除去し、配備で拡散させない
        if (!Number.isFinite(v) || (hasValidKeys && !validKeys[k])) delete bucket[k];
        else bucket[k] = Math.max(0, v);
      }
      return bucket;
    };
    strategicState.stockpile.aircraft = normBucket(strategicState.stockpile.aircraft, validAir, hasValidAir);
    strategicState.stockpile.weapons = normBucket(strategicState.stockpile.weapons, validGround, hasValidGround);
    if (!Array.isArray(strategicState.factoryQueue)) strategicState.factoryQueue = [];
    // 工場ジョブ正規化（旧セーブ: owner欠落はプレイヤー、lotSize欠落は既定ロット）
    // 軽量化: 除外判定と正規化を1回の走査にまとめ、kind の includes 配列確保を避ける
    const keptQueue = [];
    for (let i = 0; i < strategicState.factoryQueue.length; i++) {
      const q = strategicState.factoryQueue[i];
      if (!q || typeof q !== 'object' || !q.itemKey) continue;
      if (!(q.kind === 'railLocomotive' || q.kind === 'railWagon' || !validAir || !validGround || validAir[q.itemKey] || validGround[q.itemKey])) continue;
      if (!q.owner) q.owner = strategicState.playerSide || 'JP';
      if (q.kind !== 'aircraft' && q.kind !== 'ground' && q.kind !== 'railLocomotive' && q.kind !== 'railWagon') q.kind = validAir?.[q.itemKey] ? 'aircraft' : 'ground';
      const lot = Math.floor(Number(q.lotSize));
      q.lotSize = Number.isFinite(lot) && lot > 0 ? lot : (q.kind === 'aircraft' ? 6 : 4);
      if (q.kind === 'aircraft' || q.kind === 'ground') q.lotSize = Math.min(q.lotSize, 24);
      if (q.kind === 'railLocomotive') q.lotSize = Math.min(q.lotSize, 600);
      if (q.kind === 'railWagon') q.lotSize = Math.min(q.lotSize, 20000);
      q.daysLeft = Number.isFinite(q.daysLeft) ? Math.max(0, q.daysLeft) : (Number.isFinite(q.totalDays) ? Math.max(0, q.totalDays) : 0);
      if (!Number.isFinite(q.totalDays) || q.totalDays < q.daysLeft) q.totalDays = q.daysLeft;
      if (!q.unitLabel) q.unitLabel = q.kind === 'aircraft' ? '機' : (q.kind.startsWith('rail') ? '両' : '門/両');
      if (!q.itemName) q.itemName = q.itemKey;
      keptQueue.push(q);
    }
    strategicState.factoryQueue = keptQueue;
    // 陣営別備蓄: 既存 stockpile はプレイヤー分の参照として維持し、AI分は stockpileBySide へ分離する
    if (!strategicState.stockpileBySide || typeof strategicState.stockpileBySide !== 'object') strategicState.stockpileBySide = {};
    const sideKeys = Object.keys(strategicState.stockpileBySide);
    for (let i = 0; i < sideKeys.length; i++) {
      const pool = strategicState.stockpileBySide[sideKeys[i]];
      if (!pool || typeof pool !== 'object') continue;
      pool.aircraft = normBucket(pool.aircraft, validAir, hasValidAir);
      pool.weapons = normBucket(pool.weapons, validGround, hasValidGround);
    }
    strategicState.stockpileBySide[strategicState.playerSide || 'JP'] = strategicState.stockpile;
    return strategicState.stockpile;
  }

  const getItemDisplayName = (kind, key) => kind === 'aircraft'
    ? (global.SolomonAircraft?.AIRCRAFT_TYPES?.[key]?.name || key)
    : (global.SolomonGround?.GROUND_WEAPON_TYPES?.[key]?.name || key);

  function validateHomelandPoolOp(strategicState, base, kind, itemKey, requireStock = true, denyMsg = '国家備蓄からの出し入れは日本本土の拠点内でのみ実施できます。') {
    const world = global.SolomonStrategicWorld;
    if (!strategicState || !base || !world) return { ok: false, reason: 'この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    const playerSide = strategicState.playerSide || 'JP';
    if (!world.isHomelandBase?.(base, playerSide)) return { ok: false, reason: denyMsg };
    const pool = ensureStrategicStockpile(strategicState);
    const bucket = kind === 'aircraft' ? pool.aircraft : pool.weapons;
    const avail = bucket[itemKey] || 0;
    if (requireStock && avail <= 0) return { ok: false, reason: '国家備蓄に該当機材の在庫がありません。' };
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

  function getFactionStockpile(strategicState, side) {
    ensureStrategicStockpile(strategicState);
    if (!strategicState.stockpileBySide[side]) strategicState.stockpileBySide[side] = { aircraft: {}, weapons: {} };
    const pool = strategicState.stockpileBySide[side];
    if (!pool.aircraft || typeof pool.aircraft !== 'object') pool.aircraft = {};
    if (!pool.weapons || typeof pool.weapons !== 'object') pool.weapons = {};
    return pool;
  }

  // 装備カテゴリと部隊カテゴリの適合（直接配備の共通判定）
  const EQUIP_UNIT_CATEGORIES = {
    armor: ['armor', 'infantry'], artillery: ['artillery', 'infantry'], antiAir: ['antiAir', 'artillery', 'infantry'],
    coastalArtillery: ['artillery', 'coastalArtillery'], infantryWeapon: ['infantry', 'artillery', 'armor', 'recon', 'security'],
    logistics: ['infantry', 'artillery', 'armor', 'logistics', 'engineer', 'medical'],
    heavyMachinery: ['engineer', 'infantry'], landingCraft: ['infantry', 'engineer']
  };
  const equipUnitCap = (u) => Math.max(24, Math.min(160, Math.round((u.manpower || 0) / 120)));
  const equipHeldTotal = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
  function recalcEquipmentFill(unit) {
    if (!unit) return 1;
    // カテゴリ別加重平均（historical-systems が正本）。単調増加にはしない。
    if (global.SolomonHistorical?.ensureEquipmentFill) return global.SolomonHistorical.ensureEquipmentFill(unit);
    const cats = new Set(Object.entries(unit.equipment || {}).filter(([, v]) => v > 0)
      .map(([k]) => global.SolomonGround?.GROUND_WEAPON_TYPES?.[k]?.category || 'infantryWeapon'));
    const needPerCat = Math.max(8, Math.round((unit.manpower || 0) / 60));
    unit.equipmentFill = cats.size ? Math.max(0, Math.min(1, equipHeldTotal(unit) / (needPerCat * cats.size))) : 0;
    return unit.equipmentFill;
  }

  function startFactoryProduction(strategicState, base, kind, itemKey, ownerSide = null) {
    const world = global.SolomonStrategicWorld;
    const owner = ownerSide || strategicState.playerSide || 'JP';
    // プレイヤーは従来通り本土制限、AIは自軍軍需工場拠点から発注できる（生産統一）
    const chk = owner === (strategicState.playerSide || 'JP')
      ? validateHomelandPoolOp(strategicState, base, kind, itemKey, false, '航空機工場・陸軍工廠の生産発注は日本本土の工業拠点でのみ実施できます。')
      : (base && base.owner === owner ? { ok: true, playerSide: owner } : { ok: false, reason: '自軍拠点ではありません。' });
    if (!chk.ok) return chk;
    if (base.groundBattle?.active || global.SolomonHistorical?.hostilePresentAt?.(strategicState, base, owner)) {
      return { ok: false, reason: `${base.short}は地上戦闘中のため工場生産を発注できません。` };
    }
    if ((base.industry?.militaryFactory || 0) <= 0) {
      return { ok: false, reason: `${base.short}には軍需工場施設がありません（京浜・横須賀・中京・大阪・神戸・呉・北九州・佐世保・長崎・舞鶴・室蘭を選択してください）。` };
    }

    const eraYear = strategicState.eraYear || 1935;
    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey) && c.owner === owner);
    if (!entry) return { ok: false, reason: '生産対象の設計図が見つかりません。' };
    // 英国オフマップ化: 航空機と重装備は本土生産→輸送。インド現地工場は
    // 英印軍向け軽装備（歩兵火器・輜重）のみ生産する。
    if (owner === 'UK' && kind === 'aircraft') {
      return { ok: false, reason: '英国の航空機は本土で生産され、船腹を使って東洋へ輸送されます（現地工場では生産できません）。' };
    }
    if (owner === 'UK' && kind === 'ground'
      && global.SolomonStrategicAI?.isUkHeavyGroundCategory?.(global.SolomonGround?.GROUND_WEAPON_TYPES?.[itemKey]?.category)) {
      return { ok: false, reason: '英国の重装備（砲兵・機甲・対空等）は本土で生産され、船腹を使って東洋へ輸送されます。現地工場は歩兵火器・輜重のみです。' };
    }
    if (eraYear < entry.minYear || (world.isCatalogEntryUnlocked && !world.isCatalogEntryUnlocked(entry, strategicState.factions, eraYear, owner))) {
      return { ok: false, reason: '技術研究が未完了のため量産開始できません。' };
    }
    // 生産終了年（2026-12-21）: 一覧から消えた旧式を直接発注できないようにする。
    // 発注済みジョブは終了年をまたいでも完成し、既存在庫の配備は影響を受けない。
    if (Number.isFinite(entry.maxYear) && eraYear > entry.maxYear) {
      const successorName = entry.successorKey ? getItemDisplayName(kind, entry.successorKey) : null;
      return { ok: false, reason: `${getItemDisplayName(kind, itemKey)}は${entry.maxYear}年で生産を終了しました。${successorName ? `後継の${successorName}を生産してください。` : 'より新しい型を生産してください。'}` };
    }
    // 調達期間つき国内組立（ホーク系など）も発注APIで検証する（一覧経由だけに頼らない）。
    if (world.procurementProductionOpen && !world.procurementProductionOpen(entry, strategicState)) {
      return { ok: false, reason: `${getItemDisplayName(kind, itemKey)}の国内組立・調達期間は終了しています。より新しい型を生産してください。` };
    }

    const maxLines = global.SolomonStrategicEconomy?.getFactoryMaxLines?.(base) ?? 0;
    if (maxLines <= 0) {
      return { ok: false, reason: `${base.short}の軍需工場は損傷により全ライン停止しています（修理完了まで発注不可）。` };
    }
    if (strategicState.factoryQueue.filter((q) => q.baseId === base.id).length >= maxLines) {
      return { ok: false, reason: `${base.short}の軍需工場ライン（最大${maxLines}ライン同時・損傷反映）が満杯です。` };
    }

    // 中国調達の総数上限は予約/納入を分離する。発注時に予約し、完了で納入へ移し、
    // 中断で予約を戻す。ロットが残上限を超える場合は部分ロットにする。
    const pr = entry.procurement;
    let chinaReserveKey = null;
    let chinaCapLeft = Infinity;
    if (pr && (pr.mode === 'domestic' || pr.domesticCopy) && (pr.owner ? pr.owner === owner : ['CN', 'CCP'].includes(owner))) {
      const cap = pr.domesticCopy ? pr.domesticCap : pr.totalCap;
      if (cap) {
        chinaReserveKey = pr.domesticCopy ? `${itemKey}_domestic` : itemKey;
        const cp = global.SolomonStrategicTransport?.ensureChinaProcurement?.(strategicState);
        const used = (cp?.deliveredByKey?.[chinaReserveKey] || 0) + (cp?.reservedByKey?.[chinaReserveKey] || 0);
        chinaCapLeft = cap - used;
        if (chinaCapLeft <= 0) return { ok: false, reason: '総数上限（納入＋予約）に達しているため発注できません。' };
      }
    }
    // 工場生産は熟練工・労働力を配属する（備蓄消費）。不足時は発注不可
    const limitedRoom = world.limitedCapRoom ? world.limitedCapRoom(strategicState, owner, kind, itemKey) : Infinity;
    if (limitedRoom <= 0) return { ok: false, reason: '少数配備・唯一艦の総数上限に達しているため発注できません。' };
    const lot = Math.max(1, Math.min(entry.lotSize || 6, chinaCapLeft, limitedRoom));
    const laborCost = kind === 'aircraft'
      ? { skilled: Math.round(lot * 55), manpower: Math.round(lot * 90) }
      : { skilled: Math.round(lot * 35), manpower: Math.round(lot * 70) };
    const rc = entry.resourceCost || {};
    const needs = kind === 'aircraft'
      ? { aluminum: rc.aluminum || 60, iron: rc.iron || 25, avgas: rc.avgas || 35, ammo: rc.ammo || 40 }
      : { iron: rc.iron || 60, diesel: rc.diesel || 30, ammo: rc.ammo || 45 };
    const isPlayer = owner === (strategicState.playerSide || 'JP');
    // AI国内輸送の抽象化は後方・接続拠点に限定する。交戦中・敵同居拠点からは引かず、
    // 工場拠点以外は前線備蓄下限（上限在庫の20%・最大300）を残す。
    // プレイヤーは従来通り発注拠点の在庫のみ。
    const histApi = global.SolomonHistorical;
    const connected = (b) => b === base || (b.landRoutes || []).some((lr) => {
      const peer = (strategicState.bases || []).find((x) => x.id === lr.to);
      return peer && isFriendly(peer.owner, owner);
    }) || ((b.portLv || 0) >= 2 && b.isPort !== false);
    const sourceBases = isPlayer ? [base]
      : [base, ...(strategicState.bases || []).filter((b) => b.owner === owner && b !== base
          && !b.groundBattle?.active && !histApi?.hostilePresentAt?.(strategicState, b, owner) && connected(b))
        .sort((a, b) => ((b.iron || 0) + (b.aluminum || 0)) - ((a.iron || 0) + (a.aluminum || 0)))];
    const reserveFloor = (b, k) => (isPlayer || b === base) ? 0
      : Math.min(300, Math.round((Number.isFinite(b.maxStock?.[k]) ? b.maxStock[k] : 1000) * 0.2));
    const availOf = (b, k) => Math.max(0, (b[k] || 0) - reserveFloor(b, k));
    for (const [k, need] of Object.entries(needs)) {
      const total = sourceBases.reduce((a, b) => a + availOf(b, k), 0);
      if (total < need) return { ok: false, reason: `${base.short}の資材不足（${getLogi().getResourceLabel?.(k) || k} 必要${need}・在庫${Math.round(total)}）。` };
    }
    const deducted = [];
    for (const [k, need] of Object.entries(needs)) {
      let left = need;
      for (const b of sourceBases) {
        if (left <= 0) break;
        const take = Math.min(left, availOf(b, k));
        if (take > 0) { b[k] -= take; left -= take; deducted.push([b, k, take]); }
      }
    }
    const labor = global.SolomonHistorical?.consumeManpower?.(strategicState, owner, laborCost);
    if (labor && !labor.ok) {
      deducted.forEach(([b, k, take]) => { b[k] = (b[k] || 0) + take; });
      [...new Set(deducted.map(([b]) => b))].forEach((b) => syncBaseFuelTotal(b));
      return { ok: false, reason: `工場労働力不足（${labor.reason}）` };
    }
    [...new Set([base, ...deducted.map(([b]) => b)])].forEach((b) => syncBaseFuelTotal(b));

    const prodMul = global.SolomonTechTree?.industryProdMulOf?.(strategicState.factions, owner) || 1.0;
    const machineFactor = global.SolomonStrategicEconomy?.getMachineToolFactor?.(base) ?? 1;
    const machineNeed = kind === 'aircraft' ? 8 : 5;
    const paidMachineTools = Math.min(base.machineTools || 0, machineNeed);
    base.machineTools = Math.max(0, (base.machineTools || 0) - paidMachineTools);
    const allocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, owner, kind === 'aircraft' ? 'aircraft' : 'army') ?? 1;
    const occRate = global.SolomonStrategicEconomy?.occupationWorkRate?.(base) ?? 1;
    const effectiveDays = Math.max(6, Math.round(entry.buildDays / (Math.sqrt(prodMul) * machineFactor * allocMul * occRate)));
    const job = {
      id: `fac_${Date.now()}_${Math.floor(rngRandom() * 9999)}`, baseId: base.id, baseShort: base.short, owner: owner,
      kind, itemKey, itemName: getItemDisplayName(kind, itemKey), lotSize: lot,
      unitLabel: kind === 'aircraft' ? '機' : '門/両', daysLeft: effectiveDays, totalDays: effectiveDays,
      // 取消返還用に支払い内訳を記録する（鉄道車両・商船取消と同形式）
      paidCost: { ...needs }, paidMachineTools,
      paidSkilled: laborCost.skilled, paidManpower: laborCost.manpower,
      resourceSources: deducted.reduce((acc, [b, k, take]) => {
        if (!acc[b.id]) acc[b.id] = {};
        acc[b.id][k] = (acc[b.id][k] || 0) + take;
        return acc;
      }, {}),
      ...(chinaReserveKey ? { chinaReserveKey, chinaReserveCount: lot } : {})
    };
    strategicState.factoryQueue.push(job);
    if (chinaReserveKey) {
      const cp = global.SolomonStrategicTransport?.ensureChinaProcurement?.(strategicState);
      if (cp) cp.reservedByKey[chinaReserveKey] = Math.max(0, cp.reservedByKey[chinaReserveKey] || 0) + lot;
    }
    return { ok: true, job };
  }

  // 鉄道車両（機関車・貨車）の抽象生産: 軍需工場ラインを占有し、鉄鋼・軽油・
  // 工作機械・熟練工・労働力を消費する。完成時に車両保有へ加算され、
  // railCapacityFactor 経由で鉄道輸送能力へ反映される。
  // 鉄道車両生産の実工期見積もり（副作用なし。2026-12-27 保守性・軽量化）。
  // 工作機械を控除した後の係数で評価し、発注側と表示側で共有する
  // （実工期・資源消費は不変で、表示の「名目約○日」が実工期に一致する）。
  // 配分係数は熟練工残量を読まないため、熟練工の仮控除は不要。
  // 発注側は控除済みの状態で呼ぶため options で二重に引かない。
  function quoteRailVehicleProductionDays(strategicState, base, spec, owner, options = {}) {
    if (!base || !spec) return null;
    const hist = global.SolomonHistorical;
    const machineBefore = base.machineTools || 0;
    if (!options.machineToolsConsumed) {
      base.machineTools = Math.max(0, machineBefore - (spec.machineTools || 0));
    }
    try {
      const prodMul = global.SolomonTechTree?.industryProdMulOf?.(strategicState?.factions, owner) || 1.0;
      const machineFactor = global.SolomonStrategicEconomy?.getMachineToolFactor?.(base) ?? 1;
      const allocMul = hist?.allocationFactor?.(strategicState, owner, 'civilian') ?? 1;
      const occRate = global.SolomonStrategicEconomy?.occupationWorkRate?.(base) ?? 1;
      return Math.max(15, Math.round(spec.days / (Math.sqrt(prodMul) * machineFactor * allocMul * occRate)));
    } finally {
      base.machineTools = machineBefore;
    }
  }

  function startRailVehicleProduction(strategicState, base, kind, ownerSide = null) {
    const hist = global.SolomonHistorical;
    if (!strategicState || !base || !hist?.abstractProductionSpec) return { ok: false, reason: 'この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    if (!['railLocomotive', 'railWagon'].includes(kind)) return { ok: false, reason: '生産する鉄道車両を選んでください。' };
    const owner = ownerSide || strategicState.playerSide || 'JP';
    const chk = owner === (strategicState.playerSide || 'JP')
      ? validateHomelandPoolOp(strategicState, base, 'ground', kind, false, '鉄道車両の生産発注は日本本土の工業拠点でのみ実施できます。')
      : (base.owner === owner ? { ok: true } : { ok: false, reason: '自軍拠点ではありません。' });
    if (!chk.ok) return chk;
    if ((base.industry?.militaryFactory || 0) <= 0) return { ok: false, reason: `${base.short}には軍需工場施設がありません。` };
    if (base.groundBattle?.active || hist.hostilePresentAt?.(strategicState, base, owner)) {
      return { ok: false, reason: `${base.short}では地上戦・敵部隊同居のため鉄道車両を生産できません。` };
    }
    ensureStrategicStockpile(strategicState);
    const spec = hist.abstractProductionSpec(strategicState, owner, kind);
    if (!spec) return { ok: false, reason: 'この陣営には鉄道車両生産の基盤がありません。' };
    if (spec.current + spec.queued + spec.lotSize > spec.cap) {
      return { ok: false, reason: `${spec.label}は上限（${spec.cap}両）に達するため、これ以上発注できません（現在${Math.round(spec.current)}両・生産中${spec.queued}両）。` };
    }
    const maxLines = global.SolomonStrategicEconomy?.getFactoryMaxLines?.(base) ?? 0;
    if (maxLines <= 0) return { ok: false, reason: `${base.short}の軍需工場は損傷により全ライン停止しています。` };
    if (strategicState.factoryQueue.filter((q) => q.baseId === base.id).length >= maxLines) {
      return { ok: false, reason: `${base.short}の軍需工場ライン（最大${maxLines}ライン同時）が満杯です。` };
    }
    // 資材はプレイヤーは発注拠点のみ、AIは接続した自軍拠点からも引く（工場生産と同方針）
    const isPlayer = owner === (strategicState.playerSide || 'JP');
    const connected = (b) => b === base || (b.landRoutes || []).some((lr) => {
      const peer = (strategicState.bases || []).find((x) => x.id === lr.to);
      return peer && isFriendly(peer.owner, owner);
    }) || ((b.portLv || 0) >= 2 && b.isPort !== false);
    const sourceBases = isPlayer ? [base]
      : [base, ...(strategicState.bases || []).filter((b) => b.owner === owner && b !== base
          && !b.groundBattle?.active && !hist.hostilePresentAt?.(strategicState, b, owner) && connected(b))
        .sort((a, b) => (b.iron || 0) - (a.iron || 0))];
    const reserveFloor = (b, k) => (isPlayer || b === base) ? 0 : Math.min(300, Math.round((Number.isFinite(b.maxStock?.[k]) ? b.maxStock[k] : 1000) * 0.2));
    const availOf = (b, k) => Math.max(0, (b[k] || 0) - reserveFloor(b, k));
    for (const [k, need] of Object.entries(spec.cost)) {
      const total = sourceBases.reduce((a, b) => a + availOf(b, k), 0);
      if (total < need) return { ok: false, reason: `${base.short}の資材不足（${getLogi().getResourceLabel?.(k) || k} 必要${need}・在庫${Math.round(total)}）。` };
    }
    if ((base.machineTools || 0) < spec.machineTools) {
      return { ok: false, reason: `${base.short}の工作機械が不足しています（必要${spec.machineTools}・在庫${Math.floor(base.machineTools || 0)}）。` };
    }
    const deducted = [];
    for (const [k, need] of Object.entries(spec.cost)) {
      let left = need;
      for (const b of sourceBases) {
        if (left <= 0) break;
        const take = Math.min(left, availOf(b, k));
        if (take > 0) { b[k] -= take; left -= take; deducted.push([b, k, take]); }
      }
    }
    const labor = hist.consumeManpower?.(strategicState, owner, { skilled: spec.skilled, manpower: spec.manpower });
    if (labor && !labor.ok) {
      deducted.forEach(([b, k, take]) => { b[k] = (b[k] || 0) + take; });
      return { ok: false, reason: `工場労働力不足（${labor.reason}）` };
    }
    [...new Set([base, ...deducted.map(([b]) => b)])].forEach((b) => syncBaseFuelTotal(b));
    base.machineTools = Math.max(0, (base.machineTools || 0) - spec.machineTools);
    const effectiveDays = quoteRailVehicleProductionDays(strategicState, base, spec, owner,
      { machineToolsConsumed: true });
    const job = {
      id: `rail_${Date.now()}_${Math.floor(rngRandom() * 9999)}`, baseId: base.id, baseShort: base.short, owner,
      kind, itemKey: kind, itemName: spec.label, lotSize: spec.lotSize, unitLabel: '両',
      daysLeft: effectiveDays, totalDays: effectiveDays,
      paidCost: { ...spec.cost }, paidMachineTools: spec.machineTools,
      paidSkilled: spec.skilled, paidManpower: spec.manpower,
      resourceSources: deducted.reduce((acc, [b, k, take]) => {
        if (!acc[b.id]) acc[b.id] = {};
        acc[b.id][k] = (acc[b.id][k] || 0) + take;
        return acc;
      }, {})
    };
    strategicState.factoryQueue.push(job);
    return { ok: true, job, spec };
  }

  // 鉄道車両抽象生産の取消: 調達元拠点へ進捗逓減で返還する
  function cancelRailVehicleProduction(strategicState, jobId, actorSide = null) {
    const hist = global.SolomonHistorical;
    const idx = (strategicState?.factoryQueue || []).findIndex((q) => q.id === jobId
      && ['railLocomotive', 'railWagon'].includes(q.kind));
    if (idx < 0) return { ok: false, reason: '取消できる鉄道車両生産が見つかりません。' };
    const job = strategicState.factoryQueue[idx];
    if (actorSide && (job.owner || actorSide) !== actorSide) return { ok: false, reason: '同盟国の生産は取り消せません（同盟国が担当します）。' };
    const jobBase = (strategicState.bases || []).find((b) => b.id === job.baseId);
    if (actorSide && jobBase && jobBase.owner !== (job.owner || actorSide)) return { ok: false, reason: '拠点を喪失しているため生産取消はできません（生産中断として処理されます）。' };
    const progress = Math.max(0, Math.min(1, 1 - (job.daysLeft || 0) / Math.max(1, job.totalDays || 1)));
    const resRate = 0.9 - 0.5 * progress, laborRate = 0.9 - 0.4 * progress;
    const refunded = {};
    const sources = job.resourceSources && Object.keys(job.resourceSources).length
      ? job.resourceSources : { [job.baseId]: job.paidCost || {} };
    Object.entries(sources).forEach(([baseId, costs]) => {
      const b = (strategicState.bases || []).find((x) => x.id === baseId);
      if (!b || !isFriendly(b.owner, job.owner)) return;
      Object.entries(costs || {}).forEach(([k, v]) => {
        const amt = Math.floor((v || 0) * resRate);
        if (amt > 0) { addToBaseMax(b, k, amt); refunded[k] = (refunded[k] || 0) + amt; }
      });
      syncBaseFuelTotal(b);
    });
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    const mt = Math.floor((job.paidMachineTools || 0) * resRate);
    if (base && mt > 0 && isFriendly(base.owner, job.owner)) {
      base.machineTools = (base.machineTools || 0) + mt; refunded.machineTools = mt;
    }
    const skilled = Math.floor((job.paidSkilled || 0) * laborRate);
    const manpower = Math.floor((job.paidManpower || 0) * laborRate);
    if (skilled > 0 || manpower > 0) hist?.refundManpower?.(strategicState, job.owner, { skilled, manpower });
    strategicState.factoryQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded, refundedSkilled: skilled, refundedManpower: manpower,
      summary: `${job.itemName}の生産を取消しました（進捗${Math.round(progress * 100)}%・資材約${Math.round(resRate * 100)}%返還）。` };
  }

  // 航空機・陸上装備の工場生産取消: 鉄道車両・商船取消と同じ逓減返還
  // （資材0.9-0.5×進捗、労働力0.9-0.4×進捗）。支払い記録のない旧セーブ
  // ジョブは返還なしで除去のみ（ライン解放が主目的・資源を湧かせない）。
  // 中国調達の予約は必ず戻す（孤児化すると再発注できなくなる）。
  function cancelFactoryProduction(strategicState, jobId, actorSide = null) {
    const hist = global.SolomonHistorical;
    const idx = (strategicState?.factoryQueue || []).findIndex((q) => q.id === jobId
      && ['aircraft', 'ground'].includes(q.kind));
    if (idx < 0) return { ok: false, reason: '取消できる工場生産が見つかりません。' };
    const job = strategicState.factoryQueue[idx];
    const base = (strategicState.bases || []).find((b) => b.id === job.baseId);
    const owner = job.owner || base?.owner || null;
    if (actorSide && (!owner || actorSide !== owner)) return { ok: false, reason: '同盟国の生産は取り消せません（同盟国が担当します）。' };
    if (base && owner && base.owner !== owner) return { ok: false, reason: '拠点を喪失しているため生産取消はできません（生産中断として処理されます）。' };
    const progress = Math.max(0, Math.min(1, 1 - (job.daysLeft || 0) / Math.max(1, job.totalDays || 1)));
    const resRate = 0.9 - 0.5 * progress, laborRate = 0.9 - 0.4 * progress;
    const refunded = {};
    const sources = job.resourceSources && Object.keys(job.resourceSources).length
      ? job.resourceSources : (job.paidCost ? { [job.baseId]: job.paidCost } : {});
    Object.entries(sources).forEach(([baseId, costs]) => {
      const b = (strategicState.bases || []).find((x) => x.id === baseId);
      if (!b || !isFriendly(b.owner, owner)) return;
      Object.entries(costs || {}).forEach(([k, v]) => {
        if (!global.SolomonConstants.RESOURCE_KEYS.includes(k)) return;
        const amt = Math.floor((Number.isFinite(v) ? Math.max(0, v) : 0) * resRate);
        if (amt > 0) { const added = addToBaseMax(b, k, amt) || 0; if (added > 0) refunded[k] = (refunded[k] || 0) + added; }
      });
      syncBaseFuelTotal(b);
    });
    const mt = Math.floor((job.paidMachineTools || 0) * resRate);
    if (base && mt > 0 && isFriendly(base.owner, owner)) {
      const addedMt = addToBaseMax(base, 'machineTools', mt) || 0;
      if (addedMt > 0) refunded.machineTools = addedMt;
    }
    const skilled = Math.floor((job.paidSkilled || 0) * laborRate);
    const manpower = Math.floor((job.paidManpower || 0) * laborRate);
    let refundedLabor = {};
    if ((skilled > 0 || manpower > 0) && owner) refundedLabor = hist?.refundManpower?.(strategicState, owner, { skilled, manpower }) || {};
    if (job.chinaReserveKey) {
      const cp = global.SolomonStrategicTransport?.ensureChinaProcurement?.(strategicState);
      if (cp) cp.reservedByKey[job.chinaReserveKey] = Math.max(0,
        (cp.reservedByKey[job.chinaReserveKey] || 0) - Math.min(job.lotSize || 24, Math.max(0, job.chinaReserveCount || job.lotSize || 0)));
    }
    strategicState.factoryQueue.splice(idx, 1);
    return { ok: true, job, progress, refunded,
      refundedSkilled: refundedLabor.skilled || 0, refundedManpower: refundedLabor.manpower || 0,
      summary: `${job.itemName}×${job.lotSize}${job.unitLabel || ''}の生産を取消しました（進捗${Math.round(progress * 100)}%・${Object.keys(refunded).length || refundedLabor.skilled || refundedLabor.manpower ? `資材約${Math.round(resRate * 100)}%返還` : '返還なし（支払い記録なし）'}）。` };
  }

  // 搭乗員総数で支えられる追加配備機数（1機あたり平均2名・充足率100%基準）
  function aircrewSupportedDeploy(strategicState, side) {
    const hist = global.SolomonHistorical;
    if (!hist?.countAircraft) return 0; // 搭乗員不明時は配備しない
    hist.ensureHistoricalSystems?.(strategicState);
    const aircrew = strategicState.historical?.mobilization?.[side]?.aircrew || 0;
    return Math.max(0, Math.floor(aircrew / 2.0) - hist.countAircraft(strategicState, side));
  }

  // 天候第3段階: 荒天飛行場は新規受入（配備・空輸・艦載機移転）が細る。
  // 帰還機の着陸（returnAirToSource）は止めないため、ここでは扱わない。
  function effectiveAirCap(base) {
    const cap = (base?.airbaseLv || 0) * (base?.airType === 'airfield' ? 24 : base?.airType === 'seaplane' ? 12 : 0);
    if (!cap) return 0;
    const mul = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon)?.airfieldMul ?? 1));
    return Math.floor(cap * mul);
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
        const cap = effectiveAirCap(base);
        const room = Math.max(0, cap - (getLogi().baseAirHeldCount?.(base) ?? Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0))); // 修理中機も収容上限に数える
        if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${cap}機）に達しています。` };

        const crewCap = aircrewSupportedDeploy(strategicState, chk.playerSide);
        if (crewCap <= 0) return { ok: false, reason: '搭乗員が不足し、これ以上航空機を配備できません（訓練済み搭乗員の養成が必要です）。' };
        const moveCnt = Math.min(reqCount, room, crewCap);
        consumePoolItem(chk.bucket, itemKey, moveCnt);
        base.airUnits[itemKey] = (base.airUnits[itemKey] || 0) + moveCnt;
        global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, chk.playerSide, moveCnt);
        return { ok: true, moved: moveCnt, summary: `【備蓄配備】国家備蓄から「${sp.name}」${moveCnt}機を${base.short}基地航空隊へ配備しました${moveCnt < reqCount ? '（搭乗員不足のため配備数を制限）' : ''}。` };
      }

      if (String(targetSpec).startsWith('ship:')) {
        const ship = resolveDockedShip(strategicState, base, chk.playerSide, targetSpec);
        if (!ship || !shipApi) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };
        const sc = shipApi.SHIP_CLASSES[ship.classKey];
        const airCap = shipApi.shipAirCap(ship);
        if (airCap <= 0) return { ok: false, reason: `${ship.name}は航空機を搭載できません。` };
        if (sp.isLarge) return { ok: false, reason: `大型機（${sp.name}）は艦艇に搭載できません。` };
        if (global.SolomonConstants.CARRIER_ROLES.includes(sc?.role) && sp.isSeaplane) return { ok: false, reason: `正規空母・軽空母（${ship.name}）には水上機を配備できません。` };
        if (!global.SolomonConstants.CARRIER_ROLES.includes(sc?.role) && !sp.isSeaplane) return { ok: false, reason: `${ship.name}（${sc?.name}）には水上偵察機・観測機のみ搭載可能です。` };

        airApi?.initShipAirUnits?.(ship, chk.playerSide);
        const room = Math.max(0, airCap - (global.SolomonLogistics?.shipAirHeldCount ? global.SolomonLogistics.shipAirHeldCount(ship) : Object.values(ship.airUnits || {}).reduce((a, c) => a + (c || 0), 0))); // 修理中機も保有に数える
        if (room <= 0) return { ok: false, reason: `${ship.name}の搭載上限（実運用数${airCap}機）が満杯です（先に旧式機を備蓄へ戻ししてください）。` };

        const crewCap = aircrewSupportedDeploy(strategicState, chk.playerSide);
        if (crewCap <= 0) return { ok: false, reason: '搭乗員が不足し、これ以上航空機を搭載できません（訓練済み搭乗員の養成が必要です）。' };
        const moveCnt = Math.min(reqCount, room, crewCap);
        consumePoolItem(chk.bucket, itemKey, moveCnt);
        ship.airUnits[itemKey] = (ship.airUnits[itemKey] || 0) + moveCnt;
        global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, chk.playerSide, moveCnt);
        return { ok: true, moved: moveCnt, summary: `【艦載機配備】国家備蓄から「${sp.name}」${moveCnt}機を${base.short}在泊中の${ship.name}へ搭載しました${moveCnt < reqCount ? '（搭乗員不足のため搭載数を制限）' : ''}。` };
      }
      return { ok: false, reason: '配備先が正しく指定されていません。' };
    }

    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const unit = ensureGarrisonUnit(base, chk.playerSide, `${base.short}防衛部隊`, 800, strategicState);
    const room = Math.max(0, equipUnitCap(unit) - equipHeldTotal(unit));
    if (room <= 0) return { ok: false, reason: `${unit.name}の装備上限に達しています。` };
    const moveCnt = Math.min(chk.avail, room, Math.max(1, countOverride || 4));
    consumePoolItem(chk.bucket, itemKey, moveCnt);
    unit.equipment[itemKey] = (unit.equipment[itemKey] || 0) + moveCnt;
    recalcEquipmentFill(unit);
    return { ok: true, moved: moveCnt, summary: `【陸戦兵器配備】国家備蓄から「${wp.name}」${moveCnt}門/両を${base.short}の${unit.name}へ配備しました。` };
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
        global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, chk.playerSide, -take);
        chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【備蓄回収】${base.short}基地航空隊から「${sp.name}」${take}機を国家備蓄へ回収しました。` };
      }

      if (String(sourceSpec).startsWith('ship:')) {
        const ship = resolveDockedShip(strategicState, base, chk.playerSide, sourceSpec);
        if (!ship) return { ok: false, reason: '対象艦艇がこの本土泊地に入港していません。' };
        const cur = ship.airUnits?.[itemKey] || 0;
        if (cur <= 0) return { ok: false, reason: `${ship.name}に該当機体が搭載されていません。` };
        const take = Math.min(cur, Math.max(1, countOverride || cur));
        consumePoolItem(ship.airUnits, itemKey, take);
        global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, chk.playerSide, -take);
        chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
        return { ok: true, moved: take, summary: `【艦載機回収】${ship.name}から「${sp.name}」${take}機を国家備蓄へ回収しました。` };
      }
      return { ok: false, reason: '回収元が正しく指定されていません。' };
    }

    const wp = groundApi?.GROUND_WEAPON_TYPES?.[itemKey];
    if (!wp) return { ok: false, reason: '不明な陸戦兵器です。' };
    const unit = (base.groundUnits || []).find((u) => u.owner === chk.playerSide && !u.marching && (u.equipment?.[itemKey] || 0) > 0);
    if (!unit) return { ok: false, reason: `${base.short}の駐留部隊に該当装備がありません。` };
    const cur = unit.equipment[itemKey] || 0, take = Math.min(cur, Math.max(1, countOverride || Math.min(cur, 4)));
    consumePoolItem(unit.equipment, itemKey, take);
    recalcEquipmentFill(unit);
    chk.bucket[itemKey] = (chk.bucket[itemKey] || 0) + take;
    return { ok: true, moved: take, summary: `【装備回収】${base.short}駐留部隊から「${wp.name}」${take}門/両を国家備蓄へ回収しました。` };
  }

  function scrapFromStockpile(strategicState, base, kind, itemKey, countOverride = null) {
    const world = global.SolomonStrategicWorld;
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true, '国家備蓄の機材解体・資源化は日本本土の拠点内でのみ実施できます。');
    if (!chk.ok) return chk;

    const catalog = kind === 'aircraft' ? (world.AIRCRAFT_BUILD_CATALOG || []) : (world.GROUND_BUILD_CATALOG || []);
    const entry = catalog.find((c) => (kind === 'aircraft' ? c.airKey === itemKey : c.weaponKey === itemKey));
    const lotSize = entry?.lotSize || 6, scrapCnt = Math.min(chk.avail, Math.max(1, countOverride || lotSize));
    const ratio = scrapCnt / Math.max(1, lotSize), gain = entry?.scrapGain || { aluminum: 25, iron: 20, ammo: 20 };

    const addAl = Math.max(0, Math.round((gain.aluminum || 0) * ratio));
    const addFe = Math.max(0, Math.round((gain.iron || 15) * ratio));
    const addAm = Math.max(0, Math.round((gain.ammo || 20) * ratio));

    consumePoolItem(chk.bucket, itemKey, scrapCnt);
    if (addAl > 0) addToBaseMax(base, 'aluminum', addAl);
    addToBaseMax(base, 'iron', addFe);
    addToBaseMax(base, 'ammo', addAm);

    return {
      ok: true,
      summary: `【機材解体・資源回収】国家備蓄の「${getItemDisplayName(kind, itemKey)}」${scrapCnt}${kind === 'aircraft' ? '機' : '門/両'}を解体し、${base.short}へ資源還元（${addAl > 0 ? `アルミ+${addAl}・` : ''}鉄鋼+${addFe}・弾薬+${addAm}）。`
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
    const donateRoom = world.limitedCapRoom ? world.limitedCapRoom(strategicState, targetSide, kind, itemKey) : Infinity;
    if (donateRoom <= 0) return { ok: false, reason: '供与先が少数配備の総数上限に達しているため供与できません。' };
    const donateCnt = Math.min(chk.avail, Math.max(1, countOverride || (entry?.lotSize || 6)), donateRoom);
    world.commitLimitedCap?.(strategicState, targetSide, kind, itemKey, donateCnt);
    consumePoolItem(chk.bucket, itemKey, donateCnt);

    const dstBase = (strategicState.bases || []).filter((b) => b.owner === targetSide
      && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, targetSide))
      .sort((a, b) => (b.portLv || 0) - (a.portLv || 0))[0] || null;
    const targetPool = getFactionStockpile(strategicState, targetSide);
    if (kind === 'aircraft') {
      const sp = airApi?.AIRCRAFT_TYPES?.[itemKey];
      let left = donateCnt;
      if (dstBase && (dstBase.airbaseLv || 0) > 0 && (dstBase.airType !== 'seaplane' || sp?.isSeaplane)) {
        airApi?.initBaseAirUnits?.(dstBase);
        const cap = effectiveAirCap(dstBase);
        const cur = getLogi().baseAirHeldCount?.(dstBase) ?? Object.values(dstBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
        const crewRoom = aircrewSupportedDeploy(strategicState, targetSide);
        const add = Math.max(0, Math.min(left, cap - cur, crewRoom));
        if (add > 0) {
          dstBase.airUnits[itemKey] = (dstBase.airUnits[itemKey] || 0) + add;
          global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, targetSide, add);
          left -= add;
        }
      }
      if (left > 0) targetPool.aircraft[itemKey] = (targetPool.aircraft[itemKey] || 0) + left;
    } else {
      let left = donateCnt;
      if (dstBase) {
        const u = ensureGarrisonUnit(dstBase, targetSide, `${logi.ownerLabel(targetSide)} 供与装備隊`, 900, strategicState);
        const cat = global.SolomonGround?.GROUND_WEAPON_TYPES?.[itemKey]?.category;
        const allowed = EQUIP_UNIT_CATEGORIES[cat] || null;
        if (!allowed || allowed.includes(u.category || 'infantry')) {
          const add = Math.max(0, Math.min(left, equipUnitCap(u) - equipHeldTotal(u)));
          if (add > 0) { u.equipment[itemKey] = (u.equipment[itemKey] || 0) + add; recalcEquipmentFill(u); left -= add; }
        }
      }
      if (left > 0) targetPool.weapons[itemKey] = (targetPool.weapons[itemKey] || 0) + left;
    }

    const gainedDocPts = Math.min(4, Math.max(1, Math.round(donateCnt * 0.25)));
    if (strategicState.factions?.[chk.playerSide]) {
      strategicState.factions[chk.playerSide].doctrinePoints = Number(((strategicState.factions[chk.playerSide].doctrinePoints || 0) + gainedDocPts).toFixed(2));
    }
    return {
      ok: true, gainedDocPts,
      summary: `【同盟国供与】国家備蓄から「${getItemDisplayName(kind, itemKey)}」${donateCnt}${kind === 'aircraft' ? '機' : '門/両'}を${logi.ownerLabel(targetSide)}${dstBase ? `（${dstBase.short}配備）` : ''}へ供与しました（軍事顧問報告により戦訓ポイント +${gainedDocPts}pt 獲得）。`
    };
  }

  function loadPoolEquipmentToFleet(strategicState, fleet, base, kind, itemKey, count = 6) {
    const logi = getLogi();
    if (!fleet) return { ok: false, reason: '艦隊が見つかりません。' };
    const chk = validateHomelandPoolOp(strategicState, base, kind, itemKey, true, '国家備蓄からの機材積載は日本本土の拠点でのみ実施できます。');
    if (!chk.ok) return chk;
    if (fleet.dockedBaseId !== base.id) return { ok: false, reason: `${fleet.short}を先に${base.short}へ入港させてください。` };

    const cap = logi.getFleetCargoCapacity(fleet), used = logi.getFleetUsedCargoWeight(fleet);
    const unitWeight = kind === 'aircraft' ? 8 : 5;
    const maxByCap = Math.floor(Math.max(0, cap.maxSupply - used) / unitWeight);
    if (maxByCap <= 0) return { ok: false, reason: `${fleet.short}の貨物積載容量（${used}/${cap.maxSupply}）に空きがありません。` };
    // 荒天港の荷役制限は物資積載と累計予算を共有する（連打迂回防止）
    const wxPort = global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon);
    const portMul = Math.max(0.1, Math.min(1, wxPort?.portMul ?? 1));
    const dNow = global.SolomonWeather?.getCurrentDate?.();
    const budgetKey = `${dNow ? `${dNow.year}-${dNow.month}-${dNow.day}` : 'nodate'}|${base.id}`;
    if (!fleet.wxPortLoad || fleet.wxPortLoad.key !== budgetKey) {
      fleet.wxPortLoad = { key: budgetKey,
        cap: Math.floor(Math.max(0, cap.maxSupply - used) * Math.round(portMul * (logi.getBasePortTrait?.(base)?.throughputMul || 1) * 1000) / 1000), used: 0,
        troopCap: Math.floor(Math.max(0, cap.maxTroops) * Math.round(portMul * (logi.getBasePortTrait?.(base)?.throughputMul || 1) * 1000) / 1000), troopUsed: 0 };
    }
    const maxByWeather = Math.floor(Math.max(0, fleet.wxPortLoad.cap - fleet.wxPortLoad.used) / unitWeight);
    if (maxByWeather <= 0) return { ok: false, reason: `${base.short}のこのターンの荷役量は上限に達しています（天候・港湾機能の制限。次ターンを待ってください）。` };
    const moveCnt = Math.min(chk.avail, maxByCap, maxByWeather, Math.max(1, count));
    fleet.wxPortLoad.used += moveCnt * unitWeight;
    consumePoolItem(chk.bucket, itemKey, moveCnt);

    if (!fleet.equipmentCargo) fleet.equipmentCargo = { aircraft: {}, weapons: {} };
    if (!fleet.equipmentCargo.aircraft) fleet.equipmentCargo.aircraft = {};
    if (!fleet.equipmentCargo.weapons) fleet.equipmentCargo.weapons = {};
    const dstBucket = kind === 'aircraft' ? fleet.equipmentCargo.aircraft : fleet.equipmentCargo.weapons;
    dstBucket[itemKey] = (dstBucket[itemKey] || 0) + moveCnt;

    return {
      ok: true, moved: moveCnt,
      summary: `【輸送機材積載】国家備蓄から「${getItemDisplayName(kind, itemKey)}」${moveCnt}${kind === 'aircraft' ? '機（分解梱包）' : '門/両'}を${fleet.short}へ積載しました${moveCnt < Math.max(1, count) && portMul * (logi.getBasePortTrait?.(base)?.throughputMul || 1) < 1 ? '（天候・港湾機能のため荷役制限）' : ''}。`
    };
  }

  function unloadFleetEquipmentToBase(strategicState, fleet, base) {
    const logi = getLogi(), world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    if (!strategicState || !fleet || !base) return { ok: false, reason: '輸送データが見つかりません。' };
    if (fleet.withdrawDest) return { ok: false, reason: '帰投指令中の艦隊は揚陸できません。' };
    // 自軍・同盟の河川港への機材荷下ろしは可（敵への強襲上陸不可とは別）。
    // 遡航区分超過艦は泊地圏からも降ろせない（2026-12-23監査）。
    if ((base.canLand === false && !base.riverPort) || base.isPort === false) return { ok: false, reason: `${base.short}は内陸拠点のため海上から直接揚陸できません。` };
    if (base.riverPort) { const dockChk = logi.canFleetDock?.(fleet, base); if (dockChk && !dockChk.ok) return { ok: false, reason: dockChk.reason }; }
    if (!fleet.dockedBaseId && logi.calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 45) {
      return { ok: false, reason: `${base.short}へ接岸または近接（45nm以内）していません。` };
    }
    if (!isFriendly(base.owner, fleet.owner) && base.accessOwner !== fleet.owner) return { ok: false, reason: '自軍・同盟軍・使用権のある拠点にのみ揚陸できます。' };
    // 機材荷下ろしも結氷期の河川港では止める（2026-12-23判断待ち）
    if (logi.riverPortFrozen?.(strategicState, base)) return { ok: false, frozen: true, reason: logi.riverFrozenReason(base) };
    const turn = strategicState.currentTurn || 1;
    if (fleet.portOpDoneTurn === turn) return { ok: false, reason: 'このターンはすでに泊地・砲撃作戦を実施済みです（次ターン再実行可）。' };
    // 河川港では機材も受入量の物資枠（受入量×0.3＋60、共有）を消費する
    // （複数艦隊の無制限投入防止。2026-12-23監査）
    // 荒天港では機材荷下ろしも港湾倍率で細る（総重量ベース）
    const wxPortU = global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon);
    const portMulU = Math.max(0.1, Math.min(1, wxPortU?.portMul ?? 1));
    const totalEqWeight = Object.values(fleet.equipmentCargo?.aircraft || {}).reduce((a, c) => a + (c || 0) * 8, 0)
      + Object.values(fleet.equipmentCargo?.weapons || {}).reduce((a, c) => a + (c || 0) * 5, 0);
    let equipBudget = Math.max(10, Math.floor(totalEqWeight * portMulU * (logi.getBasePortTrait?.(base)?.throughputMul || 1))), equipMovedWeight = 0;
    if (base.riverPort) {
      const capMen = Math.max(0, Math.floor(base.portLv || 0)) * 150;
      const active = base.landingThroughputUsedTurn === turn
        || (base.landingThroughputWindowEndTurn
          && turn <= base.landingThroughputWindowEndTurn
          && (base.landingThroughputUsedTurn || 0) <= turn);
      const usedSupply = active ? Math.max(0, base.landingThroughputUsedSupply || 0) : 0;
      equipBudget = Math.min(equipBudget, Math.max(0, Math.round(capMen * 0.30) + 60 - usedSupply));
      if (equipBudget <= 0) return { ok: false, reason: `${base.short}の河川揚陸受入量（物資枠）が尽きており、このターンは機材を揚陸できません。` };
    }
    const spendBudget = (weight) => { equipBudget -= weight; equipMovedWeight += weight; };

    const eqAir = fleet.equipmentCargo?.aircraft || {}, eqWp = fleet.equipmentCargo?.weapons || {};
    const airKeys = Object.keys(eqAir).filter((k) => (eqAir[k] || 0) > 0);
    const wpKeys = Object.keys(eqWp).filter((k) => (eqWp[k] || 0) > 0);
    if (!airKeys.length && !wpKeys.length) return { ok: false, reason: `${fleet.short}に積載中の航空機・陸戦兵器がありません。` };

    const isHomeland = Boolean(world?.isHomelandBase?.(base, fleet.owner)), pool = getFactionStockpile(strategicState, fleet.owner), unloadedNotes = [];

    if (airKeys.length) {
      const hasAirFac = ['airfield', 'seaplane'].includes(base.airType) && (base.airbaseLv || 0) > 0;
      const airCap = hasAirFac ? effectiveAirCap(base) : 0;
      airApi?.initBaseAirUnits?.(base);

      airKeys.forEach((ak) => {
        const cnt = eqAir[ak] || 0, sp = airApi?.AIRCRAFT_TYPES?.[ak];
        if (hasAirFac && !(base.airType === 'seaplane' && !sp?.isSeaplane)) {
          const curAir = getLogi().baseAirHeldCount?.(base) ?? Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
          const take = Math.min(cnt, Math.max(0, airCap - curAir),
            aircrewSupportedDeploy(strategicState, fleet.owner),
            Math.floor(equipBudget / 8));
          if (take > 0) {
            spendBudget(take * 8);
            base.airUnits[ak] = (base.airUnits[ak] || 0) + take;
            // 梱包機材の現地配備は新規配備として搭乗員基準値を調整（損失計上しない）
            global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, base.owner, take);
            eqAir[ak] -= take;
            unloadedNotes.push(`${sp?.short || ak} ${take}機（現地組立・配備）`);
          }
        }
        if ((eqAir[ak] || 0) > 0 && isHomeland) {
          const take = Math.min(eqAir[ak], Math.floor(equipBudget / 8));
          if (take > 0) {
            spendBudget(take * 8);
            pool.aircraft[ak] = (pool.aircraft[ak] || 0) + take;
            unloadedNotes.push(`${sp?.short || ak} ${take}機（所有者備蓄在庫へ返納）`);
            eqAir[ak] -= take;
          }
        }
        if ((eqAir[ak] || 0) <= 0) delete eqAir[ak];
      });
    }

    if (wpKeys.length) {
      if (isHomeland) {
        wpKeys.forEach((wk) => {
          const take = Math.min(eqWp[wk], Math.floor(equipBudget / 5));
          if (take <= 0) return;
          spendBudget(take * 5);
          pool.weapons[wk] = (pool.weapons[wk] || 0) + take;
          unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${take}門/両（備蓄在庫返納）`);
          eqWp[wk] -= take;
          if (eqWp[wk] <= 0) delete eqWp[wk];
        });
      } else {
        const gUnit = ensureGarrisonUnit(base, fleet.owner, `${base.short}防衛部隊`, 600, strategicState);
        wpKeys.forEach((wk) => {
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category;
          const allowed = EQUIP_UNIT_CATEGORIES[cat] || null;
          let left = eqWp[wk];
          if (!allowed || allowed.includes(gUnit.category || 'infantry')) {
            const add = Math.max(0, Math.min(left, equipUnitCap(gUnit) - equipHeldTotal(gUnit),
              Math.floor(equipBudget / 5)));
            if (add > 0) {
              spendBudget(add * 5);
              gUnit.equipment[wk] = (gUnit.equipment[wk] || 0) + add;
              unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${add}門/両（守備隊配備）`);
              left -= add;
            }
          }
          if (left > 0) {
            const take = Math.min(left, Math.floor(equipBudget / 5));
            if (take > 0) {
              spendBudget(take * 5);
              pool.weapons[wk] = (pool.weapons[wk] || 0) + take;
              unloadedNotes.push(`${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || wk} ${take}門/両（所有者備蓄在庫へ）`);
              left -= take;
            }
          }
          if (left > 0) eqWp[wk] = left; else delete eqWp[wk];
        });
        recalcEquipmentFill(gUnit);
      }
    }

    if (!unloadedNotes.length) return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場施設がないか、収容上限に達しています。` };
    fleet.portOpDoneTurn = turn;
    if (base.riverPort && equipMovedWeight > 0) {
      const active = base.landingThroughputUsedTurn === turn
        || (base.landingThroughputWindowEndTurn
          && turn <= base.landingThroughputWindowEndTurn
          && (base.landingThroughputUsedTurn || 0) <= turn);
      if (!active) {
        base.landingThroughputUsedTurn = turn;
        base.landingThroughputUsedMen = 0;
        base.landingThroughputUsedSupply = 0;
        delete base.landingThroughputWindowEndTurn;
      } else base.landingThroughputUsedTurn = turn;
      base.landingThroughputUsedSupply = (base.landingThroughputUsedSupply || 0) + equipMovedWeight;
    }
    return { ok: true, summary: `【輸送機材揚陸】${fleet.short}から${base.short}へ揚陸完了（${unloadedNotes.join('・')}）。` };
  }

  function transferCarrierAirToBase(fleet, base, airKey, count = 6, strategicState = null, actorSide = null) {
    const logi = getLogi(), airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    if (!fleet || !base || !airApi || !shipApi) return { ok: false, reason: '艦隊または拠点が見つかりません。' };
    if (!isFriendly(base.owner, fleet.owner)) return { ok: false, reason: '自軍・同盟軍の拠点にのみ補充できます。' };
    if (!fleet.dockedBaseId && logi.calcNauticalMiles(fleet.lat, fleet.lon, base.lat, base.lon) > 85) {
      return { ok: false, reason: `${base.short}の航空発進圏内（85nm以内）に接近していません。` };
    }
    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };
    if (actorSide && sp.owner && sp.owner !== actorSide) return { ok: false, reason: '他国の機種の移転はその国が担当します。' };
    if (!['airfield', 'seaplane'].includes(base.airType) || (base.airbaseLv || 0) <= 0) {
      return { ok: false, reason: `${base.short}には航空機を受け入れる飛行場・水上機基地がありません。` };
    }
    if (base.airType === 'seaplane' && !sp.isSeaplane) return { ok: false, reason: `${base.short}は水上機基地のため艦上機は着陸できません。` };

    airApi.initBaseAirUnits?.(base);
    const airCap = effectiveAirCap(base);
    const room = Math.max(0, airCap - (getLogi().baseAirHeldCount?.(base) ?? Object.values(base.airUnits || {}).reduce((a, c) => a + (c || 0), 0)));
    if (room <= 0) return { ok: false, reason: `${base.short}の基地航空隊収容上限（${airCap}機）が満杯です。` };

    const availOnFleet = (fleet.ships || []).reduce((a, sh) => a + (!sh.sunk ? (sh.airUnits?.[airKey] || 0) : 0), 0);
    if (availOnFleet <= 0) return { ok: false, reason: `${fleet.short}に該当機種が搭載されていません。` };

    const reqCount = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 6;
    const sortieMulFleet = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(fleet.lat, fleet.lon)?.sortieMul ?? 1));
    const moveCnt = Math.min(availOnFleet, room,
      Math.max(1, Math.floor(reqCount * sortieMulFleet)));
    let rem = moveCnt;
    (fleet.ships || []).forEach((sh) => {
      if (rem <= 0 || sh.sunk || !(sh.airUnits?.[airKey] > 0)) return;
      const take = Math.min(sh.airUnits[airKey], rem);
      consumePoolItem(sh.airUnits, airKey, take);
      rem -= take;
    });
    base.airUnits[airKey] = (base.airUnits[airKey] || 0) + moveCnt;
    if (strategicState && fleet.owner !== base.owner) {
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, fleet.owner, -moveCnt);
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, base.owner, moveCnt);
    }
    return {
      ok: true, moved: moveCnt,
      summary: `【艦載機空輸補充】${fleet.short}から「${sp.name}」${moveCnt}機が発艦し、${base.short}基地航空隊へ着陸・編入しました。`
    };
  }

  function ferryAircraftBetweenBases(strategicState, fromBase, toBase, airKey, count = 6, actorSide = null) {
    // 同盟国資産方針: 自国基地の機体のみ移転可。到着先が同盟国基地なのは受入として許可。
    // 例外: 同盟基地に派遣中の自国機種（奉天の関東軍航空隊等）は自国基地への帰還空輸のみ可
    // （既存セーブで同盟基地に残った自軍機を孤立させないため。同盟国機種は対象外）。
    if (actorSide && fromBase && actorSide !== fromBase.owner) {
      const sp0 = global.SolomonAircraft?.AIRCRAFT_TYPES?.[airKey];
      const isOwnDetachmentReturn = sp0?.owner === actorSide && toBase?.owner === actorSide;
      if (!isOwnDetachmentReturn) return { ok: false, reason: `${fromBase.short}は同盟国の基地です。同盟機の移転は同盟国が担当します（自軍機の空輸受入と、自国機種の帰還空輸は可能です）。` };
    }
    const logi = getLogi(), airApi = global.SolomonAircraft;
    if (!strategicState || !fromBase || !toBase || !airApi) return { ok: false, reason: 'この操作は現在実行できません。画面を閉じて、対象を選び直してください。' };
    if (fromBase.id === toBase.id) return { ok: false, reason: '出発拠点と到着拠点が同じです。' };
    if (!isFriendly(fromBase.owner, toBase.owner)) return { ok: false, reason: '自軍・同盟軍の航空基地間でのみ空輸できます。' };

    const sp = airApi.AIRCRAFT_TYPES?.[airKey];
    if (!sp) return { ok: false, reason: '不明な機種です。' };
    if (actorSide && sp.owner && sp.owner !== actorSide) return { ok: false, reason: '他国の機種の移転はその国が担当します。' };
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
    const toCap = effectiveAirCap(toBase);
    const room = Math.max(0, toCap - (logi.baseAirHeldCount?.(toBase) ?? Object.values(toBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0))); // 修理中機も収容上限に数える（監査2026-12-27）
    if (room <= 0) return { ok: false, reason: `${toBase.short}の基地航空隊収容上限（${toCap}機）が満杯です。` };

    const sortieMulFrom = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(fromBase.lat, fromBase.lon)?.sortieMul ?? 1,
      getLogi().getBaseClimateTrait?.(fromBase, strategicState.eraMonth)?.sortieMul ?? 1)); // 気候の個性は天候とmin合成
    const sendCnt = Math.min(curFrom, room,
      Math.max(1, Math.floor(Math.max(1, count) * sortieMulFrom)));
    const fuelCost = Math.max(10, Math.round(sendCnt * (distNm / 120) * (sp.isLarge ? 4.5 : 2.5)));
    const hasAvgas = typeof fromBase.avgas === 'number', availFuel = hasAvgas ? fromBase.avgas : (fromBase.fuel || 0);
    if (availFuel < fuelCost) {
      return { ok: false, reason: `${fromBase.short}の空輸用${hasAvgas ? '航空機燃料' : '燃料'}が不足しています（必要: ${fuelCost} / 現在: ${availFuel}）。` };
    }

    let lostCnt = 0;
    if (distNm > 600 && !sp.isSeaplane && !sp.isLarge) {
      const riskPerPlane = Math.min(0.14, ((distNm - 600) / 1000) * 0.11);
      for (let i = 0; i < sendCnt; i++) if (rngRandom() < riskPerPlane) lostCnt++;
      if (lostCnt >= sendCnt) lostCnt = Math.max(0, sendCnt - 1);
    }

    const arrivedCnt = sendCnt - lostCnt;
    if (hasAvgas) { fromBase.avgas = Math.max(0, fromBase.avgas - fuelCost); syncBaseFuelTotal(fromBase); }
    else fromBase.fuel -= fuelCost;

    consumePoolItem(fromBase.airUnits, airKey, sendCnt);
    toBase.airUnits[airKey] = (toBase.airUnits[airKey] || 0) + arrivedCnt;
    if (fromBase.owner !== toBase.owner) {
      // 到着分は移送として両側基準値を調整（空輸中喪失分は真の損失として残す）
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, fromBase.owner, -arrivedCnt);
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, toBase.owner, arrivedCnt);
    }

    const lossNote = lostCnt > 0 ? `（[注意] 長距離洋上空輸中の悪天候・航法失宜により${lostCnt}機が未着・喪失）` : '';
    return {
      ok: true, arrivedCnt, lostCnt,
      summary: `【基地間空輸完了】${fromBase.short}から${toBase.short}（${distNm}nm）へ「${sp.name}」${sendCnt}機が空輸発進し、${arrivedCnt}機が到着配備されました（${hasAvgas ? '航燃' : '燃料'}-${fuelCost}）${lossNote}。`
    };
  }

  const exportsObj = { ensureStrategicStockpile, getFactionStockpile, recalcEquipmentFill, EQUIP_UNIT_CATEGORIES, equipUnitCap, equipHeldTotal, aircrewSupportedDeploy, effectiveAirCap, startFactoryProduction, quoteRailVehicleProductionDays, startRailVehicleProduction, cancelRailVehicleProduction, cancelFactoryProduction, deployFromStockpile, retrieveToStockpile, scrapFromStockpile, donateFromStockpile, loadPoolEquipmentToFleet, unloadFleetEquipmentToBase, transferCarrierAirToBase, ferryAircraftBetweenBases };
  global.SolomonStrategicStockpile = exportsObj;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, exportsObj);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, exportsObj);
})(window);
