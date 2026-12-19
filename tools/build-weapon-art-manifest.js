// 兵器図鑑イラストの登録一覧（manifest）を生成・検証する。
// 実行: node tools/build-weapon-art-manifest.js
// 画像の置き場所（カタログキーそのままの命名）:
//   assets/weapon-art/ship/<艦級キー>.webp       艦艇の通常絵（1280x480）
//   assets/weapon-art/ship/<艦級キー>_fire.webp  艦艇の火災絵（1280x480）
//   assets/weapon-art/ship/<艦級キー>_submerged.webp
//                                                潜水艦の潜行絵（1280x480、艦種SSのみ）
//   assets/weapon-art/air/<機種キー>.webp        航空機の通常絵（幅1280以下）
//   assets/weapon-art/ground/<装備キー>.webp     陸上装備の通常絵（幅1280以下）
// ひとつ追加する手順: 画像を置く → このツールを実行 → node tools/bump-version.js → push
// → ブラウザで図鑑詳細・艦艇詳細の表示を目視確認する（ヘッダが正常で本体が
// 破損したWebPはこのツールでも表示側フォールバックでも検知できないため）。
// （コード編集は不要）。削除する場合は .webp と .svg の両方を消してから実行する
// （.svg が残ると登録は解除されない）。検証に落ちた場合は SVG・manifest とも
// 一切書き換えずに終了する（全件検証後にまとめて書く二相方式）。
//
// push経路（GitHub MCP push_files）はUTF-8テキストのみでバイナリを送れないため、
// このツールが WebP を base64 埋め込みSVG（<キー>.svg、テキスト）へ包んで生成し、
// 画面はそのSVGを表示する。WebP本体は作業コピー側の原本として残し、push対象は
// .svg と manifest。リポジトリだけを複製した環境では .svg が登録の正本になる。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const ART_ROOT = path.join(root, 'assets', 'weapon-art');
const OUT = path.join(root, 'ui', 'weapon-art-manifest.js');
const MAX_BYTES = 256 * 1024;

// カタログキーを実データから読む（harness と同じ vm 方式の最小セット）
function loadCatalogKeys() {
  global.window = globalThis;
  ['game/rng.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js',
    'data/aircraft.js', 'data/ground.js'].forEach((f) => {
    vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
  });
  return {
    ship: new Set(Object.keys(globalThis.SolomonShips.SHIP_CLASSES)),
    shipClasses: globalThis.SolomonShips.SHIP_CLASSES,
    air: new Set(Object.keys(globalThis.SolomonAircraft.AIRCRAFT_TYPES)),
    ground: new Set(Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES))
  };
}

