// 戦略画面アプリ本体（旧 strategic.html インラインJS）。読み込み順は strategic.html の script タグ順が正本。
(function() {
  const api = window.SolomonLogistics, world = window.SolomonStrategicWorld, smap = window.SolomonStrategicMap;
  const shipApi = window.SolomonShips, airApi = window.SolomonAircraft, groundApi = window.SolomonGround, treeApi = window.SolomonTechTree;
  const stratAi = window.SolomonStrategicAI, ui = window.SolomonStrategicUI, cui = window.SolomonCommonUI;
  // wiki・図鑑・識別図譜（艦影）束と真珠湾束は遅延読込のため必須ガードに入れない（ui/common.js のローダ経由で開く）
  if (!api || !world || !smap || !stratAi || !ui || !cui || !shipApi || !airApi || !groundApi || !treeApi || !window.SolomonStrategicEconomy || !window.SolomonTacticalBattle || !window.SolomonAirPanel || !window.SolomonMapHelpers || !window.SolomonRng || !window.SolomonHistorical || !window.SolomonStrategicStockpile || !window.SolomonStrategicTrade || !window.SolomonStrategicTransport || !window.SolomonCoastline || !window.SolomonSeaRoute || !window.SolomonSeaRouteNm || !window.SolomonSeaRouteWaypoints || !window.SolomonWeather) {
    window.__PWS_RENDER_BOOT_ERROR__?.('ゲームの読み込みに失敗しました。ページを再読み込みしてください。');
    return;
  }

  try {
    const { $, bindAll, isFriendlyOwner } = cui;
    const canvas = $('strat-canvas'), ctx = canvas.getContext('2d');
    let viewW = 400, viewH = 360;
    let strategicState = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    let hasActiveSession = false, returnedBattleReport = null, selectedType = 'base', selectedId = strategicState.bases[0]?.id || 'kure';
    let routeAssignMode = false, activeResTab = 'fuel', chosenScenarioId = 'short_1941_12_07_pearl_harbor', chosenDifficulty = 'NORMAL', lastFleetId = null; // 拠点詳細の「この拠点へ航行」用に直近選択艦隊を覚える
    let airOrderMode = null, soEditing = false; const soDraft = { unitId: null, mission: 'recon', bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, twoStage: false, targetBaseId: null, baseTargetMode: 'airfield', ordnance: 'torpedo', bombType: 'gp', maxLossPct: 30 }; const reconParams = { bearingDeg: 90, rangeNm: 300, spreadDeg: 60, lineCount: 3, twoStage: false }; const strikeOrdnance = { waveType: 'standard', bombType: 'gp', baseTargetMode: 'airfield', useAtomicBomb: false };
    const logs = [], startScreen = $('start-screen');
    // ロングシナリオ開発者限定化（2027-01-02）: 解錠判定が終わるまでは
    // 未解錠として描く。解錠でき、まだシナリオを選んでいなければ
    // 従来どおり1935年ロングを初期選択にする
    let devUnlocked = false, scenarioSelectionTouched = false;
    // 注意ウィンドウ同意（2027-01-02）: 同意前は開始・再開入口を押せない
    let startConsentGiven = Boolean(cui.hasStartConsent?.());
    function applyStartConsentGate() {
      const modal = $('start-consent-modal');
      if (modal) modal.classList.toggle('hidden', startConsentGiven);
      ['btn-start-new-game', 'btn-return-active-game', 'btn-resume-tactical', 'btn-discard-tactical']
        .forEach((id) => { if ($(id)) $(id).disabled = !startConsentGiven; });
      if (startScreen) startScreen.inert = !startConsentGiven;
    }
    const consentCheckbox = $('start-consent-checkbox');
    const consentAgreeBtn = $('btn-start-consent-agree');
    if (consentCheckbox && consentAgreeBtn) {
      consentCheckbox.checked = false;
      consentAgreeBtn.disabled = true;
      consentCheckbox.onchange = () => { consentAgreeBtn.disabled = !consentCheckbox.checked; };
      $('btn-start-consent-agree').onclick = () => {
        if (!consentCheckbox.checked) return;
        cui.saveStartConsent?.(); // 保存できなくても今回のプレイは許可する
        startConsentGiven = true;
        applyStartConsentGate();
        $('btn-start-new-game')?.focus?.();
      };
      $('start-consent-modal')?.addEventListener?.('keydown', (e) => {
        if (startConsentGiven) return;
        if (e.key === 'Escape') e.preventDefault();
        if (e.key === 'Tab') {
          const focusables = [consentCheckbox, consentAgreeBtn].filter((el) => !el.disabled);
          const idx = focusables.indexOf(document.activeElement);
          e.preventDefault();
          const next = focusables[(idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length];
          next?.focus?.();
        }
      });
    }
    applyStartConsentGate();
    if (!startConsentGiven) consentCheckbox?.focus?.();
    const devUnlockReady = (cui.resolveDevUnlock ? cui.resolveDevUnlock() : Promise.resolve(false))
      .then((unlocked) => {
        devUnlocked = Boolean(unlocked);
        if (devUnlocked && !scenarioSelectionTouched) chosenScenarioId = 'long_1935_01_01';
        renderScenarioCards();
        if ($('pane-load')?.style.display !== 'none') renderLoadPane();
        return devUnlocked;
      }).catch(() => false);

    const getUiCtx = () => ({
      strategicState, addStratLog, updateAll,
      getSelection: () => ({ selectedType, selectedId }),
      setSelection: (t, id) => { selectedType = t; selectedId = id; routeAssignMode = false; airOrderMode = null; soEditing = false; }
    });

    const serializeSave = (st) => api.exportStrategicSaveData ? api.exportStrategicSaveData(st) : JSON.stringify(st);
    const deserializeSave = (raw) => api.importStrategicSaveData ? api.importStrategicSaveData(raw) : JSON.parse(raw);
    // セーブ圧縮保存: 保存は封筒（ヘッダ＋gzip）で非同期に行う。文字列化は
    // 呼び出し時点で同期に済ませるため、圧縮中にターンが進んでも内容は混ざらない。
    // 読込は旧形式（v2以前・v3非圧縮）もそのまま受け付ける。
    const saveMetaOf = (st) => {
      const side = st.playerSide || 'JP';
      return {
        scenarioTitle: st.scenarioTitle || '', playerSide: side,
        currentTurn: st.currentTurn || 1, eraYear: st.eraYear || 1935,
        ownFleetCount: (st.fleets || []).filter((f) => f.owner === side).length,
        ownBaseCount: (st.bases || []).filter((b) => b.owner === side).length,
        baseCount: (st.bases || []).length,
        difficulty: st.difficulty === 'EASY' ? 'EASY' : 'NORMAL'
      };
    };
    const saveGameToSlot = (key, kind) => {
      const snapshot = serializeSave(strategicState), meta = saveMetaOf(strategicState);
      return cui.saveStoredPayload(key, kind, snapshot, meta);
    };
    let manualSaveInProgress = false, loadInProgress = false, tacticalReturnInProgress = false, newGameStartInProgress = false;
    // 戦術帰還を適用済みだが帰還直後のオートセーブに失敗し、結果・バックアップを
    // 保持している状態。その後のオート／手動セーブ成功で保持分を削除しないと、
    // 次回起動で古い戦闘が再適用され、進めた分が巻き戻ってしまう。
    // 保持した生データそのものを覚え、後から書かれた新しい結果・バックアップは消さない。
    let appliedTacticalReturnKeys = null;
    const clearAppliedTacticalReturnAfterSave = async () => {
      const kept = appliedTacticalReturnKeys;
      if (!kept) return;
      appliedTacticalReturnKeys = null;
      // 保存キューが空になるまで待ってから照合する（圧縮中の新しい
      // バックアップ書き込みの後ろに削除が並んで新しい方を消さないため）
      while (cui.hasPendingStorageWrites()) await cui.whenStorageWritesSettled();
      const removals = [];
      if (cui.storageGet('pacificwar_tactical_result') === kept.resultRaw) removals.push(cui.removeStoredPayload('pacificwar_tactical_result'));
      if (cui.storageGet('pacificwar_strategic_backup') === kept.backupRaw) removals.push(cui.removeStoredPayload('pacificwar_strategic_backup'));
      await Promise.all(removals);
    };
    const autosaveNow = (failureLabel) => {
      saveGameToSlot('pacificwar_strategic_autosave', 'strategic-autosave')
        .then((res) => {
          if (res.ok) return clearAppliedTacticalReturnAfterSave();
          addStratLog(`【${failureLabel}】${res.reason}`, 'combat');
          return undefined;
        })
        .catch(() => addStratLog(`【${failureLabel}】ブラウザへ保存できませんでした。`, 'combat'));
    };

    cui.initCommonModalClosers();
    const resize = cui.createCanvasResizer(canvas, ctx, smap, (w, h) => { viewW = w; viewH = h; }, () => {
      updateAll();
      ui.redrawOpenTechConnectors(strategicState.playerSide);
    }, true);
    cui.bindPanelToggles([['toggle-left', 'left-panel', '情報 ▶', '◀ 情報'], ['toggle-right', 'right-panel', '◀ 報告', '報告 ▶']], () => { airOrderMode = null; soEditing = false; resize(); });
    cui.bindFullscreenButton('fullscreen-btn', resize, addStratLog);
    cui.bindFullscreenButton('start-fullscreen-btn', resize, addStratLog);

    function findNearbyBase(fleet, bases, maxRangeNm, predicate) {
      if (!fleet) return null;
      let best = null, bestNm = maxRangeNm;
      (bases || []).forEach((b) => {
        if (!predicate(b)) return;
        const nm = api.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon);
        if (nm <= bestNm) { bestNm = nm; best = b; }
      });
      return best;
    }

    // 上陸導線（2026-12-25）: 艦隊詳細の「ボタンが出ない理由」と敵拠点詳細の
    // 案内で共有する判定。敵守備などの正確な数値はここでは扱わない。
    const fleetLoadState = (fleet) => ({
      hasTroops: (fleet.troopLoad || []).some((u) => (u.manpower || 0) > 0),
      hasCargo: Object.values(fleet.cargoLoad || {}).some((v) => (v || 0) > 0)
    });
    const isLandingCandidateBase = (fleet, b) => b.owner !== fleet.owner && !api.isAlliedFaction(b.owner, fleet.owner)
      && (b.canLand !== false || b.riverPort);
    const fleetCanLandAt = (fleet, b) => {
      const { hasTroops, hasCargo } = fleetLoadState(fleet);
      if (fleet.dockedBaseId || !(hasTroops || hasCargo)) return false;
      if (!hasTroops && !(b.groundUnits || []).some((u) => u.owner === fleet.owner
        && !u.marching && u.initialGarrison === false && (u.manpower || 0) > 0)) return false;
      return b.canLand !== false || (b.riverPort && api.riverLandingCheck?.(strategicState, fleet, b)?.ok);
    };
    const nearestLandingCandidate = (fleet) => (strategicState.bases || [])
      .filter((b) => isLandingCandidateBase(fleet, b))
      .map((b) => ({ base: b, nm: api.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) }))
      .sort((a, b) => a.nm - b.nm)[0] || null;

    const findNearbyEntryBase = (fleet, bases, maxRangeNm = 45.0) =>
      findNearbyBase(fleet, bases, maxRangeNm, (b) => ((isFriendlyOwner(b.owner, fleet.owner) || b.accessOwner === fleet.owner)
        || api.canFleetTreatyDock?.(strategicState, fleet, b)) && api.canFleetDock(fleet, b).ok);

    function findNearbyAirTransferBase(fleet, bases, maxRangeNm = 85.0) {
      const isAirCapable = (b) => ['airfield', 'seaplane'].includes(b.airType) && (b.airbaseLv || 0) > 0;
      if (fleet?.dockedBaseId) {
        const db = (bases || []).find((b) => b.id === fleet.dockedBaseId && (isFriendlyOwner(b.owner, fleet.owner) || b.accessOwner === fleet.owner));
        if (db && isAirCapable(db)) return db;
      }
      return findNearbyBase(fleet, bases, maxRangeNm, (b) => (isFriendlyOwner(b.owner, fleet.owner) || b.accessOwner === fleet.owner) && isAirCapable(b));
    }

    function setFleetDockState(fleet, baseOrNull) {
      if (!fleet) return;
      if (baseOrNull) {
        if (!api.canFleetDock(fleet, baseOrNull).ok) return; // 遡航区分を超える艦隊は河川港へ入港不可
        fleet.lat = baseOrNull.lat;
        fleet.lon = baseOrNull.lon;
        fleet.strategicZoneId = baseOrNull.zoneId || fleet.strategicZoneId;
        fleet.dockedBaseId = baseOrNull.id;
        fleet.waypoints = [];
      } else if (fleet.dockedBaseId) {
        const hb = (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId);
        if (hb) {
          fleet.lat = hb.lat;
          fleet.lon = hb.lon;
          fleet.strategicZoneId = hb.zoneId || fleet.strategicZoneId;
        }
        fleet.dockedBaseId = null;
      }
    }

    function hydrateStrategicState(st, isReturnedFromTactical = false) {
      if (!st.factions) st.factions = {};
      const dInfo = world.getStrategicDateInfo(st.currentTurn || 1, 3);
      st.eraYear = dInfo.year;
      st.eraMonth = dInfo.month;
      window.SolomonShips?.setEraYear?.(st.eraYear); // 電探・対潜の年代ゲートを表示年と同期（監査2026-12-25）
      window.SolomonWeather?.setDate?.(dInfo.month, dInfo.day, dInfo.year, st.weatherSeed); // 天候表示を初回から正しい日付・seedにする
      if (!isReturnedFromTactical) smap.clearLastContacts?.(); // 新規開始・ロードで前ゲームの残像を持ち越さない
      if (!st.scenarioTitle) st.scenarioTitle = `開始年 ${st.eraYear}年 キャンペーン`;
      st.triggeredEventIds = Array.isArray(st.triggeredEventIds) ? st.triggeredEventIds : [];
      st.pendingEncounters = Array.isArray(st.pendingEncounters) ? st.pendingEncounters : [];
      st.autoConvoys = Array.isArray(st.autoConvoys) ? st.autoConvoys : [];
      st.landConvoys = Array.isArray(st.landConvoys) ? st.landConvoys : [];
      if (!st.aidRoutes && world.createInitialAidRouteStates) st.aidRoutes = world.createInitialAidRouteStates(st.eraYear);
      st.facilityQueue = Array.isArray(st.facilityQueue) ? st.facilityQueue : [];
      st.intelCatalog = api.ensureIntelCatalog ? api.ensureIntelCatalog(st.intelCatalog) : (st.intelCatalog || {});
      api.migrateStrategicBasesTo12Resources?.(st);
      api.ensureStrategicStockpile?.(st);
      (api.ALL_FACTIONS || ['JP', 'US']).forEach((code) => {
        if (!st.factions[code]) st.factions[code] = { techBonuses: {}, doctrine: { formationBonuses: {} } };
        api.ensureFactionProgression(st.factions[code], code, st.eraYear);
      });
      (st.fleets || []).forEach((f) => {
        api.ensureFleetIntel(f);
        if (f.dockedBaseId === undefined) {
          const home = !isReturnedFromTactical && (st.currentTurn || 1) <= 1 && !(f.waypoints?.length)
            ? (st.bases || []).find((b) => ((isFriendlyOwner(b.owner, f.owner) || b.accessOwner === f.owner) || api.canFleetTreatyDock?.(st, f, b)) && api.canFleetDock(f, b).ok && api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 35)
            : null;
          f.dockedBaseId = home ? home.id : null;
          if (home) { f.lat = home.lat; f.lon = home.lon; }
        }
      });
      const side = st.playerSide || 'JP';
      // 情報公開範囲: 開始・読込直後も現在の索敵圏分は確認済みとして記録する（旧セーブ互換）
      api.updateStrategicBaseIntel?.(st, side, st.currentTurn || 1, st.eraYear, st.eraMonth);
      window.SolomonHistorical?.updateRailIntel?.(st, side);
      const ownHome = (st.bases || []).find((b) => b.owner === side && (b.portLv || 0) >= 3) || st.bases[0];
      selectedType = 'base';
      selectedId = ownHome?.id || 'kure';
      routeAssignMode = false;
      logs.length = 0;
    }

    const EVENT_LOG_TAGS = ['【歴史イベント', '【諜報探知'];
    const COMBAT_LOG_TAGS = ['【自動戦闘', '【戦術指揮', '【燃料枯渇', '【陸路遮断', '【陸路輸送停止', '【援蒋ルート再開'];

    function addStratLog(text, kind = '', opts = null) {
      const dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3);
      let k = kind;
      if (!k) {
        if (EVENT_LOG_TAGS.some((t) => text.includes(t))) k = 'event';
        else if (COMBAT_LOG_TAGS.some((t) => text.includes(t))) k = 'combat';
        else if (text.startsWith('【')) k = 'tech';
      } logs.unshift({ text: `[${dInfo.shortDate}] ${text}`, kind: k});
window.SolomonCommonUI?.maybeShowFailureToast?.(text, Boolean(opts?.failure));
      if (logs.length > 90) logs.pop();
      const escLog = window.SolomonCommonUI?.escapeHtml || ((s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
      $('strat-log').innerHTML = logs.map((l) => `<div class="log-entry ${escLog(l.kind)}">${escLog(l.text)}</div>`).join('');
    }

    // 海戦判断待ちのロック: 参加艦隊・参加基地の編成・位置・補給・即時解決を
    // 判断前に変えられないようにする（閉じて戦況確認と任務・姿勢・航路等の
    // 命令見直しは可能。2026-12-20監査）
    const pendingPlayerEncounters = () => (strategicState.pendingEncounters || []).filter((e) => e.involvesPlayer);
    const encounterFleetLocked = (id) => pendingPlayerEncounters().some((e) => (e.fleetIds || []).includes(id));
    const encounterBaseLocked = (id) => pendingPlayerEncounters().some((e) => (e.baseIds || []).includes(id));
    const encounterLockBlocks = (label, fleetIds = [], baseIds = []) => {
      const locked = fleetIds.filter(Boolean).some(encounterFleetLocked) || baseIds.filter(Boolean).some(encounterBaseLocked);
      if (locked) addStratLog(`海戦の指揮方針を決めるまで、${label}はできません（参加部隊の編成・位置・戦力を判断前に変えられないため）。`, 'combat');
      return locked;
    };

    // 読込直後・帰還直後に判断待ち／最終判定モーダルを表示する
    function showPendingDecisionOrJudgment() {
      if (!hasActiveSession) return;
      if (strategicState.historical?.judgmentPendingModal && ui.showJudgmentModal) return ui.showJudgmentModal(getUiCtx());
      const queue = [...(strategicState.historical?.pendingDecisions || [])];
      const nextDecision = (i) => {
        if (i < queue.length && ui.showDecisionModal) return ui.showDecisionModal(getUiCtx(), queue[i], () => nextDecision(i + 1));
        if (ui.showHistoryEventQueue) ui.showHistoryEventQueue(getUiCtx());
      };
      nextDecision(0);
    }

    function renderScenarioCards() {
      const container = $('scenario-list-container');
      const focusedCardId = document.activeElement?.dataset?.scId || null;
      const visible = (world.STRATEGIC_SCENARIOS || [])
        .filter((sc) => devUnlocked || sc.kind === 'short');
      if (!visible.some((sc) => sc.id === chosenScenarioId && !sc.disabled)) {
        chosenScenarioId = 'short_1941_12_07_pearl_harbor';
      }
      container.setAttribute('role', 'radiogroup');
      container.setAttribute('aria-label', 'シナリオ選択');
      container.innerHTML = visible.map((sc) => {
        const dis = Boolean(sc.disabled), sel = !dis && sc.id === chosenScenarioId;
        return `<div class="sc-card ${sel ? 'selected' : ''} ${dis ? 'disabled' : ''}" data-sc-id="${sc.id}" data-sc-dis="${dis ? '1' : '0'}" role="radio" tabindex="${sel ? '0' : '-1'}" aria-checked="${sel ? 'true' : 'false'}"${dis ? ' aria-disabled="true"' : ''}><div class="sc-badge ${dis ? 'locked' : (sc.kind === 'short' ? 'short' : '')}">${sc.badge}</div><div class="sc-title">${sel ? '▶ ' : ''}${sc.title}</div><div class="sc-desc">${sc.summary}</div></div>`;
      }).join('');
      const selectScenario = (id, focusCard) => {
        const sc = visible.find((x) => x.id === id);
        if (!sc || sc.disabled) return;
        chosenScenarioId = id;
        scenarioSelectionTouched = true;
        renderScenarioCards();
        if (focusCard) {
          container.querySelector(`[data-sc-id="${id}"]`)?.focus?.();
        }
      };
      bindAll(container, 'data-sc-id', (id, el) => {
        if (el.dataset.scDis !== '1') selectScenario(id, true);
      });
      container.onkeydown = (e) => {
        const card = e.target?.closest?.('[data-sc-id]');
        if (!card) return;
        const cards = [...container.querySelectorAll('[data-sc-id]')]
          .filter((el) => el.dataset.scDis !== '1');
        const idx = cards.indexOf(card);
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectScenario(card.dataset.scId, true);
        } else if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
          e.preventDefault();
          if (!cards.length) return;
          const nextIdx = e.key === 'Home' ? 0
            : e.key === 'End' ? cards.length - 1
            : (idx + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1)
              + cards.length) % cards.length;
          selectScenario(cards[nextIdx].dataset.scId, true);
        }
      };
      if (focusedCardId && document.activeElement === document.body) {
        container.querySelector(`[data-sc-id="${focusedCardId}"]`)?.focus?.();
      }
      // 未解錠時は担当国家・難易度（ロング用）を出さない
      if ($('nation-box')) $('nation-box').style.display = devUnlocked ? '' : 'none';
      if ($('difficulty-box')) $('difficulty-box').style.display = devUnlocked ? '' : 'none';
      if ($('start-sub')) {
        $('start-sub').textContent = devUnlocked
          ? '太平洋戦争 戦略・戦術統合海戦シミュレーション（1935〜1948）'
          : '太平洋戦争 海戦シミュレーション（公開中：真珠湾攻撃・第二次ソロモン海戦）';
      }
      // 難易度選択（NORMAL / EASY。開始後に変更不可）
      document.querySelectorAll('#difficulty-row [data-difficulty]').forEach((btn) => {
        const sel = btn.dataset.difficulty === chosenDifficulty;
        btn.classList.toggle('active', sel);
        btn.setAttribute('aria-pressed', sel ? 'true' : 'false');
        btn.onclick = () => { chosenDifficulty = btn.dataset.difficulty === 'EASY' ? 'EASY' : 'NORMAL'; renderScenarioCards(); };
      });
      if ($('btn-return-active-game')) $('btn-return-active-game').style.display = hasActiveSession && devUnlocked ? 'block' : 'none';
      // 戦術戦闘の途中保存があれば再開導線を出す（黙って消えたり残ったりしないように）。
      // ロング海戦（戦略バックアップ併存）の再開は未解錠時に出さない
      const hasHandoff = Boolean(cui.storageGet('pacificwar_tactical_handoff'));
      const hasBackup = Boolean(cui.storageGet('pacificwar_strategic_backup'));
      const hasMidBattle = hasHandoff
        && !(cui.storageGet('pacificwar_tactical_result') && hasBackup);
      if ($('btn-resume-tactical')) {
        $('btn-resume-tactical').style.display = hasMidBattle && (devUnlocked || !hasBackup) ? 'block' : 'none';
      }
      if ($('btn-discard-tactical')) $('btn-discard-tactical').style.display = hasMidBattle ? 'block' : 'none';
      applyStartConsentGate();
    }

    function renderLoadPane() {
      const slots = [
        { key: 'pacificwar_strategic_save', label: '手動セーブ', kind: 'strategic-save' },
        { key: 'pacificwar_strategic_autosave', label: 'オートセーブ（5ターンごと・画面を離れる時）', kind: 'strategic-autosave' }
      ];
      // セーブ枠の保存（圧縮）完了前に開かれたら完了を待ってから描く。
      // 戦術途中保存など無関係な書き込みでは待たない。保留が無ければ同期描画。
      const slotKeys = slots.map((s) => s.key);
      if (cui.hasPendingStorageWrites(slotKeys)) { cui.whenStorageWritesSettled(slotKeys).then(() => renderLoadPane()); return; }
      const cardHtml = (slot, slotIdx, info) => {
        const num = (v) => Number.isFinite(v) ? v : 0;
        const dInfo = world.getStrategicDateInfo(num(info.currentTurn) || 1, 3), side = info.playerSide || 'JP';
        const titleStr = String(info.scenarioTitle || `開始年 ${num(info.eraYear) || 1935}年 キャンペーン`)
          .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const savedAtDate = info.savedAt ? new Date(info.savedAt) : null;
        const savedAtText = savedAtDate && !Number.isNaN(savedAtDate.getTime()) ? savedAtDate.toLocaleString('ja-JP') : '不明（旧形式）';
        const lockedNote = devUnlocked ? ''
          : '<div class="sc-desc" style="margin-top:4px;color:#fcd34d;">開発中のため現在は再開できません（データは保持されています）</div>';
        return `<div class="sc-card" style="cursor:default;margin-bottom:8px;"><div class="sc-badge">${slot.label}</div><div class="sc-title">${titleStr}</div><div class="sc-desc" style="margin-top:4px;">担当国家: <b>${api.ownerLabel(side)}</b> ｜ 現在日付: <b style="color:#fff3c4;">${dInfo.dateText}（第${dInfo.turn}ターン）</b><br>難易度: <b>${info.difficulty === 'EASY' ? 'EASY' : 'NORMAL'}</b> ｜ 保有艦隊・船団: <b>${num(info.ownFleetCount)}部隊</b> ｜ 支配拠点: <b>${num(info.ownBaseCount)}拠点</b> ｜ 保存日時: ${savedAtText}</div>${lockedNote}<div class="chip-row" style="margin-top:10px;"><button type="button" class="chip ok" style="flex:1;padding:8px;font-size:11.5px;" data-load-slot="${slotIdx}"${devUnlocked && startConsentGiven ? '' : ' disabled'}>このセーブデータから再開する ▶</button><button type="button" class="chip warn" style="padding:8px;" data-delete-slot="${slotIdx}">削除</button></div></div>`;
      };
      const cards = slots.map((slot, slotIdx) => {
        const raw = cui.storageGet(slot.key);
        if (!raw) return `<div class="box" style="text-align:center;padding:14px;color:#8fb7d9;">${slot.label}：保存データがありません。</div>`;
        // 圧縮封筒はヘッダ（meta）だけで描く。旧形式だけ本体を解析する。
        const header = cui.parseStoredHeader(raw);
        if (header) return cardHtml(slot, slotIdx, { ...header.meta, savedAt: header.savedAt });
        try {
          const parsed = JSON.parse(raw), side = parsed.playerSide || 'JP';
          if (!Array.isArray(parsed.bases) || !Array.isArray(parsed.fleets)) throw new Error('形式不正');
          return cardHtml(slot, slotIdx, {
            scenarioTitle: parsed.scenarioTitle, playerSide: side, currentTurn: parsed.currentTurn,
            eraYear: parsed.eraYear, savedAt: parsed.savedAt,
            difficulty: parsed.difficulty,
            ownFleetCount: parsed.fleets.filter((f) => f.owner === side).length,
            ownBaseCount: parsed.bases.filter((b) => b.owner === side).length
          });
        } catch {
          return `<div class="box warn-text" style="margin-bottom:8px;">${slot.label}の読み込みに失敗しました（データが破損している可能性があります）。<div class="chip-row" style="margin-top:8px;"><button type="button" class="chip warn" style="padding:8px;" data-delete-slot="${slotIdx}">この破損データを削除</button></div></div>`;
        }
      }).join('');
      $('load-slot-container').innerHTML = cards;
      bindAll($('load-slot-container'), 'data-load-slot', (idx) => {
        if (!startConsentGiven) return;
        if (!devUnlocked) {
          window.noticeDialog?.('開発中のため現在は再開できません（データは保持されています）。');
          return;
        }
        if (loadInProgress || tacticalReturnInProgress || ui.isEncounterActionInProgress?.()) return;
        const applyLoaded = (text) => {
          if (!devUnlocked) {
            window.noticeDialog?.('開発中のため現在は再開できません（データは保持されています）。');
            return;
          }
          const prevState = strategicState, prevRngState = window.SolomonRng?.getState?.();
          try {
            const parsed = deserializeSave(text);
            const dInfo = world.getStrategicDateInfo(parsed.currentTurn || 1, 3);
            strategicState = parsed; hydrateStrategicState(strategicState, false); hasActiveSession = true;
            startScreen.classList.add('hidden');
            addStratLog(`セーブデータから作戦を再開しました（${dInfo.dateText}）。`, 'tech');
            resize();
          } catch (e) {
            // 読込失敗で現行ゲームと乱数列を壊さない
            strategicState = prevState;
            if (Number.isFinite(prevRngState)) window.SolomonRng?.setState?.(prevRngState);
            throw e;
          }
          // 読込を選んだ時点で、残留した戦術戦闘・帰還保持分は破棄する
          // （次回起動で古い結果が再適用され進行が巻き戻るのを防ぐ）
          appliedTacticalReturnKeys = null;
          cui.removeStoredPayload('pacificwar_tactical_handoff');
          cui.removeStoredPayload('pacificwar_strategic_backup');
          cui.removeStoredPayload('pacificwar_tactical_result');
          const hasDecision = strategicState.historical?.judgmentPendingModal
            || (strategicState.historical?.pendingDecisions || []).length > 0;
          if (!hasDecision && pendingPlayerEncounters().length > 0) ui.openEncounterModal(pendingPlayerEncounters()[0], getUiCtx());
          else showPendingDecisionOrJudgment();
        };
        const raw = cui.storageGet(slots[Number(idx)].key);
        const rawHeader = cui.parseStoredHeader(raw);
        if (rawHeader && rawHeader.kind !== slots[Number(idx)].kind) {
          window.noticeDialog?.('セーブデータを読み込めませんでした。保存データの種類が一致しません。'); return;
        }
        const syncDecoded = cui.tryDecodeStoredPayloadSync(raw);
        if (syncDecoded.ok) { // 旧形式・非圧縮は同期読込
          try { applyLoaded(syncDecoded.text); } catch { window.noticeDialog?.('セーブデータを読み込めませんでした。'); }
          return;
        }
        if (!syncDecoded.needsAsync) { window.noticeDialog?.(`セーブデータを読み込めませんでした。${syncDecoded.reason || ''}`); return; }
        loadInProgress = true;
        cui.decodeStoredPayload(raw, [slots[Number(idx)].kind]).then((decoded) => {
          if (!decoded.ok) { window.noticeDialog?.(`セーブデータを読み込めませんでした。${decoded.reason || ''}`); return; }
          applyLoaded(decoded.text);
        }).catch(() => window.noticeDialog?.('セーブデータを読み込めませんでした。'))
          .finally(() => { loadInProgress = false; });
      });
      bindAll($('load-slot-container'), 'data-delete-slot', async (idx) => {
        if (loadInProgress || tacticalReturnInProgress) return; // 解凍中の削除で読込対象を消さない
        const slot = slots[Number(idx)];
        if (!await window.confirmDialog(`${slot.label}を削除しますか？この操作は取り消せません。`)) return;
        if (loadInProgress || tacticalReturnInProgress) return;
        await cui.removeStoredPayload(slot.key);
        renderLoadPane();
      });
    }

    const switchMenuTab = (showScenario) => {
      $('tab-menu-scenario').classList.toggle('active', showScenario);
      $('tab-menu-load').classList.toggle('active', !showScenario);
      $('pane-scenario').style.display = showScenario ? 'block' : 'none';
      $('pane-load').style.display = showScenario ? 'none' : 'block';
      showScenario ? renderScenarioCards() : renderLoadPane();
    };
    $('tab-menu-scenario').onclick = () => switchMenuTab(true);
    $('tab-menu-load').onclick = () => switchMenuTab(false);
    if ($('tab-menu-wiki')) $('tab-menu-wiki').onclick = () => cui.openWikiLazy();
    if ($('btn-open-wiki')) $('btn-open-wiki').onclick = () => cui.openWikiLazy();
    if ($('tab-menu-encyclopedia')) $('tab-menu-encyclopedia').onclick = () => cui.openEncyclopediaLazy(undefined, undefined, strategicState?.eraYear);
    if ($('btn-open-encyclopedia')) $('btn-open-encyclopedia').onclick = () => cui.openEncyclopediaLazy(undefined, undefined, strategicState?.eraYear);

    // シナリオ開始時の遊び方誘導ウィンドウ（2027-01-02）: ショート2本の
    // 開始前に要点とwiki該当章への誘導を出す。「次回から表示しない」を
    // 付けて開始した場合だけシナリオごとに保存する。
    let pendingGuideScenarioId = null;
    function closeScenarioGuide() {
      pendingGuideScenarioId = null;
      $('scenario-guide-modal')?.classList.add('hidden');
      if (startScreen) startScreen.inert = !startConsentGiven;
    }
    function openScenarioGuide(scenarioId) {
      const guide = cui.getScenarioGuide?.(scenarioId);
      const modal = $('scenario-guide-modal');
      if (!guide || !modal) return false;
      pendingGuideScenarioId = scenarioId;
      $('scenario-guide-title').textContent = guide.title;
      const esc = cui.escapeHtml || ((v) => String(v));
      $('scenario-guide-body').innerHTML = `<p>${esc(guide.lead)}</p><ul>`
        + guide.points.map(([head, text]) => `<li><strong>${esc(head)}：</strong>${esc(text)}</li>`).join('')
        + '</ul><p>詳しい遊び方は「遊び方を読む」から解説を開けます。読んだ後はこの画面に戻って作戦を始められます。</p>';
      const hideCheckbox = $('scenario-guide-hide-checkbox');
      if (hideCheckbox) hideCheckbox.checked = false;
      modal.classList.remove('hidden');
      if (startScreen) startScreen.inert = true;
      $('btn-scenario-guide-start')?.focus?.();
      return true;
    }
    if ($('btn-scenario-guide-cancel')) $('btn-scenario-guide-cancel').onclick = () => {
      closeScenarioGuide();
      $('btn-start-new-game')?.focus?.();
    };
    if ($('btn-scenario-guide-read')) $('btn-scenario-guide-read').onclick = () => {
      const guide = cui.getScenarioGuide?.(pendingGuideScenarioId);
      if (guide) cui.openWikiLazy('intro', guide.wikiEntryId);
    };
    if ($('btn-scenario-guide-start')) $('btn-scenario-guide-start').onclick = async () => {
      const scenarioId = pendingGuideScenarioId;
      if (!scenarioId || chosenScenarioId !== scenarioId) { closeScenarioGuide(); return; }
      const hideGuide = Boolean($('scenario-guide-hide-checkbox')?.checked);
      closeScenarioGuide();
      const started = await startChosenScenario();
      if (started && hideGuide) cui.saveScenarioGuideHidden?.(scenarioId);
    };
    $('scenario-guide-modal')?.addEventListener?.('keydown', (e) => {
      if (!pendingGuideScenarioId) return;
      if (e.key === 'Escape') { e.preventDefault(); closeScenarioGuide(); $('btn-start-new-game')?.focus?.(); }
      if (e.key === 'Tab' && !document.querySelector('#wiki-modal.open')) {
        const focusables = ['scenario-guide-hide-checkbox', 'btn-scenario-guide-read', 'btn-scenario-guide-cancel', 'btn-scenario-guide-start']
          .map((id) => $(id)).filter((el) => el && !el.disabled);
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        const next = focusables[(idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length];
        next?.focus?.();
      }
    });
    $('scenario-guide-modal')?.addEventListener?.('click', (e) => {
      if (e.target === $('scenario-guide-modal')) { closeScenarioGuide(); $('btn-start-new-game')?.focus?.(); }
    });

    $('btn-start-new-game').onclick = async () => {
      if (!startConsentGiven) return;
      if (pendingGuideScenarioId) return;
      if (loadInProgress || tacticalReturnInProgress || newGameStartInProgress || ui.isEncounterActionInProgress?.()) return;
      await devUnlockReady;
      const guideScenario = (world.STRATEGIC_SCENARIOS || [])
        .find((sc) => sc.id === chosenScenarioId);
      if (guideScenario && !guideScenario.disabled && guideScenario.kind === 'short'
        && cui.getScenarioGuide?.(chosenScenarioId)
        && !cui.isScenarioGuideHidden?.(chosenScenarioId)) {
        openScenarioGuide(chosenScenarioId);
        return;
      }
      await startChosenScenario();
    };

    async function startChosenScenario() {
      if (!startConsentGiven) return;
      if (loadInProgress || tacticalReturnInProgress || newGameStartInProgress || ui.isEncounterActionInProgress?.()) return; // 解凍中・戦術帰還／指揮移行の適用中は新規開始で上書きしない
      await devUnlockReady; // 解錠判定が終わる前にロングへ入らない
      const chosenScenario = (world.STRATEGIC_SCENARIOS || [])
        .find((sc) => sc.id === chosenScenarioId);
      if (!chosenScenario || chosenScenario.disabled) {
        window.noticeDialog?.('このシナリオは現在開始できません。');
        return;
      }
      if (!devUnlocked && chosenScenario.kind !== 'short') {
        window.noticeDialog?.('このシナリオは開発中のため、現在は開始できません。');
        return;
      }
      if (chosenScenarioId === 'short_1941_12_07_pearl_harbor') {
        // 真珠湾は専用画面（甲標的侵入→航空攻撃→判定）。戦略状態・セーブには触れない。
        // 束は遅延読込（2027-01-01）: 読込中は開始ボタンを無効化して文言を出し、
        // 読込中にシナリオ選択が変わっていたら開かない。ロード画面へ移った・
        // セーブを読んだ・wiki等のモーダルを開いた場合も、後から真珠湾画面や
        // 失敗通知を被せない（バグチェック2027-01-01）。失敗時は再試行できる。
        const startBtn = $('btn-start-new-game');
        const startBtnText = startBtn.textContent;
        newGameStartInProgress = true;
        startBtn.disabled = true;
        startBtn.textContent = '真珠湾攻撃シナリオを読み込んでいます…（初回のみ）';
        let loadError = null;
        try {
          await cui.loadLazyBundle('pearlHarbor');
        } catch (err) {
          loadError = err;
        } finally {
          newGameStartInProgress = false;
          startBtn.disabled = false;
          startBtn.textContent = startBtnText;
        }
        const stillOnScenarioPane = !startScreen.classList.contains('hidden')
          && $('pane-scenario')?.style.display !== 'none'
          && !document.querySelector('.modal-backdrop.open, .game-dialog');
        if (chosenScenarioId !== 'short_1941_12_07_pearl_harbor' || !stillOnScenarioPane) return;
        if (loadError) {
          window.noticeDialog?.('真珠湾攻撃シナリオの読み込みに失敗しました。通信環境を確認して、もう一度「このシナリオで作戦開始」を押してください。');
          return;
        }
        const opened = window.SolomonPearlHarborUI?.open({ onClose: () => renderScenarioCards() });
        if (!opened) window.noticeDialog?.('真珠湾攻撃シナリオの読み込みに失敗しました。通信環境を確認して、もう一度「このシナリオで作戦開始」を押してください。');
        return Boolean(opened);
      }
      if (chosenScenarioId === 'short_1942_08_24') {
        // 既存の途中保存・バックアップを消す場合は確認を挟む
        const hasExistingBattle = Boolean(cui.storageGet('pacificwar_tactical_handoff'))
          || Boolean(cui.storageGet('pacificwar_strategic_backup'))
          || Boolean(cui.storageGet('pacificwar_tactical_result'));
        if (hasExistingBattle
          && !await window.confirmDialog('保存された戦闘があります。ソロモン海戦を最初から開始すると、保存された戦闘は削除されます。開始しますか？')) return;
        newGameStartInProgress = true;
        try {
          const setRes = cui.sessionStorageSet('pacificwar_short_scenario_start', '1');
          if (!setRes.ok) {
            window.noticeDialog?.(`ソロモン海戦を開始できませんでした。${setRes.reason}`);
            return;
          }
          // 残留ハンドオフ・バックアップの削除完了を待ってから遷移する
          // （保存キュー待ちの削除が遷移で中断され、古い戦闘へ入らないように）
          await Promise.all([
            cui.removeStoredPayload('pacificwar_tactical_handoff'),
            cui.removeStoredPayload('pacificwar_strategic_backup'),
            cui.removeStoredPayload('pacificwar_tactical_result')
          ]);
          window.location.href = './index.html';
          return true;
        } finally { newGameStartInProgress = false; }
      }
      if (chosenScenarioId !== 'long_1935_01_01') {
        window.noticeDialog?.('このシナリオは現在開始できません。');
        return;
      }
      strategicState = world.createStrategicScenarioState(chosenScenarioId, 'JP', chosenDifficulty);
      hydrateStrategicState(strategicState, false);
      // 新規開始は前ゲームの乱数列を引き継がず、残留した戦術戦闘・帰還保持分も破棄する
      if (Number.isFinite(strategicState.rngSeed)) window.SolomonRng?.setSeed?.((strategicState.rngSeed + (strategicState.currentTurn || 1) * 7919) >>> 0);
      appliedTacticalReturnKeys = null;
      cui.removeStoredPayload('pacificwar_tactical_handoff');
      cui.removeStoredPayload('pacificwar_strategic_backup');
      cui.removeStoredPayload('pacificwar_tactical_result');
      hasActiveSession = true;
      startScreen.classList.add('hidden');
      addStratLog(`新規作戦開始: ${strategicState.scenarioTitle}（担当: 大日本帝国、難易度: ${strategicState.difficulty === 'EASY' ? 'EASY（初期資源+50%）' : 'NORMAL'}）`, 'event');
      resize();
      smap.resetView(viewW, viewH);
      updateAll();
    };
    $('btn-return-active-game').onclick = () => {
      if (!startConsentGiven) return;
      if (!devUnlocked) return;
      if (loadInProgress || tacticalReturnInProgress) return; // 解凍完了前に戻ると読込結果と競合する
      startScreen.classList.add('hidden'); resize();
    };
    $('btn-open-start').onclick = () => { renderScenarioCards(); startScreen.classList.remove('hidden'); };
    if ($('btn-resume-tactical')) $('btn-resume-tactical').onclick = () => {
      if (!startConsentGiven) return;
      if (ui.isEncounterActionInProgress?.()) return;
      if (!devUnlocked && cui.storageGet('pacificwar_strategic_backup')) return;
      window.location.href = './index.html';
    };
    if ($('btn-discard-tactical')) $('btn-discard-tactical').onclick = async () => {
      if (ui.isEncounterActionInProgress?.()) return;
      if (!await window.confirmDialog('保存された戦闘を破棄しますか？この操作は取り消せません。')) return;
      if (ui.isEncounterActionInProgress?.()) return;
      await Promise.all([
        cui.removeStoredPayload('pacificwar_tactical_handoff'),
        cui.removeStoredPayload('pacificwar_strategic_backup'),
        cui.removeStoredPayload('pacificwar_tactical_result')
      ]);
      cui.sessionStorageRemove('pacificwar_short_scenario_start');
      renderScenarioCards();
    };

    // 戦術帰還: バックアップ（圧縮封筒可）と結果を解凍して適用し、オートセーブへ書く。
    // 手動セーブは上書きしない。オートセーブに失敗したら結果・バックアップを残し、
    // 次回起動で再適用できるようにする（適用はバックアップ起点なので二重適用にならない）。
    const rawTacResult = cui.storageGet('pacificwar_tactical_result'), rawBackup = cui.storageGet('pacificwar_strategic_backup');
    if (rawTacResult && rawBackup) {
      tacticalReturnInProgress = true;
      // 解錠判定が終わるまで適用しない。未解錠ならスタート画面を
      // 隠さず、結果・バックアップは消さずに保持する
      devUnlockReady.then((unlocked) => {
        if (!unlocked) {
          tacticalReturnInProgress = false;
          renderScenarioCards();
          return;
        }
        startScreen.classList.add('hidden');
        (async () => {
        let returnApplied = false;
        try {
          const [backupDecoded, resultDecoded] = await Promise.all([
            cui.decodeStoredPayload(rawBackup, ['strategic-backup']),
            cui.decodeStoredPayload(rawTacResult, ['tactical-result'])
          ]);
          if (!backupDecoded.ok) throw new Error(backupDecoded.reason || '控えデータを読み込めません');
          if (!resultDecoded.ok) throw new Error(resultDecoded.reason || '戦術結果を読み込めません');
          strategicState = deserializeSave(backupDecoded.text);
          hydrateStrategicState(strategicState, true);
          const parsedRes = JSON.parse(resultDecoded.text);
          returnedBattleReport = { outcome: parsedRes.outcome, syncInfo: api.applyTacticalOutcomeToStrategic(strategicState, parsedRes.tacticalState) };
          // 戦術戦闘で進んだ乱数列の続きから戦略側も進める
          // （バックアップ時点の乱数列を再利用しない。2026-12-20）
          window.SolomonRng?.setState?.(parsedRes.tacticalState?.rngState); // 文字列形式も受理し、異常値は現状態を壊さない
          returnApplied = true;
          hasActiveSession = true;
          let autoRes;
          try { autoRes = await saveGameToSlot('pacificwar_strategic_autosave', 'strategic-autosave'); }
          catch { autoRes = { ok: false, reason: 'ブラウザへ保存できませんでした。' }; }
          if (autoRes.ok) {
            await cui.removeStoredPayload('pacificwar_tactical_result');
            await cui.removeStoredPayload('pacificwar_strategic_backup');
          } else {
            // 適用済みとして覚えておき、その後のオート／手動セーブ成功時に
            // 保持分を削除する（次回起動での再適用＝巻き戻りを防ぐ）
            appliedTacticalReturnKeys = { resultRaw: rawTacResult, backupRaw: rawBackup };
            addStratLog(`【オートセーブ失敗】${autoRes.reason}戦術結果は保持し、次回起動時に再適用します。`, 'combat');
          }
          resize();
          if (returnedBattleReport) ui.showReturnedBattleSummary(returnedBattleReport, addStratLog, getUiCtx());
        } catch (e) {
          console.error('戦術戦闘結果の適用に失敗', e);
          const reason = /[ぁ-んァ-ヶ一-龠]/.test(e?.message || '') ? e.message : 'データが破損している可能性があります。';
          if (returnApplied) {
            // 適用自体は済んでいる。保持データは消さず、理由だけ知らせる
            addStratLog(`【戦術帰還】作戦報告の表示に失敗しました。${reason}`, 'combat');
            window.noticeDialog?.(`戦術戦闘結果は適用済みですが、作戦報告の表示に失敗しました。${reason}`);
          } else {
            hasActiveSession = false;
            startScreen.classList.remove('hidden');
            renderScenarioCards();
            // 破損等で適用できない保持データを、理由を示したうえで
            // 削除するか確認する（残すと次回起動時にも再適用を試みる）
            const shouldDelete = await window.confirmDialog(
              `戦術戦闘結果を適用できませんでした。理由: ${reason}\n保持中の戦術結果と戦略側の控えを削除しますか？削除しない場合、次回起動時にも適用を試みます。`);
            if (shouldDelete) {
              await Promise.all([
                cui.removeStoredPayload('pacificwar_tactical_result'),
                cui.removeStoredPayload('pacificwar_strategic_backup')
              ]);
            }
          }
        } finally { tacticalReturnInProgress = false; }
        })();
      });
    }

    function openOperationOrders(base) { window.SolomonTacticalBattle.openOperationOrders(base, strategicState, renderDetailPanel); }


    // ショートシナリオと同じ航空システム: 扇形索敵・攻撃発進・直掩配分・兵装転換を手動で指揮する
    function getAirSource() {
      if (selectedType === 'base') { const b = strategicState.bases.find((x) => x.id === selectedId); return b && b.owner === strategicState.playerSide && (b.airbaseLv || 0) > 0 ? { type: 'base', unit: b } : null; }
      const f = strategicState.fleets.find((x) => x.id === selectedId);
      return f && f.owner === strategicState.playerSide ? { type: 'fleet', unit: f } : null;
    }
    function buildAirPanelHtml(sourceType, unit) {
      const bd = airApi.getAirStatusBreakdown ? airApi.getAirStatusBreakdown(sourceType, unit) : { readyMap: {}, readyTotal: 0, cap: 0 };
      // 稼働機0でも搭載機があれば航空パネル（常設命令含む）を出す
      // （監査2026-12-31 L3: 修理中・転換中だと命令を設定できなかった）
      if (bd.readyTotal <= 0 && (bd.loadedTotal || 0) <= 0 && sourceType === 'fleet') return '';
      const ord = airApi.ensureUnitOrdnance(sourceType, unit), hasTorp = airApi.hasTorpedoCapableAircraft(sourceType, unit);
      const reconCap = airApi.getReconCapability(sourceType, unit, reconParams.lineCount, strategicState.factions);
      const readyMap = airApi.getReadyAirMap(sourceType, unit, false);
      const canStrike = Boolean(airApi.hasStrikeAircraft?.(readyMap) || airApi.hasFighterAircraft?.(readyMap));
      const activeFlights = (strategicState.airFlights || []).filter((fl) => fl.originId === unit.id);
      let html = `<div style="margin-top:5px;border-top:1px dashed rgba(125,211,252,0.4);padding-top:4px;font-size:10px;"><b>航空作戦</b>（稼働${bd.readyTotal}機${bd.cap ? `/${bd.cap}機` : ''}: ${airApi.formatAirSummary(bd.readyMap)}）`;
      if (activeFlights.length) html += `<br><span style="color:#7dd3fc;">出撃中: ${activeFlights.map((fl) => fl.name).join('・')}（ターン進行で解決）</span>`;
      if (sourceType === 'fleet') html += `<div class="chip-row"><button type="button" class="chip ${unit.radioSilence === false ? 'active' : ''}" data-air-silence="1">${unit.radioSilence === false ? '無線封止解除中' : '無線封止中（緊急発進のみ可）'}</button></div>`;
      html += window.SolomonAirPanel.buildCapHtml({ airApi, sourceType, unit, attrName: 'data-air-cap', variant: 'strategic' });
      if (hasTorp) html += `<div>兵装: <b>${ord.rearmTurnsLeft > 0 ? `転換中（残${ord.rearmTurnsLeft}時間）` : ord.mode === 'torpedo' ? '雷装（航空魚雷）' : '爆装（大型爆弾）'}</b> <button type="button" class="chip" data-air-rearm="1" ${ord.rearmTurnsLeft > 0 ? 'disabled' : ''}>${ord.mode === 'torpedo' ? '爆装へ転換（1時間）' : '雷装へ転換（1時間）'}</button></div>`;
      html += `<div class="chip-row">${reconCap.maxLines > 0 ? `<button type="button" class="chip ${airOrderMode === 'recon' ? 'active' : ''}" data-air-mode="recon">扇形索敵</button>` : ''}${canStrike ? `<button type="button" class="chip warn ${airOrderMode === 'strike' ? 'active' : ''}" data-air-mode="strike">攻撃発進</button>` : ''}</div>`;
      const airPanel = window.SolomonAirPanel;
      if (airOrderMode === 'recon' && reconCap.maxLines > 0) {
        html += airPanel.buildReconHtml({ api, airApi, sourceType, unit, reconParams, factions: strategicState.factions, variant: 'strategic' }).html;
      }
      if (airOrderMode === 'strike' && canStrike) {
        const atomicHtml = airApi.ATOMIC_BOMB_SEALED
          ? (strategicState.factions?.[unit.owner]?.techBonuses?.nukeSealed ? '<div style="color:#fca5a5;"><b>決戦兵器:</b> 原子爆弾は封印中です（研究のみ可能で、生産・配備・実戦使用はできません）</div>' : '')
          : ((sourceType === 'base' && airApi.isAtomicStrikeAvailable?.(strategicState.factions, unit.owner) && Object.entries(readyMap).some(([k, c]) => c > 0 && airApi.isStrategicBomber?.(k)))
          ? `<div style="color:#fca5a5;"><b>決戦兵器:</b> <button type="button" class="chip warn ${strikeOrdnance.useAtomicBomb ? 'active' : ''}" data-atomic-toggle="1">${strikeOrdnance.useAtomicBomb ? '原子爆弾使用命令：有効（敵拠点をタップで発進）' : '原子爆弾使用命令を出す（同盟で1回のみ）'}</button></div>` : '');
        html += airPanel.buildStrikeHtml({ api, airApi, sourceType, unit, strikeOrdnance, factions: strategicState.factions, variant: 'strategic', extraHtml: atomicHtml }).html;
      }
      html += buildStandingOrderHtml(sourceType, unit);
      return html + '</div>';
    }
    function buildStandingOrderHtml(sourceType, unit) {
      const so = window.SolomonAirStandingOrders;
      if (!so) return '';
      if (soDraft.unitId !== unit.id) {
        const cur = unit.airStandingOrder;
        Object.assign(soDraft, { unitId: unit.id, mission: cur?.mission || 'recon', bearingDeg: cur?.bearingDeg ?? reconParams.bearingDeg, rangeNm: cur?.rangeNm ?? reconParams.rangeNm, spreadDeg: cur?.spreadDeg ?? reconParams.spreadDeg, lineCount: cur?.lineCount ?? reconParams.lineCount, twoStage: cur?.twoStage ?? false, targetBaseId: cur?.targetBaseId || null, baseTargetMode: cur?.baseTargetMode || 'airfield', ordnance: cur?.ordnance || 'torpedo', bombType: cur?.bombType || 'gp', maxLossPct: cur?.maxLossPct ?? 30 });
      }
      let h = `<div style="margin-top:5px;border-top:1px dashed rgba(250,204,21,0.45);padding-top:4px;"><b style="color:#fde68a;">常設命令</b>`;
      if (unit.airStandingOrder) h += ` <span style="color:#fef9c3;">現在: ${so.describeOrder(unit, strategicState)}</span> <button type="button" class="chip warn" data-so-clear="1">解除</button>`;
      else h += ` <span style="color:#94a3b8;">未設定（解除・損耗上限まで毎日継続）</span>`;
      if (sourceType === 'fleet' && unit.type === 'SS' && unit.subDepth !== 'surface') h += `<div style="color:#fde68a;">潜航中のため、常設命令を設定しても浮上するまで発進しません（防空戦闘含む）。</div>`;
      else if (sourceType === 'fleet' && unit.radioSilence !== false) h += `<div style="color:#fde68a;">無線封止中のため、常設命令を設定しても封止を解除するまで発進しません（防空戦闘の緊急発進だけは封止中でも行います）。</div>`;
      h += `<div class="chip-row">${Object.entries(so.MISSIONS).map(([k, m]) => `<button type="button" class="chip ${soDraft.mission === k ? 'active' : ''}" data-so-mission="${k}">${m.label}</button>`).join('')}</div>`;
      h += `<div style="color:#cbd5e1;">${so.MISSIONS[soDraft.mission].desc}</div>`;
      if (soDraft.mission === 'recon' || soDraft.mission === 'asw') {
        h += `<div>中心方位: <b>${String(Math.round(soDraft.bearingDeg) % 360).padStart(3, '0')}°(${api.bearingToCompass(soDraft.bearingDeg)})</b> <button type="button" class="chip" data-so-deg="-15">-15°</button><button type="button" class="chip" data-so-deg="15">+15°</button></div>`
          + `<div class="chip-row">${[200, 300, 420, 600].map((d) => `<button type="button" class="chip ${soDraft.rangeNm === d ? 'active' : ''}" data-so-dist="${d}">${d}nm</button>`).join('')}</div>`
          + `<div class="chip-row">${[30, 60, 90, 120].map((ang) => `<button type="button" class="chip ${soDraft.spreadDeg === ang ? 'active' : ''}" data-so-ang="${ang}">開き角${ang}°</button>`).join('')}${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button type="button" class="chip ${soDraft.lineCount === n ? 'active' : ''}" data-so-lines="${n}">${n}線</button>`).join('')}</div>`;
      }
      if (soDraft.mission === 'recon') {
        const capSo = airApi.getReconCapability(sourceType, unit, soDraft.lineCount, strategicState.factions);
        h += capSo.twoStageSearch ? `<div class="chip-row"><button type="button" class="chip ${soDraft.twoStage ? 'active' : ''}" data-so-twostage="1">二段索敵（第二波は近距離・少数）</button></div>` : `<div style="color:#94a3b8;">二段索敵は戦訓ツリーで解放</div>`;
      }
      if (soDraft.mission === 'fleetStrike' || soDraft.mission === 'baseStrike') {
        h += `<div class="chip-row"><button type="button" class="chip ${soDraft.ordnance === 'torpedo' ? 'active' : ''}" data-so-ord="torpedo">雷装</button><button type="button" class="chip ${soDraft.ordnance === 'bomb' ? 'active' : ''}" data-so-ord="bomb">爆装</button><button type="button" class="chip ${soDraft.bombType === 'gp' ? 'active' : ''}" data-so-bomb="gp">通常爆弾</button><button type="button" class="chip ${soDraft.bombType === 'ap' ? 'active' : ''}" data-so-bomb="ap">徹甲爆弾</button></div>`;
      }
      if (soDraft.mission === 'baseStrike') {
        // 候補上限は固定900nmでなく選択兵装での実航続（長距離編隊込み。監査2026-12-29）
        const reachNm = airApi.getStrikeCapability?.(sourceType, unit,
          { bombType: soDraft.bombType, torpedoMode: soDraft.ordnance === 'torpedo' ? 'torpedo' : 'bomb' },
          strategicState.factions)?.absoluteRangeNm || 0;
        const targets = (strategicState.bases || []).filter((b) => b.owner !== 'NEUTRAL' && b.owner !== unit.owner && !api.isAlliedFaction?.(unit.owner, b.owner) && api.isBaseKnownTo?.(b, unit.owner) && api.isAtWar?.(strategicState, unit.owner, b.owner))
          .map((b) => ({ b, d: api.calcNauticalMiles(unit.lat, unit.lon, b.lat, b.lon) })).filter((x) => x.d <= reachNm).sort((x, y) => x.d - y.d).slice(0, 8);
        h += `<div>目標基地:</div><div class="chip-row">${targets.length ? targets.map(({ b, d }) => `<button type="button" class="chip ${soDraft.targetBaseId === b.id ? 'active' : ''}" data-so-target="${b.id}">${b.short}(${Math.round(d)}nm)</button>`).join('') : `<span style="color:#ffa39e;">航続圏内（${reachNm}nm）に敵基地なし</span>`}</div>`
          + `<div class="chip-row"><button type="button" class="chip ${soDraft.baseTargetMode === 'airfield' ? 'active' : ''}" data-so-mode="airfield">飛行場・駐機集中</button><button type="button" class="chip ${soDraft.baseTargetMode === 'troops' ? 'active' : ''}" data-so-mode="troops">港湾・守備陣地制圧</button></div>`;
      }
      if (soDraft.mission === 'airDefense') h += `<div style="color:#cbd5e1;">護衛配分の戦闘機が緊急発進します（直掩100%では発進機なし）。探知は防空電探＋見張り次第です。</div>`;
      h += `<div class="chip-row">${[0, 20, 30, 50].map((v) => `<button type="button" class="chip ${soDraft.maxLossPct === v ? 'active' : ''}" data-so-loss="${v}">${v === 0 ? '損耗中止なし' : `累計喪失${v}%で中止`}</button>`).join('')}</div>`;
      h += `<div class="chip-row"><button type="button" class="chip ok" data-so-set="1">常設命令を設定</button></div></div>`;
      return h;
    }
    function bindAirPanel(det, sourceType, unit) {
      bindAll(det, 'data-air-silence', () => { if (encounterLockBlocks('無線封止の切替', sourceType === 'fleet' ? [unit.id] : [], sourceType === 'base' ? [unit.id] : [])) return; unit.radioSilence = unit.radioSilence === false; addStratLog(`${unit.short}: 無線封止を${unit.radioSilence ? '開始' : '解除'}しました。`); refreshAirPanel(); });
      bindAll(det, 'data-air-cap', (v) => { addStratLog(window.SolomonAirPanel.applyCapRatio(airApi, sourceType, unit, v, 'に変更。')); refreshAirPanel(); });
      bindAll(det, 'data-air-rearm', () => { if (encounterLockBlocks('兵装転換', sourceType === 'fleet' ? [unit.id] : [], sourceType === 'base' ? [unit.id] : [])) return; const r = window.SolomonAirPanel.startRearm(airApi, sourceType, unit); if (!r.ok) return addStratLog(r.log, 'combat'); addStratLog(r.log); refreshAirPanel(); });
      bindAll(det, 'data-air-mode', (m) => { airOrderMode = airOrderMode === m ? null : m; routeAssignMode = false; refreshAirPanel(); });
      window.SolomonAirPanel.bindReconControls({ root: det, bindAll, reconParams, refresh: refreshAirPanel, variant: 'strategic', capAl: airApi.getReconCapability(sourceType, unit, reconParams.lineCount, strategicState.factions) });
      bindAll(det, 'data-rc-launch', () => {
        if (encounterLockBlocks('偵察発進', sourceType === 'fleet' ? [unit.id] : [], sourceType === 'base' ? [unit.id] : [])) return;
        if (!Array.isArray(strategicState.airFlights)) strategicState.airFlights = [];
        const res = airApi.launchReconSector(sourceType, unit, reconParams, 'day', strategicState.factions);
        if (!res.ok) return addStratLog(`【警告】偵察発進不可: ${res.reason}`, 'combat');
        strategicState.airFlights.push(...res.flights);
        addStratLog(window.SolomonAirPanel.reconLaunchLog(api, unit, res), 'recon');
        airOrderMode = null; updateAll();
      });
      window.SolomonAirPanel.bindStrikeControls({ root: det, bindAll, strikeOrdnance, onWaveType: renderDetailPanel, onBombType: renderDetailPanel, onBaseStrikeMode: renderDetailPanel });
      bindAll(det, 'data-atomic-toggle', async () => {
        if (!strikeOrdnance.useAtomicBomb && !await window.confirmDialog('原子爆弾の使用命令を出しますか？戦略爆撃機で敵拠点を攻撃した場合にのみ投下され、同盟単位で1回だけ使用できます。')) return;
        strikeOrdnance.useAtomicBomb = !strikeOrdnance.useAtomicBomb; refreshAirPanel();
      });
      bindAll(det, 'data-so-mission', (v) => { soEditing = true; soDraft.mission = v; refreshAirPanel(); });
      bindAll(det, 'data-so-deg', (v) => { soEditing = true; soDraft.bearingDeg = (soDraft.bearingDeg + Number(v) + 360) % 360; refreshAirPanel(); });
      bindAll(det, 'data-so-dist', (v) => { soEditing = true; soDraft.rangeNm = Number(v); refreshAirPanel(); });
      bindAll(det, 'data-so-ang', (v) => { soEditing = true; soDraft.spreadDeg = Number(v); refreshAirPanel(); });
      bindAll(det, 'data-so-lines', (v) => { soEditing = true; soDraft.lineCount = Number(v); refreshAirPanel(); });
      bindAll(det, 'data-so-twostage', () => { soEditing = true; soDraft.twoStage = !soDraft.twoStage; refreshAirPanel(); });
      bindAll(det, 'data-so-ord', (v) => { soDraft.ordnance = v; refreshAirPanel(); });
      bindAll(det, 'data-so-bomb', (v) => { soDraft.bombType = v; refreshAirPanel(); });
      bindAll(det, 'data-so-target', (v) => { soDraft.targetBaseId = v; refreshAirPanel(); });
      bindAll(det, 'data-so-mode', (v) => { soDraft.baseTargetMode = v; refreshAirPanel(); });
      bindAll(det, 'data-so-loss', (v) => { soDraft.maxLossPct = Number(v); refreshAirPanel(); });
      bindAll(det, 'data-so-clear', () => { if (encounterLockBlocks('常設命令の解除', sourceType === 'fleet' ? [unit.id] : [], sourceType === 'base' ? [unit.id] : [])) return; soEditing = false; window.SolomonAirStandingOrders?.setStandingOrder(unit, null); addStratLog(`${unit.short}: 常設命令を解除しました。`); refreshAirPanel(); });
      bindAll(det, 'data-so-set', () => {
        if (encounterLockBlocks('常設命令の設定', sourceType === 'fleet' ? [unit.id] : [], sourceType === 'base' ? [unit.id] : [])) return;
        if (soDraft.mission === 'baseStrike' && !soDraft.targetBaseId) return addStratLog('【警告】敵基地空爆の目標基地を選んでください。', 'combat');
        soEditing = false; window.SolomonAirStandingOrders?.setStandingOrder(unit, { ...soDraft });
        addStratLog(`【常設命令設定】${unit.short}: ${window.SolomonAirStandingOrders.describeOrder(unit, strategicState)}`, 'recon');
        refreshAirPanel();
      });
    }

    function ensureMapLayers() {
      if (!strategicState.mapLayers || typeof strategicState.mapLayers !== 'object'
        || Array.isArray(strategicState.mapLayers)) strategicState.mapLayers = {};
      if (!['normal', 'forecast', 'off'].includes(strategicState.mapLayers.weatherMode)) {
        strategicState.mapLayers.weatherMode = 'normal';
      }
      strategicState.mapLayers.weatherAnim = strategicState.mapLayers.weatherAnim !== false;
      // 情報レイヤー追加（2026-12-25）: 補給・索敵の3状態化。旧真偽値を移行する
      const ml = strategicState.mapLayers;
      ml.supply = ml.supply === 'arrival' ? 'arrival' : (ml.supply === true || ml.supply === 'routes') ? 'routes' : 'off';
      ml.recon = ml.recon === 'freshness' ? 'freshness' : (ml.recon === true || ml.recon === 'range') ? 'range' : 'off';
      ml.watch = ml.watch === true; // 監視レイヤー（2026-12-29）既定OFF
      return strategicState.mapLayers;
    }
    // 天候第1段階: 観測点（自軍・同盟の拠点／艦隊）と接近中個体の表示
    function weatherObserverPoints(playerSide) {
      return [
        ...(strategicState.bases || []).filter((x) => isFriendlyOwner(x.owner, playerSide)),
        ...(strategicState.fleets || []).filter((x) => isFriendlyOwner(x.owner, playerSide)
          && (x.ships || []).some((sh) => !sh.sunk))
      ].map((x) => ({ lat: x.lat, lon: x.lon }));
    }
    function approachingStormText(lat, lon, playerSide, dInfo) {
      const st = window.SolomonWeather?.getApproachingStorm?.(lat, lon, dInfo.year, dInfo.month, dInfo.day,
        { seed: strategicState.weatherSeed, observerPoints: weatherObserverPoints(playerSide) });
      if (!st) return '';
      const when = st.inStormRadius ? '現在暴風域内'
        : st.possibleStormRadius ? '現在暴風域内の可能性'
        : st.nextTurnStormRadius ? '次ターンまでに暴風域へ入る見込み'
        : st.nextTurnPossibleStormRadius ? '次ターンまでに暴風域へ入る可能性'
        : `${st.distanceNm != null ? `現在約${st.distanceNm}nm` : '現在は圏外'}${st.in3DaysNm != null ? `・3日後約${st.in3DaysNm}nm` : ''}`;
      return `${st.label}（${st.classLabel}）接近中: ${when}${st.precision < 1 ? '（中心は概略位置）' : ''}`;
    }
    // 敵拠点の天候（真値漏れ4〜6）: 未偵察・鮮度切れは有無によらず不明。
    // 種別・海域名は出さず、帯判定前に決定的誤差を加える。正確倍率は
    // 今ターン詳細2偵察の場合だけ（過去の詳細2記録では出さない）。
    function enemyWeatherHtml(b, playerSide, dInfo, curTurn) {
      const intel = b.intel?.[playerSide];
      // 未来・欠落の記録は不明扱い。鮮度1ターン以内だけ現在の天候帯を出し、
      // 2ターン以上古い記録では現在の真天候（好天確認含む）を出さず定性のみ。
      const lastTurn = Number(intel?.lastTurn) || 0;
      const age = intel?.everInspected && lastTurn > 0 && lastTurn <= curTurn
        ? curTurn - lastTurn : Infinity;
      if (!(age <= 5)) {
        return '<div style="margin-top:4px;font-size:9.5px;color:#7dd3fc;">[天候] 不明（偵察で確認できます）</div>';
      }
      if (age >= 2) {
        return `<div style="margin-top:4px;font-size:9.5px;color:#7dd3fc;">[天候] 季節性の荒天・降雨の可能性（${age}ターン前の偵察のため現在の天候は不明。偵察で確認できます）</div>`;
      }
      const wx = window.SolomonWeather?.getWeatherAt?.(b.lat, b.lon, dInfo.month, dInfo.day, dInfo.year,
        { seed: strategicState.weatherSeed });
      if (!wx || wx.intensity <= 0) {
        return `<div style="margin-top:4px;font-size:9.5px;color:#7dd3fc;">[天候] 好天を確認（${age === 0 ? '今ターン' : `${age}ターン前`}の偵察）</div>`;
      }
      // 正確倍率は今ターン詳細2偵察のみ。lastDetailLevel欠落時は
      // detailLevelへフォールバックせず詳細1扱い（監査2026-12-26）。
      const lastDetail = Number(intel.lastDetailLevel) || 1;
      if (age === 0 && lastDetail >= 2) {
        return `<div style="margin-top:4px;font-size:9.5px;color:#7dd3fc;">[天候] ${wx.label}（索敵×${wx.reconMul}・上陸受入×${wx.landingMul}・出撃×${wx.sortieMul ?? 1}・航行×${wx.navMul ?? 1}・港湾×${wx.portMul ?? 1}・飛行場×${wx.airfieldMul ?? 1}、今ターンの詳細偵察で確認）</div>`;
      }
      const worstMul = Math.min(wx.reconMul ?? 1, wx.landingMul ?? 1, wx.sortieMul ?? 1,
        wx.navMul ?? 1, wx.supplyMul ?? 1, wx.portMul ?? 1, wx.airfieldMul ?? 1);
      const errModel = api.estimateErrorModel ? api.estimateErrorModel({
        eraYear: dInfo.year, detailLevel: lastDetail,
        observer: playerSide,
        reconDoctrine: strategicState.factions?.[playerSide]?.reconDoctrine,
        sigintBonus: strategicState.factions?.[playerSide]?.techBonuses?.sigintBonus || 0,
        cryptoLevel: globalThis.SolomonIntelligence?.estimateCryptoLevel?.(strategicState, playerSide, b.owner) ?? undefined
      }) : { supplyAmp: 0.3 };
      // ノイズ種は偵察記録ターンに固定し、現在ターンで引き直さない
      const noise = api.intelEstimateNoise
        ? api.intelEstimateNoise(b.id, playerSide, lastTurn, 'weather') : 0;
      const estMul = worstMul + noise * (errModel.supplyAmp || 0);
      const band = estMul >= 0.9 ? '影響は小さい見込み'
        : estMul >= 0.7 ? '索敵・上陸受入・航空出撃・航行・補給・港湾／飛行場機能に中程度の低下が見込まれます'
        : '索敵・上陸受入・航空出撃・航行・補給・港湾／飛行場機能に大きな低下が見込まれます';
      const kindLabel = wx.stormId ? '台風・サイクロン接近の可能性' : '季節性の荒天・降雨の可能性';
      return `<div style="margin-top:4px;font-size:9.5px;color:#7dd3fc;">[天候] ${kindLabel}: ${band}（正確な倍率は詳細偵察で確認できます）</div>`;
    }

    function renderBaseDetail(b, playerSide, dInfo, curTurn, det) {
      const col = smap.resolveDiplomaticColor(b.owner, playerSide, dInfo.year, dInfo.month);
      const isInland = b.isPort === false || (b.portLv || 0) <= 0;
      const isRiverPort = Boolean(b.riverPort);

      const disclosure = api.baseDisclosureForObserver
        ? api.baseDisclosureForObserver(b, playerSide)
        : (b.owner === playerSide ? 'own'
          : isFriendlyOwner(b.owner, playerSide) ? 'allied' : 'other');
      const overviewBase = disclosure === 'allied' || disclosure === 'access';
      const terrainTrait = api.getBaseTerrainTrait?.(b);
      const terrainTraitHtml = terrainTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(69,26,3,0.35);border:1px solid #b45309;font-size:9.5px;color:#fde68a;"><b>[地形の個性] ${terrainTrait.label}</b><br>${terrainTrait.text}</div>` : '';
      // 工業・資源の個性: 正確な倍率は出さない。敵拠点では戦前から公知の
      // 工業地だけ一般説明を出し、将来施設（興南・宇部・パラオ）は漏らさない。
      const industryTrait = api.getBaseIndustryTrait?.(b);
      const industryTraitHtml = industryTrait?.hasTrait && (disclosure !== 'other' || industryTrait.publicKnown)
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(30,41,59,0.45);border:1px solid #64748b;font-size:9.5px;color:#e2e8f0;"><b>[工業・資源の個性] ${industryTrait.label}</b><br>${industryTrait.text}</div>` : '';
      // 港湾・補給の個性: 港の性質は戦前から公知の地理・施設として
      // 敵拠点でも一般説明だけを出す。正確な倍率はどこにも出さない。
      const portTrait = api.getBasePortTrait?.(b);
      const portTraitHtml = portTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(8,47,73,0.45);border:1px solid #0369a1;font-size:9.5px;color:#e0f2fe;"><b>[港湾・補給の個性] ${portTrait.label}</b><br>${portTrait.text}</div>` : '';
      // 気候の個性: 気候は公知の地理として敵拠点でも一般説明だけを出す。
      // 正確な倍率はどこにも出さない。月は表示中の年月で季節を合わせる。
      const climateTrait = api.getBaseClimateTrait?.(b, dInfo.month);
      const climateTraitHtml = climateTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(20,83,45,0.40);border:1px solid #15803d;font-size:9.5px;color:#dcfce7;"><b>[気候の個性] ${climateTrait.label}</b><br>${climateTrait.text}</div>` : '';
      // 交通結節・軌間系の個性: 軌間と結節は公知の鉄道網として敵拠点でも
      // 一般説明だけを出す。正確な倍率はどこにも出さない。
      const transportTrait = api.getBaseTransportTrait?.(b);
      const transportTraitHtml = transportTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(69,26,3,0.30);border:1px solid #92400e;font-size:9.5px;color:#fef3c7;"><b>[交通・結節の個性] ${transportTrait.label}</b><br>${transportTrait.text}</div>` : '';
      // 食料・医療の個性: 産地と保養地は戦前から公知の地理・施設として
      // 敵拠点でも一般説明だけを出す。正確な倍率はどこにも出さない。
      const provisionTrait = api.getBaseProvisionTrait?.(b);
      const provisionTraitHtml = provisionTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(54,83,20,0.40);border:1px solid #65a30d;font-size:9.5px;color:#ecfccb;"><b>[食料・医療の個性] ${provisionTrait.label}</b><br>${provisionTrait.text}</div>` : '';
      // 歴史・象徴の個性: 首都・行政中枢は戦前から公知として敵拠点でも
      // 一般説明だけを出す。正確な倍率はどこにも出さない。
      const historyTrait = api.getBaseHistoryTrait?.(b);
      const historyTraitHtml = historyTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(76,29,149,0.35);border:1px solid #7c3aed;font-size:9.5px;color:#ede9fe;"><b>[歴史・象徴の個性] ${historyTrait.label}</b><br>${historyTrait.text}</div>` : '';
      // 通信・都市・火山・学術・漁業の個性: ケーブル陸揚地・大学・漁港・
      // 火山は公知の地理・施設として敵拠点でも一般説明だけを出す。
      // 正確な倍率はどこにも出さない。通信の説明に諜報能力は含めない。
      const civicTrait = api.getBaseCivicTrait?.(b);
      const civicKindLabel = { comms: '通信の個性', urban: '都市・治安の個性', volcanic: '地震・火山の個性', academic: '学術の個性', fishery: '漁業の個性' }[civicTrait?.kind] || '土地の個性';
      const civicTraitHtml = civicTrait?.hasTrait
        ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(8,47,73,0.35);border:1px solid #0e7490;font-size:9.5px;color:#cffafe;"><b>[${civicKindLabel}] ${civicTrait.label}</b><br>${civicTrait.text}</div>` : '';
      if (disclosure === 'other') {
        const relLabel = `${api.ownerLabel(b.owner)}・${b.owner === 'NEUTRAL' ? '中立' : (api.areFactionsAtWar?.(b.owner, playerSide, dInfo.year, dInfo.month) ? '交戦国（敵）' : '非交戦国')}`; // 所有国は公知情報として出す
         const contestedHere = (b.groundUnits || []).some((u) => u.owner === playerSide &&!u.marching && (u.manpower || 0) > 0);
const ownMarching = (b.groundUnits || []).filter((u) => u.owner === playerSide && u.marching &&!u.marching.returning && (u.manpower || 0) > 0);
const ownMarchingHtml = ownMarching.length? `<div style="margin-top:4px;">自軍行軍中部隊（出発拠点）: ${ownMarching.map((u) => `${u.name}→${u.marching.toBaseName || ''}（進捗${Math.min(100, Math.round((u.marching.progressNm || 0) / Math.max(1, u.marching.totalNm || 1) * 100))}%） <button type="button" class="chip warn" data-cancel-march-fallen="${u.id}">行軍取消・帰還</button>`).join('・')}</div>`: '';
        // 上陸導線（2026-12-25）: 敵拠点詳細から条件と近傍自軍艦隊へ誘導する。
        // 敵守備の正確な数値は出さない（自軍艦隊の状態だけを表示）。
        const landingGuideHtml = (() => {
          if (b.canLand === false && !b.riverPort) {
            return '<div style="margin-top:4px;font-size:9.5px;color:#9bc5e8;">[上陸] 内陸拠点のため直接上陸はできません。沿岸拠点を確保して陸路で進撃してください。</div>';
          }
          const ownFleets = (strategicState.fleets || []).filter((fl) => fl.owner === playerSide
            && (fl.ships || []).some((sh) => !sh.sunk));
          const ready = ownFleets.filter((fl) => fleetCanLandAt(fl, b)
            && api.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) <= 45);
          const loaded = ownFleets.filter((fl) => { const ls = fleetLoadState(fl); return ls.hasTroops || ls.hasCargo; })
            .map((fl) => ({ fl, nm: api.calcNauticalMiles(fl.lat, fl.lon, b.lat, b.lon) }))
            .sort((a, c) => a.nm - c.nm)[0] || null;
          const riverNote = b.riverPort
            ? '河川港のため、全艦が遡航区分を満たし下流河川港を全て確保した場合だけ揚陸できます（受入量は小さい）。'
            : '';
          if (ready.length) {
            return `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(127,29,29,0.55);border:1px solid #ef4444;font-size:9.5px;color:#fecaca;"><b>[上陸可能]</b> 部隊・物資を積んだ自軍艦隊が45nm以内にいます。艦隊詳細の「強襲上陸」ボタンから実行できます。${riverNote}<div class="chip-row">${ready.map((fl) => `<button type="button" class="chip warn" data-select-landing-fleet="${fl.id}">${fl.short}を選択</button>`).join('')}</div></div>`;
          }
          const nearNote = loaded
            ? `積載済みの最寄り自軍艦隊は${loaded.fl.short}（約${Math.round(loaded.nm)}nm${loaded.fl.dockedBaseId ? '・入港中。出港が必要です' : loaded.nm > 45 ? `。あと約${Math.ceil(loaded.nm - 45)}nm近づいてください` : ''}）。`
            : '部隊・物資を積んだ自軍艦隊がありません。自軍港で艦隊詳細の「積載」から部隊を乗せてください。';
          return `<div style="margin-top:4px;font-size:9.5px;color:#9bc5e8;">[上陸の進め方] 部隊を積んだ艦隊を出港させ、この拠点の45nm以内へ近づけると、艦隊詳細に「強襲上陸」ボタンが出ます。${riverNote}${nearNote}</div>`;
        })();
        const facEst = api.estimateBaseForObserver?.(b, playerSide, curTurn);
        // 未偵察・失効では事前推定を表示しない（真規模由来の漏れ防止）
        const snapFac = b.intel?.[playerSide];
        const scaleLabel = (v) => !facEst?.inspected || facEst.ageTurns > 5 || v == null
          ? '不明（偵察で確認できます）'
          : !(v > 0) ? 'なしと推定' : v < 2.5 ? '小規模と推定' : v < 4.5 ? '中規模と推定' : '大規模と推定';
        det.innerHTML = `<div class="box"><div class="base-detail-title"><b style="color:${col};">${b.name}</b><span class="base-owner-tag">[${relLabel}]</span></div>`
          + (ui.formatBaseAccessOwnerHtml ? ui.formatBaseAccessOwnerHtml(b, playerSide, curTurn) : '')
          + `<div class="base-actions-title">施設概算（推定）</div><div class="base-facts"><div class="base-fact"><span>航空</span><b>${scaleLabel(snapFac?.estAirbaseLv)}</b></div>`
          + `<div class="base-fact"><span>${isInland ? '拠点種別' : (isRiverPort ? '河川港' : '港湾')}</span><b>${isInland ? '内陸拠点' : scaleLabel(snapFac?.estPortLv)}</b></div>`
          + (api.isDockyardKnownTo?.(b, playerSide) ? (() => { const est = api.estimateBaseForObserver?.(b, playerSide, curTurn); const act = est && est.dockyardActivityLv != null ? `／稼働${api.dockyardActivityLabel?.(est.dockyardActivityLv) || ''}（${est.dockyardActivityAge === 0 ? '今ターン確認' : `${est.dockyardActivityAge}ターン前確認`}）` : '／稼働不明（偵察で確認できます）'; return `<div class="base-fact"><span>造船工廠</span><b>あり（${api.dockyardIntelStatus?.(b, playerSide)?.source || '判明'}）${act}</b></div>`; })() : '')
          + `<div class="base-fact"><span>地形</span><b>${window.SolomonGround?.getBattleTerrain?.(b)?.label || '平原'}</b></div>`
          + `<div class="base-fact"><span>要塞</span><b>${api.fortBandLabel ? api.fortBandLabel(snapFac?.estFortTurn && curTurn - snapFac.estFortTurn >= 0 && curTurn - snapFac.estFortTurn <= 5 ? snapFac.estFortBand : null) : '不明'}</b></div>`
          + `<div class="base-fact"><span>地雷原</span><b>${api.minefieldBandLabel ? api.minefieldBandLabel(snapFac?.estMinefieldTurn && curTurn - snapFac.estMinefieldTurn >= 0 && curTurn - snapFac.estMinefieldTurn <= 5 ? snapFac.estMinefieldBand : null) : '不明'}</b></div>`
          + (() => { const gb = api.groundBattleViewForObserver?.(b, playerSide, curTurn);
              return gb?.visible ? `<div class="base-fact wide"><span>戦況</span><b>${gb.involved ? `${gb.phaseLabel}` : `交戦中と推定（${gb.phaseLabel}・${gb.ageTurns}ターン前の偵察）`}</b></div>` : ''; })()
          + `</div>`
          + (b.landRoutes || []).map((lr) => ({ lr, intel: window.SolomonHistorical?.railIntelFor?.(strategicState, playerSide, lr.railwayId) }))
            .filter((x) => x.intel && ((x.intel.conditionBand && x.intel.conditionBand !== '良好') || x.intel.congested))
            .map(({ lr, intel }) => `<div style="font-size:9.5px;color:#fbbf24;">[鉄道情報] ${lr.name} 状態: ${intel.conditionBand}${intel.congested ? '・混雑' : ''}（${intel.age}ターン前の${intel.source}）</div>`).join('')
          + (api.isTreatyPortBase?.(b) ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(30,64,175,0.35);border:1px solid #3b82f6;font-size:9.5px;color:#bfdbfe;">[条約港] 平時は停泊と最低限の補給（燃料は最大の半分まで・弾薬50%まで）のみ。修理・改装・積載・揚陸・定期輸送の宛先には使えず、交戦が始まると失効します。</div>` : '')
          + (() => { const ownTreaty = (strategicState.fleets || []).filter((f) => f.owner === playerSide && f.dockedBaseId === b.id && api.canFleetTreatyDock?.(strategicState, f, b)); return ownTreaty.length ? `<div style="margin-top:4px;font-size:9.5px;color:#bfdbfe;">自軍艦隊が条約港停泊中: ${ownTreaty.map((f) => f.short).join('・')}（艦隊詳細から出港できます）</div>` : ''; })()
          + enemyWeatherHtml(b, playerSide, dInfo, curTurn)
          + (() => {
            // 情報レイヤー第3段階: 敵補給・航空脅威は偵察記録の推定帯だけを出す
            // （正確な在庫・到達率・駐機数は出さない。失効したら不明に戻る）
            const est = api.estimateBaseForObserver?.(b, playerSide, curTurn);
            if (!est || est.friendly || !est.inspected) return '';
            const ageText = est.ageTurns === 0 ? '今ターン確認' : `${Math.round(est.ageTurns)}ターン前確認`;
            const widen = est.ageTurns >= 3;
            const parts = [];
            if (est.supplyBand != null) {
              const labels = api.SUPPLY_BAND_LABELS || ['充足', 'やや細い', '不足', '深刻な不足'];
              const sw = (est.supplyAgeTurns ?? est.ageTurns) >= 3;
              const lo = labels[Math.max(0, est.supplyBand - (sw ? 1 : 0))];
              const hi = labels[Math.min(3, est.supplyBand + (sw ? 1 : 0))];
              parts.push(`補給推定: ${lo === hi ? lo : `${lo}〜${hi}`}`);
            }
            // 航空脅威は推定駐機数の帯だけから決める区分を使う（事前推定へ
            // 寄せたairCountでは推定駐機0でも脅威が湧く。監査2026-12-25）
            if (est.airThreatLevel != null) {
              const lv = est.airThreatLevel;
              const names = ['小', '中', '大', '特大'];
              const aw = (est.airAgeTurns ?? est.ageTurns) >= 3;
              const lo = names[Math.max(0, lv - (aw ? 1 : 0))];
              const hi = names[Math.min(3, lv + (aw ? 1 : 0))];
              parts.push(`航空脅威推定: ${lo === hi ? lo : `${lo}〜${hi}`}`);
            }
            const srcSnap = b.intel?.[playerSide];
            const srcAge = srcSnap?.estSourceTurn ? curTurn - srcSnap.estSourceTurn : Infinity;
            const srcHtml = srcSnap?.estSource && srcAge <= 5
              ? `<div style="margin-top:2px;font-size:9.5px;color:#9bc5e8;">[情報源] ${srcSnap.estSource}（信頼度${srcSnap.estConfidence || 1}・${srcAge === 0 ? '今ターン' : `${srcAge}ターン前`}）</div>` : '';
            return (parts.length
              ? `<div style="margin-top:4px;font-size:9.5px;color:#fda4af;">[推定・誤差あり] ${parts.join('／')}（${ageText}${widen ? '・古いため幅を持たせています' : ''}）</div>`
              : '') + srcHtml;
          })()
          + (() => { const snap = b.intel?.[playerSide];
              if (!snap?.combatReportText) return '';
              const age = snap.combatReportTurn ? curTurn - snap.combatReportTurn : null;
              if (age != null && age < 0) return ''; // 未来ターンの記録（改竄セーブ）は出さない
              const claim = `<div style="margin-top:4px;font-size:9.5px;color:#fde68a;">[戦果報告・未確認申告] ${snap.combatReportText}${age != null && age > 0 ? `（${age}ターン前）` : ''}</div>`;
              const corr = snap.claimCorrectionText
                ? `<div style="margin-top:2px;font-size:9.5px;color:#9bc5e8;">${snap.claimCorrectionText}</div>` : '';
              return claim + corr; })()
          + terrainTraitHtml
          + industryTraitHtml
          + portTraitHtml
          + climateTraitHtml
          + transportTraitHtml
          + provisionTraitHtml
          + historyTraitHtml
          + civicTraitHtml
          + landingGuideHtml
          + `<div class="base-fog-note">備蓄・産業施設・駐留部隊・在泊艦艇・未判明の造船工廠は、偵察しないと分かりません。</div>`
          + `${contestedHere? '<div class="chip-row"><button type="button" class="chip" id="btn-operation-orders" style="background:#7f1d1d;">⚔ 作戦命令</button></div><div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">敵拠点では部隊の合併・解散はできません。</div>': ''}${ownMarchingHtml}</div>`;
         if ($('btn-operation-orders')) $('btn-operation-orders').onclick = () => openOperationOrders(b);
bindAll(det, 'data-select-landing-fleet', (fid) => { selectedType = 'fleet'; selectedId = fid; lastFleetId = fid; routeAssignMode = false; airOrderMode = null; soEditing = false; updateAll(); });
bindAll(det, 'data-cancel-march-fallen', async (uid) => {
const u = (b.groundUnits || []).find((x) => x.id === uid); if (!u ||!u.marching) return;
if (!await window.confirmDialog(`${u.name}は${u.marching.toBaseName}へ行軍中です。出発拠点${b.short}は敵所有のため即時取消はできず、来た道を戻る帰還行軍になります（到着時に敵拠点への突入判定が働きます）。中止しますか？`)) return;
const r = groundApi.cancelLandMarch(strategicState, b.id, uid, playerSide);
addStratLog(r.ok? `${r.summary}`: `取消不可: ${r.reason}`, 'combat'); updateAll();
});
return;
      }

      const facDefs = world.INDUSTRIAL_FACILITY_TYPES || {}, indStatus = api.simulateBaseIndustry ? api.simulateBaseIndustry(b, strategicState.factions).industryStatus : (b.industryStatus || {}), shortageAlerts = [];
      const indBadges = overviewBase
        ? (Object.entries(b.industry || {}).filter(([, lv]) => lv > 0)
          .map(([fk, lv]) => `<span class="ind-badge">${facDefs[fk]?.short || '施設'}（${lv >= 5 ? '大規模' : lv >= 3 ? '中規模' : '小規模'}・概況）</span>`)
          .join('') || '<span style="color:#8fb7d9;font-size:9.5px;">重工業施設なし（概況）</span>')
        : Object.entries(b.industry || {}).filter(([, lv]) => lv > 0).map(([fk, lv]) => {
        const st = indStatus[fk];
        let styleAttr = '', suffix = '';
        if (st?.shortageKey) {
          const isStop = st.ratio <= 0;
          styleAttr = isStop ? ' style="background:rgba(127,29,29,0.85);border-color:#ef4444;color:#fecaca;"' : ' style="background:rgba(120,53,15,0.85);border-color:#f59e0b;color:#fde68a;"';
          suffix = isStop ? ' [停止]' : ` [低下${Math.round(st.ratio * 100)}%]`;
          shortageAlerts.push(`${facDefs[fk]?.short || '施設'}: ${st.shortageLabel}（${isStop ? '停止中' : `稼働${Math.round(st.ratio * 100)}%`}）`);
        } else if (st?.capped) {
          styleAttr = ' style="background:rgba(120,53,15,0.85);border-color:#f59e0b;color:#fde68a;"';
          suffix = ` [上限] (${st.outputText || ''})`;
        } else if (st?.outputText) {
          suffix = ` (${st.outputText})`;
        }
        return `<span class="ind-badge"${styleAttr}>${facDefs[fk]?.short || '施設'} Lv${lv}${suffix}</span>`;
      }).join('') || '<span style="color:#8fb7d9;font-size:9.5px;">重工業施設なし</span>';

      const arInfo = api.getDockedRepairShipBonus ? api.getDockedRepairShipBonus(strategicState, b) : { hasRepairShip: false, shipNames: [] };
      const afMul = api.getDockedProvisionShipMul ? api.getDockedProvisionShipMul(strategicState, b) : 1.0;
      const supportShipBadges = overviewBase
        ? [arInfo.hasRepairShip ? '<span class="ind-badge" style="border-color:#2dd4bf;color:#99f6e4;">[工作艦支援あり（概況）]</span>' : '',
           afMul < 1.0 ? '<span class="ind-badge" style="border-color:#4ade80;color:#bbf7d0;">[給糧艦支援あり（概況）]</span>' : '']
          .filter(Boolean).join('')
        : [
        arInfo.hasRepairShip ? `<span class="ind-badge" style="border-color:#2dd4bf;color:#99f6e4;">[工作艦支援:${arInfo.shipNames.join('・')}]</span>` : '',
        afMul < 1.0 ? `<span class="ind-badge" style="border-color:#4ade80;color:#bbf7d0;">[給糧艦支援:糧食消費${Math.round(afMul * 100)}%]</span>` : ''
      ].filter(Boolean).join('');

      const prodSummaryHtml = ui.formatBaseProductionSummary ? ui.formatBaseProductionSummary(b, strategicState.factions, playerSide) : '';
      const shortageBannerHtml = shortageAlerts.length ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(127,29,29,0.72);border:1px solid #ef4444;font-size:9.5px;color:#fecaca;"><b>[警告] 原料不足・精製稼働低下:</b> ${shortageAlerts.join(' ／ ')}</div>` : '';
      const allBaseFacQueue = (strategicState.facilityQueue || []).filter((q) => q.baseId === b.id);
const baseFacQueue = allBaseFacQueue.filter((q) =>!q.owner || q.owner === playerSide || isFriendlyOwner(q.owner, playerSide));
const hiddenFacQueueCount = allBaseFacQueue.length - baseFacQueue.length;
       const ownFacQueue = baseFacQueue.filter((q) => !q.owner || q.owner === playerSide);
       const alliedFacQueueCount = baseFacQueue.length - ownFacQueue.length;
       const facQueueHtml = overviewBase
         ? ((ownFacQueue.length || alliedFacQueueCount || hiddenFacQueueCount)
           ? `<div style="margin-top:3px;font-size:9.5px;color:#fde68a;">[工事中] ${ownFacQueue.map((q) => `${q.label}(残${q.daysLeft}日)`).join('・')}${alliedFacQueueCount ? `${ownFacQueue.length ? '・' : ''}同盟国の工事${api.overviewCountText ? api.overviewCountText(alliedFacQueueCount, { key: b.id, observer: playerSide, turn: curTurn, kind: 'allyConstruction' }, '件') : '数件'}（内容・残日数は概況のみ）` : ''}${hiddenFacQueueCount ? `（他国工事が施工枠を占有中・詳細不明）` : ''}</div>` : '')
         : ((baseFacQueue.length || hiddenFacQueueCount) ? `<div style="margin-top:3px;font-size:9.5px;color:#fde68a;">[工事中] ${baseFacQueue.map((q) => `${q.label}(残${q.daysLeft}日)${q.kind==='unitFormation'&&q.owner===playerSide&&b.owner===playerSide?` <button type="button" class="chip warn" data-cancel-formation="${q.id}" title="編成を取消します（進捗が浅いほど人的資源・熟練工・装備の返還率が高い）">編成取消</button>`:''}${['facility','survey','baseExpansion','railwayConstruction','dfStation'].includes(q.kind)&&q.owner===playerSide?` <button type="button" class="chip warn" data-cancel-construction="${q.id}" title="工事を取消します（進捗が浅いほど資材・労働力の返還率が高い）">工事取消</button>`:''}` ).join('・')}${hiddenFacQueueCount ? `（他国工事${hiddenFacQueueCount}件が施工枠を占有中・詳細不明）` : ''}</div>` : '');
      const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[b.id];
      const depositHintHtml = !overviewBase && dep && !(b.discoveredDepositIds || []).includes(dep.id) ? `<div style="margin-top:3px;font-size:9.5px;color:#5eead4;">[未開発鉱床] <b>${dep.name}</b>（${dep.minYear}年〜試掘可）</div>` : '';
      const gaugeLabel = { broad: '広軌', standard: '標準軌', metre: 'メートル軌', narrow: '狭軌', light: '軽便軌' };
      const railDefsById = new Map((window.SolomonHistorical?.allRailwayDefs?.(strategicState) || []).map((rw) => [rw.id, rw]));
      const railPeerBase = (lr) => (strategicState.bases || []).find((x) => x.id === lr.to);
      const railFriendlyRoute = (lr) => { const peer = railPeerBase(lr);
        const friendlyBase = (x) => x && (api.isFriendlyDisclosureBase
          ? api.isFriendlyDisclosureBase(x, playerSide)
          : isFriendlyOwner(x.owner, playerSide));
        return friendlyBase(b) && friendlyBase(peer); };
      const railOwnRoute = (lr) => { const peer = railPeerBase(lr); return Boolean(peer && b.owner === playerSide && peer.owner === playerSide); };
      const railPeers = (b.landRoutes || []).map((lr) => {
        const peer = railPeerBase(lr)?.short;
        if (!peer) return null;
        // 鉄道は軌間を接尾表示する（初期軌間は公知、改軌は友好区間か確認済み区間のみ。
        // 友好区間は自軍・同盟・使用権で地図と揃える。監査2027-01-01）
        const intel = railFriendlyRoute(lr) ? null : window.SolomonHistorical?.railIntelFor?.(strategicState, playerSide, lr.railwayId);
        const gauge = railFriendlyRoute(lr)
          ? (strategicState.historical?.railways?.[lr.railwayId]?.gauge || lr.gauge)
          : (intel?.gauge || railDefsById.get(lr.railwayId)?.gauge || lr.gauge);
        const kind = railFriendlyRoute(lr) ? lr.kind : (intel?.kind || railDefsById.get(lr.railwayId)?.kind || lr.kind);
        return kind === 'railway' && gaugeLabel[gauge] ? `${peer}（${gaugeLabel[gauge]}）` : peer;
      }).filter(Boolean);
      const railStates = (b.landRoutes || []).map((lr) => {
        if (railOwnRoute(lr)) {
          const cond = window.SolomonHistorical?.railwayCondition?.(strategicState, lr.railwayId) ?? 100;
          return cond < 100 ? { lr, cond, text: `${cond <= 0 ? '[不通]' : '[破損]'} ${lr.name} 状態${Math.round(cond)}（工兵500名以上で自動復旧）`, color: cond <= 0 ? '#94a3b8' : '#f87171' } : null;
        }
        if (railFriendlyRoute(lr)) {
          const cond = window.SolomonHistorical?.railwayCondition?.(strategicState, lr.railwayId) ?? 100;
          return cond < 100 ? { lr, text: `${cond <= 0 ? '[不通]' : '[破損]'} ${lr.name}（同盟区間のため概況のみ）`, color: cond <= 0 ? '#94a3b8' : '#f87171' } : null;
        }
        const intel = window.SolomonHistorical?.railIntelFor?.(strategicState, playerSide, lr.railwayId);
        return intel && intel.conditionBand && intel.conditionBand !== '良好'
          ? { lr, text: `[鉄道情報] ${lr.name} 状態: ${intel.conditionBand}（${intel.age}ターン前の${intel.source}）`, color: '#fbbf24' } : null;
      }).filter(Boolean);
      const railHtml = (railPeers.length ? `<div style="font-size:9.5px;color:#fbbf24;margin-top:2px;">[鉄道・陸路直結] ${railPeers.join('・')}</div>` : '')
        + railStates.map(({ text, color }) => `<div style="font-size:9.5px;color:${color};">${text}</div>`).join('')
        + (b.landRoutes || []).filter((lr) => railOwnRoute(lr)).map((lr) => ({ lr, info: window.SolomonHistorical?.railUsageInfo?.(strategicState, lr.railwayId, b.owner) })).filter((x) => x.info && x.info.ratio >= 0.85).map(({ lr, info }) => `<div style="font-size:9.5px;color:#facc15;">[輸送隘路] ${lr.name} 使用${Math.round(info.used)}/${info.capacity}</div>`).join('')
        + (b.landRoutes || []).filter((lr) => railFriendlyRoute(lr) && !railOwnRoute(lr)).map((lr) => ({ lr, info: window.SolomonHistorical?.railUsageInfo?.(strategicState, lr.railwayId, b.owner) })).filter((x) => x.info && x.info.ratio >= 0.85).map(({ lr }) => `<div style="font-size:9.5px;color:#facc15;">[輸送隘路] ${lr.name} 混雑気味（同盟区間のため概況のみ）</div>`).join('')
        + (b.landRoutes || []).filter((lr) => !railFriendlyRoute(lr)).map((lr) => ({ lr, intel: window.SolomonHistorical?.railIntelFor?.(strategicState, playerSide, lr.railwayId) })).filter((x) => x.intel?.congested).map(({ lr, intel }) => `<div style="font-size:9.5px;color:#facc15;">[鉄道情報] ${lr.name} 混雑（${intel.age}ターン前の${intel.source}）</div>`).join('');

      const seaKindLabel = { sea: '', river: '（河川航路）', ferry: '（短距離航路）' };
      const seaPeers = (b.routes || []).map((rt) => {
        const peer = (strategicState.bases || []).find((x) => x.id === rt.to)?.short;
        return peer ? `${peer}${seaKindLabel[rt.kind || 'sea'] || ''}` : null;
      }).filter(Boolean);
      const seaHtml = seaPeers.length ? `<div style="font-size:9.5px;color:#7dd3fc;margin-top:2px;">[航路直結] ${seaPeers.join('・')}</div>` : '';
      // 到達率は自軍・同盟拠点だけに出す（敵・中立拠点は上の早期returnで概算表示のみ。
      // ここでも明示ガードし、経路が変わっても正確値が漏れないようにする）
      const arrivalInfo = (api.isFriendlyDisclosureBase ? api.isFriendlyDisclosureBase(b, playerSide) : isFriendlyOwner(b.owner, playerSide))
        ? window.SolomonHistorical?.seaSupplyArrival?.(strategicState, playerSide)?.byBase?.[b.id] : null;
      const arrivalHtml = overviewBase
        ? (arrivalInfo && arrivalInfo.rate < 0.98
          ? `<div style="margin-top:3px;padding:4px 6px;border-radius:4px;background:rgba(120,53,15,0.72);border:1px solid #f59e0b;font-size:9.5px;color:#fecaca;"><b>[補給概況]</b> 同盟拠点への補給は${arrivalInfo.rate < 0.35 ? 'かなり細っている模様' : arrivalInfo.rate < 0.7 ? 'やや細っている模様' : 'おおむね届いている模様'}です（正確な到達率は概況のみ）。</div>` : '')
        : arrivalInfo && arrivalInfo.rate < 0.98
        ? `<div style="margin-top:3px;padding:4px 6px;border-radius:4px;background:${arrivalInfo.rate < 0.35 ? 'rgba(127,29,29,0.72)' : 'rgba(120,53,15,0.72)'};border:1px solid ${arrivalInfo.rate < 0.35 ? '#ef4444' : '#f59e0b'};font-size:9.5px;color:#fecaca;"><b>[補給到達率 ${Math.round(arrivalInfo.rate * 100)}%${arrivalInfo.rate < 0.35 ? '・孤立' : ''}]</b> 前線補給と補充が細っています。${arrivalInfo.bottleneck?.cause ? `主因: ${arrivalInfo.bottleneck.cause}。` : ''}${/荒天/.test(arrivalInfo.bottleneck?.cause || '') ? '台風・サイクロンが過ぎるまで待つか、荒天を避ける中継経路で改善できます。' : arrivalInfo.bottleneck?.kind === 'river' || /結氷期/.test(arrivalInfo.bottleneck?.cause || '') ? '河川区間は航空優勢と中継拠点の確保、結氷期は陸路・鉄道への振替で改善できます。' : '護衛艦隊・航空優勢・中継拠点の確保で改善できます。'}（補給表示で経路を確認）。</div>` : '';
      const resCats = world.RESOURCE_CATEGORIES || [];
      const curCat = resCats.find((c) => c.key === activeResTab) || resCats[0], allRes = api.getAllResourceTypes();
      const baseDelta = api.getBaseResourceNetDelta ? api.getBaseResourceNetDelta(b, strategicState.factions) : {};
      const resTabsHtml = `<div class="res-tabs">${resCats.map((c) => `<button type="button" class="res-tab ${activeResTab === c.key ? 'active' : ''}" data-res-tab="${c.key}">${c.label}</button>`).join('')}</div>`;
      const resGridHtml = `<div class="res-grid">${curCat.keys.map((rk) => {
        const m = allRes.find((r) => r.key === rk) || { icon: '■', short: '資源' };
        const d = baseDelta[rk] || 0;
        if (overviewBase) {
          const stockText = api.overviewCountText
            ? api.overviewCountText(b[rk] || 0, { key: b.id, observer: playerSide, turn: curTurn, kind: `allyStock:${rk}` })
            : '不明';
          const trend = d > 0 ? '増加傾向' : d < 0 ? '減少傾向' : '横ばい';
          return `<div class="res-cell"><span>${m.icon}${m.short}</span><span><b>${stockText}</b><span style="color:#9bc5e8;font-size:10px;margin-left:3px;">${trend}（概況）</span></span></div>`;
        }
        const dTag = d > 0 ? `<span style="color:#4ade80;font-size:10px;font-weight:bold;margin-left:3px;">+${d}/ターン</span>` : d < 0 ? `<span style="color:#f87171;font-size:10px;font-weight:bold;margin-left:3px;">${d}/ターン</span>` : `<span style="color:#64748b;font-size:10px;margin-left:3px;">±0/ターン</span>`;
        return `<div class="res-cell"><span>${m.icon}${m.short}</span><span><b>${Math.round(b[rk] || 0)}</b>${dTag}</span></div>`;
      }).join('')}</div>`;

      const trainSt = treeApi?.getUnitTrainingStatus
        ? treeApi.getUnitTrainingStatus(strategicState, 'base', b.id)
        : { canTrain: (b.trainedTurn || 0) < curTurn, btnLabel: (b.trainedTurn || 0) >= curTurn ? '演習実施済' : '基地・航空訓練' };
      const isHomeland = world.isHomelandBase?.(b, playerSide);
      const hasAirPlanes = Object.values(b.airUnits || {}).some((c) => c > 0);
      const hasOwnTypePlanes = Object.entries(b.airUnits || {}).some(([ak, c]) => c > 0 && airApi?.AIRCRAFT_TYPES?.[ak]?.owner === playerSide);
      const engineerMen=window.SolomonHistorical?.engineerManpower?.(b,playerSide)||0;const SB=window.SolomonHistorical?.SUPPORT_BALANCE?.engineer||{requiredMen:500,fortCostMul:0.7};const fortCost = Math.round(50 * ((b.fortLevel || 0) + 1) * (engineerMen>=SB.requiredMen?SB.fortCostMul:1) * (api.getBaseTerrainTrait?.(b)?.fortifyCostMul || 1));
      const ownBase = b.owner === playerSide;
      const marchBtn = ((b.landRoutes || []).length && (b.groundUnits || []).some((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0) ? '<button type="button" class="chip" id="btn-ground-move">陸上部隊編成・移動／進撃</button>' : '');
      const fortifyBtns = ownBase ? `<button type="button" class="chip" id="btn-fortify" ${(b.fortLevel || 0) >= 5 || (b.cement || 0) < fortCost ? 'disabled' : ''}>要塞化（現在Lv${b.fortLevel || 0}${(b.fortLevel || 0) >= 5 ? '・最大' : `・セメント${fortCost}`}）</button><button type="button" class="chip" id="btn-mine" ${(b.minefields || 0) >= 10 || (b.ammo || 0) < 30 ? 'disabled' : ''}>地雷敷設（現在${b.minefields || 0}区画${(b.minefields || 0) >= 10 ? '・最大' : '・弾薬30'}）</button>` : '';
      const hasOwnUnits = (b.groundUnits || []).some((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0);
      const battleBtn = hasOwnUnits ? `<button type="button" class="chip" id="btn-operation-orders" style="background:#7f1d1d;">⚔ 作戦命令</button>` : '';
      const repairBtns=ownBase?railStates.filter(({cond})=>cond!=null).map(({lr,cond})=>{const q=window.SolomonHistorical?.railwayRepairQuote?.(strategicState,b.id,lr.railwayId);const isPri=strategicState.historical?.railwayRepairPriority===lr.railwayId;const lack=q&&q.blockers.length?q.blockers[0]:'';return `<button type="button" class="chip ok" data-repair-rail="${lr.railwayId}"  title="${lack||`優先区間にすると工兵${q?.engineersRequired||500}名分とセメント${q?.costPerTurn.cement}/鉄鋼${q?.costPerTurn.iron}を毎ターン消費し、状態が22/ターン回復します（合計セメント約${q?.totalCost.cement}・鉄鋼約${q?.totalCost.iron}）`}">${isPri?'復旧優先を解除':'鉄道復旧優先'}: ${(strategicState.bases||[]).find(x=>x.id===lr.to)?.short||lr.to}（状態${Math.round(cond)}→100・約${q?.turns??'?'}ターン・セメント${q?.costPerTurn.cement}/鉄鋼${q?.costPerTurn.iron}/ターン${lack?`・${lack}`:''}）</button>`;}).join(''):'';
      const demolishBtns=ownBase?(b.landRoutes||[]).filter(lr=>lr.chokepoint&&(window.SolomonHistorical?.railwayCondition?.(strategicState,lr.railwayId)??100)>0).map(lr=>`<button type="button" class="chip warn" data-demolish-rail="${lr.railwayId}">要衝破壊: ${(strategicState.bases||[]).find(x=>x.id===lr.to)?.short||lr.to}</button>`).join(''):'';
      const railBuildBtns=ownBase?(window.SolomonHistorical?.railwayConstructionCandidates?.(strategicState,b.id)||[]).map(c=>{const q=c.quote;const lack=q&&!q.ok?q.blockers[0]:'';const costText=q?`距離${q.actualNm??q.nm}nm${(q.actualNm??q.nm)<60?'（工事費は最低60nm換算）':''}・セメント${q.cost.cement}・鉄鋼${q.cost.iron}・資材換算${q.cost.materialEquivalent}・人的資源${q.cost.manpower}名・熟練工${q.cost.skilled}名・工期${q.days}日`:'';return `<button type="button" class="chip" data-rail-build="${c.kind}:${c.railwayId||c.targetBaseId}" ${lack?'disabled':''} title="${lack||`現地工兵${q?.engineersRequired||500}名以上が必要（現在${Math.floor(q?.localEngineers||0)}名）。同時工事 ${q?.concurrent}/${q?.maxConcurrent}件`}">${lack?'工事不可: ':''}${c.label}（${costText}）${lack?` ${lack}`:''}</button>`;}).join(''):'';
      const mobNow=strategicState.historical?.mobilization?.[playerSide]||{};
      const formBtn=(cat,t,note)=>{const skilled=Math.round(t.manpower*(t.skilledFrac??window.SolomonHistorical?.SUPPORT_TEMPLATES?.[cat]?.skilledFrac??0.1));const lack=(mobNow.manpower||0)<t.manpower?`人的資源不足（必要${t.manpower}・現在${Math.floor(mobNow.manpower||0)}）`:(mobNow.skilled||0)<skilled?`熟練工不足（必要${skilled}・現在${Math.floor(mobNow.skilled||0)}）`:'';return `<button type="button" class="chip" data-form-unit="${cat}" ${lack?'disabled':''} title="${lack||`人的資源${t.manpower}名・熟練工${skilled}名・装備は備蓄在庫から引き当て（不足分は充足率低下）`}">${lack?'編成不可: ':'編成: '}${t.label}（${t.manpower}名・約${t.days}日${note?`・${note}`:''}）${lack?` ${lack}`:''}</button>`;};
      const formationBtns=ownBase?Object.entries(window.SolomonHistorical?.REGULAR_TEMPLATES||{}).map(([cat,t])=>formBtn(cat,t,'')).join('')
        +formBtn('infantry_division_support',{label:'歩兵師団（支援付属）',manpower:8000,days:135,skilledFrac:(7000*0.08+(window.SolomonHistorical?.divisionSupportCost?.().skilled||0))/8000},'工兵・偵察・通信・衛生付属')
        +Object.entries(window.SolomonHistorical?.SUPPORT_TEMPLATES||{}).map(([cat,t])=>formBtn(cat,t,t.note||'')).join('')
        +((b.minefields||0)>0&&engineerMen>=(window.SolomonHistorical?.SUPPORT_BALANCE?.engineer?.requiredMen??500)?'<button type="button" class="chip ok" id="btn-clear-mine">地雷除去（工兵）</button>':''):'';
      const expBtn=(kind,idAttr,label,cur,target)=>{const q=api.baseExpansionQuote?.(strategicState,b,kind);const lack=q&&!q.ok?q.blockers[0]:'';const costText=q?`セメント${q.cost.cement}・鉄鋼${q.cost.iron}・資材換算${q.cost.materialEquivalent}・人的資源${q.cost.manpower}名・熟練工${q.cost.skilled}名・工期${q.days}日`:'';return `<button type="button" class="chip" ${idAttr} ${lack?'disabled':''} title="${lack||costText}">${lack?'拡張不可: ':''}${label} Lv${cur}→${target}（${costText}）${lack?` ${lack}`:''}</button>`;};const terrainCap={atoll:1,small_island:2,medium_island:4,major_island:5}[b.terrainSize]||5;const airMax=Math.max(b.airbaseLv||0,Math.min(b.maxAirbaseLv||terrainCap,terrainCap));const portMax=isRiverPort?Math.max(b.portLv||0,Math.min(3,b.maxPortLv||3)):Math.max(b.portLv||0,Math.min(b.maxPortLv||terrainCap,terrainCap));const airConvert=b.airType!=='airfield';const expansionBtns=ownBase?(((isInland||(b.portLv||0)>=portMax)?'':expBtn('port','id="btn-expand-port"',isRiverPort?'河川港':'港湾',b.portLv||0,(b.portLv||0)+1))+((b.maxAirType&&b.maxAirType!=='airfield')?'<span style="font-size:10px;color:#94a3b8;">水上機専用泊地（滑走路建設不可）</span>':(!airConvert&&(b.airbaseLv||0)>=airMax)?'':expBtn('airfield','id="btn-expand-air"',airConvert?'飛行場新設（転換）':'飛行場拡張',b.airbaseLv||0,airConvert?Math.max(1,b.airbaseLv||0):(b.airbaseLv||0)+1))):'';
      // 修理中機の表示: 自軍拠点のみ正確表示。同盟・使用権拠点は
      // 概況（機数の概数だけ。機種・復帰見込み・整備能力は出さない）。
      // 敵拠点は早期returnの推定表示側で、修理中機は出さない。
      const airRepairHtml = (() => {
        const q = Array.isArray(b.airRepairQueue) ? b.airRepairQueue.filter((e) => (e.count || 0) > 0) : [];
        if (!q.length) return '';
        const total = q.reduce((a, e) => a + e.count, 0);
        const light = q.filter((e) => e.severity !== 'heavy').reduce((a, e) => a + e.count, 0);
        const byKey = {};
        q.forEach((e) => { byKey[e.key] = (byKey[e.key] || 0) + e.count; });
        const detail = Object.entries(byKey).map(([k, v]) => `${airApi?.AIRCRAFT_TYPES?.[k]?.short || k} ${v}機`).join('・');
        const nextTurn = api.airRepairNextTurnReturnCount ? api.airRepairNextTurnReturnCount(b) : 0; // 整備能力・部品・小破優先を反映
        const cap = api.airRepairCapacityOf ? api.airRepairCapacityOf(b) : 2 + (b.airbaseLv || 0);
        if (overviewBase) {
          const totalText = api.overviewCountText
            ? api.overviewCountText(total, { key: b.id, observer: playerSide, turn: curTurn, kind: 'allyRepair' }, '機')
            : '数機';
          return `<div style="margin-top:2px;font-size:10px;color:#fcd34d;">修理中: ${totalText}（同盟拠点のため概況のみ）</div>`;
        }
        return `<div style="margin-top:2px;font-size:10px;color:#fcd34d;">修理中: ${total}機（小破${light}機／中破${total - light}機: ${detail}）・整備能力 同時${cap}機まで${nextTurn ? `・次ターン復帰見込み${nextTurn}機` : ''}（部品不足時は着手待ち）</div>`;
      })();
      const allyNoteHtml = ownBase ? '' : `<div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">${disclosure === 'access' ? '使用権のある拠点です（所有は他国のまま）。' : '同盟国の拠点です。'}産業・在庫・工事・修理中機などは概況のみ表示します。産業建設・訓練・同盟部隊／同盟機の運用は所有国が担当します。自軍部隊の入港・補給・駐留・空輸受入は可能です。</div>`;
      // 行軍見積もりで地形のため置いていかれる部隊（blockedWeapons）があれば事前に警告する。
      // 行軍モーダルの初期選択（自軍全部隊）で見積もる表示のみの警告。
      const marchBlockedHtml = (() => {
        const ownIds = (b.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0).map((u) => u.id);
        if (!ownIds.length || !(b.landRoutes || []).length || !groundApi?.landMarchQuote) return '';
        const warns = (b.landRoutes || []).map((lr) => {
          const q = groundApi.landMarchQuote(b, lr.to, ownIds, strategicState, playerSide);
          if (!q?.ok || !q.blockedWeapons?.length) return '';
          const dst = (strategicState.bases || []).find((x) => x.id === lr.to);
          return `${dst?.short || '進出先'}方面へは${q.blockedWeapons.join('・')}装備の部隊が地形のため置いていかれます`;
        }).filter(Boolean);
        return warns.length ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(120,53,15,0.72);border:1px solid #f59e0b;font-size:9.5px;color:#fde68a;"><b>[警告] 行軍で置いていかれる部隊:</b> ${warns.join(' ／ ')}</div>` : '';
      })();
      // 主要操作は駐留カード群より前へ出し、左パネルをスクロールしても上部に留まるようにする。
      // 建設・編成・拡張など件数の多い操作は駐留一覧の後ろに分ける。
      const primaryButtonsHtml = `${battleBtn}${marchBtn}${ownBase ? `<button type="button" class="chip" id="btn-base-facility">産業施設建設・増築</button><button type="button" class="chip drill" id="btn-base-drill" ${trainSt.canTrain ? '' : 'disabled'}>${trainSt.btnLabel}</button>${hasAirPlanes ? '<button type="button" class="chip" id="btn-base-ferry">基地間空輸（回航）</button>' : ''}` : (hasOwnTypePlanes ? '<button type="button" class="chip" id="btn-base-ferry">自軍機の帰還空輸</button>' : '') }${isHomeland ? '<button type="button" class="chip ok" id="btn-base-pool">国家備蓄・工場生産</button>' : ''}`; // 主要操作が空（同盟拠点で自軍部隊・自軍機なし）のときは空バーを出さない
      const primaryActionsHtml = (primaryButtonsHtml || marchBlockedHtml)
        ? `<div class="base-primary-actions"><div class="base-actions-title">主要操作</div><div class="chip-row">${primaryButtonsHtml}</div>${marchBlockedHtml}</div>` : '';
      const secondaryActions = `${fortifyBtns}${expansionBtns}${formationBtns}${railBuildBtns}${repairBtns}${demolishBtns}`;
      const baseActionsHtml = `${secondaryActions ? `<div class="base-secondary-actions"><div class="base-actions-title">工事・編成・拡張</div><div class="chip-row">${secondaryActions}</div></div>` : ''}${allyNoteHtml}`;

      const dockedFleets = isInland ? [] : strategicState.fleets.filter((f) => f.owner === playerSide && f.dockedBaseId === b.id && (f.ships || []).some((sh) => !sh.sunk));
      const sailFleet = lastFleetId ? strategicState.fleets.find((f) => f.id === lastFleetId && f.owner === playerSide && f.dockedBaseId !== b.id) : null;
      const sailBtnHtml = sailFleet && (b.portLv || 0) > 0 && b.isPort !== false ? `<div class="chip-row"><button type="button" class="chip ok" id="btn-sail-to-base">${sailFleet.short}をこの拠点へ航行</button></div>` : '';
      const isSingleRiverPort = isRiverPort && !(b.routes || []).length;
      const dockedHtml = (isSingleRiverPort ? `<div style="font-size:10px;color:#94a3b8;margin-top:3px;">※単独河川港（下流側に拠点が無く河川航路はありません）。海洋艦隊・定期輸送は到達できず、補給は陸路・鉄道で接続します。現地の河川艇による揚陸・荷下ろしは結氷期を除き可能です。</div>`
        : isRiverPort ? `<div style="font-size:10px;color:#94a3b8;margin-top:3px;">※河川港（${api.RIVER_CLASS_LABELS?.[b.riverClass] || '遡航制限あり'}まで遡航・入港可）。敵河川港への揚陸は遡航区分内＋下流河川港の確保が前提で受入量は港Lv×150名/ターン、自軍・同盟は荷下ろし可（河川水運${(b.landRoutes || []).length ? '・陸路' : ''}で補給接続）。</div>` : '')
        + sailBtnHtml
        + (isInland
        ? '<div style="font-size:10px;color:#94a3b8;margin-top:3px;">※内陸拠点のため艦隊は入港できません。</div>'
        : dockedFleets.length
          ? dockedFleets.map((df) => {
              const alive = (df.ships || []).filter((s) => !s.sunk);
              return `<div class="box" style="margin:4px 0 3px;border-color:#2b5b84;"><div style="display:flex;justify-content:space-between;align-items:center;"><b>[泊] ${df.short}（${alive.length}隻）</b><button type="button" class="chip ok" data-select-docked-fleet="${df.id}">指揮・出撃</button></div><div style="font-size:9.5px;color:#9bc5e8;margin-top:2px;">${alive.map((s) => s.name).join('・')}</div></div>`;
            }).join('')
          : '<div style="font-size:10px;color:#8fb7d9;margin-top:3px;">現在この拠点に入港中の艦隊はありません。</div>');

      const allyGarrison = (b.groundUnits || []).filter((u) => u.owner !== playerSide && isFriendlyOwner(u.owner, playerSide) && !u.marching && (u.manpower || 0) > 0);
      const allyGarrisonHtml = allyGarrison.length
        ? ` ／ <span style="color:#bbf7d0;">同盟駐留（概況）: ${api.overviewCountText ? api.overviewCountText(allyGarrison.reduce((a, u) => a + (u.manpower || 0), 0), { key: b.id, observer: playerSide, turn: curTurn, kind: 'allyGarrison' }, '名') : '規模不明'}規模（部隊名・正確な兵員は概況のみ）</span>` : '';
      const enemyHere = (b.groundUnits || []).some((u) => u.owner !== playerSide && !isFriendlyOwner(u.owner, playerSide) && !u.marching && api.areFactionsAtWar?.(u.owner, playerSide, dInfo.year, dInfo.month) && (u.manpower || 0) > 0);
      // 駐留部隊は部隊ごとのカードで表示する（部隊名・兵員・装備・状態と操作ボタンの対応を一目で分かる形に）
      const ownGarrison = (b.groundUnits || []).filter((u) => u.owner === playerSide);
      const garrisonCardsHtml = ownGarrison.map((u) => {
        const lbl = window.SolomonGround?.OPERATION_ORDERS?.[window.SolomonGround?.getEffectiveOperationOrder?.(u, b.owner === u.owner, playerSide)]?.label;
        const rates = window.SolomonHistorical?.disbandRefundRates?.(u);
        // 同盟拠点でも判定を呼び、合併・解散できない理由をカードに出す（ボタンだけ消える状態を作らない）
        const mergeChk = window.SolomonHistorical?.canMergeGroundUnits?.(strategicState, b.id, u.id);
        const disbandChk = window.SolomonHistorical?.canDisbandGroundUnit?.(strategicState, b.id, u.id);
        // 合併ボタンは合併先（最大部隊）のカードにだけ出す。供出側カードには合併先を明記する
        const canMerge = Boolean(mergeChk?.ok && mergeChk.target?.id === u.id);
        const canDisband = Boolean(disbandChk?.ok);
        const unitNotes = [];
        if (mergeChk?.ok && mergeChk.target?.id !== u.id) unitNotes.push(`合併先：${mergeChk.target.name}（そのカードの「合併」で集約、上限${mergeChk.cap}名）`);
        else if (mergeChk && !mergeChk.ok) unitNotes.push(`合併不可：${mergeChk.reason}`);
        // 理由が動詞違い（合併/解散）だけの場合は1行にまとめる
        const normReason = (r) => String(r || '').replace(/合併|解散/g, '操作');
        if (disbandChk && !disbandChk.ok && normReason(disbandChk.reason) !== normReason(mergeChk?.reason)) unitNotes.push(`解散不可：${disbandChk.reason}`);
        const skilledBackEst = u.formedViaFormation ? Math.round((u.skilledInvested || 0) * (rates?.skilledRate ?? 0.5)) : 0;
        const eqDetail = window.SolomonHistorical?.equipmentFillDetail?.(u, b);
        const eqShort = eqDetail && eqDetail.fill < eqDetail.baseline - 0.05 && eqDetail.shortest ? `${eqDetail.shortest.label}不足` : '';
        const statusText = u.marching
          ? `${u.marching.returning ? '帰還行軍中' : u.marching.retreat ? '後退行軍中' : '行軍中'}→${u.marching.toBaseName || ''}（進捗${Math.min(100, Math.round((u.marching.progressNm || 0) / Math.max(1, u.marching.totalNm || 1) * 100))}%）`
          : enemyHere ? '交戦中'
          : `${lbl || '待機'}${u.reserve && lbl === '防御' ? '・予備' : ''}`;
        const actionBtns = [
          u.marching && !u.marching.returning ? `<button type="button" class="chip warn unit-action" data-cancel-march="${u.id}" title="行軍を中止します（出発直後は即時取消、進んでいる場合は来た道を戻る帰還行軍になります）">行軍取消・帰還</button>` : '',
          canMerge ? `<button type="button" class="chip unit-action" data-merge-unit="${u.id}" title="同拠点・同兵科の部隊を最大部隊へ合併します（兵力・装備は合計、組織率・経験は加重平均）">合併</button>` : '',
          canDisband ? `<button type="button" class="chip warn unit-action" data-disband-unit="${u.id}" title="解散すると組織率${Math.round(u.orgPct ?? 100)}%に応じて人的資源約${Math.round((rates?.manpowerRate ?? 0.6) * 100)}%${skilledBackEst ? `・熟練工約${skilledBackEst}名` : ''}と装備約${Math.round((rates?.equipmentRate ?? 0.8) * 100)}%が返還されます（交戦中・行軍中・乗船中は不可）">解散</button>` : ''
        ].filter(Boolean).join('');
        return `<div class="unit-card"><div class="unit-card-name">${u.name}</div>`
          + `<div class="unit-card-meta"><span>兵員 <b>${u.manpower}名</b></span><span>装備充足 <b>${Math.round((eqDetail?.fill ?? u.equipmentFill ?? 1) * 100)}%</b>${eqShort ? ` <span class="unit-card-warn">${eqShort}</span>` : ''}</span><span>状態 <b>${statusText}</b></span></div>`
          + (unitNotes.length ? `<div class="unit-card-note">${unitNotes.join('<br>')}</div>` : '')
          + (actionBtns ? `<div class="unit-card-actions">${actionBtns}</div>` : '')
          + '</div>';
      }).join('');
      const stationedCount = ownGarrison.filter((u) => !u.marching && (u.manpower || 0) > 0).length;
      const marchingCount = ownGarrison.filter((u) => u.marching).length;
      const garrisonHtml = `<div class="garrison-list"><div class="garrison-title">駐留部隊（${stationedCount}部隊${marchingCount ? `・行軍中${marchingCount}部隊` : ''}）</div>`
        + (garrisonCardsHtml || '<div class="garrison-empty">なし</div>')
        + (allyGarrisonHtml ? `<div class="garrison-note">${allyGarrisonHtml.replace(/^ ／ /, '')}</div>` : '')
        + (enemyHere ? '<div class="garrison-note" style="color:#fca5a5;">交戦中の敵部隊あり（作戦命令で確認）</div>' : '')
        + '</div>';
      const wxHere = window.SolomonWeather?.getWeatherAt?.(b.lat, b.lon, dInfo.month, dInfo.day, dInfo.year, { seed: strategicState.weatherSeed });
      const baseFactsHtml = `<div class="base-facts">`
        + `<div class="base-fact"><span>航空</span><b>${overviewBase ? `${(b.airbaseLv || 0) >= 4 ? '大規模' : (b.airbaseLv || 0) >= 2 ? '中規模' : (b.airbaseLv || 0) > 0 ? '小規模' : 'なし'}（概況）` : `Lv${b.airbaseLv}`}</b></div>`
        + `<div class="base-fact"><span>${isInland ? '拠点種別' : (isRiverPort ? '河川港' : '港湾')}</span><b>${isInland ? '内陸拠点' : overviewBase ? `${(b.portLv || 0) >= 4 ? '大規模' : (b.portLv || 0) >= 2 ? '中規模' : (b.portLv || 0) > 0 ? '小規模' : 'なし'}（概況）` : `Lv${b.portLv}`}</b></div>`
        + (b.isDockyard ? '<div class="base-fact"><span>造船工廠</span><b>あり</b></div>' : '')
        + `<div class="base-fact"><span>地形</span><b>${window.SolomonGround?.getBattleTerrain?.(b)?.label || '平原'}</b></div>`
        + (wxHere && wxHere.intensity > 0 ? (b.owner === playerSide
          ? `<div class="base-fact wide"><span>天候</span><b style="color:#7dd3fc;">${wxHere.label}（索敵×${wxHere.reconMul}・上陸受入×${wxHere.landingMul}・出撃×${wxHere.sortieMul ?? 1}・航行×${wxHere.navMul ?? 1}・港湾×${wxHere.portMul ?? 1}・飛行場×${wxHere.airfieldMul ?? 1}）</b></div>`
          : `<div class="base-fact wide"><span>天候</span><b style="color:#7dd3fc;">${wxHere.label}（同盟拠点のため概況のみ）</b></div>`) : '')
        + (() => { const t = approachingStormText(b.lat, b.lon, playerSide, dInfo); return t ? `<div class="base-fact wide"><span>接近中</span><b style="color:#fda4af;">${t}</b></div>` : ''; })()
        + (ownBase
          ? `<div class="base-fact"><span>治安</span><b>${Math.round(b.security ?? 70)}/100・生産効率${Math.round((window.SolomonStrategicEconomy?.occupationProductionMul?.(b) ?? 1) * 100)}%</b></div>`
          : `<div class="base-fact"><span>治安</span><b>${(b.security ?? 70) >= 60 ? '安定（推定）' : (b.security ?? 70) >= 40 ? 'やや不安定（推定）' : '不安定（推定）'}</b></div>`)
        + (b.airType === 'seaplane'
          ? `<div class="base-fact"><span>航空種別</span><b>水上機泊地${b.maxAirType && b.maxAirType !== 'airfield' ? '（専用）' : ''}</b></div>`
          : `<div class="base-fact"><span>滑走路</span><b>${overviewBase ? (b.runwayLength ? 'あり（概況）' : 'なし') : (b.runwayLength ? `${b.runwayLength}m` : 'なし')}</b></div>`)
        + (!ownBase ? (() => { const est = api.estimateBaseForObserver?.(b, playerSide, curTurn);
            return `<div class="base-fact"><span>要塞</span><b>${api.fortBandLabel ? api.fortBandLabel(est?.estFortBand) : '概況のみ'}（概況のみ）</b></div>`
              + `<div class="base-fact"><span>地雷原</span><b>${api.minefieldBandLabel ? api.minefieldBandLabel(est?.estMinefieldBand) : '概況のみ'}（概況のみ）</b></div>`; })() : '')
        + (isInland ? '' : isRiverPort
          ? `<div class="base-fact wide"><span>河川揚陸受入量</span><b>${overviewBase ? '概況のみ' : `${(b.portLv || 0) * 150}名/ターン（港Lv×150名${(b.routes || []).length ? '・下流河川港の確保が前提' : '・単独河川港のため現地河川艇のみ'}）`}</b></div>`
          : `<div class="base-fact wide"><span>上陸受入能力</span><b>${overviewBase ? '概況のみ（準備度・天候で変動）' : `約${Math.round((b.beachThroughput || 0) * 2 * 0.7 * (wxHere?.landingMul ?? 1))}〜${Math.round((b.beachThroughput || 0) * 2 * 1.2 * (wxHere?.landingMul ?? 1))}名/ターン（準備度・天候で変動）`}</b></div>`)
        + (() => { const gb = api.groundBattleViewForObserver?.(b, playerSide, curTurn);
            return gb?.visible ? `<div class="base-fact wide"><span>戦況</span><b>${gb.involved ? `${gb.phaseLabel}` : `交戦中と推定（${gb.phaseLabel}・${gb.ageTurns}ターン前の偵察）`}</b></div>` : ''; })()
        + `</div>`;
      det.innerHTML = `<div class="box"><div class="base-detail-title"><b style="color:${col};">${b.name}</b><span class="base-owner-tag">[${api.ownerLabel(b.owner)}]</span>${isHomeland ? '<span class="base-owner-tag homeland">[本土]</span>' : ''}</div>${baseFactsHtml}${terrainTraitHtml}${industryTraitHtml}${portTraitHtml}${climateTraitHtml}${transportTraitHtml}${provisionTraitHtml}${historyTraitHtml}${civicTraitHtml}<div class="ind-badge-row">${indBadges}${supportShipBadges}</div>${primaryActionsHtml}${prodSummaryHtml}${shortageBannerHtml}${arrivalHtml}${facQueueHtml}${depositHintHtml}${railHtml}${seaHtml}${resTabsHtml}${resGridHtml}<div style="margin-top:4px;">航空隊: ${overviewBase ? (() => { const ownMap = {}; let allyTotal = 0; Object.entries(b.airUnits || {}).forEach(([k, c]) => { if (!(c > 0)) return; if (airApi?.AIRCRAFT_TYPES?.[k]?.owner === playerSide) ownMap[k] = c; else allyTotal += c; }); const ownText = Object.keys(ownMap).length && airApi?.formatAirSummary ? `自軍機 ${airApi.formatAirSummary(ownMap)}` : ''; const allyText = allyTotal > 0 ? `同盟機 ${api.overviewCountText ? api.overviewCountText(allyTotal, { key: b.id, observer: playerSide, turn: curTurn, kind: 'allyAirUnits' }, '機') : '数機'}規模（概況）` : ''; return [ownText, allyText].filter(Boolean).join('／') || 'なし'; })() : (airApi?.formatAirSummary ? airApi.formatAirSummary(b.airUnits) : 'なし')}</div>${airRepairHtml}${b.owner===playerSide&&(b.airbaseLv||0)>0?buildAirPanelHtml('base',b):''}${garrisonHtml}${baseActionsHtml}</div><div class="box"><b>${isRiverPort ? '河川港・内陸兵站情報' : isInland ? '内陸兵站拠点情報' : `在泊艦隊・停泊船団（${dockedFleets.length}部隊）`}:</b>${dockedHtml}</div>`;

      bindAll(det, 'data-res-tab', (t) => { activeResTab = t; renderDetailPanel(); });
      if (b.owner === playerSide && (b.airbaseLv || 0) > 0) bindAirPanel(det, 'base', b);
      if ($('btn-ground-move')) $('btn-ground-move').onclick = () => { if (encounterLockBlocks('行軍開始', [], [b.id])) return; window.SolomonTacticalBattle.openGroundMove(b, strategicState, renderDetailPanel); };
      if ($('btn-fortify')) $('btn-fortify').onclick = () => { if (encounterLockBlocks('要塞化', [], [b.id])) return; const fc = fortCost; if ((b.cement||0) < fc || (b.fortLevel||0) >= 5) { addStratLog((b.fortLevel||0) >= 5 ? '要塞度は最大Lv5です。' : `セメント不足で要塞化できません（必要${fc}・現在${Math.floor(b.cement||0)}）。`,'combat'); return; } b.cement -= fc; b.fortLevel = Math.min(5,(b.fortLevel||0)+1); b.fortIntegrity = 100; addStratLog(`【要塞化】${b.short}の要塞度がLv${b.fortLevel}になった。`); renderDetailPanel(); };
      if ($('btn-mine')) $('btn-mine').onclick = () => { if (encounterLockBlocks('地雷敷設', [], [b.id])) return; if ((b.ammo||0) < 30 || (b.minefields||0) >= 10) { addStratLog((b.minefields||0) >= 10 ? '地雷原は最大10区画です。' : `弾薬不足で地雷敷設できません（必要30・現在${Math.floor(b.ammo||0)}）。`,'combat'); return; } b.ammo -= 30; b.minefields = Math.min(10,(b.minefields||0)+1); addStratLog(`【地雷敷設】${b.short}周辺に地雷原を敷設（計${b.minefields}区画）。`); renderDetailPanel(); };
      if ($('btn-operation-orders')) $('btn-operation-orders').onclick = () => openOperationOrders(b);
      bindAll(det,'data-form-unit',async(cat)=>{if(encounterLockBlocks('部隊編成',[],[b.id]))return;const withSupport=cat==='infantry_division_support';const realCat=withSupport?'infantry_division':cat;const baseTpl=window.SolomonHistorical.allFormationTemplates()[realCat];if(!baseTpl)return;const sup=withSupport?window.SolomonHistorical.divisionSupportCost():{manpower:0,skilled:0,extraDays:0};const t={...baseTpl,label:withSupport?'歩兵師団（支援付属）':baseTpl.label,manpower:baseTpl.manpower+sup.manpower,days:baseTpl.days+sup.extraDays};const skilled=Math.round(baseTpl.manpower*(baseTpl.skilledFrac??window.SolomonHistorical?.SUPPORT_TEMPLATES?.[realCat]?.skilledFrac??0.1))+sup.skilled;if(!await window.confirmDialog(`${t.label}を編成しますか？人的資源${t.manpower}名・熟練工${skilled}名を消費し、装備は備蓄在庫から引き当てます（不足分は充足率が下がります）。訓練に約${t.days}日かかります。${withSupport?'完成時に工兵・偵察・通信・衛生の付属部隊（計1000名）も配備されます。':''}`))return;const r=window.SolomonHistorical.startUnitFormation(strategicState,b.id,realCat,{withSupport},playerSide);addStratLog(r.ok?`【部隊編成】${r.job.label}を開始（残${r.job.daysLeft}日・装備充足${Math.round((r.job.equipmentFill??1)*100)}%）。`:`編成不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-disband-unit',async(uid)=>{if(encounterLockBlocks('部隊解散',[],[b.id]))return;const u=(b.groundUnits||[]).find(x=>x.id===uid);if(!u)return;const dchk=window.SolomonHistorical.canDisbandGroundUnit(strategicState,b.id,uid);if(!dchk.ok){addStratLog(`解散不可: ${dchk.reason}`,'combat');updateAll();return;}const rates=window.SolomonHistorical.disbandRefundRates(u);const skilledEst=u.formedViaFormation?Math.round((u.skilledInvested||0)*rates.skilledRate):0;if(!await window.confirmDialog(`${u.name}（${u.manpower}名・組織率${Math.round(u.orgPct??100)}%）を解散しますか？人的資源の約${Math.round(rates.manpowerRate*100)}%（約${Math.round(u.manpower*rates.manpowerRate)}名）${skilledEst?`と熟練工約${skilledEst}名（投資分の約${Math.round(rates.skilledRate*100)}%）`:''}と装備の約${Math.round(rates.equipmentRate*100)}%が返還されます（動員上限に達していると一部は切り捨てられます）。組織率が低い部隊ほど返還率は下がります。`))return;const r=window.SolomonHistorical.disbandGroundUnit(strategicState,b.id,uid,playerSide);addStratLog(r.ok?`【部隊解散】${r.summary}`:`解散不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-merge-unit',async(uid)=>{if(encounterLockBlocks('部隊合併',[],[b.id]))return;const u=(b.groundUnits||[]).find(x=>x.id===uid);if(!u)return;const chk=window.SolomonHistorical.canMergeGroundUnits(strategicState,b.id,uid);if(!chk.ok){addStratLog(`合併不可: ${chk.reason}`,'combat');updateAll();return;}const target=chk.target;const donors=chk.peers.filter(x=>x!==target).sort((a,b2)=>(a.manpower||0)-(b2.manpower||0));const donorMen=donors.reduce((a,x)=>a+(x.manpower||0),0);const afterMen=Math.min(chk.cap,(target.manpower||0)+donorMen);let room=chk.cap-(target.manpower||0);const remainNames=[];donors.forEach(d=>{const take=Math.min(room,d.manpower||0);room-=take;if(take<(d.manpower||0))remainNames.push(`${d.name}（${(d.manpower||0)-take}名が残ります）`);});if(!await window.confirmDialog(`${target.name}（${target.manpower}名）へ、他の同じ兵科の部隊${donors.length}部隊（${donors.map(d=>`${d.name} ${d.manpower}名`).join('・')}）から計${Math.min(donorMen,chk.cap-(target.manpower||0))}名を合併しますか？合併後は約${afterMen}名になります（上限${chk.cap}名${remainNames.length?`、上限超過分は${remainNames.join('・')}`:''}）。小さい部隊から吸収され、兵力・装備は合計、組織率・経験は兵力加重平均になります。`))return;const r=window.SolomonHistorical.mergeGroundUnits(strategicState,b.id,uid,playerSide);addStratLog(r.ok?`【部隊合併】${r.summary}`:`合併不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-cancel-formation',async(jid)=>{const q=(strategicState.facilityQueue||[]).find(x=>x.id===jid);if(!q)return;const progress=Math.max(0,Math.min(1,1-(q.daysLeft||0)/Math.max(1,q.totalDays||1)));if(!await window.confirmDialog(`${q.label}の編成を取消しますか？進捗約${Math.round(progress*100)}%のため、人的資源・熟練工の約${Math.round((0.9-0.4*progress)*100)}%と装備の約${Math.round((1-0.2*progress)*100)}%が返還されます。`))return;const r=window.SolomonHistorical.cancelUnitFormation(strategicState,jid,playerSide);addStratLog(r.ok?`【編成取消】${r.summary}`:`取消不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-cancel-construction',async(jid)=>{const q=(strategicState.facilityQueue||[]).find(x=>x.id===jid);if(!q)return;const progress=Math.max(0,Math.min(1,1-(q.daysLeft||0)/Math.max(1,q.totalDays||1)));const hasPaid=Boolean(q.cost&&Object.keys(q.cost).length);if(!await window.confirmDialog(`${q.label}の工事を取消しますか？進捗約${Math.round(progress*100)}%のため、${hasPaid?`資材の約${Math.round((0.9-0.5*progress)*100)}%と労働力の約${Math.round((0.9-0.4*progress)*100)}%が返還されます`:'支払い記録がないため返還はありません（施工枠の解放のみ）'}。施工枠が空きます。`))return;const r=api.cancelConstructionJob(strategicState,jid,playerSide);addStratLog(r.ok?`【工事取消】${r.summary}`:`取消不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-cancel-march',async(uid)=>{if(encounterLockBlocks('行軍取消',[],[b.id]))return;const u=(b.groundUnits||[]).find(x=>x.id===uid);if(!u||!u.marching)return;const progress=Math.min(100,Math.round((u.marching.progressNm||0)/Math.max(1,u.marching.totalNm||1)*100));const msg=(u.marching.progressNm||0)<=0?`${u.name}の${u.marching.toBaseName}への行軍を取り消し、${b.short}の駐留へ戻しますか？`:`${u.name}は${u.marching.toBaseName}へ${u.marching.retreat?'後退':'行軍'}中です（進捗約${progress}%）。中止して${b.short}へ帰還行軍させますか？来た道を戻るため時間がかかり、瞬間的には戻れません。${u.marching.retreat?'後退を中止すると戦場側へ戻ることになります。':''}`;if(!await window.confirmDialog(msg))return;const r=groundApi.cancelLandMarch(strategicState,b.id,uid,playerSide);addStratLog(r.ok?`【行軍取消】${r.summary}`:`取消不可: ${r.reason}`,'combat');updateAll();});
      if($('btn-clear-mine'))$('btn-clear-mine').onclick=()=>{if(encounterLockBlocks('地雷除去',[],[b.id]))return;b.minefields=Math.max(0,(b.minefields||0)-1);addStratLog(`【地雷除去】${b.short}の地雷原を工兵が除去（残${b.minefields}区画）。`);renderDetailPanel();};
      bindAll(det,'data-rail-build',async(v)=>{const sep=v.indexOf(':');const kind=v.slice(0,sep),target=v.slice(sep+1);const q=window.SolomonHistorical.railwayConstructionQuote(strategicState,b.id,kind,target);if(!q.ok){addStratLog(`鉄道工事不可: ${q.blockers.join('／')}`,'combat');return;}if(!await window.confirmDialog(`${q.label}を開始しますか？セメント${q.cost.cement}・鉄鋼${q.cost.iron}（資材換算${q.cost.materialEquivalent}）・人的資源${q.cost.manpower}名・熟練工${q.cost.skilled}名を消費し、工期は${q.days}日です。現地工兵${q.engineersRequired}名以上が必要です（現在${Math.floor(q.localEngineers)}名）。`))return;const r=window.SolomonHistorical.startRailwayConstruction(strategicState,b.id,kind,target);addStratLog(r.ok?`【鉄道工事】${r.job.label}を開始（残${r.job.daysLeft}日・セメント${r.job.cost.cement}・鉄鋼${r.job.cost.iron}・人的資源${r.job.cost.manpower}名・熟練工${r.job.cost.skilled}名）。`:`鉄道工事不可: ${r.reason}`,'combat');updateAll();});
      bindAll(det,'data-repair-rail',(id)=>{if(strategicState.historical?.railwayRepairPriority===id){window.SolomonHistorical.setRailwayRepairPriority(strategicState,null);addStratLog('【鉄道復旧】復旧優先を解除しました（自動復旧は続きます）。');renderDetailPanel();return;}const q=window.SolomonHistorical.railwayRepairQuote(strategicState,b.id,id);window.SolomonHistorical.setRailwayRepairPriority(strategicState,id);addStratLog(`【鉄道復旧】優先区間を設定しました。工兵${q.engineersRequired}名分とセメント${q.costPerTurn.cement}・鉄鋼${q.costPerTurn.iron}/ターンで状態が22/ターン回復し、約${Math.ceil((100-(window.SolomonHistorical?.railwayCondition?.(strategicState,id)??100))/22)}ターンで完了見込みです${q.blockers.length?`（現在は${q.blockers[0]}のため進みません）`:''}。`);renderDetailPanel();});
      bindAll(det,'data-demolish-rail',async(id)=>{if(encounterLockBlocks('鉄道破壊',[],[b.id]))return;if(!await window.confirmDialog('この要衝区間を破壊して不通にしますか？自軍の輸送・行軍も止まります。'))return;const r=window.SolomonHistorical.demolishRailway(strategicState,b.id,id,playerSide);addStratLog(r.ok?r.summary:`破壊不可: ${r.reason}`,'combat');updateAll();});
      const expandClick=async(kind,label)=>{const q=api.baseExpansionQuote(strategicState,b,kind);if(!q.ok){addStratLog(`${label}拡張不可: ${q.blockers.join('／')}`);return;}if(!await window.confirmDialog(`${label}をLv${q.cur}からLv${q.targetLv}へ拡張しますか？セメント${q.cost.cement}・鉄鋼${q.cost.iron}（資材換算${q.cost.materialEquivalent}）・人的資源${q.cost.manpower}名・熟練工${q.cost.skilled}名を消費し、工期は${q.days}日です。`))return;const r=api.startBaseExpansion(strategicState,b,kind,playerSide);addStratLog(r.ok?`【基地建設】${b.short}${label}拡張を開始（残${r.job.daysLeft}日・セメント${r.job.cost.cement}・鉄鋼${r.job.cost.iron}）。`:`${label}拡張不可: ${r.reason}`);renderDetailPanel();};
      if ($('btn-expand-port')) $('btn-expand-port').onclick=()=>expandClick('port',b.riverPort?'河川港':'港湾');
      if ($('btn-expand-air')) $('btn-expand-air').onclick=()=>expandClick('airfield','飛行場');
      if ($('btn-base-facility')) $('btn-base-facility').onclick = () => ui.renderFacilityModal(getUiCtx(), b.id);
      if ($('btn-base-drill')) $('btn-base-drill').onclick = () => { if (encounterLockBlocks('訓練', [], [b.id])) return; const r = api.executeUnitTraining(strategicState, 'base', b.id); if (!r.ok) return addStratLog(`訓練不可: ${r.reason}`); addStratLog(r.summary, 'tech'); updateAll(); };
      if ($('btn-base-ferry')) $('btn-base-ferry').onclick = () => { if (encounterLockBlocks('基地間空輸', [], [b.id])) return; ui.openFerryModal(b, getUiCtx()); };
      if ($('btn-base-pool')) $('btn-base-pool').onclick = () => { if (encounterLockBlocks('備蓄配備', [], [b.id])) return; ui.renderFactoryAndPoolModal(getUiCtx(), b.id, 'pool'); };
      bindAll(det, 'data-select-docked-fleet', (fid) => { selectedType = 'fleet'; selectedId = fid; lastFleetId = fid; routeAssignMode = false; airOrderMode = null; soEditing = false; updateAll(); });
      if ($('btn-sail-to-base') && sailFleet) $('btn-sail-to-base').onclick = () => {
        // 海戦判断ロックは出港を伴う場合だけ（監査2026-12-24: 航路見直しは可能という
        // 設計と、海図タップ側の判定に揃える。入港は到着後の別操作でロックされる）
        if (sailFleet.dockedBaseId && encounterLockBlocks('出港', [sailFleet.id])) return;
        routeAssignMode = false;
        const plan = api.planFleetRouteToBase(strategicState, sailFleet, b);
        if (!plan.ok) { addStratLog(`航行不可: ${plan.reason}`, 'combat'); return; }
        if (sailFleet.dockedBaseId) setFleetDockState(sailFleet, null);
        sailFleet.waypoints = plan.waypoints;
        addStratLog(`【航行命令】${sailFleet.short}は${b.short}へ向かいます（約${plan.nm}nm${plan.path.length > 1 ? `・${plan.path.map((id) => strategicState.bases.find((x) => x.id === id)?.short).filter(Boolean).join('→')}` : ''}）。到着後は入港ボタンで入港してください。`);
        selectedType = 'fleet'; selectedId = sailFleet.id; updateAll();
      };
    }

    function renderFleetDetail(f, playerSide, dInfo, curTurn, det) {
      api.ensureFleetIntel(f);
      if (f.owner === playerSide) lastFleetId = f.id;
      const isOwn = f.owner === playerSide, alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (!isFriendlyOwner(f.owner, playerSide)) {
        // 戦場の霧: 非友好艦隊は索敵精度の範囲だけ表示する（燃料・弾薬・積載・航路予定は不明）。
        const rq = smap.reconQuality ? smap.reconQuality(f, strategicState.bases, strategicState.fleets, playerSide, dInfo.year, dInfo.month) : 0;
        const colF = smap.resolveDiplomaticColor(f.owner, playerSide, dInfo.year, dInfo.month);
        if (rq <= 0) { det.innerHTML = `<div class="box"><b style="color:${colF};font-size:12px;">未確認艦隊</b><br>接触を失いました。現在の位置・編成・状態は不明です（索敵で再び捉えてください）。</div>`; return; }
        // 敵艦隊表示A案: 艦種・隻数・針路・速力は推定のみ（正確な隻数は近接目視だけ）
        const est = smap.fleetDisplayEstimate?.(f, rq, playerSide, dInfo.year, curTurn, strategicState);
        if (rq === 1) { det.innerHTML = `<div class="box"><b style="color:${colF};font-size:12px;">未確認艦隊（規模：${est?.sizeBand || '不明'}）</b><br>艦種・隻数・針路・速力・燃料・積載は不明です。<br><span style="color:#9bc5e8;">近づいて索敵すると、編成が詳しく分かります。</span></div>`; return; }
        if (rq === 2) { det.innerHTML = `<div class="box"><b style="color:${colF};font-size:12px;">${api.ownerLabel(f.owner)}艦隊（推定）</b><br>${est?.topLabel ? `${est.topLabel}含む可能性・` : ''}約${est?.count || '?'}隻?（${est?.roles || ''}）<br>針路: ${est?.headingText || '不明'}／速力: ${est?.speedBandLabel || '不明'}（推定）<br><span style="color:#9bc5e8;">艦種・隻数には誤認・誤差の可能性があります。艦名・燃料・弾薬・積載は不明です。</span></div>`; return; }
        det.innerHTML = `<div class="box"><b style="color:${colF};font-size:12px;">${f.name}</b> [${api.ownerLabel(f.owner)}]<br>${est?.closeVisual ? `確認艦: <b>${est.count}隻</b>（${alive.map((sh) => sh.name).join('・')}）` : `推定隻数: <b>約${est?.count || '?'}隻?</b>（${est?.roles || ''}）<br>針路: ${est?.headingText || '不明'}／速力: ${est?.speedBandLabel || '不明'}（推定。正確な隻数は近接目視でのみ分かります）`}<br><span style="color:#9bc5e8;">燃料・弾薬・積載部隊・貨物・航路予定は不明です。</span></div>`;
        return;
      }
      const col = smap.resolveDiplomaticColor(f.owner, playerSide, dInfo.year, dInfo.month);
      if (!isOwn) {
        // 同盟艦隊は概況のみ（艦名一覧・燃料・弾薬・積載・航路は出さない。
        // 真値漏れ是正第3段階2027-01-01）
        const docked = f.dockedBaseId
          ? strategicState.bases.find((b) => b.id === f.dockedBaseId) : null;
        const countText = api.overviewCountText
          ? api.overviewCountText(alive.length, { key: f.id, observer: playerSide, turn: curTurn, kind: 'allyFleetShips' }, '隻')
          : '数隻';
        det.innerHTML = `<div class="box"><b style="color:${col};font-size:12px;">${f.name}</b> [${api.ownerLabel(f.owner)}・同盟艦隊]<br>規模: <b>${countText}規模</b>（概況）<br>状態: ${docked ? `${docked.short}に入港中（概況）` : '航行中（概況）'}<br><span style="color:#9bc5e8;">同盟艦隊のため、艦名一覧・燃料・弾薬・積載・航路予定は表示しません。</span></div>`;
        return;
      }
      let dockedBase = f.dockedBaseId ? strategicState.bases.find((b) => b.id === f.dockedBaseId) : null;
      const treatyDock = Boolean(dockedBase && api.canFleetTreatyDock?.(strategicState, f, dockedBase));
      if (dockedBase && ((!isFriendlyOwner(dockedBase.owner, f.owner) && dockedBase.accessOwner !== f.owner && !treatyDock) || !api.canFleetDock(f, dockedBase).ok)) {
        f.dockedBaseId = null;
        dockedBase = null;
      }
      const entryBase = !dockedBase && isOwn ? findNearbyEntryBase(f, strategicState.bases) : null;
      const treatyEntry = Boolean(entryBase && api.canFleetTreatyDock?.(strategicState, f, entryBase));
      // 入港圏内の友好河川港へ遡航区分で入れない場合は、入港ボタンが無言で
      // 出ない状態にせず理由を表示する（2026-12-23監査）
      const blockedRiverDock = !dockedBase && isOwn && !entryBase
        ? (strategicState.bases || [])
          .filter((b) => b.riverPort && (isFriendlyOwner(b.owner, f.owner) || b.accessOwner === f.owner || api.isTreatyPortBase?.(b))
            && api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 45 && !api.canFleetDock(f, b).ok)
          .sort((a, b) => api.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null
        : null;
      const blockedRiverDockHtml = blockedRiverDock
        ? `<br><span style="color:#fca5a5;">[入港不可] ${api.canFleetDock(f, blockedRiverDock).reason}</span>` : '';
      // 条約港では積載・揚陸はできないため、揚陸先候補から外す
      // 揚陸は港Lv0の自軍canLand拠点でも可（戦術画面と同条件）。
      // 入港（entryBase）不可でも近接揚陸先を探す（2026-12-28再点検）。
      const nearUnloadBase = isOwn && !treatyDock ? (dockedBase || (entryBase && (isFriendlyOwner(entryBase.owner, f.owner) || entryBase.accessOwner === f.owner) ? entryBase : null)
        || api.findNearbyFriendlyUnloadBase?.(f, 45, strategicState.bases)?.base || null) : null;
      const nearAirBase = isOwn ? findNearbyAirTransferBase(f, strategicState.bases, 85) : null;
      const hasTroops = (f.troopLoad || []).some((u) => (u.manpower || 0) > 0);
      const hasCargoLoad = Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0);
      // 物資のみでも友軍橋頭堡への補給揚陸はできる（戦術画面と揃える。監査）
      const landingTarget = isOwn && !dockedBase && (hasTroops || hasCargoLoad)
        ? findNearbyBase(f, strategicState.bases, 45, (b) => b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner)
          && (hasTroops || (b.groundUnits || []).some((u) => u.owner === f.owner
            && !u.marching && u.initialGarrison === false && (u.manpower || 0) > 0))
          && (b.canLand !== false || (b.riverPort && api.riverLandingCheck?.(strategicState, f, b)?.ok)))
        : null;
      // 河川揚陸の条件（下流港確保・遡航区分）を満たさない敵河川港が
      // 近くにある場合は、ボタンが出ない理由を表示する（3c）
      const blockedRiverLanding = isOwn && !dockedBase && (hasTroops || hasCargoLoad) && !landingTarget?.riverPort
        ? (strategicState.bases || [])
          .filter((b) => b.riverPort && b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner)
            && api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 45
            && !api.riverLandingCheck?.(strategicState, f, b)?.ok)
          .sort((a, b) => api.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null
        : null;
      const blockedRiverLandingHtml = blockedRiverLanding
        ? `<br><span style="color:#fca5a5;">[河川揚陸不可] ${api.riverLandingCheck(strategicState, f, blockedRiverLanding).reason}</span>` : '';
      // 上陸ボタンが出ない理由（2026-12-25）: 最寄りの上陸先候補までの距離と
      // 不足条件を1行で出す。積載済み艦隊か、候補が近い場合だけ表示して
      // 通常の艦隊詳細を埋めない。河川揚陸の詳細理由は上の行と重ねない。
      const landingGuideHtml = (() => {
        if (!isOwn || landingTarget) return '';
        const near = nearestLandingCandidate(f);
        if (!near) return '';
        const loaded = hasTroops || hasCargoLoad;
        if (!loaded && near.nm > 300) return '';
        const lacks = [];
        if (dockedBase) lacks.push('入港中（出港が必要です）');
        if (!loaded) lacks.push('部隊・物資が未積載（自軍港で「積載」から乗せてください）');
        else if (!hasTroops) lacks.push('物資のみ積載（部隊なしでは橋頭堡のある拠点への補給揚陸だけ可能です）');
        if (near.nm > 45) lacks.push(`あと約${Math.ceil(near.nm - 45)}nm近づく必要があります`);
        if (near.base.riverPort && !blockedRiverLanding
          && !api.riverLandingCheck?.(strategicState, f, near.base)?.ok) {
          lacks.push(api.riverLandingCheck(strategicState, f, near.base).reason);
        }
        if (!lacks.length) lacks.push('条件を確認してください（今ターンの泊地作戦実施済み等）');
        return `<br><span style="color:#fde68a;">[上陸条件] 最寄りの上陸先候補: ${near.base.short}（${api.ownerLabel(near.base.owner)}・約${Math.round(near.nm)}nm）— 不足: ${lacks.join('／')}</span>`;
      })();
      // 上陸可能バッジ（2026-12-25）: 横画面の狭い左パネルでも艦隊名直下で
      // 気づけるよう出し、押すと下の上陸ボタンまでスクロールする。
      const landingBadgeHtml = landingTarget
        ? `<br><button type="button" class="chip warn" id="btn-landing-jump" style="margin-top:3px;">[上陸可能] ${landingTarget.short}へ${!hasTroops ? '橋頭堡補給揚陸' : landingTarget.riverPort ? '河川揚陸' : '強襲上陸'}できます（押すと実行ボタンへ移動）</button>`
        : '';
      // 敵河川港への艦砲射撃（揚陸条件を満たさなくても遡航区分内なら砲撃できる）
      const riverBombardTarget = isOwn && !dockedBase && !landingTarget
        ? findNearbyBase(f, strategicState.bases, 45, (b) => b.riverPort && b.owner !== 'NEUTRAL'
          && b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner) && api.canFleetDock(f, b).ok)
        : null;
      const midgetMother = alive.find((sh) => (shipApi.SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > 0);
      const midgetCount = alive.reduce((a, sh) => a + (shipApi.ensureShipState?.(sh)?.midgetCount ?? sh.midgetCount ?? 0), 0);
      const midgetTechOk = (strategicState.factions[f.owner]?.unlockedTechs || []).includes('jp_midget_sub');
      const midgetTarget = isOwn && !dockedBase && midgetMother && midgetCount > 0 && midgetTechOk
        ? findNearbyBase(f, strategicState.bases, 60, (b) => b.owner !== 'NEUTRAL' && b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner) && api.isAtWar(strategicState, f.owner, b.owner))
        : null;
      const midgetReplenishBase = isOwn && dockedBase && !treatyDock && midgetMother && midgetTechOk && (dockedBase.portLv || 0) >= 3
        && alive.some((sh) => (shipApi.SHIP_CLASSES[sh.classKey]?.midgetCap || 0) > (shipApi.ensureShipState?.(sh)?.midgetCount ?? 0)) ? dockedBase : null;
      const mergeCands = isOwn && !f.ratTransport && api.findNearbyMergeableFleets ? api.findNearbyMergeableFleets(f, strategicState.fleets, 30) : [];
      const nearbyOilers = isOwn && !dockedBase && api.findNearbyOilerFleets ? api.findNearbyOilerFleets(f, strategicState.fleets, 45) : [];
      const moveSpec = api.getFleetMovementSpec(f, strategicState.factions[f.owner]);
      const routeStats = api.calcFleetRouteStats(f, undefined, strategicState.factions[f.owner], { strategic: true });
      const estTurns = window.SolomonConstants.hoursToStrategicTurnsCeil(routeStats.hours, 0);

      const trainSt = treeApi?.getUnitTrainingStatus
        ? treeApi.getUnitTrainingStatus(strategicState, 'fleet', f.id)
        : { canTrain: (f.trainedTurn || 0) < curTurn, btnLabel: (f.trainedTurn || 0) >= curTurn ? '演習実施済' : '艦隊演習' };

      const assignedConvoy = (strategicState.autoConvoys || []).find((ac) => ac.fleetId === f.id && ac.active);
      const convoyRouteBadge = assignedConvoy ? `<br><span style="color:#5eead4;">[定期航路] <b>${assignedConvoy.name}</b></span>` : '';
      // 鼠輸送（封鎖第3段階）: 入港中の高速艦隊から、補給の細った自軍拠点へ
      const ratOp = f.ratTransport || null;
      const ratTarget = ratOp ? strategicState.bases.find((b) => b.id === ratOp.targetId) : null;
      const ratHome = ratOp ? strategicState.bases.find((b) => b.id === ratOp.homeId) : null;
      const ratBadge = ratOp ? `<br><span style="color:#fda4af;">[鼠輸送] ${ratOp.phase === 'return' ? `${ratHome?.short || '積出港'}へ帰投中` : `${ratTarget?.short || '宛先'}へ航行中`}（高速・回避優先、揚陸後は自動帰投）</span>` : '';
      const ratInfo = isOwn && dockedBase && !treatyDock && !ratOp && api.ratTransportCandidateInfo
        ? api.ratTransportCandidateInfo(strategicState, f) : null;
      const ratCandidates = ratInfo ? ratInfo.candidates.slice(0, 4) : [];
      const ratMoreHtml = ratInfo && ratInfo.totalCandidates >= 5
        ? `<span class="chip">ほか${ratInfo.totalCandidates - ratCandidates.length}件</span>` : '';
      const ratHtml = ratCandidates.length
        ? `<div class="box" style="border-color:#fda4af;"><b>鼠輸送（高速艦で封鎖下の拠点へ弾薬・糧食を運ぶ）:</b><div class="chip-row">${ratCandidates.map((x) => `<button type="button" class="chip ok" data-rat-target="${x.base.id}" title="補給到達率${Math.round(x.quote.rate * 100)}%の${x.base.short}へ弾薬${x.quote.cargo.ammo}・糧食${x.quote.cargo.food}を運び、揚陸後に${dockedBase.short}へ帰投します">鼠輸送: ${x.base.short}（到達率${Math.round(x.quote.rate * 100)}%・弾薬${x.quote.cargo.ammo}／糧食${x.quote.cargo.food}・約${x.quote.distNm}nm）</button>`).join('')}${ratMoreHtml}</div><div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">駆逐艦・高速輸送艦・軽巡・潜水艦だけの艦隊で実施できます。航行中は高速・回避優先になり、接触すれば海戦で裁かれます。</div></div>`
        : (ratInfo?.eligibleFleet && ratInfo.zeroReason
          ? `<div class="box" style="border-color:#fda4af;">鼠輸送: 候補なし（${ratInfo.zeroReason.text}）</div>` : '');

      const resKeys = Array.from(new Set([...(api.getAllResourceTypes ? api.getAllResourceTypes().map((r) => r.key) : []), ...(api.SUPPLY_TYPES || []).map((s) => s.key)]));
      const cargoItems = f.cargoLoad ? resKeys.filter((k) => (f.cargoLoad[k] || 0) > 0).map((k) => `${api.getResourceLabel(k)}${f.cargoLoad[k]}`) : [];
      const troopItems = Array.isArray(f.troopLoad) ? f.troopLoad.filter((u) => (u.manpower || 0) > 0).map((u) => `${u.name}(${u.manpower}名)`) : [];
      const hasCargoOrTroops = cargoItems.length > 0 || troopItems.length > 0;
      const cargoBannerHtml = hasCargoOrTroops ? `<br><span style="color:#fde68a;">[積載貨物・部隊] ${[...cargoItems, ...troopItems].join('・')}</span>` : '';

      const eqSummaryStr = ui.formatEquipmentSummary ? ui.formatEquipmentSummary(f.equipmentCargo) : '';
      const eqCargoText = eqSummaryStr ? `<br><span style="color:#7dd3fc;">[輸送機材] ${eqSummaryStr}</span>` : '';

      const oilerInfo = api.getFleetAvailableOilerFuel ? api.getFleetAvailableOilerFuel(f) : { total: 0, cargoTotal: 0, tankFuel: 0, hasOiler: false };
      // 積載燃料だけを自艦隊の追加燃料として表示する（タンク余剰は艦隊燃料
      // そのものなので加算表示しない。別艦隊への供給余力としてのみ併記）
      const oilerBadge = (oilerInfo.cargoTotal > 0 || oilerInfo.hasOiler)
        ? `<br><span style="color:#5eead4;">[積載燃料] <b>${Math.round(oilerInfo.cargoTotal)}</b>${oilerInfo.hasOiler ? '（随伴油槽船あり・移動で自動使用）' : '（移動で自動使用）'}${oilerInfo.tankFuel > 0 ? `／別艦隊への給油余力 ${Math.round(oilerInfo.total)}` : ''}</span>`
        : '';

      const fuelRatioInfo = api.getFleetFuelRatio ? api.getFleetFuelRatio(f) : { dieselRatio: 0 };
      const fuelTypeLabel = fuelRatioInfo.dieselRatio >= 0.8 ? '軽油' : (fuelRatioInfo.dieselRatio > 0 ? '重油・軽油混成' : '重油');
      const wxHereFleet = (f.type === 'SS' && f.subDepth !== 'surface') ? null
        : window.SolomonWeather?.getWeatherAt?.(f.lat, f.lon, dInfo.month, dInfo.day, dInfo.year, { seed: strategicState.weatherSeed });
      const estTurnFuel = Math.max(1, Math.round((moveSpec.fuelPerHour || 8) * 0.35 * window.SolomonConstants.STRATEGIC_TURN_HOURS * Math.max(0.5, wxHereFleet?.fuelMul ?? 1)));
      const statusText = dockedBase
        ? (treatyDock
          ? `条約港停泊中: <b>[泊]${dockedBase.short}</b>（平時の停泊と最低限の補給のみ。燃料は最大の半分まで・弾薬50%まで。修理・改装・積載・揚陸は不可。交戦開始で失効）`
          : `入港中: <b>[泊]${dockedBase.short}</b>（拠点格納・自動補給圏内）`)
        : f.waypoints?.length ? `外洋航行予定: ${routeStats.nm}nm（約${estTurns}ターン / ${estTurns * 3}日・燃料約${routeStats.fuelCost}${routeStats.weatherNavMul < 1 ? `・荒天で航行×${routeStats.weatherNavMul}` : ''}${routeStats.outOfFuel ? '・燃料不足' : ''}）`
        : entryBase ? `外洋待機中（<b>${entryBase.short}</b> 入港圏内 ${Math.round(api.calcNauticalMiles(f.lat, f.lon, entryBase.lat, entryBase.lon))}nm）` : '外洋待機中';

      const fleetStormText = isOwn ? approachingStormText(f.lat, f.lon, playerSide, dInfo) : '';
      const fleetStormHtml = fleetStormText ? `<br><span style="color:#fda4af;">[天候] ${fleetStormText}</span>` : '';
      const speedModes = [['eco', `経済(${moveSpec.ecoKt}kt)`], ['cruise', `通常(${moveSpec.cruiseKt}kt)`], ['max', `高速(${moveSpec.maxKt}kt)`]];
      const speedModeHtml = isOwn
        ? `<div style="margin-top:4px;font-size:10px;"><b>航行速度モード:</b> <span style="color:#9bc5e8;">外洋燃料消費 約${estTurnFuel}/ターン</span><div class="chip-row">${speedModes.map(([mk, lbl]) => `<button type="button" class="chip ${moveSpec.mode === mk ? 'active' : ''}" data-speed-mode="${mk}">${lbl}</button>`).join('')}</div></div>`
        : '';

      const missions = [['decisive','決戦'],['patrol','哨戒'],['escort','護衛'],['raiding','通商破壊'],['avoid','回避']];
      const stances = [['aggressive','積極'],['cautious','慎重'],['avoid','回避優先']];
      const formationSpec = shipApi.getFormationSpec ? shipApi.getFormationSpec(f.formation, strategicState.factions?.[f.owner]?.doctrine) : null;
      const formationHtml = isOwn ? `<div style="margin-top:4px;font-size:10px;"><b>艦隊陣形:</b> <span style="color:#9bc5e8;">${formationSpec?.desc || ''}</span><div class="chip-row">${Object.values(shipApi.FLEET_FORMATIONS || {}).map((fm) => `<button type="button" class="chip ${formationSpec?.key === fm.key ? 'active' : ''}" data-fleet-formation="${fm.key}" title="${fm.desc}">${fm.name}</button>`).join('')}</div></div>` : '';
      const missionHtml = isOwn ? `<div style="margin-top:4px;font-size:10px;"><b>作戦任務:</b><div class="chip-row">${missions.map(([mk,lbl])=>`<button type="button" class="chip ${(f.mission||'patrol')===mk?'active':''}" data-fleet-mission="${mk}">${lbl}</button>`).join('')}</div><b>交戦姿勢:</b><div class="chip-row">${stances.map(([mk,lbl])=>`<button type="button" class="chip ${(f.stance||'cautious')===mk?'active':''}" data-fleet-stance="${mk}">${lbl}</button>`).join('')}</div><span style="color:#9bc5e8;">任務: 決戦=交戦距離拡大／哨戒=索敵強化＋交戦距離やや拡大／護衛=対潜強化／通商破壊=潜水艦の雷撃機会増／回避=交戦回避率上昇。姿勢: 積極=交戦距離拡大／慎重=回避率25%／回避優先=回避率60%</span></div>` : '';

      const rendezvousHtml = isOwn && nearbyOilers.length
        ? `<div class="box" style="border-color:#2dd4bf;"><b>洋上給油（45nm以内の友軍油槽船団）:</b><div class="chip-row">${nearbyOilers.map((o) => `<button type="button" class="chip ok" data-rendezvous-refuel="${o.fleet.id}">給油受領: ${o.fleet.short}（供給余力 ${o.avail.total} / ${Math.round(o.nm)}nm）</button>`).join('')}</div></div>`
        : '';

      let convoyFlagHtml = '';
      if (isOwn && f.type === 'TP') {
        const hasEscort = api.hasConvoyEscortShip(f);
        convoyFlagHtml = `<div class="box" style="border-color:#ffd166;"><b>輸送船団・戦術指揮＆定期航路:</b> ${f.tacticalCommand ? '<span style="color:#b7eb8f;">戦術指揮：有効</span>' : '<span style="color:#ffd599;">戦術指揮：無効（自動解決）</span>'}<div class="chip-row"><button type="button" class="chip ${f.tacticalCommand ? 'active' : ''}" id="btn-toggle-convoy-flag" ${!hasEscort && !f.tacticalCommand ? 'disabled' : ''}>${f.tacticalCommand ? '戦術指揮を解除' : '戦術指揮を有効化'}</button><button type="button" class="chip ok" id="btn-fleet-autoconvoy">定期輸送航路を設定</button></div>${!hasEscort ? '<div style="font-size:9.5px;color:#ff7875;margin-top:2px;">※護衛艦・防空基幹船・特設巡洋艦1隻以上の編入で戦術指揮を有効化できます</div>' : ''}</div>`;
      }

      let carrierTransferHtml = '';
      if (isOwn && nearAirBase) {
        const fleetAirMap = {};
        alive.forEach((sh) => Object.entries(sh.airUnits || {}).forEach(([ak, c]) => { if (c > 0) fleetAirMap[ak] = (fleetAirMap[ak] || 0) + c; }));
        const airKeys = Object.keys(fleetAirMap);
        if (airKeys.length) {
          carrierTransferHtml = `<div class="box" style="border-color:#52c41a;"><b>艦載機を${nearAirBase.short}へ空輸補充（片道発進）:</b><div class="chip-row">${airKeys.map((ak) => `<button type="button" class="chip ok" data-cv-transfer="${ak}:${Math.min(6, fleetAirMap[ak])}">${airApi?.AIRCRAFT_TYPES?.[ak]?.short || '航空機'}(${fleetAirMap[ak]}機) → 6機発進補充</button>`).join('')}</div></div>`;
        }
      }

      // 艦載機修理中機の表示（第2段階）: 自軍艦隊のみ正確表示。敵・同盟の
      // 修理状況は出さない（真値漏れ防止）。
      const shipAirRepairHtml = (() => {
        if (!isOwn) return '';
        const rows = alive.map((sh) => {
          const q = Array.isArray(sh.airRepairQueue) ? sh.airRepairQueue.filter((e) => (e.count || 0) > 0) : [];
          if (!q.length) return '';
          const total = q.reduce((a, e) => a + e.count, 0);
          const light = q.filter((e) => e.severity !== 'heavy').reduce((a, e) => a + e.count, 0);
          const byKey = {};
          q.forEach((e) => { byKey[e.key] = (byKey[e.key] || 0) + e.count; });
          const detail = Object.entries(byKey).map(([k, v]) => `${airApi?.AIRCRAFT_TYPES?.[k]?.short || k} ${v}機`).join('・');
          const repairBonus = api.shipAirRepairCapacityBonus
            ? api.shipAirRepairCapacityBonus(f, strategicState.fleets, dockedBase) : 0;
          const cap = api.shipAirRepairCapacityOf ? api.shipAirRepairCapacityOf(sh, repairBonus) : 1;
          const nextTurn = api.shipAirRepairNextTurnReturnCount ? api.shipAirRepairNextTurnReturnCount(sh, repairBonus) : 0;
          const parts = sh.airSpareParts || {};
          const partsCap = api.shipAirSparePartsCap ? api.shipAirSparePartsCap(sh) : { aluminum: 0, iron: 0 };
          return `<div style="margin-top:2px;font-size:10px;color:#fcd34d;">${sh.name} 修理中: ${total}機（小破${light}機／中破${total - light}機: ${detail}）・中破の同時修理${cap}機まで${repairBonus ? `（港・工作艦支援+${repairBonus}込み）` : ''}${nextTurn ? `・次ターン復帰見込み${nextTurn}機` : ''}・予備部品 アルミ${parts.aluminum ?? partsCap.aluminum}/${partsCap.aluminum}・鉄鋼${parts.iron ?? partsCap.iron}/${partsCap.iron}（入港時に港在庫から補充）</div>`;
        }).filter(Boolean);
        return rows.join('');
      })();

      let actionsHtml = '';
      if (isOwn) {
        const btns = [
          dockedBase ? '<button type="button" class="chip" id="btn-strat-undock">出港（外洋へ）</button>' : '',
          entryBase ? `<button type="button" class="chip ok" id="btn-strat-dock">${entryBase.short}へ${treatyEntry ? '条約港停泊' : '入港'}</button>` : '',
          // 鼠輸送・定期航路の担当中は航路指定でwaypointを上書きできないよう無効化（監査2026-12-24）
          (ratOp || assignedConvoy)
            ? `<button type="button" class="chip" disabled title="${ratOp ? '鼠輸送中' : '定期航路担当中'}は航路指定できません（中止・解除後に指定してください）">広域航路を指定（${ratOp ? '鼠輸送中' : '定期航路担当中'}は不可）</button>`
            : `<button type="button" class="chip ${routeAssignMode ? 'active' : ''}" id="btn-strat-route">${routeAssignMode ? '航路指定中（目標をタップ／再押下で取消）' : '広域航路を指定'}</button>`,
          f.waypoints?.length ? '<button type="button" class="chip warn" id="btn-strat-clear-route">航路消去</button>' : '',
          `<button type="button" class="chip drill" id="btn-fleet-drill" ${trainSt.canTrain ? '' : 'disabled'}>${trainSt.btnLabel}</button>`,
          alive.length >= 2 && !ratOp ? '<button type="button" class="chip" id="btn-strat-split">艦隊分離</button>' : '',
           alive.length >= 2 && dockedBase && !treatyDock ? (() => { const dq = api.disbandFleetQuote?.(strategicState, f.id, playerSide); return dq &&!dq.ok? `<button type="button" class="chip warn" disabled title="${dq.reason}">艦隊解散不可: ${dq.reason}</button>`: '<button type="button" class="chip warn" id="btn-fleet-disband">艦隊解散（単艦待機へ）</button>';})(): '',
          dockedBase && !treatyDock ? `<button type="button" class="chip ok" id="btn-open-load">積載(${dockedBase.short})</button>` : '',
          ratOp ? '<button type="button" class="chip warn" id="btn-rat-cancel">鼠輸送を中止</button>' : '',
          hasCargoOrTroops && nearUnloadBase ? `<button type="button" class="chip ok" id="btn-unload-cargo" ${f.portOpDoneTurn===curTurn?'disabled':''}>物資・部隊を${nearUnloadBase.short}へ揚陸${f.portOpDoneTurn===curTurn?'（今ターンは実施済み）':''}</button>` : '',
          eqSummaryStr && nearUnloadBase ? `<button type="button" class="chip ok" id="btn-unload-eq" ${f.portOpDoneTurn===curTurn?'disabled':''}>輸送機材を${nearUnloadBase.short}へ揚陸${f.portOpDoneTurn===curTurn?'（今ターンは実施済み）':''}</button>` : '',
          midgetTarget ? `<button type="button" class="chip warn" id="btn-midget-strike">甲標的発進: ${midgetTarget.short}（搭載${midgetCount}隻）</button>` : '',
          midgetReplenishBase ? `<button type="button" class="chip ok" id="btn-midget-replenish">甲標的再搭載（${midgetReplenishBase.short}・資材消費）</button>` : '',
          riverBombardTarget ? `<button type="button" class="chip warn" id="btn-river-bombard" ${f.portOpDoneTurn===curTurn?'disabled':''}>${f.portOpDoneTurn===curTurn?'艦砲射撃（今ターンは実施済み）':'艦砲射撃'}: ${riverBombardTarget.short}（河川港）</button>` : '',
          landingTarget ? `${landingTarget.owner !== 'NEUTRAL' ? `<button type="button" class="chip" id="btn-amphib-prep" ${f.portOpDoneTurn===curTurn?'disabled':''}>${f.portOpDoneTurn===curTurn?'上陸準備砲撃（今ターンは実施済み）':'上陸準備砲撃'}: ${landingTarget.short}（準備度${window.SolomonShips?.getLandingPrepPoints?window.SolomonShips.getLandingPrepPoints(f,landingTarget,curTurn):(f.amphibPrep?.baseId===landingTarget.id?f.amphibPrep.points||0:0)}/5・同盟共有）</button>` : ''}<button type="button" class="chip warn" id="btn-amphib-landing" ${f.portOpDoneTurn===curTurn?'disabled':''}>${f.portOpDoneTurn===curTurn?(landingTarget.riverPort?'河川揚陸（今ターンは実施済み）':'強襲上陸（今ターンは実施済み）'):(!hasTroops?'橋頭堡補給揚陸':landingTarget.riverPort?'河川揚陸':'強襲上陸')}: ${landingTarget.short}（${api.ownerLabel(landingTarget.owner)}${landingTarget.riverPort?'・受入量は小さい（港規模で変動）':''}）</button>` : ''
        ].filter(Boolean);
        actionsHtml = `<div class="chip-row">${btns.join('')}</div>`;
      }

      // 混成合流の警告（河川港第3段階3a）: 合流禁止はしないが、河川艦艇の
      // 沿岸上限に艦隊全体が制限されることを合流前に知らせる
      const mixedMergeCoastalMax = (other) => {
        const ships = [...alive, ...(other.ships || []).filter((s) => !s.sunk)];
        const riverine = ships.filter((s) => shipApi.SHIP_CLASSES?.[s.classKey]?.riverine);
        if (!riverine.length || riverine.length === ships.length) return null;
        return Math.min(...riverine.map((s) => window.SolomonLogistics.shipCoastalMaxNm(shipApi.SHIP_CLASSES[s.classKey])));
      };
      const mergeHtml = mergeCands.length ? `<div class="box"><b>同海域の友軍艦隊と合流・統合:</b><div class="chip-row">${mergeCands.map((mc) => { const cm = mixedMergeCoastalMax(mc.fleet); return `<button type="button" class="chip ok" data-strat-merge="${mc.fleet.id}">合流: ${mc.fleet.short}(${(mc.fleet.ships || []).filter((s) => !s.sunk).length}隻)${cm !== null ? ` ⚠河川艦艇混成（沿岸${cm}nm制限）` : ''}</button>`; }).join('')}</div>${mergeCands.some((mc) => mixedMergeCoastalMax(mc.fleet) !== null) ? '<div style="color:#fde68a;font-size:9.5px;margin-top:3px;">⚠ 河川艦艇と海洋艦が混成になると、河川艦艇の沿岸上限を超える外洋航行は艦隊全体でできなくなります（分離すれば戻ります）。</div>' : ''}</div>` : '';

      det.innerHTML = `<div class="box"><b style="color:${col};font-size:12px;">${f.name}</b> [${api.ownerLabel(f.owner)}]${landingBadgeHtml}<br>稼働艦: <b>${alive.length}隻</b>（${alive.map((sh) => sh.name).join('・')}）<br>燃料(${fuelTypeLabel}): <b style="${(f.fuel || 0) <= 0 ? 'color:#f87171;' : ''}">${Math.round(f.fuel)}/${f.maxFuel}</b> ｜ 弾薬: ${f.ammoPct ?? 100}%<br>${statusText}${fleetStormHtml}${blockedRiverDockHtml}${blockedRiverLandingHtml}${landingGuideHtml}${oilerBadge}${convoyRouteBadge}${ratBadge}${f.aiEvacuation ? `<br><span style="color:#fda4af;">[孤立拠点撤収] ${strategicState.bases.find((b) => b.id === f.aiEvacuation.toId)?.short || '撤収先'}へ引き揚げ中</span>` : ''}${cargoBannerHtml}${eqCargoText}${speedModeHtml}${formationHtml}${missionHtml}${isOwn ? buildAirPanelHtml('fleet', f) : ''}${shipAirRepairHtml}${actionsHtml}${isOwn ? '' : '<div style="font-size:9.5px;color:#9bc5e8;margin-top:3px;">同盟艦隊です。航行・作戦の運用は同盟国が担当します。</div>'}</div>${rendezvousHtml}${carrierTransferHtml}${convoyFlagHtml}${ratHtml}${mergeHtml}`;

      bindAll(det, 'data-speed-mode', (mk) => { f.speedMode = mk; updateAll(); });
      bindAll(det, 'data-fleet-mission', (mk) => { f.mission = mk; addStratLog(`${f.short}: 作戦任務を「${{decisive:'決戦',patrol:'哨戒',escort:'護衛',raiding:'通商破壊',avoid:'回避'}[mk]}」に設定。`); updateAll(); });
      bindAll(det, 'data-fleet-stance', (mk) => { f.stance = mk; updateAll(); });
      bindAll(det, 'data-fleet-formation', (fk) => { if (!shipApi.FLEET_FORMATIONS?.[fk]) return; f.formation = fk; addStratLog(`${f.short}: 陣形を「${shipApi.FLEET_FORMATIONS[fk].name}」に変更しました。`); updateAll(); });
      if (isOwn) bindAirPanel(det, 'fleet', f);
      bindAll(det, 'data-rendezvous-refuel', (oilerId) => {
        if (encounterLockBlocks('洋上給油', [f.id, oilerId])) return;
        const oiler = (strategicState.fleets || []).find((x) => x.id === oilerId);
        const r = api.refuelFleetAtSea(oiler, f);
        if (!r.ok) return addStratLog(`洋上給油不可: ${r.reason}`);
        addStratLog(r.summary, 'tech'); updateAll();
      });
      if ($('btn-fleet-drill')) $('btn-fleet-drill').onclick = () => { if (encounterLockBlocks('演習', [f.id])) return; const r = api.executeUnitTraining(strategicState, 'fleet', f.id); if (!r.ok) return addStratLog(`演習不可: ${r.reason}`); addStratLog(r.summary, 'tech'); updateAll(); };
      if ($('btn-fleet-autoconvoy')) $('btn-fleet-autoconvoy').onclick = () => { routeAssignMode = false; ui.renderAutoConvoyModal(getUiCtx()); };
      if ($('btn-strat-undock')) $('btn-strat-undock').onclick = () => { if (encounterLockBlocks('出港', [f.id])) return; const bName = dockedBase?.short || '泊地'; setFleetDockState(f, null); addStratLog(`${f.short}が${bName}から出港し、外洋へ展開しました。`); updateAll(); };
      if ($('btn-strat-dock') && entryBase) $('btn-strat-dock').onclick = () => { if (encounterLockBlocks('入港', [f.id], [entryBase.id])) return; setFleetDockState(f, entryBase); routeAssignMode = false; addStratLog(treatyEntry ? `【条約港停泊】${f.short}が${entryBase.short}へ停泊しました（平時の停泊と最低限の補給のみ。修理・改装・積載・揚陸は不可）。` : `【入港】${f.short}が${entryBase.short}へ入港しました。`); selectedType = 'base'; selectedId = entryBase.id; airOrderMode = null; soEditing = false; updateAll(); };
      if ($('btn-toggle-convoy-flag')) $('btn-toggle-convoy-flag').onclick = () => { const r = api.setConvoyTacticalFlag(f, !f.tacticalCommand); if (!r.ok) return addStratLog(r.reason); addStratLog(`${f.short}: 戦術指揮を${r.tacticalCommand ? '有効' : '無効'}にしました。`); updateAll(); };
      // 航路指定の入口では出港しない（2026-12-24）: 出港・ログ・海戦判断ロックは
      // 最初の有効な目標指定時。取消・他選択への切替では停泊状態は不変。
      if ($('btn-strat-route')) $('btn-strat-route').onclick = () => { routeAssignMode = !routeAssignMode; updateAll(); };
      if ($('btn-strat-clear-route')) $('btn-strat-clear-route').onclick = () => { f.waypoints = []; routeAssignMode = false; updateAll(); };
      if ($('btn-strat-split')) $('btn-strat-split').onclick = () => { if (encounterLockBlocks('艦隊分離', [f.id])) return; ui.openStratSplitModal(f, getUiCtx()); };
      if ($('btn-fleet-disband')) $('btn-fleet-disband').onclick = async () => { if (!await window.confirmDialog(`${f.name}（${alive.length}隻）を解散し、各艦を${dockedBase?.short || '港'}の単艦待機へ分けますか？燃料は隻数で按分されます。積載物資・部隊がある場合や修理・改装中の艦がいる場合は解散できません。`)) return; const r = api.disbandFleet(strategicState, f.id, playerSide); if (!r.ok) return addStratLog(`艦隊解散不可: ${r.reason}`); addStratLog(`【艦隊解散】${r.summary}`); selectedType = 'base'; selectedId = r.baseId; routeAssignMode = false; updateAll(); };
      if ($('btn-open-load') && dockedBase) $('btn-open-load').onclick = () => { if (encounterLockBlocks('積載', [f.id], [dockedBase.id])) return; ui.openLoadingModal(f, dockedBase, getUiCtx()); };
      bindAll(det, 'data-rat-target', (targetId) => {
        if (encounterLockBlocks('鼠輸送', [f.id], [targetId])) return;
        const r = api.startRatTransport(strategicState, f, targetId);
        if (!r.ok) return addStratLog(`鼠輸送不可: ${r.reason}`);
        routeAssignMode = false;
        addStratLog(r.summary, 'tech'); updateAll();
      });
      if ($('btn-rat-cancel')) $('btn-rat-cancel').onclick = () => { if (encounterLockBlocks('鼠輸送中止', [f.id])) return; const r = api.cancelRatTransport(f); if (!r.ok) return addStratLog(r.reason); addStratLog(r.summary, 'tech'); updateAll(); };
      if ($('btn-unload-cargo') && nearUnloadBase) $('btn-unload-cargo').onclick = () => {
        if (encounterLockBlocks('揚陸', [f.id], [nearUnloadBase.id])) return;
        const r = api.unloadFleetCargoToBase(f, nearUnloadBase, curTurn, strategicState);
        if (!r.ok) return addStratLog(`揚陸不可: ${r.reason}`);
        addStratLog(`【揚陸完了】${f.short}から${nearUnloadBase.short}へ揚陸（${r.summaryText}）。`, 'tech');
        updateAll();
      };
      if ($('btn-unload-eq') && nearUnloadBase) $('btn-unload-eq').onclick = () => { if (encounterLockBlocks('揚陸', [f.id], [nearUnloadBase.id])) return; const r = api.unloadFleetEquipmentToBase(strategicState, f, nearUnloadBase); if (!r.ok) return addStratLog(`揚陸不可: ${r.reason}`); addStratLog(r.summary, 'tech'); updateAll(); };
      if ($('btn-midget-strike') && midgetTarget) $('btn-midget-strike').onclick=()=>{if(encounterLockBlocks('甲標的発進',[f.id],[midgetTarget.id]))return;const r=shipApi.launchMidgetStrike(f,midgetTarget,strategicState);if(!r.ok)return addStratLog(`甲標的発進不可: ${r.reason}`);(r.logs||[]).forEach(l=>addStratLog(l,'combat'));updateAll();};
      if ($('btn-midget-replenish') && midgetReplenishBase) $('btn-midget-replenish').onclick=()=>{if(encounterLockBlocks('甲標的再搭載',[f.id],[midgetReplenishBase.id]))return;const r=shipApi.replenishMidgets(f,midgetReplenishBase,strategicState);if(!r.ok)return addStratLog(`甲標的再搭載不可: ${r.reason}`);addStratLog(r.summary,'tech');updateAll();};
      if ($('btn-river-bombard') && riverBombardTarget) $('btn-river-bombard').onclick=async()=>{if(encounterLockBlocks('艦砲射撃',[f.id],[riverBombardTarget.id]))return;const targetOwner=riverBombardTarget.owner;if(!api.isAtWar(strategicState,f.owner,targetOwner)){if(!await window.confirmDialog(`${riverBombardTarget.short}への艦砲射撃は宣戦布告となります。実行しますか？`))return;const warLogs=[];api.declareWar(strategicState,f.owner,targetOwner,warLogs);warLogs.forEach(l=>addStratLog(l,'diplomacy'));}const r=shipApi.bombardBase(f,riverBombardTarget,'day',curTurn,strategicState.factions,'troops',null,strategicState);if(!r.ok)return addStratLog(`艦砲射撃不可: ${r.reason}`);(r.logs||[]).forEach(l=>addStratLog(l,'combat'));updateAll();};
      if ($('btn-amphib-prep') && landingTarget) $('btn-amphib-prep').onclick=async()=>{if(encounterLockBlocks('上陸準備砲撃',[f.id],[landingTarget.id]))return;const targetOwner=landingTarget.owner;if(targetOwner!=='NEUTRAL'&&!api.isAtWar(strategicState,f.owner,targetOwner)){if(!await window.confirmDialog(`${landingTarget.short}への準備砲撃は宣戦布告となります。実行しますか？`))return;const warLogs=[];api.declareWar(strategicState,f.owner,targetOwner,warLogs);warLogs.forEach(l=>addStratLog(l,'diplomacy'));}const r=shipApi.bombardBase(f,landingTarget,'day',curTurn,strategicState.factions,'amphib_prep',null,strategicState);if(!r.ok)return addStratLog(`上陸準備砲撃不可: ${r.reason}`);(r.logs||[]).forEach(l=>addStratLog(l,'combat'));updateAll();};
      if ($('btn-landing-jump')) $('btn-landing-jump').onclick = () => { $('btn-amphib-landing')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); $('btn-amphib-landing')?.focus?.(); };
      if ($('btn-amphib-landing') && landingTarget) $('btn-amphib-landing').onclick = async () => {
        if (encounterLockBlocks('強襲上陸', [f.id], [landingTarget.id])) return;
        const targetOwner = landingTarget.owner;
        // 実行前確認（2026-12-25）: 交戦中も誤タップ防止のため確認を挟み、
        // 揚陸見込みを要約する。宣戦布告・中立侵犯の警告も同じ確認へ統合し、
        // キャンセル時は宣戦布告も行わない。敵守備の正確な数値は出さない。
        const lift = shipApi.computeLandingLift?.(f, landingTarget, strategicState.factions, curTurn);
        const troopsAboard = (f.troopLoad || []).filter((u) => (u.manpower || 0) > 0);
        const troopsMen = troopsAboard.reduce((a, u) => a + (u.manpower || 0), 0);
        const liftMen = lift ? Math.min(troopsMen, lift.maxLiftMen || 0) : 0;
        const liftApprox = liftMen > 0 ? `約${Math.max(100, Math.round(liftMen / 100) * 100)}名` : 'なし（物資のみ）';
        const prepPts = lift?.prepPoints ?? (f.amphibPrep?.baseId === landingTarget.id ? f.amphibPrep.points || 0 : 0);
        const warnings = [];
        if (landingTarget.id === 'dili' && targetOwner === 'NEUTRAL'
          && !strategicState.historical?.flags?.diliAlliedOccupation
          && !strategicState.historical?.flags?.diliNeutralViolation
          && !['UK', 'AU', 'NL'].every((x) => api.isAtWar(strategicState, 'JP', x))) {
          warnings.push('ディリはポルトガル領ティモールの中立拠点です。英豪蘭の全てと交戦する前に占領すると中立侵犯となり、英米豪蘭との関係が悪化して禁輸が強まります。');
        }
        const willDeclareWar = targetOwner !== 'NEUTRAL' && !api.isAtWar(strategicState, f.owner, targetOwner);
        if (willDeclareWar) {
          warnings.push(`${landingTarget.short}は${api.ownerLabel(targetOwner)}の拠点で、現在は非交戦状態です。強襲上陸は宣戦布告となり、両国間の貿易契約は停止し関係は決裂します。`);
        }
        const confirmMsg = [
          `${landingTarget.short}（${api.ownerLabel(targetOwner)}）へ${!hasTroops ? '橋頭堡補給揚陸' : landingTarget.riverPort ? '河川揚陸' : '強襲上陸'}を実行しますか？`,
          `積載部隊: ${troopsAboard.length ? `${troopsAboard.map((u) => `${u.name}（${u.manpower}名）`).join('・')}` : 'なし'}${cargoItems.length ? `／積載物資: ${cargoItems.join('・')}` : ''}`,
          `揚陸見込み: ${liftApprox}（このターンの受入上限・準備度${prepPts}/5・天候で変動。残りは船上に残ります）`,
          ...warnings
        ].join('\n');
        if (!await window.confirmDialog(confirmMsg)) return;
        if (willDeclareWar) {
          const warLogs = [];
          api.declareWar(strategicState, f.owner, targetOwner, warLogs);
          warLogs.forEach((l) => addStratLog(l, 'diplomacy'));
        }
        const r = shipApi.executeAmphibiousLanding(f, landingTarget, 'day', curTurn, strategicState.factions, null, strategicState);
        if (!r.ok) return addStratLog(`強襲上陸不可: ${r.reason}`);
        (r.logs || []).forEach((l) => addStratLog(l, 'combat'));
        updateAll();
      };
      if (nearAirBase) bindAll(det, 'data-cv-transfer', (val) => { if (encounterLockBlocks('艦載機移転', [f.id], [nearAirBase.id])) return; const [ak, cntStr] = val.split(':'), r = api.transferCarrierAirToBase(f, nearAirBase, ak, Number(cntStr), strategicState, strategicState.playerSide); if (!r.ok) return addStratLog(`空輸補充不可: ${r.reason}`); addStratLog(r.summary, 'tech'); updateAll(); });
      bindAll(det, 'data-strat-merge', async (id) => {
        if (encounterLockBlocks('艦隊統合', [f.id, id])) return;
        const donor = strategicState.fleets.find((x) => x.id === id), wasConvoy = f.type === 'TP', prevFlag = Boolean(f.tacticalCommand);
        const coastalMax = donor ? mixedMergeCoastalMax(donor) : null;
        if (coastalMax !== null && !await window.confirmDialog(`河川艦艇と海洋艦の混成艦隊になります。河川艦艇の沿岸上限（最小${coastalMax}nm）を超える外洋航行は艦隊全体でできなくなります。合流しますか？（艦隊分離でいつでも戻せます）`)) return;
        const r = shipApi.mergeFleets(f, donor, strategicState);
        if (!r.ok) return addStratLog(`艦隊統合不可: ${r.reason}`);
        if (wasConvoy) { f.type = 'TP'; f.tacticalCommand = prevFlag && api.hasConvoyEscortShip(f); }
        addStratLog(`【艦隊統合】${r.donorName}（${r.mergedCount}隻）が${f.short}へ合流しました。`);
        updateAll();
      });
    }

    function renderDetailPanel() {
      const playerSide = strategicState.playerSide, det = $('strat-detail'), dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3), curTurn = strategicState.currentTurn || 1;
      if (selectedType === 'base') {
        const b = strategicState.bases.find((x) => x.id === selectedId);
        if (b) renderBaseDetail(b, playerSide, dInfo, curTurn, det);
        return;
      }
      const f = strategicState.fleets.find((x) => x.id === selectedId);
      if (f) { renderFleetDetail(f, playerSide, dInfo, curTurn, det); return; }
      const home = strategicState.bases.find((x) => x.owner === playerSide) || strategicState.bases[0];
      // 選択艦隊が消滅して拠点へフォールバックしたら航路指定モードも解除する
      // （不可視のまま残り、再選択で復活する経路を塞ぐ。監査2026-12-24）
      routeAssignMode = false;
      if (home) { selectedType = 'base'; selectedId = home.id; renderBaseDetail(home, playerSide, dInfo, curTurn, det); }
    }

    function updateAll() {
      const dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3);
      strategicState.eraYear = dInfo.year;
      strategicState.eraMonth = dInfo.month;
      window.SolomonWeather?.setDate?.(dInfo.month, dInfo.day, dInfo.year, strategicState.weatherSeed);
      $('strat-date-badge').textContent = `T${dInfo.turn} ${dInfo.shortDate}`;

      const tacBtn = $('btn-open-tactical'), pendingCount = pendingPlayerEncounters().length;
      const tacLabel = $('tactical-label'), tacBadge = $('tactical-badge');
      if (tacLabel) tacLabel.textContent = pendingCount > 0 ? '海戦判断' : '海戦判断なし'; // 数えているのは指揮方針待ちの海戦のみ（地上戦は含まない）
      if (tacBadge) { tacBadge.textContent = pendingCount > 0 ? String(pendingCount) : ''; tacBadge.hidden = !pendingCount; }
      tacBtn.classList.toggle('combat-alert', pendingCount > 0);
      tacBtn.title = pendingCount > 0 ? `指揮方針を選ぶ海戦が${pendingCount}件あります` : '指揮方針を選ぶ海戦はありません';
      // 海戦判断待ちの間は戦略時間を止める（設計仕様「止まるのは指揮/委任
      // 選択の瞬間だけ」。後回しして増援・索敵・離脱で戦況を変えてから
      // 判断できると公平でなく、時刻もねじれるため。2026-12-20）
      const nextTurnBtn = $('btn-next-strat-turn');
      if (nextTurnBtn) {
        nextTurnBtn.disabled = pendingCount > 0;
        nextTurnBtn.textContent = pendingCount > 0 ? '海戦判断待ち' : '3日進める ▶';
        nextTurnBtn.title = pendingCount > 0
          ? `海戦の指揮方針を決めるまで進められません（残り${pendingCount}件）`
          : '';
      }

      const jump = $('strat-jump');
      const fleetOpts = strategicState.fleets.filter((f) => f.owner === strategicState.playerSide).map((f) => `<option value="fleet:${f.id}">${f.short}${f.dockedBaseId ? '(在泊)' : ''}</option>`).join('');
      const baseOpts = strategicState.bases.map((b) => `<option value="base:${b.id}">${b.short}</option>`).join('');
      const jumpHtml = `<optgroup label="味方艦隊・船団">${fleetOpts}</optgroup><optgroup label="全戦略拠点">${baseOpts}</optgroup>`;
      if (jump.dataset.jumpHtml !== jumpHtml) { jump.innerHTML = jumpHtml; jump.dataset.jumpHtml = jumpHtml; }
      if (Array.from(jump.options).some((o) => o.value === `${selectedType}:${selectedId}`)) jump.value = `${selectedType}:${selectedId}`;

      [['control','layer-control'],['airRange','layer-air'],['seaControl','layer-sea'],['watch','layer-watch']].forEach(([k,id]) => { const el = $(id); if (el) el.style.background = strategicState.mapLayers?.[k] ? 'rgba(37,99,235,0.75)' : ''; });
      // 補給・索敵は3状態循環（天候と同じ作法。文言と色で状態を示す）
      const mlNow = ensureMapLayers();
      const supplyBtn = $('layer-supply');
      if (supplyBtn) {
        supplyBtn.textContent = mlNow.supply === 'arrival' ? '到達' : mlNow.supply === 'off' ? '補給×' : '補給';
        supplyBtn.style.background = mlNow.supply === 'arrival' ? 'rgba(13,148,136,0.85)'
          : mlNow.supply === 'routes' ? 'rgba(37,99,235,0.75)' : '';
        supplyBtn.setAttribute('aria-pressed', String(mlNow.supply !== 'off'));
        supplyBtn.title = `補給表示: ${mlNow.supply === 'arrival' ? '到達範囲（自軍・同盟の到達率帯＋敵補給の推定帯）' : mlNow.supply === 'off' ? '非表示' : '補給線・貿易流量'}。押すと補給→到達→非表示と切り替わります`;
      }
      const reconBtn = $('layer-recon');
      if (reconBtn) {
        reconBtn.textContent = mlNow.recon === 'freshness' ? '鮮度' : mlNow.recon === 'off' ? '索敵×' : '索敵';
        reconBtn.style.background = mlNow.recon === 'freshness' ? 'rgba(13,148,136,0.85)'
          : mlNow.recon === 'range' ? 'rgba(37,99,235,0.75)' : '';
        reconBtn.setAttribute('aria-pressed', String(mlNow.recon !== 'off'));
        reconBtn.title = `索敵表示: ${mlNow.recon === 'freshness' ? '情報鮮度（敵拠点と海域の確認からの経過）' : mlNow.recon === 'off' ? '非表示' : '索敵圏'}。押すと索敵→鮮度→非表示と切り替わります`;
      }
      const wxBtn = $('layer-weather-anim');
      if (wxBtn) {
        const wxMode = ensureMapLayers().weatherMode;
        wxBtn.textContent = wxMode === 'forecast' ? '予報' : wxMode === 'off' ? '天候×' : '天候';
        wxBtn.style.background = wxMode === 'forecast' ? 'rgba(124,58,237,0.8)'
          : wxMode === 'normal' ? 'rgba(37,99,235,0.75)' : '';
        wxBtn.setAttribute('aria-pressed', String(wxMode !== 'off'));
        wxBtn.title = `天候表示: ${wxMode === 'forecast' ? '予報付き（3日後・6日後の進路と円錐）' : wxMode === 'off' ? '非表示' : '通常'}／アニメーション${ensureMapLayers().weatherAnim ? '入' : '切'}。押すと通常→予報付き→非表示と切り替わります（長押しまたはShift+クリックでアニメーション入切${weatherReducedMotion ? '。端末の「動きを減らす」設定のため現在は止まっています' : ''}）`;
      }
      startWeatherLoop(); // ロード／新規開始でON設定に戻った場合も再開する（監査2026-12-21）
      renderDetailPanel();
      ui.renderStaffTodo?.(getUiCtx());
      drawMapOnly();
    }

    // 設定中の索敵扇形プレビュー（手動扇形索敵／常設命令ドラフト）。
    // 設定確定・解除・選択変更・パネル折りたたみで null に戻り通常表示になる。
    function getReconPreview() {
      const src = getAirSource();
      if (!src || typeof src.unit.lat !== 'number') return null;
      const base = { unitId: src.unit.id, lat: src.unit.lat, lon: src.unit.lon };
      if (airOrderMode === 'recon') return { ...base, mission: 'recon', bearingDeg: reconParams.bearingDeg, rangeNm: reconParams.rangeNm, spreadDeg: reconParams.lineCount > 1 ? reconParams.spreadDeg : 0, lineCount: reconParams.lineCount, twoStage: Boolean(reconParams.twoStage) };
      if (soEditing && soDraft.unitId === src.unit.id && (soDraft.mission === 'recon' || soDraft.mission === 'asw')) {
        return { ...base, mission: soDraft.mission, bearingDeg: soDraft.bearingDeg, rangeNm: soDraft.rangeNm, spreadDeg: soDraft.lineCount > 1 ? soDraft.spreadDeg : 0, lineCount: soDraft.lineCount, twoStage: soDraft.mission === 'recon' && Boolean(soDraft.twoStage) };
      }
      return null;
    }
    function drawMapOnly() {
      const dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3);
      window.SolomonWeather?.setDate?.(dInfo.month, dInfo.day, dInfo.year, strategicState.weatherSeed);
      smap.drawStrategicMap(ctx, viewW, viewH, {
        bases: strategicState.bases, fleets: strategicState.fleets, factions: strategicState.factions,
        autoConvoys: strategicState.autoConvoys, landConvoys: strategicState.landConvoys,
        aidRoutes: strategicState.aidRoutes,
        playerSide: strategicState.playerSide, eraYear: dInfo.year, eraMonth: dInfo.month, eraDay: dInfo.day,
        selectedType, selectedId, pendingEncounters: strategicState.pendingEncounters, mapLayers: strategicState.mapLayers, anim: window.__stratAnim || null, currentTurn: strategicState.currentTurn, tradeContracts: strategicState.tradeContracts, historical: strategicState.historical, airFlights: strategicState.airFlights || [], combatMarkers: strategicState.combatMarkers || [],
        watchView: strategicState.mapLayers?.watch ? window.SolomonIntelligence?.watchMapViewFor?.(strategicState, strategicState.playerSide) : null,
        reconPreview: getReconPreview(), weatherAnim: strategicState.mapLayers?.weatherAnim !== false, weatherTime: weatherClockSec(), weatherSeed: strategicState.weatherSeed,
        // シーレーン折れ線の漸進生成（1フレーム10ms予算）の続きを次フレームで描く
        onNeedRedraw: (done) => { if (drawMapOnly.redrawQueued) { done(); return; } drawMapOnly.redrawQueued = true; requestAnimationFrame(() => { drawMapOnly.redrawQueued = false; done(); drawMapOnly(); }); } // 背景＋場の静止再構築通知を1回の再描画へ合流
      });
    }
    // 天候アニメーション（第4段階4b）: レイヤーバー「天候」で切れる。既定はONだが
    // prefers-reduced-motion の環境では最初から止める。パン/ピンチ中・非表示タブ・
    // ターン進行アニメ中は位相を進めず再描画もしない（描画性能と操作感を優先）。
    // 位相は実時間ではなく「動いていた時間」の累積で、止めた間の位相跳びを防ぐ。
    let weatherPhaseSec = 0, weatherLastTick = 0, weatherWheelAt = 0;
    const weatherPointers = new Set(); // ピンチで片指を離しても残りの指で停止を続ける
    const weatherReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function weatherClockSec() { return weatherPhaseSec; }
    function weatherAnimEnabled() {
      return strategicState.mapLayers?.weatherAnim !== false && !weatherReducedMotion
        && (strategicState.mapLayers?.weatherMode || 'normal') !== 'off';
    }
    canvas.addEventListener('pointerdown', (e) => { weatherPointers.add(e.pointerId); });
    window.addEventListener('pointerup', (e) => { weatherPointers.delete(e.pointerId); });
    window.addEventListener('pointercancel', (e) => { weatherPointers.delete(e.pointerId); });
    window.addEventListener('blur', () => { weatherPointers.clear(); });
    canvas.addEventListener('wheel', () => { weatherWheelAt = performance.now(); }, { passive: true });
    let weatherLoopRunning = false;
    function weatherTick(now) {
      // 無効・非表示・戦略画面外ではループ自体を止める（再開は描画・表示復帰時）
      if (!weatherAnimEnabled() || document.hidden || !canvas.offsetParent) {
        weatherLoopRunning = false; weatherLastTick = 0; return; // 非表示時はrAFを予約せず止まる（復帰はupdateAll/visibilitychange）
      }
      requestAnimationFrame(weatherTick);
      const dt = weatherLastTick ? Math.min(0.25, (now - weatherLastTick) / 1000) : 0;
      weatherLastTick = now;
      if (weatherPointers.size || now - weatherWheelAt < 250 || window.__stratAnim
        || (typeof canvas.getClientRects === 'function' && !canvas.getClientRects().length)) return;
      weatherPhaseSec += dt;
      if (!weatherTick.lastDraw || now - weatherTick.lastDraw >= 83) { // 約12fps
        weatherTick.lastDraw = now;
        drawMapOnly();
      }
    }
    function startWeatherLoop() {
      if (weatherLoopRunning || !weatherAnimEnabled()) return;
      weatherLoopRunning = true;
      requestAnimationFrame(weatherTick);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) startWeatherLoop(); });
    startWeatherLoop();
    // 航空パネルの設定変更は詳細と地図（扇形プレビュー）を即時更新する
    function refreshAirPanel() { renderDetailPanel(); drawMapOnly(); }

    $('strat-jump').onchange = () => {
      const [t, id] = $('strat-jump').value.split(':');
      selectedType = t;
      selectedId = id;
      routeAssignMode = false;
      airOrderMode = null; soEditing = false;
      const obj = t === 'fleet' ? strategicState.fleets.find((f) => f.id === id) : strategicState.bases.find((b) => b.id === id);
      if (obj) smap.focusGeo(obj.lat, obj.lon, Math.max(smap.DETAIL_SCALE, smap.getView().scale), viewW, viewH);
      updateAll();
    };

    $('btn-next-strat-turn').onclick = () => {
      if (tacticalReturnInProgress) return; // 戦術帰還の適用中はターンを進めない
      // 海戦判断待ち中は進めない（ボタン無効化に加えた二重ガード。
      // 閉じて戦況確認はできるが、判断が済むまで時間は止まる）
      if (pendingPlayerEncounters().length > 0) {
        addStratLog('海戦の指揮方針を決めるまで、次の3日へは進めません。', 'combat');
        ui.openEncounterModal(pendingPlayerEncounters()[0], getUiCtx());
        return;
      }
      const prevPos = Object.fromEntries(strategicState.fleets.map((f) => [f.id, [f.lat, f.lon]]));
      let res;
      try {
        res = api.processStrategicTurn(strategicState);
        (res.logs || []).forEach((m) => addStratLog(m));
        const aiLogs = [];
        stratAi.processStrategicAITurn(strategicState, aiLogs);
        aiLogs.forEach((m) => addStratLog(m));
      } catch (err) {
        console.error(err);
        addStratLog('ターン処理で問題が発生したため、途中で止めました。セーブを読み直すか、直前のセーブから再開してください。', 'combat');
        updateAll();
        return;
      }
      strategicState.pendingEncounters = res.pendingEncounters || [];
      if ((strategicState.currentTurn || 0) % 5 === 0) autosaveNow('オートセーブ失敗');
      const markers = [];
      (strategicState.pendingEncounters || []).forEach((e) => { if (typeof e.lat === 'number') markers.push({ lat: e.lat, lon: e.lon, label: '交戦' }); });
      strategicState.bases.filter((b) => window.SolomonLogistics?.groundBattleViewForObserver?.(b, strategicState.playerSide, strategicState.currentTurn || 1)?.visible).forEach((b) => markers.push({ lat: b.lat, lon: b.lon, label: b.short }));
      window.__stratAnim = { t0: Date.now(), duration: 1000, from: prevPos, markers };
      updateAll();
      const animStep = () => { if (Date.now() - window.__stratAnim.t0 < 1050) { drawMapOnly(); requestAnimationFrame(animStep); } else { window.__stratAnim = null; updateAll(); } };
      requestAnimationFrame(animStep);
      const alerts = strategicState.pendingGroundAlerts || []; strategicState.pendingGroundAlerts = [];
      const decisions=[...(strategicState.historical?.pendingDecisions||[])];
      const showDecision=(index,done)=>{
        if(index>=decisions.length){
          // 最終判定が出ていれば判定モーダルを表示（判定後継続の選択を含む）
          if(strategicState.historical?.judgmentPendingModal&&ui.showJudgmentModal)return ui.showJudgmentModal(getUiCtx(),done);
          return done();
        }
        ui.showDecisionModal(getUiCtx(),decisions[index],()=>showDecision(index+1,done));
      };
      const showGroundAlert = (index) => {
        if (index >= alerts.length) {
          if (strategicState.pendingEncounters.length > 0) ui.openEncounterModal(strategicState.pendingEncounters[0], getUiCtx());
          return;
        }
        const a = alerts[index];
        const m = document.createElement('div');
        m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;';
        m.innerHTML = `<div style="background:#0b1e33;border:1px solid #facc15;border-radius:10px;padding:16px;max-width:440px;width:92%;color:#e0f2fe;"><b>⚔ 敵拠点到達（${index + 1}/${alerts.length}）</b><div style="margin:10px 0;font-size:13px;"></div><div style="display:flex;gap:8px;"><button type="button" class="chip ok" id="ga-yes">作戦命令を設定</button><button type="button" class="chip" id="ga-no">後回し</button></div></div>`;
        m.querySelector('div div').textContent = `${a.unitName}が敵拠点「${a.baseName}」に到達しました。作戦命令を設定しますか？`;
        document.body.appendChild(m);
        m.querySelector('#ga-yes').onclick = () => { m.remove(); const dst = strategicState.bases.find((b) => b.id === a.baseId); if (dst) openOperationOrders(dst); showGroundAlert(index + 1); };
        m.querySelector('#ga-no').onclick = () => { m.remove(); showGroundAlert(index + 1); };
      };
      showDecision(0,()=>{ if(ui.showHistoryEventQueue) ui.showHistoryEventQueue(getUiCtx(),()=>showGroundAlert(0)); else showGroundAlert(0); });
    };

    $('btn-open-tech').onclick = () => { ui.resetTreeNotice(); ui.renderTechModal(getUiCtx()); };
    $('btn-open-logistics-sum').onclick = () => ui.renderLogisticsSummaryModal(getUiCtx());
    $('btn-open-facility').onclick = () => ui.renderFacilityModal(getUiCtx());
    $('btn-open-dock').onclick = () => ui.renderDockModal(getUiCtx());
    $('btn-open-factory').onclick = () => ui.renderFactoryAndPoolModal(getUiCtx());
    $('btn-open-convoy').onclick = () => ui.renderAutoConvoyModal(getUiCtx());
    $('btn-open-catalog').onclick = () => cui.openCatalogLazy(() => strategicState);
    $('btn-open-factions').onclick = () => ui.renderFactionModal(getUiCtx());
    $('btn-open-tactical').onclick = () => pendingPlayerEncounters().length > 0 ? ui.openEncounterModal(pendingPlayerEncounters()[0], getUiCtx()) : addStratLog('指揮方針を選ぶ海戦はありません。');
    if ($('btn-battle-reports')) $('btn-battle-reports').onclick = () => ui.openBattleReportsModal?.(getUiCtx());
    $('btn-save-strat').onclick = async () => {
      if (manualSaveInProgress || tacticalReturnInProgress) return; // 二重保存・帰還適用中の保存を防ぐ
      manualSaveInProgress = true;
      const btn = $('btn-save-strat'); if (btn) btn.disabled = true;
      try {
        if (cui.storageGet('pacificwar_strategic_save') && !await window.confirmDialog('既存の手動セーブを上書きしますか？')) return;
        const saveRes = await saveGameToSlot('pacificwar_strategic_save', 'strategic-save');
        if (saveRes.ok) {
          await clearAppliedTacticalReturnAfterSave();
          addStratLog(`戦略セーブデータをブラウザに保存しました${saveRes.compression === 'gzip' ? '（圧縮保存）' : ''}。`);
        }
        else { addStratLog(`【セーブ失敗】${saveRes.reason}既存のセーブはそのまま残っています。`, 'combat'); window.noticeDialog?.(`セーブに失敗しました。${saveRes.reason}既存のセーブはそのまま残っています。`); }
      } finally {
        manualSaveInProgress = false;
        if (btn) btn.disabled = false;
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && hasActiveSession && !tacticalReturnInProgress) {
        autosaveNow('オートセーブ失敗');
      }
    });

    const zoomAt = cui.attachPanZoom(canvas, smap, {
      minS: smap.MIN_SCALE, maxS: smap.MAX_SCALE, wheelStep: 1.22,
      getSize: () => ({ w: viewW, h: viewH }),
      onUpdate: updateAll,
      onMoveUpdate: drawMapOnly, // パン/ピンチ中は詳細パネル・拠点セレクト再構築を省く
      onTap: async (sx, sy) => {
        if (airOrderMode) {
          const src = getAirSource();
          if (src) {
            const g = smap.pixelToGeo(sx, sy, viewW, viewH);
            if (airOrderMode === 'recon') {
              reconParams.bearingDeg = Math.round(api.calcBearingDeg(src.unit.lat, src.unit.lon, g.lat, g.lon));
              reconParams.rangeNm = Math.max(60, Math.round(api.calcNauticalMiles(src.unit.lat, src.unit.lon, g.lat, g.lon)));
              refreshAirPanel(); return;
            }
            const dInfo2 = world.getStrategicDateInfo(strategicState.currentTurn, 3);
            const hit2 = smap.findHitUnit(sx, sy, viewW, viewH, strategicState.bases, strategicState.fleets, strategicState.playerSide, dInfo2.year, dInfo2.month, { selectedType, selectedId, anim: window.__stratAnim || null, curTurn: strategicState.currentTurn || 1 });
            let tLat = g.lat, tLon = g.lon, tfId = null, tbId = null, tShort = '';
            if (hit2?.type === 'fleet' && hit2.item.owner !== strategicState.playerSide) {
              // 目標は推定表示位置だけを使う（真座標・艦隊名を漏らさない。
              // 真値漏れ是正第1段階2027-01-01）
              const dispPos = smap.fleetDisplayPosition
                ? smap.fleetDisplayPosition(hit2.item, strategicState.bases,
                  strategicState.fleets, strategicState.playerSide,
                  dInfo2.year, dInfo2.month, strategicState.currentTurn || 1,
                  strategicState)
                : { lat: g.lat, lon: g.lon };
              tLat = dispPos.lat; tLon = dispPos.lon; tfId = hit2.item.id;
              const rqHit = smap.reconQuality
                ? smap.reconQuality(hit2.item, strategicState.bases,
                  strategicState.fleets, strategicState.playerSide,
                  dInfo2.year, dInfo2.month) : 1;
              tShort = rqHit >= 3 ? hit2.item.short : '敵艦隊';
            }
            else if (hit2?.type === 'base' && hit2.item.owner !== strategicState.playerSide && hit2.item.owner !== 'NEUTRAL') { tLat = hit2.item.lat; tLon = hit2.item.lon; tbId = hit2.item.id; tShort = hit2.item.short; }
            if (encounterLockBlocks('攻撃発進', [...(src.type === 'fleet' ? [src.unit.id] : []), tfId], [...(src.type === 'base' ? [src.unit.id] : []), tbId])) return;
            if (!Array.isArray(strategicState.airFlights)) strategicState.airFlights = [];
            if (window.__strikeConfirming) return;
            const distNm = Math.round(api.calcNauticalMiles(src.unit.lat, src.unit.lon, tLat, tLon));
            window.__strikeConfirming = true;
            let okLaunch = false;
            try { okLaunch = !window.confirmDialog || await window.confirmDialog(`${src.unit.short}から${tShort || '指定海域'}へ攻撃隊を発進しますか？（距離約${distNm}nm）\nキャンセルすると攻撃モードのまま目標を選び直せます。`); }
            finally { window.__strikeConfirming = false; }
            if (!okLaunch || !airOrderMode) return;
            const res = airApi.launchAirMission(src.type, src.unit, 'strike', tLat, tLon, tfId, 'day', null, { ...strikeOrdnance, nowHour: ((strategicState.currentTurn || 1) + 1) * 72, airborneEscortCount: airApi.countAirborneEscort?.(strategicState.airFlights, src.type, src.unit.id) || 0 }, strategicState.factions, tShort, tbId);
            if (!res.ok) { addStratLog(`【警告】発進不可: ${res.reason}`, 'combat'); return; }
            strategicState.airFlights.push(res.flight);
            addStratLog(`【攻撃隊発進】${src.unit.short}より発進（${res.summary}）。ターン進行で解決します。`, 'combat');
            airOrderMode = null; strikeOrdnance.useAtomicBomb = false; updateAll(); return;
          }
          airOrderMode = null;
        }
        if (routeAssignMode && selectedType === 'fleet') {
          const f = strategicState.fleets.find((x) => x.id === selectedId && x.owner === strategicState.playerSide);
          if (f) {
            // 拠点タップは目的地指定（河川辺viaを含む経路探索。遡航区分・河川艦艇の外洋航行不可を判定）
            const dInfoR = world.getStrategicDateInfo(strategicState.currentTurn, 3);
            const hitR = smap.findHitUnit(sx, sy, viewW, viewH, strategicState.bases, strategicState.fleets, strategicState.playerSide, dInfoR.year, dInfoR.month, { selectedType, selectedId, anim: window.__stratAnim || null, curTurn: strategicState.currentTurn || 1 });
            if (hitR?.type === 'base') {
              // 自港・港なし拠点は無効目標（監査2026-12-24: 自港タップで0nm出港したり、
              // 内陸拠点タップが海図処理へ落ちて最寄り海面への出港になっていた）。
              // 停泊・モードは維持し、理由だけ知らせる。
              if (f.dockedBaseId === hitR.item.id) { addStratLog(`${f.short}: ${hitR.item.short}は現在停泊中の港です（別の目標をタップ／再押下で取消）。`, 'combat'); return; }
              if (!((hitR.item.portLv || 0) > 0 && hitR.item.isPort !== false)) { addStratLog(`航行不可: ${hitR.item.short}は港のない拠点のため艦隊は入港できません（海面か港をタップしてください）。`, 'combat'); return; }
              const plan = api.planFleetRouteToBase(strategicState, f, hitR.item);
              if (!plan.ok) { addStratLog(`航行不可: ${plan.reason}`, 'combat'); return; }
              // ロック判定は有効な目標指定が確定した時点（2026-12-24）。対象は出港を伴う
              // 場合だけ（航行中の航路見直しは可能という設計・海図タップ側と揃える）
              if (f.dockedBaseId && encounterLockBlocks('出港', [f.id])) return;
              const departBase = f.dockedBaseId ? strategicState.bases.find((x) => x.id === f.dockedBaseId) : null;
              if (f.dockedBaseId) setFleetDockState(f, null);
              f.waypoints = plan.waypoints;
              addStratLog(`【航行命令】${departBase ? `${f.short}が${departBase.short}を出港し、` : `${f.short}は`}${hitR.item.short}へ向かいます（約${plan.nm}nm${plan.path.length > 1 ? `・${plan.path.map((id) => strategicState.bases.find((x) => x.id === id)?.short).filter(Boolean).join('→')}` : ''}）。`);
              routeAssignMode = false; updateAll(); return;
            }
            const g = smap.pixelToGeo(sx, sy, viewW, viewH);
            // 陸上タップは艦隊が陸上を航行しないよう最寄り海面へスナップする
            let dest = [g.lat, g.lon], snapped = false;
            if (window.SolomonSeaRoute?.isLand?.(g.lat, g.lon)) {
              const seaPt = window.SolomonSeaRoute.nearestSeaPoint?.(g.lat, g.lon, 3);
              if (!seaPt) { addStratLog(`${f.short}: 陸上深くのため目標地点を設定できません（海面をタップしてください）。`, 'combat'); return; }
              dest = seaPt; snapped = true;
            }
            const from=(f.waypoints?.length?f.waypoints[f.waypoints.length-1]:[f.lat,f.lon]);
            const riverineShips = api.fleetRiverineShips ? api.fleetRiverineShips(f) : [];
            // 区間判定だけだと上限刻みのタップ連鎖で外洋を渡れてしまうため、
            // 目標地点自体も港から艦級別上限（艦隊内最小値）以内に限る。
            const tapCheck = api.riverineSeaTapCheck
              ? api.riverineSeaTapCheck(strategicState, f, dest)
              : { ok: true, coastalMax: api.RIVERINE_COASTAL_MAX_NM ?? 300 };
            const coastalMax = tapCheck.coastalMax ?? 300;
            if (riverineShips.length && !tapCheck.ok) {
              addStratLog(`${f.short}: ${riverineShips.map((sh) => sh.name).join('・')}は河川艦艇のため外洋航行ができません。沿岸の短い区間（目標は港から${coastalMax}nm以内）か拠点指定で航路を設定してください。`, 'combat'); return;
            }
            // 出港は最初の有効な目標指定時（2026-12-24）: ロック判定もここで行う
            if (f.dockedBaseId && encounterLockBlocks('出港', [f.id])) return;
            const departBase2 = f.dockedBaseId ? strategicState.bases.find((x) => x.id === f.dockedBaseId) : null;
            if (f.dockedBaseId) setFleetDockState(f, null); // 検証を通ってから出港状態へ落とす
            (f.waypoints=f.waypoints||[]).push(...(window.SolomonSeaRoute?.buildSeaWaypoints(from,dest)||[dest]));
            addStratLog(`${departBase2 ? `${f.short}が${departBase2.short}を出港し、` : `${f.short}: `}戦略目標地点を追加設定しました${snapped ? '（陸上タップのため最寄り海面へ調整）' : ''}。`);
            updateAll();
            return;
          }
        }
        const dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3);
        const hit = smap.findHitUnit(sx, sy, viewW, viewH, strategicState.bases, strategicState.fleets, strategicState.playerSide, dInfo.year, dInfo.month, { selectedType, selectedId, anim: window.__stratAnim || null, curTurn: strategicState.currentTurn || 1 });
        if (hit) {
          selectedType = hit.type; selectedId = hit.item.id; routeAssignMode = false; airOrderMode = null; soEditing = false;
          if (hit.cluster?.length > 1) smap.focusGeo(hit.item.lat, hit.item.lon, smap.DETAIL_SCALE, viewW, viewH); // 代表拠点を中心に詳細表示まで拡大（選択拠点が画面外へ消えないように。構成員は周囲に広がる）
          updateAll();
        }
      }
    });

    $('z-in').onclick = () => zoomAt(1.3);
    $('z-out').onclick = () => zoomAt(0.77);
    $('z-reset').onclick = () => { smap.resetView(viewW, viewH); updateAll(); };
    const toggleLayer = (key, btnId) => {
      ensureMapLayers();
      strategicState.mapLayers[key] = !strategicState.mapLayers[key];
      $(btnId).style.background = strategicState.mapLayers[key] ? 'rgba(37,99,235,0.75)' : '';
      updateAll();
    };
    $('layer-control').onclick = () => toggleLayer('control', 'layer-control');
    $('layer-air').onclick = () => toggleLayer('airRange', 'layer-air');
    $('layer-sea').onclick = () => toggleLayer('seaControl', 'layer-sea');
    $('layer-watch').onclick = () => toggleLayer('watch', 'layer-watch');
    $('layer-recon').onclick = () => {
      ensureMapLayers();
      const cur = strategicState.mapLayers.recon;
      strategicState.mapLayers.recon = cur === 'range' ? 'freshness' : cur === 'freshness' ? 'off' : 'range';
      updateAll();
    };
    $('layer-supply').onclick = () => {
      ensureMapLayers();
      const cur = strategicState.mapLayers.supply;
      strategicState.mapLayers.supply = cur === 'routes' ? 'arrival' : cur === 'arrival' ? 'off' : 'routes';
      updateAll();
    };
    const weatherBtn = $('layer-weather-anim');
    let weatherLongPressTimer = null, weatherLongPressed = false;
    weatherBtn.addEventListener('pointerdown', () => {
      weatherLongPressed = false;
      weatherLongPressTimer = setTimeout(() => {
        weatherLongPressed = true;
        ensureMapLayers().weatherAnim = !ensureMapLayers().weatherAnim;
        updateAll(); startWeatherLoop();
      }, 600);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => {
      weatherBtn.addEventListener(type, () => clearTimeout(weatherLongPressTimer));
    });
    weatherBtn.onclick = (e) => {
      if (weatherLongPressed) { weatherLongPressed = false; return; }
      ensureMapLayers();
      if (e?.shiftKey) { // アニメーション入切は表示モードと分離
        strategicState.mapLayers.weatherAnim = !strategicState.mapLayers.weatherAnim;
      } else {
        const cur = strategicState.mapLayers.weatherMode;
        strategicState.mapLayers.weatherMode = cur === 'normal' ? 'forecast' : cur === 'forecast' ? 'off' : 'normal';
      }
      updateAll();
      startWeatherLoop();
    };

    window.addEventListener('resize', resize);
    renderScenarioCards();
    resize();
    if (tacticalReturnInProgress) { /* 戦術帰還の適用完了時に作戦報告を表示する */ }
    else if (returnedBattleReport) ui.showReturnedBattleSummary(returnedBattleReport, addStratLog, getUiCtx());
    else if (pendingPlayerEncounters().length > 0 && hasActiveSession) ui.openEncounterModal(pendingPlayerEncounters()[0], getUiCtx());
    else showPendingDecisionOrJudgment();
  } catch (err) {
    window.__PWS_RENDER_BOOT_ERROR__?.(`初期化実行エラー: ${err && err.stack ? err.stack.split('\n').slice(0, 2).join(' / ') : String(err)}`);
  }
})();
