// 地図描画ヘルパー共通部品（戦略マップ map/strategic-map.js / 戦術マップ map/solomon-map.js 共用）
// ラベル配置・ピルバッジ（戦術マップ）・ハロー文字（戦略マップ、B案質感刷新第2段階）・海岸線ポリゴン展開を一本化する。
// 画面ごとの差異（ラベル余白、ヒット矩形記録、海岸線の分割数・振幅・ハッシュ）は
// bounds / onPlaced / profile パラメータで吸収し、描画結果は従来と同一に保つ。
(function (global) {
  'use strict';

  // ラベル矩形を占有リストへ登録できれば rect を、できなければ null を返す。
  // bounds: { left, right, top, bottom, cornerRight, cornerBottom }（画面端からの余白px）
  // 文字幅キャッシュ: 候補ごとに同じ文字列を再計測しない（初期倍率のパン/ピンチ負荷対策）
  const textWidthCache = new Map();
  const clearTextWidthCache = () => textWidthCache.clear();
  // セーフエリア実測（監査2026-12-24）: env(safe-area-inset-*) はJSから直接読めないため
  // プローブ要素のpaddingで測る。回転で変わるため短時間だけキャッシュする。
  // 非ブラウザ環境（スモーク）では全て0で、描画結果は従来と同一。
  let safeAreaCache = null, safeAreaCacheAt = 0;
  function safeAreaInsets() {
    const zero = { left: 0, right: 0, top: 0, bottom: 0 };
    if (typeof document === 'undefined' || !document.body || !document.createElement
      || typeof getComputedStyle !== 'function'
      || !(global.CSS && global.CSS.supports && global.CSS.supports('padding-left', 'env(safe-area-inset-left)'))) return zero;
    const now = Date.now();
    if (safeAreaCache && now - safeAreaCacheAt < 1000) return safeAreaCache;
    try {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
        + 'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);'
        + 'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
      document.body.appendChild(probe);
      const cs = getComputedStyle(probe);
      safeAreaCache = { left: parseFloat(cs.paddingLeft) || 0, right: parseFloat(cs.paddingRight) || 0,
        top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
      probe.remove();
    } catch (e) { safeAreaCache = zero; }
    safeAreaCacheAt = now;
    return safeAreaCache;
  }
  function measureTextCached(ctx, text, font) {
    const key = font + '\u0000' + text;
    let width = textWidthCache.get(key);
    if (width === undefined) {
      ctx.font = font;
      width = ctx.measureText(text).width;
      // 上限では全消去せず古い順に間引く（単体読込時は全消去へフォールバック）
      if (global.SolomonConstants?.trimCache) global.SolomonConstants.trimCache(textWidthCache, 6000);
      else if (textWidthCache.size > 6000) textWidthCache.clear();
      textWidthCache.set(key, width);
    }
    return width;
  }

  // 字間（第5段階の地名階層・地理ラベル用）。占有矩形の幅は字間分を自前で足し、
  // 描画は letterSpacing に任せる。spacing=0 は従来と同一。
  // letterSpacing 対応判定（監査2026-12-21）: 未対応環境では代入が無言で無効化され、
  // 占有だけ字間分広がって中心寄せ・下線がずれるため、実効字間を0へ落とす。
  // 判定はプローブ用ctxで一度だけ行い、記録型ctx（代入を記録するだけ）では
  // プロパティが残るため対応扱いになる（スモークの描画記録と整合）。
  let letterSpacingSupport = null;
  function supportsLetterSpacing(ctx) {
    if (letterSpacingSupport !== null) return letterSpacingSupport;
    // 代入プローブは未対応環境でも expando として残り得るため使わない。
    // 実Canvasではプロトタイプに属性があるかで判定し、記録型ctx等の非ブラウザ環境は対応扱い。
    letterSpacingSupport = typeof document === 'undefined' || 'letterSpacing' in ctx;
    return letterSpacingSupport;
  }
  const effectiveSpacing = (ctx, spacing = 0) => (spacing > 0 && supportsLetterSpacing(ctx) ? spacing : 0);
  const spacedWidth = (ctx, text, font, spacing = 0) => {
    const sp = effectiveSpacing(ctx, spacing);
    // 計測で呼び出し側の font / letterSpacing を壊さない（キャッシュ温冷で残る状態を変えない）
    const prevFont = ctx.font, prevSpacing = ctx.letterSpacing;
    try { ctx.letterSpacing = '0px'; } catch (e) { /* 未対応 */ }
    const width = measureTextCached(ctx, text, font);
    ctx.font = prevFont;
    try { ctx.letterSpacing = prevSpacing === undefined ? '0px' : prevSpacing; } catch (e) { /* 未対応 */ }
    return width + (sp > 0 ? sp * Math.max(0, [...String(text)].length - 1) : 0);
  };

  // ownerTag は文字列、または { tag, exempt: [衝突判定を免除するタグ] }。
  // 拠点ラベルは自マーカーだけ免除し、詳細文・兵科アイコンとは衝突させるために使う。
  // 衝突判定の空間索引（tryPlaceLabel 専用）: occupied は素の配列のまま変えず、
  // 配列そのものをキーに WeakMap で格子索引を持つ。呼び出し側の直接 push は
  // append-only 前提で差分登録し、length が登録済み件数を下回ったら索引を
  // 作り直す。切り詰めを観測する前に再成長した場合も、登録済み末尾要素の
  // 同一性が変わっていれば作り直す（バグチェック2027-01-01）。末尾以外の
  // 要素の差し替え・書き換えは前提外（描画1回分の occupied は追記だけで
  // 育つ）。判定結果は線形走査と完全一致させる:
  // 候補の絞り込みだけを格子で行い、衝突述語と exempt 判定は従来式そのまま。
  const labelIndexCache = new WeakMap();
  function tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9, bounds, ownerTag = null, spacing = 0, preWidth = null, gapX = 3, gapY = 2) {
    const tag = ownerTag && typeof ownerTag === 'object' ? ownerTag.tag : ownerTag;
    const exempt = new Set(ownerTag && typeof ownerTag === 'object' ? (ownerTag.exempt || []) : (ownerTag ? [ownerTag] : []));
    const rect = { x: x - padX, y: y - topOff, w: (preWidth === null ? spacedWidth(ctx, text, font, spacing) : preWidth) + padX * 2, h: boxH };
    if (rect.x < bounds.left || rect.x + rect.w > w - bounds.right || rect.y < bounds.top || rect.y + rect.h > h - bounds.bottom) return null;
    if (rect.x + rect.w > w - bounds.cornerRight && rect.y + rect.h > h - bounds.cornerBottom) return null;
    // 隙間は既定で横3px・縦2px。最終フォールバックだけ1pxへ緩める（横画面残り2026-12-26）
    const collides = (e) => !exempt.has(e.ownerTag) && !(rect.x + rect.w + gapX < e.x || e.x + e.w + gapX < rect.x || rect.y + rect.h + gapY < e.y || e.y + e.h + gapY < rect.y);
    let index = labelIndexCache.get(occupied);
    if (index && (occupied.length < index.indexedCount
      || (index.indexedCount > 0 && occupied[index.indexedCount - 1] !== index.lastIndexed))) {
      index = { grid: new Map(), overflow: [], indexedCount: 0, lastIndexed: null };
      labelIndexCache.set(occupied, index);
    }
    // 非有限・負の大きさ・負の隙間では格子の候補絞り込みが述語と一致する保証が
    // ないため線形へ落とす（NaN 矩形は述語上「衝突」になる従来挙動をそのまま保つ）。
    // 32件未満も索引構築が割に合わないため線形のまま。
    const queryLeft = rect.x - gapX, queryTop = rect.y - gapY;
    const queryRight = rect.x + rect.w + gapX, queryBottom = rect.y + rect.h + gapY;
    const gridUsable = occupied.length >= 32 && rect.w >= 0 && rect.h >= 0 && gapX >= 0 && gapY >= 0
      && Number.isFinite(queryLeft) && Number.isFinite(queryTop)
      && Number.isFinite(queryRight) && Number.isFinite(queryBottom);
    let blocked;
    if (!gridUsable) {
      blocked = occupied.some(collides);
    } else {
      if (!index) {
        index = { grid: new Map(), overflow: [], indexedCount: 0, lastIndexed: null };
        labelIndexCache.set(occupied, index);
      }
      // 直接 push 分（と前回配置分）を差分登録する。矩形は重なる全セルへ入れる。
      // 非有限・負の大きさ・6セル超の大矩形は overflow へ回し常時照合する。
      for (let i = index.indexedCount; i < occupied.length; i++) {
        if (!(i in occupied)) continue; // 疎配列の穴は線形走査（some）と同じく飛ばす
        const e = occupied[i];
        const indexable = e && e.w >= 0 && e.h >= 0 && Number.isFinite(e.x) && Number.isFinite(e.y)
          && Number.isFinite(e.x + e.w) && Number.isFinite(e.y + e.h);
        const cellX0 = indexable ? Math.floor(e.x / 64) : 0, cellX1 = indexable ? Math.floor((e.x + e.w) / 64) : 0;
        const cellY0 = indexable ? Math.floor(e.y / 64) : 0, cellY1 = indexable ? Math.floor((e.y + e.h) / 64) : 0;
        if (!indexable || (cellX1 - cellX0 + 1) * (cellY1 - cellY0 + 1) > 6) {
          index.overflow.push(e);
        } else {
          for (let cx = cellX0; cx <= cellX1; cx++) {
            for (let cy = cellY0; cy <= cellY1; cy++) {
              const key = cx + ',' + cy;
              const cell = index.grid.get(key);
              if (cell) cell.push(e); else index.grid.set(key, [e]);
            }
          }
        }
      }
      index.indexedCount = occupied.length;
      index.lastIndexed = occupied[index.indexedCount - 1];
      // 照会は隙間分だけ広げた矩形と重なるセルを引く（境界包含: ちょうど隙間分の
      // 距離は述語上「衝突」なので、広げた矩形の端に触れるセルも含める）。
      // 左・上端は述語の e.x+e.w+gapX < rect.x と引き算側で丸めがずれ得るため、
      // 数 ulp だけ外へ広げてセル境界上の取りこぼしを防ぐ（候補が増えるだけで
      // 判定は述語が決める）。右・下端は述語と同じ式なのでそのまま。
      const cellX0 = Math.floor((queryLeft - (Math.abs(queryLeft) + Math.abs(rect.x)) * Number.EPSILON * 2 - Number.MIN_VALUE) / 64);
      const cellX1 = Math.floor(queryRight / 64);
      const cellY0 = Math.floor((queryTop - (Math.abs(queryTop) + Math.abs(rect.y)) * Number.EPSILON * 2 - Number.MIN_VALUE) / 64);
      const cellY1 = Math.floor(queryBottom / 64);
      if ((cellX1 - cellX0 + 1) * (cellY1 - cellY0 + 1) > occupied.length) {
        // 照会範囲が広すぎてセル走査が線形走査より高い場合は線形へ落とす
        blocked = occupied.some(collides);
      } else {
        blocked = index.overflow.some(collides);
        for (let cx = cellX0; !blocked && cx <= cellX1; cx++) {
          for (let cy = cellY0; cy <= cellY1; cy++) {
            const cell = index.grid.get(cx + ',' + cy);
            if (cell && cell.some(collides)) { blocked = true; break; }
          }
        }
      }
    }
    if (blocked) return null;
    if (tag) rect.ownerTag = tag;
    occupied.push(rect);
    return rect;
  }

  // ハロー文字: 暗い縁取り（strokeText）を下に敷いてから文字を塗る。背景のピルは描かない。
  // font は呼び出し側で設定済みであること。縁取り幅は文字サイズに比例させる。
  // x は常に文字左端として扱うため、呼び出し側の textAlign・破線などの状態に引きずられないよう
  // ここで正規化する。半透明の文字（地理名・最終確認の残像など）は縁取りも連動して薄くし、
  // 「控えめ／古い」という意味が不透明な暗い塊で消えないようにする。
  function fillHaloText(ctx, text, x, y, fillStyle, haloStyle = null, spacing = 0) {
    const size = parseFloat((/([\d.]+)px/.exec(ctx.font || '') || [])[1]) || 9.5;
    const alphaMatch = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(String(fillStyle || ''));
    const textAlpha = alphaMatch ? Math.max(0, Math.min(1, parseFloat(alphaMatch[1]))) : 1;
    const haloAlpha = Math.min(0.92, textAlpha * 1.25); // 下限を置くとフェード帯で暗い塊だけ残る（監査2026-12-21）
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    ctx.strokeStyle = haloStyle || `rgba(3,14,24,${haloAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(2.2, Math.min(3.6, size * 0.32));
    ctx.fillStyle = fillStyle;
    // 字間は Canvas 標準の letterSpacing で付ける（1文字ずつ描くと描画コールが増え、
    // 文字列として読めなくなる）。未対応環境では字間なしで描かれるが、占有矩形は
    // spacedWidth 側で字間分を確保済みなので重なりは生じない。save/restore で戻る。
    const sp = effectiveSpacing(ctx, spacing);
    try { ctx.letterSpacing = `${sp}px`; } catch (e) { /* 字間なしへフォールバック */ }
    if (typeof ctx.strokeText === 'function') ctx.strokeText(text, x, y); // 実Canvasには常にある。記録型ctx等では縁取りだけ省略
    ctx.fillText(text, x, y);
    ctx.restore(); // 入口の letterSpacing は restore で戻る
  }

  // ハロー文字ラベル（B案質感刷新第2段階）。配置矩形・当たり判定はピルバッジと同一で、
  // 背景矩形の代わりに文字＋暗い縁取りで描く。accentColor があれば文字下に細い色線を引く
  // （選択中・原料不足・交戦発生など、旧ピルの枠色が担っていた区別を残すため）。
  function drawHaloLabel(ctx, text, x, y, font, textColor, accentColor, w, h, occupied, boxH = 13, bounds, onPlaced = null, ownerTag = null, opts = null) {
    const spacing = opts?.spacing || 0, accentWidth = opts?.accentWidth ?? 1.6;
    const rect = tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, 3, 9, bounds, ownerTag, spacing, null, opts?.gapX ?? 3, opts?.gapY ?? 2);
    if (!rect) return false;
    const prevFont = ctx.font;
    ctx.font = font;
    fillHaloText(ctx, text, x, y, textColor, null, spacing);
    ctx.font = prevFont;
    if (accentColor && accentWidth > 0) {
      // 文字の後に引く（先に引くとハローが線の上端を削る）。色線の下に暗い下地を敷き、
      // 自軍青×海上・同盟緑×陸上など背景と同化する組み合わせでも線が読めるようにする。
      ctx.save();
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(3,14,24,0.85)'; ctx.lineWidth = accentWidth + 1.2;
      ctx.beginPath(); ctx.moveTo(x, y + 2.6); ctx.lineTo(x + rect.w - 6, y + 2.6); ctx.stroke();
      ctx.strokeStyle = accentColor; ctx.lineWidth = accentWidth;
      ctx.beginPath(); ctx.moveTo(x, y + 2.6); ctx.lineTo(x + rect.w - 6, y + 2.6); ctx.stroke();
      ctx.restore();
    }
    if (onPlaced) onPlaced(rect);
    return true;
  }

  // 背景付きラベル（戦術マップ用）。配置できたら true。onPlaced(rect) でヒット矩形等を記録できる。
  function drawPillBadge(ctx, text, x, y, font, bg, textColor, borderColor, w, h, occupied, boxH = 13, bounds, onPlaced = null, ownerTag = null) {
    const rect = tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, 3, 9, bounds, ownerTag);
    if (!rect) return false;
    ctx.save();
    ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    try { ctx.letterSpacing = '0px'; } catch (e) { /* 未対応 */ }
    ctx.fillStyle = bg; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (borderColor) { ctx.strokeStyle = borderColor; ctx.lineWidth = 1; ctx.strokeRect(rect.x, rect.y, rect.w, rect.h); }
    ctx.fillStyle = textColor; ctx.fillText(text, x, y);
    ctx.restore();
    if (onPlaced) onPlaced(rect);
    return true;
  }

  // 海岸線ポリゴンの平滑展開（Catmull-Rom系＋決定論的ゆらぎ）。
  // profile 'solomon': ソロモン海域用（分割7/10、振幅は緯度経度スケール）
  // profile 'strategic': 戦略マップ用（分割8/10/14、環礁対応、経度正規化は呼び出し側指定）
  function expandCoastPolygon(coords, seed, coastType = 'smooth', profile = 'solomon', normalizeLon = null) {
    const pts = normalizeLon ? coords.map(([lat, lon]) => [lat, normalizeLon(lon)]) : coords;
    const n = pts.length;
    if (n < 3) return { coords: pts, bbox: null };
    const isRias = coastType === 'rias', isAtoll = coastType === 'atoll';
    let sub, tension, ampAt;
    if (profile === 'strategic') {
      sub = isRias ? 14 : isAtoll ? 8 : 10;
      tension = isRias ? 0.32 : isAtoll ? 0.46 : 0.40;
      const ampMax = isRias ? 0.16 : isAtoll ? 0.018 : 0.065;
      const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123; return (v - Math.floor(v)) * 2 - 1; };
      ampAt = (idx, segLen, t) => Math.min(ampMax, segLen * 0.12) * Math.sin(Math.PI * t) * (hash(idx, 1.3) * 0.54 + hash(idx * 2.1, 4.7) * 0.28 + hash(idx * 4.3, 9.1) * 0.18);
    } else {
      sub = isRias ? 10 : 7;
      tension = isRias ? 0.34 : 0.42;
      const ampScale = isRias ? 0.0038 : 0.0012;
      ampAt = (idx, segLen, t) => {
        const h1 = Math.sin(idx * 73.1 + seed * 197.3) * 43758.5453, h2 = Math.sin(idx * 191.7 + seed * 419.1) * 29183.1234;
        return Math.min(ampScale, segLen * 0.09) * Math.sin(Math.PI * t) * (((h1 - Math.floor(h1)) * 2 - 1) * 0.72 + ((h2 - Math.floor(h2)) * 2 - 1) * 0.28);
      };
    }
    const dense = [];
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const dLat = p2[0] - p0[0], dLon = p2[1] - p0[1], len = Math.hypot(dLat, dLon) || 0.01, segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const nLat = -dLon / len, nLon = dLat / len, m1Lat = tension * dLat, m1Lon = tension * dLon, m2Lat = tension * (p3[0] - p1[0]), m2Lon = tension * (p3[1] - p1[1]);
      for (let s = 0; s < sub; s++) {
        const t = s / sub, t2 = t * t, t3 = t2 * t, idx = i * sub + s;
        const amp = ampAt(idx, segLen, t);
        const lat = (2 * t3 - 3 * t2 + 1) * p1[0] + (t3 - 2 * t2 + t) * m1Lat + (-2 * t3 + 3 * t2) * p2[0] + (t3 - t2) * m2Lat + nLat * amp;
        const lon = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1Lon + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2Lon + nLon * amp;
        dense.push([lat, lon]);
        minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat); minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      }
    }
    return { coords: dense, bbox: { minLat, maxLat, minLon, maxLon } };
  }


  // 投影ファクトリ: 戦略マップ（固定範囲）と戦術マップ（動的中心）で同型だった
  // 投影12関数を共通化する。画面ごとの差異は cfg で吸収し、計算式・丸め・clamp は従来と同一。
  // cfg: { view, minScale, maxScale, margin, spanLon(), spanLat(), centerLat(), centerLon(),
  //        cosRef(), bounds(), pad(view,w,h)->[padX,padY], adjustInputLon(lon,centerLon),
  //        adjustOutputLon(lon), roundGeo, onViewChange() }
  function createProjection(cfg) {
    const view = cfg.view;
    const getPpd = (w, h) => Math.min(Math.max(120, w - cfg.margin) / (cfg.spanLon() * cfg.cosRef()),
      Math.max(120, h - cfg.margin) / cfg.spanLat());
    function geoToWorld(lat, lon, w, h) {
      const ppd = getPpd(w, h), centerLon = cfg.centerLon();
      return { x: w * 0.5 + (cfg.adjustInputLon(lon, centerLon) - centerLon) * cfg.cosRef() * ppd,
        y: h * 0.5 + (cfg.centerLat() - lat) * ppd };
    }
    function worldToGeo(wx, wy, w, h) {
      const ppd = getPpd(w, h);
      const lat = cfg.centerLat() - (wy - h * 0.5) / ppd;
      const lon = cfg.adjustOutputLon(cfg.centerLon() + (wx - w * 0.5) / (cfg.cosRef() * ppd));
      return cfg.roundGeo ? { lat: Number(lat.toFixed(3)), lon: Number(lon.toFixed(3)) } : { lat, lon };
    }
    function clampView(w, h) {
      const b = cfg.bounds();
      const nw = geoToWorld(b.maxLat, b.minLon, w, h), se = geoToWorld(b.minLat, b.maxLon, w, h);
      const cx = w * 0.5, cy = h * 0.5, [padX, padY] = cfg.pad(view, w, h);
      view.offsetX = Math.max(Math.min(0, -(se.x - cx) * view.scale + padX), Math.min(Math.max(0, -(nw.x - cx) * view.scale - padX), view.offsetX));
      view.offsetY = Math.max(Math.min(0, -(se.y - cy) * view.scale + padY), Math.min(Math.max(0, -(nw.y - cy) * view.scale - padY), view.offsetY));
    }
    function setView(scale, ox, oy, w, h) {
      view.scale = Math.max(cfg.minScale, Math.min(cfg.maxScale, Number(scale) || 1.0));
      if (typeof ox === 'number') view.offsetX = ox;
      if (typeof oy === 'number') view.offsetY = oy;
      if (cfg.onViewChange) cfg.onViewChange();
      if (w && h) clampView(w, h);
    }
    function focusGeo(lat, lon, targetScale, w, h) {
      view.scale = Math.max(cfg.minScale, Math.min(cfg.maxScale, targetScale || view.scale));
      const wp = geoToWorld(lat, lon, w, h);
      view.offsetX = -(wp.x - w * 0.5) * view.scale;
      view.offsetY = -(wp.y - h * 0.5) * view.scale;
      if (cfg.onViewChange) cfg.onViewChange();
      clampView(w, h);
    }
    const getView = () => ({ ...view });
    const worldToScreen = (wx, wy, w, h) => ({ x: w * 0.5 + (wx - w * 0.5) * view.scale + view.offsetX, y: h * 0.5 + (wy - h * 0.5) * view.scale + view.offsetY });
    const screenToWorld = (sx, sy, w, h) => ({ x: w * 0.5 + (sx - w * 0.5 - view.offsetX) / view.scale, y: h * 0.5 + (sy - h * 0.5 - view.offsetY) / view.scale });
    const geoToPixel = (lat, lon, w, h) => { const wp = geoToWorld(lat, lon, w, h); return worldToScreen(wp.x, wp.y, w, h); };
    const pixelToGeo = (sx, sy, w, h) => { const wp = screenToWorld(sx, sy, w, h); return worldToGeo(wp.x, wp.y, w, h); };
    return { getPpd, geoToWorld, worldToGeo, clampView, setView, focusGeo, getView, worldToScreen, screenToWorld, geoToPixel, pixelToGeo };
  }

  global.SolomonMapHelpers = { tryPlaceLabel, drawPillBadge, drawHaloLabel, fillHaloText, spacedWidth, effectiveSpacing, expandCoastPolygon, createProjection, clearTextWidthCache, safeAreaInsets };
})(window);
