// 兵器図鑑イラストの登録一覧（manifest）を生成・検証する。
// 実行: node tools/build-weapon-art-manifest.js（生成）
//       node tools/build-weapon-art-manifest.js --check（書き込まず検証のみ。CI用）
// 画像の置き場所（カタログキーそのままの命名）:
//   assets/weapon-art/ship/<艦級キー>.webp       艦艇の通常絵（1280x480）
//   assets/weapon-art/ship/<艦級キー>_fire.webp  艦艇の火災絵（1280x480）
//   assets/weapon-art/ship/<艦級キー>_submerged.webp
//                                                潜水艦の潜行絵（1280x480、艦種SSのみ）
//   assets/weapon-art/ship/<艦級キー>_refit.webp
//                                                改装後通常絵（1280x480、艦艇のみ。
//                                                艦級定義 artRefitMod の施工済みで切替）
//   assets/weapon-art/ship/<艦級キー>_refit_fire.webp
//                                                改装後火災絵（1280x480、艦艇のみ）
//   assets/weapon-art/air/<機種キー>.webp        航空機の通常絵（1280x720）
//   assets/weapon-art/ground/<装備キー>.webp     陸上装備の通常絵（1280x720）
//   assets/weapon-art/{ship,air,ground}/<キー>_era.webp
//                                                年代絵（カタログ定義
//                                                artEraSwitchYear より前の姿。
//                                                通常絵が切替年以降の姿）
// ひとつ追加する手順: 画像を置く → このツールを実行 → node tools/bump-version.js → push
// → ブラウザで図鑑詳細・艦艇詳細の表示を目視確認する。
// 本体破損（ヘッダ正常・画素データ破損）は表示側フォールバックでは検知
// できないため、このツールが外部デコーダ（dwebp / python3+Pillow）で
// 全件デコード検証する（2026-12-25）。デコーダが無い環境では警告を出して
// 従来動作になり、その場合は目視確認が唯一の担保になる。
// 環境変数 WEAPON_ART_WEBP_DECODER=dwebp|pillow|none で明示指定できる。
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
const os = require('os');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const ART_ROOT = path.join(root, 'assets', 'weapon-art');
const OUT = path.join(root, 'ui', 'weapon-art-manifest.js');
const MAX_BYTES = 256 * 1024;

// カタログキーを実データから読む（harness と同じ vm 方式の最小セット）
function loadCatalogKeys() {
  global.window = globalThis;
  ['game/rng.js', 'game/constants.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js',
    'data/aircraft.js', 'data/ground.js'].forEach((f) => {
    vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
  });
  return {
    ship: new Set(Object.keys(globalThis.SolomonShips.SHIP_CLASSES)),
    shipClasses: globalThis.SolomonShips.SHIP_CLASSES,
    refitPresets: globalThis.SolomonShips.REFIT_PRESETS || {},
    air: new Set(Object.keys(globalThis.SolomonAircraft.AIRCRAFT_TYPES)),
    ground: new Set(Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES)),
    specs: {
      ship: globalThis.SolomonShips.SHIP_CLASSES,
      air: globalThis.SolomonAircraft.AIRCRAFT_TYPES,
      ground: globalThis.SolomonGround.GROUND_WEAPON_TYPES
    }
  };
}

