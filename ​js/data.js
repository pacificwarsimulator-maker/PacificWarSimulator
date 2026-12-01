/* ============================================================================
   SOLOMON CIC — 第二次ソロモン海戦 戦術シミュレーション v3.7.0
   マスターデータ＆シナリオ定義（js/data.js）
   ============================================================================ */

const CIC_VERSION = "v3.7.0";

/* 戦術海図の基準座標系（NM: 海里）
   x: -260 .. +260 (西 <- 0 -> 東)
   y: -220 .. +220 (北 <- 0 -> 南)
*/
const MAP_BOUNDS = {
  minX: -260,
  maxX: 260,
  minY: -220,
  maxY: 220,
  gridStepNM: 40,
  turnHours: 2
};

const LANDMASSES = [
  {
    id: "guadalcanal",
    name: "ガダルカナル島",
    tag: "HENDERSON AF",
    side: "USN",
    airfield: { x: 18, y: -12, cap: 60, rangeNM: 210 },
    polygon: [
      { x: -55, y: -22 },
      { x: -12, y: -26 },
      { x: 24, y: -16 },
      { x: 52, y: -2 },
      { x: 64, y: 12 },
      { x: 46, y: 20 },
      { x: 6, y: 12 },
      { x: -34, y: 2 },
      { x: -60, y: -10 }
    ]
  },
  {
    id: "florida_savo",
    name: "フロリダ諸島・サボ島",
    tag: "IRONBOTTOM SD",
    side: "USN",
    polygon: [
      { x: -14, y: -38 },
      { x: 16, y: -44 },
      { x: 34, y: -34 },
      { x: 22, y: -26 },
      { x: -8, y: -30 }
    ]
  },
  {
    id: "malaita",
    name: "マライタ島",
    tag: "MALAITA",
    side: "NEUTRAL",
    polygon: [
      { x: 66, y: -58 },
      { x: 84, y: -52 },
      { x: 112, y: -18 },
      { x: 124, y: 14 },
      { x: 108, y: 20 },
      { x: 92, y: -10 },
      { x: 64, y: -44 }
    ]
  },
  {
    id: "santa_isabel",
    name: "サンタイザベル島",
    tag: "SANTA ISABEL",
    side: "NEUTRAL",
    polygon: [
      { x: -88, y: -115 },
      { x: -64, y: -108 },
      { x: -24, y: -72 },
      { x: -36, y: -62 },
      { x: -76, y: -96 }
    ]
  }
];

/* 航空機マスタ */
const AIRCRAFT_TYPES = {
  F4F: {
    id: "F4F",
    name: "F4F-4 ワイルドキャット",
    role: "FIGHTER",
    roleJa: "艦上戦闘機",
    combatRadiusNM: 165,
    airToAir: 1.15,
    antiShip: 0.12,
    capBonus: 1.25
  },
  SBD: {
    id: "SBD",
    name: "SBD-3 ドーントレス",
    role: "DIVE_BOMBER",
    roleJa: "艦上急降下爆撃機",
    combatRadiusNM: 185,
    airToAir: 0.25,
    antiShip: 1.25,
    capBonus: 0.0
  },
  TBF: {
    id: "TBF",
    name: "TBF-1 アベンジャー",
    role: "TORPEDO_BOMBER",
    roleJa: "艦上雷撃機",
    combatRadiusNM: 175,
    airToAir: 0.20,
    antiShip: 1.35,
    capBonus: 0.0
  },
  ZERO: {
    id: "ZERO",
    name: "零式艦上戦闘機二一型",
    role: "FIGHTER",
    roleJa: "艦上戦闘機",
    combatRadiusNM: 180,
    airToAir: 1.22,
    antiShip: 0.12,
    capBonus: 1.30
  },
  VAL: {
    id: "VAL",
    name: "九九式艦上爆撃機",
    role: "DIVE_BOMBER",
    roleJa: "艦上急降下爆撃機",
    combatRadiusNM: 175,
    airToAir: 0.22,
    antiShip: 1.22,
    capBonus: 0.0
  },
  KATE: {
    id: "KATE",
    name: "九七式艦上攻撃機",
    role: "TORPEDO_BOMBER",
    roleJa: "艦上雷撃機",
    combatRadiusNM: 185,
    airToAir: 0.18,
    antiShip: 1.32,
    capBonus: 0.0
  },
  JAKE: {
    id: "JAKE",
    name: "零式水上偵察機",
    role: "SCOUT",
    roleJa: "水上偵察機",
    combatRadiusNM: 210,
    airToAir: 0.15,
    antiShip: 0.15,
    capBonus: 0.0
  }
};

