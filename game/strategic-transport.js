// 輸送系（援蒋ルート・鉄道網・陸路輸送・定期輸送船団）。strategic-economy.js から分離
(function(global) {
  const rngRandom = () => global.SolomonRng ? global.SolomonRng.random() : Math.random();
  const getLogi = () => global.SolomonLogistics || {};
  const isFriendly = (owner, side) => Boolean(owner) && owner !== 'NEUTRAL' && (owner === side || Boolean(getLogi().isAlliedFaction?.(owner, side)));
  const syncBaseFuelTotal = (base) => global.SolomonLogistics?.syncBaseFuelTotal?.(base);
  const addToBaseMax = (base, key, amount) => global.SolomonStrategicEconomy?.addToBaseMax(base, key, amount);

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
      let ended = def.endYear && isPastDate(def.endYear, def.endMonth);
      if (def.id==='aid_burma_road' && dateInfo.year===1940 && dateInfo.month>=7 && dateInfo.month<=10) ended=true;
      if (def.id==='aid_burma_road' && isPastDate(1945,1) && ['lashio','kunming'].every(id=>baseMap.get(id)?.owner==='CN')) ended=false;
      if (def.id==='aid_indochina' && strategicState.historical?.flags?.northernIndochina) ended=true;
      if (def.id==='aid_northwest' && strategicState.historical?.europe?.barbarossa) ended=true;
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

      const blockedByAxis = (def.chokepointIds || []).some((bid) => { const b=baseMap.get(bid); return b && (logi.getAllianceKey?.(b.owner)==='AXIS' || b.accessOwner==='JP'); });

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
        const sigintRoll = rngRandom() < (0.04 + sigintBonus * 0.25);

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

      if ((def.airSupportKey || def.airSupportKeys) && rngRandom() < (def.airSupportChance || 0.1) && airApi?.initBaseAirUnits) {
        // 供与機種は重み付き抽選。supplyFrom（供与開始年月）前の機種は候補から外す
        const cand = (def.airSupportKeys || [[def.airSupportKey, 1]]).filter(([k]) => {
          const spec = airApi.AIRCRAFT_TYPES?.[k]; if (!spec) return false;
          const sf = spec.supplyFrom; if (!sf) return true;
          return dateInfo.year > sf[0] || (dateInfo.year === sf[0] && dateInfo.month >= sf[1]);
        });
        if (cand.length) {
          const totalW = cand.reduce((a, [, w]) => a + (w || 1), 0);
          let roll = rngRandom() * totalW, pickKey = cand[0][0];
          for (const [k, w] of cand) { roll -= (w || 1); if (roll <= 0) { pickKey = k; break; } }
          airApi.initBaseAirUnits(targetBase);
          const curAir = Object.values(targetBase.airUnits || {}).reduce((a, c) => a + (c || 0), 0);
          const cap = (targetBase.airbaseLv || 1) * 24;
          if (curAir + 3 <= cap) {
            targetBase.airUnits[pickKey] = (targetBase.airUnits[pickKey] || 0) + 3;
          }
        }
      }
    });
  }

  function processRailwayNetworkDistribution(strategicState) {
    const logi = getLogi(), railways = global.SolomonHistorical?.allRailwayDefs?.(strategicState) || global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS || [];
    if (!strategicState || !railways.length) return;

    const lockedExportPairs = new Set();
    (strategicState.landConvoys || []).forEach((lc) => {
      if (!lc.active || lc.suspended) return; // 停止中航路は自動配分をロックしない
      (lc.resources || []).forEach((rk) => lockedExportPairs.add(`${lc.fromBaseId}:${rk}`));
    });

    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const flowRules = [
      { key: 'crudeOil', needFac: 'refinery', batch: 160 },
      { key: 'ironOre',  needFac: 'steelWorks', batch: 180 },
      { key: 'scrapIron', needFac: 'steelWorks', batch: 160 },
      { key: 'coal',     needFacs: ['steelWorks', 'syntheticFuel'], batch: 180 },
      { key: 'machineTools', needFacs: ['militaryFactory', 'civilianFactory'], batch: 60 },
      { key: 'bauxite',  needFac: 'aluminumSmelter', batch: 140 },
      { key: 'iron',     needFacs: ['ammoFactory', 'militaryFactory', 'civilianFactory'], batch: 110 },
      { key: 'aluminum', needFac: 'militaryFactory', batch: 100 },
      { key: 'heavyOil', needPort: true, batch: 120 },
      { key: 'diesel',   needPort: true, batch: 80 },
      { key: 'avgas',    needAir: true, batch: 80 },
      { key: 'ammo',     needPort: true, batch: 120 },
      { key: 'cement',   needPort: true, batch: 100 },
      { key: 'food',     needPort: true, batch: 120 },
      { key: 'water',    needPort: true, batch: 100 }
    ];

    railways.forEach((rw) => {
      const a = baseMap.get(rw.from), b = baseMap.get(rw.to);
      if (!a || !b || a.owner === 'NEUTRAL' || b.owner === 'NEUTRAL' || !isFriendly(a.owner, b.owner) || (rw.openedYear||0)>(strategicState.eraYear||1935)) return;

      flowRules.forEach((rule) => {
        const k = rule.key;
        const wants = (base) => ((rule.needFacs || (rule.needFac ? [rule.needFac] : [])).some((fk) => (base.industry?.[fk] || 0) > 0))
          || (rule.needPort && base.isPort) || (rule.needAir && (base.airbaseLv || 0) >= 3);
        const aWant = wants(a), bWant = wants(b);

        let src = null, dst = null;
        if (bWant && !aWant && (a[k] || 0) > 40) { src = a; dst = b; }
        else if (aWant && !bWant && (b[k] || 0) > 40) { src = b; dst = a; }
        else if (aWant === bWant && (a[k] || 0) - (b[k] || 0) > 220) { src = a; dst = b; }
        else if (aWant === bWant && (b[k] || 0) - (a[k] || 0) > 220) { src = b; dst = a; }
        // ロックは送出元基準（陸路輸送が積み出す拠点・品目を自動配分が横取りしない）
        if (!src || !dst || lockedExportPairs.has(`${src.id}:${k}`)) return;

        const maxDst = (logi.getBaseMaxStock ? logi.getBaseMaxStock(dst) : dst.maxStock)?.[k] || 99999;
        // 逆流・振動防止: 送出側が自らも需要拠点なら在庫差の半分まで（相手を追い越して翌ターン逆流させない）、
        // 需要のない余剰拠点からも自拠点備蓄の15%（上限300）を残す。
        const srcWant = src === a ? aWant : bWant;
        const diffCap = srcWant ? Math.floor(Math.max(0, (src[k] || 0) - (dst[k] || 0)) / 2) : Infinity;
        const reserve = Math.min(300, Math.round(((logi.getBaseMaxStock ? logi.getBaseMaxStock(src) : src.maxStock)?.[k] || 0) * 0.15));
        const send = Math.min(rule.batch, Math.floor((src[k] || 0) * 0.45), Math.max(0, (src[k] || 0) - reserve),
          diffCap, Math.max(0, maxDst - (dst[k] || 0)), global.SolomonHistorical?.railRemainingCapacity?.(strategicState,rw,src.owner)??99999);
        if (send >= 15) {
          global.SolomonHistorical?.reserveRailCapacity?.(strategicState,rw,send,src.owner);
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
        const railCond=global.SolomonHistorical?.railwayCondition?.(strategicState,lr.railwayId)??100;if (!nextBase || !isFriendly(nextBase.owner, ownerSide) || (lr.openedYear||0)>(strategicState.eraYear||1935) || railCond<=0) return;
        const isRail = lr.terrain === 'railway';
        const nm = Math.max(10, lr.nm || logi.calcNauticalMiles(curBase.lat, curBase.lon, nextBase.lat, nextBase.lon) || 80);
        const weight = (isRail ? (nm / 4.5) : (nm * (lr.terrain === 'jungle' ? 2.4 : 1.2))) * (railCond<50?2:1);
        const cand = (distScore.get(curId) ?? Infinity) + weight;
        if (cand < (distScore.get(lr.to) ?? Infinity)) {
          distScore.set(lr.to, cand);
          prev.set(lr.to, { fromId: curId, nm, isRail, terrain: lr.terrain || 'railway', railwayId: lr.railwayId, capacity: lr.capacity });
          queue.push(lr.to);
        }
      });
    }

    if (!prev.has(toBaseId)) return null;
    const nodeIds = [toBaseId], edges = [];
    let cur = toBaseId;
    while (cur !== fromBaseId) {
      const step = prev.get(cur);
      edges.unshift({ fromId: step.fromId, toId: cur, nm: step.nm, isRail: step.isRail, terrain: step.terrain, railwayId: step.railwayId, capacity: step.capacity });
      nodeIds.unshift(step.fromId);
      cur = step.fromId;
    }

    const totalNm = edges.reduce((a, e) => a + e.nm, 0);
    const allRail = edges.every((e) => e.isRail), hasRail = edges.some((e) => e.isRail);
    const effDistPerTurn = allRail ? 900 : hasRail ? 550 : 240;
    const transitTurns = Math.max(1, Math.ceil(totalNm / effDistPerTurn));
    const bottleneck = edges.reduce((m,e)=>Math.min(m,global.SolomonHistorical?.effectiveRailCapacity?.(strategicState,e,ownerSide)??99999),99999);
    const batchCapacity = Math.max(0,Math.min(allRail ? 600 : hasRail ? 380 : 220,bottleneck));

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
      id: `landconvoy_${Date.now()}_${Math.floor(rngRandom() * 999)}`,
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
          const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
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
          if (lc.oneWay && !(lc.backlog>0)) return;
        } else {
          remaining.push(lc);
          return;
        }
      }

      // backlog は今回の積載判定で再計算する。前ターンの繰越が解消済みでも残らないよう先に消す
      lc.backlog = 0;
      const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(toBase) : (toBase.maxStock || {});
      const resKeys = (lc.resources || []).filter((k) => {
        const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
        const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
        return avail >= 10 && room >= 10;
      });

      if (resKeys.length > 0) {
        const bottleneck=(pathCheck.edges||[]).reduce((m,e)=>Math.min(m,global.SolomonHistorical?.railRemainingCapacity?.(strategicState,e.railwayId,lc.owner)??99999),99999);let remCap = Math.min(lc.batchCapacity || 450,bottleneck);const desiredCap=lc.batchCapacity||450;
        // 自動最適化: 容量を均等割りではなく到着先の不足量（上限までの空き）に比例配分し、満杯品目へ枠を浪費しない
        const deficits = resKeys.map((k) => Math.min(
          Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0)),
          Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0))));
        const deficitTotal = deficits.reduce((a, v) => a + v, 0) || 1;
        const loaded = {};
        let totalLoaded = 0;

        resKeys.forEach((k, idx) => {
          if (remCap <= 0) return;
          const avail = Math.max(0, (fromBase[k] || 0) - (lc.reserveMin || 0));
          const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0));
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
            const room = Math.max(0, (maxS[k] || 99999) - (toBase[k] || 0) - (loaded[k] || 0));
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
        const desiredLoad=Math.min(desiredCap,resKeys.reduce((a,k)=>a+Math.min(Math.max(0,(fromBase[k]||0)+ (loaded[k]||0) - (lc.reserveMin||0)),Math.max(0,(maxS[k]||99999)-(toBase[k]||0))),0));lc.backlog=bottleneck<desiredCap?Math.max(0,desiredLoad-totalLoaded):0;
        if(lc.backlog>0&&lc.owner===playerSide)logs.push(`【鉄道輸送隘路】${lc.name}は路線容量不足のため${lc.backlog}分が翌ターンへ繰り越されました。`);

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

  function createAutoConvoyRoute(strategicState, params) {
    if (!strategicState) return { ok: false, reason: '戦略データが初期化されていません。' };
    const playerSide = strategicState.playerSide || 'JP';
    const fleet = (strategicState.fleets || []).find((f) => f.id === params.fleetId && f.owner === playerSide);
    if (!fleet) return { ok: false, reason: '割り当てる輸送船団が見つかりません。' };
    if (fleet.type !== 'TP') return { ok: false, reason: '自動往復航路には輸送船団・油槽船団（TP）のみ割り当て可能です。' };

    const fromBase = (strategicState.bases || []).find((b) => b.id === params.fromBaseId);
    const toBase = (strategicState.bases || []).find((b) => b.id === params.toBaseId);
    if (!fromBase || !toBase || fromBase.id === toBase.id) return { ok: false, reason: '積出拠点と揚陸拠点を異なる港湾に指定してください。' };
    if (fromBase.isPort === false || fromBase.riverPort || (fromBase.portLv || 0) <= 0 || toBase.isPort === false || toBase.riverPort || (toBase.portLv || 0) <= 0) { // 海上船団は河川港へ入らない（河川水運は陸路輸送で扱う）
      return { ok: false, reason: '自動海上輸送の両端には港湾施設（港Lv1以上）を持つ拠点を指定してください。' };
    }
    if (!isFriendly(fromBase.owner, playerSide) || !isFriendly(toBase.owner, playerSide)) {
      return { ok: false, reason: '自軍・同盟軍の港湾拠点のみ指定できます。' };
    }

    if (!Array.isArray(strategicState.autoConvoys)) strategicState.autoConvoys = [];
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.fleetId !== fleet.id);

    const oneWay = Boolean(params.oneWay);
    const route = {
      id: `autoconvoy_${Date.now()}_${Math.floor(rngRandom() * 999)}`,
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
      if (!ac.active && !ac.suspended) return;
      const fleet = (strategicState.fleets || []).find((f) => f.id === ac.fleetId && (f.ships || []).some((sh) => !sh.sunk));
      const fromBase = (strategicState.bases || []).find((b) => b.id === ac.fromBaseId);
      const toBase = (strategicState.bases || []).find((b) => b.id === ac.toBaseId);
      if (!fleet || !fromBase || !toBase) { ac.active = false; ac.suspended = false; return; }

      if (!isFriendly(fromBase.owner, fleet.owner) || !isFriendly(toBase.owner, fleet.owner)) {
        // 寄港地占領では航路を消さず一時停止し、奪還後に再開する（貨物は艦隊に保持）
        if (!ac.suspended && fleet.owner === playerSide) logs.push(`【自動航路停止】${ac.name}の寄港地が敵手に落ちたため一時停止しました（奪還後に再開します）。`);
        ac.suspended = true;
        return;
      }
      if (ac.suspended) {
        ac.suspended = false; ac.active = true;
        if (fleet.owner === playerSide) logs.push(`【自動航路再開】${ac.name}は寄港地の回復により運航を再開しました。`);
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

      const loadFrom = (base, resKeys, destBase = null) => {
        let used = logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0;
        const roomCap = Math.max(0, cap.maxSupply - used);
        if (roomCap <= 0 || !resKeys?.length) return [];
        // 自動最適化: 到着先の不足量（上限までの空き−積載中）に比例して積み分け、
        // 積出拠点の備蓄下限（上限の12%・最大250）は残して積出側を空にしない。
        const destMax = destBase ? (logi.getBaseMaxStock ? logi.getBaseMaxStock(destBase) : (destBase.maxStock || {})) : {};
        const srcMax = logi.getBaseMaxStock ? logi.getBaseMaxStock(base) : (base.maxStock || {});
        const plans = resKeys.map((k) => {
          const reserve = Math.min(250, Math.round((srcMax[k] || 0) * 0.12));
          const avail = Math.max(0, (base[k] || 0) - reserve);
          const destRoom = destBase
            ? Math.max(0, (destMax[k] || 99999) - (destBase[k] || 0) - (fleet.cargoLoad[k] || 0))
            : avail;
          return { k, avail, want: Math.min(avail, destRoom) };
        }).filter((pl) => pl.want > 0);
        const wantTotal = plans.reduce((a, pl) => a + pl.want, 0) || 1;
        const loadedList = [];
        const loadOne = (pl, limit) => {
          const take = Math.min(pl.want - (pl.loaded || 0), limit, Math.max(0, cap.maxSupply - used));
          if (take > 0) {
            base[pl.k] = Math.max(0, (base[pl.k] || 0) - take);
            fleet.cargoLoad[pl.k] = (fleet.cargoLoad[pl.k] || 0) + take;
            pl.loaded = (pl.loaded || 0) + take;
            used += take;
          }
          return take;
        };
        plans.forEach((pl) => loadOne(pl, Math.max(20, Math.floor(roomCap * pl.want / wantTotal))));
        plans.slice().sort((x, y) => y.want - x.want).forEach((pl) => loadOne(pl, Infinity));
        plans.forEach((pl) => { if (pl.loaded > 0) loadedList.push(`${logi.getResourceLabel?.(pl.k) || pl.k}${pl.loaded}`); });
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
        // 揚陸先が満杯で貨物が残る場合は持ち戻さず停泊して翌ターン再揚陸する
        const leftover = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        if (leftover > 0) {
          fleet.dockedBaseId = targetBase.id;
          ac.departedTurn = curTurn;
          return;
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
        const nextResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        const nextLoaded = loadFrom(targetBase, nextResources, nextDest);
        if (nextLoaded.length && fleet.owner === playerSide) {
          logs.push(`【定期船団積込】${fleet.short}が${targetBase.short}にて復路物資（${nextLoaded.join('・')}）を積載し${nextDest.short}へ出港。`);
        }
        // 積む物資があるはずの航路で空船のまま出港しない（復路物資なしの回航のみ例外）
        if (!nextLoaded.length && nextResources?.length) {
          fleet.dockedBaseId = targetBase.id;
          fleet.waypoints = [];
          return;
        }
        fleet.dockedBaseId = null; fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat,fleet.lon],[nextDest.lat,nextDest.lon]) || [[nextDest.lat,nextDest.lon]];
        return;
      }

      if (distToOrigin <= 28 && (ac.departedTurn ?? -1) < curTurn) {
        fleet.waypoints = []; // 積出港にいる場合は旧waypointで空船出港しない
        const legResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        if ((logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0) <= 10) {
          const loaded = loadFrom(originBase, legResources, targetBase);
          if (loaded.length && fleet.owner === playerSide) {
            logs.push(`【${ac.oneWay ? '片道輸送積込' : '定期船団積込'}】${fleet.short}が${originBase.short}にて物資（${loaded.join('・')}）を積載し${targetBase.short}へ出港。`);
          }
          // 空船出港しない: 積出拠点に物資が貯まるまで停泊して待つ
          if (!loaded.length && legResources?.length
            && (logi.getFleetUsedCargoWeight ? logi.getFleetUsedCargoWeight(fleet) : 0) <= 10) {
            fleet.dockedBaseId = originBase.id;
            ac.departedTurn = curTurn;
            return;
          }
        }
        ac.departedTurn = curTurn; fleet.dockedBaseId = null; fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat,fleet.lon],[targetBase.lat,targetBase.lon]) || [[targetBase.lat,targetBase.lon]];
        return;
      }

      if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) {
        // 空船で積出港にも揚陸港にもいない場合は、揚陸港ではなく積出港へ向かう
        const cargoTotal = Object.values(fleet.cargoLoad || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
        const legResources = ac.phase === 'return' ? ac.returnResources : ac.outboundResources;
        const dest = (cargoTotal <= 10 && legResources?.length) ? originBase : targetBase;
        fleet.dockedBaseId = null; fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat,fleet.lon],[dest.lat,dest.lon]) || [[dest.lat,dest.lon]];
      }
    });
    strategicState.autoConvoys = strategicState.autoConvoys.filter((ac) => ac.active || ac.suspended);
  }

  // === 隘路通知の集約: 原料不足拠点・鉄道容量逼迫・陸路繰越を参謀報告へまとめる ===
  function collectLogisticsBottlenecks(strategicState) {
    const playerSide = strategicState?.playerSide || 'JP';
    const railItems = [];
    const baseItems = [];
    // 鉄道容量・繰越を最優先で報告する（原料不足の羅列に埋もれさせない）
    const hist = global.SolomonHistorical;
    if (hist?.railUsageInfo) {
      const baseMap = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
      (hist.allRailwayDefs?.(strategicState) || []).forEach((rw) => {
        const info = hist.railUsageInfo(strategicState, rw.id, playerSide);
        if (info.capacity > 0 && info.ratio >= 0.9) {
          const a = baseMap.get(rw.from), b = baseMap.get(rw.to);
          if (a?.owner === playerSide || b?.owner === playerSide) {
            railItems.push({ kind: 'railCapacity', priority: 0, ratio: info.ratio, text: `${a?.short || rw.from}―${b?.short || rw.to}鉄道: 容量${Math.round(info.ratio * 100)}%使用` });
          }
        }
      });
      railItems.sort((x, y) => y.ratio - x.ratio);
    }
    (strategicState?.landConvoys || []).filter((lc) => lc.active && lc.owner === playerSide && (lc.backlog || 0) > 0)
      .forEach((lc) => railItems.push({ kind: 'railBacklog', priority: 1, text: `${lc.name}: 路線容量不足で${lc.backlog}繰越` }));
    // 拠点ごとに原料不足・糧食・弾薬を1件へ集約する
    (strategicState?.bases || []).filter((b) => b.owner === playerSide).forEach((b) => {
      const labels = [...new Set(Object.values(b.industryStatus || {})
        .filter((st) => st?.shortageLabel && (st.ratio ?? 1) < 0.99)
        .map((st) => st.shortageLabel))];
      const garrison = (b.groundUnits || []).filter((u) => u.owner === playerSide).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      if (garrison >= 1000 && (b.food || 0) < 60) labels.push(`糧食不足（残${Math.round(b.food || 0)}）`);
      if (garrison >= 1000 && (b.ammo || 0) < 40) labels.push(`弾薬不足（残${Math.round(b.ammo || 0)}）`);
      if (labels.length) baseItems.push({ kind: 'shortage', priority: 2, baseId: b.id, text: `${b.short}: ${labels.join('・')}` });
    });
    return [...railItems, ...baseItems];
  }
  function processLogisticsReport(strategicState, logs = []) {
    if (!strategicState || (strategicState.currentTurn || 1) % 10 !== 0) return [];
    const items = collectLogisticsBottlenecks(strategicState);
    if (!items.length) return items;
    const shown = items.slice(0, 6).map((i) => i.text).join('／');
    logs.push(`【兵站隘路報告】${shown}${items.length > 6 ? `（ほか${items.length - 6}件）` : ''}。定期船団・陸路輸送・鉄道自動配分で緩和を図っていますが、不足が続く拠点は航路追加や施設増強をご検討ください。`);
    return items;
  }


  // === 中国軍の調達（輸入・供与・鹵獲） ===
  // 国内生産品は従来通り工場生産。輸入品は港湾支配、供与品は援蒋ルート開閉、
  // 共産党軍の鹵獲品は拠点占領（logistics.captureBase）と限定的な国民党供与で届く。
  const PROCUREMENT_MODE_LABEL = { domestic: '国内生産', import: '輸入購入', aid: '外国供与', capture: '鹵獲' };
  const CN_IMPORT_PORTS = ['shanghai', 'guangzhou', 'qingdao', 'fuzhou', 'shantou', 'hangzhou'];
  function ensureChinaProcurement(strategicState) {
    if (!strategicState.chinaProcurement || typeof strategicState.chinaProcurement !== 'object') strategicState.chinaProcurement = {};
    const cp = strategicState.chinaProcurement;
    if (!cp.credit || typeof cp.credit !== 'object') cp.credit = {};
    ['import', 'aidSU', 'aidUS', 'ccpAid'].forEach((k) => { cp.credit[k] = Number.isFinite(cp.credit[k]) ? Math.max(0, Math.min(2, cp.credit[k])) : 0; });
    if (!cp.totals || typeof cp.totals !== 'object') cp.totals = {};
    if (!cp.deliveredByKey || typeof cp.deliveredByKey !== 'object') cp.deliveredByKey = {};
    if (!cp.status || typeof cp.status !== 'object') cp.status = {};
    return cp;
  }
  const dateAtLeast = (d, ym) => !ym || d.year > ym[0] || (d.year === ym[0] && d.month >= ym[1]);
  const dateAtMost = (d, ym) => !ym || d.year < ym[0] || (d.year === ym[0] && d.month <= ym[1]);
  function procurementCandidates(kind, owner, mode, dateInfo, routeIds = null) {
    const types = kind === 'air' ? (global.SolomonAircraft?.AIRCRAFT_TYPES || {}) : (global.SolomonGround?.GROUND_WEAPON_TYPES || {});
    return Object.entries(types).filter(([, sp]) => {
      const pr = sp.procurement;
      if (!pr || pr.mode !== mode) return false;
      const owners = Array.isArray(sp.owners) && sp.owners.length ? sp.owners : [sp.owner];
      if (!owners.includes(owner)) return false;
      if (!dateAtLeast(dateInfo, pr.from) || !dateAtMost(dateInfo, pr.until)) return false;
      if ((sp.build?.minYear || 1935) > dateInfo.year) return false;
      if (routeIds && pr.routes && !pr.routes.some((r) => routeIds.includes(r))) return false;
      return true;
    }).map(([key, sp]) => ({ key, sp, weight: sp.procurement.weight || 1 }));
  }
  function pickWeighted(cands) {
    if (!cands.length) return null;
    const total = cands.reduce((a, c) => a + c.weight, 0);
    let roll = rngRandom() * total;
    for (const c of cands) { roll -= c.weight; if (roll <= 0) return c; }
    return cands[cands.length - 1];
  }
  function deliverGroundEquipment(strategicState, owner, destBaseIds, key, count) {
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const dest = destBaseIds.map((id) => baseMap.get(id)).find((b) => b && b.owner === owner)
      || (strategicState.bases || []).filter((b) => b.owner === owner && (b.groundUnits || []).some((u) => u.owner === owner && !u.marching))
        .sort((a, b) => (b.population || 0) - (a.population || 0))[0];
    if (!dest) return 0;
    const capOf = (u) => Math.max(24, Math.min(120, Math.round((u.manpower || 0) / 120)));
    const heldOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
    let unit = (dest.groundUnits || []).filter((u) => u.owner === owner && !u.marching && heldOf(u) < capOf(u))
      .sort((a, b) => (b.manpower || 0) - (a.manpower || 0))[0];
    if (!unit) {
      unit = { id: `procure_${owner}_${dest.id}_${(dest.groundUnits || []).length}`, name: owner === 'CCP' ? '鹵獲装備隊' : '輸入・供与装備隊', owner, manpower: 800, organization: 80, equipment: {}, marching: null };
      dest.groundUnits = dest.groundUnits || []; dest.groundUnits.push(unit);
    }
    if (!unit.equipment) unit.equipment = {};
    const cap = capOf(unit);
    const held = heldOf(unit);
    const add = Math.max(0, Math.min(count, cap - held));
    if (add > 0) unit.equipment[key] = (unit.equipment[key] || 0) + add;
    return add;
  }
  function deliverAircraft(strategicState, owner, destBaseIds, key, count) {
    const airApi = global.SolomonAircraft;
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const dest = destBaseIds.map((id) => baseMap.get(id)).find((b) => b && b.owner === owner && (b.airbaseLv || 0) > 0 && b.airType === 'airfield')
      || (strategicState.bases || []).filter((b) => b.owner === owner && (b.airbaseLv || 0) > 0 && b.airType === 'airfield')
        .sort((a, b) => (b.airbaseLv || 0) - (a.airbaseLv || 0))[0];
    if (!dest) return 0;
    airApi?.initBaseAirUnits?.(dest);
    const cap = (dest.airbaseLv || 1) * 24;
    const cur = Object.values(dest.airUnits || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
    const add = Math.max(0, Math.min(count, cap - cur));
    if (add > 0) { dest.airUnits[key] = (dest.airUnits[key] || 0) + add; global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, owner, add); }
    return add;
  }
  function chinaProcurementStatus(strategicState, dateInfo) {
    const baseMap = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const d = dateInfo || { year: strategicState.eraYear || 1935, month: strategicState.eraMonth || 1 };
    const cnPorts = CN_IMPORT_PORTS.filter((id) => baseMap.get(id)?.owner === 'CN');
    const hkOpen = baseMap.get('hong_kong')?.owner === 'UK' && baseMap.get('guangzhou')?.owner === 'CN';
    const atWarJP = global.SolomonHistorical?.isWarPair?.('CN', 'JP', strategicState)
      || (d.year > 1937 || (d.year === 1937 && d.month >= 7));
    // 平時は港湾数比例、開戦後は沿岸封鎖で大きく細り、港を全て失えば停止。香港経由は広州保持が条件。
    const importFactor = cnPorts.length === 0 && !hkOpen ? 0
      : atWarJP ? Math.min(0.4, 0.12 * cnPorts.length + (hkOpen ? 0.15 : 0))
      : Math.min(1, 0.35 + 0.18 * cnPorts.length + (hkOpen ? 0.1 : 0));
    const routeActive = (id) => Boolean(strategicState.aidRoutes?.[id]?.active && !strategicState.aidRoutes?.[id]?.blocked);
    const suRoutes = routeActive('aid_northwest') ? ['aid_northwest'] : [];
    const usRoutes = ['aid_hk_canton', 'aid_indochina', 'aid_burma_road', 'aid_hump_airlift'].filter(routeActive);
    return { cnPorts, hkOpen, atWarJP, importFactor, suRoutes, usRoutes,
      chongqingCN: baseMap.get('chongqing')?.owner === 'CN', yananCCP: baseMap.get('yanan')?.owner === 'CCP' };
  }
  function processChinaProcurement(strategicState, dateInfo, _logs = []) {
    if (!strategicState || !dateInfo) return null;
    const cp = ensureChinaProcurement(strategicState);
    const st = chinaProcurementStatus(strategicState, dateInfo);
    cp.status = { importFactor: st.importFactor, cnPorts: st.cnPorts, hkOpen: st.hkOpen, suRoutes: st.suRoutes, usRoutes: st.usRoutes, year: dateInfo.year, month: dateInfo.month };
    if (!st.chongqingCN && !(strategicState.bases || []).some((b) => b.owner === 'CN')) return cp;
    const record = (channel, kind, pick, delivered) => {
      if (!pick || delivered <= 0) return;
      cp.totals[channel] = (cp.totals[channel] || 0) + delivered;
      cp.deliveredByKey[pick.key] = (cp.deliveredByKey[pick.key] || 0) + delivered;
    };
    // 輸入購入（陸上＋航空）。契約の定期納入としてクレジットが貯まったら1ロット届く。
    if (st.importFactor > 0) {
      cp.credit.import = Math.min(2, cp.credit.import + 0.055 * st.importFactor);
      while (cp.credit.import >= 1) {
        const ground = procurementCandidates('ground', 'CN', 'import', dateInfo);
        const air = procurementCandidates('air', 'CN', 'import', dateInfo);
        const useAir = air.length && (!ground.length || rngRandom() < 0.3);
        const pick = pickWeighted(useAir ? air : ground);
        if (!pick) { cp.credit.import = 0; break; }
        const lot = Math.max(1, Math.round((pick.sp.build?.lotSize || 4) * 0.75));
        const delivered = useAir
          ? deliverAircraft(strategicState, 'CN', ['nanjing', 'guangzhou', 'wuhan', 'chongqing'], pick.key, Math.min(6, lot))
          : deliverGroundEquipment(strategicState, 'CN', ['nanjing', 'guangzhou', 'wuhan', 'chongqing'], pick.key, lot);
        if (delivered <= 0) { cp.credit.import = Math.min(cp.credit.import, 0.99); break; }
        cp.credit.import -= 1; record('import', useAir ? 'air' : 'ground', pick, delivered);
      }
    }
    // ソ連供与（西北ルート）。航空機は既存の援蒋ルート処理が届けるため、ここでは陸上装備を届ける。
    if (st.suRoutes.length && dateAtLeast(dateInfo, [1937, 11])) {
      cp.credit.aidSU = Math.min(2, cp.credit.aidSU + 0.07);
      while (cp.credit.aidSU >= 1) {
        const pick = pickWeighted(procurementCandidates('ground', 'CN', 'aid', dateInfo, st.suRoutes));
        if (!pick) { cp.credit.aidSU = 0; break; }
        const delivered = deliverGroundEquipment(strategicState, 'CN', ['lanzhou', 'xian', 'chongqing'], pick.key, pick.sp.build?.lotSize || 4);
        if (delivered <= 0) { cp.credit.aidSU = Math.min(cp.credit.aidSU, 0.99); break; }
        cp.credit.aidSU -= 1; record('aidSU', 'ground', pick, delivered);
      }
    }
    // 米英供与（香港・仏印・ビルマ・ハンプ）。航空機は既存処理、陸上装備はここで届ける。
    if (st.usRoutes.length) {
      const humpOnly = st.usRoutes.length === 1 && st.usRoutes[0] === 'aid_hump_airlift';
      cp.credit.aidUS = Math.min(2, cp.credit.aidUS + (humpOnly ? 0.04 : 0.065));
      while (cp.credit.aidUS >= 1) {
        const pick = pickWeighted(procurementCandidates('ground', 'CN', 'aid', dateInfo, st.usRoutes));
        if (!pick) { cp.credit.aidUS = Math.min(cp.credit.aidUS, 0.99); break; }
        const delivered = deliverGroundEquipment(strategicState, 'CN', ['kunming', 'chongqing', 'guangzhou'], pick.key, pick.sp.build?.lotSize || 4);
        if (delivered <= 0) { cp.credit.aidUS = Math.min(cp.credit.aidUS, 0.99); break; }
        cp.credit.aidUS -= 1; record('aidUS', 'ground', pick, delivered);
      }
    }
    // 国民党から共産党への限定的供与（統一戦線期）。鹵獲が主で、これは補助。
    const cnCcpWar = global.SolomonHistorical?.isWarPair?.('CN', 'CCP', strategicState);
    if (st.yananCCP && !cnCcpWar && dateAtLeast(dateInfo, [1937, 9]) && dateAtMost(dateInfo, [1940, 12])) {
      cp.credit.ccpAid = Math.min(2, cp.credit.ccpAid + 0.015);
      while (cp.credit.ccpAid >= 1) {
        const pick = pickWeighted(procurementCandidates('ground', 'CCP', 'capture', dateInfo));
        if (!pick) { cp.credit.ccpAid = 0; break; }
        const delivered = deliverGroundEquipment(strategicState, 'CCP', ['yanan'], pick.key, Math.min(4, pick.sp.build?.lotSize || 4));
        if (delivered <= 0) { cp.credit.ccpAid = Math.min(cp.credit.ccpAid, 0.99); break; }
        cp.credit.ccpAid -= 1; record('ccpAid', 'ground', pick, delivered);
      }
    }
    return cp;
  }
  function chinaProcurementSummary(strategicState) {
    const cp = ensureChinaProcurement(strategicState);
    const st = chinaProcurementStatus(strategicState);
    const portNames = st.cnPorts.map((id) => (strategicState.bases || []).find((b) => b.id === id)?.short || id);
    const routeName = (id) => global.SolomonStrategicWorld?.AID_CHIANG_ROUTES?.find((r) => r.id === id)?.short || id;
    return {
      importText: st.importFactor <= 0 ? '停止（輸入港を喪失）'
        : `納入中（係数${Math.round(st.importFactor * 100)}%・港湾: ${portNames.join('・') || 'なし'}${st.hkOpen ? '・香港経由可' : ''}${st.atWarJP ? '・沿岸封鎖で細り' : ''}）`,
      suText: st.suRoutes.length ? `納入中（${st.suRoutes.map(routeName).join('・')}）` : '停止（西北ルート遮断／未開始）',
      usText: st.usRoutes.length ? `納入中（${st.usRoutes.map(routeName).join('・')}）` : '停止（援蒋ルート遮断／未開始）',
      totals: cp.totals, deliveredByKey: cp.deliveredByKey,
      modeLabel: PROCUREMENT_MODE_LABEL
    };
  }

  const transportExports = {
    processAidChiangRoutes, processChinaProcurement, chinaProcurementSummary, chinaProcurementStatus, PROCUREMENT_MODE_LABEL, processRailwayNetworkDistribution,
    findLandTransportPath, createLandConvoyRoute, removeLandConvoyRoute, processLandConvoyRoutes,
    createAutoConvoyRoute, removeAutoConvoyRoute, processAutoConvoyRoutes,
    collectLogisticsBottlenecks, processLogisticsReport
  };
  global.SolomonStrategicTransport = transportExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, transportExports);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, transportExports);
})(window);
