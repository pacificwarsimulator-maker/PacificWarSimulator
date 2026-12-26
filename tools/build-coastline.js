// 海岸線データ map/coastline-data.js の再生成ツール（2026-12-22 第2段階）。
// 実行: node tools/build-coastline.js [--check] [--input <GeoJSONパス>]
// 入力は Natural Earth 50m land GeoJSON（パブリックドメイン）。リポジトリには置かず、
// URL＋SHA256を固定して取得時に照合する（--input 指定時も同じ照合を通す）。
// 切り出し範囲は全球（経度は sea-route の normLon と同じ [-30,330) 表現、緯度 −90〜90）。
// 戦略マップは倍率1でパンし切ると可視範囲が緯度±90°超・経度ほぼ全球に届き、
// 戦術マップも接触点次第で旧切り出し境界（緯度61°等）が画面内に入るため、
// 余白をパン可能範囲・戦術表示範囲まで広げる＝全球化した（2026-12-22夜）。
// 経度の継ぎ目は大西洋（−30°/330°）に置き、継ぎ目を跨ぐリング（グリーンランド・
// 南極等）は両側の断片をそれぞれ保持する。簡略化許容差は戦域＋緩衝帯
// （経度40〜272°・緯度−64〜76°、戦術マップのパン到達範囲を含む）で0.01°、
// その外（極端パンでのみ見える遠方）は0.04°として容量・判定負荷を抑える。
// 座標丸め小数2桁（退化する細長い小島のみ小数4桁で保持）、小島リングは全保持。
// 出力符号化（2026-12-24スリム化）: 先頭点は絶対値×10,000、以降はデルタ×10,000の
// 整数列とし、生成ファイル側で [lat,lon,...] 平坦配列へ復号する。座標は小数4桁まで
// しか無いため整数化は正確で、復号値は従来表記とビット単位で一致する。
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const INPUT_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson';
const INPUT_SHA256 = 'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b';
// 東端は330ちょうどにしない: sea-route の normLon は330を-30へ写すため、
// 継ぎ目辺（x=330）が西端へ飛んで偶奇判定が壊れる。0.01°の隙間は見えない。
const BBOX = [-30.0, -90.0, 329.99, 90.0]; // lon0,lat0,lon1,lat1（全球・経度は [-30,330) 表現）
const TOL = 0.01;
const TOL_FAR = 0.04;
const tolAt = (lon, lat) => (lon >= 40 && lon <= 272 && lat >= -64 && lat <= 76 ? TOL : TOL_FAR);
const DECIMALS = 2;

// 経度は連続性で展開する（頂点ごとの+360はアフロ・ユーラシア級の大陸リングで破綻し
// 東京湾まで陸判定になる。試作で踏んだ落とし穴）。その後、切り出し範囲と最も
// 重なる360°シフトをリングごとに選ぶ。
function unwrapRing(ring) {
  const out = [];
  for (const pt of ring) {
    let lon = pt[0];
    const lat = pt[1];
    if (out.length) {
      while (lon - out[out.length - 1][0] > 180) lon -= 360;
      while (lon - out[out.length - 1][0] < -180) lon += 360;
    }
    out.push([lon, lat]);
  }
  const xs = out.map((p) => p[0]);
  const center = (Math.min(...xs) + Math.max(...xs)) / 2;
  // リング中心が [-30,330) に入るシフトを選ぶ（継ぎ目を跨ぐ分は build 側で断片化する）
  const best = 360 * Math.round((BBOX[0] + 180 - center) / 360);
  return out.map(([lon, lat]) => [lon + best, lat]);
}

// Sutherland-Hodgman。ring=[[lon,lat]...] 閉じていない前提
function clipRing(ring, bbox) {
  const [x0, y0, x1, y1] = bbox;
  const clip = (pts, inside, intersect) => {
    if (!pts.length) return pts;
    const out = [];
    let prev = pts[pts.length - 1];
    let pin = inside(prev);
    for (const cur of pts) {
      const cin = inside(cur);
      if (cin) {
        if (!pin) out.push(intersect(prev, cur));
        out.push(cur);
      } else if (pin) {
        out.push(intersect(prev, cur));
      }
      prev = cur; pin = cin;
    }
    return out;
  };
  const ix = (c) => (a, b) => [c, a[1] + (b[1] - a[1]) * (c - a[0]) / (b[0] - a[0])];
  const iy = (c) => (a, b) => [a[0] + (b[0] - a[0]) * (c - a[1]) / (b[1] - a[1]), c];
  let pts = ring;
  pts = clip(pts, (p) => p[0] >= x0, ix(x0));
  pts = clip(pts, (p) => p[0] <= x1, ix(x1));
  pts = clip(pts, (p) => p[1] >= y0, iy(y0));
  pts = clip(pts, (p) => p[1] <= y1, iy(y1));
  return pts;
}

