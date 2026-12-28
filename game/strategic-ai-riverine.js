// AI河川艦隊分離: game/strategic-ai.js から切り出し（2026-12-28 保守性・軽量化）。
// 読み込み順: strategic-ai.js の直前、戦略ページのみ（戦術ページは
// strategic-ai 自体を読まない）。strategic-ai 側は読み込み時の分割代入で
// 同一参照を受け取り、従来の公開API名（SolomonStrategicAI.fleetHasRiverineShips /
// runAiRiverineFleetSeparation）を維持する（本ファイルの同梱が欠けると
// strategic-ai 自体が読み込めないため、push時の同梱確認が必須）。
// 分離ロジック自体は切り出し前と逐語同一で、動作・バランスは不変。
(function(global) {
  const getLogi = () => global.SolomonLogistics || {};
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
      if (roles.some((r) => global.SolomonConstants.CARRIER_ROLES.includes(r))) return 'CV';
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
          intel.estimatedTopCategory = null; intel.estimatedTopLabel = '';
          intel.closeVisual = false;
          if (intel.estimatedCount > 0) {
            // 按分後の規模帯を記録し、旧セーブ補完で推定が消えないようにする
            intel.estimatedSizeBand = logi.fleetSizeBand?.(intel.estimatedCount)?.label
              || intel.estimatedSizeBand || '中';
            if ((intel.detailLevel || 0) <= 1) {
              intel.estimatedCount = { '小': 2, '中': 7, '大': 15, '特大': 24 }[intel.estimatedSizeBand] || intel.estimatedCount;
              intel.headingDeg = null; intel.headingText = '針路不明';
              intel.estSpeedKt = null; intel.estSpeedBand = '';
            }
          }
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

  global.SolomonStrategicAIRiverine = {
    fleetHasRiverineShips, RIVERINE_HOME_RETRY_TURNS, runAiRiverineFleetSeparation
  };
})(window);
