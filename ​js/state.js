/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   状態管理・幾何計算・偵察インテル・フェイズログ（js/state.js）
   ============================================================================ */

let gameState = createInitialScenarioState();

function resetScenarioState() {
  gameState = createInitialScenarioState();
  return gameState;
}

function formatClock(hoursFloat) {
  const totalMinutes = Math.round(hoursFloat * 60);
  const norm = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
  const hh = String(Math.floor(norm / 60)).padStart(2, "0");
  const mm = String(norm % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function getDayLabel(turn) {
  const dayOffset = Math.floor(((turn - 1) * MAP_BOUNDS.turnHours + 6) / 24);
  return `8月${24 + dayOffset}日`;
}

function appendLog(type, text, turnOverride = null, timeOverride = null) {
  const t = turnOverride !== null ? turnOverride : gameState.turn;
  const tm = timeOverride !== null ? timeOverride : formatClock(gameState.clockHours);
  gameState.logs.unshift({
    id: gameState.nextLogId++,
    turn: t,
    time: tm,
    type,
    text
  });
  if (gameState.logs.length > 180) {
    gameState.logs.length = 180;
  }
}

/* 幾何計算ヘルパー */
function distanceNM(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

function bearingDeg(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  // +x: 東(90°), -y: 北(0°)
  const rad = Math.atan2(dx, -dy);
  const deg = (rad * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function moveToward(pos, target, maxStepNM) {
  const dist = distanceNM(pos, target);
  if (dist <= maxStepNM || dist < 1e-6) {
    return { x: target.x, y: target.y, arrived: true };
  }
  const ratio = maxStepNM / dist;
  return {
    x: pos.x + (target.x - pos.x) * ratio,
    y: pos.y + (target.y - pos.y) * ratio,
    arrived: false
  };
}

function clampToMap(pos, margin = 12) {
  return {
    x: Math.max(MAP_BOUNDS.minX + margin, Math.min(MAP_BOUNDS.maxX - margin, pos.x)),
    y: Math.max(MAP_BOUNDS.minY + margin, Math.min(MAP_BOUNDS.maxY - margin, pos.y))
  };
}

function getAllUsnShips() {
  const list = [];
  for (const tf of gameState.usnTaskForces) {
    for (const ship of tf.ships) {
      list.push({ tf, ship });
    }
  }
  return list;
}

function getAllIjnShips() {
  const list = [];
  for (const tf of gameState.ijnTaskForces) {
    for (const ship of tf.ships) {
      list.push({ tf, ship });
    }
  }
  return list;
}

function findShipById(shipId) {
  for (const tf of gameState.usnTaskForces) {
    const s = tf.ships.find((sh) => sh.id === shipId);
    if (s) return { side: "USN", tf, ship: s };
  }
  for (const tf of gameState.ijnTaskForces) {
    const s = tf.ships.find((sh) => sh.id === shipId);
    if (s) return { side: "IJN", tf, ship: s };
  }
  return null;
}

function findUsnTf(tfId) {
  return gameState.usnTaskForces.find((t) => t.id === tfId) || null;
}

function findIjnTf(tfId) {
  return gameState.ijnTaskForces.find((t) => t.id === tfId) || null;
}

function getActiveUsnTf() {
  const curId = gameState.commandMode.activeTfId || "TF16";
  return findUsnTf(curId) || gameState.usnTaskForces[0];
}

function isShipOperational(ship) {
  return ship.hp > 0;
}

function getShipConditionLabel(ship) {
  if (ship.hp <= 0) return { text: "撃沈", cls: "badge-crit" };
  const ratio = ship.hp / ship.maxHp;
  if (ratio <= 0.35 || ship.floodLevel >= 2) return { text: "大破", cls: "badge-crit" };
  if (ratio <= 0.7 || ship.fireLevel >= 1 || ship.floodLevel >= 1) return { text: "中破/損傷", cls: "badge-warn" };
  return { text: "健在", cls: "badge-ok" };
}

function getTotalAircraftCount(ships, roleFilter = null) {
  let total = 0;
  for (const ship of ships) {
    if (ship.hp <= 0 || !Array.isArray(ship.wings)) continue;
    for (const w of ship.wings) {
      const info = AIRCRAFT_TYPES[w.type];
      if (!info) continue;
      if (!roleFilter || info.role === roleFilter) {
        total += Math.max(0, w.count);
      }
    }
  }
  return total;
}

function getRepairPriorityLabel(prio) {
  switch (prio) {
    case "deck": return "飛行甲板優先";
    case "engine": return "機関・舵優先";
    case "guns": return "主砲・火器優先";
    default: return "自動優先";
  }
}
