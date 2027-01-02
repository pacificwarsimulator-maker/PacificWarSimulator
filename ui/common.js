(function(global){
  // 全画面解除防止: ブラウザ標準alert/confirmをゲーム内表示へ置換する。
  // confirmは常にtrueにせず、Promiseを返すゲーム内確認ダイアログを使う。
  const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let dialogChain = Promise.resolve();
  const showDialog = (msg, buttons, initialIndex = 0) => {
    const run = () => new Promise((resolve) => {
      const prevFocus = document.activeElement;
      const m = document.createElement('div');
      m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.className = 'game-dialog';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.85);z-index:10000;display:flex;align-items:center;justify-content:center;padding:8px;';
      m.setAttribute('aria-describedby', 'game-dialog-message');
      m.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:460px;width:min(92vw,460px);max-height:92dvh;overflow-y:auto;color:#e0f2fe;font-size:13px;"><div id="game-dialog-message">${escapeHtml(msg).replace(/\n/g,'<br>')}</div><div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">${buttons.map((b, i) => `<button type="button" class="chip ${b.className || ''}" data-dialog-index="${i}">${escapeHtml(b.label)}</button>`).join('')}</div></div>`;
      document.body.appendChild(m);
      const inerted = [];
      [...(document.body.children || [])].forEach((el) => { if (el !== m && !el.inert) { el.inert = true; inerted.push(el); } });
      let done = false;
      const finish = (value) => { if (done) return; done = true; inerted.forEach((el) => { el.inert = false; }); m.remove(); if (prevFocus?.focus) prevFocus.focus(); resolve(value); };
      const btns = [...m.querySelectorAll('[data-dialog-index]')];
      btns.forEach((btn) => { btn.onclick = () => finish(buttons[Number(btn.dataset.dialogIndex)].value); });
      m.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(buttons[buttons.length - 1].value); }
        else if (e.key === 'Tab' && btns.length) {
          const i = btns.indexOf(document.activeElement);
          e.preventDefault();
          // フォーカスがボタン外にある場合は、進む向きの端へ入れる
          const next = i < 0 ? (e.shiftKey ? btns.length - 1 : 0)
            : (i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length;
          btns[next].focus();
        }
      });
      const initialBtn = btns[initialIndex] || btns[0];
      if (initialBtn?.focus) initialBtn.focus();
    });
    const result = dialogChain.then(run, run);
    dialogChain = result.then(() => {}, () => {});
    return result;
  };
  global.alert = function(msg){ return showDialog(msg, [{ label: '了解', value: true, className: 'ok'}]); };
  global.noticeDialog = function(msg){ return showDialog(msg, [{ label: '了解', value: true, className: 'ok'}]); };
  // 同一文面の確認が保留中の二重クリックは、2件目をキューせず同じ結果を返す
  // （実行後に同じ確認がもう一度出て二重実行になるのを防ぐ。2026-12-24判断事項）。
  // 文面が違う確認は従来どおり dialogChain で直列に表示する。
  const pendingConfirms = new Map();
  global.confirmDialog = function(msg){
    const key = String(msg);
    if (pendingConfirms.has(key)) return pendingConfirms.get(key);
    // 確認系は誤ってEnterで実行しないよう、初期フォーカスをキャンセル側にする
    const result = showDialog(msg, [
      { label: '実行する', value: true, className: 'ok' },
      { label: 'キャンセル', value: false }
    ], 1);
    pendingConfirms.set(key, result);
    const clear = () => { if (pendingConfirms.get(key) === result) pendingConfirms.delete(key); };
    result.then(clear, clear);
    return result;
  };
  global.escapeHtmlCommon = escapeHtml; // HTMLエスケープの正本（全体点検2026-12-29で公開）
  // 旧コードが誤って同期confirmを使っても、破壊的操作を自動承認しない。
  global.confirm = function(){ return false; };
})(window);
(function(global) {
  const escapeHtml = global.escapeHtmlCommon;
  const $ = (id) => document.getElementById(id);

  function bindAll(root, attr, fn) {
    if (!root) return;
    root.querySelectorAll(`[${attr}]`).forEach((el) => {
      el.onclick = (e) => fn(el.getAttribute(attr), el, e);
    });
  }

  // 管理対象モーダル（data-focus-managed）のフォーカス管理（2027-01-02）:
  // 開いたら背後を inert にして閉じるボタンへフォーカスし、Tab は
  // モーダル内を循環、閉じたら inert を戻して呼び出し元へ復帰する。
  // 確認ダイアログ（.game-dialog）が上にある間はそちらを優先する。
  const managedModalStack = [];
  const managedInerted = new Set();
  function modalFocusable(modal) {
    return [...modal.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), '
      + 'select:not([disabled]), textarea:not([disabled]), '
      + '[tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.hidden && el.style?.display !== 'none');
  }
  function syncManagedModals() {
    if (!document.querySelectorAll) return;
    const open = [...document.querySelectorAll('.modal-backdrop.open[data-focus-managed]')];
    // 閉じたモーダルのフォーカス復帰は inert 更新後に行う（復帰先が
    // 残ったモーダルの中だと、inertのままではfocusが効かないため）
    const closedEntries = [];
    for (let i = managedModalStack.length - 1; i >= 0; i--) {
      if (open.includes(managedModalStack[i].modal)) continue;
      closedEntries.push(managedModalStack.splice(i, 1)[0]);
    }
    // 最前面はDOM順ではなく開いた順（スタック末尾）で決める。後から
    // 開いたモーダルがDOM前方にあると、フォーカス・inert・Escapeの
    // 対象が古いモーダルへずれるため（監査2027-01-03）
    const newlyOpened = [];
    for (const modal of open) {
      if (managedModalStack.some((e) => e.modal === modal)) continue;
      managedModalStack.push({ modal, prevFocus: document.activeElement });
      newlyOpened.push(modal);
    }
    const top = managedModalStack[managedModalStack.length - 1]?.modal || null;
    // モーダルがbody直下でない場合も、祖先の兄弟（背後の画面）を inert にする
    const shouldInertSet = new Set();
    let node = top;
    while (node && node !== document.body) {
      [...(node.parentElement?.children || [])].forEach((el) => {
        if (el !== node && !el.classList?.contains('game-dialog')) {
          shouldInertSet.add(el);
        }
      });
      node = node.parentElement;
    }
    new Set([...managedInerted, ...shouldInertSet]).forEach((el) => {
      if (shouldInertSet.has(el) && !el.inert) {
        el.inert = true; managedInerted.add(el);
      } else if (!shouldInertSet.has(el) && managedInerted.has(el)) {
        el.inert = false; managedInerted.delete(el);
      }
    });
    const focusInto = (modal) => {
      const closeBtn = modal.querySelector?.('.close-modal-btn, [data-close-modal]');
      const target = closeBtn || modalFocusable(modal)[0];
      try { target?.focus?.({ preventScroll: true }); } catch { target?.focus?.(); }
    };
    if (top && newlyOpened.includes(top)) {
      focusInto(top);
    } else if (closedEntries.length) {
      const entry = closedEntries[0];
      const active = document.activeElement;
      if (entry.prevFocus?.focus && (!active || active === document.body
        || entry.modal.contains?.(active))) {
        try { entry.prevFocus.focus({ preventScroll: true }); } catch { entry.prevFocus.focus(); }
      }
      // 復帰先が使えず残ったモーダルがある場合は、その中へ戻す
      if (top && (!document.activeElement || document.activeElement === document.body)) {
        focusInto(top);
      }
    }
  }

  const openModal = (id) => { $(id)?.classList.add('open'); syncManagedModals(); };
  const closeModal = (id) => { $(id)?.classList.remove('open'); syncManagedModals(); };

  function bindModal(modalId, closeBtnId, openBtnId, onOpen) {
    const modalEl = $(modalId);
    if (openBtnId && $(openBtnId) && onOpen) $(openBtnId).onclick = onOpen;
    if (closeBtnId && $(closeBtnId) && modalEl) {
      $(closeBtnId).onclick = () => closeModal(modalId);
    }
    if (modalEl) {
      modalEl.onclick = (e) => {
        if (e.target === modalEl) closeModal(modalId);
      };
    }
  }

  // 容量不足の判定: Chrome系 QuotaExceededError / Firefox NS_ERROR_DOM_QUOTA_REACHED（code 1014）
  function isStorageQuotaError(err) {
    return Boolean(err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014));
  }
  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); return { ok: true }; }
    catch (err) { return { ok: false, reason: isStorageQuotaError(err) ? 'ブラウザの保存容量が不足しています。古いセーブを削除してください。' : 'ブラウザへ保存できませんでした。' }; }
  }

  // ---- 保存データの圧縮封筒（セーブ圧縮保存 2026-12-17） ----
  // localStorage へ書く大きなデータ（手動／オートセーブ・戦術ハンドオフ・
  // 戦略バックアップ・戦術結果）はすべてこの層を通す。形式は
  // { format, version, compression: 'gzip'|'none', kind, savedAt, meta, rawBytes, payload }
  // のJSON封筒で、meta（日時・ターン・担当・拠点数など）だけを解凍せずに読める。
  // 内側のセーブ形式（saveFormatVersion 3）は変えない。封筒の無い旧形式
  // （v2以前・v3非圧縮・旧ハンドオフ）はそのまま読み込める。
  // CompressionStream が使えない／失敗する環境では compression:'none' の
  // 非圧縮封筒へフォールバックする。書き込みはキー別キューで直列化し、
  // 呼び出し時点で文字列化済みのスナップショットを書くため、圧縮中に
  // ターンが進んでも古い内容が新しい保存を上書きしない。setItem は
  // 最後に一度だけ行うので、失敗しても既存セーブは壊れない。
  const STORAGE_ENVELOPE_FORMAT = 'pacificwar-save';
  const STORAGE_ENVELOPE_VERSION = 1;
  const STORAGE_MAX_RAW_BYTES = 32 * 1024 * 1024; // 破損・異常データの解凍暴走防止
  const storageWriteQueues = new Map();

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function sessionStorageGet(key) {
    try { return sessionStorage.getItem(key); } catch { return null; }
  }
  function sessionStorageSet(key, value) {
    try { sessionStorage.setItem(key, value); return { ok: true }; }
    catch (err) { return { ok: false, reason: isStorageQuotaError(err) ? 'ブラウザの保存容量が不足しています。古いセーブを削除してください。' : 'ブラウザへ保存できませんでした。' }; }
  }
  function sessionStorageRemove(key) {
    try { sessionStorage.removeItem(key); } catch { /* 保存不可環境では何もしない */ }
  }

  // ---- ロングシナリオの開発者限定化（2027-01-02） ----
  // 合言葉そのものはコードに書かず、SHA-256ハッシュだけを持つ。
  // strategic.html#dev=<合言葉> で開くと照合し、成功したら合言葉を
  // localStorage へ保存して次回以降も解錠する。フラグメントは照合の
  // 成否によらず即除去する（URL履歴に残さない）。#dev=off で保存を
  // 消して解除する。crypto.subtle が無い環境では未解錠のまま
  // （ショートシナリオは遊べる）。
  const DEV_PASSPHRASE_HASH = '9781b257b69aa798897f96cc880015666816228f70e96991213f9ee3fbff7307';
  const DEV_STORAGE_KEY = 'pacificwar_dev_passphrase';
  async function verifyDevPassphrase(passphrase) {
    const subtle = global.crypto?.subtle;
    if (!subtle?.digest || typeof passphrase !== 'string' || !passphrase) return false;
    try {
      const digest = await subtle.digest('SHA-256', new global.TextEncoder().encode(passphrase));
      const hex = [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, '0')).join('');
      let diff = hex.length ^ DEV_PASSPHRASE_HASH.length;
      for (let i = 0; i < Math.min(hex.length, DEV_PASSPHRASE_HASH.length); i++) {
        diff |= hex.charCodeAt(i) ^ DEV_PASSPHRASE_HASH.charCodeAt(i);
      }
      return diff === 0;
    } catch { return false; }
  }
  function stripDevFragment() {
    try {
      const loc = global.location;
      global.history?.replaceState?.(null, '',
        `${loc?.pathname || ''}${loc?.search || ''}`);
      if (loc && 'hash' in loc) loc.hash = '';
    } catch { /* 履歴操作不可の環境では何もしない */ }
  }
  async function resolveDevUnlock() {
    let fragmentValue = null;
    const hash = String(global.location?.hash || '');
    if (hash.startsWith('#dev=')) {
      try { fragmentValue = decodeURIComponent(hash.slice('#dev='.length)); }
      catch { fragmentValue = hash.slice('#dev='.length); }
    }
    if (fragmentValue === 'off') {
      try { localStorage.removeItem(DEV_STORAGE_KEY); } catch { /* noop */ }
      stripDevFragment();
      return false;
    }
    if (fragmentValue) {
      const ok = await verifyDevPassphrase(fragmentValue);
      stripDevFragment();
      if (ok) {
        try { localStorage.setItem(DEV_STORAGE_KEY, fragmentValue); } catch { /* 保存不可でも今回だけ解錠 */ }
        return true;
      }
      return false;
    }
    const stored = storageGet(DEV_STORAGE_KEY);
    if (!stored) return false;
    return verifyDevPassphrase(stored);
  }
  // ---- 最初の画面の注意ウィンドウ同意（2027-01-02） ----
  // 文面を変えたら版数を上げ、再表示する。同じ版では次回以降表示しない。
  const START_CONSENT_VERSION = '2027-01-02-1';
  const START_CONSENT_STORAGE_KEY = 'pacificwar_start_consent_version';
  function hasStartConsent() {
    return storageGet(START_CONSENT_STORAGE_KEY) === START_CONSENT_VERSION;
  }
  function saveStartConsent() {
    return safeStorageSet(START_CONSENT_STORAGE_KEY, START_CONSENT_VERSION);
  }
  // ---- シナリオ開始時の遊び方誘導ウィンドウ（2027-01-02） ----
  // ショート2本の開始時に要点とwiki該当章への誘導を出す。初期状態では
  // 開始のたびに表示し、「次回から表示しない」を選んで開始した場合だけ
  // シナリオごとに保存して次回以降出さない。文面を変えたら版数を上げる。
  const SCENARIO_GUIDE_VERSION = '2027-01-02-1';
  const SCENARIO_GUIDES = {
    short_1941_12_07_pearl_harbor: {
      title: '真珠湾攻撃の遊び方',
      wikiEntryId: 'pearlHarbor',
      lead: '1941年12月7日早朝。あなたは攻撃隊の指揮官です。夜明け前の海で甲標的が湾へ忍び込み、やがて空から第1波が迫ります。史実の朝を、あなたの采配でもう一度たどる短い作戦です。',
      points: [
        ['まず甲標的', '06:00から5分刻みで進みます。甲標的5隻の姿勢（慎重・通常・強行）と目標艦を選んで、湾の奥へ進ませましょう。見つかりすぎると米軍の警戒が早まります。'],
        ['次に航空攻撃', '07:45に航空隊が接近し、07:55頃から攻撃が始まります。中隊ごとに目標と攻撃時刻を決めます。同じ目標へ集中しすぎると混雑で効果が下がるので、目標か時刻を分散させるのがコツです。'],
        ['勝ち方', '艦艇と飛行場への打撃で得点を稼ぎ、自軍の損失を抑えます。大勝利450点・勝利400点・引き分け330点が目安です。第3波を出すかどうかも、大きな決断になります。'],
        ['困ったら', '画面上部の「遊び方」からいつでも詳しい解説を開けます。進行は自動保存されるので、途中で閉じても続きから再開できます。']
      ]
    },
    short_1942_08_24: {
      title: '第二次ソロモン海戦の遊び方',
      wikiEntryId: 'solomonHowTo',
      lead: '1942年8月24日06:00。ガダルカナル島のヘンダーソン飛行場を巡り、日米の機動部隊がにらみ合う72時間です。1ターン＝1時間、艦隊と航空隊を直接指揮する作戦です。',
      points: [
        ['まず索敵', '敵の居場所が分からないまま攻撃隊を出しても空振りします。索敵で敵空母を見つけたら、攻撃隊の発進時刻を合わせて一気に叩きましょう。'],
        ['進め方', '艦隊へ移動先を指示し、航空隊へ索敵・攻撃・直掩（味方の上空を守る任務）を命じて、「1時間進める」を押します。報告を読んで次の手を考える、この繰り返しです。'],
        ['勝ち方', 'ヘンダーソン飛行場の奪回が最大の得点ですが、増援の揚陸と敵飛行場への打撃でも点を積めます。相手との差55点以上で戦術的勝利、140点以上で決定的勝利です。艦と航空機を失いすぎると、勝っても割に合いません。'],
        ['困ったら', '画面上部の「wiki」からいつでも詳しい解説を開けます。進行は自動保存され、タイトル画面の「戦闘の続きから再開する」で続きを遊べます。ただし作戦画面で「タイトルへ」を選ぶと途中保存は削除されます。']
      ]
    }
  };
  function scenarioGuideStorageKey(scenarioId) {
    return `pacificwar_scenario_guide_hidden_${scenarioId}`;
  }
  function getScenarioGuide(scenarioId) {
    return SCENARIO_GUIDES[scenarioId] || null;
  }
  function isScenarioGuideHidden(scenarioId) {
    return Boolean(getScenarioGuide(scenarioId))
      && storageGet(scenarioGuideStorageKey(scenarioId)) === SCENARIO_GUIDE_VERSION;
  }
  function saveScenarioGuideHidden(scenarioId) {
    if (!getScenarioGuide(scenarioId)) return { ok: false, reason: '対象外のシナリオです。' };
    return safeStorageSet(scenarioGuideStorageKey(scenarioId), SCENARIO_GUIDE_VERSION);
  }
  // keys を渡すとそのキー分だけを見る（戦術途中保存など無関係な書き込みで
  // ロード画面の描画を待たせないため。2026-12-20）
  function hasPendingStorageWrites(keys) {
    if (!Array.isArray(keys)) return storageWriteQueues.size > 0;
    return keys.some((k) => storageWriteQueues.has(k));
  }
  function whenStorageWritesSettled(keys) {
    const pending = Array.isArray(keys)
      ? keys.map((k) => storageWriteQueues.get(k)).filter(Boolean)
      : [...storageWriteQueues.values()];
    return Promise.all(pending).then(() => undefined);
  }
  function enqueueStorageWrite(key, task) {
    const prev = storageWriteQueues.get(key) || Promise.resolve();
    const run = prev.then(task, task);
    const tracked = run.then(() => undefined, () => undefined);
    storageWriteQueues.set(key, tracked);
    tracked.then(() => { if (storageWriteQueues.get(key) === tracked) storageWriteQueues.delete(key); });
    return run;
  }
  // 削除は保留中の書き込みより後に実行する（削除直後に圧縮完了分が復活しない）。
  // 保留が無ければ同期削除し、画面遷移直前の掃除でも確実に消える。
  function removeStoredPayload(key) {
    // 成否を返す（削除失敗で終了済み戦闘が復活する経路を呼び出し側で検知するため）
    const doRemove = () => { try { localStorage.removeItem(key); return localStorage.getItem(key) === null; } catch { return false; } };
    if (!storageWriteQueues.has(key)) return Promise.resolve(doRemove());
    return enqueueStorageWrite(key, doRemove);
  }

  const bytesToBase64 = (bytes) => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return global.btoa(bin);
  };
  const base64ToBytes = (b64) => {
    const bin = global.atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  // 圧縮・解凍は ReadableStream を直接組み立てる（Blob.stream / Response に
  // 依存しない。環境によっては Blob.stream が無く、圧縮可能なのに非圧縮へ
  // 落ちるため。2026-12-19 CI失敗対策）。ReadableStream が無い環境は
  // 圧縮・解凍とも非対応として扱う。解凍側で例外にすると「破損」と
  // 誤判定するため、事前に有無を確認する。
  function byteStreamOf(bytes) {
    if (typeof global.ReadableStream !== 'function') return null;
    const stream = new global.ReadableStream({
      start(controller) { controller.enqueue(bytes); controller.close(); }
    });
    return typeof stream?.pipeThrough === 'function' ? stream : null;
  }
  async function readAllBytes(stream) {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); total += value.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
    return out;
  }
  async function gzipText(text) {
    const CS = global.CompressionStream;
    if (typeof CS !== 'function' || typeof global.TextEncoder !== 'function') return null;
    const stream = byteStreamOf(new global.TextEncoder().encode(text));
    if (!stream) return null;
    return readAllBytes(stream.pipeThrough(new CS('gzip')));
  }
  async function gunzipToText(bytes) {
    const DS = global.DecompressionStream;
    if (typeof DS !== 'function' || typeof global.TextDecoder !== 'function') return null;
    const stream = byteStreamOf(bytes);
    if (!stream) return null;
    return new global.TextDecoder().decode(await readAllBytes(stream.pipeThrough(new DS('gzip'))));
  }
  // meta は呼び出し時点で複製する。圧縮・キュー待ちの間に呼び出し側が
  // 同じオブジェクトを書き換えても、保存内容へ混ざらないようにする。
  function snapshotStoredMeta(meta) {
    if (!meta || typeof meta !== 'object') return {};
    try { return JSON.parse(JSON.stringify(meta)); }
    catch { return Array.isArray(meta) ? [...meta] : { ...meta }; }
  }
  function utf8ByteLength(text) {
    if (typeof global.TextEncoder === 'function') return new global.TextEncoder().encode(text).length;
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 0x80) bytes += 1;
      else if (c < 0x800) bytes += 2;
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) { bytes += 4; i++; }
      else bytes += 3;
    }
    return bytes;
  }

  // rawText（呼び出し時点で文字列化済み）を封筒化する。圧縮不可なら非圧縮封筒。
  // 文字列でない入力・封筒化の例外は reject せず { ok:false, reason } で返す
  // （呼び出し側が既存セーブを消さずに失敗として扱えるようにする）。
  async function encodeStoredPayload(kind, rawText, meta) {
    if (typeof rawText !== 'string') return { ok: false, reason: '保存データの形式が不正なため保存しませんでした。' };
    const text = rawText;
    const header = {
      format: STORAGE_ENVELOPE_FORMAT, version: STORAGE_ENVELOPE_VERSION,
      kind: String(kind || 'data'), savedAt: new Date().toISOString(),
      meta: snapshotStoredMeta(meta)
    };
    try {
      const rawBytes = utf8ByteLength(text);
      try {
        const gz = await gzipText(text);
        if (gz) {
          const stored = JSON.stringify({ ...header, compression: 'gzip', rawBytes, payload: bytesToBase64(gz) });
          return { ok: true, text: stored, compression: 'gzip', rawChars: text.length, storedChars: stored.length };
        }
      } catch { /* 圧縮失敗時は非圧縮へフォールバック */ }
      const stored = JSON.stringify({ ...header, compression: 'none', rawBytes, payload: text });
      return { ok: true, text: stored, compression: 'none', rawChars: text.length, storedChars: stored.length };
    } catch {
      return { ok: false, reason: '保存データを作成できませんでした。' };
    }
  }

  // 封筒ヘッダだけを同期で読む（セーブカード表示用。解凍しない）。
  // 封筒でなければ null（旧形式か破損。判定は呼び出し側の旧形式解析に委ねる）。
  function parseStoredHeader(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return null; }
    if (!parsed || typeof parsed !== 'object' || parsed.format !== STORAGE_ENVELOPE_FORMAT) return null;
    return {
      version: parsed.version, compression: parsed.compression, kind: parsed.kind,
      savedAt: parsed.savedAt, meta: (parsed.meta && typeof parsed.meta === 'object') ? parsed.meta : {},
      rawBytes: parsed.rawBytes
    };
  }

  // 同期で解ける分（旧形式・非圧縮封筒）だけを解く。gzip は needsAsync。
  function tryDecodeStoredPayloadSync(raw) {
    if (raw === null || raw === undefined || raw === '') return { ok: false, reason: '保存データがありません。' };
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return { ok: true, text: String(raw), legacy: true }; }
    if (!parsed || typeof parsed !== 'object' || parsed.format !== STORAGE_ENVELOPE_FORMAT) {
      return { ok: true, text: String(raw), legacy: true };
    }
    if (parsed.version !== STORAGE_ENVELOPE_VERSION) {
      return { ok: false, reason: 'このセーブデータは現在の版では読み込めません。' };
    }
    if (parsed.compression === 'none') {
      if (typeof parsed.payload !== 'string') return { ok: false, reason: '保存データが破損しています。' };
      return { ok: true, text: parsed.payload, legacy: false, header: parseStoredHeader(raw) };
    }
    if (parsed.compression === 'gzip') return { ok: false, needsAsync: true, header: parseStoredHeader(raw) };
    return { ok: false, reason: 'セーブデータの形式が不明です。' };
  }

  async function decodeStoredPayload(raw, expectedKinds) {
    const header = parseStoredHeader(raw);
    if (header && Array.isArray(expectedKinds) && expectedKinds.length && !expectedKinds.includes(header.kind)) {
      return { ok: false, reason: '保存データの種類が一致しません。' };
    }
    const sync = tryDecodeStoredPayloadSync(raw);
    if (sync.ok || !sync.needsAsync) return sync;
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, reason: '保存データが破損しています。' }; }
    if (typeof parsed.payload !== 'string' || !parsed.payload) return { ok: false, reason: '保存データが破損しています。' };
    if (Number.isFinite(parsed.rawBytes) && parsed.rawBytes > STORAGE_MAX_RAW_BYTES) {
      return { ok: false, reason: '保存データが大きすぎるため読み込めません。' };
    }
    try {
      const text = await gunzipToText(base64ToBytes(parsed.payload));
      if (text === null) return { ok: false, reason: 'このブラウザではこのセーブデータを読み込めません。' };
      if (text.length > STORAGE_MAX_RAW_BYTES) return { ok: false, reason: '保存データが大きすぎるため読み込めません。' };
      return { ok: true, text, legacy: false, header: sync.header };
    } catch {
      return { ok: false, reason: 'セーブデータを読み込めませんでした（破損している可能性があります）。' };
    }
  }

  // キュー経由で保存する。rawText と meta は呼び出し時点で確定したスナップショット。
  // 文字列でない rawText は保存せず失敗を返し、既存セーブには触れない。
  function saveStoredPayload(key, kind, rawText, meta) {
    if (typeof rawText !== 'string') return Promise.resolve({ ok: false, reason: '保存データの形式が不正なため保存しませんでした。' });
    const snapshot = rawText, metaSnapshot = snapshotStoredMeta(meta);
    return enqueueStorageWrite(key, async () => {
      try {
        const encoded = await encodeStoredPayload(kind, snapshot, metaSnapshot);
        if (!encoded.ok) return encoded;
        const res = safeStorageSet(key, encoded.text);
        return { ...res, compression: encoded.compression, rawChars: encoded.rawChars, storedChars: encoded.storedChars };
      } catch {
        return { ok: false, reason: 'ブラウザへ保存できませんでした。' };
      }
    });
  }
  async function loadStoredPayload(key, expectedKinds) {
    const raw = storageGet(key);
    if (raw === null) return { ok: false, reason: '保存データがありません。' };
    return decodeStoredPayload(raw, expectedKinds);
  }

  let modalFocusObserverStarted = false;
  function initCommonModalClosers() {
    bindAll(document, 'data-close-modal', (id) => closeModal(id));
    document.addEventListener('keydown', (e) => {
      if (document.querySelector('.game-dialog')) return;
      if (e.key === 'Tab') {
        const top = managedModalStack[managedModalStack.length - 1]?.modal;
        if (!top?.classList?.contains('open')) return;
        const items = modalFocusable(top);
        if (!items.length) { e.preventDefault(); return; }
        const i = items.indexOf(document.activeElement);
        e.preventDefault();
        const next = i < 0 ? (e.shiftKey ? items.length - 1 : 0)
          : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next].focus();
        return;
      }
      if (e.key !== 'Escape') return;
      // 管理対象は開いた順の最前面から閉じ、それ以外はDOM末尾から閉じる
      const managedTop = managedModalStack[managedModalStack.length - 1]?.modal;
      if (managedTop?.classList?.contains('open')) {
        managedTop.classList.remove('open'); syncManagedModals(); return;
      }
      const open = document.querySelectorAll('.modal-backdrop.open');
      if (open.length) { open[open.length - 1].classList.remove('open'); syncManagedModals(); }
    });
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.onclick = (e) => {
        if (e.target === m) { m.classList.remove('open'); syncManagedModals(); }
      };
    });
    // classList.add/remove で直接開閉される管理対象モーダルにも追随する
    if (!modalFocusObserverStarted && global.MutationObserver && document.body) {
      modalFocusObserverStarted = true;
      new global.MutationObserver(() => syncManagedModals())
        .observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
    }
    syncManagedModals();
  }

  function bindPanelToggles(pairs, onToggle) {
    (pairs || []).forEach(([btnId, panelId, openText, closeText]) => {
      const btn = $(btnId), panel = $(panelId);
      if (!btn || !panel) return;
      btn.onclick = () => {
        btn.textContent = panel.classList.toggle('collapsed') ? openText : closeText;
        if (onToggle) onToggle();
      };
    });
  }

  function bindFullscreenButton(btnId, onResize, onError) {
    const btn = $(btnId);
    if (!btn) return;
    const getFsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const syncBtn = () => {
      const on = Boolean(getFsEl());
      btn.textContent = on ? '全画面解除' : '全画面';
      btn.title = on ? '全画面表示を解除して通常表示に戻す' : '全画面表示にする';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('active', on);
    };
    syncBtn();
    btn.onclick = async () => {
      const root = document.documentElement;
      try {
        if (!getFsEl()) {
          if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
          else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
          else if (onError) return onError('お使いのブラウザは全画面表示に対応していません。');
        } else if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } catch {
        if (onError) onError('全画面表示に切り替えられませんでした。');
      }
      if (onResize) setTimeout(onResize, 120);
    };
    ['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) => {
      document.addEventListener(ev, () => {
        syncBtn();
        if (onResize) setTimeout(onResize, 100);
      });
    });
  }

  function isFriendlyOwner(owner, side) {
    if (!owner || owner === 'NEUTRAL') return false;
    return owner === side || Boolean(global.SolomonLogistics?.isAlliedFaction?.(owner, side));
  }

  const mkSelect = (id, optsHtml, extraStyle = '') =>
    `<select id="${id}" style="background:#0f263d;border:1px solid #356d9c;color:#fff;border-radius:4px;padding:2px 6px;font-size:10.5px;max-width:100%;${extraStyle}">${optsHtml}</select>`;

  const mkFilterBar = (tabs, activeKey, attr, margin = '4px 0') =>
    `<div class="chip-row" style="margin:${margin};">${tabs.map(([k, lbl]) => `<button type="button" class="chip ${activeKey === k ? 'active' : ''}" ${attr}="${k}">${lbl}</button>`).join('')}</div>`;

  function attachPanZoom(el, mapApi, opts) {
    const { minS, maxS, wheelStep = 1.2, getSize, onTap, onUpdate, onMoveUpdate } = opts; // onMoveUpdate: パン/ピンチ中の軽量更新（省略時はonUpdate）
    let drag = false, moved = false, lx = 0, ly = 0, sx = 0, sy = 0;
    let pDist = null, pScale = 1, pMidX = 0, pMidY = 0, tCnt = 0, pinching = false, lastT = 0;
    // パン・ピンチ・ホイールの連続イベントは表示位置だけ即時更新し、再描画は
    // 次フレームへ合流する（1フレーム内に何度も全描画しない）。ボタン拡大は即時描画。
    let pendingUpdate = null, pendingRaf = null; // 'move' | 'full'
    const scheduleUpdate = (light) => {
      const kind = light && onMoveUpdate ? 'move' : 'full';
      if (pendingUpdate === 'full' || pendingUpdate === kind) return;
      const first = !pendingUpdate;
      pendingUpdate = kind;
      if (!first) return;
      if (typeof requestAnimationFrame !== 'function') {
        pendingUpdate = null;
        if (kind === 'move') onMoveUpdate(); else if (onUpdate) onUpdate();
        return;
      }
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = null;
        const k = pendingUpdate; pendingUpdate = null;
        if (k === 'move') { if (onMoveUpdate) onMoveUpdate(); }
        else if (k === 'full' && onUpdate) onUpdate();
      });
    };

    const zoomAt = (factor, px, py, light = false, coalesce = false) => {
      const { w, h } = getSize();
      const targetX = typeof px === 'number' ? px : w * 0.5;
      const targetY = typeof py === 'number' ? py : h * 0.5;
      const c = mapApi.getView();
      const n = Math.max(minS, Math.min(maxS, c.scale * factor));
      const r = n / c.scale, cx = w * 0.5, cy = h * 0.5;
      mapApi.setView(n, (targetX - cx) - ((targetX - cx) - c.offsetX) * r, (targetY - cy) - ((targetY - cy) - c.offsetY) * r, w, h);
      if (coalesce) scheduleUpdate(light);
      else {
        // 即時描画（ボタン拡大等）では保留中の合流描画を取り消し、二重描画を防ぐ
        if (pendingRaf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pendingRaf);
        pendingRaf = null; pendingUpdate = null;
        if (light && onMoveUpdate) onMoveUpdate(); else if (onUpdate) onUpdate();
      }
    };

    const startDrag = (x, y) => { drag = true; moved = false; pDist = null; lx = x; ly = y; sx = x; sy = y; };
    const moveDrag = (x, y) => {
      if (!drag) return;
      if (Math.hypot(x - sx, y - sy) > 8) moved = true;
      if (moved) {
        const { w, h } = getSize();
        const c = mapApi.getView();
        mapApi.setView(c.scale, c.offsetX + (x - lx), c.offsetY + (y - ly), w, h);
        scheduleUpdate(true);
      }
      lx = x; ly = y;
    };
    const endDrag = (cx, cy) => {
      if (drag && !moved && !pinching && typeof cx === 'number' && onTap) {
        const r = el.getBoundingClientRect();
        onTap(cx - r.left, cy - r.top);
      }
      drag = false;
    };
    const startPinch = (t0, t1) => {
      drag = false; moved = pinching = true;
      pDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      pScale = mapApi.getView().scale;
      pMidX = (t0.clientX + t1.clientX) * 0.5; pMidY = (t0.clientY + t1.clientY) * 0.5;
    };

    el.addEventListener('touchstart', (e) => {
      lastT = Date.now(); tCnt = e.touches.length;
      if (tCnt === 1) { pinching = false; startDrag(e.touches[0].clientX, e.touches[0].clientY); }
      else if (tCnt >= 2) startPinch(e.touches[0], e.touches[1]);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      lastT = Date.now();
      if (e.touches.length !== tCnt) {
        tCnt = e.touches.length;
        if (tCnt === 1) { startDrag(e.touches[0].clientX, e.touches[0].clientY); moved = true; }
        else if (tCnt >= 2) startPinch(e.touches[0], e.touches[1]);
        return;
      }
      if (tCnt === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY);
      else if (tCnt >= 2 && pDist) {
        const t0 = e.touches[0], t1 = e.touches[1];
        const d = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        if (d > 0) {
          const r = el.getBoundingClientRect();
          const midX = (t0.clientX + t1.clientX) * 0.5, midY = (t0.clientY + t1.clientY) * 0.5;
          // 2本指の平行移動も地図へ伝える（中点差分を先にオフセットへ加えてから倍率アンカー計算）
          if (midX !== pMidX || midY !== pMidY) {
            const { w, h } = getSize(), c = mapApi.getView();
            mapApi.setView(c.scale, c.offsetX + (midX - pMidX), c.offsetY + (midY - pMidY), w, h);
          }
          pMidX = midX; pMidY = midY;
          const nextScale = Math.max(minS, Math.min(maxS, pScale * (d / pDist)));
          zoomAt(nextScale / mapApi.getView().scale, midX - r.left, midY - r.top, true, true);
        }
      }
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      lastT = Date.now(); tCnt = e.touches.length;
      if (tCnt === 0) {
        const t = e.changedTouches[0];
        endDrag(t?.clientX, t?.clientY);
        pDist = null; pinching = false;
      } else if (tCnt === 1) {
        startDrag(e.touches[0].clientX, e.touches[0].clientY);
        moved = true;
      }
    }, { passive: true });

    el.addEventListener('touchcancel', () => {
      lastT = Date.now(); drag = moved = pinching = false; pDist = null; tCnt = 0;
    }, { passive: true });

    el.addEventListener('mousedown', (e) => { if (Date.now() - lastT >= 500 && e.button === 0) startDrag(e.clientX, e.clientY); });
    window.addEventListener('mousemove', (e) => { if (Date.now() - lastT >= 500) { if (drag && !e.buttons) { drag = false; return; } moveDrag(e.clientX, e.clientY); } }); // ウィンドウ外で離したドラッグ残りを解除
    window.addEventListener('blur', () => { drag = false; pinching = false; pDist = null; });
    window.addEventListener('mouseup', (e) => { if (Date.now() - lastT >= 500 && e.button === 0) endDrag(e.clientX, e.clientY); });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const cur = mapApi.getView().scale; // 倍率上限・下限では再描画も天候停止も起こさない
      if ((e.deltaY < 0 && cur >= maxS) || (e.deltaY > 0 && cur <= minS)) return;
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? wheelStep : (1 / wheelStep), e.clientX - r.left, e.clientY - r.top, true, true); // ホイールもピンチと同じ軽量描画
    }, { passive: false });

    return zoomAt;
  }

  function createCanvasResizer(canvas, ctx, mapApi, setSize, onAfterResize, requireInit = false) {
    return function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(110, rect.width), h = Math.max(110, rect.height);
      if (resize.lastW === w && resize.lastH === h && resize.lastDpr === dpr && !requireInit) return; // 同寸法の重複resizeを止める
      resize.lastW = w; resize.lastH = h; resize.lastDpr = dpr;
      setSize(w, h);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cur = mapApi.getView();
      if (!requireInit || cur.initialized) mapApi.setView(cur.scale, cur.offsetX, cur.offsetY, w, h);
      if (onAfterResize) onAfterResize();
    };
  }

  // モーダル表示中の失敗通知を画面上部（操作ボタンを覆わない位置）に表示する共通トースト
  function showFailureToast(text) {
    document.querySelector('.toast-notice')?.remove();
    const toast = document.createElement('div');
    toast.className = 'toast-notice';
    toast.textContent = text;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4200);
  }
  const FAILURE_TEXT_RE = /(不可|不足|できません|失敗|上限|満杯|選んでください|ありません|未開発|対象外|無効|足りません|到達しています)/;
  function maybeShowFailureToast(text, force = false) {
    if (document.querySelector('.modal-backdrop.open') && (force || FAILURE_TEXT_RE.test(String(text)))) {
      showFailureToast(text);
      return true;
    }
    return false;
  }

  // 遅延読込（2026-12-24スリム化）: 図鑑・wiki束と艦影・識別図譜束は
  // 起動時JSから外し、初回オープン時に読み込む。真珠湾束も2027-01-01に
  // 同じ扱いとし、戦略画面の開始ボタン初回押下時に読み込む（戦術画面
  // index.html には入口が無いため起動時読込自体を外した）。
  // 入口は全てここを通すこと（直接 SolomonWiki 等を呼ぶと未読込のまま
  // 無言で何も起きない）。
  // 束内の順序が意味を持つ: episodes→encyclopedia（collectEntriesの
  // キャッシュがエピソード無しで固まらないため）、
  // ship-parametric-art→tactical-modals（assessShipDamageの捕捉のため）、
  // 真珠湾束は従来の起動時script相対順（map→scenario→判定イラスト→ui）。
  const LAZY_BUNDLES = {
    wiki: [['ui/wiki.js', 'SolomonWiki']],
    encyclopedia: [
      ['ui/weapon-episodes.js', 'SolomonWeaponEpisodes'],
      ['ui/weapon-encyclopedia.js', 'SolomonWeaponEncyclopedia'],
      // 図鑑詳細は艦影（buildShipArt）を使うため艦影束も揃えてから開く
      ['ui/ship-parametric-art.js', 'SolomonShipParametricArt'],
      ['ui/tactical-modals.js', 'SolomonTacticalUI']
    ],
    catalog: [
      ['ui/ship-parametric-art.js', 'SolomonShipParametricArt'],
      ['ui/tactical-modals.js', 'SolomonTacticalUI']
    ],
    pearlHarbor: [
      ['map/pearl-harbor-map.js', 'SolomonPearlHarborMap'],
      ['game/pearl-harbor-scenario.js', 'SolomonPearlHarborScenario'],
      ['ui/pearl-harbor-judgment-art.js', 'SolomonPearlHarborJudgmentArt'],
      ['ui/pearl-harbor-ui.js', 'SolomonPearlHarborUI']
    ]
  };
  const lazyEscapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lazyScriptPromises = new Map(); // src -> Promise（失敗時は捨てて再試行可能に）
  const lazyVersionQuery = () => {
    // ?v= は既存scriptタグから引き継ぐ（bump-versionのキャッシュ破棄に追随）
    for (const el of Array.from(document.querySelectorAll('script[src]') || [])) {
      const m = String(el.getAttribute?.('src') || el.src || '').match(/\?v=([A-Za-z0-9-]+)/);
      if (m) return `?v=${m[1]}`;
    }
    return '';
  };
  function loadLazyScript(src, globalName) {
    if (global[globalName]) return Promise.resolve();
    if (lazyScriptPromises.has(src)) return lazyScriptPromises.get(src);
    const promise = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      const timer = setTimeout(() => {
        el.remove();
        reject(new Error('読み込みが時間切れになりました'));
      }, 30000);
      el.onload = () => {
        clearTimeout(timer);
        if (global[globalName]) resolve();
        else { el.remove(); reject(new Error('読み込みに失敗しました')); }
      };
      el.onerror = () => {
        clearTimeout(timer);
        el.remove();
        reject(new Error('読み込めませんでした'));
      };
      el.src = `./${src}${lazyVersionQuery()}`;
      (document.head || document.body).appendChild(el);
    });
    lazyScriptPromises.set(src, promise);
    promise.catch(() => { if (lazyScriptPromises.get(src) === promise) lazyScriptPromises.delete(src); });
    return promise;
  }
  // 束を順序どおり逐次読み込む（並行にすると順序依存が壊れる）。
  // 未知の束名は無言で成功扱いにせず失敗させる（束名の打ち間違い検出）。
  async function loadLazyBundle(name) {
    const bundle = LAZY_BUNDLES[name];
    if (!bundle) throw new Error(`未知の遅延読込束です: ${name}`);
    for (const [src, globalName] of bundle) {
      await loadLazyScript(src, globalName);
    }
  }
  const lazyOpenSeq = new Map(); // modalId -> 最新のオープン要求番号
  function openLazyModal(bundleName, modalId, bodyId, label, open) {
    const seq = (lazyOpenSeq.get(modalId) || 0) + 1;
    lazyOpenSeq.set(modalId, seq);
    const bundle = LAZY_BUNDLES[bundleName];
    if (bundle && bundle.every(([, globalName]) => global[globalName])) { open(); return; }
    const modal = $(modalId), body = $(bodyId);
    if (modal) modal.classList.add('open');
    if (body) {
      body.innerHTML = `<div style="padding:18px 10px;text-align:center;color:#b7d2eb;font-size:12px;">`
        + `${label}を読み込んでいます…（初回のみ）</div>`;
    }
    loadLazyBundle(bundleName).then(() => {
      if (lazyOpenSeq.get(modalId) !== seq) return; // 新しい要求に追い越された
      if (modal && !modal.classList.contains('open')) return; // 読込中に閉じられたら開き直さない
      open();
    }).catch((err) => {
      if (lazyOpenSeq.get(modalId) !== seq) return;
      if (modal && !modal.classList.contains('open')) return;
      if (body) {
        body.innerHTML = `<div style="padding:18px 10px;text-align:center;color:#fecaca;font-size:12px;line-height:1.7;">`
          + `${label}の読み込みに失敗しました。通信環境を確認して、もう一度お試しください。<br>`
          + `<span style="color:#94a3b8;font-size:10.5px;">${lazyEscapeHtml(err?.message || err)}</span><br>`
          + `<button type="button" class="chip" data-lazy-retry="1" style="margin-top:8px;">再試行する</button></div>`;
        const retry = body.querySelector('[data-lazy-retry]');
        if (retry) {
          // 本文置換でフォーカスが落ちるため、失敗表示へ移して読み上げ・
          // キーボード操作の起点を保つ（監査2026-12-31 項目19）
          if (document.activeElement && modal?.contains?.(document.activeElement)) retry.focus?.();
          retry.onclick = () => {
            openLazyModal(bundleName, modalId, bodyId, label, open);
            const liveBody = $(bodyId);
            if (liveBody) { liveBody.setAttribute?.('tabindex', '-1'); liveBody.focus?.(); }
          };
        }
      }
    });
  }
  const openWikiLazy = (cat, entryId) => openLazyModal('wiki', 'wiki-modal', 'wiki-modal-body', 'wiki',
    () => global.SolomonWiki?.openWiki(cat, entryId));
  const openEncyclopediaLazy = (kind, selected, year) => openLazyModal('encyclopedia', 'encyclopedia-modal',
    'encyclopedia-modal-body', '兵器図鑑', () => global.SolomonWeaponEncyclopedia?.openEncyclopedia(kind, selected, year));
  // 識別図譜は状態が読込中に変わり得るため、開く時点で最新の状態を取る
  const openCatalogLazy = (getState) => openLazyModal('catalog', 'catalog-modal', 'catalog-body', '識別図譜',
    () => global.SolomonTacticalUI?.renderCatalogModal(typeof getState === 'function' ? getState() : getState));

  // 横スクロール列フェード動的化（2026-12-24）: 溢れなし／末尾到達=フェードなし、
  // 先頭=右フェードのみ、途中=左右フェード。対象はヘッダーナビとモーダル内横スクロール列。
  const SCROLL_FADE_SELECTOR = '.header-nav, .hoi-tabs, .hoi-head-bar, .hoi-extra-bar .chip-row, .wiki-chips, .hoi-bonus-strip, .layer-bar, .enc-filters';
  function updateScrollFade(el) {
    if (!el || !el.classList) return;
    const max = (el.scrollWidth || 0) - (el.clientWidth || 0);
    const left = el.scrollLeft || 0;
    let want = '';
    if (max > 1) {
      if (left <= 1) want = 'scroll-fade-r';
      else if (left < max - 1) want = 'scroll-fade-lr';
      // 末尾到達はフェードなし（承認済み推し案。監査2026-12-24で実装を仕様へ是正）
    }
    ['scroll-fade-r', 'scroll-fade-l', 'scroll-fade-lr'].forEach((cls) => {
      const has = el.classList.contains(cls);
      if (cls === want && !has) el.classList.add(cls);
      else if (cls !== want && has) el.classList.remove(cls);
    });
  }
  function updateAllScrollFades() {
    if (!document.querySelectorAll) return;
    document.querySelectorAll(SCROLL_FADE_SELECTOR).forEach(updateScrollFade);
  }
  let scrollFadeQueued = false;
  function queueScrollFadeUpdate() {
    if (scrollFadeQueued) return;
    scrollFadeQueued = true;
    const run = () => { scrollFadeQueued = false; updateAllScrollFades(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 0);
  }
  if (document.addEventListener) {
    // scroll はバブルしないためキャプチャで拾う
    document.addEventListener('scroll', (e) => {
      const el = e && e.target;
      if (el && el.classList && el.matches && el.matches(SCROLL_FADE_SELECTOR)) updateScrollFade(el);
    }, true);
  }
  if (typeof addEventListener === 'function') addEventListener('resize', queueScrollFadeUpdate);
  // モーダル内列は後から生成・表示切替されるため DOM 変化でも追随する
  if (global.MutationObserver && document.body) {
    new global.MutationObserver(queueScrollFadeUpdate)
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  }
  queueScrollFadeUpdate();

  global.SolomonCommonUI = {
    escapeHtml,
    maybeShowFailureToast,
    LAZY_BUNDLES,
    loadLazyBundle,
    openWikiLazy,
    openEncyclopediaLazy,
    openCatalogLazy,
    $,
    bindAll,
    openModal,
    closeModal,
    bindModal,
    initCommonModalClosers,
    bindPanelToggles,
    bindFullscreenButton,
    isFriendlyOwner,
    storageGet,
    sessionStorageGet,
    sessionStorageSet,
    sessionStorageRemove,
    DEV_STORAGE_KEY,
    verifyDevPassphrase,
    resolveDevUnlock,
    START_CONSENT_VERSION,
    START_CONSENT_STORAGE_KEY,
    hasStartConsent,
    saveStartConsent,
    SCENARIO_GUIDE_VERSION,
    SCENARIO_GUIDES,
    getScenarioGuide,
    isScenarioGuideHidden,
    saveScenarioGuideHidden,
    syncManagedModals,
    hasPendingStorageWrites,
    whenStorageWritesSettled,
    removeStoredPayload,
    encodeStoredPayload,
    parseStoredHeader,
    tryDecodeStoredPayloadSync,
    decodeStoredPayload,
    saveStoredPayload,
    loadStoredPayload,
    mkSelect,
    mkFilterBar,
    attachPanZoom,
    createCanvasResizer,
    updateScrollFade,
    updateAllScrollFades
  };
})(window);