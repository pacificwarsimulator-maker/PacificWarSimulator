/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   CICシェルDOM生成・左右パネル描画・詳細モーダル（js/ui.js）
   ============================================================================ */

let toastTimer = null;

function showToast(message) {
  let el = document.getElementById("cic-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "cic-toast";
    el.className = "toast-banner";
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2400);
}

function buildShellDom() {
  const app = document.getElementById("app");
  if (!app) return;

  app.innerHTML = [
    '<header id="top-bar">',
    '  <div class="brand-group">',
    '    <span class="brand-badge">SOLOMON CIC</span>',
    '    <span class="brand-title">第二次ソロモン海戦 戦術シミュレーション</span>',
    '    <span class="ver-pill" id="ui-version-badge">' + CIC_VERSION + "</span>",
    "  </div>",
    '  <div class="status-strip">',
    '    <span class="status-chip"><span class="lbl">TURN</span><strong id="ui-turn">1</strong></span>',
    '    <span class="status-chip"><span class="lbl">TIME</span><strong id="ui-clock">8月24日 06:00</strong></span>',
    '    <span class="status-chip"><span class="lbl">PHASE</span><strong id="ui-phase">PLANNING</strong></span>',
    '    <span class="status-chip" id="ui-victory-chip" style="display:none;"><strong id="ui-victory-text"></strong></span>',
    "  </div>",
    '  <div class="top-actions">',
    '    <div class="mobile-drawer-btns">',
    '      <button type="button" class="btn-sm" id="btn-toggle-left">味方/索敵</button>',
    '      <button type="button" class="btn-sm" id="btn-toggle-right">敵/ログ</button>',
    "    </div>",
    '    <button type="button" class="btn-sm" id="btn-help-modal">作戦要綱</button>',
    '    <button type="button" class="btn-sm btn-amber" id="btn-reset-sim">初期化</button>',
    "  </div>",
    "</header>",
    '<main id="workspace">',
    '  <aside id="left-panel" class="side-panel">',
    '    <section class="panel-section" id="tf-control-section">',
    '      <div class="section-header">',
    '        <span class="title-main">⚓ 味方機動部隊・指揮</span>',
    '        <span class="badge badge-usn">USN</span>',
    "      </div>",
    '      <div class="tf-tabs" id="tf-tabs"></div>',
    '      <div class="tf-summary-box" id="tf-summary-box"></div>',
    "    </section>",
    '    <section class="panel-section" id="scout-plan-section">',
    '      <div class="section-header">',
    '        <span class="title-main">📡 索敵・CAP・攻撃計画</span>',
    '        <span id="ui-cap-readout" class="badge badge-usn">CAP 35%</span>',
    "      </div>",
    '      <div class="search-row">',
    '        <input type="range" id="cap-slider" min="0" max="80" step="5" value="35" />',
    '        <button type="button" class="btn-sm" id="btn-scout-now">即応索敵</button>',
    "      </div>",
    '      <div class="tf-stat-row">',
    "        <span>攻撃目標指定:</span>",
    '        <select id="strike-target-select" style="background:var(--bg-void);color:var(--text-main);border:1px solid var(--border-dim);border-radius:4px;padding:2px 6px;font-size:11px;"></select>',
    "      </div>",
    "    </section>",
    '    <section class="panel-section" id="ship-list-section">',
    '      <div class="section-header">',
    '        <span class="title-main">🚢 所属艦艇一覧</span>',
    '        <span id="ui-ship-count" style="font-family:var(--font-mono);font-size:11px;color:var(--text-dim);">0隻</span>',
    "      </div>",
    '      <div class="ship-list" id="ship-list"></div>',
    "    </section>",
    "  </aside>",
    '  <section id="center-stage">',
    '    <canvas id="tactical-canvas"></canvas>',
    '    <div class="map-overlay-tl">',
    '      <span class="map-hud-pill" id="hud-mode-pill">待機中：海図操作可</span>',
    '      <span class="map-hud-pill" id="hud-coords-pill">POS: 0.0N, 0.0E | ZOOM 1.0x</span>',
    "    </div>",
    '    <div class="map-overlay-tr">',
    '      <button type="button" class="btn-sm" id="btn-zoom-in">＋ 拡大</button>',
    '      <button type="button" class="btn-sm" id="btn-zoom-out">－ 縮小</button>',
    '      <button type="button" class="btn-sm" id="btn-zoom-reset">中心戻し</button>',
    '      <button type="button" class="btn-sm active-toggle" id="btn-toggle-grid">経緯度線</button>',
    '      <button type="button" class="btn-sm active-toggle" id="btn-toggle-ranges">行動圏</button>',
    "    </div>",
    '    <div class="map-overlay-bl">',
    '      <div class="legend-strip">',
    '        <span class="legend-item"><span class="legend-dot" style="background:#38bdf8;"></span>味方TF</span>',
    '        <span class="legend-item"><span class="legend-dot" style="background:#fb7185;"></span>敵接触(確認/推定)</span>',
    '        <span class="legend-item"><span class="legend-dot" style="background:#f59e0b;"></span>針路/空爆線</span>',
    '        <span class="legend-item"><span class="legend-dot" style="background:#10b981;"></span>島嶼/飛行場</span>',
    "      </div>",
    "    </div>",
    "  </section>",
    '  <aside id="right-panel" class="side-panel">',
    '    <section class="panel-section">',
    '      <div class="section-header">',
    '        <span class="title-main">🎯 敵接触インテル</span>',
    '        <span class="badge badge-ijn">IJN</span>',
    "      </div>",
    '      <div id="enemy-intel-list" style="display:flex;flex-direction:column;gap:5px;"></div>',
    "    </section>",
    '    <section class="panel-section">',
    '      <div class="section-header">',
    '        <span class="title-main">✈️ 航空戦力サマリ</span>',
    '        <span id="ui-air-summary-badge" class="badge badge-usn">CV健在</span>',
    "      </div>",
    '      <div id="air-summary-box" style="font-family:var(--font-mono);font-size:11px;display:flex;flex-direction:column;gap:4px;"></div>',
    "    </section>",
    '    <section class="panel-section" style="flex:1;min-height:140px;">',
    '      <div class="section-header">',
    '        <span class="title-main">📜 CIC 戦術ログ</span>',
    '        <button type="button" class="btn-sm" id="btn-clear-old-logs">整理</button>',
    "      </div>",
    '      <div class="log-list" id="log-list"></div>',
    "    </section>",
    "  </aside>",
    "</main>",
    '<footer id="bottom-bar">',
    '  <div class="bottom-group">',
    '    <button type="button" class="btn-sm btn-primary" id="btn-plot-move">🧭 針路プロット</button>',
    '    <button type="button" class="btn-sm" id="btn-clear-wp">針路解除</button>',
    '    <button type="button" class="btn-sm" id="btn-focus-tf">自艦隊へ移動</button>',
    "  </div>",
    '  <div class="bottom-group">',
    '    <button type="button" class="btn-combat" id="btn-advance-turn">⏭ ターン進行（2時間）</button>',
    "  </div>",
    "</footer>",
    '<div class="modal-backdrop" id="detail-modal">',
    '  <div class="modal-card">',
    '    <div class="modal-header">',
    '      <strong id="modal-title">艦艇詳細</strong>',
    '      <button type="button" class="btn-sm" id="btn-close-modal">✕ 閉じる</button>',
    "    </div>",
    '    <div class="modal-body" id="modal-body"></div>',
    '    <div class="modal-footer">',
    '      <button type="button" class="btn-sm btn-primary" id="btn-modal-ok">確定</button>',
    "    </div>",
    "  </div>",
    "</div>"
  ].join("");

  bindUiEvents();
}

