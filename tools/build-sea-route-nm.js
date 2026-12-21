// 海路辺の保存nm（実経路長）焼き込み表 data/sea-route-nm.js の生成ツール。
// 実行: node tools/build-sea-route-nm.js
// ゲート・アプローチ・コリドー（map/sea-route.js）や辺定義（data/strategic-world.js の
// routes / RIVER_ROUTE_EDGES / SEA_ROUTE_FERRY / SEA_ROUTE_DELETED）を変えたら再生成すること。
// sea: buildSeaWaypoints の経路長 / river: 河川ポリライン長 / ferry: 連絡船の直航距離。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = globalThis;
const root = path.join(__dirname, '..');
const loadOrder = [
  'game/weather.js', 'game/rng.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js',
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
const kinds = { sea: 0, river: 0, ferry: 0 };
for (const b of bases) {
  for (const r of b.routes || []) {
    const key = [b.id, r.to].sort().join('|');
    if (key in table) continue;
    const dst = byId.get(r.to);
    if (!dst) throw new Error(`宛先拠点なし: ${key}`);
    const kind = r.kind || 'sea';
    kinds[kind] = (kinds[kind] || 0) + 1;
    const polylineNm = (pts) => Math.round(pts.reduce((acc, p, i) =>
      (i ? acc + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : acc), 0));
    let nm;
    if (kind === 'river') {
      nm = polylineNm([[b.lat, b.lon], ...(r.waypoints || []), [dst.lat, dst.lon]]);
    } else if (kind === 'ferry') {
      nm = Math.round(logi.calcNauticalMiles(b.lat, b.lon, dst.lat, dst.lon));
    } else {
      const wp = seaRoute.buildSeaWaypoints([b.lat, b.lon], [dst.lat, dst.lon]);
      nm = polylineNm([[b.lat, b.lon], ...wp]);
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
// 手で編集しない。ゲート・アプローチ・辺定義を変えたら再生成すること。
// sea=ウェイポイント経路長 / river=河川ポリライン長 / ferry=連絡船の直航距離。
// キーは拠点IDを辞書順に並べた 'a|b'。全${keys.length}辺（sea ${kinds.sea}・river ${kinds.river}・ferry ${kinds.ferry}）。
(function (global) {
  global.SolomonSeaRouteNm = {
${lines.join(',\n')}
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;
fs.writeFileSync(path.join(root, 'data/sea-route-nm.js'), out);
console.log(`data/sea-route-nm.js を生成: 全${keys.length}辺 (sea ${kinds.sea} / river ${kinds.river} / ferry ${kinds.ferry})`);
