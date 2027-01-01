// 旧セーブ移行群: game/logistics.js から切り出し（2026-12-27 保守性・軽量化）。
// 読み込み順: logistics.js の直前、両ページ共通（戦略セーブ読込と
// 戦術ハンドオフ／結果の両経路から使うため）。logistics 側は呼び出し時
// アローの委譲ラッパーで従来の公開API名を維持する。
// 移行ロジック自体は切り出し前と逐語同一で、セーブ形式 v3 は不変。
(function(global) {
  // 廃止艦級の旧セーブ移行（2026-12-19 長鯨 chogei_as → 迅鯨型 jingei_as 統合）。
  // 戦略セーブ読込と戦術ハンドオフ／結果の両経路から呼ぶ（戦術ページは
  // strategic-world を読まないため、両ページ共通のここに置く）。冪等。
  // 艦名は書き換えない（艦隊内検索キーであり、改名は同名衝突の原因になる）。
  const REMOVED_SHIP_CLASS_MIGRATIONS = { chogei_as: 'jingei_as' };
  // 壊れたセーブ（ships非配列・partsにnull等）でも移行が例外を投げて
  // 読込全体を失敗させないよう、容器はすべて配列ガードを通す。
  const migArray = (v) => (Array.isArray(v) ? v : []);
  // 文字列形式の mods（旧形式・壊れたセーブ）も施工済みとして扱われるため、
  // 移行判定の前に配列へ正規化する（文字列のままでは除去をすり抜ける）。
  const migModArray = (v) => (Array.isArray(v) ? v : (typeof v === 'string' && v ? [v] : []));
  function migNormalizeModContainers(sh) {
    global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => {
      if (sh[k] !== undefined) sh[k] = migModArray(sh[k]);
    });
  }
  const migObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  // 改竄セーブの原型由来キー（constructor等）を移行辞書の継承
  // プロパティとして拾わない（ゴミキー生成・例外の防止、監査2027-01-01）。
  const migOwn = (dict, key) => (dict && Object.hasOwn(dict, key) ? dict[key] : undefined);
  function migEachShip(st, fn) {
    const visitFleet = (f) => {
      if (!migObject(f)) return;
      migArray(f.ships).forEach((sh) => { if (migObject(sh)) fn(sh, f.owner); });
    };
    migArray(st.fleets).forEach(visitFleet);
    migArray(st.withdrawnFleets).forEach(visitFleet);
    migArray(st.pendingReinforcements).forEach((r) => visitFleet(migObject(r)?.fleet));
  }
  // 変換先諸元へ吸収される汎用改装を mods/refits/fieldMods から除去する。
  function migStripMods(sh, keys) {
    migNormalizeModContainers(sh);
    global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => {
      if (Array.isArray(sh[k])) sh[k] = sh[k].filter((m) => !keys.includes(m));
    });
  }
  // 移行で無効になる工事の取消。支払い記録があれば全額返還する
  // （制度側の都合による取消のため進捗逓減はしない。冪等: 工事は消える）。
  function migCancelRefitJob(st, sh, owner) {
    const job = migObject(sh.refitJob);
    if (!job) { sh.refitJob = null; return; }
    const base = migArray(st.bases).find((b) => migObject(b) && b.id === job.baseId);
    // 資源キー白名单と上限（手動取消側 refundPaidCost と同じ考え方。
    // 移行は読込時クランプより前に走るため、改竄セーブの任意キー・
    // 巨大値で拠点フィールドや在庫を書き換えさせない）。
    const REFUND_KEYS = global.SolomonConstants.RESOURCE_KEYS;
    if (base && migObject(job.paidCost)) {
      Object.entries(job.paidCost).forEach(([k, v]) => {
        if (REFUND_KEYS.includes(k) && Number.isFinite(v) && v > 0 && typeof base[k] === 'number') {
          base[k] += Math.min(10000, Math.floor(v));
        }
      });
    }
    const paidBy = job.paidBy || owner;
    if (st.historical && paidBy && Number.isFinite(job.paidSkilled) && job.paidSkilled > 0) {
      global.SolomonHistorical?.refundManpower?.(st, paidBy, { skilled: Math.min(30000, Math.floor(job.paidSkilled)) });
    }
    sh.refitJob = null;
  }
  // 艦級変換時に旧艦級の電探装備値（equipment・艦個別上書き）を消し、
  // 変換先諸元の電探へ寄せる（古い値に固定されるのを防ぐ）。
  function migClearRadarOverride(sh) {
    delete sh.surfaceRadarNm;
    delete sh.airRadarNm;
    if (migObject(sh.equipment)) {
      delete sh.equipment.surfaceRadar;
      delete sh.equipment.airRadar;
    }
  }
  // 艦級変換に合わせて区画ラベルを変換先のものへ更新する。
  // 差分保存区画（typeなし）に label を付けると読込側の差分判定を
  // 壊すため、typeのある完全形式の区画にだけ付ける。
  function migRelabelParts(sh, toKey) {
    if (!Array.isArray(sh.parts)) return;
    const labels = global.SolomonShips?.SHIP_CLASSES?.[toKey]?.weaponLabels || {};
    sh.parts.forEach((part) => {
      if (migObject(part) && part.type !== undefined && labels[part.id]) part.label = labels[part.id];
    });
  }
  // 戦闘前スナップショット（所有|艦名|艦級|連番）も変換艦に合わせて
  // 再構築し、突き合わせで生きている艦が沈没と誤判定されないようにする。
  // 同名艦が複数いる場合は変換した隻数分だけ出現順に書き換える。
  function migRebuildSnapshot(st, converted, fromKey, toKey) {
    const snapShips = migObject(st.beforeSnapshot)?.ships;
    if (!converted.length || !migObject(snapShips)) return;
    const pending = {};
    converted.forEach((c) => {
      const k = `${c.owner}|${c.name}`;
      pending[k] = (pending[k] || 0) + 1;
    });
    const rebuilt = {}, counts = {};
    Object.entries(snapShips).forEach(([origKey, v]) => {
      // 壊れたエントリ（owner・艦名欠落）は脱落・undefinedキー化させず元のまま残す
      if (!migObject(v) || typeof v.owner !== 'string' || typeof v.name !== 'string') { rebuilt[origKey] = v; return; }
      const k = `${v.owner}|${v.name}`;
      if (v.classKey === fromKey && pending[k] > 0) {
        v.classKey = toKey;
        pending[k] -= 1;
      }
      const base = `${v.owner}|${v.name}|${v.classKey || ''}`;
      const occ = counts[base] || 0; counts[base] = occ + 1;
      rebuilt[`${base}|${occ}`] = v;
    });
    st.beforeSnapshot.ships = rebuilt;
  }
  // 大和型3時期化（2026-12-20）の旧セーブ移行。旧仕様で1944年型対空機銃
  // 増設（aa_1944）を施工済みの大和型は、1944年改装後艦級へ変換し、
  // 変換先諸元に吸収される aa_1943/aa_1944 を外して二重計上を防ぐ。
  // 未施工艦は新造時仕様のまま残し、改装はプレイヤーの選択とする。
  // aa_1944 工事中の艦は工事を対空兵装大改装へ読み替える。
  // 信濃型・大鳳型・雲龍型は就役時から後期対空諸元を持つため、旧セーブに
  // 残る aa_1944（施工済み・工事中とも）を除去／取消する。
  // 冪等（変換・除去後は再判定に掛からない）。
  function migrateYamatoArmamentStages(st) {
    if (!migObject(st)) return st;
    // 戦略読込では eraYear 正規化より前に走るため、文字列・欠落に耐える
    const eraYear = Number(st.eraYear);
    const canConvert = Number.isFinite(eraYear) && eraYear >= 1944;
    const converted = [];
    const migrateShip = (sh, owner) => {
      const jobKey = migObject(sh.refitJob)?.presetKey;
      if (['shinano_cv', 'taiho_cv', 'unryu_cv'].includes(sh.classKey)) {
        migStripMods(sh, ['aa_1944']);
        if (jobKey === 'aa_1944') migCancelRefitJob(st, sh, owner);
        return;
      }
      if (['yamato_1944_bb', 'yamato_1945_bb'].includes(sh.classKey)) {
        migStripMods(sh, ['aa_1943', 'aa_1944']);
        // すでに到達済みの時期への変換工事は無効（完了時にdeltaが二重計上される）
        if (['aa_1943', 'aa_1944'].includes(jobKey)
          || (sh.classKey === 'yamato_1944_bb' && jobKey === 'yamato_aa_refit_1944')
          || (sh.classKey === 'yamato_1945_bb'
            && ['yamato_aa_refit_1944', 'yamato_final_refit_1945'].includes(jobKey))) {
          migCancelRefitJob(st, sh, owner);
        }
        return;
      }
      if (sh.classKey !== 'yamato_bb' || !canConvert) return;
      const mods = global.SolomonConstants.SHIP_MOD_KEYS
        .flatMap((k) => migModArray(sh[k]));
      if (jobKey === 'aa_1944' && !mods.includes('aa_1944')) {
        sh.refitJob = { ...sh.refitJob, presetKey: 'yamato_aa_refit_1944', label: '対空兵装大改装（両舷副砲撤去・高角砲／機銃増備・13号電探追加）' };
        return;
      }
      if (!mods.includes('aa_1944')) return;
      sh.classKey = 'yamato_1944_bb';
      converted.push({ owner, name: sh.name });
      migStripMods(sh, ['aa_1943', 'aa_1944']);
      migClearRadarOverride(sh);
      // 変換と同時に残る時期変換工事は無効化する（空母化工事は変換先からも有効）
      if (['aa_1943', 'aa_1944', 'yamato_aa_refit_1944'].includes(jobKey)) {
        migCancelRefitJob(st, sh, owner);
      }
      migRelabelParts(sh, 'yamato_1944_bb');
    };
    migEachShip(st, migrateShip);
    migRebuildSnapshot(st, converted, 'yamato_bb', 'yamato_1944_bb');
    return st;
  }
  // 扶桑型対空強化（2026-12-20）の旧セーブ移行。旧仕様で1944年型対空
  // 機銃増設（aa_1944）を施工済みの扶桑型（改装後）は、対空強化艦級へ
  // 変換し、変換先諸元に吸収される aa_1943/aa_1944 を外して二重計上を
  // 防ぐ。未施工艦は改装後のまま残し、改装はプレイヤーの選択とする。
  // aa_1944 工事中の艦は工事を対空強化改装へ読み替える。冪等。
  function migrateFusoAaStage(st) {
    if (!migObject(st)) return st;
    const eraYear = Number(st.eraYear);
    const canConvert = Number.isFinite(eraYear) && eraYear >= 1944;
    const converted = [];
    const migrateShip = (sh, owner) => {
      const jobKey = migObject(sh.refitJob)?.presetKey;
      if (sh.classKey === 'fuso_1944_bb') {
        migStripMods(sh, ['aa_1943', 'aa_1944']);
        if (['aa_1943', 'aa_1944', 'fuso_aa_refit_1944'].includes(jobKey)) {
          migCancelRefitJob(st, sh, owner);
        }
        return;
      }
      if (sh.classKey !== 'fuso_bb' || !canConvert) return;
      const mods = global.SolomonConstants.SHIP_MOD_KEYS
        .flatMap((k) => migModArray(sh[k]));
      if (jobKey === 'aa_1944' && !mods.includes('aa_1944')) {
        sh.refitJob = { ...sh.refitJob, presetKey: 'fuso_aa_refit_1944', label: '対空強化改装（25mm機銃大量増設・電探装備）' };
        return;
      }
      if (!mods.includes('aa_1944')) return;
      sh.classKey = 'fuso_1944_bb';
      converted.push({ owner, name: sh.name });
      migStripMods(sh, ['aa_1943', 'aa_1944']);
      migClearRadarOverride(sh);
      if (['aa_1943', 'aa_1944', 'fuso_aa_refit_1944'].includes(jobKey)) {
        migCancelRefitJob(st, sh, owner);
      }
      migRelabelParts(sh, 'fuso_1944_bb');
    };
    migEachShip(st, migrateShip);
    migRebuildSnapshot(st, converted, 'fuso_bb', 'fuso_1944_bb');
    return st;
  }
  // 長門型・金剛型対空強化（2026-12-23 改装経路第2段階）の旧セーブ移行。
  // 旧仕様で aa_1944 施工済みの②は③対空強化艦級へ変換し、工事中は
  // 対空強化改装へ読み替える。③に残る汎用改装は外す。冪等。
  function migrateNagatoKongoAaStage(st) {
    if (!migObject(st)) return st;
    const eraYear = Number(st.eraYear);
    const canConvert = Number.isFinite(eraYear) && eraYear >= 1944;
    const specs = [
      { from: 'nagato_bb', to: 'nagato_1944_bb', preset: 'nagato_aa_refit_1944', label: '対空強化改装（25mm機銃大量増設・電探増備）' },
      { from: 'kongo_bb', to: 'kongo_1944_bb', preset: 'kongo_aa_refit_1944', label: '対空強化改装（25mm機銃大量増設・副砲一部撤去・電探増備）' }
    ];
    specs.forEach((spec) => {
      const converted = [];
      migEachShip(st, (sh, owner) => {
        const jobKey = migObject(sh.refitJob)?.presetKey;
        if (sh.classKey === spec.to) {
          migStripMods(sh, ['aa_1943', 'aa_1944']);
          if (['aa_1943', 'aa_1944', spec.preset].includes(jobKey)) migCancelRefitJob(st, sh, owner);
          return;
        }
        if (sh.classKey !== spec.from || !canConvert) return;
        const mods = global.SolomonConstants.SHIP_MOD_KEYS.flatMap((k) => migModArray(sh[k]));
        if (jobKey === 'aa_1944' && !mods.includes('aa_1944')) {
          sh.refitJob = { ...sh.refitJob, presetKey: spec.preset, label: spec.label };
          return;
        }
        if (!mods.includes('aa_1944')) return;
        sh.classKey = spec.to;
        converted.push({ owner, name: sh.name });
        migStripMods(sh, ['aa_1943', 'aa_1944']);
        migClearRadarOverride(sh);
        if (['aa_1943', 'aa_1944', spec.preset].includes(jobKey)) migCancelRefitJob(st, sh, owner);
        migRelabelParts(sh, spec.to);
      });
      migRebuildSnapshot(st, converted, spec.from, spec.to);
    });
    return st;
  }
  // 青葉・古鷹プリセット分離（2026-12-24 改装経路第3段階）の旧セーブ移行。
  // 共通プリセット ca_early_modernize の工事中は艦級に応じた型別
  // プリセットへ読み替える（読み替えないと完了時に変換先が引けず、
  // 工事だけ終わって改装前のままになる）。施工済みとして残る分も
  // 型別キーへ寄せる。冪等。
  function migrateAobaFurutakaPresetSplit(st) {
    if (!migObject(st)) return st;
    const byClass = {
      aoba_early_ca: ['aoba_modernize', '近代化改装（20.3cm砲換装・四連装魚雷・射出機換装）'],
      furutaka_early_ca: ['furutaka_modernize', '近代化改装（20.3cm連装砲・四連装魚雷・射出機換装）']
    };
    migEachShip(st, (sh, owner) => {
      const spec = byClass[sh.classKey];
      global.SolomonConstants.SHIP_MOD_KEYS.forEach((k) => {
        if (Array.isArray(sh[k])) {
          sh[k] = sh[k].map((m) => (m === 'ca_early_modernize' && spec ? spec[0] : m))
            .filter((m) => m !== 'ca_early_modernize');
        }
      });
      if (migObject(sh.refitJob)?.presetKey === 'ca_early_modernize') {
        if (spec) {
          sh.refitJob = { ...sh.refitJob, presetKey: spec[0], label: spec[1] };
        } else {
          // 変換済み艦級など読み替え先が無い旧工事は、未知プリセットのまま
          // 完了して汎用改装として残らないよう返還取消する（監査2026-12-24）。
          migCancelRefitJob(st, sh, owner);
        }
      }
    });
    return st;
  }
  // 英主力艦の艦級分割（2026-12-25 判断2）の旧セーブ移行。
  // 旧艦級キー（uk_renown_bc／uk_queen_elizabeth_bb）は大改装後レナウン／
  // QE・ヴァリアント型として残るため、艦名がレパルス／ウォースパイトの
  // 艦だけを新艦級へ移す。汎用名（「リナウン級巡洋戦艦1号」等）は
  // どちらの形態か特定できないため旧キーのまま残し、生涯上限を超えた
  // 保有も消さない（新規派遣だけが上限で止まる）。建造中・本土枠ジョブと
  // 沈没記録も艦名で同じ判定をする。移行後に migrateLateAaMods が走り、
  // 1944年派遣型に残る旧仕様の aa_1942／aa_1944 は基礎諸元へ吸収されて
  // 外れる。冪等（変換後は旧キーに掛からない）。
  function migrateUkCapitalShipSplit(st) {
    if (!migObject(st)) return st;
    const byName = {
      uk_renown_bc: { 'レパルス': 'uk_repulse_bc' },
      uk_queen_elizabeth_bb: { 'ウォースパイト': 'uk_warspite_bb' }
    };
    const converted = { uk_repulse_bc: [], uk_warspite_bb: [] };
    // 汎用名（「リナウン級巡洋戦艦1号」等）の旧艦は、分割前の生成名では
    // 艦名一致が発火しないため、セーブ年代で形態を推定する（監査2026-12-25
    // B2）。1943年以前のセーブで旧キーにいる艦は派遣初期形態（レパルス／
    // ウォースパイト）として1隻だけ移し艦名も付け替える。1944年以降は
    // 大改装後形態として旧キーに残す。2隻目以降は旧キーのまま残し、
    // 生涯上限を超えた保有も消さない。
    const eraYear = Number(st.eraYear) || 1935;
    const genericTo = eraYear <= 1943
      ? { uk_renown_bc: { to: 'uk_repulse_bc', name: 'レパルス', pattern: /リナウン級/ },
          uk_queen_elizabeth_bb: { to: 'uk_warspite_bb', name: 'ウォースパイト', pattern: /クイーン・エリザベス級/ } }
      : {};
    const genericUsed = {};
    migEachShip(st, (sh, owner) => {
      let to = Object.hasOwn(byName, sh.classKey) && Object.hasOwn(byName[sh.classKey], sh.name)
        ? byName[sh.classKey][sh.name] : null;
      if (!to) {
        const g = Object.hasOwn(genericTo, sh.classKey) ? genericTo[sh.classKey] : null;
        if (g && g.pattern.test(sh.name || '') && !genericUsed[g.to]
          && !converted[g.to].length) {
          to = g.to; genericUsed[g.to] = true; sh.name = g.name;
        }
      }
      if (!to) return;
      sh.classKey = to;
      converted[to].push({ owner, name: sh.name });
      migClearRadarOverride(sh);
      migRelabelParts(sh, to);
    });
    migArray(st.sunkShipRecords).forEach((r) => {
      const ship = migObject(migObject(r)?.ship);
      const to = ship && Object.hasOwn(byName, ship.classKey) && Object.hasOwn(byName[ship.classKey], ship.name) ? byName[ship.classKey][ship.name] : null;
      if (to) ship.classKey = to;
    });
    [...migArray(st.buildQueue), ...migArray(migObject(st.ukOffmap)?.queue)]
      .forEach((q) => {
        if (!migObject(q)) return;
        const to = Object.hasOwn(byName, q.classKey) && Object.hasOwn(byName[q.classKey], q.shipName) ? byName[q.classKey][q.shipName] : null;
        if (to) q.classKey = to;
      });
    migRebuildSnapshot(st, converted.uk_repulse_bc, 'uk_renown_bc', 'uk_repulse_bc');
    migRebuildSnapshot(st, converted.uk_warspite_bb, 'uk_queen_elizabeth_bb', 'uk_warspite_bb');
    // 識別図譜は分割前の観測を両形態へ引き継ぐ（監査2026-12-25 B3）。
    // 旧キーの識別が大改装後形態だけに残ると、レパルス1941年形態が
    // 未識別に戻り、逆に大改装後諸元が旧観測で開示される。
    const intelCatalog = migObject(st.intelCatalog);
    if (intelCatalog) {
      const pairs = [['uk_renown_bc', 'uk_repulse_bc'], ['uk_queen_elizabeth_bb', 'uk_warspite_bb']];
      Object.values(intelCatalog).forEach((obs) => {
        const ships = migObject(migObject(obs)?.ships);
        if (!ships) return;
        pairs.forEach(([oldKey, newKey]) => {
          const oldV = migObject(ships[oldKey]);
          if (!oldV) return;
          const cur = migObject(ships[newKey]) || { lv: 0, notes: [] };
          ships[newKey] = {
            lv: Math.max(Number(cur.lv) || 0, Number(oldV.lv) || 0),
            notes: Array.from(new Set([...migArray(cur.notes), ...migArray(oldV.notes)]))
          };
        });
      });
    }
    return st;
  }
  // レキシントン級専用1942年改装（2026-12-28）の旧セーブ移行。
  // 旧仕様では汎用 aa_1942（18日）で砲塔撤去・両用砲換装まで表していた
  // ため、施工済みは専用改装へ読み替える。1943年型・1944年型だけを
  // 施工済みの艦は到達値を変えないよう専用改装を補い（吸収計算で
  // 対空は不変）、後段工事中は前提迂回を残さないため取消して全額返還
  // する。migrateLateAaMods より前に走らせ、aa_1942 が候補外として
  // 除去される前に読み替える。冪等・形式v3不変。
  function migrateLexingtonRefit(st) {
    if (!migObject(st)) return st;
    const LEX = 'lexington_aa_refit_1942';
    const label = global.SolomonShips?.REFIT_PRESETS?.[LEX]?.label || LEX;
    const convertShip = (sh, owner) => {
      if (!migObject(sh) || sh.classKey !== 'lexington_cv') return;
      migNormalizeModContainers(sh);
      const keys = global.SolomonConstants.SHIP_MOD_KEYS;
      const mods = keys.flatMap((k) => migModArray(sh[k]));
      const hasLex = mods.includes(LEX);
      const hasLater = mods.includes('aa_1943') || mods.includes('aa_1944');
      keys.forEach((k) => {
        if (!Array.isArray(sh[k])) return;
        sh[k] = sh[k].map((m) => (m === 'aa_1942' ? LEX : m));
        sh[k] = [...new Set(sh[k])];
      });
      if (!hasLex && !mods.includes('aa_1942') && hasLater) {
        // 後段だけ施工済みの旧艦: 専用改装を施工済みとして補う
        const target = Array.isArray(sh.refits) ? 'refits'
          : Array.isArray(sh.mods) ? 'mods' : 'refits';
        if (!Array.isArray(sh[target])) sh[target] = [];
        if (!sh[target].includes(LEX)) sh[target].push(LEX);
      }
      const job = migObject(sh.refitJob);
      if (job?.presetKey === 'aa_1942') {
        sh.refitJob = { ...job, presetKey: LEX, label };
      } else if ((job?.presetKey === 'aa_1943' || job?.presetKey === 'aa_1944')
        && !hasLex && !mods.includes('aa_1942') && !hasLater) {
        migCancelRefitJob(st, sh, owner);
      }
    };
    migEachShip(st, convertShip);
    migArray(st.sunkShipRecords).forEach((r) => {
      const ship = migObject(migObject(r)?.ship);
      if (ship) convertShip(ship, migObject(r)?.owner);
    });
    return st;
  }
  // 汎用対空・対潜改装の旧セーブ移行（2026-12-20）。
  // 現在の艦級で施工できない改装（後期諸元へ吸収済み、両方累積の対象外、
  // 潜水艦への対潜改装など）が施工済み・工事中なら除去／取消して
  // 二重計上を防ぐ。工事取消は支払い記録があれば全額返還する。
  // あわせて区画名を現在の艦級・改装・陣営に合わせて直し、連合艦に
  // 「25mm三連装機銃群」が残らないようにする。冪等。
  function migrateLateAaMods(st) {
    if (!migObject(st)) return st;
    const shipApi = global.SolomonShips;
    const classes = shipApi?.SHIP_CLASSES || {};
    const presets = shipApi?.REFIT_PRESETS || {};
    migEachShip(st, (sh, owner) => {
      migNormalizeModContainers(sh);
      const cls = classes[sh.classKey];
      if (!cls) return;
      const allowed = new Set(cls.refitOptions || []);
      const buildMin = cls.build?.minYear;
      const strip = ['aa_1942', 'aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense', 'apd_transport'].filter((rk) => {
        if (!allowed.has(rk)) return true;
        // バサースト級RIN型は基礎値が改装前値のため対潜改装候補を残す例外
        // （正規化・見積もり・UIと揃える。2027-01-01護衛空母対空監査）
        if (sh.classKey === 'rin_bathurst_corvette' && rk === 'asw_upgrade') return false;
        return ['aa_1942', 'aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense', 'apd_transport'].includes(rk)
          && Number.isFinite(buildMin) && buildMin >= (presets[rk]?.minYear || 0);
      });
      // レキシントン級専用1942年改装は変換型でないため上の剥離に掛からない。
      // 他艦級へ施工済み・工事中として残ると対空+4が二重計上になるため剥がす。
      const dedicatedStrip = sh.classKey === 'lexington_cv' ? [] : ['lexington_aa_refit_1942'];
      // 変換型プリセットは完了時に艦級へ吸収され施工済みとして残らない。
      // 残っていると変換先諸元へdeltaが二重計上される（香取型対潜掃討艦に
      // katori_asw_refit が残ると対潜14+14=28。監査2026-12-23）。
      // 変換元でない艦級への変換工事も、完了時に汎用改装として
      // deltaだけ付くため取消して返還する。
      const convertPresets = Object.entries(presets)
        .filter(([, pr]) => pr?.convertMap).map(([rk]) => rk);
      // 中間増備＋1943＋1944の三重累積が旧セーブに残っていれば
      // 1943分を外す（2026-12-24 日本戦闘艦の年代粒度）。
      const shipMods = global.SolomonConstants.SHIP_MOD_KEYS.flatMap((k) => migModArray(sh[k]));
      if (shipMods.includes('aa_defense') && shipMods.includes('aa_1943')
        && shipMods.includes('aa_1944') && !strip.includes('aa_1943')) strip.push('aa_1943');
      const allStrip = [...new Set([...strip, ...convertPresets, ...dedicatedStrip])];
      if (allStrip.length) migStripMods(sh, allStrip);
      const jobKey = migObject(sh.refitJob)?.presetKey;
      const jobPreset = jobKey ? presets[jobKey] : null;
      if (strip.includes(jobKey) || dedicatedStrip.includes(jobKey)
        || (jobPreset?.convertMap && !jobPreset.convertMap[sh.classKey])) {
        migCancelRefitJob(st, sh, owner);
      }
      if (Array.isArray(sh.parts) && shipApi?.createShipParts) {
        const mods = global.SolomonConstants.SHIP_MOD_KEYS.flatMap((k) => migModArray(sh[k]));
        const labels = new Map(shipApi.createShipParts(sh.classKey, mods)
          .filter((p) => p.type === 'secGun').map((p) => [p.id, p.label]));
        sh.parts.forEach((part) => {
          if (migObject(part) && part.type === 'secGun' && labels.has(part.id)) part.label = labels.get(part.id);
        });
      }
    });
    return st;
  }
  // 国別徴用輸送船（2026-12-20）の旧セーブ移行。旧汎用艦級
  // requisitioned_tp は全陣営共通だったため、所有陣営が分かる容器
  // （艦隊・沈没記録・建造キュー・上限台帳・作戦報告）では所有者で
  // 国別艦級へ変換する。識別図譜だけではどの国の船を見たか分からない
  // ため、状態内に残る旧汎用船の所有者が1陣営だけの場合に限りその
  // 国別艦級へ引き継ぎ、特定できない場合は古い識別記録を落とす
  // （全13陣営へ複写すると、見ていない国の諸元まで筒抜けになる）。
  // 建造中ジョブの支払い済み船腹（旧仕様6,000トン）は記録どおり残し、
  // 取消時に全額戻せるようにする。冪等。
  function migrateNationalRequisitionedTransports(st) {
    if (!migObject(st)) return st;
    const defs = global.SolomonShips?.REQUISITIONED_TRANSPORT_DEFS || {};
    const keyFor = (owner) => defs[owner]?.classKey || null;
    const OLD_KEY = 'requisitioned_tp';
    const baseOwnerById = new Map(migArray(st.bases)
      .filter((b) => migObject(b) && b.id).map((b) => [b.id, b.owner]));
    // 識別図譜の引き継ぎ先判定用に、変換前の所有者を集める
    const intelOwners = new Set();
    const noteOwner = (owner, classKey) => {
      if (classKey === OLD_KEY && keyFor(owner)) intelOwners.add(owner);
    };
    migEachShip(st, (sh, owner) => noteOwner(owner, sh.classKey));
    const fleetOwnerById = new Map();
    const noteFleetOwner = (f) => { if (migObject(f) && f.id) fleetOwnerById.set(f.id, f.owner); };
    migArray(st.fleets).forEach(noteFleetOwner);
    migArray(st.withdrawnFleets).forEach(noteFleetOwner);
    migArray(st.pendingReinforcements).forEach((r) => noteFleetOwner(migObject(r)?.fleet));
    migArray(st.sunkShipRecords).forEach((r) => noteOwner(
      migObject(r)?.owner || fleetOwnerById.get(migObject(r)?.fleetId),
      migObject(migObject(r)?.ship)?.classKey));
    migArray(st.buildQueue).forEach((q) => {
      if (migObject(q) && q.kind === 'requisition') {
        noteOwner(q.owner || baseOwnerById.get(q.baseId), q.classKey);
      }
    });
    Object.entries(migObject(migObject(st.beforeSnapshot)?.ships) || {})
      .forEach(([origKey, v]) => {
        if (migObject(v)) noteOwner(v.owner || String(origKey).split('|')[0], v.classKey);
      });

    // 所有者が特定できない旧汎用船は、未知艦級として駆逐艦相当に
    // 化けないよう除去する（通常セーブでは艦隊所有者が必ずある）。
    const pruneUnknownOwnerShips = (fleet) => {
      if (!migObject(fleet) || !Array.isArray(fleet.ships)) return;
      fleet.ships = fleet.ships.filter((sh) => !(migObject(sh)
        && sh.classKey === OLD_KEY && !keyFor(fleet.owner)));
    };
    migArray(st.fleets).forEach(pruneUnknownOwnerShips);
    migArray(st.withdrawnFleets).forEach(pruneUnknownOwnerShips);
    migArray(st.pendingReinforcements).forEach((r) => pruneUnknownOwnerShips(migObject(r)?.fleet));
    migEachShip(st, (sh, owner) => {
      if (sh.classKey !== OLD_KEY) return;
      const toKey = keyFor(owner);
      if (!toKey) return;
      sh.classKey = toKey;
      if (!(Number.isFinite(sh.paidShippingTonnage) && sh.paidShippingTonnage > 0)) sh.paidShippingTonnage = 6000; // 旧汎用時代の支払いを刻む（除籍返還を実支払いに合わせる）
      migRelabelParts(sh, toKey);
    });
    if (Array.isArray(st.sunkShipRecords)) {
      st.sunkShipRecords = st.sunkShipRecords.filter((r) => {
        const ship = migObject(migObject(r)?.ship);
        if (!ship || ship.classKey !== OLD_KEY) return true;
        const owner = migObject(r)?.owner || fleetOwnerById.get(migObject(r)?.fleetId);
        const toKey = keyFor(owner);
        if (!toKey) return false;
        r.owner = owner;
        ship.classKey = toKey;
        return true;
      });
    }
    if (Array.isArray(st.buildQueue)) {
      st.buildQueue = st.buildQueue.filter((q) => {
        if (!migObject(q) || q.classKey !== OLD_KEY) return true;
        const owner = q.owner || baseOwnerById.get(q.baseId);
        const toKey = q.kind === 'requisition' ? keyFor(owner) : null;
        if (!toKey) return false;
        q.owner = owner;
        q.classKey = toKey;
        q.legacyRequisitionPaid = true; // 旧汎用6,000トン支払いの保持を明示（改竄クランプの例外）
        return true;
      });
    }
    // 英国本土枠は新造艦の回航枠であり、徴用船の入る経路はない。
    // 旧汎用キーを英国艦級へ変換すると、船腹引き出しなしに到着する
    // ジョブとして妥当化してしまうため、本土枠内の旧キーは除去する。
    const ukOffmap = migObject(st.ukOffmap);
    if (ukOffmap && Array.isArray(ukOffmap.queue)) {
      ukOffmap.queue = ukOffmap.queue.filter((q) => !(migObject(q) && q.classKey === OLD_KEY));
    }
    const ledger = migObject(st.limitedUnitLedger);
    if (ledger) {
      const finite = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
      Object.entries(ledger).forEach(([side, sideLedger]) => {
        if (!migObject(sideLedger)) return;
        const toKey = keyFor(side);
        const ok = `ship:${OLD_KEY}`;
        if (!Object.prototype.hasOwnProperty.call(sideLedger, ok)) return;
        if (!toKey) { delete sideLedger[ok]; return; }
        const nk = `ship:${toKey}`;
        sideLedger[nk] = finite(sideLedger[nk]) + finite(sideLedger[ok]);
        delete sideLedger[ok];
      });
    }
    const intelCatalog = migObject(st.intelCatalog);
    if (intelCatalog) {
      const onlyOwner = intelOwners.size === 1 ? [...intelOwners][0] : null;
      const toKey = onlyOwner ? keyFor(onlyOwner) : null;
      Object.values(intelCatalog).forEach((obs) => {
        const ships = migObject(migObject(obs)?.ships);
        if (!ships || !(OLD_KEY in ships)) return;
        if (toKey) {
          const oldV = migObject(ships[OLD_KEY]) || {}, cur = migObject(ships[toKey]) || { lv: 0, notes: [] };
          ships[toKey] = {
            lv: Math.max(Number(cur.lv) || 0, Number(oldV.lv) || 0),
            notes: Array.from(new Set([...migArray(cur.notes), ...migArray(oldV.notes)]))
          };
        }
        delete ships[OLD_KEY];
      });
    }
    const snapShips = migObject(st.beforeSnapshot)?.ships;
    if (migObject(snapShips)) {
      const rebuilt = {}, counts = {};
      Object.entries(snapShips).forEach(([origKey, v]) => {
        if (!migObject(v) || typeof v.name !== 'string') {
          rebuilt[origKey] = v;
          return;
        }
        if (v.classKey === OLD_KEY) {
          const owner = keyFor(v.owner) ? v.owner : String(origKey).split('|')[0];
          if (!keyFor(owner)) return; // 所有者不明の旧記録は沈没誤判定を避けて落とす
          v.owner = owner;
          v.classKey = keyFor(owner);
        }
        if (typeof v.owner !== 'string') {
          rebuilt[origKey] = v;
          return;
        }
        const base = `${v.owner}|${v.name}|${v.classKey || ''}`;
        const occ = counts[base] || 0; counts[base] = occ + 1;
        rebuilt[`${base}|${occ}`] = v;
      });
      st.beforeSnapshot.ships = rebuilt;
    }
    return st;
  }
  // 特設砲艦・特設駆潜艇の分割（2026-12-23）: aux_gunboat キーは特設砲艦
  // として残るため JP/MAN 所有はそのまま。SU 所有分だけ国境警備哨戒艦
  // su_patrol_ship へ付け替える（旧初期艦隊4隻の JP 艦級流用是正）。冪等。
  // 識別図譜の aux_gunboat 記録は観測対象の陣営を特定できないため
  // 特設砲艦として残す。
  function migrateAuxGunboatSplit(st) {
    if (!migObject(st)) return st;
    const OLD_KEY = 'aux_gunboat', NEW_KEY = 'su_patrol_ship';
    const baseOwnerById = new Map(migArray(st.bases)
      .filter((b) => migObject(b) && b.id).map((b) => [b.id, b.owner]));
    const fleetOwnerById = new Map();
    const noteFleetOwner = (f) => { if (migObject(f) && f.id) fleetOwnerById.set(f.id, f.owner); };
    migArray(st.fleets).forEach(noteFleetOwner);
    migArray(st.withdrawnFleets).forEach(noteFleetOwner);
    migArray(st.pendingReinforcements).forEach((r) => noteFleetOwner(migObject(r)?.fleet));
    migEachShip(st, (sh, owner) => {
      if (sh.classKey === OLD_KEY && owner === 'SU') {
        sh.classKey = NEW_KEY;
        migRelabelParts(sh, NEW_KEY);
      }
    });
    // owner欠落の沈没記録は、ソ連初期配備4隻の固有名ならSUと特定できる。
    const SU_PATROL_NAMES = ['ヴォロフスキー', 'クラスヌイ・ヴィンペル', 'ジェルジンスキー', 'キーロフ'];
    migArray(st.sunkShipRecords).forEach((r) => {
      const ship = migObject(migObject(r)?.ship);
      if (!ship || ship.classKey !== OLD_KEY) return;
      const owner = migObject(r)?.owner || fleetOwnerById.get(migObject(r)?.fleetId)
        || (SU_PATROL_NAMES.includes(ship.name) ? 'SU' : null);
      if (owner === 'SU') { r.owner = owner; ship.classKey = NEW_KEY; }
    });
    // SU所有の建造ジョブは変換先が建造不可艦級のため、完成させず取消して
    // 支払いを返還する（正規の旧セーブには入り得ないが、無返還取消や
    // 建造不可艦の新規就役を防ぐ。監査2026-12-23）。
    if (Array.isArray(st.buildQueue)) {
      st.buildQueue = st.buildQueue.filter((q) => {
        if (!migObject(q) || q.classKey !== OLD_KEY) return true;
        const owner = q.owner || baseOwnerById.get(q.baseId);
        if (owner !== 'SU') return true;
        const base = migArray(st.bases).find((b) => migObject(b) && b.id === q.baseId);
        const REFUND_KEYS = ['heavyOil', 'iron', 'cement', 'machineTools', 'ammo'];
        if (base && migObject(q.paidCost)) {
          Object.entries(q.paidCost).forEach(([k, v]) => {
            if (REFUND_KEYS.includes(k) && Number.isFinite(v) && v > 0 && typeof base[k] === 'number') {
              base[k] += Math.min(10000, Math.floor(v));
            }
          });
        }
        if (st.historical && Number.isFinite(q.paidSkilled) && q.paidSkilled > 0) {
          global.SolomonHistorical?.refundManpower?.(st, 'SU', { skilled: Math.min(30000, Math.floor(q.paidSkilled)) });
        }
        if (st.historical && Number.isFinite(q.paidShippingTonnage) && q.paidShippingTonnage > 0) {
          global.SolomonHistorical?.refundShippingTonnage?.(st, 'SU', Math.min(100000, Math.floor(q.paidShippingTonnage)));
        }
        return false;
      });
    }
    const ledger = migObject(st.limitedUnitLedger);
    const suLedger = migObject(ledger?.SU);
    if (suLedger && Object.prototype.hasOwnProperty.call(suLedger, `ship:${OLD_KEY}`)) {
      const finite = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
      suLedger[`ship:${NEW_KEY}`] = finite(suLedger[`ship:${NEW_KEY}`])
        + finite(suLedger[`ship:${OLD_KEY}`]);
      delete suLedger[`ship:${OLD_KEY}`];
    }
    const snapShips = migObject(st.beforeSnapshot)?.ships;
    if (migObject(snapShips)) {
      const rebuilt = {}, counts = {};
      Object.entries(snapShips).forEach(([origKey, v]) => {
        if (!migObject(v) || typeof v.name !== 'string') { rebuilt[origKey] = v; return; }
        if (v.classKey === OLD_KEY) {
          const owner = typeof v.owner === 'string' ? v.owner : String(origKey).split('|')[0];
          if (owner === 'SU') { v.owner = owner; v.classKey = NEW_KEY; }
        }
        if (typeof v.owner !== 'string') { rebuilt[origKey] = v; return; }
        const base = `${v.owner}|${v.name}|${v.classKey || ''}`;
        const occ = counts[base] || 0; counts[base] = occ + 1;
        rebuilt[`${base}|${occ}`] = v;
      });
      st.beforeSnapshot.ships = rebuilt;
    }
    return st;
  }
  // if改修の廃止（2026-12-26）: 旧セーブで施工・生産済みの仮想改修型を
  // 改修元へ寄せ、廃止キット技術の研究状態を除去する。M4ジャンボだけは
  // 史実型式M4A3E2へ寄せ替え、旧キット技術も新開発ノードへ移す。
  // 戦略セーブ読込（拠点・備蓄の未知キー除去より前）と戦術ハンドオフの
  // 両経路から migrateRemovedShipClasses 経由で呼ぶ。冪等・形式v3不変。
  const REMOVED_IF_ITEM_MIGRATIONS = {
    zero_armor: 'zero_52', zero_engine: 'zero_52',
    type97_longgun: 'type97_chiha', f4u_rocket: 'f4u_corsair',
    b29_incendiary: 'b29_superfortress', m4_jumbo: 'm4a3e2_jumbo'
  };
  const REMOVED_IF_TECHS = [
    'jp_mod_zero_armor', 'jp_mod_zero_engine', 'jp_mod_chiha_long',
    'us_mod_f4u_rocket', 'us_mod_b29_inc'
  ];
  const REMOVED_IF_TECH_MIGRATIONS = { us_mod_m4_jumbo: 'us_wpn_m4a3e2' };
  const ifRefitMigratedStates = new WeakSet();
  function migrateRemovedIfRefits(st) {
    if (!migObject(st) || ifRefitMigratedStates.has(st)) return st;
    ifRefitMigratedStates.add(st);
    const targetNameOf = (key) => migOwn(global.SolomonAircraft?.AIRCRAFT_TYPES, key)?.name
      || migOwn(global.SolomonGround?.GROUND_WEAPON_TYPES, key)?.name || key;
    const seen = new WeakSet();
    const mergeIntel = (bag, oldKey, targetKey) => {
      const oldV = migObject(bag[oldKey]) || {};
      const cur = migObject(bag[targetKey]) || { lv: 0, notes: [] };
      bag[targetKey] = {
        lv: Math.max(Number(cur.lv) || 0, Number(oldV.lv) || 0),
        notes: Array.from(new Set([...migArray(cur.notes), ...migArray(oldV.notes)]))
      };
      delete bag[oldKey];
    };
    const walk = (node) => {
      if (!node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      if (Array.isArray(node)) {
        let replaced = false;
        for (let i = node.length - 1; i >= 0; i--) {
          if (REMOVED_IF_TECHS.includes(node[i])) node.splice(i, 1);
          else if (migOwn(REMOVED_IF_TECH_MIGRATIONS, node[i])) { node[i] = migOwn(REMOVED_IF_TECH_MIGRATIONS, node[i]); replaced = true; }
          else if (migOwn(REMOVED_IF_ITEM_MIGRATIONS, node[i])) { node[i] = migOwn(REMOVED_IF_ITEM_MIGRATIONS, node[i]); replaced = true; }
          else walk(node[i]);
        }
        // 付け替えで生じた重複（優先順位リスト等）は先勝ちで畳む。
        // 廃止キーを含まない配列（ログ・艦名列等）は一切触らない。
        if (replaced) {
          const dedup = [];
          node.forEach((v) => { if (typeof v !== 'string' || !dedup.includes(v)) dedup.push(v); });
          if (dedup.length !== node.length) node.splice(0, node.length, ...dedup);
        }
        return;
      }
      Object.keys(node).forEach((k) => {
        if (REMOVED_IF_TECHS.includes(k)
          || [...REMOVED_IF_TECHS, ...Object.keys(REMOVED_IF_TECH_MIGRATIONS)]
            .some((t) => k.endsWith(`:${t}`))) {
          delete node[k];
          return;
        }
        if (migOwn(REMOVED_IF_TECH_MIGRATIONS, k)) {
          const targetKey = migOwn(REMOVED_IF_TECH_MIGRATIONS, k);
          const v = node[k];
          delete node[k];
          if (Number.isFinite(v)) {
            node[targetKey] = Math.max(Number.isFinite(node[targetKey]) ? node[targetKey] : 0, v);
          } else if (!(targetKey in node)) node[targetKey] = v;
          return;
        }
        if (migOwn(REMOVED_IF_ITEM_MIGRATIONS, k)) {
          const targetKey = migOwn(REMOVED_IF_ITEM_MIGRATIONS, k);
          const v = node[k];
          delete node[k];
          if (Number.isFinite(v)) {
            const cur = Number.isFinite(node[targetKey]) ? node[targetKey] : 0;
            node[targetKey] = cur + v;
          } else if (migObject(v) && ('lv' in v || 'notes' in v)) {
            node[k] = v;
            mergeIntel(node, k, targetKey);
          }
          return;
        }
        const ledgerMatch = Object.keys(REMOVED_IF_ITEM_MIGRATIONS).find((old) => k.endsWith(`:${old}`));
        if (ledgerMatch && Number.isFinite(node[k])) {
          const nk = `${k.slice(0, k.length - ledgerMatch.length)}${REMOVED_IF_ITEM_MIGRATIONS[ledgerMatch]}`;
          node[nk] = (Number.isFinite(node[nk]) ? node[nk] : 0) + node[k];
          delete node[k];
          return;
        }
        const v = node[k];
        if (typeof v === 'string' && migOwn(REMOVED_IF_ITEM_MIGRATIONS, v)
          && ['itemKey', 'airKey', 'typeKey', 'aircraftKey', 'weaponKey', 'groundKey', 'from', 'to'].includes(k)) {
          node[k] = migOwn(REMOVED_IF_ITEM_MIGRATIONS, v);
          if (k === 'itemKey' && typeof node.itemName === 'string') node.itemName = targetNameOf(node[k]);
          return;
        }
        if (typeof v === 'string' && migOwn(REMOVED_IF_TECH_MIGRATIONS, v)
          && ['techKey', 'researchKey', 'nodeKey'].includes(k)) {
          node[k] = migOwn(REMOVED_IF_TECH_MIGRATIONS, v);
          return;
        }
        walk(v);
      });
    };
    walk(st);
    return st;
  }
  // 旧名称の互換エイリアス（零戦分だけを指していた呼び出し元向け）。
  const migrateRemovedZeroIfRefits = migrateRemovedIfRefits;
  // 共有区分の国別分割移行（2026-12-31）: ホークII/IIIは中華民国専用へ戻し
  // タイ分を th_hawk_2/th_hawk_3 へ、ワピチは豪州専用化して英国分を
  // in_wapiti へ付け替える。所有文脈が一致する容器だけを変換し、
  // 中華民国・豪州所有分と chinaProcurement 台帳は変換しない。
  // pendingAirScrap は航空機キーを持たないため対象外。冪等（旧キーは消える）。
  const SHARED_AIRCRAFT_SPLITS = {
    TH: { hawk_2: 'th_hawk_2', hawk_3: 'th_hawk_3' },
    UK: { westland_wapiti: 'in_wapiti' }
  };
  function migMoveAirCounts(dict, map) {
    if (!migObject(dict)) return;
    Object.entries(map).forEach(([oldKey, newKey]) => {
      if (!(oldKey in dict)) return;
      const v = dict[oldKey];
      if (Number.isFinite(v) && v > 0) {
        dict[newKey] = (Number.isFinite(dict[newKey]) ? dict[newKey] : 0) + v;
      }
      delete dict[oldKey];
    });
  }
  function migRenameAirRepairQueue(queue, map) {
    migArray(queue).forEach((entry) => {
      if (migObject(entry) && migOwn(map, entry.key)) entry.key = migOwn(map, entry.key);
    });
  }
  function migrateSharedAircraftSplits(st) {
    if (!migObject(st)) return st;
    const mapOf = (owner) => migOwn(SHARED_AIRCRAFT_SPLITS, owner) || null;
    migArray(st.bases).forEach((base) => {
      if (!migObject(base)) return;
      const map = mapOf(base.owner);
      if (!map) return;
      migMoveAirCounts(base.airUnits, map);
      migRenameAirRepairQueue(base.airRepairQueue, map);
    });
    migEachShip(st, (sh, owner) => {
      const map = mapOf(owner);
      if (!map) return;
      migMoveAirCounts(sh.airUnits, map);
      migRenameAirRepairQueue(sh.airRepairQueue, map);
    });
    const visitFleetCargo = (fleet) => {
      if (!migObject(fleet)) return;
      const map = mapOf(fleet.owner);
      if (map) migMoveAirCounts(migObject(fleet.equipmentCargo)?.aircraft, map);
    };
    migArray(st.fleets).forEach(visitFleetCargo);
    migArray(st.withdrawnFleets).forEach(visitFleetCargo);
    migArray(st.pendingReinforcements).forEach((r) => visitFleetCargo(migObject(r)?.fleet));
    Object.entries(SHARED_AIRCRAFT_SPLITS).forEach(([side, map]) => {
      migMoveAirCounts(migObject(migObject(st.stockpileBySide)?.[side])?.aircraft, map);
      migMoveAirCounts(migObject(migObject(st.factionStockpiles)?.[side])?.aircraft, map);
      if (st.playerSide === side) migMoveAirCounts(migObject(st.stockpile)?.aircraft, map);
    });
    migArray(st.factoryQueue).forEach((q) => {
      if (!migObject(q)) return;
      const map = mapOf(q.owner);
      if (!map || !migOwn(map, q.itemKey)) return;
      if (q.kind && q.kind !== 'aircraft') return;
      q.itemKey = migOwn(map, q.itemKey);
      const spec = global.SolomonAircraft?.AIRCRAFT_TYPES?.[q.itemKey];
      if (spec?.name && typeof q.itemName === 'string') q.itemName = spec.name;
    });
    migArray(st.airFlights).forEach((flight) => {
      if (!migObject(flight)) return;
      const map = mapOf(flight.owner);
      if (!map) return;
      migMoveAirCounts(flight.squadrons, map);
      migMoveAirCounts(flight.damagedSquadrons, map);
    });
    // 識別図譜: 旧キーは中華民国・豪州側で現役のため削除せず、
    // 新キーへ最大レベル＋注記重複除去で複写統合する（再実行しても不変）。
    const intelCatalog = migObject(st.intelCatalog);
    if (intelCatalog) {
      Object.values(intelCatalog).forEach((obs) => {
        const aircraft = migObject(migObject(obs)?.aircraft);
        if (!aircraft) return;
        Object.values(SHARED_AIRCRAFT_SPLITS).forEach((map) => {
          Object.entries(map).forEach(([oldKey, newKey]) => {
            if (!(oldKey in aircraft)) return;
            const oldV = migObject(aircraft[oldKey]) || {};
            const cur = migObject(aircraft[newKey]) || { lv: 0, notes: [] };
            aircraft[newKey] = {
              lv: Math.max(Number(cur.lv) || 0, Number(oldV.lv) || 0),
              notes: Array.from(new Set([...migArray(cur.notes), ...migArray(oldV.notes)]))
            };
          });
        });
      });
    }
    return st;
  }
  function migrateRemovedShipClasses(st) {
    migrateRemovedIfRefits(st);
    migrateNationalRequisitionedTransports(st);
    migrateAuxGunboatSplit(st);
    migrateYamatoArmamentStages(st);
    migrateFusoAaStage(st);
    migrateNagatoKongoAaStage(st);
    migrateAobaFurutakaPresetSplit(st);
    migrateUkCapitalShipSplit(st);
    migrateLexingtonRefit(st);
    migrateLateAaMods(st);
    migrateSharedAircraftSplits(st);
    if (!migObject(st)) return st;
    const mig = REMOVED_SHIP_CLASS_MIGRATIONS;
    migEachShip(st, (sh) => { if (migOwn(mig, sh.classKey)) sh.classKey = migOwn(mig, sh.classKey); });
    migArray(st.sunkShipRecords).forEach((r) => {
      const ship = migObject(migObject(r)?.ship);
      if (ship && migOwn(mig, ship.classKey)) ship.classKey = migOwn(mig, ship.classKey);
    });
    migArray(st.buildQueue).forEach((q) => {
      if (migObject(q) && migOwn(mig, q.classKey)) q.classKey = migOwn(mig, q.classKey);
    });
    migArray(migObject(st.ukOffmap)?.queue).forEach((q) => {
      if (migObject(q) && migOwn(mig, q.classKey)) q.classKey = migOwn(mig, q.classKey);
    });
    // 上限台帳の合算: 合算しないと沈んだ長鯨の枠が復活して生涯3隻目が
    // 建造できてしまう。両キーとも欠落した旧セーブではキーを作らず、
    // 種付け（保有実数からの初期化）に委ねる。片方だけある場合は
    // 合算値と保有実数の大きい方を取る（欠けた側の生存艦分を補う）。
    const ledger = migObject(st.limitedUnitLedger);
    if (ledger) {
      const finite = (v) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
      Object.entries(ledger).forEach(([side, sideLedger]) => {
        if (!migObject(sideLedger)) return;
        Object.entries(mig).forEach(([oldKey, newKey]) => {
          const ok = `ship:${oldKey}`, nk = `ship:${newKey}`;
          const hasOld = Object.prototype.hasOwnProperty.call(sideLedger, ok);
          const hasNew = Object.prototype.hasOwnProperty.call(sideLedger, nk);
          if (!hasOld && !hasNew) return;
          // 保有実数は艦隊のみで数える（撤退・増援容器は戦略セーブに無く、
          // 含めると移行2回目で台帳が膨らんで冪等性が壊れる）。
          const holdings = migArray(st.fleets).reduce((n, f) => n
            + (migObject(f)?.owner === side
              ? migArray(f.ships).filter((sh) => migObject(sh) && !sh.sunk && sh.classKey === newKey).length : 0), 0);
          // 両キーともある台帳は合算が正本（保有実数で上書きしない）。
          // 片側欠落時だけ、欠けた側の生存艦分を保有実数で補う。
          sideLedger[nk] = (hasOld && hasNew)
            ? finite(sideLedger[ok]) + finite(sideLedger[nk])
            : Math.max(finite(sideLedger[ok]) + finite(sideLedger[nk]), holdings);
          delete sideLedger[ok];
        });
      });
    }
    // 識別図譜の合算（識別レベルは最大、ノートは和集合）
    const intelCatalog = migObject(st.intelCatalog);
    if (intelCatalog) {
      Object.values(intelCatalog).forEach((obs) => {
        const ships = migObject(migObject(obs)?.ships);
        if (!ships) return;
        Object.entries(mig).forEach(([oldKey, newKey]) => {
          if (!(oldKey in ships)) return;
          const oldV = migObject(ships[oldKey]) || {}, cur = migObject(ships[newKey]) || { lv: 0, notes: [] };
          ships[newKey] = {
            lv: Math.max(Number(cur.lv) || 0, Number(oldV.lv) || 0),
            notes: Array.from(new Set([
              ...migArray(cur.notes),
              ...migArray(oldV.notes)
            ]))
          };
          delete ships[oldKey];
        });
      });
    }
    // 作戦報告の戦闘前スナップショット: キー文字列（所有|艦名|艦級|連番）も
    // 含めて再構築し、突き合わせで沈没誤判定が出ないようにする
    const snapShips = migObject(st.beforeSnapshot)?.ships;
    if (migObject(snapShips)) {
      const rebuilt = {}, counts = {};
      Object.values(snapShips).forEach((v) => {
        if (!migObject(v)) return;
        if (migOwn(mig, v.classKey)) v.classKey = migOwn(mig, v.classKey);
        const base = `${v.owner}|${v.name}|${v.classKey || ''}`;
        const occ = counts[base] || 0; counts[base] = occ + 1;
        rebuilt[`${base}|${occ}`] = v;
      });
      st.beforeSnapshot.ships = rebuilt;
    }
    return st;
  }

  global.SolomonSaveMigrations = {
    migrateRemovedShipClasses, migrateRemovedIfRefits, migrateRemovedZeroIfRefits,
    migrateYamatoArmamentStages, migObject
  };
})(window);
