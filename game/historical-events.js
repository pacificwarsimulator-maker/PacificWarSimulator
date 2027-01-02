// 歴史イベント体系＋月次会議（2027-01-02試作、月次会議は同日に
// 目標・ボーナス方式へ置換）
// 拠点の個性・既存の判断事項（仏印進駐・三国同盟など二択）・年代
// タイムライン（自動発火の史実）・条件連動・諜報戦とは別体系。
// ここでは「国家の意思決定で歴史が分岐する節目」だけを扱い、
// 選択は分岐フラグとして残って後続イベントの発火と効果を変える。
// 月次会議は選択で目標を設定し、達成でボーナス、未達成でも
// マイナスはない。選択自体ではステータスは変わらない。
// 敏感な史実は効果化せず、原爆には一切触れない（封印のまま）。
// 効果は関係値・游撃圧・会議目標のボーナスなど小さなものに留める。
(function (global) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  const rngRandom = () => (global.SolomonRng?.randomOrFallback ? global.SolomonRng.randomOrFallback() : Math.random());

  // 月次会議の汎用選択肢（1935年1月以外）。重点そのものに即時効果は
  // なく、選ぶとその月の目標が設定され、達成時にボーナスが付く。
  const COUNCIL_FOCUSES = {
    armament: { label: '軍備', desc: '艦艇の起工を目標にします。' },
    operations: { label: '作戦', desc: '他国拠点の情報レベル上昇を目標にします。' },
    diplomacy: { label: '外交', desc: '主要国との関係改善を目標にします。' },
    economy: { label: '経済', desc: '備蓄合計の増加を目標にします。' }
  };
  const COUNCIL_FOCUS_KEYS = Object.keys(COUNCIL_FOCUSES);
  // 1935年1月だけの選択肢キー（汎用と重なる armament を含む）
  const JAN_1935_KEYS = ['manchuria', 'north_china', 'armament', 'fiscal'];
  const ALL_COUNCIL_KEYS = [...new Set([...COUNCIL_FOCUS_KEYS, ...JAN_1935_KEYS])];
  const GOAL_KINDS = ['dalian_industry', 'north_china_intel', 'intel_any',
    'ship_keel', 'stock_growth', 'relation_gain'];
  // 華北拠点（情報レベルの対象）。山海関〜大同・太原・山東まで。
  const NORTH_CHINA_BASE_IDS = ['shanhaiguan', 'zhangjiakou', 'baotou', 'beiping',
    'tangshan', 'tianjin', 'taiyuan', 'qingdao', 'jinan', 'shijiazhuang', 'datong'];

  // 1935年1月 五相会議（本人確定仕様。財政目標は2027-01-02に
  // 本人指示で備蓄+5%から+10%へ変更。文章・他の数値は変更禁止）
  const JAN_1935_COUNCIL = {
    title: '1935年1月 五相会議',
    lines: [
      '首相「本年の国策について、各省の意見を聞く」',
      '外務大臣「満洲国は建国3年を迎えましたが、承認国はなお少数です。華北では工作の余地がありますが、南京政府の反発は強く、列強の目もあります」',
      '陸軍大臣「ソ連は極東に兵力を増強しつつあります。満洲の防衛を固め、華北を緩衝地帯とすべきです。機械化と航空戦力の充実も急務です」',
      '海軍大臣「軍縮条約は廃棄を通告しました。1936年末の失効後は無条約時代に入ります。米国はヴィンソン計画で建艦を進めており、自主的軍備の整備には相応の予算が必要です」',
      '大蔵大臣「積極財政のもと軍事費は増え続けています。このままでは国債の消化に限界が来ます。軍備と財政の両立を図らねばなりません」',
      '首相「意見は分かれた。今年、何を最優先とするか」'
    ],
    choices: [
      { key: 'manchuria', label: '満洲の育成を急ぐ',
        goalText: '目標: 1935年中に大連または旅順で工業施設を1つ建設する',
        bonusText: '達成ボーナス: 鉄鋼+500・セメント+500（受け取り先: 大連）' },
      { key: 'north_china', label: '華北工作を進める',
        goalText: '目標: 1935年中に華北拠点3か所の情報レベルを上げる',
        bonusText: '達成ボーナス: 対象3か所の情報レベルがさらに1段階上がる（上限の場合は最新の確認として更新）' },
      { key: 'armament', label: '軍備の充実を図る',
        goalText: '目標: 1935年中に艦艇3隻を起工する（完成でなく起工でよい）',
        bonusText: '達成ボーナス: 戦訓ポイント+10（受け取り先: 日本）' },
      { key: 'fiscal', label: '財政の健全化を図る',
        goalText: '目標: 1935年1月中に備蓄合計を年初より10%増やす',
        bonusText: '達成ボーナス: 工作機械+200（受け取り先: 本土の最大拠点）' }
    ]
  };

  // ---- 2月以降の月次会議: 節目の専用文章＋戦況別汎用文章 ----
  // 目標の種類・目標値・ボーナス量は既存の平時／戦時水準を維持し、
  // 会議名・発言・選択肢ラベルだけを節目と戦況で変える。発言は
  // 実在の議事録ではなく当時の情勢を凝縮した抽象。会議名は年代に
  // 合わせる（大本営は1937年11月設置、それ以前は五相会議・閣議）。
  const COUNCIL_MILESTONES = {
    '1936-3': {
      id: 'm1936_3', condition: 'no_pacific_war',
      title: '1936年3月 五相会議',
      lines: [
        '首相「二月末の事件は収拾した。軍の統制と国策の立て直しについて、各省の意見を聞く」',
        '陸軍大臣「事件の責任は厳正に処します。あわせて、軍の統制の確立と軍備の充実が急務です。ソ連の極東増強は続いています」',
        '海軍大臣「条約失効まで一年を切りました。自主的軍備の整備には、陸軍と歩調を合わせた予算配分が必要です」',
        '外務大臣「列国は日本の政局を注視しています。華北工作は摩擦を避けながら進めるべきです」',
        '大蔵大臣「軍事費の膨張は財政の限界に近づいています。統制の回復と財政の両立を図らねばなりません」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '軍の統制と軍備を固める', operations: '華北の情勢を見極める',
        diplomacy: '列国との摩擦を和らげる', economy: '財政の立て直しを図る' }
    },
    '1936-8': {
      id: 'm1936_8', condition: 'no_pacific_war',
      title: '1936年8月 五相会議',
      lines: [
        '首相「国策の基準を定めるにあたり、南進と北進の扱いについて各省の意見を聞く」',
        '陸軍大臣「満洲の防衛と対ソ備えが本筋です。華北を緩衝地帯とし、機械化を急ぐべきです」',
        '海軍大臣「南方への発展は漸進的・平和的手段を旨とし、国策に明記すべきです。条約失効後の建艦と、南方資源への目配りが必要です」',
        '外務大臣「南北いずれも列国との摩擦を伴います。外交の余地を残しながら進めるべきです」',
        '大蔵大臣「南北両面の軍備は財政を圧迫します。優先順位を明確にしていただきたい」',
        '首相「南北両面への目配りが大勢だ。今月、何を最優先とするか」'
      ],
      labels: { armament: '南北両面の軍備を進める', operations: '南北の情勢を掴む',
        diplomacy: '列国との調整を図る', economy: '軍備と財政の均衡を図る' }
    },
    '1937-8': {
      id: 'm1937_8', condition: 'china_war',
      title: '1937年8月 臨時閣議',
      lines: [
        '首相「華北の戦火が上海にも広がった。事変の収拾と国力の配分について各省の意見を聞く」',
        '陸軍大臣「華北の安定と上海の居留民保護のため、兵力を増派すべきです。決着を急ぐことが肝要です」',
        '海軍大臣「沿岸の封鎖と海上輸送の護衛に当たります。艦艇の消耗に備えた補充が必要です」',
        '外務大臣「列国は事変の拡大を警戒しています。外交の窓口は閉ざさないでいただきたい」',
        '大蔵大臣「戦費の膨張が見込まれます。物資の統制と財政の手当てが急務です」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '戦線への補充を急ぐ', operations: '敵情を掴んで作戦を立てる',
        diplomacy: '列国との窓口を保つ', economy: '戦時財政の基盤を固める' }
    },
    '1938-4': {
      id: 'm1938_4', condition: 'china_war',
      title: '1938年4月 閣議',
      lines: [
        '首相「国家総動員法が公布された。長期戦に耐える国力の組織について各省の意見を聞く」',
        '陸軍大臣「大陸の戦線は広がっています。兵站と補充の持続が勝敗を分けます」',
        '海軍大臣「海上輸送の確保と艦艇の補充が急務です。南方資源への目配りも欠かせません」',
        '企画院総裁「物資動員計画のもと、鉄鋼・石炭・工作機械の配分を一元化します。生産力の拡充には時間がかかります」',
        '外務大臣「援蒋ルートへの圧力は列国との摩擦を伴います。外交の余地を見極めるべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '長期戦の軍備を整える', operations: '大陸の敵情を掴む',
        diplomacy: '援蒋ルートをめぐる外交を進める', economy: '物資動員の基盤を固める' }
    },
    '1939-9': {
      id: 'm1939_9', condition: 'no_pacific_war',
      title: '1939年9月 閣議',
      lines: [
        '首相「欧州で戦争が始まった。国際情勢の激変にどう処するか、各省の意見を聞く」',
        '外務大臣「独ソの接近で欧州の構図が変わりました。列国との関係を組み直す必要があります」',
        '陸軍大臣「満蒙国境の紛争は停戦の機運も見えますが、北方の備えは緩められません」',
        '海軍大臣「欧州戦争で英仏の海軍は欧州に釘付けです。南方への目配りと建艦の継続が必要です」',
        '大蔵大臣「輸入物資の確保が難しくなります。備蓄と生産の計画を見直すべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '激変に備えて軍備を固める', operations: '列国の動向を掴む',
        diplomacy: '列国との関係を組み直す', economy: '輸入と備蓄を見直す' }
    },
    '1940-7': {
      id: 'm1940_7', condition: 'southern_policy_1940',
      title: '1940年7月 大本営政府連絡会議',
      lines: [
        '首相「時局処理要綱を定めた。南方への進出と国内体制の整備について各省の意見を聞く」',
        '陸軍大臣「仏印・蘭印方面の資源確保が急務です。大陸の戦線を維持しつつ南方へ備えるべきです」',
        '海軍大臣「南方作戦には艦艇と航空戦力の充実が欠かせません。米英の出方も見極める必要があります」',
        '外務大臣「仏印進駐や同盟の判断は列国との摩擦を伴います。外交の手順を誤らないでいただきたい」',
        '企画院総裁「石油・ゴム・鉄鉱石の確保が生産計画の前提です。備蓄の積み増しを急ぐべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '南方に備えて軍備を充実させる', operations: '南方の情勢を掴む',
        diplomacy: '列国との手順を整える', economy: '南方資源と備蓄を確保する' }
    },
    '1941-4': {
      id: 'm1941_4', condition: 'negotiation_1941_4',
      title: '1941年4月 大本営政府連絡懇談会',
      lines: [
        '首相「日ソ中立条約が結ばれ、対米交渉も始まった。交渉と備えの両立について各省の意見を聞く」',
        '外務大臣「三国同盟、中国からの撤兵、仏印進出、通商と石油が争点です。妥協の余地を探っています」',
        '陸軍大臣「大陸の戦線を維持しつつ、南方への備えも進めるべきです。交渉が決裂した場合に備えねばなりません」',
        '海軍大臣「石油の備蓄には限りがあります。艦隊の練成と補充を急ぐべきです」',
        '企画院総裁「物資動員は石油の輸入量に左右されます。備蓄の節約と代替の確保が必要です」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '交渉の裏で備えを固める', operations: '米英の動向を掴む',
        diplomacy: '対米交渉の妥協点を探る', economy: '石油と物資の備蓄を守る' }
    },
    '1941-9': {
      id: 'm1941_9', condition: 'imperial_conference_1941_9',
      title: '1941年9月 御前会議',
      lines: [
        '首相「帝国国策遂行要領を定めた。外交交渉と戦争準備の両立について各省の意見を聞く」',
        '外務大臣「交渉の期限が迫っています。妥協の道が閉ざされれば、残る道は限られます」',
        '陸軍大臣「南方作戦の準備は進んでいます。大陸の戦線との両立が課題です」',
        '海軍大臣「石油備蓄の減少が進んでいます。時機を逸すれば艦隊の行動は制約されます」',
        '企画院総裁「物資の配分は軍需に傾いています。民需と生産の維持にも目配りが必要です」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '戦争準備を仕上げる', operations: '米英の配備を掴む',
        diplomacy: '交渉の最後の余地を探る', economy: '物資配分の均衡を図る' }
    },
    '1942-8': {
      id: 'm1942_8', condition: 'solomon_1942_8',
      title: '1942年8月 大本営政府連絡会議',
      lines: [
        '首相「ソロモン方面に米軍が上陸した。南方の防衛と反撃について各省の意見を聞く」',
        '陸軍大臣「島嶼の守備と増援の輸送が急務です。大陸・南方との兵力配分を見直すべきです」',
        '海軍大臣「艦隊決戦と輸送護衛の両立が課題です。艦艇と航空機の補充を急ぐべきです」',
        '企画院総裁「南方資源の輸送が生産を支えています。船舶の確保が急務です」',
        '外務大臣「同盟国との連携と、中立国への働きかけを続けます」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '艦隊と航空戦力を補充する', operations: '米軍の進出を掴む',
        diplomacy: '同盟国との連携を固める', economy: '南方輸送と生産を守る' }
    },
    '1943-9': {
      id: 'm1943_9', condition: 'pacific_war_allied',
      title: '1943年9月 御前会議',
      lines: [
        '首相「絶対国防圏の構想を固めた。防衛線の維持と国力の配分について各省の意見を聞く」',
        '陸軍大臣「圏内の要地に兵力を集中し、増援の輸送路を守るべきです」',
        '海軍大臣「航空戦力の再建と艦艇の補充が急務です。敵の進攻方向を見極める必要があります」',
        '企画院総裁「船舶の損耗が生産を圧迫しています。鉄鋼と工作機械の配分を見直すべきです」',
        '外務大臣「同盟国との連携と、南方諸地域との関係維持に努めます」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '国防圏の軍備を再建する', operations: '敵の進攻方向を掴む',
        diplomacy: '同盟と南方の関係を保つ', economy: '生産と輸送の基盤を守る' }
    },
    '1944-7': {
      id: 'm1944_7', condition: 'saipan_1944_7',
      title: '1944年7月 大本営政府連絡会議',
      lines: [
        '首相「サイパンを失い、本土への空襲も始まった。国力の総動員について各省の意見を聞く」',
        '陸軍大臣「本土防衛に備えた配備と、南方の残存兵力の活用が課題です」',
        '海軍大臣「残存艦隊と航空戦力の再建に全力を挙げます。敵艦隊の動向を掴むことが先決です」',
        '軍需大臣「航空機生産への重点配分を進めています。原材料と工作機械の確保が急務です」',
        '外務大臣「同盟国との連携を保ちつつ、外交の余地を探ります」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '本土防衛の軍備を急ぐ', operations: '敵艦隊の動向を掴む',
        diplomacy: '外交の余地を探る', economy: '軍需生産の基盤を守る' }
    }
  };

  // 戦況別汎用場面（日本担当）。交戦相手で議題が変わる。
  const COUNCIL_GENERIC_SCENES = {
    peace: {
      id: 'peace', title: '月次会議',
      lines: [
        '首相「今月の国策について、各省の意見を聞く」',
        '外務大臣「列国との関係は概ね落ち着いています。摩擦の芽を摘みながら国力を養うべきです」',
        '陸軍大臣「国土と在外拠点の防衛、機械化・航空戦力の充実を続けるべきです」',
        '海軍大臣「建艦と練成を進め、将来の情勢変化に備えるべきです」',
        '大蔵大臣「軍備と財政の両立を図り、備蓄と生産の基盤を固めるべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '軍備の充実を図る', operations: '列国の情勢を掴む',
        diplomacy: '列国との関係を整える', economy: '国力の基盤を固める' }
    },
    china: {
      id: 'china', title: '月次会議',
      lines: [
        '首相「大陸の戦況と国力の配分について、各省の意見を聞く」',
        '陸軍大臣「占領地の治安維持と兵站の持続が課題です。補充を絶やさないでいただきたい」',
        '海軍大臣「沿岸の封鎖と海上輸送の護衛に当たります。艦艇の補充が必要です」',
        '外務大臣「中国への補給路をめぐる列国との摩擦に目配りが必要です」',
        '物資担当「物資配分を見直し、生産と備蓄の均衡を図るべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '大陸戦線への補充を急ぐ', operations: '大陸の敵情を掴む',
        diplomacy: '中国への補給路をめぐる外交を進める', economy: '長期戦の物資基盤を固める' }
    },
    south: {
      id: 'south', title: '月次会議',
      lines: [
        '首相「南方の戦況と資源確保について、各省の意見を聞く」',
        '陸軍大臣「南方の要地の守備と増援輸送が急務です」',
        '海軍大臣「海上輸送の護衛と艦隊の維持が課題です。艦艇と航空機の補充を急ぐべきです」',
        '物資担当「石油・ゴムなど南方資源の輸送が生産を支えています。船舶の確保が急務です」',
        '外務大臣「南方諸地域との関係維持と、関係国との連携に努めます」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '南方の軍備を充実させる', operations: '南方の敵情を掴む',
        diplomacy: '南方と関係国の関係を保つ', economy: '南方資源の輸送を守る' }
    },
    pacific: {
      id: 'pacific', title: '月次会議',
      lines: [
        '首相「太平洋の戦況と国力の配分について、各省の意見を聞く」',
        '海軍大臣「艦隊決戦と島嶼防衛の両立が課題です。艦艇と航空機の補充を急ぐべきです」',
        '陸軍大臣「島嶼守備への増援と輸送路の確保が急務です」',
        '物資担当「航空機と艦艇の生産に原材料を重点配分しています。工作機械の確保が必要です」',
        '外務大臣「関係国との連携を保ちつつ、外交の余地を探ります」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '艦隊と航空戦力を補充する', operations: '敵艦隊の動向を掴む',
        diplomacy: '関係国と外交の余地を探る', economy: '軍需生産の基盤を守る' }
    },
    north: {
      id: 'north', title: '月次会議',
      lines: [
        '首相「北方の戦況と北方の防衛について、各省の意見を聞く」',
        '陸軍大臣「国境の防衛と機械化部隊の充実が急務です。補充を絶やさないでいただきたい」',
        '海軍大臣「沿岸の警戒と海上輸送の護衛に当たります」',
        '外務大臣「第三国との摩擦を避けながら、北方の情勢を見極めるべきです」',
        '物資担当「北方の産業と物資輸送の基盤を固めるべきです」',
        '首相「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '北方の軍備を固める', operations: '北方の敵情を掴む',
        diplomacy: '第三国との摩擦を避ける', economy: '北方の産業基盤を固める' }
    },
    generic: {
      id: 'generic', title: '月次会議',
      lines: [
        '議長「今月の重点について、各担当の意見を聞く」',
        '軍備担当「艦艇と装備の補充を進めるべきです」',
        '作戦担当「他国の情勢を掴み、備えを整えるべきです」',
        '外交担当「主要国との関係を整え、摩擦を避けるべきです」',
        '経済担当「備蓄と生産の基盤を固めるべきです」',
        '議長「意見は分かれた。今月、何を最優先とするか」'
      ],
      labels: { armament: '軍備', operations: '作戦', diplomacy: '外交', economy: '経済' }
    }
  };
  const COUNCIL_SCENE_BY_ID = Object.create(null);
  Object.values(COUNCIL_MILESTONES).forEach((s) => { COUNCIL_SCENE_BY_ID[s.id] = s; });
  Object.values(COUNCIL_GENERIC_SCENES).forEach((s) => { COUNCIL_SCENE_BY_ID[s.id] = s; });


  // 代表イベント（試作）。choices の stance は AI選択の重みに使う
  // （aggressive=強硬・拡大、balanced=中間、cautious=慎重・限定）。
  // effects: relation は日本と相手国の関係値の増減、guerrilla は
  // 中国占領地の游撃圧の増減。flag は分岐の記録。
  const EVENTS = [
    {
      id: 'north_china_policy_1935', year: 1935, month: 6, windowMonths: 12,
      title: '華北工作の方針',
      body: '満州事変の後、華北の扱いをめぐって現地と東京の思惑が交錯しています。華北分離工作を強く進めるか、緩やかに進めるか、それとも現状維持に留めるか。',
      choices: [
        { id: 'push', label: '華北分離工作を強く進める', stance: 'aggressive', flag: 'northChinaPush',
          text: '華北分離工作を強く進める方針を決めました。中国との関係は悪化し、占領地の治安負担も増えます。',
          effects: { relation: { CN: -8, US: -3, UK: -3 }, guerrilla: 3, stock: { food: 30 } } },
        { id: 'gradual', label: '緩やかに進める', stance: 'balanced', flag: 'northChinaGradual',
          text: '華北への働きかけは緩やかに進める方針を決めました。摩擦は残りますが、列国との関係悪化は抑えられます。',
          effects: { relation: { CN: -3 }, guerrilla: 1 } },
        { id: 'hold', label: '現状維持に留める', stance: 'cautious', flag: 'northChinaHold',
          text: '華北では現状維持に留める方針を決めました。中国・列国との関係は落ち着きますが、現地の不満は残ります。',
          effects: { relation: { CN: 4, US: 2, UK: 2 }, guerrilla: -2 } }
      ]
    },
    {
      id: 'national_policy_1936', year: 1936, month: 3, windowMonths: 12,
      title: '事件後の政局と軍備方針',
      body: '二月末の事件を経て、国策の重点をどこに置くかが問われています。陸軍の統制と軍備を優先するか、海軍・経済との均衡を図るか、財政規律を重んじるか。',
      choices: [
        { id: 'army_first', label: '陸軍の統制と軍備を優先する', stance: 'aggressive', flag: 'policyArmyFirst',
          text: '陸軍の統制と軍備を優先する国策を決めました。月次会議で軍備目標を選んだ月のボーナスが大きくなりますが、財政と外交への目配りは薄くなります。',
          effects: { relation: { US: -2, UK: -2 }, councilBias: 'armament' } },
        { id: 'balanced', label: '海軍・経済との均衡を図る', stance: 'balanced', flag: 'policyBalanced',
          text: '海軍・経済との均衡を図る国策を決めました。突出した効果はありませんが、どの会議目標も選びやすくなります。',
          effects: { relation: { US: 1, UK: 1 } } },
        { id: 'fiscal', label: '財政規律を重んじる', stance: 'cautious', flag: 'policyFiscal',
          text: '財政規律を重んじる国策を決めました。月次会議で経済目標を選んだ月のボーナスが大きくなり、列国との関係も落ち着きます。',
          effects: { relation: { US: 3, UK: 3 }, councilBias: 'economy' } }
      ]
    },
    {
      id: 'china_war_scope_1937', year: 1937, month: 8, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair || global.SolomonHistorical.isWarPair('JP', 'CN', state),
      title: '日中戦争の範囲',
      body: '盧溝橋事件を機に日中の戦火が広がっています。戦線をどこまで広げるか。拡大して決着を急ぐか、華北に限定するか、早期収拾の道を探るか。この選択は、後の援蒋ルートへの圧力のかけ方にも響きます。',
      choices: [
        { id: 'expand', label: '戦線を拡大して決着を急ぐ', stance: 'aggressive', flag: 'chinaWarExpand',
          text: '戦線を拡大して決着を急ぐ方針を決めました。占領地の治安負担は増え、米英との関係も悪化します。',
          effects: { relation: { US: -6, UK: -6 }, guerrilla: 6, councilBias: 'operations' } },
        { id: 'limited', label: '華北に限定する', stance: 'balanced', flag: 'chinaWarLimited',
          text: '戦線は華北に限定する方針を決めました。負担は抑えられますが、決着は遠のきます。',
          effects: { relation: { US: -2, UK: -2 }, guerrilla: 2 } },
        { id: 'settle', label: '早期収拾の道を探る', stance: 'cautious', flag: 'chinaWarSettle',
          text: '早期収拾の道を探る方針を決めました。米英との関係は落ち着きますが、現地軍の不満は残ります。',
          effects: { relation: { US: 4, UK: 4 }, guerrilla: -3 } }
      ]
    },
    {
      id: 'aid_route_pressure_1938', year: 1938, month: 10, windowMonths: 14,
      title: '援蒋ルートへの圧力',
      body: '広州を押さえたことで、香港・仏印経由の援蒋ルートへ圧力をかける余地が生まれました。外交圧力に留めるか、軍事的な遮断の準備を進めるか、静観するか。',
      // 条件型: 広州の所有が前提（史実の広州占領は1938年10月）
      condition: (state) => (state.bases || []).some((b) => b.id === 'guangzhou' && b.owner === 'JP')
        && state.historical?.decisionsDone?.northern_indochina !== 'accepted',
      conditionNote: '広州を押さえていることが前提です。',
      choices: [
        { id: 'diplomatic', label: '外交圧力に留める', stance: 'balanced', flag: 'aidRouteDiplomatic',
          text: '援蒋ルートへは外交圧力に留める方針を決めました。列国との摩擦は小さいままです。',
          effects: { relation: { UK: -3, FR: -3 }, guerrilla: -1 } },
        { id: 'military', label: '軍事的な遮断の準備を進める', stance: 'aggressive', flag: 'aidRouteMilitary',
          text: '援蒋ルートの軍事的な遮断の準備を進める方針を決めました。中国側への補給は細り治安負担は減りますが、英仏との関係は悪化します。',
          effects: { relation: { UK: -7, FR: -7, US: -4 }, guerrilla: -3, stock: { ammo: 30 } } },
        { id: 'watch', label: '静観する', stance: 'cautious', flag: 'aidRouteWatch',
          text: '援蒋ルートについては静観する方針を決めました。列国との関係は落ち着きますが、中国への補給は続きます。',
          effects: { relation: { UK: 2, FR: 2 }, guerrilla: 2 } }
      ]
    },
    {
      id: 'soviet_policy_1939', year: 1939, month: 6, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair?.('JP', 'SU', state),
      title: '対ソ方針',
      body: '満蒙国境で日ソ両軍の衝突が続いています。北方への備えを厚くするか、南方への備えに回すか、静観するか。この選択は、後の南方進出の範囲にも響きます。',
      choices: [
        { id: 'north', label: '北方への備えを厚くする', stance: 'aggressive', flag: 'sovietNorth',
          text: '北方への備えを厚くする方針を決めました。ソ連との関係は悪化します。',
          effects: { relation: { SU: -8 }, stock: { ammo: 30 } } },
        { id: 'south', label: '南方への備えに回す', stance: 'balanced', flag: 'sovietSouth',
          text: '備えは南方へ回す方針を決めました。ソ連との摩擦は抑えられますが、米英は警戒します。',
          effects: { relation: { SU: 2, US: -3, UK: -3 } } },
        { id: 'watch', label: '静観する', stance: 'cautious', flag: 'sovietWatch',
          text: '対ソ方針は静観と決めました。関係は落ち着きます。',
          effects: { relation: { SU: 4 } } }
      ]
    },
    {
      id: 'southern_scope_1940', year: 1940, month: 7, windowMonths: 12,
      condition: (state) => !['US', 'UK', 'NL'].some((x) => global.SolomonHistorical?.isWarPair?.('JP', x, state)),
      title: '南方進出の範囲',
      body: 'フランスとオランダの本国が陥落し、欧州の情勢が大きく動く中、南方へどこまで踏み込むかが問われています。仏印・タイ方面に限定するか、蘭印・マレーまで視野に入れるか、見送るか。進駐や同盟そのものの判断は、従来どおり個別の判断事項で決めます。',
      choices: [
        { id: 'limited', label: '仏印・タイ方面に限定する', stance: 'balanced', flag: 'southernLimited',
          text: '南方進出は仏印・タイ方面に限定する方針を決めました。',
          effects: { relation: { US: -3, UK: -3, NL: -2 } } },
        { id: 'wide', label: '蘭印・マレーまで視野に入れる', stance: 'aggressive', flag: 'southernWide',
          text: '蘭印・マレーまで視野に入れる方針を決めました。米英蘭は強く警戒します。',
          effects: { relation: { US: -7, UK: -7, NL: -7 }, stock: { iron: 20 } } },
        { id: 'defer', label: '南方進出を見送る', stance: 'cautious', flag: 'southernDefer',
          text: '南方進出を見送る方針を決めました。米英との関係は落ち着きます。',
          effects: { relation: { US: 4, UK: 4, NL: 3 } } }
      ]
    },
    {
      id: 'us_negotiation_1941', year: 1941, month: 4, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair?.('JP', 'US', state),
      title: '対米交渉の姿勢',
      body: '米国との交渉が始まっています。三国同盟、中国からの撤兵、仏印進出、通商と石油が争点です。妥協の道を探るか、強硬な姿勢を維持するか、時間稼ぎに徹するか。開戦そのものはここでは決めません。',
      choices: [
        { id: 'compromise', label: '妥協の道を探る', stance: 'cautious', flag: 'usCompromise',
          text: '米国との妥協の道を探る姿勢を決めました。関係は少し落ち着きます。',
          effects: { relation: { US: 6, UK: 2 } } },
        { id: 'firm', label: '強硬な姿勢を維持する', stance: 'aggressive', flag: 'usFirm',
          text: '米国に対して強硬な姿勢を維持すると決めました。関係は悪化します。',
          effects: { relation: { US: -8, UK: -3 }, councilBias: 'armament' } },
        { id: 'stall', label: '時間稼ぎに徹する', stance: 'balanced', flag: 'usStall',
          text: '対米交渉は時間稼ぎに徹すると決めました。関係は大きく動きません。',
          effects: { relation: { US: -2 } } }
      ]
    }
  ];
  const EVENT_BY_ID = Object.create(null);
  EVENTS.forEach((e) => { EVENT_BY_ID[e.id] = e; });
  const RECORD_CAP = 120;

  function monthKey(year, month) { return `${year}-${month}`; }
  function monthsBetween(y1, m1, y2, m2) { return (y2 - y1) * 12 + (m2 - m1); }

  // 状態の補完と改竄耐性。未知のイベント・選択肢・重点は落とす。
  // 正規化済みオブジェクトは同一参照を返す（呼び出し側が保持した参照と
  // state 側がずれて記録が消える事故を防ぐ。2027-01-02実測で検出）。
  const normalizedStates = new WeakSet();
  function ensureHistoryEvents(state) {
    if (!state || typeof state !== 'object') return null;
    if (state.historyEvents && normalizedStates.has(state.historyEvents)) return state.historyEvents;
    const raw = (state.historyEvents && typeof state.historyEvents === 'object'
      && !Array.isArray(state.historyEvents)) ? state.historyEvents : {};
    const he = {
      pending: [], pendingSince: {}, done: {}, flags: {}, record: [],
      council: { lastMonth: null, focus: null, history: [], goals: [], goalHistory: [] },
      councilPending: null, aiFocus: {}, councilBias: null,
      migrated: raw.migrated === true
    };
    const validMonthKey = (v) => {
      const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{1,2})$/);
      return Boolean(m) && Number(m[1]) >= 1935 && Number(m[1]) <= 1960
        && Number(m[2]) >= 1 && Number(m[2]) <= 12;
    };
    const seen = new Set();
    (Array.isArray(raw.pending) ? raw.pending : []).forEach((id) => {
      if (EVENT_BY_ID[id] && !seen.has(id)) { seen.add(id); he.pending.push(id); }
    });
    he.pending.forEach((id) => {
      const t = Math.floor(Number(raw.pendingSince?.[id]));
      const now = state.currentTurn || 1;
      he.pendingSince[id] = Number.isFinite(t) && t > 0 && t <= now ? t : now;
    });
    if (raw.done && typeof raw.done === 'object') {
      Object.entries(raw.done).forEach(([id, choiceId]) => {
        const def = EVENT_BY_ID[id];
        if (def && (choiceId === 'expired' || def.choices.some((c) => c.id === choiceId))) he.done[id] = choiceId;
      });
    }
    he.pending = he.pending.filter((id) => !he.done[id]);
    if (raw.flags && typeof raw.flags === 'object') {
      const known = new Set(EVENTS.flatMap((e) => e.choices.map((c) => c.flag)));
      Object.entries(raw.flags).forEach(([k, v]) => { if (known.has(k) && v === true) he.flags[k] = true; });
    }
    if (Array.isArray(raw.record)) {
      he.record = raw.record.filter((r) => r && typeof r === 'object'
        && typeof r.title === 'string' && typeof r.text === 'string')
        .slice(-RECORD_CAP)
        .map((r) => ({
          year: clamp(Math.floor(Number(r.year)) || 1935, 1935, 1960),
          month: clamp(Math.floor(Number(r.month)) || 1, 1, 12),
          title: r.title.replace(/[<>]/g, '').slice(0, 80), text: r.text.replace(/[<>]/g, '').slice(0, 300)
        }));
    }
    const rc = (raw.council && typeof raw.council === 'object') ? raw.council : {};
    // 現在年月より未来の月キーは改竄として落とす（未来の会議が開いたり、
    // 会議が長期間開かなくなったりするのを防ぐ。2027-01-02監査）。
    const eraIdx = (state.eraYear || 1935) * 12 + (state.eraMonth || 1);
    const monthIdxOf = (v) => { const [y, m] = String(v).split('-').map(Number); return y * 12 + m; };
    const validPastMonth = (v) => validMonthKey(v) && monthIdxOf(v) <= eraIdx;
    he.council.lastMonth = validPastMonth(rc.lastMonth) ? rc.lastMonth : null;
    // 1935年1月専用キー（manchuria等）は日本担当の1935年1月だけ。
    // 非日本担当や他月へ改竄で入れても五相会議のラベルを漏らさない
    // （2027-01-02月次会議監査）。
    const JAN_ONLY_KEYS = ['manchuria', 'north_china', 'fiscal'];
    const validFocus = (focus, month) => ALL_COUNCIL_KEYS.includes(focus)
      && (!JAN_ONLY_KEYS.includes(focus)
        || ((state.playerSide || 'JP') === 'JP' && month === '1935-1'));
    he.council.focus = validFocus(rc.focus, he.council.lastMonth) ? rc.focus : null;
    he.council.history = (Array.isArray(rc.history) ? rc.history : [])
      .filter((r) => r && validPastMonth(r.month)
        && (r.focus === null || ALL_COUNCIL_KEYS.includes(r.focus)))
      .slice(-RECORD_CAP)
      .map((r) => ({ month: r.month, focus: validFocus(r.focus, r.month) ? r.focus : null }));
    // 会議目標の正規化: 既知の種類・月・数値範囲だけを残す。ボーナスは
    // 保存値でなく種類とキーから決まるため、改竄で量は増やせない。
    const cleanText = (v, max) => (typeof v === 'string' ? v.replace(/[<>]/g, '').slice(0, max) : '');
    const cleanIdList = (v, cap) => [...new Set((Array.isArray(v) ? v : [])
      .filter((x) => typeof x === 'string' && x.length <= 80))].slice(0, cap);
    const cleanGoal = (g, finished) => {
      if (!g || typeof g !== 'object' || !GOAL_KINDS.includes(g.kind)
        || !ALL_COUNCIL_KEYS.includes(g.key) || !validPastMonth(g.month)
        || !validMonthKey(g.deadlineMonth)) return null;
      // 目標は月・キー・担当陣営から決まる正規の組み合わせだけを残す。
      // 種類・期限・目標値・ボーナス量の改竄や、達成済み目標を進行中へ
      // 戻しての二重付与を防ぐ（2027-01-02監査）。
      const side = state.playerSide || 'JP';
      if (g.side && g.side !== side) return null;
      const jan1935 = g.month === '1935-1' && side === 'JP';
      const spec = (() => {
        if (g.key === 'manchuria') return jan1935
          ? { kind: 'dalian_industry', deadlineMonth: '1935-12', targets: [1], bonuses: [0] } : null;
        if (g.key === 'north_china') return jan1935
          ? { kind: 'north_china_intel', deadlineMonth: '1935-12', targets: [3], bonuses: [0] } : null;
        if (g.key === 'fiscal') return jan1935
          ? { kind: 'stock_growth', deadlineMonth: '1935-1', targets: null, bonuses: [200], growth: 1.10 } : null;
        if (jan1935 && g.key !== 'armament') return null;
        if (g.key === 'armament') return jan1935
          ? { kind: 'ship_keel', deadlineMonth: '1935-12', targets: [3], bonuses: [10] }
          : { kind: 'ship_keel', deadlineMonth: g.month, targets: [1, 2], bonuses: [60, 90, 120, 180] };
        if (g.key === 'operations') return { kind: 'intel_any', deadlineMonth: g.month, targets: [1, 2], bonuses: [60, 90, 120, 180] };
        if (g.key === 'diplomacy') return { kind: 'relation_gain', deadlineMonth: g.month, targets: [2], bonuses: [20, 30] };
        if (g.key === 'economy') return { kind: 'stock_growth', deadlineMonth: g.month, targets: null, bonuses: [60, 90], growth: 1.05 };
        return null;
      })();
      if (!spec || g.kind !== spec.kind || g.deadlineMonth !== spec.deadlineMonth) return null;
      const baselineValue = clamp(Number(g.baselineValue) || 0, 0, 1e12);
      let target;
      if (spec.kind === 'stock_growth') {
        if (!(baselineValue > 0)) return null;
        target = baselineValue * spec.growth;
        // 財政目標の旧仕様（+5%）で保存された進行中目標は+10%へ移行する
        const legacyTarget = g.key === 'fiscal' ? baselineValue * 1.05 : null;
        const savedTarget = Number(g.target) || 0;
        const matches = (t) => Math.abs(savedTarget - t) <= Math.max(1, t * 0.001);
        if (!matches(target) && !(legacyTarget && matches(legacyTarget))) return null;
      } else {
        target = Number(g.target);
        if (!spec.targets.includes(target)) return null;
      }
      const bonusAmount = Math.floor(Number(g.bonusAmount)) || 0;
      if (!spec.bonuses.includes(bonusAmount)) return null;
      // 平時/戦時で目標とボーナスは対になる（起工1隻に戦時分は付かない）
      if ((spec.kind === 'ship_keel' || spec.kind === 'intel_any') && !jan1935
        && ((target === 1 && bonusAmount > 90) || (target === 2 && bonusAmount < 120))) return null;
      const baselineLevels = {};
      if (g.baselineLevels && typeof g.baselineLevels === 'object') {
        Object.entries(g.baselineLevels).slice(0, 450).forEach(([id, lv]) => {
          if (typeof id === 'string' && id.length <= 80 && id !== '__proto__'
            && (spec.kind !== 'north_china_intel' || NORTH_CHINA_BASE_IDS.includes(id))) {
            baselineLevels[id] = clamp(Math.floor(Number(lv)) || 0, 0, 2);
          }
        });
      }
      const baselineRelations = {};
      if (g.baselineRelations && typeof g.baselineRelations === 'object') {
        Object.entries(g.baselineRelations).slice(0, 20).forEach(([partner, v]) => {
          if (DIPLOMACY_PARTNERS.includes(partner) && partner !== side) {
            baselineRelations[partner] = clamp(Number(v) || 0, -100, 100);
          }
        });
      }
      // 進行中目標の進捗・数えた件数は目標未満のはず（達した時点で
      // 達成へ遷移するため）。改竄で即時達成にしないよう切り詰める。
      let progress = clamp(Number(g.progress) || 0, 0, 1e12);
      if (!finished && progress >= target) progress = Math.max(0, target - (spec.kind === 'stock_growth' ? 1 : 1));
      let countedIds = cleanIdList(g.countedIds, 450);
      if (spec.kind === 'north_china_intel') {
        countedIds = countedIds.filter((id) => NORTH_CHINA_BASE_IDS.includes(id));
      }
      if (!finished && (spec.kind === 'north_china_intel' || spec.kind === 'intel_any')) {
        // 現在の情報レベルが基準を超えていない拠点は数えたことにしない
        countedIds = countedIds.filter((id) => {
          const b = (state.bases || []).find((x) => x.id === id);
          return b && intelLevelOf(b, side) > (baselineLevels[id] || 0);
        }).slice(0, Math.max(0, target - 1));
        progress = countedIds.length;
      }
      let countedJobIds = cleanIdList(g.countedJobIds, 300);
      if (!finished && spec.kind === 'ship_keel') {
        countedJobIds = countedJobIds.slice(0, Math.max(0, target - 1));
        progress = countedJobIds.length;
      }
      if (spec.kind === 'dalian_industry' && baselineValue > 200) return null;
      // 表示文は保存値でなく正規の内容から組み直す（表示と実付与の一致）
      const janChoice = jan1935 ? JAN_1935_COUNCIL.choices.find((c) => c.key === g.key) : null;
      const [gy, gm] = g.month.split('-').map(Number);
      const homeName = homeBase(state, side)?.short || (side === 'JP' ? '本土' : '本国');
      // 場面ID: 節目はその月だけ、汎用は選択時点の戦況を保持する。
      // 未知・月違いの節目は汎用表示へ落とす（量は場面で増えない）。
      let sceneId = null;
      if (!jan1935 && typeof g.sceneId === 'string') {
        const sc = COUNCIL_SCENE_BY_ID[g.sceneId];
        // 場面は担当陣営と一致するものだけ（日本専用場面を非日本担当へ、
        // 非日本用genericを日本担当へ改竄で持ち込めない。2027-01-02監査）
        const sceneSideOk = side === 'JP'
          ? g.sceneId !== 'generic'
          : g.sceneId === 'generic';
        if (sc && sceneSideOk && (COUNCIL_GENERIC_SCENES[g.sceneId]
          || COUNCIL_MILESTONES[g.month]?.id === g.sceneId)) sceneId = g.sceneId;
      }
      const scene = sceneId ? COUNCIL_SCENE_BY_ID[sceneId] : null;
      const genericText = goalTextsFor(g.key, gy, gm, target, bonusAmount, homeName);
      return {
        sceneId,
        id: `${g.month}:${g.key}`,
        month: g.month, deadlineMonth: spec.deadlineMonth, key: g.key, kind: spec.kind,
        side,
        label: janChoice?.label || scene?.labels?.[g.key] || COUNCIL_FOCUSES[g.key]?.label || g.key,
        goalText: janChoice?.goalText || genericText[0],
        bonusText: janChoice?.bonusText || genericText[1],
        target, progress, baselineValue,
        baselineLevels, baselineRelations,
        baselineJobIds: cleanIdList(g.baselineJobIds, 300),
        countedIds, countedJobIds,
        excludedIds: cleanIdList(g.excludedIds, 450),
        bonusAmount,
        status: finished
          ? (g.status === 'achieved' ? 'achieved' : 'missed') : 'active',
        resultText: cleanText(g.resultText, 300),
        resultMonth: validPastMonth(g.resultMonth) ? g.resultMonth : null
      };
    };
    const dedupeGoals = (list) => {
      const seenIds = new Set();
      return list.filter((g) => g && !seenIds.has(g.id) && seenIds.add(g.id));
    };
    he.council.goalHistory = dedupeGoals((Array.isArray(rc.goalHistory) ? rc.goalHistory : [])
      .map((g) => cleanGoal(g, true))).slice(-RECORD_CAP);
    const finishedIds = new Set(he.council.goalHistory.map((g) => g.id));
    he.council.goals = dedupeGoals((Array.isArray(rc.goals) ? rc.goals : [])
      .map((g) => cleanGoal(g, false)))
      .filter((g) => !finishedIds.has(g.id)).slice(-4);
    // 会議の未決は当月だけ（正規経路では月替わりで置換される）。
    // 過去月のpendingを改竄で残して昔の会議（1935年1月五相会議含む）
    // を再び開かせない（2027-01-02月次会議監査）。
    he.councilPending = (validPastMonth(raw.councilPending)
      && monthIdxOf(raw.councilPending) === eraIdx) ? raw.councilPending : null;
    he.councilBias = COUNCIL_FOCUS_KEYS.includes(raw.councilBias) ? raw.councilBias : null;
    if (raw.aiFocus && typeof raw.aiFocus === 'object') {
      Object.entries(raw.aiFocus).forEach(([side, focus]) => {
        const factions = global.SolomonConstants?.ALL_FACTIONS;
        if ((!factions || factions.includes(side)) && COUNCIL_FOCUS_KEYS.includes(focus)) he.aiFocus[side] = focus;
      });
    }
    state.historyEvents = he;
    normalizedStates.add(he);
    return he;
  }

  function relationDelta(state, partner, delta) {
    const hist = global.SolomonHistorical;
    if (!hist?.pair || !delta) return;
    const p = hist.pair(state, 'JP', partner);
    if (p && typeof p === 'object') p.relation = clamp((Number.isFinite(p.relation) ? p.relation : 0) + delta, -100, 100);
  }

  function applyChoiceEffects(state, def, choice) {
    const he = ensureHistoryEvents(state);
    const eff = choice.effects || {};
    Object.entries(eff.relation || {}).forEach(([partner, delta]) => relationDelta(state, partner, delta));
    if (eff.guerrilla && state.historical?.china) {
      state.historical.china.guerrillaPressure = clamp(
        (state.historical.china.guerrillaPressure || 0) + eff.guerrilla, 5, 90);
    }
    if (choice.flag) he.flags[choice.flag] = true;
    if (eff.councilBias && COUNCIL_FOCUS_KEYS.includes(eff.councilBias)) he.councilBias = eff.councilBias;
    if (eff.stock) {
      const own = (state.bases || []).filter((b) => b.owner === 'JP');
      const home = own.reduce((a, b) => ((b.population || 0) > (a?.population || 0) ? b : a), null);
      if (home) Object.entries(eff.stock).forEach(([k, v]) => {
        home[k] = (Number.isFinite(home[k]) ? home[k] : 0) + v;
      });
    }
    // 分岐の連動: 対ソ方針が南方進出の警戒度を変える
    if (def.id === 'southern_scope_1940' && choice.id === 'wide' && he.flags.sovietSouth) {
      relationDelta(state, 'US', 2); relationDelta(state, 'UK', 2);
    }
    if (def.id === 'southern_scope_1940' && choice.id === 'defer' && he.flags.sovietNorth) {
      relationDelta(state, 'SU', -2);
    }
    // 分岐の連動: 南方広範囲の後に強硬姿勢を取ると警戒が強まる
    if (def.id === 'us_negotiation_1941' && choice.id === 'firm' && he.flags.southernWide) {
      relationDelta(state, 'US', -2);
    }
    // 分岐の連動: 援蒋ルート圧力は、日中戦争の範囲の選択で効きが変わる
    if (def.id === 'aid_route_pressure_1938' && choice.id === 'military'
      && he.flags.chinaWarExpand && state.historical?.china) {
      state.historical.china.guerrillaPressure = clamp(
        state.historical.china.guerrillaPressure - 2, 5, 90);
    }
  }

  // AIの選択: 国家個性（攻勢意欲・慎重さ）と今月の会議重点で重み付けする。
  // 敵の選択の正確な理由・数値はプレイヤーへ出さない。
  function aiChoose(state, def) {
    const pers = global.SolomonStrategicAI?.aiPersonality?.(state, 'JP') || {};
    const aggression = Number.isFinite(pers.aggression) ? pers.aggression : 0.2;
    const caution = Number.isFinite(pers.caution) ? pers.caution : 0.2;
    const heAi = ensureHistoryEvents(state);
    const focus = heAi.aiFocus.JP
      || ((state.playerSide || 'JP') === 'JP'
        && heAi.council.lastMonth === monthKey(state.eraYear || 1935, state.eraMonth || 1)
        ? heAi.council.focus : null);
    const weights = def.choices.map((c) => {
      let w = 1;
      if (c.stance === 'aggressive') w += Math.max(0, aggression) * 1.6;
      if (c.stance === 'cautious') w += Math.max(0, caution) * 1.6;
      if (focus === 'diplomacy' && c.stance === 'cautious') w += 0.5;
      if (focus === 'armament' && c.stance === 'aggressive') w += 0.5;
      return Math.max(0.05, w);
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rngRandom() * total;
    for (let i = 0; i < def.choices.length; i++) { r -= weights[i]; if (r <= 0) return def.choices[i]; }
    return def.choices[def.choices.length - 1];
  }

  function resolveEvent(state, id, choiceId, logs, byAi) {
    const he = ensureHistoryEvents(state);
    const def = EVENT_BY_ID[id];
    if (!def || he.done[id]) return { ok: false, reason: 'この判断はすでに終わっています。' };
    const choice = def.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, reason: 'その選択肢はありません。' };
    if (!byAi && !he.pending.includes(id)) return { ok: false, reason: 'この判断はまだ提示されていません。' };
    he.pending = he.pending.filter((x) => x !== id);
    delete he.pendingSince[id];
    he.done[id] = choice.id;
    applyChoiceEffects(state, def, choice);
    const year = state.eraYear || def.year, month = state.eraMonth || def.month;
    const overviewOnly = (state.playerSide || 'JP') !== 'JP';
    he.record.push({ year, month, title: def.title,
      text: overviewOnly ? '日本がこの節目の方針を固めた模様です（概況のみ）。' : choice.text });
    if (he.record.length > RECORD_CAP) he.record = he.record.slice(-RECORD_CAP);
    // 公知の方向だけを出す（正確な効果量は出さない）。非日本プレイヤーへは概況のみ。
    logs?.push(overviewOnly
      ? `【歴史の分岐】「${def.title}」について日本が方針を固めた模様です。`
      : `【歴史の分岐】${def.title}: ${choice.label}。`);
    return { ok: true, choice, byAi: Boolean(byAi) };
  }

  function chooseEvent(state, id, choiceId, logs = []) {
    return resolveEvent(state, id, choiceId, logs, false);
  }

  // ---- 月次会議の目標・ボーナス ----
  // 選択自体ではステータスを変えず、目標だけを設定する。進捗は
  // 選択時点の基準値との差で測り、達成時に一度だけボーナスを付ける。
  // 未達成でもマイナスはない。AI陣営の会議は概況のみで効果を持たない。
  const RESOURCE_KEYS_FALLBACK = ['crudeOil', 'heavyOil', 'diesel', 'avgas',
    'ironOre', 'scrapIron', 'iron', 'bauxite', 'aluminum', 'cement', 'coal',
    'machineTools', 'ammo', 'food', 'water'];
  const resourceKeys = () => global.SolomonConstants?.RESOURCE_KEYS || RESOURCE_KEYS_FALLBACK;
  const baseById = (state, id) => (state.bases || []).find((b) => b.id === id) || null;
  function homeBase(state, side) {
    const own = (state.bases || []).filter((b) => b.owner === side);
    if (!own.length) return null;
    // 「本土の最大拠点」は本土拠点を優先する（占領した大都市へ
    // ボーナスが入らないように。2027-01-02監査）。本土が全て
    // 失陥した場合は残る所有拠点の最大へ振り替える。
    const isHomeland = global.SolomonStrategicWorld?.isHomelandBase;
    const homeland = own.filter((b) => (isHomeland
      ? isHomeland(b, side)
      : side === 'JP' && b.zoneId === 'zone_home_islands'));
    const pool = homeland.length ? homeland : own;
    return pool.reduce((a, b) => ((b.population || 0) > (a.population || 0) ? b : a), pool[0]);
  }
  function stockTotal(state, side) {
    const keys = resourceKeys();
    return (state.bases || []).filter((b) => b.owner === side)
      .reduce((sum, b) => sum + keys.reduce(
        (a, k) => a + (Number.isFinite(b[k]) ? Math.max(0, b[k]) : 0), 0), 0);
  }
  const industryTotal = (base) => Object.values(base?.industry || {})
    .reduce((a, v) => a + (Number.isFinite(v) ? Math.max(0, v) : 0), 0);
  const intelLevelOf = (base, side) => clamp(
    Math.floor(Number(base?.intel?.[side]?.detailLevel)) || 0, 0, 2);
  // 起工済み艦艇ジョブ（商船・徴用などの kind 付きは艦艇起工に数えない）
  const keelJobIds = (state, side) => (state.buildQueue || [])
    .filter((q) => q && q.owner === side && q.classKey && !q.kind && typeof q.id === 'string')
    .map((q) => q.id);
  const relationOf = (state, side, partner) => {
    const pr = global.SolomonHistorical?.pair?.(state, side, partner);
    return Number.isFinite(pr?.relation) ? pr.relation : 0;
  };
  const isAtWar = (state, side) => (global.SolomonConstants?.ALL_FACTIONS || [])
    .some((other) => other !== side
      && global.SolomonHistorical?.isWarPair?.(side, other, state));
  const DIPLOMACY_PARTNERS = ['JP', 'US', 'UK', 'CN', 'SU', 'DE', 'FR', 'IT', 'NL'];

  // 汎用目標の表示文（場面ラベルと組み合わせて使う正規の文面）
  function goalTextsFor(key, gy, gm, target, bonusAmount, homeName) {
    return {
      armament: [`目標: ${gy}年${gm}月中に艦艇${target}隻を起工する（完成でなく起工でよい）`,
        `達成ボーナス: 弾薬+${bonusAmount}（受け取り先: ${homeName}）`],
      operations: [`目標: ${gy}年${gm}月中に他国拠点${target}か所の情報レベルを上げる`,
        `達成ボーナス: 糧食+${bonusAmount}（受け取り先: ${homeName}）`],
      diplomacy: [`目標: ${gy}年${gm}月中に交戦していない主要国との関係を2以上改善する`,
        `達成ボーナス: 工作機械+${bonusAmount}（受け取り先: ${homeName}）`],
      economy: [`目標: ${gy}年${gm}月中に備蓄合計を現在より5%増やす`,
        `達成ボーナス: 鉄鋼+${bonusAmount}（受け取り先: ${homeName}）`]
    }[key] || ['', ''];
  }

  // 会議の場面判定: 節目の月は専用文章（条件を満たす場合のみ）、
  // それ以外は戦況別の汎用文章。敵の真値は使わず、自国の交戦相手と
  // 所有拠点数だけで決める。
  function councilSceneFor(state, monthStr) {
    const side = state.playerSide || 'JP';
    const [y, mo] = String(monthStr).split('-').map(Number);
    const title = `${y}年${mo}月 月次会議`;
    if (side !== 'JP') {
      const g = COUNCIL_GENERIC_SCENES.generic;
      return { id: g.id, title, lines: g.lines.slice(), labels: g.labels };
    }
    const wp = (other) => Boolean(global.SolomonHistorical?.isWarPair?.('JP', other, state));
    const milestone = COUNCIL_MILESTONES[monthStr];
    // 節目文章の史実前提を条件で守る（2027-01-02歴史考証修正）。
    // 判断事項の結果（日ソ中立条約・三国同盟・北部仏印進駐）や拠点所有と
    // 矛盾する世界では専用文章を出さず、戦況別汎用へ落とす。
    const histFlags = state.historical?.flags || {};
    const decisionsDone = state.historical?.decisionsDone || {};
    const chinaWar = wp('CN') || wp('CCP');
    const tripartiteDone = (histFlags.tripartite === true
      || decisionsDone.tripartite === 'accepted') && !wp('DE') && !wp('IT');
    const baseOwner = (id) => (state.bases || []).find((b) => b.id === id)?.owner;
    const conditionMet = milestone && {
      any: true,
      china_war: chinaWar,
      pacific_war: wp('US'),
      no_pacific_war: !wp('US') && !wp('UK'),
      no_southern_war: !wp('US') && !wp('UK') && !wp('NL'),
      // 1940-7: 大陸戦線の維持を前提にするため日中交戦が要る
      southern_policy_1940: !wp('US') && !wp('UK') && !wp('NL') && chinaWar,
      // 1941-4: 日ソ中立条約・三国同盟・仏印進出・大陸戦線が前提。
      // 条約判断と同月のため、成立を確認できない月は汎用へ落とす
      negotiation_1941_4: !wp('US') && !wp('UK') && !wp('SU') && chinaWar
        && (histFlags.sovietNeutrality === true
          || decisionsDone.soviet_neutrality === 'accepted')
        && tripartiteDone
        && (histFlags.northernIndochina === true
          || decisionsDone.northern_indochina === 'accepted'),
      // 1941-9: 大陸戦線との両立が前提
      imperial_conference_1941_9: !wp('US') && !wp('UK') && chinaWar,
      // 1942-8: ソロモン上陸（ガダルカナル非日本所有）・大陸配分・同盟連携が前提
      solomon_1942_8: wp('US') && chinaWar && tripartiteDone
        && baseOwner('guadalcanal') !== 'JP',
      // 1943-9: 同盟国との連携が前提
      pacific_war_allied: wp('US') && tripartiteDone,
      // 1944-7: サイパン失陥（非日本所有）・同盟連携が前提
      saipan_1944_7: wp('US') && tripartiteDone && baseOwner('saipan') !== 'JP'
    }[milestone.condition];
    let scene;
    if (milestone && conditionMet) {
      scene = { id: milestone.id, title: milestone.title,
        lines: milestone.lines.slice(), labels: milestone.labels };
    } else {
      // 全陣営との交戦を網羅する（独・伊・泰のみとの交戦で平時文章に
      // ならないように。2027-01-02月次会議監査）
      const id = wp('US') ? 'pacific'
        : (wp('UK') || wp('NL') || wp('FR') || wp('AU')
          || wp('DE') || wp('IT') || wp('TH')) ? 'south'
          : (wp('CN') || wp('CCP')) ? 'china'
            : (wp('SU') || wp('MAN')) ? 'north' : 'peace';
      const g = COUNCIL_GENERIC_SCENES[id];
      scene = { id: g.id, title, lines: g.lines.slice(), labels: g.labels };
    }
    // 優勢・劣勢の一言（自国の所有拠点数だけを見る。発言は基本6行で、
    // この一言が付くと7行になる）。統帥部が出席しない閣議・五相会議・
    // 臨時閣議では出さず、連絡会議・連絡懇談会・御前会議と汎用の
    // 月次会議では参謀総長の一言とする（2027-01-02歴史考証修正）。
    // 閾値は静的な所有数のため、推移を断定しない表現にする。
    const staffAttends = !/閣議|五相会議/.test(scene.title);
    if (staffAttends && isAtWar(state, 'JP')) {
      const owned = (state.bases || []).filter((b) => b.owner === 'JP').length;
      if (owned >= 125) {
        scene.lines.splice(scene.lines.length - 1, 0,
          '参謀総長「占領地は広く、その維持と補給の持続が次の課題です」');
      } else if (owned <= 75) {
        scene.lines.splice(scene.lines.length - 1, 0,
          '参謀総長「占領地の維持は重く、国力の配分を誤れば防衛線の維持も難しくなります」');
      }
    }
    return scene;
  }

  // 会議の選択肢（1935年1月・日本担当だけ五相会議の4択、それ以外は
  // 節目の専用文章または戦況別汎用文章の4択）
  function councilChoices(state) {
    const he = ensureHistoryEvents(state);
    const side = state.playerSide || 'JP';
    if (he.councilPending === '1935-1' && side === 'JP') {
      return { title: JAN_1935_COUNCIL.title, lines: JAN_1935_COUNCIL.lines.slice(),
        sceneId: null, choices: JAN_1935_COUNCIL.choices.map((c) => ({ ...c })) };
    }
    const monthStr = he.councilPending || `${state.eraYear || 1935}-${state.eraMonth || 1}`;
    const [y, mo] = monthStr.split('-').map(Number);
    const war = isAtWar(state, side);
    const home = homeBase(state, side);
    const homeName = home?.short || (side === 'JP' ? '本土' : '本国');
    const bias = side === 'JP' ? ensureHistoryEvents(state).councilBias : null;
    const amt = (key, base) => Math.round(base * (bias === key ? 1.5 : 1));
    const scene = councilSceneFor(state, monthStr);
    const mk = (key, target, bonus) => {
      const [goalText, bonusText] = goalTextsFor(key, y, mo, target, bonus, homeName);
      return { key, label: scene.labels[key] || COUNCIL_FOCUSES[key].label, goalText, bonusText };
    };
    const choices = [
      mk('armament', war ? 2 : 1, amt('armament', war ? 120 : 60)),
      mk('operations', war ? 2 : 1, amt('operations', war ? 120 : 60)),
      mk('diplomacy', 2, amt('diplomacy', 20)),
      mk('economy', 0, amt('economy', 60))
    ];
    return { title: scene.title, lines: scene.lines, sceneId: scene.id, choices };
  }

  function makeCouncilGoal(state, month, key) {
    const side = state.playerSide || 'JP';
    const jan1935 = month === '1935-1' && side === 'JP';
    const war = isAtWar(state, side);
    const bias = side === 'JP' ? ensureHistoryEvents(state).councilBias : null;
    const amt = (base) => Math.round(base * (!jan1935 && bias === key ? 1.5 : 1));
    const council = councilChoices(state);
    const choice = council.choices.find((c) => c.key === key);
    const goal = {
      id: `${month}:${key}`, month, key, side, kind: null,
      sceneId: jan1935 ? null : council.sceneId,
      deadlineMonth: month, label: choice?.label || key,
      goalText: choice?.goalText || '', bonusText: choice?.bonusText || '',
      target: 1, progress: 0, baselineValue: 0, baselineLevels: {},
      baselineRelations: {}, baselineJobIds: [], countedIds: [],
      countedJobIds: [], excludedIds: [], bonusAmount: 0,
      status: 'active', resultText: '', resultMonth: null
    };
    if (jan1935 && key === 'manchuria') {
      goal.kind = 'dalian_industry'; goal.deadlineMonth = '1935-12';
      goal.baselineValue = industryTotal(baseById(state, 'dalian'));
    } else if (jan1935 && key === 'north_china') {
      goal.kind = 'north_china_intel'; goal.deadlineMonth = '1935-12'; goal.target = 3;
      NORTH_CHINA_BASE_IDS.forEach((id) => {
        const b = baseById(state, id);
        if (b) goal.baselineLevels[id] = intelLevelOf(b, side);
      });
    } else if (key === 'armament') {
      goal.kind = 'ship_keel';
      goal.target = jan1935 ? 3 : (war ? 2 : 1);
      if (jan1935) goal.deadlineMonth = '1935-12';
      goal.baselineJobIds = keelJobIds(state, side);
      goal.bonusAmount = jan1935 ? 10 : amt(war ? 120 : 60);
    } else if (jan1935 && key === 'fiscal') {
      goal.kind = 'stock_growth';
      goal.baselineValue = stockTotal(state, side);
      goal.target = goal.baselineValue * 1.10;
      goal.progress = goal.baselineValue;
      goal.bonusAmount = 200;
    } else if (key === 'operations') {
      goal.kind = 'intel_any'; goal.target = war ? 2 : 1;
      goal.bonusAmount = amt(war ? 120 : 60);
      (state.bases || []).forEach((b) => {
        if (b.owner === side || b.owner === 'NEUTRAL') return;
        const lv = intelLevelOf(b, side);
        if (lv >= 2) goal.excludedIds.push(b.id);
        else if (lv > 0) goal.baselineLevels[b.id] = lv;
      });
    } else if (key === 'diplomacy') {
      goal.kind = 'relation_gain'; goal.target = 2;
      goal.bonusAmount = amt(20);
      DIPLOMACY_PARTNERS.filter((p) => p !== side).forEach((p) => {
        if (!global.SolomonHistorical?.isWarPair?.(side, p, state)) {
          goal.baselineRelations[p] = relationOf(state, side, p);
        }
      });
    } else if (key === 'economy') {
      goal.kind = 'stock_growth';
      goal.baselineValue = stockTotal(state, side);
      goal.target = goal.baselineValue * 1.05;
      goal.progress = goal.baselineValue;
      goal.bonusAmount = amt(60);
    }
    return goal;
  }

  function goalProgressText(goal) {
    if (goal.kind === 'stock_growth') {
      const pct = goal.baselineValue > 0
        ? ((goal.progress / goal.baselineValue) - 1) * 100 : 0;
      const need = goal.baselineValue > 0
        ? Math.round(((goal.target / goal.baselineValue) - 1) * 100) : 0;
      return `備蓄合計 ${Math.round(goal.progress).toLocaleString()}（基準比 ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%／目標 +${need}%）`;
    }
    if (goal.kind === 'relation_gain') {
      return `関係改善 ${Math.max(0, goal.progress)}／${goal.target}`;
    }
    const unit = goal.kind === 'ship_keel' ? '隻起工'
      : goal.kind === 'dalian_industry' ? '施設建設' : 'か所';
    return `${Math.min(goal.progress, goal.target)}／${goal.target}${unit}`;
  }

  // 達成ボーナス付与。受け取り先を明示した文を返す。
  function applyGoalBonus(state, goal) {
    const side = goal.side || 'JP';
    const addStock = (base, items) => {
      if (!base) return '受け取り先の拠点がありません';
      Object.entries(items).forEach(([k, v]) => {
        base[k] = (Number.isFinite(base[k]) ? base[k] : 0) + v;
      });
      return base.short || base.name || base.id;
    };
    if (goal.kind === 'dalian_industry') {
      const dalian = baseById(state, 'dalian');
      const dest = (dalian && dalian.owner === side) ? dalian : homeBase(state, side);
      const name = addStock(dest, { iron: 500, cement: 500 });
      return `鉄鋼+500・セメント+500を${name}で受け取りました`;
    }
    if (goal.kind === 'north_china_intel') {
      const names = [];
      goal.countedIds.slice(0, 3).forEach((id) => {
        const b = baseById(state, id);
        if (!b) return;
        global.SolomonLogistics?.ensureBaseIntel?.(b);
        if (!b.intel) b.intel = {};
        if (!b.intel[side]) b.intel[side] = { detailLevel: intelLevelOf(b, side) };
        const snap = b.intel[side];
        snap.detailLevel = Math.min(2, (snap.detailLevel || 0) + 1);
        snap.lastDetailLevel = snap.detailLevel;
        snap.everInspected = true;
        snap.lastTurn = state.currentTurn || 1;
        if (snap.detailLevel >= 2) snap.detailReconTurn = state.currentTurn || 1;
        snap.estSource = '華北工作の報告';
        names.push(`${b.short || b.name}（情報レベル${snap.detailLevel}）`);
      });
      return `華北拠点の情報レベルがさらに上がりました: ${names.join('・')}`;
    }
    if (goal.kind === 'ship_keel' && goal.month === '1935-1' && side === 'JP') {
      if (!state.factions) state.factions = {};
      if (!state.factions[side]) state.factions[side] = {};
      const f = state.factions[side];
      f.doctrinePoints = Number(((Number.isFinite(f.doctrinePoints)
        ? f.doctrinePoints : 0) + 10).toFixed(2));
      return '戦訓ポイント+10を日本で受け取りました';
    }
    const item = goal.kind === 'ship_keel' ? ['ammo', '弾薬']
      : goal.kind === 'intel_any' ? ['food', '糧食']
        : goal.kind === 'relation_gain' || goal.key === 'fiscal'
          ? ['machineTools', '工作機械'] : ['iron', '鉄鋼'];
    const name = addStock(homeBase(state, side), { [item[0]]: goal.bonusAmount });
    return `${item[1]}+${goal.bonusAmount}を${name}で受け取りました`;
  }

  // 進行中目標の進捗を測り、達成・未達成を記録する。
  // 期限は月単位で、ターン粒度（3日）の都合上、期限翌月の最初の
  // 判定までは達成を認めるが、その判定で未達なら未達成として
  // 確定する（期限翌月の間ずっと達成扱いにしない。2027-01-02監査）。
  function evaluateCouncilGoals(state, year, month, logs = []) {
    const he = ensureHistoryEvents(state);
    if (!he.council.goals.length) return;
    const nowIdx = year * 12 + month;
    const stillActive = [];
    he.council.goals.forEach((goal) => {
      const [dy, dm] = goal.deadlineMonth.split('-').map(Number);
      const deadlineIdx = dy * 12 + dm;
      if (nowIdx <= deadlineIdx + 1) {
        if (goal.kind === 'dalian_industry') {
          const dalian = baseById(state, 'dalian');
          // 建設完了後に大連が失陥しても達成とし、ボーナスの受け取り先を
          // 本土最大拠点へ振り替える（applyGoalBonus側。2027-01-02監査で
          // 所有者条件があると振り替え経路に到達できないことを確認）。
          const cur = dalian ? industryTotal(dalian) - goal.baselineValue : 0;
          goal.progress = Math.max(goal.progress, Math.max(0, cur));
        } else if (goal.kind === 'north_china_intel' || goal.kind === 'intel_any') {
          const candidates = goal.kind === 'north_china_intel'
            ? NORTH_CHINA_BASE_IDS
            : (state.bases || []).filter((b) => b.owner !== goal.side
              && b.owner !== 'NEUTRAL').map((b) => b.id);
          candidates.forEach((id) => {
            if (goal.countedIds.includes(id) || goal.excludedIds.includes(id)) return;
            const b = baseById(state, id);
            if (b && intelLevelOf(b, goal.side) > (goal.baselineLevels[id] || 0)) {
              goal.countedIds.push(id);
            }
          });
          goal.progress = goal.countedIds.length;
        } else if (goal.kind === 'ship_keel') {
          keelJobIds(state, goal.side).forEach((id) => {
            if (!goal.baselineJobIds.includes(id) && !goal.countedJobIds.includes(id)) {
              goal.countedJobIds.push(id);
            }
          });
          goal.progress = goal.countedJobIds.length;
        } else if (goal.kind === 'stock_growth') {
          goal.progress = stockTotal(state, goal.side);
        } else if (goal.kind === 'relation_gain') {
          goal.progress = Math.max(0, ...Object.entries(goal.baselineRelations)
            .map(([p, base]) => relationOf(state, goal.side, p) - base), 0);
        }
      }
      if (goal.target > 0 && goal.progress >= goal.target && goal.status === 'active') {
        goal.status = 'achieved';
        goal.resultMonth = monthKey(year, month);
        goal.resultText = applyGoalBonus(state, goal);
        he.council.goalHistory.push(goal);
        logs.push(`【月次会議】目標「${goal.label}」を達成しました（${goalProgressText(goal)}）。ボーナス: ${goal.resultText}。`);
      } else if (nowIdx > deadlineIdx) {
        goal.status = 'missed';
        goal.resultMonth = monthKey(year, month);
        goal.resultText = '期限内に届きませんでした（未達成によるマイナスはありません）';
        he.council.goalHistory.push(goal);
        logs.push(`【月次会議】目標「${goal.label}」は未達成に終わりました（${goalProgressText(goal)}）。マイナスはありません。`);
      } else {
        stillActive.push(goal);
      }
    });
    he.council.goals = stillActive;
    if (he.council.goalHistory.length > RECORD_CAP) {
      he.council.goalHistory = he.council.goalHistory.slice(-RECORD_CAP);
    }
  }

  function chooseCouncilFocus(state, focus, logs = []) {
    const he = ensureHistoryEvents(state);
    if (!he.councilPending) return { ok: false, reason: '今月の会議はすでに終わっています。' };
    const validKeys = councilChoices(state).choices.map((c) => c.key);
    if (!validKeys.includes(focus)) return { ok: false, reason: 'その選択肢はありません。' };
    const month = he.councilPending;
    if (he.council.history.some((h) => h.month === month)
      || he.council.goals.some((g) => g.month === month)
      || he.council.goalHistory.some((g) => g.month === month)) {
      he.councilPending = null;
      return { ok: false, reason: '今月の会議はすでに終わっています。' };
    }
    const goal = makeCouncilGoal(state, month, focus);
    he.councilPending = null;
    he.council.lastMonth = month;
    he.council.focus = focus;
    he.council.history.push({ month, focus });
    if (he.council.history.length > RECORD_CAP) he.council.history = he.council.history.slice(-RECORD_CAP);
    he.council.goals.push(goal);
    logs.push(`【月次会議】「${goal.label}」を選び、目標を設定しました。${goal.goalText}。${goal.bonusText}。未達成でもマイナスはありません。`);
    return { ok: true, focus, goal };
  }

  // 次に迫っている歴史イベントの予告（会議との連動表示用）
  function upcomingEvent(state) {
    const he = ensureHistoryEvents(state);
    const y = state.eraYear || 1935, m = state.eraMonth || 1;
    return EVENTS.find((e) => !he.done[e.id] && !he.pending.includes(e.id)
      && monthsBetween(y, m, e.year, e.month) >= 0
      && monthsBetween(y, m, e.year, e.month) <= 2
      && (!e.condition || e.condition(state))) || null;
  }

  function councilBriefing(state) {
    const he = ensureHistoryEvents(state);
    const side = state.playerSide || 'JP';
    const lines = [];
    if (isAtWar(state, side)) {
      lines.push('交戦中のため、軍備・作戦の目標とボーナスは平時より大きくなっています。');
    }
    const next = side === 'JP' ? upcomingEvent(state) : null;
    if (next) {
      const diff = monthsBetween(state.eraYear || 1935, state.eraMonth || 1, next.year, next.month);
      const when = diff <= 0 ? '今月' : diff === 1 ? '来月' : '再来月';
      lines.push(`${when}ごろ、「${next.title}」の判断が迫っています。`);
    }
    const pending = side === 'JP'
      ? he.pending.map((id) => EVENT_BY_ID[id]).filter(Boolean) : [];
    if (pending.length) lines.push(`判断待ちの歴史イベントが${pending.length}件あります（${pending.map((e) => e.title).join('・')}）。`);
    if (he.councilPending && councilChoices(state).choices
      .some((c) => c.key === 'north_china' || c.key === 'operations')) {
      lines.push('情報レベルは、外交画面の諜報任務や、艦隊・飛行場からの索敵・偵察が届く近さで上がります。');
    }
    he.council.goals.forEach((g) => {
      lines.push(`進行中の目標「${g.label}」: ${goalProgressText(g)}（期限 ${g.deadlineMonth.replace('-', '年')}月）`);
    });
    if (!lines.length) lines.push('今月は大きな歴史の節目は迫っていません。国の土台を整える月にできます。');
    return lines;
  }

  // ターン処理から呼ぶ。月が替われば会議を開き、条件を満たした
  // 歴史イベントを発火する。プレイヤーが日本でない場合、日本の
  // 選択はAIが行う。判断待ちが長く残った場合はAIが決める
  // （モーダルを閉じ忘れても歴史が止まらないため）。
  function processHistoryEvents(state, date, logs = []) {
    if (!state || !date) return null;
    const he = ensureHistoryEvents(state);
    const year = date.year || state.eraYear || 1935;
    const month = date.month || state.eraMonth || 1;
    const key = monthKey(year, month);
    const playerSide = state.playerSide || 'JP';

    // 進行中の会議目標を判定する（達成ボーナス・未達成記録）
    evaluateCouncilGoals(state, year, month, logs);

    // 月次会議: 月が替わった最初のターンに1回だけ。過去の月は開き直さない
    const lastIdx = he.council.lastMonth
      ? he.council.lastMonth.split('-').map(Number).reduce((a, v, i) => a + v * (i === 0 ? 12 : 1), 0) : 0;
    if (year * 12 + month > lastIdx
      && he.council.lastMonth !== key && he.councilPending !== key) {
      // 前月の会議が未決のまま月が替わったら、その月は目標なしで
      // 記録する（選んでいないのに目標や効果は生まれない）。
      if (he.councilPending) {
        const pendingMonth = he.councilPending;
        he.councilPending = null;
        he.council.lastMonth = pendingMonth;
        he.council.focus = null;
        he.council.history.push({ month: pendingMonth, focus: null });
        if (he.council.history.length > RECORD_CAP) he.council.history = he.council.history.slice(-RECORD_CAP);
        logs.push('【月次会議】先月の会議は結論が出ないまま終わり、目標は設定されませんでした。');
      }
      he.councilPending = key;
      // AI陣営も今月の重点を定める（概況のみ。中身も効果も出さない）
      const factions = global.SolomonConstants?.ALL_FACTIONS || ['JP', 'US', 'UK', 'CN', 'SU'];
      factions.forEach((side) => {
        if (side === playerSide) return;
        const pers = global.SolomonStrategicAI?.aiPersonality?.(state, side) || {};
        const atWar = factions.some((other) => other !== side
          && global.SolomonHistorical?.isWarPair?.(side, other, state));
        let focus = 'economy';
        if (atWar) focus = (pers.logisticsCare || 0) > 0.3 ? 'operations' : 'armament';
        else if ((pers.caution || 0) > 0.35) focus = 'diplomacy';
        else if ((pers.aggression || 0) > 0.3) focus = 'armament';
        he.aiFocus[side] = focus;
      });
      logs.push('【月次会議】月が替わりました。今月の目標を決めてください。各国も今月の重点を定めた模様です。');
    }

    // 歴史イベントの発火
    EVENTS.forEach((def) => {
      if (he.done[def.id] || he.pending.includes(def.id)) return;
      const since = monthsBetween(def.year, def.month, year, month);
      if (since < 0) return;
      if (since > (def.windowMonths || 12)) {
        he.done[def.id] = 'expired';
        // 旧セーブ移行時（本体系が無かった状態）は失効記録を積まない
        if (he.migrated) {
          he.record.push({ year, month, title: def.title, text: '判断の時機を逸し、この節目は過ぎ去りました。' });
        }
        return;
      }
      if (!he.migrated && since > 2) { he.done[def.id] = 'expired'; return; }
      if (def.condition && !def.condition(state)) return;
      if (playerSide === 'JP') {
        he.pending.push(def.id);
        he.pendingSince[def.id] = state.currentTurn || 1;
        logs.push(`【歴史の分岐】「${def.title}」について判断が必要です。`);
      } else {
        const choice = aiChoose(state, def);
        resolveEvent(state, def.id, choice.id, logs, true);
      }
    });

    // 判断待ちが約6か月残ったらAIが決める（歴史を止めない）
    [...he.pending].forEach((id) => {
      const sinceTurn = he.pendingSince[id] || state.currentTurn || 1;
      if ((state.currentTurn || 1) - sinceTurn >= 60) {
        const def = EVENT_BY_ID[id];
        const choice = aiChoose(state, def);
        logs.push(`【歴史の分岐】「${def.title}」は判断が長引いたため、関係者の合意で決まりました。`);
        resolveEvent(state, id, choice.id, logs, true);
      }
    });
    he.migrated = true;
    return he;
  }

  function pendingEvents(state) {
    const he = ensureHistoryEvents(state);
    return he.pending.map((id) => EVENT_BY_ID[id]).filter(Boolean);
  }

  function historyRecord(state) {
    return ensureHistoryEvents(state).record.slice();
  }

  function councilStatus(state) {
    const he = ensureHistoryEvents(state);
    const focusGoal = [...he.council.goals, ...he.council.goalHistory]
      .find((g) => g.month === he.council.lastMonth && g.key === he.council.focus);
    const focusLabel = he.council.focus
      ? (focusGoal?.label
        || JAN_1935_COUNCIL.choices.find((c) => c.key === he.council.focus)?.label
        || COUNCIL_FOCUSES[he.council.focus]?.label || he.council.focus)
      : null;
    const goalView = (g) => ({ ...g, progressText: goalProgressText(g) });
    return {
      pendingMonth: he.councilPending,
      focus: he.council.focus, focusMonth: he.council.lastMonth,
      focusLabel,
      history: he.council.history.slice(),
      goals: he.council.goals.map(goalView),
      goalHistory: he.council.goalHistory.map(goalView),
      choices: he.councilPending ? councilChoices(state) : null,
      briefing: councilBriefing(state)
    };
  }

  global.SolomonHistoryEvents = {
    EVENTS, EVENT_BY_ID, COUNCIL_FOCUSES, COUNCIL_FOCUS_KEYS,
    JAN_1935_COUNCIL, NORTH_CHINA_BASE_IDS, COUNCIL_MILESTONES,
    COUNCIL_GENERIC_SCENES, councilSceneFor,
    ensureHistoryEvents, processHistoryEvents, chooseEvent, chooseCouncilFocus,
    councilChoices, evaluateCouncilGoals, goalProgressText,
    pendingEvents, historyRecord, councilStatus, councilBriefing, upcomingEvent
  };
})(window);
