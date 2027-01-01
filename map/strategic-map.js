(function(global) {
  const MIN_SCALE = 1.0, MAX_SCALE = 48.0, DETAIL_SCALE = 10.5;
  const view = { scale: DETAIL_SCALE, offsetX: 0, offsetY: 0, initialized: false };
  let lastHitRects = [];
  const landClipCache = new Map(), seaClipCache = new Map(); // sig→Path2D（背景余白用と通常用を共存させる）
  // キャッシュ上限では全消去せず古い順に間引く（正本: game/constants.js）
  const trimCache = (cache, limit) => {
    if (global.SolomonConstants?.trimCache) global.SolomonConstants.trimCache(cache, limit);
    else if (cache.size > limit) cache.clear();
  };
  const terrainShapeCache = new Map(); // 地形リージョン番号→不規則輪郭の調和波（決定的・毎回同じ形）
  const seaLinkCache = new Map(); // 拠点ペア→海路ウェイポイント列（描画用。焼き込み表で生成は軽くなったが、描画自体のフレーム予算として漸進処理は残す）
  let landLinkState = null; // 陸路リンクの辺マップ・経路キャッシュ（路線定義が変わるまで保持）
  let seaLinkRedrawScheduled = false;
  const lastContacts = new Map(); // fleetId -> {lat,lon,turn,short,owner}
  const clearLastContacts = () => lastContacts.clear(); // 新規開始・ロード時に前ゲームの残像を持ち越さない

  // 投影範囲: 西66°E(インド) 〜 東257°E(103°W・米本土内陸), 南46°S(タスマニア・NZ南島) 〜 北65°N
  // （2026-12-25 東・北拡張で東252°E・北65°N、2027-01-01 デンバー・エルパソ追加で東257°Eへ。
  //  旧範囲は東246°E・北58°N）
  const MIN_LON = 66.0, MAX_LON = 257.0, MIN_LAT = -46.0, MAX_LAT = 65.0;
  // ppd（1度あたりpx）の基準スパンは旧範囲（経度180度・緯度104度）に固定する。
  // 拡張範囲で割ると初期表示（HOME_FOCUS・倍率10.5）が約6%縮小して従来の見え方が
  // 変わるため。パン可能範囲（bounds）だけを拡張し、既存拠点の画面座標・初期表示・
  // LOD倍率の意味は不変。代償として最小倍率1では拡張分を含めた全域は同時に見えず、
  // 東端・北端はパンで見る（MIN_SCALE=1はスモーク期待値のため変更しない）。
  const PPD_SPAN_LON = 180.0, PPD_SPAN_LAT = 104.0;
  const CENTER_LAT = 22.0, CENTER_LON = 156.0, COS_REF = Math.cos((28 * Math.PI) / 180);
  const HOME_FOCUS = { lat: 38.5, lon: 133.5, scale: DETAIL_SCALE };

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);
  const isBoxOffscreen = (p1, p2, w, h, pad = 20) =>
    Math.max(p1.x, p2.x) < -pad || Math.min(p1.x, p2.x) > w + pad || Math.max(p1.y, p2.y) < -pad || Math.min(p1.y, p2.y) > h + pad;

  // 投影は map-helpers のファクトリへ一本化（計算式・丸め・clamp は従来と同一）
  const { getPpd, setView, focusGeo, getView, geoToPixel, pixelToGeo } =
    global.SolomonMapHelpers.createProjection({
      view, minScale: MIN_SCALE, maxScale: MAX_SCALE, margin: 32,
      spanLon: () => PPD_SPAN_LON, spanLat: () => PPD_SPAN_LAT,
      centerLat: () => CENTER_LAT, centerLon: () => CENTER_LON, cosRef: () => COS_REF,
      bounds: () => ({ minLat: MIN_LAT, maxLat: MAX_LAT, minLon: MIN_LON, maxLon: MAX_LON }),
      pad: (v) => { const p = v.scale <= 1.05 ? 48 : 24; return [p, p]; },
      adjustInputLon: (lon) => normalizeLon(lon),
      adjustOutputLon: (lon) => (lon > 180 ? lon - 360 : lon),
      roundGeo: true,
      onViewChange: () => { view.initialized = true; lastHitRects = []; } // 表示位置が変わったら旧ラベル矩形の当たり判定を無効化する
    });

  function resetView(w, h) {
    if (w && h) focusGeo(HOME_FOCUS.lat, HOME_FOCUS.lon, HOME_FOCUS.scale, w, h);
    else { view.scale = HOME_FOCUS.scale; view.initialized = false; }
  }

  const expandCoastPolygon = (rawCoords, seed = 1, coastType = 'smooth') => window.SolomonMapHelpers.expandCoastPolygon(rawCoords, seed, coastType, 'strategic', normalizeLon);

  // 実海岸線Path2D（ビュー単位キャッシュ）。地形質感・勢力圏は陸地へ、海域・浅海は海へクリップし地理と矛盾させない
  let coastBboxCache = null; // リング毎bbox（画面外カリング用。海岸線データ差し替え時のみ再計算）
  function coastRingBboxes(coast) {
    if (coastBboxCache?.src === coast) return coastBboxCache.boxes;
    const boxes = coast.map((ring) => {
      let minLat = 90, maxLat = -90, minLon = 999, maxLon = -999;
      for (let i = 0; i + 1 < ring.length; i += 2) {
        const lon = ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1];
        if (ring[i] < minLat) minLat = ring[i]; if (ring[i] > maxLat) maxLat = ring[i];
        if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      }
      return { minLat, maxLat, minLon, maxLon };
    });
    coastBboxCache = { src: coast, boxes };
    return boxes;
  }
  // 穴（カスピ海）は外環と逆巻きのため、同じPathへ入れると nonzero 塗り・クリップで
  // 自動的にくり抜かれる。外環＋穴の結合配列は海岸線同一性でキャッシュする。
  let coastAllCache = null;
  function coastAllRings() {
    const coast = global.SolomonCoastline;
    if (!Array.isArray(coast)) return coast;
    if (coastAllCache?.src === coast) return coastAllCache.rings;
    const holes = global.SolomonCoastlineHoles;
    const rings = Array.isArray(holes) && holes.length ? coast.concat(holes) : coast;
    coastAllCache = { src: coast, rings };
    return rings;
  }
  const ringOnScreen = (box, w, h, pad = 30) => !isBoxOffscreen(
    geoToPixel(box.maxLat, box.minLon, w, h), geoToPixel(box.minLat, box.maxLon, w, h), w, h, pad);
  // 小さいリングは間引きで退化（3点未満）させない
  const ringStride = (ring, base) => Math.max(1, Math.min(base, Math.floor((ring.length / 2 - 1) / 2) || 1));
  let clipCacheCoast = null;
  // クリップPathは構築時点のオフセットで保持し、余白内のパンでは平行移動して再利用する
  // （署名へオフセット完全値を含めるとパン毎フレーム海岸線Pathを再構築してしまうため）。
  // 余白を超えてパンしたら、画面へ入ってきたリングを取り込むため作り直す。
  // 動的クリップ余白は背景・場と揃え、パン中の再構築を減らす
  function getLandClipEntry(w, h, pad = 144) {
    const coast = global.SolomonCoastline;
    if (!Array.isArray(coast) || !coast.length || typeof global.Path2D === 'undefined') return null;
    // 背景キャッシュと同じく海岸線データ同一性を鍵に含める（差し替え時に古いクリップを使わない）
    if (clipCacheCoast !== coast) { landClipCache.clear(); seaClipCache.clear(); clipCacheCoast = coast; }
    const sig = [w, h, view.scale, pad].join('|');
    const cached = landClipCache.get(sig);
    if (cached && Math.abs(view.offsetX - cached.offsetX) <= pad && Math.abs(view.offsetY - cached.offsetY) <= pad) return cached;
    const path = new global.Path2D(), cStride = view.scale >= 3.0 ? 1 : view.scale >= 1.6 ? 2 : 3;
    const allRings = coastAllRings();
    const boxes = coastRingBboxes(allRings);
    allRings.forEach((ring, ri) => {
      if (!ringOnScreen(boxes[ri], w, h, pad)) return; // 画面外リングはクリップPathへ入れない
      let started = false;
      for (let i = 0; i + 1 < ring.length; i += 2 * ringStride(ring, cStride)) {
        const q = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
        if (!started) { path.moveTo(q.x, q.y); started = true; } else path.lineTo(q.x, q.y);
      }
      path.closePath();
    });
    trimCache(landClipCache, 4);
    const entry = { path, offsetX: view.offsetX, offsetY: view.offsetY };
    landClipCache.set(sig, entry);
    return entry;
  }
  function clipWithEntry(ctx, entry, rule) {
    const dx = view.offsetX - entry.offsetX, dy = view.offsetY - entry.offsetY;
    if (dx || dy) ctx.translate(dx, dy);
    if (rule) ctx.clip(entry.path, rule); else ctx.clip(entry.path);
    if (dx || dy) ctx.translate(-dx, -dy);
  }
  function clipToLand(ctx, w, h, pad) {
    const entry = getLandClipEntry(w, h, pad);
    if (entry) clipWithEntry(ctx, entry);
    return Boolean(entry);
  }
  function clipToSea(ctx, w, h, pad = 60) {
    const land = getLandClipEntry(w, h, pad);
    if (!land) return false;
    const sig = [w, h, view.scale, pad].join('|');
    let entry = seaClipCache.get(sig);
    if (!entry || entry.landOffsetX !== land.offsetX || entry.landOffsetY !== land.offsetY) {
      const path = new global.Path2D();
      if (typeof path.addPath !== 'function') return false; // 海クリップが作れない環境では無効として扱う
      path.rect(-4000, -4000, w + 8000, h + 8000); // 平行移動しても画面を覆う大きさ
      path.addPath(land.path);
      trimCache(seaClipCache, 4);
      entry = { path, offsetX: land.offsetX, offsetY: land.offsetY, landOffsetX: land.offsetX, landOffsetY: land.offsetY };
      seaClipCache.set(sig, entry);
    }
    clipWithEntry(ctx, entry, 'evenodd');
    return true;
  }

  const { BATHYMETRY, LANDMASS_ROWS, CHINA_MOUNTAIN_SPINES, INLAND_WATERWAYS, effectiveWaterwayMinScale,
    POLITICAL_BORDERS, TERRAIN_REGIONS, TERRAIN_DOTS, GEO_LABELS } = global.SolomonGeoData;

  const LANDMASSES = LANDMASS_ROWS.map(([name, tier, coast, seed, rawCoords, spineCoords]) => {
    const exp = expandCoastPolygon(rawCoords, seed, coast);
    return { name, tier, coords: exp.coords, bbox: exp.bbox, spine: Array.isArray(spineCoords) ? spineCoords.map(([lat, lon]) => [lat, normalizeLon(lon)]) : null };
  });

  // 台風表現＋積雪境界（2026-12-26）: 表示のみの純関数（判定系・セーブ不変）。
  // 月別の雪線緯度（北半球）。2026-12-25 北拡張（65°N）に合わせ晩春〜初秋は北へ寄せ直し済み
  // （7月は地図外=積雪なし。冬期は従来値）。
  const SNOW_LAT = [38.5, 39, 42, 46, 54, 60, 66, 62, 56, 48, 42, 39.5];
  const snowSmooth = (lo, hi, v) => {
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const snowNoise = (lat, lon) =>
    (Math.sin(lat * 1.7 + lon * 0.9) + Math.sin(lon * 2.3 - lat * 0.6) + Math.sin((lat + lon) * 0.8)) / 3;
  // 山地・高原・平地リージョンだけを雪量計算用に前処理する（回転・正規化経度を固定）
  const SNOW_TERRAIN = TERRAIN_REGIONS
    .filter((tr) => tr.kind === 'mountain' || tr.kind === 'plateau' || tr.kind === 'plain')
    .map((tr) => {
      const rot = (tr.rot || 0) * Math.PI / 180;
      return { ...tr, nLon: tr.lon < 0 ? tr.lon + 360 : tr.lon, cosR: Math.cos(rot), sinR: Math.sin(rot) };
    });
  // 雪量 0〜1。月別雪線＋経度補正（日本海側・朝鮮は豪雪で南へ、華北内陸は乾燥で北へ、
  // 北米西岸は海洋性気候で北へ）を土台に、山地への近さで雪の舌を南へ張り出し、
  // 平地では相対的に北へ退かせる。縁は緯度換算約4度の帯で遷移し、解けかけ
  // （春・初冬）は境界付近を決定的ノイズでまだらにする。標高データは無いため
  // 「山地リージョンへの距離」が代理指標で、表示は模式である。
  function snowAmountAt(lat, lon, month) {
    const m = Math.min(12, Math.max(1, Math.floor(month || 1)));
    const snowBase = SNOW_LAT[m - 1];
    if (snowBase >= MAX_LAT || !(lat > snowBase - 16)) return 0;
    const nLon = lon < 0 ? lon + 360 : lon;
    const gauss = (c, wd) => Math.exp(-(((nLon - c) / wd) ** 2));
    const corr = -2.6 * gauss(138, 9) - 2.0 * gauss(127, 5) + 1.8 * gauss(114, 6)
      + 3.2 * Math.max(0, Math.min(1, (nLon - 205) / 15));
    let d = lat - (snowBase + corr + snowNoise(0, nLon) * 1.2);
    let bonus = 0, penalty = 0;
    for (const tr of SNOW_TERRAIN) {
      if (Math.abs(lat - tr.lat) > tr.rLat * 2.6 + 2) continue;
      let dLon = nLon - tr.nLon;
      if (dLon > 180) dLon -= 360; else if (dLon < -180) dLon += 360;
      if (Math.abs(dLon) > tr.rLon * 2.6 + 2) continue;
      const x = dLon * COS_REF, y = lat - tr.lat;
      const u = (x * tr.cosR + y * tr.sinR) / Math.max(0.2, tr.rLon * COS_REF);
      const v = (-x * tr.sinR + y * tr.cosR) / Math.max(0.2, tr.rLat);
      const q2 = u * u + v * v;
      if (q2 > 6.8) continue;
      const prox = Math.exp(-1.8 * q2); // リージョン縁(q=1)で約0.17、外側へ舌が伸びる
      if (tr.kind === 'plain') {
        penalty = Math.max(penalty, 2.4 * prox); // 平地は山地の舌に埋められず北へ退く
      } else {
        // 熱帯山地に雪を出さないよう、リージョン緯度で張り出し量を絞る
        const gate = snowSmooth(18, 27, tr.lat);
        // 大きな山塊（ヒマラヤ等）ほど張り出しを強くする（標高の代理）
        const amp = (tr.kind === 'mountain' ? 6 + Math.min(3, tr.rLon * 0.3)
          : 3.5 + Math.min(2, tr.rLon * 0.25)) * gate;
        bonus = Math.max(bonus, amp * prox);
      }
    }
    const meltF0 = [0, 0, 0.5, 1, 0.7, 0.2, 0, 0, 0, 0.3, 0.45, 0.15][m - 1];
    // 解けかけは山地の縁から先に解け、中心部の残雪だけが残る
    d += bonus * (1 - 0.25 * meltF0) - penalty;
    let amount = snowSmooth(-2, 2, d); // 縁は約4度の帯で遷移
    const meltF = meltF0;
    if (meltF > 0 && amount > 0.03 && amount < 0.97) {
      // 解けかけは平地から先に解け、境界付近がまだらになる（決定的・月間で跳ばない）
      const n = snowNoise(lat * 2.7, nLon * 2.7);
      amount += meltF * 0.22 * n * amount * (1 - amount) * 4;
      amount *= 1 - meltF * 0.35 * (0.5 - 0.5 * n) * (1 - Math.min(1, bonus / 6));
    }
    return Math.min(1, Math.max(0, amount));
  }
  // 個別ストームの雲帯仕様。腕は太い帯で中心ほど濃く、濃さ上限でラベルを埋めない。
  // 眼は「強い台風・強いサイクロン」（強度0.6以上）以上。色は白寄り＋勢力色味。
  function stormCloudSpec(intensity) {
    const it = Math.min(1, Math.max(0, intensity || 0));
    const base = it >= 0.8 ? [248, 113, 113] : it >= 0.55 ? [192, 132, 252] : [147, 197, 253];
    const whiteMix = 0.62 - 0.3 * it; // 弱いほど白寄り、強いほど色味が立つ
    const rgb = base.map((c) => Math.round(c + (255 - c) * whiteMix));
    return {
      arms: it >= 0.35 ? 4 : 3,
      eye: it >= 0.6,
      rgb,
      alphaCap: 0.16 + 0.24 * it, // 最大でも0.40。拠点名・艦隊ラベルは後描きで読める
      widthMul: 0.10 + 0.09 * it // 暴風域半径に対する腕の最大太さ比
    };
  }


  // B案質感刷新第4段階: 色覚多様性に配慮したOkabe-Ito系パレット（暗い地図面向けに明度調整）。
  // 自軍=青、同盟=青緑、敵対=朱、中立=橙。勢力圏の輪郭線種（自軍=実線・敵対=破線・中立=点線）でも区別する。
  // 拠点・艦隊マーカーと外交画面の文字色も resolveDiplomaticColor 経由で同じパレットに揃う。
  const DIPLOMATIC_PALETTE = {
    self: [56, 150, 215], ally: [45, 195, 145], enemy: [235, 125, 45], neutral: [242, 195, 65]
  };
  const DIPLOMATIC_DASH = { self: [], ally: [9, 3, 2, 3], enemy: [7, 4], neutral: [2, 4] };
  function resolveDiplomaticClass(owner, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    const logi = global.SolomonLogistics;
    if (!owner || owner === 'NEUTRAL') return 'neutral';
    if (owner === playerSide) return 'self';
    if (logi?.isAlliedFaction?.(owner, playerSide)) return 'ally';
    if (logi?.areFactionsAtWar?.(owner, playerSide, eraYear, eraMonth)) return 'enemy';
    return 'neutral';
  }
  const paletteHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  function resolveDiplomaticColor(owner, playerSide = 'JP', eraYear = 1935, eraMonth = 1) {
    return paletteHex(DIPLOMATIC_PALETTE[resolveDiplomaticClass(owner, playerSide, eraYear, eraMonth)]);
  }

  const getMaxVisibleTier = (scale) => (scale < 3.2 ? 3 : scale < DETAIL_SCALE ? 2 : 3);
  // B案質感刷新第3段階: LOD 4段階（戦略／作戦／地域／詳細）と境界フェード。
  // 要素の出現・消失は境界倍率の前後±15%（対数スケール）で不透明度を連続的に変え、
  // ピンチ中に急に現れたり消えたりしないようにする。境界ちょうどでは不透明度0.5。
  const LOD_BOUNDARIES = [3.2, 7, 16];
  const lodAlpha = (scale, boundary) => {
    if (!(scale > 0) || !(boundary > 0)) return 0;
    const t = Math.log(scale / boundary) / Math.log(1.15);
    return Math.max(0, Math.min(1, (t + 1) / 2));
  };
  // lo〜hi の帯だけ見える要素（海域名ラベル等）の不透明度。lo/hi が null の側は無制限。
  const lodBandAlpha = (scale, lo, hi) =>
    (lo ? lodAlpha(scale, lo) : 1) * (hi ? 1 - lodAlpha(scale, hi) : 1);
  const lodStage = (scale) => (scale < LOD_BOUNDARIES[0] ? 1 : scale < LOD_BOUNDARIES[1] ? 2 : scale < LOD_BOUNDARIES[2] ? 3 : 4);
  // alpha<=0 なら描かず、0<alpha<1 なら globalAlpha を掛けて描く（色文字列は書き換えない）
  function withAlpha(ctx, alpha, fn) {
    if (!(alpha > 0.01)) return false;
    if (alpha >= 0.999) { fn(); return true; }
    ctx.save(); ctx.globalAlpha *= alpha; fn(); ctx.restore();
    return true;
  }
  // tier3拠点・tier3シーレーンの不透明度: 広域クラスタ（s<3.2）では集約表示のため1、
  // 作戦段階へ移ると薄れて消え、詳細表示（DETAIL_SCALE）で再び薄く現れる。
  const tier3Alpha = (scale) => Math.max(1 - lodAlpha(scale, LOD_BOUNDARIES[0]),
    0.7 * lodAlpha(scale, DETAIL_SCALE)); // 戦略で1→作戦/地域で0→詳細で0.7まで薄く戻る
  const tracePath = (ctx, pts, close = true) => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); if (close) ctx.closePath(); };

  // 索敵距離比の一本化: 1以下で可視、閾値で接触精度。定数は情報レイヤー描画と共有する。
  const RECON_RANGE = { baseMin: 260, baseBonusWar: 130, baseBonusPeace: 90, fleetWar: 360, fleetPeace: 280 };
  // 情報レイヤー追加（2026-12-25）: 補給・索敵は3状態循環。旧セーブの真偽値も読む
  // （true=従来表示、false/未定義/異常値=非表示）。表示のみで数値は不変。
  const supplyLayerMode = (layers) => layers?.supply === 'arrival' ? 'arrival'
    : (layers?.supply === true || layers?.supply === 'routes') ? 'routes' : 'off';
  const reconLayerMode = (layers) => layers?.recon === 'freshness' ? 'freshness'
    : (layers?.recon === true || layers?.recon === 'range') ? 'range' : 'off';
  // 到達率帯（辺色分けと同じ閾値）と鮮度帯の色
  const ARRIVAL_BANDS = [
    { min: 0.85, rgb: [74, 222, 128] }, { min: 0.6, rgb: [250, 204, 21] },
    { min: 0.35, rgb: [251, 146, 60] }, { min: -1, rgb: [239, 68, 68] }];
  const arrivalBandOf = (rate) => ARRIVAL_BANDS.findIndex((b) => rate >= b.min);
  const FRESHNESS_BANDS = [ // age: 0=確認済み / 1-2=新しい / 3-5=古い / それ以外=不明・失効
    { maxAge: 0, rgb: [74, 222, 128] }, { maxAge: 2, rgb: [250, 204, 21] },
    { maxAge: 5, rgb: [251, 146, 60] }, { maxAge: Infinity, rgb: [148, 163, 184] }];
  const freshnessBandOf = (age) => FRESHNESS_BANDS.findIndex((b) => age <= b.maxAge);
  // 情報レイヤー第3段階: 敵補給推定帯・敵航空脅威推定面。
  // 入力は偵察スナップショットの帯・概算だけ（表示時に敵の正確値を読まない）。
  // 経過3〜5ターンは隣接区分まで含めた範囲表示に広げ、5ターン超は失効で出さない。
  const SUPPLY_EST_LABELS = ['充足', 'やや細い', '不足', '深刻な不足'];
  const AIR_THREAT_LABELS = ['小', '中', '大', '特大'];
  // 脅威区分は機数＋確認済み機種構成（正本は logistics.airThreatLevelOf）
  const airThreatLevelOf = (estAirCount, confirmedAirKeys) =>
    (global.SolomonLogistics?.airThreatLevelOf
      ? global.SolomonLogistics.airThreatLevelOf(estAirCount, confirmedAirKeys)
      : !(Number.isFinite(estAirCount) && estAirCount > 0) ? -1
        : estAirCount >= 90 ? 3 : estAirCount >= 45 ? 2 : estAirCount >= 15 ? 1 : 0);
  const estimateRangeLabel = (labels, idx, age, worseFirst) => {
    const widen = age >= 3 ? 1 : 0;
    const lo = labels[Math.max(0, idx - widen)], hi = labels[Math.min(labels.length - 1, idx + widen)];
    if (lo === hi) return lo;
    return worseFirst ? `${hi}〜${lo}` : `${lo}〜${hi}`;
  };
  // 敵推定の共通ゲート: 非友好・非中立・偵察済み・鮮度内（5ターン以内）だけ
  const enemyEstimateSnap = (logi, b, playerSide, curTurn, friendly, kind) => {
    if (friendly(b.owner) || b.owner === 'NEUTRAL') return null;
    const snap = b.intel?.[playerSide];
    if (!snap?.everInspected) return null;
    // 補給帯・駐機推定はそれぞれの確認ターンで鮮度を測る（旧記録はlastTurn）
    const recTurn = (kind === 'supply' ? snap.estSupplyTurn : snap.estAirTurn) || snap.lastTurn;
    const age = logi?.intelAgeTurns ? logi.intelAgeTurns(recTurn, curTurn)
      : Math.max(0, curTurn - (recTurn || curTurn));
    return age <= 5 ? { snap, age } : null; // 失効後は推定を出さない
  };
  // 到達・鮮度リングは場ラスタ（accumulateField）と同じ東西伸縮で楕円にし、面と輪を一致させる（監査2026-12-25）
  const ringXScale = (lat) => (Number.isFinite(lat)
    ? Math.max(0.7, Math.min(1.7, COS_REF / Math.max(0.3, Math.cos(lat * Math.PI / 180)))) : 1);
  const traceRing = (ctx, p, r, lat) => {
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') ctx.ellipse(p.x, p.y, r * ringXScale(lat), r, 0, 0, Math.PI * 2);
    else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  };
  function strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const logi = global.SolomonLogistics;
    const isFriendly = (own) => own === playerSide || Boolean(logi?.isAlliedFaction?.(own, playerSide));
    if (!fleet || isFriendly(fleet.owner)) return 0;
    const isWar = Boolean(logi?.areFactionsAtWar?.(fleet.owner, playerSide, eraYear, eraMonth));
    const baseBonus = isWar ? RECON_RANGE.baseBonusWar : RECON_RANGE.baseBonusPeace;
    const fleetRange = isWar ? RECON_RANGE.fleetWar : RECON_RANGE.fleetPeace;
    let best = 99;
    (bases || []).forEach((b) => { if (isFriendly(b.owner)) best = Math.min(best, logi.calcNauticalMiles(b.lat, b.lon, fleet.lat, fleet.lon) / Math.max(RECON_RANGE.baseMin, (b.airbaseLv || 1) * baseBonus)); });
    (fleets || []).forEach((f) => { if (isFriendly(f.owner) && (f.ships || []).some((sh) => !sh.sunk)) best = Math.min(best, logi.calcNauticalMiles(f.lat, f.lon, fleet.lat, fleet.lon) / fleetRange); });
    return best;
  }
  const isStrategicFleetVisible = (fleet, bases, fleets, playerSide, eraYear, eraMonth) =>
    Boolean(fleet) && strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth) <= 1;
  function reconQuality(fleet, bases, fleets, playerSide, eraYear, eraMonth) {
    const best = strategicReconRatio(fleet, bases, fleets, playerSide, eraYear, eraMonth);
    return best <= 0.45 ? 3 : best <= 0.75 ? 2 : best <= 1 ? 1 : 0;
  }
  // 地上戦表示ビュー（真値漏れ4〜6）: 非関与の地上戦は偵察推定がある場合だけ
  // turn不明時は年齢0にせず非表示側へ倒す（fail-closed。監査2026-12-26）
  const gbView = (b, playerSide, turn) => global.SolomonLogistics?.groundBattleViewForObserver
    ? global.SolomonLogistics.groundBattleViewForObserver(b, playerSide,
      turn || Number.MAX_SAFE_INTEGER)
    : { visible: false, involved: false, estimated: false };
  const gbVisible = (b, playerSide, turn) => gbView(b, playerSide, turn).visible;

  // 敵艦隊表示A案（2026-12-26）: 戦略表示の推定は決定的ハッシュで作る純関数。
  // 同じターン・精度では描画のたびに同じ推定になり、ターンが進む（再偵察相当）
  // と引き直す。近接目視の記録がある今ターンの接触だけ正確値を出す。
  // ラベルは横画面の脱落を避けるため短縮形（「敵艦隊（空母?・約10隻）」）とし、
  // 「含む可能性」の全文は詳細パネル・報告文で出す。
  const fleetEstCache = new Map();
  function fleetDisplayEstimate(f, rq, playerSide, eraYear, curTurn, state) {
    const logi = global.SolomonLogistics;
    if (!f || rq <= 0 || !logi?.generateEstimatedReport) return null;
    if (f.owner === playerSide || logi.isAlliedFaction?.(f.owner, playerSide)) return null;
    const intel = f.intel?.[playerSide];
    const closeVisual = Boolean(intel?.closeVisual && intel.visible
      && (intel.detailLevel || 0) >= 3
      && (logi.intelAgeTurns ? logi.intelAgeTurns(intel.lastTurn, curTurn) <= 0 : true));
    const aliveN = (f.ships || []).filter((sh) => !sh.sunk).length;
    const compSig = (f.ships || []).map((sh) => sh.sunk ? '' : sh.classKey).join(',');
    const doc = state?.factions?.[playerSide]?.reconDoctrine || {};
    // 推定の種は接触開始相当（intel.lastTurn）に固定し、現在ターンで
    // 引き直して平均化できないようにする。記録が無ければ艦隊ID固定
    // （種0）。キャッシュキーも同じ種で整合させる（監査2026-12-26）。
    const seedTurn = intel?.lastTurn > 0 ? intel.lastTurn : 0;
    const key = `${f.id}|${rq}|${playerSide}|${eraYear}|seed${seedTurn}|${aliveN}|${closeVisual ? 1 : 0}|${compSig}|${doc.stage || 1}|${doc.contactDetailBonus || 0}|${state?.factions?.[playerSide]?.techBonuses?.sigintBonus || 0}|${f.speedMode || ''}|${f.waypoints?.[0]?.join(',') || ''}`;
    let hit = fleetEstCache.get(key);
    if (hit) return hit;
    if (fleetEstCache.size > 600) fleetEstCache.clear();
    const opts = {
      observer: playerSide, turn: seedTurn, eraYear, closeVisual,
      reconDoctrine: state?.factions?.[playerSide]?.reconDoctrine || null,
      sigintBonus: state?.factions?.[playerSide]?.techBonuses?.sigintBonus || 0
    };
    // 継続接触中はintelスナップショットの推定を保持し、ターンごとの
    // 引き直し平均化で真値へ寄せられないようにする（真値漏れ4〜6）。
    const heldAge = intel?.lastTurn != null && logi.intelAgeTurns
      ? logi.intelAgeTurns(intel.lastTurn, curTurn) : 99;
    const held = intel?.visible && heldAge <= 5 && intel.estimatedCount > 0
      && (intel.detailLevel || 0) >= rq;
    const est = held ? {
      count: intel.estimatedCount, roles: intel.estimatedRoles || '',
      sizeBand: intel.estimatedSizeBand || '', topCategory: intel.estimatedTopCategory || '',
      topLabel: intel.estimatedTopLabel || '', note: intel.misidentifiedNote || '',
      // held推定でも近接目視は今ターン（intelAge<=0）の場合だけ正確扱い
      closeVisual
    } : logi.generateEstimatedReport(f, rq, opts);
    let trueHeading = null;
    if (f.waypoints?.length) {
      trueHeading = logi.calcBearingDeg(f.lat, f.lon, f.waypoints[0][0], f.waypoints[0][1]);
    }
    const course = held && intel.headingText
      ? { headingDeg: intel.headingDeg ?? null, headingText: intel.headingText,
          estSpeedKt: intel.estSpeedKt ?? null, speedBandLabel: intel.estSpeedBand || '' }
      : logi.estimateFleetCourse
        ? logi.estimateFleetCourse(f, rq, trueHeading,
          logi.getFleetMovementSpec?.(f)?.speedKt || 18, opts)
        : { headingDeg: null, headingText: '針路不明', estSpeedKt: null, speedBandLabel: '' };
    hit = { ...est, ...course, detailLevel: rq };
    fleetEstCache.set(key, hit);
    return hit;
  }
  function fleetIntelLabel(f, rq, playerSide, eraYear, eraMonth, curTurn, state) {
    const logi = global.SolomonLogistics;
    const aliveN = (f.ships || []).filter((sh) => !sh.sunk).length;
    const friendly = f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide);
    if (f.owner === playerSide) {
      return `${f.type === 'TP' ? (f.tacticalCommand ? '[指揮]' : '[船団]') : f.type === 'SS' ? '[潜]' : ''}${f.short}(${aliveN})`;
    }
    if (friendly) {
      // 同盟艦隊ラベルに正確な隻数を出さない（概況のみ。監査2027-01-01）
      return `${f.type === 'TP' ? '[船団]' : f.type === 'SS' ? '[潜]' : ''}${f.short}（概況）`;
    }
    if (rq <= 0) return '未確認艦隊';
    const est = fleetDisplayEstimate(f, rq, playerSide, eraYear, curTurn, state);
    if (!est) return '未確認艦隊';
    const isWar = Boolean(logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
    if (rq <= 1) return `未確認艦隊（規模：${est.sizeBand}）`;
    if (rq === 2) {
      return `${isWar ? '敵艦隊' : '艦隊'}（${est.topLabel ? `${est.topLabel}?・` : ''}約${est.count}隻）`;
    }
    const prefix = est.topCategory === 'SS' ? '[潜]'
      : est.topCategory === 'AUX' ? '[船団]' : '';
    // 近接目視なしでは艦隊名を出さない（詳細パネルと同基準。全体点検2026-12-29）
    return est.closeVisual ? `${prefix}${f.short}(${est.count})`
      : `${prefix}${isWar ? '敵艦隊' : '艦隊'}（約${est.count}隻?）`;
  }

  // 敵艦隊の表示位置（真値漏れ是正第1段階2027-01-01）: 可視時も真位置で
  // 描かず、接触記録の誤差ベクトル（無ければ決定的誤差）を真位置へ加えた
  // 推定位置で描く。接触判定そのものは従来どおり真値の幾何で決まる。
  function fleetDisplayPosition(f, bases, fleets, playerSide, eraYear, eraMonth, curTurn, state, latOverride, lonOverride) {
    const lat = Number.isFinite(latOverride) ? latOverride : f?.lat;
    const lon = Number.isFinite(lonOverride) ? lonOverride : f?.lon;
    const logi = global.SolomonLogistics;
    if (!f || !Number.isFinite(lat) || !Number.isFinite(lon)) return { lat, lon };
    if (f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide)) {
      return { lat, lon };
    }
    const rqRaw = reconQuality(f, bases, fleets, playerSide, eraYear, eraMonth);
    if (!logi?.estimateFleetPositionOffset
      || !logi?.applyFleetPositionOffset) return { lat, lon };
    // 索敵圏外（rq=0）でも真位置を返さない。呼び出し側の可視ゲートが
    // 漏れても推定位置しか出ないよう精度1相当の誤差で描く（監査2027-01-01）
    const rq = Math.max(1, rqRaw);
    const intel = f.intel?.[playerSide];
    let offset = null;
    if (intel?.posEstimated && (intel.detailLevel || 0) === rq
      && Number.isFinite(intel.posErrBearingDeg)
      && Number.isFinite(intel.posErrNm)) {
      offset = { bearingDeg: intel.posErrBearingDeg, distNm: intel.posErrNm };
    } else {
      const seedTurn = intel?.everSpotted && intel.lastTurn > 0
        ? (global.SolomonConstants?.strategicTurnFromHourTurn?.(intel.lastTurn)
          || curTurn || 1)
        : (curTurn || 1);
      offset = logi.estimateFleetPositionOffset(f.id || f.short || 'fleet',
        playerSide, seedTurn, rq, { eraYear,
          reconDoctrine: state?.factions?.[playerSide]?.reconDoctrine || null,
          sigintBonus: state?.factions?.[playerSide]?.techBonuses?.sigintBonus || 0 });
    }
    const [estLat, estLon] = logi.applyFleetPositionOffset(lat, lon, offset);
    return { lat: estLat, lon: estLon };
  }

  // 艦隊の進路表示判定（船体向き・航跡・アニメーション線・占有登録で共用。監査2026-12-21）。
  // 精度3未満の敵は固定向き・航跡なし。方位は散らした表示位置でなく真位置から取る。
  // ウェイポイントが近距離（到着直前・停止相当）なら航跡を出さない。
  function fleetCourse(f, baseX, baseY, w, h, playerSide, eraYear, eraMonth, bases, allFleets, opts = {}) {
    const logi = global.SolomonLogistics;
    const rq = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
    const friendly = f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide);
    if (!friendly) {
      // 敵の船体向き・航跡は推定針路（8方位）のみ。真のウェイポイント方位は出さない
      if (rq < 2 || !f.waypoints?.length) return { rq, courseKnown: false, heading: -Math.PI / 2, wake: false };
      const est = fleetDisplayEstimate(f, rq, playerSide, eraYear, opts.curTurn || 1, opts.state);
      if (est?.headingDeg == null) return { rq, courseKnown: false, heading: -Math.PI / 2, wake: false };
      // headingDegは北=0・時計回り。画面角へ変換（北=上）
      return { rq, courseKnown: true, heading: (est.headingDeg - 90) * Math.PI / 180, wake: true };
    }
    const known = Boolean(f.waypoints?.length);
    if (!known) return { rq, courseKnown: false, heading: -Math.PI / 2, wake: false };
    const wpGeo = f.waypoints[0];
    const geoDist = Math.hypot(wpGeo[0] - f.lat, (wpGeo[1] - f.lon) * Math.cos(f.lat * Math.PI / 180));
    const wp = geoToPixel(wpGeo[0], wpGeo[1], w, h);
    if (geoDist < 0.35 || Math.hypot(wp.x - baseX, wp.y - baseY) < 3) {
      return { rq, courseKnown: true, heading: -Math.PI / 2, wake: false };
    }
    return { rq, courseKnown: true, heading: Math.atan2(wp.y - baseY, wp.x - baseX), wake: true };
  }

  function computeFleetScreenNodes(fleets, w, h, posFn, opts = {}) {
    const nodes = fleets.map((f) => { const fp = posFn ? posFn(f) : f; const p = geoToPixel(fp.lat, fp.lon, w, h); return { fleet: f, baseX: p.x, baseY: p.y, x: p.x, y: p.y }; });
    const used = new Array(nodes.length).fill(false);
    for (let i = 0; i < nodes.length; i++) {
      if (used[i]) continue;
      const group = [nodes[i]];
      used[i] = true;
      for (let j = i + 1; j < nodes.length; j++) {
        if (used[j]) continue;
        const dx = nodes[j].baseX - nodes[i].baseX, dy = nodes[j].baseY - nodes[i].baseY;
        // 矩形棄却（1e-9 の余裕は hypot の丸め誤差より大きく、判定結果は不変）
        if (Math.abs(dx) < 26.000000001 && Math.abs(dy) < 26.000000001 && Math.hypot(dx, dy) < 26) { group.push(nodes[j]); used[j] = true; }
      }
      if (group.length === 1) { group[0].x += 12; group[0].y += 10; }
      else if (group.length <= 8) {
        // リング中心はグループ重心に統一（監査2026-12-26: 各艦隊の真位置中心だと
        // 真位置のずれがそのまま表示ずれになり、船体が完全一致し得た）
        const cx = group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = group.reduce((a, n) => a + n.baseY, 0) / group.length;
        const radius = Math.min(34, 17 + group.length * 2.5);
        group.forEach((nd, k) => { const a = -Math.PI * 0.25 + (k * Math.PI * 2) / group.length; nd.x = cx + Math.cos(a) * radius; nd.y = cy + Math.sin(a) * radius; });
      } else {
        // 二重円化（2026-12-24）: 9部隊以上は内円8（半径20px）＋外円残り（半径38px）。
        // 選択中・自軍を内円優先（安定ソートで同順位は入力順を保ち、占有登録・描画・
        // 当たり判定の3呼び出しで同一配置になる）。「他N部隊」集約はしない。
        const prio = (nd) => (opts.selType === 'fleet' && opts.selId === nd.fleet.id) ? 0
          : (opts.playerSide && nd.fleet.owner === opts.playerSide) ? 1 : 2;
        const cx = group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = group.reduce((a, n) => a + n.baseY, 0) / group.length;
        const ordered = group.slice().sort((a, b) => prio(a) - prio(b));
        const inner = ordered.slice(0, 8), rest = ordered.slice(8);
        inner.forEach((nd, k) => { const a = -Math.PI * 0.25 + (k * Math.PI * 2) / inner.length; nd.x = cx + Math.cos(a) * 20; nd.y = cy + Math.sin(a) * 20; });
        if (group.length < 24) {
          rest.forEach((nd, k) => { const a = -Math.PI * 0.25 + Math.PI / rest.length + (k * Math.PI * 2) / rest.length; nd.x = cx + Math.cos(a) * 38; nd.y = cy + Math.sin(a) * 38; });
        } else {
          // 三重円化（横画面残り2026-12-26）: 24部隊以上は外円間隔が内円（15.3px）より
          // 密になるため、残りを中円（半径38px）と外円（半径56px）へ二分する。
          // 30部隊で内8・中11・外11、間隔15.3／21.5／31.7px。内円8の優先枠は維持。
          const midCount = Math.ceil(rest.length / 2);
          const mid = rest.slice(0, midCount), outer = rest.slice(midCount);
          mid.forEach((nd, k) => { const a = -Math.PI * 0.25 + Math.PI / mid.length + (k * Math.PI * 2) / mid.length; nd.x = cx + Math.cos(a) * 38; nd.y = cy + Math.sin(a) * 38; });
          outer.forEach((nd, k) => { const a = -Math.PI * 0.25 + Math.PI / Math.max(1, outer.length) + (k * Math.PI * 2) / Math.max(1, outer.length); nd.x = cx + Math.cos(a) * 56; nd.y = cy + Math.sin(a) * 56; });
        }
      }
    }
    return nodes;
  }

  // ラベル配置の外周は画面端近くまで使い、上部ボタン・凡例・ズーム等の実在する重なりだけを
  // occupied へ登録して避ける（上端44pxを全幅で空けると画面端拠点のラベルが脱落する）。
  const LABEL_BOUNDS = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 56, cornerBottom: 126 };
  // 最終フォールバック走査オフセット（半径112px・4px刻み・近い順。日本本土7件追加で宮崎救済）は定数のため一度だけ構築
  const FB_OFFSETS = (() => {
    const arr = [];
    for (let dx = -112; dx <= 112; dx += 4) for (let dy = -112; dy <= 112; dy += 4) {
      const d2 = dx * dx + dy * dy;
      if (d2 <= 112 * 112) arr.push([d2, dx, dy]);
    }
    return arr.sort((a, b) => a[0] - b[0]);
  })();
  function registerMapOverlayOccupied(occupied, w, h, s, layers) {
    // レイヤーバー実幅は7ボタンで約269px（監視追加2026-12-29。旧6ボタン231px）（監査2026-12-24: 旧212px登録では両端約9px不足し
    // ラベルがボタン下へ入った）。非表示状態は「補給×」等3文字で1ボタン約6px太るため
    // 状態に応じて加算する（監査2026-12-25）。CSSの max-width（片側73px確保＋
    // セーフエリア、横画面残り2026-12-26）と揃える。
    const sa = window.SolomonMapHelpers.safeAreaInsets ? window.SolomonMapHelpers.safeAreaInsets() : { left: 0, right: 0, bottom: 0 };
    const offCount = (supplyLayerMode(layers) === 'off' ? 1 : 0)
      + (reconLayerMode(layers) === 'off' ? 1 : 0)
      + (layers?.weatherMode === 'off' ? 1 : 0);
    const layerW = Math.min(269 + offCount * 6, Math.max(0, w - 146 - 2 * Math.max(sa.left, sa.right)));
    // 実寸化（2026-12-24）: 情報／報告ボタンは top7px・高さ32px・実幅約62px、
    // レイヤーバーも top7px・高さ32px。旧登録（78x42）は広すぎて端ラベルを脱落させた。
    // セーフエリア分だけボタンが内側へ寄るため、占有もその分広げる（監査2026-12-24）。
    occupied.push(
      { x: 0, y: 0, w: 64 + sa.left, h: 39, ownerTag: 'mapOverlay' },
      { x: w - 64 - sa.right, y: 0, w: 64 + sa.right, h: 39, ownerTag: 'mapOverlay' },
      { x: (w - layerW) / 2, y: 0, w: layerW, h: 39, ownerTag: 'mapOverlay' },
      { x: 14, y: h - 68, w: 44, h: 44, ownerTag: 'mapOverlay' } // コンパス（左下）
    );
    // 地形凡例は2段の小型表示（コンパスの右へ置き、コンパスを塗り潰さない）
    if (lodAlpha(s, DETAIL_SCALE) > 0.01 && w >= 360) occupied.push({ x: 58, y: h - 40, w: 124, h: 34, ownerTag: 'mapOverlay' });
    // スケールバー・倍率表示（右下、ズームボタンの左）も後段描画でラベルを覆うため先行登録する
    occupied.push({ x: Math.max(0, w - 208 - sa.right), y: h - 44 - sa.bottom, w: 152 + sa.right, h: 42 + sa.bottom, ownerTag: 'mapOverlay' }); // ズームはセーフエリアで内側へ寄る
  }
  const tryPlaceLabel = (ctx, text, x, y, font, w, h, occupied, boxH = 12, padX = 2, topOff = 9, ownerTag = null, spacing = 0, preWidth = null) =>
    window.SolomonMapHelpers.tryPlaceLabel(ctx, text, x, y, font, w, h, occupied, boxH, padX, topOff, LABEL_BOUNDS, ownerTag, spacing, preWidth);
  // B案質感刷新第2段階: 戦略マップのラベルはピル型バッジをやめ、文字＋暗い縁取り（ハロー）を基本にする。
  // 配置矩形・当たり判定は従来と同一。旧ピルの枠色（選択・原料不足・交戦等）は文字下のアクセント線で残す。
  // 第5段階: opts.spacing（字間）と opts.accentWidth（下線の太さ）で地名階層を付ける。
  const drawHaloLabel = (ctx, text, x, y, font, textColor, accentColor, w, h, occupied, boxH = 13, hitTarget = null, ownerTag = null, opts = null) =>
    window.SolomonMapHelpers.drawHaloLabel(ctx, text, x, y, font, textColor, accentColor, w, h, occupied, boxH, LABEL_BOUNDS,
      hitTarget ? (rect) => lastHitRects.push({ rect, type: hitTarget.type, item: hitTarget.item, cluster: hitTarget.cluster || null, lat: hitTarget.lat, lon: hitTarget.lon }) : null, ownerTag, opts);
  const fillHaloText = (ctx, text, x, y, fillStyle, spacing = 0) => window.SolomonMapHelpers.fillHaloText(ctx, text, x, y, fillStyle, null, spacing);
  const spacedTextWidth = (ctx, text, font, spacing = 0) => window.SolomonMapHelpers.spacedWidth(ctx, text, font, spacing);

  function drawHexagon(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // マーカー輪郭: 暗い下縁の上に白い輪を重ねる（B案試作）。現在のパスへ2回ストロークする。
  function strokeMarker(ctx) {
    ctx.strokeStyle = 'rgba(4,11,18,0.9)'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(240,250,255,0.92)'; ctx.lineWidth = 1.15; ctx.stroke();
  }

  // B案質感刷新第5段階5a: 拠点マーカー内の白記号（形の意味は従来どおり
  // 円=港／四角=造船廠／六角=内陸）。クレーン=造船廠、錨=港、滑走路=飛行場主体の
  // 内陸（友好拠点のみ。敵の飛行場有無は漏らさず菱形にする）、菱形=その他内陸。
  function drawBaseGlyph(ctx, kind, x, y, r) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.96)'; ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = Math.max(0.9, r * 0.2); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const line = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py))); ctx.stroke(); };
    if (kind === 'dock') {
      line([[x - r * 0.55, y + r * 0.55], [x - r * 0.55, y - r * 0.6], [x + r * 0.6, y - r * 0.6]]);
      line([[x + r * 0.35, y - r * 0.6], [x + r * 0.35, y - r * 0.05]]);
      ctx.strokeRect(x + r * 0.18, y - r * 0.05, r * 0.34, r * 0.33);
      line([[x - r * 0.7, y + r * 0.62], [x + r * 0.7, y + r * 0.62]]);
    } else if (kind === 'port') {
      ctx.beginPath(); ctx.arc(x, y - r * 0.5, r * 0.22, 0, Math.PI * 2); ctx.stroke();
      line([[x, y - r * 0.3], [x, y + r * 0.62]]);
      line([[x - r * 0.5, y - r * 0.05], [x + r * 0.5, y - r * 0.05]]);
      ctx.beginPath(); ctx.arc(x, y - r * 0.15, r * 0.62, Math.PI * 0.11, Math.PI * 0.89); ctx.stroke();
    } else if (kind === 'river') {
      // 河川港: 錨＋波線（内陸拠点の菱形と区別する）
      ctx.beginPath(); ctx.arc(x, y - r * 0.55, r * 0.2, 0, Math.PI * 2); ctx.stroke();
      line([[x, y - r * 0.38], [x, y + r * 0.25]]);
      line([[x - r * 0.42, y - r * 0.12], [x + r * 0.42, y - r * 0.12]]);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.65, y + r * 0.5);
      ctx.quadraticCurveTo(x - r * 0.32, y + r * 0.28, x, y + r * 0.5);
      ctx.quadraticCurveTo(x + r * 0.32, y + r * 0.72, x + r * 0.65, y + r * 0.5);
      ctx.stroke();
    } else if (kind === 'air') {
      ctx.lineWidth = Math.max(1.6, r * 0.34);
      line([[x - r * 0.65, y + r * 0.5], [x + r * 0.65, y - r * 0.5]]);
      ctx.strokeStyle = 'rgba(10,30,50,0.95)'; ctx.lineWidth = Math.max(0.8, r * 0.16);
      [-0.4, -0.13, 0.13, 0.4].forEach((t) => {
        const px = x + t * 2 * r * 0.65, py = y - t * 2 * r * 0.5, d = r * 0.26;
        line([[px - d, py - d], [px + d, py + d]]);
      });
    } else {
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.6); ctx.lineTo(x + r * 0.5, y); ctx.lineTo(x, y + r * 0.6); ctx.lineTo(x - r * 0.5, y);
      ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, Math.max(0.9, r * 0.18), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // B案質感刷新第5段階5b: 山記号（主峰＋副峰。左斜面=明るい岩肌、右斜面=影、
  // 高所は雪帽）と樹木記号（幹＋樹冠2円）。等高線・ケバは使わない（試作で確定）。
  // 散布位置は地形リージョン相対の決定的配置で、地理座標に錨付くためパンで泳がない。
  function drawMountainGlyph(ctx, x, y, halfW, alpha, snow) {
    const hgt = halfW * 0.86;
    const peak = [x - halfW * 0.22, y - hgt], valley = [x + halfW * 0.28, y - hgt * 0.48];
    const peak2 = [x + halfW * 0.58, y - hgt * 0.76], left = [x - halfW, y], right = [x + halfW, y];
    const mid = [x + halfW * 0.05, y];
    const poly = (pts, fill) => {
      ctx.fillStyle = fill; ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath(); ctx.fill();
    };
    poly([left, peak, valley, mid], `rgba(196,164,112,${alpha.toFixed(3)})`);
    poly([mid, valley, peak2, right], `rgba(128,96,62,${alpha.toFixed(3)})`);
    poly([peak, valley, mid], `rgba(164,128,84,${alpha.toFixed(3)})`);
    ctx.strokeStyle = `rgba(52,38,24,${alpha.toFixed(3)})`; ctx.lineWidth = 1.05;
    ctx.beginPath();
    [left, peak, valley, peak2, right].forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke(); // 輪郭は稜線側だけ（底辺は描かない）
    if (snow) {
      const sw = halfW * 0.2, sh = hgt * 0.24;
      poly([[peak[0] - sw, peak[1] + sh], peak, [peak[0] + sw * 0.9, peak[1] + sh],
        [peak[0] + sw * 0.35, peak[1] + sh * 0.72], [peak[0] - sw * 0.25, peak[1] + sh * 0.82]],
        `rgba(238,242,240,${Math.min(1, alpha + 0.08).toFixed(3)})`);
    }
  }
  function drawTreeGlyph(ctx, x, y, r, alpha, temperate = false) {
    // temperate=温帯林（forest）。密林より青緑寄りにして凡例の「森林」と「密林」を描き分ける。
    // temperate==='savanna' はサバンナの傘樹（黄土寄りのオリーブ・平たい樹冠1枚で疎らに置く）
    const savanna = temperate === 'savanna';
    const canopy = savanna ? '96,116,44' : temperate ? '16,80,66' : '24,96,52';
    const canopyTop = savanna ? '124,140,54' : temperate ? '22,98,78' : '32,116,62';
    const rim = savanna ? '188,176,96' : temperate ? '64,160,140' : '74,176,104';
    ctx.strokeStyle = `rgba(196,154,96,${(0.9 * alpha).toFixed(3)})`; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.lineTo(x, y + r * 0.15); ctx.stroke();
    ctx.fillStyle = `rgba(${canopy},${(0.62 * alpha).toFixed(3)})`;
    ctx.strokeStyle = `rgba(${rim},${(0.88 * alpha).toFixed(3)})`;
    if (savanna) { // 傘樹: 横に広く平たい樹冠だけ（上段の丸は描かない）
      ctx.beginPath(); ctx.ellipse(x, y - r * 0.55, r * 1.3, r * 0.42, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      return;
    }
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.4, r, r * 0.75, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = `rgba(${canopyTop},${(0.58 * alpha).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.9, r * 0.55, r * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // B案質感刷新第5段階5a: 艦隊の船体シルエット（真上から、艦首=進行方向）。
  // 描き分け（空母=飛行甲板、戦艦=砲塔、潜水艦=細身、船団=貨物船）は接触精度の
  // 範囲内でのみ行い、精度不足は汎用船体の固定形・固定向きにする（呼び出し側で判定）。
  function drawFleetHull(ctx, x, y, halfLen, angle, col, kind) {
    const P = (u, v) => [x + (u * Math.cos(angle) - v * Math.sin(angle)) * halfLen,
      y + (u * Math.sin(angle) + v * Math.cos(angle)) * halfLen];
    const pts = kind === 'sub'
      ? [P(1, 0), P(0.55, 0.16), P(-0.8, 0.16), P(-1, 0), P(-0.8, -0.16), P(0.55, -0.16)]
      : kind === 'convoy'
        ? [P(0.9, 0.28), P(0.9, -0.28), P(-0.9, -0.28), P(-0.9, 0.28)]
        : [P(1.15, 0), P(0.45, 0.3), P(-0.75, 0.34), P(-1, 0.18), P(-1, -0.18), P(-0.75, -0.34), P(0.45, -0.3)];
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // 落ち影で海面から浮かせる（拠点マーカーと揃える）
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px + 1.5, py + 2.5) : ctx.lineTo(px + 1.5, py + 2.5)));
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath(); ctx.fill(); strokeMarker(ctx);
    const line = (a, b, style, width) => {
      ctx.strokeStyle = style; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(...P(...a)); ctx.lineTo(...P(...b)); ctx.stroke();
    };
    if (kind === 'cv') {
      line([0.95, 0], [-0.9, 0], 'rgba(255,255,255,0.95)', 2.4);
      [-0.6, -0.2, 0.2, 0.6].forEach((u) => line([u, -0.2], [u, 0.2], 'rgba(10,30,50,0.9)', 1.1));
    } else if (kind === 'bb') {
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      [0.62, 0.38, -0.55].forEach((u) => {
        const [px, py] = P(u, 0);
        ctx.beginPath(); ctx.arc(px, py, Math.max(1.6, halfLen * 0.16), 0, Math.PI * 2); ctx.fill();
      });
    } else if (kind === 'sub') {
      const [px, py] = P(0.25, 0), d = Math.max(1.8, halfLen * 0.18);
      ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.fillRect(px - d / 2, py - d / 2, d, d);
    } else if (kind === 'convoy') {
      [-0.45, 0, 0.45].forEach((u) => line([u, -0.26], [u, 0.26], 'rgba(255,255,255,0.85)', 1.4));
    } else {
      line([0.8, 0], [-0.8, 0], 'rgba(255,255,255,0.85)', 1.4);
    }
    ctx.restore();
  }

  function drawBadgeDot(ctx, cx, cy, r, fill, text = '', textColor = '#ffffff') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#040b12';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (text) {
      ctx.fillStyle = textColor;
      ctx.font = 'bold 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(text, cx, cy + 2.6);
      ctx.textAlign = 'left';
    }
  }

  function drawCompassRose(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(110, 175, 225, 0.24)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i;
      const inner = i % 4 === 0 ? r * 0.55 : i % 2 === 0 ? r * 0.75 : r * 0.86;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.12);
    ctx.lineTo(3.2, -r * 0.35);
    ctx.lineTo(0, -r * 0.45);
    ctx.lineTo(-3.2, -r * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(155, 214, 255, 0.58)';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -r * 1.22);
    ctx.restore();
  }

  // 拠点ラベル優先度: 選択中・主要拠点・自軍・交戦中・規模の大きい拠点を先に描いて場所を確保する
  function baseLabelPriority(b, playerSide, selId, dockedBaseId, turn) {
    let p = (4 - Math.min(3, b.tier || 2)) * 30;
    if (b.id === selId || b.id === dockedBaseId) p += 200;
    if (b.owner === playerSide) p += 18;
    if (gbVisible(b, playerSide, turn)) p += 60;
    // 非友好拠点は正確な施設Lv・人口を優先度へ入れない（どの名前が残るかで規模が漏れる。監査2026-12-21）
    const friendly = b.owner === playerSide || Boolean(global.SolomonLogistics?.isAlliedFaction?.(b.owner, playerSide));
    if (friendly) {
      p += Math.min(14, (b.portLv || 0) * 1.6 + (b.airbaseLv || 0) * 1.4);
      p += Math.min(10, Math.log10(Math.max(1, b.population || 0)) * 1.6);
    }
    if (global.SolomonLogistics?.isDockyardKnownTo?.(b, playerSide)) p += 6; // 未判明の敵工廠は優先度でも漏らさない
    // LOD段階ごとの再配分（第3段階）: 地域ではtier2、詳細ではtier3のラベル確保を少し優先する
    const stage = lodStage(view.scale);
    if (stage >= 3 && (b.tier || 2) === 2) p += 8;
    if (stage >= 4 && (b.tier || 2) >= 3) p += 12;
    return p;
  }

  // 原料不足バッジ判定のキャッシュ: パン中の再描画ごとに全友好拠点の産業シミュレーションを
  // 回さない。ターン＋判定入力（在庫・施設・損傷・負担・技術倍率等）の署名が変われば再計算する。
  const shortageCache = new WeakMap();
  const shortageCacheStats = { hits: 0, misses: 0 };
  const SHORTAGE_STOCK_KEYS = ['crudeOil', 'heavyOil', 'diesel', 'avgas', 'ironOre', 'scrapIron', 'iron', 'bauxite', 'aluminum', 'cement', 'coal', 'ammo', 'food', 'water', 'machineTools'];
  function shortageStatesOf(b, logi, factions, turn) {
    // ターン処理が焼き付けた industryStatus はその後の貿易・占領・工事完了・同ターン内操作で
    // 古くなるため、署名キャッシュ側へ一本化する（詳細パネルの鮮度と一致させる）。
    if (!logi?.simulateBaseIndustry) return [];
    const techMul = global.SolomonTechTree?.industryProdMulOf?.(factions, b.owner);
    const sig = JSON.stringify([turn, b.owner, b.groundBattle?.active ? 1 : 0, b.allyBurdenFactor || 1,
      b.industry || {}, b.industryDamage || {}, b.prodPerTurn || {}, b.innateCementProd ?? null,
      b.maxStock || {}, b.portLv || 0, b.airbaseLv || 0, b.population || 0, b.tier || 2, b.isDockyard ? 1 : 0,
      Number.isFinite(techMul) ? techMul : 1, SHORTAGE_STOCK_KEYS.map((k) => b[k] || 0)]);
    const cached = shortageCache.get(b);
    if (cached && cached.sig === sig) { shortageCacheStats.hits++; return cached.states; }
    shortageCacheStats.misses++;
    const states = Object.values(logi.simulateBaseIndustry(b, factions).industryStatus || {})
      .filter((st) => st?.shortageKey);
    shortageCache.set(b, { sig, states });
    return states;
  }

  // 拠点マーカーの画面配置: 広域ではクラスタ化、通常倍率では近接マーカー（京浜・横須賀等）を
  // 引き出し線つきで散らして重なりを解消する。描画と当たり判定で共用する。
  function computeBaseScreenNodes(bases, w, h, opts = {}) {
    const s = view.scale;
    // 同一呼び出し内では画面位置・優先度は不変なので、統合パスでの再計算を避ける
    // （geoToPixel / baseLabelPriority は同じ入力へ同じ値を返す）
    const posByBase = new Map(), prioByBase = new Map();
    const items = (bases || []).map((b) => {
      const pos = geoToPixel(b.lat, b.lon, w, h);
      const basePrio = baseLabelPriority(b, opts.playerSide, opts.selId, opts.dockedBaseId, opts.curTurn);
      if (s < 3.2) { posByBase.set(b, pos); prioByBase.set(b, basePrio); } // 統合パス（広域）でのみ使う
      return { base: b, baseX: pos.x, baseY: pos.y, x: pos.x, y: pos.y, cluster: null,
        priority: basePrio
          // 画面端の拠点は候補が画面外へ出やすいため、ラベル配置の優先度を少し上げる
          + ((pos.x < 56 || pos.x > w - 56 || pos.y < 64 || pos.y > h - 64) ? 14 : 0) };
    }).filter((n) => n.baseX > -40 && n.baseX < w + 40 && n.baseY > -40 && n.baseY < h + 40);
    items.sort((a, b) => b.priority - a.priority);
    const used = new Array(items.length).fill(false), nodes = [];
    const groupRadius = s < 3.2 ? 44 : 21;
    // 鎖状連結の肥大化防止: 最大構成員数と種拠点からの半径に上限を置く。
    // 広域では上限12だと上限到達クラスタが隣同士に並びラベルが脱落するため、
    // 構成員上限を上げたうえで近いクラスタ同士を後段で統合する（下の統合パス）。
    const maxGroupMembers = s < 3.2 ? 18 : 12;
    const maxSeedDist = s < 3.2 ? 76 : 34;
    for (let i = 0; i < items.length; i++) {
      if (used[i]) continue;
      const group = [items[i]]; used[i] = true;
      for (let qi = 0; qi < group.length && group.length < maxGroupMembers; qi++) {
        for (let j = 0; j < items.length && group.length < maxGroupMembers; j++) {
          if (used[j]) continue;
          const dx = items[j].baseX - group[qi].baseX, dy = items[j].baseY - group[qi].baseY;
          const sx = items[j].baseX - items[i].baseX, sy = items[j].baseY - items[i].baseY;
          // 矩形棄却（1e-9 の余裕は hypot の丸め誤差より大きく、判定結果は不変）
          if (Math.abs(dx) < groupRadius + 1e-9 && Math.abs(dy) < groupRadius + 1e-9
            && Math.abs(sx) <= maxSeedDist + 1e-9 && Math.abs(sy) <= maxSeedDist + 1e-9
            && Math.hypot(dx, dy) < groupRadius
            && Math.hypot(sx, sy) <= maxSeedDist) {
            group.push(items[j]); used[j] = true;
          }
        }
      }
      group.sort((a, b) => b.priority - a.priority); // 代表は優先度順の先頭に戻す
      if (s < 3.2 && group.length > 1) {
        // 代表は長い正式名が消えないよう加点で選び直す。ただし構成内にtier1がある場合は
        // tier3の長い名前が主要拠点を押しのけないよう加点しない（監査で副作用を確認）。
        const hasTier1 = group.some((n) => (n.base.tier || 2) === 1);
        const repBonus = (n) => (hasTier1 && (n.base.tier || 2) > 1 ? 0 : Math.min(80, (n.base.short || '').length * 9));
        group.sort((a, b) => (b.priority + repBonus(b)) - (a.priority + repBonus(a)));
        // 選択中・停泊先を含むクラスタはその拠点の真位置を中心にし、当たり判定と表示を一致させる
        const selNode = group.find((n) => n.base.id === opts.selId || n.base.id === opts.dockedBaseId);
        const cx = selNode ? selNode.baseX : group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = selNode ? selNode.baseY : group.reduce((a, n) => a + n.baseY, 0) / group.length;
        nodes.push({ ...group[0], x: cx, y: cy, cluster: group.map((n) => n.base) });
      } else if (group.length > 1) {
        const cx = group.reduce((a, n) => a + n.baseX, 0) / group.length;
        const cy = group.reduce((a, n) => a + n.baseY, 0) / group.length;
        const scatterR = Math.min(30, 11 + group.length * 2.2); // 個数が多いほど円を広げてマーカー重なりを防ぐ
        // 真位置の方位順に並べて等間隔配置し、地理関係（神戸は大阪の西・京都は北東等）を逆転させない
        const byAzimuth = [...group].sort((a, b) => Math.atan2(a.baseY - cy, a.baseX - cx) - Math.atan2(b.baseY - cy, b.baseX - cx));
        const startAngle = Math.atan2(byAzimuth[0].baseY - cy, byAzimuth[0].baseX - cx);
        byAzimuth.forEach((n, k) => {
          const a = startAngle + (k * Math.PI * 2) / group.length;
          n.x = cx + Math.cos(a) * scatterR; n.y = cy + Math.sin(a) * scatterR * 0.86; n.labelAngle = a;
        });
        group.forEach((n) => nodes.push(n));
      } else nodes.push(group[0]);
    }
    if (s < 3.2) {
      // 近いクラスタ・単独拠点の統合: 中心間64px未満で、統合後の構成員が28件以内、
      // かつ全構成員が新中心から100px以内に収まる場合だけまとめる（地理的に離れた
      // クラスタを無理に1つへ寄せてタップ拡大時に構成員が画面外へ消える事態を防ぐ）。
      let merged = true;
      while (merged) {
        merged = false;
        outer: for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            const aMembers = a.cluster || [a.base], bMembers = b.cluster || [b.base];
            if (aMembers.length + bMembers.length > 28) continue;
            // 矩形棄却（1e-9 の余裕は hypot の丸め誤差より大きく、判定結果は不変）
            if (Math.abs(a.x - b.x) >= 64.000000001 || Math.abs(a.y - b.y) >= 64.000000001) continue;
            if (Math.hypot(a.x - b.x, a.y - b.y) >= 64) continue;
            const members = [...aMembers, ...bMembers];
            const selMember = members.find((m) => m.id === opts.selId || m.id === opts.dockedBaseId);
            const cx = selMember ? posByBase.get(selMember).x
              : members.reduce((sum, m) => sum + posByBase.get(m).x, 0) / members.length;
            const cy = selMember ? posByBase.get(selMember).y
              : members.reduce((sum, m) => sum + posByBase.get(m).y, 0) / members.length;
            if (members.some((m) => { const q = posByBase.get(m);
              return Math.abs(q.x - cx) > 100.000000001 || Math.abs(q.y - cy) > 100.000000001
                || Math.hypot(q.x - cx, q.y - cy) > 100; })) continue;
            const rep = a.priority >= b.priority ? a : b;
            // 長い正式名の拠点（エスピリトゥサント等）が統合で代表名から消えないよう、
            // 代表は優先度に長い名前の加点をして選び直す
            const hasTier1 = members.some((x) => (x.tier || 2) === 1);
            const repBase = members.reduce((best, m) => {
              const score = (prioByBase.get(m) ?? baseLabelPriority(m, opts.playerSide, opts.selId, opts.dockedBaseId, opts.curTurn))
                + (hasTier1 && (m.tier || 2) > 1 ? 0 : Math.min(80, (m.short || '').length * 9));
              return !best || score > best.score ? { base: m, score } : best;
            }, null).base;
            nodes.splice(j, 1);
            const repPos = posByBase.get(repBase);
            nodes[i] = { ...rep, base: repBase, baseX: repPos.x, baseY: repPos.y,
              priority: prioByBase.get(repBase) ?? baseLabelPriority(repBase, opts.playerSide, opts.selId, opts.dockedBaseId, opts.curTurn),
              x: cx, y: cy, cluster: members };
            merged = true;
            break outer;
          }
        }
      }
    }
    return nodes.sort((a, b) => b.priority - a.priority);
  }

  // クラスタ中心（緯度経度）: 経度は円平均にする。単純平均だと日付変更線をまたぐ
  // クラスタ（スバ・ダッチハーバー等）のタップ拡大先が地球の反対側へ飛ぶ。
  function clusterCenterGeo(cluster) {
    const lat = cluster.reduce((a, b) => a + b.lat, 0) / cluster.length;
    let sx = 0, sy = 0;
    cluster.forEach((b) => { const r = b.lon * Math.PI / 180; sx += Math.cos(r); sy += Math.sin(r); });
    const lon = Math.hypot(sx, sy) < 1e-9 ? cluster[0].lon : Math.atan2(sy, sx) * 180 / Math.PI;
    return { lat, lon };
  }

  // 地形はラベル接頭辞でなくマーカー左下の小さな色点で示し、拠点名を最優先で読めるようにする
  const TERRAIN_DOT = { mountain: '#c9a86a', jungle: '#2fae5f', river: '#38a8e4', urban: '#c4b5d9', island: '#e7d08a', plain: '#a8b878' };
  const BRANCH_GLYPH = { infantry: '歩', artillery: '砲', armor: '機', engineer: '工', recon: '偵', signals: '通', medical: '衛', security: '治', logistics: '輜', coastalArtillery: '沿', antiAir: '空', heavyMachinery: '重', landingCraft: '艇' };

  const INLAND_ZONE_IDS = new Set(['zone_manchuria', 'zone_china_inland']);
  const GEO_LABELS_SORTED = [...GEO_LABELS].sort((a, b) => ({ strait: 0, detail: 1, region: 2, medium: 3, wide: 4 }[a.level] - { strait: 0, detail: 1, region: 2, medium: 3, wide: 4 }[b.level]));
  // 第5段階5a: 地理ラベルの色分け（海上=淡青、陸上=淡い砂色）用の陸海判定。
  // ラベル座標は固定なので初回だけ判定してキャッシュする（毎フレーム全件判定しない）。
  const geoLabelLandCache = new WeakMap(); // ラベルオブジェクト→{coast, onLand}
  const GEO_LABEL_LAND_EXCEPTIONS = { '本州': true, 'ニュージーランド': true, '間宮海峡': false }; // 中心点判定が実地形と食い違うもの（監査2026-12-21）
  function geoLabelOnLand(gl) {
    if (gl.label in GEO_LABEL_LAND_EXCEPTIONS) return GEO_LABEL_LAND_EXCEPTIONS[gl.label];
    const coast = global.SolomonCoastline || null;
    const cached = geoLabelLandCache.get(gl);
    if (cached && cached.coast === coast) return cached.onLand;
    if (typeof global.SolomonSeaRoute?.isLand !== 'function') return gl.level === 'region'; // 未ロード時の暫定値はキャッシュしない
    const onLand = global.SolomonSeaRoute.isLand(gl.lat, gl.lon);
    geoLabelLandCache.set(gl, { coast, onLand });
    return onLand;
  }
  // 戦況アニメーション位置（描画と当たり判定で共用し、タップずれを構造的に防ぐ）
  function makeAnimPos(anim, posTransform = null) {
    const animT = anim ? Math.max(0, Math.min(1, (Date.now() - anim.t0) / (anim.duration || 900))) : 1;
    const animEase = 1 - Math.pow(1 - animT, 3);
    const pos = (f) => {
      const from = anim?.from?.[f.id];
      let base;
      if (!from || animT >= 1) base = { lat: f.lat, lon: f.lon };
      else {
        let dLon = f.lon - from[1]; if (dLon > 180) dLon -= 360; if (dLon < -180) dLon += 360;
        base = { lat: from[0] + (f.lat - from[0]) * animEase, lon: from[1] + dLon * animEase };
      }
      // 敵艦隊は推定表示位置へ寄せる（アニメーション開始点の真座標も
      // 同じ誤差でずらす。真値漏れ是正第1段階2027-01-01）
      return posTransform ? posTransform(f, base.lat, base.lon) : base;
    };
    return { animT, animPos: pos };
  }
  function visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier, playerSide, curTurn) {
    // tier3は作戦段階への移行で薄れて消え、詳細表示で薄く現れるため、フェード帯では含める
    const t3 = tier3Alpha(view.scale);
    return (bases || []).filter((b) => (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id || gbVisible(b, playerSide, curTurn)
      || (b.tier || 2) <= maxVisibleTier || ((b.tier || 2) >= 3 && t3 > 0.01));
  }

  // drawStrategicMap のレイヤー分割: 各層は env（共有状態）を受け取り、登録順（occupied/deferredLabels）と
  // 描画順序は従来のセクション順を厳守する。描画コール列ハッシュのゴールデンで不変を確認する。
  // B案質感刷新第3段階: 線の質（角丸め・並行線の横ずれ・補給フロー）
  // 角丸めは二次ベジェ。丸め量は隣接区間の28%まで、海路20px・陸路10pxを上限とする。
  // 海路は丸めた曲線が陸地へ入る角では丸め量を半分ずつ縮小し、陸地回避を担保する
  // （判定は海路探索と同じ SolomonSeaRoute.isLand。横ずれ無しの海路は倍率帯ごとに
  // 縮小率をキャッシュし、パン毎フレームの陸地判定を避ける）。
  const smoothFactorCache = new WeakMap(); // geoPts配列 -> Map(倍率帯|上限|画面寸法|条件 -> 頂点毎の縮小率)
  const fleetRoutePtsCache = new WeakMap(); // 艦隊 -> {sig, geoPts}（進路平滑化キャッシュ用）
  function buildSmoothPathCommands(px, maxRound = 20, geoPts = null, w = 0, h = 0, cacheable = false) {
    if (!px || px.length < 2) return [];
    if (px.length === 2) return [['m', px[0].x, px[0].y], ['l', px[1].x, px[1].y]];
    let factors = null, factorKey = null;
    if (geoPts && cacheable) {
      // cacheable が文字列なら横ずれ量・符号などの形状条件を鍵へ含める（監査2026-12-21:
      // 横ずれ有りの海路が毎フレーム陸地判定していたため、条件付きでキャッシュ対象にした）
      factorKey = `${Math.round(Math.log(Math.max(1, view.scale)) * 8)}|${maxRound}|${w}x${h}|${typeof cacheable === 'string' ? cacheable : ''}`;
      let byKey = smoothFactorCache.get(geoPts);
      if (!byKey) { byKey = new Map(); smoothFactorCache.set(geoPts, byKey); }
      factors = byKey.get(factorKey);
      if (!factors) { factors = new Array(px.length).fill(null); byKey.set(factorKey, factors); }
    }
    const cmds = [['m', px[0].x, px[0].y]];
    for (let i = 1; i < px.length - 1; i++) {
      const prev = px[i - 1], cur = px[i], next = px[i + 1];
      const lenPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      const lenNext = Math.hypot(next.x - cur.x, next.y - cur.y);
      if (lenPrev < 0.01 || lenNext < 0.01) { cmds.push(['l', cur.x, cur.y]); continue; }
      let trimPrev = Math.min(lenPrev * 0.28, maxRound);
      let trimNext = Math.min(lenNext * 0.28, maxRound);
      const cornerAt = (f) => {
        const a = { x: cur.x - (cur.x - prev.x) / lenPrev * trimPrev * f, y: cur.y - (cur.y - prev.y) / lenPrev * trimPrev * f };
        const b = { x: cur.x + (next.x - cur.x) / lenNext * trimNext * f, y: cur.y + (next.y - cur.y) / lenNext * trimNext * f };
        return [a, b];
      };
      if (geoPts && typeof global.SolomonSeaRoute?.isLand === 'function') {
        let f = factors ? factors[i] : null;
        if (f === null || f === undefined) {
          f = 1;
          for (let k = 0; k < 7; k++) {
            const [a, b] = cornerAt(f);
            let onLand = false;
            for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) { // 監査2026-12-21: 5点では細い半島・島を跨ぐ角を見逃した
              const mt = 1 - t;
              const qx = mt * mt * a.x + 2 * mt * t * cur.x + t * t * b.x;
              const qy = mt * mt * a.y + 2 * mt * t * cur.y + t * t * b.y;
              const g = pixelToGeo(qx, qy, w, h);
              if (global.SolomonSeaRoute.isLand(g.lat, g.lon)) { onLand = true; break; }
            }
            if (!onLand) break;
            f *= 0.5;
          }
          if (f < 0.02) f = 0; // 縮小しても陸地へ入る角は丸めず、元のウェイポイントを通す
          if (factors) factors[i] = f;
        }
        trimPrev *= f; trimNext *= f;
      }
      if (trimPrev < 0.05 && trimNext < 0.05) { cmds.push(['l', cur.x, cur.y]); continue; }
      const [a, b] = cornerAt(1);
      cmds.push(['l', a.x, a.y], ['q', cur.x, cur.y, b.x, b.y]);
    }
    cmds.push(['l', px[px.length - 1].x, px[px.length - 1].y]);
    return cmds;
  }
  function traceSmoothCommands(ctx, cmds) {
    ctx.beginPath();
    cmds.forEach((c) => {
      if (c[0] === 'm') ctx.moveTo(c[1], c[2]);
      else if (c[0] === 'l') ctx.lineTo(c[1], c[2]);
      else ctx.quadraticCurveTo(c[1], c[2], c[3], c[4]);
    });
  }
  // 並行線の横ずれ: 補給線を進行方向の左側へ約4pxずらし、端点付近はテーパーで拠点へ戻す。
  // ずらす側は呼び出し側が正規方向（拠点ID順）で固定するため、往復でも同じ線に重なる。
  const offsetDistCache = new WeakMap(); // geoPts配列 -> Map(倍率帯|符号|量|海陸 -> 頂点毎の横ずれ量)
  function offsetPolylinePoints(px, offsetPx, sign = 1, geoPts = null, w = 0, h = 0, sea = false) {
    if (!px || px.length < 2 || !offsetPx) return px;
    const leftNormal = (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      return { x: dy / len * sign, y: -dx / len * sign }; // 画面座標で進行方向の左
    };
    const isLandFn = (geoPts && typeof global.SolomonSeaRoute?.isLand === 'function')
      ? (q) => { const g = pixelToGeo(q.x, q.y, w, h); return global.SolomonSeaRoute.isLand(g.lat, g.lon); } : null;
    // 横ずれで新たに悪化する点か: 海路は陸地へ、陸路は海へ入る場合だけを欠陥とし、
    // 元の線が既に陸上/海上にある区間（港の陸上分・渡船等）は対象にしない
    const worsens = (q, orig) => {
      if (!isLandFn) return false;
      return sea ? (isLandFn(q) && !isLandFn(orig)) : (!isLandFn(q) && isLandFn(orig));
    };
    if (px.length === 2) {
      const n = leftNormal(px[0], px[1]);
      const len = Math.hypot(px[1].x - px[0].x, px[1].y - px[0].y);
      // 短い線で横ずれが線長に対して過大にならないよう縮小し、横ずれ先が
      // 陸地（海路）/海（陸路）へ入るなら半分ずつ縮小する（監査2026-12-21）
      let dist = offsetPx * Math.min(1, len / 60);
      const at = (t, d) => ({ x: px[0].x + (px[1].x - px[0].x) * t + n.x * d,
        y: px[0].y + (px[1].y - px[0].y) * t + n.y * d });
      if (isLandFn) {
        for (let k = 0; k < 6 && dist > 0.2; k++) {
          const bad = [0.09, 0.18, 0.35, 0.5, 0.65, 0.82, 0.91].some((t) => {
            // 端点へ戻る斜め区間も含め、実際の描画位置で判定する
            const d = t < 0.18 ? dist * t / 0.18 : t > 0.82 ? dist * (1 - t) / 0.18 : dist;
            return worsens(at(t, d), at(t, 0));
          });
          if (!bad) break;
          dist *= 0.5;
        }
        if (dist <= 0.2) dist = 0;
      }
      return [px[0], at(0.18, dist), at(0.82, dist), px[1]];
    }
    const cum = [0];
    for (let i = 1; i < px.length; i++) cum.push(cum[i - 1] + Math.hypot(px[i].x - px[i - 1].x, px[i].y - px[i - 1].y));
    const total = cum[cum.length - 1] || 1;
    const normals = px.map((q, i) => {
      if (i === 0 || i === px.length - 1) return { x: 0, y: 0 };
      const n1 = leftNormal(px[i - 1], q), n2 = leftNormal(q, px[i + 1]);
      let nx = n1.x + n2.x, ny = n1.y + n2.y;
      const nl = Math.hypot(nx, ny);
      if (nl < 0.01) { nx = n1.x; ny = n1.y; } else { nx /= nl; ny /= nl; }
      return { x: nx, y: ny, miter: Math.min(1.8, 1 / Math.max(0.55, nx * n1.x + ny * n1.y)) };
    });
    let dists = px.map((q, i) => {
      if (i === 0 || i === px.length - 1) return 0; // 端点（拠点）は動かさない
      const taperT = Math.min(1, cum[i] / 36, (total - cum[i]) / 36);
      const taper = taperT * taperT * (3 - 2 * taperT);
      return offsetPx * normals[i].miter * taper;
    });
    if (isLandFn) {
      // 陸海回避で決まる横ずれ量は倍率帯・符号・量・海陸ごとにキャッシュし、
      // パン毎フレームの陸地判定を避ける（監査2026-12-21。形状はパンで変わらない）
      const key = `${Math.round(Math.log(Math.max(1, view.scale)) * 8)}|${sign}|${offsetPx}|${sea ? 'sea' : 'land'}|${w}x${h}`;
      let byKey = offsetDistCache.get(geoPts);
      if (!byKey) { byKey = new Map(); offsetDistCache.set(geoPts, byKey); }
      const cached = byKey.get(key);
      if (cached && cached.length === px.length) dists = cached.slice();
      else {
        // 頂点だけでなく区間全体をサンプリングする（監査2026-12-21: 頂点だけの判定では
        // 区間の中ほどが陸地/海へ入り、海路リンク中102件が新たに陸地を横切っていた）
        const posAt = (i, d) => ({ x: px[i].x + normals[i].x * d, y: px[i].y + normals[i].y * d });
        for (let iter = 0; iter < 6; iter++) {
          let anyBad = false;
          for (let i = 0; i < px.length - 1; i++) {
            if (dists[i] <= 0.2 && dists[i + 1] <= 0.2) continue;
            const a = posAt(i, dists[i]), b = posAt(i + 1, dists[i + 1]);
            const segLen = Math.hypot(b.x - a.x, b.y - a.y);
            const steps = Math.max(2, Math.min(400, Math.ceil(segLen / 2)));
            let bad = false;
            for (let k = 0; k <= steps && !bad; k++) {
              const t = k / steps;
              const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
              const orig = { x: px[i].x + (px[i + 1].x - px[i].x) * t, y: px[i].y + (px[i + 1].y - px[i].y) * t };
              if (worsens(q, orig)) bad = true;
            }
            if (bad) { dists[i] *= 0.5; dists[i + 1] *= 0.5; anyBad = true; }
          }
          if (!anyBad) break;
        }
        dists = dists.map((d) => (d <= 0.2 ? 0 : d));
        byKey.set(key, dists.slice());
      }
    }
    return px.map((q, i) => (i === 0 || i === px.length - 1)
      ? q : { x: q.x + normals[i].x * dists[i], y: q.y + normals[i].y * dists[i] });
  }
  // 補給フロー: 線に沿う点列＋進行方向の小矢印。通常表示では静止し、
  // ターン進行アニメーション中だけ点が流れる（常時アニメーションの負荷と騒がしさを避ける）。
  function drawFlowDots(ctx, cmds, color, phase = 0, arrows = true) {
    const flat = [];
    let cur = null;
    cmds.forEach((c) => {
      if (c[0] === 'm' || c[0] === 'l') { cur = { x: c[1], y: c[2] }; flat.push(cur); }
      else {
        const from = cur;
        for (let k = 1; k <= 6; k++) {
          const t = k / 6, mt = 1 - t;
          flat.push({ x: mt * mt * from.x + 2 * mt * t * c[1] + t * t * c[3],
            y: mt * mt * from.y + 2 * mt * t * c[2] + t * t * c[4] });
        }
        cur = flat[flat.length - 1];
      }
    });
    if (flat.length < 2) return 0;
    const spacing = 28;
    let acc = 0, nextAt = 14 + phase, drawn = 0;
    const dots = [], heads = [];
    for (let i = 1; i < flat.length && drawn < 220; i++) {
      const a = flat[i - 1], b = flat[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      while (acc + seg >= nextAt && drawn < 220) {
        const t = seg ? (nextAt - acc) / seg : 0;
        const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
        dots.push(q);
        if (arrows && drawn % 4 === 3) heads.push(q);
        drawn++; nextAt += spacing;
      }
      acc += seg;
    }
    if (!dots.length) return 0;
    ctx.save();
    ctx.beginPath();
    dots.forEach((q) => { ctx.moveTo(q.x + 1.7, q.y); ctx.arc(q.x, q.y, 1.7, 0, Math.PI * 2); });
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
    ctx.strokeStyle = 'rgba(4,16,28,0.65)'; ctx.lineWidth = 0.7; ctx.stroke();
    if (heads.length) {
      ctx.beginPath();
      heads.forEach((q) => {
        ctx.moveTo(q.x + Math.cos(q.ang) * 6.5, q.y + Math.sin(q.ang) * 6.5);
        ctx.lineTo(q.x + Math.cos(q.ang + 2.65) * 5, q.y + Math.sin(q.ang + 2.65) * 5);
        ctx.lineTo(q.x + Math.cos(q.ang - 2.65) * 5, q.y + Math.sin(q.ang - 2.65) * 5);
        ctx.closePath();
      });
      ctx.fillStyle = color; ctx.fill();
    }
    ctx.restore();
    return drawn;
  }

  function makeLinkHelpers(env) {
    const { ctx, w, h, railways, baseMap } = env;
    const flowPhase = (env.anim && env.animT < 1) ? (Date.now() / 30) % 28 : 0;
    // 折れ線描画（海路ウェイポイント・鉄道via列用）。角丸め＋任意で横ずれ・補給フロー。
    // opts: { sea, maxRound, offsetPx, offsetSign, flow, flowArrows }
    const drawGeoPolyline = (pts, strokeStyle, lineWidth, dash, opts = {}) => {
      if (!pts || pts.length < 2) return false;
      let px = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      // bboxは単一走査（配列2本とスプレッドを削減。全体点検2026-12-29 軽量化）
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const q of px) {
        if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x;
        if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
      }
      if (isBoxOffscreen({ x: minX, y: minY }, { x: maxX, y: maxY }, w, h, 28)) return false;
      // 低倍率では4px横ずれ・20px丸めが地理的には100km超のずれになるため、
      // 倍率に応じて量を絞る（監査2026-12-21: 全海路照合で陸地横切の悪化を確認）
      const effOffset = opts.offsetPx ? Math.min(opts.offsetPx, view.scale) : 0;
      if (effOffset) px = offsetPolylinePoints(px, effOffset, opts.offsetSign || 1, pts, w, h, Boolean(opts.sea));
      const effRound = opts.maxRound ?? (opts.sea ? Math.min(20, 4 * view.scale) : Math.min(10, 2.5 * view.scale));
      const cmds = buildSmoothPathCommands(px, effRound,
        opts.sea ? pts : null, w, h, effOffset ? `off${effOffset.toFixed(2)}/${opts.offsetSign || 1}` : true);
      ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
      traceSmoothCommands(ctx, cmds); ctx.stroke();
      if (opts.flow) drawFlowDots(ctx, cmds, strokeStyle, flowPhase, opts.flowArrows !== false);
      return true;
    };
    // 海路リンク: buildSeaWaypoints結果をペア単位でキャッシュ。ウェイポイントは
    // 焼き込み表（軽量化2026-12-29）で即引けるが、平滑化・陸地判定を含む描画自体の
    // 安全弁として1フレーム10ms予算の漸進処理は残し、残りは再描画を予約する
    // （低速機では初回フレームで一部が次フレーム送りになり得る。監査2026-12-29）。
    // 貿易・船団など少数で重要なリンクは immediate で即時生成する。
    let seaGenStart = null;
    const seaLinkPts = (b1, b2, immediate) => {
      if (!b1 || !b2 || !b1.id || !b2.id) return null;
      const key = [b1.id, b2.id].sort().join('::');
      const hit = seaLinkCache.get(key);
      if (hit) return hit.from === b1.id ? hit.pts : hit.rev;
      if (!immediate) {
        const now = Date.now();
        if (seaGenStart === null) seaGenStart = now;
        if (now - seaGenStart > 10) { env.seaLinkPending = true; return null; }
      }
      const wp = global.SolomonSeaRoute?.buildSeaWaypoints?.([b1.lat, b1.lon], [b2.lat, b2.lon]);
      const pts = wp && wp.length ? [[b1.lat, b1.lon], ...wp] : [[b1.lat, b1.lon], [b2.lat, b2.lon]];
      trimCache(seaLinkCache, 1200);
      seaLinkCache.set(key, { from: b1.id, pts, rev: pts.slice().reverse() });
      return pts;
    };
    // 横ずれの側は拠点ID順（正規方向）で固定し、往復の補給線が同じ線に重なるようにする
    const canonicalSign = (b1, b2) => (!b1?.id || !b2?.id || b1.id <= b2.id ? 1 : -1);
    const drawSeaLink = (b1, b2, strokeStyle, lineWidth, dash, immediate, opts = {}) => {
      const pts = seaLinkPts(b1, b2, immediate);
      if (!pts) return false; // 生成待ちは直線で代用せず、再描画で折れ線が出る
      return drawGeoPolyline(pts, strokeStyle, lineWidth, dash,
        { ...opts, sea: true, offsetSign: canonicalSign(b1, b2) });
    };
    // 陸路リンク: 鉄道・公路のvia列を辿る。直接辺が無ければ鉄道網BFSで経路を組み立てる
    // 路線定義と拠点座標は静的なため、辺マップ・隣接・経路キャッシュはモジュール単位で保持する
    const railSig = `${railways.length}:${railways[0]?.id || ''}:${railways[railways.length - 1]?.id || ''}`;
    if (!landLinkState || landLinkState.sig !== railSig) {
      const railEdgeMap = new Map(), railAdj = new Map();
      railways.forEach((rw) => {
        railEdgeMap.set([rw.from, rw.to].sort().join('::'), rw);
        if (!railAdj.has(rw.from)) railAdj.set(rw.from, []);
        if (!railAdj.has(rw.to)) railAdj.set(rw.to, []);
        railAdj.get(rw.from).push(rw.to); railAdj.get(rw.to).push(rw.from);
      });
      landLinkState = { sig: railSig, railEdgeMap, railAdj, cache: new Map(), routeCache: new Map() };
    }
    const { railEdgeMap, railAdj } = landLinkState;
    const landLinkCache = landLinkState.cache;
    const landLinkPts = (b1, b2) => {
      if (!b1 || !b2 || !b1.id || !b2.id) return null;
      const key = b1.id + '::' + b2.id;
      if (landLinkCache.has(key)) return landLinkCache.get(key);
      let nodeIds = null;
      if (railEdgeMap.has([b1.id, b2.id].sort().join('::'))) nodeIds = [b1.id, b2.id];
      else {
        const prev = new Map([[b1.id, null]]), queue = [b1.id];
        while (queue.length && !prev.has(b2.id)) {
          const cur = queue.shift();
          (railAdj.get(cur) || []).forEach((nx) => { if (!prev.has(nx)) { prev.set(nx, cur); queue.push(nx); } });
        }
        if (prev.has(b2.id)) { nodeIds = []; let k = b2.id; while (k) { nodeIds.push(k); k = prev.get(k); } nodeIds.reverse(); }
      }
      let pts = null;
      if (nodeIds) {
        pts = [];
        for (let i = 0; i < nodeIds.length - 1; i++) {
          const a = baseMap.get(nodeIds[i]), b = baseMap.get(nodeIds[i + 1]);
          const rw = railEdgeMap.get([nodeIds[i], nodeIds[i + 1]].sort().join('::'));
          if (!a || !b || !rw) { pts = null; break; }
          const via = rw.from === nodeIds[i] ? (rw.via || []) : (rw.via || []).slice().reverse();
          const seg = [[a.lat, a.lon], ...via, [b.lat, b.lon]];
          pts.push(...(i === 0 ? seg : seg.slice(1)));
        }
      }
      landLinkCache.set(key, pts);
      return pts;
    };
    // 陸路の複数区間ルート（補給・援蒋）は全体を1本の折れ線として描き、
    // 横ずれの側とテーパーが区間境界で跳ねないようにする
    const drawLandRoute = (nodeIds, strokeStyle, lineWidth, dash, opts = {}) => {
      if (!nodeIds || nodeIds.length < 2) return false;
      const first = baseMap.get(nodeIds[0]), last = baseMap.get(nodeIds[nodeIds.length - 1]);
      // 点列の同一性を保ち、横ずれの陸海判定キャッシュ（WeakMap）が効くようにする
      const routeKey = nodeIds.join('>');
      let pts = landLinkState.routeCache.get(routeKey);
      if (!pts) {
        pts = [];
        for (let i = 0; i < nodeIds.length - 1; i++) {
          const seg = landLinkPts(baseMap.get(nodeIds[i]), baseMap.get(nodeIds[i + 1]));
          if (seg) pts.push(...(i === 0 ? seg : seg.slice(1)));
          else {
            const a = baseMap.get(nodeIds[i]), b = baseMap.get(nodeIds[i + 1]);
            if (!a || !b) return false;
            pts.push(...(i === 0 ? [[a.lat, a.lon], [b.lat, b.lon]] : [[b.lat, b.lon]]));
          }
        }
        trimCache(landLinkState.routeCache, 400);
        landLinkState.routeCache.set(routeKey, pts);
      }
      return drawGeoPolyline(pts, strokeStyle, lineWidth, dash,
        { ...opts, offsetSign: canonicalSign(first, last) });
    };
    return { drawGeoPolyline, drawSeaLink, drawLandRoute, seaLinkPts, landLinkPts };
  }

  // 緯度に錨付けした縦グラデーション（パンで背景画像が動いても地理と一緒に動く）
  function latitudeGradient(ctx, w, h, stops) {
    const yTop = geoToPixel(58, 156, w, h).y, yBot = geoToPixel(-46, 156, w, h).y;
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    stops.forEach(([t, col]) => g.addColorStop(t, col));
    return g;
  }
  const SEA_STOPS = [[0, '#071a2e'], [0.28, '#0a2a47'], [0.52, '#0c3552'], [0.72, '#0a2c49'], [1, '#061626']];
  const LAND_STOPS = [[0, '#2c3d2c'], [0.24, '#27452c'], [0.44, '#1f4d30'], [0.62, '#1a5233'], [0.8, '#245233'], [1, '#3d4f30']];

  function drawLayerSeaAndGrid(env) {
    const { ctx, w, h, s } = env;
    const pad = env.bgPad || 0;
    // 0. 海の緯度グラデーション（CSS背景の平坦な海を置き換える。熱帯ほど明るく高緯度ほど深い色。
    // 実測水深ではなく緯度による明暗で、深度の段差は下の等深線バンドが模式的に担う）
    ctx.save();
    ctx.fillStyle = latitudeGradient(ctx, w, h, SEA_STOPS);
    ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
    ctx.restore();
    // 1. 海底地形（陸棚・海溝）。輪郭の外側へ等深線バンドを重ね、深度の段差として読めるようにする
    ctx.save(); ctx.lineJoin = 'round'; clipToSea(ctx, w, h, pad + 60); // 浅海・海溝は海域だけに描く
    const bandBase = Math.max(2.5, Math.min(9, 2.4 * Math.sqrt(s)));
    BATHYMETRY.forEach((f) => {
      const pts = f.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      const tr = f.type === 'trench';
      tracePath(ctx, pts);
      [[3.4, tr ? 'rgba(10,40,78,0.20)' : 'rgba(34,150,180,0.07)'],
       [2.1, tr ? 'rgba(8,32,66,0.24)' : 'rgba(38,168,196,0.09)'],
       [1.15, tr ? 'rgba(4,20,46,0.30)' : 'rgba(52,190,210,0.11)']].forEach(([mul, col]) => {
        ctx.strokeStyle = col; ctx.lineWidth = bandBase * mul; ctx.stroke();
      });
      ctx.fillStyle = tr ? 'rgba(2,7,16,0.55)' : 'rgba(24,158,186,0.13)'; ctx.fill();
      ctx.strokeStyle = tr ? 'rgba(70,130,190,0.45)' : 'rgba(64,205,220,0.34)'; ctx.lineWidth = tr ? 1.0 : 0.85;
      if (tr) ctx.setLineDash([4, 4]); ctx.stroke(); if (tr) ctx.setLineDash([]);
    });
    ctx.restore();

    // 2. 経緯度グリッド（線は静的背景、目盛り文字は画面端固定のため動的層で描く）。
    // 段階境界（1.2/2.1/7.5/16）では粗密2組をクロスフェードし、線が急に増減しないようにする。
    ctx.save(); ctx.lineWidth = 1;
    gridLodSets(s).forEach(({ latStep, lonStep, alpha }) => {
      if (alpha <= 0.01) return;
      ctx.strokeStyle = `rgba(70,130,180,${(0.20 * alpha).toFixed(3)})`;
      for (let lat = -36; lat <= 64; lat += latStep) {
        const pL = geoToPixel(lat, MIN_LON, w, h), pR = geoToPixel(lat, MAX_LON - 360, w, h);
        ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.lineTo(pR.x, pR.y); ctx.stroke();
      }
      for (let nLon = 70; nLon <= MAX_LON; nLon += lonStep) { // 東端257°E追随（105°W線。監査2027-01-01）
        const disp = nLon > 180 ? nLon - 360 : nLon, pT = geoToPixel(MAX_LAT, disp, w, h), pB = geoToPixel(-38, disp, w, h);
        ctx.beginPath(); ctx.moveTo(pT.x, pT.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      }
    });
    ctx.restore();
  }

  // 経緯度グリッドの粗密セット。境界倍率の前後±15%では2組を重ねてクロスフェードする
  function gridLodSets(s) {
    const tiers = [[15, 30], [10, 15], [5, 10], [2, 5], [1, 2]];
    const bounds = [1.2, 2.1, 7.5, 16.0];
    for (let i = 0; i < bounds.length; i++) {
      const alpha = lodAlpha(s, bounds[i]);
      if (alpha > 0.01 && alpha < 0.99) {
        return [{ latStep: tiers[i][0], lonStep: tiers[i][1], alpha: 1 - alpha },
          { latStep: tiers[i + 1][0], lonStep: tiers[i + 1][1], alpha }];
      }
    }
    let idx = bounds.findIndex((b) => s < b);
    if (idx < 0) idx = tiers.length - 1;
    return [{ latStep: tiers[idx][0], lonStep: tiers[idx][1], alpha: 1 }];
  }
  // 格子目盛りは拠点・艦隊・遅延ラベルの後に描き、占有と重なる目盛りだけ省略する
  // （2026-12-24。登録はしない: LODクロスフェードの2組が自分の登録に当たるため判定のみ）
  function drawGridLabels(env) {
    const { ctx, w, h, s, occupied } = env;
    const blocked = (x, y, tw) => (occupied || []).some((e) =>
      !(x + tw + 2 < e.x || e.x + e.w + 2 < x || y + 2 < e.y || e.y + e.h + 2 < y - 9));
    ctx.save(); ctx.font = '9px monospace';
    gridLodSets(s).forEach(({ latStep, lonStep, alpha }) => {
      if (alpha <= 0.01) return;
      ctx.fillStyle = `rgba(130,182,224,${(0.58 * alpha).toFixed(3)})`;
      for (let lat = -36; lat <= 64; lat += latStep) {
        const pL = geoToPixel(lat, MIN_LON, w, h);
        const text = lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
        if (pL.y > 16 && pL.y < h - 18 && !blocked(5, pL.y - 2, ctx.measureText(text).width)) ctx.fillText(text, 5, pL.y - 2);
      }
      for (let nLon = 70; nLon <= MAX_LON; nLon += lonStep) { // 東端257°E追随（105°W線。監査2027-01-01）
        const disp = nLon > 180 ? nLon - 360 : nLon, pB = geoToPixel(-38, disp, w, h);
        const text = disp === 180 ? '180°' : disp > 0 ? `${disp}°E` : `${Math.abs(disp)}°W`;
        if (pB.x > 24 && pB.x < w - 55 && !blocked(pB.x - 14, h - 8, ctx.measureText(text).width)) ctx.fillText(text, pB.x - 14, h - 8);
      }
    });
    ctx.restore();
  }

  function drawLayerLand(env) {
    const { ctx, w, h, s } = env;
    const pad = env.bgPad || 0;
    const landFill = latitudeGradient(ctx, w, h, LAND_STOPS); // 緯度で陸色を変える（寒冷=淡いオリーブ、熱帯=濃緑）
    // 3. 大陸・島嶼ポリゴン＆山脈陰影
    const stride = s >= 6.0 ? 1 : s >= 2.2 ? 2 : 3;
    // 3.0 実海岸線（Natural Earth 50m簡略化）。ある場合は陸地の塗り・輪郭はこちらを使う
    const coast = (Array.isArray(global.SolomonCoastline) && global.SolomonCoastline.length) ? global.SolomonCoastline : null;
    if (coast) {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const cStride = s >= 3.0 ? 1 : s >= 1.6 ? 2 : 3;
      const allRings = coastAllRings();
      const coastBoxes = coastRingBboxes(allRings);
      // 全リングを1パスへまとめてから帯→塗り→輪郭の順で描く（監査2026-12-21）。
      // リング毎に帯と塗りを繰り返すと、後から描く島の浅海帯が先に塗った本土の陸地へ
      // 漏れるうえ、広域では数百リング×7回のストロークで再構築（ピンチ）が重くなる。
      ctx.beginPath();
      // 輪郭用パスは継ぎ目（経度-30°/329.99°）と南極底辺（緯度-90°）の直線区間を
      // 除く（全球化でグリーンランド・南極を切る継ぎ目線が見えないように）。
      // 塗りは従来どおり全区間を含む1パスで、断片同士の和集合が陸地になる。
      const strokePath = typeof global.Path2D !== 'undefined' ? new global.Path2D() : null;
      const isSeamPt = (la, lo) => la < -89.9 || Math.abs(lo + 30) < 0.02 || Math.abs(lo - 329.99) < 0.02 || Math.abs(lo - 180) < 0.02; // 180°は原典の分割線（チュクチ）
      allRings.forEach((ring, ri) => {
        if (!ringOnScreen(coastBoxes[ri], w, h, 40 + pad)) return; // 画面外リング（本土表示で約9割）は描かない
        let started = false, prevSeam = false;
        for (let i = 0; i + 1 < ring.length; i += 2 * ringStride(ring, cStride)) {
          const p = geoToPixel(ring[i], ring[i + 1] > 180 ? ring[i + 1] - 360 : ring[i + 1], w, h);
          const seam = isSeamPt(ring[i], ring[i + 1]);
          if (!started) { ctx.moveTo(p.x, p.y); if (strokePath) strokePath.moveTo(p.x, p.y); started = true; }
          else {
            ctx.lineTo(p.x, p.y);
            if (strokePath) { if (seam && prevSeam) strokePath.moveTo(p.x, p.y); else strokePath.lineTo(p.x, p.y); }
          }
          prevSeam = seam;
        }
        ctx.closePath();
      });
      // 沿岸の浅海帯（疑似等深線）: 海側へ段々に薄くなるバンド。海クリップで陸側へ漏らさず、
      // クリップが使えない環境でも直後の全リング一括塗りが陸側半分を覆う
      const shallow = Math.max(3, Math.min(10, 2.4 * Math.sqrt(s)));
      ctx.save(); clipToSea(ctx, w, h, pad + 60);
      [[3.6, 'rgba(38,140,190,0.06)'], [2.4, 'rgba(42,165,205,0.08)'],
       [1.45, 'rgba(52,190,215,0.11)'], [0.75, 'rgba(90,220,225,0.16)']].forEach(([mul, col]) => {
        ctx.strokeStyle = col; ctx.lineWidth = shallow * mul; ctx.stroke();
      });
      ctx.restore(); // 現在パスは save/restore の対象外なので、そのまま塗り・輪郭へ使える
      ctx.fillStyle = landFill; ctx.fill();
      ctx.strokeStyle = 'rgba(6,24,18,0.55)'; ctx.lineWidth = 2.2;
      if (strokePath) ctx.stroke(strokePath); else ctx.stroke(); // 海岸の落ち影
      ctx.strokeStyle = 'rgba(120,220,180,0.95)'; ctx.lineWidth = 1.1;
      if (strokePath) ctx.stroke(strokePath); else ctx.stroke();
      ctx.restore();
    }
    const visibleLandmasses = [];
    LANDMASSES.forEach((lm) => {
      if (lm.bbox && isBoxOffscreen(geoToPixel(lm.bbox.maxLat + 1, lm.bbox.minLon - 1, w, h), geoToPixel(lm.bbox.minLat - 1, lm.bbox.maxLon + 1, w, h), w, h, 20 + pad)) return;
      const pts = [];
      for (let i = 0; i < lm.coords.length; i += stride) pts.push(geoToPixel(lm.coords[i][0], lm.coords[i][1], w, h));
      if (pts.length >= 3) visibleLandmasses.push({ lm, pts });
    });
    if (!coast) {
      // 海岸線なしフォールバックも全陸塊一括でグロー→塗り（隣の陸地へグローが漏れないように）
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      visibleLandmasses.forEach(({ pts }) => { pts.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y))); ctx.closePath(); });
      ctx.strokeStyle = 'rgba(14,165,233,0.12)'; ctx.lineWidth = Math.max(3.0, Math.min(18, 4.4 * Math.sqrt(s))); ctx.stroke();
      ctx.strokeStyle = 'rgba(45,212,191,0.26)'; ctx.lineWidth = Math.max(1.3, Math.min(8, 2.0 * Math.sqrt(s))); ctx.stroke();
      ctx.fillStyle = landFill; ctx.fill();
      ctx.restore();
    }
    visibleLandmasses.forEach(({ lm, pts }) => {
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';

      if ((s >= 1.8 || lm.spine) && (!coast || typeof global.Path2D !== 'undefined')) {
        ctx.save();
        // 実海岸線がある場合は海岸線Pathでクリップ（引数なしclipは直前の無関係なパスを使うため陰影が消えていた）
        if (coast) clipToLand(ctx, w, h, pad + 60); else { tracePath(ctx, pts); ctx.clip(); }
        if (lodAlpha(s, 1.8) > 0.01 && !coast) {
          ctx.save(); ctx.globalAlpha *= lodAlpha(s, 1.8);
          tracePath(ctx, pts);
          ctx.strokeStyle = 'rgba(72,168,134,0.18)'; ctx.lineWidth = Math.min(22, 4.8 * Math.sqrt(s)); ctx.stroke();
          if (lodAlpha(s, 8.0) > 0.01) {
            ctx.globalAlpha *= lodAlpha(s, 8.0);
            tracePath(ctx, pts);
            ctx.strokeStyle = 'rgba(20,52,40,0.42)'; ctx.lineWidth = Math.min(10, 2.2 * Math.sqrt(s)); ctx.stroke();
          }
          ctx.restore();
        }
        // 第5段階5b: 稜線ティント。稜線に近いほど茶色みを強く、高所（芯）は明るい岩色へ
        // 寄せる連続した濃淡で、等高線・陰影は使わない。陸地の色そのものは現行のまま。
        if (lm.spine) {
          const sPts = lm.spine.map(([lat, lon]) => geoToPixel(lat, lon, w, h)), baseW = (lm.tier === 'major' ? 14 : 7.5) * Math.sqrt(s);
          withAlpha(ctx, lodAlpha(s, 1.8), () => {
            [[1.55, 'rgba(96,68,38,0.30)'], [0.88, 'rgba(124,92,54,0.34)'], [0.38, 'rgba(156,120,76,0.32)'], [0.14, 'rgba(190,158,110,0.30)']].forEach(([mul, col]) => {
              tracePath(ctx, sPts, false); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, baseW * mul); ctx.stroke();
            });
          });
        }
        if (lm.name === 'ユーラシア大陸' && lodAlpha(s, 2.2) > 0.01) {
          const mW = 9.5 * Math.sqrt(s);
          ctx.save(); ctx.globalAlpha *= lodAlpha(s, 2.2);
          CHINA_MOUNTAIN_SPINES.forEach((chain) => {
            const cPts = chain.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
            [[1.35, 'rgba(110,80,46,0.28)'], [0.55, 'rgba(164,128,84,0.26)']].forEach(([mul, col]) => {
              tracePath(ctx, cPts, false); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.4, mW * mul); ctx.stroke();
            });
          });
          ctx.restore();
        }
        ctx.restore();
      }
      if (!coast) { tracePath(ctx, pts); ctx.strokeStyle = lm.tier === 'major' ? '#52bd97' : '#3d8c72'; ctx.lineWidth = lm.tier === 'major' ? 1.35 : 1.05; ctx.stroke(); }
      ctx.restore();
    });

    // 3.05 季節表現（地形記号・河川より下に敷き、冬に埋めない。監査2026-12-21）（B案質感刷新第4段階4b）: 雪線・植生色・沿岸結氷を静的背景へ入れる。
    // 月単位で切り替わる（背景キャッシュの鍵に月を含む）。積雪は緯度＋経度補正＋
    // 山地への近さの模式表現（2026-12-26。標高データは無く山地リージョンが代理）。
    {
      const month = Math.min(12, Math.max(1, Math.floor(env.eraMonth || 1)));
      const WINTER_F = [1, 0.95, 0.7, 0.35, 0.1, 0, 0, 0, 0.05, 0.3, 0.65, 0.9];
      const SUMMER_F = [0, 0.05, 0.25, 0.55, 0.85, 1, 1, 0.95, 0.7, 0.4, 0.12, 0];
      const winterF = WINTER_F[month - 1], summerF = SUMMER_F[month - 1];
      // 植生・退色の緯度帯ティント（陸地クリップ内）
      if (winterF > 0.02 || summerF > 0.02) {
        ctx.save();
        if (clipToLand(ctx, w, h, pad + 60)) {
          const yOf = (lat) => geoToPixel(lat, 156, w, h).y;
          if (summerF > 0.02) { // 夏: 温帯〜熱帯の植生が濃くなる
            const g = ctx.createLinearGradient(0, yOf(48), 0, yOf(2)); // 北豪州（南半球・乾季）へ夏ティントを掛けない
            g.addColorStop(0, 'rgba(24,96,44,0)');
            g.addColorStop(0.45, `rgba(24,96,44,${(0.20 * summerF).toFixed(3)})`);
            g.addColorStop(0.8, `rgba(18,84,40,${(0.16 * summerF).toFixed(3)})`);
            g.addColorStop(1, 'rgba(24,96,44,0)');
            ctx.fillStyle = g; ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
          }
          if (winterF > 0.02) { // 冬: 温帯は黄褐色に退色する
            const g = ctx.createLinearGradient(0, yOf(52), 0, yOf(20)); // 華南・台湾の常緑帯は退色させない
            g.addColorStop(0, `rgba(104,96,58,${(0.34 * winterF).toFixed(3)})`);
            g.addColorStop(0.6, `rgba(104,96,58,${(0.26 * winterF).toFixed(3)})`);
            g.addColorStop(1, 'rgba(104,96,58,0)');
            ctx.fillStyle = g; ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
          }
          // 南半球は季節が逆（北半球の冬=南半球の夏）。豪州南部・NZへ弱いティントを掛ける
          if (winterF > 0.02) {
            const g = ctx.createLinearGradient(0, yOf(-18), 0, yOf(-46));
            g.addColorStop(0, 'rgba(24,96,44,0)');
            g.addColorStop(0.6, `rgba(24,96,44,${(0.13 * winterF).toFixed(3)})`);
            g.addColorStop(1, `rgba(24,96,44,${(0.10 * winterF).toFixed(3)})`);
            ctx.fillStyle = g; ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
          }
          if (summerF > 0.02) {
            const g = ctx.createLinearGradient(0, yOf(-24), 0, yOf(-46));
            g.addColorStop(0, 'rgba(104,96,58,0)');
            g.addColorStop(1, `rgba(104,96,58,${(0.15 * summerF).toFixed(3)})`);
            ctx.fillStyle = g; ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
          }
          // 積雪（2026-12-26）: 山地に沿って雪の舌が南へ張り出し、平地は北へ退く
          // 低解像度ラスタ。静的背景キャッシュ内でのみ計算し、陸地クリップ内で
          // 拡大転写する（縁は補間で帯になる）。ImageDataが使えない環境では
          // 従来の雪線ポリゴンへフォールバックする。
          const snowBase = SNOW_LAT[month - 1];
          if (snowBase < MAX_LAT) {
            const cell = 6;
            const gw = Math.ceil((w + pad * 2) / cell), gh = Math.ceil((h + pad * 2) / cell);
            // ラスタが使えない環境では雪量計算自体を省き、従来ポリゴンへ戻す
            const canRaster = typeof fieldCanvasSupported === 'function' && fieldCanvasSupported()
              && typeof ctx.drawImage === 'function';
            let snowCanvas = null, anySnow = !canRaster;
            if (canRaster) {
              const amounts = new Float32Array(gw * gh);
              // 投影は線形なので列経度・行緯度を先に求める（セル毎の逆投影を省く）
              const colLons = Array.from({ length: gw }, (_, i) => pixelToGeo(-pad + (i + 0.5) * cell, h / 2, w, h).lon);
              for (let j = 0; j < gh; j++) {
                const lat = pixelToGeo(w / 2, -pad + (j + 0.5) * cell, w, h).lat;
                if (lat <= snowBase - 16) continue; // 雪の南限より南の行は飛ばす
                for (let i = 0; i < gw; i++) {
                  const amt = snowAmountAt(lat, colLons[i], month);
                  if (amt > 0.01) { amounts[j * gw + i] = amt; anySnow = true; }
                }
              }
              if (anySnow) {
                snowCanvas = rasterizeField(gw, gh, (idx) => {
                  const amt = amounts[idx];
                  return amt > 0.01 ? [226, 233, 240, Math.round(255 * 0.80 * Math.pow(amt, 0.9))] : null;
                });
              }
            }
            if (snowCanvas && typeof ctx.drawImage === 'function') {
              ctx.save();
              ctx.imageSmoothingEnabled = true;
              ctx.drawImage(snowCanvas, -pad, -pad, gw * cell, gh * cell);
              ctx.restore();
            } else if (anySnow) {
              // フォールバック: 従来の雪線ポリゴン＋縦グラデーション
              const pts = [];
              for (let lon = MIN_LON; lon <= MAX_LON; lon += 2) {
                const disp = lon > 180 ? lon - 360 : lon;
                const gauss = (c, wd) => Math.exp(-(((lon - c) / wd) ** 2));
                const corr = -2.6 * gauss(138, 9) - 2.0 * gauss(127, 5) + 1.8 * gauss(114, 6)
                  + 3.2 * Math.max(0, Math.min(1, (lon - 205) / 15));
                pts.push(geoToPixel(snowBase + corr + snowNoise(0, lon) * 1.2, disp, w, h));
              }
              const topY = geoToPixel(70, 156, w, h).y;
              ctx.beginPath();
              ctx.moveTo(pts[0].x, topY);
              pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
              ctx.lineTo(pts[pts.length - 1].x, topY);
              ctx.closePath();
              const g = ctx.createLinearGradient(0, geoToPixel(snowBase + 6, 156, w, h).y, 0, geoToPixel(snowBase - 3.5, 156, w, h).y);
              g.addColorStop(0, 'rgba(226,233,240,0.82)');
              g.addColorStop(0.65, 'rgba(226,233,240,0.55)');
              g.addColorStop(1, 'rgba(226,233,240,0)');
              ctx.fillStyle = g; ctx.fill();
            }
          }
        }
        ctx.restore();
      }
      // 沿岸結氷（オホーツク・ベーリング・タタール海峡・渤海・ウラジオストク沖）。
      // 海域ごとに結氷時期が違うため係数カーブを分ける（渤海は12〜2月中心、オホーツクは春まで流氷）。
      {
        ctx.save();
        if (clipToSea(ctx, w, h, pad + 60)) {
          [[55, 149, 4.5, 10, [1, 0.95, 0.8, 0.45, 0.12, 0, 0, 0, 0, 0.08, 0.45, 0.85]],
           [58, 178, 4, 13, [1, 0.95, 0.85, 0.6, 0.3, 0.05, 0, 0, 0, 0.05, 0.35, 0.8]],
           [50, 142, 3.5, 3.5, [1, 0.9, 0.6, 0.2, 0, 0, 0, 0, 0, 0, 0.1, 0.6]],
           [39.5, 120, 1.6, 2, [0.85, 0.6, 0.08, 0, 0, 0, 0, 0, 0, 0, 0.15, 0.7]],
           [43.5, 132, 1.2, 2.5, [0.9, 0.7, 0.25, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.75]],
           [45, 144, 1.8, 3, [0.55, 0.9, 1, 0.55, 0.1, 0, 0, 0, 0, 0, 0.05, 0.25]]] // 北海道オホーツク沿岸の流氷
            .forEach(([lat, lon, rLat, rLon, curve]) => {
            const iceF = curve[month - 1];
            if (iceF <= 0.03) return;
            const c = geoToPixel(lat, lon, w, h);
            const rx = rLon * COS_REF * getPpd(w, h) * s, ry = rLat * getPpd(w, h) * s;
            if (c.x + rx < -pad || c.x - rx > w + pad || c.y + ry < -pad || c.y - ry > h + pad) return;
            if (typeof ctx.scale !== 'function') { // 記録型ctx等の最小環境では淡い楕円で代替
              ctx.fillStyle = `rgba(190,214,228,${(0.18 * iceF).toFixed(3)})`;
              ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
              return;
            }
            ctx.save(); ctx.translate(c.x, c.y); ctx.scale(Math.max(1, rx), Math.max(1, ry));
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
            g.addColorStop(0, `rgba(190,214,228,${(0.42 * iceF).toFixed(3)})`);
            g.addColorStop(0.7, `rgba(190,214,228,${(0.22 * iceF).toFixed(3)})`);
            g.addColorStop(1, 'rgba(190,214,228,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          });
        }
        ctx.restore();
      }
    }

    // 3.1 地形質感（山地=山記号散布＋ティント、密林=樹木記号散布、砂漠=砂色+砂丘記号、
    // 平野=淡い斑点。陸戦地形の読み取り用。陸地の色・ラベルは現行のまま）
    // B案質感刷新第2段階（脱・楕円）: リージョン輪郭は決定的な疑似乱数（調和波2/3/5/8）で
    // 不規則化し、縁は縮小コピーの重ね塗りでぼかす。記号は境界までの距離で密度・大きさ・
    // 濃さに勾配をつけ、位置も決定的にずらして水玉・格子感を消す。毎回同じ絵になる。
    // 第5段階5b: 三角記号・樹冠斑点を山記号・樹木記号へ置き換え（等高線・ケバは試作で
    // 不採用）、山地ティントを強めた。温帯（|緯度|>17）の山腹には樹木記号を混ぜる。
    // 実海岸線でクリップし、海上に山・密林記号が出ないようにする（Path2Dはビュー単位でキャッシュ）
    if (lodAlpha(s, 1.5) > 0.01 && coast && typeof global.Path2D !== 'undefined') {
      ctx.save(); ctx.globalAlpha *= lodAlpha(s, 1.5); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      clipToLand(ctx, w, h, pad + 60);
      if (terrainShapeCache.geoData !== global.SolomonGeoData) { terrainShapeCache.clear(); terrainShapeCache.geoData = global.SolomonGeoData; }
      const ppdT = getPpd(w, h) * s;
      const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123; return v - Math.floor(v); };
      // 輪郭の調和波はリージョン毎に固定（背景キャッシュ再構築でも形が変わらない）
      const shapeOf = (ri) => {
        if (!terrainShapeCache.has(ri)) {
          terrainShapeCache.set(ri, [2, 3, 5, 8].map((k, j) => [k,
            hash01(ri * 17 + j, 3.7) * 2 - 1, hash01(ri * 17 + j, 9.3) * Math.PI * 2]));
        }
        return terrainShapeCache.get(ri);
      };
      const FEATHER = { // [縮小率, 濃さ] の重ね塗り。中心ほど濃く縁は消える（旧楕円の単色塗りと同程度の総量）
        desert: ['196,154,82', [[1, 0.07], [0.84, 0.09], [0.66, 0.11], [0.46, 0.13]]],
        jungle: ['10,70,38', [[1, 0.09], [0.84, 0.10], [0.66, 0.11], [0.46, 0.12]]],
        plain: ['150,168,96', [[1, 0.025], [0.84, 0.03], [0.66, 0.035], [0.46, 0.04]]],
        mountain: ['124,92,54', [[1, 0.07], [0.84, 0.09], [0.66, 0.11], [0.46, 0.14]]],
        plateau: ['176,158,110', [[1, 0.05], [0.84, 0.06], [0.66, 0.07], [0.46, 0.08]]], // 高原は平坦な淡い茶（山地ティントより薄く均一）
        forest: ['18,84,58', [[1, 0.06], [0.84, 0.07], [0.66, 0.08], [0.46, 0.09]]], // 温帯林は密林より薄く青緑寄り
        steppe: ['168,176,96', [[1, 0.05], [0.84, 0.06], [0.66, 0.07], [0.46, 0.08]]], // ステップは黄緑（平野より乾いて濃い）
        savanna: ['176,160,84', [[1, 0.055], [0.84, 0.065], [0.66, 0.075], [0.46, 0.085]]], // サバンナは黄土寄り
        tundra: ['140,158,168', [[1, 0.05], [0.84, 0.06], [0.66, 0.07], [0.46, 0.08]]] // ツンドラは灰青
      };
      // 描画優先順位: 平野→高原→ツンドラ→ステップ→サバンナ→砂漠→森林→密林→山地（配列順任せで
      // 平野・密林が山地を上塗りしない。ツァイダム砂漠はチベット高原の上に、四川盆地は山地の下に
      // 来る。ステップ/サバンナ/ツンドラは平野・高原と同格で森林の下。監査2026-12-21、地形細部2026-12-22）
      const KIND_ORDER = { plain: 0, plateau: 1, tundra: 2, steppe: 3, savanna: 4, desert: 5, forest: 6, jungle: 7, mountain: 8 };
      TERRAIN_REGIONS.map((tr, ri) => [tr, ri]).sort((a, b) => (KIND_ORDER[a[0].kind] ?? 9) - (KIND_ORDER[b[0].kind] ?? 9)).forEach(([tr, ri]) => {
        if (!(tr.kind in KIND_ORDER)) return; // 未知種別を山地として描かない
        const c = geoToPixel(tr.lat, tr.lon, w, h);
        const rx = tr.rLon * COS_REF * ppdT, ry = tr.rLat * ppdT;
        const rot = (tr.rot || 0) * Math.PI / 180, cosR = Math.cos(rot), sinR = Math.sin(rot);
        // 不規則輪郭は最大1.2倍まで膨らむため、カリングのextentもその分広げる
        const extX = Math.hypot(rx * cosR, ry * sinR) * 1.22, extY = Math.hypot(rx * sinR, ry * cosR) * 1.22;
        if (c.x + extX < -20 - pad || c.x - extX > w + 20 + pad || c.y + extY < -20 - pad || c.y - extY > h + 20 + pad) return;
        const pt = (u, v) => ({ x: c.x + (u * rx) * cosR - (v * ry) * sinR, y: c.y + (u * rx) * sinR + (v * ry) * cosR });
        const harm = shapeOf(ri);
        const boundary = (th) => Math.max(0.66, Math.min(1.2,
          1 + 0.34 * harm.reduce((a, [k, amp, ph]) => a + amp * Math.sin(k * th + ph), 0) / 2.2));
        const [rgb, layers] = FEATHER[tr.kind];
        layers.forEach(([shrink, alpha]) => {
          ctx.beginPath();
          for (let i = 0; i < 56; i++) {
            const th = i / 56 * Math.PI * 2, f = boundary(th) * shrink;
            const q = pt(Math.cos(th) * f, Math.sin(th) * f);
            if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(${rgb},${alpha})`; ctx.fill();
        });
        const symbolGate = tr.kind === 'jungle' ? 2.6 : tr.kind === 'mountain' ? 2.2 : (tr.kind === 'forest' || tr.kind === 'savanna') ? 3.4 : (tr.kind === 'plain' || tr.kind === 'plateau' || tr.kind === 'steppe' || tr.kind === 'tundra') ? 3.2 : 3.0; // forest/savannaは広域の混雑を避けて高ゲート
        const symbolAlpha = lodAlpha(s, symbolGate);
        if (symbolAlpha <= 0.01) return;
        ctx.save(); ctx.globalAlpha *= symbolAlpha;
        // 記号配置: 固定点列を決定的にずらし、不規則境界の内側へ収める。
        // edge=境界までの相対距離（0=縁、1=中心）。縁ほど間引き・小さく・薄くする密度勾配。
        // 面積連動の点数上限（全リージョン72点固定だと小リージョンで重なり大リージョンで疎ら。監査2026-12-21）
        const dotFraction = Math.min(1, Math.max(0.28, (16 + tr.rLat * tr.rLon * 3.2) / 72));
        const placeDots = (scaleIn, draw, seedOff = 0) => {
          const placements = [];
          TERRAIN_DOTS.forEach(([u0, v0], i) => {
            if (hash01(ri * 271 + i + seedOff, 31.7) > dotFraction) return;
            const u = (u0 + (hash01(ri * 131 + i + seedOff, 7.1) - 0.5) * 0.1) * scaleIn;
            const v = (v0 + (hash01(ri * 131 + i + seedOff, 13.9) - 0.5) * 0.1) * scaleIn;
            const r = Math.hypot(u, v), bf = boundary(Math.atan2(v, u));
            if (r > bf * 0.97) return; // 境界へ押し戻すと輪郭沿いに点が集まるため落とす
            const edge = Math.max(0, Math.min(1, 1 - r / bf));
            const keepP = 0.22 + 0.78 * Math.min(1, edge * 1.7);
            if (hash01(i * 3 + ri + seedOff, 21.3) > keepP) return; // 縁ほど記号を間引く
            const vary = 0.8 + 0.4 * hash01(ri * 57 + i + seedOff, 5.5);
            placements.push([pt(u, v), edge, vary, i]);
          });
          placements.sort((a, b) => a[0].y - b[0].y); // 北→南（南の山が手前に重なる）
          placements.forEach(([q, edge, vary, i]) => draw(q, edge, vary, i));
        };
        if (tr.kind === 'desert') {
          ctx.lineWidth = 1;
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            const d = Math.min(9, Math.max(3, rx * 0.06)) * (0.7 + 0.5 * edge) * vary;
            const a0 = Math.PI * (1.02 + 0.14 * hash01(i, ri + 31));
            ctx.strokeStyle = `rgba(232,196,128,${(0.14 + 0.30 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, d, a0, a0 + Math.PI * 0.82); ctx.stroke();
          });
        } else if (tr.kind === 'jungle') {
          // 第5段階5b: 樹冠斑点を樹木記号（幹＋樹冠2円）の散布へ置き換え。
          // 縁では placeDots の密度勾配で疎らになって自然に消える。
          const treeR = Math.max(2.2, Math.min(4.6, ppdT * 0.09));
          const tree = (q, edge, vary, i) => {
            const thinAlpha = i % 2 ? lodAlpha(s, 3.4) : 1; // 広域では間引く分をフェードで出す
            if (thinAlpha <= 0.01) return;
            drawTreeGlyph(ctx, q.x, q.y, treeR * (0.72 + 0.5 * edge) * vary,
              Math.min(1, 0.35 + 0.65 * edge) * thinAlpha);
          };
          placeDots(1, tree);
          if (lodAlpha(s, 4) > 0.01) { ctx.save(); ctx.globalAlpha *= lodAlpha(s, 4); placeDots(0.66, tree, 1000); ctx.restore(); } // 中心部だけ密度を足す（第1散布の縮小コピーにしない）
        } else if (tr.kind === 'forest') {
          // 温帯林: 密林と同じ樹木記号だが青緑寄り・疎密度（1/2間引き）・中心部の密度追加なし
          const treeR = Math.max(2.2, Math.min(4.6, ppdT * 0.09));
          placeDots(1, (q, edge, vary, i) => {
            if (i % 2) return;
            drawTreeGlyph(ctx, q.x, q.y, treeR * (0.72 + 0.5 * edge) * vary,
              Math.min(1, 0.35 + 0.65 * edge), true);
          });
        } else if (tr.kind === 'steppe') {
          // ステップ: 砂丘弧より小さい短い草の弧を黄緑で疎らに
          ctx.lineWidth = 1;
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            const d = Math.min(5, Math.max(2, rx * 0.035)) * (0.7 + 0.5 * edge) * vary;
            const a0 = Math.PI * (1.06 + 0.12 * hash01(i, ri + 31));
            ctx.strokeStyle = `rgba(204,212,128,${(0.14 + 0.30 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, d, a0, a0 + Math.PI * 0.7); ctx.stroke();
          });
        } else if (tr.kind === 'savanna') {
          // サバンナ: 疎な傘樹（森林より間引く。黄土寄りの樹冠は drawTreeGlyph の savanna モード）
          const treeR = Math.max(2.2, Math.min(4.6, ppdT * 0.09));
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            drawTreeGlyph(ctx, q.x, q.y, treeR * (0.72 + 0.5 * edge) * vary,
              Math.min(1, 0.35 + 0.65 * edge), 'savanna');
          });
        } else if (tr.kind === 'tundra') {
          // ツンドラ: 灰青の疎な点だけ（高原の点と同密度で色だけ変える）
          placeDots(1, (q, edge, vary, i) => {
            if (i % 4) return;
            ctx.fillStyle = `rgba(176,196,204,${(0.10 + 0.26 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, 1.15 * (0.7 + 0.5 * edge) * vary, 0, Math.PI * 2); ctx.fill();
          });
        } else if (tr.kind === 'plateau') {
          // 高原: 山記号は出さず、疎な点だけで平坦な高地を示す（縁の山脈リージョンが記号を担う）
          placeDots(1, (q, edge, vary, i) => {
            if (i % 4) return;
            ctx.fillStyle = `rgba(214,196,152,${(0.10 + 0.26 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, 1.15 * (0.7 + 0.5 * edge) * vary, 0, Math.PI * 2); ctx.fill();
          });
        } else if (tr.kind === 'plain') {
          placeDots(1, (q, edge, vary, i) => {
            if (i % 3) return;
            ctx.fillStyle = `rgba(186,204,130,${(0.10 + 0.3 * edge).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(q.x, q.y, 1.15 * (0.7 + 0.5 * edge) * vary, 0, Math.PI * 2); ctx.fill();
          });
        } else { // mountain: 第5段階5b 山記号散布（主峰＋副峰、高所は雪帽）
          // 中心（稜線側）ほど大きく濃く密に、縁では疎らに消える。温帯の山腹
          // （edge 中程度）には樹木記号を混ぜ、密林リージョンが無くても森らしくする。
          const mh0 = Math.max(4.2, Math.min(10, ppdT * 0.18));
          // 山腹樹木: チベット高原・中央アジア乾燥山地には出さない（監査2026-12-21）
          const temperate = Math.abs(tr.lat) > 17 && !(tr.lat > 28 && tr.lat < 38 && tr.lon > 72 && tr.lon < 104)
            && !(tr.lat > 36 && tr.lat < 47 && tr.lon > 66 && tr.lon < 92);
          // 雪帽: 緯度・月・高峰地帯で判定する（中心に近いだけで熱帯・夏季にも付いていた）
          const eraMonthT = Math.min(12, Math.max(1, Math.floor(env.eraMonth || 1)));
          const snowCap = Math.abs(tr.lat) >= 42
            || (tr.lat >= 28 && tr.lat < 42 && [11, 12, 1, 2, 3, 4].includes(eraMonthT))
            || (tr.lat <= -28 && tr.lat > -42 && [5, 6, 7, 8, 9, 10].includes(eraMonthT))
            || (tr.lat < 0 && tr.lat > -9 && tr.lon > 136 && tr.lon < 149); // ニューギニア高地の恒常雪
          placeDots(1, (q, edge, vary, i) => {
            const thinAlpha = i % 2 ? lodAlpha(s, 6) : 1; // 広域では間引く分をフェードで出す
            if (thinAlpha <= 0.01) return;
            if (temperate && edge > 0.16 && edge < 0.52 && i % 3 === 0) {
              drawTreeGlyph(ctx, q.x, q.y, Math.max(2, mh0 * 0.34) * vary, 0.75 * thinAlpha);
              return;
            }
            const halfW = mh0 * (0.62 + 0.58 * edge) * vary;
            drawMountainGlyph(ctx, q.x, q.y + halfW * 0.42, halfW,
              Math.min(0.96, 0.42 + 0.58 * edge) * thinAlpha, snowCap && edge > 0.72);
          });
        }
        ctx.restore();
      });
      ctx.restore();
    }

    // 内陸水系: 陸地クリップ内で湖→河川の順に描き、海クリップ内でも同じ絵を描き直す。
    // ラグーン湖（アレクサンドリーナ・チルカ等）や河口デルタは海岸線データで海扱いのため、
    // 陸側だけでは欠け、海側だけでは陸上部が二重になる。2パスを排他クリップにすることで
    // 全体がちょうど1回だけ描かれる（濃さの段差・二重線・海上への線漏れを同時に防ぐ）。
    // 河川は事前平滑化した流路を弧長10区間に分け、上流細く下流太く描く。
    {
      const zoomW = Math.min(1.6, 0.45 + 0.28 * Math.sqrt(s));
      // 縮小時は河川を段階的に省略する（広域クラスタ表示 s<3.2 と整合）。
      // 大河は s>=2.0、主要河川は s>=2.8、支流は s>=3.6、小河川は s>=4.8 から表示。
      // 湖は大きな湖だけ広域でも残し、小さな湖は縮小時に省略する。
      const fadeOf = (iw) => lodAlpha(s, effectiveWaterwayMinScale(iw)); // 境界前後±15%でフェード（第3段階）
      const drawLake = (iw, fade) => {
        const pts = iw.smooth.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        tracePath(ctx, pts, true);
        if (iw.dry) { // 乾季塩湖は淡い塩盤色＋破線岸
          ctx.fillStyle = `rgba(196,204,182,${(0.34 * fade).toFixed(3)})`; ctx.fill();
          ctx.strokeStyle = `rgba(170,190,178,${(0.55 * fade).toFixed(3)})`; ctx.lineWidth = 0.9; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
        } else { // 海と同系色＋岸線ストローク＋内側の明るい縁
          ctx.fillStyle = `rgba(13,84,134,${(0.85 * fade).toFixed(3)})`; ctx.fill();
          ctx.strokeStyle = `rgba(94,205,230,${(0.75 * fade).toFixed(3)})`; ctx.lineWidth = Math.max(0.8, 0.55 * zoomW); ctx.stroke();
          tracePath(ctx, pts, true);
          ctx.strokeStyle = `rgba(165,232,250,${(0.28 * fade).toFixed(3)})`; ctx.lineWidth = Math.max(1.6, 1.5 * zoomW); ctx.stroke();
        }
      };
      const drawRiver = (iw, fade) => {
        const pts = iw.smooth.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        const wDown = (0.7 + 0.55 * (iw.weight || 1)) * zoomW, wUp = Math.max(0.45, wDown * 0.32);
        const alpha = (0.52 + 0.14 * Math.min(1, (iw.weight || 1) / 3)) * fade * (iw.dry ? 0.45 : 1);
        tracePath(ctx, pts, false); // 水面のにじみ（下地の太い薄線）
        ctx.strokeStyle = `rgba(56,168,228,${(alpha * 0.20).toFixed(3)})`; ctx.lineWidth = wDown * 2.0; ctx.stroke();
        // 弧長で10区間に分け、境界点だけを共有して太さを補間する（重なり二重描き・階段段差なし）
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const total = cum[cum.length - 1] || 1, bands = 10;
        const pointAt = (d) => {
          let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
          const seg = (cum[i] - cum[i - 1]) || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / seg));
          return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t, idx: i };
        };
        for (let b = 0; b < bands; b++) {
          const d0 = total * b / bands, d1 = total * (b + 1) / bands;
          const p0 = pointAt(d0), p1 = pointAt(d1);
          const bandPts = [{ x: p0.x, y: p0.y }];
          for (let i = p0.idx; i < p1.idx; i++) bandPts.push(pts[i]);
          bandPts.push({ x: p1.x, y: p1.y });
          const t = Math.pow((b + 0.5) / bands, 0.75); // 下流ほど太く（合流・河口側で最大）
          tracePath(ctx, bandPts, false);
          ctx.strokeStyle = `rgba(72,182,238,${alpha.toFixed(3)})`;
          ctx.lineWidth = wUp + (wDown - wUp) * t;
          ctx.stroke();
        }
      };
      const visible = INLAND_WATERWAYS.filter((iw) => {
        if (lodAlpha(s, effectiveWaterwayMinScale(iw)) <= 0.01) return false;
        // 事前計算bbox（緯度経度）→画面bboxで投影前にカリングする
        const nw = geoToPixel(iw.bbox.maxLat, iw.bbox.minLon, w, h);
        const se = geoToPixel(iw.bbox.minLat, iw.bbox.maxLon, w, h);
        return !isBoxOffscreen(nw, se, w, h, 50 + pad);
      });
      const drawPass = () => {
        visible.filter((iw) => iw.type === 'lake').forEach((iw) => drawLake(iw, fadeOf(iw)));
        visible.filter((iw) => iw.type === 'river').forEach((iw) => drawRiver(iw, fadeOf(iw)));
      };
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const landOk = clipToLand(ctx, w, h, pad + 60);
      drawPass();
      ctx.restore();
      if (landOk) { // 海側パス（ラグーン湖・河口デルタの海判定部分だけが塗られる）
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (clipToSea(ctx, w, h, pad + 60)) drawPass();
        ctx.restore();
      }
    }
    // 3.2. 国境線・行政境界線（法的境界の節目で年代変化。有効期間外の線は描かない。
    // 占領・前線は拠点色で読む現行方針のため、ここでは扱わない）
    ctx.save();
    const borderYear = Math.floor(env.eraYear || 1935);
    POLITICAL_BORDERS.forEach((pb) => {
      if ((pb.fromYear != null && borderYear < pb.fromYear) || (pb.toYear != null && borderYear > pb.toYear)) return;
      const borderAlpha = lodAlpha(s, pb.minScale || 1);
      if (borderAlpha <= 0.01) return;
      const pts = pb.coords.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
      tracePath(ctx, pts, false);
      ctx.strokeStyle = `rgba(248, 113, 113, ${(0.34 * borderAlpha).toFixed(3)})`;
      ctx.lineWidth = 1.1 + 0.4 * lodAlpha(s, 12.0);
      ctx.setLineDash([5, 3, 1.5, 3]);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();

  }

  // B案質感刷新第4段階（4a情報レイヤー統合）: 勢力圏・制海権・索敵圏・航空半径の
  // 「円の重なり」を、低解像度の場ラスタ＋等値線（マーチングスクエア）へ置き換える。
  // 核は中心で1・半径で0の滑らかな (1-(d/r)^2)^2。場は余白付きでキャッシュし、
  // パン中は画像移動、ピンチ中は拡大転写＋静止後再構築（背景キャッシュと同じ方式）。
  // 実canvas/ImageDataが無い環境（スモークの記録型ctx等）では従来の円描画へ戻す。
  const FIELD_CELL = 6, FIELD_PAD = 144;
  const fieldCache = new Map();
  const fieldCacheStats = { builds: 0, hits: 0, scaledHits: 0, fallbacks: 0 };
  function accumulateField(sources, nCh, gw, gh, cell = FIELD_CELL) {
    const fields = Array.from({ length: nCh }, () => new Float32Array(gw * gh));
    sources.forEach((src) => {
      const gx = (src.x + FIELD_PAD) / cell, gy = (src.y + FIELD_PAD) / cell;
      const gr = src.r / cell;
      // 投影は経度方向を cos28° で縮めるため、nm半径の円は画面では楕円になる。
      // 東西半径へ cos28°/cos(緯度) を掛け、輪郭の東西も実距離に合わせる（監査2026-12-21）
      const xScale = Number.isFinite(src.lat)
        ? Math.max(0.7, Math.min(1.7, COS_REF / Math.max(0.3, Math.cos(src.lat * Math.PI / 180)))) : 1;
      const grx = gr * xScale;
      const x0 = Math.max(0, Math.floor(gx - grx)), x1 = Math.min(gw - 1, Math.ceil(gx + grx));
      const y0 = Math.max(0, Math.floor(gy - gr)), y1 = Math.min(gh - 1, Math.ceil(gy + gr));
      if (x1 < x0 || y1 < y0 || !(gr > 0)) return;
      for (let j = y0; j <= y1; j++) {
        const dy = (j + 0.5 - gy) / gr, row = j * gw;
        for (let i = x0; i <= x1; i++) {
          const dx = (i + 0.5 - gx) / grx, q = dx * dx + dy * dy;
          if (q >= 1) continue;
          const k = (1 - q) * (1 - q), idx = row + i;
          for (let c = 0; c < nCh; c++) if (src.w[c]) fields[c][idx] += src.w[c] * k;
        }
      }
    });
    return fields;
  }
  function rasterizeField(gw, gh, colorAt) {
    const doc = global.document;
    if (!doc || typeof doc.createElement !== 'function') return null;
    let canvas;
    try { canvas = doc.createElement('canvas'); } catch { return null; }
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    canvas.width = gw; canvas.height = gh;
    const fctx = canvas.getContext('2d');
    if (!fctx || typeof fctx.createImageData !== 'function' || typeof fctx.putImageData !== 'function') return null;
    let img;
    try { img = fctx.createImageData(gw, gh); } catch { return null; }
    if (!img || !img.data || img.data.length < gw * gh * 4) return null;
    const data = img.data;
    for (let idx = 0, p = 0; idx < gw * gh; idx++, p += 4) {
      const col = colorAt(idx);
      if (!col || col[3] <= 0) continue;
      data[p] = col[0]; data[p + 1] = col[1]; data[p + 2] = col[2]; data[p + 3] = Math.min(255, col[3]);
    }
    try { fctx.putImageData(img, 0, 0); } catch { return null; }
    return canvas;
  }
  // マーチングスクエア等値線。gridはセル中心サンプル。aux/auxMinで線分を間引ける
  // （例: 制海権の拮抗線は場の重みが十分な所だけ）。classify(i,j)があればキー別に分ける。
  function contourSegments(grid, gw, gh, level, aux, auxMin, classify, cell = FIELD_CELL) {
    const groups = classify ? new Map() : null, flat = [];
    const px = (i) => -FIELD_PAD + (i + 0.5) * cell;
    const py = (j) => -FIELD_PAD + (j + 0.5) * cell;
    for (let j = 0; j < gh - 1; j++) {
      for (let i = 0; i < gw - 1; i++) {
        const a = grid[j * gw + i], b = grid[j * gw + i + 1];
        const c = grid[(j + 1) * gw + i + 1], d = grid[(j + 1) * gw + i];
        let code = 0;
        if (a > level) code |= 8; if (b > level) code |= 4; if (c > level) code |= 2; if (d > level) code |= 1;
        if (code === 0 || code === 15) continue;
        if (aux && (aux[j * gw + i] + aux[j * gw + i + 1] + aux[(j + 1) * gw + i] + aux[(j + 1) * gw + i + 1]) / 4 < auxMin) continue;
        const lerp = (v0, v1) => { const t = (level - v0) / ((v1 - v0) || 1e-9); return Math.max(0, Math.min(1, t)); };
        const top = [px(i) + cell * lerp(a, b), py(j)];
        const right = [px(i + 1), py(j) + cell * lerp(b, c)];
        const bottom = [px(i) + cell * lerp(d, c), py(j + 1)];
        const left = [px(i), py(j) + cell * lerp(a, d)];
        const table = { 1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[top, right]],
          5: [[left, top], [bottom, right]], 6: [[top, bottom]], 7: [[left, top]], 8: [[left, top]],
          9: [[top, bottom]], 10: [[top, right], [left, bottom]], 11: [[top, right]], 12: [[left, right]],
          13: [[bottom, right]], 14: [[left, bottom]] };
        const segs = table[code] || [];
        if (!segs.length) continue;
        let target = flat;
        if (classify) {
          const key = classify(i, j);
          if (key == null) continue; // 担当外の境界（区分ペアの重複描画防止）
          if (!groups.has(key)) groups.set(key, []);
          target = groups.get(key);
        }
        segs.forEach(([p, q]) => target.push(p[0], p[1], q[0], q[1]));
      }
    }
    return classify ? groups : flat;
  }
  // ImageDataが使えない環境では場の構築（高コスト）を試さず最初から円描画へ戻す。
  // 判定は document.createElement の同一性でキャッシュし、環境が変われば再判定する。
  let fieldProbeFor = null, fieldProbeOk = false;
  function fieldCanvasSupported() {
    const doc = global.document;
    if (!doc || typeof doc.createElement !== 'function') return false;
    if (fieldProbeFor === doc.createElement) return fieldProbeOk;
    fieldProbeFor = doc.createElement; fieldProbeOk = false;
    try {
      const c = doc.createElement('canvas');
      const fctx = c && typeof c.getContext === 'function' ? c.getContext('2d') : null;
      fieldProbeOk = !!(fctx && typeof fctx.createImageData === 'function' && typeof fctx.putImageData === 'function');
    } catch { fieldProbeOk = false; }
    return fieldProbeOk;
  }
  // buildFn(gw,gh,cell) -> {canvas, contours:[{stroke,dash,width,segments}]} | null
  function drawFieldLayer(env, key, sig, buildFn, fallbackFn, clipFn) {
    if (!fieldCanvasSupported()) { fieldCacheStats.fallbacks++; fallbackFn(); return; }
    const { ctx, w, h } = env;
    let entry = fieldCache.get(key);
    const sameSig = entry && entry.sig === sig && entry.w === w && entry.h === h;
    const dx = view.offsetX - (entry?.offsetX ?? 0), dy = view.offsetY - (entry?.offsetY ?? 0);
    const reusable = sameSig && entry.scale === view.scale && Math.abs(dx) <= FIELD_PAD && Math.abs(dy) <= FIELD_PAD;
    let scaledK = 0;
    if (reusable) {
      if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }
      fieldCacheStats.hits++;
    } else if (sameSig && typeof env.state?.onNeedRedraw === 'function'
      && view.scale / entry.scale >= 0.75 && view.scale / entry.scale <= 1.34
      && (() => { // 拡大転写で画面端が空白になる場合は凌がず作り直す
        const k = view.scale / entry.scale;
        const destX = w * 0.5 + view.offsetX + k * (-FIELD_PAD - (w * 0.5 + entry.offsetX));
        const destY = h * 0.5 + view.offsetY + k * (-FIELD_PAD - (h * 0.5 + entry.offsetY));
        return destX <= 0 && destY <= 0 && destX + (entry.gw * entry.cell) * k >= w && destY + (entry.gh * entry.cell) * k >= h;
      })()) {
      scaledK = view.scale / entry.scale; // ピンチ中は拡大転写で凌ぎ、静止後に作り直す
      fieldCacheStats.scaledHits++;
      // 天候アニメの定期再描画でタイマーを延長しない: 目標倍率が同じ間は期限を固定する
      if (!entry.timer || entry.timerScale !== view.scale) {
        if (entry.timer) clearTimeout(entry.timer);
        const needRedraw = env.state.onNeedRedraw;
        const stale = entry;
        entry.timerScale = view.scale;
        entry.timer = setTimeout(() => { stale.timer = null; if (fieldCache.get(key) === stale) fieldCache.delete(key); needRedraw(() => {}); }, 140);
      }
    } else {
      // 低倍率では半径が数十pxしかなく6pxセルだと輪郭誤差が大きいためセルを細かくする
      const cell = view.scale < 2.2 ? 3 : view.scale < 4.5 ? 4 : FIELD_CELL;
      const gw = Math.ceil((w + FIELD_PAD * 2) / cell), gh = Math.ceil((h + FIELD_PAD * 2) / cell);
      let built = null;
      try { built = buildFn(gw, gh, cell); } catch { built = null; }
      if (!built || !built.canvas) { fieldCacheStats.fallbacks++; fallbackFn(); return; }
      if (entry?.timer) clearTimeout(entry.timer); // 旧タイマーの再描画通知だけ残さない
      entry = { ...built, sig, w, h, gw, gh, cell, scale: view.scale, offsetX: view.offsetX, offsetY: view.offsetY, timer: null };
      fieldCache.set(key, entry);
      fieldCacheStats.builds++;
    }
    ctx.save();
    if (clipFn) clipFn();
    if (scaledK) {
      ctx.translate(w * 0.5 + view.offsetX, h * 0.5 + view.offsetY);
      ctx.scale(scaledK, scaledK);
      ctx.translate(-(w * 0.5 + entry.offsetX), -(h * 0.5 + entry.offsetY));
    } else {
      ctx.translate(view.offsetX - entry.offsetX, view.offsetY - entry.offsetY);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(entry.canvas, -FIELD_PAD, -FIELD_PAD, entry.gw * entry.cell, entry.gh * entry.cell); // セル実寸で描き、塗りと輪郭のずれを防ぐ
    (entry.contours || []).forEach((ct) => {
      if (!ct.segments || !ct.segments.length) return;
      ctx.strokeStyle = ct.stroke; ctx.lineWidth = (ct.width || 1.3) / (scaledK || 1);
      ctx.setLineDash(ct.dash || []); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i + 3 < ct.segments.length; i += 4) {
        ctx.moveTo(ct.segments[i], ct.segments[i + 1]);
        ctx.lineTo(ct.segments[i + 2], ct.segments[i + 3]);
      }
      ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.restore();
  }

  function drawLayerWeather(env) {
    const { ctx, w, h, eraYear, eraMonth, eraDay, s, occupied, deferredLabels } = env;
    // 天候第1段階: 表示3状態（通常→予報付き→非表示）。非表示では何も描かない
    if ((env.weatherMode || 'normal') === 'off') return;
    // 3.4 季節天候（台風・モンスーン等の海域表示。月で変わるため静的背景には含めない）
    // B案質感刷新第4段階（4b季節表現）: 破線楕円の縁を消し、強度グラデーション＋
    // 記号（モンスーン/季節風=風の流線、梅雨=前線の波線）で表す。
    // 台風・サイクロンの渦は個別ストーム発生時のみ（季節ゾーンだけでは描かない。
    // 2026-12-26本人指摘。シーズン帯は下地と盛り時期ラベルのみ）。
    // アニメーションは天候アニメ設定ONのときだけ env.weatherTime（秒）で位相が進む。
    // パン/ピンチ中・非表示タブではアプリ側ループが止まるため位相も止まる。
    const wxZones = global.SolomonWeather?.getSeasonalZones?.(eraMonth, eraDay) || []; // 中心は季節で移動する
    const wxStorms = global.SolomonWeather?.getStormsAt?.(eraYear, eraMonth, eraDay,
      { seed: env.weatherSeed, observerPoints: env.weatherObservers }) || [];
    if (!wxZones.length && !wxStorms.length) return;
    const phase = env.weatherTime || 0; // OFF時は位相が進まないだけ（姿勢が跳ばない）
    const hash01 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123; return v - Math.floor(v); };
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ppdW = getPpd(w, h) * s;
    const prepared = [];
    wxZones.forEach((z) => {
      const c = geoToPixel(z.lat, z.lon, w, h);
      // 実影響は強度0.08未満で好天扱いになるため、表示範囲も影響範囲まで縮める
      const shrink = Math.sqrt(Math.max(0.2, 1 - 0.08 / Math.max(0.09, z.intensity)));
      const rx = z.rLon * COS_REF * ppdW * shrink, ry = z.rLat * ppdW * shrink;
      if (c.x + rx < -20 || c.x - rx > w + 20 || c.y + ry < -20 || c.y - ry > h + 20) return;
      const col = z.kind === 'typhoon' ? '168,130,255' : z.kind === 'monsoon' ? '56,189,248' : z.kind === 'storm' ? '148,180,220' : '110,200,160';
      // 季節係数（0〜1）で表示の濃淡を決める。ラベルは盛りの時期だけ出し、
      // 肩の時期は下地・記号もさらに薄くする（天候モデル自体は変えない）。
      const season = Math.min(1, Math.max(0,
        z.seasonFactor != null ? z.seasonFactor : (z.maxIntensity ? z.rawIntensity / z.maxIntensity : z.intensity)));
      const smooth = (lo, hi) => { const t = Math.min(1, Math.max(0, (season - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
      // 表示名はゾーン名から取る。ベンガル湾・アラビア海は北半球でも
      // インド洋のため「サイクロンシーズン」が正しい呼称（緯度で決めない）
      const labelText = z.label.split('（')[0];
      prepared.push({ z, c, rx, ry, col, season, labelText,
        displayMul: 0.2 + 0.8 * smooth(0.05, 0.6), labelStrength: smooth(0.55, 0.75) });
    });
    // 同じ表示名のラベルは季節係数が高い海域から順に1か所だけに出す
    // （台風シーズン×3・サイクロンシーズン×5等の同時表示を避ける）。
    // 最盛海域のラベル位置が画面外・占有で置けない場合は次点海域へ回し、
    // 画面内に同名海域があるのに文字が全く出ない脱落を防ぐ。
    const labelGroups = new Map();
    prepared.forEach((p) => {
      if (p.labelStrength <= 0.01) return;
      if (!labelGroups.has(p.labelText)) labelGroups.set(p.labelText, []);
      labelGroups.get(p.labelText).push(p);
    });
    labelGroups.forEach((group) => group.sort((a, b) => b.season - a.season));
    // 強度グラデーション（海は濃く陸は薄く。楕円の縁は出さない）
    const drawGradients = (alphaMul) => {
      prepared.forEach(({ z, c, rx, ry, col, displayMul }) => {
        if (typeof ctx.scale !== 'function') { // 記録型ctx等の最小環境では淡い楕円で代替
          ctx.fillStyle = `rgba(${col},${(0.10 * alphaMul * displayMul * z.intensity).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
          return;
        }
        ctx.save();
        ctx.translate(c.x, c.y); ctx.scale(Math.max(1, rx), Math.max(1, ry));
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        const a0 = Math.min(0.42, 0.42 * z.intensity * alphaMul * displayMul); // 強度に比例させ弱い天候を濃く見せない
        g.addColorStop(0, `rgba(${col},${a0.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(${col},${(a0 * 0.45).toFixed(3)})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
    };
    ctx.save(); if (clipToSea(ctx, w, h)) drawGradients(1); ctx.restore();
    ctx.save(); if (clipToLand(ctx, w, h)) drawGradients(0.38); else drawGradients(0.38); ctx.restore();
    // 記号（流線・前線。台風・サイクロンの渦は個別ストームのみ）
    prepared.forEach(({ z, c, rx, ry, col, displayMul }, zi) => {
      const symAlpha = lodAlpha(s, 2.2) * displayMul;
      if (symAlpha <= 0.01) return;
      ctx.save(); ctx.globalAlpha *= symAlpha;
      if (typeof global.Path2D !== 'undefined') { const ep = new global.Path2D(); if (typeof ep.ellipse === 'function') { ep.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2); ctx.clip(ep); } } // 記号を影響範囲の外へ出さない
      if (z.kind === 'typhoon') {
        // 渦は描かない（個別ストーム発生時のみ下の経路で描く）
      } else if (z.kind === 'rain') {
        // 梅雨前線: 東西に伸びる波線＋雨粒の点列（位相で東へ流れる）
        const drift = (phase * 6) % (Math.PI * 2 * 34); // 波長と一致させ位相の跳びをなくす
        ctx.strokeStyle = `rgba(${col},${(0.55 * z.intensity + 0.15).toFixed(3)})`; ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let x = -rx; x <= rx; x += 8) {
          const y = c.y + Math.sin((x + drift) / 34) * ry * 0.16;
          if (x === -rx) ctx.moveTo(c.x + x, y); else ctx.lineTo(c.x + x, y);
        }
        ctx.stroke();
        ctx.fillStyle = `rgba(${col},${(0.5 * z.intensity).toFixed(3)})`;
        for (let i = 0; i < 42; i++) {
          const fx = (hash01(zi * 91 + i, 3.3) * 2 - 1) * rx * 0.92;
          const fy = Math.sin((fx + drift) / 34) * ry * 0.16 + 6 + hash01(zi * 91 + i, 8.8) * ry * 0.5;
          ctx.beginPath(); ctx.arc(c.x + fx, c.y + fy, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // 風の流線: 南西モンスーン=南西→北東、北東モンスーン=北東→南西、
        // 冬季季節風=北西→南東、アリューシャン荒天=西→東。点は決定的配置＋位相で流れる。
        const id = z.id || '';
        const [vx, vy] = id.includes('monsoon_sw') ? [0.8, -0.6]
          : id.includes('monsoon_ne') ? [-0.8, 0.6]
          : id.includes('north_australia') ? [0.75, 0.66] // 北西モンスーン: 北西→南東
          : id.includes('aleutian') ? [1, -0.18] : [0.75, 0.66];
        const vlen = Math.hypot(vx, vy), ux = vx / vlen, uy = vy / vlen;
        for (let i = 0; i < 40; i++) {
          const flow = (phase * 14 + hash01(zi * 131 + i, 21.7) * 30) % 30; // 流線ごとに位相をずらし一斉リセットをなくす
          const a0 = hash01(zi * 131 + i, 5.1) * Math.PI * 2;
          const rr = Math.sqrt(hash01(zi * 131 + i, 9.7)) * 0.82;
          let x = c.x + Math.cos(a0) * rx * rr + ux * flow;
          let y = c.y + Math.sin(a0) * ry * rr + uy * flow;
          // 楕円からはみ出た流線は反対側へ回して密度を保つ
          const q = ((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2;
          if (q > 0.92) { x -= ux * 30; y -= uy * 30; }
          const L = 11 + hash01(zi * 131 + i, 14.2) * 9;
          const fade = Math.max(0.15, 1 - q) * (0.35 + 0.65 * z.intensity);
          ctx.strokeStyle = `rgba(165,220,252,${(0.5 * fade).toFixed(3)})`; ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (let k = 0; k <= 5; k++) {
            const t = k / 5, px2 = x + ux * L * t - uy * Math.sin(t * 2.4) * 1.6;
            const py2 = y + uy * L * t + ux * Math.sin(t * 2.4) * 1.6;
            if (k === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
          }
          ctx.stroke();
          ctx.fillStyle = `rgba(200,235,255,${(0.65 * fade).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(x + ux * L, y + uy * L, 1.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    });
    // ラベルは季節の盛り（係数0.55〜0.75でフェードイン）だけ。
    // 同名は季節係数の高い海域から順に試し、置けた1か所だけに出す
    labelGroups.forEach((group, label) => {
      deferredLabels.push(() => {
        for (const { c, rx, ry, col, labelStrength } of group) {
          const wxLabelAlpha = lodBandAlpha(s, 2.2, 17) * labelStrength;
          if (wxLabelAlpha <= 0.01) continue;
          ctx.save(); ctx.globalAlpha *= wxLabelAlpha;
          ctx.font = 'bold 8.5px sans-serif';
          const tw = ctx.measureText(label).width;
          let placed = false;
          for (const [lx, ly] of [[c.x - tw / 2, c.y], [c.x - tw / 2, c.y - ry * 0.35], [c.x - tw / 2, c.y + ry * 0.35], [c.x + rx * 0.4 - tw / 2, c.y], [c.x - rx * 0.4 - tw / 2, c.y], [c.x - tw / 2, c.y + ry * 0.55]]) {
            if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
              fillHaloText(ctx, label, lx, ly, `rgba(${col},0.92)`);
              placed = true;
              break;
            }
          }
          ctx.restore();
          if (placed) break;
        }
      });
    });
    // 個別ストーム（台風・サイクロン）: 渦＋暴風域の輪＋階級ラベル。
    // 予報付きモードでは3日後・6日後の予報位置と予報円錐を重ねる。
    const pxPerNmWx = ppdW / 60;
    wxStorms.forEach((st) => {
      const c = geoToPixel(st.lat, st.lon, w, h);
      const rPx = Math.max(14, st.radiusNm * pxPerNmWx);
      const forecastPts = env.weatherMode === 'forecast'
        ? st.forecast.map((f) => geoToPixel(f.lat, f.lon, w, h)) : [];
      const visible = (pt, r) => pt.x + r >= -30 && pt.x - r <= w + 30 && pt.y + r >= -30 && pt.y - r <= h + 30;
      if (!visible(c, rPx) && !forecastPts.some((pt) => visible(pt, 40))) return;
      const col = st.intensity >= 0.8 ? '248,113,113' : st.intensity >= 0.55 ? '192,132,252' : '147,197,253';
      if (env.weatherMode === 'forecast' && st.forecast.length) {
        const pts = [{ x: c.x, y: c.y, u: (st.uncertaintyNm || 0) * pxPerNmWx },
          ...st.forecast.map((f) => { const p = geoToPixel(f.lat, f.lon, w, h); return { x: p.x, y: p.y, u: f.uncertaintyNm * pxPerNmWx, days: f.days }; })];
        // 予報円錐（中心線の両側へ不確実さ分だけ広げる）
        const left = [], right = [];
        pts.forEach((p, i) => {
          const q = pts[Math.min(pts.length - 1, i + 1)], prev = pts[Math.max(0, i - 1)];
          const dx = q.x - prev.x, dy = q.y - prev.y, len = Math.hypot(dx, dy) || 1;
          left.push([p.x - dy / len * p.u, p.y + dx / len * p.u]);
          right.push([p.x + dy / len * p.u, p.y - dx / len * p.u]);
        });
        ctx.fillStyle = `rgba(${col},0.13)`;
        ctx.beginPath();
        left.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(${col},0.75)`; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke(); ctx.setLineDash([]);
        pts.slice(1).forEach((p) => {
          ctx.strokeStyle = `rgba(${col},0.9)`; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(5, Math.min(26, p.u)), 0, Math.PI * 2); ctx.stroke();
          deferredLabels.unshift(() => {
            ctx.save(); ctx.font = 'bold 8.5px sans-serif';
            const label = `+${p.days}日`;
            if (tryPlaceLabel(ctx, label, p.x + 6, p.y - 6, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
              fillHaloText(ctx, label, p.x + 6, p.y - 6, `rgba(${col},0.95)`);
            }
            ctx.restore();
          });
        });
      }
      // 強度グラデーション＋暴風域の輪
      if (typeof ctx.createRadialGradient === 'function') {
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rPx);
        g.addColorStop(0, `rgba(${col},${(0.20 * st.intensity + 0.05).toFixed(3)})`);
        g.addColorStop(0.6, `rgba(${col},${(0.10 * st.intensity).toFixed(3)})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = `rgba(${col},0.85)`; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      // 雲の帯（2026-12-26）: 螺旋腕を太い帯として描き、中心ほど太く濃く、
      // 外側ほど細く薄くする。白寄りで勢力が強いほど色味が立ち、濃さ上限で
      // 拠点名・艦隊ラベル（後描き）を埋めない。北半球は反時計回り・南半球は時計回り。
      const cloud = stormCloudSpec(st.intensity);
      const dir = st.lat >= 0 ? -1 : 1;
      const rot = dir * phase * Math.PI * 2 / 30;
      const cloudRgb = cloud.rgb.join(',');
      const segs = 16;
      for (let arm = 0; arm < cloud.arms; arm++) {
        let prev = null;
        for (let k = 0; k <= segs; k++) {
          const t = k / segs, ang = rot + arm * (Math.PI * 2 / cloud.arms) + dir * t * 4.4;
          const rr = 3 + t * rPx * 0.82;
          const pt = { x: c.x + Math.cos(ang) * rr, y: c.y + Math.sin(ang) * rr * 0.86 };
          if (prev) {
            const tm = (t + (k - 1) / segs) / 2;
            ctx.strokeStyle = `rgba(${cloudRgb},${(cloud.alphaCap * (1 - tm * 0.72)).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.6, rPx * cloud.widthMul * (1 - tm * 0.78));
            ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
          }
          prev = pt;
        }
      }
      if (cloud.eye) {
        // 眼: 暗い中心＋白輪（強い台風・強いサイクロン以上）
        const eyeR = Math.max(3.5, Math.min(9, rPx * 0.10));
        ctx.fillStyle = 'rgba(8,20,34,0.78)';
        ctx.beginPath(); ctx.arc(c.x, c.y, eyeR, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = Math.max(1.6, eyeR * 0.42);
        ctx.beginPath(); ctx.arc(c.x, c.y, eyeR + ctx.lineWidth * 0.5, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.arc(c.x, c.y, 3, 0, Math.PI * 2); ctx.fill();
      }
      const label = `${st.label} ${st.classLabel}${st.precision < 1 ? '（概略位置）' : ''}`;
      deferredLabels.unshift(() => {
        ctx.save(); ctx.font = 'bold 9px sans-serif';
        const tw = ctx.measureText(label).width;
        for (const [lx, ly] of [[c.x - tw / 2, c.y - rPx - 6], [c.x - tw / 2, c.y + rPx + 13], [c.x + rPx * 0.5, c.y], [c.x - rPx * 0.5 - tw, c.y]]) {
          if (tryPlaceLabel(ctx, label, lx, ly, 'bold 9px sans-serif', w, h, occupied, 12, 2, 8)) {
            fillHaloText(ctx, label, lx, ly, `rgba(${col},0.97)`);
            break;
          }
        }
        ctx.restore();
      });
    });
    ctx.restore();
  }


  // 情報レイヤー第1段階（2026-12-25）: 補給到達範囲。自軍・同盟拠点中心の
  // 到達率帯リング＋淡い面（拠点中心の模式で連続量ではない）。敵・中立には
  // 面も数値も出さない。辺色分け（原因）と孤立バッジは従来どおり残る。
  function drawLayerSupplyArrival(env) {
    const { ctx, w, h, state, logi, bases, playerSide, selType, selId, s, layers, pxPerNmLayer, occupied, deferredLabels, supplyArrival } = env;
    if (supplyLayerMode(layers) !== 'arrival') return;
    const arrival = supplyArrival; // 敵推定帯は自軍到達率が無くても偵察記録だけで出せる
    const friendly = (owner) => owner === playerSide || Boolean(logi?.isAlliedFaction?.(owner, playerSide));
    const entries = [];
    bases.forEach((b) => {
      if (!friendly(b.owner)) return; // 敵・中立の到達率は出さない（情報公開）
      const rate = arrival?.byBase?.[b.id]?.rate;
      if (!Number.isFinite(rate)) return;
      const p = geoToPixel(b.lat, b.lon, w, h);
      const rNm = b.tier === 1 ? 300 : b.tier === 2 ? 220 : 150;
      entries.push({ b, p, rate, band: arrivalBandOf(rate), rNm });
    });
    const sources = entries.map(({ b, p, band, rNm }) => {
      const weight = [0, 0, 0, 0]; weight[band] = 1;
      return { x: p.x, y: p.y, lat: b.lat, r: rNm * pxPerNmLayer * 1.12, w: weight };
    });
    const sig = [playerSide, entries.map((e) => `${e.b.id}:${e.band}:${e.b.lat},${e.b.lon}`).join(',')].join('|');
    if (entries.length) drawFieldLayer(env, 'supplyArrival', sig, (gw, gh, cell) => {
      const fields = accumulateField(sources, 4, gw, gh, cell);
      const THR = 0.041; // 単独源の輪郭が帯半径に一致する閾値（核半径1.12倍、勢力圏と同じ校正）
      const canvas = rasterizeField(gw, gh, (idx) => {
        let best = -1, bestV = 0;
        for (let c = 0; c < 4; c++) if (fields[c][idx] > bestV) { bestV = fields[c][idx]; best = c; }
        if (best < 0 || bestV <= THR) return null;
        const rgb = ARRIVAL_BANDS[best].rgb;
        return [rgb[0], rgb[1], rgb[2], (0.10 + 0.20 * Math.min(1, (bestV - THR) / 0.9)) * 255];
      });
      return canvas ? { canvas, contours: [] } : null;
    }, () => {
      ctx.save();
      entries.forEach(({ b, p, band, rNm }) => {
        const r = rNm * pxPerNmLayer;
        if (p.x + r * 1.7 < -20 || p.x - r * 1.7 > w + 20 || p.y + r < -20 || p.y - r > h + 20) return;
        const rgb = ARRIVAL_BANDS[band].rgb;
        traceRing(ctx, p, r, b.lat);
        ctx.fillStyle = `rgba(${rgb.join(',')},0.12)`; ctx.fill();
      });
      ctx.restore();
    }, null);
    // リング主体: 拠点ごとの帯半径を輪で示し、面の重なりは「厚い方向」の目安に留める
    ctx.save();
    entries.forEach(({ b, p, band, rNm }) => {
      const r = rNm * pxPerNmLayer;
      if (r < 5 || p.x + r * 1.7 < -20 || p.x - r * 1.7 > w + 20 || p.y + r < -20 || p.y - r > h + 20) return;
      // tier3拠点はマーカー・名前と同じLODで薄れる（名前の無いリングだけ残さない。監査2026-12-25）
      const alpha = (b.tier || 2) >= 3 && !(selType === 'base' && selId === b.id) ? tier3Alpha(s) : 1;
      if (alpha <= 0.05) return;
      const rgb = ARRIVAL_BANDS[band].rgb;
      traceRing(ctx, p, r, b.lat);
      ctx.strokeStyle = `rgba(${rgb.join(',')},${(0.55 * alpha).toFixed(3)})`; ctx.lineWidth = 1.2; ctx.stroke();
    });
    ctx.restore();
    // ラベルは遅延配置（prio2）で到達率<60%と選択中拠点だけ。置けなければ消える
    entries.forEach(({ b, p, rate, band }) => {
      const isSel = selType === 'base' && selId === b.id;
      if (!(rate < 0.6 || isSel)) return;
      if ((b.tier || 2) >= 3 && !isSel && tier3Alpha(s) <= 0.2) return; // 名前の消える倍率では値だけ残さない
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
      const label = `到達率${Math.round(rate * 100)}%`;
      const rgb = ARRIVAL_BANDS[band].rgb;
      const place = () => {
        ctx.font = 'bold 8.5px sans-serif';
        const tw = ctx.measureText(label).width;
        const cands = [[p.x - tw / 2, p.y + 18], [p.x - tw / 2, p.y - 14],
          [p.x + 12, p.y + 3], [p.x - tw - 12, p.y + 3],
          [p.x - tw / 2, p.y + 30], [p.x - tw / 2, p.y - 26],
          [p.x + 12, p.y + 16], [p.x - tw - 12, p.y + 16]];
        for (const [lx, ly] of cands) {
          if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
            fillHaloText(ctx, label, lx, ly, `rgba(${rgb.join(',')},0.97)`);
            return;
          }
        }
      };
      place.prio = isSel ? 1 : 2; // 選択中は地理ラベルより先に確保する
      deferredLabels.push(place);
    });
    // 第3段階: 敵補給推定帯。偵察記録の帯だけを使い、破線リング＋帯ラベルで
    // 自軍・同盟の実線＋到達率%と区別する。未索敵・中立・失効には出さない。
    const curTurn = state?.currentTurn || 1;
    ctx.save();
    bases.forEach((b) => {
      const est = enemyEstimateSnap(logi, b, playerSide, curTurn, friendly, 'supply');
      if (!est || !Number.isInteger(est.snap.estSupplyBand)
        || est.snap.estSupplyBand < 0 || est.snap.estSupplyBand > 3) return;
      const band = est.snap.estSupplyBand;
      const p = geoToPixel(b.lat, b.lon, w, h);
      const rNm = b.tier === 1 ? 170 : b.tier === 2 ? 130 : 90;
      const r = Math.max(8, rNm * pxPerNmLayer);
      if (p.x + r * 1.7 < -30 || p.x - r * 1.7 > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
      const isSel = selType === 'base' && selId === b.id;
      const alpha = ((b.tier || 2) >= 3 && !isSel ? tier3Alpha(s) : 1)
        * (0.4 + 0.6 * (logi?.intelFreshnessWeight ? logi.intelFreshnessWeight(est.age) : 1));
      if (alpha <= 0.05) return;
      const rgb = ARRIVAL_BANDS[band].rgb;
      traceRing(ctx, p, r, b.lat);
      ctx.fillStyle = `rgba(${rgb.join(',')},${(0.05 * alpha).toFixed(3)})`; ctx.fill();
      ctx.strokeStyle = `rgba(${rgb.join(',')},${(0.75 * alpha).toFixed(3)})`;
      ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
      // ラベルは不足以下と選択中だけ。範囲表示（3〜5ターン）では悪い側の端が
      // 不足へ届く場合（帯1の「充足〜不足」）も文字を出す（監査2026-12-25）
      if (!(band + (est.age >= 3 ? 1 : 0) >= 2 || isSel)) return;
      if ((b.tier || 2) >= 3 && !isSel && tier3Alpha(s) <= 0.2) return;
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
      const label = `補給推定：${estimateRangeLabel(SUPPLY_EST_LABELS, band, est.age, false)}`;
      const place = () => {
        ctx.font = 'bold 8.5px sans-serif';
        const tw = ctx.measureText(label).width;
        const cands = [[p.x - tw / 2, p.y + 18], [p.x - tw / 2, p.y - 14],
          [p.x + 12, p.y + 3], [p.x - tw - 12, p.y + 3],
          [p.x - tw / 2, p.y + 30], [p.x - tw / 2, p.y - 26]];
        for (const [lx, ly] of cands) {
          if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
            fillHaloText(ctx, label, lx, ly, `rgba(${rgb.join(',')},0.97)`);
            return;
          }
        }
      };
      place.prio = isSel ? 1 : 2;
      deferredLabels.push(place);
    });
    ctx.restore();
  }

  // 情報レイヤー第2段階（2026-12-25）: 情報鮮度。敵・中立拠点と海域について
  // 「最後に確認してからの経過」だけを帯で示し、推定値そのものは出さない。
  // 自軍・同盟は常に正確なので出さない（色が付く＝他国情報の古さ）。
  function drawLayerIntelFreshness(env) {
    const { ctx, w, h, state, logi, bases, allFleets, zones, seaFleets, playerSide, eraYear, eraMonth, selType, selId, s, layers, pxPerNmLayer, occupied, deferredLabels } = env;
    if (reconLayerMode(layers) !== 'freshness') return;
    const curTurn = state?.currentTurn || 1;
    const friendly = (owner) => owner === playerSide || Boolean(logi?.isAlliedFaction?.(owner, playerSide));
    const ageOf = (snap) => (snap?.everInspected
      ? (logi?.intelAgeTurns ? logi.intelAgeTurns(snap.lastTurn, curTurn) : Math.max(0, curTurn - (snap.lastTurn || curTurn)))
      : Infinity);
    // 索敵源と圏内判定は偵察記録更新・索敵圏表示と同じ平時／交戦半径を使う
    // （平時に交戦半径で「確認済み」と断定しない。監査2026-12-25）
    const reconSrc = [];
    bases.forEach((b) => { if (friendly(b.owner)) reconSrc.push({ lat: b.lat, lon: b.lon, airbaseLv: b.airbaseLv || 1, kind: 'base' }); });
    allFleets.forEach((f) => {
      if (friendly(f.owner) && (f.ships || []).some((sh) => !sh.sunk)) reconSrc.push({ lat: f.lat, lon: f.lon, kind: 'fleet' });
    });
    const coveredAt = (lat, lon, war) => Boolean(logi?.calcNauticalMiles)
      && reconSrc.some((src) => logi.calcNauticalMiles(src.lat, src.lon, lat, lon)
        <= (src.kind === 'base' ? Math.max(RECON_RANGE.baseMin, src.airbaseLv * (war ? RECON_RANGE.baseBonusWar : RECON_RANGE.baseBonusPeace))
          : (war ? RECON_RANGE.fleetWar : RECON_RANGE.fleetPeace)));
    const anyWar = bases.some((b) => !friendly(b.owner) && b.owner !== 'NEUTRAL'
      && logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth));
    const queueAgeLabel = (p, age, r) => {
      if (!(age >= 3) || !Number.isFinite(age)) return; // 古い帯だけ（不明は斜線で示す）
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
      // 推定値そのものは出していないため「最終確認」と呼ぶ（監査2026-12-25）
      const label = age > 5 ? `失効（最終確認${Math.round(age)}ターン前）` : `最終確認${Math.round(age)}ターン前`;
      const rgb = FRESHNESS_BANDS[freshnessBandOf(age)].rgb;
      const place = () => {
        ctx.font = 'bold 8.5px sans-serif';
        const tw = ctx.measureText(label).width;
        const cands = [[p.x - tw / 2, p.y - Math.min(r, 40) - 4], [p.x - tw / 2, p.y + Math.min(r, 40) + 14],
          [p.x + 12, p.y + 3], [p.x - tw - 12, p.y + 3]];
        for (const [lx, ly] of cands) {
          if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
            fillHaloText(ctx, label, lx, ly, `rgba(${rgb.join(',')},0.97)`);
            return;
          }
        }
      };
      place.prio = 2;
      deferredLabels.push(place);
    };
    // 海域の経過材料は先に集約し、海域ごとに全拠点・全艦隊を走査しない（監査2026-12-25）
    const zoneBaseAge = new Map(), zoneContact = new Set(), fleetGhosts = [];
    bases.forEach((b) => {
      if (friendly(b.owner) || b.owner === 'NEUTRAL' || !b.zoneId) return;
      const age = ageOf(b.intel?.[playerSide]);
      if (age < (zoneBaseAge.get(b.zoneId) ?? Infinity)) zoneBaseAge.set(b.zoneId, age);
    });
    seaFleets.forEach((f) => { if (!friendly(f.owner) && f.strategicZoneId) zoneContact.add(f.strategicZoneId); }); // 現在接触中（可視艦隊のみ）
    allFleets.forEach((f) => {
      if (friendly(f.owner) || f.dockedBaseId) return;
      const intel = f.intel?.[playerSide];
      if (!intel?.everSpotted || typeof intel.lastLat !== 'number') return;
      const age = logi?.intelAgeTurns ? logi.intelAgeTurns(intel.lastTurn, curTurn) : Math.max(0, curTurn - (intel.lastTurn || curTurn));
      fleetGhosts.push({ lat: intel.lastLat, lon: intel.lastLon, age });
    });
    const hatchCircles = []; // 不明・失効の斜線は最後に一括で引く（毎フレームの個別stroke削減）
    ctx.save();
    zones.forEach((z) => {
      const p = geoToPixel(z.lat, z.lon, w, h);
      const r = Math.max(14, (z.radiusNm || 0) * pxPerNmLayer);
      if (p.x + r < -30 || p.x - r > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
      let age = (coveredAt(z.lat, z.lon, anyWar) || zoneContact.has(z.id)) ? 0 : (zoneBaseAge.get(z.id) ?? Infinity);
      if (age > 0 && logi?.calcNauticalMiles) {
        fleetGhosts.forEach((g) => {
          if (g.age < age && logi.calcNauticalMiles(g.lat, g.lon, z.lat, z.lon) <= (z.radiusNm || 0) * 1.2) age = g.age;
        });
      }
      const band = freshnessBandOf(age);
      const rgb = FRESHNESS_BANDS[band].rgb;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb.join(',')},0.05)`; ctx.fill();
      ctx.strokeStyle = `rgba(${rgb.join(',')},0.5)`; ctx.lineWidth = 1.1; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
      if (band === 3) hatchCircles.push({ p, r, lat: z.lat, zone: true, inland: INLAND_ZONE_IDS.has(z.id) });
      if (lodAlpha(s, 4) > 0.01) queueAgeLabel(p, age, r);
    });
    // 敵拠点: 偵察記録の鮮度リング（推定値そのものは出さない）。
    // 中立拠点は軍事偵察の対象外で記録が更新されないため対象から外す（永久に灰にしない。監査2026-12-25）。
    // 現在索敵圏内なら記録更新を待たず確認済みとして扱い、海域側と読みを揃える。
    bases.forEach((b) => {
      if (friendly(b.owner) || b.owner === 'NEUTRAL') return;
      const p = geoToPixel(b.lat, b.lon, w, h);
      const rNm = b.tier === 1 ? 170 : b.tier === 2 ? 130 : 90;
      const r = Math.max(8, rNm * pxPerNmLayer);
      if (p.x + r * 1.7 < -30 || p.x - r * 1.7 > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
      const alpha = (b.tier || 2) >= 3 && !(selType === 'base' && selId === b.id) ? tier3Alpha(s) : 1;
      if (alpha <= 0.05) return;
      const war = Boolean(logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth));
      const age = coveredAt(b.lat, b.lon, war) ? 0 : ageOf(b.intel?.[playerSide]);
      const band = freshnessBandOf(age);
      const rgb = FRESHNESS_BANDS[band].rgb;
      traceRing(ctx, p, r, b.lat);
      ctx.fillStyle = `rgba(${rgb.join(',')},${(0.06 * alpha).toFixed(3)})`; ctx.fill();
      ctx.strokeStyle = `rgba(${rgb.join(',')},${(0.6 * alpha).toFixed(3)})`; ctx.lineWidth = 1.2; ctx.stroke();
      if (band === 3) hatchCircles.push({ p, r, lat: b.lat });
      if (alpha > 0.2) queueAgeLabel(p, age, r);
    });
    // 斜線（制海「情報不足」と同じ作法）: 円を1つのクリップにまとめ画面内だけ引く。
    // 海域の斜線は海（内陸戦区は陸）クリップ内だけにし、陸地へはみ出させない
    // （第3段階で既知残課題を是正。制海レイヤーと同じ作法）。
    if (hatchCircles.length) {
      const drawHatchGroup = (circles, clipFn) => {
        if (!circles.length) return;
        ctx.save();
        if (clipFn) clipFn();
        if (typeof global.Path2D === 'function' && typeof ctx.clip === 'function') {
          const clip = new global.Path2D();
          circles.forEach(({ p, r, lat, zone }) => {
            const rx = zone ? r : r * ringXScale(lat);
            for (let i = 0; i <= 24; i++) {
              const t = i / 24 * Math.PI * 2, cx = p.x + Math.cos(t) * rx, cy = p.y + Math.sin(t) * r;
              if (i === 0) clip.moveTo(cx, cy); else clip.lineTo(cx, cy);
            }
            clip.closePath();
          });
          ctx.clip(clip);
          ctx.strokeStyle = 'rgba(226,232,240,0.20)'; ctx.lineWidth = 1;
          ctx.beginPath();
          for (let d = -h; d < w + h; d += 9) { ctx.moveTo(d, h); ctx.lineTo(d + h, 0); }
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(226,232,240,0.20)'; ctx.lineWidth = 1;
          circles.forEach(({ p, r, lat, zone }) => {
            ctx.save();
            if (typeof ctx.clip === 'function') { if (zone) { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); } else traceRing(ctx, p, r, lat); ctx.clip(); }
            ctx.beginPath();
            for (let d = -r * 2; d < r * 2; d += 9) { ctx.moveTo(p.x + d, p.y + r); ctx.lineTo(p.x + d + r, p.y - r); }
            ctx.stroke();
            ctx.restore();
          });
        }
        ctx.restore();
      };
      drawHatchGroup(hatchCircles.filter((c) => c.zone && !c.inland), () => clipToSea(ctx, w, h));
      drawHatchGroup(hatchCircles.filter((c) => c.zone && c.inland), () => clipToLand(ctx, w, h));
      drawHatchGroup(hatchCircles.filter((c) => !c.zone), null);
    }
    ctx.restore();
  }


  function drawLayerInfoAndRecon(env) {
    const { ctx, w, h, state, logi, bases, allFleets, zones, playerSide, eraYear, eraMonth, selType, selId, s, seaFleets, layers, pxPerNmLayer, occupied, deferredLabels } = env;
    // 3.5 情報レイヤー（勢力圏・航空行動半径・制海権・索敵圏）
    // B案質感刷新第4段階（4a）: 円の重ね塗りを場の統合＋等値線へ置き換えた。
    // 核の半径は表示半径の1.08〜1.15倍、閾値は単独源の輪郭が表示半径に一致するよう校正
    // （(1-(1/k)^2)^2 = 閾値）。複数源が重なる鞍部では輪郭がわずかに外へ膨らむのが
    // メタボールの性質で、勢力の拮抗・索敵の重なりとして読める範囲に抑えている。
    const CLASS_KEYS = ['self', 'ally', 'enemy', 'neutral'];
    if (layers.control) {
      const sources = [], fallback = [];
      bases.forEach((b) => {
        if (!b.owner) return; // 中立拠点（ディリ等）も中立色で塗る
        const p = geoToPixel(b.lat, b.lon, w, h);
        const rNm = b.tier === 1 ? 420 : b.tier === 2 ? 300 : 200;
        const cls = resolveDiplomaticClass(b.owner, playerSide, eraYear, eraMonth);
        const weight = [0, 0, 0, 0]; weight[CLASS_KEYS.indexOf(cls)] = 1;
        sources.push({ x: p.x, y: p.y, lat: b.lat, r: rNm * pxPerNmLayer * 1.12, w: weight });
        fallback.push({ p, r: rNm * pxPerNmLayer, col: resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth) });
      });
      const sig = [playerSide, bases.map((b) => `${b.id}:${resolveDiplomaticClass(b.owner, playerSide, eraYear, eraMonth)}:${b.tier || 2}:${b.lat},${b.lon}`).join(',')].join('|'); // 外交区分・座標の変化で作り直す（年月だけでは作り直さない）
      drawFieldLayer(env, 'control', sig, (gw, gh, cell) => {
        const fields = accumulateField(sources, 4, gw, gh, cell);
        const THR = 0.041; // 単独源の輪郭が tier半径に一致する閾値（核半径1.12倍）
        const winner = new Int16Array(gw * gh), strength = new Float32Array(gw * gh);
        for (let idx = 0; idx < gw * gh; idx++) {
          let best = -1, bestV = 0;
          for (let c = 0; c < 4; c++) if (fields[c][idx] > bestV) { bestV = fields[c][idx]; best = c; }
          winner[idx] = best; strength[idx] = bestV;
        }
        const canvas = rasterizeField(gw, gh, (idx) => {
          const k = winner[idx];
          if (k < 0 || strength[idx] <= THR) return null;
          const rgb = DIPLOMATIC_PALETTE[CLASS_KEYS[k]];
          const alpha = (0.10 + 0.22 * Math.min(1, (strength[idx] - THR) / 0.9)) * 255;
          return [rgb[0], rgb[1], rgb[2], alpha];
        });
        if (!canvas) return null;
        const contours = [];
        // 外縁（強さ=閾値）は勝者区分の線種で、区分境界（自区分−他区分最大=0）も同じ線種で引く
        const outer = contourSegments(strength, gw, gh, THR, null, 0, (i, j) => {
          // セル四隅で最も強い勝者の区分で線種を決める（角が無勢力でも誤分類しない）
          let best = 0, bestV = -1;
          [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].forEach(([x, y]) => {
            const idx = y * gw + x;
            if (winner[idx] >= 0 && strength[idx] > bestV) { bestV = strength[idx]; best = winner[idx]; }
          });
          return CLASS_KEYS[best];
        }, cell);
        CLASS_KEYS.forEach((key, k) => {
          const g = new Float32Array(gw * gh);
          for (let idx = 0; idx < gw * gh; idx++) {
            let other = 0;
            for (let c = 0; c < 4; c++) if (c !== k && fields[c][idx] > other) other = fields[c][idx];
            g[idx] = fields[k][idx] - other;
          }
          const rgb = DIPLOMATIC_PALETTE[key].map((v) => Math.round(v + (255 - v) * 0.38)); // 白へ寄せて色相を保つ
          // 区分境界はペアごとに1回だけ引く（相手区分の番号が大きい側だけが担当し、二重描画を防ぐ）
          const boundary = contourSegments(g, gw, gh, 0, fields[k], THR, (i, j) => {
            let other = -1, otherV = -1;
            for (let c = 0; c < 4; c++) {
              if (c === k) continue;
              const v = (fields[c][j * gw + i] + fields[c][j * gw + i + 1]
                + fields[c][(j + 1) * gw + i] + fields[c][(j + 1) * gw + i + 1]) / 4;
              if (v > otherV) { otherV = v; other = c; }
            }
            return other > k ? key : null;
          }, cell).get(key) || [];
          contours.push({ stroke: `rgba(${rgb.join(',')},0.95)`, dash: DIPLOMATIC_DASH[key], width: 1.4,
            segments: [...(outer.get(key) || []), ...boundary] });
        });
        return { canvas, contours };
      }, () => {
        ctx.save(); clipToLand(ctx, w, h);
        fallback.forEach(({ p, r, col }) => {
          if (p.x + r < -20 || p.x - r > w + 20 || p.y + r < -20 || p.y - r > h + 20) return;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = col + '38'; ctx.fill();
          ctx.strokeStyle = col + '8c'; ctx.lineWidth = 1.1; ctx.stroke();
        });
        ctx.restore();
      }, () => clipToLand(ctx, w, h)); // 勢力圏は陸地だけに塗り、海と陸地色を混同させない
    }
    if (layers.airRange) {
      const airTypes = global.SolomonAircraft?.AIRCRAFT_TYPES || {};
      const sources = [], fallback = [];
      bases.forEach((b) => {
        if (b.owner !== playerSide || !b.airUnits) return;
        let maxRange = 0;
        Object.entries(b.airUnits).forEach(([k, n]) => { if (n > 0) maxRange = Math.max(maxRange, airTypes[k]?.rangeNm || 0); });
        if (!maxRange) return;
        const p = geoToPixel(b.lat, b.lon, w, h);
        sources.push({ x: p.x, y: p.y, lat: b.lat, r: (maxRange / 2) * pxPerNmLayer * 1.08, w: [1], sig: `${b.id}:${maxRange}` });
        fallback.push({ p, r: (maxRange / 2) * pxPerNmLayer });
      });
      const sig = [playerSide, sources.map((src) => src.sig).join(';')].join('|');
      drawFieldLayer(env, 'airRange', sig, (gw, gh, cell) => {
        const [field] = accumulateField(sources, 1, gw, gh, cell);
        const THR = 0.02; // 単独源の輪郭が行動半径に一致する閾値（核半径1.08倍）
        const canvas = rasterizeField(gw, gh, (idx) => (field[idx] <= THR ? null
          : [125, 211, 252, (0.05 + 0.13 * Math.min(1, field[idx] / 1.6)) * 255]));
        if (!canvas) return null;
        return { canvas, contours: [{ stroke: 'rgba(125,211,252,0.65)', dash: [6, 4], width: 1.2,
          segments: contourSegments(field, gw, gh, THR, null, 0, null, cell) }] };
      }, () => {
        ctx.save();
        fallback.forEach(({ p, r }) => {
          if (p.x + r < -20 || p.x - r > w + 20 || p.y + r < -20 || p.y - r > h + 20) return;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(125,211,252,0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(125,211,252,0.05)'; ctx.fill();
        });
        ctx.restore();
      }, null);
      // 第3段階: 敵航空脅威推定面。偵察記録の推定駐機数帯・飛行場規模概算・
      // 確認済み機種だけを使い、朱色の破線輪郭＋淡い面で自軍の水色半径と区別する。
      // 未索敵・中立・失効・推定駐機0には出さない。
      const curTurnAir = state?.currentTurn || 1;
      const friendlyAir = (owner) => owner === playerSide || Boolean(logi?.isAlliedFaction?.(owner, playerSide));
      const threatEntries = [];
      bases.forEach((b) => {
        const est = enemyEstimateSnap(logi, b, playerSide, curTurnAir, friendlyAir, 'air');
        if (!est) return;
        const keysFresh = logi?.intelAgeTurns
          ? logi.intelAgeTurns(est.snap.observedTurn, curTurnAir) <= 5 : false;
        const level = airThreatLevelOf(est.snap.estAirCount,
          keysFresh ? est.snap.confirmedAirKeys : []);
        if (level < 0) return;
        const estLv = Number.isFinite(est.snap.estAirbaseLv) ? est.snap.estAirbaseLv : 0;
        let rNm = estLv >= 5 ? 340 : estLv >= 3.5 ? 260 : estLv >= 1.5 ? 190 : 140;
        const knownRange = Math.max(0, ...(keysFresh && Array.isArray(est.snap.confirmedAirKeys)
          ? est.snap.confirmedAirKeys : [])
          .map((k) => (typeof k === 'string' && Number.isFinite(airTypes[k]?.rangeNm)
            ? airTypes[k].rangeNm : 0)));
        if (knownRange > 0) rNm = Math.max(120, Math.min(450, knownRange / 2));
        threatEntries.push({ b, p: geoToPixel(b.lat, b.lon, w, h), level, age: est.age, rNm });
      });
      if (threatEntries.length) {
        const tSources = threatEntries.map(({ b, p, level, age, rNm }) => {
          const weight = [0, 0, 0, 0]; weight[level] = 0.45 + 0.55
            * (logi?.intelFreshnessWeight ? logi.intelFreshnessWeight(age) : 1);
          return { x: p.x, y: p.y, lat: b.lat, r: rNm * pxPerNmLayer * 1.08, w: weight };
        });
        const tSig = [playerSide, threatEntries
          .map((e) => `${e.b.id}:${e.level}:${e.age}:${e.rNm}`).join(',')].join('|');
        const THREAT_RGB = [[251, 191, 36], [251, 146, 60], [248, 113, 113], [220, 38, 38]];
        drawFieldLayer(env, 'enemyAirThreat', tSig, (gw, gh, cell) => {
          const fields = accumulateField(tSources, 4, gw, gh, cell);
          const THR = 0.02;
          const canvas = rasterizeField(gw, gh, (idx) => {
            let best = -1, bestV = 0;
            for (let c = 0; c < 4; c++) if (fields[c][idx] > bestV) { bestV = fields[c][idx]; best = c; }
            if (best < 0 || bestV <= THR) return null;
            const rgb = THREAT_RGB[best];
            return [rgb[0], rgb[1], rgb[2], (0.05 + 0.16 * Math.min(1, fields[best][idx] / 1.2)) * 255];
          });
          if (!canvas) return null;
          return { canvas, contours: [{ stroke: 'rgba(248,113,113,0.7)', dash: [6, 4], width: 1.2,
            segments: contourSegments(
              Float32Array.from({ length: gw * gh }, (_, idx) =>
                Math.max(fields[0][idx], fields[1][idx], fields[2][idx], fields[3][idx])),
              gw, gh, THR, null, 0, null, cell) }] };
        }, () => {
          ctx.save();
          threatEntries.forEach(({ p, level, age, rNm }) => {
            const r = rNm * pxPerNmLayer;
            if (p.x + r < -20 || p.x - r > w + 20 || p.y + r < -20 || p.y - r > h + 20) return;
            const rgb = THREAT_RGB[level];
            const alpha = 0.4 + 0.6 * (logi?.intelFreshnessWeight ? logi.intelFreshnessWeight(age) : 1);
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb.join(',')},${(0.07 * alpha).toFixed(3)})`; ctx.fill();
            ctx.strokeStyle = `rgba(${rgb.join(',')},${(0.65 * alpha).toFixed(3)})`;
            ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
          });
          ctx.restore();
        }, null);
        threatEntries.forEach(({ b, p, level, age }) => {
          const isSel = selType === 'base' && selId === b.id;
          // ラベルは中以上と選択中だけ。範囲表示では悪い側の端が中へ届く場合
          // （小の「小〜中」）も文字を出す（監査2026-12-25）
          if (!(level + (age >= 3 ? 1 : 0) >= 1 || isSel)) return;
          if ((b.tier || 2) >= 3 && !isSel && tier3Alpha(s) <= 0.2) return;
          if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
          const label = `航空脅威推定：${estimateRangeLabel(AIR_THREAT_LABELS, level, age, false)}`;
          const rgb = THREAT_RGB[level];
          const place = () => {
            ctx.font = 'bold 8.5px sans-serif';
            const tw = ctx.measureText(label).width;
            const cands = [[p.x - tw / 2, p.y - 16], [p.x - tw / 2, p.y + 22],
              [p.x + 12, p.y - 8], [p.x - tw - 12, p.y - 8],
              [p.x - tw / 2, p.y - 28], [p.x - tw / 2, p.y + 34]];
            for (const [lx, ly] of cands) {
              if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
                fillHaloText(ctx, label, lx, ly, `rgba(${rgb.join(',')},0.97)`);
                return;
              }
            }
          };
          place.prio = isSel ? 1 : 2;
          deferredLabels.push(place);
        });
      }
    }

    if (layers.seaControl) {
      // 勢力計算を先行させ、無勢力ゾーンでは場の構築自体を走らせない。
      // 海ゾーンは海クリップ、内陸戦区は例外として別レイヤー。ラベルはクリップ外で描く。
      const seaEntries = [], inlandEntries = [];
      // 情報公開範囲（2026-12-22）: 敵入力は索敵・偵察で確認した推定のみ。
      // 現在接触中は精度に応じた推定隻数、接触喪失後は最終確認位置×鮮度重み、
      // 敵飛行場は拠点偵察の概算×鮮度重み。未索敵の敵艦隊・飛行場規模は集計に入れない。
      const curTurn = state?.currentTurn || 1;
      const friendlyOwner = (owner) => owner === playerSide || Boolean(logi?.isAlliedFaction?.(owner, playerSide));
      const warOwner = (owner) => Boolean(logi?.areFactionsAtWar?.(owner, playerSide, eraYear, eraMonth));
      const reconSrc = [];
      bases.forEach((b) => { if (friendlyOwner(b.owner)) reconSrc.push({ lat: b.lat, lon: b.lon, airbaseLv: b.airbaseLv || 1, kind: 'base' }); });
      allFleets.forEach((f) => { if (friendlyOwner(f.owner) && (f.ships || []).some((sh) => !sh.sunk)) reconSrc.push({ lat: f.lat, lon: f.lon, kind: 'fleet' }); });
      const coveredAt = (lat, lon, war) => reconSrc.some((src) => logi.calcNauticalMiles(src.lat, src.lon, lat, lon)
        <= (src.kind === 'base' ? Math.max(RECON_RANGE.baseMin, src.airbaseLv * (war ? RECON_RANGE.baseBonusWar : RECON_RANGE.baseBonusPeace))
          : (war ? RECON_RANGE.fleetWar : RECON_RANGE.fleetPeace)));
      // 接触喪失中の敵艦隊は最終確認位置が属する海域へ鮮度重み付きで計上する
      const ghostByZone = new Map();
      allFleets.forEach((f) => {
        if (friendlyOwner(f.owner) || !warOwner(f.owner) || f.dockedBaseId) return;
        if (seaFleets.some((vf) => vf.id === f.id)) return; // 現在接触中は下で推定計上
        const intel = f.intel?.[playerSide];
        if (!intel?.everSpotted || typeof intel.lastLat !== 'number') return;
        const age = logi.intelAgeTurns ? logi.intelAgeTurns(intel.lastTurn, curTurn) : Math.max(0, curTurn - (intel.lastTurn || curTurn));
        const weight = logi.intelFreshnessWeight ? logi.intelFreshnessWeight(age) : 0;
        if (weight <= 0) return;
        let bestZone = null, bestDist = Infinity;
        zones.forEach((z) => {
          const d = logi.calcNauticalMiles(intel.lastLat, intel.lastLon, z.lat, z.lon);
          if (d <= (z.radiusNm || 0) * 1.2 && d < bestDist) { bestDist = d; bestZone = z; }
        });
        if (!bestZone) return;
        const est = intel.estimatedCount > 0 ? intel.estimatedCount : 4; // 旧記録は規模帯相当の既定値（真値は読まない）
        const cur = ghostByZone.get(bestZone.id) || { power: 0, age: Infinity };
        cur.power += est * weight; cur.age = Math.min(cur.age, age);
        ghostByZone.set(bestZone.id, cur);
      });
      zones.forEach((z) => {
        const p = geoToPixel(z.lat, z.lon, w, h);
        const r = Math.max(14, z.radiusNm * pxPerNmLayer);
        let friend = 0, enemy = 0, enemyAge = Infinity, currentContact = false;
        seaFleets.filter((f) => f.strategicZoneId === z.id).forEach((f) => {
          const alive = (f.ships || []).filter((sh) => !sh.sunk).length;
          if (friendlyOwner(f.owner)) friend += alive;
          else if (warOwner(f.owner)) {
            const rq = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
            const est = fleetDisplayEstimate(f, rq, playerSide, eraYear, curTurn, state);
            enemy += est ? est.count : 4;
            currentContact = true; enemyAge = 0;
          }
        });
        const ghost = ghostByZone.get(z.id);
        if (ghost) { enemy += ghost.power; enemyAge = Math.min(enemyAge, ghost.age); }
        bases.filter((b) => b.zoneId === z.id).forEach((b) => {
          if (friendlyOwner(b.owner)) { if ((b.airbaseLv || 0) > 0) friend += (b.airbaseLv || 0) * 1.5; return; }
          if (!warOwner(b.owner)) return;
          const snap = b.intel?.[playerSide];
          if (!snap?.everInspected || snap.estAirbaseLv == null) return;
          const age = logi.intelAgeTurns ? logi.intelAgeTurns(snap.lastTurn, curTurn) : Math.max(0, curTurn - (snap.lastTurn || curTurn));
          const weight = logi.intelFreshnessWeight ? logi.intelFreshnessWeight(age) : 0;
          if (weight <= 0) return;
          enemy += snap.estAirbaseLv * 1.5 * weight;
          enemyAge = Math.min(enemyAge, age);
        });
        const covered = coveredAt(z.lat, z.lon, true);
        if (!friend && !enemy) return;
        const ratio = friend / Math.max(1, friend + enemy);
        // 確信度: 現在接触・索敵圏内は1、古い情報は鮮度重み、覆えていない海域は薄く「情報不足」
        const confidence = currentContact || covered ? 1
          : enemy > 0 ? Math.max(0.25, logi.intelFreshnessWeight ? logi.intelFreshnessWeight(enemyAge) : 0.25)
          : 0.35;
        const infoUnknown = !covered && !currentContact && enemy <= 0;
        const entry = { z, p, r, ratio, inland: INLAND_ZONE_IDS.has(z.id), confidence, infoUnknown, enemyAge, covered };
        (entry.inland ? inlandEntries : seaEntries).push(entry);
      });
      const seaField = (entries, key, clipFn) => {
        if (!entries.length) return;
        const sources = entries.map(({ z, p, r, ratio, inland, confidence }) => {
          const mul = (inland ? 0.45 : 1) * (confidence ?? 1);
          return { x: p.x, y: p.y, lat: z.lat, r: r * 1.08, w: [(ratio - 0.5) * 2 * mul, mul] };
        });
        const sig = [playerSide,
          entries.map((e) => `${e.z.id}:${e.ratio.toFixed(3)}:${(e.confidence ?? 1).toFixed(2)}:${e.z.lat},${e.z.lon},${e.z.radiusNm || ''}`).join(',')].join('|'); // 比率・座標の変化でのみ作り直す
        drawFieldLayer(env, key, sig, (gw, gh, cell) => {
          const [signedF, weightF] = accumulateField(sources, 2, gw, gh, cell);
          const signed = new Float32Array(gw * gh);
          const canvas = rasterizeField(gw, gh, (idx) => {
            const cover = Math.min(1, weightF[idx] / 0.35);
            if (weightF[idx] <= 0.02) { signed[idx] = 0; return null; } // 色は海域の名目半径付近で切る
            const v = Math.max(-1, Math.min(1, signedF[idx] / Math.max(weightF[idx], 0.35)));
            signed[idx] = v;
            const rgb = v >= 0 ? DIPLOMATIC_PALETTE.self : DIPLOMATIC_PALETTE.enemy;
            const alpha = cover * Math.pow(Math.abs(v), 0.6) * 0.62 * 255;
            return [rgb[0], rgb[1], rgb[2], alpha];
          });
          if (!canvas) return null;
          // 拮抗線（優勢が入れ替わる境目）だけ白破線で引く。海域ごとの円の縁は出さない
          return { canvas, contours: [{ stroke: 'rgba(240,246,252,0.9)', dash: [7, 5], width: 1.3,
            segments: contourSegments(signed, gw, gh, 0, weightF, 0.12, null, cell) }] };
        }, () => {
          ctx.save(); if (clipFn) clipFn();
          entries.forEach(({ p, r, ratio, inland, confidence }) => {
            const rgb = ratio >= 0.65 ? DIPLOMATIC_PALETTE.self : ratio <= 0.35 ? DIPLOMATIC_PALETTE.enemy : DIPLOMATIC_PALETTE.neutral;
            const alpha = (0.08 + Math.abs(ratio - 0.5) * 0.35) * (inland ? 0.45 : 1) * (confidence ?? 1);
            ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb.join(',')},${alpha.toFixed(2)})`; ctx.fill();
            ctx.strokeStyle = `rgba(${rgb.join(',')},0.55)`; ctx.lineWidth = 1.1; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
          });
          ctx.restore();
        }, clipFn);
      };
      seaField(seaEntries, 'seaControl', () => clipToSea(ctx, w, h));
      seaField(inlandEntries, 'seaControlInland', () => clipToLand(ctx, w, h)); // 内陸戦区は陸地だけに塗り、海の制海色と重ねない
      // 情報不足の海域は斜線で示し、「敵がいない」と「分からない」を混同させない
      [...seaEntries, ...inlandEntries].filter((e) => e.infoUnknown).forEach(({ p, r, inland }) => {
        if (p.x + r < -30 || p.x - r > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
        ctx.save();
        if (inland) clipToLand(ctx, w, h); else clipToSea(ctx, w, h);
        if (typeof global.Path2D === 'function') {
          const circle = new global.Path2D();
          for (let i = 0; i <= 24; i++) {
            const t = i / 24 * Math.PI * 2, cx = p.x + Math.cos(t) * r, cy = p.y + Math.sin(t) * r;
            if (i === 0) circle.moveTo(cx, cy); else circle.lineTo(cx, cy);
          }
          circle.closePath(); ctx.clip(circle);
        }
        ctx.strokeStyle = 'rgba(226,232,240,0.20)'; ctx.lineWidth = 1;
        for (let d = -r * 2; d < r * 2; d += 9) {
          ctx.beginPath(); ctx.moveTo(p.x + d, p.y + r); ctx.lineTo(p.x + d + r, p.y - r); ctx.stroke();
        }
        ctx.restore();
      });
      if (lodAlpha(s, 4) > 0.01) [...seaEntries, ...inlandEntries].forEach(({ p, r, ratio, inland, confidence, infoUnknown, enemyAge, covered }) => {
        if (p.x + r < -30 || p.x - r > w + 30 || p.y + r < -30 || p.y - r > h + 30) return;
        const baseLabel = inland
          ? (ratio >= 0.65 ? '優勢' : ratio <= 0.35 ? '敵優勢' : '拮抗')
          : (ratio >= 0.65 ? '制海優勢' : ratio <= 0.35 ? '敵優勢' : '拮抗');
        const label = infoUnknown ? '情報不足'
          : enemyAge > 0 && Number.isFinite(enemyAge) ? `${baseLabel}（推定・${Math.round(enemyAge)}ターン前）`
          : covered && ratio >= 0.65 && !inland ? '制海優勢（確認済み）' : baseLabel;
        const rgb = infoUnknown ? DIPLOMATIC_PALETTE.neutral
          : ratio >= 0.65 ? DIPLOMATIC_PALETTE.self : ratio <= 0.35 ? DIPLOMATIC_PALETTE.enemy : DIPLOMATIC_PALETTE.neutral;
        ctx.font = 'bold 8.5px sans-serif';
        const lx = p.x - ctx.measureText(label).width / 2, ly = p.y - r + 12;
        const color = `rgba(${rgb.join(',')},${(0.95 * lodAlpha(s, 4) * Math.max(0.45, confidence ?? 1)).toFixed(3)})`;
        // 制海ラベルは遅延配置（2026-12-24）: 拠点名・艦隊名を先取りしない。置けなければ消える
        const placeSeaLabel = () => {
          if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) {
            fillHaloText(ctx, label, lx, ly, color);
          }
        };
        placeSeaLabel.prio = 2;
        deferredLabels.push(placeSeaLabel);
      });
    }

    if (reconLayerMode(layers) === 'range') {
      // 可視判定は対象艦隊の所有者毎に交戦半径が変わる。平時半径を濃い面で、
      // 交戦相手にだけ届く拡大分を外側の薄い帯として別レイヤーで描き過大表示を防ぐ。
      // 索敵圏は「覆えているかどうか」が情報そのものなので、単独源の輪郭が
      // 実際の索敵半径に一致するよう閾値を校正した（核半径1.08倍・閾値0.02）。
      // 情報公開範囲は従来どおり自軍＋同盟分のみ。
      const anyWar = bases.some((b) => logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth));
      const reconSources = (war) => {
        const list = [];
        bases.forEach((b) => {
          if (!(b.owner === playerSide || logi?.isAlliedFaction?.(b.owner, playerSide))) return;
          const rNm = Math.max(RECON_RANGE.baseMin, (b.airbaseLv || 1) * (war ? RECON_RANGE.baseBonusWar : RECON_RANGE.baseBonusPeace));
          const p = geoToPixel(b.lat, b.lon, w, h);
          list.push({ id: b.id, x: p.x, y: p.y, rNm, lat: b.lat, lon: b.lon });
        });
        allFleets.filter((f) => (f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide)) && (f.ships || []).some((sh) => !sh.sunk)).forEach((f) => { // 停泊艦隊も実判定では索敵源
          const p = geoToPixel(f.lat, f.lon, w, h);
          list.push({ id: f.id, x: p.x, y: p.y, rNm: war ? RECON_RANGE.fleetWar : RECON_RANGE.fleetPeace, lat: f.lat, lon: f.lon });
        });
        return list;
      };
      const reconField = (key, list, alphaMul, contourAlpha) => {
        if (!list.length) return;
        const sources = list.map((src) => ({ x: src.x, y: src.y, lat: src.lat, r: src.rNm * pxPerNmLayer * 1.08, w: [1] }));
        const sig = [playerSide, list.map((src) => `${src.id}:${src.rNm}:${src.lat.toFixed(2)},${src.lon.toFixed(2)}`).join(';')].join('|');
        drawFieldLayer(env, key, sig, (gw, gh, cell) => {
          const [field] = accumulateField(sources, 1, gw, gh, cell);
          const THR = 0.02;
          const canvas = rasterizeField(gw, gh, (idx) => (field[idx] <= THR ? null
            : [250, 204, 21, (0.07 + 0.20 * Math.min(1, field[idx] / 1.6)) * alphaMul * 255]));
          if (!canvas) return null;
          return { canvas, contours: [{ stroke: `rgba(253,224,71,${contourAlpha})`, dash: [2, 5], width: 1.2,
            segments: contourSegments(field, gw, gh, THR, null, 0, null, cell) }] };
        }, () => {
          ctx.save();
          list.forEach((src) => {
            const r = src.rNm * pxPerNmLayer;
            if (src.x + r < -20 || src.x - r > w + 20 || src.y + r < -20 || src.y - r > h + 20) return;
            ctx.beginPath(); ctx.arc(src.x, src.y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(250,204,21,${(0.13 * alphaMul).toFixed(3)})`; ctx.fill();
            ctx.strokeStyle = `rgba(250,204,21,${contourAlpha})`; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]);
          });
          ctx.restore();
        }, null);
      };
      if (anyWar) reconField('reconWar', reconSources(true), 0.45, 0.35);
      reconField('recon', reconSources(false), 1, 0.95);
    }

    // 3.5b 索敵・対潜哨戒の扇形表示（常設命令の設定扇形＋出撃中索敵隊の扇形）
    // 常時は薄く、索敵/航空レイヤーON時と選択中は濃く表示する
    {
      const destPoint = (lat, lon, bearingDeg, rangeNm) => {
        const rad = bearingDeg * Math.PI / 180, dLat = rangeNm / 60 * Math.cos(rad);
        const dLon = rangeNm / 60 * Math.sin(rad) / Math.max(0.35, Math.cos(lat * Math.PI / 180));
        return { lat: lat + dLat, lon: lon + dLon };
      };
      const drawSectorFan = (lat, lon, bearingDeg, spreadDeg, rangeNm, rgb, strength, label, deferLabel = false) => {
        if (!Number.isFinite(bearingDeg) || !(rangeNm > 0)) return;
        const spread = Math.max(0, Math.min(180, Number.isFinite(spreadDeg) ? spreadDeg : 60)); // 0°は単線として描く
        const origin = geoToPixel(lat, lon, w, h);
        const steps = 24, pts = [origin];
        for (let i = 0; i <= steps; i++) {
          const b = bearingDeg - spread / 2 + spread * i / steps;
          const d = destPoint(lat, lon, b, rangeNm);
          pts.push(geoToPixel(d.lat, d.lon, w, h));
        }
        // bbox判定（全点が方向を問わず画面外、では隅を横切る扇形が消える）
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        if (isBoxOffscreen({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, w, h, 40)) return;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.fillStyle = `rgba(${rgb},${(0.05 + 0.10 * strength).toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = `rgba(${rgb},${(0.28 + 0.45 * strength).toFixed(3)})`;
        ctx.lineWidth = 1 + strength; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
        // 中心線矢印
        const cd = destPoint(lat, lon, bearingDeg, rangeNm), cp = geoToPixel(cd.lat, cd.lon, w, h);
        ctx.strokeStyle = `rgba(${rgb},${(0.45 + 0.45 * strength).toFixed(3)})`; ctx.lineWidth = 1.4 + strength;
        ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(cp.x, cp.y); ctx.stroke();
        const ang = Math.atan2(cp.y - origin.y, cp.x - origin.x);
        ctx.fillStyle = `rgba(${rgb},${(0.6 + 0.4 * strength).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cp.x, cp.y);
        ctx.lineTo(cp.x - Math.cos(ang - 0.42) * 10, cp.y - Math.sin(ang - 0.42) * 10);
        ctx.lineTo(cp.x - Math.cos(ang + 0.42) * 10, cp.y - Math.sin(ang + 0.42) * 10);
        ctx.closePath(); ctx.fill();
        if (label && strength > 0) {
          ctx.font = 'bold 8.5px sans-serif'; ctx.textAlign = 'center';
          const mx = origin.x + (cp.x - origin.x) * 0.62, my = origin.y + (cp.y - origin.y) * 0.62;
          const color = `rgba(${rgb},0.95)`;
          const lx = mx - ctx.measureText(label).width / 2, ly = my - 4;
          const placeFanLabel = () => {
            if (tryPlaceLabel(ctx, label, lx, ly, 'bold 8.5px sans-serif', w, h, occupied, 11, 2, 8)) fillHaloText(ctx, label, lx, ly, color);
          };
          // 常設命令の扇形ラベルは遅延配置、設定中プレビューだけ即時で優先残留（2026-12-24）
          if (deferLabel) { placeFanLabel.prio = 1; deferredLabels.push(placeFanLabel); } // 常設命令は運用情報のため地理ラベルより先
          else placeFanLabel();
        }
        ctx.restore();
      };
      const layerBoost = (reconLayerMode(layers) !== 'off' || layers.airRange) ? 1 : 0;
      // 常設命令（自軍のみ。敵の索敵方向は見えないのが正しい）
      [...bases, ...allFleets].forEach((u) => {
        const o = u.airStandingOrder;
        if (!o || u.owner !== playerSide || typeof u.lat !== 'number') return;
        const isSel = u.id === selId;
        const strength = isSel ? 1 : layerBoost ? 0.65 : 0;
        if (o.mission === 'recon' || o.mission === 'asw') {
          const rgb = o.mission === 'recon' ? '149,222,100' : '45,212,191';
          drawSectorFan(u.lat, u.lon, o.bearingDeg, o.spreadDeg, o.rangeNm, rgb, strength,
            `${o.mission === 'recon' ? '索敵' : '対潜'} ${String(Math.round(o.bearingDeg)).padStart(3, '0')}°/${o.rangeNm}nm`, true);
        } else if (o.mission === 'baseStrike' && (isSel || layerBoost)) {
          const t = bases.find((b) => b.id === o.targetBaseId);
          if (t) {
            const a = geoToPixel(u.lat, u.lon, w, h), b = geoToPixel(t.lat, t.lon, w, h);
            ctx.save(); ctx.strokeStyle = 'rgba(255,120,117,0.65)'; ctx.lineWidth = 1.4; ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
          }
        }
      });
      // 出撃中の索敵・対潜隊: 発進元から各線の目標点で扇形を復元して表示
      const flightGroups = new Map();
      (state?.airFlights || []).filter((fl) => fl.owner === playerSide && (fl.mission === 'recon' || fl.mission === 'asw')).forEach((fl) => {
        const key = `${fl.originType}:${fl.originId}:${fl.mission}`;
        if (!flightGroups.has(key)) flightGroups.set(key, []);
        flightGroups.get(key).push(fl);
      });
      flightGroups.forEach((group) => {
        const originUnit = [...bases, ...allFleets].find((u) => u.id === group[0].originId);
        if (!originUnit || typeof originUnit.lat !== 'number') return;
        const bearings = group.map((fl) => fl.sectorBearingDeg).filter((v) => Number.isFinite(v));
        if (!bearings.length) return;
        // 方位は円平均（350°と10°の中心は0°）。開き角は中心からの最大偏差で求める
        const sinSum = bearings.reduce((a, b) => a + Math.sin(b * Math.PI / 180), 0);
        const cosSum = bearings.reduce((a, b) => a + Math.cos(b * Math.PI / 180), 0);
        const center = ((Math.atan2(sinSum, cosSum) * 180 / Math.PI) + 360) % 360;
        const maxDev = Math.max(...bearings.map((b) => Math.abs(((b - center + 540) % 360) - 180)));
        const spread = Math.min(180, Math.max(12, maxDev * 2 + 12));
        const rangeNm = Math.max(...group.map((fl) => logi?.calcNauticalMiles?.(originUnit.lat, originUnit.lon, fl.targetLat, fl.targetLon) || 0));
        const rgb = group[0].mission === 'recon' ? '149,222,100' : '45,212,191';
        drawSectorFan(originUnit.lat, originUnit.lon, center, spread, rangeNm, rgb, 0.85, null);
      });
      // 設定中プレビュー（手動扇形索敵／常設命令ドラフト）: 設定変更のたびに即時表示
      const pv = state?.reconPreview;
      if (pv && typeof pv.lat === 'number' && pv.rangeNm > 0) {
        const rgb = pv.mission === 'asw' ? '45,212,191' : '149,222,100';
        const label = `設定中 ${pv.mission === 'asw' ? '対潜' : '索敵'} ${String(Math.round(((pv.bearingDeg % 360) + 360) % 360)).padStart(3, '0')}°/${Math.round(pv.rangeNm)}nm・${pv.lineCount || 1}線`;
        if (pv.twoStage) drawSectorFan(pv.lat, pv.lon, pv.bearingDeg, pv.spreadDeg, Math.max(60, pv.rangeNm / 2), rgb, 0.55, null);
        drawSectorFan(pv.lat, pv.lon, pv.bearingDeg, pv.spreadDeg, pv.rangeNm, rgb, 1.15, label);
        // 索敵線そのもの（戦術画面プレビューと整合）
        const lines = Math.max(1, Math.min(8, pv.lineCount || 1));
        const origin = geoToPixel(pv.lat, pv.lon, w, h);
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb},0.75)`; ctx.lineWidth = 1.1; ctx.setLineDash([3, 3]);
        for (let i = 0; i < lines; i++) {
          const b = lines === 1 ? pv.bearingDeg : pv.bearingDeg - (pv.spreadDeg || 0) / 2 + (pv.spreadDeg || 0) * i / (lines - 1);
          const d = destPoint(pv.lat, pv.lon, b, pv.rangeNm), ep = geoToPixel(d.lat, d.lon, w, h);
          ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(ep.x, ep.y); ctx.stroke();
        }
        ctx.setLineDash([]); ctx.restore();
      }
    }

    // 3.5c 監視レイヤー（2026-12-29）: 自軍・同盟の監視哨と哨戒区画のみ。
    // watchView は観測者向けに濾済み（敵の哨・穴位置は含まれない）。
    if (layers.watch && state.watchView) {
      const view = state.watchView;
      (view.sectors || []).filter((sec) => sec.maxBoats > 0).forEach((sec) => {
        const pts = [[sec.latMax, sec.lonMin], [sec.latMax, sec.lonMax],
          [sec.latMin, sec.lonMax], [sec.latMin, sec.lonMin]]
          .map(([la, lo]) => geoToPixel(la, lo, w, h));
        const gap = sec.enabled !== false && sec.maxBoats > 0 && sec.boats <= 0;
        ctx.save();
        tracePath(ctx, pts);
        ctx.fillStyle = gap ? 'rgba(239,68,68,0.10)'
          : sec.starved ? 'rgba(148,163,184,0.10)'
          : `rgba(186,104,200,${(0.05 + 0.13 * Math.max(0, Math.min(1, sec.fillRate || 0))).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = gap ? 'rgba(239,68,68,0.8)' : 'rgba(206,147,216,0.75)';
        ctx.lineWidth = 1.1; ctx.setLineDash(sec.line === 'sub' ? [5, 4] : [7, 3]);
        ctx.stroke(); ctx.setLineDash([]);
        const midLon = (sec.lonMin + sec.lonMax) / 2;
        const a = geoToPixel(sec.latMax, midLon, w, h);
        const b = geoToPixel(sec.latMin, midLon, w, h);
        ctx.strokeStyle = 'rgba(225,190,231,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const c = geoToPixel(sec.lat, sec.lon, w, h);
        if (gap) {
          withAlpha(ctx, lodAlpha(s, 3.2), () => {
            ctx.strokeStyle = 'rgba(248,113,113,0.95)'; ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(c.x - 7, c.y - 7); ctx.lineTo(c.x + 7, c.y + 7);
            ctx.moveTo(c.x + 7, c.y - 7); ctx.lineTo(c.x - 7, c.y + 7);
            ctx.stroke();
          });
        } else {
          withAlpha(ctx, lodAlpha(s, 7), () => {
            ctx.fillStyle = 'rgba(243,229,245,0.95)';
            const n = Math.min(12, sec.boats || 0);
            for (let i = 0; i < n; i++) {
              const t = n === 1 ? 0.5 : i / (n - 1);
              const la = sec.latMin + (sec.latMax - sec.latMin) * (0.12 + 0.76 * t);
              const pp = geoToPixel(la, midLon, w, h);
              ctx.beginPath(); ctx.arc(pp.x, pp.y, 2.2, 0, Math.PI * 2); ctx.fill();
            }
          });
        }
        ctx.restore();
        const label = `${sec.name} ${sec.boats}/${sec.maxBoats}隻${sec.enabled === false ? '（解散中）' : sec.starved ? '（維持不足で休止）' : ''}`;
        const place = () => {
          withAlpha(ctx, lodAlpha(s, 3.2), () => {
            tryPlaceLabel(ctx, label, c.x + 10, c.y - 8, '10px sans-serif', w, h, occupied, 11, 2, 8)
              && fillHaloText(ctx, label, c.x + 10, c.y - 8, 'rgba(243,229,245,0.92)');
          });
        };
        place.prio = 2;
        deferredLabels.push(place);
      });
      (view.posts || []).forEach((post) => {
        const p = geoToPixel(post.lat, post.lon, w, h);
        if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) return;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x + 5.5, p.y + 4.5); ctx.lineTo(p.x - 5.5, p.y + 4.5);
        ctx.closePath();
        if (post.active) {
          ctx.fillStyle = post.residual ? 'rgba(255,183,77,0.9)' : 'rgba(186,104,200,0.9)';
          ctx.fill();
        }
        ctx.strokeStyle = post.active ? 'rgba(255,255,255,0.9)' : 'rgba(148,163,184,0.8)';
        ctx.lineWidth = 1.1;
        if (post.residual) ctx.setLineDash([2, 2]);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.restore();
        occupied.push({ x: p.x - 7, y: p.y - 7, w: 14, h: 14, ownerTag: `watchpost:${post.id}` });
        const label = post.residual ? `${post.name}（残留）` : post.name;
        const place = () => {
          withAlpha(ctx, lodAlpha(s, 7), () => {
            tryPlaceLabel(ctx, label, p.x + 9, p.y + 3, '10px sans-serif', w, h, occupied, 11, 2, 8)
              && fillHaloText(ctx, label, p.x + 9, p.y + 3, 'rgba(243,229,245,0.92)');
          });
        };
        place.prio = 2;
        deferredLabels.push(place);
      });
    }

  }

  // 定期輸送線は経路区間ごとに描く。河川区間は河川ポリラインで描き、
  // 上海⇔武漢のような多区間河川航路が陸地を横切る直線にならないようにする
  // （2026-12-23第2段階2c）。pathNodeIds が無い旧セーブは両端直結。
  function drawAutoConvoyLink(ac, color, width, dash, baseMap, drawSeaLink, drawGeoPolyline) {
    const nodes = Array.isArray(ac.pathNodeIds) && ac.pathNodeIds.length >= 2
      ? ac.pathNodeIds : [ac.fromBaseId, ac.toBaseId];
    for (let i = 1; i < nodes.length; i++) {
      const a = baseMap.get(nodes[i - 1]), b = baseMap.get(nodes[i]);
      if (!a || !b) continue;
      const rt = (a.routes || []).find((r) => r.to === b.id);
      if (rt?.kind === 'river') {
        drawGeoPolyline([[a.lat, a.lon], ...(rt.waypoints || []), [b.lat, b.lon]],
          color, width, dash, { offsetPx: 4, flow: true });
      } else {
        drawSeaLink(a, b, color, width, dash, true, { offsetPx: 4, flow: true });
      }
    }
  }

  function drawLayerSupplyRailAid(env) {
    const { ctx, w, h, state, logi, bases, allFleets, railways, autoConvoys, landConvoys, aidRoutes, aidDefs, playerSide, eraYear, s, occupied, deferredLabels, layers, baseMap, drawGeoPolyline, drawSeaLink, drawLandRoute, seaLinkPts } = env;
    const supplyMode = supplyLayerMode(layers);
    if (supplyMode !== 'off') {
      // 到達表示では貿易・船団の線を細く落として面を主役にする（辺色分けと孤立バッジは残す）
      const lineAlpha = supplyMode === 'arrival' ? 0.35 : 1;
      ctx.save(); ctx.globalAlpha *= lineAlpha;
      const partnerBase = { US:'san_francisco', NL:'jakarta', UK:'singapore', AU:'brisbane', MAN:'mukden', FR:'saigon', DE:'singapore', IT:'singapore', TH:'bangkok', SU:'vladivostok', CN:'nanjing', CCP:'yanan' };
      const homePort = bases.find((b) => b.id === 'tokyo') || bases.find((b) => b.owner === playerSide);
      (state?.tradeContracts || []).filter((c) => c.owner === playerSide && c.status === 'active' && c.amountPerTurn > 0).forEach((c) => {
        const src = bases.find((b) => b.id === partnerBase[c.partner]);
        if (!src || !homePort) return;
        const embargo = state?.historical?.embargo?.[c.partner] || 0;
        const col = embargo >= 3 ? 'rgba(239,68,68,0.75)' : embargo > 0 ? 'rgba(245,158,11,0.8)' : 'rgba(74,222,128,0.8)';
        const width = 1 + Math.min(5, c.amountPerTurn / 140);
        const pts = seaLinkPts(src, homePort, true);
        drawGeoPolyline(pts, col, width, embargo >= 4 ? [2, 6] : [], { sea: true, offsetPx: 4, offsetSign: src.id <= homePort.id ? 1 : -1, flow: true, flowArrows: false });
        // 矢印は航路折れ線の全長60%地点に、その区間の向きで置く
        const px = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        const segLens = px.slice(1).map((q, i) => Math.hypot(q.x - px[i].x, q.y - px[i].y));
        const totalLen = segLens.reduce((a, v) => a + v, 0) || 1;
        let acc = 0, mx = px[px.length - 1].x, my = px[px.length - 1].y, ang = 0;
        for (let i = 0; i < segLens.length; i++) {
          if (acc + segLens[i] >= totalLen * 0.6) {
            const t = segLens[i] ? (totalLen * 0.6 - acc) / segLens[i] : 0;
            mx = px[i].x + (px[i + 1].x - px[i].x) * t; my = px[i].y + (px[i + 1].y - px[i].y) * t;
            ang = Math.atan2(px[i + 1].y - px[i].y, px[i + 1].x - px[i].x);
            // 矢印も横ずれした線の上に置く（監査2026-12-21: 横ずれ前の線上で線から浮いていた）
            const offSign = src.id <= homePort.id ? 1 : -1;
            const offAmt = Math.min(4, s); mx += Math.sin(ang) * offAmt * offSign; my += -Math.cos(ang) * offAmt * offSign;
            break;
          }
          acc += segLens[i];
        }
        ctx.fillStyle = col; ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * 14, my + Math.sin(ang) * 14);
        ctx.lineTo(mx + Math.cos(ang + 2.7) * 11, my + Math.sin(ang + 2.7) * 11);
        ctx.lineTo(mx + Math.cos(ang - 2.7) * 11, my + Math.sin(ang - 2.7) * 11);
        ctx.closePath(); ctx.fill();
      });
      autoConvoys.filter((ac) => ac.active && ac.owner === playerSide).forEach((ac) => {
        const fleet = allFleets.find((f) => f.id === ac.fleetId);
        const ships = fleet ? (fleet.ships || []).filter((sh) => !sh.sunk).length : 3;
        drawAutoConvoyLink(ac, 'rgba(74,222,128,0.9)', 1.2 + Math.min(4, ships * 0.5), [7, 3],
          baseMap, drawSeaLink, drawGeoPolyline);
      });
      landConvoys.filter((lc) => lc.active && lc.owner === playerSide).forEach((lc) => {
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const width = 1.2 + Math.min(4, (lc.batchCapacity || 300) / 220);
        drawLandRoute(nodes, lc.inTransitCargo ? 'rgba(253,224,71,0.95)' : 'rgba(245,158,11,0.85)', width, [], { offsetPx: 4, flow: true });
      });
      ctx.setLineDash([]);
      ctx.restore();
    }


    // 3.5. 鉄道・主要陸路網（作戦段階 s>=3.2 でフェードイン。広域クラスタ表示では消す）
    // 路線全体を1本の折れ線として角丸め描画する（区間毎の直線描画をやめ、描画コールも減らす）
    const railAlpha = lodAlpha(s, LOD_BOUNDARIES[0]);
    if (railAlpha > 0.01 && railways.length) {
      ctx.save(); ctx.globalAlpha *= railAlpha;
      const tieAlpha = lodAlpha(s, 5);
      // 並行路線の重なり対策（2026-12-26）: 同一拠点ペアに鉄道と水運が並行する
      // 3件（武漢—岳陽・ハルビン—佳木斯・ハバロフスク—コムソモリスク）は
      // via が分かれても両端で重なるため、表示中の同ペア路線へ左右のレーン
      // 横ずれ（最大1.8px、端点はテーパーで拠点へ戻す）を付けて分離する。
      // 陸路と並行する海路は既に2.5px横ずれ済み、補給線は4pxで3層分離を維持。
      const visibleRailways = railways.filter((rw)=>(rw.openedYear||0)<=(eraYear||1935));
      const pairLane = new Map();
      visibleRailways.forEach((rw) => {
        const key = [rw.from, rw.to].sort().join('::');
        if (!pairLane.has(key)) pairLane.set(key, []);
        pairLane.get(key).push(rw);
      });
      visibleRailways.forEach((rw) => {
        const b1 = baseMap.get(rw.from), b2 = baseMap.get(rw.to);
        if (!b1 || !b2) return;
        const pts = [[b1.lat,b1.lon], ...(rw.via||[]), [b2.lat,b2.lon]];
        // 画面外路線は状態照会（railwayCondition/railUsageInfoは全路線走査を伴う）より先に弾く
        const pxPts = pts.map(([lat, lon]) => geoToPixel(lat, lon, w, h));
        if (isBoxOffscreen({ x: Math.min(...pxPts.map((q) => q.x)), y: Math.min(...pxPts.map((q) => q.y)) },
            { x: Math.max(...pxPts.map((q) => q.x)), y: Math.max(...pxPts.map((q) => q.y)) }, w, h, 30)) return;
        // 情報公開範囲: 状態・混雑・改軌/複線化は両端が自軍・同盟の区間か、
        // 索敵・偵察で確認した区間（鮮度付き区分）だけ描く。未確認区間は通常色（不明）。
        const friendlyEnd = (bb) => bb && (logi?.isFriendlyDisclosureBase ? logi.isFriendlyDisclosureBase(bb, playerSide) : (bb.owner === playerSide || Boolean(logi?.isAlliedFaction?.(bb.owner, playerSide))));
        const friendlyRoute = friendlyEnd(b1) && friendlyEnd(b2);
        const railIntel = friendlyRoute ? null : global.SolomonHistorical?.railIntelFor?.(state, playerSide, rw.id);
        const bandCond = { '良好': 100, '一部損傷': 75, '大破': 25, '不通': 0 };
        const cond = friendlyRoute
          ? (state?.historical?.railways?.[rw.id]?.condition ?? global.SolomonHistorical?.railwayCondition?.(state, rw.id) ?? 100)
          : (railIntel ? (bandCond[railIntel.conditionBand] ?? 100) : 100);
        const usage = friendlyRoute ? global.SolomonHistorical?.railUsageInfo?.(state, rw, playerSide) : null;
        const congested = friendlyRoute ? Boolean(usage && usage.ratio >= 0.85) : Boolean(railIntel?.congested);
        const kind = friendlyRoute ? (state?.historical?.railways?.[rw.id]?.kind || rw.kind) : (railIntel?.kind || rw.kind);
        const gauge = friendlyRoute ? (state?.historical?.railways?.[rw.id]?.gauge || rw.gauge) : (railIntel?.gauge || rw.gauge); // 初期軌間は公知、改軌は確認時のみ
        const isFerry = rw.chokepoint === 'ferry' || /連絡船|渡船|水運/.test(rw.name || ''); // 水運・渡船も水色系破線で公路・鉄道と分ける
        const dbl = friendlyRoute ? (state?.historical?.railways?.[rw.id]?.doubleTrack || rw.doubleTrack) : Boolean(railIntel?.doubleTrack);
        const intelAlpha = railIntel ? 0.45 + 0.55 * railIntel.weight : 1;
        // 詳細ズームほど細くし、地理・拠点名を主役に戻す（太さも連続的に変える）
        const zoomW = Math.max(0.68, Math.min(1.02, 1.02 - 0.18 * Math.log2(Math.max(1, s) / 8)));
        const laneGroup = pairLane.get([rw.from, rw.to].sort().join('::')) || [rw];
        const laneIdx = laneGroup.indexOf(rw);
        const lane = laneGroup.length > 1 ? (laneIdx - (laneGroup.length - 1) / 2) * 2 : 0;
        const laneSign = (rw.from <= rw.to ? 1 : -1) * Math.sign(lane);
        const drawPx = lane ? offsetPolylinePoints(pxPts, Math.min(1.8, Math.abs(lane) * 1.8, s), laneSign) : pxPts;
        const cmds = buildSmoothPathCommands(drawPx, Math.min(10, 2.5 * s));
        const strokeRoute = (style, width, dash) => {
          ctx.save(); ctx.globalAlpha *= intelAlpha;
          ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash);
          traceSmoothCommands(ctx, cmds); ctx.stroke(); ctx.restore();
        };
        if (kind==='road') {
          // 連絡船・渡船は水色系破線で公路と分ける。隘路は太い黄色の下敷きで別チャネル表示
          if (congested && cond > 0) strokeRoute('rgba(250,204,21,0.55)', 3.4*zoomW, []);
          strokeRoute(cond<=0?'rgba(100,116,139,0.6)':cond<50?'rgba(239,68,68,0.75)':cond<100?'rgba(251,146,60,0.65)':isFerry?'rgba(56,189,248,0.65)':'rgba(148,163,184,0.42)', 1.0*zoomW, isFerry?[2,3]:[5,4]);
          return;
        }
        // 鉄道: 隘路の下敷き（黄色）→ 暗い縁取り → 本線（破損色）→ 枕木ティック（複線は太く・ティック密）
        // 隘路と破損が複合しても両方読めるよう、隘路は色でなく下敷きで示す
        if (congested && cond > 0) strokeRoute('rgba(250,204,21,0.6)', (dbl?5.2:4.4)*zoomW, []);
        strokeRoute('rgba(12,18,28,0.7)', (dbl?3.2:2.4)*zoomW, cond<=0?[3,4]:[]);
        // 渡船区間を持つ鉄道（ラングーン—モールメイン等）は水色系破線で渡船と分かるようにする
        const mainCol = cond<=0?'rgba(100,116,139,0.8)':cond<50?'rgba(239,68,68,0.9)':cond<100?'rgba(251,146,60,0.85)':isFerry?'rgba(56,189,248,0.8)':'rgba(217,164,65,0.78)';
        strokeRoute(mainCol, (dbl?1.9:1.35)*zoomW, cond<50?[5,3]:isFerry?[2,3]:[]);
        if (tieAlpha > 0.01 && cond >= 50 && !isFerry) {
          ctx.save(); ctx.globalAlpha *= tieAlpha;
          // 枕木ティックの長さ（太さ）で軌間を分ける: 広軌ほど長く、軽便軌ほど短い（間隔は共通）
          const tieDash = dbl ? [1.2, 5] : [1.2, 6];
          const tieW = dbl ? 2.8 : gauge === 'broad' ? 2.8 : gauge === 'standard' ? 2.4
            : gauge === 'narrow' ? 2.0 : gauge === 'metre' ? 1.9 : gauge === 'light' ? 1.6 : 2.2;
          strokeRoute('rgba(254,243,199,0.5)', tieW*zoomW, tieDash);
          ctx.restore();
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3.6. 陸路・鉄道 定期輸送ルート（補給レイヤーON時はそちらの太線と重複させない）
    // 鉄道の真上に重ならないよう横ずれさせ、補給フロー（点列＋矢印）を付ける
    if (lodAlpha(s, 2.0) > 0.01 && landConvoys.length && supplyLayerMode(layers) === 'off') {
      ctx.save(); ctx.globalAlpha *= lodAlpha(s, 2.0);
      landConvoys.forEach((lc) => {
        if (!lc.active || lc.owner !== playerSide) return;
        const nodes = Array.isArray(lc.pathNodeIds) && lc.pathNodeIds.length >= 2 ? lc.pathNodeIds : [lc.fromBaseId, lc.toBaseId];
        const isMoving = Boolean(lc.inTransitCargo);
        const col = isMoving ? 'rgba(253, 224, 71, 0.88)' : 'rgba(251, 191, 36, 0.68)';
        drawLandRoute(nodes, col, isMoving ? 2.4 : 1.9, [5, 3], { offsetPx: 4, flow: true });
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3.7. 援蒋ルート（諜報・偵察により探知済みのルートのみ可視化）
    if (lodAlpha(s, 2.2) > 0.01 && aidDefs.length) {
      ctx.save(); ctx.globalAlpha *= lodAlpha(s, 2.2);
      aidDefs.forEach((def) => {
        const st = aidRoutes[def.id];
        if (!st || !st.discoveredByJP || (!st.active && !st.blocked)) return;
        const nodes = def.pathNodeIds || [];
        const isBlocked = Boolean(st.blocked);
        const strokeCol = isBlocked ? 'rgba(148, 163, 184, 0.36)' : 'rgba(244, 63, 94, 0.78)';
        drawLandRoute(nodes, strokeCol, isBlocked ? 1.3 : 2.1, isBlocked ? [2, 4] : [6, 3], { offsetPx: 4 });
        if (lodAlpha(s, 4.2) > 0.01 && nodes.length >= 2) {
          const midBase = baseMap.get(nodes[Math.floor(nodes.length * 0.5)]);
          if (midBase) {
            const mp = geoToPixel(midBase.lat, midBase.lon, w, h);
            const tag = `[援蒋:${def.short}${isBlocked ? '・遮断' : ''}]`;
            const aidLabelAlpha = lodAlpha(s, 4.2);
            deferredLabels.push(() => withAlpha(ctx, aidLabelAlpha, () => drawHaloLabel(ctx, tag, mp.x + 6, mp.y - 10, 'bold 8.5px sans-serif',
              isBlocked ? '#94a3b8' : '#fda4af',
              isBlocked ? '#475569' : '#f43f5e', w, h, occupied, 11)));
          }
        }
      });
      ctx.setLineDash([]);
      ctx.restore();
    }

  }

  function drawLayerZonesAndSeaLanes(env) {
    const { ctx, w, h, state, logi, bases, zones, autoConvoys, playerSide, eraYear, eraMonth, s, seaFleets, occupied, deferredLabels, layers, pxPerNmLayer, baseMap, drawSeaLink, drawGeoPolyline, supplyArrival } = env;
    // 4. 戦略海域ゾーン（表示円は海岸線で海側へクリップ。内陸戦区と交戦発生表示は例外）
    const pendingSet = new Set((state?.pendingEncounters || []).map((e) => e.zoneId));
    const zoneEntries = [];
    zones.forEach((z) => {
      const pos = geoToPixel(z.lat, z.lon, w, h), isPending = pendingSet.has(z.id);
      if (!isPending && lodAlpha(s, 2.2) <= 0.01) return;
      const r = Math.max(14, z.radiusNm * pxPerNmLayer);
      if (pos.x + r < -30 || pos.x - r > w + 30 || pos.y + r < -30 || pos.y - r > h + 30) return;

      const zFleets = seaFleets.filter((f) => f.strategicZoneId === z.id);
      const hasEnemy = zFleets.some((f) => logi?.areFactionsAtWar?.(f.owner, playerSide, eraYear, eraMonth));
      const hasFriend = zFleets.some((f) => f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide));

      zoneEntries.push({ z, pos, r, isPending, hasEnemy, hasFriend, clipped: !isPending && !INLAND_ZONE_IDS.has(z.id) });
    });
    const drawZoneEntry = ({ pos, r, isPending, hasEnemy, hasFriend }) => {
      if (!isPending) { ctx.save(); ctx.globalAlpha *= lodAlpha(s, 2.2); }
      ctx.strokeStyle = isPending ? paletteHex(DIPLOMATIC_PALETTE.enemy) : hasEnemy ? 'rgba(235,125,45,0.22)' : hasFriend ? 'rgba(56,150,215,0.20)' : 'rgba(64,126,178,0.10)';
      ctx.fillStyle = isPending ? 'rgba(235,125,45,0.14)' : 'transparent';
      ctx.lineWidth = isPending ? 2.0 : 0.9; ctx.setLineDash(isPending ? [4, 3] : [3, 4]);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      if (!isPending) ctx.restore();
    };
    // 海クリップは1回だけ張って一括描画し、内陸・交戦の例外はクリップ外で描く
    if (zoneEntries.some((e) => e.clipped)) { ctx.save(); clipToSea(ctx, w, h); zoneEntries.filter((e) => e.clipped).forEach(drawZoneEntry); ctx.restore(); }
    zoneEntries.filter((e) => !e.clipped).forEach(drawZoneEntry);
    zoneEntries.forEach(({ z, pos, r, isPending }) => {

      if (isPending || lodAlpha(s, 12.0) > 0.01) {
        const zText = isPending ? `[交戦発生] ${z.name}` : z.name, zFont = isPending ? 'bold 9.5px sans-serif' : '8.5px sans-serif';
        const placeZoneLabel = () => {
          ctx.font = zFont; const tw = ctx.measureText(zText).width;
          // 円の下端単一候補では高倍率で画面外へ出て幾何的に表示不能になるため、円内・画面端クランプ候補を持つ
          const clampX = (x) => Math.max(20, Math.min(w - tw - 14, x));
          const clampY = (y) => Math.max(56, Math.min(h - 26, y));
          const cands = isPending
            ? [[clampX(pos.x - tw * 0.5), clampY(pos.y - 14)], [clampX(pos.x - tw * 0.5), clampY(pos.y + 20)],
               [clampX(pos.x + 14), clampY(pos.y + 3)], [clampX(pos.x - tw - 14), clampY(pos.y + 3)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + r + 11)], [clampX(pos.x - tw * 0.5), clampY(pos.y - r - 6)]]
            : [[clampX(pos.x - tw * 0.5), clampY(pos.y - Math.min(r * 0.55, 54))],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + Math.min(r * 0.55, 54))],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + 3)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y + r + 10)],
               [clampX(pos.x - tw * 0.5), clampY(pos.y - r - 6)]];
          for (const [lx, ly] of cands) {
            if (isPending) {
              if (drawHaloLabel(ctx, zText, lx, ly, zFont, '#ffccc7', '#ef4444', w, h, occupied, 13)) return;
            } else if (tryPlaceLabel(ctx, zText, lx, ly, zFont, w, h, occupied, 11, 2, 8)) {
              fillHaloText(ctx, zText, lx, ly, `rgba(170,212,242,${(0.62 * lodAlpha(s, 12.0)).toFixed(3)})`); return;
            }
          }
        };
        placeZoneLabel.prio = isPending ? 0 : 2; // 交戦発生は他の遅延ラベルより先に確保する
        deferredLabels.push(placeZoneLabel);
      }
    });

    // 5. シーレーン＆自動輸送船団ルート
    // 補給レイヤーON時は海路辺を封鎖通過率で色分けする（緑=通る/黄/橙/赤=遮断）
    // 補給レイヤーは自軍・同盟拠点への補給経路上の辺だけを色分けする。
    // 全辺を色分けすると未索敵の敵艦隊圧・敵内部の遮断状況まで漏れる（2026-12-22監査）。
    const blockadeEdges = (() => {
      if (supplyLayerMode(layers) === 'off') return null;
      const arrival = supplyArrival;
      if (!arrival) return null;
      const friendlyIds = new Set(bases.filter((b) => b.owner === playerSide
        || logi?.isAlliedFaction?.(b.owner, playerSide)).map((b) => b.id));
      const pathKeys = new Set();
      Object.entries(arrival.byBase || {}).forEach(([id, v]) => {
        if (!friendlyIds.has(id) || !Array.isArray(v?.path)) return;
        for (let i = 1; i < v.path.length; i++) pathKeys.add([v.path[i - 1], v.path[i]].sort().join('::'));
      });
      return new Map((arrival.edges || [])
        .filter((e) => pathKeys.has([e.from, e.to].sort().join('::')))
        .map((e) => [[e.from, e.to].sort().join('::'), e.pass]));
    })();
    const drawnLines = new Set();
    // 陸路と並行する海路ペア（74ペア）は横ずれして鉄道・公路と重ならないようにする。
    // 量は定期輸送線の4pxより小さい2.5pxで、鉄道(0)—海路(2.5)—輸送線(4)の3層分離。
    // 陸側へずれるペアは offsetPolylinePoints の悪化縮小で自動的に寄る。
    const parallelKeys = new Set();
    bases.forEach((b) => (b.landRoutes || []).forEach((lr) => parallelKeys.add([b.id, lr.to].sort().join('::'))));
    ctx.save();
    bases.forEach((b) => (b.routes || []).forEach((rt) => {
      const dst = baseMap.get(rt.to); if (!dst) return;
      const routeTier = Math.max(b.tier || 2, dst.tier || 2);
      const routeAlpha = routeTier >= 3 ? tier3Alpha(s) : 1; // tier3航路は段階移行で薄れて消え、詳細で現れる
      if (routeAlpha <= 0.01) return;
      const key = [b.id, dst.id].sort().join('::'); if (drawnLines.has(key)) return; drawnLines.add(key);
      const pass = blockadeEdges ? blockadeEdges.get(key) : null;
      const blockadeCol = pass == null ? null
        : pass >= 0.85 ? 'rgba(74,222,128,0.55)' : pass >= 0.6 ? 'rgba(250,204,21,0.75)'
        : pass >= 0.35 ? 'rgba(251,146,60,0.85)' : 'rgba(239,68,68,0.9)';
      const kind = rt.kind || 'sea';
      const col = blockadeCol || (kind === 'river' ? 'rgba(56,189,248,0.5)'
        : kind === 'ferry' ? 'rgba(125,211,252,0.55)'
        : routeTier === 1 ? 'rgba(92,178,242,0.34)' : routeTier === 2 ? 'rgba(84,154,214,0.24)' : 'rgba(84,154,214,0.18)');
      const width = blockadeCol ? (pass < 0.35 ? 2.0 : 1.5) : routeTier === 1 ? 1.3 : 0.9;
      const dash = kind === 'river' ? [2, 3] : kind === 'ferry' ? [1.5, 2.5]
        : blockadeCol ? (pass < 0.6 ? [3, 3] : [])
        : routeTier === 1 ? [6, 4] : [3, 4]; // 補給レイヤーでも河川・短距離航路の破線は維持する
      withAlpha(ctx, routeAlpha, () => {
        if (kind === 'river') {
          // 河川辺は河川ポリラインで描く（海路ウェイポイント生成はしない）
          drawGeoPolyline([[b.lat, b.lon], ...(rt.waypoints || []), [dst.lat, dst.lon]], col, width, dash,
            parallelKeys.has(key) ? { offsetPx: 2.5 } : {});
        } else {
          drawSeaLink(b, dst, col, width, dash, false,
            parallelKeys.has(key) ? { offsetPx: 2.5 } : {});
        }
      });
    }));

    if (supplyLayerMode(layers) === 'off') autoConvoys.forEach((ac) => { // 補給レイヤーON時はそちらの太線と重複させない
      if (ac.active && ac.owner === playerSide) {
        drawAutoConvoyLink(ac, 'rgba(74, 222, 128, 0.52)', 1.8, [4, 3],
          baseMap, drawSeaLink, drawGeoPolyline);
      }
    });
    ctx.setLineDash([]); ctx.restore();

  }

  // 海判定拠点（水際座標の港湾都市31件、海岸線第2段階後の2026-12-22監査時点）のラベル陸側寄せ。
  // 座標は港湾座標として正しいため動かさず、ラベル候補の優先方位だけ陸側へ寄せる。
  // 陸側方位は拠点ごとに1回だけ求めてキャッシュする（画面座標系の角度、null=陸上拠点）。
  const landwardAngleCache = new Map();
  function landwardLabelAngle(b) {
    if (!b || !b.id) return null;
    if (landwardAngleCache.has(b.id)) return landwardAngleCache.get(b.id);
    let angle = null;
    const isLand = global.SolomonSeaRoute?.isLand;
    if (typeof isLand === 'function' && (b.landRoutes || []).length && !isLand(b.lat, b.lon)) {
      const cosLat = Math.max(0.3, Math.cos(b.lat * Math.PI / 180));
      for (let rad = 0.02; rad <= 0.3 && angle === null; rad += 0.02) {
        const hits = [];
        for (let k = 0; k < 36; k++) {
          const t = k / 36 * Math.PI * 2;
          if (isLand(b.lat + rad * Math.sin(t), b.lon + rad * Math.cos(t) / cosLat)) hits.push(t);
        }
        if (hits.length) {
          // 当たった方位群の中央を陸側とする（走査順の偏りを避ける）。
          // 方位群が0°を跨ぐ場合（東向き等）は最大の空きの直後から並べ直す
          // （そのまま中央を取ると反対側を指す。コロンボ・高雄・仁川で発生）。
          let start = 0, maxGap = -1;
          for (let i = 0; i < hits.length; i++) {
            const gap = (hits[(i + 1) % hits.length] - hits[i] + Math.PI * 2) % (Math.PI * 2);
            if (gap > maxGap) { maxGap = gap; start = (i + 1) % hits.length; }
          }
          const mid = hits[(start + Math.floor(hits.length / 2)) % hits.length];
          angle = Math.atan2(-Math.sin(mid), Math.cos(mid)); // 緯度上向き→画面y下向きへ反転
        }
      }
    }
    trimCache(landwardAngleCache, 600);
    landwardAngleCache.set(b.id, angle);
    return angle;
  }

  function drawLayerBases(env) {
    const { ctx, w, h, logi, bases, allFleets, seaFleets, animPos, playerSide, eraYear, eraMonth, selType, selId, s, dockedCountByBase, maxVisibleTier, occupied, state, curTurn, layers, supplyArrival } = env;
    // 6. 拠点マーカー（ズーム段階の情報密度: 広域=クラスタ、標準=主要拠点、詳細=施設・守備・兵科）
    const selectedDockedBaseId = selType === 'fleet' ? (allFleets.find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const visibleBases = visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier, playerSide, curTurn);
    const baseNodes = computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId, curTurn });
    // 原料不足判定は占有登録と描画で同じ拠点へ複数回呼ばれる。1回の描画内では
    // 入力（拠点状態・ターン）が変わらないため、署名生成ごとメモ化する
    // （描画をまたぐ鮮度は従来どおり shortageStatesOf の署名キャッシュが担う）
    const shortageMemo = new Map();
    const shortageOf = (b) => {
      let states = shortageMemo.get(b);
      if (states === undefined) {
        states = shortageStatesOf(b, logi, state?.factions, curTurn);
        shortageMemo.set(b, states);
      } else if (logi?.simulateBaseIndustry) shortageCacheStats.hits++;
      return states;
    };
    // 孤立バッジ対象（補給レイヤーON時、自軍・同盟拠点のみ）は描画1回につき
    // 1度だけ求める（拠点ごとに到達率APIを呼ぶと署名計算が拠点数分走る）
    const isolatedBaseIds = supplyLayerMode(layers) !== 'off'
      ? new Set(Object.entries(supplyArrival?.byBase || {})
        .filter(([, v]) => v && v.rate < 0.35).map(([id]) => id))
      : null;
    // マーカーを先行登録し、後から描く拠点のマーカーが先行ラベル・詳細文を上書きしないようにする
    const nodeAlphaOf = (node) => (node.cluster || (node.base.tier || 2) < 3
      || (selType === 'base' && selId === node.base.id) || selectedDockedBaseId === node.base.id
      || gbVisible(node.base, playerSide, curTurn)) ? 1 : tier3Alpha(s);
    baseNodes.forEach((node) => {
      if (nodeAlphaOf(node) <= 0.2) return; // ほぼ見えないtier3は占有も当たり判定も止める（境界を一致させる）
      const mr = node.cluster ? 9 + Math.min(6, node.cluster.length) : (node.base.tier || 2) === 1 ? 10.5 : 8; // 第5段階: 意匠マーカー＋二重環の分
      occupied.push({ x: node.x - mr, y: node.y - mr, w: mr * 2, h: mr * 2, ownerTag: `baseMarker:${node.base.id}` });
      if (node.cluster) return;
      // 装飾（刻み・突破度バー・バッジ・要塞・地形点）も占有へ入れる。自ラベルの免除は
      // マーカー本体だけなので、ラベルが自拠点の刻みやバーを覆わない（監査2026-12-21）。
      const b = node.base, tier = b.tier || 2;
      const radius = (tier === 1 ? 6.4 : tier === 2 ? 5.2 : 4.3) + 0.5 * lodAlpha(s, LOD_BOUNDARIES[2]);
      const friendly = b.owner === playerSide || Boolean(logi?.isAlliedFaction?.(b.owner, playerSide));
      const decor = (x, y, dw, dh) => occupied.push({ x, y, w: dw, h: dh, ownerTag: `baseDecor:${b.id}` });
      // 刻み・地形点は最終フォールバックで自ラベル免除する小装飾として分ける（横画面残り2026-12-26。
      // 不足バッジ・要塞・交戦バッジ等の意味ある装飾は免除しない）
      const decorMinor = (x, y, dw, dh) => occupied.push({ x, y, w: dw, h: dh, ownerTag: `baseDecorMinor:${b.id}` });
      const ticksShown = friendly && lodAlpha(s, 5) > 0.01 && ((b.portLv || 0) > 0 || (b.airbaseLv || 0) > 0);
      if (ticksShown) decorMinor(node.x - 6.4, node.y + radius + 1.8, 12.8, 3.0);
      const gbDecor = gbView(b, playerSide, curTurn);
      if (gbDecor.visible) {
        decor(node.x + radius + 1.5, node.y - 4.6, 9.2, 9.2); // ⚔バッジ（右中）
        if (gbDecor.involved) decor(node.x - 11.5, node.y + radius + (ticksShown ? 6.5 : 1.5), 23, 5.5);
      }
      if (friendly && isolatedBaseIds?.has(b.id)) decor(node.x + radius + 1.5, node.y + radius - 2.5, 9.2, 9.2); // 「孤」バッジ（右下）
      if (friendly && (dockedCountByBase.get(b.id) || 0) > 0) decor(node.x + radius - 2.5, node.y - radius - 7.5, 10, 10);
      if (friendly && shortageOf(b).length) decor(node.x - radius - 7.5, node.y - radius - 7.5, 10, 10);
      const fortBandDecor = b.owner === playerSide ? (b.fortLevel || 0)
        : logi?.estimateBaseForObserver?.(b, playerSide, curTurn)?.estFortBand;
      if (lodAlpha(s, DETAIL_SCALE) > 0.01 && Number.isFinite(fortBandDecor) && fortBandDecor > 0) decor(node.x - 11, node.y - radius - 8, 22, 4.5);
      if (lodAlpha(s, DETAIL_SCALE) > 0.01 && TERRAIN_DOT[b.battleTerrain]) decorMinor(node.x - radius - 8.5, node.y + radius - 2.5, 7, 7);
    });
    // 艦隊マーカー・航跡も拠点ラベル配置前に占有登録する（艦隊は後段描画のため、
    // 登録しないと船体・航跡が拠点名を覆う。監査2026-12-21）
    computeFleetScreenNodes(seaFleets || [], w, h, animPos, { playerSide, selType, selId }).forEach(({ fleet: f, baseX, baseY, x, y }) => {
      if (x < -60 || x > w + 60 || y < -60 || y > h + 60) return;
      occupied.push({ x: x - 15, y: y - 15, w: 30, h: 30, ownerTag: `fleetMarker:${f.id}` });
      const course = fleetCourse(f, baseX, baseY, w, h, playerSide, eraYear, eraMonth, bases, allFleets, { curTurn, state });
      const wakeScale = lodAlpha(s, 2.2);
      if (course.wake && wakeScale > 0.01) {
        for (let k = 1; k <= 4; k++) {
          const back = 14 + k * 8 * wakeScale;
          const cx = x - Math.cos(course.heading) * back, cy = y - Math.sin(course.heading) * back;
          occupied.push({ x: cx - 5, y: cy - 5, w: 10, h: 10, ownerTag: `fleetDecor:${f.id}` });
        }
      }
    });
    const deferredBaseDetails = [], leaderLines = []; // 詳細文は全拠点ラベルの配置後に描く（主要拠点の詳細文が他拠点名を塞がないように）。引き出し線も全ラベル後にまとめて描く
    baseNodes.forEach((node) => {
      const b = node.base, pos = { x: node.x, y: node.y };
      const bTier = b.tier || 2, isSel = (selType === 'base' && selId === b.id) || selectedDockedBaseId === b.id;
      const col = resolveDiplomaticColor(b.owner, playerSide, eraYear, eraMonth);
      const isInland = b.isPort === false || (b.portLv || 0) <= 0 || Boolean(b.riverPort); // 河川港は内陸拠点の六角形で描く
      const isFriendlyBase = b.owner === playerSide || Boolean(logi?.isAlliedFaction?.(b.owner, playerSide)); // 使用権だけでは不足・停泊を開示しない
      const isOwnBase = b.owner === playerSide;
      const dockedCnt = isFriendlyBase ? (dockedCountByBase.get(b.id) || 0) : 0; // 敵の停泊艦隊数は漏らさない。同盟は有無のみ（件数は出さない）
      const shortageStates = isFriendlyBase ? shortageOf(b) : [];
      const hasShortage = shortageStates.length > 0;

      ctx.save();
      ctx.globalAlpha *= nodeAlphaOf(node); // tier3は段階移行で薄れて消え、詳細で薄く現れる
      // 近接マーカーの引き出し線（真位置との対応を示す）
      if (Math.hypot(node.x - node.baseX, node.y - node.baseY) > 3) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(node.baseX, node.baseY); ctx.lineTo(pos.x, pos.y); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(node.baseX, node.baseY, 2, 0, Math.PI * 2); ctx.fill();
      }
      if (node.cluster) {
        const r = 9 + Math.min(6, node.cluster.length);
        if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(pos.x, pos.y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2); ctx.fill(); strokeMarker(ctx);
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(node.cluster.length), pos.x, pos.y + 3.5); ctx.textAlign = 'left';
        // クラスタ内訳の警告を集約バッジで出す（交戦・原料不足・停泊が広域で消えないように）
        const cFriendly = (cb) => cb.owner === playerSide || Boolean(logi?.isAlliedFaction?.(cb.owner, playerSide));
        if (node.cluster.some((cb) => gbVisible(cb, playerSide, curTurn))) drawBadgeDot(ctx, pos.x + r - 1, pos.y + r - 1, 4.6, '#7f1d1d', '⚔');
        if (node.cluster.some((cb) => cFriendly(cb) && (cb.id === b.id ? hasShortage : shortageOf(cb).length))) drawBadgeDot(ctx, pos.x - r + 1, pos.y - r + 1, 4.3, '#f59e0b', '!');
        const cDocked = node.cluster.reduce((a, cb) => a + (cFriendly(cb) ? (dockedCountByBase.get(cb.id) || 0) : 0), 0);
        if (cDocked > 0) drawBadgeDot(ctx, pos.x + r - 1, pos.y - r + 1, 4.6, '#ffffff', String(cDocked), '#0b2239');
        // 孤立もクラスタで消えないように集約する（左下。敵拠点の正確値は出さない）
        if (isolatedBaseIds && node.cluster.some((cb) => cFriendly(cb) && isolatedBaseIds.has(cb.id))) drawBadgeDot(ctx, pos.x - r + 1, pos.y + r - 1, 4.6, '#7f1d1d', '孤');
        const cLabel = `${b.short}他${node.cluster.length - 1}拠点`;
        const { lat: cLat, lon: cLon } = clusterCenterGeo(node.cluster);
        const cTag = { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] };
        let cPlaced = false;
        for (const [cFont, cBoxH] of [['bold 9.5px sans-serif', 12], ['8.5px sans-serif', 11], ['8px sans-serif', 10]]) {
          ctx.font = cFont; const ctw = ctx.measureText(cLabel).width;
          const cCands = [];
          for (const d of [0, 14, 28, 42, 56, 72]) {
            cCands.push([pos.x - ctw * 0.5, pos.y + r + 12 + d], [pos.x - ctw * 0.5, pos.y - r - 5 - d],
              [pos.x + r + 4 + d, pos.y + 3.5], [pos.x - ctw - r - 4 - d, pos.y + 3.5],
              [pos.x + r + 3 + d * 0.8, pos.y - r - 5 - d * 0.7], [pos.x - ctw - r - 3 - d * 0.8, pos.y - r - 5 - d * 0.7],
              [pos.x + r + 3 + d * 0.8, pos.y + r + 12 + d * 0.7], [pos.x - ctw - r - 3 - d * 0.8, pos.y + r + 12 + d * 0.7]);
          }
          for (const [lx, ly] of cCands) {
            if (drawHaloLabel(ctx, cLabel, lx, ly, cFont, '#f8fafc', col, w, h, occupied, cBoxH, { type: 'base', item: b, cluster: node.cluster, lat: cLat, lon: cLon }, cTag)) { cPlaced = true; break; }
          }
          if (cPlaced) break;
        }
        ctx.restore();
        return;
      }
      // 第5段階5a: 意匠マーカー。形の意味は従来どおり（円=港／四角=造船廠／六角=内陸）、
      // 中に白記号、下辺の刻みで施設規模、主要拠点は二重環＋落ち影で「置かれた駒」に。
      const radius = (bTier === 1 ? 6.4 : bTier === 2 ? 5.2 : 4.3) + 0.5 * lodAlpha(s, LOD_BOUNDARIES[2]);
      const detailAlpha = lodAlpha(s, DETAIL_SCALE);
      if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(pos.x, pos.y, radius + 6, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = 'rgba(0,0,0,0.42)'; // 落ち影
      ctx.beginPath(); ctx.ellipse(pos.x + 1.5, pos.y + 3, radius, radius, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      const dockyardShown = Boolean(logi?.isDockyardKnownTo?.(b, playerSide)); // 未判明の敵工廠は港扱い
      if (dockyardShown) {
        ctx.beginPath(); ctx.rect(pos.x - radius, pos.y - radius, radius * 2, radius * 2);
        ctx.fill(); strokeMarker(ctx);
      } else if (isInland) {
        drawHexagon(ctx, pos.x, pos.y, radius + 0.6);
        ctx.fill(); strokeMarker(ctx);
      } else {
        ctx.beginPath(); ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
        ctx.fill(); strokeMarker(ctx);
      }
      if (bTier === 1) { // 主要拠点の二重環（陣営色）
        ctx.save(); ctx.globalAlpha *= 0.85; ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, radius + 3.2, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      const glyphAlpha = lodAlpha(s, 2.8); // 小倍率では記号が潰れるためフェードで出す
      if (glyphAlpha > 0.01) {
        // 滑走路は友好拠点のみ（敵の飛行場有無・規模は漏らさない。刻みも友好のみ）
        const glyphKind = dockyardShown ? 'dock'
          : b.riverPort ? 'river'
            : isInland && isFriendlyBase && (b.airbaseLv || 0) > 0 && (b.airbaseLv || 0) >= (b.portLv || 0) ? 'air'
            : (b.portLv || 0) > 0 && !isInland ? 'port' : 'inland';
        ctx.save(); ctx.globalAlpha *= glyphAlpha;
        drawBaseGlyph(ctx, glyphKind, pos.x, pos.y, radius * 0.92);
        ctx.restore();
      }
      // 施設規模の刻み: 左=港Lv（空色）・右=空Lv（黄色）、各最大5。友好拠点のみ。
      const tickAlpha = isFriendlyBase ? lodAlpha(s, 5) : 0;
      const ticksShown = tickAlpha > 0.01 && ((b.portLv || 0) > 0 || (b.airbaseLv || 0) > 0);
      if (ticksShown) {
        // 中央を境に左半分=港・右半分=空へ収める（旧配置は高Lvで左右が重なり空刻みが港刻みを覆った。監査2026-12-21）
        ctx.save(); ctx.globalAlpha *= tickAlpha;
        ctx.fillStyle = 'rgba(125,211,252,0.95)';
        for (let i = 0; i < Math.min(5, b.portLv || 0); i++) ctx.fillRect(pos.x - 0.35 - (i + 1) * 1.18 + 0.18, pos.y + radius + 2.2, 0.82, 2.2);
        ctx.fillStyle = 'rgba(253,224,71,0.95)';
        for (let i = 0; i < Math.min(5, b.airbaseLv || 0); i++) ctx.fillRect(pos.x + 0.35 + i * 1.18, pos.y + radius + 2.2, 0.82, 2.2);
        ctx.restore();
      }

      if (dockedCnt > 0) {
        drawBadgeDot(ctx, pos.x + radius + 2.5, pos.y - radius - 2.5, 2.8 + 1.8 * detailAlpha, '#ffffff', detailAlpha > 0.5 && isOwnBase ? String(dockedCnt) : '', '#0b2239');
      }
      if (detailAlpha > 0.01 && TERRAIN_DOT[b.battleTerrain]) {
        ctx.save(); ctx.globalAlpha *= detailAlpha;
        ctx.fillStyle = TERRAIN_DOT[b.battleTerrain]; ctx.strokeStyle = '#040b12'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(pos.x - radius - 5, pos.y + radius + 1, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // 港刻みと重ねない
        ctx.restore();
      }
      if (hasShortage) drawBadgeDot(ctx, pos.x - radius - 2.2, pos.y - radius - 2.2, 4.3, shortageStates.some((st) => st.ratio <= 0) ? '#ef4444' : '#f59e0b', '!');
      // 孤立バッジ: 補給レイヤーON時、自軍・同盟拠点の補給到達率が低い場合のみ（敵の正確値は出さない）
      if (isolatedBaseIds && isFriendlyBase && isolatedBaseIds.has(b.id)) {
        drawBadgeDot(ctx, pos.x + radius + 6, pos.y + radius + 2, 4.6, '#7f1d1d', '孤');
      }
      const gbMain = gbView(b, playerSide, curTurn);
      if (gbMain.visible) {
        // 突破度の正確値は自軍・同盟が関与する戦闘だけ。推定交戦は⚔バッジのみ
        if (gbMain.involved) {
          const bt = Math.max(0, Math.min(100, b.groundBattle.breakthrough || 0));
          const btSeg = bt >= 75 ? 0.87 : bt >= 50 ? 0.62 : bt >= 25 ? 0.37 : 0.12;
          const barY = pos.y + radius + (ticksShown ? 7 : 2); // 施設刻みと重ねない
          ctx.fillStyle = 'rgba(4,12,20,0.9)'; ctx.fillRect(pos.x - 11, barY, 22, 4.5);
          ctx.fillStyle = bt >= 75 ? '#ef4444' : bt >= 50 ? '#f59e0b' : '#eab308';
          ctx.fillRect(pos.x - 10, barY + 1, 20 * btSeg, 2.5);
        }
        drawBadgeDot(ctx, pos.x + radius + 6, pos.y, 4.3, '#7f1d1d', '⚔'); // 空刻みと重ねない（右中）
      }
      const fortEstBand = isOwnBase ? (b.fortLevel || 0)
        : logi?.estimateBaseForObserver?.(b, playerSide, curTurn)?.estFortBand;
      if (detailAlpha > 0.01 && Number.isFinite(fortEstBand) && fortEstBand > 0) { // 要塞は推定帯だけを地図に出す（真Lvは自軍のみ）
        ctx.save(); ctx.globalAlpha *= detailAlpha;
        ctx.fillStyle = '#fbbf24';
        const fortTicks = isOwnBase ? Math.min(5, b.fortLevel)
          : (fortEstBand >= 4 ? 3 : fortEstBand >= 2 ? 2 : 1); // 同盟・使用権・敵は推定帯のみ
        for (let i = 0; i < fortTicks; i++) ctx.fillRect(pos.x - 10 + i * 4.5, pos.y - radius - 7, 3, 3);
        ctx.restore();
      }

      // ラベル表示可否はズーム段階で決める（広域は主要拠点のみ、詳細で全拠点）
      const labelAlpha = (isSel || gbMain.visible || bTier === 1) ? 1 : lodAlpha(s, 6.5);
      const showLabel = (pos.x >= -4 && pos.x <= w + 4 && pos.y >= -4 && pos.y <= h + 4) // マーカーが画面外のラベルは占有を取らせない
        && labelAlpha > 0.02;
      if (showLabel) {
        ctx.save(); ctx.globalAlpha *= labelAlpha;
        // 拠点名のみ（地形=色点、停泊=白バッジ数、河川港/内陸/造船廠=マーカー形状と白記号で区別済み）
        // 第5段階5a 地名階層: 主要拠点は字間を空けた太字＋陣営色の下線、小拠点は細字で後退。
        const bLabel = b.short;
        const bFont = isSel ? 'bold 11px sans-serif' : bTier === 1 ? 'bold 11px sans-serif' : bTier >= 3 ? '8.5px sans-serif' : 'bold 9.5px sans-serif'; // tier3は最初から小さい文字で過密地・画面端の脱落を減らす
        const bSpacing = bTier === 1 ? 1.2 : bTier === 2 ? 0.4 : 0;
        const bAccent = hasShortage ? '#f59e0b' : isSel ? '#ffffff' : bTier <= 2 ? col : null;
        const bLabelOpts = { spacing: bSpacing, accentWidth: bTier === 1 ? 1.6 : 1.0 };
        const tw = spacedTextWidth(ctx, bLabel, bFont, bSpacing);
        const labelCands = [[pos.x - tw - radius - 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y - radius - 5], [pos.x + radius + 5, pos.y + 3.5], [pos.x - tw * 0.5, pos.y + radius + 12], [pos.x + radius + 4, pos.y - radius - 5], [pos.x - tw - radius - 4, pos.y - radius - 5], [pos.x + radius + 4, pos.y + radius + 12], [pos.x - tw - radius - 4, pos.y + radius + 12],
          // 第2候補列: 近接拠点に囲まれ第1候補列が全滅する拠点（興南・京都・熊本等）の脱落防止。
          // 第1候補列で置ける拠点の配置は変えない（到達するのは全滅時のみ）。
          [pos.x - tw * 0.5, pos.y - radius - 19], [pos.x - tw * 0.5, pos.y + radius + 26], [pos.x + radius + 18, pos.y + 3.5], [pos.x - tw - radius - 18, pos.y + 3.5],
          [pos.x + radius + 14, pos.y - radius - 16], [pos.x - tw - radius - 14, pos.y - radius - 16], [pos.x + radius + 14, pos.y + radius + 24], [pos.x - tw - radius - 14, pos.y + radius + 24],
          [pos.x - tw * 0.5, pos.y - radius - 33], [pos.x - tw * 0.5, pos.y + radius + 40]];
        // 第3候補列: 横画面の実地図幅（約400px）でも中心拠点のラベルが脱落しないよう、さらに外側へ逃がす
        for (const d of [34, 50, 66, 84, 104]) {
          labelCands.push([pos.x - tw * 0.5, pos.y - radius - d], [pos.x - tw * 0.5, pos.y + radius + d + 7],
            [pos.x + radius + d, pos.y + 3.5], [pos.x - tw - radius - d, pos.y + 3.5],
            [pos.x + radius + d * 0.8, pos.y - radius - d * 0.7], [pos.x - tw - radius - d * 0.8, pos.y - radius - d * 0.7],
            [pos.x + radius + d * 0.8, pos.y + radius + d * 0.7 + 7], [pos.x - tw - radius - d * 0.8, pos.y + radius + d * 0.7 + 7]);
        }
        // 画面端の拠点は、中心を画面内へ寄せた候補と端寄せ候補を最後に試す
        // （マーカーが端にあると通常候補が全て画面外・上部ボタン下へ出て脱落するため）
        const farCandEnd = labelCands.length; // 第3候補列の終端（並べ替え範囲を固定する）
        const clampX = Math.max(6, Math.min(w - tw - 6, pos.x - tw * 0.5));
        labelCands.push([clampX, pos.y + radius + 12], [clampX, pos.y - radius - 5],
          [6, pos.y + 3.5], [w - tw - 6, pos.y + 3.5], [clampX, 54], [clampX, h - 34],
          [6, pos.y + radius + 12], [w - tw - 6, pos.y + radius + 12],
          [6, pos.y - radius - 5], [w - tw - 6, pos.y - radius - 5]);
        // 端拠点専用の内寄せ候補2段（2026-12-24）: 画面端64px以内のtier2/3は
        // 中心を画面内へ16px・32px寄せた候補を、遠方候補列（第3候補列）より前に試す
        // （監査2026-12-24: 最後尾では初期表示の救済にも配置の近さにも寄与しなかった。
        // 閾値64pxは優先度の端加点と統一、tier2の端脱落も対象に含めた）。
        // 優先度（端+14）は据え置き、離れた候補には引き出し線が付く（ci>=8）。
        const innerCands = [];
        if (bTier >= 2 && (pos.x < 64 || pos.x > w - 64 || pos.y < 64 || pos.y > h - 64)) {
          const inDx = pos.x < 64 ? 1 : pos.x > w - 64 ? -1 : 0;
          const inDy = pos.y < 64 ? 1 : pos.y > h - 64 ? -1 : 0;
          for (const step of [16, 32]) {
            const cx = pos.x + inDx * step, cy = pos.y + inDy * step;
            const ix = Math.max(6, Math.min(w - tw - 6, cx - tw * 0.5));
            innerCands.push(
              [ix, cy + radius + 12], [ix, cy - radius - 5],
              [Math.max(6, Math.min(w - tw - 6, cx + radius + 5)), cy + 3.5],
              [Math.max(6, Math.min(w - tw - 6, cx - tw - radius - 5)), cy + 3.5],
              [ix, cy + radius + 26], [ix, cy - radius - 19],
              [Math.max(6, Math.min(w - tw - 6, cx + radius + 5)), cy + radius + 12],
              [Math.max(6, Math.min(w - tw - 6, cx - tw - radius - 5)), cy + radius + 12],
              [Math.max(6, Math.min(w - tw - 6, cx + radius + 5)), cy - radius - 5],
              [Math.max(6, Math.min(w - tw - 6, cx - tw - radius - 5)), cy - radius - 5]);
          }
        }
        if (innerCands.length) labelCands.splice(18, 0, ...innerCands); // 第2候補列の後・遠方列の前
        // 散らした拠点はグループ重心から外向き、海判定拠点は陸側の候補を優先し、
        // 左寄せ積層と海上へのラベルはみ出しを避ける
        const prefAngle = typeof node.labelAngle === 'number' ? node.labelAngle : landwardLabelAngle(b);
        if (typeof prefAngle === 'number') {
          const ox = Math.cos(prefAngle), oy = Math.sin(prefAngle);
          const outward = (a, b2) => ((b2[0] + tw / 2 - pos.x) * ox + (b2[1] - pos.y) * oy) - ((a[0] + tw / 2 - pos.x) * ox + (a[1] - pos.y) * oy);
          // 候補列の順序（近い列優先）は保ち、各列内だけ外向き方位で並べ替える
          for (const [from, to] of [[0, 8], [8, 18], [18 + innerCands.length, farCandEnd + innerCands.length]]) {
            labelCands.splice(from, to - from, ...labelCands.slice(from, to).sort(outward));
          }
        }
        let labelPlaced = false;
        for (let ci = 0; ci < labelCands.length; ci++) {
          const [lx, ly] = labelCands[ci];
          if (drawHaloLabel(ctx, bLabel, lx, ly, bFont, isSel ? '#ffffff' : hasShortage ? '#fde68a' : bTier === 1 ? '#ffffff' : bTier === 2 ? '#e8f0f8' : '#cbd8e4', bAccent, w, h, occupied, bTier >= 3 && !isSel ? 11 : 12, labelAlpha * nodeAlphaOf(node) > 0.2 ? { type: 'base', item: b } : null, { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] }, bLabelOpts)) {
            if (ci >= 8) { // 遠方候補は引き出し線でマーカーとの対応を示す（全ラベル後にまとめて描く）
              const tx = Math.max(lx, Math.min(lx + tw, pos.x)), ty = Math.max(ly - 9, Math.min(ly + 3, pos.y));
              leaderLines.push([pos.x, pos.y, tx, ty, labelAlpha * nodeAlphaOf(node)]); // 引き出し線もラベルと同じ実効濃度（監査2026-12-21）
            }
            labelPlaced = true;
            break;
          }
        }
        if (!labelPlaced) {
          // 最終手段: 小さい文字で再試行する（脱落より読める小さいラベルを優先。tier1・選択中も対象）
          const smallFont = (isSel || bTier === 1) ? 'bold 9px sans-serif' : '8.5px sans-serif';
          const smallSpacing = bTier === 1 ? 0.8 : 0;
          const stw = spacedTextWidth(ctx, bLabel, smallFont, smallSpacing);
          const smallCands = [];
          for (const d of [12, 26, 40, 56, 72, 90, 110]) {
            smallCands.push([pos.x - stw * 0.5, pos.y - radius - d], [pos.x - stw * 0.5, pos.y + radius + d + 7],
              [pos.x + radius + d, pos.y + 3.5], [pos.x - stw - radius - d, pos.y + 3.5],
              [pos.x + radius + d * 0.8, pos.y - radius - d * 0.7], [pos.x - stw - radius - d * 0.8, pos.y - radius - d * 0.7],
              [pos.x + radius + d * 0.8, pos.y + radius + d * 0.7 + 7], [pos.x - stw - radius - d * 0.8, pos.y + radius + d * 0.7 + 7]);
          }
          let smallPlaced = false;
          for (const [lx, ly] of smallCands) {
            if (drawHaloLabel(ctx, bLabel, lx, ly, smallFont, isSel ? '#ffffff' : hasShortage ? '#fde68a' : '#e2e8f0', bAccent, w, h, occupied, 11, labelAlpha * nodeAlphaOf(node) > 0.2 ? { type: 'base', item: b } : null, { tag: `baseLabel:${b.id}`, exempt: [`baseMarker:${b.id}`] }, { spacing: smallSpacing, accentWidth: 1.0 })) {
              const tx = Math.max(lx, Math.min(lx + stw, pos.x)), ty = Math.max(ly - 8, Math.min(ly + 3, pos.y));
              leaderLines.push([pos.x, pos.y, tx, ty, labelAlpha * nodeAlphaOf(node)]); // 引き出し線もラベルと同じ実効濃度（監査2026-12-21）
              smallPlaced = true;
              break;
            }
          }
          if (!smallPlaced) {
            // 最終フォールバック（横画面残り2026-12-26）: 離散候補格子が空き矩形を拾えない
            // 過密地（満州・北海道）の脱落救済。全候補失敗時のみ発動し既存配置は変えない。
            // 8px文字（tier3は通常8.5pxで再試行が小さくなっていなかった）＋隙間1px＋
            // 自小装飾（刻み・地形点）免除で、マーカー中心から半径112px以内を4px刻みで
            // 近い順に走査する。占有は検索範囲で事前絞り込みし早期終了する。
            const fbFont = (isSel || bTier === 1) ? 'bold 9px sans-serif' : '8px sans-serif';
            const fbSpacing = bTier === 1 ? 0.8 : 0;
            const ftw = spacedTextWidth(ctx, bLabel, fbFont, fbSpacing);
            const nearOcc = occupied.filter((e) => e.x < pos.x + 120 + ftw * 0.5 && e.x + e.w > pos.x - 120 - ftw
              && e.y < pos.y + 120 && e.y + e.h > pos.y - 120);
            const fbExempt = new Set([`baseMarker:${b.id}`, `baseDecorMinor:${b.id}`]);
            for (const [, dx, dy] of FB_OFFSETS) {
              const lx = pos.x + dx - ftw * 0.5, ly = pos.y + dy + 3.5;
              const rect = { x: lx - 3, y: ly - 9, w: ftw + 6, h: 10 };
              // 自マーカーを覆う候補は除外（監査2026-12-26: 通化で中心一致しマーカーが消えた）
              if (rect.x < pos.x && rect.x + rect.w > pos.x
                && rect.y < pos.y && rect.y + rect.h > pos.y) continue;
              if (rect.x < LABEL_BOUNDS.left || rect.x + rect.w > w - LABEL_BOUNDS.right
                || rect.y < LABEL_BOUNDS.top || rect.y + rect.h > h - LABEL_BOUNDS.bottom) continue;
              if (rect.x + rect.w > w - LABEL_BOUNDS.cornerRight && rect.y + rect.h > h - LABEL_BOUNDS.cornerBottom) continue;
              if (nearOcc.some((e) => !fbExempt.has(e.ownerTag)
                && !(rect.x + rect.w + 1 < e.x || e.x + e.w + 1 < rect.x || rect.y + rect.h + 1 < e.y || e.y + e.h + 1 < rect.y))) continue;
              if (drawHaloLabel(ctx, bLabel, lx, ly, fbFont, isSel ? '#ffffff' : hasShortage ? '#fde68a' : '#e2e8f0', bAccent, w, h, occupied, 10, labelAlpha * nodeAlphaOf(node) > 0.2 ? { type: 'base', item: b } : null, { tag: `baseLabel:${b.id}`, exempt: [...fbExempt] }, { spacing: fbSpacing, accentWidth: 1.0, gapX: 1, gapY: 1 })) {
                const tx = Math.max(lx, Math.min(lx + ftw, pos.x)), ty = Math.max(ly - 8, Math.min(ly + 3, pos.y));
                if (Math.hypot(tx - pos.x, ty - pos.y) > 12) leaderLines.push([pos.x, pos.y, tx, ty, labelAlpha * nodeAlphaOf(node)]);
                break;
              }
            }
          }
        }
        ctx.restore();
      }
      // 詳細表示の段階分け: 選択中・交戦中・主要拠点のみ施設+守備の全文。
      // それ以外は超詳細ズームでも港/空の簡略表示だけにし、文字の氾濫を防ぐ（敵の正確値は出さない）
      deferredBaseDetails.push({ prio: (isSel || gbMain.visible) ? 0 : bTier === 1 ? 1 : 2, draw: () => {
        ctx.save();
      const detailFull = isSel || gbMain.visible || bTier === 1;
      // 選択中・交戦中は初期倍率（詳細表示開始）でも詳細を出す。主要拠点の全文は14以上、簡略は20以上
      const detailThreshold = (isSel || gbMain.visible) ? DETAIL_SCALE : 14;
      const detailTextAlpha = lodAlpha(s, detailThreshold) * (detailFull ? 1 : lodAlpha(s, 20));
      if (detailTextAlpha > 0.01) {
        ctx.globalAlpha *= detailTextAlpha;
        const parts = [];
        const friendlyDisclosure = logi?.isFriendlyDisclosureBase
          ? logi.isFriendlyDisclosureBase(b, playerSide) : isFriendlyBase;
        if (friendlyDisclosure) {
          const scaleWord = (lv) => lv >= 4 ? '大' : lv >= 2 ? '中' : '小';
          if ((b.portLv || 0) > 0) parts.push(isOwnBase ? (b.riverPort ? `河川港${b.portLv}` : `港${b.portLv}`) : `${b.riverPort ? '河川港' : '港'}${scaleWord(b.portLv)}規模`);
          if ((b.airbaseLv || 0) > 0) parts.push(isOwnBase ? `空${b.airbaseLv}` : `空${scaleWord(b.airbaseLv)}規模`);
          if (detailFull && Number.isFinite(fortEstBand) && fortEstBand > 0) parts.push(isOwnBase ? `要塞${b.fortLevel}` : `要塞${scaleWord(fortEstBand)}規模と推定`);
        } else if (detailFull) {
          const estScale = logi?.estimateBaseForObserver?.(b, playerSide, curTurn);
          if (estScale?.inspected && estScale.ageTurns <= 5) {
            const snapS = b.intel?.[playerSide];
            if (Number.isFinite(snapS?.estPortLv) || Number.isFinite(snapS?.estAirbaseLv)) {
              const scaleScore = (snapS?.estPortLv || 0) + (snapS?.estAirbaseLv || 0);
              parts.push(`施設${scaleScore >= 7 ? '大' : scaleScore >= 4 ? '中' : '小'}規模と推定`);
            }
          }
        }
        const friendlyUnits = (b.groundUnits || []).filter((u) => !u.marching && (u.manpower || 0) > 0 && (u.owner === playerSide || logi?.isAlliedFaction?.(u.owner, playerSide))); // 行軍中・0名は守備に数えない
        if (detailFull && friendlyDisclosure && friendlyUnits.length) {
          const men = friendlyUnits.reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
          const ownMen = friendlyUnits.filter((u) => u.owner === playerSide)
            .reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
          if (men > 0) parts.push(isOwnBase && ownMen === men
            ? `守備${men >= 10000 ? `約${(men / 10000).toFixed(1)}万` : `${men}名`}`
            : `守備${logi?.overviewCountText ? logi.overviewCountText(men, { key: b.id, observer: playerSide, turn: curTurn, kind: 'allyMapGarrison' }, '名') : '規模不明'}規模`);
        }
        if (parts.length) {
          const dText = parts.join('・');
          ctx.font = '8.5px sans-serif'; const dtw = ctx.measureText(dText).width;
          // 詳細文は自ラベルと衝突させる（マーカーだけ免除）。候補は上下左右＋遠方まで持たせ脱落を減らす
          const detailCands = [];
          for (const d of [22, 36, 50]) {
            detailCands.push([pos.x - dtw / 2, pos.y + radius + d], [pos.x - dtw / 2, pos.y - radius - d + 6],
              [pos.x + radius + 6 + (d - 22), pos.y + 3.5], [pos.x - dtw - radius - 6 - (d - 22), pos.y + 3.5],
              [pos.x + radius + 5 + (d - 22) * 0.8, pos.y + radius + d * 0.7], [pos.x - dtw - radius - 5 - (d - 22) * 0.8, pos.y + radius + d * 0.7],
              [pos.x + radius + 5 + (d - 22) * 0.8, pos.y - radius - d * 0.7 + 6], [pos.x - dtw - radius - 5 - (d - 22) * 0.8, pos.y - radius - d * 0.7 + 6]);
          }
          for (const [lx, ly] of detailCands) {
            if (tryPlaceLabel(ctx, dText, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: `baseDetail:${b.id}`, exempt: [`baseMarker:${b.id}`] })) {
              fillHaloText(ctx, dText, lx, ly, 'rgba(190,225,255,0.92)');
              break;
            }
          }
        }
        // 兵科アイコンは選択中・交戦中のみ（関西圏等の過密解消）
        if ((isSel || gbMain.visible) && friendlyUnits.length) { // 敵拠点で交戦中でも自軍攻撃部隊の兵科は出す
          const byBranch = {};
          friendlyUnits.forEach((u) => { const g = BRANCH_GLYPH[u.category] || '他'; byBranch[g] = (byBranch[g] || 0) + Math.max(0, u.manpower || 0); });
          const glyphs = Object.entries(byBranch).sort((a, b2) => b2[1] - a[1]).slice(0, 5).map(([g]) => g);
          const iconW = glyphs.length * 13;
          const iconRowY = [pos.y - radius - 15, pos.y + radius + 38, pos.y - radius - 28, pos.y + radius + 52, pos.y - radius - 42].find((gy) => {
            const rect = { x: pos.x - iconW / 2, y: gy - 6, w: iconW, h: 12 };
            return rect.x >= LABEL_BOUNDS.left && rect.x + rect.w <= w - LABEL_BOUNDS.right && rect.y >= LABEL_BOUNDS.top && rect.y + rect.h <= h - LABEL_BOUNDS.bottom
              && !occupied.some((e) => e.ownerTag !== `baseMarker:${b.id}` && !(rect.x + rect.w + 3 < e.x || e.x + e.w + 3 < rect.x || rect.y + rect.h + 2 < e.y || e.y + e.h + 2 < rect.y));
          });
          if (iconRowY !== undefined) glyphs.forEach((g, i) => {
            const gx = pos.x + (i - (glyphs.length - 1) / 2) * 13, gy = iconRowY;
            occupied.push({ x: gx - 6, y: gy - 6, w: 12, h: 12, ownerTag: `baseGlyph:${b.id}` });
            ctx.fillStyle = 'rgba(10,32,54,0.92)'; ctx.strokeStyle = col; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.arc(gx, gy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 7.5px sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(g, gx, gy + 2.6); ctx.textAlign = 'left';
          });
        }
      }
        ctx.restore();
      } });
      ctx.restore();
    });
    if (leaderLines.length) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.9;
      leaderLines.forEach(([x1, y1, x2, y2, la]) => { ctx.save(); ctx.globalAlpha *= (la ?? 1); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore(); });
      ctx.restore();
    }
    deferredBaseDetails.sort((a, b2) => a.prio - b2.prio).forEach((d) => d.draw());

  }

  function drawLayerGhostsAndFleets(env) {
    const { ctx, w, h, state, logi, bases, allFleets, playerSide, eraYear, eraMonth, selType, selId, s, visibleFleets, seaFleets, curTurn, occupied, animPos } = env;
    // 6.5 最終確認位置（索敵の霧: 接触を失った敵艦隊の残像）
    ctx.save();
    // 鮮度は拠点推定と統一し推定値は5ターン超で失効。最終確認位置の残像だけは
    // 偵察技術「接触残像6〜8ターン」で延びる（規模帯表示のまま。監査2026-12-26）
    const lastContactMaxAge = state?.factions?.[playerSide]?.reconDoctrine?.lastContactTurns || 5; // 接触残像の技術効果（6〜8ターン）は残像表示だけの例外。推定値の鮮度は5ターンで失効
    lastContacts.forEach((c, fid) => {
      const age = curTurn - c.turn;
      // 入港・沈没など真状態で残像を消すと、その消失から入港/沈没が推測できるため
      // 年齢だけで消す（真値漏れ4〜6）
      if (age < 0) { lastContacts.delete(fid); return; }
      if (age <= 0 || age > lastContactMaxAge) { if (age > lastContactMaxAge) lastContacts.delete(fid); return; }
      if (visibleFleets.some((f) => f.id === fid)) return;
      const p = geoToPixel(c.lat, c.lon, w, h);
      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) return;
      // 1〜2ターン前は薄く、3〜5ターン前はさらに薄く規模帯表示へ落とす
      const alpha = age <= 2 ? 0.62 - age * 0.08 : Math.max(0.18, 0.42 - (age - 2) * 0.08);
      ctx.strokeStyle = `rgba(248,113,113,${alpha})`; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, 9 + age * 3, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(248,113,113,${alpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
      const label = age <= 2
        ? `${c.label || '最終確認'}・${age}ターン前`
        : `敵艦隊（規模：${c.sizeBand || '不明'}）・${age}ターン前`;
      ctx.font = '8.5px sans-serif';
      if (tryPlaceLabel(ctx, label, p.x + 10, p.y + 3, '8.5px sans-serif', w, h, occupied, 11, 2, 8)) fillHaloText(ctx, label, p.x + 10, p.y + 3, ctx.fillStyle);
    });
    ctx.restore();

    // 7. 外洋艦隊・船団
    const routeEtaShown = new Set(); // 選択艦隊の到着見込みを宛先と艦隊脇で二重に出さない
    seaFleets.forEach((f) => {
      if (!f.waypoints?.length || f.owner !== playerSide) return;
      // 点列の同一性を保って平滑化縮小率キャッシュを効かせ、画面外は陸地判定前に弾く（監査2026-12-21）
      const sig = `${f.lat},${f.lon}|${f.waypoints.map((p) => p.join(',')).join(';')}`;
      let cachedRoute = fleetRoutePtsCache.get(f);
      if (!cachedRoute || cachedRoute.sig !== sig) {
        cachedRoute = { sig, geoPts: [[f.lat, f.lon], ...f.waypoints] };
        fleetRoutePtsCache.set(f, cachedRoute);
      }
      const geoPts = cachedRoute.geoPts;
      const pts = geoPts.map(([lat, lon]) => geoToPixel(lat, lon, w, h)), isSel = selType === 'fleet' && selId === f.id;
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      if (!isSel && isBoxOffscreen({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, w, h, 28)) return;
      ctx.save(); ctx.strokeStyle = isSel ? '#60a5fa' : 'rgba(96,165,250,0.55)'; ctx.lineWidth = isSel ? 2.2 : 1.3; ctx.setLineDash([5, 3]);
      traceSmoothCommands(ctx, buildSmoothPathCommands(pts, Math.min(20, 4 * s), geoPts, w, h, true)); ctx.stroke(); ctx.setLineDash([]);
      pts.slice(1).forEach((p, i) => { const last = i === pts.length - 2; ctx.fillStyle = last ? '#60a5fa' : '#bae6fd'; ctx.beginPath(); ctx.arc(p.x, p.y, last ? 4 : 2.8, 0, Math.PI * 2); ctx.fill(); });
      if (isSel && logi?.calcFleetRouteStats) {
        const rs = logi.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner], { strategic: true }), estT = global.SolomonConstants.hoursToStrategicTurnsCeil(rs.hours, 1), endPt = pts[pts.length - 1];
        if (drawHaloLabel(ctx, `約${estT}ターン (${rs.nm}nm)`, endPt.x + 7, endPt.y + 3, 'bold 9px sans-serif', '#bae6fd', '#60a5fa', w, h, occupied, 12)) routeEtaShown.add(f.id);
      }
      ctx.restore();
    });

    const fleetNodes = computeFleetScreenNodes(seaFleets, w, h, animPos, { playerSide, selType, selId });
    // 艦隊マーカー・航跡の占有は拠点ラベル配置前（drawLayerBases）に登録済み
    const fleetLabelPrio = (nd) => (selType === 'fleet' && selId === nd.fleet.id) ? 0 : (nd.fleet.owner === playerSide) ? 1 : 2;
    fleetNodes.sort((a, b2) => fleetLabelPrio(a) - fleetLabelPrio(b2));
    fleetNodes.forEach(({ fleet: f, baseX, baseY, x: ox, y: oy }) => {
      if (ox < -30 || ox > w + 30 || oy < -30 || oy > h + 30) return;
      const alive = (f.ships || []).filter((sh) => !sh.sunk), isSel = selType === 'fleet' && selId === f.id;
      const rqCol = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
      const col = (f.owner !== playerSide && !logi?.isAlliedFaction?.(f.owner, playerSide) && rqCol <= 1)
        ? '#94a3b8' : resolveDiplomaticColor(f.owner, playerSide, eraYear, eraMonth); // 精度1では所属色で陣営を漏らさない
      const rq0 = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
      const isFriendlyFleet = f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide);
      const est0 = isFriendlyFleet ? null
        : fleetDisplayEstimate(f, rq0, playerSide, eraYear, curTurn, state);
      // 描き分けは推定の範囲内のみ（精度1=汎用船体、精度2=空母含む可能性で空母形、
      // 精度3=推定艦種構成、自軍=真値）。誤認した艦種で描く。
      const roles = isFriendlyFleet
        ? alive.map((sh) => global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role || 'DD') : [];
      const hasCV = isFriendlyFleet
        ? roles.some((r) => global.SolomonConstants.CARRIER_ROLES.includes(r))
        : rq0 >= 2 && est0?.topCategory === 'CV';
      const hasBB = isFriendlyFleet ? roles.includes('BB')
        : rq0 >= 3 && est0?.topCategory === 'BB';
      const isSubFleet = isFriendlyFleet
        ? (f.type === 'SS' || (roles.length && roles.every((r) => r === 'SS')))
        : rq0 >= 3 && est0?.topCategory === 'SS';
      const isConvoy = isFriendlyFleet
        ? (f.type === 'TP' || (roles.length && roles.filter((r) => r === 'TP').length >= Math.max(1, roles.length / 2)))
        : rq0 >= 3 && est0?.topCategory === 'AUX';
      const sizeCount = isFriendlyFleet ? alive.length : (est0?.count || 4);
      const mR = 5 + Math.min(4.5, Math.sqrt(sizeCount) * 1.15) + (hasBB ? 1 : 0);
      // 第5段階5a: 船体シルエット＋航跡。進路（艦首の向き・航跡）は精度3未満の敵には
      // 出さず固定向きにする。描き分けも接触精度の範囲内のみ（従来ルール維持）。
      const course = fleetCourse(f, baseX, baseY, w, h, playerSide, eraYear, eraMonth, bases, allFleets, { curTurn, state });
      const heading = course.heading;
      const hullKind = isSubFleet ? 'sub' : isConvoy ? 'convoy' : hasCV ? 'cv' : hasBB ? 'bb' : 'dd';
      const halfLen = mR + 4.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(ox, oy); ctx.stroke();
      const wakeScale = lodAlpha(s, 2.2); // 広域では航跡を短く薄くする
      if (course.wake && wakeScale > 0.01) { // 航跡: 後方へ開くV字。遠いほど薄く（区間ごとに濃さを落とす）
        ctx.lineCap = 'round';
        [-1, 1].forEach((sgn) => {
          for (let seg = 0; seg < 4; seg++) {
            const t0 = seg / 4, t1 = (seg + 1) / 4;
            const at = (t) => {
              const back = halfLen + 2 + t * 30 * wakeScale, side = sgn * (2 + t * 11 * wakeScale);
              return [ox - Math.cos(heading) * back - Math.sin(heading) * side,
                oy - Math.sin(heading) * back + Math.cos(heading) * side];
            };
            ctx.strokeStyle = `rgba(190,228,252,${(0.42 * wakeScale * (1 - t0)).toFixed(3)})`; ctx.lineWidth = 1.3;
            ctx.beginPath(); ctx.moveTo(...at(t0)); ctx.lineTo(...at(t1)); ctx.stroke();
          }
        });
      }
      if (isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.3; ctx.beginPath(); ctx.arc(ox, oy, halfLen + 5, 0, Math.PI * 2); ctx.stroke(); }
      // 精度1は破線円で「反応」であることを示す（艦種・針路は出さない）
      if (!isFriendlyFleet && rq0 <= 1) {
        ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(ox, oy, halfLen + 3, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      drawFleetHull(ctx, ox, oy, halfLen, heading, col, hullKind);
      // 精度2は8方位の推定針路矢印だけ（航跡なし・船体は固定向き）
      if (!isFriendlyFleet && rq0 === 2 && typeof est0?.headingDeg === 'number') {
        const rad = (est0.headingDeg - 90) * Math.PI / 180;
        const ax = ox + Math.cos(rad) * (halfLen + 11), ay = oy + Math.sin(rad) * (halfLen + 11);
        ctx.strokeStyle = col; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ox + Math.cos(rad) * (halfLen + 2), oy + Math.sin(rad) * (halfLen + 2));
        ctx.lineTo(ax, ay); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax - Math.cos(rad - 0.45) * 5, ay - Math.sin(rad - 0.45) * 5);
        ctx.lineTo(ax - Math.cos(rad + 0.45) * 5, ay - Math.sin(rad + 0.45) * 5);
        ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      }

      const fLabel = fleetIntelLabel(f, rq0, playerSide, eraYear, eraMonth, curTurn, state);
      const fFont = isSel ? 'bold 10px sans-serif' : '9.5px sans-serif';
      ctx.font = fFont; const tw = ctx.measureText(fLabel).width;
      const fCands = [];
      for (const d of [0, 16, 32, 48]) {
        fCands.push([ox + 12 + d, oy + 3.5], [ox - tw * 0.5, oy + 19 + d], [ox - tw - 12 - d, oy + 3.5], [ox - tw * 0.5, oy - 14 - d],
          [ox + 11 + d * 0.8, oy - 13 - d * 0.7], [ox - tw - 11 - d * 0.8, oy - 13 - d * 0.7],
          [ox + 11 + d * 0.8, oy + 18 + d * 0.7], [ox - tw - 11 - d * 0.8, oy + 18 + d * 0.7]);
      }
      let fPlaced = false;
      for (let ci = 0; ci < fCands.length; ci++) {
        const [lx, ly] = fCands[ci];
        if (drawHaloLabel(ctx, fLabel, lx, ly, fFont, isSel ? '#ffffff' : '#e2e8f0', isSel ? '#ffffff' : col, w, h, occupied, 12, { type: 'fleet', item: f }, { tag: `fleetLabel:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) {
          if (ci >= 8) { // 遠方候補は引き出し線で対応を示す
            const tx = Math.max(lx, Math.min(lx + tw, ox)), ty = Math.max(ly - 9, Math.min(ly + 3, oy));
            ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
          }
          fPlaced = true;
          break;
        }
      }
      if (!fPlaced) {
        // 小文字再試行（2026-12-24）: 脱落より読める小さいラベルを優先する
        const smallFont = '8.5px sans-serif';
        ctx.font = smallFont; const stw = ctx.measureText(fLabel).width;
        const sCands = [];
        for (const d of [0, 14, 28, 44, 62]) {
          sCands.push([ox + 11 + d, oy + 3.5], [ox - stw * 0.5, oy + 17 + d], [ox - stw - 11 - d, oy + 3.5], [ox - stw * 0.5, oy - 12 - d],
            [ox + 10 + d * 0.8, oy - 11 - d * 0.7], [ox - stw - 10 - d * 0.8, oy - 11 - d * 0.7],
            [ox + 10 + d * 0.8, oy + 16 + d * 0.7], [ox - stw - 10 - d * 0.8, oy + 16 + d * 0.7]);
        }
        for (const [lx, ly] of sCands) {
          if (drawHaloLabel(ctx, fLabel, lx, ly, smallFont, isSel ? '#ffffff' : '#e2e8f0', isSel ? '#ffffff' : col, w, h, occupied, 11, { type: 'fleet', item: f }, { tag: `fleetLabel:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) {
            const tx = Math.max(lx, Math.min(lx + stw, ox)), ty = Math.max(ly - 8, Math.min(ly + 3, oy));
            ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.restore();
            break;
          }
        }
      }
      if (f.owner === playerSide && f.waypoints?.length && lodAlpha(s, LOD_BOUNDARIES[1]) > 0.01 && !routeEtaShown.has(f.id) && logi?.calcFleetRouteStats) {
        const rs = logi.calcFleetRouteStats(f, undefined, state?.factions?.[f.owner], { strategic: true });
        if (!(rs.hours > 0) || !(rs.nm > 0)) { /* 到着済み相当はETAを出さない */ }
        else {
        const etaT = global.SolomonConstants.hoursToStrategicTurnsCeil(rs.hours, 1);
        const endWp = f.waypoints[f.waypoints.length - 1];
        const destBase = bases.map((b) => ({ b, d: logi.calcNauticalMiles(b.lat, b.lon, endWp[0], endWp[1]) }))
          .filter((x) => x.d <= 70).sort((a, b2) => a.d - b2.d)[0]?.b;
        const etaText = destBase ? `→${destBase.short} 約${etaT}ターン` : `約${etaT}ターン（${rs.nm}nm）`;
        ctx.font = '8.5px sans-serif'; const etw = ctx.measureText(etaText).width;
        for (const [lx, ly] of [[ox - etw / 2, oy + mR + 24], [ox - etw / 2, oy - mR - 18], [ox + mR + 8, oy + mR + 16], [ox - etw - mR - 8, oy + mR + 16], [ox - etw / 2, oy + mR + 38]]) {
          if (tryPlaceLabel(ctx, etaText, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: `fleetEta:${f.id}`, exempt: [`fleetMarker:${f.id}`] })) {
            fillHaloText(ctx, etaText, lx, ly, `rgba(147,197,253,${(0.95 * lodAlpha(s, LOD_BOUNDARIES[1])).toFixed(3)})`);
            break;
          }
        }
        }
      }
      ctx.restore();
    });

  }

  function drawLayerAnimationAndLabels(env) {
    const { ctx, w, h, state, bases, allFleets, playerSide, eraYear, eraMonth, s, seaFleets, occupied, deferredLabels, anim, animT, animPos } = env;
    // 7.5 戦況アニメーション（航跡・交戦パルス）
    if (anim && animT < 1) {
      ctx.save();
      seaFleets.forEach((f) => {
        const from = anim.from?.[f.id]; if (!from) return;
        // 移動線も船体向き・航跡と同じ接触精度ゲートを通す（精度1・2で進路を漏らさない。監査2026-12-21）
        const cur0 = animPos(f), truePos = geoToPixel(f.lat, f.lon, w, h);
        if (!fleetCourse(f, truePos.x, truePos.y, w, h, playerSide, eraYear, eraMonth, bases, allFleets, { curTurn: state?.currentTurn || 1, state }).courseKnown) return;
        const fromDisp = fleetDisplayPosition(f, bases, allFleets, playerSide,
          eraYear, eraMonth, state?.currentTurn || 1, state, from[0], from[1]);
        const a = geoToPixel(fromDisp.lat, fromDisp.lon, w, h), cur = cur0, b = geoToPixel(cur.lat, cur.lon, w, h);
        if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return;
        const dc = DIPLOMATIC_PALETTE[resolveDiplomaticClass(f.owner, playerSide, eraYear, eraMonth)]; ctx.strokeStyle = `rgba(${dc[0]},${dc[1]},${dc[2]},0.55)`;
        ctx.lineWidth = 1.6; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      });
      (anim.markers || []).forEach((m) => {
        const p = geoToPixel(m.lat, m.lon, w, h);
        [0, 0.35, 0.7].forEach((off) => {
          const t = (animT + off) % 1;
          ctx.strokeStyle = `rgba(239,68,68,${(0.85 * (1 - t)).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(p.x, p.y, 6 + t * 34, 0, Math.PI * 2); ctx.stroke();
        });
        ctx.fillStyle = '#ef4444'; ctx.font = 'bold 13px sans-serif';
        ctx.fillText('⚔', p.x - 7, p.y + 5);
        occupied.push({ x: p.x - 9, y: p.y - 9, w: 18, h: 18, ownerTag: 'animMarker' });
        if (m.label) {
          ctx.font = 'bold 9px sans-serif'; const mtw = ctx.measureText(m.label).width;
          for (const [lx, ly] of [[p.x + 12, p.y + 3], [p.x - mtw * 0.5, p.y + 20], [p.x - mtw - 12, p.y + 3], [p.x - mtw * 0.5, p.y - 14]]) {
            if (tryPlaceLabel(ctx, m.label, lx, ly, 'bold 9px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'animLabel', exempt: ['animMarker'] })) {
              fillHaloText(ctx, m.label, lx, ly, '#fecaca');
              break;
            }
          }
        }
      });
      ctx.restore();
    }

    // 7.6 天候・援蒋ラベル（拠点/艦隊ラベルの後に配置）。情報ラベル（prio2）は
    // 地理ラベルより後に回し、海域名等の正式名を先に確保する（第3段階で順序是正）
    const sortedDeferred = deferredLabels.sort((a, b2) => (a.prio ?? 1) - (b2.prio ?? 1));
    ctx.save(); sortedDeferred.filter((fn) => (fn.prio ?? 1) < 2).forEach((fn) => fn()); ctx.restore();
    drawGridLabels(env); // 格子目盛りは最後（占有と重なれば目盛り側が消える）

    // 8. 地理ラベル・コンパスローズ・海里スケールバー＆倍率・LOD階層表示
    ctx.save();
    // 配置優先度は階層の重み×現在の濃さ（小海峡が本州・日本海より先に場所を取らない。監査2026-12-21）
    const geoAlphaOf = (gl) => gl.level === 'wide' ? lodBandAlpha(s, 0, 4.5)
      : gl.level === 'medium' ? lodBandAlpha(s, 1.15, 17)
      : gl.level === 'detail' ? lodAlpha(s, 6.5)
      : gl.level === 'strait' ? lodAlpha(s, 8.5)
      : lodBandAlpha(s, 1.6, 14);
    const GEO_WEIGHT = { wide: 5, medium: 4, region: 3, detail: 2, strait: 1 };
    GEO_LABELS_SORTED.map((gl) => [gl, geoAlphaOf(gl)])
      .filter(([, a]) => a > 0.01)
      .sort((a, b) => (GEO_WEIGHT[b[0].level] * b[1]) - (GEO_WEIGHT[a[0].level] * a[1]))
      .forEach(([gl, geoAlpha]) => {
      // 第5段階5a: 字間を空けた明朝で階層を付け、海上は淡青・陸上は淡い砂色。
      // 字間は小倍率ほど狭めて占有幅の膨張による脱落を抑える。
      const p = geoToPixel(gl.lat, gl.lon, w, h), font = gl.level === 'region' ? `600 ${gl.size}px serif` : `italic bold ${gl.size}px serif`;
      const baseSpacing = gl.level === 'wide' ? 6 : gl.level === 'medium' ? 4.5 : gl.level === 'region' ? 2.5 : 1.2;
      // 字間を段階的に狭める再試行段（脱落より字間なしで読める方を優先）
      for (const spacingMul of [1, 0.5, 0]) {
        const spacing = baseSpacing * Math.min(1, 0.45 + 0.12 * s) * spacingMul;
        const gtw = spacedTextWidth(ctx, gl.label, font, spacing), tx = p.x - gtw * 0.5;
        if (p.x < -gtw / 2 - 70 || p.x > w + gtw / 2 + 70 || p.y < -80 || p.y > h + 80) return; // 画面外は候補判定しない
        const onLand = geoLabelOnLand(gl);
        const clampX = Math.max(6, Math.min(w - gtw - 6, tx));
        const cands = [[0, 0], [0, -16], [0, 18], [26, 0], [-26, 0], [0, -32], [0, 36], [52, -14], [-52, -14], [52, 18], [-52, 18]]
          .map(([dx, dy]) => [tx + dx, p.y + dy]);
        cands.push([clampX, p.y], [clampX, p.y - 18], [clampX, p.y + 20]); // 画面端寄せ候補
        for (const [lx, ly] of cands) {
          if (tryPlaceLabel(ctx, gl.label, lx, ly, font, w, h, occupied, 13, 3, 10, null, spacing, gtw)) {
            ctx.font = font;
            fillHaloText(ctx, gl.label, lx, ly,
              onLand ? `rgba(226,216,188,${(0.62 * geoAlpha).toFixed(3)})` : `rgba(168,214,242,${(0.62 * geoAlpha).toFixed(3)})`, spacing);
            return;
          }
        }
      }
    });
    ctx.restore();

    // 情報ラベル（到達率・鮮度・敵推定・制海等）は地理ラベルの後に配置し、
    // 置けなければ消える（拠点名・艦隊名・地理名が先）
    ctx.save(); sortedDeferred.filter((fn) => (fn.prio ?? 1) >= 2).forEach((fn) => fn()); ctx.restore();

    drawCompassRose(ctx, 36, h - 42, 16);

    // 直近ターンの空襲・交戦地点
    (state?.combatMarkers || []).forEach((mk) => {
      const pos = geoToPixel(mk.lat, mk.lon, w, h);
      ctx.save(); ctx.strokeStyle = 'rgba(248,113,113,0.85)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fca5a5'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚔', pos.x, pos.y + 3.5); ctx.textAlign = 'left';
      occupied.push({ x: pos.x - 10, y: pos.y - 10, w: 20, h: 20, ownerTag: 'combatMarker' });
      if (mk.label) {
        ctx.font = '8.5px sans-serif'; const mtw = ctx.measureText(mk.label).width;
        for (const [lx, ly] of [[pos.x - mtw / 2, pos.y + 20], [pos.x - mtw / 2, pos.y - 14], [pos.x + 12, pos.y + 3], [pos.x - mtw - 12, pos.y + 3], [pos.x - mtw / 2, pos.y + 34]]) {
          if (tryPlaceLabel(ctx, mk.label, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'combatLabel', exempt: ['combatMarker'] })) {
            fillHaloText(ctx, mk.label, lx, ly, 'rgba(254,202,202,0.92)');
            break;
          }
        }
      }
      ctx.restore();
    });

    // 出撃中の航空隊（自軍のみ表示。敵航空隊は索敵でしか分からない）
    (state?.airFlights || []).filter((fl) => fl.owner === playerSide).forEach((fl) => {
      const pos = geoToPixel(fl.lat, fl.lon, w, h);
      if (typeof fl.targetLat === 'number') {
        const tp = geoToPixel(fl.targetLat, fl.targetLon, w, h);
        ctx.save(); ctx.strokeStyle = fl.mission === 'recon' ? 'rgba(149,222,100,0.55)' : fl.mission === 'asw' ? 'rgba(45,212,191,0.6)' : 'rgba(255,120,117,0.6)';
        ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(pos.x, pos.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.fillStyle = fl.mission === 'recon' ? '#95de64' : fl.mission === 'asw' ? '#2dd4bf' : '#ff7875'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('✈', pos.x, pos.y + 4); ctx.textAlign = 'left';
      occupied.push({ x: pos.x - 8, y: pos.y - 8, w: 16, h: 16, ownerTag: 'airFlightMarker' });
      const flLabel = fl.shortName || fl.name;
      ctx.font = '8.5px sans-serif'; const ftw = ctx.measureText(flLabel).width;
      for (const [lx, ly] of [[pos.x - ftw / 2, pos.y + 16], [pos.x - ftw / 2, pos.y - 12], [pos.x + 10, pos.y + 3], [pos.x - ftw - 10, pos.y + 3], [pos.x - ftw / 2, pos.y + 30]]) {
        if (tryPlaceLabel(ctx, flLabel, lx, ly, '8.5px sans-serif', w, h, occupied, 11, 2, 8, { tag: 'airFlightLabel', exempt: ['airFlightMarker'] })) {
          fillHaloText(ctx, flLabel, lx, ly, 'rgba(220,240,255,0.9)');
          break;
        }
      }
      ctx.restore();
    });

    if (lodAlpha(s, DETAIL_SCALE) > 0.01 && w >= 360) { // 地形色点の凡例（詳細ズームでフェードイン、左下）
      const legend = [['山地', TERRAIN_DOT.mountain], ['密林', TERRAIN_DOT.jungle], ['河川', TERRAIN_DOT.river], ['市街', TERRAIN_DOT.urban], ['島嶼', TERRAIN_DOT.island], ['平原', TERRAIN_DOT.plain]];
      ctx.save(); ctx.globalAlpha *= lodAlpha(s, DETAIL_SCALE); ctx.font = '8.5px sans-serif';
      ctx.fillStyle = 'rgba(6,18,30,0.78)'; ctx.fillRect(58, h - 38, 120, 30); // コンパス（中心36）の右へ置く
      legend.forEach(([name, col], i) => {
        const lx = 66 + (i % 3) * 38, ly = h - 28 + Math.floor(i / 3) * 14;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx, ly - 3, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(203,225,245,0.9)'; ctx.fillText(name, lx + 6, ly);
      });
      ctx.restore();
    }
    const { nm: chosenNm, widthPx: sbW } = scaleBarSpec(w, h);
    const sbX = w - sbW - 56, sbY = h - 30;
    ctx.save();
    ctx.strokeStyle = 'rgba(155, 214, 255, 0.72)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(sbX, sbY); ctx.lineTo(sbX + sbW, sbY);
    ctx.moveTo(sbX, sbY - 3.5); ctx.lineTo(sbX, sbY + 2);
    ctx.moveTo(sbX + sbW, sbY - 3.5); ctx.lineTo(sbX + sbW, sbY + 2);
    ctx.stroke();
    ctx.font = '8.5px monospace';
    fillHaloText(ctx, '0', sbX - 2, sbY - 5, 'rgba(155, 214, 255, 0.95)');
    fillHaloText(ctx, `${chosenNm}nm`, sbX + sbW - 22, sbY - 5, 'rgba(155, 214, 255, 0.95)');
    ctx.restore();

    const lodNames = ['戦略', '作戦', '地域', '詳細'];
    const lodLabel = w < 560
      ? lodNames[lodStage(s) - 1]
      : ['戦略（近接拠点をまとめて表示）', '作戦（主要拠点・鉄道網）', '地域（拠点名・施設記号・鉄道網）', '詳細（全拠点・鉄道網）'][lodStage(s) - 1];
    const zoomTag = `倍率 x${s.toFixed(1)} | ${lodLabel}`;
    ctx.font = 'bold 9.5px monospace'; const ztw = ctx.measureText(zoomTag).width;
    ctx.fillStyle = 'rgba(6,18,30,0.85)'; ctx.fillRect(w - ztw - 56, h - 22, ztw + 10, 15);
    ctx.fillStyle = 'rgba(155,214,255,0.88)'; ctx.fillText(zoomTag, w - ztw - 51, h - 11);
    // シーレーン折れ線の漸進生成が残っていれば次フレームで続きを描く
    if (env.seaLinkPending && typeof state?.onNeedRedraw === 'function' && !seaLinkRedrawScheduled) {
      seaLinkRedrawScheduled = true;
      state.onNeedRedraw(() => { seaLinkRedrawScheduled = false; });
    }
  }

  // 静的背景キャッシュ（B案質感刷新 第1段階）: 海・陸・地形・水系・国境は状態で変わらないため
  // 余白付きオフスクリーンへ事前描画し、パン中は余白の範囲で画像移動だけにする。
  // 倍率・画面サイズ・DPRが変わるか、余白を超えてパンしたら作り直す。
  // 実canvasが無い環境（スモークの記録型ctx等）では従来どおり直接描く。
  const BG_PAD = 144;
  let bgCache = null, bgCanvas = null, bgRebuildTimer = null, bgRebuildTimerScale = 0;
  const bgCacheStats = { builds: 0, hits: 0, fallbacks: 0, scaledHits: 0 };
  function drawStaticBackground(env) {
    drawLayerSeaAndGrid(env);
    drawLayerLand(env);
  }
  function drawBackground(env) {
    const { ctx, w, h } = env;
    const doc = global.document;
    const dprRaw = typeof ctx.getTransform === 'function' ? ctx.getTransform()?.a : 1;
    const dpr = Number.isFinite(dprRaw) && dprRaw > 0.4 ? Math.min(dprRaw, 3) : 1;
    if (!doc || typeof doc.createElement !== 'function' || typeof global.HTMLCanvasElement === 'undefined') {
      bgCacheStats.fallbacks++;
      drawStaticBackground(env);
      return;
    }
    const dx = view.offsetX - (bgCache?.offsetX ?? 0), dy = view.offsetY - (bgCache?.offsetY ?? 0);
    // 静的層の入力は倍率・画面サイズ・DPR・海岸線データと年月（季節表現と国境の年代変化。
    // 情報レイヤーは動的層）。海岸線が差し替わった場合に古い絵を持ち越さないよう、
    // データ同一性も鍵に含める。年が変わっても古い国境が残らないよう eraYear も鍵に入れる
    const sameFrame = bgCache && bgCache.w === w && bgCache.h === h
      && bgCache.dpr === dpr && bgCache.coast === global.SolomonCoastline
      && bgCache.eraMonth === env.eraMonth && bgCache.eraYear === env.eraYear
      && bgCache.geoData === global.SolomonGeoData; // 季節は月、国境は年、地形・河川・脊梁は地理データ同一性で鍵を取る
    const reusable = sameFrame && bgCache.scale === view.scale
      && Math.abs(dx) <= BG_PAD && Math.abs(dy) <= BG_PAD;
    if (reusable) {
      if (bgRebuildTimer) { clearTimeout(bgRebuildTimer); bgRebuildTimer = null; }
      bgCacheStats.hits++;
    } else if (sameFrame && typeof env.state?.onNeedRedraw === 'function'
      && view.scale / bgCache.scale >= 0.75 && view.scale / bgCache.scale <= 1.34) {
      // ピンチ／ホイール連続ズーム中は毎フレーム全再構築せず、旧背景を倍率比で拡大転写して凌ぎ、
      // 変化が止まってから1回だけ作り直す（監査2026-12-21。転写矩形は投影式からアンカー基準で計算）。
      const k = view.scale / bgCache.scale;
      const destW = (w + BG_PAD * 2) * k, destH = (h + BG_PAD * 2) * k;
      const destX = w * 0.5 + k * (-BG_PAD - w * 0.5 - bgCache.offsetX) + view.offsetX;
      const destY = h * 0.5 + k * (-BG_PAD - h * 0.5 - bgCache.offsetY) + view.offsetY;
      if (destX <= 0 && destY <= 0 && destX + destW >= w && destY + destH >= h) {
        ctx.drawImage(bgCache.canvas, destX, destY, destW, destH);
        bgCacheStats.scaledHits++;
        // 天候アニメの定期再描画で期限を先送りしない（目標倍率が変わった時だけ張り直す）
        if (!bgRebuildTimer || bgRebuildTimerScale !== view.scale) {
          if (bgRebuildTimer) clearTimeout(bgRebuildTimer);
          const needRedraw = env.state.onNeedRedraw;
          bgRebuildTimerScale = view.scale;
          bgRebuildTimer = setTimeout(() => { bgRebuildTimer = null; bgCache = null; needRedraw(() => {}); }, 140);
        }
        return;
      }
    }
    if (!reusable) {
      // canvas要素は再利用し、寸法が変わる時だけ確保し直す（ピンチ中の確保・破棄を避ける）
      if (!bgCanvas || !(bgCanvas instanceof global.HTMLCanvasElement)) bgCanvas = doc.createElement('canvas');
      const canvas = bgCanvas;
      const bgCtx = (canvas instanceof global.HTMLCanvasElement && typeof canvas.getContext === 'function')
        ? canvas.getContext('2d') : null;
      if (!bgCtx || typeof bgCtx.setTransform !== 'function') {
        // オフスクリーン取得失敗（メモリ不足等）で描画全体を落とさず直接描画へ戻す
        bgCacheStats.fallbacks++;
        drawStaticBackground(env);
        return;
      }
      const needW = Math.round((w + BG_PAD * 2) * dpr), needH = Math.round((h + BG_PAD * 2) * dpr);
      if (canvas.width !== needW) canvas.width = needW;
      if (canvas.height !== needH) canvas.height = needH;
      bgCtx.setTransform(dpr, 0, 0, dpr, BG_PAD * dpr, BG_PAD * dpr);
      try {
        drawStaticBackground({ ...env, ctx: bgCtx, bgPad: BG_PAD });
      } catch (e) {
        bgCache = null; bgCacheStats.fallbacks++;
        drawStaticBackground(env);
        return;
      }
      // 描き終えてから差し替える（途中で失敗した半端な絵を再利用しない）
      if (bgRebuildTimer) { clearTimeout(bgRebuildTimer); bgRebuildTimer = null; }
      bgCache = { canvas, w, h, scale: view.scale, dpr, coast: global.SolomonCoastline, geoData: global.SolomonGeoData, eraMonth: env.eraMonth, eraYear: env.eraYear, offsetX: view.offsetX, offsetY: view.offsetY };
      bgCacheStats.builds++;
    }
    // 配置位置と寸法をデバイスピクセル格子へ寄せ、等倍転写の再標本化ぼけを防ぐ（ずれは0.5px未満）
    const snap = (v) => Math.round(v * dpr) / dpr;
    ctx.drawImage(bgCache.canvas, snap((view.offsetX - bgCache.offsetX) - BG_PAD),
      snap((view.offsetY - bgCache.offsetY) - BG_PAD), snap(w + BG_PAD * 2), snap(h + BG_PAD * 2));
  }

  function drawStrategicMap(ctx, w, h, state) {
    if (!view.initialized) resetView(w, h);
    const logi = global.SolomonLogistics, world = global.SolomonStrategicWorld;
    const bases = state?.bases || [], allFleets = state?.fleets || [], zones = world?.STRATEGIC_SEA_ZONES || [];
    const railways = global.SolomonHistorical?.allRailwayDefs?.(state) || world?.STRATEGIC_RAILWAYS || [], autoConvoys = state?.autoConvoys || [], landConvoys = state?.landConvoys || [];
    const aidRoutes = state?.aidRoutes || {}, aidDefs = world?.AID_CHIANG_ROUTES || [];
    const playerSide = state?.playerSide || 'JP', eraYear = state?.eraYear || 1935, eraMonth = state?.eraMonth || 1;
    const selType = state?.selectedType || 'base', selId = state?.selectedId || null, s = view.scale;

    const visibleFleets = allFleets.filter((f) => isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    const seaFleets = visibleFleets.filter((f) => !f.dockedBaseId);
    const curTurn = state?.currentTurn || 1;
    visibleFleets.forEach((f) => {
      if (f.owner !== playerSide && !logi?.isAlliedFaction?.(f.owner, playerSide) && !f.dockedBaseId) {
        const rqC = reconQuality(f, bases, allFleets, playerSide, eraYear, eraMonth);
        const estC = fleetDisplayEstimate(f, rqC, playerSide, eraYear, curTurn, state);
        const dispPos = fleetDisplayPosition(f, bases, allFleets, playerSide, eraYear, eraMonth, curTurn, state);
        lastContacts.set(f.id, { lat: dispPos.lat, lon: dispPos.lon, turn: curTurn, short: f.short, owner: f.owner,
          label: fleetIntelLabel(f, rqC, playerSide, eraYear, eraMonth, curTurn, state),
          sizeBand: estC?.sizeBand || '' });
      }
    });
    const dockedCountByBase = new Map();
    visibleFleets.forEach((f) => { if (f.dockedBaseId) dockedCountByBase.set(f.dockedBaseId, (dockedCountByBase.get(f.dockedBaseId) || 0) + 1); });

    const maxVisibleTier = getMaxVisibleTier(s), occupied = [], deferredLabels = []; registerMapOverlayOccupied(occupied, w, h, s, state?.mapLayers); // 天候・援蒋・海域名は拠点/艦隊ラベルの後に配置し、選択中拠点を塞がない
    const anim = state?.anim || null;
    const { animT, animPos } = makeAnimPos(anim,
      (f, lat, lon) => fleetDisplayPosition(f, bases, allFleets, playerSide,
        eraYear, eraMonth, curTurn, state, lat, lon));
    lastHitRects = [];
    ctx.clearRect(0, 0, w, h);

    const layers = state?.mapLayers || {};
    const pxPerNmLayer = (getPpd(w, h) / 60) * s;
    const baseMap = new Map(bases.map((b) => [b.id, b]));
    const env = { ctx, w, h, state, logi, world, bases, allFleets, zones, railways, autoConvoys, landConvoys,
      aidRoutes, aidDefs, playerSide, eraYear, eraMonth, eraDay: state?.eraDay || 15, selType, selId, s, visibleFleets, seaFleets, curTurn,
      dockedCountByBase, maxVisibleTier, occupied, deferredLabels, anim, animT, animPos, layers, pxPerNmLayer,
      baseMap, seaLinkPending: false, weatherAnim: state?.weatherAnim !== false, weatherTime: state?.weatherTime || 0,
      weatherMode: state?.mapLayers?.weatherMode || 'normal', weatherSeed: state?.weatherSeed,
      // 情報公開: 個別台風の中心精度は自軍・同盟の拠点／艦隊からの距離で決まる
      weatherObservers: [
        ...bases.filter((b) => b.owner === playerSide || logi?.isAlliedFaction?.(b.owner, playerSide)),
        ...allFleets.filter((f) => (f.owner === playerSide || logi?.isAlliedFaction?.(f.owner, playerSide))
          && (f.ships || []).some((sh) => !sh.sunk))
      ].map((x) => ({ lat: x.lat, lon: x.lon })) };
    // 補給到達率は到達面・辺色分け・孤立バッジで共用し、描画1回に1度だけ求める（監査2026-12-25）
    env.supplyArrival = supplyLayerMode(layers) !== 'off'
      ? (global.SolomonHistorical?.seaSupplyArrival?.(state, playerSide) || null) : null;
    Object.assign(env, makeLinkHelpers(env));
    drawBackground(env);
    drawLayerWeather(env);
    drawLayerInfoAndRecon(env);
    drawLayerSupplyArrival(env);
    drawLayerIntelFreshness(env);
    drawLayerSupplyRailAid(env);
    drawLayerZonesAndSeaLanes(env);
    drawLayerBases(env);
    drawLayerGhostsAndFleets(env);
    drawLayerAnimationAndLabels(env);
  }

  function findHitUnit(cx, cy, w, h, bases, allFleets, playerSide = 'JP', eraYear = 1935, eraMonth = 1, opts = {}) {
    // 描画と同じ可視集合・優先度・散らし配置・アニメーション位置で判定し、距離で統一比較する
    const s = view.scale, maxVisibleTier = getMaxVisibleTier(s);
    const selType = opts.selectedType || 'base', selId = opts.selectedId || null;
    const selectedDockedBaseId = selType === 'fleet' ? ((allFleets || []).find((x) => x.id === selId)?.dockedBaseId || null) : null;
    const { animPos } = makeAnimPos(opts.anim || null,
      (f, lat, lon) => fleetDisplayPosition(f, bases, allFleets, playerSide,
        eraYear, eraMonth, opts.curTurn || 1, opts.state || null, lat, lon));
    const seaFleets = (allFleets || []).filter((f) => !f.dockedBaseId && isStrategicFleetVisible(f, bases, allFleets, playerSide, eraYear, eraMonth) && (f.ships || []).some((sh) => !sh.sunk));
    let best = null, bestScore = Infinity;
    const consider = (score, hit) => { if (score < bestScore) { bestScore = score; best = hit; } };
    computeFleetScreenNodes(seaFleets, w, h, animPos, { playerSide, selType, selId }).forEach(({ fleet, x, y }) => {
      const d = Math.hypot(x - cx, y - cy); if (d < 24) consider(d, { type: 'fleet', item: fleet });
    });
    const visibleBases = visibleBaseList(bases, selType, selId, selectedDockedBaseId, maxVisibleTier, playerSide, opts.curTurn);
    const baseNodes = computeBaseScreenNodes(visibleBases, w, h, { playerSide, selId: selType === 'base' ? selId : null, dockedBaseId: selectedDockedBaseId, curTurn: opts.curTurn });
    baseNodes.forEach((node) => {
      // フェード中でほぼ見えない小拠点は当たり判定も止める（選択中・停泊先・交戦中・クラスタは除く。監査2026-12-21）
      if (!node.cluster && (node.base.tier || 2) >= 3 && tier3Alpha(s) <= 0.2
        && !(selType === 'base' && selId === node.base.id) && selectedDockedBaseId !== node.base.id
        && !gbVisible(node.base, playerSide, opts.curTurn)) return;
      const d = Math.hypot(node.x - cx, node.y - cy);
      if (d < (node.cluster ? 30 : 24)) {
        consider(d, node.cluster
          ? { type: 'base', item: node.base, cluster: node.cluster, ...clusterCenterGeo(node.cluster) }
          : { type: 'base', item: node.base });
      }
    });
    // ラベル矩形内タップは、そのラベルの対象を選ぶ（マーカー中心に十分近い場合はマーカー優先）
    lastHitRects.forEach((hr) => {
      if (cx >= hr.rect.x - 2 && cx <= hr.rect.x + hr.rect.w + 2 && cy >= hr.rect.y - 2 && cy <= hr.rect.y + hr.rect.h + 2) {
        consider(8, { type: hr.type, item: hr.item, cluster: hr.cluster || undefined, lat: hr.lat, lon: hr.lon });
      }
    });
    return best;
  }

  // スケールバーは画面中心緯度での東西方向実距離に合わせる（投影のCOS_REFと緯度補正）。
  // ラベル距離と実幅がずれるクランプはしない。
  function scaleBarSpec(w, h) {
    const centerLat = pixelToGeo(w / 2, h / 2, w, h).lat;
    const cosLat = Math.max(0.2, Math.cos(centerLat * Math.PI / 180));
    const pxPerNm = getPpd(w, h) * view.scale * COS_REF / (60 * cosLat);
    const candidates = [10, 15, 25, 50, 100, 150, 200, 300, 500, 1000, 1500];
    const nm = candidates.slice().sort((a, b) => Math.abs(a * pxPerNm - 80) - Math.abs(b * pxPerNm - 80))[0];
    return { nm, widthPx: nm * pxPerNm, pxPerNm, centerLat };
  }

  global.SolomonStrategicMap = { drawStrategicMap, findHitUnit, setView, resetView, getView, focusGeo, geoToPixel, pixelToGeo, resolveDiplomaticColor, computeBaseScreenNodes, computeFleetScreenNodes, clearLastContacts, GEO_LABELS, TERRAIN_REGIONS, INLAND_WATERWAYS, effectiveWaterwayMinScale, scaleBarSpec, strategicReconRatio, isStrategicFleetVisible, reconQuality, fleetDisplayEstimate, fleetIntelLabel, fleetDisplayPosition, getShortageBadgeCacheStats: () => ({ ...shortageCacheStats }), getBackgroundCacheStats: () => ({ ...bgCacheStats }), getFieldCacheStats: () => ({ ...fieldCacheStats }), DIPLOMATIC_PALETTE, resolveDiplomaticClass, MIN_SCALE, MAX_SCALE, DETAIL_SCALE, HOME_SCALE: HOME_FOCUS.scale,
    lodAlpha, lodBandAlpha, lodStage, LOD_BOUNDARIES, tier3Alpha, buildSmoothPathCommands, offsetPolylinePoints,
    // 投影範囲（2026-12-25 東252°E・北65°Nへ拡張。拠点座標の範囲検証用）
    MAP_BOUNDS: { minLat: MIN_LAT, maxLat: MAX_LAT, minLon: MIN_LON, maxLon: MAX_LON },
    // 監査用: 海判定拠点のラベル陸側方位（スモークで方位が陸側を向くことを機械検証する）
    _auditLandwardLabelAngle: landwardLabelAngle,
    // 情報レイヤー監査用: 3状態モード正規化と帯判定
    supplyLayerMode, reconLayerMode, arrivalBandOf, freshnessBandOf,
    // 台風雲帯・積雪境界の監査用（表示のみの純関数）
    snowAmountAt, stormCloudSpec,
    airThreatLevelOf, estimateRangeLabel, SUPPLY_EST_LABELS, AIR_THREAT_LABELS };
})(window);