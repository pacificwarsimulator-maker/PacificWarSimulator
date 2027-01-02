(function (global) {
  'use strict';
  // 真珠湾攻撃ショートシナリオの操作画面（2026-12-30 遊べる状態）。
  // スタート画面のシナリオ選択から開く全画面オーバーレイで、戦略画面の
  // 状態・セーブには触れない。戦闘解決は game/pearl-harbor-scenario.js、
  // 地理・描画は map/pearl-harbor-map.js が正本。
  const SAVE_KEY = 'pacificwar_pearl_harbor_save';
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const UNIT_STATUS = {
    reserve: '待機中', approaching: '進入中', attacking: '攻撃中',
    returning: '帰還中', returned: '帰還完了', lost: '全滅'
  };
  const MIDGET_STATUS = {
    infiltrating: '湾口接近中', approaching: '湾口接近中', inside: '湾内潜入中', escaping: '脱出中',
    sunk: '撃沈', stranded: '座礁・行動不能', escaped: '脱出完了'
  };
  const SHIP_STATUS = {
    moored: '係留中', drydock: '乾ドック内', sortieing: '出港中',
    sunk: '沈没', capsized: '転覆', disabled: '使用不能',
    grounded: '座礁', escaped: '離脱済み'
  };

  let root = null; // オーバーレイ要素
  let state = null;
  let selectedUnitId = null;
  let selectedTargetId = null;
  let view = null;
  let onCloseCallback = null;
  let notice = '';
  let saveFailed = false;
  let targetCandidates = [];
  // 地図クリックで確認中の目標（UI改善第2弾）。確認パネルの
  // 「この目標にする」を押すまで命令は変わらない（閲覧クリックで誤命令しない）。
  let inspectedTargetId = null;
  // 右パネルの折りたたみ状態（セーブには含めない画面側の状態）。
  // 既定値は局面で決め、本人が開閉したらその選択を優先する。
  let sectionOverrides = {};
  let activeWave = null; // 中隊一覧で表示中の波（nullは選択中中隊の波）
  let advanceConfirmPending = false;
  // 右パネル開閉（UI改善項目5）。開始時は開き、地図を広く見たいときに閉じる。
  // 画面側のみの状態でセーブ形式には含めない
  let panelOpen = true;
  // 独自イベントのバナー表示（画面側のみ。再開時は古いバナーを再表示しない）。
  // 同時に発火した分（KGMBとト連送等）も閉じるごとに順に出すキュー方式
  // （最新1件だけだとKGMBが一度も表示されない。監査2026-12-30）
  let dismissedEventEntries = new Set();
  let displayedEventEntry = null;
  // 局面遷移通知（UI改善項目10）。進行のたびに前後を比較して作り、
  // 次の進行までヘッダー通知へ残す。新着報告もその進行分だけ出す
  // （数ターン前の報告が「直近」として残り続けない形）。
  let transitionNotice = '';
  let newReportNotice = '';
  // 横スマホではヘッダー通知が約14〜22文字で省略されるため、通知を押すと
  // ヘッダー2行目へ全文を折り返して出す（titleのホバーはタッチで読めない。
  // 監査2026-12-31）。次の進行では畳んだ状態へ戻す
  let noticeExpanded = false;
  // wiki（遊び方）を開いた呼び出し元。閉じたらここへフォーカスを戻す（項目19）
  let wikiReturnFocus = null;
  // 真珠湾画面を開いた呼び出し元と、開いている間inertにした背後要素。
  // 背後の画面がTab対象のまま残らない形にする（監査2026-12-31 項目19）
  let screenReturnFocus = null;
  let screenInerted = [];
  let noticeLiveToggle = false;
  // 結果判定画面（ソロモン型モーダル、2027-01-02）。作戦終了への遷移と
  // 終了済みセーブの再開で自動表示し、右パネル判定区画から開き直せる。
  // 画面側のみの状態でセーブ形式には含めない
  let resultReturnFocus = null;
  let resultInerted = [];
  // 背景クリックは背景で押して背景で離した場合だけ閉じる（カード内の
  // テキスト選択ドラッグを背景で離しても閉じない。監査2027-01-02）
  let resultBackdropDown = false;
  let resultBackdropUp = false;

  const phs = () => global.SolomonPearlHarborScenario;
  const phm = () => global.SolomonPearlHarborMap;
  const SHIP_KIND = { battleship: '戦艦', heavy_cruiser: '重巡', light_cruiser: '軽巡',
    destroyer: '駆逐艦', repair_ship: '工作艦', target_ship: '標的艦',
    submarine: '潜水艦', minelayer: '敷設艦', minesweeper: '掃海艦', gunboat: '砲艦',
    auxiliary: '補助艦', destroyer_tender: '駆逐艦母艦', submarine_tender: '潜水母艦',
    seaplane_tender: '水上機母艦', oiler: '給油艦', hospital_ship: '病院船' };
  const shipKindLabel = (ship) => ship.kindLabel || SHIP_KIND[ship.kind] || ship.kind;
  // 魚雷可否の印は地図・セレクト・候補・確認パネルで統一する（項目17）。
  // 戦闘不能・離脱済み艦には出さない（候補だけ出し続けない。監査2026-12-31）
  const shipDeadForMark = (ship) => ['sunk', 'capsized', 'disabled', 'escaped']
    .includes(ship.status);
  const torpedoMark = (ship) => (ship.nonTarget || shipDeadForMark(ship) ? ''
    : ship.torpedoReachable ? '△魚雷可'
      : ship.berth === 'inner' ? '×魚雷不可（内側係留）'
        : ship.berth === 'drydock' ? '×魚雷不可（乾ドック内）'
          : ship.onMarineRailway ? '×魚雷不可（マリン鉄道上）' : '×魚雷不可');
  const $ = (id) => (root ? root.querySelector(`#${id}`) : null);

  // 航空機ビジュアル（A案）: 機首方向は進入・攻撃中は目標方向、帰還中は
  // 北方（母艦方向）。高度は役割の粗い段階で、影のずれにだけ使う
  function unitHeadingDeg(unit) {
    if (unit.status === 'returning') return 0;
    const target = [...state.ships, ...state.airfields, ...(state.facilities || [])]
      .find((t) => t.id === unit.targetId);
    if (!target) return 180;
    const dx = (target.lon - unit.lon) * Math.cos((unit.lat * Math.PI) / 180);
    const dy = target.lat - unit.lat;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return 180;
    return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  }
  function unitAltitude(unit) {
    const base = unit.role === 'torpedo' ? 0.08
      : unit.role === 'level' ? 0.9
      : unit.role === 'dive' ? (unit.status === 'attacking' ? 0.3 : 0.65)
      : 0.35;
    // 帰還中は上昇して帰る（雷撃隊が海面すれすれのまま帰らない。監査2026-12-31）
    return unit.status === 'returning' ? Math.max(base, 0.55) : base;
  }
  const WAVE_COLORS = { 1: '#ff8a7a', 2: '#ffd166', 3: '#c4b5fd' };

  // 数値の尺度・意味（UI改善項目15）。正確な損傷値を新たに出さず、
  // 段階語と上限・閾値との関係だけを添える。右パネル「米軍戦力の状態」も
  // 地図・セレクト・候補・確認パネルと同じ段階語と帯へ統一した
  // （右パネルexact表示と地図粗化の統一、2026-12-31）。
  const READINESS_MEANING = {
    peacetime: '対空砲はほぼ未配置で、08:00前は射撃しません',
    surprise: '対空砲はごく一部だけ配置につき始めています',
    manning: '砲員が配置につきつつあり、対空砲火は半分ほどです',
    partial: '対空砲火はかなり整い、戦闘機の迎撃も始まる頃です',
    full: '対空砲火は最大で、戦闘機の迎撃も本格化する頃です'
  };
  function readinessLabel(ready) {
    const meaning = READINESS_MEANING[ready?.id];
    return meaning ? `${ready.name}（${meaning}）` : (ready?.name || '');
  }
  // 艦の損傷段階。艦種ごとに沈没・使用不能になる水準が違うため、
  // その水準に対する割合で段階語にする（水準の数値そのものは出さない）
  function shipDamageStage(ship) {
    if (['sunk', 'capsized', 'disabled'].includes(ship.status)) {
      return SHIP_STATUS[ship.status];
    }
    const ratio = Number.isFinite(ship.sinkThreshold) && ship.sinkThreshold > 0
      ? (Number(ship.damage) || 0) / ship.sinkThreshold : 0;
    if (ratio <= 0) return '無傷';
    if (ratio < 0.25) return '小破';
    if (ratio < 0.55) return '中破';
    if (ratio < 0.85) return '大破';
    return '沈没・使用不能寸前';
  }
  // 火災・浸水は0〜100。火災50以上で毎ターン被害が進み、70・85で増える
  function fireStage(value) {
    const v = Number(value) || 0;
    if (v <= 0) return '';
    if (v < 20) return '小火災';
    if (v < 50) return '火災';
    if (v < 70) return '大火災';
    if (v < 85) return '全艦炎上に近い火災';
    return '全艦炎上';
  }
  function floodingStage(value) {
    const v = Number(value) || 0;
    if (v <= 0) return '';
    if (v < 20) return '軽い浸水';
    if (v < 55) return '浸水';
    return '転覆しやすい水準の浸水';
  }
  function facilityDamageStage(facility) {
    if (facility.status === 'disabled') return '使用不能';
    const ratio = Number.isFinite(facility.maxHp) && facility.maxHp > 0
      ? (Number(facility.damage) || 0) / facility.maxHp : 0;
    if (ratio <= 0) return '無傷';
    if (ratio < 0.25) return '軽い被害';
    if (ratio < 0.55) return '中程度の被害';
    if (ratio < 0.85) return '大きな被害';
    return '使用不能寸前';
  }
  // 滑走路損傷は0〜100。70以上で戦闘機の発進が止まる水準
  function runwayStage(value) {
    const v = Number(value) || 0;
    if (v <= 0) return '無傷';
    if (v < 30) return '軽い被害';
    if (v < 70) return '中程度の被害';
    if (v < 80) return '大きな被害（新たな戦闘機発進が止まる水準）';
    return '深刻な被害（新たな戦闘機発進が止まる水準）';
  }
  // 艦・飛行場の状態語はセレクト・候補・確認パネルで同じ関数を使う
  // （同じ艦が「損傷・大きな火災」と「中破・火災」に割れない。監査2026-12-31）
  function shipStateLabel(ship) {
    const stage = shipDamageStage(ship);
    const statusLabel = SHIP_STATUS[ship.status];
    const extra = [fireStage(ship.fire), floodingStage(ship.flooding)]
      .filter(Boolean).join('・');
    // 火災・浸水だけある艦（損傷値0）を「無傷」と言わない（監査2026-12-31）
    const base = ['sunk', 'capsized', 'disabled', 'escaped', 'grounded', 'sortieing']
      .includes(ship.status)
      ? statusLabel + (ship.damage > 0 && stage !== statusLabel ? `・${stage}` : '')
      : ship.damage > 0 ? stage : extra ? '被害' : '無傷';
    return extra ? `${base}・${extra}` : base;
  }
  // 飛行場の機数は正確な数を出さず粗い帯で示す（駐機・破壊・損傷機・発進で共通）。
  // 帯の境目は初期駐機10〜139機の範囲で、攻撃価値の大小が読める程度に留める
  function aircraftBand(value) {
    // 文字列数値・Infinityでも「なし」と誤読させない（監査2026-12-31）
    const parsed = Number(value);
    const v = Number.isNaN(parsed) ? 0 : parsed;
    if (v <= 0) return 'なし';
    if (v < 10) return 'わずか';
    if (v < 30) return '少なめ';
    if (v < 70) return '中程度';
    return '多数';
  }
  function airfieldStateLabel(field) {
    const cs = phm().coarseAirfieldState(field);
    const base = cs.burnedRatio > 0 || cs.damagedRatio > 0 || cs.craters > 0
      ? `被害（滑走路は${runwayStage(field.runwayDamage)}）` : '無傷';
    const parts = [base, `駐機 ${aircraftBand(field.parked)}`];
    // 駐機が尽きた飛行場へ「密集駐機」を残さない（監査2026-12-31）
    if (field.denseParking && field.parked > 0) parts.push('密集駐機');
    if (field.destroyed > 0) parts.push(`破壊 ${aircraftBand(field.destroyed)}`);
    if (field.damagedAircraft > 0) {
      parts.push(`損傷機 ${aircraftBand(field.damagedAircraft)}`);
    }
    if (field.scrambled > 0) parts.push(`発進 ${aircraftBand(field.scrambled)}`);
    return parts.join('・');
  }
  // 甲標的の発覚報告は内部値を出さず帯で示す（警報の閾値は伏せる）
  function midgetReportBand() {
    // alertTurnは成立予定ターンとして未来値も入るため、成立済みかは
    // エンジンの minutesSinceAlert で判定する（監査2026-12-31）
    const clockMatch = /^(\d+):(\d+)$/.exec(state.clock || '');
    const clockMinute = clockMatch
      ? Number(clockMatch[1]) * 60 + Number(clockMatch[2]) : null;
    // 甲標的序盤はalertTurnが航空フェーズ移行まで入らないため、
    // 伝達予定時刻を過ぎていれば成立として扱う
    if (phs().minutesSinceAlert(state) != null
      || (state.preAlertMinute != null && clockMinute != null
        && state.preAlertMinute <= clockMinute)) {
      return '一般警報が成立しています';
    }
    if (state.preAlertMinute != null || state.alertTurn != null) {
      return '一般警報が伝わり始めています';
    }
    const score = Number(state.reportScore) || 0;
    if (score <= 0) return '発覚報告はまだありません';
    if (score < 5) return '発覚報告はわずかです';
    if (score < 10) return '発覚報告が蓄積しつつあります';
    return '発覚報告がかなり蓄積しています（一般警報に近づいています）';
  }
  // 得点と判定閾値の関係（あと何点で次の判定か）
  function scoreThresholdText(j) {
    if (!j || !j.thresholds || !Number.isFinite(j.score)) return '';
    const { great, victory, draw } = j.thresholds;
    if (state.finished) {
      if (j.score === great) return `ちょうど大勝利の目安${great}点に達しました`;
      if (j.score > great) return `大勝利の目安${great}点を${j.score - great}点上回りました`;
      if (j.score >= victory) return `勝利の目安${victory}点以上で、大勝利の目安${great}点には${great - j.score}点届きませんでした`;
      if (j.score >= draw) return `引き分けの目安${draw}点以上で、勝利の目安${victory}点には${victory - j.score}点届きませんでした`;
      return `引き分けの目安${draw}点に${draw - j.score}点届きませんでした`;
    }
    if (j.score >= great) return `大勝利の目安${great}点以上です`;
    if (j.score >= victory) return `勝利の目安${victory}点以上。あと${great - j.score}点で大勝利です`;
    if (j.score >= draw) return `引き分けの目安${draw}点以上。あと${victory - j.score}点で勝利です`;
    return `引き分けの目安${draw}点まであと${draw - j.score}点です`;
  }
  const signedPoints = (value) => (!Number.isFinite(value) ? '0点'
    : value < 0 ? `−${Math.abs(value)}点（差し引き）` : `${value}点`);

  // 初期表示はフェーズ別（B案）: 甲標的序盤1.75倍・航空1.45倍。
  // 手動パン・ズームしたら初期表示扱いを外し、フェーズ移行で勝手に戻さない。
  function initialViewForPhase(phase) {
    const canvas = $('ph-canvas');
    const w = canvas?.clientWidth || 900;
    const h = canvas?.clientHeight || 640;
    return phm().initialView(w, h, phase);
  }
  function clearInitialView() {
    if (!view) return;
    const canvas = $('ph-canvas');
    view = phm().resolveView(view, canvas?.clientWidth || 900, canvas?.clientHeight || 640);
    delete view.initialPhase;
    delete view.centerLat;
    delete view.centerLon;
  }
  // 甲標的序盤→航空の移行時、初期表示のままなら航空フェーズの初期表示へ。
  function syncViewOnPhaseChange(prevPhase) {
    if (prevPhase === 'midget' && state && state.phase === 'air'
      && view && view.initialPhase === 'midget') {
      view = initialViewForPhase('air');
    }
  }

  function saveGame() {
    if (!state) return false;
    try {
      global.localStorage?.setItem(SAVE_KEY,
        JSON.stringify({ version: 2, savedAt: Date.now(), state }));
      saveFailed = false;
      return true;
    } catch (e) {
      saveFailed = true; // 通知バーで知らせる（メモリ上の進行は保持する）
      return false;
    }
  }
  let lastLoadUnreadable = false;
  function loadSaved() {
    lastLoadUnreadable = false;
    try {
      const raw = global.localStorage?.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 2) { lastLoadUnreadable = true; return null; } // 艦艇・目標追加で旧セーブは破棄
      const st = parsed.state;
      if (!st || !phs().validateState || !phs().validateState(st)) { lastLoadUnreadable = true; return null; }
      return st;
    } catch (e) { lastLoadUnreadable = true; return null; }
  }
  function clearSaved() {
    try { global.localStorage?.removeItem(SAVE_KEY); } catch (e) { /* noop */ }
  }

  function targetName(targetId) {
    const ship = state.ships.find((s) => s.id === targetId);
    if (ship) return ship.name;
    const field = state.airfields.find((a) => a.id === targetId);
    if (field) return field.name;
    const facility = (state.facilities || []).find((f) => f.id === targetId);
    return facility ? facility.name : targetId;
  }
  // ヘッダー1行化（UI改善項目5）のため局面表示は短縮形にする
  function phaseLabel() {
    if (!state) return '';
    if (state.finished) return '作戦終了（判定）';
    if (state.phase === 'midget') {
      return `甲標的 ${state.clock} 序盤${state.prologueTurn}/${phs().MIDGET_TURNS}ターン`;
    }
    // 第3波は第28ターン13:00に到達し、攻撃は13:05（第29ターン）から
    const wave3 = state.thirdWaveLaunched && state.turn > phs().WAVE3_ENTRY_TURN
      ? '第3波攻撃 '
      : state.thirdWaveLaunched && state.turn === phs().WAVE3_ENTRY_TURN
        ? '第3波到達 ' : '航空攻撃 ';
    return `${wave3}${state.clock} 第${state.turn}/${state.endTurn || phs().FULL_TURNS}ターン`;
  }

  // 計画変更期限の正本はエンジン（issueOrder）の期限ターン。
  // 表示は「第Nターン（開始時刻〜終了時刻）」で統一し、ターンの開始時刻だけを
  // 「まで」と読ませない（第3波は第27ターン09:55〜10:00が最後の変更機会）。
  const orderDeadlineTurn = (wave) => phs().ORDER_DEADLINE_TURNS[wave] || phs().FULL_TURNS;
  function deadlineRangeLabel(turn) {
    const start = phs().clockForTurn(turn);
    const end = turn >= phs().FULL_TURNS ? '10:00' : phs().clockForTurn(turn + 1);
    return `第${turn}ターン（${start}〜${end}）`;
  }
  function orderDeadlineLabel(wave) {
    return `${deadlineRangeLabel(orderDeadlineTurn(wave))}まで`;
  }
  // 命令を変更できない理由は場所ごとに言い換えず、ここで一本化する（項目18）。
  // 進入済みと期限切れを区別し、掃射中（1〜2回実施後）は変更できる例外も
  // エンジン（issueOrder）と同じ条件で判定する。変更できる場合は空文字。
  function orderBlockReason(unit) {
    if (!unit) return '中隊が選ばれていません。';
    if (state.finished) return '作戦が終了しているため、命令は変更できません。';
    if (unit.status === 'reserve') {
      const deadline = orderDeadlineTurn(unit.wave);
      if (state.phase === 'air' && state.turn > deadline) {
        return `第${unit.wave}波の計画変更期限（${deadlineRangeLabel(deadline)}）`
          + 'を過ぎているため、命令は変更できません。';
      }
      return '';
    }
    // 掃射例外はエンジン・isMidStrafeと同じ条件（弾薬未使用を含む）に寄せる
    if (isMidStrafe(unit)) return '';
    const statusLabel = UNIT_STATUS[unit.status] || unit.status;
    if (unit.status === 'attacking' && unit.role === 'fighter') {
      return (unit.strafePasses || 0) >= phs().STRAFE_MAX_PASSES
        ? `掃射を${phs().STRAFE_MAX_PASSES}回終えているため、命令は変更できません。`
        : `この中隊は${statusLabel}のため、命令は変更できません`
          + '（掃射を1回終えた後なら変更できます）。';
    }
    return `この中隊は${statusLabel}のため、命令は変更できません。`;
  }
  // ヘッダーへ常時出す「次の期限」。真値は含まない（自軍の計画期限のみ）。
  // 1行ヘッダーでは短縮形（short）を出し、全文（text）はtitleに残す
  function deadlineEndClock(turn) {
    return turn >= phs().FULL_TURNS ? '10:00' : phs().clockForTurn(turn + 1);
  }
  function nextDeadlineInfo() {
    if (!state) return { text: '', short: '', urgent: false };
    if (state.finished) return { text: '作戦終了', short: '作戦終了', urgent: false };
    if (state.phase === 'midget') {
      return { text: `次の期限: 第1波の計画変更は${orderDeadlineLabel(1)}`,
        short: `期限:第1波変更〜${deadlineEndClock(orderDeadlineTurn(1))}`, urgent: false };
    }
    const events = [];
    for (const wave of [1, 2, 3]) {
      const deadline = orderDeadlineTurn(wave);
      const orderable = state.units.some((u) => u.wave === wave && u.status === 'reserve');
      if (state.turn <= deadline && orderable) {
        events.push({ turn: deadline, urgent: state.turn === deadline,
          text: `第${wave}波の計画変更は${orderDeadlineLabel(wave)}`,
          short: `期限:第${wave}波変更〜${deadlineEndClock(deadline)}` });
      }
    }
    if (!state.thirdWaveDecided) {
      if (state.turn < phs().WAVE3_DECISION_START_TURN) {
        events.push({ turn: phs().WAVE3_DECISION_START_TURN, urgent: false,
          text: `第3波の決定は第${phs().WAVE3_DECISION_START_TURN}〜${phs().WAVE3_DECISION_END_TURN}ターン`
            + `（${phs().clockForTurn(phs().WAVE3_DECISION_START_TURN)}〜`
            + `${phs().clockForTurn(phs().WAVE3_DECISION_END_TURN + 1)}）`,
          short: `第3波決定 ${phs().clockForTurn(phs().WAVE3_DECISION_START_TURN)}〜`
            + `${phs().clockForTurn(phs().WAVE3_DECISION_END_TURN + 1)}` });
      } else if (state.turn <= phs().WAVE3_DECISION_END_TURN) {
        events.push({ turn: phs().WAVE3_DECISION_END_TURN,
          urgent: state.turn === phs().WAVE3_DECISION_END_TURN,
          text: `第3波の決定は${deadlineRangeLabel(phs().WAVE3_DECISION_END_TURN)}まで`,
          short: `期限:第3波決定〜${deadlineEndClock(phs().WAVE3_DECISION_END_TURN)}` });
      }
    }
    events.sort((a, b) => a.turn - b.turn);
    if (events.length) {
      return { text: `次の期限: ${events[0].text}`, short: events[0].short,
        urgent: events[0].urgent };
    }
    const endTurn = state.endTurn || phs().FULL_TURNS;
    const judgeClock = state.thirdWaveLaunched ? '13:30' : '10:00';
    return { text: `判定は${judgeClock}（第${endTurn}ターン終了時）`,
      short: `判定 ${judgeClock}`, urgent: false };
  }
  // 進行先（局面・ターン）を先に求め、跨ぐ期限を列挙する。
  // dest.turn は終了時は endTurn+1 として扱い、期限跨ぎ判定に使う。
  function advanceDestination(kind, count) {
    if (state.phase === 'midget') {
      if (kind === 'milestone' || state.prologueTurn + count > phs().MIDGET_TURNS) {
        return { phase: 'air', turn: 1 };
      }
      return { phase: 'midget', turn: 1 };
    }
    const endTurn = state.endTurn || phs().FULL_TURNS;
    if (kind === 'milestone') {
      if (state.turn < phs().WAVE2_ENTRY_TURN) return { phase: 'air', turn: phs().WAVE2_ENTRY_TURN };
      if (state.turn < phs().WAVE3_DECISION_START_TURN && !state.thirdWaveDecided) {
        return { phase: 'air', turn: phs().WAVE3_DECISION_START_TURN };
      }
      return { phase: 'air', turn: endTurn + 1 };
    }
    let turn = state.turn;
    for (let i = 0; i < count; i++) {
      if (turn >= endTurn) return { phase: 'air', turn: endTurn + 1 };
      turn++;
    }
    return { phase: 'air', turn };
  }
  function crossedDeadlineMessages(dest) {
    if (!state || state.phase !== 'air' || dest.phase !== 'air') return [];
    const messages = [];
    for (const wave of [1, 2, 3]) {
      const deadline = orderDeadlineTurn(wave);
      const orderable = state.units.some((u) => u.wave === wave && u.status === 'reserve');
      if (orderable && state.turn <= deadline && dest.turn > deadline) {
        messages.push(`第${wave}波の計画変更期限（${deadlineRangeLabel(deadline)}）を過ぎ、`
          + '以後は目標・攻撃時刻を変更できなくなります。');
      }
    }
    if (!state.thirdWaveDecided
      && state.turn <= phs().WAVE3_DECISION_END_TURN
      && dest.turn > phs().WAVE3_DECISION_END_TURN) {
      messages.push(`第3波の決定期限（${deadlineRangeLabel(phs().WAVE3_DECISION_END_TURN)}）を過ぎ、`
        + '以後は第3波を実施できなくなります。');
    }
    return messages;
  }
  // 期限を跨ぐ進行はゲーム内確認ダイアログで警告する
  // （ブラウザ標準ダイアログは全画面解除のため使わない）。
  async function confirmAdvance(kind, count) {
    const messages = crossedDeadlineMessages(advanceDestination(kind, count));
    if (!messages.length) return true;
    // 確認が出せない場合は無警告で期限を跨がせず、進めない側へ倒す
    if (!global.confirmDialog) {
      notice = '期限を跨ぐ確認を表示できないため、時間を進めませんでした。';
      render();
      return false;
    }
    try {
      return await global.confirmDialog(
        `このまま進めると、次の期限を過ぎます。\n・${messages.join('\n・')}\nこのまま進めますか？`);
    } catch (e) {
      notice = '期限を跨ぐ確認を表示できないため、時間を進めませんでした。';
      render();
      return false;
    }
  }
  // 確認ダイアログ表示中に状態が変わっていたら（割り込み操作・やり直し等）、
  // 警告時点と前提が違うため進行を中止する（監査2026-12-30）
  function advanceSnapshot() {
    return { state, phase: state.phase, turn: state.turn,
      prologueTurn: state.prologueTurn,
      decided: state.thirdWaveDecided, launched: state.thirdWaveLaunched };
  }
  function snapshotUnchanged(snap) {
    return state === snap.state && state.phase === snap.phase
      && state.turn === snap.turn && state.prologueTurn === snap.prologueTurn
      && state.thirdWaveDecided === snap.decided
      && state.thirdWaveLaunched === snap.launched;
  }
  // 局面遷移（甲標的→航空、第3波決定窓到達、終了）では、順序入替で
  // 最上部へ来たパネルが見えるよう先頭へ戻す（通常の1ターン進行では保持）
  function scrollPanelOnTransition(prevPhase, prevTurn) {
    const enteredDecision = prevPhase === 'air' && state.phase === 'air'
      && prevTurn < phs().WAVE3_DECISION_START_TURN
      && state.turn >= phs().WAVE3_DECISION_START_TURN
      && !state.thirdWaveDecided;
    if (state.finished || prevPhase !== state.phase || enteredDecision) {
      const aside = $('ph-aside');
      if (aside) aside.scrollTop = 0;
    }
  }
  // 局面遷移（甲標的→航空、第3波決定窓到達、終了）では、閉じていた
  // 右パネルを自動展開し、決定・判定・命令欄を見逃させない
  function expandPanelOnTransition(prevPhase, prevTurn) {
    const enteredDecision = prevPhase === 'air' && state.phase === 'air'
      && prevTurn < phs().WAVE3_DECISION_START_TURN
      && state.turn >= phs().WAVE3_DECISION_START_TURN
      && !state.thirdWaveDecided;
    if (state.finished || prevPhase !== state.phase || enteredDecision) {
      setPanelOpen(true);
    }
  }

  // 局面遷移の検出（UI改善項目10）。進行前の控えと進行後の状態を比べ、
  // 節目を跨いだ分だけ要約を作る。信号・被害イベントは既存バナーで
  // 出すため、ここでは局面そのものの変化だけを知らせる。
  function transitionSnapshot() {
    return { phase: state.phase, turn: state.turn, finished: state.finished,
      decided: state.thirdWaveDecided, logLength: (state.log || []).length };
  }
  function midgetSummary() {
    const counts = {};
    for (const m of state.midgets || []) counts[m.status] = (counts[m.status] || 0) + 1;
    const parts = [];
    if (counts.inside) parts.push(`湾内潜入中${counts.inside}隻`);
    if (counts.escaped) parts.push(`脱出完了${counts.escaped}隻`);
    if (counts.sunk) parts.push(`撃沈${counts.sunk}隻`);
    if (counts.stranded) parts.push(`座礁・行動不能${counts.stranded}隻`);
    const approaching = (counts.infiltrating || 0) + (counts.approaching || 0);
    if (approaching > 0) parts.push(`湾口接近中${approaching}隻`);
    if (counts.escaping) parts.push(`脱出中${counts.escaping}隻`);
    // 07:45時点の現在状態であり最終顛末ではない（航空中も行動が続く）
    return parts.length ? `甲標的は現在、${parts.join('、')}です。` : '';
  }
  function detectTransitions(prev) {
    const msgs = [];
    const crossed = (turn) => prev.phase === 'air' && prev.turn < turn
      && state.turn >= turn;
    // 時刻・ターンは期限表示と同じ「第Nターン（開始〜終了）」で統一する
    if (prev.phase === 'midget' && state.phase === 'air') {
      msgs.push(`航空フェーズへ移行しました（${deadlineRangeLabel(1)}）。${midgetSummary()}`
        + `第1波の攻撃開始は${deadlineRangeLabel(phs().ATTACK_START_TURN)}です。`);
    }
    if (crossed(phs().ATTACK_START_TURN)) {
      msgs.push(`第1波の攻撃が始まりました（${deadlineRangeLabel(phs().ATTACK_START_TURN)}）。`);
    }
    if (crossed(phs().WAVE2_ENTRY_TURN)) {
      msgs.push(`第2波が到達しました（${deadlineRangeLabel(phs().WAVE2_ENTRY_TURN)}）。`);
    }
    if (crossed(phs().WAVE3_DECISION_START_TURN) && !state.thirdWaveDecided) {
      msgs.push('第3波を実施するか決める時刻になりました'
        + `（第${phs().WAVE3_DECISION_START_TURN}〜${phs().WAVE3_DECISION_END_TURN}ターン `
        + `${phs().clockForTurn(phs().WAVE3_DECISION_START_TURN)}〜`
        + `${phs().clockForTurn(phs().WAVE3_DECISION_END_TURN + 1)}）。`
        + '右パネル最上部の「第3波を実施しますか？」で決めてください。');
    }
    if (crossed(phs().WAVE3_DECISION_END_TURN + 1) && !state.thirdWaveDecided
      && !prev.finished) {
      msgs.push(`第3波の決定期限（${deadlineRangeLabel(phs().WAVE3_DECISION_END_TURN)}）`
        + 'を過ぎました。第3波は実施しません。');
    }
    if (crossed(phs().WAVE3_ENTRY_TURN)) {
      msgs.push('第3波が13:00に到達しました。13:05から攻撃が始まります'
        + `（第${phs().WAVE3_ENTRY_TURN}ターン ${phs().clockForTurn(phs().WAVE3_ENTRY_TURN)}〜`
        + `${phs().clockForTurn(phs().WAVE3_ENTRY_TURN + 1)}）。`);
    }
    if (!prev.finished && state.finished) {
      msgs.push(`作戦が終了しました（${state.clock}）。`
        + '結果判定画面を開きました。閉じれば右パネル最上部の判定と作戦の記録でも見られます。');
    }
    transitionNotice = msgs.join(' ');
    noticeExpanded = false;
    // 新着報告はこの進行で増えた全件を数える（戦況報告の増加件数と一致させる。
    // messageを持たない攻撃結果や、バナー表示分も件数に入れ、内訳を示す。
    // 最新1件の要約はバナー分を除いた最後の報告で、攻撃結果も戦況報告と
    // 同じ文面で示す。監査2026-12-31）
    const freshAll = (state.log || []).slice(prev.logLength);
    const isBanner = (e) => e.type === 'signal_event'
      || e.type === 'damage_event' || Object.hasOwn(BANNER_TITLES, e.type);
    const bannerCount = freshAll.filter(isBanner).length;
    // 航空移行・第3波進入のログは局面遷移通知そのものと重なるため、
    // 件数には数えても最新要約には使わない（同じ知らせを二重に出さない）
    const fresh = freshAll.filter((e) => !isBanner(e)
      && e.type !== 'air_phase' && e.type !== 'third_wave_entry');
    const latest = fresh[fresh.length - 1];
    newReportNotice = freshAll.length
      ? `新着報告${freshAll.length}件`
        + (bannerCount ? `（うち${bannerCount}件は左下バナー）` : '')
        + (latest ? ` [${logClockLabel(latest)}] ${logEntryText(latest)}` : '')
      : '';
  }

  // 右パネル開閉（UI改善項目5）。閉じると地図がほぼ全幅になり、
  // 地図クリック・中隊選択・局面遷移で自動展開して核心操作を埋めない
  function applyPanelState() {
    if (!root) return;
    root.classList?.toggle('ph-panel-closed', !panelOpen);
    const toggle = $('ph-panel-toggle');
    if (toggle) {
      toggle.textContent = panelOpen ? '地図を広げる ▶' : '◀ 命令パネルを開く';
      toggle.title = panelOpen
        ? '右パネルを閉じて地図を広く表示します（地図を押すと再び開きます）'
        : '命令パネルを開きます';
      toggle.setAttribute?.('aria-expanded', String(panelOpen));
      toggle.setAttribute?.('aria-label', toggle.title);
    }
  }
  function setPanelOpen(open) {
    if (panelOpen === open) { applyPanelState(); return; }
    const canvas = $('ph-canvas');
    const oldWidth = canvas?.clientWidth || 0;
    const oldHeight = canvas?.clientHeight || 0;
    // 投影は画面中心基準のため、中心維持にはoffset不変が正しい。
    // 幅律速でpx/海里が変わる場合だけ、倍率比でoffsetを換算する
    const oldPx = view && oldWidth > 0 && oldHeight > 0
      ? phm().geoToPixel(phm().CENTER.lat, phm().CENTER.lon,
        oldWidth, oldHeight, view).pxPerNm : 0;
    panelOpen = open;
    applyPanelState();
    const newWidth = canvas?.clientWidth || 0;
    const newHeight = canvas?.clientHeight || 0;
    if (view && !view.initialPhase && oldPx > 0 && newWidth > 0 && newHeight > 0) {
      const newPx = phm().geoToPixel(phm().CENTER.lat, phm().CENTER.lon,
        newWidth, newHeight, view).pxPerNm;
      if (newPx > 0 && newPx !== oldPx) {
        view.offsetX *= newPx / oldPx;
        view.offsetY *= newPx / oldPx;
      }
    }
    draw();
  }
  function zoomToBattleshipRow() {
    const canvas = $('ph-canvas');
    const w = canvas?.clientWidth || 900; const h = canvas?.clientHeight || 640;
    view = { scale: 9, offsetX: 0, offsetY: 0 };
    const p = phm().geoToPixel(21.362, -157.951, w, h, view);
    view.offsetX = w / 2 - p.x; view.offsetY = h / 2 - p.y;
    view = phm().clampView(view, w, h);
    draw();
  }

  // wikiモーダルのフォーカス管理（項目19）。真珠湾の「遊び方」から開いた
  // 範囲で、初期フォーカス・Tabの閉じ込め・閉鎖時の呼び出し元復帰を行う。
  // 共通の閉鎖処理（閉じるボタン・背景・Escape）は既存のまま使う
  // モーダル内のフォーカス可能要素（wiki・結果判定画面で共用）
  function modalFocusable(modal) {
    return [...modal.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), '
      + 'select:not([disabled]), textarea:not([disabled]), '
      + '[tabindex]:not([tabindex="-1"])')]
      .filter((el) => {
        if (el.hidden || el.style?.display === 'none') return false;
        let node = el.parentElement;
        while (node && node !== modal) {
          if (node.hidden || node.style?.display === 'none') return false;
          node = node.parentElement;
        }
        return true;
      });
  }
  function focusWikiModal(modal) {
    const card = modal.querySelector?.('.modal-card') || modal;
    card.setAttribute?.('tabindex', '-1');
    try { card.focus({ preventScroll: true }); } catch (e) { card.focus?.(); }
  }
  function returnWikiFocus(modal) {
    if (!wikiReturnFocus || modal.classList.contains('open')) return;
    const target = wikiReturnFocus;
    wikiReturnFocus = null;
    const dest = (target.isConnected !== false && !target.disabled) ? target
      : (!$('ph-advance')?.disabled ? $('ph-advance') : $('ph-close'));
    try { dest?.focus({ preventScroll: true }); } catch (e) { dest?.focus?.(); }
  }
  function setupWikiFocusManagement() {
    const modal = document.getElementById('wiki-modal');
    if (!modal || modal.dataset.phFocusManaged) return modal;
    modal.dataset.phFocusManaged = '1';
    modal.addEventListener?.('keydown', (e) => {
      if (!modal.classList.contains('open')) return;
      if (e.key === 'Escape') {
        // 共通のEscape閉鎖（document側）が済んだ後に呼び出し元へ戻す
        setTimeout(() => returnWikiFocus(modal), 0);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = modalFocusable(modal);
      if (!items.length) { e.preventDefault?.(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !items.includes(active))) {
        e.preventDefault?.(); last.focus?.();
      } else if (!e.shiftKey && (active === last || !items.includes(active))) {
        e.preventDefault?.(); first.focus?.();
      }
    });
    modal.addEventListener?.('click', (e) => {
      if (e.target === modal
        || e.target.closest?.('[data-close-modal="wiki-modal"]')) {
        setTimeout(() => returnWikiFocus(modal), 0);
      }
    });
    if (global.MutationObserver) {
      new global.MutationObserver(() => {
        if (modal.classList.contains('open')) {
          if (wikiReturnFocus && !modal.contains(document.activeElement)) {
            focusWikiModal(modal);
          }
        } else {
          returnWikiFocus(modal);
        }
      }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    }
    return modal;
  }

  function buildDom() {
    root = document.createElement('div');
    root.id = 'pearl-harbor-screen';
    root.setAttribute('style',
      'position:fixed;inset:0;z-index:65;background:#050f1a;color:#e8f4ff;'
      + 'display:flex;flex-direction:column;font-size:12px;');
    root.innerHTML = `
      <div class="ph-header">
        <div class="ph-title" title="1941年12月7日 — 真珠湾攻撃">真珠湾</div>
        <div id="ph-phase" class="ph-phase" role="note"></div>
        <div id="ph-readiness" class="ph-readiness" role="note"></div>
        <div id="ph-score" class="ph-score" role="note"></div>
        <div id="ph-deadline" class="ph-deadline" role="note"></div>
        <div id="ph-notice" class="ph-notice" role="button" tabindex="0" aria-expanded="false" aria-label="通知。押すと全文の表示と非表示を切り替えます" title="押すと通知の全文を表示します" style="display:none;"></div>
        <div id="ph-notice-live" class="ph-sr-only" aria-live="polite" aria-atomic="true"></div>
        <button type="button" id="ph-advance" class="ph-btn-primary">5分進める ▶</button>
        <button type="button" id="ph-advance-milestone" class="ph-btn">節目まで</button>
        <button type="button" id="ph-help" class="ph-btn" title="真珠湾攻撃ショートの遊び方（wiki）を開く">遊び方</button>
        <button type="button" id="ph-fullscreen" class="ph-btn" title="全画面表示にする" aria-label="全画面表示にする" aria-pressed="false">全画面</button>
        <button type="button" id="ph-restart" class="ph-btn" title="作戦を最初からやり直す">最初から</button>
        <button type="button" id="ph-close" class="ph-btn" title="タイトルへ戻る">タイトルへ</button>
      </div>
      <div class="ph-body">
        <div class="ph-map-wrap">
          <canvas id="ph-canvas" tabindex="0" role="application" aria-label="真珠湾周辺の地図。ドラッグで移動、2本指のピンチやマウスホイールで拡大縮小できます。矢印キーで移動、プラスとマイナスで拡大縮小、0で初期表示、Enterで選択中の中隊の現在目標の確認を開きます。病院船ソレースは攻撃対象外です。選択中の中隊と現在目標は右パネルにも文字で示されます" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:pointer;"></canvas>
          <div id="ph-safe-area-probe" class="ph-safe-area-probe" aria-hidden="true"></div>
          <div id="ph-event-banner" class="ph-event-banner" role="region" aria-label="イベント表示" style="display:none;"></div>
          <div class="ph-zoom-row">
            <span id="ph-zoom-scale" role="note" title="現在の表示倍率" aria-label="現在の表示倍率 1.00倍" style="height:30px;line-height:30px;padding:0 6px;border-radius:5px;background:rgba(11,29,48,0.9);color:#a8c7e4;border:1px solid #2b5b84;font-size:11px;white-space:nowrap;">1.00倍</span>
            <button type="button" id="ph-zoom-in" aria-label="地図を拡大" title="地図を拡大（表示中心は固定）" style="width:30px;height:30px;flex:0 0 auto;border-radius:5px;background:rgba(11,29,48,0.9);color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">+</button>
            <button type="button" id="ph-zoom-out" aria-label="地図を縮小" title="地図を縮小（表示中心は固定）" style="width:30px;height:30px;flex:0 0 auto;border-radius:5px;background:rgba(11,29,48,0.9);color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">−</button>
            <button type="button" id="ph-zoom-row" style="height:30px;border-radius:5px;background:rgba(11,29,48,0.9);color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;font-size:11px;padding:0 6px;white-space:nowrap;">戦艦列へ拡大</button>
            <button type="button" id="ph-zoom-initial" title="現在の局面の初期表示へ戻る" style="height:30px;border-radius:5px;background:rgba(11,29,48,0.9);color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;font-size:11px;padding:0 6px;white-space:nowrap;">初期表示</button>
            <button type="button" id="ph-zoom-reset" title="全体（1.00倍）表示" style="height:30px;border-radius:5px;background:rgba(11,29,48,0.9);color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;font-size:11px;padding:0 6px;white-space:nowrap;">全体</button>
          </div>
        </div>
        <button type="button" id="ph-panel-toggle" aria-expanded="true"
          aria-controls="ph-aside">地図を広げる ▶</button>
        <aside class="ph-aside" id="ph-aside" aria-label="命令パネル">
          <div id="ph-candidates"></div>
          <div id="ph-third-wave"></div>
          <div id="ph-midget-panel"></div>
          <div id="ph-unit-detail"></div>
          <div id="ph-judgment"></div>
          <div id="ph-unit-list"></div>
          <div id="ph-target-panel"></div>
          <div id="ph-log-panel"></div>
        </aside>
      </div>
      <div id="ph-result-modal" class="ph-result-modal" role="dialog"
        aria-modal="true" aria-labelledby="ph-result-title" style="display:none;">
        <div class="ph-result-card">
          <div class="ph-result-header">
            <div id="ph-result-title">【作戦終了】戦果・勝敗判定</div>
            <button type="button" id="ph-result-close"
              aria-label="結果判定画面を閉じる">閉じる ✕</button>
          </div>
          <div id="ph-result-body"></div>
          <div class="ph-result-footer">
            <button type="button" id="ph-result-map">閉じて地図を見る</button>
            <button type="button" id="ph-result-restart">最初から</button>
            <button type="button" id="ph-result-title-btn">タイトルへ</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(root);
    $('ph-panel-toggle').onclick = () => setPanelOpen(!panelOpen);
    // 通知は省略表示が既定で、押すと全文を折り返して出す（もう一度押すと畳む）
    const toggleNotice = () => { noticeExpanded = !noticeExpanded; render(); };
    $('ph-notice').onclick = toggleNotice;
    $('ph-notice').addEventListener?.('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault?.(); toggleNotice(); }
    });
    applyPanelState();
    // 遊び方・全画面入口（UI改善項目14）。どちらも既存の共通入口を通し、
    // ブラウザ標準ダイアログは使わない（全画面が解除されてしまうため）。
    // wikiモーダルは真珠湾オーバーレイより上（z-index 70 > 65）に出る
    $('ph-help').onclick = () => {
      const common = global.SolomonCommonUI;
      // 共通入口があってもwikiモーダルの器が無ければ開いたことにならない
      // ため、その場合も案内を出す（監査2026-12-31）。遅延読込の失敗は
      // モーダル内のエラー表示と再試行ボタンで知らせる
      const wikiModal = setupWikiFocusManagement();
      if (common?.openWikiLazy && wikiModal) {
        wikiReturnFocus = $('ph-help');
        common.openWikiLazy('intro', 'pearlHarbor');
        if (wikiModal.classList.contains('open')) focusWikiModal(wikiModal);
      } else {
        notice = '遊び方（wiki）を開けませんでした。タイトル画面のwikiから「真珠湾攻撃ショートの遊び方」を開いてください。';
        render();
      }
    };
    if (global.SolomonCommonUI?.bindFullscreenButton) {
      global.SolomonCommonUI.bindFullscreenButton('ph-fullscreen', draw,
        (msg) => { notice = msg; render(); });
    } else {
      // 共通入口が無い環境で押しても無反応にしない（監査2026-12-31）
      $('ph-fullscreen').onclick = () => {
        notice = 'お使いのブラウザは全画面表示に対応していません。';
        render();
      };
    }
    $('ph-advance').onclick = () => advance(1);
    $('ph-advance-milestone').onclick = () => advanceToMilestone();
    $('ph-close').onclick = () => close();
    // 結果判定画面: 背景クリック・Escape・閉じるボタンで右パネルへ戻る。
    // 「最初から」はヘッダーと同じ確認処理を通し、確認中はモーダルを
    // 開いたままにする（キャンセルで結果画面が消えない。監査2027-01-02）。
    // 「タイトルへ」はヘッダーの同名ボタンと同じ経路を通す
    $('ph-result-close').onclick = () => closeResultModal();
    $('ph-result-map').onclick = () => closeResultModal();
    $('ph-result-restart').onclick = async () => {
      const ok = await restartWithConfirm();
      const dest = ok ? $('ph-advance') : $('ph-result-restart');
      try { dest?.focus({ preventScroll: true }); } catch (e) { dest?.focus?.(); }
    };
    $('ph-result-title-btn').onclick = () => close();
    $('ph-result-modal').addEventListener?.('pointerdown', (e) => {
      resultBackdropDown = e.target === $('ph-result-modal');
      resultBackdropUp = false;
    });
    $('ph-result-modal').addEventListener?.('pointerup', (e) => {
      resultBackdropUp = e.target === $('ph-result-modal');
    });
    $('ph-result-modal').addEventListener?.('click', (e) => {
      const backdropClick = e.target === $('ph-result-modal')
        && resultBackdropDown && resultBackdropUp;
      resultBackdropDown = false;
      resultBackdropUp = false;
      if (backdropClick) closeResultModal();
    });
    // aria-modalの約束どおりTabをモーダル内へ閉じ込める（wiki・共通確認
    // ダイアログと同じ形。背後のヘッダー・右パネルを操作させない）
    $('ph-result-modal').addEventListener?.('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault?.(); e.stopPropagation?.(); closeResultModal();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = modalFocusable($('ph-result-modal'));
      if (!items.length) { e.preventDefault?.(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !items.includes(active))) {
        e.preventDefault?.(); last.focus?.();
      } else if (!e.shiftKey && (active === last || !items.includes(active))) {
        e.preventDefault?.(); first.focus?.();
      }
    });
    // フォーカスがモーダル外へ落ちた場合（カードの非フォーカス部クリック等）
    // でもEscapeで閉じ、Tabでモーダル内へ回収する。wiki・確認ダイアログが
    // 上にある間はそちらのEscape／Tabを優先する
    const resultOuterKeydown = (e) => {
      if (e.defaultPrevented || !isResultModalOpen()) return;
      // 上位モーダル内のキー操作はそちらで処理する（共通のEscape閉鎖が
      // 先にwikiを閉じても、同じEscapeで結果画面まで閉じない）
      if (e.target?.closest?.('#wiki-modal, .game-dialog')) return;
      const wiki = document.getElementById?.('wiki-modal');
      if (wiki?.classList?.contains('open')
        || document.querySelector?.('.game-dialog')) return;
      if (e.key === 'Escape') { e.preventDefault?.(); closeResultModal(); return; }
      if (e.key !== 'Tab') return;
      const modal = $('ph-result-modal');
      if (modal?.contains?.(document.activeElement)) return;
      const items = modalFocusable(modal);
      if (!items.length) { e.preventDefault?.(); return; }
      e.preventDefault?.();
      (e.shiftKey ? items[items.length - 1] : items[0]).focus?.();
    };
    root.addEventListener?.('keydown', resultOuterKeydown);
    document.addEventListener?.('keydown', resultOuterKeydown);
    $('ph-restart').onclick = () => { restartWithConfirm(); };
    // 中心固定ズーム＋パン制限（UI改善項目11）
    const zoomBy = (factor) => {
      const canvas = $('ph-canvas');
      clearInitialView();
      view = phm().zoomView(view, canvas?.clientWidth || 900,
        canvas?.clientHeight || 640, factor);
      draw();
    };
    $('ph-zoom-in').onclick = () => zoomBy(1.35);
    $('ph-zoom-out').onclick = () => zoomBy(1 / 1.35);
    // 「初期表示」は現在局面の初期表示へ戻す（押したときだけ戻る。
    // 手動パン・ズーム後にフェーズ移行で勝手に戻さない既存仕様は維持）
    $('ph-zoom-initial').onclick = () => {
      view = initialViewForPhase(state ? state.phase : 'air');
      draw();
    };
    // 「全体」は従来どおり1.00倍の全範囲表示（手動選択として自動切替の対象外）
    $('ph-zoom-reset').onclick = () => { view = phm().createView(); draw(); };
    $('ph-zoom-row').onclick = () => zoomToBattleshipRow();
    bindCanvas();
    global.addEventListener?.('resize', draw);
  }

  function bindCanvas() {
    const canvas = $('ph-canvas');
    let drag = null;
    // ピンチ／ホイールズーム（2026-12-31）。ポインタは最大2本まで追跡し、
    // 1本はドラッグパン＋タップ（目標確認）、2本はピンチ拡縮に使う。
    // 戦略マップの attachPanZoom（touch/mouse二系統）とは配線が違うため
    // 共通化せず、拡縮計算だけ地図モジュールの zoomViewAt へ寄せる。
    const pointers = new Map();
    let pinch = null;
    const pointerKey = (e) => (e.pointerId == null ? 'primary' : e.pointerId);
    const pinchGeometry = () => {
      const [a, b] = [...pointers.values()];
      return {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2
      };
    };
    canvas.addEventListener?.('pointerdown', (e) => {
      if ((e.button != null && e.button !== 0) || pointers.size >= 2) return;
      const key = pointerKey(e);
      if (pointers.has(key)) return;
      pointers.set(key, { x: e.clientX, y: e.clientY });
      // キャンバス外で離してもドラッグ／ピンチ終了を拾う（UI改善項目11）
      try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* noop */ }
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, moved: false, pointerId: key };
      } else {
        // 2本目が触れた時点でタップ判定は無効化する（離したときに
        // 目標確認が誤発火しない）
        if (drag) drag.moved = true;
        pinch = pinchGeometry();
      }
    });
    canvas.addEventListener?.('pointermove', (e) => {
      const key = pointerKey(e);
      if (!pointers.has(key)) return;
      // 解放を取りこぼした幽霊ポインタ対策（監査2026-12-31）:
      // ボタンなしのマウス／ペン移動はキャンセル終了として扱う
      if ((e.pointerType === 'mouse' || e.pointerType === 'pen')
        && e.buttons === 0) { endPointer(e, false); return; }
      pointers.set(key, { x: e.clientX, y: e.clientY });
      const w = canvas.clientWidth || 900;
      const h = canvas.clientHeight || 640;
      if (pinch && pointers.size >= 2) {
        const geo = pinchGeometry();
        // 指間距離0の区間でも中点パンだけは伝え、拡縮は基準距離が
        // 取れた時点から再開する（監査2026-12-31）
        if (geo.midX !== pinch.midX || geo.midY !== pinch.midY
          || (geo.dist > 0 && pinch.dist > 0)) {
          clearInitialView();
          // 2本指の平行移動もパンとして伝え、中点をアンカーに拡縮する
          view.offsetX += geo.midX - pinch.midX;
          view.offsetY += geo.midY - pinch.midY;
          view = phm().clampView(view, w, h);
          if (geo.dist > 0 && pinch.dist > 0) {
            const rect = canvas.getBoundingClientRect();
            view = phm().zoomViewAt(view, w, h, geo.dist / pinch.dist,
              geo.midX - rect.left, geo.midY - rect.top);
          }
          draw();
        }
        pinch = geo;
        return;
      }
      if (!drag || drag.pointerId !== key) return;
      const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) {
        clearInitialView();
        view.offsetX += dx; view.offsetY += dy;
        // 地図を画面外へ完全に飛ばせないよう制限する
        view = phm().clampView(view, w, h);
        drag.x = e.clientX; drag.y = e.clientY;
        draw();
      }
    });
    // ピンチ終了後に残った1本は「移動済みドラッグ」として引き継ぎ、
    // 離したときにタップ（目標確認）として誤判定しない
    const endPointer = (e, isUp) => {
      const key = pointerKey(e);
      if (!pointers.has(key)) return;
      pointers.delete(key);
      if (pinch) {
        if (pointers.size < 2) {
          pinch = null;
          const rest = [...pointers.entries()][0];
          drag = rest
            ? { x: rest[1].x, y: rest[1].y, moved: true, pointerId: rest[0] }
            : null;
        }
        return;
      }
      if (!drag || drag.pointerId !== key) return;
      const wasDrag = drag.moved;
      drag = null;
      if (!isUp || wasDrag) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left; const y = e.clientY - rect.top;
      onMapClick(x, y, rect.width, rect.height);
    };
    canvas.addEventListener?.('pointercancel', (e) => endPointer(e, false));
    canvas.addEventListener?.('lostpointercapture', (e) => endPointer(e, false));
    // 右・中ボタンの解放で左ドラッグが終了扱いになり目標確認が
    // 誤発火しないよう、主ボタンの解放だけを終了として扱う
    // （監査2026-12-31）
    canvas.addEventListener?.('pointerup', (e) => {
      if (e.button != null && e.button !== 0) return;
      endPointer(e, true);
    });
    // ウィンドウが非アクティブになったら追跡を全消去する
    // （解放の取りこぼしで幽霊ポインタが残らないように。監査2026-12-31）
    global.addEventListener?.('blur', () => {
      pointers.clear(); pinch = null; drag = null;
    });
    // ホイールズーム（2026-12-31）: カーソル位置をアンカーに拡縮する。
    // deltaMode（行／ページ）をピクセル換算し、Ctrl+ホイール
    // （トラックパッドのピンチ相当）は感度を上げる。倍率限界では
    // 再描画せず、ページスクロールへも伝えない
    canvas.addEventListener?.('wheel', (e) => {
      if (!state || !view) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const delta = (Number.isFinite(e.deltaY) ? e.deltaY : 0) * unit;
      // 横方向のみ・deltaY=0ではスクロールを止めない（監査2026-12-31）
      if (!delta) return;
      e.preventDefault?.();
      const scale = view.scale;
      if ((delta < 0 && scale >= 16) || (delta > 0 && scale <= 0.5)) return;
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016));
      const rect = canvas.getBoundingClientRect();
      clearInitialView();
      view = phm().zoomViewAt(view, canvas.clientWidth || 900,
        canvas.clientHeight || 640, factor,
        e.clientX - rect.left, e.clientY - rect.top);
      draw();
    }, { passive: false });
    // 地図のキーボード操作（項目19）。矢印でパン、＋/−で中心固定ズーム、
    // 0で初期表示、Enterで選択中中隊の現在目標の確認を開く。
    // 目標の確定自体は右パネルのボタンで行う（誤命令防止は従来どおり）
    canvas.addEventListener?.('keydown', (e) => {
      if (!state || !view) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const key = ({ '＋': '+', '－': '-', '０': '0', '＝': '=', '＿': '_' })[e.key] || e.key;
      const w = canvas.clientWidth || 900;
      const h = canvas.clientHeight || 640;
      const step = e.shiftKey ? 120 : 48;
      const pan = (dx, dy) => {
        clearInitialView();
        view.offsetX += dx; view.offsetY += dy;
        view = phm().clampView(view, w, h);
        draw();
      };
      const zoom = (factor) => {
        clearInitialView();
        view = phm().zoomView(view, w, h, factor);
        draw();
      };
      switch (key) {
        case 'ArrowLeft': e.preventDefault?.(); pan(step, 0); break;
        case 'ArrowRight': e.preventDefault?.(); pan(-step, 0); break;
        case 'ArrowUp': e.preventDefault?.(); pan(0, step); break;
        case 'ArrowDown': case 'PageDown': case ' ': e.preventDefault?.(); pan(0, -step); break;
        case 'PageUp': e.preventDefault?.(); pan(0, step); break;
        case '+': case '=': e.preventDefault?.(); zoom(1.35); break;
        case '-': case '_': e.preventDefault?.(); zoom(1 / 1.35); break;
        case '0':
          e.preventDefault?.();
          view = initialViewForPhase(state.phase);
          draw();
          break;
        case 'Enter': {
          e.preventDefault?.();
          const unit = state.units.find((u) => u.id === selectedUnitId);
          const targetId = unit?.targetId;
          if (targetId) {
            inspectTarget(targetId);
            // キーボード操作では確認パネルの確定（無ければ閉じる）へ移す
            ($('ph-inspect-confirm') || $('ph-inspect-close'))?.focus?.();
          }
          break;
        }
        default: break;
      }
    });
  }

  // 施設・飛行場の描画矩形内を正確に押したか（距離0）。艦候補や中隊
  // マーカーに中心クリックを奪わせないための判定（監査2026-12-31）
  function exactGroundHit(x, y, w, h) {
    const hit = phm().featureAtPixel(x, y, w, h, view, 0,
      { showMoorings: false });
    return hit && ['airfield', 'facility'].includes(hit.anchorKind)
      && hit.distancePx <= 0 ? hit : null;
  }
  function onMapClick(x, y, w, h) {
    if (!state) return;
    // 病院船の中心近傍はチップ・ラベルより先に対象外と通知する
    // （甲標的序盤の初期表示ではチップ群と重なり通知が成立しなかった。
    // 監査2026-12-31）
    const nonTargetNear = state.ships.filter((ship) => ship.nonTarget
      && ship.status !== 'escaped').map((ship) => {
      const p = phm().geoToPixel(ship.lat, ship.lon, w, h, view);
      return { ship, d: Math.hypot(p.x - x, p.y - y) };
    }).sort((a, b) => a.d - b.d)[0];
    if (nonTargetNear && nonTargetNear.d <= 6) {
      inspectTarget(nonTargetNear.ship.id);
      return;
    }
    // 待機集約チップを押すとその波の待機中隊を順に選ぶ
    for (const chip of reserveChipLayout(w)) {
      if (x >= chip.x && x <= chip.x + chip.w && y >= chip.y && y <= chip.y + chip.h) {
        const idx = chip.units.findIndex((u) => u.id === selectedUnitId);
        selectUnit(chip.units[(idx + 1) % chip.units.length].id);
        return;
      }
    }
    // 選択中名前チップを押したら、その目標の確認を開く（無反応にしない。
    // 下の地図へ命令を落とさない点は従来どおり。項目18）
    const layout = mapLabelLayout(w, h);
    const selChip = layout.selectedChip;
    if (selChip && x >= selChip.x && x <= selChip.x + selChip.w
      && y >= selChip.y && y <= selChip.y + selChip.h) {
      const unit = state.units.find((u) => u.id === selectedUnitId);
      const targetId = unit?.targetId;
      if (targetId) inspectTarget(targetId);
      return;
    }
    // 位置図・凡例の上では下の目標へ命令を落とさず、理由を知らせる（項目18）
    const pxPerNmClick = phm().geoToPixel(phm().CENTER.lat, phm().CENTER.lon, w, h, view).pxPerNm;
    const insetRect = phm().insetLegendRect(w, h, pxPerNmClick);
    if (insetRect && x >= insetRect.x && x <= insetRect.x + insetRect.w
      && y >= insetRect.y && y <= insetRect.y + insetRect.h) {
      notice = '位置図・凡例の表示です。艦艇・飛行場・施設を押すと目標の確認が開きます。';
      render();
      return;
    }
    // 艦影の中心近傍はラベルより艦を優先する（ラベルが艦中心を覆う場合）。
    // ただし中心近道にも曖昧判定を適用し、次点と離れていない密集時は
    // 候補一覧を出す（隣の艦を無言で選ばない。UI改善第2弾）
    const nearShips = state.ships.filter((ship) => ship.status !== 'escaped').map((ship) => {
      const p = phm().geoToPixel(ship.lat, ship.lon, w, h, view);
      return { ship, d: Math.hypot(p.x - x, p.y - y) };
    }).filter((e) => e.d <= 22).sort((a, b) => a.d - b.d);
    if (nearShips.length && nearShips[0].d <= 6) {
      // 病院船の中心を押した場合は密集判定より先に対象外と通知する（C案）
      if (nearShips[0].ship.nonTarget) {
        inspectTarget(nearShips[0].ship.id);
        return;
      }
      const ambiguous = nearShips.length > 1
        && nearShips[1].d - nearShips[0].d < 4;
      if (ambiguous && view.scale < 6) {
        // 施設・飛行場の描画矩形内なら候補に地物も含める
        const ground = exactGroundHit(x, y, w, h);
        const ids = nearShips.filter((e) => !e.ship.nonTarget)
          .slice(0, 8).map((e) => e.ship.id);
        if (ground && !ids.includes(ground.id)) ids.push(ground.id);
        openCandidates(ids);
        return;
      }
      inspectTarget(nearShips[0].ship.id);
      return;
    }
    // ラベル矩形を先に当たり判定し、ラベルを押したらその目標を選ぶ。
    // 地名・画面端チップ等の非目標ラベルでは別目標へ命令しない（監査2026-12-30）
    const labelHit = [...layout.labels].reverse().find((l) => {
      // 集約ラベルは高さ15pxと薄いため、上下6pxまで当たりを広げる
      const padY = l.id === 'battleship_row' && l.text.includes('（戦艦7隻）') ? 6 : 0;
      return x >= l.rect.x && x <= l.rect.x + l.rect.w
        && y >= l.rect.y - padY && y <= l.rect.y + l.rect.h + padY;
    });
    let nonTargetLabel = null;
    if (labelHit) {
      // 集約ラベルを押すと戦艦列へ拡大し、個別艦名で選べる形へ誘導する
      if (labelHit.id === 'battleship_row'
        && labelHit.text.includes('（戦艦7隻）')) { zoomToBattleshipRow(); return; }
      const targetIds = new Set([...state.ships, ...state.airfields,
        ...(state.facilities || [])].map((t) => t.id));
      if (targetIds.has(labelHit.id)) {
        inspectTarget(labelHit.id);
        return;
      }
      // 地名・区域などの非目標ラベルでは無反応にせず、下の艦・施設・
      // 部隊マーカーの判定へ落とす。何も当たらなければ理由を知らせる
      // （命令は確認パネル経由のままなので誤命令にはならない。項目18）
      nonTargetLabel = labelHit;
    }
    // 施設・飛行場の描画矩形内を正確に押した場合は、中隊マーカーより
    // 地物を優先する（艦中心近傍・ラベルの判定は上で済ませてある）
    const groundHit = exactGroundHit(x, y, w, h);
    if (groundHit) {
      inspectTarget(groundHit.id);
      return;
    }
    // 部隊マーカーを優先して拾う（進入・帰還中の中隊と甲標的）
    const markers = [
      ...state.units.filter((u) => ['approaching', 'attacking', 'returning'].includes(u.status))
        .map((u) => ({ kind: 'unit', id: u.id, lat: u.lat, lon: u.lon,
          status: u.status })),
      ...(state.midgets || []).filter((m) => !['sunk', 'stranded', 'escaped'].includes(m.status))
        .map((m) => ({ kind: 'midget', id: m.id, lat: m.lat, lon: m.lon }))
    ];
    let best = null;
    for (const mk of markers) {
      const p = phm().geoToPixel(mk.lat, mk.lon, w, h, view);
      const d = Math.hypot(p.x - x, p.y - y);
      // 編隊の翼を押しても中隊を選べるよう実描画半径へ合わせる。
      // 目標クリックを奪いすぎないよう上限56px（監査2026-12-31）
      const radius = mk.kind === 'unit'
        ? Math.min(56, Math.max(34, phm().aircraftUnitRadius(
          p.pxPerNm, mk.status, mk.id === selectedUnitId)))
        : 16;
      if (d <= radius && (!best || d < best.d)) best = { ...mk, d };
    }
    if (best && best.kind === 'unit') {
      selectUnit(best.id);
      return;
    }
    if (best && best.kind === 'midget') {
      const boat = (state.midgets || []).find((m) => m.id === best.id);
      sectionOverrides.midget = false;
      notice = boat
        ? `${boat.name}（${MIDGET_STATUS[boat.status] || boat.status}）の命令は右パネル「甲標的（5隻）」で変更できます。`
        : '甲標的の命令は右パネル「甲標的（5隻）」で変更できます。';
      setPanelOpen(true);
      render();
      const aside = $('ph-aside');
      const panel = $('ph-midget-panel');
      if (aside && panel) {
        if (panel.getBoundingClientRect && aside.getBoundingClientRect) {
          const pr = panel.getBoundingClientRect(); const ar = aside.getBoundingClientRect();
          if (Number.isFinite(pr.top) && Number.isFinite(ar.top)) {
            aside.scrollTop = Math.max(0, aside.scrollTop + pr.top - ar.top - 48);
          }
        } else if (typeof panel.offsetTop === 'number') {
          aside.scrollTop = Math.max(0, panel.offsetTop - 8);
        }
      }
      return;
    }
    const hit = phm().featureAtPixel(x, y, w, h, view, 20,
      { departedShipIds: state.ships.filter((s) => s.status === 'escaped')
        .map((s) => s.id),
        shipStates: Object.fromEntries((state.ships || [])
          .map((ship) => [ship.id, phm().coarseShipState(ship)])) });
    if (hit && hit.anchorKind === 'mooring') {
      // 押した艦影が病院船なら候補一覧でなく対象外と通知する（監査2026-12-31）
      const hitShip = state.ships.find((x) => x.id === hit.id);
      if (hitShip && hitShip.nonTarget) {
        inspectTarget(hit.id);
        return;
      }
      // 艦が密集する場所では候補一覧から選ばせ、誤った艦への命令を防ぐ
      // 最近傍が明確（中心近傍で次点と離れている）なら候補一覧を出さない
      const ambiguous = nearShips.length > 1
        && !(nearShips[0].d <= 7 && nearShips[1].d - nearShips[0].d >= 4);
      if (ambiguous && view.scale < 6) {
        // 押した艦影の艦を候補先頭へ必ず含める（中心距離順の8件打ち切りで
        // 押した艦自体が候補から漏れないように。監査2026-12-30）
        const ids = [hit.id, ...nearShips.map((e) => e.ship.id)
          .filter((id) => id !== hit.id)]
          .filter((id) => !state.ships.find((x) => x.id === id)?.nonTarget)
          .slice(0, 8);
        openCandidates(ids);
        return;
      }
    }
    if (hit && ['mooring', 'airfield', 'facility'].includes(hit.anchorKind)) {
      inspectTarget(hit.id);
      return;
    }
    if (nonTargetLabel) {
      notice = `「${nonTargetLabel.text}」は地名・区域の表示です。`
        + '艦艇・飛行場・施設を押すと目標の確認が開きます。';
      render();
    }
  }

  // 地図クリックは目標の確認まで。命令は確認パネルの
  // 「この目標にする」を押して初めて確定する（UI改善第2弾）。
  function openCandidates(ids) {
    setPanelOpen(true);
    targetCandidates = ids;
    inspectedTargetId = null;
    selectedTargetId = null;
    notice = '目標が密集しています。候補から選んでください（選ぶとそのまま目標になります。「戦艦列へ拡大」も使えます）。';
    render();
    const aside = $('ph-aside');
    if (aside) aside.scrollTop = 0;
  }
  function inspectTarget(targetId) {
    // 病院船ソレースは表示艦。押したら対象外と通知し、確認は開かない（C案）
    const ship = state.ships.find((x) => x.id === targetId);
    if (ship && ship.nonTarget) {
      notice = '病院船のため攻撃対象外です。';
      render();
      return;
    }
    setPanelOpen(true);
    targetCandidates = [];
    inspectedTargetId = targetId;
    selectedTargetId = targetId;
    notice = '';
    render();
    const aside = $('ph-aside');
    if (aside) aside.scrollTop = 0;
  }
  function closeInspectedTarget() {
    inspectedTargetId = null;
    const unit = state.units.find((u) => u.id === selectedUnitId);
    selectedTargetId = unit ? unit.targetId : null;
    render();
  }
  // 飛行場掃射中（attacking・掃射1〜2回・弾薬未使用）の中隊は、進入後でも
  // 目標変更を受け付ける（エンジン issueOrder の midStrafe と同じ条件。
  // 変更期限も掃射中は適用されない。監査2026-12-31）
  function isMidStrafe(unit) {
    if (!unit || unit.status !== 'attacking' || unit.role !== 'fighter'
      || unit.ordnanceUsed) return false;
    const passes = Math.max(0, Math.min(phs().STRAFE_MAX_PASSES,
      Math.floor(unit.strafePasses) || 0));
    return passes >= 1 && passes < phs().STRAFE_MAX_PASSES;
  }
  function canChangeOrder(unit) {
    return Boolean(unit) && !state.finished
      && ((unit.status === 'reserve'
        && state.turn <= orderDeadlineTurn(unit.wave)) || isMidStrafe(unit));
  }
  // 掃射中の次回解決ターン。エンジンは攻撃ウィンドウ上限へ丸めるため、
  // 最終ターンに掃射が始まった場合は表示・混雑プレビューも上限ターンに
  // 合わせる（現在ターンをそのまま出すと実解決とずれる。監査2026-12-31）
  function nextStrafeTurn(unit) {
    const [winStart, winEnd] = phs().attackWindow(unit.wave);
    return Math.max(winStart, Math.min(winEnd, state.turn));
  }
  const previewAttackTurn = (unit) => (isMidStrafe(unit)
    ? nextStrafeTurn(unit) : unit.attackTurn);
  // 確認パネルの事前判定。エンジン（issueOrder）と同じ条件で、
  // 押しても必ず拒否される組み合わせでは確定ボタンを出さない（監査2026-12-30）。
  function inspectedTargetBlockReason(unit, targetId) {
    const ship = state.ships.find((x) => x.id === targetId);
    const field = state.airfields.find((x) => x.id === targetId);
    const facility = (state.facilities || []).find((x) => x.id === targetId);
    if (!ship && !field && !facility) return '目標が見つかりません。';
    if (ship && ship.nonTarget) return '病院船のため攻撃対象外です。';
    if (ship && ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) {
      return 'この艦艇は既に戦闘不能・離脱済みのため、目標にできません。';
    }
    if (facility && facility.status === 'disabled') {
      return 'この施設は既に使用不能のため、目標にできません。';
    }
    const loadout = phs().LOADOUTS[unit.loadout];
    if (!loadout) return '兵装が不明です。';
    const kind = ship ? 'mooring' : field ? 'airfield' : 'facility';
    if (!loadout.targetKinds.includes(kind)) {
      return `${loadout.name}ではこの目標を攻撃できません。兵装は史実配分で固定のため、別の目標を選んでください。`;
    }
    if (unit.loadout === 'torpedo' && ship && !ship.torpedoReachable) {
      return '魚雷はこの艦へ届きません。雷撃隊の兵装は魚雷で固定のため、魚雷の届く艦を選んでください。';
    }
    return '';
  }
  // 混雑プレビュー（項目8残り）: 命令確定前に、同じ目標・同じ時刻への
  // 集中で攻撃効果がどれくらい下がるかの目安を示す。正確な命中率等の
  // 真値は出さず、既存の混雑逓減式から導く効果率の目安のみ
  function congestionPreviewText(unit, targetId, attackTurn) {
    const ship = state.ships.find((x) => x.id === targetId);
    if (ship && ship.nonTarget) return '病院船のため攻撃対象外です。';
    const facility = (state.facilities || []).find((x) => x.id === targetId);
    if ((ship && ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status))
      || (facility && facility.status === 'disabled')) {
      // 振り替え導入後は空費と断定しない。候補の有無だけ示し、
      // 振り替え先（最寄り5隻からランダム）は事前に明かさない（監査2026-12-31）
      const candidates = phs().retargetCandidates(state, unit, ship || facility);
      return candidates.length
        ? '⚠ 現在の目標は既に戦闘不能・離脱済みです。このままでは攻撃時点で元の目標から1海里以内の狙える艦へ振り替えて攻撃します（混雑も振り替え先で数えます）。狙う艦を決めたい場合は目標を選び直してください。'
        : '⚠ 現在の目標は既に戦闘不能・離脱済みで、近くに振り替え先の艦もありません。このままでは攻撃せず帰還し、弾薬が空費になります。目標を選び直してください。';
    }
    const c = phs().plannedCongestion(state, unit, targetId, attackTurn);
    const pct = Math.round(c.effect * 100);
    if (c.sameTarget === 0 && pct >= 100) {
      return '混雑見込み: 同じ目標・同じ時刻への集中はありません（攻撃効果の目安100%）。';
    }
    return `混雑見込み: 同じ目標・同じ時刻に他${c.sameTarget}中隊`
      + `（この時刻の攻撃は他${c.sameTurn}中隊）。`
      + `この中隊より先に攻撃する分で、攻撃効果の目安は約${pct}%です。`
      + (pct < 100 ? '目標か攻撃時刻を分散すると下がりません。' : '');
  }
  function congestionNotice(congestion) {
    if (!congestion || congestion.effect >= 0.995) return '';
    return `混雑見込みで攻撃効果の目安は約${Math.round(congestion.effect * 100)}%です。`;
  }
  function confirmInspectedTarget() {
    const targetId = inspectedTargetId;
    if (!targetId) return;
    const unit = state.units.find((u) => u.id === selectedUnitId);
    if (!canChangeOrder(unit)) {
      notice = `${orderBlockReason(unit)}待機中、または飛行場掃射中（掃射1〜2回実施後）の中隊を選んでください。`;
      render();
      return;
    }
    const res = phs().issueOrder(state, unit.id, { targetId });
    notice = res.ok
      ? congestionNotice(res.congestion)
        + `${unit.carrier} ${unit.roleName}の目標を${targetName(targetId)}に指定しました。`
      : res.reason;
    if (res.ok) {
      saveGame();
      inspectedTargetId = null;
    }
    render();
  }
  // 確認パネルの状態表示は粗い段階語のみ（正確な損傷値は新たに出さない）
  function coarseTargetStateLabel(targetId) {
    const ship = state.ships.find((s) => s.id === targetId);
    if (ship) {
      const mark = torpedoMark(ship);
      return `${shipKindLabel(ship)} ｜ ${shipStateLabel(ship)}${mark ? ` ｜ ${mark}` : ''}`;
    }
    const field = state.airfields.find((a) => a.id === targetId);
    if (field) return `飛行場 ｜ ${airfieldStateLabel(field)}`;
    const facility = (state.facilities || []).find((f) => f.id === targetId);
    if (facility) {
      return `施設 ｜ ${facilityDamageStage(facility)}`;
    }
    return '';
  }
  function inspectedTargetHtml() {
    if (!inspectedTargetId) return '';
    const unit = state.units.find((u) => u.id === selectedUnitId);
    const orderable = canChangeOrder(unit);
    const already = Boolean(unit) && unit.targetId === inspectedTargetId;
    // 確定前に混雑プレビューも出す（中隊詳細と同じ計算・文面。監査2026-12-31）。
    // 現在目標が戦闘不能な場合は振り替え案内になるため、現在の目標でも出す
    const preview = orderable
      && (already || !inspectedTargetBlockReason(unit, inspectedTargetId))
      ? `<div style="color:#ffd166;margin-top:3px;">${esc(congestionPreviewText(unit, inspectedTargetId, previewAttackTurn(unit)))}</div>`
      : '';
    let action;
    if (already) {
      action = `<div style="color:#a8c7e4;margin-top:4px;">選択中の中隊（第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}）の現在の目標です。${orderable ? '' : esc(orderBlockReason(unit))}</div>${preview}`;
    } else if (orderable && inspectedTargetBlockReason(unit, inspectedTargetId)) {
      action = `<div style="color:#a8c7e4;margin-top:4px;">選択中: 第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}（現在の目標: ${esc(targetName(unit.targetId))}）</div>
        <div style="color:#fca5a5;margin-top:4px;">${esc(inspectedTargetBlockReason(unit, inspectedTargetId))}</div>`;
    } else if (orderable) {
      action = `<div style="color:#a8c7e4;margin-top:4px;">選択中: 第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}（現在の目標: ${esc(targetName(unit.targetId))}）</div>
        ${preview}
        <button type="button" id="ph-inspect-confirm" style="display:block;width:100%;margin-top:5px;padding:7px;border-radius:5px;background:#b45309;color:#fff;border:1px solid #f59e0b;cursor:pointer;font-weight:bold;">この目標にする</button>`;
    } else {
      action = `<div style="color:#a8c7e4;margin-top:4px;">${esc(orderBlockReason(unit))}`
        + '待機中、または飛行場掃射中（掃射1〜2回実施後）の中隊を選ぶと目標に指定できます。</div>';
    }
    return `<div style="border:1px solid #f59e0b;border-radius:5px;padding:6px 8px;background:#1c1206;margin-bottom:6px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-weight:bold;color:#ffd166;">目標の確認: ${esc(targetName(inspectedTargetId))}</div>
        <button type="button" id="ph-inspect-close" aria-label="目標の確認を閉じる" style="padding:3px 9px;border-radius:4px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">閉じる</button>
      </div>
      <div style="color:#e8f4ff;margin-top:2px;">${esc(coarseTargetStateLabel(inspectedTargetId))}</div>
      ${(() => { const ck = state.ships.find((sh) => sh.id === inspectedTargetId)?.catalogKey; return ck ? `<button type="button" id="ph-inspect-catalog" data-catalog-key="${esc(ck)}" style="margin-top:5px;padding:5px 9px;border-radius:4px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">兵器図鑑で見る</button>` : ''; })()}
      ${action}
    </div>`;
  }

  async function advance(count) {
    if (!state || state.finished || advanceConfirmPending) return;
    const snap = advanceSnapshot();
    advanceConfirmPending = true;
    try {
      if (!await confirmAdvance('step', count)) return;
    } finally {
      advanceConfirmPending = false;
    }
    if (!state || state.finished || !snapshotUnchanged(snap)) return;
    const prevPhase = state.phase;
    const prevTurn = state.turn;
    const wasFinished = state.finished;
    const prevTransition = transitionSnapshot();
    targetCandidates = [];
    inspectedTargetId = null;
    for (let i = 0; i < count && !state.finished; i++) phs().advanceTurn(state);
    // 振り替えで現在目標が変わるため、同期は進行後に行う（監査2026-12-31）
    selectedTargetId = state.units.find((u) => u.id === selectedUnitId)?.targetId || null;
    detectTransitions(prevTransition);
    if (state.finished) delete sectionOverrides.judgment;
    syncViewOnPhaseChange(prevPhase);
    expandPanelOnTransition(prevPhase, prevTurn);
    notice = '';
    saveGame();
    render();
    scrollPanelOnTransition(prevPhase, prevTurn);
    // 作戦終了への遷移で結果判定画面を自動表示する（ソロモン型）
    if (!wasFinished && state.finished) openResultModal();
  }
  async function advanceToMilestone() {
    if (!state || state.finished || advanceConfirmPending) return;
    const snap = advanceSnapshot();
    advanceConfirmPending = true;
    try {
      if (!await confirmAdvance('milestone', 0)) return;
    } finally {
      advanceConfirmPending = false;
    }
    if (!state || state.finished || !snapshotUnchanged(snap)) return;
    const prevPhase = state.phase;
    const prevTurn = state.turn;
    const wasFinished = state.finished;
    const prevTransition = transitionSnapshot();
    targetCandidates = [];
    inspectedTargetId = null;
    let guard = 0;
    if (state.phase === 'midget') {
      while (state.phase === 'midget' && guard++ < 30) phs().advanceTurn(state);
    } else if (state.turn < phs().WAVE2_ENTRY_TURN) {
      while (!state.finished && state.turn < phs().WAVE2_ENTRY_TURN && guard++ < 30) {
        phs().advanceTurn(state);
      }
    } else if (state.turn < phs().WAVE3_DECISION_START_TURN && !state.thirdWaveDecided) {
      while (!state.finished && state.turn < phs().WAVE3_DECISION_START_TURN && guard++ < 30) {
        phs().advanceTurn(state);
      }
    } else {
      while (!state.finished && guard++ < 40) phs().advanceTurn(state);
    }
    if (state.finished) delete sectionOverrides.judgment;
    // 振り替えで現在目標が変わるため、同期は進行後に行う（監査2026-12-31）
    selectedTargetId = state.units.find((u) => u.id === selectedUnitId)?.targetId || null;
    detectTransitions(prevTransition);
    syncViewOnPhaseChange(prevPhase);
    expandPanelOnTransition(prevPhase, prevTurn);
    notice = '';
    saveGame();
    render();
    scrollPanelOnTransition(prevPhase, prevTurn);
    // 作戦終了への遷移で結果判定画面を自動表示する（ソロモン型）
    if (!wasFinished && state.finished) openResultModal();
  }


  // 待機中隊は波別集約チップ（ステップ3）。個別マーカーは進入・攻撃・帰還中のみ。
  // 選択中中隊の名前チップもここで位置を決め、地図ラベルの障害物として渡す。
  const chipTextWidth = (text) => [...String(text)].reduce(
    (sum, ch) => sum + (ch.codePointAt(0) > 0x2000 ? 11 : 6.4), 0) + 18;
  function reserveChipLayout(w) {
    const chips = [];
    for (const wave of [1, 2, 3]) {
      // 第3波は発進決定後に「再武装中」として出し、決定前は見せない
      const units = state.units.filter((u) => u.wave === wave && u.status === 'reserve'
        && !(wave === 3 && !state.thirdWaveLaunched));
      if (!units.length) continue;
      const aircraft = units.reduce((sum, u) => sum + u.aircraft, 0);
      const phase = wave === 3 && state.turn < phs().WAVE3_ENTRY_TURN ? '再武装中' : '未進入';
      const hasSelected = units.some((u) => u.id === selectedUnitId);
      const text = (hasSelected ? '▶' : '') + (wave === 3 && phase === '再武装中'
        ? `第3波 再武装中 ${aircraft}機 ↑北方`
        : `第${wave}波 待機中 ${aircraft}機 ↑北方`);
      // 待機チップは残し、内側左へ機種の代表機を小さく添える（A案）。
      // 九七式艦攻は雷撃隊と水平爆撃隊で兵装表示が違うため分ける
      // （水平爆撃隊まで魚雷付きで描かない。監査2026-12-31）
      const aircraftIcons = [...new Map(units.map((u) => [
        `${u.aircraftKey}:${u.loadout}`, { key: u.aircraftKey, loadout: u.loadout }
      ])).values()];
      chips.push({ wave, text, units, aircraftIcons,
        // 狭幅では右上の位置図・凡例（compact幅78px）と重ならない幅に抑える
        w: Math.min(chipTextWidth(text) + aircraftIcons.length * 24 + 6,
          Math.max(60, w - (w < 520 ? 102 : 16))), h: 30 });
    }
    const totalW = chips.reduce((sum, c) => sum + c.w, 0) + Math.max(0, chips.length - 1) * 6;
    const chipAreaW = w - (w < 520 ? 94 : 0);
    if (totalW <= chipAreaW - 16) {
      let x = (chipAreaW - totalW) / 2;
      for (const chip of chips) { chip.x = x; chip.y = 8; x += chip.w + 6; }
    } else {
      chips.forEach((chip, i) => {
        chip.x = Math.max(8, (chipAreaW - chip.w) / 2); chip.y = 8 + i * 34;
      });
    }
    return chips;
  }
  function selectedChipLayout(w, chips) {
    const unit = state.units.find((u) => u.id === selectedUnitId);
    if (!unit || ['returned', 'lost'].includes(unit.status)) return null;
    const text = `▶選択中 第${unit.wave}波 ${unit.carrier} ${unit.roleName} → ${targetName(unit.targetId)}`;
    const chipAreaW = w - (w < 520 ? 94 : 0);
    const width = Math.min(chipTextWidth(text),
      Math.max(60, chipAreaW - 16));
    const top = chips.length ? Math.max(...chips.map((c) => c.y + c.h)) + 4 : 8;
    return { unit, text, x: Math.max(8, (chipAreaW - width) / 2), y: top, w: width, h: 24 };
  }
  function drawChip(ctx, chip, fill, stroke) {
    ctx.save();
    ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(chip.x, chip.y, chip.w, chip.h, 7);
    else ctx.rect(chip.x, chip.y, chip.w, chip.h);
    ctx.fill(); ctx.stroke();
    const iconW = Array.isArray(chip.aircraftIcons)
      ? chip.aircraftIcons.length * 24 + 6 : 0;
    if (iconW && phm().drawAircraft) {
      chip.aircraftIcons.forEach((icon, i) => {
        phm().drawAircraft(ctx, chip.x + 16 + i * 24, chip.y + chip.h / 2, {
          aircraftKey: icon.key, wingspanPx: 21, headingDeg: 90, altitude: 0.25,
          loadout: icon.loadout
        });
      });
    }
    ctx.fillStyle = '#e8f4ff';
    const fontSize = Math.max(7.5, Math.min(11,
      11 * (chip.w - iconW - 10) / Math.max(1, chipTextWidth(chip.text) - 18)));
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(chip.text, chip.x + iconW + (chip.w - iconW) / 2,
      chip.y + chip.h / 2);
    ctx.restore();
  }

  function mapLabelLayout(w, h) {
    const chips = reserveChipLayout(w);
    const selectedChip = selectedChipLayout(w, chips);
    const labelObstacles = [
      ...chips.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
      ...(selectedChip ? [{ x: selectedChip.x, y: selectedChip.y, w: selectedChip.w, h: selectedChip.h }] : []),
      ...state.units
        .filter((u) => ['approaching', 'attacking', 'returning'].includes(u.status))
        .map((u) => { const p = phm().geoToPixel(u.lat, u.lon, w, h, view);
          // 実描画の占有半径へ合わせる。ただし予約障害物が大きすぎると
          // 艦名ラベルが落ちるため上限56px（ラベルは航空機より手前）
          const r = Math.min(56, phm().aircraftUnitRadius(p.pxPerNm, u.status,
            u.id === selectedUnitId));
          return { x: p.x, y: p.y, r }; }),
      ...(state.midgets || [])
        .filter((m) => !['sunk', 'stranded', 'escaped'].includes(m.status))
        .map((m) => { const p = phm().geoToPixel(m.lat, m.lon, w, h, view);
          return { x: p.x, y: p.y, r: 9 }; }),
      // 損傷マーカーは艦中心上に描く（固定オフセットだと他艦のものに見える。
      // UI改善第2弾）。障害物も実描画と一致させる
      ...state.ships.filter((ship) => !ship.nonTarget && ship.damage > 0 && ship.status !== 'escaped')
        .map((ship) => {
          const p = phm().geoToPixel(ship.lat, ship.lon, w, h, view);
          const half = Math.max(2.4, Math.min(5, (p.pxPerNm || 20) * 0.09));
          return { x: p.x, y: p.y, r: half + 2 };
        })
    ];
    // イベントバナーが出ている間は、その矩形をラベル障害物にして
    // 飛行場名等がバナーの下に描かれて読めなくなるのを防ぐ（監査2026-12-30）
    const bannerRect = eventBannerRect(w, h);
    if (bannerRect) labelObstacles.push(bannerRect);
    // ズーム行も実位置を障害物にする。セーフエリアで左・上へずれた分を
    // 固定予約（地図側324×44）が覆えないため（監査2026-12-31）
    const zoomRow = root?.querySelector?.('.ph-zoom-row');
    if (zoomRow?.offsetWidth > 0 && Number.isFinite(zoomRow.offsetLeft)
      && Number.isFinite(zoomRow.offsetTop)) {
      labelObstacles.push({ x: zoomRow.offsetLeft - 4, y: zoomRow.offsetTop - 4,
        w: zoomRow.offsetWidth + 8, h: (zoomRow.offsetHeight || 36) + 8 });
    }
    const labels = phm().layoutLabels(w, h, view,
      { selectedId: selectedTargetId, labelObstacles,
        safeInsets: safeAreaInsets(),
        shipStates: Object.fromEntries((state.ships || [])
          .map((ship) => [ship.id, phm().coarseShipState(ship)])) });
    return { chips, selectedChip, labelObstacles, labels };
  }

  // セーフエリア（左・右・下）をprobe要素の計算済みpaddingから読み取り、
  // Canvas内部描画（drawMapのopts.safeInsets）へ渡す。回転・全画面切替で
  // 画面寸法が変わったら読み直す（監査2026-12-31）
  let safeInsetsCache = null;
  function safeAreaInsets() {
    const key = `${global.innerWidth || 0}x${global.innerHeight || 0}`;
    if (safeInsetsCache && safeInsetsCache.key === key) {
      return safeInsetsCache.value;
    }
    let value = { left: 0, right: 0, bottom: 0 };
    const probe = $('ph-safe-area-probe');
    if (probe && global.getComputedStyle) {
      const cs = global.getComputedStyle(probe);
      const num = (v) => {
        const n = parseFloat(v);
        return Number.isFinite(n) && n > 0 ? n : 0;
      };
      value = { left: num(cs.paddingLeft), right: num(cs.paddingRight),
        bottom: num(cs.paddingBottom) };
    }
    safeInsetsCache = { key, value };
    return value;
  }

  function draw() {
    if (!root || !state) return;
    const canvas = $('ph-canvas');
    if (!canvas) return;
    const w = canvas.clientWidth || 900;
    const h = canvas.clientHeight || 640;
    // 初期表示のままなら実サイズで中心を維持する（リサイズ・初回レイアウト確定）
    view = phm().resolveView(view, w, h);
    // 手動表示はパン制限の内側へ寄せ、倍率表示と限界の無効化を更新する
    view = phm().clampView(view, w, h);
    const scaleEl = $('ph-zoom-scale');
    if (scaleEl) {
      scaleEl.textContent = `${view.scale.toFixed(2)}倍`;
      scaleEl.setAttribute?.('aria-label', `現在の表示倍率 ${view.scale.toFixed(2)}倍`);
    }
    // 無効化は表示倍率（小数2桁）と一致させる。1.45倍から拡大すると
    // 15.997倍で「16.00倍」と表示されるため、厳密な16到達まで有効だと
    // 限界表示なのに押せる状態になる（監査2026-12-31）
    const zoomIn = $('ph-zoom-in');
    const zoomOut = $('ph-zoom-out');
    // 無効化した瞬間にフォーカスがbodyへ落ちるため、無効化前に控える
    const activeEl = document.activeElement;
    if (zoomIn) zoomIn.disabled = view.scale >= 15.995;
    if (zoomOut) zoomOut.disabled = view.scale <= 0.505;
    if (activeEl === zoomIn && zoomIn.disabled) {
      (zoomOut && !zoomOut.disabled ? zoomOut : $('ph-zoom-initial'))?.focus?.();
    } else if (activeEl === zoomOut && zoomOut.disabled) {
      (zoomIn && !zoomIn.disabled ? zoomIn : $('ph-zoom-initial'))?.focus?.();
    }
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    // 待機中隊の集約チップと選択中名前チップの位置を先に決め、
    // 地図ラベル配置の障害物として渡す（ステップ3）
    const { chips, selectedChip, labelObstacles, labels } = mapLabelLayout(w, h);
    // 状態反映は粗い段階だけを渡す（正確な残存機数・損傷値が読めない形）
    // 5d「光と空気」: 時刻と、攻撃集中・即応度から決まる粗い対空砲火段階のみ。
    // 甲標的序盤・終了後は対空砲火を出さない（地図側でも07:45前は抑止する）。
    const clockMatch = /^(\d+):(\d+)$/.exec(state.clock || '');
    const minute = clockMatch
      ? Number(clockMatch[1]) * 60 + Number(clockMatch[2]) : 465;
    // 攻撃解決はターン内で完結し'attacking'状態は無いため、地図側の
    // coarseAaLevelでそのターン・直前ターンの攻撃中隊数から決める
    // 08:00前対空不可の間は対空砲火の演出も出さない
    const aaLevel = phs().aaSilenced(state) ? 0 : phm().coarseAaLevel({
      phase: state.phase, finished: state.finished, turn: state.turn,
      units: state.units, aaFactor: phs().readiness(state).aaFactor,
      // 08:00前対空不可だった直前枠の攻撃を根拠に対空演出を出さない
      aaSilencedPrevious: state.turn === phs().AA_SILENCE_END_TURN
        && (state.alertTurn == null || state.alertTurn >= phs().ATTACK_START_TURN)
    });
    phm().drawMap(ctx, w, h, {
      view, selectedId: selectedTargetId, labelObstacles, placedLabels: labels,
      safeInsets: safeAreaInsets(),
      atmosphere: { minute, aaLevel },
      // 火災ビジュアル改善: 油火災の有無（戦況報告で既に知らされる
      // 粗い0/1）と、大爆発ターンだけの火球（イベント記録のclockと
      // 現在時刻の差で判定）も粗い段階だけを渡す
      shipStates: Object.fromEntries((state.ships || [])
        .map((ship) => [ship.id, { ...phm().coarseShipState(ship),
          oilFire: phs().oilFireActive(state, ship) ? 1 : 0 }])),
      explosions: phm().coarseExplosionStates(state.events, minute),
      // 損傷機の墜落は発火ターンだけ軌跡と火球を出す（大爆発と同じく
      // ログ時刻と現在時刻の差0〜5分で判定。粗い情報だけを渡す）。
      // 節目進行やバナー待ち行列で見逃さないよう、その墜落のバナーが
      // 表示中（未読先頭）の間も出す（監査2026-12-31）
      crashAttacks: (state.log || [])
        .filter((e) => e.type === 'crash_attack')
        .map((e) => {
          const m = /^(\d{2}):(\d{2})$/.exec(e.clock || '');
          const elapsed = m ? minute - (Number(m[1]) * 60 + Number(m[2])) : -1;
          const target = [...state.ships, ...state.airfields,
            ...(state.facilities || [])].find((t) => t.id === e.targetId);
          return ((elapsed >= 0 && elapsed <= 5) || e === nextBannerEntry())
            && target
            ? { lat: target.lat, lon: target.lon, aircraftKey: e.aircraftKey }
            : null;
        })
        .filter(Boolean),
      airfieldStates: Object.fromEntries((state.airfields || [])
        .map((a) => [a.id, phm().coarseAirfieldState(a)])),
      facilityStates: Object.fromEntries((state.facilities || [])
        .map((f) => [f.id, phm().coarseFacilityState(f)])),
      // 航空機ビジュアル（A案）: 進入・攻撃・帰還中の中隊を機種シルエット
      // 編隊で描く（待機は集約チップ＋代表機）。地図側で艦名ラベルより
      // 下に描くため、ここでは粗い表示情報だけを渡す
      aircraftUnits: state.units
        .filter((u) => ['approaching', 'attacking', 'returning'].includes(u.status))
        .map((u) => ({ lat: u.lat, lon: u.lon, status: u.status,
          aircraftKey: u.aircraftKey, loadout: u.loadout,
          aircraft: u.aircraft, damaged: u.damaged,
          headingDeg: unitHeadingDeg(u), altitude: unitAltitude(u),
          selected: u.id === selectedUnitId, waveColor: WAVE_COLORS[u.wave] }))
    });
    // 選択中中隊から目標への破線（編隊の上に重ねる）
    {
      const unit = state.units.find((u) => u.id === selectedUnitId
        && ['approaching', 'attacking', 'returning'].includes(u.status));
      const t = unit && [...state.ships, ...state.airfields,
        ...(state.facilities || [])].find((x) => x.id === unit.targetId);
      if (unit && t) {
        const p = phm().geoToPixel(unit.lat, unit.lon, w, h, view);
        const tp = phm().geoToPixel(t.lat, t.lon, w, h, view);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,209,102,0.85)';
        ctx.setLineDash?.([5, 4]);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tp.x, tp.y); ctx.stroke();
        ctx.restore();
      }
    }
    (state.midgets || []).forEach((m, i) => {
      const p = phm().geoToPixel(m.lat, m.lon, w, h, view);
      ctx.save();
      ctx.fillStyle = ['sunk', 'stranded'].includes(m.status) ? '#64748b'
        : m.status === 'escaped' ? '#86efac' : '#7dd3fc';
      ctx.strokeStyle = 'rgba(8,20,34,0.9)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x + 6, p.y + 5); ctx.lineTo(p.x - 6, p.y + 5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 甲標的番号1〜5（ステップ3）
      ctx.fillStyle = '#101820'; ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), p.x, p.y + 1);
      ctx.restore();
    });
    // 待機中隊の波別集約チップと選択中中隊の名前チップ
    for (const chip of chips) {
      const selectedInWave = chip.units.some((u) => u.id === selectedUnitId);
      drawChip(ctx, chip, 'rgba(11,29,48,0.88)',
        selectedInWave ? '#ffd166' : 'rgba(125,211,252,0.6)');
    }
    if (selectedChip) drawChip(ctx, selectedChip, 'rgba(60,32,4,0.9)', '#ffd166');
    // 損傷マーカーは艦中心上に、大きさはpx/海里連動で描く（UI改善第2弾）。
    // 損傷艦は橙の×印、沈没・転覆・使用不能は赤の◆印と形でも区別する。
    // 粗表示のまま（損傷の有無と戦闘不能かだけ）で真値は漏らさない。
    for (const ship of state.ships) {
      if (ship.nonTarget || ship.damage <= 0 || ship.status === 'escaped') continue;
      const p = phm().geoToPixel(ship.lat, ship.lon, w, h, view);
      const s = Math.max(2.4, Math.min(5, (p.pxPerNm || 20) * 0.09));
      const lost = ['sunk', 'capsized', 'disabled'].includes(ship.status);
      ctx.save();
      ctx.lineCap = 'round';
      if (lost) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x + s, p.y);
        ctx.lineTo(p.x, p.y + s); ctx.lineTo(p.x - s, p.y);
        ctx.closePath();
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = 'rgba(8,20,34,0.9)';
        ctx.lineWidth = 1.2;
        ctx.fill(); ctx.stroke();
      } else {
        for (const [style, width] of [['rgba(8,20,34,0.9)', Math.max(2.6, s * 0.8)],
          ['#f59e0b', Math.max(1.4, s * 0.45)]]) {
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(p.x - s, p.y - s); ctx.lineTo(p.x + s, p.y + s);
          ctx.moveTo(p.x + s, p.y - s); ctx.lineTo(p.x - s, p.y + s);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // 右パネルは局面で順序を入れ替える（UI改善2026-12-30）。
  // 航空時は中隊詳細を最上部へ、甲標的序盤は甲標的を最上部へ、
  // 第3波決定窓では決定パネルを中隊詳細より上へ、終了時は判定を最上部へ。
  // 中隊詳細と中隊一覧を分け、折りたたみ見出し（判定・甲標的・米軍状態・
  // 戦況報告）を詳細と一覧の間に置くことで、核心操作がスクロールなしで届く。
  function panelOrder() {
    const thirdActionable = state.phase === 'air' && !state.finished
      && !state.thirdWaveDecided
      && state.turn >= phs().WAVE3_DECISION_START_TURN
      && state.turn <= phs().WAVE3_DECISION_END_TURN;
    if (state.finished) {
      return { candidates: 0, judgment: 1, log: 2, target: 3, third: 4, midget: 5, detail: 6, list: 7 };
    }
    if (state.phase === 'midget') {
      return { candidates: 0, midget: 1, detail: 2, list: 3, third: 4, judgment: 5, target: 6, log: 7 };
    }
    if (thirdActionable) {
      return { candidates: 0, third: 1, detail: 2, list: 3, midget: 4, judgment: 5, target: 6, log: 7 };
    }
    return { candidates: 0, detail: 1, list: 2, third: 3, midget: 4, judgment: 5, target: 6, log: 7 };
  }
  function applyPanelOrder() {
    const aside = $('ph-aside');
    if (!aside) return;
    const order = panelOrder();
    const ids = { candidates: 'ph-candidates', third: 'ph-third-wave',
      midget: 'ph-midget-panel', detail: 'ph-unit-detail', judgment: 'ph-judgment',
      list: 'ph-unit-list', target: 'ph-target-panel', log: 'ph-log-panel' };
    const sections = Object.entries(ids)
      .sort((a, b) => order[a[0]] - order[b[0]])
      .map(([, id]) => $(id)).filter(Boolean);
    for (const el of sections) el.style.order = '';
    // Tab順序（DOM順）と視覚順を一致させる。同じ順序なら触らない
    // （appendChild移動でフォーカスが落ちるのを避ける）
    const current = [...aside.children].filter((el) => sections.includes(el));
    if (current.length === sections.length
      && current.every((el, i) => el === sections[i])) return;
    for (const el of sections) aside.appendChild(el);
  }
  function sectionCollapsed(id, defaultCollapsed) {
    return id in sectionOverrides ? sectionOverrides[id] : defaultCollapsed;
  }
  // 中隊を選んだら命令欄（詳細）が見える位置へパネルを戻す。
  // 候補一覧・第3波決定パネル・甲標的パネルが詳細より上にある局面でも
  // 詳細の実位置へ寄せる。offsetTopは画面ルート基準のため単独では使わない
  // （ヘッダー分だけ行き過ぎる。監査2026-12-30）。
  function scrollPanelToDetail() {
    const aside = $('ph-aside');
    const detail = $('ph-unit-detail');
    if (!aside || !detail) return;
    if (detail.getBoundingClientRect && aside.getBoundingClientRect) {
      const detailRect = detail.getBoundingClientRect();
      const asideRect = aside.getBoundingClientRect();
      if (Number.isFinite(detailRect.top) && Number.isFinite(asideRect.top)) {
        aside.scrollTop = Math.max(0,
          aside.scrollTop + detailRect.top - asideRect.top - 48);
        return;
      }
    }
    if (typeof detail.offsetTop === 'number' && typeof aside.offsetTop === 'number') {
      aside.scrollTop = Math.max(0, detail.offsetTop - aside.offsetTop - 8);
    }
  }
  function selectUnit(unitId) {
    const rowFocused = document.activeElement?.dataset?.phUnit === unitId;
    setPanelOpen(true);
    selectedUnitId = unitId;
    const unit = state.units.find((u) => u.id === unitId);
    if (unit) activeWave = unit.wave;
    if (!inspectedTargetId && !targetCandidates.length) {
      selectedTargetId = unit ? unit.targetId : null;
    }
    notice = '';
    render();
    // 確認パネル・候補一覧が開いている間は最上部へ戻し、確定ボタンを
    // 画面外へ送らない（監査2026-12-30）
    if (inspectedTargetId || targetCandidates.length) {
      const aside = $('ph-aside');
      if (aside) aside.scrollTop = 0;
    } else {
      scrollPanelToDetail();
    }
    // 行を選んだら命令欄へスクロールするため、フォーカスも命令欄へ移し
    // 画面外の行にフォーカス枠が残らない形にする（監査2026-12-31）
    if (rowFocused && !inspectedTargetId && !targetCandidates.length) {
      const dest = $('ph-order-target') || $('ph-order-apply')
        || document.querySelector?.('[data-ph-section="detail"]');
      try { dest?.focus({ preventScroll: true }); } catch (e) { dest?.focus?.(); }
    }
  }
  function sectionToggleHtml(id, label, summary, collapsed) {
    return `<button type="button" data-ph-section="${id}" aria-expanded="${!collapsed}"${collapsed ? '' : ` aria-controls="ph-section-${id}-body"`}
      style="display:block;width:100%;text-align:left;margin:8px 0 4px;padding:5px 7px;border-radius:4px;cursor:pointer;
      background:#0b1d30;color:#7cc4f8;border:1px solid #254e73;font-weight:bold;">
      ${collapsed ? '▶' : '▼'} ${esc(label)}${summary ? ` <span style="color:#a8c7e4;font-weight:normal;">${esc(summary)}</span>` : ''}
    </button>`;
  }
  // 折りたたみ本文はid付き容器で包み、見出しのaria-controlsと対応させる（項目19）
  function sectionBodyHtml(id, inner) {
    return `<div id="ph-section-${id}-body">${inner}</div>`;
  }

  function midgetPanelHtml() {
    const rows = (state.midgets || []).map((m) => {
      const alive = !['sunk', 'stranded', 'escaped'].includes(m.status);
      const stanceOpts = Object.entries(phs().MIDGET_STANCES).map(([id, s]) =>
        `<option value="${id}"${id === m.stance ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
      const currentTarget = state.ships.find((s) => s.id === m.targetId);
      const currentTargetDead = Boolean(currentTarget)
        && ['sunk', 'capsized', 'disabled', 'escaped'].includes(currentTarget.status);
      // 現在の目標艦が沈んだ等で候補から消えると、セレクトが先頭艦を
      // 表示して実状態と食い違う。戦闘不能の現在目標は無効化して残し、
      // 選び直しを促す（項目18。姿勢だけの変更はエンジンが受け付ける）
      const aliveTargets = state.ships.filter((s) =>
        (phs().MIDGET_TARGET_IDS || []).includes(s.id)
        && !['sunk', 'capsized', 'disabled', 'escaped'].includes(s.status));
      const targetOpts = (currentTargetDead
        ? `<option value="${currentTarget.id}" selected disabled>`
          + `${esc(currentTarget.name)}（${esc(SHIP_STATUS[currentTarget.status] || currentTarget.status)}）</option>`
        : '')
        + state.ships.filter((s) => (phs().MIDGET_TARGET_IDS || []).includes(s.id)
          && !['sunk', 'capsized', 'disabled', 'escaped'].includes(s.status)).map((s) =>
          `<option value="${s.id}"${s.id === m.targetId ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
      const stance = phs().MIDGET_STANCES[m.stance] || phs().MIDGET_STANCES.normal;
      // 電池は移動前に消費し、0以下になるとそのターンは動けないため、
      // 実際に動けるターン数は切り上げ-1（ちょうど割り切れる残量では
      // floorだと1ターン多く見える。監査2026-12-31）
      const batteryValue = Number(m.battery) || 0;
      const batteryTurns = stance.batteryPerTurn > 0 && batteryValue > 0
        ? Math.max(0, Math.ceil(batteryValue / stance.batteryPerTurn) - 1) : 0;
      const batteryNote = alive
        ? `（現在の姿勢で約${batteryTurns}ターン分）` : '';
      return `<div style="border:1px solid #254e73;border-radius:5px;padding:5px 7px;margin-bottom:5px;background:#0b1d30;">
        <div><b>${esc(m.name)}</b>（${esc(m.mother)}搭載） ${esc(MIDGET_STATUS[m.status] || m.status)}
        ｜ 電池 ${Math.round(m.battery)}/100${batteryNote} ｜ 魚雷 ${m.torpedoes}本${m.enteredHarbor ? ' ｜ 湾内侵入済み' : ''}</div>
        ${alive ? `<div style="display:flex;gap:4px;margin-top:4px;">
          <label style="flex:1;display:flex;flex-direction:column;gap:2px;color:#a8c7e4;">姿勢
            <select data-ph-midget-stance="${m.id}" aria-label="${esc(m.name)}の航行姿勢"${state.finished ? ' disabled' : ''} style="width:100%;min-height:36px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:4px;padding:3px;">${stanceOpts}</select>
          </label>
          <label style="flex:1;display:flex;flex-direction:column;gap:2px;color:#a8c7e4;">目標艦
            <select data-ph-midget-target="${m.id}" aria-label="${esc(m.name)}の目標艦"${state.finished || m.torpedoes <= 0 || !aliveTargets.length ? ' disabled' : ''} style="width:100%;min-height:36px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:4px;padding:3px;">${targetOpts}</select>
          </label>
        </div>
        ${currentTargetDead && !state.finished
          ? `<div style="color:#fca5a5;margin-top:3px;">目標艦の${esc(currentTarget.name)}は${esc({ sunk: '沈没', capsized: '転覆', disabled: '使用不能', escaped: '離脱済み' }[currentTarget.status] || SHIP_STATUS[currentTarget.status] || currentTarget.status)}の状態です。${aliveTargets.length && m.torpedoes > 0 ? '目標艦を選び直してください。' : aliveTargets.length ? '魚雷を使い切っているため目標艦は変更できません。' : '攻撃できる目標艦は残っていません。'}</div>`
          : !state.finished && m.torpedoes <= 0
            ? '<div style="color:#a8c7e4;margin-top:3px;">魚雷を使い切っているため目標艦は変更できません（姿勢は変更できます）。</div>'
            : !state.finished && !aliveTargets.length
              ? '<div style="color:#a8c7e4;margin-top:3px;">攻撃できる目標艦は残っていません。</div>' : ''}
        ${state.finished ? '<div style="color:#a8c7e4;margin-top:3px;">作戦終了のため変更できません。</div>' : ''}` : ''}
      </div>`;
    }).join('');
    const head = state.phase === 'midget'
      ? '甲標的 湾内侵入（姿勢と目標艦を指定して5分進める）'
      : '甲標的（湾内に残る艇は航空攻撃中も行動）';
    // 航空フェーズでは既定で折りたたみ、中隊詳細を埋めない
    const collapsed = sectionCollapsed('midget', state.phase !== 'midget');
    const alive = (state.midgets || [])
      .filter((m) => !['sunk', 'stranded', 'escaped'].includes(m.status)).length;
    return sectionToggleHtml('midget', head, `行動中${alive}艇`, collapsed)
      + (collapsed ? '' : sectionBodyHtml('midget', `<div style="color:#a8c7e4;margin-bottom:5px;line-height:1.55;">`
        + '姿勢の目安: 通常航行が標準で、慎重航行は遅い代わりに見つかりにくく電池も長持ちし、'
        + '強行航行は速い代わりに見つかりやすく電池を大きく使います。'
        + '待機・潜航停止は止まって電池を節約します'
        + '（残りターン数は実際に動ける回数で、0になると次は動けません）。'
        + `<br>${esc(midgetReportBand())}。単発の発覚では一般警報にならず、`
        + '報告が蓄積すると米軍の対空の立ち上がりが早まります。</div>' + rows));
  }

  // 目標セレクトの粗い状態語（項目7）。正確な損傷値は出さず、
  // 地図の粗い段階（coarseShipState等）と揃える
  function coarseShipOptionState(ship) {
    return shipStateLabel(ship);
  }
  function unitDetailHtml(unit) {
    if (!unit) return '<div style="color:#a8c7e4;">中隊を選ぶと目標・攻撃時刻を指定できます（兵装は史実配分で固定）。地図上の艦艇・飛行場・施設を押すと目標の確認が開き、「この目標にする」で指定できます。</div>';
    // 飛行場掃射中（1〜2回実施後）の中隊は中止・目標変更ができる
    const midStrafe = !state.finished && isMidStrafe(unit);
    const orderable = canChangeOrder(unit);
    const loadout = phs().LOADOUTS[unit.loadout];
    const deadShip = (ship) => ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status);
    // 項目7: 105件（艦95・飛行場7・施設3。病院船ソレースは対象外で含めない）を分類し粗い状態を併記。戦闘不能・離脱済みは末尾で
    // 無効化し、固定兵装で狙えない目標（魚雷不可・徹甲弾の陸上目標等）も
    // 無効化する。現在目標だけは選択表示を保つため無効化しない
    const shipOption = (ship) => {
      const incompatible = !loadout.targetKinds.includes('mooring')
        || (unit.loadout === 'torpedo' && !ship.torpedoReachable);
      const disabled = ship.id !== unit.targetId && (deadShip(ship) || incompatible);
      const notes = [shipKindLabel(ship), coarseShipOptionState(ship)];
      if (!deadShip(ship)) notes.push(torpedoMark(ship));
      if (incompatible && loadout.targetKinds.includes('mooring') === false) notes.push('この兵装では攻撃不可');
      return `<option value="${ship.id}"${ship.id === unit.targetId ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(ship.name)}（${esc(notes.join('・'))}）</option>`;
    };
    const shipGroup = (label, kinds) => {
      const rows = state.ships.filter((ship) => !ship.nonTarget
        && kinds.includes(ship.kind) && !deadShip(ship));
      return rows.length ? `<optgroup label="${label}">${rows.map(shipOption).join('')}</optgroup>` : '';
    };
    const otherKinds = [...new Set(state.ships.filter((ship) => !ship.nonTarget)
      .map((ship) => ship.kind))]
      .filter((kind) => !['battleship', 'heavy_cruiser', 'light_cruiser', 'destroyer'].includes(kind));
    const fieldOption = (field) => {
      const dmg = airfieldStateLabel(field);
      const incompatible = !loadout.targetKinds.includes('airfield');
      const disabled = field.id !== unit.targetId && incompatible;
      return `<option value="${field.id}"${field.id === unit.targetId ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(field.name)}（${dmg}${incompatible ? '・この兵装では攻撃不可' : ''}）</option>`;
    };
    const facilityOption = (facility) => {
      const dmg = facilityDamageStage(facility);
      const incompatible = !loadout.targetKinds.includes('facility');
      const disabled = facility.id !== unit.targetId
        && (facility.status === 'disabled' || incompatible);
      return `<option value="${facility.id}"${facility.id === unit.targetId ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(facility.name)}（${dmg}${incompatible ? '・この兵装では攻撃不可' : ''}）</option>`;
    };
    const deadRows = [
      ...state.ships.filter((ship) => !ship.nonTarget && deadShip(ship)).map(shipOption),
      ...(state.facilities || []).filter((f) => f.status === 'disabled').map(facilityOption)
    ];
    const targetOpts = [
      shipGroup('戦艦', ['battleship']),
      shipGroup('巡洋艦', ['heavy_cruiser', 'light_cruiser']),
      shipGroup('駆逐艦', ['destroyer']),
      shipGroup('その他艦艇', otherKinds),
      `<optgroup label="飛行場">${state.airfields.map(fieldOption).join('')}</optgroup>`,
      (state.facilities || []).some((f) => f.status !== 'disabled')
        ? `<optgroup label="施設">${state.facilities.filter((f) => f.status !== 'disabled').map(facilityOption).join('')}</optgroup>` : '', 
      deadRows.length ? `<optgroup label="戦闘不能・離脱済み・使用不能">${deadRows.join('')}</optgroup>` : ''
    ].join('');
    const [winStart, winEnd] = phs().attackWindow(unit.wave);
    const turnOpts = [];
    // 掃射中は次の解決ターン固定（連続ターン）。ウィンドウ最終ターンに
    // 掃射が始まった場合はエンジンが上限ターンへ丸めるため、表示も
    // 上限ターンに合わせる（現在ターンのままだと実解決とずれる）
    const strafeTurn = midStrafe ? nextStrafeTurn(unit) : null;
    for (let t = midStrafe ? strafeTurn : winStart;
      t <= (midStrafe ? strafeTurn : winEnd); t++) {
      turnOpts.push(`<option value="${t}"${midStrafe || t === unit.attackTurn ? ' selected' : ''}>${phs().clockForTurn(t)}（第${t}ターン）</option>`);
    }
    return `<div style="border:1px solid #b45309;border-radius:5px;padding:6px 8px;background:#1c1206;">
      <div><b>▶選択中 第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}</b> 残り${unit.aircraft}/${unit.initialAircraft}機${(() => { const flightsText = (unit.flights || []).filter((f) => f > 0).join('+'); const damagedText = unit.damaged > 0 ? `損傷${unit.damaged}機` : ''; return flightsText || damagedText ? `（${[flightsText ? `小隊 ${flightsText}` : '', damagedText].filter(Boolean).join('、')}）` : ''; })()} ${esc(UNIT_STATUS[unit.status] || unit.status)}</div>
      <div style="color:#a8c7e4;">現在目標: ▶${esc(targetName(unit.targetId))}${targetCandidates.length ? '（候補を選ぶと地図で▶表示）' : inspectedTargetId && inspectedTargetId !== unit.targetId ? '（確認中の目標を地図で▶表示中）' : '（地図でも▶印）'} ｜ 兵装: ${esc(loadout.name)}（史実配分で固定） ｜ ${midStrafe ? `次の掃射 ${phs().clockForTurn(strafeTurn)}` : `攻撃 ${phs().clockForTurn(unit.attackTurn)}`}${unit.role === 'fighter' && (unit.strafePasses || 0) > 0 ? ` ｜ 機銃掃射 ${unit.strafePasses}/${phs().STRAFE_MAX_PASSES}回実施済み` : ''}</div>
      ${orderable ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:5px;">
        <label style="grid-column:1 / -1;">目標<select id="ph-order-target" aria-label="第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}の目標" style="width:100%;min-height:36px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:4px;padding:3px;">${targetOpts}</select></label>
        <label>${midStrafe ? '次の掃射時刻' : '攻撃時刻'}<select id="ph-order-turn" aria-label="第${unit.wave}波 ${esc(unit.carrier)} ${esc(unit.roleName)}の${midStrafe ? '次の掃射時刻' : '攻撃時刻'}" style="width:100%;min-height:36px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:4px;padding:3px;">${turnOpts.join('')}</select></label>
        <button type="button" id="ph-order-apply" style="align-self:end;min-height:36px;background:#b45309;color:#fff;border:1px solid #f59e0b;border-radius:5px;padding:6px;cursor:pointer;font-weight:bold;">命令を確定</button>
        ${midStrafe ? '<button type="button" id="ph-order-abort" style="grid-column:1 / -1;min-height:36px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:5px;padding:6px;cursor:pointer;">掃射を中止して帰還</button>' : ''}
      </div>
      <div id="ph-order-congestion" aria-live="polite" aria-atomic="true" style="color:#ffd166;margin-top:3px;">${esc(congestionPreviewText(unit, unit.targetId, previewAttackTurn(unit)))}</div>
      <div style="color:#a8c7e4;margin-top:3px;">${midStrafe
        ? `飛行場掃射は最大${phs().STRAFE_MAX_PASSES}回まで続きます。回を追うごとに効果は下がり、対空砲火と迎撃で損失は増えます。目標を変えても掃射回数は戻りません（飛行場以外へ変えるとその1回で終了）。`
        : `変更期限: ${orderDeadlineLabel(unit.wave)}。兵装は史実配分で固定のため転換できません。同じ目標への集中（混雑）で効果が下がります。制空隊が飛行場を狙うと機銃掃射を最大${phs().STRAFE_MAX_PASSES}回繰り返します。`}</div>`
      : `<div style="color:#a8c7e4;margin-top:3px;">${esc(orderBlockReason(unit))}</div>`}
    </div>`;
  }

  function unitDetailPanelHtml() {
    const selected = state.units.find((u) => u.id === selectedUnitId) || null;
    const ready = phs().readiness(state);
    return `<div style="font-weight:bold;color:#7cc4f8;margin:4px 0;">飛行中隊（最大9機単位）— 命令
      <span style="color:#a8c7e4;font-weight:normal;">米軍即応度: ${esc(readinessLabel(ready))}</span></div>
      ${unitDetailHtml(selected)}`;
  }
  function shownWave() {
    const waves = [1, 2, 3].filter((wave) => state.units.some((u) => u.wave === wave));
    if (activeWave && waves.includes(activeWave)) return activeWave;
    const selected = state.units.find((u) => u.id === selectedUnitId);
    return selected && waves.includes(selected.wave) ? selected.wave : waves[0];
  }
  function unitListPanelHtml() {
    const waves = [1, 2, 3].filter((wave) => state.units.some((u) => u.wave === wave));
    const shown = shownWave();
    const tabs = waves.map((wave) => {
      const units = state.units.filter((u) => u.wave === wave);
      const active = wave === shown;
      return `<button type="button" id="ph-wave-tab-${wave}" data-ph-wave="${wave}" role="tab" aria-selected="${active}" aria-controls="ph-wave-panel" tabindex="${active ? '0' : '-1'}"
        style="flex:1;padding:5px 4px;border-radius:4px;cursor:pointer;
        background:${active ? '#7c2d12' : '#0b1d30'};color:${active ? '#ffd166' : '#a8c7e4'};
        border:1px solid ${active ? '#f59e0b' : '#254e73'};font-weight:bold;">
        第${wave}波 ${units.length}中隊</button>`;
    }).join('');
    const shownUnits = state.units.filter((u) => u.wave === shown);
    const tabUnitId = shownUnits.some((u) => u.id === selectedUnitId)
      ? selectedUnitId : shownUnits[0]?.id;
    const rows = shownUnits.map((u) => `<button type="button" data-ph-unit="${u.id}" tabindex="${u.id === tabUnitId ? '0' : '-1'}"${u.id === selectedUnitId ? ' aria-current="true"' : ''}
        style="display:block;width:100%;text-align:left;margin-bottom:2px;padding:4px 6px;border-radius:4px;cursor:pointer;
        background:${u.id === selectedUnitId ? '#7c2d12' : '#0b1d30'};color:#e8f4ff;border:1px solid ${u.id === selectedUnitId ? '#f59e0b' : '#254e73'};">
        ${u.id === selectedUnitId ? '▶選択中 ' : ''}${esc(u.carrier)} ${esc(u.roleName)} ${u.aircraft}機 → ${esc(targetName(u.targetId))}
        <span style="color:#a8c7e4;">${phs().clockForTurn(u.attackTurn)} ${esc(UNIT_STATUS[u.status] || u.status)}${u.status === 'attacking' && u.role === 'fighter' && (u.strafePasses || 0) > 0 ? ` 掃射${u.strafePasses}/${phs().STRAFE_MAX_PASSES}回` : ''}</span>
      </button>`).join('');
    return `<div style="font-weight:bold;color:#7cc4f8;margin:8px 0 2px;">中隊一覧（選ぶと上の命令欄に出ます）</div>
      <div role="tablist" aria-label="攻撃波" style="display:flex;gap:4px;margin-bottom:4px;">${tabs}</div>
      <div id="ph-wave-panel" role="tabpanel" aria-labelledby="ph-wave-tab-${shown}">${rows}</div>`;
  }

  function targetPanelHtml() {
    // 艦数が増えたため、主力艦と損傷艦だけを列挙し無傷の小型艦・補助艦は
    // まとめて示す。正確な損傷値・命中数・駐機数は出さず、地図・セレクト・
    // 候補・確認パネルと同じ段階語と帯で統一する（2026-12-31）
    // 火災・浸水だけの艦や座礁・出港中・乾ドック内の小型艦も列挙から
    // 漏らさない（乾ドック内は魚雷不可の判断材料）。まとめ行は本当に
    // 無傷な未列挙艦がある場合だけ出す（監査2026-12-31）
    const listedShips = state.ships.filter((s) => !s.nonTarget
      && (s.damage > 0 || s.fire > 0
      || s.flooding > 0 || s.status !== 'moored'
      || ['battleship', 'heavy_cruiser', 'light_cruiser', 'target_ship'].includes(s.kind)));
    const intactOthers = state.ships.some((s) => !s.nonTarget && !listedShips.includes(s)
      && !(s.damage > 0) && !(s.fire > 0) && !(s.flooding > 0));
    const shipRows = listedShips.map((s) => {
      const mark = torpedoMark(s);
      return `<div>${esc(s.name)}: ${esc(shipStateLabel(s))}`
        + `${mark ? ` ｜ ${esc(mark)}` : ''}</div>`;
    }).join('')
      // 病院船は試作案どおり1行だけ出す（損傷し得ないため状態は出さない）
      + (state.ships.some((s) => s.nonTarget)
        ? '<div style="color:#a8c7e4;">病院船ソレース（攻撃対象外）</div>' : '')
      + (intactOthers
        ? '<div style="color:#a8c7e4;">駆逐艦・潜水艦・補助艦など無傷の艦も残っています（地図と目標一覧から個別に狙えます）</div>' : '');
    const fieldRows = state.airfields.map((a) =>
      `<div>${esc(a.name)}: ${esc(airfieldStateLabel(a))}</div>`).join('');
    const facilityRows = (state.facilities || []).map((f) =>
      `<div>${esc(f.name)}: ${esc(facilityDamageStage(f))}</div>`).join('');
    const collapsed = sectionCollapsed('target', true);
    return sectionToggleHtml('target', '米軍戦力の状態', '艦艇・飛行場・施設', collapsed)
      + (collapsed ? '' : sectionBodyHtml('target', `<div style="color:#a8c7e4;line-height:1.55;margin-bottom:4px;">`
        + '読み方: 米軍の状態は正確な損傷値や機数ではなく、地図・目標一覧と同じ'
        + '粗い段階語と帯で示します。艦の小破・中破・大破は、艦種ごとに違う'
        + '沈没・使用不能の水準に対する割合です。飛行場の駐機・破壊・損傷機・発進は'
        + '「なし／わずか／少なめ／中程度／多数」の帯で、滑走路は被害の段階で示します'
        + '（大きな被害以上では新たな戦闘機発進が止まる水準です）。</div>'
        + `${shipRows}<div style="margin-top:5px;">${fieldRows}</div>
      <div style="margin-top:5px;">${facilityRows}</div>`));
  }

  // 戦況報告の時刻は5分枠の範囲で示す（例 [07:55〜08:00]）。
  // 信号・到着イベントの代表時刻（「07:53頃」等）は史実時刻のため範囲化しない
  function logClockLabel(e) {
    const clock = e.clock || '';
    if (e.type === 'signal_event') return clock;
    const m = /^(\d{2}):(\d{2})$/.exec(clock);
    if (!m) return clock;
    const end = Number(m[1]) * 60 + Number(m[2]) + phs().TURN_MINUTES;
    const endClock = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
    return `${clock}〜${endClock}`;
  }
  // 戦況報告1件の本文（時刻を除く）。新着報告の最新要約も同じ文面を使い、
  // 通知と戦況報告で言い方が食い違わない形にする
  function logEntryText(e) {
      if (e.message) return e.message;
      const unit = state.units.find((u) => u.id === e.unitId);
      const who = unit ? `第${unit.wave}波 ${unit.carrier} ${unit.roleName}` : e.unitId;
      const hits = e.hits ? `命中${e.hits}` : '';
      const destroyed = e.destroyed ? `地上撃破${e.destroyed}機` : '';
      const loss = e.japaneseLost ? `自軍損失${e.japaneseLost}機` : '';
      const dmg = e.japaneseDamaged ? `損傷${e.japaneseDamaged}機` : '';
      const crowd = e.congestion != null && e.congestion < 0.85 ? '同じ目標への集中（混雑）で効果低下' : '';
      const aaNote = e.aaSilenced ? '米軍対空射撃なし（砲員配置が間に合っていない）' : '';
      const strafeNote = e.strafePass
        ? `機銃掃射${e.strafePass}回目${e.strafeContinues ? '（次ターンも掃射を続ける）'
          : e.strafeEnded === 'no_targets' ? '（駐機が尽きて打ち切り）' : ''}` : '';
      const parts = [strafeNote, hits, destroyed, loss, dmg, crowd, aaNote].filter(Boolean).join('・') || '戦果なし';
      // 振り替え攻撃は元の目標と振り替え先を明示する（2026-12-31）
      const retargetNote = e.retargetedFromId
        ? `目標の${e.retargetedFromName || targetName(e.retargetedFromId)}が既に${e.retargetedFromStatus || '戦闘不能'}のため、${targetName(e.targetId)}へ振り替えて攻撃`
        : `${targetName(e.targetId)}を攻撃`;
      return `${who}が${retargetNote}: ${parts}`;
  }
  function logHtml() {
    const entries = [...(state.log || [])].reverse().slice(0, 60);
    if (!entries.length) return '<div style="color:#a8c7e4;">まだ報告はありません。</div>';
    return entries.map((e) =>
      `<div>[${esc(logClockLabel(e))}] ${esc(logEntryText(e))}</div>`).join('');
  }

  function logPanelHtml() {
    const collapsed = sectionCollapsed('log', false);
    const count = (state.log || []).length;
    return sectionToggleHtml('log', '戦況報告',
      count > 60 ? `${count}件（最新60件を表示）` : count ? `${count}件` : '', collapsed)
      + (collapsed ? '' : sectionBodyHtml('log', `<div style="line-height:1.55;">${logHtml()}</div>`));
  }

  // 判定画面の結果別イラストv2（終了時のみ）。判定文字は左下・
  // 得点は右下に重ねる。読み込み失敗時は画像だけ隠れて暗色地の文字が
  // 読め、manifestが無ければ空文字で従来表示に戻る。右パネル判定区画と
  // 結果判定画面で共用する
  function judgmentArtHtml(j, extraClass) {
    const artManifest = global.SolomonPearlHarborJudgmentArt;
    const artPath = artManifest?.path?.(j.rank) || null;
    if (!artPath) return '';
    const artSize = artManifest?.size?.(j.rank);
    const artW = Math.floor(Number(artSize?.[0]));
    const artH = Math.floor(Number(artSize?.[1]));
    const sizeAttrs = artW > 0 && artH > 0 ? ` width="${artW}" height="${artH}"` : '';
    return `<div class="ph-judgment-art${extraClass ? ` ${extraClass}` : ''}"><img src="${esc(artPath)}" alt="" decoding="async"${sizeAttrs}`
      + ` onerror="this.style.display='none';"`
      + ` onload="if(!this.naturalWidth)this.onerror();">`
      + `<div class="ph-judgment-art-rank">判定: ${esc(j.rank)}</div>`
      + `<div class="ph-judgment-art-score">${esc(j.score)}点</div></div>`;
  }

  function judgmentHtml() {
    if (!phs().judge) return '';
    const j = phs().judge(state);
    const b = j.breakdown;
    const head = state.finished
      ? `<div style="font-size:16px;font-weight:bold;color:#ffd166;">判定: ${esc(j.rank)}（${esc(j.score)}点）</div>`
      : `<div style="font-weight:bold;color:#ffd166;">現在の戦果見込み: ${esc(j.score)}点（${esc(j.rank)}水準。${esc(scoreThresholdText(j))}）</div>`;
    const artHtml = state.finished ? judgmentArtHtml(j) : '';
    const collapsed = sectionCollapsed('judgment', !state.finished);
    const toggle = sectionToggleHtml('judgment', state.finished ? '判定' : '戦果見込み',
      `${j.score}点（${j.rank}${state.finished ? '' : '水準'}）`, collapsed);
    if (collapsed) return toggle;
    // 独自イベント16: 終了時に実際に発火したイベントの時系列を振り返る。
    // 発火しなかったイベントは出さない（正本は state.events と戦況報告）
    let timelineHtml = '';
    if (state.finished && phs().eventTimeline) {
      const timeline = phs().eventTimeline(state);
      if (timeline.length) {
        const tlCollapsed = sectionCollapsed('timeline', timeline.length > 12);
        timelineHtml = sectionToggleHtml('timeline', '作戦の記録',
          `${timeline.length}件`, tlCollapsed)
          + (tlCollapsed ? '' : sectionBodyHtml('timeline', `<div style="border:1px solid #254e73;border-radius:5px;padding:6px 8px;background:#0b1d30;margin-bottom:6px;line-height:1.55;">
              ${timeline.map((e) => `<div>[${esc(e.clock)}] <b>${esc(e.title)}</b>${e.message ? `<br><span style="color:#a8c7e4;">${esc(e.message)}</span>` : ''}</div>`).join('')}
              <div style="color:#a8c7e4;margin-top:4px;">作戦は終わった。</div>
            </div>`));
      }
    }
    return toggle + sectionBodyHtml('judgment', artHtml + `<div style="border:1px solid #b45309;border-radius:5px;padding:6px 8px;background:#140f04;margin-bottom:6px;">
      ${artHtml ? '' : head}
      <div style="color:#e8f4ff;line-height:1.55;">
        艦艇戦果 ${esc(b.shipScore)}点 ｜ 基地航空隊戦果 ${esc(b.airScore)}点
        ${b.channelScore ? `｜ 航路閉塞（ネバダ座礁） ${esc(b.channelScore)}点` : ''}
        ${b.midgetScore ? `｜ 甲標的 ${esc(b.midgetScore)}点` : ''}
        ${b.facilityScore ? `｜ 施設戦果 ${esc(b.facilityScore)}点` : ''}
        ${b.thirdWaveRisk ? `｜ 第3波の代償 ${esc(signedPoints(b.thirdWaveRisk))}` : ''}
        ｜ 日本軍損失 ${esc(signedPoints(b.lossPenalty))}<br>
        沈没・転覆・使用不能: ${esc(b.sunkShips.join('、') || 'なし')} ｜
        地上撃破 ${esc(b.destroyedAircraft)}機 ｜ 日本軍損失 ${esc(b.japaneseLost)}機・損傷 ${esc(b.japaneseDamaged)}機<br>
        <span style="color:#a8c7e4;">判定の目安: 大勝利 ${esc(j.thresholds.great)}点〜 / 勝利 ${esc(j.thresholds.victory)}点〜 / 引き分け ${esc(j.thresholds.draw)}点〜（${esc(scoreThresholdText(j))}）</span><br>
        <span style="color:#a8c7e4;">内訳は四捨五入した整数で示すため、合計と得点が数点ずれる場合があります。</span>
      </div></div>`
      + (state.finished
        ? '<button type="button" id="ph-result-open" style="display:block;width:100%;margin-bottom:6px;padding:7px;border-radius:5px;background:#b45309;color:#fff;border:1px solid #f59e0b;cursor:pointer;font-weight:bold;">結果判定画面を開く</button>'
        : '')
      + timelineHtml);
  }

  // 結果判定画面（ソロモン型モーダル、2027-01-02）。ソロモンの
  // 【作戦終了】戦果・勝敗判定と同じく、最終総合評価・内訳・損耗を
  // 一画面で講評する。正確な損傷値は出さず、沈没・転覆・使用不能の
  // 観測事実と得点内訳（整数表示）だけを示す
  function resultModalHtml() {
    const j = phs().judge(state);
    const b = j.breakdown;
    const artHtml = judgmentArtHtml(j, 'ph-result-art');
    const row = (label, value) =>
      `<div class="ph-result-row"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
    const timeline = phs().eventTimeline ? phs().eventTimeline(state) : [];
    // 記録が無い場合も区画を消さず、無いことを明示する（監査2027-01-02）
    const timelineHtml = `<div class="ph-result-section"><div class="ph-result-section-title">作戦の記録（${esc(timeline.length)}件）</div>`
      + (timeline.length
        ? `<div class="ph-result-timeline" tabindex="0" role="region" aria-label="作戦の記録（スクロールできます）">${timeline.map((e) =>
          `<div>[${esc(e.clock)}] <b>${esc(e.title)}</b>${e.message ? `<br><span style="color:#a8c7e4;">${esc(e.message)}</span>` : ''}</div>`).join('')}`
          + '<div style="color:#a8c7e4;margin-top:4px;">作戦は終わった。</div></div>'
        : '<div class="ph-result-line">記録はありません。</div>')
      + '</div>';
    return artHtml
      + `<div class="ph-result-verdict"><div class="ph-result-verdict-label">最終総合評価</div>`
      + `<div class="ph-result-verdict-rank">判定: ${esc(j.rank)}（${esc(j.score)}点）</div>`
      + `<div class="ph-result-verdict-note">判定の目安: 大勝利 ${esc(j.thresholds.great)}点〜 / 勝利 ${esc(j.thresholds.victory)}点〜 / 引き分け ${esc(j.thresholds.draw)}点〜（${esc(scoreThresholdText(j))}）</div></div>`
      // 自動保存失敗の警告はヘッダー通知だけだとモーダルの背後に隠れる
      + (saveFailed
        ? '<div class="ph-result-section" style="border-color:#fca5a5;color:#fca5a5;">自動保存に失敗しています。このままタイトルへ戻ると、終了した作戦の判定が失われる場合があります。</div>'
        : '')
      // 内訳は0の項目も含めて全項目を出す（0か未計上か分かる形。監査2027-01-02）
      + '<div class="ph-result-section"><div class="ph-result-section-title">得点内訳</div>'
      + row('艦艇戦果', `${b.shipScore}点`)
      + row('基地航空隊戦果', `${b.airScore}点`)
      + row('航路閉塞（ネバダ座礁）', `${b.channelScore}点`)
      + row('甲標的戦果', `${b.midgetScore}点`)
      + row('施設戦果', `${b.facilityScore}点`)
      + row('第3波の代償', b.thirdWaveRisk ? signedPoints(b.thirdWaveRisk) : '実施なし・0点')
      + row('日本軍損失', signedPoints(b.lossPenalty))
      + '<div class="ph-result-note">内訳は四捨五入した整数で示すため、合計と得点が数点ずれる場合があります。</div></div>'
      + '<div class="ph-result-section"><div class="ph-result-section-title">戦果・損耗</div>'
      + `<div class="ph-result-line"><b>沈没・転覆・使用不能:</b> ${esc(b.sunkShips.join('、') || 'なし')}</div>`
      + row('地上撃破', `${b.destroyedAircraft}機`)
      + row('日本軍損失', `${b.japaneseLost}機・損傷${b.japaneseDamaged}機`)
      + '</div>'
      + timelineHtml;
  }
  function openResultModal() {
    if (!state || !state.finished || !phs().judge) return false;
    const modal = $('ph-result-modal');
    if (!modal) return false;
    // 表示中の再表示（再開経路の重なり等）は本文だけ更新し、戻り先
    // フォーカスと現在のフォーカスを保持する（監査2027-01-02）
    if (isResultModalOpen()) {
      $('ph-result-body').innerHTML = resultModalHtml();
      return true;
    }
    const active = document.activeElement;
    resultReturnFocus = active && root.contains?.(active)
      && !modal.contains(active) ? active : null;
    $('ph-result-body').innerHTML = resultModalHtml();
    modal.style.display = 'flex';
    // 背後（ヘッダー・地図・右パネル）を inert にする。確認ダイアログは
    // body直下で別に inert 管理されるため競合しない
    resultInerted = [...(root.children || [])]
      .filter((el) => el !== modal && !el.inert);
    for (const el of resultInerted) el.inert = true;
    const dest = $('ph-result-map');
    try { dest?.focus({ preventScroll: true }); } catch (e) { dest?.focus?.(); }
    return true;
  }
  function closeResultModal(restoreFocus) {
    const modal = $('ph-result-modal');
    if (!modal || modal.style.display === 'none') return;
    modal.style.display = 'none';
    for (const el of resultInerted) el.inert = false;
    resultInerted = [];
    // 戻り先が再描画で差し替わって画面内に残っていない場合は代替へ倒す。
    // 右パネルが閉じている間の「結果判定画面を開く」は隠れているため使わない
    const returnOk = resultReturnFocus && !resultReturnFocus.disabled
      && root.contains?.(resultReturnFocus);
    const target = restoreFocus === false ? null
      : returnOk ? resultReturnFocus
        : (panelOpen ? $('ph-result-open') : null) || $('ph-close');
    resultReturnFocus = null;
    try { target?.focus({ preventScroll: true }); } catch (e) { target?.focus?.(); }
  }
  function isResultModalOpen() {
    const modal = $('ph-result-modal');
    return Boolean(modal && modal.style.display !== 'none');
  }

  function thirdWavePanelHtml() {
    if (state.phase !== 'air' || state.finished) return '';
    if (state.thirdWaveLaunched) {
      const aircraft = state.units.filter((u) => u.wave === 3)
        .reduce((sum, u) => sum + u.initialAircraft, 0);
      const body = state.turn > phs().WAVE3_ENTRY_TURN
        ? `<b>第3波${aircraft}機</b>が13:05から攻撃中です。待機中隊の目標・攻撃時刻の変更期限は過ぎています（掃射を1回終えた制空隊は除きます）。`
        : state.turn === phs().WAVE3_ENTRY_TURN
          ? `<b>第3波${aircraft}機</b>が13:00に到達し、13:05から攻撃します。待機中隊の目標・攻撃時刻の変更期限は過ぎています（掃射を1回終えた制空隊は除きます）。`
          : `<b>第3波${aircraft}機</b>が13:00に到達し、13:05から攻撃予定。目標・攻撃時刻の変更は${orderDeadlineLabel(3)}です。`;
      return `<div style="border:1px solid #7c6aae;border-radius:5px;padding:6px 8px;background:#171126;margin-bottom:6px;">
        ${body}</div>`;
    }
    if (state.thirdWaveDecided) {
      return `<div style="color:#a8c7e4;margin-bottom:6px;">第3波は実施しません（史実どおり離脱を優先）。</div>`;
    }
    if (state.turn < phs().WAVE3_DECISION_START_TURN) {
      return `<div style="color:#a8c7e4;margin-bottom:6px;">第3波の発進可否は第${phs().WAVE3_DECISION_START_TURN}〜${phs().WAVE3_DECISION_END_TURN}ターン（${phs().clockForTurn(phs().WAVE3_DECISION_START_TURN)}〜09:45）に決定できます（史実では未実施）。</div>`;
    }
    if (state.turn > phs().WAVE3_DECISION_END_TURN) return '';
    // 独自イベント15: 南雲提督の判断材料（米空母不在・損害状況等）を
    // 粗い段階語の報告文面として添える（正確な損傷値は出さない）
    const briefing = phs().thirdWaveBriefing
      ? phs().thirdWaveBriefing(state) : [];
    const briefingHtml = briefing.length
      ? `<div style="line-height:1.55;margin-top:4px;color:#e8f4ff;">
          <div style="font-weight:bold;color:#ffd166;">判断材料（参謀報告）</div>
          ${briefing.map((line) => `<div>・${esc(line)}</div>`).join('')}
        </div>` : '';
    return `<div style="border:1px solid #f59e0b;border-radius:5px;padding:6px 8px;background:#1c1206;margin-bottom:6px;">
      <div style="font-weight:bold;color:#ffd166;">第3波を実施しますか？</div>
      <div style="line-height:1.55;">帰還機を再武装し、13:00に到達して13:05から燃料タンク群・乾ドック・海軍工廠等を攻撃します。
      米軍は戦闘配置を完了し戦闘機も介入するため損失が増え、離脱遅延のリスクも差し引かれます。</div>
      <div style="display:flex;gap:5px;margin-top:5px;">
        <button type="button" id="ph-third-launch" style="flex:1;background:#b45309;color:#fff;border:1px solid #f59e0b;border-radius:5px;padding:6px;cursor:pointer;font-weight:bold;font-size:12px;">第3波を実施する</button>
        <button type="button" id="ph-third-decline" style="flex:1;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;border-radius:5px;padding:6px;cursor:pointer;font-size:12px;">実施しない（史実どおり）</button>
      </div>
      ${briefingHtml}</div>`;
  }

  // 独自イベント（信号・通信）と警報成立のバナー。未読分を古い順に1件ずつ
  // 地図左下へ出し、閉じると次件へ進む。閉じても戦況報告に残る。
  // 核心操作（ヘッダー・右パネル）は覆わない
  const BANNER_TITLES = { opana_warning: 'オパナ・レーダー探知',
    ward_warning: 'ウォード号の報告', midget_alert: '甲標的の発覚報告',
    crash_attack: '被弾機の墜落' };
  function bannerEntries() {
    return (state?.log || []).filter((e) => e.type === 'signal_event'
      || e.type === 'damage_event'
      || Object.hasOwn(BANNER_TITLES, e.type));
  }
  function nextBannerEntry() {
    return bannerEntries().find((e) => !dismissedEventEntries.has(e)) || null;
  }
  // バナー矩形の概算（ラベル障害物用。実寸が取れればそれを使う）
  function eventBannerRect(w, h) {
    if (!nextBannerEntry()) return null;
    const banner = $('ph-event-banner');
    const narrow = (global.innerWidth || 9999) <= 760;
    const width = banner?.offsetWidth > 0 ? banner.offsetWidth
      : Math.min(narrow ? 320 : 380, Math.max(0, w - 16));
    const entry = nextBannerEntry();
    const charsPerLine = Math.max(10, Math.floor((width - 16) / (narrow ? 11 : 12)));
    const lines = Math.max(1, Math.ceil([...(entry.message || '')].length / charsPerLine));
    const height = banner?.offsetHeight > 0 ? banner.offsetHeight
      : (narrow ? 50 : 52) + lines * (narrow ? 16 : 18);
    // 実位置（セーフエリアでずれた分含む）が取れればそれを使う。
    // 固定値だとノッチ側でバナー上部・左部のラベルが隠れる（監査2026-12-31）
    if (banner?.offsetWidth > 0 && Number.isFinite(banner.offsetLeft)
      && Number.isFinite(banner.offsetTop)) {
      return { x: banner.offsetLeft, y: banner.offsetTop,
        w: banner.offsetWidth, h: banner.offsetHeight || height };
    }
    const bottom = 52;
    return { x: 8, y: Math.max(0, h - bottom - height), w: width, h: height };
  }
  function renderEventBanner() {
    const banner = $('ph-event-banner');
    if (!banner) return;
    const entry = nextBannerEntry();
    if (!entry) {
      displayedEventEntry = null;
      banner.style.display = 'none';
      banner.innerHTML = '';
      banner.classList.remove('ph-event-banner-top');
      banner.style.top = '';
      return;
    }
    // 墜落目標が地図南側（エワ・ヒッカム・施設・戦艦列）にある場合は
    // バナーを上側へ逃がし、軌跡・火球を隠さない（監査2026-12-31）。
    // 開始位置は待機集約チップ・選択中チップの帯の下（CSS既定76px。
    // チップが2段に折り返す幅ではその下端までさらに下げる）
    {
      const target = entry.type === 'crash_attack' && state
        ? [...state.ships, ...state.airfields, ...(state.facilities || [])]
          .find((t) => t.id === entry.targetId) : null;
      const atTop = Boolean(target && Number.isFinite(target.lat)
        && target.lat < 21.37);
      banner.classList.toggle('ph-event-banner-top', atTop);
      if (atTop && state) {
        const mapW = $('ph-canvas')?.clientWidth || 900;
        const chips = reserveChipLayout(mapW);
        const selChip = selectedChipLayout(mapW, chips);
        const chipBottom = Math.max(0,
          ...chips.map((c) => c.y + c.h),
          selChip ? selChip.y + selChip.h : 0);
        banner.style.top = `${Math.max(76, chipBottom + 10)}px`;
      } else {
        banner.style.top = '';
      }
    }
    const remaining = bannerEntries()
      .filter((e) => !dismissedEventEntries.has(e)).length - 1;
    // 同じ件を表示中ならDOMを作り直さない（読み上げの繰り返しと
    // 閉じるボタンのフォーカス喪失を防ぐ。監査2026-12-30）。
    // ただし「あとN件」だけは表示中に増えた分を差分更新する
    if (entry === displayedEventEntry && banner.style.display === 'block') {
      const remEl = banner.querySelector?.('.ph-event-banner-remaining');
      if (remEl) {
        const text = remaining > 0 ? `（あと${remaining}件）` : '';
        if (remEl.textContent !== text) remEl.textContent = text;
      }
      return;
    }
    displayedEventEntry = entry;
    banner.style.display = 'block';
    // ライブ領域は本文だけに寄せ、閉じるボタン名まで読み上げない（項目19）
    banner.innerHTML = `<div class="ph-event-banner-head">
        <span class="ph-event-banner-clock">${esc(entry.clock || '')}</span>
        <span class="ph-event-banner-title">${esc(entry.title || BANNER_TITLES[entry.type] || '')}<span class="ph-event-banner-remaining">${remaining > 0 ? `（あと${remaining}件）` : ''}</span></span>
        <button type="button" id="ph-event-banner-close" aria-label="イベント表示を閉じる">閉じる</button>
      </div>
      <div class="ph-event-banner-body" role="status" aria-live="polite" aria-atomic="true" aria-label="${esc(`${entry.clock || ''} ${entry.title || BANNER_TITLES[entry.type] || ''}。${entry.message || ''}`)}">${esc(entry.message || '')}</div>`;
    const closeBtn = $('ph-event-banner-close');
    if (closeBtn) closeBtn.onclick = () => {
      const hadFocus = document.activeElement === closeBtn;
      dismissedEventEntries.add(entry);
      displayedEventEntry = null;
      renderEventBanner();
      draw();
      // 次件の閉じるボタンへ移すとEnter連打で未読を次々閉じるため、
      // 進行ボタン（終了時はタイトルへ）へ移す（監査2026-12-31）
      if (hadFocus) {
        const next = !$('ph-advance')?.disabled ? $('ph-advance') : $('ph-close');
        next?.focus?.();
      }
    };
  }

  // render()は右パネル各区画のHTMLを置換するため、操作した要素が消えて
  // フォーカスがbodyへ落ちる。識別子を控えて同じ要素へ戻し、消えた場合は
  // 文脈に合う代替（命令確定・選択中中隊・進行ボタン等）へ寄せる（項目19）。
  // 右パネルのスクロール位置も保持し、明示的な先頭戻しは呼び出し側が上書きする
  const FOCUS_DATA_KEYS = [
    ['phUnit', 'data-ph-unit'], ['phWave', 'data-ph-wave'],
    ['phSection', 'data-ph-section'], ['phCandidate', 'data-ph-candidate'],
    ['phMidgetStance', 'data-ph-midget-stance'],
    ['phMidgetTarget', 'data-ph-midget-target']
  ];
  function focusKeyOf(el) {
    if (!el || !root || !root.contains?.(el)) return null;
    if (el.id) return { id: el.id };
    for (const [prop, attr] of FOCUS_DATA_KEYS) {
      const value = el.dataset?.[prop];
      if (value != null) return { prop, attr, value: String(value) };
    }
    return null;
  }
  function findByFocusKey(key) {
    if (!key) return null;
    if (key.id) return $(key.id);
    return [...root.querySelectorAll(`[${key.attr}]`)]
      .find((el) => String(el.dataset?.[key.prop]) === key.value) || null;
  }
  function selectedUnitButton() {
    return [...root.querySelectorAll('[data-ph-unit]')]
      .find((el) => el.dataset.phUnit === selectedUnitId) || null;
  }
  function captureRenderFocus() {
    const aside = $('ph-aside');
    return { key: focusKeyOf(document.activeElement),
      scrollTop: aside ? aside.scrollTop : null };
  }
  function restoreRenderFocus(captured) {
    const aside = $('ph-aside');
    if (aside && captured.scrollTop != null) aside.scrollTop = captured.scrollTop;
    if (!captured.key) return;
    const active = document.activeElement;
    const target = findByFocusKey(captured.key);
    // 既に画面内に残る要素（ヘッダー・地図等）へフォーカスがある場合は
    // 動かさない。ただし無効化された要素は代替へ移す
    if (active && root.contains?.(active) && !active.disabled
      && active === target) return;
    const fallbacks = [];
    if (target && !target.disabled) fallbacks.push(target);
    const keyId = captured.key.id || '';
    if (['ph-inspect-confirm', 'ph-candidates-close'].includes(keyId)
      || captured.key.prop === 'phCandidate') {
      fallbacks.push($('ph-order-apply'), selectedUnitButton());
    }
    if (['ph-inspect-close', 'ph-order-abort'].includes(keyId)) {
      fallbacks.push(selectedUnitButton(), $('ph-order-apply'));
    }
    if (['ph-third-launch', 'ph-third-decline'].includes(keyId)) {
      fallbacks.push($('ph-advance'));
    }
    fallbacks.push(selectedUnitButton(), $('ph-order-apply'),
      root.querySelector?.('[data-ph-section="judgment"]'),
      $('ph-advance'), $('ph-close'));
    const next = fallbacks.find((el) => el && !el.disabled);
    if (next && next !== active) {
      try { next.focus({ preventScroll: true }); } catch (e) { next.focus?.(); }
    }
  }

  function render() {
    if (!root || !state) return;
    const capturedFocus = captureRenderFocus();
    renderEventBanner();
    const phaseEl = $('ph-phase');
    phaseEl.textContent = phaseLabel();
    phaseEl.setAttribute?.('aria-label', `局面: ${phaseLabel()}`);
    const ready = phs().readiness(state);
    const readinessEl = $('ph-readiness');
    readinessEl.textContent = `即応度:${ready.name}`;
    readinessEl.title = `米軍即応度: ${readinessLabel(ready)}`;
    readinessEl.setAttribute?.('aria-label', readinessEl.title);
    const j = phs().judge ? phs().judge(state) : null;
    const scoreEl = $('ph-score');
    scoreEl.textContent = j ? `${j.score}点${state.finished ? ` ${j.rank}` : ''}` : '';
    scoreEl.title = j ? `${state.finished ? '判定' : '戦果見込み'} ${j.score}点（${j.rank}${state.finished ? '' : '水準'}。${scoreThresholdText(j)}）` : '';
    scoreEl.setAttribute?.('aria-label', scoreEl.title);
    const deadline = nextDeadlineInfo();
    const deadlineEl = $('ph-deadline');
    if (deadlineEl) {
      // 横スマホ小（667幅）では「期限:」だけ落として短くする。第何波の
      // 変更・決定かを落とすと「期限〜09:45」だけになり意味が取れない
      // （監査2026-12-31。通知は押して全文表示できるため幅を譲る）
      deadlineEl.textContent = (global.innerWidth || 9999) <= 760
        ? deadline.short.replace(/^期限:/, '')
          .replace(/^第3波決定 (\d+:\d+)〜\d+:\d+$/, '第3波決定$1〜')
        : deadline.short;
      deadlineEl.title = deadline.text;
      deadlineEl.setAttribute?.('aria-label', deadline.text);
      deadlineEl.style.color = deadline.urgent ? '#fca5a5' : '#fbbf24';
      deadlineEl.style.fontWeight = deadline.urgent ? 'bold' : 'normal';
    }
    const adv = $('ph-advance');
    adv.disabled = state.finished;
    adv.textContent = state.finished ? '作戦終了' : '5分進める ▶';
    adv.title = state.finished ? '作戦終了'
      : state.phase === 'midget' ? '5分進める（甲標的侵入）' : '5分進める';
    const mile = $('ph-advance-milestone');
    mile.disabled = state.finished;
    mile.textContent = state.finished ? '作戦終了'
      : state.phase === 'midget' ? '航空まで'
      : state.turn < phs().WAVE2_ENTRY_TURN ? '第2波まで'
        : state.turn < phs().WAVE3_DECISION_START_TURN && !state.thirdWaveDecided
          ? '第3波決定まで' : '判定まで';
    mile.title = state.finished ? '作戦終了'
      : state.phase === 'midget' ? '航空フェーズまで進める'
      : state.turn < phs().WAVE2_ENTRY_TURN ? '第2波到達まで進める'
        : state.turn < phs().WAVE3_DECISION_START_TURN && !state.thirdWaveDecided
          ? '第3波の決定時刻まで進める' : '終了（判定）まで進める';
    adv.setAttribute?.('aria-label', adv.title);
    mile.setAttribute?.('aria-label', mile.title);
    const noticeEl = $('ph-notice');
    // 局面遷移と新着報告（その進行分だけ）を操作通知と並べる。
    // 数ターン前の報告が「直近」として残り続けない形（UI改善項目10）
    // 操作の結果（命令確定等）を先頭に置き、局面遷移・新着報告の長文で
    // 省略表示の外へ押し出されない形にする（監査2026-12-31）
    const noticeText = [
      saveFailed ? '自動保存に失敗しています（この画面を閉じると進行が失われる場合があります）。' : '',
      notice,
      transitionNotice,
      newReportNotice]
      .filter(Boolean).join(' ');
    // 通知はヘッダー内へ統合し、省略表示の全文はtitleに残す（UI改善項目5）。
    // タッチではtitleが読めないため、押すと2行目へ全文を折り返す。
    // 空でも場所を確保し、ボタン位置が跳ねない形にする
    if (!noticeText) noticeExpanded = false;
    root.classList?.toggle('ph-notice-expanded', noticeExpanded);
    noticeEl.setAttribute?.('aria-expanded', String(noticeExpanded));
    noticeEl.style.display = 'block';
    noticeEl.style.visibility = noticeText ? 'visible' : 'hidden';
    noticeEl.textContent = noticeText;
    noticeEl.title = noticeText
      ? `${noticeText}（押すと全文の表示/非表示を切り替えます）` : '';
    noticeEl.setAttribute?.('aria-label', noticeText
      ? `通知: ${noticeText}。押すと全文の表示と非表示を切り替えます`
      : '通知はありません');
    noticeEl.setAttribute?.('tabindex', noticeText ? '0' : '-1');
    // 読み上げはボタンと分けたライブ領域で一度だけ行う（項目19）。
    // 同じ文面の再renderでは書き換えず、繰り返し読み上げを防ぐ
    const noticeLive = $('ph-notice-live');
    if (noticeLive && noticeText) {
      // 同じ文面の操作結果も読み上げ直すため、末尾の不可視差分を切り替える
      noticeLiveToggle = !noticeLiveToggle;
      noticeLive.textContent = noticeText + (noticeLiveToggle ? '\u00a0' : '');
    } else if (noticeLive && noticeLive.textContent) {
      noticeLive.textContent = '';
    }
    // 地図の読み上げ説明へ局面・選択中中隊・現在目標を反映する。
    // 正確な損傷値は含めない（項目19・情報公開範囲）
    const canvasEl = $('ph-canvas');
    if (canvasEl) {
      const selUnit = state.units.find((u) => u.id === selectedUnitId);
      const selText = selUnit
        ? `選択中は第${selUnit.wave}波 ${selUnit.carrier} ${selUnit.roleName}`
          + `（${UNIT_STATUS[selUnit.status] || selUnit.status}）、`
          + `現在目標は${targetName(selUnit.targetId)}です。`
        : '中隊は選ばれていません。';
      canvasEl.setAttribute?.('aria-label',
        `真珠湾周辺の地図。${phaseLabel()}。${selText}`
        + 'ドラッグで移動、2本指のピンチやマウスホイールで拡大縮小できます。'
        + '矢印キーで移動、プラスとマイナスで拡大縮小、0で初期表示、'
        + 'Enterで選択中の中隊の現在目標の確認を開きます。'
        + '病院船ソレースは攻撃対象外です。'
        + '選択中の中隊と現在目標は右パネルにも文字で示されます。');
    }
    $('ph-candidates').innerHTML = inspectedTargetHtml() + (targetCandidates.length
      ? `<div style="border:1px solid #f59e0b;border-radius:5px;padding:6px 8px;background:#1c1206;margin-bottom:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="font-weight:bold;color:#ffd166;">目標の候補（近い順・選ぶとそのまま目標になります）</div>
            <button type="button" id="ph-candidates-close" aria-label="目標候補を閉じる" style="padding:3px 9px;border-radius:4px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">閉じる</button>
          </div>
          <div style="max-height:min(180px,38dvh);overflow-y:auto;">${targetCandidates.map((id) => {
            const ship = state.ships.find((x) => x.id === id && !x.nonTarget);
            const ground = ship ? null
              : [...state.airfields, ...(state.facilities || [])]
                .find((x) => x.id === id);
            if (!ship && !ground) return '';
            const candMark = ship ? torpedoMark(ship) : '';
            const label = ship
              ? `${esc(ship.name)}（${esc(shipKindLabel(ship))}・${esc(coarseShipOptionState(ship))}${candMark ? `・${candMark}` : ''}）`
              : `${esc(ground.name)}（${esc(coarseTargetStateLabel(id))}）`;
            // 確定前に混雑プレビューを出す（中隊詳細と同じ計算・文面）。
            // 狙えない候補では出さず、確定時の拒否理由に任せる
            const candUnit = state.units.find((u) => u.id === selectedUnitId);
            const preview = canChangeOrder(candUnit)
              && !inspectedTargetBlockReason(candUnit, id)
              ? `<span style="display:block;color:#ffd166;margin-top:2px;">${esc(congestionPreviewText(candUnit, id, previewAttackTurn(candUnit)))}</span>`
              : '';
            return `<button type="button" data-ph-candidate="${esc(id)}" style="display:block;width:100%;text-align:left;margin-top:3px;padding:5px 7px;border-radius:4px;background:#123a5c;color:#e8f4ff;border:1px solid #2b5b84;cursor:pointer;">${label}${preview}</button>`;
          }).join('')}</div></div>`
      : '');
    const inspectConfirm = $('ph-inspect-confirm');
    if (inspectConfirm) inspectConfirm.onclick = () => confirmInspectedTarget();
    const inspectClose = $('ph-inspect-close');
    if (inspectClose) inspectClose.onclick = () => closeInspectedTarget();
    const inspectCatalog = $('ph-inspect-catalog');
    if (inspectCatalog) inspectCatalog.onclick = () => {
      global.SolomonCommonUI?.openEncyclopediaLazy?.('ship', `ship:${inspectCatalog.dataset.catalogKey}`, 1941);
    };
    const candidatesClose = $('ph-candidates-close');
    if (candidatesClose) candidatesClose.onclick = () => {
      targetCandidates = [];
      // 候補を閉じたら現在目標の選択表示へ戻す（確認パネルと非対称に
      // しない。監査2026-12-31）
      const unit = state.units.find((u) => u.id === selectedUnitId);
      selectedTargetId = unit ? unit.targetId : null;
      render();
    };
    root.querySelectorAll('[data-ph-candidate]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.phCandidate;
        const unit = state.units.find((u) => u.id === selectedUnitId);
        if (state.finished) {
          notice = '作戦は終了しています。候補は閲覧のみです。';
        } else if (canChangeOrder(unit)) {
          const res = phs().issueOrder(state, unit.id, { targetId: id });
          notice = res.ok
            ? congestionNotice(res.congestion)
              + `${unit.carrier} ${unit.roleName}の目標を${targetName(id)}に指定しました。`
            : res.reason;
          if (res.ok) {
            targetCandidates = [];
            selectedTargetId = id;
            saveGame();
          }
          // 拒否時は候補一覧を維持し、選び直せる形にする（監査2026-12-30）
        } else {
          notice = `目標候補: ${targetName(id)}。${orderBlockReason(unit)}待機中、または飛行場掃射中（掃射1〜2回実施後）の中隊を選ぶと、この候補から目標に指定できます。`;
        }
        render();
      };
    });
    $('ph-judgment').innerHTML = judgmentHtml();
    const resultOpen = $('ph-result-open');
    if (resultOpen) resultOpen.onclick = () => openResultModal();
    $('ph-third-wave').innerHTML = thirdWavePanelHtml();
    const thirdLaunch = $('ph-third-launch');
    if (thirdLaunch) thirdLaunch.onclick = () => {
      const res = phs().decideThirdWave(state, true);
      notice = res.ok ? `第3波${res.aircraft}機の発進を決定しました。` : res.reason;
      if (res.ok) saveGame();
      render();
    };
    const thirdDecline = $('ph-third-decline');
    if (thirdDecline) thirdDecline.onclick = () => {
      const res = phs().decideThirdWave(state, false);
      notice = res.ok ? '第3波は実施しません。' : res.reason;
      if (res.ok) saveGame();
      render();
    };
    $('ph-midget-panel').innerHTML = midgetPanelHtml();
    $('ph-unit-detail').innerHTML = unitDetailPanelHtml();
    $('ph-unit-list').innerHTML = unitListPanelHtml();
    $('ph-target-panel').innerHTML = targetPanelHtml();
    $('ph-log-panel').innerHTML = logPanelHtml();
    applyPanelOrder();
    root.querySelectorAll('[data-ph-section]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.phSection;
        // 作戦の記録の既定値は表示側（13件以上で折りたたみ）と一致させる。
        // ずれていると13件以上で1回目のクリックが開く動作にならない
        const defaults = { midget: state.phase !== 'midget',
          judgment: !state.finished, target: true, log: false,
          timeline: Boolean(state.finished && phs().eventTimeline
            && phs().eventTimeline(state).length > 12) };
        sectionOverrides[id] = !sectionCollapsed(id, defaults[id]);
        render();
      };
    });
    root.querySelectorAll('[data-ph-wave]').forEach((btn) => {
      btn.onclick = () => {
        activeWave = Number(btn.dataset.phWave);
        render();
      };
      // 波タブの矢印キー操作（項目19）。左右で波を切り替え、フォーカスも
      // 新しいタブへ移す（render後のフォーカス復元が同じ波のタブへ戻す）。
      // Home/Endは最初/最後の波
      btn.addEventListener?.('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        const waves = [1, 2, 3]
          .filter((wave) => state.units.some((u) => u.wave === wave));
        const idx = waves.indexOf(Number(btn.dataset.phWave));
        let next = null;
        if (e.key === 'ArrowRight') next = waves[(idx + 1) % waves.length];
        else if (e.key === 'ArrowLeft') {
          next = waves[(idx - 1 + waves.length) % waves.length];
        } else if (e.key === 'Home') next = waves[0];
        else if (e.key === 'End') next = waves[waves.length - 1];
        if (next == null) return;
        e.preventDefault?.();
        activeWave = next;
        render();
        $(`ph-wave-tab-${next}`)?.focus?.();
      });
    });
    const unitBtns = [...root.querySelectorAll('[data-ph-unit]')];
    unitBtns.forEach((btn, idx) => {
      btn.onclick = () => selectUnit(btn.dataset.phUnit);
      btn.addEventListener?.('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        let next = null;
        if (e.key === 'ArrowDown') next = unitBtns[(idx + 1) % unitBtns.length];
        else if (e.key === 'ArrowUp') next = unitBtns[(idx - 1 + unitBtns.length) % unitBtns.length];
        else if (e.key === 'Home') next = unitBtns[0];
        else if (e.key === 'End') next = unitBtns[unitBtns.length - 1];
        if (!next) return;
        e.preventDefault?.();
        unitBtns.forEach((b) => b.setAttribute?.('tabindex', b === next ? '0' : '-1'));
        next.focus?.();
      });
    });
    root.querySelectorAll('[data-ph-midget-stance]').forEach((sel) => {
      sel.onchange = () => applyMidgetOrder(sel.dataset.phMidgetStance, { stance: sel.value });
    });
    root.querySelectorAll('[data-ph-midget-target]').forEach((sel) => {
      sel.onchange = () => applyMidgetOrder(sel.dataset.phMidgetTarget, { targetId: sel.value });
    });
    const applyBtn = $('ph-order-apply');
    if (applyBtn) {
      // 混雑プレビューは目標・攻撃時刻の変更で即時更新する（項目8残り）
      const updateCongestionPreview = () => {
        const unit = state.units.find((u) => u.id === selectedUnitId);
        const el = $('ph-order-congestion');
        if (unit && el) {
          const turnValue = Number($('ph-order-turn').value);
          const targetId = $('ph-order-target').value || unit.targetId;
          el.textContent = congestionPreviewText(unit, targetId,
            Number.isFinite(turnValue) && turnValue > 0 ? turnValue : unit.attackTurn);
          // 掃射中は現在目標が戦闘不能だとエンジンが拒否するため、
          // 確定前に理由を出し確定ボタンを無効化する（待機中は時刻変更可）
          const block = isMidStrafe(unit)
            ? inspectedTargetBlockReason(unit, targetId) : '';
          if (block) el.textContent = block;
          applyBtn.disabled = Boolean(block);
        }
      };
      $('ph-order-target').onchange = updateCongestionPreview;
      $('ph-order-turn').onchange = updateCongestionPreview;
      updateCongestionPreview();
      applyBtn.onclick = () => {
        // 現在目標が戦闘不能でも、同一目標の時刻のみ変更はUIで弾かず
        // エンジンへ通す（攻撃時点の振り替え案内は混雑プレビューどおり）
        const turnValue = Number($('ph-order-turn').value);
        const res = phs().issueOrder(state, selectedUnitId, {
          targetId: $('ph-order-target').value,
          attackTurn: Number.isFinite(turnValue) && turnValue > 0 ? turnValue : undefined
        });
        notice = res.ok
          ? congestionNotice(res.congestion) + '命令を確定しました。'
          : res.reason;
        if (res.ok) {
          // 確認パネル・候補一覧が開いている間はそちらの▶表示を優先する
          if (!inspectedTargetId && !targetCandidates.length) {
            selectedTargetId = $('ph-order-target').value;
          }
          saveGame();
        }
        render();
      };
      const abortBtn = $('ph-order-abort');
      if (abortBtn) {
        abortBtn.onclick = () => {
          const res = phs().issueOrder(state, selectedUnitId, { abort: true });
          notice = res.ok ? '機銃掃射を中止し、帰還に入りました。' : res.reason;
          if (res.ok) saveGame();
          render();
        };
      }
    }
    restoreRenderFocus(capturedFocus);
    draw();
  }

  function applyMidgetOrder(midgetId, order) {
    const res = phs().issueMidgetOrder(state, midgetId, order);
    if (res.ok) {
      const midget = (state.midgets || []).find((m) => m.id === midgetId);
      const stanceName = phs().MIDGET_STANCES[res.stance]?.name || res.stance;
      const tgt = state.ships.find((s) => s.id === res.targetId);
      const tgtState = tgt && ['sunk', 'capsized', 'disabled', 'escaped'].includes(tgt.status)
        ? `（${SHIP_STATUS[tgt.status] || tgt.status}）` : '';
      notice = `${midget ? midget.name : '甲標的'}の命令を変更しました`
        + `（姿勢: ${stanceName}、目標艦: ${targetName(res.targetId)}${tgtState}）。`;
    } else {
      notice = res.reason;
    }
    if (res.ok) saveGame();
    render();
  }

  // 「最初から」の確認と実行（ヘッダー・結果判定画面で共用）。
  // 実行したら true、キャンセルしたら false を返す
  async function restartWithConfirm() {
    const ok = global.confirmDialog
      ? await global.confirmDialog('真珠湾攻撃シナリオを最初（甲標的の湾内侵入）からやり直しますか？進行中の作戦は破棄されます。')
      : true;
    if (!ok) return false;
    clearSaved();
    startNew();
    return true;
  }

  function startNew() {
    closeResultModal(false);
    state = phs().createState({ seed: (Date.now() % 2147483647) || 19411207 });
    selectedUnitId = state.units[0]?.id || null;
    selectedTargetId = state.units[0]?.targetId || null;
    targetCandidates = [];
    inspectedTargetId = null;
    sectionOverrides = {};
    activeWave = null;
    dismissedEventEntries = new Set();
    displayedEventEntry = null;
    transitionNotice = '';
    newReportNotice = '';
    noticeExpanded = false;
    panelOpen = true;
    applyPanelState();
    view = initialViewForPhase(state.phase);
    notice = '甲標的5隻が湾口へ接近中です。姿勢と目標艦を指定し、5分ずつ進めてください。飛行中隊の攻撃計画もこの間に変更できます。';
    saveGame();
    render();
  }

  // 再開時は発火済みイベントのバナーを再表示しない（戦況報告には残る）
  function markEventBannerSeen() {
    dismissedEventEntries = new Set(bannerEntries());
    displayedEventEntry = null;
  }

  function open(options) {
    const opts = options || {};
    if (!phs() || !phm()) return false;
    if (!root || (document.body && document.body.contains && !document.body.contains(root))) buildDom();
    onCloseCallback = typeof opts.onClose === 'function' ? opts.onClose : null;
    const wasOpen = root.style.display !== 'none' && screenInerted.length > 0;
    if (!wasOpen) {
      const active = document.activeElement;
      screenReturnFocus = active && active !== document.body
        && !root.contains?.(active) ? active : null;
      // 背後の画面をTab・読み上げ対象から外す。wikiモーダルは
      // 「遊び方」から開くため除外する（監査2026-12-31 項目19）
      screenInerted = [...(document.body?.children || [])]
        .filter((el) => el !== root && el.id !== 'wiki-modal' && !el.inert);
      for (const el of screenInerted) el.inert = true;
    }
    root.style.display = 'flex';
    const saved = opts.fresh ? null : loadSaved();
    if (saveFailed && state && !opts.fresh) {
      markEventBannerSeen();
      transitionNotice = '';
      newReportNotice = '';
      noticeExpanded = false;
      panelOpen = true;
      applyPanelState();
      view = view || initialViewForPhase(state.phase);
      notice = '自動保存に失敗していたため、画面上の進行をそのまま再開しました。';
      render();
    } else if (saved) {
      state = saved;
      selectedUnitId = state.units[0]?.id || null;
      selectedTargetId = state.units[0]?.targetId || null;
      targetCandidates = [];
      inspectedTargetId = null;
      // 折りたたみ・表示中の波は前回の表示から持ち越さない
      // （終了判定が閉じたまま再開する等。監査2026-12-30）
      sectionOverrides = {};
      activeWave = null;
      markEventBannerSeen();
      transitionNotice = '';
      newReportNotice = '';
      noticeExpanded = false;
      panelOpen = true;
      applyPanelState();
      view = initialViewForPhase(state.phase);
      notice = saved.finished
        ? '終了した真珠湾作戦の判定を表示しています。もう一度遊ぶ場合は「最初から」を押してください。'
        : '保存されていた真珠湾作戦を再開しました。最初から始める場合は「最初から」を押してください。';
      render();
    } else {
      startNew();
      if (lastLoadUnreadable && !opts.fresh) {
        notice = '保存されていた真珠湾作戦のデータを読み込めなかったため、最初から開始しました。';
        render();
      }
    }
    // 終了済み作戦の再開でも結果判定画面を開く（閉じれば地図と右パネルで閲覧できる）
    if (state && state.finished) openResultModal();
    // 表示直後のレイアウト確定後にもう一度描き、初回描画時の
    // canvas実寸が未確定でも地図が画面内に収まるようにする
    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(() => draw());
    }
    if (!wasOpen && !isResultModalOpen()) {
      const dest = !$('ph-advance')?.disabled ? $('ph-advance') : $('ph-close');
      try { dest?.focus({ preventScroll: true }); } catch (e) { dest?.focus?.(); }
    }
    return true;
  }
  function close() {
    closeResultModal(false);
    if (root) root.style.display = 'none';
    for (const el of screenInerted) el.inert = false;
    screenInerted = [];
    const target = screenReturnFocus;
    screenReturnFocus = null;
    if (target && target.isConnected !== false && !target.disabled) {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus?.(); }
    }
    if (onCloseCallback) onCloseCallback();
  }

  global.SolomonPearlHarborUI = Object.freeze({
    open, close,
    getState: () => state,
    getView: () => view,
    isPanelOpen: () => panelOpen,
    isOpen: () => Boolean(root && root.style.display !== 'none'),
    isResultModalOpen
  });
})(typeof window !== 'undefined' ? window : globalThis);
