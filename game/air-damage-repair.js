// 航空機の損傷・修理（駐機機・艦載機・空戦帰還機・廃棄枠）:
// game/logistics.js から切り出し（2026-12-30 巨大ファイル分割）。
// 読み込み順: logistics.js の前、両ページ（index.html / strategic.html）。
// logistics 側は読み込み時の分割代入で同一参照を受け取り、従来の公開API名
// （SolomonLogistics.applyParkedAirDamage 等）を維持する（本ファイルの同梱が
// 欠けると logistics 自体が読み込めないため、push時の同梱確認が必須）。
// 依存は isAlliedFaction（SolomonLogistics 経由で呼び出し時解決）と、
// 既定引数の拠点一覧（旧 `baseList = bases` は logistics の bases と同一参照を
// 呼び出し時に引く形へ置換。省略時の対象は従来と同一）。
// logistics 未読込での単独使用は想定しない（既定引数は空扱いになり、
// isAlliedFaction 到達時に例外になる。全読み込み経路で logistics を読む）。
// ロジック自体は上記既定引数2か所を除き切り出し前と逐語同一で、
// 動作・バランスは不変。廃棄機の保留リスト（pendingAirScrap）は本モジュールが
// 唯一の保持先で、take/export/import 経由でのみ出し入れする。
(function(global) {
  const isAlliedFaction = (a, b) => global.SolomonLogistics.isAlliedFaction(a, b);

  // === 駐機機の損傷・修理（2026-12-27 案A分割型） ===
  // 現行の駐機撃破率 p を撃破0.65p・損傷1.05pへ分ける。修理中機は
  // base.airRepairQueue へ移し、airUnits は稼働機のみに保つ。これにより
  // 発進・直掩・移送・推定表示は現行経路のまま損傷機を除外し、
  // airReadiness（稼働率）とも二重計上にならない。修理中機の再攻撃は
  // 項目2（影響率0.4）で別途判定する。
  // 駐機損傷の内訳は小破50%（修理1ターン・アルミ1）／中破35%
  // （修理2〜4ターン・アルミ3＋鉄鋼2）／廃棄15%（破片・火災で修理不能。
  // 2026-12-28 基地損傷廃棄枠）。整備能力は同時修理 2＋飛行場Lv 機、小破優先。
  // 表示名は小破・中破（内部severityは light/heavy のままセーブ互換）。
  // 部品は着手時に消費し、不足時は着手待ち（容量は他の機へ回す）。
  // 新規損傷には fresh 刻印を付け、直後のターン開始では点検・搬入のみで
  // 修理を進めない（即時解決の艦砲射撃で小破のダウンタイムが0になる
  // 非対称の是正。2026-12-28）。刻印は最初の修理進行で外れる。
  const AIR_REPAIR_BALANCE = Object.freeze({
    killShare: 0.65, damageShare: 1.05,
    // 基地帰還損傷の内訳（2026-12-28）: 小破60%／中破30%／廃棄10%。
    // 陸上基地は整備場・後送・部品取りで延命できるため艦上15%より低い。
    lightShare: 0.60, heavyShare: 0.30, scrapShare: 0.10,
    // 駐機被害の内訳: 小破50%／中破35%／廃棄15%（破片・火災で重く寄る。
    // 甲板火災25%よりは低い）。直後不可1.70p不変、永久損失は約0.81p。
    parkedLightShare: 0.50, parkedHeavyShare: 0.35, parkedScrapShare: 0.15,
    lightTurns: 1, heavyTurnsMin: 2, heavyTurnsMax: 4,
    lightCost: Object.freeze({ aluminum: 1 }),
    heavyCost: Object.freeze({ aluminum: 3, iron: 2 }),
    capacityBase: 2,
    // 1拠点の修理キュー総量上限（改竄・破損セーブ対策。拠点収容上限は
    // 最大でも飛行場Lv5×24=120機のため、通常プレイでは到達しない。
    // 上限がないと機種×小破中破×残りターン×着手の組合せで数百万機まで
    // 膨らみ、修理進行の個別機展開が毎ターン数秒かかる。監査2026-12-27）
    queueMaxTotal: 2000,
    // 修理中機の再攻撃影響率（2027-01-01 残り項目2）: 格納庫・掩体内の
    // 機体も被害を受け得るが、稼働機と同率にすると損傷→再損傷で永久損失が
    // 二重に重くなるため、駐機・甲板火災とも稼働機の4割の影響率で判定する。
    // 影響を受けた小破は中破へ、中破は廃棄へ悪化する（搭乗員は乗っていない）。
    queueDamageFactor: 0.4
  });
  // 基地帰還・駐機の廃棄率差（2027-01-01 残り項目9）: 飛行場Lv3を中央
  // （現行値どおり）とし、Lvが低いほど整備・後送能力が低く廃棄が増え、
  // 高いほど減る。修理部品（アルミ＋鉄鋼）在庫がほぼ枯渇した拠点は
  // 補給遮断の帰結として部品取り・廃棄が増える。艦上帰還・甲板火災は対象外。
  // 小破・中破は残余を比例配分し、内訳合計1を保つ（直後不可は不変）。
  function baseScrapShares(base, lightShare, heavyShare, scrapShare) {
    const lv = Math.min(5, Math.max(0, Math.floor(Number(base?.airbaseLv)) || 0));
    let factor = 1 + (3 - lv) * 0.12;
    const partsStock = Math.max(0, Number(base?.aluminum) || 0) + Math.max(0, Number(base?.iron) || 0);
    if (partsStock <= 2) factor *= 1.4;
    if (factor === 1) return { light: lightShare, heavy: heavyShare, scrap: scrapShare };
    const scrap = Math.min(0.35, Math.max(0.03, scrapShare * factor));
    const rest = (1 - scrap) / Math.max(0.01, lightShare + heavyShare);
    return { light: lightShare * rest, heavy: heavyShare * rest, scrap };
  }
  // 修理キューの所有者（2027-01-01 残り項目3・12）: 同盟・使用権基地へ
  // 着陸した損傷機は着陸先所有者の保有にならず、元の所有者を保持する。
  // 追加項目 owner / awaitingReturn のみで旧セーブ互換（欠落＝保持者所有）。
  const validQueueOwner = (v) => {
    if (typeof v !== 'string' || !/^[A-Z]{2,3}$/.test(v)) return null;
    const factions = global.SolomonConstants?.ALL_FACTIONS;
    return !factions || factions.includes(v) ? v : null;
  };
  const queueOwnerOf = (e, holderOwner = null) => validQueueOwner(e?.owner) || holderOwner;
  // 保持者と異なる所有者の修理中機数を所有者別に数える（保有集計の帰属是正用）。
  function foreignAirRepairCountByOwner(holder, holderOwner = null) {
    const out = {};
    (Array.isArray(holder?.airRepairQueue) ? holder.airRepairQueue : []).forEach((e) => {
      const owner = queueOwnerOf(e, holderOwner);
      if (!owner || owner === holderOwner) return;
      out[owner] = (out[owner] || 0) + airCountOf(e?.count);
    });
    return out;
  }
  const airRepairCostOf = (severity) => (severity === 'heavy' ? AIR_REPAIR_BALANCE.heavyCost : AIR_REPAIR_BALANCE.lightCost);
  const airRepairCapacityOf = (base) => AIR_REPAIR_BALANCE.capacityBase + Math.max(0, Math.floor(Number(base?.airbaseLv) || 0));
  // 修理部品の目標在庫（2026-12-27 部品供給監査）。飛行場Lv2以上、または
  // 部品待ちの損傷機がいる拠点は、軍需工場が無くてもアルミ60・鉄鋼40を
  // 目標に自動輸送（鉄道自動配分・前線補給・AI定期輸送）の需要先になる。
  // 消費は反復空襲下でも1拠点あたりアルミ約3/鉄鋼約1.3毎ターン程度のため、
  // 目標まで補えば数十ターン分の緩衝になる。目標で頭打ちにして過剰輸送を防ぐ。
  const AIR_REPAIR_PARTS_TARGET = Object.freeze({ aluminum: 60, iron: 40 });
  const airRepairWaitingCount = (base) => (Array.isArray(base?.airRepairQueue) ? base.airRepairQueue : [])
    .reduce((a, e) => a + (e && e.started !== true ? Math.min(AIR_REPAIR_BALANCE.queueMaxTotal,
      Math.max(0, Math.floor(Number(e.count)) || 0)) : 0), 0);
  function airRepairPartsNeed(base) {
    const waiting = airRepairWaitingCount(base);
    const eligible = Boolean(base) && ((Math.floor(Number(base.airbaseLv)) || 0) >= 2 || waiting > 0);
    if (!eligible) return { aluminum: 0, iron: 0, waiting, eligible: false };
    const deficit = (k) => Math.max(0, AIR_REPAIR_PARTS_TARGET[k]
      - (Number.isFinite(Number(base[k])) ? Math.max(0, Number(base[k])) : 0));
    return { aluminum: deficit('aluminum'), iron: deficit('iron'), waiting, eligible: true };
  }

  // 修理キューの正規化（旧セーブ欠落・異常値・改竄対策）。同一
  // （機種・小破中破・残りターン・着手済み）は集約し、空なら項目自体を消す。
  function normalizeAirRepairQueue(base, opts = null) {
    const queueMaxTotal = Math.max(1, Math.floor(Number(opts?.queueMaxTotal)) || AIR_REPAIR_BALANCE.queueMaxTotal);
    const heavyTurnsMin = Math.max(1, Math.floor(Number(opts?.heavyTurnsMin)) || AIR_REPAIR_BALANCE.heavyTurnsMin);
    const heavyTurnsMax = Math.max(heavyTurnsMin, Math.floor(Number(opts?.heavyTurnsMax)) || AIR_REPAIR_BALANCE.heavyTurnsMax);
    if (!base || typeof base !== 'object') return [];
    const raw = Array.isArray(base.airRepairQueue) ? base.airRepairQueue : [];
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    const merged = new Map();
    let total = 0;
    for (const e of raw.slice(0, 20000)) {
      if (total >= queueMaxTotal) break;
      if (!e || typeof e !== 'object' || typeof e.key !== 'string') continue;
      // '__proto__' 等の継承プロパティを機種と誤認しない
      if (types && !Object.hasOwn(types, e.key)) continue;
      const severity = e.severity === 'heavy' ? 'heavy' : 'light';
      const maxTurns = severity === 'heavy' ? heavyTurnsMax : AIR_REPAIR_BALANCE.lightTurns;
      // 異常な残りターンは最速復帰へ寄せず最大値へ寄せる（負数・0・非数値・小数）
      const rawTurns = Number(e.turnsLeft);
      let turnsLeft = Number.isFinite(rawTurns) && rawTurns > 0
        ? Math.min(maxTurns, Math.max(1, Math.ceil(rawTurns))) : maxTurns;
      // 1項目だけでなくキュー総量にも上限を掛ける（監査2026-12-27）
      const count = Math.min(queueMaxTotal - total,
        Math.max(0, Math.floor(Number(e.count)) || 0));
      if (count <= 0) continue;
      total += count;
      // started 整合（監査2026-12-27）: 通常経路で生じない組合せは部品消費を
      // 回避できない側へ倒す。小破は着手ターンに完了するので着手済みで残らず、
      // 中破は着手時に1ターン進むため残り4の着手済み・残り1の未着手は生じない。
      let started = e.started === true && (e.severity === 'light' || e.severity === 'heavy');
      const shipTransferred = e.shipTransferred === true;
      const fresh = e.fresh === true;
      const entryOwner = queueOwnerOf(e, null);
      const awaitingReturn = e.awaitingReturn === true && Boolean(entryOwner);
      if (fresh && !(shipTransferred && severity === 'light')) started = false;
      else if (severity === 'light' && !shipTransferred) started = false;
      else if (started && turnsLeft >= heavyTurnsMax) started = false;
      else if (!started && turnsLeft < heavyTurnsMin) turnsLeft = heavyTurnsMin;
      // 帰還待ちは修理完了時のみ生じる（着手済み・残り1・freshなし）。
      // 不整合な改竄値は通常の修理中へ戻し、修理・部品を飛ばさせない
      // （監査2027-01-01）。
      const awaitingOk = awaitingReturn && started && turnsLeft === 1 && !fresh;
      const id = `${e.key}|${severity}|${turnsLeft}|${started ? 1 : 0}|${shipTransferred ? 1 : 0}|${fresh ? 1 : 0}|${entryOwner || ''}|${awaitingOk ? 1 : 0}`;
      const cur = merged.get(id) || { key: e.key, severity, turnsLeft, count: 0, started, ...(shipTransferred ? { shipTransferred: true } : {}), ...(fresh ? { fresh: true } : {}), ...(entryOwner ? { owner: entryOwner } : {}), ...(awaitingOk ? { awaitingReturn: true } : {}) };
      cur.count += count;
      merged.set(id, cur);
    }
    const queue = [...merged.values()];
    if (queue.length) base.airRepairQueue = queue; else delete base.airRepairQueue;
    return queue;
  }
  // 正規化前のキュー・airUnitsを読んでも Infinity 等で保有数が壊れないよう、
  // 有限値だけを数え、1項目・1機種あたり queueMaxTotal で頭打ちにする。
  const airCountOf = (v) => {
    const n = Math.floor(Number(v));
    if (n === Infinity) return AIR_REPAIR_BALANCE.queueMaxTotal;
    return Number.isFinite(n) ? Math.min(AIR_REPAIR_BALANCE.queueMaxTotal, Math.max(0, n)) : 0;
  };
  const airRepairQueueCount = (base, key = null) => (Array.isArray(base?.airRepairQueue) ? base.airRepairQueue : [])
    .reduce((a, e) => a + (!key || e?.key === key ? airCountOf(e?.count) : 0), 0);
  // 拠点の保有機数（稼働＋修理中）。容量・補充・総数照合はこちらを使う。
  const baseAirHeldCount = (base) => Object.values(base?.airUnits || {})
    .reduce((a, c) => a + airCountOf(c), 0) + airRepairQueueCount(base);
  // 次の戦略ターン開始に復帰する見込み機数（UI表示用・状態は変えない）。
  // processAirRepairTurn と同じ小破優先・整備能力・部品着手待ちで模擬する。
  // 残り1ターンの全機を数えると能力・部品不足分だけ過大表示になる（監査2026-12-27）。
  function airRepairNextTurnReturnCount(base) {
    if (!base || !Array.isArray(base.airRepairQueue)) return 0;
    // 正規化済み写しで模擬し、改竄値も実処理と同じ形へ寄せる（元の状態は変えない）
    const probe = { ...base, airRepairQueue: base.airRepairQueue.map((e) => (e && typeof e === 'object' ? { ...e } : e)) };
    const queue = normalizeAirRepairQueue(probe);
    const planes = [];
    queue.forEach((e) => {
      if (e.awaitingReturn) return; // 修理完了済みの帰還待ちは復帰見込みに数えない（艦側と統一）
      for (let i = 0; i < e.count; i++) planes.push({ severity: e.severity, turnsLeft: e.turnsLeft, started: e.started, fresh: e.fresh === true });
    });
    planes.sort((x, y) => (x.severity === y.severity ? x.turnsLeft - y.turnsLeft : x.severity === 'light' ? -1 : 1));
    let capLeft = airRepairCapacityOf(base), done = 0;
    const stock = {};
    planes.forEach((pl) => {
      if (pl.fresh) return; // 直後のターン開始は点検・搬入のみで復帰しない
      if (capLeft <= 0) return;
      if (!pl.started) {
        const cost = airRepairCostOf(pl.severity);
        const affordable = Object.entries(cost).every(([rk, v]) => (stock[rk] ?? (base[rk] || 0)) >= v);
        if (!affordable) return; // 部品不足は着手待ち（容量は次へ）
        Object.entries(cost).forEach(([rk, v]) => { stock[rk] = (stock[rk] ?? (base[rk] || 0)) - v; });
      }
      capLeft--;
      if (pl.turnsLeft - 1 <= 0) done++;
    });
    return done;
  }

  // 駐機被害の共通判定。baseProb は現行の撃破率 p（上限0.38で頭打ち。
  // 第5段階2026-12-29に呼び出し側と揃えた。監査で下流の旧上限0.30が
  // 残り変更が無効化されていた欠陥を修正）。
  // 1機ごとに排他カテゴリで撃破／損傷／無事を決め、損傷機は修理キューへ移す。
  function applyParkedAirDamage(base, baseProb, rngFn = null) {
    const result = { destroyed: 0, damaged: 0, light: 0, heavy: 0, minor: 0, moderate: 0, scrapped: 0, parkedBefore: 0, queueDestroyed: 0, queueWorsened: 0, destroyedByKey: {}, damagedByKey: {}, scrappedByKey: {} };
    if (!base || !base.airUnits || typeof base.airUnits !== 'object') return result;
    const rng = typeof rngFn === 'function' ? rngFn : global.SolomonRng.randomOrFallback;
    const p = Math.min(0.38, Math.max(0, Number(baseProb) || 0));
    const killProb = AIR_REPAIR_BALANCE.killShare * p;
    const damageProb = AIR_REPAIR_BALANCE.damageShare * p;
    const queue = normalizeAirRepairQueue(base);
    let queueTotal = queue.reduce((a, e) => a + e.count, 0);
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    if (p <= 0) {
      // 被害率0（上陸準備砲撃など駐機を狙わない経路）では乱数を消費しない。
      // 消費すると駐機数だけで後段の砲撃結果が変わる隠れた結合になる
      // （監査2026-12-27）。駐機数は防御側報告用に数えるだけ。
      Object.values(base.airUnits).forEach((cntRaw) => { result.parkedBefore += airCountOf(cntRaw); });
      return result;
    }
    // 攻撃前からキューにいた分を控える。fresh刻印は「未点検」であって
    // 同一ターンの次の攻撃への免除ではないため、新規損傷と区別する
    // （監査2027-01-01。従来はfresh全機が再攻撃無敵だった）。
    const preQueue = queue.map((e) => ({ ...e }));
    const parkedShares = baseScrapShares(base, AIR_REPAIR_BALANCE.parkedLightShare,
      AIR_REPAIR_BALANCE.parkedHeavyShare, AIR_REPAIR_BALANCE.parkedScrapShare);
    Object.entries(base.airUnits).forEach(([k, cntRaw]) => {
      // 異常値（Infinity・巨大値）で判定ループが終わらなくならないよう頭打ち
      const cnt = airCountOf(cntRaw);
      result.parkedBefore += cnt;
      let lost = 0, hurt = 0, scrappedHere = 0;
      for (let i = 0; i < cnt; i++) {
        const r = rng();
        if (r < killProb) { lost++; continue; }
        if (r >= killProb + damageProb) continue;
        const sevRoll = rng();
        if (sevRoll >= parkedShares.light + parkedShares.heavy) {
          // 廃棄: キューへ入らず保有から外れる永久損失（搭乗員は乗っていない）。
          scrappedHere++; continue;
        }
        // キュー上限・未知機種は投入せず稼働機へ残す（投入後に次回
        // 正規化で無言で消える形にしない。監査2026-12-28）
        if ((types && !Object.hasOwn(types, k)) || queueTotal >= AIR_REPAIR_BALANCE.queueMaxTotal) continue;
        hurt++; queueTotal++;
        const light = sevRoll < parkedShares.light;
        const severity = light ? 'light' : 'heavy';
        const turnsLeft = light ? AIR_REPAIR_BALANCE.lightTurns
          : AIR_REPAIR_BALANCE.heavyTurnsMin + Math.floor(rng() * (AIR_REPAIR_BALANCE.heavyTurnsMax - AIR_REPAIR_BALANCE.heavyTurnsMin + 1));
        if (light) { result.light++; result.minor++; } else { result.heavy++; result.moderate++; }
        const hit = queue.find((e) => e.key === k && e.severity === severity && e.turnsLeft === turnsLeft && !e.started && e.fresh === true);
        if (hit) hit.count++; else queue.push({ key: k, severity, turnsLeft, count: 1, started: false, fresh: true });
      }
      if (lost > 0) { result.destroyed += lost; result.destroyedByKey[k] = lost; }
      if (hurt > 0) { result.damaged += hurt; result.damagedByKey[k] = hurt; }
      if (scrappedHere > 0) { result.scrapped += scrappedHere; result.scrappedByKey[k] = scrappedHere; }
      hurt += scrappedHere; // 保有からの差し引きは損傷＋廃棄分
      // 端数・上限超過分を巻き添えで消さず、撃破＋損傷分だけを引く
      if (lost + hurt > 0) {
        const rawN = Number(cntRaw);
        base.airUnits[k] = Number.isFinite(rawN) ? Math.max(0, rawN - lost - hurt)
          : Math.max(0, cnt - lost - hurt);
      }
    });
    if (result.scrapped > 0) recordAirScrap(base, result.scrapped, base.owner || null);
    // 修理中機も低率で被害を受ける（項目2）。同じ攻撃で生じた新規損傷は
    // 二重判定しないよう、攻撃前の控え（preQueue）だけを対象にする。
    const queuePlanes = [];
    preQueue.forEach((e) => {
      for (let i = 0; i < e.count; i++) queuePlanes.push({ ...e, count: 1 });
    });
    if (queuePlanes.length) {
      const qKill = killProb * AIR_REPAIR_BALANCE.queueDamageFactor;
      const qHurt = (killProb + damageProb) * AIR_REPAIR_BALANCE.queueDamageFactor;
      // 新規損傷分（攻撃前控えを差し引いた残り）は判定せず保持する
      const entryId = (e) => `${e.key}|${e.severity}|${e.turnsLeft}|${e.started ? 1 : 0}|${e.shipTransferred ? 1 : 0}|${e.fresh ? 1 : 0}|${e.owner || ''}|${e.awaitingReturn ? 1 : 0}`;
      const preCounts = new Map();
      preQueue.forEach((e) => preCounts.set(entryId(e), (preCounts.get(entryId(e)) || 0) + e.count));
      const keptFresh = [];
      queue.forEach((e) => {
        const pre = preCounts.get(entryId(e)) || 0;
        const rest = e.count - pre;
        if (rest > 0) keptFresh.push({ ...e, count: rest });
      });
      const kept = [];
      queuePlanes.forEach((pl) => {
        const r = rng();
        if (r < qKill) {
          result.destroyed++; result.queueDestroyed++;
          result.destroyedByKey[pl.key] = (result.destroyedByKey[pl.key] || 0) + 1;
          recordAirScrap(base, 1, queueOwnerOf(pl, base.owner || null));
          return;
        }
        if (r < qHurt) {
          result.queueWorsened++;
          if (pl.awaitingReturn) {
            pl.awaitingReturn = false; pl.severity = 'light'; pl.turnsLeft = 1; pl.started = false; pl.fresh = true;
          } else if (pl.severity === 'light') {
            pl.severity = 'heavy'; pl.started = false; pl.fresh = true;
            pl.turnsLeft = AIR_REPAIR_BALANCE.heavyTurnsMin
              + Math.floor(rng() * (AIR_REPAIR_BALANCE.heavyTurnsMax - AIR_REPAIR_BALANCE.heavyTurnsMin + 1));
          } else {
            result.scrapped++;
            result.scrappedByKey[pl.key] = (result.scrappedByKey[pl.key] || 0) + 1;
            recordAirScrap(base, 1, queueOwnerOf(pl, base.owner || null));
            return;
          }
        }
        kept.push(pl);
      });
      const mergedQ = new Map();
      [...keptFresh, ...kept].forEach((pl) => {
        const id = `${pl.key}|${pl.severity}|${pl.turnsLeft}|${pl.started ? 1 : 0}|${pl.shipTransferred ? 1 : 0}|${pl.fresh ? 1 : 0}|${pl.owner || ''}|${pl.awaitingReturn ? 1 : 0}`;
        const cur = mergedQ.get(id) || { ...pl, count: 0 };
        cur.count += pl.count;
        mergedQ.set(id, cur);
      });
      const nextQ = [...mergedQ.values()];
      if (nextQ.length) base.airRepairQueue = nextQ; else delete base.airRepairQueue;
      return result;
    }
    if (queue.length) base.airRepairQueue = queue; else delete base.airRepairQueue;
    return result;
  }

  // 修理完了した他所有機・退避する損傷機の受け皿（項目3・12）。
  // 所有者自身の飛行場・水上機基地で収容空きのある最寄り拠点を選ぶ。
  // 判断材料は自軍状態のみで、敵情報は使わない。
  function findOwnerAirBase(baseList, owner, key, excludeBase = null) {
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    const isSeaplane = Boolean(types?.[key]?.isSeaplane);
    const candidates = (baseList || []).filter((b) => b && b !== excludeBase && b.owner === owner
      && (b.airbaseLv || 0) > 0 && ['airfield', 'seaplane'].includes(b.airType)
      && (isSeaplane ? b.airType === 'seaplane' : b.airType === 'airfield')
      && (b.airType !== 'airfield' || (b.runwayDamage || 0) < 90));
    const roomOf = (b) => Math.max(0, (b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12)
      - baseAirHeldCount(b));
    const withRoom = candidates.filter((b) => roomOf(b) > 0);
    if (!withRoom.length) return null;
    if (excludeBase && Number.isFinite(excludeBase.lat) && Number.isFinite(excludeBase.lon)) {
      withRoom.sort((a, b) => ((a.lat - excludeBase.lat) ** 2 + (a.lon - excludeBase.lon) ** 2)
        - ((b.lat - excludeBase.lat) ** 2 + (b.lon - excludeBase.lon) ** 2));
    }
    return withRoom[0];
  }
  // 完了機を所有者基地へ戻す。受け皿が無ければ false（帰還待ちに残す）。
  function returnRepairedForeignPlane(baseList, owner, key, fromBase) {
    const dest = findOwnerAirBase(baseList, owner, key, fromBase);
    if (!dest) return false;
    if (!dest.airUnits || typeof dest.airUnits !== 'object') dest.airUnits = {};
    dest.airUnits[key] = (dest.airUnits[key] || 0) + 1;
    return true;
  }

  // 戦略ターン開始時の修理進行。小破優先で同時修理上限まで進め、
  // 完了機を airUnits へ戻す。戦術（1時間刻み）では進めない。
  function processAirRepairTurn(baseList = global.SolomonLogistics?.bases, playerSide = 'JP', currentTurn = null) {
    const logs = [];
    const turn = Number.isFinite(Number(currentTurn)) && currentTurn !== null
      ? Math.max(0, Math.floor(Number(currentTurn))) : null;
    // 使用権喪失・同盟解消で滞在根拠を失った他所有機の退避（項目3）は
    // 修理進行より前に全拠点分を済ませる。拠点ごとの処理に混ぜると、
    // 退避先が処理順で後にある場合だけ同ターンに修理完了まで進む
    // 順序依存になる（監査2027-01-01）。受け皿が無ければ機体は放棄され、
    // 搭乗員は退避済みとして損失に数えない（廃棄調整へ記録）。
    // 占領時は captureBase が先にキューを破棄するためここへは来ない。
    (baseList || []).forEach((b) => {
      const queue0 = normalizeAirRepairQueue(b);
      const stranded = queue0.filter((e) => e.owner && e.owner !== b.owner
        && b.accessOwner !== e.owner && !isAlliedFaction(e.owner, b.owner));
      if (!stranded.length) return;
      const kept0 = queue0.filter((e) => !stranded.includes(e));
      if (kept0.length) b.airRepairQueue = kept0; else delete b.airRepairQueue;
      stranded.forEach((e) => {
        for (let i = 0; i < e.count; i++) {
          if (e.awaitingReturn && returnRepairedForeignPlane(baseList, e.owner, e.key, b)) continue;
          const dest = findOwnerAirBase(baseList, e.owner, e.key, b);
          if (dest && airRepairQueueCount(dest) < AIR_REPAIR_BALANCE.queueMaxTotal) {
            const dq = normalizeAirRepairQueue(dest);
            const hit = dq.find((x) => x.key === e.key && x.severity === e.severity
              && x.turnsLeft === e.turnsLeft && x.started === e.started && !x.owner
              && Boolean(x.fresh) === Boolean(e.fresh)
              && Boolean(x.shipTransferred) === Boolean(e.shipTransferred) && !x.awaitingReturn);
            if (hit) hit.count++;
            else dq.push({ key: e.key, severity: e.severity, turnsLeft: e.turnsLeft, count: 1, started: e.started, ...(e.shipTransferred ? { shipTransferred: true } : {}), ...(e.fresh ? { fresh: true } : {}) });
            dest.airRepairQueue = dq;
          } else {
            recordAirScrap(b, 1, e.owner);
          }
        }
      });
    });
    (baseList || []).forEach((b) => {
      const queue = normalizeAirRepairQueue(b);
      if (!queue.length) { delete b.airRepairPartsWarnTurn; return; }
      // 個別機へ展開して優先順に割り当てる（集約エントリの部分着手に対応）
      const planes = [];
      queue.forEach((e) => { for (let i = 0; i < e.count; i++) planes.push({ key: e.key, severity: e.severity, turnsLeft: e.turnsLeft, started: e.started, shipTransferred: e.shipTransferred === true, fresh: e.fresh === true, owner: e.owner || null, awaitingReturn: e.awaitingReturn === true }); });
      planes.sort((x, y) => (x.severity === y.severity ? x.turnsLeft - y.turnsLeft : x.severity === 'light' ? -1 : 1));
      let capLeft = airRepairCapacityOf(b);
      const remaining = [], doneByKey = {}, donePlanes = [];
      let done = 0, partsWaiting = 0;
      planes.forEach((pl) => {
        if (pl.awaitingReturn) {
          // 修理済み他所有機の帰還待ち。受け皿が空けば所有者基地へ戻る。
          if (returnRepairedForeignPlane(baseList, pl.owner, pl.key, b)) {
            done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl);
          } else remaining.push(pl);
          return;
        }
        if (pl.fresh) { pl.fresh = false; remaining.push(pl); return; } // 点検・搬入の1回分。容量・部品は消費しない
        if (capLeft <= 0) { remaining.push(pl); return; }
        if (!pl.started) {
          const cost = airRepairCostOf(pl.severity);
          const affordable = Object.entries(cost).every(([rk, v]) => (b[rk] || 0) >= v);
          if (!affordable) { partsWaiting++; remaining.push(pl); return; } // 部品不足は着手待ち（容量は次へ）
          Object.entries(cost).forEach(([rk, v]) => { b[rk] = Math.max(0, (b[rk] || 0) - v); });
          pl.started = true;
        }
        capLeft--;
        pl.turnsLeft--;
        if (pl.turnsLeft <= 0) {
          if (pl.owner && pl.owner !== b.owner) {
            // 同盟・使用権基地で直った機は所有者へ戻す（項目12）。
            // 受け皿が無ければ帰還待ちとしてキューに残す。
            if (returnRepairedForeignPlane(baseList, pl.owner, pl.key, b)) {
              done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl);
            } else {
              pl.awaitingReturn = true; pl.turnsLeft = 1; pl.started = true;
              remaining.push(pl);
            }
          } else { done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl); }
        } else remaining.push(pl);
      });
      if (done > 0) {
        if (!b.airUnits || typeof b.airUnits !== 'object') b.airUnits = {};
        // doneByKey には所有者基地へ戻った他所有機も含まれるため、
        // 保持者基地の稼働機へ足すのは自所有分だけを別に数える。
        const ownDoneByKey = {};
        donePlanes.forEach((pl) => {
          if (!(pl.owner && pl.owner !== b.owner)) {
            ownDoneByKey[pl.key] = (ownDoneByKey[pl.key] || 0) + 1;
          }
        });
        Object.entries(ownDoneByKey).forEach(([k, v]) => { b.airUnits[k] = (b.airUnits[k] || 0) + v; });
        const detailOf = (list) => Object.entries(list.reduce((a, pl) => { a[pl.key] = (a[pl.key] || 0) + 1; return a; }, {}))
          .map(([k, v]) => `${global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]?.short || k} ${v}機`).join('、');
        if (b.owner === playerSide) {
          const ownDone = donePlanes.filter((pl) => !(pl.owner && pl.owner !== b.owner));
          const foreignDone = donePlanes.length - ownDone.length;
          if (ownDone.length) logs.push(`【航空機修理完了】${b.short}で損傷機${ownDone.length}機（${detailOf(ownDone)}）の修理が完了し、稼働機へ復帰しました。`);
          if (foreignDone > 0) logs.push(`【航空機修理完了】${b.short}で同盟軍の損傷機${foreignDone}機の修理が完了し、所有者の基地へ戻りました。`);
        } else if (isAlliedFaction(b.owner, playerSide)) {
          const playerDone = donePlanes.filter((pl) => pl.owner === playerSide);
          if (playerDone.length) logs.push(`【航空機修理完了】${b.short}で自軍損傷機${playerDone.length}機（${detailOf(playerDone)}）の修理が完了し、自軍基地へ戻りました。`);
          if (donePlanes.length > playerDone.length) logs.push(`【航空機修理完了】${b.short}で同盟軍の損傷機の修理が進んだ模様です（概況のみ）。`);
        }
      }
      // 残りを再集約して保存（空なら項目を消す）
      const merged = new Map();
      remaining.forEach((pl) => {
        const id = `${pl.key}|${pl.severity}|${pl.turnsLeft}|${pl.started ? 1 : 0}|${pl.shipTransferred ? 1 : 0}|${pl.fresh ? 1 : 0}|${pl.owner || ''}|${pl.awaitingReturn ? 1 : 0}`;
        const cur = merged.get(id) || { key: pl.key, severity: pl.severity, turnsLeft: pl.turnsLeft, count: 0, started: pl.started, ...(pl.shipTransferred ? { shipTransferred: true } : {}), ...(pl.fresh ? { fresh: true } : {}), ...(pl.owner ? { owner: pl.owner } : {}), ...(pl.awaitingReturn ? { awaitingReturn: true } : {}) };
        cur.count++; merged.set(id, cur);
      });
      const next = [...merged.values()];
      if (next.length) b.airRepairQueue = next; else delete b.airRepairQueue;
      // 部品不足で着手待ちが続く場合の警告（自軍・同盟のみ正確表示し、
      // 敵の修理状況は出さない）。初回は即時、継続時は5ターンに1回へ間引く。
      if (partsWaiting > 0 && (b.owner === playerSide || isAlliedFaction(b.owner, playerSide))) {
        const last = Number.isFinite(Number(b.airRepairPartsWarnTurn))
          && b.airRepairPartsWarnTurn !== null && b.airRepairPartsWarnTurn !== undefined
          ? Math.floor(Number(b.airRepairPartsWarnTurn)) : null;
        if (last === null || (turn !== null && (turn - last >= 5 || turn < last))) {
          logs.push(b.owner === playerSide
            ? `【航空機修理部品不足】${b.short}で損傷機${partsWaiting}機が部品不足で着手待ちです（アルミ${Math.floor(b.aluminum || 0)}・鉄鋼${Math.floor(b.iron || 0)}／目標在庫アルミ${AIR_REPAIR_PARTS_TARGET.aluminum}・鉄鋼${AIR_REPAIR_PARTS_TARGET.iron}）。定期輸送・陸路輸送・前線補給で修理部品を届けてください。`
            : `【航空機修理部品不足】${b.short}で同盟軍の損傷機修理が部品不足で滞っている模様です（概況のみ）。`);
          b.airRepairPartsWarnTurn = turn ?? 0;
        }
      } else if (partsWaiting <= 0) {
        delete b.airRepairPartsWarnTurn;
      }
    });
    return logs;
  }

  // === 艦載機・空戦帰還機の損傷第2段階（2026-12-27 案A2）＋廃棄枠（2026-12-28） ===
  // 空戦・対空の現行撃破率 p を撃破0.70p・損傷帰還0.55pへ分ける。
  // 艦上修理キューへ入る損傷の内訳は小破60%（修理1ターン・部品不要・
  // 同時修理枠外）／中破25%（修理2ターン・アルミ2＋鉄鋼1・
  // 枠1＋floor(搭載上限/24)）／廃棄15%（帰還したが修理不能で投棄・廃棄。
  // キューへ入らず保有から外れる永久損失。搭乗員は帰還済みのため
  // 搭乗員損失には数えない）。直後不可1.25pは不変、永久損失は約0.78p。
  // 甲板火災損傷は小破40%／中破35%／廃棄25%へ寄せる（撃破・損傷率は不変）。
  // 基地帰還損傷は小破60%／中破30%／廃棄10%、駐機被害は小破50%／
  // 中破35%／廃棄15%（2026-12-28 基地損傷廃棄枠。AIR_REPAIR_BALANCE）。
  // 部品は艦の予備部品ストックから消費し、入港時に港在庫から補充する。
  // キューは艦に持たせ airUnits は稼働機のみ。発着不能艦は修理停止、
  // 戦術では修理を進めない。国別・機種別の寄せは入れない。
  // 表示名は小破・中破・廃棄（内部severityは light/heavy のままセーブ互換）。
  const CARRIER_AIR_REPAIR_BALANCE = Object.freeze({
    killShare: 0.70, damageShare: 0.55,
    lightShare: 0.60, heavyShare: 0.25, scrapShare: 0.15,
    deckFireLightShare: 0.40, deckFireHeavyShare: 0.35, deckFireScrapShare: 0.25,
    lightTurns: 1, heavyTurns: 2,
    heavyCost: Object.freeze({ aluminum: 2, iron: 1 }),
    deckFire1: Object.freeze({ kill: 0.05, damage: 0.10 }),
    deckFire2: Object.freeze({ kill: 0.12, damage: 0.25 })
  });
  // 廃棄機の搭乗員基準調整用ペンディング。保有総数の減少を搭乗員損失と
  // 誤計上しないよう、動員照合（historical-systems）側で所有陣営を解決して
  // 基準値 lastAircraft を下げる。owner が分かる経路は opts.owner で渡し、
  // 甲板火災など所有者が分からない経路は艦名・艦級で解決する。
  // 同一所有者・艦で集約し件数上限で捨てない。セーブへも保存する
  // （strategic-save が export/import を使う。形式v3の追加項目。
  // 保存しないと艦砲・戦術解決後のセーブ＆ロードで調整が消え、
  // 廃棄機が搭乗員損失へ誤計上される。監査2026-12-28）。
  const pendingAirScrap = [];
  function recordAirScrap(holder, count, owner = null) {
    const n = Math.max(0, Math.floor(Number(count)) || 0);
    if (!n) return;
    const entry = {
      owner: validQueueOwner(owner) || validQueueOwner(holder?.owner) || null,
      shipName: holder?.name || null, classKey: holder?.classKey || null, count: n
    };
    const hit = pendingAirScrap.find((e) => e.owner === entry.owner
      && e.shipName === entry.shipName && e.classKey === entry.classKey);
    if (hit) hit.count += n; else pendingAirScrap.push(entry);
  }
  function takePendingAirScrap() { return pendingAirScrap.splice(0, pendingAirScrap.length); }
  function exportPendingAirScrap() {
    return pendingAirScrap.map((e) => ({ ...e }));
  }
  // セーブ読込・新規開始時にそのセーブの値で置き換える（別セーブへの
  // 持ち越し防止）。異常値は寄せ、同一キーは集約する。
  function importPendingAirScrap(list) {
    pendingAirScrap.length = 0;
    (Array.isArray(list) ? list.slice(0, 10000) : []).forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const n = Math.min(100000, Math.max(0, Math.floor(Number(e.count)) || 0));
      if (!n) return;
      recordAirScrap(
        { name: typeof e.shipName === 'string' ? e.shipName.slice(0, 80) : null,
          classKey: typeof e.classKey === 'string' ? e.classKey.slice(0, 80) : null },
        n, typeof e.owner === 'string' ? e.owner.slice(0, 16) : null);
    });
    return exportPendingAirScrap();
  }
  // 1機ごとの排他抽選で撃破／損傷帰還を分ける。独立した確率的丸めを
  // 損傷側だけ残機数で頭打ちすると、少数編隊で損傷期待値が大きく崩れる
  // （1機p=0.6で期待0.33に対し0.19。監査2026-12-27）。
  function splitExclusiveAirLoss(n, killProb, damageProb, rng) {
    let killed = 0, damaged = 0;
    const kp = Math.min(1, Math.max(0, Number(killProb) || 0));
    const dp = Math.min(1 - kp, Math.max(0, Number(damageProb) || 0));
    for (let i = 0; i < n; i++) {
      const r = rng();
      if (r < kp) killed++;
      else if (r < kp + dp) damaged++;
    }
    return { killed, damaged };
  }
  // 編隊機数 cur・現行撃破率 rate から撃破／損傷帰還を分ける。
  // 期待値は撃破0.70p・損傷0.55p（直後不可1.25倍）。rate は呼び出し側の
  // 揺らぎ込みの値で、pが0.8を超える極端値では損傷側が残りへ寄る。
  function splitAirCombatLoss(cur, rate, rngFn = null) {
    const rng = typeof rngFn === 'function' ? rngFn : global.SolomonRng.randomOrFallback;
    const n = Math.max(0, Math.floor(Number(cur)) || 0);
    const p = Math.min(1, Math.max(0, Number(rate) || 0));
    if (!n || p <= 0) return { killed: 0, damaged: 0 };
    return splitExclusiveAirLoss(n,
      p * CARRIER_AIR_REPAIR_BALANCE.killShare,
      p * CARRIER_AIR_REPAIR_BALANCE.damageShare, rng);
  }
  // 既に機数で出ている損失（直掩側・防空側）への分け方。迎撃に参加した
  // 機だけが被弾し得るため、参加機数 participants を分母にする。損失判定が
  // 参加機数と同数なら撃破0.70・損傷0.30（全機がどちらか）へ寄り、参加して
  // いない予備機まで損傷させない（監査2026-12-27）。participants 省略時は
  // 従来どおり capCount を参加機数とみなす。
  function splitAirCombatLossCount(lossCount, capCount, rngFn = null, participantCount = null) {
    const rng = typeof rngFn === 'function' ? rngFn : global.SolomonRng.randomOrFallback;
    const loss = Math.max(0, Math.floor(Number(lossCount)) || 0);
    const cap = Math.max(0, Math.floor(Number(capCount)) || 0);
    const participants = participantCount === null || participantCount === undefined
      ? cap : Math.max(0, Math.floor(Number(participantCount)) || 0);
    const n = Math.min(cap, participants);
    if (!loss || !n || !participants) return { killed: 0, damaged: 0 };
    return splitExclusiveAirLoss(n,
      (loss / participants) * CARRIER_AIR_REPAIR_BALANCE.killShare,
      (loss / participants) * CARRIER_AIR_REPAIR_BALANCE.damageShare, rng);
  }
  // 損傷機を修理キューへ入れる。kind='ship' は小破60%／中破25%／廃棄15%
  // （opts.profile='deckFire' で小破40%／中破35%／廃棄25%）、'base' は
  // 小破60%／中破30%／廃棄10%。result.damaged はキューへ
  // 入った機数、result.scrapped は廃棄（保有から外れる永久損失）。
  function enqueueAirRepairDamage(holder, damagedByKey, kind = 'ship', rngFn = null, opts = null) {
    const result = { damaged: 0, light: 0, heavy: 0, minor: 0, moderate: 0, scrapped: 0, scrappedByKey: {}, rejected: 0, rejectedByKey: {} };
    if (!holder || typeof holder !== 'object') return result;
    const rng = typeof rngFn === 'function' ? rngFn : global.SolomonRng.randomOrFallback;
    const isShip = kind === 'ship';
    const queue = isShip ? normalizeShipAirRepairQueue(holder) : normalizeAirRepairQueue(holder);
    const queueMaxTotal = isShip ? shipAirRepairQueueMaxTotal(holder) : AIR_REPAIR_BALANCE.queueMaxTotal;
    let queueTotal = queue.reduce((a, e) => a + e.count, 0);
    const types = global.SolomonAircraft?.AIRCRAFT_TYPES || null;
    const deckFire = isShip && opts?.profile === 'deckFire';
    const baseShares = !isShip ? baseScrapShares(holder, AIR_REPAIR_BALANCE.lightShare,
      AIR_REPAIR_BALANCE.heavyShare, AIR_REPAIR_BALANCE.scrapShare) : null;
    const lightShare = !isShip ? baseShares.light
      : deckFire ? CARRIER_AIR_REPAIR_BALANCE.deckFireLightShare : CARRIER_AIR_REPAIR_BALANCE.lightShare;
    const heavyShare = !isShip ? baseShares.heavy
      : deckFire ? CARRIER_AIR_REPAIR_BALANCE.deckFireHeavyShare : CARRIER_AIR_REPAIR_BALANCE.heavyShare;
    // 他所有機は所有者を保持する（項目12）。保持者所有が分かる場合だけ
    // 差分を付け、艦は呼び出し側が opts.holderOwner で艦隊所有者を渡す。
    const holderOwner = validQueueOwner(opts?.holderOwner) || validQueueOwner(holder.owner) || null;
    const reqOwner = validQueueOwner(opts?.owner);
    const entryOwner = reqOwner && holderOwner && reqOwner !== holderOwner ? reqOwner : null;
    Object.entries(damagedByKey || {}).forEach(([k, cntRaw]) => {
      const rawN = Number(cntRaw);
      const cnt = Number.isFinite(rawN) ? Math.max(0, Math.floor(rawN)) : 0;
      if (!cnt) return;
      // 未知機種・総量上限超過は投入せず呼び出し側へ返す。投入後に次回
      // 正規化で無言で消える形にしない（監査2026-12-27）。
      if (types && !Object.hasOwn(types, k)) {
        result.rejected += cnt; result.rejectedByKey[k] = (result.rejectedByKey[k] || 0) + cnt;
        return;
      }
      for (let i = 0; i < cnt; i++) {
        const roll = rng();
        if (roll >= lightShare + heavyShare) {
          // 廃棄: キューへ入らないためキュー上限に当たらない。保有からは
          // 呼び出し側が外す（艦内機は airUnits 差し引き、帰還機は着陸扱い）。
          result.scrapped++; result.scrappedByKey[k] = (result.scrappedByKey[k] || 0) + 1;
          continue;
        }
        if (queueTotal >= queueMaxTotal) {
          result.rejected++; result.rejectedByKey[k] = (result.rejectedByKey[k] || 0) + 1;
          continue;
        }
        const light = roll < lightShare;
        const severity = light ? 'light' : 'heavy';
        const turnsLeft = light ? 1 : (isShip ? CARRIER_AIR_REPAIR_BALANCE.heavyTurns
          : AIR_REPAIR_BALANCE.heavyTurnsMin + Math.floor(rng() * (AIR_REPAIR_BALANCE.heavyTurnsMax - AIR_REPAIR_BALANCE.heavyTurnsMin + 1)));
        result.damaged++;
        if (light) { result.light++; result.minor++; } else { result.heavy++; result.moderate++; }
        queueTotal++;
        const hit = queue.find((e) => e.key === k && e.severity === severity && e.turnsLeft === turnsLeft && !e.started && e.fresh === true && (e.owner || null) === entryOwner);
        if (hit) hit.count++; else queue.push({ key: k, severity, turnsLeft, count: 1, started: false, fresh: true, ...(entryOwner ? { owner: entryOwner } : {}) });
      }
    });
    if (queue.length) holder.airRepairQueue = queue; else delete holder.airRepairQueue;
    if (result.scrapped > 0) recordAirScrap(holder, result.scrapped, reqOwner || null);
    return result;
  }
  const shipAirCapOf = (ship) => {
    const api = global.SolomonShips;
    const cap = api?.shipAirCap ? api.shipAirCap(ship) : (api?.SHIP_CLASSES?.[ship?.classKey]?.airCap || 0);
    return Math.max(0, Math.floor(Number(cap)) || 0);
  };
  // 艦キューの総量上限。搭載上限が正の艦は搭載上限まで（上限1の艦に
  // 修理中24機が残る改竄状態を許さない）。改装工事中は変換完了時の
  // 備蓄退避で超過分を解消するため、工事中だけ下限24で保持する。
  // 搭載上限0（諸元未確定・特殊艦）は従来の下限24を残す。
  const shipAirRepairQueueMaxTotal = (ship) => {
    const cap = shipAirCapOf(ship);
    if (cap <= 0 || ship?.refitJob) return Math.max(24, cap);
    return cap;
  };
  function normalizeShipAirRepairQueue(ship) {
    if (!ship || typeof ship !== 'object') return [];
    return normalizeAirRepairQueue(ship, {
      queueMaxTotal: shipAirRepairQueueMaxTotal(ship),
      heavyTurnsMin: CARRIER_AIR_REPAIR_BALANCE.heavyTurns,
      heavyTurnsMax: CARRIER_AIR_REPAIR_BALANCE.heavyTurns
    });
  }
  const shipAirHeldCount = (ship) => Object.values(ship?.airUnits || {})
    .reduce((a, c) => a + airCountOf(c), 0) + airRepairQueueCount(ship);
  // 同時修理枠。bonus は港停泊・工作艦随伴の加算（項目5、各+1・合計上限2）。
  const shipAirRepairCapacityOf = (ship, bonus = 0) => Math.min(8,
    1 + Math.floor(shipAirCapOf(ship) / 24) + Math.min(2, Math.max(0, Math.floor(Number(bonus)) || 0)));
  // 港停泊・工作艦随伴の加算枠。工作艦は自艦隊内、または同じ港に停泊する
  // 自軍・同盟艦隊の工作艦（role AR。既存の工作艦判定と同じ基準）。
  function shipAirRepairCapacityBonus(fleet, fleets, docked) {
    if (!fleet) return 0;
    let bonus = 0;
    const friendlyPort = docked && (docked.owner === fleet.owner
      || docked.accessOwner === fleet.owner || isAlliedFaction(docked.owner, fleet.owner));
    if (friendlyPort && (docked.portLv || 0) >= 2) bonus += 1;
    const shipApi = global.SolomonShips;
    const hasRepairShip = (fleets || []).some((f) => f && !f.sunk
      && (f === fleet || (docked && f.dockedBaseId === docked.id
        && (f.owner === fleet.owner || isAlliedFaction(f.owner, fleet.owner))))
      && (f.ships || []).some((sh) => sh && !sh.sunk
        && shipApi?.SHIP_CLASSES?.[sh.classKey]?.role === 'AR'));
    if (hasRepairShip) bonus += 1;
    return Math.min(2, bonus);
  }
  const shipAirSparePartsCap = (ship) => {
    const cap = shipAirCapOf(ship);
    if (cap <= 0) return { aluminum: 0, iron: 0 };
    // 小搭載艦でも中破1機分（アルミ2・鉄鋼1）は積める下限を付ける。
    // 下限がないと搭載上限11以下の104艦級で中破が永久に着手できない
    // （監査2026-12-27）。
    return {
      aluminum: Math.max(CARRIER_AIR_REPAIR_BALANCE.heavyCost.aluminum, Math.floor(cap / 6)),
      iron: Math.max(CARRIER_AIR_REPAIR_BALANCE.heavyCost.iron, Math.floor(cap / 12))
    };
  };
  // 予備部品ストックの正規化。欠落（旧セーブ・新規艦）は満載として扱う
  // （出港時に積み込んだ予備部品）。異常値は上限へ丸める。
  function ensureShipAirSpareParts(ship) {
    const cap = shipAirSparePartsCap(ship);
    if (!ship.airSpareParts || typeof ship.airSpareParts !== 'object') {
      ship.airSpareParts = { ...cap };
    } else if (Array.isArray(ship.airSpareParts)) {
      // 配列は旧セーブの欠落ではなく破損値。満載へ戻さず空として扱う。
      ship.airSpareParts = { aluminum: 0, iron: 0 };
    } else {
      ['aluminum', 'iron'].forEach((k) => {
        const v = Number(ship.airSpareParts[k]);
        ship.airSpareParts[k] = Number.isFinite(v) ? Math.min(cap[k], Math.max(0, Math.floor(v))) : cap[k];
      });
    }
    return ship.airSpareParts;
  }
  // 入港時の自動補充: 港在庫から上限まで移す（港在庫が無ければその分だけ）。
  // 港規模で1ターンあたりの補充速度に差を付ける（項目6）: 港湾Lv4以上は
  // 即時満載、Lv3は不足分の3/4、Lv2は1/2、Lv1以下は1/3（最低1）。
  // 大きい港は速く、小さい前線泊地では数ターンかかる。
  function replenishShipAirSpareParts(ship, base) {
    if (!ship || ship.sunk || !base) return { aluminum: 0, iron: 0 };
    const stock = ensureShipAirSpareParts(ship), cap = shipAirSparePartsCap(ship), moved = {};
    const portLv = Math.max(0, Math.floor(Number(base.portLv)) || 0);
    const rate = portLv >= 4 ? 1 : portLv === 3 ? 0.75 : portLv === 2 ? 0.5 : 1 / 3;
    ['aluminum', 'iron'].forEach((k) => {
      const need = Math.max(0, cap[k] - stock[k]);
      // 最低でも中破1機分（アルミ2・鉄鋼1）は1ターンで渡す（小搭載艦が
      // 小港で永久に着手できない形にしない）
      const perTurn = need > 0 ? Math.max(k === 'aluminum' ? 2 : 1, Math.ceil(need * rate)) : 0;
      const take = Math.min(need, perTurn, Math.max(0, Math.floor(Number(base[k])) || 0));
      if (take > 0) { base[k] = Math.max(0, (base[k] || 0) - take); stock[k] += take; }
      moved[k] = take;
    });
    return moved;
  }
  // 甲板・格納被弾: 格納火災の段階に応じて艦内搭載機を撃破／損傷へ分け、
  // 修理中機は項目2の影響率0.4で別途判定する。
  function applyCarrierDeckDamage(ship, fireStage, rngFn = null) {
    const result = { destroyed: 0, damaged: 0, light: 0, heavy: 0, minor: 0, moderate: 0, scrapped: 0, onboardBefore: 0, rejected: 0, queueDestroyed: 0, queueWorsened: 0 };
    if (!ship || ship.sunk || !ship.airUnits || typeof ship.airUnits !== 'object') return result;
    const stage = Math.min(2, Math.max(0, Math.floor(Number(fireStage)) || 0));
    if (stage <= 0) return result;
    // 格納区画は前後2つあり、区画ごとに全搭載機へ判定すると仕様の約2倍に
    // なる。艦単位で適用済み最大段階を保持し、1→2へ進んだ場合は累計
    // （撃破12%・損傷25%）へ届く増分だけを無事な残機へ判定する。
    // 鎮火で適用済み段階は消える（data/ships.js の鎮火・修理完了側）。
    const appliedRaw = Number(ship.airDeckFireStageApplied);
    const applied = Number.isFinite(appliedRaw) ? Math.min(2, Math.max(0, Math.floor(appliedRaw))) : 0;
    if (stage <= applied) return result;
    const rates = applied >= 1 && stage >= 2
      ? {
          kill: (CARRIER_AIR_REPAIR_BALANCE.deckFire2.kill - CARRIER_AIR_REPAIR_BALANCE.deckFire1.kill)
            / (1 - CARRIER_AIR_REPAIR_BALANCE.deckFire1.kill - CARRIER_AIR_REPAIR_BALANCE.deckFire1.damage),
          damage: (CARRIER_AIR_REPAIR_BALANCE.deckFire2.damage - CARRIER_AIR_REPAIR_BALANCE.deckFire1.damage)
            / (1 - CARRIER_AIR_REPAIR_BALANCE.deckFire1.kill - CARRIER_AIR_REPAIR_BALANCE.deckFire1.damage)
        }
      : stage >= 2 ? CARRIER_AIR_REPAIR_BALANCE.deckFire2 : CARRIER_AIR_REPAIR_BALANCE.deckFire1;
    ship.airDeckFireStageApplied = stage;
    const rng = typeof rngFn === 'function' ? rngFn : global.SolomonRng.randomOrFallback;
    const damagedByKey = {};
    Object.entries(ship.airUnits).forEach(([k, cntRaw]) => {
      const cnt = airCountOf(cntRaw);
      result.onboardBefore += cnt;
      let lost = 0, hurt = 0;
      for (let i = 0; i < cnt; i++) {
        const r = rng();
        if (r < rates.kill) lost++;
        else if (r < rates.kill + rates.damage) hurt++;
      }
      if (lost + hurt > 0) {
        const rawN = Number(cntRaw);
        ship.airUnits[k] = Number.isFinite(rawN) ? Math.max(0, rawN - lost - hurt) : Math.max(0, cnt - lost - hurt);
      }
      result.destroyed += lost;
      if (hurt > 0) damagedByKey[k] = hurt;
    });
    // 修理中機も低率で被害を受ける（項目2）。新規損傷はこの後に投入される
    // ため二重判定にならない。fresh刻印（未点検）でも免除しない
    // （火災段階が進めば前段階の損傷機も再び判定を受ける。監査2027-01-01）。
    const queueBefore = normalizeShipAirRepairQueue(ship);
    if (queueBefore.length) {
      const qKill = rates.kill * AIR_REPAIR_BALANCE.queueDamageFactor;
      const qHurt = (rates.kill + rates.damage) * AIR_REPAIR_BALANCE.queueDamageFactor;
      const kept = [];
      queueBefore.forEach((e) => {
        for (let i = 0; i < e.count; i++) {
          const pl = { ...e, count: 1 };
          const r = rng();
          if (r < qKill) {
            result.destroyed++; result.queueDestroyed++;
            recordAirScrap(ship, 1, queueOwnerOf(pl, null));
            continue;
          }
          if (r < qHurt) {
            result.queueWorsened++;
            if (pl.awaitingReturn) {
              pl.awaitingReturn = false; pl.severity = 'light'; pl.turnsLeft = 1; pl.started = false; pl.fresh = true;
            } else if (pl.severity === 'light') {
              pl.severity = 'heavy'; pl.turnsLeft = CARRIER_AIR_REPAIR_BALANCE.heavyTurns;
              pl.started = false; pl.fresh = true;
            } else {
              result.scrapped++;
              recordAirScrap(ship, 1, queueOwnerOf(pl, null));
              continue;
            }
          }
          kept.push(pl);
        }
      });
      const mergedQ = new Map();
      kept.forEach((pl) => {
        const id = `${pl.key}|${pl.severity}|${pl.turnsLeft}|${pl.started ? 1 : 0}|${pl.fresh ? 1 : 0}|${pl.owner || ''}|${pl.awaitingReturn ? 1 : 0}`;
        const cur = mergedQ.get(id) || { ...pl, count: 0 };
        cur.count++;
        mergedQ.set(id, cur);
      });
      const nextQ = [...mergedQ.values()];
      if (nextQ.length) ship.airRepairQueue = nextQ; else delete ship.airRepairQueue;
    }
    const enq = enqueueAirRepairDamage(ship, damagedByKey, 'ship', rng, { profile: 'deckFire' });
    result.damaged = enq.damaged; result.light = enq.light; result.heavy = enq.heavy;
    result.minor = enq.minor; result.moderate = enq.moderate; result.scrapped += enq.scrapped || 0;
    result.rejected = enq.rejected || 0;
    // キュー上限・未知機種で入れられなかった分は艦内へ戻し、無言で消さない。
    Object.entries(enq.rejectedByKey || {}).forEach(([k, n]) => {
      if (n > 0) ship.airUnits[k] = (ship.airUnits[k] || 0) + n;
    });
    return result;
  }
  // 次ターン復帰見込み（UI用・状態は変えない）。小破は枠外で全機、
  // 中破は枠・部品の範囲で残り1ターンの着手済み分のみ。
  function shipAirRepairNextTurnReturnCount(ship, bonus = 0) {
    if (!ship || ship.sunk || !Array.isArray(ship.airRepairQueue)) return 0;
    // 発着不能艦は修理が止まるため復帰見込みも出さない（実処理と一致）。
    const shipApi = global.SolomonShips;
    if (shipApi?.getShipEffectiveStats && !shipApi.getShipEffectiveStats(ship).canOperateAircraft) return 0;
    // 正規化済みキューの写しで模擬し、未着手・残り1ターンの中破など
    // 通常経路で生じない状態も実処理と同じ形へ寄せる。元の状態は変えない。
    const probe = { ...ship, airRepairQueue: ship.airRepairQueue.map((e) => (e && typeof e === 'object' ? { ...e } : e)) };
    const queue = normalizeShipAirRepairQueue(probe);
    const capParts = shipAirSparePartsCap(ship);
    const rawParts = ship.airSpareParts;
    const stock = rawParts && typeof rawParts === 'object' && !Array.isArray(rawParts)
      ? {
          aluminum: Number.isFinite(Number(rawParts.aluminum)) ? Math.min(capParts.aluminum, Math.max(0, Math.floor(Number(rawParts.aluminum)))) : capParts.aluminum,
          iron: Number.isFinite(Number(rawParts.iron)) ? Math.min(capParts.iron, Math.max(0, Math.floor(Number(rawParts.iron)))) : capParts.iron
        }
      : Array.isArray(rawParts) ? { aluminum: 0, iron: 0 } : { ...capParts };
    let capLeft = shipAirRepairCapacityOf(ship, bonus), done = 0;
    const planes = [];
    queue.forEach((e) => {
      if (e.awaitingReturn) return;
      for (let i = 0; i < e.count; i++) planes.push({ severity: e.severity, turnsLeft: e.turnsLeft, started: e.started, fresh: e.fresh === true });
    });
    planes.sort((x, y) => (x.severity === y.severity ? x.turnsLeft - y.turnsLeft : x.severity === 'light' ? -1 : 1));
    planes.forEach((pl) => {
      if (pl.fresh) return; // 直後のターン開始は点検・搬入のみ
      if (pl.severity === 'light') { if (pl.turnsLeft - 1 <= 0) done++; return; }
      if (capLeft <= 0) return;
      if (!pl.started) {
        const cost = CARRIER_AIR_REPAIR_BALANCE.heavyCost;
        if (!Object.entries(cost).every(([rk, v]) => stock[rk] >= v)) return;
        Object.entries(cost).forEach(([rk, v]) => { stock[rk] -= v; });
      }
      capLeft--;
      if (pl.turnsLeft - 1 <= 0) done++;
    });
    return done;
  }
  // 戦略ターン開始時の艦上修理進行。入港中は先に予備部品を補充する。
  // 発着不能艦（格納潰れ・大傾斜等）は修理も止まる。戦術では進めない。
  function processShipAirRepairTurn(fleets, baseList = global.SolomonLogistics?.bases, playerSide = 'JP', currentTurn = null) {
    const logs = [], shipApi = global.SolomonShips;
    const baseById = new Map((baseList || []).map((b) => [b.id, b]));
    (fleets || []).forEach((fleet) => {
      const docked = fleet.dockedBaseId ? baseById.get(fleet.dockedBaseId) : null;
      (fleet.ships || []).forEach((ship) => {
        if (!ship || ship.sunk) return;
        if (shipAirCapOf(ship) > 0) {
          ensureShipAirSpareParts(ship);
          if (docked && (docked.owner === fleet.owner || docked.accessOwner === fleet.owner || isAlliedFaction(docked.owner, fleet.owner))) {
            replenishShipAirSpareParts(ship, docked);
          }
        }
        const queue = normalizeShipAirRepairQueue(ship);
        if (!queue.length) return;
        if (shipApi && !shipApi.getShipEffectiveStats(ship).canOperateAircraft) return; // 発着不能艦は修理停止
        const planes = [];
        queue.forEach((e) => { for (let i = 0; i < e.count; i++) planes.push({ key: e.key, severity: e.severity, turnsLeft: e.turnsLeft, started: e.started, fresh: e.fresh === true, owner: e.owner || null, awaitingReturn: e.awaitingReturn === true }); });
        planes.sort((x, y) => (x.severity === y.severity ? x.turnsLeft - y.turnsLeft : x.severity === 'light' ? -1 : 1));
        let capLeft = shipAirRepairCapacityOf(ship, shipAirRepairCapacityBonus(fleet, fleets, docked));
        const stock = ensureShipAirSpareParts(ship);
        const remaining = [], doneByKey = {}, donePlanes = [];
        let done = 0, partsWaiting = 0;
        const finishPlane = (pl) => {
          if (pl.owner && pl.owner !== fleet.owner) {
            if (returnRepairedForeignPlane(baseList, pl.owner, pl.key, docked)) {
              done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl);
            } else {
              pl.awaitingReturn = true; pl.turnsLeft = 1; pl.started = true;
              remaining.push(pl);
            }
          } else { done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl); }
        };
        planes.forEach((pl) => {
          if (pl.awaitingReturn) {
            if (returnRepairedForeignPlane(baseList, pl.owner, pl.key, docked)) {
              done++; doneByKey[pl.key] = (doneByKey[pl.key] || 0) + 1; donePlanes.push(pl);
            } else remaining.push(pl);
            return;
          }
          if (pl.fresh) { pl.fresh = false; remaining.push(pl); return; } // 点検・搬入の1回分
          if (pl.severity === 'light') {
            pl.turnsLeft--;
            if (pl.turnsLeft <= 0) finishPlane(pl);
            else remaining.push(pl);
            return;
          }
          if (capLeft <= 0) { remaining.push(pl); return; }
          if (!pl.started) {
            const cost = CARRIER_AIR_REPAIR_BALANCE.heavyCost;
            if (!Object.entries(cost).every(([rk, v]) => stock[rk] >= v)) { partsWaiting++; remaining.push(pl); return; }
            Object.entries(cost).forEach(([rk, v]) => { stock[rk] -= v; });
            pl.started = true;
          }
          capLeft--;
          pl.turnsLeft--;
          if (pl.turnsLeft <= 0) finishPlane(pl);
          else remaining.push(pl);
        });
        if (done > 0) {
          if (!ship.airUnits || typeof ship.airUnits !== 'object') ship.airUnits = {};
          const ownDoneByKey = {};
          donePlanes.forEach((pl) => {
            if (!(pl.owner && pl.owner !== fleet.owner)) {
              ownDoneByKey[pl.key] = (ownDoneByKey[pl.key] || 0) + 1;
            }
          });
          Object.entries(ownDoneByKey).forEach(([k, v]) => { ship.airUnits[k] = (ship.airUnits[k] || 0) + v; });
          const detailOf = (list) => Object.entries(list.reduce((a, pl) => { a[pl.key] = (a[pl.key] || 0) + 1; return a; }, {}))
            .map(([k, v]) => `${global.SolomonAircraft?.AIRCRAFT_TYPES?.[k]?.short || k} ${v}機`).join('・');
          if (fleet.owner === playerSide) {
            const ownDone = donePlanes.filter((pl) => !(pl.owner && pl.owner !== fleet.owner));
            const foreignDone = donePlanes.length - ownDone.length;
            if (ownDone.length) logs.push(`【艦載機修理完了】${ship.name}で損傷機${ownDone.length}機（${detailOf(ownDone)}）の修理が完了し、稼働機へ復帰しました。`);
            if (foreignDone > 0) logs.push(`【艦載機修理完了】${ship.name}で同盟軍の損傷機${foreignDone}機の修理が完了し、所有者の基地へ戻りました。`);
          } else if (isAlliedFaction(fleet.owner, playerSide)) {
            const playerDone = donePlanes.filter((pl) => pl.owner === playerSide);
            if (playerDone.length) logs.push(`【艦載機修理完了】同盟艦で自軍損傷機${playerDone.length}機（${detailOf(playerDone)}）の修理が完了し、自軍基地へ戻りました。`);
            if (donePlanes.length > playerDone.length) logs.push('【艦載機修理完了】同盟艦隊で損傷機の修理が進んだ模様です（概況のみ）。');
          }
        }
        const merged = new Map();
        remaining.forEach((pl) => {
          const id = `${pl.key}|${pl.severity}|${pl.turnsLeft}|${pl.started ? 1 : 0}|${pl.fresh ? 1 : 0}|${pl.owner || ''}|${pl.awaitingReturn ? 1 : 0}`;
          const cur = merged.get(id) || { key: pl.key, severity: pl.severity, turnsLeft: pl.turnsLeft, count: 0, started: pl.started, ...(pl.fresh ? { fresh: true } : {}), ...(pl.owner ? { owner: pl.owner } : {}), ...(pl.awaitingReturn ? { awaitingReturn: true } : {}) };
          cur.count++; merged.set(id, cur);
        });
        const next = [...merged.values()];
        if (next.length) ship.airRepairQueue = next; else delete ship.airRepairQueue;
        const turn = Number.isFinite(Number(currentTurn)) && currentTurn !== null
          ? Math.max(0, Math.floor(Number(currentTurn))) : null;
        if (partsWaiting > 0 && (fleet.owner === playerSide || isAlliedFaction(fleet.owner, playerSide))) {
          const last = Number.isFinite(Number(ship.airRepairPartsWarnTurn))
            && ship.airRepairPartsWarnTurn !== null && ship.airRepairPartsWarnTurn !== undefined
            ? Math.floor(Number(ship.airRepairPartsWarnTurn)) : null;
          if (last === null || (turn !== null && (turn - last >= 5 || turn < last))) {
            logs.push(fleet.owner === playerSide
              ? `【艦載機修理部品不足】${ship.name}で中破${partsWaiting}機が予備部品不足で着手待ちです（予備部品 アルミ${stock.aluminum}・鉄鋼${stock.iron}）。アルミ・鉄鋼在庫のある自軍・同盟・使用権港へ入港すると自動補充されます。`
              : '【艦載機修理部品不足】同盟艦隊で損傷機修理が予備部品不足で滞っている模様です（概況のみ）。');
            ship.airRepairPartsWarnTurn = turn ?? 0;
          }
        } else if (partsWaiting <= 0) {
          delete ship.airRepairPartsWarnTurn;
        }
      });
    });
    return logs;
  }

  global.SolomonAirDamageRepair = {
    AIR_REPAIR_BALANCE, AIR_REPAIR_PARTS_TARGET, airRepairWaitingCount, airRepairPartsNeed,
    normalizeAirRepairQueue, airRepairQueueCount, baseAirHeldCount, airRepairCapacityOf,
    airRepairNextTurnReturnCount, applyParkedAirDamage, processAirRepairTurn,
    CARRIER_AIR_REPAIR_BALANCE, splitAirCombatLoss, splitAirCombatLossCount,
    enqueueAirRepairDamage, normalizeShipAirRepairQueue, shipAirHeldCount,
    shipAirRepairCapacityOf, shipAirSparePartsCap, replenishShipAirSpareParts,
    applyCarrierDeckDamage, processShipAirRepairTurn, shipAirRepairNextTurnReturnCount,
    shipAirRepairQueueMaxTotal, ensureShipAirSpareParts,
    takePendingAirScrap, exportPendingAirScrap, importPendingAirScrap, recordAirScrap,
    baseScrapShares, foreignAirRepairCountByOwner, shipAirRepairCapacityBonus
  };
})(window);
