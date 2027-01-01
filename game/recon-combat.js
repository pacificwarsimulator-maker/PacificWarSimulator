(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};

  function evaluateHiddenBaseDiscovery(fleets, airFlights, baseList = null, playerSide = 'JP', phase = 'day', opts = {}) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const logs = [];
    const hiddenBases = list.filter((b) => logi.isEnemyFaction?.(b.owner, playerSide) && !logi.isBaseKnownTo?.(b, playerSide));
    if (!hiddenBases.length) return logs;

    const fFleets = (fleets || []).filter((f) => (f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide)) && (f.ships || []).some((s) => !s.sunk));
    const fFlights = (airFlights || []).filter((fl) => (fl.delayTurns || 0) <= 0 && (fl.owner === playerSide || logi.isAlliedFaction?.(fl.owner, playerSide))); // 発進待ち（二段索敵第二波）はセンサーにしない
    const sigintBases = list.filter((b) => (b.owner === playerSide || logi.isAlliedFaction?.(b.owner, playerSide)) && ((b.facilities?.radar?.lv || 0) >= 1 || (b.facilities?.df?.lv || 0) >= 1));
    const pScale = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;

    hiddenBases.forEach((hb) => {
      const nearFlight = phase === 'day' ? fFlights.find((fl) => logi.calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= 8) : null;
      if (nearFlight) {
        hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true };
        logs.push(`【秘密監視哨発見】${nearFlight.shortName || nearFlight.name}が${hb.short}上空で偽装された敵沿岸監視哨のアンテナ・幕舎を視認しました！`);
        return;
      }
      const watchRange = logi.getBaseAutoGuardRange?.(hb, phase) || 20;
      const airWatchRange = Math.round((logi.getBaseAirSpec?.(hb)?.rangeNm || 18) * pScale);
      const observedUnit = fFleets.find((f) => !(f.type === 'SS' && f.subDepth !== 'surface') && logi.calcNauticalMiles(f.lat, f.lon, hb.lat, hb.lon) <= watchRange)
        || fFlights.find((fl) => logi.calcPointToSegmentNm(hb.lat, hb.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon) <= airWatchRange);

      if (observedUnit && sigintBases.length) {
        const dfHits = sigintBases.filter((sb) => logi.calcNauticalMiles(sb.lat, sb.lon, hb.lat, hb.lon) <= 320 + (sb.facilities?.df?.lv || 0) * 160 && rngRandom() < Math.min(0.8, 0.30 + (sb.facilities?.df?.lv || 0) * 0.07));
        if (dfHits.length >= 2) {
          hb.knownBy = { ...(hb.knownBy || {}), [playerSide]: true };
          logs.push(`【無線逆探知】${dfHits.map((b) => b.short).join('・')}の交差方位測定により、${hb.short}から発せられた敵沿岸監視員の秘密無線発信源を特定しました！`);
        } else if (dfHits.length === 1 && rngRandom() < 0.45) {
          const estBrg = logi.sigintBearingEstimate
            ? logi.sigintBearingEstimate({ fleetKey: hb.id || 'hidden-base',
                observer: playerSide, stationKey: dfHits[0].id || dfHits[0].short,
                turn: opts.turn || 0, eraYear: opts.eraYear,
                dfLv: dfHits[0].facilities?.df?.lv || 0,
                sigintBonus: opts.sigintBonus || 0,
                trueBearingDeg: logi.calcBearingDeg(dfHits[0].lat, dfHits[0].lon, hb.lat, hb.lon) }).bearingDeg
            : logi.calcBearingDeg(dfHits[0].lat, dfHits[0].lon, hb.lat, hb.lon);
          logs.push(`【怪電波傍受】${dfHits[0].short}が${logi.bearingToCompass(estBrg)}方位（推定）の島嶼部から発せられる正体不明の短波無線を傍受（発信源未特定）。`);
        }
      }
    });
    return logs;
  }

  // 敵航空隊の推定脅威ビュー（真値漏れ残課題2026-12-28）: 任務種別・
  // 真の目標・編隊名・機種内訳は読まず、現在位置と移動ベクトル、総機数の
  // 推定帯、自軍センサー性能だけで「接近する大編隊か」を判定する。
  // 探知の引きは飛行隊・観測者・観測点で固定し、接近して探知率が上がる
  // につれ一度だけ閾値を跨ぐ（毎時引き直しの平均化なし、乱数列不消費）。
  function perceivedAirThreat(fl, observer, unit, opts = {}) {
    const logi = getLogi();
    const none = { detected: false, closing: false, estCount: 0, likelyStrike: false,
      headingText: '針路不明', distanceNm: Infinity };
    if (!fl || !unit || !Number.isFinite(fl.lat) || !Number.isFinite(unit.lat)) return none;
    const total = Object.values(fl.squadrons || {})
      .reduce((a, c) => a + Math.max(0, Number(c) || 0), 0);
    if (total <= 0 || (fl.delayTurns || 0) > 0) return none;
    const phase = opts.phase || 'day';
    const dist = Number.isFinite(opts.distanceOverrideNm) ? opts.distanceOverrideNm
      : logi.calcNauticalMiles(unit.lat, unit.lon, fl.lat, fl.lon);
    const sensorNm = Math.max(1, Number(opts.sensorNm) || 60);
    if (dist > sensorNm) return { ...none, distanceNm: dist };
    const prevLat = Number.isFinite(fl.prevLat) ? fl.prevLat : fl.lat;
    const prevLon = Number.isFinite(fl.prevLon) ? fl.prevLon : fl.lon;
    const movedNm = logi.calcNauticalMiles(prevLat, prevLon, fl.lat, fl.lon);
    const prevDist = logi.calcNauticalMiles(unit.lat, unit.lon, prevLat, prevLon);
    // 移動不明（発進直後・滞空・旧セーブ）は接近と断定しない。接近は
    // 半径方向の距離短縮を必須とし、針路角は補助に留める（監査2026-12-28）
    let headingText = '針路不明', closing = false;
    if (movedNm > 1) {
      const heading = logi.calcBearingDeg(prevLat, prevLon, fl.lat, fl.lon);
      headingText = `${logi.bearingToCompass(heading)}進中と推定`;
      const toUnit = logi.calcBearingDeg(fl.lat, fl.lon, unit.lat, unit.lon);
      const diff = Math.abs(((heading - toUnit + 540) % 360) - 180);
      closing = prevDist > dist + 0.5 && diff <= 75;
    }
    const errModel = logi.estimateErrorModel
      ? logi.estimateErrorModel({ eraYear: opts.eraYear, detailLevel: 1, observer,
        reconDoctrine: opts.reconDoctrine, sigintBonus: opts.sigintBonus })
      : { airRate: 0.6 };
    const noise = logi.intelEstimateNoise
      ? logi.intelEstimateNoise(fl.id || 'flight', observer, 0, 'flightPlanes') : 0;
    // 小編隊は帯中点（1〜5機→3）だと単機索敵まで「推定3機」になり
    // 防空閾値を常に満たすため、低規模だけ細分して推定する（監査2026-12-28）
    const estCount = total <= 5
      ? Math.max(1, Math.min(6, Math.round(total * (1 + noise * errModel.airRate * 0.5))))
      : logi.airCountWithError
        ? logi.airCountWithError(total, errModel.airRate, noise,
          logi.intelEstimateDraw(fl.id || 'flight', observer, 0, 'flightPlanesFalse'))
        : total;
    const wxMul = Number.isFinite(opts.weatherReconMul)
      ? Math.max(0.2, Math.min(1, opts.weatherReconMul)) : 1;
    const chance = Math.max(0.05, Math.min(0.98,
      calcDetectionChance(dist, sensorNm, 'base', phase) * wxMul));
    const draw = logi.intelEstimateDraw
      ? logi.intelEstimateDraw(fl.id || 'flight', observer, 0,
        `airDetect:${unit.id || 'unit'}`) : 0;
    const detected = draw < chance;
    return { detected, closing, estCount, headingText, distanceNm: dist,
      likelyStrike: detected && closing && estCount >= 10 };
  }

  // 監視哨通報の幾何学化（2026-12-28）: 警報の質・理由の正規化と、
  // 警報先拠点への警報状態の刻印。理由文は固定文だけを受け付け、
  // 改竄セーブの任意文字列をログへ流さない。
  const WATCH_ALERT_REASONS = [
    '遠方で探知でき、迎撃隊が高度・位置を取れる余裕がある',
    '中継・連絡網のため通報が遅れた',
    '探知地点が警報先に近く、余裕が少ない',
    '司令部の処理・受け止めに時間を要した',
    '距離と通報速度が拮抗し、発進は辛うじて間に合う',
    '通報は届いたが、発進・上昇が到着に間に合わない',
    '通報自体が敵の到着に間に合わない',
    '敵編隊の進路が警報先へ向かわず、到着を推定できない'
  ];
  const WATCH_ALERT_LABELS = { ample: '余裕十分', intercept: '迎撃可能', capOnly: '直掩のみ', none: '警報不成立' };
  const cleanWatchText = (v, max) => (typeof v === 'string'
    ? v.replace(/[<>&"'`]/g, '').slice(0, max) : null);
  function normalizeWatchReport(report) {
    if (!report || typeof report !== 'object') return report;
    report.marginHours = Number.isFinite(report.marginHours)
      ? Math.max(-24, Math.min(8, report.marginHours)) : null;
    report.etaHours = Number.isFinite(report.etaHours)
      ? Math.max(0, Math.min(8, report.etaHours)) : null;
    report.delayHours = Number.isFinite(report.delayHours)
      ? Math.max(0, Math.min(48, report.delayHours)) : 24;
    report.estCount = Number.isFinite(report.estCount)
      ? Math.max(0, Math.min(999, Math.round(report.estCount))) : null;
    report.distanceNm = Number.isFinite(report.distanceNm)
      ? Math.max(0, Math.min(2000, Math.round(report.distanceNm))) : null;
    report.watchtowerName = cleanWatchText(report.watchtowerName, 40) || '監視哨';
    report.headingText = cleanWatchText(report.headingText, 20) || '針路不明';
    report.defendedBaseName = cleanWatchText(report.defendedBaseName, 40);
    if (typeof report.reporterOwner !== 'string' || report.reporterOwner.length > 8) {
      report.reporterOwner = null;
    }
    // 質はeta・遅延・余裕の整合で上限を決める（改竄で余裕十分にできない。
    // 監査2026-12-28。余裕不明の通報は直掩のみまで）
    const rank = { none: 0, capOnly: 1, intercept: 2, ample: 3 };
    let cap = 'none';
    if (report.etaHours != null && report.etaHours > report.delayHours) {
      cap = report.marginHours == null ? 'capOnly'
        : report.marginHours >= 0.5 ? 'ample'
          : report.marginHours >= 0 ? 'intercept' : 'capOnly';
    }
    let q = Object.prototype.hasOwnProperty.call(WATCH_ALERT_LABELS, report.alertQuality)
      ? report.alertQuality : 'none';
    if (rank[q] > rank[cap]) q = cap;
    report.alertQuality = q;
    report.alertLabel = WATCH_ALERT_LABELS[q];
    report.alertLevel = q === 'ample' || q === 'intercept' ? 3 : q === 'capOnly' ? 2 : 1;
    report.alertReason = WATCH_ALERT_REASONS.includes(report.alertReason)
      ? report.alertReason : WATCH_ALERT_REASONS[7];
    if (typeof report.defendedBaseId !== 'string' || report.defendedBaseId.length > 40) {
      report.defendedBaseId = null; report.defendedBaseName = null;
    }
    if (typeof report.flightId !== 'string' || report.flightId.length > 80) report.flightId = null;
    report.likelyStrike = (report.estCount || 0) >= 10
      && (q === 'ample' || q === 'intercept');
    return report;
  }
  function stampWatchAlert(list, report, deliverHour, nowHour = null) {
    // 直掩のみ・不成立・小編隊は刻印しない（有効な警報を上書きしない。
    // 監査2026-12-28）
    if (!report?.defendedBaseId || !Number.isFinite(deliverHour)) return;
    if (!['ample', 'intercept'].includes(report.alertQuality)) return;
    if ((report.estCount || 0) < 3 || !report.flightId) return;
    const logi = getLogi();
    const base = (list || []).find((b) => b.id === report.defendedBaseId);
    if (!base || !['airfield', 'seaplane'].includes(base.airType)) return;
    if (!(base.owner === report.reporterOwner
      || logi.isAlliedFaction?.(base.owner, report.reporterOwner))) return;
    // 処理は1時間刻み。配信処理が予定時刻より遅れても、次の発進判定
    // 機会（次刻み）までは有効にする（速い通報ほど期限切れする逆転防止）
    const remain = report.etaHours != null
      ? Math.max(1.25, report.etaHours - (report.delayHours || 0)) : 1.25;
    const untilHour = Math.max(deliverHour + remain,
      Number.isFinite(nowHour) ? nowHour + 1.25 : -Infinity);
    const rank = { ample: 3, intercept: 2 };
    const old = base.watchAlert;
    if (old && Number.isFinite(old.untilHour) && old.untilHour > deliverHour
      && (rank[old.quality] || 0) > (rank[report.alertQuality] || 0)) return;
    if (old && old.flightId === report.flightId
      && Number.isFinite(old.untilHour) && old.untilHour >= untilHour
      && (rank[old.quality] || 0) >= (rank[report.alertQuality] || 0)) return;
    base.watchAlert = { quality: report.alertQuality, flightId: report.flightId,
      reporterOwner: report.reporterOwner, untilHour };
  }

  // 区画（哨戒線）センサー: 線分が区画矩形（目視余裕つき）を横切るか。
  // 経度は日付変更線を跨がない区画だけを対象にする（主線147〜153度等）。
  function segmentCrossesBox(box, aLat, aLon, bLat, bLon, padDeg = 0.4) {
    if (!box || ![aLat, aLon, bLat, bLon].every(Number.isFinite)) return false;
    // 日付変更線を跨ぐ線分は経度を展開し、区画を線分近傍へ寄せて判定する
    // （179→-179 の線分が東経147〜153度区画を誤横断しない。監査2026-12-29）
    const dLonSeg = (((bLon - aLon + 540) % 360) - 180);
    bLon = aLon + dLonSeg;
    const midLon = (aLon + bLon) / 2;
    const boxMid = (box.lonMin + box.lonMax) / 2;
    const shift = Math.round((midLon - boxMid) / 360) * 360;
    const latMin = box.latMin - padDeg, latMax = box.latMax + padDeg;
    const lonMin = box.lonMin - padDeg + shift, lonMax = box.lonMax + padDeg + shift;
    const inside = (lat, lon) => lat >= latMin && lat <= latMax && lon >= lonMin && lon <= lonMax;
    if (inside(aLat, aLon) || inside(bLat, bLon)) return true;
    const seg = (p1, p2, p3, p4) => {
      const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
      if (Math.abs(d) < 1e-9) return false;
      const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
      const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    };
    const a = [aLat, aLon], b = [bLat, bLon];
    const corners = [[latMin, lonMin], [latMin, lonMax], [latMax, lonMax], [latMax, lonMin]];
    return corners.some((c, i) => seg(a, b, c, corners[(i + 1) % 4]));
  }

  // 保留通報配列を参照を保ったまま間引く（状態側配列との同一性を壊さない）
  function pruneInPlace(arr, keep) {
    for (let i = arr.length - 1; i >= 0; i--) if (!keep(arr[i])) arr.splice(i, 1);
    return arr;
  }

  function checkWatchtowerDetections(airFlights, baseList = null, phase = 'day', eraYear = null, hourTurn = null, consumer = 'air', extraSensors = null) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const reports = [];
    // 戦略監視哨・哨戒区画は拠点ではないセンサーとして追加で受ける
    // （2026-12-29）。警報先・中継先の候補は拠点リストだけから選ぶ。
    // 非稼働センサーも保留通報の失効・配信判定の対象に含める（再稼働時の
    // 古い警報の蘇生防止）。探知判定だけ active で絞る（監査2026-12-29）。
    const watchtowers = list.filter((b) => b.airType === 'watchtower' && b.airbaseLv > 0 && logi.isPlayableFaction?.(b.owner))
      .concat((Array.isArray(extraSensors) ? extraSensors : []).filter((wt) => wt
        && Number.isFinite(wt.lat) && Number.isFinite(wt.lon)
        && logi.isPlayableFaction?.(wt.owner)));
    const mul = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;
    const nowHour = Number.isFinite(hourTurn) ? hourTurn : null;
    // 到着した通報を先に返す（遅延は監視網の整備・中継距離で決まる）
    // 消費者キーは 'air:JP' / 'ai:US' のように陣営別。陣営指定があれば
    // 報告者（または同盟）の通報だけを配信済みにし、他陣営分を食わない。
    const consumerSide = typeof consumer === 'string' && consumer.includes(':')
      ? consumer.split(':')[1] : null;
    watchtowers.forEach((wt) => {
      if (!Array.isArray(wt.pendingWatchReports)) wt.pendingWatchReports = [];
      // 改竄セーブ正規化: report本体・deliverHour範囲・deliveredTo・keyを検証。
      // 配列は差し替えず in-place で間引く（状態側の同一配列参照を保ち、
      // センサー作り直しを跨いで保留通報が消えない。監査2026-12-29の重大欠陥）
      pruneInPlace(wt.pendingWatchReports, (r) => r && typeof r === 'object'
        && Number.isFinite(r.deliverHour)
        && (nowHour == null || (r.deliverHour > nowHour - 48 && r.deliverHour <= nowHour + 48))
        && r.report && typeof r.report === 'object'
        && typeof r.report.reporterOwner === 'string'
        && typeof r.key === 'string' && r.key.length <= 80);
      if (wt.pendingWatchReports.length > 24) {
        wt.pendingWatchReports.splice(0, wt.pendingWatchReports.length - 24);
      }
      if (nowHour == null) return;
      wt.pendingWatchReports.forEach((r) => {
        r.deliveredTo = (Array.isArray(r.deliveredTo) ? r.deliveredTo : [])
          .filter((c) => typeof c === 'string' && c.length <= 16);
        const forConsumer = !consumerSide || r.report.reporterOwner === consumerSide
          || logi.isAlliedFaction?.(r.report.reporterOwner, consumerSide);
        // 配信予定を大きく過ぎた通報（戦術凍結・非稼働明け）は破棄する
        if (nowHour - r.deliverHour > 2) return;
        // 監視哨の所有者が変わっていたら旧所有者宛て通報は届けない
        if (r.deliverHour <= nowHour && forConsumer
          && r.report.reporterOwner === wt.owner
          && !r.deliveredTo.includes(consumer)) {
          r.deliveredTo.push(consumer);
          normalizeWatchReport(r.report);
          stampWatchAlert(list, r.report, r.deliverHour, nowHour);
          reports.push(r.report);
        }
      });
      pruneInPlace(wt.pendingWatchReports, (r) => r.deliverHour > nowHour - 48);
    });

    (airFlights || []).filter((fl) => (fl.delayTurns || 0) <= 0).forEach((fl) => watchtowers.forEach((wt) => {
      if (wt.active === false) return;
      if (!logi.isEnemyFaction?.(wt.owner, fl.owner)) return;
      const dist = logi.calcPointToSegmentNm(wt.lat, wt.lon, fl.prevLat, fl.prevLon, fl.lat, fl.lon);
      // 監視哨は目視報告が基本。電探施設を持つ哨だけ電探分を加える
      const radarLv = Math.max(0, wt.facilities?.radar?.lv || 0);
      const sensorNm = Math.round(Math.max((logi.getBaseAirSpec?.(wt)?.rangeNm || 18) * mul,
        (Number.isFinite(wt.sensorNmOverride) ? wt.sensorNmOverride * mul : 0),
        radarLv * 20 * (logi.warningRadarEraMul?.(eraYear) ?? 1)));
      const inRange = wt.box
        ? segmentCrossesBox(wt.box, Number.isFinite(fl.prevLat) ? fl.prevLat : fl.lat,
          Number.isFinite(fl.prevLon) ? fl.prevLon : fl.lon, fl.lat, fl.lon)
        : dist <= sensorNm;
      if (inRange) {
        const threat = perceivedAirThreat(fl, wt.owner, wt,
          { phase, eraYear, sensorNm: wt.box ? Math.max(sensorNm, 180) : sensorNm,
            distanceOverrideNm: wt.box ? Math.min(dist, 120) : dist,
            weatherReconMul: global.SolomonWeather?.getWeatherAt?.(wt.lat, wt.lon)?.reconMul });
        // 区画センサーは区画率が最終率（perceivedAirThreat の距離・天候
        // 判定と二重に掛けない。推定機数だけ借りる。監査2026-12-29）
        if (!threat.detected && !wt.box) return;
        // 区画・残留網などセンサー固有の探知率（充足率・昼夜・規模・天候は
        // 呼び出し側が detectionChance として渡す）。引きは編隊×センサー×
        // 6時間バケットで固定し、毎時引き直して平均化できないようにする。
        if (Number.isFinite(wt.detectionChance)) {
          const bucket = nowHour == null ? 0 : Math.floor(nowHour / 6);
          const draw = logi.intelEstimateDraw
            ? logi.intelEstimateDraw(fl.id || 'flight', wt.owner, bucket, `watchSensor:${wt.id}`) : 0;
          const sizeMul = threat.estCount >= 20 ? 1 : threat.estCount >= 10 ? 0.85
            : threat.estCount >= 3 ? 0.65 : 0.45;
          if (draw >= Math.max(0, Math.min(0.98, wt.detectionChance * sizeMul))) return;
        }
        // 中継先（最寄りの自軍・同盟の飛行場/港）までの距離が遅延を決める。
        // 警報先の候補も同じ集合（自軍拠点なので名前を出してよい）。
        // 中継先と警報先を分ける（監査2026-12-28）: 警報先は戦闘機を
        // 上げられる飛行場・水上機基地で、敵編隊と交戦中の拠点のみ。
        // 港・監視哨・不時着場・講和中の同盟拠点が警報を奪わない
        let relayNm = Infinity;
        const defendedCandidates = [];
        list.forEach((b) => {
          if (b === wt || !(b.owner === wt.owner || logi.isAlliedFaction?.(b.owner, wt.owner))) return;
          const isAirFacility = ['airfield', 'seaplane'].includes(b.airType) && (b.airbaseLv || 0) >= 1;
          if (isAirFacility || (b.portLv || 0) >= 2) {
            relayNm = Math.min(relayNm, logi.calcNauticalMiles(wt.lat, wt.lon, b.lat, b.lon));
          }
          if (isAirFacility && logi.isEnemyFaction?.(b.owner, fl.owner)) defendedCandidates.push(b);
        });
        // 米は豪NZ網の受益者。米英豪の間では同盟側の監視網でも通報でき、
        // 遅延は最も速い網で決まる（ムンダ監視哨の実態は豪コースト
        // ウォッチャー）。共有が薄い他同盟へは広げない。
        const intelApi = global.SolomonIntelligence;
        const netOwners = [wt.owner];
        if (['AU', 'UK', 'US'].includes(wt.owner)) {
          ['AU', 'UK', 'US'].forEach((o) => {
            // 受益は現在の同盟関係がある場合のみ（年代だけで敵対・中立の
            // 網を借りない。監査2026-12-28）
            if (o !== wt.owner && logi.isAlliedFaction?.(o, wt.owner)) netOwners.push(o);
          });
        }
        let delayHours = 0, watchNetLevel = 0;
        if (intelApi?.watchReportDelayHours) {
          delayHours = Infinity;
          netOwners.forEach((o) => {
            const d = intelApi.watchReportDelayHours(o, eraYear, wt.airbaseLv, relayNm);
            if (d < delayHours) {
              delayHours = d;
              watchNetLevel = intelApi.watchNetworkLevelOf?.(o, eraYear) || 0;
            }
          });
        }
        if (Number.isFinite(wt.delayExtraHours)) {
          delayHours = Math.round((delayHours + Math.max(0, Math.min(24, wt.delayExtraHours))) * 4) / 4;
        }
        // 幾何学: 推定進路（前位置→現位置）から警報先への最接近時刻を
        // 求める。真の目標・真の速力・機種内訳は読まず、速力は観測
        // 移動量を20kt刻みの帯へ丸める（移動不明は年代標準値）。
        const prevLat = Number.isFinite(fl.prevLat) ? fl.prevLat : fl.lat;
        const prevLon = Number.isFinite(fl.prevLon) ? fl.prevLon : fl.lon;
        const movedNm = logi.calcNauticalMiles(prevLat, prevLon, fl.lat, fl.lon);
        const estSpeedKt = movedNm > 1
          ? Math.max(100, Math.min(220, Math.round(movedNm / 20) * 20))
          : (eraYear || 1935) >= 1944 ? 185 : (eraYear || 1935) >= 1942 ? 165 : 140;
        let defendedBase = null, etaHours = null;
        if (movedNm > 1) {
          const cosLat = Math.max(0.2, Math.cos(fl.lat * Math.PI / 180));
          const dLon = (a, b) => (((a - b + 540) % 360) - 180);
          const vx = dLon(fl.lon, prevLon) * 60 * cosLat;
          const vy = (fl.lat - prevLat) * 60;
          const vLen = Math.hypot(vx, vy) || 1;
          const ux = vx / vLen * estSpeedKt, uy = vy / vLen * estSpeedKt;
          const cands = [];
          defendedCandidates.forEach((b) => {
            const rx = dLon(b.lon, fl.lon) * 60 * cosLat;
            const ry = (b.lat - fl.lat) * 60;
            const tCa = (rx * ux + ry * uy) / (estSpeedKt * estSpeedKt);
            if (tCa < -0.05 || tCa > 8) return;
            const missNm = Math.hypot(rx - ux * Math.max(0, tCa), ry - uy * Math.max(0, tCa));
            if (missNm > 80) return;
            cands.push({ b, tCa: Math.max(0, tCa), missNm });
          });
          // 直上通過中の拠点（tCaほぼ0）や進路から大きく外れた拠点が、
          // 後方の本命飛行場への警報を奪わないよう優先順位を付ける
          const pool = cands.filter((c) => c.tCa > 0.05 && c.missNm <= 40).length
            ? cands.filter((c) => c.tCa > 0.05 && c.missNm <= 40)
            : cands.filter((c) => c.tCa > 0.05).length
              ? cands.filter((c) => c.tCa > 0.05) : cands;
          let bestScore = Infinity;
          pool.forEach((c) => {
            const score = c.tCa + (c.missNm / estSpeedKt) * 0.5;
            if (score < bestScore) { bestScore = score; etaHours = c.tCa; defendedBase = c.b; }
          });
        }
        const geometry = intelApi?.watchAlertGeometry
          ? intelApi.watchAlertGeometry({ etaHours, delayHours, watchNetLevel, phase })
          : { quality: delayHours <= 2 ? 'intercept' : 'none',
            label: delayHours <= 2 ? '迎撃可能' : '警報不成立',
            level: delayHours <= 2 ? 3 : 1, marginHours: null, etaHours,
            reason: WATCH_ALERT_REASONS[7] };
        const report = normalizeWatchReport({
          watchtowerId: wt.id,
          watchtowerName: wt.name,
          reporterOwner: wt.owner,
          targetName: '敵編隊',
          flightId: fl.id || null,
          estCount: threat.estCount, closing: threat.closing,
          // 警報成立は遅延の絶対値でなく警報余裕（幾何学）で決まる。
          // 接近判定も監視哨基準ではなく警報先への推定進路で見る
          // （哨を通過した後は哨基準では「遠ざかる」になるため）。
          likelyStrike: threat.estCount >= 10
            && (geometry.quality === 'ample' || geometry.quality === 'intercept'),
          alertQuality: geometry.quality, alertLabel: geometry.label,
          alertLevel: geometry.level, alertReason: geometry.reason,
          marginHours: geometry.marginHours, etaHours: geometry.etaHours,
          defendedBaseId: defendedBase?.id || null,
          defendedBaseName: defendedBase?.name || null,
          delayHours,
          distanceNm: wt.box ? 60 : Math.max(10, Math.round(dist / 20) * 20),
          headingText: threat.headingText
        });
        if (nowHour == null || delayHours <= 0) {
          if (nowHour != null) stampWatchAlert(list, report, nowHour, nowHour);
          reports.push(report); return;
        }
        const key = `${fl.id || 'flight'}|${wt.id}|${Math.floor(nowHour / 6)}`;
        if (wt.pendingWatchReports.some((r) => r.key === key)) return;
        wt.pendingWatchReports.push({ key, deliverHour: nowHour + delayHours, report });
      }
    }));
    return reports;
  }

  // 戦略監視哨・哨戒区画による敵艦隊の目視通報（2026-12-29）。
  // 通報は遅延して届き、届いた時点で精度1の推定記録だけを残す
  // （艦名・正確な隻数は出さない）。消費者キーは陣営単位で1回だけ配信する。
  function checkWatchFleetDetections(fleets, baseList = null, sensors = null, phase = 'day', eraYear = null, hourTurn = null) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const reports = [];
    const nowHour = Number.isFinite(hourTurn) ? hourTurn : null;
    const sensorList = (Array.isArray(sensors) ? sensors : []).filter((wt) => wt
      && Number.isFinite(wt.lat) && Number.isFinite(wt.lon)
      && logi.isPlayableFaction?.(wt.owner));
    sensorList.forEach((wt) => {
      if (!Array.isArray(wt.pendingFleetReports)) wt.pendingFleetReports = [];
      pruneInPlace(wt.pendingFleetReports, (r) => r && typeof r === 'object'
        && Number.isFinite(r.deliverHour)
        && (nowHour == null || (r.deliverHour > nowHour - 72 && r.deliverHour <= nowHour + 72))
        && typeof r.fleetId === 'string' && r.fleetId.length <= 80
        && typeof r.key === 'string' && r.key.length <= 100
        // 探知時点固定の推定記録が無い通報（旧セーブ・改竄）は破棄する
        && Number.isFinite(r.estLat) && Math.abs(r.estLat) <= 90
        && Number.isFinite(r.estLon) && Math.abs(r.estLon) <= 180
        && Number.isFinite(r.seenHour));
      if (wt.pendingFleetReports.length > 24) {
        wt.pendingFleetReports.splice(0, wt.pendingFleetReports.length - 24);
      }
      if (nowHour == null) return;
      wt.pendingFleetReports.forEach((r) => {
        if (r.deliverHour > nowHour || r.delivered) return;
        r.delivered = true;
        // 配信予定を大きく過ぎた通報は破棄（戦術凍結・非稼働明けの蘇生防止）
        if (nowHour - r.deliverHour > 6) return;
        const fleet = (fleets || []).find((f) => f.id === r.fleetId
          && (f.ships || []).some((sh) => !sh.sunk));
        if (!fleet || !logi.isEnemyFaction?.(wt.owner, fleet.owner)) return;
        // 探知時点に固定した推定記録を登録する（配信時点の真の現在位置・
        // 編成を登録しない。監査2026-12-29の重大欠陥）
        const sighting = registerFleetSighting(wt.owner, fleet,
          cleanWatchText(wt.name, 40) || '監視哨', 40, 60, 'base', r.seenHour, phase,
          false, false, false, null, 1, { eraYear, fixedSighting: {
            lat: r.estLat, lon: r.estLon, sizeBand: r.estSizeBand,
            count: r.estCount } });
        reports.push({ reporterOwner: wt.owner,
          watchtowerName: cleanWatchText(wt.name, 40) || '監視哨',
          estSizeBand: sighting.estimate?.sizeBand || '不明',
          headingText: sighting.estimate?.headingText || '針路不明',
          delayHours: Math.max(0, Math.min(48, Number(r.delayHours) || 0)) });
      });
      pruneInPlace(wt.pendingFleetReports, (r) => r.deliverHour > nowHour - 72);
    });
    if (nowHour == null) return reports;
    const mul = phase === 'night' ? 0.35 : phase === 'twilight' ? 0.70 : 1.0;
    (fleets || []).filter((f) => !f.dockedBaseId
      && (f.ships || []).some((sh) => !sh.sunk)
      && !(f.type === 'SS' && f.subDepth !== 'surface')).forEach((fleet) => {
      sensorList.forEach((wt) => {
        if (wt.active === false) return;
        if (!logi.isEnemyFaction?.(wt.owner, fleet.owner)) return;
        const prevLat = Number.isFinite(fleet.prevLat) ? fleet.prevLat : fleet.lat;
        const prevLon = Number.isFinite(fleet.prevLon) ? fleet.prevLon : fleet.lon;
        const inRange = wt.box
          ? segmentCrossesBox(wt.box, prevLat, prevLon, fleet.lat, fleet.lon, 0.25)
          : logi.calcPointToSegmentNm(wt.lat, wt.lon, prevLat, prevLon, fleet.lat, fleet.lon)
            <= Math.max(18, (wt.sensorNmOverride || 36) * mul);
        if (!inRange) return;
        // 艦隊移動はターン単位のため引きも戦略ターン単位（区画滞在中の
        // 12時間ごと引き直しで累積確実化しない）
        const bucket = Math.floor(nowHour / 72);
        const key = `${fleet.id}|${wt.id}|${bucket}`;
        if (wt.pendingFleetReports.some((r) => r.key === key)) return;
        const alive = (fleet.ships || []).filter((sh) => !sh.sunk).length;
        const sizeMul = alive >= 12 ? 1 : alive >= 5 ? 0.85 : alive >= 2 ? 0.65 : 0.45;
        const wxMul = global.SolomonWeather?.getWeatherAt?.(wt.lat, wt.lon)?.reconMul ?? 1;
        const baseChance = Number.isFinite(wt.fleetDetectionChance)
          ? wt.fleetDetectionChance : (phase === 'night' ? 0.18 : phase === 'twilight' ? 0.45 : 0.75);
        // 区画率は天候込みで渡されるため天候を二重に掛けない
        const chance = Math.max(0, Math.min(0.95, baseChance * sizeMul
          * (wt.box ? 1 : Math.max(0.2, Math.min(1, wxMul)))
          * Math.max(0.2, Math.min(1, Number(wt.fleetChanceMul) || 1))));
        const draw = logi.intelEstimateDraw
          ? logi.intelEstimateDraw(fleet.id || 'fleet', wt.owner, bucket, `watchFleet:${wt.id}`) : 0;
        if (draw >= chance) return;
        let relayNm = Infinity;
        list.forEach((b) => {
          if (!(b.owner === wt.owner || logi.isAlliedFaction?.(b.owner, wt.owner))) return;
          if ((['airfield', 'seaplane'].includes(b.airType) && (b.airbaseLv || 0) >= 1)
            || (b.portLv || 0) >= 2) {
            relayNm = Math.min(relayNm, logi.calcNauticalMiles(wt.lat, wt.lon, b.lat, b.lon));
          }
        });
        const intelApi = global.SolomonIntelligence;
        let delayHours = intelApi?.watchReportDelayHours
          ? intelApi.watchReportDelayHours(wt.owner, eraYear, wt.airbaseLv || 1, relayNm) : 3;
        if (Number.isFinite(wt.delayExtraHours)) {
          delayHours = Math.round((delayHours + Math.max(0, Math.min(24, wt.delayExtraHours))) * 4) / 4;
        }
        // 探知時点の推定記録を固定する（位置は決定的誤差込みの推定位置、
        // 規模帯は誤差込み推定から。真の現在位置・編成は保持しない。
        // 真値漏れ是正第1段階2027-01-01）
        const est = generateEstimatedReport(fleet, 1,
          { observer: wt.owner, turn: Math.floor(nowHour / 72), eraYear });
        const posOffset = logi.estimateFleetPositionOffset
          ? logi.estimateFleetPositionOffset(fleet.id || 'fleet', wt.owner,
            Math.floor(nowHour / 72), 1, { eraYear })
          : { bearingDeg: 0, distNm: 20 };
        const [estLat, estLon] = logi.applyFleetPositionOffset
          ? logi.applyFleetPositionOffset(fleet.lat, fleet.lon, posOffset)
          : [Math.round(fleet.lat), Math.round(fleet.lon)];
        wt.pendingFleetReports.push({ key, fleetId: fleet.id,
          deliverHour: nowHour + delayHours, delayHours, delivered: false,
          seenHour: nowHour, estLat, estLon, estSizeBand: est.sizeBand,
          estCount: est.count });
      });
    });
    return reports;
  }

  function calcDetectionChance(distNm, maxRangeNm, srcType, phase, reconPower = 12, isRadar = false) {
    if (isRadar) return 0.98;
    const ratio = distNm / Math.max(1, maxRangeNm);
    if (ratio <= 0.45) return 0.96;
    let p = Math.max(0.32, 1.0 - ratio * 0.62) * (srcType === 'flight' ? Math.max(0.68, Math.min(1.25, 0.74 + reconPower / 32)) : srcType === 'base' ? 0.90 : 1.0);
    if (phase !== 'day') p *= phase === 'night' ? 0.82 : 0.90;
    return Math.max(0.25, Math.min(0.98, p));
  }

  function computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly = false) {
    if (isRadarOnly) return 1;
    if (phase === 'night') return distNm <= 10 ? 2 : 1;
    const r = distNm / Math.max(1, maxRangeNm);
    const [t3, t2] = sourceType === 'flight' ? [0.48, 0.82] : [0.45, 0.80];
    return r <= t3 ? 3 : r <= t2 ? 2 : 1;
  }

  const getDetailLevelLabel = (lv) => lv >= 3
    ? '精密識別（艦名判別・隻数は概数）'
    : lv === 2
      ? '艦種・規模概算（誤認の可能性あり）'
      : '艦影/電探/聴音反応（規模帯のみ）';

  // 敵艦隊表示A案＋艦種誤認（2026-12-26）＋接触位置の推定化
  // （真値漏れ是正第1段階2027-01-01）: 接触判定（発見可否・精度）の幾何は
  // 真値のまま、記録・表示・AI追尾の位置と艦種・隻数・針路・速力は
  // 索敵精度×年代×偵察ドクトリンで推定化する。
  // 誤差・誤認の引きは拠点推定と同じ決定的ハッシュ（intelEstimateDraw/Noise）で、
  // 表示やセーブ/ロードで揺れず、再偵察（新規発見・精度変化）で引き直す。
  // ゲーム乱数列は消費しない。AIが読む推定値にも同じ結果を入れる。
  const FLEET_SIZE_BANDS = [
    { max: 3, label: '小', mid: 2 }, { max: 12, label: '中', mid: 7 },
    { max: 19, label: '大', mid: 15 }, { max: Infinity, label: '特大', mid: 24 }
  ];
  const fleetSizeBand = (count) => FLEET_SIZE_BANDS.find((b) => (Number(count) || 0) <= b.max)
    || FLEET_SIZE_BANDS[FLEET_SIZE_BANDS.length - 1];
  // 艦種区分のはしご（一段階の誤認用）。潜水艦は区分外（精度1で潜水艦と
  // 分からない現行仕様を壊さず、精度2以上でも潜水艦は潜水艦として読む）。
  const FLEET_ROLE_CATEGORY = {
    CV: 'CV', CVL: 'CV', CVE: 'CV', BB: 'BB', CA: 'CA', CL: 'CA', AMC: 'CA', CS: 'CA',
    DD: 'DD', DE: 'DD', PB: 'DD', SS: 'SS'
  };
  const fleetRoleCategory = (role) => FLEET_ROLE_CATEGORY[role] || 'AUX';
  const FLEET_CATEGORY_LABEL = { CV: '空母', BB: '戦艦', CA: '巡洋艦', DD: '駆逐艦', AUX: '補助艦', SS: '潜水艦' };
  const FLEET_CATEGORY_RANK = { CV: 5, BB: 4, CA: 3, DD: 2, AUX: 1, SS: 0 };
  const FLEET_MISID_LADDER = ['AUX', 'DD', 'CA', 'BB', 'CV'];
  // 誤認で移す先の代表艦種（内訳表示・AIの文字列判定と整合させる）
  const FLEET_CATEGORY_ROLE = { CV: 'CV', BB: 'BB', CA: 'CL', DD: 'DD', AUX: 'TP', SS: 'SS' };
  // 年代アンカー間の線形補間（1935/1941/1944で仕様値、範囲外は端で固定）
  const eraRate = (eraYear, anchors) => {
    const y = Number.isFinite(eraYear) ? eraYear : 1942;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i][0]) {
        const [y0, v0] = anchors[i - 1], [y1, v1] = anchors[i];
        return v0 + (v1 - v0) * (y - y0) / (y1 - y0);
      }
    }
    return anchors[anchors.length - 1][1];
  };
  const fleetMisidRate = (eraYear, lv) => lv >= 3
    ? eraRate(eraYear, [[1935, 0.12], [1941, 0.07], [1944, 0.03]])
    : eraRate(eraYear, [[1935, 0.35], [1941, 0.25], [1944, 0.15]]);
  const fleetAuxCvFalseRate = (eraYear) =>
    eraRate(eraYear, [[1935, 0.12], [1941, 0.08], [1944, 0.04]]);

  function generateEstimatedReport(targetFleet, detailLevel, opts = {}) {
    const sum = global.SolomonShips?.summarizeFleetShips(targetFleet);
    const roleDefs = global.SolomonShips?.SHIP_ROLE_DEFS || {};
    const lv = Math.max(1, Math.min(3, Math.floor(Number(detailLevel)) || 1));
    if (!sum || !sum.count) {
      return { count: 0, roles: '不明', note: '', roleCounts: {}, sizeBand: '小',
        sizeBandLabel: '規模：小', topCategory: null, topLabel: '', misidentified: false,
        closeVisual: false };
    }
    const logi0 = getLogi();
    const observer0 = opts.observer || 'JP';
    const turn0 = Math.max(0, Math.floor(Number(opts.turn)) || 0);
    const eraYear0 = Number.isFinite(opts.eraYear) ? opts.eraYear : 1942;
    const fleetKey0 = targetFleet.id || targetFleet.short || targetFleet.name || 'fleet';
    // 規模帯は真値でなく誤差込み推定隻数から決める（真値帯漏れ防止。
    // 監査2026-12-26）。近接目視だけ真の帯を出す。
    const bandNoise = logi0.intelEstimateNoise
      ? logi0.intelEstimateNoise(fleetKey0, observer0, turn0, 'fleet:count') : 0;
    const bandErr = logi0.estimateErrorModel ? logi0.estimateErrorModel({
      eraYear: eraYear0, detailLevel: lv >= 3 ? 2 : 1, observer: observer0,
      reconDoctrine: opts.reconDoctrine, sigintBonus: opts.sigintBonus
    }) : { mul: 1 };
    // 艦隊intel隻数への過大寄せは不採用（2027-01-01実測）: 振幅2割・1割
    // いずれもソロモン両軍AI20ラン中央値が-51.3pt→-86.5ptへ悪化したため
    // 外した。誤認の上方向7:3という既存の過大寄せは維持する。
    const estCountForBand = Math.max(1, Math.round(sum.count
      * (1 + bandNoise * (lv >= 3 ? 0.38 : 0.55) * bandErr.mul)));
    const band = fleetSizeBand(opts.closeVisual ? sum.count : estCountForBand);
    const base = { sizeBand: band.label, sizeBandLabel: `規模：${band.label}` };
    // 精度1: 規模帯のみ。艦種・隻数・針路・速力は出さない（潜水艦も分からない）。
    // countは規模帯の代表値だけを残し、正確な隻数は記録しない。
    if (lv <= 1 && !opts.closeVisual) {
      return { ...base, count: band.mid, roles: `艦影のみ（${base.sizeBandLabel}）`,
        note: '遠距離の艦影／電探／聴音反応のため艦種・隻数・針路・速力は不明',
        roleCounts: {}, topCategory: null, topLabel: '', misidentified: false, closeVisual: false };
    }
    // 交戦時の近接目視だけ正確な隻数・内訳を出す（触接は推定のまま。
    // 真値漏れ是正第1段階2027-01-01）。誤認も原則なし。
    if (opts.closeVisual) {
      const cats = {};
      Object.entries(sum.roleCounts || {}).forEach(([r, c]) => {
        const cat = fleetRoleCategory(r); cats[cat] = (cats[cat] || 0) + c;
      });
      const top = Object.keys(cats).sort((a, b) => FLEET_CATEGORY_RANK[b] - FLEET_CATEGORY_RANK[a])[0] || null;
      return { ...base, count: sum.count, roles: sum.roleSummary, note: '',
        roleCounts: { ...(sum.roleCounts || {}) }, topCategory: top,
        topLabel: top ? FLEET_CATEGORY_LABEL[top] : '', misidentified: false, closeVisual: true };
    }
    const logi = getLogi();
    const observer = opts.observer || 'JP';
    const turn = Math.max(0, Math.floor(Number(opts.turn)) || 0);
    const eraYear = Number.isFinite(opts.eraYear) ? opts.eraYear : 1942;
    const fleetKey = targetFleet.id || targetFleet.short || targetFleet.name || 'fleet';
    const draw = (kind) => logi.intelEstimateDraw
      ? logi.intelEstimateDraw(fleetKey, observer, turn, `fleet:${kind}`) : 0.5;
    const noise = (kind) => logi.intelEstimateNoise
      ? logi.intelEstimateNoise(fleetKey, observer, turn, `fleet:${kind}`) : 0;
    const errModel = logi.estimateErrorModel ? logi.estimateErrorModel({
      eraYear, detailLevel: lv >= 3 ? 2 : 1, observer,
      reconDoctrine: opts.reconDoctrine, sigintBonus: opts.sigintBonus
    }) : { mul: 1 };
    const stage = Math.max(1, Math.min(4,
      Math.floor(Number(opts.reconDoctrine?.stage)) || 1));
    const doctrineMul = [1, 0.9, 0.8, 0.7][stage - 1];

    const est = { ...(sum.roleCounts || {}) };
    const catCounts = () => {
      const cats = {};
      Object.entries(est).forEach(([r, c]) => {
        if (c > 0) { const cat = fleetRoleCategory(r); cats[cat] = (cats[cat] || 0) + c; }
      });
      return cats;
    };
    // 主力区分: 潜水艦だけの艦隊は誤認対象外。それ以外は最上位区分を主力とする
    // （駆逐艦主体→巡洋艦、巡洋艦主体→戦艦、戦艦→巡洋艦の各パターンに対応）。
    let misidentified = false, misidNote = '';
    const cats0 = catCounts();
    const surfaceCats = Object.keys(cats0).filter((c) => c !== 'SS');
    const hasCv = (cats0.CV || 0) > 0;
    const moveShips = (fromCat, toCat, n) => {
      let left = n;
      const fromRoles = Object.keys(est)
        .filter((r) => fleetRoleCategory(r) === fromCat && est[r] > 0)
        .sort((a, b) => est[b] - est[a]);
      for (const r of fromRoles) {
        if (left <= 0) break;
        const take = Math.min(est[r], left);
        est[r] -= take; left -= take;
        if (est[r] <= 0) delete est[r];
      }
      const moved = n - left;
      if (moved > 0) {
        const toRole = FLEET_CATEGORY_ROLE[toCat];
        est[toRole] = (est[toRole] || 0) + moved;
      }
      return moved;
    };
    // 補助艦→空母誤報（珊瑚海型）: 精度2・空母不在時のみ別枠で引く
    if (lv === 2 && !hasCv && (cats0.AUX || 0) > 0
      && draw('auxCv') < fleetAuxCvFalseRate(eraYear) * doctrineMul) {
      if (moveShips('AUX', 'CV', 1) > 0) {
        misidentified = true;
        misidNote = '大型補助艦の艦影を空母と誤認している可能性あり';
      }
    }
    if (!misidentified && surfaceCats.length) {
      const mainCat = surfaceCats
        .sort((a, b) => FLEET_CATEGORY_RANK[b] - FLEET_CATEGORY_RANK[a])[0];
      if (draw('misid') < fleetMisidRate(eraYear, lv) * doctrineMul) {
        const idx = FLEET_MISID_LADDER.indexOf(mainCat);
        // 一段階上：下 ≒ 7：3（過大寄せ）。はしごの端（空母・補助艦）では
        // 行ける方向へ寄せ、誤認率そのものは年代×精度の表どおりに保つ
        const up = idx >= FLEET_MISID_LADDER.length - 1 ? false
          : idx <= 0 ? true : draw('misidDir') < 0.7;
        const toIdx = up ? idx + 1 : idx - 1;
        if (toIdx >= 0 && toIdx < FLEET_MISID_LADDER.length) {
          const toCat = FLEET_MISID_LADDER[toIdx];
          const mainCount = cats0[mainCat] || 0;
          // 上方向は一部だけ移して「含む可能性」、下方向は主力区分を全部移して
          // 「主体」が入れ替わる形にする（戦艦→巡洋艦主体の逆向き誤認）
          const n = up ? Math.max(1, Math.round(mainCount / 3)) : mainCount;
          if (moveShips(mainCat, toCat, n) > 0) {
            misidentified = true;
            misidNote = '艦影の読み違いで艦種を誤認している可能性あり';
          }
        }
      }
    }
    // 隻数概数: 帯化前の真値へ三角分布ノイズを掛ける。精度3・1935年で
    // 真値12隻→約8〜16隻、1944年→約10〜14隻に寄る振幅（errModel.mul連動）。
    const countRate = (lv >= 3 ? 0.38 : 0.55) * errModel.mul;
    const estCount = Math.max(1, Math.round(sum.count * (1 + noise('count') * countRate)));
    // 内訳は推定合計へ比例配分し、合計と整合させる（内訳だけ真値が残らない）。
    // 存在する艦種は推定合計が許す限り1隻以上残す。
    const rolesPresent = Object.keys(est).filter((r) => est[r] > 0);
    const scaled = {};
    if (rolesPresent.length) {
      const raw = rolesPresent.map((r) => [r, est[r] * estCount / sum.count]);
      raw.forEach(([r, v]) => { scaled[r] = Math.floor(v); });
      let rest = estCount - Object.values(scaled).reduce((a, b) => a + b, 0);
      raw.sort((a, b) => (b[1] % 1) - (a[1] % 1)).forEach(([r]) => {
        if (rest > 0) { scaled[r] += 1; rest -= 1; }
      });
      if (estCount >= rolesPresent.length) {
        rolesPresent.forEach((r) => {
          if (scaled[r] > 0) return;
          const donor = rolesPresent.filter((x) => scaled[x] > 1)
            .sort((a, b) => scaled[b] - scaled[a])[0];
          if (donor) { scaled[donor] -= 1; scaled[r] = 1; }
        });
      }
      // 最上位区分（空母誤報含む）は推定合計が小さくても消さない
      const topRole = rolesPresent.slice()
        .sort((a, b) => FLEET_CATEGORY_RANK[fleetRoleCategory(b)]
          - FLEET_CATEGORY_RANK[fleetRoleCategory(a)])[0];
      if (topRole && scaled[topRole] <= 0) {
        const donor = rolesPresent.filter((x) => x !== topRole && scaled[x] > 0)
          .sort((a, b) => scaled[b] - scaled[a])[0];
        if (donor) { scaled[donor] -= 1; scaled[topRole] = 1; }
      }
      Object.keys(scaled).forEach((r) => { if (scaled[r] <= 0) delete scaled[r]; });
    }
    const cats = {};
    Object.entries(scaled).forEach(([r, c]) => {
      const cat = fleetRoleCategory(r); cats[cat] = (cats[cat] || 0) + c;
    });
    const top = Object.keys(cats).sort((a, b) => FLEET_CATEGORY_RANK[b] - FLEET_CATEGORY_RANK[a])[0] || null;
    const roleOrder = ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'AMC', 'CS', 'DD', 'DE', 'PB',
      'AO', 'TP', 'APD', 'AS', 'AR', 'AV', 'AF', 'LSV', 'SS'];
    const rolesText = Object.entries(scaled)
      .sort((a, b) => roleOrder.indexOf(a[0]) - roleOrder.indexOf(b[0]))
      .map(([r, c]) => `${roleDefs[r]?.short || r}${c}`).join('・');
    const note = targetFleet.type === 'SS'
      ? '水中聴音・潜望鏡視認による推定（隻数に誤差あり）'
      : (misidNote || '隻数・艦種は概算で、誤差を含む可能性あり');
    const estBand = fleetSizeBand(estCount);
    return { sizeBand: estBand.label, sizeBandLabel: `規模：${estBand.label}`,
      count: estCount, roles: rolesText, note, roleCounts: scaled,
      topCategory: top, topLabel: top ? FLEET_CATEGORY_LABEL[top] : '',
      misidentified, closeVisual: false };
  }

  // 針路・速力の推定化（2026-12-26）: 精度1は不明、精度2・3は8方位＋速力帯。
  // 8方位は隣の方位へずれる場合がある（年代・精度連動、決定的ハッシュ）。
  // 交戦時の近接目視だけ正確な針路・速力を返す（触接は8方位・速力帯）。
  // estSpeedKtは帯の代表値で真値を残さない。
  const FLEET_SPEED_BANDS = [
    { max: 14, label: '低速', mid: 10 }, { max: 22, label: '巡航', mid: 18 },
    { max: Infinity, label: '高速', mid: 26 }
  ];
  const fleetSpeedBand = (kt) => FLEET_SPEED_BANDS.find((b) => (Number(kt) || 0) <= b.max)
    || FLEET_SPEED_BANDS[FLEET_SPEED_BANDS.length - 1];
  function estimateFleetCourse(targetFleet, detailLevel, trueHeadingDeg, trueSpeedKt, opts = {}) {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(detailLevel)) || 1));
    const compass = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
    if (opts.closeVisual) {
      const band = fleetSpeedBand(trueSpeedKt);
      return {
        headingDeg: typeof trueHeadingDeg === 'number' ? trueHeadingDeg : null,
        headingText: typeof trueHeadingDeg === 'number'
          ? `${compass[Math.round((((trueHeadingDeg % 360) + 360) % 360) / 45) % 8]}進` : '停泊/針路不明',
        estSpeedKt: Number.isFinite(trueSpeedKt) ? trueSpeedKt : null,
        speedBandLabel: band.label
      };
    }
    if (lv <= 1) return { headingDeg: null, headingText: '針路不明', estSpeedKt: null, speedBandLabel: '' };
    const logi = getLogi();
    const observer = opts.observer || 'JP';
    const turn = Math.max(0, Math.floor(Number(opts.turn)) || 0);
    const eraYear = Number.isFinite(opts.eraYear) ? opts.eraYear : 1942;
    const fleetKey = targetFleet?.id || targetFleet?.short || 'fleet';
    const draw = logi.intelEstimateDraw
      ? logi.intelEstimateDraw(fleetKey, observer, turn, 'fleet:heading') : 0.5;
    const errP = (lv >= 3 ? 0.10 : 0.25)
      * eraRate(eraYear, [[1935, 1], [1941, 0.8], [1944, 0.55]]);
    let headingDeg = null, headingText = '停泊/針路不明';
    if (typeof trueHeadingDeg === 'number' && Number.isFinite(trueHeadingDeg)) {
      let sector = Math.round((((trueHeadingDeg % 360) + 360) % 360) / 45) % 8;
      if (draw < errP / 2) sector = (sector + 7) % 8;
      else if (draw > 1 - errP / 2) sector = (sector + 1) % 8;
      headingDeg = sector * 45;
      headingText = `${compass[sector]}進（推定）`;
    }
    const band = fleetSpeedBand(trueSpeedKt);
    return { headingDeg, headingText, estSpeedKt: band.mid, speedBandLabel: band.label };
  }

  // 鮮度表示の区分（拠点推定と統一）: 0=今ターン、1〜2=薄く併記、
  // 3〜5=規模帯へ落としてさらに薄く、5超=失効。
  const fleetIntelFreshnessTier = (ageTurns) => {
    const age = Number(ageTurns);
    if (!Number.isFinite(age) || age > 5) return 'expired';
    if (age <= 0) return 'current';
    if (age <= 2) return 'recent';
    return 'stale';
  };

  // 推定艦級の選択（真値漏れ是正第3段階2027-01-01）: 精度3索敵では
  // 推定艦種（誤認込み）ごとに、その艦種・相手国の代表艦級を決定的に
  // 1つ選んで推定記録する。真の艦級は読まないため、誤認時は誤った
  // 艦級が図鑑へ残る。年代に合わない艦級（掲載年が未来）は除く。
  function estimatedCatalogClassKeys(targetFleet, roleCounts, observer, turn, eraYear) {
    const classes = global.SolomonShips?.SHIP_CLASSES || {};
    const logi = getLogi();
    const owner = targetFleet?.owner;
    const year = Number.isFinite(eraYear) ? eraYear : 1942;
    const keys = [];
    Object.keys(roleCounts || {}).filter((r) => (roleCounts[r] || 0) > 0)
      .slice(0, 6).forEach((role) => {
        const cands = Object.entries(classes)
          .filter(([, cls]) => cls && cls.role === role
            && (cls.owner === owner
              || (logi.getTreeBaseSide
                && logi.getTreeBaseSide(cls.owner) === logi.getTreeBaseSide(owner)))
            && (cls.catalogYear || cls.build?.minYear || 1935) <= year)
          .map(([k]) => k).sort();
        if (!cands.length) return;
        const draw = logi.intelEstimateDraw
          ? logi.intelEstimateDraw(targetFleet.id || targetFleet.short || 'fleet',
              observer, Math.max(0, Math.floor(Number(turn)) || 0),
              `catalogEst:${role}`) : 0;
        keys.push(cands[Math.min(cands.length - 1,
          Math.floor(draw * cands.length))]);
      });
    return keys;
  }

  function registerFleetSighting(observer, targetFleet, spotterName, distNm, maxRangeNm, sourceType, turn, phase, isRadarOnly = false, isSilent = false, isShadowing = false, intelCatalog = null, lvOverride = null, opts = {}) {
    const logi = getLogi();
    logi.ensureFleetIntel?.(targetFleet);
    const intel = targetFleet.intel[observer], wasVis = intel.visible, prevLv = intel.detailLevel;
    // 針路の材料はウェイポイント方位（推定化で8方位へ落とす）か、
    // 前回の推定位置からの移動方向だけを使う（真位置との差分で
    // 正確な針路を逆算させない。真値漏れ是正第1段階2027-01-01）。
    let headingDeg = intel.headingDeg;
    if (targetFleet.waypoints?.length) {
      headingDeg = logi.calcBearingDeg(targetFleet.lat, targetFleet.lon, targetFleet.waypoints[0][0], targetFleet.waypoints[0][1]);
    }

    // 精度1の通報（監視哨等）で既存の高精度接触を格下げ・上書きしない
    if (lvOverride === 1 && intel.visible && prevLv > 1 && !opts.closeVisual) {
      return { isNewDiscovery: false, isUpgraded: false, detailLevel: prevLv,
        isRadarOnly, isSilentSpotter: isSilent,
        estimate: { count: intel.estimatedCount, roles: intel.estimatedRoles,
          sizeBand: intel.estimatedSizeBand, topLabel: intel.estimatedTopLabel,
          headingText: intel.headingText, speedBand: intel.estSpeedBand,
          closeVisual: Boolean(intel.closeVisual) } };
    }
    let newLv = isShadowing ? 3 : (Number.isFinite(lvOverride) ? lvOverride : computeDetailLevel(distNm, maxRangeNm, sourceType, phase, isRadarOnly));
    // 近接目視（戦闘・対潜攻撃等）は距離比の精度が低くても精密識別として扱う
    // （精度1のまま正確値を出す／出さないの不整合を作らない。監査2026-12-26）
    if (opts.closeVisual && !isRadarOnly) newLv = 3;
    if (isRadarOnly) newLv = Math.min(newLv, 1);
    if (isSilent && newLv > 2) newLv = 2;
    const finalLv = Math.max(1, Math.min(3, newLv));

    // 交戦時の近接目視だけ正確値、触接を含むそれ以外は決定的推定
    // （2026-12-26＋真値漏れ是正第1段階2027-01-01で触接を推定化）。
    // 推定は新規発見・精度変化・近接目視の出入りで引き直し、継続接触中は
    // 同じ推定を保持する（表示のたびに揺れない）。
    const closeVisual = Boolean(opts.closeVisual && !isRadarOnly);
    // 推定の引きは戦略ターン単位に束ねる。戦略の時間刻み（hourTurn=ターン×72+時）
    // のまま引くと、同一ターン内の接触喪失・再発見や昼夜の精度往復で独立な推定を
    // 何度も引けて平均化で真値へ寄せられる（監査2026-12-26）。
    const estTurn = global.SolomonConstants.strategicTurnFromHourTurn(turn);
    const estOpts = {
      observer, turn: estTurn, eraYear: opts.eraYear, reconDoctrine: opts.reconDoctrine,
      sigintBonus: opts.sigintBonus, closeVisual
    };
    if (opts.fixedSighting && finalLv <= 1) {
      // 探知時点固定の推定（監視哨通報）。配信時点の編成から再生成しない
      intel.estimatedCount = Math.max(1, Math.min(999,
        Math.floor(Number(opts.fixedSighting.count)) || 1));
      intel.estimatedRoles = '艦影のみ';
      intel.misidentifiedNote = '';
      intel.estimatedSizeBand = typeof opts.fixedSighting.sizeBand === 'string'
        ? opts.fixedSighting.sizeBand.slice(0, 8) : '不明';
      intel.estimatedTopCategory = null;
      intel.estimatedTopLabel = '';
      intel.closeVisual = false;
    } else if (!wasVis || finalLv !== prevLv || intel.estimatedCount === 0
      || closeVisual !== Boolean(intel.closeVisual)) {
      const est = generateEstimatedReport(targetFleet, finalLv, estOpts);
      intel.estimatedCount = est.count;
      intel.estimatedRoles = est.roles;
      intel.misidentifiedNote = est.note;
      intel.estimatedSizeBand = est.sizeBand;
      intel.estimatedTopCategory = est.topCategory;
      intel.estimatedTopLabel = est.topLabel;
      intel.closeVisual = est.closeVisual;
    }
    // 接触位置は決定的誤差込みの推定位置だけを記録する（真座標を残さない。
    // 継続接触中は誤差ベクトルを保持し、新規発見・精度変化で引き直す）。
    let posOffset = null, estLat, estLon;
    if (opts.fixedSighting) {
      estLat = opts.fixedSighting.lat; estLon = opts.fixedSighting.lon;
    } else {
      if (wasVis && finalLv === prevLv && intel.posEstimated
        && Number.isFinite(intel.posErrBearingDeg)
        && Number.isFinite(intel.posErrNm)) {
        posOffset = { bearingDeg: intel.posErrBearingDeg, distNm: intel.posErrNm };
      } else if (logi.estimateFleetPositionOffset) {
        posOffset = logi.estimateFleetPositionOffset(
          targetFleet.id || targetFleet.short || 'fleet', observer, estTurn,
          finalLv, estOpts);
      }
      [estLat, estLon] = posOffset && logi.applyFleetPositionOffset
        ? logi.applyFleetPositionOffset(targetFleet.lat, targetFleet.lon, posOffset)
        : [targetFleet.lat, targetFleet.lon];
    }
    if (!targetFleet.waypoints?.length && intel.everSpotted
      && typeof intel.lastLat === 'number'
      && logi.calcNauticalMiles(intel.lastLat, intel.lastLon, estLat, estLon) > 1.5) {
      headingDeg = logi.calcBearingDeg(intel.lastLat, intel.lastLon, estLat, estLon);
    }
    const course = opts.fixedSighting
      ? { headingDeg: null, headingText: '針路不明', estSpeedKt: null, speedBandLabel: '不明' }
      : estimateFleetCourse(targetFleet, finalLv, headingDeg,
        logi.getFleetMovementSpec?.(targetFleet)?.speedKt || 18, estOpts);
    const sightData = {
      visible: true, everSpotted: true,
      lastLat: estLat, lastLon: estLon,
      posEstimated: true,
      posErrBearingDeg: posOffset ? posOffset.bearingDeg : null,
      posErrNm: posOffset ? posOffset.distNm : null,
      lastTurn: turn, lastDateText: turn <= global.SolomonConstants.TACTICAL_MAX_TURN ? (logi.getTurnInfo?.(turn)?.dateText || '') : '',
      headingDeg: course.headingDeg, headingText: course.headingText,
      estSpeedKt: course.estSpeedKt, estSpeedBand: course.speedBandLabel,
      detailLevel: finalLv, spotterName
    };
    Object.assign(intel, sightData);
    targetFleet.knownBy[observer] = true;
    (logi.getAlliedOwners?.(observer) || []).forEach((ally) => {
      if (targetFleet.intel[ally]) Object.assign(targetFleet.intel[ally], sightData, {
        estimatedCount: intel.estimatedCount, estimatedRoles: intel.estimatedRoles,
        misidentifiedNote: intel.misidentifiedNote,
        estimatedSizeBand: intel.estimatedSizeBand,
        estimatedTopCategory: intel.estimatedTopCategory,
        estimatedTopLabel: intel.estimatedTopLabel, closeVisual: intel.closeVisual
      });
      targetFleet.knownBy[ally] = true;
    });
    // 艦級図鑑への記録（真値漏れ是正第3段階2027-01-01）:
    // 真艦級Lv2は交戦時の近接目視だけ。通常の精度3索敵は推定艦種
    // （誤認込み）から選んだ推定艦級をLv1記録するに留め、真の艦級を
    // 記録しない。触接・電探のみでは記録しない。
    if (intelCatalog && !isRadarOnly && !isShadowing && finalLv >= 3) {
      if (closeVisual) {
        (targetFleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) =>
          logi.recordCatalogIntel?.(intelCatalog, observer, 'ships', sh.classKey, 2, `${spotterName}による交戦時の近接目視で艦型・兵装配置を確認`)
        );
      } else {
        const est = generateEstimatedReport(targetFleet, finalLv, estOpts);
        estimatedCatalogClassKeys(targetFleet, est.roleCounts, observer,
          estTurn, opts.eraYear).forEach((key) =>
          logi.recordCatalogIntel?.(intelCatalog, observer, 'ships', key, 1,
            `${spotterName}による索敵の推定艦級（誤認の可能性あり。正確な艦級は交戦時の近接目視で確認）`));
      }
    }
    return { isNewDiscovery: !wasVis, isUpgraded: wasVis && finalLv > prevLv, detailLevel: finalLv, isRadarOnly, isSilentSpotter: isSilent,
      estimate: { count: intel.estimatedCount, roles: intel.estimatedRoles,
        sizeBand: intel.estimatedSizeBand, topLabel: intel.estimatedTopLabel,
        headingText: intel.headingText, speedBand: intel.estSpeedBand,
        closeVisual: Boolean(intel.closeVisual) } };
  }

  function evaluateSigintInterceptions(fleets, baseList = null, playerSide = 'JP', factions = null, opts = {}) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const reports = [];
    const intelBases = list.filter((b) => (b.owner === playerSide || logi.isAlliedFaction?.(b.owner, playerSide)) && ((b.facilities?.radar?.lv || 0) >= 1 || (b.facilities?.df?.lv || 0) >= 1));
    if (!intelBases.length) return reports;

    const sigintProb = Math.min(0.88, 0.55 + (factions?.[playerSide]?.techBonuses?.sigintBonus || 0));
    (fleets || []).filter((f) => logi.isEnemyFaction?.(f.owner, playerSide) && f.radioSilence === false && !f.intel?.[playerSide]?.visible).forEach((ef) => {
      const antiSigint = factions?.[ef.owner]?.techBonuses?.antiSigintBonus || 0;
      const effProb = Math.max(0.15, sigintProb - antiSigint * 0.5);
      // 抽選は最寄り2局までに集約する（拠点数で複利して確実化しない。
      // 1局は方位線のみ、2局交差で概略海域。全体上限0.8）
      const hitBases = intelBases
        .map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, ef.lat, ef.lon) }))
        .filter((x) => x.d <= 360 + (x.b.airbaseLv || 0) * 80 + (x.b.facilities?.df?.lv || 0) * 160)
        .sort((a, b) => a.d - b.d).slice(0, 2)
        .filter((x) => rngRandom() < Math.min(0.8, effProb + (x.b.facilities?.df?.lv || 0) * 0.07));
      // 表示方位は決定的誤差込みの推定方位だけ（真方位を出さない。
      // 真値漏れ是正第3段階2027-01-01）
      const hits = hitBases.map((x) => {
        const estBrg = logi.sigintBearingEstimate
          ? logi.sigintBearingEstimate({ fleetKey: ef.id || ef.short || 'fleet',
              observer: playerSide, stationKey: x.b.id || x.b.short,
              turn: opts.turn || 0, eraYear: opts.eraYear,
              dfLv: x.b.facilities?.df?.lv || 0,
              sigintBonus: factions?.[playerSide]?.techBonuses?.sigintBonus || 0,
              reconDoctrine: factions?.[playerSide]?.reconDoctrine,
              crossFixed: hitBases.length >= 2,
              trueBearingDeg: logi.calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon),
              trueDistNm: x.d }).bearingDeg
          : logi.calcBearingDeg(x.b.lat, x.b.lon, ef.lat, ef.lon);
        return `${x.b.short}より${logi.bearingToCompass(estBrg)}方位（推定）`;
      });
      if (hits.length) {
        reports.push(`【通信傍受】${hits.join('・')}に${logi.ownerLabel(ef.owner)}艦隊の通信電波を傍受${hits.length >= 2 ? '（交差方位測定により概略海域を特定）' : '（単一局傍受のため距離不明）'}！`);
      }
    });
    return reports;
  }

  function formatReconEventText(ev) {
    const lv = ev.detailLevel || 1, est = ev.estimate || null;
    const name = lv >= 3 ? (ev.targetFleet?.name || ev.targetFleet?.short || '敵艦隊')
      : lv === 2 ? '敵艦隊' : '正体不明の敵反応';
    if (ev.type === 'lost') return `【接触喪失】${lv >= 2 ? name : '正体不明の敵反応'}を見失いました（最終確認位置・${ev.headingText || '針路不明'}）。`;
    const detail = !est ? getDetailLevelLabel(lv)
      : lv <= 1 ? `${getDetailLevelLabel(lv)}・規模：${est.sizeBand || '不明'}。針路・速力不明`
        : lv === 2 ? `${est.topLabel ? `${est.topLabel}含む可能性・` : ''}約${est.count}隻?・${est.headingText || '針路不明'}・速力${est.speedBand || '不明'}と推定`
          : est.closeVisual ? `${est.count}隻を近接目視で確認`
            : `約${est.count}隻?・${est.headingText || '針路不明'}・速力${est.speedBand || '不明'}と推定（隻数は概数）`;
    // 発見距離も正確値で出さない（索敵元の既知位置＋正確距離で推定位置を
    // 絞り込める。決定的誤差＋5nm刻みの概数にする。監査2027-01-01）
    const logi = getLogi();
    const distText = logi.approxDistanceText
      ? logi.approxDistanceText(ev.distanceNm, { observer: ev.observer || 'JP',
          key: ev.targetFleet?.id || ev.targetFleet?.short || 'fleet',
          turn: ev.turn || 1, kind: 'reconDist' })
      : '概数距離';
    if (ev.type === 'upgraded') return `【識別精度向上】${ev.spotterName || '索敵部隊'}が${name}を${distText}で確認（${detail}）。`;
    return `【敵発見】${ev.spotterName || '索敵部隊'}が${name}を${distText}で発見（${detail}）。`;
  }

  function evaluateReconVisibility(fleets, baseList = null, phase = 'day', turn = 1, airFlights = [], intelCatalog = null, factions = null, options = null) {
    const logi = getLogi();
    const list = baseList || logi.bases || [];
    const events = [], airApi = global.SolomonAircraft, shipApi = global.SolomonShips;
    // 同一戦略ターン内の72時間ループでは外交関係が変わらないため、初期化済み艦隊は再初期化しない
    const ensured = options?.sharedCache?.ensuredFleets;
    const fleetList = fleets || [], flightList = airFlights || [];
    for (let i = 0; i < fleetList.length; i++) {
      const f = fleetList[i];
      if (ensured?.has(f) && f.intel && f.knownBy) continue;
      logi.ensureFleetIntel?.(f); ensured?.add(f);
    }

    const activeObservers = new Set();
    for (let i = 0; i < fleetList.length; i++) {
      const ships = fleetList[i].ships || [];
      for (let j = 0; j < ships.length; j++) if (!ships[j].sunk) { activeObservers.add(fleetList[i].owner); break; }
    }
    for (let i = 0; i < list.length; i++) if (logi.isPlayableFaction?.(list[i].owner)) activeObservers.add(list[i].owner);
    if (options?.observers) { const keep = new Set(options.observers); for (const o of activeObservers) if (!keep.has(o)) activeObservers.delete(o); }
    const sensorCache = new Map();
    const fleetSensors = (fl) => { if (!sensorCache.has(fl)) sensorCache.set(fl, logi.getFleetSensors(fl, phase, factions?.[fl.owner])); return sensorCache.get(fl); };
    // 軽量化: 同盟・敵対判定は呼び出し内で不変のため、観測者ごとに「同盟陣営の集合」
    // 「敵対陣営の集合」を事前構築し、判定は集合参照だけにする（文字列キー連結と
    // 拠点×観測者×毎時の再判定を避ける）。判定結果・走査順・乱数消費は従来どおり。
    const owners = new Set(), fleetOwners = new Set();
    for (let i = 0; i < fleetList.length; i++) { owners.add(fleetList[i].owner); fleetOwners.add(fleetList[i].owner); }
    for (let i = 0; i < list.length; i++) owners.add(list[i].owner);
    for (let i = 0; i < flightList.length; i++) owners.add(flightList[i].owner);
    const alliedByObserver = new Map(), enemyByObserver = new Map();
    for (const observer of activeObservers) {
      const allied = new Set(), enemy = new Set();
      for (const owner of owners) if (owner === observer || logi.isAlliedFaction?.(owner, observer)) allied.add(owner);
      for (const owner of fleetOwners) if (logi.isEnemyFaction?.(owner, observer)) enemy.add(owner);
      alliedByObserver.set(observer, allied);
      enemyByObserver.set(observer, enemy);
    }
    // 基地警戒範囲は同盟拠点でだけ必要になるため、初回参照時に計算して保持する。
    // 戦略ターンの72時間ループでは sharedCache 経由で時間帯を跨いで保持する
    // （2026-12-24軽量化）。警戒範囲の入力（飛行場Lv・種別・電探Lv）が
    // 変わった拠点は再計算するため、72時間内の損傷・拡張でも結果は不変。
    const baseGuard = options?.sharedCache?.baseGuard instanceof Map
      ? options.sharedCache.baseGuard : new Map();
    const guardOf = (b) => {
      const airbaseLv = b.airbaseLv || 0, airType = b.airType || null;
      const radarLv = b.facilities?.radar?.lv || 0;
      let entry = baseGuard.get(b);
      if (!entry || entry.airbaseLv !== airbaseLv || entry.airType !== airType || entry.radarLv !== radarLv) {
        entry = { airbaseLv, airType, radarLv, day: undefined, twilight: undefined, night: undefined };
        baseGuard.set(b, entry);
      }
      if (entry[phase] === undefined) entry[phase] = logi.getBaseAutoGuardRange(b, phase);
      return entry[phase];
    };
    const flightSensor = new Map();
    for (let i = 0; i < flightList.length; i++) {
      const af = flightList[i];
      flightSensor.set(af, {
        width: airApi?.getFlightReconWidthNm ? airApi.getFlightReconWidthNm(af, phase) : (phase === 'night' ? 10 : 24),
        power: airApi?.getFlightReconPower?.(af) || 12
      });
    }
    // 距離プリフィルタ: 緯度経度差だけで確実に圏外と言える候補を三角関数なしで弾く
    const beyondRange = (lat1, lon1, lat2, lon2, rangeNm) => {
      const dLatDeg = rangeNm / 59;
      if (Math.abs(lat2 - lat1) > dLatDeg) return true;
      const cosLat = Math.max(0.15, Math.cos(Math.min(89, Math.abs(lat1) + dLatDeg) * Math.PI / 180));
      const dLon = Math.abs(((lon2 - lon1 + 540) % 360) - 180);
      return dLon > rangeNm / (59 * cosLat);
    };

    for (const observer of activeObservers) {
      // センサー・敵艦隊の絞り込みは元の配列順を保つ（判定順＝乱数消費順を変えない）
      const alliedOwners = alliedByObserver.get(observer), enemyOwners = enemyByObserver.get(observer);
      const fBases = [], fFleets = [], fFlights = [], enemyFleets = [];
      for (let i = 0; i < list.length; i++) if (alliedOwners.has(list[i].owner) && guardOf(list[i]) > 0) fBases.push(list[i]);
      for (let i = 0; i < fleetList.length; i++) {
        if (alliedOwners.has(fleetList[i].owner)) fFleets.push(fleetList[i]);
        if (enemyOwners.has(fleetList[i].owner)) enemyFleets.push(fleetList[i]);
      }
      for (let i = 0; i < flightList.length; i++) if ((flightList[i].delayTurns || 0) <= 0 && alliedOwners.has(flightList[i].owner)) fFlights.push(flightList[i]);
      // 観測者単位で不変の値は候補判定のたびに引き直さない
      const rdObs = factions?.[observer]?.reconDoctrine || null;
      // 独伊への情報協力要請（第3段階）: 自軍の発見率だけ小幅に上がる（上限は呼び出し側）
      const allyIntelMul = observer === options?.playerSide ? (options?.allyIntelMul || 1) : 1;

      for (let efi = 0; efi < enemyFleets.length; efi++) {
        const ef = enemyFleets[efi];
        const intel = ef.intel[observer], prevVis = Boolean(intel.visible);
        let best = null;
        const isSubmerged = ef.type === 'SS' && ef.subDepth !== 'surface';
        let subSh = null;
        if (isSubmerged) { const efShips = ef.ships || []; for (let i = 0; i < efShips.length; i++) if (!efShips[i].sunk) { subSh = efShips[i]; break; } }
        const stealthDiv = Math.max(0.85, shipApi?.SHIP_CLASSES[subSh?.classKey]?.stealthBonus || 1.0);
        let shadower = null;
        if (!isSubmerged) for (let i = 0; i < fFlights.length; i++) if (fFlights[i].status === 'shadowing' && fFlights[i].targetFleetId === ef.id) { shadower = fFlights[i]; break; }

        if (shadower) {
          best = { name: shadower.shortName || shadower.name, dist: 0, rangeNm: 32, srcType: 'flight', lv: 3, isRadar: false, isSilent: false, isShadowing: true };
        } else if (isSubmerged) {
          const depthScale = ef.subDepth === 'deep' ? 0.38 : 1.0;
          for (let i = 0; i < fFleets.length; i++) {
            const fl = fFleets[i];
            if (fl.type === 'SS' || (ef.subDepth === 'deep' && (fleetSensors(fl).totalAsw || 0) <= 0)) continue;
            const s = fleetSensors(fl);
            const effSonar = Math.max(ef.subDepth === 'deep' ? 1 : 2, Math.round((s.sonarNm * depthScale) / stealthDiv));
            if (beyondRange(fl.lat, fl.lon, ef.lat, ef.lon, effSonar)) continue;
            const d = logi.calcNauticalMiles(fl.lat, fl.lon, ef.lat, ef.lon);
            if (d <= effSonar && rngRandom() < (prevVis ? 0.85 : 0.65)) {
              const lv = d <= 3 ? 2 : 1;
              if (!best || lv > best.lv || d < best.dist) best = { name: `${fl.short}(聴音)`, dist: d, rangeNm: effSonar, srcType: 'fleet', lv, isRadar: false, isSilent: fl.radioSilence !== false, isShadowing: false };
            }
          }
          if (phase !== 'night' && ef.subDepth === 'periscope') {
            for (let i = 0; i < fFlights.length; i++) {
              const af = fFlights[i];
              if (beyondRange(af.lat, af.lon, ef.lat, ef.lon, 12 + Math.abs(af.lat - (af.prevLat ?? af.lat)) * 60 + Math.abs(((af.lon - (af.prevLon ?? af.lon) + 540) % 360) - 180) * 60)) continue;
              const d = logi.calcPointToSegmentNm(ef.lat, ef.lon, af.prevLat, af.prevLon, af.lat, af.lon);
              if (d <= 12 && rngRandom() < 0.35 / stealthDiv && (!best || 2 > best.lv)) best = { name: af.shortName || af.name, dist: d, rangeNm: 14, srcType: 'flight', lv: 2, isRadar: false, isSilent: false, isShadowing: false };
            }
          }
        } else {
          const subSizeMul = ef.type === 'SS' ? 0.62 : 1.0;
          // 天候は対象艦隊の位置だけで決まるため、最初の目視候補で1回だけ引いて使い回す
          let wxMulCache;
          const consider = (name, lat, lon, visualNm, srcType, rp = 12, surfaceRadarNm = 0, isSilent = false, prevLat = null, prevLon = null) => {
            const effRange = Math.max(Math.round(visualNm * subSizeMul), Math.round(surfaceRadarNm * (ef.type === 'SS' ? 0.72 : 1.0)));
            if (effRange <= 0) return;
            // 飛行隊は線分判定のため、線分長ぶん範囲を広げてから弾く（中点接近の取りこぼし防止）
            const segLenNm = (srcType === 'flight' && typeof prevLat === 'number')
              ? Math.hypot((lat - prevLat) * 60, (((lon - prevLon + 540) % 360) - 180) * 60) : 0;
            if (beyondRange(lat, lon, ef.lat, ef.lon, effRange + segLenNm)) return;
            const d = (srcType === 'flight' && typeof prevLat === 'number') ? logi.calcPointToSegmentNm(ef.lat, ef.lon, prevLat, prevLon, lat, lon) : logi.calcNauticalMiles(lat, lon, ef.lat, ef.lon);
            if (d > effRange) return;
            const isRadar = surfaceRadarNm > 0 && d <= surfaceRadarNm && d > visualNm * subSizeMul;
            const wxMul = isRadar ? 1 : (wxMulCache ??= (global.SolomonWeather?.getWeatherAt?.(ef.lat, ef.lon)?.reconMul ?? 1)); // 悪天候は目視索敵のみ低下（電探は不変）
            const detP = prevVis ? 0.92 : Math.min(0.98, calcDetectionChance(d, effRange, srcType, phase, rp, isRadar) * (rdObs?.detectionMul || 1) * wxMul * allyIntelMul);
            if (rngRandom() > detP) return;
            let lv = computeDetailLevel(d, effRange, srcType, phase, isRadar);
            if (!isRadar && rdObs?.contactDetailBonus) lv = Math.min(3, lv + rdObs.contactDetailBonus);
            if (isSilent && lv > 2) lv = 2;
            if (!best || lv > best.lv || (lv === best.lv && !isSilent && best.isSilent) || (lv === best.lv && d < best.dist)) {
              best = { name, dist: d, rangeNm: effRange, srcType, lv, isRadar, isSilent, isShadowing: false };
            }
          };
          for (let i = 0; i < fBases.length; i++) { const b = fBases[i]; consider(b.short, b.lat, b.lon, guardOf(b), 'base', 14, 0, false); }
          for (let i = 0; i < fFleets.length; i++) { const fl = fFleets[i], s = fleetSensors(fl); consider(fl.short, fl.lat, fl.lon, s.visualNm, 'fleet', 12, s.surfaceRadarNm, fl.radioSilence !== false); }
          for (let i = 0; i < fFlights.length; i++) { const af = fFlights[i], fs = flightSensor.get(af); consider(af.shortName || af.name, af.lat, af.lon, fs.width, 'flight', fs.power, 0, false, af.prevLat, af.prevLon); }
        }

        if (best) {
          const res = registerFleetSighting(observer, ef, best.name, best.dist, best.rangeNm, best.srcType, turn, phase, best.isRadar, best.isSilent, best.isShadowing, intelCatalog, best.lv,
            { eraYear: options?.eraYear, reconDoctrine: rdObs,
              sigintBonus: factions?.[observer]?.techBonuses?.sigintBonus || 0 });
          if (res.isNewDiscovery || res.isUpgraded) {
            const ev = { type: res.isNewDiscovery ? 'discovered' : 'upgraded', observer, targetFleet: ef, spotterName: best.name, distanceNm: Math.round(best.dist), detailLevel: res.detailLevel, isRadar: best.isRadar, isSilentSpotter: best.isSilent, estimate: res.estimate, turn };
            ev.text = formatReconEventText(ev);
            events.push(ev);
          }
        } else {
          if (prevVis) { const ev = { type: 'lost', observer, targetFleet: ef, lastLat: intel.lastLat, lastLon: intel.lastLon, headingText: intel.headingText, detailLevel: intel.detailLevel || 1 }; ev.text = formatReconEventText(ev); events.push(ev); }
          intel.visible = false; ef.knownBy[observer] = false;
        }
      }
    }
    return events;
  }

  function evaluateSurfaceEngagements(fleets, phase = 'day', turn = 1, playerSide = 'JP', factions = null, intelCatalog = null, eraYear = 1942, eraMonth = 8) {
    const logi = getLogi();
    const logs = [], combatMarkers = [], shipApi = global.SolomonShips;
    if (!shipApi?.resolveSurfaceBattle) return { logs, combatMarkers };

    // 交戦ペアは外交状態（isWarPair）で判定する。AXIS/ALLIES二分法では中立陣営（ソ連・仏印等）が除外されていた
    const activeFleets = (fleets || []).filter((f) => !f.dockedBaseId && (f.ships || []).some((sh) => !sh.sunk));
    // マーカー・回避ログも観測者別（敵艦隊名を出さない。第2段階）
    const labelFor = (f, enemy = '敵艦隊') => (f.owner === playerSide || logi.isAlliedFaction(f.owner, playerSide)) ? f.short : enemy;
    const engagedFleetIds = new Set();
    const isNight = phase === 'night';
    const sensorCache = new Map();
    // キャッシュキーは艦隊オブジェクト自体（evaluateReconVisibility と同じ）。
    // id キーだと改竄セーブ等で id が重複した別艦隊が先行艦隊のセンサー
    // （聴音・電探範囲）を共有してしまう
    const sensorsOf = (f) => { if (!sensorCache.has(f)) sensorCache.set(f, logi.getFleetSensors(f, phase, factions?.[f.owner])); return sensorCache.get(f); };

    activeFleets.forEach((jf, ji) => {
      if (!(jf.ships || []).some((sh) => !sh.sunk)) return;
      const sensJ = sensorsOf(jf);
      activeFleets.slice(ji + 1).forEach((uf) => {
        if (engagedFleetIds.has(jf.id) || engagedFleetIds.has(uf.id)) return;
        if (!(jf.ships || []).some((sh) => !sh.sunk) || !(uf.ships || []).some((sh) => !sh.sunk) || (jf.type === 'SS' && uf.type === 'SS') || !logi.areFactionsAtWar(jf.owner, uf.owner, eraYear, eraMonth)) return;
        const dist = logi.calcNauticalMiles(jf.lat, jf.lon, uf.lat, uf.lon);
        const sensU = sensorsOf(uf);
        const involvesPlayer = jf.owner === playerSide || uf.owner === playerSide || logi.isAlliedFaction(jf.owner, playerSide) || logi.isAlliedFaction(uf.owner, playerSide);

        if (jf.type === 'SS' || uf.type === 'SS') {
          const subF = jf.type === 'SS' ? jf : uf, surfF = jf.type === 'SS' ? uf : jf, surfSens = jf.type === 'SS' ? sensU : sensJ;
          const subRange = (subF.subDepth === 'surface' ? 8 : subF.subDepth === 'periscope' ? 6 : 0) * (subF.mission === 'raiding' ? 1.4 : 1);
          const sonarRange = (surfF.aswSweepMode ? Math.max(8, surfSens.sonarNm) : surfSens.sonarNm) * (surfF.mission === 'escort' ? 1.5 : 1);
          const maxContact = Math.max(subRange, sonarRange);
          if (dist > maxContact) return;
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);

          let subAttacked = false;
          if (subRange > 0 && dist <= subRange && (subF.subStrikeCooldown || 0) <= 0 && (subF.ships || []).some((sh) => !sh.sunk && (sh.torpCount || 0) > 0) && shipApi.resolveSubmarineAttack) {
            if (subF.waypoints?.length) { subF.waypoints = []; subF.collisionIsland = null; }
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
            const subLogs = shipApi.resolveSubmarineAttack(subF, surfF, dist, phase, factions, intelCatalog, { playerSide });
            subAttacked = true;
            if (factions?.[subF.owner]) factions[subF.owner].doctrinePoints = (factions[subF.owner].doctrinePoints || 0) + 10;
            if (involvesPlayer) { logs.push(...subLogs); combatMarkers.push({ lat: Math.round(surfF.lat * 20) / 20, lon: Math.round(surfF.lon * 20) / 20, label: `雷撃:${labelFor(subF, '敵潜水艦隊')}→${labelFor(surfF)}`, kind: 'submarine' }); }
          }

          if ((surfF.ships || []).some((sh) => !sh.sunk) && (subF.ships || []).some((sh) => !sh.sunk) && (subAttacked || subF.subDepth === 'surface' || (dist <= sonarRange && rngRandom() < (surfF.aswSweepMode ? 0.85 : 0.65))) && shipApi.resolveAswCounterAttack) {
            registerFleetSighting(surfF.owner, subF, surfF.short, dist, maxContact, 'fleet', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
            const aswLogs = shipApi.resolveAswCounterAttack(surfF, subF, dist, phase, factions, intelCatalog, Boolean(surfF.aswSweepMode), { playerSide, eraYear });
            if (aswLogs.length) {
              if (factions?.[surfF.owner]) factions[surfF.owner].doctrinePoints = (factions[surfF.owner].doctrinePoints || 0) + 8;
              if (involvesPlayer) { logs.push(...aswLogs); if (!subAttacked) combatMarkers.push({ lat: Math.round(subF.lat * 20) / 20, lon: Math.round(subF.lon * 20) / 20, label: `対潜:${labelFor(surfF, '敵護衛艦隊')}→${labelFor(subF, '敵潜水艦')}`, kind: 'asw' }); }
            }
          }
          return;
        }

        let engageLimit = isNight ? Math.max(14, Math.min(24, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm))) : Math.max(22, Math.min(26, Math.max(sensJ.surfaceEffNm, sensU.surfaceEffNm)));
        if (jf.mission === 'decisive' || uf.mission === 'decisive' || jf.stance === 'aggressive' || uf.stance === 'aggressive') engageLimit *= 1.35;
        if (jf.mission === 'patrol' || uf.mission === 'patrol') engageLimit *= 1.15;
        const avoidChance = (f) => f.mission === 'avoid' || f.stance === 'avoid' ? 0.6 : f.stance === 'cautious' ? 0.25 : 0;
        if (dist <= engageLimit && (rngRandom() < avoidChance(jf) || rngRandom() < avoidChance(uf))) {
          if (involvesPlayer) logs.push(`【交戦回避】${labelFor(jf)}と${labelFor(uf)}は接触したが、回避姿勢のため砲雷撃戦には至らなかった。`);
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);
        } else if (dist <= engageLimit) {
          engagedFleetIds.add(jf.id); engagedFleetIds.add(uf.id);
          jf.waypoints = []; jf.collisionIsland = null; uf.waypoints = []; uf.collisionIsland = null;
          registerFleetSighting(jf.owner, uf, jf.short, dist, engageLimit, 'fleet', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
          registerFleetSighting(uf.owner, jf, uf.short, dist, engageLimit, 'fleet', turn, phase, false, false, false, intelCatalog, null, { eraYear, closeVisual: true });
          const battleLogs = shipApi.resolveSurfaceBattle(jf, uf, dist, phase, factions, intelCatalog, { playerSide, eraYear, turn });
          if (factions?.[jf.owner]) factions[jf.owner].doctrinePoints = (factions[jf.owner].doctrinePoints || 0) + 12;
          if (factions?.[uf.owner]) factions[uf.owner].doctrinePoints = (factions[uf.owner].doctrinePoints || 0) + 12;
          if (involvesPlayer) {
            logs.push(...battleLogs);
            combatMarkers.push({ lat: Math.round((jf.lat + uf.lat) * 0.5 * 20) / 20, lon: Math.round(global.SolomonConstants.meanLon([jf.lon, uf.lon]) * 20) / 20, label: isNight ? `夜戦:${labelFor(jf)}×${labelFor(uf)}` : `砲雷撃戦:${labelFor(jf)}×${labelFor(uf)}`, kind: 'surface' });
          } else if (jf.intel?.[playerSide]?.visible || uf.intel?.[playerSide]?.visible) {
            // 第三者同士の水上戦闘は要約だけ（真値漏れ残課題2026-12-28）。
            // 艦隊名・陣形・距離・命中艦名・正確な損害は出さず、既存の
            // 艦隊intel推定（精度・推定規模）だけから文面を作る。
            const seen = [jf, uf].filter((f) => f.intel?.[playerSide]?.visible);
            const lv = Math.max(...seen.map((f) => f.intel[playerSide].detailLevel || 1));
            const seenText = seen.map((f) => {
              const it = f.intel[playerSide];
              return it.estimatedRoles ? `${it.estimatedRoles}と推定される艦隊` : '規模不明の艦隊';
            });
            logs.push(lv >= 2
              ? `【第三者水上戦闘】${seen.length >= 2 ? `${seenText.join('と')}が交戦中と推定` : `${seenText[0]}を含む艦影同士が交戦中と推定`}。損害は確認できません。`
              : '【水上戦闘の兆候】艦影同士の交戦と推定。規模・所属・損害は不明です。');
            combatMarkers.push({
              lat: Math.round((jf.lat + uf.lat) * 0.5 * 2) / 2,
              lon: Math.round(global.SolomonConstants.meanLon([jf.lon, uf.lon]) * 2) / 2,
              label: '水上戦闘と推定', kind: 'surface' });
          }
        }
      });
    });
    return { logs, combatMarkers };
  }

  function resolveStrategicCommerceRaiding(battleState, seaZones = [], eraYear = 1942, eraMonth = 8) {
    const logi = getLogi();
    if (!battleState || battleState.mode !== 'strategic') return { logs: [], reports: [] };
    const shipApi = global.SolomonShips, logs = [], reports = [];
    (seaZones || []).forEach((zone) => {
      const encounterFleetIds = new Set((battleState.pendingEncounters || []).flatMap((e) => e.fleetIds || []));
      // 任務「通商破壊」（UIのmission='raiding'）へ配線する。従来は誰も設定しない
      // strategicMission='commerce_raiding'だけを見ており到達不能だった（全体点検2026-12-29）。
      // 判断待ち海戦の参加艦隊は除外し、二重解決を防ぐ。
      const raiders = (battleState.fleets || []).filter((f) => !f.dockedBaseId && !encounterFleetIds.has(f.id)
        && (f.mission === 'raiding' || f.strategicMission === 'commerce_raiding')
        && f.strategicZoneId === zone.id && (f.ships || []).some((sh) => !sh.sunk));
      const convoys = (battleState.fleets || []).filter((f) => !f.dockedBaseId && f.type === 'TP' && f.strategicZoneId === zone.id && !encounterFleetIds.has(f.id) && (f.ships || []).some((sh) => !sh.sunk));
      const usedConvoyIds = new Set();
      raiders.forEach((raider) => {
        // 同一海域でも遠すぎる船団は対象にしない（海域半径内を上限とする）
        const targetConvoy = convoys.find((c) => !usedConvoyIds.has(c.id) && logi.areFactionsAtWar(c.owner, raider.owner, eraYear, eraMonth)
          && (c.ships || []).some((sh) => !sh.sunk)
          && logi.calcNauticalMiles(raider.lat, raider.lon, c.lat, c.lon) <= (zone.radiusNm || 400));
        if (!targetConvoy) return;
        usedConvoyIds.add(targetConvoy.id);
        const combined = raider.type === 'SS'
          ? [...(shipApi?.resolveSubmarineAttack?.(raider, targetConvoy, 4, 'night', battleState.factions, battleState.intelCatalog, { playerSide: battleState.playerSide || 'JP' }) || []), ...(shipApi?.resolveAswCounterAttack?.(targetConvoy, raider, 4, 'day', battleState.factions, battleState.intelCatalog, false, { playerSide: battleState.playerSide || 'JP', eraYear }) || [])]
          : (shipApi?.resolveSurfaceBattle?.(raider, targetConvoy, 10, 'day', battleState.factions, battleState.intelCatalog, { playerSide: battleState.playerSide || 'JP' }) || []);
        const playerSide = battleState.playerSide || 'JP';
        const involved = [raider.owner, targetConvoy.owner].some((o) => o === playerSide || logi.isAlliedFaction?.(o, playerSide));
        const ownInvolved = [raider.owner, targetConvoy.owner].includes(playerSide);
        if (ownInvolved) logs.push(...combined);
        else if (involved) logs.push(`【通商破壊】${zone.name || '海域'}で同盟船団が襲撃を受けた模様です（概況のみ・損害不明）。`);
        // 非関与の通商破壊は潜在記録にも艦隊名・生ログを残さない
        // （真値漏れ残課題2026-12-28。表示ログは従来どおり関与時のみ）
        reports.push(involved ? {
          zoneId: zone.id, zoneName: zone.name || zone.id,
          raiderName: raider.name, convoyName: targetConvoy.name,
          tacticalCommand: Boolean(targetConvoy.tacticalCommand && logi.hasConvoyEscortShip?.(targetConvoy)),
          logs: combined
        } : {
          zoneId: zone.id, zoneName: zone.name || zone.id,
          raiderName: '不明', convoyName: '不明',
          tacticalCommand: false, logs: []
        });
      });
    });
    return { logs, reports };
  }

  const reconCombatExports = {
    evaluateHiddenBaseDiscovery,
    perceivedAirThreat,
    checkWatchtowerDetections,
    checkWatchFleetDetections,
    segmentCrossesBox,
    getDetailLevelLabel,
    registerFleetSighting,
    estimatedCatalogClassKeys,
    evaluateSigintInterceptions,
    evaluateReconVisibility,
    formatReconEventText,
    generateEstimatedReport,
    estimateFleetCourse, fleetSizeBand, fleetSpeedBand, fleetIntelFreshnessTier,
    fleetMisidRate, fleetAuxCvFalseRate,
    evaluateSurfaceEngagements,
    resolveStrategicCommerceRaiding
  };

  global.SolomonReconCombat = reconCombatExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, reconCombatExports);
})(window);