// WebP の寸法を読む（VP8X / VP8 / VP8L）。読めなければ null。
// RIFFサイズと全チャンクの整合も見る（切断・偽ヘッダを弾くため）。
// 図鑑絵は静止画前提なので、アニメーションと EXIF/XMP メタデータは
// 登録不可（メタデータが base64 埋め込みでそのまま公開されるため）。
function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF'
    || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const riffEnd = buf.readUInt32LE(4) + 8;
  if (riffEnd > buf.length || riffEnd < buf.length - 1) return null;
  const frameSize = (type, payload, size) => {
    if (type === 'VP8 ') {
      if (size < 10 || buf[payload + 3] !== 0x9d || buf[payload + 4] !== 0x01
        || buf[payload + 5] !== 0x2a) return null;
      return { width: buf.readUInt16LE(payload + 6) & 0x3fff,
        height: buf.readUInt16LE(payload + 8) & 0x3fff };
    }
    if (type === 'VP8L') {
      if (size < 5 || buf[payload] !== 0x2f) return null;
      const bits = buf.readUInt32LE(payload + 1);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
    return null;
  };
  let canvas = null;
  let frame = null;
  for (let pos = 12; pos < riffEnd;) {
    if (pos + 8 > riffEnd) return null;
    const type = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const payload = pos + 8;
    const next = payload + size + (size % 2);
    if (payload + size > riffEnd || next > riffEnd + 1) return null;
    if (type === 'ANIM' || type === 'ANMF' || type === 'EXIF' || type === 'XMP ') return null;
    if (pos === 12 && type === 'VP8X') {
      if (size < 10) return null;
      // VP8X フラグ: XMP=0x04 / EXIF=0x08 / アニメーション=0x02
      if (buf[payload] & 0x0e) return null;
      canvas = { width: 1 + buf.readUIntLE(payload + 4, 3),
        height: 1 + buf.readUIntLE(payload + 7, 3) };
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (frame) return null; // 静止画のフレームは1つだけ
      frame = frameSize(type, payload, size);
      if (!frame) return null;
    } else if (pos === 12) {
      return null; // 先頭は VP8X / VP8 / VP8L のいずれか
    }
    pos = next;
  }
  if (!frame) return null;
  if (canvas && (canvas.width !== frame.width || canvas.height !== frame.height)) return null;
  return frame;
}

function expectedArtSize(kind) {
  return kind === 'ship' ? [1280, 480] : [1280, 720];
}

function artSizeError(kind, size) {
  const [width, height] = expectedArtSize(kind);
  if (size.width === width && size.height === height) return null;
  const label = kind === 'ship' ? '艦艇' : kind === 'air' ? '航空機' : '陸上装備';
  return `${label}イラストは${width}x${height}にしてください（現在 ${size.width}x${size.height}）`;
}