/* 初期シナリオ：第二次ソロモン海戦（1942年8月24日 06:00 想定） */
function createInitialScenarioState() {
  return {
    version: CIC_VERSION,
    turn: 1,
    clockHours: 6, // 06:00 開始（2時間/ターン）
    selectedPhasePreview: "PLANNING",
    phaseStepIndex: 0,
    victoryState: null, // null | "USN_WIN" | "IJN_WIN" | "DRAW"

    /* 海図カメラ状態 */
    camera: {
      x: -10,
      y: -45,
      zoom: 1.0,
      showGrid: true,
      showRanges: true
    },

    /* 戦術指示モード */
    commandMode: {
      plotMoveTfId: null,       // 移動針路プロット中の味方TF ID
      strikeTargetId: null,     // 攻撃目標指定中の敵TF ID
      selectedShipId: null,     // 詳細モーダル表示中の艦ID
      selectedEnemyId: null     // 選択中の敵インテルID
    },

    /* 味方（米海軍 USN）機動部隊・水上打撃群 */
    usnTaskForces: [
      {
        id: "TF16",
        code: "TF 16.7",
        name: "サラトガ基幹空母機動部隊",
        commander: "フレッチャー中将",
        x: -78,
        y: -112,
        speedKt: 24,
        headingDeg: 135,
        doctrine: "BALANCED", // "AGGRESSIVE" | "BALANCED" | "DEFENSIVE"
        waypoint: null,
        capAllocation: 0.35, // 0.0 .. 0.80
        strikeTargetId: "IJN_CV_STRIKE",
        strikeLaunchedTurn: 0,
        ships: [
          {
            id: "usn_saratoga",
            name: "サラトガ",
            cls: "CV",
            clsJa: "正規空母",
            maxHp: 100,
            hp: 100,
            aa: 82,
            gunPower: 18,
            torpPower: 0,
            deckReady: true,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: [
              { id: "w_sar_f4f", type: "F4F", count: 24, maxCount: 24, morale: 92 },
              { id: "w_sar_sbd", type: "SBD", count: 26, maxCount: 26, morale: 90 },
              { id: "w_sar_tbf", type: "TBF", count: 14, maxCount: 14, morale: 88 }
            ]
          },
          {
            id: "usn_minneapolis",
            name: "ミネアポリス",
            cls: "CA",
            clsJa: "重巡洋艦",
            maxHp: 72,
            hp: 72,
            aa: 56,
            gunPower: 52,
            torpPower: 12,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          },
          {
            id: "usn_maury",
            name: "モーリー",
            cls: "DD",
            clsJa: "駆逐艦",
            maxHp: 38,
            hp: 38,
            aa: 36,
            gunPower: 22,
            torpPower: 38,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          }
        ]
      },
      {
        id: "TF11",
        code: "TF 11.2",
        name: "エンタープライズ第11任務部隊",
        commander: "キンクェイド少将",
        x: -112,
        y: -74,
        speedKt: 25,
        headingDeg: 118,
        doctrine: "BALANCED",
        waypoint: null,
        capAllocation: 0.35,
        strikeTargetId: "IJN_CV_STRIKE",
        strikeLaunchedTurn: 0,
        ships: [
          {
            id: "usn_enterprise",
            name: "エンタープライズ",
            cls: "CV",
            clsJa: "正規空母",
            maxHp: 100,
            hp: 100,
            aa: 86,
            gunPower: 18,
            torpPower: 0,
            deckReady: true,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: [
              { id: "w_ent_f4f", type: "F4F", count: 25, maxCount: 25, morale: 94 },
              { id: "w_ent_sbd", type: "SBD", count: 28, maxCount: 28, morale: 92 },
              { id: "w_ent_tbf", type: "TBF", count: 12, maxCount: 12, morale: 89 }
            ]
          },
          {
            id: "usn_north_carolina",
            name: "ノースカロライナ",
            cls: "BB",
            clsJa: "高速戦艦",
            maxHp: 125,
            hp: 125,
            aa: 95,
            gunPower: 96,
            torpPower: 0,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          },
          {
            id: "usn_portland",
            name: "ポートランド",
            cls: "CA",
            clsJa: "重巡洋艦",
            maxHp: 72,
            hp: 72,
            aa: 54,
            gunPower: 50,
            torpPower: 10,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          }
        ]
      },
      {
        id: "TF64",
        code: "TF 64",
        name: "ガダルカナル直衛水上群",
        commander: "リー少将",
        x: 24,
        y: -52,
        speedKt: 22,
        headingDeg: 195,
        doctrine: "DEFENSIVE",
        waypoint: null,
        capAllocation: 0.25,
        strikeTargetId: "IJN_ADV_FORCE",
        strikeLaunchedTurn: 0,
        ships: [
          {
            id: "usn_atlanta",
            name: "アトランタ",
            cls: "CLAA",
            clsJa: "防空軽巡洋艦",
            maxHp: 54,
            hp: 54,
            aa: 88,
            gunPower: 34,
            torpPower: 16,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          },
          {
            id: "usn_barton",
            name: "バートン",
            cls: "DD",
            clsJa: "駆逐艦",
            maxHp: 38,
            hp: 38,
            aa: 38,
            gunPower: 22,
            torpPower: 38,
            deckReady: false,
            deckCooldown: 0,
            fireLevel: 0,
            floodLevel: 0,
            repairPriority: "auto",
            wings: []
          }
        ]
      }
    ],

    /* 敵（日本海軍 IJN）部隊：初期は一部未確認/推定位置 */
    ijnTaskForces: [
      {
        id: "IJN_CV_STRIKE",
        code: "第1航空艦隊 基幹",
        name: "翔鶴・瑞鶴・龍驤 空母機動部隊",
        commander: "南雲中将",
        x: -14,
        y: -156,
        speedKt: 23,
        headingDeg: 172,
        detectionLevel: 2, // 0:未探知 1:推定 2:確認
        lastSeenTurn: 1,
        ships: [
          {
            id: "ijn_shokaku",
            name: "翔鶴",
            cls: "CV",
            clsJa: "正規空母",
            maxHp: 100,
            hp: 100,
            aa: 74,
            gunPower: 16,
            torpPower: 0,
            wings: [
              { id: "w_sho_zero", type: "ZERO", count: 21, maxCount: 21 },
              { id: "w_sho_val", type: "VAL", count: 24, maxCount: 24 },
              { id: "w_sho_kate", type: "KATE", count: 18, maxCount: 18 }
            ]
          },
          {
            id: "ijn_zuikaku",
            name: "瑞鶴",
            cls: "CV",
            clsJa: "正規空母",
            maxHp: 100,
            hp: 100,
            aa: 74,
            gunPower: 16,
            torpPower: 0,
            wings: [
              { id: "w_zui_zero", type: "ZERO", count: 21, maxCount: 21 },
              { id: "w_zui_val", type: "VAL", count: 24, maxCount: 24 },
              { id: "w_zui_kate", type: "KATE", count: 18, maxCount: 18 }
            ]
          },
          {
            id: "ijn_ryujo",
            name: "龍驤",
            cls: "CVL",
            clsJa: "小型空母",
            maxHp: 64,
            hp: 64,
            aa: 48,
            gunPower: 12,
            torpPower: 0,
            wings: [
              { id: "w_ryu_zero", type: "ZERO", count: 14, maxCount: 14 },
              { id: "w_ryu_kate", type: "KATE", count: 14, maxCount: 14 }
            ]
          },
          {
            id: "ijn_tone",
            name: "利根",
            cls: "CA",
            clsJa: "重巡洋艦",
            maxHp: 76,
            hp: 76,
            aa: 58,
            gunPower: 54,
            torpPower: 34,
            wings: []
          }
        ]
      },
      {
        id: "IJN_ADV_FORCE",
        code: "前進部隊",
        name: "比叡・霧島・愛宕 水上打撃群",
        commander: "近藤中将",
        x: 42,
        y: -118,
        speedKt: 24,
        headingDeg: 188,
        detectionLevel: 1,
        lastSeenTurn: 1,
        ships: [
          {
            id: "ijn_hiei",
            name: "比叡",
            cls: "BB",
            clsJa: "高速戦艦",
            maxHp: 112,
            hp: 112,
            aa: 66,
            gunPower: 84,
            torpPower: 14,
            wings: []
          },
          {
            id: "ijn_atago",
            name: "愛宕",
            cls: "CA",
            clsJa: "重巡洋艦",
            maxHp: 76,
            hp: 76,
            aa: 56,
            gunPower: 56,
            torpPower: 42,
            wings: []
          },
          {
            id: "ijn_akatsuki",
            name: "暁",
            cls: "DD",
            clsJa: "駆逐艦",
            maxHp: 38,
            hp: 38,
            aa: 34,
            gunPower: 22,
            torpPower: 44,
            wings: []
          }
        ]
      },
      {
        id: "IJN_CONVOY",
        code: "ガ島増援船団",
        name: "田中少将 輸送船団・護衛隊",
        commander: "田中少将",
        x: -44,
        y: -142,
        speedKt: 14,
        headingDeg: 162,
        detectionLevel: 0,
        lastSeenTurn: 0,
        ships: [
          {
            id: "ijn_transport_1",
            name: "神川丸級特設輸送船",
            cls: "AP",
            clsJa: "増援輸送船",
            maxHp: 58,
            hp: 58,
            aa: 24,
            gunPower: 8,
            torpPower: 0,
            wings: []
          },
          {
            id: "ijn_jintsu",
            name: "神通",
            cls: "CL",
            clsJa: "軽巡洋艦",
            maxHp: 56,
            hp: 56,
            aa: 44,
            gunPower: 34,
            torpPower: 38,
            wings: []
          }
        ]
      }
    ],

    /* 索敵線（味方から発進する偵察ベクトル） */
    scoutVectors: [],

    /* 交戦・航空エフェクト線（海図描画用） */
    combatTraces: [],

    /* CIC戦術ログ */
    logs: [
      {
        id: 1,
        turn: 1,
        time: "06:00",
        type: "phase",
        text: "【作戦開始】1942年8月24日 06:00 — 第二次ソロモン海戦 戦術CIC起動。各機動部隊の針路・CAP・攻撃目標を確認せよ。"
      },
      {
        id: 2,
        turn: 1,
        time: "06:00",
        type: "intel",
        text: "【哨戒情報】北方海域に南雲機動部隊（推定/確認）を捕捉。ガダルカナル飛行場は哨戒・迎撃支援可能。"
      }
    ],
    nextLogId: 3
  };
}
