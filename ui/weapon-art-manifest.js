// 生成ファイル: 手で編集しないでください。
// 再生成: node tools/build-weapon-art-manifest.js
// 画像は assets/weapon-art/{ship,air,ground}/<カタログキー>.svg
// （WebP埋め込みSVG。艦艇の火災絵は <艦級キー>_fire.svg）。登録がない兵器は現行表示に
// フォールバックします。
(function(global) {
  const manifest = {
    ship: {'akagi_3deck_cv':[1280,480,'9dadeddc'],'akagi_cv':[1280,480,'e9e82b9b'],'ao_high_speed':[1280,480,'b764c624'],'asahi_ar':[1280,480,'d61bf633'],'fuso_1935_bb':[1280,480,'b0de53d0'],'kaga_3deck_cv':[1280,480,'43317a38'],'kaga_cv':[1280,480,'1dc62f69'],'lsv_shinshumaru':[1280,480,'681d1030'],'tp_aa_escort_ship':[1280,480,'30133309']},
    shipFire: {'akagi_3deck_cv':[1280,480,'2625c7df'],'akagi_cv':[1280,480,'4537386e'],'ao_high_speed':[1280,480,'148fad07'],'asahi_ar':[1280,480,'b98a0c37'],'fuso_1935_bb':[1280,480,'c9c55058'],'kaga_3deck_cv':[1280,480,'f0eed0ef'],'kaga_cv':[1280,480,'0c87df95'],'lsv_shinshumaru':[1280,480,'4a635648'],'tp_aa_escort_ship':[1280,480,'2601f9d0']},
    air: {},
    ground: {'jp_14cm_coastal':[1280,720,'6f05831b'],'jp_15cm_coastal':[1280,720,'f789d93a'],'jp_20cm_coastal':[1280,720,'cedf0bd0']}
  };
  // kind は 'ship' | 'air' | 'ground'。fire=true は艦艇の火災絵。
  // 登録がなければ null（呼び出し側は現行表示へフォールバックする）。
  // URLには画像内容のハッシュを付け、同名差し替えや配信前の404を
  // ブラウザキャッシュが掴み続けないようにする。
  manifest.path = function(kind, key, fire) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    const table2 = fire ? (kind === 'ship' ? manifest.shipFire : null) : manifest[kind];
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    if (!v) return null;
    return `assets/weapon-art/${kind}/${key}${fire ? '_fire' : ''}.svg?v=${v[2]}`;
  };
  // 登録画像の寸法 [幅, 高さ]。表示側が縦横比を予約し、読み込み時の
  // ずれと枠との比率違いによる上下帯を防ぐ。未登録は null。
  manifest.size = function(kind, key, fire) {
    if (!key || !/^[a-z0-9_]+$/.test(key)) return null;
    if (kind !== 'ship' && kind !== 'air' && kind !== 'ground') return null;
    const table2 = fire ? (kind === 'ship' ? manifest.shipFire : null) : manifest[kind];
    const v = table2 && Object.hasOwn(table2, key) ? table2[key] : null;
    return Array.isArray(v) ? v.slice(0, 2) : null;
  };
  global.SolomonWeaponArtManifest = manifest;
})(window);