// WebP本体のデコード検証（2026-12-25 保守性）。
// ヘッダ・チャンク整合だけでは画素データ破損を検知できないため、
// 外部デコーダで全件実際にデコードする。新規npm依存は入れない。
// 戻り値: { decoder: 'dwebp'|'pillow'|null, failures: [rel, ...] }
function decodeCheckWebps(targets) {
  if (!targets.length) return { decoder: null, failures: [] };
  const forced = (process.env.WEAPON_ART_WEBP_DECODER || '').trim().toLowerCase();
  if (forced === 'none') return { decoder: null, failures: [], disabled: true };
  if (forced && !['dwebp', 'pillow'].includes(forced)) {
    return { decoder: null, failures: [],
      decoderError: `WEAPON_ART_WEBP_DECODER「${forced}」は未対応です（dwebp / pillow / none）` };
  }
  const probe = (cmd, args) => {
    const r = spawnSync(cmd, args, { encoding: 'utf8' });
    return !r.error && r.status === 0;
  };
  const available = {
    dwebp: () => probe('dwebp', ['-version']),
    pillow: () => probe('python3', ['-c', 'import PIL.Image'])
  };
  if (forced && !available[forced]()) {
    return { decoder: forced, failures: [],
      decoderError: `指定されたデコーダ（${forced}）が使えません` };
  }
  let decoder = null;
  if (forced === 'dwebp' || (!forced && available.dwebp())) decoder = 'dwebp';
  else if (forced === 'pillow' || (!forced && available.pillow())) decoder = 'pillow';
  if (!decoder) return { decoder: null, failures: [] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weapon-art-decode-'));
  try {
    const files = targets.map((t, i) => {
      const file = path.join(tmp, `${i}.webp`);
      fs.writeFileSync(file, t.buf);
      return file;
    });
    if (decoder === 'pillow') {
      const script = [
        'import sys',
        'from PIL import Image',
        'bad = []',
        'for f in sys.argv[1:]:',
        '    try:',
        '        with Image.open(f) as im:',
        '            if im.format != "WEBP": raise ValueError(im.format)',
        '            im.load()',
        '    except Exception:',
        '        bad.append(f)',
        'for f in bad: print(f)',
      ].join('\n');
      const r = spawnSync('python3', ['-c', script, ...files], { encoding: 'utf8' });
      if (r.error || r.status !== 0) {
        return { decoder, failures: [], decoderError: String(r.stderr || r.error || `exit ${r.status}`).trim() };
      }
      const bad = new Set(r.stdout.split('\n').map((x) => x.trim()).filter(Boolean));
      return { decoder, failures: targets.filter((t, i) => bad.has(files[i])).map((t) => t.rel) };
    }
    const failures = [];
    for (let i = 0; i < files.length; i++) {
      const out = path.join(tmp, `${i}.ppm`);
      const r = spawnSync('dwebp', [files[i], '-o', out], { encoding: 'utf8' });
      if (r.error) {
        return { decoder, failures: [], decoderError: String(r.error.message || r.error) };
      }
      if (r.status !== 0) failures.push(targets[i].rel);
    }
    return { decoder, failures };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const unknown = args.filter((a) => a !== '--check');
  if (unknown.length) {
    console.error(`不明な引数です: ${unknown.join(' ')}（使い方: node tools/build-weapon-art-manifest.js [--check]）`);
    process.exit(2);
  }
  const catalogs = loadCatalogKeys();
  const errors = [];
  const found = { ship: [], shipFire: [], shipSubmerged: [], shipRefit: [], shipRefitFire: [], shipEra: [], air: [], airEra: [], ground: [], groundEra: [] };
  const sizes = { ship: {}, shipFire: {}, shipSubmerged: {}, shipRefit: {}, shipRefitFire: {}, shipEra: {}, air: {}, airEra: {}, ground: {}, groundEra: {} }; // [幅, 高さ, 内容ハッシュ]
  const artHash = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const shortHash = (buf) => artHash(buf).slice(0, 8);
  const pendingSvg = []; // 検証を全件通してから書く（二相化）
  const hashOwners = []; // 同一画像を別キーへ誤登録する事故を検出する
  const decodeTargets = []; // デコード検証対象（WebP原本と、原本なしSVGの内包WebP）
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
      // カタログキー自体が _fire / _submerged / _refit で終わる将来の兵器でも
      // 通常絵を登録できるよう、完全一致キーを接尾辞判定より先に見る。
      // _refit_fire は _fire より先に判定する。
      if (!catalogs[kind].has(key) && key.endsWith('_refit_fire')) {
        if (kind !== 'ship') { errors.push(`${rel}: 改装後火災絵は艦艇のみです`); return; }
        key = key.slice(0, -'_refit_fire'.length);
        bucket = 'shipRefitFire';
      } else if (!catalogs[kind].has(key) && key.endsWith('_refit')) {
        if (kind !== 'ship') { errors.push(`${rel}: 改装後絵は艦艇のみです`); return; }
        key = key.slice(0, -'_refit'.length);
        bucket = 'shipRefit';
      } else if (!catalogs[kind].has(key) && key.endsWith('_submerged')) {
        if (kind !== 'ship') { errors.push(`${rel}: 潜行絵は艦艇のみです`); return; }
        key = key.slice(0, -'_submerged'.length);
        bucket = 'shipSubmerged';
      } else if (!catalogs[kind].has(key) && key.endsWith('_fire')) {
        if (kind !== 'ship') { errors.push(`${rel}: 火災絵は艦艇のみです`); return; }
        key = key.slice(0, -'_fire'.length);
        bucket = 'shipFire';
      } else if (!catalogs[kind].has(key) && key.endsWith('_era')) {
        key = key.slice(0, -'_era'.length);
        bucket = `${kind}Era`;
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
          const sizeError = artSizeError(kind, size);
          if (sizeError) errors.push(`${rel}: ${sizeError}`);
          found[bucket].push(key);
          sizes[bucket][key] = [size.width, size.height, shortHash(buf)];
          hashOwners.push([artHash(buf), rel]);
          decodeTargets.push({ rel, buf });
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
      sizes[bucket][key] = [size.width, size.height, shortHash(buf)];
      hashOwners.push([artHash(buf), rel]);
      decodeTargets.push({ rel, buf });
      const sizeError = artSizeError(kind, size);
      if (sizeError) errors.push(`${rel}: ${sizeError}`);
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
  found.shipRefit.forEach((key) => {
    if (!found.ship.includes(key)) {
      errors.push(`assets/weapon-art/ship/${key}_refit: 通常絵 ${key} がありません（改装後絵だけの登録は不可）`);
    }
    // artRefitMod は単一キーか複数キーの配列（どれか施工済みで切替。
    // 神州丸は aa_defense／aa_1944 のどちらでも改装後絵になる）。
    const artRefitMods = [].concat(catalogs.shipClasses[key]?.artRefitMod || []);
    if (!artRefitMods.length) {
      errors.push(`assets/weapon-art/ship/${key}_refit: 艦級定義に artRefitMod（切替条件の改装キー）がありません`);
    }
    artRefitMods.forEach((artRefitMod) => {
      if (!catalogs.refitPresets[artRefitMod]) {
        // 切替条件が実在しない改装キーだと、登録できても改装後絵へ
        // 永遠に切り替わらない（2026-12-24監査で検証不足を是正）。
        errors.push(`assets/weapon-art/ship/${key}_refit: artRefitMod「${artRefitMod}」は実在しない改装キーです`);
      } else if (!(catalogs.shipClasses[key].refitOptions || []).includes(artRefitMod)) {
        // 変換型プリセットは完了時に mods へ残らないため切替条件に
        // できない。同一艦級で施工できる改装だけを条件にする。
        errors.push(`assets/weapon-art/ship/${key}_refit: artRefitMod「${artRefitMod}」はこの艦級の改装候補（refitOptions）にありません`);
      }
    });
  });
  found.shipRefitFire.forEach((key) => {
    if (!found.shipRefit.includes(key)) {
      errors.push(`assets/weapon-art/ship/${key}_refit_fire: 改装後絵 ${key}_refit がありません（改装後火災絵だけの登録は不可）`);
    }
  });
  // 年代絵は通常絵と切替年（artEraSwitchYear）が揃って初めて切り替わる。
  // 切替年が欠落・異常だと登録できても永遠に表示されないため弾く。
  ['ship', 'air', 'ground'].forEach((kind) => {
    found[`${kind}Era`].forEach((key) => {
      if (!found[kind].includes(key)) {
        errors.push(`assets/weapon-art/${kind}/${key}_era: 通常絵 ${key} がありません（年代絵だけの登録は不可）`);
      }
      const switchYear = catalogs.specs[kind][key]?.artEraSwitchYear;
      if (switchYear == null) {
        errors.push(`assets/weapon-art/${kind}/${key}_era: カタログ定義に artEraSwitchYear（切替年）がありません`);
      } else if (!Number.isInteger(switchYear) || switchYear < 1936 || switchYear > 1949) {
        // ゲーム年1935〜1949の範囲外では年代絵か通常絵のどちらかが
        // 永遠に表示されないため弾く。
        errors.push(`assets/weapon-art/${kind}/${key}_era: artEraSwitchYear（切替年）は1936〜1949の整数にしてください（現在: ${switchYear}）`);
      }
    });
  });
  // 逆方向: 切替年だけあって年代絵がないと、図鑑文面だけが
  // 「切り替えて表示します」と約束して実際は切り替わらない。
  ['ship', 'air', 'ground'].forEach((kind) => {
    Object.entries(catalogs.specs[kind] || {}).forEach(([key, spec]) => {
      if (spec?.artEraSwitchYear != null && !found[`${kind}Era`].includes(key)) {
        errors.push(`assets/weapon-art/${kind}/${key}_era: artEraSwitchYear があるのに年代絵が登録されていません`);
      }
      // 接尾辞キー共存: 基底キーと <基底>_era 等が両方カタログにあると
      // variant ファイルが通常絵として解釈され、年代絵等へ到達できない。
      ['_era', '_fire', '_submerged', '_refit', '_refit_fire'].forEach((suffix) => {
        if (key.endsWith(suffix)) {
          const base = key.slice(0, -suffix.length);
          if (catalogs[kind].has(base)) {
            errors.push(`assets/weapon-art/${kind}/${key}: 基底キー ${base} と接尾辞キー ${key} が共存すると ${base}${suffix} の variant 絵を登録できません`);
          }
        }
      });
    });
  });
  if (errors.length) {
    console.error('兵器イラストの検証に失敗しました。SVG・manifestとも書き換えていません。');
    errors.forEach((e) => console.error(`  NG  ${e}`));
    process.exit(1);
  }
  const decode = decodeCheckWebps(decodeTargets);
  if (decode.decoderError) {
    console.error('兵器イラストのデコード検証を実行できませんでした。SVG・manifestとも書き換えていません。');
    console.error(`  NG  デコーダ${decode.decoder ? `（${decode.decoder}）` : ''}: ${decode.decoderError}`);
    process.exit(1);
  }
  if (decode.failures.length) {
    console.error('兵器イラストのデコード検証に失敗しました。SVG・manifestとも書き換えていません。');
    decode.failures.forEach((rel) => console.error(`  NG  ${rel}: WebP本体をデコードできません（破損の疑い）`));
    process.exit(1);
  }
  if (!decode.decoder && decodeTargets.length) {
    console.warn(decode.disabled
      ? '警告: WEAPON_ART_WEBP_DECODER=none のため、本体破損のデコード検証は未実施です。'
        + 'ブラウザでの目視確認を必ず行ってください。'
      : '警告: WebPデコーダ（dwebp / python3+Pillow）が無いため、'
        + '本体破損のデコード検証は未実施です。ブラウザでの目視確認を必ず行ってください。');
  }
  if (!checkOnly) pendingSvg.forEach(([file, svg]) => fs.writeFileSync(file, svg));
  const table = (bucket) => `{${[...found[bucket]].sort().map((k) => `'${k}':[${sizes[bucket][k][0]},${sizes[bucket][k][1]},'${sizes[bucket][k][2]}']`).join(',')}}`;
  const body = `// 生成ファイル: 手で編集しないでください。
// 再生成: node tools/build-weapon-art-manifest.js
// 画像は assets/weapon-art/{ship,air,ground}/<カタログキー>.svg
// （WebP埋め込みSVG。艦艇の火災絵は <艦級キー>_fire.svg、
// 潜水艦の潜行絵は <艦級キー>_submerged.svg、改装後絵は
// <艦級キー>_refit.svg / <艦級キー>_refit_fire.svg、年代絵は
// <キー>_era.svg。切替年はカタログ定義 artEraSwitchYear）。
// 登録がない兵器は現行表示に
// フォールバックします。
(function(global) {
  const manifest = {
    ship: ${table('ship')},
    shipFire: ${table('shipFire')},
    shipSubmerged: ${table('shipSubmerged')},
    shipRefit: ${table('shipRefit')},
    shipRefitFire: ${table('shipRefitFire')},
    shipEra: ${table('shipEra')},
    air: ${table('air')},
    airEra: ${table('airEra')},
    ground: ${table('ground')},
    groundEra: ${table('groundEra')}
  };
  // kind は 'ship' | 'air' | 'ground'。第3引数は variant:
  // 'normal'（通常絵）| 'fire'（艦艇の火災絵）| 'submerged'（潜水艦の潜行絵）|
  // 'refit'（改装後通常絵）| 'refit_fire'（改装後火災絵）|
  // 'era'（年代絵。artEraSwitchYear より前の姿）。
  // 旧形式の boolean（true=火災絵 / false=通常絵）も後方互換で受ける。
  // 登録がなければ null（呼び出し側は現行表示へフォールバックする）。
  // URLには画像内容のハッシュを付け、同名差し替えや配信前の404を
  // ブラウザキャッシュが掴み続けないようにする。
  const variantOf = (variant) => (variant === true ? 'fire'
    : variant === false || variant == null ? 'normal' : variant);
  const tableOf = (kind, variant) => {
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    if (variant === 'normal') return manifest[kind];
    if (variant === 'era') return manifest[kind + 'Era'];
    if (kind !== 'ship') return null;
    if (variant === 'fire') return manifest.shipFire;
    if (variant === 'submerged') return manifest.shipSubmerged;
    if (variant === 'refit') return manifest.shipRefit;
    if (variant === 'refit_fire') return manifest.shipRefitFire;
    return null;
  };
  // 通常絵の枠で使う variant を年代で決める。現在のゲーム年が
  // 切替年（カタログ定義 artEraSwitchYear）未満で年代絵が登録済み
  // なら 'era'、それ以外は 'normal'。年・切替年が異常値なら
  // 通常絵へ倒す（改竄セーブ等で例外を出さない）。
  manifest.normalVariantForYear = function(kind, key, year, switchYear) {
    // 年・切替年は整数のときだけ年代判定する（null・文字列・小数等の
    // 異常値は Number() 変換で 0 等にならず通常絵へ倒す）。
    if (!Number.isInteger(year) || !Number.isInteger(switchYear)
      || year < 1935 || year > 1949 || switchYear < 1936 || switchYear > 1949
      || year >= switchYear) return 'normal';
    return manifest.path(kind, key, 'era') ? 'era' : 'normal';
  };
  manifest.path = function(kind, key, variant) {
    if (typeof key !== 'string' || !/^[a-z0-9_]+$/.test(key)) return null;
    const v2 = variantOf(variant);
    const table2 = tableOf(kind, v2);
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    if (!v) return null;
    const suffix = v2 === 'fire' ? '_fire' : v2 === 'submerged' ? '_submerged'
      : v2 === 'refit' ? '_refit' : v2 === 'refit_fire' ? '_refit_fire'
      : v2 === 'era' ? '_era' : '';
    return \`assets/weapon-art/\${kind}/\${key}\${suffix}.svg?v=\${v[2]}\`;
  };
  // 登録画像の寸法 [幅, 高さ]。表示側が縦横比を予約し、読み込み時の
  // ずれと枠との比率違いによる上下帯を防ぐ。未登録は null。
  manifest.size = function(kind, key, variant) {
    if (typeof key !== 'string' || !/^[a-z0-9_]+$/.test(key)) return null;
    const table2 = tableOf(kind, variantOf(variant));
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    return Array.isArray(v) ? v.slice(0, 2) : null;
  };
  global.SolomonWeaponArtManifest = manifest;
})(window);
`;
  if (checkOnly) {
    // 書き込まず、生成物が現行ファイルと一致するかだけ照合する（CI用。
    // 2026-12-27 保守性・軽量化）。不一致は再生成漏れとして失敗させる。
    const stale = [];
    pendingSvg.forEach(([file, svg]) => {
      const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      if (cur !== svg) stale.push(path.relative(root, file));
    });
    const curManifest = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;
    if (curManifest !== body) stale.push(path.relative(root, OUT));
    if (stale.length) {
      console.error('兵器イラスト生成物が現行ファイルと一致しません。再生成してください: node tools/build-weapon-art-manifest.js');
      stale.forEach((f) => console.error(`  NG  ${f}`));
      process.exit(1);
    }
    console.log('兵器イラスト検証OK（--check: 書き込みなし・生成物一致）'
      + `（艦艇 ${found.ship.length}・火災絵 ${found.shipFire.length}・潜行絵 ${found.shipSubmerged.length}`
      + `・改装後絵 ${found.shipRefit.length}・改装後火災絵 ${found.shipRefitFire.length}`
      + `・航空機 ${found.air.length}・陸上装備 ${found.ground.length}`
      + `・年代絵 ${found.shipEra.length + found.airEra.length + found.groundEra.length}）`);
    return;
  }
  fs.writeFileSync(OUT, body);
  console.log(`ui/weapon-art-manifest.js を生成しました`
    + `（艦艇 ${found.ship.length}・火災絵 ${found.shipFire.length}・潜行絵 ${found.shipSubmerged.length}`
    + `・改装後絵 ${found.shipRefit.length}・改装後火災絵 ${found.shipRefitFire.length}`
    + `・航空機 ${found.air.length}・陸上装備 ${found.ground.length}`
      + `・年代絵 ${found.shipEra.length + found.airEra.length + found.groundEra.length}）`);
}

main();
