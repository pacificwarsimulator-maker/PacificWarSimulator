// ソロモン短シナリオ AIバランス測定（第0段階・2026-12-29）
// 実行: node tools/measure-solomon-ai.js [--json]
// 両軍AI 10ラン（シード1〜10）・無操作（日本無操作・米AI）5ランを
// 同一シードで再現し、判定差・艦艇損失点・任務点・拠点所有変化を測る。
// 毎時処理順は委任解決（game/tactical-transition.js resolveDelegated）に揃える:
// AI判断（先手は時間ごとに交替）→移動→潜水艦周期・基地修理・日次補給・兵装転換→常設命令→航空隊→
// 水上戦→地上戦→艦損傷経過→増援→秘密拠点探知→索敵判定
// スモークには含めない（バランス較正用の検証手段）。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
// 航空隊ID等に Date.now() が混ざり、IDハッシュ由来の判定がプロセスごとに
// 揺れるため、測定では時刻を固定して同一シードで再現可能にする。
Date.now = () => 1798495200000;
require('./smoke/dom-stub').installDomStub(root);

const loadOrder = [
  'game/weather.js', 'game/rng.js', 'game/constants.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js',
  'data/ground.js', 'data/tech-tree.js', 'game/ally-requests.js', 'game/historical-systems.js', 'game/air-damage-repair.js', 'game/save-migrations.js', 'game/logistics.js', 'game/intelligence-war.js', 'game/recon-combat.js',
  'game/tactical-ai.js', 'game/tactical-transition.js', 'game/air-standing-orders.js', 'game/strategic-economy.js', 'game/strategic-save.js', 'game/strategic-stockpile.js', 'game/strategic-trade.js',
  'game/strategic-transport.js', 'game/strategic-offmap.js', 'game/strategic-ai-personality.js', 'game/strategic-ai-import.js', 'game/strategic-ai-riverine.js', 'game/strategic-ai.js',
  'data/sea-route-nm.js', 'data/sea-route-waypoints.js', 'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js', 'map/map-helpers.js', 'map/geo-data.js', 'map/strategic-map.js', 'map/solomon-map.js'
];
for (const f of loadOrder) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}

const logi = globalThis.SolomonLogistics;
const MAX_TURN = globalThis.SolomonConstants.TACTICAL_MAX_TURN;

