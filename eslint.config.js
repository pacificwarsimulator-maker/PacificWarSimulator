// ESLint 設定（正確性ルールのみ。整形ルールは入れない）
// 実行: npm install && npm run lint   （または npx eslint .）
// CI への組み込みは .github/workflows/smoke-test.yml へ lint ステップ追加が必要（手動）。
'use strict';
const browserGlobals = {
  window: 'readonly', document: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly',
  console: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly',
  clearInterval: 'readonly', requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly',
  alert: 'readonly', confirm: 'readonly', prompt: 'readonly', navigator: 'readonly', location: 'readonly',
  history: 'readonly', fetch: 'readonly', URL: 'readonly', Blob: 'readonly', FileReader: 'readonly',
  Image: 'readonly', Audio: 'readonly', performance: 'readonly', devicePixelRatio: 'readonly',
  innerWidth: 'readonly', innerHeight: 'readonly', addEventListener: 'readonly', removeEventListener: 'readonly',
  CustomEvent: 'readonly', Event: 'readonly', getComputedStyle: 'readonly', matchMedia: 'readonly'
};
// Solomon* はモジュール間共有グローバル（各モジュールが window へ公開する）。
const solomonGlobals = Object.fromEntries([
  'SolomonWeather', 'SolomonRng', 'SolomonConstants', 'SolomonShips', 'SolomonAircraft', 'SolomonGround', 'SolomonTechTree',
  'SolomonAllyRequests', 'SolomonHistorical', 'SolomonHistoryEvents', 'SolomonAirDamageRepair', 'SolomonSaveMigrations', 'SolomonLogistics', 'SolomonIntelligence', 'SolomonReconCombat', 'SolomonTacticalAI',
  'SolomonTacticalTransition', 'SolomonAirStandingOrders', 'SolomonStrategicEconomy',
  'SolomonStrategicSave', 'SolomonStrategicStockpile', 'SolomonStrategicTrade', 'SolomonStrategicTransport',
  'SolomonStrategicOffmap', 'SolomonStrategicAIPersonality', 'SolomonStrategicAIImport', 'SolomonStrategicAIRiverine', 'SolomonStrategicAI', 'SolomonStrategicWorld', 'SolomonSeaRoute', 'SolomonMapHelpers', 'SolomonGeoData',
  'SolomonStrategicMap', 'SolomonMap', 'SolomonPearlHarborMap', 'SolomonPearlHarborScenario', 'SolomonPearlHarborUI', 'SolomonCommonUI', 'SolomonAirPanel',
  'SolomonTacticalBattle', 'SolomonTacticalUI', 'SolomonStrategicStaffTodo', 'SolomonStrategicUI', 'SolomonCoastline', 'SolomonWiki',
  'SolomonShipParametricArt', 'SolomonWeaponEncyclopedia', 'SolomonWeaponEpisodes', 'SolomonWeaponArtManifest', 'SolomonPearlHarborJudgmentArt',
  'SolomonSeaRouteNm', 'SolomonSeaRouteWaypoints', 'SolomonCoastlineHoles'
].map((k) => [k, 'readonly']));
const commonRules = {
      'no-undef': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-const-assign': 'error',
      'no-func-assign': 'error',
      'no-obj-calls': 'error',
      'no-self-assign': 'error',
      'no-unsafe-negation': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',
      'no-empty-pattern': 'error',
      'no-sequences': 'error', // 配列要素のカンマ欠落（添字アクセス化）を検出
      'no-constant-condition': 'error',
      'no-redeclare': 'error',
      'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-ex-assign': 'error',
      'no-var': 'error', 'no-eval': 'error', 'no-implied-eval': 'error', 'no-debugger': 'error',
      'no-alert': 'error', 'no-prototype-builtins': 'error', 'radix': 'error',
      'no-throw-literal': 'error', 'no-new-wrappers': 'error', 'no-return-assign': 'error',
      'no-self-compare': 'error', 'no-unneeded-ternary': 'error', 'no-extra-boolean-cast': 'error',
      'no-cond-assign': 'error', 'no-dupe-else-if': 'error', 'no-loss-of-precision': 'error',
      'no-useless-catch': 'error', 'no-unsafe-optional-chaining': 'error', 'getter-return': 'error',
      'no-unsafe-finally': 'error', 'no-setter-return': 'error',
      'no-fallthrough': 'error', 'no-sparse-arrays': 'error', 'no-compare-neg-zero': 'error',
      'no-useless-return': 'error', 'no-unreachable-loop': 'error', 'array-callback-return': 'error',
      'no-return-await': 'error', 'prefer-promise-reject-errors': 'error',
      'eqeqeq': ['error', 'always', { null: 'ignore' }],
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipComments: true }],
      'no-misleading-character-class': 'error', 'no-async-promise-executor': 'error',
      'no-invalid-regexp': 'error', 'no-empty-character-class': 'error', 'no-extend-native': 'error',
      'no-global-assign': 'error', 'no-implicit-globals': 'error', 'no-iterator': 'error',
      'no-new-func': 'error', 'no-proto': 'error', 'no-script-url': 'error', 'no-unused-labels': 'error',
      'no-with': 'error', 'no-caller': 'error', 'no-empty': 'error', 'no-shadow-restricted-names': 'error',
      'prefer-rest-params': 'error', 'prefer-spread': 'error', 'symbol-description': 'error',
      'no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      'no-labels': ['error', { allowLoop: true, allowSwitch: true }]
};
// tools側は未使用変数・shadowの既存件数が多いため、その2件だけ除いて共有する
// （no-shadow は共通ルールへ追加した場合も tools 側へは広げない）
const { 'no-unused-vars': _unusedVarsRule, 'no-shadow': _shadowRule, ...toolsRules } = commonRules;
module.exports = [
  {
    files: ['data/**/*.js', 'game/**/*.js', 'map/**/*.js', 'ui/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...browserGlobals, ...solomonGlobals } },
    rules: commonRules
  },
  {
    files: ['tools/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { console: 'readonly', process: 'readonly', __dirname: 'readonly', require: 'readonly', module: 'readonly', Buffer: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', window: 'readonly', document: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly', setImmediate: 'readonly', addEventListener: 'readonly', requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly' } },
    rules: toolsRules
  }
];
