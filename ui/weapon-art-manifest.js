// 生成ファイル: 手で編集しないでください。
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
    ship: {'akagi_3deck_cv':[1280,480,'9dadeddc'],'akagi_cv':[1280,480,'e9e82b9b'],'ao_high_speed':[1280,480,'b764c624'],'asahi_ar':[1280,480,'d61bf633'],'ataka_gunboat':[1280,480,'bca98c1d'],'aux_gunboat':[1280,480,'c25e4373'],'aux_subchaser':[1280,480,'d5009c06'],'av_kamikawa':[1280,480,'4b2f70f1'],'fuso_1935_bb':[1280,480,'b0de53d0'],'fuso_1944_bb':[1280,480,'f707bd41'],'fuso_bb':[1280,480,'694c9383'],'hatsuharu_dd':[1280,480,'c3557bc6'],'i121_ss':[1280,480,'cf4a516c'],'ise_1935_bb':[1280,480,'b64889e4'],'ise_bb':[1280,480,'2bf3ed86'],'ise_hybrid_bb':[1280,480,'d88ce187'],'kaga_3deck_cv':[1280,480,'43317a38'],'kaga_cv':[1280,480,'1dc62f69'],'kaidai6_ss':[1280,480,'5a6890ac'],'kongo_1935_bb':[1280,480,'727b611a'],'kongo_1944_bb':[1280,480,'ef05668b'],'kongo_bb':[1280,480,'73201f87'],'kuma_cl':[1280,480,'faa5be1d'],'l_type_ss':[1280,480,'6c1ff92c'],'lexington_cv':[1280,480,'42f2e8bd'],'lsv_shinshumaru':[1280,480,'fa4d373d'],'mamiya_af':[1280,480,'0fd0facb'],'portland_ca':[1280,480,'c404a1fc'],'ryujo_1935_cv':[1280,480,'02dc7b9f'],'ryujo_cv':[1280,480,'b5ad0067'],'sendai_cl':[1280,480,'eec4d1ea'],'takao_early_ca':[1280,480,'12dd6b4f'],'tp_aa_escort_ship':[1280,480,'30133309'],'wakatake_dd':[1280,480,'0ee1cee9'],'yatsen_cl':[1280,480,'ee853225'],'yongjian_pb':[1280,480,'2a63d65a'],'yongsui_gunboat':[1280,480,'aaf0d6a6']},
    shipFire: {'akagi_3deck_cv':[1280,480,'2625c7df'],'akagi_cv':[1280,480,'4537386e'],'ao_high_speed':[1280,480,'148fad07'],'asahi_ar':[1280,480,'b98a0c37'],'ataka_gunboat':[1280,480,'e9dd856e'],'aux_gunboat':[1280,480,'a1f925b2'],'aux_subchaser':[1280,480,'b1fa3fa1'],'av_kamikawa':[1280,480,'86e3683c'],'fuso_1935_bb':[1280,480,'c9c55058'],'fuso_1944_bb':[1280,480,'c9d8bd8c'],'fuso_bb':[1280,480,'ffcb124b'],'hatsuharu_dd':[1280,480,'ef7e00bf'],'ise_1935_bb':[1280,480,'d17bcce9'],'ise_bb':[1280,480,'0fda5954'],'ise_hybrid_bb':[1280,480,'7e0455d8'],'kaga_3deck_cv':[1280,480,'f0eed0ef'],'kaga_cv':[1280,480,'0c87df95'],'kongo_1935_bb':[1280,480,'cceec42b'],'kongo_1944_bb':[1280,480,'e577e9ac'],'kongo_bb':[1280,480,'48a37e15'],'kuma_cl':[1280,480,'a784a098'],'lexington_cv':[1280,480,'9c412704'],'lsv_shinshumaru':[1280,480,'ed5a470b'],'mamiya_af':[1280,480,'f74ad0a4'],'portland_ca':[1280,480,'1ab70a3d'],'ryujo_1935_cv':[1280,480,'bf5a0795'],'ryujo_cv':[1280,480,'b6647b1d'],'sendai_cl':[1280,480,'b2f9672d'],'takao_early_ca':[1280,480,'109998fa'],'tp_aa_escort_ship':[1280,480,'2601f9d0'],'wakatake_dd':[1280,480,'a948d5a1'],'yatsen_cl':[1280,480,'ee7d4142'],'yongjian_pb':[1280,480,'6453fd5d'],'yongsui_gunboat':[1280,480,'90a69d12']},
    shipSubmerged: {'i121_ss':[1280,480,'f6ae00d0'],'kaidai6_ss':[1280,480,'009dfb15'],'l_type_ss':[1280,480,'32030950']},
    shipRefit: {'hatsuharu_dd':[1280,480,'b829b515'],'lexington_cv':[1280,480,'b3727460'],'lsv_shinshumaru':[1280,480,'9cc756ae'],'mamiya_af':[1280,480,'e350fbb4']},
    shipRefitFire: {'hatsuharu_dd':[1280,480,'b091b9a0'],'lexington_cv':[1280,480,'19c36a05'],'lsv_shinshumaru':[1280,480,'5c717bc4'],'mamiya_af':[1280,480,'db99c898']},
    shipEra: {},
    air: {'a2n_90':[1280,720,'e3309c8c'],'a4n_95':[1280,720,'dc20dff4'],'b2m_89':[1280,720,'4659cbda'],'cr32_fiat':[1280,720,'4a91ac9c'],'e7k_95':[1280,720,'183bd82b'],'f4b_4':[1280,720,'ea816a10'],'h4h_91':[1280,720,'51cb51e5'],'ki1_93_heavy':[1280,720,'2e61e8aa'],'ki2_93_twinlight':[1280,720,'009f0a40'],'ki3_93_light':[1280,720,'1b1de64c'],'p26':[1280,720,'b424fbbf'],'type91_fighter':[1280,720,'74a22b48'],'type92_fighter':[1280,720,'8a0e8d96']},
    airEra: {'p26':[1280,720,'79e9aebb']},
    ground: {'cn_152mm_coastal':[1280,720,'b5bcad4c'],'jp_14cm_coastal':[1280,720,'6f05831b'],'jp_15cm_coastal':[1280,720,'f789d93a'],'jp_20cm_coastal':[1280,720,'cedf0bd0'],'jp_cavalry':[1280,720,'21fb762c'],'type90_field_gun':[1280,720,'71ed8fa7'],'type92_hmg':[1280,720,'1672c619'],'type93_armored_car':[1280,720,'69108ac9'],'type95_hago':[1280,720,'50c1a518']},
    groundEra: {}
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
    return `assets/weapon-art/${kind}/${key}${suffix}.svg?v=${v[2]}`;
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