function runOnce(seed, bothAi, trace = false) {
  globalThis.SolomonRng.setSeed(seed);
  const tac = logi.createBattleState({
    scenarioId: 'short_1942_08_24', eraYear: 1942, eraMonth: 8, eraDay: 24, playerSide: 'JP'
  });
  const initialOwners = new Map((tac.bases || []).map((b) => [b.id, b.owner]));
  const bombardSeen = new Map(); let bombardEvents = 0; let maxRunwayDamage = 0;
  const longRangeSeen = new Set(); const longRangeByOrigin = {};
  // 空母航空戦ファネル（2027-01-01）: 発進波・航空/水上フェーズ別艦損傷・最終内訳
  const funnelFlights = new Map(); const funnelDamage = { air: {}, surface: {} };
  const shipHpMap = () => {
    const m = new Map();
    [...(tac.fleets || []), ...(tac.withdrawnFleets || [])].forEach((f) => (f.ships || []).forEach((sh) => {
      const hp = (sh.parts || []).reduce((a, p) => a + Math.max(0, p.hp || 0), 0);
      m.set(`${f.owner}|${f.id}|${sh.name}`, { owner: f.owner, fleetId: f.id, name: sh.name, classKey: sh.classKey, hp, sunk: Boolean(sh.sunk) });
    }));
    return m;
  };
  const diffDamage = (bucket, before) => {
    const after = shipHpMap();
    after.forEach((v, k) => {
      const b = before.get(k); if (!b) return;
      const dmg = Math.max(0, b.hp - v.hp) + (!b.sunk && v.sunk ? 100 : 0);
      if (dmg <= 0) return;
      const key = `${v.owner}:${v.fleetId}`;
      funnelDamage[bucket][key] = (funnelDamage[bucket][key] || 0) + Math.round(dmg);
    });
  };
  const countSquadrons = (fl) => Object.values(fl.squadrons || {}).reduce((a, c) => a + (Number(c) || 0), 0);
  // 地上進撃ファネル（2026-12-31）: 橋頭堡の最大兵力と行軍の発生を数える
  let bridgeheadMaxMen = 0; let hendersonMaxMen = 0;
  const menAt = (baseId, owner) => ((tac.bases || []).find((b) => b.id === baseId)?.groundUnits || [])
    .filter((u) => u.owner === owner && !u.marching)
    .reduce((a, u) => a + (u.manpower || 0), 0);
  globalThis.SolomonWeather?.setDate?.(tac.eraMonth || 8, tac.eraDay || 24, tac.eraYear || 1942, tac.weatherSeed);
  for (let h = 2; h <= MAX_TURN; h++) {
    tac.currentTurn = h;
    const info = logi.getTurnInfo(h, MAX_TURN, tac);
    globalThis.SolomonWeather?.setDatePlusDays?.(tac.eraYear || 1942, tac.eraMonth || 8, tac.eraDay || 24, info.dayOffset, tac.weatherSeed);
    const runJpAi = () => {
      const savedSide = tac.playerSide;
      tac.playerSide = 'US';
      logi.runEnemyAI?.(tac, info, { delegatedOwners: ['JP'], delegatedPlayerSide: savedSide });
      tac.playerSide = savedSide;
    };
    if (bothAi && h % 2 === 1) { runJpAi(); logi.runEnemyAI?.(tac, info); }
    else { logi.runEnemyAI?.(tac, info); if (bothAi) runJpAi(); }
    (tac.fleets || []).forEach((f) => {
      if (!f.waypoints?.length) return;
      const spec = logi.getFleetMovementSpec?.(f, tac.factions?.[f.owner]) || { speedKt: 16, fuelPerHour: 10 };
      if (!(spec.speedKt > 0)) return;
      const wxNav = (f.type === 'SS' && f.subDepth !== 'surface') ? null : globalThis.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
      const effSpeed = spec.speedKt * Math.max(0.1, wxNav?.navMul ?? 1);
      const effFuelPerHour = Math.max(0.01, spec.fuelPerHour * Math.max(0.5, wxNav?.fuelMul ?? 1));
      const usableFuel = logi.fleetUsableFuel
        ? logi.fleetUsableFuel(f, { transferMul: wxNav?.transferMul ?? 1 }).total
        : Math.max(0, f.fuel || 0);
      if (usableFuel <= 0) return;
      let rem = effSpeed * Math.min(1, usableFuel / effFuelPerHour), steamed = 0;
      while (rem > 0.01 && f.waypoints.length) {
        const wp = f.waypoints[0], dist = logi.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
        if (dist <= rem) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); rem -= dist; steamed += dist; }
        else { const r = rem / dist; f.lat += (wp[0] - f.lat) * r; f.lon = globalThis.SolomonConstants.interpLon(f.lon, wp[1], r); steamed += rem; rem = 0; }
      }
      if (steamed > 0) {
        const spend = (steamed / Math.max(1, effSpeed)) * effFuelPerHour;
        if (logi.consumeFleetUsableFuel) logi.consumeFleetUsableFuel(f, spend, { transferMul: wxNav?.transferMul ?? 1 });
        else f.fuel = Math.max(0, (f.fuel || 0) - spend);
      }
    });
    logi.processHourlyWeatherHazard?.(tac, tac.playerSide);
    logi.processSubmarineHourlyCycle?.(tac.fleets, tac.playerSide);
    logi.processHourlyBaseRepairs?.(tac.bases, tac.playerSide, tac.factions);
    if (info.hour === 6) logi.processDailyBaseLogistics?.(tac.bases, tac.playerSide, tac.fleets);
    globalThis.SolomonAircraft?.advanceOrdnanceConversionTurn?.(tac.fleets, tac.bases, tac.playerSide);
    const soCtx = { hour: info.hour, phase: info.phase, hourTurn: h, playerSide: tac.playerSide, year: tac.eraYear, month: tac.eraMonth, firstHour: h === 2, delegatedOwners: bothAi ? ['JP'] : [] };
    if (globalThis.SolomonAirStandingOrders) globalThis.SolomonAirStandingOrders.processStandingOrdersHour(tac, soCtx);
    (tac.airFlights || []).forEach((fl) => {
      if (!fl.id || funnelFlights.has(fl.id)) return;
      funnelFlights.set(fl.id, {
        turn: h, owner: fl.owner, originId: fl.originId || fl.sourceId || '?',
        mission: fl.mission || fl.kind || fl.type || '?',
        target: fl.targetFleetId || fl.targetBaseId || '?', count: countSquadrons(fl),
        squadrons: { ...(fl.squadrons || {}) }
      });
    });
    if (globalThis.SolomonAircraft?.processAirFlightsTurn && tac.airFlights.length) {
      const beforeFlights = [...tac.airFlights];
      const beforeHp = shipHpMap();
      const airRes = globalThis.SolomonAircraft.processAirFlightsTurn(tac.airFlights, tac.fleets, tac.bases, info.phase, tac.playerSide, tac.factions, tac.intelCatalog, h, tac.eraYear, globalThis.SolomonConstants.strategicTurnFromHourBase(tac.timeBaseHour, h));
      tac.airFlights = airRes.flights;
      diffDamage('air', beforeHp);
      if (globalThis.SolomonAirStandingOrders) globalThis.SolomonAirStandingOrders.reconcileStandingFlights(tac, beforeFlights, soCtx);
    }
    const beforeSurfaceHp = shipHpMap();
    logi.evaluateSurfaceEngagements?.(tac.fleets, info.phase, h, tac.playerSide, tac.factions, tac.intelCatalog, tac.eraYear, tac.eraMonth);
    diffDamage('surface', beforeSurfaceHp);
    logi.processHourlyGroundOperations?.(tac, info);
    if (globalThis.SolomonShips?.processShipTurnDamage) {
      tac.fleets.forEach((f) => {
        (f.ships || []).forEach((sh) => { if (!sh.sunk) globalThis.SolomonShips.processShipTurnDamage(sh); });
        logi.recordSunkShips?.(tac, f);
        f.ships = (f.ships || []).filter((sh) => !sh.sunk);
      });
      tac.fleets = tac.fleets.filter((f) => f.ships.length > 0);
    }
    logi.spawnDueReinforcements?.(tac);
    logi.evaluateHiddenBaseDiscovery?.(tac.fleets, tac.airFlights, tac.bases, tac.playerSide, info.phase);
    logi.evaluateReconVisibility?.(tac.fleets, tac.bases, info.phase, h, tac.airFlights, tac.intelCatalog, tac.factions, { eraYear: tac.eraYear });
    (tac.fleets || []).forEach((f) => {
      const lb = Math.max(f.aiSurfaceMission?.lastBombardTurn || 0, f.aiLastBombard?.turn || 0);
      if (lb > (bombardSeen.get(f.id) || 0)) { bombardSeen.set(f.id, lb); bombardEvents += 1; }
    });
    maxRunwayDamage = Math.max(maxRunwayDamage,
      (tac.bases || []).find((b) => b.id === 'guadalcanal')?.runwayDamage || 0);
    bridgeheadMaxMen = Math.max(bridgeheadMaxMen, menAt('tassafaronga', 'JP'));
    hendersonMaxMen = Math.max(hendersonMaxMen, menAt('guadalcanal', 'US'));
    (tac.airFlights || []).forEach((fl) => {
      if (!fl.longRange || longRangeSeen.has(fl.id)) return;
      longRangeSeen.add(fl.id);
      const key = `${fl.owner}:${fl.originId}->${fl.targetBaseId || fl.targetFleetId || '?'}`;
      longRangeByOrigin[key] = (longRangeByOrigin[key] || 0) + 1;
    });
    if (trace) {
      const henderson = (tac.bases || []).find((b) => b.id === 'guadalcanal');
      ['jp_3rd_vanguard', 'jp_2nd_fleet', 'us_tf62_screen'].forEach((id) => {
        const f = (tac.fleets || []).find((x) => x.id === id);
        if (f && henderson) console.log(`    ${id} 任務${f.aiSurfaceMission?.kind || '-'}→${f.aiSurfaceMission?.targetId || '-'} ヘンダーソンまで${Math.round(logi.calcNauticalMiles(f.lat, f.lon, henderson.lat, henderson.lon))}nm 艦艇${(f.ships || []).filter((sh) => !sh.sunk).length}隻 弾薬${Math.round(f.ammoPct ?? 100)}% 速力${f.speedMode} 滑走路被害${Math.round(henderson.runwayDamage || 0)}`);
      });
      const convoy = (tac.fleets || []).find((f) => f.id === 'jp_reinforce');
      const tassa = (tac.bases || []).find((b) => b.id === 'tassafaronga');
      if (convoy && tassa) {
        const tp = (convoy.ships || []).filter((sh) => !sh.sunk
          && globalThis.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role === 'TP').length;
        console.log(`  T${h} ${info.dateText} ${info.phase} 船団 ${convoy.lat.toFixed(2)},${convoy.lon.toFixed(2)} 目的地まで${Math.round(logi.calcNauticalMiles(convoy.lat, convoy.lon, tassa.lat, tassa.lon))}nm 艦艇${(convoy.ships || []).filter((sh) => !sh.sunk).length}隻 輸送船${tp}隻 速力${convoy.speedMode} 中止${Boolean(convoy.aiTpMission?.aborted)}`);
      } else {
        console.log(`  T${h} ${info.dateText} ${info.phase} 船団消滅`);
      }
    }
  }
  const outcome = logi.evaluateScenarioOutcome(tac, { isFinal: true }); // 72ターン走行後の最終判定
  const ownerChanges = (tac.bases || []).filter((b) => initialOwners.get(b.id) !== b.owner)
    .map((b) => `${b.id}:${initialOwners.get(b.id)}->${b.owner}`);
  const convoy = (tac.fleets || []).find((f) => f.id === 'jp_reinforce');
  const convoyTpAlive = convoy
    ? (convoy.ships || []).filter((sh) => !sh.sunk
      && globalThis.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role === 'TP').length
    : 0;
  const troopsAboard = convoy
    ? (convoy.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0) : 0;
  return {
    seed,
    playerDiff: outcome.playerDiff,
    verdict: outcome.verdict,
    jpShipLossPts: outcome.stats.AXIS.shipLossPts,
    usShipLossPts: outcome.stats.ALLIES.shipLossPts,
    jpLossPts: outcome.stats.AXIS.lossPts,
    usLossPts: outcome.stats.ALLIES.lossPts,
    jpMissionPts: outcome.stats.AXIS.missionPts,
    reinforcementPts: outcome.stats.AXIS.reinforcementPts,
    runwayPts: outcome.stats.AXIS.runwayPts,
    landingPenaltyPts: outcome.stats.AXIS.landingPenaltyPts,
    groundLostMen: outcome.stats.AXIS.groundLostMen,
    ownerChanges,
    convoyTpAlive,
    troopsAboard,
    bombardEvents,
    longRangeLaunches: longRangeSeen.size,
    longRangeByOrigin,
    maxRunwayDamage: Math.round(maxRunwayDamage),
    // 第4段階: 損傷艦分離で生まれた帰投艦隊の残存数（戦域離脱分含む）
    detachedRetreatFleets: [...(tac.fleets || []), ...(tac.withdrawnFleets || [])]
      .filter((f) => f.aiRetreatOrder === true).length,
    // 地上進撃ファネル: 橋頭堡最大兵力・進撃命令・最終判断・行軍中部隊
    bridgeheadMaxMen,
    hendersonMaxMen,
    groundAdvanceLaunched: Object.entries(tac.aiGroundAdvance || {})
      .flatMap(([side, s]) => (s.launched || []).map((x) => ({ side, ...x }))),
    groundAdvanceDecisions: Object.fromEntries(Object.entries(tac.aiGroundAdvance || {})
      .map(([side, s]) => [side, s.decisions || {}])),
    groundAdvanceHistory: Object.fromEntries(Object.entries(tac.aiGroundAdvance || {})
      .map(([side, s]) => [side, s.history || []])),
    marchingAtEnd: (tac.bases || []).flatMap((b) => (b.groundUnits || [])
      .filter((u) => u.marching)
      .map((u) => `${u.owner}:${b.id}>${u.marching.toBaseId}:${u.manpower}名`)),
    groundBattleAtEnd: (tac.bases || []).filter((b) => b.groundBattle?.active)
      .map((b) => b.id),
    // 空母航空戦ファネル（2027-01-01）
    jpSunk: outcome.stats.AXIS.sunk, usSunk: outcome.stats.ALLIES.sunk,
    jpHeavy: outcome.stats.AXIS.heavyDamaged, usHeavy: outcome.stats.ALLIES.heavyDamaged,
    jpAirLost: outcome.stats.AXIS.airLostCount, usAirLost: outcome.stats.ALLIES.airLostCount,
    jpAirLossPts: outcome.stats.AXIS.airLossPts, usAirLossPts: outcome.stats.ALLIES.airLossPts,
    funnelFlights: [...funnelFlights.values()],
    funnelDamage
  };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const summarize = (runs) => ({
  runs: runs.length,
  diffMedian: Math.round(median(runs.map((r) => r.playerDiff)) * 10) / 10,
  diffMin: Math.min(...runs.map((r) => r.playerDiff)),
  diffMax: Math.max(...runs.map((r) => r.playerDiff)),
  jpShipLossMedian: median(runs.map((r) => r.jpShipLossPts)),
  usShipLossMedian: median(runs.map((r) => r.usShipLossPts)),
  // 揚陸失敗減点は任務点へ混ぜない独立内訳のため、要約でも別に集計する
  landingPenaltyMedian: Math.round(median(runs.map((r) => r.landingPenaltyPts ?? 0)) * 10) / 10,
  landingPenaltyMin: Math.min(...runs.map((r) => r.landingPenaltyPts ?? 0)),
  landingPenaltyMax: Math.max(...runs.map((r) => r.landingPenaltyPts ?? 0)),
  landingRuns: runs.filter((r) => r.reinforcementPts > 0).length,
  ownerChangeRuns: runs.filter((r) => r.ownerChanges.length > 0).length,
  groundAdvanceRuns: runs.filter((r) => (r.groundAdvanceLaunched || [])
    .some((x) => x.kind === 'advance')).length,
  groundWithdrawRuns: runs.filter((r) => (r.groundAdvanceLaunched || [])
    .some((x) => x.kind === 'withdraw')).length,
  bridgeheadMaxMedian: median(runs.map((r) => r.bridgeheadMaxMen || 0)),
  decisiveDefeats: runs.filter((r) => r.playerDiff <= -140).length,
  tacticalDefeats: runs.filter((r) => r.playerDiff > -140 && r.playerDiff <= -55).length,
  draws: runs.filter((r) => r.playerDiff > -55 && r.playerDiff < 55).length,
  tacticalVictories: runs.filter((r) => r.playerDiff >= 55 && r.playerDiff < 140).length,
  decisiveVictories: runs.filter((r) => r.playerDiff >= 140).length
});