// WebP の寸法を読む（VP8X / VP8 / VP8L）。読めなければ null。
// RIFFサイズ・先頭チャンク長の整合も見る（切断・偽ヘッダを弾くため）。
function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF'
    || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const riffSize = buf.readUInt32LE(4);
  if (riffSize + 8 > buf.length || riffSize + 8 < buf.length - 1) return null;
  const chunkSize = buf.readUInt32LE(16);
  if (20 + chunkSize > buf.length) return null;
  const type = buf.toString('ascii', 12, 16);
  if (type === 'VP8X') {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  if (type === 'VP8 ') {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (type === 'VP8L') {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  return null;
}

function main() {
  const catalogs = loadCatalogKeys();
  const errors = [];
  const found = { ship: [], shipFire: [], shipSubmerged: [], air: [], ground: [] };
  const sizes = { ship: {}, shipFire: {}, shipSubmerged: {}, air: {}, ground: {} }; // [幅, 高さ, 内容ハッシュ]
  const artHash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
  const pendingSvg = []; // 検証を全件通してから書く（二相化）
  const hashOwners = []; // 同一画像を別キーへ誤登録する事故を検出する
  ['ship', 'air', 'ground'].forEach((kind) => {
    const dir = path.join(ART_ROOT, kind);
    if (!fs.existsSync(dir)) return;
    const names = fs.readdirSync(dir).sort();
    const webpNames = new Set(names.filter((n) => n.endsWith('.webp')));
    names.forEach((name) => {
      const rel = `assets/weapon-art/${kind}/${name}`;
      if (name.startsWith('.')) {
        if (/\.(webp|svg)$/.test(name)) errors.push(`${rel}: 隠しファイルのイラストは登録できません`);
        return;
      }
      if (!fs.statSync(path.join(dir, name)).isFile()) {
        errors.push(`${rel}: ファイルではありません`); return;
      }
      const m = name.match(/^([a-z0-9_]+)\.(webp|svg)$/);
      if (!m) { errors.push(`${rel}: ファイル名は <カタログキー>.webp（小文字英数字と _）にしてください`); return; }
      let key = m[1];
      let bucket = kind;
      if (key.endsWith('_submerged')) {
        if (kind !== 'ship') { errors.push(`${rel}: 潜行絵は艦艇のみです`); return; }
        key = key.slice(0, -'_submerged'.length);
        bucket = 'shipSubmerged';
      } else if (key.endsWith('_fire')) {
        if (kind !== 'ship') { errors.push(`${rel}: 火災絵は艦艇のみです`); return; }
        key = key.slice(0, -'_fire'.length);
        bucket = 'shipFire';
      }
      if (!catalogs[kind].has(key)) { errors.push(`${rel}: カタログにないキーです（${key}）`); return; }
      if (bucket === 'shipSubmerged' && catalogs.shipClasses[key]?.role !== 'SS') {
        errors.push(`${rel}: 潜行絵は潜水艦（艦種SS）のみです（${key}）`); return;
      }
      if (m[2] === 'svg') {
        // WebP原本がある場合はそちらから再生成するので、ここでは登録だけ拾う。
        // 原本がない環境（リポジトリ複製直後）ではSVGが正本。
        if (!webpNames.has(`${m[1]}.webp`)) {
          // SVGが正本の環境でも、生成形式そのものか厳密に検証する
          // （寸法・容量・base64・余分な要素。script入り等を弾く）。
          const text = fs.readFileSync(path.join(dir, name), 'utf8');
          const sm = text.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="0 0 \1 \2"><image width="\1" height="\2" href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"\/><\/svg>\n?$/);
          if (!sm) { errors.push(`${rel}: WebP埋め込みSVGの生成形式ではありません（ツールで再生成してください）`); return; }
          const buf = Buffer.from(sm[3], 'base64');
          if (buf.toString('base64') !== sm[3]) { errors.push(`${rel}: base64として読めません`); return; }
          if (buf.length > MAX_BYTES) errors.push(`${rel}: 埋め込みWebPが上限 ${MAX_BYTES / 1024}KiB を超えています`);
          const size = webpSize(buf);
          if (!size || size.width !== Number(sm[1]) || size.height !== Number(sm[2])) {
            errors.push(`${rel}: 埋め込みWebPの寸法がSVGと一致しません`); return;
          }
          if (kind === 'ship' && (size.width !== 1280 || size.height !== 480)) {
            errors.push(`${rel}: 艦艇イラストは1280x480にしてください（現在 ${size.width}x${size.height}）`);
          }
          if (kind !== 'ship' && (size.width > 1280 || size.height > 1280)) {
            errors.push(`${rel}: 幅・高さは1280px以下にしてください（現在 ${size.width}x${size.height}）`);
          }
          found[bucket].push(key);
          sizes[bucket][key] = [size.width, size.height, artHash(buf)];
          hashOwners.push([sizes[bucket][key][2], rel]);
        }
        return;
      }
      found[bucket].push(key); // 検証失敗でも火災絵・潜行絵単独と誤判定しない
      const buf = fs.readFileSync(path.join(dir, name));
      if (buf.length > MAX_BYTES) {
        errors.push(`${rel}: ${Math.round(buf.length / 1024)}KiB は上限 ${MAX_BYTES / 1024}KiB を超えています`);
      }
      const size = webpSize(buf);
      if (!size) { errors.push(`${rel}: WebPとして読めません`); return; }
      sizes[bucket][key] = [size.width, size.height, artHash(buf)];
      hashOwners.push([sizes[bucket][key][2], rel]);
      if (kind === 'ship' && (size.width !== 1280 || size.height !== 480)) {
        errors.push(`${rel}: 艦艇イラストは1280x480にしてください（現在 ${size.width}x${size.height}）`);
      }
      if (kind !== 'ship' && (size.width > 1280 || size.height > 1280)) {
        errors.push(`${rel}: 幅・高さは1280px以下にしてください（現在 ${size.width}x${size.height}）`);
      }
      // push可能なテキスト形式（base64埋め込みSVG）を生成する
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}"`
        + ` viewBox="0 0 ${size.width} ${size.height}">`
        + `<image width="${size.width}" height="${size.height}"`
        + ` href="data:image/webp;base64,${buf.toString('base64')}"/></svg>\n`;
      pendingSvg.push([path.join(dir, `${m[1]}.svg`), svg]);
    });
  });
  const seenHash = new Map();
  hashOwners.forEach(([hash, rel]) => {
    if (seenHash.has(hash)) {
      errors.push(`${rel}: ${seenHash.get(hash)} と同一画像です（別キーへの誤登録の疑い）`);
    } else seenHash.set(hash, rel);
  });
  found.shipFire.forEach((key) => {
    if (!found.ship.includes(key)) {
      errors.push(`assets/weapon-art/ship/${key}_fire: 通常絵 ${key} がありません（火災絵だけの登録は不可）`);
    }
  });
  found.shipSubmerged.forEach((key) => {
    if (!found.ship.includes(key)) {
      errors.push(`assets/weapon-art/ship/${key}_submerged: 通常絵 ${key} がありません（潜行絵だけの登録は不可）`);
    }
  });
  if (errors.length) {
    console.error('兵器イラストの検証に失敗しました。SVG・manifestとも書き換えていません。');
    errors.forEach((e) => console.error(`  NG  ${e}`));
    process.exit(1);
  }
  pendingSvg.forEach(([file, svg]) => fs.writeFileSync(file, svg));
  const table = (bucket) => `{${[...found[bucket]].sort().map((k) => `'${k}':[${sizes[bucket][k][0]},${sizes[bucket][k][1]},'${sizes[bucket][k][2]}']`).join(',')}}`;
  const body = `// 生成ファイル: 手で編集しないでください。
// 再生成: node tools/build-weapon-art-manifest.js
// 画像は assets/weapon-art/{ship,air,ground}/<カタログキー>.svg
// （WebP埋め込みSVG。艦艇の火災絵は <艦級キー>_fire.svg、
// 潜水艦の潜行絵は <艦級キー>_submerged.svg）。登録がない兵器は現行表示に
// フォールバックします。
(function(global) {
  const manifest = {
    ship: ${table('ship')},
    shipFire: ${table('shipFire')},
    shipSubmerged: ${table('shipSubmerged')},
    air: ${table('air')},
    ground: ${table('ground')}
  };
  // kind は 'ship' | 'air' | 'ground'。第3引数は variant:
  // 'normal'（通常絵）| 'fire'（艦艇の火災絵）| 'submerged'（潜水艦の潜行絵）。
  // 旧形式の boolean（true=火災絵 / false=通常絵）も後方互換で受ける。
  // 登録がなければ null（呼び出し側は現行表示へフォールバックする）。
  // URLには画像内容のハッシュを付け、同名差し替えや配信前の404を
  // ブラウザキャッシュが掴み続けないようにする。
  const variantOf = (variant) => (variant === true ? 'fire'
    : variant === false || variant == null ? 'normal' : variant);
  const tableOf = (kind, variant) => {
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    if (variant === 'normal') return manifest[kind];
    if (kind !== 'ship') return null;
    if (variant === 'fire') return manifest.shipFire;
    if (variant === 'submerged') return manifest.shipSubmerged;
    return null;
  };
  manifest.path = function(kind, key, variant) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    const v2 = variantOf(variant);
    const table2 = tableOf(kind, v2);
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    if (!v) return null;
    const suffix = v2 === 'fire' ? '_fire' : v2 === 'submerged' ? '_submerged' : '';
    return \`assets/weapon-art/\${kind}/\${key}\${suffix}.svg?v=\${v[2]}\`;
  };
  // 登録画像の寸法 [幅, 高さ]。表示側が縦横比を予約し、読み込み時の
  // ずれと枠との比率違いによる上下帯を防ぐ。未登録は null。
  manifest.size = function(kind, key, variant) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    const table2 = tableOf(kind, variantOf(variant));
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    return Array.isArray(v) ? v.slice(0, 2) : null;
  };
  global.SolomonWeaponArtManifest = manifest;
})(window);
`;
  fs.writeFileSync(OUT, body);
  console.log(`ui/weapon-art-manifest.js を生成しました`
    + `（艦艇 ${found.ship.length}・火災絵 ${found.shipFire.length}・潜行絵 ${found.shipSubmerged.length}`
    + `・航空機 ${found.air.length}・陸上装備 ${found.ground.length}）`);
}

main();