function bindUiEvents() {
  document.getElementById("btn-toggle-left")?.addEventListener("click", function () {
    document.getElementById("left-panel")?.classList.toggle("mobile-open");
    document.getElementById("right-panel")?.classList.remove("mobile-open");
  });

  document.getElementById("btn-toggle-right")?.addEventListener("click", function () {
    document.getElementById("right-panel")?.classList.toggle("mobile-open");
    document.getElementById("left-panel")?.classList.remove("mobile-open");
  });

  document.getElementById("btn-reset-sim")?.addEventListener("click", function () {
    resetScenarioState();
    showToast("シナリオを初期状態（8月24日 06:00）へリセットしました");
    renderAll();
  });

  document.getElementById("btn-help-modal")?.addEventListener("click", function () {
    openHelpModal();
  });

  document.getElementById("btn-close-modal")?.addEventListener("click", closeModal);
  document.getElementById("btn-modal-ok")?.addEventListener("click", closeModal);
  document.getElementById("detail-modal")?.addEventListener("click", function (e) {
    if (e.target.id === "detail-modal") closeModal();
  });

  document.getElementById("cap-slider")?.addEventListener("input", function (e) {
    const tf = getActiveUsnTf();
    if (!tf) return;
    setTfCapAllocation(tf.id, Number(e.target.value) / 100);
  });

  document.getElementById("btn-scout-now")?.addEventListener("click", function () {
    planAndExecuteScouting();
    showToast("哨戒・索敵レーンを更新しました");
    renderAll();
  });

  document.getElementById("strike-target-select")?.addEventListener("change", function (e) {
    const tf = getActiveUsnTf();
    if (!tf) return;
    setTfStrikeTarget(tf.id, e.target.value);
  });

  document.getElementById("btn-plot-move")?.addEventListener("click", function () {
    const tf = getActiveUsnTf();
    if (!tf) return;
    closeMobileDrawers();
    togglePlotMoveMode(tf.id);
  });

  document.getElementById("btn-clear-wp")?.addEventListener("click", function () {
    const tf = getActiveUsnTf();
    if (!tf) return;
    clearTfWaypoint(tf.id);
  });

  document.getElementById("btn-focus-tf")?.addEventListener("click", function () {
    const tf = getActiveUsnTf();
    if (!tf) return;
    gameState.camera.x = tf.x;
    gameState.camera.y = tf.y;
    closeMobileDrawers();
    showToast(tf.code + " を海図中央に表示しました");
    renderAll();
  });

  document.getElementById("btn-advance-turn")?.addEventListener("click", function () {
    closeMobileDrawers();
    advanceTurn();
  });

  document.getElementById("btn-zoom-in")?.addEventListener("click", function () {
    gameState.camera.zoom = Math.min(2.6, +(gameState.camera.zoom * 1.2).toFixed(2));
    renderCanvasOnly();
    updateHudPills();
  });

  document.getElementById("btn-zoom-out")?.addEventListener("click", function () {
    gameState.camera.zoom = Math.max(0.55, +(gameState.camera.zoom / 1.2).toFixed(2));
    renderCanvasOnly();
    updateHudPills();
  });

  document.getElementById("btn-zoom-reset")?.addEventListener("click", function () {
    gameState.camera.x = -10;
    gameState.camera.y = -45;
    gameState.camera.zoom = 1.0;
    renderCanvasOnly();
    updateHudPills();
  });

  document.getElementById("btn-toggle-grid")?.addEventListener("click", function (e) {
    gameState.camera.showGrid = !gameState.camera.showGrid;
    e.currentTarget.classList.toggle("active-toggle", gameState.camera.showGrid);
    renderCanvasOnly();
  });

  document.getElementById("btn-toggle-ranges")?.addEventListener("click", function (e) {
    gameState.camera.showRanges = !gameState.camera.showRanges;
    e.currentTarget.classList.toggle("active-toggle", gameState.camera.showRanges);
    renderCanvasOnly();
  });

  document.getElementById("btn-clear-old-logs")?.addEventListener("click", function () {
    if (gameState.logs.length > 25) {
      gameState.logs.length = 25;
      showToast("古いログを整理しました（直近25件保持）");
      renderLogs();
    }
  });
}

