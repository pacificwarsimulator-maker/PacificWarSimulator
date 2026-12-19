// 生成ファイル: 手で編集しないでください。
// 再生成: node tools/build-weapon-art-manifest.js
// 画像は assets/weapon-art/{ship,air,ground}/<カタログキー>.svg
// （WebP埋め込みSVG。艦艇の火災絵は <艦級キー>_fire.svg）。登録がない兵器は現行表示に
// フォールバックします。
(function(global) {
  const manifest = {
    ship: {'lsv_shinshumaru':1},
    shipFire: {'lsv_shinshumaru':1},
    air: {},
    ground: {'jp_14cm_coastal':1}
  };
  // kind は 'ship' | 'air' | 'ground'。fire=true は艦艇の火災絵。
  // 登録がなければ null（呼び出し側は現行表示へフォールバックする）。
  manifest.path = function(kind, key, fire) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    if (fire) return kind === 'ship' && Object.hasOwn(manifest.shipFire, key) ? `assets/weapon-art/ship/${key}_fire.svg` : null;
    return Object.hasOwn(manifest[kind], key) ? `assets/weapon-art/${kind}/${key}.svg` : null;
  };
  global.SolomonWeaponArtManifest = manifest;
})(window);
