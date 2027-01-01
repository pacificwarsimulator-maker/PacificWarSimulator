// 輸送系（援蒋ルート・鉄道網・陸路輸送・定期輸送船団）。strategic-economy.js から分離
(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(getLogi().isFriendlyFaction?.(owner, side)); // 正本: game/logistics.js
  // 使用権港（進駐先）も定期輸送の宛先・積出に認める（2026-12-23判断待ち。
  // 条約港停泊は宛先に使えないまま分ける）
  const isFriendlyBase = (base, side) => Boolean(base)
    && (isFriendly(base.owner, side) || base.accessOwner === side);
  const syncBaseFuelTotal = (base) => global.SolomonLogistics?.syncBaseFuelTotal?.(base);
  const addToBaseMax = (base, key, amount) => global.SolomonStrategicEconomy?.addToBaseMax(base, key, amount);
  // 航空機修理部品（アルミ・鉄鋼）の需要判定（2026-12-27 部品供給監査）。
  // 飛行場Lv2以上または部品待ち損傷機のある拠点は軍需工場が無くても需要先。
  // 工業需要（軍需工場・造船工廠等）のある拠点は従来どおり上限まで運べるが、
  // 修理需要だけの拠点へは目標在庫（アルミ60・鉄鋼40）＋allowance までで
  // 頭打ちにし、定期輸送の船腹を部品で圧迫しない。
  const repairPartsTargetOf = (key) => getLogi().AIR_REPAIR_PARTS_TARGET?.[key]
    ?? (key === 'aluminum' ? 60 : key === 'iron' ? 40 : 0);
  const repairPartsEligible = (base) => {
    const need = getLogi().airRepairPartsNeed?.(base);
    if (need) return Boolean(need.eligible);
    return Boolean(base) && (((base.airbaseLv || 0) >= 2)
      || (Array.isArray(base.airRepairQueue)
        && base.airRepairQueue.some((e) => e && e.started !== true && (e.count || 0) > 0)));
  };
  const industrialWantFor = (base, key) => {
    const ind = base?.industry || {};
    if (key === 'aluminum') return (ind.militaryFactory || 0) > 0;
    if (key === 'iron') return Boolean(base?.isDockyard || (ind.ammoFactory || 0) > 0
      || (ind.militaryFactory || 0) > 0 || (ind.civilianFactory || 0) > 0);
    return false;
  };
  // 修理需要だけの拠点への積載上限（目標＋allowance−在庫−積載中）。工業需要・
  // 修理需要なしは Infinity（従来どおり）。
  const repairPartsCapRoom = (base, key, extraStock = 0, allowance = 0) => {
    if (!base || (key !== 'aluminum' && key !== 'iron')) return Infinity;
    if (industrialWantFor(base, key) || !repairPartsEligible(base)) return Infinity;
    const stock = Number.isFinite(Number(base[key])) ? Math.max(0, Number(base[key])) : 0;
    return Math.max(0, repairPartsTargetOf(key) + allowance - stock - Math.max(0, extraStock || 0));
  };

  // === 中国調達の共通基盤（援蒋ルート供与機と輸入・供与・鹵獲で共有） ===
  // 供与機種リストは procurement 定義（mode/routes/from/until/totalCap）から自動生成し一本化する。
  // 旧 airSupportKeys との食い違い（DB-3/P-51B/B-25J/C-47到達不能、ホークIII無料二重）はこれで解消。
  const PROCUREMENT_MODE_LABEL = { domestic: '国内生産', import: '輸入購入', aid: '外国供与', capture: '鹵獲'};
  // 輸入港（港Lv加重）。福建は福州・厦門へ分割し、隴海線東端の連雲港を追加（総加重は不変）。
  const CN_IMPORT_PORTS = { shanghai: 4, guangzhou: 4, tianjin: 3, qingdao: 3, fuzhou: 1, xiamen: 1, shantou: 2, hangzhou: 1, lianyungang: 1};
  // 連雲港は1936年1月の碼頭完成までは輸入港として数えない（杭州・寧波が1935年の開港港）
  const cnImportPortWeight = (id, year) => (id === 'lianyungang' && (year || 1935) < 1936 ? 0 : (CN_IMPORT_PORTS[id] || 0));
  const finiteNonNeg = (v) => (Number.isFinite(v)? Math.max(0, v): 0);
  function ensureChinaProcurement(strategicState) {
  if (!strategicState.chinaProcurement || typeof strategicState.chinaProcurement!== 'object') strategicState.chinaProcurement = {};
  const cp = strategicState.chinaProcurement;
  if (!cp.credit || typeof cp.credit!== 'object') cp.credit = {};
  ['import', 'aidSU', 'aidUS', 'ccpAid'].forEach((k) => { cp.credit[k] = Number.isFinite(cp.credit[k])? Math.max(0, Math.min(2, cp.credit[k])): 0;});
  // 旧セーブ正規化: 文字列・負数・NaN を有限非負へ（文字列連結で累計が壊れる事故防止）
  ['totals', 'deliveredByKey', 'reservedByKey'].forEach((bucket) => {
  if (!cp[bucket] || typeof cp[bucket]!== 'object') cp[bucket] = {};
  Object.keys(cp[bucket]).forEach((k) => { cp[bucket][k] = finiteNonNeg(cp[bucket][k]);});
  });
  if (!cp.status || typeof cp.status!== 'object') cp.status = {};
  // 輸入資金台帳（外貨・借款の抽象化）。旧セーブは上限60%から開始し遡及課金しない。
  if (!cp.importFunds || typeof cp.importFunds !== 'object') cp.importFunds = {};
  const funds = cp.importFunds;
  funds.cap = Number.isFinite(funds.cap) ? Math.max(100, Math.min(300, funds.cap)) : 300;
  funds.balance = Number.isFinite(funds.balance) ? Math.max(0, Math.min(funds.cap, funds.balance)) : Math.round(funds.cap * 0.6);
  funds.incomeTotal = finiteNonNeg(funds.incomeTotal);
  funds.spentTotal = finiteNonNeg(funds.spentTotal);
  funds.shortageTurns = Math.round(finiteNonNeg(funds.shortageTurns));
  funds.lastIncome = finiteNonNeg(funds.lastIncome);
  funds.lastTurn = Math.round(finiteNonNeg(funds.lastTurn));
  // 1942年米国借款（一回限り）の冪等フラグ。旧セーブは未受領として補完し、
  // 1942年以降なら次ターンに受領できる（遡及の収入再計算はしない）。
  funds.usLoan1942Received = Boolean(funds.usLoan1942Received);
  funds.usLoanTotal = finiteNonNeg(funds.usLoanTotal);
  if (!cp.arsenalRelocation || typeof cp.arsenalRelocation !== 'object') cp.arsenalRelocation = {};
  cp.arsenalRelocation.chongqing1938 = Boolean(cp.arsenalRelocation.chongqing1938);
  cp.arsenalRelocation.kunming1940 = Boolean(cp.arsenalRelocation.kunming1940);
  return cp;
  }
  function ensureAidRoutes(strategicState, year) {
  const world = global.SolomonStrategicWorld;
  if (!strategicState.aidRoutes || typeof strategicState.aidRoutes!== 'object') {
  strategicState.aidRoutes = world?.createInitialAidRouteStates? world.createInitialAidRouteStates(year || strategicState.eraYear || 1935): {};
  }
  (world?.AID_CHIANG_ROUTES || []).forEach((def) => {
  const st = strategicState.aidRoutes[def.id];
  if (!st || typeof st!== 'object') {
  strategicState.aidRoutes[def.id] = { id: def.id, discoveredByJP: Boolean(def.initiallyKnown), blocked: false, active: false, totalDelivered: 0};
  } else {
  st.totalDelivered = finiteNonNeg(st.totalDelivered);
  st.active = Boolean(st.active); st.blocked = Boolean(st.blocked); st.discoveredByJP = Boolean(st.discoveredByJP);
  }
  });
  return strategicState.aidRoutes;
  }
  const dateAtLeast = (d, ym) =>!ym || d.year > ym[0] || (d.year === ym[0] && d.month >= ym[1]);
  const dateAtMost = (d, ym) =>!ym || d.year < ym[0] || (d.year === ym[0] && d.month <= ym[1]);
  function procurementCandidates(strategicState, kind, owner, mode, dateInfo, routeIds = null) {
  const types = kind === 'air'? (global.SolomonAircraft?.AIRCRAFT_TYPES || {}): (global.SolomonGround?.GROUND_WEAPON_TYPES || {});
  const delivered = strategicState?.chinaProcurement?.deliveredByKey || {};
  const reserved = strategicState?.chinaProcurement?.reservedByKey || {};
  return Object.entries(types).filter(([key, sp]) => {
  const pr = sp.procurement;
  if (!pr || pr.mode!== mode) return false;
  if (pr.owner && pr.owner!== owner) return false;
  const owners = Array.isArray(sp.owners) && sp.owners.length? sp.owners: [sp.owner];
  if (!owners.includes(owner) && sp.owner!== 'BOTH') return false;
  if (!dateAtLeast(dateInfo, pr.from) ||!dateAtMost(dateInfo, pr.until)) return false;
  if ((sp.build?.minYear || 1935) > dateInfo.year) return false;
  if (routeIds && pr.routes &&!pr.routes.some((r) => routeIds.includes(r))) return false;
  // 総数上限（史実総数×スケール）。到達した機種は候補から外れる
  if (pr.totalCap && finiteNonNeg(delivered[key]) + finiteNonNeg(reserved[key]) >= pr.totalCap) return false;
  return true;
  }).map(([key, sp]) => ({ key, sp, weight: sp.procurement.weight || 1}));
  }
  function pickWeighted(cands) {
  if (!cands.length) return null;
  const total = cands.reduce((a, c) => a + c.weight, 0);
  let roll = rngRandom() * total;
  for (const c of cands) { roll -= c.weight; if (roll <= 0) return c;}
  return cands[cands.length - 1];
  }
  // 装備カテゴリと部隊カテゴリの一致。戦車は機甲/歩兵、砲は砲兵/歩兵、沿岸砲は砲兵系のみ等。
  const EQUIP_UNIT_CATEGORIES = {
  armor: ['armor', 'infantry'], artillery: ['artillery', 'infantry'], antiAir: ['antiAir', 'artillery', 'infantry'],
  coastalArtillery: ['artillery', 'coastalArtillery'], infantryWeapon: ['infantry', 'artillery', 'armor'],
  logistics: ['infantry', 'artillery', 'armor', 'logistics'], heavyMachinery: ['engineer', 'infantry'],
  landingCraft: ['infantry', 'engineer']
  };
  const equipCapOf = (u) => Math.max(24, Math.min(160, Math.round((u.manpower || 0) / 120)));
  const equipHeldOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + finiteNonNeg(v), 0);
  // 陸上装備の納入。満杯なら空き枠のある他拠点へ振替、それでも無ければ備蓄在庫へ。
  // 部隊を無料で湧かせない（旧: 800名部隊が無制限増殖）。戻り値は実際に受け取れた数。
  function deliverGroundEquipment(strategicState, owner, destBaseIds, key, count, opts = {}) {
  const worldCap = global.SolomonStrategicWorld;
  if (worldCap?.limitedCapRoom) count = Math.min(count, worldCap.limitedCapRoom(strategicState, owner, 'ground', key));
  if (count <= 0) return 0;
  const sp = global.SolomonGround?.GROUND_WEAPON_TYPES?.[key];
  const allowedCats = EQUIP_UNIT_CATEGORIES[sp?.category] || null;
  const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
  const deployable = (b) => b && b.owner === owner && !b.groundBattle?.active
  && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, owner);
  const ordered = [...destBaseIds.map((id) => baseMap.get(id)).filter(deployable),
  ...(opts.strictDests ? [] : (strategicState.bases || []).filter((b) => deployable(b) && !destBaseIds.includes(b.id))
  .sort((a, b) => (b.population || 0) - (a.population || 0)))];
  // 配分計画を先に確定し、生涯上限台帳へcommitしてから適用する。
  // 適用後にcommitすると台帳種付けが納入分を含んだ保有を拾い二重計上になる。
  let left = count;
  const allocations = [];
  for (const dest of ordered) {
  if (left <= 0) break;
  const units = (dest.groundUnits || []).filter((u) => u.owner === owner &&!u.marching && (u.manpower || 0) > 0
  && (!allowedCats || allowedCats.includes(u.category || 'infantry')) && equipHeldOf(u) < equipCapOf(u))
  .sort((a, b) => (b.manpower || 0) - (a.manpower || 0));
  for (const unit of units) {
  if (left <= 0) break;
  const add = Math.min(left, equipCapOf(unit) - equipHeldOf(unit));
  if (add > 0) { allocations.push({ unit, add }); left -= add; }
  }
  }
  let pooled = 0;
  const pool = left > 0 ? global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, owner) : null;
  if (pool) {
  // 余剰は所有者プールへ（上限240で無制限蓄積を防ぐ）
  pooled = Math.max(0, Math.min(left, 240 - finiteNonNeg(pool.weapons[key])));
  left -= pooled;
  }
  const deliveredGround = count - left;
  worldCap?.commitLimitedCap?.(strategicState, owner, 'ground', key, deliveredGround);
  allocations.forEach(({ unit, add }) => {
  if (!unit.equipment) unit.equipment = {};
  unit.equipment[key] = finiteNonNeg(unit.equipment[key]) + add;
  global.SolomonStrategicStockpile?.recalcEquipmentFill?.(unit);
  });
  if (pool && pooled > 0) pool.weapons[key] = finiteNonNeg(pool.weapons[key]) + pooled;
  return deliveredGround;
  }
  // 航空機の納入。指定拠点が満杯なら空きのある自軍飛行場へ振替、部分納入も可。
  function deliverAircraft(strategicState, owner, destBaseIds, key, count) {
  const worldCap = global.SolomonStrategicWorld;
  if (worldCap?.limitedCapRoom) count = Math.min(count, worldCap.limitedCapRoom(strategicState, owner, 'aircraft', key));
  if (count <= 0) return 0;
  const airApi = global.SolomonAircraft;
  const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
  const usable = (b) => b && b.owner === owner && (b.airbaseLv || 0) > 0 && b.airType === 'airfield'
  && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, owner);
  const ordered = [...destBaseIds.map((id) => baseMap.get(id)).filter(usable),
  ...(strategicState.bases || []).filter((b) => usable(b) &&!destBaseIds.includes(b.id))
  .sort((a, b) => (b.airbaseLv || 0) - (a.airbaseLv || 0))];
  // 陸装備と同じく、配分計画→台帳commit→適用の順で二重計上を防ぐ
  let left = count;
  // 搭乗員0/欠落では直接配備せず余剰プールへ回す
  let directDeployed = 0;
  let crewRoom = global.SolomonStrategicStockpile?.aircrewSupportedDeploy
  ? global.SolomonStrategicStockpile.aircrewSupportedDeploy(strategicState, owner) : 0;
  const allocations = [];
  for (const dest of ordered) {
  if (left <= 0 || crewRoom <= 0) break;
  airApi?.initBaseAirUnits?.(dest);
  const cap = global.SolomonStrategicStockpile?.effectiveAirCap?.(dest) ?? ((dest.airbaseLv || 1) * 24);
  const cur = getLogi().baseAirHeldCount?.(dest) ?? Object.values(dest.airUnits || {}).reduce((a, v) => a + finiteNonNeg(v), 0); // 修理中機も収容上限に数える（監査2026-12-27）
  const add = Math.max(0, Math.min(left, cap - cur, crewRoom));
  if (add > 0) { allocations.push({ dest, add }); left -= add; crewRoom -= add; directDeployed += add;}
  }
  let pooled = 0;
  const pool = left > 0 ? global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, owner) : null;
  if (pool) {
  pooled = Math.max(0, Math.min(left, 240 - finiteNonNeg(pool.aircraft[key])));
  left -= pooled;
  }
  const delivered = count - left;
  worldCap?.commitLimitedCap?.(strategicState, owner, 'aircraft', key, delivered);
  allocations.forEach(({ dest, add }) => { dest.airUnits[key] = finiteNonNeg(dest.airUnits[key]) + add; });
  if (pool && pooled > 0) pool.aircraft[key] = finiteNonNeg(pool.aircraft[key]) + pooled;
  if (directDeployed > 0) global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, owner, directDeployed);
  return delivered;
  }
  function recordDelivery(cp, channel, kind, pick, delivered) {
  if (!pick || delivered <= 0) return;
  cp.totals[channel] = finiteNonNeg(cp.totals[channel]) + delivered;
  cp.totals[`${channel}${kind === 'air'? 'Air': 'Ground'}`] = finiteNonNeg(cp.totals[`${channel}${kind === 'air'? 'Air': 'Ground'}`]) + delivered;
  cp.deliveredByKey[pick.key] = finiteNonNeg(cp.deliveredByKey[pick.key]) + delivered;
  }
  // クレジット処理の統一: 候補なし・納入先満杯ではクレジットを保持（上限0.99で張り付かせ即納入にしない）。
  // 候補が将来現れる可能性があるためリセットもしない。全チャネル共通。
  function runCreditChannel(cp, channel, rate, attempt) {
  cp.credit[channel] = Math.min(2, finiteNonNeg(cp.credit[channel]) + rate);
  while (cp.credit[channel] >= 1) {
  const result = attempt();
  if (!result || result.delivered <= 0) { cp.credit[channel] = Math.min(cp.credit[channel], 0.99); break;}
  cp.credit[channel] -= 1;
  recordDelivery(cp, channel, result.kind, result.pick, result.delivered);
  }
  }

  // === 援蒋ルート稼働・遮断・諜報探知処理 ===
  function processAidChiangRoutes(strategicState, dateInfo, logs = []) {
  const world = global.SolomonStrategicWorld, logi = getLogi();
  if (!strategicState ||!world?.AID_CHIANG_ROUTES) return;
  ensureAidRoutes(strategicState, dateInfo.year);
  const cp = ensureChinaProcurement(strategicState);

  const bases = strategicState.bases || [];
  const baseMap = new Map(bases.map((b) => [b.id, b]));
  const chongqing = baseMap.get('chongqing');
  // 重慶陥落時は全ルートを停止する（active残留で供与・輸入が続く事故防止）。
  // 首都移転時の届け先振替は提案事項として未実装。
  if (!chongqing || chongqing.owner!== 'CN') {
  world.AID_CHIANG_ROUTES.forEach((def) => { const st = strategicState.aidRoutes[def.id]; if (st) st.active = false;});
  return;
  }

  const playerSide = strategicState.playerSide || 'JP';
  const isPastDate = (y, m) => dateInfo.year > y || (dateInfo.year === y && dateInfo.month >= m);
  const sigintBonus = strategicState.factions?.JP?.techBonuses?.sigintBonus || 0;
  const jpFleets = (strategicState.fleets || []).filter((f) => isFriendly(f.owner, 'JP') && (f.ships || []).some((s) =>!s.sunk));
  const jpAirBases = bases.filter((b) => isFriendly(b.owner, 'JP') && (b.airbaseLv || 0) >= 1);

  world.AID_CHIANG_ROUTES.forEach((def) => {
  const st = strategicState.aidRoutes[def.id];

  const started = isPastDate(def.startYear, def.startMonth);
  let ended = def.endYear && isPastDate(def.endYear, def.endMonth);
  if (def.id==='aid_burma_road' && dateInfo.year===1940 && dateInfo.month>=7 && dateInfo.month<=10) ended=true;
  if (def.id==='aid_burma_road' && isPastDate(1945,1) && ['lashio','kunming'].every(id=>baseMap.get(id)?.owner==='CN')) ended=false;
  if (def.id==='aid_indochina' && strategicState.historical?.flags?.northernIndochina) ended=true;
  if (def.id==='aid_northwest' && strategicState.historical?.europe?.barbarossa) ended=true;
  if (!started || ended) {
  if (ended && st.active &&!st.blocked && st.discoveredByJP && playerSide === 'JP') {
  st.blocked = true;
  logs.push(`戦局の推移により「${def.name}」の物資輸送が停止しました。`);
  }
  st.active = false;
  return;
  }

  if (def.id === 'aid_hump_airlift') {
  const burmaSt = strategicState.aidRoutes.aid_burma_road;
  if (burmaSt && burmaSt.active &&!burmaSt.blocked) {
  st.active = false;
  return;
  }
  }

  const blockedByAxis = (def.chokepointIds || []).some((bid) => { const b=baseMap.get(bid); return b && (logi.getAllianceKey?.(b.owner)==='AXIS' || b.accessOwner==='JP');});

  if (blockedByAxis) {
  if (!st.blocked && st.discoveredByJP && playerSide === 'JP') {
  logs.push(`要衝の制圧により「${def.name}」の物資輸送路を遮断しました！`);
  }
  st.blocked = true;
  st.active = false;
  return;
  }

  if (st.blocked &&!blockedByAxis) {
  st.blocked = false;
  if (st.discoveredByJP && playerSide === 'JP') {
  logs.push(`連合軍・中国軍が「${def.name}」の補給輸送を再開しました。`);
  }
  }
  st.active = true;

  if (!st.discoveredByJP) {
  const timeReveal = isPastDate(def.autoRevealYear, def.autoRevealMonth);
  const checkIds = Array.from(new Set([...(def.chokepointIds || []),...(def.pathNodeIds || [])]));
  const scoutNear = checkIds.some((bid) => {
  const tb = baseMap.get(bid);
  if (!tb) return false;
  return jpFleets.some((f) => logi.calcNauticalMiles(f.lat, f.lon, tb.lat, tb.lon) <= 220)
  || jpAirBases.some((ab) => logi.calcNauticalMiles(ab.lat, ab.lon, tb.lat, tb.lon) <= 160 + (ab.airbaseLv || 1) * 80);
  });
  const sigintRoll = rngRandom() < (0.04 + sigintBonus * 0.25);

  if (timeReveal || scoutNear || sigintRoll) {
  st.discoveredByJP = true;
  if (playerSide === 'JP') {
  const reason = scoutNear? '前線部隊・航空偵察の報告': sigintRoll? '大本営通信傍受・暗号解析': '現地特務機関・領事館の諜報報告';
  logs.push(`${reason}により、新たに「${def.name}」（${def.desc}）を通じた対重慶軍需物資流入の実態を把握しました！`);
  }
  }
  }

  const dstBase = baseMap.get(def.destBaseId) || chongqing;
  const targetBase = isFriendly(dstBase.owner, 'CN')? dstBase: chongqing;
  Object.entries(def.supplyPerTurn || {}).forEach(([rk, amt]) => {
  addToBaseMax(targetBase, rk, amt);
  st.totalDelivered = finiteNonNeg(st.totalDelivered) + amt;
  });
  syncBaseFuelTotal(targetBase);

  // 供与機: procurement定義から候補を自動生成（routes/from/until/totalCapで絞る）。
  // 納入先満杯でも消滅させず、空き基地へ振替・部分納入する。累計・搭乗員照合へ接続。
  if (def.airSupportChance && rngRandom() < def.airSupportChance) {
  const cand = procurementCandidates(strategicState, 'air', 'CN', 'aid', dateInfo, [def.id]);
  const pick = pickWeighted(cand);
  if (pick) {
  const delivered = deliverAircraft(strategicState, 'CN', [targetBase.id, 'kunming', 'chongqing', 'lanzhou', 'guangzhou'], pick.key, 3);
  if (delivered > 0) {
  const channel = def.id === 'aid_northwest'? 'aidSU': 'aidUS';
  recordDelivery(cp, channel, 'air', pick, delivered);
  }
  }
  }
  });
  }

  function processRailwayNetworkDistribution(strategicState) {
    const logi = getLogi(), railways = global.SolomonHistorical?.allRailwayDefs?.(strategicState) || global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS || [];
    if (!strategicState || !railways.length) return;
    // 自動配分の隘路記録（プレイヤー分のみ・路線ごとに集約して参謀報告へ）
    const playerSide = strategicState.playerSide || 'JP';
    const autoBottlenecks = new Map();

    // 軽量化: 文字列キー連結を避け、拠点ID→品目集合の入れ子で持つ
    const lockedExports = new Map();
    const landConvoys = strategicState.landConvoys || [];
    for (let i = 0; i < landConvoys.length; i++) {
      const lc = landConvoys[i];
      if (!lc.active || lc.suspended) continue; // 停止中航路は自動配分をロックしない
      let locked = lockedExports.get(lc.fromBaseId);
      if (!locked) { locked = new Set(); lockedExports.set(lc.fromBaseId, locked); }
      const resources = lc.resources || [];
      for (let j = 0; j < resources.length; j++) locked.add(resources[j]);
    }
    // 河川定期輸送が今ターン積み込む分（容量枠予約済み）の在庫も
    // 自動配分が横取りしないようロックする（2026-12-23第2段階2c）
    (strategicState.autoConvoys || []).forEach((ac) => {
      const res = ac?.riverReserve;
      if (!res || res.turn !== (strategicState.currentTurn || 1) || !(res.amount > 0)) return;
      let locked = lockedExports.get(res.fromBaseId);
      if (!locked) { locked = new Set(); lockedExports.set(res.fromBaseId, locked); }
      (res.resources || []).forEach((k) => locked.add(k));
    });

    const baseMap = new Map();
    const stateBases = strategicState.bases || [];
    for (let i = 0; i < stateBases.length; i++) baseMap.set(stateBases[i].id, stateBases[i]);
    const eraYear = strategicState.eraYear || 1935;
    const hist = global.SolomonHistorical;
    // 友好判定はこの処理内で不変のため陣営ペア単位でキャッシュする
    const friendlyCache = new Map();
    const isFriendlyCached = (owner, side) => {
      let bySide = friendlyCache.get(owner);
      if (!bySide) { bySide = new Map(); friendlyCache.set(owner, bySide); }
      if (!bySide.has(side)) bySide.set(side, isFriendly(owner, side));
      return bySide.get(side);
    };
    const flowRules = [
      { key: 'crudeOil', needFac: 'refinery', batch: 160 },
      { key: 'ironOre',  needFac: 'steelWorks', batch: 180 },
      { key: 'scrapIron', needFac: 'steelWorks', batch: 160 },
      { key: 'coal',     needFacs: ['steelWorks', 'syntheticFuel'], batch: 180 },
      { key: 'machineTools', needFacs: ['militaryFactory', 'civilianFactory'], batch: 60 },
      { key: 'bauxite',  needFac: 'aluminumSmelter', batch: 140 },
      // 鉄鋼・アルミは航空機修理部品としても需要がある（飛行場Lv2以上／
      // 部品待ちキューあり。目標在庫 鉄鋼40・アルミ60 で頭打ち）
      { key: 'iron',     needFacs: ['ammoFactory', 'militaryFactory', 'civilianFactory'], needDockyard: true, needAirRepair: true, targetStock: 40, batch: 110 },
      { key: 'aluminum', needFac: 'militaryFactory', needAirRepair: true, targetStock: 60, batch: 100 },
      { key: 'ammo',     needPort: true, batch: 120 },
      { key: 'heavyOil', needPort: true, batch: 120 },
      { key: 'diesel',   needPort: true, batch: 80 },
      { key: 'avgas',    needAir: true, batch: 80 },
      // 糧食・真水・セメントは内陸拠点も需要先（港湾条件だと内陸tier3の守備が枯渇する）
      { key: 'cement',   needAny: true, batch: 100 },
      { key: 'food',     needAny: true, batch: 120 },
      { key: 'water',    needAny: true, batch: 100 }
    ];

    // 軽量化: 需要判定・在庫上限・路線容量はこの処理内で不変のため事前計算する。
    // キャッシュキーは文字列連結ではなくオブジェクト自体（拠点→品目別配列、路線→陣営別）を使う。
    const wantsCache = new Map(), maxStockCache = new Map(), capCache = new Map();
    const wantsOf = (base, rule, ruleIdx) => {
      let byRule = wantsCache.get(base);
      if (!byRule) { byRule = new Array(flowRules.length); wantsCache.set(base, byRule); }
      const cached = byRule[ruleIdx];
      if (cached !== undefined) return cached;
      let v = false;
      if (rule.needFacs) {
        for (let i = 0; i < rule.needFacs.length; i++) if ((base.industry?.[rule.needFacs[i]] || 0) > 0) { v = true; break; }
      } else if (rule.needFac && (base.industry?.[rule.needFac] || 0) > 0) v = true;
      if (!v) v = Boolean((rule.needDockyard && base.isDockyard) || (rule.needPort && (base.isPort || base.relayHub)) || rule.needAny || (rule.needAir && ((base.airbaseLv || 0) >= 3 || base.relayHub))
        || (rule.needAirRepair && (repairPartsEligible(base) || base.relayHub)));
      if (!v && (rule.key === 'iron' || rule.key === 'cement' || rule.key === 'diesel')) {
        const dep = global.SolomonStrategicWorld?.POTENTIAL_MAJOR_DEPOSITS?.[base.id];
        v = Boolean(dep && !(base.discoveredDepositIds || []).includes(dep.id) && eraYear >= dep.minYear - 2);
      }
      byRule[ruleIdx] = v;
      return v;
    };
    // 修理部品の不足量（目標在庫まで）。工業需要の有無で上限の掛け方を分ける。
    const repairDeficitOf = (base, rule) => (rule.targetStock && repairPartsEligible(base)
      ? Math.max(0, rule.targetStock - (Number.isFinite(Number(base[rule.key]))
        ? Math.max(0, Number(base[rule.key])) : 0)) : 0);
    const industrialWantOf = (base, rule) => {
      if (industrialWantFor(base, rule.key)) return true;
      if (rule.key === 'iron' || rule.key === 'cement' || rule.key === 'diesel') {
        const dep = global.SolomonStrategicWorld?.POTENTIAL_MAJOR_DEPOSITS?.[base.id];
        if (dep && !(base.discoveredDepositIds || []).includes(dep.id) && eraYear >= dep.minYear - 2) return true;
      }
      return false;
    };
    const producerOf = (base, rule) => (rule.key === 'aluminum'
      ? (base.industry?.aluminumSmelter || 0) > 0
      : rule.key === 'iron' ? (base.industry?.steelWorks || 0) > 0 : false);
    // 中継拠点は、先の需要拠点（ダーウィン等）が不足している品目だけを引き込む
    // （不足していない品目や、供給先そのものから逆流させない）。
    // 修理部品は目標在庫を下回る先がある場合だけ引き込む（250まで溜めない）。
    const relayDownstreamNeed = (relay, rule, ruleIdx, excludeId) => {
      const routes = relay.landRoutes || [];
      for (let i = 0; i < routes.length; i++) {
        const lr = routes[i];
        if (lr.to === excludeId || (lr.openedYear || 0) > eraYear) continue;
        const nb = baseMap.get(lr.to);
        if (!nb || !isFriendlyCached(nb.owner, relay.owner) || !wantsOf(nb, rule, ruleIdx)) continue;
        const threshold = rule.targetStock && !industrialWantOf(nb, rule) ? rule.targetStock : 250;
        if ((nb[rule.key] || 0) < threshold) return true;
      }
      return false;
    };
    const downstreamRepairDeficit = (relay, rule, excludeId) => {
      if (!rule.targetStock) return 0;
      let sum = 0;
      (relay.landRoutes || []).forEach((lr) => {
        if (lr.to === excludeId || (lr.openedYear || 0) > eraYear) return;
        const nb = baseMap.get(lr.to);
        if (nb && isFriendlyCached(nb.owner, relay.owner) && !industrialWantOf(nb, rule)) {
          sum += repairDeficitOf(nb, rule);
        }
      });
      return sum;
    };
    const maxStockOf = (base) => {
      if (!maxStockCache.has(base)) maxStockCache.set(base, (logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : base.maxStock) || {});
      return maxStockCache.get(base);
    };
    const capByOwnerOf = (rw) => {
      let byOwner = capCache.get(rw);
      if (!byOwner) { byOwner = new Map(); capCache.set(rw, byOwner); }
      return byOwner;
    };
    const remainingOf = (rw, owner) => {
      const byOwner = capByOwnerOf(rw);
      if (!byOwner.has(owner)) byOwner.set(owner, hist?.railRemainingCapacity?.(strategicState, rw, owner) ?? 99999);
      return byOwner.get(owner);
    };

    for (let rwi = 0; rwi < railways.length; rwi++) {
      const rw = railways[rwi];
      const a = baseMap.get(rw.from), b = baseMap.get(rw.to);
      if (!a || !b || a.owner === 'NEUTRAL' || b.owner === 'NEUTRAL' || !isFriendlyCached(a.owner, b.owner) || (rw.openedYear || 0) > eraYear) continue;

      for (let ruleIdx = 0; ruleIdx < flowRules.length; ruleIdx++) {
        const rule = flowRules[ruleIdx];
        const k = rule.key;
        const aWant = wantsOf(a, rule, ruleIdx), bWant = wantsOf(b, rule, ruleIdx);

        let src = null, dst = null;
        // 中継拠点（アリススプリングス等）: 港湾・飛行場需要品目を内陸で受けて先へ送る。
        // 送出側も需要拠点のため在庫差220条件では届かず、差40超で中継へ寄せる。
        if (b.relayHub && bWant && !a.relayHub && (a[k] || 0) - (b[k] || 0) > 40 && rw.kind === 'railway' && relayDownstreamNeed(b, rule, ruleIdx, a.id)) { src = a; dst = b; }
        else if (a.relayHub && aWant && !b.relayHub && (b[k] || 0) - (a[k] || 0) > 40 && rw.kind === 'railway' && relayDownstreamNeed(a, rule, ruleIdx, b.id)) { src = b; dst = a; }
        else if (a.relayHub && bWant && !b.relayHub && (a[k] || 0) > 40 && (b[k] || 0) < (a[k] || 0)) { src = a; dst = b; }
        else if (b.relayHub && aWant && !a.relayHub && (b[k] || 0) > 40 && (a[k] || 0) < (b[k] || 0)) { src = b; dst = a; }
        // 修理部品: 送出側も需要拠点（軍需工場等）でも、到着先が目標在庫を
        // 下回っていれば在庫差220条件を待たずに目標まで寄せる（前線飛行場の
        // 着手待ち永久停止の防止）。送出側が目標以下なら出さない。
        else if (rule.targetStock && repairDeficitOf(b, rule) > 0 && (a[k] || 0) > rule.targetStock && (a[k] || 0) > (b[k] || 0)) { src = a; dst = b; }
        else if (rule.targetStock && repairDeficitOf(a, rule) > 0 && (b[k] || 0) > rule.targetStock && (b[k] || 0) > (a[k] || 0)) { src = b; dst = a; }
        else if (bWant && !aWant && (a[k] || 0) > 40) { src = a; dst = b; }
        else if (aWant && !bWant && (b[k] || 0) > 40) { src = b; dst = a; }
        else if (aWant === bWant && !b.relayHub && (a[k] || 0) - (b[k] || 0) > 220) { src = a; dst = b; }
        else if (aWant === bWant && !a.relayHub && (b[k] || 0) - (a[k] || 0) > 220) { src = b; dst = a; }
        // ロックは送出元基準（陸路輸送が積み出す拠点・品目を自動配分が横取りしない）
        if (!src || !dst || lockedExports.get(src.id)?.has(k)) continue;

        const maxDst = (logi.capOf ? logi.capOf(maxStockOf(dst), k) : global.SolomonConstants.STOCK_CAP_FALLBACK);
        // 逆流・振動防止: 送出側が自らも需要拠点なら在庫差の半分まで（相手を追い越して翌ターン逆流させない）、
        // 需要のない余剰拠点からも自拠点備蓄の15%（上限300）を残す。
        const srcWant = src === a ? aWant : bWant;
        const diffCap = srcWant ? Math.floor(Math.max(0, (src[k] || 0) - (dst[k] || 0)) / 2) : Infinity;
        let reserve = Math.min(300, Math.round((maxStockOf(src)[k] || 0) * 0.15));
        // 修理需要だけの到着先（＋中継先の不足）へは目標在庫までで頭打ち。
        // 備蓄下限も部品分は緩め、工場・精錬所の在庫が下限以下でも
        // 目標分は送れるようにする（送出側には最低でも目標在庫を残す）。
        let repairCap = Infinity;
        if (rule.targetStock && !industrialWantOf(dst, rule)) {
          const downstream = dst.relayHub ? downstreamRepairDeficit(dst, rule, src.id) : 0;
          if (repairPartsEligible(dst) || downstream > 0) {
            repairCap = repairDeficitOf(dst, rule) + downstream;
            reserve = src.relayHub && repairDeficitOf(src, rule) <= 0 ? 0
              : Math.max(rule.targetStock,
                Math.min(reserve, (src[k] || 0) - repairCap,
                  (industrialWantOf(src, rule) || producerOf(src, rule)) ? rule.targetStock * 2 : rule.targetStock));
          }
        }
        // 交通結節・軌間系の個性（第2段階）: 結節点の仕分け／積替えの
        // 滞留を希望量へ小さく反映する（路線容量の上限は従来どおり）。
        const transportMul = 1
          + ((logi.getBaseTransportTrait?.(src)?.landThroughputMul || 1) - 1) / 2
          + ((logi.getBaseTransportTrait?.(dst)?.landThroughputMul || 1) - 1) / 2;
        const desired = Math.min(Math.round(rule.batch * transportMul), Math.floor((src[k] || 0) * 0.45), Math.max(0, (src[k] || 0) - reserve),
          diffCap, repairCap, Math.max(0, maxDst - (dst[k] || 0)));
        const capacityLeft = remainingOf(rw, src.owner);
        const send = Math.min(desired, capacityLeft);
        // 通知対象は「到着先が実際に不足している（在庫250未満）のに容量で送れない」場合のみ。
        // バッチ上限までの希望量は通常時も容量を超えるため、そのまま数えると常時通知になる。
        const urgentNeed = Math.min(Math.max(0, 250 - (dst[k] || 0)), repairCap);
        // 自軍→同盟だけでなく同盟→自軍（到着先がプレイヤー拠点）も記録する。
        // 集約キーは路線＋方向とし、逆方向の不足・方向表示が混ざらないようにする。
        if (desired >= 15 && urgentNeed >= 15 && capacityLeft < Math.min(desired, urgentNeed)
          && (src.owner === playerSide || dst.owner === playerSide)) {
          const shortfall = Math.min(desired, urgentNeed) - Math.max(0, send >= 15 ? send : 0);
          if (shortfall > 0) {
            const directionKey = `${rw.id}:${src.id}->${dst.id}`;
            const rec = autoBottlenecks.get(directionKey) || { railwayId: rw.id, directionKey,
              routeName: rw.name || `${src.short}―${dst.short}`,
              fromBaseId: src.id, toBaseId: dst.id,
              fromShort: src.short, toShort: dst.short, shortfall: 0, resources: {},
              capacity: hist?.effectiveRailCapacity?.(strategicState, rw, src.owner) ?? null,
              turn: strategicState.currentTurn || 1 };
            rec.shortfall += shortfall;
            rec.resources[k] = (rec.resources[k] || 0) + shortfall;
            autoBottlenecks.set(directionKey, rec);
          }
        }
        if (send >= 15) {
          const granted = hist?.reserveRailCapacity?.(strategicState, rw, send, src.owner) ?? send;
          // 予約量が希望量未満なら実送も予約量に合わせる（容量制約の迂回防止。全体点検2026-12-29）
          const actual = Math.max(0, Math.min(send, granted));
          capByOwnerOf(rw).set(src.owner, Math.max(0, capacityLeft - granted));
          if (actual > 0) {
            src[k] = Math.max(0, (src[k] || 0) - actual);
            dst[k] = (dst[k] || 0) + actual;
          }
          syncBaseFuelTotal(src);
          syncBaseFuelTotal(dst);
        }
      }
    }
    strategicState.railAutoBottlenecks = [...autoBottlenecks.values()]
      .sort((x, y) => y.shortfall - x.shortfall).slice(0, 12);
  }

  function findLandTransportPath(strategicState, fromBaseId, toBaseId, ownerSide) {
    global.SolomonHistorical?.ensureRailways?.(strategicState); // 初回探索でも新路線を拾う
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
        const railCond=global.SolomonHistorical?.railwayCondition?.(strategicState,lr.railwayId)??100;if (!nextBase || !isFriendly(nextBase.owner, ownerSide) || (lr.openedYear||0)>(strategicState.eraYear||1935) || railCond<=0) return;
        const isRail = lr.terrain === 'railway';
        const isWater = /水運|連絡船/.test(lr.name || ''); // 河川水運は公路扱いだと経路選択で使われないため鉄道並みに評価する
        const nm = Math.max(10, lr.nm || logi.calcNauticalMiles(curBase.lat, curBase.lon, nextBase.lat, nextBase.lon) || 80);
        const weight = (isRail ? (nm / 4.5) : isWater ? (nm / 3) : (nm * (lr.terrain === 'jungle' ? 2.4 : 1.2))) * (railCond<50?2:1);
        const cand = (distScore.get(curId) ?? Infinity) + weight;
        if (cand < (distScore.get(lr.to) ?? Infinity)) {
          distScore.set(lr.to, cand);
          prev.set(lr.to, { fromId: curId, nm, isRail, isWater, terrain: lr.terrain || 'railway', railwayId: lr.railwayId, capacity: lr.capacity, name: lr.name || null });
          queue.push(lr.to);
        }
      });
    }

    if (!prev.has(toBaseId)) return null;
    const nodeIds = [toBaseId], edges = [];
    let cur = toBaseId;
    while (cur !== fromBaseId) {
      const step = prev.get(cur);
      edges.unshift({ fromId: step.fromId, toId: cur, nm: step.nm, isRail: step.isRail, isWater: step.isWater, terrain: step.terrain, railwayId: step.railwayId, capacity: step.capacity, name: step.name || null });
      nodeIds.unshift(step.fromId);
      cur = step.fromId;
    }

    const totalNm = edges.reduce((a, e) => a + e.nm, 0);
    const allRail = edges.every((e) => e.isRail), hasRail = edges.some((e) => e.isRail);
    const allFast = edges.every((e) => e.isRail || e.isWater), hasFast = edges.some((e) => e.isRail || e.isWater);
    const effDistPerTurn = allFast ? 900 : hasFast ? 550 : 240;
    // 交通結節・軌間系の個性（第2段階）: 経路上の積替え・結節の平均偏差で
    // 所要ターンを小さく調整する（容量上限は路線容量のまま）。
    const nodeHoursMul = nodeIds.reduce((acc, id) => acc
      + ((logi.getBaseTransportTrait?.(baseMap.get(id))?.marchHoursMul || 1) - 1), 0)
      / Math.max(1, nodeIds.length) + 1;
    const transitTurns = Math.max(1, Math.ceil(totalNm * nodeHoursMul / effDistPerTurn));
    const bottleneck = edges.reduce((m,e)=>Math.min(m,global.SolomonHistorical?.effectiveRailCapacity?.(strategicState,e,ownerSide)??99999),99999);
    const batchCapacity = Math.max(0,Math.min(allFast ? 600 : hasFast ? 380 : 220,bottleneck));

    return {
      nodeIds, edges, totalNm, allRail, hasRail, allFast, hasFast, transitTurns, batchCapacity,
      pathSummary: nodeIds.map((id) => baseMap.get(id)?.short || id).join(' → ')
    };
  }

  function createLandConvoyRoute(strategicState, params) {
    if (!strategicState) return { ok: false, reason: 'この操作は現在実行できません。' };
    const playerSide = strategicState.playerSide || 'JP';
    const fromBase = (strategicState.bases || []).find((b) => b.id === params.fromBaseId);
    const toBase = (strategicState.bases || []).find((b) => b.id === params.toBaseId);
    if (!fromBase || !toBase || fromBase.id === toBase.id) return { ok: false, reason: '積出拠点と集約先拠点を異なる陸続きの拠点に指定してください。' };
    if (!isFriendly(fromBase.owner, playerSide) || !isFriendly(toBase.owner, playerSide)) return { ok: false, reason: '自軍・同盟軍の拠点間でのみ陸路輸送を設定できます。' };

    const pathInfo = findLandTransportPath(strategicState, fromBase.id, toBase.id, playerSide);
    if (!pathInfo) return { ok: false, reason: `${fromBase.short}から${toBase.short}まで支配下の陸路・鉄道網で接続されていません（海路は定期船団を使用してください）。` };

    const validRes = new Set((global.SolomonStrategicWorld?.RESOURCE_TYPES || []).map((r) => r.key));
    const resources = [...new Set((Array.isArray(params.resources) ? params.resources : []).filter((k) => validRes.has(k)))];
    if (!resources.length) resources.push('ironOre', 'iron', 'crudeOil');
    const reserveMin = Math.max(0, Math.min(2000, Math.round(Number(params.reserveMin) || 0)));
    const oneWay = Boolean(params.oneWay);

    if (!Array.isArray(strategicState.landConvoys)) strategicState.landConvoys = [];
    strategicState.landConvoys = strategicState.landConvoys.filter((lc) => !(lc.owner === playerSide && lc.fromBaseId === fromBase.id && lc.toBaseId === toBase.id));

    const route = {
      id: `landconvoy_${Date.now()}_${Math.floor(rngRandom() * 999)}`,
      name: `${fromBase.short}→${toBase.short} ${pathInfo.allRail ? '鉄道貨物便' : '陸路輸送便'}`,
      owner: playerSide, fromBaseId: fromBase.id, toBaseId: toBase.id, resources, reserveMin, oneWay,
      allRail: pathInfo.allRail, totalNm: pathInfo.totalNm, transitTurns: pathInfo.transitTurns, batchCapacity: pathInfo.batchCapacity,
      pathNodeIds: pathInfo.nodeIds, pathSummary: pathInfo.pathSummary, inTransitCargo: null, etaTurns: 0, active: true
    };
    strategicState.landConvoys.push(route);
    return { ok: true, route, pathInfo };
  }

  function removeLandConvoyRoute(strategicState, landConvoyId, actorSide = null) {
    if (!strategicState || !Array.isArray(strategicState.landConvoys)) return false;
    const actor = actorSide || strategicState.playerSide || 'JP';
    const before = strategicState.landConvoys.length;
    strategicState.landConvoys = strategicState.landConvoys.filter((lc) => !(lc.id === landConvoyId && lc.owner === actor));
    return strategicState.landConvoys.length < before;
  }

  function processLandConvoyRoutes(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || !Array.isArray(strategicState.landConvoys)) return;
    const playerSide = strategicState.playerSide || 'JP';
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));

    const remaining = [];
    strategicState.landConvoys.forEach((lc) => {
      const fromBase = baseMap.get(lc.fromBaseId), toBase = baseMap.get(lc.toBaseId);
      const routeUsable = fromBase && toBase && isFriendly(fromBase.owner, lc.owner) && isFriendly(toBase.owner, lc.owner)
        ? findLandTransportPath(strategicState, fromBase.id, toBase.id, lc.owner) : null;
      if (!lc.active || lc.suspended) {
        // 占領・分断で停止した航路は奪還・経路復旧で再開する（旧セーブの active=false も含む）。
        // 輸送中貨物は敵へ渡さず保持したまま再開後に配送する。
        if (routeUsable && (!lc.oneWay || lc.inTransitCargo)) {
          lc.active = true; lc.suspended = false;
          if (lc.owner === playerSide) logs.push(`【陸路輸送再開】${lc.name}は拠点・経路の回復により輸送を再開しました${lc.inTransitCargo ? '（保持していた輸送中貨物も配送します）' : ''}。`);
        } else { remaining.push(lc); return; }
      }
      if (!routeUsable) {
        lc.suspended = true;
        lc.backlog = 0;
        lc.backlogInfo = null;
        lc.hasPendingBacklog = false;
        if (lc.owner === playerSide) logs.push(`【陸路輸送停止】${lc.name}は拠点占領・経路分断のため一時停止しました（輸送中貨物は保持し、奪還・復旧後に再開します）。`);
        remaining.push(lc);
        return;
      }
      const pathCheck = routeUsable;
      lc.pathNodeIds = pathCheck.nodeIds;
      lc.pathSummary = pathCheck.pathSummary;
      lc.transitTurns = pathCheck.transitTurns;
      lc.batchCapacity = pathCheck.batchCapacity;

      const deliverToDest = (cargoMap) => {
        // 入り切らなかった分は送出元へ瞬間移動させず、輸送中貨物として保持する
        const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(toBase) : (toBase.maxStock || {});
        const delivered = [];
        const leftover = {};
        Object.entries(cargoMap || {}).forEach(([k, amt]) => {
          if (!Number.isFinite(amt) || amt <= 0) return;
          const room = Math.max(0, (global.SolomonLogistics?.capOf ? global.SolomonLogistics.capOf(maxS, k) : global.SolomonConstants.STOCK_CAP_FALLBACK) - (toBase[k] || 0));
          const add = Math.min(amt, room);
          if (add > 0) {
            toBase[k] = (toBase[k] || 0) + add;
            delivered.push(`${logi.getResourceLabel?.(k) || k}+${add}`);
          }
          const left = amt - add;
          if (left > 0) leftover[k] = left;
        });
        syncBaseFuelTotal(toBase);
        return { delivered, leftover };
      };

      if (lc.inTransitCargo) {
        // 輸送中は前ターンの繰越を報告対象に残さない。片道輸送の継続要否だけ
        // 別フラグへ移し、繰越量そのものはここで消す（到着後の積載判定で再計算）。
        if (lc.backlog > 0) lc.hasPendingBacklog = true;
        lc.backlog = 0;
        lc.backlogInfo = null;
        lc.etaTurns = Math.max(0, (lc.etaTurns || 1) - 1);
        if (lc.etaTurns <= 0) {
          const { delivered, leftover } = deliverToDest(lc.inTransitCargo);
          const hasLeftover = Object.keys(leftover).length > 0;
          lc.inTransitCargo = hasLeftover ? leftover : null;
          lc.etaTurns = hasLeftover ? 1 : 0;
          if (delivered.length && lc.owner === playerSide) {
            logs.push(`【${lc.allRail ? '鉄道輸送到着' : '陸路輸送到着'}】${fromBase.short}発の貨物便が${toBase.short}へ到着（${delivered.join('・')}）${hasLeftover ? '。到着先満杯のため一部は翌ターン再配達します' : ''}。`);
          } else if (hasLeftover && lc.owner === playerSide) {
            logs.push(`【陸路輸送待機】${toBase.short}が満杯のため貨物は輸送中に保持され、翌ターン再配達します。`);
          }
          if (hasLeftover) { remaining.push(lc); return; }
          if (lc.oneWay && !lc.hasPendingBacklog) return;
        } else {
          remaining.push(lc);
          return;
        }
      }

      // backlog は今回の積載判定で再計算する。前ターンの繰越が解消済みでも残らないよう先に消す
      lc.backlog = 0;
      lc.backlogInfo = null;
      lc.hasPendingBacklog = false;
      const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(toBase) : (toBase.maxStock || {});
      // 修理部品は修理需要だけの到着先へ目標在庫の2倍まで（海上定期輸送と同型）
      const roomOf = (k, loadedAmt = 0) => Math.min(
        Math.max(0, (global.SolomonLogistics?.capOf ? global.SolomonLogistics.capOf(maxS, k) : global.SolomonConstants.STOCK_CAP_FALLBACK) - (toBase[k] || 0) - loadedAmt),
        repairPartsCapRoom(toBase, k, loadedAmt, repairPartsTargetOf(k)));
      const resKeys = (lc.resources || []).filter((k) => {
        const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
        return avail >= 10 && roomOf(k) >= 10;
      });

      if (resKeys.length > 0) {
        const bottleneckEdge=(pathCheck.edges||[]).reduce((m,e)=>{const left=global.SolomonHistorical?.railRemainingCapacity?.(strategicState,e.railwayId,lc.owner)??99999;return !m||left<m.left?{edge:e,left}:m;},null);
        const bottleneck=bottleneckEdge?bottleneckEdge.left:99999;let remCap = Math.min(lc.batchCapacity || 450,bottleneck);const desiredCap=lc.batchCapacity||450;
        // 自動最適化: 容量を均等割りではなく到着先の不足量（上限までの空き）に比例配分し、満杯品目へ枠を浪費しない
        const deficits = resKeys.map((k) => Math.min(
          Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0)), roomOf(k)));
        const deficitTotal = deficits.reduce((a, v) => a + v, 0) || 1;
        const loaded = {};
        let totalLoaded = 0;

        resKeys.forEach((k, idx) => {
          if (remCap <= 0) return;
          const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
          const room = roomOf(k);
          const share = Math.max(20, Math.floor((lc.batchCapacity || 450) * deficits[idx] / deficitTotal));
          const take = Math.min(avail, room, share, remCap);
          if (take > 0) {
            fromBase[k] = Math.max(0, (fromBase[k] || 0) - take);
            loaded[k] = take;
            remCap -= take;
            totalLoaded += take;
          }
        });
        if (remCap > 0) {
          resKeys.slice().sort((x, y) => deficits[resKeys.indexOf(y)] - deficits[resKeys.indexOf(x)]).forEach((k) => {
            if (remCap <= 0) return;
            const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
            const room = roomOf(k, loaded[k] || 0);
            const take = Math.min(avail, room, remCap);
            if (take > 0) {
              fromBase[k] = Math.max(0, (fromBase[k] || 0) - take);
              loaded[k] = (loaded[k] || 0) + take;
              remCap -= take;
              totalLoaded += take;
            }
          });
        }
        syncBaseFuelTotal(fromBase);
        (pathCheck.edges||[]).forEach(e=>global.SolomonHistorical?.reserveRailCapacity?.(strategicState,e.railwayId,totalLoaded,lc.owner));
        const desiredLoad=Math.min(desiredCap,resKeys.reduce((a,k)=>a+Math.min(Math.max(0,(fromBase[k]||0)+ (loaded[k]||0) - (lc.reserveMin||0)),roomOf(k)+(loaded[k]||0)),0));lc.backlog=bottleneck<desiredCap?Math.max(0,desiredLoad-totalLoaded):0;
        // 即時ログは出さず、隘路区間と不足量を記録して兵站隘路報告へ集約する（通知過多防止）
        lc.backlogInfo = lc.backlog > 0 && bottleneckEdge ? { railwayId: bottleneckEdge.edge.railwayId,
          routeName: bottleneckEdge.edge.name || lc.name, shortfall: lc.backlog,
          capacity: global.SolomonHistorical?.effectiveRailCapacity?.(strategicState, bottleneckEdge.edge.railwayId, lc.owner) ?? null } : null;
        lc.hasPendingBacklog = lc.backlog > 0;

        if (totalLoaded > 0) {
          if (lc.transitTurns <= 1) {
            const { delivered, leftover } = deliverToDest(loaded);
            if (Object.keys(leftover).length) { lc.inTransitCargo = leftover; lc.etaTurns = 1; }
            if (delivered.length && lc.owner === playerSide) {
              logs.push(`【${lc.allRail ? '鉄道直通輸送' : '陸路輸送完了'}】${fromBase.short}→${toBase.short}へ物資を輸送完了（${delivered.join('・')}）${lc.inTransitCargo ? '。到着先満杯のため一部は翌ターン再配達します' : ''}。`);
            }
            if (lc.oneWay && !(lc.backlog>0) && !lc.inTransitCargo) return;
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

  // === 河川港宛先の定期輸送（2026-12-23 第2段階2c） ===
  // 解禁条件は両端とも港Lv1以上・canFleetDock（遡航区分）可で、
  // 拠点間グラフ経路が引けること。経路計画（planConvoyLeg）から
  // 出港waypoint（河川via）・並行水運辺の容量枠・通過率の辺列を取る。
  // 容量枠共有（案A）: 積載見込み量を自動配分より前に並行水運辺の
  // 容量枠へ予約し（reserveAutoConvoyRiverCapacity）、実積載は
  // 予約量を上限にする。長江水運495等の枠は下げない。
  const convoyPairKey = (a, b) => [a, b].sort().join('::');
  function planConvoyLeg(strategicState, fleet, fromBase, toBase) {
    const logi = getLogi();
    if (!fleet || !fromBase || !toBase) return { ok: false, reason: '船団または寄港地が見つかりません。' };
    for (const base of [fromBase, toBase]) {
      if (base.isPort === false || (base.portLv || 0) <= 0) {
        return { ok: false, reason: `${base.short}には港湾施設（港Lv1以上）がありません。` };
      }
      const dock = logi.canFleetDock ? logi.canFleetDock(fleet, base) : { ok: true };
      if (!dock.ok) return { ok: false, reason: dock.reason };
    }
    const riverLeg = Boolean(fromBase.riverPort || toBase.riverPort);
    const hasRiverine = (fleet.ships || []).some((sh) => !sh.sunk
      && global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.riverine);
    // 海洋港同士も航行waypointは直行のまま、封鎖減衰・護衛加算の辺列だけ
    // グラフ経路で取る（直結辺が無い便で封鎖が無効化されていた。2026-12-23監査）。
    // 河川艦艇を含む船団は海洋港同士でも沿岸経路が引けなければ不可。
    const byId = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
    const dist = new Map([[fromBase.id, 0]]), prev = new Map(), done = new Set();
    // 二分ヒープDijkstra（海洋便もグラフ化したため線形探索だと重い）
    const heap = [[0, fromBase.id]];
    const heapPush = (item) => {
      heap.push(item);
      for (let i = heap.length - 1; i > 0;) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= heap[i][0]) break;
        [heap[parent], heap[i]] = [heap[i], heap[parent]]; i = parent;
      }
    };
    const heapPop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    for (;;) {
      if (!heap.length) break;
      const [best, cur] = heapPop();
      if (done.has(cur) || best > (dist.get(cur) ?? Infinity)) continue;
      if (cur === toBase.id) break;
      done.add(cur);
      const curBase = byId.get(cur);
      (curBase?.routes || []).forEach((edge) => {
        const next = byId.get(edge.to);
        if (!next || (next.portLv || 0) <= 0) return;
        if (!riverLeg && edge.kind === 'river') return; // 海洋便の減衰辺列に河川辺を混ぜない
        // 河川便の中継拠点は友好必須（敵・中立の河川港を素通りしない）
        if (riverLeg && edge.to !== toBase.id && !isFriendlyBase(next, fleet.owner)) return;
        if (logi.canFleetUseRouteEdge && !logi.canFleetUseRouteEdge(fleet, edge)) return;
        const nm = edge.nm || Math.round(logi.calcNauticalMiles(curBase.lat, curBase.lon, next.lat, next.lon));
        const nd = best + nm;
        if (nd < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, nd);
          prev.set(edge.to, { fromId: cur, kind: edge.kind || 'sea', riverClass: edge.riverClass || null });
          heapPush([nd, edge.to]);
        }
      });
    }
    if (!dist.has(toBase.id)) {
      if (!riverLeg && !hasRiverine) {
        // グラフで結べない海洋港同士は従来どおり直行（減衰辺列なし）
        return { ok: true, riverLeg: false, pathNodeIds: [fromBase.id, toBase.id],
          edges: [{ fromId: fromBase.id, toId: toBase.id, kind: 'sea' }],
          nm: Math.round(logi.calcNauticalMiles(fromBase.lat, fromBase.lon, toBase.lat, toBase.lon)),
          waterRailwayIds: [] };
      }
      return { ok: false, reason: hasRiverine && !riverLeg
        ? `河川艦艇を含むため、${fromBase.short}から${toBase.short}への外洋航行はできません。沿岸の短距離航路で結べる寄港地を選ぶか、艦隊を分けてください。`
        : `${fromBase.short}から${toBase.short}へ、船団の遡航区分内で通れる航路がありません。中継する河川港が自軍・同盟の支配下にあるか確認し、小型の輸送船に替えるか艦隊を分けてください。` };
    }
    const pathNodeIds = [];
    for (let id = toBase.id; id; id = prev.get(id)?.fromId) pathNodeIds.unshift(id);
    const edges = [];
    for (let i = 1; i < pathNodeIds.length; i++) {
      const step = prev.get(pathNodeIds[i]);
      edges.push({ fromId: pathNodeIds[i - 1], toId: pathNodeIds[i], kind: step.kind, riverClass: step.riverClass });
    }
    // 河川辺に並行する水運陸路辺（容量枠を共有する辺）を集める。
    // 並行辺が無い河川辺（漢江・メコン上流等）は枠予約の対象外で、
    // 陸路自動配分との二重計上はその区間では起きない。
    const waterRailwayIds = [];
    edges.filter((e) => e.kind === 'river').forEach((e) => {
      const a = byId.get(e.fromId);
      const lr = (a?.landRoutes || []).find((x) => x.to === e.toId && /水運|連絡船/.test(x.name || '') && x.railwayId);
      if (lr && !waterRailwayIds.includes(lr.railwayId)) waterRailwayIds.push(lr.railwayId);
    });
    return { ok: true, riverLeg, pathNodeIds, edges,
      nm: riverLeg ? Math.round(dist.get(toBase.id))
        : Math.round(logi.calcNauticalMiles(fromBase.lat, fromBase.lon, toBase.lat, toBase.lon)),
      waterRailwayIds };
  }
  function convoyLegWaypoints(strategicState, leg, fromBase, toBase) {
    if (!leg?.riverLeg) {
      return global.SolomonSeaRoute?.buildSeaWaypoints([fromBase.lat, fromBase.lon], [toBase.lat, toBase.lon])
        || [[toBase.lat, toBase.lon]];
    }
    const byId = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
    const waypoints = [];
    let prevBase = fromBase;
    leg.edges.forEach((e) => {
      const node = byId.get(e.toId);
      if (!node) return;
      const routeEdge = (prevBase.routes || []).find((r) => r.to === e.toId);
      if (routeEdge?.kind === 'river') {
        (routeEdge.waypoints || []).forEach((p) => waypoints.push([p[0], p[1]]));
        waypoints.push([node.lat, node.lon]);
      } else {
        const sea = global.SolomonSeaRoute?.buildSeaWaypoints([prevBase.lat, prevBase.lon], [node.lat, node.lon]);
        (sea?.length ? sea : [[node.lat, node.lon]]).forEach((p) => waypoints.push([p[0], p[1]]));
      }
      prevBase = node;
    });
    return waypoints.length ? waypoints : [[toBase.lat, toBase.lon]];
  }
  // 出港waypoint。積出港近傍からは計画経路（河川via）をそのまま使い、
  // 航行中の再設定では現在位置からの計画経路へ寄せる。
  function convoyWaypointsTo(strategicState, fleet, fromBase, toBase, leg) {
    const logi = getLogi();
    if (leg?.riverLeg && logi.calcNauticalMiles(fleet.lat, fleet.lon, fromBase.lat, fromBase.lon) > 45
      && logi.planFleetRouteToBase) {
      const plan = logi.planFleetRouteToBase(strategicState, fleet, toBase);
      if (plan.ok && plan.waypoints?.length) return plan.waypoints;
    }
    return convoyLegWaypoints(strategicState, leg, fromBase, toBase);
  }
  // 積載計画（loadFrom と容量枠予約の見込み量で共有する）。
  // opts: limit（予約量上限）、extraStock（揚陸直後に増える在庫）、
  // cargoLoad（積載中として数える量の上書き）、used（使用済み容量の上書き）
  function convoyLoadPlan(strategicState, fleet, base, resKeys, destBase = null, opts = {}) {
    const logi = getLogi();
    const cap = logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(fleet) : { maxSupply: 400 };
    const used = opts.used ?? (logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0);
    // 天候第3段階: 荒天港では定期船団の積込量も港湾機能倍率で細る
    // （予約見込みと実積載で同じ計画を使うため二重に絞られない）
    const portMul = Math.max(0.1, Math.min(1,
      global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon)?.portMul ?? 1));
    const roomCap = Math.max(0, Math.min(Math.floor(Math.max(0, cap.maxSupply - used) * portMul * (logi.getBasePortTrait?.(base)?.throughputMul || 1)), opts.limit ?? Infinity));
    const destMax = destBase ? (logi.getBaseMaxStock ? logi.getBaseMaxStock(destBase) : (destBase.maxStock || {})) : {};
    const srcMax = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
    const cargoLoad = opts.cargoLoad ?? fleet.cargoLoad ?? {};
    const plans = (resKeys || []).map((k) => {
      // 修理部品は到着先が修理需要だけなら目標在庫の2倍までで頭打ちにし、
      // 積出側の備蓄下限も緩めて小さい工場在庫からでも積めるようにする。
      // 量が小さいため優先積載にし、弾薬・糧食の大量需要に押し出されない。
      const repairCap = destBase
        ? repairPartsCapRoom(destBase, k, cargoLoad[k] || 0, repairPartsTargetOf(k)) : Infinity;
      const priority = Number.isFinite(repairCap);
      let reserve = Math.min(250, Math.round((srcMax[k] || 0) * 0.12));
      if (priority) reserve = Math.min(reserve, repairPartsTargetOf(k) * 2);
      const avail = Math.max(0, (base[k] || 0) + (opts.extraStock?.[k] || 0) - reserve);
      const destRoom = destBase
        ? Math.max(0, (logi.capOf ? logi.capOf(destMax, k) : global.SolomonConstants.STOCK_CAP_FALLBACK) - (destBase[k] || 0) - (cargoLoad[k] || 0))
        : avail;
      return { k, avail, want: Math.min(avail, destRoom, repairCap), loaded: 0, priority };
    }).filter((pl) => pl.want > 0);
    const wantTotal = plans.reduce((a, pl) => a + pl.want, 0);
    return { plans, roomCap, wantTotal, amount: Math.min(roomCap, wantTotal) };
  }
  // 航路辺通過率の積（封鎖第2段階接続）。宛先到達率ではなく辺の積で
  // 減衰させる（補給源係数の二重計上回避）。並行水運陸路辺は河川辺と
  // 同じ艦隊圧を受けるため重ねて掛けない。
  // 辺通過率マップは到達率結果オブジェクトごとに1回だけ作る（軽量化2026-12-29。
  // 従来は船団の区間ごとに全辺約500件のMapを再構築していた。同端点の複数辺は
  // 従来どおり後勝ちで畳むため結果は不変）
  const convoyPassMapCache = new WeakMap();
  function convoyLegPass(strategicState, fleet, leg) {
    const hist = global.SolomonHistorical;
    if (!hist?.seaSupplyArrival || !leg?.edges?.length) return 1;
    const arrival = hist.seaSupplyArrival(strategicState, fleet.owner);
    if (!arrival?.edges?.length) return 1; // 交戦相手なしは満額
    let passCache = convoyPassMapCache.get(arrival);
    if (!passCache || passCache.edges !== arrival.edges) {
      passCache = { edges: arrival.edges,
        map: new Map(arrival.edges.map((e) => [convoyPairKey(e.from, e.to), e.pass])) };
      convoyPassMapCache.set(arrival, passCache);
    }
    const passByPair = passCache.map;
    let pass = 1;
    leg.edges.forEach((e) => {
      const p = passByPair.get(convoyPairKey(e.fromId, e.toId));
      if (Number.isFinite(p)) pass *= p;
    });
    return Math.max(0.05, Math.min(1, pass));
  }
  // そのターン積み込む河川航路の容量枠を、陸路輸送の後・鉄道自動配分の
  // 前に予約する（processStrategicTurn から呼ぶ）。明示設定した定期輸送が
  // 自動配分に枠を食われて残枠しか取れない事態を避けるための順序調整で、
  // 積載上限を枠の60%にする案は採らない。
  function reserveAutoConvoyRiverCapacity(strategicState) {
    const logi = getLogi(), hist = global.SolomonHistorical;
    if (!strategicState || !Array.isArray(strategicState.autoConvoys) || !hist?.reserveRailCapacity) return;
    const curTurn = strategicState.currentTurn || 1;
    strategicState.autoConvoys.forEach((ac) => {
      if (ac.riverReserve && ac.riverReserve.turn !== curTurn) delete ac.riverReserve;
      if ((!ac.active && !ac.suspended) || ac.riverReserve?.turn === curTurn) return;
      if ((ac.departedTurn ?? -1) >= curTurn) return;
      const fleet = (strategicState.fleets || []).find((f) => f.id === ac.fleetId
        && (f.ships || []).some((sh) => !sh.sunk));
      const fromBase = (strategicState.bases || []).find((b) => b.id === ac.fromBaseId);
      const toBase = (strategicState.bases || []).find((b) => b.id === ac.toBaseId);
      if (!fleet || !fromBase || !toBase) return;
      if (!isFriendlyBase(fromBase, fleet.owner) || !isFriendlyBase(toBase, fleet.owner)) return;
      const targetBase = ac.phase === 'return' ? fromBase : toBase;
      const originBase = ac.phase === 'return' ? toBase : fromBase;
      const distToTarget = logi.calcNauticalMiles(fleet.lat, fleet.lon, targetBase.lat, targetBase.lon);
      const distToOrigin = logi.calcNauticalMiles(fleet.lat, fleet.lon, originBase.lat, originBase.lon);
      const cargoTotal = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
      let loadBase = null, loadDest = null, resKeys = [], planOpts = {}, existingCargo = 0;
      const atOriginDock = distToOrigin <= 28 && fleet.dockedBaseId === originBase.id;
      if (distToTarget <= 28 && !atOriginDock) {
        if (ac.oneWay) return;
        // 揚陸先満杯で貨物が残る場合も復路の見込み量で仮予約＋輸出ロックを
        // 付ける（付けないと自動配分が先に枠と在庫を使う。2026-12-23監査）
        loadBase = targetBase; loadDest = originBase;
        resKeys = ac.phase === 'return' ? ac.outboundResources : ac.returnResources;
        const used = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : cargoTotal;
        planOpts = { extraStock: fleet.cargoLoad || {}, cargoLoad: {}, used: Math.max(0, used - cargoTotal) };
      } else if (distToOrigin <= 28) {
        loadBase = originBase; loadDest = targetBase;
        resKeys = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        if (cargoTotal > 0) existingCargo = cargoTotal; // 積載済み分も枠を数える（10以下も）
      } else return;
      const leg = planConvoyLeg(strategicState, fleet, loadBase, loadDest);
      if (!leg.ok || !leg.waterRailwayIds.length) return;
      const amount = existingCargo
        + (existingCargo > 10 ? 0
          : convoyLoadPlan(strategicState, fleet, loadBase, resKeys, loadDest, planOpts).amount);
      if (!(amount > 0)) return;
      const bottleneck = Math.min(...leg.waterRailwayIds.map((id) =>
        hist.railRemainingCapacity ? hist.railRemainingCapacity(strategicState, id, fleet.owner) : Infinity));
      const granted = Math.max(0, Math.min(amount, bottleneck));
      leg.waterRailwayIds.forEach((id) => hist.reserveRailCapacity(strategicState, id, granted, fleet.owner));
      ac.riverReserve = { turn: curTurn, amount: granted, fromBaseId: loadBase.id,
        resources: existingCargo > 10 ? [] : [...(resKeys || [])], railwayIds: [...leg.waterRailwayIds] };
      ac.pathNodeIds = [...leg.pathNodeIds];
    });
  }

  function createAutoConvoyRoute(strategicState, params) {
    if (!strategicState) return { ok: false, reason: 'この操作は現在実行できません。' };
    const playerSide = params.owner || strategicState.playerSide || 'JP';
    const fleet = (strategicState.fleets || []).find((f) => f.id === params.fleetId && f.owner === playerSide);
    if (!fleet) return { ok: false, reason: '割り当てる輸送船団が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: false, reason: '自動往復航路には輸送船団・油槽船団（TP）のみ割り当て可能です。' };

    const fromBase = (strategicState.bases || []).find((b) => b.id === params.fromBaseId);
    const toBase = (strategicState.bases || []).find((b) => b.id === params.toBaseId);
    if (!fromBase || !toBase || fromBase.id === toBase.id) return { ok: false, reason: '積出拠点と揚陸拠点を異なる港湾に指定してください。' };
    if (fromBase.isPort === false || (fromBase.portLv || 0) <= 0 || toBase.isPort === false || (toBase.portLv || 0) <= 0) {
      return { ok: false, reason: '自動輸送の両端には港湾施設（港Lv1以上）を持つ拠点を指定してください。' };
    }
    if (!isFriendlyBase(fromBase, playerSide) || !isFriendlyBase(toBase, playerSide)) {
      return { ok: false, reason: '自軍・同盟軍・使用権のある港湾拠点のみ指定できます。' };
    }
    // 河川港宛先は遡航区分内（canFleetDock）で経路が引ける船団のみ
    const leg = planConvoyLeg(strategicState, fleet, fromBase, toBase);
    if (!leg.ok) return { ok: false, reason: leg.reason };

    const validRes = new Set((getLogi().getAllResourceTypes?.() || []).map((t) => t.key));
    const normRes = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((k) => validRes.has(k)))];
    const outboundResources = normRes(params.outboundResources);
    if (!outboundResources.length) return { ok: false, reason: '輸送品目を1つ以上指定してください。' };
    if ((fleet.troopLoad || []).length || Object.keys(fleet.equipmentCargo?.aircraft || {}).length
      || Object.keys(fleet.equipmentCargo?.weapons || {}).length) {
      return { ok: false, reason: '部隊・輸送機材を搭載中の船団は自動航路へ入れません。先に揚陸してください。' };
    }
    if (!Array.isArray(strategicState.autoConvoys)) strategicState.autoConvoys = [];
    strategicState.autoConvoys.filter((ac) => ac.fleetId === fleet.id)
      .forEach((ac) => closeConvoyRoute(strategicState, ac));
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.fleetId !== fleet.id);

    const oneWay = Boolean(params.oneWay);
    const route = {
      id: `autoconvoy_${Date.now()}_${(strategicState.autoConvoySeq = (strategicState.autoConvoySeq || 1) + 1)}`,
      name: `${fromBase.short}${oneWay ? '→' : '⇔'}${toBase.short} ${oneWay ? '片道輸送便' : '定期船団'}`,
      owner: playerSide, fleetId: fleet.id, fromBaseId: fromBase.id, toBaseId: toBase.id,
      outboundResources,
      returnResources: oneWay ? [] : normRes(params.returnResources),
      oneWay, phase: 'outbound', departedTurn: -1, active: true,
      // 揚陸港で積載中の貨物は到着済みとして二重減衰させない（航路再作成対策）
      ...(fleet.dockedBaseId === toBase.id
        && Object.values(fleet.cargoLoad || {}).some((v) => (v || 0) > 0) ? { legPass: 1 } : {}),
      pathNodeIds: [...leg.pathNodeIds]
    };
    strategicState.autoConvoys.push(route);
    return { ok: true, route };
  }

  // 航路終了の共通処理: 配備予約・解除予約を必ず整理して孤児化を防ぐ
  function closeConvoyRoute(strategicState, route) {
    if (!route) return;
    (strategicState?.fleets || []).forEach((fl) => (fl.ships || []).forEach((sh) => {
      if (sh.pendingConvoyRouteId === route.id) delete sh.pendingConvoyRouteId;
      if (fl.id === route.fleetId && sh.pendingDetach) delete sh.pendingDetach;
    }));
    route.active = false; route.suspended = false;
  }

  function removeAutoConvoyRoute(strategicState, convoyId, actorSide = null) {
    if (!strategicState || !Array.isArray(strategicState.autoConvoys)) return false;
    const actor = actorSide || strategicState.playerSide || 'JP';
    const before = strategicState.autoConvoys.length;
    strategicState.autoConvoys.filter((c) => c.id === convoyId && c.owner === actor)
      .forEach((c) => closeConvoyRoute(strategicState, c));
    strategicState.autoConvoys = strategicState.autoConvoys.filter((c) => !(c.id === convoyId && c.owner === actor));
    return strategicState.autoConvoys.length < before;
  }

  function processAutoConvoyRoutes(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || !Array.isArray(strategicState.autoConvoys)) return;
    const playerSide = strategicState.playerSide || 'JP', curTurn = strategicState.currentTurn || 1;

    strategicState.autoConvoys.forEach((ac) => {
      if (!ac.active && !ac.suspended) return;
      const fleet = (strategicState.fleets || []).find((f) => f.id === ac.fleetId && (f.ships || []).some((sh) => !sh.sunk));
      const fromBase = (strategicState.bases || []).find((b) => b.id === ac.fromBaseId);
      const toBase = (strategicState.bases || []).find((b) => b.id === ac.toBaseId);
      if (!fleet || !fromBase || !toBase) { closeConvoyRoute(strategicState, ac); return; }
      // 端点が内陸化した航路は運航しない（旧セーブ・拠点分割の防御的再検証）。
      // 河川港端点は遡航区分と経路の再検証（下の planConvoyLeg）で判定する。
      if (fromBase.isPort === false || toBase.isPort === false || (fromBase.portLv || 0) <= 0 || (toBase.portLv || 0) <= 0) { ac.suspended = true; return; }

      if (!isFriendlyBase(fromBase, fleet.owner) || !isFriendlyBase(toBase, fleet.owner)) {
        // 寄港地占領では航路を消さず一時停止し、奪還後に再開する（貨物は艦隊に保持）。
        // 味方港に停泊中なら合流・解除予約だけは処理する。
        if (!ac.suspended && fleet.owner === playerSide) logs.push(`【自動航路停止】${ac.name}の寄港地が敵手に落ちたため一時停止しました（奪還後に再開します）。`);
        ac.suspended = true; ac.suspendReason = '寄港地喪失';
        const dockBase = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId);
        if (dockBase && isFriendly(dockBase.owner, fleet.owner)) {
          joinPendingConvoyShips(strategicState, ac, dockBase.id, logs);
          detachPendingConvoyShips(strategicState, ac, dockBase.id, logs);
          if (!(fleet.ships || []).some((sh) => !sh.sunk && isTransportShip(sh))) closeConvoyRoute(strategicState, ac);
        }
        return;
      }
      // 配備予約・解除予約は船団が港にいる間に処理する（合流で輸送量が増える）
      if (fleet.dockedBaseId) {
        joinPendingConvoyShips(strategicState, ac, fleet.dockedBaseId, logs);
        detachPendingConvoyShips(strategicState, ac, fleet.dockedBaseId, logs);
      }
      if (!(fleet.ships || []).some((sh) => !sh.sunk && isTransportShip(sh))) { closeConvoyRoute(strategicState, ac); return; }
      // 遡航区分・経路の防御的再検証（旧セーブの河川港端点・編成変更）。
      // 満たさない航路は消さず一時停止し、編成を直せば再開する。
      const routeLeg = planConvoyLeg(strategicState, fleet, fromBase, toBase);
      if (!routeLeg.ok) {
        if (!ac.suspended && fleet.owner === playerSide) logs.push(`【自動航路停止】${ac.name}は運航できません（${routeLeg.reason}）。船団の編成を直すと再開します。`);
        ac.suspended = true; ac.suspendReason = routeLeg.reason;
        return;
      }
      ac.pathNodeIds = [...routeLeg.pathNodeIds];
      if (ac.suspended) {
        ac.suspended = false; ac.active = true; delete ac.suspendReason;
        if (fleet.owner === playerSide) logs.push(`【自動航路再開】${ac.name}は運航条件の回復により運航を再開しました。`);
      }
      let cap = logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(fleet) : { maxSupply: 400 };
      const refreshCap = () => { cap = logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(fleet) : { maxSupply: 400 }; };
      if (!fleet.cargoLoad) fleet.cargoLoad = {};

      // 揚陸。到達量は航路辺通過率の積（legPass）で減衰し、減衰分は
      // 輸送中損失として消える。満杯で残った分へは二重に掛けない
      // （呼び出し側で legPass を1へ戻す）。
      const unloadAt = (base, pass = 1) => {
        const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
        const unloadedList = [], lostList = [];
        // 着港側も荒天で荷下ろしが細る（残りは停泊して翌ターン再揚陸）
        const portMulU = Math.max(0.1, Math.min(1,
          global.SolomonWeather?.getWeatherAt?.(base.lat, base.lon)?.portMul ?? 1));
        const totalCargo = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        // 港湾・補給の個性: 荷役能力の高い港は荒天でも揚陸が細りにくい
        let unloadBudget = Math.max(10, Math.floor(totalCargo * portMulU * (logi.getBasePortTrait?.(base)?.throughputMul || 1)));
        Object.keys(fleet.cargoLoad).forEach((k) => {
          const amt = fleet.cargoLoad[k] || 0;
          if (amt <= 0) return;
          const arrived = pass >= 1 ? amt : Math.floor(amt * pass);
          const lost = amt - arrived;
          if (lost > 0) lostList.push(`${logi.getResourceLabel?.(k) || k}${lost}`);
          fleet.cargoLoad[k] = arrived;
          const drop = Math.min(arrived, unloadBudget, Math.max(0, (logi.capOf ? logi.capOf(maxS, k) : global.SolomonConstants.STOCK_CAP_FALLBACK) - (base[k] || 0)));
          if (drop > 0) {
            unloadBudget -= drop;
            fleet.cargoLoad[k] -= drop;
            base[k] = (base[k] || 0) + drop;
            unloadedList.push(`${logi.getResourceLabel?.(k) || k}+${drop}`);
          }
        });
        syncBaseFuelTotal(base);
        return { unloadedList, lostList };
      };

      const loadFrom = (base, resKeys, destBase = null, limit = Infinity) => {
        let used = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0;
        if (!resKeys?.length) return [];
        // 自動最適化: 到着先の不足量（上限までの空き−積載中）に比例して積み分け、
        // 積出拠点の備蓄下限（上限の12%・最大250）は残して積出側を空にしない。
        // 河川航路では並行水運辺の容量枠予約量が積載上限になる。
        const { plans, roomCap, wantTotal } = convoyLoadPlan(strategicState, fleet, base, resKeys, destBase, { limit, used });
        if (roomCap <= 0 || !plans.length) return [];
        const loadedList = [];
        let loadedTotal = 0;
        const loadOne = (pl, lim) => {
          const take = Math.min(pl.want - (pl.loaded || 0), lim,
            Math.max(0, cap.maxSupply - used), Math.max(0, roomCap - loadedTotal));
          if (take > 0) {
            base[pl.k] = Math.max(0, (base[pl.k] || 0) - take);
            fleet.cargoLoad[pl.k] = (fleet.cargoLoad[pl.k] || 0) + take;
            pl.loaded = (pl.loaded || 0) + take;
            used += take;
            loadedTotal += take;
          }
          return take;
        };
        // 修理部品（少量・優先）を先に積み、残りは不足量比例→不足量順で埋める
        const ordered = plans.slice().sort((x, y) => (y.priority ? 1 : 0) - (x.priority ? 1 : 0));
        ordered.forEach((pl) => loadOne(pl, Math.max(20, Math.floor(roomCap * pl.want / (wantTotal || 1)))));
        plans.slice().sort((x, y) => ((y.priority ? 1 : 0) - (x.priority ? 1 : 0)) || (y.want - x.want))
          .forEach((pl) => loadOne(pl, Infinity));
        plans.forEach((pl) => { if (pl.loaded > 0) loadedList.push(`${logi.getResourceLabel?.(pl.k) || pl.k}${pl.loaded}`); });
        syncBaseFuelTotal(base);
        return loadedList;
      };

      // 河川航路の積載上限。自動配分前の予約があればその量、無ければ
      // （単独呼び出し・旧セーブ）残枠を上限にしてその場で予約する。
      const riverLoadLimit = (loadBase, loadDest, resKeys) => {
        const leg = planConvoyLeg(strategicState, fleet, loadBase, loadDest);
        if (!leg.ok) return { leg, limit: 0 };
        if (!leg.waterRailwayIds.length) return { leg, limit: Infinity };
        const existing = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        if (ac.riverReserve?.turn === curTurn && ac.riverReserve.fromBaseId === loadBase.id) {
          return { leg, limit: Math.max(0, (ac.riverReserve.amount || 0) - existing) };
        }
        const hist = global.SolomonHistorical;
        const planned = existing + convoyLoadPlan(strategicState, fleet, loadBase, resKeys, loadDest).amount;
        const bottleneck = Math.min(...leg.waterRailwayIds.map((id) =>
          hist?.railRemainingCapacity ? hist.railRemainingCapacity(strategicState, id, fleet.owner) : Infinity));
        const granted = Math.max(0, Math.min(planned, bottleneck));
        leg.waterRailwayIds.forEach((id) => hist?.reserveRailCapacity?.(strategicState, id, granted, fleet.owner));
        ac.riverReserve = { turn: curTurn, amount: granted, fromBaseId: loadBase.id,
          resources: [...(resKeys || [])], railwayIds: [...leg.waterRailwayIds] };
        return { leg, limit: Math.max(0, granted - existing) };
      };
      // 出港の共通処理: 経路・通過率を記録してwaypointを引く
      const departTo = (loadBase, destBase, leg) => {
        ac.pathNodeIds = [...leg.pathNodeIds];
        ac.legPass = convoyLegPass(strategicState, fleet, leg);
        fleet.dockedBaseId = null;
        fleet.waypoints = convoyWaypointsTo(strategicState, fleet, loadBase, destBase, leg);
      };

      const targetBase = ac.phase === 'return' ? fromBase : toBase;
      const originBase = ac.phase === 'return' ? toBase : fromBase;
      const distToTarget = logi.calcNauticalMiles(fleet.lat, fleet.lon, targetBase.lat, targetBase.lon);
      const distToOrigin = logi.calcNauticalMiles(fleet.lat, fleet.lon, originBase.lat, originBase.lon);

      if ((ac.departedTurn ?? -1) < curTurn && distToTarget <= 28
        && !(distToOrigin <= 28 && fleet.dockedBaseId === originBase.id)) {
        fleet.lat = targetBase.lat; fleet.lon = targetBase.lon; fleet.waypoints = [];
        // 出港時に記録した通過率が無い貨物（旧セーブ・航路新設時の積載）は
        // 到着時点の航路辺通過率で減衰させる
        const arrivalPass = Number.isFinite(ac.legPass) ? ac.legPass
          : convoyLegPass(strategicState, fleet, planConvoyLeg(strategicState, fleet, originBase, targetBase));
        const { unloadedList: unloaded, lostList } = unloadAt(targetBase, arrivalPass);
        ac.legPass = 1; // 満杯で残った分へ翌ターン二重に掛けない
        if (unloaded.length && fleet.owner === playerSide) {
          logs.push(`【${ac.oneWay ? '片道輸送揚陸' : '定期船団揚陸'}】${fleet.short}が${targetBase.short}へ到着し物資（${unloaded.join('・')}）を揚陸しました。`);
        }
        if (lostList.length && fleet.owner === playerSide) {
          logs.push(`【定期船団損失】${fleet.short}の積荷（${lostList.join('・')}）は封鎖・襲撃・荒天のため${targetBase.short}へ到着しませんでした。`);
        }
        // 揚陸先が満杯で貨物が残る場合は持ち戻さず停泊して翌ターン再揚陸する
        const leftover = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        if (leftover > 0) {
          fleet.dockedBaseId = targetBase.id;
          ac.departedTurn = curTurn;
          return;
        }
        if (ac.oneWay) {
          closeConvoyRoute(strategicState, ac);
          fleet.dockedBaseId = targetBase.id;
          if (fleet.owner === playerSide) logs.push(`【片道輸送完了】${fleet.short}は${targetBase.short}へ入港し任務を完了しました。`);
          return;
        }
        joinPendingConvoyShips(strategicState, ac, targetBase.id, logs);
        detachPendingConvoyShips(strategicState, ac, targetBase.id, logs);
        // 全艦解除等で船団が消えた／輸送船が居なくなったら積載せず航路を終える
        if (!(strategicState.fleets || []).includes(fleet)
          || !(fleet.ships || []).some((sh) => !sh.sunk && isTransportShip(sh))) {
          closeConvoyRoute(strategicState, ac);
          return;
        }
        refreshCap(); // 合流・解除後の容量で積む（古い容量での過積載防止）
        ac.phase = ac.phase === 'return' ? 'outbound' : 'return';
        ac.departedTurn = curTurn;
        const nextDest = ac.phase === 'return' ? fromBase : toBase;
        const nextResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        const { leg: nextLeg, limit: nextLimit } = riverLoadLimit(targetBase, nextDest, nextResources);
        const nextLoaded = loadFrom(targetBase, nextResources, nextDest, nextLimit);
        if (nextLoaded.length && fleet.owner === playerSide) {
          logs.push(`【定期船団積込】${fleet.short}が${targetBase.short}にて復路物資（${nextLoaded.join('・')}）を積載し${nextDest.short}へ出港。`);
        }
        // 積む物資があるはずの航路で空船のまま出港しない（復路物資なしの回航のみ例外）
        if (!nextLoaded.length && nextResources?.length) {
          if (nextLimit <= 0 && fleet.owner === playerSide) {
            logs.push(`【定期船団待機】${fleet.short}は${targetBase.short}で河川水運の容量が空くのを待っています。`);
          }
          fleet.dockedBaseId = targetBase.id;
          fleet.waypoints = [];
          return;
        }
        departTo(targetBase, nextDest, nextLeg);
        return;
      }

      if (distToOrigin <= 28 && (ac.departedTurn ?? -1) < curTurn) {
        fleet.waypoints = []; // 積出港にいる場合は旧waypointで空船出港しない
        const legResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        const originLeg = planConvoyLeg(strategicState, fleet, originBase, targetBase);
        if ((logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0) <= 10) {
          const { limit: originLimit } = riverLoadLimit(originBase, targetBase, legResources);
          const loaded = loadFrom(originBase, legResources, targetBase, originLimit);
          if (loaded.length && fleet.owner === playerSide) {
            logs.push(`【${ac.oneWay ? '片道輸送積込' : '定期船団積込'}】${fleet.short}が${originBase.short}にて物資（${loaded.join('・')}）を積載し${targetBase.short}へ出港。`);
          }
          // 空船出港しない: 積出拠点に物資が貯まるまで停泊して待つ
          if (!loaded.length && legResources?.length
            && (logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0) <= 10) {
            if (originLimit <= 0 && fleet.owner === playerSide) {
              logs.push(`【定期船団待機】${fleet.short}は${originBase.short}で河川水運の容量が空くのを待っています。`);
            }
            fleet.dockedBaseId = originBase.id;
            ac.departedTurn = curTurn;
            return;
          }
        } else if (originLeg.waterRailwayIds.length) {
          // 積載済みで出港する便（旧セーブ等）も並行水運辺の枠を数え、
          // 枠が積載量に足りなければ出港を待つ（枠超過出港の防止）
          const cargoTotal = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
          if (ac.riverReserve?.turn !== curTurn || ac.riverReserve.fromBaseId !== originBase.id) {
            const hist = global.SolomonHistorical;
            const bottleneck = Math.min(...originLeg.waterRailwayIds.map((id) =>
              hist?.railRemainingCapacity ? hist.railRemainingCapacity(strategicState, id, fleet.owner) : Infinity));
            const granted = Math.max(0, Math.min(cargoTotal, bottleneck));
            originLeg.waterRailwayIds.forEach((id) => hist?.reserveRailCapacity?.(strategicState, id, granted, fleet.owner));
            ac.riverReserve = { turn: curTurn, amount: granted, fromBaseId: originBase.id,
              resources: [], railwayIds: [...originLeg.waterRailwayIds] };
          }
          if ((ac.riverReserve.amount || 0) < cargoTotal) {
            if (fleet.owner === playerSide) {
              logs.push(`【定期船団待機】${fleet.short}は${originBase.short}で河川水運の容量が空くのを待っています。`);
            }
            fleet.dockedBaseId = originBase.id;
            ac.departedTurn = curTurn;
            return;
          }
        }
        ac.departedTurn = curTurn;
        departTo(originBase, targetBase, originLeg);
        return;
      }

      if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) {
        // 空船で積出港にも揚陸港にもいない場合は、揚陸港ではなく積出港へ向かう
        const cargoTotal = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        const legResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        const dest = (cargoTotal <= 10 && legResources?.length) ? originBase : targetBase;
        const destLeg = planConvoyLeg(strategicState, fleet, dest === originBase ? targetBase : originBase, dest);
        fleet.dockedBaseId = null;
        fleet.waypoints = convoyWaypointsTo(strategicState, fleet,
          dest === originBase ? targetBase : originBase, dest, destLeg.ok ? destLeg : routeLeg);
      }
    });
    strategicState.autoConvoys.filter((ac) => !ac.active && !ac.suspended)
      .forEach((ac) => closeConvoyRoute(strategicState, ac));
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.active || ac.suspended);
  }


  // === 建造輸送船の配備（定期輸送・都度輸送） ===
  // 輸送船は竣工後、港で待機する単艦船団として就役する。ここから既存の
  // 定期航路船団へ増強配備したり、都度輸送（片道）・新規定期航路へ配備したり、
  // 配備を解除して待機へ戻したりできる。船団が不在の港で配備した場合は
  // 「配備予約」となり、船団がその港へ入港したときに合流する。
  const TRANSPORT_SHIP_ROLES = global.SolomonConstants.TRANSPORT_SHIP_ROLES; // 正本: game/constants.js
  const ESCORT_SHIP_ROLES = ['DD', 'DE', 'PB'];
  const shipRoleOf = (sh) => global.SolomonShips?.SHIP_CLASSES?.[sh?.classKey]?.role || 'DD';
  const isTransportShip = (sh) => TRANSPORT_SHIP_ROLES.includes(shipRoleOf(sh));
  // APD（高速輸送艦）は輸送船として数え護衛には数えない（二重計上防止）。
  // 防空基幹船・特設巡洋艦など護衛能力付き補助艦は護衛として数える。
  const isEscortShip = (sh) => ESCORT_SHIP_ROLES.includes(shipRoleOf(sh))
    || Boolean(global.SolomonShips?.SHIP_CLASSES?.[sh?.classKey]?.isConvoyEscortCapable);

  function inferFleetTypeLocal(ships) {
    const roles = (ships || []).filter((sh) => !sh.sunk).map(shipRoleOf);
    if (!roles.length) return 'TP';
    if (roles.every((r) => r === 'SS')) return 'SS';
    if (roles.some((r) => global.SolomonConstants.CARRIER_ROLES.includes(r))) return 'CV';
    if (roles.every((r) => TRANSPORT_SHIP_ROLES.includes(r))) return 'TP';
    for (const r of ['BB', 'CA', 'CL', 'DD']) if (roles.includes(r)) return r;
    return 'TP';
  }

  function convoyAssignmentInfo(strategicState, fleet) {
    const logi = getLogi();
    const alive = (fleet?.ships || []).filter((sh) => !sh.sunk);
    const cap = logi.getFleetCargoCapacity ? logi.getFleetCargoCapacity(fleet) : { maxSupply: 0, maxTroops: 0 };
    const moveSpec = logi.getFleetMovementSpec ? logi.getFleetMovementSpec(fleet) : null;
    const rawKt = moveSpec?.speedKt || (alive.length
      ? Math.min(...alive.map((sh) => global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.cruiseKt || 12)) : 0);
    // 船団実効速度: 編隊維持・ジグザグで最遅艦巡航の約85%
    const cruiseKt = Math.round(rawKt * 0.85 * 10) / 10;
    const escortCount = alive.filter(isEscortShip).length;
    const transportCount = alive.filter((sh) => isTransportShip(sh) && !isEscortShip(sh)).length;
    const escortPer10 = transportCount ? escortCount / transportCount * 10 : escortCount * 10;
    const riskLabel = escortCount === 0 ? '高（護衛なし）'
      : escortPer10 < 1 ? '中高（護衛比率低）'
      : escortPer10 <= 2 ? '中（護衛比率中）' : '低（護衛比率高）';
    return {
      shipCount: alive.length, transportCount, escortCount,
      cargoCapacity: cap.maxSupply || 0, troopCapacity: cap.maxTroops || 0, cruiseKt, riskLabel
    };
  }

  function listUnassignedConvoyShips(strategicState, side, wantEscort = false) {
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const out = [];
    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side || !f.dockedBaseId || routeFleetIds.has(f.id)
        || f.aiInvasionTargetId || f.aiRiverBlockade) return;
      const base = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
      // 河川港で待機中の艦も出す（宛先ごとの遡航判定は配備時に行う）
      if (!base || !isFriendly(base.owner, side) || base.isPort === false || (base.portLv || 0) <= 0) return;
      (f.ships || []).filter((sh) => !sh.sunk && !sh.repairJob && !sh.refitJob
        && (wantEscort ? isEscortShip(sh) : (isTransportShip(sh) && !isEscortShip(sh)))).forEach((sh) => {
        out.push({ fleetId: f.id, fleetShort: f.short, shipName: sh.name, classKey: sh.classKey,
          role: shipRoleOf(sh), baseId: f.dockedBaseId, pendingRouteId: sh.pendingConvoyRouteId || null });
      });
    });
    return out;
  }
  function listUnassignedTransportShips(strategicState, side) {
    return listUnassignedConvoyShips(strategicState, side, false);
  }
  function listUnassignedEscortShips(strategicState, side) {
    return listUnassignedConvoyShips(strategicState, side, true);
  }

  // 艦を艦隊間で移す共通処理。燃料は隻数比で按分し、空になった艦隊は除去する。
  function moveShipBetweenFleets(strategicState, ship, source, target) {
    const aliveBefore = (source.ships || []).filter((sh) => !sh.sunk).length || 1;
    const share = 1 / aliveBefore;
    const fuelShare = Math.round((source.maxFuel || 0) * share);
    source.maxFuel = Math.max(0, (source.maxFuel || 0) - fuelShare);
    const fuelMove = Math.min(fuelShare, Math.round((source.fuel || 0) * share));
    source.fuel = Math.max(0, (source.fuel || 0) - fuelMove);
    target.maxFuel = (target.maxFuel || 0) + fuelShare;
    target.fuel = Math.min(target.maxFuel, (target.fuel || 0) + fuelMove);
    source.ships = (source.ships || []).filter((sh) => sh !== ship);
    target.ships = [...(target.ships || []), ship];
    delete ship.pendingConvoyRouteId;
    delete ship.pendingDetach;
    source.type = inferFleetTypeLocal(source.ships);
    if (!(source.ships || []).some((sh) => !sh.sunk)) {
      const cargoLeft = Object.values(source.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
      if (!cargoLeft && !(source.troopLoad || []).length) {
        strategicState.fleets = (strategicState.fleets || []).filter((f) => f.id !== source.id);
        (strategicState.autoConvoys || []).forEach((ac) => { if (ac.fleetId === source.id) { ac.active = false; ac.suspended = false; } });
      }
    }
  }

  function detachShipToWaiting(strategicState, ship, source, base) {
    const logi = getLogi();
    const waiting = logi.cloneFleetDef ? logi.cloneFleetDef({
      id: `waiting_${Date.now()}_${(strategicState.autoConvoySeq = (strategicState.autoConvoySeq || 1) + 1)}`,
      name: `${ship.name}隊（港待機）`, short: ship.name, owner: source.owner,
      type: isTransportShip(ship) ? 'TP' : 'DD', formation: 'double_column',
      lat: base.lat, lon: base.lon, strategicZoneId: base.zoneId || source.strategicZoneId,
      dockedBaseId: base.id, speedMode: 'cruise', radioSilence: true,
      fuel: 0, maxFuel: 0, baseFuelPerHour: 8, maxFuelMultiplier: 1.8, ships: []
    }, source.maxShips || 20) : null;
    if (!waiting) return null;
    strategicState.fleets.push(waiting);
    moveShipBetweenFleets(strategicState, ship, source, waiting);
    waiting.type = isTransportShip(ship) ? 'TP' : inferFleetTypeLocal(waiting.ships);
    return waiting;
  }

  function detachCapacityOk(strategicState, fleet, ship) {
    const logi = getLogi();
    if (!logi.getFleetCargoCapacity) return true;
    const rest = { ...fleet, ships: (fleet.ships || []).filter((sh) => sh !== ship) };
    const cap = logi.getFleetCargoCapacity(rest);
    const cargo = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0;
    const troops = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
    return cargo <= (cap.maxSupply || 0) && troops <= (cap.maxTroops || 0);
  }

  function findShipInFleet(strategicState, fleetId, shipName) {
    const fleet = (strategicState.fleets || []).find((f) => f.id === fleetId);
    const ship = fleet?.ships?.find((sh) => !sh.sunk && sh.name === shipName) || null;
    return { fleet: fleet || null, ship };
  }

  // 既存の定期・都度航路船団へ輸送船（護衛艦も可）を配備する。
  // 船団が同じ港にいれば即時合流、不在なら配備予約（入港時に合流）。
  function assignShipToConvoyRoute(strategicState, params) {
    const { fleet: source, ship } = findShipInFleet(strategicState, params.fleetId, params.shipName);
    if (!source || !ship) return { ok: false, reason: '配備する輸送船が見つかりません。' };
    if (params.actorSide && source.owner !== params.actorSide) return { ok: false, reason: '同盟国の輸送船の配備は同盟国が担当します。' };
    if (!isTransportShip(ship) && !isEscortShip(ship)) return { ok: false, reason: '輸送船・油槽船・揚陸艦・護衛艦のみ船団へ配備できます。' };
    if (!source.dockedBaseId) return { ok: false, reason: '入港中の輸送船のみ配備できます（洋上では配備変更できません）。' };
    if (ship.repairJob || ship.refitJob) return { ok: false, reason: '修理・改装中の艦は配備できません。' };
    if ((strategicState.autoConvoys || []).some((ac) => ac.fleetId === source.id && (ac.active || ac.suspended))) {
      return { ok: false, reason: '配備元が別の航路船団です。先に配備を解除してください。' };
    }
    const dockBase = (strategicState.bases || []).find((b) => b.id === source.dockedBaseId);
    if (!dockBase || !isFriendly(dockBase.owner, source.owner) || dockBase.isPort === false || (dockBase.portLv || 0) <= 0) {
      return { ok: false, reason: '味方の港（河川港含む）で待機中の艦のみ配備できます。' };
    }
    const route = (strategicState.autoConvoys || []).find((ac) => ac.id === params.routeId && (ac.active || ac.suspended));
    if (!route) return { ok: false, reason: '配備先の航路が見つかりません。' };
    if (route.owner !== source.owner) return { ok: false, reason: '他陣営の航路へは配備できません。' };
    const routeEnds = [route.fromBaseId, route.toBaseId].map((id) => (strategicState.bases || []).find((b) => b.id === id));
    if (routeEnds.some((b) => !b || b.isPort === false || (b.portLv || 0) <= 0)) {
      return { ok: false, reason: '寄港地が内陸化したため運航できない航路です。航路を閉鎖して新規航路を作ってください。' };
    }
    if (route.fleetId === source.id) return { ok: false, reason: 'すでにその航路の船団に配備されています。' };
    const target = (strategicState.fleets || []).find((f) => f.id === route.fleetId);
    if (!target) return { ok: false, reason: '配備先船団が見つかりません。' };
    // 合流後の編成で河川港の遡航区分を超えないか確認する
    const combined = { ...target, ships: [...(target.ships || []), ship] };
    const legCheck = planConvoyLeg(strategicState, combined, routeEnds[0], routeEnds[1]);
    if (!legCheck.ok) return { ok: false, reason: `この艦を加えると航路を運航できません（${legCheck.reason}）。` };
    const maxShips = target.maxShips || 20;
    if ((target.ships || []).filter((sh) => !sh.sunk).length >= maxShips) {
      return { ok: false, reason: `配備先船団の編成上限（${maxShips}隻）に達しています。` };
    }
    if (!detachCapacityOk(strategicState, source, ship)) {
      return { ok: false, reason: '積載中の物資・部隊が残りの輸送容量を超えるため、揚陸してから配備してください。' };
    }
    if (target.dockedBaseId && target.dockedBaseId === source.dockedBaseId) {
      moveShipBetweenFleets(strategicState, ship, source, target);
      target.type = 'TP';
      return { ok: true, joined: true, shipName: ship.name, routeName: route.name,
        info: convoyAssignmentInfo(strategicState, target) };
    }
    if (source.dockedBaseId !== route.fromBaseId && source.dockedBaseId !== route.toBaseId) {
      const b1 = (strategicState.bases || []).find((b) => b.id === route.fromBaseId);
      const b2 = (strategicState.bases || []).find((b) => b.id === route.toBaseId);
      return { ok: false, reason: `現在${dockBase.short}で待機中です。船団の寄港地（${b1?.short || route.fromBaseId}／${b2?.short || route.toBaseId}）で待機していないため合流できません。寄港地へ回航するか、都度輸送・新規定期航路で送ってください（新規航路は待機港が積出港になります）。` };
    }
    ship.pendingConvoyRouteId = route.id;
    delete ship.pendingDetach;
    return { ok: true, joined: false, reserved: true, shipName: ship.name, routeName: route.name,
      info: convoyAssignmentInfo(strategicState, target) };
  }

  // 配備解除: 入港中なら即時に港待機へ、洋上なら入港時解除の予約。
  // 配備予約中の船は予約取消になる。
  function detachShipFromConvoy(strategicState, params) {
    const { fleet: source, ship } = findShipInFleet(strategicState, params.fleetId, params.shipName);
    if (!source || !ship) return { ok: false, reason: '解除する輸送船が見つかりません。' };
    if (params.actorSide && source.owner !== params.actorSide) return { ok: false, reason: '同盟国の輸送船の配備解除は同盟国が担当します。' };
    if (ship.pendingConvoyRouteId) {
      delete ship.pendingConvoyRouteId;
      return { ok: true, cancelledReservation: true, shipName: ship.name };
    }
    if (ship.pendingDetach) {
      delete ship.pendingDetach;
      return { ok: true, cancelledDetach: true, shipName: ship.name };
    }
    const route = (strategicState.autoConvoys || []).find((ac) => ac.fleetId === source.id && (ac.active || ac.suspended));
    if (!route) return { ok: false, reason: 'この船は定期・都度航路に配備されていません。' };
    if (!source.dockedBaseId) {
      ship.pendingDetach = true;
      return { ok: true, reserved: true, shipName: ship.name, routeName: route.name };
    }
    if (!detachCapacityOk(strategicState, source, ship)) {
      return { ok: false, reason: '積載中の物資・部隊が残りの輸送容量を超えるため、揚陸してから解除してください。' };
    }
    const base = (strategicState.bases || []).find((b) => b.id === source.dockedBaseId);
    if (!base) return { ok: false, reason: '入港先の港が見つかりません。' };
    const waiting = detachShipToWaiting(strategicState, ship, source, base);
    if (!waiting) return { ok: false, reason: '待機船団を作成できませんでした。' };
    return { ok: true, detached: true, shipName: ship.name, routeName: route.name, waitingFleetId: waiting.id };
  }

  // 輸送船1隻で都度輸送（片道）または新規定期航路を開始する。
  function createConvoyRouteForShip(strategicState, params) {
    const { fleet: source, ship } = findShipInFleet(strategicState, params.fleetId, params.shipName);
    if (!source || !ship) return { ok: false, reason: '配備する輸送船が見つかりません。' };
    if (params.actorSide && source.owner !== params.actorSide) return { ok: false, reason: '同盟国の輸送船の航路配備は同盟国が担当します。' };
    if (!isTransportShip(ship)) return { ok: false, reason: '輸送船・油槽船・揚陸艦のみ新規航路へ配備できます。' };
    const aliveShips = (source.ships || []).filter((sh) => !sh.sunk);
    if (!source.dockedBaseId && !(aliveShips.length === 1 && source.type === 'TP')) {
      return { ok: false, reason: '入港中の輸送船のみ配備できます（単艦の輸送船団は洋上からでも航路へ配備できます）。' };
    }
    if ((strategicState.autoConvoys || []).some((ac) => ac.fleetId === source.id && (ac.active || ac.suspended))) {
      return { ok: false, reason: 'すでに航路に配備中の船団です。先に配備を解除してください。' };
    }
    if (!detachCapacityOk(strategicState, source, ship)) {
      return { ok: false, reason: '積載中の物資・部隊が残りの輸送容量を超えるため、揚陸してから配備してください。' };
    }
    const base = (strategicState.bases || []).find((b) => b.id === (source.dockedBaseId || params.fromBaseId));
    if (!base) return { ok: false, reason: '入港先の港が見つかりません。' };
    // 積出港が待機港と違う場合はエラーで止めず、待機港へ自動で合わせる。
    // 揚陸港が待機港だった場合は、選んでいた2港を入れ替えて航路を成立させる。
    let toBaseId = params.toBaseId, fromAdjusted = null;
    if (source.dockedBaseId && params.fromBaseId && params.fromBaseId !== source.dockedBaseId) {
      fromAdjusted = { requestedFromBaseId: params.fromBaseId, fromBaseId: base.id, swapped: false };
      if (toBaseId === base.id) { toBaseId = params.fromBaseId; fromAdjusted.swapped = true; }
    }
    // 切り離し前に航路条件を全検証する（失敗時の副作用防止）
    const toBase = (strategicState.bases || []).find((b) => b.id === toBaseId);
    if (!toBase || toBase.id === base.id) return { ok: false, reason: '積出拠点と揚陸拠点を異なる港湾に指定してください。' };
    if (base.isPort === false || (base.portLv || 0) <= 0
      || toBase.isPort === false || (toBase.portLv || 0) <= 0) {
      return { ok: false, reason: '自動輸送の両端には港湾施設（港Lv1以上）を持つ拠点を指定してください。' };
    }
    if (!isFriendly(base.owner, source.owner) || !isFriendly(toBase.owner, source.owner)) {
      return { ok: false, reason: '自軍・同盟軍の港湾拠点のみ指定できます。' };
    }
    // 切り離す1隻単独の編成で河川港の遡航区分・経路を確認する
    const legCheck = planConvoyLeg(strategicState, { ...source, ships: [ship] }, base, toBase);
    if (!legCheck.ok) return { ok: false, reason: legCheck.reason };
    const validRes = new Set((getLogi().getAllResourceTypes?.() || []).map((t) => t.key));
    if (!(params.outboundResources || []).some((k) => validRes.has(k))) {
      return { ok: false, reason: '輸送品目を1つ以上指定してください。' };
    }
    if ((source.troopLoad || []).length && (source.ships || []).filter((sh) => !sh.sunk).length <= 1) {
      return { ok: false, reason: '部隊を搭載中の船団は自動航路へ入れません。先に揚陸してください。' };
    }
    let fleet = source;
    const alive = (source.ships || []).filter((sh) => !sh.sunk);
    if (alive.length > 1 || source.type !== 'TP') {
      fleet = detachShipToWaiting(strategicState, ship, source, base);
      if (!fleet) return { ok: false, reason: '輸送船団を作成できませんでした。' };
    }
    delete ship.pendingConvoyRouteId;
    delete ship.pendingDetach;
    const r = createAutoConvoyRoute(strategicState, { ...params, fromBaseId: base.id, toBaseId, fleetId: fleet.id, owner: source.owner });
    if (!r.ok) return r;
    if (fromAdjusted) { fromAdjusted.fromShort = base.short; fromAdjusted.toShort = toBase.short; }
    return { ...r, shipName: ship.name, fleetId: fleet.id, ...(fromAdjusted ? { fromAdjusted } : {}) };
  }

  function joinPendingConvoyShips(strategicState, route, baseId, logs = []) {
    const target = (strategicState.fleets || []).find((f) => f.id === route.fleetId);
    if (!target) return;
    const playerSide = strategicState.playerSide || 'JP';
    [...(strategicState.fleets || [])].forEach((source) => {
      if (source.id === target.id || source.owner !== route.owner || source.dockedBaseId !== baseId) return;
      [...(source.ships || [])].forEach((ship) => {
        if (ship.sunk || ship.pendingConvoyRouteId !== route.id) return;
        const maxShips = target.maxShips || 20;
        if ((target.ships || []).filter((sh) => !sh.sunk).length >= maxShips) return;
        if (!detachCapacityOk(strategicState, source, ship)) return;
        // 合流で河川港の遡航区分を超える場合は合流させない（予約は残す）
        const routeEnds = [route.fromBaseId, route.toBaseId]
          .map((id) => (strategicState.bases || []).find((b) => b.id === id));
        if (routeEnds[0] && routeEnds[1]
          && !planConvoyLeg(strategicState, { ...target, ships: [...(target.ships || []), ship] },
            routeEnds[0], routeEnds[1]).ok) return;
        moveShipBetweenFleets(strategicState, ship, source, target);
        target.type = 'TP';
        if (route.owner === playerSide) logs.push(`【輸送船合流】${ship.name}が${route.name}の船団へ配備合流しました（輸送量${convoyAssignmentInfo(strategicState, target).cargoCapacity}）。`);
      });
    });
  }

  function detachPendingConvoyShips(strategicState, route, baseId, logs = []) {
    const source = (strategicState.fleets || []).find((f) => f.id === route.fleetId);
    const base = (strategicState.bases || []).find((b) => b.id === baseId);
    if (!source || !base) return;
    const playerSide = strategicState.playerSide || 'JP';
    [...(source.ships || [])].forEach((ship) => {
      if (ship.sunk || !ship.pendingDetach) return;
      if (!detachCapacityOk(strategicState, source, ship)) return;
      detachShipToWaiting(strategicState, ship, source, base);
      if (route.owner === playerSide) logs.push(`【輸送船配備解除】${ship.name}は${base.short}で船団を離れ、港待機へ戻りました。`);
    });
  }

  // === 隘路通知の集約: 原料不足拠点・鉄道容量逼迫・陸路繰越を参謀報告へまとめる ===
  function collectLogisticsBottlenecks(strategicState) {
    const playerSide = strategicState?.playerSide || 'JP';
    const railItems = [];
    const baseItems = [];
    // 鉄道容量・繰越を最優先で報告する（原料不足の羅列に埋もれさせない）
    const hist = global.SolomonHistorical;
    const reportedRailIds = new Set();
    // 自動配分で容量に削られた区間（場所と不足量・品目内訳つき）。
    // 旧セーブ等の異常値（NaN等）が報告文へ出ないよう有限値だけを数える。
    (strategicState?.railAutoBottlenecks || []).filter((r) => r && Number.isFinite(r.shortfall) && r.shortfall > 0)
      .forEach((r) => {
        reportedRailIds.add(r.railwayId);
        const resText = Object.entries(r.resources || {})
          .filter(([, v]) => Number.isFinite(v) && v > 0)
          .sort((x, y) => y[1] - x[1]).slice(0, 2)
          .map(([k, v]) => `${getLogi().getResourceLabel?.(k) || k}${Math.round(v)}`).join('・');
        railItems.push({ kind: 'railAutoBottleneck', priority: 0, railwayId: r.railwayId,
          bottleneckKey: r.directionKey || `${r.railwayId}:${r.fromBaseId || r.fromShort || ''}->${r.toBaseId || r.toShort || ''}`,
          shortfall: r.shortfall,
          text: `${r.fromShort}―${r.toShort}（${r.routeName}）: 自動配分が容量不足で${Math.round(r.shortfall)}不足${resText ? `（${resText}）` : ''}` });
      });
    if (hist?.railUsageInfo) {
      const baseMap = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
      (hist.allRailwayDefs?.(strategicState) || []).forEach((rw) => {
        const info = hist.railUsageInfo(strategicState, rw, playerSide);
        const a = baseMap.get(rw.from), b = baseMap.get(rw.to);
        const friendlyEnd = (x) => x?.owner === playerSide
          || getLogi().isAlliedFaction?.(x?.owner, playerSide);
        const bothFriendly = friendlyEnd(a) && friendlyEnd(b);
        // 片端だけ自軍の区間は真ratioの境界をそのまま出さず、決定的誤差を
        // 通した推定率で判定する（真値漏れ残課題2026-12-28）
        const estRatio = bothFriendly ? info.ratio
          : info.ratio + (getLogi().intelEstimateNoise?.(rw.id, playerSide,
            0, 'railBottleneck') || 0) * 0.08;
        if (info.capacity > 0 && estRatio >= 0.9 && !reportedRailIds.has(rw.id)) {
          if (a?.owner === playerSide || b?.owner === playerSide) {
            railItems.push({ kind: 'railCapacity', priority: 0,
              ratio: bothFriendly ? info.ratio : (estRatio >= 1 ? 1 : 0.9), railwayId: rw.id,
              bottleneckKey: `${rw.id}:capacity`,
              text: bothFriendly
                ? `${a?.short || rw.from}―${b?.short || rw.to}鉄道: 容量${Math.round(info.used)}/${info.capacity}使用（残${Math.max(0, info.capacity - Math.round(info.used))}）`
                : `${a?.short || rw.from}―${b?.short || rw.to}鉄道: ${estRatio >= 1 ? '容量超過の可能性（他国側の使用状況は推定）' : '容量逼迫の模様（他国側の使用状況は推定）'}` });
          }
        }
      });
      railItems.sort((x, y) => (y.ratio || 0) - (x.ratio || 0));
    }
    // 輸送中貨物がある航路の繰越は前ターンの残りとして報告対象から外す
    (strategicState?.landConvoys || []).filter((lc) => lc.active && !lc.inTransitCargo && lc.owner === playerSide
      && Number.isFinite(lc.backlog) && lc.backlog > 0)
      .forEach((lc) => railItems.push({ kind: 'railBacklog', priority: 1, railwayId: lc.backlogInfo?.railwayId || null,
        bottleneckKey: `${lc.backlogInfo?.railwayId || 'land'}:backlog:${lc.id || lc.name}`,
        shortfall: lc.backlog,
        text: `${lc.name}: ${lc.backlogInfo?.routeName ? `${lc.backlogInfo.routeName}の` : ''}容量不足で${Math.round(lc.backlog)}繰越` }));
    // 拠点ごとに原料不足・糧食・弾薬を1件へ集約する
    (strategicState?.bases || []).filter((b) => b.owner === playerSide).forEach((b) => {
      const labels = [...new Set(Object.values(global.SolomonLogistics?.simulateBaseIndustry ? global.SolomonLogistics.simulateBaseIndustry(b, strategicState.factions).industryStatus : (b.industryStatus || {}))
        .filter((st) => st?.shortageLabel && (st.ratio ?? 1) < 0.99)
        .map((st) => st.shortageLabel))];
      const garrison = (b.groundUnits || []).filter((u) => u.owner === playerSide).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      if (garrison >= 1000 && (b.food || 0) < 60) labels.push(`糧食不足（残${Math.round(b.food || 0)}）`);
      if (garrison >= 1000 && (b.ammo || 0) < 40) labels.push(`弾薬不足（残${Math.round(b.ammo || 0)}）`);
      if (labels.length) baseItems.push({ kind: 'shortage', priority: 2, baseId: b.id, text: `${b.short}: ${labels.join('・')}` });
    });
    railItems.sort((x, y) => (x.priority - y.priority) || ((y.shortfall || 0) - (x.shortfall || 0)) || ((y.ratio || 0) - (x.ratio || 0)));
    return [...railItems, ...baseItems];
  }
  function processLogisticsReport(strategicState, logs = []) {
    if (!strategicState) return [];
    const turn = strategicState.currentTurn || 1;
    const lastReport = strategicState.lastRailBottleneckReportTurn || 0;
    const elapsed = turn - lastReport;
    // 定例判定はターン番号の倍数ではなく「前回報告から10ターン経過」で行う。
    // 前倒し候補（新しい隘路）でも前回報告から5ターン未満では報告しない。
    if (elapsed < 5) return [];
    // 報告しないターンでは全路線走査自体を省く（長期進行の性能維持）。
    // 容量逼迫（railCapacity）も前倒し候補に含めるため、今ターンの鉄道使用記録を
    // 軽く見て逼迫路線があるかだけ先に判定する（実報告対象は集約側で確定する）。
    const playerSide = strategicState.playerSide || 'JP';
    // 前倒し判定の走査は報告対象になり得る自軍関与区間だけに限定する
    // （敵同士区間の逼迫で報告時期が早まる間接漏れの防止。2026-12-28）
    const railDefMap = new Map((global.SolomonHistorical?.allRailwayDefs?.(strategicState) || [])
      .map((rw) => [rw.id, rw]));
    const railBaseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const capacityPressure = Object.entries(strategicState.historical?.railUsage?.turns?.[turn]?.routes || {})
      .some(([routeKey, rec]) => {
        if (!rec || !Number.isFinite(rec.used) || !Number.isFinite(rec.capacity)
          || rec.capacity <= 0) return false;
        const rw = railDefMap.get(routeKey);
        if (!rw) return false;
        const aEnd = railBaseMap.get(rw.from), bEnd = railBaseMap.get(rw.to);
        if (aEnd?.owner !== playerSide && bEnd?.owner !== playerSide) return false;
        // 前倒し判定も集約側と同じ推定率（固定ノイズ）で見る（監査2026-12-28）
        const friendlyEnd = (x) => x?.owner === playerSide
          || getLogi().isAlliedFaction?.(x?.owner, playerSide);
        const estRatio = friendlyEnd(aEnd) && friendlyEnd(bEnd)
          ? rec.used / rec.capacity
          : rec.used / rec.capacity + (getLogi().intelEstimateNoise?.(rw.id, playerSide,
            0, 'railBottleneck') || 0) * 0.08;
        return estRatio >= 0.9;
      });
    const railCandidate = capacityPressure
      || (strategicState.railAutoBottlenecks || []).some((r) => r && Number.isFinite(r.shortfall) && r.shortfall > 0)
      || (strategicState.landConvoys || []).some((lc) => lc.active && !lc.inTransitCargo && lc.owner === playerSide
        && Number.isFinite(lc.backlog) && lc.backlog > 0);
    if (elapsed < 10 && !railCandidate) return [];
    const items = collectLogisticsBottlenecks(strategicState);
    if (!items.length) return items;
    // 通知集約: 定例は前回報告から10ターン経過時。新しい隘路区間（方向・容量逼迫・
    // 繰越を含む）が現れたときだけ5ターン間隔で前倒しする
    const railIds = [...new Set(items.filter((i) => i.kind.startsWith('rail') && (i.bottleneckKey || i.railwayId))
      .map((i) => i.bottleneckKey || i.railwayId))];
    const knownIds = new Set(strategicState.lastRailBottleneckIds || []);
    // 旧セーブの既知IDは路線IDのみのため、その路線は既知として扱う（移行直後の誤前倒し防止）
    const hasNewRail = items.filter((i) => i.kind.startsWith('rail') && (i.bottleneckKey || i.railwayId))
      .some((i) => !knownIds.has(i.bottleneckKey || i.railwayId) && !knownIds.has(i.railwayId));
    const due = elapsed >= 10 || (hasNewRail && elapsed >= 5);
    if (!due) return items;
    strategicState.lastRailBottleneckReportTurn = turn;
    strategicState.lastRailBottleneckIds = railIds;
    const shown = items.slice(0, 6).map((i) => i.text).join('／');
    logs.push(`【兵站隘路報告】${shown}${items.length > 6 ? `（ほか${items.length - 6}件）` : ''}。定期船団・陸路輸送・鉄道自動配分で緩和を図っていますが、不足が続く拠点は航路追加や施設増強をご検討ください。`);
    return items;
  }


  // === 中国軍の調達（輸入・供与・鹵獲） ===
  // 国内生産品は従来通り工場生産。輸入品は港湾支配、供与品は援蒋ルート開閉、
  // 共産党軍の鹵獲品は拠点占領（logistics.captureBase）と限定的な国民党供与で届く。
  const importUnitCost = (sp) => {
    const c = sp?.build?.cost || [];
    return Math.max(4, Math.round(((c[0] || 0) + (c[1] || 0) + (c[2] || 0)) / 18));
  };
  // 輸入資金の時代係数（2026-12-26）: 1937〜40年はソ連援助期で厚め、
  // 1941年以降は外貨枯渇で細る。1942年の米国借款は別途一回限り加算。
  function chinaImportEraFactor(year) {
    const y = year || 1935;
    if (y >= 1937 && y <= 1940) return 1.20;
    if (y === 1941) return 0.80;
    if (y >= 1942) return 0.65;
    return 1.0;
  }
  function chinaImportFundsIncome(strategicState, st) {
    const civilian = (strategicState.bases || []).filter((b) => b.owner === 'CN')
      .reduce((a, b) => a + Math.max(0, (b.industry?.civilianFactory || 0) - (b.industryDamage?.civilianFactory || 0)), 0);
    const base = 2 + civilian * 0.22 + (st.effectivePortWeight || 0) * 0.55
      + (st.hkOpen ? 2.5 * Math.max(0, Math.min(1, st.hkApproachRate ?? 1)) : 0);
    // 輸入経路が止まれば外貨収入も止まる（封鎖中の貯金を防ぐ）。
    // 戦時基礎係数は時代係数導入の相殺として0.55→0.50へ下げた。
    const eraMul = chinaImportEraFactor(st.year ?? strategicState.eraYear ?? 1935);
    return Math.round(base * (st.atWarJP ? 0.50 : 1) * eraMul
      * Math.max(0, Math.min(1, st.importFactor || 0)));
  }
  function chinaProcurementStatus(strategicState, dateInfo) {
    ensureAidRoutes(strategicState, dateInfo?.year);
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const d = dateInfo || { year: strategicState.eraYear || 1935, month: strategicState.eraMonth || 1 };
    const cnPorts = Object.keys(CN_IMPORT_PORTS).filter((id) => baseMap.get(id)?.owner === 'CN');
    const portWeight = cnPorts.reduce((a, id) => a + cnImportPortWeight(id, d.year), 0);
    const maxPortWeight = Object.keys(CN_IMPORT_PORTS).reduce((a, id) => a + cnImportPortWeight(id, d.year), 0);
    // 香港経由は独立経路: 香港（英領）と広州の両方が必要だが、輸入港を全て失っても
    // この経路だけで輸入が細々と続く（旧: 広州が輸入港でもあるため死に条件だった）。
    const hkOpen = baseMap.get('hong_kong')?.owner === 'UK' && baseMap.get('guangzhou')?.owner === 'CN';
    // 戦争判定は外交状態のみ（日付フォールバックで開戦見送りでも封鎖される事故防止）
    const atWarJP = Boolean(global.SolomonHistorical?.isWarPair?.('CN', 'JP', strategicState));
    // 封鎖係数の統合（2026-12-24封鎖第2段階）: 旧・年次減衰は廃止し、
    // 港加重へ港ごとの接近率（海路グラフ＋港近傍の日本軍航空・哨戒圧）を
    // 掛けた実効港加重で決める。港喪失と実際の封鎖圧の両方が効き、
    // 年次減衰との二重計上はしない。香港経由も香港の接近率で細る。
    const hist = global.SolomonHistorical;
    // 港ごとに portApproachInfo を呼ぶと封鎖キャッシュ署名を港数だけ再計算する
    // ため、到達率表を1回だけ引く（2026-12-24監査）。
    const cnArrival = hist?.seaSupplyArrival ? hist.seaSupplyArrival(strategicState, 'CN') : null;
    const approachOf = (id) => {
      const info = cnArrival?.byBase?.[id];
      return { rate: info?.approachRate ?? 1, cause: info?.approachCause || '' };
    };
    const portApproaches = cnPorts.map((id) => ({ id, weight: cnImportPortWeight(id, d.year), ...approachOf(id) }));
    const effectivePortWeight = portApproaches.reduce((a, x) => a + x.weight * Math.max(0, Math.min(1, x.rate)), 0);
    const hkApproach = hkOpen ? approachOf('hong_kong') : { rate: 0, cause: '' };
    const importFactor = portWeight === 0 && !hkOpen ? 0
      : atWarJP ? Math.min(0.45, 0.05 * effectivePortWeight + (hkOpen ? 0.18 * Math.max(0, Math.min(1, hkApproach.rate)) : 0))
      : Math.min(1, 0.3 + 0.7 * (portWeight / maxPortWeight) + (hkOpen ? 0.08 : 0));
    // 表示用の推定帯（正確な係数は敵情報として出さない）
    const blockadeBand = importFactor <= 0 ? '停止'
      : !atWarJP ? '通常'
      : importFactor < 0.08 ? 'ほぼ停止に近い'
      : importFactor < 0.2 ? '大きく細っている'
      : importFactor < 0.38 ? '細っている' : 'やや細っている';
    const worstPort = portApproaches.slice()
      .sort((a, b) => b.weight * (1 - b.rate) - a.weight * (1 - a.rate))[0];
    const routeActive = (id) => Boolean(strategicState.aidRoutes?.[id]?.active && !strategicState.aidRoutes?.[id]?.blocked);
    const suRoutes = routeActive('aid_northwest') ? ['aid_northwest'] : [];
    const usRoutes = ['aid_hk_canton', 'aid_indochina', 'aid_burma_road', 'aid_hump_airlift'].filter(routeActive);
    return { year: d.year, month: d.month, cnPorts, portWeight, effectivePortWeight, hkOpen, hkApproachRate: hkApproach.rate,
      atWarJP, importFactor, blockadeBand,
      blockadeCause: worstPort && worstPort.rate < 0.9 ? worstPort.cause : '',
      suRoutes, usRoutes,
      chongqingCN: baseMap.get('chongqing')?.owner === 'CN', yananCCP: baseMap.get('yanan')?.owner === 'CCP' };
  }
  // 中国兵工廠の戦時移転（2026-12-26）: 1938年に重慶、1940年に昆明へ
  // 弾薬工場+1（各拠点の生行上限2以内）。条件は重慶の中華民国保持＋対日
  // 交戦で、重慶喪失中は発火せず保持回復後に再判定する。総量膨張防止に
  // 中華民国保持拠点の弾薬工場合計11Lv未満のときだけ発火する（1935年
  // 合計10Lv＋1が上限。主要兵工廠を失えば合計が下がり次段階が開く）。
  // 直接費用は取らない（既存設備の移転。弾薬生産の鉄鋼消費と合計上限が
  // 代償で、費用を取ると資材不足で史実移転が止まるため）。
  function processChinaArsenalRelocation(strategicState, dateInfo, st, logs = []) {
    const cp = ensureChinaProcurement(strategicState);
    const rel = cp.arsenalRelocation;
    const bases = strategicState.bases || [];
    const byId = new Map(bases.map((b) => [b.id, b]));
    // 合計は建設中ジョブも数え、段階ごとに再計算する（1940年初回判定で
    // 重慶・昆明が同ターン発火して合計12Lvになるのを防ぐ。監査2026-12-27）
    const totalAmmoLvNow = () => bases.filter((b) => b.owner === 'CN')
      .reduce((a, b) => a + (b.industry?.ammoFactory || 0), 0)
      + (strategicState.facilityQueue || []).filter((q) => q
        && q.facilityKey === 'ammoFactory'
        && bases.some((b) => b.id === q.baseId && b.owner === 'CN')).length;
    const stages = [
      { key: 'chongqing1938', year: 1938, baseId: 'chongqing', label: '重慶' },
      { key: 'kunming1940', year: 1940, baseId: 'kunming', label: '昆明' }
    ];
    stages.forEach((stage) => {
      if (rel[stage.key] || (dateInfo?.year || 1935) < stage.year) return;
      if (!st.chongqingCN || !st.atWarJP) return; // 重慶喪失・非交戦では不発（再判定可）
      const base = byId.get(stage.baseId);
      if (!base || base.owner !== 'CN') return;
      const cur = base.industry?.ammoFactory || 0;
      if (cur >= 1) { rel[stage.key] = true; return; } // 自力建設・1941年行定義等と二重にしない
      if (totalAmmoLvNow() >= 11) return; // 合計上限。喪失で下がれば後段で発火
      base.industry = base.industry || {};
      base.industry.ammoFactory = Math.min(2, cur + 1);
      rel[stage.key] = true;
      global.SolomonStrategicEconomy?.recalculateBaseIndustrialCapacity?.(base);
      if ((strategicState.playerSide || 'JP') === 'CN') {
        logs.push(`【兵工廠移転】沿海部の兵工廠設備を${stage.label}へ移転し、弾薬工場が稼働を始めました（弾薬工場Lv${base.industry.ammoFactory}）。生産には鉄鋼の投入が必要です。`);
      }
    });
    return rel;
  }
  function processChinaProcurement(strategicState, dateInfo, logs = []) {
    if (!strategicState || !dateInfo) return null;
    const cp = ensureChinaProcurement(strategicState);
    const st = chinaProcurementStatus(strategicState, dateInfo);
    cp.status = { importFactor: st.importFactor, blockadeBand: st.blockadeBand, cnPorts: st.cnPorts, hkOpen: st.hkOpen, suRoutes: st.suRoutes, usRoutes: st.usRoutes, year: dateInfo.year, month: dateInfo.month };
    const turnNo = Math.round(strategicState.currentTurn || 0);
    if (turnNo > 0 && cp.importFunds.lastTurn < turnNo) {
      cp.importFunds.lastTurn = turnNo;
      const income = chinaImportFundsIncome(strategicState, st);
      cp.importFunds.lastIncome = income;
      const added = Math.max(0, Math.min(cp.importFunds.cap, cp.importFunds.balance + income) - cp.importFunds.balance);
      cp.importFunds.balance += added;
      cp.importFunds.incomeTotal += added; // 上限で溢れた分は収入に数えない
      // 1942年米国借款: 一回限り最大120を残高へ加算（上限で溢れた分は
      // 消滅し、受領済みとして記録する）。重慶保持＋米中非交戦が条件で、
      // 1942年以降の旧セーブでも未受領ならこのターンに受領できる。
      if ((dateInfo.year || 1935) >= 1942 && !cp.importFunds.usLoan1942Received
        && st.chongqingCN
        && global.SolomonHistorical?.isWarPair?.('US', 'JP', strategicState)
        && !global.SolomonHistorical?.isWarPair?.('CN', 'US', strategicState)) {
        const loanAdded = Math.max(0, Math.min(120, cp.importFunds.cap - cp.importFunds.balance));
        cp.importFunds.balance += loanAdded;
        cp.importFunds.usLoanTotal += loanAdded;
        cp.importFunds.usLoan1942Received = true;
        if ((strategicState.playerSide || 'JP') === 'CN') {
          logs.push(`【米国借款】米国からの借款により輸入資金が${loanAdded}増えました（一回限り。上限を超えた分は受け取れません）。`);
        }
      }
    }
    processChinaArsenalRelocation(strategicState, dateInfo, st, logs);
    if (!(strategicState.bases || []).some((b) => b.owner === 'CN' || b.owner === 'CCP')) return cp;
    // 重慶喪失時は供与（援蒋ルート経由）を止める。輸入は港湾支配のみで判定する。
    const aidOpen = st.chongqingCN;
    // 輸入購入（陸上＋航空）。クレジット率は史実ペースに合わせ従来の約2.5倍（総数上限で歯止め）。
    // グラジエーター等 routes 指定の輸入品は該当ルート開通時のみ候補になる。
    if (st.importFactor > 0 && (strategicState.bases || []).some((b) => b.owner === 'CN')) {
      const openRoutes = [...st.usRoutes, ...st.suRoutes];
      runCreditChannel(cp, 'import', 0.14 * st.importFactor, () => {
        const affordable = (c) => importUnitCost(c.sp) <= cp.importFunds.balance;
        const groundAll = procurementCandidates(strategicState, 'ground', 'CN', 'import', dateInfo)
          .filter((c) => !c.sp.procurement.routes || c.sp.procurement.routes.some((r) => openRoutes.includes(r)));
        const airAll = procurementCandidates(strategicState, 'air', 'CN', 'import', dateInfo)
          .filter((c) => !c.sp.procurement.routes || c.sp.procurement.routes.some((r) => openRoutes.includes(r)));
        const ground = groundAll.filter(affordable), air = airAll.filter(affordable);
        if ((groundAll.length || airAll.length) && !ground.length && !air.length) {
          if (cp.importFunds.lastShortageTurn !== turnNo) { cp.importFunds.lastShortageTurn = turnNo; cp.importFunds.shortageTurns += 1; }
          return null;
        }
        const useAir = air.length && (!ground.length || rngRandom() < 0.3);
        const pick = pickWeighted(useAir ? air : ground);
        if (!pick) return null;
        const capLeft = pick.sp.procurement.totalCap
          ? Math.max(0, pick.sp.procurement.totalCap - finiteNonNeg(cp.deliveredByKey[pick.key]) - finiteNonNeg(cp.reservedByKey?.[pick.key])) : Infinity;
        const unitCost = importUnitCost(pick.sp);
        const affordableLot = Math.floor(cp.importFunds.balance / unitCost);
        const lot = Math.min(capLeft, affordableLot, Math.max(1, Math.round((pick.sp.build?.lotSize || 4) * 0.75)));
        if (lot <= 0) { if (cp.importFunds.lastShortageTurn !== turnNo) { cp.importFunds.lastShortageTurn = turnNo; cp.importFunds.shortageTurns += 1; } return null; }
        const delivered = useAir
          ? deliverAircraft(strategicState, 'CN', ['nanjing', 'guangzhou', 'wuhan', 'chongqing'], pick.key, Math.min(6, lot))
          : deliverGroundEquipment(strategicState, 'CN', ['nanjing', 'guangzhou', 'wuhan', 'chongqing'], pick.key, lot);
        if (delivered > 0) {
          const spent = delivered * unitCost;
          cp.importFunds.balance = Math.max(0, cp.importFunds.balance - spent);
          cp.importFunds.spentTotal += spent;
        }
        return { kind: useAir ? 'air' : 'ground', pick, delivered };
      });
    }
    // ソ連供与（西北ルート）。航空機は援蒋ルート処理、陸上装備はここで届ける。
    if (aidOpen && st.suRoutes.length && dateAtLeast(dateInfo, [1937, 11])) {
      runCreditChannel(cp, 'aidSU', 0.16, () => {
        const pick = pickWeighted(procurementCandidates(strategicState, 'ground', 'CN', 'aid', dateInfo, st.suRoutes));
        if (!pick) return null;
        const capLeft = pick.sp.procurement.totalCap
          ? Math.max(0, pick.sp.procurement.totalCap - finiteNonNeg(cp.deliveredByKey[pick.key]) - finiteNonNeg(cp.reservedByKey?.[pick.key])) : Infinity;
        const delivered = deliverGroundEquipment(strategicState, 'CN', ['lanzhou', 'xian', 'chongqing'], pick.key,
          Math.min(capLeft, pick.sp.build?.lotSize || 4));
        return { kind: 'ground', pick, delivered };
      });
    }
    // 米英供与（香港・仏印・ビルマ・ハンプ）。戦車等の重装備はハンプ空輸不可でビルマ経由のみ（H）。
    // ビルマ/インド限定装備は昆明・重慶側の部隊へ（届け先を内地深部へ広げない）。
    if (aidOpen && st.usRoutes.length) {
      const humpOnly = st.usRoutes.length === 1 && st.usRoutes[0] === 'aid_hump_airlift';
      runCreditChannel(cp, 'aidUS', humpOnly ? 0.09 : 0.15, () => {
        const cands = procurementCandidates(strategicState, 'ground', 'CN', 'aid', dateInfo, st.usRoutes)
          .filter((c) => !(humpOnly && c.sp.procurement.heavy));
        const pick = pickWeighted(cands);
        if (!pick) return null;
        const capLeft = pick.sp.procurement.totalCap
          ? Math.max(0, pick.sp.procurement.totalCap - finiteNonNeg(cp.deliveredByKey[pick.key]) - finiteNonNeg(cp.reservedByKey?.[pick.key])) : Infinity;
        const dests = pick.sp.procurement.burmaIndiaOnly ? ['kunming', 'chongqing'] : ['kunming', 'chongqing', 'guangzhou'];
        const delivered = deliverGroundEquipment(strategicState, 'CN', dests, pick.key,
          Math.min(capLeft, pick.sp.build?.lotSize || 4), { strictDests: Boolean(pick.sp.procurement.burmaIndiaOnly) });
        return { kind: 'ground', pick, delivered };
      });
    }
    // 国民党から共産党への限定的供与（統一戦線期 1937/9〜1941/1、クレジットは従来の3倍）。
    const cnCcpWar = global.SolomonHistorical?.isWarPair?.('CN', 'CCP', strategicState);
    if (st.yananCCP && !cnCcpWar && dateAtLeast(dateInfo, [1937, 9]) && dateAtMost(dateInfo, [1941, 1])) {
      runCreditChannel(cp, 'ccpAid', 0.045, () => {
        const pick = pickWeighted(procurementCandidates(strategicState, 'ground', 'CCP', 'capture', dateInfo));
        if (!pick) return null;
        const delivered = deliverGroundEquipment(strategicState, 'CCP', ['yanan'], pick.key, Math.min(4, pick.sp.build?.lotSize || 4));
        return { kind: 'ground', pick, delivered };
      });
    }
    return cp;
  }
  function chinaProcurementSummary(strategicState) {
    const cp = ensureChinaProcurement(strategicState);
    const d = { year: strategicState.eraYear || 1935, month: strategicState.eraMonth || 1 };
    const st = chinaProcurementStatus(strategicState, d);
    // 候補なし（契約終了・総数上限到達）は「納入中」と表示しない
    const hasImport = procurementCandidates(strategicState, 'ground', 'CN', 'import', d).length
      + procurementCandidates(strategicState, 'air', 'CN', 'import', d).length > 0;
    const hasSU = procurementCandidates(strategicState, 'ground', 'CN', 'aid', d, ['aid_northwest']).length
      + procurementCandidates(strategicState, 'air', 'CN', 'aid', d, ['aid_northwest']).length > 0;
    const hasUS = procurementCandidates(strategicState, 'ground', 'CN', 'aid', d, ['aid_hk_canton', 'aid_indochina', 'aid_burma_road', 'aid_hump_airlift']).length
      + procurementCandidates(strategicState, 'air', 'CN', 'aid', d, ['aid_hk_canton', 'aid_indochina', 'aid_burma_road', 'aid_hump_airlift']).length > 0;
    const fundRatio = cp.importFunds.balance / Math.max(1, cp.importFunds.cap);
    const fundsBand = fundRatio >= 0.6 ? '潤沢（推定）' : fundRatio >= 0.3 ? '中程度（推定）'
      : fundRatio >= 0.1 ? '逼迫（推定）' : '枯渇に近い（推定）';
    return {
      importFundsBand: fundsBand,
      importText: st.importFactor <= 0 ? '停止（輸入港を喪失）'
        : !hasImport ? '契約終了（対象兵器なし）'
        : st.atWarJP ? `納入中（沿岸封鎖で${st.blockadeBand}模様）`
        : '納入中（推定）',
      suText: !st.chongqingCN ? '停止（重慶喪失）'
        : !st.suRoutes.length ? '停止（西北ルート遮断／未開始）'
        : !hasSU ? '契約終了（対象兵器なし）'
        : '納入中（推定）',
      usText: !st.chongqingCN ? '停止（重慶喪失）'
        : !st.usRoutes.length ? '停止（援蒋ルート遮断／未開始）'
        : !hasUS ? '契約終了（対象兵器なし）'
        : '納入中（推定）',
      modeLabel: PROCUREMENT_MODE_LABEL // 正確な納入量・資金残高は要約APIでも返さない
    };
  }

  const transportExports = {
    processAidChiangRoutes, processChinaProcurement, chinaProcurementSummary, chinaProcurementStatus, 
    ensureChinaProcurement, chinaImportEraFactor, processChinaArsenalRelocation, ensureAidRoutes, procurementCandidates, deliverGroundEquipment, deliverAircraft, importUnitCost, chinaImportFundsIncome, processRailwayNetworkDistribution,
    findLandTransportPath, createLandConvoyRoute, removeLandConvoyRoute, processLandConvoyRoutes,
    createAutoConvoyRoute, removeAutoConvoyRoute, processAutoConvoyRoutes,
    planConvoyLeg, reserveAutoConvoyRiverCapacity, convoyLegPass,
    isTransportShip, convoyAssignmentInfo, listUnassignedTransportShips, listUnassignedEscortShips,
    assignShipToConvoyRoute, detachShipFromConvoy, createConvoyRouteForShip,
    collectLogisticsBottlenecks, processLogisticsReport, repairPartsCapRoom, repairPartsEligible
  };
  global.SolomonStrategicTransport = transportExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, transportExports);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, transportExports);
})(window);
