/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   艦隊管理・空母甲板運用・索敵計画・敵移動/航空（js/fleet.js）
   ============================================================================ */

function setActiveUsnTf(tfId) {
  if (!findUsnTf(tfId)) return;
  gameState.commandMode.activeTfId = tfId;
  renderAll();
}

function setTfDoctrine(tfId, doctrine) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  tf.doctrine = doctrine;
  if (doctrine === "AGGRESSIVE") {
    tf.capAllocation = 0.25;
  } else if (doctrine === "DEFENSIVE") {
    tf.capAllocation = 0.55;
  } else {
    tf.capAllocation = 0.35;
  }
  appendLog("intel", `【指揮方針】${tf.code}（${tf.name}）の方針を「${getDoctrineLabel(doctrine)}」に変更。`);
  renderAll();
}

function getDoctrineLabel(doc) {
  switch (doc) {
    case "AGGRESSIVE": return "積極攻勢";
    case "DEFENSIVE": return "防空重視";
    default: return "均衡運用";
  }
}

function setTfCapAllocation(tfId, ratio) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  tf.capAllocation = Math.max(0, Math.min(0.85, Number(ratio) || 0));
  renderAll();
}

function setTfStrikeTarget(tfId, targetId) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  tf.strikeTargetId = targetId || null;
  const target = findIjnTf(targetId);
  if (target) {
    appendLog("intel", `【攻撃指定】${tf.code} の攻撃目標を「${target.code}」に設定。`);
  }
  renderAll();
}

function setShipRepairPriority(shipId, prio) {
  const found = findShipById(shipId);
  if (!found) return;
  found.ship.repairPriority = prio;
  appendLog("intel", `【応急指示】${found.ship.name} の優先修復区画を「${getRepairPriorityLabel(prio)}」に設定。`);
  renderAll();
}

function togglePlotMoveMode(tfId) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  gameState.commandMode.activeTfId = tf.id;
  gameState.commandMode.strikeTargetId = null;
  if (gameState.commandMode.plotMoveTfId === tf.id) {
    gameState.commandMode.plotMoveTfId = null;
    showToast("針路プロットを解除しました");
  } else {
    gameState.commandMode.plotMoveTfId = tf.id;
    showToast(`${tf.code} の移動先を海図上でタップ/クリックしてください`);
  }
  renderAll();
}

function clearTfWaypoint(tfId) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  tf.waypoint = null;
  if (gameState.commandMode.plotMoveTfId === tf.id) {
    gameState.commandMode.plotMoveTfId = null;
  }
  appendLog("intel", `【針路解除】${tf.code} の指定ウェイポイントを解除。`);
  renderAll();
}

function applyWaypointToTf(tfId, worldPos) {
  const tf = findUsnTf(tfId);
  if (!tf) return;
  const clamped = clampToMap(worldPos, 10);
  tf.waypoint = { x: Math.round(clamped.x * 10) / 10, y: Math.round(clamped.y * 10) / 10 };
  tf.headingDeg = Math.round(bearingDeg(tf, tf.waypoint));
  gameState.commandMode.plotMoveTfId = null;
  appendLog(
    "intel",
    `【針路指定】${tf.code} を (${tf.waypoint.x.toFixed(0)}, ${tf.waypoint.y.toFixed(0)}) 針路${tf.headingDeg}°へ回頭指示。`
  );
  renderAll();
}

