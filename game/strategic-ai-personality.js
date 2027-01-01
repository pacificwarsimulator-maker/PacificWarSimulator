// AI人格・学習・士気: game/strategic-ai.js から切り出し（2026-12-30 巨大ファイル分割）。
// 読み込み順: strategic-ai.js の前、戦略ページのみ（戦術ページは strategic-ai 自体を
// 読まず、戦術AIの個性は従来どおり中立フォールバック。本モジュール単独では
// 個性は変わらないが、strategic-ai 本体とセットで広げないため戦術へは入れない）。
// strategic-ai 側は読み込み時の分割代入で同一参照を受け取り、従来の公開API名
// （SolomonStrategicAI.aiPersonality 等）を維持する（本ファイルの同梱が欠けると
// strategic-ai 自体が読み込めないため、push時の同梱確認が必須）。
// 依存は rngRandom・getLogi・getWorld のみ。rngRandom は切り出し元と同じ
// 読み込み時捕捉（SolomonRng.randomOrFallback、状態は関数内部で動的）、
// getLogi・getWorld は呼び出し時に解決する。
// ロジック自体は切り出し前と逐語同一で、動作・バランスは不変。
(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};

  // AI人間らしさ第1段階（2026-12-27）: 国家個性パラメータ13個。
  // 能力値ではなく評価の重み・推定の偏り・判断の揺れ・反応遅延へ掛ける。
  // 値は試作第2版（docs/ai-human-like-prototype-2026-12-27.md）の表に従い、
  // 年代アンカーで補間する。学習速度は第2段階（学習補正）で使う。
  // 引数順: 攻勢意欲, 決戦志向, 分散傾向, 補給配慮, 過信, 慎重さ,
  // 反応遅延(ターン), 連携, 学習速度, 象徴固執, 資源執着, 本土防衛, 維持固執
  const AI_PERSONALITY_KEYS = ['aggression', 'decisive', 'dispersion', 'logisticsCare',
    'overconfidence', 'caution', 'reactionDelay', 'coordination', 'learningRate',
    'prestige', 'resource', 'homeland', 'holdfast'];
  const pers13 = (...v) => Object.fromEntries(AI_PERSONALITY_KEYS.map((k, i) => [k, v[i]]));
  // 中立は「個性なし」: 反応遅延0・判断の揺れなし（scale 0で確定選択）。
  // 委任・同盟スケーリングでは遅延も偏差として比例縮小される。
  const AI_PERSONALITY_NEUTRAL = pers13(0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0);

  // 国家別AIドクトリン（重点目標海域・重点艦種・軍拡積極度・国家個性）
  const AI_FACTION_DOCTRINES = {
    US: {
      priorityZones: ['zone_central_pacific', 'zone_solomons', 'zone_coral_sea', 'zone_marshalls', 'zone_marianas', 'zone_philippines', 'zone_south_pacific'],
      shipPriority: ['CV', 'CVL', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'],
      desiredFleetCount: 6,
      mobilizationYear: 1940,
      personality: [[1938, pers13(-.30,.15,-.20,.45,-.15,.55,2.2,0,.80,.10,.05,-.05,-.10)], [1942, pers13(.25,.30,-.30,.65,-.10,.30,1.5,.35,.95,.20,.10,-.10,-.20)], [1944, pers13(.65,.45,-.10,.80,.20,.10,.6,.75,.95,.25,.15,0,-.25)]]
    },
    UK: {
      priorityZones: ['zone_malacca', 'zone_indian_ocean', 'zone_south_china_sea', 'zone_java_sea'],
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'TP'],
      desiredFleetCount: 4,
      mobilizationYear: 1939,
      // 英国テンポ（2027-01-01検証）: 1941年は欧州優先・連携未整備で遅く、
      // 1944年はSEAC・第14軍の指揮と空輸補給が整い攻勢へ転じるが、資源制約で
      // 米国1944年より一段抑える。テンポ4項目以外は1942年値を維持する。
      personality: [[1941, pers13(-.10,.25,.10,.35,.20,.50,2.0,.05,.65,.75,.35,.40,.45)], [1942, pers13(-.05,.25,.10,.40,.20,.50,1.7,.25,.65,.75,.35,.40,.45)], [1944, pers13(.30,.25,.10,.70,.20,.50,1.0,.60,.65,.75,.35,.40,.45)]]
    },
    NL: {
      priorityZones: ['zone_java_sea', 'zone_malacca', 'zone_timor_sea'],
      shipPriority: ['CL', 'DD', 'SS', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1940,
      personality: [[1942, pers13(-.20,.10,.50,.10,.15,.30,2.0,-.55,.40,.40,.80,.65,.30)]]
    },
    AU: {
      priorityZones: ['zone_coral_sea', 'zone_solomons', 'zone_tasman', 'zone_timor_sea', 'zone_south_pacific'],
      shipPriority: ['CA', 'CL', 'DD', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1939,
      // 豪州テンポ: 1942年本土危機の後は攻勢参加が進む（テンポ項目のみ）。
      personality: [[1941, pers13(.05,.15,.25,.30,.10,.35,1.2,.40,.65,.25,.10,.85,.25)], [1942, pers13(.25,.15,.25,.35,.10,.25,.9,.55,.65,.25,.10,.85,.25)], [1944, pers13(.35,.15,.25,.55,.10,.20,.7,.70,.65,.25,.10,.85,.25)]]
    },
    CN: {
      priorityZones: ['zone_east_china_sea', 'zone_yellow_sea', 'zone_china_inland'],
      shipPriority: ['CL', 'PB', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1937,
      personality: [[1942, pers13(.20,.45,.55,-.35,.25,.30,2.2,-.70,.45,.70,.20,.75,.30)]]
    },
    CCP: {
      priorityZones: ['zone_china_inland'],
      shipPriority: [],
      desiredFleetCount: 0,
      mobilizationYear: 1937,
      personality: [[1942, pers13(-.45,-.40,.30,.25,-.25,.70,1.7,-.20,.60,-.35,.10,.70,-.30)]]
    },
    MAN: {
      priorityZones: ['zone_yellow_sea', 'zone_manchuria'],
      shipPriority: ['TP', 'PB', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1937,
      personality: [[1942, pers13(-.55,-.35,.10,-.15,-.10,.65,1.7,0,.20,.20,.45,.55,.30)]]
    },
    TH: {
      priorityZones: ['zone_gulf_of_thailand', 'zone_south_china_sea', 'zone_malacca'],
      shipPriority: ['CL', 'DD', 'PB', 'TP'],
      desiredFleetCount: 2,
      mobilizationYear: 1940,
      personality: [[1942, pers13(-.45,-.50,-.25,.30,-.15,.75,1.4,-.10,.50,.10,.15,.90,.20)]]
    },
    DE: {
      priorityZones: ['zone_indian_ocean', 'zone_malacca'],
      shipPriority: ['SS', 'CA'],
      desiredFleetCount: 2,
      mobilizationYear: 1939,
      personality: [[1942, pers13(.30,-.25,.45,-.10,.35,-.05,1.2,-.35,.55,.25,.30,-.20,0)]]
    },
    IT: {
      priorityZones: ['zone_indian_ocean'],
      shipPriority: ['SS', 'CL', 'DD'],
      desiredFleetCount: 2,
      mobilizationYear: 1940,
      personality: [[1942, pers13(.10,-.25,.45,-.10,.35,-.05,1.2,-.35,.35,.25,.30,-.20,0)]]
    },
    SU: {
      priorityZones: ['zone_sea_of_japan', 'zone_kurils'],
      shipPriority: ['CL', 'DD', 'SS', 'CA', 'TP'],
      desiredFleetCount: 3,
      mobilizationYear: 1941,
      personality: [[1941, pers13(-.15,.15,-.15,.20,.30,.40,2.4,-.50,.40,.50,.30,.70,.55)], [1942, pers13(-.15,.15,-.15,.20,.30,.40,2.4,-.50,.55,.50,.30,.70,.55)], [1944, pers13(-.15,.15,-.15,.20,.30,.40,2.4,-.50,.60,.50,.30,.70,.55)], [1945, pers13(.80,.65,-.40,.50,.40,-.05,.8,.40,.70,.50,.35,.40,.35)]]
    },
    FR: {
      priorityZones: ['zone_south_china_sea', 'zone_gulf_of_thailand'],
      shipPriority: ['CL', 'DD', 'PB'],
      desiredFleetCount: 2,
      mobilizationYear: 1939,
      personality: [[1942, pers13(-.75,-.15,.40,.15,.10,.80,2.6,-.55,.25,.45,.40,.65,.55)]]
    },
    JP: {
      priorityZones: ['zone_east_china_sea', 'zone_south_china_sea', 'zone_marianas', 'zone_carolines', 'zone_solomons'],
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'],
      desiredFleetCount: 6,
      mobilizationYear: 1937,
      personality: [[1938, pers13(.45,.55,.35,-.35,.35,-.15,.9,-.20,.30,.35,.55,.45,.50)], [1942, pers13(.70,.75,.45,-.35,.60,-.35,.9,-.20,.35,.45,.85,.35,.70)], [1944, pers13(.30,.55,.30,-.20,.30,.25,1.1,-.10,.35,.45,.80,.80,.85)]]
    }
  };


  // AI人間らしさ第2段階（2026-12-27）: 学習（失敗・成功の記憶）。
  // 学習状態は陣営ごとに state.aiLearning[side] へ保持する。入力は自軍の
  // 作戦結果・自軍損害・自軍の戦訓取得だけを使い、敵の真値は読まない。
  // 成功で勢い（momentum）が上がり過信・攻勢意欲が少し増え、失敗・損害で
  // 慎重さ・補給配慮・連携が少し増えて分散・反応遅延が少し減る。
  // 補正量には上限があり年代アンカーの個性（国らしさ）を消しすぎない。
  // 時間経過で勢いは約60ターン、補正は約240ターンの半減期で薄れる。
  // 学習更新は決定的で乱数を消費しない（セーブ＆ロードで引き直せない）。
  const AI_LEARNING_CAPS = { caution: 0.28, logistics: 0.28, coordination: 0.22, dispersion: -0.18 };
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  function normalizeAiLearningEntry(raw, turn = 1) {
    const e = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    return {
      momentum: clampNum(e.momentum, -1, 1),
      caution: clampNum(e.caution, 0, AI_LEARNING_CAPS.caution),
      logistics: clampNum(e.logistics, 0, AI_LEARNING_CAPS.logistics),
      coordination: clampNum(e.coordination, 0, AI_LEARNING_CAPS.coordination),
      dispersion: clampNum(e.dispersion, AI_LEARNING_CAPS.dispersion, 0),
      wins: Math.min(100000, Math.max(0, Math.round(Number.isFinite(e.wins) ? e.wins : 0))),
      losses: Math.min(100000, Math.max(0, Math.round(Number.isFinite(e.losses) ? e.losses : 0))),
      lastTurn: Math.max(0, Math.min(turn, Math.round(Number.isFinite(e.lastTurn) ? e.lastTurn : turn))),
      seenSunk: Number.isFinite(e.seenSunk) ? Math.max(0, Math.round(e.seenSunk)) : null,
      seenDoctrines: Number.isFinite(e.seenDoctrines) ? Math.max(0, Math.round(e.seenDoctrines)) : null,
      seenDoctrineKeys: Array.isArray(e.seenDoctrineKeys)
        ? [...new Set(e.seenDoctrineKeys.filter((k) => typeof k === 'string'))].slice(0, 200) : null,
      seenBaseOwners: (e.seenBaseOwners && typeof e.seenBaseOwners === 'object' && !Array.isArray(e.seenBaseOwners))
        ? Object.fromEntries(Object.entries(e.seenBaseOwners)
          .filter(([k, v]) => typeof k === 'string' && typeof v === 'string').slice(0, 500)) : null
    };
  }
  function aiLearningEntry(state, side, create = false) {
    if (!state || !side) return null;
    if (!state.aiLearning || typeof state.aiLearning !== 'object' || Array.isArray(state.aiLearning)) {
      if (!create) return null;
      state.aiLearning = {};
    }
    if (!state.aiLearning[side] || typeof state.aiLearning[side] !== 'object'
      || Array.isArray(state.aiLearning[side])) {
      if (!create) return null;
      state.aiLearning[side] = normalizeAiLearningEntry(null, state.currentTurn || 1);
    } else {
      // 部分・異常エントリは取得時に補完する（NaN汚染の固定化防止。監査2026-12-27）
      const turn = state.aiLearningTurnBase ?? state.currentTurn ?? 1;
      Object.assign(state.aiLearning[side],
        normalizeAiLearningEntry(state.aiLearning[side], turn));
    }
    return state.aiLearning[side];
  }
  // 年代アンカーの素の個性（学習補正・スケーリング前）
  function aiBasePersonality(side, year) {
    const anchors = AI_FACTION_DOCTRINES[side]?.personality;
    if (!anchors?.length) return null;
    if (year <= anchors[0][0]) return { ...anchors[0][1] };
    if (year >= anchors[anchors.length - 1][0]) return { ...anchors[anchors.length - 1][1] };
    for (let i = 1; i < anchors.length; i++) {
      if (year <= anchors[i][0]) {
        const [y0, p0] = anchors[i - 1], [y1, p1] = anchors[i];
        const t = (year - y0) / Math.max(1, y1 - y0);
        return Object.fromEntries(AI_PERSONALITY_KEYS.map((k) => [k, p0[k] + (p1[k] - p0[k]) * t]));
      }
    }
    return { ...anchors[anchors.length - 1][1] };
  }
  // 学習補正を素の個性へ適用する（スケーリング前。委任・同盟では
  // 偏差スケーリングの内側で効くためミス幅も学習分だけ抑えられる）。
  function applyAiLearning(base, state, side) {
    const entry = aiLearningEntry(state, side);
    if (!entry) return { ...base, learningMomentum: 0 };
    const turn = state?.aiLearningTurnBase ?? state?.currentTurn ?? 1;
    const dt = Math.max(0, turn - (entry.lastTurn || turn));
    const momentum = clampNum(entry.momentum, -1, 1) * Math.pow(0.5, dt / 60);
    const fade = Math.pow(0.5, dt / 240);
    const out = { ...base };
    // 勝敗連動: 連勝で過信・攻勢意欲が増え推定が過小寄りになり、
    // 連敗で過信が減って推定が過大寄りになる（aiEstimateBiasMul へ1回だけ効く）
    out.overconfidence = clampNum(out.overconfidence + momentum * 0.18, -1, 1);
    out.aggression = clampNum(out.aggression + momentum * 0.10, -1, 1);
    out.caution = clampNum(out.caution + clampNum(entry.caution, 0, AI_LEARNING_CAPS.caution) * fade, -1, 1);
    out.logisticsCare = clampNum(out.logisticsCare + clampNum(entry.logistics, 0, AI_LEARNING_CAPS.logistics) * fade, -1, 1);
    out.coordination = clampNum(out.coordination + clampNum(entry.coordination, 0, AI_LEARNING_CAPS.coordination) * fade, -1, 1);
    out.dispersion = clampNum(out.dispersion + clampNum(entry.dispersion, AI_LEARNING_CAPS.dispersion, 0) * fade, -1, 1);
    if (out.reactionDelay > 0) {
      out.reactionDelay = Math.max(0.4, out.reactionDelay
        - clampNum(entry.coordination, 0, AI_LEARNING_CAPS.coordination) * fade * 0.8);
    }
    out.learningMomentum = momentum;
    return out;
  }
  // 学習イベントの記録。kind: success / failure / loss / supplyFailure / doctrine。
  // 学習速度が高い国ほど1回の経験で大きく動き、上限へ漸近する。
  function recordAiLearning(state, side, kind, magnitude = 1) {
    if (!state || !side || state.aiPersonalityDisabled) return null;
    if (!['success', 'failure', 'loss', 'supplyFailure', 'doctrine'].includes(kind)) return null;
    if (!Number.isFinite(magnitude) || magnitude <= 0) return null;
    const entry = aiLearningEntry(state, side, true);
    const turn = state.currentTurn || 1;
    // 経過時間ぶんを先に薄めてから記録する（古い補正を引きずらない）
    const dt = Math.max(0, turn - (entry.lastTurn || turn));
    if (dt > 0) {
      entry.momentum *= Math.pow(0.5, dt / 60);
      const fade = Math.pow(0.5, dt / 240);
      entry.caution *= fade; entry.logistics *= fade;
      entry.coordination *= fade; entry.dispersion *= fade;
    }
    entry.lastTurn = turn;
    const lr = clampNum(aiBasePersonality(side, state.eraYear || 1942)?.learningRate ?? 0.5, 0, 1);
    const rate = (0.25 + 0.75 * lr) * clampNum(magnitude, 0, 2);
    const toward = (cur, cap, k) => cur + (cap - cur) * Math.min(1, k * rate);
    if (kind === 'success') {
      entry.momentum = toward(entry.momentum, 1, 0.18);
      // 成功からも手順習熟として小さく学ぶ（敗北だけが組織改善になる
      // 非対称性の緩和。歴史考証2026-12-27）
      entry.coordination = toward(entry.coordination, AI_LEARNING_CAPS.coordination, 0.04);
      entry.logistics = toward(entry.logistics, AI_LEARNING_CAPS.logistics, 0.03);
      entry.wins += 1;
    } else if (kind === 'doctrine') {
      // 戦訓接続: 戦訓自体の具体的効果との二重取りを抑え、個性補正は
      // 小さめにし勢いは上げない（歴史考証2026-12-27）
      entry.coordination = toward(entry.coordination, AI_LEARNING_CAPS.coordination, 0.07);
      entry.logistics = toward(entry.logistics, AI_LEARNING_CAPS.logistics, 0.05);
      entry.caution = toward(entry.caution, AI_LEARNING_CAPS.caution, 0.03);
      entry.dispersion = toward(entry.dispersion, AI_LEARNING_CAPS.dispersion, 0.04);
    } else if (kind === 'failure' || kind === 'loss' || kind === 'supplyFailure') {
      const k = kind === 'failure' ? 1 : kind === 'supplyFailure' ? 0.7 : 0.55;
      entry.momentum = toward(entry.momentum, -1, 0.22 * k);
      entry.caution = toward(entry.caution, AI_LEARNING_CAPS.caution, 0.16 * k);
      entry.logistics = toward(entry.logistics, AI_LEARNING_CAPS.logistics,
        (kind === 'supplyFailure' ? 0.22 : 0.12) * k);
      // 輸送船喪失は補給配慮を主とし、連携・分散の改善は控えめにする
      entry.coordination = toward(entry.coordination, AI_LEARNING_CAPS.coordination,
        kind === 'failure' ? 0.05 : kind === 'loss' ? 0.03 : 0.02);
      entry.dispersion = toward(entry.dispersion, AI_LEARNING_CAPS.dispersion,
        kind === 'failure' ? 0.08 : kind === 'loss' ? 0.05 : 0.03);
      entry.losses += 1;
    }
    entry.momentum = clampNum(entry.momentum, -1, 1);
    // 士気（第3段階）: 学習と同じ自軍結果を短期の勢いへも反映する。
    // 学習は長期の個性変化、士気は約12ターンの半減期で薄れる短期分。
    recordAiMorale(state, side, kind, magnitude);
    return entry;
  }
  // 自軍損害（沈没記録の増加）と戦訓取得の増加を検出して学習へ記録する。
  // 初回観測時は現在数を基準として記録するだけにし、旧セーブや初期戦訓で
  // 遡って学習させない。同じターンの再呼び出しでも二重記録しない。
  function observeAiLearning(state) {
    if (!state) return;
    // 戦略側で沈んだ艦を台帳へ同期してから差分を見る（監査2026-12-27）
    getLogi().syncSunkShipRecords?.(state);
    const disabled = Boolean(state.aiPersonalityDisabled);
    const sides = getLogi().ALL_FACTIONS || Object.keys(AI_FACTION_DOCTRINES);
    const shipApi = global.SolomonShips;
    sides.forEach((side) => {
      const entry = aiLearningEntry(state, side, true);
      const sunk = (state.sunkShipRecords || []).filter((r) => r?.owner === side);
      if (disabled || entry.seenSunk === null || entry.seenSunk === undefined) {
        // 無効化中も基準だけ追随させ、再有効化時の一括バーストを防ぐ
        entry.seenSunk = sunk.length;
      } else if (sunk.length > entry.seenSunk) {
        let mag = 0, supplyMag = 0;
        sunk.slice(entry.seenSunk).forEach((r) => {
          const role = shipApi?.SHIP_CLASSES?.[r?.ship?.classKey]?.role || '';
          if (['TP', 'AO', 'AF', 'LSV', 'APD'].includes(role)) supplyMag += 0.8;
          else if (['CV', 'CVL', 'CVE', 'BB'].includes(role)) mag += 1.2;
          else mag += 0.5;
        });
        entry.seenSunk = sunk.length;
        if (mag > 0) recordAiLearning(state, side, 'loss', Math.min(2, mag));
        if (supplyMag > 0) recordAiLearning(state, side, 'supplyFailure', Math.min(2, supplyMag));
      } else if (sunk.length < entry.seenSunk) {
        entry.seenSunk = sunk.length; // 記録整理で減った場合は基準だけ追随
      }
      // 防御側敗北・拠点喪失（2027-01-01）: 自軍拠点が同盟でない相手へ
      // 移った事実だけを学ぶ。自軍の所有変化は自軍が知り得る情報で、敵の
      // 真値は読まない。占領側の侵攻成功とは別陣営の記録。複数喪失は
      // ターン集約して上限1.0に抑え、初回・旧セーブ・無効化中は基準のみ。
      const owners = {};
      // 自軍所有分だけ保持する（セーブ肥大と改竄キーの押し出し防止。監査2027-01-01）
      (state.bases || []).forEach((b) => { if (b?.id && b.owner === side) owners[b.id] = side; });
      if (disabled || !entry.seenBaseOwners) {
        entry.seenBaseOwners = owners;
      } else {
        let lossMag = 0;
        (state.bases || []).forEach((b) => {
          if (!b?.id || entry.seenBaseOwners[b.id] !== side || b.owner === side) return;
          if (b.owner === 'NEUTRAL' || getLogi().isAlliedFaction?.(b.owner, side)) return;
          // 平和的・脚本的移転は防御敗北に数えず、交戦相手への喪失だけ学ぶ
          const atWar = global.SolomonHistorical?.isWarPair
            ? global.SolomonHistorical.isWarPair(side, b.owner, state)
            : getLogi().areFactionsAtWar?.(side, b.owner, state.eraYear || 1935, state.eraMonth || 1);
          if (!atWar) return;
          lossMag += (b.tier || 3) <= 1 ? 0.7 : (b.tier || 3) === 2 ? 0.55 : 0.35;
        });
        entry.seenBaseOwners = owners;
        if (lossMag > 0) recordAiLearning(state, side, 'failure', Math.min(1, lossMag));
      }
      // 戦訓は件数でなくキー集合の差分で見る（減って再取得しても二重に学ばない）
      const docKeys = [...new Set((state.factions?.[side]?.unlockedDoctrines || [])
        .filter((k) => typeof k === 'string'))];
      if (disabled || !Array.isArray(entry.seenDoctrineKeys)) {
        entry.seenDoctrineKeys = docKeys;
        entry.seenDoctrines = docKeys.length;
      } else {
        const seen = new Set(entry.seenDoctrineKeys);
        const fresh = docKeys.filter((k) => !seen.has(k));
        entry.seenDoctrineKeys = [...new Set([...entry.seenDoctrineKeys, ...docKeys])].slice(0, 200);
        entry.seenDoctrines = docKeys.length;
        if (fresh.length) recordAiLearning(state, side, 'doctrine', Math.min(2, fresh.length));
      }
    });
  }

  // AI人間らしさ第3段階（2026-12-27）: 疲労と士気。指揮官は入れない
  // （ユーザーの決定）。状態は陣営ごとに state.aiCondition[side] へ保持する。
  // 疲労は自軍艦隊・航空部隊の作戦継続率から上がり、帰投・休養で回復する。
  // 士気は自軍の勝敗・損害で短期に動き、約12ターンの半減期で薄れる
  // （第2段階の学習＝長期の個性変化とは分ける）。入力は自軍のものだけで、
  // 敵の真値は読まない。更新は決定的で乱数を消費しない。
  function normalizeAiConditionEntry(raw, turn = 1) {
    const e = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    return {
      fatigue: clampNum(e.fatigue, 0, 1),
      morale: clampNum(e.morale, -1, 1),
      lastTurn: Math.max(0, Math.min(turn, Math.round(Number.isFinite(e.lastTurn) ? e.lastTurn : turn))),
      fatigueTurn: Math.max(0, Math.min(turn, Math.round(Number.isFinite(e.fatigueTurn) ? e.fatigueTurn : turn))),
      seenWins: Number.isFinite(e.seenWins) ? Math.max(0, Math.round(e.seenWins)) : null,
      seenLosses: Number.isFinite(e.seenLosses) ? Math.max(0, Math.round(e.seenLosses)) : null
    };
  }
  function aiConditionEntry(state, side, create = false) {
    if (!state || !side) return null;
    if (!state.aiCondition || typeof state.aiCondition !== 'object' || Array.isArray(state.aiCondition)) {
      if (!create) return null;
      state.aiCondition = {};
    }
    if (!state.aiCondition[side] || typeof state.aiCondition[side] !== 'object'
      || Array.isArray(state.aiCondition[side])) {
      if (!create) return null;
      state.aiCondition[side] = normalizeAiConditionEntry(null, state.currentTurn || 1);
    } else {
      const turn = state.aiConditionTurnBase ?? state.currentTurn ?? 1;
      Object.assign(state.aiCondition[side],
        normalizeAiConditionEntry(state.aiCondition[side], turn));
    }
    return state.aiCondition[side];
  }
  // 士気の記録。kind は学習と同じ success / failure / loss / supplyFailure。
  // 戦訓取得（doctrine）は士気を動かさない。
  function recordAiMorale(state, side, kind, magnitude = 1) {
    if (!state || !side || state.aiPersonalityDisabled) return null;
    const k = { success: 0.30, failure: -0.35, loss: -0.20, supplyFailure: -0.18 }[kind];
    if (!k || !Number.isFinite(magnitude) || magnitude <= 0) return null;
    const entry = aiConditionEntry(state, side, true);
    const turn = state.currentTurn || 1;
    const dt = Math.max(0, turn - (entry.lastTurn || turn));
    if (dt > 0) entry.morale *= Math.pow(0.5, dt / 12);
    entry.lastTurn = turn;
    const toward = k > 0 ? 1 : -1;
    entry.morale = clampNum(entry.morale
      + (toward - entry.morale) * Math.min(1, Math.abs(k) * clampNum(magnitude, 0, 2)), -1, 1);
    // 学習カウンタ経由の二重反映を防ぐため観測基準を現在値へ合わせる
    const learn = aiLearningEntry(state, side);
    if (learn) { entry.seenWins = learn.wins; entry.seenLosses = learn.losses; }
    return entry;
  }
  // 自軍の作戦継続率（0〜1）。任務中・航行中・常設航空命令の艦隊と
  // 飛行中の航空部隊を艦数・機数で重み付けする。入港して任務のない
  // 艦隊は休養として数える。平時の哨戒航行は軽く数える。
  function aiActivityRatio(state, side) {
    const atWar = isFactionAtWarWithAnyone(side, state?.eraYear || 1935, state?.eraMonth || 1);
    let active = 0, total = 0;
    (state?.fleets || []).forEach((f) => {
      if (!f || f.owner !== side) return;
      const ships = (f.ships || []).filter((sh) => sh && !sh.sunk).length;
      if (!ships) return;
      total += ships;
      const onMission = Boolean(f.aiInvasionTargetId || f.aiRiverBlockade
        || f.ratTransport || f.aiEvacuation || f.airStandingOrder);
      if (onMission) active += ships;
      else if (!f.dockedBaseId && (f.waypoints || []).length) active += ships * (atWar ? 0.8 : 0.3);
      else if (!f.dockedBaseId) active += ships * (atWar ? 0.5 : 0.15);
    });
    (state?.bases || []).forEach((b) => {
      if (!b || b.owner !== side || !b.airStandingOrder) return;
      const planes = Object.values(b.airUnits || {}).reduce((a, v) => a + (Number.isFinite(v) ? Math.max(0, v) : 0), 0);
      if (planes > 0) { total += planes * 0.2; active += planes * 0.2; }
    });
    (state?.airFlights || []).forEach((fl) => {
      if (!fl || fl.owner !== side) return;
      const planes = Object.values(fl.squadrons || {}).reduce((a, v) => a + (Number.isFinite(v) ? Math.max(0, v) : 0), 0);
      if (planes > 0) { total += planes * 0.2; active += planes * 0.2; }
    });
    return total > 0 ? clampNum(active / total, 0, 1) : 0;
  }
  // 疲労・士気のターン更新。疲労は作戦継続率へゆっくり近づき
  // （上昇は時定数約20ターン、回復は約8ターン）、士気は薄れる。
  // 学習カウンタの差分（外部経路で増えた勝敗）も士気へ反映する。
  function observeAiCondition(state) {
    if (!state) return;
    const disabled = Boolean(state.aiPersonalityDisabled);
    const turn = state.currentTurn || 1;
    const sides = getLogi().ALL_FACTIONS || Object.keys(AI_FACTION_DOCTRINES);
    sides.forEach((side) => {
      const entry = aiConditionEntry(state, side, true);
      const learn = aiLearningEntry(state, side);
      if (disabled) {
        entry.fatigue = 0; entry.morale = 0; entry.lastTurn = turn; entry.fatigueTurn = turn;
        if (learn) { entry.seenWins = learn.wins; entry.seenLosses = learn.losses; }
        return;
      }
      if (learn) {
        if (entry.seenWins === null || entry.seenLosses === null) {
          entry.seenWins = learn.wins; entry.seenLosses = learn.losses;
        } else {
          const dw = Math.max(0, learn.wins - entry.seenWins);
          const dl = Math.max(0, learn.losses - entry.seenLosses);
          entry.seenWins = learn.wins; entry.seenLosses = learn.losses;
          // recordAiLearning 経由分は記録済みで基準も追随済みのため、
          // ここで効くのはカウンタだけが動いた外部経路の分だけ
          if (dw > 0) recordAiMorale(state, side, 'success', Math.min(2, dw));
          if (dl > 0) recordAiMorale(state, side, 'failure', Math.min(2, dl));
        }
      }
      const dtMorale = Math.max(0, turn - (entry.lastTurn || turn));
      if (dtMorale > 0) entry.morale *= Math.pow(0.5, dtMorale / 12);
      entry.lastTurn = turn;
      // 疲労は士気と別に数える（同ターンの勝敗記録で更新が止まらないように）
      const dt = Math.max(0, turn - (entry.fatigueTurn || turn));
      if (dt > 0) {
        const target = aiActivityRatio(state, side);
        const tau = target > entry.fatigue ? 20 : 8;
        entry.fatigue = clampNum(entry.fatigue
          + (target - entry.fatigue) * (1 - Math.exp(-dt / tau)), 0, 1);
      }
      entry.fatigueTurn = turn;
    });
  }
  // 疲労・士気を素の個性へ適用する（スケーリング前。委任・同盟では
  // 偏差スケーリングの内側で効くためミス幅も抑えられる）。
  function applyAiCondition(base, state, side) {
    const entry = aiConditionEntry(state, side);
    if (!entry) return { ...base, fatigue: 0, morale: 0 };
    const turn = state?.aiConditionTurnBase ?? state?.currentTurn ?? 1;
    const dt = Math.max(0, turn - (entry.lastTurn || turn));
    const fatigue = clampNum(entry.fatigue, 0, 1);
    const morale = clampNum(entry.morale, -1, 1) * Math.pow(0.5, dt / 12);
    const out = { ...base };
    // 疲労: 反応が鈍り、連携が落ちて判断の揺れが大きくなる
    if (out.reactionDelay > 0) out.reactionDelay += fatigue * 0.8;
    out.coordination = clampNum(out.coordination - fatigue * 0.25, -1, 1);
    // 士気: 連勝で攻勢意欲と過信が上がり、連敗・損害で下がる
    out.aggression = clampNum(out.aggression + morale * 0.20, -1, 1);
    out.overconfidence = clampNum(out.overconfidence + morale * 0.08, -1, 1);
    out.caution = clampNum(out.caution - morale * 0.05, -1, 1);
    out.fatigue = fatigue;
    out.morale = morale;
    return out;
  }

  // 個性の取得: 年代アンカー補間＋偏差スケーリング。
  // 敵AIは偏差そのまま、同盟国AIは0.6倍、委任AI（自軍側）は0.5倍に抑える。
  // opts: { eraYear, scale } scale明示時はそれを優先する（戦術AI・検証用）。
  // state.aiPersonalityDisabled が真なら中立（長期比較・回帰切り分け用。
  // 通常プレイでは立てない。セーブに残っても中立AIになるだけ）。
  function aiPersonality(state, side, opts = {}) {
    const neutral = { ...AI_PERSONALITY_NEUTRAL, scale: 0, learningMomentum: 0, fatigue: 0, morale: 0 };
    if (!side || state?.aiPersonalityDisabled) return neutral;
    const year = Number.isFinite(opts.eraYear) ? opts.eraYear
      : (Number.isFinite(state?.eraYear) ? state.eraYear : 1942);
    const rawBase = aiBasePersonality(side, year);
    if (!rawBase) return neutral;
    // 学習補正（第2段階）はスケーリング前に適用し、委任・同盟では
    // 偏差スケーリングの内側で効かせてミス幅を抑える
    // 疲労・士気（第3段階）もスケーリング前に適用する
    const base = applyAiCondition(applyAiLearning(rawBase, state, side), state, side);
    let scale = Number.isFinite(opts.scale) ? opts.scale : null;
    if (scale === null) {
      const playerSide = state?.playerSide || 'JP';
      if (side === playerSide) scale = 0.5; // 委任・自軍側AIはミス幅を抑える
      else if (getLogi().isAlliedFaction?.(side, playerSide)) scale = 0.6; // 同盟国AIは弱め
      else scale = 1;
    }
    scale = Math.max(0, Math.min(1, scale));
    const out = {};
    AI_PERSONALITY_KEYS.forEach((k) => {
      out[k] = neutral[k] + ((base[k] ?? neutral[k]) - neutral[k]) * scale;
    });
    out.scale = scale;
    out.learningMomentum = (base.learningMomentum || 0) * scale;
    out.fatigue = (base.fatigue || 0) * scale;
    out.morale = (base.morale || 0) * scale;
    return out;
  }
  // 推定の偏り倍率: 過信で敵を小さく、慎重さで大きく見る（試作第2版の係数）。
  // 既存の推定誤差（偵察スナップショット側の対称ノイズ）とは別に、
  // AIの計画値へ方向のある平均シフトとして1回だけ掛ける（二重計上回避）。
  // 表示・スナップショットへは入れないため、プレイヤー画面の推定は変わらない。
  function aiEstimateBiasMul(personality) {
    const p = personality || AI_PERSONALITY_NEUTRAL;
    const mul = Math.exp(-0.20 * (p.overconfidence || 0) + 0.12 * (p.caution || 0));
    return Math.max(0.82, Math.min(1.22, mul));
  }
  // 判断の揺れ: 上位候補からの重み付き選択（softmax）。
  // 先頭が次点に温度×2以上差をつけていれば抽選せず先頭を採る
  // （決定的な最善手が明確な場面で乱数を消費しない）。
  // 温度は連携不足・攻勢意欲で上がり、委任・同盟スケーリングで下がる。
  function aiWeightedPick(candidates, personality, scoreOf = (x) => x.score) {
    if (!candidates?.length) return null;
    if (candidates.length === 1) return candidates[0];
    const p = personality || AI_PERSONALITY_NEUTRAL;
    const scale = Number.isFinite(p.scale) ? p.scale : 1;
    if (scale <= 0) return candidates[0]; // 個性なし（無効化・中立）は最善手で確定
    const temp = (70 + 55 * (1 - ((p.coordination || 0) + 1) / 2)
      + 18 * Math.max(0, p.aggression || 0)) * scale
      + 55 * clampNum(p.fatigue || 0, 0, 1); // 疲労で判断の揺れが大きくなる（委任・同盟では fatigue 自体が縮小済み）
    const top = scoreOf(candidates[0]);
    const pool = candidates.filter((c) => scoreOf(c) >= top - temp * 2).slice(0, 5);
    if (pool.length === 1) return pool[0];
    const weights = pool.map((c) => Math.exp((scoreOf(c) - top) / temp));
    const total = weights.reduce((a, w) => a + w, 0);
    let draw = rngRandom() * total;
    for (let i = 0; i < pool.length; i++) {
      draw -= weights[i];
      if (draw <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }
  // 反応遅延ゲート: 新規作戦判断が立つたびに幾何分布で遅らせる。
  // 平均遅延は概ね reactionDelay×0.8 ターン（日本0.7→約0.6、仏印2.6→約2.1）。
  // 判断が立っていないターンは抽選しない（乱数消費を判断場面に限る）。
  function aiReactionGate(personality) {
    const p = personality || AI_PERSONALITY_NEUTRAL;
    const delay = Math.max(0, p.reactionDelay ?? 1);
    if (delay <= 0.05) return true;
    const actProb = 1 / (1 + delay * 0.8);
    return rngRandom() < actProb;
  }
  // 公知の地理による資源・象徴拠点の判定（敵の正確な工業・守備は読まない）。
  // 資源: 蘭印・マラヤの油田／ゴム／錫、仏印の米、満州の石炭・鉄鉱、
  // 中国・インドの資源地帯など。象徴: 首都・象徴的軍港・失地の要衝。
  const AI_RESOURCE_BASE_IDS = new Set([
    'batavia', 'medan', 'tarakan', 'balikpapan', 'miri', 'kuala_lumpur',
    'ipoh', 'kuantan', 'bintan', 'saigon', 'hanoi', 'phnom_penh', 'bangkok',
    'rangoon', 'yenangyaung', 'mukden', 'fushun', 'anzan', 'benxi', 'fuxin', 'dalian',
    'tangshan', 'haiphong', 'dibrugarh', 'okha', 'legazpi', 'wuhan', 'chongqing', 'chengdu', 'kunming', 'guiyang',
    'taiyuan', 'datong', 'calcutta', 'bombay', 'madras', 'karachi',
    'lahore', 'delhi', 'soerabaja', 'jakarta', 'makassar', 'ambon',
    'kendari', 'menado', 'davao', 'manila', 'cebu', 'iloilo',
    'taipei', 'takao_tw', 'keijo', 'pyongyang', 'busan', 'wonsan',
    'vladivostok', 'khabarovsk', 'chita', 'irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo', 'karaganda', 'kalgoorlie', 'ulan_ude', 'blagoveshchensk',
    'brisbane', 'sydney', 'perth', 'darwin', 'port_moresby', 'lae',
    'rabaul'
  ]);
  const AI_PRESTIGE_BASE_IDS = new Set([
    'tokyo', 'singapore', 'manila', 'hong_kong', 'shanghai', 'nanjing',
    'tianjin', 'chongqing', 'wuhan', 'canton', 'hanoi', 'saigon',
    'bangkok', 'rangoon', 'jakarta', 'soerabaja', 'kuala_lumpur',
    'penang', 'pearl_harbor', 'wake', 'midway', 'guam', 'truk',
    'rabaul', 'port_moresby', 'darwin', 'brisbane', 'sydney', 'calcutta',
    'bombay', 'madras', 'colombo', 'trincomalee', 'karachi', 'mukden',
    'harbin', 'dalian', 'keijo', 'taipei', 'vladivostok', 'khabarovsk',
    'chita', 'ulaanbaatar', 'lhasa', 'kabul', 'alma_ata', 'tashkent', 'phnom_penh', 'vientiane', 'delhi',
    'lahore'
  ]);
  // 拠点の種別重み（0〜1）。資源・象徴は公知リスト、本土は所有者を
  // 判定対象陣営へ置き換えた地理判定で見る（現在の所有・守備は読まない）。
  // 本土ゾーン定義の無い陣営（英・ソ・蘭・仏）の領土・植民地中核。
  // 公知の地理の固定リストで、現在の所有・守備は読まない（監査2026-12-27:
  // 本土防衛値が侵攻スコアで死に値になっていた是正。重みは本土より弱い0.7）。
  const AI_TERRITORY_BASE_IDS = {
    UK: new Set(['calcutta', 'bombay', 'madras', 'karachi', 'delhi', 'lahore', 'patna', 'rangoon', 'singapore', 'kuala_lumpur', 'penang']),
    SU: new Set(['vladivostok', 'khabarovsk', 'chita', 'irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo', 'barnaul', 'karaganda', 'alma_ata', 'tashkent', 'magadan', 'yakutsk', 'anadyr', 'ulan_ude', 'blagoveshchensk', 'komsomolsk', 'nikolaevsk']),
    NL: new Set(['jakarta', 'soerabaja', 'semarang', 'makassar', 'ambon', 'kendari', 'menado', 'tarakan', 'balikpapan', 'medan']),
    FR: new Set(['hanoi', 'saigon', 'haiphong', 'phnom_penh', 'vientiane', 'da_nang', 'cam_ranh', 'tahiti'])
  };
  function aiBaseKindWeights(base, side) {
    if (!base) return { resource: 0, prestige: 0, homeland: 0 };
    const homeland = getWorld().isHomelandBase?.({ ...base, owner: side }, side) ? 1
      : AI_TERRITORY_BASE_IDS[side]?.has(base.id) ? 0.7 : 0;
    return {
      resource: AI_RESOURCE_BASE_IDS.has(base.id) ? 1 : 0,
      prestige: AI_PRESTIGE_BASE_IDS.has(base.id) ? 1 : 0,
      homeland
    };
  }

  function isFactionAtWarWithAnyone(side, eraYear, eraMonth) {
    const logi = getLogi();
    const all = logi.ALL_FACTIONS || ['JP', 'US'];
    return all.some((other) => other !== side && logi.areFactionsAtWar?.(side, other, eraYear, eraMonth));
  }

  global.SolomonStrategicAIPersonality = {
    AI_PERSONALITY_KEYS, AI_PERSONALITY_NEUTRAL, AI_FACTION_DOCTRINES,
    AI_LEARNING_CAPS, normalizeAiLearningEntry, recordAiLearning, observeAiLearning,
    normalizeAiConditionEntry, recordAiMorale, aiActivityRatio, observeAiCondition,
    aiPersonality, aiEstimateBiasMul, aiWeightedPick, aiReactionGate,
    aiBaseKindWeights, isFactionAtWarWithAnyone
  };
})(window);
