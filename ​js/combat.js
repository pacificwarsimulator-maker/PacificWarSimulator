/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   5フェイズ戦術戦闘エンジン（索敵・空戦・砲雷撃・応急工作）（js/combat.js）
   ============================================================================ */

function applyDamageToShip(ship, dmg, sideLabel, sourceLabel) {
  if (!ship || ship.hp <= 0) return { sunk: false, actual: 0 };
  const actual = Math.max(1, Math.round(dmg));
  ship.hp = Math.max(0, ship.hp - actual);

  // 損傷に伴う火災・浸水発生
  if (actual >= 14 && ship.hp > 0) {
    ship.fireLevel = Math.min(3, ship.fireLevel + (actual >= 26 ? 2 : 1));
  }
  if (actual >= 18 && ship.hp > 0) {
    ship.floodLevel = Math.min(3, ship.floodLevel + (actual >= 30 ? 2 : 1));
  }

  let sunk = false;
  if (ship.hp <= 0) {
    ship.hp = 0;
    ship.fireLevel = 0;
    ship.floodLevel = 0;
    ship.deckReady = false;
    sunk = true;
    appendLog(
      "combat",
      `【撃沈確認】${sideLabel}「${ship.name}（${ship.cls}）」が${sourceLabel}により撃沈されました！`
    );
  }
  return { sunk, actual };
}

function reduceWingAircraft(wing, lossCount) {
  if (!wing || wing.count <= 0) return 0;
  const lost = Math.min(wing.count, Math.max(0, Math.round(lossCount)));
  wing.count -= lost;
  return lost;
}

