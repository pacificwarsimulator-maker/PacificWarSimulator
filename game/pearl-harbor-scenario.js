(function (global) {
  'use strict';
  // 真珠湾攻撃ショートシナリオの戦闘エンジン（2026-12-30 次段階→遊べる状態）。
  // 既存の戦略（3日）／ソロモン戦術（1時間）ターン処理とは時間刻みが違うため、
  // 5分ターン専用の状態遷移として独立させる。甲標的の湾内侵入フェーズ（前段）と
  // 勝敗判定も本モジュールが持ち、操作画面は ui/pearl-harbor-ui.js が担う。
  // 地理データの正本は map/pearl-harbor-map.js（SolomonPearlHarborMap）。
  const TURN_MINUTES = 5;
  const START_MINUTE = 7 * 60 + 45; // 07:45 接近開始
  const FULL_TURNS = 27; // 07:45〜10:00
  const ATTACK_START_TURN = 3; // 07:55〜08:00（第1波攻撃開始。史実の攻撃開始07:55頃へ寄せた）
  // 08:00より前の攻撃枠は第3ターン（07:55〜08:00）だけ。警戒態勢でない間は
  // 米軍対空射撃不可（砲員配置が間に合わない。最初の撃墜は07:58〜08:02頃）
  const AA_SILENCE_END_TURN = 4; // 第4ターン開始＝08:00
  // 計画変更期限（攻撃開始の1ターン前を第1波の期限とする従来の関係を維持）
  const ORDER_DEADLINE_TURNS = Object.freeze({ 1: 2, 2: 11, 3: FULL_TURNS });
  const WAVE2_ENTRY_TURN = 14; // 08:50〜08:55（第2波到達）
  // 第3波（史実では未実施の条件付き選択肢）。第2波攻撃中に発進を決めると、
  // 再武装・再発進の時間跳躍を挟んで13:00から午後の攻撃として解決する。
  const WAVE3_DECISION_START_TURN = 18; // 09:10〜決定可能
  const WAVE3_DECISION_END_TURN = 24; // 第24ターン（09:40〜09:45）まで
  const WAVE3_ENTRY_TURN = 28; // 13:00（時間跳躍後）
  const WAVE3_END_TURN = 33; // 13:25〜13:30で終了
  const WAVE3_MAX_AIRCRAFT = 81;
  const OPERATE_AIRCRAFT = 9;
  const DISPLAY_AIRCRAFT = 3;

  // 甲標的序盤フェーズ。史実の5隻は夜間に母潜から発進し、明け方に湾口へ
  // 接近した（ウォード号の発見06:37・撃沈06:45、報告は確認待ちで一般警報に
  // ならなかった）。ゲーム開始は湾口接近中の06:00とし、07:45の航空フェーズ
  // 開始まで5分×21ターンを侵入に充てる。航空側のターン番号（07:45=第1ターン）
  // は変えず、序盤は phase/prologueTurn で分けて数える。
  const MIDGET_START_MINUTE = 6 * 60; // 06:00
  const MIDGET_TURNS = 21; // 06:00〜07:45
  const MIDGET_STANCES = Object.freeze({
    cautious: Object.freeze({ name: '慎重航行', speedKt: 4, detectFactor: 0.55, batteryPerTurn: 2.2 }),
    normal: Object.freeze({ name: '通常航行', speedKt: 6, detectFactor: 1, batteryPerTurn: 3.5 }),
    dash: Object.freeze({ name: '強行航行', speedKt: 10, detectFactor: 1.9, batteryPerTurn: 7 }),
    hold: Object.freeze({ name: '待機・潜航停止', speedKt: 0, detectFactor: 0.4, batteryPerTurn: 0.8 })
  });
  // 母潜5隻（伊16・伊18・伊20・伊22・伊24）から発進した甲標的5隻。
  // 開始位置は湾口南方の接近中として分散させる（ゲーム用概略値）。
  const MIDGET_ORDER = Object.freeze([
    { mother: '伊16', lat: 21.228, lon: -157.988, battery: 96, targetId: 'west_virginia' },
    { mother: '伊18', lat: 21.242, lon: -157.972, battery: 92, targetId: 'oklahoma' },
    { mother: '伊20', lat: 21.218, lon: -157.962, battery: 98, targetId: 'california' },
    { mother: '伊22', lat: 21.252, lon: -157.982, battery: 90, targetId: 'nevada' },
    { mother: '伊24', lat: 21.235, lon: -157.955, battery: 94, targetId: 'west_virginia' }
  ].map((x) => Object.freeze(x)));

  // 5分ターン換算の正本。修理は「5分で直る」ことがないよう、
  // 実時間（分）からターン数を導く。シナリオ内（135分）で完了しないものは
  // そのまま完了しない（応急処置だけが効く）。兵装は史実配分で固定し
  // 転換はできない（2026-12-31本人が決定）。
  const TIME_RULES = Object.freeze({
    turnMinutes: TURN_MINUTES,
    // 警報到達からの米軍即応度。史実は艦艇対空が2〜5分で一部開始、
    // 10〜20分で密度上昇、第2波までにほぼ戦闘配置完了。
    // 攻撃開始07:55寄せで警報成立が1ターン遅れる分、部分戦闘配置・
    // 戦闘配置完了へ届く時刻が従来とほぼ同じになるよう刻みを較正した
    readinessStages: Object.freeze([
      Object.freeze({ id: 'surprise', name: '奇襲直後', maxMinutes: 5, aaFactor: 0.15 }),
      Object.freeze({ id: 'manning', name: '砲員配置中', maxMinutes: 15, aaFactor: 0.45 }),
      Object.freeze({ id: 'partial', name: '部分戦闘配置', maxMinutes: 50, aaFactor: 0.75 }),
      Object.freeze({ id: 'full', name: '戦闘配置完了', maxMinutes: Infinity, aaFactor: 1 })
    ]),
    fighterScrambleMinutes: 30, // 米戦闘機が少数介入し始める目安
    haleiwaScrambleMinutes: 20, // ハレイワ派遣隊だけ発進準備が早い（史実08:15頃発進）
    dispersalMinutes: 20, // 密集駐機が解け始める目安
    // 修理（分）。小破でもシナリオ内には戻らない。滑走路の応急復旧だけ部分的に効く。
    repairMinutes: Object.freeze({ aircraftLight: 180, aircraftHeavy: 720, runwayEmergency: 60, shipDamageControl: 30 })
  });

  // 独自イベント1〜6（信号・通信・緊急放送・知事宣言）。史実時刻は
  // 5分ターンへ丸め、ログには代表時刻を記す。発火は決定的で乱数を消費しない。
  // 記録: docs/pearl-harbor-signal-events-implementation-2026-12-30.md
  //       docs/pearl-harbor-emergency-events-implementation-2026-12-30.md
  const SIGNAL_EVENTS = Object.freeze({
    kgmb: Object.freeze({ clock: '07:45', title: 'ホノルルのラジオ放送' }),
    to_signal: Object.freeze({ clock: '07:49頃', title: 'ト・ト・ト' }),
    tora_signal: Object.freeze({ clock: '07:53頃', title: 'トラ・トラ・トラ' }),
    air_raid_message: Object.freeze({ clock: '07:58頃', title: '真珠湾空襲さる。演習にあらず' }),
    emergency_broadcast: Object.freeze({ clock: '08:04頃', title: '緊急放送——全軍人帰隊せよ' }),
    governor_declaration: Object.freeze({ clock: '11:15頃', title: '知事の緊急事態宣言' }),
    // 独自イベント11・12（到着機）と10・13・14。発火は専用関数が行い、
    // ここは題名・代表時刻の正本として使う（記録:
    // docs/pearl-harbor-attack-timing-b17-sbd-implementation-2026-12-30.md
    // docs/pearl-harbor-events-10-13-14-implementation-2026-12-30.md）
    sbd_arrival_early: Object.freeze({ clock: '07:55頃', title: 'エンタープライズの偵察機' }),
    b17_arrival: Object.freeze({ clock: '08:05頃', title: '本土から飛来したB-17' }),
    sbd_arrival_main: Object.freeze({ clock: '08:15頃', title: 'エンタープライズの偵察機（続報）' }),
    sbd_arrival_late: Object.freeze({ clock: '08:30頃', title: 'エンタープライズの偵察機（続報）' }),
    haleiwa_scramble: Object.freeze({ clock: '08:15頃', title: 'ハレイワからP-40発進' }),
    monaghan_ram: Object.freeze({ clock: '08:43頃', title: 'モナハン、甲標的に体当たり' }),
    sakamaki_capture: Object.freeze({ clock: '12月8日', title: '酒巻少尉、捕虜に' })
  });
  // 到着イベントの解決ターン（枠の開始時刻）。SBDは史実のばらばら到着を
  // 3組（2機・8機・8機）に分け、08:00前の先行組は対空不可条件の対象になる
  const ARRIVAL_EVENT_TURNS = Object.freeze({
    sbd_arrival_early: 3, b17_arrival: 5, sbd_arrival_main: 7, sbd_arrival_late: 10
  });
  const SBD_GROUP_SIZES = Object.freeze({
    sbd_arrival_early: 2, sbd_arrival_main: 8, sbd_arrival_late: 8
  });
  const B17_COUNT = 12;
  const B17_DELAYED_LANDING_TURN = 7; // 08:15〜08:20（損傷機の遅延着陸。史実は全機08:20頃までに着陸）
  const MONAGHAN_TURN = 12; // 08:40〜08:45（史実08:43頃）
  // KGMB等の通常放送による方位確認の補正（第1波の攻撃精度のみ、相対+2%）
  const KGMB_ACCURACY_FACTOR = 1.02;
  // 知事の緊急事態宣言（第3波到着前）による警戒一段上げの補正
  // （第3波への対空損失のみ、相対+5%。13:00時点の即応度は通常
  // 「戦闘配置完了」に達しているため、段階の上乗せではなく損失倍率で表す）
  const GOVERNOR_AA_FACTOR = 1.05;
  // 信号イベントが発火する航空ターン（これより前に発火させない）。
  // 知事宣言は第3波進入（第28ターン13:00）直前か、第3波未実施時の
  // 終了後エピローグでのみ発火する（fireSignalEvent 側で判定する）
  const SIGNAL_EVENT_MIN_TURN = Object.freeze({
    kgmb: 1, to_signal: 1, tora_signal: 2, air_raid_message: 3,
    emergency_broadcast: 4, governor_declaration: WAVE3_ENTRY_TURN,
    sbd_arrival_early: ARRIVAL_EVENT_TURNS.sbd_arrival_early,
    b17_arrival: ARRIVAL_EVENT_TURNS.b17_arrival,
    sbd_arrival_main: ARRIVAL_EVENT_TURNS.sbd_arrival_main,
    sbd_arrival_late: ARRIVAL_EVENT_TURNS.sbd_arrival_late,
    haleiwa_scramble: 1, monaghan_ram: MONAGHAN_TURN,
    sakamaki_capture: FULL_TURNS
  });
  // fireSignalEvent で直接発火できる信号・通信イベント（到着・条件イベントは専用関数）
  const DIRECT_SIGNAL_IDS = Object.freeze(['kgmb', 'to_signal', 'tora_signal',
    'air_raid_message', 'emergency_broadcast', 'governor_declaration']);

  // 独自イベント（条件発火の被害イベント5〜9）。戦況条件で一度だけ発火し、
  // バナー＋戦況報告へ残す。乱数は攻撃解決の乱数列だけを使い、表示や
  // セーブ／ロードでは消費しない。記録:
  // docs/pearl-harbor-damage-events-implementation-2026-12-30.md
  const DAMAGE_EVENTS = Object.freeze({
    arizona_magazine: Object.freeze({ title: 'アリゾナ弾薬庫大爆発' }),
    shaw_explosion: Object.freeze({ title: '駆逐艦ショー大爆発' }),
    oil_fire_spread: Object.freeze({ title: '重油流出と海面火災' }),
    oklahoma_capsize: Object.freeze({ title: 'オクラホマ転覆' }),
    utah_capsize: Object.freeze({ title: 'ユタ転覆' }),
    drydock_fire_spread: Object.freeze({ title: '乾ドック内の延焼' }),
    // ネオショー大火災と離岸（記録:
    // docs/pearl-harbor-neosho-fire-implementation-2026-12-30.md）
    neosho_fire: Object.freeze({ title: '給油艦ネオショー大火災' }),
    neosho_departure: Object.freeze({ title: 'ネオショー、係留索を切って離岸' }),
    // オグララ重油大火災（2027-01-02）。史実では直接命中・火災なし。
    // プレイヤーが直接狙って命中させた場合だけの分岐として置く
    oglala_oil_fire: Object.freeze({ title: 'オグララ重油大火災' }),
    // 軽巡ローリー「転覆寸前」と転覆（2027-01-03）。史実では魚雷1本で
    // 転覆寸前となりながら持ちこたえた。追加命中で横転する分岐として置く。
    // 記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
    raleigh_near_capsize: Object.freeze({ title: '軽巡ローリー、転覆寸前' }),
    raleigh_capsize: Object.freeze({ title: '軽巡ローリー転覆' }),
    // 弾薬艦パイロ「船倉誘爆」（2027-01-03）。史実では岸壁至近弾で誘爆せず
    // 被害は軽微だった。直接命中で火災が船倉へ及んだ場合だけの分岐として置く
    pyro_magazine: Object.freeze({ title: '弾薬艦パイロ船倉誘爆' }),
    // 補給艦キャスター「爆雷ライター誘爆」（2027-01-03）。史実では乗員が
    // ライターを対岸へ移して難を逃れた。横付けされたままの攻撃開始直後に
    // 直接狙って命中させた場合だけの分岐として置く
    castor_lighter_explosion: Object.freeze({ title: '補給艦キャスター爆雷ライター誘爆' }),
    // 水上機母艦カーティス「航空ガソリン火災」（2027-01-03）。史実では
    // 被弾機突入と格納庫爆発で火災となったが航空ガソリン系統は引火せず
    // 鎮圧した。直接狙って命中させ、系統へ引火した場合だけの分岐として置く
    curtiss_avgas_fire: Object.freeze({ title: '水上機母艦カーティス航空ガソリン火災' }),
    // 駆逐艦母艦ドビン「魚雷・弾薬保管区画火災」（2027-01-03）。史実では
    // 至近弾で艦体損傷は軽微だった。直接狙って爆弾を命中させ、保管区画へ
    // 火災が及んだ場合だけの分岐として置く（轟沈・大爆発にはしない）
    dobbin_storage_fire: Object.freeze({ title: '駆逐艦母艦ドビン魚雷・弾薬保管区画火災' })
  });
  // 2026-12-31調整（非現実的にしない範囲）。アリゾナは徹甲弾が前部弾薬庫へ
  // 達した場合だけの誘爆であり、命中すれば必ず起きる事象ではないため
  // 15%→22%に留める。ショーは浮きドック内で火災が前部弾薬庫へ及んだ
  // 史実の経過を踏まえ25%→35%とするが、爆弾命中ごとの判定で
  // 毎回起きる形にはしない。記録:
  // docs/pearl-harbor-damage-events-tuning-2026-12-31.md
  const ARIZONA_MAGAZINE_P = 0.22; // 800kg徹甲弾の命中ごとの誘爆確率
  const SHAW_EXPLOSION_P = 0.35; // 爆弾命中ごとの弾薬庫爆発確率
  const OIL_FIRE_DAMAGE_PER_TURN = 0.4;
  const OIL_FIRE_SECONDARY_PER_TURN = 0.15; // 隣接係留へ燃え移った後の弱い延焼
  const OIL_FIRE_DAMAGE_CAP = 4; // 艦ごとの累計上限（得点の歪み防止）
  // バトルシップ・ロウの隣接係留。重油火災が相手艦を本格的に燃やした
  // 場合だけ、隣の係留位置へ弱く燃え移る（艦隊全体へは広がらない）。
  const OIL_FIRE_NEIGHBORS = Object.freeze({
    maryland: Object.freeze(['california', 'tennessee']),
    oklahoma: Object.freeze(['california', 'west_virginia']),
    tennessee: Object.freeze(['maryland', 'arizona']),
    west_virginia: Object.freeze(['oklahoma', 'vestal']),
    arizona: Object.freeze(['tennessee', 'nevada']),
    vestal: Object.freeze(['west_virginia', 'nevada'])
  });
  const OIL_FIRE_ACCURACY_FACTOR = 0.92; // 煙による照準悪化（火災ペアへの攻撃のみ）
  const DRYDOCK_FIRE_PENNSYLVANIA_PER_TURN = 1;
  const DRYDOCK_FIRE_PENNSYLVANIA_CAP = 10;
  const DRYDOCK_FIRE_DESTROYER_PER_TURN = 0.6;
  const DRYDOCK_FIRE_DESTROYER_CAP = 6;
  // 転覆する魚雷命中数（史実: オクラホマ5本、ユタ2本）
  const CAPSIZE_TORPEDO_HITS = Object.freeze({ oklahoma: 5, utah: 2 });
  // ネオショー大火災。12月6日に航空機ガソリンを荷揚げした直後でほぼ空だが、
  // 空タンク内の蒸気・配管・艦自身の重油の火災要因が残っていた（満載前提にしない）。
  // 発火率はアリゾナ・ショーより低く抑えた被害想定の推し案どおり（荷揚げ直後でほぼ空のため据え置き）。
  const NEOSHO_FIRE_BOMB_P = 0.12; // 爆弾命中ごとの発火確率
  const NEOSHO_FIRE_TORPEDO_P = 0.10; // 魚雷命中ごとの発火確率
  const NEOSHO_FIRE_CALIFORNIA_IMMEDIATE = 4;
  const NEOSHO_FIRE_TARGETS = Object.freeze([
    Object.freeze({ id: 'california', perTurn: 0.6, cap: 6 }),
    Object.freeze({ id: 'maryland', perTurn: 0.3, cap: 3 }),
    Object.freeze({ id: 'oklahoma', perTurn: 0.3, cap: 3 })
  ]);
  const NEOSHO_FIRE_ACCURACY_FACTOR = 0.90; // 煙による照準悪化（カリフォルニア・ネオショー）
  const NEOSHO_DEPARTURE_TURN = 12; // 08:40〜08:45（史実08:42に係留索を切って離岸）
  const NEOSHO_DEPARTURE_DAMAGE_LIMIT = 35; // これ未満の損傷なら離岸できる（ネバダ出港と同水準）
  // オグララ重油大火災（2027-01-02）。2日前に給油し自艦用燃料タンクは
  // ほぼ満載だった（BuShips被害報告書）。貨物重油ではなく、機雷搭載数も
  // 未確認のため誘爆は根拠にしない。重油は引火しにくく史実では近傍爆発でも
  // 燃えなかったため、直接命中時のみ・確実ではない確率に留める。
  // 記録: docs/oglala-player-targeted-attack-verification-2027-01-02.md
  const OGLALA_OIL_FIRE_P = Object.freeze({
    torpedo: 0.28, level_ap: 0.32, dive_bomb: 0.22, level_bomb: 0.18
  }); // 命中ごとの発火確率（機銃掃射は対象外）
  const OGLALA_OIL_FIRE_HELENA_IMMEDIATE = 4;
  const OGLALA_OIL_FIRE_HELENA_PER_TURN = 0.3;
  const OGLALA_OIL_FIRE_HELENA_CAP = 2.4; // 継続被害の累計上限
  // 軽巡ローリー「転覆寸前」（2027-01-03）。史実では魚雷1本で大きく傾斜し、
  // 注水・上部重量物投棄・救難ポンツーンで持ちこたえたが復原性は
  // 「極めて不安定」だった。転覆寸前状態で追加の魚雷・爆弾命中が重なれば
  // 横転・着底の判定へ進む（史実経緯型のため指定・振り替え・甲標的を問わない。
  // 既定では被命中0ランのため較正基準は動かない）。
  // 記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
  const RALEIGH_CAPSIZE_P = Object.freeze({ torpedo: 0.5, bomb: 0.35 });
  // 注水による傾斜修正の浸水下限。魚雷2本目でも浸水52で汎用転覆条件
  // （浸水55以上）へ届かせず、転覆は上記判定でのみ決まる形にする
  const RALEIGH_NEAR_CAPSIZE_FLOODING = 30;
  // 転覆寸前の印が正当な最小損傷。魚雷1本の損傷は甲標的で約36.4・
  // 航空魚雷で約43.6あり、損傷は回復しないため、これ未満の印は
  // 到達不能な状態としてセーブ検証で落とす（監査2027-01-03）
  const RALEIGH_NEAR_CAPSIZE_MIN_DAMAGE = 36;
  // 弾薬艦パイロ「船倉誘爆」（2027-01-03）。西ロックに単独係留し、搭載量は
  // 一次資料に記載がなく「満載」とは言えないため、量は文面に出さない。
  // プレイヤーが直接狙って爆弾を命中させた場合だけ、火災が船倉へ及んで
  // 遅れて爆発する分岐とする。西ロックは孤立しているため隣接艦への
  // 延焼は付けない。記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
  const PYRO_MAGAZINE_P = 0.2; // 指定爆弾命中ごとの誘爆判定確率
  const PYRO_EXPLOSION_DELAY_TURNS = 2; // 判定成功から爆発までの遅延（10分）
  // 爆発予定が正当な最小火災。判定成功時は火災85以上で、爆発までの
  // 2ターンで消火が進んでも77程度までしか下がらないため、これ未満の
  // 予定は到達不能な状態としてセーブ検証で落とす（監査2027-01-03）
  const PYRO_PENDING_MIN_FIRE = 70;
  // 補給艦キャスター「爆雷ライター誘爆」（2027-01-03）。攻撃開始時点で
  // 爆雷を積んだ有蓋ライターが横付けされていたが、乗員が危険を察して
  // 対岸へ移動させたため、その状態は攻撃初期の短時間だけだった。
  // ライター移動後は条件が消える時間依存型とし、攻撃開始（第3ターン
  // 07:55〜）から第4ターン（08:00〜08:05）までの指定爆弾命中だけ判定する。
  // 艦内の爆発物の残量は未確認のため文面に出さず、09:30に後方へ入る
  // ネオショーとの重ね誘爆も時系列上無理があるため付けない。
  // 記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
  const CASTOR_LIGHTER_P = 0.25; // 指定爆弾命中ごとの誘爆判定確率
  const CASTOR_LIGHTER_LAST_TURN = 4; // ライター横付けが続く最後のターン（08:05まで）
  // 水上機母艦カーティス「航空ガソリン火災」（2027-01-03）。パールシティ沖
  // X-22に単独係留し、近傍にメデューサ（X-23）。航空ガソリンの当日の
  // 残量は未確認のため量は文面に出さない。史実では火災となったが
  // 航空ガソリン系統は引火しなかったため、発火率はオグララより低く抑える。
  // 記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
  const CURTISS_AVGAS_FIRE_P = Object.freeze({
    torpedo: 0.12, level_ap: 0.2, dive_bomb: 0.18, level_bomb: 0.15
  }); // 命中ごとの発火確率（機銃掃射は対象外）
  const CURTISS_AVGAS_FIRE_DAMAGE_FLOOR = 45; // 母艦機能喪失級の損傷下限（沈没閾値60未満）
  const CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE = 4;
  const CURTISS_AVGAS_FIRE_MEDUSA_PER_TURN = 0.3;
  const CURTISS_AVGAS_FIRE_MEDUSA_CAP = 2.4; // 継続被害の累計上限（オグララ型）
  // 駆逐艦母艦ドビン「魚雷・弾薬保管区画火災」（2027-01-03）。フォード島
  // 北東X-2に係留し、左舷側に駆逐艦5隻が入れ子係留して整備・供給を
  // 受けていた。当日の魚雷・弾薬の数量は未確認のため量は文面に出さず、
  // 「アリゾナ並みの爆発」という回想は誇張として採らない。史実では
  // 至近弾で艦体損傷は軽微だったため、直接命中時のみ・低めの確率に留める。
  // 記録: docs/pearl-harbor-damage-events-five-ships-2027-01-03.md
  const DOBBIN_STORAGE_FIRE_P = 0.15; // 指定爆弾命中ごとの発火確率
  const DOBBIN_STORAGE_FIRE_DAMAGE_FLOOR = 45; // 母艦機能喪失級の損傷下限（沈没閾値60未満）
  // 入れ子係留の駆逐艦5隻（地図の模式配置でドビンに連なる列）
  const DOBBIN_NESTED_DESTROYER_IDS = Object.freeze(
    ['dewey', 'phelps', 'macdonough', 'worden', 'hull']);
  const DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE = 2; // 各艦への即時破片・延焼被害
  const DOBBIN_STORAGE_FIRE_NESTED_PER_TURN = 0.2;
  const DOBBIN_STORAGE_FIRE_NESTED_CAP = 1.2; // 各艦の継続被害の累計上限

  const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
  const clockForTurn = (turn) => {
    const t = clamp(Math.floor(turn) || 1, 1, WAVE3_END_TURN + 1);
    // 第3波は再武装の時間跳躍後13:00から数える
    const minute = t >= WAVE3_ENTRY_TURN
      ? 13 * 60 + (t - WAVE3_ENTRY_TURN) * TURN_MINUTES
      : START_MINUTE + (t - 1) * TURN_MINUTES;
    return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  };
  const clockForMinute = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const clockForPrologueTurn = (turn) => clockForMinute(
    MIDGET_START_MINUTE + (clamp(Math.floor(turn) || 1, 1, MIDGET_TURNS + 1) - 1) * TURN_MINUTES);
  const minutesToTurns = (minutes) => Math.max(0, Math.ceil((Number(minutes) || 0) / TURN_MINUTES));
  const movementNm = (speedKt, minutes) => Math.max(0, (Number(speedKt) || 0) * (Number(minutes) || 0) / 60);
  const travelTurns = (distanceNm, speedKt) => (speedKt > 0
    ? Math.max(1, Math.ceil(distanceNm / movementNm(speedKt, TURN_MINUTES))) : Infinity);

  function readinessForMinutes(minutesSinceAlert) {
    if (!Number.isFinite(minutesSinceAlert) || minutesSinceAlert < 0) {
      return { id: 'peacetime', name: '平時配置', aaFactor: 0.05, minutesSinceAlert: null };
    }
    const stage = TIME_RULES.readinessStages.find((s) => minutesSinceAlert < s.maxMinutes)
      || TIME_RULES.readinessStages[TIME_RULES.readinessStages.length - 1];
    return { id: stage.id, name: stage.name, aaFactor: stage.aaFactor, minutesSinceAlert };
  }

  // 日本軍編成（戦力検証記録が正本）。空母別・波別・役割別の実数。
  // role: fighter / dive / torpedo / level。loadout は役割から決まる初期兵装。
  const JAPANESE_ORDER = Object.freeze([
    // 第1波183機
    { wave: 1, carrier: '赤城', role: 'level', aircraftKey: 'kate_12', aircraft: 15 },
    { wave: 1, carrier: '赤城', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 12 },
    { wave: 1, carrier: '赤城', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 1, carrier: '加賀', role: 'level', aircraftKey: 'kate_12', aircraft: 14 },
    { wave: 1, carrier: '加賀', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 12 },
    { wave: 1, carrier: '加賀', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 1, carrier: '蒼龍', role: 'level', aircraftKey: 'kate_12', aircraft: 10 },
    { wave: 1, carrier: '蒼龍', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 8 },
    { wave: 1, carrier: '蒼龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 8 },
    { wave: 1, carrier: '飛龍', role: 'level', aircraftKey: 'kate_12', aircraft: 10 },
    { wave: 1, carrier: '飛龍', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 8 },
    { wave: 1, carrier: '飛龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 6 },
    { wave: 1, carrier: '翔鶴', role: 'dive', aircraftKey: 'val_11', aircraft: 26 },
    { wave: 1, carrier: '翔鶴', role: 'fighter', aircraftKey: 'zero_21', aircraft: 5 },
    { wave: 1, carrier: '瑞鶴', role: 'dive', aircraftKey: 'val_11', aircraft: 25 },
    { wave: 1, carrier: '瑞鶴', role: 'fighter', aircraftKey: 'zero_21', aircraft: 6 },
    // 第2波167機（雷撃機なし）
    { wave: 2, carrier: '赤城', role: 'dive', aircraftKey: 'val_11', aircraft: 18 },
    { wave: 2, carrier: '赤城', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '加賀', role: 'dive', aircraftKey: 'val_11', aircraft: 26 },
    { wave: 2, carrier: '加賀', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '蒼龍', role: 'dive', aircraftKey: 'val_11', aircraft: 17 },
    { wave: 2, carrier: '蒼龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '飛龍', role: 'dive', aircraftKey: 'val_11', aircraft: 17 },
    { wave: 2, carrier: '飛龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 8 },
    { wave: 2, carrier: '翔鶴', role: 'level', aircraftKey: 'kate_12', aircraft: 27 },
    { wave: 2, carrier: '瑞鶴', role: 'level', aircraftKey: 'kate_12', aircraft: 27 }
  ].map((x) => Object.freeze(x)));

  const ROLE_INFO = Object.freeze({
    fighter: Object.freeze({ name: '制空隊', loadout: 'strafe', speedKt: 180 }),
    dive: Object.freeze({ name: '急降下爆撃隊', loadout: 'dive_bomb', speedKt: 160 }),
    torpedo: Object.freeze({ name: '雷撃隊', loadout: 'torpedo', speedKt: 150 }),
    level: Object.freeze({ name: '水平爆撃隊', loadout: 'level_ap', speedKt: 150 })
  });
  const LOADOUTS = Object.freeze({
    torpedo: Object.freeze({ name: '九一式魚雷（浅海面改修）', targetKinds: Object.freeze(['mooring']) }),
    level_ap: Object.freeze({ name: '800kg徹甲爆弾', targetKinds: Object.freeze(['mooring']) }),
    level_bomb: Object.freeze({ name: '250kg爆弾（水平爆撃）', targetKinds: Object.freeze(['mooring', 'airfield', 'facility']) }),
    dive_bomb: Object.freeze({ name: '250kg爆弾（急降下）', targetKinds: Object.freeze(['mooring', 'airfield', 'facility']) }),
    strafe: Object.freeze({ name: '機銃掃射', targetKinds: Object.freeze(['mooring', 'airfield', 'facility']) })
  });
  // 兵装は史実配分で固定（2026-12-31）。第2波以降の水平爆撃隊だけ
  // 250kg爆弾で、それ以外は役割の初期兵装のまま転換できない。
  function fixedLoadoutFor(wave, role) {
    if (!ROLE_INFO[role]) return null;
    return wave >= 2 && role === 'level' ? 'level_bomb' : ROLE_INFO[role].loadout;
  }
  // 波ごとの攻撃ウィンドウ（命令・掃射継続・セーブ検証で共通）
  function attackWindow(wave) {
    return wave === 1 ? [ATTACK_START_TURN, 11]
      : wave === 2 ? [WAVE2_ENTRY_TURN, 24]
        : [WAVE3_ENTRY_TURN + 1, WAVE3_END_TURN - 1];
  }
  // 撃沈済み目標の振り替え（2026-12-31）: 元の目標から1.0海里以内の、
  // 固定兵装で狙える艦艇のうち最寄り5隻からランダムに選ぶ。
  // 記録: docs/pearl-harbor-retarget-strafe-passes-implementation-2026-12-31.md
  const RETARGET_MAX_DISTANCE_NM = 1.0;
  const RETARGET_CANDIDATES = 5;
  // 戦闘機隊の飛行場掃射は最大3回（連続ターン）。従来の1ターン完結は
  // 滞空全体の効果・損失を圧縮した抽象だったため、分割にあたり1回あたりを
  // 下げたうえで、効果は回ごとに逓減・損失は回ごとに逓増させる（同記録）。
  // 既定配分300ラン較正: 平均394.5点・損失32.6機（変更前385.7点・27.9機。
  // 差は振り替え攻撃の戦果と掃射反復の損失が主因）
  const STRAFE_MAX_PASSES = 3;
  const STRAFE_PASS_EFFECT = Object.freeze([0.75, 0.55, 0.38]);
  const STRAFE_PASS_LOSS = Object.freeze([0.3, 0.45, 0.64]);
  const strafePassesOf = (unit) => clamp(Math.floor(unit && unit.strafePasses) || 0,
    0, STRAFE_MAX_PASSES);
  // 損傷機突入演出A案（2026-12-31）。1941年12月時点では組織的な特攻は
  // 無く、被弾して帰還不能になった機の個別事象として扱う。プレイヤーは
  // 命令できず、対象は攻撃解決で撃墜判定を受けた機だけ（損傷判定の機は
  // 帰還を試みるため対象外）。爆弾・魚雷は投下済みとして数えず、
  // 機体と残燃料の火災を中心にする。記録:
  // docs/pearl-harbor-crash-attack-implementation-2026-12-31.md
  const CRASH_ATTACK = Object.freeze({
    baseP: 0.025, // 撃墜機1機あたりの基礎確率
    maxPerRun: 2, // 1ラン最大2件（1中隊の攻撃では最大1件）
    roleFactor: Object.freeze({ dive: 1.5, torpedo: 1, fighter: 1, level: 0.4 }),
    // 機種別: 艦への基礎損傷（装甲係数で割る）と火災、飛行場の駐機被害
    aircraft: Object.freeze({
      zero_21: Object.freeze({ name: '零戦', shipDamage: 2.5, shipFire: 18,
        parkedDestroyed: Object.freeze([1, 2]), parkedDamaged: 2 }),
      val_11: Object.freeze({ name: '九九式艦爆', shipDamage: 4, shipFire: 24,
        parkedDestroyed: Object.freeze([2, 3]), parkedDamaged: 3 }),
      kate_12: Object.freeze({ name: '九七式艦攻', shipDamage: 4.5, shipFire: 26,
        parkedDestroyed: Object.freeze([3, 3]), parkedDamaged: 4 })
    }),
    runwayDamage: 4,
    // 施設別損傷（零戦／艦爆／艦攻）。燃料タンク群だけ引火判定がある
    facilityDamage: Object.freeze({
      oil_storage: Object.freeze([4, 6, 7]),
      drydock_yard: Object.freeze([3.5, 5, 6]),
      submarine_base_facility: Object.freeze([3, 4, 4.5])
    }),
    oilIgnitionP: 0.2, // 燃料タンク1基の炎上（群全体の連鎖にはしない）
    oilIgnitionDamage: 10
  });

  // 米基地航空隊（マップ内4飛行場＋マップ外3飛行場）。機数は戦力検証記録の名目値。
  // ホイーラー名目161機にはハレイワ・ベローズ派遣分が含まれるため分離して二重計上を避ける。
  // aircraftKeys は兵器図鑑カタログへの接続用（2026-12-31）。解決は従来どおり
  // parked/fighters の機数で行い、得点・損失には影響しない。
  const US_AIRFIELD_FORCES = Object.freeze({
    wheeler: Object.freeze({ parked: 139, fighters: 123, aircraftKeys: Object.freeze(['p40_b', 'p40_c', 'p36']), note: 'P-40B/C・P-36A中心。密集駐機（派遣分は分離）' }),
    hickam: Object.freeze({ parked: 63, fighters: 0, aircraftKeys: Object.freeze(['b17_d', 'b18', 'a20']), note: 'B-17D・B-18・A-20A。密集駐機' }),
    ford_island_nas: Object.freeze({ parked: 70, fighters: 0, aircraftKeys: Object.freeze(['pby_5']), note: 'PBY中心の海軍航空隊' }),
    ewa: Object.freeze({ parked: 49, fighters: 11, aircraftKeys: Object.freeze(['f4f_3', 'sbd_2', 'sb2u']), note: 'F4F-3・SBD・SB2U。海兵隊' }),
    kaneohe: Object.freeze({ parked: 36, fighters: 0, aircraftKeys: Object.freeze(['pby_5']), note: 'PBY-5 36機。マップ外' }),
    bellows: Object.freeze({ parked: 10, fighters: 3, aircraftKeys: Object.freeze(['o47', 'p40_b']), note: 'O-47等＋P-40派遣隊。マップ外' }),
    haleiwa: Object.freeze({ parked: 12, fighters: 12, aircraftKeys: Object.freeze(['p40_b']), note: 'P-40派遣隊。史実ではほぼ無傷で発進した。マップ外' })
  });
  const FACILITY_PROFILE = Object.freeze({
    oil_storage: Object.freeze({ hp: 100, aa: 0.55, scoreCap: 45 }),
    drydock_yard: Object.freeze({ hp: 100, aa: 0.7, scoreCap: 35 }),
    submarine_base_facility: Object.freeze({ hp: 80, aa: 0.6, scoreCap: 20 })
  });

  const SHIP_PROFILE = Object.freeze({
    battleship: Object.freeze({ hp: 100, armor: 1, aa: 1, sinkThreshold: 100 }),
    repair_ship: Object.freeze({ hp: 45, armor: 0.45, aa: 0.35, sinkThreshold: 60 }),
    target_ship: Object.freeze({ hp: 70, armor: 0.7, aa: 0.02, sinkThreshold: 65 }),
    heavy_cruiser: Object.freeze({ hp: 75, armor: 0.65, aa: 0.6, sinkThreshold: 75 }),
    light_cruiser: Object.freeze({ hp: 60, armor: 0.55, aa: 0.55, sinkThreshold: 62 }),
    destroyer: Object.freeze({ hp: 35, armor: 0.35, aa: 0.32, sinkThreshold: 38 }),
    // 主力艦以外も攻撃可能にする追加艦種（ブラッシュアップ）。
    // 小型艦は急降下爆撃1〜2命中で大破し得るが、得点は低く抑える。
    submarine: Object.freeze({ hp: 25, armor: 0.3, aa: 0.18, sinkThreshold: 30 }),
    minelayer: Object.freeze({ hp: 30, armor: 0.35, aa: 0.28, sinkThreshold: 34 }),
    minesweeper: Object.freeze({ hp: 22, armor: 0.28, aa: 0.22, sinkThreshold: 26 }),
    gunboat: Object.freeze({ hp: 30, armor: 0.35, aa: 0.35, sinkThreshold: 34 }),
    auxiliary: Object.freeze({ hp: 40, armor: 0.4, aa: 0.3, sinkThreshold: 45 }),
    destroyer_tender: Object.freeze({ hp: 55, armor: 0.5, aa: 0.45, sinkThreshold: 60 }),
    submarine_tender: Object.freeze({ hp: 55, armor: 0.5, aa: 0.45, sinkThreshold: 60 }),
    seaplane_tender: Object.freeze({ hp: 55, armor: 0.5, aa: 0.5, sinkThreshold: 60 }),
    oiler: Object.freeze({ hp: 50, armor: 0.45, aa: 0.35, sinkThreshold: 55 }),
    // 病院船ソレース（C案・攻撃対象外の表示艦）。対空0で、得点・被害の
    // 経路からは nonTarget で一括除外する。数値は表示・検証用の置き値
    hospital_ship: Object.freeze({ hp: 40, armor: 0.4, aa: 0, sinkThreshold: 45 })
  });
  // 艦種別の戦果点（沈没/転覆/使用不能と損傷上限）。
  // 主力艦以外は低めにし、小型艦・補助艦だけを狙う得点稼ぎが
  // 戦艦・飛行場を狙う史実寄りの作戦を上回らない形にする。
  const SHIP_SCORE = Object.freeze({
    battleship: Object.freeze([100, 55, 0.55]),
    target_ship: Object.freeze([30, 20, 0.25]),
    heavy_cruiser: Object.freeze([45, 25, 0.35]),
    light_cruiser: Object.freeze([38, 20, 0.32]),
    // 監査2026-12-30: 急降下爆撃隊を小型艦へ集中すると沈没が量産でき
    // 大勝利へ直結したため、小型艦・補助艦はさらに低めへ較正した。
    destroyer: Object.freeze([8, 4, 0.15]),
    submarine: Object.freeze([7, 4, 0.15]),
    minelayer: Object.freeze([8, 4, 0.15]),
    minesweeper: Object.freeze([6, 3, 0.12]),
    gunboat: Object.freeze([8, 4, 0.15]),
    auxiliary: Object.freeze([12, 6, 0.18]),
    destroyer_tender: Object.freeze([18, 9, 0.2]),
    submarine_tender: Object.freeze([18, 9, 0.2]),
    seaplane_tender: Object.freeze([18, 9, 0.2]),
    oiler: Object.freeze([20, 10, 0.2]),
    repair_ship: Object.freeze([15, 8, 0.2]),
    hospital_ship: Object.freeze([0, 0, 0])
  });

  function splitSquadrons(aircraft) {
    // 中隊9機を操作単位とし、端数で1機中隊を作らないよう均等に分ける
    // （例: 12機→6+6、26機→9+9+8）。小隊3機は表示・損害配分単位。
    const total = Math.max(0, Math.floor(aircraft) || 0);
    if (total === 0) return [];
    const count = Math.ceil(total / OPERATE_AIRCRAFT);
    const base = Math.floor(total / count);
    const extra = total - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
  }
  const flightsOf = (aircraft) => {
    const flights = [];
    let rest = aircraft;
    while (rest > DISPLAY_AIRCRAFT) { flights.push(DISPLAY_AIRCRAFT); rest -= DISPLAY_AIRCRAFT; }
    if (rest > 0) flights.push(rest);
    return flights;
  };

  function mapData() {
    const map = global.SolomonPearlHarborMap;
    if (!map) throw new Error('真珠湾マップ（SolomonPearlHarborMap）が読み込まれていません');
    return map;
  }

  // 既定目標（史実の目標割り振り）。中隊数ではなく機数の重みで配分し、
  // 端数中隊の偏りで史実と逆の艦が沈むことを避ける。プレイヤーは進入前に変更できる。
  function defaultTargetWeights(unit) {
    if (unit.role === 'torpedo') {
      return [['west_virginia', 14], ['oklahoma', 12], ['california', 8], ['nevada', 4], ['utah', 4], ['vestal', 2]];
    }
    if (unit.role === 'level') {
      return unit.wave === 1
        ? [['arizona', 14], ['maryland', 8], ['tennessee', 8], ['pennsylvania', 6], ['california', 5], ['nevada', 4], ['oklahoma', 2], ['west_virginia', 2]]
        : [['ford_island_nas', 18], ['hickam', 18], ['kaneohe', 18]]; // 第2波水平はカネオヘも主目標
    }
    if (unit.role === 'dive') {
      if (unit.wave === 1) {
        return unit.carrier === '翔鶴' ? [['ford_island_nas', 14], ['hickam', 12]]
          : [['wheeler', 13], ['ewa', 12]];
      }
      return [['nevada', 14], ['california', 12], ['maryland', 10], ['tennessee', 10],
        ['pennsylvania', 10], ['arizona', 8], ['oklahoma', 7], ['west_virginia', 7]];
    }
    // 制空隊: 赤城・加賀はフォード島/ヒッカム、蒼龍・飛龍はホイーラー/エワ、
    // 翔鶴・瑞鶴は史実どおりカネオヘ（マップ外）。
    if (unit.wave === 1 && (unit.carrier === '翔鶴' || unit.carrier === '瑞鶴')) {
      return [['kaneohe', 11]];
    }
    if (unit.wave === 1 && (unit.carrier === '蒼龍' || unit.carrier === '飛龍')) {
      return [['wheeler', 9], ['ewa', 5]];
    }
    return unit.wave === 1 ? [['ford_island_nas', 12], ['hickam', 10], ['wheeler', 6]]
      : [['ford_island_nas', 12], ['hickam', 10], ['wheeler', 7], ['bellows', 6]];
  }
  // 艦艇目標は中隊単位の粒度では重み配分が粗くなるため、史実の命中分布に
  // 近い既定配分を中隊順序で固定する（プレイヤーは進入前に変更できる）。
  const DEFAULT_TARGET_SEQUENCE = Object.freeze({
    '1:torpedo': Object.freeze(['west_virginia', 'oklahoma', 'california', 'west_virginia', 'oklahoma', 'utah']),
    '1:level': Object.freeze(['arizona', 'maryland', 'tennessee', 'arizona', 'pennsylvania', 'california', 'nevada', 'arizona']),
    '2:dive': Object.freeze(['nevada', 'california', 'maryland', 'tennessee', 'pennsylvania', 'helena', 'arizona', 'west_virginia', 'california'])
  });
  function assignDefaultTargets(units) {
    const assigned = {};
    const sequenceCount = {};
    for (const unit of units) {
      const sequence = DEFAULT_TARGET_SEQUENCE[`${unit.wave}:${unit.role}`];
      if (sequence) {
        const idx = sequenceCount[`${unit.wave}:${unit.role}`] || 0;
        sequenceCount[`${unit.wave}:${unit.role}`] = idx + 1;
        unit.targetId = sequence[idx % sequence.length];
        continue;
      }
      const weights = defaultTargetWeights(unit);
      let best = weights[0][0]; let bestRatio = Infinity;
      for (const [targetId, weight] of weights) {
        const key = `${unit.wave}:${unit.role}:${targetId}`;
        const ratio = ((assigned[key] || 0) + unit.initialAircraft) / weight;
        if (ratio < bestRatio) { bestRatio = ratio; best = targetId; }
      }
      unit.targetId = best;
      const key = `${unit.wave}:${unit.role}:${best}`;
      assigned[key] = (assigned[key] || 0) + unit.initialAircraft;
    }
  }

  function createState(options) {
    const opts = options || {};
    const map = mapData();
    const units = [];
    const roleCount = {};
    for (const group of JAPANESE_ORDER) {
      for (const size of splitSquadrons(group.aircraft)) {
        const roleKey = `${group.wave}:${group.role}`;
        const indexInRole = roleCount[roleKey] || 0;
        roleCount[roleKey] = indexInRole + 1;
        const entryId = group.wave === 1
          ? (group.role === 'torpedo' || group.role === 'level' ? 'jp_north_approach' : 'jp_west_approach')
          : 'jp_northeast_approach';
        const entry = map.ENTRY_POINTS.find((e) => e.id === entryId);
        const unit = {
          id: `jp_w${group.wave}_${units.length + 1}`,
          side: 'JP', wave: group.wave, carrier: group.carrier, role: group.role,
          roleName: ROLE_INFO[group.role].name, aircraftKey: group.aircraftKey,
          aircraft: size, initialAircraft: size, flights: flightsOf(size),
          damaged: 0, lost: 0, loadout: fixedLoadoutFor(group.wave, group.role),
          status: 'reserve', // reserve→approaching→attacking→returning→returned
          entryTurn: group.wave === 1 ? ORDER_DEADLINE_TURNS[1] : WAVE2_ENTRY_TURN,
          entryId, lat: entry.lat, lon: entry.lon,
          targetId: null, attackTurn: null, ordnanceUsed: false, loiterTurns: 0, strafePasses: 0
        };
        // 攻撃順序を分散させる（全中隊が同ターンに一斉解決しない）。
        // 第1波は07:55〜08:25頃、第2波は08:50〜09:35頃に攻撃が集中する。
        const windowStart = group.wave === 1 ? ATTACK_START_TURN : WAVE2_ENTRY_TURN;
        const spread = group.wave === 1 ? 6 : 9;
        unit.attackTurn = windowStart + (indexInRole % spread);
        units.push(unit);
      }
    }
    assignDefaultTargets(units);
    const ships = map.MOORINGS.map((m) => {
      const profile = SHIP_PROFILE[m.kind] || SHIP_PROFILE.battleship;
      return {
        id: m.id, name: m.name, kind: m.kind, kindLabel: m.kindLabel || null,
        catalogKey: m.catalogKey || null,
        berth: m.berth, pairId: m.pairId || null,
        lat: m.lat, lon: m.lon, headingDeg: m.headingDeg,
        torpedoReachable: m.torpedoReachable === true,
        nonTarget: m.nonTarget === true,
        onMarineRailway: m.onMarineRailway === true,
        nearlyDefenseless: m.nearlyDefenseless === true,
        canAttemptSortie: m.canAttemptSortie === true,
        hp: profile.hp, maxHp: profile.hp, armor: profile.armor,
        aa: Number.isFinite(m.aaOverride) ? m.aaOverride : profile.aa,
        scoreOverride: Array.isArray(m.scoreOverride) ? [...m.scoreOverride] : null,
        sinkThreshold: profile.sinkThreshold,
        damage: 0, fire: 0, flooding: 0, torpedoHits: 0, bombHits: 0,
        oilFireDamage: 0, drydockFireDamage: 0, neoshoFireDamage: 0,
        oglalaOilFireDamage: 0, // 継続被害の累計（上限管理用）
        raleighNearCapsize: 0, // ローリー転覆寸前の印（0なし/1転覆寸前/2転覆判定成功）
        pyroMagazineDamage: 0, // パイロ船倉誘爆の印（判定成功・爆発済み）
        pyroExplosionTurn: 0, // パイロ遅延爆発の予定ターン（0は予定なし）
        castorLighterDamage: 0, // キャスター爆雷ライター誘爆の印
        curtissAvGasFireDamage: 0, // カーティス航空ガソリン火災の印／メデューサ継続累計
        dobbinStorageFireDamage: 0, // ドビン保管区画火災の印／入れ子駆逐艦継続累計
        status: m.berth === 'drydock' ? 'drydock' : 'moored', // moored/drydock/sortieing/sunk/capsized/grounded
        sortieOrdered: false, speedKt: 0, routeIndex: 0
      };
    });
    const airfields = [...map.AIRFIELDS, ...(map.OFF_MAP_AIRFIELDS || [])].map((a) => {
      const force = US_AIRFIELD_FORCES[a.id] || { parked: 0, fighters: 0, note: '' };
      const offMap = (map.OFF_MAP_AIRFIELDS || []).some((x) => x.id === a.id);
      return {
        id: a.id, name: a.name, service: a.service, lat: a.lat, lon: a.lon, offMap,
        parked: force.parked, initialParked: force.parked, fighters: force.fighters,
        destroyed: 0, damagedAircraft: 0, runwayDamage: 0,
        // ハレイワ・ベローズの派遣隊は密集駐機しておらず発進しやすかった
        denseParking: !['haleiwa', 'bellows'].includes(a.id),
        scrambled: 0, note: force.note,
        aircraftKeys: [...(force.aircraftKeys || [])]
      };
    });
    const facilities = (map.FACILITIES || []).map((f) => {
      const profile = FACILITY_PROFILE[f.id] || { hp: 100, aa: 0.6, scoreCap: 30 };
      return {
        id: f.id, name: f.name, kind: 'facility', lat: f.lat, lon: f.lon,
        hp: profile.hp, maxHp: profile.hp, aa: profile.aa, scoreCap: profile.scoreCap,
        damage: 0, status: 'intact' // intact/damaged/disabled
      };
    });
    const skipMidget = opts.skipMidget === true || opts.startPhase === 'air';
    const midgets = MIDGET_ORDER.map((m, i) => ({
      id: `jp_midget_${i + 1}`, side: 'JP', name: `甲標的${i + 1}`,
      mother: m.mother, aircraftKey: 'kohyoteki_ss',
      lat: m.lat, lon: m.lon, battery: m.battery, torpedoes: 2,
      stance: 'normal', targetId: m.targetId,
      status: 'infiltrating', // infiltrating/inside/escaping/escaped/sunk/stranded
      detectedCount: 0, enteredHarbor: false, firedTurn: null
    }));
    // オパナ・ウォード警報の分岐。史実（一般警報なし）を多数派とし、
    // ウォード報告が即時処理される分岐12%・オパナ探知が正しく伝わる分岐8%。
    const seedValue = Number.isFinite(opts.seed) ? opts.seed : 19411207;
    const branchRoll = ((seedValue * 2654435761) >>> 0) % 100;
    const warningBranch = ['historical', 'ward', 'opana'].includes(opts.warningBranch)
      ? opts.warningBranch
      : branchRoll < 12 ? 'ward' : branchRoll < 20 ? 'opana' : 'historical';
    const warningAlertMinute = warningBranch === 'ward' ? 7 * 60 + 25
      : warningBranch === 'opana' ? 7 * 60 + 15 : null;
    const state = {
      scenarioId: map.SCENARIO.id, turn: 1, endTurn: FULL_TURNS,
      warningBranch, warningTriggered: skipMidget && warningAlertMinute != null,
      thirdWaveDecided: false, thirdWaveLaunched: false, attackCounts: null,
      phase: skipMidget ? 'air' : 'midget', // midget（甲標的侵入）→air（航空攻撃）
      prologueTurn: skipMidget ? MIDGET_TURNS + 1 : 1,
      clock: skipMidget ? clockForTurn(1) : clockForPrologueTurn(1),
      // 警報到達ターン（最初の攻撃で成立。警報分岐で航空開始前に成立する場合は負値）
      alertTurn: skipMidget && warningAlertMinute != null
        ? 1 + Math.ceil((warningAlertMinute - START_MINUTE) / TURN_MINUTES) : null,
      // 甲標的発覚報告の蓄積。史実は報告が確認待ちで一般警報にならなかったため、
      // 単発の発覚では警報は成立せず、蓄積か湾内雷撃命中で初めて波及する。
      reportScore: 0, preAlertMinute: skipMidget ? warningAlertMinute : null,
      events: {}, // 独自イベントの発火済み記録（旧セーブは validateState で補う）
      // 到着イベントの結果（得点には直接響かせない。B-17は着陸後に駐機へ加わる）
      b17Arrival: null, // { damaged, delayed, landed }
      sbdArrival: null, // { arrived, lostFriendly, lostJapanese, damaged }
      units, ships, airfields, facilities, midgets, log: [],
      stats: { torpedoLaunched: 0, torpedoHits: 0, bombHits: 0, japaneseLost: 0, japaneseDamaged: 0,
        crashAttacks: 0,
        midgetDetected: 0, midgetSunk: 0, midgetEntered: 0,
        midgetTorpedoLaunched: 0, midgetTorpedoHits: 0 },
      seed: Number.isFinite(opts.seed) ? opts.seed : 19411207,
      rngState: (Number.isFinite(opts.seed) ? opts.seed : 19411207) >>> 0,
      finished: false
    };
    // 甲標的を飛ばして航空から始める場合も、開始時点で進入中の
    // KGMB放送とト連送（07:49）は発火済みとして出す
    if (skipMidget) {
      fireSignalEvent(state, 'kgmb');
      fireSignalEvent(state, 'to_signal');
    }
    return state;
  }

  const findUnit = (state, unitId) => state.units.find((u) => u.id === unitId) || null;
  const findShip = (state, shipId) => state.ships.find((s) => s.id === shipId) || null;
  const findAirfield = (state, id) => state.airfields.find((a) => a.id === id) || null;
  const findFacility = (state, id) => (state.facilities || []).find((f) => f.id === id) || null;
  function targetOf(state, targetId) {
    const ship = findShip(state, targetId);
    if (ship) return { kind: 'mooring', target: ship };
    const airfield = findAirfield(state, targetId);
    if (airfield) return { kind: 'airfield', target: airfield };
    const facility = findFacility(state, targetId);
    if (facility) return { kind: 'facility', target: facility };
    return null;
  }
  // 同時攻撃の混雑。同じターン・同じ目標へ集中するほど攻撃効果が逓減する
  // （雷撃航路・降下経路の干渉と、対空砲火の集中）。既定の分散順序ではほぼ効かない。
  function congestionEffect(sameTargetBefore, totalBefore) {
    return Math.max(0.35, 1 / (1 + 0.14 * Math.max(0, sameTargetBefore)
      + 0.028 * Math.max(0, totalBefore - 6)));
  }
  // 命令時点の混雑見込み。実解決は中隊の並び順に attackCounts を
  // 積むため、効果率は「この中隊より先に攻撃する他中隊」だけで出す
  // （全他中隊が先行する最悪値だけを示すと先頭中隊まで過小表示になる。
  // 監査2026-12-31）。制空隊の飛行場掃射は継続分（2〜3回目）も
  // 予定攻撃として数え、中止・帰還・弾薬使用済みは数えない。
  // 振り替えは攻撃時点の現場判断のため、計画目標のまま数える。
  function plannedCongestion(state, unit, targetId, attackTurn) {
    // 攻撃対象外（病院船）は混雑計算にも入れない（C案）
    const targetShip = findShip(state, targetId);
    if (targetShip && targetShip.nonTarget) {
      return { sameTarget: 0, sameTurn: 0, sameTargetBefore: 0,
        totalBefore: 0, effect: 1 };
    }
    const scheduledAt = (u) => {
      const uTarget = findShip(state, u.targetId);
      if (uTarget && uTarget.nonTarget) return false;
      if (u.ordnanceUsed || u.aircraft <= 0
        || ['returned', 'lost', 'returning'].includes(u.status)) return false;
      if (u.attackTurn === attackTurn) return true;
      const field = u.role === 'fighter' && u.loadout === 'strafe'
        ? findAirfield(state, u.targetId) : null;
      if (!field || attackTurn < u.attackTurn) return false;
      const done = u.status === 'attacking' ? strafePassesOf(u) : 0;
      // 駐機が尽きていれば継続掃射は打ち切られ混雑に数えない
      if (field.parked <= 0) return done === 0 && attackTurn === u.attackTurn;
      const [, windowEnd] = attackWindow(u.wave);
      return attackTurn <= Math.min(u.attackTurn + (STRAFE_MAX_PASSES - done) - 1,
        windowEnd, state.endTurn || FULL_TURNS);
    };
    const unitIndex = state.units.findIndex((u) => u.id === unit.id);
    let sameTarget = 0; let sameTurn = 0;
    let sameTargetBefore = 0; let totalBefore = 0;
    state.units.forEach((u, i) => {
      if (u.id === unit.id || !scheduledAt(u)) return;
      sameTurn++;
      if (u.targetId === targetId) sameTarget++;
      if (unitIndex < 0 || i < unitIndex) {
        totalBefore++;
        if (u.targetId === targetId) sameTargetBefore++;
      }
    });
    return {
      sameTarget, sameTurn, sameTargetBefore, totalBefore,
      effect: congestionEffect(sameTargetBefore, totalBefore)
    };
  }
  // 振り替え候補（純粋関数。乱数を消費しない）。元の目標から距離順に、
  // 固定兵装で狙える生存艦を1.0海里以内・最寄り5隻まで返す
  function retargetCandidates(state, unit, origin) {
    if (!state || !unit || !origin) return [];
    const loadout = LOADOUTS[unit.loadout];
    if (!loadout || !loadout.targetKinds.includes('mooring')) return [];
    const map = mapData();
    return state.ships
      .filter((ship) => ship.id !== origin.id && !ship.nonTarget
        && !['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)
        && (unit.loadout !== 'torpedo' || ship.torpedoReachable))
      .map((ship) => ({ ship,
        distanceNm: map.distanceNm(origin.lat, origin.lon, ship.lat, ship.lon) }))
      .filter((x) => x.distanceNm <= RETARGET_MAX_DISTANCE_NM)
      .sort((a, b) => a.distanceNm - b.distanceNm
        || (a.ship.id < b.ship.id ? -1 : 1))
      .slice(0, RETARGET_CANDIDATES)
      .map((x) => x.ship);
  }
  const minutesSinceAlert = (state) => (state.alertTurn == null || state.turn < state.alertTurn
    ? null : (state.turn - state.alertTurn) * TURN_MINUTES);
  const readiness = (state) => readinessForMinutes(minutesSinceAlert(state));
  // 08:00前対空不可: 警戒態勢でない（平時配置／奇襲直後）間は、砲員配置が
  // 間に合わず米軍対空射撃は始まらない。警報が先行して「砲員配置中」以上に
  // なっていれば08:00前でも対空射撃可（オパナ・ウォード・甲標的発覚分岐）。
  const aaSilenced = (state) => Boolean(state) && state.phase === 'air'
    && state.turn < AA_SILENCE_END_TURN
    && ['peacetime', 'surprise'].includes(readiness(state).id);

  // 到着・条件イベントの共通記録（バナー＋戦況報告、一度だけ）。
  function recordNarrativeEvent(state, eventId, message, clock) {
    if (!state || state.phase !== 'air' || !Object.hasOwn(SIGNAL_EVENTS, eventId)) return null;
    if (!state.events || typeof state.events !== 'object'
      || Array.isArray(state.events)) state.events = {};
    if (state.events[eventId]) return null;
    const entry = { type: 'signal_event', eventId,
      clock: clock || SIGNAL_EVENTS[eventId].clock,
      title: SIGNAL_EVENTS[eventId].title, message };
    state.events[eventId] = { clock: entry.clock, title: entry.title };
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push(entry);
    return entry;
  }
  // 候補11 B-17到着（08:05頃）。誤射は損傷・着陸遅延のみで撃墜なし。
  // 着陸後はヒッカム駐機へ加わり、その後の攻撃で被害を受ける対象になる。
  function resolveB17Arrival(state, rng) {
    if (!state || state.phase !== 'air' || state.finished
      || state.turn < ARRIVAL_EVENT_TURNS.b17_arrival
      || (state.events && state.events.b17_arrival)) return null;
    const ready = readiness(state);
    const damagedP = 0.05 + 0.12 * ready.aaFactor;
    let damaged = 0;
    for (let i = 0; i < B17_COUNT; i++) if (rng() < damagedP) damaged++;
    const landed = B17_COUNT - damaged;
    const hickam = findAirfield(state, 'hickam');
    if (hickam && landed > 0) {
      hickam.parked += landed;
      hickam.initialParked += landed;
    }
    state.b17Arrival = { damaged, delayedPending: damaged, landed };
    // 敵の正確な損傷機数は出さず定性表現にする（右パネル統一監査2026-12-31。
    // 総数12機は史実固定値のためそのまま示す）
    return recordNarrativeEvent(state, 'b17_arrival',
      '本土から飛来したB-17 12機が、弾薬も積まず丸腰のまま攻撃の最中にヒッカムへ着陸を試みている。'
      + (damaged > 0
        ? '味方と分からない米軍対空砲火を浴びて一部が損傷し、着陸が遅れている。撃墜された機はない'
        : '米軍対空砲火を浴びながらも全機が着陸した'));
  }
  function resolveB17DelayedLanding(state) {
    const arrival = state && state.b17Arrival;
    if (!state || state.phase !== 'air' || state.finished || !arrival
      || !(arrival.delayedPending > 0)
      || state.turn < B17_DELAYED_LANDING_TURN) return null;
    const count = arrival.delayedPending;
    arrival.delayedPending = 0;
    arrival.landed = (arrival.landed || 0) + count;
    const hickam = findAirfield(state, 'hickam');
    if (hickam) { hickam.parked += count; hickam.initialParked += count; }
    const entry = { type: 'b17_delayed_landing', clock: state.clock,
      message: '損傷して着陸が遅れていたB-17もヒッカムへ着陸した' };
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push(entry);
    return entry;
  }
  // 候補12 エンタープライズSBD。誤射撃墜あり（期待約1機）、日本軍機による
  // 撃墜分も含める。得点には響かせない。08:00前の先行組は、警戒態勢でない
  // 間は米軍対空砲火自体が始まっていないため誤射は起きない。
  function resolveSbdGroup(state, eventId, rng) {
    if (!state || state.phase !== 'air' || state.finished
      || !Object.hasOwn(SBD_GROUP_SIZES, eventId)
      || state.turn < ARRIVAL_EVENT_TURNS[eventId]
      || (state.events && state.events[eventId])) return null;
    const count = SBD_GROUP_SIZES[eventId];
    const ready = readiness(state);
    const silenced = aaSilenced(state);
    const friendlyP = silenced ? 0 : 0.02 + 0.04 * ready.aaFactor;
    const fighterPresence = state.units.some((u) => u.wave <= 2 && u.role === 'fighter'
      && u.attackTurn >= state.turn - 3 && u.attackTurn <= state.turn + 2);
    const japaneseP = fighterPresence ? 0.28 : 0.12;
    const damagedP = 0.08 + 0.06 * ready.aaFactor;
    let lostFriendly = 0; let lostJapanese = 0; let damaged = 0;
    for (let i = 0; i < count; i++) {
      const roll = rng();
      if (roll < friendlyP) lostFriendly++;
      else if (roll < friendlyP + japaneseP) lostJapanese++;
      else if (roll < friendlyP + japaneseP + damagedP) damaged++;
    }
    const arrived = count - lostFriendly - lostJapanese;
    const total = state.sbdArrival && typeof state.sbdArrival === 'object'
      ? state.sbdArrival : { arrived: 0, lostFriendly: 0, lostJapanese: 0, damaged: 0 };
    total.arrived += arrived;
    total.lostFriendly += lostFriendly;
    total.lostJapanese += lostJapanese;
    total.damaged += damaged;
    state.sbdArrival = total;
    // 敵の正確な喪失・損傷・着陸機数は出さず定性表現にする
    // （右パネル統一監査2026-12-31。組の総数は史実固定値のためそのまま示す）
    const parts = [];
    if (lostJapanese > 0) parts.push('日本軍機に撃墜された機もある');
    if (lostFriendly > 0) parts.push('味方と分からない米軍対空砲火の誤射で失われた機もある');
    if (silenced) parts.push('米軍対空砲火はまだ始まっておらず、誤射はなかった');
    return recordNarrativeEvent(state, eventId,
      `エンタープライズから発進したSBD偵察機${count}機がフォード島へ到着しつつある。`
      + (parts.length ? `${parts.join('。')}。` : '')
      + (arrived > 0 ? '残りはフォード島へ着陸した' : '着陸できた機はなかった')
      + (damaged > 0 ? '（損傷した機も含む）' : ''));
  }
  // 独自イベント10 ハレイワからのP-40発進。迎撃効果は既存の戦闘機発進
  // （scrambled→迎撃係数）へ接続済みで、ここでは二重に強くしない。
  // ハレイワ駐機が先に破壊されて発進機が残らなければイベントは起きない。
  function checkHaleiwaScramble(state) {
    // 史実の第1回出撃は08:15頃（第7ターン）。警報分岐で発進準備が
    // 早まっても、人物名付きイベントはその時刻より前に出さない（監査2026-12-30）
    if (!state || state.phase !== 'air' || state.finished || state.turn < 7
      || (state.events && state.events.haleiwa_scramble)) return null;
    const haleiwa = findAirfield(state, 'haleiwa');
    if (!haleiwa || !(haleiwa.scrambled > 0)) return null;
    const who = haleiwa.scrambled >= 2
      ? 'テイラー少尉とウェルチ少尉らがP-40で' : 'P-40が';
    return recordNarrativeEvent(state, 'haleiwa_scramble',
      `ハレイワ陸軍補助飛行場から${who}発進した。迎撃に加わっている`);
  }
  // 独自イベント13 モナハンと甲標的（史実08:43頃）。湾内へ入った甲標的が
  // 08:40以降も湾内・主水道付近（緯度21.315以北＝湾口水道の内側）に
  // 残っていた場合、モナハンが体当たり・爆雷で撃沈を試みる。電池切れ等で
  // 行動不能（stranded）になった侵入済み甲標的も、浮上・漂流して発見され
  // 得るため対象に含める（通常プレイでは侵入済み甲標的は08:40時点で
  // ほぼ行動不能化しており、航行中のものだけでは発火しなかった。
  // 甲標的の湾内滞留自体は変えない。2026-12-31全体再監査）
  function checkMonaghanRam(state, rng) {
    if (!state || state.phase !== 'air' || state.finished
      || state.turn < MONAGHAN_TURN
      || (state.events && state.events.monaghan_ram)) return null;
    const monaghan = findShip(state, 'monaghan');
    if (!monaghan || ['sunk', 'capsized', 'disabled', 'escaped'].includes(monaghan.status)) return null;
    const target = (state.midgets || []).find((m) => m.enteredHarbor
      && m.lat >= 21.315
      && ['inside', 'escaping', 'stranded'].includes(m.status));
    if (!target) return null;
    if (rng() >= 0.65) return null; // 回避されれば次のターンに再試行
    target.status = 'sunk';
    state.stats.midgetSunk++;
    return recordNarrativeEvent(state, 'monaghan_ram',
      `真珠湾内へ侵入していた${target.name}へ駆逐艦モナハンが体当たりし、`
      + '爆雷攻撃で撃沈した', `${state.clock}頃`);
  }
  // 独自イベント14 酒巻少尉の捕虜。座礁・行動不能の甲標的がある場合の
  // 終了後エピローグ（得点には響かせない）。
  function checkSakamakiCapture(state) {
    if (!state || state.phase !== 'air' || !state.finished
      || (state.events && state.events.sakamaki_capture)) return null;
    if (!(state.midgets || []).some((m) => m.mother === '伊24'
      && m.status === 'stranded' && !m.jumpStranded)) return null;
    return recordNarrativeEvent(state, 'sakamaki_capture',
      '座礁した甲標的の乗員、酒巻和男少尉はオアフ島東岸で米軍の捕虜となった。'
      + '米軍にとって最初の捕虜である');
  }

  // 独自イベント1〜6の発火。一度だけ発火し、戦況報告（log）へ残す。
  // 即応度は段階語だけを示し、正確な内部値（aaFactor）は出さない。
  function fireSignalEvent(state, eventId) {
    if (!state || !DIRECT_SIGNAL_IDS.includes(eventId)) return null;
    // 局面・時期外の直接呼び出しでは発火させない（甲標的序盤に米軍警報が
    // 出て警報成立が前倒しになる等。監査2026-12-30）。
    // 知事宣言だけは、第3波進入直前か、第3波未実施時の終了後
    // エピローグでの発火を許す（史実11:15頃は通常終了10:00より後）
    if (state.phase !== 'air') return null;
    if (eventId === 'governor_declaration') {
      const beforeThirdWave = !state.finished && state.thirdWaveLaunched
        && state.turn >= WAVE3_ENTRY_TURN;
      const epilogue = state.finished && !state.thirdWaveLaunched
        && state.turn >= FULL_TURNS;
      if (!beforeThirdWave && !epilogue) return null;
    } else if (state.finished
      || !(state.turn >= SIGNAL_EVENT_MIN_TURN[eventId])) return null;
    if (!state.events || typeof state.events !== 'object'
      || Array.isArray(state.events)) state.events = {};
    if (state.events[eventId]) return null;
    const ready = readiness(state);
    let title = SIGNAL_EVENTS[eventId].title;
    let message = '';
    if (eventId === 'kgmb') {
      // 淵田隊長の戦後回想には疑義もあるため断定せず、警報分岐で既に
      // 警戒態勢にある場合は「気づいていない傍証」とは言わない（監査2026-12-30）
      const alerted = ready.id !== 'peacetime' && ready.id !== 'surprise';
      message = `ホノルルのKGMB等は${alerted ? '警報下でも' : ''}通常放送を続けている。`
        + '淵田隊長は戦後、放送の方位で針路を確認したと述べている'
        + '（第1波の攻撃精度+2%）。'
        + (alerted ? '' : '通常放送が続くこと自体、米軍が気づいていない傍証でもある');
    } else if (eventId === 'to_signal') {
      message = '淵田隊長が「ト・ト・ト」（全隊突撃せよ）を発信。第1波、突撃開始';
    } else if (eventId === 'tora_signal') {
      if (ready.id === 'peacetime' || ready.id === 'surprise') {
        message = `「トラ・トラ・トラ」——奇襲に成功せり。米軍即応度は「${ready.name}」のままで、攻撃開始が迫っている`;
      } else {
        title = '奇襲ならず';
        message = `米軍は既に警戒態勢にある（即応度「${ready.name}」）。`
          + '「トラ・トラ・トラ」（奇襲成功）の信号は送られなかった';
      }
    } else if (eventId === 'air_raid_message') {
      // 既存の即応度4段階（警報到達からの経過時間で上昇）への接続。
      // 既に警報成立済みなら追加の上昇は与えず二重に上げない。
      // 未成立・未来の警報だけ、この電文をもって警報成立とする。
      if (state.alertTurn == null || state.alertTurn > state.turn) {
        state.alertTurn = state.turn;
      }
      message = 'フォード島から米軍警報電文「AIR RAID, PEARL HARBOR. THIS IS NO DRILL.」'
        + '（真珠湾空襲さる。演習にあらず）が発信された。'
        + '米軍即応度は時間とともに段階的に上がっていく';
    } else if (eventId === 'emergency_broadcast') {
      // 既存の即応度4段階への接続。「演習にあらず」電文と合わせて
      // 二重に上げず、帰隊した兵員で砲員配置が進む根拠として示す。
      // 警報未成立・未来の場合だけ、この放送をもって警報成立とする。
      if (state.alertTurn == null || state.alertTurn > state.turn) {
        state.alertTurn = state.turn;
      }
      const readyNow = readiness(state);
      message = 'ホノルルのKGMB等が通常番組を中断し、緊急放送を開始した。'
        + '「全軍人は直ちに帰隊せよ。市民は道路に出ず、電話を使わず、屋内にとどまれ」。'
        + `帰隊した兵員で砲員配置が進み、米軍即応度は「${readyNow.name}」から段階的に上がっていく`;
    } else if (eventId === 'governor_declaration') {
      if (state.thirdWaveLaunched) {
        message = 'ポインデクスター知事がラジオで緊急事態を宣言し、'
          + '11:30に防衛期間を布告して準州防衛隊の動員を命じた。'
          + '第3波の到着前に米軍の警戒は一段上がっている（第3波への対空による損失・損傷+5%）。'
          + '同日午後には戒厳令が布告され、軍政へ移行する';
      } else {
        message = 'その後、ポインデクスター知事はラジオで緊急事態を宣言し、'
          + '11:30に防衛期間を布告した。同日午後には戒厳令が布告され、ハワイは軍政下に入った';
      }
    }
    const entry = { type: 'signal_event', eventId,
      clock: SIGNAL_EVENTS[eventId].clock, title, message };
    state.events[eventId] = { clock: entry.clock, title };
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push(entry);
    return entry;
  }
  // そのターンに入った時点で発火すべき信号イベント（跨いだ分も順に発火する）
  function fireDueSignalEvents(state) {
    if (!state || state.phase !== 'air') return;
    fireSignalEvent(state, 'kgmb');
    fireSignalEvent(state, 'to_signal');
    if (state.turn >= 2) fireSignalEvent(state, 'tora_signal');
    if (state.turn >= 3) fireSignalEvent(state, 'air_raid_message');
    if (state.turn >= 4) fireSignalEvent(state, 'emergency_broadcast');
    if (state.thirdWaveLaunched && state.turn >= WAVE3_ENTRY_TURN) {
      fireSignalEvent(state, 'governor_declaration');
    }
  }

  // 条件発火の被害イベント。一度だけ発火し、戦況報告へ残す。
  // 損傷の正確な内部値は出さず、粗い段階語だけを示す。
  function fireDamageEvent(state, eventId, message) {
    if (!state || state.phase !== 'air' || !Object.hasOwn(DAMAGE_EVENTS, eventId)) return null;
    if (!state.events || typeof state.events !== 'object'
      || Array.isArray(state.events)) state.events = {};
    if (state.events[eventId]) return null;
    const entry = { type: 'damage_event', eventId, clock: state.clock,
      title: DAMAGE_EVENTS[eventId].title, message };
    state.events[eventId] = { clock: entry.clock, title: entry.title };
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push(entry);
    return entry;
  }
  const shipDead = (ship) => ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status);
  // 転覆（オクラホマ魚雷5本、ユタ2本）。到達時点で既に沈没判定域のため
  // 得点は変わらず、状態を転覆へ寄せてイベントを出す。
  function checkCapsize(state, ship) {
    if (!ship || !Object.hasOwn(CAPSIZE_TORPEDO_HITS, ship.id)) return null;
    if (ship.torpedoHits < CAPSIZE_TORPEDO_HITS[ship.id]) return null;
    if (['escaped', 'disabled'].includes(ship.status)) return null;
    ship.status = 'capsized';
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    return fireDamageEvent(state, `${ship.id}_capsize`,
      `${ship.name}は魚雷${CAPSIZE_TORPEDO_HITS[ship.id]}本を受けて転覆した`);
  }
  // アリゾナ弾薬庫大爆発。800kg徹甲弾の命中ごとに判定する。
  function checkArizonaMagazine(state, ship, rng, wasDead) {
    // 既に沈没・大破した艦への命中では再判定しない（沈没させた命中自体は対象）
    if (!ship || ship.id !== 'arizona' || wasDead || state.events?.arizona_magazine) return null;
    if (rng() >= ARIZONA_MAGAZINE_P) return null;
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    ship.status = 'sunk';
    ship.fire = 100;
    const vestal = findShip(state, 'vestal');
    const vestalHit = Boolean(vestal && !shipDead(vestal));
    if (vestalHit) {
      applyShipDamage(vestal, 12, 'fire');
      vestal.fire = clamp(vestal.fire + 40, 0, 100);
    }
    return fireDamageEvent(state, 'arizona_magazine',
      '徹甲爆弾がアリゾナの前部弾薬庫を誘爆させ、大爆発とともに沈没した。'
      + (vestalHit ? '横付けの工作艦ヴェスタルにも火災が移っている' : ''));
  }
  // 駆逐艦ショーの大爆発。爆弾命中ごとに判定する。カシン・ダウンズは
  // 別の乾ドックのため被害は浮きドックと近傍艦への破片に留める。
  function checkShawExplosion(state, ship, rng, wasDead) {
    if (!ship || ship.id !== 'shaw' || wasDead || state.events?.shaw_explosion) return null;
    if (rng() >= SHAW_EXPLOSION_P) return null;
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    ship.status = 'disabled';
    ship.fire = Math.max(ship.fire, 80);
    applyFacilityDamage(findFacility(state, 'drydock_yard'), 6);
    const bagley = findShip(state, 'bagley');
    const bagleyHit = Boolean(bagley && !shipDead(bagley));
    if (bagleyHit) {
      applyShipDamage(bagley, 6, 'fire');
      bagley.fire = clamp(bagley.fire + 20, 0, 100);
    }
    return fireDamageEvent(state, 'shaw_explosion',
      '浮きドック内の駆逐艦ショーが火災から前部弾薬庫を爆発させ、'
      + '艦首を吹き飛ばして大破した。浮きドック'
      + (bagleyHit ? 'と近傍艦にも破片の被害が出ている' : 'にも破片の被害が出ている'));
  }
  // ネオショー大火災。爆弾・魚雷の命中ごとに判定する（機銃掃射は対象外）。
  // 荷揚げ直後でほぼ空だが、空タンク内のガソリン蒸気と配管・重油に引火する。
  function checkNeoshoFire(state, ship, rng, wasDead, kind) {
    if (!state || state.phase !== 'air' || state.turn > FULL_TURNS) return null;
    if (!ship || ship.id !== 'neosho' || wasDead || state.events?.neosho_fire) return null;
    // 沈没させた命中自体は判定対象（命中前の wasDead で判定する）。
    // 離岸後は攻撃自体が目標喪失で空費になるためここへは来ない
    const p = kind === 'torpedo' ? NEOSHO_FIRE_TORPEDO_P
      : kind === 'bomb' ? NEOSHO_FIRE_BOMB_P : 0;
    if (p <= 0 || rng() >= p) return null;
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    ship.status = 'sunk';
    ship.fire = 100;
    const california = findShip(state, 'california');
    const californiaHit = Boolean(california && !shipDead(california));
    if (californiaHit) {
      // 燃える燃料の延焼だけで戦艦が沈没判定へ跨がないよう、即時・継続とも
      // 沈没閾値の手前で止める（カリフォルニアの沈没は雷撃の浸水が主因で、
      // 得点の段差で最適化が歪むのを防ぐ較正）
      applyShipDamage(california, Math.min(NEOSHO_FIRE_CALIFORNIA_IMMEDIATE,
        Math.max(0, california.sinkThreshold - 1 - california.damage)), 'fire');
      // イベント起因の火災上昇で汎用火災被害（火災70以上）の閾値を跨がせない
      if (california.fire < 70) {
        california.fire = Math.min(69, california.fire + 30);
      }
    }
    return fireDamageEvent(state, 'neosho_fire',
      '給油艦ネオショーは航空機ガソリンを荷揚げした直後でほぼ空だったが、'
      + '空タンク内のガソリン蒸気と配管に引火して大火災となり、大破・炎上した。'
      + (californiaHit
        ? '炎と煙が隣のカリフォルニアへ迫り、火災が移りつつある'
        : '炎と煙がバトルシップ・ロウを覆っている'));
  }
  // ネオショーの煙で照準が悪くなるか（カリフォルニアとネオショーへの攻撃のみ。
  // 第3波の時間跳躍後は燃え尽きた扱いで止める）
  function neoshoSmokeActive(state, ship) {
    return Boolean(state && ship && state.turn <= FULL_TURNS
      && state.events && state.events.neosho_fire
      && (ship.id === 'neosho' || ship.id === 'california'));
  }
  // ネオショーの離岸（史実08:42）。火災の危険を理由に命令を待たず係留索を切り、
  // メリーポイント方面へ移る。損傷が軽く大火災が起きていない場合だけ離岸し、
  // 目標から外れる。大火災・大破時は係留位置で燃え続ける。
  function checkNeoshoDeparture(state) {
    // 離岸は第2波進入前まで（旧セーブの取りこぼしは第13ターンまで拾い、
    // 第3波の時間跳躍後に「08:42の離岸」が起きないようにする）
    if (!state || state.phase !== 'air' || state.turn < NEOSHO_DEPARTURE_TURN
      || state.turn >= WAVE2_ENTRY_TURN) return null;
    if (state.events && (state.events.neosho_departure || state.events.neosho_fire)) return null;
    const ship = findShip(state, 'neosho');
    if (!ship || ship.status !== 'moored' || ship.damage >= NEOSHO_DEPARTURE_DAMAGE_LIMIT
      || ship.fire >= 70 || ship.flooding >= 70) {
      return null;
    }
    ship.status = 'escaped';
    ship.sortieOrdered = true;
    // メリーポイント（キャスター後方、史実では09:30係留）へ向かう。
    // 移動中・係留後は目標から外れ、地図にも係留艦影を残さない
    ship.lat = 21.366; ship.lon = -157.9425;
    ship.headingDeg = 120;
    return fireDamageEvent(state, 'neosho_departure',
      '給油艦ネオショーは火災の危険を避け、メリーランドの出港路も空けるため、'
      + '命令を待たず係留索を切って離岸し、メリーポイントへ向かった');
  }
  // オグララ重油大火災。プレイヤーが目標指定した攻撃（振り替えではない）が
  // 魚雷・爆弾で命中した場合だけ判定する。既定配分と振り替えでは判定せず
  // 乱数も消費しないため、既定経路と較正基準は動かない。
  function checkOglalaOilFire(state, ship, rng, wasDead, loadout, intentional) {
    if (!state || state.phase !== 'air' || !ship || ship.id !== 'oglala'
      || wasDead || !intentional || state.events?.oglala_oil_fire) return null;
    const p = OGLALA_OIL_FIRE_P[loadout] || 0;
    if (p <= 0 || rng() >= p) return null;
    ship.fire = Math.max(ship.fire, 85);
    ship.flooding = clamp(ship.flooding + 10, 0, 100);
    // 発火の証拠兼・再発火防止の印（セーブ検証で使う）
    ship.oglalaOilFireDamage = Math.max(ship.oglalaOilFireDamage || 0, 1);
    const helena = findShip(state, 'helena');
    const helenaHit = Boolean(helena && !shipDead(helena));
    if (helenaHit) {
      // 海面火災だけでヘレナが沈没判定へ跨がないよう閾値手前で止める
      // （得点の段差でオグララ狙いが宝くじ化しない較正。ネオショーと同方針）
      applyShipDamage(helena, Math.min(OGLALA_OIL_FIRE_HELENA_IMMEDIATE,
        Math.max(0, helena.sinkThreshold - 1 - helena.damage)), 'fire');
      // 汎用火災継続損傷（火災50以上）を別途発生させないよう、即時の
      // 火災上昇も継続側と同じ上限49までに抑える（監査2027-01-03。
      // 上限69だと事前火災20以上で上限超過の二重被害になっていた）
      if (helena.fire < 49) helena.fire = Math.min(49, helena.fire + 30);
    }
    return fireDamageEvent(state, 'oglala_oil_fire',
      '直接命中を受けたオグララは、ほぼ満載だった自艦用燃料に引火して'
      + '重油が海面へ広がり、大火災となった。'
      + (helenaHit
        ? '炎と煙が横付けのヘレナへ迫り、火災が移りつつある'
        : '炎と煙が1010埠頭を覆っている'));
  }
  // 軽巡ローリー「転覆寸前」と転覆判定。史実経緯型のため、プレイヤー指定・
  // 振り替え・甲標的の命中を問わず判定する（機銃掃射・損傷機墜落は除く。
  // 既に戦闘不能の艦への過剰命中では判定せず乱数も消費しない）。
  // 魚雷1本目で転覆寸前（乱数なし）、その状態での追加命中ごとに転覆判定。
  // 甲標的序盤に起きた分は印だけ立て、航空フェーズ開始時に記録する
  // （オクラホマ／ユタ転覆の取りこぼし防止と同方式）。
  function checkRaleighNearCapsize(state, ship, rng, wasDead, kind) {
    if (!state || !ship || ship.id !== 'raleigh' || wasDead
      || state.events?.raleigh_capsize) return null;
    const marker = Number.isFinite(ship.raleighNearCapsize)
      ? ship.raleighNearCapsize : 0;
    if (marker >= 1) {
      const p = RALEIGH_CAPSIZE_P[kind] || 0;
      if (p <= 0 || rng() >= p) return null;
      ship.raleighNearCapsize = 2;
      ship.damage = Math.max(ship.damage, ship.sinkThreshold);
      ship.hp = Math.max(0, ship.maxHp - ship.damage);
      ship.status = 'capsized';
      return fireDamageEvent(state, 'raleigh_capsize',
        '転覆寸前だった軽巡ローリーは、追加の命中で復原性を失い、'
        + '浅い係留地で横転して着底した');
    }
    // 最初の魚雷命中で生存していれば転覆寸前。とどめになった命中では
    // 発火しない（沈没・転覆そのものが結果になるため）
    if (kind !== 'torpedo' || ship.torpedoHits < 1 || shipDead(ship)) return null;
    ship.raleighNearCapsize = 1;
    // 注水による傾斜修正で浸水自体は増える（復原性は極めて不安定なまま）
    ship.flooding = clamp(Math.max(ship.flooding, RALEIGH_NEAR_CAPSIZE_FLOODING), 0, 100);
    return fireDamageEvent(state, 'raleigh_near_capsize',
      '魚雷を受けた軽巡ローリーは大きく傾斜し、転覆寸前となった。'
      + '注水と上部重量物の投棄で持ちこたえているが、復原性は極めて不安定である');
  }
  // 甲標的序盤に印が立った分の記録（航空フェーズ開始時・取りこぼし防止）。
  // 転覆寸前→転覆の順に発火し、作戦の記録の順序を保つ
  function checkRaleighDeferredEvents(state) {
    if (!state || state.phase !== 'air') return;
    const ship = findShip(state, 'raleigh');
    const marker = ship && Number.isFinite(ship.raleighNearCapsize)
      ? ship.raleighNearCapsize : 0;
    if (marker >= 1) {
      fireDamageEvent(state, 'raleigh_near_capsize',
        '魚雷を受けた軽巡ローリーは大きく傾斜し、転覆寸前となった。'
        + '注水と上部重量物の投棄で持ちこたえているが、復原性は極めて不安定である');
    }
    if (marker >= 2 && ship.status === 'capsized') {
      fireDamageEvent(state, 'raleigh_capsize',
        '転覆寸前だった軽巡ローリーは、追加の命中で復原性を失い、'
        + '浅い係留地で横転して着底した');
    }
  }
  // 弾薬艦パイロ「船倉誘爆」。プレイヤーが目標指定した爆弾の直接命中時だけ
  // 判定する（振り替え・機銃掃射・過剰命中では判定せず乱数も消費しない。
  // 魚雷は入れ子係留のため届かない）。成功時は即爆発させず、大火災として
  // 2ターン後の爆発を予定する（火災が船倉へ及ぶまでの遅延）。
  function checkPyroMagazine(state, ship, rng, wasDead, loadout, intentional) {
    if (!state || state.phase !== 'air' || !ship || ship.id !== 'pyro'
      || wasDead || !intentional || state.events?.pyro_magazine
      || (ship.pyroMagazineDamage || 0) >= 1) return null;
    if (!['level_ap', 'dive_bomb', 'level_bomb'].includes(loadout)) return null;
    if (rng() >= PYRO_MAGAZINE_P) return null;
    ship.pyroMagazineDamage = 1;
    ship.fire = Math.max(ship.fire, 85);
    // 終了ターンに食い込む場合は終了ターンへ寄せ、終了前に爆発させる
    ship.pyroExplosionTurn = Math.min(
      state.turn + PYRO_EXPLOSION_DELAY_TURNS, state.endTurn || FULL_TURNS);
    return ship.pyroExplosionTurn;
  }
  // パイロの遅延爆発。予定ターンに達したターン処理で一度だけ爆発し、
  // 沈没・火災最大とする。隣接艦への延焼は付けない（西ロックは孤立）。
  // 予定前に通常損傷で沈没していても、船倉の爆発として記録する
  // （得点は沈没判定の通常得点のみで二重計上しない）
  function resolvePyroExplosion(state) {
    if (!state || state.phase !== 'air' || state.events?.pyro_magazine) return null;
    const ship = findShip(state, 'pyro');
    if (!ship || (ship.pyroMagazineDamage || 0) < 1
      || !(ship.pyroExplosionTurn > 0)
      || state.turn < ship.pyroExplosionTurn) return null;
    ship.pyroExplosionTurn = 0;
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    ship.status = 'sunk';
    ship.fire = 100;
    return fireDamageEvent(state, 'pyro_magazine',
      '火災が弾薬艦パイロの船倉へ及び、遅れて大爆発を起こした。'
      + 'パイロは大火災のまま沈没した');
  }
  // 補給艦キャスター「爆雷ライター誘爆」。時間依存型のため、ライターが
  // 横付けされたままの攻撃開始直後（第4ターンまで）にプレイヤーが
  // 目標指定した爆弾が直接命中した場合だけ判定する。振り替え・機銃掃射・
  // 過剰命中・ライター移動後の命中では判定せず乱数も消費しない
  // （既定でも振り替え被命中があるため指定限定が必須。魚雷は届かない）。
  function checkCastorLighter(state, ship, rng, wasDead, loadout, intentional) {
    if (!state || state.phase !== 'air' || !ship || ship.id !== 'castor'
      || wasDead || !intentional || state.events?.castor_lighter_explosion
      || state.turn > CASTOR_LIGHTER_LAST_TURN) return null;
    if (!['level_ap', 'dive_bomb', 'level_bomb'].includes(loadout)) return null;
    if (rng() >= CASTOR_LIGHTER_P) return null;
    ship.castorLighterDamage = 1;
    ship.damage = Math.max(ship.damage, ship.sinkThreshold);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    ship.status = 'sunk';
    ship.fire = 100;
    return fireDamageEvent(state, 'castor_lighter_explosion',
      'ライターが横付けされたままの攻撃開始直後に直接命中を受けた'
      + '補給艦キャスターは、横付けの爆雷ライターへ引火して大爆発を起こし、'
      + '大火災のまま沈没した');
  }
  // 水上機母艦カーティス「航空ガソリン火災」。プレイヤーが目標指定した
  // 魚雷・爆弾の直接命中時だけ判定する（振り替え・機銃掃射・過剰命中・
  // 損傷機墜落では判定せず乱数も消費しない。沈没させた命中自体は対象）。
  // 発生すれば大火災（火災85以上）＋母艦機能喪失級の損傷とし、イベント
  // 自体では即沈没させない（命中自体で沈没判定域へ入っていた場合はそのまま）。
  // 近傍メデューサへはオグララ→ヘレナ型の上限付き延焼を付ける。
  function checkCurtissAvGasFire(state, ship, rng, wasDead, loadout, intentional) {
    if (!state || state.phase !== 'air' || !ship || ship.id !== 'curtiss'
      || wasDead || !intentional || state.events?.curtiss_avgas_fire) return null;
    const p = CURTISS_AVGAS_FIRE_P[loadout] || 0;
    if (p <= 0 || rng() >= p) return null;
    ship.fire = Math.max(ship.fire, 85);
    if (!shipDead(ship)) {
      ship.damage = Math.max(ship.damage, Math.min(
        CURTISS_AVGAS_FIRE_DAMAGE_FLOOR, ship.sinkThreshold - 1));
      ship.hp = Math.max(0, ship.maxHp - ship.damage);
    }
    // 発火の証拠兼・再発火防止の印（セーブ検証で使う）
    ship.curtissAvGasFireDamage = Math.max(ship.curtissAvGasFireDamage || 0, 1);
    const medusa = findShip(state, 'medusa');
    const medusaHit = Boolean(medusa && !shipDead(medusa));
    if (medusaHit) {
      // 延焼だけでメデューサが沈没判定へ跨がないよう閾値手前で止める
      applyShipDamage(medusa, Math.min(CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE,
        Math.max(0, medusa.sinkThreshold - 1 - medusa.damage)), 'fire');
      // 汎用火災継続損傷（火災50以上）を別途発生させず、イベント起因の
      // メデューサ損傷を即時＋継続の上限内へ収める（オグララと同方針）
      if (medusa.fire < 49) medusa.fire = Math.min(49, medusa.fire + 30);
    }
    return fireDamageEvent(state, 'curtiss_avgas_fire',
      '直接命中を受けた水上機母艦カーティスは航空ガソリン系統へ引火して'
      + '大火災となり、母艦機能を失った。'
      + (medusaHit
        ? '炎と煙が近傍の工作艦メデューサへ迫り、火災が移りつつある'
        : '炎と煙がパールシティ沖を覆っている'));
  }
  // 駆逐艦母艦ドビン「魚雷・弾薬保管区画火災」。プレイヤーが目標指定した
  // 爆弾の直接命中時だけ判定する（振り替え・機銃掃射・過剰命中・損傷機
  // 墜落では判定せず乱数も消費しない。魚雷は入れ子係留のため届かない。
  // 沈没させた命中自体は対象）。発生すれば大火災（火災80以上）＋母艦
  // 機能喪失級の損傷とし、轟沈・大爆発にはしない（命中自体で沈没判定域へ
  // 入っていた場合はそのまま）。入れ子駆逐艦5隻へは各艦わずかな上限付き
  // 破片・延焼被害を付け、イベントだけで沈没判定へ跨がせない。
  function checkDobbinStorageFire(state, ship, rng, wasDead, loadout, intentional) {
    if (!state || state.phase !== 'air' || !ship || ship.id !== 'dobbin'
      || wasDead || !intentional || state.events?.dobbin_storage_fire) return null;
    if (!['level_ap', 'dive_bomb', 'level_bomb'].includes(loadout)) return null;
    if (rng() >= DOBBIN_STORAGE_FIRE_P) return null;
    ship.fire = Math.max(ship.fire, 80);
    if (!shipDead(ship)) {
      ship.damage = Math.max(ship.damage, Math.min(
        DOBBIN_STORAGE_FIRE_DAMAGE_FLOOR, ship.sinkThreshold - 1));
      ship.hp = Math.max(0, ship.maxHp - ship.damage);
    }
    // 発火の証拠兼・再発火防止の印（セーブ検証で使う）
    ship.dobbinStorageFireDamage = Math.max(ship.dobbinStorageFireDamage || 0, 1);
    let nestedHit = false;
    for (const id of DOBBIN_NESTED_DESTROYER_IDS) {
      const nested = findShip(state, id);
      if (!nested || shipDead(nested)) continue;
      nestedHit = true;
      // 破片・延焼だけで駆逐艦が沈没判定へ跨がないよう閾値手前で止める
      applyShipDamage(nested, Math.min(DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE,
        Math.max(0, nested.sinkThreshold - 1 - nested.damage)), 'fire');
      // 汎用火災継続損傷（火災50以上）を別途発生させず、イベント起因の
      // 損傷を即時＋継続の上限内へ収める（オグララ・カーティスと同方針）
      if (nested.fire < 49) nested.fire = Math.min(49, nested.fire + 30);
    }
    return fireDamageEvent(state, 'dobbin_storage_fire',
      '直接命中を受けた駆逐艦母艦ドビンは、魚雷・弾薬の保管区画へ火災が'
      + '及んで大火災となり、母艦機能を失った。'
      + (nestedHit
        ? '炎と煙が横付けの駆逐艦群へ迫り、破片と火災の被害が広がりつつある'
        : '炎と煙がフォード島北東の係留地を覆っている'));
  }
  // 重油火災の発生源（二重係留・横付けペアの片方が沈没・転覆・大破した場合、
  // 重損傷（損傷55以上）で燃料が漏れた場合、または損傷35以上と火災50以上が
  // 重なった場合）。重損傷なら火災がなくても発生源になり、軽損傷だけでは
  // 海面の重油は燃え広がらない。
  function oilFireSource(state, ship) {
    // 離脱済みの艦は係留位置にいないため発生源にしない（監査2026-12-31）。
    // 病院船・マリン鉄道上のスワンは重油火災の発生源・被害先にしない（C案）
    if (!ship || ship.nonTarget || ship.onMarineRailway || !ship.pairId
      || ship.berth === 'drydock' || ship.berth === 'marine_railway'
      || ship.status === 'escaped') return false;
    return ['sunk', 'capsized', 'disabled'].includes(ship.status)
      || ship.damage >= 55 || (ship.damage >= 35 && ship.fire >= 50);
  }
  // 継続延焼が効く局面か。第3波の時間跳躍で朝の火災は燃え尽きた扱いに
  // するが、第3波で新規発火した火災（発火時刻13:00以降）は午後も燃え
  // 続けるため継続被害を止めない（監査2027-01-03）
  function continuingFireActive(state, eventId) {
    if (!state || state.phase !== 'air' || !state.events
      || !state.events[eventId]) return false;
    if (state.turn <= FULL_TURNS) return true;
    const clock = state.events[eventId].clock;
    const m = /^(\d{2}):(\d{2})$/.exec(typeof clock === 'string' ? clock : '');
    return Boolean(m) && Number(m[1]) * 60 + Number(m[2]) >= 13 * 60;
  }
  function oilFireActive(state, ship) {
    // 第3波（時間跳躍後）は朝の火災が燃え尽きた扱いで、煙の照準悪化も
    // 止める。ただし第3波で新規発火したオグララ大火災だけは午後の
    // 火災として効かせる。地図表示用に公開したため、state欠落・改竄値
    // でも落ちない形にする（監査2026-12-31、2027-01-03）。
    if (!state || !Number.isFinite(state.turn) || !ship
      || ship.nonTarget || ship.onMarineRailway) return false;
    if (state.turn > FULL_TURNS
      && !(continuingFireActive(state, 'oglala_oil_fire')
        && ['oglala', 'helena'].includes(ship.id))) return false;
    if (ship.pairId) {
      const mate = findShip(state, ship.pairId);
      if (oilFireSource(state, ship) || oilFireSource(state, mate)) return true;
    }
    // オグララ大火災の海面火災は、pairIdを付けずに両艦だけへ効かせる
    // （pairId登録だと既定経路でも汎用延焼が起き史実と食い違うため）
    if (state.events && state.events.oglala_oil_fire
      && ['oglala', 'helena'].includes(ship.id)) return true;
    // 二次延焼の対象（カリフォルニア・ネバダ等）も、隣接係留が
    // 本格的に燃えている間は煙に覆われる（監査2026-12-31）
    return (state.ships || []).some((source) => source
      && !source.nonTarget && !source.onMarineRailway
      && source.status !== 'escaped' && source.fire >= 70
      && (source.oilFireDamage || 0) >= 1.5
      && (OIL_FIRE_NEIGHBORS[source.id] || []).includes(ship.id));
  }
  // 継続被害（重油火災と乾ドック延焼）。ターン進行の最後に一度だけ適用し、
  // 艦ごとの累計上限で得点の歪みを抑える。乱数は消費しない。
  // イベント起因の火災上昇。重油・乾ドックは実際に火災化する水準まで
  // 上げるが上限を置く。ネオショーは荷揚げ直後でほぼ空のため従来どおり
  // 汎用火災被害の閾値を跨がせない（較正維持）。
  const raiseEventFire = (ship, amount = 6, cap = 69) => {
    if (ship.fire < cap) ship.fire = Math.min(cap, ship.fire + amount);
  };
  function resolveContinuingFires(state, drydockSourceIds) {
    if (!state || state.phase !== 'air') return;
    // 重油火災: ペアの相手艦へ継続被害（第3波の時間跳躍後は燃え尽きた扱い）。
    // 相手艦は実際に火災化し（火災値が汎用火災被害の域へ入る）、本格的に
    // 燃えた場合は隣接係留へ弱く燃え移る。重油は海面で燃え続けるが、
    // 消火・注水と燃え尽きで上限を置き、火災だけで艦隊が全滅する形にはしない。
    if (state.turn <= FULL_TURNS) {
      // 発火源はターン開始時点の状態で固定し、同一ターン内の連鎖を防ぐ
      const sourceIds = new Set(state.ships.filter((s) => oilFireSource(state, s))
        .map((s) => s.id));
      // 対象艦ごとに最も強い延焼だけを適用する（二重計上防止）
      const targets = new Map();
      const addTarget = (ship, source, perTurn, fireAmount, fireCap) => {
        if (!ship || ship.nonTarget || ship.onMarineRailway
          || shipDead(ship) || ship.id === source.id) return;
        const prev = targets.get(ship.id);
        if (!prev || perTurn > prev.perTurn) {
          targets.set(ship.id, { ship, source, perTurn, fireAmount, fireCap });
        }
      };
      for (const ship of state.ships) {
        if (ship.pairId && !shipDead(ship)) {
          const mate = findShip(state, ship.pairId);
          if (mate && sourceIds.has(mate.id)) {
            addTarget(ship, mate, OIL_FIRE_DAMAGE_PER_TURN, 8, 75);
          }
        }
        // 二次延焼: 相手艦が重油火災で本格的に燃えている場合だけ隣接係留へ。
        // 燃えたまま沈没・大破しても海面の重油は燃え続けるため、
        // 沈没後の艦も二次延焼の火源になる（監査2026-12-31）
        if (!ship.nonTarget && !ship.onMarineRailway
          && ship.status !== 'escaped' && ship.fire >= 70
          && (ship.oilFireDamage || 0) >= 1.5) {
          for (const neighborId of OIL_FIRE_NEIGHBORS[ship.id] || []) {
            addTarget(findShip(state, neighborId), ship,
              OIL_FIRE_SECONDARY_PER_TURN, 6, 70);
          }
        }
      }
      for (const { ship, source, perTurn, fireAmount, fireCap } of targets.values()) {
        const amount = Math.min(perTurn,
          OIL_FIRE_DAMAGE_CAP - (ship.oilFireDamage || 0));
        if (amount > 0) {
          ship.oilFireDamage = (ship.oilFireDamage || 0) + amount;
          applyShipDamage(ship, amount, 'fire');
          raiseEventFire(ship, fireAmount, fireCap);
        }
        // 累計上限まで入ったセーブでも、バナーは一度だけ出す
        fireDamageEvent(state, 'oil_fire_spread',
          `${source.name}から流出した重油が海面で燃え、${ship.name}へ火災が移りつつある。`
          + '煙で照準も悪くなっている');
      }
    }
    // ネオショー大火災の継続被害: 炎・放射熱・煙が隣接艦へ及び、
    // カリフォルニアを中心に隣接艦へ移る。第3波（時間跳躍後）は止める。
    if (state.turn <= FULL_TURNS && state.events && state.events.neosho_fire) {
      for (const target of NEOSHO_FIRE_TARGETS) {
        const ship = findShip(state, target.id);
        if (!ship || ship.nonTarget || ship.onMarineRailway
          || shipDead(ship)) continue;
        const amount = Math.min(target.perTurn,
          target.cap - (ship.neoshoFireDamage || 0),
          Math.max(0, ship.sinkThreshold - 1 - ship.damage));
        if (amount <= 0) continue;
        ship.neoshoFireDamage = (ship.neoshoFireDamage || 0) + amount;
        applyShipDamage(ship, amount, 'fire');
        raiseEventFire(ship);
      }
    }
    // オグララ大火災の継続被害: 海面火災がヘレナへ及ぶ。朝の火災は
    // 第3波の時間跳躍で燃え尽きた扱いにし、午後の新規発火だけ続ける
    if (continuingFireActive(state, 'oglala_oil_fire')) {
      const helena = findShip(state, 'helena');
      if (helena && !shipDead(helena)) {
        const amount = Math.min(OGLALA_OIL_FIRE_HELENA_PER_TURN,
          OGLALA_OIL_FIRE_HELENA_CAP - (helena.oglalaOilFireDamage || 0),
          Math.max(0, helena.sinkThreshold - 1 - helena.damage));
        if (amount > 0) {
          helena.oglalaOilFireDamage = (helena.oglalaOilFireDamage || 0) + amount;
          applyShipDamage(helena, amount, 'fire');
          // 汎用火災継続損傷（火災50以上）を別途発生させず、イベント起因の
          // ヘレナ損傷を即時＋継続の上限内へ収める
          raiseEventFire(helena, 4, 49);
        }
      }
    }
    // カーティス航空ガソリン火災の継続被害: 炎・煙がメデューサへ及ぶ。
    // 朝の火災は時間跳躍で燃え尽きた扱いにし、午後の新規発火だけ続ける
    if (continuingFireActive(state, 'curtiss_avgas_fire')) {
      const medusa = findShip(state, 'medusa');
      if (medusa && !shipDead(medusa)) {
        const amount = Math.min(CURTISS_AVGAS_FIRE_MEDUSA_PER_TURN,
          CURTISS_AVGAS_FIRE_MEDUSA_CAP - (medusa.curtissAvGasFireDamage || 0),
          Math.max(0, medusa.sinkThreshold - 1 - medusa.damage));
        if (amount > 0) {
          medusa.curtissAvGasFireDamage = (medusa.curtissAvGasFireDamage || 0) + amount;
          applyShipDamage(medusa, amount, 'fire');
          raiseEventFire(medusa, 4, 49);
        }
      }
    }
    // ドビン保管区画火災の継続被害: 炎・煙が入れ子駆逐艦5隻へ及ぶ。
    // 朝の火災は時間跳躍で燃え尽きた扱いにし、午後の新規発火だけ続ける
    if (continuingFireActive(state, 'dobbin_storage_fire')) {
      for (const id of DOBBIN_NESTED_DESTROYER_IDS) {
        const nested = findShip(state, id);
        if (!nested || shipDead(nested)) continue;
        const amount = Math.min(DOBBIN_STORAGE_FIRE_NESTED_PER_TURN,
          DOBBIN_STORAGE_FIRE_NESTED_CAP - (nested.dobbinStorageFireDamage || 0),
          Math.max(0, nested.sinkThreshold - 1 - nested.damage));
        if (amount > 0) {
          nested.dobbinStorageFireDamage = (nested.dobbinStorageFireDamage || 0) + amount;
          applyShipDamage(nested, amount, 'fire');
          raiseEventFire(nested, 4, 49);
        }
      }
    }
    // 乾ドック延焼: カシン・ダウンズの火災がペンシルベニアともう一方を脅かす。
    // 第3波（時間跳躍後）は注水が進んだ扱いで止める。火源判定は消火処理前の
    // 状態（drydockSourceIds）を使い、火災20ちょうどが消火で消えないようにする
    if (state.turn > FULL_TURNS) return;
    const drydockSources = ['cassin', 'downes'].map((id) => findShip(state, id))
      .filter((s) => s && (drydockSourceIds
        ? drydockSourceIds.includes(s.id) : (s.fire >= 20 || s.damage >= 30)));
    if (drydockSources.length) {
      const targets = [
        { ship: findShip(state, 'pennsylvania'),
          perTurn: DRYDOCK_FIRE_PENNSYLVANIA_PER_TURN, cap: DRYDOCK_FIRE_PENNSYLVANIA_CAP },
        ...['cassin', 'downes'].map((id) => ({ ship: findShip(state, id),
          perTurn: DRYDOCK_FIRE_DESTROYER_PER_TURN, cap: DRYDOCK_FIRE_DESTROYER_CAP }))
      ];
      for (const { ship, perTurn, cap } of targets) {
        if (!ship || shipDead(ship)) continue;
        // 自分が火災源の駆逐艦は、もう一方も燃えている場合だけ延焼を受ける
        if (drydockSources.includes(ship) && drydockSources.length < 2) continue;
        const amount = Math.min(perTurn, cap - (ship.drydockFireDamage || 0));
        if (amount <= 0) {
          fireDamageEvent(state, 'drydock_fire_spread',
            `乾ドック内の${drydockSources.map((s) => s.name).join('・')}から、`
            + '同ドックの艦艇へ火災が移りつつある');
          continue;
        }
        ship.drydockFireDamage = (ship.drydockFireDamage || 0) + amount;
        applyShipDamage(ship, amount, 'fire');
        raiseEventFire(ship, 10, 80);
        fireDamageEvent(state, 'drydock_fire_spread',
          `乾ドック内の${drydockSources.map((s) => s.name).join('・')}から、`
          + '同ドックの艦艇へ火災が移りつつある');
      }
    }
  }

  // 目標・攻撃時刻の指定。進入前（reserve）だけ変更できる。
  // 兵装は史実配分で固定のため転換は受け付けない（2026-12-31）。
  function issueOrder(state, unitId, order) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const unit = findUnit(state, unitId);
    if (!unit) return { ok: false, reason: '部隊が見つかりません' };
    // 飛行場掃射の途中（1〜2回実施後）だけは、進入後でも中止と目標変更を
    // 受け付ける。掃射回数はリセットしない（2026-12-31）
    const midStrafe = unit.status === 'attacking' && unit.role === 'fighter'
      && !unit.ordnanceUsed && strafePassesOf(unit) >= 1
      && strafePassesOf(unit) < STRAFE_MAX_PASSES;
    if (unit.status !== 'reserve' && !midStrafe) {
      return { ok: false, reason: '進入後は目標・攻撃時刻を変更できません（飛行場掃射中の中隊だけ中止・目標変更ができます）' };
    }
    const orderDeadline = ORDER_DEADLINE_TURNS[unit.wave] || FULL_TURNS;
    if (!midStrafe && state.turn > orderDeadline) {
      return { ok: false, reason: '攻撃計画の変更期限を過ぎています' };
    }
    const o = order || {};
    const loadout = fixedLoadoutFor(unit.wave, unit.role);
    if (o.loadout != null && o.loadout !== loadout) {
      return { ok: false, reason: `兵装は史実配分（${LOADOUTS[loadout].name}）で固定されており、転換できません` };
    }
    if (o.abort === true) {
      if (!midStrafe) return { ok: false, reason: '掃射を中止できるのは飛行場掃射中の中隊だけです' };
      unit.status = 'returning';
      unit.ordnanceUsed = true;
      const entry = { type: 'strafe_aborted', turn: state.turn, clock: state.clock,
        unitId: unit.id, targetId: unit.targetId, strafePasses: strafePassesOf(unit),
        message: `第${unit.wave}波 ${unit.carrier} ${unit.roleName}は機銃掃射${strafePassesOf(unit)}回で中止し、帰還に入った` };
      if (!Array.isArray(state.log)) state.log = [];
      state.log.push(entry);
      return { ok: true, unitId: unit.id, targetId: unit.targetId, loadout: unit.loadout,
        attackTurn: unit.attackTurn, aborted: true,
        congestion: plannedCongestion(state, unit, unit.targetId, unit.attackTurn) };
    }
    const targetId = o.targetId || unit.targetId;
    const found = targetOf(state, targetId);
    if (!found) return { ok: false, reason: '目標が見つかりません' };
    if (found.kind === 'mooring' && found.target.nonTarget) {
      return { ok: false, reason: '病院船のため攻撃対象外です' };
    }
    // 現在目標のまま攻撃時刻だけを変える場合は、目標が戦闘不能・使用不能でも
    // 許可する（攻撃時点の振り替えで近くの艦を狙う前提。目標を変える場合は
    // 従来どおり拒否し、掃射中も従来どおり。2026-12-31全体再監査）
    const sameTargetTimeOnly = !midStrafe && targetId === unit.targetId;
    if (!sameTargetTimeOnly && found.kind === 'mooring' && ['sunk', 'capsized', 'disabled', 'escaped'].includes(found.target.status)) {
      return { ok: false, reason: 'その艦艇は既に戦闘不能・離脱済みです' };
    }
    if (!sameTargetTimeOnly && found.kind === 'facility' && found.target.status === 'disabled') {
      return { ok: false, reason: 'その施設は既に使用不能です' };
    }
    if (!LOADOUTS[loadout].targetKinds.includes(found.kind)) {
      return { ok: false, reason: `${LOADOUTS[loadout].name}ではその目標を攻撃できません。兵装は史実配分で固定のため、別の目標を選んでください` };
    }
    if (loadout === 'torpedo' && !found.target.torpedoReachable) {
      return { ok: false, reason: 'その艦は入れ子・岸壁・乾ドックのため魚雷が届きません。雷撃隊の兵装は魚雷で固定のため、魚雷の届く艦を選んでください' };
    }
    const [windowStart, windowEnd] = attackWindow(unit.wave);
    unit.loadout = loadout;
    delete unit.loadoutReadyTurn;
    unit.targetId = targetId;
    if (midStrafe) {
      // 掃射は連続ターンで実施する。次の解決ターンへ固定し、
      // 目標変更で掃射時刻を遅らせられない（監査2026-12-31）
      unit.attackTurn = clamp(state.turn, windowStart, windowEnd);
    } else if (Number.isFinite(o.attackTurn)) {
      unit.attackTurn = clamp(Math.floor(o.attackTurn), windowStart, windowEnd);
    }
    const congestion = plannedCongestion(state, unit, unit.targetId, unit.attackTurn);
    return { ok: true, unitId: unit.id, targetId: unit.targetId, loadout: unit.loadout,
      attackTurn: unit.attackTurn, congestion, midStrafe };
  }

  // 第3波の発進決定（史実では南雲長官が実施しなかった選択肢）。
  // 第2波攻撃中（09:10〜09:45）に決め、実施時は帰還機の再武装を経て
  // 13:00に到達し、13:05から燃料タンク群・乾ドック・海軍工廠等を攻撃する。
  // 対空は戦闘配置完了で、
  // 米戦闘機の介入も強まるため、戦果と損失のトレードオフになる。
  function decideThirdWave(state, launch) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    if (state.phase !== 'air') return { ok: false, reason: '航空攻撃フェーズで決定してください' };
    if (state.thirdWaveDecided) return { ok: false, reason: '第3波の可否は決定済みです' };
    if (state.turn < WAVE3_DECISION_START_TURN || state.turn > WAVE3_DECISION_END_TURN) {
      return { ok: false, reason: `第3波の決定は${clockForTurn(WAVE3_DECISION_START_TURN)}〜${clockForTurn(WAVE3_DECISION_END_TURN + 1)}の間に行ってください` };
    }
    state.thirdWaveDecided = true;
    if (!launch) {
      state.log.push({ type: 'third_wave_declined', clock: state.clock,
        message: '第3波は実施しない。機動部隊は離脱を優先する（史実どおり）' });
      return { ok: true, launched: false };
    }
    // 帰還・損傷見込みから再発進できる機数を出す（直掩・整備分を除く上限81機）
    const attrition = (state.stats.japaneseLost + state.stats.japaneseDamaged) / 350;
    const total = clamp(Math.round(WAVE3_MAX_AIRCRAFT * (1 - attrition)), 36, WAVE3_MAX_AIRCRAFT);
    const plan = [
      { role: 'dive', share: 36, targets: ['oil_storage', 'drydock_yard', 'helena', 'california'] },
      { role: 'level', share: 27, targets: ['oil_storage', 'drydock_yard', 'hickam'] },
      { role: 'fighter', share: 18, targets: ['wheeler', 'ford_island_nas'] }
    ];
    const map = mapData();
    const entry = map.ENTRY_POINTS.find((e) => e.id === 'jp_northeast_approach');
    // 改竄・二重決定で残った第3波中隊があるとIDが重複するため、生成前に除く
    state.units = state.units.filter((u) => !/^jp_w3_\d+$/.test(u.id));
    let created = 0; let index = 0;
    for (const group of plan) {
      const aircraft = Math.max(9, Math.round(total * group.share / WAVE3_MAX_AIRCRAFT));
      const sizes = splitSquadrons(aircraft);
      sizes.forEach((size, i) => {
        index++;
        state.units.push({
          id: `jp_w3_${index}`, side: 'JP', wave: 3, carrier: '機動部隊', role: group.role,
          roleName: ROLE_INFO[group.role].name,
          aircraftKey: group.role === 'fighter' ? 'zero_21' : group.role === 'dive' ? 'val_11' : 'kate_12',
          aircraft: size, initialAircraft: size, flights: flightsOf(size),
          damaged: 0, lost: 0,
          loadout: fixedLoadoutFor(3, group.role),
          status: 'reserve', entryTurn: WAVE3_ENTRY_TURN, entryId: entry.id,
          lat: entry.lat, lon: entry.lon,
          targetId: group.targets[i % group.targets.length],
          attackTurn: WAVE3_ENTRY_TURN + 1 + (index % 4),
          ordnanceUsed: false, loiterTurns: 0, strafePasses: 0
        });
        created += size;
      });
    }
    state.thirdWaveLaunched = true;
    state.endTurn = WAVE3_END_TURN;
    state.log.push({ type: 'third_wave_launched', clock: state.clock,
      message: `第3波${created}機の発進を決定。帰還機を再武装し、13:00に到達して13:05から燃料タンク群・工廠等を攻撃する` });
    return { ok: true, launched: true, aircraft: created };
  }

  // ネバダ型の出港試行。即応度が部分戦闘配置以上で、損傷が軽い場合だけ可能。
  function orderSortie(state, shipId) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const ship = findShip(state, shipId);
    if (!ship) return { ok: false, reason: '艦艇が見つかりません' };
    if (!ship.canAttemptSortie) return { ok: false, reason: '二重係留・乾ドック艦は単独出港できません' };
    if (ship.status !== 'moored') return { ok: false, reason: '出港できる状態ではありません' };
    if (readiness(state).aaFactor < 0.75) return { ok: false, reason: '機関始動・出港準備が整っていません' };
    if (ship.damage >= 35) return { ok: false, reason: '損傷が大きく出港できません' };
    ship.sortieOrdered = true;
    ship.status = 'sortieing';
    return { ok: true, shipId: ship.id };
  }

  const findMidget = (state, midgetId) => (state.midgets || []).find((m) => m.id === midgetId) || null;
  // 甲標的の目標は史実どおり戦艦列・フォード島西岸・1010ドックの8隻に限る。
  // 追加した小型艦・補助艦は航空攻撃の目標で、甲標的の航路は用意しない。
  const MIDGET_TARGET_IDS = Object.freeze(['california', 'oklahoma', 'west_virginia',
    'vestal', 'nevada', 'utah', 'helena', 'raleigh']);

  // 甲標的への命令。目標は魚雷到達可能な係留艦だけ、姿勢は速度・探知・電池の
  // トレードオフ。発射は射点到達時に自動で行う（2本一斉）。
  function issueMidgetOrder(state, midgetId, order) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const midget = findMidget(state, midgetId);
    if (!midget) return { ok: false, reason: '甲標的が見つかりません' };
    if (['sunk', 'stranded', 'escaped'].includes(midget.status)) {
      return { ok: false, reason: '行動不能・離脱済みの甲標的です' };
    }
    const o = order || {};
    const stance = o.stance || midget.stance;
    if (!MIDGET_STANCES[stance]) return { ok: false, reason: '不明な航行姿勢です' };
    const targetId = o.targetId || midget.targetId;
    const ship = findShip(state, targetId);
    if (!ship) return { ok: false, reason: '目標艦が見つかりません' };
    if (ship.nonTarget || !ship.torpedoReachable
      || !MIDGET_TARGET_IDS.includes(ship.id)) {
      return { ok: false, reason: '甲標的の目標は戦艦列・フォード島西岸・1010ドック桟橋（桟橋番号1010の係留場所）の艦に限ります' };
    }
    if (o.targetId && ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) {
      return { ok: false, reason: 'その艦艇は既に戦闘不能・離脱済みです' };
    }
    if (midget.torpedoes <= 0 && o.targetId) {
      return { ok: false, reason: '魚雷を使い切っています' };
    }
    midget.stance = stance;
    midget.targetId = targetId;
    return { ok: true, midgetId: midget.id, targetId, stance };
  }

  function applyShipDamage(ship, amount, kind) {
    if (!ship || ship.nonTarget) return;
    if (['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) return;
    // 乾ドック艦は同ドックの駆逐艦等へ被害が分散し、爆撃効果が薄まる。
    // 被弾機の墜落（crash）も爆弾と同様に分散する扱いにする
    const effective = ship.berth === 'drydock' && (kind === 'bomb' || kind === 'crash')
      ? amount * 0.55 : amount;
    ship.damage = clamp(ship.damage + effective, 0, 140);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    if (kind === 'torpedo') { ship.torpedoHits++; ship.flooding = clamp(ship.flooding + 22, 0, 100); }
    if (kind === 'bomb') { ship.bombHits++; ship.fire = clamp(ship.fire + 14, 0, 100); }
    if (ship.damage >= (ship.sinkThreshold || 100)) {
      ship.status = ship.berth === 'drydock' ? 'disabled'
        : ship.flooding >= 55 ? 'capsized' : 'sunk';
    }
    else if (ship.status === 'sortieing' && ship.damage >= 30) ship.status = 'grounded';
  }

  function applyFacilityDamage(facility, amount) {
    if (!facility || facility.status === 'disabled') return;
    facility.damage = clamp(facility.damage + amount, 0, 140);
    facility.hp = Math.max(0, facility.maxHp - facility.damage);
    facility.status = facility.damage >= facility.maxHp ? 'disabled'
      : facility.damage > 0 ? 'damaged' : 'intact';
  }

  // 損傷機突入演出A案。攻撃解決で撃墜判定を受けた機だけが対象で、
  // 撃墜機ごとに判定し、1中隊の攻撃で最大1件・1ランで最大2件。
  // 機体は既に撃墜判定で失われているため、追加の機数損失・減点は付けない。
  // 沈没・転覆・使用不能・離脱済みの艦、使用不能の施設、マップ外飛行場
  // （演出が出せない）へは起きない。文面は観測事実の形にし、
  // 「特攻」等の語や美化・命令の表現は使わない。
  // 判定値の正本はシード・中隊・ターン・撃墜機の序数から導く決定的
  // ハッシュとし、ゲーム乱数列を消費しない（既存の攻撃解決の乱数列と
  // 既定配分の較正をずらさず、セーブ往復でも同じ判定になる）。
  // 直接呼び出しで rng を渡した場合はテスト用にそちらを使う。
  function crashRoll(state, unit, index, targetId) {
    let h = ((Number.isFinite(state.seed) ? state.seed : 19411207) >>> 0)
      ^ 0x9e3779b9;
    const mix = (value) => {
      h ^= (value >>> 0) + 0x9e3779b9 + ((h << 6) >>> 0) + (h >>> 2);
      h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    };
    mix(state.turn * 7919);
    mix(index * 104729 + 17);
    for (const ch of String(unit.id || '')) mix(ch.charCodeAt(0) * 131);
    // 目標も入力に含める（再ロードして目標を変え、同じ判定を価値の
    // 高い目標へ振り向けられない形にする。監査2026-12-31）
    for (const ch of String(targetId || '')) mix(ch.charCodeAt(0) * 137 + 29);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  function resolveCrashAttack(state, unit, found, japaneseLost, rng) {
    if (!state || state.phase !== 'air' || state.finished || !unit || !found
      || !(japaneseLost > 0)) return null;
    if (!state.stats || typeof state.stats !== 'object') state.stats = {};
    const count = clamp(Math.floor(state.stats.crashAttacks) || 0,
      0, CRASH_ATTACK.maxPerRun);
    state.stats.crashAttacks = count;
    if (count >= CRASH_ATTACK.maxPerRun) return null;
    // 同一中隊・同一ターンの二重発生と、掃射を繰り返す戦闘機以外での
    // 同一中隊2件目を防ぐ（直接呼び出しでも被害が二重に入らない形）
    const prior = (Array.isArray(state.log) ? state.log : [])
      .filter((e) => e && e.type === 'crash_attack' && e.unitId === unit.id);
    if (prior.some((e) => e.turn === state.turn)
      || (unit.role !== 'fighter' && prior.length > 0)) return null;
    const target = found.target;
    if (found.kind === 'mooring' && (target.nonTarget || shipDead(target))) return null;
    if (found.kind === 'facility' && target.status === 'disabled') return null;
    // マップ外飛行場は軌跡・火球の演出が出せないため対象外
    // （被害だけ入れて絵が無い形にしない）
    if (found.kind === 'airfield' && target.offMap) return null;
    if (!['mooring', 'airfield', 'facility'].includes(found.kind)) return null;
    const profile = CRASH_ATTACK.aircraft[unit.aircraftKey]
      || CRASH_ATTACK.aircraft.zero_21;
    const p = CRASH_ATTACK.baseP * (CRASH_ATTACK.roleFactor[unit.role] ?? 1);
    let roll = null;
    let rollIndex = -1;
    for (let i = 0; i < japaneseLost; i++) {
      const value = typeof rng === 'function' ? rng() : crashRoll(state, unit, i, target.id);
      if (Number.isFinite(value) && value < p) { roll = value; rollIndex = i; break; }
    }
    if (roll == null) return null;
    // 判定値の相対位置で被害の幅（駐機破壊1〜2機等）を決定的に選ぶ
    const fraction = p > 0 ? clamp(roll / p, 0, 0.999999) : 0;
    let message = '';
    if (found.kind === 'mooring') {
      // 甲板火災と局所損傷が中心で、浸水は付けない。大型艦を一撃で
      // 沈める水準にはしない（戦艦で損傷2.5〜4.5、駆逐艦で7〜13）
      applyShipDamage(target, profile.shipDamage / target.armor, 'crash');
      target.fire = clamp(target.fire + profile.shipFire, 0, 100);
      // 墜落がとどめになって状態が変わった場合だけ結果を添える
      // （数値は出さない。監査2026-12-31）
      const shipResult = { sunk: '、艦は沈没した', capsized: '、艦は転覆した',
        disabled: '、艦は使用不能になった' }[target.status] || '';
      message = `被弾した${profile.name}1機が${target.name}へ墜落し、甲板で炎上した${shipResult}`;
    } else if (found.kind === 'airfield') {
      const dense = target.denseParking === true;
      const destroyedRange = profile.parkedDestroyed;
      let destroyed = destroyedRange[0]
        + (fraction < 0.5 ? destroyedRange[1] - destroyedRange[0] : 0);
      let damaged = profile.parkedDamaged;
      if (!dense) {
        // 密集していない飛行場（ハレイワ・ベローズ派遣隊等）では半分
        destroyed = Math.max(1, Math.floor(destroyed / 2));
        damaged = Math.max(1, Math.floor(damaged / 2));
      }
      destroyed = Math.min(target.parked, destroyed);
      target.parked -= destroyed;
      target.destroyed += destroyed;
      damaged = Math.min(target.parked, damaged);
      target.parked -= damaged;
      target.damagedAircraft += damaged;
      target.runwayDamage = clamp(target.runwayDamage
        + CRASH_ATTACK.runwayDamage, 0, 100);
      message = destroyed > 0 || damaged > 0
        ? `被弾した${profile.name}1機が${target.name}の駐機列へ墜落し、周囲が炎上した`
        : `被弾した${profile.name}1機が${target.name}へ墜落し、滑走路付近で炎上した`;
    } else {
      const index = unit.aircraftKey === 'val_11' ? 1
        : unit.aircraftKey === 'kate_12' ? 2 : 0;
      const table = CRASH_ATTACK.facilityDamage[target.id]
        || CRASH_ATTACK.facilityDamage.drydock_yard;
      applyFacilityDamage(target, table[index]);
      let ignited = false;
      if (target.id === 'oil_storage' && target.status !== 'disabled') {
        // 防油堤で区切られたタンク1基の炎上まで。群全体の連鎖にはしない
        ignited = (typeof rng === 'function' ? rng()
          : crashRoll(state, unit, 1000 + rollIndex, target.id)) < CRASH_ATTACK.oilIgnitionP;
        if (ignited) applyFacilityDamage(target, CRASH_ATTACK.oilIgnitionDamage);
      }
      const facilityResult = target.status === 'disabled'
        ? '、施設は使用不能になった' : '';
      message = ignited
        ? `被弾した${profile.name}1機が${target.name}へ墜落し、タンク1基が炎上した${facilityResult}`
        : `被弾した${profile.name}1機が${target.name}へ墜落し、局所的に炎上した${facilityResult}`;
    }
    state.stats.crashAttacks = count + 1;
    const entry = { type: 'crash_attack', turn: state.turn, clock: state.clock,
      title: '被弾機の墜落', unitId: unit.id, targetId: target.id,
      targetKind: found.kind, aircraftKey: unit.aircraftKey, message };
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push(entry);
    return entry;
  }

  // 1中隊の攻撃解決。rng は [0,1) を返す関数（テストでは決定的に差し替える）。
  function resolveAttack(state, unit, rng) {
    if (!state || state.finished || state.phase !== 'air' || !unit
      || state.turn < unit.attackTurn) return null;
    let found = targetOf(state, unit.targetId);
    if (!found || unit.ordnanceUsed || unit.aircraft <= 0) return null;
    if (!['approaching', 'attacking'].includes(unit.status)) return null;
    // 項目9＋振り替え（2026-12-31）: 攻撃時点で目標が戦闘不能なら、
    // 最寄りの狙える艦艇へ振り替える。候補が無ければ従来どおり
    // 攻撃せず帰還し、理由を戦況報告へ残す（弾薬は空費）
    const deadShip = found.kind === 'mooring'
      && (found.target.nonTarget
        || ['sunk', 'capsized', 'disabled', 'escaped'].includes(found.target.status));
    const deadFacility = found.kind === 'facility' && found.target.status === 'disabled';
    let retargetedFrom = null;
    if (deadShip || deadFacility) {
      const statusLabel = deadFacility ? '使用不能'
        : found.target.nonTarget ? '攻撃対象外'
          : { sunk: '沈没', capsized: '転覆', disabled: '使用不能', escaped: '離脱済み' }[found.target.status];
      const candidates = retargetCandidates(state, unit, found.target);
      if (!candidates.length) {
        unit.ordnanceUsed = true;
        unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
        const entry = { type: 'target_already_disabled', turn: state.turn, clock: state.clock,
          unitId: unit.id, targetId: unit.targetId,
          message: `第${unit.wave}波 ${unit.carrier} ${unit.roleName}は、目標の${found.target.name}が既に${statusLabel}のため攻撃せず帰還した（弾薬は空費）` };
        if (!Array.isArray(state.log)) state.log = [];
        state.log.push(entry);
        return entry;
      }
      // ゲーム乱数列を1回だけ消費して候補から選ぶ（表示・セーブでは消費しない）
      const picked = candidates[Math.min(candidates.length - 1,
        Math.floor(rng() * candidates.length))];
      retargetedFrom = { id: found.target.id, name: found.target.name,
        status: found.target.status, statusLabel };
      unit.targetId = picked.id;
      found = { kind: 'mooring', target: picked };
    }
    // 戦闘機隊の飛行場掃射は最大3回。2回目以降に駐機が尽きていれば
    // 空費の反復をせず打ち切って帰還する
    const isStrafePass = unit.role === 'fighter' && unit.loadout === 'strafe'
      && found.kind === 'airfield';
    const strafePass = isStrafePass ? strafePassesOf(unit) + 1 : 0;
    if (isStrafePass && strafePass > STRAFE_MAX_PASSES) return null;
    if (isStrafePass && strafePass > 1 && found.target.parked <= 0) {
      unit.ordnanceUsed = true;
      unit.status = 'returning';
      const entry = { type: 'strafe_ended', turn: state.turn, clock: state.clock,
        unitId: unit.id, targetId: unit.targetId, strafePasses: strafePassesOf(unit),
        message: `第${unit.wave}波 ${unit.carrier} ${unit.roleName}は、${found.target.name}の駐機が尽きたため機銃掃射${strafePassesOf(unit)}回で打ち切って帰還した` };
      if (!Array.isArray(state.log)) state.log = [];
      state.log.push(entry);
      return entry;
    }
    // 同時攻撃の混雑（同ターン・同目標への集中で効果逓減・損失微増）。
    // 振り替え時は振り替え先の艦で数え、元の目標では数えない（二重計上防止）
    if (!state.attackCounts || state.attackCounts.turn !== state.turn) {
      state.attackCounts = { turn: state.turn, total: 0, byTarget: {} };
    }
    const sameTargetBefore = state.attackCounts.byTarget[unit.targetId] || 0;
    const totalBefore = state.attackCounts.total;
    const congestion = congestionEffect(sameTargetBefore, totalBefore);
    state.attackCounts.byTarget[unit.targetId] = sameTargetBefore + 1;
    state.attackCounts.total = totalBefore + 1;
    const ready = readiness(state);
    const result = {
      turn: state.turn, clock: state.clock, unitId: unit.id, targetId: unit.targetId,
      loadout: unit.loadout, aircraft: unit.aircraft, hits: 0, destroyed: 0,
      japaneseLost: 0, japaneseDamaged: 0, congestion: Math.round(congestion * 100) / 100
    };
    if (retargetedFrom) {
      result.retargetedFromId = retargetedFrom.id;
      result.retargetedFromName = retargetedFrom.name;
      result.retargetedFromStatus = retargetedFrom.statusLabel;
    }
    if (isStrafePass) {
      result.strafePass = strafePass;
      result.strafeMaxPasses = STRAFE_MAX_PASSES;
    }
    if (state.alertTurn == null || state.alertTurn > state.turn) state.alertTurn = state.turn;
    const shipAaFactor = found.kind === 'mooring'
      ? (found.target.status === 'grounded' ? 0.5 : found.target.status === 'disabled' ? 0.4 : 1) : 1;
    // 湾全体の対空砲火の下限を持ち、ユタ単独攻撃でも無傷にはならない。
    // 損傷艦の対空も低下する。
    const targetAa = Math.max(0.25, found.kind === 'mooring' || found.kind === 'facility'
      ? found.target.aa * shipAaFactor * (1 - Math.min(60, found.target.damage) / 200)
      : (found.target.id === 'ford_island_nas' || found.target.id === 'ewa' ? 0.6
        : found.target.offMap ? 0.35 : 0.45));
    // 対空損失: 即応度と目標対空で決まる。第2波で損失が増える史実の骨格。
    const roleExposure = unit.role === 'dive' ? 1.45 : unit.role === 'torpedo' ? 1.25
      : unit.role === 'fighter' ? 1.1 : 0.9;
    const scrambled = state.airfields.reduce((sum, a) => sum + a.scrambled, 0);
    const interceptorFactor = 1 + Math.min(0.16, scrambled * 0.01);
    const congestionLoss = 1 + Math.min(0.35,
      0.025 * Math.max(0, totalBefore - 6) + 0.02 * sameTargetBefore);
    // 知事の緊急事態宣言（第3波到着前）による警戒一段上げ。
    // 第3波への対空損失のみ相対+5%（第1・第2波には効かない）
    const governorFactor = unit.wave === 3 && state.thirdWaveLaunched
      && state.turn >= WAVE3_ENTRY_TURN && state.events
      && state.events.governor_declaration ? GOVERNOR_AA_FACTOR : 1;
    // 08:00前対空不可: 警戒態勢でない間は対空射撃による撃墜・損傷なし
    const silenced = aaSilenced(state);
    result.aaSilenced = silenced;
    // 掃射の反復は低空で同じ飛行場へ入り直すため、回ごとに損失が増える
    const strafeLossFactor = isStrafePass ? STRAFE_PASS_LOSS[strafePass - 1] : 1;
    const lossP = silenced ? 0 : clamp((0.018 + ready.aaFactor * 0.12) * targetAa * roleExposure
      * interceptorFactor * congestionLoss * governorFactor * strafeLossFactor, 0, 0.35);
    const damageP = silenced ? 0 : clamp(lossP * 2.4, 0, 0.45);
    for (let i = 0; i < unit.aircraft; i++) {
      const roll = rng();
      if (roll < lossP) result.japaneseLost++;
      else if (roll < lossP + damageP) result.japaneseDamaged++;
    }
    const attackers = Math.max(0, unit.aircraft - result.japaneseLost);
    // KGMB等の通常放送による方位確認（第1波のみ、相対+2%）
    const navFactor = unit.wave === 1 && state.events && state.events.kgmb
      ? KGMB_ACCURACY_FACTOR : 1;
    if (found.kind === 'mooring') {
      const ship = found.target;
      // 重油火災の煙で照準が悪くなる（火災ペアへの攻撃のみ相対-8%）。
      // ネオショー大火災の煙はカリフォルニアとネオショーへの攻撃に-10%
      const smokeFactor = (oilFireActive(state, ship) ? OIL_FIRE_ACCURACY_FACTOR : 1)
        * (neoshoSmokeActive(state, ship) ? NEOSHO_FIRE_ACCURACY_FACTOR : 1);
      for (let i = 0; i < attackers; i++) {
        const roll = rng();
        if (unit.loadout === 'torpedo') {
          state.stats.torpedoLaunched++;
          // 停泊目標への奇襲雷撃は約50%命中（史実40本中約19本）。
          if (ship.torpedoReachable && roll < 0.48 * congestion * navFactor * smokeFactor) {
            result.hits++; state.stats.torpedoHits++;
            const wasDead = shipDead(ship);
            applyShipDamage(ship, 24 / ship.armor, 'torpedo');
            checkCapsize(state, ship);
            checkNeoshoFire(state, ship, rng, wasDead, 'torpedo');
            checkOglalaOilFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCurtissAvGasFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkRaleighNearCapsize(state, ship, rng, wasDead, 'torpedo');
          }
        } else if (unit.loadout === 'level_ap') {
          // 800kg徹甲弾は低命中・命中時特大（アリゾナ誘爆型の非対称性）。
          if (roll < 0.08 * congestion * navFactor * smokeFactor) {
            result.hits++; state.stats.bombHits++;
            // アリゾナの特大命中は弾薬庫誘爆イベントへ置き換える（二重計上防止）
            const critical = ship.id !== 'arizona' && roll < 0.012 * congestion * navFactor * smokeFactor;
            const wasDead = shipDead(ship);
            applyShipDamage(ship, (critical ? 85 : 34) / ship.armor, 'bomb');
            checkArizonaMagazine(state, ship, rng, wasDead);
            checkShawExplosion(state, ship, rng, wasDead);
            checkNeoshoFire(state, ship, rng, wasDead, 'bomb');
            checkOglalaOilFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkRaleighNearCapsize(state, ship, rng, wasDead, 'bomb');
            checkPyroMagazine(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCastorLighter(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCurtissAvGasFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkDobbinStorageFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
          }
        } else if (unit.loadout === 'dive_bomb') {
          if (roll < 0.24 * congestion * navFactor * smokeFactor) {
            result.hits++; state.stats.bombHits++;
            const wasDead = shipDead(ship);
            applyShipDamage(ship, 7 / ship.armor, 'bomb');
            checkShawExplosion(state, ship, rng, wasDead);
            checkNeoshoFire(state, ship, rng, wasDead, 'bomb');
            checkOglalaOilFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkRaleighNearCapsize(state, ship, rng, wasDead, 'bomb');
            checkPyroMagazine(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCastorLighter(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCurtissAvGasFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkDobbinStorageFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
          }
        } else if (unit.loadout === 'level_bomb') {
          if (roll < 0.14 * congestion * navFactor * smokeFactor) {
            result.hits++; state.stats.bombHits++;
            const wasDead = shipDead(ship);
            applyShipDamage(ship, 6 / ship.armor, 'bomb');
            checkShawExplosion(state, ship, rng, wasDead);
            checkNeoshoFire(state, ship, rng, wasDead, 'bomb');
            checkOglalaOilFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkRaleighNearCapsize(state, ship, rng, wasDead, 'bomb');
            checkPyroMagazine(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCastorLighter(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkCurtissAvGasFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
            checkDobbinStorageFire(state, ship, rng, wasDead, unit.loadout, !retargetedFrom);
          }
        } else if (unit.loadout === 'strafe') {
          if (roll < 0.3 * congestion * navFactor * smokeFactor) { result.hits++; applyShipDamage(ship, 0.1 / ship.armor, 'strafe'); }
        }
      }
    } else if (found.kind === 'facility') {
      const facility = found.target;
      for (let i = 0; i < attackers; i++) {
        const roll = rng();
        const hitP = (unit.loadout === 'dive_bomb' ? 0.3 : unit.loadout === 'level_bomb' ? 0.2 : 0.35)
          * congestion * navFactor;
        if (roll < hitP) {
          result.hits++; state.stats.bombHits++;
          applyFacilityDamage(facility, unit.loadout === 'strafe' ? 1.5
            : unit.loadout === 'dive_bomb' ? 7 : 5.5);
        }
      }
    } else {
      const field = found.target;
      const dense = field.denseParking ? 1.7 : 1;
      // 掃射は回ごとに効果が逓減する（煙・残骸・分散で狙える駐機が減る）
      const perAircraft = (unit.loadout === 'strafe' ? 0.62
        : unit.loadout === 'dive_bomb' ? 0.85 : 0.75)
        * (isStrafePass ? STRAFE_PASS_EFFECT[strafePass - 1] : 1);
      for (let i = 0; i < attackers; i++) {
        // 駐機が減るほど1機あたりの戦果は逓減する（飽和攻撃の空費）
        const saturation = field.initialParked > 0
          ? 0.35 + 0.65 * (field.parked / field.initialParked) : 0.35;
        const expected = perAircraft * dense * saturation * congestion * navFactor * (0.55 + rng() * 0.9);
        const destroyed = Math.min(field.parked, Math.round(expected));
        field.parked -= destroyed;
        field.destroyed += destroyed;
        result.destroyed += destroyed;
        const damaged = Math.min(field.parked, Math.round(expected * 1.1 * rng()));
        field.parked -= damaged;
        field.damagedAircraft += damaged;
      }
      if (unit.loadout !== 'strafe') {
        field.runwayDamage = clamp(field.runwayDamage + attackers * 1.6, 0, 100);
      }
    }
    unit.aircraft -= result.japaneseLost;
    unit.lost += result.japaneseLost;
    unit.damaged += result.japaneseDamaged;
    // 小隊表示へ損害を配分する（先頭小隊から減らす決定的配分）。
    let rest = unit.aircraft;
    unit.flights = unit.flights.map((f) => { const v = Math.min(f, rest); rest -= v; return v; }).filter((f) => f > 0);
    if (isStrafePass) {
      unit.strafePasses = strafePass;
      const [, windowEnd] = attackWindow(unit.wave);
      const continues = strafePass < STRAFE_MAX_PASSES && unit.aircraft > 0
        && found.target.parked > 0 && state.turn + 1 <= windowEnd
        && state.turn + 1 <= (state.endTurn || FULL_TURNS);
      if (continues) {
        // 次ターンも同じ飛行場を掃射する。弾薬は使い切っていない扱い
        unit.status = 'attacking';
        unit.attackTurn = state.turn + 1;
        unit.ordnanceUsed = false;
        result.strafeContinues = true;
      } else {
        unit.ordnanceUsed = true;
        // 掃射終了後は attacking に残さず帰還へ落とす（残すと次ターンに
        // 空解決してから帰還し、セーブ往復とも状態が食い違う。監査2026-12-31）
        unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
        result.strafeEnded = found.target.parked <= 0 && strafePass < STRAFE_MAX_PASSES
          ? 'no_targets' : 'completed';
      }
    } else {
      unit.ordnanceUsed = true;
      unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
    }
    state.stats.japaneseLost += result.japaneseLost;
    state.stats.japaneseDamaged += result.japaneseDamaged;
    state.log.push(result);
    // 損傷機突入演出A案: 撃墜判定を受けた機だけが対象。攻撃結果の
    // 報告の後に墜落の報告を残す。判定は決定的ハッシュで、ゲーム
    // 乱数列は消費しない（既存の攻撃解決の較正をずらさない）
    const crash = resolveCrashAttack(state, unit, found, result.japaneseLost);
    if (crash) result.crashAttack = true;
    return result;
  }

  function moveToward(unit, lat, lon, speedKt) {
    const map = mapData();
    const dist = map.distanceNm(unit.lat, unit.lon, lat, lon);
    const step = movementNm(speedKt, TURN_MINUTES);
    if (dist <= step || dist === 0) { unit.lat = lat; unit.lon = lon; return true; }
    const r = step / dist;
    unit.lat += (lat - unit.lat) * r;
    unit.lon += (lon - unit.lon) * r;
    return false;
  }

  // 甲標的の航路。湾口→主水道→フォード島南水路→目標艦の射点。
  // ユタ・ローリー（フォード島北西岸）は西側水路を回り、射点も西側に置く。
  // ヘレナ（1010ドック）は南方の水面から射つ。いずれも進入・離脱・魚雷線が
  // 陸上を通らないことをスモーク回帰で固定する（ステップ1c監査）。
  // ヘレナ射点は海岸線1d補正で工廠側係留と一緒に西へ移した。
  const MIDGET_FIRE_POINTS = Object.freeze({
    utah: Object.freeze({ lat: 21.370, lon: -157.9705 }),
    raleigh: Object.freeze({ lat: 21.3735, lon: -157.9655 }),
    helena: Object.freeze({ lat: 21.351, lon: -157.9525 })
  });
  function midgetWaypoint(state, midget) {
    const ship = findShip(state, midget.targetId);
    const westSide = ship && (ship.id === 'utah' || ship.id === 'raleigh');
    if (midget.status === 'escaping') {
      // 離脱も進入経路を逆にたどる（直線でフォード島を横切らない）。
      if (midget.lon < -157.966 && midget.lat > 21.353) return { lat: 21.352, lon: -157.967 };
      if (midget.lat > 21.353) return { lat: 21.353, lon: -157.955 };
      if (midget.lat > 21.345) return { lat: 21.345, lon: -157.963 };
      if (midget.lat > 21.322) return { lat: 21.322, lon: -157.976 };
      return { lat: 21.270, lon: -157.980 };
    }
    if (midget.lat < 21.322) return { lat: 21.322, lon: -157.976 }; // 真珠湾口（防潜網）
    if (midget.lat < 21.345) return { lat: 21.345, lon: -157.963 }; // 主水道
    if (westSide && midget.lon > -157.966) return { lat: 21.352, lon: -157.967 }; // フォード島南西沖
    if (westSide && midget.lat < 21.364) return { lat: 21.364, lon: -157.970 }; // 西側水路
    if (!westSide && midget.lat < 21.353) return { lat: 21.353, lon: -157.955 };
    // 射点は原則として目標艦の南方約0.35海里（西岸・ドック艦は上記例外）
    if (ship && MIDGET_FIRE_POINTS[ship.id]) return MIDGET_FIRE_POINTS[ship.id];
    return ship ? { lat: ship.lat - 0.006, lon: ship.lon + 0.002 } : { lat: 21.353, lon: -157.955 };
  }

  function midgetZone(midget) {
    if (midget.lat < 21.315) return 'offshore'; // 港外哨戒（ウォード号）
    if (midget.lat < 21.345) return 'entrance'; // 湾口・防潜網・主水道
    return 'inside'; // 湾内
  }

  // 発覚報告の蓄積。一般警報への波及は蓄積13以上か、報告蓄積を伴う湾内雷撃命中で、報告遅延
  // 15分を置いて成立する（単発報告は史実どおり確認待ちで終わる）。
  function addMidgetReport(state, score, forceAlert) {
    state.reportScore += score;
    if (state.preAlertMinute != null || state.alertTurn != null) return;
    if ((forceAlert && state.reportScore >= 10) || state.reportScore >= 13) {
      const nowMinute = state.phase === 'midget'
        ? MIDGET_START_MINUTE + (state.prologueTurn - 1) * TURN_MINUTES
        : START_MINUTE + (state.turn - 1) * TURN_MINUTES;
      state.preAlertMinute = nowMinute + 15;
      if (state.phase === 'air') {
        state.alertTurn = 1 + Math.ceil((state.preAlertMinute - START_MINUTE) / TURN_MINUTES);
      }
      state.log.push({ type: 'midget_alert', clock: state.clock,
        message: '甲標的の発覚報告が蓄積し、米軍に一般警報が伝わり始めた' });
    }
  }

  function resolveMidgets(state, random) {
    const map = mapData();
    for (const midget of state.midgets || []) {
      if (['sunk', 'stranded', 'escaped'].includes(midget.status)) continue;
      const stance = MIDGET_STANCES[midget.stance] || MIDGET_STANCES.normal;
      // 移動（航路ウェイポイント経由）。電池切れは浮上・座礁として行動不能。
      midget.battery = Math.max(0, midget.battery - stance.batteryPerTurn);
      if (midget.battery <= 0) {
        midget.status = 'stranded';
        state.log.push({ type: 'midget_stranded', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}は電池切れで行動不能になった` });
        continue;
      }
      if (stance.speedKt > 0) {
        const wp = midgetWaypoint(state, midget);
        moveToward(midget, wp.lat, wp.lon, stance.speedKt);
      }
      const zone = midgetZone(midget);
      // 防潜網と浅瀬の航行障害。史実でも座礁・行方不明が相次いだ。
      if (zone === 'entrance' && midget.status !== 'escaping') {
        const hazardP = midget.stance === 'cautious' ? 0.04
          : midget.stance === 'dash' ? 0.12 : midget.stance === 'hold' ? 0 : 0.08;
        if (random() < hazardP) {
          midget.status = 'stranded';
          state.log.push({ type: 'midget_stranded', clock: state.clock, midgetId: midget.id,
            message: `${midget.name}が防潜網・浅瀬で航行不能になった` });
          continue;
        }
      }
      if (zone === 'inside' && !midget.enteredHarbor) {
        midget.enteredHarbor = true;
        midget.status = midget.status === 'escaping' ? 'escaping' : 'inside';
        state.stats.midgetEntered++;
        state.log.push({ type: 'midget_entered', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}が真珠湾内へ侵入した` });
      }
      if (midget.status === 'escaping' && midget.lat <= 21.275) {
        midget.status = 'escaped';
        continue;
      }
      // 探知判定。明るくなる06:45以降と、空襲警報後は探知されやすい。
      const clockMinute = state.phase === 'midget'
        ? MIDGET_START_MINUTE + (state.prologueTurn - 1) * TURN_MINUTES
        : START_MINUTE + (state.turn - 1) * TURN_MINUTES;
      const base = zone === 'offshore' ? 0.07 : zone === 'entrance' ? 0.14 : 0.09;
      const daylight = clockMinute >= 6 * 60 + 45 ? 1.5 : 1;
      const alertFactor = state.alertTurn != null || state.phase === 'air' ? 2.2 : 1;
      const detectP = clamp(base * stance.detectFactor * daylight * alertFactor, 0, 0.6);
      if (random() < detectP) {
        midget.detectedCount++;
        state.stats.midgetDetected++;
        const sunkP = zone === 'inside' ? 0.45 : 0.55;
        if (random() < sunkP) {
          midget.status = 'sunk';
          state.stats.midgetSunk++;
          state.log.push({ type: 'midget_sunk', clock: state.clock, midgetId: midget.id,
            message: `${midget.name}が米哨戒艦艇に発見され撃沈された` });
          addMidgetReport(state, 1, false);
          continue;
        }
        state.log.push({ type: 'midget_detected', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}が発見されたが潜航回避した（報告は確認待ち）` });
        addMidgetReport(state, 1, false);
      }
      // 湾内雷撃。射点（目標南方約0.7海里以内）で魚雷2本を一斉発射する。
      const ship = findShip(state, midget.targetId);
      // 解決側でも目標を限定する（病院船・マリン鉄道上・魚雷不可艦へ
      // 命中記録と甲標的得点が付かない形。監査2026-12-31）
      if (midget.torpedoes > 0 && zone === 'inside' && ship
        && MIDGET_TARGET_IDS.includes(ship.id) && !ship.nonTarget
        && ship.torpedoReachable
        && !['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)
        && map.distanceNm(midget.lat, midget.lon, ship.lat, ship.lon) <= 0.7) {
        let hits = 0;
        while (midget.torpedoes > 0) {
          midget.torpedoes--;
          state.stats.midgetTorpedoLaunched++;
          state.stats.torpedoLaunched++;
          // 45cm魚雷・停泊目標でも射点の制約と照準の難しさで命中は低め。
          // 史実は湾内発射の確認戦果なし。
          if (random() < 0.10 * (neoshoSmokeActive(state, ship)
            ? NEOSHO_FIRE_ACCURACY_FACTOR : 1)) {
            hits++;
            state.stats.midgetTorpedoHits++;
            state.stats.torpedoHits++;
            const wasDead = shipDead(ship);
            applyShipDamage(ship, 20 / ship.armor, 'torpedo');
            checkCapsize(state, ship);
            checkRaleighNearCapsize(state, ship, random, wasDead, 'torpedo');
          }
        }
        midget.firedTurn = state.phase === 'midget' ? state.prologueTurn : state.turn;
        midget.status = 'escaping';
        state.log.push({ type: 'midget_torpedo', clock: state.clock, midgetId: midget.id,
          targetId: ship.id, hits,
          message: `${midget.name}が${ship.name}へ魚雷2本を発射し、命中${hits}本` });
        if (hits > 0) addMidgetReport(state, 2, true);
        else addMidgetReport(state, 1, false);
      }
    }
  }

  // 1ターン（5分）進行。甲標的序盤→航空攻撃の順に解決する。
  function advanceTurn(state, rng) {
    if (!state || state.finished) return state;
    const nextRandom = () => {
      state.rngState = ((state.rngState >>> 0) * 1664525 + 1013904223) >>> 0;
      return state.rngState / 4294967296;
    };
    const rawRandom = typeof rng === 'function' ? rng : nextRandom;
    const random = () => { const v = rawRandom(); return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0.5; };
    const map = mapData();
    if (state.phase === 'midget') {
      state.clock = clockForPrologueTurn(state.prologueTurn);
      // オパナ・ウォード警報の分岐（史実では一般警報にならなかった報告が波及する）
      if (!state.warningTriggered && state.warningBranch === 'opana' && state.prologueTurn >= 13) {
        state.warningTriggered = true;
        if (state.preAlertMinute == null || state.preAlertMinute > 7 * 60 + 15) {
          state.preAlertMinute = 7 * 60 + 15;
        }
        state.log.push({ type: 'opana_warning', clock: state.clock,
          message: 'オパナ・レーダーの大編隊探知が正しく伝わり、米軍に一般警報が発令された' });
      }
      if (!state.warningTriggered && state.warningBranch === 'ward' && state.prologueTurn >= 15) {
        state.warningTriggered = true;
        if (state.preAlertMinute == null || state.preAlertMinute > 7 * 60 + 25) {
          state.preAlertMinute = 7 * 60 + 25;
        }
        state.log.push({ type: 'ward_warning', clock: state.clock,
          message: 'ウォード号の特殊潜航艇撃沈報告が即時処理され、米軍に一般警報が発令された' });
      }
      resolveMidgets(state, random);
      state.prologueTurn++;
      if (state.prologueTurn > MIDGET_TURNS) {
        // 07:45 航空フェーズへ接続。甲標的の発覚が一般警報まで波及していれば
        // 警報成立時刻を航空ターンへ換算する（負値＝07:45より前）。
        state.phase = 'air';
        state.clock = clockForTurn(1);
        if (state.preAlertMinute != null && state.alertTurn == null) {
          state.alertTurn = Math.max(-6, 1 + Math.ceil((state.preAlertMinute - START_MINUTE) / TURN_MINUTES));
        }
        fireSignalEvent(state, 'kgmb');
        state.log.push({ type: 'air_phase', clock: state.clock,
          message: '第1波がオアフ島へ接近。航空攻撃フェーズ開始' });
        fireSignalEvent(state, 'to_signal');
        // 甲標的雷撃で転覆していた場合、航空フェーズ開始時点で知らせる
        checkCapsize(state, findShip(state, 'oklahoma'));
        checkCapsize(state, findShip(state, 'utah'));
        checkRaleighDeferredEvents(state);
      } else {
        state.clock = clockForPrologueTurn(state.prologueTurn);
      }
      return state;
    }
    state.clock = clockForTurn(state.turn);
    // 信号イベントの取りこぼし防止（通常はターンへ入った時点で発火済み）
    fireDueSignalEvents(state);
    // 甲標的序盤に転覆条件へ達していた場合の取りこぼし防止
    checkCapsize(state, findShip(state, 'oklahoma'));
    checkCapsize(state, findShip(state, 'utah'));
    checkRaleighDeferredEvents(state);
    // 到着イベント（SBD先行組07:55頃、B-17 08:05頃、SBD続報）と
    // モナハンの体当たり（08:40以降、湾内深くの甲標的が対象）
    resolveSbdGroup(state, 'sbd_arrival_early', random);
    resolveB17Arrival(state, random);
    resolveSbdGroup(state, 'sbd_arrival_main', random);
    resolveB17DelayedLanding(state);
    resolveSbdGroup(state, 'sbd_arrival_late', random);
    checkMonaghanRam(state, random);
    // 湾内に残る甲標的は航空攻撃中も行動を続ける（探知は警報で強まる）。
    resolveMidgets(state, random);
    // 進入と攻撃
    for (const unit of state.units) {
      if (unit.status === 'reserve' && state.turn >= unit.entryTurn) unit.status = 'approaching';
      if (['approaching', 'attacking'].includes(unit.status)) {
        const found = targetOf(state, unit.targetId);
        // 攻撃ターンの直前まで進入アンカー付近で保持し、目標上空で無防備に滞空しない。
        if (found && state.turn >= unit.attackTurn - 1) {
          moveToward(unit, found.target.lat, found.target.lon, ROLE_INFO[unit.role].speedKt);
        }
        // 第1波がオアフ上空へ入れば、攻撃を遅らせても警報は成立する。
        if (unit.wave === 1 && state.turn >= ATTACK_START_TURN
          && (state.alertTurn == null || state.alertTurn > state.turn)) {
          state.alertTurn = state.turn;
        }
        if (state.turn >= unit.attackTurn) {
          const attackResult = resolveAttack(state, unit, random);
          // 掃射継続中（attacking）は帰還させない。解決できなかった場合や
          // 全機損失の場合は通常どおり帰還・喪失へ落とす
          if (!attackResult || unit.status !== 'attacking' || unit.aircraft <= 0) {
            unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
          }
        }
      } else if (unit.status === 'returning') {
        const exit = map.ENTRY_POINTS.find((e) => e.id === 'jp_north_exit');
        // 母艦はマップ外。離脱アンカー到達で帰還完了とする。
        if (moveToward(unit, exit.lat, exit.lon, ROLE_INFO[unit.role].speedKt * 1.15)
          || state.turn >= (state.endTurn || FULL_TURNS)) {
          unit.status = 'returned';
        }
      }
    }
    // 密集駐機の解消と戦闘機発進準備（警報からの経過時間で決まる）
    const since = minutesSinceAlert(state);
    if (since != null && since >= TIME_RULES.dispersalMinutes) {
      state.airfields.forEach((a) => { a.denseParking = false; });
    }
    if (since != null) {
      for (const field of state.airfields) {
        // ハレイワの派遣隊は発進準備が早く、警報+20分で発進する
        // （史実分岐では警報07:55→第7ターン08:15〜08:20に発進し、
        // 代表時刻08:15頃のイベントと一致する。他飛行場は警報+30分のまま。
        // 2026-12-31全体再監査）
        const scrambleMinutes = field.id === 'haleiwa'
          ? TIME_RULES.haleiwaScrambleMinutes : TIME_RULES.fighterScrambleMinutes;
        if (since >= scrambleMinutes
          && field.fighters > 0 && field.scrambled === 0 && field.runwayDamage < 70) {
          // 史実は少数（8〜14名級）だけが介入できた。飛行場ごとに上限を置く。
          const cap = field.id === 'wheeler' ? 8 : field.id === 'haleiwa' ? 4
            : field.id === 'bellows' ? 2 : 4;
          field.scrambled = Math.min(field.fighters, field.parked, cap);
          field.parked = Math.max(0, field.parked - field.scrambled);
        }
      }
    }
    // ハレイワP-40発進イベント（迎撃効果は上記の発進機数へ接続済み）
    checkHaleiwaScramble(state);
    // ネオショーの離岸（史実08:42）。大火災・大破時は係留位置で燃え続ける
    checkNeoshoDeparture(state);
    // 乾ドック延焼の火源は消火処理前の状態で判定する（火災20ちょうど対策）
    const drydockSourceIds = ['cassin', 'downes']
      .filter((id) => { const s = findShip(state, id);
        return s && (s.fire >= 20 || s.damage >= 30); });
    // 在泊艦の応急処置と出港移動。修理はシナリオ内では完了せず、
    // 火災・浸水の進行を抑えるだけ（5分ターン換算の帰結）。
    for (const ship of state.ships) {
      if (ship.nonTarget) continue;
      // 攻撃解決で座礁へ落ちたネバダ（applyShipDamage 経由）はログが
      // 無いため、ここで一度だけ補う（作戦の記録へ実績として残す）
      if (ship.id === 'nevada' && ship.status === 'grounded'
        && !state.log.some((e) => e && e.type === 'nevada_grounded')) {
        state.log.push({ type: 'nevada_grounded', clock: state.clock, shipId: ship.id,
          message: `${ship.name}が損傷のため航路脇へ座礁した` });
      }
      if (['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) continue;
      const control = readiness(state).aaFactor;
      ship.fire = clamp(ship.fire - control * 4, 0, 100);
      ship.flooding = clamp(ship.flooding - control * 1.5, 0, 100);
      // 火災の継続損傷は段階制。消火（即応度×4/ターン）が追いつかない
      // 大火災ほど損傷が進むが、5分ターンで艦が焼け落ちる水準にはしない。
      if (ship.fire >= 85) applyShipDamage(ship, 3, 'fire');
      else if (ship.fire >= 70) applyShipDamage(ship, 2, 'fire');
      else if (ship.fire >= 50) applyShipDamage(ship, 0.4, 'fire');
      // ネバダの出港試行は米軍側の自動行動（史実08:40頃）。損傷が軽く
      // 即応度が整えば第12ターン以降に航路へ出る。途中で大破すれば座礁する。
      if (ship.canAttemptSortie && ship.status === 'moored' && state.turn >= 12
        && readiness(state).aaFactor >= 0.75 && ship.damage < 35) {
        ship.sortieOrdered = true;
        ship.status = 'sortieing';
        state.log.push({ type: 'nevada_sortie', clock: state.clock, shipId: ship.id,
          message: `${ship.name}が機関を始動し、真珠湾口へ向けて出港を試みている` });
      }
      if (ship.status === 'sortieing') {
        // 狭い水道を航路ウェイポイント経由で進む（直線移動は陸を横切る）。
        // 加速は緩く、損傷・火災でさらに遅れる。損傷したまま進むと座礁リスクがある
        // （史実のネバダは湾口閉塞を避けて病院岬付近へ座礁した）。
        const speedCap = ship.damage >= 15 || ship.fire >= 40 ? 3.5 : 5;
        ship.speedKt = Math.min(speedCap, ship.speedKt + 1);
        if (ship.damage >= 10 && random() < 0.05 + (ship.damage - 10) * 0.004) {
          ship.status = 'grounded';
          state.log.push({ type: 'nevada_grounded', clock: state.clock, shipId: ship.id,
            message: `${ship.name}が損傷のため航路脇へ座礁した` });
        } else {
          const route = [
            { lat: 21.358, lon: -157.9535 }, { lat: 21.352, lon: -157.958 },
            { lat: 21.348, lon: -157.963 },
            { lat: 21.330, lon: -157.972 }, { lat: 21.315, lon: -157.976 },
            map.ENTRY_POINTS.find((e) => e.id === 'us_harbor_sortie')
          ];
          ship.routeIndex = clamp(Math.floor(ship.routeIndex) || 0, 0, route.length - 1);
          const holder = { lat: ship.lat, lon: ship.lon };
          const arrived = moveToward(holder, route[ship.routeIndex].lat,
            route[ship.routeIndex].lon, ship.speedKt);
          ship.lat = holder.lat; ship.lon = holder.lon;
          if (arrived && ship.routeIndex >= route.length - 1) {
            ship.status = 'escaped';
            state.log.push({ type: 'nevada_escaped', clock: state.clock, shipId: ship.id,
              message: `${ship.name}が真珠湾口を抜けて離脱した` });
          }
          else if (arrived) ship.routeIndex++;
        }
      }
    }
    // 継続被害（重油火災・乾ドック延焼）。攻撃解決の後に一度だけ適用する
    resolveContinuingFires(state, drydockSourceIds);
    // パイロの遅延爆発（予定ターン到達分。終了判定より前に処理する）
    resolvePyroExplosion(state);
    // 滑走路応急復旧は60分級のため、シナリオ後半にわずかだけ効く。
    if (since != null && since >= TIME_RULES.repairMinutes.runwayEmergency) {
      state.airfields.forEach((a) => { a.runwayDamage = clamp(a.runwayDamage - 1.5, 0, 100); });
    }
    const endTurn = state.endTurn || FULL_TURNS;
    if (state.turn >= endTurn) {
      state.finished = true;
      // clockForTurn(28)は第3波進入13:00のため、通常終了10:00と区別する
      state.clock = endTurn >= WAVE3_ENTRY_TURN ? '13:30' : '10:00';
      state.units.forEach((u) => {
        if (['returning', 'approaching', 'attacking'].includes(u.status)) u.status = 'returned';
      });
      // 第3波未実施時は、知事の緊急事態宣言（史実11:15頃）を
      // 終了後のエピローグとして戦況報告へ残す（戦闘効果なし）
      if (!state.thirdWaveLaunched) fireSignalEvent(state, 'governor_declaration');
      // 酒巻少尉の捕虜（座礁した甲標的がある場合のエピローグ）
      checkSakamakiCapture(state);
    } else {
      state.turn++;
      state.clock = clockForTurn(state.turn);
      // 次のターンへ入った時点で、そのターンの信号イベントを発火する
      // （第2ターン開始でトラ・トラ・トラ、第3ターン開始で米軍警報電文）
      fireDueSignalEvents(state);
      if (state.thirdWaveLaunched && state.turn === WAVE3_ENTRY_TURN) {
        // 再武装の時間跳躍（10:00→13:00）。応急処置と戦闘機発進が進む
        state.ships.forEach((ship) => {
          if (ship.nonTarget) return;
          if (['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) return;
          if (ship.status === 'sortieing') {
            ship.status = ship.damage >= 15 ? 'grounded' : 'escaped';
            // 時間跳躍中の座礁・離脱も作戦の記録へ残す（時刻は跳躍後の代表時刻）
            if (ship.id === 'nevada') {
              state.log.push(ship.status === 'grounded'
                ? { type: 'nevada_grounded', clock: state.clock, shipId: ship.id,
                  message: `${ship.name}が損傷のため航路脇へ座礁した` }
                : { type: 'nevada_escaped', clock: state.clock, shipId: ship.id,
                  message: `${ship.name}が真珠湾口を抜けて離脱した` });
            }
          }
          ship.fire = clamp(ship.fire - 60, 0, 100);
          ship.flooding = clamp(ship.flooding - 35, 0, 100);
        });
        state.airfields.forEach((a) => {
          a.denseParking = false;
          a.runwayDamage = clamp(a.runwayDamage - 20, 0, 100);
          if (a.fighters > 0 && a.runwayDamage < 80) {
            const extra = Math.min(a.parked, a.id === 'wheeler' ? 8 : 4);
            a.scrambled += extra;
            a.parked = Math.max(0, a.parked - extra);
          }
        });
        (state.midgets || []).forEach((m) => {
          if (['infiltrating', 'inside'].includes(m.status)) {
            m.status = 'stranded'; m.jumpStranded = true;
          }
        });
        state.log.push({ type: 'third_wave_entry', clock: state.clock,
          message: '再武装した第3波がオアフ島へ接近。米軍は戦闘配置を完了している' });
      }
    }
    return state;
  }

  // 独自イベント15 南雲提督の第3波判断。決定パネルへ添える判断材料を
  // 純粋関数で返す（乱数を消費せず、状態も変えない）。損害状況は
  // プレイヤーが把握できる粗い段階語だけで示し、正確な損傷値や
  // 得点内訳は新たに開示しない。史実の骨格: 当初の目的は達成との評価、
  // 米空母不在・所在不明、第2波で増えた損害、燃料と帰路の安全。
  // 記録: docs/pearl-harbor-events-15-16-implementation-2026-12-30.md
  function thirdWaveBriefing(state) {
    // 決定窓内・未決定・未終了でのみ判断材料を返す（監査2026-12-31）
    if (!state || state.phase !== 'air' || state.finished
      || state.thirdWaveDecided
      || !(state.turn >= WAVE3_DECISION_START_TURN
        && state.turn <= WAVE3_DECISION_END_TURN)) return [];
    const stats = state.stats || {};
    const attrition = ((stats.japaneseLost || 0) + (stats.japaneseDamaged || 0)) / 350;
    const ownLoss = attrition < 0.12 ? '自軍の損害はまだ軽微です'
      : attrition < 0.25 ? '自軍の損害は増大しつつあります'
        : '自軍の損害は重くなっています';
    const ships = (Array.isArray(state.ships) ? state.ships : [])
      .filter((s) => s && typeof s === 'object' && !s.nonTarget);
    const deadShips = ships
      .filter((s) => ['sunk', 'capsized', 'disabled'].includes(s.status));
    const deadBattleships = deadShips.filter((s) => s.kind === 'battleship').length;
    const hurt = ships.filter((s) => s.damage > 0).length;
    const shipReport = deadBattleships >= 3
      ? '戦艦列を中心に米艦艇へ大きな打撃を与えています'
      : deadShips.length >= 4 ? '米艦艇へ大きな打撃を与えています'
        : deadShips.length >= 1 ? '米艦艇の沈没・大破が確認されています'
          : hurt >= 8 ? '米艦艇の損傷が広がっています'
            : hurt > 0 ? '米艦艇への打撃はまだ限られています'
              : '米艦艇への打撃はまだ確認できていません';
    const airfields = (Array.isArray(state.airfields) ? state.airfields : [])
      .filter((a) => a && typeof a === 'object');
    const parkedTotal = airfields
      .reduce((sum, a) => sum + (a.initialParked || 0), 0);
    const destroyed = airfields.reduce((sum, a) => sum + (a.destroyed || 0), 0);
    const damagedAircraft = airfields
      .reduce((sum, a) => sum + (a.damagedAircraft || 0), 0);
    const airRatio = parkedTotal > 0 ? destroyed / parkedTotal : 0;
    const airHurtRatio = parkedTotal > 0
      ? (destroyed + damagedAircraft) / parkedTotal : 0;
    const airReport = airRatio >= 0.35 ? '基地航空隊へも大きな打撃を与えています'
      : airRatio >= 0.15 || airHurtRatio >= 0.4
        ? '基地航空隊への打撃が広がっています'
        : '基地航空隊への打撃はまだ限られています';
    const purpose = deadShips.length >= 1 && airRatio >= 0.15
      ? '当初の目的は概ね達したと評価できます。' : '';
    return [
      '偵察報告: 港内に米空母の姿は確認されていません。所在は不明で、反撃を受ける危険があります。',
      `損害報告: ${shipReport}。${airReport}。${purpose}`,
      `${ownLoss}。米軍即応度は「${readiness(state).name}」で、第3波では対空・迎撃がさらに強まります。`,
      '機動部隊の燃料と帰路の安全も考えなければなりません。航空側からは燃料タンク群・工廠等への第3波の進言が予想されます。'
    ];
  }

  // 独自イベント16 戦果報告と帰投。終了時に実際に発火したイベントの
  // 時系列を返す純粋関数。正本は state.events（発火済み記録）と
  // 戦況報告ログで、二重に記録しない。発火しなかったイベントは出さず、
  // 旧セーブでログ本文が無い場合は題名と時刻だけを示す。
  const TIMELINE_LOG_TITLES = Object.freeze({
    opana_warning: 'オパナ・レーダー探知',
    ward_warning: 'ウォード号の報告',
    midget_alert: '甲標的の発覚報告',
    third_wave_launched: '第3波発進を決定',
    third_wave_declined: '第3波は実施せず',
    third_wave_entry: '第3波、オアフ島へ接近',
    b17_delayed_landing: 'B-17損傷機も着陸'
  });
  function timelineClockMinutes(clock) {
    const m = /^(\d{2}):(\d{2})/.exec(clock || '');
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    if (/12月8日/.test(clock || '')) return 24 * 60 + 8 * 60; // 翌日は最後
    return 24 * 60;
  }
  function eventTimeline(state) {
    if (!state) return [];
    const log = Array.isArray(state.log) ? state.log : [];
    const entries = [];
    const events = state.events && typeof state.events === 'object'
      && !Array.isArray(state.events) ? state.events : {};
    const validClock = (clock) => {
      const m = /^(\d{2}):(\d{2})$/.exec(clock || '');
      if (!m) return false;
      const minute = Number(m[1]) * 60 + Number(m[2]);
      return minute >= 6 * 60 && minute <= 13 * 60 + 30;
    };
    for (const [eventId, record] of Object.entries(events)) {
      const known = Object.hasOwn(SIGNAL_EVENTS, eventId)
        ? SIGNAL_EVENTS[eventId]
        : Object.hasOwn(DAMAGE_EVENTS, eventId) ? DAMAGE_EVENTS[eventId] : null;
      if (!known || !record || typeof record !== 'object') continue;
      // 本文は信号・被害イベント種別のログだけから取る（別種別ログの
      // eventId 詐称で本文を横取りされない。監査2026-12-31）
      const logIndex = log.findIndex((e) => e && e.eventId === eventId
        && e.message
        && (e.type === 'signal_event' || e.type === 'damage_event'));
      const fallbackClock = SIGNAL_EVENTS[eventId]?.clock || '';
      entries.push({
        eventId,
        clock: validClock(record.clock) ? record.clock
          : (fallbackClock || (typeof record.clock === 'string'
            && record.clock === '12月8日' ? record.clock : '')),
        title: typeof record.title === 'string' && record.title
          ? record.title : known.title,
        message: logIndex >= 0 ? log[logIndex].message : '',
        logIndex: logIndex >= 0 ? logIndex : Number.MAX_SAFE_INTEGER
      });
    }
    // 警報成立と第3波決定は state.events に無いため、ログに実際に
    // 残っている場合だけ時系列へ含める（種別ごとに先頭1件）
    const seenTypes = new Set();
    for (const e of log) {
      if (!e || !Object.hasOwn(TIMELINE_LOG_TITLES, e.type)
        || seenTypes.has(e.type) || !e.message) continue;
      seenTypes.add(e.type);
      entries.push({
        eventId: e.type, clock: e.clock || '',
        title: TIMELINE_LOG_TITLES[e.type], message: e.message,
        logIndex: log.indexOf(e)
      });
    }
    // 損傷機の墜落（最大2件）も作戦の記録へ同じ文面で収録する。
    // 観測事実の文面だけを受け付け、改竄文面は出さない
    let crashCount = 0;
    for (const e of log) {
      if (!e || e.type !== 'crash_attack' || crashCount >= CRASH_ATTACK.maxPerRun
        || e.targetId === 'solace'
        || (typeof e.message === 'string' && e.message.includes('ソレース'))
        || typeof e.message !== 'string' || e.message.length > 240
        || !/^被弾した(零戦|九九式艦爆|九七式艦攻)1機が.+?(へ墜落し、甲板で炎上した(、艦は(沈没|転覆)した|、艦は使用不能になった)?|の駐機列へ墜落し、周囲が炎上した|へ墜落し、滑走路付近で炎上した|へ墜落し、(タンク1基|局所的に)炎上した(、施設は使用不能になった)?)$/.test(e.message)) continue;
      crashCount++;
      entries.push({
        eventId: 'crash_attack', clock: validClock(e.clock) ? e.clock : '',
        title: '被弾機の墜落', message: e.message,
        logIndex: log.indexOf(e)
      });
    }
    // ネバダの出港試行・座礁・離脱と甲標的の個別事象（侵入・発覚・
    // 雷撃・航行不能・喪失）も、実際にログへ残った分だけ収録する
    // （2027-01-02）。モナハン体当たり・酒巻少尉は信号イベントとして
    // 既に収録されるため二重に入れない。文面は正規の定型だけを受け付け、
    // 正確な損傷値・敵真値は出さない。同一事象の重複ログは1件へ寄せる
    const individualTitles = {
      nevada_sortie: 'ネバダ、出港を試みる',
      nevada_grounded: 'ネバダ座礁',
      nevada_escaped: 'ネバダ離脱',
      midget_entered: '甲標的、湾内へ侵入',
      midget_detected: '甲標的の発覚',
      midget_torpedo: '甲標的の雷撃',
      midget_stranded: '甲標的、航行不能',
      midget_sunk: '甲標的の喪失'
    };
    const individualPatterns = {
      nevada_sortie: /^ネバダが機関を始動し、真珠湾口へ向けて出港を試みている$/,
      nevada_grounded: /^ネバダが損傷のため航路脇へ座礁した$/,
      nevada_escaped: /^ネバダが真珠湾口を抜けて離脱した$/,
      midget_entered: /^甲標的[1-5]が真珠湾内へ侵入した$/,
      midget_detected: /^甲標的[1-5]が発見されたが潜航回避した（報告は確認待ち）$/,
      midget_torpedo: /^甲標的[1-5]が.{1,20}へ魚雷2本を発射し、命中[0-2]本$/,
      midget_stranded: /^甲標的[1-5](は電池切れで行動不能になった|が防潜網・浅瀬で航行不能になった)$/,
      midget_sunk: /^甲標的[1-5]が米哨戒艦艇に発見され撃沈された$/
    };
    const seenIndividual = new Set();
    for (const e of log) {
      if (!e || !Object.hasOwn(individualTitles, e.type)
        || typeof e.message !== 'string' || e.message.length > 240
        || !individualPatterns[e.type].test(e.message)
        || !validClock(e.clock)) continue;
      // ネバダの各事象と座礁/離脱は一度だけ（矛盾する両方は先着のみ）。
      // 甲標的の単発事象（侵入・雷撃・航行不能・喪失）は艦ごとに一度
      // だけとし、発覚だけは繰り返しを残す（監査2027-01-03）
      const key = e.type.startsWith('nevada_')
        ? (e.type === 'nevada_sortie' ? 'nevada_sortie' : 'nevada_terminal')
        : e.type === 'midget_detected'
          ? `${e.type}|${e.clock}|${e.message}`
          : `${e.type}|${e.midgetId || e.message}`;
      if (seenIndividual.has(key)) continue;
      seenIndividual.add(key);
      entries.push({
        eventId: e.type, clock: e.clock,
        title: individualTitles[e.type], message: e.message,
        logIndex: log.indexOf(e)
      });
    }
    // 同一代表時刻内はログ出現順（実発火順）で安定させる
    return entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => timelineClockMinutes(a.entry.clock)
        - timelineClockMinutes(b.entry.clock)
        || a.entry.logIndex - b.entry.logIndex || a.index - b.index)
      .map(({ entry }) => {
        const { logIndex, ...rest } = entry;
        return rest;
      });
  }

  // 勝敗判定。監査較正後の既定目標・既定攻撃順序300ラン
  // （中央値約366点・90パーセンタイル約470点）に合わせて閾値を置く。
  // マップ外目標（カネオヘ等）の戦果は含まれないため、史実総戦果の換算値とは一致しない。
  // 途中でも「現在の戦果見込み」として同じ式で評価できる。
  const JUDGE_THRESHOLDS = Object.freeze({ great: 450, victory: 400, draw: 330 });
  function judge(state) {
    let shipScore = 0;
    const sunkShips = [];
    for (const ship of state.ships) {
      if (ship.nonTarget) continue;
      const dead = ['sunk', 'capsized', 'disabled'].includes(ship.status);
      if (dead) sunkShips.push(ship.name);
      const scoreSpec = ship.scoreOverride || SHIP_SCORE[ship.kind] || SHIP_SCORE.auxiliary;
      shipScore += dead ? scoreSpec[0]
        : Math.min(scoreSpec[1], ship.damage * scoreSpec[2]);
    }
    const nevada = findShip(state, 'nevada');
    // ネバダが航路上で座礁すれば湾口閉塞に近い効果として加点する
    const channelScore = nevada && nevada.status === 'grounded' && nevada.lat <= 21.355 ? 25 : 0;
    const destroyedAircraft = state.airfields.reduce((s, a) => s + a.destroyed, 0);
    const damagedAircraft = state.airfields.reduce((s, a) => s + a.damagedAircraft, 0);
    const airScore = destroyedAircraft * 0.45 + damagedAircraft * 0.15;
    const midgetScore = (state.stats.midgetTorpedoHits || 0) * 10
      + (state.stats.midgetEntered || 0) * 5;
    const lossPenalty = -(state.stats.japaneseLost * 2.2 + state.stats.japaneseDamaged * 0.5);
    const facilityScore = Math.round((state.facilities || []).reduce(
      (sum, f) => sum + Math.min(f.scoreCap || 30, f.damage * (f.scoreCap || 30) / 100), 0));
    // 第3波は燃料消費・離脱遅延・米空母接近のリスクを差し引く
    const thirdWaveRisk = state.thirdWaveLaunched ? -12 : 0;
    const score = Math.round(shipScore + airScore + channelScore + midgetScore
      + facilityScore + thirdWaveRisk + lossPenalty);
    const rank = score >= JUDGE_THRESHOLDS.great ? '大勝利'
      : score >= JUDGE_THRESHOLDS.victory ? '勝利'
        : score >= JUDGE_THRESHOLDS.draw ? '引き分け' : '敗北';
    return {
      score, rank, finished: state.finished, thresholds: JUDGE_THRESHOLDS,
      breakdown: {
        shipScore: Math.round(shipScore), airScore: Math.round(airScore),
        channelScore, midgetScore, facilityScore, thirdWaveRisk, lossPenalty: Math.round(lossPenalty),
        sunkShips, destroyedAircraft, damagedAircraft,
        japaneseLost: state.stats.japaneseLost,
        japaneseDamaged: state.stats.japaneseDamaged
      }
    };
  }


  // 保存状態の検証・正規化。破損・版違いセーブで例外・進行不能にならないよう、
  // 構造が正本と合わないものは false を返し、数値は有限化・範囲内へ寄せる。
  function validateState(state) {
    try {
      if (!state || typeof state !== 'object') return false;
      const template = createState({ skipMidget: true });
      if (state.scenarioId !== template.scenarioId) return false;
      if (!['midget', 'air'].includes(state.phase)) return false;
      const idSet = (arr) => arr.map((x) => x && x.id).sort().join(',');
      for (const key of ['airfields', 'facilities', 'midgets']) {
        if (!Array.isArray(state[key]) || state[key].length !== template[key].length) return false;
        if (idSet(state[key]) !== idSet(template[key])) return false;
      }
      // 艦艇は追加艦（主力艦以外）導入前のセーブも読めるよう、
      // 既存艦が正本の部分集合なら不足分を無傷で補う（重複・未知IDは不可）
      if (!Array.isArray(state.ships)) return false;
      const templateShipIds = new Set(template.ships.map((x) => x.id));
      const seenShipIds = new Set();
      for (const ship of state.ships) {
        if (!ship || !templateShipIds.has(ship.id) || seenShipIds.has(ship.id)) return false;
        seenShipIds.add(ship.id);
      }
      // 移行は旧24隻が全て含まれるセーブだけを許す（0隻等の破損セーブで
      // 無傷艦が復活しない。監査2026-12-30）
      if (template.ships.slice(0, 24).some((ship) => !seenShipIds.has(ship.id))) return false;
      for (const ship of template.ships) {
        if (!seenShipIds.has(ship.id)) state.ships.push({ ...ship });
      }
      // 静的フィールド（艦種・魚雷可否・装甲・対空等）は正本から再導出し、
      // 改竄セーブで得点・命令可否が変わらないようにする
      const templateShipById = new Map(template.ships.map((x) => [x.id, x]));
      for (const ship of state.ships) {
        const t = templateShipById.get(ship.id);
        for (const key of ['name', 'kind', 'kindLabel', 'catalogKey', 'berth', 'pairId', 'headingDeg',
          'torpedoReachable', 'nonTarget', 'onMarineRailway',
          'nearlyDefenseless', 'canAttemptSortie',
          'maxHp', 'armor', 'aa', 'sinkThreshold']) ship[key] = t[key];
        ship.scoreOverride = t.scoreOverride ? [...t.scoreOverride] : null;
        // ネバダは出港中・座礁・離脱済みで航路近傍にある場合だけ現在位置を
        // 保持し、それ以外（沈没・係留中・遠方の改竄座標）は係留位置へ戻す。
        // ネオショー離岸後は正本の一点へ寄せ済み（監査2026-12-31）
        const nevadaRoute = [[t.lat, t.lon], [21.358, -157.9535], [21.352, -157.958],
          [21.348, -157.963], [21.330, -157.972], [21.315, -157.976],
          [21.300, -157.977]];
        const routeDistNm = (lat, lon) => {
          const px = lon * 60 * 0.932; const py = lat * 60;
          let best = Infinity;
          for (let i = 1; i < nevadaRoute.length; i++) {
            const ax = nevadaRoute[i - 1][1] * 60 * 0.932;
            const ay = nevadaRoute[i - 1][0] * 60;
            const bx = nevadaRoute[i][1] * 60 * 0.932;
            const by = nevadaRoute[i][0] * 60;
            const dx = bx - ax; const dy = by - ay;
            const tt = clamp(((px - ax) * dx + (py - ay) * dy)
              / (dx * dx + dy * dy || 1), 0, 1);
            best = Math.min(best, Math.hypot(px - (ax + dx * tt), py - (ay + dy * tt)));
          }
          return best;
        };
        const nevadaUnderway = ship.id === 'nevada'
          && ['sortieing', 'grounded', 'escaped'].includes(ship.status)
          && routeDistNm(ship.lat, ship.lon) <= 0.35;
        if (!nevadaUnderway
          && !(ship.id === 'neosho' && ship.status === 'escaped')) {
          ship.lat = t.lat; ship.lon = t.lon;
        }
      }
      // 中隊は第3波決定後に増えるため、既定編成＋第3波（jp_w3_*）だけを許す
      if (!Array.isArray(state.units)) return false;
      const templateUnitIds = new Set(template.units.map((u) => u.id));
      const seenUnitIds = new Set();
      for (const unit of state.units) {
        if (!unit || seenUnitIds.has(unit.id)) return false;
        seenUnitIds.add(unit.id);
        if (!templateUnitIds.has(unit.id) && !/^jp_w3_\d+$/.test(unit.id)) return false;
      }
      if ([...templateUnitIds].some((id) => !seenUnitIds.has(id))) return false;
      if (!['historical', 'ward', 'opana'].includes(state.warningBranch)) return false;
      state.warningTriggered = state.warningTriggered === true;
      state.thirdWaveDecided = state.thirdWaveDecided === true;
      state.thirdWaveLaunched = state.thirdWaveLaunched === true;
      // 局面の相互整合（改竄セーブで二重生成・期限表示の食い違いを防ぐ）
      if (state.thirdWaveLaunched
        && !state.units.some((u) => /^jp_w3_\d+$/.test(u.id))) {
        state.thirdWaveLaunched = false;
        state.thirdWaveDecided = false;
      }
      if (state.thirdWaveLaunched) state.thirdWaveDecided = true;
      if (state.phase === 'midget') state.turn = 1;
      state.endTurn = state.thirdWaveLaunched ? WAVE3_END_TURN : FULL_TURNS;
      state.turn = clamp(Math.floor(state.turn) || 1, 1, state.endTurn);
      // 決定窓（第18ターン）より前に決定済み・発進済みはあり得ない。
      // 改竄セーブで残ると決定通知・期限表示・節目進行先が食い違うため、
      // 第3波中隊ごと未決定へ戻す（監査2026-12-31）
      if (state.phase !== 'air' || state.turn < WAVE3_DECISION_START_TURN) {
        if (state.thirdWaveLaunched) {
          state.units = state.units.filter((u) => !/^jp_w3_\d+$/.test(u.id));
        }
        state.thirdWaveLaunched = false;
        state.thirdWaveDecided = false;
        state.endTurn = FULL_TURNS;
      }
      // 未実施（未決定・実施しない決定）の間は第3波中隊が存在しない。
      // 改竄セーブで残ると表示・命令・攻撃ができ、決定後にIDが重複して
      // 次回ロードでセーブが破棄されるため、未実施なら除去する。
      // 実施済みでも採番（1〜9）・役割（艦爆・水平・制空）を生成仕様へ寄せる
      // （監査2026-12-31 項目18・19）
      if (!state.thirdWaveLaunched) {
        state.units = state.units.filter((u) => !/^jp_w3_\d+$/.test(u.id));
      } else {
        state.units = state.units.filter((u) => {
          const m = /^jp_w3_(\d+)$/.exec(u.id);
          if (!m) return true;
          const idx = Number(m[1]);
          if (idx < 1 || idx > 9
            || !['dive', 'level', 'fighter'].includes(u.role)) return false;
          u.wave = 3;
          return true;
        });
        if (!state.units.some((u) => /^jp_w3_\d+$/.test(u.id))) {
          state.thirdWaveLaunched = false;
          state.thirdWaveDecided = false;
          state.endTurn = FULL_TURNS;
          if (state.turn > state.endTurn) state.turn = state.endTurn;
        }
      }
      // 混雑カウントは解決済みターンの記録だけを残す。現在・未来ターンの
      // 改竄値や文字列が残ると混雑が NaN・下限張り付きになる（監査2026-12-31）
      {
        const ac = state.attackCounts;
        const byTarget = ac && ac.byTarget && typeof ac.byTarget === 'object'
          && !Array.isArray(ac.byTarget) ? ac.byTarget : null;
        if (!ac || typeof ac !== 'object' || Array.isArray(ac) || !byTarget
          || !Number.isFinite(ac.turn) || Math.floor(ac.turn) >= state.turn
          || !Number.isFinite(ac.total)) {
          state.attackCounts = null;
        } else {
          const knownTargets = new Set([
            ...template.ships.filter((x) => !x.nonTarget).map((x) => x.id),
            ...template.airfields.map((x) => x.id),
            ...template.facilities.map((x) => x.id)]);
          const clean = {};
          for (const [id, v] of Object.entries(byTarget)) {
            if (knownTargets.has(id) && Number.isFinite(v) && v > 0) {
              clean[id] = clamp(Math.floor(v), 0, state.units.length);
            }
          }
          state.attackCounts = { turn: Math.floor(ac.turn),
            total: clamp(Math.floor(ac.total), 0, state.units.length),
            byTarget: clean };
        }
      }
      state.prologueTurn = clamp(Math.floor(state.prologueTurn) || 1, 1, MIDGET_TURNS + 1);
      // 独自イベントの発火済み記録。旧セーブ（eventsなし）だけでなく、
      // 改竄・破損で空・欠落・falsy・未来イベント先行になっていても、
      // 局面から発火済みであるべき集合へ寄せて再発火・発火抑制を防ぐ
      // （ログへの遡及追加はしない。監査2026-12-30）
      // 知事宣言は第3波進入後か、第3波未実施の終了後（エピローグ）で
      // 発火済みであるべきものとして扱う（通常終了は第27ターンで、
      // 最低ターン28には届かないため個別に判定する）
      // 局面と矛盾する終了扱いは戻す（早期finishedで知事宣言等が
      // 永久に発火抑制されるのを防ぐ。監査2026-12-30）
      state.finished = state.finished === true && state.phase === 'air'
        && state.turn >= state.endTurn;
      // 時刻は局面・ターンから再導出してからイベント・ログの正規化へ使う。
      // 改竄した state.clock の任意文面がフォールバックでバナー時計・
      // 作戦の記録へ残らない形にする（監査2026-12-31 項目18・19）
      state.clock = state.finished
        ? (state.endTurn >= WAVE3_ENTRY_TURN ? '13:30' : '10:00')
        : state.phase === 'midget'
          ? clockForPrologueTurn(state.prologueTurn) : clockForTurn(state.turn);
      // 米軍警報電文（第3ターン）が発火済みであるべき局面では、警報も
      // 成立済みに寄せる（発火済み推定で安全側接続が迂回されるのを防ぐ）
      if (state.phase === 'air' && state.turn >= 3
        && (state.alertTurn == null || state.alertTurn > state.turn)) {
        state.alertTurn = 3;
      }
      const governorDue = state.phase === 'air' && (
        (state.thirdWaveLaunched && state.turn >= WAVE3_ENTRY_TURN)
        || (state.finished === true && !state.thirdWaveLaunched
          && state.turn >= FULL_TURNS));
      // 到着イベントはターンで発火済みを推定する。条件イベント（ハレイワ発進・
      // モナハン・酒巻）は局面の証拠がある場合だけ発火済みとして扱い、
      // ターンだけで先行記録にしない（発火抑制防止）
      const haleiwaRaw = (state.airfields || []).find((a) => a && a.id === 'haleiwa');
      const conditionalEvidence = {
        // ハレイワ発進イベントは第7ターンの解決中（発進直後）に発火するため、
        // 第7ターン開始時点のセーブでは発進済みでも未発火として扱い、
        // 本文・バナーが出るようにする（到着イベントと同種の条件）
        haleiwa_scramble: state.turn > 7 && Boolean(haleiwaRaw)
          && Number.isFinite(haleiwaRaw.scrambled) && haleiwaRaw.scrambled > 0,
        monaghan_ram: Boolean(state.events && state.events.monaghan_ram)
          && state.turn >= MONAGHAN_TURN
          && (state.midgets || []).some((m) => m && m.status === 'sunk'
            && m.enteredHarbor === true
            && Number.isFinite(m.lat) && m.lat >= 21.315),
        sakamaki_capture: state.finished === true
          && (state.midgets || []).some((m) => m && m.mother === '伊24'
            && m.status === 'stranded' && !m.jumpStranded)
      };
      // 到着イベントはターン進行中に解決されるため、解決ターン開始時点の
      // セーブ（未解決）を発火済みと推定しない。保存記録がある場合と
      // 解決ターンを過ぎている場合だけ発火済みとする（監査2026-12-30）
      const arrivalEvidence = (id) => Boolean(state.events && state.events[id])
        || (id === 'b17_arrival' && state.b17Arrival
          && typeof state.b17Arrival === 'object' && !Array.isArray(state.b17Arrival));
      const dueSignalIds = state.phase === 'air'
        ? Object.keys(SIGNAL_EVENTS)
          .filter((id) => {
            if (id === 'governor_declaration') return governorDue;
            if (Object.hasOwn(conditionalEvidence, id)) return conditionalEvidence[id];
            if (Object.hasOwn(ARRIVAL_EVENT_TURNS, id)) {
              return state.turn > ARRIVAL_EVENT_TURNS[id] || arrivalEvidence(id);
            }
            return state.turn >= SIGNAL_EVENT_MIN_TURN[id];
          })
        : [];
      {
        const savedEvents = state.events && typeof state.events === 'object'
          && !Array.isArray(state.events) ? state.events : {};
        const alertTurnForTitle = state.alertTurn == null ? null
          : clamp(Math.floor(state.alertTurn), -6, state.endTurn);
        const normalized = {};
        for (const id of dueSignalIds) {
          let title = SIGNAL_EVENTS[id].title;
          if (id === 'tora_signal') {
            const savedTitle = savedEvents[id] && savedEvents[id].title;
            title = ['トラ・トラ・トラ', '奇襲ならず'].includes(savedTitle)
              ? savedTitle
              : alertTurnForTitle != null && alertTurnForTitle <= 1
                ? '奇襲ならず' : SIGNAL_EVENTS[id].title;
          }
          const savedClock = savedEvents[id] && savedEvents[id].clock;
          normalized[id] = {
            clock: id === 'monaghan_ram'
              && /^\d{2}:\d{2}頃?$/.test(savedClock || '')
              ? savedClock : SIGNAL_EVENTS[id].clock,
            title
          };
        }
        // 到着イベントの結果記録。旧セーブ（記録なし）で発火時期を過ぎている
        // 場合は発火済みとして扱い、駐機への遡及追加はしない（再発火防止）
        const clampCount = (v, cap) => clamp(Math.floor(v) || 0, 0, cap);
        if (state.b17Arrival && typeof state.b17Arrival === 'object'
          && !Array.isArray(state.b17Arrival)) {
          const damaged = clampCount(state.b17Arrival.damaged, B17_COUNT);
          const delayedPending = Math.min(damaged,
            clampCount(state.b17Arrival.delayedPending, B17_COUNT));
          state.b17Arrival = {
            damaged, delayedPending,
            landed: Math.min(clampCount(state.b17Arrival.landed, B17_COUNT),
              B17_COUNT - delayedPending)
          };
        } else {
          state.b17Arrival = dueSignalIds.includes('b17_arrival')
            ? { damaged: 0, delayedPending: 0, landed: 0 } : null;
        }
        if (state.sbdArrival && typeof state.sbdArrival === 'object'
          && !Array.isArray(state.sbdArrival)) {
          const lostFriendly = clampCount(state.sbdArrival.lostFriendly, 18);
          const lostJapanese = Math.min(
            clampCount(state.sbdArrival.lostJapanese, 18), 18 - lostFriendly);
          const arrived = Math.min(clampCount(state.sbdArrival.arrived, 18),
            18 - lostFriendly - lostJapanese);
          state.sbdArrival = {
            arrived, lostFriendly, lostJapanese,
            damaged: Math.min(clampCount(state.sbdArrival.damaged, 18), arrived)
          };
        } else {
          state.sbdArrival = dueSignalIds.some((id) => id.startsWith('sbd_arrival'))
            ? { arrived: 0, lostFriendly: 0, lostJapanese: 0, damaged: 0 } : null;
        }
        // 条件発火の被害イベントは、艦の状態に発火の証拠がある場合だけ
        // 発火済みとして残す（先行記録による発火抑制と再発火の両方を防ぐ）
        const shipById = new Map((state.ships || []).map((s) => [s && s.id, s]));
        // 証拠判定は艦状態・累計の正規化前でも成り立つよう、損傷値と
        // 関係艦の有限な累計だけを見る（無関係艦・文字列累計の改竄対策）
        const deadStatus = (id) => {
          const s = shipById.get(id);
          return Boolean(s) && (['sunk', 'capsized', 'disabled'].includes(s.status)
            || (Number.isFinite(s.damage) && s.damage >= s.sinkThreshold));
        };
        const capsizeEvidence = (id) => {
          const s = shipById.get(id);
          return Boolean(s) && s.status === 'capsized'
            && Number.isFinite(s.torpedoHits)
            && s.torpedoHits >= CAPSIZE_TORPEDO_HITS[id];
        };
        const cumulativeEvidence = (ids, key) => ids.some((id) => {
          const v = shipById.get(id)?.[key];
          return Number.isFinite(v) && v > 0;
        });
        const damageEvidence = {
          arizona_magazine: deadStatus('arizona'),
          shaw_explosion: deadStatus('shaw'),
          oklahoma_capsize: capsizeEvidence('oklahoma'),
          utah_capsize: capsizeEvidence('utah'),
          oil_fire_spread: cumulativeEvidence(
            ['california', 'maryland', 'oklahoma', 'tennessee', 'west_virginia',
              'arizona', 'vestal', 'nevada'],
            'oilFireDamage'),
          drydock_fire_spread: cumulativeEvidence(
            ['pennsylvania', 'cassin', 'downes'], 'drydockFireDamage'),
          neosho_fire: deadStatus('neosho') && (cumulativeEvidence(
            ['california', 'maryland', 'oklahoma'], 'neoshoFireDamage')
            || (Number.isFinite(shipById.get('neosho')?.fire)
              && shipById.get('neosho').fire >= 80)),
          // 発火時にオグララ側へ必ず印（累計1）が付くため、証拠はその印
          // だけに限る。ヘレナ側の継続累計や火災値だけでは、オグララ無傷
          // でも偽造イベントが残って継続被害・照準悪化・再発火抑制が
          // 付いてしまう（監査2027-01-03）
          oglala_oil_fire: Number.isFinite(
            shipById.get('oglala')?.oglalaOilFireDamage)
            && shipById.get('oglala').oglalaOilFireDamage >= 1,
          // ローリー転覆寸前・転覆の証拠は印＋魚雷命中＋魚雷1本分の損傷
          // （転覆は転覆状態と沈没閾値以上の損傷も）。印と命中数だけでは
          // 損傷0でも残ってしまうため、到達不能な状態の偽造を落とす
          // （2027-01-03監査）
          raleigh_near_capsize: Number.isFinite(
            shipById.get('raleigh')?.raleighNearCapsize)
            && shipById.get('raleigh').raleighNearCapsize >= 1
            && Number.isFinite(shipById.get('raleigh')?.torpedoHits)
            && shipById.get('raleigh').torpedoHits >= 1
            && Number.isFinite(shipById.get('raleigh')?.damage)
            && shipById.get('raleigh').damage
              >= RALEIGH_NEAR_CAPSIZE_MIN_DAMAGE,
          raleigh_capsize: Number.isFinite(
            shipById.get('raleigh')?.raleighNearCapsize)
            && shipById.get('raleigh').raleighNearCapsize >= 2
            && Number.isFinite(shipById.get('raleigh')?.torpedoHits)
            && shipById.get('raleigh').torpedoHits >= 1
            && shipById.get('raleigh').status === 'capsized'
            && Number.isFinite(shipById.get('raleigh')?.damage)
            && shipById.get('raleigh').damage
              >= shipById.get('raleigh').sinkThreshold,
          // パイロ船倉誘爆の証拠は印＋爆弾命中＋沈没・大破状態＋火災80以上。
          // 爆発前の予定だけ・命中なしの偽造では残さない（2027-01-03監査）
          pyro_magazine: Number.isFinite(
            shipById.get('pyro')?.pyroMagazineDamage)
            && shipById.get('pyro').pyroMagazineDamage >= 1
            && Number.isFinite(shipById.get('pyro')?.bombHits)
            && shipById.get('pyro').bombHits >= 1
            && deadStatus('pyro')
            && Number.isFinite(shipById.get('pyro')?.fire)
            && shipById.get('pyro').fire >= 80,
          // キャスター誘爆の証拠は印＋爆弾命中＋沈没・大破状態＋火災80以上
          // ＋攻撃開始直後（第3・4ターン）の発火時刻。印だけ・命中なし・
          // ライター移動後の時刻の偽造イベントは残さない（2027-01-03監査）
          castor_lighter_explosion: state.phase === 'air'
            && state.turn >= ATTACK_START_TURN
            && ['07:55', '08:00'].includes(
              savedEvents.castor_lighter_explosion?.clock)
            && Number.isFinite(
            shipById.get('castor')?.castorLighterDamage)
            && shipById.get('castor').castorLighterDamage >= 1
            && Number.isFinite(shipById.get('castor')?.bombHits)
            && shipById.get('castor').bombHits >= 1
            && deadStatus('castor')
            && Number.isFinite(shipById.get('castor')?.fire)
            && shipById.get('castor').fire >= 80,
          // カーティス火災の証拠は印＋魚雷・爆弾命中＋母艦機能喪失級の
          // 損傷下限。火災は消火で下がるため証拠にせず、印と命中だけの
          // 偽造やメデューサ側の累計だけの偽造も残さない（損傷は
          // シナリオ内で回復しないため下限は発火後も保たれる）
          curtiss_avgas_fire: Number.isFinite(
            shipById.get('curtiss')?.curtissAvGasFireDamage)
            && shipById.get('curtiss').curtissAvGasFireDamage >= 1
            && Number.isFinite(shipById.get('curtiss')?.damage)
            && shipById.get('curtiss').damage >= CURTISS_AVGAS_FIRE_DAMAGE_FLOOR
            && ((Number.isFinite(shipById.get('curtiss')?.bombHits)
              && shipById.get('curtiss').bombHits >= 1)
              || (Number.isFinite(shipById.get('curtiss')?.torpedoHits)
                && shipById.get('curtiss').torpedoHits >= 1)),
          // ドビン火災の証拠は印＋爆弾命中＋母艦機能喪失級の損傷下限。
          // 火災は消火で下がるため証拠にせず、印と命中だけの偽造や
          // 入れ子駆逐艦側の累計だけの偽造も残さない（損傷はシナリオ内で
          // 回復しないため下限は発火後も保たれる）
          dobbin_storage_fire: Number.isFinite(
            shipById.get('dobbin')?.dobbinStorageFireDamage)
            && shipById.get('dobbin').dobbinStorageFireDamage >= 1
            && Number.isFinite(shipById.get('dobbin')?.bombHits)
            && shipById.get('dobbin').bombHits >= 1
            && Number.isFinite(shipById.get('dobbin')?.damage)
            && shipById.get('dobbin').damage >= DOBBIN_STORAGE_FIRE_DAMAGE_FLOOR,
          neosho_departure: Boolean(shipById.get('neosho'))
            && shipById.get('neosho').status === 'escaped'
            && state.turn >= NEOSHO_DEPARTURE_TURN
        };
        // 大火災と離岸は両立しない（大火災時は係留位置で燃え続ける）
        if (damageEvidence.neosho_fire) damageEvidence.neosho_departure = false;
        for (const id of Object.keys(DAMAGE_EVENTS)) {
          if (savedEvents[id] && damageEvidence[id]) {
            const rawClock = savedEvents[id].clock;
            const clockMinute = /^(\d{2}):(\d{2})$/.test(rawClock || '')
              ? Number(rawClock.slice(0, 2)) * 60 + Number(rawClock.slice(3)) : null;
            const clock = clockMinute != null
              && clockMinute >= 6 * 60 && clockMinute <= 13 * 60 + 30
              ? rawClock : state.clock;
            normalized[id] = { clock, title: DAMAGE_EVENTS[id].title };
          }
        }
        state.events = normalized;
      }
      state.reportScore = clamp(state.reportScore, 0, 999);
      if (!Number.isFinite(state.seed)) state.seed = 19411207;
      state.rngState = (Number.isFinite(state.rngState) ? state.rngState : state.seed) >>> 0;
      state.alertTurn = state.alertTurn == null ? null
        : clamp(Math.floor(state.alertTurn), -6, state.endTurn);
      // 警報の根拠（事前警報時刻・警告分岐）がない早すぎる警報成立は落とす
      if (state.alertTurn != null && state.alertTurn < ATTACK_START_TURN
        && state.warningBranch === 'historical'
        && !Number.isFinite(state.preAlertMinute)) state.alertTurn = null;
      state.preAlertMinute = Number.isFinite(state.preAlertMinute) ? state.preAlertMinute : null;
      if (!state.stats || typeof state.stats !== 'object') state.stats = {};
      const statsCaps = { torpedoLaunched: 50, torpedoHits: 50, bombHits: 400,
        japaneseLost: 350, japaneseDamaged: 350,
        crashAttacks: CRASH_ATTACK.maxPerRun, midgetDetected: 99,
        midgetSunk: 5, midgetEntered: 5, midgetTorpedoLaunched: 10,
        midgetTorpedoHits: 10 };
      for (const key of Object.keys(template.stats)) {
        state.stats[key] = clamp(state.stats[key], 0, statsCaps[key] || 999);
      }
      if (!Array.isArray(state.log)) state.log = [];
      state.log = state.log.filter((e) => e && typeof e === 'object');
      // 項目16以前の旧飛行場名で生成されたログは新名へ寄せて残す
      // （墜落・ハレイワ発進ログが完全一致検証で消えない形。監査2026-12-31）
      for (const e of state.log) {
        if (typeof e.message !== 'string') continue;
        e.message = e.message
          .replaceAll('ヒッカム飛行場', 'ヒッカム陸軍飛行場')
          .replaceAll('ホイーラー飛行場', 'ホイーラー陸軍飛行場')
          .replaceAll('ベローズ補助飛行場', 'ベローズ陸軍補助飛行場')
          .replaceAll('ハレイワ補助飛行場', 'ハレイワ陸軍補助飛行場');
        // 到着イベントの旧文面（正確な損傷・喪失・着陸機数入り）は
        // 定性文面へ寄せて残す（右パネル統一監査2026-12-31）
        if (e.eventId === 'b17_arrival') {
          e.message = e.message.replace(
            /味方と分からない米軍対空砲火を浴びて\d+機が損傷し、着陸が遅れている。撃墜された機はない$/,
            '味方と分からない米軍対空砲火を浴びて一部が損傷し、着陸が遅れている。撃墜された機はない');
        } else if (e.type === 'b17_delayed_landing') {
          e.message = e.message.replace(
            /^損傷して着陸が遅れていたB-17 \d+機もヒッカムへ着陸した$/,
            '損傷して着陸が遅れていたB-17もヒッカムへ着陸した');
        } else if (typeof e.eventId === 'string'
          && e.eventId.startsWith('sbd_arrival')) {
          e.message = e.message
            .replace(/日本軍機に\d+機が撃墜された/, '日本軍機に撃墜された機もある')
            .replace(/味方と分からない米軍対空砲火の誤射で\d+機が失われた/,
              '味方と分からない米軍対空砲火の誤射で失われた機もある')
            .replace(/\d+機が着陸した（うち\d+機は損傷）$/,
              '残りはフォード島へ着陸した（損傷した機も含む）')
            .replace(/0機が着陸した$/, '着陸できた機はなかった')
            .replace(/[1-9]\d*機が着陸した$/, '残りはフォード島へ着陸した');
        }
      }
      // 振り替え・掃射の報告フィールドを正規化する（改竄セーブで
      // 掃射99回目や任意の目標名が表示されないよう。監査2026-12-31）
      {
        const targetNameById = new Map([
          ...template.ships.filter((x) => !x.nonTarget), ...template.facilities]
          .map((x) => [x.id, x.name]));
        // 定型3種は `.+` の緩い照合だと任意文面・任意数値を差し込めるため、
        // 実在する中隊・目標から生成可能な文面の完全一致だけを受け付ける
        // （右パネル統一監査2026-12-31）
        const exactLogMessages = (e) => {
          const templateUnit = template.units.find((u) => u.id === e.unitId);
          const stateUnit = state.units.find((u) => u && u.id === e.unitId);
          const who = templateUnit
            ? `第${templateUnit.wave}波 ${templateUnit.carrier} ${templateUnit.roleName}`
            : stateUnit && stateUnit.wave === 3 && ROLE_INFO[stateUnit.role]
              ? `第3波 機動部隊 ${ROLE_INFO[stateUnit.role].name}` : null;
          const targetName = new Map([
            ...template.ships.filter((x) => !x.nonTarget),
            ...template.airfields,
            ...template.facilities].map((x) => [x.id, x.name])).get(e.targetId);
          if (!who || !targetName) return [];
          if (e.type === 'target_already_disabled') {
            return ['沈没', '転覆', '使用不能', '離脱済み'].map((status) =>
              `${who}は、目標の${targetName}が既に${status}のため攻撃せず帰還した（弾薬は空費）`);
          }
          const pass = Math.floor(e.strafePasses);
          if (!(pass >= 1 && pass <= STRAFE_MAX_PASSES)) return [];
          if (e.type === 'strafe_ended') {
            return [`${who}は、${targetName}の駐機が尽きたため機銃掃射${pass}回で打ち切って帰還した`];
          }
          if (e.type === 'strafe_aborted') {
            return [`${who}は機銃掃射${pass}回で中止し、帰還に入った`];
          }
          return [];
        };
        state.log = state.log.filter((e) => {
          if (['target_already_disabled', 'strafe_ended', 'strafe_aborted']
            .includes(e.type)
            && !exactLogMessages(e).includes(e.message)) return false;
          if (e.strafePass != null) {
            const pass = Math.floor(e.strafePass);
            if (pass >= 1 && pass <= STRAFE_MAX_PASSES) {
              e.strafePass = pass; e.strafeMaxPasses = STRAFE_MAX_PASSES;
            } else { delete e.strafePass; delete e.strafeMaxPasses; }
          }
          if (e.strafePasses != null) e.strafePasses = strafePassesOf(e);
          if (e.retargetedFromId != null) {
            if (targetNameById.has(e.retargetedFromId)
              && ['沈没', '転覆', '使用不能', '離脱済み'].includes(e.retargetedFromStatus)) {
              e.retargetedFromName = targetNameById.get(e.retargetedFromId);
            } else {
              delete e.retargetedFromId; delete e.retargetedFromName;
              delete e.retargetedFromStatus;
            }
          }
          return true;
        });
      }
      // 損傷機の墜落ログを正規化する（最大2件・観測事実の文面・実在する
      // 中隊と目標・機種の整合）。発生件数はログ件数と突き合わせ、
      // セーブ往復で上限を超えて再発火しない形にする
      {
        const unitById = new Map(state.units.map((u) => [u.id, u]));
        const targetKindById = new Map([
          ...template.ships.filter((x) => !x.nonTarget)
            .map((x) => [x.id, 'mooring']),
          ...template.airfields.filter((x) => !x.offMap)
            .map((x) => [x.id, 'airfield']),
          ...template.facilities.map((x) => [x.id, 'facility'])
        ]);
        const targetNameById = new Map([...template.ships,
          ...template.airfields, ...template.facilities]
          .map((x) => [x.id, x.name]));
        const templateUnitById = new Map(template.units.map((u) => [u.id, u]));
        let crashSeen = 0;
        const crashKeys = new Set();
        state.log = state.log.filter((e) => {
          if (e.type !== 'crash_attack') return true;
          const unit = unitById.get(e.unitId);
          // 機種は役割から決まる正本で判定する（改竄された aircraftKey を
          // そのまま信じない。艦爆中隊が零戦の形になる等の不整合防止）
          const templateUnit = templateUnitById.get(e.unitId) || unit || {};
          const role = templateUnit.role;
          const expectedKey = role === 'fighter' ? 'zero_21'
            : role === 'dive' ? 'val_11'
              : ['torpedo', 'level'].includes(role) ? 'kate_12' : null;
          const profile = expectedKey && CRASH_ATTACK.aircraft[expectedKey];
          // 文面は生成可能な定型文の完全一致だけを受け付ける（後半へ
          // 任意文面を差し込む改竄を落とす。監査2026-12-31）
          const targetName = targetNameById.get(e.targetId);
          const head = profile && targetName
            ? `被弾した${profile.name}1機が${targetName}` : '';
          const suffixes = e.targetKind === 'mooring'
            ? ['へ墜落し、甲板で炎上した', 'へ墜落し、甲板で炎上した、艦は沈没した',
              'へ墜落し、甲板で炎上した、艦は転覆した',
              'へ墜落し、甲板で炎上した、艦は使用不能になった']
            : e.targetKind === 'airfield'
              ? ['の駐機列へ墜落し、周囲が炎上した',
                'へ墜落し、滑走路付近で炎上した']
              : e.targetKind === 'facility'
                ? ['へ墜落し、局所的に炎上した',
                  'へ墜落し、局所的に炎上した、施設は使用不能になった',
                  ...(e.targetId === 'oil_storage'
                    ? ['へ墜落し、タンク1基が炎上した',
                      'へ墜落し、タンク1基が炎上した、施設は使用不能になった']
                    : [])]
                : [];
          const messageOk = Boolean(head)
            && suffixes.some((s) => e.message === head + s);
          // 兵装で狙えない対象種別（雷撃隊・第1波水平爆撃隊の飛行場等）と
          // 同一事象の重複は落とす
          const loadout = LOADOUTS[fixedLoadoutFor(templateUnit.wave, role)];
          const templateShip = template.ships.find((x) => x.id === e.targetId);
          const kindOk = Boolean(loadout)
            && loadout.targetKinds.includes(e.targetKind)
            && (fixedLoadoutFor(templateUnit.wave, role) !== 'torpedo'
              || Boolean(templateShip && templateShip.torpedoReachable))
            // 第3波中隊は艦爆・水平・戦闘機だけ（改竄した雷撃隊等を落とす）
            && (templateUnit.wave !== 3
              || ['dive', 'level', 'fighter'].includes(role));
          const turn = clamp(Math.floor(e.turn) || 1, 1, state.endTurn);
          // 現在ターンより未来・攻撃可能時期の外の墜落は落とす
          const [winStart, winEnd] = attackWindow(templateUnit.wave);
          const turnOk = turn <= state.turn && turn >= winStart && turn <= winEnd;
          const dupKey = `${e.unitId}|${turn}`;
          const unitKey = `unit|${e.unitId}`;
          if (!unit || !profile || crashSeen >= CRASH_ATTACK.maxPerRun
            || targetKindById.get(e.targetId) !== e.targetKind
            || e.aircraftKey !== expectedKey || !messageOk || !kindOk || !turnOk
            || crashKeys.has(dupKey)
            || (role !== 'fighter' && crashKeys.has(unitKey))) {
            return false;
          }
          crashSeen++;
          crashKeys.add(dupKey);
          crashKeys.add(unitKey);
          e.title = '被弾機の墜落';
          e.turn = turn;
          // 時刻はターンから再導出する（任意時刻で演出を再表示させない）
          e.clock = clockForTurn(turn);
          return true;
        });
        state.stats.crashAttacks = clamp(
          Math.max(state.stats.crashAttacks || 0, crashSeen),
          0, CRASH_ATTACK.maxPerRun);
      }
      // 信号・被害イベントのログは上限切り捨てから守る（改竄重複で
      // 本物が押し出されるのを防ぐ）
      if (state.log.length > 300) {
        const eventLogs = state.log.filter((e) => e.type === 'signal_event'
          || e.type === 'damage_event' || e.type === 'crash_attack');
        const others = state.log.filter((e) => e.type !== 'signal_event'
          && e.type !== 'damage_event' && e.type !== 'crash_attack');
        const kept = new Set([...eventLogs,
          ...others.slice(-Math.max(0, 300 - eventLogs.length))]);
        state.log = state.log.filter((e) => kept.has(e));
      }
      // 信号イベントのログは eventId ごとに先頭1件だけ残し、まだ発火時期で
      // ないもの・未知IDは落とす（改竄ログの重複表示防止。監査2026-12-30）
      {
        const seenSignalIds = new Set();
        // 改竄文面は正規文面の冒頭と一致しないものとして落とし、
        // 後ろにある本物のログが残るようにする
        // 文面は生成可能な定型文の完全一致だけを受け付ける（接頭辞だけ
        // 正規で後半へ任意文面を差し込む改竄を落とす。監査2026-12-31）
        const READY_NAMES = '(平時配置|奇襲直後|砲員配置中|部分戦闘配置|戦闘配置完了)';
        const messagePatterns = {
          kgmb: new RegExp('^ホノルルのKGMB等は(警報下でも)?通常放送を続けている。'
            + '淵田隊長は戦後、放送の方位で針路を確認したと述べている'
            + '（第1波の攻撃精度\\+2%）。(通常放送が続くこと自体、米軍が気づいていない傍証でもある)?$'),
          to_signal: /^淵田隊長が「ト・ト・ト」（全隊突撃せよ）を発信。第1波、突撃開始$/,
          tora_signal: new RegExp('^(「トラ・トラ・トラ」——奇襲に成功せり。米軍即応度は「'
            + READY_NAMES + '」のままで、攻撃開始が迫っている'
            + '|米軍は既に警戒態勢にある（即応度「' + READY_NAMES + '」）。'
            + '「トラ・トラ・トラ」（奇襲成功）の信号は送られなかった)$'),
          air_raid_message: /^フォード島から米軍警報電文「AIR RAID, PEARL HARBOR\. THIS IS NO DRILL\.」（真珠湾空襲さる。演習にあらず）が発信された。米軍即応度は時間とともに段階的に上がっていく$/,
          emergency_broadcast: new RegExp('^ホノルルのKGMB等が通常番組を中断し、緊急放送を開始した。'
            + '「全軍人は直ちに帰隊せよ。市民は道路に出ず、電話を使わず、屋内にとどまれ」。'
            + '帰隊した兵員で砲員配置が進み、米軍即応度は「' + READY_NAMES
            + '」から段階的に上がっていく$'),
          governor_declaration: /^(ポインデクスター知事がラジオで緊急事態を宣言し、11:30に防衛期間を布告して準州防衛隊の動員を命じた。第3波の到着前に米軍の警戒は一段上がっている（第3波への対空による損失・損傷\+5%）。同日午後には戒厳令が布告され、軍政へ移行する|その後、ポインデクスター知事はラジオで緊急事態を宣言し、11:30に防衛期間を布告した。同日午後には戒厳令が布告され、ハワイは軍政下に入った)$/,
          sbd_arrival_early: /^エンタープライズから発進したSBD偵察機2機がフォード島へ到着しつつある。(日本軍機に撃墜された機もある。)?(味方と分からない米軍対空砲火の誤射で失われた機もある。)?(米軍対空砲火はまだ始まっておらず、誤射はなかった。)?(残りはフォード島へ着陸した(（損傷した機も含む）)?|着陸できた機はなかった)$/,
          sbd_arrival_main: /^エンタープライズから発進したSBD偵察機8機がフォード島へ到着しつつある。(日本軍機に撃墜された機もある。)?(味方と分からない米軍対空砲火の誤射で失われた機もある。)?(米軍対空砲火はまだ始まっておらず、誤射はなかった。)?(残りはフォード島へ着陸した(（損傷した機も含む）)?|着陸できた機はなかった)$/,
          sbd_arrival_late: /^エンタープライズから発進したSBD偵察機8機がフォード島へ到着しつつある。(日本軍機に撃墜された機もある。)?(味方と分からない米軍対空砲火の誤射で失われた機もある。)?(米軍対空砲火はまだ始まっておらず、誤射はなかった。)?(残りはフォード島へ着陸した(（損傷した機も含む）)?|着陸できた機はなかった)$/,
          b17_arrival: /^本土から飛来したB-17 12機が、弾薬も積まず丸腰のまま攻撃の最中にヒッカムへ着陸を試みている。(味方と分からない米軍対空砲火を浴びて一部が損傷し、着陸が遅れている。撃墜された機はない|米軍対空砲火を浴びながらも全機が着陸した)$/,
          haleiwa_scramble: /^ハレイワ陸軍補助飛行場から(テイラー少尉とウェルチ少尉らがP-40で|P-40が)発進した。迎撃に加わっている$/,
          monaghan_ram: /^真珠湾内へ侵入していた甲標的[1-5]へ駆逐艦モナハンが体当たりし、爆雷攻撃で撃沈した$/,
          sakamaki_capture: /^座礁した甲標的の乗員、酒巻和男少尉はオアフ島東岸で米軍の捕虜となった。米軍にとって最初の捕虜である$/,
          arizona_magazine: /^徹甲爆弾がアリゾナの前部弾薬庫を誘爆させ、大爆発とともに沈没した。?(横付けの工作艦ヴェスタルにも火災が移っている)?$/,
          shaw_explosion: /^浮きドック内の駆逐艦ショーが火災から前部弾薬庫を爆発させ、艦首を吹き飛ばして大破した。浮きドック(と近傍艦にも|にも)破片の被害が出ている$/,
          oklahoma_capsize: /^オクラホマは魚雷5本を受けて転覆した$/,
          utah_capsize: /^ユタは魚雷2本を受けて転覆した$/,
          oil_fire_spread: /^.+から流出した重油が海面で燃え、.+へ火災が移りつつある。煙で照準も悪くなっている$/,
          drydock_fire_spread: /^乾ドック内の(カシン|ダウンズ|カシン・ダウンズ|ダウンズ・カシン)から、同ドックの艦艇へ火災が移りつつある$/,
          neosho_fire: /^給油艦ネオショーは航空機ガソリンを荷揚げした直後でほぼ空だったが、空タンク内のガソリン蒸気と配管に引火して大火災となり、大破・炎上した。(炎と煙が隣のカリフォルニアへ迫り、火災が移りつつある|炎と煙がバトルシップ・ロウを覆っている)$/,
          neosho_departure: /^給油艦ネオショーは火災の危険を避け、メリーランドの出港路も空けるため、命令を待たず係留索を切って離岸し、メリーポイントへ向かった$/,
          // オグララ大火災の定型文（欠落しているとセーブ往復で記録本文が
          // 消える。監査2027-01-03）
          oglala_oil_fire: /^直接命中を受けたオグララは、ほぼ満載だった自艦用燃料に引火して重油が海面へ広がり、大火災となった。(炎と煙が横付けのヘレナへ迫り、火災が移りつつある|炎と煙が1010埠頭を覆っている)$/,
          raleigh_near_capsize: /^魚雷を受けた軽巡ローリーは大きく傾斜し、転覆寸前となった。注水と上部重量物の投棄で持ちこたえているが、復原性は極めて不安定である$/,
          raleigh_capsize: /^転覆寸前だった軽巡ローリーは、追加の命中で復原性を失い、浅い係留地で横転して着底した$/,
          pyro_magazine: /^火災が弾薬艦パイロの船倉へ及び、遅れて大爆発を起こした。パイロは大火災のまま沈没した$/,
          castor_lighter_explosion: /^ライターが横付けされたままの攻撃開始直後に直接命中を受けた補給艦キャスターは、横付けの爆雷ライターへ引火して大爆発を起こし、大火災のまま沈没した$/,
          curtiss_avgas_fire: /^直接命中を受けた水上機母艦カーティスは航空ガソリン系統へ引火して大火災となり、母艦機能を失った。(炎と煙が近傍の工作艦メデューサへ迫り、火災が移りつつある|炎と煙がパールシティ沖を覆っている)$/,
          dobbin_storage_fire: /^直接命中を受けた駆逐艦母艦ドビンは、魚雷・弾薬の保管区画へ火災が及んで大火災となり、母艦機能を失った。(炎と煙が横付けの駆逐艦群へ迫り、破片と火災の被害が広がりつつある|炎と煙がフォード島北東の係留地を覆っている)$/
        };
        const oilPairNames = new Set();
        for (const ship of template.ships) {
          if (ship.pairId) {
            const mate = template.ships.find((x) => x.id === ship.pairId);
            if (mate) oilPairNames.add(`${ship.name}から流出した重油が海面で燃え、${mate.name}へ火災が移りつつある。煙で照準も悪くなっている`);
          }
        }
        for (const [srcId, neighbors] of Object.entries(OIL_FIRE_NEIGHBORS)) {
          const src = template.ships.find((x) => x.id === srcId);
          for (const nbId of neighbors) {
            const nb = template.ships.find((x) => x.id === nbId);
            if (src && nb) oilPairNames.add(`${src.name}から流出した重油が海面で燃え、${nb.name}へ火災が移りつつある。煙で照準も悪くなっている`);
          }
        }
        const messageOk = (e) => typeof e.message === 'string'
          && e.message.length <= 240
          && (e.eventId === 'oil_fire_spread'
            ? oilPairNames.has(e.message)
            : Boolean(messagePatterns[e.eventId])
              && messagePatterns[e.eventId].test(e.message));
        state.log = state.log.filter((e) => {
          if (e.type === 'damage_event') {
            // 被害イベントのログも eventId ごとに1件へ寄せ、発火済み記録の
            // ないもの（先行・改竄）は落とす
            if (!state.events[e.eventId] || seenSignalIds.has(e.eventId)
              || !messageOk(e)) return false;
            seenSignalIds.add(e.eventId);
            e.title = DAMAGE_EVENTS[e.eventId].title;
            // ログ時刻はイベント記録の時刻へ常に同期する（書式だけ合う
            // 99:99等の改竄時刻を作戦の記録へ出さない。監査2027-01-03）
            e.clock = state.events[e.eventId].clock;
            return true;
          }
          // ログ専用イベント（警報・第3波決定等）は局面証拠と矛盾する
          // もの・文面が正規でないもの・重複を落とす（監査2026-12-31）
          if (Object.hasOwn(TIMELINE_LOG_TITLES, e.type)) {
            if (seenSignalIds.has(e.type)) return false;
            const timelinePatterns = {
              opana_warning: /^オパナ・レーダーの大編隊探知が正しく伝わり、米軍に一般警報が発令された$/,
              ward_warning: /^ウォード号の特殊潜航艇撃沈報告が即時処理され、米軍に一般警報が発令された$/,
              midget_alert: /^甲標的の発覚報告が蓄積し、米軍に一般警報が伝わり始めた$/,
              third_wave_launched: /^第3波([1-9]|[1-7]\d|8[01])機の発進を決定。帰還機を再武装し、13:00に到達して13:05から燃料タンク群・工廠等を攻撃する$/,
              third_wave_declined: /^第3波は実施しない。機動部隊は離脱を優先する（史実どおり）$/,
              third_wave_entry: /^再武装した第3波がオアフ島へ接近。米軍は戦闘配置を完了している$/,
              b17_delayed_landing: /^損傷して着陸が遅れていたB-17もヒッカムへ着陸した$/
            };
            if (typeof e.message !== 'string' || e.message.length > 240
              || !timelinePatterns[e.type].test(e.message)) return false;
            // 題名は正本へ寄せる（改竄titleをバナーへ出さない）
            e.title = TIMELINE_LOG_TITLES[e.type];
            const evidence = {
              opana_warning: state.warningBranch === 'opana'
                && state.warningTriggered
                && (state.phase === 'air' || state.prologueTurn >= 13),
              ward_warning: state.warningBranch === 'ward'
                && state.warningTriggered
                && (state.phase === 'air' || state.prologueTurn >= 15),
              // 甲標的発覚警報は addMidgetReport が preAlertMinute を立て、
              // 報告蓄積（reportScore10以上）を伴う場合だけ実績として残す
              // （warningTriggered はウォード・オパナ分岐専用のため、
              // 史実分岐の甲標的警報ログが往復で消えていた。警報実績の
              // ない改竄ログは落とす。2026-12-31全体再監査）
              midget_alert: Number.isFinite(state.preAlertMinute)
                && state.reportScore >= 10,
              third_wave_launched: Boolean(state.thirdWaveLaunched),
              third_wave_declined: Boolean(state.thirdWaveDecided)
                && !state.thirdWaveLaunched,
              third_wave_entry: Boolean(state.thirdWaveLaunched)
                && state.turn >= WAVE3_ENTRY_TURN,
              b17_delayed_landing: Boolean(state.b17Arrival)
                && state.b17Arrival.damaged > 0
                && state.turn >= B17_DELAYED_LANDING_TURN
            };
            if (!evidence[e.type]) return false;
            if (!/^\d{2}:\d{2}$/.test(e.clock || '')) e.clock = state.clock;
            seenSignalIds.add(e.type);
            return true;
          }
          if (e.type !== 'signal_event') return true;
          if (!dueSignalIds.includes(e.eventId) || seenSignalIds.has(e.eventId)
            || !messageOk(e)) return false;
          seenSignalIds.add(e.eventId);
          e.clock = state.events[e.eventId].clock;
          e.title = state.events[e.eventId].title;
          return true;
        });
      }
      // 汎用ログ（攻撃結果・甲標的・ネバダ・局面）の正規化。既知typeごとに
      // 許可フィールドだけを再構築し、任意文面・任意時刻・不明ID・正確な
      // 損傷値の偽造が戦況報告・通知へ出ない形にする（監査2026-12-31）
      {
        const validClock = (clock) => {
          const m = /^(\d{2}):(\d{2})$/.exec(clock || '');
          if (!m) return false;
          const minute = Number(m[1]) * 60 + Number(m[2]);
          return minute >= 6 * 60 && minute <= 13 * 60 + 30;
        };
        const unitIds = new Set(state.units.map((u) => u.id));
        const targetIds = new Set([
          ...template.ships.filter((x) => !x.nonTarget),
          ...template.airfields,
          ...template.facilities].map((x) => x.id));
        const shipNameById = new Map(template.ships
          .filter((x) => !x.nonTarget).map((x) => [x.id, x.name]));
        const midgetNameById = new Map(template.midgets.map((x) => [x.id, x.name]));
        const intIn = (v, lo, hi) => clamp(Math.floor(v) || 0, lo, hi);
        const rebuilt = [];
        // ネバダ事象・甲標的単発事象の重複と矛盾（座礁と離脱の併存等）を
        // 落とす。発覚だけは繰り返しを残す（監査2027-01-03）
        const seenIndividualLogs = new Set();
        for (const e of state.log) {
          if (['signal_event', 'damage_event', 'crash_attack',
            'target_already_disabled', 'strafe_ended', 'strafe_aborted'].includes(e.type)
            || Object.hasOwn(TIMELINE_LOG_TITLES, e.type)) {
            // 定型3種も時刻・IDを検証し、余分なフィールドを落とす
            if (['target_already_disabled', 'strafe_ended', 'strafe_aborted']
              .includes(e.type)) {
              if (!unitIds.has(e.unitId) || !targetIds.has(e.targetId)) continue;
              // 未来ターンの記録は未発生のため残さない（監査2026-12-31）
              if (Math.floor(e.turn) > state.turn) continue;
              const turn = intIn(e.turn, 1, state.endTurn);
              rebuilt.push({ type: e.type, turn, clock: clockForTurn(turn),
                unitId: e.unitId, targetId: e.targetId,
                ...(e.type !== 'target_already_disabled'
                  ? { strafePasses: intIn(e.strafePasses, 0, STRAFE_MAX_PASSES) } : {}),
                message: e.message });
            } else rebuilt.push(e);
            continue;
          }
          if (e.type == null || e.type === 'attack') {
            // 攻撃結果（typeなし）。文面はUIがIDと数値から組み立てるため
            // message/titleは持たせない
            if (!unitIds.has(e.unitId) || !targetIds.has(e.targetId)) continue;
            if (Math.floor(e.turn) > state.turn) continue;
            const turn = intIn(e.turn, 1, state.endTurn);
            // 生成可能な範囲へ寄せる（地上撃破は1中隊最大18機、損失＋損傷は
            // 出撃機数以内、命中は帰還可能な機数以内。監査2026-12-31）
            const aircraftCount = intIn(e.aircraft, 0, 9);
            const lostCount = Math.min(intIn(e.japaneseLost, 0, 9), aircraftCount);
            const entry = { ...(e.type === 'attack' ? { type: 'attack' } : {}),
              turn, clock: clockForTurn(turn),
              unitId: e.unitId, targetId: e.targetId,
              loadout: LOADOUTS[e.loadout] ? e.loadout : 'dive_bomb',
              aircraft: aircraftCount,
              hits: Math.min(intIn(e.hits, 0, 9), aircraftCount - lostCount),
              destroyed: intIn(e.destroyed, 0, 18),
              japaneseLost: lostCount,
              japaneseDamaged: Math.min(intIn(e.japaneseDamaged, 0, 9),
                aircraftCount - lostCount),
              congestion: clamp(e.congestion, 0, 1) };
            if (e.retargetedFromId != null && shipNameById.has(e.retargetedFromId)
              && ['沈没', '転覆', '使用不能', '離脱済み'].includes(e.retargetedFromStatus)) {
              entry.retargetedFromId = e.retargetedFromId;
              entry.retargetedFromName = shipNameById.get(e.retargetedFromId);
              entry.retargetedFromStatus = e.retargetedFromStatus;
            }
            if (e.strafePass != null) {
              const pass = intIn(e.strafePass, 0, STRAFE_MAX_PASSES);
              if (pass >= 1) {
                entry.strafePass = pass; entry.strafeMaxPasses = STRAFE_MAX_PASSES;
                if (e.strafeContinues === true) entry.strafeContinues = true;
                if (['no_targets', 'completed'].includes(e.strafeEnded)) {
                  entry.strafeEnded = e.strafeEnded;
                }
              }
            }
            if (e.aaSilenced === true) entry.aaSilenced = true;
            if (e.crashAttack === true) entry.crashAttack = true;
            rebuilt.push(entry);
            continue;
          }
          if (['midget_stranded', 'midget_entered', 'midget_sunk',
            'midget_detected', 'midget_torpedo'].includes(e.type)) {
            const name = midgetNameById.get(e.midgetId);
            if (!name || !validClock(e.clock)) continue;
            let message = null;
            if (e.type === 'midget_stranded') {
              message = e.message === `${name}は電池切れで行動不能になった`
                || e.message === `${name}が防潜網・浅瀬で航行不能になった`
                ? e.message : null;
            } else if (e.type === 'midget_entered') {
              message = e.message === `${name}が真珠湾内へ侵入した` ? e.message : null;
            } else if (e.type === 'midget_sunk') {
              message = e.message === `${name}が米哨戒艦艇に発見され撃沈された`
                ? e.message : null;
            } else if (e.type === 'midget_detected') {
              message = e.message === `${name}が発見されたが潜航回避した（報告は確認待ち）`
                ? e.message : null;
            } else {
              const hits = intIn(e.hits, 0, 2);
              const shipName = shipNameById.get(e.targetId);
              message = shipName
                && e.message === `${name}が${shipName}へ魚雷2本を発射し、命中${hits}本`
                ? e.message : null;
              if (message) {
                const key = `${e.type}|${e.midgetId}`;
                if (!seenIndividualLogs.has(key)) {
                  seenIndividualLogs.add(key);
                  rebuilt.push({ type: e.type, clock: e.clock, midgetId: e.midgetId,
                    targetId: e.targetId, hits, message });
                }
                continue;
              }
            }
            if (message) {
              const key = e.type === 'midget_detected'
                ? `${e.type}|${e.midgetId}|${e.clock}` : `${e.type}|${e.midgetId}`;
              if (!seenIndividualLogs.has(key)) {
                seenIndividualLogs.add(key);
                rebuilt.push({ type: e.type, clock: e.clock,
                  midgetId: e.midgetId, message });
              }
            }
            continue;
          }
          if (e.type === 'nevada_sortie' || e.type === 'nevada_grounded'
            || e.type === 'nevada_escaped') {
            if (e.shipId !== 'nevada' || !validClock(e.clock)) continue;
            const expected = e.type === 'nevada_sortie'
              ? 'ネバダが機関を始動し、真珠湾口へ向けて出港を試みている'
              : e.type === 'nevada_grounded'
                ? 'ネバダが損傷のため航路脇へ座礁した'
                : 'ネバダが真珠湾口を抜けて離脱した';
            if (e.message !== expected) continue;
            const key = e.type === 'nevada_sortie'
              ? 'nevada_sortie' : 'nevada_terminal';
            if (seenIndividualLogs.has(key)) continue;
            seenIndividualLogs.add(key);
            rebuilt.push({ type: e.type, clock: e.clock,
              shipId: 'nevada', message: expected });
            continue;
          }
          if (e.type === 'air_phase') {
            if (e.message !== '第1波がオアフ島へ接近。航空攻撃フェーズ開始') continue;
            rebuilt.push({ type: e.type, clock: clockForTurn(1), message: e.message });
            continue;
          }
          // 未知typeは落とす
        }
        state.log = rebuilt;
      }
      const unitStatus = ['reserve', 'approaching', 'attacking', 'returning', 'returned', 'lost'];
      const templateUnitById = new Map(template.units.map((u) => [u.id, u]));
      for (const unit of state.units) {
        const tu = templateUnitById.get(unit.id);
        if (tu) {
          unit.wave = tu.wave; unit.role = tu.role; unit.carrier = tu.carrier;
          unit.initialAircraft = tu.initialAircraft;
        } else {
          unit.initialAircraft = clamp(Math.floor(unit.initialAircraft) || 9, 1, 9);
          // 第3波中隊の母艦名は正本（機動部隊）へ寄せる（監査2026-12-31）
          unit.carrier = '機動部隊';
        }
        if (![1, 2, 3].includes(unit.wave) || !ROLE_INFO[unit.role]) return false;
        // 機種・役割名は役割から決まる正本へ寄せる（改竄セーブで艦爆中隊が
        // 零戦の形で描かれる等の不整合を防ぐ。監査2026-12-31）
        unit.aircraftKey = unit.role === 'fighter' ? 'zero_21'
          : unit.role === 'dive' ? 'val_11' : 'kate_12';
        unit.roleName = ROLE_INFO[unit.role].name;
        if (!LOADOUTS[unit.loadout] || !unitStatus.includes(unit.status)) return false;
        if (!targetOf(state, unit.targetId)) return false;
        // 兵装固定（2026-12-31）: 転換済みの旧セーブは史実配分へ寄せる。
        // 固定兵装で狙えない目標（雷撃隊→飛行場等）は既定目標へ戻し、
        // セーブを壊さない。攻撃時刻は転換で遅れた分も含めそのまま保つ
        unit.loadout = fixedLoadoutFor(unit.wave, unit.role);
        delete unit.loadoutReadyTurn;
        {
          const found = targetOf(state, unit.targetId);
          const incompatible = !LOADOUTS[unit.loadout].targetKinds.includes(found.kind)
            || found.target.nonTarget === true
            || (unit.loadout === 'torpedo' && !found.target.torpedoReachable);
          if (incompatible) {
            unit.targetId = tu ? tu.targetId
              : unit.role === 'torpedo' ? 'oklahoma'
                : unit.role === 'level' && unit.wave === 1 ? 'arizona' : 'hickam';
          }
        }
        unit.aircraft = clamp(Math.floor(unit.aircraft), 0, unit.initialAircraft || 9);
        unit.damaged = clamp(Math.floor(unit.damaged), 0, 99);
        unit.lost = clamp(Math.floor(unit.lost), 0, 99);
        // 波別攻撃ウィンドウと進入ターンへ寄せる（改竄セーブで第2波が
        // 第1ターンに攻撃する等の局面不整合を防ぐ。監査2026-12-30）
        const window = attackWindow(unit.wave);
        unit.attackTurn = clamp(Math.floor(unit.attackTurn) || window[0],
          window[0], window[1]);
        unit.entryTurn = unit.wave === 1 ? ORDER_DEADLINE_TURNS[1]
          : unit.wave === 2 ? WAVE2_ENTRY_TURN : WAVE3_ENTRY_TURN;
        if (state.phase === 'air' && state.turn < unit.entryTurn
          && ['approaching', 'attacking'].includes(unit.status)) {
          unit.status = 'reserve';
        }
        // 旧セーブ: 第1波が進入済みでも攻撃開始前なら変更期限内として待機へ戻す
        if (unit.wave === 1 && state.phase === 'air'
          && state.turn < ATTACK_START_TURN && unit.status === 'approaching'
          && !unit.ordnanceUsed) unit.status = 'reserve';
        // 掃射回数（2026-12-31）: 旧セーブは0、改竄値は0〜3へ寄せる。
        // 状態と矛盾する掃射中は帰還側へ正規化し、回数を壊さない
        unit.strafePasses = unit.role === 'fighter' ? strafePassesOf(unit) : 0;
        if (['reserve', 'approaching'].includes(unit.status)) unit.strafePasses = 0;
        if (unit.status === 'attacking' && state.phase !== 'air') {
          // 航空フェーズ前に掃射中はあり得ない（改竄セーブ）
          unit.status = 'reserve'; unit.strafePasses = 0; unit.ordnanceUsed = false;
        }
        if (unit.status === 'attacking'
          && (unit.role !== 'fighter' || unit.ordnanceUsed
            || unit.strafePasses < 1 || unit.strafePasses >= STRAFE_MAX_PASSES
            || unit.aircraft <= 0 || state.turn > window[1])) {
          unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
          unit.ordnanceUsed = true;
        }
        if (unit.status === 'attacking') {
          // 掃射継続中は次の解決ターン（現在ターン）が攻撃ターン。
          // 過去・未来へずれた改竄値は連続ターンへ寄せる（監査2026-12-31）
          unit.attackTurn = clamp(state.turn, window[0], window[1]);
        }
        unit.lat = clamp(unit.lat, 20, 23); unit.lon = clamp(unit.lon, -160, -156);
        // 小隊編成は残機数から再生成する（改竄した任意文字列・数値を出さない）
        unit.flights = flightsOf(unit.aircraft);
      }
      const shipStatus = ['moored', 'drydock', 'sortieing', 'sunk', 'capsized', 'disabled', 'grounded', 'escaped'];
      for (const ship of state.ships) {
        if (!shipStatus.includes(ship.status)) return false;
        if (ship.nonTarget) {
          // 病院船は損傷・火災・浸水・命中・状態変化を持たない（C案。
          // 改竄セーブで得点・演出・戦況へ出ない形へ戻す）
          ship.status = 'moored'; ship.damage = 0; ship.fire = 0;
          ship.flooding = 0; ship.torpedoHits = 0; ship.bombHits = 0;
          ship.oilFireDamage = 0; ship.drydockFireDamage = 0;
          ship.neoshoFireDamage = 0; ship.oglalaOilFireDamage = 0;
          ship.raleighNearCapsize = 0;
          ship.pyroMagazineDamage = 0; ship.pyroExplosionTurn = 0;
          ship.castorLighterDamage = 0;
          ship.curtissAvGasFireDamage = 0;
          ship.dobbinStorageFireDamage = 0;
          ship.sortieOrdered = false;
          ship.speedKt = 0;
        }
        if (ship.onMarineRailway) {
          // マリン鉄道上のスワンは浸水・重油火災累計を持たず、出港・座礁・
          // 転覆・離脱もしない（改竄セーブで航路を移動しない。監査2026-12-31）
          ship.flooding = 0; ship.oilFireDamage = 0;
          ship.neoshoFireDamage = 0;
          if (ship.status === 'capsized') ship.status = 'sunk';
          else if (!['moored', 'disabled', 'sunk'].includes(ship.status)) {
            ship.status = 'moored';
          }
          ship.sortieOrdered = false; ship.speedKt = 0;
        }
        ship.damage = clamp(ship.damage, 0, 140);
        ship.fire = clamp(ship.fire, 0, 100);
        ship.flooding = clamp(ship.flooding, 0, 100);
        ship.torpedoHits = clamp(Math.floor(ship.torpedoHits), 0, 99);
        ship.bombHits = clamp(Math.floor(ship.bombHits), 0, 99);
        // 継続被害の累計は関係艦だけに残す（無関係艦の改竄累計対策）
        ship.oilFireDamage = ship.pairId
          || ['california', 'nevada'].includes(ship.id)
          ? clamp(ship.oilFireDamage, 0, OIL_FIRE_DAMAGE_CAP) : 0;
        ship.drydockFireDamage = ['pennsylvania', 'cassin', 'downes'].includes(ship.id)
          ? clamp(ship.drydockFireDamage, 0,
            ship.id === 'pennsylvania' ? DRYDOCK_FIRE_PENNSYLVANIA_CAP
              : DRYDOCK_FIRE_DESTROYER_CAP) : 0;
        const neoshoTarget = NEOSHO_FIRE_TARGETS.find((t) => t.id === ship.id);
        ship.neoshoFireDamage = neoshoTarget
          ? clamp(ship.neoshoFireDamage, 0, neoshoTarget.cap) : 0;
        // 大火災イベントが確定していない艦の累計は先食い防止のため落とす
        if (!state.events.neosho_fire) ship.neoshoFireDamage = 0;
        ship.oglalaOilFireDamage = ['oglala', 'helena'].includes(ship.id)
          ? clamp(ship.oglalaOilFireDamage, 0, OGLALA_OIL_FIRE_HELENA_CAP) : 0;
        if (!state.events.oglala_oil_fire) ship.oglalaOilFireDamage = 0;
        // ローリー転覆寸前の印はローリーだけに残し、魚雷命中が無い・
        // 魚雷1本分の損傷に満たない場合は先食いとして落とす。転覆判定
        // 成功（2）は実際に転覆している場合だけ残し、生存状態では1へ
        // 寄せる（甲標的序盤の印は航空フェーズ開始時に記録する。
        // 証拠条件と揃える。監査2027-01-03）
        ship.raleighNearCapsize = ship.id === 'raleigh'
          ? clamp(Math.floor(ship.raleighNearCapsize) || 0, 0, 2) : 0;
        if (ship.torpedoHits < 1
          || ship.damage < RALEIGH_NEAR_CAPSIZE_MIN_DAMAGE) {
          ship.raleighNearCapsize = 0;
        } else if (ship.raleighNearCapsize >= 2
          && ship.status !== 'capsized') {
          ship.raleighNearCapsize = 1;
        }
        // パイロ船倉誘爆の印・爆発予定はパイロだけに残す。発火済みなら
        // 予定を消し、未発火の予定は爆弾命中・大火災・遅延2ターンの
        // 範囲がそろう場合だけ保持する（爆弾命中直後の小火災へ印だけ
        // 書き込んでも爆発を先食いできない。監査2027-01-03）
        ship.pyroMagazineDamage = ship.id === 'pyro'
          ? clamp(Math.floor(ship.pyroMagazineDamage) || 0, 0, 1) : 0;
        ship.pyroExplosionTurn = ship.id === 'pyro'
          ? clamp(Math.floor(ship.pyroExplosionTurn) || 0, 0, state.endTurn) : 0;
        if (state.events.pyro_magazine) {
          ship.pyroExplosionTurn = 0;
        } else if (!(ship.pyroMagazineDamage >= 1 && ship.bombHits >= 1
          && ship.fire >= PYRO_PENDING_MIN_FIRE
          && ship.pyroExplosionTurn >= state.turn
          && ship.pyroExplosionTurn <= state.turn + PYRO_EXPLOSION_DELAY_TURNS
          && !state.finished)) {
          ship.pyroMagazineDamage = 0;
          ship.pyroExplosionTurn = 0;
        }
        // キャスター誘爆の印はキャスターだけに残し、イベントが確定して
        // いなければ先食いとして落とす（即時爆発のため予定状態はない）
        ship.castorLighterDamage = ship.id === 'castor'
          ? clamp(Math.floor(ship.castorLighterDamage) || 0, 0, 1) : 0;
        if (!state.events.castor_lighter_explosion) {
          ship.castorLighterDamage = 0;
        }
        // カーティス火災の印（0/1）とメデューサ継続累計は関係艦だけに
        // 残し、イベントが確定していなければ先食いとして落とす
        ship.curtissAvGasFireDamage = ship.id === 'curtiss'
          ? clamp(Math.floor(ship.curtissAvGasFireDamage) || 0, 0, 1)
          : ship.id === 'medusa'
            ? clamp(ship.curtissAvGasFireDamage, 0,
              CURTISS_AVGAS_FIRE_MEDUSA_CAP) : 0;
        if (!state.events.curtiss_avgas_fire) {
          ship.curtissAvGasFireDamage = 0;
        }
        // ドビン火災の印（0/1）と入れ子駆逐艦の継続累計は関係艦だけに
        // 残し、イベントが確定していなければ先食いとして落とす
        ship.dobbinStorageFireDamage = ship.id === 'dobbin'
          ? clamp(Math.floor(ship.dobbinStorageFireDamage) || 0, 0, 1)
          : DOBBIN_NESTED_DESTROYER_IDS.includes(ship.id)
            ? clamp(ship.dobbinStorageFireDamage, 0,
              DOBBIN_STORAGE_FIRE_NESTED_CAP) : 0;
        if (!state.events.dobbin_storage_fire) {
          ship.dobbinStorageFireDamage = 0;
        }
        // 離岸と両立しない「離脱済み」は局面不整合として戻す
        // （離岸時刻前・損傷35以上・大火災発生時）
        if (ship.id === 'neosho' && ship.status === 'escaped') {
          const t = templateShipById.get('neosho');
          if (state.events.neosho_fire) {
            ship.status = 'sunk'; ship.lat = t.lat; ship.lon = t.lon;
          } else if (state.turn < NEOSHO_DEPARTURE_TURN
            || ship.damage >= NEOSHO_DEPARTURE_DAMAGE_LIMIT || ship.fire >= 70) {
            ship.status = 'moored'; ship.lat = t.lat; ship.lon = t.lon;
          } else {
            // 離岸位置は正本の一点へ寄せ、艦首方位も保持する
            ship.lat = 21.366; ship.lon = -157.9425; ship.headingDeg = 120;
          }
        }
        ship.lat = clamp(ship.lat, 20, 23); ship.lon = clamp(ship.lon, -160, -156);
        ship.speedKt = clamp(ship.speedKt, 0, 20);
        ship.hp = Math.max(0, ship.maxHp - ship.damage);
        // 損傷と状態の整合（大破したまま係留中、座礁・離脱済みのまま
        // 沈没水準、等の改竄を正規化する。監査2026-12-31）
        if (ship.damage >= ship.sinkThreshold
          && !['sunk', 'capsized', 'disabled'].includes(ship.status)) {
          ship.status = ship.berth === 'drydock' ? 'disabled'
            : ship.flooding >= 55 ? 'capsized' : 'sunk';
        }
        if (['sunk', 'capsized', 'disabled'].includes(ship.status)
          && ship.damage < ship.sinkThreshold) {
          ship.damage = ship.sinkThreshold;
          ship.hp = Math.max(0, ship.maxHp - ship.damage);
        }
      }
      const templateAirfieldById = new Map(template.airfields.map((a) => [a.id, a]));
      for (const field of state.airfields) {
        // 名称・座標・マップ外判定は正本へ戻す（改竄でマップ外飛行場へ
        // 墜落演出を発生させたり任意名称を出したりしない。監査2026-12-31）
        const tf = templateAirfieldById.get(field.id);
        if (tf) {
          field.name = tf.name; field.service = tf.service;
          field.lat = tf.lat; field.lon = tf.lon; field.offMap = tf.offMap;
          field.aircraftKeys = [...(tf.aircraftKeys || [])];
        }
        field.parked = clamp(Math.floor(field.parked), 0, 999);
        field.destroyed = clamp(Math.floor(field.destroyed), 0, 999);
        field.damagedAircraft = clamp(Math.floor(field.damagedAircraft), 0, 999);
        field.runwayDamage = clamp(field.runwayDamage, 0, 100);
        field.scrambled = clamp(Math.floor(field.scrambled), 0, 99);
        // 初期駐機数は正本値で上限を切る（ヒッカムだけB-17着陸分+12まで）
        const initialCap = tf ? tf.initialParked + (field.id === 'hickam' ? 12 : 0)
          : 999;
        if (!Number.isFinite(field.initialParked) || field.initialParked <= 0) {
          field.initialParked = tf ? tf.initialParked
            : (field.parked + field.destroyed + field.damagedAircraft + field.scrambled);
        }
        field.initialParked = clamp(Math.floor(field.initialParked),
          tf ? tf.initialParked : 0, initialCap);
        // 密集駐機は局面から再導出する（警報20分後の分散・第3波進入で解消。
        // ライブ側は警報20分後のターンの攻撃解決後に解くため、そのターン
        // 開始時点（sinceAlert===20）のセーブでは密集のまま、次ターン開始
        // 時点（25分）で解けている形に合わせる。改竄で早期に半減させたり
        // 分散後に密集へ戻したりしない）
        const sinceAlert = minutesSinceAlert(state);
        field.denseParking = Boolean(tf && tf.denseParking)
          && !(sinceAlert != null && sinceAlert > TIME_RULES.dispersalMinutes)
          && !(state.thirdWaveLaunched && state.turn >= WAVE3_ENTRY_TURN);
        // 駐機・撃破・損傷・発進の合計が初期駐機数を超えないよう寄せる
        field.destroyed = Math.min(field.destroyed, field.initialParked);
        field.damagedAircraft = Math.min(field.damagedAircraft,
          Math.max(0, field.initialParked - field.destroyed));
        field.scrambled = Math.min(field.scrambled,
          Math.max(0, field.initialParked - field.destroyed - field.damagedAircraft));
        field.parked = Math.min(field.parked,
          Math.max(0, field.initialParked - field.destroyed
            - field.damagedAircraft - field.scrambled));
      }
      for (const ship of state.ships) {
        ship.routeIndex = clamp(Math.floor(ship.routeIndex) || 0, 0, 9);
      }
      const templateFacilityById = new Map(template.facilities.map((f) => [f.id, f]));
      for (const facility of state.facilities) {
        if (!['intact', 'damaged', 'disabled'].includes(facility.status)) return false;
        const tf = templateFacilityById.get(facility.id);
        facility.name = tf.name; facility.kind = tf.kind;
        facility.maxHp = tf.maxHp; facility.aa = tf.aa;
        facility.scoreCap = tf.scoreCap; facility.lat = tf.lat; facility.lon = tf.lon;
        facility.damage = clamp(facility.damage, 0, 140);
        facility.hp = Math.max(0, facility.maxHp - facility.damage);
        facility.status = facility.damage >= facility.maxHp ? 'disabled'
          : facility.damage > 0 ? 'damaged' : 'intact';
      }
      const midgetStatus = ['infiltrating', 'inside', 'escaping', 'escaped', 'sunk', 'stranded'];
      for (const midget of state.midgets) {
        const tm = template.midgets.find((x) => x.id === midget.id);
        if (tm) { midget.name = tm.name; midget.mother = tm.mother; }
        if (!MIDGET_STANCES[midget.stance] || !midgetStatus.includes(midget.status)) return false;
        if (!MIDGET_TARGET_IDS.includes(midget.targetId)) return false;
        midget.lat = clamp(midget.lat, 20, 23); midget.lon = clamp(midget.lon, -160, -156);
        midget.battery = clamp(midget.battery, 0, 100);
        midget.torpedoes = clamp(Math.floor(midget.torpedoes), 0, 2);
        midget.detectedCount = clamp(Math.floor(midget.detectedCount), 0, 99);
        midget.enteredHarbor = midget.enteredHarbor === true;
        midget.jumpStranded = midget.jumpStranded === true;
      }
      state.clock = state.finished
        ? (state.endTurn >= WAVE3_ENTRY_TURN ? '13:30' : '10:00')
        : state.phase === 'midget'
          ? clockForPrologueTurn(state.prologueTurn) : clockForTurn(state.turn);
      return true;
    } catch (e) { return false; }
  }

  function summary(state) {
    const ships = state.ships;
    return {
      turn: state.turn, clock: state.clock, finished: state.finished,
      judgment: judge(state),
      phase: state.phase, prologueTurn: state.prologueTurn,
      reportScore: state.reportScore, preAlertMinute: state.preAlertMinute,
      readiness: readiness(state),
      midgets: (state.midgets || []).map((m) => ({
        id: m.id, name: m.name, mother: m.mother, status: m.status,
        targetId: m.targetId, stance: m.stance, battery: Math.round(m.battery),
        torpedoes: m.torpedoes, detectedCount: m.detectedCount,
        enteredHarbor: m.enteredHarbor
      })),
      midgetStats: {
        detected: state.stats.midgetDetected, sunk: state.stats.midgetSunk,
        entered: state.stats.midgetEntered,
        torpedoLaunched: state.stats.midgetTorpedoLaunched,
        torpedoHits: state.stats.midgetTorpedoHits
      },
      japanese: {
        units: state.units.length,
        aircraft: state.units.reduce((s, u) => s + u.initialAircraft, 0),
        lost: state.stats.japaneseLost, damaged: state.stats.japaneseDamaged,
        crashAttacks: state.stats.crashAttacks || 0,
        returned: state.units.filter((u) => u.status === 'returned')
          .reduce((s, u) => s + u.aircraft, 0)
      },
      torpedo: { launched: state.stats.torpedoLaunched, hits: state.stats.torpedoHits },
      ships: {
        sunkOrCapsized: ships.filter((s) => !s.nonTarget && (s.status === 'sunk' || s.status === 'capsized')).map((s) => s.id),
        damaged: ships.filter((s) => !s.nonTarget && s.damage > 0).map((s) => s.id),
        escaped: ships.filter((s) => !s.nonTarget && s.status === 'escaped').map((s) => s.id)
      },
      warningBranch: state.warningBranch, warningTriggered: state.warningTriggered,
      signalEvents: Object.keys(state.events || {}).sort(),
      b17Arrival: state.b17Arrival || null, sbdArrival: state.sbdArrival || null,
      thirdWave: { decided: state.thirdWaveDecided, launched: state.thirdWaveLaunched },
      facilities: (state.facilities || []).map((f) => ({
        id: f.id, damage: Math.round(f.damage), status: f.status
      })),
      airfields: state.airfields.map((a) => ({
        id: a.id, destroyed: a.destroyed, damaged: a.damagedAircraft,
        parked: a.parked, scrambled: a.scrambled, runwayDamage: Math.round(a.runwayDamage)
      }))
    };
  }

  global.SolomonPearlHarborScenario = Object.freeze({
    TURN_MINUTES, FULL_TURNS, ATTACK_START_TURN, WAVE2_ENTRY_TURN,
    WAVE3_DECISION_START_TURN, WAVE3_DECISION_END_TURN, WAVE3_ENTRY_TURN, WAVE3_END_TURN,
    MIDGET_TURNS, MIDGET_START_MINUTE, MIDGET_STANCES, MIDGET_ORDER, MIDGET_TARGET_IDS,
    TIME_RULES, JAPANESE_ORDER, ROLE_INFO, LOADOUTS, fixedLoadoutFor, US_AIRFIELD_FORCES, FACILITY_PROFILE,
    SIGNAL_EVENTS, KGMB_ACCURACY_FACTOR, GOVERNOR_AA_FACTOR, fireSignalEvent, fireDueSignalEvents,
    AA_SILENCE_END_TURN, ORDER_DEADLINE_TURNS, ARRIVAL_EVENT_TURNS, aaSilenced,
    resolveB17Arrival, resolveSbdGroup, checkHaleiwaScramble, checkMonaghanRam,
    checkSakamakiCapture,
    DAMAGE_EVENTS, ARIZONA_MAGAZINE_P, SHAW_EXPLOSION_P, OIL_FIRE_ACCURACY_FACTOR,
    NEOSHO_FIRE_BOMB_P, NEOSHO_FIRE_TORPEDO_P, NEOSHO_FIRE_ACCURACY_FACTOR,
    NEOSHO_DEPARTURE_TURN, checkNeoshoFire, checkNeoshoDeparture, neoshoSmokeActive, oilFireActive,
    OGLALA_OIL_FIRE_P, OGLALA_OIL_FIRE_HELENA_IMMEDIATE,
    OGLALA_OIL_FIRE_HELENA_PER_TURN, OGLALA_OIL_FIRE_HELENA_CAP, checkOglalaOilFire,
    RALEIGH_CAPSIZE_P, RALEIGH_NEAR_CAPSIZE_FLOODING,
    RALEIGH_NEAR_CAPSIZE_MIN_DAMAGE, checkRaleighNearCapsize,
    PYRO_MAGAZINE_P, PYRO_EXPLOSION_DELAY_TURNS, PYRO_PENDING_MIN_FIRE,
    checkPyroMagazine,
    CASTOR_LIGHTER_P, CASTOR_LIGHTER_LAST_TURN, checkCastorLighter,
    CURTISS_AVGAS_FIRE_P, CURTISS_AVGAS_FIRE_DAMAGE_FLOOR,
    CURTISS_AVGAS_FIRE_MEDUSA_IMMEDIATE, CURTISS_AVGAS_FIRE_MEDUSA_PER_TURN,
    CURTISS_AVGAS_FIRE_MEDUSA_CAP, checkCurtissAvGasFire,
    DOBBIN_STORAGE_FIRE_P, DOBBIN_STORAGE_FIRE_DAMAGE_FLOOR,
    DOBBIN_NESTED_DESTROYER_IDS, DOBBIN_STORAGE_FIRE_NESTED_IMMEDIATE,
    DOBBIN_STORAGE_FIRE_NESTED_PER_TURN, DOBBIN_STORAGE_FIRE_NESTED_CAP,
    checkDobbinStorageFire,
    OIL_FIRE_DAMAGE_CAP, OIL_FIRE_DAMAGE_PER_TURN, OIL_FIRE_SECONDARY_PER_TURN,
    OIL_FIRE_NEIGHBORS, CAPSIZE_TORPEDO_HITS, fireDamageEvent,
    clockForTurn, clockForPrologueTurn, minutesToTurns, movementNm, travelTurns, readinessForMinutes,
    congestionEffect, plannedCongestion, attackWindow,
    RETARGET_MAX_DISTANCE_NM, RETARGET_CANDIDATES, retargetCandidates,
    STRAFE_MAX_PASSES, STRAFE_PASS_EFFECT, STRAFE_PASS_LOSS, strafePassesOf,
    CRASH_ATTACK, resolveCrashAttack,
    splitSquadrons, createState, issueOrder, issueMidgetOrder, orderSortie, decideThirdWave, resolveAttack,
    advanceTurn, readiness, minutesSinceAlert, summary, judge, JUDGE_THRESHOLDS, validateState,
    thirdWaveBriefing, eventTimeline
  });
})(typeof window !== 'undefined' ? window : globalThis);