function closeMobileDrawers() {
  document.getElementById("left-panel")?.classList.remove("mobile-open");
  document.getElementById("right-panel")?.classList.remove("mobile-open");
}

function openModal(title, bodyHtml) {
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  const backdrop = document.getElementById("detail-modal");
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = bodyHtml;
  if (backdrop) backdrop.classList.add("open");
}

function closeModal() {
  document.getElementById("detail-modal")?.classList.remove("open");
}

function openShipDetailModal(shipId) {
  const found = findShipById(shipId);
  if (!found) return;
  const side = found.side;
  const tf = found.tf;
  const ship = found.ship;
  const cond = getShipConditionLabel(ship);
  const hpPct = Math.round((ship.hp / ship.maxHp) * 100);

  let wingsHtml = '<div style="color:var(--text-dim);font-size:11px;">搭載航空隊なし</div>';
  if (Array.isArray(ship.wings) && ship.wings.length > 0) {
    const rows = ship.wings
      .map(function (w) {
        const info = AIRCRAFT_TYPES[w.type] || { name: w.type, roleJa: "-", combatRadiusNM: "-" };
        return (
          "<tr>" +
          "<td><strong>" + info.name + "</strong></td>" +
          "<td>" + info.roleJa + "</td>" +
          '<td style="font-family:var(--font-mono);">' + w.count + " / " + w.maxCount + "</td>" +
          '<td style="font-family:var(--font-mono);">' + info.combatRadiusNM + "NM</td>" +
          "</tr>"
        );
      })
      .join("");
    wingsHtml =
      '<table class="cic-table"><thead><tr><th>機種</th><th>種別</th><th>機数</th><th>航続</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>";
  }

  let prioSelectorHtml = "";
  if (side === "USN") {
    const prios = ["auto", "deck", "engine", "guns"];
    const btns = prios
      .map(function (p) {
        const active = (ship.repairPriority || "auto") === p ? "active-toggle" : "";
        return (
          '<button type="button" class="btn-sm ' +
          active +
          '" onclick="setShipRepairPriority(\'' +
          ship.id +
          "','" +
          p +
          "');openShipDetailModal('" +
          ship.id +
          "');\">" +
          getRepairPriorityLabel(p) +
          "</button>"
        );
      })
      .join("");
    prioSelectorHtml =
      '<div style="background:var(--bg-card);border:1px solid var(--border-dim);border-radius:5px;padding:8px;">' +
      '<div style="font-size:11px;font-weight:700;color:var(--text-dim);margin-bottom:6px;">優先修復区画指示（応急工作）</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
      btns +
      "</div></div>";
  }

  const deckStatus =
    ship.cls === "CV" || ship.cls === "CVL"
      ? ship.deckReady
        ? "発艦可能"
        : "整備中(" + ship.deckCooldown + "T)"
      : "対象外";

  const html =
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
    "<div>" +
    '<span class="badge ' + (side === "USN" ? "badge-usn" : "badge-ijn") + '">' + side + "</span>" +
    '<strong style="font-size:15px;margin-left:4px;">' + ship.name + "</strong>" +
    '<span style="color:var(--text-dim);font-size:12px;">（' + ship.clsJa + " / " + tf.code + "）</span>" +
    "</div>" +
    '<span class="badge ' + cond.cls + '">' + cond.text + "</span>" +
    "</div>" +
    '<div class="detail-grid">' +
    '<div class="detail-box"><span class="k">耐久力 (HP)</span><span class="v">' + ship.hp + " / " + ship.maxHp + " (" + hpPct + "%)</span></div>" +
    '<div class="detail-box"><span class="k">対空火力 (AA)</span><span class="v">' + ship.aa + "</span></div>" +
    '<div class="detail-box"><span class="k">主砲火力</span><span class="v">' + ship.gunPower + "</span></div>" +
    '<div class="detail-box"><span class="k">雷装火力</span><span class="v">' + ship.torpPower + "</span></div>" +
    '<div class="detail-box"><span class="k">火災 / 浸水</span><span class="v">火' + ship.fireLevel + " / 浸" + ship.floodLevel + "</span></div>" +
    '<div class="detail-box"><span class="k">甲板状態</span><span class="v">' + deckStatus + "</span></div>" +
    "</div>" +
    prioSelectorHtml +
    '<div><div style="font-size:11px;font-weight:700;color:var(--text-dim);margin-bottom:5px;">搭載航空隊</div>' +
    wingsHtml +
    "</div>";

  openModal(ship.name + " — 艦艇・航空データ", html);
}