/* フェイズ2：航空攻撃・CAP迎撃 */
function phase2AirStrike() {
  gameState.combatTraces = [];

  for (const tf of gameState.usnTaskForces) {
    const carriers = tf.ships.filter((s) => s.hp > 0 && (s.cls === "CV" || s.cls === "CVL"));
    if (carriers.length === 0) continue;

    const targetTf = findIjnTf(tf.strikeTargetId);
    if (!targetTf) continue;
    const aliveEnemies = targetTf.ships.filter((s) => s.hp > 0);
    if (aliveEnemies.length === 0) continue;

    const dist = distanceNM(tf, targetTf);
    const maxStrikeRadius = 185;
    if (dist > maxStrikeRadius) continue;

    // 攻撃隊編成（CAP割当を除いた攻撃機・爆撃機・戦闘機護衛）
    let fighterEscort = 0;
    let bombers = 0;
    const strikeWings = [];

    for (const cv of carriers) {
      if (!cv.deckReady || cv.fireLevel >= 2) continue;
      for (const w of cv.wings) {
        const info = AIRCRAFT_TYPES[w.type];
        if (!info || w.count <= 0) continue;
        if (info.role === "FIGHTER") {
          const capKeep = Math.floor(w.count * tf.capAllocation);
          const escort = Math.max(0, w.count - capKeep);
          if (escort > 0) {
            fighterEscort += escort;
            strikeWings.push({ ship: cv, wing: w, alloc: escort });
          }
        } else if (info.role === "DIVE_BOMBER" || info.role === "TORPEDO_BOMBER") {
          const wave = Math.max(1, Math.ceil(w.count * 0.65));
          bombers += wave;
          strikeWings.push({ ship: cv, wing: w, alloc: wave });
        }
      }
    }

    if (bombers === 0) continue;

    // 敵CAP（零戦）による迎撃計算
    let enemyCap = 0;
    for (const eShip of aliveEnemies) {
      if (!Array.isArray(eShip.wings)) continue;
      for (const ew of eShip.wings) {
        const einfo = AIRCRAFT_TYPES[ew.type];
        if (einfo && einfo.role === "FIGHTER" && ew.count > 0) {
          enemyCap += Math.ceil(ew.count * 0.55);
        }
      }
    }

    const capMitigation = Math.max(0.25, 1 - Math.max(0, enemyCap - fighterEscort * 0.85) * 0.022);
    const totalAa = aliveEnemies.reduce((sum, s) => sum + s.aa * (s.hp / s.maxHp), 0);
    const aaMitigation = Math.max(0.35, 1 - totalAa * 0.0014);

    // 命中・ダメージ算出
    let rawPower = 0;
    for (const item of strikeWings) {
      const info = AIRCRAFT_TYPES[item.wing.type];
      if (!info) continue;
      if (info.role === "DIVE_BOMBER" || info.role === "TORPEDO_BOMBER") {
        rawPower += item.alloc * info.antiShip * 1.15;
      }
    }

    const effectivePower = rawPower * capMitigation * aaMitigation;
    // 優先目標（空母・戦艦・巡洋艦・輸送船）
    const priorityTarget =
      aliveEnemies.find((s) => s.cls === "CV" || s.cls === "CVL") ||
      aliveEnemies.find((s) => s.cls === "BB" || s.cls === "AP") ||
      aliveEnemies[0];

    const res = applyDamageToShip(priorityTarget, effectivePower, "IJN", `${tf.code} 航空攻撃隊`);
    gameState.combatTraces.push({
      fromX: tf.x,
      fromY: tf.y,
      toX: targetTf.x,
      toY: targetTf.y,
      type: "AIR_USN",
      hit: true
    });

    // 機体損耗反映
    const bomberLossRatio = Math.min(0.45, 0.08 + enemyCap * 0.006 + totalAa * 0.0004);
    let lostTotal = 0;
    for (const item of strikeWings) {
      const lost = reduceWingAircraft(item.wing, item.alloc * bomberLossRatio);
      lostTotal += lost;
    }

    // 甲板クールダウン付与
    for (const cv of carriers) {
      if (cv.deckReady) {
        cv.deckReady = false;
        cv.deckCooldown = 1;
      }
    }

    appendLog(
      "combat",
      `【空爆戦果】${tf.code}（攻撃機${bombers}機/護衛${fighterEscort}機）が ${targetTf.code} の「${priorityTarget.name}」に ${res.actual} ダメージ${res.sunk ? "（撃沈）" : ""}。自軍損耗 ${lostTotal} 機。`
    );
  }

  // 敵航空反撃（接近中の敵空母TFから）
  for (const enemy of gameState.ijnTaskForces) {
    const eCarriers = enemy.ships.filter((s) => s.hp > 0 && (s.cls === "CV" || s.cls === "CVL"));
    if (eCarriers.length === 0) continue;

    const eBombers = getTotalAircraftCount(enemy.ships, "DIVE_BOMBER") + getTotalAircraftCount(enemy.ships, "TORPEDO_BOMBER");
    if (eBombers <= 0) continue;

    // 最も近い味方TFを検索
    let nearestTf = null;
    let nearestDist = Infinity;
    for (const tf of gameState.usnTaskForces) {
      if (!tf.ships.some((s) => s.hp > 0)) continue;
      const d = distanceNM(enemy, tf);
      if (d < nearestDist) {
        nearestDist = d;
        nearestTf = tf;
      }
    }

    if (!nearestTf || nearestDist > 180) continue;

    const usnCap = Math.round(getTotalAircraftCount(nearestTf.ships, "FIGHTER") * nearestTf.capAllocation);
    const usnAa = nearestTf.ships.filter((s) => s.hp > 0).reduce((sum, s) => sum + s.aa * (s.hp / s.maxHp), 0);

    const wave = Math.max(6, Math.ceil(eBombers * 0.45));
    const capFactor = Math.max(0.2, 1 - usnCap * 0.025);
    const aaFactor = Math.max(0.3, 1 - usnAa * 0.0015);
    const dmg = Math.max(6, wave * 0.95 * capFactor * aaFactor);

    const aliveUsn = nearestTf.ships.filter((s) => s.hp > 0);
    const targetShip =
      aliveUsn.find((s) => s.cls === "CV" || s.cls === "CVL") ||
      aliveUsn.find((s) => s.cls === "BB") ||
      aliveUsn[0];

    const res = applyDamageToShip(targetShip, dmg, "USN", `${enemy.code} 航空攻撃隊`);
    gameState.combatTraces.push({
      fromX: enemy.x,
      fromY: enemy.y,
      toX: nearestTf.x,
      toY: nearestTf.y,
      type: "AIR_IJN",
      hit: true
    });

    // 敵攻撃機も損耗
    for (const ec of eCarriers) {
      for (const ew of ec.wings) {
        if (ew.type === "VAL" || ew.type === "KATE") {
          reduceWingAircraft(ew, ew.count * Math.min(0.35, 0.06 + usnCap * 0.005));
        }
      }
    }

    appendLog(
      "combat",
      `【被空爆】${enemy.code} の攻撃隊（${wave}機）が ${nearestTf.code} の「${targetShip.name}」を襲撃（CAP ${usnCap}機迎撃）、${res.actual} ダメージ${res.sunk ? "（撃沈）" : ""}。`
    );
  }
}