/* 索敵計画の実行（ターン内フェイズ1から呼び出し） */
function planAndExecuteScouting() {
  gameState.scoutVectors = [];

  for (const tf of gameState.usnTaskForces) {
    const aliveShips = tf.ships.filter((s) => s.hp > 0);
    if (aliveShips.length === 0) continue;

    // 偵察半径：空母機や偵察能力、陣形から算出
    const hasCarrier = aliveShips.some((s) => s.cls === "CV" || s.cls === "CVL");
    const scoutRange = hasCarrier ? 195 : 125;

    for (const enemy of gameState.ijnTaskForces) {
      const aliveEnemy = enemy.ships.filter((s) => s.hp > 0);
      if (aliveEnemy.length === 0) continue;

      const dist = distanceNM(tf, enemy);
      const effectiveRange = scoutRange + (tf.doctrine === "AGGRESSIVE" ? 20 : 0);

      if (dist <= effectiveRange) {
        const prevLevel = enemy.detectionLevel;
        enemy.detectionLevel = dist <= effectiveRange * 0.65 ? 2 : Math.max(prevLevel, 1);
        enemy.lastSeenTurn = gameState.turn;

        gameState.scoutVectors.push({
          fromX: tf.x,
          fromY: tf.y,
          toX: enemy.x,
          toY: enemy.y,
          detected: true
        });

        if (enemy.detectionLevel === 2 && prevLevel < 2) {
          appendLog(
            "intel",
            `【索敵確認】${tf.code} が「${enemy.code}（${enemy.name}）」を完全捕捉（距離 ${dist.toFixed(0)}NM）。`
          );
        } else if (enemy.detectionLevel >= 1 && prevLevel === 0) {
          appendLog(
            "intel",
            `【哨戒接触】${tf.code} が北方海域に敵影（${enemy.code} 推定）を初探知（距離 ${dist.toFixed(0)}NM）。`
          );
        }
      } else if (enemy.detectionLevel === 2 && gameState.turn - enemy.lastSeenTurn >= 2) {
        enemy.detectionLevel = 1;
      }
    }
  }

  // ガダルカナル飛行場からの哨戒支援
  const gadal = LANDMASSES.find((l) => l.id === "guadalcanal");
  if (gadal && gadal.airfield) {
    for (const enemy of gameState.ijnTaskForces) {
      if (enemy.ships.every((s) => s.hp <= 0)) continue;
      const d = distanceNM(gadal.airfield, enemy);
      if (d <= gadal.airfield.rangeNM * 0.75) {
        if (enemy.detectionLevel < 2) {
          enemy.detectionLevel = 2;
          enemy.lastSeenTurn = gameState.turn;
          appendLog("intel", `【ヘンダーソン飛行場哨戒】陸上偵察機が「${enemy.code}」の位置を確定通報。`);
        }
      }
    }
  }
}

/* 艦隊移動（味方・敵共通ステップ） */
function stepFleetMovement() {
  const hours = MAP_BOUNDS.turnHours;

  // 味方TF移動
  for (const tf of gameState.usnTaskForces) {
    const alive = tf.ships.filter((s) => s.hp > 0);
    if (alive.length === 0) continue;

    // 損傷艦による速力低下反映
    const heavyPenalty = alive.some((s) => s.hp / s.maxHp <= 0.35 || s.floodLevel >= 2) ? 0.72 : 1.0;
    const stepNM = tf.speedKt * hours * heavyPenalty;

    if (tf.waypoint) {
      const res = moveToward(tf, tf.waypoint, stepNM);
      tf.headingDeg = Math.round(bearingDeg(tf, res));
      tf.x = res.x;
      tf.y = res.y;
      if (res.arrived) {
        tf.waypoint = null;
        appendLog("intel", `【針路到達】${tf.code} が指定ウェイポイントへ到達。`);
      }
    } else {
      // 目標追尾または現在針路前進
      const target = findIjnTf(tf.strikeTargetId);
      if (target && tf.doctrine === "AGGRESSIVE" && target.ships.some((s) => s.hp > 0)) {
        const d = distanceNM(tf, target);
        if (d > 95) {
          const res = moveToward(tf, target, stepNM * 0.85);
          tf.headingDeg = Math.round(bearingDeg(tf, res));
          tf.x = res.x;
          tf.y = res.y;
        }
      } else {
        const rad = ((tf.headingDeg || 0) * Math.PI) / 180;
        const nextPos = clampToMap({
          x: tf.x + Math.sin(rad) * stepNM * 0.55,
          y: tf.y - Math.cos(rad) * stepNM * 0.55
        });
        tf.x = nextPos.x;
        tf.y = nextPos.y;
      }
    }
  }

  // 敵TF移動（南下・ガダルカナル方面へ圧迫）
  for (const enemy of gameState.ijnTaskForces) {
    const alive = enemy.ships.filter((s) => s.hp > 0);
    if (alive.length === 0) continue;

    const stepNM = enemy.speedKt * hours * 0.78;
    const goal = enemy.id === "IJN_CONVOY" ? { x: 12, y: -18 } : { x: 8, y: -55 };
    const res = moveToward(enemy, goal, stepNM);
    enemy.headingDeg = Math.round(bearingDeg(enemy, res));
    enemy.x = res.x;
    enemy.y = res.y;
  }
}

/* 空母甲板クールダウン・発着艦準備更新 */
function updateCarrierDecks() {
  for (const tf of gameState.usnTaskForces) {
    for (const ship of tf.ships) {
      if (ship.cls !== "CV" && ship.cls !== "CVL") continue;
      if (ship.hp <= 0) {
        ship.deckReady = false;
        continue;
      }
      if (ship.fireLevel >= 2) {
        ship.deckReady = false;
        ship.deckCooldown = Math.max(ship.deckCooldown, 1);
        continue;
      }
      if (ship.deckCooldown > 0) {
        ship.deckCooldown -= 1;
        ship.deckReady = ship.deckCooldown <= 0;
      } else {
        ship.deckReady = true;
      }
    }
  }
}