const traceArg = process.argv.find((a) => a.startsWith('--trace='));
if (traceArg) {
  const traceSeed = Number(traceArg.split('=')[1]);
  if (!Number.isFinite(traceSeed)) { console.error('--trace=シード（数値）で指定してください'); process.exit(2); }
  console.log(JSON.stringify(runOnce(traceSeed, true, true))); process.exit(0);
}
// 1ラン1プロセスで測る: 同一プロセス連続実行では拠点・天候等の
// モジュール状態が次ランへ漏れて値がずれるため（2026-12-29確認）。
const single = (process.argv.find((a) => a.startsWith('--single=')) || '').split('=')[1];
if (single) {
  const [seed, mode] = single.split(':');
  if (!Number.isFinite(Number(seed)) || !['both', 'idle'].includes(mode)) {
    console.error('--single=シード:both|idle で指定してください'); process.exit(2);
  }
  console.log(JSON.stringify(runOnce(Number(seed), mode === 'both')));
  process.exit(0);
}
const { execFileSync } = require('child_process');
const runIsolated = (seed, both) => {
  try {
    return JSON.parse(execFileSync(process.execPath,
      [path.join(__dirname, 'measure-solomon-ai.js'), `--single=${seed}:${both ? 'both' : 'idle'}`],
      { encoding: 'utf8', timeout: 120000 }).trim().split('\n').pop());
  } catch (e) {
    throw new Error(`測定失敗 seed=${seed} mode=${both ? 'both' : 'idle'}: ${e.message}`);
  }
};
const bothAi = [];
const seedCount = Math.max(1, Math.min(50, Number((process.argv.find((a) => a.startsWith('--seeds=')) || '').split('=')[1]) || 10));
for (let seed = 1; seed <= seedCount; seed++) bothAi.push(runIsolated(seed, true));
const idle = [];
for (let seed = 1; seed <= 5; seed++) idle.push(runIsolated(seed, false));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ bothAi, idle, bothAiSummary: summarize(bothAi), idleSummary: summarize(idle) }, null, 1));
} else {
  const funnel = (r) => Object.entries(r.groundAdvanceDecisions || {})
    .flatMap(([side, dec]) => Object.entries(dec || {}).map(([key, d]) =>
      `${side} ${key} 最終判断${d.decision} 投入可能${d.availableMen}名 必要${d.needMen}名 推定守備${d.estimatedDefMen}名 行軍${d.estHours}時間 準備${d.preparationHours}時間 理由[${(d.reasons || []).join('／')}]`))
    .join(' ; ');
  const transitions = (r) => Object.entries(r.groundAdvanceHistory || {})
    .flatMap(([side, hist]) => (hist || []).map((h) =>
      `${side} T${h.turn} ${h.kind}${h.decision ? `:${h.decision}` : ''} ${h.key || ''}`))
    .join(' ; ');
  const line = (r) => `seed${r.seed} 差${r.playerDiff} 艦艇損失 日${r.jpShipLossPts}/米${r.usShipLossPts} 任務${r.jpMissionPts}(揚陸${r.reinforcementPts}・滑走路${r.runwayPts ?? 0}) 揚陸失敗減点${r.landingPenaltyPts ?? 0} 地上損失${r.groundLostMen}名 船団輸送船生存${r.convoyTpAlive} 乗船中${r.troopsAboard}名 拠点変化[${r.ownerChanges.join(',')}] 砲撃${r.bombardEvents}回 長距離発進${r.longRangeLaunches}回${JSON.stringify(r.longRangeByOrigin)} 滑走路被害最大${r.maxRunwayDamage} 分離帰投${r.detachedRetreatFleets} 橋頭堡最大${r.bridgeheadMaxMen}名 地上進撃[${funnel(r)}] 遷移[${transitions(r)}]`;
  console.log(`[両軍AI ${bothAi.length}ラン]`);
  bothAi.forEach((r) => console.log(' ', line(r)));
  console.log('  要約', JSON.stringify(summarize(bothAi)));
  console.log('[無操作（日本無操作・米AI）5ラン]');
  idle.forEach((r) => console.log(' ', line(r)));
  console.log('  要約', JSON.stringify(summarize(idle)));
}
