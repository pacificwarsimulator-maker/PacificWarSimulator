// 艦艇ドット絵ローダー（識別図譜）。
// 画像データ本体は艦級別ファイル ui/ship-art/<艦級キー>.js に置き、
// 識別図譜で対象艦級が表示されたときにだけ遅延読み込みする。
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

  function flush(key) {
    const callbacks = waiters[key] || [];
    delete waiters[key];
    callbacks.forEach((cb) => { try { cb(loaded[key] || null); } catch (e) { /* 表示側の失敗で読み込みを壊さない */ } });
  }

  // 艦級別ファイルから呼ばれる登録口。形式不正は壊れた画像を出さず失敗として扱う。
  function register(key, src) {
    if (!MANIFEST.includes(key)) return false;
    delete loading[key];
    if (!isValid(src)) {
      // 読み込み済みの正常な画像を、不正な再登録で壊さない。
      if (!loaded[key]) failed[key] = true;
      flush(key);
      return false;
    }
    loaded[key] = src;
    delete failed[key];
    flush(key);
    return true;
  }

  // 登録艦級か（読み込み失敗済みは除く）。未登録・失敗時はシルエット表示になる。
  function has(key) {
    return MANIFEST.includes(key) && !failed[key];
  }

  // 読み込み済みデータURI。未読み込みなら null。
  function get(key) {
    return loaded[key] || null;
  }

  // 対象艦級のドット絵を遅延読み込みする。読み込み済みなら即時コールバック。
  // 検索の再描画で何度呼ばれても、読み込みは艦級ごとに1回だけ。
  function ensure(key, onReady) {
    if (!has(key)) {
      if (onReady) onReady(null);
      return false;
    }
    if (loaded[key]) {
      if (onReady) onReady(loaded[key]);
      return true;
    }
    if (onReady) (waiters[key] = waiters[key] || []).push(onReady);
    if (loading[key]) return true;
    // Node（スモークテスト）等、DOMへscriptを差し込めない環境では何もしない。
    // テスト側が艦級別ファイルを直接読み込むと register 経由でコールバックが発火する。
    if (typeof document === 'undefined' || !document.createElement
      || !(document.head || document.body)) return true;
    loading[key] = true;
    const script = document.createElement('script');
    script.src = `${artBase}${key}.js${versionQuery}`;
    script.async = true;
    script.onload = () => {
      delete loading[key];
      // ファイルは読めたが登録されなかった（形式不正・キー不一致）場合は失敗扱い。
      if (!loaded[key] && !failed[key]) {
        failed[key] = true;
        flush(key);
      }
    };
    script.onerror = () => {
      delete loading[key];
      failed[key] = true;
      flush(key);
      if (script.remove) script.remove();
    };
    (document.head || document.body).appendChild(script);
    return true;
  }

  global.SolomonShipPixelArt = {
    manifest: MANIFEST.slice(),
    has,
    get,
    ensure,
    register,
    isValid,
    loadedKeys: () => Object.keys(loaded)
  };
})(window);
