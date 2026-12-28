(function(global) {
  const rngRandom = global.SolomonRng.randomOrFallback;
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};
  const getEcon = () => global.SolomonStrategicEconomy || {};
  // 同盟国への要請（第2段階）: 効果量と内容（方面・方向）をまとめて読む。
  // 要請は命令ではなく優先順位への重み付けであり、実行可否の条件は変えない。
  const allyReq = (state, side, category) => {
    const hist = global.SolomonHistorical;
    const mag = hist?.allyRequestEffect?.(state, side, category) || 0;
    return { mag, option: mag > 0 ? (hist?.allyRequestOption?.(state, side, category) || null) : null };
  };

  // 天候第2段階: AIの出発判断用。状態の年月を正とし、日はターン日付と
  // 年月が一致する場合だけその日を使う。敵の正確な倍率ではなく、
  // 自軍の出撃・輸送の優先度付けに必要な荒天の程度だけを見る。
  const aiWeatherAt = (state, lat, lon) => {
    const derived = global.SolomonStrategicWorld?.getStrategicDateInfo?.(state?.currentTurn || 1, state?.strategicTurnDays || 3);
    const year = state?.eraYear || derived?.year || 1935;
    const month = state?.eraMonth || derived?.month || 1;
    const day = (derived && derived.year === year && derived.month === month) ? derived.day : 15;
    return global.SolomonWeather?.getWeatherAt?.(lat, lon, month, day, year, { seed: global.SolomonWeather?.normalizeSeed?.(state?.weatherSeed) })
      || { navMul: 1, sortieMul: 1, supplyMul: 1, hazard: 0, intensity: 0 };
  };
  // 非自軍地点の天候は0.1刻みの帯だけを見る（正確値の閾値オラクル防止）
  const aiWeatherBandAt = (state, lat, lon) => {
    const wx = aiWeatherAt(state, lat, lon);
    return { navBand: Math.ceil((wx.navMul ?? 1) * 10) / 10,
      hazardBand: Math.ceil((wx.hazard || 0) * 10) / 10 };
  };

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
      personality: [[1942, pers13(-.05,.25,.10,.40,.20,.50,1.7,.25,.65,.75,.35,.40,.45)]]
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
      personality: [[1942, pers13(.25,.15,.25,.35,.10,.25,.9,.55,.65,.25,.10,.85,.25)]]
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
        ? [...new Set(e.seenDoctrineKeys.filter((k) => typeof k === 'string'))].slice(0, 200) : null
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
    'vladivostok', 'khabarovsk', 'chita', 'irkutsk', 'ulan_ude', 'blagoveshchensk',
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
    'chita', 'ulaanbaatar', 'lhasa', 'phnom_penh', 'vientiane', 'delhi',
    'lahore'
  ]);
  // 拠点の種別重み（0〜1）。資源・象徴は公知リスト、本土は所有者を
  // 判定対象陣営へ置き換えた地理判定で見る（現在の所有・守備は読まない）。
  // 本土ゾーン定義の無い陣営（英・ソ・蘭・仏）の領土・植民地中核。
  // 公知の地理の固定リストで、現在の所有・守備は読まない（監査2026-12-27:
  // 本土防衛値が侵攻スコアで死に値になっていた是正。重みは本土より弱い0.7）。
  const AI_TERRITORY_BASE_IDS = {
    UK: new Set(['calcutta', 'bombay', 'madras', 'karachi', 'delhi', 'lahore', 'rangoon', 'singapore', 'kuala_lumpur', 'penang']),
    SU: new Set(['vladivostok', 'khabarovsk', 'chita', 'irkutsk', 'ulan_ude', 'blagoveshchensk', 'komsomolsk', 'nikolaevsk']),
    NL: new Set(['jakarta', 'soerabaja', 'semarang', 'makassar', 'ambon', 'kendari', 'menado', 'tarakan', 'balikpapan', 'medan']),
    FR: new Set(['hanoi', 'saigon', 'haiphong', 'phnom_penh', 'vientiane', 'da_nang', 'cam_ranh'])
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


  // 英米オフマップは game/strategic-offmap.js へ切り出し済み（公開APIは従来どおり）
  const UK_OFFMAP = global.SolomonStrategicOffmap.UK_OFFMAP;
  const ukYm = (...a) => global.SolomonStrategicOffmap.ukYm(...a);
  const ukOffmapEra = (...a) => global.SolomonStrategicOffmap.ukOffmapEra(...a);
  const ukOffmapOrderCost = (...a) => global.SolomonStrategicOffmap.ukOffmapOrderCost(...a);
  const ukOffmapAffordable = (...a) => global.SolomonStrategicOffmap.ukOffmapAffordable(...a);
  const ukOffmapMerchantIron = (...a) => global.SolomonStrategicOffmap.ukOffmapMerchantIron(...a);
  const ensureUkOffmap = (...a) => global.SolomonStrategicOffmap.ensureUkOffmap(...a);
  const ukOffmapSlotCap = (...a) => global.SolomonStrategicOffmap.ukOffmapSlotCap(...a);
  const ukOffmapBuildingCount = (...a) => global.SolomonStrategicOffmap.ukOffmapBuildingCount(...a);
  const ukOffmapArrivalPort = (...a) => global.SolomonStrategicOffmap.ukOffmapArrivalPort(...a);
  const ukOffmapShipping = (...a) => global.SolomonStrategicOffmap.ukOffmapShipping(...a);
  const startUkOffmapJob = (...a) => global.SolomonStrategicOffmap.startUkOffmapJob(...a);
  const processUkOffmap = (...a) => global.SolomonStrategicOffmap.processUkOffmap(...a);
  const ukOffmapSummary = (...a) => global.SolomonStrategicOffmap.ukOffmapSummary(...a);
  const isUkLocalShipClass = (...a) => global.SolomonStrategicOffmap.isUkLocalShipClass(...a);
  const isUkHeavyGroundCategory = (...a) => global.SolomonStrategicOffmap.isUkHeavyGroundCategory(...a);
  const ensureUsEmergency = (...a) => global.SolomonStrategicOffmap.ensureUsEmergency(...a);
  const usEmergencyBuildingCount = (...a) => global.SolomonStrategicOffmap.usEmergencyBuildingCount(...a);
  const startUsEmergencyMerchantJob = (...a) => global.SolomonStrategicOffmap.startUsEmergencyMerchantJob(...a);
  const processUsEmergencyShipbuilding = (...a) => global.SolomonStrategicOffmap.processUsEmergencyShipbuilding(...a);
  const usEmergencySummary = (...a) => global.SolomonStrategicOffmap.usEmergencySummary(...a);
  function runAiIndustry(strategicState, side, eraYear, logs) {
    const econ = getEcon(), world = getWorld();
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side);
    if (!ownBases.length) return;

    // 潜在大規模鉱床（大慶油田・スマトラミナス等）があれば優先試掘
    for (const b of ownBases) {
      const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[b.id];
      if (dep && eraYear >= dep.minYear && !(b.discoveredDepositIds || []).includes(dep.id)) {
        const res = econ.startDepositSurvey?.(strategicState, b);
        if (res?.ok && side === 'MAN') {
          logs.push(`【同盟国報告】${b.short}にて「${dep.name}」の地質試掘計画が開始されました。`);
        }
        break;
      }
    }

    // 原料不足が起きている拠点、または主要拠点の工業力を増強
    // tier3生産ゼロ化後もAIが詰まらないよう、資材のある拠点の中から対象を選ぶ
    // （最優先拠点のセメント不足で全国の建設が止まらないようにする）
    // 名目産出ではなく損傷を差し引いた実効産出で判定する（工場損傷時の誤判定防止）
    const cementPerLv = world.REFINING_RECIPES?.cementPlant?.outputsPerLv?.cement ?? 0;
    const nationalCementProd0 = ownBases.reduce((a, b) => a + ((econ.innateCementOf ? econ.innateCementOf(b) : (b.innateCementProd || 0))
      + (econ.effectiveIndustryLv ? econ.effectiveIndustryLv(b, 'cementPlant')
        : Math.max(0, (b.industry?.cementPlant || 0) - (b.industryDamage?.cementPlant || 0))) * cementPerLv)
      * (econ.occupationProductionMul ? econ.occupationProductionMul(b) : 1), 0);
    // セメント自給が細い国はセメント工場の実費用で着工を許す（費用は施設定義が正本。在庫も併用）
    const cementDef = world.INDUSTRIAL_FACILITY_TYPES?.cementPlant?.cost || {};
    const cementStock = ownBases.reduce((a, b) => a + Math.max(0, b.cement || 0), 0);
    const cementThin = nationalCementProd0 < 120 && cementStock < 2000;
    const cementNeed = cementThin ? (cementDef.cement || 160) : 260;
    const ironNeed = cementThin ? (cementDef.iron || 140) : 220;
    const targetBases = ownBases
      .filter((b) => (b.cement || 0) >= cementNeed && (b.iron || 0) >= ironNeed)
      .sort((a, b) => {
        // 建設優先の傾きは効果量に比例させる（軽い要請が最弱で最適にならないように）。
        // 仏印は使用権範囲内の拠点だけが対象。
        const allyMag = global.SolomonHistorical?.allyRequestEffect?.(strategicState, side, 'construction') || 0;
        if (allyMag > 0) {
          const pref = { MAN: ['steelWorks', 'ironMine', 'coalMine'], TH: ['civilianFactory', 'cementPlant'], FR: ['cementPlant', 'civilianFactory'] }[side] || [];
          const has = (base) => (global.SolomonHistorical?.allyBaseInScope
            ? global.SolomonHistorical.allyBaseInScope(strategicState, side, base) : true)
            && pref.some((fk) => (base.industry?.[fk] || 0) > 0) ? allyMag : 0;
          if (has(a) !== has(b)) return has(b) - has(a);
        }
        const aShort = Object.values(global.SolomonLogistics?.simulateBaseIndustry ? global.SolomonLogistics.simulateBaseIndustry(a, strategicState.factions).industryStatus : (a.industryStatus || {})).some((st) => st?.shortageKey) ? 1 : 0;
        const bShort = Object.values(global.SolomonLogistics?.simulateBaseIndustry ? global.SolomonLogistics.simulateBaseIndustry(b, strategicState.factions).industryStatus : (b.industryStatus || {})).some((st) => st?.shortageKey) ? 1 : 0;
        if (aShort !== bShort) return bShort - aShort;
        return (a.tier || 2) - (b.tier || 2);
      })
      .slice(0, 3); // 候補なし拠点で詰まらないよう上位3件まで順に試す

    // 同盟国への建設優先要請: 受諾中は希望施設を候補の先頭へ寄せる（AIの実行経路は変えない）
    const allyConstructionMag = global.SolomonHistorical?.allyRequestEffect?.(strategicState, side, 'construction') || 0;
    const allyPreferred = allyConstructionMag > 0
      ? ({ MAN: ['steelWorks', 'ironMine', 'coalMine', 'militaryFactory'],
           TH: ['civilianFactory', 'cementPlant', 'militaryFactory'],
           FR: ['cementPlant', 'civilianFactory', 'steelWorks'] }[side] || [])
      : [];
    // 基地協力の要請: 飛行場・港湾の拡張を優先する（費用は相手国持ちで負担になる）。
    // 条件付きの弱い受諾（効果量0.6未満）では着工せず、同じ拡張の重複着工もしない。
    const allyBase = allyReq(strategicState, side, 'base');
    if (allyBase.mag >= 0.6 && allyBase.option) { // 条件付きの弱い受諾（通常・条件付き=0.5）では着工しない
      const kind = allyBase.option === 'port' ? 'port' : 'airfield';
      const already = (strategicState.facilityQueue || [])
        .some((q) => q.owner === side && q.kind === 'baseExpansion' && q.expansionKind === kind);
      if (!already) {
        const cands = ownBases
          .filter((b) => !global.SolomonHistorical?.allyBaseInScope
            || global.SolomonHistorical.allyBaseInScope(strategicState, side, b))
          .filter((b) => !b.groundBattle?.active)
          .sort((a, b) => (kind === 'port'
            ? ((b.portLv || 0) - (a.portLv || 0)) || ((a.tier || 2) - (b.tier || 2))
            : ((b.airbaseLv || 0) - (a.airbaseLv || 0)) || ((a.tier || 2) - (b.tier || 2))));
        for (const b of cands) {
          const r = econ.startBaseExpansion?.(strategicState, b, kind, side);
          if (r?.ok) {
            if (r.job) r.job.allyRequestOrigin = true; // 自発開発の同時2件上限の外側
            logs.push(`【同盟国報告】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}が要請に応え、${b.short}の${kind === 'port' ? '港湾' : '飛行場'}拡張に着工しました。`);
            return;
          }
        }
      }
    }
    // AI自発の小拠点開発（2026-12-20）: 従来、港湾・飛行場拡張は同盟国要請の
    // ときだけ着工し、AIは占領・保有する港1前線港を育てなかった。交戦中（または
    // 1939年以降の動員期）に、需要のある小拠点へ同時2件まで拡張を着工する。
    // 資材・労働力・施工枠は見積もり（baseExpansionQuote）が正本で、不足時は
    // 輸送船配備（aiFrontPortNeed）が資材を運ぶ前提になる。
    const expansionAtWar = isFactionAtWarWithAnyone(side, eraYear, strategicState.eraMonth || 1);
    if (expansionAtWar || eraYear >= 1939) {
      const runningExpansions = (strategicState.facilityQueue || [])
        .filter((q) => q.owner === side && q.kind === 'baseExpansion' && !q.allyRequestOrigin).length;
      if (runningExpansions < 2) {
        // 拠点×拡張種別で評価する。飛行場新設ばかりが選ばれて港1→2が
        // 永久に後回しにならないよう、港拡張には揚陸能力の価値分を上乗せする。
        const pairs = [];
        ownBases
          // 小拠点のみ（主要港の飛行場拡張で枠を食わない）。港0でも飛行場新設は対象。
          // 需要は不足量だけでなく開発余地でも立つ（満在庫の小拠点ほど育たない逆転の防止）。
          .filter((b) => !b.groundBattle?.active && !b.riverPort
            && (b.portLv || 0) <= 2 && (b.airbaseLv || 0) <= 2
            && ((b.portLv || 0) <= 1 || (b.airbaseLv || 0) <= 1)
            && (((b.portLv || 0) >= 1 && aiFrontPortNeed(strategicState, b) > 0)
              || (Array.isArray(b.groundUnits) && b.groundUnits.some((u) => u && !u.marching && u.owner === side && (u.manpower || 0) > 0))
              || Object.values(b.airUnits || {}).some((v) => (Number(v) || 0) > 0)))
          .forEach((b) => {
            const need = Math.max(aiFrontPortNeed(strategicState, b), 200);
            if ((b.airbaseLv || 0) === 0 && (b.maxAirbaseLv || 0) >= 1 && b.maxAirType === 'airfield') {
              pairs.push({ b, kind: 'airfield', score: need + 120 });
            }
            if ((b.portLv || 0) === 1 && (b.maxPortLv || 0) >= 2) {
              pairs.push({ b, kind: 'port', score: need + 220 });
            }
            if ((b.airbaseLv || 0) === 1 && (b.maxAirbaseLv || 0) >= 2) {
              pairs.push({ b, kind: 'airfield', score: need });
            }
          });
        pairs.sort((a, b) => b.score - a.score);
        // 港枠予約（2026-12-26）: 資材不足「のみ」で着工できない港1→2候補が
        // ある間は飛行場拡張の同時実行を1件までに制限し、2枠目を港拡張用に
        // 予約する（資材が届く前に飛行場が両枠を埋めて港が永久に後回しに
        // なるのを防ぐ）。労働力・施工枠など他の理由で止まる港は予約対象外。
        const materialOnlyPort = pairs.some(({ b, kind }) => {
          if (kind !== 'port') return false;
          const q = econ.baseExpansionQuote?.(strategicState, b, 'port', side);
          return q && !q.ok && q.blockers?.length > 0
            && q.blockers.every((s) => s.startsWith('セメント不足') || s.startsWith('鉄鋼不足'));
        });
        const runningExpansions = (strategicState.facilityQueue || [])
          .filter((q) => q.owner === side && q.kind === 'baseExpansion'
            && !q.allyRequestOrigin);
        const runningAirfields = runningExpansions
          .filter((q) => q.expansionKind === 'airfield').length;
        for (const { b, kind } of pairs) {
          // 実行中が港拡張でも、資材待ちの別港のために1枠を空ける
          if (materialOnlyPort && kind === 'airfield'
            && (runningAirfields >= 1 || runningExpansions.length >= 1)) continue;
          const r = econ.startBaseExpansion?.(strategicState, b, kind, side);
          if (r?.ok) return;
        }
      }
    }
    for (const targetBase of targetBases) {
      const ind = targetBase.industry || {};
      const candidates = [];
      // 全国のセメント産出が細い国（タイ等）はセメント工場を優先し、建設の原資を自給する
      if (cementThin && (ind.cementPlant || 0) < 3) candidates.push('cementPlant');
      if ((ind.oilField || 0) > 0) candidates.push('oilField');
      if ((ind.ironMine || 0) > 0) candidates.push('ironMine');
      if ((ind.bauxiteMine || 0) > 0) candidates.push('bauxiteMine');
      if ((targetBase.crudeOil || 0) > 400 && (ind.refinery || 0) < 4) candidates.push('refinery');
      if ((targetBase.ironOre || 0) > 400 && (ind.steelWorks || 0) < 4) candidates.push('steelWorks');
      if ((ind.militaryFactory || 0) < 4 && (targetBase.tier || 2) <= 2) candidates.push('militaryFactory');
      if ((ind.civilianFactory || 0) < 3 && (targetBase.tier || 2) <= 2) candidates.push('civilianFactory');
      const inAllyScope = !global.SolomonHistorical?.allyBaseInScope
        || global.SolomonHistorical.allyBaseInScope(strategicState, side, targetBase);
      if (allyPreferred.length && inAllyScope) {
        // 選定の傾きは効果量に比例: 強いほど希望施設が前に来る
        const rank = (fk) => { const i = allyPreferred.indexOf(fk); return i < 0 ? 99 : i; };
        const indexed = candidates.map((fk, i) => ({ fk, i }));
        indexed.sort((x, y) => {
          const score = (e) => e.i - (rank(e.fk) < 99
            ? allyConstructionMag * (allyPreferred.length - rank(e.fk)) : 0);
          return score(x) - score(y);
        });
        candidates.length = 0;
        candidates.push(...indexed.map((e) => e.fk));
        // 希望施設が候補に無い拠点でも、効果量が十分なら増築可能施設を先頭へ足す
        if (allyConstructionMag >= 1) {
          const missing = allyPreferred.filter((fk) => !candidates.includes(fk) && (ind[fk] || 0) > 0);
          candidates.unshift(...missing);
        }
      }
      let started = false;
      for (const fk of candidates) {
        const r = econ.startFacilityConstruction?.(strategicState, targetBase, fk);
        if (r?.ok) { started = true; break; }
      }
      if (started) break;
    }
  }

  // 2. AIの造船・艦隊補充
  function runAiShipbuilding(strategicState, side, doctrine, atWar, offmapOnly = false) {
    const econ = getEcon(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const dockyards = (strategicState.bases || []).filter((b) => b.owner === side && b.isDockyard && (b.portLv || 0) >= 4);
    // 英国は東洋造船所を全て失っても本土枠で主力艦を回航できる。
    if (!dockyards.length && side !== 'UK') return;


    // 河川艦艇は遡航封鎖ミッション（3b）の実装に合わせて建造解禁する。
    // ただし無意味な量産を防ぐため、河川正面（交戦相手の河川辺・自軍河川港）
    // がある場合だけ、陣営別上限と需要目標の範囲で建造する（下の
    // riverineTarget）。配備先は kit/coastal/rail 共通の
    // riverDeployCandidates で選び、配備先が無い艦級は起工しない。
    const catalog = world.getAvailableBuildCatalog?.(strategicState, side) || [];
    if (!catalog.length) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    const totalShips = ownFleets.reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk).length, 0);
    // 輸送・揚陸艦艇の保有数（艦隊数ではなく隻数＋建造中）。侵攻には輸送船団が要るため、
    // 戦時には一定数を確保するまで特殊船・高速輸送艦・輸送船を優先建造する。
    const transportRoles = ['LSV', 'APD', 'TP'];
    const transportShips = ownFleets.reduce((acc, f) => acc + (f.ships || [])
      .filter((sh) => !sh.sunk && transportRoles.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role)).length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side
        && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship'
          && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length : 0);
    // 配備側の侵攻用予備（戦時3・平時2）より常に多くし、小国・平時でも
    // 小拠点航路へ回せる余剰が出るようにする（従来は目標＝予備で余剰ゼロ）
    const desiredTransportShips = atWar
      ? (['US', 'UK', 'JP', 'SU'].includes(side) ? 6 : 4)
      : 3;

    // 河川艦艇の需要・上限（3b）: 保有＋建造中が目標未満のときだけ建造する。
    // 河川正面が無い陣営（交戦相手の河川辺も自軍・同盟河川港も無い）は目標0。
    const isRiverineClass = (classKey) => Boolean(shipApi.SHIP_CLASSES[classKey]?.riverine);
    const riverineHeld = ownFleets.reduce((acc, f) => acc + (f.ships || [])
      .filter((sh) => !sh.sunk && isRiverineClass(sh.classKey)).length, 0);
    const riverineQueued = (strategicState.buildQueue || [])
      .filter((q) => q.owner === side && isRiverineClass(q.classKey)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship' && isRiverineClass(q.classKey)).length : 0);
    let riverineCountNow = riverineHeld + riverineQueued;
    const riverineCap = { JP: 8, SU: 8, US: 6, UK: 6, FR: 4, MAN: 2, CN: 4 }[side] ?? 3;
    const riverFront = (() => {
      const logi = getLogi();
      const eraYear = strategicState.eraYear || 1935, eraMonth = strategicState.eraMonth || 1;
      const ownRiverPort = (strategicState.bases || []).some((b) => b.riverPort
        && (b.owner === side || logi.isAlliedFaction?.(b.owner, side)));
      const enemyRiverEdge = riverBlockadeEdges(strategicState).some((e) => [e.a, e.b]
        .some((b) => b.owner !== side && !logi.isAlliedFaction?.(b.owner, side)
          && logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)));
      return { ownRiverPort, enemyRiverEdge };
    })();
    const riverineTarget = (riverFront.enemyRiverEdge || (atWar && riverFront.ownRiverPort))
      ? Math.min(riverineCap, 4 + (riverFront.enemyRiverEdge ? 2 : 0)) : 0;
    // 配備先候補・回航可否は工廠×艦級でキャッシュする（経路探索の繰り返し回避）
    const riverDeployCache = new Map();
    const riverDeployInfo = (dy, classKey) => {
      const key = `${dy.id}|${classKey}`;
      if (!riverDeployCache.has(key)) {
        const logi = getLogi();
        const eraYear = strategicState.eraYear || 1935;
        const eraMonth = strategicState.eraMonth || 1;
        const edges = riverBlockadeEdges(strategicState);
        // 配備先は正面のある候補に限る（自軍港・条約港組立・敵河川辺に
        // 接する港）。正面のない同盟河川港へ配備すると死蔵される
        // （勢多型が佳木斯へ。2026-12-23監査）。自軍＞条約＞正面の順。
        const rankOf = (c) => {
          if (c.base.owner === side) return 0;
          if (c.kind === 'treaty') return 1;
          const front = edges.some((e) => (e.fromId === c.baseId || e.toId === c.baseId)
            && [e.a, e.b].some((b) => b.owner !== side
              && !logi.isAlliedFaction?.(b.owner, side)
              && logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)));
          return front ? 2 : 3;
        };
        const candidates = (logi.riverDeployCandidates?.(strategicState, side, classKey, dy) || [])
          .map((c, i) => ({ c, i, rank: rankOf(c) }))
          .filter((x) => x.rank < 3)
          .sort((a, b) => a.rank - b.rank || a.i - b.i)
          .map((x) => x.c);
        riverDeployCache.set(key, {
          candidates,
          yardReachable: riverineYardReachable(strategicState, dy, classKey)
        });
      }
      return riverDeployCache.get(key);
    };

    // 総艦数上限（建造中を含む）。上限がないと単艦艦隊が無限に増殖する
    // 英国平時は東洋艦隊の維持規模まで（本土枠で開戦前に膨らませない）。
    const maxTotalShips = side === 'UK' && ukYm(strategicState) < 1939 * 12 + 9
      ? 22 : Math.max(12, (doctrine.desiredFleetCount || 2) * 8);
    const queuedShips = (strategicState.buildQueue || []).filter((q) => q.owner === side && q.classKey).length // 商船抽象生産は艦数に数えない
      + (side === 'UK' ? (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship').length : 0);
    // 英国1940年以降のEmpire船2隻枠は総艦数上限でも確保する（後段参照）
    const ukEmpireReserve = side === 'UK' && (strategicState.eraYear || 1935) >= 1940
      && catalog.some((c) => c.classKey === 'uk_empire_tp');
    let totalShipsNow = totalShips + queuedShips;

    let transportCountNow = transportShips;
    const roleTargets = { CV: 2, CVL: 1, CVE: 2, BB: 2, BC: 1, CA: 3, CL: 4, DD: 8, DE: 12, SS: 4, PB: 12, LSV: 2, APD: 2, AO: 1, AV: 1, CS: 1, AS: 1, AMC: 1, TP: desiredTransportShips };
    // 船舶・護衛の要請: 護衛艦艇・輸送船の目標数を効果量に応じて引き上げる
    const allyShip = allyReq(strategicState, side, 'shipping');
    if (allyShip.option === 'escort') {
      // 満州国は哨戒艇のみ（駆逐艦・海防艦の建造目標は史実を超えるため増やさない）
      if (side !== 'MAN') { roleTargets.DD += Math.round(4 * allyShip.mag); roleTargets.DE += Math.round(4 * allyShip.mag); }
      roleTargets.PB += Math.round(4 * allyShip.mag);
    } else if (allyShip.option === 'transport') {
      roleTargets.TP += Math.round(3 * allyShip.mag);
    }
    // 役割優先への個性: 補給配慮は給油・輸送・護衛、決戦／象徴は主力艦、
    // 分散は駆逐艦・軽巡・潜水艦の不足評価へ小さく上乗せする
    const personality = aiPersonality(strategicState, side);
    const personalityRoleBonus = (r) => {
      if (['AO', 'TP', 'DE', 'PB'].includes(r)) return personality.logisticsCare * 1.6;
      if (['CV', 'CVL', 'BB', 'BC'].includes(r)) return (personality.decisive + personality.prestige) * 0.9;
      if (['DD', 'CL', 'SS'].includes(r)) return personality.dispersion * 0.9;
      return 0;
    };
    const roleCounts = {};
    ownFleets.forEach((f) => (f.ships || []).filter((sh) => !sh.sunk)
      .forEach((sh) => { const r = shipApi.SHIP_CLASSES[sh.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; }));
    (strategicState.buildQueue || []).filter((q) => q.owner === side)
      .forEach((q) => { const r = shipApi.SHIP_CLASSES[q.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; });
    if (side === 'UK') (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship')
      .forEach((j) => { const r = shipApi.SHIP_CLASSES[j.classKey]?.role; if (r) roleCounts[r] = (roleCounts[r] || 0) + 1; });
    // カタログ拡充後も末尾・最新型だけへ偏らないよう、能力・費用・年代・保有数で選ぶ。
    const shipCountByClass = {};
    ownFleets.forEach((f) => (f.ships || []).filter((sh) => !sh.sunk)
      .forEach((sh) => { shipCountByClass[sh.classKey] = (shipCountByClass[sh.classKey] || 0) + 1; }));
    (strategicState.buildQueue || []).filter((q) => q.owner === side)
      .forEach((q) => { shipCountByClass[q.classKey] = (shipCountByClass[q.classKey] || 0) + 1; });
    if (side === 'UK') (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.kind === 'ship')
      .forEach((j) => { shipCountByClass[j.classKey] = (shipCountByClass[j.classKey] || 0) + 1; });
    const shipScore = (c) => {
      const sc = shipApi.SHIP_CLASSES[c.classKey] || {};
      const carrier = ['CV', 'CVL', 'CVE', 'CS', 'AV'].includes(sc.role);
      const capability = carrier
        ? (sc.airCap || 0) * 2.2 + (sc.aa || 0) + (sc.maxKt || 0) + (sc.buoyancy || 0) * 0.12
        : (sc.gunPower || 0) * 1.15 + (sc.gunPen || 0) + (sc.aa || 0) * 0.75 + (sc.asw || 0) * 0.55
          + (sc.torpPower || 0) * 0.45 + (sc.airCap || 0) * 0.8 + (sc.maxKt || 0) * 0.7 + (sc.buoyancy || 0) * 0.14
          + (sc.cargo || 0) * 0.7 + (sc.landingCraftCap || 0) * 2;
      const cost = Math.max(80, (c.resourceCost?.iron || 150) + (c.resourceCost?.cement || 100) + (c.resourceCost?.heavyOil || 80));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * 0.035;
      return capability * recency / Math.pow(cost, 0.32) / (1 + (shipCountByClass[c.classKey] || 0) * 0.38);
    };

    // 特設艦艇・給油艦の到達可能性（2026-12-26）:
    // - PB役割は目標未満なら総艦数上限の例外として着工できる（PB着工に限る。
    //   河川艦艇・特設艦艇・哨戒艇等の護衛の数が上限で止まらないように）。
    // - AOは保有0かつ交戦中なら役割不足へ上乗せし、目標1隻を現実化する。
    //   上限例外もAO着工に限って認める（目標1隻で有界なため安全）。
    // 英国は従来どおりAOは本土枠、PBは東洋現地建造の分担を維持する。
    const pbNeed = () => (roleCounts.PB || 0) < roleTargets.PB;
    const aoNeed = () => atWar && (roleCounts.AO || 0) < roleTargets.AO;
    const capExceptionRoles = () => (totalShipsNow >= maxTotalShips
      ? [pbNeed() ? 'PB' : null, aoNeed() ? 'AO' : null].filter(Boolean)
      : null);
    if (totalShipsNow >= maxTotalShips && !ukEmpireReserve
      && !capExceptionRoles().length) return;
    // 特設砲艦・特設駆潜艇: 河川目標を満たした後、両艦級合計4隻未満で
    // 後継（海防艦・第十三号型駆潜艇）未解禁、または動員・交戦中なら
    // 中程度のボーナスでPB枠内の選択を特設艦艇へ寄せる。
    // 満州国はカタログ共有範囲（特設砲艦のみ）のまま、船腹下限も維持する。
    const auxCountNow = () => (shipCountByClass.aux_gunboat || 0)
      + (shipCountByClass.aux_subchaser || 0);
    const isMobilizingAi = atWar
      || (strategicState.eraYear || 1935) >= (doctrine.mobilizationYear || 1939);
    const successorUnlocked = (classKey) => {
      const succ = catalog.find((c) => c.classKey === classKey)?.successorKey
        || shipApi.SHIP_CLASSES[classKey]?.build?.successorKey;
      return Boolean(succ && catalog.some((c) => c.classKey === succ));
    };
    const auxBonus = (c) => (['aux_gunboat', 'aux_subchaser'].includes(c.classKey)
      && riverineCountNow >= riverineTarget
      && auxCountNow() < 4
      && (!successorUnlocked(c.classKey) || isMobilizingAi) ? 20 : 0);
    // 船腹下限: 徴用母船を使う艦級（特設艦艇・特設輸送船・高速タンカー等）は
    // 起工後に初期船腹の25%を切る場合はAI起工しない（貿易・前線補給を守る）
    const shippingFloorOk = (classKey) => {
      const hist = global.SolomonHistorical;
      const cargoTon = hist?.requisitionedClassTonnage?.(classKey) || 0;
      const tankerTon = hist?.requisitionedTankerTonnage?.(classKey) || 0;
      if (!cargoTon && !tankerTon) return true;
      const ship = strategicState.historical?.shipping?.[side];
      if (!ship) return true;
      const base = hist.SHIPPING_BASE?.[side] || {};
      if (cargoTon && (ship.cargo || 0) - cargoTon < (base.cargo || 0) * 0.25) return false;
      if (tankerTon && (ship.tanker || 0) - tankerTon < (base.tanker || 0) * 0.25) return false;
      return true;
    };

    // 英国: 主力艦・巡洋艦・駆逐艦・潜水艦等は本土枠へ発注し、東洋造船所は小艦艇のみ。
    if (side === 'UK') {
      let totalNow = totalShips + queuedShips;
      // Empire型標準貨物船は徴用船で輸送目標が埋まっていても1940年以降
      // 2隻分は新造枠を確保する（徴用目標を2隻抑えた分に対応）。
      // これがないとTP目標=徴用船保有数で常に充足し標準船が発注されない。
      // 総艦数上限・原資不足でも枠を譲らない（上限到達・安い艦の発注で
      // 永久に後回しになるため。原資不足時は貯まるまで他艦を発注しない）。
      const empireEntry = (strategicState.eraYear || 1935) >= 1940
        ? catalog.find((c) => c.classKey === 'uk_empire_tp') : null;
      const empireNeed = () => Boolean(empireEntry
        && (shipCountByClass.uk_empire_tp || 0) < 2);
      while (ukOffmapBuildingCount(strategicState, 'ship') < ukOffmapSlotCap(strategicState, 'ship')
        && (totalNow < maxTotalShips || empireNeed() || aoNeed())) {
        const priority = doctrine.shipPriority || ['DD', 'CL', 'CA', 'CV', 'BB'];
        const deficitUk = (r) => (roleTargets[r] ?? 2) - (roleCounts[r] || 0)
          + (r === 'AO' && aoNeed() ? 8 : 0) // AO保有0・交戦中は目標1隻を現実化
          + personalityRoleBonus(r)
          + Math.max(0, 6 - priority.indexOf(r)) * 0.1;
        const roleOrder = [...new Set([...priority, ...Object.keys(roleTargets)])]
          .filter((r) => !['DE', 'APD'].includes(r)) // TPは本土建造・供与艦（Empire船・LCI）のみ後段で絞る
          .sort((a, b) => deficitUk(b) - deficitUk(a));
        let chosen = null;
        if (empireNeed()) {
          if (!ukOffmapAffordable(strategicState, 'ship', empireEntry)) break;
          chosen = empireEntry;
        }
        // 総艦数上限ではAO着工に限り例外（PBは東洋現地建造側の例外）
        const rolesToTry = chosen ? []
          : totalNow >= maxTotalShips
            ? roleOrder.filter((r) => r === 'AO' && aoNeed())
            : roleOrder;
        if (!chosen && !rolesToTry.length) break;
        for (const role of rolesToTry) {
          if ((roleCounts[role] || 0) >= (roleTargets[role] ?? 2) && roleOrder.length > 1) continue;
          const classCap = ['CV', 'CVL', 'CVE', 'BB', 'BC'].includes(role) ? 2 : ['CA', 'CL'].includes(role) ? 3 : 6;
          const matches = catalog.filter((c) => (shipApi.SHIP_CLASSES[c.classKey]?.role || c.role) === role
            && !isUkLocalShipClass(c.classKey)
            && shippingFloorOk(c.classKey)
            && ukOffmapAffordable(strategicState, 'ship', c) // 原資不足時は安い艦級へ切り替える
            && (shipCountByClass[c.classKey] || 0) < classCap);
          if (matches.length) { chosen = matches.slice().sort((a, b) => shipScore(b) - shipScore(a))[0]; break; }
        }
        if (!chosen) break;
        const res = startUkOffmapJob(strategicState, 'ship', chosen);
        if (!res.ok) break;
        totalNow += 1;
        totalShipsNow = totalNow;
        shipCountByClass[chosen.classKey] = (shipCountByClass[chosen.classKey] || 0) + 1;
        const r = shipApi.SHIP_CLASSES[chosen.classKey]?.role;
        if (r) roleCounts[r] = (roleCounts[r] || 0) + 1;
      }
      totalShipsNow = totalNow;
      // 上限到達後もPB目標未満なら東洋現地建造のPB例外へ進む
      if (offmapOnly || (totalNow >= maxTotalShips && !pbNeed())) return;
    }
    const localCatalog = side === 'UK'
      ? catalog.filter((c) => isUkLocalShipClass(c.classKey))
      : catalog;
    for (const dy of dockyards) {
      const queuedHere = (strategicState.buildQueue || []).filter((q) => q.baseId === dy.id).length;
      const maxSlots = atWar ? 3 : 1;
      if (queuedHere >= maxSlots) continue;
      // 総艦数上限ではPB目標未満のPB着工と、AO保有0・交戦中のAO着工だけ例外
      const exceptionRoles = capExceptionRoles();
      if (exceptionRoles && !exceptionRoles.length) break;

      let chosen = null;
      const priority = doctrine.shipPriority || ['DD', 'CL', 'CA', 'CV', 'BB'];
      const roleOrder = [...new Set([...transportRoles, ...priority, ...Object.keys(roleTargets)])]
        .filter((r) => !exceptionRoles || exceptionRoles.includes(r))
        .sort((a, b) => {
          const deficit = (r) => (roleTargets[r] ?? 2) - (roleCounts[r] || 0)
            // 河川艦艇は全てPB役割。需要がある間は輸送不足（+10）に次ぐ
            // 優先度でPB枠を確保する（役割優先度。2026-12-23判断待ち）
            + (r === 'PB' && riverineCountNow < riverineTarget ? 12 : 0)
            + (transportRoles.includes(r) && transportCountNow < desiredTransportShips ? 10 : 0)
            // AO保有0・交戦中は役割不足へ上乗せし目標1隻を現実化する
            // （輸送不足・河川需要の次、駆逐艦不足より前）
            + (r === 'AO' && aoNeed() ? 8 : 0)
            + personalityRoleBonus(r)
            + Math.max(0, 6 - priority.indexOf(r)) * 0.1;
          return deficit(b) - deficit(a);
        });
      for (const role of roleOrder) {
        // 役割目標到達後は現地建造でもその役割を量産しない（本土枠と対称。
        // 輸送系と河川需要のあるPBは除く。監査2026-12-27）
        if (!transportRoles.includes(role) && roleOrder.length > 1
          && (roleCounts[role] || 0) >= (roleTargets[role] ?? 2)
          && !(role === 'PB' && riverineCountNow < riverineTarget)) continue;
        const classCap = ['CV', 'CVL', 'CVE', 'BB', 'BC'].includes(role) ? 2 : ['CA', 'CL'].includes(role) ? 3 : 6;
        const matches = localCatalog.filter((c) => {
          if (['aux_gunboat', 'aux_subchaser'].includes(c.classKey)
            && auxCountNow() >= 6) return false; // 特設合計の硬上限
          const r = shipApi.SHIP_CLASSES[c.classKey]?.role || c.role || 'DD';
          if (r !== role || (shipCountByClass[c.classKey] || 0) >= classCap) return false;
          if (!shippingFloorOk(c.classKey)) return false; // 船腹下限（徴用母船）
          if (dy.owner === 'MAN' && ['BB', 'CV', 'CVL', 'CVE'].includes(r)) return false; // 満州国主力艦禁止で空転させない
          // 河川艦艇は需要目標の範囲内かつ配備先候補がある場合だけ（3b）
          let costMul = 1;
          if (isRiverineClass(c.classKey)) {
            if (riverineCountNow >= riverineTarget) return false;
            const quote = getLogi().riverDeployQuote?.(c.classKey);
            if (!quote?.canDeploy) return false;
            const deployInfo = riverDeployInfo(dy, c.classKey);
            if (quote.requiresDeploy && !deployInfo.candidates.length) return false;
            if (deployInfo.candidates.length && (quote.requiresDeploy || !deployInfo.yardReachable)) {
              // 配備先＝工廠そのものなら増分は掛からない（経済側と一致）
              costMul = deployInfo.candidates[0].baseId === dy.id
                ? 1 : (quote.costMul || 1);
            } else if (!deployInfo.candidates.length && !deployInfo.yardReachable) return false;
          }
          return (dy.iron || 0) >= (c.resourceCost?.iron || 150) * costMul
            && (dy.heavyOil || 0) >= (c.resourceCost?.heavyOil || 100) * costMul
            && (dy.ammo || 0) >= (c.resourceCost?.ammo || 0) * costMul
            && (dy.cement || 0) >= (c.resourceCost?.cement || 80) * costMul;
        });
        if (matches.length) {
          // 輸送系は揚陸能力（舟艇搭載数・貨物量）の高い艦級を優先する
          chosen = transportRoles.includes(role)
            ? matches.slice().sort((a, b) => {
                const sa = shipApi.SHIP_CLASSES[a.classKey] || {}, sb = shipApi.SHIP_CLASSES[b.classKey] || {};
                const scoreA = ((sa.landingCraftCap || 0) * 3 + (sa.cargo || 0)) / (1 + (shipCountByClass[a.classKey] || 0) * 0.45);
                const scoreB = ((sb.landingCraftCap || 0) * 3 + (sb.cargo || 0)) / (1 + (shipCountByClass[b.classKey] || 0) * 0.45);
                return scoreB - scoreA;
              })[0]
            : matches.slice().sort((a, b) => {
                // 河川艦艇の需要がある間はPB枠を河川艦艇へ優先配分する。
                // 河川目標充足後は特設砲艦・特設駆潜艇へ中程度のボーナス
                const riverBonus = (c) => (isRiverineClass(c.classKey) && riverineCountNow < riverineTarget ? 1000 : 0);
                return (riverBonus(b) + auxBonus(b) + shipScore(b))
                  - (riverBonus(a) + auxBonus(a) + shipScore(a));
              })[0];
          break;
        }
      }
      if (chosen) {
        // 河川艦艇の配備先選択（kit/coastal/rail共通ロジック）:
        // kit/railは工廠に最も近い配備先候補へ現地組立配備し、coastalは
        // 工廠から河川港へ自力回航できる場合は工廠就役、できない場合だけ
        // 配備先候補へ現地組立配備する（増分費用の無駄払いを避ける）。
        let buildOptions = {};
        if (isRiverineClass(chosen.classKey)) {
          const quote = getLogi().riverDeployQuote?.(chosen.classKey);
          const deployInfo = riverDeployInfo(dy, chosen.classKey);
          if (deployInfo.candidates.length && (quote?.requiresDeploy || !deployInfo.yardReachable)) {
            buildOptions = { riverDeployBaseId: deployInfo.candidates[0].baseId, riverDeployMode: 'deploy' };
          }
        }
        const res = econ.startShipConstruction?.(strategicState, dy, chosen.classKey, '', null, buildOptions);
        if (res?.ok) {
          totalShipsNow += 1;
          shipCountByClass[chosen.classKey] = (shipCountByClass[chosen.classKey] || 0) + 1;
          const chosenRole = shipApi.SHIP_CLASSES[chosen.classKey]?.role;
          if (chosenRole) roleCounts[chosenRole] = (roleCounts[chosenRole] || 0) + 1;
          if (transportRoles.includes(chosenRole)) transportCountNow += 1;
          if (isRiverineClass(chosen.classKey)) riverineCountNow += 1;
        }
      }
    }
  }

  // 3. AIの航空機・陸戦兵器生産＆配備（生産統一: 工場キュー→陣営別備蓄→配備）
  // 即時生成は廃止。需要と資源・熟練工予算で発注し、完成品を備蓄から配る。
  // 輸入・供与・鹵獲（蘭豪仏タイ／中国）は史実調達経路として別途残す。
  function runAiMilitaryProduction(strategicState, side, atWar, allowOrder = true) {
    const world = getWorld(), airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const stockApi = global.SolomonStrategicStockpile;
    if (!stockApi?.startFactoryProduction || !stockApi?.getFactionStockpile) return;
    global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
    const prodBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.industry?.militaryFactory || 0) > 0);
    const pool = stockApi.getFactionStockpile(strategicState, side);
    const domesticOk = (c) => !(c.procurement?.assemblyOnly && c.procurement.owner && c.procurement.owner !== side);
    const airCat = (world.getAvailableAircraftCatalog?.(strategicState, side) || []).filter(domesticOk);
    const groundCat = (world.getAvailableGroundCatalog?.(strategicState, side) || []).filter(domesticOk);
    const productionCapLeft = (entry, key) => {
      const pr = entry?.procurement;
      if (!pr) return Infinity;
      const cap = pr.domesticCopy ? pr.domesticCap : pr.totalCap;
      if (!cap) return Infinity;
      const counterKey = pr.domesticCopy ? `${key}_domestic` : key;
      const done = (strategicState.chinaProcurement?.deliveredByKey?.[counterKey] || 0)
        + (strategicState.chinaProcurement?.reservedByKey?.[counterKey] || 0);
      return Math.max(0, cap - done);
    };
    const factionAirCap = (strategicState.bases || []).filter((b) => b.owner === side)
      .reduce((a, b) => a + (b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : b.airType === 'seaplane' ? 12 : 0), 0);
    const factionAirTotal = global.SolomonHistorical?.countAircraft
      ? global.SolomonHistorical.countAircraft(strategicState, side)
      : (strategicState.bases || []).filter((b) => b.owner === side)
        .reduce((a, b) => a + Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0), 0);
    // 搭乗員0/欠落では配備しない（欠落を無制限とみなさない）
    const aircrewPool = strategicState.historical?.mobilization?.[side]?.aircrew;
    const crewCap = Number.isFinite(aircrewPool) ? Math.floor(Math.max(0, aircrewPool) * 1.1 / 2) : 0;
    let factionAirRoom = Math.max(0, Math.min(Math.floor(factionAirCap * 0.85), crewCap) - factionAirTotal);
    const deployableBase = (b) => b.owner === side && !b.groundBattle?.active
      && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side);

    // --- 配備: プール完成品を基地航空隊・空母・部隊装備へ（動員前でも既存プールは配備可） ---
    const deployAircraftFromPool = () => {
      Object.entries(pool.aircraft || {}).forEach(([airKey, cnt]) => {
        let left = Math.floor(cnt || 0);
        if (left <= 0 || factionAirRoom <= 0) return;
        const sp = airApi?.AIRCRAFT_TYPES?.[airKey];
        if (!sp) return;
        // 空母艦載機を優先。艦載適合カテゴリのみ（陸上爆撃機等を空母へ積まない）
        if (!sp.isSeaplane && !sp.isLarge && ['fighter', 'diveBomber', 'torpedoBomber', 'recon'].includes(sp.category)) {
          (strategicState.fleets || []).filter((f) => f.owner === side).forEach((f) => {
            (f.ships || []).filter((sh) => !sh.sunk).forEach((sh) => {
              if (left <= 0 || factionAirRoom <= 0) return;
              const sc = global.SolomonShips?.SHIP_CLASSES?.[sh.classKey];
              if (!global.SolomonConstants.CARRIER_ROLES.includes(sc?.role)) return;
              const cap = global.SolomonShips?.shipAirCap?.(sh) ?? Math.max(0, sc?.airCap || 0);
              const cur = global.SolomonLogistics?.shipAirHeldCount ? global.SolomonLogistics.shipAirHeldCount(sh) : Object.values(sh.airUnits || {}).reduce((a, c) => a + (c || 0), 0); // 修理中機も保有
              const move = Math.min(left, Math.max(0, cap - cur), factionAirRoom);
              if (move > 0) {
                if (!sh.airUnits) sh.airUnits = {};
                sh.airUnits[airKey] = (sh.airUnits[airKey] || 0) + move;
                left -= move; factionAirRoom -= move;
                global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, move);
              }
            });
          });
        }
        const bases = (strategicState.bases || []).filter((b) => deployableBase(b) && (b.airbaseLv || 0) > 0
          && (b.airType !== 'seaplane' || sp.isSeaplane) && (b.runwayDamage || 0) < 70)
          .sort((a, b) => ((b.airbaseLv || 0) - (a.airbaseLv || 0)));
        bases.forEach((b) => {
          if (left <= 0 || factionAirRoom <= 0) return;
          const cap = global.SolomonStrategicStockpile?.effectiveAirCap?.(b) ?? ((b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12));
          const cur = global.SolomonLogistics?.baseAirHeldCount?.(b) ?? Object.values(b.airUnits || {}).reduce((a, c) => a + (c || 0), 0); // 修理中機も収容上限に数える（監査2026-12-27）
          const fillTarget = atWar ? cap : Math.floor(cap * 0.65);
          const move = Math.min(left, Math.max(0, fillTarget - cur), factionAirRoom);
          if (move > 0) {
            airApi?.initBaseAirUnits?.(b);
            b.airUnits[airKey] = (b.airUnits[airKey] || 0) + move;
            left -= move; factionAirRoom -= move;
            global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, move);
          }
        });
        if (left <= 0) delete pool.aircraft[airKey]; else pool.aircraft[airKey] = left;
      });
    };
    const deployWeaponsFromPool = () => {
      Object.entries(pool.weapons || {}).forEach(([weaponKey, cnt]) => {
        let left = Math.floor(cnt || 0);
        if (left <= 0) return;
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[weaponKey]?.category;
        if (!cat) { delete pool.weapons[weaponKey]; return; }
        const allowed = stockApi.EQUIP_UNIT_CATEGORIES?.[cat] || null;
        (strategicState.bases || []).filter(deployableBase).forEach((b) => {
          (b.groundUnits || []).filter((u) => u.owner === side && !u.marching
            && (!allowed || allowed.includes(u.category || 'infantry'))).forEach((u) => {
            if (left <= 0) return;
            const heldCat = Object.entries(u.equipment || {})
              .reduce((a, [wk, c]) => a + (groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category === cat ? (c || 0) : 0), 0);
            const shortCat = global.SolomonHistorical?.equipmentShortfall?.(u)?.[cat] ?? Math.max(0, Math.round((u.manpower || 0) / 60) - heldCat);
            const capTotal = stockApi.equipUnitCap ? stockApi.equipUnitCap(u) : 160;
            const heldTotal = stockApi.equipHeldTotal ? stockApi.equipHeldTotal(u) : heldCat;
            const move = Math.min(left, shortCat, Math.max(0, capTotal - heldTotal));
            if (move > 0) {
              if (!u.equipment) u.equipment = {};
              u.equipment[weaponKey] = (u.equipment[weaponKey] || 0) + move;
              left -= move;
              stockApi.recalcEquipmentFill?.(u);
            }
          });
        });
        if (left <= 0) delete pool.weapons[weaponKey]; else pool.weapons[weaponKey] = left;
      });
    };
    // 旧式機の置換: 新型がプールへ届いた分だけ7年以上前の機種を退役させて配備枠を作る。
    // 先に退役だけ進めて航空戦力が崩壊しないよう、退役数は備蓄在庫で上限を切る。
    if ((allowOrder || side === 'UK') && (prodBases.length || side === 'UK')) {
      const yearNow = strategicState.eraYear || 1935;
      // 英国は置換優先: 5年以上前の機種を対象にし、新型到着分まで最古機種を退役させる。
      const replaceAge = side === 'UK'
        ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5) : 7;
      const retireCap = side === 'UK'
        ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.retirePerEvaluationCap ?? 24) : 12;
      let retireBudget = Math.min(retireCap, Object.values(pool.aircraft || {}).reduce((a, c) => a + Math.max(0, c || 0), 0));
      (strategicState.bases || []).filter((b) => b.owner === side && deployableBase(b)).forEach((b) => {
        Object.entries(b.airUnits || {}).forEach(([k, n]) => {
          if (retireBudget <= 0 || !(n > 0)) return;
          const sp = airApi?.AIRCRAFT_TYPES?.[k];
          if (!sp || (sp.build?.minYear || 1935) > yearNow - replaceAge) return;
          const newerExists = airCat.some((c) => c.airKey !== k
            && airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category === sp.category
            && (c.minYear || 1935) >= yearNow - 3);
          if (!newerExists) return;
          const retire = Math.min(retireBudget, Math.floor(n));
          if (retire > 0) {
            b.airUnits[k] -= retire;
            if (b.airUnits[k] <= 0) delete b.airUnits[k];
            retireBudget -= retire;
            factionAirRoom += retire;
            global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, -retire);
          }
        });
      });
    }
    deployAircraftFromPool();
    deployWeaponsFromPool();
    // 英国は現地工場を全て失っても本土枠（航空機・重装備）の発注を続ける。
    if ((!allowOrder && side !== 'UK') || (!prodBases.length && side !== 'UK')) return;

    // --- 発注: 役割別不足で機種・装備カテゴリを選ぶ（カタログ末尾単一化の解消） ---
    const queued = (strategicState.factoryQueue || []).filter((q) => q.owner === side);
    const ukQueued = side === 'UK' ? (ensureUkOffmap(strategicState)?.queue || []) : [];
    const queuedAir = queued.filter((q) => q.kind === 'aircraft').reduce((a, q) => a + (q.lotSize || 0), 0)
      + ukQueued.filter((j) => j.kind === 'aircraft').reduce((a, j) => a + (j.lotSize || 0), 0);
    const poolAir = Object.values(pool.aircraft || {}).reduce((a, c) => a + (c || 0), 0);
    const obsoleteAge = side === 'UK'
      ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementAgeYears ?? 5) : 7;
    const isObsoleteAirKey = (k) => ((airApi?.AIRCRAFT_TYPES?.[k]?.build?.minYear || 1935) <= (strategicState.eraYear || 1935) - obsoleteAge);
    const obsoleteAir = (strategicState.bases || []).filter((b) => b.owner === side)
      .reduce((a, b) => a + Object.entries(b.airUnits || {}).reduce((x, [k, n]) =>
        x + (isObsoleteAirKey(k) ? Math.max(0, n || 0) : 0), 0)
        + (b.airRepairQueue || []).reduce((x, e) => x + (isObsoleteAirKey(e.key) ? Math.max(0, e.count || 0) : 0), 0), 0)
      + (strategicState.fleets || []).filter((f) => f.owner === side)
        .reduce((a, f) => a + (f.ships || []).filter((sh) => !sh.sunk).reduce((x, sh) =>
          x + Object.entries(sh.airUnits || {}).reduce((y, [k, n]) => y + (isObsoleteAirKey(k) ? Math.max(0, n || 0) : 0), 0)
          + (sh.airRepairQueue || []).reduce((y, e) => y + (isObsoleteAirKey(e.key) ? Math.max(0, e.count || 0) : 0), 0), 0), 0); // 基地・艦上とも修理中の旧式機を置換需要に数える
    const replacementCap = side === 'UK'
      ? (global.SolomonHistorical?.CONDITION_LINKAGE?.uk?.replacementDemandCap ?? 36) : 24;
    let airDemand = Math.max(0, factionAirRoom - queuedAir - poolAir) + Math.min(replacementCap, obsoleteAir);
    // 英国平時（1939年9月前）は本土枠でも増勢せず旧式置換分だけに絞る。
    if (side === 'UK' && !allowOrder) airDemand = Math.min(airDemand, Math.min(replacementCap, obsoleteAir));
    if (side === 'UK') {
      // 本土枠は資源制約を受けないため、東洋航空戦力の年代目標で需要に上限を付ける
      // （現地生産時代の到達水準を大きく超えて膨らませない）。
      const y = strategicState.eraYear || 1935;
      const ukAirTarget = y < 1939 ? 80 : y < 1941 ? 128 : y < 1942 ? 160 : y < 1944 ? 192 : 240;
      // 総数上限に達していても置換需要は残す（旧式退役→新型配備で総数を増やさず更新）
      airDemand = Math.min(airDemand,
        Math.max(0, ukAirTarget - factionAirTotal - queuedAir - poolAir) + Math.min(replacementCap, obsoleteAir));
    }
    const airRoleShare = { fighter: 0.38, diveBomber: 0.18, torpedoBomber: 0.16, levelBomber: 0.18, recon: 0.10 };
    const airByRole = {}, airByItem = {};
    const addAirCount = (key, n) => {
      const cat = airApi?.AIRCRAFT_TYPES?.[key]?.category || 'fighter';
      airByRole[cat] = (airByRole[cat] || 0) + Math.max(0, n || 0);
      airByItem[key] = (airByItem[key] || 0) + Math.max(0, n || 0);
    };
    (strategicState.bases || []).filter((b) => b.owner === side)
      .forEach((b) => { Object.entries(b.airUnits || {}).forEach(([k, n]) => addAirCount(k, n)); (b.airRepairQueue || []).forEach((e) => addAirCount(e.key, e.count)); }); // 修理中機も保有として数え過剰生産を防ぐ
    (strategicState.fleets || []).filter((f) => f.owner === side)
      .forEach((f) => (f.ships || []).filter((sh) => !sh.sunk).forEach((sh) => { Object.entries(sh.airUnits || {}).forEach(([k, n]) => addAirCount(k, n)); (sh.airRepairQueue || []).forEach((e) => addAirCount(e.key, e.count)); })); // 艦上修理中機も保有（沈没艦は除く）
    Object.entries(pool.aircraft || {}).forEach(([k, n]) => addAirCount(k, n));
    queued.filter((q) => q.kind === 'aircraft').forEach((q) => addAirCount(q.itemKey, q.lotSize));
    ukQueued.filter((j) => j.kind === 'aircraft').forEach((j) => addAirCount(j.itemKey, j.lotSize));
    const airTargetTotal = Math.max(1, Math.min(Math.floor(factionAirCap * 0.85), crewCap));
    const aircraftScore = (c) => {
      const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey] || {};
      const capability = sp.category === 'fighter'
        ? (sp.airCombat || 0) * 1.5 + (sp.defense || 0) + (sp.speedKt || 0) / 9 + (sp.rangeNm || 0) / 90 + (sp.bombPower || 0) * 0.25
        : sp.category === 'recon'
          ? (sp.reconPower || 0) * 2.4 + (sp.reconWidthNm || 0) + (sp.rangeNm || 0) / 45 + (sp.defense || 0) + (sp.bombPower || 0) * 0.2
          : (sp.bombPower || 0) * 1.15 + (sp.penetration || 0) * 1.4 + (sp.antiShipHit || 0) * 55
            + (sp.defense || 0) + (sp.rangeNm || 0) / 70 + (sp.airCombat || 0) * 0.45;
      const cost = Math.max(80, (c.cost?.fuel || 100) + (c.cost?.ammo || 100) + (c.cost?.cement || 120));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * (side === 'UK' ? 0.09 : 0.045);
      // 型式が増えても最新型だけを量産せず、保有数の多い型は徐々に後回しにする。
      return capability * recency / Math.pow(cost, 0.28) / (1 + (airByItem[c.airKey] || 0) / 90);
    };
    const pickAircraft = (compat) => {
      const roles = [...new Set(compat.map((c) => airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category || 'fighter'))];
      const roleDeficit = (role) => (airTargetTotal * (airRoleShare[role] ?? 0.08)) - (airByRole[role] || 0);
      roles.sort((a, b) => roleDeficit(b) - roleDeficit(a));
      for (const role of roles) {
        if (roleDeficit(role) <= 0 && roles.length > 1) continue;
        const inRole = compat.filter((c) => (airApi?.AIRCRAFT_TYPES?.[c.airKey]?.category || 'fighter') === role)
          .sort((a, b) => aircraftScore(b) - aircraftScore(a));
        if (inRole.length) return inRole[0];
      }
      return compat.slice().sort((a, b) => aircraftScore(b) - aircraftScore(a))[0] || null;
    };
    const groundShare = { artillery: 0.28, armor: 0.16, antiAir: 0.14, infantryWeapon: 0.20, logistics: 0.12, landingCraft: atWar ? 0.10 : 0.02, coastalArtillery: 0.04, heavyMachinery: 0.04 };
    const groundByCat = {}, groundByItem = {};
    let totalMen = 0;
    (strategicState.bases || []).filter((b) => b.owner === side).forEach((b) => {
      (b.groundUnits || []).filter((u) => u.owner === side).forEach((u) => {
        totalMen += Math.max(0, u.manpower || 0);
        Object.entries(u.equipment || {}).forEach(([wk, n]) => {
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
          groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, n || 0);
          groundByItem[wk] = (groundByItem[wk] || 0) + Math.max(0, n || 0);
        });
      });
    });
    Object.entries(pool.weapons || {}).forEach(([wk, n]) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, n || 0);
      groundByItem[wk] = (groundByItem[wk] || 0) + Math.max(0, n || 0);
    });
    queued.filter((q) => q.kind === 'ground').forEach((q) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[q.itemKey]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, q.lotSize || 0);
      groundByItem[q.itemKey] = (groundByItem[q.itemKey] || 0) + Math.max(0, q.lotSize || 0);
    });
    ukQueued.filter((j) => j.kind === 'ground').forEach((j) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[j.itemKey]?.category || 'infantryWeapon';
      groundByCat[cat] = (groundByCat[cat] || 0) + Math.max(0, j.lotSize || 0);
      groundByItem[j.itemKey] = (groundByItem[j.itemKey] || 0) + Math.max(0, j.lotSize || 0);
    });
    const groundTargetTotal = Math.max(60, Math.round(totalMen / 55));
    const poolByCat = {};
    Object.entries(pool.weapons || {}).forEach(([wk, n]) => {
      const cat = groundApi?.GROUND_WEAPON_TYPES?.[wk]?.category || 'infantryWeapon';
      poolByCat[cat] = (poolByCat[cat] || 0) + Math.max(0, n || 0);
    });
    const groundScore = (c) => {
      const sp = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey] || {};
      const capability = (sp.softAttack || 0) * 1.15 + (sp.hardAttack || 0) + (sp.airAttack || 0) * 0.9
        + (sp.coastalAttack || 0) * 0.45 + (sp.defense || 0) * 0.55 + (sp.armor || 0) * 0.7
        + (sp.towCap || 0) * 5 + (sp.buildPower || 0) * 0.8 + Math.max(0, (sp.speedMul || 1) - 0.8) * 5;
      const cost = Math.max(70, (c.cost?.fuel || 80) + (c.cost?.ammo || 80) + (c.cost?.cement || 100));
      const recency = 1 + Math.max(0, Math.min(12, (c.minYear || 1935) - 1935)) * 0.04;
      return Math.max(1, capability) * recency / Math.pow(cost, 0.30) / (1 + (groundByItem[c.weaponKey] || 0) / 75);
    };
    const pickGround = (usable) => {
      const year = strategicState.eraYear || 1935;
      const filtered = usable.filter((c) => {
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category;
        if ((poolByCat[cat] || 0) > 120) return false; // プール上限
        if (c.weaponKey === 'horse' || c.weaponKey.endsWith('_pack_horse')) {
          if ((pool.weapons.horse || 0) > 40) return false;
          if (year >= 1940 && usable.some((x) => x.weaponKey.includes('truck'))) return false; // 馬偏り抑制（国別トラック）
        }
        return true;
      });
      const list = filtered.length ? filtered : usable;
      const cats = [...new Set(list.map((c) => groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category || 'infantryWeapon'))];
      const deficit = (cat) => (groundTargetTotal * (groundShare[cat] ?? 0.05)) - (groundByCat[cat] || 0);
      cats.sort((a, b) => deficit(b) - deficit(a));
      for (const cat of cats) {
        if (deficit(cat) <= 0 && cats.length > 1) continue;
        const inCat = list.filter((c) => (groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category || 'infantryWeapon') === cat)
          .sort((a, b) => groundScore(b) - groundScore(a));
        if (inCat.length) return inCat[0];
      }
      return list[0] || null;
    };
    const topBases = prodBases.slice()
      .sort((a, b) => ((b.industry?.militaryFactory || 0) - (a.industry?.militaryFactory || 0)) || ((b.portLv || 0) - (a.portLv || 0)))
      .slice(0, 3);
    // 英国は現地工場数に依らず本土枠チャネル（最大3）で発注し、軽装備だけ現地工場を使う。
    const channels = side === 'UK' ? [0, 1, 2].map((idx) => ({ b: topBases[idx] || null, idx }))
      : topBases.map((b, idx) => ({ b, idx }));
    channels.forEach(({ b, idx }) => {
      if (b && (strategicState.factoryQueue || []).filter((q) => q.baseId === b.id && q.owner === side).length >= 1
        && side !== 'UK') return;
      const ukTransitBacklog = side === 'UK'
        ? (ensureUkOffmap(strategicState)?.queue || []).filter((j) => j.phase === 'transit')
          .reduce((a, j) => a + (j.tonnage || 0), 0) : 0;
      const ukBacklogOk = side !== 'UK' || ukTransitBacklog < ukOffmapShipping(strategicState).capacity * 1.5;
      const ukAirSlotFree = side !== 'UK'
        || (ukBacklogOk && ukOffmapBuildingCount(strategicState, 'aircraft') < ukOffmapSlotCap(strategicState, 'aircraft'));
      const wantAir = airDemand > 6 && airCat.length && (idx < 2 || !atWar) && ukAirSlotFree;
      if (wantAir) {
        const compat = airCat.filter((c) => (side === 'UK' || b.airType !== 'seaplane' || airApi?.AIRCRAFT_TYPES?.[c.airKey]?.isSeaplane)
          && (side !== 'UK' || ukOffmapAffordable(strategicState, 'aircraft', c))
          && productionCapLeft(c, c.airKey) > 0);
        const pick = compat.length ? pickAircraft(compat) : null;
        if (pick) {
          // 英国航空機は全て本土生産→輸送。現地工場では作らない。
          const res = side === 'UK' ? startUkOffmapJob(strategicState, 'aircraft', pick)
            : stockApi.startFactoryProduction(strategicState, b, 'aircraft', pick.airKey, side);
          if (res?.ok) {
            const cat = airApi?.AIRCRAFT_TYPES?.[pick.airKey]?.category || 'fighter';
            airByRole[cat] = (airByRole[cat] || 0) + (res.job.lotSize || pick.lotSize || 6);
            airByItem[pick.airKey] = (airByItem[pick.airKey] || 0) + (res.job.lotSize || pick.lotSize || 6);
            airDemand -= (res.job.lotSize || pick.lotSize || 6);
          }
          return;
        }
      }
      if (atWar && groundCat.length) {
        const ukPoolWeapons = side === 'UK'
          ? Object.values(pool.weapons || {}).reduce((a, c) => a + Math.max(0, c || 0), 0) : 0;
        const ukGroundHeld = Object.values(groundByCat).reduce((a, c) => a + Math.max(0, c || 0), 0);
        const ukGroundDemandOk = side !== 'UK'
          || (ukPoolWeapons < 150 && ukGroundHeld < groundTargetTotal * 1.15);
        const ukHeavySlotFree = side !== 'UK'
          || (ukBacklogOk && ukGroundDemandOk
            && ukOffmapBuildingCount(strategicState, 'ground') < ukOffmapSlotCap(strategicState, 'ground'));
        const localFree = Boolean(b) && (strategicState.factoryQueue || [])
          .filter((q) => q.baseId === b.id && q.owner === side).length < 1;
        const usable = groundCat.filter((c) => {
          if (productionCapLeft(c, c.weaponKey) <= 0) return false;
          if (side !== 'UK') return true;
          const cat = groundApi?.GROUND_WEAPON_TYPES?.[c.weaponKey]?.category;
          // 重装備は本土枠、軽装備（歩兵火器・輜重）はインド現地工場。
          return isUkHeavyGroundCategory(cat)
            ? (ukHeavySlotFree && ukOffmapAffordable(strategicState, 'ground', c))
            : (localFree && ukGroundDemandOk);
        });
        if (!usable.length) return;
        const pick = pickGround(usable);
        if (!pick) return;
        const pickCat = groundApi?.GROUND_WEAPON_TYPES?.[pick.weaponKey]?.category;
        const res = side === 'UK' && isUkHeavyGroundCategory(pickCat)
          ? startUkOffmapJob(strategicState, 'ground', pick)
          : (b ? stockApi.startFactoryProduction(strategicState, b, 'ground', pick.weaponKey, side) : { ok: false });
        if (res?.ok) {
          const cat = pickCat || 'infantryWeapon';
          groundByCat[cat] = (groundByCat[cat] || 0) + (res.job.lotSize || pick.lotSize || 4);
          groundByItem[pick.weaponKey] = (groundByItem[pick.weaponKey] || 0) + (res.job.lotSize || pick.lotSize || 4);
          poolByCat[cat] = (poolByCat[cat] || 0) + (res.job.lotSize || pick.lotSize || 4);
        }
      }
    });
  }

  // 3b. 輸入・供与による補充（軍需工場のない蘭印・仏印・タイと、生産基盤の小さい豪州、
  // 日本供与に頼る満州国軍。1937年飛行隊発足前は航空カタログが空のため陸装備のみ届く）
  // 平時は輸入購入、共通の敵と交戦中は供与（レンドリース型）で厚くなり、
  // 供給国と交戦・供給国の輸出枠在庫枯渇・船腹低下で細る。減耗のみにならないための経路。
  const IMPORT_SUPPLIERS = { NL: ['US', 'UK'], AU: ['UK', 'US'], FR: ['UK', 'US'], TH: ['US', 'JP'], MAN: ['JP'] };
  const IMPORT_BASE_RATE = { NL: 0.12, AU: 0.08, FR: 0.11, TH: 0.09, MAN: 0.06 };
  function importSupplyFactor(strategicState, side, supplier) {
    const hist = global.SolomonHistorical;
    const year = strategicState.eraYear || 1935, month = strategicState.eraMonth || 1;
    // 仏印は1940年6月の仏陥落以降、英米からの供与・輸入が止まる（ヴィシー化・日本進駐）
    if (side === 'FR' && (year > 1940 || (year === 1940 && month >= 6))) return 0;
    if (!hist?.isWarPair) return 0.75;
    if (hist.isWarPair(side, supplier, strategicState)) return 0;
    const others = (getLogi().ALL_FACTIONS || []).filter((o) => o !== side && o !== supplier);
    // 受入国が供給国の敵と同盟・共同交戦している場合（日本同盟タイへの米供与等）は遮断する。
    // 逆に供給国が受入国の敵と同盟している場合も同様。
    const alliedWithEnemy = others.some((o) =>
      (hist.isWarPair(supplier, o, strategicState) && hist.isAlliedPair?.(side, o, strategicState))
      || (hist.isWarPair(side, o, strategicState) && hist.isAlliedPair?.(supplier, o, strategicState)));
    if (alliedWithEnemy) return 0;
    const commonEnemy = others.some((o) => hist.isWarPair(side, o, strategicState) && hist.isWarPair(supplier, o, strategicState));
    if (commonEnemy) return 1.15;
    const sideAtWar = others.some((o) => hist.isWarPair(side, o, strategicState));
    const supplierAtWar = others.some((o) => hist.isWarPair(supplier, o, strategicState));
    if (sideAtWar && !supplierAtWar) return 0.45; // 中立国の輸出制限
    if (supplierAtWar) return 0.55; // 供給国自身の戦時需要
    return 0.75; // 平時輸入
  }
  // 供給国の供与原資: 工作機械輸出枠在庫。プールを持たない供給国（タイへの日本等）は
  // 自国拠点の工作機械備蓄を原資とし、実際に差し引く（無原資で供与しない）。
  function supplierMachineToolStock(strategicState, supplier) {
    const pool = global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.[supplier]?.machineTools;
    if (pool) return { pool, stock: Math.max(0, pool.stock || 0) };
    const stock = (strategicState.bases || []).filter((b) => b.owner === supplier)
      .reduce((a, b) => a + Math.max(0, b.machineTools || 0), 0);
    return { pool: null, stock };
  }
  function consumeSupplierMachineTools(strategicState, supplier, amount) {
    const { pool } = supplierMachineToolStock(strategicState, supplier);
    if (pool) { pool.stock = Math.max(0, pool.stock - amount); return; }
    let left = amount;
    (strategicState.bases || []).filter((b) => b.owner === supplier && (b.machineTools || 0) > 0)
      .sort((a, b) => (b.machineTools || 0) - (a.machineTools || 0))
      .forEach((b) => {
        if (left <= 0) return;
        const take = Math.min(left, b.machineTools || 0);
        b.machineTools -= take;
        left -= take;
      });
  }
  const IMPORT_POOL_COST = 30; // 1回（航空機最大4機＋装備）の供与に要する工作機械原資
  // 輸入・供与補充への港接近率接続（2026-12-24 輸出側封鎖）:
  // 受入国の港（港Lv2以上・非河川港、港Lv加重）の接近率から係数
  // 0.5＋0.5×接近率を作り、供給国の積出側係数（貿易の輸出側封鎖と共通）と
  // 合わせてクレジット蓄積へ掛ける。船腹係数とは別要因のため感応度は半分。
  // 原資消費量は変えず、届く頻度だけが細る。
  function importBlockadeInfo(strategicState, side, supplier) {
    const hist = global.SolomonHistorical;
    const arrival = hist?.seaSupplyArrival ? hist.seaSupplyArrival(strategicState, side) : null;
    const approachById = new Map();
    let wTotal = 0, wRate = 0;
    (strategicState.bases || []).forEach((b) => {
      const rate = arrival?.byBase?.[b.id]?.approachRate ?? 1;
      approachById.set(b.id, rate);
      if (b.owner === side && !b.riverPort && (b.portLv || 0) >= 2) {
        wTotal += b.portLv; wRate += b.portLv * rate;
      }
    });
    // 受入港が無い場合は満額に戻さず接近率0（下限係数0.5）とする。
    // 内陸飛行場など港でない拠点の接近率は受入港平均で代表させ、
    // 接近率1として沿岸拠点より優先されないようにする（2026-12-24監査）
    const recipientApproach = wTotal > 0 ? wRate / wTotal : 0;
    (strategicState.bases || []).forEach((b) => {
      if (!(b.owner === side && !b.riverPort && (b.portLv || 0) >= 2)) {
        approachById.set(b.id, recipientApproach);
      }
    });
    const recipientFactor = 0.5 + 0.5 * Math.max(0, Math.min(1, recipientApproach));
    const exportFactor = global.SolomonStrategicTrade?.tradeExportBlockadeInfo
      ? global.SolomonStrategicTrade.tradeExportBlockadeInfo(strategicState, side, supplier, 'machineTools').factor : 1;
    return { factor: recipientFactor * exportFactor, recipientFactor, exportFactor, recipientApproach, approachById };
  }
  function runImportedReplenishment(strategicState, side) {
    const suppliers = IMPORT_SUPPLIERS[side];
    if (!suppliers || side === (strategicState.playerSide || 'JP')) return null;
    const world = getWorld(), airApi = global.SolomonAircraft;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.airbaseLv || 0) > 0
      && ['airfield', 'seaplane'].includes(b.airType));
    // 飛行場を失っても陸装備供与は続けられるよう、自軍拠点が残る限り進める
    if (!ownBases.length && !(strategicState.bases || []).some((b) => b.owner === side)) return null;
    if (!strategicState.importReplenishment || typeof strategicState.importReplenishment !== 'object') strategicState.importReplenishment = {};
    const rec = strategicState.importReplenishment[side]
      || (strategicState.importReplenishment[side] = { credit: 0, totalAircraft: 0, totalEquipment: 0, lastSupplier: null });
    rec.credit = Number.isFinite(rec.credit) ? Math.max(0, Math.min(1.5, rec.credit)) : 0;
    rec.totalAircraft = Number.isFinite(rec.totalAircraft) ? Math.max(0, rec.totalAircraft) : 0;
    rec.totalEquipment = Number.isFinite(rec.totalEquipment) ? Math.max(0, rec.totalEquipment) : 0;

    // 船腹が尽きれば輸送できない（下限で誤魔化さず停止）。低下時は比例して減衰する。
    const ship = strategicState.historical?.shipping?.[side];
    const cargoTonnage = ship ? Math.max(0, ship.cargo || 0) : null;
    const shippingMul = cargoTonnage === 0 ? 0
      : Math.max(0, Math.min(1, global.SolomonHistorical?.shippingMultiplier?.(strategicState, side, 'iron') ?? 1));
    if (shippingMul <= 0) return { side, factor: 0, delivered: 0, reason: 'noShipping' };

    // 供給国は原資（プール/備蓄）が実在する候補から選ぶ。枯渇した供給国では継続しない。
    const playerSide = strategicState.playerSide || 'JP';
    const scored = suppliers.filter((supplier) => supplier !== playerSide
      || global.SolomonHistorical?.isAlliedPair?.(side, supplier, strategicState)).map((supplier) => ({ // プレイヤー国は同盟供与の場合のみ原資を引く
      supplier,
      factor: importSupplyFactor(strategicState, side, supplier),
      stock: supplierMachineToolStock(strategicState, supplier).stock,
      // プレイヤーの工作機械は外交画面で設定した供与上限の範囲内だけ消費する（無断消費の解消）
      aidRemaining: supplier === playerSide
        ? (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) : Infinity
    })).filter((x) => x.factor > 0 && x.stock >= IMPORT_POOL_COST && x.aidRemaining >= IMPORT_POOL_COST
      // 英国供与は東洋配分原資の工作機械も同じ勘定から引くため、枯渇時は供与元になれない
      && (x.supplier !== 'UK'
        || (ensureUkOffmap(strategicState)?.stock?.machineTools || 0) >= UK_OFFMAP.supplyAidMachineTools));
    // 供給国選択にも封鎖係数を効かせる（積出港が封鎖された供給国より
    // 安全な供給国を優先する。2026-12-24監査）
    scored.forEach((x) => { x.blockade = importBlockadeInfo(strategicState, side, x.supplier); });
    scored.sort((a, b) => b.factor * b.blockade.factor - a.factor * a.blockade.factor);
    if (!scored.length) {
      const aidBlocked = suppliers.includes(playerSide)
        && global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState)
        && importSupplyFactor(strategicState, side, playerSide) > 0
        && supplierMachineToolStock(strategicState, playerSide).stock >= IMPORT_POOL_COST
        && (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) < IMPORT_POOL_COST;
      return { side, factor: 0, delivered: 0, reason: aidBlocked ? 'aidCap' : 'noSupplierStock' };
    }
    const { supplier, factor } = scored[0];
    // 原資が薄いほど減衰（30で0.5倍、60以上で等倍）
    const poolMul = Math.min(1, 0.5 + scored[0].stock / 120);
    // 受入港・積出港の封鎖圧で補充の届く頻度が細る（原資消費量は不変）
    const blockade = scored[0].blockade;
    rec.credit = Math.min(1.5, rec.credit + (IMPORT_BASE_RATE[side] || 0.25) * factor * shippingMul * poolMul * blockade.factor);
    if (rec.credit < 1) return { side, supplier, factor, credit: rec.credit, delivered: 0, blockadeFactor: blockade.factor };

    // 航空と陸装備は分離して判定する（2026-12-26監査）。航空カタログが空
    // （1937年2月以前の満州国軍）・航空満杯・搭乗員不足でも、陸装備だけの
    // 自動供与は届く。逆に陸装備候補が無くても航空供与は止まらない。
    // クレジット・工作機械原資・供与上限の消費は1回分で共通とし、
    // どちらか一方でも納入できたときだけ消費する。
    const yearNow = strategicState.eraYear || 1935;
    const monthNow = strategicState.eraMonth || 1;
    const capOf = (b) => global.SolomonStrategicStockpile?.effectiveAirCap?.(b) ?? ((b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12));
    const airUnitsOf = (b) => getLogi().baseAirHeldCount?.(b) ?? Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0); // 修理中機も容量・総数に含める
    let airPlan = null;
    {
      const airCat = world.getAvailableAircraftCatalog?.(strategicState, side) || [];
      const totalCap = ownBases.reduce((a, b) => a + capOf(b), 0);
      const poolAir = Object.values(global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side)?.aircraft || {})
        .reduce((a, v) => a + Math.max(0, v || 0), 0);
      const queuedAir = (strategicState.factoryQueue || []).filter((q) => q.owner === side && q.kind === 'aircraft')
        .reduce((a, q) => a + Math.max(0, q.lotSize || 0), 0);
      // 工場生産と輸入の二重経路（豪州等）は需要上限で抑制する
      const totalAir = ownBases.reduce((a, b) => a + airUnitsOf(b), 0) + poolAir + queuedAir;
      const sideAtWar = (getLogi().ALL_FACTIONS || []).some((o) => o !== side && global.SolomonHistorical?.isWarPair?.(side, o, strategicState));
      // 満杯拠点は到着先から外す（接近率優先で満杯の安全拠点が選ばれ
      // 配送が止まり続ける経路の封鎖。2026-12-24監査）
      const compatibleBases = (airCat.length && totalCap > 0 && totalAir < totalCap * (sideAtWar ? 0.85 : 0.65))
        ? ownBases.filter((b) => (b.iron || 0) > 0 && (b.ammo || 0) > 0
          && capOf(b) - airUnitsOf(b) > 0
          && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side)
          && airCat.some((c) => b.airType !== 'seaplane' || airApi?.AIRCRAFT_TYPES?.[c.airKey]?.isSeaplane))
        : [];
      // 到着拠点は空き割合を主とし、封鎖圧の弱い（接近率の高い）拠点を優先する
      const target = compatibleBases.slice().sort((a, b) => {
        const ra = airUnitsOf(a) / Math.max(1, capOf(a));
        const rb = airUnitsOf(b) / Math.max(1, capOf(b));
        const scoreA = ra - 0.25 * (blockade.approachById.get(a.id) ?? 1);
        const scoreB = rb - 0.25 * (blockade.approachById.get(b.id) ?? 1);
        return scoreA - scoreB;
      })[0] || null;
      if (target) {
        const room = capOf(target) - airUnitsOf(target);
        // 到着拠点の資材（鉄鋼・弾薬）が無ければ受け入れ整備ができず停止、不足時は比例減衰
        const materialMul = Math.min(1, Math.max(0, target.iron || 0) / 40, Math.max(0, target.ammo || 0) / 30);
        const compatible = airCat.filter((c) => {
          const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey];
          // 他国専用の国内組立機（ホークII/III等）は輸入補充の対象にしない（総数上限の迂回防止）
          if (sp?.procurement?.assemblyOnly && sp.procurement.owner && sp.procurement.owner !== side) return false;
          // 供与機は供給国が今回の供給元の場合のみ届く（日本供与機が米供給で届かない）
          if (sp?.procurement?.mode === 'aid' && sp.procurement.supplier && sp.procurement.supplier !== supplier) return false;
          if (world.limitedCapRoom && world.limitedCapRoom(strategicState, side, 'aircraft', c.airKey) <= 0) return false;
          return target.airType !== 'seaplane' || sp?.isSeaplane;
        });
        if (room > 0 && materialMul > 0 && compatible.length) {
          // 機種選択: 既存配備機種に整備共通化ボーナスを与えつつ、能力・年代で評価する。
          // カタログ先頭固定だと新型（バッファロー以降等）が永遠に選ばれないため。
          const airScore = (c) => {
            const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey] || {};
            const power = (sp.airCombat || 0) * 2 + (sp.bombPower || 0) * 0.6 + (sp.reconPower || 0) * 1.5 + (sp.defense || 0);
            const recency = Math.max(0, 6 - Math.max(0, yearNow - (sp.build?.minYear || 1935)) * 1.2);
            const commonality = (target.airUnits?.[c.airKey] || 0) > 0 ? 10 : 0;
            return power + recency + commonality;
          };
          const pick = compatible.slice().sort((a, b) => airScore(b) - airScore(a))[0];
          global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
          const crewRoom = global.SolomonStrategicStockpile?.aircrewSupportedDeploy
            ? global.SolomonStrategicStockpile.aircrewSupportedDeploy(strategicState, side) : 0;
          const deliveredAir = Math.max(0, Math.min(4, room, Math.round(4 * materialMul), crewRoom,
            world.limitedCapRoom ? world.limitedCapRoom(strategicState, side, 'aircraft', pick.airKey) : Infinity));
          if (deliveredAir > 0) airPlan = { target, pick, delivered: deliveredAir };
        }
      }
    }
    // 陸装備の納入計画（変更はまだ加えない）。保有・生涯上限でクランプし、
    // 配備先は兵科一致サブユニットを優先する（高射砲は対空、装甲車は機甲。
    // 一致する受け皿が無い／上限超過分は備蓄へ回す。2026-12-26監査）。
    let groundPlan = null;
    {
      const groundApi = global.SolomonGround;
      const equipmentCapOf = (u) => Math.max(12, Math.min(80, Math.round((u.manpower || 0) / 200)));
      const equipmentTotalOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
      const capRoomOf = (key) => (world.limitedCapRoom
        ? world.limitedCapRoom(strategicState, side, 'ground', key) : Infinity);
      const allowedCatsOf = (key) => {
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[key]?.category;
        // 高射砲・装甲車両は兵科一致のサブユニットにだけ直接配備する
        if (cat === 'antiAir') return ['antiAir'];
        if (cat === 'armor') return ['armor'];
        return global.SolomonStrategicStockpile?.EQUIP_UNIT_CATEGORIES?.[cat] || null;
      };
      const unitCatOfEquip = (key) => ({
        infantryWeapon: 'infantry', artillery: 'artillery', antiAir: 'antiAir',
        armor: 'armor', logistics: 'logistics', coastalArtillery: 'coastalArtillery'
      })[groundApi?.GROUND_WEAPON_TYPES?.[key]?.category] || null;
      const ownGroundBases = (strategicState.bases || []).filter((b) => b.owner === side);
      const orderedBases = [...(airPlan ? [airPlan.target] : []),
        ...ownGroundBases.filter((b) => b !== airPlan?.target)];
      const unitCandidates = orderedBases.flatMap((b) => (b.groundUnits || [])
        .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0)
        .map((u) => ({ unit: u, base: b })));
      const findUnitFor = (key) => {
        const allowed = allowedCatsOf(key);
        const exact = unitCatOfEquip(key);
        return unitCandidates
          .filter(({ unit }) => (!allowed || allowed.includes(unit.category || 'infantry'))
            && equipmentTotalOf(unit) < equipmentCapOf(unit))
          .sort((a, b) => ((b.unit.category === exact) - (a.unit.category === exact))
            || (((b.unit.equipment?.[key] || 0) > 0) - ((a.unit.equipment?.[key] || 0) > 0)))[0] || null;
      };
      let key = null;
      if (side === 'MAN') {
        // 満州国軍は日本供与装備を優先し、国内生産装備を供与名目で増やさない。
        // 供与候補は procurementCandidates（解禁年・調達期間・総数上限）に
        // 供給元（日本）と保有・生涯上限（limitedCapRoom）を重ねて絞る。
        // 八九式重擲弾筒・九二式重機関銃・九四式37mmはこの経路でのみ届く。
        const transportApi = global.SolomonStrategicTransport;
        const aidCands = (transportApi?.procurementCandidates
          ? transportApi.procurementCandidates(strategicState, 'ground', side, 'aid', { year: yearNow, month: monthNow })
          : Object.entries(groundApi?.GROUND_WEAPON_TYPES || {})
            .filter(([, sp]) => sp?.procurement?.mode === 'aid' && sp.procurement.owner === side)
            .map(([k, sp]) => ({ key: k, sp, weight: sp.procurement.weight || 1 })))
          .filter(({ key: k, sp }) => {
            const pr = sp?.procurement || {};
            if (pr.supplier && pr.supplier !== supplier) return false;
            if (Number.isFinite(sp?.build?.maxYear) && yearNow > sp.build.maxYear) return false;
            return capRoomOf(k) > 0;
          })
          // 保有率の低い供与装備から回し、特定装備だけが上限まで積み上がらないようにする
          .sort((a, b) => {
            const ratio = ({ key: k, sp }) => (world.countLimitedHoldings
              ? world.countLimitedHoldings(strategicState, side, 'ground', k) : 0)
              / Math.max(1, world.limitedCapOf?.('ground', k)?.total || sp?.procurement?.totalCap || 999);
            return ratio(a) - ratio(b) || (b.weight || 1) - (a.weight || 1) || a.key.localeCompare(b.key);
          });
        key = aidCands[0]?.key || null;
      } else {
        const allowedFor = (unit, k) => {
          const allowed = allowedCatsOf(k);
          return !allowed || allowed.includes(unit.category || 'infantry');
        };
        // 生産終了済みの既存装備は輸入・供与でも新規補充しない（終了年の迂回防止）。
        const productionOpenForImport = (k) => {
          const entry = world.getProductionWindow?.('ground', k, side)
            || world.getProductionWindow?.('ground', k, null);
          return !entry || !Number.isFinite(entry.maxYear) || yearNow <= entry.maxYear;
        };
        // 既存装備の補充を優先する（上限到達分は候補から外す。FT等の生涯上限迂回防止）
        for (const { unit } of unitCandidates) {
          if (equipmentTotalOf(unit) >= equipmentCapOf(unit)) continue;
          const suitable = Object.entries(unit.equipment || {})
            .filter(([k, v]) => (v || 0) > 0 && allowedFor(unit, k)
              && productionOpenForImport(k) && capRoomOf(k) > 0)
            .sort((a, b) => (b[1] || 0) - (a[1] || 0));
          if (suitable.length) { key = suitable[0][0]; break; }
        }
        if (!key) {
          // 自陣営カタログ（解禁済み・上限内）を外国製既定装備より優先する。
          const ownGround = (world.getAvailableGroundCatalog?.(strategicState, side) || [])
            .filter((c) => capRoomOf(c.weaponKey) > 0)
            .sort((a, b) => {
              const ga = groundApi?.GROUND_WEAPON_TYPES?.[a.weaponKey] || {}, gb = groundApi?.GROUND_WEAPON_TYPES?.[b.weaponKey] || {};
              const score = (g) => (g.softAttack || 0) + (g.hardAttack || 0) + (g.airAttack || 0) + (g.coastalAttack || 0) * 0.5
                + Math.max(0, 6 - Math.max(0, yearNow - (g.build?.minYear || 1935)) * 1.2);
              return score(gb) - score(ga);
            });
          key = ownGround[0]?.weaponKey || null;
          if (!key && !(world.GROUND_BUILD_CATALOG || []).some((c) => c.owner === side)) {
            // 自陣営カタログ自体が無い陣営だけ、汎用既定装備の抽象で残す。
            // 自陣営カタログがある陣営の備蓄へ外国製既定装備を入れない。
            key = yearNow >= 1942 ? 'bofors_40mm' : 'cn_20mm_aa';
          }
        }
      }
      if (key) {
        const total = Math.max(0, Math.min(3, capRoomOf(key)));
        // 受け入れ整備の資材がある拠点を原資控除先にする（航空到着拠点を優先）
        const groundBase = airPlan?.target || orderedBases.find((b) => (b.iron || 0) > 0 && (b.ammo || 0) > 0
          && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side)) || null;
        if (total > 0 && groundBase) {
          const found = findUnitFor(key);
          const toUnit = found
            ? Math.max(0, Math.min(total, equipmentCapOf(found.unit) - equipmentTotalOf(found.unit))) : 0;
          const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side);
          const pooled = pool ? total - toUnit : 0;
          const deliveredGround = toUnit + pooled;
          if (deliveredGround > 0) {
            groundPlan = { key, base: groundBase, unit: found?.unit || null, toUnit, pooled, total: deliveredGround };
          }
        }
      }
    }
    if (!airPlan && !groundPlan) {
      return { side, supplier, factor, credit: rec.credit, delivered: 0, equipmentDelivered: 0, blockadeFactor: blockade.factor };
    }
    rec.credit -= 1;
    rec.lastSupplier = supplier;
    consumeSupplierMachineTools(strategicState, supplier, IMPORT_POOL_COST);
    let aidConsumed = 0;
    if (supplier === playerSide) {
      const aid = global.SolomonHistorical?.consumeAllyAid?.(strategicState, side, IMPORT_POOL_COST);
      aidConsumed = aid?.ok ? IMPORT_POOL_COST : 0;
    }
    if (supplier === 'UK') {
      // 統合勘定: 供与の工作機械は東洋補充・商船建造と同じ原資プールからも引く
      const o = ensureUkOffmap(strategicState);
      if (o) {
        o.stock.machineTools = Math.max(0, (o.stock.machineTools || 0) - UK_OFFMAP.supplyAidMachineTools);
        o.spent.machineTools = (o.spent.machineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
        o.spent.aidMachineTools = (o.spent.aidMachineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
      }
    }
    const target = airPlan?.target || groundPlan.base;
    target.iron = Math.max(0, (target.iron || 0) - Math.min(target.iron || 0, 40));
    target.ammo = Math.max(0, (target.ammo || 0) - Math.min(target.ammo || 0, 30));
    let delivered = 0;
    if (airPlan) {
      delivered = airPlan.delivered;
      rec.totalAircraft += delivered;
      // 生涯上限台帳へは配備を加える前にcommitする。加えた後にcommitすると
      // 台帳種付けが納入分を含んだ保有を拾い、同じ分を二重計上する（監査修正）。
      world.commitLimitedCap?.(strategicState, side, 'aircraft', airPlan.pick.airKey, delivered);
      airApi?.initBaseAirUnits?.(airPlan.target);
      airPlan.target.airUnits[airPlan.pick.airKey] = (airPlan.target.airUnits[airPlan.pick.airKey] || 0) + delivered;
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, delivered);
    }
    let equipmentDelivered = 0;
    if (groundPlan) {
      // 陸装備も配備・備蓄へ加える前に台帳commit（航空と同じ二重計上防止）
      world.commitLimitedCap?.(strategicState, side, 'ground', groundPlan.key, groundPlan.total);
      if (groundPlan.toUnit > 0 && groundPlan.unit) {
        if (!groundPlan.unit.equipment) groundPlan.unit.equipment = {};
        groundPlan.unit.equipment[groundPlan.key] = (groundPlan.unit.equipment[groundPlan.key] || 0) + groundPlan.toUnit;
        global.SolomonStrategicStockpile?.recalcEquipmentFill?.(groundPlan.unit);
      }
      if (groundPlan.pooled > 0) {
        const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side);
        if (pool) pool.weapons[groundPlan.key] = (pool.weapons[groundPlan.key] || 0) + groundPlan.pooled;
      }
      equipmentDelivered = groundPlan.toUnit;
      rec.totalEquipment += equipmentDelivered;
      rec.totalEquipmentPooled = (rec.totalEquipmentPooled || 0) + groundPlan.pooled;
    }
    getEcon().syncBaseFuelTotal?.(target);
    return { side, supplier, factor, credit: rec.credit, delivered, equipmentDelivered,
      equipmentPooled: groundPlan?.pooled || 0, groundDelivered: groundPlan?.total || 0,
      groundKey: groundPlan?.key || null, baseId: target.id, airKey: airPlan?.pick.airKey || null, aidConsumed };
  }

  // 河川艦艇を含む艦隊か（河川港第2段階2a。純河川だけでなく海洋艦との
  // 混成艦隊も、河川艦艇が外洋航行不可のため通常出撃・護衛・迎撃・哨戒・
  // 侵攻には出さず、帰投のみ行う。判定は logistics の公開APIに寄せる）
  const fleetHasRiverineShips = (f) => {
    const logi = getLogi();
    if (logi.fleetRiverineShips) return logi.fleetRiverineShips(f).length > 0;
    return (f?.ships || []).some((sh) => !sh.sunk && global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.riverine);
  };
  // 帰投計画が全候補港で失敗したときの再試行間隔（ターン）。艦隊運用は
  // 3ターン輪番のため約2回分空け、毎回の全港Dijkstraを避ける。
  // 保持先は艦隊の aiRiverineHomeRetryTurn（数値のみ）。セーブは艦隊
  // オブジェクトの展開保存なのでそのまま残り、旧セーブでは未定義＝
  // 即時再試行として読める。成功・入港時は削除して保存容量を増やさない。
  const RIVERINE_HOME_RETRY_TURNS = 6;

  // 河川港第3段階3a AI艦隊分離（2026-12-23）:
  // AI陣営の混成艦隊（河川艦艇＋海洋艦）は、河川艦艇の外洋航行不可に
  // 引きずられて艦隊全体が帰投のみになる（第2段階2a）ため、AIターン
  // 冒頭（侵攻処理の前）に二分割する。海洋艦＝本隊（元のID・名前・
  // 停泊・waypoint・侵攻作戦・積載部隊・貨物・機材を保持）、河川艦艇＝
  // 新艦隊（停泊地・海域・mission・stance・intelを引き継ぐ）。
  // 既存 splitFleet は停泊状態が落ちる・貨物で拒否・修理中拒否・
  // mission/intel非引継ぎのため使わず、AI専用処理をここに新設する。
  // 初期配備は分けず、初回AIターンで解く（史実編成の表示と旧セーブを
  // 同じ経路で処理する）。プレイヤー艦隊は自動分離しない。
  // 定期輸送船団（配備予約中の艦を含む）・海戦判断待ち参加艦隊・
  // 戦域離脱中は後回し。修理・改装中の河川艦艇は工事港に停泊中なら
  // 工事継続で分離可、それ以外は後回し。燃料は隻数比按分（合計保存）、
  // 弾薬・真水は%複写。条約港停泊中だった場合、海洋艦側は資格
  // （河川艦艇含有）を失うので停泊を引き継がず出港・帰投し、河川側は
  // 条約港停泊を継続する。分離後は両艦隊とも再試行印を消し、同ターン
  // の侵攻・艦隊運用で即時再計画できる状態にする。
  let riverineSplitSeq = 0;
  function runAiRiverineFleetSeparation(strategicState, side, logs = []) {
    const logi = getLogi(), shipApi = global.SolomonShips;
    if (!strategicState || !shipApi || side === (strategicState.playerSide || 'JP')) return [];
    const turn = strategicState.currentTurn || 1;
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const encounterFleetIds = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const isRiverine = (sh) => Boolean(shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    const oceanFleetType = (ships) => {
      const roles = ships.map((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.role || 'DD');
      if (roles.some((r) => global.SolomonConstants.CARRIER_ROLES.includes(r))) return 'CV';
      if (roles.includes('TP')) return 'TP';
      for (const r of ['BB', 'CA', 'CL', 'DD']) if (roles.includes(r)) return r;
      if (roles.some((r) => ['AMC', 'CS', 'AV'].includes(r))) return 'CA';
      if (roles.some((r) => ['LSV', 'AO', 'AR', 'AF'].includes(r))) return 'TP';
      return 'DD';
    };
    const split = [];
    // 分離で艦隊一覧が増えるため、対象は開始時点の複写で回す
    [...(strategicState.fleets || [])].forEach((fleet) => {
      if (fleet.owner !== side || fleet.withdrawDest || fleet.aiRiverBlockade
        || routeFleetIds.has(fleet.id) || encounterFleetIds.has(fleet.id)) return; // 封鎖ミッション中は分離しない（3b）
      const alive = (fleet.ships || []).filter((sh) => !sh.sunk);
      const riverine = alive.filter(isRiverine);
      const ocean = alive.filter((sh) => !isRiverine(sh));
      if (!riverine.length || !ocean.length) return;
      if (alive.some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach)) return;

      const dockBase = fleet.dockedBaseId
        ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
      // 修理・改装中の艦は、工事港に友好停泊を継続できる側だけ分離可
      // （2026-12-23監査: 条約港・非友好港・入港不可港で分離すると、
      // 工事側は移動も工事進行もできず永久に詰む。海洋艦側も同じ）。
      const jobSideOk = (ships) => {
        if (!ships.some((sh) => sh.repairJob || sh.refitJob)) return true;
        if (!dockBase || !(dockBase.owner === side
          || logi.isAlliedFaction?.(dockBase.owner, side))) return false;
        const probe = { owner: side, lat: fleet.lat, lon: fleet.lon, ships };
        if (!logi.canFleetDock?.(probe, dockBase).ok) return false;
        return ships.every((sh) => {
          const job = sh.repairJob || sh.refitJob;
          if (!job) return true;
          if (job.baseId !== dockBase.id) return false;
          const preset = sh.refitJob
            ? shipApi.REFIT_PRESETS?.[sh.refitJob.presetKey] : null;
          return !preset?.requiresDockyard
            || (dockBase.isDockyard && (dockBase.portLv || 0) >= 4);
        });
      };
      if (!jobSideOk(riverine) || !jobSideOk(ocean)) return;
      // 積載は海洋艦側に残るため、分離後の容量を超える場合は後回し
      // （河川艦艇の即席輸送枠が消えて容量不変条件が壊れる。監査）
      const oceanProbe = { ...fleet, ships: ocean };
      const oceanCap = logi.getFleetCargoCapacity?.(oceanProbe);
      if (oceanCap) {
        const troopMen = (fleet.troopLoad || [])
          .reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
        const cargoWeight = logi.getFleetUsedCargoWeight?.(fleet) || 0;
        if (troopMen > (oceanCap.maxTroops || 0)
          || cargoWeight > (oceanCap.maxSupply || 0)) return;
      }
      // 洋上分離は河川側が帰投計画を引ける場合だけ（沿岸上限の外で
      // 分離すると河川側が永久漂流する。停泊中は停泊資格で判定済み）
      if (!dockBase) {
        const riverProbe = { owner: side, lat: fleet.lat, lon: fleet.lon, ships: riverine };
        const homes = (strategicState.bases || [])
          .filter((b) => b.isPort !== false && (b.portLv || 0) >= 1
            && logi.canFleetDock?.(riverProbe, b).ok
            && (b.owner === side || b.accessOwner === side
              || logi.isAlliedFaction?.(b.owner, side)
              || logi.canFleetTreatyDock?.(strategicState, riverProbe, b)))
          .sort((a, b) => logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
            - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon))
          .slice(0, 8);
        const canHome = homes.some((b) =>
          logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) <= 30
          || logi.planFleetRouteToBase?.(strategicState, riverProbe, b).ok);
        if (!canHome) return;
      }
      const wasTreatyDock = Boolean(dockBase && logi.canFleetTreatyDock?.(strategicState, fleet, dockBase));
      const ratio = riverine.length / alive.length;
      // 燃料按分は合計保存を優先する（0・1・負数・上限超過の異常値でも
      // 水増し・負燃料を作らない。2026-12-23監査）
      const finiteOr = (v, dflt) => (Number.isFinite(Number(v)) && v !== null && v !== ''
        ? Number(v) : dflt);
      const totalMaxFuel = Math.max(0, Math.round(finiteOr(fleet.maxFuel, 1000)));
      const riverMaxFuel = totalMaxFuel >= 2
        ? Math.max(1, Math.min(totalMaxFuel - 1, Math.round(totalMaxFuel * ratio)))
        : Math.round(totalMaxFuel * ratio);
      const totalFuel = Math.max(0, Math.min(totalMaxFuel,
        Math.round(finiteOr(fleet.fuel, 0))));
      const riverFuel = Math.min(riverMaxFuel, Math.round(totalFuel * ratio));
      const totalBaseFuel = Math.max(0, Math.round(finiteOr(fleet.baseFuelPerHour, 10)));
      const riverBaseFuel = totalBaseFuel >= 2
        ? Math.max(1, Math.min(totalBaseFuel - 1, Math.round(totalBaseFuel * ratio)))
        : Math.round(totalBaseFuel * ratio);
      let riverId;
      do {
        riverId = `${fleet.id}_river_${turn}_${++riverineSplitSeq}`;
      } while ((strategicState.fleets || []).some((f) => f.id === riverId));
      const clonePlain = (v) => (v ? JSON.parse(JSON.stringify(v)) : undefined);
      // 名前欠落・再分離でも「undefined」や「（河川部隊）（河川部隊）」を
      // 作らない（2026-12-23監査）
      const baseName = String(fleet.name || fleet.short || '艦隊')
        .replace(/(?:（河川部隊）)+$/, '');
      const baseShort = String(fleet.short || fleet.name || '艦隊')
        .replace(/(?:河川隊)+$/, '');
      const riverFleet = {
        id: riverId, name: `${baseName}（河川部隊）`, short: `${baseShort}河川隊`,
        owner: side, type: 'PB',
        formation: fleet.formation === 'ring' ? 'double_column' : (fleet.formation || 'double_column'),
        spawnTurn: fleet.spawnTurn ?? turn, lat: fleet.lat, lon: fleet.lon,
        strategicZoneId: fleet.strategicZoneId, dockedBaseId: null,
        speedMode: fleet.speedMode || 'cruise', radioSilence: fleet.radioSilence !== false,
        fuel: riverFuel, maxFuel: riverMaxFuel,
        ammoPct: fleet.ammoPct ?? 100, waterPct: fleet.waterPct ?? 100,
        baseFuelPerHour: riverBaseFuel, ecoFuelMultiplier: fleet.ecoFuelMultiplier ?? 0.55,
        maxFuelMultiplier: fleet.maxFuelMultiplier || 1.8,
        ...(fleet.maxShips ? { maxShips: fleet.maxShips } : {}),
        ...(fleet.mission ? { mission: fleet.mission } : {}),
        ...(fleet.stance ? { stance: fleet.stance } : {}),
        ...(fleet.portOpDoneTurn !== undefined ? { portOpDoneTurn: fleet.portOpDoneTurn } : {}),
        ...(fleet.aiLastReconTurn !== undefined ? { aiLastReconTurn: fleet.aiLastReconTurn } : {}),
        zigzag: Boolean(fleet.zigzag), aswSweepMode: Boolean(fleet.aswSweepMode),
        tacticalCommand: false, cargoLoad: null, equipmentCargo: null, troopLoad: null,
        waypoints: [], collisionIsland: null, withdrawDest: null,
        knownBy: clonePlain(fleet.knownBy) || {}, intel: clonePlain(fleet.intel),
        ships: riverine
      };

      // 本隊（海洋艦）: ID・名前・waypoint・侵攻作戦・積載はそのまま。
      // 撃沈艦は本隊に残す（splitFleet と同じ扱い）。
      fleet.ships = [...ocean, ...(fleet.ships || []).filter((sh) => sh.sunk)];
      fleet.maxFuel = totalMaxFuel - riverMaxFuel;
      fleet.fuel = Math.max(0, Math.min(fleet.maxFuel, totalFuel - riverFuel));
      fleet.baseFuelPerHour = totalBaseFuel - riverBaseFuel;
      if (!['TP', 'SS'].includes(fleet.type)) fleet.type = oceanFleetType(ocean);
      if (fleet.type === 'TP') {
        fleet.tacticalCommand = Boolean(fleet.tacticalCommand) && Boolean(logi.hasConvoyEscortShip?.(fleet));
      }
      delete fleet.aiRiverineHomeRetryTurn;

      // 停泊の引き継ぎ判定。友好港で遡航区分内なら両艦隊とも停泊継続。
      // 条約港は河川側だけが資格を持つ。入港不可の停泊（遡航区分超過・
      // 非友好港の旧セーブ等）は該当側だけ解除する。
      const friendlyDock = Boolean(dockBase && (dockBase.owner === side
        || dockBase.accessOwner === side || logi.isAlliedFaction?.(dockBase.owner, side)));
      const riverDockValid = Boolean(dockBase && logi.canFleetDock?.(riverFleet, dockBase).ok
        && (friendlyDock || logi.canFleetTreatyDock?.(strategicState, riverFleet, dockBase)));
      riverFleet.dockedBaseId = riverDockValid ? dockBase.id : null;
      const oceanDockValid = Boolean(dockBase && !wasTreatyDock && friendlyDock
        && logi.canFleetDock?.(fleet, dockBase).ok);
      if (!dockBase && fleet.dockedBaseId) fleet.dockedBaseId = null; // 消えた停泊先
      if (dockBase && !oceanDockValid) {
        fleet.dockedBaseId = null;
        // 侵攻作戦中・航路保持中はその計画を優先し、帰投航路で上書きしない
        if (!fleet.aiInvasionTargetId && !fleet.waypoints?.length) {
          // 帰投は河川via経路を含む計画経由を優先する（内陸河川港・
          // 条約港から海路直行生成すると陸地を横断する。2026-12-23監査）
          const homeCandidates = (strategicState.bases || [])
            .filter((b) => b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 1
              && (b.owner === side || logi.isAlliedFaction?.(b.owner, side)))
            .sort((a, b) => ((b.owner === side) - (a.owner === side))
              || ((b.portLv || 0) >= 2) - ((a.portLv || 0) >= 2)
              || logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
                - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon))
            .slice(0, 10);
          let routed = false;
          for (const home of homeCandidates) {
            if (logi.calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) <= 30) {
              fleet.dockedBaseId = home.id; fleet.lat = home.lat; fleet.lon = home.lon;
              fleet.waypoints = []; routed = true; break;
            }
            const plan = logi.planFleetRouteToBase?.(strategicState, fleet, home);
            if (plan?.ok) { fleet.waypoints = plan.waypoints; routed = true; break; }
          }
          if (!routed && homeCandidates[0] && !dockBase.riverPort) {
            // 沿岸・海洋港からのみ海路生成へフォールバックする
            const home = homeCandidates[0];
            fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
              [fleet.lat, fleet.lon], [home.lat, home.lon]) || [[home.lat, home.lon]];
          }
        }
      }
      // 索敵推定の写し（2026-12-23判断待ち）: 混成艦隊の推定隻数を
      // 両艦隊へそのまま写すと合計が水増しされるため、隻数比で按分
      // する（推定役割・誤認メモは分離で無効化し再索敵で更新させる）。
      const scaleIntel = (fl, share) => {
        Object.values(fl.intel || {}).forEach((intel) => {
          if (!intel || typeof intel !== 'object') return;
          if (Number.isFinite(intel.estimatedCount) && intel.estimatedCount > 0) {
            intel.estimatedCount = Math.max(1, Math.round(intel.estimatedCount * share));
          }
          intel.estimatedRoles = '';
          intel.misidentifiedNote = '';
          intel.estimatedTopCategory = null; intel.estimatedTopLabel = '';
          intel.closeVisual = false;
          if (intel.estimatedCount > 0) {
            // 按分後の規模帯を記録し、旧セーブ補完で推定が消えないようにする
            intel.estimatedSizeBand = logi.fleetSizeBand?.(intel.estimatedCount)?.label
              || intel.estimatedSizeBand || '中';
            if ((intel.detailLevel || 0) <= 1) {
              intel.estimatedCount = { '小': 2, '中': 7, '大': 15, '特大': 24 }[intel.estimatedSizeBand] || intel.estimatedCount;
              intel.headingDeg = null; intel.headingText = '針路不明';
              intel.estSpeedKt = null; intel.estSpeedBand = '';
            }
          }
        });
      };
      scaleIntel(riverFleet, ratio);
      scaleIntel(fleet, 1 - ratio);
      logi.ensureFleetIntel?.(riverFleet);
      strategicState.fleets.push(riverFleet);
      split.push({ fleet, riverineFleet: riverFleet });
      // 敵・中立陣営の内部編成変更は情報公開範囲を超えるため、同盟陣営だけ知らせる
      if (logi.isAlliedFaction?.(side, strategicState.playerSide || 'JP')) {
        logs.push(`【艦隊再編】${logi.ownerLabel?.(side) || side}の${fleet.short}は河川艦艇（${riverine.map((sh) => sh.name).join('・')}）を${riverFleet.short}として切り離し、海洋艦は通常運用へ戻りました。`);
      }
    });
    return split;
  }

  // 米英AI侵攻停止欠陥の修正（2026-12-27 案A・案B）:
  // 徴用・建造の輸送船は単艦艦隊で現れ、護衛艦隊と合流しないため
  // 「輸送船は護衛不足・護衛艦隊は輸送船なし」で互いに弾かれていた。
  // 同一港の単艦輸送船を護衛艦隊へ物理統合し、帰投後は自動入港して
  // 候補へ戻る経路を全陣営共通で用意する。プレイヤー艦隊は対象外。
  const INVASION_TRANSPORT_ROLES = ['TP', 'LSV', 'APD'];
  function fleetAliveShips(f) {
    return (f?.ships || []).filter((sh) => !sh.sunk);
  }
  function fleetHasTransportShip(f) {
    const shipApi = global.SolomonShips;
    return fleetAliveShips(f).some((sh) =>
      INVASION_TRANSPORT_ROLES.includes(shipApi?.SHIP_CLASSES?.[sh.classKey]?.role));
  }
  function fleetEscortGunPower(f) {
    const shipApi = global.SolomonShips;
    return fleetAliveShips(f).reduce((sum, sh) => {
      const st = shipApi?.getShipEffectiveStats?.(sh) || shipApi?.SHIP_CLASSES?.[sh.classKey];
      if (!st || !(st.gunPower > 0)) return sum;
      return ['DD', 'CL', 'CA', 'BB', 'PB', 'APD', 'AMC', 'LSV'].includes(st.role)
        ? sum + st.gunPower * 0.5 : sum;
    }, 0);
  }
  function fleetOnAiMission(f, routeFleetIds) {
    return Boolean(f.aiInvasionTargetId || f.aiRiverBlockade || f.ratTransport
      || f.aiEvacuation || f.withdrawDest || routeFleetIds?.has(f.id));
  }
  function fleetCargoOrTroops(f) {
    return Boolean((f.troopLoad || []).length
      || Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)
      || Object.values(f.equipmentCargo?.aircraft || {}).some((v) => (v || 0) > 0)
      || Object.values(f.equipmentCargo?.weapons || {}).some((v) => (v || 0) > 0));
  }
  function mergeDockedSingleTransports(strategicState, side, opts = {}) {
    const shipApi = global.SolomonShips, logi = getLogi();
    if (!shipApi?.mergeFleets || side === (strategicState.playerSide || 'JP')) return 0;
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const basesById = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const isDonor = (f) => {
      if (f.owner !== side || f.type !== 'TP' || !f.dockedBaseId || f.waypoints?.length
        || fleetOnAiMission(f, routeFleetIds) || fleetCargoOrTroops(f)
        || fleetHasRiverineShips(f)) return false;
      const alive = fleetAliveShips(f);
      return alive.length === 1
        && INVASION_TRANSPORT_ROLES.includes(shipApi.SHIP_CLASSES?.[alive[0].classKey]?.role)
        && !alive[0].pendingConvoyRouteId && !alive[0].pendingDetach
        && !alive[0].repairJob && !alive[0].refitJob;
    };
    const transportCountOf = (f) => fleetAliveShips(f).filter((sh) =>
      INVASION_TRANSPORT_ROLES.includes(shipApi.SHIP_CLASSES?.[sh.classKey]?.role)).length;
    const isHost = (f) => f.owner === side && f.type !== 'TP' && f.type !== 'SS'
      && f.dockedBaseId && !f.waypoints?.length
      && !fleetOnAiMission(f, routeFleetIds) && !fleetHasRiverineShips(f)
      && fleetAliveShips(f).length >= 1 && fleetAliveShips(f).length <= 12
      && fleetAliveShips(f).length + 1 <= (f.maxShips || 20)
      && !fleetAliveShips(f).some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach
        || sh.repairJob || sh.refitJob
        || (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2)
      && fleetEscortGunPower(f) >= 8;
    const portHasTroops = (base) => Boolean(base && base.owner === side
      && (base.groundUnits || []).some((u) => u.owner === side && !u.marching
        && (u.manpower || 0) >= 800));
    let merged = 0;
    // 同一港の単艦輸送船を護衛艦隊へ統合する。統合で艦隊一覧が
    // 変わるため毎回現物から探し、統合先の無い港の船で止まらない。
    for (;;) {
      let didMerge = false;
      for (const donor of (strategicState.fleets || []).filter(isDonor)) {
        const host = (strategicState.fleets || [])
          .filter((f) => f.id !== donor.id && f.dockedBaseId === donor.dockedBaseId && isHost(f))
          .sort((a, b) => (Number(fleetHasTransportShip(b)) - Number(fleetHasTransportShip(a)))
            || (fleetEscortGunPower(b) - fleetEscortGunPower(a))
            || (fleetAliveShips(a).length - fleetAliveShips(b).length))[0];
        if (!host) continue;
        const r = shipApi.mergeFleets(host, donor, strategicState);
        if (r?.ok) { merged += 1; didMerge = true; break; }
      }
      if (!didMerge) break;
    }
    if (!opts.rendezvous) return merged;
    // 合流回航: 輸送船と護衛艦隊が別港にいる場合は、部隊のある港へ
    // 片方を回航させて侵攻部隊を編成する（英国の輸送船はインド諸港、
    // 護衛艦隊は香港にいて同一港統合だけでは編成が成立しなかった）。
    // 回航中の船は輸送配備の対象から外し、同時2件までとする。
    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side) return;
      const usable = logi.fleetUsableFuel?.(f)?.total ?? (f.fuel || 0);
      if (f.aiTransportRendezvousBaseId && (!f.waypoints?.length || usable <= 0)) {
        delete f.aiTransportRendezvousBaseId;
      }
      if (f.aiEscortRendezvousBaseId && (!f.waypoints?.length || usable <= 0)) {
        delete f.aiEscortRendezvousBaseId;
      }
    });
    // 回航燃料の見積もり（経済航行・安全率1.35）。届かない回航で
    // 輸送船が洋上で燃料0滞留する経路を止める。
    const rendezvousFuelOk = (fleet, dist) => {
      const spec = logi.getFleetMovementSpec?.({ ...fleet, speedMode: 'eco' },
        strategicState.factions?.[side]);
      if (!spec) return dist <= 1200;
      const need = dist / Math.max(4, spec.speedKt) * spec.fuelPerHour * 1.35;
      return (logi.fleetUsableFuel?.(fleet)?.total ?? (fleet.fuel || 0)) >= need;
    };
    const flagged = (strategicState.fleets || []).filter((f) => f.owner === side
      && (f.aiTransportRendezvousBaseId || f.aiEscortRendezvousBaseId)).length;
    if (flagged >= 2) return merged;
    const donors = (strategicState.fleets || []).filter(isDonor);
    const hosts = (strategicState.fleets || []).filter(isHost);
    const options = [];
    // 輸送船 → 部隊と護衛艦隊のある港
    donors.forEach((donor) => {
      if ((donor.fuel || 0) < (donor.maxFuel || 1000) * 0.3) return;
      hosts.forEach((host) => {
        if (host.dockedBaseId === donor.dockedBaseId || transportCountOf(host) >= 3) return;
        const dest = basesById.get(host.dockedBaseId);
        if (!portHasTroops(dest) || dest.riverPort) return;
        const dist = logi.calcNauticalMiles(donor.lat, donor.lon, dest.lat, dest.lon);
        if (dist <= 2500 && rendezvousFuelOk(donor, dist)) options.push({ kind: 'tp', fleet: donor, dest, dist });
      });
    });
    // 護衛艦隊 → 部隊と輸送船のある港
    donors.forEach((donor) => {
      const dest = basesById.get(donor.dockedBaseId);
      if (!portHasTroops(dest) || dest.riverPort) return;
      hosts.forEach((host) => {
        if (host.dockedBaseId === donor.dockedBaseId || transportCountOf(host) >= 3) return;
        if ((host.fuel || 0) < (host.maxFuel || 1000) * 0.5) return;
        const dist = logi.calcNauticalMiles(host.lat, host.lon, dest.lat, dest.lon);
        if (dist <= 2500 && rendezvousFuelOk(host, dist)) options.push({ kind: 'escort', fleet: host, dest, dist: dist * 1.2 });
      });
    });
    options.sort((a, b) => a.dist - b.dist);
    const chosen = options[0];
    if (chosen) {
      chosen.fleet.speedMode = 'eco';
      chosen.fleet.dockedBaseId = null;
      chosen.fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
        [chosen.fleet.lat, chosen.fleet.lon], [chosen.dest.lat, chosen.dest.lon])
        || [[chosen.dest.lat, chosen.dest.lon]];
      if (chosen.kind === 'tp') chosen.fleet.aiTransportRendezvousBaseId = chosen.dest.id;
      else chosen.fleet.aiEscortRendezvousBaseId = chosen.dest.id;
    }
    return merged;
  }
  // 帰投後の再候補化（案B）: 自軍・同盟港30nm以内で未停泊・航路なし・
  // 任務なしのAI艦隊は入港し、積載部隊・貨物を降ろす。
  function autoDockNearbyAiFleets(strategicState, side) {
    const logi = getLogi();
    if (side === (strategicState.playerSide || 'JP')) return 0;
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const friendlyPorts = (strategicState.bases || []).filter((b) =>
      (b.owner === side || logi.isAlliedFaction?.(b.owner, side))
      && b.isPort !== false && (b.portLv || 0) >= 1);
    let docked = 0;
    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side || f.type === 'SS' || f.dockedBaseId || f.waypoints?.length
        || fleetOnAiMission(f, routeFleetIds) || !fleetAliveShips(f).length) return;
      const port = friendlyPorts
        .map((b) => ({ b, d: logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) }))
        .filter((x) => x.d <= 30 && logi.canFleetDock?.(f, x.b).ok)
        .sort((a, b) => ((b.b.owner === side) - (a.b.owner === side)) || (a.d - b.d))[0]?.b;
      if (!port) return;
      f.dockedBaseId = port.id; f.lat = port.lat; f.lon = port.lon; f.waypoints = [];
      if (fleetCargoOrTroops(f)) {
        logi.unloadFleetCargoToBase?.(f, port, strategicState.currentTurn || 1, strategicState);
      }
      docked += 1;
    });
    return docked;
  }
  // 侵攻終了・中止時の帰投。近くの自軍・同盟港へは入港し、それ以外は
  // 最寄りの自軍港へ航路を設定する（河川艦艇は計画経由を必須とする）。
  function routeAiFleetHome(strategicState, side, fleet) {
    const logi = getLogi();
    if (!fleet || fleet.dockedBaseId || !fleetAliveShips(fleet).length) return false;
    const friendlyPort = (strategicState.bases || [])
      .filter((b) => (b.owner === side || logi.isAlliedFaction?.(b.owner, side))
        && b.isPort !== false && (b.portLv || 0) >= 1
        && logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) <= 30
        && logi.canFleetDock?.(fleet, b).ok)
      .sort((a, b) => ((b.owner === side) - (a.owner === side))
        || logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
        - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon))[0];
    if (friendlyPort) {
      fleet.dockedBaseId = friendlyPort.id;
      fleet.lat = friendlyPort.lat; fleet.lon = friendlyPort.lon; fleet.waypoints = [];
      if (fleetCargoOrTroops(fleet)) {
        logi.unloadFleetCargoToBase?.(fleet, friendlyPort,
          strategicState.currentTurn || 1, strategicState);
      }
      return true;
    }
    const candidates = (strategicState.bases || [])
      .filter((b) => b.owner === side && b.isPort !== false && (b.portLv || 0) >= 1
        && (!b.riverPort || logi.canFleetDock(fleet, b).ok))
      .sort((a, b) => logi.calcNauticalMiles(fleet.lat, fleet.lon, a.lat, a.lon)
        - logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon));
    if (fleetHasRiverineShips(fleet)) {
      for (const home of candidates) {
        const plan = logi.planFleetRouteToBase(strategicState, fleet, home);
        if (plan.ok) {
          fleet.dockedBaseId = null; fleet.waypoints = plan.waypoints;
          delete fleet.aiRiverineHomeRetryTurn;
          return true;
        }
      }
      fleet.dockedBaseId = null; fleet.waypoints = [];
      fleet.aiRiverineHomeRetryTurn = (strategicState.currentTurn || 1) + RIVERINE_HOME_RETRY_TURNS;
      return false;
    }
    const home = candidates[0];
    if (!home) return false;
    const plan = home.riverPort ? logi.planFleetRouteToBase(strategicState, fleet, home) : null;
    fleet.dockedBaseId = null;
    fleet.waypoints = plan?.ok ? plan.waypoints
      : (global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat, fleet.lon], [home.lat, home.lon])
        || [[home.lat, home.lon]]);
    return true;
  }

  // 4. AIの単艦新造艦統合＆艦隊戦略移動
  function runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth) {
    const logi = getLogi(), world = getWorld(), shipApi = global.SolomonShips;
    if (!shipApi) return;

    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && (f.ships || []).some((sh) => !sh.sunk));
    if (!ownFleets.length) return;

    // 帰投後の再候補化と単艦輸送船の護衛艦隊への統合（案A・案B）
    autoDockNearbyAiFleets(strategicState, side);
    mergeDockedSingleTransports(strategicState, side, { rendezvous: atWar });

    // 同じ港に入港中の小規模艦隊を主力艦隊へ統合（艦数上限まで）。
    // 河川艦艇と海洋艦は統合で混ぜない（混成艦隊を新規発生させると
    // その艦隊全体が帰投のみになってしまう。純河川同士・海洋艦同士は可）
    const mixesRiverineAndOcean = (a, b) => {
      const ships = [...(a?.ships || []), ...(b?.ships || [])].filter((sh) => !sh.sunk);
      return ships.some((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine)
        && ships.some((sh) => !shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    };
    const mainFleets = ownFleets.filter((f) => f.type !== 'TP' && f.type !== 'SS');
    const tinyFleets = ownFleets.filter((f) => f.dockedBaseId && f.type !== 'TP' && f.type !== 'SS' && !f.aiInvasionTargetId && !f.aiRiverBlockade && !f.ratTransport
      && !(f.ships || []).some((sh) => sh.pendingConvoyRouteId)
      && (f.ships || []).filter((s) => !s.sunk).length <= 2);
    tinyFleets.forEach((tf) => {
      // 統合済みで艦隊一覧から消えた艦隊を再度統合先にしない（小規模艦隊
      // 同士が互いに吸収し合い、両方とも一覧から消える事故の防止）
      if (!(strategicState.fleets || []).includes(tf)) return;
      const host = mainFleets.find((mf) => mf.id !== tf.id && mf.dockedBaseId === tf.dockedBaseId && !mf.aiInvasionTargetId && !mf.aiRiverBlockade && !mf.ratTransport
        && !(mf.ships || []).some((sh) => sh.pendingConvoyRouteId)
        && (strategicState.fleets || []).includes(mf)
        && (mf.ships || []).filter((s) => !s.sunk).length <= 10 && !mixesRiverineAndOcean(mf, tf));
      if (host) shipApi.mergeFleets?.(host, tf, strategicState);
    });

    const ownPorts = (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 2);
    // 帰投候補港。河川艦艇を含む艦隊は、遡航区分内で入港可な自軍河川港と
    // 港Lv1の海洋港も候補に含める（帰れる港を少しでも増やす。中止帰投と
    // 同じ下限）。非含有艦隊は従来どおり港Lv2以上の海洋港のみ。
    const homePortsFor = (f) => {
      if (!fleetHasRiverineShips(f)) return ownPorts.slice();
      return (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false
        && (b.portLv || 0) >= 1 && (!b.riverPort || logi.canFleetDock(f, b).ok));
    };
    // 帰投。河川艦艇を含む艦隊は候補港を距離順に全件試し、計画経由
    // （planFleetRouteToBase）を必須とする。全滅時は直線・海路生成へ
    // フォールバックせず現位置で待機し、再試行間隔を空ける。
    // 非含有艦隊は従来どおり最寄り港へ海路生成で戻る。
    const sailHome = (f) => {
      const candidates = homePortsFor(f)
        .sort((a, b) => logi.calcNauticalMiles(f.lat, f.lon, a.lat, a.lon) - logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon));
      if (!fleetHasRiverineShips(f)) {
        const home = candidates[0];
        if (!home) return false;
        if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 30) {
          f.dockedBaseId = home.id; f.lat = home.lat; f.lon = home.lon;
          return true;
        }
        f.dockedBaseId = null;
        // 河川港圏内（内陸）からは計画経由を優先し陸地横断を避ける（監査）
        const nearRiverPort = (strategicState.bases || []).some((b) => b.riverPort
          && logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon) <= 45);
        if (nearRiverPort) {
          for (const cand of candidates.slice(0, 10)) {
            const plan = logi.planFleetRouteToBase?.(strategicState, f, cand);
            if (plan?.ok) { f.waypoints = plan.waypoints; return true; }
          }
        }
        f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat, f.lon], [home.lat, home.lon]) || [[home.lat, home.lon]];
        return true;
      }
      const turn = strategicState.currentTurn || 1;
      if (!Number.isFinite(f.aiRiverineHomeRetryTurn) || f.aiRiverineHomeRetryTurn > turn + 60) {
        delete f.aiRiverineHomeRetryTurn; // 異常値セーブで永久待機しない
      }
      if ((f.aiRiverineHomeRetryTurn || 0) > turn) return false; // 再試行間隔中は待機
      for (const home of candidates) {
        if (logi.calcNauticalMiles(f.lat, f.lon, home.lat, home.lon) <= 30) {
          f.dockedBaseId = home.id; f.lat = home.lat; f.lon = home.lon; f.waypoints = [];
          delete f.aiRiverineHomeRetryTurn;
          return true;
        }
        const plan = logi.planFleetRouteToBase(strategicState, f, home);
        if (plan.ok) {
          f.dockedBaseId = null; f.waypoints = plan.waypoints;
          delete f.aiRiverineHomeRetryTurn;
          return true;
        }
      }
      f.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
      return false;
    };
    // 情報公開範囲第3段階: 敵艦隊は索敵で発見済みの接触情報だけを見る
    const enemyContacts = estimatedEnemyFleetContacts(strategicState, side)
      .filter((c) => logi.areFactionsAtWar?.(side, c.owner, eraYear, eraMonth));
    const priorityZones = (world.STRATEGIC_SEA_ZONES || []).filter((z) => (doctrine.priorityZones || []).includes(z.id));

    const routeFleetIds = new Set((strategicState.autoConvoys || []).filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    // 要請（第2段階）: 護衛協力は船団への随伴を、戦力温存・防衛は出撃抑制を優先する
    const allyShipOps = allyReq(strategicState, side, 'shipping');
    const allyMilOps = allyReq(strategicState, side, 'military');
    const convoyFleets = (strategicState.fleets || []).filter((cf) => routeFleetIds.has(cf.id)
      && (cf.owner === side || cf.owner === (strategicState.playerSide || 'JP')));
    (strategicState.fleets || []).forEach((f) => {
      if (f.owner !== side) return;
      if (f.aiInvasionTargetId || f.aiRiverBlockade || f.ratTransport || f.aiEvacuation
        || routeFleetIds.has(f.id)) {
        // 任務中艦隊は転進させないが、給油を受けるだけは許可する
        // （救援艦が到着しても燃料0のままになる経路の是正。監査2026-12-27）
        if (!f.dockedBaseId && (f.ships || []).some((sh) => !sh.sunk)
          && !fleetHasRiverineShips(f)) {
          logi.aiRefuelFromNearbyOiler?.(f, strategicState.fleets, {
            threshold: 0.42, playerSide: strategicState.playerSide || 'JP'
          });
        }
        return;
      }
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (!alive.length) return;
      // 河川艦艇を含む艦隊（純河川・混成とも）は通常出撃・護衛・迎撃・
      // 哨戒・輸送移動に出さず帰投のみ。waypoint保持・修理中・燃料0でも
      // 帰投判定へ入れる（除外条件が先だと永久待機になる。2026-12-23監査）
      if (fleetHasRiverineShips(f)) {
        if (!f.dockedBaseId) sailHome(f);
        else {
          // 帰投先に停泊したら積載部隊・貨物を降ろす（侵攻中止後の残留防止）
          const dockBase = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
          if (dockBase && (dockBase.owner === side || logi.isAlliedFaction?.(dockBase.owner, side))
            && ((f.troopLoad || []).length || Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0))) {
            logi.unloadFleetCargoToBase?.(f, dockBase, strategicState.currentTurn || 1, strategicState);
          }
        }
        return;
      }
      if (alive.some((sh) => sh.refitJob || sh.repairJob)) return;

      // AI洋上給油（2026-12-26）: 燃料帰港判定の前に、燃料比52%未満で
      // 45nm以内に友軍給油艦隊が既にいる場合だけ給油を受ける
      // （最大25%・ターン予算キー。給油側の任務は変えない。河川艦艇は
      // 上の分岐で処理済み、潜航中はヘルパー側で対象外。ログなし）
      if (!f.dockedBaseId && logi.aiRefuelFromNearbyOiler) {
        // 予算キーは手動給油と共通の日付キー（既定）を使い二重取りを防ぐ
        logi.aiRefuelFromNearbyOiler(f, strategicState.fleets, {
          threshold: 0.42,
          playerSide: strategicState.playerSide || 'JP'
        });
      }
      // 航路保持中でも上の給油判定を先に行う（燃料0で航路だけ残り、近くに
      // 給油艦がいても受けられず長期滞留する経路の是正。第1段階残課題）。
      // 航行中は転進させないが、燃料切れで動けない艦隊は帰投再計画へ落とす
      if (f.waypoints?.length && (f.fuel || 0) > 0) return;
      // 損傷艦や弾薬・燃料低下時は最寄り味方軍港へ帰投して自動補給
      // （洋上給油で42%以上へ回復すれば燃料理由の帰港は取り消される）
      const needsResupply = (f.fuel || 0) < (f.maxFuel || 1000) * 0.42 || (f.ammoPct ?? 100) < 55;
      const hasDamaged = alive.some((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2);

      if (needsResupply || hasDamaged) {
        sailHome(f);
        return;
      }

      // 平時は軍港待機（必要時のみ哨戒移動）。交戦相手がこの戦域にいない場合
      // （例: 1941年ソ連の対独交戦のみ）も平時運用とし、燃料枯渇出撃を防ぐ
      const theaterWar = atWar && (enemyContacts.length > 0
        || (strategicState.bases || []).some((b) => logi.areFactionsAtWar?.(side, b.owner, eraYear, eraMonth)
          && ownPorts.some((p) => logi.calcNauticalMiles(p.lat, p.lon, b.lat, b.lon) <= 1500)));
      if (!theaterWar) {
        if (!f.dockedBaseId) sailHome(f);
        return;
      }

      // 天候第3段階: 暴風域中心級では新規出撃・任意移動を見送る。
      // 損傷・燃料不足の帰投（上段）と進行中作戦は止めない。
      // 敵艦隊位置など自軍外の地点は危険度の帯（0.5以上）でだけ見る。
      const submergedAi = f.type === 'SS' && f.subDepth !== 'surface';
      const ownHazard = submergedAi ? 0 : (aiWeatherAt(strategicState, f.lat, f.lon).hazard || 0);
      if (ownHazard >= 0.3) return;
      const destStormy = (lat, lon) => {
        if (submergedAi) return false;
        let midLon2 = (f.lon + lon) / 2;
        if (Math.abs(f.lon - lon) > 180) midLon2 += midLon2 < 0 ? 180 : -180;
        return aiWeatherBandAt(strategicState, lat, lon).hazardBand > 0.5
          || aiWeatherBandAt(strategicState, (f.lat + lat) / 2, midLon2).hazardBand > 0.5;
      };
      // 戦力温存・防衛の要請中は、輸送船の任意移動も控える
      const allyDefensive = ['preserve', 'homeland_defense', 'soviet_defense', 'security'].includes(allyMilOps.option);
      // 戦時：輸送船団は自軍拠点間を移動、戦闘艦隊・潜水艦は重点海域または敵艦隊海域へ出撃
      if (f.type === 'TP') {
        // 燃料切れ救援（第1段階残課題＋監査2026-12-27）: 積載燃料のある
        // 給油艦隊は、使用可能燃料0で滞留する自軍・同盟艦隊（1500nm以内）
        // へ救援に向かい、対象を保持して給油成立まで留まる。潜航中・
        // 敵接触近傍・他艦隊が救援中の対象は除き、遠距離は帰投燃料も見る。
        const hasOiler = alive.some((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.role === 'AO');
        const oilerAvail = hasOiler ? (logi.getFleetAvailableOilerFuel?.(f)?.total || 0) : 0;
        const usableOf = (sf) => logi.fleetUsableFuel?.(sf)?.total ?? (sf.fuel || 0);
        const isStranded = (sf) => sf && sf.id !== f.id && !sf.dockedBaseId && !sf.withdrawDest
          && (sf.owner === side || logi.isAlliedFaction?.(sf.owner, side))
          && usableOf(sf) <= 0 && (sf.ships || []).some((sh) => !sh.sunk)
          && !fleetHasRiverineShips(sf)
          && !(sf.type === 'SS' && sf.subDepth !== 'surface');
        if (hasOiler && oilerAvail > 20) {
          // 救援中の対象が回復・喪失したら保持を解く。到着後は留まる。
          const held = (strategicState.fleets || []).find((sf) => sf.id === f.aiRescueTargetId);
          if (f.aiRescueTargetId && (!held || held.dockedBaseId
            || !(held.ships || []).some((sh) => !sh.sunk)
            || (held.fuel || 0) >= (held.maxFuel || 1000) * 0.25)) {
            delete f.aiRescueTargetId;
          } else if (held) {
            const dist = logi.calcNauticalMiles(f.lat, f.lon, held.lat, held.lon);
            if (dist <= 45) {
              // 同盟・プレイヤー艦隊は自軍側ループで給油判定が走らないため
              // 救援側から成立させる。給油成立までその場に留まる。
              logi.aiRefuelFromNearbyOiler?.(held, strategicState.fleets, {
                threshold: 0.42, playerSide: strategicState.playerSide || 'JP'
              });
              f.waypoints = []; return;
            }
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
              [f.lat, f.lon], [held.lat, held.lon]) || [[held.lat, held.lon]];
            return;
          }
          const claimed = new Set((strategicState.fleets || [])
            .filter((x) => x.id !== f.id && x.aiRescueTargetId).map((x) => x.aiRescueTargetId));
          const fuelRatio = (f.fuel || 0) / Math.max(1, f.maxFuel || 1000);
          const stranded = (strategicState.fleets || [])
            .filter((sf) => isStranded(sf) && !claimed.has(sf.id)
              && !enemyContacts.some((c) => logi.calcNauticalMiles(c.lat, c.lon, sf.lat, sf.lon) <= 150))
            .map((sf) => ({ sf, dist: logi.calcNauticalMiles(f.lat, f.lon, sf.lat, sf.lon) }))
            .filter((x) => x.dist > 45 && x.dist <= 1500 && (x.dist <= 800 || fuelRatio >= 0.55))
            .sort((a, b) => a.dist - b.dist)[0];
          if (stranded && !destStormy(stranded.sf.lat, stranded.sf.lon)) {
            f.aiRescueTargetId = stranded.sf.id;
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
              [f.lat, f.lon], [stranded.sf.lat, stranded.sf.lon]) || [[stranded.sf.lat, stranded.sf.lon]];
            return;
          }
        } else if (f.aiRescueTargetId) {
          delete f.aiRescueTargetId;
        }
        if (allyDefensive && f.dockedBaseId) return;
        const tpMoveP = 0.35 + (allyShipOps.option === 'transport' ? 0.3 * Math.min(1, allyShipOps.mag) : 0);
        if (ownPorts.length >= 2 && rngRandom() < tpMoveP) {
          const dest = ownPorts[Math.floor(rngRandom() * ownPorts.length)];
          if (dest && dest.id !== f.dockedBaseId && !destStormy(dest.lat, dest.lon)) {
            f.dockedBaseId = null;
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[dest.lat,dest.lon]) || [[dest.lat,dest.lon]];
          }
        }
        return;
      }

      // 護衛協力の要請中は、重点海域への出撃より船団への随伴を優先する
      if (!allyDefensive && allyShipOps.option === 'escort' && f.type !== 'SS' && convoyFleets.length) {
        const convoy = convoyFleets
          .map((cf) => ({ cf, dist: logi.calcNauticalMiles(f.lat, f.lon, cf.lat, cf.lon) }))
          .filter((x) => x.dist > 60 && x.dist <= 1100)
          .sort((a, b) => a.dist - b.dist)[0];
        if (convoy && !destStormy(convoy.cf.lat, convoy.cf.lon) && rngRandom() < 0.45 + 0.35 * Math.min(1, allyShipOps.mag)) {
          f.dockedBaseId = null;
          f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[convoy.cf.lat,convoy.cf.lon]) || [[convoy.cf.lat,convoy.cf.lon]];
          return;
        }
      }
      // 戦力温存・防衛の要請中は、遠方への出撃を控えて港に留まる
      if (allyDefensive && f.dockedBaseId
        && rngRandom() < Math.min(0.9, 0.45 + 0.3 * allyMilOps.mag)) return;

      // 発見済みの交戦相手艦隊が近くにいる場合は最終確認位置へ迎撃へ
      const nearbyEnemy = enemyContacts
        .map((ef) => ({ ef, dist: logi.calcNauticalMiles(f.lat, f.lon, ef.lat, ef.lon) }))
        .filter((x) => x.dist <= 950)
        .sort((a, b) => a.dist - b.dist)[0];

      // 迎撃判断への個性: 攻勢意欲で上がり、慎重さ・反応遅延で下がる
      const personality = aiPersonality(strategicState, side, { eraYear });
      const interceptProb = Math.max(0.15, Math.min(0.85, 0.55
        + personality.aggression * 0.18 - personality.caution * 0.12
        - Math.max(0, personality.reactionDelay - 1) * 0.07
        + personality.decisive * 0.06));
      if (nearbyEnemy && !destStormy(nearbyEnemy.ef.lat, nearbyEnemy.ef.lon) && rngRandom() < interceptProb) {
        f.dockedBaseId = null;
        f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]) || [[nearbyEnemy.ef.lat,nearbyEnemy.ef.lon]];
        return;
      }

      const sortieProb = Math.max(0.12, Math.min(0.8, 0.45
        + personality.aggression * 0.15 - personality.caution * 0.10
        - Math.max(0, personality.reactionDelay - 1) * 0.05
        + personality.dispersion * 0.05));
      if (priorityZones.length && rngRandom() < sortieProb) {
        const targetZone = priorityZones[Math.floor(rngRandom() * priorityZones.length)];
        if (targetZone && targetZone.id !== f.strategicZoneId && !destStormy(targetZone.lat, targetZone.lon)) {
          f.dockedBaseId = null;
          f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat,f.lon],[targetZone.lat,targetZone.lon]) || [[targetZone.lat,targetZone.lon]];
        }
      }
    });
  }

  // 5. AI侵攻: 揚陸能力・守備規模・準備砲撃・航空支援を見積もってから出撃する。
  // 輸送船なしの即席上陸は守備の薄い拠点への奇襲に限り、守備の固い拠点へは
  // 輸送船団と準備が整うまで出撃しない（各個撃破の防止）。本土拠点へは
  // 前進基地と圧倒的兵力が揃うまで進まない（本土素通りの防止）。
  const INVASION_COOLDOWN_TURNS = { success: 24, raid: 18, failure: 40 };
  // 侵攻バランス定数（2026-12-16調整）: 守備成長・役割配分に合わせ派遣上限を拡大し、
  // 準備砲撃・航空/空母支援で必要比率を下げる。本土ゲートは従来どおり厳格に保つ。
  const INVASION_BALANCE = {
    maxEmbark: { before1940: 12000, from1940: 20000, from1942: 26000 },
    reserveFrac: 0.35, reserveMin: 600,
    requiredRatio: { fortified: 1.5, medium: 1.3, light: 1.1 },
    requiredRatioFloor: { fortified: 1.2, medium: 1.1, light: 0.95 },
    prepBonusPerTurn: 0.09, airSupportBonus: 0.12,
    homelandRatio: 1.7, homelandFirstWaveRatio: 0.55, homelandMinYear: 1944, homelandMaxStagingNm: 1000
  };
  const JP_HOMELAND_IDS = new Set(['tokyo', 'yokosuka', 'nagoya', 'osaka', 'kure', 'ube', 'kitakyushu', 'sasebo', 'maizuru', 'niigata', 'kamaishi', 'ominato', 'muroran', 'sendai', 'hiroshima', 'kagoshima', 'sapporo', 'hakodate', 'asahikawa', 'aomori', 'akita', 'kanazawa', 'kyoto', 'kobe', 'okayama', 'takamatsu', 'moji', 'nagasaki', 'kumamoto', 'toyohara', 'etorofu', 'amami_oshima', 'saiki']);
  // 守備の有無・規模は真値でなく推定ビューで判定する（estimatedEnemyBase）。
  // 真値集計関数をAI判断経路に残さない（監査2026-12-26）。
  function friendlyMenAt(base, side) {
    const logi = getLogi();
    return (base.groundUnits || [])
      .filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === side || logi.isAlliedFaction?.(u.owner, side)))
      .reduce((a, u) => a + (u.manpower || 0), 0);
  }
  function isHomelandTarget(base) {
    if (base.owner === 'JP' && JP_HOMELAND_IDS.has(base.id)) return true;
    return Boolean(getWorld().isHomelandBase?.(base, base.owner));
  }
  // 情報公開範囲第3段階: AI判断の敵側入力は推定ビューだけを使う。
  // 守備は不確実性ぶん上乗せした計画値で見る（未確認目標への過小評価防止）。
  function estimatedEnemyBase(strategicState, side, base) {
    const logi = getLogi();
    const est = logi.estimateBaseForObserver?.(base, side, strategicState?.currentTurn || 1);
    // 推定の偏り（AI人間らしさ第1段階）: 過信で守備を小さく、慎重さで
    // 大きく見る計画値への平均シフト。既存の推定誤差（対称ノイズ）とは
    // 別に1回だけ掛け、表示用の推定値（defMen等）は変えない。
    const biasMul = aiEstimateBiasMul(aiPersonality(strategicState, side));
    if (est) {
      return { ...est, biasMul,
        defMenPlan: Math.round((est.defMen * (1 + 0.25 * est.uncertainty) + est.uncertainty * 150) * biasMul) };
    }
    // 推定関数が無い場合も正確値へ落とさず規模区分の事前推定だけを使う（監査）
    const scaleMid = (lv) => (lv || 0) <= 0 ? 0 : lv <= 2 ? 1.5 : lv <= 4 ? 3.5 : 5;
    const portScale = scaleMid(base.portLv || 0), airScale = scaleMid(base.airbaseLv || 0);
    const defMen = Math.round(250 + portScale * 450 + airScale * 350);
    return { friendly: false, inspected: false, freshness: 0, uncertainty: 1, defMen, biasMul,
      defMenPlan: Math.round((defMen * 1.25 + 150) * biasMul), coastal: Math.round(portScale * 10 + airScale * 4),
      portLv: portScale, airbaseLv: airScale,
      estPortCap: scaleMid(base.maxPortLv || base.portLv || 0),
      estAirCap: scaleMid(base.maxAirbaseLv || base.airbaseLv || 0),
      industrySum: 0, airCount: Math.round(airScale * 8),
      berthedShips: Math.round(portScale * 2), bunkerObserved: null };
  }
  // 索敵で発見済みの敵艦隊だけを接触情報として返す（現在接触中、または
  // 鮮度内の最終確認位置×推定隻数）。未発見艦隊の位置・隻数は読まない。
  // 交戦中AIの拠点intelをターンに1回だけ更新する（判断入口の共通保証。
  // マーカーは列挙不可プロパティでセーブへ残さない）
  function ensureAiBaseIntel(strategicState, side, eraYear, eraMonth) {
    const logi = getLogi(), turn = strategicState?.currentTurn || 1;
    if (!strategicState || !side) return;
    if (!strategicState._aiIntelTurn) {
      Object.defineProperty(strategicState, '_aiIntelTurn', { value: {}, writable: true, enumerable: false });
    }
    if (strategicState._aiIntelTurn[side] === turn) return;
    strategicState._aiIntelTurn[side] = turn;
    if (isFactionAtWarWithAnyone(side, eraYear, eraMonth)) {
      logi.updateStrategicBaseIntel?.(strategicState, side, turn, eraYear, eraMonth);
    }
  }
  function estimatedEnemyFleetContacts(strategicState, side, ownerFilter = null) {
    const logi = getLogi(), turn = strategicState?.currentTurn || 1, out = [];
    // 推定隻数にも同じ偏りを1回だけ掛ける（艦種誤認・推定誤差とは別層）
    const biasMul = aiEstimateBiasMul(aiPersonality(strategicState, side));
    (strategicState?.fleets || []).forEach((ef) => {
      if (ef.owner === side || logi.isAlliedFaction?.(ef.owner, side)) return;
      if (ownerFilter && ef.owner !== ownerFilter) return;
      if (ef.dockedBaseId) return;
      if (!(ef.ships || []).some((sh) => !sh.sunk)) return;
      const intel = ef.intel?.[side];
      if (!intel?.everSpotted || !Number.isFinite(intel.lastLat) || !Number.isFinite(intel.lastLon)) return;
      const age = logi.intelAgeTurns ? logi.intelAgeTurns(intel.lastTurn, turn) : Infinity;
      // visibleでも古い記録は鮮度で落とす（AI対AIで更新されず永続する接触の防止。監査）
      const freshness = intel.visible && age <= 0 ? 1 : (logi.intelFreshnessWeight ? logi.intelFreshnessWeight(age) : 0);
      if (freshness <= 0) return;
      out.push({ owner: ef.owner, lat: intel.lastLat, lon: intel.lastLon,
        estCount: Math.max(1, intel.estimatedCount || 1) * freshness * biasMul, freshness, visible: Boolean(intel.visible) && age <= 0 });
    });
    return out;
  }
  // 目標近傍の友軍基地航空（攻撃機）の支援可能数。艦載機は艦隊側で別途評価する。
  function airSupportNear(strategicState, side, target) {
    const logi = getLogi(), airApi = global.SolomonAircraft;
    let strike = 0;
    (strategicState.bases || []).forEach((b) => {
      if (!(b.owner === side || logi.isAlliedFaction?.(b.owner, side))) return;
      if ((b.airbaseLv || 0) <= 0 || (b.runwayDamage || 0) >= 80) return;
      if (logi.calcNauticalMiles(b.lat, b.lon, target.lat, target.lon) > 650) return;
      Object.entries(b.airUnits || {}).forEach(([k, cnt]) => {
        if (cnt > 0 && airApi?.AIRCRAFT_TYPES?.[k]?.isStrike) strike += cnt;
      });
    });
    return strike;
  }
  let detachmentSeq = 0;
  function splitDetachment(unit, men, turn, suffix) {
    const take = Math.max(0, Math.min(unit.manpower || 0, Math.round(men)));
    if (take <= 0) return null;
    if (take >= (unit.manpower || 0)) return { unit, whole: true }; // 上限突破防止: 全体扱いは全兵力時のみ
    const ratio = take / Math.max(1, unit.manpower);
    const eq = {}, abstractEq = {};
    Object.entries(unit.equipment || {}).forEach(([wk, cnt]) => {
      const mc = Math.floor((cnt || 0) * ratio);
      if (mc > 0) { eq[wk] = mc; unit.equipment[wk] = cnt - mc; }
      const abs = Math.min(eq[wk] || 0, Math.floor((unit.abstractEquipment?.[wk] || 0) * ratio));
      if (abs > 0) { abstractEq[wk] = abs; unit.abstractEquipment[wk] -= abs; }
    });
    const skilledTake = Math.floor((unit.skilledInvested || 0) * ratio);
    if (skilledTake > 0) unit.skilledInvested -= skilledTake;
    global.SolomonHistorical?.ensureEquipmentFill?.(unit);
    const creditTake = {};
    Object.entries(unit.equipmentCreditByCat || {}).forEach(([cat, n]) => {
      const move = Math.max(0, (n || 0) * ratio);
      if (move > 0) { creditTake[cat] = Number(move.toFixed(2)); unit.equipmentCreditByCat[cat] = Number(Math.max(0, n - move).toFixed(2)); }
    });
    unit.manpower -= take;
    global.SolomonHistorical?.computeEquipmentFill?.(unit);
    return {
      whole: false,
      unit: {
        id: `${unit.id}_${suffix}_${turn}_${++detachmentSeq}`, name: `${unit.name}（派遣隊）`, owner: unit.owner,
        category: unit.category, manpower: take, orgPct: unit.orgPct ?? 100, equipment: eq,
        abstractEquipment: abstractEq, skilledInvested: skilledTake,
        equipmentFill: unit.equipmentFill ?? 1, equipmentFillBaseline: unit.equipmentFillBaseline,
        equipmentNeedProfile: unit.equipmentNeedProfile ? { ...unit.equipmentNeedProfile } : undefined,
        equipmentCreditByCat: creditTake, equipmentFillSeeded: unit.equipmentFillSeeded, establishment: take, initialGarrison: false
      }
    };
  }
  // 封鎖第3段階: 侵攻目標の「敵の補給を切る」価値と孤立拠点の放置判断。
  // 敵到達率はAI判断でも正確値を使わず0.1刻みの帯で見る。目標を経由する
  // 敵側拠点（補給経路 path に目標を含む）の規模を下流価値とし、目標喪失の
  // 反実仮想で下流帯到達率が下がる幅Δ（限界価値）を重みにスコアへ加算する。逆に、既に孤立し（帯0.4以下）
  // 戦略価値も下流価値も低く守備が固い拠点は、攻めるより封鎖して放置する
  // 判断をスコア減点と実行不可で表す（弱い守備なら安く取れるため放置しない）。
  const BLOCKADE_STAGE3 = {
    cutScoreCap: 260, cutPerDownstreamValue: 48, cutPerDownstreamBase: 32,
    // ↑Δ重み化に伴う再校正（2026-12-26実測）: ラバウル下流4件・Δ合計0.5で
    // 旧係数46.2→123.1（現行約124に一致）。上限260・放置閾値80は据え置き。
    bypassBandMax: 0.4, bypassDefMenMin: 1200, bypassCutScoreMax: 80,
    evacRateMax: 0.35, evacCooldownTurns: 18, ratRateMax: 0.6
  };
  function bandArrivalRate(rate) {
    const r = Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 1;
    return Math.ceil(r * 10) / 10;
  }
  function invasionSupplyCutInfo(strategicState, side, target, cache = null) {
    const logi = getLogi(), hist = global.SolomonHistorical;
    const empty = { bandRate: 1, downstreamCount: 0, downstreamValue: 0,
      downstreamCountWeighted: 0, downstreamDelta: 0, cutScore: 0, isolated: false };
    if (!strategicState || !target || !hist?.seaSupplyArrival) return empty;
    const owner = target.owner;
    let arrival = cache?.get(owner);
    if (!arrival) {
      arrival = hist.seaSupplyArrival(strategicState, owner);
      if (cache) cache.set(owner, arrival);
    }
    const bandRate = bandArrivalRate(arrival?.byBase?.[target.id]?.rate ?? 1);
    // 対象は現行下流（現在経路 path に目標を含む自軍・同盟拠点）のみ。
    // 下流が無ければ反実仮想計算そのものをしない（性能・無駄回避）。
    const downstream = [];
    (strategicState.bases || []).forEach((b) => {
      if (!b || b.id === target.id) return;
      if (b.owner !== owner && !logi.isAlliedFaction?.(b.owner, owner)) return;
      const info = arrival?.byBase?.[b.id];
      if (!info?.path?.includes(target.id)) return;
      // 下流拠点の規模も推定ビューで見る（正確な守備・航空機・工業は読まない）
      const est = estimatedEnemyBase(strategicState, side, b);
      const value = est.portLv * 2 + est.airbaseLv * 2 + est.industrySum
        + Math.min(3, est.defMen / 2000) + Math.min(2, est.airCount / 40);
      downstream.push({ base: b, value, bandRate: bandArrivalRate(info.rate) });
    });
    if (!downstream.length) {
      return { bandRate, downstreamCount: 0, downstreamValue: 0,
        downstreamCountWeighted: 0, downstreamDelta: 0, cutScore: 0,
        isolated: bandRate <= BLOCKADE_STAGE3.bypassBandMax };
    }
    // 限界価値化（2026-12-26）: 重みは現在帯到達率そのものではなく、
    // 目標を攻撃側所有へ置き換えた反実仮想で下流帯到達率がどれだけ
    // 下がるか（Δ、0.1帯粒度）で見る。代替経路があればΔは小さく、
    // 目標が唯一の中継なら大きくなる。状態は書き換えず、目標別
    // キャッシュはこの評価（呼び出し側 cache）の内側だけに留める。
    // 鮮度割引は入れない（判断事項として記録文書に明記）。
    const counterKey = `counter:${owner}:${side}:${target.id}`;
    let counterArrival = cache?.get(counterKey);
    if (!counterArrival) {
      counterArrival = hist.seaSupplyArrival(strategicState, owner,
        { ownerOverride: { [target.id]: side } });
      if (cache) cache.set(counterKey, counterArrival);
    }
    let downstreamValue = 0, downstreamCountWeighted = 0, downstreamDelta = 0;
    downstream.forEach((d) => {
      const counterBand = bandArrivalRate(counterArrival?.byBase?.[d.base.id]?.rate ?? 1);
      const delta = Math.round(Math.max(0, d.bandRate - counterBand) * 10) / 10;
      downstreamDelta += delta;
      downstreamValue += d.value * delta;
      downstreamCountWeighted += delta;
    });
    const cutScore = Math.min(BLOCKADE_STAGE3.cutScoreCap,
      downstreamValue * BLOCKADE_STAGE3.cutPerDownstreamValue
      + downstreamCountWeighted * BLOCKADE_STAGE3.cutPerDownstreamBase);
    return { bandRate, downstreamCount: downstream.length, downstreamValue,
      downstreamCountWeighted, downstreamDelta, cutScore,
      isolated: bandRate <= BLOCKADE_STAGE3.bypassBandMax };
  }
  function invasionRelevant(strategicState, side, target) {
    const logi = getLogi(), playerSide = strategicState.playerSide || 'JP';
    return side === playerSide || logi.isAlliedFaction?.(side, playerSide)
      || target?.owner === playerSide || logi.isAlliedFaction?.(target?.owner, playerSide);
  }
  function finishInvasion(strategicState, side, fleet, outcome, logs, target, reason, returning = false) {
    const turn = strategicState.currentTurn || 1;
    if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
    strategicState.aiInvasionCooldown[side] = turn + (INVASION_COOLDOWN_TURNS[outcome] || 30);
    const playerSide = strategicState.playerSide || 'JP';
    const ownSide = side === playerSide || getLogi().isAlliedFaction?.(side, playerSide);
    const contacted = /占領|揚陸|橋頭堡/.test(reason || '');
    if (reason && invasionRelevant(strategicState, side, target)) {
      if (ownSide || contacted) {
        logs.push(`【侵攻作戦】${getLogi().ownerLabel?.(side) || side}の${fleet.short}は${target?.short || '目標'}への作戦を${reason}（次作戦まで再準備期間）。`);
      } else {
        logs.push(`【諜報】${getLogi().ownerLabel?.(side) || side}の輸送船団の動きが途絶えた模様です（目標不明）。`);
      }
    }
    const landedOnce = Boolean(fleet.aiInvasion?.landedOnce);
    fleet.aiInvasion = null;
    fleet.aiInvasionTargetId = null;
    // 成功・襲撃完了後も帰投させる（案B）。中止側で既に帰投航路が
    // 設定されている場合は上書きしない。占領地の港に近ければ入港する。
    if (!returning && !fleet.dockedBaseId) {
      fleet.waypoints = [];
      routeAiFleetHome(strategicState, side, fleet);
    }
    // 学習（第2段階）: 自軍作戦の結果だけを記録する。停戦・目標喪失など
    // 判断の成否によらない終了は学習材料にしない。同盟国の占領・既存
    // 橋頭堡だけでは成功にせず、自軍が揚陸した場合に限る。揚陸後の
    // 損傷打ち切りは襲撃成功として扱う（監査2026-12-27）。
    if (!/停戦|目標喪失|上陸不可|河川揚陸条件/.test(reason || '')) {
      if (outcome === 'success' && landedOnce) recordAiLearning(strategicState, side, 'success', 1);
      else if (outcome === 'raid' && landedOnce) recordAiLearning(strategicState, side, 'success', 0.6);
      else if (outcome === 'failure' && landedOnce && /艦隊損傷|弾薬不足/.test(reason || '')) {
        recordAiLearning(strategicState, side, 'success', 0.6);
      } else if (outcome === 'failure') recordAiLearning(strategicState, side, 'failure', 1);
    }
  }
  function abortInvasion(strategicState, side, fleet, target, logs, reason) {
    routeAiFleetHome(strategicState, side, fleet);
    finishInvasion(strategicState, side, fleet, 'failure', logs, target, reason, true);
  }

  function runAiInvasion(strategicState, side, eraYear, eraMonth, logs) {
    ensureAiBaseIntel(strategicState, side, eraYear, eraMonth);
    const logi = getLogi(), econ = getEcon(), shipApi = global.SolomonShips;
    if (!shipApi?.executeAmphibiousLanding || !shipApi.computeLandingLift) return;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    const personality = aiPersonality(strategicState, side, { eraYear });
    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side && f.type !== 'SS' && (f.ships || []).some((sh) => !sh.sunk));

    // --- 進行中の作戦: 準備砲撃 → 波状揚陸 → 完了/中止判定 ---
    ownFleets.forEach((f) => {
      if (!f.aiInvasionTargetId) return;
      // 封鎖ミッションとの二重所属（異常セーブ）は封鎖側正規化で先に
      // 解除するまで侵攻継続を止める（解除前に1ターン実行しない。監査）
      if (f.aiRiverBlockade) return;
      if (!f.aiInvasion || typeof f.aiInvasion !== 'object') {
        // 旧セーブ互換: 目標IDだけの作戦を現在の形へ補完する
        f.aiInvasion = { targetId: f.aiInvasionTargetId, phase: 'sail', prepTurnsLeft: 0, launchedTurn: turn, landedOnce: false };
      }
      const op = f.aiInvasion;
      const target = (strategicState.bases || []).find((b) => b.id === f.aiInvasionTargetId);
      if (!target || target.owner === side || logi.isAlliedFaction?.(target.owner, side)) {
        finishInvasion(strategicState, side, f, target ? 'success' : 'raid', logs, target,
          target ? '完了しました' : '中止しました（目標喪失）');
        return;
      }
      if (!isWar(target.owner)) { abortInvasion(strategicState, side, f, target, logs, '中止しました（停戦）'); return; }
      if (target.canLand === false && !target.riverPort) { abortInvasion(strategicState, side, f, target, logs, '中止しました（海上上陸不可の目標）'); return; }
      // 河川揚陸・限定版（3c）: 進行中でも下流港を失えば中止する
      if (target.riverPort && !logi.riverLandingCheck?.(strategicState, f, target)?.ok) {
        abortInvasion(strategicState, side, f, target, logs, '中止しました（河川揚陸条件を喪失）'); return;
      }
      const troopsLeft = (f.troopLoad || []).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      const beachheadMen = friendlyMenAt(target, side);
      // 橋頭堡が全滅したら残存部隊を各個に投入せず撤退する
      if (op.landedOnce && beachheadMen <= 0 && troopsLeft > 0) {
        abortInvasion(strategicState, side, f, target, logs, '中止し撤退しました（橋頭堡喪失）');
        return;
      }
      if (troopsLeft <= 0) {
        finishInvasion(strategicState, side, f, beachheadMen > 0 ? 'raid' : 'failure', logs, target,
          beachheadMen > 0 ? '完了しました（揚陸完了）' : '終了しました（揚陸部隊なし）');
        return;
      }
      // 河川艦艇を含む艦隊の海上侵攻は中止して帰投させる（旧セーブや
      // 統合で混成になった艦隊をそのまま外洋へ進ませない。完了済みの
      // 作戦は上の完了判定で先に終わる）。河川港目標の河川揚陸だけは
      // 遡航区分内なら継続できる（3c）。
      if (fleetHasRiverineShips(f) && !target.riverPort) {
        abortInvasion(strategicState, side, f, target, logs, '中止しました（河川艦艇を含むため帰投）');
        return;
      }
      const dist = logi.calcNauticalMiles(f.lat, f.lon, target.lat, target.lon);
      // 燃料0・進出停滞の期限付き中止（案A）: 燃料切れで動けない作戦が
      // 同時1作戦枠を100ターン超塞ぐ破綻を止める。給油救援が届く猶予
      // として燃料0は6ターン、距離が縮まらない停滞は20ターンまで待つ。
      // 旧セーブで記録が無い場合は現在ターンから数え直す。
      if (dist > 45) {
        const usableFuel = logi.fleetUsableFuel?.(f)?.total ?? (f.fuel || 0);
        if (usableFuel <= 0) {
          if (!Number.isFinite(op.fuelEmptySinceTurn)) op.fuelEmptySinceTurn = turn;
          if (turn - op.fuelEmptySinceTurn >= 6) {
            abortInvasion(strategicState, side, f, target, logs,
              '中止しました（燃料切れで作戦継続不可）');
            return;
          }
        } else {
          delete op.fuelEmptySinceTurn;
        }
        if (!Number.isFinite(op.bestDistNm) || dist < op.bestDistNm - 10) {
          op.bestDistNm = dist;
          op.lastProgressTurn = turn;
        } else if (!Number.isFinite(op.lastProgressTurn)) {
          op.lastProgressTurn = turn;
        } else if (turn - op.lastProgressTurn >= 20) {
          abortInvasion(strategicState, side, f, target, logs,
            '中止しました（進出が停滞したため帰投）');
          return;
        }
      }
      if (dist > 45) {
        if (!f.waypoints?.length) {
          f.dockedBaseId = null;
          if (target.riverPort) {
            const plan = logi.planFleetRouteToBase?.(strategicState, f, target);
            if (!plan?.ok) { abortInvasion(strategicState, side, f, target, logs, '中止しました（河川経路なし）'); return; }
            f.waypoints = plan.waypoints;
          } else {
            f.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints([f.lat, f.lon], [target.lat, target.lon]) || [[target.lat, target.lon]];
          }
        }
        return;
      }
      f.dockedBaseId = null; f.waypoints = [];
      const defMen = estimatedEnemyBase(strategicState, side, target).defMenPlan;
      // 守備が固ければ先に準備砲撃で水際陣地を制圧してから上陸する
      if ((op.prepTurnsLeft || 0) > 0 && defMen >= 300 && (f.ammoPct ?? 100) >= 30 && f.portOpDoneTurn !== turn) {
        const r = shipApi.bombardBase?.(f, target, 'day', turn, strategicState.factions, 'amphib_prep', null, strategicState);
        if (r?.ok) {
          op.prepTurnsLeft -= 1;
          op.phase = 'prep';
          if (invasionRelevant(strategicState, side, target)) logs.push(...(r.logs || []));
          return;
        }
        op.prepTurnsLeft = 0; // 砲撃できない艦隊はそのまま上陸判断へ
      }
      if (f.portOpDoneTurn === turn) return;
      const r = shipApi.executeAmphibiousLanding(f, target, 'day', turn, strategicState.factions, null, strategicState);
      if (!r.ok) {
        // 受入量・浜辺処理の枯渇は翌ターン回復するため中止せず待機する
        if (r.code === 'throughput') return;
        abortInvasion(strategicState, side, f, target, logs, `中止しました（${r.reason || '上陸不可'}）`);
        return;
      }
      op.landedOnce = true;
      op.phase = 'land';
      if (invasionRelevant(strategicState, side, target)) logs.push(...(r.logs || []));
      const troopsAfter = (f.troopLoad || []).reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      if (target.owner === side || logi.isAlliedFaction?.(target.owner, side)) {
        finishInvasion(strategicState, side, f, 'success', logs, target, '完了しました（拠点占領）');
        return;
      }
      if (troopsAfter <= 0) {
        finishInvasion(strategicState, side, f, 'raid', logs, target, '完了しました（全軍揚陸）');
        return;
      }
      // 艦隊損傷・弾薬枯渇時は波状揚陸を打ち切って帰投する
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      const damaged = alive.filter((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2).length;
      if (damaged >= Math.max(1, Math.ceil(alive.length / 2)) || (f.ammoPct ?? 100) < 12) {
        abortInvasion(strategicState, side, f, target, logs, '打ち切り帰投しました（艦隊損傷・弾薬不足）');
      }
    });
    // 帰投後の再候補化と単艦輸送船の護衛艦隊への統合（案A・案B）。
    // 統合で消えた艦隊を候補に残さないよう一覧を取り直す。
    autoDockNearbyAiFleets(strategicState, side);
    mergeDockedSingleTransports(strategicState, side,
      { rendezvous: isFactionAtWarWithAnyone(side, eraYear, eraMonth) });
    const candidateFleets = (strategicState.fleets || [])
      .filter((f) => f.owner === side && f.type !== 'SS' && fleetAliveShips(f).length);
    if (candidateFleets.some((f) => f.aiInvasionTargetId)) return; // 同時侵攻は1陣営1作戦まで
    // 軍事方向性の要請: 防衛・戦力温存では新しい進出作戦を始めない（進行中は止めない）
    const allyMil = allyReq(strategicState, side, 'military');
    if (['preserve', 'homeland_defense', 'soviet_defense', 'security'].includes(allyMil.option) && allyMil.mag >= 0.6) return; // 条件付きの弱い受諾では完全停止にしない
    if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
    if ((strategicState.aiInvasionCooldown[side] || 0) > turn) return;

    // 同一防衛国への同時侵攻は最大2陣営まで（多国籍の本土集中を防ぐ）
    const activeVsOwner = {};
    (strategicState.fleets || []).forEach((f) => {
      // 非同盟AIの秘密作戦を全知で数えない。自軍・同盟分だけ数える（監査）
      if (!f.aiInvasionTargetId || !(f.owner === side || logi.isAlliedFaction?.(f.owner, side))) return;
      const t = (strategicState.bases || []).find((b) => b.id === f.aiInvasionTargetId);
      if (t) activeVsOwner[t.owner] = (activeVsOwner[t.owner] || 0) + 1;
    });

    // --- 出撃計画: 輸送能力のある艦隊を優先し、勝てる目標だけを選ぶ ---
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const candidates = candidateFleets
      .filter((f) => f.dockedBaseId && !f.waypoints?.length && (f.ammoPct ?? 100) >= 35 && !routeFleetIds.has(f.id) && !f.aiRiverBlockade && !f.ratTransport && !f.aiEvacuation
        // 燃料・修理・重損傷ゲート（案A）: 他ミッションと揃え、低燃料で
        // 出撃して途中で燃料0滞留する経路を止める
        && (logi.fleetUsableFuel?.(f)?.total ?? (f.fuel || 0)) >= (f.maxFuel || 1000) * 0.5
        && !fleetAliveShips(f).some((sh) => sh.repairJob || sh.refitJob
          || sh.pendingConvoyRouteId || sh.pendingDetach
          || (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2))
      // 河川艦艇を含む艦隊は海上侵攻には出さず、河川揚陸目標だけに限る（3c。
      // 目標フィルタ側で fleetHasRiverineShips を見る）
      .map((f) => {
        const home = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId && b.owner === side);
        if (!home) return null;
        const lift0 = shipApi.computeLandingLift(f, home, strategicState.factions, turn, []);
        return { f, home, transportShips: lift0.transportShips, escort: lift0.escortGunPower };
      })
      .filter(Boolean)
      // 河川艦艇含有艦隊は河川目標しか狙えないため先に評価する
      // （輸送船の多い海洋艦隊が先に海上侵攻を決めると、同時1作戦の
      // 枠で河川揚陸機会が埋もれる。2026-12-23判断待ち）
      .sort((a, b) => (Number(fleetHasRiverineShips(b.f)) - Number(fleetHasRiverineShips(a.f)))
        || (b.transportShips - a.transportShips) || (b.escort - a.escort));

    const riverPlanCache = new Map();
    const supplyCutCache = new Map(); // 敵陣営ごとの到達率表を目標評価で使い回す
    for (const { f: fleet, home } of candidates) {
      const homeUnits = (home.groundUnits || []).filter((u) => u.owner === side && !u.marching && (u.manpower || 0) >= 800);
      if (!homeUnits.length) continue;
      const groundApi = global.SolomonGround;
      const embarkUnits = homeUnits.slice().sort((a, b) => {
        const sa = groundApi?.getUnitBranchProfile?.(a)?.isScreenBranch ? 1 : 0;
        const sb = groundApi?.getUnitBranchProfile?.(b)?.isScreenBranch ? 1 : 0;
        return (sb - sa) || ((b.manpower || 0) - (a.manpower || 0));
      }).slice(0, 3); // 主要拠点（守備15,000級）へ複数部隊で対抗できるよう最大3部隊から積載
      // 本拠地の守備を引き抜きすぎない（残留守備を確保して派遣隊を編成）
      const homeDefTotal = friendlyMenAt(home, side);
      // 本土防衛・維持固執の強い国は本拠地守備を厚く残す（上限+0.10）
      const homeKind = aiBaseKindWeights(home, side);
      const reserveFrac = INVASION_BALANCE.reserveFrac + Math.max(-0.05, Math.min(0.10,
        personality.homeland * 0.06 * Math.max(homeKind.homeland, 0.4)
        + personality.holdfast * 0.04 * Math.max(homeKind.resource, homeKind.prestige)));
      const reserveMen = Math.max(INVASION_BALANCE.reserveMin, Math.round(homeDefTotal * reserveFrac));
      const capMen = logi.getFleetCargoCapacity?.(fleet)?.maxTroops ?? Infinity;
      const loadedMen = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      const reserveCap = Math.max(0, homeDefTotal - reserveMen);
      const embarkPoolMen = embarkUnits.reduce((a, u) => a + (u.manpower || 0), 0);
      // 守備成長に合わせ派遣上限も年代で拡大する（単一部隊上限で主要拠点が凍結しない）
      const maxEmbark = Math.min(eraYear >= 1942 ? INVASION_BALANCE.maxEmbark.from1942 : eraYear >= 1940 ? INVASION_BALANCE.maxEmbark.from1940 : INVASION_BALANCE.maxEmbark.before1940, embarkPoolMen, reserveCap, Math.max(0, capMen - loadedMen));
      if (maxEmbark < 240) continue; // 即席上陸（収容360名）でも弱い目標には出撃できる
      const embarkEq = {};
      embarkUnits.forEach((u) => {
        const share = Math.min(1, maxEmbark / Math.max(1, embarkPoolMen));
        Object.entries(u.equipment || {}).forEach(([wk, cnt]) => {
          embarkEq[wk] = (embarkEq[wk] || 0) + Math.floor((cnt || 0) * share);
        });
      });

      const ownBases = (strategicState.bases || []).filter((b) => b.owner === side || logi.isAlliedFaction?.(b.owner, side));
      const fleetRiverine = fleetHasRiverineShips(fleet);
      const homeWx = aiWeatherAt(strategicState, home.lat, home.lon);
      const targets = (strategicState.bases || [])
        .filter((b) => b.owner !== side && b.owner !== 'NEUTRAL' && !logi.isAlliedFaction?.(b.owner, side)
          && isWar(b.owner) && (activeVsOwner[b.owner] || 0) < 2
          // 通常上陸は canLand 拠点のみ。河川港は限定版河川揚陸の条件
          // （遡航区分・下流河川港の確保）を満たす場合だけ目標化する（3c）。
          // 河川艦艇含有艦隊は河川目標のみ（外洋侵攻に出さない）。
          && (b.riverPort
            ? logi.riverLandingCheck?.(strategicState, fleet, b)?.ok
            : b.canLand !== false && !fleetRiverine))
        .map((b) => {
          // 情報公開範囲第3段階: 目標評価は推定ビューだけを使う。
          // 守備は不確実性上乗せの計画値、沿岸防御・規模は推定帯。
          const est = estimatedEnemyBase(strategicState, side, b);
          const defMen = est.defMenPlan;
          const straightDist = logi.calcNauticalMiles(home.lat, home.lon, b.lat, b.lon);
          const distStaging = ownBases.reduce((m, ob) => Math.min(m, logi.calcNauticalMiles(ob.lat, ob.lon, b.lat, b.lon)), Infinity);
          const coastal = est.coastal;
          const airSupport = airSupportNear(strategicState, side, b);
          const carrierSupport = (fleet.ships || []).some((sh) => !sh.sunk && global.SolomonConstants.CARRIER_ROLES.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role));
          // 守備規模に応じた準備砲撃計画（航空支援があれば1回分を代替）
          let prepTurns = (defMen >= 700 || coastal >= 45) ? 2 : (defMen >= 350 || coastal >= 25) ? 1 : 0;
          if (airSupport >= 12 || carrierSupport) prepTurns = Math.max(0, prepTurns - 1);
          // 初波見積もりの準備砲撃前提を実効可能分に限る（2026-12-23
          // 判断待ち）: 実行側は弾薬30%以上で1回約24%消費し、砲撃力の
          // 無い艦隊は準備砲撃できない。できない準備を前提に揚陸量を
          // 見積もると第一波が過大評価になる。
          const fleetGunPower = (fleet.ships || []).filter((sh) => !sh.sunk)
            .reduce((s2, sh) => s2 + (shipApi.SHIP_CLASSES?.[sh.classKey]?.gunPower || 0), 0);
          if (fleetGunPower <= 0) prepTurns = 0;
          while (prepTurns > 0 && (fleet.ammoPct ?? 100) - (prepTurns - 1) * 24 < 30) prepTurns -= 1;
          // 計画見積もりは推定港Lvの複製拠点で見る。正確な港Lv・浜辺使用量は
          // 到着後の実行判定（現地観測）でのみ使う（監査）
          const liftBase = { ...b, portLv: Math.round(est.portLv),
            beachThroughput: undefined, landingThroughputUsedMen: 0, landingThroughputTurn: 0 };
          const lift = shipApi.computeLandingLift(fleet, liftBase, strategicState.factions, turn,
            [{ manpower: maxEmbark, equipment: embarkEq }], prepTurns * 2);
          const fortified = coastal >= 70 || est.bunkerObserved === true || defMen >= 3500;
          // 準備砲撃・航空/空母支援で必要比率を下げる（主要拠点で永久凍結しない）
          const supportBonus = (prepTurns * INVASION_BALANCE.prepBonusPerTurn) + ((airSupport >= 12 || carrierSupport) ? INVASION_BALANCE.airSupportBonus : 0);
          const ratioKey = fortified ? 'fortified' : defMen >= 1200 ? 'medium' : 'light';
          // 必要戦力比への個性: 慎重な国は厚く、攻勢・過信の国は薄く踏み込む
          // （下限は従来どおりで、無謀な突入までは許さない）
          const ratioPersonalityMul = Math.max(0.88, Math.min(1.18,
            // 推定偏りと重なるため係数は半分に抑える（三重計上の是正。監査2026-12-27）
            1 + personality.caution * 0.05 - personality.aggression * 0.025
            - personality.overconfidence * 0.02));
          const requiredRatio = Math.max(INVASION_BALANCE.requiredRatioFloor[ratioKey],
            (INVASION_BALANCE.requiredRatio[ratioKey] - supportBonus) * ratioPersonalityMul);
          // 河川揚陸は受入量（港Lv×150名）が小さいため第一波の必要量も
          // 受入量の範囲で見る（波状揚陸で橋頭堡を太らせる前提）
          const firstWaveNeed = b.riverPort
            ? Math.min(lift.beachCapTotal || 0, defMen <= 250 ? 240 : Math.max(240, Math.round(defMen * 0.25)))
            : defMen <= 250 ? 240 : Math.max(320, Math.round(defMen * 0.42));
          const homeland = isHomelandTarget(b);
          // 非海軍国（中国・タイ・共産党・満州）は遠距離外征を行わない。制海権のない海域への侵攻も行わない
          const expeditionary = ['JP', 'US', 'UK', 'NL', 'AU', 'FR', 'IT', 'DE', 'SU'].includes(side);
          // 河川目標は直線距離でなく河川経路の距離で見る。経路探索は重いため、
          // 揚陸量・第一波・距離の事前条件を満たす場合だけ実行し、同ターン内は
          // 本拠地・目標・編成でキャッシュする（性能対策）
          let riverPlan = null, distHome = straightDist;
          if (b.riverPort) {
            const worthPlanning = maxEmbark > defMen && lift.maxLiftMen >= firstWaveNeed
              && straightDist <= (expeditionary ? 1800 : 650);
            if (worthPlanning) {
              const cacheKey = `${home.id}|${b.id}|${(fleet.ships || []).filter((sh) => !sh.sunk).map((sh) => sh.classKey).sort().join(',')}`;
              if (!riverPlanCache.has(cacheKey)) {
                riverPlanCache.set(cacheKey, logi.planFleetRouteToBase?.(strategicState, fleet, b) || null);
              }
              riverPlan = riverPlanCache.get(cacheKey);
            }
            distHome = riverPlan?.ok ? riverPlan.nm : Infinity;
          }
          // 敵艦隊は発見済み接触の推定隻数＋在泊推定の半分で見る
          const enemyNavalNear = estimatedEnemyFleetContacts(strategicState, side, b.owner)
            .filter((c) => logi.calcNauticalMiles(c.lat, c.lon, b.lat, b.lon) <= 420)
            .reduce((a, c) => a + c.estCount, 0) + (est.berthedShips || 0) * 0.5;
          const ownNavalNear = (strategicState.fleets || []).filter((ef) => ef.owner === side
            && logi.calcNauticalMiles(ef.lat, ef.lon, b.lat, b.lon) <= 600)
            .reduce((a, ef) => a + (ef.ships || []).filter((sh) => !sh.sunk).length, 0);
          let feasible = distHome <= (expeditionary ? 1800 : 650)
            && maxEmbark >= defMen * requiredRatio
            && lift.maxLiftMen >= firstWaveNeed
            && !(enemyNavalNear >= 6 && ownNavalNear < enemyNavalNear);
          // 河川揚陸のAI目標化は「下流隣接港を確保済み（フィルタで確認済み）
          // ＋揚陸量（積載可能兵力）が守備を上回る」場合のみ（3c）。
          // 受入量が小さい分、第一波で橋頭堡を維持できる兵力も要る。
          if (b.riverPort && !(maxEmbark > defMen && lift.maxLiftMen >= Math.min(240, lift.beachCapTotal || 0))) feasible = false;
          // 輸送船団なし・護衛なしでは守備の固い拠点へ行かない
          if (lift.transportShips === 0 && (defMen > 700 || coastal > 40)) feasible = false;
          if (lift.transportShips > 0 && lift.escortGunPower < 8 && defMen > 800 && airSupport < 12 && !carrierSupport) feasible = false;
          // 前進基地から遠い深部目標は守備が薄い場合のみ
          if (distStaging > 1300 && defMen > 600) feasible = false;
          // 本土決戦は前進基地・圧倒的兵力・1944年以降が揃うまで行わない。
          // 下流港を確保して進んだ河川揚陸（連鎖あり）だけ対象外とする。
          // 最下流港（南京等）は下流確保条件自体が無いため通常ゲートを
          // 適用する（2026-12-23監査）。
          const sequentialRiver = Boolean(b.riverPort
            && logi.riverDownstreamChain?.(b, strategicState.bases)?.length);
          if (homeland && !sequentialRiver) {
            feasible = feasible && eraYear >= INVASION_BALANCE.homelandMinYear && distStaging <= INVASION_BALANCE.homelandMaxStagingNm
              && maxEmbark >= defMen * INVASION_BALANCE.homelandRatio && lift.maxLiftMen >= defMen * INVASION_BALANCE.homelandFirstWaveRatio;
          }
          // 小拠点の作戦価値: 現在の港/飛行場だけでなく、拡張余地（潜在上限）と
          // 無守備で足場にできる点を数える。従来は港1・飛行場0・工業なしが
          // value=2 で距離減点に埋もれ、島伝いの前進がほぼ選ばれなかった。
          // ただし主要拠点の価値差（数百点）を覆すほどにはしない。
          // 潜在上限は推定帯だけを使う（正確な上限・水上機専用判定は読まない）
          const portCap = est.estPortCap ?? est.portLv;
          const airCap = est.estAirCap ?? est.airbaseLv;
          const expansionPotential = Math.min(4,
            Math.max(0, portCap - est.portLv) + Math.max(0, airCap - est.airbaseLv));
          const steppingStone = est.portLv >= 1 && est.defMen < 100 ? 1.2 : 0;
          const airfieldPotential = est.airbaseLv < 0.5 && airCap >= 2 ? 0.8 : 0;
          const value = est.portLv * 2 + est.airbaseLv * 2 + est.industrySum
            + expansionPotential * 0.7 + steppingStone + airfieldPotential;
          // 攻勢要請は方面内の目標の優先順位だけを傾ける（実行可否の条件は緩めない）
          // 方面は史実の作戦範囲に限る: タイはシャン州方面（ラシオ）のみで海上侵攻
          // ボーナスは付けず、満州国は対ソ国境拠点のみ。
          const sovietBorderIds = ['chita', 'ulan_ude', 'blagoveshchensk', 'svobodny', 'khabarovsk', 'komsomolsk', 'nikolaevsk', 'ussuriysk', 'vladivostok', 'posyet', 'iman', 'borzya', 'birobidzhan']; // 第4段階Bの国境拠点
          const theaterBonus = allyMil.option === 'soviet_pressure' && sovietBorderIds.includes(b.id) ? 450 * allyMil.mag : 0;
          // 天候第2段階: 出発地・目標・中点の荒天で優先度を下げ、
          // 出発地または目標が暴風域中心級（航行×0.70以下）なら
          // そのターンの新規侵攻出撃を見送る（進行中の作戦は止めない）。
          // 敵目標・中点は正確値ではなく0.1刻みの帯で見る（情報公開の非対称を避ける）。
          // 中点経度は日付変更線を跨ぐ場合に補正する。
          const bandNav = (wx) => Math.ceil((wx.navMul ?? 1) * 10) / 10;
          let midLon = (home.lon + b.lon) / 2;
          if (Math.abs(home.lon - b.lon) > 180) midLon += midLon < 0 ? 180 : -180;
          const targetNav = bandNav(aiWeatherAt(strategicState, b.lat, b.lon));
          const midNav = bandNav(aiWeatherAt(strategicState, (home.lat + b.lat) / 2, midLon));
          const wxSeverity = Math.max(1 - (homeWx.navMul ?? 1), 1 - targetNav, (1 - midNav) * 0.7);
          if ((homeWx.navMul ?? 1) <= 0.70 || targetNav <= 0.70
            || (homeWx.hazard || 0) >= 0.3
            || aiWeatherBandAt(strategicState, b.lat, b.lon).hazardBand > 0.5) feasible = false;
          // 封鎖第3段階: 補給中継を奪って敵の補給を切る価値を加算し、
          // 既に孤立した低価値・固守拠点は封鎖して放置する判断を入れる。
          // 河川目標は下流確保の逐次性が優先するため放置判定の対象外。
          const cutInfo = feasible ? invasionSupplyCutInfo(strategicState, side, b, supplyCutCache)
            : { bandRate: 1, downstreamCount: 0, downstreamValue: 0, cutScore: 0, isolated: false };
          const strategicValue = homeland || est.portLv >= 3 || est.airbaseLv >= 1.5 || est.industrySum >= 6;
          // 蛙飛び: 大守備隊の要塞（ラバウル型）は戦略価値があっても孤立時は
          // 放置対象にする。逆に飛行場拡張余地のある弱い拠点は蛙飛び先として
          // 放置減点の対象にしない（2026-12-24監査・歴史考証）
          const fortressBypass = strategicValue && defMen >= 6000;
          const leapfrogValue = expansionPotential >= 2 && defMen < BLOCKADE_STAGE3.bypassDefMenMin;
          const bypass = !b.riverPort && cutInfo.isolated && (!strategicValue || fortressBypass)
            && !leapfrogValue
            && cutInfo.cutScore < BLOCKADE_STAGE3.bypassCutScoreMax && theaterBonus <= 0;
          const bypassPenalty = bypass ? Math.min(420, 140 + defMen * 0.08) : 0;
          if (bypass && defMen >= BLOCKADE_STAGE3.bypassDefMenMin) feasible = false;
          // 国家個性の重み（AI人間らしさ第1段階）: 資源地帯・象徴拠点・
          // 本土奪回への執着、補給リスクの見方、分散・連携の癖を
          // スコアへ加える。種別判定は公知の地理と推定値だけを使う。
          const kind = aiBaseKindWeights(b, side);
          const supplyRisk = Math.min(1, distStaging / 1300) * 0.7
            + (cutInfo.isolated ? 0.3 : 0);
          const secondaryNess = value < 6 && distStaging > 500 ? 1 : 0;
          const personalityScore =
            personality.resource * 150 * kind.resource
            + personality.prestige * 95 * kind.prestige
            + personality.decisive * 75 * Math.max(kind.prestige, fortified ? 0.6 : 0)
            + personality.homeland * 130 * kind.homeland
            - personality.caution * Math.min(defMen, 6000) * 0.02
            - Math.max(0, personality.logisticsCare) * supplyRisk * 130
            + Math.min(0, personality.logisticsCare) * supplyRisk * 70
            + personality.dispersion * 55 * secondaryNess
            - Math.max(0, -personality.coordination) * (enemyNavalNear > 0 ? 60 : 15);
          const score = value * 55 - distHome * 0.15 - Math.min(2000, distStaging) * 0.30
            - Math.min(defMen, 6000) * 0.10 - coastal * 1.2 + (airSupport >= 12 ? 120 : 0) + (carrierSupport ? 60 : 0)
            - (homeland && !sequentialRiver ? 500 : 0) + theaterBonus - wxSeverity * 260
            + cutInfo.cutScore - bypassPenalty + personalityScore;
          return { b, defMen, distHome, distStaging, coastal, airSupport, carrierSupport, prepTurns, lift, requiredRatio, homeland, feasible, score, riverPlan, wxSeverity, cutInfo, bypass, kind };
        })
        .filter((x) => x.feasible)
        .sort((a, b) => b.score - a.score);
      // 判断の揺れ: 上位候補からの重み付き選択（2番手の案も採り得る）
      const chosen = aiWeightedPick(targets, personality);
      if (!chosen) continue;
      // 反応遅延: 判断が立っても国ごとの遅れで出撃が数ターン遅れることがある
      // （他艦隊で即再抽選せず、そのターンの侵攻判断自体を遅らせる）
      if (!aiReactionGate(personality)) return;
      const target = chosen.b;
      // 目標に見合う兵力だけを積む（本拠地守備の過剰な引き抜き防止）
      const embarkMen = Math.round(Math.min(maxEmbark,
        Math.max(240, chosen.defMen * chosen.requiredRatio * 1.15, chosen.lift.maxLiftMen * 2.2,
          target.riverPort ? chosen.defMen + 1 : 0))); // 河川揚陸は揚陸量が守備を上回る形で積む
      const detachments = [];
      let embarkLeft = embarkMen;
      for (const srcUnit of embarkUnits) {
        if (embarkLeft <= 0) break;
        const takeMen = Math.min(embarkLeft, srcUnit.manpower || 0);
        const detachment = splitDetachment(srcUnit, takeMen, turn, 'exp');
        if (!detachment) continue;
        if (detachment.whole) home.groundUnits = home.groundUnits.filter((u) => u !== srcUnit);
        detachments.push(detachment.unit);
        embarkLeft -= detachment.unit.manpower || 0;
      }
      if (!detachments.length) continue;
      const detachment = { unit: detachments[0] };
      const embarkedTotal = detachments.reduce((a, u) => a + (u.manpower || 0), 0);
      fleet.troopLoad = [...(fleet.troopLoad || []), ...detachments];
      // 橋頭堡用の初期物資を本拠地備蓄から積載する
      const supplyEach = Math.round(embarkMen * 0.22);
      fleet.cargoLoad = fleet.cargoLoad || {};
      ['ammo', 'food'].forEach((k) => {
        const take = Math.min(Math.max(0, (home[k] || 0) - 200), supplyEach);
        if (take > 0) { home[k] -= take; fleet.cargoLoad[k] = (fleet.cargoLoad[k] || 0) + take; }
      });
      fleet.dockedBaseId = null;
      fleet.speedMode = 'cruise';
      fleet.waypoints = target.riverPort && chosen.riverPlan?.ok ? chosen.riverPlan.waypoints.slice()
        : (global.SolomonSeaRoute?.buildSeaWaypoints([fleet.lat, fleet.lon], [target.lat, target.lon]) || [[target.lat, target.lon]]);
      fleet.aiInvasionTargetId = target.id;
      fleet.aiInvasion = {
        targetId: target.id, homeId: home.id, phase: 'sail',
        prepTurnsLeft: chosen.prepTurns, launchedTurn: turn,
        embarkedMen: embarkedTotal, airSupport: chosen.airSupport, landedOnce: false
      };
      if (invasionRelevant(strategicState, side, target)) {
        const playerSide = strategicState.playerSide || 'JP';
        if (side === playerSide || logi.isAlliedFaction?.(side, playerSide)) {
          logs.push(`【侵攻作戦】${logi.ownerLabel?.(side) || side}の${fleet.short}が${detachment.unit.name}ほか${detachments.length}隊（計${embarkedTotal}名・輸送/特殊船${chosen.lift.transportShips}隻・1回揚陸上限約${chosen.lift.maxLiftMen}名）を積載し、${target.short}へ向けて出撃しました${chosen.prepTurns ? `（到着後に準備砲撃${chosen.prepTurns}回を予定）` : ''}${chosen.airSupport >= 12 ? '。近傍基地航空隊の支援も予定されています' : ''}。`);
        } else {
          logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の輸送船団が出撃した模様です（目標・規模不明）。`);
        }
      }
      return;
    }
  }

  // 5b. AI遡航封鎖ミッション（河川港第3段階3b・2026-12-23）:
  // 純河川艦隊（3a分離後の河川側を含む）が交戦相手の河川辺へ遡航し、
  // 辺のvia中点付近に未停泊・patrolで滞留して河川封鎖圧を出す。
  // 侵攻AIと同型の独立ミッションで、艦隊に aiRiverBlockade
  // {edgeFromId, edgeToId, phase: sail/blockade/return, homeId, untilTurn}
  // を持たせ、通常運用・侵攻候補・統合・3a分離・輸送配備から除外する。
  // 目標は辺単位スコア（敵側拠点の侵攻目標value＋定期輸送需要＋水運
  // 容量枠−距離−危険）。敵到達率の正確値はAIが読まない（情報公開範囲）。
  // 自軍河川港と敵港を結ぶ辺は防御的封鎖として同じ仕組みで扱い、自軍
  // 定期輸送が同じ辺を通る場合は相殺をスコアへ入れる。結氷期の辺は
  // 対象外で、結氷期入り・停戦・辺両端の自軍化・燃料42%・弾薬55%・
  // 重損傷・期限到達で帰投する。45nm圏の敵河川港へは艦砲射撃を任意
  // 実行する（既存 bombardBase 流用。弾薬消費と反撃あり）。
  const RIVER_BLOCKADE_BALANCE = {
    maxMissions: 2, durationTurns: 45,
    cooldownComplete: 18, cooldownAbort: 30,
    launchFuelFrac: 0.6, launchAmmoPct: 65,
    retreatFuelFrac: 0.42, retreatAmmoPct: 55,
    bombardAmmoPct: 75, bombardGapTurns: 6,
    maxDistNm: 1500, scoreThreshold: 20
  };
  const RIVER_FROZEN_EDGE_IDS = new Set(['heihe', 'blagoveshchensk', 'khabarovsk',
    'jiamusi', 'komsomolsk', 'nikolaevsk']);
  // 純河川辺の一覧（海峡区間を含むペカンバル—シンガポールは洋上艦隊圧の
  // 対象のため除く）。viaポリラインの弧長中点を滞留点にする。港ちょうど
  // に滞留すると封鎖圧が接続する辺のうち最寄り1辺にしか効かないため。
  function riverBlockadeEdges(strategicState) {
    const logi = getLogi();
    const byId = new Map((strategicState?.bases || []).map((b) => [b.id, b]));
    const seen = new Set(), edges = [];
    (strategicState?.bases || []).forEach((a) => {
      (a.routes || []).forEach((r) => {
        if (r.kind !== 'river' || r.seaSegment) return;
        const b = byId.get(r.to);
        if (!b) return;
        const key = [a.id, b.id].sort().join('|');
        if (seen.has(key)) return;
        seen.add(key);
        const pts = [[a.lat, a.lon], ...(r.waypoints || []).map((p) => [p[0], p[1]]), [b.lat, b.lon]];
        const segNm = [];
        let totalNm = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
          segNm.push(d); totalNm += d;
        }
        let mid = pts[Math.floor(pts.length / 2)], acc = 0;
        for (let i = 0; i < segNm.length; i++) {
          if (acc + segNm[i] >= totalNm / 2) {
            const t = segNm[i] > 0 ? (totalNm / 2 - acc) / segNm[i] : 0;
            mid = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
            break;
          }
          acc += segNm[i];
        }
        const water = (a.landRoutes || []).find((lr) => lr.to === b.id && /水運/.test(lr.name || ''))
          || (b.landRoutes || []).find((lr) => lr.to === a.id && /水運/.test(lr.name || ''));
        edges.push({ fromId: a.id, toId: b.id, a, b, pts, mid,
          riverClass: r.riverClass || 'upper', nm: r.nm || Math.round(totalNm),
          waterCapacity: water?.capacity || 0 });
      });
    });
    return edges;
  }
  function riverEdgeFrozen(strategicState, edge) {
    const month = strategicState?.eraMonth || 1;
    if (![11, 12, 1, 2, 3, 4].includes(month)) return false;
    return edge.mid[0] >= 47 || RIVER_FROZEN_EDGE_IDS.has(edge.fromId)
      || RIVER_FROZEN_EDGE_IDS.has(edge.toId);
  }
  // 工廠から河川港へ自力回航できるか（沿岸自力艦の工廠就役可否。造船側と
  // 同じ判定をAI造船でも使う）
  function riverineYardReachable(strategicState, yardBase, classKey) {
    const logi = getLogi(), shipApi = global.SolomonShips;
    if (!yardBase || !shipApi?.SHIP_CLASSES?.[classKey]) return false;
    if (yardBase.riverPort) return true;
    const probe = { lat: yardBase.lat, lon: yardBase.lon, owner: yardBase.owner,
      ships: [{ name: shipApi.SHIP_CLASSES[classKey].name, classKey }] };
    // 友好河川港へ戻れる場合だけ到達可能と数える（敵河川港への回航を
    // 数えると配備増分回避の判定が甘くなる。2026-12-23監査）
    return (strategicState.bases || []).some((b) => b.riverPort && (b.portLv || 0) > 0
      && (b.owner === yardBase.owner || b.accessOwner === yardBase.owner
        || logi.isAlliedFaction?.(b.owner, yardBase.owner))
      && logi.canFleetDock?.(probe, b).ok && logi.planFleetRouteToBase?.(strategicState, probe, b).ok);
  }
  function runAiRiverBlockade(strategicState, side, eraYear, eraMonth, logs = []) {
    ensureAiBaseIntel(strategicState, side, eraYear, eraMonth);
    const logi = getLogi(), econ = getEcon(), shipApi = global.SolomonShips;
    if (!strategicState || !shipApi || side === (strategicState.playerSide || 'JP')) return [];
    const turn = strategicState.currentTurn || 1;
    const bal = RIVER_BLOCKADE_BALANCE;
    const playerSide = strategicState.playerSide || 'JP';
    const isWar = (other) => Boolean(other && other !== side
      && (econ.isAtWar ? econ.isAtWar(strategicState, side, other)
        : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth)));
    const isFriendlyOwner = (owner) => owner === side || logi.isAlliedFaction?.(owner, side);
    const edges = riverBlockadeEdges(strategicState);
    const edgeOf = (op) => edges.find((e) => (e.fromId === op.edgeFromId && e.toId === op.edgeToId)
      || (e.fromId === op.edgeToId && e.toId === op.edgeFromId)) || null;
    const aliveOf = (f) => (f.ships || []).filter((sh) => !sh.sunk);
    const isPureRiverine = (f) => {
      const alive = aliveOf(f);
      return alive.length > 0
        && alive.every((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    };
    if (!strategicState.aiRiverBlockadeCooldown
      || typeof strategicState.aiRiverBlockadeCooldown !== 'object') {
      strategicState.aiRiverBlockadeCooldown = {};
    }
    const cooldown = strategicState.aiRiverBlockadeCooldown;
    if (!Number.isFinite(cooldown[side]) || cooldown[side] > turn + 120) delete cooldown[side];
    const ownSide = Boolean(logi.isAlliedFaction?.(side, playerSide));
    const relevant = (edge) => ownSide
      || [edge?.a, edge?.b].some((b) => b && (b.owner === playerSide
        || logi.isAlliedFaction?.(b.owner, playerSide)));
    const finishMission = (fleet, edge, outcome, reason) => {
      cooldown[side] = turn + (outcome === 'complete' ? bal.cooldownComplete : bal.cooldownAbort);
      if (reason && edge && relevant(edge)) {
        if (ownSide) {
          logs.push(`【河川封鎖】${logi.ownerLabel?.(side) || side}の${fleet.short}は${edge.a.short}―${edge.b.short}間の封鎖作戦を${reason}。`);
        } else {
          logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の河川部隊の動きが途絶えた模様です（詳細不明）。`);
        }
      }
      fleet.aiRiverBlockade = null;
    };
    // 滞留点への航路: 近い側の端点港まで河川via経路を引き、そこから辺の
    // ポリラインを中点まで辿る。端点港ちょうどで止まらない。
    const routeToMidpoint = (fleet, edge) => {
      // 両端点を計画し、敵港素通り（逐次性違反）のない経路を優先する。
      // 近端だけ見ると、遠端経由なら出られる辺を捨てる（2026-12-23監査）
      const ends = [edge.a, edge.b].sort((x, y) =>
        logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
        - logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon));
      const byId = new Map((strategicState.bases || []).map((b) => [b.id, b]));
      const plans = ends.map((end) => {
        const plan = logi.planFleetRouteToBase?.(strategicState, fleet, end);
        if (!plan?.ok) return null;
        const sequential = !(plan.path || []).some((id) =>
          id !== edge.fromId && id !== edge.toId && isWar(byId.get(id)?.owner));
        return { end, plan, distNm: plan.nm + edge.nm / 2, sequential };
      }).filter(Boolean);
      const best = plans.find((p) => p.sequential) || plans[0] || null;
      if (!best) return null;
      const pts = best.end.id === edge.fromId ? edge.pts : edge.pts.slice().reverse();
      const waypoints = [...best.plan.waypoints];
      let acc = 0;
      const segTotal = pts.reduce((s, p, i) => (i
        ? s + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : s), 0);
      for (let i = 1; i < pts.length; i++) {
        const d = logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (acc + d >= segTotal / 2) break;
        acc += d;
        waypoints.push([pts[i][0], pts[i][1]]);
      }
      waypoints.push([edge.mid[0], edge.mid[1]]);
      return { waypoints, distNm: Math.round(best.distNm), viaId: best.end.id,
        pathIds: best.plan.path || [], sequential: best.sequential };
    };
    const routeHome = (fleet, op) => {
      const candidates = (strategicState.bases || [])
        .filter((b) => b.isPort !== false && (b.portLv || 0) >= 1
          && logi.canFleetDock?.(fleet, b).ok
          && (isFriendlyOwner(b.owner) || logi.canFleetTreatyDock?.(strategicState, fleet, b)))
        // 出撃港は近さで割引いて優先するだけにし、遠い帰投先を
        // 無条件に選んで燃料切れを招かない（2026-12-23監査）
        .sort((x, y) => {
          const dx = logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
            * (x.id === op?.homeId ? 0.7 : 1);
          const dy = logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon)
            * (y.id === op?.homeId ? 0.7 : 1);
          return dx - dy;
        })
        .slice(0, 24);
      for (const home of candidates) {
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, home.lat, home.lon) <= 30) {
          return { dock: home };
        }
        const plan = logi.planFleetRouteToBase?.(strategicState, fleet, home);
        if (plan?.ok) return { home, waypoints: plan.waypoints };
      }
      return null;
    };
    const startReturn = (fleet, op, edge, reason) => {
      op.phase = 'return';
      op.returnReason = reason;
      fleet.dockedBaseId = null;
      fleet.waypoints = [];
      const home = routeHome(fleet, op);
      if (!home) {
        // 帰投先が無い（勢多型の上海ケース等）: ミッションを安全に解除し、
        // 通常運用の帰投再試行（間隔付き）に委ねる
        fleet.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
        finishMission(fleet, edge, 'abort', `終了しました（${reason}・帰投先なし）`);
        return;
      }
      if (home.dock) {
        fleet.dockedBaseId = home.dock.id;
        fleet.lat = home.dock.lat; fleet.lon = home.dock.lon; fleet.waypoints = [];
        delete fleet.aiRiverineHomeRetryTurn;
        finishMission(fleet, edge, 'complete', `終了し${home.dock.short}へ帰投しました（${reason}）`);
        return;
      }
      op.homeId = home.home.id;
      fleet.waypoints = home.waypoints;
    };
    const maybeBombard = (fleet, op, edge) => {
      if ((fleet.ammoPct ?? 100) < bal.bombardAmmoPct || fleet.portOpDoneTurn === turn) return;
      if (Number.isFinite(op.lastBombardTurn) && turn - op.lastBombardTurn < bal.bombardGapTurns) return;
      const target = [edge.a, edge.b]
        .filter((b) => b.riverPort && isWar(b.owner)
          && logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) <= 45)
        .sort((x, y) => logi.calcNauticalMiles(fleet.lat, fleet.lon, x.lat, x.lon)
          - logi.calcNauticalMiles(fleet.lat, fleet.lon, y.lat, y.lon))[0];
      if (!target) return;
      const r = shipApi.bombardBase?.(fleet, target, 'day', turn,
        strategicState.factions, 'troops', null, strategicState);
      if (!r?.ok) return;
      op.lastBombardTurn = turn;
      // bombardBase は waypoint を消すため、滞留点へ戻る航路を引き直す
      fleet.dockedBaseId = null;
      fleet.waypoints = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) > 25
        ? (routeToMidpoint(fleet, edge)?.waypoints || [[edge.mid[0], edge.mid[1]]]) : [];
      if (relevant(edge) && (ownSide || target.owner === playerSide
        || logi.isAlliedFaction?.(target.owner, playerSide))) {
        logs.push(...(r.logs || []));
      }
    };

    // --- 進行中ミッションの正規化・継続・撤退判定 ---
    const ownFleets = (strategicState.fleets || [])
      .filter((f) => f.owner === side && aliveOf(f).length);
    const encounterIdsNow = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const convoyIdsNow = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    // 同一辺重複・同時上限は正規化でも強制する（異常セーブ対策。監査）。
    // 海戦判断待ちの艦隊は動かさないが、枠と辺は占有として数える。
    const keptEdgeKeys = new Set();
    let keptMissions = 0;
    ownFleets.forEach((fleet) => {
      if (!fleet.aiRiverBlockade || !encounterIdsNow.has(fleet.id)) return;
      const op = fleet.aiRiverBlockade;
      if (op && typeof op === 'object' && op.edgeFromId && op.edgeToId) {
        keptEdgeKeys.add([op.edgeFromId, op.edgeToId].sort().join('|'));
        keptMissions++;
      }
    });
    const abortNormalize = (fleet, op) => {
      // 異常解除でも中止クールダウンを入れ、同ターン即再出撃を防ぐ。
      // 侵攻・船団との二重所属では他作戦の航路を消さない（監査）。
      cooldown[side] = Math.max(cooldown[side] || 0, turn + bal.cooldownAbort);
      fleet.aiRiverBlockade = null;
      if (op?.phase !== 'return' && !fleet.aiInvasionTargetId
        && !convoyIdsNow.has(fleet.id)) fleet.waypoints = [];
      if (fleet.dockedBaseId
        && !(strategicState.bases || []).some((b) => b.id === fleet.dockedBaseId)) {
        fleet.dockedBaseId = null;
      }
    };
    ownFleets.forEach((fleet) => {
      if (!fleet.aiRiverBlockade || encounterIdsNow.has(fleet.id)) return; // 海戦判断待ちは動かさない
      const op = fleet.aiRiverBlockade;
      // セーブ互換: 欠落・異常値・対象辺消失・混成化は安全に解除する
      if (typeof op !== 'object' || Array.isArray(op)
        || typeof op.edgeFromId !== 'string' || typeof op.edgeToId !== 'string'
        || !['sail', 'blockade', 'return'].includes(op.phase)
        || !isPureRiverine(fleet)
        || fleet.aiInvasionTargetId || convoyIdsNow.has(fleet.id)) {
        abortNormalize(fleet, op);
        return;
      }
      const edge = edgeOf(op);
      if (!edge) {
        abortNormalize(fleet, op);
        return;
      }
      const edgeKey = [edge.fromId, edge.toId].sort().join('|');
      if (keptEdgeKeys.has(edgeKey) || keptMissions >= bal.maxMissions) {
        abortNormalize(fleet, op);
        return;
      }
      keptEdgeKeys.add(edgeKey);
      keptMissions++;
      op.edgeFromId = edge.fromId; op.edgeToId = edge.toId;
      if (op.homeId !== null && op.homeId !== undefined
        && !(strategicState.bases || []).some((b) => b.id === op.homeId)) op.homeId = null;
      if (!Number.isFinite(op.launchedTurn) || op.launchedTurn > turn) op.launchedTurn = turn;
      op.launchedTurn = Math.max(0, op.launchedTurn);
      if (!Number.isFinite(op.untilTurn)) op.untilTurn = turn + bal.durationTurns;
      op.untilTurn = Math.min(op.untilTurn, op.launchedTurn + 120);
      if (op.returnReason !== undefined && typeof op.returnReason !== 'string') delete op.returnReason;
      if (op.lastBombardTurn !== undefined
        && (!Number.isFinite(op.lastBombardTurn) || op.lastBombardTurn > turn)) {
        delete op.lastBombardTurn;
      }
      // modeは端点所有の変化に追随させる（両端敵化で防御的のまま残さない）
      op.mode = [edge.a, edge.b].some((b) => isFriendlyOwner(b.owner))
        ? 'defensive' : 'offensive';
      if (op.phase === 'return') {
        const dockBase = fleet.dockedBaseId
          ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
        if (dockBase && (isFriendlyOwner(dockBase.owner)
          || logi.canFleetTreatyDock?.(strategicState, fleet, dockBase))) {
          delete fleet.aiRiverineHomeRetryTurn;
          finishMission(fleet, edge, 'complete',
            `終了し${dockBase.short}へ帰投しました（${op.returnReason || '作戦終了'}）`);
          return;
        }
        // 帰投中に燃料が尽きたら永久停滞させず、通常運用の帰投再試行へ
        if ((fleet.fuel || 0) <= 0 && fleet.waypoints?.length) {
          fleet.waypoints = [];
          fleet.aiRiverineHomeRetryTurn = turn + RIVERINE_HOME_RETRY_TURNS;
          finishMission(fleet, edge, 'abort', '終了しました（帰投中燃料枯渇）');
          return;
        }
        if (!fleet.waypoints?.length) startReturn(fleet, op, edge, op.returnReason || '作戦終了');
        return;
      }
      // 撤退条件（既存帰投閾値＋結氷期入り・停戦・辺両端の自軍化・期限）
      const alive = aliveOf(fleet);
      const heavyDamage = alive.some((sh) => (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2);
      const bothFriendly = [edge.a, edge.b].every((b) => isFriendlyOwner(b.owner));
      const anyEnemy = [edge.a, edge.b].some((b) => isWar(b.owner));
      const anyThird = [edge.a, edge.b].some((b) =>
        !isWar(b.owner) && !isFriendlyOwner(b.owner));
      const retreatReason = bothFriendly ? '辺の両端を確保'
        : anyThird ? '第三国端点の発生'
        : !anyEnemy ? '停戦・目標喪失'
        : riverEdgeFrozen(strategicState, edge) ? '結氷期入り'
        : (fleet.fuel || 0) < (fleet.maxFuel || 1000) * bal.retreatFuelFrac ? '燃料不足'
        : (fleet.ammoPct ?? 100) < bal.retreatAmmoPct ? '弾薬不足'
        : heavyDamage ? '重損傷'
        : turn >= op.untilTurn ? '作戦期限到達' : null;
      if (retreatReason) { startReturn(fleet, op, edge, retreatReason); return; }
      const distMid = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]);
      if (op.phase === 'sail') {
        if (distMid <= 25) {
          op.phase = 'blockade';
          fleet.dockedBaseId = null; fleet.waypoints = []; fleet.mission = 'patrol';
        } else if (!fleet.waypoints?.length) {
          const route = routeToMidpoint(fleet, edge);
          if (!route) { startReturn(fleet, op, edge, '航路喪失'); return; }
          fleet.dockedBaseId = null;
          fleet.waypoints = route.waypoints;
          fleet.mission = 'patrol';
        }
      }
      if (op.phase === 'blockade') {
        // 未停泊・patrolで滞留して封鎖圧を出す（停泊中は圧に数えない）
        fleet.dockedBaseId = null;
        fleet.mission = 'patrol';
        if (distMid > 25 && !fleet.waypoints?.length) {
          const route = routeToMidpoint(fleet, edge);
          if (!route) { startReturn(fleet, op, edge, '航路喪失'); return; }
          op.phase = 'sail';
          fleet.waypoints = route.waypoints;
          return;
        }
        if (distMid <= 25) fleet.waypoints = [];
        maybeBombard(fleet, op, edge);
      }
    });

    // --- 新規ミッション開始（1陣営同時1〜2・クールダウンは侵攻と同型） ---
    const active = ownFleets.filter((f) => f.aiRiverBlockade);
    if (active.length >= bal.maxMissions) return [];
    if ((cooldown[side] || 0) > turn) return [];
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const encounterFleetIds = new Set((strategicState.pendingEncounters || [])
      .flatMap((e) => e.fleetIds || []));
    const candidates = ownFleets.filter((f) => {
      if (!isPureRiverine(f) || f.aiRiverBlockade || f.aiInvasionTargetId
        || f.withdrawDest || routeFleetIds.has(f.id) || encounterFleetIds.has(f.id)) return false;
      if ((f.troopLoad || []).length) return false;
      // 貨物積載中は出さない（最大45ターン滞留して貨物が死蔵する。監査）
      if (Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)) return false;
      if (aliveOf(f).some((sh) => sh.repairJob || sh.refitJob
        || sh.pendingConvoyRouteId || sh.pendingDetach
        // 重損傷艦隊は出撃させない（翌ターン即撤退でクールダウン浪費）
        || (shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2)) return false;
      if ((f.fuel || 0) < (f.maxFuel || 1000) * bal.launchFuelFrac
        || (f.ammoPct ?? 100) < bal.launchAmmoPct) return false;
      // 停泊中は自軍・同盟・条約港停泊だけ。未停泊は帰投できず待機中のみ
      if (f.dockedBaseId) {
        const dock = (strategicState.bases || []).find((b) => b.id === f.dockedBaseId);
        return Boolean(dock && (isFriendlyOwner(dock.owner)
          || dock.accessOwner === side
          || logi.canFleetTreatyDock?.(strategicState, f, dock)));
      }
      return !f.waypoints?.length;
    });
    if (!candidates.length) return [];
    const allyMil = allyReq(strategicState, side, 'military');
    const defensiveOnly = ['preserve', 'homeland_defense', 'soviet_defense', 'security']
      .includes(allyMil.option) && allyMil.mag >= 0.6;
    // 同盟陣営の封鎖中の辺にも重ねない（同盟で二重張り・圧二重化。監査）
    const targetedKeys = new Set((strategicState.fleets || [])
      .filter((f) => f.aiRiverBlockade?.edgeFromId && f.aiRiverBlockade?.edgeToId
        && isFriendlyOwner(f.owner))
      .map((f) => [f.aiRiverBlockade.edgeFromId,
        f.aiRiverBlockade.edgeToId].sort().join('|')));
    const convoyUsesEdge = (ac, edge) => {
      const nodes = Array.isArray(ac.pathNodeIds) && ac.pathNodeIds.length >= 2
        ? ac.pathNodeIds : [ac.fromBaseId, ac.toBaseId];
      return nodes.some((id, i) => i > 0
        && [nodes[i - 1], id].sort().join('|') === [edge.fromId, edge.toId].sort().join('|'));
    };
    const baseValue = (b) => {
      const terrainCap = { atoll: 1, small_island: 2, medium_island: 4, major_island: 5 }[b.terrainSize] || 5;
      const portCap = Math.min(b.maxPortLv || terrainCap, terrainCap);
      const airCap = Math.min(b.maxAirbaseLv || terrainCap, terrainCap);
      const expansion = Math.min(4, Math.max(0, portCap - (b.portLv || 0))
        + Math.max(0, airCap - (b.airbaseLv || 0)));
      return (b.portLv || 0) * 2 + (b.airbaseLv || 0) * 2
        + Object.values(b.industry || {}).reduce((s, v) => s + (v || 0), 0)
        + expansion * 0.7;
    };
    // 敵側拠点の価値は推定ビューで見る（第3段階）
    const enemyBaseValue = (b) => {
      const est = estimatedEnemyBase(strategicState, side, b);
      const portCap = est.estPortCap ?? est.portLv;
      const airCap = est.estAirCap ?? est.airbaseLv;
      const expansion = Math.min(4, Math.max(0, portCap - est.portLv)
        + Math.max(0, airCap - est.airbaseLv));
      return est.portLv * 2 + est.airbaseLv * 2 + est.industrySum + expansion * 0.7;
    };
    let best = null;
    candidates.forEach((fleet) => {
      edges.forEach((edge) => {
        if (targetedKeys.has([edge.fromId, edge.toId].sort().join('|'))) return;
        if (riverEdgeFrozen(strategicState, edge)) return; // 結氷期の辺は対象外
        if (!logi.canFleetUseRouteEdge?.(fleet, { kind: 'river', riverClass: edge.riverClass })) return;
        const enemyEnds = [edge.a, edge.b].filter((b) => isWar(b.owner));
        if (!enemyEnds.length) return; // 交戦中の相手の辺のみ
        const friendlyEnds = [edge.a, edge.b].filter((b) => isFriendlyOwner(b.owner));
        const otherEnds = [edge.a, edge.b].filter((b) => !isWar(b.owner) && !isFriendlyOwner(b.owner));
        if (otherEnds.length) return; // 中立・非交戦第三国の端点を含む辺は出さない
        const mode = friendlyEnds.length ? 'defensive' : 'offensive';
        if (defensiveOnly && mode === 'offensive') return;
        if (logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) > 1800) return;
        const route = routeToMidpoint(fleet, edge);
        if (!route || route.distNm > bal.maxDistNm) return;
        // 逐次性: 下流の敵河川港を素通りして深部の辺を封鎖しない
        if (!route.sequential) return;
        // 価値: 敵側拠点の侵攻目標value＋定期輸送需要＋水運容量枠。
        // 防御的封鎖では守る自軍河川港の価値・需要も数える。
        const enemyValues = enemyEnds.map(enemyBaseValue).sort((x, y) => y - x);
        // 敵需要は在庫・守備・航空機の正確値から読まず、港・飛行場・
        // 工業規模から推定帯（0/300/600/900）で見る（情報公開を厳しく
        // する。2026-12-23判断待ち）。自軍側の需要は正確値のまま。
        const enemyNeedEst = (b) => {
          const est = estimatedEnemyBase(strategicState, side, b);
          const scale = est.portLv * 90 + est.airbaseLv * 60 + est.industrySum * 40
            + (logi.groundBattleViewForObserver?.(b, side, strategicState.currentTurn || 1)?.visible ? 300 : 0);
          return scale >= 750 ? 900 : scale >= 450 ? 600 : scale >= 200 ? 300 : 0;
        };
        const enemyNeed = Math.max(...enemyEnds.map(enemyNeedEst));
        let score = (enemyValues[0] + (enemyValues[1] || 0) * 0.4) * 18
          + Math.min(90, enemyNeed / 18)
          + Math.min(60, edge.waterCapacity / 8)
          + (mode === 'defensive' ? 25 : 15);
        if (mode === 'defensive') {
          score += Math.max(...friendlyEnds.map(baseValue)) * 10
            + Math.min(60, Math.max(...friendlyEnds.map((b) => aiFrontPortNeed(strategicState, b))) / 25);
        }
        // 定期輸送: 敵船団が使う辺は価値増、自軍船団が使う辺は相殺減
        // 敵定期輸送の辺利用は、端点の偵察鮮度ぶんだけ価値に数える
        const enemyFreshness = Math.max(0, ...enemyEnds.map((b) => estimatedEnemyBase(strategicState, side, b).freshness));
        (strategicState.autoConvoys || []).forEach((ac) => {
          if (!ac.active || ac.suspended || !convoyUsesEdge(ac, edge)) return;
          if (isWar(ac.owner)) score += 35 * enemyFreshness;
          else if (isFriendlyOwner(ac.owner)) score -= 45;
        });
        // 危険: 守備・沿岸防御・敵航空も推定帯で見る（守備500名刻み・
        // 沿岸防御25刻み・航空12機刻みで切り上げ。到達率の正確値は
        // 読まない。2026-12-23判断待ち）
        const bandUp = (v, step) => Math.ceil(Math.max(0, v || 0) / step) * step;
        const enemyEsts = enemyEnds.map((b) => estimatedEnemyBase(strategicState, side, b));
        const defMen = bandUp(Math.max(...enemyEsts.map((e) => e.defMenPlan)), 500);
        const coastal = bandUp(Math.max(...enemyEsts.map((e) => e.coastal)), 25);
        const enemyAir = bandUp(Math.max(...enemyEsts.map((e) => e.airCount)), 12);
        // 沿岸防御は数百〜千級の尺度のため上限付きで効かせる
        const danger = Math.min(70, defMen / 180) + Math.min(80, coastal * 0.12) + Math.min(60, enemyAir * 0.9);
        const gunPower = aliveOf(fleet).reduce((s, sh) => s
          + (shipApi.SHIP_CLASSES?.[sh.classKey]?.gunPower || 0), 0);
        score += Math.min(30, gunPower) - route.distNm * 0.09 - danger
          - Math.max(0, danger - 40) * (aliveOf(fleet).length < 2 ? 0.5 : 0.2);
        // NaNスコアがbestに固着して閾値を素通りしない（監査）
        if (!Number.isFinite(score)) return;
        if (!best || score > best.score) best = { fleet, edge, route, mode, score };
      });
    });
    if (!best || best.score < bal.scoreThreshold) return [];
    // 荒天中心級では新規封鎖出撃を見送る（進行中作戦は止めない）
    if ((aiWeatherAt(strategicState, best.fleet.lat, best.fleet.lon).hazard || 0) >= 0.3
      || aiWeatherBandAt(strategicState, best.edge.mid[0], best.edge.mid[1]).hazardBand > 0.5) return [];
    const { fleet, edge, route, mode } = best;
    const dockBase = fleet.dockedBaseId
      ? (strategicState.bases || []).find((b) => b.id === fleet.dockedBaseId) : null;
    const homeId = dockBase && (isFriendlyOwner(dockBase.owner)
      || logi.canFleetTreatyDock?.(strategicState, fleet, dockBase)) ? dockBase.id : null;
    const atMid = logi.calcNauticalMiles(fleet.lat, fleet.lon, edge.mid[0], edge.mid[1]) <= 25;
    fleet.aiRiverBlockade = {
      edgeFromId: edge.fromId, edgeToId: edge.toId,
      phase: atMid ? 'blockade' : 'sail', homeId,
      untilTurn: turn + bal.durationTurns, launchedTurn: turn, mode
    };
    fleet.dockedBaseId = null;
    fleet.mission = 'patrol';
    fleet.waypoints = atMid ? [] : route.waypoints;
    delete fleet.aiRiverineHomeRetryTurn;
    if (relevant(edge)) {
      if (ownSide) {
        logs.push(`【河川封鎖】${logi.ownerLabel?.(side) || side}の${fleet.short}が${edge.a.short}―${edge.b.short}間の${mode === 'defensive' ? '防御的封鎖' : '遡航封鎖'}へ出撃しました。`);
      } else {
        logs.push(`【諜報】${logi.ownerLabel?.(side) || side}の河川部隊が遡航を開始した模様です（目標不明）。`);
      }
    }
    return [{ fleet, edge, mode, score: Math.round(best.score) }];
  }

  // 5a. 同盟国の陸路進出（要請の攻勢方向を受けた場合のみ）。
  // タイのビルマ方面・満州国の対ソ国境方面が対象。要請がない間は動かず、
  // 守備を残し、目標守備を上回る兵力と補給がある場合だけ進撃する。
  function runAiAllyLandOffensive(strategicState, side, eraYear, eraMonth, logs) {
    ensureAiBaseIntel(strategicState, side, eraYear, eraMonth);
    const allyMil = allyReq(strategicState, side, 'military');
    if (!['burma_offensive', 'soviet_pressure'].includes(allyMil.option)) return 0;
    const logi = getLogi(), econ = getEcon(), groundApi = global.SolomonGround;
    if (!groundApi?.startLandMarch) return 0;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    if (!strategicState.aiAllyOffensiveCooldown) strategicState.aiAllyOffensiveCooldown = {};
    if ((strategicState.aiAllyOffensiveCooldown[side] || 0) > turn) return 0;
    // シャン州方面（ラシオ）のみ。ラングーン等ビルマ中南部は日本軍の担当で対象外。
    const sovietBorderIds = new Set(['chita', 'ulan_ude', 'blagoveshchensk', 'svobodny', 'khabarovsk', 'komsomolsk', 'nikolaevsk', 'ussuriysk', 'vladivostok', 'posyet', 'iman', 'borzya', 'birobidzhan']); // 第4段階Bの国境拠点
    const inTheater = (dst) => allyMil.option === 'burma_offensive'
      ? dst.id === 'lashio'
      : sovietBorderIds.has(dst.id);
    const personality = aiPersonality(strategicState, side, { eraYear });
    let launched = 0;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side && !b.groundBattle?.active)
      .sort((a, b) => friendlyMenAt(b, side) - friendlyMenAt(a, side));
    for (const base of ownBases) {
      if (launched >= 1) break; // 1評価で1軸まで（各個投入の防止）
      // 補給が薄い拠点からは進撃しない（投入規模に見合う備蓄を要求する）
      const ownMenTotal = (base.groundUnits || []).filter((u) => u.owner === side && !u.marching)
        .reduce((a, u) => a + (u.manpower || 0), 0);
      if ((base.food || 0) < Math.max(200, ownMenTotal * 0.03)
        || (base.ammo || 0) < Math.max(150, ownMenTotal * 0.02)) continue;
      const routes = (base.landRoutes || []).filter((lr) => {
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        return dst && dst.owner !== side && !logi.isAlliedFaction?.(dst.owner, side)
          && isWar(dst.owner) && inTheater(dst);
      });
      for (const lr of routes) {
        if (launched >= 1) break;
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        const defMen = estimatedEnemyBase(strategicState, side, dst).defMenPlan;
        // 守備残留は同盟国軍自身で判定する（日本軍を分母に入れて同盟国軍を
        // 全て引き抜く「盾」運用を防ぐ）
        const ownMen = (base.groundUnits || []).filter((u) => u.owner === side && !u.marching)
          .reduce((a, u) => a + (u.manpower || 0), 0);
        const reserveMen = Math.max(800, Math.round(ownMen * 0.35));
        const available = ownMen - reserveMen;
        // 効果量が小さい（軽い・条件付き）ほど慎重に、強い受諾ほど踏み込む。
        // 国家個性（同盟国は弱め）でも必要兵力比が少し動く。
        const ratio = (allyMil.mag >= 1.6 ? 1.3 : allyMil.mag >= 1 ? 1.45 : 1.7)
          * Math.max(0.9, Math.min(1.15, 1 + personality.caution * 0.04
            - personality.aggression * 0.02 - personality.overconfidence * 0.015));
        const needMen = Math.max(1200, Math.round(defMen * ratio));
        if (available < needMen) continue;
        // 要請受諾済みの作戦は反応遅延の対象外（要請自体に受諾・準備の
        // 遅れが既に入っているため二重に遅らせない）
        const capMen = Math.min(available, Math.max(6000, Math.round(defMen * 2.2)));
        const units = (base.groundUnits || [])
          .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0 && (u.orgPct ?? 100) >= 50)
          .sort((a, b) => (b.manpower || 0) - (a.manpower || 0));
        const marchIds = [];
        const splits = [];
        let marchMen = 0;
        for (const u of units) {
          if (marchMen >= needMen) break;
          const take = Math.min(u.manpower || 0, capMen - marchMen);
          if (take < 400) continue; // 断片化した部隊でも総兵力が足りれば投入できる
          const detachment = splitDetachment(u, take, turn, 'allyoff');
          if (!detachment) continue;
          if (!detachment.whole) { base.groundUnits.push(detachment.unit); splits.push({ from: u, det: detachment.unit }); }
          marchIds.push(detachment.unit.id);
          marchMen += detachment.unit.manpower || 0;
        }
        const rollback = () => splits.forEach(({ from, det }) => {
          from.manpower = (from.manpower || 0) + (det.manpower || 0);
          Object.entries(det.equipment || {}).forEach(([wk, cnt]) => { from.equipment[wk] = (from.equipment[wk] || 0) + cnt; });
          if (det.abstractEquipment) {
            from.abstractEquipment = from.abstractEquipment || {};
            Object.entries(det.abstractEquipment).forEach(([wk, cnt]) => { from.abstractEquipment[wk] = (from.abstractEquipment[wk] || 0) + cnt; });
          }
          from.skilledInvested = (from.skilledInvested || 0) + (det.skilledInvested || 0);
          if (det.equipmentCreditByCat) {
            from.equipmentCreditByCat = from.equipmentCreditByCat || {};
            Object.entries(det.equipmentCreditByCat).forEach(([cat, n]) => {
              from.equipmentCreditByCat[cat] = Number(((from.equipmentCreditByCat[cat] || 0) + n).toFixed(2));
            });
          }
          base.groundUnits = base.groundUnits.filter((x) => x !== det);
        });
        if (marchMen < needMen || !marchIds.length) { rollback(); continue; }
        const r = groundApi.startLandMarch(base, dst.id, marchIds, strategicState, side);
        if (r?.ok) {
          launched++;
          logs.push(`【同盟国作戦】${logi.ownerLabel?.(side) || side}軍が要請に応え、${base.short}から${dst.short}へ進撃を開始しました（投入約${marchMen}名）。`);
        } else {
          rollback();
        }
      }
    }
    if (launched > 0) strategicState.aiAllyOffensiveCooldown[side] = turn + 8;
    return launched;
  }

  // 5b. ソ連の陸上攻勢（1945年満州進攻の圧力）。
  // 交戦中のソ連が国境拠点から陸路で満州・朝鮮へ進撃する。守備を残し、
  // 目標守備を上回る兵力がある場合のみ、数ターン間隔で最大2軸まで。
  function runAiLandOffensive(strategicState, side, eraYear, eraMonth, logs) {
    if (side !== 'SU') return;
    ensureAiBaseIntel(strategicState, side, eraYear, eraMonth);
    const logi = getLogi(), econ = getEcon(), groundApi = global.SolomonGround;
    if (!groundApi?.startLandMarch) return;
    const turn = strategicState.currentTurn || 1;
    const isWar = (other) => econ.isAtWar ? econ.isAtWar(strategicState, side, other) : logi.areFactionsAtWar?.(side, other, eraYear, eraMonth);
    if (!['JP', 'MAN'].some((o) => isWar(o))) return;
    if (!strategicState.aiLandOffensiveCooldown) strategicState.aiLandOffensiveCooldown = {};
    if ((strategicState.aiLandOffensiveCooldown[side] || 0) > turn) return;
    const personality = aiPersonality(strategicState, side, { eraYear });
    let reactionChecked = false;
    let launched = 0;
    const frontOf = (b) => ['chita','ulan_ude','irkutsk','manzhouli','hailar','ulanhot','chifeng','borzya'].includes(b.id) ? 'zabaikal' : ['blagoveshchensk','khabarovsk','svobodny','komsomolsk','heihe','tsitsihar','jiamusi','nikolaevsk','birobidzhan'].includes(b.id) ? 'amur' : 'primorye'; // 第4段階B: ボルジャ=ザバイカル、ビロビジャン=アムール、イマン・ポシェット=沿海（既定）
    const usedFronts = new Set();
    const borderTargets = new Set(['suifenhe', 'manzhouli', 'heihe', 'rajin', 'jixi', 'jiamusi', 'hailar']); // 第4段階B: ポシェット・イマン・ビロビジャン・ボルジャの国境目標
    const borderScore = (b) => (b.landRoutes || []).some((lr) => borderTargets.has(lr.to)) ? 1 : 0;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side)
      .sort((a,b)=>{const order={zabaikal:0,amur:1,primorye:2};return (order[frontOf(a)]-order[frontOf(b)])||(borderScore(b)-borderScore(a))||((friendlyMenAt(b,side))-(friendlyMenAt(a,side)));}); // 国境駅へ接する拠点を正面の先鋒にする
    for (const base of ownBases) {
      if (launched >= 3) break;
      if (usedFronts.has(frontOf(base))) continue;
      const borderPriority = { suifenhe: 0, manzhouli: 0, heihe: 0, rajin: 1, jixi: 1, jiamusi: 1, hailar: 1, botanko: 1, tsitsihar: 1 };
      const routes = (base.landRoutes || []).filter((lr) => {
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        return dst && dst.owner !== side && !logi.isAlliedFaction?.(dst.owner, side) && isWar(dst.owner);
      }).sort((a, b) => (borderPriority[a.to] ?? 2) - (borderPriority[b.to] ?? 2)); // 国境駅（綏芬河・満洲里・黒河）経由を優先
      for (const lr of routes) {
        if (launched >= 3 || usedFronts.has(frontOf(base))) break;
        const dst = (strategicState.bases || []).find((b) => b.id === lr.to);
        const defMen = estimatedEnemyBase(strategicState, side, dst).defMenPlan;
        const ownMen = friendlyMenAt(base, side);
        const reserveMen = Math.max(800, Math.round(ownMen * 0.30));
        const available = ownMen - reserveMen;
        const needMen = Math.max(1200, Math.round(defMen * 1.45
          * Math.max(0.9, Math.min(1.15, 1 + personality.caution * 0.04
            - personality.aggression * 0.02 - personality.overconfidence * 0.015))));
        if (available < needMen) continue;
        if (!reactionChecked) {
          reactionChecked = true;
          // ソ連の陸上攻勢は長期準備済みの作戦として反応遅延の対象外
          // （1945年8月攻勢のような計画作戦を確率で遅らせない）。
          if (side !== 'SU' && !aiReactionGate(personality)) return;
        }
        const capMen = Math.min(available, Math.max(6000, Math.round(defMen * 2.2)));
        const units = (base.groundUnits || [])
          .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0)
          .sort((a, b) => {
            const rank = (u) => {
              const prof = groundApi.getUnitBranchProfile?.(u);
              return prof?.isScreenBranch ? 0 : prof?.dominantBranch === 'armor' ? 0 : prof?.dominantBranch === 'artillery' ? 1 : 2;
            };
            return (rank(a) - rank(b)) || ((b.manpower || 0) - (a.manpower || 0));
          });
        const marchIds = [];
        const splits = [];
        let marchMen = 0;
        for (const u of units) {
          if (marchMen >= needMen) break;
          const take = Math.min(u.manpower || 0, capMen - marchMen);
          if (take < 800) continue;
          const detachment = splitDetachment(u, take, turn, 'off');
          if (!detachment) continue;
          if (!detachment.whole) { base.groundUnits.push(detachment.unit); splits.push({ from: u, det: detachment.unit }); }
          marchIds.push(detachment.unit.id);
          marchMen += detachment.unit.manpower || 0;
        }
        const rollback = () => splits.forEach(({ from, det }) => {
          from.manpower = (from.manpower || 0) + (det.manpower || 0);
          Object.entries(det.equipment || {}).forEach(([wk, cnt]) => { from.equipment[wk] = (from.equipment[wk] || 0) + cnt; });
          if (det.abstractEquipment) {
            from.abstractEquipment = from.abstractEquipment || {};
            Object.entries(det.abstractEquipment).forEach(([wk, cnt]) => { from.abstractEquipment[wk] = (from.abstractEquipment[wk] || 0) + cnt; });
          }
          from.skilledInvested = (from.skilledInvested || 0) + (det.skilledInvested || 0);
          base.groundUnits = base.groundUnits.filter((x) => x !== det);
        });
        if (marchMen < needMen || !marchIds.length) { rollback(); continue; }
        const r = groundApi.startLandMarch(base, dst.id, marchIds, strategicState);
        if (r?.ok) {
          launched++; usedFronts.add(frontOf(base));
          if (invasionRelevant(strategicState, side, dst)) {
            const playerSide = strategicState.playerSide || 'JP';
            if (side === playerSide || logi.isAlliedFaction?.(side, playerSide)) {
              logs.push(`【陸上攻勢】ソ連軍が${base.short}から${dst.short}へ進撃を開始しました（投入約${marchMen}名）。`);
            } else {
              logs.push('【諜報】国境方面でソ連軍の大規模な動きが確認されています（進撃先・規模不明）。');
            }
          }
        } else {
          rollback();
        }
      }
    }
    if (launched > 0) strategicState.aiLandOffensiveCooldown[side] = turn + 5;
  }

  // 戦略AIメイン実行（輪番評価で軽量動作）

  // 商船・鉄道車両の抽象生産発注（プレイヤーと同一キュー・同一費用）。
  // 船腹・車両の不足率で発注し、通商破壊で船腹が減るほど、鉄道隘路
  // （車両不足）で容量が落ちるほど優先度が上がる。1評価で各1ロットまで。
  // 陣営・年代別のAI目標比率（史実の船腹・車両推移に寄せる）
  function aiAbstractTargetRatio(strategicState, side, kind, atWar) {
    const y = strategicState.eraYear || 1935;
    // 米国目標比率も総動員条件付き（未開戦では1943年ピーク目標へ進まない）
    const usPeaceCap = side === 'US' && !global.SolomonHistorical?.usTotalWar?.(strategicState)
      ? global.SolomonHistorical?.CONDITION_LINKAGE?.us?.peaceAiTargetCap?.[kind] : null;
    if (kind === 'merchantCargo') {
      if (side === 'JP') return y < 1937 ? 1.05 : y < 1940 ? 1.2 : y < 1942 ? 1.45 : 1.55;
      if (side === 'US') return Math.min(usPeaceCap ?? Infinity, y < 1942 ? 1.05 : y < 1943 ? 1.5 : y < 1944 ? 2.3 : y < 1945 ? 3.1 : 3.5);
      if (side === 'UK') return 0.86; // 接収・用船前倒し増量（+54万）の相殺分を含む目標（2026-12-26）
      return atWar ? 1.02 : 0.99;
    }
    if (kind === 'merchantTanker') {
      if (side === 'JP') return y < 1940 ? 1.5 : y < 1942 ? 2.2 : 2.6; // タンカー偏重で貨物建造を止めない水準
      if (side === 'US') return Math.min(usPeaceCap ?? Infinity, y < 1942 ? 1.2 : y < 1943 ? 1.6 : y < 1944 ? 2.1 : y < 1945 ? 2.6 : 2.9);
      if (side === 'UK') return 0.90;
      return atWar ? 1.02 : 0.99;
    }
    if (kind === 'railLocomotive') {
      if (side === 'JP') return y < 1940 ? 1.15 : y < 1942 ? 1.3 : 1.45;
      if (side === 'US') return 1.05;
      if (side === 'UK') return 0.95;
      return atWar ? 1.0 : 0.98;
    }
    if (side === 'JP') return y < 1940 ? 1.2 : y < 1942 ? 1.4 : 1.6;
    if (side === 'US') return 1.1;
    if (side === 'UK') return 0.95;
    return atWar ? 1.0 : 0.98;
  }

  function runAiAbstractProduction(strategicState, side, atWar, isMobilizing) {
    const hist = global.SolomonHistorical, econ = getEcon();
    if (!hist?.abstractProductionSpec) return;
    hist.ensureHistoricalSystems?.(strategicState);
    const eraYear = strategicState.eraYear || 1935;
    // --- 商船・タンカー ---
    const dockyards = (strategicState.bases || []).filter((b) => b.owner === side && b.isDockyard && (b.portLv || 0) >= 4);
    if (dockyards.length && econ.startMerchantConstruction) {
      const usWar = global.SolomonHistorical?.usTotalWar?.(strategicState);
      const maxOrders = side === 'US' && eraYear >= 1943 && usWar ? 4
        : side === 'US' && eraYear >= 1942 && usWar ? 3
        : side === 'JP' && eraYear >= 1944 ? 3 : 2;
      for (let n = 0; n < maxOrders; n++) {
        const specs = ['merchantCargo', 'merchantTanker'].map((kind) => hist.abstractProductionSpec(strategicState, side, kind))
          .filter(Boolean)
          .map((spec) => ({ spec, ratio: (spec.current + spec.queued) / Math.max(1, spec.base),
            target: aiAbstractTargetRatio(strategicState, side, spec.kind, atWar) }))
          .filter((x) => x.ratio < x.target && (isMobilizing || x.ratio < Math.min(0.92, x.target)))
          // 不足ロット数順（比率順だと日本タンカー目標の高さで貨物が永遠に後回しになる）
          .sort((a, b) => side === 'US'
            ? (b.target - b.ratio) - (a.target - a.ratio)
            : ((b.target * b.spec.base - b.spec.current - b.spec.queued) / Math.max(1, b.spec.lotSize))
              - ((a.target * a.spec.base - a.spec.current - a.spec.queued) / Math.max(1, a.spec.lotSize)));
        if (!specs.length) break;
        let ordered = false;
        for (const { spec } of specs) {
          // 米国緊急造船の増設船台は鉄鋼を輸出枠在庫から引くため、拠点鉄鋼ゼロでも起工できる
          const yards = dockyards.slice().sort((a, b) => (b.iron || 0) - (a.iron || 0))
            .filter((b) => (b.cement || 0) >= spec.cost.cement
              && (b.heavyOil || 0) >= spec.cost.heavyOil && (b.machineTools || 0) >= spec.machineTools);
          for (const yard of yards) {
            if (econ.startMerchantConstruction(strategicState, yard, spec.kind).ok) { ordered = true; break; }
          }
          if (ordered) break;
        }
        if (!ordered) break;
      }
    }
    // --- 米国緊急造船: 大西洋岸オフマップ船台枠を目標比率まで埋める ---
    if (side === 'US') {
      const era = hist.usEmergencyEra?.(strategicState);
      let guard = 0;
      while (era && era.ways > 0 && usEmergencyBuildingCount(strategicState) < era.ways && guard++ < 20) {
        const specs = ['merchantCargo', 'merchantTanker'].map((kind) => hist.abstractProductionSpec(strategicState, side, kind))
          .filter(Boolean)
          .map((spec) => ({ spec, ratio: (spec.current + spec.queued) / Math.max(1, spec.base),
            target: aiAbstractTargetRatio(strategicState, side, spec.kind, atWar) }))
          .filter((x) => x.ratio < x.target && (isMobilizing || x.ratio < Math.min(0.92, x.target)))
          .sort((a, b) => side === 'US'
            ? (b.target - b.ratio) - (a.target - a.ratio)
            : ((b.target * b.spec.base - b.spec.current - b.spec.queued) / Math.max(1, b.spec.lotSize))
              - ((a.target * a.spec.base - a.spec.current - a.spec.queued) / Math.max(1, a.spec.lotSize)));
        if (!specs.length) break;
        // 第一候補が資材不足等で落ちたら次候補も試す（貨物だけ見て止まらない）
        if (!specs.some((x) => startUsEmergencyMerchantJob(strategicState, x.spec.kind).ok)) break;
      }
    }
    // --- 鉄道車両 ---
    const stockApi = global.SolomonStrategicStockpile;
    const factories = (strategicState.bases || []).filter((b) => b.owner === side && (b.industry?.militaryFactory || 0) > 0);
    if (factories.length && stockApi?.startRailVehicleProduction) {
      // 機関車・貨車とも不足していれば各1ロットずつ発注する
      ['railLocomotive', 'railWagon'].forEach((kind) => {
        const spec = hist.abstractProductionSpec(strategicState, side, kind);
        if (!spec) return;
        const ratio = (spec.current + spec.queued) / Math.max(1, spec.base);
        const target = aiAbstractTargetRatio(strategicState, side, kind, atWar);
        if (ratio >= target || (!isMobilizing && ratio >= Math.min(0.9, target))) return;
        const bases = factories.slice().sort((a, b) => (b.iron || 0) - (a.iron || 0))
          .filter((b) => (strategicState.factoryQueue || []).filter((q) => q.baseId === b.id).length
            < (econ.getFactoryMaxLines?.(b) ?? 0));
        for (const base of bases) {
          if (stockApi.startRailVehicleProduction(strategicState, base, kind, side).ok) break;
        }
      });
    }
  }

  // 港1→2拡張の資材需要（2026-12-26）: 守備または航空機のある港Lv1
  // （上限2以上）で、拡張費用のセメント・鉄鋼が不足している拠点。
  // 無守備・無航空の小拠点は対象外。不足量（セメント＋鉄鋼）を返し、
  // 需要が無ければ0。輸送航路の需要門（需要スコア閾値）をこの需要だけ
  // 通さずに候補化するために使う（予備・備蓄下限・到達率・距離は従来どおり）。
  function aiPortExpansionMaterialNeed(strategicState, base) {
    if (!base || (base.portLv || 0) !== 1 || (base.maxPortLv || 0) < 2
      || base.isPort === false || base.riverPort) return 0;
    const men = (Array.isArray(base.groundUnits) ? base.groundUnits : [])
      .filter((u) => u && !u.marching && (u.owner === base.owner
        || base.accessOwner === u.owner
        || global.SolomonHistorical?.isAlliedPair?.(u.owner, base.owner, strategicState)))
      .reduce((a, u) => a + Math.max(0, Number.isFinite(Number(u.manpower)) ? Number(u.manpower) : 0), 0);
    const aircraft = Object.values(base.airUnits && typeof base.airUnits === 'object' ? base.airUnits : {})
      .reduce((a, v) => a + Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0), 0);
    if (men <= 0 && aircraft <= 0) return 0;
    // 港拡張工事が既に進行中なら資材は着工時に消費済みで追加需要はない
    if ((strategicState?.facilityQueue || []).some((q) => q && q.baseId === base.id
      && q.kind === 'baseExpansion' && q.expansionKind === 'port')) return 0;
    const quote = getEcon().baseExpansionQuote?.(strategicState, base, 'port', base.owner);
    const costCement = quote?.cost?.cement ?? 260;
    const costIron = quote?.cost?.iron ?? 180;
    return Math.max(0, costCement - (base.cement || 0))
      + Math.max(0, costIron - (base.iron || 0));
  }

  // 航空機修理部品の緊急需要（2026-12-27 部品供給監査）: 部品待ち損傷機が
  // いる拠点の目標在庫（アルミ60・鉄鋼40）までの不足量。着手待ちが無ければ
  // 0とし、平時の目標補充だけで新規航路を量産しない（需要スコア側で数える）。
  function aiAirRepairMaterialNeed(strategicState, base) {
    const need = getLogi().airRepairPartsNeed?.(base);
    if (!need || !(need.waiting > 0)) return 0;
    return (need.aluminum || 0) + (need.iron || 0);
  }

  // 小拠点（港1等）の補給・建設需要スコア（2026-12-20 小拠点利用）。
  // 無守備・無航空・非交戦・無工事の拠点は需要0とし、空の島へ船を回さない。
  // 需要がある小拠点は、弾薬・糧食不足に加えて港/飛行場拡張の資材不足も数える。
  function aiFrontPortNeed(strategicState, base) {
    // 河川港も定期輸送の宛先として需要を数える（2026-12-23第2段階2c）
    if (!base || (base.portLv || 0) < 1 || base.isPort === false) return 0;
    // 敵・行軍中部隊と他陣営の工事は需要に数えない（占領直後・通過部隊で船を回さない）
    const men = (Array.isArray(base.groundUnits) ? base.groundUnits : [])
      .filter((u) => u && !u.marching && (u.owner === base.owner || base.accessOwner === u.owner
        || global.SolomonHistorical?.isAlliedPair?.(u.owner, base.owner, strategicState)))
      .reduce((a, u) => a + Math.max(0, Number.isFinite(Number(u.manpower)) ? Number(u.manpower) : 0), 0);
    // 修理中の機も保有として数える（全機損傷で需要が消えて部品が届かない防止）
    const aircraft = Object.values(base.airUnits && typeof base.airUnits === 'object' ? base.airUnits : {})
      .reduce((a, v) => a + Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0), 0)
      + (Array.isArray(base.airRepairQueue) ? base.airRepairQueue : [])
        .reduce((a, e) => a + Math.max(0, Number.isFinite(Number(e?.count)) ? Number(e.count) : 0), 0);
    const battle = base.groundBattle?.active === true || base.groundBattle?.active === 1;
    const construction = (Array.isArray(strategicState?.facilityQueue) ? strategicState.facilityQueue : [])
      .some((q) => q && q.baseId === base.id && (!q.owner || q.owner === base.owner)
        && (q.kind === 'baseExpansion' || q.kind === 'facility'));
    if (!battle && men <= 0 && aircraft <= 0 && !construction) return 0;
    let need = 0;
    if (battle) need += 600;
    need += Math.max(0, 360 - (base.ammo || 0)) + Math.max(0, 420 - (base.food || 0));
    const canExpand = (base.portLv || 0) < (base.maxPortLv || base.portLv || 0)
      || (base.airbaseLv || 0) < (base.maxAirbaseLv || base.airbaseLv || 0);
    if (canExpand && (base.portLv || 0) <= 2) {
      need += Math.max(0, 260 - (base.cement || 0)) * 0.8 + Math.max(0, 180 - (base.iron || 0)) * 0.8; // 小規模拡張の現行費用
    }
    if (construction) need += 240;
    // 修理部品の目標在庫までの不足（飛行場Lv2以上／部品待ちキューあり）。
    // 量は小さいため重みを付けて弾薬・糧食需要に埋もれさせない。
    const partsNeed = getLogi().airRepairPartsNeed?.(base);
    if (partsNeed?.eligible && aircraft > 0) {
      need += ((partsNeed.aluminum || 0) + (partsNeed.iron || 0)) * 1.5
        + (partsNeed.waiting || 0) * 10;
    }
    // 需要の担い手が大きいほど優先する（小拠点でも守備・航空機があれば埋もれない）
    need *= 1 + Math.min(1.5, men / 2000 + aircraft / 60);
    return need;
  }

  // AIの輸送船配備: 侵攻用に一定数を残し、余剰の待機輸送船を定期航路へ増強、
  // 航路がなければ前線への都度輸送（片道）か自軍港間の定期航路を新設する。
  // 宛先は港1も対象にする（需要のある小拠点のみ。aiFrontPortNeed参照）。
  function runAiTransportAssignment(strategicState, side, atWar) {
    const tp = global.SolomonStrategicTransport, logi = getLogi();
    if (!tp?.listUnassignedTransportShips) return;
    const routes = (strategicState.autoConvoys || []).filter((ac) => ac.owner === side && (ac.active || ac.suspended));
    const routeFleetIds = new Set(routes.map((ac) => ac.fleetId));
    const routeDestIds = new Set(routes.flatMap((ac) => [ac.fromBaseId, ac.toBaseId]));
    // 部隊・貨物を積んだ船は配備対象から外す（先頭1隻の失敗で全配備が止まる防止）
    const shipFree = (fleetId) => {
      const f = (strategicState.fleets || []).find((x) => x.id === fleetId);
      return f && !f.aiRiverBlockade && !f.ratTransport && !f.aiTransportRendezvousBaseId
        && !(f.troopLoad || []).length
        && !Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0);
    };
    let waiting = tp.listUnassignedTransportShips(strategicState, side)
      .filter((w) => !w.pendingRouteId && shipFree(w.fleetId));
    // 洋上の単艦輸送船団も配備対象にする（積出港へ向かって運航を始める）
    const atSea = (strategicState.fleets || []).filter((f) => f.owner === side && f.type === 'TP'
      && !f.dockedBaseId && !routeFleetIds.has(f.id) && !f.aiInvasionTargetId && !f.aiRiverBlockade && !f.ratTransport && !f.aiTransportRendezvousBaseId && !(f.troopLoad || []).length
      && !Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)
      && (f.fuel || 0) > 0
      && (f.ships || []).filter((sh) => !sh.sunk).length === 1
      && tp.isTransportShip?.((f.ships || []).find((sh) => !sh.sunk))
      && !(f.ships || []).some((sh) => sh.pendingConvoyRouteId || sh.pendingDetach || sh.repairJob || sh.refitJob));
    // 輸送船融通の要請中は予備を薄くして航路配備を増やす（最低1隻は残す）
    const allyShipTp = allyReq(strategicState, side, 'shipping');
    // 需要の大きい小拠点（航路未整備）があるときは予備を1隻分だけ融通する。
    // 港1→2拡張の資材不足（守備・航空機のある拠点のみ）は需要スコアの
    // 門を通さず候補化する（2026-12-26。侵攻予備の融通幅・備蓄下限・
    // 到達率・距離条件は従来どおり）
    // 既存航路があってもセメント／鉄鋼を届ける向きでなければ資材需要は残る
    const matRouteDestIds = new Set(routes.flatMap((ac) => [
      ...((ac.outboundResources || []).some((k) => k === 'cement' || k === 'iron')
        ? [ac.toBaseId] : []),
      ...((ac.returnResources || []).some((k) => k === 'cement' || k === 'iron')
        ? [ac.fromBaseId] : [])
    ]));
    // 修理部品を届ける向きの既存航路（アルミ／鉄鋼）。部品待ち拠点へ
    // 届く航路が無ければ、需要スコアの門を通さず候補化する。
    const repairRouteDestIds = new Set(routes.flatMap((ac) => [
      ...((ac.outboundResources || []).some((k) => k === 'aluminum' || k === 'iron')
        ? [ac.toBaseId] : []),
      ...((ac.returnResources || []).some((k) => k === 'aluminum' || k === 'iron')
        ? [ac.fromBaseId] : [])
    ]));
    const needySmall = (strategicState.bases || []).filter((b) => b.owner === side
      && b.isPort !== false
      && (b.portLv || 0) >= 1 && (b.portLv || 0) <= 2
      && (!routeDestIds.has(b.id)
        || (aiPortExpansionMaterialNeed(strategicState, b) > 0
          && !matRouteDestIds.has(b.id))
        || (aiAirRepairMaterialNeed(strategicState, b) > 0
          && !repairRouteDestIds.has(b.id)))
      && (aiFrontPortNeed(strategicState, b) > 320
        || aiPortExpansionMaterialNeed(strategicState, b) > 0
        || aiAirRepairMaterialNeed(strategicState, b) > 0)
      // 到達不能な河川港（遡航区分外の船しかいない等）で予備削減・増強
      // スキップを働かせない
      && (!b.riverPort || [...waiting, ...atSea.map((f) => ({ fleetId: f.id }))].some((w) => {
        const f = (strategicState.fleets || []).find((x) => x.id === w.fleetId);
        return f && logi.canFleetDock(f, b).ok
          && logi.planFleetRouteToBase?.(strategicState, f, b).ok;
      })));
    const reserve = Math.max(1, (allyShipTp.option === 'transport'
      ? Math.max(1, (atWar ? 3 : 2) - Math.round(allyShipTp.mag))
      : (atWar ? 3 : 2)) - (needySmall.length ? 1 : 0)); // 侵攻・上陸用に残す輸送船
    if (waiting.length + atSea.length <= reserve) return;
    if (!waiting.length) {
      if (!atSea.length) return;
      const f = atSea[0];
      const ship = (f.ships || []).find((sh) => !sh.sunk);
      // 積出港候補に河川港も含める。距離は河川経路nmで測り、
      // 遡航できない河川港は候補から外す（2026-12-23第2段階2c）。
      const portDist = (b) => {
        if (!b.riverPort) return logi.calcNauticalMiles(f.lat, f.lon, b.lat, b.lon);
        const plan = logi.planFleetRouteToBase ? logi.planFleetRouteToBase(strategicState, f, b) : null;
        return plan?.ok ? plan.nm : Infinity;
      };
      const ports = (strategicState.bases || []).filter((b) => b.owner === side && b.isPort !== false
        && (b.portLv || 0) >= 2)
        .map((b) => ({ b, d: portDist(b) }))
        .filter((x) => Number.isFinite(x.d))
        .sort((a, b) => a.d - b.d)
        .map((x) => x.b);
      if (!ports.length) return;
      waiting = [{ fleetId: f.id, shipName: ship.name, baseId: ports[0].id }];
    }
    // 需要の大きい小拠点へ航路が無い間は、既存航路への増強より新規航路を優先する
    // （主要港竣工船が主要港間航路へ吸収され続け、小拠点が永久に後回しになる防止）
    if (!needySmall.length) {
      for (const w of waiting) {
        const matching = routes.filter((ac) => ac.fromBaseId === w.baseId || ac.toBaseId === w.baseId);
        for (const route of matching) {
          const r = tp.assignShipToConvoyRoute(strategicState, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
          if (r.ok) return;
        }
      }
    }
    // 寄港地が一致しない場合は航路数によらず新規航路を許可する（永久待機防止）
    const routeCap = 4 + (allyShipTp.option === 'transport' ? Math.round(2 * allyShipTp.mag) : 0);
    if (routes.length >= routeCap && !needySmall.length) return;
    // 積出港は在庫のある主要港を優先し、空の港1小拠点から積み出さない・幽閉させない。
    // 待機船は全件順に試し、1隻の失敗で止まらないようにする。
    const originScore = (baseId) => {
      const b = (strategicState.bases || []).find((x) => x.id === baseId);
      if (!b) return -1;
      // 需要のある小拠点は積出港にしない（補給先から吸い出す逆転の防止。
      // 港拡張資材待ちの拠点も積出港にしない）
      if ((b.portLv || 0) <= 2 && (aiFrontPortNeed(strategicState, b) > 120
        || aiPortExpansionMaterialNeed(strategicState, b) > 0
        || aiAirRepairMaterialNeed(strategicState, b) > 0)) return -1;
      // 備蓄下限（上限12%・最大250）を超えて実際に積める量だけを数える
      // （空の主要港を積出港にして船を幽閉させない）
      const maxS = logi.getBaseMaxStock ? logi.getBaseMaxStock(b) : (b.maxStock || {});
      // アルミは積出可否の判定には数えない（修理部品だけの空の主要港から
      // 弾薬・糧食需要先へ航路を作って船を幽閉させない。部品は相乗りする）
      const loadable = ['ammo', 'food', 'cement', 'iron'].reduce((a, k) => {
        const reserve = Math.min(250, Math.round((maxS[k] || 0) * 0.12));
        return a + Math.max(0, (Number.isFinite(b[k]) ? b[k] : 0) - reserve);
      }, 0);
      return loadable > 0 ? ((b.portLv || 0) >= 2 ? 100000 : 0) + loadable : -1;
    };
    const orderedWaiting = waiting.slice().sort((a, b) => originScore(b.baseId) - originScore(a.baseId));
    // 資材待ち港に待機船しかいない場合のデッドロック回避: その船を
    // 主要港へ回航させる往復航路（往路は積まず、復路で資材を持ち帰る）
    if (needySmall.length && !orderedWaiting.some((w) => originScore(w.baseId) >= 0)) {
      for (const w of orderedWaiting) {
        const needyBase = (strategicState.bases || []).find((b) => b.id === w.baseId);
        if (!needyBase || aiPortExpansionMaterialNeed(strategicState, needyBase) <= 0) continue;
        const major = (strategicState.bases || [])
          .filter((b) => b.owner === side && b.id !== needyBase.id
            && b.isPort !== false && (b.portLv || 0) >= 2
            && ((b.cement || 0) > 250 || (b.iron || 0) > 250 || (b.aluminum || 0) > 120))
          .map((b) => ({ b, d: logi.calcNauticalMiles(needyBase.lat, needyBase.lon, b.lat, b.lon) }))
          .filter((x) => x.d >= 60 && x.d <= 2500)
          .sort((a, b) => a.d - b.d)[0]?.b;
        if (!major) continue;
        const r = tp.createConvoyRouteForShip(strategicState, { fleetId: w.fleetId,
          shipName: w.shipName, fromBaseId: needyBase.id, toBaseId: major.id,
          outboundResources: ['cement'], returnResources: ['cement', 'iron', 'aluminum', 'ammo', 'food'],
          oneWay: false });
        if (r?.ok !== false) return;
      }
    }
    for (const w of orderedWaiting) {
      const fromBase = (strategicState.bases || []).find((b) => b.id === w.baseId);
      if (!fromBase || originScore(w.baseId) < 0) continue;
      const ownPorts = (strategicState.bases || []).filter((b) => b.owner === side && b.id !== fromBase.id
        && b.isPort !== false && (b.portLv || 0) >= 1);
      if (!ownPorts.length) continue;
      // 宛先選定の距離は直線ではなく河川経路nmで測る（上海—重慶は河川984nm）。
      // 切り離す1隻で遡航できない河川港は距離無限大として候補から外れる。
      const wFleet = (strategicState.fleets || []).find((f) => f.id === w.fleetId);
      const wShip = (wFleet?.ships || []).find((sh) => !sh.sunk && sh.name === w.shipName);
      const distCache = new Map();
      const dist = (b) => {
        if (!distCache.has(b.id)) {
          let d;
          if (fromBase.riverPort || b.riverPort) {
            const leg = wShip && tp.planConvoyLeg
              ? tp.planConvoyLeg(strategicState, { ...wFleet, ships: [wShip] }, fromBase, b) : null;
            d = leg?.ok ? leg.nm : Infinity;
          } else {
            d = logi.calcNauticalMiles(fromBase.lat, fromBase.lon, b.lat, b.lon);
          }
          distCache.set(b.id, d);
        }
        return distCache.get(b.id);
      };
      // 戦時は需要の大きい前線港（港1含む）へ都度輸送（片道）。距離で割り、
      // 近い小拠点が遠い大拠点に常に負ける／空の島が最優先になる両極端を避ける。
      // 既に航路のある宛先への重複作成はしない。
      const arrivalOf = (b) => global.SolomonHistorical?.supplyArrivalRate?.(strategicState, side, b.id) ?? 1;
      // 天候第2段階: 荒天方面の宛先は優先度を軽く下げる（航路作成は止めない。
      // 到達率側の天候と重なるため係数は控えめにする）。
      const wxDestFactor = (b) => 0.85 + 0.15 * (aiWeatherAt(strategicState, b.lat, b.lon).navMul ?? 1);
      const frontPort = atWar ? ownPorts
        .map((b) => { const rate = arrivalOf(b); const portMat = aiPortExpansionMaterialNeed(strategicState, b); const repairMat = aiAirRepairMaterialNeed(strategicState, b); const needRaw = aiFrontPortNeed(strategicState, b) * (0.3 + 0.7 * rate); return { b, needRaw, portMat, repairMat, need: (needRaw + portMat + repairMat * 2) * wxDestFactor(b), d: dist(b), rate }; })
        .filter((x) => x.rate >= 0.15)
        .filter((x) => (x.needRaw > 120 || x.portMat > 0 || x.repairMat > 0) && x.d <= 2500 && (!routeDestIds.has(x.b.id) || (x.portMat > 0 && !matRouteDestIds.has(x.b.id)) || (x.repairMat > 0 && !repairRouteDestIds.has(x.b.id))))
        .sort((a, b) => (b.need / (1 + b.d / 900)) - (a.need / (1 + a.d / 900)))[0]?.b : null;
      if (frontPort) {
        const r = tp.createConvoyRouteForShip(strategicState, { fleetId: w.fleetId, shipName: w.shipName,
          fromBaseId: fromBase.id, toBaseId: frontPort.id,
          outboundResources: ['aluminum', 'iron', 'ammo', 'food', 'cement'], returnResources: [], oneWay: true });
        if (r?.ok !== false) return;
        continue;
      }
      // 輸送船融通の要請中は、こちら側（プレイヤー国）の港への航路を優先する
      const playerPorts = allyShipTp.option === 'transport'
        ? (strategicState.bases || []).filter((b) => b.owner === (strategicState.playerSide || 'JP')
          && b.isPort !== false && (b.portLv || 0) >= 2
          && dist(b) >= 300 && dist(b) <= 2500)
          .sort((a, b) => dist(a) - dist(b))
        : [];
      // 需要の大きい小拠点へは、主要港より先に定期航路を引いて建設資材・補給を
      // 運ぶ。港1→2拡張は現地在庫だけでは資材が足りず、輸送が来なければ
      // 着工できないため（平時の小拠点開発の足）。
      const smallDest = ownPorts
        .map((b) => { const rate = arrivalOf(b); const portMat = aiPortExpansionMaterialNeed(strategicState, b); const repairMat = aiAirRepairMaterialNeed(strategicState, b); const needRaw = aiFrontPortNeed(strategicState, b) * (0.3 + 0.7 * rate); return { b, needRaw, portMat, repairMat, need: (needRaw + portMat + repairMat * 2) * wxDestFactor(b), d: dist(b), rate }; })
        .filter((x) => x.rate >= 0.15)
        .filter((x) => (x.b.portLv || 0) <= 2 && x.d >= 120 && x.d <= 2500
          && (x.needRaw > 320 || x.portMat > 0 || x.repairMat > 0)
          && (!routeDestIds.has(x.b.id) || (x.portMat > 0 && !matRouteDestIds.has(x.b.id)) || (x.repairMat > 0 && !repairRouteDestIds.has(x.b.id))))
        .sort((a, b) => (b.need / (1 + b.d / 900)) - (a.need / (1 + a.d / 900)))[0]?.b;
      const dest = playerPorts[0] || smallDest
        || ownPorts.filter((b) => (b.portLv || 0) >= 3 && dist(b) >= 300 && dist(b) <= 2500)
          .sort((a, b) => dist(a) - dist(b))[0];
      if (!dest) continue;
      // 日本の港への航路は、相手国の産品を日本へ運ぶ向きにする。
      // 小拠点宛の復路では糧食等を持ち帰らない（補給先から吸い出す逆転の防止）。
      const toPlayer = dest.owner === (strategicState.playerSide || 'JP');
      const outbound = toPlayer
        ? (side === 'TH' ? ['food'] : side === 'MAN' ? ['ironOre', 'coal', 'food'] : ['food', 'ironOre'])
        : ['aluminum', 'iron', 'ammo', 'food', 'cement'];
      const inbound = toPlayer ? ['ammo', 'cement', 'aluminum', 'iron']
        : (dest.portLv || 0) <= 2 ? [] : ['ironOre', 'crudeOil', 'food'];
      const r = tp.createConvoyRouteForShip(strategicState, { fleetId: w.fleetId, shipName: w.shipName,
        fromBaseId: fromBase.id, toBaseId: dest.id,
        outboundResources: outbound, returnResources: inbound, oneWay: false });
      if (r?.ok !== false) return;
    }
  }

  // 徴用輸送船の確保（2026-12-20）: 輸送船を建造できない陣営でも、船腹から
  // 転換して保有目標まで確保する。建造可能陣営も、工廠が無い・目標に大きく
  // 足りない場合の補完として使う（造船側の目標判定と同じ数え方で二重確保を防ぐ）。
  function runAiRequisition(strategicState, side, atWar) {
    const econ = getEcon(), shipApi = global.SolomonShips;
    if (!econ?.startRequisitionedTransport || !shipApi) return 0;
    const transportRoles = ['LSV', 'APD', 'TP'];
    const countTransport = () => (strategicState.fleets || []).filter((f) => f.owner === side)
      .reduce((acc, f) => acc + (f.ships || [])
        .filter((sh) => !sh.sunk && transportRoles.includes(shipApi.SHIP_CLASSES[sh.classKey]?.role)).length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side
        && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length
      + (side === 'UK' ? (strategicState.ukOffmap?.queue || [])
        .filter((q) => q.kind === 'ship'
          && transportRoles.includes(shipApi.SHIP_CLASSES[q.classKey]?.role)).length : 0);
    let desired = atWar ? (['US', 'UK', 'JP', 'SU'].includes(side) ? 6 : 4) : 3;
    const allyShip = allyReq(strategicState, side, 'shipping');
    if (allyShip.option === 'transport') desired += Math.round(3 * allyShip.mag);
    // 英国は1940年以降、Empire型標準貨物船の新造枠を残すため徴用だけで
    // 目標を埋めない（徴用船は速く安いので、放っておくと標準船が永遠に
    // 発注されない。残りは本土枠の新造で埋まる）。
    if (side === 'UK' && atWar && (strategicState.eraYear || 1935) >= 1940) {
      desired = Math.max(3, desired - 2);
    }
    // 船腹を削り過ぎない下限: 初期船腹の25%を切る徴用はしない
    // （貿易・前線補給が止まるほど船を軍へ回さない）。
    const hist = global.SolomonHistorical;
    const cargoNow = strategicState.historical?.shipping?.[side]?.cargo || 0;
    const cargoFloor = (hist?.SHIPPING_BASE?.[side]?.cargo || 0) * 0.25;
    const tonnage = hist?.requisitionedTransportSpec?.(side)?.tonnage;
    if (!tonnage) return 0;
    // 転換港は港湾Lvの高い自軍港を優先（主要港で艤装し、配備側が小拠点へ運ぶ）
    const ports = (strategicState.bases || [])
      .filter((b) => b.owner === side && b.isPort !== false && !b.riverPort && (b.portLv || 0) >= 2)
      .sort((a, b) => (b.portLv || 0) - (a.portLv || 0));
    let started = 0;
    // 英国は開戦後、大型客船（徴用兵員輸送船）を優先して1隻確保する。
    // 高速・大容量だが船腹15,000トンと生涯6隻の貴重船のため、
    // 同時保有が無い場合だけ試み、失敗したら通常の徴用船へ進む。
    const linerSpec = side === 'UK' && atWar && (strategicState.eraYear || 1935) >= 1939
      ? hist?.requisitionedTransportSpec?.('UK', 'uk_hmt_liner_tp') : null;
    const linerHeld = linerSpec ? (strategicState.fleets || []).filter((f) => f.owner === side)
      .reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk && sh.classKey === 'uk_hmt_liner_tp').length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side && q.classKey === 'uk_hmt_liner_tp').length : 0;
    // 1回の輪番で最大2隻まで（船腹の急減と単艦艦隊の増殖を防ぐ）。
    // 下限判定は実際に引き出した合計トン数で行う（客船15,000tの後に
    // 通常船を続けると、隻数×通常トン数では過小評価になる）。
    // インド・海峡植民地沿岸徴用船（2026-12-26）: 英国AIは通常徴用が
    // 取れない場合の代替として、対象港でのみ同時2隻まで使う。輸送目標の
    // 数え方（countTransport）は共通で、二重に目標を確保しない。
    const coastalSpec = side === 'UK' && atWar
      ? hist?.requisitionedTransportSpec?.('UK', 'uk_india_coastal_tp') : null;
    const coastalHeld = coastalSpec ? (strategicState.fleets || []).filter((f) => f.owner === side)
      .reduce((acc, f) => acc + (f.ships || []).filter((sh) => !sh.sunk && sh.classKey === 'uk_india_coastal_tp').length, 0)
      + (strategicState.buildQueue || []).filter((q) => q.owner === side && q.classKey === 'uk_india_coastal_tp').length : 0;
    let coastalStarted = 0;
    const tryCoastal = () => {
      if (!coastalSpec || coastalHeld + coastalStarted >= 2) return false;
      if (cargoNow - spentTonnage - coastalSpec.tonnage < cargoFloor) return false;
      for (const port of ports.filter((b) => coastalSpec.allowedBaseIds?.includes(b.id))) {
        const r = econ.startRequisitionedTransport(strategicState, port, null, 'uk_india_coastal_tp');
        if (r.ok) {
          started++; coastalStarted++; spentTonnage += coastalSpec.tonnage;
          return true;
        }
      }
      return false;
    };
    let spentTonnage = 0;
    while (countTransport() < desired && started < 2) {
      const tryLiner = Boolean(linerSpec && linerHeld + started === 0
        && cargoNow - spentTonnage - linerSpec.tonnage >= cargoFloor);
      if (!tryLiner && cargoNow - spentTonnage - tonnage < cargoFloor) {
        // 通常船では船腹下限を切る場合でも、小型沿岸船なら入ることがある
        if (!tryCoastal()) break;
        continue;
      }
      let done = false;
      for (const port of ports) {
        const r = econ.startRequisitionedTransport(strategicState, port, null,
          tryLiner ? 'uk_hmt_liner_tp' : null);
        if (r.ok) {
          started++; done = true;
          spentTonnage += tryLiner ? linerSpec.tonnage : tonnage;
          break;
        }
      }
      if (!done && tryLiner && cargoNow - spentTonnage - tonnage >= cargoFloor) {
        // 客船が取れない（資材・乗員・上限）場合は通常船で埋める
        for (const port of ports) {
          const r = econ.startRequisitionedTransport(strategicState, port);
          if (r.ok) { started++; done = true; spentTonnage += tonnage; break; }
        }
      }
      if (!done) done = tryCoastal();
      if (!done) break;
    }
    return started;
  }

  // AI自発改装（2026-12-24 改装経路第3段階）: 1943年以降、自軍港湾Lv4以上に
  // 停泊中の艦へ汎用改装と短い変換改装（実工期120日以内）を緩やかに着工する。
  // 大改装レーン（2026-12-26）: 実工期121〜360日・minYear1943以降の
  // 変換改装（伊勢型航空戦艦化・千歳型軽空母化・最上型航空巡・摩耶型防空重巡等）
  // は同時1隻まで（全体同時2隻の内数）許可する。判定は preset.days では
  // なく見積もりの実工期 quote.days（ca_20cm_refit のように days 未定義で
  // 実工期180日の改装を短工期と誤判定しない）。大和型空母化900日は対象外。
  // minYear1943未満の戦前近代化改装は今回対象外（判断事項として記録）。
  // 米英豪AIは1942年から1942年中間対空増備（aa_1942）とレキシントン級
  // 専用1942年改装（lexington_aa_refit_1942）だけを自発施工する
  // （2026-12-25 判断1。中間増備がAIに施工されない既存課題への対応。
  // 日本側の中間増備 aa_defense は従来どおり1943年以降の候補に残る）。
  // 同時工事は1陣営2隻まで、1回の輪番評価（3ターン周期）で新規着工1隻まで。
  // 侵攻・河川封鎖・定期輸送・航路指定・積載のある艦隊（出撃予定）と
  // 重損傷艦は対象外。資材は改装後も費用の2倍以上が港に残る場合だけ使い、
  // 造船・修理を干上がらせない。敵陣営の着工はログに出さない
  // （情報公開範囲。同盟陣営のみ同盟国報告）。
  const AI_REFIT_MIN_YEAR = 1943;
  const AI_REFIT_MAX_CONCURRENT = 2;
  const AI_REFIT_MAX_DAYS = 120;
  const AI_REFIT_LARGE_MAX_DAYS = 360;
  const AI_REFIT_LARGE_MAX_CONCURRENT = 1;
  function runAiShipRefits(strategicState, side, logs = []) {
    const econ = getEcon(), shipApi = global.SolomonShips;
    if (!strategicState || !econ.quoteShipRefit || !econ.startShipRefit || !shipApi) return 0;
    const eraYear = strategicState.eraYear || 1935;
    // 1942年は米英豪の1942年中間対空増備とレキシントン級専用改装だけを許可する。
    const aa1942Only = eraYear === 1942 && ['US', 'UK', 'AU'].includes(side);
    if (eraYear < AI_REFIT_MIN_YEAR && !aa1942Only) return 0;
    const ownFleets = (strategicState.fleets || []).filter((f) => f.owner === side);
    // 同時工事は退避・増援待ち艦隊内の工事も数える（上限カウントと同じ
    // 艦隊集合。数えないと同時2隻の上限を超えて着工できる。監査2026-12-24）
    const refitShips = [...ownFleets,
      ...(strategicState.withdrawnFleets || []).filter((f) => f.owner === side),
      ...(strategicState.pendingReinforcements || []).map((r) => r?.fleet)
        .filter((f) => f && f.owner === side)]
      .flatMap((f) => (f.ships || []).filter((sh) => !sh.sunk && sh.refitJob));
    const inProgress = refitShips.length;
    if (inProgress >= AI_REFIT_MAX_CONCURRENT) return 0;
    // 大改装レーンの同時数は工事中の実工期（totalDays）で数える
    const isLargeRefit = (preset, days) => Boolean(preset?.convertMap)
      && (preset.minYear || 0) >= AI_REFIT_MIN_YEAR
      && days > AI_REFIT_MAX_DAYS && days <= AI_REFIT_LARGE_MAX_DAYS;
    const largeInProgress = refitShips.filter((sh) => {
      const preset = shipApi.REFIT_PRESETS[sh.refitJob.presetKey];
      return isLargeRefit(preset,
        sh.refitJob.totalDays ?? preset?.days ?? sh.refitJob.daysLeft ?? 0);
    }).length;
    const baseById = new Map((strategicState.bases || []).map((b) => [b.id, b]));
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const presetScore = (rk, preset) => (rk === 'aa_1944' ? 60
      : rk === 'aa_1943' ? 55
        : rk === 'lexington_aa_refit_1942' ? 54
          : rk === 'aa_1942' ? 52
          : rk === 'asw_upgrade' ? 50
            : preset.convertMap ? 58
              : rk === 'apd_transport' ? 30 : 20);
    const roleScore = (role) => (['BB', 'CV'].includes(role) ? 10
      : ['CA', 'CL', 'CVL'].includes(role) ? 8
        : ['DD', 'DE'].includes(role) ? 6 : 3);
    const candidates = [];
    ownFleets.forEach((f) => {
      if (!f.dockedBaseId || f.aiInvasionTargetId || f.aiRiverBlockade || f.ratTransport
        || routeFleetIds.has(f.id) || f.waypoints?.length
        || (f.troopLoad || []).length
        || Object.values(f.cargoLoad || {}).some((v) => (v || 0) > 0)) return;
      const base = baseById.get(f.dockedBaseId);
      if (!base || base.owner !== side || base.isPort === false
        || (base.portLv || 0) < 4 || base.groundBattle?.active) return;
      (f.ships || []).forEach((sh) => {
        if (sh.sunk || sh.refitJob || sh.repairJob
          || sh.pendingConvoyRouteId || sh.pendingDetach) return;
        const sc = shipApi.SHIP_CLASSES[sh.classKey];
        if (!sc || sc.riverine) return;
        if ((shipApi.getShipEffectiveStats?.(sh)?.severity || 0) >= 2) return;
        (sc.refitOptions || []).forEach((rk) => {
          if (aa1942Only && rk !== 'aa_1942' && rk !== 'lexington_aa_refit_1942') return;
          const preset = shipApi.REFIT_PRESETS[rk];
          if (!preset) return;
          const q = econ.quoteShipRefit(sh, rk, base, strategicState, { ownerSide: side });
          if (!q.ok) return;
          // 実工期で判定: 120日以内は通常レーン、121〜360日・minYear1943以降の
          // 変換改装だけ大改装レーン（同時1隻まで）。それ以外は対象外
          if (q.days > AI_REFIT_MAX_DAYS
            && !(isLargeRefit(preset, q.days)
              && largeInProgress < AI_REFIT_LARGE_MAX_CONCURRENT)) return;
          const reserveOk = ['iron', 'cement', 'ammo'].every((k) => (
            typeof base[k] !== 'number' || base[k] >= q.cost[k] * 3));
          if (!reserveOk) return;
          candidates.push({ fleet: f, ship: sh, base, presetKey: rk,
            score: presetScore(rk, preset) * 100 + roleScore(sc.role) });
        });
      });
    });
    candidates.sort((a, b) => b.score - a.score
      || String(a.ship.name).localeCompare(String(b.ship.name)));
    for (const cand of candidates) {
      const r = econ.startShipRefit(cand.ship, cand.presetKey, cand.base,
        strategicState, { ownerSide: side });
      if (!r.ok) continue;
      const playerSide = strategicState.playerSide || 'JP';
      if (global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState)) {
        logs.push(`【同盟国報告】${cand.base.short}にて${cand.ship.name}の「${r.label}」が開始されました（工期${r.days}日）。`);
      }
      return 1;
    }
    return 0;
  }

  // 封鎖第3段階: 孤立拠点の撤収判断（自軍AI）。
  // 到達率0.35以下・戦略価値の低い小拠点で備蓄も薄い場合、停泊中の
  // 輸送余力のある艦隊で守備の一部（残留守備を残す）を補給の通る港へ
  // 引き揚げる。本土・主要港・飛行場は撤収対象にしない。到着した撤収
  // 艦隊の入港・揚陸は毎ターン処理し、新規判断は輪番評価で間引く。
  function runAiIsolatedEvacuation(strategicState, side, logs = [], decide = true) {
    const logi = getLogi(), hist = global.SolomonHistorical;
    if (!strategicState || !logi) return 0;
    const turn = strategicState.currentTurn || 1;
    const playerSide = strategicState.playerSide || 'JP';
    const visible = side === playerSide || logi.isAlliedFaction?.(side, playerSide);
    let acted = 0;
    // 到着処理（毎ターン）: 撤収先圏内へ着いたら入港して揚陸する。
    // 部分揚陸・泊地作戦済みでは任務を保持して翌ターン再試行し、宛先喪失時は
    // 代替の自軍・同盟港へ振り替える。期限超過で任務を解く（2026-12-24監査）。
    (strategicState.fleets || []).forEach((fleet) => {
      const op = fleet?.aiEvacuation;
      if (!op || fleet.owner !== side) return;
      if (!(fleet.ships || []).some((sh) => !sh.sunk)) { fleet.aiEvacuation = null; return; }
      if (turn - (op.launchedTurn || turn) > 45) {
        fleet.aiEvacuation = null; fleet.waypoints = [];
        if (visible) logs.push(`【孤立拠点撤収】${fleet.short}の撤収は期限超過のため任務を解きました（乗船部隊は艦内に残ります）。`);
        return;
      }
      let dest = (strategicState.bases || []).find((b) => b.id === op.toId);
      const destFriendly = dest && (dest.owner === side || logi.isAlliedFaction?.(dest.owner, side));
      if (!destFriendly) {
        const alt = (strategicState.bases || [])
          .filter((b) => (b.owner === side || logi.isAlliedFaction?.(b.owner, side))
            && (b.portLv || 0) >= 1 && logi.canFleetDock(fleet, b).ok)
          .map((b) => ({ b, dist: logi.calcNauticalMiles(fleet.lat, fleet.lon, b.lat, b.lon) }))
          .sort((a, b2) => a.dist - b2.dist)[0]?.b;
        if (!alt) return; // 振替先が無ければ任務を保持して待つ
        if (visible) logs.push(`【孤立拠点撤収】撤収先を失ったため${fleet.short}は${alt.short}へ振り替えます。`);
        op.toId = alt.id; dest = alt;
      }
      if (logi.calcNauticalMiles(fleet.lat, fleet.lon, dest.lat, dest.lon) > 45) {
        if (!fleet.waypoints?.length && (fleet.fuel || 0) > 0) {
          fleet.dockedBaseId = null;
          fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
            [fleet.lat, fleet.lon], [dest.lat, dest.lon]) || [[dest.lat, dest.lon]];
        }
        return;
      }
      fleet.waypoints = [];
      fleet.dockedBaseId = dest.id; fleet.lat = dest.lat; fleet.lon = dest.lon;
      const r = logi.unloadFleetCargoToBase?.(fleet, dest, turn, strategicState);
      const remainingMen = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      if (remainingMen > 0) {
        // 部分揚陸・泊地作戦済み: 任務を保持し翌ターンに残りを降ろす
        if (visible && r?.ok) logs.push(`【孤立拠点撤収】${fleet.short}が${dest.short}へ一部揚陸しました（残り約${remainingMen}名は翌ターンに揚陸）。`);
        return;
      }
      if (visible && r?.ok) logs.push(`【孤立拠点撤収】${fleet.short}が${dest.short}へ到着し、撤収部隊を揚陸しました（${r.summaryText}）。`);
      fleet.aiEvacuation = null;
      acted += 1;
    });
    if (!decide || !hist?.seaSupplyArrival) return acted;
    if (!strategicState.aiEvacuationCooldown || typeof strategicState.aiEvacuationCooldown !== 'object') {
      strategicState.aiEvacuationCooldown = {};
    }
    const arrival = hist.seaSupplyArrival(strategicState, side);
    const rateOf = (b) => arrival?.byBase?.[b.id]?.rate ?? 1;
    const personality = aiPersonality(strategicState, side);
    // 維持固執（AI人間らしさ第1段階）: 資源・象徴拠点ほど撤収判断が遅れ、
    // 通常拠点では弱く効く。第2版水準を上限とし、閾値は0.18〜0.45に収める。
    const holdfastWeightOf = (b) => {
      const kind = aiBaseKindWeights(b, side);
      // 象徴固執パラメータ自体も重みに効かせる（監査2026-12-27）
      return Math.max(kind.resource, kind.prestige, kind.homeland * 0.8, 0.35)
        * (0.7 + 0.3 * Math.max(0, personality.prestige));
    };
    const evacThresholdOf = (b) => Math.max(0.18, Math.min(0.45,
      BLOCKADE_STAGE3.evacRateMax - personality.holdfast * 0.10 * holdfastWeightOf(b)
      - Math.max(0, personality.resource) * 0.03 * aiBaseKindWeights(b, side).resource));
    const routeFleetIds = new Set((strategicState.autoConvoys || [])
      .filter((ac) => ac.active || ac.suspended).map((ac) => ac.fleetId));
    const candidates = (strategicState.bases || [])
      .filter((b) => b.owner === side && (b.portLv || 0) >= 1 && (b.portLv || 0) <= 2
        && (b.airbaseLv || 0) <= 1 && !isHomelandTarget(b)
        && Object.values(b.industry || {}).reduce((a, v) => a + Math.max(0, v || 0), 0) < 6
        && rateOf(b) <= evacThresholdOf(b)
        && (strategicState.aiEvacuationCooldown[`${side}:${b.id}`] || 0) <= turn)
      .map((b) => ({ b, men: (b.groundUnits || [])
        .filter((u) => u.owner === side && !u.marching)
        .reduce((a, u) => a + Math.max(0, u.manpower || 0), 0), rate: rateOf(b) }))
      .filter((x) => x.men >= 800
        // 固執の弱い国は自国閾値を明確に下回れば早めに撤収し、強い国は
        // 閾値自体が低いため遅れる（第二条件で個性が死なない形。監査2026-12-27）
        && (x.rate <= Math.max(0.2, evacThresholdOf(x.b) - 0.1)
          || (x.b.ammo || 0) + (x.b.food || 0) < x.men * 0.08))
      .sort((a, b2) => a.rate - b2.rate);
    for (const { b: base, men } of candidates) {
      const dest = (strategicState.bases || [])
        .filter((d) => d.id !== base.id && (d.owner === side || logi.isAlliedFaction?.(d.owner, side))
          && (d.portLv || 0) >= 1 && rateOf(d) >= 0.6)
        .map((d) => ({ d, dist: logi.calcNauticalMiles(base.lat, base.lon, d.lat, d.lon) }))
        .filter((x) => x.dist <= 1500)
        .sort((a, b2) => a.dist - b2.dist)[0]?.d;
      if (!dest) continue;
      const fleet = (strategicState.fleets || []).find((f) => f.owner === side
        && f.dockedBaseId === base.id && !f.aiInvasionTargetId && !f.aiRiverBlockade
        && !f.ratTransport && !f.aiEvacuation && !routeFleetIds.has(f.id)
        && (f.fuel || 0) >= (f.maxFuel || 1000) * 0.35
        && (f.ships || []).some((sh) => !sh.sunk)
        && !(f.ships || []).some((sh) => !sh.sunk && (sh.repairJob || sh.refitJob))
        && logi.canFleetDock(f, dest).ok
        && (logi.getFleetCargoCapacity?.(f)?.maxTroops || 0)
          - (f.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0) >= 400);
      if (!fleet) continue;
      const room = (logi.getFleetCargoCapacity(fleet).maxTroops || 0)
        - (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      // 残留守備も固執する国・拠点ほど厚くする（0.12〜0.45、上限付き）
      const garrisonFrac = Math.max(0.12, Math.min(0.45,
        0.25 + personality.holdfast * 0.15 * holdfastWeightOf(base)));
      const garrison = Math.max(400, Math.round(men * garrisonFrac));
      const evacMen = Math.min(room, men - garrison);
      if (evacMen < 400) continue;
      const groundSnapshot = JSON.stringify(base.groundUnits || []);
      const troopSnapshot = JSON.stringify(fleet.troopLoad || []);
      const aboardBefore = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      const units = (base.groundUnits || [])
        .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0)
        .sort((a, b2) => (b2.manpower || 0) - (a.manpower || 0));
      const loadIds = [];
      let left = evacMen;
      for (const u of units) {
        if (left <= 0) break;
        const take = Math.min(left, u.manpower || 0);
        const detachment = splitDetachment(u, take, turn, 'evac');
        if (!detachment) continue;
        if (!detachment.whole) base.groundUnits.push(detachment.unit);
        loadIds.push(detachment.unit.id);
        left -= detachment.unit.manpower || 0;
      }
      if (!loadIds.length) continue;
      const loaded = logi.loadCargoAndTroopsToFleet(fleet, base, null, loadIds);
      const aboardTotal = (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
      const aboard = aboardTotal - aboardBefore;
      if (!loaded.ok || aboard < 400) {
        // 部分失敗は分割・乗船を巻き戻し、短い再判断間隔を置く
        // （分割が進み続ける・部隊が滞留するのを防ぐ。2026-12-24監査）
        base.groundUnits = JSON.parse(groundSnapshot);
        fleet.troopLoad = JSON.parse(troopSnapshot);
        strategicState.aiEvacuationCooldown[`${side}:${base.id}`] = turn + 3;
        continue;
      }
      fleet.aiEvacuation = { fromId: base.id, toId: dest.id, launchedTurn: turn };
      fleet.dockedBaseId = null;
      fleet.waypoints = global.SolomonSeaRoute?.buildSeaWaypoints(
        [fleet.lat, fleet.lon], [dest.lat, dest.lon]) || [[dest.lat, dest.lon]];
      strategicState.aiEvacuationCooldown[`${side}:${base.id}`] = turn + BLOCKADE_STAGE3.evacCooldownTurns;
      if (visible) {
        logs.push(`【孤立拠点撤収】${logi.ownerLabel?.(side) || side}は補給の細った${base.short}から守備約${aboard}名を${fleet.short}で${dest.short}へ引き揚げます（残留守備は維持）。`);
      }
      return acted + 1;
    }
    return acted;
  }

  // 封鎖第3段階: AIの鼠輸送。孤立しつつある自軍拠点へ、入港中の高速艦隊で
  // 弾薬・糧食を運ぶ。1陣営同時1任務、クールダウンつき。敵AIの実施は
  // ログに出さない（積載・宛先は敵情報のため）。
  function runAiRatTransport(strategicState, side, logs = []) {
    const logi = getLogi(), hist = global.SolomonHistorical;
    if (!strategicState || !logi?.startRatTransport || !hist?.seaSupplyArrival) return 0;
    const turn = strategicState.currentTurn || 1;
    if ((strategicState.fleets || []).some((f) => f.owner === side && f.ratTransport)) return 0;
    if (!strategicState.aiRatCooldown || typeof strategicState.aiRatCooldown !== 'object') {
      strategicState.aiRatCooldown = {};
    }
    if ((strategicState.aiRatCooldown[side] || 0) > turn) return 0;
    const arrival = hist.seaSupplyArrival(strategicState, side);
    const targets = (strategicState.bases || [])
      .filter((b) => b.owner === side && (b.portLv || 0) >= 1
        && (arrival?.byBase?.[b.id]?.rate ?? 1) <= BLOCKADE_STAGE3.ratRateMax)
      .map((b) => {
        const men = friendlyMenAt(b, side);
        const air = Object.values(b.airUnits || {}).reduce((a, c) => a + Math.max(0, c || 0), 0);
        const need = Math.max(0, 400 - (b.ammo || 0)) + Math.max(0, 400 - (b.food || 0));
        return { b, men, air, need, rate: arrival.byBase[b.id].rate };
      })
      .filter((x) => (x.men >= 500 || x.air > 0) && x.need >= 100)
      .sort((a, b2) => (b2.need - a.need) || (a.rate - b2.rate));
    if (!targets.length) return 0;
    const fleets = (strategicState.fleets || []).filter((f) => f.owner === side
      && f.dockedBaseId && !f.aiInvasionTargetId && !f.aiRiverBlockade && !f.aiEvacuation
      && (f.fuel || 0) >= (f.maxFuel || 1000) * 0.5);
    for (const { b: target, rate } of targets) {
      for (const fleet of fleets) {
        const quote = logi.ratTransportQuote(strategicState, fleet, target.id, { arrivalRate: rate });
        if (!quote.ok) continue;
        const r = logi.startRatTransport(strategicState, fleet, target.id);
        if (!r.ok) continue;
        strategicState.aiRatCooldown[side] = turn + 6;
        const playerSide = strategicState.playerSide || 'JP';
        if (side === playerSide || logi.isAlliedFaction?.(side, playerSide)) logs.push(r.summary);
        return 1;
      }
    }
    return 0;
  }

  function processStrategicAITurn(strategicState, logs = []) {
    const logi = getLogi();
    if (!strategicState || strategicState.mode !== 'strategic') return logs;

    const playerSide = strategicState.playerSide || 'JP';
    const turn = strategicState.currentTurn || 1;
    const eraYear = strategicState.eraYear || 1935;
    const eraMonth = strategicState.eraMonth || 1;
    const aiFactions = (logi.ALL_FACTIONS || []).filter((code) => code !== playerSide);

    // 学習（第2段階）: 自軍損害・戦訓取得の増加を検出して記録する
    observeAiLearning(strategicState);
    // 疲労・士気（第3段階）: 作戦継続率と勝敗カウンタから更新する
    observeAiCondition(strategicState);
    // 全滅艦隊の任務終了処理（第1段階残課題＋監査2026-12-27）:
    // 生存艦のない艦隊の任務と航路を解き、侵攻は失敗学習と再準備期間へ
    // 反映し、鼠輸送は姿勢を復元し、海上全滅時は積載部隊・貨物を喪失とする。
    (strategicState.fleets || []).forEach((f) => {
      if (!f || (f.ships || []).some((sh) => !sh.sunk)) return;
      const hadMission = Boolean(f.aiInvasionTargetId || f.aiRiverBlockade
        || f.ratTransport || f.aiEvacuation);
      if (f.aiInvasionTargetId && f.owner !== playerSide) {
        if (!strategicState.aiInvasionCooldown) strategicState.aiInvasionCooldown = {};
        strategicState.aiInvasionCooldown[f.owner] = turn + INVASION_COOLDOWN_TURNS.failure;
        recordAiLearning(strategicState, f.owner, 'failure', 1);
        if (f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide)) {
          logs.push(`【侵攻作戦】${logi.ownerLabel?.(f.owner) || f.owner}の${f.short}は全滅し、作戦は失敗に終わりました（次作戦まで再準備期間）。`);
        }
      }
      if (f.ratTransport) {
        if (logi.cancelRatTransport) logi.cancelRatTransport(f);
        else {
          f.mission = f.ratTransport.prevMission || 'patrol';
          f.speedMode = f.ratTransport.prevSpeedMode || 'cruise';
          f.stance = f.ratTransport.prevStance || 'cautious';
          f.ratTransport = null;
        }
      }
      f.aiInvasion = null; f.aiInvasionTargetId = null;
      f.aiRiverBlockade = null; f.aiEvacuation = null;
      delete f.aiRescueTargetId;
      f.waypoints = [];
      if (hadMission && !f.dockedBaseId) {
        f.troopLoad = []; f.cargoLoad = {}; f.equipmentCargo = {};
        delete f.airStandingOrder;
      }
    });

    aiFactions.forEach((side, idx) => {
      // 情報公開範囲第3段階: 交戦中のAI陣営も索敵圏内の非友好拠点を
      // intelへ記録し、以後の判断は推定ビューだけを使う
      ensureAiBaseIntel(strategicState, side, eraYear, eraMonth);
      // 河川港第3段階3a: 混成艦隊を侵攻処理の前に分離し、海洋艦を
      // 同ターンの侵攻・通常運用へ解放する（プレイヤー艦隊は対象外）
      runAiRiverineFleetSeparation(strategicState, side, logs);
      // 封鎖第3段階: 撤収到着は毎ターン、新規の撤収・鼠輸送判断は輪番評価
      runAiIsolatedEvacuation(strategicState, side, logs, (turn + idx) % 3 === 0);
      if ((turn + idx) % 3 === 0) runAiRatTransport(strategicState, side, logs);
      runAiInvasion(strategicState, side, eraYear, eraMonth, logs);
      // 河川港第3段階3b: 遡航封鎖ミッション（分離後の河川側が同ターンに出撃可）
      runAiRiverBlockade(strategicState, side, eraYear, eraMonth, logs);
      runAiAllyLandOffensive(strategicState, side, eraYear, eraMonth, logs);
      runAiLandOffensive(strategicState, side, eraYear, eraMonth, logs);
      // 3ターン周期の輪番評価（全陣営の負荷分散）
      if ((turn + idx) % 3 !== 0) return;

      const doctrine = AI_FACTION_DOCTRINES[side] || AI_FACTION_DOCTRINES.UK;
      const atWar = isFactionAtWarWithAnyone(side, eraYear, eraMonth);
      const isMobilizing = atWar || eraYear >= (doctrine.mobilizationYear || 1939);
      // プレイヤーと同盟関係にある陣営（満州国等）は動員ゲートを免除して産業AIを回す。
      // 1935〜36年に満州の産業が完全停止するのを解消する。敵・中立の平時ゲートは維持し、
      // 軍事生産の発注ゲート（isMobilizing）は従来どおりとする。
      const alliedWithPlayer = Boolean(global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState));
      const industryActive = isMobilizing || alliedWithPlayer;

      // 輸入・供与補充は平時から細く続く（動員前でも減耗のみにしない）
      const importRes = runImportedReplenishment(strategicState, side);
      if (importRes?.aidConsumed > 0) {
        const summary = global.SolomonHistorical?.allyRequestSummary?.(strategicState, side);
        logs.push(`【同盟国支援】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}への航空機・装備供与のため、工作機械${importRes.aidConsumed}を供与しました（今月の供与 ${summary?.aidUsed ?? importRes.aidConsumed}／上限${summary?.aidCapMonthly ?? '-'}）。上限は外交画面で変更できます。`);
      } else if (importRes?.reason === 'aidCap') {
        const rec = global.SolomonHistorical?.ensureAllyRequest?.(strategicState, side);
        const monthKey = eraYear * 12 + eraMonth;
        if (rec && rec.aidCapNotifiedMonth !== monthKey) {
          rec.aidCapNotifiedMonth = monthKey;
          logs.push(`【同盟国支援】${global.SolomonHistorical?.allyPartnerLabel?.(side) || side}への供与は、今月の支援上限に達したため止まっています。外交画面で上限を上げると再開します。`);
        }
      }
      // 動員前でも既存プールの配備は行う。発注は動員後（または交戦中）のみ。
      runAiMilitaryProduction(strategicState, side, atWar, isMobilizing);
      runAiAbstractProduction(strategicState, side, atWar, isMobilizing);
      // 徴用は配備の直前（抽象生産で増えた船腹を即座に削らない順序）
      if (isMobilizing || alliedWithPlayer) runAiRequisition(strategicState, side, atWar);
      runAiTransportAssignment(strategicState, side, atWar);
      if (industryActive) {
        runAiIndustry(strategicState, side, eraYear, logs);
        runAiShipbuilding(strategicState, side, doctrine, atWar);
      } else if (side === 'UK') {
        // 平時も本土枠の東洋向け建造だけは細く続く（現地建造は動員後）。
        runAiShipbuilding(strategicState, side, doctrine, atWar, true);
      }
      // 自発改装は艦隊運用の前に着工し、着工した艦隊を同ターンに出撃させない
      runAiShipRefits(strategicState, side, logs);
      runAiFleetOperations(strategicState, side, doctrine, atWar, eraYear, eraMonth);
    });

    return logs;
  }

  global.SolomonStrategicAI = {
    processStrategicAITurn,
    runAiAbstractProduction, runAiTransportAssignment, runAiRequisition, aiFrontPortNeed, aiAirRepairMaterialNeed, aiAbstractTargetRatio,
    aiPortExpansionMaterialNeed, runAiIndustry,
    runImportedReplenishment,
    importSupplyFactor,
    importBlockadeInfo,
    runAiInvasion, invasionSupplyCutInfo, runAiIsolatedEvacuation, runAiRatTransport,
    runAiFleetOperations, fleetHasRiverineShips, runAiRiverineFleetSeparation,
    mergeDockedSingleTransports, autoDockNearbyAiFleets,
    runAiRiverBlockade, riverBlockadeEdges, runAiShipbuilding, runAiShipRefits,
    runAiAllyLandOffensive,
    runAiLandOffensive,
    estimatedEnemyBase, estimatedEnemyFleetContacts,
    aiPersonality, aiEstimateBiasMul, aiWeightedPick, aiReactionGate, aiBaseKindWeights,
    recordAiLearning, observeAiLearning, normalizeAiLearningEntry, AI_LEARNING_CAPS,
    recordAiMorale, observeAiCondition, normalizeAiConditionEntry, aiActivityRatio,
    AI_FACTION_DOCTRINES, AI_PERSONALITY_KEYS,
    INVASION_BALANCE,
    UK_OFFMAP, ensureUkOffmap, ukOffmapEra, ukOffmapSummary, processUkOffmap,
    startUkOffmapJob, ukOffmapArrivalPort, ukOffmapOrderCost,
    ukOffmapMerchantIron,
    isUkLocalShipClass, isUkHeavyGroundCategory,
    ensureUsEmergency, startUsEmergencyMerchantJob, processUsEmergencyShipbuilding,
    usEmergencySummary, usEmergencyBuildingCount
  };
})(window);