function openHelpModal() {
  const html =
    '<div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">' +
    "<p><strong>第二次ソロモン海戦（1942年8月24日）</strong>を舞台とした戦術シミュレーションCICです。</p>" +
    '<ul style="padding-left:18px;display:flex;flex-direction:column;gap:4px;">' +
    "<li><strong>針路プロット：</strong>左または下部バーの「🧭 針路プロット」を押し、海図上の目標地点をタップ/クリックして移動針路を指定します。</li>" +
    "<li><strong>CAP・攻撃目標：</strong>CAP比率スライダーで防空戦闘機残置率を調整し、攻撃目標の敵部隊を選択します。</li>" +
    "<li><strong>艦艇詳細：</strong>各艦名をクリックすると、搭載機数や火災/浸水、優先修復区画を確認できます。</li>" +
    "<li><strong>ターン進行：</strong>1ターン＝2時間。索敵・移動→航空戦→砲雷撃戦→応急工作の順で処理されます。</li>" +
    "</ul></div>";
  openModal("SOLOMON CIC 作戦要綱", html);
}

function updateHudPills() {
  const turnEl = document.getElementById("ui-turn");
  const clockEl = document.getElementById("ui-clock");
  const phaseEl = document.getElementById("ui-phase");
  const verEl = document.getElementById("ui-version-badge");
  const vicChip = document.getElementById("ui-victory-chip");
  const vicText = document.getElementById("ui-victory-text");
  const modePill = document.getElementById("hud-mode-pill");
  const coordsPill = document.getElementById("hud-coords-pill");

  if (verEl) verEl.textContent = CIC_VERSION;
  if (turnEl) turnEl.textContent = String(gameState.turn);
  if (clockEl) clockEl.textContent = getDayLabel(gameState.turn) + " " + formatClock(gameState.clockHours);
  if (phaseEl) phaseEl.textContent = gameState.selectedPhasePreview || "PLANNING";

  if (vicChip && vicText) {
    if (gameState.victoryState) {
      vicChip.style.display = "inline-flex";
      vicText.textContent =
        gameState.victoryState === "USN_WIN"
          ? "USN 勝利"
          : gameState.victoryState === "IJN_WIN"
          ? "IJN 勝利"
          : "引き分け";
    } else {
      vicChip.style.display = "none";
    }
  }

  const tf = getActiveUsnTf();
  if (modePill && tf) {
    if (gameState.commandMode.plotMoveTfId) {
      modePill.textContent = "🧭 " + gameState.commandMode.plotMoveTfId + " の針路指定中（海図をタップ）";
    } else {
      modePill.textContent = "指揮中: " + tf.code + "（" + tf.name + "）";
    }
  }

  if (coordsPill) {
    const xLabel = gameState.camera.x >= 0 ? gameState.camera.x.toFixed(0) + "E" : Math.abs(gameState.camera.x).toFixed(0) + "W";
    const yLabel = gameState.camera.y >= 0 ? gameState.camera.y.toFixed(0) + "S" : Math.abs(gameState.camera.y).toFixed(0) + "N";
    coordsPill.textContent = "CENTER: " + yLabel + ", " + xLabel + " | " + gameState.camera.zoom.toFixed(1) + "x";
  }
}