// Douglas-Peucker（開いた列、両端固定）
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let worst = typeof tol === 'function' ? tol((ax + bx) / 2, (ay + by) / 2) : tol;
    let wi = -1;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = pts[k];
      const d = len ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
        : Math.hypot(px - ax, py - ay);
      if (d > worst) { worst = d; wi = k; }
    }
    if (wi > 0) {
      keep[wi] = true;
      stack.push([i, wi], [wi, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

// 閉リング: 最西点と最遠点で2列に割ってDP
function simplifyRing(pts, tol) {
  if (pts.length < 5) return pts;
  let a = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[a][0]) a = i;
  let b = a;
  let bestD = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] - pts[a][0]) ** 2 + (pts[i][1] - pts[a][1]) ** 2;
    if (d > bestD) { bestD = d; b = i; }
  }
  if (a === b) return pts;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const chain1 = pts.slice(lo, hi + 1);
  const chain2 = pts.slice(hi).concat(pts.slice(0, lo + 1));
  return dp(chain1, tol).slice(0, -1).concat(dp(chain2, tol).slice(0, -1));
}

// クリップ済みリングを簡略化・丸めして [lat,lon] 列へ。細長い小島が簡略化や
// 小数2桁丸めで2点化して脱落する場合は、簡略化なし・小数4桁で保持する。
function finishRing(clipped) {
  const round = (pts, decimals) => {
    const out = [];
    for (const [lon, lat] of pts) {
      const pt = [Number(lat.toFixed(decimals)), Number(lon.toFixed(decimals))];
      const last = out[out.length - 1];
      if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push(pt);
    }
    if (out.length > 1 && out[0][0] === out[out.length - 1][0]
      && out[0][1] === out[out.length - 1][1]) out.pop();
    return out;
  };
  let out = round(simplifyRing(clipped, tolAt), DECIMALS);
  if (out.length < 3) out = round(clipped, 4);
  if (out.length < 3) return null;
  // 継ぎ目に接しただけの退化断片（面積ほぼ0）は捨てる
  let area = 0;
  for (let i = 0; i < out.length; i++) {
    const [y1, x1] = out[i];
    const [y2, x2] = out[(i + 1) % out.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2 < 1e-7 ? null : out;
}

// リングを ±360° シフトして切り出し、継ぎ目（-30°/330°）を跨ぐ分は
// 両側の断片をそれぞれ返す（グリーンランド・南極・アゾレス等）。
function ringPieces(rawRing) {
  let ring = unwrapRing(rawRing.map(([lon, lat]) => [lon, lat]));
  if (ring.length && ring[0][0] === ring[ring.length - 1][0]
    && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
  const pieces = [];
  for (const k of [-360, 0, 360]) {
    const shifted = k ? ring.map(([lon, lat]) => [lon + k, lat]) : ring;
    const clipped = clipRing(shifted, BBOX);
    if (clipped.length < 3) continue;
    const out = finishRing(clipped);
    if (out) pieces.push(out);
  }
  return pieces;
}

// 手書き補完リング（2026-12-24に9件、2026-12-26に21件追加して計30件）: Natural Earth 50m原典に
// 島影が無い環礁・小島拠点。実寸より誇張した小ポリゴン（半径約0.03〜0.16度。石垣島・
// サンタクルーズ・コディアック・コロンバンガラは実島の大きさに寄せ中心を拠点からずらす）で、
// 拠点座標が陸判定になる。カントンは北西約0.03度の海路ゲートを内包しないよう中心を南東へずらす。
// 経度は [-30,330) 表現。生成物の末尾へそのまま追加する（再生成で消えない）。
const SUPPLEMENT_RINGS = [
  [[24.737, 141.3814], [24.7751, 141.3895], [24.8102, 141.3412], [24.8437, 141.2916], [24.823, 141.2586], [24.7838, 141.2662], [24.7365, 141.2895], [24.7307, 141.342]], // 硫黄島,
  [[19.3074, 166.7487], [19.3198, 166.6971], [19.3253, 166.6438], [19.3055, 166.5795], [19.2779, 166.5812], [19.2502, 166.5873], [19.2563, 166.6559], [19.2776, 166.7065]], // ウェーク,
  [[28.21, 182.6968], [28.2422, 182.675], [28.2687, 182.63], [28.2399, 182.5882], [28.21, 182.5568], [28.1714, 182.576], [28.1687, 182.63], [28.1691, 182.6872]], // ミッドウェー,
  [[16.7419, 190.5143], [16.7696, 190.5063], [16.7615, 190.4616], [16.7429, 190.4291], [16.7134, 190.408], [16.7017, 190.444], [16.6939, 190.4797], [16.7152, 190.517]], // ジョンストン,
  [[5.88, 197.9962], [5.9022, 197.9719], [5.9053, 197.92], [5.9049, 197.8619], [5.88, 197.8562], [5.8598, 197.8729], [5.8453, 197.92], [5.8625, 197.9609]], // パルミラ,
  [[11.4748, 162.4439], [11.5237, 162.4075], [11.5696, 162.3686], [11.5615, 162.3027], [11.5188, 162.2797], [11.466, 162.2676], [11.444, 162.335], [11.4415, 162.395]], // エニウェトク,
  [[9.4777, 170.2994], [9.498, 170.276], [9.4909, 170.2209], [9.4526, 170.1908], [9.4143, 170.1635], [9.4019, 170.2038], [9.4184, 170.2547], [9.4462, 170.3108]], // ウォッジェ,
  [[9.38, 167.5269], [9.4134, 167.5291], [9.4238, 167.476], [9.4266, 167.4288], [9.4025, 167.3989], [9.3737, 167.4288], [9.345, 167.4621], [9.3549, 167.5095]], // ロイ＝ナムル,
  [[7.3737, 143.9651], [7.3893, 143.9289], [7.3841, 143.8876], [7.3642, 143.8418], [7.3327, 143.8523], [7.3071, 143.8685], [7.309, 143.9149], [7.34, 143.9409]], // ウォレアイ,
  [[10.0037, 139.7527], [10.0443, 139.7291], [10.0731, 139.686], [10.0615, 139.6415], [10.0353, 139.6117], [9.9962, 139.632], [9.9658, 139.6738], [9.9744, 139.7222]], // ウルシー,
  [[5.8759, 169.7029], [5.917, 169.6973], [5.9577, 169.6664], [5.9691, 169.6192], [5.965, 169.5758], [5.9231, 169.5814], [5.8815, 169.613], [5.8684, 169.6619]], // ヤルート,
  [[8.7135, 171.2791], [8.7263, 171.2352], [8.7129, 171.1904], [8.6838, 171.1566], [8.6508, 171.1686], [8.6301, 171.2037], [8.6451, 171.2514], [8.6763, 171.2821]], // マロエラップ,
  [[6.1566, 171.9931], [6.1764, 171.958], [6.1821, 171.9056], [6.1557, 171.8625], [6.1237, 171.8484], [6.1048, 171.8834], [6.0984, 171.9342], [6.1239, 171.9788]], // ミリ,
  [[1.488, 173.0882], [1.4911, 173.0468], [1.4741, 172.9995], [1.4424, 172.9748], [1.4112, 172.9706], [1.4075, 173.0126], [1.4272, 173.0588], [1.4587, 173.0926]], // タラワ,
  [[3.0336, 173.053], [3.0709, 173.0444], [3.1062, 173.0109], [3.1149, 172.9651], [3.1056, 172.9283], [3.0691, 172.9362], [3.0314, 172.9677], [3.0213, 173.017]], // マキン,
  [[-2.8316, 188.4538], [-2.7974, 188.412], [-2.7792, 188.3569], [-2.7962, 188.3189], [-2.8283, 188.3038], [-2.8637, 188.3469], [-2.8819, 188.4036], [-2.865, 188.4433]], // カントン,
  [[7.1367, 171.3765], [7.1557, 171.3472], [7.1617, 171.2972], [7.1464, 171.2514], [7.1232, 171.2219], [7.104, 171.2523], [7.0972, 171.3029], [7.1132, 171.3497]], // マジュロ,
  [[0.4031, 173.9118], [0.4312, 173.8789], [0.4442, 173.8348], [0.4258, 173.8038], [0.3971, 173.7925], [0.3698, 173.8221], [0.3549, 173.8655], [0.3724, 173.8995]], // アベママ,
  [[8.7096, 167.7599], [8.7498, 167.7541], [8.786, 167.7251], [8.7932, 167.6841], [8.7815, 167.6484], [8.7401, 167.6548], [8.7017, 167.6838], [8.695, 167.7267]], // クェゼリン,
  [[24.4276, 124.3031], [24.4734, 124.2528], [24.4739, 124.1802], [24.4384, 124.1148], [24.3749, 124.1065], [24.3225, 124.1443], [24.327, 124.2196], [24.362, 124.2843]], // 石垣島,
  [[27.0861, 142.2296], [27.1121, 142.2175], [27.1292, 142.1929], [27.1165, 142.1668], [27.0938, 142.1517], [27.0689, 142.1638], [27.0516, 142.1871], [27.0622, 142.2143]], // 父島,
  [[-9.1238, 160.197], [-9.0951, 160.1887], [-9.07, 160.1622], [-9.0659, 160.1288], [-9.0757, 160.102], [-9.1048, 160.1117], [-9.1306, 160.1375], [-9.1349, 160.1717]], // ツラギ,
  [[-10.7226, 165.8818], [-10.6561, 165.8547], [-10.6152, 165.78], [-10.6099, 165.692], [-10.6601, 165.6482], [-10.7262, 165.6589], [-10.7639, 165.7402], [-10.7684, 165.8265]], // サンタクルーズ,
  [[-4.4338, 154.238], [-4.4101, 154.2042], [-4.4044, 154.1584], [-4.4318, 154.1293], [-4.4659, 154.1232], [-4.4881, 154.1569], [-4.496, 154.2018], [-4.469, 154.233]], // グリーン島,
  [[-1.6441, 150.1469], [-1.6248, 150.121], [-1.6179, 150.0772], [-1.6331, 150.0373], [-1.656, 150.0117], [-1.6755, 150.0385], [-1.6828, 150.0829], [-1.6673, 150.1237]], // エミラウ,
  [[7.0272, 134.2918], [7.0301, 134.2581], [7.0155, 134.2198], [6.982, 134.2046], [6.9536, 134.2091], [6.9513, 134.2422], [6.9648, 134.2799], [6.9984, 134.2975]], // ペリリュー,
  [[57.786, 207.6363], [57.8363, 207.5698], [57.8279, 207.478], [57.7765, 207.3987], [57.6979, 207.3942], [57.6384, 207.4469], [57.6532, 207.5416], [57.7043, 207.6189]], // コディアック,
  [[-10.5856, 142.257], [-10.5647, 142.2441], [-10.5502, 142.2202], [-10.5579, 142.1967], [-10.5745, 142.1838], [-10.5948, 142.1967], [-10.6095, 142.2198], [-10.6031, 142.2444]], // 木曜島,
  [[0.7984, 127.4278], [0.8269, 127.4058], [0.8368, 127.3718], [0.815, 127.3444], [0.7815, 127.3317], [0.7535, 127.3545], [0.7437, 127.3882], [0.7653, 127.4152]], // テルナテ,
  [[-7.9388, 157.2063], [-7.89, 157.1513], [-7.8961, 157.0901], [-7.9416, 157.0363], [-8.03, 157.021], [-8.1203, 157.0346], [-8.1654, 157.0897], [-8.1715, 157.1516], [-8.1156, 157.201], [-8.03, 157.2245]], // コロンバンガラ
];

function build(geojson) {
  if (!geojson || !Array.isArray(geojson.features)) throw new Error('入力GeoJSONに features がありません');
  const rings = [];
  const holes = [];
  for (const f of geojson.features) {
    const geom = f.geometry;
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) {
      throw new Error(`未対応の形状種別: ${geom && geom.type}（Polygon/MultiPolygon のみ）`);
    }
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const poly of polys) {
      rings.push(...ringPieces(poly[0]));
      // 穴（カスピ海のみ）は別配列へ。消費側は nonzero 塗り・偶奇判定で差し引く
      for (let h = 1; h < poly.length; h++) holes.push(...ringPieces(poly[h]));
    }
  }
  rings.push(...SUPPLEMENT_RINGS.map((r) => r.map((pt) => pt.slice())));
  return { rings, holes }; // [[lat,lon]...]
}

function toJs(rings, holes) {
  // ×10,000整数化＋デルタ符号化: 先頭点だけ絶対値、以降は前点との差分。
  // 小数4桁を超える座標が来たら黙って丸めず生成を止める（精度不変の担保）。
  const encodeRing = (ring) => {
    const out = [];
    let prevLat = 0;
    let prevLon = 0;
    for (const [lat, lon] of ring) {
      const latInt = Math.round(lat * 10000);
      const lonInt = Math.round(lon * 10000);
      if (Math.abs(lat * 10000 - latInt) > 1e-6 || Math.abs(lon * 10000 - lonInt) > 1e-6) {
        throw new Error(`座標が小数4桁を超えています: [${lat}, ${lon}]（整数化で精度が落ちるため生成を中止）`);
      }
      out.push(latInt - prevLat, lonInt - prevLon);
      prevLat = latInt;
      prevLon = lonInt;
    }
    return `[${out.join(',')}],`;
  };
  const lines = [
    '// Natural Earth 50m land（パブリックドメイン）を全球で切り出し・簡略化した海岸線データ',
    '// 経度は [-30,330) 表現（継ぎ目は大西洋）。各リングは先頭点の絶対値×10,000と',
    '// 以降のデルタ×10,000の整数列で、下の復号で [lat,lon,lat,lon,...] 平坦配列へ戻す',
    '// （tools/build-coastline.js で再生成。手で編集しない。末尾30リングは環礁・小島の手書き補完）',
    '(function(global){',
    '  const dec = (rows) => rows.map((r) => {',
    '    const out = new Array(r.length);',
    '    let la = 0, lo = 0;',
    '    for (let i = 0; i < r.length; i += 2) { la += r[i]; lo += r[i + 1]; out[i] = la / 10000; out[i + 1] = lo / 10000; }',
    '    return out;',
    '  });',
    '  global.SolomonCoastline = dec(['
  ];
  for (const r of rings) lines.push(encodeRing(r));
  lines.push('  ]);');
  lines.push('  global.SolomonCoastlineHoles = dec([');
  for (const r of holes) lines.push(encodeRing(r));
  lines.push('  ]);');
  lines.push("})(typeof window!=='undefined'?window:globalThis);");
  return lines.join('\n') + '\n';
}

async function loadInput() {
  // 未知の引数を黙って無視しない（--chek 等のタイプミスで生成物を上書きしないため）
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') continue;
    if (args[i] === '--input') { i++; continue; }
    throw new Error(`未知の引数: ${args[i]}（使い方: node tools/build-coastline.js [--check] [--input <GeoJSONパス>]）`);
  }
  const idx = process.argv.indexOf('--input');
  let buf;
  if (idx >= 0) {
    if (!process.argv[idx + 1]) throw new Error('--input のパスがありません');
    try { buf = fs.readFileSync(process.argv[idx + 1]); } catch (e) {
      throw new Error(`--input を読めません: ${process.argv[idx + 1]}（${e.message}）。`
        + 'Natural Earth 50m land GeoJSON のパスを指定してください');
    }
  } else {
    let res;
    try {
      res = await globalThis.fetch(INPUT_URL, { signal: globalThis.AbortSignal.timeout(30000) });
    } catch (e) {
      throw new Error(`入力取得失敗: ${e.message}（${INPUT_URL}）。ネットワークを確認するか、`
        + '入手済みの GeoJSON を --input <パス> で指定してください');
    }
    if (!res.ok) throw new Error(`入力取得失敗: HTTP ${res.status} ${INPUT_URL}。`
      + '入手済みの GeoJSON があれば --input <パス> で指定してください');
    buf = Buffer.from(await res.arrayBuffer());
  }
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (sha !== INPUT_SHA256) {
    throw new Error(`入力SHA256不一致: ${sha}（期待 ${INPUT_SHA256}）。入力が変わった場合は`
      + '差分を確認してから INPUT_SHA256 を更新すること');
  }
  try { return JSON.parse(buf.toString('utf8')); } catch (e) {
    throw new Error(`入力GeoJSONを解析できません: ${e.message}`);
  }
}

(async () => {
  const { rings, holes } = build(await loadInput());
  const verts = rings.reduce((acc, r) => acc + r.length, 0);
  const holeVerts = holes.reduce((acc, r) => acc + r.length, 0);
  const out = toJs(rings, holes);
  const target = path.join(__dirname, '..', 'map', 'coastline-data.js');
  if (process.argv.includes('--check')) {
    const cur = fs.readFileSync(target, 'utf8');
    if (cur !== out) {
      console.error('map/coastline-data.js が再生成結果と一致しません。再生成してください。');
      process.exit(1);
    }
    console.log(`map/coastline-data.js 照合OK: ${rings.length}リング ${verts}頂点 穴${holes.length}件 ${holeVerts}頂点 ${Buffer.byteLength(out)}バイト`);
  } else {
    fs.writeFileSync(target, out);
    console.log(`map/coastline-data.js を生成: ${rings.length}リング ${verts}頂点 穴${holes.length}件 ${holeVerts}頂点 ${Buffer.byteLength(out)}バイト`);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
