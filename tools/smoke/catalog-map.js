'use strict';
// スモークテスト分割: catalog: 戦略マップ描画（tools/smoke/catalog.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
// 戦略マップ・ブラッシュアップ回帰: ズーム情報密度/地形質感/ラベル拡充/艦隊描き分け/季節天候
try {
  const smap = globalThis.SolomonStrategicMap, wx = globalThis.SolomonWeather;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const texts = [];
  const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
    clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText: (t) => texts.push(String(t)) };
  const drawAt = (scale, month, lat, lon) => {
    texts.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: month, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ: 広域ズームで拠点クラスタ表示になる', drawAt(1.6, 1, 30, 135).some((t) => /他\d+拠点$/.test(t)));
  const homeTexts = drawAt(9, 1, 35.5, 138);
  check('マップ: 京浜・横須賀のラベルが両方出る', homeTexts.some((t) => t.includes('京浜')) && homeTexts.some((t) => t.includes('横須賀')));
  const espiritu = st.bases.find((b) => b.id === 'espiritu_santo');
  check('マップ: エスピリトゥサントが広域クラスタ・詳細ズームでフル表示される（サントのみにしない）',
    [3, 11, 20].every((scale) => {
      const t = drawAt(scale, 1, espiritu.lat, espiritu.lon);
      return t.some((x) => x.startsWith('エスピリトゥサント')) && !t.includes('サント');
    }));
  for (const [id, full, truncated] of [['prachuap', 'プラチュアップキーリーカン', 'プラチュアップ'], ['finschhafen', 'フィンシュハーフェン', 'フィンシュ']]) {
    const b = st.bases.find((x) => x.id === id);
    check(`マップ: ${full}が詳細ズームでフル表示される（${truncated}のみにしない）`,
      [11, 20, 27].every((scale) => {
        const t = drawAt(scale, 1, b.lat, b.lon);
        return t.some((x) => x.startsWith(full)) && !t.includes(truncated);
      }));
  }
  smap.focusGeo(35.5, 138, 9, 900, 400);
  const nodes = smap.computeBaseScreenNodes(st.bases.filter((b) => (b.tier || 2) <= 1), 900, 400, { playerSide: 'JP' });
  const tk = nodes.find((n) => n.base.id === 'tokyo'), yk = nodes.find((n) => n.base.id === 'yokosuka');
  check('マップ: 京浜・横須賀マーカーが分離し当たり判定も一致する',
    tk && yk && Math.hypot(tk.x - yk.x, tk.y - yk.y) >= 18
    && smap.findHitUnit(yk.x, yk.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'yokosuka');
  // デンバー・エルパソ監査2027-01-01: 東端257°E拡張で105°W経線ラベルが出て、
  // 横画面844x390でも両拠点ラベルが脱落しない（広域はクラスタ代表、詳細は単独）
  check('マップ: 105°W経緯線ラベルが出て横画面でデンバー・エルパソが脱落しない', (() => {
    const gridTexts = drawAt(10, 1, 39.74, -104.99);
    const represented = (scale) => {
      smap.focusGeo(35.75, -105.74, scale, 844, 390);
      const ns = smap.computeBaseScreenNodes(st.bases, 844, 390, { playerSide: 'US' });
      return ['denver', 'el_paso'].every((id) => ns.some((n) => n.base.id === id
        || (n.cluster || []).some((b) => b.id === id)));
    };
    const solo = (scale) => {
      smap.focusGeo(35.75, -105.74, scale, 844, 390);
      const ns = smap.computeBaseScreenNodes(st.bases, 844, 390, { playerSide: 'US' });
      return ['denver', 'el_paso'].every((id) => ns.some((n) => n.base.id === id && !n.cluster));
    };
    return gridTexts.includes('105°W')
      && [1, 1.6, 2, 3.2, 5, 10.5].every(represented)
      && [3.2, 5, 10.5].every(solo)
      && smap.MAP_BOUNDS.maxLon === 257;
  })());
  check('マップ: 地形質感リージョンと地理ラベルが拡充されている',
    smap.TERRAIN_REGIONS.length >= 35 && smap.GEO_LABELS.length >= 75
    && smap.GEO_LABELS.some((g) => g.label === 'マラッカ海峡') && smap.GEO_LABELS.some((g) => g.label === 'レイテ湾'));
  check('マップ: 詳細ズームで施設・守備・兵科が出る',
    (() => { const t = drawAt(20, 1, 35.62, 139.78); return t.some((x) => /港5/.test(x)) && t.some((x) => /守備/.test(x)) && t.some((x) => ['歩', '砲', '機', '工'].includes(x)); })());
  check('天候: 8月マリアナは台風で索敵・上陸が低下し1月は好天', (() => {
    const aug = wx.getWeatherAt(16, 144, 8, 15, 1938, { seed: 12345 });
    return aug.kind === 'typhoon' && aug.landingMul < 1 && aug.reconMul >= 0.75
      && wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 }).intensity === 0
      && wx.getWeatherAt(15, 89, 7, 15, 1938, { seed: 12345 }).kind === 'monsoon';
  })());
  check('天候: 台風シーズンがマップに表示される', drawAt(4, 8, 20, 137).includes('台風シーズン'));
  // 台風シーズン常時ラベル修正（2026-12-25）: ラベルは季節の盛りだけ・同名は1か所
  check('天候: 台風シーズンラベルは盛りの時期だけ1か所に出る', (() => {
    const aug = drawAt(4, 8, 20, 137).filter((t) => t === '台風シーズン');
    const jun = drawAt(4, 6, 20, 137).filter((t) => t === '台風シーズン');
    const dec = drawAt(4, 12, 20, 137).filter((t) => t === '台風シーズン');
    const nw = (m) => wx.getSeasonalZones(m, 15).find((z) => z.id === 'typhoon_nw_pacific');
    return aug.length === 1 && jun.length === 0 && dec.length === 0
      && nw(8).seasonFactor === 1 && nw(6).seasonFactor === 0.45 && !nw(1);
  })());
  // 他の天候表示チェック（2026-12-25）: インド洋は北半球でもサイクロン呼称、
  // 同名ラベルは1か所、アリューシャン月別重みは12要素
  check('天候: ベンガル湾・アラビア海はサイクロンシーズンと表示される', (() => {
    const may = drawAt(4, 5, 15, 89);
    const novArabian = drawAt(4, 11, 15, 65);
    const janCoral = drawAt(4, 1, -15, 156);
    const aleutian = wx.getSeasonalZones(12, 15).find((z) => z.id === 'aleutian_storm');
    return may.filter((t) => t === 'サイクロンシーズン').length === 1
      && !may.includes('台風シーズン')
      && novArabian.filter((t) => t === 'サイクロンシーズン').length === 1
      && janCoral.filter((t) => t === 'サイクロンシーズン').length === 1
      && aleutian && aleutian.weights.length === 12 && aleutian.seasonFactor === 0.7;
  })());
  // 渦巻き常時表示修正（2026-12-26）: シーズン帯だけでは渦を描かず、
  // 個別ストーム発生時のみ渦＋階級ラベルが出る（下地・盛りラベルは従来どおり）
  check('天候: 渦は個別ストーム発生時のみ（シーズン帯だけでは出ない）', (() => {
    const strokes = [];
    const origStroke = mockCtx.stroke;
    mockCtx.stroke = function () { strokes.push([String(this.strokeStyle), this.lineWidth]); };
    try {
      wx.setDate(8, 15, 1935, wx.DEFAULT_SEED); // 前段の実行順に依らないよう日付・シード固定
      strokes.length = 0;
      const augTexts = drawAt(4, 8, 20, 137); // 台風シーズン盛り（下地＋ラベルは出る）
      const seasonVortex = strokes.some(([c]) => c.includes('168,130,255') || c.includes('226,210,255'));
      wx.setDate(1, 15, 1935, wx.DEFAULT_SEED);
      strokes.length = 0;
      const janTexts = drawAt(4, 1, -20, 150); // 珊瑚海・南太平洋に個別サイクロン発生中
      // 雲の帯（2026-12-26）: 白寄りの太い帯ストローク（濃さ上限0.40以下）
      const stormVortex = strokes.some(([c, lw]) => lw >= 3
        && /^rgba\(2\d\d,1\d\d,/.test(c)
        && Number(c.match(/,([0-9.]+)\)$/)?.[1] || 1) <= 0.4);
      const seasonVortexJan = strokes.some(([c]) => c.includes('168,130,255') || c.includes('226,210,255'));
      return augTexts.includes('台風シーズン') && !seasonVortex && !seasonVortexJan
        && janTexts.some((t) => /サイクロン\d+号/.test(t)) && stormVortex;
    } finally { mockCtx.stroke = origStroke; }
  })());
  // 台風雲帯＋積雪境界（2026-12-26）: 眼は強い台風以上、濃さ上限、山地の舌と春まだら
  check('天候描画: 雲帯の眼・濃さ上限と積雪の山地張り出し・平地後退', (() => {
    const weak = smap.stormCloudSpec(0.4), strong = smap.stormCloudSpec(0.6), violent = smap.stormCloudSpec(1);
    const snow = smap.snowAmountAt;
    return !weak.eye && strong.eye && violent.eye
      && weak.alphaCap < strong.alphaCap && violent.alphaCap <= 0.4
      && snow(37, 138, 1) > 0.9 // 日本アルプス真冬
      && snow(30, 84, 1) > 0.5 // ヒマラヤは雪線より南でも積雪
      && snow(26.5, 85, 1) === 0 // ガンジス平原は無雪
      && snow(23.6, 121, 1) === 0 // 熱帯山地に雪を出さない
      && snow(37, 138, 4) > snow(37.9, 139, 4) // 春は山地に残雪、平地（新潟）から先に解ける
      && snow(37, 138, 7) === 0 && snow(55, 118, 1) > 0.9;
  })());
  wx.setDate(8, 15, 1938, 12345);
  const liftAug = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  wx.setDate(1, 15, 1938, 12345);
  const liftJan = globalThis.SolomonShips.computeLandingLift(st.fleets[0], st.bases.find((b) => b.id === 'saipan'), st.factions, 1);
  check('天候: 上陸受入能力に天候低下と理由ラベルが接続されている',
    liftAug.beachCapTotal < liftJan.beachCapTotal && Boolean(liftAug.weatherLabel) && !liftJan.weatherLabel);
  // バグチェック回帰（2026-12-15）: 補給レイヤーTDZ・当たり判定統一・情報漏れ・天候表示
  const drawLayers = (layers) => {
    texts.length = 0;
    smap.focusGeo(35.5, 138, 9, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: layers, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
    return [...texts];
  };
  check('マップ回帰: 情報レイヤー5種個別＋全ONで描画例外なし（補給TDZ）',
    ['control', 'airRange', 'seaControl', 'recon', 'supply'].every((k) => drawLayers({ [k]: true }).length > 0)
    && drawLayers({ control: true, airRange: true, seaControl: true, recon: true, supply: true }).length > 0);
  // 情報レイヤー追加（2026-12-25）: 補給到達範囲・情報鮮度の3状態循環
  check('情報レイヤー: 補給・索敵モード正規化と帯判定（旧真偽値・異常値）', (() => {
    return smap.supplyLayerMode({ supply: true }) === 'routes'
      && smap.supplyLayerMode({ supply: 'arrival' }) === 'arrival'
      && smap.supplyLayerMode({ supply: false }) === 'off'
      && smap.supplyLayerMode({ supply: 'x' }) === 'off' && smap.supplyLayerMode({}) === 'off'
      && smap.reconLayerMode({ recon: true }) === 'range'
      && smap.reconLayerMode({ recon: 'freshness' }) === 'freshness'
      && smap.reconLayerMode({ recon: 1 }) === 'off'
      && smap.arrivalBandOf(0.85) === 0 && smap.arrivalBandOf(0.6) === 1
      && smap.arrivalBandOf(0.35) === 2 && smap.arrivalBandOf(0.34) === 3
      && smap.freshnessBandOf(0) === 0 && smap.freshnessBandOf(2) === 1
      && smap.freshnessBandOf(5) === 2 && smap.freshnessBandOf(Infinity) === 3;
  })());
  check('情報レイヤー第1段階: 到達表示で選択中拠点の到達率ラベルが出て敵数値は出ない', (() => {
    const sapporo = st.bases.find((b) => b.id === 'sapporo');
    const drawArrival = (mode) => {
      texts.length = 0;
      smap.focusGeo(sapporo.lat, sapporo.lon, 9, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'sapporo', pendingEncounters: [],
        mapLayers: { supply: mode }, currentTurn: 1, tradeContracts: st.tradeContracts,
        historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    const t = drawArrival('arrival');
    const routes = drawArrival('routes');
    return t.some((x) => /^到達率\d+%$/.test(x))
      && !routes.some((x) => /^到達率\d+%$/.test(x));
  })());
  check('情報レイヤー第2段階: 鮮度表示で古い敵拠点に最終確認Nターン前が出る', (() => {
    // 現在索敵圏外の敵拠点を使う（圏内は記録更新前でも確認済みになる。監査2026-12-25）
    const vlad = st.bases.find((b) => b.id === 'singapore');
    const prevIntel = vlad.intel;
    vlad.intel = { ...(prevIntel || {}), JP: { everInspected: true, lastTurn: 6 } };
    texts.length = 0;
    smap.focusGeo(vlad.lat, vlad.lon, 9, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: { recon: 'freshness' }, currentTurn: 10, tradeContracts: st.tradeContracts,
      historical: st.historical, airFlights: [], combatMarkers: [] });
    const t = [...texts];
    vlad.intel = prevIntel;
    return t.some((x) => x === '最終確認4ターン前');
  })());
  check('情報レイヤー監査: 敵拠点選択でも到達率ラベルは出ず自軍に鮮度ラベルは出ない', (() => {
    const vlad = st.bases.find((b) => b.id === 'vladivostok');
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const prevVlad = vlad.intel, prevTokyo = tokyo.intel;
    tokyo.intel = { ...(prevTokyo || {}), JP: { everInspected: true, lastTurn: 1 } };
    const draw = (focus, layers, selId) => {
      texts.length = 0;
      smap.focusGeo(focus.lat, focus.lon, 9, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: selId, pendingEncounters: [],
        mapLayers: layers, currentTurn: 10, tradeContracts: st.tradeContracts,
        historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    const enemyArrival = draw(vlad, { supply: 'arrival' }, 'vladivostok');
    const ownFresh = draw(tokyo, { recon: 'freshness' }, 'tokyo');
    vlad.intel = prevVlad; tokyo.intel = prevTokyo;
    return !enemyArrival.some((x) => /^到達率\d+%$/.test(x))
      && !ownFresh.some((x) => /^最終確認\d+ターン前$/.test(x) || /^失効/.test(x));
  })());
  check('情報レイヤー第3段階: 敵補給推定帯は偵察記録の帯だけ・古いと幅が広がり失効で消える', (() => {
    const sing = st.bases.find((b) => b.id === 'singapore');
    const prevIntel = sing.intel;
    const draw = (intel, turn) => {
      sing.intel = { ...(prevIntel || {}), JP: intel };
      texts.length = 0;
      smap.focusGeo(sing.lat, sing.lon, 9, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: { supply: 'arrival' }, currentTurn: turn, tradeContracts: st.tradeContracts,
        historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    const fresh = draw({ everInspected: true, lastTurn: 8, estSupplyBand: 2 }, 10);
    const old = draw({ everInspected: true, lastTurn: 6, estSupplyBand: 2 }, 10);
    const expired = draw({ everInspected: true, lastTurn: 4, estSupplyBand: 2 }, 10);
    const uninspected = draw({ everInspected: false, lastTurn: 10, estSupplyBand: 3 }, 10);
    sing.intel = prevIntel;
    return fresh.some((x) => x === '補給推定：不足')
      && old.some((x) => x === '補給推定：やや細い〜深刻な不足')
      && !expired.some((x) => x.startsWith('補給推定'))
      && !uninspected.some((x) => x.startsWith('補給推定'))
      && !fresh.some((x) => /^到達率\d+%$/.test(x) && x !== '到達率100%');
  })());
  check('情報レイヤー第3段階: 敵航空脅威推定面は推定駐機数帯だけ・失効と未索敵では出ない', (() => {
    const sing = st.bases.find((b) => b.id === 'singapore');
    const prevIntel = sing.intel;
    const draw = (intel, turn) => {
      sing.intel = { ...(prevIntel || {}), JP: intel };
      texts.length = 0;
      smap.focusGeo(sing.lat, sing.lon, 9, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: { airRange: true }, currentTurn: turn, tradeContracts: st.tradeContracts,
        historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    const fresh = draw({ everInspected: true, lastTurn: 8, estAirCount: 45, estAirbaseLv: 3.5 }, 10);
    const old = draw({ everInspected: true, lastTurn: 6, estAirCount: 45, estAirbaseLv: 3.5 }, 10);
    const expired = draw({ everInspected: true, lastTurn: 4, estAirCount: 150, estAirbaseLv: 5 }, 10);
    const none = draw({ everInspected: true, lastTurn: 10, estAirCount: 0, estAirbaseLv: 3.5 }, 10);
    sing.intel = prevIntel;
    return fresh.some((x) => x === '航空脅威推定：大')
      && old.some((x) => x === '航空脅威推定：中〜特大')
      && !expired.some((x) => x.startsWith('航空脅威推定'))
      && !none.some((x) => x.startsWith('航空脅威推定'))
      && smap.airThreatLevelOf(0) === -1 && smap.airThreatLevelOf(45) === 2;
  })());
  check('情報レイヤー第3段階監査: 鮮度境界と範囲表示時のラベル条件・不正帯・中立', (() => {
    const sing = st.bases.find((b) => b.id === 'singapore');
    const prevIntel = sing.intel, prevOwner = sing.owner;
    const draw = (intel, turn, layers) => {
      sing.intel = { ...(prevIntel || {}), JP: intel };
      texts.length = 0;
      smap.focusGeo(sing.lat, sing.lon, 9, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: layers, currentTurn: turn, tradeContracts: st.tradeContracts,
        historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    const sup = { supply: 'arrival' }, air = { airRange: true };
    // 境界: age2は帯そのまま、age3とage5は範囲、age6は失効
    const age2 = draw({ everInspected: true, lastTurn: 8, estSupplyBand: 2 }, 10, sup);
    const age3 = draw({ everInspected: true, lastTurn: 7, estSupplyBand: 2 }, 10, sup);
    const age5 = draw({ everInspected: true, lastTurn: 5, estSupplyBand: 2 }, 10, sup);
    const age6 = draw({ everInspected: true, lastTurn: 4, estSupplyBand: 2 }, 10, sup);
    // 帯1は新しい間は文字なし、範囲が不足へ届く古い記録では文字あり。帯0は古くても文字なし
    const band1Fresh = draw({ everInspected: true, lastTurn: 8, estSupplyBand: 1 }, 10, sup);
    const band1Old = draw({ everInspected: true, lastTurn: 7, estSupplyBand: 1 }, 10, sup);
    const band0Old = draw({ everInspected: true, lastTurn: 5, estSupplyBand: 0 }, 10, sup);
    // 航空脅威「小」は新しい間は文字なし、範囲が中へ届く古い記録では文字あり
    const airFresh = draw({ everInspected: true, lastTurn: 8, estAirCount: 10, estAirbaseLv: 3.5 }, 10, air);
    const airOld = draw({ everInspected: true, lastTurn: 7, estAirCount: 10, estAirbaseLv: 3.5 }, 10, air);
    const airAge5 = draw({ everInspected: true, lastTurn: 5, estAirCount: 45, estAirbaseLv: 3.5 }, 10, air);
    // 不正帯・文字列駐機・中立（旧記録残り）では出ず、描画も落ちない
    const badBand = draw({ everInspected: true, lastTurn: 10, estSupplyBand: 99 }, 10, sup);
    const badAir = draw({ everInspected: true, lastTurn: 10, estAirCount: '45', estAirbaseLv: '5', confirmedAirKeys: 7 }, 10, air);
    sing.owner = 'NEUTRAL';
    const neutral = draw({ everInspected: true, lastTurn: 10, estSupplyBand: 3, estAirCount: 150, estAirbaseLv: 5 }, 10, sup);
    sing.owner = prevOwner;
    sing.intel = prevIntel;
    return age2.some((x) => x === '補給推定：不足')
      && age3.some((x) => x === '補給推定：やや細い〜深刻な不足')
      && age5.some((x) => x === '補給推定：やや細い〜深刻な不足')
      && !age6.some((x) => x.startsWith('補給推定'))
      && !band1Fresh.some((x) => x.startsWith('補給推定'))
      && band1Old.some((x) => x === '補給推定：充足〜不足')
      && !band0Old.some((x) => x.startsWith('補給推定'))
      && !airFresh.some((x) => x.startsWith('航空脅威推定'))
      && airOld.some((x) => x === '航空脅威推定：小〜中')
      && airAge5.some((x) => x === '航空脅威推定：中〜特大')
      && !badBand.some((x) => x.startsWith('補給推定'))
      && !badAir.some((x) => x.startsWith('航空脅威推定'))
      && !neutral.some((x) => x.startsWith('補給推定'));
  })());
  check('情報レイヤー: 旧セーブ真偽値が3状態へ移行し異常値はoffになる', (() => {
    const legacy = JSON.parse(api.exportStrategicSaveData(st));
    legacy.mapLayers = { supply: true, recon: true, weatherMode: 'normal' };
    const restored = api.importStrategicSaveData(JSON.stringify(legacy));
    const bad = JSON.parse(api.exportStrategicSaveData(st));
    bad.mapLayers = { supply: 'x', recon: 1 };
    const restoredBad = api.importStrategicSaveData(JSON.stringify(bad));
    const offSave = JSON.parse(api.exportStrategicSaveData(st));
    offSave.mapLayers = { supply: false };
    const restoredOff = api.importStrategicSaveData(JSON.stringify(offSave));
    const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    return restored.mapLayers.supply === 'routes' && restored.mapLayers.recon === 'range'
      && restoredBad.mapLayers.supply === 'off' && restoredBad.mapLayers.recon === 'off'
      && restoredOff.mapLayers.supply === 'off' && restoredOff.mapLayers.recon === 'off'
      && uiSrc.includes("cur === 'routes' ? 'arrival' : cur === 'arrival' ? 'off' : 'routes'")
      && uiSrc.includes("cur === 'range' ? 'freshness' : cur === 'freshness' ? 'off' : 'range'");
  })());
  // 横画面・ラベル配置残課題 2026-12-24 単位4: 制海・索敵・格子目盛りは拠点名の後
  // （遅延配置）。索敵設定中プレビューだけ優先残留する。
  const drawOrder = (layers, extra = {}) => {
    texts.length = 0;
    smap.focusGeo(35.5, 138, 9, 900, 400);
    smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
      mapLayers: layers, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical,
      airFlights: [], combatMarkers: [], ...extra });
    return [...texts];
  };
  const tokyoBase = st.bases.find((b) => b.id === 'tokyo');
  const prevOrder = tokyoBase.airStandingOrder;
  tokyoBase.airStandingOrder = { mission: 'recon', bearingDeg: 90, spreadDeg: 60, rangeNm: 300 };
  const orderTexts = drawOrder({ seaControl: true, recon: true });
  tokyoBase.airStandingOrder = prevOrder;
  const idxBase = orderTexts.indexOf('京浜');
  const idxSea = orderTexts.findIndex((t) => /^(制海優勢|敵優勢|拮抗|優勢|情報不足)/.test(t));
  const idxFan = orderTexts.indexOf('索敵 090°/300nm');
  const idxGrid = orderTexts.findIndex((t) => /°[NSEW]$/.test(t));
  check('ラベル優先順位: 制海・索敵扇形・格子目盛りは拠点名より後に描かれる',
    idxBase >= 0 && idxSea > idxBase && idxFan > idxBase && idxGrid > idxBase,
    `base=${idxBase} sea=${idxSea} fan=${idxFan} grid=${idxGrid}`);
  const pvTexts = drawOrder({ recon: true }, { reconPreview: { lat: tokyoBase.lat, lon: tokyoBase.lon,
    mission: 'recon', bearingDeg: 90, spreadDeg: 60, rangeNm: 300, lineCount: 3 } });
  const idxPv = pvTexts.findIndex((t) => t.startsWith('設定中 索敵'));
  check('ラベル優先順位: 索敵設定中プレビューだけ拠点名より前に残る',
    idxPv >= 0 && idxPv < pvTexts.indexOf('京浜'), `pv=${idxPv} base=${pvTexts.indexOf('京浜')}`);
  // 単位3: 艦隊散らし二重円化（内8・外残り、選択中・自軍を内円優先）
  smap.focusGeo(35.5, 138, 10.5, 900, 400);
  const fakeFleets = Array.from({ length: 20 }, (_, i) => ({
    id: `ff${i}`, owner: i === 19 ? 'JP' : 'US', lat: 35.5, lon: 138, ships: [] }));
  const fleetNodes = smap.computeFleetScreenNodes(fakeFleets, 900, 400, null,
    { playerSide: 'JP', selType: 'fleet', selId: 'ff18' });
  const radii = fleetNodes.map((n) => Math.hypot(n.x - n.baseX, n.y - n.baseY));
  const innerIds = fleetNodes.filter((n, i) => radii[i] < 30).map((n) => n.fleet.id);
  let minGap = Infinity;
  fleetNodes.forEach((a, i) => fleetNodes.forEach((b, j) => {
    if (j > i) minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.y - b.y));
  }));
  check('艦隊散らし: 20部隊は内円8・外円12で選択中と自軍が内円、間隔が確保される',
    fleetNodes.length === 20 && innerIds.length === 8
    && innerIds.includes('ff18') && innerIds.includes('ff19') && minGap >= 14,
    `inner=${innerIds.join(',')} minGap=${minGap.toFixed(1)}`);
  // 横画面残り2026-12-26: 30部隊は三重円（内8・中11・外11）で最小間隔15px以上
  const fake30 = Array.from({ length: 30 }, (_, i) => ({
    id: `fg${i}`, owner: i === 29 ? 'JP' : 'US', lat: 35.5, lon: 138, ships: [] }));
  const nodes30 = smap.computeFleetScreenNodes(fake30, 900, 400, null,
    { playerSide: 'JP', selType: 'fleet', selId: 'fg28' });
  const radii30 = nodes30.map((n) => Math.hypot(n.x - n.baseX, n.y - n.baseY));
  const ringCount = (lo, hi) => radii30.filter((r) => r >= lo && r < hi).length;
  let minGap30 = Infinity;
  nodes30.forEach((a, i) => nodes30.forEach((b, j) => {
    if (j > i) minGap30 = Math.min(minGap30, Math.hypot(a.x - b.x, a.y - b.y));
  }));
  const inner30 = nodes30.filter((n, i) => radii30[i] < 30).map((n) => n.fleet.id);
  check('艦隊散らし: 30部隊は三重円（内8・中11・外11）で選択中と自軍が内円、最小間隔15px以上',
    nodes30.length === 30 && ringCount(0, 30) === 8 && ringCount(30, 47) === 11 && ringCount(47, 70) === 11
    && inner30.includes('fg28') && inner30.includes('fg29') && minGap30 >= 15,
    `rings=${ringCount(0, 30)}/${ringCount(30, 47)}/${ringCount(47, 70)} minGap=${minGap30.toFixed(1)}`);
  // 監査2026-12-26: 真位置がずれた30部隊でも重心中心で最小間隔が保たれる
  const fake30off = fake30.map((f, i) => ({ ...f, lat: 35.5 + (i % 5) * 0.03, lon: 138 + (i % 3) * 0.03 }));
  const nodes30off = smap.computeFleetScreenNodes(fake30off, 900, 400, null,
    { playerSide: 'JP', selType: 'fleet', selId: 'fg28' });
  let minGap30off = Infinity;
  nodes30off.forEach((a, i) => nodes30off.forEach((b, j) => {
    if (j > i) minGap30off = Math.min(minGap30off, Math.hypot(a.x - b.x, a.y - b.y));
  }));
  check('艦隊散らし: 真位置がずれた30部隊でも最小間隔15px以上（重心中心）',
    minGap30off >= 15, `minGap=${minGap30off.toFixed(1)}`);
  // 単位4: 戦術境界は戦略側作法（実占有登録）へ統一されている
  const solomonSrc = fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8');
  check('戦術境界: LABEL_BOUNDS統一と実占有登録（ボタン・ズーム・スケールバー・目盛り）がある',
    solomonSrc.includes('const LABEL_BOUNDS = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 0, cornerBottom: 0 }')
    && solomonSrc.includes('registerTacticalOverlayOccupied(occupied, w, h)')
    && solomonSrc.includes('gridLabelRects(w, h)'));
  check('戦術アイコン占有: 艦隊・拠点アイコンとwaypoint・索敵線番号を事前登録し自ラベル免除がある',
    solomonSrc.includes('ownerTag: `fleetMarker:${f.id}`')
    && solomonSrc.includes('ownerTag: `baseMarker:${b.id}`')
    && solomonSrc.includes("ownerTag: 'waypoint'")
    && solomonSrc.includes("ownerTag: 'reconPreview'")
    && solomonSrc.includes('exempt: [`fleetMarker:${f.id}`]')
    && solomonSrc.includes('exempt: [`baseMarker:${b.id}`, `baseDecor:${b.id}`]')
    && solomonSrc.includes('cmCands') && solomonSrc.includes('flLabel'));
  // 選択中 tier超過拠点も描画位置でタップできる
  const sapporo = st.bases.find((b) => b.id === 'sapporo');
  smap.focusGeo(sapporo.lat, sapporo.lon, 2, 900, 400);
  const sp = smap.geoToPixel(sapporo.lat, sapporo.lon, 900, 400);
  check('マップ回帰: 選択中tier超過拠点が当たり判定に一致する',
    smap.findHitUnit(sp.x, sp.y, 900, 400, st.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'sapporo' })?.item?.id === 'sapporo');
  // 敵の停泊艦隊数がラベルに漏れない
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const manila = st2.bases.find((b) => b.id === 'manila');
  const usFleet = st2.fleets.find((f) => f.owner === 'US');
  usFleet.dockedBaseId = 'manila'; usFleet.lat = manila.lat; usFleet.lon = manila.lon;
  texts.length = 0;
  smap.focusGeo(manila.lat, manila.lon, 9, 900, 400);
  smap.drawStrategicMap(mockCtx, 900, 400, { bases: st2.bases, fleets: st2.fleets, factions: st2.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {}, currentTurn: 1,
    tradeContracts: [], historical: st2.historical, airFlights: [], combatMarkers: [] });
  check('マップ回帰: 敵拠点ラベルに停泊艦隊数が漏れない', !texts.some((x) => x.includes('[泊')));
  check('天候回帰: 肩月の梅雨・冬季季節風も表示海域に入る',
    wx.getSeasonalZones(5, 15).some((z) => z.id === 'mei_yu') && wx.getSeasonalZones(11, 15).some((z) => z.id === 'winter_monsoon_home'));
  check('マップ回帰: 投影外の死にラベル（ベーリング海峡）がない',
    !smap.GEO_LABELS.some((g) => g.label === 'ベーリング海峡') && smap.GEO_LABELS.length >= 98);
  const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  const transSrc = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  // 再監査2026-12-21: 天候は日単位で連続し、中心が季節で移動する
  check('天候再監査: 月境界で強度が跳ばず中心が移動する', (() => {
    const a = wx.getWeatherAt(18, 137, 6, 28, 1938, { seed: 12345 }).intensity, b = wx.getWeatherAt(18, 137, 7, 1, 1938, { seed: 12345 }).intensity;
    const jun = wx.getSeasonalZones(6, 1).find((z) => z.id === 'typhoon_nw_pacific');
    const sep = wx.getSeasonalZones(9, 15).find((z) => z.id === 'typhoon_nw_pacific');
    const meiMay = wx.getSeasonalZones(5, 15).find((z) => z.id === 'mei_yu');
    const meiJul = wx.getSeasonalZones(7, 15).find((z) => z.id === 'mei_yu');
    return Math.abs(b - a) < 0.12 && sep.lat > jun.lat + 1 && sep.lon < jun.lon - 1
      && meiJul.lat > meiMay.lat + 0.8
      && wx.getWeatherAt(35.7, 139.7, 9, 15, 1938, { seed: 12345 }).intensity > 0 // 東京へ台風影響が届く
      && wx.getSeasonalZones(11, 15).some((z) => z.id === 'cyclone_bay_bengal')
      && wx.getSeasonalZones(1, 15).some((z) => z.id === 'monsoon_north_australia');
  })());
  check('天候回帰: 戦術画面・委任解決で日付・seedが同期される',
    tacSrc.includes('syncWeatherToTurn(battleState.currentTurn') && tacSrc.includes('info.dayOffset, battleState.weatherSeed')
    && transSrc.includes('SolomonWeather?.setDate?.(tac.eraMonth') && transSrc.includes('info.dayOffset, tac.weatherSeed'));
  // 天候第1段階（2026-12-23）: 個別ストームの決定的生成・上限・予報・情報公開・中心上陸
  check('天候第1段階: 同一種・同日付で個体が一致し同時活動は最大6個', (() => {
    const a = wx.getStormsAt(1938, 8, 15, { seed: 12345 });
    const b = wx.getStormsAt(1938, 8, 15, { seed: 12345 });
    let maxActive = 0;
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) {
      maxActive = Math.max(maxActive, wx.getStormsAt(1938, m, d, { seed: 12345 }).length);
    }
    return a.length >= 1 && JSON.stringify(a) === JSON.stringify(b) && maxActive <= wx.MAX_ACTIVE_STORMS
      && a.every((x) => x.label && x.classLabel && x.radiusNm > 0);
  })());
  check('天候第1段階: 予報位置と円錐の不確実さが日数で広がる', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 }).find((x) => x.forecast.length === 2);
    return Boolean(st0) && st0.forecast[0].days === 3 && st0.forecast[1].days === 6
      && st0.forecast[1].uncertaintyNm > st0.forecast[0].uncertaintyNm;
  })());
  check('天候第1段階: 遠方の個体は中心がぼかされ階級が推定表示になる', (() => {
    const exact = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const blurred = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] })
      .find((x) => x.id === exact.id);
    const near = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: exact.lat, lon: exact.lon }] })
      .find((x) => x.id === exact.id);
    return blurred.precision < 1 && (blurred.lat !== exact.lat || blurred.lon !== exact.lon)
      && !('trueLat' in blurred) && !('trueLon' in blurred) && !('peak' in blurred)
      && blurred.radiusNm % 100 === 0 && [0.25, 0.45, 0.65, 0.85].includes(blurred.intensity)
      && near.precision === 1 && near.lat === exact.lat;
  })());
  check('天候第1段階: 中心付近の上陸は追加で強く抑えられ索敵低下は上限内', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const center = wx.getWeatherAt(st0.lat, st0.lon, 8, 15, 1938, { seed: 12345 });
    return center.centerLandingPenalty && center.landingMul < 0.55 && center.reconMul >= 0.75
      && center.stormId === st0.id;
  })());
  check('天候第1段階: 旧セーブは既定seedで補完され保存で個体を引き直せない', (() => {
    const legacy = JSON.parse(api.exportStrategicSaveData(st));
    delete legacy.weatherSeed;
    const restoredLegacy = api.importStrategicSaveData(JSON.stringify(legacy));
    const withSeed = JSON.parse(api.exportStrategicSaveData(st));
    const restored = api.importStrategicSaveData(JSON.stringify(withSeed));
    return restoredLegacy.weatherSeed === wx.DEFAULT_SEED && restored.weatherSeed === st.weatherSeed;
  })());
  check('天候第1段階監査: 番号は海域付きで重複せず日本接近とアラビア海進路が地理に合う', (() => {
    let dup = false, maxLat = -90, minArabianLon = 999;
    for (let y = 1935; y <= 1949; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) {
      const ss = wx.getStormsAt(y, m, d, { seed: 20261223 });
      if (new Set(ss.map((x) => x.label)).size !== ss.length) dup = true;
      ss.forEach((x) => {
        if (x.basinId === 'typhoon_nw_pacific') maxLat = Math.max(maxLat, x.lat);
        if (x.basinId === 'cyclone_arabian') minArabianLon = Math.min(minArabianLon, x.lon);
      });
    }
    return !dup && maxLat > 34 && minArabianLon > 50;
  })());
  check('天候第1段階監査: 異常seedと表示モードは既定へ正規化される', (() => {
    const bad = JSON.parse(api.exportStrategicSaveData(st));
    bad.weatherSeed = ''; bad.mapLayers = 'x';
    const restored = api.importStrategicSaveData(JSON.stringify(bad));
    return wx.normalizeSeed(null) === wx.DEFAULT_SEED && wx.normalizeSeed(false) === wx.DEFAULT_SEED
      && restored.weatherSeed === wx.DEFAULT_SEED
      && restored.mapLayers.weatherMode === 'normal' && restored.mapLayers.weatherAnim === true;
  })());
  check('天候第1段階監査: ぼかし時は暴風域入りを断定しない', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const blurred = wx.getStormsAt(1938, 8, 15, { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] })
      .find((x) => x.id === st0.id);
    const ap = wx.getApproachingStorm(blurred.lat + 6.5, blurred.lon, 1938, 8, 15,
      { seed: 12345, observerPoints: [{ lat: -40, lon: 60 }] });
    return ap && ap.id === st0.id && ap.possibleStormRadius && !ap.inStormRadius;
  })());
  check('天候第1段階: 表示3状態と予報描画・非表示が描画例外なく切り替わる', (() => {
    const drawMode = (mode) => {
      texts.length = 0;
      smap.focusGeo(16, 141, 4, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1938, eraMonth: 8, eraDay: 15,
        selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: { weatherMode: mode },
        currentTurn: 1, tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [],
        weatherSeed: 12345 });
      return [...texts];
    };
    const forecast = drawMode('forecast'), off = drawMode('off');
    const uiSrcWx = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    return forecast.some((t) => t.includes('台風') && t.includes('号'))
      && !off.some((t) => t.includes('台風シーズン'))
      && uiSrcWx.includes("cur === 'normal' ? 'forecast' : cur === 'forecast' ? 'off' : 'normal'")
      && uiSrcWx.includes('enemyWeatherHtml') && uiSrcWx.includes('approachingStormText');
  })());
  // 天候第2段階（2026-12-23）: 航行・燃料・出撃・補給・AI出発判断
  check('天候第2段階: 中心付近の倍率が下限・上限内で好天は全て1', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const c = wx.getWeatherAt(st0.lat, st0.lon, 8, 15, 1938, { seed: 12345 });
    const fair = wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 });
    return c.navMul >= 0.55 && c.navMul < 0.85 && c.fuelMul / c.navMul > 1.15 && c.fuelMul / c.navMul <= 1.65
      && c.sortieMul >= 0.45 && c.sortieMul < 0.8 && c.supplyMul >= 0.65 && c.supplyMul < 0.9
      && fair.navMul === 1 && fair.fuelMul === 1 && fair.sortieMul === 1 && fair.supplyMul === 1;
  })());
  check('天候第2段階: 航路見積もりは荒天で所要時間と燃料が増える', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const fleet = { ...st.fleets[0], lat: st0.lat, lon: st0.lon - 5, fuel: 99999,
      waypoints: [[st0.lat, st0.lon + 5]] };
    wx.setDate(8, 15, 1938, 12345);
    const aug = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    wx.setDate(1, 15, 1938, 12345);
    const jan = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    return aug.hours > jan.hours && aug.fuelCost > jan.fuelCost && aug.weatherNavMul < 1
      && jan.weatherNavMul === 1;
  })());
  check('天候第2段階: 基地航空の出撃機数が荒天で細り索敵線数は減らない', (() => {
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const base = { ...st.bases.find((b) => b.id === 'tokyo'), lat: st0.lat, lon: st0.lon,
      airbaseLv: 5, airUnits: { g3m_96: 60, a2n_90: 30 } };
    wx.setDate(8, 15, 1938, 12345);
    const aug = globalThis.SolomonAircraft.getStrikeCapability('base', base, null, st.factions);
    const reconAug = globalThis.SolomonAircraft.getReconCapability('base', base, 8, st.factions);
    wx.setDate(1, 15, 1938, 12345);
    const jan = globalThis.SolomonAircraft.getStrikeCapability('base', base, null, st.factions);
    const reconJan = globalThis.SolomonAircraft.getReconCapability('base', base, 8, st.factions);
    return aug.sortieMul < 1 && aug.strikeCount < jan.strikeCount && aug.strikeCount >= 1
      && reconAug.maxLines === reconJan.maxLines;
  })());
  check('天候第2段階: 補給辺通過率へ荒天が掛かり下限を割らない', (() => {
    const hist = globalThis.SolomonHistorical;
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    stW.eraYear = 1938; stW.eraMonth = 8; stW.weatherSeed = 12345;
    const pairs = stW.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) {
      const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
    }
    const st0 = wx.getStormsAt(1938, 8, 15, { seed: 12345 })[0];
    const byIdW = new Map(stW.bases.map((b) => [b.id, b]));
    const augEdges = hist.seaSupplyArrival(stW, 'JP').edges;
    const nearest = augEdges.map((e) => {
      const a = byIdW.get(e.from), b = byIdW.get(e.to);
      return { e, d: Math.hypot((a.lat + b.lat) / 2 - st0.lat, (a.lon + b.lon) / 2 - st0.lon) };
    }).sort((x, y) => x.d - y.d)[0].e;
    stW.eraMonth = 1;
    const janEdge = hist.seaSupplyArrival(stW, 'JP').edges
      .find((e) => e.from === nearest.from && e.to === nearest.to && e.kind === nearest.kind);
    return augEdges.every((e) => e.pass >= 0.05 && e.pass <= 1)
      && nearest.pass < janEdge.pass
      && augEdges.every((e) => !/台風\d+号|サイクロン\d+号/.test(e.cause || ''));
  })());
  check('天候第2段階: AI侵攻・輸送の出発判断へ天候が接続されている', (() => {
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    return aiSrc.includes('aiWeatherAt') && aiSrc.includes('wxSeverity * 260')
      && aiSrc.includes('targetNav <= 0.70') && aiSrc.includes('wxDestFactor') && aiSrc.includes('needRaw')
      && econSrc.includes('wx?.navMul') && econSrc.includes('wx?.fuelMul');
  })());
  check('天候第2段階監査: 戦略見積もり燃料は実消費基準で油槽船込み', (() => {
    const fleet = { ...st.fleets[0], lat: 20, lon: 140, fuel: 10, waypoints: [[20, 150]] };
    wx.setDate(1, 15, 1938, 12345);
    const tac = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner]);
    const strat = api.calcFleetRouteStats(fleet, undefined, st.factions[fleet.owner], { strategic: true });
    return strat.fuelCost < tac.fuelCost && Math.abs(strat.fuelCost / tac.fuelCost - 0.35) < 0.05;
  })());
  check('天候第2段階監査: 補給主因は荒天を名指しし水運辺も返す', (() => {
    const hist = globalThis.SolomonHistorical;
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stW);
    stW.eraYear = 1938; stW.eraMonth = 8; stW.weatherSeed = 12345;
    const pairs = stW.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) { const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; } }
    const res = hist.seaSupplyArrival(stW, 'JP');
    return res.edges.some((e) => e.waterRoute)
      && res.edges.every((e) => e.pass >= 0.05 && e.pass <= 1);
  })());
  // 動作軽量化（2026-12-24）: 日付単位・辺共有・72時間キャッシュと読込二重生成削減。
  // いずれも結果不変が条件で、キャッシュが古い値を返す形になっていないかを見る。
  check('軽量化: 天候の日付単位キャッシュは日付・seedを跨いで古い値を返さない', (() => {
    const a1 = wx.getWeatherAt(18, 137, 8, 15, 1938, { seed: 12345 });
    const b = wx.getWeatherAt(18, 137, 1, 15, 1938, { seed: 12345 });
    const c = wx.getWeatherAt(18, 137, 8, 15, 1938, { seed: 777 });
    const a2 = wx.getWeatherAt(18, 137, 8, 15, 1938, { seed: 12345 });
    return JSON.stringify(a1) === JSON.stringify(a2)
      && a1.intensity !== b.intensity && JSON.stringify(a1) !== JSON.stringify(c);
  })());
  check('軽量化: 辺天候共有キャッシュでも到達率・辺通過率が変わらない', (() => {
    const hist = globalThis.SolomonHistorical;
    const mkWar = () => {
      const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      hist.ensureHistoricalSystems(stW);
      stW.eraYear = 1938; stW.eraMonth = 8; stW.weatherSeed = 12345;
      const pairs = stW.historical.diplomacyPairs;
      for (const o of ['US', 'UK', 'AU', 'NL']) { const k = ['JP', o].sort().join('-');
        if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; } }
      return stW;
    };
    const stA = mkWar(), stB = mkWar();
    const jpA = hist.seaSupplyArrival(stA, 'JP');
    hist.seaSupplyArrival(stA, 'US'); // 別陣営でも辺天候係数を共有する
    const jpB = hist.seaSupplyArrival(stB, 'JP');
    // 署名を変えて再計算させても、共有キャッシュ経由で同じ辺通過率になる
    stA.bases.find((x) => x.id === 'tokyo').airbaseLv += 1;
    const jpA2 = hist.seaSupplyArrival(stA, 'JP');
    return JSON.stringify(jpA.edges) === JSON.stringify(jpB.edges)
      && JSON.stringify(jpA.edges) === JSON.stringify(jpA2.edges)
      && JSON.stringify(jpA.byBase) === JSON.stringify(jpB.byBase);
  })());
  check('軽量化: 索敵guardOfの72時間キャッシュは入力変化で再計算する', (() => {
    const shared = { ensuredFleets: new WeakSet(), baseGuard: new Map() };
    const base = { id: 'guard_b', short: '警戒', owner: 'JP', lat: 35, lon: 139,
      airbaseLv: 3, airType: 'airfield', facilities: {} };
    const fleet = { id: 'guard_f', short: '敵艦隊', owner: 'US', lat: 35.2, lon: 139.2,
      type: 'surface', ships: [{ classKey: 'fubuki_dd', sunk: false }] };
    api.evaluateReconVisibility([fleet], [base], 'day', 1, [], null, null, { sharedCache: shared });
    const before = shared.baseGuard.get(base)?.day;
    base.airbaseLv = 0; // 72時間内の飛行場喪失を想定
    api.evaluateReconVisibility([fleet], [base], 'day', 2, [], null, null, { sharedCache: shared });
    return before === api.getBaseAutoGuardRange({ ...base, airbaseLv: 3 }, 'day')
      && shared.baseGuard.get(base)?.day === 0;
  })());
  check('軽量化: セーブ読込でcreateStrategicBasesは1回だけ', (() => {
    const raw = api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP'));
    let count = 0;
    const orig = world.createStrategicBases;
    world.createStrategicBases = (...args) => { count++; return orig(...args); };
    try {
      const restored = api.importStrategicSaveData(raw);
      return count === 1 && restored.bases.length === EXPECTED_BASE_COUNT;
    } finally { world.createStrategicBases = orig; }
  })());
  // 天候第3段階（2026-12-23）: 損傷・事故、港湾／飛行場、洋上給油・積載、AI回避
  const findStormCenter = (pred) => {
    for (let y = 1935; y < 1949; y++) for (let m = 1; m <= 12; m++) {
      for (const s0 of wx.getStormsAt(y, m, 15, { seed: 12345 })) {
        const c = wx.getWeatherAt(s0.lat, s0.lon, m, 15, y, { seed: 12345 });
        if (pred(c)) return { s0, c, y, m };
      }
    }
    return null;
  };
  check('天候第3段階: 危険度・港湾・飛行場・移送倍率が範囲内で好天は1、気候だけでは損傷閾値に届かない', (() => {
    const hit = findStormCenter((c) => c.hazard >= 0.5);
    const fair = wx.getWeatherAt(16, 144, 1, 15, 1938, { seed: 12345 });
    const monsoon = wx.getWeatherAt(15, 89, 7, 15, 1938, { seed: 12345 });
    return Boolean(hit) && hit.c.portMul >= 0.35 && hit.c.portMul < 0.8
      && hit.c.airfieldMul >= 0.4 && hit.c.airfieldMul < 0.85
      && hit.c.transferMul >= 0.25 && hit.c.transferMul < 0.7
      && fair.hazard === 0 && fair.portMul === 1 && fair.airfieldMul === 1 && fair.transferMul === 1
      && monsoon.hazard < 0.3 && monsoon.portMul < 1;
  })());
  check('天候第3段階: 暴風域中心級では洋上給油が中止され燃料を消費しない', (() => {
    const hit = findStormCenter((c) => c.transferMul < 0.45);
    if (!hit) return false;
    wx.setDate(hit.m, 15, hit.y, 12345);
    const oiler = { id: 'wx-oiler', short: '油槽船団', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 500, maxFuel: 1000, cargoLoad: { heavyOil: 800 },
      ships: [{ name: '油槽船', classKey: 'kawasaki_tanker', sunk: false }] };
    const target = { id: 'wx-target', short: '対象艦隊', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 100, maxFuel: 1000, cargoLoad: {},
      ships: [{ name: '駆逐艦', classKey: 'kagero_dd', sunk: false }] };
    const res = api.refuelFleetAtSea(oiler, target);
    return res.ok === false && res.weatherAbort === true
      && oiler.cargoLoad.heavyOil === 800 && target.fuel === 100;
  })());
  check('天候第3段階: 荒天港の積載量と飛行場の新規受入容量が細る', (() => {
    const hit = findStormCenter((c) => c.portMul < 0.75 && c.airfieldMul < 0.8);
    if (!hit) return false;
    const mkBase = () => ({ ...st.bases.find((b) => b.id === 'tokyo'), lat: hit.s0.lat, lon: hit.s0.lon,
      owner: 'JP', portLv: 5, airbaseLv: 5, airType: 'airfield', iron: 99999, airUnits: {} });
    const srcFleet = st.fleets.find((f) => api.getFleetCargoCapacity(f).maxSupply > 200) || st.fleets[0];
    const mkFleet = (base) => ({ ...srcFleet, id: 'wx-load', owner: 'JP',
      lat: base.lat, lon: base.lon, dockedBaseId: base.id, cargoLoad: {}, troopLoad: [],
      ships: (srcFleet.ships || []).map((sh) => ({ ...sh })) });
    wx.setDate(hit.m, 15, hit.y, 12345);
    const stormBase = mkBase();
    const stormRes = api.loadCargoAndTroopsToFleet(mkFleet(stormBase), stormBase, { iron: 99999 }, []);
    const stormCap = globalThis.SolomonStrategicStockpile.effectiveAirCap(stormBase);
    wx.setDate(1, 15, 1938, 12345);
    const fairBase = { ...mkBase(), lat: 16, lon: 144 };
    const fairRes = api.loadCargoAndTroopsToFleet(mkFleet(fairBase), fairBase, { iron: 99999 }, []);
    const fairCap = globalThis.SolomonStrategicStockpile.effectiveAirCap(fairBase);
    return stormRes.ok && fairRes.ok && stormRes.curSupply < fairRes.curSupply
      && stormCap < fairCap && fairCap === 120;
  })());
  check('天候第3段階: 損傷判定とAI回避が配線され沈没を入れない', (() => {
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    const logiSrc = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
    return econSrc.includes('applyStormDamage') && econSrc.includes('Math.max(45, before - Math.min(amt, dmgBudget))')
      && econSrc.includes('weatherHash01') && aiSrc.includes('ownHazard >= 0.3')
      && aiSrc.includes('destStormy') && logiSrc.includes('weatherAbort');
  })());
  check('天候第3段階監査: 積載・給油の連打で累計上限を超えない', (() => {
    const hit = findStormCenter((c) => c.portMul < 0.8 && c.transferMul >= 0.55 && c.transferMul < 0.9);
    if (!hit) return false;
    wx.setDate(hit.m, 15, hit.y, 12345);
    const base = { ...st.bases.find((b) => b.id === 'tokyo'), lat: hit.s0.lat, lon: hit.s0.lon,
      owner: 'JP', portLv: 5, iron: 99999 };
    const srcFleet = st.fleets.find((f) => api.getFleetCargoCapacity(f).maxSupply > 200) || st.fleets[0];
    const fleet = { ...srcFleet, id: 'wx-repeat', owner: 'JP', lat: base.lat, lon: base.lon,
      dockedBaseId: base.id, cargoLoad: {}, troopLoad: [],
      ships: (srcFleet.ships || []).map((sh) => ({ ...sh })) };
    const capMax = api.getFleetCargoCapacity(fleet).maxSupply;
    for (let i = 0; i < 8; i++) api.loadCargoAndTroopsToFleet(fleet, base, { iron: 99999 }, []);
    const loaded = api.getFleetUsedCargoWeight(fleet);
    const oiler = { id: 'wx-oiler2', short: '油槽船団', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 500, maxFuel: 1000, cargoLoad: { heavyOil: 5000 },
      ships: [{ name: '油槽船', classKey: 'kawasaki_tanker', sunk: false }] };
    const target = { id: 'wx-target2', short: '対象艦隊', owner: 'JP', lat: hit.s0.lat, lon: hit.s0.lon,
      dockedBaseId: null, fuel: 100, maxFuel: 1000, cargoLoad: {},
      ships: [{ name: '駆逐艦', classKey: 'kagero_dd', sunk: false }] };
    for (let i = 0; i < 6; i++) api.refuelFleetAtSea(oiler, target);
    return loaded <= Math.floor(capMax * hit.c.portMul) + 1
      && target.fuel <= 100 + Math.floor(900 * hit.c.transferMul) + 1;
  })());
  check('天候第3段階監査: 複数ストームで危険度が個体を混ぜない', (() => {
    const c = wx.getWeatherAt(13.43, 141.79, 11, 5, 1935, { seed: 777 });
    return c.hazard < 0.45 && Boolean(c.hazardStormId) === (c.hazard > 0);
  })());
  check('マップ回帰: 残像クリアAPIがある', typeof smap.clearLastContacts === 'function');
  // マップ改善6項目回帰（2026-12-15）: ラベル過密・鉄道主張・海域形状・地形密度・守備段階・勢力色
  const kansai = drawAt(27, 1, 34.7, 135.5);
  check('マップ改善: 関西圏詳細ズームで拠点名が接頭辞なしで読める',
    ['京都', '神戸', '大阪'].every((n) => kansai.includes(n))
    && !kansai.some((t) => /^\[(市|工|廠|河|山|林|川|島|泊)/.test(t)));
  check('マップ改善: 兵科アイコンは選択中・交戦中のみ（関西圏で氾濫しない）',
    kansai.filter((t) => ['歩', '砲', '輜', '機', '偵', '通', '衛', '治', '沿', '空'].includes(t)).length <= 5); // 選択中（京浜）の最大5件のみ
  check('マップ改善: 守備表示は主要・選択・交戦のみで全拠点に出ない',
    kansai.filter((t) => /守備/.test(t)).length <= 5); // ラベル外向き配置で主要拠点分が置けるようになった分を含む上限
  check('マップ改善: 海域・勢力圏は海岸線クリップ、鉄道は詳細ズームで細線化',
    (() => { const src = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
      return src.includes('clipToSea(ctx, w, h)') && src.includes('clipToLand(ctx, w, h)')
        && src.includes('const zoomW = Math.max(0.68') && src.includes('rgba(217,164,65,0.78)'); })()); // 第3段階で太さは倍率に連続追随
  check('マップ改善: 地形質感に平野が加わり密度が上がっている',
    smap.TERRAIN_REGIONS.some((r) => r.kind === 'plain') && smap.TERRAIN_REGIONS.length >= 55);
} catch (e) { check('戦略マップ・ブラッシュアップ回帰', false, e.stack); }



// マップ改善監査回帰（2026-12-15）: 記録用モックでNaN・引数なしclip・情報漏れ・クラスタ警告を検出
try {
  const smap = globalThis.SolomonStrategicMap;
  check('マップ監査: 地形リージョン全件が妥当（カンマ欠落の静かな破壊検出）',
    smap.TERRAIN_REGIONS.length === 129 // 地形・地理残り2026-12-26: ケープヨークsavanna付け替え＋東岸jungle小リージョン追加。デンバー・エルパソ追加2027-01-01で+4
    && smap.TERRAIN_REGIONS.every((r) => ['mountain', 'jungle', 'desert', 'plain', 'plateau', 'forest', 'steppe', 'savanna', 'tundra'].includes(r.kind)
      && [r.lat, r.lon, r.rLat, r.rLon, r.rot].every(Number.isFinite))
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'desert' && r.lat === 35.0)
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === 16.0 && r.lon === 98.5)
    && !smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === 15.5 && (r.lon === 102.0 || r.lon === 104.5)) // イサーン高原・チャオプラヤ平原を密林にしない（監査2026-12-21）
    && smap.TERRAIN_REGIONS.some((r) => r.kind === 'mountain' && r.lat === 15.0 && r.lon === 107.5)); // アンナン山脈
  check('地形細部: 海溝14件・plateau/forest・チベット置換・砂漠平野是正が揃う',
    (() => { const gd = globalThis.SolomonGeoData; const R = smap.TERRAIN_REGIONS;
      const count = (k) => R.filter((r) => r.kind === k).length;
      return gd.BATHYMETRY.filter((f) => f.type === 'trench').length === 14
        && gd.BATHYMETRY.every((f) => f.coords.length >= 4 && f.coords.flat().every(Number.isFinite))
        && count('plateau') === 4 && count('forest') === 14 && count('mountain') === 52 // 地図東・北拡張2026-12-25＋デンバー周辺2027-01-01（コロラド・ロッキー／サングレ・デ・クリスト）
        && R.some((r) => r.kind === 'plateau' && r.lat === 33.0 && r.lon === 86.0) // チベット高原
        && !R.some((r) => r.kind === 'mountain' && r.lat === 32.5 && r.lon === 88.0) // 旧チベット山地楕円は残らない
        && R.some((r) => r.kind === 'mountain' && r.lat === 36.5 && r.lon === 85.0) // 崑崙
        && R.some((r) => r.kind === 'plain' && r.lat === 30.5 && r.lon === 105.0) // 四川盆地
        && R.some((r) => r.kind === 'desert' && r.lat === 43.5 && r.lon === 104.0) // ゴビ是正後
        && !R.some((r) => r.kind === 'desert' && r.lat === 42.5 && r.lon === 103.0)
        && R.some((r) => r.kind === 'forest' && r.lat === -39.5 && r.lon === 175.8); })()); // NZ北島林（陸上座標）
  check('地形細部監査: 新海溝6件の帯が自己交差せず頂点が海面上（トンガねじれ・スンダ東縁陸上化の再発防止）',
    (() => { const gd = globalThis.SolomonGeoData; const isLand = globalThis.SolomonSeaRoute?.isLand;
      const norm = (lon) => (lon < -30 ? lon + 360 : lon);
      const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], t = [d[0] - c[0], d[1] - c[1]];
        const den = r[0] * t[1] - r[1] * t[0]; if (!den) return false;
        const u = ((c[0] - a[0]) * t[1] - (c[1] - a[1]) * t[0]) / den;
        const v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        return u > 0.001 && u < 0.999 && v > 0.001 && v < 0.999; };
      // 追加6件は BATHYMETRY 末尾側（陸棚3件の前）に連続する。件数でなく経度域で特定しないよう
      // 海溝全体の自己交差なし＋スンダ/マニラ/トンガ帯の頂点海面上で判定する
      const trenches = gd.BATHYMETRY.filter((f) => f.type === 'trench');
      const selfFree = trenches.every((f) => { const pts = f.coords.map(([la, lo]) => [la, norm(lo)]);
        for (let i = 0; i < pts.length; i++) for (let j = i + 2; j < pts.length; j++) {
          if (i === 0 && j === pts.length - 1) continue;
          if (segX(pts[i], pts[(i + 1) % pts.length], pts[j], pts[(j + 1) % pts.length])) return false;
        } return true; });
      const seaPts = typeof isLand === 'function' && trenches.slice(-6)
        .every((f) => f.coords.every(([la, lo]) => !isLand(la, lo > 180 ? lo - 360 : lo)));
      return selfFree && seaPts; })());
  check('地形残り: 環礁9件陸判定・海底地形自己交差なし・新種別・国境年代切替（2026-12-24）',
    (() => { const gd = globalThis.SolomonGeoData; const sr = globalThis.SolomonSeaRoute;
      const rows = globalThis.SolomonStrategicWorld.STRATEGIC_BASE_ROWS;
      const atolls = ['iwo_jima', 'wake', 'midway', 'johnston', 'palmyra', 'eniwetok', 'wotje', 'roi_namur', 'woleai'];
      const atollLand = atolls.every((id) => { const r = rows.find((x) => x[0] === id); return r && sr.isLand(r[4], r[5]); });
      const norm = (lon) => (lon < -30 ? lon + 360 : lon);
      const segX = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], t = [d[0] - c[0], d[1] - c[1]];
        const den = r[0] * t[1] - r[1] * t[0]; if (!den) return false;
        const u = ((c[0] - a[0]) * t[1] - (c[1] - a[1]) * t[0]) / den;
        const v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        return u > 0.001 && u < 0.999 && v > 0.001 && v < 0.999; };
      const bathyFree = gd.BATHYMETRY.every((f) => { const pts = f.coords.map(([la, lo]) => [la, norm(lo)]);
        for (let i = 0; i < pts.length; i++) for (let j = i + 2; j < pts.length; j++) {
          if (i === 0 && j === pts.length - 1) continue;
          if (segX(pts[i], pts[(i + 1) % pts.length], pts[j], pts[(j + 1) % pts.length])) return false;
        } return true; });
      const count = (k) => smap.TERRAIN_REGIONS.filter((r) => r.kind === k).length;
      const bordersAt = (y) => gd.POLITICAL_BORDERS
        .filter((b) => (b.fromYear == null || y >= b.fromYear) && (b.toYear == null || y <= b.toYear)).length;
      return atollLand && bathyFree
        && count('steppe') === 5 && count('savanna') === 6 && count('tundra') === 4 && count('plain') === 18 // 地図東・北拡張2026-12-25＋グレートプレーンズ西縁2027-01-01
        && gd.POLITICAL_BORDERS.length === 31 // 地形・地理残り2026-12-26: シャン州併合線の複合線分割（27→31）
        && bordersAt(1935) === 18 && bordersAt(1941) === 21 && bordersAt(1943) === 21 && bordersAt(1945) === 22
        && bordersAt(1946) === 19 && bordersAt(1947) === 22; })());
  check('地形残り監査: 非渡船via全点陸上・補完リング生成物一致（2026-12-24）',
    (() => { const sr = globalThis.SolomonSeaRoute;
      const rail = globalThis.SolomonStrategicWorld.STRATEGIC_RAILWAYS;
      const viaLand = rail.filter((r) => r.chokepoint !== 'ferry')
        .every((r) => (r.via || []).every(([la, lo]) => sr.isLand(la, lo)));
      // 補完表（tools/build-coastline.js）と生成物末尾30リングの一致をオフラインで固定する
      const fs2 = require('fs'); const path2 = require('path');
      const toolSrc = fs2.readFileSync(path2.join(__dirname, '..', 'build-coastline.js'), 'utf8');
      const m = toolSrc.match(/const SUPPLEMENT_RINGS = (\[[\s\S]*?\n\]);/);
      const supplement = m ? JSON.parse(m[1].replace(/\/\/[^\n]*/g, '').replace(/,\s*\]/g, ']')) : null;
      const coast = globalThis.SolomonCoastline;
      const tail = coast.slice(-30).map((flat) => { const pts = [];
        for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]); return pts; });
      return viaLand && supplement && JSON.stringify(supplement) === JSON.stringify(tail); })());
  check('地形・地理残り2026-12-26: 環礁21件陸判定・シャン州併合線・ケープヨークsavanna・海路近道',
    (() => { const gd = globalThis.SolomonGeoData; const sr = globalThis.SolomonSeaRoute;
      const rows = globalThis.SolomonStrategicWorld.STRATEGIC_BASE_ROWS;
      const isles = ['ulithi', 'jaluit', 'maloelap', 'mili', 'tarawa', 'makin', 'canton', 'majuro', 'abemama', 'kwajalein',
        'ishigaki', 'chichijima', 'tulagi', 'santa_cruz', 'green_island', 'emirau', 'peleliu', 'kodiak', 'thursday_island', 'ternate', 'kolombangara'];
      const isleLand = isles.every((id) => { const r = rows.find((x) => x[0] === id); return r && sr.isLand(r[4], r[5]); });
      const annex = gd.POLITICAL_BORDERS.some((b) => b.fromYear === 1943 && b.toYear === 1945
        && b.coords.some(([la, lo]) => la >= 21.5 && lo >= 97.9 && lo <= 98.4)); // サルウィン川以東・北端22N級の併合線
      const cape = smap.TERRAIN_REGIONS.some((r) => r.kind === 'savanna' && r.lat === -13.0 && r.lon === 142.5)
        && smap.TERRAIN_REGIONS.some((r) => r.kind === 'jungle' && r.lat === -13.8 && r.lon === 143.45);
      const nm = globalThis.SolomonSeaRouteNm || {};
      return isleLand && annex && cape
        && nm['portland|seattle'] <= 360 && nm['nagoya|osaka'] <= 300; })());
  // Path2Dスタブを入れて海岸線クリップ経路を実際に実行し、clip引数とNaNを記録する
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const calls = [];
  const recCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
    save() { calls.push(['save']); }, restore() { calls.push(['restore']); },
    beginPath() {}, closePath() {}, moveTo(x, y) { calls.push(['moveTo', x, y]); }, lineTo(x, y) { calls.push(['lineTo', x, y]); },
    quadraticCurveTo(cx, cy, x, y) { calls.push(['quadraticCurveTo', cx, cy, x, y]); },
    stroke() { calls.push(['stroke', this.strokeStyle]); }, fill() { calls.push(['fill', this.fillStyle]); },
    clearRect() {}, fillRect(x, y, w2, h2) { calls.push(['fillRect', x, y, w2, h2]); }, strokeRect() {},
    setLineDash() {}, clip(path) { calls.push(['clip', path ? 'path' : 'NOARG']); }, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc(x, y, r) { calls.push(['arc', x, y, r]); }, ellipse(x, y, rx, ry) { calls.push(['ellipse', x, y, rx, ry]); },
    rect() {}, measureText: (t) => ({ width: String(t).length * 8 }),
    fillText(t, x, y) { calls.push(['fillText', String(t), x, y, this.fillStyle]); } };
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const drawRec = (scale, lat, lon, layers, extra = {}) => {
    calls.length = 0;
    smap.focusGeo(lat, lon, scale, 900, 400);
    smap.drawStrategicMap(recCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
      autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
      selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: layers || {},
      currentTurn: 1, tradeContracts: [], historical: st.historical, airFlights: [], combatMarkers: [], ...extra });
    return [...calls];
  };
  const allOn = drawRec(9, 35.5, 138, { control: true, airRange: true, seaControl: true, recon: true, supply: true });
  const allOff = drawRec(9, 35.5, 138, {});
  check('マップ監査: 描画コールにNaNがなく引数なしclipもない（山脈陰影クリップ）',
    allOn.every((c) => c.slice(1).every((v) => typeof v !== 'number' || Number.isFinite(v)))
    && !allOn.some((c) => c[0] === 'clip' && c[1] === 'NOARG')
    && allOn.some((c) => c[0] === 'clip' && c[1] === 'path'),
    JSON.stringify(allOn.filter((c) => c.slice(1).some((v) => typeof v === 'number' && !Number.isFinite(v))).slice(0, 5)));
  check('マップ監査: 情報レイヤーON/OFFで描画コール列が実際に変わる',
    allOn.length > allOff.length + 20);
  check('マップ監査: save/restoreが釣り合う',
    allOn.filter((c) => c[0] === 'save').length === allOn.filter((c) => c[0] === 'restore').length);
  // 敵tier1拠点の施設・要塞の正確値が地図に出ない（概算のみ）。陽性対照として自軍詳細は出る
  const manila = st.bases.find((b) => b.id === 'manila');
  manila.fortLevel = 3;
  manila.intel = { JP: { everInspected: true, lastTurn: 1, detailLevel: 1, estPortLv: 3.5, estAirbaseLv: 3.5 } };
  const enemyTexts = drawRec(20, manila.lat, manila.lon, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  const homeTexts2 = drawRec(20, 35.62, 139.78, {}).filter((c) => c[0] === 'fillText').map((c) => c[1]);
  check('マップ監査: 敵拠点の港/空/要塞の正確値が漏れず概算のみ（自軍は詳細表示）',
    !enemyTexts.some((t) => /港\d|空\d|要塞\d/.test(t)) && enemyTexts.some((t) => /施設[大中小]規模/.test(t))
    && homeTexts2.some((t) => /港5/.test(t)));
  manila.fortLevel = 0;
  // クラスタ警告バッジとクラスタラベルの当たり判定（拡大）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyo = stC.bases.find((b) => b.id === 'tokyo');
  tokyo.groundBattle = { active: true, breakthrough: 40 };
  calls.length = 0;
  smap.focusGeo(35.5, 138, 1.6, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stC.bases, fleets: [], factions: stC.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stC.historical, airFlights: [], combatMarkers: [] });
  const clusterLabel = calls.find((c) => c[0] === 'fillText' && /他\d+拠点$/.test(c[1]));
  const clusterHit = clusterLabel
    ? smap.findHitUnit(clusterLabel[2] + 4, clusterLabel[3] - 4, 900, 400, stC.bases, [], 'JP', 1935, 1, { selectedType: 'base', selectedId: 'osaka' })
    : null;
  check('マップ監査: クラスタに交戦バッジが出てラベルタップでもクラスタ拡大判定になる',
    calls.some((c) => c[0] === 'fillText' && c[1] === '⚔')
    && Boolean(clusterHit?.cluster?.length > 1));
  // 停泊バッジ数字が白地に白文字でない
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const jpFleet = stD.fleets.find((f) => f.owner === 'JP');
  const tokyoD = stD.bases.find((b) => b.id === 'tokyo');
  jpFleet.dockedBaseId = 'tokyo'; jpFleet.lat = tokyoD.lat; jpFleet.lon = tokyoD.lon;
  calls.length = 0;
  smap.focusGeo(tokyoD.lat, tokyoD.lon, 20, 900, 400);
  smap.drawStrategicMap(recCtx, 900, 400, { bases: stD.bases, fleets: stD.fleets, factions: stD.factions,
    autoConvoys: [], landConvoys: [], aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1,
    selectedType: 'base', selectedId: 'osaka', pendingEncounters: [], mapLayers: {},
    currentTurn: 1, tradeContracts: [], historical: stD.historical, airFlights: [], combatMarkers: [] });
  check('マップ監査: 停泊バッジの数字が濃色文字で読める',
    calls.some((c) => c[0] === 'fillText' && c[1] === '1' && c[4] === '#0b2239'));
  if (prevPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D;
} catch (e) { check('マップ改善監査回帰', false, e.stack); }

// 戦略マップ質感刷新B案第3段階回帰（2026-12-21）: 航路平滑化・並行線横ずれ・補給フロー・LODフェード
try {
  const smap = globalThis.SolomonStrategicMap;
  // LODフェード関数: 境界ちょうど0.5、前後±15%（対数）で0→1、単調
  check('第3段階: lodAlphaは境界で0.5・±15%で0/1・単調',
    Math.abs(smap.lodAlpha(3.2, 3.2) - 0.5) < 1e-9
    && smap.lodAlpha(3.2 / 1.15, 3.2) < 1e-9 && smap.lodAlpha(3.2 * 1.15, 3.2) > 1 - 1e-9
    && [2, 2.8, 3.2, 3.6, 5].every((v, i, a) => i === 0 || smap.lodAlpha(v, 3.2) >= smap.lodAlpha(a[i - 1], 3.2)));
  check('第3段階: LOD4段階（戦略/作戦/地域/詳細）の境界が3.2/7/16',
    JSON.stringify(smap.LOD_BOUNDARIES) === '[3.2,7,16]'
    && smap.lodStage(2) === 1 && smap.lodStage(3.2) === 2 && smap.lodStage(7) === 3 && smap.lodStage(16) === 4);
  check('第3段階: tier3は戦略で全濃度・作戦/地域で消え・詳細で薄く現れる',
    smap.tier3Alpha(2) === 1 && smap.tier3Alpha(5) === 0 && smap.tier3Alpha(10.5) > 0.2 && smap.tier3Alpha(10.5) < 0.5
    && smap.tier3Alpha(20) > smap.tier3Alpha(10.5));
  // 角丸め: 端点不変、丸め量は隣接区間28%・上限px以内
  const cmds = smap.buildSmoothPathCommands([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 10);
  check('第3段階: 角丸めは端点を動かさず上限10pxで二次ベジェ化する',
    cmds[0][1] === 0 && cmds[0][2] === 0 && cmds[cmds.length - 1][1] === 100 && cmds[cmds.length - 1][2] === 100
    && cmds.some((c) => c[0] === 'q' && c[1] === 100 && c[2] === 0)
    && cmds.some((c) => c[0] === 'l' && c[1] === 90 && c[2] === 0));
  const cmdsShort = smap.buildSmoothPathCommands([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 20);
  check('第3段階: 短区間の丸め量は隣接区間の28%以内',
    cmdsShort.some((c) => c[0] === 'l' && Math.abs(c[1] - 7.2) < 1e-9 && c[2] === 0));
  // 横ずれ: 端点不変・中間約4px・往復（符号反転）で同じ物理位置
  const fwd = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 4, 1);
  const rev = smap.offsetPolylinePoints([{ x: 200, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }], 4, -1);
  check('第3段階: 補給線の横ずれは端点不変・中間4px・往復で同じ側',
    fwd[0].x === 0 && fwd[0].y === 0 && fwd[2].x === 200 && Math.abs(fwd[1].y + 4) < 1e-9
    && Math.abs(rev[1].y - fwd[1].y) < 1e-9);
  const two = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }], 4, 1);
  check('第3段階: 2点の補給線も端点を残して中間を横ずれさせる',
    two.length === 4 && two[0].y === 0 && two[3].y === 0 && Math.abs(two[1].y + 4) < 1e-9);
  // 監査2026-12-21: 短い2点線では横ずれが線長に対して過大にならない
  const twoShort = smap.offsetPolylinePoints([{ x: 0, y: 0 }, { x: 20, y: 0 }], 4, 1);
  check('第3段階監査: 短い2点線の横ずれは線長に応じて縮小する',
    Math.abs(twoShort[1].y + 4 * 20 / 60) < 1e-9 && twoShort[0].y === 0 && twoShort[3].y === 0);
  // 実描画: 補給レイヤーで二次ベジェ（平滑化）と有限座標のみが出る
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const calls3 = [];
  const rec3 = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo(x, y) { calls3.push(['moveTo', x, y]); }, lineTo(x, y) { calls3.push(['lineTo', x, y]); },
    quadraticCurveTo(cx, cy, x, y) { calls3.push(['quadraticCurveTo', cx, cy, x, y]); },
    stroke() {}, fill() {}, clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    arc(x, y, r) { calls3.push(['arc', x, y, r]); }, ellipse() {}, rect() {},
    measureText: (t) => ({ width: String(t).length * 8 }), fillText() {} };
  smap.focusGeo(35.5, 138, 10.5, 900, 400);
  smap.drawStrategicMap(rec3, 900, 400, { bases: st3.bases, fleets: st3.fleets, factions: st3.factions,
    autoConvoys: st3.autoConvoys, landConvoys: st3.landConvoys, aidRoutes: st3.aidRoutes, playerSide: 'JP',
    eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
    mapLayers: { supply: true }, currentTurn: 1, tradeContracts: st3.tradeContracts,
    historical: st3.historical, airFlights: [], combatMarkers: [] });
  check('第3段階: 補給レイヤー描画で角丸め（二次ベジェ）が出て座標が有限',
    calls3.some((c) => c[0] === 'quadraticCurveTo')
    && calls3.every((c) => c.slice(1).every(Number.isFinite)), `calls=${calls3.length}`);
} catch (e) { check('戦略マップ第3段階回帰', false, e.stack); }

// 地図東・北拡張監査回帰（2026-12-25）: 初期表示不変・パン範囲・新拠点の中心表示と
// 選択・死にラベルなし・地形/国境/河川/ゲート整合・海路グリッド一致・セーブ非対象
try {
  const smap = globalThis.SolomonStrategicMap;
  const sr = globalThis.SolomonSeaRoute, gd = globalThis.SolomonGeoData;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const norm = (lon) => (lon < -30 ? lon + 360 : lon);
  check('東北拡張監査: 投影範囲は東257°E・北65°Nで海路グリッドと一致（85,409セル。デンバー・エルパソ追加2027-01-01）',
    smap.MAP_BOUNDS.minLon === 66 && smap.MAP_BOUNDS.maxLon === 257
    && smap.MAP_BOUNDS.minLat === -46 && smap.MAP_BOUNDS.maxLat === 65
    && sr._auditGridBounds.minLon === 66 && sr._auditGridBounds.maxLon === 257
    && sr._auditGridBounds.minLat === -46 && sr._auditGridBounds.maxLat === 65
    && (Math.floor((65 + 46) / sr._auditGridBounds.step) + 1)
      * (Math.floor((257 - 66) / sr._auditGridBounds.step) + 1) === 85409);
  smap.resetView(441, 359);
  const home = smap.getView();
  check('東北拡張監査: 初期表示（ホーム倍率10.5・offset）が拡張前と一致',
    home.scale === 10.5 && Math.abs(home.offsetX - 536.8125) < 1e-6
    && Math.abs(home.offsetY - 445.8504) < 1e-3,
    `offset=${home.offsetX},${home.offsetY}`);
  // 詳細倍率で新拠点が中心表示・選択できる（フェアバンクスだけ北端クランプで
  // 中心より約20px上に出るが、ラベル・当たり判定は成立する）
  const centerOk = ['phoenix', 'anchorage'].every((id) => {
    const b = byId.get(id);
    smap.focusGeo(b.lat, b.lon, smap.DETAIL_SCALE, 441, 359);
    const p = smap.geoToPixel(b.lat, b.lon, 441, 359);
    return Math.abs(p.x - 220.5) < 0.01 && Math.abs(p.y - 179.5) < 0.01
      && smap.findHitUnit(p.x, p.y, 441, 359, st.bases, st.fleets, 'JP', 1935, 1,
        { selectedType: 'base', selectedId: id })?.item?.id === id;
  });
  const fb = byId.get('fairbanks');
  smap.focusGeo(fb.lat, fb.lon, smap.DETAIL_SCALE, 441, 359);
  const fbPx = smap.geoToPixel(fb.lat, fb.lon, 441, 359);
  check('東北拡張監査: フェニックス・アンカレッジは詳細倍率で画面中心、フェアバンクスは北端クランプ内（中心上約20px）で選択可',
    centerOk && Math.abs(fbPx.x - 220.5) < 0.01 && fbPx.y > 150 && fbPx.y < 170
    && smap.findHitUnit(fbPx.x, fbPx.y, 441, 359, st.bases, st.fleets, 'JP', 1935, 1,
      { selectedType: 'base', selectedId: 'fairbanks' })?.item?.id === 'fairbanks',
    `fb=${fbPx.x},${fbPx.y}`);
  // 最小倍率でも東端257°E・北端65°Nへパンで到達できる（端が画面内に入る）
  smap.setView(1, -1e9, 1e9, 441, 359);
  const eastPx = smap.geoToPixel(40, -103, 441, 359);
  const northPx = smap.geoToPixel(65, 180, 441, 359);
  check('東北拡張監査: 最小倍率1で東端257°E・北端65°Nがパン範囲内（画面内へ入る）',
    eastPx.x > 0 && eastPx.x < 441 && northPx.y > 0 && northPx.y < 359,
    `eastX=${eastPx.x} northY=${northPx.y}`);
  check('東北拡張監査: 地理ラベル110件に投影外の死にラベルがなく、新7件の陸海が正しい',
    smap.GEO_LABELS.length === 110
    && smap.GEO_LABELS.every((g) => g.lat >= -46 && g.lat <= 65 && norm(g.lon) >= 66 && norm(g.lon) <= 257)
    && [['アラスカ', true], ['チュクチ', true], ['ロッキー山脈', true], ['グレートベースン', true],
      ['クック湾', false], ['プリンス・ウィリアム湾', false], ['グレートプレーンズ', true]]
      .every(([name, land]) => { const g = smap.GEO_LABELS.find((x) => x.label === name);
        return g && sr.isLand(g.lat, g.lon) === land; }));
  check('東北拡張監査: 地形129件の東北拡張12件＋デンバー周辺4件は全中心が陸上、国境31件は東103°W・北65°Nまで届く',
    smap.TERRAIN_REGIONS.length === 129
    && smap.TERRAIN_REGIONS.slice(-17, -5).every((r) => sr.isLand(r.lat, r.lon))
    && smap.TERRAIN_REGIONS.slice(-4).every((r) => sr.isLand(r.lat, r.lon))
    && gd.POLITICAL_BORDERS.length === 31
    && gd.POLITICAL_BORDERS.some((b) => b.coords.some(([la, lo]) => la === 49 && lo === -103))
    && gd.POLITICAL_BORDERS.some((b) => b.coords.some(([la, lo]) => la === 65 && lo === -141)));
  check('東北拡張監査: 河川149・湖36件、新規河川が北端・東端側へ届き合流点が一致する',
    smap.INLAND_WATERWAYS.filter((w) => w.type === 'river').length === 149
    && smap.INLAND_WATERWAYS.filter((w) => w.type === 'lake').length === 36
    && ['ユーコン川', 'タナナ川', 'カスコクウィム川', 'マッケンジー川', 'レナ川下流']
      .every((name) => smap.INLAND_WATERWAYS.some((w) => w.name === name))
    && (() => { const yukon = smap.INLAND_WATERWAYS.find((w) => w.name === 'ユーコン川');
      const tanana = smap.INLAND_WATERWAYS.find((w) => w.name === 'タナナ川');
      return yukon.coords.some(([la, lo]) => la === 65.2 && lo === -152.1)
        && JSON.stringify(tanana.coords[tanana.coords.length - 1]) === '[65.2,-152.1]'; })());
  check('東北拡張監査: 海路ゲート520点は全て海面上、アンカレッジ海路2辺は陸上連続なし',
    sr._auditGates.length === 520 && sr._auditGates.every(([la, lo]) => !sr.isLand(la, lo))
    && ['kodiak', 'sitka'].every((id) => {
      const a = byId.get('anchorage'), b = byId.get(id);
      const pts = [[a.lat, a.lon], ...sr.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      return pts.length >= 3 && pts.slice(1).every((p, i) =>
        !sr.segmentLand(pts[i], p, i === 0 ? 0.4 : 0, i === pts.length - 2 ? 0.4 : 0).crosses);
    }));
  // 表示位置はセーブ対象外（v3不変）。フェアバンクス表示中に保存しても view は入らない
  smap.focusGeo(fb.lat, fb.lon, smap.DETAIL_SCALE, 441, 359);
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  check('東北拡張監査: セーブ形式v3のまま表示位置（view/offset）を含まない',
    saved.saveFormatVersion === 3 && !('view' in saved)
    && !JSON.stringify(saved).includes('offsetX'));
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('東北拡張監査: 経緯線は64°N・東端257°E（MAX_LON追随、105°W線あり）まで、雪線は夏に北へ寄せ直し済み',
    mapSrc.includes('lat <= 64') && mapSrc.includes('nLon <= MAX_LON') && !mapSrc.includes('nLon <= 250')
    && mapSrc.includes('const SNOW_LAT = [38.5, 39, 42, 46, 54, 60, 66, 62, 56, 48, 42, 39.5]'));
} catch (e) { check('地図東・北拡張監査回帰', false, e.stack); }


// 真珠湾攻撃ショートシナリオ詳細マップ回帰（2026-12-30）
try {
  const ph = globalThis.SolomonPearlHarborMap;
  const sc = world.STRATEGIC_SCENARIOS.find((x) => x.id === 'short_1941_12_07_pearl_harbor');
  check('真珠湾: 日本側のみプレイ可能で米軍担当予定を残さない',
    Boolean(sc) && sc.playableFactions.length === 1
    && sc.playableFactions[0] === 'JP'
    && Array.isArray(sc.plannedFactions) && sc.plannedFactions.length === 0
    && sc.badge.includes('日本側のみ') && sc.summary.includes('日本側のみプレイ可能です'));
  check('真珠湾マップ: シナリオ枠は選択可能で1ターン5分・攻撃110分22ターン',
    Boolean(sc) && sc.disabled === false && sc.kind === 'short' && ph.SCENARIO.turnMinutes === 5
    && ph.SCENARIO.attackMinutes === 110 && ph.SCENARIO.attackTurns === 22
    && ph.SCENARIO.japaneseUnit.operateAircraft === 9 && ph.SCENARIO.japaneseUnit.displayAircraft === 3
    && ph.SCENARIO.waves[0].aircraft === 183 && ph.SCENARIO.waves[1].aircraft === 167
    && ph.SCENARIO.waves[1].torpedoAircraft === 0);
  const span = ph.spanNm();
  check('真珠湾マップ: 範囲はエワ〜ホノルル・ホイーラー〜湾口沖（約16×17海里）で主要地点が範囲内',
    span.widthNm > 15 && span.widthNm < 17.5 && span.heightNm > 16.5 && span.heightNm < 18.5
    && ph.allAnchors().every((a) => ph.isInBounds(a.lat, a.lon))
    && ['ewa', 'hickam', 'wheeler', 'ford_island_nas'].every((id) => ph.AIRFIELDS.some((a) => a.id === id)));
  const mooring = Object.fromEntries(ph.MOORINGS.map((m) => [m.id, m]));
  check('真珠湾マップ: 戦艦8隻＋ヴェスタル＋ユタ、二重係留内側と乾ドックは魚雷不可・外側は可',
    ph.MOORINGS.filter((m) => m.kind === 'battleship').length === 8
    && ['maryland', 'tennessee', 'arizona', 'pennsylvania'].every((id) => mooring[id].torpedoReachable === false)
    && ['oklahoma', 'west_virginia', 'california', 'nevada', 'utah'].every((id) => mooring[id].torpedoReachable === true)
    && mooring.pennsylvania.berth === 'drydock' && mooring.utah.nearlyDefenseless === true
    && mooring.nevada.canAttemptSortie === true
    && mooring.oklahoma.lon > mooring.maryland.lon && mooring.west_virginia.lon > mooring.tennessee.lon);
  const view = ph.createView();
  const ford = ph.AIRFIELDS.find((a) => a.id === 'ford_island_nas');
  const px = ph.geoToPixel(ford.lat, ford.lon, 900, 700, view);
  const back = ph.pixelToGeo(px.x, px.y, 900, 700, view);
  check('真珠湾マップ: 投影往復が一致し当たり判定でフォード島飛行場を拾う',
    Math.abs(back.lat - ford.lat) < 1e-9 && Math.abs(back.lon - ford.lon) < 1e-9
    && ph.featureAtPixel(px.x, px.y, 900, 700, view, 20)?.id === 'ford_island_nas'
    && ph.distanceNm(ford.lat, ford.lon, ford.lat, ford.lon) === 0);
  // 初期拡大率B案（2026-12-30本人が確定）: フェーズ別初期表示
  check('真珠湾初期表示B案: 序盤1.75倍・航空1.45倍・全体は1.00倍で中心が画面中央に来る',
    (() => {
      const inScreen = (p, w, h) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
      const at = (id, v) => {
        const a = ph.AIRFIELDS.find((x) => x.id === id);
        return ph.geoToPixel(a.lat, a.lon, 390, 354, v);
      };
      const midgetView = ph.initialView(390, 354, 'midget');
      const airView = ph.initialView(390, 354, 'air');
      const midgetCenter = ph.geoToPixel(21.312, -157.970, 390, 354, midgetView);
      const airCenter = ph.geoToPixel(21.386, -157.965, 390, 354, airView);
      // リサイズ後も初期表示の中心を維持する
      const resized = ph.geoToPixel(21.312, -157.970, 900, 640,
        ph.resolveView(midgetView, 900, 640));
      const midgetBack = ph.pixelToGeo(midgetCenter.x, midgetCenter.y, 390, 354, midgetView);
      return ph.INITIAL_VIEWS.midget.scale === 1.75 && ph.INITIAL_VIEWS.air.scale === 1.45
        && midgetView.initialPhase === 'midget' && airView.initialPhase === 'air'
        && ph.createView().scale === 1 && !ph.createView().initialPhase
        && Math.abs(midgetCenter.x - 195) < 1e-9 && Math.abs(midgetCenter.y - 177) < 1e-9
        && Math.abs(airCenter.x - 195) < 1e-9 && Math.abs(airCenter.y - 177) < 1e-9
        && Math.abs(resized.x - 450) < 1e-9 && Math.abs(resized.y - 320) < 1e-9
        && Math.abs(midgetBack.lat - 21.312) < 1e-9 && Math.abs(midgetBack.lon - (-157.970)) < 1e-9
        // 縦画面390×354: 序盤はエワ・ヒッカム・フォード島が画面内、ホイーラーは画面外
        && ['ewa', 'hickam', 'ford_island_nas'].every((id) => inScreen(at(id, midgetView), 390, 354))
        && !inScreen(at('wheeler', midgetView), 390, 354)
        // 航空は全飛行場が画面内
        && ['ewa', 'hickam', 'ford_island_nas', 'wheeler'].every((id) => inScreen(at(id, airView), 390, 354))
        && ph.initialView(390, 354, 'unknown').scale === 1;
    })());
  // UI改善項目11: 中心固定ズームとパン制限（横スマホ相当の2サイズ）
  check('真珠湾UI11: ズームで表示中心が逃げずパンで地図が画面外へ飛ばない', (() => {
    for (const [w, h] of [[484, 350], [374, 335]]) {
      let v = ph.resolveView(ph.initialView(w, h, 'air'), w, h);
      delete v.initialPhase; delete v.centerLat; delete v.centerLon;
      const c0 = ph.pixelToGeo(w / 2, h / 2, w, h, v);
      v = ph.zoomView(ph.zoomView(v, w, h, 1.35), w, h, 1.35);
      const c1 = ph.pixelToGeo(w / 2, h / 2, w, h, v);
      if (Math.abs(c1.lat - c0.lat) > 1e-9 || Math.abs(c1.lon - c0.lon) > 1e-9) return false;
      // 限界で止まる
      let vmax = v;
      for (let i = 0; i < 30; i++) vmax = ph.zoomView(vmax, w, h, 1.35);
      let vmin = v;
      for (let i = 0; i < 30; i++) vmin = ph.zoomView(vmin, w, h, 1 / 1.35);
      if (vmax.scale !== 16 || vmin.scale !== 0.5) return false;
      // 極端なパンでも地図範囲が画面と64px以上重なる
      for (const [ox, oy] of [[99999, 99999], [-99999, -99999], [99999, -99999]]) {
        const pv = ph.clampView({ scale: 1.45, offsetX: ox, offsetY: oy }, w, h);
        const nw = ph.geoToPixel(ph.BOUNDS.maxLat, ph.BOUNDS.minLon, w, h, pv);
        const se = ph.geoToPixel(ph.BOUNDS.minLat, ph.BOUNDS.maxLon, w, h, pv);
        if (!(se.x >= 64 && nw.x <= w - 64 && se.y >= 64 && nw.y <= h - 64)) return false;
      }
      // 初期表示はclampで壊れない
      const iv = ph.initialView(w, h, 'midget');
      if (ph.clampView(iv, w, h).initialPhase !== 'midget') return false;
    }
    return true;
  })());
  // ピンチ／ホイール（2026-12-31）: アンカー点の地理座標を保って拡縮し、
  // 倍率限界0.50／16.00とパン制限は中心固定ズームと同じ
  check('真珠湾ピンチ・ホイール: アンカー固定ズームと倍率限界', (() => {
    for (const [w, h] of [[484, 350], [800, 500]]) {
      let v = ph.resolveView(ph.initialView(w, h, 'air'), w, h);
      delete v.initialPhase; delete v.centerLat; delete v.centerLon;
      const ax = w * 0.3; const ay = h * 0.65;
      const g0 = ph.pixelToGeo(ax, ay, w, h, v);
      v = ph.zoomViewAt(v, w, h, 2, ax, ay);
      const g1 = ph.pixelToGeo(ax, ay, w, h, v);
      if (Math.abs(g1.lat - g0.lat) > 1e-9 || Math.abs(g1.lon - g0.lon) > 1e-9) return false;
      // 中心アンカーは従来の中心固定ズームと一致する
      const vc = ph.zoomView(v, w, h, 1.35);
      const va = ph.zoomViewAt(v, w, h, 1.35, w / 2, h / 2);
      if (vc.scale !== va.scale || Math.abs(vc.offsetX - va.offsetX) > 1e-9
        || Math.abs(vc.offsetY - va.offsetY) > 1e-9) return false;
      // 限界で止まり、極端なアンカーでもパン制限が効く
      let vmax = v;
      for (let i = 0; i < 30; i++) vmax = ph.zoomViewAt(vmax, w, h, 2, 0, 0);
      let vmin = v;
      for (let i = 0; i < 30; i++) vmin = ph.zoomViewAt(vmin, w, h, 0.5, w, h);
      if (vmax.scale !== 16 || vmin.scale !== 0.5) return false;
      const nw = ph.geoToPixel(ph.BOUNDS.maxLat, ph.BOUNDS.minLon, w, h, vmin);
      const se = ph.geoToPixel(ph.BOUNDS.minLat, ph.BOUNDS.maxLon, w, h, vmin);
      if (!(se.x >= 64 && nw.x <= w - 64 && se.y >= 64 && nw.y <= h - 64)) return false;
      // 改竄値（NaN倍率・アンカー）でも落ちない
      const bad = ph.zoomViewAt(v, w, h, NaN, NaN, undefined);
      if (!Number.isFinite(bad.scale) || !Number.isFinite(bad.offsetX)) return false;
      // 異常factor（0・負）は無操作、積の溢れは上限へ寄る（監査2026-12-31）
      for (const f of [0, -1, -100, Infinity, -Infinity]) {
        if (ph.zoomViewAt(v, w, h, f, ax, ay).scale !== v.scale) return false;
      }
      if (ph.zoomViewAt(v, w, h, 1e308, ax, ay).scale !== 16) return false;
      const badY = ph.zoomViewAt(v, w, h, 2, -1e6, 1e6);
      if (!Number.isFinite(badY.offsetX) || !Number.isFinite(badY.offsetY)) return false;
    }
    return true;
  })());
  // UI11監査（2026-12-31）: 右下ボタン列（倍率＋＋/−＋戦艦列へ拡大＋
  // 初期表示＋全体、幅約305px）の下へラベルを描かない予約幅を持つ。
  // 横スマホ2サイズの初期表示・全体表示でボタン列矩形と重なるラベル0件
  check('真珠湾UI11監査: 初期・全体表示でラベルが右下ボタン列と重ならない', (() => {
    for (const [w, h] of [[484, 350], [374, 335]]) {
      const row = { x: w - 8 - 305, y: h - 8 - 30, w: 305, h: 30 };
      for (const view of [ph.initialView(w, h, 'midget'),
        ph.initialView(w, h, 'air'), ph.createView()]) {
        const hit = ph.layoutLabels(w, h, view, {}).filter((l) =>
          l.rect.x < row.x + row.w && l.rect.x + l.rect.w > row.x
          && l.rect.y < row.y + row.h && l.rect.y + l.rect.h > row.y);
        if (hit.length) return false;
      }
    }
    return true;
  })());
  // マップ品質ステップ1c（2026-12-30）: 参考地図をもとに海岸線・島形を精密化
  check('真珠湾海岸線精密化1c: 海岸線167点・フォード島21点・小島4つで飛行場は陸側・係留艦96隻はスワンのみ陸側',
    ph.COASTLINE.length === 167 && ph.FORD_ISLAND.coords.length === 21
    && ph.ISLANDS.length === 4 && ph.ISLAND_POLYGONS.length === 4
    && ph.REEF_LINES.length === 2
    && ph.LAND_POLYGON.length > 1300 && ph.FORD_POLYGON.length > 160
    && ph.AIRFIELDS.every((a) => ph.isLand(a.lat, a.lon))
    && ph.MOORINGS.length === 96
    && ph.MOORINGS.every((m) => (m.id === 'swan' ? ph.isLand(m.lat, m.lon) : !ph.isLand(m.lat, m.lon)))
    // 小島の中心は陸側（モクヌイ島ほか・キーイ礁湖）
    && ph.ISLANDS.every((isle) => {
      const lat = isle.coords.reduce((sum, c) => sum + c[0], 0) / isle.coords.length;
      const lon = isle.coords.reduce((sum, c) => sum + c[1], 0) / isle.coords.length;
      return ph.isLand(lat, lon);
    })
    && ph.isLand(NaN, -157.96) === false);
  // 在泊艦艇精査（2026-12-31）: ネオショーはF-4（カリフォルニアと
  // メリーランドの間）、デトロイトは単独・魚雷可、未接続は10隻
  check('真珠湾在泊艦艇精査: ネオショーF-4/デトロイト単独魚雷可/カタログ未接続27隻（C案追加17隻含む）', (() => {
    const byId = Object.fromEntries(ph.MOORINGS.map((m) => [m.id, m]));
    return byId.neosho.lat > byId.california.lat && byId.neosho.lat < byId.maryland.lat
      && !ph.isLand(byId.neosho.lat, byId.neosho.lon)
      && byId.detroit.berth === 'single' && byId.detroit.torpedoReachable === true
      && byId.phoenix.berth === 'single' && byId.st_louis.berth === 'alongside'
      && ph.MOORINGS.filter((m) => !m.catalogKey).length === 27;
  })());
  check('真珠湾海岸線精密化: 甲標的侵入経路とネバダ出港航路が水域内を通る',
    [[21.270, -157.980], [21.322, -157.976], [21.345, -157.963],
      [21.353, -157.955], [21.362, -157.968],
      [21.359, -157.956], [21.348, -157.963], [21.330, -157.972],
      [21.315, -157.976]].every(([lat, lon]) => !ph.isLand(lat, lon)));
  // ステップ1c監査回帰（2026-12-30）: 施設・都市は陸側、滑走路両端は陸側、
  // 礁縁線は水上、小島は本土と重ならず、甲標的の全到達可能目標で
  // 進入・離脱・魚雷線が陸上を通らない
  check('真珠湾1c監査: 施設・都市陸側/滑走路両端陸側/礁縁線水上/小島分離/甲標的航路水域内', (() => {
    const segWater = (a, b) => {
      for (let i = 0; i <= 200; i++) {
        const lat = a[0] + ((b[0] - a[0]) * i) / 200;
        const lon = a[1] + ((b[1] - a[1]) * i) / 200;
        if (ph.isLand(lat, lon)) return false;
      }
      return true;
    };
    const routeWater = (pts) => pts.slice(1).every((pt, i) => segWater(pts[i], pt));
    const entrance = [21.322, -157.976]; const main = [21.345, -157.963];
    const east = [21.353, -157.955]; const southwest = [21.352, -157.967];
    const west = [21.364, -157.970];
    const fire = {
      utah: [21.370, -157.9705], raleigh: [21.3735, -157.9655], helena: [21.351, -157.9525]  // 1d補正で工廠側係留と一緒に西へ
    };
    const reachable = ph.MOORINGS.filter((m) => ['california', 'oklahoma', 'west_virginia', 'vestal', 'nevada', 'utah', 'helena', 'raleigh'].includes(m.id));
    const midgetOk = reachable.length === 8 && reachable.every((m) => {
      const f = fire[m.id] || [m.lat - 0.006, m.lon + 0.002];
      const westSide = m.id === 'utah' || m.id === 'raleigh';
      const entry = westSide ? [entrance, main, southwest, west, f] : [entrance, main, east, f];
      const escape = westSide ? [f, west, southwest, main, entrance]
        : m.id === 'helena' ? [f, main, entrance] : [f, east, main, entrance];
      return !ph.isLand(f[0], f[1]) && routeWater(entry) && routeWater(escape)
        && segWater(f, [m.lat, m.lon]);
    });
    const nevadaRoute = [[21.3672, -157.9485], [21.358, -157.9535], [21.352, -157.958],
      [21.348, -157.963], [21.330, -157.972], [21.315, -157.976], [21.300, -157.977]];
    const runwayOk = ph.AIRFIELDS.every((a) => {
      const rad = (a.runwayHeadingDeg * Math.PI) / 180; const half = a.runwayNm / 2;
      return [1, -1].every((sign) => ph.isLand(
        a.lat + (sign * Math.cos(rad) * half) / 60,
        a.lon + (sign * Math.sin(rad) * half) / (60 * 0.932)));
    });
    // 小島・フォード島の各点が海岸線から0.03海里以上離れている（本土と重ならない）
    const separated = [...ph.ISLAND_POLYGONS, ph.FORD_POLYGON].every((poly) => poly.every(
      ([lat, lon]) => ph.COAST_POLYLINE.every(
        ([clat, clon]) => ph.distanceNm(lat, lon, clat, clon) > 0.03)));
    const ids = ph.allAnchors().map((a) => a.id);
    return ph.FACILITIES.every((f) => ph.isLand(f.lat, f.lon))
      && ph.FEATURES.filter((f) => f.kind === 'city').every((f) => ph.isLand(f.lat, f.lon))
      && runwayOk && separated && midgetOk && routeWater(nevadaRoute)
      && ph.REEF_POLYLINES.length === 2
      && ph.REEF_POLYLINES.every((line) => line.every(([lat, lon]) => !ph.isLand(lat, lon)))
      && new Set(ids).size === ids.length
      && ph.ISLANDS.map((i) => i.id).join(',') === 'mokunui,mokuiki,mokuoeo,mokauea';
  })());
  // 海岸線東ずれステップ1d回帰（2026-12-31）: 入り江・半島を西へ戻し、
  // 主水道・南岸・フォード島・戦艦列は不変。係留・施設・入り江名・小島も
  // 同じ補正で移し、陸／水判定・航路・魚雷可否・ラベル・初期表示を固定する
  check('真珠湾海岸線1d: 入り江西へ補正/主水道・戦艦列不変/航路水域内/ラベル重なり0', (() => {
    const byId = Object.fromEntries(ph.MOORINGS.map((m) => [m.id, m]));
    const feat = Object.fromEntries(ph.FEATURES.map((f) => [f.id, f]));
    const coastOk = ph.COASTLINE[49][1] < -157.995 // 西入り江の奥
      && ph.COASTLINE[72][1] < -157.966 // 中入り江の奥
      && ph.COASTLINE[84][0] > 21.378 && ph.COASTLINE[84][1] < -157.959 // パールシティ半島先端は西＋北
      && ph.COASTLINE[107][1] > -157.933 // 南東入り江東端（監査で引き直し）
      && ph.COASTLINE[110][1] < -157.934 // 東端から南岸へ戻る
      && ph.COASTLINE[26][0] === 21.32 && ph.COASTLINE[26][1] === -157.9785 // 主水道西岸は不変
      && ph.COASTLINE[133][0] === 21.317 && ph.COASTLINE[133][1] === -157.96 // 南岸は不変
      && ph.FORD_ISLAND.coords[0][0] === 21.3742 && ph.FORD_ISLAND.coords[0][1] === -157.9592;
    const anchorOk = byId.dewey.lon < -157.949 && byId.gamble.lon < -157.97
      && byId.pennsylvania.lon < -157.949 && byId.helena.lon < -157.95
      && byId.nevada.lon === -157.9485 && byId.utah.lon === -157.966
      && byId.california.lon === -157.9545
      && feat.west_loch.lon < -157.995 && feat.middle_loch.lon < -157.97
      && feat.east_loch.lon < -157.942 && feat.southeast_loch.lon < -157.933
      && ph.MOORINGS.every((m) => (m.id === 'swan' ? ph.isLand(m.lat, m.lon) : !ph.isLand(m.lat, m.lon)))
      && ph.FACILITIES.every((f) => ph.isLand(f.lat, f.lon))
      && ph.AIRFIELDS.every((a) => ph.isLand(a.lat, a.lon))
      && ph.FEATURES.filter((f) => f.kind === 'city').every((f) => ph.isLand(f.lat, f.lon))
      && ph.FEATURES.filter((f) => f.kind === 'loch').every((f) => !ph.isLand(f.lat, f.lon))
      // モクヌイ島・モクイキ島はフォード島東岸より東に残る（島影が島へ重ならない）
      && ph.ISLANDS.slice(0, 2).every((isle) => isle.coords.every(([, lon]) => lon > -157.9532));
    const segWater = (a, b) => {
      for (let i = 0; i <= 200; i++) {
        if (ph.isLand(a[0] + ((b[0] - a[0]) * i) / 200,
          a[1] + ((b[1] - a[1]) * i) / 200)) return false;
      }
      return true;
    };
    const routeWater = (pts) => pts.slice(1).every((pt, i) => segWater(pts[i], pt));
    const fire = { utah: [21.370, -157.9705], raleigh: [21.3735, -157.9655],
      helena: [21.351, -157.9525] };
    const midgetOk = ['california', 'oklahoma', 'west_virginia', 'vestal',
      'nevada', 'utah', 'helena', 'raleigh'].every((id) => {
      const m = byId[id];
      const f = fire[id] || [m.lat - 0.006, m.lon + 0.002];
      const westSide = id === 'utah' || id === 'raleigh';
      const entry = westSide
        ? [[21.322, -157.976], [21.345, -157.963], [21.352, -157.967], [21.364, -157.970], f]
        : [[21.322, -157.976], [21.345, -157.963], [21.353, -157.955], f];
      const escape = westSide
        ? [f, [21.364, -157.970], [21.352, -157.967], [21.345, -157.963], [21.322, -157.976]]
        : id === 'helena' ? [f, [21.345, -157.963], [21.322, -157.976]]
          : [f, [21.353, -157.955], [21.345, -157.963], [21.322, -157.976]];
      return !ph.isLand(f[0], f[1]) && routeWater(entry) && routeWater(escape)
        && segWater(f, [m.lat, m.lon]);
    });
    const nevadaOk = routeWater([[21.3672, -157.9485], [21.358, -157.9535],
      [21.352, -157.958], [21.348, -157.963], [21.330, -157.972],
      [21.315, -157.976], [21.300, -157.977]]);
    // 魚雷可否の内外関係は1dでも不変（二重係留の外側が東、届く艦は13隻（デトロイト追加、精査2026-12-31））
    const torpOk = byId.oklahoma.lon > byId.maryland.lon
      && byId.west_virginia.lon > byId.tennessee.lon
      && ph.MOORINGS.filter((m) => m.torpedoReachable).map((m) => m.id).join(',')
        === 'california,oklahoma,west_virginia,vestal,nevada,utah,helena,raleigh,detroit,oglala,curtiss,tangier,neosho';
    // ヒッカム三角形副滑走路（北西側2辺）は全区間が陸側
    const hickam = ph.AIRFIELDS.find((a) => a.id === 'hickam');
    const cosLat = Math.cos(21.41 * Math.PI / 180);
    const local = (lat, lon, hdg, x, y) => {
      const r = (hdg * Math.PI) / 180;
      return [lat + (x * Math.cos(r) - y * Math.sin(r)) / 60,
        lon + (x * Math.sin(r) + y * Math.cos(r)) / (60 * cosLat)];
    };
    const hickamOk = ph.AIRFIELD_LAYOUTS.hickam.extraRunways.length === 2
      && ph.AIRFIELD_LAYOUTS.hickam.extraRunways.every((extra) => {
        const c = local(hickam.lat, hickam.lon, hickam.runwayHeadingDeg, extra.cx, extra.cy);
        const a = local(c[0], c[1], extra.headingDeg, -extra.lengthNm / 2, 0);
        const b = local(c[0], c[1], extra.headingDeg, extra.lengthNm / 2, 0);
        for (let i = 0; i <= 50; i++) {
          if (!ph.isLand(a[0] + ((b[0] - a[0]) * i) / 50,
            a[1] + ((b[1] - a[1]) * i) / 50)) return false;
        }
        return true;
      });
    // 横画面5サイズ・両フェーズ初期表示: ラベル重なり0、入り江名2件以上、
    // 飛行場（序盤のホイーラー除く）・入り江名・施設・全係留艦が画面内
    let labelsOk = true;
    for (const [w, h] of [[844, 390], [800, 360], [740, 360], [667, 375], [568, 320]]) {
      for (const phase of ['air', 'midget']) {
        const view = ph.initialView(w, h, phase);
        const labels = ph.layoutLabels(w, h, view);
        for (let i = 0; i < labels.length; i++) {
          for (let j = i + 1; j < labels.length; j++) {
            const a = labels[i].rect; const b = labels[j].rect;
            if (a.x < b.x + b.w && b.x < a.x + a.w
              && a.y < b.y + b.h && b.y < a.y + a.h) labelsOk = false;
          }
        }
        if (labels.filter((l) => l.id.includes('loch')).length < 2) labelsOk = false;
        const anchors = [...ph.AIRFIELDS.filter((a) => phase === 'air' || a.id !== 'wheeler'),
          ...ph.FEATURES.filter((f) => f.kind === 'loch'), ...ph.FACILITIES, ...ph.MOORINGS];
        if (!anchors.every((a) => {
          const p = ph.geoToPixel(a.lat, a.lon, w, h, view);
          return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
        })) labelsOk = false;
      }
    }
    // 監査2026-12-31: 海岸線自己交差0、小島とフォード島の間隔、
    // 潜水艦基地桟橋の先端水側、道路・鉄道の全区間陸側、
    // ヒッカム副滑走路と駐機場の重なり0、ネオショー離岸先の間隔
    const segInt = (a, b, c, d) => {
      const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1])
        - (q[1] - p[1]) * (r[0] - p[0]));
      return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
    };
    const selfInt = (pts) => {
      let n = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        for (let j = i + 2; j < pts.length - 1; j++) {
          if (segInt(pts[i], pts[i + 1], pts[j], pts[j + 1])) n++;
        }
      }
      return n;
    };
    const isleOk = ph.ISLANDS.slice(0, 2).every((isle) => isle.coords.every(
      ([la, lo]) => ph.FORD_ISLAND.coords.every(
        ([fa, fo]) => ph.distanceNm(la, lo, fa, fo) > 0.1)));
    const sub = ph.FACILITIES.find((f) => f.id === 'submarine_base_facility');
    const pierOk = [[-0.04, -0.05], [0, -0.05], [0.04, -0.05]].every(([dx, dy]) => {
      const root = local(sub.lat, sub.lon, 90, dx, dy + 0.1);
      const tip = local(sub.lat, sub.lon, 90, dx, dy - 0.1);
      return ph.isLand(root[0], root[1]) && !ph.isLand(tip[0], tip[1]);
    });
    const lineLand = (line) => line.slice(1).every((b, i) => {
      for (let k = 0; k <= 100; k++) {
        if (!ph.isLand(line[i][0] + ((b[0] - line[i][0]) * k) / 100,
          line[i][1] + ((b[1] - line[i][1]) * k) / 100)) return false;
      }
      return true;
    });
    const roadRailOk = [...ph.ROAD_LINES, ...ph.RAIL_LINES].every(lineLand);
    const apronOk = ph.AIRFIELD_LAYOUTS.hickam.extraRunways.every((extra) => {
      for (let i = 0; i <= 100; i++) {
        const t = -extra.lengthNm / 2 + (extra.lengthNm * i) / 100;
        const d = ((extra.headingDeg - hickam.runwayHeadingDeg) * Math.PI) / 180;
        const x = extra.cx + t * Math.cos(d); const y = extra.cy + t * Math.sin(d);
        if (Math.abs(x) <= 0.39 && y >= -0.215 && y <= -0.055) return false;
      }
      return true;
    });
    const neoshoDepOk = ph.MOORINGS.every(
      (m) => ph.distanceNm(21.366, -157.9425, m.lat, m.lon) > 0.05)
      && !ph.isLand(21.366, -157.9425);
    const auditOk = selfInt(ph.COASTLINE) === 0 && selfInt(ph.COAST_POLYLINE) === 0
      && isleOk && pierOk && roadRailOk && apronOk && neoshoDepOk;
    return coastOk && anchorOk && midgetOk && nevadaOk && torpOk && hickamOk
      && labelsOk && auditOk;
  })());
  const phTexts = [];
  const phCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', textBaseline: 'middle',
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    fillRect() {}, strokeRect() {}, translate() {}, rotate() {}, rect() {}, arc() {}, ellipse() {},
    setLineDash() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    strokeText() {}, fillText: (t) => phTexts.push(String(t)) };
  // ステップ3で画面外ラベルを描かなくなったため、航空初期表示＋戦艦列拡大で確認
  ph.drawMap(phCtx, 900, 700, { view: ph.initialView(900, 700, 'air') });
  ph.drawMap(phCtx, 900, 700, { view: { scale: 3.2, offsetX: 0, offsetY: 0 }, selectedId: 'arizona' });
  check('真珠湾マップ: 描画で飛行場・戦艦列・縮尺ラベルが出る',
    ['エワ海兵隊航空基地', 'ヒッカム陸軍飛行場', 'ホイーラー陸軍飛行場', 'バトルシップ・ロウ（戦艦7隻）', '▶アリゾナ', '2海里']
      .every((t) => phTexts.includes(t)), phTexts.join(','));
  // UI改善項目16・17: 選択ラベルの▶印、凡例の魚雷印・進入矢印、艦種表示名
  check('真珠湾UI16・17: 選択ラベルに▶印が付き凡例に魚雷・進入の説明が出る', (() => {
    const labels = ph.layoutLabels(844, 390, ph.initialView(844, 390, 'air'),
      { selectedId: 'arizona' });
    const sel = labels.find((l) => l.id === 'arizona');
    const others = labels.filter((l) => l.id !== 'arizona');
    const legendTexts = [];
    const legendCtx = { ...phCtx, fillText: (t) => legendTexts.push(String(t)) };
    ph.drawMap(legendCtx, 844, 390, { view: ph.initialView(844, 390, 'air') });
    const legendOk = legendTexts.includes('△魚雷が届く艦')
      && legendTexts.includes('赤矢印=進入方向')
      && legendTexts.includes('飛行場・施設')
      && !legendTexts.includes('施設目標');
    const pyro = ph.MOORINGS.find((m) => m.id === 'pyro');
    const castor = ph.MOORINGS.find((m) => m.id === 'castor');
    return sel && sel.selected === true && sel.text.startsWith('▶')
      && others.every((l) => !l.selected && !l.text.startsWith('▶'))
      && legendOk
      && pyro.kindLabel === '弾薬艦' && castor.kindLabel === '補給艦'
      && ph.AIRFIELDS.find((a) => a.id === 'hickam').name === 'ヒッカム陸軍飛行場'
      && ph.AIRFIELDS.find((a) => a.id === 'wheeler').name === 'ホイーラー陸軍飛行場'
      && ph.OFF_MAP_AIRFIELDS.find((a) => a.id === 'bellows').name
        === 'ベローズ陸軍補助飛行場（マップ外）';
  })());
  // UI改善項目16・17監査: 改竄ログ・旧名ログ・戦闘不能艦の△印
  check('真珠湾UI16・17監査: 改竄ログが落ち旧名ログが新名で残り戦闘不能は粗表示で分かる', (() => {
    const phsAudit = globalThis.SolomonPearlHarborScenario;
    const st = phsAudit.createState({ seed: 19411207, startPhase: 'air' });
    st.turn = 8; st.clock = phsAudit.clockForTurn(8);
    st.log = [
      { turn: 3, clock: 'EVIL_CLOCK', unitId: 'EVIL_UNIT', targetId: 'EVIL_TARGET',
        message: 'EVIL_MESSAGE 損傷99.9', hits: 99 },
      { type: 'unknown_type', clock: '07:55', message: 'EVIL_UNKNOWN' },
      { type: 'midget_entered', clock: '07:00', midgetId: 'jp_midget_1',
        message: '甲標的1が真珠湾内へ侵入した EVIL' },
      { type: 'strafe_ended', turn: 6, clock: '08:10',
        unitId: st.units.find((u) => u.role === 'fighter').id, targetId: 'wheeler',
        strafePasses: 2,
        message: `第1波 ${st.units.find((u) => u.role === 'fighter').carrier} 制空隊は、ホイーラー飛行場の駐機が尽きたため機銃掃射2回で打ち切って帰還した` }
    ];
    st.midgets[0].name = 'EVIL_MIDGET'; st.midgets[0].mother = 'EVIL_MOTHER';
    st.units[0].flights = ['EVIL_FLIGHT'];
    const ok = phsAudit.validateState(st);
    const texts = st.log.map((e) => e.message || '').join('|');
    const coarse = ph.coarseShipState({ status: 'capsized', damage: 100,
      maxHp: 100, fire: 0, flooding: 80, torpedoHits: 5, berth: 'outer' });
    return ok && !texts.includes('EVIL')
      && texts.includes('ホイーラー陸軍飛行場の駐機が尽きた')
      && st.midgets[0].name === '甲標的1' && st.midgets[0].mother === '伊16'
      && st.units[0].flights.every((f) => Number.isFinite(f) && f <= 3)
      && coarse.combatDisabled === 1;
  })());
  // マップ品質ステップ2（2026-12-30）: 飛行場・施設描画の精密化と粗い状態反映
  check('真珠湾ステップ2: 機影は模式数で状態は粗い段階へ丸められ真値が渡らない', (() => {
    const layouts = ph.AIRFIELD_LAYOUTS;
    const schematic = layouts.wheeler.rows * layouts.wheeler.cols === 36
      && layouts.hickam.rows * layouts.hickam.cols === 24
      && layouts.ford_island_nas.rows * layouts.ford_island_nas.cols === 21
      && layouts.ewa.rows * layouts.ewa.cols === 12;
    // 撃破10機（139機中）でも焼けた割合は1/8刻み、弾痕・炎上は0〜3個
    const coarse = ph.coarseAirfieldState(
      { initialParked: 139, parked: 129, destroyed: 10, damagedAircraft: 0, runwayDamage: 40 });
    const intact = ph.coarseAirfieldState(
      { initialParked: 139, parked: 139, destroyed: 0, damagedAircraft: 0, runwayDamage: 0 });
    const wrecked = ph.coarseAirfieldState(
      { initialParked: 49, parked: 0, destroyed: 49, damagedAircraft: 0, runwayDamage: 100 });
    const fac = ph.coarseFacilityState({ damage: 30, maxHp: 100 });
    const facIntact = ph.coarseFacilityState({ damage: 0, maxHp: 100 });
    return schematic
      && coarse.burnedRatio === 0.125 && coarse.craters === 2
      && ph.coarseAirfieldState({ initialParked: 139, destroyed: 1 }).burnedRatio === 0.125
      && ph.coarseAirfieldState({ initialParked: 100, damagedAircraft: 30 }).damagedRatio === 0.25
      && ph.coarseAirfieldState({ initialParked: 100, scrambled: 30 }).airborneRatio === 0.25
      && intact.burnedRatio === 0 && intact.craters === 0
      && wrecked.burnedRatio === 1 && wrecked.craters === 3
      && fac.burning === 2 && facIntact.burning === 0
      && ph.coarseAirfieldState({ initialParked: '139', destroyed: '10' }).burnedRatio === 0.125
      && ph.coarseAirfieldState({ initialParked: 139, destroyed: Infinity }).burnedRatio === 1
      && ph.coarseAirfieldState(null).burnedRatio === 0
      && ph.coarseFacilityState(null).burning === 0;
  })());
  check('真珠湾ステップ2: LOD各段階と状態反映ありで描画が例外なく回る', (() => {
    const counts = { arc: 0, ellipse: 0, rect: 0 };
    const ctx2 = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left',
      textBaseline: 'middle', save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, stroke() {}, fill() {}, fillRect() {}, strokeRect() {},
      translate() {}, rotate() {}, setLineDash() {},
      rect() { counts.rect++; }, arc() { counts.arc++; }, ellipse() { counts.ellipse++; },
      createLinearGradient: () => ({ addColorStop() {} }), strokeText() {}, fillText() {} };
    const states = {
      airfieldStates: { wheeler: { burnedRatio: 0.5, craters: 3 },
        ford_island_nas: { burnedRatio: 0.25, craters: 1 } },
      facilityStates: { oil_storage: { burning: 3 } }
    };
    // 簡略（初期表示相当）・中・細部（戦艦列へ拡大相当）と状態なし
    for (const scale of [1.45, 3.2, 9]) {
      ph.drawMap(ctx2, 390, 354, { view: { scale, offsetX: 0, offsetY: 0 }, ...states });
    }
    ph.drawMap(ctx2, 390, 354, { view: ph.initialView(390, 354, 'air') });
    ph.drawMap(ctx2, 390, 354, { view: ph.initialView(390, 354, 'midget'),
      selectedId: 'oil_storage', ...states });
    // タンク円・弾痕／煙の楕円・駐機場等の矩形が実際に描かれている
    return counts.arc > 20 && counts.ellipse > 5 && counts.rect > 20;
  })());
  // ステップ2監査回帰（2026-12-30）: 幾何の四隅・LOD細部・全施設炎上・当たり判定
  check('真珠湾ステップ2監査: 斜路は水面へ届き建物・防油堤の四隅が陸側、副滑走路と実寸滑走路', (() => {
    const COS = Math.cos(21.41 * Math.PI / 180);
    const local = (lat, lon, hdg, x, y) => {
      const r = (hdg * Math.PI) / 180;
      const e = x * Math.sin(r) + y * Math.cos(r);
      const n = x * Math.cos(r) - y * Math.sin(r);
      return [lat + n / 60, lon + e / (60 * COS)];
    };
    const rectLand = (lat, lon, hdg, cx, cy, w, h) => [[cx - w / 2, cy - h / 2],
      [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]]
      .every(([x, y]) => { const [la, lo] = local(lat, lon, hdg, x, y); return ph.isLand(la, lo); });
    const ford = ph.AIRFIELDS.find((a) => a.id === 'ford_island_nas');
    const rampsReachWater = [0.02, 0.08, 0.14].every((cy) => {
      const [la, lo] = local(ford.lat, ford.lon, 40, -0.68, cy + 0.02);
      return !ph.isLand(la, lo);
    });
    const sub = ph.FACILITIES.find((f) => f.id === 'submarine_base_facility');
    const subBuildingsLand = [[-0.04, 0.05], [0.02, 0.06], [0.07, 0.04]].every(([dx, dy]) => {
      const [la, lo] = local(sub.lat, sub.lon, 90, dx, dy);
      return rectLand(la, lo, 90, 0, 0, 0.11, 0.04);
    });
    const oil = ph.FACILITIES.find((f) => f.id === 'oil_storage');
    const bermLand = rectLand(oil.lat, oil.lon, 80, 0.03, 0.03, 0.25, 0.17);
    const runwaysLand = ph.AIRFIELDS.every((af) => [-af.runwayNm / 2, af.runwayNm / 2]
      .every((d) => { const [la, lo] = local(af.lat, af.lon, af.runwayHeadingDeg, d, 0);
        return ph.isLand(la, lo); }));
    const hickam = ph.AIRFIELDS.find((a) => a.id === 'hickam');
    return rampsReachWater && subBuildingsLand && bermLand && runwaysLand
      && hickam.runwayNm === 1.16 && ford.runwayNm === 0.89
      && ph.AIRFIELD_LAYOUTS.wheeler.extraRunways.length === 2
      && ph.AIRFIELD_LAYOUTS.ewa.extraRunways.length === 1;
  })());
  check('真珠湾ステップ2監査: LOD細部が増え全施設の炎上が描かれ駐機場をクリックできる', (() => {
    const drawCounts = (scale, states) => {
      const counts = { arc: 0, ellipse: 0, rect: 0, fillRect: 0 };
      const ctx3 = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left',
        textBaseline: 'middle', save() {}, restore() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, stroke() {}, fill() {}, strokeRect() {},
        fillRect() { counts.fillRect++; }, translate() {}, rotate() {}, setLineDash() {},
        rect() { counts.rect++; }, arc() { counts.arc++; }, ellipse() { counts.ellipse++; },
        createLinearGradient: () => ({ addColorStop() {} }), strokeText() {}, fillText() {} };
      ph.drawMap(ctx3, 390, 354, { view: { scale, offsetX: 0, offsetY: 0 }, ...states });
      return counts;
    };
    const mid = drawCounts(3.2, {});
    const fine = drawCounts(9, {});
    const yardBurning = drawCounts(3.2, { facilityStates: { drydock_yard: { burning: 3 } } });
    const subBurning = drawCounts(3.2,
      { facilityStates: { submarine_base_facility: { burning: 3 } } });
    // 駐機場中心のクリック（拡大時）で飛行場が拾える
    const wheeler = ph.AIRFIELDS.find((a) => a.id === 'wheeler');
    const COS = Math.cos(21.41 * Math.PI / 180);
    const rad = (68 * Math.PI) / 180;
    const east = -0.135 * Math.cos(rad); const north = 0.135 * Math.sin(rad);
    const apronLat = wheeler.lat + north / 60;
    const apronLon = wheeler.lon + east / (60 * COS);
    const view0 = { scale: 9, offsetX: 0, offsetY: 0 };
    const p0 = ph.geoToPixel(apronLat, apronLon, 900, 700, view0);
    const view = { scale: 9, offsetX: 450 - p0.x, offsetY: 350 - p0.y };
    const p = ph.geoToPixel(apronLat, apronLon, 900, 700, view);
    return fine.arc + fine.fillRect > mid.arc + mid.fillRect
      // 黒煙v2は楕円でなく円の塊で描くため、円＋楕円の合計で見る
      && yardBurning.arc + yardBurning.ellipse > mid.arc + mid.ellipse
      && subBurning.arc + subBurning.ellipse > mid.arc + mid.ellipse
      && ph.featureAtPixel(p.x, p.y, 900, 700, view, 20)?.id === 'wheeler';
  })());
  // マップ品質ステップ3（2026-12-30）: ラベル・アイコンの重なり解消
  check('真珠湾ステップ3: 初期表示のラベル重なりが序盤・航空とも1件以下で画面内に収まる', (() => {
    const overlapCount = (labels) => {
      let n = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i].rect; const b = labels[j].rect;
          if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) n++;
        }
      }
      return n;
    };
    const midget = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'midget'));
    const air = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    const rowView = { scale: 9, offsetX: 0, offsetY: 0 };
    const rp = ph.geoToPixel(21.362, -157.951, 390, 354, rowView);
    rowView.offsetX = 195 - rp.x; rowView.offsetY = 177 - rp.y;
    const row = ph.layoutLabels(390, 354, rowView);
    const inScreen = (labels) => labels.every((l) => l.rect.x >= 0 && l.rect.y >= 0
      && l.rect.x + l.rect.w <= 390 && l.rect.y + l.rect.h <= 354);
    // 決定的配置（同じ入力で同じ結果）
    const again = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    const deterministic = JSON.stringify(air.map((l) => [l.text, l.rect]))
      === JSON.stringify(again.map((l) => [l.text, l.rect]));
    return overlapCount(midget) <= 1 && overlapCount(air) <= 1
      && overlapCount(row) <= 1 && inScreen(midget) && inScreen(air) && inScreen(row)
      && deterministic;
  })());
  check('真珠湾ステップ3: 施設名は初期表示で常時・都市は全体表示のみ・フォード島は一本化・端チップ分離', (() => {
    const air = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    const midget = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'midget'));
    const overall = ph.layoutLabels(390, 354, ph.createView());
    const ids = (labels) => labels.map((l) => l.id);
    const texts = (labels) => labels.map((l) => l.text);
    return ['oil_storage', 'drydock_yard', 'submarine_base_facility']
      .every((id) => ids(air).includes(id))
      && !ids(overall).includes('oil_storage')
      && !ids(air).includes('pearl_city') && ids(overall).includes('pearl_city')
      && !texts(air).includes('フォード島') && ids(air).includes('ford_island_nas')
      && ['kaneohe', 'bellows', 'haleiwa'].every((id) => ids(air).includes(id))
      && midget.some((l) => l.id === 'wheeler' && l.kind === 'edge_chip')
      && air.some((l) => l.id === 'wheeler' && l.kind === 'airfield');
  })());
  check('真珠湾ステップ3: 艦名は戦艦70・巡洋艦と大型補助艦110・小型艦170px/nm・選択艦は常時', (() => {
    const shipsAt = (scale, opts) => ph.layoutLabels(900, 700,
      { scale, offsetX: 0, offsetY: 0 }, opts).filter((l) => l.kind === 'ship');
    const at70 = shipsAt(1.9);
    const at110 = shipsAt(3);
    const initial = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'),
      { selectedId: 'arizona' }).filter((l) => l.kind === 'ship');
    const battleships = ph.MOORINGS.filter((m) => m.kind === 'battleship').map((m) => m.id);
    return at70.length === battleships.length
      && at70.every((l) => battleships.includes(l.id))
      && at110.length >= 24
      && at110.every((l) => ph.shipLabelMinPx(ph.MOORINGS.find((m) => m.id === l.id).kind) <= 110)
      && ph.shipLabelMinPx('destroyer') === 170 && ph.shipLabelMinPx('submarine') === 170
      && initial.length === 1 && initial[0].id === 'arizona'
      // 初期表示域の例外は乾ドックのペンシルベニア単独表示のみ（UI改善項目5）
      && shipsAt(1.45).every((l) => l.id === 'pennsylvania');
  })());
  // ステップ3監査回帰（2026-12-30）: UI障害物込み・矢印方位・選択艦優先・改竄値
  check('真珠湾ステップ3監査: UIチップ障害物込みでも初期表示の重なり0・矢印は実方位・改竄障害物で例外なし', (() => {
    const chips = [{ x: 82, y: 8, w: 110, h: 22 }, { x: 198, y: 8, w: 110, h: 22 },
      { x: 120, y: 34, w: 150, h: 20 }];
    const overlapCount = (labels) => {
      let n = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i].rect; const b = labels[j].rect;
          if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) n++;
        }
      }
      return n;
    };
    const midget = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'midget'),
      { labelObstacles: chips });
    const air = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'),
      { labelObstacles: chips });
    const textOf = (labels, id) => (labels.find((l) => l.id === id) || {}).text || '';
    const selected = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'),
      { selectedId: 'st_louis', labelObstacles: chips });
    const sel = selected.find((l) => l.id === 'st_louis');
    const selOverlap = selected.filter((l) => l.id !== 'st_louis' && sel
      && l.rect.x < sel.rect.x + sel.rect.w && sel.rect.x < l.rect.x + l.rect.w
      && l.rect.y < sel.rect.y + sel.rect.h && sel.rect.y < l.rect.y + l.rect.h).length;
    const dock55 = ph.layoutLabels(900, 700, { scale: 1.47, offsetX: 0, offsetY: 0 });
    return overlapCount(midget) === 0 && overlapCount(air) === 0
      && textOf(air, 'bellows').includes('→') && textOf(air, 'kaneohe').includes('↗')
      && textOf(air, 'haleiwa').includes('↖')
      && textOf(midget, 'wheeler').includes('（画面外）')
      && sel && selOverlap === 0
      && dock55.some((l) => l.id === 'dock_1010')
      && ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'),
        { labelObstacles: 42 }).length > 0
      && ph.AIRFIELDS.find((a) => a.id === 'ewa').name === 'エワ海兵隊航空基地'
      && ph.FEATURES.find((f) => f.id === 'dock_1010').name === '1010ドック桟橋';
  })());
  // UI改善項目5（2026-12-30）: 横スマホ初期表示は戦艦集約ラベル＋
  // ペンシルベニア単独表示（入る場合のみ）で、ラベル重なり0を保つ
  check('真珠湾UI改善5: 集約ラベルが横スマホ・横PC初期表示に出て重なり0', (() => {
    const overlapCount = (labels) => {
      let n = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i].rect; const b = labels[j].rect;
          if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) n++;
        }
      }
      return n;
    };
    const chipsFor = (w) => [{ x: w / 2 - 130, y: 8, w: 120, h: 22 },
      { x: w / 2 + 10, y: 8, w: 120, h: 22 },
      { x: w / 2 - 75, y: 34, w: 150, h: 20 }];
    // 地図寸法はヘッダー40px＋右パネル開閉後の実寸（844/667/1280横画面）
    const sizes = [[484, 350], [800, 350], [374, 335], [623, 335], [920, 680], [1236, 680]];
    let rowAll = true; let overlapAllZero = true; let pennSolo = 0;
    for (const [w, h] of sizes) {
      for (const phase of ['midget', 'air']) {
        const labels = ph.layoutLabels(w, h, ph.initialView(w, h, phase),
          { labelObstacles: chipsFor(w) });
        const row = labels.find((l) => l.id === 'battleship_row');
        if (!row || row.text !== 'バトルシップ・ロウ（戦艦7隻）') rowAll = false;
        if (overlapCount(labels) !== 0) overlapAllZero = false;
        if (labels.some((l) => l.id === 'pennsylvania' && l.kind === 'ship')) pennSolo++;
      }
    }
    // 拡大時（70px/nm以上）は集約ではなく個別艦名＋通常の地名に戻る
    const zoomed = ph.layoutLabels(900, 700, { scale: 1.9, offsetX: 0, offsetY: 0 });
    const zoomedRow = zoomed.find((l) => l.id === 'battleship_row');
    return rowAll && overlapAllZero && pennSolo > 0
      && (!zoomedRow || zoomedRow.text === 'バトルシップ・ロウ')
      && zoomed.filter((l) => l.kind === 'ship').length
        === ph.MOORINGS.filter((m) => m.kind === 'battleship').length;
  })());
  // 監査回帰（2026-12-30）: エワ実位置・艦首方位・第2波進入・当たり判定の境界
  const ewa = ph.AIRFIELDS.find((a) => a.id === 'ewa');
  const wheeler = ph.AIRFIELDS.find((a) => a.id === 'wheeler');
  check('真珠湾マップ監査: エワは実位置（西側）・ホイーラー滑走路06/24・戦艦列艦首は南西・第2波北東進入あり',
    ewa.lon < -158.04 && wheeler.runwayHeadingDeg === 68
    && mooring.arizona.headingDeg === 215 && mooring.nevada.headingDeg === 215
    && ph.ENTRY_POINTS.some((e) => e.id === 'jp_northeast_approach')
    && ph.FEATURES.some((f) => f.id === 'wahiawa'));
  check('真珠湾マップ監査: 全27ターンと攻撃110分の関係がカード文面と一致する',
    ph.SCENARIO.fullTurns === 27 && ph.SCENARIO.prologueTurns === 21 && ph.SCENARIO.midgetBoats === 5 && sc.badge.includes('甲標的21＋航空27ターン')
    && sc.summary.includes('甲標的5隻の湾内侵入') && sc.summary.includes('攻撃本体は約110分') && sc.summary.includes('航空全27ターン')
    && ph.SCENARIO.waves[0].torpedoAircraft === 40
    && ph.SCENARIO.waves[0].aircraft + ph.SCENARIO.waves[1].aircraft === 350
    && mooring.vestal.torpedoReachable === true);
  // ステップ2監査で駐機場の描画範囲まで判定を広げたため、半径0でも
  // 駐機場内（中心から5px）は拾い、描画範囲の外は拾わない
  check('真珠湾マップ監査: 当たり判定は半径0で描画範囲内だけ拾い、NaN倍率でも投影が有限',
    ph.featureAtPixel(px.x, px.y, 900, 700, view, 0)?.id === 'ford_island_nas'
    && ph.featureAtPixel(px.x + 5, px.y, 900, 700, view, 0)?.id === 'ford_island_nas'
    && ph.featureAtPixel(px.x, px.y - 60, 900, 700, view, 0) === null
    && Number.isFinite(ph.geoToPixel(ford.lat, ford.lon, 900, 700, { scale: NaN }).x));
  // 次段階（2026-12-30）: 5分ターン換算・中隊行動・係留艦個別目標・即応度
  const phs = globalThis.SolomonPearlHarborScenario;
  const phState = phs.createState();
  check('真珠湾次段階: 日本軍350機（第1波183・第2波167・雷撃40）を中隊9機以下で編成し小隊3機表示を持つ',
    phState.units.reduce((sum, u) => sum + u.initialAircraft, 0) === 350
    && phState.units.filter((u) => u.wave === 1).reduce((sum, u) => sum + u.initialAircraft, 0) === 183
    && phState.units.filter((u) => u.wave === 2).reduce((sum, u) => sum + u.initialAircraft, 0) === 167
    && phState.units.filter((u) => u.loadout === 'torpedo').reduce((sum, u) => sum + u.initialAircraft, 0) === 40
    && phState.units.every((u) => u.initialAircraft <= 9
      && u.flights.reduce((sum, f) => sum + f, 0) === u.initialAircraft
      && u.flights.every((f) => f <= 3)));
  check('真珠湾次段階: 5分ターン換算（時刻・移動・修理が実時間から導かれる）',
    phs.clockForTurn(1) === '07:45' && phs.clockForTurn(27) === '09:55'
    && phs.minutesToTurns(45) === 9 && phs.movementNm(180, 5) === 15
    && phs.minutesToTurns(phs.TIME_RULES.repairMinutes.aircraftLight) > phs.FULL_TURNS
    && phs.readinessForMinutes(-1).aaFactor < phs.readinessForMinutes(3).aaFactor
    && phs.readinessForMinutes(15).aaFactor < phs.readinessForMinutes(60).aaFactor);
  const torpUnit = phState.units.find((u) => u.role === 'torpedo');
  const wave2Level = phState.units.find((u) => u.wave === 2 && u.role === 'level');
  check('真珠湾次段階: 内側艦への雷撃と第2波雷撃は不可、外側艦への雷撃は可',
    phs.issueOrder(phState, torpUnit.id, { targetId: 'maryland' }).ok === false
    && phs.issueOrder(phState, torpUnit.id, { targetId: 'pennsylvania' }).ok === false
    && phs.issueOrder(phState, torpUnit.id, { targetId: 'oklahoma' }).ok === true
    && phs.issueOrder(phState, wave2Level.id, { loadout: 'torpedo', targetId: 'oklahoma' }).ok === false);
  // 決定的RNGで全27ターンを回し、帰還・警報・密集解消・発進を確認する
  let phSeed = 123456789;
  const phRng = () => { phSeed = (phSeed * 1664525 + 1013904223) >>> 0; return phSeed / 4294967296; };
  while (!phState.finished) phs.advanceTurn(phState, phRng);
  const phSummary = phs.summary(phState);
  check('真珠湾次段階: 全27ターンで警報成立・密集解消・米戦闘機発進・日本軍帰還まで進む',
    phState.turn === 27 && phState.clock === '10:00' && phState.alertTurn != null
    && phState.airfields.every((a) => a.denseParking === false)
    && phSummary.airfields.reduce((sum, a) => sum + a.scrambled, 0) > 0
    && phSummary.japanese.returned > 250
    && phSummary.torpedo.launched > 0 && phSummary.ships.damaged.length > 0,
    JSON.stringify(phSummary));
  check('真珠湾次段階監査: seedで再現し、攻撃遅延でも警報が成立し、沈没艦は目標にできない',
    (() => {
      const run = () => { const x = phs.createState({ seed: 42 }); while (!x.finished) phs.advanceTurn(x); return JSON.stringify(phs.summary(x)); };
      const delayed = phs.createState({ seed: 7 });
      delayed.units.filter((u) => u.wave === 1).forEach((u) => phs.issueOrder(delayed, u.id, { attackTurn: 27 }));
      while (delayed.phase === 'midget') phs.advanceTurn(delayed);
      phs.advanceTurn(delayed); phs.advanceTurn(delayed);
      const sunkState = phs.createState();
      sunkState.ships.find((x) => x.id === 'oklahoma').status = 'sunk';
      const torp2 = sunkState.units.find((u) => u.role === 'torpedo');
      const runA = run(), runB = run();
      return runA === runB && delayed.alertTurn === 3
        && delayed.units.filter((u) => u.wave === 1).every((u) => u.attackTurn <= 11)
        && phs.issueOrder(sunkState, torp2.id, { targetId: 'oklahoma' }).ok === false;
    })());
  check('真珠湾甲標的: 06:00に5隻で開始し、内側艦目標は不可・姿勢指定は可、07:45に航空へ接続する',
    (() => {
      const st = phs.createState({ seed: 11 });
      const startOk = st.phase === 'midget' && st.clock === '06:00' && st.midgets.length === 5
        && st.midgets.every((m) => m.torpedoes === 2 && m.battery > 0)
        && phs.MIDGET_TURNS === 21 && phs.clockForPrologueTurn(21) === '07:40';
      const orderOk = phs.issueMidgetOrder(st, 'jp_midget_1', { targetId: 'maryland' }).ok === false
        && phs.issueMidgetOrder(st, 'jp_midget_1', { targetId: 'pennsylvania' }).ok === false
        && phs.issueMidgetOrder(st, 'jp_midget_1', { stance: 'cautious' }).ok === true
        && phs.issueMidgetOrder(st, 'jp_midget_1', { stance: 'warp' }).ok === false;
      let guard = 0;
      while (st.phase === 'midget' && guard++ < 30) phs.advanceTurn(st);
      return startOk && orderOk && st.phase === 'air' && st.clock === '07:45' && st.turn === 1
        && phs.summary(st).midgets.length === 5;
    })());
  check('真珠湾甲標的: 射点到達で魚雷2本を発射して離脱へ移り、単発発覚では一般警報にならない',
    (() => {
      const st = phs.createState({ seed: 3, skipMidget: false });
      const m = st.midgets[0];
      const ship = st.ships.find((x) => x.id === m.targetId);
      m.lat = ship.lat - 0.006; m.lon = ship.lon; m.enteredHarbor = true; m.status = 'inside';
      phs.advanceTurn(st, () => 0.99);
      const fired = m.torpedoes === 0 && m.status === 'escaping'
        && st.stats.midgetTorpedoLaunched === 2;
      const st2 = phs.createState({ seed: 3 });
      st2.reportScore = 1;
      while (st2.phase === 'midget') phs.advanceTurn(st2, () => 0.99);
      return fired && st2.alertTurn === null && st2.phase === 'air';
    })());
  // 遊べる状態（2026-12-30）: 勝敗判定・ネバダ自動出港・戦略状態を作らない
  check('真珠湾判定: 既定プレイ終了時に得点とランクが出て内訳が合計と一致する',
    (() => {
      const st3 = phs.createState({ seed: 19411207 });
      let guard = 0;
      while (!st3.finished && guard++ < 80) phs.advanceTurn(st3);
      const j = phs.judge(st3);
      const b = j.breakdown;
      return st3.finished && ['大勝利', '勝利', '引き分け', '敗北'].includes(j.rank)
        && Math.abs(j.score - (b.shipScore + b.airScore + b.channelScore + b.midgetScore + b.facilityScore + b.thirdWaveRisk + b.lossPenalty)) <= 2
        && phs.summary(st3).judgment.score === j.score
        && j.thresholds.great > j.thresholds.victory && j.thresholds.victory > j.thresholds.draw;
    })());
  check('真珠湾判定: 戦果ゼロは敗北水準、戦艦4隻沈没級は大勝利水準になる',
    (() => {
      const zero = phs.createState({ skipMidget: true });
      const zeroJudge = phs.judge(zero);
      const big = phs.createState({ skipMidget: true });
      ['arizona', 'oklahoma', 'west_virginia', 'california', 'utah'].forEach((id) => {
        big.ships.find((x) => x.id === id).status = 'sunk';
      });
      ['maryland', 'tennessee', 'pennsylvania', 'nevada'].forEach((id) => {
        big.ships.find((x) => x.id === id).damage = 50;
      });
      big.airfields.forEach((a) => { a.destroyed = 35; a.damagedAircraft = 35; });
      big.stats.japaneseLost = 29; big.stats.japaneseDamaged = 74;
      return zeroJudge.rank === '敗北' && phs.judge(big).rank === '大勝利';
    })());
  check('真珠湾: ネバダは損傷が軽ければ第12ターン以降に自動で出港を試みる',
    (() => {
      const st4 = phs.createState({ skipMidget: true, seed: 5 });
      st4.alertTurn = 2;
      for (let t = 0; t < 13 && !st4.finished; t++) phs.advanceTurn(st4, () => 0.99);
      const nev = st4.ships.find((x) => x.id === 'nevada');
      return ['sortieing', 'escaped', 'grounded'].includes(nev.status)
        && st4.log.some((e) => e.type === 'nevada_sortie');
    })());
  check('真珠湾: 戦略状態生成はショートシナリオを受けず1935年ロングへ落ちる',
    world.createStrategicScenarioState('short_1941_12_07_pearl_harbor', 'JP').scenarioId === 'long_1935_01_01');
  check('真珠湾UI項目7・9: 兵装は史実配分で固定され転換命令は拒否される',
    (() => {
      const st = phs.createState({ seed: 1, warningBranch: 'historical' });
      const torp = st.units.find((u) => u.role === 'torpedo');
      const level1 = st.units.find((u) => u.wave === 1 && u.role === 'level');
      const level2 = st.units.find((u) => u.wave === 2 && u.role === 'level');
      return st.units.every((u) => u.loadout === phs.fixedLoadoutFor(u.wave, u.role))
        && phs.issueOrder(st, torp.id, { loadout: 'level_bomb', targetId: 'wheeler' }).ok === false
        && torp.loadout === 'torpedo'
        && phs.issueOrder(st, level1.id, { loadout: 'level_bomb', targetId: 'hickam' }).ok === false
        && phs.issueOrder(st, level2.id, { loadout: 'level_ap', targetId: 'arizona' }).ok === false
        && phs.issueOrder(st, torp.id, { targetId: 'wheeler' }).ok === false
        && phs.issueOrder(st, torp.id, { targetId: 'oklahoma' }).ok === true
        && !('loadoutChangeMinutes' in phs.TIME_RULES);
    })());
  check('真珠湾UI項目7・9: 転換済みの旧セーブは史実配分へ寄り目標も壊れない',
    (() => {
      const saved = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
      const torp = saved.units.find((u) => u.role === 'torpedo');
      torp.loadout = 'level_bomb'; torp.targetId = 'wheeler'; torp.loadoutReadyTurn = 9;
      const level1 = saved.units.find((u) => u.wave === 1 && u.role === 'level');
      level1.loadout = 'level_bomb'; level1.targetId = 'hickam';
      const ok = phs.validateState(saved);
      const torpAfter = saved.units.find((u) => u.id === torp.id);
      const levelAfter = saved.units.find((u) => u.id === level1.id);
      return ok === true
        && torpAfter.loadout === 'torpedo' && torpAfter.targetId !== 'wheeler'
        && !('loadoutReadyTurn' in torpAfter)
        && levelAfter.loadout === 'level_ap' && levelAfter.targetId !== 'hickam'
        && saved.units.every((u) => u.loadout === phs.fixedLoadoutFor(u.wave, u.role));
    })());
  check('真珠湾UI項目9: 振り替え候補が無い戦闘不能目標は無言で終わらず戦況報告に残る',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.phase = 'air'; st.turn = 3; st.clock = phs.clockForTurn(3);
      // 近くに狙える艦が無い状態（全艦戦闘不能）では従来どおり空費帰還
      st.ships.forEach((x) => { x.status = 'sunk'; });
      const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
      dive.status = 'approaching'; dive.attackTurn = 3; dive.targetId = 'nevada';
      const res = phs.resolveAttack(st, dive, () => 0.99);
      const facilityUnit = st.units.find((u) => u.wave === 2 && u.role === 'level');
      facilityUnit.status = 'approaching'; facilityUnit.attackTurn = 3;
      facilityUnit.targetId = 'oil_storage';
      st.facilities.find((f) => f.id === 'oil_storage').status = 'disabled';
      const res2 = phs.resolveAttack(st, facilityUnit, () => 0.99);
      return res && res.type === 'target_already_disabled' && dive.ordnanceUsed === true
        && st.log.some((e) => e.type === 'target_already_disabled'
          && e.message.includes('ネバダ') && e.message.includes('沈没')
          && e.message.includes('攻撃せず帰還'))
        && res2 && res2.type === 'target_already_disabled'
        && st.log.filter((e) => e.type === 'target_already_disabled').length === 2;
    })());
  check('真珠湾振り替え: 撃沈済み目標は最寄りの狙える艦へ振り替え混雑も振り替え先で数える',
    (() => {
      const mk = () => {
        const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
        st.turn = 14; st.clock = phs.clockForTurn(14); st.alertTurn = 3;
        const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
        dive.status = 'approaching'; dive.attackTurn = 14; dive.targetId = 'nevada';
        st.ships.find((x) => x.id === 'nevada').status = 'sunk';
        return { st, dive };
      };
      const { st, dive } = mk();
      const candidates = phs.retargetCandidates(st, dive,
        st.ships.find((x) => x.id === 'nevada'));
      const res = phs.resolveAttack(st, dive, () => 0);
      const pickedOk = candidates.length > 0 && candidates.length <= phs.RETARGET_CANDIDATES
        && res && res.retargetedFromId === 'nevada' && res.retargetedFromStatus === '沈没'
        && res.targetId === candidates[0].id && dive.targetId === candidates[0].id
        && st.attackCounts.byTarget[candidates[0].id] === 1
        && !st.attackCounts.byTarget.nevada && st.attackCounts.total === 1;
      // 同じ乱数列なら振り替え先も再現する（決定的）
      const again = mk();
      const res2 = phs.resolveAttack(again.st, again.dive, () => 0);
      const deterministic = res2 && res2.targetId === res.targetId;
      // 雷撃隊は魚雷の届く艦だけが候補になる
      const st3 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st3.turn = 5; st3.clock = phs.clockForTurn(5); st3.alertTurn = 3;
      const torp = st3.units.find((u) => u.role === 'torpedo');
      torp.status = 'approaching'; torp.attackTurn = 5; torp.targetId = 'oklahoma';
      st3.ships.find((x) => x.id === 'oklahoma').status = 'capsized';
      const torpCandidates = phs.retargetCandidates(st3, torp,
        st3.ships.find((x) => x.id === 'oklahoma'));
      const res3 = phs.resolveAttack(st3, torp, () => 0.99);
      const torpOk = torpCandidates.length > 0
        && torpCandidates.every((s) => s.torpedoReachable)
        && res3 && res3.retargetedFromId === 'oklahoma'
        && st3.ships.find((x) => x.id === res3.targetId).torpedoReachable;
      // 使用不能の施設からも艦艇へ振り替える
      const st4 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st4.turn = 14; st4.clock = phs.clockForTurn(14); st4.alertTurn = 3;
      const level = st4.units.find((u) => u.wave === 2 && u.role === 'level');
      level.status = 'approaching'; level.attackTurn = 14; level.targetId = 'oil_storage';
      st4.facilities.find((f) => f.id === 'oil_storage').status = 'disabled';
      const res4 = phs.resolveAttack(st4, level, () => 0);
      const facilityOk = res4 && res4.retargetedFromId === 'oil_storage'
        && st4.ships.some((x) => x.id === res4.targetId);
      return pickedOk && deterministic && torpOk && facilityOk;
    })());
  check('真珠湾掃射複数回: 制空隊は飛行場を最大3回掃射し中止・目標変更・セーブ往復で回数が壊れない',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 3; st.clock = phs.clockForTurn(3);
      const fighter = st.units.find((u) => u.wave === 1 && u.role === 'fighter');
      fighter.status = 'approaching'; fighter.attackTurn = 3; fighter.targetId = 'wheeler';
      const pass1 = phs.resolveAttack(st, fighter, () => 0.99);
      const after1 = pass1 && pass1.strafePass === 1 && pass1.strafeContinues === true
        && fighter.status === 'attacking' && fighter.strafePasses === 1
        && fighter.attackTurn === 4 && fighter.ordnanceUsed === false;
      // セーブ往復で掃射回数と状態が保たれる
      st.turn = 4; st.clock = phs.clockForTurn(4);
      const saved = JSON.parse(JSON.stringify(st));
      const saveOk = phs.validateState(saved) === true
        && saved.units.find((u) => u.id === fighter.id).strafePasses === 1
        && saved.units.find((u) => u.id === fighter.id).status === 'attacking';
      const pass2 = phs.resolveAttack(st, fighter, () => 0.99);
      const after2 = pass2 && pass2.strafePass === 2 && fighter.strafePasses === 2
        && fighter.status === 'attacking' && fighter.attackTurn === 5;
      st.turn = 5; st.clock = phs.clockForTurn(5);
      const pass3 = phs.resolveAttack(st, fighter, () => 0.99);
      const after3 = pass3 && pass3.strafePass === 3 && !pass3.strafeContinues
        && fighter.strafePasses === 3 && fighter.ordnanceUsed === true;
      // 掃射中の中止と目標変更（回数はリセットしない）
      const st2 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st2.turn = 3; st2.clock = phs.clockForTurn(3);
      const f2 = st2.units.find((u) => u.wave === 1 && u.role === 'fighter');
      f2.status = 'approaching'; f2.attackTurn = 3; f2.targetId = 'wheeler';
      phs.resolveAttack(st2, f2, () => 0.99);
      st2.turn = 4; st2.clock = phs.clockForTurn(4);
      const retarget = phs.issueOrder(st2, f2.id, { targetId: 'hickam' });
      const retargetOk = retarget.ok === true && f2.targetId === 'hickam'
        && f2.strafePasses === 1 && f2.attackTurn === 4;
      const abort = phs.issueOrder(st2, f2.id, { abort: true });
      const abortOk = abort.ok === true && f2.status === 'returning'
        && f2.ordnanceUsed === true
        && st2.log.some((e) => e.type === 'strafe_aborted');
      // 駐機が尽きた飛行場では2回目以降を打ち切る
      const st3 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st3.turn = 3; st3.clock = phs.clockForTurn(3);
      const f3 = st3.units.find((u) => u.wave === 1 && u.role === 'fighter');
      f3.status = 'approaching'; f3.attackTurn = 3; f3.targetId = 'bellows';
      phs.resolveAttack(st3, f3, () => 0.99);
      st3.airfields.find((a) => a.id === 'bellows').parked = 0;
      st3.turn = 4; st3.clock = phs.clockForTurn(4);
      const ended = phs.resolveAttack(st3, f3, () => 0.99);
      const endedOk = ended && ended.type === 'strafe_ended'
        && f3.status === 'returning' && f3.ordnanceUsed === true;
      return after1 && saveOk && after2 && after3 && retargetOk && abortOk && endedOk
        && phs.STRAFE_MAX_PASSES === 3;
    })());
  check('真珠湾監査2026-12-31: 掃射終了で帰還し混雑見込みは攻撃順と掃射継続を数える',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 3; st.clock = phs.clockForTurn(3);
      const fighter = st.units.find((u) => u.wave === 1 && u.role === 'fighter');
      fighter.status = 'approaching'; fighter.attackTurn = 3; fighter.targetId = 'wheeler';
      // 掃射継続分は翌々ターンまで混雑見込みに入る
      const dive = st.units.find((u) => u.wave === 1 && u.role === 'dive');
      const continuation = phs.plannedCongestion(st, dive, 'wheeler', 5);
      phs.resolveAttack(st, fighter, () => 0.99);
      st.turn = 4; st.clock = phs.clockForTurn(4);
      // 掃射中は時刻を遅らせられない（連続ターン）
      const delay = phs.issueOrder(st, fighter.id, { targetId: 'wheeler', attackTurn: 11 });
      const noDelay = delay.ok === true && fighter.attackTurn === 4;
      phs.resolveAttack(st, fighter, () => 0.99);
      st.turn = 5; st.clock = phs.clockForTurn(5);
      const pass3 = phs.resolveAttack(st, fighter, () => 0.99);
      const endedReturning = pass3 && pass3.strafePass === 3
        && fighter.status === 'returning' && fighter.ordnanceUsed === true;
      // 中止済み・帰還中の中隊は混雑見込みに数えない
      const abortedNotCounted = phs.plannedCongestion(st, dive, 'wheeler', 5).sameTarget
        === continuation.sameTarget - 1;
      // 改竄セーブ: 現在ターンの混雑カウントと掃射報告の改竄を落とす
      const saved = JSON.parse(JSON.stringify(st));
      saved.attackCounts = { turn: saved.turn, total: 999, byTarget: { wheeler: 'x' } };
      saved.log.push({ type: 'attack', unitId: fighter.id, targetId: 'wheeler',
        strafePass: 99, retargetedFromId: 'nevada',
        retargetedFromName: '改竄', retargetedFromStatus: '沈没' });
      const tamperOk = phs.validateState(saved) === true
        && saved.attackCounts === null
        && !saved.log[saved.log.length - 1].strafePass
        && saved.log[saved.log.length - 1].retargetedFromName === 'ネバダ';
      return continuation.sameTarget >= 1 && noDelay && endedReturning
        && abortedNotCounted && tamperOk;
    })());
  check('真珠湾監査: 甲標的警報が未来時刻でも攻撃開始で警報が成立し、即応度が逆転しない',
    (() => {
      const st = phs.createState({ seed: 1 });
      st.preAlertMinute = 475; st.alertTurn = 3; st.phase = 'air'; st.turn = 1;
      const before = phs.readiness(st).id;
      phs.advanceTurn(st, () => 0.99);
      phs.advanceTurn(st, () => 0.99);
      return before === 'peacetime' && st.alertTurn === 3
        && phs.minutesSinceAlert(st) >= 0;
    })());
  // UI10監査（2026-12-31）: 決定窓より前の決定済み・発進済み改竄セーブは
  // 未決定へ戻し、決定通知・期限表示・節目進行先の食い違いを残さない
  check('真珠湾UI10監査: 決定窓前の第3波決定・発進の改竄セーブを未決定へ戻す',
    (() => {
      const declined = phs.createState({ seed: 1, skipMidget: true });
      declined.turn = 10; declined.thirdWaveDecided = true;
      const launched = phs.createState({ seed: 1, skipMidget: true });
      launched.turn = 18;
      phs.decideThirdWave(launched, true);
      const launchedSave = JSON.parse(JSON.stringify(launched));
      launchedSave.turn = 10;
      const legit = JSON.parse(JSON.stringify(launched));
      return phs.validateState(declined) === true
        && declined.thirdWaveDecided === false
        && phs.validateState(launchedSave) === true
        && launchedSave.thirdWaveDecided === false
        && launchedSave.thirdWaveLaunched === false
        && launchedSave.endTurn === phs.FULL_TURNS
        && !launchedSave.units.some((u) => u.wave === 3)
        && phs.validateState(legit) === true
        && legit.thirdWaveLaunched === true;
    })());
  // 海岸線1d監査（2026-12-31）: ネバダ改竄座標は出港中・座礁・離脱済みで
  // 航路近傍の場合だけ保持し、沈没・遠方座標は係留位置へ戻す
  check('真珠湾海岸線1d監査: ネバダ改竄座標が保持されず航路近傍の出港中だけ残る',
    (() => {
      const base = phs.createState({ seed: 1, skipMidget: true });
      const nev = base.ships.find((s) => s.id === 'nevada');
      const sunk = JSON.parse(JSON.stringify(base));
      const sunkNev = sunk.ships.find((s) => s.id === 'nevada');
      sunkNev.status = 'sunk'; sunkNev.lat = 21.36; sunkNev.lon = -157.85;
      const far = JSON.parse(JSON.stringify(base));
      const farNev = far.ships.find((s) => s.id === 'nevada');
      farNev.status = 'grounded'; farNev.lat = 21.30; farNev.lon = -157.95;
      const legit = JSON.parse(JSON.stringify(base));
      const legitNev = legit.ships.find((s) => s.id === 'nevada');
      legitNev.status = 'sortieing'; legitNev.lat = 21.352; legitNev.lon = -157.958;
      return phs.validateState(sunk) === true
        && sunkNev.lat === nev.lat && sunkNev.lon === nev.lon
        && phs.validateState(far) === true
        && farNev.lat === nev.lat && farNev.lon === nev.lon
        && phs.validateState(legit) === true
        && legitNev.lat === 21.352 && legitNev.lon === -157.958;
    })());
  // UI18・19監査（2026-12-31）: 未実施の改竄第3波中隊・任意clock・未来ログ
  check('真珠湾UI18・19監査: 未実施の改竄第3波中隊と任意clock・未来ログが残らない',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true });
      st.turn = 20; st.clock = '任意文面 damage=98765 12月8日XYZ';
      const fake = JSON.parse(JSON.stringify(st.units[0]));
      fake.id = 'jp_w3_1'; fake.wave = 3; fake.role = 'dive';
      st.units.push(fake);
      st.log.push({ type: 'attack', turn: 27, clock: st.clock,
        unitId: st.units[0].id, targetId: 'arizona', hits: 9, destroyed: 99 });
      const ok = phs.validateState(st) === true;
      const noFake = !st.units.some((u) => /^jp_w3_\d+$/.test(u.id));
      const noFuture = !st.log.some((e) => e.type === 'attack' && e.turn > st.turn);
      const clockOk = st.clock === phs.clockForTurn(st.turn)
        && !JSON.stringify(st.log).includes('98765');
      const decided = phs.decideThirdWave(st, true);
      const ids = st.units.map((u) => u.id);
      const unique = new Set(ids).size === ids.length;
      return ok && noFake && noFuture && clockOk && decided.ok && unique;
    })());
  check('真珠湾監査: 使用不能艦は目標にできず、終了後は命令を受け付けない',
    (() => {
      const st = phs.createState({ seed: 1 });
      st.ships.find((x) => x.id === 'pennsylvania').status = 'disabled';
      const dive = st.units.find((u) => u.role === 'dive');
      const rejected = phs.issueOrder(st, dive.id, { targetId: 'pennsylvania' }).ok === false;
      st.finished = true;
      return rejected
        && phs.issueOrder(st, dive.id, { targetId: 'wheeler' }).ok === false
        && phs.issueMidgetOrder(st, 'jp_midget_1', { stance: 'cautious' }).ok === false
        && phs.orderSortie(st, 'nevada').ok === false;
    })());
  check('真珠湾監査: 破損セーブは検証で弾かれ、正常セーブは往復できる',
    (() => {
      const good = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
      const badStats = JSON.parse(JSON.stringify(good)); badStats.stats = null;
      const badTurn = JSON.parse(JSON.stringify(good)); badTurn.turn = 'x';
      const badLoadout = JSON.parse(JSON.stringify(good)); badLoadout.units[0].loadout = 'warp';
      const nanShip = JSON.parse(JSON.stringify(good)); nanShip.ships[0].damage = null;
      return phs.validateState(good) === true
        && phs.validateState(badStats) === true && badStats.stats.japaneseLost === 0
        && phs.validateState(badTurn) === true && Number.isFinite(badTurn.turn)
        && phs.validateState(badLoadout) === false
        && phs.validateState(nanShip) === true && Number.isFinite(nanShip.ships[0].damage)
        && phs.validateState(null) === false && phs.validateState({}) === false;
    })());
  // 残課題実装（2026-12-30）: ネバダ較正・混雑・マップ外目標・巡洋艦駆逐艦・第3波・警報分岐
  check('真珠湾残課題: 巡洋艦8隻・駆逐艦29隻が目標に加わり魚雷可否は史実の被雷艦に寄る',
    ph.MOORINGS.filter((m) => m.kind === 'heavy_cruiser').length === 2
    && ph.MOORINGS.filter((m) => m.kind === 'light_cruiser').length === 6
    && ph.MOORINGS.filter((m) => m.kind === 'destroyer').length === 29
    && mooring.helena.torpedoReachable === true && mooring.raleigh.torpedoReachable === true
    && ['honolulu', 'new_orleans', 'cassin', 'downes', 'shaw'].every((id) => mooring[id].torpedoReachable === false)
    && mooring.cassin.berth === 'drydock');
  check('真珠湾残課題: カネオヘ等マップ外目標と施設目標が既定目標・命令経路に乗る',
    (() => {
      const st = phs.createState({ seed: 1, warningBranch: 'historical' });
      const offMap = st.airfields.filter((a) => a.offMap).map((a) => a.id);
      const shokakuFighter = st.units.find((u) => u.wave === 1 && u.carrier === '翔鶴' && u.role === 'fighter');
      const wave2LevelTargets = st.units.filter((u) => u.wave === 2 && u.role === 'level').map((u) => u.targetId);
      const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
      return offMap.join(',') === 'kaneohe,bellows,haleiwa'
        && st.airfields.find((a) => a.id === 'kaneohe').parked === 36
        && st.airfields.find((a) => a.id === 'wheeler').parked === 139
        && shokakuFighter.targetId === 'kaneohe'
        && wave2LevelTargets.includes('kaneohe')
        && st.facilities.length === 3
        && phs.issueOrder(st, dive.id, { targetId: 'oil_storage' }).ok === true
        && phs.issueOrder(st, dive.id, { targetId: 'helena' }).ok === true;
    })());
  check('真珠湾残課題: 同時攻撃の混雑で集中攻撃の効果が逓減する',
    phs.congestionEffect(0, 0) === 1
    && phs.congestionEffect(3, 10) < phs.congestionEffect(1, 3)
    && phs.congestionEffect(20, 30) >= 0.35
    && (() => {
      const st = phs.createState({ seed: 1, warningBranch: 'historical' });
      const torp = st.units.filter((u) => u.role === 'torpedo');
      torp.forEach((u) => phs.issueOrder(st, u.id, { targetId: 'oklahoma', attackTurn: 2 }));
      const res = phs.issueOrder(st, torp[0].id, { targetId: 'oklahoma', attackTurn: 2 });
      const last = phs.issueOrder(st, torp[torp.length - 1].id,
        { targetId: 'oklahoma', attackTurn: 2 });
      // 効果率は攻撃順（先行中隊分）で出す。先頭は混雑を受けず末尾は下がる
      return res.ok && res.congestion.sameTarget >= 5
        && res.congestion.effect > last.congestion.effect
        && last.congestion.effect < 0.75;
    })());
  check('真珠湾残課題: オパナ・ウォード警報分岐で一般警報が航空開始前に成立する',
    (() => {
      const run = (branch) => {
        const st = phs.createState({ seed: 1, warningBranch: branch });
        while (st.phase === 'midget') phs.advanceTurn(st, () => 0.99);
        return st;
      };
      const hist = run('historical'); const ward = run('ward'); const opana = run('opana');
      return hist.alertTurn === null
        && ward.alertTurn === -3 && ward.log.some((e) => e.type === 'ward_warning')
        && opana.alertTurn === -5 && opana.log.some((e) => e.type === 'opana_warning')
        && phs.readiness(opana).aaFactor > phs.readiness(hist).aaFactor;
    })());
  // 独自イベント1〜4（信号・通信、2026-12-30）
  check('真珠湾信号イベント: KGMB・ト連送・トラ・米軍警報が一度だけ発火し戦況報告へ残る',
    (() => {
      const st = phs.createState({ seed: 1, warningBranch: 'historical' });
      const beforeAir = Object.keys(st.events).length === 0;
      while (st.phase === 'midget') phs.advanceTurn(st, () => 0.99);
      const atAir = ['kgmb', 'to_signal'].every((id) => st.events[id])
        && !st.events.tora_signal && !st.events.air_raid_message;
      phs.advanceTurn(st, () => 0.99); // 第2ターンへ（トラ）
      const atT2 = Boolean(st.events.tora_signal) && !st.events.air_raid_message;
      phs.advanceTurn(st, () => 0.99); // 第3ターンへ（米軍警報）
      const entries = st.log.filter((e) => e.type === 'signal_event');
      const rngBefore = st.rngState;
      const refire = phs.fireDueSignalEvents(st);
      return beforeAir && atAir && atT2
        && entries.length === 4
        && entries.map((e) => e.eventId).join(',') === 'kgmb,to_signal,tora_signal,air_raid_message'
        && entries[1].clock === '07:49頃' && entries[2].title === 'トラ・トラ・トラ'
        && entries[2].message.includes('奇襲に成功せり')
        && entries[3].clock === '07:58頃' && entries[3].message.includes('THIS IS NO DRILL')
        && st.alertTurn === 3 // 米軍警報で二重に上げない（警報成立は第3ターンのまま）
        && refire === undefined && st.rngState === rngBefore
        && st.log.filter((e) => e.type === 'signal_event').length === 4;
    })());
  check('真珠湾信号イベント: 警報分岐では奇襲ならずの文面に分岐し即応度の数値を出さない',
    (() => {
      const run = (branch) => {
        const st = phs.createState({ seed: 1, warningBranch: branch });
        while (st.phase === 'midget') phs.advanceTurn(st, () => 0.99);
        phs.advanceTurn(st, () => 0.99);
        return st.log.find((e) => e.eventId === 'tora_signal');
      };
      const ward = run('ward'); const opana = run('opana');
      return ward.title === '奇襲ならず' && opana.title === '奇襲ならず'
        && ward.message.includes('部分戦闘配置')
        && !/\d\.\d/.test(ward.message) && !/\d\.\d/.test(opana.message);
    })());
  check('真珠湾信号イベント: セーブ往復と旧セーブ（eventsなし）で再発火しない',
    (() => {
      const st = phs.createState({ seed: 1, warningBranch: 'historical' });
      while (st.phase === 'midget') phs.advanceTurn(st, () => 0.99);
      phs.advanceTurn(st, () => 0.99);
      phs.advanceTurn(st, () => 0.99);
      phs.advanceTurn(st, () => 0.99); // 第4ターン（緊急放送まで発火済みにする）
      const saved = JSON.parse(JSON.stringify(st));
      const validSaved = phs.validateState(saved);
      const logCount = saved.log.filter((e) => e.type === 'signal_event').length;
      phs.advanceTurn(saved, () => 0.99);
      const noRefire = saved.log.filter((e) => e.type === 'signal_event').length === logCount;
      const old = JSON.parse(JSON.stringify(st));
      delete old.events;
      old.log = old.log.filter((e) => e.type !== 'signal_event');
      const validOld = phs.validateState(old);
      phs.advanceTurn(old, () => 0.99);
      return validSaved && noRefire && validOld
        && ['kgmb', 'to_signal', 'tora_signal', 'air_raid_message', 'emergency_broadcast']
          .every((id) => old.events[id])
        && old.log.filter((e) => e.type === 'signal_event').length === 0;
    })());
  check('真珠湾信号イベント: KGMB補正は第1波のみ相対+2%で乱数消費を変えない',
    (() => {
      const mk = (withKgmb) => {
        const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
        if (!withKgmb) delete st.events.kgmb;
        st.turn = 3;
        const unit = st.units.find((u) => u.wave === 1 && u.role === 'torpedo');
        unit.status = 'approaching'; unit.attackTurn = 3;
        return { st, unit };
      };
      // 命中閾値0.48と0.48*1.02の間に入るロールで差が出る
      const rolls = [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.489];
      const run = (withKgmb) => {
        const { st, unit } = mk(withKgmb);
        let i = 0;
        const res = phs.resolveAttack(st, unit, () => rolls[i++] ?? 0.99);
        return res ? res.hits : -1;
      };
      return phs.KGMB_ACCURACY_FACTOR === 1.02 && run(false) === 0 && run(true) >= 1;
    })());
  check('真珠湾信号イベント監査: 改竄events・時期外発火・警報分岐文面を正規化する',
    (() => {
      // 空・falsy・欠落のeventsでも局面から発火済みへ寄せて再発火しない
      const empty = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'ward' });
      empty.turn = 5; empty.events = {}; empty.log = [];
      const validEmpty = phs.validateState(empty);
      phs.advanceTurn(empty, () => 0.99);
      const noRefire = empty.log.filter((e) => e.type === 'signal_event')
          .every((e) => e.eventId === 'b17_arrival')
        && Object.keys(empty.events).length === 7
        && empty.events.tora_signal.title === '奇襲ならず';
      // 未来イベントの先行記録は落とし、時期が来たら通常発火する
      const future = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      future.events = { kgmb: 1, to_signal: 1, tora_signal: 1, air_raid_message: 1 };
      future.log = [];
      phs.validateState(future);
      const futureDropped = !future.events.tora_signal && !future.events.air_raid_message;
      phs.advanceTurn(future, () => 0.99);
      phs.advanceTurn(future, () => 0.99);
      const firedLater = future.log.filter((e) => e.type === 'signal_event')
        .map((e) => e.eventId).join(',') === 'tora_signal,air_raid_message';
      // 甲標的序盤の直接発火は時期外として弾く（警報成立を前倒ししない）
      const midget = phs.createState({ seed: 1, warningBranch: 'historical' });
      const guardOk = phs.fireSignalEvent(midget, 'air_raid_message') === null
        && midget.alertTurn === null && Object.keys(midget.events).length === 0;
      // 警報分岐ではKGMB文面が「気づいていない傍証」と矛盾しない
      const ward = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'ward' });
      const kgmbMsg = ward.log.find((e) => e.eventId === 'kgmb').message;
      const msgOk = kgmbMsg.includes('警報下でも') && kgmbMsg.includes('+2%')
        && !kgmbMsg.includes('気づいていない傍証');
      // 重複した信号ログは eventId ごとに1件へ寄せる
      const dup = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      dup.turn = 3;
      dup.log.push({ type: 'signal_event', eventId: 'kgmb', clock: '99:99', title: '改竄', message: 'x' });
      phs.validateState(dup);
      const dedupOk = dup.log.filter((e) => e.type === 'signal_event' && e.eventId === 'kgmb').length === 1;
      return validEmpty && noRefire && futureDropped && firedLater && guardOk && msgOk && dedupOk;
    })());
  // 独自イベント5・6（緊急放送・知事宣言、2026-12-30）
  check('真珠湾緊急放送: 第4ターンで一度だけ発火し即応度を二重に上げない',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      phs.advanceTurn(st, () => 0.99); // 第2ターン
      phs.advanceTurn(st, () => 0.99); // 第3ターン
      const notYet = !st.events.emergency_broadcast && st.alertTurn === 3;
      phs.advanceTurn(st, () => 0.99); // 第4ターン（08:00〜08:05、08:04頃の放送）
      const entry = st.log.find((e) => e.eventId === 'emergency_broadcast');
      const rngBefore = st.rngState;
      phs.fireDueSignalEvents(st);
      const midget = phs.createState({ seed: 1, warningBranch: 'historical' });
      const guardOk = phs.fireSignalEvent(midget, 'emergency_broadcast') === null
        && phs.fireSignalEvent(midget, 'governor_declaration') === null
        && phs.fireSignalEvent(st, 'governor_declaration') === null;
      return notYet && entry && entry.clock === '08:04頃'
        && entry.message.includes('全軍人は直ちに帰隊せよ')
        && entry.message.includes('市民は道路に出ず')
        && entry.message.includes('砲員配置中')
        && !/\d\.\d/.test(entry.message)
        && st.alertTurn === 3 // 警報成立は第3ターンのまま（二重上昇なし）
        && st.log.filter((e) => e.eventId === 'emergency_broadcast').length === 1
        && st.rngState === rngBefore && guardOk;
    })());
  check('真珠湾知事宣言: 第3波実施時は進入直前、未実施時は終了後エピローグで一度だけ発火する',
    (() => {
      const noThird = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      let guard = 0;
      while (!noThird.finished && guard++ < 60) phs.advanceTurn(noThird, () => 0.99);
      const epi = noThird.log.find((e) => e.eventId === 'governor_declaration');
      const epiOk = epi && epi.clock === '11:15頃' && epi.message.includes('その後')
        && epi.message.includes('戒厳令')
        && ['kgmb','to_signal','tora_signal','air_raid_message','emergency_broadcast','governor_declaration'].every((id) => noThird.events[id]);
      const savedEpi = JSON.parse(JSON.stringify(noThird));
      const epiSaveOk = phs.validateState(savedEpi)
        && savedEpi.log.filter((e) => e.eventId === 'governor_declaration').length === 1
        && Boolean(savedEpi.events.governor_declaration);
      const oldEpi = JSON.parse(JSON.stringify(noThird));
      delete oldEpi.events;
      oldEpi.log = oldEpi.log.filter((e) => e.type !== 'signal_event');
      const oldEpiOk = phs.validateState(oldEpi)
        && ['kgmb','to_signal','tora_signal','air_raid_message','emergency_broadcast','governor_declaration'].every((id) => oldEpi.events[id])
        && oldEpi.log.filter((e) => e.type === 'signal_event').length === 0;
      const third = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      third.turn = 18;
      phs.decideThirdWave(third, true);
      const notYet = !third.events.governor_declaration;
      guard = 0;
      while (!third.finished && guard++ < 60) phs.advanceTurn(third, () => 0.99);
      const govIdx = third.log.findIndex((e) => e.eventId === 'governor_declaration');
      const entryIdx = third.log.findIndex((e) => e.type === 'third_wave_entry');
      const gov = third.log[govIdx];
      const thirdOk = notYet && gov && gov.message.includes('対空による損失・損傷+5%')
        && !gov.message.includes('その後')
        && govIdx >= 0 && entryIdx > govIdx
        && third.log.filter((e) => e.eventId === 'governor_declaration').length === 1;
      const savedThird = JSON.parse(JSON.stringify(third));
      const thirdSaveOk = phs.validateState(savedThird)
        && savedThird.log.filter((e) => e.eventId === 'governor_declaration').length === 1;
      return epiOk && epiSaveOk && oldEpiOk && thirdOk && thirdSaveOk;
    })());
  check('真珠湾知事宣言: 対空補正は第3波のみ相対+5%で乱数消費を変えない',
    (() => {
      const mk = (withGovernor) => {
        const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
        st.turn = 18;
        phs.decideThirdWave(st, true);
        st.turn = phs.WAVE3_ENTRY_TURN; st.alertTurn = 2;
        st.airfields.forEach((a) => { a.scrambled = 0; });
        if (withGovernor) st.events.governor_declaration = { clock: '11:15頃', title: '知事の緊急事態宣言' };
        const unit = st.units.find((u) => u.wave === 3 && u.role === 'dive');
        unit.status = 'approaching'; unit.attackTurn = phs.WAVE3_ENTRY_TURN;
        unit.targetId = 'oil_storage';
        return { st, unit };
      };
      // 損失閾値（補正なし約0.110、補正あり約0.116）の間に入るロールで差が出る
      const run = (withGovernor) => {
        const { st, unit } = mk(withGovernor);
        const res = phs.resolveAttack(st, unit, () => 0.113);
        return res ? res.japaneseLost : -1;
      };
      return phs.GOVERNOR_AA_FACTOR === 1.05 && run(false) === 0 && run(true) > 0;
    })());
  // 条件発火の被害イベント5〜9（2026-12-30）
  check('真珠湾被害イベント: アリゾナ誘爆とショー大爆発が一度だけ発火し隣接被害が出る',
    (() => {
      const queueRng = (unit, tail) => {
        const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
        let i = 0;
        return () => rolls[i++] ?? 0.99;
      };
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 2; st.clock = phs.clockForTurn(2);
      const level = st.units.find((u) => u.wave === 1 && u.role === 'level');
      level.status = 'approaching'; level.attackTurn = 2; level.targetId = 'arizona';
      // 1機目が徹甲弾命中（特大帯）→誘爆ロール成功、残りは外れ
      phs.resolveAttack(st, level, queueRng(level, [0.01, 0.01]));
      const arizona = st.ships.find((s) => s.id === 'arizona');
      const vestal = st.ships.find((s) => s.id === 'vestal');
      const arizonaOk = arizona.status === 'sunk' && vestal.damage === 12 && vestal.fire > 0
        && st.log.filter((e) => e.eventId === 'arizona_magazine').length === 1;
      const level2 = st.units.find((u) => u.wave === 1 && u.role === 'level' && u.id !== level.id);
      level2.status = 'approaching'; level2.attackTurn = 2; level2.targetId = 'arizona';
      const noRefireRes = phs.resolveAttack(st, level2, () => 0.01);
      // 沈没したアリゾナへの攻撃は最寄り艦へ振り替わり、誘爆は再発火しない
      const noRefire = noRefireRes && noRefireRes.retargetedFromId === 'arizona'
        && noRefireRes.targetId !== 'arizona'
        && st.log.filter((e) => e.eventId === 'arizona_magazine').length === 1;
      const st2 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st2.turn = 14; st2.clock = phs.clockForTurn(14); st2.alertTurn = 2;
      const dive = st2.units.find((u) => u.wave === 2 && u.role === 'dive');
      dive.status = 'approaching'; dive.attackTurn = 14; dive.targetId = 'shaw';
      phs.resolveAttack(st2, dive, queueRng(dive, [0.01, 0.01]));
      const shaw = st2.ships.find((s) => s.id === 'shaw');
      const bagley = st2.ships.find((s) => s.id === 'bagley');
      const yard = st2.facilities.find((f) => f.id === 'drydock_yard');
      const shawOk = shaw.status === 'disabled' && bagley.damage === 6 && yard.damage === 6
        && st2.log.filter((e) => e.eventId === 'shaw_explosion').length === 1
        && !st2.ships.find((s) => s.id === 'cassin').damage;
      return arizonaOk && noRefire && shawOk
        && phs.ARIZONA_MAGAZINE_P === 0.22 && phs.SHAW_EXPLOSION_P === 0.35;
    })());
  check('真珠湾被害イベント: 転覆・重油火災・乾ドック延焼と煙の照準悪化',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 5; st.clock = phs.clockForTurn(5); st.alertTurn = 2;
      const ship = (id) => st.ships.find((s) => s.id === id);
      Object.assign(ship('oklahoma'), { torpedoHits: 5, damage: 120, status: 'sunk', flooding: 100 });
      Object.assign(ship('utah'), { torpedoHits: 2, damage: 70, status: 'sunk', flooding: 44 });
      ship('cassin').fire = 30;
      phs.advanceTurn(st, () => 0.99);
      const capsizeOk = ship('oklahoma').status === 'capsized'
        && ship('utah').status === 'capsized'
        && st.log.filter((e) => e.eventId === 'oklahoma_capsize').length === 1
        && st.log.filter((e) => e.eventId === 'utah_capsize').length === 1;
      const oilOk = ship('maryland').oilFireDamage === 0.4 && ship('maryland').damage >= 0.4
        && st.log.filter((e) => e.eventId === 'oil_fire_spread').length === 1;
      const drydockOk = ship('pennsylvania').drydockFireDamage === 1
        && ship('downes').drydockFireDamage === 0.6
        && st.log.filter((e) => e.eventId === 'drydock_fire_spread').length === 1;
      // 累計上限を超えない
      ship('maryland').oilFireDamage = phs.OIL_FIRE_DAMAGE_CAP;
      ship('pennsylvania').drydockFireDamage = 10;
      const marylandDamage = ship('maryland').damage;
      const pennDamage = ship('pennsylvania').damage;
      phs.advanceTurn(st, () => 0.99);
      const capOk = ship('maryland').damage === marylandDamage
        && ship('pennsylvania').damage === pennDamage
        && st.log.filter((e) => e.type === 'damage_event').length === 4;
      // 煙の照準悪化: 命中閾値0.24と0.24*0.92の間のロールで差が出る
      const mk = (withOil) => {
        const s2 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
        s2.turn = 14; s2.alertTurn = 2;
        if (withOil) Object.assign(s2.ships.find((s) => s.id === 'oklahoma'),
          { damage: 120, status: 'sunk' });
        const unit = s2.units.find((u) => u.wave === 2 && u.role === 'dive');
        unit.status = 'approaching'; unit.attackTurn = 14; unit.targetId = 'maryland';
        const rolls = [...Array(unit.aircraft).fill(0.99), 0.23];
        let i = 0;
        const res = phs.resolveAttack(s2, unit, () => rolls[i++] ?? 0.99);
        return res ? res.hits : -1;
      };
      const smokeOk = phs.OIL_FIRE_ACCURACY_FACTOR === 0.92 && mk(false) >= 1 && mk(true) === 0;
      return capsizeOk && oilOk && drydockOk && capOk && smokeOk;
    })());
  check('真珠湾被害イベント: セーブ往復で再発火せず改竄の先行記録は落とす',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 5; st.clock = phs.clockForTurn(5); st.alertTurn = 2;
      const ship = (id) => st.ships.find((s) => s.id === id);
      Object.assign(ship('oklahoma'), { torpedoHits: 5, damage: 120, status: 'sunk', flooding: 100 });
      Object.assign(ship('arizona'), { damage: 100, status: 'sunk', fire: 100 });
      st.events.arizona_magazine = { clock: '08:05', title: 'アリゾナ弾薬庫大爆発' };
      st.log.push({ type: 'damage_event', eventId: 'arizona_magazine', clock: '08:05',
        title: '改竄', message: '徹甲爆弾がアリゾナの前部弾薬庫を誘爆させ、大爆発とともに沈没した' });
      phs.advanceTurn(st, () => 0.99); // 転覆・重油火災が発火する
      const saved = JSON.parse(JSON.stringify(st));
      const validSaved = phs.validateState(saved);
      const logCount = saved.log.filter((e) => e.type === 'damage_event').length;
      const keptOk = ['arizona_magazine', 'oklahoma_capsize', 'oil_fire_spread']
        .every((id) => saved.events[id])
        && saved.log.find((e) => e.eventId === 'arizona_magazine').title === 'アリゾナ弾薬庫大爆発';
      phs.advanceTurn(saved, () => 0.99);
      const noRefire = saved.log.filter((e) => e.type === 'damage_event').length === logCount;
      // 証拠のない先行記録は落とし、後で通常発火できる状態に戻す
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 5;
      tampered.events.arizona_magazine = { clock: '08:05', title: 'アリゾナ弾薬庫大爆発' };
      tampered.events.oil_fire_spread = { clock: '08:05', title: '重油流出と海面火災' };
      tampered.log.push({ type: 'damage_event', eventId: 'arizona_magazine',
        clock: '08:05', title: 'x', message: 'x' });
      const validTampered = phs.validateState(tampered);
      const droppedOk = !tampered.events.arizona_magazine && !tampered.events.oil_fire_spread
        && tampered.log.filter((e) => e.type === 'damage_event').length === 0;
      return validSaved && keptOk && noRefire && validTampered && droppedOk;
    })());
  check('真珠湾独自イベント監査: 早期終了・警報未来・沈没後判定・継続被害上限の迂回防止',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      // 早期finished改竄は進行可能へ戻り、知事宣言が通常経路で発火する
      const early = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      early.turn = 10; early.finished = true;
      const earlyOk = phs.validateState(early) && early.finished === false;
      // 警報未来のまま第10ターン保存でも、警報は電文発火ターンへ寄る
      const future = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      future.turn = 10; future.alertTurn = 20;
      const futureOk = phs.validateState(future) && future.alertTurn === 3
        && Boolean(future.events.emergency_broadcast);
      // 改竄文面の重複ログは落ち、本物が残る
      const dup = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      dup.turn = 5; dup.alertTurn = 2;
      phs.fireDueSignalEvents(dup);
      const genuine = dup.log.find((e) => e.eventId === 'emergency_broadcast');
      dup.log.unshift({ type: 'signal_event', eventId: 'emergency_broadcast',
        clock: '99:99', title: '改竄', message: '改竄文面' });
      const dupOk = phs.validateState(dup)
        && dup.log.filter((e) => e.eventId === 'emergency_broadcast').length === 1
        && dup.log.find((e) => e.eventId === 'emergency_broadcast').message === genuine.message;
      // 沈没させた後の命中ではアリゾナ誘爆を再判定しない
      const queueRng = (unit, tail) => {
        const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
        let i = 0;
        return () => rolls[i++] ?? 0.99;
      };
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 2; ship(st, 'arizona').damage = 80;
      const level = st.units.find((u) => u.wave === 1 && u.role === 'level');
      level.status = 'approaching'; level.attackTurn = 2; level.targetId = 'arizona';
      phs.resolveAttack(st, level, queueRng(level, [0.01, 0.99, 0.01, 0.01]));
      const noPostSunk = !st.events.arizona_magazine && ship(st, 'vestal').damage === 0;
      // 重油火災は相手艦を実際に火災化させる（2026-12-31調整）。
      // ただし累計上限と火災値上限で、火災だけで焼け落ちる形にはしない
      const oil = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      oil.turn = 5; oil.alertTurn = 2;
      Object.assign(ship(oil, 'oklahoma'), { damage: 120, status: 'sunk' });
      ship(oil, 'maryland').fire = 66;
      phs.advanceTurn(oil, () => 0.99);
      phs.advanceTurn(oil, () => 0.99);
      const fireCapOk = ship(oil, 'maryland').oilFireDamage === 0.8
        && ship(oil, 'maryland').fire >= 70
        && ship(oil, 'maryland').damage > 0.8
        && ship(oil, 'maryland').damage < 6;
      // 無関係艦の累計では先行記録が残らず、累計も0へ寄る
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 5; tampered.alertTurn = 2;
      ship(tampered, 'utah').oilFireDamage = 1;
      ship(tampered, 'maryland').oilFireDamage = '2.9';
      tampered.events.oil_fire_spread = { clock: '08:05', title: '重油流出と海面火災' };
      const evidenceOk = phs.validateState(tampered)
        && !tampered.events.oil_fire_spread
        && ship(tampered, 'utah').oilFireDamage === 0
        && ship(tampered, 'maryland').oilFireDamage === 0;
      // 第3波では重油の煙も乾ドック延焼も止まる
      const third = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      third.turn = phs.WAVE3_ENTRY_TURN; third.alertTurn = 2;
      third.thirdWaveLaunched = true; third.thirdWaveDecided = true;
      third.endTurn = phs.WAVE3_END_TURN;
      Object.assign(ship(third, 'oklahoma'), { damage: 120, status: 'sunk' });
      Object.assign(ship(third, 'cassin'), { damage: 100, status: 'disabled', fire: 80 });
      phs.advanceTurn(third, () => 0.99);
      const thirdOk = ship(third, 'maryland').oilFireDamage === 0
        && ship(third, 'pennsylvania').drydockFireDamage === 0;
      // 乾ドック火災20ちょうどでも延焼する（消火前判定）
      const dock = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      dock.turn = 5; dock.alertTurn = 2; ship(dock, 'cassin').fire = 20;
      phs.advanceTurn(dock, () => 0.99);
      const dockOk = ship(dock, 'pennsylvania').drydockFireDamage === 1;
      return earlyOk && futureOk && dupOk && noPostSunk && fireCapOk
        && evidenceOk && thirdOk && dockOk;
    })());
  check('真珠湾被害イベント調整: 重油火災の火災化・二次延焼と上限',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      // 軽損傷だけでは重油火災の発生源にならない
      const light = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      light.turn = 5; light.alertTurn = 2;
      Object.assign(ship(light, 'oklahoma'), { damage: 40, fire: 20 });
      phs.advanceTurn(light, () => 0.99);
      const lightOk = ship(light, 'maryland').oilFireDamage === 0;
      // 重損傷＋火災で発生し、相手艦が火災化して隣接係留へ弱く燃え移る
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 5; st.alertTurn = 2;
      Object.assign(ship(st, 'oklahoma'), { damage: 60, fire: 60 });
      ship(st, 'maryland').fire = 55; // 爆撃で既に燃えている相手艦
      for (let i = 0; i < 8; i++) phs.advanceTurn(st, () => 0.99);
      const spreadOk = ship(st, 'maryland').oilFireDamage > 0
        && ship(st, 'maryland').oilFireDamage <= phs.OIL_FIRE_DAMAGE_CAP
        && (ship(st, 'california').oilFireDamage > 0
          || ship(st, 'tennessee').oilFireDamage > 0)
        && st.log.filter((e) => e.eventId === 'oil_fire_spread').length === 1;
      // 二次延焼は一次より弱く、艦隊全体へは広がらない
      const boundedOk = phs.OIL_FIRE_SECONDARY_PER_TURN < phs.OIL_FIRE_DAMAGE_PER_TURN
        && ship(st, 'nevada').oilFireDamage === 0
        && ship(st, 'utah').oilFireDamage === 0;
      // 改竄値でも例外なく進み、累計は上限内へ寄る
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 5; tampered.alertTurn = 2;
      Object.assign(ship(tampered, 'oklahoma'), { damage: 999, fire: 999, status: 'sunk' });
      ship(tampered, 'maryland').oilFireDamage = 999;
      ship(tampered, 'california').oilFireDamage = 'x';
      const tamperOk = phs.validateState(tampered)
        && ship(tampered, 'maryland').oilFireDamage === phs.OIL_FIRE_DAMAGE_CAP
        && ship(tampered, 'california').oilFireDamage === 0;
      phs.advanceTurn(tampered, () => 0.99);
      // 燃えたまま沈没した艦も二次延焼の火源になり、二次延焼の対象艦も
      // 煙に覆われる（監査2026-12-31）
      const dead = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      dead.turn = 5; dead.alertTurn = 2;
      Object.assign(ship(dead, 'maryland'),
        { damage: 90, fire: 100, status: 'sunk', oilFireDamage: 2 });
      const smokeOk = phs.oilFireActive(dead, ship(dead, 'california')) === true
        && phs.oilFireActive(dead, ship(dead, 'nevada')) === false;
      phs.advanceTurn(dead, () => 0.99);
      const deadSpreadOk = ship(dead, 'california').oilFireDamage > 0
        && ship(dead, 'oklahoma').oilFireDamage > 0;
      return lightOk && spreadOk && boundedOk && tamperOk && smokeOk && deadSpreadOk;
    })());
  // 損傷機突入演出A案（2026-12-31）: 撃墜機のみ・対象別被害・上限・
  // セーブ往復での再発火防止・文面・描画
  check('真珠湾損傷機突入: 艦・飛行場・施設の被害と上限、文面は観測事実のみ',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      const field = (st, id) => st.airfields.find((x) => x.id === id);
      const facility = (st, id) => st.facilities.find((x) => x.id === id);
      const unitOf = (st, role) => st.units.find((u) => u.role === role);
      const foundShip = (st, id) => ({ kind: 'mooring', target: ship(st, id) });
      // 艦: 艦爆が戦艦へ墜落（損傷4・火災+24、浸水なし、追加損失なし）
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 8; st.clock = phs.clockForTurn(8);
      const dive = unitOf(st, 'dive');
      const entry = phs.resolveCrashAttack(st, dive, foundShip(st, 'oklahoma'), 3, () => 0);
      const shipOk = Boolean(entry) && entry.type === 'crash_attack'
        && ship(st, 'oklahoma').damage === 4 && ship(st, 'oklahoma').fire === 24
        && ship(st, 'oklahoma').flooding === 0
        && entry.message === '被弾した九九式艦爆1機がオクラホマへ墜落し、甲板で炎上した'
        && st.stats.crashAttacks === 1 && st.stats.japaneseLost === 0;
      // 撃墜機0では起きず、沈没艦・マップ外飛行場・使用不能施設へも起きない
      const noneOk = phs.resolveCrashAttack(st, dive, foundShip(st, 'nevada'), 0, () => 0) === null
        && (() => { ship(st, 'nevada').status = 'sunk';
          return phs.resolveCrashAttack(st, dive, foundShip(st, 'nevada'), 3, () => 0) === null; })()
        && phs.resolveCrashAttack(st, dive,
          { kind: 'airfield', target: field(st, 'kaneohe') }, 3, () => 0) === null
        && (() => { facility(st, 'oil_storage').status = 'disabled';
          return phs.resolveCrashAttack(st, dive,
            { kind: 'facility', target: facility(st, 'oil_storage') }, 3, () => 0) === null; })()
        && st.stats.crashAttacks === 1;
      // 飛行場: 密集駐機の艦爆は破壊3機・損傷3機・滑走路+4（上限2件目）
      const wheeler = field(st, 'wheeler');
      const parkedBefore = wheeler.parked;
      const dive2 = st.units.filter((u) => u.role === 'dive')[1];
      const fieldEntry = phs.resolveCrashAttack(st, dive2,
        { kind: 'airfield', target: wheeler }, 2, () => 0);
      const fieldOk = Boolean(fieldEntry) && wheeler.destroyed === 3
        && wheeler.damagedAircraft === 3 && wheeler.parked === parkedBefore - 6
        && wheeler.runwayDamage === 4 && st.stats.crashAttacks === 2;
      // 上限到達後は判定自体をしない
      const capOk = phs.resolveCrashAttack(st, dive, foundShip(st, 'california'), 9, () => 0) === null
        && ship(st, 'california').damage === 0;
      // 施設: 燃料タンク群は艦攻で損傷7＋引火で追加10、工廠は局所火災のみ
      const st2 = phs.createState({ seed: 2, skipMidget: true, warningBranch: 'historical' });
      st2.turn = 29; st2.clock = phs.clockForTurn(29);
      const rolls = [0, 0];
      const oilEntry = phs.resolveCrashAttack(st2, unitOf(st2, 'level'),
        { kind: 'facility', target: facility(st2, 'oil_storage') }, 1,
        () => rolls.shift());
      const facilityOk = Boolean(oilEntry)
        && facility(st2, 'oil_storage').damage === 17
        && oilEntry.message.includes('タンク1基が炎上した')
        && Boolean(phs.resolveCrashAttack(st2, unitOf(st2, 'fighter'),
          { kind: 'facility', target: facility(st2, 'drydock_yard') }, 1, () => 0))
        && facility(st2, 'drydock_yard').damage === 3.5;
      // 文面に「特攻」等の語が無く、作戦の記録へ収録される
      const timeline = phs.eventTimeline(st);
      const textOk = st.log.filter((e) => e.type === 'crash_attack')
        .every((e) => !/特攻|玉砕/.test(e.message))
        && timeline.filter((e) => e.eventId === 'crash_attack').length === 2;
      // セーブ往復: 件数が保持され、改竄ログ（3件目・文面偽造）は落ちる
      const saved = JSON.parse(JSON.stringify(st));
      saved.log.push({ type: 'crash_attack', turn: 8, clock: '08:20',
        title: '被弾機の墜落', unitId: dive.id, targetId: 'california',
        targetKind: 'mooring', aircraftKey: 'val_11',
        message: '被弾した九九式艦爆1機がカリフォルニアへ墜落し、甲板で炎上した' });
      saved.stats.crashAttacks = 0; // 件数を消してもログから復元される
      const saveOk = phs.validateState(saved)
        && saved.stats.crashAttacks === 2
        && saved.log.filter((e) => e.type === 'crash_attack').length === 2
        && phs.resolveCrashAttack(saved, dive, foundShip(saved, 'california'), 9, () => 0) === null;
      // 改竄文面の後半差し替え・任意時刻・重複・兵装と合わない対象・
      // 飛行場の静的情報改竄は落とす／正本へ戻す（監査2026-12-31）
      const tamperOk = (() => {
        const t = phs.createState({ seed: 3, skipMidget: true,
          warningBranch: 'historical' });
        t.turn = 8; t.clock = phs.clockForTurn(8);
        const torp = unitOf(t, 'torpedo');
        const diveT = unitOf(t, 'dive');
        t.log.push(
          { type: 'crash_attack', turn: 8, clock: '99:99', title: 'x',
            unitId: diveT.id, targetId: 'oklahoma', targetKind: 'mooring',
            aircraftKey: 'val_11',
            message: '被弾した九九式艦爆1機がオクラホマへ墜落し、任意の文面' },
          { type: 'crash_attack', turn: 8, clock: '08:20', title: 'x',
            unitId: torp.id, targetId: 'wheeler', targetKind: 'airfield',
            aircraftKey: 'kate_12',
            message: '被弾した九七式艦攻1機がホイーラー飛行場の駐機列へ墜落し、周囲が炎上した' },
          { type: 'crash_attack', turn: 8, clock: '00:00', title: 'x',
            unitId: diveT.id, targetId: 'oklahoma', targetKind: 'mooring',
            aircraftKey: 'val_11',
            message: '被弾した九九式艦爆1機がオクラホマへ墜落し、甲板で炎上した' },
          { type: 'crash_attack', turn: 8, clock: '08:20', title: 'x',
            unitId: diveT.id, targetId: 'oklahoma', targetKind: 'mooring',
            aircraftKey: 'val_11',
            message: '被弾した九九式艦爆1機がオクラホマへ墜落し、甲板で炎上した' });
        const kaneohe = field(t, 'kaneohe');
        kaneohe.offMap = false; kaneohe.name = '改竄飛行場';
        kaneohe.lat = 21.36; kaneohe.lon = -157.95;
        if (!phs.validateState(t)) return false;
        const kept = t.log.filter((e) => e.type === 'crash_attack');
        return kept.length === 1 && kept[0].clock === phs.clockForTurn(8)
          && kaneohe.offMap === true && kaneohe.name !== '改竄飛行場'
          && phs.eventTimeline(t)
            .filter((e) => e.eventId === 'crash_attack').length === 1;
      })();
      // 描画: 軌跡と火球が例外なく描け、改竄値でも落ちない
      let arcs = 0;
      const ctx = new Proxy({}, { get: (t, k) => {
        if (k === 'canvas') return {};
        if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
        if (k === 'measureText') return () => ({ width: 10 });
        return (...args) => { if (k === 'arc') arcs++; return undefined; };
      }, set: () => true });
      ph.drawCrashAttacks(ctx, 844, 390, ph.initialView(844, 390, 'air'), 40, {
        crashAttacks: [{ lat: 21.364, lon: -157.953, aircraftKey: 'val_11' },
          { lat: NaN, lon: 0, aircraftKey: 'x' }, null]
      });
      ph.drawCrashAttacks(ctx, 844, 390, ph.initialView(844, 390, 'air'), 40);
      ph.drawCrashAttacks(ctx, 844, 390, ph.initialView(844, 390, 'air'), 40, {
        crashAttacks: [{ lat: 21.364, lon: -157.953, aircraftKey: '__proto__' }]
      });
      const drawOk = arcs > 10;
      return shipOk && noneOk && fieldOk && capOk && facilityOk && textOk
        && saveOk && tamperOk && drawOk;
    })());
  // 全体再監査（2026-12-31）: セーブ往復の密集境界・警報ログ・ハレイワ・
  // モナハン・時刻のみ変更・ネバダ現在位置の当たり判定
  check('真珠湾全体再監査: セーブ往復不変とイベント条件・ネバダ現在位置',
    (() => {
      // 密集駐機: 警報20分後のターン開始（第7ターン）では密集のまま、
      // 次ターン開始では解消済み（ライブ側と一致しセーブ往復で変わらない）
      const denseAt = (turn) => {
        const s = phs.createState({ seed: 1, skipMidget: true,
          warningBranch: 'historical' });
        s.turn = turn; s.clock = phs.clockForTurn(turn); s.alertTurn = 3;
        const saved = JSON.parse(JSON.stringify(s));
        return phs.validateState(saved)
          && saved.airfields.find((a) => a.id === 'wheeler').denseParking;
      };
      const denseOk = denseAt(7) === true && denseAt(8) === false;
      // ハレイワは警報+20分（第7ターン）で発進し、他飛行場は第9ターン
      const hs = phs.createState({ seed: 1, skipMidget: true,
        warningBranch: 'historical' });
      let haleiwaTurn = null;
      let wheelerTurn = null;
      while (!hs.finished) {
        phs.advanceTurn(hs, () => 0.99);
        if (haleiwaTurn == null
          && hs.airfields.find((a) => a.id === 'haleiwa').scrambled > 0) {
          haleiwaTurn = hs.turn;
        }
        if (wheelerTurn == null
          && hs.airfields.find((a) => a.id === 'wheeler').scrambled > 0) {
          wheelerTurn = hs.turn;
        }
      }
      const haleiwaOk = haleiwaTurn === 8 && wheelerTurn === 10
        && Boolean(hs.events.haleiwa_scramble);
      // 現在目標が戦闘不能でも時刻のみ変更は許可、目標変更は拒否
      const os = phs.createState({ seed: 1, skipMidget: true,
        warningBranch: 'historical' });
      const diveU = os.units.find((u) => u.wave === 1 && u.role === 'level'
        && os.ships.some((x) => x.id === u.targetId));
      const sunkTarget = os.ships.find((x) => x.id === diveU.targetId);
      sunkTarget.status = 'sunk';
      const orderOk = phs.issueOrder(os, diveU.id,
        { targetId: diveU.targetId, attackTurn: 5 }).ok === true
        && diveU.attackTurn === 5
        && phs.issueOrder(os, diveU.id, { targetId: sunkTarget.id }).ok === true;
      const otherSunk = os.ships.find((x) => x.id !== diveU.targetId
        && x.kind === 'battleship');
      otherSunk.status = 'sunk';
      const orderNgOk = phs.issueOrder(os, diveU.id,
        { targetId: otherSunk.id }).ok === false;
      // ネバダ現在位置: 出港して南下した位置で当たり、係留位置では当たらない
      const view = ph.initialView(844, 390, 'air');
      const nevada = ph.MOORINGS.find((m) => m.id === 'nevada');
      const moved = { lat: 21.340, lon: -157.961, damage: 0, fire: 0,
        status: 'sortieing' };
      const shipStates = { nevada: ph.coarseShipState(moved) };
      const movedPx = ph.geoToPixel(moved.lat, moved.lon, 844, 390, view);
      const mooredPx = ph.geoToPixel(nevada.lat, nevada.lon, 844, 390, view);
      const nevadaOk = ph.featureAtPixel(movedPx.x, movedPx.y, 844, 390,
        view, 20, { shipStates })?.id === 'nevada'
        && ph.featureAtPixel(mooredPx.x, mooredPx.y, 844, 390,
          view, 0, { shipStates })?.id !== 'nevada';
      return denseOk && haleiwaOk && orderOk && orderNgOk && nevadaOk;
    })());
  // ネオショー大火災と離岸（2026-12-30、被害想定の推し案）
  check('真珠湾ネオショー: 大火災が一度だけ発火し隣接被害・煙・上限が効く',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      const queueRng = (unit, tail) => {
        const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
        let i = 0;
        return () => rolls[i++] ?? 0.99;
      };
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 5; st.clock = phs.clockForTurn(5); st.alertTurn = 3;
      const dive = st.units.find((u) => u.wave === 1 && u.role === 'dive');
      dive.status = 'approaching'; dive.attackTurn = 5; dive.targetId = 'neosho';
      // 1機目が急降下命中→発火ロール成功、残りは外れ
      phs.resolveAttack(st, dive, queueRng(dive, [0.01, 0.01]));
      const fireOk = ship(st, 'neosho').status === 'sunk'
        && ship(st, 'neosho').fire === 100
        && ship(st, 'california').damage >= 4
        && st.log.filter((e) => e.eventId === 'neosho_fire').length === 1
        && phs.NEOSHO_FIRE_BOMB_P === 0.12 && phs.NEOSHO_FIRE_TORPEDO_P === 0.10;
      // 継続被害と累計上限（カリフォルニア6、メリーランド／オクラホマ3）
      for (let i = 0; i < 15 && st.turn < 20; i++) phs.advanceTurn(st, () => 0.99);
      const capOk = ship(st, 'california').neoshoFireDamage === 6
        && ship(st, 'maryland').neoshoFireDamage === 3
        && ship(st, 'oklahoma').neoshoFireDamage === 3
        && st.log.filter((e) => e.eventId === 'neosho_fire').length === 1
        && !st.events.neosho_departure;
      // 煙の照準悪化: 命中閾値0.24と0.24*0.90の間のロールで差が出る
      const mk = (withFire) => {
        const s2 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
        s2.turn = 14; s2.alertTurn = 3;
        if (withFire) s2.events.neosho_fire = { clock: '08:05', title: '給油艦ネオショー大火災' };
        const unit = s2.units.find((u) => u.wave === 2 && u.role === 'dive');
        unit.status = 'approaching'; unit.attackTurn = 14; unit.targetId = 'california';
        const rolls = [...Array(unit.aircraft).fill(0.99), 0.23];
        let i = 0;
        const res = phs.resolveAttack(s2, unit, () => rolls[i++] ?? 0.99);
        return res ? res.hits : -1;
      };
      const smokeOk = phs.NEOSHO_FIRE_ACCURACY_FACTOR === 0.90
        && mk(false) >= 1 && mk(true) === 0;
      // 機銃掃射では発火しない
      const s3 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      s3.turn = 5; s3.alertTurn = 3;
      const fighter = s3.units.find((u) => u.wave === 1 && u.role === 'fighter');
      fighter.status = 'approaching'; fighter.attackTurn = 5; fighter.targetId = 'neosho';
      phs.resolveAttack(s3, fighter, () => 0.01);
      const strafeOk = !s3.events.neosho_fire;
      return fireOk && capOk && smokeOk && strafeOk;
    })());
  check('真珠湾ネオショー: 08:42離岸で目標から外れ、セーブ往復で再発火しない',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = phs.NEOSHO_DEPARTURE_TURN; st.clock = phs.clockForTurn(st.turn);
      st.alertTurn = 3;
      phs.advanceTurn(st, () => 0.99);
      const departedOk = ship(st, 'neosho').status === 'escaped'
        && st.log.filter((e) => e.eventId === 'neosho_departure').length === 1;
      // 離岸後は目標にできず、攻撃も空費になる（既存の目標喪失仕様）
      // 変更期限内のターンに戻して、離脱拒否そのものを証明する
      const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
      dive.status = 'reserve'; dive.targetId = 'california';
      const turnBefore = st.turn; st.turn = 11;
      const orderRes = phs.issueOrder(st, dive.id, { targetId: 'neosho' });
      st.turn = turnBefore;
      const orderOk = orderRes.ok === false && /離脱済み/.test(orderRes.reason || '');
      const saved = JSON.parse(JSON.stringify(st));
      const validSaved = phs.validateState(saved)
        && ship(saved, 'neosho').status === 'escaped'
        && Boolean(saved.events.neosho_departure);
      phs.advanceTurn(saved, () => 0.99);
      const noRefire = saved.log.filter((e) => e.eventId === 'neosho_departure').length === 1;
      // 大破時は離岸しない
      const hurt = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      hurt.turn = phs.NEOSHO_DEPARTURE_TURN; hurt.alertTurn = 3;
      ship(hurt, 'neosho').damage = 40;
      phs.advanceTurn(hurt, () => 0.99);
      const stayOk = ship(hurt, 'neosho').status === 'moored'
        && !hurt.events.neosho_departure;
      // 離岸時刻前の改竄「離脱済み」は係留へ戻り、先行記録は落ちる
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 5; tampered.alertTurn = 3;
      ship(tampered, 'neosho').status = 'escaped';
      tampered.events.neosho_departure = { clock: '08:42', title: 'ネオショー、係留索を切って離岸' };
      tampered.events.neosho_fire = { clock: '08:05', title: '給油艦ネオショー大火災' };
      const tamperOk = phs.validateState(tampered)
        && ship(tampered, 'neosho').status === 'moored'
        && !tampered.events.neosho_departure && !tampered.events.neosho_fire;
      // 地図: 離岸後は係留位置のラベル・当たり判定を残さない
      const phMap = globalThis.SolomonPearlHarborMap;
      const view = phMap.createView({ scale: 6, offsetX: 0, offsetY: 0 });
      const labels = phMap.layoutLabels(900, 700, view,
        { shipStates: { neosho: { departed: 1 } } });
      const mooring = phMap.MOORINGS.find((m) => m.id === 'neosho');
      const mp = phMap.geoToPixel(mooring.lat, mooring.lon, 900, 700, view);
      const hit = phMap.featureAtPixel(mp.x, mp.y, 900, 700, view, 20,
        { departedShipIds: ['neosho'] });
      const mapOk = !labels.some((l) => l.id === 'neosho') && hit?.id !== 'neosho'
        && phMap.coarseShipState(ship(st, 'neosho')).departed === 1;
      return departedOk && orderOk && validSaved && noRefire && stayOk && tamperOk && mapOk;
    })());
  check('真珠湾ネオショー監査: 沈没させた命中でも発火し、改竄の両立状態は戻す',
    (() => {
      const ship = (st, id) => st.ships.find((x) => x.id === id);
      // 徹甲弾は一撃沈没でも発火判定の対象（沈没させた命中自体は対象）
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 5; st.alertTurn = 3;
      const level = st.units.find((u) => u.wave === 1 && u.role === 'level');
      level.status = 'approaching'; level.attackTurn = 5; level.targetId = 'neosho';
      const rolls = [...Array(level.aircraft).fill(0.99), 0.01, 0.01];
      let i = 0;
      phs.resolveAttack(st, level, () => rolls[i++] ?? 0.99);
      const apOk = ship(st, 'neosho').status === 'sunk'
        && Boolean(st.events.neosho_fire)
        && ship(st, 'california').damage >= 4;
      // 大火災＋離脱済みの改竄は沈没へ戻し、累計の先食いも落とす
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 14; tampered.alertTurn = 3;
      Object.assign(ship(tampered, 'neosho'), { status: 'escaped', damage: 60, fire: 100 });
      ship(tampered, 'california').neoshoFireDamage = 6;
      tampered.events.neosho_fire = { clock: '08:05', title: '給油艦ネオショー大火災' };
      tampered.events.neosho_departure = { clock: '08:42', title: 'ネオショー、係留索を切って離岸' };
      const bothOk = phs.validateState(tampered)
        && ship(tampered, 'neosho').status === 'sunk'
        && Boolean(tampered.events.neosho_fire)
        && !tampered.events.neosho_departure;
      const preEat = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      preEat.turn = 5; preEat.alertTurn = 3;
      ship(preEat, 'california').neoshoFireDamage = 6;
      const preEatOk = phs.validateState(preEat)
        && ship(preEat, 'california').neoshoFireDamage === 0
        && !preEat.events.neosho_fire;
      // 第3波では新規発火しない
      const third = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      third.turn = phs.WAVE3_ENTRY_TURN + 1; third.alertTurn = 3;
      third.thirdWaveLaunched = true; third.thirdWaveDecided = true;
      third.endTurn = phs.WAVE3_END_TURN;
      ship(third, 'neosho').damage = 40;
      const dive = third.units.find((u) => u.wave === 2 && u.role === 'dive');
      dive.status = 'approaching'; dive.attackTurn = third.turn; dive.targetId = 'neosho';
      phs.resolveAttack(third, dive, () => 0.01);
      const thirdOk = !third.events.neosho_fire;
      return apOk && bothOk && preEatOk && thirdOk;
    })());
  // オグララ重油大火災（2027-01-02）: 史実では直接命中・火災なし。
  // プレイヤーが直接狙って魚雷・爆弾を命中させた場合だけ発火し、
  // 既定・振り替え・機銃掃射では発火しない
  check('真珠湾オグララ: 直接指定命中で大火災、振り替え・掃射では発火しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    // 全中隊（第1・第2波45中隊）がオグララを目標指定でき、甲標的は不可
    const orderSt = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    const orderOk = orderSt.units.every((u) => {
      const s2 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      return phs.issueOrder(s2, u.id, { targetId: 'oglala' }).ok === true;
    }) && phs.issueMidgetOrder(
      phs.createState({ seed: 1, warningBranch: 'historical' }),
      'jp_midget_1', { targetId: 'oglala' }).ok === false;
    // 雷撃隊を直接指定: 1本目命中→発火ロール成功
    const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    st.turn = 3; st.clock = phs.clockForTurn(3); st.alertTurn = 3;
    const torp = st.units.find((u) => u.id === 'jp_w1_3');
    torp.status = 'approaching'; torp.attackTurn = 3; torp.targetId = 'oglala';
    phs.resolveAttack(st, torp, queueRng(torp, [0.01, 0.01]));
    const og = ship(st, 'oglala'); const he = ship(st, 'helena');
    const coarse = ph.coarseShipState(og);
    const fireOk = og.status === 'sunk' && og.fire >= 85
      && he.damage >= phs.OGLALA_OIL_FIRE_HELENA_IMMEDIATE
      && st.log.filter((e) => e.eventId === 'oglala_oil_fire').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'oglala_oil_fire')
      && phs.oilFireActive(st, og) && phs.oilFireActive(st, he)
      && coarse.flame === 3 && coarse.smoke === 3 && coarse.oil >= 2
      && phs.OGLALA_OIL_FIRE_P.torpedo === 0.28
      && phs.OGLALA_OIL_FIRE_P.level_ap === 0.32
      && phs.OGLALA_OIL_FIRE_P.dive_bomb === 0.22
      && phs.OGLALA_OIL_FIRE_P.level_bomb === 0.18;
    // 継続被害は累計上限で止まり、海面火災だけでヘレナは沈まない
    st.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
    for (let i = 0; i < 20 && st.turn < 24; i++) phs.advanceTurn(st, () => 0.99);
    const capOk = he.oglalaOilFireDamage === phs.OGLALA_OIL_FIRE_HELENA_CAP
      && he.damage <= phs.OGLALA_OIL_FIRE_HELENA_IMMEDIATE
        + phs.OGLALA_OIL_FIRE_HELENA_CAP + 0.001
      && st.log.filter((e) => e.eventId === 'oglala_oil_fire').length === 1;
    // 振り替え命中では発火しない（既定経路の史実骨格を壊さない）
    const rt = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    rt.turn = 3; rt.alertTurn = 3;
    rt.ships.forEach((x) => { if (x.id !== 'oglala') x.status = 'sunk'; });
    const rtTorp = rt.units.find((u) => u.id === 'jp_w1_3');
    rtTorp.status = 'approaching'; rtTorp.attackTurn = 3; rtTorp.targetId = 'oklahoma';
    // 振り替え選択ロール→対空ロール→命中ロール→（発火判定があれば成功する値）
    const rtRolls = [0, ...Array(rtTorp.aircraft).fill(0.99), 0.01, 0.01];
    let ri = 0;
    const rtRes = phs.resolveAttack(rt, rtTorp, () => rtRolls[ri++] ?? 0.99);
    const retargetOk = rtRes.targetId === 'oglala'
      && ship(rt, 'oglala').status === 'sunk'
      && !rt.events.oglala_oil_fire && ship(rt, 'oglala').fire === 0;
    // 機銃掃射の直接指定では発火しない
    const sf = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    sf.turn = 3; sf.alertTurn = 3;
    const fighter = sf.units.find((u) => u.id === 'jp_w1_5');
    fighter.status = 'approaching'; fighter.attackTurn = 3; fighter.targetId = 'oglala';
    phs.resolveAttack(sf, fighter, () => 0.01);
    const strafeOk = !sf.events.oglala_oil_fire
      && ship(sf, 'oglala').damage > 0 && ship(sf, 'oglala').status === 'moored';
    // セーブ: 発火済みは証拠とともに残り、累計の先食いは落とす。
    // 記録本文も往復で残る（文面パターン欠落の回帰。監査2027-01-03）
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved) && Boolean(saved.events.oglala_oil_fire)
      && saved.log.some((e) => e.eventId === 'oglala_oil_fire')
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'oglala_oil_fire')?.message.includes('オグララ');
    const preEat = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    ship(preEat, 'helena').oglalaOilFireDamage = 2.4;
    const preEatOk = phs.validateState(preEat)
      && ship(preEat, 'helena').oglalaOilFireDamage === 0
      && !preEat.events.oglala_oil_fire;
    // ヘレナ事前火災があっても即時上昇は49までで、汎用火災継続損傷との
    // 二重発生で設計上限（即時4＋継続2.4）を超えない（監査2027-01-03）
    const preFire = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    preFire.turn = 3; preFire.clock = phs.clockForTurn(3); preFire.alertTurn = 3;
    ship(preFire, 'helena').fire = 25;
    const pfTorp = preFire.units.find((u) => u.id === 'jp_w1_3');
    pfTorp.status = 'approaching'; pfTorp.attackTurn = 3; pfTorp.targetId = 'oglala';
    phs.resolveAttack(preFire, pfTorp, queueRng(pfTorp, [0.01, 0.01]));
    const preFireImmediateOk = ship(preFire, 'helena').fire <= 49;
    preFire.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
    for (let i = 0; i < 20 && preFire.turn < 24; i++) phs.advanceTurn(preFire, () => 0.99);
    const preFireOk = preFireImmediateOk
      && ship(preFire, 'helena').damage
        <= phs.OGLALA_OIL_FIRE_HELENA_IMMEDIATE
          + phs.OGLALA_OIL_FIRE_HELENA_CAP + 0.001;
    // ヘレナ累計だけの偽造イベントは残らず、累計も落とす（監査2027-01-03）
    const forged = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
    ship(forged, 'helena').oglalaOilFireDamage = 0.1;
    forged.events.oglala_oil_fire = { clock: '07:55', title: 'オグララ重油大火災' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.oglala_oil_fire
      && ship(forged, 'helena').oglalaOilFireDamage === 0;
    return orderOk && fireOk && capOk && retargetOk && strafeOk && savedOk
      && preEatOk && preFireOk && forgedOk;
  })());
  // 軽巡ローリー「転覆寸前」（2027-01-03）: 史実経緯型。魚雷1本目で
  // 転覆寸前、その状態での追加魚雷・爆弾命中で転覆判定（掃射・過剰命中は対象外）
  check('真珠湾ローリー: 魚雷1本で転覆寸前、追加命中で転覆判定、掃射・過剰命中では判定しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    const mk = () => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 3; st.clock = phs.clockForTurn(3); st.alertTurn = 3;
      return st;
    };
    // 雷撃隊を直接指定: 1本目命中で転覆寸前（乱数なし）、2本目で転覆判定成功
    const st = mk();
    const torp = st.units.find((u) => u.id === 'jp_w1_3');
    torp.status = 'approaching'; torp.attackTurn = 3; torp.targetId = 'raleigh';
    phs.resolveAttack(st, torp, queueRng(torp, [0.01, 0.01, 0.01]));
    const ra = ship(st, 'raleigh');
    const capsizeOk = ra.status === 'capsized' && ra.raleighNearCapsize === 2
      && ra.damage >= ra.sinkThreshold
      && st.log.filter((e) => e.eventId === 'raleigh_near_capsize').length === 1
      && st.log.filter((e) => e.eventId === 'raleigh_capsize').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'raleigh_capsize')
      && ph.coarseShipState(ra).combatDisabled === 1
      && ph.coarseShipState(ra).oil >= 2
      && phs.RALEIGH_CAPSIZE_P.torpedo === 0.5
      && phs.RALEIGH_CAPSIZE_P.bomb === 0.35;
    // 1本だけなら転覆寸前で生存し、浸水は注水水準（30）以上
    const one = mk();
    const torp1 = one.units.find((u) => u.id === 'jp_w1_3');
    torp1.status = 'approaching'; torp1.attackTurn = 3; torp1.targetId = 'raleigh';
    phs.resolveAttack(one, torp1, queueRng(torp1, [0.01]));
    const oneOk = ship(one, 'raleigh').status === 'moored'
      && ship(one, 'raleigh').raleighNearCapsize === 1
      && ship(one, 'raleigh').flooding >= phs.RALEIGH_NEAR_CAPSIZE_FLOODING
      && Boolean(one.events.raleigh_near_capsize) && !one.events.raleigh_capsize;
    // 転覆判定に失敗すれば通常の沈没のまま（得点は同じ38点帯）
    const fail = mk();
    const torpF = fail.units.find((u) => u.id === 'jp_w1_3');
    torpF.status = 'approaching'; torpF.attackTurn = 3; torpF.targetId = 'raleigh';
    phs.resolveAttack(fail, torpF, queueRng(torpF, [0.01, 0.01, 0.99]));
    const failOk = ship(fail, 'raleigh').status === 'sunk'
      && !fail.events.raleigh_capsize;
    // 転覆寸前状態への爆弾命中でも判定する（急降下・判定成功）
    const bomb = mk();
    const bra = ship(bomb, 'raleigh');
    bra.torpedoHits = 1; bra.raleighNearCapsize = 1; bra.damage = 43.6; bra.flooding = 30;
    bomb.events.raleigh_near_capsize = { clock: '07:55', title: '軽巡ローリー、転覆寸前' };
    const dive = bomb.units.find((u) => u.wave === 2 && u.role === 'dive');
    dive.status = 'approaching'; dive.attackTurn = 3; dive.targetId = 'raleigh';
    phs.resolveAttack(bomb, dive, queueRng(dive, [0.01, 0.01]));
    const bombOk = bra.status === 'capsized' && Boolean(bomb.events.raleigh_capsize);
    // 機銃掃射では判定せず乱数も消費しない（転覆寸前状態でも）
    const sf = mk();
    const sra = ship(sf, 'raleigh');
    sra.torpedoHits = 1; sra.raleighNearCapsize = 1; sra.damage = 43.6; sra.flooding = 30;
    sf.events.raleigh_near_capsize = { clock: '07:55', title: '軽巡ローリー、転覆寸前' };
    const fighter = sf.units.find((u) => u.id === 'jp_w1_5');
    fighter.status = 'approaching'; fighter.attackTurn = 3; fighter.targetId = 'raleigh';
    let sfRolls = 0;
    phs.resolveAttack(sf, fighter, () => { sfRolls++; return 0.01; });
    const strafeOk = !sf.events.raleigh_capsize && sra.status === 'moored'
      && sfRolls === fighter.initialAircraft * 2;
    // 既に戦闘不能の艦への過剰命中では判定しない
    const dead = mk();
    const dra = ship(dead, 'raleigh');
    dra.torpedoHits = 1; dra.raleighNearCapsize = 1;
    dra.damage = dra.sinkThreshold; dra.status = 'sunk'; dra.flooding = 30;
    dead.events.raleigh_near_capsize = { clock: '07:55', title: '軽巡ローリー、転覆寸前' };
    let deadRolls = 0;
    const deadOk = phs.checkRaleighNearCapsize(dead, dra,
      () => { deadRolls++; return 0.01; }, true, 'torpedo') === null
      && deadRolls === 0 && !dead.events.raleigh_capsize;
    // セーブ: 発火済みは証拠とともに残り、記録本文も往復で残る。
    // 魚雷命中なしの印・偽造イベントは落とす
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved)
      && Boolean(saved.events.raleigh_near_capsize)
      && Boolean(saved.events.raleigh_capsize)
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'raleigh_capsize')?.message.includes('ローリー');
    const forged = mk();
    ship(forged, 'raleigh').raleighNearCapsize = 2;
    ship(forged, 'raleigh').status = 'capsized';
    forged.events.raleigh_near_capsize = { clock: '07:55', title: '軽巡ローリー、転覆寸前' };
    forged.events.raleigh_capsize = { clock: '08:00', title: '軽巡ローリー転覆' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.raleigh_near_capsize && !forged.events.raleigh_capsize
      && ship(forged, 'raleigh').raleighNearCapsize === 0;
    // 魚雷命中数だけ・損傷0の印とイベントは到達不能として落とし、
    // 転覆していない生存状態の転覆成功印（2）は1へ寄せる（監査2027-01-03）
    const forged2 = mk();
    ship(forged2, 'raleigh').torpedoHits = 1;
    ship(forged2, 'raleigh').raleighNearCapsize = 1;
    forged2.events.raleigh_near_capsize = {
      clock: '07:55', title: '軽巡ローリー、転覆寸前' };
    const forged2Ok = phs.validateState(forged2)
      && !forged2.events.raleigh_near_capsize
      && ship(forged2, 'raleigh').raleighNearCapsize === 0;
    const forged3 = mk();
    ship(forged3, 'raleigh').torpedoHits = 1;
    ship(forged3, 'raleigh').raleighNearCapsize = 2;
    ship(forged3, 'raleigh').damage = 43.6;
    ship(forged3, 'raleigh').flooding = 30;
    const forged3Ok = phs.validateState(forged3)
      && ship(forged3, 'raleigh').raleighNearCapsize === 1
      && !forged3.events.raleigh_capsize;
    return capsizeOk && oneOk && failOk && bombOk && strafeOk && deadOk
      && savedOk && forgedOk && forged2Ok && forged3Ok;
  })());
  // 弾薬艦パイロ「船倉誘爆」（2027-01-03）: プレイヤー指定の爆弾直接命中
  // だけ判定し、成功時は大火災→2ターン後に遅延爆発。振り替え・掃射・
  // 過剰命中では判定しない。隣接艦への延焼は付けない
  check('真珠湾パイロ: 指定爆弾命中で遅延誘爆、振り替え・掃射・過剰命中では判定しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    const mk = () => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 14; st.clock = phs.clockForTurn(14); st.alertTurn = 3;
      return st;
    };
    // 第2波急降下を直接指定: 1発目命中→誘爆判定成功。爆発は2ターン後
    const st = mk();
    const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
    dive.status = 'approaching'; dive.attackTurn = 14; dive.targetId = 'pyro';
    phs.resolveAttack(st, dive, queueRng(dive, [0.01, 0.01]));
    const py = ship(st, 'pyro');
    const scheduledOk = py.pyroMagazineDamage === 1
      && py.pyroExplosionTurn === 14 + phs.PYRO_EXPLOSION_DELAY_TURNS
      && py.fire >= 85 && py.status === 'moored' && !st.events.pyro_magazine
      && ph.coarseShipState(py).flame === 3 && ph.coarseShipState(py).smoke === 3
      && phs.PYRO_MAGAZINE_P === 0.2;
    // 予定ターンまで進めると爆発して沈没・火災最大、記録へ収録される。
    // 隣接艦への延焼はない（他艦の損傷はこのイベントでは増えない）
    const othersBefore = st.ships.filter((x) => x.id !== 'pyro')
      .reduce((sum, x) => sum + x.damage, 0);
    st.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
    for (let i = 0; i < 4 && !st.events.pyro_magazine; i++) {
      phs.advanceTurn(st, () => 0.99);
    }
    const othersAfter = st.ships.filter((x) => x.id !== 'pyro')
      .reduce((sum, x) => sum + x.damage, 0);
    const boomOk = py.status === 'sunk' && py.fire === 100
      && py.damage >= py.sinkThreshold && py.pyroExplosionTurn === 0
      && st.log.filter((e) => e.eventId === 'pyro_magazine').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'pyro_magazine')
      && ph.coarseExplosionStates(st.events,
        Number(st.events.pyro_magazine.clock.slice(0, 2)) * 60
        + Number(st.events.pyro_magazine.clock.slice(3))).pyro === 2
      && othersAfter <= othersBefore + 0.001;
    // 振り替え命中では判定しない（乱数も消費しないことは直接判定で確認）
    const rt = mk();
    rt.ships.forEach((x) => { if (x.id !== 'pyro') x.status = 'sunk'; });
    const rtDive = rt.units.find((u) => u.wave === 2 && u.role === 'dive');
    rtDive.status = 'approaching'; rtDive.attackTurn = 14; rtDive.targetId = 'helm';
    const rtRolls = [0, ...Array(rtDive.aircraft).fill(0.99), 0.01, 0.01];
    let ri = 0;
    const rtRes = phs.resolveAttack(rt, rtDive, () => rtRolls[ri++] ?? 0.99);
    const retargetOk = rtRes.targetId === 'pyro'
      && ship(rt, 'pyro').bombHits >= 1
      && ship(rt, 'pyro').pyroMagazineDamage === 0 && !rt.events.pyro_magazine;
    // 機銃掃射・過剰命中では判定せず乱数も消費しない
    const sf = mk();
    let sfRolls = 0;
    const strafeOk = phs.checkPyroMagazine(sf, ship(sf, 'pyro'),
      () => { sfRolls++; return 0.01; }, false, 'strafe', true) === null
      && sfRolls === 0;
    let deadRolls = 0;
    const deadOk = phs.checkPyroMagazine(sf, ship(sf, 'pyro'),
      () => { deadRolls++; return 0.01; }, true, 'dive_bomb', true) === null
      && deadRolls === 0;
    // セーブ: 爆発済みは証拠とともに残り記録本文も往復で残る。
    // 爆発予定は命中・予定ターンがそろう場合だけ保持し、偽造は落とす
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved) && Boolean(saved.events.pyro_magazine)
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'pyro_magazine')?.message.includes('パイロ');
    const pending = mk();
    const ppy = ship(pending, 'pyro');
    ppy.bombHits = 1; ppy.pyroMagazineDamage = 1; ppy.pyroExplosionTurn = 16;
    ppy.fire = 85; ppy.damage = 17.5;
    const pendingOk = phs.validateState(pending)
      && ppy.pyroMagazineDamage === 1 && ppy.pyroExplosionTurn === 16
      && !pending.events.pyro_magazine;
    const forged = mk();
    ship(forged, 'pyro').pyroMagazineDamage = 1;
    ship(forged, 'pyro').pyroExplosionTurn = 16;
    forged.events.pyro_magazine = { clock: '08:55', title: '弾薬艦パイロ船倉誘爆' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.pyro_magazine
      && ship(forged, 'pyro').pyroMagazineDamage === 0
      && ship(forged, 'pyro').pyroExplosionTurn === 0;
    // 爆弾命中直後の小火災へ印だけ書いた予定・遅延範囲外の予定・
    // 爆弾命中なしの爆発済みイベントは落とす（監査2027-01-03）
    const forged2 = mk();
    const fpy = ship(forged2, 'pyro');
    fpy.bombHits = 1; fpy.damage = 17.5; fpy.fire = 14;
    fpy.pyroMagazineDamage = 1; fpy.pyroExplosionTurn = 14;
    const forged2Ok = phs.validateState(forged2)
      && fpy.pyroMagazineDamage === 0 && fpy.pyroExplosionTurn === 0
      && !forged2.events.pyro_magazine;
    const forged3 = mk();
    const fpy3 = ship(forged3, 'pyro');
    fpy3.bombHits = 1; fpy3.damage = 17.5; fpy3.fire = 85;
    fpy3.pyroMagazineDamage = 1; fpy3.pyroExplosionTurn = 27;
    const forged3Ok = phs.validateState(forged3)
      && fpy3.pyroMagazineDamage === 0 && fpy3.pyroExplosionTurn === 0;
    const forged4 = mk();
    const fpy4 = ship(forged4, 'pyro');
    fpy4.pyroMagazineDamage = 1; fpy4.status = 'sunk';
    fpy4.damage = fpy4.sinkThreshold; fpy4.fire = 100;
    forged4.events.pyro_magazine = { clock: '08:55', title: '弾薬艦パイロ船倉誘爆' };
    const forged4Ok = phs.validateState(forged4)
      && !forged4.events.pyro_magazine;
    return scheduledOk && boomOk && retargetOk && strafeOk && deadOk
      && savedOk && pendingOk && forgedOk && forged2Ok && forged3Ok && forged4Ok;
  })());
  // 補給艦キャスター「爆雷ライター誘爆」（2027-01-03）: 時間依存型。
  // ライター横付け中の攻撃開始直後（第4ターンまで）の指定爆弾命中だけ判定し、
  // 移動後・振り替え・掃射・過剰命中では判定しない
  check('真珠湾キャスター: 攻撃開始直後の指定命中で誘爆、移動後・振り替え・掃射では判定しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    const mk = (turn) => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = turn; st.clock = phs.clockForTurn(turn); st.alertTurn = 3;
      return st;
    };
    // 第1波急降下を攻撃開始ターンに直接指定: 1発目命中→誘爆判定成功
    const st = mk(3);
    const dive = st.units.find((u) => u.wave === 1 && u.role === 'dive');
    dive.status = 'approaching'; dive.attackTurn = 3; dive.targetId = 'castor';
    phs.resolveAttack(st, dive, queueRng(dive, [0.01, 0.01]));
    const ca = ship(st, 'castor');
    const boomOk = ca.status === 'sunk' && ca.fire === 100
      && ca.damage >= ca.sinkThreshold && ca.castorLighterDamage === 1
      && st.log.filter((e) => e.eventId === 'castor_lighter_explosion').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'castor_lighter_explosion')
      && ph.coarseShipState(ca).flame === 3 && ph.coarseShipState(ca).smoke === 3
      && ph.coarseExplosionStates(st.events,
        Number(st.events.castor_lighter_explosion.clock.slice(0, 2)) * 60
        + Number(st.events.castor_lighter_explosion.clock.slice(3))).castor === 2
      && phs.CASTOR_LIGHTER_P === 0.25 && phs.CASTOR_LIGHTER_LAST_TURN === 4;
    // ライター移動後（第5ターン以降）は指定命中でも判定せず乱数も消費しない
    const late = mk(phs.CASTOR_LIGHTER_LAST_TURN + 1);
    let lateRolls = 0;
    const lateOk = phs.checkCastorLighter(late, ship(late, 'castor'),
      () => { lateRolls++; return 0.01; }, false, 'dive_bomb', true) === null
      && lateRolls === 0 && !late.events.castor_lighter_explosion;
    // 振り替え命中では判定しない（既定の振り替え被命中で基準を動かさない）
    const rt = mk(3);
    rt.ships.forEach((x) => { if (x.id !== 'castor') x.status = 'sunk'; });
    const rtDive = rt.units.find((u) => u.wave === 1 && u.role === 'dive');
    rtDive.status = 'approaching'; rtDive.attackTurn = 3; rtDive.targetId = 'allen';
    const rtRolls = [0, ...Array(rtDive.aircraft).fill(0.99), 0.01, 0.01];
    let ri = 0;
    const rtRes = phs.resolveAttack(rt, rtDive, () => rtRolls[ri++] ?? 0.99);
    const retargetOk = rtRes.targetId === 'castor'
      && ship(rt, 'castor').bombHits >= 1
      && ship(rt, 'castor').castorLighterDamage === 0
      && !rt.events.castor_lighter_explosion;
    // 機銃掃射・過剰命中・非指定では判定せず乱数も消費しない
    const sf = mk(3);
    let sfRolls = 0;
    const countRng = () => { sfRolls++; return 0.01; };
    const strafeOk = phs.checkCastorLighter(sf, ship(sf, 'castor'),
      countRng, false, 'strafe', true) === null
      && phs.checkCastorLighter(sf, ship(sf, 'castor'),
        countRng, true, 'dive_bomb', true) === null
      && phs.checkCastorLighter(sf, ship(sf, 'castor'),
        countRng, false, 'dive_bomb', false) === null
      && sfRolls === 0;
    // セーブ: 発火済みは証拠とともに残り記録本文も往復で残る。
    // 命中なしの印・偽造イベントは落とす
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved)
      && Boolean(saved.events.castor_lighter_explosion)
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'castor_lighter_explosion')
        ?.message.includes('キャスター');
    const forged = mk(3);
    ship(forged, 'castor').castorLighterDamage = 1;
    forged.events.castor_lighter_explosion = {
      clock: '07:55', title: '補給艦キャスター爆雷ライター誘爆' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.castor_lighter_explosion
      && ship(forged, 'castor').castorLighterDamage === 0;
    // ライター移動後の時刻（09:30）の偽造記録は、証拠がそろっていても
    // 落とす。被害イベントのログ時刻は記録の時刻へ同期する（監査2027-01-03）
    const forged2 = mk(14);
    const fca = ship(forged2, 'castor');
    fca.castorLighterDamage = 1; fca.bombHits = 1;
    fca.status = 'sunk'; fca.damage = fca.sinkThreshold; fca.fire = 100;
    forged2.events.castor_lighter_explosion = {
      clock: '09:30', title: '補給艦キャスター爆雷ライター誘爆' };
    const forged2Ok = phs.validateState(forged2)
      && !forged2.events.castor_lighter_explosion
      && fca.castorLighterDamage === 0;
    const logClock = JSON.parse(JSON.stringify(st));
    logClock.log.find((e) => e.eventId === 'castor_lighter_explosion')
      .clock = '99:99';
    const logClockOk = phs.validateState(logClock)
      && logClock.log.find((e) => e.eventId === 'castor_lighter_explosion')
        .clock === logClock.events.castor_lighter_explosion.clock;
    return boomOk && lateOk && retargetOk && strafeOk && savedOk && forgedOk
      && forged2Ok && logClockOk;
  })());
  // 水上機母艦カーティス「航空ガソリン火災」（2027-01-03）: プレイヤー
  // 指定の魚雷・爆弾直接命中だけ判定し、成功時は大火災＋母艦機能喪失級
  // 損傷（即沈没ではない）とメデューサへの上限付き延焼。振り替え・掃射・
  // 過剰命中では判定しない
  check('真珠湾カーティス: 指定命中で航空ガソリン火災と上限付き延焼、振り替え・掃射では判定しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    const mk = (turn) => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = turn; st.clock = phs.clockForTurn(turn); st.alertTurn = 3;
      return st;
    };
    // 第2波急降下を直接指定: 1発目命中→引火判定成功。即沈没にはならず
    // 大火災＋損傷下限、メデューサへ即時延焼（火災は汎用継続損傷の域未満）
    const st = mk(14);
    const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
    dive.status = 'approaching'; dive.attackTurn = 14; dive.targetId = 'curtiss';
    phs.resolveAttack(st, dive, queueRng(dive, [0.01, 0.01]));
    const cu = ship(st, 'curtiss'); const me = ship(st, 'medusa');
    const fireOk = cu.status === 'moored' && cu.fire >= 85
      && cu.damage === phs.CURTISS_AVGAS_FIRE_DAMAGE_FLOOR
      && cu.damage < cu.sinkThreshold && cu.curtissAvGasFireDamage === 1
      && me.damage === phs.CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE
      && me.fire <= 49 && me.status === 'moored'
      && st.log.filter((e) => e.eventId === 'curtiss_avgas_fire').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'curtiss_avgas_fire')
      && ph.coarseShipState(cu).flame === 3 && ph.coarseShipState(cu).smoke === 3
      && ph.coarseExplosionStates(st.events,
        Number(st.events.curtiss_avgas_fire.clock.slice(0, 2)) * 60
        + Number(st.events.curtiss_avgas_fire.clock.slice(3))).curtiss === 2
      && phs.CURTISS_AVGAS_FIRE_P.torpedo === 0.12
      && phs.CURTISS_AVGAS_FIRE_P.level_ap === 0.2
      && phs.CURTISS_AVGAS_FIRE_P.dive_bomb === 0.18
      && phs.CURTISS_AVGAS_FIRE_P.level_bomb === 0.15;
    // 継続延焼は累計上限で止まり、イベントだけでメデューサは沈まない
    st.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
    for (let i = 0; i < 20 && st.turn < 24; i++) phs.advanceTurn(st, () => 0.99);
    const capOk = me.curtissAvGasFireDamage === phs.CURTISS_AVGAS_FIRE_MEDUSA_CAP
      && me.damage <= phs.CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE
        + phs.CURTISS_AVGAS_FIRE_MEDUSA_CAP + 0.001
      && me.status === 'moored'
      && st.log.filter((e) => e.eventId === 'curtiss_avgas_fire').length === 1;
    // 雷撃の直接指定でも判定する（魚雷12%）
    const tp = mk(3);
    const torp = tp.units.find((u) => u.id === 'jp_w1_3');
    torp.status = 'approaching'; torp.attackTurn = 3; torp.targetId = 'curtiss';
    phs.resolveAttack(tp, torp, queueRng(torp, [0.01, 0.01]));
    const torpOk = Boolean(tp.events.curtiss_avgas_fire)
      && ship(tp, 'curtiss').torpedoHits === 1
      && ship(tp, 'curtiss').fire >= 85;
    // メデューサが沈没閾値直前・事前火災ありでも、延焼は閾値手前で止まり
    // 火災上昇も49まで（汎用火災継続損傷との二重発生で上限を超えない）
    const near = mk(14);
    ship(near, 'medusa').damage = ship(near, 'medusa').sinkThreshold - 1;
    ship(near, 'medusa').fire = 25;
    phs.checkCurtissAvGasFire(near, ship(near, 'curtiss'), () => 0.01,
      false, 'dive_bomb', true);
    const nearOk = ship(near, 'medusa').damage
        === ship(near, 'medusa').sinkThreshold - 1
      && ship(near, 'medusa').status === 'moored'
      && ship(near, 'medusa').fire <= 49;
    // 振り替え命中では判定しない（メデューサからの振り替え）
    const rt = mk(14);
    rt.ships.forEach((x) => { if (x.id !== 'curtiss') x.status = 'sunk'; });
    const rtDive = rt.units.find((u) => u.wave === 2 && u.role === 'dive');
    rtDive.status = 'approaching'; rtDive.attackTurn = 14; rtDive.targetId = 'medusa';
    const rtRolls = [0, ...Array(rtDive.aircraft).fill(0.99), 0.01, 0.01];
    let ri = 0;
    const rtRes = phs.resolveAttack(rt, rtDive, () => rtRolls[ri++] ?? 0.99);
    const retargetOk = rtRes.targetId === 'curtiss'
      && ship(rt, 'curtiss').bombHits >= 1
      && ship(rt, 'curtiss').curtissAvGasFireDamage === 0
      && ship(rt, 'curtiss').fire < 85 && !rt.events.curtiss_avgas_fire;
    // 機銃掃射・過剰命中・非指定では判定せず乱数も消費しない
    const sf = mk(14);
    let sfRolls = 0;
    const countRng = () => { sfRolls++; return 0.01; };
    const strafeOk = phs.checkCurtissAvGasFire(sf, ship(sf, 'curtiss'),
      countRng, false, 'strafe', true) === null
      && phs.checkCurtissAvGasFire(sf, ship(sf, 'curtiss'),
        countRng, true, 'dive_bomb', true) === null
      && phs.checkCurtissAvGasFire(sf, ship(sf, 'curtiss'),
        countRng, false, 'dive_bomb', false) === null
      && sfRolls === 0;
    // セーブ: 発火済みは証拠とともに残り記録本文も往復で残る。
    // 累計の先食い・印と命中だけの偽造・メデューサ累計だけの偽造は落とす
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved)
      && Boolean(saved.events.curtiss_avgas_fire)
      && ship(saved, 'curtiss').curtissAvGasFireDamage === 1
      && ship(saved, 'medusa').curtissAvGasFireDamage
        === phs.CURTISS_AVGAS_FIRE_MEDUSA_CAP
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'curtiss_avgas_fire')
        ?.message.includes('カーティス');
    const preEat = mk(14);
    ship(preEat, 'medusa').curtissAvGasFireDamage = 2.4;
    const preEatOk = phs.validateState(preEat)
      && ship(preEat, 'medusa').curtissAvGasFireDamage === 0
      && !preEat.events.curtiss_avgas_fire;
    const forged = mk(14);
    ship(forged, 'curtiss').curtissAvGasFireDamage = 1;
    ship(forged, 'curtiss').bombHits = 1;
    ship(forged, 'medusa').curtissAvGasFireDamage = 2.4;
    forged.events.curtiss_avgas_fire = {
      clock: '08:55', title: '水上機母艦カーティス航空ガソリン火災' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.curtiss_avgas_fire
      && ship(forged, 'curtiss').curtissAvGasFireDamage === 0
      && ship(forged, 'medusa').curtissAvGasFireDamage === 0;
    return fireOk && capOk && torpOk && nearOk && retargetOk && strafeOk
      && savedOk && preEatOk && forgedOk;
  })());
  // 駆逐艦母艦ドビン「魚雷・弾薬保管区画火災」（2027-01-03）: プレイヤー
  // 指定の爆弾直接命中だけ判定し、成功時は大火災＋母艦機能喪失級損傷
  // （轟沈ではない）と入れ子駆逐艦5隻への上限付き破片・延焼。振り替え・
  // 掃射・魚雷・過剰命中では判定しない
  check('真珠湾ドビン: 指定爆弾命中で保管区画火災と入れ子駆逐艦への上限付き巻き添え、振り替え・掃射では判定しない', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const queueRng = (unit, tail) => {
      const rolls = [...Array(unit.aircraft).fill(0.99), ...tail];
      let i = 0;
      return () => rolls[i++] ?? 0.99;
    };
    const mk = (turn) => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = turn; st.clock = phs.clockForTurn(turn); st.alertTurn = 3;
      return st;
    };
    // 第2波急降下を直接指定: 1発目命中→発火判定成功。轟沈にはならず
    // 大火災＋損傷下限、入れ子駆逐艦5隻へ各艦わずかな即時被害
    // （火災は汎用継続損傷の域未満）
    const st = mk(14);
    const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
    dive.status = 'approaching'; dive.attackTurn = 14; dive.targetId = 'dobbin';
    phs.resolveAttack(st, dive, queueRng(dive, [0.01, 0.01]));
    const dob = ship(st, 'dobbin');
    const nested = phs.DOBBIN_NESTED_DESTROYER_IDS.map((id) => ship(st, id));
    const fireOk = dob.status === 'moored' && dob.fire >= 80
      && dob.damage === phs.DOBBIN_STORAGE_FIRE_DAMAGE_FLOOR
      && dob.damage < dob.sinkThreshold && dob.dobbinStorageFireDamage === 1
      && phs.DOBBIN_NESTED_DESTROYER_IDS.length === 5
      && nested.every((x) => x.damage === phs.DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE
        && x.fire <= 49 && x.status === 'moored')
      && st.log.filter((e) => e.eventId === 'dobbin_storage_fire').length === 1
      && phs.eventTimeline(st).some((e) => e.eventId === 'dobbin_storage_fire')
      && ph.coarseShipState(dob).flame === 3 && ph.coarseShipState(dob).smoke === 3
      && ph.coarseExplosionStates(st.events,
        Number(st.events.dobbin_storage_fire.clock.slice(0, 2)) * 60
        + Number(st.events.dobbin_storage_fire.clock.slice(3))).dobbin === 2
      && phs.DOBBIN_STORAGE_FIRE_P === 0.15;
    // 継続延焼は各艦の累計上限で止まり、イベントだけで駆逐艦は沈まない
    st.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
    for (let i = 0; i < 20 && st.turn < 24; i++) phs.advanceTurn(st, () => 0.99);
    const capOk = nested.every((x) => x.dobbinStorageFireDamage
        === phs.DOBBIN_STORAGE_FIRE_NESTED_CAP
      && x.damage <= phs.DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE
        + phs.DOBBIN_STORAGE_FIRE_NESTED_CAP + 0.001
      && x.status === 'moored')
      && st.log.filter((e) => e.eventId === 'dobbin_storage_fire').length === 1;
    // 入れ子駆逐艦が沈没閾値直前・事前火災ありでも、巻き添えは閾値手前で
    // 止まり火災上昇も49まで。既に戦闘不能の駆逐艦へは被害が入らない
    const near = mk(14);
    ship(near, 'dewey').damage = ship(near, 'dewey').sinkThreshold - 1;
    ship(near, 'dewey').fire = 25;
    ship(near, 'hull').status = 'sunk';
    ship(near, 'hull').damage = ship(near, 'hull').sinkThreshold;
    phs.checkDobbinStorageFire(near, ship(near, 'dobbin'), () => 0.01,
      false, 'dive_bomb', true);
    const nearOk = ship(near, 'dewey').damage
        === ship(near, 'dewey').sinkThreshold - 1
      && ship(near, 'dewey').status === 'moored'
      && ship(near, 'dewey').fire <= 49
      && ship(near, 'hull').damage === ship(near, 'hull').sinkThreshold
      && ship(near, 'phelps').damage === phs.DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE;
    // 振り替え命中では判定しない（入れ子駆逐艦からの振り替え）
    const rt = mk(14);
    rt.ships.forEach((x) => { if (x.id !== 'dobbin') x.status = 'sunk'; });
    const rtDive = rt.units.find((u) => u.wave === 2 && u.role === 'dive');
    rtDive.status = 'approaching'; rtDive.attackTurn = 14; rtDive.targetId = 'dewey';
    const rtRolls = [0, ...Array(rtDive.aircraft).fill(0.99), 0.01, 0.01];
    let ri = 0;
    const rtRes = phs.resolveAttack(rt, rtDive, () => rtRolls[ri++] ?? 0.99);
    const retargetOk = rtRes.targetId === 'dobbin'
      && ship(rt, 'dobbin').bombHits >= 1
      && ship(rt, 'dobbin').dobbinStorageFireDamage === 0
      && ship(rt, 'dobbin').fire < 80 && !rt.events.dobbin_storage_fire;
    // 機銃掃射・魚雷・過剰命中・非指定では判定せず乱数も消費しない
    const sf = mk(14);
    let sfRolls = 0;
    const countRng = () => { sfRolls++; return 0.01; };
    const strafeOk = phs.checkDobbinStorageFire(sf, ship(sf, 'dobbin'),
      countRng, false, 'strafe', true) === null
      && phs.checkDobbinStorageFire(sf, ship(sf, 'dobbin'),
        countRng, false, 'torpedo', true) === null
      && phs.checkDobbinStorageFire(sf, ship(sf, 'dobbin'),
        countRng, true, 'dive_bomb', true) === null
      && phs.checkDobbinStorageFire(sf, ship(sf, 'dobbin'),
        countRng, false, 'dive_bomb', false) === null
      && sfRolls === 0;
    // セーブ: 発火済みは証拠とともに残り記録本文も往復で残る。
    // 累計の先食い・印と命中だけの偽造・入れ子累計だけの偽造は落とす
    const saved = JSON.parse(JSON.stringify(st));
    const savedOk = phs.validateState(saved)
      && Boolean(saved.events.dobbin_storage_fire)
      && ship(saved, 'dobbin').dobbinStorageFireDamage === 1
      && phs.DOBBIN_NESTED_DESTROYER_IDS.every((id) => ship(saved, id)
        .dobbinStorageFireDamage === phs.DOBBIN_STORAGE_FIRE_NESTED_CAP)
      && phs.eventTimeline(saved)
        .find((e) => e.eventId === 'dobbin_storage_fire')
        ?.message.includes('ドビン');
    const preEat = mk(14);
    ship(preEat, 'dewey').dobbinStorageFireDamage = 1.2;
    const preEatOk = phs.validateState(preEat)
      && ship(preEat, 'dewey').dobbinStorageFireDamage === 0
      && !preEat.events.dobbin_storage_fire;
    const forged = mk(14);
    ship(forged, 'dobbin').dobbinStorageFireDamage = 1;
    ship(forged, 'dobbin').bombHits = 1;
    ship(forged, 'dewey').dobbinStorageFireDamage = 1.2;
    forged.events.dobbin_storage_fire = {
      clock: '08:55', title: '駆逐艦母艦ドビン魚雷・弾薬保管区画火災' };
    const forgedOk = phs.validateState(forged)
      && !forged.events.dobbin_storage_fire
      && ship(forged, 'dobbin').dobbinStorageFireDamage === 0
      && ship(forged, 'dewey').dobbinStorageFireDamage === 0;
    return fireOk && capOk && nearOk && retargetOk && strafeOk
      && savedOk && preEatOk && forgedOk;
  })());
  // 第3波で新規発火した大火災の継続延焼（監査2027-01-03）: 朝の火災は
  // 時間跳躍で燃え尽きた扱いのまま、午後に発火したカーティス・ドビン・
  // オグララ（同種）だけ継続被害が入る
  check('真珠湾継続延焼: 第3波の新規発火だけ継続し、朝の火災は時間跳躍で止まる', (() => {
    const ship = (st, id) => st.ships.find((x) => x.id === id);
    const mk = (turn) => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = turn; st.clock = phs.clockForTurn(turn); st.alertTurn = 3;
      st.units.forEach((u) => { u.status = 'returned'; u.ordnanceUsed = true; });
      return st;
    };
    const afternoon = mk(phs.WAVE3_ENTRY_TURN);
    afternoon.thirdWaveDecided = true;
    afternoon.thirdWaveLaunched = true;
    afternoon.endTurn = phs.WAVE3_END_TURN;
    phs.checkCurtissAvGasFire(afternoon, ship(afternoon, 'curtiss'),
      () => 0.01, false, 'dive_bomb', true);
    phs.checkDobbinStorageFire(afternoon, ship(afternoon, 'dobbin'),
      () => 0.01, false, 'dive_bomb', true);
    phs.checkOglalaOilFire(afternoon, ship(afternoon, 'oglala'),
      () => 0.01, false, 'dive_bomb', true);
    const immediateOk = ship(afternoon, 'medusa').damage
        === phs.CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE
      && ship(afternoon, 'dewey').damage
        === phs.DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE
      && ship(afternoon, 'helena').damage
        === phs.OGLALA_OIL_FIRE_HELENA_IMMEDIATE;
    phs.advanceTurn(afternoon, () => 0.99);
    phs.advanceTurn(afternoon, () => 0.99);
    const afternoonOk = immediateOk
      && ship(afternoon, 'medusa').curtissAvGasFireDamage > 0
      && ship(afternoon, 'dewey').dobbinStorageFireDamage > 0
      && ship(afternoon, 'helena').oglalaOilFireDamage > 0
      && phs.oilFireActive(afternoon, ship(afternoon, 'helena'));
    // 朝（第2波）に発火した火災は、第3波へ跳躍した局面では継続しない
    const morning = mk(14);
    phs.checkCurtissAvGasFire(morning, ship(morning, 'curtiss'),
      () => 0.01, false, 'dive_bomb', true);
    morning.turn = phs.WAVE3_ENTRY_TURN;
    morning.clock = phs.clockForTurn(phs.WAVE3_ENTRY_TURN);
    morning.thirdWaveDecided = true;
    morning.thirdWaveLaunched = true;
    morning.endTurn = phs.WAVE3_END_TURN;
    phs.advanceTurn(morning, () => 0.99);
    phs.advanceTurn(morning, () => 0.99);
    const morningOk = ship(morning, 'medusa').curtissAvGasFireDamage === 0
      && ship(morning, 'medusa').damage
        === phs.CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE;
    return afternoonOk && morningOk;
  })());
  // 独自イベント15・16（第3波判断の参謀報告・終了時の作戦の記録。2026-12-30）
  check('真珠湾15・16: 第3波判断文面は粗い段階語で、時系列は発火分のみ時刻順',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = phs.WAVE3_DECISION_START_TURN; st.alertTurn = 3;
      const briefing = phs.thirdWaveBriefing(st);
      const briefingOk = briefing.length === 4
        && briefing[0].includes('米空母の姿は確認されていません')
        && briefing.some((line) => line.includes('燃料と帰路の安全'))
        && !briefing.join('').match(/\d+点|\d+機・損傷|損傷値/);
      // 損害が重い局面では段階語が切り替わる（正確な数値は出さない）
      st.stats.japaneseLost = 60; st.stats.japaneseDamaged = 60;
      const heavyOk = phs.thirdWaveBriefing(st)
        .some((line) => line.includes('自軍の損害は重く'));
      // 時系列: 発火したものだけが代表時刻順に並び、未発火は出ない
      const tl = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      for (let i = 0; i < 40 && !tl.finished; i++) phs.advanceTurn(tl, () => 0.99);
      tl.events.arizona_magazine = { clock: '08:05', title: 'アリゾナ弾薬庫大爆発' };
      tl.log.push({ type: 'damage_event', eventId: 'arizona_magazine',
        clock: '08:05', title: 'アリゾナ弾薬庫大爆発', message: 'アリゾナが大爆発した' });
      tl.log.push({ type: 'third_wave_declined', clock: '09:15',
        message: '第3波は実施しない。機動部隊は離脱を優先する（史実どおり）' });
      const timeline = phs.eventTimeline(tl);
      const ids = timeline.map((e) => e.eventId);
      const timelineOk = ids.includes('kgmb') && ids.includes('tora_signal')
        && ids.includes('arizona_magazine') && ids.includes('third_wave_declined')
        && !ids.includes('shaw_explosion') && !ids.includes('neosho_fire')
        && ids.indexOf('kgmb') < ids.indexOf('tora_signal')
        && ids.indexOf('arizona_magazine') < ids.indexOf('third_wave_declined')
        && timeline.find((e) => e.eventId === 'arizona_magazine').message.includes('大爆発');
      // セーブ往復でも時系列が保たれ、旧セーブ（ログ本文なし）でも壊れない
      const saved = JSON.parse(JSON.stringify(tl));
      const savedOk = phs.validateState(saved)
        && phs.eventTimeline(saved).some((e) => e.eventId === 'kgmb');
      const oldSave = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      oldSave.turn = 27; oldSave.finished = true; delete oldSave.events; oldSave.log = [];
      const oldOk = phs.validateState(oldSave)
        && phs.eventTimeline(oldSave).length > 0
        && phs.eventTimeline(oldSave).every((e) => e.title && e.clock);
      // 純粋関数: 状態を変更しない
      const before = JSON.stringify(tl.events);
      phs.thirdWaveBriefing(tl); phs.eventTimeline(tl);
      const pureOk = JSON.stringify(tl.events) === before;
      return briefingOk && heavyOk && timelineOk && savedOk && oldOk && pureOk;
    })());
  // イベント15・16＋判定イラスト監査（2026-12-31）: 改竄ログ・段階語・窓外
  check('真珠湾15・16監査: ログ専用イベント偽造と本文横取りを落とし、判断材料は決定窓内のみ',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 27; st.finished = true;
      st.log.push({ type: 'opana_warning', clock: '06:59', message: 'FAKE' });
      st.log.push({ type: 'third_wave_launched', clock: '09:15',
        message: '第3波81機の発進を決定。' });
      st.log.push({ type: 'third_wave_declined', clock: '09:15',
        message: '第3波は実施しない。機動部隊は離脱を優先する（史実どおり）' });
      st.log.unshift({ type: 'attack', eventId: 'kgmb', message: 'FAKE KGMB' });
      const saved = JSON.parse(JSON.stringify(st));
      const validOk = phs.validateState(saved);
      const ids = phs.eventTimeline(saved).map((e) => e.eventId);
      const fakeOk = validOk && !ids.includes('opana_warning')
        && !ids.includes('third_wave_launched')
        && !ids.includes('third_wave_declined')
        && !phs.eventTimeline(saved)
          .some((e) => e.message.includes('FAKE'));
      // 判断材料は決定窓外・終了後・決定後では返らない
      const win = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      const outsideOk = phs.thirdWaveBriefing(win).length === 0;
      win.turn = phs.WAVE3_DECISION_START_TURN;
      const insideOk = phs.thirdWaveBriefing(win).length === 4;
      win.thirdWaveDecided = true;
      const decidedOk = phs.thirdWaveBriefing(win).length === 0;
      // 非戦艦4隻沈没では「戦艦列を中心に」と言わない
      const nb = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      nb.turn = phs.WAVE3_DECISION_START_TURN;
      ['vestal', 'utah', 'helena', 'raleigh'].forEach((id) => {
        const ship = nb.ships.find((x) => x.id === id);
        if (ship) ship.status = 'sunk';
      });
      const wordingOk = !phs.thirdWaveBriefing(nb).join('')
        .includes('戦艦列を中心に');
      // プロトタイプ由来キーは拾わない
      const protoOk = phs.eventTimeline(
        { events: { constructor: { clock: '08:00', title: 'X' } }, log: [] }
      ).length === 0;
      return fakeOk && outsideOk && insideOk && decidedOk && wordingOk && protoOk;
    })());
  // 作戦の記録拡充（2027-01-02）: ネバダ出港・座礁・離脱と甲標的個別事象は
  // 実際に起きた分だけ重複なく入り、改竄文面は入らない。所属はUSAAF
  check('真珠湾記録拡充: ネバダ・甲標的個別事象が実績分だけ入りUSAAF表記',
    (() => {
      const st = phs.createState({ seed: 19411207, warningBranch: 'historical' });
      for (let i = 0; i < 80 && !st.finished; i++) phs.advanceTurn(st);
      const tl = phs.eventTimeline(st);
      const ids = tl.map((e) => e.eventId);
      const logTypes = st.log.map((e) => e.type);
      const individual = ['nevada_sortie', 'nevada_grounded', 'nevada_escaped',
        'midget_entered', 'midget_detected', 'midget_torpedo',
        'midget_stranded', 'midget_sunk'];
      // ログにある種別は記録にもあり、無い種別は記録にも無い
      const presenceOk = individual.every((type) =>
        ids.includes(type) === logTypes.includes(type));
      const keys = tl.map((e) => `${e.eventId}|${e.clock}|${e.message}`);
      const noDupOk = new Set(keys).size === keys.length;
      const noTrueValueOk = !tl.some((e) => /損傷\d|HP|hp/.test(e.message));
      // 改竄文面・重複ログは寄せて落とす
      const fake = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      fake.log.push({ type: 'nevada_escaped', clock: '09:00', shipId: 'nevada',
        message: 'ネバダが真珠湾口を抜けて離脱した' });
      fake.log.push({ type: 'nevada_escaped', clock: '09:00', shipId: 'nevada',
        message: 'ネバダが真珠湾口を抜けて離脱した' });
      fake.log.push({ type: 'midget_sunk', clock: '09:05', midgetId: 'midget1',
        message: 'FAKE 甲標的の喪失' });
      // 時刻違いの座礁重複と離脱との矛盾も1件へ寄せる（監査2027-01-03）
      for (const clock of ['08:40', '08:45']) {
        fake.log.push({ type: 'nevada_grounded', clock, shipId: 'nevada',
          message: 'ネバダが損傷のため航路脇へ座礁した' });
      }
      const fakeTl = phs.eventTimeline(fake);
      const fakeOk = fakeTl.filter((e) => e.eventId.startsWith('nevada_')).length === 1
        && !fakeTl.some((e) => e.message.includes('FAKE'));
      // セーブ往復でネバダ離脱ログが保たれる
      const saved = JSON.parse(JSON.stringify(fake));
      const savedOk = phs.validateState(saved)
        && saved.log.some((e) => e.type === 'nevada_escaped');
      // 所属表記: 1941年12月時点は陸軍航空軍（USAAF）
      const map = globalThis.SolomonPearlHarborMap;
      const fields = [...(map.AIRFIELDS || []), ...(map.OFF_MAP_AIRFIELDS || [])];
      const serviceOk = fields.length > 0
        && !fields.some((a) => a.service === 'USAAC')
        && fields.filter((a) => a.service === 'USAAF').length === 4;
      return presenceOk && noDupOk && noTrueValueOk && fakeOk && savedOk && serviceOk;
    })());
  // 攻撃開始07:55寄せ・08:00前対空不可・到着イベント11/12・10/13/14（2026-12-30）
  check('真珠湾攻撃時刻: 第1波攻撃開始は07:55で変更期限は第2ターン、08:00前は警戒なしで対空不可',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      const wave1 = st.units.filter((u) => u.wave === 1);
      const startOk = phs.ATTACK_START_TURN === 3 && phs.clockForTurn(3) === '07:55'
        && wave1.every((u) => u.attackTurn >= 3 && u.attackTurn <= 8)
        && phs.ORDER_DEADLINE_TURNS[1] === 2;
      // 警戒なし: 第3ターン（07:55〜08:00）の攻撃で対空損失なし
      st.turn = 3;
      const unit = wave1.find((u) => u.role === 'torpedo');
      unit.status = 'approaching'; unit.attackTurn = 3;
      const silenced = phs.aaSilenced(st);
      const res = phs.resolveAttack(st, unit, () => 0);
      const noLoss = silenced && res.aaSilenced === true
        && res.japaneseLost === 0 && res.japaneseDamaged === 0;
      // 警報先行（オパナ）: 08:00前でも対空射撃可
      const alerted = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'opana' });
      alerted.turn = 3;
      const unit2 = alerted.units.find((u) => u.wave === 1 && u.role === 'torpedo');
      unit2.status = 'approaching'; unit2.attackTurn = 3;
      const res2 = phs.resolveAttack(alerted, unit2, () => 0);
      const alertedOk = !phs.aaSilenced(alerted) && res2.aaSilenced === false
        && res2.japaneseLost > 0;
      // 08:00以降（第4ターン）は警戒なしでも対空射撃可
      const after = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      after.turn = 4; after.alertTurn = 3;
      const afterOk = !phs.aaSilenced(after);
      return startOk && noLoss && alertedOk && afterOk;
    })());
  check('真珠湾到着イベント: B-17は誤射損傷のみで着陸後ヒッカム駐機へ、SBDは誤射撃墜あり',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      const hickam = st.airfields.find((a) => a.id === 'hickam');
      const parkedBefore = hickam.parked;
      const initialBefore = hickam.initialParked;
      st.turn = 5; st.alertTurn = 3;
      // 全ロール0で誤射損傷が最大化しても撃墜はなく、損傷機は遅延着陸する
      const entry = phs.resolveB17Arrival(st, () => 0);
      const arrivalOk = entry && st.b17Arrival.damaged === 12
        && st.b17Arrival.landed === 0 && hickam.parked === parkedBefore
        && entry.message.includes('撃墜された機はない');
      st.turn = 7;
      phs.advanceTurn(st, () => 0.99);
      const delayedOk = st.b17Arrival.delayedPending === 0
        && st.b17Arrival.landed === 12 && hickam.initialParked === initialBefore + 12;
      const refire = phs.resolveB17Arrival(st, () => 0);
      // SBD先行組: 警戒なし08:00前は誤射なし（日本軍機による喪失はあり得る）
      const sbd = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      sbd.turn = 3;
      phs.resolveSbdGroup(sbd, 'sbd_arrival_early', () => 0);
      const earlyOk = sbd.sbdArrival.lostFriendly === 0
        && sbd.log.find((e) => e.eventId === 'sbd_arrival_early')
          .message.includes('誤射はなかった');
      // SBD本隊: 対空本格化後は誤射撃墜が起きる
      sbd.turn = 7; sbd.alertTurn = 3;
      phs.resolveSbdGroup(sbd, 'sbd_arrival_main', () => 0);
      const mainOk = sbd.sbdArrival.lostFriendly > 0;
      // セーブ往復で再発火しない
      const saved = JSON.parse(JSON.stringify(sbd));
      const saveOk = phs.validateState(saved)
        && phs.resolveSbdGroup(saved, 'sbd_arrival_main', () => 0) === null
        && saved.log.filter((e) => e.eventId === 'sbd_arrival_main').length === 1;
      return arrivalOk && delayedOk && refire === null && earlyOk && mainOk && saveOk;
    })());
  check('真珠湾右パネル統一監査: 到着文面は定性表現・改竄ログの任意文面と生成不可能な数値を落とす',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 7; st.alertTurn = 3;
      const b17 = phs.resolveB17Arrival(st, () => 0);
      const sbdEntry = phs.resolveSbdGroup(st, 'sbd_arrival_main', () => 0);
      const qualitativeOk = b17.message.includes('一部が損傷し')
        && !/\d+機が損傷し/.test(b17.message)
        && !/\d+機が(撃墜された|失われた|着陸した)/.test(sbdEntry.message)
        && !/うち\d+機は損傷/.test(sbdEntry.message);
      // 旧文面（正確な機数入り）のセーブは定性文面へ寄せて残る
      const oldSave = JSON.parse(JSON.stringify(st));
      oldSave.log.find((e) => e.eventId === 'b17_arrival').message =
        '本土から飛来したB-17 12機が、弾薬も積まず丸腰のまま攻撃の最中にヒッカムへ着陸を試みている。'
        + '味方と分からない米軍対空砲火を浴びて3機が損傷し、着陸が遅れている。撃墜された機はない';
      const oldOk = phs.validateState(oldSave)
        && oldSave.log.find((e) => e.eventId === 'b17_arrival')
          .message.includes('一部が損傷し');
      // 定型3種への任意文面差し込み・第3波99999機・生成不可能な攻撃ログ数値
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 10;
      const unit = tampered.units[0];
      tampered.log.push(
        { type: 'target_already_disabled', turn: 5, clock: '08:05',
          unitId: unit.id, targetId: 'arizona',
          message: '第1波 損傷値73・火災88は、目標の任意文面999が既に沈没のため攻撃せず帰還した（弾薬は空費）' },
        { type: 'third_wave_launched', clock: '09:15',
          message: '第3波99999機の発進を決定。帰還機を再武装し、13:00に到達して13:05から燃料タンク群・工廠等を攻撃する' },
        { unitId: unit.id, targetId: 'wheeler', turn: 5, clock: '08:05',
          loadout: 'dive_bomb', aircraft: 9, hits: 9, destroyed: 99,
          japaneseLost: 9, japaneseDamaged: 9, congestion: 1 });
      tampered.thirdWaveLaunched = true; tampered.thirdWaveDecided = true;
      // 座礁・離脱済みのまま沈没水準の損傷は戦闘不能へ寄せる
      const grounded = tampered.ships.find((x) => x.id === 'nevada');
      grounded.status = 'grounded'; grounded.damage = 140;
      const escaped = tampered.ships.find((x) => x.kind === 'destroyer');
      escaped.status = 'escaped'; escaped.damage = 140; escaped.fire = 100;
      const tamperOk = phs.validateState(tampered)
        && !tampered.log.some((e) => e.type === 'target_already_disabled')
        && !tampered.log.some((e) => e.type === 'third_wave_launched')
        && tampered.log.filter((e) => e.unitId === unit.id)
          .every((e) => e.destroyed <= 18
            && e.japaneseLost + e.japaneseDamaged <= e.aircraft
            && e.hits <= e.aircraft - e.japaneseLost);
      const statusOk = ['sunk', 'capsized', 'disabled'].includes(grounded.status)
        && ['sunk', 'capsized', 'disabled'].includes(escaped.status);
      return qualitativeOk && oldOk && tamperOk && statusOk;
    })());
  check('真珠湾イベント10/13/14: ハレイワ発進・モナハン体当たり・酒巻捕虜エピローグ',
    (() => {
      // ハレイワ: 発進機が残ればイベント、破壊済みなら起きない
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      const haleiwa = st.airfields.find((a) => a.id === 'haleiwa');
      haleiwa.scrambled = 4; st.turn = 7;
      const scramble = phs.checkHaleiwaScramble(st);
      const scrambleOk = scramble && scramble.message.includes('テイラー少尉とウェルチ少尉')
        && phs.checkHaleiwaScramble(st) === null;
      const destroyed = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      destroyed.airfields.find((a) => a.id === 'haleiwa').parked = 0;
      const destroyedOk = phs.checkHaleiwaScramble(destroyed) === null;
      // モナハン: 湾内深くの甲標的が08:40以降に残れば体当たりで撃沈
      const mon = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      mon.turn = 12;
      const m = mon.midgets[0];
      m.enteredHarbor = true; m.status = 'inside'; m.lat = 21.36; m.lon = -157.96;
      const ram = phs.checkMonaghanRam(mon, () => 0);
      const ramOk = ram && m.status === 'sunk'
        && ram.message.includes('モナハンが体当たり')
        && phs.checkMonaghanRam(mon, () => 0) === null;
      const shallow = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      shallow.turn = 12;
      shallow.midgets[0].enteredHarbor = false;
      shallow.midgets[0].lat = 21.30;
      const shallowOk = phs.checkMonaghanRam(shallow, () => 0) === null;
      // 酒巻: 座礁した甲標的がある場合だけ終了後エピローグ
      const epi = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      epi.midgets[4].status = 'stranded'; // 伊24甲標的
      const notYet = phs.checkSakamakiCapture(epi) === null;
      epi.finished = true; epi.turn = phs.FULL_TURNS;
      const capture = phs.checkSakamakiCapture(epi);
      const captureOk = notYet && capture
        && capture.message.includes('酒巻和男少尉')
        && phs.checkSakamakiCapture(epi) === null;
      const noStrand = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      noStrand.finished = true; noStrand.turn = phs.FULL_TURNS;
      const noStrandOk = phs.checkSakamakiCapture(noStrand) === null;
      return scrambleOk && destroyedOk && ramOk && shallowOk && captureOk && noStrandOk;
    })());
  check('真珠湾監査: 変更期限内の命令・到着イベントのセーブ境界・モナハン健在・合計上限',
    (() => {
      // 第1波は第2ターン（変更期限）でも命令変更できる
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      phs.advanceTurn(st, () => 0.99); // 第2ターンへ
      const unit = st.units.find((u) => u.wave === 1 && u.role === 'torpedo');
      const orderOk = st.turn === 2 && unit.status === 'reserve'
        && phs.issueOrder(st, unit.id, { targetId: 'oklahoma' }).ok === true;
      // 到着イベント解決ターン開始時点のセーブ／ロードで消えない
      const b17 = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      b17.turn = 5; b17.alertTurn = 3;
      const b17Saved = JSON.parse(JSON.stringify(b17));
      const b17LoadOk = phs.validateState(b17Saved)
        && !b17Saved.events.b17_arrival && b17Saved.b17Arrival === null;
      phs.advanceTurn(b17Saved, () => 0.99);
      const b17FireOk = Boolean(b17Saved.events.b17_arrival)
        && b17Saved.b17Arrival.landed + b17Saved.b17Arrival.delayedPending === 12;
      // 改竄した到着記録の合計は12機を超えない
      const tampered = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      tampered.turn = 8; tampered.alertTurn = 3;
      tampered.b17Arrival = { damaged: 12, delayedPending: 12, landed: 12 };
      const tamperOk = phs.validateState(tampered)
        && tampered.b17Arrival.landed + tampered.b17Arrival.delayedPending <= 12;
      // 沈んだモナハンは体当たりしない
      const mon = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      mon.turn = 12;
      const mship = mon.ships.find((x) => x.id === 'monaghan');
      mship.status = 'sunk'; mship.damage = mship.sinkThreshold;
      mon.midgets[0].enteredHarbor = true; mon.midgets[0].status = 'inside';
      mon.midgets[0].lat = 21.36;
      const monOk = phs.checkMonaghanRam(mon, () => 0) === null
        && mship.name === 'モナハン';
      // 伊24以外・時間跳躍で座礁した甲標的では酒巻エピローグは出ない
      const epi = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      epi.finished = true; epi.turn = phs.FULL_TURNS;
      epi.midgets[0].status = 'stranded';
      epi.midgets[4].status = 'stranded'; epi.midgets[4].jumpStranded = true;
      const epiOk = phs.checkSakamakiCapture(epi) === null;
      return orderOk && b17LoadOk && b17FireOk && tamperOk && monOk && epiOk;
    })());
  check('真珠湾残課題: 第3波は決定時刻内だけ選べ、実施時は13:00攻撃へ延長される',
    (() => {
      const early = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      const earlyRes = phs.decideThirdWave(early, true);
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.turn = 18;
      const res = phs.decideThirdWave(st, true);
      const again = phs.decideThirdWave(st, false);
      const wave3 = st.units.filter((u) => u.wave === 3);
      let guard = 0;
      while (!st.finished && guard++ < 60) phs.advanceTurn(st, () => 0.99);
      const saved = JSON.parse(JSON.stringify(st));
      return earlyRes.ok === false && res.ok && res.aircraft > 0 && again.ok === false
        && wave3.length > 0 && wave3.every((u) => u.loadout !== 'torpedo' && u.loadout !== 'level_ap')
        && st.finished && st.clock === '13:30' && st.endTurn === phs.WAVE3_END_TURN
        && phs.clockForTurn(phs.WAVE3_ENTRY_TURN) === '13:00'
        && phs.validateState(saved) === true;
    })());
  check('真珠湾残課題: ネバダは航路経由で低速移動し損傷時は座礁する',
    (() => {
      const st = phs.createState({ seed: 1, skipMidget: true, warningBranch: 'historical' });
      st.alertTurn = 1; st.turn = 12;
      phs.advanceTurn(st, () => 0.99);
      const nev = st.ships.find((x) => x.id === 'nevada');
      const moving = nev.status === 'sortieing' && nev.speedKt <= 1 && nev.lat < 21.3672;
      nev.damage = 20;
      let guard = 0;
      while (nev.status === 'sortieing' && guard++ < 30) phs.advanceTurn(st, () => 0);
      return moving && nev.status === 'grounded';
    })());
  check('真珠湾次段階: ネバダ出港は即応度不足では不可、二重係留艦は常時不可',
    (() => {
      const st2 = phs.createState();
      const early = phs.orderSortie(st2, 'nevada').ok === false;
      const inner = phs.orderSortie(st2, 'maryland').ok === false;
      st2.alertTurn = 1; st2.turn = 20;
      return early && inner && phs.orderSortie(st2, 'nevada').ok === true;
    })());
  // ブラッシュアップ（2026-12-30）: 推し案A＋主力艦以外も攻撃可能
  check('真珠湾ブラッシュアップ: 駆逐艦・潜水艦・補助艦など96隻中95隻が攻撃可能で得点は艦種別に低め', (() => {
    const st = phs.createState({ seed: 1, warningBranch: 'historical' });
    const kinds = {};
    st.ships.forEach((x) => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
    const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
    const torp = st.units.find((u) => u.role === 'torpedo');
    const ordersOk = ['dewey', 'tautog', 'oglala', 'neosho', 'dobbin', 'bobolink']
      .every((id) => phs.issueOrder(st, dive.id, { targetId: id }).ok === true);
    const torpOk = phs.issueOrder(st, torp.id, { targetId: 'oglala' }).ok === true
      && phs.issueOrder(st, torp.id, { targetId: 'dewey' }).ok === false;
    const midgetOk = phs.issueMidgetOrder(st, 'jp_midget_1', { targetId: 'oglala' }).ok === false
      && phs.MIDGET_TARGET_IDS.length === 8;
    const sunkScore = (id) => {
      const x = phs.createState({ skipMidget: true });
      x.ships.find((y) => y.id === id).status = 'sunk';
      return phs.judge(x).breakdown.shipScore;
    };
    return st.ships.length === 96 && kinds.destroyer === 29 && kinds.submarine === 4
      && kinds.minelayer === 13 && kinds.minesweeper === 10 && kinds.oiler === 2
      && st.ships.find((x) => x.id === 'solace').nonTarget === true
      && !st.ships.some((x) => x.id === 'ward')
      && ordersOk && torpOk && midgetOk
      && sunkScore('arizona') === 100 && sunkScore('dewey') === 8
      && sunkScore('tautog') === 7 && sunkScore('neosho') === 20
      && st.ships.find((x) => x.id === 'neosho').name === 'ネオショー'
      && ph.MOORINGS.every((m) => (m.id === 'swan' ? ph.isLand(m.lat, m.lon) : !ph.isLand(m.lat, m.lon)));
  })());
  check('真珠湾ブラッシュアップ: 入り江名・位置図凡例・字間表記が出て旧セーブは追加艦を補って読める', (() => {
    const texts = [];
    const ctxB = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left',
      textBaseline: 'middle', save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, stroke() {}, fill() {}, fillRect() {}, strokeRect() {},
      translate() {}, rotate() {}, rect() {}, arc() {}, ellipse() {}, clip() {},
      setLineDash() {}, createLinearGradient: () => ({ addColorStop() {} }),
      strokeText() {}, fillText: (t) => texts.push(String(t)) };
    ph.drawMap(ctxB, 900, 700, { view: ph.createView() });
    const airLabels = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    const oldSave = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    oldSave.ships = oldSave.ships.slice(0, 24);
    const migrated = phs.validateState(oldSave) === true && oldSave.ships.length === 96;
    const dupSave = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    dupSave.ships[1] = { ...dupSave.ships[0] };
    return texts.includes('P E A R L   H A R B O R')
      && texts.includes('オアフ島・真珠湾') && texts.includes('小型・補助艦')
      && airLabels.some((l) => l.kind === 'feature' && ['west_loch', 'middle_loch', 'east_loch', 'southeast_loch'].includes(l.id))
      && migrated && phs.validateState(dupSave) === false;
  })());
  // ブラッシュアップ監査回帰（2026-12-30）: 係留区域・魚雷可否・セーブ移行の堅牢化
  check('真珠湾ブラッシュアップ監査: タンジャーはキャリア・ロウ側、入れ子・岸壁は魚雷不可、破損セーブは復活しない', (() => {
    const tangier = ph.MOORINGS.find((m) => m.id === 'tangier');
    const utah = ph.MOORINGS.find((m) => m.id === 'utah');
    const torpIds = ph.MOORINGS.filter((m) => m.torpedoReachable).map((m) => m.id);
    const zeroSave = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    zeroSave.ships = [];
    const tamperSave = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    const dewey = tamperSave.ships.find((x) => x.id === 'dewey');
    dewey.kind = 'battleship'; dewey.torpedoReachable = true; dewey.status = 'sunk';
    tamperSave.stats.midgetTorpedoHits = 100000;
    const tamperOk = phs.validateState(tamperSave) === true
      && dewey.kind === 'destroyer' && dewey.torpedoReachable === false
      && tamperSave.stats.midgetTorpedoHits === 10;
    const airLabels = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    const selectedBad = ph.MOORINGS.filter((m) => {
      const labels = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'),
        { selectedId: m.id });
      const sel = labels.find((l) => l.id === m.id);
      return !sel || labels.some((l) => l.id !== m.id
        && l.rect.x < sel.rect.x + sel.rect.w && sel.rect.x < l.rect.x + l.rect.w
        && l.rect.y < sel.rect.y + sel.rect.h && sel.rect.y < l.rect.y + l.rect.h);
    }).length;
    return tangier.lon < utah.lon
      && !torpIds.includes('monaghan') && !torpIds.includes('argonne')
      && torpIds.includes('tangier') && torpIds.includes('curtiss')
      && ph.MOORINGS.every((m) => (m.id === 'swan' ? ph.isLand(m.lat, m.lon) : !ph.isLand(m.lat, m.lon)))
      && phs.validateState(zeroSave) === false && tamperOk
      && airLabels.filter((l) => l.id.includes('loch')).length >= 3
      && !airLabels.some((l) => l.id === 'pearl_harbor')
      && selectedBad === 0;
  })());
  // 在泊艦艇C案（2026-12-31）: 不足31隻追加で96隻、ソレースは攻撃対象外の
  // 表示艦、スワンはマリン鉄道上。追加艦は全て魚雷不可・甲標的目標8隻不変
  check('真珠湾C案: 96隻中95隻攻撃可能・ソレース除外・スワン陸上・魚雷可13隻', (() => {
    const st = phs.createState({ seed: 1, warningBranch: 'historical' });
    const added = ph.MOORINGS.slice(65);
    const solace = st.ships.find((x) => x.id === 'solace');
    const swan = st.ships.find((x) => x.id === 'swan');
    const dive = st.units.find((u) => u.wave === 2 && u.role === 'dive');
    const torp = st.units.find((u) => u.role === 'torpedo');
    const order = phs.issueOrder(st, dive.id, { targetId: 'solace' });
    const cong = phs.plannedCongestion(st, dive, 'solace', dive.attackTurn);
    const retargetOk = st.ships.every((origin) =>
      !phs.retargetCandidates(st, dive, origin).some((x) => x.id === 'solace'));
    const bishop = ['cockatoo', 'crossbill', 'condor', 'reedbird'];
    const bishopRetargetOk = st.ships.every((origin) => bishop.includes(origin.id)
      || !phs.retargetCandidates(st, dive, origin).some((x) => bishop.includes(x.id)));
    const judgeDelta = (() => {
      const a = phs.createState({ skipMidget: true });
      const b = phs.createState({ skipMidget: true });
      const s2 = b.ships.find((x) => x.id === 'solace');
      s2.status = 'sunk'; s2.damage = 100;
      return phs.judge(b).score - phs.judge(a).score;
    })();
    const coarse = ph.coarseShipState({ ...solace, damage: 100, fire: 100,
      flooding: 100, torpedoHits: 3, maxHp: solace.maxHp });
    const swanCoarse = ph.coarseShipState({ ...swan, damage: 100, fire: 100,
      flooding: 100, torpedoHits: 3, maxHp: swan.maxHp });
    // 横画面5サイズ・両フェーズ初期表示でビショップ・ポイント4隻が画面内
    const bishopIn = [[484, 350], [448, 320], [414, 320], [374, 335], [318, 280]]
      .every(([w, h]) => ['air', 'midget'].every((phase) => {
        const view = ph.initialView(w, h, phase);
        return bishop.every((id) => {
          const m = ph.MOORINGS.find((x) => x.id === id);
          const p = ph.geoToPixel(m.lat, m.lon, w, h, view);
          return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
        });
      }));
    return ph.MOORINGS.length === 96 && added.length === 31
      && ph.MOORINGS[64].id === 'sacramento' && added[0].id === 'schley'
      && added[added.length - 1].id === 'sumner'
      && st.ships.filter((x) => !x.nonTarget).length === 95
      && st.ships.filter((x) => x.nonTarget).map((x) => x.id).join(',') === 'solace'
      && added.every((m) => m.torpedoReachable === false)
      && ph.MOORINGS.filter((m) => m.torpedoReachable).length === 13
      && phs.MIDGET_TARGET_IDS.length === 8
      && added.filter((m) => m.catalogKey).length === 14
      && added.filter((m) => !m.catalogKey).length === 17
      && solace.aa === 0 && order.ok === false
      && order.reason === '病院船のため攻撃対象外です'
      && phs.issueMidgetOrder(st, 'jp_midget_1', { targetId: 'solace' }).ok === false
      && phs.issueOrder(st, torp.id, { targetId: 'swan' }).ok === false
      && cong.sameTarget === 0 && cong.sameTurn === 0 && cong.effect === 1
      && retargetOk && bishopRetargetOk && judgeDelta === 0
      && phs.resolveCrashAttack(st, dive,
        { kind: 'mooring', target: solace }, 9, () => 0) === null
      && phs.oilFireActive(st, solace) === false
      && phs.oilFireActive(st, swan) === false
      && coarse.smoke === 0 && coarse.oil === 0 && coarse.flame === 0
      && swanCoarse.oil === 0 && swanCoarse.smoke === 3
      && ph.MOORINGS.find((m) => m.id === 'solace').labelName === 'ソレース（対象外）'
      && bishopIn;
  })());
  check('真珠湾C案: 旧65隻セーブ補完とソレース改竄の無効化', (() => {
    const old65 = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    old65.ships = old65.ships.slice(0, 65);
    const migrated = phs.validateState(old65) === true
      && old65.ships.length === 96
      && old65.ships.slice(65).every((x) => x.damage === 0 && x.status === 'moored');
    const tamper = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    const solace = tamper.ships.find((x) => x.id === 'solace');
    solace.nonTarget = false; solace.aa = 99; solace.damage = 100;
    solace.fire = 100; solace.status = 'sunk'; solace.catalogKey = 'yamato_bb';
    const swan = tamper.ships.find((x) => x.id === 'swan');
    swan.onMarineRailway = false; swan.flooding = 80; swan.oilFireDamage = 50;
    tamper.units[0].targetId = 'solace';
    const ok = phs.validateState(tamper) === true;
    return migrated && ok
      && solace.nonTarget === true && solace.aa === 0 && solace.damage === 0
      && solace.fire === 0 && solace.status === 'moored'
      && solace.catalogKey === null
      && swan.onMarineRailway === true && swan.flooding === 0
      && swan.oilFireDamage === 0
      && tamper.units[0].targetId !== 'solace';
  })());
  // C案監査回帰（2026-12-31）: 艦級接続是正・整備中対空・小型艦の
  // 対空/得点・甲標的解決ガード・スワン状態正規化・summary除外
  check('真珠湾C案監査: 艦級是正/整備中対空/小型艦得点/甲標的ガード/改竄正規化', (() => {
    const byId = Object.fromEntries(ph.MOORINGS.map((m) => [m.id, m]));
    const st = phs.createState({ seed: 3, warningBranch: 'historical' });
    const ship = (id) => st.ships.find((x) => x.id === id);
    const sunkScore = (id) => {
      const x = phs.createState({ skipMidget: true });
      x.ships.find((y) => y.id === id).status = 'sunk';
      return phs.judge(x).breakdown.shipScore;
    };
    // 甲標的をソレース位置・目標に直接置いても命中・得点が付かない
    const mg = phs.createState({ seed: 5, warningBranch: 'historical' });
    const boat = mg.midgets[0];
    const solace = mg.ships.find((x) => x.id === 'solace');
    boat.lat = solace.lat; boat.lon = solace.lon;
    boat.targetId = 'solace'; boat.status = 'inside'; boat.enteredHarbor = true;
    boat.battery = 99; boat.torpedoes = 2; boat.stance = 'hold';
    phs.advanceTurn(mg);
    const midgetGuardOk = mg.stats.midgetTorpedoHits === 0
      && solace.damage === 0 && boat.torpedoes === 2;
    const tamper = JSON.parse(JSON.stringify(phs.createState({ seed: 9 })));
    const swan = tamper.ships.find((x) => x.id === 'swan');
    swan.status = 'sortieing';
    const swanOk = phs.validateState(tamper) === true && swan.status === 'moored';
    const sum = (() => {
      const x = phs.createState({ skipMidget: true });
      x.ships.find((y) => y.id === 'solace').status = 'sunk';
      return phs.summary(x).ships;
    })();
    return byId.schley.catalogKey === 'wickes_dd'
      && byId.cummings.catalogKey === 'mahan_dd'
      && byId.montgomery.catalogKey === 'gamble_dm'
      && ['schley', 'preble', 'sicard', 'pruitt', 'grebe', 'ontario']
        .every((id) => ship(id).aa === 0.03)
      && ship('cockatoo').aa === 0.05 && ship('avocet').aa === 0.22
      && ship('hulbert').aa === 0.15 && ship('widgeon').aa === 0.08
      && sunkScore('cockatoo') === 3 && sunkScore('avocet') === 6
      && sunkScore('hulbert') === 8 && sunkScore('ontario') === 6
      && byId.helm.lon < -157.97 && byId.turkey.lat > byId.bobolink.lat
      && byId.vireo.lat > byId.turkey.lat
      && byId.trever.lat > byId.wasmuth.lat && byId.wasmuth.lat > byId.zane.lat
      && midgetGuardOk && swanOk
      && !sum.sunkOrCapsized.includes('solace');
  })());
  // ディテールアップ5a〜5c回帰（2026-12-30）: LOD4段階・縦画面縮小位置図・
  // 拡大時に細部（ブイ・甲板・機種シルエット等）の描画量が増える
  check('真珠湾ディテールアップ: LOD4段階と縦画面位置図、拡大で細部が増える', (() => {
    const lodOk = ph.lodDetail(20) === 0 && ph.lodDetail(28) === 1
      && ph.lodDetail(70) === 2 && ph.lodDetail(140) === 3
      && ph.lodDetail(300) === 3;
    const portrait = ph.insetLegendRect(390, 354, 25);
    const insetOk = portrait && portrait.compact === true
      && portrait.x + portrait.w <= 390 && portrait.y + portrait.h <= 354
      && ph.insetLegendRect(390, 354, 45) === null
      && ph.insetLegendRect(900, 700, 37).compact === false;
    const drawCount = (view, w, h) => {
      let n = 0; const texts = [];
      const bump = () => { n++; };
      const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
        textAlign: 'left', textBaseline: 'middle', lineCap: '',
        save() {}, restore() {}, beginPath: bump, closePath() {},
        moveTo() {}, lineTo() {}, stroke: bump, fill: bump,
        fillRect: bump, strokeRect() {}, translate() {}, rotate() {},
        rect() {}, arc: bump, ellipse: bump, clip() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeText() {}, fillText: (t) => texts.push(String(t)) };
      ph.drawMap(ctx, w, h, { view });
      return { n, texts };
    };
    const initial = drawCount(ph.initialView(390, 354, 'air'), 390, 354);
    const zoomed = drawCount({ scale: 4, offsetX: 0, offsetY: 0 }, 900, 700);
    const overall = drawCount(ph.createView(), 900, 700);
    // 縦画面初期表示でも位置図・凡例が出る
    const portraitInset = initial.texts.includes('オアフ島・真珠湾');
    // 拡大（140px/nm級）では細部の描画量が全体表示より明確に増える
    const detailGrows = zoomed.n > overall.n * 1.3;
    // ラベル重なりが初期表示で増えていない（位置図予約込み）
    const labels = ph.layoutLabels(390, 354, ph.initialView(390, 354, 'air'));
    let overlaps = 0;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i].rect; const b = labels[j].rect;
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps++;
      }
    }
    return lodOk && insetOk && portraitInset && detailGrows && overlaps === 0
      && ph.MOORINGS.length === 96
      && ph.MOORINGS.every((m) => (m.id === 'swan' ? ph.isLand(m.lat, m.lon) : !ph.isLand(m.lat, m.lon)));
  })());
  // ディテールアップ監査回帰（2026-12-30）: 航路が陸上を通らない、
  // 当たり判定が艦種スケールと一致、凡例に模式注記、序盤チップ込み重なり上限
  check('真珠湾ディテールアップ監査: 航路水側・当たり判定・模式注記', (() => {
    let channelLand = 0;
    for (const line of ph.CHANNEL_LINES) {
      for (let i = 0; i < line.length - 1; i++) {
        for (let t = 0; t <= 50; t++) {
          const lat = line[i][0] + ((line[i + 1][0] - line[i][0]) * t) / 50;
          const lon = line[i][1] + ((line[i + 1][1] - line[i][1]) * t) / 50;
          if (ph.isLand(lat, lon)) channelLand++;
        }
      }
    }
    // 駆逐艦の描画半長より十分離れた艦尾方向の点は同艦に吸われない
    const dd = ph.MOORINGS.find((m) => m.kind === 'destroyer');
    const view = { scale: 12, offsetX: 0, offsetY: 0 };
    const p = ph.geoToPixel(dd.lat, dd.lon, 900, 700, view);
    const rad = ((dd.headingDeg - 90) * Math.PI) / 180;
    const hit = ph.featureAtPixel(p.x - Math.cos(rad) * 42,
      p.y - Math.sin(rad) * 42, 900, 700, view, 20);
    const texts = [];
    const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
      textAlign: 'left', textBaseline: 'middle', lineCap: '',
      save() {}, restore() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, stroke() {}, fill() {},
      fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
      rect() {}, arc() {}, ellipse() {}, clip() {}, setLineDash() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      strokeText() {}, fillText: (t) => texts.push(String(t)) };
    ph.drawMap(ctx, 390, 354, { view: ph.initialView(390, 354, 'air') });
    const chips = [{ x: 69.6, y: 8, w: 122.4, h: 22 },
      { x: 198, y: 8, w: 122.4, h: 22 }];
    const countOverlaps = (labels) => {
      let n = 0;
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i].rect; const b = labels[j].rect;
          if (a.x < b.x + b.w && b.x < a.x + a.w
            && a.y < b.y + b.h && b.y < a.y + a.h) n++;
        }
      }
      return n;
    };
    const midgetView = ph.initialView(390, 354, 'midget');
    const midgetOverlaps = countOverlaps(ph.layoutLabels(390, 354, midgetView,
      { labelObstacles: chips }));
    let sweepBad = 0;
    for (const m of ph.MOORINGS) {
      if (countOverlaps(ph.layoutLabels(390, 354, midgetView,
        { selectedId: m.id, labelObstacles: chips })) > 0) sweepBad++;
    }
    return channelLand === 0 && (!hit || hit.id !== dd.id)
      && !texts.includes('航路・鉄道・機影は模式') // 項目12で注記はwikiへ
      && midgetOverlaps <= 1 && sweepBad <= 2;
  })());
  // ディテールアップ5d回帰（2026-12-30）: 時刻の光・粗い煙/油膜・
  // 序盤に対空砲火なし・凡例の演出注記・描画例外なし
  check('真珠湾5d: 光の単調性と粗化、序盤に対空砲火なし、演出注記', (() => {
    const dawn = ph.lightAtMinute(360);
    const sunrise = ph.lightAtMinute(390);
    const morning = ph.lightAtMinute(465);
    const noon = ph.lightAtMinute(780);
    const lightOk = dawn.dim > sunrise.dim && sunrise.dim > morning.dim
      && morning.dim > noon.dim && noon.dim === 0
      && dawn.dim <= 0.17 && sunrise.warm > morning.warm
      && dawn.azimuthDeg >= 110 && dawn.azimuthDeg <= 116
      && noon.azimuthDeg >= 195 && noon.azimuthDeg <= 207
      && ph.lightAtMinute(NaN).minute === 465
      && ph.lightAtMinute(0).minute === 360
      && ph.lightAtMinute(9999).minute === 780
      && ph.lightAtMinute(Infinity).minute === 780
      && ph.lightAtMinute(-Infinity).minute === 360;
    const shipOk = ph.coarseShipState(null).smoke === 0
      && ph.coarseShipState({ damage: 0, fire: 0, maxHp: 100 }).oil === 0
      && ph.coarseShipState({ damage: 10, fire: 20, maxHp: 100 }).smoke === 1
      && ph.coarseShipState({ damage: 90, fire: 90, maxHp: 100 }).smoke === 3
      && ph.coarseShipState({ damage: 5, fire: 0, maxHp: 100,
        status: 'sunk' }).smoke === 1
      && ph.coarseShipState({ damage: 5, fire: 0, maxHp: 100,
        status: 'sunk' }).oil >= 2
      && ph.coarseShipState({ damage: 9999, fire: 9999, maxHp: 1 }).smoke === 3
      && ph.coarseShipState({ damage: NaN, fire: NaN }).oil === 0
      // 掃射等の軽損傷・消火後・魚雷のみでは炎上煙を出さない（監査2026-12-30）
      && ph.coarseShipState({ damage: 0.1, fire: 0, maxHp: 100 }).smoke === 0
      && ph.coarseShipState({ damage: 0.1, fire: 0, maxHp: 100 }).oil === 0
      && ph.coarseShipState({ damage: 80, fire: 0, maxHp: 100 }).smoke === 0
      && ph.coarseShipState({ damage: 24, fire: 0, flooding: 22,
        torpedoHits: 1, maxHp: 100 }).smoke === 0
      && ph.coarseShipState({ damage: 24, fire: 0, flooding: 22,
        torpedoHits: 1, maxHp: 100 }).oil === 1
      && ph.coarseShipState({ damage: 0, fire: 0, flooding: 90,
        maxHp: 100 }).oil >= 2
      && ph.coarseShipState({ damage: 50, fire: 30, berth: 'drydock',
        maxHp: 100 }).oil === 0
      && ph.coarseShipState({ damage: 50, fire: 30, status: 'escaped',
        maxHp: 100 }).smoke === 0
      && ph.coarseFacilityState({ damage: 1.5, maxHp: 100 }).burning === 0
      && ph.coarseFacilityState({ damage: 7, maxHp: 100 }).burning === 1
      && ph.SPLASH_SPOTS.every(([lat, lon]) => !ph.isLand(lat, lon));
    const drawTexts = (opts) => {
      const texts = []; const entries = []; const ellipses = [];
      let arcs = 0; let strokes = 0;
      const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
        textAlign: 'left', textBaseline: 'middle', lineCap: '',
        save() {}, restore() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, stroke() { strokes++; }, fill() {},
        fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
        rect() {}, arc() { arcs++; },
        ellipse(x, y, rx, ry) { ellipses.push({ x, y, rx, ry }); },
        clip() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeText() {},
        fillText(t, x, y) {
          texts.push(String(t));
          entries.push({ t: String(t), x, y, font: this.font });
        } };
      ph.drawMap(ctx, 390, 354,
        { view: ph.initialView(390, 354, 'air'), ...opts });
      return { texts, entries, ellipses, arcs, strokes };
    };
    const states = {
      shipStates: { arizona: { smoke: 3, oil: 3 },
        oklahoma: { smoke: 2, oil: 2 } },
      airfieldStates: { wheeler: { burnedRatio: 0.5, craters: 3 } },
      facilityStates: { oil_storage: { burning: 3 } }
    };
    const prologue = drawTexts({ ...states,
      atmosphere: { minute: 390, aaLevel: 3 } });
    const battle = drawTexts({ ...states,
      atmosphere: { minute: 530, aaLevel: 3 } });
    const calm = drawTexts({ atmosphere: { minute: 530, aaLevel: 0 } });
    const unknown = drawTexts({ atmosphere: { minute: NaN, aaLevel: 3 } });
    // 対空砲火・水柱は攻撃時間帯だけ増え、序盤（07:45前）・時刻不明では増えない
    const aaOk = battle.strokes > calm.strokes
      && prologue.strokes < battle.strokes
      && unknown.strokes === calm.strokes;
    // 実プレイ状態からaaLevelが実際に上がる（'attacking'状態は無い。監査2026-12-30）
    const aaRun = (() => {
      const st = phs.createState({ seed: 42, skipMidget: true });
      const levels = {};
      while (!st.finished) {
        levels[st.turn] = ph.coarseAaLevel({ phase: st.phase,
          finished: st.finished, turn: st.turn, units: st.units,
          aaFactor: phs.readiness(st).aaFactor });
        phs.advanceTurn(st);
      }
      const wave1 = Object.keys(levels).map(Number)
        .filter((t) => t >= 3 && t <= 13).map((t) => levels[t]);
      const wave2 = Object.keys(levels).map(Number)
        .filter((t) => t >= 15).map((t) => levels[t]);
      return levels[1] === 0 && levels[2] === 0 && levels[3] === 1
        && Math.max(...wave1) >= 2 && levels[14] === 0
        && Math.max(...wave2) === 3
        && ph.coarseAaLevel({ phase: st.phase, finished: true,
          turn: st.turn, units: st.units, aaFactor: 1 }) === 0;
    })();
    // 凡例注記が枠内に収まる（全角=1em概算。監査2026-12-30）
    const legendRect = ph.insetLegendRect(390, 354, 25);
    const legendFit = battle.entries
      .filter((e) => e.t.includes('模式') || e.t.includes('演出'))
      .every((e) => {
        const size = parseFloat(e.font) || 11;
        return e.x + e.t.length * size <= legendRect.x + legendRect.w;
      });
    // 項目12: 判読できない注記2行は凡例から外しwikiへ寄せた
    const legendOk = !battle.texts.includes('煙・砲火・水柱は演出')
      && !battle.texts.includes('航路・鉄道・機影は模式') && legendFit
      && legendRect.w === 86 && legendRect.h === 66
      && battle.texts.includes('病院船（対象外）');
    // ネバダ出港時は煙・油膜が現在位置へ付く（係留位置に残らない）
    const nevadaMoved = drawTexts({
      shipStates: { nevada: { smoke: 2, oil: 2, flame: 1,
        lat: 21.3, lon: -157.99 } },
      atmosphere: { minute: 530, aaLevel: 0 } });
    const movedPx = ph.geoToPixel(21.3, -157.99, 390, 354,
      ph.initialView(390, 354, 'air'));
    const nevadaOk = nevadaMoved.ellipses.some((e) =>
      Math.abs(e.x - movedPx.x) < 70 && Math.abs(e.y - movedPx.y) < 70);
    // 改竄値でも例外なく描ける
    drawTexts({ shipStates: { arizona: { smoke: 99, oil: -5 } },
      atmosphere: { minute: NaN, aaLevel: 99 } });
    return lightOk && shipOk && aaOk && aaRun && legendOk && nevadaOk
      && battle.arcs > calm.arcs;
  })());
  // 火災ビジュアル改善回帰（2026-12-31）: 火災3段階・黒煙上限・
  // 大爆発の表示ターン・油火災・描画順（ラベル最前面）
  check('真珠湾火災: 段階判定・黒煙上限・大爆発ターン・油火災', (() => {
    // 火災段階は煙と同じ粗い境界（真値は渡らない）
    const stageOk = ph.coarseShipState({ fire: 0, maxHp: 100 }).flame === 0
      && ph.coarseShipState({ fire: 10, maxHp: 100 }).flame === 1
      && ph.coarseShipState({ fire: 40, maxHp: 100 }).flame === 2
      && ph.coarseShipState({ fire: 90, maxHp: 100 }).flame === 3
      && ph.coarseShipState({ fire: 90, status: 'escaped' }).flame === 0
      && ph.coarseShipState({ fire: NaN }).flame === 0;
    // 黒煙上限: 強い順4本まで全長、残り55%。同点は並び順で決定的
    const scales = ph.smokeLengthScales([3, 1, 3, 2, 3, 1, 0], true);
    const capOk = scales.join(',') === '1,0.55,1,1,1,0.55,1'
      && ph.smokeLengthScales([3, 3, 3, 3, 3], false)
        .every((v) => v === 1)
      && ph.smokeLengthScales(null, true).length === 0
      // 項目12: 初期表示域は全長3本・残り45%
      && ph.smokeLengthScales([3, 3, 3, 3, 3], true, 3, 0.45)
        .join(',') === '1,1,1,0.45,0.45';
    // 大爆発: 発火clockから0〜5分だけ。次ターン以降・旧セーブ・
    // 改竄値では出ない
    const boom = (events, minute) => ph.coarseExplosionStates(events, minute);
    const explosionOk = boom({ arizona_magazine: { clock: '08:05' } }, 490)
        .arizona === 3
      && boom({ arizona_magazine: { clock: '08:05' } }, 485).arizona === 3
      && !boom({ arizona_magazine: { clock: '08:05' } }, 495).arizona
      && boom({ shaw_explosion: { clock: '09:10' } }, 555).shaw === 2
      && boom({ neosho_fire: { clock: '08:00' } }, 485).neosho === 2
      && Object.keys(boom({ arizona_magazine: {} }, 490)).length === 0
      && Object.keys(boom({ arizona_magazine: { clock: '不明' } }, 490))
        .length === 0
      && Object.keys(boom(null, 490)).length === 0
      && Object.keys(boom({ arizona_magazine: { clock: '08:05' } }, NaN))
        .length === 0
      // 改竄clock・範囲外の現在時刻では出ない（監査2026-12-31）
      && Object.keys(boom({ arizona_magazine: { clock: '8:99' } }, 579))
        .length === 0
      && Object.keys(boom({ arizona_magazine: { clock: '24:00' } }, 1440))
        .length === 0
      && Object.keys(boom({ arizona_magazine: { clock: '08:05' } }, -1))
        .length === 0;
    // 油火災: 実状態のフラグがあるときだけ。粗い段階が強くても
    // フラグが無ければ出さない（継続被害・照準悪化と食い違わせない。
    // 監査2026-12-31）。脱出・無関係でも出ない
    const pairOk = ph.pairOilFireLevel(
        { oil: 3, flame: 3, smoke: 3, oilFire: 1 },
        { oil: 1, flame: 1, smoke: 1 }) === 3
      && ph.pairOilFireLevel({ oil: 3, flame: 3, smoke: 3 },
        { oil: 3, flame: 3, smoke: 3 }) === 0
      && phs.oilFireActive(null, { pairId: 'x' }) === false
      && phs.oilFireActive({ turn: NaN }, { pairId: 'x' }) === false
      && ph.pairOilFireLevel({ oil: 2, flame: 0, smoke: 1, oilFire: 1 },
        { oil: 0, flame: 0, smoke: 0 }) >= 1
      && ph.pairOilFireLevel({ oil: 1, flame: 1, smoke: 1 },
        { oil: 1, flame: 0, smoke: 0 }) === 0
      && ph.pairOilFireLevel({ oil: 3, flame: 3, departed: 1 },
        { oil: 3, flame: 3 }) === 0
      && ph.pairOilFireLevel(null, null) === 0;
    // 描画: 黒煙の塊（多数の円・ほぼ黒い芯）と炎の舌が出て、
    // 艦名ラベルは煙・炎より後に描かれる。大爆発は指定時のみ増える
    const drawSeq = (opts) => {
      const seq = [];
      const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
        textAlign: 'left', textBaseline: 'middle', lineCap: '',
        save() {}, restore() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, stroke() { seq.push(['stroke', this.strokeStyle]); },
        fill() { seq.push(['fill', this.fillStyle]); },
        fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
        rect() {}, arc() { seq.push(['arc', this.fillStyle]); },
        ellipse() { seq.push(['ellipse', this.fillStyle]); },
        quadraticCurveTo(cx, cy, ex, ey) {
          seq.push(['quad', this.fillStyle, cx, cy, ex, ey]); },
        clip() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeText() {},
        fillText(t) { seq.push(['text', String(t)]); } };
      ph.drawMap(ctx, 844, 390,
        { view: ph.initialView(844, 390, 'air'), ...opts });
      return seq;
    };
    const burning = {
      shipStates: {
        arizona: { smoke: 3, oil: 3, flame: 3, oilFire: 1 },
        vestal: { smoke: 2, oil: 2, flame: 2, oilFire: 1 },
        oklahoma: { smoke: 2, oil: 3, flame: 1 },
        california: { smoke: 3, oil: 2, flame: 3 },
        nevada: { smoke: 1, oil: 1, flame: 1 },
        west_virginia: { smoke: 3, oil: 3, flame: 3 },
        tennessee: { smoke: 1, oil: 1, flame: 1 }
      },
      atmosphere: { minute: 490, aaLevel: 0 }
    };
    const seq = drawSeq(burning);
    const darkFills = seq.filter(([kind, style]) => kind === 'fill'
      && typeof style === 'string' && style.startsWith('rgba(6,9,15,0.9'));
    const quads = seq.filter(([kind]) => kind === 'quad').length;
    const lastSmokeArc = seq.map(([kind, style], i) => [kind, style, i])
      .filter(([kind, style]) => kind === 'arc'
        && typeof style === 'string' && style.startsWith('rgba(6,9,15'))
      .map(([, , i]) => i).pop();
    // 初期表示の艦名は集約チップで出る。煙より後に描かれること
    const arizonaLabel = seq.findIndex(([kind, t]) => kind === 'text'
      && t.startsWith('バトルシップ・ロウ'));
    const drawOk = darkFills.length >= 20 && quads >= 40
      && arizonaLabel > lastSmokeArc;
    // 炎の舌は艦首方位によらず画面上へ立つ（南西向き艦で横・下向きに
    // ならない。監査2026-12-31）。アリゾナ単独・炎のみで先端座標を見る
    const flameSeq = drawSeq({ shipStates: {
        arizona: { smoke: 0, oil: 0, flame: 3 } },
      atmosphere: { minute: 490, aaLevel: 0 } });
    const az = ph.MOORINGS.find((m) => m.id === 'arizona');
    const azPx = ph.geoToPixel(az.lat, az.lon, 844, 390,
      ph.initialView(844, 390, 'air'));
    const quadEnds = flameSeq.filter(([kind]) => kind === 'quad')
      .map(([, , , , ex, ey]) => [ex, ey]);
    const flameUpOk = quadEnds.length >= 20
      && quadEnds.every(([, ey]) => ey <= azPx.y + 12)
      && Math.min(...quadEnds.map(([, ey]) => ey)) < azPx.y - 8;
    const withBoom = drawSeq({ ...burning, explosions: { arizona: 3 } });
    const boomOk = withBoom.filter(([kind]) => kind === 'arc').length
      > seq.filter(([kind]) => kind === 'arc').length;
    // 改竄値でも例外なく描ける（拡大・縮小の両端）
    drawSeq({ shipStates: { arizona: { smoke: 99, oil: 99, flame: 99,
      oilFire: 99 } }, explosions: { arizona: 99, shaw: -1 },
      atmosphere: { minute: NaN, aaLevel: 99 } });
    const zoomCtxSeq = (() => {
      const seq2 = [];
      const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
        textAlign: 'left', textBaseline: 'middle', lineCap: '',
        save() {}, restore() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, stroke() {}, fill() {},
        fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
        rect() { seq2.push(1); }, arc() {}, ellipse() {},
        quadraticCurveTo() {}, clip() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeText() {}, fillText() {} };
      ph.drawMap(ctx, 844, 390, { view: { scale: 8, offsetX: 0, offsetY: 0 },
        ...burning, explosions: { arizona: 3, shaw: 2, neosho: 2 } });
      ph.drawMap(ctx, 844, 390, { view: ph.createView(), ...burning });
      return seq2.length > 0;
    })();
    return stageOk && capOk && explosionOk && pairOk && drawOk && flameUpOk && boomOk
      && zoomCtxSeq;
  })());
  // 航空機ビジュアル回帰（2026-12-31）: 機種シルエット・LOD・編隊機数
  check('真珠湾航空機: 機種別・LOD切替・編隊間引き', (() => {
    const typesOk = ph.AIRCRAFT_TYPES.zero_21.lengthRatio === 0.755
      && ph.AIRCRAFT_TYPES.val_11.fixedGear === true
      && ph.AIRCRAFT_TYPES.val_11.lengthRatio === 0.71
      && ph.AIRCRAFT_TYPES.kate_12.lengthRatio === 0.66;
    // 実画面の翼幅上限（編隊40px）で細部段階へ到達できること（監査2026-12-31）
    const stageOk = ph.aircraftDetailStage(26) === 0
      && ph.aircraftDetailStage(34) === 1
      && ph.aircraftDetailStage(40) === 2
      && ph.aircraftDetailStage(NaN) === 0;
    const lodOk = ph.aircraftFormationLod(30, 'returning', false)
        === 'representative'
      && ph.aircraftFormationLod(38, 'approaching', false) === 'formation'
      && ph.aircraftFormationLod(55, 'returning', false) === 'formation'
      && ph.aircraftFormationLod(20, 'attacking', false) === 'formation'
      && ph.aircraftFormationLod(20, 'returning', true) === 'formation'
      && ph.aircraftFormationLod(NaN, 'returning', false)
        === 'representative';
    const offsets9 = ph.aircraftFormationOffsets(9, 40);
    const offsets5 = ph.aircraftFormationOffsets(5, 40);
    const formationOk = offsets9.length === 9 && offsets5.length === 5
      && ph.aircraftFormationOffsets(0, 40).length === 0
      && ph.aircraftFormationOffsets(99, 40).length === 9
      // 間隔は翼幅の約0.92倍（横方向の最大差は翼幅の約3.68倍）
      && Math.abs((Math.max(...offsets9.map((o) => o.x))
        - Math.min(...offsets9.map((o) => o.x))) - 40 * 3.68) < 0.01
      // 9機が同一座標に重ならない（監査2026-12-31: 後列中央の重複修正）
      && new Set(offsets9.map((o) => `${o.x},${o.y}`)).size === 9
      && ph.aircraftUnitRadius(200, 'attacking', false) === 40 * 2.35
      && ph.aircraftUnitRadius(30, 'returning', false) > 20
      // 間引きでも編隊長機（先頭スロット）は残る
      && offsets5.some((o) => o.slot === 0);
    // 描画: 3機種とも日の丸（赤）が出て、編隊は代表機より描画数が多い。
    // 改竄値でも例外なく描ける
    const drawCount = (opts) => {
      let fills = 0; let reds = 0;
      const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
        textAlign: 'left', textBaseline: 'middle', lineCap: '',
        globalAlpha: 1,
        save() {}, restore() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, stroke() {},
        fill() { fills++; if (this.fillStyle === '#c1272d') reds++; },
        fillRect() {}, strokeRect() {}, translate() {}, rotate() {},
        rect() {}, arc() {}, ellipse() {}, quadraticCurveTo() {},
        clip() {}, setLineDash() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        strokeText() {}, fillText() {} };
      ph.drawMap(ctx, 844, 390, { view: ph.initialView(844, 390, 'air'),
        atmosphere: { minute: 490, aaLevel: 0 }, ...opts });
      return { fills, reds };
    };
    const unit = (key, status, aircraft) => ({ lat: 21.36, lon: -157.96,
      status, aircraftKey: key, aircraft, damaged: 1, headingDeg: 170,
      altitude: 0.5, loadout: key === 'kate_12' ? 'torpedo' : undefined });
    const formation = drawCount({ aircraftUnits: [
      unit('zero_21', 'attacking', 9), unit('val_11', 'attacking', 9),
      unit('kate_12', 'attacking', 9)] });
    const representative = drawCount({ aircraftUnits: [
      unit('zero_21', 'returning', 9)] });
    const drawOk = formation.reds >= 50 && formation.fills > representative.fills;
    drawCount({ aircraftUnits: [{ lat: NaN, lon: 0 }, null,
      { lat: 21.36, lon: -157.96, status: 'attacking',
        aircraftKey: 'unknown', aircraft: 99, damaged: 99,
        headingDeg: NaN, altitude: 99 }] });
    return typesOk && stageOk && lodOk && formationOk && drawOk;
  })());
} catch (e) { check('真珠湾マップ回帰', false, e.stack); }

// ラベル衝突判定の空間索引化回帰（2027-01-01）: tryPlaceLabel の格子索引が
// 従来の線形走査と完全一致することを、線形参照実装との等価性ファズ（seed固定）
// と境界ケースで固定する。負座標・大矩形（overflow）・gap境界・exempt・
// 直接push・閾値32件の前後・NaN矩形・切り詰め後の再構築を含む。
try {
  const mh = globalThis.SolomonMapHelpers;
  const labelBounds = { left: -10000, right: -10000, top: -10000, bottom: -10000, cornerRight: -10000, cornerBottom: -10000 };
  const cloneRect = (e) => ({ x: e.x, y: e.y, w: e.w, h: e.h, ownerTag: e.ownerTag });
  const sameRect = (a, b) => a === b || (a !== null && b !== null && a !== undefined && b !== undefined
    && Object.is(a.x, b.x) && Object.is(a.y, b.y) && Object.is(a.w, b.w) && Object.is(a.h, b.h)
    && Object.is(a.ownerTag, b.ownerTag));
  const describe = (e) => (e === null ? 'null' : `{x:${e.x},y:${e.y},w:${e.w},h:${e.h},ownerTag:${e.ownerTag}}`);
  // 従来実装そのままの線形参照（余白・隅判定・衝突述語・exempt・push まで）
  const refPlace = (cand, occupied) => {
    const ownerTag = cand.ownerTag;
    const tag = ownerTag && typeof ownerTag === 'object' ? ownerTag.tag : ownerTag;
    const exempt = new Set(ownerTag && typeof ownerTag === 'object' ? (ownerTag.exempt || []) : (ownerTag ? [ownerTag] : []));
    const rect = { x: cand.x, y: cand.y, w: cand.w, h: cand.h };
    if (rect.x < labelBounds.left || rect.x + rect.w > 100000 - labelBounds.right
      || rect.y < labelBounds.top || rect.y + rect.h > 100000 - labelBounds.bottom) return null;
    if (rect.x + rect.w > 100000 - labelBounds.cornerRight && rect.y + rect.h > 100000 - labelBounds.cornerBottom) return null;
    if (occupied.some((e) => !exempt.has(e.ownerTag) && !(rect.x + rect.w + cand.gapX < e.x || e.x + e.w + cand.gapX < rect.x || rect.y + rect.h + cand.gapY < e.y || e.y + e.h + cand.gapY < rect.y))) return null;
    if (tag) rect.ownerTag = tag;
    occupied.push(rect);
    return rect;
  };
  const actualPlace = (cand, occupied) => mh.tryPlaceLabel({}, 'x', cand.x + cand.padX, cand.y + cand.topOff,
    '9px sans-serif', 100000, 100000, occupied, cand.h, cand.padX, cand.topOff, labelBounds,
    cand.ownerTag, 0, cand.w - cand.padX * 2, cand.gapX, cand.gapY);
  // 実装側と参照側へ同じ操作列を流し、戻り値と occupied の全要素を毎回比べる
  const makeSession = () => {
    const session = { actual: [], ref: [], mismatch: null, ops: 0,
      push(e) { this.actual.push(cloneRect(e)); this.ref.push(cloneRect(e)); },
      truncate(n) { this.actual.length = n; this.ref.length = n; },
      place(cand) {
        this.ops++;
        const a = actualPlace(cand, this.actual), r = refPlace(cand, this.ref);
        if (!this.mismatch && (!sameRect(a, r) || this.actual.length !== this.ref.length
          || !this.actual.every((e, i) => sameRect(e, this.ref[i])))) {
          this.mismatch = `op${this.ops} cand=${describe(cand)} gap=${cand.gapX}/${cand.gapY} ownerTag=${JSON.stringify(cand.ownerTag)}`
            + ` actual=${describe(a)} ref=${describe(r)} len=${this.actual.length}/${this.ref.length}`;
        }
        return a;
      } };
    return session;
  };
  const candOf = (x, y, w, h, extra = {}) => ({ x, y, w, h, padX: 0, topOff: 0, gapX: 3, gapY: 2, ownerTag: null, ...extra });

  // 境界ケース: 対象1件＋遠方の詰め物で件数を変え、閾値32件の前後（線形/格子）で同じ結果になること
  const boundaryCases = [
    ['gapちょうど右', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(153, 100, 40, 12), true],
    ['gapちょうど左', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(47, 100, 50, 12), true],
    ['gapちょうど下', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(100, 114, 40, 12), true],
    ['gapちょうど上', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(100, 86, 40, 12), true],
    ['gap+0.5右は置ける', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(153.5, 100, 40, 12), false],
    ['gap-0.5右は衝突', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(152.5, 100, 40, 12), true],
    ['セル境界64開始', [{ x: 64, y: 0, w: 64, h: 12 }], candOf(131, 0, 40, 12), true],
    ['セル境界64開始+0.5', [{ x: 64, y: 0, w: 64, h: 12 }], candOf(131.5, 0, 40, 12), false],
    ['負座標セル境界', [{ x: -128, y: -64, w: 64, h: 12 }], candOf(-61, -64, 40, 12), true],
    ['負座標セル境界+0.5', [{ x: -128, y: -64, w: 64, h: 12 }], candOf(-60.5, -64, 40, 12), false],
    ['右端ちょうど64', [{ x: 14, y: 0, w: 50, h: 12 }], candOf(67, 0, 40, 12), true],
    ['右端64直下ulp', [{ x: 0, y: 0, w: 64 - Number.EPSILON * 32, h: 12 }], candOf(67, 0, 40, 12), true],
    ['exempt対象は置ける', [{ x: 100, y: 100, w: 50, h: 12, ownerTag: 'baseMarker:1' }],
      candOf(100, 100, 40, 12, { ownerTag: { tag: 'baseLabel:1', exempt: ['baseMarker:1'] } }), false],
    ['exempt外は衝突', [{ x: 100, y: 100, w: 50, h: 12, ownerTag: 'baseDetail:1' }],
      candOf(100, 100, 40, 12, { ownerTag: { tag: 'baseLabel:1', exempt: ['baseMarker:1'] } }), true],
    ['文字列タグ自免除', [{ x: 100, y: 100, w: 50, h: 12, ownerTag: 'a' }], candOf(100, 100, 40, 12, { ownerTag: 'a' }), false],
    ['文字列タグ他は衝突', [{ x: 100, y: 100, w: 50, h: 12, ownerTag: 'b' }], candOf(100, 100, 40, 12, { ownerTag: 'a' }), true],
    ['大矩形overflow遠端', [{ x: -500, y: 0, w: 2000, h: 12 }], candOf(1400, 0, 40, 12), true],
    ['大矩形overflow gapちょうど', [{ x: -500, y: 0, w: 2000, h: 12 }], candOf(1503, 0, 40, 12), true],
    ['大矩形overflow gap+0.5', [{ x: -500, y: 0, w: 2000, h: 12 }], candOf(1503.5, 0, 40, 12), false],
    ['大矩形overflow縦遠端', [{ x: 0, y: -500, w: 50, h: 2000 }], candOf(0, 1400, 40, 12), true],
    ['ちょうど6セル', [{ x: 0, y: 0, w: 320, h: 12 }], candOf(323, 0, 40, 12), true],
    ['7セルはoverflow', [{ x: 0, y: 0, w: 384, h: 12 }], candOf(387, 0, 40, 12), true],
    ['NaN矩形は衝突', [{ x: NaN, y: 0, w: 50, h: 12 }], candOf(5000, 0, 40, 12), true],
    ['NaN矩形exemptは置ける', [{ x: NaN, y: 0, w: 50, h: 12, ownerTag: 'a' }],
      candOf(5000, 0, 40, 12, { ownerTag: { tag: 'c', exempt: ['a', 'filler'] } }), false],
    ['NaN幅・左に離れれば置ける', [{ x: 100, y: 0, w: NaN, h: 12 }], candOf(0, 0, 10, 12), false],
    ['NaN幅・重なれば衝突', [{ x: 100, y: 0, w: NaN, h: 12 }], candOf(90, 0, 40, 12), true],
    ['無限遠矩形は置ける', [{ x: Infinity, y: 0, w: 10, h: 12 }], candOf(0, 0, 40, 12), false],
    ['負無限幅無限は衝突', [{ x: -Infinity, y: 0, w: Infinity, h: 12 }], candOf(0, 0, 40, 12), true],
    ['NaN候補は衝突', [{ x: 0, y: 0, w: 50, h: 12 }], candOf(NaN, 0, 40, 12), true],
    ['NaN候補・全exemptは置ける', [{ x: 0, y: 0, w: 50, h: 12, ownerTag: 'a' }],
      candOf(NaN, 0, 40, 12, { ownerTag: { tag: 'c', exempt: ['a', 'filler'] } }), false],
    ['NaN gapは衝突', [{ x: 0, y: 0, w: 50, h: 12 }], candOf(5000, 0, 40, 12, { gapX: NaN }), true],
    ['負gap・離れれば置ける', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(151, 100, 40, 12, { gapX: -2 }), false],
    ['負gap・重なれば衝突', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(140, 100, 40, 12, { gapX: -2 }), true],
    ['零サイズ対象', [{ x: 100, y: 100, w: 0, h: 0 }], candOf(103, 102, 40, 12), true],
    ['負幅対象を跨ぐ候補', [{ x: 150, y: 0, w: -100, h: 12 }], candOf(40, 0, 120, 12), true],
    ['負幅候補', [{ x: 0, y: 0, w: 200, h: 12 }], candOf(100, 0, -50, 12), true],
    ['gap0ちょうど接触', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(150, 100, 40, 12, { gapX: 0, gapY: 0 }), true],
    ['gap0+0.5は置ける', [{ x: 100, y: 100, w: 50, h: 12 }], candOf(150.5, 100, 40, 12, { gapX: 0, gapY: 0 }), false]
  ];
  let boundaryMismatch = null;
  for (const fillerCount of [0, 30, 31, 40]) {
    for (const [name, targets, cand, blocked] of boundaryCases) {
      const session = makeSession();
      for (let i = 0; i < fillerCount; i++) session.push({ x: 10000 + i * 100, y: 10000, w: 10, h: 10, ownerTag: 'filler' });
      for (const t of targets) session.push(t);
      const placed = session.place(cand);
      if (!boundaryMismatch && (session.mismatch || (placed === null) !== blocked)) {
        boundaryMismatch = `${name} filler=${fillerCount} blocked=${placed === null} expected=${blocked} ${session.mismatch || ''}`;
      }
    }
  }
  check('ラベル索引: gap境界・セル境界・exempt・大矩形・NaNが閾値前後で線形と一致', !boundaryMismatch, boundaryMismatch || '');

  // 直接push（索引構築後）と切り詰め後の再構築
  const direct = makeSession();
  for (let i = 0; i < 40; i++) direct.place(candOf(i * 100, 0, 50, 12));
  direct.push({ x: 5000, y: 0, w: 50, h: 12 });
  const directBlocked = direct.place(candOf(5010, 0, 40, 12)) === null;
  direct.push({ x: NaN, y: 0, w: 50, h: 12, ownerTag: 'nanRect' });
  const nanBlocked = direct.place(candOf(20000, 0, 40, 12)) === null;
  const nanExemptPlaced = direct.place(candOf(20000, 0, 40, 12,
    { ownerTag: { tag: 'c', exempt: ['nanRect'] } })) !== null;
  const trunc = makeSession();
  for (let i = 0; i < 50; i++) trunc.push({ x: i * 100, y: 0, w: 50, h: 12 });
  trunc.place(candOf(20000, 5000, 40, 12)); // 索引を構築させる
  trunc.truncate(35); // 32件以上だが登録済み件数を下回る → 再構築
  const removedPlaced = trunc.place(candOf(4910, 0, 40, 12)) !== null;
  const keptBlocked = trunc.place(candOf(3410, 0, 40, 12)) === null;
  trunc.truncate(5); // 閾値未満へ切り詰め、配置で観測させてから直接pushで閾値を超え直す
  trunc.place(candOf(20000, 5000, 40, 12));
  for (let i = 0; i < 40; i++) trunc.push({ x: i * 100, y: 1000, w: 50, h: 12 });
  const regrownBlocked = trunc.place(candOf(2010, 1000, 40, 12)) === null;
  const stalePlaced = trunc.place(candOf(2010, 0, 40, 12)) !== null;
  // 切り詰めを観測する前に再成長した場合（余白で弾かれる候補を挟んでも）・
  // 登録済み末尾の差し替え・疎配列の穴（バグチェック2027-01-01）
  const regrown = makeSession();
  for (let i = 0; i < 50; i++) regrown.push({ x: i * 100, y: 0, w: 50, h: 12 });
  regrown.place(candOf(20000, 5000, 40, 12)); // 索引を構築させる
  regrown.truncate(35);
  regrown.place(candOf(-20000, 0, 40, 12)); // 余白で弾かれ切り詰めを観測しない
  for (let i = 0; i < 20; i++) regrown.push({ x: i * 100, y: 1000, w: 50, h: 12 });
  const regrownStalePlaced = regrown.place(candOf(4910, 0, 40, 12)) !== null;
  const regrownNewBlocked = regrown.place(candOf(1010, 1000, 40, 12)) === null;
  const tailSwap = makeSession();
  for (let i = 0; i < 40; i++) tailSwap.push({ x: i * 100, y: 0, w: 50, h: 12 });
  tailSwap.place(candOf(20000, 5000, 40, 12));
  tailSwap.truncate(39);
  tailSwap.push({ x: 5000, y: 1000, w: 50, h: 12 });
  const tailNewBlocked = tailSwap.place(candOf(5010, 1000, 40, 12)) === null;
  const tailOldPlaced = tailSwap.place(candOf(3910, 0, 40, 12)) !== null;
  const sparse = makeSession();
  for (let i = 0; i < 40; i++) sparse.push({ x: i * 100, y: 0, w: 50, h: 12 });
  delete sparse.actual[5];
  delete sparse.ref[5];
  const sparsePlaced = sparse.place(candOf(20000, 5000, 40, 12)) !== null;
  const sparseKeptBlocked = sparse.place(candOf(610, 0, 40, 12)) === null;
  check('ラベル索引: 直接push・NaN直接push・切り詰め再構築が線形と一致',
    !direct.mismatch && !trunc.mismatch && directBlocked && nanBlocked && nanExemptPlaced
    && removedPlaced && keptBlocked && regrownBlocked && stalePlaced
    && !regrown.mismatch && regrownStalePlaced && regrownNewBlocked
    && !tailSwap.mismatch && tailNewBlocked && tailOldPlaced
    && !sparse.mismatch && sparsePlaced && sparseKeptBlocked,
    direct.mismatch || trunc.mismatch || regrown.mismatch || tailSwap.mismatch || sparse.mismatch || '');

  // 等価性ファズ: seed固定の操作列（配置・直接push・切り詰め・既存矩形へのgap境界候補）
  const mulberry32 = (seed) => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let fuzzMismatch = null, fuzzOps = 0;
  for (const [seed, initial] of [[1, 0], [42, 28], [20260101, 31], [987654321, 60]]) {
    const rng = mulberry32(seed);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    const coord = () => (rng() < 0.45
      ? pick([-192, -128, -64, 0, 64, 128, 192, 320, 640]) + pick([-8, -3, -0.5, 0, 0.5, 3, 8, 63.5])
      : Math.floor(rng() * 4400) / 2 - 600);
    const size = (arr) => pick(arr) + Math.floor(rng() * 20) / 2;
    const randomRect = () => {
      const e = { x: coord(), y: coord(), w: size([0, 1, 10, 40, 63, 64, 65, 120, 190, 320, 400, 900]),
        h: size([0, 1, 11, 12, 13, 40, 64, 130, 400]), ownerTag: pick([null, 'a', 'b', 'baseMarker:1', 'baseLabel:1', undefined]) };
      const roll = rng();
      if (roll < 0.03) e.x = pick([NaN, Infinity, -Infinity]);
      else if (roll < 0.05) e.w = pick([NaN, Infinity, -10]);
      else if (roll < 0.06) e.h = pick([NaN, -5]);
      return e;
    };
    const randomCand = () => {
      const e = randomRect();
      return { ...e, padX: pick([0, 2, 3]), topOff: pick([0, 8, 9, 10]),
        gapX: pick([0, 0.5, 1, 2, 3, 10]), gapY: pick([0, 0.5, 1, 2, 3]),
        ownerTag: pick([null, 'a', { tag: 'baseLabel:1', exempt: ['baseMarker:1'] }, { tag: 'c', exempt: ['a', 'b'] }]) };
    };
    const session = makeSession();
    for (let i = 0; i < initial; i++) session.push(randomRect());
    for (let op = 0; op < 700 && !session.mismatch; op++) {
      const roll = rng();
      if (roll < 0.33) {
        session.push(randomRect());
      } else if (roll < 0.35 && session.ref.length > 0) {
        session.truncate(Math.floor(rng() * (session.ref.length + 1)));
      } else if (roll < 0.45 && session.ref.length > 0) {
        // 既存矩形へちょうどgap分だけ離した候補（境界包含の取りこぼし検出）
        const e = pick(session.ref), gapX = pick([0, 1, 3]), gapY = pick([0, 2]);
        if (Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.w) && Number.isFinite(e.h)) {
          const side = Math.floor(rng() * 4), w = pick([10, 40, 80]), h = 12;
          const at = [[e.x + e.w + gapX, e.y], [e.x - w - gapX, e.y], [e.x, e.y + e.h + gapY], [e.x, e.y - h - gapY]][side];
          session.place(candOf(at[0] + pick([0, 0, 0.5, -0.5]), at[1], w, h, { gapX, gapY }));
        } else session.place(randomCand());
      } else {
        session.place(randomCand());
      }
    }
    fuzzOps += session.ops;
    if (!fuzzMismatch && session.mismatch) fuzzMismatch = `seed=${seed} initial=${initial} ${session.mismatch}`;
  }
  check(`ラベル索引: 線形参照との等価性ファズ（seed固定4列・配置${fuzzOps}件）`, !fuzzMismatch, fuzzMismatch || '');
} catch (e) { check('ラベル衝突判定の空間索引化回帰', false, e.stack); }


// 拠点・地形・横画面の残り（2027-01-01）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const sr = globalThis.SolomonSeaRoute;
  const seaNm = (a, b) => {
    const A = byId.get(a), B = byId.get(b);
    const pts = [[A.lat, A.lon], ...sr._auditComputeSeaWaypoints([A.lat, A.lon], [B.lat, B.lon]), [B.lat, B.lon]];
    let d = 0;
    for (let i = 1; i < pts.length; i++) {
      const la1 = pts[i - 1][0] * Math.PI / 180, la2 = pts[i][0] * Math.PI / 180;
      const dl = (pts[i][1] - pts[i - 1][1]) * Math.PI / 180;
      const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
      d += 2 * 3440.065 * Math.asin(Math.sqrt(h));
    }
    return Math.round(d);
  };
  check('残り: シアトル―サンフランシスコ沿岸ゲートで実航路級（973→約800nm）',
    seaNm('seattle', 'san_francisco') <= 850 && seaNm('portland', 'san_francisco') <= 680
    && sr._auditGates.length === 520 && sr._auditGates.every((g) => !sr.isLand(g[0], g[1])),
    `sea-sf=${seaNm('seattle', 'san_francisco')} por-sf=${seaNm('portland', 'san_francisco')} gates=${sr._auditGates.length}`);
  // 軌間年代変化: 1935年1月は東清広軌・正太メートル軌、到達年月で標準軌へ
  const hist = globalThis.SolomonHistorical;
  const railRec = (state, id) => hist.ensureRailways(state)[id];
  const dongqing = world.STRATEGIC_RAILWAYS.find((r) => r.gaugeEraChange && r.gaugeEraChange.from === 'broad');
  const zhengtai = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'shijiazhuang|taiyuan');
  const before = railRec(st, zhengtai.id);
  const lrBefore = byId.get('shijiazhuang').landRoutes.find((r) => r.railwayId === zhengtai.id);
  check('残り: 軌間年代変化の切替前（正太メートル軌・容量215（隘路0.6込み）、東清広軌）',
    before.gauge === 'metre' && lrBefore.capacity === 215
    && railRec(st, dongqing.id).gauge === 'broad',
    `gauge=${before.gauge} cap=${lrBefore.capacity} dq=${railRec(st, dongqing.id).gauge}`);
  st.eraYear = 1939; st.eraMonth = 2;
  const after = railRec(st, zhengtai.id);
  const lrAfter = byId.get('shijiazhuang').landRoutes.find((r) => r.railwayId === zhengtai.id);
  check('残り: 軌間年代変化の切替後（1939年正太標準軌・容量297（隘路0.6込み）、東清も標準軌）',
    after.gauge === 'standard' && lrAfter.capacity === 297
    && railRec(st, dongqing.id).gauge === 'standard',
    `gauge=${after.gauge} cap=${lrAfter.capacity} dq=${railRec(st, dongqing.id).gauge}`);
  // 戦術マーカー占有: 交戦マーカー・航空機アイコンの事前登録配線
  const solomonSrc = fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8');
  check('残り: 戦術交戦マーカー・航空機アイコン占有が事前登録され自ラベル免除がある',
    solomonSrc.includes("ownerTag: 'combatMarker'") && solomonSrc.includes('flightMarker:${fl.id}'));
} catch (e) { check('拠点・地形・横画面の残り回帰', false, e.stack); }

};