function renderLeftPanel() {
  const activeTf = getActiveUsnTf();
  if (!activeTf) return;

  const tabsEl = document.getElementById("tf-tabs");
  if (tabsEl) {
    tabsEl.innerHTML = gameState.usnTaskForces
      .map(function (tf) {
        const isAct = tf.id === activeTf.id ? "active" : "";
        const aliveCnt = tf.ships.filter(function (s) { return s.hp > 0; }).length;
        return (
          '<div class="tf-tab ' + isAct + '" onclick="setActiveUsnTf(\'' + tf.id + "')\">" +
          '<span class="tf-code">' + tf.code + "</span>" +
          '<span class="tf-sub">' + tf.name.slice(0, 7) + " (" + aliveCnt + "隻)</span>" +
          "</div>"
        );
      })
      .join("");
  }

  const sumEl = document.getElementById("tf-summary-box");
  if (sumEl) {
    const wpText = activeTf.waypoint
      ? "(" + activeTf.waypoint.x.toFixed(0) + ", " + activeTf.waypoint.y.toFixed(0) + ")"
      : "なし（針路維持）";
    const docs = ["AGGRESSIVE", "BALANCED", "DEFENSIVE"];
    const docBtns = docs
      .map(function (doc) {
        const act = activeTf.doctrine === doc ? "active" : "";
        return (
          '<button type="button" class="btn-sm order-btn ' + act + '" onclick="setTfDoctrine(\'' +
          activeTf.id + "','" + doc + "')\">" + getDoctrineLabel(doc) + "</button>"
        );
      })
      .join("");

    sumEl.innerHTML =
      '<div style="font-weight:700;font-size:12px;color:#e6f2ff;">' + activeTf.name + "</div>" +
      '<div class="tf-stat-row"><span>司令官: ' + activeTf.commander + "</span><span>速力 " + activeTf.speedKt + "kt / 針路 " + activeTf.headingDeg + "°</span></div>" +
      '<div class="tf-stat-row"><span>座標: (' + activeTf.x.toFixed(0) + ", " + activeTf.y.toFixed(0) + ")</span><span>WP: " + wpText + "</span></div>" +
      '<div class="order-btn-group" style="margin-top:2px;">' + docBtns + "</div>";
  }

  const capPct = Math.round((activeTf.capAllocation || 0.35) * 100);
  const sliderEl = document.getElementById("cap-slider");
  const capBadge = document.getElementById("ui-cap-readout");
  if (sliderEl) sliderEl.value = String(capPct);
  if (capBadge) capBadge.textContent = "CAP " + capPct + "%";

  const selEl = document.getElementById("strike-target-select");
  if (selEl) {
    selEl.innerHTML = gameState.ijnTaskForces
      .map(function (etf) {
        const selected = activeTf.strikeTargetId === etf.id ? " selected" : "";
        const tag = etf.detectionLevel === 2 ? "[確認]" : etf.detectionLevel === 1 ? "[推定]" : "[未確]";
        return '<option value="' + etf.id + '"' + selected + ">" + tag + " " + etf.code + "</option>";
      })
      .join("");
  }

  const listEl = document.getElementById("ship-list");
  const cntEl = document.getElementById("ui-ship-count");
  if (cntEl) cntEl.textContent = activeTf.ships.length + "隻";

  if (listEl) {
    listEl.innerHTML = activeTf.ships
      .map(function (ship) {
        const hpRatio = Math.max(0, Math.min(1, ship.hp / ship.maxHp));
        const hpPct = Math.round(hpRatio * 100);
        const barColor =
          ship.hp <= 0 ? "#64748b" : hpRatio <= 0.35 ? "#ef4444" : hpRatio <= 0.7 ? "#f59e0b" : "#10b981";
        const cond = getShipConditionLabel(ship);
        const cardClass =
          ship.hp <= 0
            ? "sunk"
            : hpRatio <= 0.35
            ? "heavy-dmg"
            : hpRatio < 1 || ship.fireLevel > 0 || ship.floodLevel > 0
            ? "damaged"
            : "";

        let wingsHtml = "";
        if (Array.isArray(ship.wings) && ship.wings.length > 0) {
          const tags = ship.wings
            .map(function (w) {
              const isStrike = w.type === "SBD" || w.type === "TBF" ? " strike" : "";
              return '<span class="wing-tag' + isStrike + '">' + w.type + " " + w.count + "</span>";
            })
            .join("");
          wingsHtml = '<div class="air-wing-mini">' + tags + "</div>";
        }

        return (
          '<div class="ship-card ' + cardClass + '">' +
          '<div class="ship-top">' +
          '<div class="ship-name-wrap" onclick="openShipDetailModal(\'' + ship.id + "')\">" +
          '<span class="ship-name">' + ship.name + "</span>" +
          '<span class="ship-cls">' + ship.cls + "</span>" +
          "</div>" +
          '<span class="badge ' + cond.cls + '">' + cond.text + "</span>" +
          "</div>" +
          '<div class="hp-bar-track"><div class="hp-bar-fill" style="width:' + hpPct + "%;background:" + barColor + ';"></div></div>' +
          '<div class="ship-meta-line">' +
          "<span>HP " + ship.hp + "/" + ship.maxHp + "</span>" +
          "<span>火" + ship.fireLevel + " 浸" + ship.floodLevel + " | " + getRepairPriorityLabel(ship.repairPriority) + "</span>" +
          "</div>" +
          wingsHtml +
          "</div>"
        );
      })
      .join("");
  }
}