/* フェイズ3・4：砲撃戦・雷撃戦（近接 35NM 以内） */
function phase3And4SurfaceCombat() {
  const surfaceRangeNM = 35;

  for (const tf of gameState.usnTaskForces) {
    const usnAlive = tf.ships.filter((s) => s.hp > 0);
    if (usnAlive.length === 0) continue;

    for (const enemy of gameState.ijnTaskForces) {
      const ijnAlive = enemy.ships.filter((s) => s.hp > 0);
      if (ijnAlive.length === 0) continue;

      const dist = distanceNM(tf, enemy);
      if (dist > surfaceRangeNM) continue;

      // 味方 -> 敵 砲雷撃
      const usnGun = usnAlive.reduce((sum, s) => sum + s.gunPower * (0.5 + 0.5 * (s.hp / s.maxHp)), 0);
      const usnTorp = usnAlive.reduce((sum, s) => sum + s.torpPower * (0.5 + 0.5 * (s.hp / s.maxHp)), 0);
      const usnTotal = (usnGun + usnTorp * 0.72) * 0.42;

      const eTarget = ijnAlive.find((s) => s.cls === "BB" || s.cls === "CA") || ijnAlive[0];
      const eRes = applyDamageToShip(eTarget, usnTotal, "IJN", `${tf.code} 砲雷撃`);

      // 敵 -> 味方 砲雷撃
      const ijnGun = ijnAlive.reduce((sum, s) => sum + s.gunPower * (0.5 + 0.5 * (s.hp / s.maxHp)), 0);
      const ijnTorp = ijnAlive.reduce((sum, s) => sum + s.torpPower * (0.5 + 0.5 * (s.hp / s.maxHp)), 0);
      const ijnTotal = (ijnGun + ijnTorp * 0.85) * 0.42;

      const uTarget = usnAlive.find((s) => s.cls === "BB" || s.cls === "CA" || s.cls === "CLAA") || usnAlive[0];
      const uRes = applyDamageToShip(uTarget, ijnTotal, "USN", `${enemy.code} 砲雷撃`);

      gameState.combatTraces.push({
        fromX: tf.x,
        fromY: tf.y,
        toX: enemy.x,
        toY: enemy.y,
        type: "SURFACE",
        hit: true
      });

      appendLog(
        "combat",
        `【水上砲雷戦】距離 ${dist.toFixed(1)}NMで ${tf.code} と ${enemy.code} が交戦。敵「${eTarget.name}」に ${eRes.actual}、味方「${uTarget.name}」に ${uRes.actual} ダメージ。`
      );
    }
  }
}

