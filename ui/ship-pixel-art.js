// 艦艇ドット絵ローダー（識別図譜の通常絵・艦艇詳細の火災絵）。
// 画像データ本体は艦級別ファイル ui/ship-art/<艦級キー>.js（通常絵）と
// ui/ship-art/<艦級キー>_fire.js（火災絵）に置き、対象艦級が表示された
// ときにだけ遅延読み込みする。識別図譜は通常絵のみで、火災絵は出さない。
// 起動時に読み込むのはこのローダーと登録艦級の一覧（MANIFEST）だけなので、
// 艦級が増えても起動時の読み込み量はほぼ増えない。
// GitHub push経路がUTF-8テキスト専用のため、各艦級ファイルではWebPを
// base64データURIとして埋め込む。詳細・追加手順は docs/ship-pixel-art.md。
(function (global) {
  // ドット絵登録艦級の一覧。艦級を追加したら ui/ship-art/<艦級キー>.js を作り、
  // ここへ艦級キーを1行追加する（画像データ自体はここへ書かない）。
  const MANIFEST = [
    'hosho_cv' // 鳳翔型軽空母（1935年1月、2026-12-16確定）
  ];
  // 火災絵（艦艇詳細で火災発生中のみ差し替える）登録艦級の一覧。
  // 火災絵を追加したら ui/ship-art/<艦級キー>_fire.js を作り、ここへ1行追加する。
  const FIRE_MANIFEST = [
    'hosho_cv' // 鳳翔型軽空母・後部格納庫火災（消火放水なし、2026-12-16確定方向）
  ];
  const VARIANTS = { normal: MANIFEST, fire: FIRE_MANIFEST };
  const variantOf = (variant) => (variant === 'fire' ? 'fire' : 'normal');
  const artId = (key, variant) => `${key}@${variantOf(variant)}`;
  const artFile = (key, variant) => (variantOf(variant) === 'fire' ? `${key}_fire.js` : `${key}.js`);

  const loaded = {}; // 艦級キー -> データURI（読み込み済みのみ）
  const failed = {}; // 艦級キー -> true（読み込み失敗・形式不正。以後はシルエット）
  const loading = {}; // 艦級キー -> true（読み込み中。重複読み込み防止）
  const waiters = {}; // 艦級キー -> 読み込み完了時コールバック配列

  // 自分自身の読み込みURLから、艦級別ファイルの場所とバージョンクエリを引き継ぐ。
  // これにより bump-version.js の更新が遅延読み込み側にも自動で効く。
  const selfSrc = (typeof document !== 'undefined' && document.currentScript
    && document.currentScript.src) || '';
  const versionQuery = (selfSrc.match(/\?v=[A-Za-z0-9-]+/) || [''])[0];
  const artBase = selfSrc
    ? selfSrc.replace(/ship-pixel-art\.js(?:\?.*)?$/, 'ship-art/')
    : 'ui/ship-art/';

  function isValid(src) {
    return /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(src || '');
  }

  function flush(id) {
    const callbacks = waiters[id] || [];
    delete waiters[id];
    callbacks.forEach((cb) => { try { cb(loaded[id] || null); } catch (e) { /* 表示側の失敗で読み込みを壊さない */ } });
  }

  // 艦級別ファイルから呼ばれる登録口。形式不正は壊れた画像を出さず失敗として扱う。
  function register(key, src, variant) {
    const v = variantOf(variant), id = artId(key, v);
    if (!VARIANTS[v].includes(key)) return false;
    delete loading[id];
    if (!isValid(src)) {
      // 読み込み済みの正常な画像を、不正な再登録で壊さない。
      if (!loaded[id]) failed[id] = true;
      flush(id);
      return false;
    }
    loaded[id] = src;
    delete failed[id];
    flush(id);
    return true;
  }

  // 登録艦級か（読み込み失敗済みは除く）。未登録・失敗時はシルエット表示になる。
  function has(key, variant) {
    const v = variantOf(variant);
    return VARIANTS[v].includes(key) && !failed[artId(key, v)];
  }

  // 読み込み済みデータURI。未読み込みなら null。
  function get(key, variant) {
    return loaded[artId(key, variant)] || null;
  }

  // 対象艦級のドット絵を遅延読み込みする。読み込み済みなら即時コールバック。
  // 検索の再描画で何度呼ばれても、読み込みは艦級ごとに1回だけ。
  function ensure(key, onReady, variant) {
    const v = variantOf(variant), id = artId(key, v);
    if (!has(key, v)) {
      if (onReady) onReady(null);
      return false;
    }
    if (loaded[id]) {
      if (onReady) onReady(loaded[id]);
      return true;
    }
    if (onReady) (waiters[id] = waiters[id] || []).push(onReady);
    if (loading[id]) return true;
    // Node（スモークテスト）等、DOMへscriptを差し込めない環境では何もしない。
    // テスト側が艦級別ファイルを直接読み込むと register 経由でコールバックが発火する。
    if (typeof document === 'undefined' || !document.createElement
      || !(document.head || document.body)) return true;
    loading[id] = true;
    const script = document.createElement('script');
    script.src = `${artBase}${artFile(key, v)}${versionQuery}`;
    script.async = true;
    script.onload = () => {
      delete loading[id];
      // ファイルは読めたが登録されなかった（形式不正・キー不一致）場合は失敗扱い。
      if (!loaded[id] && !failed[id]) {
        failed[id] = true;
        flush(id);
      }
    };
    script.onerror = () => {
      delete loading[id];
      failed[id] = true;
      flush(id);
      if (script.remove) script.remove();
    };
    (document.head || document.body).appendChild(script);
    return true;
  }

  global.SolomonShipPixelArt = {
    manifest: MANIFEST.slice(),
    fireManifest: FIRE_MANIFEST.slice(),
    has,
    get,
    ensure,
    register,
    isValid,
    loadedKeys: () => Object.keys(loaded)
  };
})(window);
