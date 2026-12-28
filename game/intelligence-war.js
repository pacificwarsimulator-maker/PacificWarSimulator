// 諜報戦システム第1段階「暗号解読の相手別化」（2026-12-28）
// 設計: docs/intelligence-war-design-2026-12-28.md ほか考証3文書。
// 核: 真値を買う仕組みにしない。成果は既存intel帯への誤差縮小・鮮度更新・
// 方面帯の作戦予告に限定し、敵の真の目標・編成・在庫は記録・表示しない。
// 解読状態は観測者×相手×系統（作戦/補助・商船/外交）の2値で持つ。
// コードブック方式は「コードブック復元度×乱数表剥離度」、機械暗号は
// 「方式解析度／日鍵攻略度」に読み替える。実効解読度=2値の積/100。
(function (global) {
  const ALL = () => global.SolomonConstants?.ALL_FACTIONS
    || ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU'];
  const STREAMS = ['ops', 'aux', 'dip'];
  const STREAM_LABELS = { ops: '作戦', aux: '補助・商船', dip: '外交' };
  // 暗号方式: 日本軍系はコードブック＋乱数表、米英独伊等は機械暗号中心。
  const CIPHER_SYSTEM = {
    JP: 'codebook', MAN: 'codebook', TH: 'codebook', CN: 'codebook', CCP: 'codebook',
    US: 'machine', UK: 'machine', DE: 'machine', IT: 'machine', FR: 'machine',
    SU: 'machine', AU: 'machine', NL: 'machine'
  };
  // 方式は系統で異なる: 日本外交は機械式（Purple）、英米補助はコードブック系。
  function cipherSystemOf(target, stream) {
    if (target === 'JP' && stream === 'dip') return 'machine';
    if (['US', 'UK'].includes(target) && stream === 'aux') return 'codebook';
    if (target === 'SU') return 'machine'; // ワンタイムパッドを機械側の低上限で抽象化
    return CIPHER_SYSTEM[target] || 'codebook';
  }
  const AGENCY_COST = [0, 200, 450, 800, 1350, 2000]; // 配属熟練工（新通貨なし）
  const AGENCY_SLOTS = [0, 1, 1, 2, 3, 4]; // 任務枠（実行は第2段階）
  const AGENCY_MAX = { JP: 5, US: 5, UK: 5, NL: 3, AU: 4, IT: 4, DE: 5, CN: 4, CCP: 3, MAN: 2, TH: 2, FR: 4, SU: 5 };
  const FACTION_LABELS = { JP: '日本', US: '米国', UK: '英国', NL: '蘭印', AU: '豪州', IT: 'イタリア', DE: 'ドイツ', CN: '中国', CCP: '中国共産党軍', MAN: '満州国軍', TH: 'タイ', FR: 'フランス', SU: 'ソ連' };
  const INITIAL_AGENCY = { JP: 2, US: 2, UK: 3, NL: 1, AU: 1, IT: 2, DE: 3, CN: 1, CCP: 1, MAN: 0, TH: 0, FR: 2, SU: 2 };
  const DEFAULT_PRIORITY = { JP: ['US'], US: ['JP'], UK: ['DE'], DE: ['UK'], IT: ['UK'], CN: ['JP'], CCP: ['JP'], SU: ['DE'], AU: ['JP'], NL: ['JP'], FR: ['DE'], TH: ['UK'], MAN: ['SU'] };
  const OBSERVER_STRENGTH = { US: 0.95, UK: 0.95, DE: 0.78, JP: 0.55, SU: 0.6, CN: 0.5, IT: 0.58, FR: 0.62, AU: 0.68, NL: 0.42, TH: 0.3, MAN: 0.25, CCP: 0.35 };
  // 上限カーブ（歴史考証の推奨値）。アンカー間は線形補間。
  // 米→日作戦は1942年45（ミッドウェーは好条件の例外で平均ではない）、
  // 日→米作戦は1942年SIGABA配備で上限自体が下がる、英→独はShark盲目期、
  // 独→英米船団はNaval Cypher No.5導入で急落する非単調カーブ。
  const CAP_OVERRIDES = {
    // アンカー年は小数で月を表す（1942.45=1942年6月頃）。方式交代は段差。
    'US>JP': { ops: [[1935, 5], [1940.7, 10], [1941.95, 15], [1942.45, 40], [1942.95, 52], [1943.5, 75], [1944.5, 88], [1948, 90]],
      aux: [[1935, 10], [1941.95, 35], [1942.7, 55], [1943.5, 80], [1944.5, 90], [1948, 92]],
      dip: [[1935, 15], [1940.7, 55], [1941.5, 70], [1943.5, 80], [1944.5, 85], [1948, 85]] },
    'JP>US': { ops: [[1935, 10], [1940.5, 14], [1941.95, 16], [1942.3, 12], [1948, 12]],
      aux: [[1935, 15], [1940.5, 25], [1941.95, 35], [1942.5, 40], [1943.5, 45], [1948, 45]],
      dip: [[1935, 8], [1941.95, 12], [1944.5, 15], [1948, 15]] },
    'UK>DE': { ops: [[1935, 5], [1940.5, 25], [1941.5, 70], [1942.08, 70], [1942.2, 35], [1942.95, 35], [1943.3, 80], [1944.5, 92], [1948, 92]],
      aux: [[1935, 10], [1940.5, 40], [1941.5, 70], [1942.2, 55], [1942.95, 55], [1943.3, 85], [1944.5, 92], [1948, 92]],
      dip: [[1935, 15], [1940.5, 45], [1942.5, 60], [1944.5, 80], [1948, 80]] },
    'UK>IT': { ops: [[1935, 8], [1940.5, 35], [1941.25, 70], [1942.5, 75], [1943.5, 60], [1948, 55]],
      aux: [[1935, 10], [1940.5, 40], [1941.25, 70], [1942.5, 75], [1943.5, 65], [1948, 60]],
      dip: [[1935, 12], [1941.5, 45], [1944.5, 60], [1948, 60]] },
    'DE>UK': { ops: [[1935, 8], [1940.5, 20], [1941.5, 25], [1942.5, 30], [1943.45, 30], [1943.6, 20], [1944.5, 18], [1948, 18]],
      aux: [[1935, 15], [1940.5, 45], [1941.9, 65], [1942.5, 75], [1943.45, 75], [1943.6, 30], [1944.5, 15], [1948, 15]],
      dip: [[1935, 10], [1941.5, 25], [1944.5, 30], [1948, 30]] },
    'DE>US': { ops: [[1935, 5], [1941.95, 12], [1942.5, 15], [1944.5, 12], [1948, 12]],
      aux: [[1935, 15], [1941.9, 50], [1942.5, 70], [1943.45, 70], [1943.6, 30], [1944.5, 20], [1948, 20]],
      dip: [[1935, 10], [1941.5, 20], [1944.5, 25], [1948, 25]] },
    'IT>UK': { ops: [[1935, 8], [1940.5, 25], [1941.5, 30], [1942.5, 32], [1943.5, 22], [1948, 20]],
      aux: [[1935, 15], [1940.5, 45], [1941.5, 65], [1942.5, 60], [1943.5, 35], [1948, 30]],
      dip: [[1935, 10], [1941.5, 25], [1944.5, 30], [1948, 30]] },
    'CN>JP': { ops: [[1935, 8], [1937.5, 15], [1941.95, 20], [1944.5, 25], [1948, 25]],
      aux: [[1935, 10], [1941.95, 28], [1944.5, 35], [1948, 35]],
      dip: [[1935, 15], [1941.95, 35], [1944.5, 45], [1948, 45]] },
    'JP>CN': { ops: [[1935, 20], [1937.5, 35], [1941.95, 45], [1944.5, 50], [1948, 50]],
      aux: [[1935, 20], [1941.95, 45], [1944.5, 55], [1948, 55]],
      dip: [[1935, 25], [1941.95, 50], [1944.5, 60], [1948, 60]] },
    'AU>JP': { ops: [[1935, 5], [1941.95, 12], [1942.5, 25], [1943.5, 40], [1944.5, 45], [1948, 48]],
      aux: [[1935, 8], [1941.95, 25], [1942.5, 40], [1944.5, 55], [1948, 58]],
      dip: [[1935, 8], [1941.95, 25], [1944.5, 40], [1948, 40]] },
    'UK>JP': { ops: [[1935, 8], [1941.95, 18], [1942.5, 32], [1943.5, 52], [1944.5, 60], [1948, 62]],
      aux: [[1935, 12], [1941.95, 32], [1942.5, 48], [1944.5, 70], [1948, 72]],
      dip: [[1935, 20], [1941.95, 45], [1944.5, 60], [1948, 60]] },
    'JP>UK': { ops: [[1935, 8], [1941.95, 15], [1942.5, 18], [1944.5, 20], [1948, 20]],
      aux: [[1935, 15], [1941.95, 32], [1942.5, 42], [1944.5, 45], [1948, 45]],
      dip: [[1935, 10], [1941.95, 20], [1944.5, 25], [1948, 25]] },
    'SU>DE': { ops: [[1935, 8], [1941.5, 20], [1942.5, 28], [1944.5, 40], [1948, 42]],
      aux: [[1935, 10], [1941.5, 25], [1944.5, 40], [1948, 42]],
      dip: [[1935, 12], [1941.5, 28], [1944.5, 40], [1948, 40]] }
  };  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  const anchorAt = (anchors, year) => {
    const y = Number.isFinite(year) ? year : 1935;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i][0]) {
        const [y0, v0] = anchors[i - 1], [y1, v1] = anchors[i];
        return v0 + (v1 - v0) * (y - y0) / Math.max(0.01, y1 - y0);
      }
    }
    return anchors[anchors.length - 1][1];
  };
  function cryptoCap(observer, target, stream, year) {
    const ov = CAP_OVERRIDES[`${observer}>${target}`]?.[stream];
    if (ov) return anchorAt(ov, year);
    const strength = OBSERVER_STRENGTH[observer] ?? 0.4;
    const streamMax = { ops: 68, aux: 74, dip: 62 }[stream] || 60;
    // 汎用カーブ: 年代で緩やかに開く。機械暗号相手の作戦系統は頭打ちが低い。
    const era = anchorAt([[1935, 0.22], [1939, 0.38], [1941, 0.52], [1942, 0.66], [1943, 0.82], [1944, 0.95], [1948, 1]], year);
    let cap = streamMax * strength * era;
    if (stream === 'ops' && CIPHER_SYSTEM[target] === 'machine') cap = Math.min(cap, 18);
    if (target === 'SU') cap = Math.min(cap, stream === 'ops' ? 12 : 25);
    if (observer === 'SU') cap = Math.min(cap, 42);
    if (['TH', 'NL', 'MAN'].includes(observer)) cap = Math.min(cap, 20);
    return cap;
  }
  const effOf = (e) => clamp((e?.a || 0) * (e?.b || 0) / 100, 0, 100);
  function stageOf(level) {
    return level >= 80 ? 4 : level >= 60 ? 3 : level >= 40 ? 2 : level >= 20 ? 1 : 0;
  }
  const STAGE_LABELS = ['未解読', '通信量解析', '部分解読', '作戦解読', '詳細解読'];
  function defaultEntry(observer, target, stream, year) {
    // 初期値は上限の約55%（1935年開始では低く、1941年開始では相応に開いている）。
    const eff = cryptoCap(observer, target, stream, year) * 0.45;
    const v = Math.sqrt(Math.max(0, eff) * 100);
    return { a: Math.round(v * 10) / 10, b: Math.round(v * 10) / 10 };
  }
  function normalizeEntry(raw, observer, target, stream, year) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultEntry(observer, target, stream, year);
    const e = { a: clamp(Number(raw.a), 0, 100), b: clamp(Number(raw.b), 0, 100) };
    const cap = cryptoCap(observer, target, stream, year);
    if (effOf(e) > cap && e.a > 0) e.b = Math.min(e.b, cap * 100 / e.a);
    return e;
  }
  function ensureIntelligence(state) {
    if (!state || typeof state !== 'object') return null;
    const year = Number.isFinite(state.eraYear) ? state.eraYear : 1935;
    if (!state.intelligence || typeof state.intelligence !== 'object' || Array.isArray(state.intelligence)) {
      state.intelligence = {};
    }
    const intel = state.intelligence;
    if (!intel.agencies || typeof intel.agencies !== 'object') intel.agencies = {};
    if (!intel.crypto || typeof intel.crypto !== 'object') intel.crypto = {};
    if (!intel.defense || typeof intel.defense !== 'object') intel.defense = {};
    if (!intel.warnedTurn || typeof intel.warnedTurn !== 'object') intel.warnedTurn = {};
    ALL().forEach((side) => {
      const ag = intel.agencies[side];
      if (!ag || typeof ag !== 'object' || Array.isArray(ag)) {
        const lv = Math.min(INITIAL_AGENCY[side] ?? 1, AGENCY_MAX[side] ?? 5);
        const pool0 = state.historical?.mobilization?.[side];
        const paid0 = pool0 ? Math.min(AGENCY_COST[lv], Math.max(0, pool0.skilled || 0)) : 0;
        if (pool0) pool0.skilled = Math.max(0, (pool0.skilled || 0) - paid0);
        intel.agencies[side] = { level: lv, assigned: AGENCY_COST[lv], paid: paid0,
          lastChangeTurn: -999, priority: [...(DEFAULT_PRIORITY[side] || [])] };
      } else {
        ag.level = Math.max(0, Math.min(AGENCY_MAX[side] ?? 5, Math.floor(Number(ag.level)) || 0));
        ag.assigned = AGENCY_COST[ag.level];
        // 旧形式（paidなし）は初期配属分を未払いとみなし、払い戻しで湧かないようにする
        const initCost = AGENCY_COST[Math.min(INITIAL_AGENCY[side] ?? 1, AGENCY_MAX[side] ?? 5)];
        ag.paid = Number.isFinite(ag.paid) ? clamp(Number(ag.paid), 0, ag.assigned)
          : Math.max(0, ag.assigned - initCost);
        ag.lastChangeTurn = Number.isFinite(ag.lastChangeTurn)
          ? Math.min(Math.floor(ag.lastChangeTurn), state.currentTurn || 1) : -999;
        ag.priority = Array.isArray(ag.priority)
          ? [...new Set(ag.priority.filter((x) => ALL().includes(x) && x !== side))].slice(0, 2)
          : [...(DEFAULT_PRIORITY[side] || [])];
      }
      const defRaw = intel.defense[side];
      const curTurn = state.currentTurn || 1;
      const defDef = {
        additiveFreq: side === 'JP' ? 30 : 22, lastAdditiveTurn: -999,
        lastCodebookTurn: -999, lastDefenseTurn: -999,
        machineCoverage: year >= 1942 ? (side === 'UK' || side === 'DE' ? 0.7 : side === 'US' ? 0.6 : 0.5)
          : year >= 1939 ? 0.35 : 0.2,
        keyStrict: 1, auxFreq: 30, lastAuxTurn: -999, alert: 0, coordPenaltyUntil: 0
      };
      if (!defRaw || typeof defRaw !== 'object' || Array.isArray(defRaw)) {
        intel.defense[side] = { ...defDef };
      } else {
        const def = defRaw;
        const turnOf = (v) => Number.isFinite(v) ? Math.min(Math.floor(v), curTurn) : -999;
        def.additiveFreq = clamp(Number(def.additiveFreq) || defDef.additiveFreq, 8, 60);
        def.lastAdditiveTurn = turnOf(def.lastAdditiveTurn);
        def.lastCodebookTurn = turnOf(def.lastCodebookTurn);
        def.lastDefenseTurn = turnOf(def.lastDefenseTurn);
        def.machineCoverage = Number.isFinite(def.machineCoverage)
          ? clamp(Number(def.machineCoverage), 0, 1) : defDef.machineCoverage;
        def.keyStrict = Number.isFinite(def.keyStrict)
          ? Math.max(0, Math.min(2, Math.floor(Number(def.keyStrict)))) : 1;
        def.auxFreq = clamp(Number(def.auxFreq) || 30, 8, 60);
        def.lastAuxTurn = turnOf(def.lastAuxTurn);
        def.alert = clamp(Number(def.alert), 0, 100);
        def.coordPenaltyUntil = Math.max(0, Math.floor(Number(def.coordPenaltyUntil)) || 0);
      }
      if (!intel.crypto[side] || typeof intel.crypto[side] !== 'object') intel.crypto[side] = {};
      ALL().forEach((target) => {
        if (target === side) { delete intel.crypto[side][target]; return; }
        if (!intel.crypto[side][target] || typeof intel.crypto[side][target] !== 'object') intel.crypto[side][target] = {};
        STREAMS.forEach((stream) => {
          intel.crypto[side][target][stream] = normalizeEntry(
            intel.crypto[side][target][stream], side, target, stream, year);
        });
      });
    });
    ALL().forEach((side) => {
      Object.keys(intel.crypto[side] || {}).forEach((t) => {
        if (!ALL().includes(t) || t === side) delete intel.crypto[side][t];
        else Object.keys(intel.crypto[side][t] || {}).forEach((st) => {
          if (!STREAMS.includes(st)) delete intel.crypto[side][t][st];
        });
      });
    });
    Object.keys(intel.warnedTurn).forEach((k) => {
      if (!ALL().includes(k) || !Number.isFinite(intel.warnedTurn[k])) delete intel.warnedTurn[k];
      else intel.warnedTurn[k] = Math.min(Math.floor(intel.warnedTurn[k]), state.currentTurn || 1);
    });
    intel.lastProcessedTurn = Number.isFinite(intel.lastProcessedTurn)
      ? Math.min(Math.floor(intel.lastProcessedTurn), state.currentTurn || 1) : 0;
    // 未知陣営の残骸を残さない（旧セーブ・改竄対策）
    [intel.agencies, intel.crypto, intel.defense].forEach((obj) => {
      Object.keys(obj).forEach((k) => { if (!ALL().includes(k)) delete obj[k]; });
    });
    return intel;
  }
  function cryptoEntry(state, observer, target, stream = 'ops') {
    const intel = ensureIntelligence(state);
    return intel?.crypto?.[observer]?.[target]?.[stream] || { a: 0, b: 0 };
  }
  function cryptoLevel(state, observer, target, stream = 'ops') {
    if (!state || !observer || !target || observer === target) return 0;
    const e = state.intelligence?.crypto?.[observer]?.[target]?.[stream]
      || cryptoEntry(state, observer, target, stream);
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    return Math.min(effOf(e), cryptoCap(observer, target, stream, year));
  }
  // 推定誤差へ効く総合解読度。作戦系統を主とし、補助・外交は割引して効く。
  function estimateCryptoLevel(state, observer, target) {
    if (!state || !observer || !target || observer === target) return null;
    if (!state.intelligence) ensureIntelligence(state);
    return Math.max(
      cryptoLevel(state, observer, target, 'ops'),
      cryptoLevel(state, observer, target, 'aux') * 0.5,
      cryptoLevel(state, observer, target, 'dip') * 0.25);
  }
  const skilledPool = (state, side) => state?.historical?.mobilization?.[side] || null;
  function setAgencyLevel(state, side, level) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const ag = intel.agencies[side];
    const lv = Math.max(0, Math.min(AGENCY_MAX[side] ?? 5, Math.floor(Number(level)) || 0));
    if (lv === ag.level) return { ok: false, reason: lv >= (AGENCY_MAX[side] ?? 5)
      ? 'この陣営の機関はこれ以上拡大できません。' : '現在の機関レベルと同じです。' };
    const turn = state.currentTurn || 1;
    if (lv > ag.level && turn - (ag.lastChangeTurn ?? -999) < 10) {
      return { ok: false, reason: '機関の拡充には編成期間が必要です（前回の変更から10ターン）。' };
    }
    const need = AGENCY_COST[lv] - ag.assigned;
    const pool = skilledPool(state, side);
    if (need > 0 && !pool) return { ok: false, reason: '熟練工プールが確認できないため配属できません。' };
    if (need > 0 && (pool.skilled || 0) < need) {
      return { ok: false, reason: `熟練工が不足しています（追加配属に${need}名必要、未配属${Math.round(pool.skilled || 0)}名）。` };
    }
    if (pool && need > 0) { pool.skilled -= need; ag.paid = (ag.paid || 0) + need; }
    if (pool && need < 0) {
      const refund = Math.min(-need, ag.paid || 0);
      pool.skilled = (pool.skilled || 0) + refund; ag.paid = (ag.paid || 0) - refund;
    }
    ag.level = lv; ag.assigned = AGENCY_COST[lv]; ag.lastChangeTurn = turn;
    return { ok: true, level: lv, assigned: ag.assigned };
  }
  function setPriority(state, side, target) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side) || !ALL().includes(target) || side === target) {
      return { ok: false, reason: '優先対象が不正です。' };
    }
    if (allied(side, target)) return { ok: false, reason: '同盟相手は優先指定できません。' };
    const ag = intel.agencies[side];
    let removed = null;
    if (ag.priority.includes(target)) ag.priority = ag.priority.filter((x) => x !== target);
    else {
      if (ag.priority.length >= 2) removed = ag.priority[0];
      ag.priority = [...ag.priority, target].slice(-2);
    }
    return { ok: true, priority: [...ag.priority], removed };
  }
  // 守り側操作。方式で操作が変わる（冊子の物理管理か、日鍵運用と方式秘匿か）。
  function defenseAction(state, side, action) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const turn = state.currentTurn || 1;
    const def = intel.defense[side];
    const system = CIPHER_SYSTEM[side];
    const cut = (streams, aMul, bMul, onlySystem = null) => {
      ALL().forEach((obs) => {
        if (obs === side) return;
        streams.forEach((stream) => {
          if (onlySystem && cipherSystemOf(side, stream) !== onlySystem) return;
          const e = intel.crypto[obs]?.[side]?.[stream];
          if (e) { e.a *= aMul; e.b *= bMul; }
        });
      });
    };
    const paySkilled = (cost, label) => {
      const pool = skilledPool(state, side);
      if (!pool) return `${label}に熟練工${cost}名が必要です（プール未確認）。`;
      if ((pool.skilled || 0) < cost) return `${label}に熟練工${cost}名が必要です。`;
      pool.skilled -= cost; return null;
    };
    const commonCd = () => turn - (def.lastDefenseTurn ?? -999) < 6
      ? '通信保安の変更は配布・周知に時間がかかります（前回から6ターン）。' : null;
    if (action === 'additive') {
      if (system !== 'codebook') return { ok: false, reason: 'この陣営は機械暗号中心のため乱数表交換はありません。' };
      if (turn - def.lastAdditiveTurn < 6) return { ok: false, reason: '乱数表は最近交換したばかりです（配布が追いつきません）。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(40, '乱数表の印刷・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(STREAMS, 1, 0.55, 'codebook'); // 復元度は残るため回復は速い（JN-25dの形）
      def.lastAdditiveTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 2;
      return { ok: true, message: '乱数表を交換しました。敵の剥離は進み直しになりますが、コードブック知識までは消えません。' };
    }
    if (action === 'codebook') {
      if (system !== 'codebook') return { ok: false, reason: 'この陣営は機械暗号中心のためコードブック改訂はありません。' };
      if (turn - def.lastCodebookTurn < 40) return { ok: false, reason: 'コードブック改訂は印刷・配布に時間がかかります（前回から間隔が必要です）。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(300, 'コードブック改訂・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(STREAMS, 0.4, 0.6, 'codebook'); // 配布完了まで旧版併用のため下がりきらない
      def.lastCodebookTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 4;
      return { ok: true, message: 'コードブックを改訂しました。配布完了まで旧版併用のため、効果は段階的に出ます。' };
    }
    if (action === 'machine') {
      if (system !== 'machine') return { ok: false, reason: 'この陣営はコードブック方式のため暗号機配備はありません。' };
      if (def.machineCoverage >= 0.95) return { ok: false, reason: '暗号機はほぼ全軍へ配備済みです。' };
      if (turn - (def.lastDefenseTurn ?? -999) < 20) return { ok: false, reason: '暗号機の増産・配備には期間が必要です（前回から20ターン）。' };
      const payErr = paySkilled(250, '暗号機の増産・配備'); if (payErr) return { ok: false, reason: payErr };
      def.machineCoverage = Math.min(0.95, def.machineCoverage + 0.15);
      def.lastDefenseTurn = turn;
      return { ok: true, message: `暗号機の配備範囲を広げました（配備率${Math.round(def.machineCoverage * 100)}%）。` };
    }
    if (action === 'keyStrict') {
      if (system !== 'machine') return { ok: false, reason: '日鍵管理は機械暗号の操作です。' };
      def.keyStrict = (def.keyStrict + 1) % 3;
      return { ok: true, message: `日鍵管理を「${['緩い', '標準', '厳格'][def.keyStrict]}」にしました。厳格なほど解読されにくく、連携の手間は増えます。` };
    }
    if (action === 'auxUpdate') {
      if (turn - def.lastAuxTurn < 8) return { ok: false, reason: '補助系統は最近更新したばかりです。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(30, '補助暗号の更新・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(['aux'], 1, 0.55);
      def.lastAuxTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 1;
      return { ok: true, message: '商船・気象などの補助暗号を更新しました。輸送航路や航空活動が読まれにくくなります。' };
    }
    if (action === 'freq') {
      if (system !== 'codebook') return { ok: false, reason: '交換間隔はコードブック方式の方針です。' };
      // 交換頻度の方針（コードブック方式）。頻繁な交換は配布不足から再使用を招く。
      def.additiveFreq = def.additiveFreq <= 14 ? 30 : def.additiveFreq <= 22 ? 12 : 20;
      return { ok: true, message: `乱数表の交換間隔を約${def.additiveFreq * 3}日ごとにしました。` };
    }
    return { ok: false, reason: '不明な操作です。' };
  }
  const atWar = (state, a, b) => {
    const logi = global.SolomonLogistics;
    if (logi?.areFactionsAtWar) return logi.areFactionsAtWar(a, b, state.eraYear || 1935, state.eraMonth || 1);
    return false;
  };
  const allied = (a, b) => Boolean(global.SolomonLogistics?.isAlliedFaction?.(a, b));
  const aliveFleet = (f) => (f.ships || []).some((sh) => !sh.sunk);
  const atSeaFleet = (f) => !f.dockedBaseId && aliveFleet(f);
  function trafficFactor(state, target) {
    const fleets = (state.fleets || []).filter((f) => f.owner === target && aliveFleet(f));
    const emitting = fleets.filter((f) => atSeaFleet(f) && f.radioSilence === false).length;
    const silent = fleets.filter((f) => atSeaFleet(f) && f.radioSilence !== false).length;
    // 無線封止は傍受材料を大きく減らす（既得の予告は消えない）
    return clamp(0.5 + emitting / 14 + silent / 60 + fleets.length / 120, 0.5, 1.45);
  }
  function processIntelligenceTurn(state, logs, playerSide) {
    const intel = ensureIntelligence(state);
    if (!intel) return [];
    const out = Array.isArray(logs) ? logs : [];
    const turn = state.currentTurn || 1;
    if (intel.lastProcessedTurn === turn) return out;
    intel.lastProcessedTurn = turn;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    // AI機関の成長（プレイヤーは手動）。熟練工プールを枯らさない範囲で上げる。
    ALL().forEach((side) => {
      if (side === playerSide) return;
      const targetLv = Math.min(AGENCY_MAX[side] ?? 5, (INITIAL_AGENCY[side] ?? 1)
        + (year >= 1942 ? 2 : year >= 1939 ? 1 : 0));
      const ag = intel.agencies[side];
      const hasBase = (state.bases || []).some((b) => b.owner === side);
      const warTargets = ALL().filter((t) => t !== side && !allied(side, t) && atWar(state, side, t));
      // AI優先は交戦相手へ寄せる
      if (warTargets.length && !ag.priority.some((t) => warTargets.includes(t))) {
        ag.priority = [warTargets[0], ...ag.priority.filter((t) => !allied(side, t))].slice(0, 2);
      }
      if (hasBase && ag.level < targetLv) {
        const pool = skilledPool(state, side);
        const need = AGENCY_COST[ag.level + 1] - ag.assigned;
        if (pool && (pool.skilled || 0) > need * 4) setAgencyLevel(state, side, ag.level + 1);
      }
    });
    // 守り側の自動運用（AI・プレイヤー共通の定期交換。プレイヤーの手動操作は別枠）
    ALL().forEach((side) => {
      const def = intel.defense[side];
      const system = CIPHER_SYSTEM[side];
      if (def.lastAdditiveTurn < 0) def.lastAdditiveTurn = turn;
      if (def.lastAuxTurn < 0) def.lastAuxTurn = turn;
      if (system === 'codebook' && turn - def.lastAdditiveTurn >= def.additiveFreq) {
        const before = playerSide && playerSide !== side
          ? cryptoLevel(state, playerSide, side, 'ops') : 0;
        defenseAction(state, side, 'additive');
        if (before >= 40) out.push(`【暗号】${FACTION_LABELS[side] || side}の通信様式が変わった兆候があります。解読の進みが鈍る見込みです。`);
      }
      if (turn - def.lastAuxTurn >= def.auxFreq) defenseAction(state, side, 'auxUpdate');
      // 警戒が高いAIはコードブック改訂を前倒しする（使いすぎるとバレる）
      if (side !== playerSide && system === 'codebook' && def.alert >= 70
        && turn - def.lastCodebookTurn >= 40) {
        if (defenseAction(state, side, 'codebook').ok) def.alert = 25;
      }
      def.alert = Math.max(0, def.alert - 0.35);
    });
    // 解読成長。乱数は消費しない（決定的）。
    ALL().forEach((observer) => {
      const ag = intel.agencies[observer];
      let agencyMul = [0.25, 0.55, 0.8, 1, 1.25, 1.5][ag.level] || 0.25;
      // 通信保安変更の連携不利と日鍵厳格さの手間は自軍の情報処理へ跳ね返る
      if ((intel.defense[observer].coordPenaltyUntil || 0) >= turn) agencyMul *= 0.75;
      if (CIPHER_SYSTEM[observer] === 'machine') agencyMul *= [1.05, 1, 0.9][intel.defense[observer].keyStrict];
      const techMul = 1 + clamp(state.factions?.[observer]?.techBonuses?.sigintBonus || 0, 0, 0.3) * 2;
      ALL().forEach((target) => {
        if (target === observer || allied(observer, target)) return;
        const war = atWar(state, observer, target);
        const warMul = war ? 1 : 0.3;
        const priorityMul = ag.priority.includes(target) ? 1.6 : 0.65;
        const traffic = trafficFactor(state, target);
        const def = intel.defense[target];
        const antiMul = 1 - clamp(state.factions?.[target]?.techBonuses?.antiSigintBonus || 0, 0, 0.4) * 0.8;
        STREAMS.forEach((stream) => {
          const e = intel.crypto[observer][target][stream];
          const cap = cryptoCap(observer, target, stream, year);
          // 守りの効き: 機械配備・日鍵厳格さは日鍵攻略（b）を、交換間隔の長さは
          // 深度（乱数表再使用）として剥離（b）を速める。
          let guardMul = antiMul;
          if (cipherSystemOf(target, stream) === 'machine') {
            guardMul *= (1 - def.machineCoverage * 0.45) * [1.15, 1, 0.72][def.keyStrict];
          } else {
            // 交換間隔が長いほど深度が溜まり剥離が速い。短い間隔は配布費用で払う
            guardMul *= clamp(Math.max(10, def.additiveFreq) / 30, 0.65, 1.35);
          }
          const base = agencyMul * techMul * warMul * priorityMul * traffic * guardMul;
          const streamMul = stream === 'dip' ? 0.8 : stream === 'aux' ? 1.35 : 1;
          const capDamp = clamp(1 - effOf(e) / (cap * 1.25 + 12), 0.12, 1);
          e.a = clamp(e.a + 0.30 * base * streamMul * capDamp * (1 - e.a / 130), 0, 100);
          e.b = clamp(e.b + 2.0 * base * streamMul * capDamp * (0.45 + e.a / 70) * (1 - e.b / 130), 0, 100);
          // 上限超過（方式交代で上限が下がった場合）は日鍵・剥離側から落とす。
          // 復元知識（a）は残るため、上限が戻れば回復は速い。
          if (effOf(e) > cap && e.a > 0) e.b = Math.min(e.b, cap * 100 / e.a);
        });
        // 警戒: 高解読度で交戦中だと漏洩の疑いが少しずつ積む
        const ops = cryptoLevel(state, observer, target, 'ops');
        if (war && ops >= 40) intel.defense[target].alert = clamp(intel.defense[target].alert + (ops - 35) / 25, 0, 100);
      });
    });
    // 段階効果: 作戦予告（帯のみ）と既存intel鮮度更新。真値は出さない。
    // 鮮度更新はAI・プレイヤー共通（判断入力の非対称を作らない）。
    ALL().forEach((observer) => {
      ALL().forEach((target) => {
        if (target === observer || allied(observer, target)) return;
        if (cryptoLevel(state, observer, target, 'ops') < 60) return;
        (state.bases || []).forEach((b) => {
          if (b.owner !== target) return;
          const snap = b.intel?.[observer];
          if (!snap?.everInspected) return;
          // 既に観測済みの項目だけ鮮度を保つ。未観測項目を「無い」と確定させない
          ['lastTurn', 'estSupplyTurn', 'estAirTurn', 'estBerthedTurn', 'observedTurn'].forEach((k) => {
            if ((snap[k] || 0) > 0 && snap[k] < turn - 1) snap[k] = turn - 1;
          });
        });
      });
    });
    if (playerSide) {
      ALL().forEach((target) => {
        if (target === playerSide || allied(playerSide, target) || !atWar(state, playerSide, target)) return;
        const ops = cryptoLevel(state, playerSide, target, 'ops');
        const aux = cryptoLevel(state, playerSide, target, 'aux');
        const stage = stageOf(ops);
        const last = intel.warnedTurn[target] || 0;
        const moving = (state.fleets || []).filter((f) => f.owner === target && atSeaFleet(f));
        if (!moving.length || turn - last < 8) return;
        const name = FACTION_LABELS[target] || target;
        if (stage >= 1) {
          intel.warnedTurn[target] = turn;
          const scale = moving.length >= 6 ? '複数の艦隊' : moving.length >= 3 ? '艦隊群' : '艦隊';
          const detail = stage >= 3
            ? `${scale}の作戦活動の兆候を捉えました（目標は候補の幅があり、時期は数ターン以内の見込みです）。`
            : stage >= 2 ? `${scale}の集結・出撃の兆候があります（方面は絞り切れていません）。`
              : '通信量の増加から、艦隊活動の活発化が推定されます。';
          out.push(`【暗号解読・${STAGE_LABELS[stage]}】${name}の${detail}`);
        } else if (aux >= 40) {
          // 補助・商船系統の実益（日本担当の対米でも到達可能）
          intel.warnedTurn[target] = turn;
          out.push(`【暗号解読・補助系統】${name}の輸送船団・航空活動の兆候を捉えました（航路と時刻は帯の推定です）。`);
        }
      });
    }
    return out;
  }
  function summaryFor(state, side) {
    if (!ALL().includes(side)) return null;
    const intel = ensureIntelligence(state);
    if (!intel) return null;
    const ag = intel.agencies[side];
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    const rows = ALL().filter((t) => t !== side && !allied(side, t)).map((target) => ({
      target,
      system: CIPHER_SYSTEM[target],
      priority: ag.priority.includes(target),
      streams: STREAMS.map((stream) => {
        const e = intel.crypto[side][target][stream];
        const level = effOf(e);
        return { stream, label: STREAM_LABELS[stream], a: e.a, b: e.b, level,
          cap: cryptoCap(side, target, stream, year), stage: STAGE_LABELS[stageOf(level)] };
      })
    })).sort((x, y) => Math.max(...y.streams.map((s) => s.level)) - Math.max(...x.streams.map((s) => s.level)));
    return { level: ag.level, maxLevel: AGENCY_MAX[side] ?? 5, assigned: ag.assigned, slots: AGENCY_SLOTS[ag.level],
      priority: [...ag.priority], defense: { ...intel.defense[side] },
      system: CIPHER_SYSTEM[side], rows };
  }
  global.SolomonIntelligence = {
    STREAMS, STREAM_LABELS, CIPHER_SYSTEM, AGENCY_COST, AGENCY_SLOTS, AGENCY_MAX, STAGE_LABELS, cipherSystemOf,
    cryptoCap, ensureIntelligence, cryptoLevel, estimateCryptoLevel, stageOf,
    setAgencyLevel, setPriority, defenseAction, processIntelligenceTurn, summaryFor
  };
})(window);
