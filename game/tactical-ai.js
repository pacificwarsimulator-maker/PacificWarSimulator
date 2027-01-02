(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};

  const SUB_PATROL_ANCHORS = {
    us_sub_s38: [-7.25, 156.25], us_sub_s44: [-5.60, 153.45],
    jp_sub_i11: [-10.35, 162.55], jp_sub_i15: [-10.60, 162.70], jp_sub_i17: [-10.10, 162.25],
    jp_sub_i19: [-10.85, 162.85], jp_sub_i26: [-11.45, 163.55], jp_sub_i33: [-9.35, 163.58]
  };

  // 直掩配分率（capBaseRatio／capAlertRatio）の定義（再監査2027-01-01）:
  // 常時滞空している直掩機の割合ではなく、直掩任務への割当
  // （滞空＋甲板待機＋交代予備）の割合。分母は用途ごとに違う:
  // 護衛配分は「稼働戦闘機＋飛行中護衛機」に対する留保割合、
  // 到達時迎撃はその時点で残る稼働戦闘機×配分率（最大24機）、
  // 防空常設命令の緊急発進は配分率を除いた残りがプールになる
  // （配分率を上げるほど護衛と緊急発進は減り、到達時迎撃は増える）。
  // 1942年8月の史実水準は割当で米約0.44（16/36）・日約0.33（9/27）、
  // 滞空のみでは米約0.22・日約0.11。FDO・輪型陣が増やすのは機数では
  // なく迎撃の位置取りと対空火力の集中のため、配分率への加算は
  // 付けず、質の補正（capMul）側だけに効かせる。
  function getEraDoctrineProfile(aiSide, eraYear = 1942, factionState = null) {
    const isAllies = getLogi().getAllianceKey?.(aiSide) === 'ALLIES';
    const unlockedTechs = Array.isArray(factionState?.unlockedTechs)
      ? factionState.unlockedTechs : [];
    const unlockedDocs = Array.isArray(factionState?.unlockedDoctrines)
      ? factionState.unlockedDoctrines : [];

    if (eraYear <= 1938) {
      return isAllies
        ? { eraStage: 'prewar_gunline', capBaseRatio: 0.40, capAlertRatio: 0.52, cvStandOffMinNm: 120, cvStandOffMaxNm: 200, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: true }
        : { eraStage: 'prewar_decisive', capBaseRatio: 0.32, capAlertRatio: 0.42, cvStandOffMinNm: 115, cvStandOffMaxNm: 195, nightAggression: true, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.32, preferBigGunSurface: true };
    }
    if (eraYear <= 1941) {
      return isAllies
        ? { eraStage: 'early_carrier', capBaseRatio: 0.48, capAlertRatio: 0.62, cvStandOffMinNm: 145, cvStandOffMaxNm: 225, nightAggression: false, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.35, preferBigGunSurface: false }
        : { eraStage: 'kidobutai_peak', capBaseRatio: 0.35, capAlertRatio: 0.48, cvStandOffMinNm: 150, cvStandOffMaxNm: 245, nightAggression: true, seekSurfaceDay: false, strictRadioSilence: true, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.30, preferBigGunSurface: false };
    }

    const hasRadarDoctrine = unlockedDocs.includes('us_doc_radar_gunnery') || unlockedTechs.includes('us_cxam_sg_radar');

    return isAllies
      ? { eraStage: eraYear >= 1944 ? 'late_fast_carrier' : 'solomon_attrition', capBaseRatio: 0.56, capAlertRatio: eraYear >= 1944 ? 0.78 : 0.66, cvStandOffMinNm: 170, cvStandOffMaxNm: 255, nightAggression: false, nightRadarEngage: hasRadarDoctrine, seekSurfaceDay: true, strictRadioSilence: false, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.36, preferBigGunSurface: false }
      : { eraStage: eraYear >= 1944 ? 'late_defensive' : 'solomon_night_attrition', capBaseRatio: 0.38, capAlertRatio: 0.50, cvStandOffMinNm: 155, cvStandOffMaxNm: 245, nightAggression: true, nightRadarEngage: unlockedTechs.includes('jp_radar_mark21'), seekSurfaceDay: false, strictRadioSilence: true, strikeConfidenceMinLv: 1, retreatFuelThreshold: 0.32, preferBigGunSurface: false };
  }

  // runEnemyAI の通信傍受（SIGINT）判定。探知可否の抽選は従来どおり
  // 乱数を使うが、方位・距離誤差は決定的誤差（年代・局Lv・
  // sigintBonus連動）で引き、ゲーム乱数を消費しない
  // （真値漏れ是正第3段階2027-01-01）。AI判断は推定方位・推定位置のみ。
  function collectSigintFixes(logi, aiBases, allEnemyFleets, aiSide, aiFact, mem, turn, eraYear = 1942) {
  const sigintBases = aiBases.filter((b) => (b.facilities?.radar?.lv || 0) >= 1 || (b.facilities?.df?.lv || 0) >= 1);
  const sigintFixes = [];
  const aiSigintProb = Math.min(0.88, 0.55 + (aiFact?.techBonuses?.sigintBonus || 0));
  allEnemyFleets.forEach((ef) => {
    if (ef.radioSilence !== false || ef.intel?.[aiSide]?.visible) return;
    const hits = sigintBases
      .map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) }))
      .filter((x) => x.d <= 360 + (x.b.airbaseLv || 0) * 80 + (x.b.facilities?.df?.lv || 0) * 160)
      .sort((a, b) => a.d - b.d).slice(0, 2)
      .filter((x) => rngRandom() < Math.min(0.8, aiSigintProb + (x.b.facilities?.df?.lv || 0) * 0.07));
    if (hits.length) {
      const origin = hits[0].b;
      const crossFixed = hits.length >= 2;
      const dfLv = Math.max(...hits.map((x) => x.b.facilities?.df?.lv || 0));
      const est = logi.sigintBearingEstimate
        ? logi.sigintBearingEstimate({
          fleetKey: ef.id || ef.short || 'fleet', observer: aiSide,
          stationKey: origin.id || origin.short || 'df', turn, eraYear,
          dfLv, sigintBonus: aiFact?.techBonuses?.sigintBonus || 0,
          reconDoctrine: aiFact?.reconDoctrine, crossFixed,
          trueBearingDeg: logi.calcBearingDeg(origin.lat, origin.lon, ef.lat, ef.lon),
          trueDistNm: hits[0].d })
        : { bearingDeg: logi.calcBearingDeg(origin.lat, origin.lon, ef.lat, ef.lon),
            distNm: crossFixed ? hits[0].d : null };
      const brg = est.bearingDeg;
      // 単局は距離不明のため索敵の目安として240nm先を推定海面とする
      // （真距離は使わない）。交会は推定距離を使う。
      const estPt = logi.calcDestinationPoint(origin.lat, origin.lon, brg,
        crossFixed && Number.isFinite(est.distNm) ? est.distNm : 240);
      sigintFixes.push({ origin, bearingDeg: brg, estLat: estPt[0], estLon: estPt[1],
        crossFixed, estDistNm: crossFixed ? est.distNm : null,
        maxBearingErrDeg: est.maxBearingErrDeg ?? null });
      Object.assign(mem, { lastSigintBearing: brg, lastSigintOrigin: { lat: origin.lat, lon: origin.lon }, lastSigintTurn: turn });
    }
  });
    return sigintFixes;
  }

  // runEnemyAI の敵艦隊認識（索敵情報からの推定接触）生成。
  function buildPerceivedContacts(logi, allEnemyFleets, aiSide, turn) {
    return allEnemyFleets.map((ef) => {
    const intel = ef.intel?.[aiSide];
    if (!intel || typeof intel !== 'object'
      || (!intel.visible && !intel.everSpotted)) return null;
    // 改竄・破損セーブの接触データで例外死しない（監査2027-01-01）:
    // 艦種推定は文字列だけ、座標・時刻・速力は有限値だけを有効とする。
    // 座標が読めない接触は方位・距離の判断材料にできないため落とす。
    const lv = Number.isFinite(intel.detailLevel)
      ? Math.max(1, Math.min(3, intel.detailLevel)) : 1;
    const rolesStr = typeof intel.estimatedRoles === 'string'
      ? intel.estimatedRoles : '';
    const ageTurns = Number.isFinite(intel.lastTurn)
      ? Math.max(0, turn - intel.lastTurn) : 0;
    let estLat = intel.lastLat, estLon = intel.lastLon;
    if (!Number.isFinite(estLat) || !Number.isFinite(estLon)
      || Math.abs(estLat) > 90) return null;
    if (!intel.visible && ageTurns > 0 && Number.isFinite(intel.headingDeg)) {
      const estSpeedKt = Number.isFinite(intel.estSpeedKt)
        ? Math.max(0, Math.min(60, intel.estSpeedKt)) : 18;
      [estLat, estLon] = logi.calcDestinationPoint(intel.lastLat, intel.lastLon, intel.headingDeg, Math.min(180, ageTurns * estSpeedKt));
    }
    const perceivesCv = lv >= 2 && rolesStr.includes('空母');
    const perceivesBb = lv >= 2 && rolesStr.includes('戦艦');
    // 推定内訳（誤認込み）だけを読む。巡洋艦は重巡・軽巡の双方、補助艦も輸送として読む
    const perceivesCa = lv >= 2 && ['重巡', '軽巡', '巡洋艦', '特設巡', '水母'].some((s) => rolesStr.includes(s));
    const perceivesTp = lv >= 2 && ['輸送', '油槽船', '補助', '工作艦', '給糧艦', '特殊船', '特水母', '潜母'].some((s) => rolesStr.includes(s));
    // 精度1は規模帯の代表値だけ（艦種は読まない）
    const estCount = Number.isFinite(intel.estimatedCount)
      && intel.estimatedCount > 0
      ? Math.min(200, intel.estimatedCount) : 3;
    return {
      fleetRef: ef, visible: Boolean(intel.visible), ageTurns, lv, estLat, estLon,
      headingDeg: Number.isFinite(intel.headingDeg) ? intel.headingDeg : null,
      perceivesCv, perceivesBb, perceivesCa, perceivesTp,
      // 潜水艦と分かるのは艦種概算が取れるlv2以上だけ（lv1の艦影・聴音反応で
      // 真値の艦隊種別を読まない。2026-12-26）
      perceivesSub: lv >= 2 && rolesStr.includes('潜水艦'),
      hasHeavyArmor: perceivesBb || perceivesCa, estCount,
      threatScore: (perceivesCv ? 130 : 0) + (perceivesBb ? 80 : 0) + (perceivesTp ? 65 : 0) + (perceivesCa ? 50 : 0) + estCount * 7
    };
  }).filter(Boolean);
  }

  // 地上進撃AI（戦術、両陣営共通。2026-12-31）: 橋頭堡から陸路で
  // つながる交戦中の敵拠点への進撃を、推定守備・守備残留・補給・
  // 行軍時間・残り時間で判断する。条件を満たしても即日は動かず、
  // 進撃準備（個性で長さが変わる）を経てから行軍を開始する。
  // 満たさなければ橋頭堡を保持し、補給・組織が崩れて敵の推定兵力が
  // 圧倒的な場合は隣接する自軍・同盟拠点へ撤収する。中立拠点への
  // 進出は宣戦・中立侵犯の判断が別系統のためAIでは行わない。
  // 判断材料は自軍状態と推定だけ（敵の正確な兵力は読まない）。
  function runAiGroundAdvance(battleState, aiSide, options = {}) {
    const logi = getLogi();
    const groundApi = global.SolomonGround;
    const logs = options.logs || [];
    if (!battleState || !aiSide || !groundApi?.evaluateGroundAdvancePlan
      || !groundApi?.startLandMarch || !groundApi?.landMarchQuote) return 0;
    const turn = options.turn || battleState.currentTurn || 1;
    const eraYear = options.eraYear || battleState.eraYear || 1942;
    const eraMonth = options.eraMonth || battleState.eraMonth || 8;
    const personality = options.personality || {};
    const viewerSide = options.viewerSide || battleState.playerSide || 'JP';
    const strategicTurn = options.strategicTurn
      || global.SolomonConstants?.strategicTurnFromHourBase?.(
        battleState.timeBaseHour, battleState.currentTurn || turn) || turn;
    const maxTurn = battleState.maxTurn
      || global.SolomonConstants?.TACTICAL_MAX_TURN || 72;
    const remainingHours = Math.max(0, maxTurn - turn);
    if (!battleState.aiGroundAdvance) battleState.aiGroundAdvance = {};
    if (!battleState.aiGroundAdvance[aiSide]) {
      battleState.aiGroundAdvance[aiSide] = { prep: {}, decisions: {}, launched: [], cooldownUntilTurn: 0 };
    }
    const state = battleState.aiGroundAdvance[aiSide];
    if (!state.prep) state.prep = {};
    if (!state.decisions) state.decisions = {};
    if (!Array.isArray(state.launched)) state.launched = [];
    if (!Array.isArray(state.history)) state.history = [];
    const recordHistory = (entry) => {
      state.history.push(entry);
      if (state.history.length > 200) state.history.splice(0, state.history.length - 200);
    };
    const biasMul = global.SolomonStrategicAI?.aiEstimateBiasMul?.(personality) ?? 1;
    const estimatedDefMenOf = (base) => {
      const est = logi.estimateBaseForObserver?.(base, aiSide, strategicTurn);
      if (!est) return 1000; // 推定が取れない場合は中規模とみなす（正確値へ落とさない）
      return Math.round((est.defMen * (1 + 0.25 * (est.uncertainty || 0))
        + (est.uncertainty || 0) * 150) * biasMul);
    };
    const isMarchEligible = (u) => {
      if (!u || u.owner !== aiSide || u.marching || !(u.manpower > 0)) return false;
      const cat = u.category || '';
      if (['engineer', 'coastalArtillery', 'antiAir', 'logistics',
        'recon', 'signals', 'medical', 'security'].includes(cat)) return false;
      if (['infantry', 'armor', 'artillery'].includes(cat)) return true;
      const prof = groundApi.getUnitBranchProfile?.(u);
      return Boolean(prof && (prof.isScreenBranch
        || prof.dominantBranch === 'artillery'));
    };
    const friendlyToViewer = aiSide === viewerSide
      || Boolean(logi.isAlliedFaction?.(aiSide, viewerSide));
    let launched = 0;
    const origins = (battleState.bases || []).filter((b) => !b.groundBattle?.active
      && (b.owner === aiSide || logi.isAlliedFaction?.(b.owner, aiSide)
        || b.accessOwner === aiSide)
      && (b.groundUnits || []).some(isMarchEligible));
    for (const base of origins) {
      if (launched >= 1) break; // 1回の判断で1軸まで（各個投入の防止）
      const eligible = (base.groundUnits || []).filter(isMarchEligible);
      const ownMen = eligible.reduce((a, u) => a + (u.manpower || 0), 0);
      if (ownMen <= 0) continue;
      const orgPct = eligible.reduce((a, u) => a + (u.orgPct ?? 100) * (u.manpower || 0), 0)
        / Math.max(1, ownMen);
      const routes = (base.landRoutes || []).map((lr) => ({
        lr, dst: (battleState.bases || []).find((b) => b.id === lr.to)
      })).filter((x) => x.dst);
      const enemyRoutes = routes.filter(({ dst }) => !dst.groundBattle?.active
        && logi.areFactionsAtWar?.(dst.owner, aiSide, eraYear, eraMonth));
      const retreatRoutes = routes.filter(({ dst }) => dst.owner === aiSide
        || logi.isAlliedFaction?.(dst.owner, aiSide) || dst.accessOwner === aiSide);
      const retreatRoute = retreatRoutes[0] || null;
      const adjacentThreatMen = enemyRoutes.length
        ? Math.max(...enemyRoutes.map(({ dst }) => estimatedDefMenOf(dst))) : 0;
      // すでに同じ目標へ行軍中なら重ねて命令しない
      const marchingTo = new Set((base.groundUnits || [])
        .filter((u) => u.owner === aiSide && u.marching)
        .map((u) => u.marching.toBaseId));
      for (const { dst } of enemyRoutes) {
        if (launched >= 1 || marchingTo.has(dst.id)) continue;
        const quote = groundApi.landMarchQuote(base, dst.id,
          eligible.map((u) => u.id), battleState, aiSide);
        if (!quote?.ok) continue;
        // 判断の兵力は実際に投入可能な部隊（地形通行可・組織45以上）で数える。
        // 通行不能な重要塞砲部隊や組織崩壊部隊を数えると、必要兵力未満の
        // 部分行軍や永久に発動しない進撃判断になる（監査2026-12-31）。
        const deployable = (quote.movable || []).filter((u) => (u.orgPct ?? 100) >= 45);
        const deployableMen = deployable.reduce((a, u) => a + (u.manpower || 0), 0);
        const key0 = `${base.id}>${dst.id}`;
        const prepElapsed = Number.isFinite(state.prep[key0]?.sinceTurn)
          ? Math.max(0, turn - state.prep[key0].sinceTurn) : 0;
        const plan = groundApi.evaluateGroundAdvancePlan({
          ownMen: deployableMen, estimatedDefMen: estimatedDefMenOf(dst),
          preparationElapsedHours: prepElapsed,
          estHours: quote.estHours, remainingHours,
          food: base.food, ammo: base.ammo,
          supplyEff: quote.terrain?.supplyEff ?? 1,
          orgPct: deployableMen > 0
            ? deployable.reduce((a, u) => a + (u.orgPct ?? 100) * (u.manpower || 0), 0) / deployableMen
            : orgPct,
          personality, adjacentThreatMen,
          hasRetreatRoute: Boolean(retreatRoute)
        });
        const key = key0;
        if (state.decisions[key]?.decision !== plan.decision) {
          recordHistory({ kind: 'decision', key, decision: plan.decision, turn,
            reasons: plan.reasons });
        }
        state.decisions[key] = { decision: plan.decision, turn,
          ownMen: plan.ownMen, estimatedDefMen: plan.estimatedDefMen,
          needMen: plan.needMen, availableMen: plan.availableMen,
          estHours: plan.estHours, preparationHours: plan.preparationHours,
          reasons: plan.reasons };
        if (plan.decision === 'withdraw' && retreatRoutes.length) {
          const ids = eligible.map((u) => u.id);
          for (const retreat of retreatRoutes) {
            const r = groundApi.startLandMarch(base, retreat.dst.id, ids,
              battleState, aiSide);
            if (!r?.ok) continue;
            launched++;
            state.launched.push({ kind: 'withdraw', fromId: base.id,
              toId: retreat.dst.id, turn, men: r.movedMen ?? ownMen, estHours: r.estHours });
            recordHistory({ kind: 'withdraw', key, turn, toId: retreat.dst.id });
            if (friendlyToViewer) {
              logs.push(`【陸路撤収】${base.short}の部隊は補給と組織の崩れのため、${retreat.dst.short}へ撤収を開始しました（約${r.estHours}時間）。`);
            }
            break;
          }
          continue;
        }
        if (plan.decision !== 'advance') {
          if (state.prep[key]) {
            recordHistory({ kind: 'prep-discarded', key, turn, reasons: plan.reasons });
            if (friendlyToViewer) {
              logs.push(`【陸路進撃中止】${base.short}から${dst.short}への進撃準備を中止しました（${plan.reasons[0] || '条件が崩れました'}）。`);
            }
          }
          delete state.prep[key];
          continue;
        }
        // 準備の有効期限: 評価できない期間（地上戦中など）が準備時間より
        // 長く続いたら古い準備を破棄し、改めて準備し直す
        if (state.prep[key] && Number.isFinite(state.prep[key].lastSeenTurn)
          && turn - state.prep[key].lastSeenTurn > Math.max(72, plan.preparationHours * 2)) {
          recordHistory({ kind: 'prep-expired', key, turn });
          delete state.prep[key];
        }
        if (state.prep[key]) state.prep[key].lastSeenTurn = turn;
        if ((state.cooldownUntilTurn || 0) > turn) continue;
        if (!Number.isFinite(state.prep[key]?.sinceTurn)) {
          state.prep[key] = { sinceTurn: turn, lastSeenTurn: turn };
          recordHistory({ kind: 'prep-started', key, turn });
          if (friendlyToViewer) {
            logs.push(`【陸路進撃準備】${base.short}の部隊が${dst.short}への進撃準備を始めました（守備を残し、推定守備を上回る兵力と補給を確保）。`);
          }
          continue;
        }
        if (turn - state.prep[key].sinceTurn < plan.preparationHours) continue;
        // 投入兵力は上限まで。部隊を分割し、失敗したら復元する。
        const units = deployable.slice()
          .sort((a, b) => (b.manpower || 0) - (a.manpower || 0));
        const marchIds = [], splits = [];
        let marchMen = 0;
        for (const u of units) {
          if (marchMen >= plan.marchMenCap) break;
          const take = Math.min(u.manpower || 0, plan.marchMenCap - marchMen);
          // 小部隊は丸ごと投入できる。断片は必要兵力へ届く最後の分だけ許す
          if (take < 250 && take < (u.manpower || 0)
            && marchMen + take < plan.needMen) continue;
          const detachment = groundApi.splitGroundDetachment(u, take, turn, 'adv');
          if (!detachment) continue;
          if (!detachment.whole) {
            base.groundUnits.push(detachment.unit);
            splits.push({ from: u, det: detachment.unit });
          }
          marchIds.push(detachment.unit.id);
          marchMen += detachment.unit.manpower || 0;
        }
        const rollback = () => {
          splits.forEach(({ from, det }) => {
            groundApi.restoreGroundDetachment(from, det);
            base.groundUnits = base.groundUnits.filter((x) => x !== det);
          });
        };
        if (marchMen < plan.needMen || !marchIds.length) { rollback(); continue; }
        const r = groundApi.startLandMarch(base, dst.id, marchIds, battleState, aiSide);
        if (!r?.ok) { rollback(); continue; }
        launched++;
        delete state.prep[key];
        state.cooldownUntilTurn = turn + 24;
        state.launched.push({ kind: 'advance', fromId: base.id, toId: dst.id,
          turn, men: r.movedMen ?? marchMen, estHours: r.estHours,
          terrainLabel: r.terrainLabel });
        recordHistory({ kind: 'advance', key, turn });
        if (friendlyToViewer) {
          logs.push(`【陸路進撃】${base.short}から${dst.short}へ陸路進撃を開始しました（投入約${r.movedMen ?? marchMen}名・${r.terrainLabel}・約${r.estHours}時間）。`);
        } else if (dst.owner === viewerSide
          || logi.isAlliedFaction?.(dst.owner, viewerSide)) {
          logs.push(`【敵部隊接近】敵陸上部隊が${dst.short}方面へ進撃を開始した模様です（規模不明）。`);
        }
      }
    }
    return launched;
  }

  function runEnemyAI(battleState, info = null, options = null) {
    const airOnly = Boolean(options?.airOnly);
    const logi = getLogi();
    const airApi = global.SolomonAircraft, shipApi = global.SolomonShips, mapApi = global.SolomonMap, treeApi = global.SolomonTechTree;
    const logs = [], combatMarkers = [];
    if (!battleState || !airApi || !shipApi) return { logs, combatMarkers };

    const playerSide = battleState.playerSide || 'JP';
    // 委任解決では自軍AIを回すため playerSide を一時反転する。ログの
    // 表示判定と表示マスクは実プレイヤー側で評価する（反転したままだと
    // 自軍の砲撃・上陸ログが敵視点でマスクされ、敵守備の正確値が
    // 自軍ログへ入る。監査2026-12-29）
    const viewerSide = options?.viewerSide || options?.delegatedPlayerSide
      || playerSide;
    // 改竄・破損セーブの年・月・時刻で交戦判定やドクトリンが
    // 全て不成立にならないよう、読込側（createBattleState）と
    // 同じ範囲へ丸める（監査2027-01-01）。戦略経路のhourTurnは
    // 大きい値が正しいため時刻の上限は付けない。
    const clampInt = (v, lo, hi, fallback) => {
      const n = Number(v);
      return Number.isFinite(n)
        ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
    };
    const rawTurn = Number(options?.turnOverride ?? battleState.currentTurn);
    const turn = Number.isFinite(rawTurn) && rawTurn > 0
      ? Math.floor(rawTurn) : 1;
    const eraYear = clampInt(battleState.eraYear, 1935, 1949, 1942);
    const eraMonth = clampInt(battleState.eraMonth, 1, 12, 8);
    const asArray = (v) => (Array.isArray(v) ? v : []);
    // 拠点・艦隊・飛行隊リスト自体の型改竄でも例外死しない。
    // 正常な状態では配列を差し替えない。
    ['bases', 'fleets', 'airFlights'].forEach((k) => {
      if (!Array.isArray(battleState[k])
        || battleState[k].some((x) => !x || typeof x !== 'object')) {
        battleState[k] = asArray(battleState[k])
          .filter((x) => x && typeof x === 'object');
      }
    });
    const phase = info?.phase || logi.getTurnInfo?.(turn, battleState.maxTurn)?.phase || 'day';
    const isDayOrTwilight = phase !== 'night';
    // 研究進行は戦略ターン本体のみ（航空時間刻みでの二重進行を廃止）

    const allFactions = logi.ALL_FACTIONS || global.SolomonConstants.ALL_FACTIONS;
    // 既定の離脱海域はソロモン短シナリオ用。戦略海戦で海域定義が
    // 欠けてもソロモンの固定座標を代用しない（監査2027-01-01）。
    const defaultExitZones = (!battleState.encounter
      && ['short_1942_08_24', 'solomon_1942_08']
        .includes(battleState.scenarioId || 'solomon_1942_08'))
      ? (logi.DEFAULT_WITHDRAWAL_ZONES || []) : [];
    const getBaseAvailAvgas = (b) => (typeof b?.avgas === 'number' ? b.avgas : (b?.fuel || 0));

    allFactions.filter((s) => airOnly
      ? (s !== playerSide && (logi.isAlliedFaction?.(s, playerSide)
        || allFactions.some((o) => o !== s && logi.areFactionsAtWar?.(s, o, eraYear, eraMonth))))
      : logi.isEnemyFaction?.(s, playerSide)).forEach((aiSide) => { // AI対AI戦争も発進判断する（真値漏れ4〜6）
      const aiBases = asArray(battleState.bases)
        .filter((b) => b && b.owner === aiSide);
      const aiFleets = asArray(battleState.fleets)
        .filter((f) => f && f.owner === aiSide
          && asArray(f.ships).some((sh) => sh && !sh.sunk));
      if (!aiBases.length && !aiFleets.length) return;

      const aiFact = battleState.factions?.[aiSide] || null;
      const isAllies = logi.getAllianceKey?.(aiSide) === 'ALLIES';
      if (aiFact) treeApi?.ensureFactionProgression?.(aiFact, aiSide, eraYear);
      if (!battleState.aiMemory || typeof battleState.aiMemory !== 'object'
        || Array.isArray(battleState.aiMemory)) battleState.aiMemory = {};
      if (!battleState.aiMemory[aiSide]
        || typeof battleState.aiMemory[aiSide] !== 'object'
        || Array.isArray(battleState.aiMemory[aiSide])) {
        battleState.aiMemory[aiSide] = { lastSigintBearing: null, lastSigintOrigin: null, lastSigintTurn: -99, strikeCooldownUntil: 0, alertLevel: 0 };
      }
      const mem = battleState.aiMemory[aiSide];
      // 改竄・破損セーブの警戒水準で警戒が永久化／二度と立たない
      // 状態にしない（再監査2027-01-01）。
      if (!Number.isFinite(mem.alertLevel)) mem.alertLevel = 0;
      mem.alertLevel = Math.max(0, Math.min(3, mem.alertLevel));
      // 来襲方向からの発進元海面推定（2027-01-01）も型改竄で
      // 索敵方位がNaNにならないよう正規化する。
      if (!mem.raidOriginEst || typeof mem.raidOriginEst !== 'object'
        || Array.isArray(mem.raidOriginEst)
        || !Number.isFinite(mem.raidOriginEst.lat)
        || Math.abs(mem.raidOriginEst.lat) > 90
        || !Number.isFinite(mem.raidOriginEst.lon)
        || !Number.isFinite(mem.raidOriginEst.turn)) {
        mem.raidOriginEst = null;
      } else {
        mem.raidOriginEst.lon = (((mem.raidOriginEst.lon + 540) % 360) - 180);
        mem.raidOriginEst.estCount = Math.max(0, Math.min(600,
          Number(mem.raidOriginEst.estCount) || 0));
      }
      // 発進クールダウン・SIGINT記憶も型改竄・欠落で攻撃発進が
      // 永久に止まらないよう正規化する（監査2027-01-01:
      // strikeCooldownUntil欠落で turn>=undefined が常に偽だった）。
      // クールダウンは発進時に turn+2 までしか立たないため、
      // それを超える未来値は改竄として上限へ寄せる。
      mem.strikeCooldownUntil = Number.isFinite(mem.strikeCooldownUntil)
        ? Math.max(0, Math.min(turn + 2, mem.strikeCooldownUntil)) : 0;
      if (!Number.isFinite(mem.lastSigintTurn)
        || mem.lastSigintTurn > turn) mem.lastSigintTurn = -99;
      if (!Number.isFinite(mem.lastSigintBearing)) {
        mem.lastSigintBearing = null;
      }
      if (!mem.lastSigintOrigin
        || typeof mem.lastSigintOrigin !== 'object'
        || Array.isArray(mem.lastSigintOrigin)
        || !Number.isFinite(mem.lastSigintOrigin.lat)
        || Math.abs(mem.lastSigintOrigin.lat) > 90
        || !Number.isFinite(mem.lastSigintOrigin.lon)) {
        mem.lastSigintOrigin = null;
      } else {
        mem.lastSigintOrigin.lon = (((mem.lastSigintOrigin.lon + 540)
          % 360) - 180);
      }
      const doctrine = getEraDoctrineProfile(aiSide, eraYear, aiFact);
      // AI人間らしさ第1段階: 国家個性（戦略AI側が正本。戦術単独ページでは
      // 中立フォールバック）。委任側（自軍）は偏差半分、同盟国は0.6倍に抑える。
      const delegated = Array.isArray(options?.delegatedOwners)
        && options.delegatedOwners.includes(aiSide);
      const alliedToPlayer = aiSide !== playerSide
        && Boolean(logi.isAlliedFaction?.(aiSide, playerSide));
      const personality = global.SolomonStrategicAI?.aiPersonality?.(
        battleState, aiSide, { eraYear, scale: delegated
          ? (aiSide === options?.delegatedPlayerSide ? 0.5 : 0.6) // 自軍0.5・同盟国0.6
          : alliedToPlayer ? 0.6 : 1 })
        || { aggression: 0, decisive: 0, dispersion: 0, logisticsCare: 0,
          overconfidence: 0, caution: 0, reactionDelay: 0, coordination: 0,
          learningRate: 0.5, prestige: 0, resource: 0, homeland: 0, holdfast: 0, scale: 0 };

      // 敵飛行場の目標選定は推定ビューだけを使う（真値の飛行場Lv・滑走路
      // 被害で候補・スコアを決めない。2026-12-26）。未偵察・期限切れは
      // 規模区分の事前推定と「被害不明」で扱い、既知の飛行場は候補に残す。
      // 拠点intelは戦略ターン単位。戦略経路のturnは時間刻み（hourTurn）のため
      // currentTurnを使う（鮮度が5時間で切れる単位不整合の修正。監査2026-12-26）
      const strategicTurn = global.SolomonConstants.strategicTurnFromHourBase(battleState.timeBaseHour, battleState.currentTurn || turn);
      // 使用権（accessOwner）が自軍・同盟にある拠点は、所有者が
      // 交戦国でも自軍が使える飛行場であり、敵飛行場として
      // 索敵方位・危険圏・攻撃目標に入れない（監査2027-01-01。
      // 例: 仏印進駐後の仏領拠点）。所有者が自軍・同盟・中立に
      // 変わった拠点は交戦判定で外れる。
      const knownEnemyAirBases = asArray(battleState.bases)
        .filter((b) => b && Number.isFinite(b.lat) && Number.isFinite(b.lon)
          && Math.abs(b.lat) <= 90
          && !(b.accessOwner && (b.accessOwner === aiSide
            || logi.isAlliedFaction?.(b.accessOwner, aiSide)))
          && logi.areFactionsAtWar?.(b.owner, aiSide, eraYear, eraMonth)
          && logi.isBaseKnownTo?.(b, aiSide))
        .map((b) => ({ base: b, est: logi.estimateBaseForObserver?.(b, aiSide, strategicTurn) || null }))
        .filter(({ est }) => est && Number.isFinite(est.airbaseLv)
          && est.airbaseLv > 0);
      // 攻撃目標・推定航空圏は滑走路被害推定85以上を外す従来どおり。
      // 索敵の既定方位と警戒哨戒の脅威方向は、被害が大きい飛行場でも
      // 敵方向の手がかりとして knownEnemyAirBases を使う（全候補が
      // 被害で外れると陣営別の固定方位へ戻り後方索敵が再発するため）。
      const enemyAirBases = knownEnemyAirBases
        .filter(({ est }) => est.runwayDamageEst == null
          || est.runwayDamageEst < 85);
      const allEnemyFleets = asArray(battleState.fleets)
        .filter((f) => f
          && logi.areFactionsAtWar?.(f.owner, aiSide, eraYear, eraMonth)
          && asArray(f.ships).some((sh) => sh && !sh.sunk));
      const activeAiFlights = asArray(battleState.airFlights)
        .filter((fl) => fl && fl.owner === aiSide);
      // ソロモン短シナリオ用の待機位置は、ソロモン圏外の戦略海戦では
      // 使わない（圏外の艦隊がソロモンへ向かう欠陥防止）。中心座標が
      // 無い場合はソロモン短シナリオのときだけ圏内とみなす（中心が
      // 欠けた戦略海戦をソロモン扱いすると固定座標へ向かう）。
      // 圏の範囲はソロモン諸島周辺に絞る（トラック・ラバウル・
      // エファテの海戦まで含めると待機位置が数百nm先になる）。
      const tacCenter = battleState.tacticalCenter;
      const isSolomonShort = !battleState.encounter
        && ['short_1942_08_24', 'solomon_1942_08']
          .includes(battleState.scenarioId || 'solomon_1942_08');
      const inSolomonTheater = isSolomonShort
        || (Number.isFinite(tacCenter?.lat) && Number.isFinite(tacCenter?.lon)
          && tacCenter.lat >= -14.5 && tacCenter.lat <= -3.5
          && tacCenter.lon >= 153.5 && tacCenter.lon <= 167.5);

      const perceivedContacts = buildPerceivedContacts(logi, allEnemyFleets, aiSide, turn);
      // 来襲方向からの発進元推定が既知の敵飛行場から離れた海面を指し、
      // 編隊規模も大きい場合は、敵空母がその海面にいる推定接触として
      // 扱う（2027-01-01）。攻撃隊の存在そのものが敵空母の存在を
      // 伝える情報経路であり、警戒・直掩・推定航空圏・索敵に効く。
      // 可視接触ではないため直接の攻撃目標にはならない。既に知覚した
      // 敵空母接触の近傍なら重ねない。
      const raidEstAge = mem.raidOriginEst
        ? turn - mem.raidOriginEst.turn : Infinity;
      if (mem.raidOriginEst && raidEstAge >= 0 && raidEstAge <= 6
        && (mem.raidOriginEst.estCount || 0) >= 15
        && knownEnemyAirBases.every(({ base: eb }) =>
          logi.calcNauticalMiles(mem.raidOriginEst.lat,
            mem.raidOriginEst.lon, eb.lat, eb.lon) > 100)
        && !perceivedContacts.some((c) => c.perceivesCv
          && logi.calcNauticalMiles(mem.raidOriginEst.lat,
            mem.raidOriginEst.lon, c.estLat, c.estLon) <= 120)) {
        perceivedContacts.push({
          fleetRef: { id: 'raid-origin-est' }, visible: false,
          ageTurns: raidEstAge, lv: 1,
          estLat: mem.raidOriginEst.lat, estLon: mem.raidOriginEst.lon,
          headingDeg: null, perceivesCv: true, perceivesBb: false,
          perceivesCa: false, perceivesTp: false, perceivesSub: false,
          hasHeavyArmor: false, estCount: 6, threatScore: 172,
          raidOriginEstimate: true
        });
      }

      const visibleContacts = perceivedContacts.filter((c) => c.visible);
      const recentGhostContacts = perceivedContacts.filter((c) => !c.visible && c.ageTurns <= 5);
      const enemyCvPerceived = perceivedContacts.some((c) => c.perceivesCv && (c.visible || c.ageTurns <= 4));
      // 敵空母脅威を最後に知覚した時刻（2027-01-01）: 正規空母の
      // 飛行場制圧は、敵空母を24時間知覚していない場合に限る材料。
      // 初期値は初回観測時刻とし、開始直後に「脅威なし」とみなさない。
      if (!Number.isFinite(mem.lastEnemyCvThreatTurn)
        || mem.lastEnemyCvThreatTurn > turn) {
        mem.lastEnemyCvThreatTurn = turn;
      }
      // 脅威時刻は「知覚している間」更新する。知覚の定義は可視接触と
      // 4時間以内のゴースト接触（来襲推定ゴースト含む）であり、
      // 24時間の起点は最後に知覚した時刻になる（監査2027-01-01で
      // 探知時刻起点も試したが、正規空母の制圧が早まって増え、
      // 知覚定義ともずれるため採用しない）。
      if (enemyCvPerceived) mem.lastEnemyCvThreatTurn = turn;
      const enemySubPerceived = perceivedContacts.some((c) => c.perceivesSub && (c.visible || c.ageTurns <= 3));

      // 推定航空圏と時刻（輸送・水上任務で共有。AI戦力発揮第2段階
      // 2026-12-29）。既知の敵飛行場（推定規模・推定駐機・推定被害）と
      // 知覚した敵空母の推定位置だけから作り、真値は読まない。
      const hour = Number.isFinite(info?.hour) ? info.hour
        : (logi.getTurnInfo?.(turn, battleState.maxTurn, battleState)?.hour ?? 12);
      const isDark = hour >= 18 || hour <= 4; // 薄暮18時から黎明5時前まで
      const hoursToDusk = hour < 18 ? 18 - hour : 0;
      const darknessHours = 11; // 18時→翌5時
      const radiusMul = Math.max(0.85, Math.min(1.15,
        1 + personality.caution * 0.1 - personality.overconfidence * 0.08));
      const dangerZones = enemyAirBases.map(({ base: eb, est }) => {
        const damageMul = (est.runwayDamageEst || 0) >= 50 ? 0.6 : 1;
        // 水上機基地は陸上飛行場と同格にしない（ツラギ圏が残って
        // 制圧待ち解除が効かなかった。監査2026-12-30）。施設種別は
        // 推定帯 estAirFacilityKind だけを読む（真値漏れ L1）
        const seaplaneMul = est.estAirFacilityKind === 'seaplane' ? 0.55 : 1;
        const scaleRadius = (180 + (est.airbaseLv || 0) * 60
          + Math.min(60, (est.airCount || 0) * 1.2)) * damageMul * radiusMul * seaplaneMul;
        // 確認済み長航続機（陸攻・重爆）がいれば、規模式の上限で頭打ちにせず
        // 推定攻撃半径へ寄せる。駐機推定が少ないほど割り引く（監査2026-12-29:
        // estAirRangeNm が未配線で、配線後も規模式が律速していた）。
        const confirmedRadius = est.estAirRangeNm
          ? est.estAirRangeNm * (0.65 + 0.35 * Math.min(1, (est.airCount || 0) / 60))
            * damageMul * radiusMul
          : 0;
        return {
          lat: eb.lat, lon: eb.lon, baseId: eb.id,
          // 推定航空圧の強さ（第4段階の圏外退避判定用。推定駐機と
          // 推定飛行場規模だけから作り、真の駐機構成は読まない）
          strength: Math.round(((est.airCount || 0) + (est.airbaseLv || 0) * 12)
            * damageMul * seaplaneMul),
          radiusNm: Math.round(Math.min(Math.max(420, est.estAirRangeNm || 0),
            Math.max(scaleRadius, confirmedRadius * seaplaneMul)))
        };
      });
      perceivedContacts
        .filter((c) => c.perceivesCv && !c.raidOriginEstimate && (c.visible || c.ageTurns <= 4))
        // 空母の標準攻撃半径（艦爆・艦攻級）まで見る。320nm固定では
        // 長距離編隊どころか標準編隊の圏内でも安全扱いだった（監査2026-12-29）
        .forEach((c) => dangerZones.push({ lat: c.estLat, lon: c.estLon, baseId: null,
          strength: 70, radiusNm: Math.round(420 * radiusMul) }));
      const dangerAt = (lat, lon) => dangerZones
        .map((z) => ({ z, d: logi.calcNauticalMiles(lat, lon, z.lat, z.lon) }))
        .filter((x) => x.d <= x.z.radiusNm)
        .sort((a, b) => (a.d - a.z.radiusNm) - (b.d - b.z.radiusNm))[0] || null;

      // 輸送船団の目的地推定（作戦計画と輸送分岐で共有。監査2026-12-31
      // M4: 任務未作成・目的地変更直後でも計画が空・古くならないよう、
      // 目的地決定を作戦計画の導出より前に置く）。優先順位は輸送分岐の
      // 従来規則と同じ（味方橋頭堡＞中立上陸点＞敵拠点、戦略侵攻は尊重）。
      const estimateConvoyDest = (f) => {
        const hasTroops = Array.isArray(f.troopLoad)
          && f.troopLoad.some((u) => Number.isFinite(u?.manpower) && u.manpower > 0);
        const hasSupply = f.cargoLoad && typeof f.cargoLoad === 'object'
          && Object.values(f.cargoLoad).some((v) => Number.isFinite(v) && v > 0);
        const knownLanding = (b) => ['taivu_point', 'tassafaronga'].includes(b.id)
          && b.canLand !== false && logi.isBaseKnownTo?.(b, aiSide);
        const enemyLandingTarget = (battleState.bases || []).find((b) => knownLanding(b) && logi.areFactionsAtWar?.(b.owner, aiSide, eraYear, eraMonth))
          || (battleState.bases || []).find((b) => logi.areFactionsAtWar?.(b.owner, aiSide, eraYear, eraMonth) && b.canLand !== false && logi.isBaseKnownTo?.(b, aiSide));
        const friendlyBeachhead = (battleState.bases || []).find((b) => knownLanding(b) && (b.owner === aiSide || logi.isAlliedFaction?.(b.owner, aiSide)));
        const neutralLandingPoint = (battleState.bases || []).find((b) => knownLanding(b) && !logi.areFactionsAtWar?.(b.owner, aiSide, eraYear, eraMonth) && b.owner !== aiSide && !logi.isAlliedFaction?.(b.owner, aiSide));
        const invasionTarget = f.aiInvasionTargetId
          ? (battleState.bases || []).find((b) => b.id === f.aiInvasionTargetId) || null : null;
        return f.aiInvasionTargetId
          ? (invasionTarget && (hasTroops || hasSupply)
            ? { base: invasionTarget, kind: (invasionTarget.owner === aiSide || logi.isAlliedFaction?.(invasionTarget.owner, aiSide)) ? 'friendly' : 'enemy' }
            : null)
          : (hasTroops || hasSupply) && friendlyBeachhead
            ? { base: friendlyBeachhead, kind: 'friendly' }
            : hasTroops && neutralLandingPoint
              ? { base: neutralLandingPoint, kind: 'neutral' }
              : hasTroops && enemyLandingTarget
                ? { base: enemyLandingTarget, kind: 'enemy' }
                : null;
      };
      // 船団候補の述語（作戦計画・掩護・直掩で統一。監査2026-12-31 M5:
      // 停泊中・空荷・中止済み・燃料不足の船団を対象にしない）
      const isConvoyCandidate = (f) => f.type === 'TP' && !f.withdrawDest
        && !f.dockedBaseId && f.stance !== 'avoid' && f.aiRetreatOrder !== true
        && f.aiTpMission?.aborted !== true
        && Number.isFinite(f.lat) && Number.isFinite(f.lon)
        && !((f.maxFuel || 0) > 0 && (f.fuel || 0) / f.maxFuel < 0.18)
        && (f.ships || []).some((sh) => !sh.sunk
          && shipApi.SHIP_CLASSES?.[sh.classKey]?.role === 'TP')
        && (((f.troopLoad || []).some((u) => Number.isFinite(u?.manpower) && u.manpower > 0))
          || (f.cargoLoad && typeof f.cargoLoad === 'object'
            && Object.values(f.cargoLoad).some((v) => Number.isFinite(v) && v > 0)));
      // 航路長（直線距離だけで突入可否を決めない。M4）: 既存の
      // ウェイポイント列が目的地へ向かう場合はその経路長、無ければ
      // 直線が陸地を切る場合に迂回係数を掛ける。
      const routeDistTo = (f, destBase) => {
        const straight = logi.calcNauticalMiles(f.lat, f.lon, destBase.lat, destBase.lon);
        const wps = (Array.isArray(f.waypoints) ? f.waypoints : [])
          .filter((w) => Array.isArray(w) && Number.isFinite(w[0]) && Number.isFinite(w[1]));
        if (wps.length) {
          const last = wps[wps.length - 1];
          if (logi.calcNauticalMiles(last[0], last[1], destBase.lat, destBase.lon) <= 40) {
            let d = 0, prev = [f.lat, f.lon];
            wps.forEach((w) => { d += logi.calcNauticalMiles(prev[0], prev[1], w[0], w[1]); prev = w; });
            return d + logi.calcNauticalMiles(prev[0], prev[1], destBase.lat, destBase.lon);
          }
        }
        const crossesLand = mapApi?.checkRouteLandCollision
          ? Boolean(mapApi.checkRouteLandCollision([[f.lat, f.lon], [destBase.lat, destBase.lon]], battleState.bases).islandName)
          : false;
        if (!crossesLand) return straight;
        const avoided = mapApi?.buildAvoidanceWaypoints
          ? mapApi.buildAvoidanceWaypoints([f.lat, f.lon],
            [destBase.lat, destBase.lon], battleState.bases) : null;
        if (avoided && !avoided.blockedByLand && avoided.waypoints?.length) {
          let d = 0, prev = [f.lat, f.lon];
          avoided.waypoints.forEach((w) => {
            d += logi.calcNauticalMiles(prev[0], prev[1], w[0], w[1]); prev = w;
          });
          return Math.max(straight, d);
        }
        return straight * 1.25;
      };

      // 制圧・掩護・直掩と突入夜の連動（2026-12-31）: 輸送船団の突入夜を
      // 共有する作戦計画を毎時導出する（新規セーブ項目なし）。判断材料は
      // 自軍船団の状態と推定だけ。脅威飛行場は推定危険圏の発生源と一致
      // させる（M3: 固定距離の別判定で圏と不連動だった）。到達済み・
      // 帰投中の船団は計画に入れない（M4）。
      // 計画導出前に任務状態を正規化する（監査2026-12-31 L2: 改竄
      // セーブの非有限値・文字列真偽値で計画・分岐が歪まないようにする）
      aiFleets.forEach((f) => {
        const m = f.aiTpMission;
        if (m && typeof m === 'object' && !Array.isArray(m)) {
          m.aborted = m.aborted === true;
          m.waitSinceTurn = Number.isFinite(m.waitSinceTurn)
            && m.waitSinceTurn >= 0 && m.waitSinceTurn <= turn
            ? Math.floor(m.waitSinceTurn) : null;
          m.stagingWaitDone = m.stagingWaitDone === true;
          m.waitDanger0 = Number.isFinite(m.waitDanger0)
            ? Math.max(0, Math.min(200, m.waitDanger0)) : null;
          m.waitDecision = ['press', 'abort', 'extend', 'rat']
            .includes(m.waitDecision) ? m.waitDecision : null;
          m.waitExtended = m.waitExtended === true;
          m.waitUntilTurn = Number.isFinite(m.waitUntilTurn)
            && m.waitUntilTurn >= 0 && m.waitUntilTurn <= turn + 72
            ? Math.floor(m.waitUntilTurn) : null;
          m.unloadFail = Number.isFinite(m.unloadFail)
            ? Math.max(0, Math.min(10, Math.floor(m.unloadFail))) : 0;
        } else if (m != null) {
          f.aiTpMission = null;
        }
        // 高速艦輸送の優先権は宛先付きオブジェクトだけを有効とする
        const pref = f.aiPreferRatTransport;
        if (pref != null && !(pref && typeof pref === 'object' && !Array.isArray(pref)
          && typeof pref.destId === 'string'
          && (battleState.bases || []).some((b) => b.id === pref.destId))) {
          delete f.aiPreferRatTransport;
        }
      });
      const convoyPlans = aiFleets.filter(isConvoyCandidate)
        .map((f) => {
          const dest = estimateConvoyDest(f);
          const destBase = dest?.base || null;
          const spec = logi.getFleetMovementSpec?.(f, aiFact)
            || { cruiseKt: 11, maxKt: 14 };
          const cruiseKt = Math.max(1, spec.cruiseKt || 11);
          const maxKt = Math.max(cruiseKt, spec.maxKt || cruiseKt);
          const destDist = destBase ? routeDistTo(f, destBase) : Infinity;
          const hoursLeftDark = hour >= 18 ? 29 - hour : 5 - hour;
          const dashTonight = destBase && (isDark
            ? destDist - 14 <= hoursLeftDark * maxKt
            : destDist - hoursToDusk * cruiseKt <= 11 * maxKt);
          const waiting = f.aiTpMission?.waitSinceTurn != null
            && f.aiTpMission?.stagingWaitDone !== true;
          const troops = (f.troopLoad || [])
            .reduce((a, u) => a + (Number.isFinite(u?.manpower) ? Math.max(0, u.manpower) : 0), 0);
          const threatBaseIds = new Set(dangerZones
            .filter((z) => z.baseId
              && ((destBase
                  && logi.calcNauticalMiles(destBase.lat, destBase.lon, z.lat, z.lon) <= z.radiusNm)
                || logi.calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) <= z.radiusNm))
            .map((z) => z.baseId));
          return { fleet: f, destBase, destKind: dest?.kind || null, destDist,
            dashTonight: Boolean(dashTonight), waiting, troops, threatBaseIds,
            cruiseKt, maxKt,
            urgency: (dashTonight ? 2 : 0) + (waiting ? 1 : 0) };
        })
        .filter((plan) => plan.destBase && plan.destDist > 14);
      // 制圧優先度は突入夜・制圧待ち中の船団に限る（M3: 通常航行中の
      // 船団まで常時ボーナスが付き、無関係な夜の砲撃目標を歪めていた）
      const suppressionBonusFor = (baseId, scale = 1) => convoyPlans.reduce((best, plan) => {
        if (!plan.threatBaseIds.has(baseId)) return best;
        const bonus = plan.dashTonight ? 90 : plan.waiting ? 65 : 0;
        return Math.max(best, bonus * scale * (0.7 + personality.coordination * 0.3
          + personality.logisticsCare * 0.2));
      }, 0);
      const convoyPlanByFleetId = new Map(convoyPlans.map((pl) => [pl.fleet.id, pl]));

      // 地上進撃判断（橋頭堡→隣接する敵拠点）。航空のみの委任解決では
      // 地上部隊を動かさない。
      if (!airOnly) {
        runAiGroundAdvance(battleState, aiSide, { turn, eraYear, eraMonth,
          personality, viewerSide, strategicTurn, logs });
      }

      const sigintFixes = collectSigintFixes(logi, aiBases, allEnemyFleets, aiSide, aiFact, mem, turn, eraYear);

      const watchtowerAlerts = (logi.checkWatchtowerDetections?.(battleState.airFlights, battleState.bases, phase, eraYear, turn, `ai:${aiSide}`) || []).filter((rep) => rep.reporterOwner === aiSide || logi.isAlliedFaction?.(rep.reporterOwner, aiSide));
      // 警戒は任務種別・真の目標を読まず、接近する大編隊の推定だけで決める
      // （真値漏れ残課題2026-12-28）。警戒圏は年代・電探・CIC・哨戒機で
      // 分離する（2026-12-28。1935年目視網は狭く、電探・CIC後は広い）
      const warnOpts = (unit) => ({ eraYear, phase, factionState: aiFact,
        patrolAir: logi.hasPatrolAirNear?.(battleState.airFlights, aiSide, unit) });
      // 攻撃隊の存在が敵へ伝わる情報経路（2027-01-01）: 警戒圏で
      // 探知した接近編隊については、観測した位置と進路（前位置→現位置）
      // だけから発進元海面を推定し、索敵方位の材料として記憶する。
      // 真の発進元・真の目標・任務種別は読まない。方位と距離には
      // 推定誤差を入れるため、ミスは推定の誤りとして起こる。
      // 直接の攻撃目標にはせず、索敵を寄せる材料に限る。
      const raidDetections = new Map();
      // センサーは自軍・同盟の基地・艦隊（監視哨通報と同範囲。
      // 監査2027-01-01: 自軍だけでは同盟の警戒圏探知が伝わらなかった）。
      // 編隊ごとに作り直さず一度だけ作る。
      const raidSensors = [
        ...asArray(battleState.bases)
          .filter((b) => b && (b.owner === aiSide
            || logi.isAlliedFaction?.(b.owner, aiSide))
            && (b.airbaseLv || 0) > 0
            && (b.airType === 'airfield' || b.airType === 'seaplane'))
          .map((b) => ({ unit: b, sensorNm: logi.airWarningRangeNm?.('base', b, warnOpts(b)) || 60 })),
        ...asArray(battleState.fleets)
          .filter((f) => f && (f.owner === aiSide
            || logi.isAlliedFaction?.(f.owner, aiSide))
            && asArray(f.ships).some((sh) => sh && !sh.sunk))
          .map((f) => ({ unit: f,
            sensorNm: logi.airWarningRangeNm?.('fleet', f, warnOpts(f)) || 45 }))
      ];
      (battleState.airFlights || []).forEach((fl) => {
        if (!logi.areFactionsAtWar?.(fl.owner, aiSide, eraYear, eraMonth)) return;
        const sensors = raidSensors;
        sensors.forEach(({ unit, sensorNm }) => {
          const threat = logi.perceivedAirThreat?.(fl, aiSide, unit,
            { phase, eraYear, reconDoctrine: aiFact?.reconDoctrine, sensorNm });
          if (!threat?.likelyStrike) return;
          const key = fl.id || `${fl.owner}:${Math.round(fl.lat * 10)}:${Math.round(fl.lon * 10)}`;
          const prev = raidDetections.get(key);
          if (!prev || (threat.estCount || 0) > prev.estCount) {
            raidDetections.set(key, { fl, estCount: threat.estCount || 0 });
          }
        });
      });
      const detectedIncomingAir = raidDetections.size > 0;
      if (detectedIncomingAir) {
        const biggest = [...raidDetections.values()]
          .sort((a, b) => b.estCount - a.estCount)[0];
        const fl = biggest.fl;
        const prevLat = Number.isFinite(fl.prevLat) ? fl.prevLat : fl.lat;
        const prevLon = Number.isFinite(fl.prevLon) ? fl.prevLon : fl.lon;
        if (Number.isFinite(fl.lat) && Number.isFinite(fl.lon)
          && logi.calcNauticalMiles(prevLat, prevLon, fl.lat, fl.lon) > 1) {
          const heading = logi.calcBearingDeg(prevLat, prevLon, fl.lat, fl.lon);
          const noise = (kind) => logi.intelEstimateNoise
            ? logi.intelEstimateNoise(fl.id || 'flight', aiSide, 0, kind) : 0;
          // 来襲方向の逆へ、空母・基地の標準攻撃半径の帯（160〜300nm）
          // だけ戻した海面を発進元と推定する。探知が早いほど行き過ぎ、
          // 遅いほど手前になる誤差は推定として残す。
          const originBearing = heading + 180 + noise('raidOriginBearing') * 18;
          const originDist = 230 + noise('raidOriginDist') * 70;
          const [estLat, estLon] = logi.calcDestinationPoint(
            fl.lat, fl.lon, originBearing, originDist);
          // 空母ゴースト化する大編隊（推定15機以上）の鮮度の残る
          // 推定を、後の小さい編隊（15機未満）の探知で上書きして
          // ゴーストを消さない（監査2027-01-01）。大編隊同士・
          // 失効後の探知では従来どおり更新する（追跡中の大編隊の
          // 推定規模が損耗で下がっても鮮度は更新される）。
          const existingAge = mem.raidOriginEst
            ? turn - mem.raidOriginEst.turn : Infinity;
          if (!(existingAge >= 0 && existingAge <= 6
            && (mem.raidOriginEst.estCount || 0) >= 15
            && biggest.estCount < 15)) {
            mem.raidOriginEst = { lat: estLat, lon: estLon, turn,
              estCount: biggest.estCount };
          }
        }
      }
      // 監視哨警報は質で段階化する（幾何学化2026-12-28）: 余裕十分・
      // 迎撃可能=3、直掩のみ=2、警報不成立=1。自軍警戒圏の探知は従来どおり3。
      // 質×推定規模で段階化（索敵1機で警戒最大・不成立で警戒1にしない。
      // 監査2026-12-28）
      const watchAlertLevel = watchtowerAlerts.reduce((a, r) => {
        if (r.alertQuality === 'none') return a;
        const base = Math.max(0, Math.min(3, Math.floor(Number(r.alertLevel)) || 0));
        const capped = (r.estCount || 0) >= 10 ? base
          : (r.estCount || 0) >= 3 ? Math.min(base, 2) : Math.min(base, 1);
        return Math.max(a, capped);
      }, 0);
      mem.alertLevel = Math.max(detectedIncomingAir ? 3 : 0, watchAlertLevel,
        Math.max(0, (mem.alertLevel || 0) - 1));

      const trySetRouteTo = (fleet, lat, lon) => {
        // 異常座標（文字列・NaN・null）で例外死せず、経路を引けない
        // ものとして扱う（監査2027-01-01）。
        if (!Number.isFinite(fleet?.lat) || !Number.isFinite(fleet?.lon)
          || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
        const center = battleState.tacticalCenter;
        const hasCenter = Number.isFinite(center?.lat)
          && Number.isFinite(center?.lon);
        // 中心が無い圏外の海戦ではソロモンの範囲へ丸めない
        // （現位置待機のつもりがソロモン端への進路になる）。
        // 中心が無い場合は艦隊現在位置の周囲を範囲とする。
        const bounds = hasCenter
          ? { latMin: center.lat - 11, latMax: center.lat + 11, lonMin: center.lon - 13, lonMax: center.lon + 13 }
          : inSolomonTheater
            ? { latMin: -16.65, latMax: -2.80, lonMin: 149.0, lonMax: 168.5 }
            : { latMin: fleet.lat - 11, latMax: fleet.lat + 11, lonMin: fleet.lon - 13, lonMax: fleet.lon + 13 };
        const cLat = Math.max(-85, Math.min(85,
          Math.max(bounds.latMin, Math.min(bounds.latMax,
            Number(lat.toFixed(3))))));
        // 経度は範囲中心基準で折り返してから丸め、結果を
        // [-180, 180) へ正規化する（日付変更線付近の海戦対策）。
        const lonCenter = (bounds.lonMin + bounds.lonMax) / 2;
        const relLon = lonCenter
          + ((((lon - lonCenter) + 540) % 360) - 180);
        const clampedLon = Math.max(bounds.lonMin,
          Math.min(bounds.lonMax, Number(relLon.toFixed(3))));
        const cLon = Number(((((clampedLon + 540) % 360) - 180)).toFixed(3));
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, cLat, cLon) < 8) { fleet.waypoints = []; fleet.collisionIsland = null; return true; }
        if (mapApi?.buildAvoidanceWaypoints) {
          const res = mapApi.buildAvoidanceWaypoints([fleet.lat, fleet.lon], [cLat, cLon], battleState.bases);
          if (!res.blockedByLand && res.waypoints.length && !mapApi.checkRouteLandCollision([[fleet.lat, fleet.lon], ...res.waypoints], battleState.bases).islandName) {
            fleet.waypoints = res.waypoints; fleet.collisionIsland = null; return true;
          }
        }
        if (!mapApi?.checkRouteLandCollision?.([[fleet.lat, fleet.lon], [cLat, cLon]], battleState.bases).islandName) {
          fleet.waypoints = [[cLat, cLon]]; fleet.collisionIsland = null; return true;
        }
        return false;
      };

      const assignSeaRoute = (fleet, targetLat, targetLon) => {
        if (trySetRouteTo(fleet, targetLat, targetLon)) return;
        const baseBrg = logi.calcBearingDeg(fleet.lat, fleet.lon, targetLat, targetLon);
        const distNm = Math.max(20, Math.min(120, logi.calcNauticalMiles(fleet.lat, fleet.lon, targetLat, targetLon)));
        for (const delta of [30, -30, 60, -60, 90, -90]) {
          const alt = logi.calcDestinationPoint(fleet.lat, fleet.lon, (baseBrg + delta + 360) % 360, distNm);
          if (trySetRouteTo(fleet, alt[0], alt[1])) return;
        }
        // 短距離ステップ（2026-12-28ソロモン再点検）: 第六戦隊のように
        // 島影で目標・代替点への経路が全て塞がれると毎ターン waypoints が
        // 消えて1nmも動かなかった。まず島影を抜ける短い一歩を探す。
        for (const stepNm of [60, 40, 25]) {
          for (const delta of [0, 30, -30, 60, -60, 90, -90, 120, -120, 180]) {
            const alt = logi.calcDestinationPoint(fleet.lat, fleet.lon, (baseBrg + delta + 360) % 360, stepNm);
            if (trySetRouteTo(fleet, alt[0], alt[1]) && fleet.waypoints.length) return;
          }
        }
        fleet.waypoints = []; fleet.collisionIsland = null;
      };

      const pickStrikeTargetFromIntel = (originUnit, maxRangeNm, fighterSweepOnly = false, excludeKeys = null) => {
        let best = null;
        visibleContacts.forEach((c) => {
          if (c.lv < doctrine.strikeConfidenceMinLv || c.perceivesSub || excludeKeys?.has(`fleet:${c.fleetRef.id}`) || (fighterSweepOnly && (c.hasHeavyArmor || c.perceivesCv))) return;
          const d = logi.calcNauticalMiles(originUnit.lat, originUnit.lon, c.estLat, c.estLon);
          if (d <= maxRangeNm) {
            // 個性: 決戦／象徴は空母・戦艦、補給配慮は輸送船団を優先し、
            // 慎重さは強敵を避け、過信は強敵へも踏み込む
            const score = c.threatScore - d * 0.14
              + (c.perceivesCv || c.perceivesBb ? (personality.decisive + personality.prestige) * 16 : 0)
              + (c.perceivesTp ? personality.logisticsCare * 22 : 0)
              - personality.caution * c.threatScore * 0.10
              + personality.overconfidence * c.threatScore * 0.08;
            if (!best || score > best.score) best = { kind: 'fleet', contact: c, dist: d, score };
          }
        });
        // 制圧が急ぐ夜は、敵艦隊が見えていても飛行場制圧と競わせる
        if (!best || enemyAirBases.some(({ base: eb }) => suppressionBonusFor(eb.id, 0.4) >= 30)) {
          enemyAirBases.forEach(({ base: eb, est }) => {
            if (excludeKeys?.has(`base:${eb.id}`)) return;
            const d = logi.calcNauticalMiles(originUnit.lat, originUnit.lon, eb.lat, eb.lon);
            if (d <= maxRangeNm) {
              // 推定規模＋推定駐機で評価し、被害が大きいと推定される飛行場は
              // 優先度を下げる（被害不明は減点しない）
              const dmgPenalty = est.runwayDamageEst == null ? 0 : est.runwayDamageEst * 0.35;
              const score = est.airbaseLv * 24 + Math.min(60, est.airCount || 0) * 0.5
                - dmgPenalty - d * 0.12
                + personality.resource * Math.min(8, est.industrySum || 0) * 2.5
                + personality.prestige * ((est.portLv || 0) >= 3.5 ? 12 : 0)
                + personality.logisticsCare * est.airbaseLv * 3
                // 拠点個性（第1段階）: 価値の高い拠点を小さく優先（敵側は帯評価）
                + ((logi.getBasePersonalityAiFactors?.(eb, { friendly: false })?.captureValue || 1) - 1) * 40
                // 突入夜に合わせた制圧を優先する（連動2026-12-31）。
                // 航空攻撃では敵空母への攻撃を潰さないよう弱めに効かせる
                + suppressionBonusFor(eb.id, 0.4);
              if (!best || score > best.score) best = { kind: 'base', base: eb, est, dist: d, score };
            }
          });
        }
        return best;
      };

      // 長距離編隊の可否（第3段階2026-12-29）: 標準半径を超える目標へは
      // 届く機種だけで組み直すが、護衛なしで脆弱な攻撃機（陸攻等）が主体の
      // 編隊を敵飛行場へ送らない（史実では迎撃で壊滅的損耗。頑丈な重爆の
      // 無護衛長距離攻撃と、増槽長距離護衛付きは可）。判断材料は自軍編成と
      // 推定目標のみで真値は読まない。
      const longRangeStrikeAllowed = (sourceType, unit, stCap, targetPick) => {
        if (!targetPick) return true;
        // 実発進の兵装で測る: 装甲艦・空母へは雷装（航続×0.92）・徹甲
        // （×0.95）へ転換してから出るため、通常爆弾の航続で可否を決めると
        // 転換後に届かない／脆弱機の無護衛になる編隊を通してしまう
        // （監査2026-12-29）。拠点目標は爆装で測る。標準半径の判定も
        // 同じ兵装で行う（通常爆弾では標準内でも雷装では長距離になる）。
        const fleetTarget = targetPick.kind === 'fleet';
        const heavy = fleetTarget
          && (targetPick.contact?.hasHeavyArmor || targetPick.contact?.perceivesCv);
        const ordnance = { bombType: heavy ? 'ap' : 'gp',
          // 艦隊目標は軽装甲でも現在の兵装のまま出る（雷装なら航続短縮込み）。
          // 拠点目標は爆装へ転換してから出る（監査2026-12-29）
          torpedoMode: !fleetTarget ? 'bomb'
            : heavy && airApi.hasTorpedoCapableAircraft?.(sourceType, unit)
              ? 'torpedo' : airApi.ensureUnitOrdnance(sourceType, unit).mode };
        const stdCap = airApi.getStrikeCapability(sourceType, unit,
          ordnance, battleState.factions);
        // 長距離かどうかも実兵装の標準半径で決め、間隔ゲートと共有する
        // （徹甲・雷装の航続短縮帯で12時間間隔を迂回しない。監査2026-12-29）
        targetPick.isLongRange = targetPick.dist > stdCap.maxRangeNm;
        if (!targetPick.isLongRange) return true;
        const cap = airApi.getStrikeCapability(sourceType, unit,
          { ...ordnance, targetRangeNm: targetPick.dist }, battleState.factions);
        if (!cap.canStrike || cap.strikeCount < 4) return false;
        // 護衛なしで脆弱な攻撃機が主体の長距離攻撃は、艦隊目標でも送らない
        // （一式陸攻の無護衛雷撃は史実でも壊滅的損耗だった）。
        // 護衛1機で脆弱機の大編隊を通さない（脆弱機4機に護衛1機目安）
        if (cap.fragileStrikeCount > cap.strikeCount / 2
          && cap.escortCount < Math.ceil(cap.fragileStrikeCount / 4)) return false;
        // 長距離の拠点攻撃は推定規模の大きい飛行場に限る。水上機基地級
        // （推定Lv1・駐機少）への反復長距離爆撃は割に合わない。
        if (targetPick.kind === 'base' && (targetPick.est?.airbaseLv || 0) < 2
          && (targetPick.est?.airCount || 0) < 20) return false;
        return true;
      };

      // 攻撃配分の過剰集中抑制（2026-12-30）: 発進元ごとに独立に
      // 同じ目標を選ぶと、基地・空母の攻撃隊が輸送船団などへ同時集中
      // する。自軍・同盟の飛行中攻撃隊（自軍が知る目標と機数）と
      // 推定目標規模だけを見て、十分な攻撃が向かっている目標は
      // 次点へ回す／見送る。敵の真値・敵飛行隊の真の目標は読まない。
      // プレイヤーが明示した常設命令・手動発進はこの配分で上書きしない。
      // 攻撃機を1.0、護衛戦闘機は0.35、戦闘機掃射波は全体を0.4で数える
      // （護衛・掃射を爆撃波と同数で数えると必要量を誤る。監査2026-12-30）
      const strikeFlightAircraft = (fl) => Math.min(600,
        Object.entries(fl?.squadrons || {}).reduce((a, [k, c]) => a
          + (Number.isFinite(c) ? Math.max(0, Math.min(300, c)) : 0)
            * (airApi.AIRCRAFT_TYPES?.[k]?.category === 'fighter' ? 0.35 : 1), 0)
        * (fl?.waveType === 'fighter_only' ? 0.4 : 1));
      // 同盟判定は外交未初期化（戦術単独）でも陣営同盟の静的区分で補う
      const allocationFriendly = (owner) => owner === aiSide
        || Boolean(logi.isAlliedFaction?.(owner, aiSide))
        || (logi.getAllianceKey?.(owner) && logi.getAllianceKey(owner) !== 'NEUTRAL'
          && logi.getAllianceKey(owner) === logi.getAllianceKey(aiSide));
      const committedStrikeAircraft = (picked) => (battleState.airFlights || [])
        .filter((fl) => fl.mission === 'strike' && fl.status === 'outbound'
          && allocationFriendly(fl.owner)
          && (picked.kind === 'fleet'
            ? (fl.targetFleetId
              ? fl.targetFleetId === picked.contact.fleetRef.id
              // 座標指定（ゴースト・海面タップ）の手動攻撃も近傍なら数える
              : Number.isFinite(fl.targetLat) && Number.isFinite(fl.targetLon)
                && logi.calcNauticalMiles(fl.targetLat, fl.targetLon,
                  picked.contact.estLat, picked.contact.estLon) <= 30)
            : (fl.targetBaseId
              ? fl.targetBaseId === picked.base.id
              : Number.isFinite(fl.targetLat) && Number.isFinite(fl.targetLon)
                && logi.calcNauticalMiles(fl.targetLat, fl.targetLon,
                  picked.base.lat, picked.base.lon) <= 30)))
        .reduce((a, fl) => a + strikeFlightAircraft(fl), 0);
      const estimatedStrikeNeed = (picked) => {
        // 連携が高いほど少ない機数で足りると見て配分し、分散傾向は
        // 必要量を下げて振り替え、決戦志向は必要量を上げて集中を許す
        // （trait名と逆向きだった符号を是正。監査2026-12-30）
        const coordinationMul = Math.max(0.72, Math.min(1.28,
          1 - personality.coordination * 0.22
          - personality.dispersion * 0.12
          + personality.decisive * 0.10));
        if (picked.kind === 'base') {
          return (24 + Math.max(0, Math.min(5, picked.est?.airbaseLv || 0)) * 16
            + Math.min(45, Math.max(0, picked.est?.airCount || 0) * 0.55))
            * coordinationMul;
        }
        const c = picked.contact;
        // 必要量は推定隻数全体でなく任務価値の高い艦種を中心に作る。
        // 輸送船団は輸送船を止める量（護衛駆逐艦まで数えない）、
        // 空母・戦艦は決戦集中を許す大きめの量にする（監査2026-12-30）
        return (14 + Math.max(1, Math.min(12, c.estCount || 3)) * 1.2
          + (c.perceivesCv ? 62 : 0) + (c.perceivesBb ? 38 : 0)
          + (c.perceivesCa ? 18 : 0) + (c.perceivesTp ? 16 : 0))
          * coordinationMul;
      };
      const strikeAllocationReject = (picked, prospectivePlanes) => {
        const committed = committedStrikeAircraft(picked);
        if (committed <= 0) return false;
        const need = estimatedStrikeNeed(picked);
        const prospective = Math.max(0, Math.min(600,
          Number.isFinite(prospectivePlanes) ? prospectivePlanes : 0));
        // 既に必要量へ達している、または実質的な先行攻撃へ大編隊を
        // 重ねると必要量を大きく超える場合は次点へ回す。先行が小さい
        // 場合の決定的な大編隊は止めない。
        return committed >= need
          || (committed >= need * 0.55
            && committed + prospective > need * 1.3);
      };
      const prospectiveStrikePlanes = (stCap, picked) => (picked?.isLongRange
        && stCap?.longRangeStrikeCount
        ? stCap.longRangeStrikeCount + (stCap.longRangeEscortCount || 0) * 0.35
        : (stCap?.strikeCount || 0) + (stCap?.escortCount || 0) * 0.35
          || stCap?.totalPlanes || 0);

      // ゲート不許可・間隔待ちの最良目標に遮蔽されて近距離の次点まで
      // 見送り続けないよう、除外して再選定する（監査2026-12-29）
      const pickAllowedStrikeTarget = (sourceType, unit, stCap,
        extraReject = null, useAllocation = false) => {
        const excludeKeys = new Set();
        let allocationBestScore = null;
        // 次点が最良目標より大きく劣る場合は、無理に振り替えず
        // そのターンの発進を見送る（配分が低価値目標への効率的な
        // 逐次撃破に化けないため。連携が高い国ほど振り替え幅が広い）
        const allocationScoreMargin = Math.max(8, Math.min(45,
          18 + Math.max(0, personality.coordination) * 20
          + Math.max(0, personality.dispersion) * 8));
        // 除外集合で候補が尽きるまで回す（6回上限では未飽和の
        // 7番目へ回れなかった。監査2026-12-30）
        for (let attempt = 0; attempt < 24; attempt++) {
          const picked = pickStrikeTargetFromIntel(unit,
            stCap.longRangeNm || stCap.maxRangeNm, false, excludeKeys);
          if (!picked) return null;
          const allowed = longRangeStrikeAllowed(sourceType, unit, stCap, picked)
            && !(extraReject && extraReject(picked));
          if (allowed && useAllocation
            && strikeAllocationReject(picked,
              prospectiveStrikePlanes(stCap, picked))) {
            if (allocationBestScore == null) allocationBestScore = picked.score;
          } else if (allowed) {
            if (allocationBestScore != null
              && picked.score < allocationBestScore - allocationScoreMargin) {
              return null;
            }
            return picked;
          }
          excludeKeys.add(picked.kind === 'fleet'
            ? `fleet:${picked.contact.fleetRef.id}` : `base:${picked.base.id}`);
        }
        return null;
      };

      // 索敵の既定方位は、既知の敵飛行場のうち最寄りの方向へ向ける
      // （2027-01-01）。従来は自軍の要衝（日本はブイン、連合は
      // ガダルカナル）への方位を使っており、要衝より敵側へ進出した
      // 艦隊が後方を索敵していた。判断材料は既知拠点の位置だけ。
      const defaultSearchBearing = (unit) => {
        const fallback = isAllies ? 315 : 135;
        if (!Number.isFinite(unit?.lat) || !Number.isFinite(unit?.lon)) {
          return fallback;
        }
        let best = null;
        let bestClose = null;
        knownEnemyAirBases.forEach(({ base: eb }) => {
          const d = logi.calcNauticalMiles(unit.lat, unit.lon, eb.lat, eb.lon);
          if (!Number.isFinite(d)) return;
          if (d > 25 && d <= 700 && (!best || d < best.d)) best = { eb, d };
          // 25nm以内（境界ちょうど含む）の敵飛行場しか無い場合は、
          // 陣営別の固定方位へ戻さずその方向を敵方向として使う。
          // 1nm未満は方位が定まらないため除く。
          if (d > 1 && d <= 25 && (!bestClose || d < bestClose.d)) {
            bestClose = { eb, d };
          }
        });
        const pick = best || bestClose;
        return pick
          ? logi.calcBearingDeg(unit.lat, unit.lon, pick.eb.lat, pick.eb.lon)
          : fallback;
      };
      const chooseSearchBearing = (oLat, oLon, defBrg) => {
        const fallback = Number.isFinite(defBrg) ? defBrg
          : (isAllies ? 315 : 135);
        if (!Number.isFinite(oLat) || !Number.isFinite(oLon)) return fallback;
        // ゴースト接触はSIGINT・既定方位より優先する。複数ある場合の
        // 選択順は従来どおり（新しい接触優先へ変えると、索敵発進元の
        // 多い側が同じ接触へ集中してソロモン20ラン中央値が
        // -223.3ptから-298.8ptへ悪化したため採用しない。
        // 監査2027-01-01の実測）。座標が読めない接触だけ除く。
        const ghost = recentGhostContacts
          .filter((c) => Number.isFinite(c.estLat)
            && Number.isFinite(c.estLon))
          .map((c) => ({ c }))[0];
        if (ghost) {
          return logi.calcBearingDeg(oLat, oLon, ghost.c.estLat, ghost.c.estLon);
        }
        // 来襲方向からの発進元海面推定（2027-01-01）: 攻撃隊を探知
        // したら、その発進元がいる海面へ索敵を寄せる。6時間で失効し、
        // 直接の攻撃目標にはしない（推定誤差込みのため）。
        const raidAge = mem.raidOriginEst ? turn - mem.raidOriginEst.turn : Infinity;
        if (mem.raidOriginEst && raidAge >= 0 && raidAge <= 6) {
          return logi.calcBearingDeg(oLat, oLon,
            mem.raidOriginEst.lat, mem.raidOriginEst.lon);
        }
        // SIGINTは交会方位（2局以上）を優先し、次に推定位置の近さで選ぶ。
        const sigint = sigintFixes
          .filter((s) => Number.isFinite(s.estLat)
            && Number.isFinite(s.estLon))
          .map((s) => ({ s, d: logi.calcNauticalMiles(oLat, oLon, s.estLat, s.estLon) }))
          .sort((a, b) => ((b.s.crossFixed ? 1 : 0)
            - (a.s.crossFixed ? 1 : 0)) || (a.d - b.d))[0];
        if (sigint) {
          return logi.calcBearingDeg(oLat, oLon, sigint.s.estLat, sigint.s.estLon);
        }
        const sigintAge = turn - mem.lastSigintTurn;
        if (Number.isFinite(mem.lastSigintOrigin?.lat)
          && Number.isFinite(mem.lastSigintOrigin?.lon)
          && Number.isFinite(mem.lastSigintBearing)
          && sigintAge >= 0 && sigintAge <= 4) {
          const proj = logi.calcDestinationPoint(mem.lastSigintOrigin.lat, mem.lastSigintOrigin.lon, mem.lastSigintBearing, 220);
          return logi.calcBearingDeg(oLat, oLon, proj[0], proj[1]);
        }
        return (fallback + (((turn * 29 + Math.round(Math.abs(oLat * 10))) % 50) - 25) + 360) % 360;
      };

      // 発進間隔の時刻刻印は改竄・破損値で永久に止まらないよう検証する
      // （文字列・NaN・未来値。監査2026-12-29）。ただし未来値・型改竄を
      // 「間隔経過済み」として制限解禁には使わない（監査2027-01-01:
      // 制圧48時間刻印の未来値・文字列で解禁されていた）。正規の刻印は
      // 過去の数値か未設定だけのため、異常値は現在時刻へ寄せて
      // 間隔を現在から数え直す（永久停止にもならない）。
      const hoursSinceStamp = (raw) => (Number.isFinite(raw) && raw <= turn
        ? turn - raw : Infinity);
      [...aiBases, ...aiFleets].forEach((unit) => {
        ['aiLastReconTurn', 'aiLastBaseStrikeTurn', 'aiLastStrikeTurn',
          'aiLastLongBaseStrikeTurn', 'aiLastCarrierBaseStrikeTurn',
          'aiLastDetachTurn'].forEach((k) => {
          if (unit[k] == null) return;
          if (!Number.isFinite(unit[k]) || unit[k] > turn) unit[k] = turn;
        });
      });

      aiBases.forEach((b) => {
        if (!isDayOrTwilight) return;
        const airSpec = logi.getBaseAirSpec?.(b);
        if (!airSpec?.canLaunch || (b.airbaseLv || 0) <= 0 || (b.airType === 'airfield' && (b.runwayDamage || 0) >= 90)) return;
        const ord = airApi.ensureUnitOrdnance('base', b);
        ord.capRatio = mem.alertLevel > 0 || enemyCvPerceived ? doctrine.capAlertRatio : doctrine.capBaseRatio;

        const availAvgas = getBaseAvailAvgas(b);
        const baseAirborneEscort = airApi.countAirborneEscort?.(battleState.airFlights, 'base', b.id) || 0;
        const stCap = airApi.getStrikeCapability('base', b, { bombType: 'gp', airborneEscortCount: baseAirborneEscort }, battleState.factions);
        const alreadyStriking = activeAiFlights.some((fl) => fl.originType === 'base' && fl.originId === b.id && fl.mission === 'strike');

        if (stCap.canStrike && !alreadyStriking && turn >= mem.strikeCooldownUntil && availAvgas >= 65 && (b.ammo || 0) >= 65) {
          // 再出撃テンポ（第5段階2026-12-29）: 長距離任務（往復8時間級）は
          // 目標が飛行場でも艦隊でも乗員疲労・整備で1日1回が史実。
          // 従来12時間間隔は基地目標のみで、長距離の対艦攻撃
          // （ラバウル陸攻・エスピリトゥサントB-17）に間隔がなかった。
          const targetPick = pickAllowedStrikeTarget('base', b, stCap, (picked) =>
            (picked.kind === 'base' && hoursSinceStamp(b.aiLastBaseStrikeTurn) < 4)
            || (picked.isLongRange
              && hoursSinceStamp(b.aiLastLongBaseStrikeTurn) < 12), true);
          if (targetPick?.kind === 'fleet') {
            const c = targetPick.contact;
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'torpedo' && ord.rearmTurnsLeft === 0 && (c.hasHeavyArmor || c.perceivesCv)) {
              airApi.startOrdnanceConversion('base', b); return;
            }
            const launchRes = airApi.launchAirMission('base', b, 'strike', c.estLat, c.estLon, c.fleetRef.id, phase, null, { bombType: c.hasHeavyArmor ? 'ap' : 'gp', nowHour: turn, airborneEscortCount: baseAirborneEscort }, battleState.factions, c.lv >= 3 ? c.fleetRef.short : '敵艦隊');
            if (launchRes.ok && launchRes.flight) {
              battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastStrikeTurn = turn;
              if (launchRes.flight.longRange) b.aiLastLongBaseStrikeTurn = turn;
              if (stCap.strikeCount <= 6) mem.strikeCooldownUntil = turn + 2;
              return;
            }
          } else if (targetPick?.kind === 'base' && hoursSinceStamp(b.aiLastBaseStrikeTurn) >= 4
            && (!targetPick.isLongRange
              || hoursSinceStamp(b.aiLastLongBaseStrikeTurn) >= 12)) {
            if (airApi.hasTorpedoCapableAircraft('base', b) && ord.mode !== 'bomb' && ord.rearmTurnsLeft === 0) {
              airApi.startOrdnanceConversion('base', b); return;
            }
            const useAtomicBomb = Boolean(airApi.isAtomicStrikeAvailable?.(battleState.factions, b.owner)
              && Object.entries(airApi.getReadyAirMap('base', b, false)).some(([k, c]) => c > 0 && airApi.isStrategicBomber?.(k))
              && ((targetPick.est?.portLv || 0) >= 3.5 || (targetPick.est?.airbaseLv || 0) >= 3.5));
            const launchRes = airApi.launchAirMission('base', b, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { bombType: 'gp', baseTargetMode: 'airfield', useAtomicBomb, nowHour: turn, airborneEscortCount: baseAirborneEscort }, battleState.factions, targetPick.base.short, targetPick.base.id);
            if (launchRes.ok && launchRes.flight) {
              battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastBaseStrikeTurn = turn; b.aiLastStrikeTurn = turn;
              if (launchRes.flight.longRange) b.aiLastLongBaseStrikeTurn = turn;
              return;
            }
          }
        } else if (!stCap.canStrike && !alreadyStriking && b.airType === 'airfield' && hoursSinceStamp(b.aiLastBaseStrikeTurn) >= 4 && availAvgas >= 40 && (b.ammo || 0) >= 30) {
          const ftrCap = airApi.getStrikeCapability('base', b, { waveType: 'fighter_only' }, battleState.factions);
          if (ftrCap.canStrike && ftrCap.strikeCount >= 4 && ftrCap.maxRangeNm >= 120) {
            // 戦闘機掃射も攻撃配分の対象にする（同種欠陥の横断是正）
            let targetPick = null;
            let sweepBestScore = null;
            const sweepExclude = new Set();
            for (let attempt = 0; attempt < 24; attempt++) {
              const picked = pickStrikeTargetFromIntel(b,
                Math.min(ftrCap.maxRangeNm, 180), true, sweepExclude);
              if (!picked) break;
              // 掃射は基地目標のみ発進処理があるため、艦隊が選ばれて
              // 空振りしないよう除外して基地候補へ回す（監査2026-12-30）
              if (picked.kind !== 'base') {
                sweepExclude.add(`fleet:${picked.contact.fleetRef.id}`);
                continue;
              }
              if (strikeAllocationReject(picked, ftrCap.totalPlanes)) {
                if (sweepBestScore == null) sweepBestScore = picked.score;
              } else {
                if (sweepBestScore == null
                  || picked.score >= sweepBestScore - 28) targetPick = picked;
                break;
              }
              sweepExclude.add(picked.kind === 'fleet'
                ? `fleet:${picked.contact.fleetRef.id}` : `base:${picked.base.id}`);
            }
            if (targetPick?.kind === 'base') {
              const launchRes = airApi.launchAirMission('base', b, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { waveType: 'fighter_only', baseTargetMode: 'airfield', nowHour: turn, airborneEscortCount: baseAirborneEscort }, battleState.factions, targetPick.base.short, targetPick.base.id);
              if (launchRes.ok && launchRes.flight) {
                battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); b.aiLastBaseStrikeTurn = turn;
                return;
              }
            }
          }
        }

        const reconCap = airApi.getReconCapability('base', b, 3, battleState.factions);
        if (reconCap.useDedicated && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'base' && fl.originId === b.id && fl.mission === 'recon') && hoursSinceStamp(b.aiLastReconTurn) >= 4 && availAvgas >= 40) {
          const bearing = chooseSearchBearing(b.lat, b.lon, defaultSearchBearing(b));
          const lines = Math.min(reconCap.maxLines, b.airType === 'seaplane' ? 3 : 2);
          const recRes = airApi.launchReconSector('base', b, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, Math.max(200, Math.round(reconCap.maxRangeNm * 0.74))), spreadDeg: lines > 1 ? 65 : 0, lineCount: lines, twoStage: Boolean(reconCap.twoStageSearch) }, phase, battleState.factions);
          if (recRes.ok && recRes.flights?.length) {
            battleState.airFlights.push(...recRes.flights); activeAiFlights.push(...recRes.flights); b.aiLastReconTurn = turn;
          }
        }
      });


      // 推定航空圏・作戦計画は上部（基地航空の目標選定より前）で導出済み。
      // 水上艦隊の任務付与（AI戦力発揮第2段階2026-12-29）: 夜間艦砲
      // 射撃1艦隊・輸送掩護1艦隊・軽警戒隊の哨戒を、推定と自軍状態
      // だけで割り当てる。戦略海戦（encounter）では戦略側の作戦命令と
      // 競合するため付与せず、従来の接触・待機判断に委ねる。
      const surfaceMissionByFleetId = new Map();
      // 砲撃記録は任務が外れても艦隊に残す（監査2026-12-29）: 任務ごと
      // 消えると、別艦隊が同夜に同じ目標を再砲撃し得た。型検証と
      // 未来値の丸めは任務状態と同じ扱いにする。
      const validLastBombard = (raw) => (raw && typeof raw === 'object'
        && !Array.isArray(raw) && typeof raw.targetId === 'string'
        && Number.isFinite(raw.turn)
        ? { targetId: raw.targetId,
          turn: Math.max(0, Math.min(turn, Math.floor(raw.turn))) }
        : null);
      const recentBombardOnTarget = (targetId, exceptFleetId = null) =>
        (battleState.fleets || []).some((f) => f.id !== exceptFleetId
          && (f.owner === aiSide || logi.isAlliedFaction?.(f.owner, aiSide))
          && (() => {
            const lb = validLastBombard(f.aiLastBombard);
            return Boolean(lb && lb.targetId === targetId && turn - lb.turn < 12);
          })());
      if (!airOnly && !battleState.encounter) {
        const validSurfaceMission = (raw) => (raw && typeof raw === 'object'
          && !Array.isArray(raw)
          && ['bombard', 'cover', 'patrol'].includes(raw.kind)
          && typeof raw.targetId === 'string'
          ? { kind: raw.kind, targetId: raw.targetId,
            lastBombardTurn: Number.isFinite(raw.lastBombardTurn)
              ? Math.max(0, Math.min(turn, Math.floor(raw.lastBombardTurn))) : 0 }
          : null);
        const surfaceInfo = (f) => {
          if (['CV', 'TP', 'SS'].includes(f.type) || f.withdrawDest
            || f.dockedBaseId || f.stance === 'avoid'
            || f.aiInvasionTargetId) return null;
          const alive = (f.ships || []).filter((sh) => !sh.sunk);
          if (!alive.length) return null;
          // 種別が水上でも空母・輸送船・潜水艦を含む混成艦隊は回さない
          // （監査2026-12-29）
          const carrierRoles = global.SolomonConstants.CARRIER_ROLES || [];
          if (alive.some((sh) => {
            const role = shipApi.SHIP_CLASSES?.[sh.classKey]?.role;
            return carrierRoles.includes(role) || role === 'TP' || role === 'SS';
          })) return null;
          const hasRiverine = logi.fleetRiverineShips
            ? logi.fleetRiverineShips(f).length > 0
            : alive.some((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
          if (hasRiverine) return null;
          const gun = alive.reduce((a, sh) => {
            const sev = shipApi.getShipEffectiveStats(sh, aiFact).severity || 0;
            return a + (shipApi.SHIP_CLASSES?.[sh.classKey]?.gunPower || 0)
              * (sev >= 3 ? 0 : sev >= 2 ? 0.5 : sev >= 1 ? 0.85 : 1);
          }, 0);
          const spec = logi.getFleetMovementSpec?.(f, aiFact) || { cruiseKt: 14, maxKt: 18 };
          const cruiseKt = Math.max(1, spec.cruiseKt || 14);
          return { f, gun, aliveCount: alive.length,
            cruiseKt, maxKt: Math.max(cruiseKt, spec.maxKt || cruiseKt),
            fuelRatio: (f.fuel || 0) / Math.max(1, f.maxFuel || 1000),
            heavyDamaged: alive.some((sh) => (shipApi.getShipEffectiveStats(sh, aiFact).severity || 0) >= 3),
            // 中破以上の割合（第4段階: 損傷の進んだ艦隊へ砲撃・掩護
            // 任務を新たに割り当てない）
            mediumRatio: alive.length ? alive.filter((sh) =>
              (shipApi.getShipEffectiveStats(sh, aiFact).severity || 0) >= 2).length
              / alive.length : 0,
            existing: validSurfaceMission(f.aiSurfaceMission) };
        };
        const surfaceFleets = aiFleets.map(surfaceInfo).filter(Boolean);
        const assignMission = (info, kind, targetId) => {
          // 任務が切り替わっても砲撃時刻は保持する（同夜再砲撃の防止）。
          // 任務が一度外れた艦隊でも艦隊側の砲撃記録から引き継ぐ。
          const mission = { kind, targetId,
            lastBombardTurn: Math.max(info.existing?.lastBombardTurn || 0,
              validLastBombard(info.f.aiLastBombard)?.turn || 0) };
          info.f.aiSurfaceMission = mission;
          surfaceMissionByFleetId.set(info.f.id, { ...mission, info });
        };
        // 夜間艦砲射撃: 夜戦志向のドクトリンだけが実施する。目標は
        // 推定で滑走路がまだ生きている既知の敵飛行場のうち、到達
        // 可能なもの。1陣営1目標・1艦隊まで。
        // 国別条件（歴史考証2026-12-29）: 連合/非連合の二分では
        // ソ連・ドイツ・タイ等まで日本式夜戦志向になり、英国は米式
        // 電探戦訓まで砲撃できなかった。日本は夜戦志向、英国は1940年
        // 以降（地中海の沿岸砲撃・夜戦実績）、米豪蘭は1943年の電探
        // 射撃戦訓の解禁後（SG電探技術単独では開かない。ソロモンで
        // 米側の夜間飛行場砲撃が始まるのは1943年1月のムンダ・ビラ）、
        // その他は攻勢個性が突出する場合だけに限る。
        const canBombardDoctrine = aiSide === 'JP'
          ? doctrine.nightAggression
          : aiSide === 'UK' ? eraYear >= 1940
          : ((aiFact?.unlockedDoctrines || []).includes('us_doc_radar_gunnery')
            || personality.aggression - personality.caution > 0.75);
        // 実行可能な艦隊だけで目標を選ぶ（監査2026-12-29）: 条件を
        // 満たさない艦隊の近さで目標を決めると、届く別目標を塞ぐ。
        // 保持者も弾薬50%以上を必須にする（35〜49%では砲撃も帰投も
        // できず任務を占有し続けた）。
        const bombardCapable = surfaceFleets.filter((i) => i.gun >= 70
          && i.maxKt >= 24 && !i.heavyDamaged && i.mediumRatio < 0.5 && i.fuelRatio >= 0.45
          && (i.f.ammoPct ?? 100) >= 50);
        if (canBombardDoctrine && bombardCapable.length) {
          // 目標は到達可能な艦隊がいる候補からだけ選ぶ（監査2026-12-31
          // M3: 最寄り距離だけで目標を決め、届く艦隊がいない目標が
          // 届く別目標を塞いで砲撃任務自体が消えていた）
          const reachableFleetFor = (eb) => bombardCapable
            .filter((i) => {
              const dist = logi.calcNauticalMiles(i.f.lat, i.f.lon, eb.lat, eb.lon);
              const reachable = isDark
                ? dist - 15 <= Math.max(0,
                  (hour >= 18 ? 29 - hour : 5 - hour) - 1) * i.maxKt
                : dist - hoursToDusk * i.cruiseKt <= darknessHours * i.maxKt * 0.8 + 40;
              return dist <= 460 && reachable;
            })
            .map((i) => {
              const dist = logi.calcNauticalMiles(i.f.lat, i.f.lon, eb.lat, eb.lon);
              const holder = i.existing?.kind === 'bombard'
                && i.existing.targetId === eb.id;
              return { info: i, dist, score: Math.min(i.gun, 120) + i.maxKt * 2
                - dist * 0.25 - i.aliveCount * 4
                + personality.aggression * 20 + (holder ? 60 : 0) };
            })
            .sort((a, b) => b.score - a.score)[0] || null;
          const targetPick = enemyAirBases
            .filter(({ base: eb, est }) => est.estAirFacilityKind === 'airfield'
              && (est.runwayDamageEst == null || est.runwayDamageEst < 70)
              && !(isDark && recentBombardOnTarget(eb.id)))
            .map(({ base: eb, est }) => {
              const fleetPick = reachableFleetFor(eb);
              if (!fleetPick) return null;
              return { base: eb, est, fleetPick,
                score: est.airbaseLv * 24 + Math.min(60, est.airCount || 0) * 0.5
                  - (est.runwayDamageEst || 0) * 0.35 - fleetPick.dist * 0.12
                  + ((logi.getBasePersonalityAiFactors?.(eb, { friendly: false })?.captureValue || 1) - 1) * 40
                  + suppressionBonusFor(eb.id) };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)[0] || null;
          if (targetPick) assignMission(targetPick.fleetPick.info, 'bombard', targetPick.base.id);
        }
        // 輸送掩護: 兵員・物資を積んだ自軍輸送船団へ、水上艦隊1隊を
        // 随伴させる。中止済み船団には付けない。
        // 候補述語は作戦計画・直掩と統一し、到達済み（揚陸中）の船団は
        // 外す（監査2026-12-31 M5: 停泊中積載船団にも掩護が付いていた）
        const convoyCandidates = aiFleets.filter(isConvoyCandidate)
          .filter((f) => {
            const dest = estimateConvoyDest(f);
            return !dest || logi.calcNauticalMiles(f.lat, f.lon,
              dest.base.lat, dest.base.lon) > 14;
          })
          .sort((a, b) => ((convoyPlanByFleetId.get(b.id)?.urgency || 0)
              - (convoyPlanByFleetId.get(a.id)?.urgency || 0))
            || ((b.troopLoad || []).reduce((x, u) => x + (Number.isFinite(u?.manpower) ? Math.max(0, u.manpower) : 0), 0)
              - (a.troopLoad || []).reduce((x, u) => x + (Number.isFinite(u?.manpower) ? Math.max(0, u.manpower) : 0), 0)));
        // 最大の船団に掩護が届かない場合は、届く別船団へ付ける
        // （監査2026-12-29）
        for (const convoyPick of convoyCandidates) {
          const convoyCruiseKt = convoyPlanByFleetId.get(convoyPick.id)?.cruiseKt
            || Math.max(1, logi.getFleetMovementSpec?.(convoyPick, aiFact)?.cruiseKt || 11);
          const coverPick = surfaceFleets
            .filter((i) => !surfaceMissionByFleetId.has(i.f.id)
              && i.gun >= 45 && !i.heavyDamaged && i.mediumRatio < 0.5 && i.fuelRatio >= 0.4
              && (i.f.ammoPct ?? 100) >= 35
              // 掩護艦隊は船団の巡航速力に追随できる速力を持つこと（M5）
              && i.maxKt >= convoyCruiseKt
              && logi.calcNauticalMiles(i.f.lat, i.f.lon, convoyPick.lat, convoyPick.lon) <= 380)
            .map((i) => {
              const dist = logi.calcNauticalMiles(i.f.lat, i.f.lon,
                convoyPick.lat, convoyPick.lon);
              const holder = i.existing?.kind === 'cover'
                && i.existing.targetId === convoyPick.id;
              return { info: i, score: Math.min(i.gun, 120) + i.maxKt
                - dist * 0.3 + personality.logisticsCare * 20 + (holder ? 60 : 0) };
            })
            .sort((a, b) => b.score - a.score)[0] || null;
          if (coverPick) {
            assignMission(coverPick.info, 'cover', convoyPick.id);
            break;
          }
        }
        // 警戒哨戒: 軽艦隊（駆逐隊・砲撃力の小さい隊）は自軍飛行場の
        // 接近路で哨戒する。米警戒隊の対称化（砲撃には回さない）。
        surfaceFleets
          .filter((i) => !surfaceMissionByFleetId.has(i.f.id)
            && (i.f.type === 'DD' || i.gun < 70) && !i.heavyDamaged && i.mediumRatio < 0.5
            && i.fuelRatio >= 0.4 && (i.f.ammoPct ?? 100) >= 35)
          .forEach((i) => {
            const ownBase = aiBases
              .filter((b) => (b.airbaseLv || 0) > 0
                && (b.airType === 'airfield' || b.airType === 'seaplane'))
              // 保持ボーナスは選定順位だけに使い、120nm判定は実距離で
              // 行う（保持者だけ180nmまで緩んでいた。監査2026-12-29）
              .map((b) => {
                const d = logi.calcNauticalMiles(i.f.lat, i.f.lon, b.lat, b.lon);
                return { b, d, sortD: d
                  - (i.existing?.kind === 'patrol' && i.existing.targetId === b.id ? 60 : 0) };
              })
              .filter((x) => x.d <= 120)
              .sort((a, b) => a.sortD - b.sortD)[0]?.b || null;
            if (ownBase) assignMission(i, 'patrol', ownBase.id);
          });
        // 未割当艦隊の旧任務は消す（目標喪失・弾薬不足・回避姿勢・
        // 帰投指令で残さない）
        aiFleets.forEach((f) => {
          if (!surfaceMissionByFleetId.has(f.id)) delete f.aiSurfaceMission;
        });
      } else {
        // 付与しない経路（encounter・airOnly）でも旧任務と砲撃記録は
        // 残さない（監査2026-12-29）
        aiFleets.forEach((f) => {
          delete f.aiSurfaceMission;
          delete f.aiLastBombard;
        });
      }

      const aiExitZones = (Array.isArray(battleState.withdrawalZones)
        ? battleState.withdrawalZones : defaultExitZones)
        .filter((z) => z && Number.isFinite(z.lat) && Number.isFinite(z.lon)
          && (z.owner === aiSide
            || logi.isAlliedFaction?.(z.owner, aiSide)));
      aiFleets.forEach((f) => {
        if (f.withdrawDest) return;
        logi.ensureFleetIntel?.(f);

        let fuelRatio = (f.fuel || 0) / Math.max(1, f.maxFuel || 1000);
        const ammoLow = (f.ammoPct ?? 100) < 35;
        const damagedShips = (f.ships || []).filter((sh) => !sh.sunk && shipApi.getShipEffectiveStats(sh, aiFact).severity >= 3);
        // 河川港は遡航区分内で入港可な場合だけ帰投先にし、内陸拠点への誤帰投をしない
        const nearestPort = aiBases.filter((b) => (b.portLv || 0) >= 2 && b.isPort !== false && logi.canFleetDock(f, b).ok).sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0]
          // 自軍港が無ければ同盟港へ帰る（監査2026-12-29）
          || (battleState.bases || []).filter((b) => logi.isAlliedFaction?.(b.owner, aiSide)
            && (b.portLv || 0) >= 1 && b.isPort !== false && logi.canFleetDock(f, b).ok)
            .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null;
        const nearestExit = aiExitZones.sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null;
        const nearBaseInfo = logi.findNearbyFriendlyBase?.(f, 15, battleState.bases);

        if (airOnly && f.type !== 'CV') return;
        // 河川艦艇を含む艦隊（純河川・混成とも）は帰投以外は現位置待機に
        // 寄せる（河川港第2段階2a）。このループ内の艦隊移動命令は潜水艦
        // 哨戒・退避・空母機動・輸送船上陸・水上艦隊交戦/哨戒の全てが
        // assignSeaRoute 経由で、ここで止めれば素通りは残らない。
        // 戦域離脱（withdrawDest）艦隊は帰投そのものなので末尾ループで
        // 従来どおり処理する。airOnly時は艦隊移動自体が無いため対象外。
        const hasRiverine = logi.fleetRiverineShips
          ? logi.fleetRiverineShips(f).length > 0
          : (f.ships || []).some((sh) => !sh.sunk && shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
        if (hasRiverine) { // airOnlyでも混成空母艦隊は発進させない
          if (nearBaseInfo && (fuelRatio < 0.85 || (f.ammoPct ?? 100) < 85 || (f.waterPct ?? 100) < 80)) {
            logi.resupplyFleetAtBase?.(f, nearBaseInfo.base, turn);
          }
          f.speedMode = 'cruise'; f.radioSilence = true; f.zigzag = false; f.aswSweepMode = false;
          // 帰投先は入港可な自軍港（港Lv1・河川港含む）を距離順に試す。
          // 戦術マップには河川via計画が無いため、経路が引ける最寄り港へ
          // 寄せ、引けなければ現位置で待機する（直線で陸を切らない）。
          const homePorts = aiBases
            .filter((b) => (b.portLv || 0) >= 1 && b.isPort !== false && logi.canFleetDock(f, b).ok)
            .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon));
          let routed = false;
          for (const home of homePorts) {
            if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 12) {
              f.waypoints = []; f.collisionIsland = null; routed = true; break;
            }
            if (trySetRouteTo(f, home.lat, home.lon)) { routed = true; break; }
          }
          if (!routed) { f.waypoints = []; f.collisionIsland = null; }
          return;
        }
        if (f.type === 'SS') {
          shipApi.ensureSubmarineState?.(f);
          const hasTorps = (f.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0);
          if (nearBaseInfo && (!hasTorps || fuelRatio < 0.45)) logi.resupplyFleetAtBase?.(f, nearBaseInfo.base, turn);
          if ((!hasTorps || fuelRatio < 0.25 || damagedShips.length > 0) && nearestPort) {
            f.subDepth = phase === 'night' ? 'surface' : 'periscope'; f.speedMode = 'cruise';
            assignSeaRoute(f, nearestPort.lat, nearestPort.lon);
            return;
          }
          const nearEnemy = [...visibleContacts, ...recentGhostContacts]
            .map((c) => ({ c, d: logi.calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) }))
            .sort((a, b) => a.d - b.d)[0] || null;
          const batPct = f.batteryPct ?? 100;
          f.subDepth = batPct <= 8 ? 'surface'
            : (f.suppressedTurns || 0) > 0 ? 'deep'
            : ((batPct <= 22 && (!nearEnemy || nearEnemy.d > 28)) || (phase === 'night' && (!nearEnemy || nearEnemy.d > 24) && batPct < 85)) ? 'surface' : 'periscope';
          f.radioSilence = true;
          if (nearEnemy && nearEnemy.d <= 75) {
            f.speedMode = 'cruise';
            assignSeaRoute(f, nearEnemy.c.estLat, nearEnemy.c.estLon);
          } else if (!f.waypoints?.length) {
            const ambushPt = inSolomonTheater
              ? (SUB_PATROL_ANCHORS[f.id] || (isAllies ? [-7.25, 156.25] : [-10.50, 162.60]))
              : [f.lat, f.lon];
            assignSeaRoute(f, ambushPt[0] + Math.sin(turn * 0.4) * 0.25, ambushPt[1] + Math.cos(turn * 0.4) * 0.25);
          }
          return;
        }

        const cvShips = (f.ships || []).filter((sh) => !sh.sunk && global.SolomonConstants.CARRIER_ROLES.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role));
        let cvInoperable = cvShips.length > 0 && cvShips.every((sh) => !shipApi.getShipEffectiveStats(sh, aiFact).canOperateAircraft);
        if (nearBaseInfo && (fuelRatio < 0.85 || (f.ammoPct ?? 100) < 85 || (f.waterPct ?? 100) < 80)) {
          logi.resupplyFleetAtBase?.(f, nearBaseInfo.base, turn);
        }

        // AI洋上給油（2026-12-26）: 燃料撤退判定の前に、閾値+0.10未満で
        // 45nm以内に友軍給油艦隊が既にいる場合だけ給油を受ける
        // （1時間最大25%・ターン予算キー。給油側の任務は変えない。
        // 河川・潜航艦隊は上の分岐で処理済みのため対象外。ログなし）
        if (!airOnly && logi.aiRefuelFromNearbyOiler) {
          const refueled = logi.aiRefuelFromNearbyOiler(f, battleState.fleets, {
            threshold: doctrine.retreatFuelThreshold,
            budgetKey: `tac-${turn}`,
            playerSide: battleState.playerSide || 'JP'
          });
          if (refueled.ok) fuelRatio = refueled.ratioAfter;
        }
        // 離脱・中止判断の拡張（AI戦力発揮第4段階2026-12-29）:
        // 中破艦の分離帰投、損傷割合による艦隊ごと帰投、損傷艦隊の
        // 高速帰投。判断材料は自軍損傷と推定航空圏・個性だけ。
        const aliveShipsNow = (f.ships || []).filter((sh) => !sh.sunk);
        const severityNow = (sh) => shipApi.getShipEffectiveStats(sh, aiFact).severity || 0;
        const mediumShips = aliveShipsNow.filter((sh) => severityNow(sh) >= 2);
        const healthyShips = aliveShipsNow.filter((sh) => severityNow(sh) < 2);
        let mediumRatio = aliveShipsNow.length
          ? mediumShips.length / aliveShipsNow.length : 0;
        // 艦隊ごと帰投する損傷割合: 慎重な国は早め、過信・維持固執の
        // 強い国は粘る（日本1942年は約0.85、米1942年は約0.64）
        const fleetRetreatDamageRatio = Math.max(0.45, Math.min(0.9,
          0.70 - personality.caution * 0.15 + personality.overconfidence * 0.1
          + personality.holdfast * 0.05
          + (f.stance === 'aggressive' ? 0.1 : f.stance === 'avoid' ? -0.1 : 0)));
        const dangerHere = dangerAt(f.lat, f.lon);
        // 退避判定の有効半径: 長航続基地航空の推定圏（最大約1,050nm）
        // の縁まで艦隊を退かせると作戦海域から消えてしまうため、
        // 基地圏は480nm（標準攻撃半径＋余裕）で頭打ちにする。
        // 空母圏は標準攻撃半径420nmそのまま。
        const dangerEffRadius = dangerHere
          ? Math.min(dangerHere.z.radiusNm, dangerHere.z.baseId ? 480 : dangerHere.z.radiusNm)
          : 0;
        const dangerDepth = dangerHere ? dangerEffRadius - dangerHere.d : -Infinity;
        // 中破艦分離: 大破艦がいる／中破2隻以上／中破の主力艦が推定
        // 航空圏の深部にいる場合、損傷艦だけを護衛付きで切り離して
        // 帰投させ、本隊は任務を続ける（神通型。歴史考証2026-12-29:
        // 巡洋艦級には駆逐艦1〜2隻、護衛は艦隊駆逐艦の1/3まで）。
        // 損傷が艦隊の大半なら分離せず艦隊ごと帰投する（下の判定）。
        let soleCvRetreat = false;
        if (!airOnly && mediumShips.length && healthyShips.length >= 2
          && mediumRatio < fleetRetreatDamageRatio
          && !['TP', 'SS'].includes(f.type) && !f.dockedBaseId
          && !f.aiInvasionTargetId && !f.ratTransport && !f.aiEvacuation
          && !f.aiRiverBlockade && !f.pendingConvoyRouteId
          && !(f.troopLoad || []).some((u) => (u.manpower || 0) > 0)
          && !Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)
          && !Object.values(f.equipmentCargo?.aircraft || {}).some((v) => (v || 0) > 0)
          && !Object.values(f.equipmentCargo?.weapons || {}).some((v) => (v || 0) > 0)
          // 再分離の間隔（護衛を少しずつ削るループ防止。監査2026-12-29）
          && !(Number.isFinite(f.aiLastDetachTurn) && f.aiLastDetachTurn <= turn
            && turn - f.aiLastDetachTurn < 6)
          && f.aiRetreatOrder !== true && shipApi.splitFleet) {
          const capitalRoles = ['CV', 'CVL', 'CVE', 'BB', 'BC', 'CA', 'CL', 'CS', 'AV'];
          const roleNow = (sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.role || 'DD';
          const detachDepth = Math.max(20, Math.min(140,
            70 - personality.caution * 50 + personality.overconfidence * 30
            + personality.holdfast * 20
            + (f.stance === 'aggressive' ? 40 : f.stance === 'avoid' ? -40 : 0)));
          const detachWarranted = damagedShips.length > 0
            || mediumShips.length >= 2
            || (mediumShips.some((sh) => capitalRoles.includes(roleNow(sh)))
              && !isDark && dangerDepth > detachDepth * 0.6)
            || (!isDark && dangerDepth > detachDepth);
          // 混成（輸送船・潜水艦入り）・修理改装中・配備予約艦を含む
          // 艦隊は分離しない（貨物・部隊・電池の巻き込み防止）
          const detachable = aliveShipsNow.every((sh) => !sh.repairJob && !sh.refitJob
            && !sh.pendingDetach && !sh.pendingConvoyRouteId
            && !['TP', 'SS'].includes(roleNow(sh)));
          if (detachWarranted && detachable) {
            const healthyEscorts = healthyShips
              .filter((sh) => ['DD', 'DE', 'PB'].includes(roleNow(sh)))
              .sort((a, b) => severityNow(a) - severityNow(b));
            const needsEscort = mediumShips.some((sh) => capitalRoles.includes(roleNow(sh)));
            // 護衛は最大2隻・艦隊駆逐艦の1/3まで。本隊に最低2隻残す。
            const escortCount = needsEscort
              ? Math.min(healthyEscorts.length >= 4 ? 2 : 1, Math.ceil(healthyEscorts.length / 3),
                Math.max(0, healthyShips.length - 2)) : 0;
            // 主力艦分離に護衛が付けられない場合は分離しない（単独帰投防止。
            // 監査2026-12-29）。単独空母の分離もせず艦隊ごと退避へ回す
            // （エンタープライズ型。本隊に空母が残る場合のみ分離する）。
            const soleCvDetach = mediumShips.some((sh) => roleNow(sh) === 'CV')
              && !healthyShips.some((sh) => roleNow(sh) === 'CV');
            if (soleCvDetach) soleCvRetreat = true;
            const detachedSet = new Set([...mediumShips,
              ...healthyEscorts.slice(0, escortCount)]);
            const indices = aliveShipsNow
              .map((sh, idx) => (detachedSet.has(sh) ? idx : -1))
              .filter((idx) => idx >= 0);
            const splitRes = indices.length && indices.length < aliveShipsNow.length
              && !soleCvDetach && !(needsEscort && escortCount === 0)
              ? shipApi.splitFleet(f, indices, battleState) : null;
            if (splitRes?.ok && splitRes.newFleet) {
              const det = splitRes.newFleet;
              det.aiRetreatOrder = true;
              det.aiLastDetachTurn = turn;
              f.aiLastDetachTurn = turn;
              det.aiRetreatPrevStance = f.stance || 'cautious';
              det.stance = 'avoid';
              det.strategicZoneId = f.strategicZoneId;
              det.ecoFuelMultiplier = f.ecoFuelMultiplier;
              det.tacticalCommand = f.tacticalCommand;
              delete det.aiSurfaceMission;
              delete det.aiTpMission;
              delete det.airStandingOrder;
              // 母艦が分離側へ移り本隊に空母が残らない場合、飛行中の
              // 航空隊の帰還先も分離艦隊へ付け替える
              const mainHasCv = (f.ships || []).some((sh) => !sh.sunk
                && global.SolomonConstants.CARRIER_ROLES.includes(roleNow(sh)));
              const detHasCv = (det.ships || []).some((sh) => !sh.sunk
                && global.SolomonConstants.CARRIER_ROLES.includes(roleNow(sh)));
              if (!mainHasCv && detHasCv) {
                (battleState.airFlights || []).forEach((fl) => {
                  if (fl.originType === 'fleet' && fl.originId === f.id) fl.originId = det.id;
                });
              }
              // 分離艦隊は次ターンの帰投判定で即座に帰投経路へ入る。
              // 今ターンは推定航空圏の縁か帰投先へ向けて離脱を始める。
              const detFuelRatio = (det.fuel || 0) / Math.max(1, det.maxFuel || 1000);
              det.speedMode = detFuelRatio < 0.18 ? 'cruise'
                : (!isDark && dangerHere) || damagedShips.length ? 'max' : 'cruise';
              det.formation = 'ring'; det.radioSilence = true;
              if (nearestPort && logi.canFleetDock(det, nearestPort).ok
                && logi.calcNauticalMiles(det.lat, det.lon,
                nearestPort.lat, nearestPort.lon) > 12) {
                assignSeaRoute(det, nearestPort.lat, nearestPort.lon);
              } else if (nearestExit) {
                assignSeaRoute(det, nearestExit.lat, nearestExit.lon);
              }
              // 敵の損傷分離は漏らさない（自軍・同盟分だけ伝える）
              if (aiSide === viewerSide || logi.isAlliedFaction?.(aiSide, viewerSide)) {
                logs.push(`・${f.short}は損傷艦を分離艦隊（${splitRes.detachedNames.join('・')}）として帰投させ、本隊は作戦を続けます。`);
              }
              // 本隊の損傷艦は分離済みのため、このターンの帰投判定は
              // 残存艦で再評価する（大破艦の残留で本隊まで帰らない）
              damagedShips.length = 0;
              mediumShips.length = 0;
              // 本隊の帰投判定は残存艦で再評価する（分離した運用不能
              // 空母の stale 値で本隊まで帰らない。監査2026-12-29）
              const mainAlive = (f.ships || []).filter((sh) => !sh.sunk);
              mediumRatio = mainAlive.length
                ? mainAlive.filter((sh) => severityNow(sh) >= 2).length / mainAlive.length : 0;
              const mainCv = mainAlive.filter((sh) => global.SolomonConstants.CARRIER_ROLES.includes(roleNow(sh)));
              cvInoperable = mainCv.length > 0
                && mainCv.every((sh) => !shipApi.getShipEffectiveStats(sh, aiFact).canOperateAircraft);
            }
          }
        }

        const isLatePhaseRetreat = turn >= 58 && (f.type === 'CV' || fuelRatio < 0.48);
        // 交戦姿勢（プレイヤー指定）を個性より優先する: 回避優先は早めに引き、
        // 積極は粘る。慎重は従来どおり。
        const stanceRetreatAdj = f.stance === 'avoid' ? 0.08 : f.stance === 'aggressive' ? -0.05 : 0;
        const retreatFuelThreshold = Math.max(0.15, Math.min(0.6,
          doctrine.retreatFuelThreshold + stanceRetreatAdj
          + personality.caution * 0.03 - personality.holdfast * 0.02));
        const genericRetreat = !airOnly
          && (fuelRatio < retreatFuelThreshold || ammoLow
            || damagedShips.length > 0
            || mediumRatio >= fleetRetreatDamageRatio
            || f.aiRetreatOrder === true || cvInoperable || soleCvRetreat
            || isLatePhaseRetreat)
          && (nearestPort || nearestExit);
        if (genericRetreat && f.type === 'TP') {
          // 汎用帰投が輸送分岐より先に働いても任務中止として記録し、
          // 掩護任務の解除条件と噛み合わせる（2026-12-30）。
          // 任務未作成でも中止を記録し、掩護が帰投中の船団へ
          // 付き続けないようにする（監査2026-12-30）
          if (f.aiTpMission && typeof f.aiTpMission === 'object'
            && !Array.isArray(f.aiTpMission)
            && typeof f.aiTpMission.destId === 'string') {
            f.aiTpMission.aborted = true;
          } else if (!f.aiTpMission) {
            f.aiTpMission = { escort0: 0, tp0: 0, destId: '', aborted: true };
          }
        }
        if (genericRetreat) {
          // 損傷艦隊の高速帰投（第4段階）: 推定航空圏内・大破艦ありでは
          // eco固定にせず最大船速で離脱し、圏外では巡航、燃料が乏しい
          // 場合だけ経済航行で帰る（圏内滞在を長引かせない）。
          f.speedMode = fuelRatio < 0.15 ? 'eco'
            : ((!isDark && dangerDepth > -60) || damagedShips.length > 0) && fuelRatio >= 0.22 ? 'max'
            : fuelRatio < retreatFuelThreshold && dangerDepth <= -60 ? 'eco' : 'cruise';
          f.formation = 'ring'; f.radioSilence = true;
          if (nearestPort && logi.calcNauticalMiles(f.lat, f.lon,
            nearestPort.lat, nearestPort.lon) <= 12) {
            // 帰投先へ着いた艦隊は港前で待機する。帰投指令は入港
            // （戦略側）で解く。ここで解くと翌ターンに損傷したまま
            // 哨戒等へ再出港するため解かない（監査2026-12-29）。
            f.waypoints = []; f.collisionIsland = null;
            return;
          }
          const preferExit = nearestExit && (cvInoperable || damagedShips.length >= 2 || isLatePhaseRetreat || !nearestPort || logi.calcNauticalMiles(f.lat, f.lon, nearestExit.lat, nearestExit.lon) < logi.calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon));
          if (preferExit) {
            if (logi.calcNauticalMiles(f.lat, f.lon, nearestExit.lat, nearestExit.lon) <= (nearestExit.radiusNm || 32)) {
              const wRes = logi.withdrawFleetFromTheater?.(f, battleState, nearestExit, damagedShips.length > 0 || cvInoperable ? '損傷退避' : '作戦完了帰投');
              if (wRes?.ok) logs.push((aiSide === viewerSide || logi.isAlliedFaction?.(aiSide, viewerSide))
                ? `【戦域離脱】${f.name}は${wRes.destLabel}へ向けて戦域から離脱しました（生還${wRes.shipCount}隻）。`
                : '【戦域離脱】敵艦隊が戦域から離脱した模様です。');
            } else {
              assignSeaRoute(f, nearestExit.lat, nearestExit.lon);
            }
          } else if (nearestPort) {
            if (logi.calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon) > 12) assignSeaRoute(f, nearestPort.lat, nearestPort.lon);
            else {
              f.waypoints = []; f.collisionIsland = null;
              // 港前待機。帰投指令の解除は入港時（戦略側・書き戻し時）
            }
          }
          return;
        }

        let launchedAirThisTurn = false;
        if (isDayOrTwilight && f.type === 'CV' && !cvInoperable) {
          const ord = airApi.ensureUnitOrdnance('fleet', f);
          ord.capRatio = mem.alertLevel > 0 || enemyCvPerceived ? doctrine.capAlertRatio : doctrine.capBaseRatio;
          const fleetAirborneEscort = airApi.countAirborneEscort?.(battleState.airFlights, 'fleet', f.id) || 0;
          const stCap = airApi.getStrikeCapability('fleet', f, { bombType: 'gp', airborneEscortCount: fleetAirborneEscort }, battleState.factions);
          // 空母の第2波（第5段階2026-12-29）: 史実では第1波の約70分後に
          // 予備甲板分の第2波を発進させた（第二次ソロモン海戦の翔鶴・瑞鶴）。
          // 従来AIは攻撃隊飛行中は次波を出せず単波運用だった。第1波発進から
          // 1時間以上経ち、残存攻撃機が8機以上あれば第2波を許可する
          // （同時2波まで。帰還機の再出撃は従来どおり飛行終了後）。
          const ownStrikeFlights = activeAiFlights.filter((fl) => fl.originType === 'fleet' && fl.originId === f.id && fl.mission === 'strike').length;
          const secondWaveOk = ownStrikeFlights === 1 && stCap.strikeCount >= 8
            && Number.isFinite(f.aiLastStrikeTurn)
            && hoursSinceStamp(f.aiLastStrikeTurn) >= 1;
          if (stCap.canStrike && (ownStrikeFlights === 0 || secondWaveOk) && turn >= mem.strikeCooldownUntil && (f.ammoPct ?? 100) >= 25) {
            // 空母AIの飛行場攻撃「制圧任務」（2027-01-01再設計）:
            // 龍驤分派隊の史実任務（ヘンダーソン攻撃）のように、空母が
            // 敵飛行場を制圧する任務を両陣営共通の規則として解禁する。
            // 条件は推定と自軍状態だけ:
            // - 艦隊目標を絶対優先する。射程内に知覚した敵艦隊接触が
            //   ある間は飛行場攻撃へ回らない（制圧ボーナスで艦隊決戦を
            //   潰さない）。
            // - 対象は陸上飛行場のみ（推定施設種別）。小規模水上機基地へ
            //   空母の攻撃隊を繰り返し送る形は入れない。
            // - 同一空母艦隊では48時間に1回まで（作戦単位の制圧任務）。
            //   第2波では飛行場攻撃をしない。
            // - 軽空母級分派隊の制圧は、自軍船団の突入・待機に連動する
            //   制圧対象（suppressionBonus）に限る。
            // 攻撃隊の存在は、守備側の警戒圏探知から発進元海面推定と
            // して敵の索敵・警戒へ伝わる（raidOriginEst）。発進で
            // 無線封止も解けるため、敵SIGINTの対象にもなる。
            const fleetTargetInRange = visibleContacts.some((c) =>
              !c.perceivesSub && c.lv >= doctrine.strikeConfidenceMinLv
              && logi.calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon)
                <= (stCap.longRangeNm || stCap.maxRangeNm));
            // 制圧任務を担うのは軽空母級の分派隊（搭載容量合計45機以下。
            // 龍驤36・インディペンデンス36・瑞鳳32等）が基本で、正規空母
            // 本隊は未発見の敵空母への対艦攻撃を温存する。正規空母が
            // 飛行場制圧へ回るのは、敵空母を24時間知覚しておらず脅威が
            // 低いと評価できる場合に限る（1944年以降の高速空母部隊の
            // 制圧任務のような形）。自軍編成と推定だけが材料。
            const carrierAirCapTotal = (f.ships || [])
              .filter((sh) => sh && !sh.sunk
                && global.SolomonConstants.CARRIER_ROLES
                  .includes(shipApi.SHIP_CLASSES[sh.classKey]?.role))
              .reduce((a, sh) => a
                + (shipApi.SHIP_CLASSES[sh.classKey]?.airCap || 0), 0);
            const isMinorCarrierDetachment = carrierAirCapTotal > 0
              && carrierAirCapTotal <= 45;
            const enemyCvThreatLow = turn - mem.lastEnemyCvThreatTurn >= 24;
            const carrierAirfieldStrikeAllowed = (picked) =>
              ownStrikeFlights === 0
              && !fleetTargetInRange
              // 軽空母級分派隊は船団連動の制圧対象に限り、正規空母
              // 本隊は敵空母を24時間知覚していない場合に限る
              // （監査2027-01-01: 従来は軽空母も脅威低だけで
              // 船団と無関係に制圧へ回り、設計・wikiより広かった）
              && (isMinorCarrierDetachment
                ? suppressionBonusFor(picked.base.id, 0.4) > 0
                : enemyCvThreatLow)
              && hoursSinceStamp(f.aiLastCarrierBaseStrikeTurn) >= 48
              && picked.est?.estAirFacilityKind === 'airfield'
              && (picked.est?.airbaseLv || 0) >= 1.5;
            const targetPick = pickAllowedStrikeTarget('fleet', f, stCap,
              (picked) => picked.kind === 'base'
                && !carrierAirfieldStrikeAllowed(picked), true);
            if (targetPick?.kind === 'base') {
              if (airApi.hasTorpedoCapableAircraft('fleet', f) && ord.mode !== 'bomb' && ord.rearmTurnsLeft === 0) {
                airApi.startOrdnanceConversion('fleet', f);
              } else {
                const prevSilence = f.radioSilence; f.radioSilence = false;
                const launchRes = airApi.launchAirMission('fleet', f, 'strike', targetPick.base.lat, targetPick.base.lon, null, phase, null, { bombType: 'gp', baseTargetMode: 'airfield', nowHour: turn, airborneEscortCount: fleetAirborneEscort }, battleState.factions, targetPick.base.short, targetPick.base.id);
                if (launchRes.ok && launchRes.flight) {
                  battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); launchedAirThisTurn = true; f.aiLastStrikeTurn = turn; f.aiLastCarrierBaseStrikeTurn = turn;
                  if (stCap.strikeCount <= 8) mem.strikeCooldownUntil = turn + 2;
                } else {
                  f.radioSilence = prevSilence;
                }
              }
            } else if (targetPick?.kind === 'fleet') {
              const c = targetPick.contact;
              if (airApi.hasTorpedoCapableAircraft('fleet', f) && ord.mode !== 'torpedo' && ord.rearmTurnsLeft === 0 && (c.hasHeavyArmor || c.perceivesCv)) {
                airApi.startOrdnanceConversion('fleet', f);
              } else {
                const prevSilence = f.radioSilence; f.radioSilence = false;
                const launchRes = airApi.launchAirMission('fleet', f, 'strike', c.estLat, c.estLon, c.fleetRef.id, phase, null, { bombType: c.hasHeavyArmor ? 'ap' : 'gp', nowHour: turn, airborneEscortCount: fleetAirborneEscort }, battleState.factions, c.lv >= 3 ? c.fleetRef.short : '敵艦隊');
                if (launchRes.ok && launchRes.flight) {
                  battleState.airFlights.push(launchRes.flight); activeAiFlights.push(launchRes.flight); launchedAirThisTurn = true; f.aiLastStrikeTurn = turn;
                  if (stCap.strikeCount <= 8) mem.strikeCooldownUntil = turn + 2;
                } else {
                  f.radioSilence = prevSilence;
                }
              }
            }
          }
          const reconCap = airApi.getReconCapability('fleet', f, 3, battleState.factions);
          if (!launchedAirThisTurn && reconCap.maxLines > 0 && !activeAiFlights.some((fl) => fl.originType === 'fleet' && fl.originId === f.id && fl.mission === 'recon') && !visibleContacts.length && hoursSinceStamp(f.aiLastReconTurn) >= 3) {
            const prevSilence = f.radioSilence; f.radioSilence = false;
            const bearing = chooseSearchBearing(f.lat, f.lon, defaultSearchBearing(f));
            const lines = Math.min(reconCap.maxLines, 3);
            const recRes = airApi.launchReconSector('fleet', f, { bearingDeg: bearing, rangeNm: Math.min(reconCap.maxRangeNm, 290), spreadDeg: lines > 1 ? 60 : 0, lineCount: lines, twoStage: Boolean(reconCap.twoStageSearch) }, phase, battleState.factions);
            if (recRes.ok && recRes.flights?.length) {
              battleState.airFlights.push(...recRes.flights); activeAiFlights.push(...recRes.flights); f.aiLastReconTurn = turn; launchedAirThisTurn = true;
            } else {
              f.radioSilence = prevSilence;
            }
          }
        }

        if (!launchedAirThisTurn && (doctrine.strictRadioSilence || turn % 2 === 1)) f.radioSilence = true;
        if (airOnly) return;
        const nearestContact = [...visibleContacts, ...recentGhostContacts]
          .filter((c) => !c.perceivesSub)
          .map((c) => ({ c, d: logi.calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) }))
          .sort((a, b) => (a.c.visible === b.c.visible ? a.d - b.d : a.c.visible ? -1 : 1))[0] || null;
        const nearestSubContact = [...visibleContacts, ...recentGhostContacts]
          .filter((c) => c.perceivesSub)
          .map((c) => ({ c, d: logi.calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) }))
          .sort((a, b) => a.d - b.d)[0] || null;

        f.zigzag = Boolean(enemySubPerceived && (f.type === 'CV' || f.type === 'TP'));
        f.aswSweepMode = Boolean(nearestSubContact && nearestSubContact.d <= 25 && (f.type === 'DD' || f.type === 'CL'));

        if (f.type === 'CV') {
          f.formation = eraYear <= 1938 ? 'double_column' : 'ring';
          // 推定航空優勢下の圏外退避（第4段階2026-12-29）: 接触が
          // 無くても、推定航空圏の深部に昼間留まらない。圏の強さと
          // 深さの閾値は個性で振らす（日本1942年は深さ約75nm・
          // 強さ約51、米1942年は深さ約32nm・強さ約28で退く）。
          // 夜間は退避せず、翌日の攻撃位置へ戻れる。
          const cvDangerDepth = Math.max(10, Math.min(130,
            45 - personality.caution * 30 + personality.overconfidence * 20
            + personality.holdfast * 10
            + (f.stance === 'aggressive' ? 40 : f.stance === 'avoid' ? -20 : 0)));
          const cvDangerStrength = Math.max(15,
            35 - personality.caution * 20 + personality.overconfidence * 15);
          if (!isDark && dangerHere && dangerDepth > cvDangerDepth
            && (dangerHere.z.strength || 0) >= cvDangerStrength
            && (mediumShips.length > 0 || dangerDepth > 170
              || !airApi.getStrikeCapability('fleet', f, { bombType: 'gp' },
                battleState.factions).canStrike)
            && !(nearestContact && nearestContact.d < doctrine.cvStandOffMinNm)) {
            f.speedMode = 'max';
            const brg = logi.calcBearingDeg(dangerHere.z.lat, dangerHere.z.lon, f.lat, f.lon);
            // 退避先が別の推定航空圏の深部へ入らないよう候補を採点する
            // （監査2026-12-29）
            const retreatDist = Math.max(60, dangerEffRadius - cvDangerDepth + 20, dangerHere.d + 40);
            const pt = [0, 45, -45, 90, -90].map((delta) => {
              const cand = logi.calcDestinationPoint(dangerHere.z.lat, dangerHere.z.lon,
                (brg + delta + 360) % 360, retreatDist);
              const candDanger = dangerAt(cand[0], cand[1]);
              const candDepth = candDanger
                ? Math.min(candDanger.z.radiusNm,
                  candDanger.z.baseId ? 480 : candDanger.z.radiusNm) - candDanger.d
                : -100;
              return { cand, score: candDepth + Math.abs(delta) * 0.2 };
            }).sort((a, b) => a.score - b.score)[0].cand;
            assignSeaRoute(f, pt[0], ((pt[1] + 540) % 360) - 180);
          } else if (nearestContact) {
            const d = nearestContact.d, brgToEnemy = logi.calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon);
            if (d < doctrine.cvStandOffMinNm) {
              f.speedMode = 'max';
              const pt = logi.calcDestinationPoint(f.lat, f.lon, (brgToEnemy + 180) % 360, 80);
              assignSeaRoute(f, pt[0], pt[1]);
            } else if (d > doctrine.cvStandOffMaxNm && nearestContact.c.visible) {
              f.speedMode = 'cruise';
              const pt = logi.calcDestinationPoint(f.lat, f.lon, brgToEnemy, Math.min(70, d - (doctrine.cvStandOffMinNm + 30)));
              assignSeaRoute(f, pt[0], pt[1]);
            } else {
              f.speedMode = 'cruise';
              if (!f.waypoints?.length) {
                const pt = logi.calcDestinationPoint(f.lat, f.lon, (brgToEnemy + (turn % 2 === 0 ? 90 : 270)) % 360, 45);
                assignSeaRoute(f, pt[0], pt[1]);
              }
            }
          } else {
            f.speedMode = 'cruise';
            if (!f.waypoints?.length) {
              const anchor = inSolomonTheater ? (isAllies ? (f.id === 'us_tf11' ? [-9.20, 162.40] : [-10.10, 163.00]) : [-5.40, 158.80]) : [f.lat, f.lon];
              assignSeaRoute(f, anchor[0] + Math.sin(turn * 0.45) * 0.55, anchor[1] + Math.cos(turn * 0.45) * 0.55);
            }
          }
        } else if (f.type === 'TP') {
          f.formation = eraYear >= 1943 ? 'dispersed' : 'double_column';
          // 目的地は作戦計画と共有する推定（estimateConvoyDest）で決める
          // （監査2026-12-31 M4。優先順位・既知拠点限定はそちらが正本）
          const dest = estimateConvoyDest(f);

          // 任務状態（護衛・輸送船の初期数と中止判定）。改竄セーブの値は
          // 型と上限（生存＋沈没の実在数）で検証し、帰港・揚陸完了・
          // 目的地変更で任務を閉じて次任務を新しく始める（監査2026-12-29）。
          const aliveShips = (f.ships || []).filter((sh) => !sh.sunk);
          const roleOf = (sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.role || 'DD';
          const severityOf = (sh) => shipApi.getShipEffectiveStats(sh, aiFact).severity || 0;
          // 護衛は有効戦力で数える: 中破は大幅減、大破は数えない
          // （神通中破のような旗艦機能低下を反映。歴史考証2026-12-29）。
          const escortWeight = (sh) => {
            const role = roleOf(sh);
            if (role === 'TP' || role === 'SS') return 0;
            const baseW = role === 'PB' ? 0.5 : 1;
            const sev = severityOf(sh);
            return baseW * (sev >= 3 ? 0 : sev >= 2 ? 0.4 : sev >= 1 ? 0.8 : 1);
          };
          const escortPower = aliveShips.reduce((a, sh) => a + escortWeight(sh), 0);
          const escortCeiling = (f.ships || []).reduce((a, sh) => a
            + (roleOf(sh) === 'TP' || roleOf(sh) === 'SS' ? 0 : roleOf(sh) === 'PB' ? 0.5 : 1), 0);
          const tpAliveShips = aliveShips.filter((sh) => roleOf(sh) === 'TP');
          const tpAlive = tpAliveShips.length;
          const tpCeiling = (f.ships || []).filter((sh) => roleOf(sh) === 'TP').length;
          const tpDamaged = tpAliveShips.some((sh) => severityOf(sh) >= 2);
          const homeDist = nearestPort
            ? logi.calcNauticalMiles(f.lat, f.lon, nearestPort.lat, nearestPort.lon) : Infinity;
          const rawMission = (f.aiTpMission && typeof f.aiTpMission === 'object'
            && !Array.isArray(f.aiTpMission)) ? f.aiTpMission : null;
          const missionValid = rawMission
            && Number.isFinite(rawMission.escort0) && rawMission.escort0 >= 0
            && Number.isFinite(rawMission.tp0) && rawMission.tp0 >= 0
            && typeof rawMission.destId === 'string';
          if (!missionValid
            || (dest && rawMission.destId !== dest.base.id && rawMission.aborted !== true)
            || (!dest && homeDist <= 20)
            || (rawMission?.aborted === true && homeDist <= 14)) {
            f.aiTpMission = dest
              ? { escort0: escortPower, tp0: tpAlive, destId: dest.base.id, aborted: false }
              : null;
          }
          const mission = f.aiTpMission;
          if (mission) {
            mission.escort0 = Math.min(escortCeiling, mission.escort0);
            mission.tp0 = Math.min(tpCeiling, Math.floor(mission.tp0));
            mission.aborted = mission.aborted === true;
            // 制圧待ちの開始時刻は改竄・未来値で永久待機にしない
            mission.waitSinceTurn = Number.isFinite(mission.waitSinceTurn)
              && mission.waitSinceTurn >= 0 && mission.waitSinceTurn <= turn
              ? Math.floor(mission.waitSinceTurn) : null;
            mission.stagingWaitDone = mission.stagingWaitDone === true;
            mission.waitDanger0 = Number.isFinite(mission.waitDanger0)
              ? Math.max(0, Math.min(200, mission.waitDanger0)) : null;
            mission.waitDecision = ['press', 'abort', 'extend', 'rat']
              .includes(mission.waitDecision) ? mission.waitDecision : null;
            mission.waitExtended = mission.waitExtended === true;
            mission.waitUntilTurn = Number.isFinite(mission.waitUntilTurn)
              && mission.waitUntilTurn >= 0 && mission.waitUntilTurn <= turn + 72
              ? Math.floor(mission.waitUntilTurn) : null;
            mission.unloadFail = Number.isFinite(mission.unloadFail)
              ? Math.max(0, Math.min(10, Math.floor(mission.unloadFail))) : 0;
          }

          // 推定航空圏 dangerZones / dangerAt は水上任務と共有（上部で定義）
          // 中止材料の敵空母は、船団・目的地の圏が重なる知覚接触だけ
          // （遠方・古いゴーストでは反転しない。監査2026-12-29）。
          const enemyCvNear = dest && perceivedContacts.some((c) => c.perceivesCv
            && (c.visible || c.ageTurns <= 4)
            && (logi.calcNauticalMiles(f.lat, f.lon, c.estLat, c.estLon) <= 420
              || logi.calcNauticalMiles(dest.base.lat, dest.base.lon, c.estLat, c.estLon) <= 420));

          // 中止判断: 判断材料は自軍損傷と推定だけ（真値は読まない）。
          // 史実の田中船団は護衛の大半が残る段階で、輸送船1/3喪失と
          // 未制圧の基地航空を理由に反転したため、護衛残存率単独では
          // なく輸送船損耗との複合条件にする（歴史考証2026-12-29）。
          if (dest && mission && !mission.aborted) {
            const abortRatio = Math.max(0.25, Math.min(0.5,
              0.35 + personality.caution * 0.1 - personality.holdfast * 0.05
              - personality.overconfidence * 0.05));
            const escortRatio = mission.escort0 > 0 ? escortPower / mission.escort0 : 1;
            const tpLostRatio = mission.tp0 > 0 ? (mission.tp0 - tpAlive) / mission.tp0 : 0;
            const destDanger = dangerAt(dest.base.lat, dest.base.lon);
            if (escortRatio <= abortRatio
              || (mission.tp0 >= 2 && tpLostRatio >= 1 / 3 && isDayOrTwilight && destDanger)
              || (tpDamaged && escortRatio <= abortRatio + 0.2)
              || (enemyCvNear && isDayOrTwilight && escortRatio <= abortRatio + 0.15)
              || (escortPower <= 0 && tpAlive > 0 && isDayOrTwilight && destDanger)) {
              mission.aborted = true;
              // 委任・自軍分だけ中止理由を伝える（敵の推定は漏らさない）
              if (aiSide === viewerSide || logi.isAlliedFaction?.(aiSide, viewerSide)) {
                logs.push(`・${f.short}は護衛・輸送船の損耗により輸送任務を中止し、帰投します。`);
              }
            }
          }

          const moveSpec = logi.getFleetMovementSpec?.(f, aiFact) || { cruiseKt: 11, maxKt: 14, ecoKt: 9 };
          const cruiseKt = Math.max(1, moveSpec.cruiseKt || 11);
          const maxKt = Math.max(cruiseKt, moveSpec.maxKt || cruiseKt);

          const routeHome = () => {
            // 自軍港が無ければ同盟港へ（停止ループ防止。監査2026-12-29）
            const home = nearestPort || (battleState.bases || [])
              .filter((b) => logi.isAlliedFaction?.(b.owner, aiSide) && (b.portLv || 0) >= 1
                && b.isPort !== false && logi.canFleetDock(f, b).ok)
              .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon)
                - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null;
            f.speedMode = 'max';
            if (!home) { f.waypoints = []; f.collisionIsland = null; return; }
            if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) > 12) assignSeaRoute(f, home.lat, home.lon);
            else { f.waypoints = []; f.collisionIsland = null; }
          };

          if (nearestContact && nearestContact.d < 65 && isDayOrTwilight && !dest) {
            f.speedMode = 'max';
            const pt = logi.calcDestinationPoint(f.lat, f.lon, (logi.calcBearingDeg(f.lat, f.lon, nearestContact.c.estLat, nearestContact.c.estLon) + 180) % 360, 50);
            assignSeaRoute(f, pt[0], pt[1]);
          } else if (!dest || mission?.aborted || tpAlive === 0) {
            routeHome();
          } else {
            const destBase = dest.base;
            const destDist = logi.calcNauticalMiles(f.lat, f.lon, destBase.lat, destBase.lon);
            if (destDist <= 14) {
              if (dest.kind === 'friendly') {
                const unloadRes = logi.unloadFleetCargoToBase?.(f, destBase, turn, battleState);
                if (unloadRes?.ok) {
                  // 部分揚陸で離脱しない（監査2026-12-31 H4）: 残存の
                  // 物資・部隊・機材がゼロの場合だけ完了として離脱し、
                  // 残りがあれば任務を保持して揚陸を続ける。ただし黎明
                  // （5時）以降の昼間は、露出を避けるため残りを積んだ
                  // まま離脱する（黎明打ち切りの判断。記録文書参照）。
                  const troopsLeft = (f.troopLoad || []).reduce((a, u) => a
                    + (Number.isFinite(u?.manpower) ? Math.max(0, u.manpower) : 0), 0);
                  const eqLeft = Object.values(f.equipmentCargo?.aircraft || {})
                    .reduce((a, c) => a + (Number.isFinite(c) ? Math.max(0, c) : 0), 0)
                    + Object.values(f.equipmentCargo?.weapons || {})
                      .reduce((a, c) => a + (Number.isFinite(c) ? Math.max(0, c) : 0), 0);
                  const cargoLeft = Number.isFinite(unloadRes.leftTotal)
                    ? Math.max(0, unloadRes.leftTotal) : 0;
                  const allUnloaded = cargoLeft <= 0 && troopsLeft <= 0 && eqLeft <= 0;
                  const dawnCutoff = !allUnloaded && !isDark && hour >= 5;
                  if (allUnloaded) {
                    f.aiTpMission = null; // 任務完了。次任務は新しく始める
                    routeHome();
                  } else if (dawnCutoff) {
                    if (mission) mission.aborted = true;
                    routeHome();
                  } else if (mission) {
                    mission.unloadFail = 0;
                  }
                  if (destBase.owner === viewerSide || logi.isAlliedFaction?.(destBase.owner, viewerSide)) {
                    logs.push(allUnloaded
                      ? `・${f.short}が${destBase.short}へ増援物資を揚陸し、離脱を開始しました。`
                      : dawnCutoff
                        ? `・${f.short}は${destBase.short}への揚陸を黎明で打ち切り、残りを積んで離脱します。`
                        : `・${f.short}が${destBase.short}へ揚陸中です（残りあり）。`);
                  }
                } else if (mission) {
                  // 揚陸失敗が続く場合は滞留せず帰投する（監査2026-12-29）
                  mission.unloadFail = (Number.isFinite(mission.unloadFail) ? mission.unloadFail : 0) + 1;
                  if (mission.unloadFail >= 3) { mission.aborted = true; routeHome(); }
                }
              } else if (shipApi.executeAmphibiousLanding) {
                // 表示マスクは実プレイヤー視点で評価する（委任反転対策）
                const savedViewer = battleState.playerSide;
                battleState.playerSide = viewerSide;
                const res = shipApi.executeAmphibiousLanding(f, destBase, phase, turn, battleState.factions, battleState.intelCatalog, battleState);
                battleState.playerSide = savedViewer;
                if (res.ok) {
                  const involvesPlayer = aiSide === viewerSide || logi.isAlliedFaction?.(aiSide, viewerSide)
                    || destBase.owner === viewerSide
                    || logi.isAlliedFaction?.(destBase.owner, viewerSide);
                  if (involvesPlayer) { logs.push(...(res.logs || [])); if (res.combatMarker) combatMarkers.push(res.combatMarker); }
                }
              }
              // 揚陸継続・上陸待機のときだけ停止する。離脱・帰投の航路を
              // ここで消さない（H3/H4: routeHome 直後の航路消去）
              if ((f.aiTpMission && !f.aiTpMission.aborted)
                || dest.kind !== 'friendly') {
                if (!f.waypoints?.length || dest.kind !== 'friendly') {
                  f.waypoints = []; f.collisionIsland = null;
                }
              }
            } else {
              // 輸送船団の昼間待機幾何（2026-12-30是正）:
              // 旧式は待機距離＝突入距離＋薄暮までの巡航分で時刻とともに
              // 縮むため、船団が待機点へ追いつけないまま推定航空圏内を
              // 昼間巡航し続けた。新式は接近方位上の推定危険圏の外縁を
              // 安全待機距離として固定し、薄暮に突入距離へ着く出発時刻
              // まで待つ。安全待機から今夜の突入が届かず、昼間露出が
              // 長い場合は制圧・掩護待ちを選び、個性・護衛・推定航空圧で
              // 待ち時間と強行の閾値を振る。判定式や国別強化はしない。
              const destDanger = dangerAt(destBase.lat, destBase.lon);
              const selfDanger = dangerAt(f.lat, f.lon);
              const dashDist = Math.max(0, darknessHours - 2) * maxKt * 0.9;
              const ecoKt = Math.max(1, moveSpec.ecoKt || cruiseKt * 0.8);
              const approachBrg = logi.calcBearingDeg(
                destBase.lat, destBase.lon, f.lat, f.lon);
              const approachRad = approachBrg * Math.PI / 180;
              const ux = Math.sin(approachRad), uy = Math.cos(approachRad);
              const cosLat = Math.cos(destBase.lat * Math.PI / 180);
              let safeStagingDist = Math.min(900, dangerZones.reduce((safe, z) => {
                const effRadius = Math.min(z.radiusNm,
                  z.baseId ? 480 : z.radiusNm) + 20;
                const dLon = ((z.lon - destBase.lon + 540) % 360) - 180;
                const zx = dLon * 60 * cosLat;
                const zy = (z.lat - destBase.lat) * 60;
                const proj = zx * ux + zy * uy;
                const perp2 = zx * zx + zy * zy - proj * proj;
                if (perp2 > effRadius * effRadius) return safe;
                const exitDist = proj + Math.sqrt(effRadius * effRadius - perp2);
                return Math.max(safe, exitDist);
              }, 0));
              // 平面近似の誤差（高緯度で余裕20nmを食い潰す）を球面距離で
              // 検証し、待機点が推定圏内なら外へ押し出す（監査2026-12-30）
              for (let iter = 0; iter < 4 && safeStagingDist > 0; iter++) {
                const pt = logi.calcDestinationPoint(
                  destBase.lat, destBase.lon, approachBrg, safeStagingDist);
                const violation = dangerZones.reduce((v, z) => {
                  const effRadius = Math.min(z.radiusNm,
                    z.baseId ? 480 : z.radiusNm) + 20;
                  return Math.max(v, effRadius
                    - logi.calcNauticalMiles(pt[0], pt[1], z.lat, z.lon));
                }, 0);
                if (violation <= 1) break;
                safeStagingDist = Math.min(900, safeStagingDist + violation + 5);
              }
              const safeRouteDist = Math.max(dashDist, safeStagingDist);
              const routeToDist = (distNm, speed) => {
                const pt = logi.calcDestinationPoint(
                  destBase.lat, destBase.lon, approachBrg, distNm);
                f.speedMode = speed;
                assignSeaRoute(f, pt[0], ((pt[1] + 540) % 360) - 180);
              };
              // 重なる圏は合算する（最も深い圏だけ見ると強い圏を
              // 無視する。監査2026-12-30）
              const dangerStrength = Math.min(140, dangerZones
                .filter((z) => logi.calcNauticalMiles(destBase.lat, destBase.lon, z.lat, z.lon) <= z.radiusNm
                  || logi.calcNauticalMiles(f.lat, f.lon, z.lat, z.lon) <= z.radiusNm)
                .reduce((a, z) => a + (z.strength || 0), 0));
              const exposurePotentialHours = destDist <= dashDist + 15 ? 0
                : Math.max(0,
                  (Math.min(destDist, safeStagingDist) - dashDist) / cruiseKt);
              const exposureHours = isDark ? 0
                : Math.min(hoursToDusk, exposurePotentialHours);
              const stancePressAdj = f.stance === 'aggressive' ? 3
                : f.stance === 'avoid' ? -3 : 0;
              const pressThresholdHours = Math.max(1.5, Math.min(14,
                5.5 + personality.aggression * 3
                + personality.overconfidence * 2.5
                - personality.caution * 3
                - personality.logisticsCare * 2.5
                + personality.holdfast * 1.5
                + Math.min(1.2, escortPower / 10)
                - Math.min(3, dangerStrength / 30)
                + stancePressAdj));
              const waitLimitHours = Math.max(6, Math.min(42,
                20 + personality.caution * 10
                + personality.logisticsCare * 8
                - personality.aggression * 5
                - personality.overconfidence * 5
                - stancePressAdj * 2.5));
              let waitingForSuppression = false;
              if (mission && !mission.stagingWaitDone
                && (destDanger || selfDanger) && destDist > dashDist + 15) {
                if (mission.waitSinceTurn == null && !isDark
                  && exposureHours > pressThresholdHours
                  && dangerStrength >= 20) {
                  mission.waitSinceTurn = turn;
                  mission.waitDanger0 = dangerStrength;
                  if (aiSide === viewerSide
                    || logi.isAlliedFaction?.(aiSide, viewerSide)) {
                    logs.push(`・${f.short}は推定航空圏の外で制圧・掩護を待ってから突入します。`);
                  }
                }
                if (mission.waitSinceTurn != null) {
                  const waitedHours = turn - mission.waitSinceTurn;
                  // 待機解除は残り昼時間の減少ではなく、制圧で危険圏が
                  // 縮んだ場合だけに限る（昼の途中で強行へ戻らない）
                  if (!isDark
                    && exposurePotentialHours <= pressThresholdHours) {
                    mission.stagingWaitDone = true;
                    mission.waitDecision = 'press';
                  } else if ((mission.waitDecision == null
                      && waitedHours >= waitLimitHours)
                    || (mission.waitDecision === 'extend'
                      && mission.waitUntilTurn != null
                      && turn >= mission.waitUntilTurn)) {
                    // 制圧待ち時間切れの分岐（連動2026-12-31）: 一律の
                    // 強行をやめ、推定航空圧の推移・護衛・積載・個性で
                    // 強行／もう一夜待つ／中止帰投／高速艦輸送へ切替へ
                    // 分ける。誤りは推定と評価の偏りとして起こす。
                    const dangerNow = dangerStrength;
                    const danger0 = mission.waitDanger0 ?? dangerNow;
                    const suppressionWorked = dangerNow <= danger0 * 0.7
                      || dangerNow < 20;
                    const troopsAboard = (f.troopLoad || [])
                      .reduce((a, u) => a + (Number.isFinite(u?.manpower)
                        ? Math.max(0, u.manpower) : 0), 0);
                    const pressScore = (suppressionWorked ? 2 : 0)
                      + personality.aggression * 1.5
                      + personality.overconfidence * 1.2
                      + personality.holdfast * 0.8
                      - personality.caution * 1.5
                      - personality.logisticsCare * 0.8
                      + Math.min(1, escortPower / 8)
                      + (troopsAboard >= 1000 ? 0.5 : 0)
                      - Math.min(1.5, dangerNow / 60);
                    const friendlyLog = aiSide === viewerSide
                      || logi.isAlliedFaction?.(aiSide, viewerSide);
                    if (pressScore >= 0.6) {
                      mission.waitDecision = 'press';
                      mission.stagingWaitDone = true;
                      if (friendlyLog) logs.push(`・${f.short}は制圧待ちを切り上げ、今夜の突入を強行します。`);
                    } else if (pressScore >= -0.4 && !mission.waitExtended) {
                      // もう一夜だけ待つ（延長は1回まで）。期限は次の
                      // 薄暮＋夜明け（5時）基準で、一夜を保証する
                      // （監査2026-12-31 M6: 従来は12時間延長だけで
                      // 夜を跨ぐ保証がなかった）
                      mission.waitDecision = 'extend';
                      mission.waitExtended = true;
                      // 昼間決定なら今夜、夜間決定なら今夜の残りが
                      // 「もう一夜」。期限はその夜明け（5時）
                      mission.waitUntilTurn = turn + (isDark
                        ? (hour >= 18 ? 29 - hour : 5 - hour)
                        : (18 - hour) + 11);
                      mission.waitDanger0 = dangerNow;
                      waitingForSuppression = true;
                      if (friendlyLog) logs.push(`・${f.short}は制圧が進んでいないため、突入をもう一夜延ばします。`);
                    } else if (troopsAboard <= 600 && escortPower >= 3
                      && personality.logisticsCare >= personality.caution) {
                      // 高速艦輸送へ切り替えるため船団は帰投し、戦略側の
                      // 鼠輸送判断で優先候補にする
                      mission.waitDecision = 'rat';
                      mission.aborted = true;
                      // 宛先を保持し、帰投後に護衛側の高速艦隊へ優先権を
                      // 移す（監査2026-12-31 H2。戦略側 runAiRatTransport
                      // が宛先照合し、不成立・失効時は消去する）
                      f.aiPreferRatTransport = { destId: destBase.id };
                      if (friendlyLog) logs.push(`・${f.short}は輸送船団での突入をやめ、高速艦輸送への切替のため帰投します（帰投後、高速艦隊が${destBase.short}への鼠輸送を優先します）。`);
                    } else {
                      mission.waitDecision = 'abort';
                      mission.aborted = true;
                      if (friendlyLog) logs.push(`・${f.short}は制圧が進まず危険が大きいため、輸送任務を中止して帰投します。`);
                    }
                  } else if (mission.stagingWaitDone) {
                    // 強行決定済み
                  } else {
                    waitingForSuppression = true;
                  }
                }
              } else if (mission && !destDanger && !selfDanger) {
                // 判断フィールドは全体で揃えてリセットする（M6）
                mission.waitSinceTurn = null;
                mission.stagingWaitDone = false;
                mission.waitDanger0 = null;
                mission.waitDecision = null;
                mission.waitExtended = false;
                mission.waitUntilTurn = null;
              }

              if (mission?.aborted) {
                // 中止・高速艦切替の決定ターンに目的地へ進み続けない
                // （監査2026-12-31 H3）
                routeHome();
              } else if (isDark || (hour === 5 && destDist <= 30)) {
                // 黎明直前に到達圏内なら退避せず揚陸を終える（監査2026-12-29）
                const hoursLeftDark = hour >= 18 ? 29 - hour : 5 - hour;
                const waitedHours = mission?.waitSinceTurn == null
                  ? Infinity : turn - mission.waitSinceTurn;
                // 今夜中に目的地へ届くか。届かない夜間突入は翌昼の
                // 圏内静止に化けるため、制圧待ち中は到達可能な夜か
                // 待ち時間満了の明示的強行の場合だけ出発する
                // （監査2026-12-30）
                const reachableTonight = destDist - 14 <= hoursLeftDark * maxKt;
                const waitExpired = mission?.waitDecision === 'extend'
                  ? (mission.waitUntilTurn != null && turn >= mission.waitUntilTurn)
                  : waitedHours >= waitLimitHours;
                if (waitingForSuppression && !reachableTonight && !waitExpired
                  && destDist > dashDist + 15) {
                  // 今夜届かない夜は安全待機距離を保つ
                  if (destDist < safeRouteDist - 5) routeToDist(safeRouteDist, 'max');
                  else if (destDist > safeRouteDist + 15) routeToDist(safeRouteDist, 'cruise');
                  else { f.speedMode = 'eco'; f.waypoints = []; f.collisionIsland = null; }
                } else {
                  if (waitingForSuppression && mission
                    && (reachableTonight || waitExpired)) {
                    // 到達可能な突入へ移ったら翌昼に安全圏へ戻る往復をしない
                    mission.stagingWaitDone = true;
                  }
                  // 巡航で黎明までに届く場合だけ巡航、届かない場合は
                  // 最大船速で翌昼の露出を短くする（従来は逆だった）
                  f.speedMode = destDist - 14 <= hoursLeftDark * cruiseKt
                    ? 'cruise' : 'max';
                  assignSeaRoute(f, destBase.lat, destBase.lon);
                }
              } else if (waitingForSuppression) {
                if (destDist < safeRouteDist - 5) {
                  routeToDist(safeRouteDist, 'max'); // 圏内から安全待機点へ退く
                } else if (destDist > safeRouteDist + 15) {
                  routeToDist(safeRouteDist, 'cruise'); // 安全待機点まで詰める
                } else {
                  f.speedMode = 'eco';
                  f.waypoints = []; f.collisionIsland = null;
                }
              } else if (!destDanger && !selfDanger) {
                f.speedMode = 'cruise';
                assignSeaRoute(f, destBase.lat, destBase.lon);
              } else if (destDist <= dashDist + 15) {
                if (!selfDanger) {
                  f.speedMode = 'eco'; // 圏外の突入距離では薄暮まで待つ
                  f.waypoints = []; f.collisionIsland = null;
                } else if (destDist <= 70) {
                  // 圏内深部で静止せず、短時間で揚陸を終える
                  // （田中船団型の昼間圏内静止を安全扱いしない）
                  f.speedMode = 'max';
                  assignSeaRoute(f, destBase.lat, destBase.lon);
                } else {
                  // 圏内では静止せず安全待機距離へ退く（監査2026-12-30）
                  routeToDist(safeRouteDist, 'max');
                }
              } else if (selfDanger
                && selfDanger.d < selfDanger.z.radiusNm - 40) {
                // 既に圏内深部で強行する場合は、待機点追跡で露出を
                // 延ばさず目的地へ急いで露出時間そのものを短くする
                f.speedMode = 'max';
                assignSeaRoute(f, destBase.lat, destBase.lon);
              } else {
                // 薄暮に突入距離へ着く時間合わせ。出発が早すぎる間は
                // 危険圏の外で待ち、必要速力に応じて接近する。
                const requiredKt = hoursToDusk > 0
                  ? (destDist - dashDist) / hoursToDusk : maxKt;
                if (requiredKt > cruiseKt * 1.05) {
                  f.speedMode = 'max';
                  assignSeaRoute(f, destBase.lat, destBase.lon);
                } else if (requiredKt > ecoKt * 0.8) {
                  f.speedMode = 'cruise';
                  assignSeaRoute(f, destBase.lat, destBase.lon);
                } else if (destDist > safeStagingDist + 15 && !selfDanger) {
                  f.speedMode = 'eco'; // 出発時刻まで圏外で待つ
                  f.waypoints = []; f.collisionIsland = null;
                } else {
                  f.speedMode = 'eco';
                  assignSeaRoute(f, destBase.lat, destBase.lon);
                }
              }
            }
          }
        } else {
          const hasSurfaceRadar = (logi.getFleetSensors?.(f, phase, aiFact)?.surfaceRadarNm || 0) > 0;
          const mission = surfaceMissionByFleetId.get(f.id) || null;
          const missionBase = mission && mission.kind !== 'cover'
            ? (battleState.bases || []).find((b) => b.id === mission.targetId) || null
            : null;
          const missionConvoy = mission?.kind === 'cover'
            ? (battleState.fleets || []).find((x) => x.id === mission.targetId) || null
            : null;
          const moveSpec = logi.getFleetMovementSpec?.(f, aiFact) || { cruiseKt: 14, maxKt: 18 };
          const cruiseKt = Math.max(1, moveSpec.cruiseKt || 14);
          const maxKt = Math.max(cruiseKt, moveSpec.maxKt || cruiseKt);
          // 目標から距離distNmの待機点（自艦側の方位）へ寄せる
          const routeToStandoff = (base, distNm, speed) => {
            const brg = logi.calcBearingDeg(base.lat, base.lon, f.lat, f.lon);
            const pt = logi.calcDestinationPoint(base.lat, base.lon, brg, distNm);
            f.speedMode = speed;
            assignSeaRoute(f, pt[0], ((pt[1] + 540) % 360) - 180);
          };

          // 夜間艦砲射撃の実施（AI戦力発揮第2段階）: プレイヤーの
          // ボタン表示と同じ15nm以内、弾薬50%以上、1艦隊1夜1回まで。
          // 実施後は夜明け前に離れるため最大船速で待機距離へ退く。
          if (mission?.kind === 'bombard' && missionBase && isDark && hour !== 5
            && logi.calcNauticalMiles(f.lat, f.lon, missionBase.lat, missionBase.lon) <= 15
            && (f.ammoPct ?? 100) >= 50 && f.portOpDoneTurn !== turn
            && turn - (mission.lastBombardTurn || 0) >= 12
            // 同夜に同盟の別艦隊が同じ目標を砲撃済みなら重ねない
            && !recentBombardOnTarget(missionBase.id, f.id)
            && shipApi.bombardBase) {
            // 表示マスクは実プレイヤー視点で評価する（委任反転対策）
            const savedViewer = battleState.playerSide;
            battleState.playerSide = viewerSide;
            const res = shipApi.bombardBase(f, missionBase, phase, turn,
              battleState.factions, 'airfield', battleState.intelCatalog, battleState);
            battleState.playerSide = savedViewer;
            if (res?.ok) {
              mission.lastBombardTurn = turn;
              if (f.aiSurfaceMission) f.aiSurfaceMission.lastBombardTurn = turn;
              f.aiLastBombard = { turn, targetId: missionBase.id };
              const involvesPlayer = aiSide === viewerSide
                || logi.isAlliedFaction?.(aiSide, viewerSide)
                || missionBase.owner === viewerSide
                || logi.isAlliedFaction?.(missionBase.owner, viewerSide);
              if (involvesPlayer) {
                logs.push(...(res.logs || []));
                if (res.combatMarker) combatMarkers.push(res.combatMarker);
              }
              f.formation = phase === 'night' && !isAllies && eraYear > 1938
                ? 'echelon' : 'line_ahead';
              routeToStandoff(missionBase, Math.min(260, 8 * maxKt), 'max');
              return;
            }
          }

          // 交戦姿勢が最優先: 回避優先は交戦を避け、積極は交戦へ寄せる。
          // 個性（攻勢意欲・慎重さ）は姿勢が慎重のときだけ小さく効く。
          // 任務艦隊は守る対象（飛行場・船団・砲撃目標）の近海では、
          // ドクトリンが夜戦回避でも迎撃する（米警戒隊の対称化）。
          const missionGuardPoint = mission?.kind === 'cover' ? missionConvoy
            : missionBase;
          const missionEngage = Boolean(mission && nearestContact
            && !nearestContact.c.perceivesCv && missionGuardPoint
            && logi.calcNauticalMiles(nearestContact.c.estLat, nearestContact.c.estLon,
              missionGuardPoint.lat, missionGuardPoint.lon)
              <= (mission.kind === 'patrol' ? 80 : 90));
          const willingToEngage = f.stance === 'avoid' ? false
            : f.stance === 'aggressive' || missionEngage ? true
            : (phase === 'night'
              ? (doctrine.nightAggression || (doctrine.nightRadarEngage && hasSurfaceRadar)
                || personality.aggression - personality.caution > 0.75)
              : (doctrine.seekSurfaceDay || doctrine.preferBigGunSurface || !enemyCvPerceived));
          // 任務艦隊は、守る対象の近海（missionEngage）か至近距離で
          // なければ接触へ引かれて任務を捨てない（砲撃艦隊が敵空母の
          // 推定位置を追って目標へ届かない欠陥の修正。実測2026-12-29）
          const contactForMission = mission && nearestContact
            && !missionEngage && nearestContact.d > 40 ? null : nearestContact;

          if (f.aswSweepMode && nearestSubContact) {
            f.speedMode = 'cruise'; f.formation = 'double_column';
            assignSeaRoute(f, nearestSubContact.c.estLat, nearestSubContact.c.estLon);
          } else if (contactForMission && contactForMission.d <= 150 && willingToEngage) {
            f.speedMode = contactForMission.d <= 60 ? 'max' : 'cruise';
            f.formation = phase === 'night'
              ? (isAllies || eraYear <= 1938 ? 'line_ahead' : 'echelon')
              : (doctrine.preferBigGunSurface ? 'line_ahead' : (mem.alertLevel > 0 || enemyCvPerceived ? 'ring' : 'line_ahead'));
            assignSeaRoute(f, contactForMission.c.estLat, contactForMission.c.estLon);
          } else if (contactForMission && contactForMission.d < 90 && !willingToEngage) {
            f.speedMode = 'cruise'; f.formation = eraYear <= 1938 ? 'double_column' : 'ring';
            const pt = logi.calcDestinationPoint(f.lat, f.lon, (logi.calcBearingDeg(f.lat, f.lon, contactForMission.c.estLat, contactForMission.c.estLon) + 180) % 360, 55);
            assignSeaRoute(f, pt[0], pt[1]);
          } else if (mission?.kind === 'bombard' && missionBase) {
            // 砲撃任務の周期: 昼間は推定航空圏の縁〜薄暮突入の待機距離、
            // 夜間は最大船速で突入し、砲撃後は待機距離へ退く。夜明け
            // までに届かない深さへは入らない。
            const dist = logi.calcNauticalMiles(f.lat, f.lon, missionBase.lat, missionBase.lon);
            const stagingDist = Math.min(260, 8 * maxKt);
            const targetZone = dangerZones.find((z) => z.baseId === missionBase.id);
            f.formation = phase === 'night'
              ? (isAllies || eraYear <= 1938 ? 'line_ahead' : 'echelon')
              : 'ring';
            if (isDark && turn - (mission.lastBombardTurn || 0) >= 12
              && (f.ammoPct ?? 100) >= 50
              && !recentBombardOnTarget(missionBase.id, f.id)) {
              const hoursLeftDark = hour >= 18 ? 29 - hour : 5 - hour;
              // 4時までに砲撃圏へ入れる距離だけ突入する（黎明直前に
              // 60nm先から入って夜明け後に晒される経路の防止。
              // 監査2026-12-29）
              if (dist - 15 <= Math.max(0, hoursLeftDark - 1) * maxKt) {
                f.speedMode = 'max';
                assignSeaRoute(f, missionBase.lat, missionBase.lon);
              } else {
                routeToStandoff(missionBase, stagingDist, 'cruise');
              }
            } else if (isDark) {
              // 砲撃済み・弾薬不足の夜は待機距離まで退いて夜明けを待つ
              if (dist < stagingDist - 15) routeToStandoff(missionBase, stagingDist, 'max');
              else { f.speedMode = 'eco'; f.waypoints = []; f.collisionIsland = null; }
            } else {
              // 待機距離は推定圏外縁を基本とし、薄暮時点では砲撃圏
              // （15nm）へ夜明け前に入れる距離で頭打ちになるよう、
              // 午後から時間合わせで接近する（監査2026-12-31 M3）。
              // 終日頭打ち距離で待つと昼間ずっと推定圏内に入り損失が
              // 増えたため、頭打ちは薄暮時点の到達距離として扱う。
              // 出発時刻 = 圏外待機距離から、薄暮まで巡航・薄暮後
              // 最大船速9時間で砲撃圏へ入れる逆算時刻。
              const safeDist = Math.max(stagingDist,
                Math.min(500, (targetZone?.radiusNm || stagingDist) + 20));
              const dashCapDist = 15 + 9 * maxKt;
              const departHoursToDusk = Math.max(0,
                (safeDist - dashCapDist) / cruiseKt);
              if (hoursToDusk <= departHoursToDusk && dist > dashCapDist) {
                // 薄暮に頭打ち距離へ着くよう接近する。巡航で間に合わ
                // なければ最大船速（圏内滞在を延ばさない）
                const requiredKt = hoursToDusk > 0
                  ? (dist - dashCapDist) / hoursToDusk : maxKt;
                routeToStandoff(missionBase, dashCapDist,
                  requiredKt > cruiseKt * 1.05 ? 'max' : 'cruise');
              } else if (dist < safeDist - 5) {
                routeToStandoff(missionBase, safeDist, dist < 150 ? 'max' : 'cruise');
              } else if (dist > safeDist + 15
                && dist - safeDist > Math.max(0, hoursToDusk - 1) * cruiseKt) {
                routeToStandoff(missionBase, safeDist, 'cruise');
              } else {
                f.speedMode = 'eco'; f.waypoints = []; f.collisionIsland = null;
              }
            }
          } else if (mission?.kind === 'cover' && missionConvoy
            && missionConvoy.aiTpMission?.aborted !== true) {
            // 輸送掩護（連動2026-12-31）: 船団の後方ではなく脅威側に就き、
            // 突入夜は船団へ寄って同行する。脅威は推定危険圏の発生源と
            // 接触脅威度で重み付けする（監査2026-12-31 M5: 最寄り距離
            // だけでは弱い水上機基地や遠い接触に引きずられた）。配置点は
            // 陸地を避けて海側へ寄せる。
            const threatCandidates = [
              ...dangerZones.map((z) => {
                const d = logi.calcNauticalMiles(missionConvoy.lat, missionConvoy.lon, z.lat, z.lon);
                return { lat: z.lat, lon: z.lon, d,
                  score: (z.strength || 0) * Math.max(0, 1 - d / (z.radiusNm + 120)) };
              }),
              ...[...visibleContacts, ...recentGhostContacts]
                .filter((c) => !c.perceivesSub)
                .map((c) => {
                  const d = logi.calcNauticalMiles(missionConvoy.lat, missionConvoy.lon, c.estLat, c.estLon);
                  return { lat: c.estLat, lon: c.estLon, d,
                    score: (Number.isFinite(c.threatScore) ? c.threatScore : 30)
                      * Math.max(0, 1 - d / 320) * (c.visible ? 1 : 0.6) };
                })
            ].filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
            const threat = threatCandidates[0] || null;
            const convoyPlan = convoyPlanByFleetId.get(missionConvoy.id);
            const dashNight = Boolean(convoyPlan?.dashTonight && isDark);
            const baseBrg = threat
              ? logi.calcBearingDeg(missionConvoy.lat, missionConvoy.lon, threat.lat, threat.lon)
              : logi.calcBearingDeg(missionConvoy.lat, missionConvoy.lon, f.lat, f.lon);
            const coverDistNm = dashNight ? 12 : 20;
            let pt = null;
            for (const delta of [0, 30, -30, 60, -60, 90, -90, 120, -120, 180]) {
              const cand = logi.calcDestinationPoint(missionConvoy.lat, missionConvoy.lon,
                (baseBrg + delta + 360) % 360, coverDistNm);
              const candLon = ((cand[1] + 540) % 360) - 180;
              if (!mapApi?.isPointOnLand
                || !mapApi.isPointOnLand(cand[0], candLon, battleState.bases)) {
                pt = [cand[0], candLon]; break;
              }
              if (!pt) pt = [cand[0], candLon];
            }
            const dist = logi.calcNauticalMiles(f.lat, f.lon, pt[0], pt[1]);
            f.formation = phase === 'night' ? 'line_ahead' : 'ring';
            f.speedMode = dist > 25 ? 'max' : dist > 12 ? 'cruise' : 'eco';
            if (dist > 8) assignSeaRoute(f, pt[0], pt[1]);
            else { f.waypoints = []; f.collisionIsland = null; }
          } else if (mission?.kind === 'patrol' && missionBase) {
            // 警戒哨戒: 自軍飛行場から敵方向へ、夜間32nm・昼間16nmの
            // 哨戒点に就く（接近路で迎撃できる位置）。
            const threat = knownEnemyAirBases
              .map(({ base: eb }) => ({ eb,
                d: logi.calcNauticalMiles(missionBase.lat, missionBase.lon, eb.lat, eb.lon) }))
              .filter((x) => Number.isFinite(x.d))
              .sort((a, b) => a.d - b.d)[0]?.eb || null;
            const brg = threat
              ? logi.calcBearingDeg(missionBase.lat, missionBase.lon, threat.lat, threat.lon)
              : (isAllies ? 315 : 135);
            const pt = logi.calcDestinationPoint(missionBase.lat, missionBase.lon,
              brg, phase === 'night' ? 32 : 16);
            const dist = logi.calcNauticalMiles(f.lat, f.lon, pt[0], pt[1]);
            f.formation = 'line_ahead';
            f.speedMode = dist > 35 ? 'max' : dist > 14 ? 'cruise' : 'eco';
            if (dist > 8) assignSeaRoute(f, pt[0], ((pt[1] + 540) % 360) - 180);
            else { f.waypoints = []; f.collisionIsland = null; }
          } else if (!isDark && dangerHere && dangerDepth > Math.max(15, Math.min(140,
            85 - personality.caution * 40 + personality.overconfidence * 30
            + personality.holdfast * 15
            + (f.stance === 'aggressive' ? 40 : f.stance === 'avoid' ? -25 : 0)))
            && (dangerHere.z.strength || 0) >= Math.max(15,
              35 - personality.caution * 20 + personality.overconfidence * 15)) {
            // 任務のない水上艦隊も、昼間は推定航空圏の深部に留まらない
            // （第4段階: 深さ・強さの閾値を個性で振らす。任務艦隊は
            // 砲撃・掩護・哨戒の周期判断に委ねる）
            f.formation = eraYear >= 1939 ? 'ring' : 'double_column';
            routeToStandoff({ lat: dangerHere.z.lat, lon: dangerHere.z.lon },
              Math.max(60, dangerEffRadius - 40, dangerHere.d + 40), dangerDepth > 120 ? 'max' : 'cruise');
          } else {
            f.speedMode = 'cruise';
            f.formation = (mem.alertLevel > 0 || enemyCvPerceived) && eraYear >= 1939 ? 'ring' : 'double_column';
            if (!f.waypoints?.length) {
              const c = inSolomonTheater ? (isAllies ? [-9.20, 160.02] : [-7.18, 155.98]) : [f.lat, f.lon];
              assignSeaRoute(f, c[0] + Math.sin(turn * 0.6) * 0.14, c[1] + Math.cos(turn * 0.6) * 0.14);
            }
          }
        }
      });
    });

    (airOnly ? [] : (battleState.fleets || [])).slice().forEach((f) => {
      if (!f.withdrawDest || !(f.ships || []).some((sh) => !sh.sunk)) return;
      logi.ensureFleetIntel?.(f);
      Object.assign(f, { speedMode: 'cruise', formation: 'ring', radioSilence: true, zigzag: false, aswSweepMode: false });
      const ownZones = (Array.isArray(battleState.withdrawalZones)
        ? battleState.withdrawalZones : defaultExitZones)
        .filter((z) => z && Number.isFinite(z.lat) && Number.isFinite(z.lon)
          && (z.owner === f.owner
            || logi.isAlliedFaction?.(z.owner, f.owner)));
      // 自軍の離脱海域が無い場合にソロモンの固定座標を代用しない
      // （圏外の艦隊がエファテ方面へ向かう欠陥。監査2027-01-01）。
      // 既存の進路があれば保ち、無ければその場で待機する。
      const targetZone = ownZones
        .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null;
      if (!targetZone) return;
      if (!f.waypoints?.length && logi.calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) > (targetZone.radiusNm || 32) && mapApi?.buildAvoidanceWaypoints) {
        const res = mapApi.buildAvoidanceWaypoints([f.lat, f.lon], [targetZone.lat, targetZone.lon], battleState.bases);
        if (!res.blockedByLand && !res.hasCollision && res.waypoints.length) f.waypoints = res.waypoints;
      }
      if (logi.calcNauticalMiles(f.lat, f.lon, targetZone.lat, targetZone.lon) <= (targetZone.radiusNm || 32)) {
        const wRes = logi.withdrawFleetFromTheater?.(f, battleState, targetZone, `戦域離脱指令（${f.withdrawDest}）`);
        if (wRes?.ok) logs.push((f.owner === viewerSide || logi.isAlliedFaction?.(f.owner, viewerSide))
          ? `【戦域離脱】${f.name}は${wRes.destLabel}へ向けて戦域から離脱しました（生還${wRes.shipCount}隻）。`
          : '【戦域離脱】敵艦隊が戦域から離脱した模様です。');
      }
    });

    // 同盟AIの地上進撃: 戦術指揮経路でも同盟部隊が進撃・撤収判断を行う
    // （確認文「同盟部隊は同盟国が運用します」と実態を一致させる）
    if (!airOnly) {
      allFactions.filter((s) => s !== viewerSide && s !== playerSide
        && logi.isAlliedFaction?.(s, viewerSide)
        && !logi.isEnemyFaction?.(s, playerSide)).forEach((allySide) => {
        runAiGroundAdvance(battleState, allySide, { turn, eraYear, eraMonth,
          personality: {}, viewerSide,
          strategicTurn: global.SolomonConstants?.strategicTurnFromHourBase?.(
            battleState.timeBaseHour, turn) || turn, logs });
      });
    }

    return { logs, combatMarkers };
  }

  function evaluateScenarioOutcome(battleState, opts) {
    // 揚陸失敗減点は終了時にのみ付く。呼び出し側が最終判定かどうかを
    // 明示すればそれに従い、無ければ最大ターン到達で終了とみなす
    // （作戦中の戦果モーダルや開始直後の判定へ減点を持ち込まない）。
    // 改竄セーブ耐性（監査2027-01-01）: ターンは有限の数値だけを受け付け、
    // 文字列・NaN・無限大では終了扱いにしない。戦術作戦は全て72時間
    // （TACTICAL_MAX_TURN）で終わるため、maxTurnを巨大化して72ターン
    // 到達後も減点を回避することはできない。
    const turnLimit = global.SolomonConstants.TACTICAL_MAX_TURN;
    const safeCurrentTurn = Number.isFinite(battleState?.currentTurn)
      ? battleState.currentTurn : 1;
    const safeMaxTurn = Number.isFinite(battleState?.maxTurn) && battleState.maxTurn >= 1
      ? Math.min(battleState.maxTurn, turnLimit) : turnLimit;
    const isFinalOutcome = typeof opts?.isFinal === 'boolean'
      ? opts.isFinal
      : safeCurrentTurn >= safeMaxTurn;
    const logi = getLogi();
    const shipApi = global.SolomonShips;
    const rolePoints = { CV: 120, CVL: 85, CVE: 60, BB: 110, BC: 95, CA: 55, CS: 45, AV: 40, CL: 32, CLT: 36, DD: 18, DE: 12, APD: 16, TP: 24, PB: 12, SS: 22 };
    // 龍驤型は艦種区分CVだが軽空母のため判定点はCVL相当（史実再現の着地を正す）
    const classPoints = { ryujo_cv: 85, ryujo_1935_cv: 85 };
    const mkStat = () => ({
      sunk: [], heavyDamaged: [], withdrawn: [], active: [],
      lossPts: 0, shipLossPts: 0, airLossPts: 0, airLostCount: 0,
      groundLossPts: 0, groundLostMen: 0, basePts: 0,
      missionPts: 0, reinforcementPts: 0, runwayPts: 0, landingPenaltyPts: 0
    });
    const addPts = (side, key, pts) => {
      if (!stats[side]) stats[side] = mkStat();
      stats[side][key] += pts;
      const ak = logi.getAllianceKey?.(side);
      if ((ak === 'AXIS' || ak === 'ALLIES') && ak !== side) stats[ak][key] += pts;
    };
    const stats = { AXIS: mkStat(), ALLIES: mkStat() };
    (logi.ALL_FACTIONS || global.SolomonConstants.ALL_FACTIONS).forEach((code) => { stats[code] = mkStat(); });

    const inspectFleetList = (list, isWithdrawn) => (list || []).forEach((f) => {
      const side = f.owner, ak = logi.getAllianceKey?.(side);
      if (!stats[side]) stats[side] = mkStat();
      const bucket = stats[ak] && ak !== side ? stats[ak] : null;
      (f.ships || []).forEach((sh) => {
        const sc = shipApi?.SHIP_CLASSES?.[sh.classKey] || { role: 'DD' }, pts = classPoints[sh.classKey] ?? rolePoints[sc.role] ?? 15;
        if (sh.sunk) {
          if (sh.sunkReason === '母潜へ収容完了') return;
          const entry = `${sh.name}(${shipApi?.SHIP_ROLE_DEFS?.[sc.role]?.short || sc.role})`;
          stats[side].sunk.push(entry); stats[side].shipLossPts += pts;
          if (bucket) { bucket.sunk.push(entry); bucket.shipLossPts += pts; }
        } else if (isWithdrawn) {
          stats[side].withdrawn.push(sh.name); if (bucket) bucket.withdrawn.push(sh.name);
          // 大破艦は戦域離脱しても損失点は消えない（離脱で判定上の損失を消せない）
          if ((shipApi?.getShipEffectiveStats ? shipApi.getShipEffectiveStats(sh) : { severity: 0 }).severity >= 3) {
            stats[side].shipLossPts += Math.round(pts * 0.45);
            if (bucket) bucket.shipLossPts += Math.round(pts * 0.45);
          }
        } else if ((shipApi?.getShipEffectiveStats ? shipApi.getShipEffectiveStats(sh) : { severity: 0 }).severity >= 3) {
          stats[side].heavyDamaged.push(sh.name); stats[side].shipLossPts += Math.round(pts * 0.45);
          if (bucket) { bucket.heavyDamaged.push(sh.name); bucket.shipLossPts += Math.round(pts * 0.45); }
        } else {
          stats[side].active.push(sh.name); if (bucket) bucket.active.push(sh.name);
        }
      });
    });

    inspectFleetList(battleState?.fleets, false);
    inspectFleetList(battleState?.withdrawnFleets, true);
    // 戦術遷移では沈没艦が艦隊から除去され sunkShipRecords に残るため加算する（艦隊内残存分は重複排除）
    const countedSunk = new Map();
    [...(battleState?.fleets || []), ...(battleState?.withdrawnFleets || [])].forEach((f) => (f.ships || []).forEach((sh) => {
      if (sh.sunk) { const k = `${f.owner}|${f.id}|${sh.name}|${sh.classKey}`; countedSunk.set(k, (countedSunk.get(k) || 0) + 1); }
    }));
    (battleState?.sunkShipRecords || []).forEach((rec) => {
      const sh = rec.ship || {};
      if (sh.sunkReason === '母潜へ収容完了') return;
      const sunkKey = `${rec.owner}|${rec.fleetId}|${sh.name}|${sh.classKey}`;
      if ((countedSunk.get(sunkKey) || 0) > 0) { countedSunk.set(sunkKey, countedSunk.get(sunkKey) - 1); return; }
      countedSunk.set(sunkKey, -1); // 同一記録の重複（破損セーブ）は二重計上しない
      if (countedSunk.get(sunkKey) < -1) return;
      const side = rec.owner, ak = logi.getAllianceKey?.(side);
      if (!stats[side]) stats[side] = mkStat();
      const bucket = stats[ak] && ak !== side ? stats[ak] : null;
      const sc = shipApi?.SHIP_CLASSES?.[sh.classKey] || { role: 'DD' }, pts = classPoints[sh.classKey] ?? rolePoints[sc.role] ?? 15;
      const entry = `${sh.name}(${shipApi?.SHIP_ROLE_DEFS?.[sc.role]?.short || sc.role})`;
      stats[side].sunk.push(entry); stats[side].shipLossPts += pts;
      if (bucket) { bucket.sunk.push(entry); bucket.shipLossPts += pts; }
    });
    // 拠点点はソロモンショート（戦域拠点が目標）の判定専用。戦略海戦
    // （encounter）では近傍拠点が戦術状態へ入るため、ソロモン拠点の
    // 重みが艦隊戦の判定へ漏れないよう encounter では加算しない
    // （2026-12-23判断待ち推し案）。
    // 破損セーブの null 拠点・非配列 groundUnits で判定全体が落ちないよう
    // 入口で正規化する（監査2027-01-01）。
    const baseList = (Array.isArray(battleState?.bases) ? battleState.bases : [])
      .filter((b) => b && typeof b === 'object');
    const unitsOf = (b) => (Array.isArray(b?.groundUnits) ? b.groundUnits : [])
      .filter((u) => u && typeof u === 'object');
    // 戦略海戦の判定は encounter の有無だけでなく scenarioId／sourceZoneId
    // でも見る（tactical-app の isStrategicCampaignBattle と同じ切り分け。
    // encounter が欠けた旧・破損ハンドオフでもソロモン判定・減点を漏らさない）。
    const isEncounterBattle = Boolean(battleState?.encounter)
      || String(battleState?.scenarioId || '').startsWith('encounter_')
      || Boolean(battleState?.sourceZoneId);
    const hasTheaterBases = !isEncounterBattle
      && baseList.some((b) => b.id === 'guadalcanal');
    // 拠点点（2026-12-28勝敗判定見直し）: 初期合計を両陣営135ptで揃える。
    // 枢軸はブイン70＋タサファロンガ35＋レカタ30、連合はヘンダーソン110＋
    // ツラギ25（監査でヘンダーソンの中心性を強め、ツラギ単独奪取+50では
    // 戦術的勝利に届かない配分へ組み替え。ブイン70は均等化のための数値）。旧式は初期差-45が敗北閾値-55に近く、哨戒艇1隻（12pt）の
    // 沈没が差へ二重に効いて戦術的敗北になっていた。無人タイボ岬は35→10pt
    // とし、無血占領のスイングを+70から+10へ下げた。ヘンダーソン奪回は
    // 拠点差+220で決定的勝利。
    // 判定は終了時に都度計算するため旧セーブにもそのまま適用される。
    const keyBaseWeights = { guadalcanal: 110, tulagi: 25, tassafaronga: 35, taivu_point: 10, buin_shortland: 70, santa_isabel: 30 };
    if (hasTheaterBases) {
      const seenKeyBases = new Set(); // 破損セーブの拠点重複で拠点点を膨らませない
      baseList.forEach((b) => {
        if (keyBaseWeights[b.id]) { if (seenKeyBases.has(b.id)) return; seenKeyBases.add(b.id); }
        const ak = logi.getAllianceKey?.(b.owner);
        if ((ak === 'AXIS' || ak === 'ALLIES') && keyBaseWeights[b.id]) {
          if (!stats[b.owner]) stats[b.owner] = mkStat();
          stats[b.owner].basePts += keyBaseWeights[b.id];
          stats[ak].basePts += keyBaseWeights[b.id];
        }
      });

      // 航空機・地上部隊損失は初期保有との差で測る（旧セーブにも基準が要らない
      // よう初期配置の実測値を定数化。初期配置を変えたらスモークの初期判定
      // チェックが差0でなくなり検出する）。修理中・損傷帰還中は半分保有。
      const airCatPts = { fighter: 0.25, diveBomber: 0.35, torpedoBomber: 0.35, levelBomber: 0.5, recon: 0.3 };
      const airTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
      const clampCount = (v) => (Number.isFinite(v) ? Math.min(2000, Math.max(0, v)) : 0);
      const airValueOf = (map, mul = 1) => Object.entries(map || {}).reduce((a, [k, c]) => {
        const cat = airTypes[k]?.category;
        return cat ? a + clampCount(c) * (airCatPts[cat] ?? 0.3) * mul : a;
      }, 0);
      const airCountOf = (map) => Object.entries(map || {}).reduce((a, [k, c]) => (airTypes[k] ? a + clampCount(c) : a), 0);
      // 帰還待ち（修理完了済み）は満額、修理中は半分。他所有機は所有者側だけに数える
      const repairValueOf = (queue, holderOwner, side) => (Array.isArray(queue) ? queue : []).reduce((a, e) => {
        if ((e?.owner || holderOwner) !== side) return a;
        const cat = airTypes[e?.key]?.category;
        return cat ? a + clampCount(e.count) * (airCatPts[cat] ?? 0.3) * (e.awaitingReturn ? 1 : 0.5) : a;
      }, 0);
      const repairCountOf = (queue, holderOwner, side) => (Array.isArray(queue) ? queue : [])
        .reduce((a, e) => ((e?.owner || holderOwner) === side && airTypes[e?.key]
          ? a + clampCount(e.count) * (e.awaitingReturn ? 1 : 0.5) : a), 0); // 機数も点数と同じ評価
      const menOf = (units) => (units || []).reduce((a, u) => a + (Number.isFinite(u?.manpower) ? Math.min(30000, Math.max(0, u.manpower)) : 0), 0);
      // 基準値は2027-01-01初期配置同時是正後の実測（ショートランド水上機
      // 24→8機・レカタ10→0機、サラトガ80→72機、B-17 18→6機、TF11護衛艦
      // 追加分の艦載水偵+2機を反映）。
      const baseline = {
        JP: { airPts: 105.5, airCount: 332, groundMen: 5890 },
        US: { airPts: 96.9, airCount: 313, groundMen: 16600 }
      };
      ['JP', 'US'].forEach((side) => {
        let airPts = 0, airCount = 0, groundMen = 0;
        [...(battleState.fleets || []), ...(battleState.withdrawnFleets || [])]
          .forEach((f) => {
            (f.ships || []).filter((sh) => !sh.sunk).forEach((sh) => {
              if (f.owner === side) { airPts += airValueOf(sh.airUnits); airCount += airCountOf(sh.airUnits); }
              airPts += repairValueOf(sh.airRepairQueue, f.owner, side);
              airCount += repairCountOf(sh.airRepairQueue, f.owner, side);
            });
            if (f.owner === side) groundMen += menOf((f.troopLoad || []).filter((u) => (u.owner || side) === side));
          });
        baseList.forEach((b) => {
          if (b.owner === side) { airPts += airValueOf(b.airUnits); airCount += airCountOf(b.airUnits); }
          airPts += repairValueOf(b.airRepairQueue, b.owner, side);
          airCount += repairCountOf(b.airRepairQueue, b.owner, side);
        });
        baseList.forEach((b) => {
          groundMen += menOf(unitsOf(b).filter((u) => (u.owner || b.owner) === side));
        });
        (battleState.airFlights || []).filter((fl) => fl.owner === side).forEach((fl) => {
          airPts += airValueOf(fl.squadrons) + airValueOf(fl.damagedSquadrons, 0.5);
          airCount += airCountOf(fl.squadrons) + airCountOf(fl.damagedSquadrons) * 0.5;
        });
        const base = baseline[side];
        addPts(side, 'airLossPts', Math.round(Math.max(0, base.airPts - airPts) * 10) / 10);
        addPts(side, 'airLostCount', Math.max(0, Math.round(base.airCount - airCount)));
        const lostMen = Math.max(0, base.groundMen - groundMen);
        addPts(side, 'groundLostMen', Math.round(lostMen));
        addPts(side, 'groundLossPts', Math.round((lostMen / 150) * 10) / 10); // 150名=1pt（監査: 250名では1,000名全滅が駆逐艦の1/4以下で軽すぎた）
      });

      // 揚陸任務（両陣営共通の規則）: 任務を持つ陣営は、対象部隊が目標拠点へ
      // 揚陸して生存している割合で任務点（最大30pt）を得て、作戦終了時には
      // 揚陸できなかった割合に応じて最大10ptの減点を受ける。途中では減点
      // しない（何もしないまま終わることが任務失敗として表れる形）。
      // 本シナリオで揚陸任務を持つのは日本側のみ（一木支隊第二梯団1,480名＋
      // 横須賀第5特陸650名＝2,130名）。米側は開始時点で上陸済みで任務を
      // 持たないため減点0であり、対称な任務を捏造して数値を寄せない。
      // 分波揚陸では `${id}_ech_${turn}_${seq}`、荒天時の分割乗船では
      // `${id}_wxpart_${key}` の新ID部隊が生まれるため、両方の接尾辞で追う
      // （監査2027-01-01: _wxpart_ の先遣波が目標拠点にいても数えられず、
      // 減点が過大・任務点が過小になっていた）。
      // 揚陸後に失われた兵員は任務点・減点とも生存基準で未達成側に数える。
      // 改竄セーブ耐性: 対象部隊ごとに初期兵力を上限とし、拠点・部隊の
      // 重複や兵員数の巨大化で揚陸割合を水増しできないようにする。
      // 所有者が任務陣営でない部隊（owner欠落時は拠点所有者で判定）は数えない。
      const landingMissions = [{
        side: 'JP', missionMaxPts: 30, penaltyMaxPts: 10,
        targetBaseIds: ['tassafaronga', 'taivu_point', 'guadalcanal'],
        unitGroups: [
          { rootId: 'jp_ichiki_2nd', totalMen: 1480 },
          { rootId: 'jp_yokosuka_5th', totalMen: 650 }
        ]
      }];
      landingMissions.forEach((mission) => {
        const totalMen = mission.unitGroups.reduce((a, g) => a + g.totalMen, 0);
        const seenTargetBases = new Set(); // 破損セーブの拠点重複で二重に数えない
        const targetBases = baseList.filter((b) => {
          if (!mission.targetBaseIds.includes(b.id) || seenTargetBases.has(b.id)) return false;
          seenTargetBases.add(b.id);
          return true;
        });
        const landedMen = mission.unitGroups.reduce((sum, group) => {
          const idRe = new RegExp(`^${group.rootId}((_ech_|_wxpart_).*)?$`);
          const groupMen = targetBases.reduce((a, b) => a + menOf(unitsOf(b)
            .filter((u) => idRe.test(u.id || '') && (u.owner || b.owner) === mission.side)), 0);
          return sum + Math.min(group.totalMen, groupMen);
        }, 0);
        const landedRatio = Math.min(1, Math.max(0, landedMen / totalMen));
        const reinforcementPts = Math.round(landedRatio * mission.missionMaxPts * 10) / 10;
        if (reinforcementPts > 0) {
          addPts(mission.side, 'reinforcementPts', reinforcementPts);
          addPts(mission.side, 'missionPts', reinforcementPts);
        }
        if (isFinalOutcome) {
          const landingPenaltyPts = Math.round((1 - landedRatio) * mission.penaltyMaxPts * 10) / 10;
          if (landingPenaltyPts > 0) addPts(mission.side, 'landingPenaltyPts', landingPenaltyPts);
        }
      });

      // 滑走路被害: 終了時点の被害率で相手陣営の任務点にする。占領した飛行場が
      // 大破していれば、その分だけ占領の価値が目減りする形にもなる。
      const runwayWeights = { guadalcanal: 20, rabaul: 10, espiritu_santo: 10 }; // 監査: クレーターは数時間で復旧し長時間閉鎖は稀なため上限を引き下げ
      const seenRunwayBases = new Set();
      baseList.forEach((b) => {
        const weight = runwayWeights[b.id];
        if (!weight || b.airType !== 'airfield' || seenRunwayBases.has(b.id)) return;
        seenRunwayBases.add(b.id);
        const dmg = Number.isFinite(b.runwayDamage) ? Math.min(100, Math.max(0, b.runwayDamage)) : 0;
        if (dmg <= 30) return; // 小破は数時間で埋め戻されるため無得点
        const ownerAlliance = logi.getAllianceKey?.(b.owner);
        const creditSide = ownerAlliance === 'AXIS' ? 'US' : ownerAlliance === 'ALLIES' ? 'JP' : null;
        if (!creditSide) return;
        const pts = Math.round(weight * (dmg / 100) * 10) / 10;
        addPts(creditSide, 'runwayPts', pts);
        addPts(creditSide, 'missionPts', pts);
      });
    }
    Object.values(stats).forEach((s) => {
      s.lossPts = Math.round((s.shipLossPts + s.airLossPts + s.groundLossPts) * 10) / 10;
      ['missionPts', 'reinforcementPts', 'runwayPts', 'landingPenaltyPts'].forEach((k) => { s[k] = Math.round(s[k] * 10) / 10; });
    });

    // ソロモン判定は指数＝拠点点−自軍損失点＋任務点−揚陸失敗減点
    // （損失を差へ二重計上しない。減点は終了時のみ付く）。
    // 戦略海戦（encounter）は従来式（敵損失を自軍指数へ加算）を維持し、
    // ソロモンの調整が戦略側の判定へ波及しないようにする。
    const axisNet = hasTheaterBases
      ? Math.round((stats.AXIS.basePts - stats.AXIS.lossPts + stats.AXIS.missionPts - stats.AXIS.landingPenaltyPts) * 10) / 10
      : stats.AXIS.basePts + stats.ALLIES.lossPts - stats.AXIS.lossPts;
    const alliesNet = hasTheaterBases
      ? Math.round((stats.ALLIES.basePts - stats.ALLIES.lossPts + stats.ALLIES.missionPts - stats.ALLIES.landingPenaltyPts) * 10) / 10
      : stats.ALLIES.basePts + stats.AXIS.lossPts - stats.ALLIES.lossPts;
    const playerSide = battleState?.playerSide || 'JP';
    // 海戦の両陣営（encounter）が分かる場合は外交ペア基準で集計する。
    // AXIS/ALLIES二分法だと中立陣営（ソ連等）の損失が無得点になるため
    const enc = battleState?.encounter;
    const sumSide = (owners, key) => (owners || []).reduce((a, o) => a + (stats[o]?.[key] || 0), 0);
    let sideANet = axisNet, sideBNet = alliesNet, playerDiff;
    if (enc?.sideAOwners?.length && enc?.sideBOwners?.length) {
      sideANet = sumSide(enc.sideAOwners, 'basePts') + sumSide(enc.sideBOwners, 'lossPts') - sumSide(enc.sideAOwners, 'lossPts');
      sideBNet = sumSide(enc.sideBOwners, 'basePts') + sumSide(enc.sideAOwners, 'lossPts') - sumSide(enc.sideBOwners, 'lossPts');
      playerDiff = enc.sideAOwners.includes(playerSide) ? sideANet - sideBNet
        : enc.sideBOwners.includes(playerSide) ? sideBNet - sideANet
        : (Object.entries(stats).filter(([code]) => !['AXIS', 'ALLIES', playerSide].includes(code) && logi.isEnemyFaction?.(code, playerSide)).reduce((a, [, s]) => a + s.lossPts, 0) - (stats[playerSide]?.lossPts || 0));
    } else {
      const playerAlliance = logi.getAllianceKey?.(playerSide);
      playerDiff = playerAlliance === 'AXIS' ? (axisNet - alliesNet)
        : playerAlliance === 'ALLIES' ? -(axisNet - alliesNet)
        : (Object.entries(stats).filter(([code]) => !['AXIS', 'ALLIES', playerSide].includes(code) && logi.isEnemyFaction?.(code, playerSide)).reduce((a, [, s]) => a + s.lossPts, 0) - (stats[playerSide]?.lossPts || 0));
    }
    playerDiff = Math.round(playerDiff * 10) / 10; // 境界±55/±140で表示差と判定を一致させる（浮動小数点対策）
    const verdict = playerDiff >= 140
      ? `${logi.ownerLabel(playerSide)} 決定的勝利`
      : playerDiff >= 55
        ? `${logi.ownerLabel(playerSide)} 戦術的勝利`
        : playerDiff <= -140
          ? `${logi.ownerLabel(playerSide)} 決定的敗北`
          : playerDiff <= -55
            ? `${logi.ownerLabel(playerSide)} 戦術的敗北`
            : '引き分け（戦線膠着）';

    return {
      playerSide, verdict, playerDiff, isFinalOutcome,
      jpNet: axisNet, usNet: alliesNet, axisNet, alliesNet, sideANet, sideBNet,
      sideAOwners: enc?.sideAOwners || null, sideBOwners: enc?.sideBOwners || null,
      stats, hasTheaterBases,
      hendersonOwner: (hasTheaterBases && baseList.find((b) => b.id === 'guadalcanal')?.owner) || 'US'
    };
  }

  const tacticalAiExports = {


    runEnemyAI,
    collectSigintFixes,
    runAiGroundAdvance,
    evaluateScenarioOutcome
  };

  global.SolomonTacticalAI = tacticalAiExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, tacticalAiExports);
})(window);