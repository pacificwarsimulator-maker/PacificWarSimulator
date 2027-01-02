// 戦術画面アプリ本体（旧 index.html インラインJS）。読み込み順は各HTMLの script タグ順が正本。
// 戦術ハンドオフは圧縮封筒のため解凍を待つ非同期起動（旧形式・非圧縮も読める）。
(async function() {
  const api = window.SolomonLogistics, map = window.SolomonMap, shipApi = window.SolomonShips;
  const airApi = window.SolomonAircraft, ui = window.SolomonTacticalUI, cui = window.SolomonCommonUI;
  if (!api || !map || !ui || !cui || !window.SolomonAirPanel || !window.SolomonMapHelpers || !window.SolomonRng) return; // 乱数が無いと保存・再開で結果を引き直せるため起動しない

  const rawHandoff = cui.storageGet('pacificwar_tactical_handoff');
  const isShortStart = cui.sessionStorageGet('pacificwar_short_scenario_start') === '1';
  if (!rawHandoff && !isShortStart) { window.location.replace('./strategic.html'); return; }

  const { $, bindAll, isFriendlyOwner } = cui;
  const escHtml = cui.escapeHtml || ((v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  cui.initCommonModalClosers?.();
  const canvas = $('solomon-canvas'), ctx = canvas.getContext('2d');
  let viewW = 360, viewH = 360, isStrategicCampaignBattle = false, battleState = null;

  if (rawHandoff) {
    const decoded = await cui.decodeStoredPayload(rawHandoff, ['tactical-handoff']);
    try {
      if (!decoded.ok) throw new Error(decoded.reason || '戦術データを読み込めません');
      battleState = api.importBattleState(decoded.text);
      // 戦闘種別はバックアップ有無でなく戦闘データ自体で判定する
      // （残留・削除で種別が反転し、結果を戻せなくなる／別戦闘へ適用されるのを防ぐ）
      isStrategicCampaignBattle = String(battleState.scenarioId || '').startsWith('encounter_') || Boolean(battleState.encounter);
    } catch (e) {
      // ハンドオフがあるのに読めない場合は別の戦闘を勝手に始めず、戦略画面へ戻す
      console.error('戦術ハンドオフの読み込みに失敗', e);
      const reason = /[ぁ-んァ-ヶ一-龠]/.test(e?.message || '') ? e.message : 'データが破損している可能性があります。';
      await window.noticeDialog?.(`戦術データを読み込めませんでした。${reason}\n戦略画面へ戻ります。`);
      window.location.replace('./strategic.html');
      return;
    }
  }
  if (!battleState) {
    // ソロモンショート新規開始（1942年8月24日06:00、全72ターン）。
    // 天候seedは乱数seedから派生させ、再プレイごとに天候も変わるようにする
    // （従来は既定値固定で毎回同じ天候だった。2026-12-23監査）。
    const rngSeed = (Date.now() ^ 0x9e3779b9) >>> 0;
    battleState = api.createBattleState({
      scenarioId: 'short_1942_08_24', eraYear: 1942, eraMonth: 8, eraDay: 24,
      playerSide: 'JP', currentTurn: 1, maxTurn: window.SolomonConstants.TACTICAL_MAX_TURN, bases: api.bases,
      rngSeed, weatherSeed: (rngSeed ^ 0x51ab3c9d) >>> 0
    });
    // 新規開始は前ゲームの乱数列を引き継がない（シードを状態へ持たせて初期化）
    window.SolomonRng.setSeed(battleState.rngSeed);
  }
  // 天候評価日は表示日付（開始日＋経過日）に合わせる。T1=開始日06:00のため
  // 日付が進むのはT19（翌日00:00）から。再開時も現在ターン分を反映する。
  const syncWeatherToTurn = (turn) => {
    const info = api.getTurnInfo(turn, battleState.maxTurn, battleState);
    window.SolomonWeather?.setDatePlusDays?.(battleState.eraYear || 1942, battleState.eraMonth || 8, battleState.eraDay || 24, info.dayOffset, battleState.weatherSeed);
  };
  syncWeatherToTurn(battleState.currentTurn || 1);
  // 戦術マップ移行時は接触点中心の動的生成マップ（実海岸線・約1,200×800nm）で描く
  if (battleState.tacticalCenter && map.setTacticalArea) map.setTacticalArea(battleState.tacticalCenter.lat, battleState.tacticalCenter.lon);

  let finishInProgress = false;
  let battleClosed = false; // 終了・離脱後は途中保存でハンドオフを復活させない
  // 終了処理中は操作をロックする（保存待ち中の操作が遷移で黙って失われるのを防ぐ）
  let battleLockEl = null, battleLockInerted = [];
  const setBattleLock = (on) => {
    if (on && !battleLockEl) {
      battleLockEl = document.createElement('div');
      battleLockEl.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.55);z-index:9998;display:flex;align-items:center;justify-content:center;color:#e0f2fe;font-size:14px;';
      battleLockEl.textContent = '終了処理中です…';
      document.body.appendChild(battleLockEl);
      battleLockInerted = [...(document.body.children || [])]
        .filter((el) => el !== battleLockEl && !el.inert);
      battleLockInerted.forEach((el) => { el.inert = true; });
    } else if (!on && battleLockEl) {
      // 自分が inert にした分だけ戻す（モーダル管理側の inert を消さない）
      battleLockInerted.forEach((el) => { el.inert = false; });
      battleLockInerted = [];
      battleLockEl.remove(); battleLockEl = null;
    }
  };
  async function finishTacticalAndReturnToStrategic() {
    if (finishInProgress) return; // 二重押下で結果を二重保存しない
    finishInProgress = true;
    battleClosed = true;
    setBattleLock(true);
    try {
      if (!cui.storageGet('pacificwar_strategic_backup')) {
        battleClosed = false; setBattleLock(false);
        await window.noticeDialog?.('戦略側の控えが見つからないため、戦果を戦略司令部へ戻せません。この画面に留まります。');
        return;
      }
      // 戦略帰還の確定結果として最終判定で評価する（戦略海戦では減点なし）
      const resultText = JSON.stringify({ tacticalState: api.exportBattleState(battleState), outcome: api.evaluateScenarioOutcome(battleState, { isFinal: true }), completedAt: Date.now() });
      const resultRes = await cui.saveStoredPayload('pacificwar_tactical_result', 'tactical-result', resultText, { currentTurn: battleState.currentTurn || 1 });
      if (!resultRes.ok) { battleClosed = false; setBattleLock(false); await window.noticeDialog?.(`戦術結果を保存できませんでした。${resultRes.reason}\n保存できないため、この画面に留まります。`); return; }
      const removed = await cui.removeStoredPayload('pacificwar_tactical_handoff');
      cui.sessionStorageRemove('pacificwar_short_scenario_start');
      if (!removed) await window.noticeDialog?.('戦果は保存しましたが、終了済み戦闘の途中保存を削除できませんでした。戦略画面の「戦闘の続き」からは再開しないでください。');
      window.location.href = './strategic.html';
    } catch (e) {
      // export等の例外で自動保存が恒久停止したままにならないよう戻す
      battleClosed = false; setBattleLock(false);
      await window.noticeDialog?.('戦術結果の保存に失敗しました。ブラウザの保存容量や設定を確認してください。\nこの画面に留まります。');
    } finally { finishInProgress = false; }
  }

  if (isStrategicCampaignBattle && $('return-strategic-btn')) {
    $('return-strategic-btn').style.display = 'inline-block';
    $('return-strategic-btn').onclick = finishTacticalAndReturnToStrategic;
    if ($('title-menu-btn')) $('title-menu-btn').style.display = 'none';
  } else if ($('title-menu-btn')) $('title-menu-btn').onclick = async () => {
    if (finishInProgress) return;
    // 途中保存を消す操作のため確認を挟む（初期フォーカスはキャンセル側）
    if (!await window.confirmDialog('タイトルへ戻りますか？現在の戦闘の途中保存は削除され、続きから再開できなくなります。')) return;
    if (finishInProgress) return;
    finishInProgress = true;
    battleClosed = true;
    setBattleLock(true);
    try {
      cui.sessionStorageRemove('pacificwar_short_scenario_start');
      const removed = await cui.removeStoredPayload('pacificwar_tactical_handoff'); // 途中保存を残さない
      if (!removed) await window.noticeDialog?.('途中保存を削除できませんでした。戦略画面の「戦闘の続き」からは再開しないでください。');
      window.location.href = './strategic.html';
    } catch {
      battleClosed = false; setBattleLock(false);
    } finally { finishInProgress = false; }
  };

  // 戦術戦闘の途中状態を自動保存する（2026-12-20）。
  // 従来は開始時点のハンドオフしか無く、再読み込みで戦闘が最初へ戻っていた。
  // 現在の battleState（乱数内部状態込み）を同じハンドオフへ上書きし、
  // 再読み込み・再訪時は続きから再開する。保存はキー別キューで直列化され、
  // 終了時の削除より後ろに並ぶため、削除後に途中状態が復活しない。
  let battleSaveTimer = null;
  let battleSaveWarned = false;
  const battleSaveToken = {};
  window.__pwsTacticalSaveToken = battleSaveToken; // 最新の画面だけが保存する
  function saveBattleProgress() {
    if (battleClosed || finishInProgress || !battleState) return;
    if (window.__pwsTacticalSaveToken !== battleSaveToken) return;
    let text;
    try {
      const exported = api.exportBattleState(battleState);
      // 選択部隊・操作モードも途中保存へ含め、再開時に戻す（任意項目・互換維持）
      exported.tacticalUi = { selectedType, selectedId, activeMode,
        reconParams: { ...reconParams }, strikeOrdnance: { ...strikeOrdnance } };
      text = JSON.stringify(exported);
    } catch (e) {
      if (!battleSaveWarned) { battleSaveWarned = true; addLog('【警告】戦闘の途中経過を保存できませんでした。画面を再読み込みすると途中経過が失われます。'); }
      return;
    }
    cui.saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff', text,
      { currentTurn: battleState.currentTurn || 1 }).then((res) => {
      if (res.ok) { battleSaveWarned = false; return; } // 回復後の再失敗でも警告する
      if (!battleSaveWarned) {
        battleSaveWarned = true;
        addLog(`【警告】戦闘の途中経過を保存できませんでした（${res.reason}）。画面を再読み込みすると途中経過が失われます。`);
      }
    }).catch(() => {});
  }
  function scheduleBattleSave() {
    if (battleClosed) return;
    if (battleSaveTimer) clearTimeout(battleSaveTimer);
    battleSaveTimer = setTimeout(() => { battleSaveTimer = null; saveBattleProgress(); }, 400);
  }
  // 操作のたびに（少し遅らせて）保存する。ターン進行後は即時保存。
  document.addEventListener('click', scheduleBattleSave);
  document.addEventListener('change', scheduleBattleSave);
  document.addEventListener('input', scheduleBattleSave);
  window.addEventListener('pagehide', saveBattleProgress);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveBattleProgress(); });
  // 別タブで終了・破棄されたら、このタブの途中保存で復活させない
  window.addEventListener('storage', (e) => {
    if ((e.key === 'pacificwar_tactical_result' && e.newValue)
      || (e.key === 'pacificwar_tactical_handoff' && !e.newValue)) battleClosed = true;
  });
  // 終了後に「戻る」で復帰したら再評価する（保存だけ止まった画面で操作させない）
  window.addEventListener('pageshow', (e) => { if (e.persisted && battleClosed) window.location.reload(); });

  const getPlayerSide = () => battleState.playerSide || 'JP', getFactionOf = (side) => battleState.factions?.[side] || null;
  // 作戦期間終了後は閲覧のみ（最終判定後に戦果を変えられないようにする）
  const isBattleOver = () => (battleState.currentTurn || 1) >= (battleState.maxTurn || window.SolomonConstants.TACTICAL_MAX_TURN);
  const lockDetailActionsIfOver = (meta) => {
    if (!isBattleOver() || !meta) return;
    meta.querySelectorAll('#btn-manual-withdraw,#btn-split-fleet,#btn-port-resupply,#btn-unload-cargo,#btn-bombard-base,#btn-amphib-landing,#btn-radio-toggle,#unit-rearm-btn,#unit-recon-btn,#unit-strike-btn,[data-merge-id],[data-sub-depth],[data-land-march],[data-cap-ratio],[data-rendezvous-refuel],[data-so-mission],[data-so-target],[data-so-set],[data-so-clear],[data-fleet-formation],[id^="spd-"]')
      .forEach((b) => { b.disabled = true; });
  };
  const ownerClass = (o) => api.isPlayableFaction?.(o) ? `owner-${o.toLowerCase()}` : 'owner-neutral';

  const firstOwnFleet = battleState.fleets.find((f) => f.owner === getPlayerSide());
  let selectedType = firstOwnFleet ? 'fleet' : 'base', selectedId = firstOwnFleet ? firstOwnFleet.id : (battleState.bases.find((b) => b.owner === getPlayerSide())?.id || 'rabaul');
  let activeMode = 'inspect', reconParams = { bearingDeg: 135, rangeNm: 300, spreadDeg: 60, lineCount: 3, twoStage: false };
  let strikeOrdnance = { waveType: 'standard', bombType: 'gp', baseTargetMode: 'airfield' };
  let soDraftTac = { unitId: null, mission: 'recon', targetBaseId: null };

  const getSelectedFleet = () => selectedType === 'fleet' ? battleState.fleets.find((f) => f.id === selectedId) : null;
  const getSelectedBase = () => selectedType === 'base' && selectedId ? api.getBaseById(selectedId, battleState.bases) : null;
  const getControllableFleet = () => { const f = getSelectedFleet(); return f && f.owner === getPlayerSide() && !f.withdrawDest ? f : null; };
  const getControllableAirSource = () => {
    const f = getControllableFleet(); if (f) return { type: 'fleet', unit: f };
    const b = getSelectedBase(); return (b && b.owner === getPlayerSide() && api.getBaseAirSpec(b)?.canLaunch && (b.airbaseLv || 0) > 0) ? { type: 'base', unit: b } : null;
  };
  const refreshUnitPanel = (type, unit) => type === 'fleet' ? selectFleet(unit) : selectBase(unit);
  // 選択解除時は詳細名・詳細HTML（旧艦隊への配線ボタン）も必ず消す。
  // 離脱・沈没後に残ると二重離脱や離脱済み艦隊の分離復活ができる
  // （2026-12-28ソロモン再点検・重大1）。
  function clearSelectionDetail(name, msg) {
    selectedType = 'none'; selectedId = null; setMode('inspect');
    $('detail-name').textContent = name; $('detail-name').className = 'unit-name';
    $('detail-meta').innerHTML = `<span>${escHtml(msg)}</span>`;
    updateUI();
  }

  const MAX_LOG_TURNS = 72; // 72ターン戦の全期間を保持（2027-01-01ソロモンの残り）
  let turnLogs = [], logFilter = 'all';

  // 分類は見出し語で判定する。文面を変更したらここも追随させること
  // （2026-12-28 戦況報告精査: 新文面【拠点空襲】【撃沈と報告】【魚雷攻撃】
  // 等が無色化していたため、現行見出しを網羅した）。
  const SINK_HEADING_RE = /【撃沈|【轟沈】|【爆沈】|【大爆発】|【沈没】|【艦隊全滅】|【部隊全滅】|【未帰還】|【全機喪失】|【攻勢頓挫】|【守備隊崩壊】/;
  const COMBAT_HEADING_RE = /【空襲発生】|【拠点空襲】|【拠点低空銃撃|【低空銃撃襲撃】|【防空戦闘】|【水上砲雷撃戦】|【夜間砲雷撃戦】|【第三者水上戦闘】|【水上戦闘の兆候】|【潜水艦奇襲|【魚雷攻撃】|【対潜爆雷攻撃|【対潜水上砲撃】|【対潜哨戒攻撃】|【強襲上陸|【河川揚陸|【無血上陸|【橋頭堡|【拠点占領】|【拠点突入】|【水際陣地制圧砲撃】|【白昼砲撃の代償】|【緊急発進】|【作戦命令・|【砲撃・|【直接戦闘・|【対抗射撃】|【逆襲】|【追撃】|【予備隊投入】|【戦況・|【後退|【交戦回避】|艦砲射撃/;
  const COMBAT_DETAIL_RE = /魚雷が命中|魚雷命中|吸着爆雷|爆雷が至近炸裂|直撃弾が貫通|徹甲弾が貫通|大口径弾が過貫通|火災発生|兵装誘爆|機銃掃射|鎮火|延焼|浸水|応急止水|反対舷注水|応急修理|水没停止|排水により復旧|触雷|炎上・撃破|を喪失|喪失したと推定/;
  const RECON_HEADING_RE = /【索敵発見】|【電探探知】|【識別精度向上】|【接触喪失】|【触接開始】|【触接継続】|【通信傍受】|【監視哨通報】|【秘密監視哨発見】|【無線逆探知】|【怪電波傍受】|【拠点航空偵察】|【敵発見】/;
  function classifyLogEntry(text) {
    if (/^\[.+\]$/.test(text)) return { cat: 'section', cls: 'log-sec' };
    if (SINK_HEADING_RE.test(text)) return { cat: 'sink', cls: 'log-sink' };
    if (COMBAT_HEADING_RE.test(text) || COMBAT_DETAIL_RE.test(text)) return { cat: 'combat', cls: 'log-combat' };
    if (RECON_HEADING_RE.test(text)) return { cat: 'recon', cls: 'log-recon' };
    if (/【警告】|【警戒】|欠乏|逼迫|枯渇|燃料が尽きました|【強制浮上】|【電池低下警告】|【Mk14魚雷不具合】|【荒天損傷】|【占領部隊不足】/.test(text)) return { cat: 'warn', cls: 'log-warn' };
    return { cat: 'ops', cls: '' };
  }

  function applyAutoCollapsePolicy() {
    let kept = 0;
    turnLogs.forEach((blk, idx) => {
      if (blk.userToggled) return;
      if (idx === 0) { blk.expanded = true; if (blk.hasCombat || blk.hasSink) kept++; }
      else if ((blk.hasCombat || blk.hasSink) && kept < 3) { blk.expanded = true; kept++; }
      else blk.expanded = false;
    });
  }

  function startTurnBlock(turn, info) {
    const phaseTag = info.phaseIcon === info.phaseLabel ? `[${info.phaseLabel}]` : `[${info.phaseIcon}]${info.phaseLabel}`;
    const title = `T${turn} (${info.dateText} ${phaseTag})`;
    if (turnLogs[0]?.turn === turn) { turnLogs[0].title = title; return; }
    turnLogs.unshift({ turn, title, entries: [], combatEvents: 0, sinkEvents: 0, reconEvents: 0, hasCombat: false, hasSink: false, expanded: true, filteredExpanded: true, userToggled: false });
    while (turnLogs.length > MAX_LOG_TURNS) turnLogs.pop();
    applyAutoCollapsePolicy(); renderBattleLogs();
  }

  function renderLogContainer(container) {
    if (!container) return;
    const isFiltered = logFilter !== 'all';
    container.innerHTML = turnLogs.map((blk, bIdx) => {
      const vis = blk.entries.filter((e) => logFilter === 'all' || (logFilter === 'combat' ? ['combat', 'sink', 'warn'].includes(e.cat) : e.cat === 'recon'));
      if (isFiltered && !vis.length) return '';
      const badges = [blk.sinkEvents > 0 ? `<span class="log-mini-tag sink">喪失${blk.sinkEvents}</span>` : '', blk.combatEvents > 0 ? `<span class="log-mini-tag combat">戦闘${blk.combatEvents}</span>` : '', blk.reconEvents > 0 ? `<span class="log-mini-tag recon">索敵${blk.reconEvents}</span>` : ''].filter(Boolean).join('');
      const exp = isFiltered ? (blk.filteredExpanded !== false) : blk.expanded;
      return `<div class="log-turn-block${!exp ? ' collapsed-block' : ''}${blk.hasSink ? ' has-sink' : blk.hasCombat ? ' has-combat' : ''}"><button type="button" class="log-turn-header" data-log-bidx="${bIdx}"><span>${exp ? '▼' : '▶'} ${blk.title}</span><span class="log-turn-badges">${badges || `<span class="log-mini-tag">${blk.entries.length}件</span>`}</span></button><div class="log-turn-items">${exp ? vis.map((e) => `<div class="log-item ${e.cls}">${window.escapeHtmlCommon ? window.escapeHtmlCommon(e.text) : e.text}</div>`).join('') || '<div class="log-item" style="color:#6c96bd;">報告なし</div>' : ''}</div></div>`;
    }).join('') || '<div style="padding:8px;text-align:center;color:#6c96bd;font-size:10px;">該当する戦況報告はありません。</div>';
    bindAll(container, 'data-log-bidx', (val) => { const blk = turnLogs[Number(val)]; if (!blk) return; if (logFilter !== 'all') blk.filteredExpanded = blk.filteredExpanded === false; else { blk.expanded = !blk.expanded; blk.userToggled = true; } renderBattleLogs(); });
  }

  const renderBattleLogs = () => { renderLogContainer($('log-box')); if ($('log-modal')?.classList.contains('open')) renderLogContainer($('log-modal-list')); };

  bindAll(document, 'data-log-filter', (val) => { logFilter = val; document.querySelectorAll('[data-log-filter]').forEach((b) => b.classList.toggle('active', b.dataset.logFilter === logFilter)); renderBattleLogs(); });
  cui.bindModal('log-modal', 'close-log-modal', 'log-expand-btn', () => { $('log-modal').classList.add('open'); renderBattleLogs(); });
  cui.bindModal('catalog-modal', 'close-catalog-modal', 'catalog-btn', () => ui.renderCatalogModal(battleState));
    if ($('wiki-btn')) $('wiki-btn').onclick = () => cui.openWikiLazy();
    if ($('encyclopedia-btn')) $('encyclopedia-btn').onclick = () => cui.openEncyclopediaLazy(undefined, undefined, battleState?.eraYear);
  cui.bindModal('ship-modal', 'close-ship-modal');
  cui.bindModal('split-modal', 'close-split-modal');
  cui.bindModal('outcome-modal', 'close-outcome-modal', 'outcome-btn', () => ui.openOutcomeModal(battleState, isBattleOver(), isStrategicCampaignBattle, finishTacticalAndReturnToStrategic));

  function addLog(text, opts = null) {
    window.SolomonCommonUI?.maybeShowFailureToast?.(text); // モーダル背後の失敗を上部トーストで見せる
    if (Array.isArray(battleState.battleLog) && opts?.persist !== false) {
      battleState.battleLog.push(text);
      while (battleState.battleLog.length > 2400) battleState.battleLog.shift(); // 古い方を捨て直近を残す
    }
    if (!turnLogs.length) startTurnBlock(battleState.currentTurn || 1, api.getTurnInfo(battleState.currentTurn || 1, battleState.maxTurn, battleState));
    const blk = turnLogs[0], { cat, cls } = classifyLogEntry(text);
    blk.entries.push({ text, cat, cls });
    if (cat === 'sink') { blk.sinkEvents++; blk.hasSink = blk.hasCombat = true; }
    else if (cat === 'combat') { if (COMBAT_HEADING_RE.test(text)) blk.combatEvents++; blk.hasCombat = true; }
    else if (cat === 'recon') blk.reconEvents++;
    applyAutoCollapsePolicy(); renderBattleLogs();
  }
  const addSectionLogs = (title, lines) => { if (lines?.length) { addLog(`[${title}]`); lines.forEach(addLog); } };

  function refreshQuickJumpSelect() {
    const sel = $('quick-jump-select'); if (!sel) return;
    const ps = getPlayerSide(), myF = battleState.fleets.filter((f) => isFriendlyOwner(f.owner, ps)), kB = battleState.bases.filter((b) => !api.isBaseKnownTo || api.isBaseKnownTo(b, ps));
    const cur = selectedId ? `${selectedType}:${selectedId}` : '';
    sel.innerHTML = `<option value="">-- 部隊・拠点へ移動 --</option><optgroup label="味方・同盟艦隊 (${myF.length})">${myF.map((f) => `<option value="fleet:${escHtml(f.id)}">${f.type === 'SS' ? (f.subDepth === 'surface' ? '[浮]' : '[潜]') : (f.radioSilence === false ? '[電]' : '')}${escHtml(f.short)}</option>`).join('')}</optgroup><optgroup label="拠点・泊地 (${kB.length})">${kB.map((b) => `<option value="base:${escHtml(b.id)}">${window.SolomonLogistics?.groundBattleViewForObserver?.(b, ps, window.SolomonConstants.strategicTurnFromHourBase(battleState.timeBaseHour, Number.MAX_SAFE_INTEGER))?.visible ? '[戦]' : isFriendlyOwner(b.owner, ps) ? '[自]' : '[他]'}${escHtml(b.short)}</option>`).join('')}</optgroup>`;
    if (cur && Array.from(sel.options).some((o) => o.value === cur)) sel.value = cur;
  }

  $('quick-jump-select').onchange = () => {
    const [type, id] = ($('quick-jump-select').value || '').split(':');
    if (type === 'fleet') { const f = battleState.fleets.find((fl) => fl.id === id); if (f) { map.focusGeo(f.lat, f.lon, Math.max(1.0, map.getView().scale), viewW, viewH); selectFleet(f); addLog(`部隊移動・選択: ${f.name}`); } }
    else if (type === 'base') { const b = api.getBaseById(id, battleState.bases); if (b) { selectBase(b, true); addLog(`拠点移動・選択: ${b.name}`); } }
  };

  const resizeCanvas = cui.createCanvasResizer(canvas, ctx, map, (w, h) => { viewW = w; viewH = h; }, updateUI, false);
  cui.bindPanelToggles([['toggle-left', 'left-panel', '情報 ▶', '◀ 情報'], ['toggle-right', 'right-panel', '◀ 戦況', '戦況 ▶']], resizeCanvas);
  cui.bindFullscreenButton('fullscreen-btn', resizeCanvas, addLog);

  const updateCollision = (f) => !f || !f.waypoints.length ? (f ? (f.collisionIsland = null) : null) : (f.collisionIsland = map.checkRouteLandCollision([[f.lat, f.lon], ...f.waypoints], battleState.bases).islandName);

  const buildCapSliderHtml = (sourceType, unit, attrName) =>
    window.SolomonAirPanel.buildCapHtml({ airApi, sourceType, unit, attrName, variant: 'tactical' });

  function applyCapRatioChange(srcType, unit, ratio, keepStrikeMode = false) {
    if (isBattleOver()) return;
    const log = window.SolomonAirPanel.applyCapRatio(airApi, srcType, unit, ratio); refreshUnitPanel(srcType, unit);
    if (keepStrikeMode) { setMode('air_strike'); updateUI(); }
    addLog(log);
  }

  function handleOrdnanceConversion(srcType, unit, onDone) {
    if (isBattleOver()) return;
    const r = window.SolomonAirPanel.startRearm(airApi, srcType, unit);
    if (!r.ok) return addLog(r.log);
    addLog(r.log); onDone();
  }

  function executeReconLaunch() {
    if (isBattleOver()) return;
    const src = getControllableAirSource(); if (!src || !airApi) return;
    const res = airApi.launchReconSector(src.type, src.unit, reconParams, api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState).phase, battleState.factions);
    if (!res.ok) return addLog(`【警告】偵察発進不可: ${res.reason}`);
    battleState.airFlights.push(...res.flights);
    addLog(window.SolomonAirPanel.reconLaunchLog(api, src.unit, res));
    setMode('inspect'); refreshUnitPanel(src.type, src.unit);
  }

  function renderAirActionConfigPanel() {
    const src = getControllableAirSource(), box = $('recon-config-box');
    if (!src || !airApi || (activeMode !== 'air_recon' && activeMode !== 'air_strike')) { box.innerHTML = ''; return; }
    const airPanel = window.SolomonAirPanel;

    if (activeMode === 'air_strike') {
      box.innerHTML = airPanel.buildStrikeHtml({ api, airApi, sourceType: src.type, unit: src.unit, strikeOrdnance, factions: battleState.factions, variant: 'tactical', getFactionOf, extraHtml: buildCapSliderHtml(src.type, src.unit, 'data-st-cap') }).html;
      airPanel.bindStrikeControls({ root: box, bindAll, strikeOrdnance,
        onWaveType: () => { renderAirActionConfigPanel(); updateUI(); },
        onBombType: () => { renderAirActionConfigPanel(); updateUI(); },
        onBaseStrikeMode: renderAirActionConfigPanel });
      bindAll(box, 'data-st-cap', (v) => applyCapRatioChange(src.type, src.unit, v, true));
      if ($('st-rearm-btn')) $('st-rearm-btn').onclick = () => handleOrdnanceConversion(src.type, src.unit, () => { setMode('inspect'); refreshUnitPanel(src.type, src.unit); });
      return;
    }

    const recon = airPanel.buildReconHtml({ api, airApi, sourceType: src.type, unit: src.unit, reconParams, factions: battleState.factions, variant: 'tactical' });
    if (!recon.html) { box.innerHTML = ''; return; }
    box.innerHTML = recon.html;
    airPanel.bindReconControls({ root: box, bindAll, reconParams, capAl: recon.capAl, variant: 'tactical', refresh: () => { renderAirActionConfigPanel(); updateUI(); } });
    $('rc-exec-launch').onclick = executeReconLaunch;
  }

  function setMode(mode) {
    if ((mode === 'waypoint' && !getControllableFleet()) || ((mode === 'air_recon' || mode === 'air_strike') && !getControllableAirSource())) return;
    activeMode = mode;
    document.querySelectorAll('#mode-bar [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === activeMode));
    renderAirActionConfigPanel();
    if (mode === 'air_recon' || mode === 'air_strike') $('left-panel').scrollTop = 0;
  }

  function updateUI() {
    refreshQuickJumpSelect();
    const info = api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState), done = battleState.currentTurn >= info.maxTurn;
    $('turn-badge').textContent = `T${info.turn}/${info.maxTurn} | ${info.dateText} [${info.phaseIcon}]`;
    $('turn-badge').className = 'turn-badge ' + (info.phase !== 'day' ? info.phase : '');
    $('next-turn-btn').disabled = done; $('next-turn-btn').textContent = done ? '戦闘終了' : '1時間進める ▶';

    const ctrlF = getControllableFleet(), airSrc = getControllableAirSource();
    const isSilent = airSrc?.type === 'fleet' && airSrc.unit.radioSilence !== false;
    const isSub = airSrc?.type === 'fleet' && airSrc.unit.type === 'SS' && airSrc.unit.subDepth !== 'surface';
    const readyMap = airSrc && airApi ? airApi.getReadyAirMap(airSrc.type, airSrc.unit, false) : {};
    const reconCap = airSrc && airApi ? airApi.getReconCapability(airSrc.type, airSrc.unit, reconParams.lineCount, battleState.factions) : null;
    const strikeCap = airSrc && airApi?.getStrikeCapability?.(airSrc.type, airSrc.unit, strikeOrdnance, battleState.factions);

    $('btn-mode-waypoint').disabled = !ctrlF || done;
    $('btn-mode-recon').disabled = !airSrc || !reconCap || reconCap.maxLines <= 0 || isSilent || isSub || (info.phase === 'night' && !reconCap.nightRecon) || done;
    $('btn-mode-strike').disabled = !airSrc || (!airApi?.hasStrikeAircraft?.(readyMap) && !airApi?.hasFighterAircraft?.(readyMap)) || isSilent || isSub || info.phase === 'night' || done;
    if ((activeMode === 'waypoint' && $('btn-mode-waypoint').disabled) || (activeMode === 'air_recon' && $('btn-mode-recon').disabled) || (activeMode === 'air_strike' && $('btn-mode-strike').disabled)) setMode('inspect');

    const hasWp = Boolean(ctrlF && ctrlF.waypoints.length && !done);
    $('btn-undo-route').style.display = hasWp ? 'block' : 'none'; $('btn-clear-route').style.display = hasWp ? 'block' : 'none';

    drawTacticalMapOnly(info, airSrc, reconCap, strikeCap);
  }

  // パン・ピンチ・ホイール中の軽量描画（選択肢再構築・ボタン状態更新を省く）
  function drawTacticalMapOnly(infoArg, airSrcArg, reconCapArg, strikeCapArg) {
    const info = infoArg || api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState);
    const airSrc = airSrcArg !== undefined ? airSrcArg : getControllableAirSource();
    const reconCap = reconCapArg !== undefined ? reconCapArg : (airSrc && airApi ? airApi.getReconCapability(airSrc.type, airSrc.unit, reconParams.lineCount, battleState.factions) : null);
    const strikeCap = strikeCapArg !== undefined ? strikeCapArg : (airSrc && airApi?.getStrikeCapability?.(airSrc.type, airSrc.unit, strikeOrdnance, battleState.factions));
    map.drawMap(ctx, viewW, viewH, {
      bases: battleState.bases, fleets: battleState.fleets, airFlights: battleState.airFlights, combatMarkers: battleState.combatMarkers || [], withdrawalZones: battleState.withdrawalZones || [],
      selectedType, selectedId, phase: info.phase, playerSide: getPlayerSide(), factionState: getFactionOf(getPlayerSide()), factions: battleState.factions, eraYear: battleState.eraYear, currentTurn: battleState.currentTurn, timeBaseHour: battleState.timeBaseHour,
      reconSource: activeMode === 'air_recon' && airSrc && reconCap ? airSrc.unit : null, reconPreview: activeMode === 'air_recon' && airSrc && reconCap ? reconParams : null, reconWidthNm: reconCap ? reconCap.reconWidthNm : 24,
      strikeSource: activeMode === 'air_strike' && airSrc && strikeCap?.canStrike ? airSrc.unit : null, strikePreview: activeMode === 'air_strike' && airSrc && strikeCap?.canStrike ? strikeCap : null
    });
  }


  // 航空常設命令UI（戦術画面。2026-12-23判断待ち推し案）: 処理自体は
  // 委任・戦略と同じ processStandingOrdersHour が毎時回しており、戦略側で
  // 設定した命令も戦術へ引き継がれるため、戦術画面でも設定・解除できる
  // ようにする。索敵諸元は扇形索敵パネル、兵装は攻撃パネルの現在値を
  // そのまま使う最小構成（細部調整は戦略画面側）。
  function buildStandingOrderBoxHtml(sourceType, unit, opts = {}) {
    const so = window.SolomonAirStandingOrders;
    if (!so || unit.owner !== getPlayerSide()) return '';
    if (soDraftTac.unitId !== unit.id) {
      soDraftTac = { unitId: unit.id, mission: unit.airStandingOrder?.mission || 'recon', targetBaseId: unit.airStandingOrder?.targetBaseId || null };
    }
    const returning = Boolean(opts.returning);
    const dis = returning ? ' disabled' : '';
    let h = `<div style="margin-top:5px;border-top:1px dashed rgba(250,204,21,0.45);padding-top:4px;"><b style="color:#fde68a;">常設命令</b>`;
    if (unit.airStandingOrder) h += ` <span style="color:#fef9c3;">現在: ${so.describeOrder(unit, battleState)}</span> <button type="button" class="route-chip" data-so-clear="1"${dis}>解除</button>`;
    else h += ` <span style="color:#94a3b8;">未設定（解除・損耗上限まで継続）</span>`;
    // 無線封止・潜航・帰投中は設定しても発進しない旨を先に示す（防空含む）
    if (sourceType === 'fleet' && returning) h += `<div style="color:#fca5a5;font-size:10px;">帰投指令中のため常設命令は設定・発進できません。</div>`;
    else if (sourceType === 'fleet' && unit.type === 'SS' && unit.subDepth !== 'surface') h += `<div style="color:#fde68a;font-size:10px;">潜航中のため、常設命令を設定しても浮上するまで発進しません（防空戦闘含む）。</div>`;
    else if (sourceType === 'fleet' && unit.radioSilence !== false) h += `<div style="color:#fde68a;font-size:10px;">無線封止中のため、常設命令を設定しても封止を解除するまで発進しません（防空戦闘の緊急発進だけは封止中でも行います）。</div>`;
    if (airApi) { const ordNow = airApi.ensureUnitOrdnance(sourceType, unit); h += `<div style="color:#cbd5e1;font-size:10px;">兵装は現在の${ordNow.mode === 'torpedo' ? '雷装' : '爆装'}で設定されます。</div>`; }
    h += `<div class="route-chip-list">${Object.entries(so.MISSIONS).map(([k, m]) => `<button type="button" class="route-chip ${soDraftTac.mission === k ? 'active' : ''}" data-so-mission="${k}"${dis}>${m.label}</button>`).join('')}</div>`;
    h += `<div style="color:#cbd5e1;font-size:10px;">${so.MISSIONS[soDraftTac.mission].desc}${soDraftTac.mission === 'recon' || soDraftTac.mission === 'asw' ? `（方位${String(Math.round(reconParams.bearingDeg) % 360).padStart(3, '0')}°・${reconParams.rangeNm}nm・開き角${reconParams.spreadDeg}°・${reconParams.lineCount}線。諸元は扇形索敵パネルで調整）` : ''}</div>`;
    if (soDraftTac.mission === 'baseStrike') {
      // 候補上限は固定900nmでなく現在の兵装での実航続（長距離編隊込み。監査2026-12-29）
      const reachNm = airApi?.getStrikeCapability?.(sourceType, unit,
        { bombType: strikeOrdnance.bombType }, battleState.factions)?.absoluteRangeNm || 0;
      const targets = (battleState.bases || [])
        .filter((b) => b.owner !== 'NEUTRAL' && b.owner !== unit.owner && !api.isAlliedFaction?.(unit.owner, b.owner)
          && (!api.isBaseKnownTo || api.isBaseKnownTo(b, unit.owner))
          && api.areFactionsAtWar?.(unit.owner, b.owner, battleState.eraYear, battleState.eraMonth))
        .map((b) => ({ b, d: api.calcNauticalMiles(unit.lat, unit.lon, b.lat, b.lon) }))
        .filter((x) => x.d <= reachNm).sort((x, y) => x.d - y.d).slice(0, 8);
      h += `<div class="route-chip-list">${targets.length ? targets.map(({ b, d }) => `<button type="button" class="route-chip ${soDraftTac.targetBaseId === b.id ? 'active' : ''}" data-so-target="${escHtml(b.id)}"${dis}>${escHtml(b.short)}(${Math.round(d)}nm)</button>`).join('') : `<span style="color:#ffa39e;">航続圏内（${reachNm}nm）に既知の敵基地なし</span>`}</div>`;
    }
    h += `<div class="route-chip-list"><button type="button" class="route-chip port-op" data-so-set="1"${dis}>常設命令を設定${returning ? '（帰投中不可）' : ''}</button></div></div>`;
    return h;
  }

  function bindStandingOrderBoxEvents(sourceType, unit, refreshFn) {
    const so = window.SolomonAirStandingOrders;
    if (!so) return;
    const meta = $('detail-meta');
    const returning = sourceType === 'fleet' && Boolean(unit.withdrawDest);
    bindAll(meta, 'data-so-mission', (v) => { if (isBattleOver() || returning) return; soDraftTac.mission = v; refreshFn(); });
    bindAll(meta, 'data-so-target', (v) => { if (isBattleOver() || returning) return; soDraftTac.targetBaseId = v; refreshFn(); });
    bindAll(meta, 'data-so-clear', () => {
      if (isBattleOver() || returning) return;
      so.setStandingOrder(unit, null);
      addLog(`${unit.short}: 常設命令を解除しました。`);
      refreshFn();
    });
    bindAll(meta, 'data-so-set', () => {
      if (isBattleOver() || returning) return;
      if (soDraftTac.mission === 'baseStrike' && !soDraftTac.targetBaseId) return addLog('【警告】敵基地空爆の目標基地を選んでください。');
      so.setStandingOrder(unit, {
        mission: soDraftTac.mission,
        bearingDeg: reconParams.bearingDeg, rangeNm: reconParams.rangeNm,
        spreadDeg: reconParams.spreadDeg, lineCount: reconParams.lineCount,
        twoStage: reconParams.twoStage, targetBaseId: soDraftTac.targetBaseId,
        baseTargetMode: strikeOrdnance.baseTargetMode || 'airfield',
        // 攻撃パネルの現在兵装（爆装/雷装）を渡す。strikeOrdnance.ordnance は
        // 戦術画面では設定されず常時雷装になっていた（2026-12-28再点検）。
        ordnance: airApi ? airApi.ensureUnitOrdnance(sourceType, unit).mode : 'torpedo',
        bombType: strikeOrdnance.bombType || 'gp',
        maxLossPct: unit.airStandingOrder?.maxLossPct ?? 30
      });
      addLog(`【常設命令設定】${unit.short}: ${so.describeOrder(unit, battleState)}`);
      refreshFn();
    });
  }

  function buildOrdnanceBoxHtml(sourceType, unit, canAttack, opts = {}) {
    if (!airApi) return '';
    const bd = airApi.getAirStatusBreakdown ? airApi.getAirStatusBreakdown(sourceType, unit) : { cap: 0, loadedMap: {}, loadedTotal: 0, readyMap: {}, readyTotal: 0 };
    if (bd.loadedTotal <= 0 && bd.readyTotal <= 0) return '';
    const ord = airApi.ensureUnitOrdnance(sourceType, unit), hasTorp = airApi.hasTorpedoCapableAircraft(sourceType, unit);
    const isSub = sourceType === 'fleet' && unit.type === 'SS' && unit.subDepth !== 'surface', isSilent = sourceType === 'fleet' && unit.radioSilence !== false, isRearm = ord.rearmTurnsLeft > 0;
    const torpSide = api.getAllianceKey?.(unit.owner) === 'AXIS' ? 'JP' : 'US', curTorp = airApi.getActiveTorpedoSpec?.(torpSide, getFactionOf(unit.owner)) || { short: '魚雷' };
    const reconCap = airApi.getReconCapability(sourceType, unit, reconParams.lineCount, battleState.factions);
    const isNight = api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState).phase === 'night'; const isNightNoRecon = isNight && !reconCap.nightRecon;
    const returning = Boolean(opts.returning);
    return `<div class="ship-list-box"><b>稼働機（${bd.readyTotal}機${bd.cap > 0 ? ` / 定数${bd.cap}機` : ''}）:</b> ${airApi.formatAirSummary(bd.readyMap)}${returning ? '' : buildCapSliderHtml(sourceType, unit, 'data-cap-ratio')}` +
      `${hasTorp ? `<div class="recon-row" style="margin-top:3px;"><span>兵装: ${isRearm ? `<span class="warn-text">転換中（残${ord.rearmTurnsLeft}時間）</span>` : `<b>${ord.mode === 'torpedo' ? `雷装（${curTorp.short}）` : '爆装'}</b>`}</span><button type="button" class="route-chip ${isRearm ? 'rearm-busy' : ''}" id="unit-rearm-btn" ${isRearm || returning ? 'disabled' : ''}>${ord.mode === 'torpedo' ? '爆装へ転換（1時間）' : '雷装へ転換（1時間）'}${returning ? '（帰投中不可）' : ''}</button></div>` : ''}` +
      `<div class="route-chip-list">${reconCap.maxLines > 0 ? `<button type="button" class="route-chip" id="unit-recon-btn" ${isSub || isSilent || isNightNoRecon || returning ? 'disabled' : ''}>扇形索敵${returning ? '（帰投中不可）' : ''}</button>` : ''}${canAttack ? `<button type="button" class="route-chip" id="unit-strike-btn" ${isSub || isSilent || isNight || returning ? 'disabled' : ''}>${returning ? '攻撃発進（帰投中不可）' : isNight ? '攻撃発進（夜間不可）' : '攻撃発進'}</button>` : ''}</div>${buildStandingOrderBoxHtml(sourceType, unit, opts)}</div>`;
  }

  function bindOrdnanceBoxEvents(sourceType, unit, refreshFn) {
    const returning = sourceType === 'fleet' && Boolean(unit.withdrawDest);
    if ($('unit-rearm-btn') && airApi) $('unit-rearm-btn').onclick = () => { if (!returning) handleOrdnanceConversion(sourceType, unit, refreshFn); };
    if (airApi && !returning) bindAll($('detail-meta'), 'data-cap-ratio', (v) => applyCapRatioChange(sourceType, unit, v, false));
    if ($('unit-recon-btn')) $('unit-recon-btn').onclick = () => $('btn-mode-recon').click();
    if ($('unit-strike-btn')) $('unit-strike-btn').onclick = () => $('btn-mode-strike').click();
    bindStandingOrderBoxEvents(sourceType, unit, refreshFn);
  }

  function selectBase(b, focus = false) {
    if (!b) return updateUI();
    selectedType = 'base'; selectedId = b.id; strikeOrdnance.waveType = 'standard'; setMode('inspect');
    const airSpec = api.getBaseAirSpec(b), ps = getPlayerSide(), isFr = isFriendlyOwner(b.owner, ps);
    $('detail-name').textContent = `${b.name} [${api.ownerLabel(b.owner)}]`; $('detail-name').className = 'unit-name ' + ownerClass(b.owner);
    const meta = $('detail-meta');

    if (!isFr) {
      api.ensureBaseIntel?.(b); const snap = b.intel?.[ps];
      // 敵拠点の規模・施設種別は推定ビューだけを使う（真の種別を出さない）。
      // 駐機・滑走路状態は鮮度付きで、5ターン超は不明に戻す（監査2026-12-26）。
      const stratTurnB = window.SolomonConstants.strategicTurnFromHourBase(battleState.timeBaseHour, null);
      // 未偵察・失効では事前推定（現在の真規模由来）を表示しない。
      // 鮮度内の偵察記録の帯だけを出し、駐機は範囲、滑走路は項目別鮮度で見る
      // （真値漏れ残課題2026-12-28）
      const ageOf = (t) => t > 0 && stratTurnB != null
        ? api.intelAgeTurns?.(t, stratTurnB) : Infinity;
      const snapAge = snap?.everInspected ? ageOf(snap.lastTurn) : Infinity;
      const snapFresh = snapAge <= 5;
      const scaleTxt = (v) => v == null ? '不明' : v >= 3.5 ? '大規模と推定'
        : v > 0 ? '小〜中規模と推定' : 'なしと推定';
      const airRangeTxt = (v) => v == null ? '不明' : v <= 0 ? '駐機影なしと推定'
        : v <= 3 ? '1〜5機と推定' : v <= 10 ? '6〜14機と推定'
        : v <= 22 ? '15〜29機と推定' : v <= 45 ? '30〜59機と推定'
        : v <= 90 ? '60〜119機と推定' : '120機以上と推定';
      const airAge = ageOf(snap?.estAirTurn || snap?.lastTurn || 0);
      const rwAge = ageOf(snap?.runwayDamageTurn || 0);
      const rwTxt = rwAge > 5 || snap?.runwayDamageKnown == null
        ? (snapFresh && snap?.runwayStatus && snap.runwayStatus !== '未確認'
          ? `${snap.runwayStatus}と推定` : '航空施設の状態は未確認')
        : snap.runwayDamageKnown >= 90 ? '滑走路使用不能と推定'
        : snap.runwayDamageKnown >= 80 ? '滑走路閉鎖・戦闘機のみ可と推定'
        : snap.runwayDamageKnown >= 45 ? '滑走路大破・制限中と推定'
        : snap.runwayDamageKnown > 0 ? '滑走路一部損傷と推定' : '滑走路異常なしと推定';
      meta.innerHTML = snapFresh
        ? `<span style="width:100%;"><span class="facility-badge">[拠] 航空施設: ${scaleTxt(snap.estAirbaseLv)}</span></span><span>泊地: <b>${scaleTxt(snap.estPortLv)}</b></span>`
          + `<div class="ship-list-box"><b>施設状態:</b> ${rwTxt} / <b>推定駐機:</b> ${airAge <= 5 ? airRangeTxt(snap.estAirCount) : '不明（記録が古い）'}（${snapAge === 0 ? '直近' : `${snapAge}ターン前`}の偵察）</div>`
        : `<span style="width:100%;"><span class="facility-badge">[拠] 航空施設: 不明（偵察で確認できます）</span></span><span>泊地: <b>不明</b></span>`
          + `<div class="ship-list-box">${snap?.everInspected ? '偵察記録が古いため、施設・駐機は不明です（偵察で確認できます）' : '未偵察です（偵察で確認できます）'}</div>`;
      if (focus) map.focusGeo(b.lat, b.lon, Math.max(1.1, map.getView().scale), viewW, viewH);
      return updateUI();
    }

    const readyMap = b.owner === ps && airApi ? airApi.getReadyAirMap('base', b, false) : {};
    const canAttack = Boolean(airApi?.hasStrikeAircraft?.(readyMap) || airApi?.hasFighterAircraft?.(readyMap));
    // 天候表示（友好拠点のみ正確値。airfieldMulは戦略側の新規受入専用で、
    // 戦術の発進はsortieMul・帰還着陸は止めない現行仕様のため表示のみ接続）
    const wxBase = window.SolomonWeather?.getWeatherAt?.(b.lat, b.lon);
    const maxStock = api.getBaseMaxStock(b), ownUnits = (b.groundUnits || []).filter((u) => isFriendlyOwner(u.owner, b.owner)), myUnits = (b.groundUnits || []).filter((u) => u.owner === ps && !u.marching && (u.manpower || 0) > 0);
    const landRoutes = Array.isArray(b.landRoutes) ? b.landRoutes : [];

    meta.innerHTML = `<span style="width:100%;"><span class="facility-badge">${airSpec.shortIcon} ${airSpec.statusText}</span></span>` +
      `<div class="supply-grid">${api.SUPPLY_TYPES.map((t) => `<div>${t.icon}${t.label}: <b>${b[t.key]}</b>/${maxStock[t.key]}</div>`).join('')}<div>泊地Lv: <b>${b.portLv}</b></div></div>` +
      (wxBase && wxBase.intensity > 0 ? `<div class="ship-list-box"><b>天候:</b> ${wxBase.label}（出撃×${wxBase.sortieMul ?? 1}・航行×${wxBase.navMul ?? 1}・港湾×${wxBase.portMul ?? 1}・飛行場受入×${wxBase.airfieldMul ?? 1}）</div>` : '') +
      `<div class="ship-list-box"><b>駐留部隊:</b> ${ownUnits.map((u) => `${escHtml(u.name)}(${u.manpower}名)`).join('・') || 'なし'}</div>` +
      (myUnits.length && landRoutes.length ? `<div class="ship-list-box"><b>陸路作戦（自軍部隊）:</b>${landRoutes.map((lr, i) => { const q = api.landMarchQuote?.(b, lr.to, myUnits.map((u) => u.id), battleState, ps); const eta = q?.ok ? `・約${q.estHours}時間${q.congestion > 1.05 ? `・渋滞約${Math.round(q.congestion * 100)}%` : ''}` : ''; return `<div class="route-chip-list"><button type="button" class="route-chip land-op" data-land-march="${i}">進撃: ${escHtml(api.getBaseById(lr.to, battleState.bases)?.short || lr.to)}(${lr.nm}nm${eta})</button></div>`; }).join('')}</div>` : '') +
      `${b.owner === ps ? buildOrdnanceBoxHtml('base', b, canAttack) : ''}<div class="route-chip-list" id="chips"></div>`;

    if (isFr) {
      bindOrdnanceBoxEvents('base', b, () => selectBase(b));
      bindAll(meta, 'data-land-march', async (i) => { if (isBattleOver()) return; const lr = landRoutes[Number(i)]; if (!lr) return; const dst = api.getBaseById(lr.to, battleState.bases); const q = api.landMarchQuote?.(b, lr.to, myUnits.map((u) => u.id), battleState, ps); if (q && !q.ok) return addLog(`【警告】${q.reason}`); if (!await window.confirmDialog(`${b.short}の自軍部隊が${dst?.short || '目的地'}へ陸路進撃します（${lr.nm}nm・約${q?.estHours ?? '?'}時間${q?.congestion > 1.05 ? `・路線渋滞で所要約${Math.round(q.congestion * 100)}%` : ''}）。実行しますか？（同盟部隊は同盟国が運用します）`)) return; const r = api.startLandMarch(b, lr.to, myUnits.map((u) => u.id), battleState, ps); if (!r.ok) return addLog(`【警告】${r.reason}`); addLog(`【陸路進撃】${r.movedNames.join('・')}が${r.destName}へ前進開始（約${r.estHours}時間${r.congestion > 1.05 ? `・渋滞約${Math.round(r.congestion * 100)}%` : ''}）。`); selectBase(b); });
    }
    const knownRoutes = (b.routes || []).filter((r) => { const t = api.getBaseById(r.to, battleState.bases); return t && (!api.isBaseKnownTo || api.isBaseKnownTo(t, ps)); });
    knownRoutes.forEach((r) => { const t = api.getBaseById(r.to, battleState.bases); const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'route-chip'; btn.textContent = `${t.short}(${r.nm}nm${r.kind === 'river' ? '・河川航路（補給接続）' : r.kind === 'ferry' ? '・短距離航路' : ''})`; btn.onclick = () => selectBase(t, true); $('chips').appendChild(btn); });
    lockDetailActionsIfOver(meta);
    if (focus) map.focusGeo(b.lat, b.lon, Math.max(1.1, map.getView().scale), viewW, viewH);
    updateUI();
  }

  function renderShipChips(container, fleet, isFriendly) {
    if (!container || !shipApi) return;
    const fState = getFactionOf(fleet.owner);
    (fleet.ships || []).filter((sh) => !sh.sunk).forEach((sh) => {
      const st = shipApi.getShipEffectiveStats(sh, fState), el = document.createElement(isFriendly ? 'button' : 'span');
      if (isFriendly) el.type = 'button';
      el.className = 'ship-chip' + (!isFriendly ? ' enemy-chip' : '') + (st.severity === 3 ? ' dmg-heavy' : st.severity === 2 ? ' dmg-med' : st.severity === 1 ? ' dmg-minor' : '');
      el.textContent = `${st.name}${isFriendly && st.severity >= 1 ? `(${st.condition})` : ''}`;
      if (isFriendly) el.onclick = () => ui.openShipDetailModal(fleet, sh, battleState);
      container.appendChild(el);
    });
  }

  function selectFleet(f) {
    if (!f) return updateUI();
    const selectionChanged = selectedType !== 'fleet' || selectedId !== f.id;
    selectedType = 'fleet'; selectedId = f.id; strikeOrdnance.waveType = 'standard';
    const ps = getPlayerSide(), isFr = isFriendlyOwner(f.owner, ps), fState = getFactionOf(f.owner);
    // 選択切替時は索敵/攻撃パネルを旧艦隊のまま残さない（直掩チップ等が
    // 別艦隊へ効く陳腐化防止。2026-12-28再点検・中3）。同一艦隊の
    // 再描画（操作後のrefresh）ではモードを保つ。
    if (selectionChanged || f.owner !== ps) setMode('inspect');
    const disp = map.getFleetDisplayInfo(f, ps);
    if (!disp) { // 接触喪失: 前の選択の詳細・ボタン（旧艦隊への配線）を残さない
      $('detail-name').textContent = '未確認艦隊';
      $('detail-meta').innerHTML = '<span>接触を失いました。現在の位置・編成・状態は不明です（索敵で再び捉えてください）。</span>';
      return updateUI();
    }

    const spec = api.getFleetMovementSpec(f, fState), sum = spec.summary, st = api.calcFleetRouteStats(f, undefined, fState), lv = disp.detailLevel || 1, isSub = f.type === 'SS';
    $('detail-name').textContent = `${!isFr && disp.mode === 'ghost' ? '[見失い] ' : ''}${isFr || lv >= 3 ? f.name : lv === 2 ? '敵艦隊（推定）' : '正体不明の敵反応'} [${api.ownerLabel(f.owner)}]`;
    $('detail-name').className = 'unit-name ' + ownerClass(f.owner);
    const meta = $('detail-meta');

    if (!isFr) {
      // 艦種・隻数・針路・速力は推定のみ。艦名一覧と正確な隻数は近接目視だけ
      const closeVis = Boolean(disp.intel?.closeVisual);
      meta.innerHTML = `<span style="width:100%;"><span class="facility-badge">${api.getDetailLevelLabel(lv)}</span></span>` +
        (lv <= 1 ? `<span>規模：${disp.intel?.estimatedSizeBand || '不明'}（艦種・隻数・針路・速力は不明）</span>` : '') +
        (lv >= 2 ? `<span>${closeVis ? '確認隻数' : '推定隻数'}: <b>${closeVis ? '' : '約'}${disp.intel?.estimatedCount || '?'}隻${closeVis ? '' : '?'}</b>（${disp.intel?.estimatedRoles || ''}）${disp.intel?.misidentifiedNote ? ` ※${disp.intel.misidentifiedNote}` : ''}</span>` +
          `<span>針路: ${disp.intel?.headingText || '不明'}／速力: ${disp.intel?.estSpeedBand || '不明'}${closeVis ? '' : '（推定）'}</span>` : '') +
        (lv >= 3 && closeVis ? `<div class="ship-list-box"><div class="ship-chip-wrap" id="fleet-ship-chips"></div></div>` : '');
      if (lv >= 3 && closeVis) renderShipChips($('fleet-ship-chips'), f, false);
      return updateUI();
    }

    const isOwn = f.owner === ps, isSilent = f.radioSilence !== false, readyMap = isOwn && airApi ? airApi.getReadyAirMap('fleet', f, false) : {};
    if (!isOwn) {
      // 同盟艦隊は概況のみ（編成・燃料・艦名一覧・航路予定は出さない。
      // 戦略画面と同基準。監査2027-01-01）
      const aliveN = (f.ships || []).filter((sh) => !sh.sunk).length;
      const scale = api.overviewCountText
        ? api.overviewCountText(aliveN, { key: f.id, observer: ps,
            turn: battleState.currentTurn || 1, kind: 'allyTacFleetShips' }, '隻')
        : '数隻';
      meta.innerHTML = `<span style="width:100%;">同盟艦隊（概況）</span>`
        + `<span>規模: <b>${scale}規模</b>（概況）</span>`
        + `<span>${f.dockedBaseId ? '入港中（概況）' : '航行中（概況）'}</span>`
        + '<span style="color:#9bc5e8;">艦名一覧・燃料・弾薬・積載・航路予定は表示しません。運用は同盟国が担当します。</span>';
      return updateUI();
    }
    const canAttack = Boolean(airApi?.hasStrikeAircraft?.(readyMap) || airApi?.hasFighterAircraft?.(readyMap));
    const nearPorts = isOwn ? (api.findNearbyFriendlyBases?.(f, 15, battleState.bases) || []) : [];
    const nearEnemyBs = isOwn && !isSub ? (api.findNearbyEnemyBases?.(f, 15, battleState.bases, ps) || []) : [];
    // 揚陸は港Lv0の自軍canLand拠点（タサファロンガ）でも可。泊地補給
    // （港Lv1以上）とは判定を分ける（2026-12-28再点検・重大2）。
    const nearUnloads = isOwn && api.findNearbyFriendlyUnloadBases ? api.findNearbyFriendlyUnloadBases(f, 15, battleState.bases) : nearPorts;
    const returning = isOwn && Boolean(f.withdrawDest);
    const portOpDone = f.portOpDoneTurn === battleState.currentTurn;
    const portOpDis = returning || portOpDone ? ' disabled' : '';
    const portOpSuffix = returning ? '（帰投中不可）' : portOpDone ? '（今ターンは実施済み）' : '';
    const nearLandBs = isOwn && !isSub ? (api.findNearbyLandingTargets?.(f, 15, battleState.bases, ps) || []) : [], nearLandB = nearLandBs[0] || null, inWz = isOwn && !f.withdrawDest ? api.findWithdrawalZoneForFleet?.(f, battleState.withdrawalZones) : null;
    const mergeCands = isOwn && !f.withdrawDest && api.findNearbyMergeableFleets ? api.findNearbyMergeableFleets(f, battleState.fleets, 15) : [];
    // 洋上ランデブー給油（戦術画面。2026-12-23判断待ち推し案）: 戦略画面と
    // 同じ findNearbyOilerFleets / refuelFleetAtSea を使う。荒天中止・
    // ターン内累計上限も共通コア側で効く
    const nearbyOilers = isOwn && !f.withdrawDest && api.findNearbyOilerFleets ? api.findNearbyOilerFleets(f, battleState.fleets, 45) : [];
    // 混成合流の警告（戦略画面と揃える。2026-12-23判断待ち）: 河川艦艇と
    // 海洋艦が混成になると沿岸上限が艦隊全体に効くことを合流前に示す
    const mixedMergeCoastalMax = (other) => {
      const ships = [...(f.ships || []).filter((sh) => !sh.sunk),
        ...(other.ships || []).filter((sh) => !sh.sunk)];
      const riverine = ships.filter((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
      if (!riverine.length || riverine.length === ships.length) return null;
      return Math.min(...riverine.map((sh) => window.SolomonLogistics.shipCoastalMaxNm(shipApi.SHIP_CLASSES[sh.classKey])));
    };

    // 全物資判定（旧5物資のみだと重油・軽油・航燃・機材のみでボタンが
    // 出なかった。2026-12-28再点検・中7）。輸送機材も揚陸対象に含める。
    const hasCargo = f.cargoLoad ? Object.values(f.cargoLoad).some((v) => (v || 0) > 0) : false;
    const hasEquipment = ['aircraft', 'weapons'].some((k) => Object.values(f.equipmentCargo?.[k] || {}).some((v) => (v || 0) > 0));
    const hasTroops = Array.isArray(f.troopLoad) && f.troopLoad.some((u) => (u.manpower || 0) > 0);
    const hasAnyLoad = hasCargo || hasEquipment || hasTroops;
    const landingB = nearLandB?.base;
    const landingCands = nearLandBs.map((x) => ({ ...x, beachhead: (x.base.groundUnits || []).some((u) => u.owner === f.owner && !u.marching && u.initialGarrison === false && (u.manpower || 0) > 0) }));
    // 橋頭堡は候補ごとに判定する（landingCands）。
    // 条件未達の敵河川港が近い場合は不可理由を表示する（戦略画面と揃える）
    const blockedRiverB = isOwn && !isSub && (hasTroops || hasCargo) && !landingB?.riverPort
      ? (battleState.bases || [])
        .filter((b) => b.riverPort && b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner)
          && api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 15
          && !api.riverLandingCheck?.(battleState, f, b)?.ok)
        .sort((a, b) => api.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon)
          - api.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon))[0] || null
      : null;

    const oilerInfoTac = api.getFleetAvailableOilerFuel ? api.getFleetAvailableOilerFuel(f) : { cargoTotal: 0, hasOiler: false };
    const cargoFuelHtml = (oilerInfoTac.cargoTotal > 0 || oilerInfoTac.hasOiler)
      ? `<span style="color:#5eead4;">積載燃料: <b>${Math.round(oilerInfoTac.cargoTotal)}</b>${oilerInfoTac.hasOiler ? '（随伴油槽船あり・移動で自動使用）' : '（移動で自動使用）'}</span>` : '';
    meta.innerHTML = `<span>編成: <b>${sum ? `${sum.count}/${sum.maxShips}隻` : '-'}</b></span><span>速力: <b>${spec.speedKt}kt</b></span><span>燃料: <b>${Math.round(f.fuel)}/${f.maxFuel}</b></span>` + cargoFuelHtml +
      (returning ? `<div class="ship-list-box" style="border-color:#fca5a5;"><span style="color:#fca5a5;">帰投指令中（${escHtml(f.withdrawDest)}）: 進路・速度・陣形・無線・合流・給油・分離・艦砲射撃・上陸・泊地補給・揚陸・航空発進・常設命令はできません。</span></div>` : '') +
      (portOpDone && !returning ? `<div style="color:#fde68a;font-size:10px;">今ターンは泊地・砲撃作戦を実施済みです（泊地補給・揚陸・艦砲射撃・上陸は次ターン再実行可）。</div>` : '') +
      (inWz ? `<div class="ship-list-box" style="border-color:#ffd166;"><div class="route-chip-list"><button type="button" class="route-chip withdraw-op" id="btn-manual-withdraw">戦域離脱（${escHtml(inWz.zone.short)}）</button></div></div>` : '') +
      ((nearPorts.length || (nearUnloads.length && hasAnyLoad)) ? `<div class="route-chip-list">${nearPorts.map((x, i) => `<button type="button" class="route-chip port-op" ${i === 0 ? 'id="btn-port-resupply" ' : ''}data-port-resupply="${escHtml(x.base.id)}"${portOpDis}>${escHtml(x.base.short)}で泊地補給${portOpSuffix}</button>`).join('')}${hasAnyLoad ? nearUnloads.map((x, i) => `<button type="button" class="route-chip port-op" ${i === 0 ? 'id="btn-unload-cargo" ' : ''}data-unload-cargo="${escHtml(x.base.id)}"${portOpDis}>${escHtml(x.base.short)}へ揚陸${portOpSuffix}</button>`).join('') : ''}</div>` : '') +
      (nearbyOilers.length ? `<div class="route-chip-list">${nearbyOilers.map((o) => `<button type="button" class="route-chip port-op" data-rendezvous-refuel="${escHtml(o.fleet.id)}">洋上給油受領: ${escHtml(o.fleet.short)}（供給余力 ${o.avail.total} / ${Math.round(o.nm)}nm・1時間で最大燃料の25%まで）</button>`).join('')}</div>` : '') +
      (isOwn && (sum?.count >= 2 || mergeCands.length) ? `<div class="route-chip-list">${sum.count >= 2 ? `<button type="button" class="route-chip" id="btn-split-fleet"${returning ? ' disabled' : ''}>艦隊分離${returning ? '（帰投中不可）' : ''}</button>` : ''}${mergeCands.map((mc) => { const cm = mixedMergeCoastalMax(mc.fleet); return `<button type="button" class="route-chip port-op" data-merge-id="${escHtml(mc.fleet.id)}">合流:${escHtml(mc.fleet.short)}${cm !== null ? ` ⚠河川艦艇混成（沿岸${cm}nm制限）` : ''}</button>`; }).join('')}</div>${mergeCands.some((mc) => mixedMergeCoastalMax(mc.fleet) !== null) ? '<div style="color:#fde68a;font-size:10px;">⚠ 河川艦艇と海洋艦が混成になると、河川艦艇の沿岸上限を超える外洋航行は艦隊全体でできなくなります（分離すれば戻ります）。</div>' : ''}` : '') +
      (nearEnemyBs.length ? `<div class="route-chip-list">${nearEnemyBs.map((x, i) => `<button type="button" class="route-chip bombard-op" ${i === 0 ? 'id="btn-bombard-base" ' : ''}data-bombard-base="${escHtml(x.base.id)}"${portOpDis}>${escHtml(x.base.short)}へ艦砲射撃${x.base.riverPort ? '（河川港）' : ''}${portOpSuffix}</button>`).join('')}</div>` : '') +
      (landingCands.some((x) => hasTroops || (x.beachhead && hasCargo)) ? `<div class="route-chip-list">${landingCands.filter((x) => hasTroops || (x.beachhead && hasCargo)).map((x, i) => `<button type="button" class="route-chip amphib-op" ${i === 0 ? 'id="btn-amphib-landing" ' : ''}data-amphib-landing="${escHtml(x.base.id)}"${portOpDis}>${escHtml(x.base.short)}へ${x.base.owner === 'NEUTRAL' ? '無血上陸' : !hasTroops ? '橋頭堡補給揚陸' : x.base.riverPort ? '河川揚陸（受入量は小さい）' : '強襲上陸'}${portOpSuffix}</button>`).join('')}</div>` : '') +
      (blockedRiverB ? `<div style="color:#fca5a5;font-size:10px;">[河川揚陸不可] ${api.riverLandingCheck(battleState, f, blockedRiverB).reason}</div>` : '') +
      (isOwn && !f.withdrawDest ? `<div class="route-chip-list"><button type="button" class="route-chip ${spec.mode === 'eco' ? 'active' : ''}" id="spd-eco">経済(${spec.ecoKt}kt)</button><button type="button" class="route-chip ${spec.mode === 'cruise' ? 'active' : ''}" id="spd-cruise">通常(${spec.cruiseKt}kt)</button><button type="button" class="route-chip ${spec.mode === 'max' ? 'active' : ''}" id="spd-max">最大(${spec.maxKt}kt)</button><button type="button" class="route-chip ${isSilent ? 'radio-silent' : 'radio-open'}" id="btn-radio-toggle">${isSilent ? '無線封止中（緊急発進のみ可）／解除する' : '無線封止解除中／封止する'}</button></div>` : '') +
      (isOwn && !f.withdrawDest ? (() => { const forms = shipApi.FLEET_FORMATIONS || {}; const cur = shipApi.getFormationSpec ? shipApi.getFormationSpec(f.formation, fState?.doctrine) : forms.double_column; return `<div style="width:100%;"><span>艦隊陣形: <b>${escHtml(cur?.name || '複縦陣')}</b> <span style="color:#9bc5e8;">${escHtml(cur?.desc || '')}</span></span><div class="route-chip-list">${Object.values(forms).map((fm) => `<button type="button" class="route-chip form-chip ${cur?.key === fm.key ? 'active' : ''}" data-fleet-formation="${fm.key}" title="${escHtml(fm.desc)}">${escHtml(fm.name)}</button>`).join('')}</div></div>`; })() : '') +
      (isOwn && isSub ? `<div class="route-chip-list">${[['surface', '水上'], ['periscope', '潜望鏡'], ['deep', '深々度']].map(([dk, dl]) => `<button type="button" class="route-chip form-chip ${f.subDepth === dk ? 'active' : ''}" data-sub-depth="${dk}">${dl}</button>`).join('')}</div>` : '') +
      (isOwn ? buildOrdnanceBoxHtml('fleet', f, canAttack, { returning }) : '') +
      `<div class="ship-list-box"><b>所属艦</b><div class="ship-chip-wrap" id="fleet-ship-chips"></div></div>` +
      (f.waypoints.length ? `<span class="ok-text">針路: ${st.nm}nm / ${st.hours}h / 燃料-${st.fuelCost}</span>` : '<span>予定進路: 未設定</span>');

    const handleFleetLossCheck = (lostMsg, emptyLabel) => {
      window.SolomonTacticalTransition?.recordSunkShips?.(battleState, f);
      f.ships = (f.ships || []).filter((sh) => !sh.sunk);
      if (f.ships.length) { selectFleet(f); return; }
      battleState.fleets = battleState.fleets.filter((fl) => fl.id !== f.id);
      addLog(lostMsg);
      clearSelectionDetail(emptyLabel, lostMsg);
    };

    if (inWz && $('btn-manual-withdraw')) $('btn-manual-withdraw').onclick = () => { if (isBattleOver()) return; const r = api.withdrawFleetFromTheater(f, battleState, inWz.zone, '手動離脱'); if (!r.ok) return addLog(`【警告】${r.reason}`); addLog(`【戦域離脱】${f.name}が${r.destLabel}へ離脱。`); clearSelectionDetail('戦域離脱', `${f.name}は${r.destLabel}へ離脱しました。部隊・拠点を選択してください。`); };
    if ($('btn-split-fleet')) $('btn-split-fleet').onclick = () => { if (!isBattleOver() && !f.withdrawDest) ui.openFleetSplitModal(f, battleState, addLog, selectFleet); };
    bindAll(meta, 'data-merge-id', async (id) => {
      if (isBattleOver()) return;
      const donor = battleState.fleets.find((fl) => fl.id === id);
      const coastalMax = donor ? mixedMergeCoastalMax(donor) : null;
      if (coastalMax !== null && window.confirmDialog
        && !await window.confirmDialog(`河川艦艇と海洋艦の混成艦隊になります。河川艦艇の沿岸上限（最小${coastalMax}nm）を超える外洋航行は艦隊全体でできなくなります。合流しますか？（艦隊分離でいつでも戻せます）`)) return;
      const r = shipApi.mergeFleets(f, donor, battleState);
      if (r.ok) { addLog(`【艦隊統合】${r.donorName}が合流。`); selectFleet(f); }
      else if (r.reason) addLog(`【警告】${r.reason}`);
    });
    bindAll(meta, 'data-rendezvous-refuel', (id) => {
      if (isBattleOver()) return;
      const oiler = battleState.fleets.find((fl) => fl.id === id);
      if (!oiler) return;
      const r = api.refuelFleetAtSea(oiler, f, {
        maxTransfer: Math.ceil((f.maxFuel || 1000) * 0.25),
        budgetKey: `tac-${battleState.currentTurn || 1}`
      });
      if (!r.ok) return addLog(`【警告】洋上給油不可: ${r.reason}`);
      addLog(r.summary);
      selectFleet(f);
    });
    bindAll(meta, 'data-port-resupply', (id) => {
      if (isBattleOver() || returning || portOpDone) return;
      const target = nearPorts.find((x) => x.base.id === id)?.base; if (!target) return;
      const r = api.resupplyFleetAtBase(f, target, battleState.currentTurn); if (!r.ok) return addLog(`【警告】${r.reason}`); selectFleet(f); addLog(`【泊地補給】${f.short}補給完了。`);
    });
    bindAll(meta, 'data-unload-cargo', (id) => {
      if (isBattleOver() || returning || portOpDone) return;
      const target = nearUnloads.find((x) => x.base.id === id)?.base; if (!target) return;
      const r = api.unloadFleetCargoToBase(f, target, battleState.currentTurn, battleState); if (!r.ok) return addLog(`【警告】${r.reason}`); selectFleet(f); addLog(`【揚陸完了】${r.summaryText}`);
    });
    bindAll(meta, 'data-bombard-base', (id) => {
      if (isBattleOver() || returning || portOpDone) return;
      const target = nearEnemyBs.find((x) => x.base.id === id)?.base; if (!target) return;
      const r = shipApi.bombardBase(f, target, api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState).phase, battleState.currentTurn, battleState.factions, 'airfield', battleState.intelCatalog, battleState);
      if (!r.ok) return addLog(`【警告】${r.reason}`);
      r.logs.forEach(addLog);
      handleFleetLossCheck(`【艦隊全滅】${f.name}は反撃により全滅しました。`, '艦隊全滅');
    });
    bindAll(meta, 'data-amphib-landing', async (id) => {
      if (isBattleOver() || returning || portOpDone) return;
      const landingB = landingCands.find((x) => x.base.id === id)?.base; if (!landingB) return;
      // 実行前確認（2026-12-25）: 戦略画面と揃え、誤タップ防止と揚陸見込み
      // 要約を出す。中立侵犯の警告も同じ確認へ統合する。
      const lift = shipApi.computeLandingLift?.(f, landingB, battleState.factions, battleState.currentTurn);
      const troopsAboard = (f.troopLoad || []).filter((u) => (u.manpower || 0) > 0);
      const troopsMen = troopsAboard.reduce((a, u) => a + (u.manpower || 0), 0);
      const liftMen = lift ? Math.min(troopsMen, lift.maxLiftMen || 0) : 0;
      const warnings = [];
      if (landingB.id === 'dili' && landingB.owner === 'NEUTRAL'
        && !battleState.historical?.flags?.diliAlliedOccupation
        && !battleState.historical?.flags?.diliNeutralViolation
        && !['UK', 'AU', 'NL'].every((x) => window.SolomonHistorical?.isWarPair
          ? window.SolomonHistorical.isWarPair('JP', x, battleState)
          : api.areFactionsAtWar?.('JP', x, battleState.eraYear || 1935, battleState.eraMonth || 1))) {
        warnings.push('ディリはポルトガル領ティモールの中立拠点です。英豪蘭の全てと交戦する前に占領すると中立侵犯となり、英米豪蘭との関係が悪化して禁輸が強まります。');
      }
      const confirmMsg = [
        `${landingB.short}へ${landingB.owner === 'NEUTRAL' ? '無血上陸' : !hasTroops ? '橋頭堡補給揚陸' : landingB.riverPort ? '河川揚陸' : '強襲上陸'}を実行しますか？`,
        `積載部隊: ${troopsAboard.length ? troopsAboard.map((u) => `${u.name}（${u.manpower}名）`).join('・') : 'なし'}`,
        `揚陸見込み: ${liftMen > 0 ? `約${Math.max(100, Math.round(liftMen / 100) * 100)}名` : 'なし（物資のみ）'}（受入上限・準備度${lift?.prepPoints ?? 0}/5・天候で変動）`,
        ...warnings
      ].join('\n');
      if (window.confirmDialog && !await window.confirmDialog(confirmMsg)) return;
      const r = shipApi.executeAmphibiousLanding(f, landingB, api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState).phase, battleState.currentTurn, battleState.factions, battleState.intelCatalog, battleState);
      if (!r.ok) return addLog(`【警告】${r.reason}`);
      r.logs.forEach(addLog);
      handleFleetLossCheck(`【部隊全滅】${f.name}は水際迎撃により全滅しました。`, '船団全滅');
    });
    if (isOwn) {
      bindOrdnanceBoxEvents('fleet', f, () => selectFleet(f));
      bindAll(meta, 'data-sub-depth', (dk) => { if (isBattleOver()) return; const r = shipApi.setSubmarineDepth(f, dk); if (r.ok) selectFleet(f); });
      bindAll(meta, 'data-fleet-formation', (fk) => { if (isBattleOver() || f.withdrawDest || !shipApi.FLEET_FORMATIONS?.[fk]) return; f.formation = fk; addLog(`${f.short}: 陣形を「${shipApi.FLEET_FORMATIONS[fk].name}」に変更しました。`); selectFleet(f); });
      if (!f.withdrawDest) {
        ['eco', 'cruise', 'max'].forEach((m) => { if ($(`spd-${m}`)) $(`spd-${m}`).onclick = () => { if (isBattleOver()) return; f.speedMode = m; selectFleet(f); }; });
        if ($('btn-radio-toggle')) $('btn-radio-toggle').onclick = () => { if (isBattleOver()) return; f.radioSilence = !isSilent; selectFleet(f); };
      }
    }
    // 同盟艦も詳細は開ける（ダメコン操作はモーダル側で自軍艦のみに限定）。
    // 敵艦は上の !isFr 経路で span 表示のまま開けない。
    renderShipChips($('fleet-ship-chips'), f, isFr);
    lockDetailActionsIfOver(meta);
    updateUI();
  }

  const zoomAt = cui.attachPanZoom(canvas, map, {
    minS: 0.42, maxS: 12.0, wheelStep: 1.18,
    getSize: () => ({ w: viewW, h: viewH }),
    onUpdate: updateUI,
    onMoveUpdate: () => drawTacticalMapOnly(),
    onTap: async (sx, sy) => {
      const ps = getPlayerSide(), maxTurn = battleState.maxTurn;
      if (activeMode === 'air_recon' && battleState.currentTurn < maxTurn && airApi) {
        const src = getControllableAirSource(); if (!src) return setMode('inspect');
        const g = map.pixelToGeo(sx, sy, viewW, viewH), cap = airApi.getReconCapability(src.type, src.unit, reconParams.lineCount, battleState.factions);
        reconParams.bearingDeg = Math.round(api.calcBearingDeg(src.unit.lat, src.unit.lon, g.lat, g.lon));
        reconParams.rangeNm = Math.max(60, Math.min(cap.maxRangeNm, Math.round(api.calcNauticalMiles(src.unit.lat, src.unit.lon, g.lat, g.lon))));
        renderAirActionConfigPanel(); updateUI(); return;
      }
      if (activeMode === 'air_strike' && battleState.currentTurn < maxTurn && airApi) {
        const src = getControllableAirSource(); if (!src) return setMode('inspect');
        const enemyFleets = battleState.fleets.filter((f) => api.isEnemyFaction ? api.isEnemyFaction(f.owner, ps) : f.owner !== ps);
        const enemyBases = battleState.bases.filter((b) => api.isEnemyFaction ? api.isEnemyFaction(b.owner, ps) : (b.owner !== ps && b.owner !== 'NEUTRAL'));
        const hitF = map.findHitUnit(sx, sy, viewW, viewH, [], enemyFleets, ps, true), hitB = !hitF ? map.findHitUnit(sx, sy, viewW, viewH, enemyBases, [], ps, false) : null;
        const g = map.pixelToGeo(sx, sy, viewW, viewH);
        let tLat = Number(g.lat.toFixed(3)), tLon = Number(g.lon.toFixed(3)), tfId = null, tbId = null, tShort = '';
        if (hitF) {
          const dispIntel = map.getFleetDisplayInfo(hitF.item, ps), lv = dispIntel?.detailLevel || 1;
          tLat = hitF.displayLat; tLon = hitF.displayLon;
          tfId = hitF.displayMode === 'visible' ? hitF.item.id : null;
          tShort = lv >= 3 ? hitF.item.short : lv === 2 ? '敵艦隊' : '敵艦影';
        } else if (hitB) {
          tLat = hitB.item.lat; tLon = hitB.item.lon; tbId = hitB.item.id; tShort = hitB.item.short;
        }
        if (window.__strikeConfirming) return;
        const distNm = Math.round(api.calcNauticalMiles(src.unit.lat, src.unit.lon, tLat, tLon));
        window.__strikeConfirming = true;
        let okLaunch = false;
        try { okLaunch = !window.confirmDialog || await window.confirmDialog(`${src.unit.short}から${tShort || '指定海域'}へ攻撃隊を発進しますか？（距離約${distNm}nm）\nキャンセルすると攻撃モードのまま目標を選び直せます。`); }
        finally { window.__strikeConfirming = false; }
        if (!okLaunch || activeMode !== 'air_strike') return;
        const res = airApi.launchAirMission(src.type, src.unit, 'strike', tLat, tLon, tfId, api.getTurnInfo(battleState.currentTurn, maxTurn, battleState).phase, null, { ...strikeOrdnance, nowHour: battleState.currentTurn, airborneEscortCount: airApi.countAirborneEscort?.(battleState.airFlights, src.type, src.unit.id) || 0 }, battleState.factions, tShort, tbId);
        if (!res.ok) return addLog(`【警告】発進不可: ${res.reason}`);
        battleState.airFlights.push(res.flight); addLog(`【攻撃隊発進】${src.unit.short}より発進（${res.summary}）。`);
        setMode('inspect'); refreshUnitPanel(src.type, src.unit); return;
      }
      const ctrlF = getControllableFleet();
      if (activeMode === 'waypoint' && ctrlF && battleState.currentTurn < maxTurn) {
        const g = map.pixelToGeo(sx, sy, viewW, viewH), startPt = ctrlF.waypoints.length ? ctrlF.waypoints[ctrlF.waypoints.length - 1] : [ctrlF.lat, ctrlF.lon];
        const res = map.buildAvoidanceWaypoints(startPt, [Number(g.lat.toFixed(3)), Number(g.lon.toFixed(3))], battleState.bases);
        if (res.blockedByLand) return addLog(`【警告】陸地の上には進路を指定できません。`);
        if (res.hasCollision) return addLog(`【警告】陸地回避後も${res.collisionIsland || '陸地'}に接触する進路のため、指定を受け付けませんでした。途中の海面を指定して段階的に進路を引いてください。`);
        ctrlF.waypoints.push(...res.waypoints); updateCollision(ctrlF); selectFleet(ctrlF); return;
      }
      const hit = map.findHitUnit(sx, sy, viewW, viewH, battleState.bases, battleState.fleets, ps, true);
      if (hit) hit.type === 'fleet' ? selectFleet(hit.item) : selectBase(hit.item);
    }
  });

  $('zoom-in').onclick = () => zoomAt(1.3);
  $('zoom-out').onclick = () => zoomAt(0.77);
  $('zoom-reset').onclick = () => { map.resetView(); updateUI(); };
  bindAll(document, 'data-mode', (m) => { setMode(m); updateUI(); });
  $('btn-undo-route').onclick = () => { if (isBattleOver()) return; const f = getControllableFleet(); if (f?.waypoints.length) { f.waypoints.pop(); updateCollision(f); selectFleet(f); } };
  $('btn-clear-route').onclick = () => { if (isBattleOver()) return; const f = getControllableFleet(); if (f) { f.waypoints = []; updateCollision(f); selectFleet(f); } };

  function runReconCheck(phase, turn) {
    const ps = getPlayerSide(), lines = [];
    api.evaluateReconVisibility(battleState.fleets, battleState.bases, phase, turn, battleState.airFlights, battleState.intelCatalog, battleState.factions, { eraYear: battleState.eraYear }).forEach((ev) => {
      if (ev.observer !== ps) return;
      const lbl = ev.detailLevel >= 3 ? ev.targetFleet.name : ev.detailLevel === 2 ? '敵艦隊' : '正体不明の敵反応';
      // 発見距離は正確値で出さず決定的誤差込みの概数にする（監査2027-01-01）
      if (ev.type === 'discovered') lines.push(`【索敵発見】${ev.spotterName}が「${lbl}」を探知（${api.approxDistanceText ? api.approxDistanceText(ev.distanceNm, { observer: ps, key: ev.targetFleet?.id || 'fleet', turn, kind: 'reconDist' }) : '概数距離'}）！`);
      else if (ev.type === 'lost') lines.push(`【接触喪失】「${lbl}」を見失いました。`);
    });
    api.evaluateSigintInterceptions?.(battleState.fleets, battleState.bases, ps, battleState.factions, { eraYear: battleState.eraYear, turn }).forEach((m) => lines.push(m));
    addSectionLogs('索敵・電探・通信情報', lines);
  }

  $('next-turn-btn').onclick = () => {
    if (finishInProgress || battleClosed) return; // 終了処理中の操作は保存されないため受け付けない
    if (document.querySelector('.modal-backdrop.open[data-focus-managed]')) return; // モーダル背後でターンを進めない
    if (battleState.currentTurn >= battleState.maxTurn) return;
    const ps = getPlayerSide();
    for (const f of battleState.fleets) if (f.owner === ps && !f.withdrawDest && f.waypoints.length && f.collisionIsland) { selectFleet(f); return addLog(`【警告】${f.short} の進路が${f.collisionIsland}に接触しています。`); }

    const nextTurn = battleState.currentTurn + 1, info = api.getTurnInfo(nextTurn, battleState.maxTurn, battleState);
    battleState.currentTurn = nextTurn; setMode('inspect'); startTurnBlock(nextTurn, info);
    syncWeatherToTurn(nextTurn);
    const aiRes = api.runEnemyAI?.(battleState, info);
    battleState.combatMarkers = [...(aiRes?.combatMarkers || [])];
    addSectionLogs('敵軍行動・上陸作戦', aiRes?.logs);

    battleState.fleets.forEach((f) => {
      if (!f.waypoints.length) return;
      const { speedKt, fuelPerHour } = api.getFleetMovementSpec(f, getFactionOf(f.owner));
      if (speedKt <= 0) return;
      // 天候第2段階: 荒天では航行が遅くなり燃料消費が増える（潜航中は影響なし）
      const wxNav = (f.type === 'SS' && f.subDepth !== 'surface') ? null : window.SolomonWeather?.getWeatherAt?.(f.lat, f.lon);
      const effSpeedKt = speedKt * Math.max(0.1, wxNav?.navMul ?? 1);
      const effFuelPerHour = fuelPerHour * Math.max(0.5, wxNav?.fuelMul ?? 1);
      // 燃料会計統一: 艦隊燃料＋積載燃料×移送倍率で航行し、消費は積載→艦隊燃料
      const usableFuel = api.fleetUsableFuel
        ? api.fleetUsableFuel(f, { transferMul: wxNav?.transferMul ?? 1 }).total
        : Math.max(0, f.fuel || 0);
      if (usableFuel <= 0) return;
      let rem = effSpeedKt * Math.min(1, usableFuel / Math.max(1, effFuelPerHour)), steamed = 0;
      while (rem > 0.01 && f.waypoints.length) {
        const wp = f.waypoints[0], dist = api.calcNauticalMiles(f.lat, f.lon, wp[0], wp[1]);
        if (dist <= rem) { f.lat = wp[0]; f.lon = wp[1]; f.waypoints.shift(); rem -= dist; steamed += dist; }
        else { const r = rem / dist; f.lat += (wp[0] - f.lat) * r; f.lon = window.SolomonConstants.interpLon(f.lon, wp[1], r); steamed += rem; rem = 0; }
      }
      if (steamed > 0) {
        const spend = Number(((steamed / Math.max(1, effSpeedKt)) * effFuelPerHour).toFixed(1));
        if (api.consumeFleetUsableFuel) api.consumeFleetUsableFuel(f, spend, { transferMul: wxNav?.transferMul ?? 1 });
        else f.fuel = Math.max(0, Number((f.fuel - spend).toFixed(1)));
      }
      updateCollision(f);
    });

    addSectionLogs('艦隊行動・補給・整備', [
      ...(api.processHourlyWeatherHazard?.(battleState, ps) || []),
      ...(api.processSubmarineHourlyCycle?.(battleState.fleets, ps) || []),
      ...(api.processHourlyBaseRepairs?.(battleState.bases, ps, battleState.factions, { hourStamp: nextTurn, damageFloors: battleState.baseRepairFloors }) || []),
      ...(info.hour === 6 ? (api.processDailyBaseLogistics?.(battleState.bases, ps, battleState.fleets) || []) : []),
      ...(airApi?.advanceOrdnanceConversionTurn?.(battleState.fleets, battleState.bases, ps) || [])
    ]);

    // 航空常設命令（戦略側・委任側と同じ形。hourTurn は戦術時刻 1〜72）
    const soCtx = { hour: info.hour, phase: info.phase, hourTurn: nextTurn, playerSide: ps, year: battleState.eraYear, month: battleState.eraMonth, firstHour: nextTurn <= 2 };
    if (window.SolomonAirStandingOrders) addSectionLogs('航空常設命令', window.SolomonAirStandingOrders.processStandingOrdersHour(battleState, soCtx));

    if (airApi?.processAirFlightsTurn && (battleState.airFlights.length
      || (battleState.bases || []).some((b) => (b.pendingWatchReports || []).length))) {
      const beforeFlights = [...battleState.airFlights];
      const airRes = airApi.processAirFlightsTurn(battleState.airFlights, battleState.fleets, battleState.bases, info.phase, ps, battleState.factions, battleState.intelCatalog, nextTurn, battleState.eraYear, window.SolomonConstants.strategicTurnFromHourBase(battleState.timeBaseHour, nextTurn));
      battleState.airFlights = airRes.flights; battleState.combatMarkers.push(...(airRes.combatMarkers || []));
      addSectionLogs('航空作戦・空襲・哨戒', airRes.logs);
      if (window.SolomonAirStandingOrders) addSectionLogs('航空常設命令', window.SolomonAirStandingOrders.reconcileStandingFlights(battleState, beforeFlights, soCtx));
    }

    const surfRes = api.evaluateSurfaceEngagements?.(battleState.fleets, info.phase, nextTurn, ps, battleState.factions, battleState.intelCatalog, battleState.eraYear, battleState.eraMonth);
    if (surfRes) { battleState.combatMarkers.push(...(surfRes.combatMarkers || [])); addSectionLogs('水上砲雷撃・潜水艦・対潜戦', Array.isArray(surfRes) ? surfRes : surfRes.logs); }

    const groundRes = api.processHourlyGroundOperations?.(battleState, info);
    if (groundRes) { battleState.combatMarkers.push(...(groundRes.combatMarkers || [])); addSectionLogs('陸上作戦・陸路進撃・地上戦', groundRes.logs); }

    if (shipApi?.processShipTurnDamage) {
      const dmgLines = [];
      battleState.fleets.forEach((f) => {
        (f.ships || []).forEach((sh) => { if (!sh.sunk) { const l = shipApi.processShipTurnDamage(sh); if (isFriendlyOwner(f.owner, ps)) dmgLines.push(...l); } });
        window.SolomonTacticalTransition?.recordSunkShips?.(battleState, f);
        f.ships = (f.ships || []).filter((sh) => !sh.sunk);
      });
      battleState.fleets = battleState.fleets.filter((f) => f.ships.length > 0);
      addSectionLogs('応急工作・損害経過', dmgLines);
    }

    if (!isStrategicCampaignBattle) {
      api.spawnReinforcementFleets?.(battleState.currentTurn, battleState.fleets, battleState.eraYear, battleState.factions).forEach((rf) => battleState.fleets.push(rf));
    } else if (window.SolomonTacticalTransition?.spawnDueReinforcements) {
      addSectionLogs('増援合流', window.SolomonTacticalTransition.spawnDueReinforcements(battleState));
    }
    addSectionLogs('秘密拠点探知', api.evaluateHiddenBaseDiscovery?.(battleState.fleets, battleState.airFlights, battleState.bases, ps, info.phase, { eraYear: battleState.eraYear, turn: battleState.currentTurn, sigintBonus: battleState.factions?.[ps]?.techBonuses?.sigintBonus || 0 }));
    runReconCheck(info.phase, battleState.currentTurn);

    if (battleState.currentTurn >= battleState.maxTurn) { addLog('【戦闘終了】作戦期間が終了しました。'); ui.openOutcomeModal(battleState, true, isStrategicCampaignBattle, finishTacticalAndReturnToStrategic); }
    if (selectedType === 'fleet' && getSelectedFleet()) selectFleet(getSelectedFleet());
    else if (selectedType === 'base' && getSelectedBase()) selectBase(getSelectedBase());
    else if (selectedType !== 'none') {
      // 選択艦隊が沈没・離脱・消滅した場合は詳細（旧ボタン配線）を消す
      clearSelectionDetail('選択なし', '選択していた部隊は戦域から消滅しました。部隊・拠点を選択してください。');
    } else updateUI();
    saveBattleProgress(); // ターン進行後の途中状態を即時保存
  };

  window.addEventListener('resize', resizeCanvas);
  startTurnBlock(battleState.currentTurn, api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState));
  // 途中保存から再開した場合は、保存済みの戦闘ログを表示へ戻す
  // （battleLog へ二重に積まないよう表示側へ直接入れる）
  const resumedMidBattle = (battleState.currentTurn || 1) > 1 || (battleState.battleLog || []).length > 0;
  if (resumedMidBattle && turnLogs[0]) {
    (battleState.battleLog || []).forEach((text) => {
      const { cat, cls } = classifyLogEntry(String(text));
      turnLogs[0].entries.push({ text: String(text), cat, cls });
    });
    renderBattleLogs();
  }
  addLog(resumedMidBattle
    ? '戦闘の続きから再開しました。'
    : (isStrategicCampaignBattle ? '戦略司令部より戦域作戦指揮を受領しました。' : 'ショートシナリオ（1942年8月24日・第二次ソロモン海戦）を開始しました。'),
  resumedMidBattle ? { persist: false } : null); // 再開のたびにログが積み上がらないように
  // 初期索敵は初回開始時だけ。再開時に再実行すると乱数列と接触状態が
  // 再読み込みのたびに進み、途中保存の意味が壊れる（2026-12-20監査）
  if (!resumedMidBattle) runReconCheck(api.getTurnInfo(battleState.currentTurn, battleState.maxTurn, battleState).phase, battleState.currentTurn);
  resizeCanvas();
  // 途中保存に選択部隊・操作モードがあれば復元する（対象が消えていれば
  // 従来の初期選択。モードは選択の後に戻し、可否は setMode/updateUI の
  // ガードで安全に inspect へ降格させる）
  const savedUi = battleState.tacticalUi;
  const savedFleet = savedUi?.selectedType === 'fleet'
    ? battleState.fleets.find((f) => f.id === savedUi.selectedId) : null;
  const savedBase = savedUi?.selectedType === 'base'
    ? api.getBaseById(savedUi.selectedId, battleState.bases) : null;
  const savedSelectionRestored = Boolean(savedFleet || savedBase || savedUi?.selectedType === 'none');
  if (savedFleet) selectFleet(savedFleet);
  else if (savedBase) selectBase(savedBase);
  else if (savedUi?.selectedType === 'none') clearSelectionDetail('選択なし', '部隊・拠点を選択してください。');
  else if (selectedType === 'fleet' && getSelectedFleet()) selectFleet(getSelectedFleet());
  else if (selectedType === 'base' && getSelectedBase()) selectBase(getSelectedBase());
  // 索敵諸元・兵装は選択復元の後に適用する（選択時に編隊区分が
  // standard へリセットされるため）。保存選択が消えていた場合は
  // 代替の初期選択へ適用しない（モードと同じ扱い）。
  if (savedSelectionRestored && savedUi?.reconParams) Object.assign(reconParams, savedUi.reconParams);
  if (savedSelectionRestored && savedUi?.strikeOrdnance) Object.assign(strikeOrdnance, savedUi.strikeOrdnance);
  // 保存選択が消えていた場合は代替の初期選択へモードを適用しない
  if (savedSelectionRestored && savedUi?.activeMode && savedUi.activeMode !== 'inspect') { setMode(savedUi.activeMode); updateUI(); }
  if (isBattleOver()) ui.openOutcomeModal(battleState, true, isStrategicCampaignBattle, finishTacticalAndReturnToStrategic);
  saveBattleProgress(); // 開始直後の状態（乱数内部状態込み）も保存しておく
})().catch((e) => {
  console.error('戦術画面の初期化に失敗', e);
  window.noticeDialog?.('戦術画面の読み込みに失敗しました。ページを再読み込みしてください。');
});
