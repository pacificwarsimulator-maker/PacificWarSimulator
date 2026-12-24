// 海路辺の保存nm（実経路長）焼き込み表 data/sea-route-nm.js の生成ツール。
// 実行: node tools/build-sea-route-nm.js（--check で書き込まず照合のみ）
// ゲート・アプローチ・コリドー（map/sea-route.js）、海岸線（map/coastline-data.js）や辺定義（data/strategic-world.js の
// routes / RIVER_ROUTE_EDGES / SEA_ROUTE_FERRY / SEA_ROUTE_DELETED）を変えたら再生成すること。
// sea/ferry: buildSeaWaypoints の経路長（描画・艦隊移動と同じ形）/ river: 河川ポリライン長。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = globalThis;
const root = path.join(__dirname, '..');
const loadOrder = [
  'game/weather.js', 'game/rng.js', 'game/constants.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js',
  'data/aircraft.js', 'data/ground.js', 'data/tech-tree.js', 'game/historical-systems.js',
  'game/logistics.js', 'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js'
];
for (const f of loadOrder) vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });

const world = globalThis.SolomonStrategicWorld;
const logi = globalThis.SolomonLogistics;
const seaRoute = globalThis.SolomonSeaRoute;
const bases = world.createStrategicBases('long_1935_01_01');
const byId = new Map(bases.map((b) => [b.id, b]));

const table = {};
const seenKind = {};
const kinds = { sea: 0, river: 0, ferry: 0 };
for (const b of bases) {
  for (const r of b.routes || []) {
    const key = [b.id, r.to].sort().join('|');
    const dst = byId.get(r.to);
    if (!dst) throw new Error(`宛先拠点なし: ${key}`);
    const kind = r.kind || 'sea';
    if (!['sea', 'river', 'ferry'].includes(kind)) throw new Error(`未知の辺種別: ${key}=${kind}`);
    if (key in table) {
      if (seenKind[key] !== kind) throw new Error(`辺種別不一致: ${key}`);
      continue;
    }
    seenKind[key] = kind;
    kinds[kind] = (kinds[kind] || 0) + 1;
    const polylineNm = (pts) => Math.round(pts.reduce((acc, p, i) =>
      (i ? acc + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : acc), 0));
    let nm;
    if (kind === 'river') {
      nm = polylineNm([[b.lat, b.lon], ...(r.waypoints || []), [dst.lat, dst.lon]]);
    } else {
      // 方向依存を避けるため辞書順の端点から計算する（拠点行の並び替えで値が変わらない）
      const [p, q] = b.id < dst.id ? [b, dst] : [dst, b];
      const wp = seaRoute.buildSeaWaypoints([p.lat, p.lon], [q.lat, q.lon]);
      nm = polylineNm([[p.lat, p.lon], ...wp]);
    }
    if (!(nm > 0)) throw new Error(`nm不正: ${key}=${nm}`);
    table[key] = nm;
  }
}

const keys = Object.keys(table).sort();
const lines = [];
for (let i = 0; i < keys.length; i += 4) {
  lines.push('    ' + keys.slice(i, i + 4).map((k) => `'${k}': ${table[k]}`).join(', '));
}
const out = `// 海路辺の保存nm（実経路長）焼き込み表。tools/build-sea-route-nm.js で生成する。
// 手で編集しない。ゲート・アプローチ・コリドー・海岸線・辺定義を変えたら再生成すること。
// sea/ferry=ウェイポイント経路長 / river=河川ポリライン長。
// キーは拠点IDを辞書順に並べた 'a|b'。全${keys.length}辺（sea ${kinds.sea}・river ${kinds.river}・ferry ${kinds.ferry}）。
(function (global) {
  global.SolomonSeaRouteNm = {
${lines.join(',\n')}
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;
if (process.argv.includes('--check')) {
  const cur = fs.readFileSync(path.join(root, 'data/sea-route-nm.js'), 'utf8');
  if (cur !== out) { console.error('data/sea-route-nm.js が再計算結果と一致しません。再生成してください。'); process.exit(1); }
  console.log(`data/sea-route-nm.js 照合OK: 全${keys.length}辺 (sea ${kinds.sea} / river ${kinds.river} / ferry ${kinds.ferry})`);
} else {
  fs.writeFileSync(path.join(root, 'data/sea-route-nm.js'), out);
  console.log(`data/sea-route-nm.js を生成: 全${keys.length}辺 (sea ${kinds.sea} / river ${kinds.river} / ferry ${kinds.ferry})`);
}
