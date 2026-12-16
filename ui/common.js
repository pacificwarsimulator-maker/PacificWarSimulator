(function(global){
  // 全画面解除防止: ブラウザ標準alert/confirmをゲーム内表示へ置換する。
  // confirmは常にtrueにせず、Promiseを返すゲーム内確認ダイアログを使う。
  const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const showDialog = (msg, buttons) => new Promise((resolve) => {
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.85);z-index:10000;display:flex;align-items:center;justify-content:center;padding:8px;';
    m.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:460px;width:min(92vw,460px);max-height:92dvh;overflow-y:auto;color:#e0f2fe;font-size:13px;">${escapeHtml(msg).replace(/\n/g,'<br>')}<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">${buttons.map((b, i) => `<button type="button" class="chip ${b.className || ''}" data-dialog-index="${i}">${escapeHtml(b.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(m);
    m.querySelectorAll('[data-dialog-index]').forEach((btn) => {
      btn.onclick = () => { const value = buttons[Number(btn.dataset.dialogIndex)].value; m.remove(); resolve(value); };
    });
  });
  global.alert = function(msg){ return showDialog(msg, [{ label: '了解', value: true, className: 'ok'}]); };
  global.noticeDialog = function(msg){ return showDialog(msg, [{ label: '了解', value: true, className: 'ok'}]); };
  global.confirmDialog = function(msg){
    return showDialog(msg, [
      { label: '実行する', value: true, className: 'ok' },
      { label: 'キャンセル', value: false }
    ]);
  };
  // 旧コードが誤って同期confirmを使っても、破壊的操作を自動承認しない。
  global.confirm = function(){ return false; };
})(window);
(function(global) {
  const $ = (id) => document.getElementById(id);

  function bindAll(root, attr, fn) {
    if (!root) return;
    root.querySelectorAll(`[${attr}]`).forEach((el) => {
      el.onclick = (e) => fn(el.getAttribute(attr), el, e);
    });
  }

  const openModal = (id) => $(id)?.classList.add('open');
  const closeModal = (id) => $(id)?.classList.remove('open');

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

  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); return { ok: true }; }
    catch (err) { return { ok: false, reason: err && err.name === 'QuotaExceededError' ? 'ブラウザの保存容量が不足しています。古いセーブを削除してください。' : 'ブラウザへ保存できませんでした。' }; }
  }

  function initCommonModalClosers() {
    bindAll(document, 'data-close-modal', (id) => closeModal(id));
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.onclick = (e) => {
        if (e.target === m) m.classList.remove('open');
      };
    });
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
    let pDist = null, pScale = 1, tCnt = 0, pinching = false, lastT = 0;

    const zoomAt = (factor, px, py, light = false) => {
      const { w, h } = getSize();
      const targetX = typeof px === 'number' ? px : w * 0.5;
      const targetY = typeof py === 'number' ? py : h * 0.5;
      const c = mapApi.getView();
      const n = Math.max(minS, Math.min(maxS, c.scale * factor));
      const r = n / c.scale, cx = w * 0.5, cy = h * 0.5;
      mapApi.setView(n, (targetX - cx) - ((targetX - cx) - c.offsetX) * r, (targetY - cy) - ((targetY - cy) - c.offsetY) * r, w, h);
      if (light && onMoveUpdate) onMoveUpdate(); else if (onUpdate) onUpdate();
    };

    const startDrag = (x, y) => { drag = true; moved = false; pDist = null; lx = x; ly = y; sx = x; sy = y; };
    const moveDrag = (x, y) => {
      if (!drag) return;
      if (Math.hypot(x - sx, y - sy) > 8) moved = true;
      if (moved) {
        const { w, h } = getSize();
        const c = mapApi.getView();
        mapApi.setView(c.scale, c.offsetX + (x - lx), c.offsetY + (y - ly), w, h);
        if (onMoveUpdate) onMoveUpdate(); else if (onUpdate) onUpdate();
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
          const nextScale = Math.max(minS, Math.min(maxS, pScale * (d / pDist)));
          zoomAt(nextScale / mapApi.getView().scale, (t0.clientX + t1.clientX) * 0.5 - r.left, (t0.clientY + t1.clientY) * 0.5 - r.top, true);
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
    window.addEventListener('mousemove', (e) => { if (Date.now() - lastT >= 500) moveDrag(e.clientX, e.clientY); });
    window.addEventListener('mouseup', (e) => { if (Date.now() - lastT >= 500 && e.button === 0) endDrag(e.clientX, e.clientY); });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? wheelStep : (1 / wheelStep), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    return zoomAt;
  }

  function createCanvasResizer(canvas, ctx, mapApi, setSize, onAfterResize, requireInit = false) {
    return function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(110, rect.width), h = Math.max(110, rect.height);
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

  global.SolomonCommonUI = {
    showFailureToast,
    maybeShowFailureToast,
    $,
    bindAll,
    openModal,
    closeModal,
    bindModal,
    initCommonModalClosers,
    bindPanelToggles,
    bindFullscreenButton,
    isFriendlyOwner,
    safeStorageSet,
    mkSelect,
    mkFilterBar,
    attachPanZoom,
    createCanvasResizer
  };
})(window);