/* フェイズ5：応急工作・火災/浸水処理 */
function phase5DamageControl() {
  for (const { tf, ship } of getAllUsnShips()) {
    if (ship.hp <= 0) continue;

    const prio = ship.repairPriority || "auto";
    let fireReduce = 1;
    let floodReduce = 1;
    let hpHeal = 0;

    if (prio === "deck") {
      fireReduce = 2;
      if (ship.fireLevel <= 1 && ship.deckCooldown > 0) {
        ship.deckCooldown = Math.max(0, ship.deckCooldown - 1);
        if (ship.deckCooldown === 0 && ship.fireLevel === 0) ship.deckReady = true;
      }
    } else if (prio === "engine") {
      floodReduce = 2;
      hpHeal = 2;
    } else if (prio === "guns") {
      hpHeal = 3;
      fireReduce = 1;
    } else {
      // auto
      if (ship.floodLevel >= ship.fireLevel) {
        floodReduce = 2;
      } else {
        fireReduce = 2;
      }
      hpHeal = 2;
    }

    if (ship.fireLevel > 0) {
      ship.fireLevel = Math.max(0, ship.fireLevel - fireReduce);
    }
    if (ship.floodLevel > 0) {
      ship.floodLevel = Math.max(0, ship.floodLevel - floodReduce);
    }

    // 残存浸水・火災による継続被害
    const dot = ship.floodLevel * 2 + ship.fireLevel * 1;
    if (dot > 0) {
      applyDamageToShip(ship, dot, "USN", "火災・浸水被害");
    } else if (hpHeal > 0 && ship.hp < ship.maxHp) {
      ship.hp = Math.min(ship.maxHp, ship.hp + hpHeal);
    }
  }

  // 敵艦の火災・浸水軽減
  for (const { ship } of getAllIjnShips()) {
    if (ship.hp <= 0) continue;
    if (ship.fireLevel > 0) ship.fireLevel = Math.max(0, ship.fireLevel - 1);
    if (ship.floodLevel > 0) ship.floodLevel = Math.max(0, ship.floodLevel - 1);
  }
}

/* 勝利判定チェック */
function evaluateVictoryCondition() {
  if (gameState.victoryState) return gameState.victoryState;

  const ijnAlive = getAllIjnShips().filter((x) => x.ship.hp > 0);
  const usnAlive = getAllUsnShips().filter((x) => x.ship.hp > 0);

  const ijnCarriersAlive = ijnAlive.filter((x) => x.ship.cls === "CV" || x.ship.cls === "CVL").length;
  const usnCarriersAlive = usnAlive.filter((x) => x.ship.cls === "CV" || x.ship.cls === "CVL").length;

  if (ijnCarriersAlive === 0 && ijnAlive.length <= 2) {
    gameState.victoryState = "USN_WIN";
    appendLog("phase", "【作戦勝利】日本軍機動部隊・主力艦隊は甚大な損害を受け、作戦目標を達成しました（USN 勝利）。");
  } else if (usnCarriersAlive === 0 || usnAlive.length === 0) {
    gameState.victoryState = "IJN_WIN";
    appendLog("phase", "【作戦敗北】味方空母戦力または主力艦隊が喪失しました（IJN 勝利）。");
  } else if (gameState.turn >= 12) {
    gameState.victoryState = usnCarriersAlive >= ijnCarriersAlive ? "USN_WIN" : "DRAW";
    appendLog("phase", `【作戦終了】第12ターン終了（04:00）— 判定：${gameState.victoryState === "USN_WIN" ? "USN 優勢勝利" : "戦術引き分け"}。`);
  }

  return gameState.victoryState;
}

/* 1ターン進行（5フェイズ順次実行） */
function advanceTurn() {
  if (gameState.victoryState) {
    showToast("作戦は終了しています。リセットで再開できます。");
    renderAll();
    return;
  }

  const nextTurn = gameState.turn + 1;
  const nextClock = gameState.clockHours + MAP_BOUNDS.turnHours;

  appendLog(
    "phase",
    `━━━━ 第${nextTurn}ターン（${getDayLabel(nextTurn)} ${formatClock(nextClock)}）作戦フェイズ開始 ━━━━`,
    nextTurn,
    formatClock(nextClock)
  );

  // Phase 1: 索敵・艦隊移動・甲板準備
  gameState.selectedPhasePreview = "SCOUT_MOVE";
  planAndExecuteScouting();
  stepFleetMovement();
  updateCarrierDecks();

  // Phase 2: 航空戦・CAP迎撃
  gameState.selectedPhasePreview = "AIR_STRIKE";
  phase2AirStrike();

  // Phase 3 & 4: 砲雷撃戦
  gameState.selectedPhasePreview = "SURFACE";
  phase3And4SurfaceCombat();

  // Phase 5: 応急工作・損害処理
  gameState.selectedPhasePreview = "DAMAGE_CTRL";
  phase5DamageControl();

  gameState.turn = nextTurn;
  gameState.clockHours = nextClock;
  gameState.selectedPhasePreview = "PLANNING";

  evaluateVictoryCondition();
  renderAll();
}
