// 生成ファイル: 手で編集しないでください。
// 再生成: node tools/build-weapon-art-manifest.js
// 画像は assets/weapon-art/{ship,air,ground}/<カタログキー>.svg
// （WebP埋め込みSVG。艦艇の火災絵は <艦級キー>_fire.svg）。登録がない兵器は現行表示に
// フォールバックします。
(function(global) {
  const manifest = {
    ship: {'akagi_3deck_cv':[1280,480],'fuso_1935_bb':[1280,480],'lsv_shinshumaru':[1280,480]},
    shipFire: {'akagi_3deck_cv':[1280,480],'fuso_1935_bb':[1280,480],'lsv_shinshumaru':[1280,480]},
    air: {},
    ground: {'jp_14cm_coastal':[1280,720]}
  };
  // kind は 'ship' | 'air' | 'ground'。fire=true は艦艇の火災絵。
  // 登録がなければ null（呼び出し側は現行表示へフォールバックする）。
  manifest.path = function(kind, key, fire) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    if (fire) return kind === 'ship' && Object.hasOwn(manifest.shipFire, key) ? `assets/weapon-art/ship/${key}_fire.svg` : null;
    return Object.hasOwn(manifest[kind], key) ? `assets/weapon-art/${kind}/${key}.svg` : null;
  };
  // 登録画像の寸法 [幅, 高さ]。表示側が縦横比を予約し、読み込み時の
  // ずれと枠との比率違いによる上下帯を防ぐ。未登録は null。
  manifest.size = function(kind, key, fire) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    const table2 = fire ? (kind === 'ship' ? manifest.shipFire : null) : manifest[kind];
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    return Array.isArray(v) ? v.slice() : null;
  };
  global.SolomonWeaponArtManifest = manifest;
})(window);