function renderRightPanel() {
  const enemyEl = document.getElementById("enemy-intel-list");
  if (enemyEl) {
    enemyEl.innerHTML = gameState.ijnTaskForces
      .map(function (etf) {
        const alive = etf.ships.filter(function (s) { return s.hp > 0; });
        const isConf = etf.detectionLevel === 2;
        const isEst = etf.detectionLevel === 1;
        const badgeText = alive.length === 0 ? "全滅" : isConf ? "確認" : isEst ? "推定" : "未探知";
        const badgeCls = alive.length === 0 ? "badge-ok" : isConf ? "badge-crit" : isEst ? "badge-warn" : "badge-ijn";

        const posText =
          alive.length === 0
            ? "撃破確認"
            : isConf
            ? "(" + etf.x.toFixed(0) + ", " + etf.y.toFixed(0) + ") " + etf.speedKt + "kt"
            : isEst
            ? "北方推定圏内（T-" + Math.max(0, gameState.turn - etf.lastSeenTurn) + "）"
            : "位置未確定";

        return (
          '<div class="enemy-card ' + (isConf ? "confirmed" : "") + '" onclick="focusEnemyOnMap(\'' + etf.id + "')\">" +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
          '<strong style="font-size:12px;color:#ffd5dc;">' + etf.code + "</strong>" +
          '<span class="badge ' + badgeCls + '">' + badgeText + "</span>" +
          "</div>" +
          '<div style="font-size:11px;color:var(--text-dim);">' + (isConf ? etf.name : "艦型・規模精査中") + "</div>" +
          '<div style="font-family:var(--font-mono);font-size:10px;color:#fca5a5;">' + posText + "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  const airBox = document.getElementById("air-summary-box");
  const airBadge = document.getElementById("ui-air-summary-badge");
  if (airBox) {
    const usnShips = getAllUsnShips().map(function (x) { return x.ship; });
    const f4f = getTotalAircraftCount(usnShips, "FIGHTER");
    const sbd = getTotalAircraftCount(usnShips, "DIVE_BOMBER");
    const tbf = getTotalAircraftCount(usnShips, "TORPEDO_BOMBER");
    const readyCvs = usnShips.filter(function (s) {
      return (s.cls === "CV" || s.cls === "CVL") && s.hp > 0 && s.deckReady;
    }).length;

    if (airBadge) {
      airBadge.textContent = readyCvs > 0 ? "発艦可能 " + readyCvs + "隻" : "甲板整備中";
      airBadge.className = "badge " + (readyCvs > 0 ? "badge-ok" : "badge-warn");
    }

    airBox.innerHTML =
      '<div style="display:flex;justify-content:space-between;"><span>F4F 戦闘機</span><strong>' + f4f + " 機</strong></div>" +
      '<div style="display:flex;justify-content:space-between;"><span>SBD 急降下爆撃</span><strong>' + sbd + " 機</strong></div>" +
      '<div style="display:flex;justify-content:space-between;"><span>TBF 雷撃機</span><strong>' + tbf + " 機</strong></div>";
  }

  renderLogs();
}

function renderLogs() {
  const logEl = document.getElementById("log-list");
  if (!logEl) return;
  logEl.innerHTML = gameState.logs
    .map(function (entry) {
      const cls = entry.type === "phase" ? "phase" : entry.type === "combat" ? "combat" : "intel";
      return (
        '<div class="log-entry ' + cls + '">' +
        '<span class="log-time">[T' + entry.turn + " " + entry.time + "]</span>" +
        "<span>" + entry.text + "</span>" +
        "</div>"
      );
    })
    .join("");
}

function renderAll() {
  updateHudPills();
  renderLeftPanel();
  renderRightPanel();
  renderCanvasOnly();
}
