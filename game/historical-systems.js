// 歴史考証システム: 外交・禁輸・船腹・動員・中国統治・上陸/基地建設
(function(global) {
const rngRandom = global.SolomonRng.randomOrFallback;
const FACTIONS = global.SolomonConstants.ALL_FACTIONS; // 正本: game/constants.js
const FUEL_KEYS = global.SolomonConstants.FUEL_KEYS; // 原油・重油・軽油・航燃（正本: game/constants.js）
const FACTION_INDEX = Object.fromEntries(FACTIONS.map((f,i)=>[f,i]));
const PAIR_KEYS = FACTIONS.map((a)=>FACTIONS.map((b)=>(a<b?a+'-'+b:b+'-'+a)));
const pairKey = (a,b) => { const ia=FACTION_INDEX[a], ib=FACTION_INDEX[b]; return ia!==undefined&&ib!==undefined? PAIR_KEYS[ia][ib]: (a < b? a + '-' + b: b + '-' + a);};
const clamp = (v,min,max) => Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
// 米英蘭豪（全体点検2026-12-29: 直書き・同名ローカル定義の集約。FR・CN等を含む
// 別の集合は意味が違うため対象外として残す）
const WESTERN_POWERS = Object.freeze(['US','UK','NL','AU']);
let activeState = null;

const SHIPPING_BASE = {
JP:{cargo:3900000,tanker:200000}, US:{cargo:9000000,tanker:2500000}, UK:{cargo:14000000,tanker:3000000},
NL:{cargo:2500000,tanker:700000}, AU:{cargo:900000,tanker:100000}, IT:{cargo:3000000,tanker:400000},
DE:{cargo:4000000,tanker:500000}, CN:{cargo:600000,tanker:50000}, CCP:{cargo:20000,tanker:0},
MAN:{cargo:300000,tanker:30000}, TH:{cargo:250000,tanker:30000}, FR:{cargo:2500000,tanker:400000}, SU:{cargo:1500000,tanker:300000}
};
// 国別徴用輸送船（2026-12-20）: 抽象船腹（貨物）から国ごとの1隻分を
// 引き出して個別艦化する。諸元・トン数・艤装日数・費用の正本は
// data/ships.js の REQUISITIONED_TRANSPORT_DEFS。船腹初期値が史実の
// 商船総量に合っているため、徴用分を差し引かないと二重計上になる。
// 日本の特設輸送船・高速貨物船・防空基幹船も徴用船なので、建造時に
// 同じ考え方で船腹から引く。艤装は港湾Lv2以上（造船工廠は不要）。
const REQUISITIONED_TRANSPORT=(()=>{
const defs=global.SolomonShips?.REQUISITIONED_TRANSPORT_DEFS||{};
const extraDefs=global.SolomonShips?.EXTRA_REQUISITION_DEFS||[];
const bySide={}; const byClass={}; const classTonnage={requisitioned_tp:6000,tp_transport:6000,tp_high_speed_cargo:8000,tp_aa_escort_ship:6000,aux_gunboat:3000,aux_subchaser:500}; // 特設砲艦（新京丸型2,670総トン級）・特設駆潜艇（漁船・捕鯨船級）も徴用・徴傭母船を船腹から引く（2026-12-23監査）
const toSpec=(side,def)=>({owner:side,classKey:def.classKey,name:def.name,tonnage:def.tonnage,days:def.days,
cost:{...def.cost},skilled:def.skilled,crewNeed:def.crewNeed,fuelUseMul:def.fuelUseMul,
cargo:def.cargo,landing:def.landing,cruiseKt:def.speeds?.[1],maxKt:def.speeds?.[2],
...(def.minYear?{minYear:def.minYear}:{}),...(def.lifetimeCap?{lifetimeCap:def.lifetimeCap}:{}),
...(def.namePool?{namePool:[...def.namePool]}:{}),
...(def.allowedBaseIds?{allowedBaseIds:[...def.allowedBaseIds]}:{})});
Object.entries(defs).forEach(([side,def])=>{
bySide[side]=toSpec(side,def); byClass[def.classKey]=bySide[side];
classTonnage[def.classKey]=def.tonnage;});
// 追加徴用艦級（英国客船等）は国別平均像とは別枠。bySide は従来どおり
// 平均像を指し、艦級指定時のみこちらを返す。
extraDefs.forEach((def)=>{byClass[def.classKey]=toSpec(def.owner,def);
classTonnage[def.classKey]=def.tonnage;});
return{bySide,byClass,legacy:{classKey:'requisitioned_tp',tonnage:6000,days:30,cost:{iron:20,cement:10,ammo:10},skilled:120},
classTonnage,tankerClassTonnage:{ao_high_speed:10000}};})();
function requisitionedTransportSpec(side,classKey=null){
if(classKey){const spec=REQUISITIONED_TRANSPORT.byClass[classKey]||null;
return spec&&spec.owner===side?spec:null;}
return REQUISITIONED_TRANSPORT.bySide[side]||null;}
function requisitionedTransportSpecs(side){
return Object.values(REQUISITIONED_TRANSPORT.byClass).filter((spec)=>spec.owner===side);}
function requisitionedClassTonnage(classKey){return REQUISITIONED_TRANSPORT.classTonnage[classKey]||0;}
function requisitionedTankerTonnage(classKey){return REQUISITIONED_TRANSPORT.tankerClassTonnage[classKey]||0;}
// 船腹から徴用分を引き出す。不足時は引かずに ok:false（部分徴用はしない）。
function drawShippingTonnage(state,side,tonnage,kind='cargo'){
const h=ensureHistoricalSystems(state),ship=h?.shipping?.[side];
const key=kind==='tanker'?'tanker':'cargo';
const need=Math.max(0,Math.round(Number.isFinite(tonnage)?tonnage:0));
if(!ship)return{ok:false,reason:'船腹の記録がありません。'};
if((ship[key]||0)<need)return{ok:false,reason:`徴用できる${key==='tanker'?'タンカー':'貨物'}船腹が不足しています（必要${need.toLocaleString()}トン・現在${Math.round(ship[key]||0).toLocaleString()}トン）。商船を建造して船腹を増やしてください。`};
ship[key]=Math.max(0,(ship[key]||0)-need);
return{ok:true,tonnage:need,remaining:ship[key]};}
// 徴用取消・中断で船が商船へ戻る場合の返還（上限は抽象生産の硬上限）。
function refundShippingTonnage(state,side,tonnage,kind='cargo'){
const h=ensureHistoricalSystems(state),ship=h?.shipping?.[side];
const key=kind==='tanker'?'tanker':'cargo';
const back=Math.max(0,Math.round(Number.isFinite(tonnage)?tonnage:0));
if(!ship||!back)return 0;
const before=ship[key]||0;
ship[key]=Math.max(before,Math.min(abstractProductionHardCap(side,key==='tanker'?'merchantTanker':'merchantCargo'),before+back));
return ship[key]-before;}
// 人的資源プールの母集団（判断9、2026-12-25記録）: manpowerは「動員可能な総枠」で
// 人口そのものではない。取り方は陣営ごとに異なる抽象であり、初期プールは総枠の
// 10%、動員Lv上限は14/22/30/38%（MOB_INIT_FRAC/MOB_CAP_FRAC）。
// JP420万=内地中心（朝鮮・台湾は含めない）、US1,200万=本土、UK650万=本土のみ
// （インド除外。英印軍は別途増勢イベント）、NL90万=本土基準（蘭印現地兵は含めない）、
// AU110万=本土、IT380万=本土、DE800万=本土（占領地含めない）、CN900万=支配地域の
// 徴兵可能枠（人口比では低率）、CCP250万=将来上限（1935年時点の実勢ではなく
// 根拠地拡大後の上限。初期プール25万・Lv0上限35万に抑えられる）、MAN120万=満州国、
// TH90万=シャム本土、FR350万=本土込み（仏印現地兵は含めない）、SU900万=連邦全体の
// うち極東へ回せる枠の抽象。詳細表は docs/all-bases-decisions-2026-12-25.md。
const MOBILIZATION_BASE = {
JP:{manpower:4200000,skilled:900000,aircrew:6000,aircrewQuality:82,navalCrew:180000,seamen:90000},
US:{manpower:12000000,skilled:3500000,aircrew:18000,aircrewQuality:72,navalCrew:300000,seamen:180000},
UK:{manpower:6500000,skilled:2200000,aircrew:16000,aircrewQuality:76,navalCrew:260000,seamen:220000},
NL:{manpower:900000,skilled:350000,aircrew:2500,aircrewQuality:68,navalCrew:45000,seamen:50000},
AU:{manpower:1100000,skilled:450000,aircrew:5000,aircrewQuality:70,navalCrew:35000,seamen:25000},
IT:{manpower:3800000,skilled:900000,aircrew:7000,aircrewQuality:66,navalCrew:120000,seamen:70000},
DE:{manpower:8000000,skilled:2800000,aircrew:16000,aircrewQuality:78,navalCrew:160000,seamen:80000},
CN:{manpower:9000000,skilled:500000,aircrew:1800,aircrewQuality:55,navalCrew:25000,seamen:30000},
CCP:{manpower:2500000,skilled:120000,aircrew:100,aircrewQuality:40,navalCrew:1000,seamen:2000},
MAN:{manpower:1200000,skilled:250000,aircrew:900,aircrewQuality:58,navalCrew:8000,seamen:12000},
TH:{manpower:900000,skilled:180000,aircrew:700,aircrewQuality:55,navalCrew:12000,seamen:10000},
FR:{manpower:3500000,skilled:1100000,aircrew:7000,aircrewQuality:68,navalCrew:90000,seamen:60000},
SU:{manpower:9000000,skilled:1800000,aircrew:9000,aircrewQuality:60,navalCrew:120000,seamen:60000}
};
const RAIL_STOCK_BASE={
JP:{locomotives:4200,wagons:75000,coal:9000},US:{locomotives:50000,wagons:1800000,coal:120000},UK:{locomotives:20000,wagons:650000,coal:60000},
NL:{locomotives:900,wagons:22000,coal:5000},AU:{locomotives:2200,wagons:45000,coal:9000},IT:{locomotives:5500,wagons:110000,coal:9000},
DE:{locomotives:22000,wagons:600000,coal:70000},CN:{locomotives:1200,wagons:12000,coal:3500},CCP:{locomotives:80,wagons:800,coal:300},
MAN:{locomotives:900,wagons:14000,coal:6000},TH:{locomotives:180,wagons:3500,coal:900},FR:{locomotives:16000,wagons:450000,coal:45000},SU:{locomotives:25000,wagons:600000,coal:80000}};
// 商船・鉄道車両の抽象生産（2026-12-16統一）: 個別艦・個別車両ではなく
// トン数／両数ロットで生産し、造船所船台・軍需工場ライン・鉄鋼等を実際に消費する。
// ロット規模は陣営の初期船腹・車両数に比例させ、大国ほど1ロットが大きい。
// 根拠: 日本の貨物船腹390万トンに対し1ロット3万トン（標準船約4隻分）、
// 工期120日は戦時標準船の量産ペースを船台占有として抽象化した値。
// 鉄道車両は機関車・貨車とも初期保有の約1%を1ロットとし、摩耗（年2〜4%）を
// 数ロット/年で賄える規模にした。調整はこの定数表だけで行う。
const ABSTRACT_PRODUCTION={
merchantCargo:{label:'商船（貨物船腹）',days:180,capRatio:1.35,capRatioBySide:{JP:1.6,US:3.6,UK:1.15},daysBySide:{JP:180,UK:180,US:120},lotFrac:0.008,lotFracBySide:{US:0.010},lotMin:10000,lotMax:60000,lotStep:5000,ironPerTon:1/450,cementPerTon:1/500,heavyOilPerTon:1/1000,machineTools:0,skilledPerTon:0.02},
merchantTanker:{label:'タンカー船腹',days:165,capRatio:1.5,capRatioBySide:{JP:4.5,US:3.0,UK:1.2},daysBySide:{JP:165,UK:165,US:110},lotFrac:0.05,lotMin:5000,lotMax:40000,lotStep:5000,ironPerTon:1/375,cementPerTon:1/500,heavyOilPerTon:1/1000,machineTools:0,skilledPerTon:0.025},
railLocomotive:{label:'機関車',days:180,capRatio:1.6,capRatioBySide:{JP:1.6,US:1.25,UK:1.1},daysBySide:{JP:180,UK:240,US:360},lotFrac:0.01,lotMin:10,lotMax:600,ironBase:50,ironPerUnit:0.5,coalBase:20,machineTools:6,skilledBase:200,skilledPerUnit:4,manpowerBase:150,manpowerPerUnit:3},
railWagon:{label:'貨車',days:120,capRatio:1.6,capRatioBySide:{JP:1.6,US:1.25,UK:1.1},daysBySide:{JP:120,UK:180,US:240},lotFrac:0.01,lotMin:100,lotMax:20000,ironBase:20,ironPerUnit:0.08,coalBase:10,machineTools:4,skilledBase:150,skilledPerUnit:0.1,manpowerBase:120,manpowerPerUnit:0.08}
};
// 船腹損失バランス: 率は1ターン(3日)あたり。定数はここに集約する。
// 日本（2026-12-16再調整）: 史実は1941年約638万t→1944年末約256万t→
// 終戦時約115〜150万t（建造差引後の純減）。後ろ倒しし、護衛分母を下げて
// 護衛投資が現実的な隻数で効くようにした。下限0.55で護衛だけでは無敵にならない。
// 連合国（2026-12-17史実寄せ、docs/allied-shipping-losses-2026-12-17.md）:
// 旧米英共通表は、船腹が縮小する英国には概ね合っても、緊急造船で2.5倍以上に
// 膨らむ米国では累計損失が史実（約331万総トン）を大きく超え、連合国全体の
// 史実累計（約2,158万GRT）すら超えた。そこで米英で表を分け、1942年の
// ドラムビート、1943年5月の転換（ブラック・メイ）、1944〜45年の急落、
// 独降伏後の残存脅威を月単位で織り込んだ。表は [年,月,率] の昇順。
// 独伊と交戦していない場合（対日戦のみ等）は大西洋の脅威が無いため残存上限で
// 頭打ちにし、逆に1945年6月以降も独伊と交戦が続く場合は継続下限を置く
// （年代だけで史実の降伏を強制しない）。
const SHIPPING_LOSS_BALANCE={
jpThreatByYear:[[1945,0.0068],[1944,0.0055],[1943,0.0030],[1942,0.0015],[0,0.0012]],
usThreatByYearMonth:[[0,1,0.0012],[1942,1,0.0019],[1942,7,0.00095],[1943,1,0.00085],[1943,6,0.00022],[1944,1,0.00017],[1945,1,0.00008],[1945,6,0.00004]],
ukThreatByYearMonth:[[0,1,0.0005],[1939,9,0.0010],[1940,1,0.0016],[1941,1,0.0018],[1943,1,0.0017],[1943,6,0.00055],[1944,1,0.00040],[1945,1,0.00045],[1945,6,0.00006]],
otherThreatByYearMonth:[[0,1,0.0006],[1939,9,0.0009],[1943,1,0.0008],[1943,6,0.00045],[1944,1,0.00035],[1945,1,0.0002],[1945,6,0.00005]],
// 独伊非交戦時の残存脅威上限（日本潜水艦・航空・機雷等）と、
// 1945年6月以降も独伊交戦が続く場合の継続下限。対象外陣営は表のまま。
residualThreatCap:{US:0.00005,UK:0.00015,NL:0.00015,AU:0.00012,FR:0.00015},
europeWarContinuationFloor:{US:0.00010,UK:0.00020,NL:0.00015,AU:0.00010,FR:0.00015},
limitedWarThreat:0.00008,tankerMul:1.15,
escortDenominator:90,escortFloor:0.55,exposureBase:0.80,exposurePerMilitaryAlloc:0.45};
// 船腹脅威率（護衛・暴露係数を掛ける前）。enemies は交戦相手の陣営配列。
// 主要戦争でない場合の限定戦争率は呼び出し側で扱う。
function shippingThreatRate(side,year,month,enemies){
const yr=Number.isFinite(year)?year:1935,mo=Number.isFinite(month)?month:1;
if(side==='JP')return SHIPPING_LOSS_BALANCE.jpThreatByYear.find(([y])=>yr>=y)?.[1]??0.0012;
const table=side==='US'?SHIPPING_LOSS_BALANCE.usThreatByYearMonth
:side==='UK'?SHIPPING_LOSS_BALANCE.ukThreatByYearMonth
:SHIPPING_LOSS_BALANCE.otherThreatByYearMonth;
let rate=table[0][2];
for(const [y,m,r] of table){if(yr>y||(yr===y&&mo>=m))rate=r;}
const europeEnemy=(enemies||[]).some(x=>x==='DE'||x==='IT');
const cap=SHIPPING_LOSS_BALANCE.residualThreatCap[side];
if(!europeEnemy&&cap!=null)rate=Math.min(rate,cap);
const floor=SHIPPING_LOSS_BALANCE.europeWarContinuationFloor[side];
if(europeEnemy&&floor!=null&&(yr>1945||(yr===1945&&mo>=6)))rate=Math.max(rate,floor);
return rate;}
// 条件連動（2026-12-16歴史考証 docs/condition-linkage-historical-audit-2026-12-16.md）:
// 年代だけで戦時増勢が進む箇所を、交戦・緊張度・進駐・欧州情勢へ接続する。
// 史実を固定の運命にせず、外交で緊張を下げる／進駐して補給網へ入れる／
// 船腹・糧食を投資する、といった打ち手で結果を変えられる係数として置く。
const CONDITION_LINKAGE={
us:{
 // 欧州情勢層（未開戦でも進む）と太平洋開戦層（日米交戦が条件）の境界。
 peaceGarrisonCap:[[1941,12,2.8],[1943,1,3.0]], // 未開戦時の守備成長上限
 warCatchup:[[0,2.8],[6,3.2],[18,4.2]], // 開戦後経過月→守備倍率（遅延開戦でも追いつく）
 prewarMobilizationCreditMonths:6, // 1941年7月比島軍動員からの先行分（開戦が1941年12月以前の場合）
 emergencyShipDaysPeaceMul:0.7, // 未開戦1942年以降は部分転換（工期×0.7）、総動員で半減
 peaceCapRatio:{merchantCargo:1.8,merchantTanker:1.7}, // 未開戦時の船腹生産上限
 peaceAiTargetCap:{merchantCargo:1.55,merchantTanker:1.6},
 forwardDispatchDelayMonths:9, // 緊張が低い場合の前進派遣遅延
 tensionEmbargoLevel:2,tensionRelation:-40},
fr:{
 cutoff:[1940,6],
 replenishTargetStages:[[1940,6,0.78],[1941,7,0.70],[1942,7,0.62],[1943,7,0.55],[1944,7,0.50],[1945,3,0.47]], // 自活減衰の充足回復目標（月粒度）
excessAgingAnnualRate:2.4, // 目標超過分の共食い整備・老朽化（自活時のみ）
 linkedReplenishTarget:0.75, // 日本補給網接続時
 agingAnnualRate:0.04,linkedAgingAnnualRate:0.01, // 装備老朽化（抽象保有の年率減耗）
 airAttritionAnnualRate:0.22,linkedAirAttritionAnnualRate:0.05, // 整備不良による航空減耗
 isolatedSupplyMul:0.30,linkedSupplyMul:0.55,
 japanFoodPerTurnBase:8,japanFoodPerTurnPer10000Men:1.6, // 進駐接続の糧食消費
 japanShippingOccupiedTonnage:80000}, // 進駐接続で占有する日本船腹
su:{
 germanWarCapMul:0.5, // 対独戦中は地図内（極東）総兵力上限を半分に
 releaseFrom:[1945,5]}, // 独降伏＋太平洋交戦で解放
uk:{
 replacementAgeYears:5, // この年数以上前の機種を置換対象にする
 replacementDemandCap:36,retirePerEvaluationCap:24,
 emergencyAirSlotFrom:[1942,7],emergencyAirSlotTo:[1943,6]}, // ハリケーン緊急輸送枠（日英交戦条件）
au:{manpowerMulFrom1944:0.7,fillGoalFrom1944:0.85}}; // 人的上限（師団解散・合併期）
function conditionYm(state){return (state?.eraYear||1935)*12+(state?.eraMonth||1);}
function conditionAtLeast(state,yy,mm){return conditionYm(state)>=yy*12+mm;}
function warSinceOf(state,a,b){
const p=state?.historical?.diplomacyPairs?.[pairKey(a,b)];
return p?.war&&p.warSince?p.warSince:null;}
function warMonths(state,a,b){
if(!isWarPair(a,b,state))return null;
const since=warSinceOf(state,a,b);
if(!since)return 0;
return Math.max(0,conditionYm(state)-(since.year*12+since.month));}
function usPacificWarMonths(state){
const months=warMonths(state,'US','JP');
if(months==null)return null;
const since=warSinceOf(state,'US','JP');
const sinceYm=since?since.year*12+since.month:conditionYm(state);
// 1941年12月以前の開戦は、1941年7月の比島軍動員・USAFFE編成の先行分を数える。
const credit=sinceYm<=1941*12+12
?Math.min(CONDITION_LINKAGE.us.prewarMobilizationCreditMonths,Math.max(0,sinceYm-(1941*12+7))):0;
return months+credit;}
function usTotalWar(state){return isWarPair('US','JP',state)||isWarPair('US','DE',state)||isWarPair('US','IT',state);}
// 米国緊急造船（2026-12-17、docs/us-emergency-shipbuilding-2026-12-17.md）:
// 増勢の実体は既存船台の稼働率ではなく船台そのものの増設（海事委員会の新規ヤード、
// カイザー系等）と標準船の量産工法。地図内西海岸造船所へ商船専用の増設船台を足し、
// 大西洋岸・メキシコ湾岸はオフマップ枠として strategic-ai.js 側で建造→回航→到着を回す。
// 建造量の目安: 1941年約100万・1942年約540万・1943年約1,150万・1944年約1,140万・
// 1945年約570万総トン級。枠数はこの年産へ寄せたゲーム尺度で、未開戦では武器貸与・
// 欧州向けの部分転換として絞る（条件連動の既存方針を維持）。
const US_EMERGENCY_SHIPBUILDING={
transitDays:30, // 大西洋岸・メキシコ湾岸→パナマ運河→太平洋側の回航（集結・艤装込み）
arrivalPorts:['san_francisco','san_diego','seattle','pearl_harbor','los_angeles','portland'], // 第4段階B: LA・ポートランドも到着港（枠は下の移転で総量不変）
// 西海岸増設船台のホワイトリスト（拠点ID→増設上限/造船所）。マニラ等の前進・占領地は対象外で、
// 年代別の増設数（westCoastBonusWays）をこの上限で頭打ちにする（1943年以降SF/SD/シアトル+4・真珠湾+1）。
westCoastBonusCapByBase:{san_francisco:4,san_diego:3,seattle:3,pearl_harbor:1,los_angeles:1,portland:1}, // 第4段階B: カイザー（ポートランド）・カルシップ（LA）分をシアトル・サンディエゴ枠から移転し合計13枠不変
waitingPortCapTonnage:3000000, // 到着港を失った沖合待機の上限（これ以上は竣工船を船台側で止める）
arrivalCapPerTurn:900000, // 到着編入は1ターンこのトン数まで（残りは翌ターンへ分散）
transitAttritionByYear:[[1942,0.03],[1943,0.015],[1944,0.008],[1946,0.002]], // 回航損耗率（出航年。1942年が重く1943年以降軽く、独降伏後は残存脅威のみ）
scrapPerSteel:2, // 屑鉄代替の換算率（屑鉄2＝鉄鋼1）
resourceReserve:{iron:150,cement:100,heavyOil:100}, // 東部製鉄は地図外のため全米在庫から引く際の拠点最低在庫
// [開始年,開始月,大西洋岸オフマップ船台枠,情勢]
// 2026-12-17: 連合国損失率の史実寄せで米国累計損失が約370万t減る分、
// ピーク枠を12→10・1945年枠を8→7へ絞り、1945年8月船腹約2,885万t級を維持する
// （建造量は抽象化されており、史実建造DWTをGRT相当の船腹へ換算する圧縮として扱う）。
eras:[[1941,1,2,'緊急造船計画始動'],[1942,1,6,'船台増設・量産化'],[1943,1,10,'リバティ船量産ピーク'],
[1944,1,10,'ヴィクトリー船・タンカー量産'],[1945,1,7,'計画縮小へ'],[1945,9,3,'終戦・復員'],[1946,6,2,'平時造船へ']],
peaceWaysCap:[[1942,1,4]], // 未開戦時の枠上限（1941年は2枠のまま）
westCoastBonusWays:[[1941,1,1],[1942,1,2],[1943,1,4],[1945,9,1],[1946,6,0]]}; // 西海岸新規ヤードの商船専用増設船台/造船所
function usEuropeWar(state){ // 欧州交戦（独伊と英仏蘭豪ソのいずれか）
return ['DE','IT'].some(a=>['UK','FR','NL','AU','SU'].some(b=>isWarPair(a,b,state)));}
function usEmergencyActivated(state){ // 1941年の発動条件: 欧州交戦または米国緊張度の高まり
return usTotalWar(state)||usEuropeWar(state)||usTensionHigh(state);}
function usEmergencyEra(state){
const now=conditionYm(state);let ways=0,label='緊急造船計画前';
US_EMERGENCY_SHIPBUILDING.eras.forEach(([y,m,w,l])=>{if(now>=y*12+m){ways=w;label=l;}});
const totalWar=usTotalWar(state);
// 1941年中は欧州交戦・緊張度が発動条件（史実の海事委員会計画は欧州戦争と武器貸与が前提）。
// 条件未達のまま1942年へ入れば年代枠へ進む（未開戦capで部分転換として絞る）。
if(now<1942*12+1&&ways>0&&!usEmergencyActivated(state)){ways=0;label='緊急造船計画前（欧州情勢・緊張待ち）';}
// 1945年9月以降の枠縮小は総動員でない場合のみ。交戦継続中は1945年水準（7枠）を維持する。
if(totalWar&&now>=1945*12+9){ways=Math.max(ways,7);label='交戦継続・緊急造船維持';}
if(!totalWar&&ways>0){let cap=2;US_EMERGENCY_SHIPBUILDING.peaceWaysCap.forEach(([y,m,c])=>{if(now>=y*12+m)cap=c;});
if(ways>cap){ways=cap;label+='（未開戦・部分転換）';}}
return{ways,label,totalWar,transitDays:US_EMERGENCY_SHIPBUILDING.transitDays};}
function usEmergencyWestCoastBonusWays(state,base){
const cap=US_EMERGENCY_SHIPBUILDING.westCoastBonusCapByBase[base?.id]||0; // ホワイトリスト外（マニラ・占領地等）は増設なし
// 第4段階B: LA・ポートランドは造船工廠フラグなしの商船専用ヤード（港Lv3以上で有効）。
// 既存造船所は従来どおり工廠＋港Lv4以上を要求する
if(!base||base.owner!=='US'||(base.portLv||0)<(base.isDockyard?4:2))return 0;
if(cap<=0)return 0;
const now=conditionYm(state);let bonus=0;
US_EMERGENCY_SHIPBUILDING.westCoastBonusWays.forEach(([y,m,w])=>{if(now>=y*12+m)bonus=w;});
if(now<1942*12+1&&bonus>0&&!usEmergencyActivated(state))return 0; // 1941年発動条件はオフマップ枠と共通
if(usTotalWar(state)&&now>=1945*12+9)bonus=Math.max(bonus,4); // 交戦継続中は1945年水準を維持（縮小は非総動員のみ）
if(bonus>0&&!usTotalWar(state))bonus=Math.min(bonus,1); // 未開戦は新規ヤードも部分転換
return Math.min(bonus,cap);}
function usTensionHigh(state){
if(isWarPair('US','JP',state))return true;
const embargo=state?.historical?.embargo?.US||0;
return embargo>=CONDITION_LINKAGE.us.tensionEmbargoLevel
||relationValue(state,'US')<=CONDITION_LINKAGE.us.tensionRelation;}
function frJapanLinked(state){
if(!conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff))return false;
if(isWarPair('JP','FR',state))return false;
const flags=state?.historical?.flags||{};
if(!(flags.northernIndochina||flags.southernIndochina))return false;
return (state?.bases||[]).some(b=>b.owner==='FR'&&b.accessOwner==='JP');}
function frReplenishTarget(state){
if(!conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff))return null;
if(frJapanLinked(state))return CONDITION_LINKAGE.fr.linkedReplenishTarget;
let target=CONDITION_LINKAGE.fr.replenishTargetStages[0][2];
CONDITION_LINKAGE.fr.replenishTargetStages.forEach(([yy,mm,v])=>{if(conditionAtLeast(state,yy,mm))target=v;});
return target;}
function suFarEastCapMul(state){
if(!conditionAtLeast(state,1941,6))return 1;
const released=conditionAtLeast(state,...CONDITION_LINKAGE.su.releaseFrom)
&&(isWarPair('JP','US',state)||isWarPair('JP','UK',state)||state?.historical?.flags?.pacificWar);
return released?1:CONDITION_LINKAGE.su.germanWarCapMul;}
function conditionalGarrisonFactor(state,side,calendarFactor){
if(side==='US'){
const months=usPacificWarMonths(state);
if(months==null){
let cap=Infinity;
CONDITION_LINKAGE.us.peaceGarrisonCap.forEach(([yy,mm,v])=>{if(conditionAtLeast(state,yy,mm))cap=v;});
return Math.min(calendarFactor,cap);}
const pts=CONDITION_LINKAGE.us.warCatchup;
let warFactor=pts[pts.length-1][1];
for(let i=0;i<pts.length-1;i++){
if(months<=pts[i+1][0]){
const [m0,f0]=pts[i],[m1,f1]=pts[i+1];
warFactor=f0+(f1-f0)*clamp((months-m0)/Math.max(1,m1-m0),0,1);break;}}
return Math.min(calendarFactor,Math.max(warFactor,Math.min(calendarFactor,3.0)));}
if(side==='SU'&&calendarFactor>1.3){
const released=conditionAtLeast(state,...CONDITION_LINKAGE.su.releaseFrom)
&&(isWarPair('JP','US',state)||isWarPair('JP','UK',state)||state?.historical?.flags?.pacificWar);
if(!released)return 1.3;}
return calendarFactor;}
function conditionLinkageSummary(state){
ensureHistoricalSystems(state);
const usMonths=usPacificWarMonths(state);
const frLinked=frJapanLinked(state);
const rec=state.historical.conditionLinkage||{};
return {
us:{pacificWarMonths:usMonths,totalWar:usTotalWar(state),tensionHigh:usTensionHigh(state),
garrisonFactor:conditionalGarrisonFactor(state,'US',4.2),
label:usMonths==null?(usTensionHigh(state)?'未開戦・緊張高（前進増強は史実時期）':'未開戦・緊張低（1943年戦時ピークへ進まず前進派遣も遅延）')
:`日米交戦${usMonths}か月相当（開戦後経過で増勢が追いつく）`},
fr:{cutoff:conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff),japanLinked:frLinked,
replenishTarget:frReplenishTarget(state),linkQuality:rec.frLinkQuality??null,
foodConsumed:rec.frFoodConsumed||0,
label:!conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff)?'本土補給あり'
:frLinked?'日本進駐・補給網接続（日本の船腹・糧食を消費）':'本土補給途絶・自活減衰中'},
su:{farEastCapMul:suFarEastCapMul(state),
label:suFarEastCapMul(state)<1?'対独戦で極東兵力を抽出中（地図内上限×0.5）':'極東増強解放'},
uk:{emergencyAirSlot:isWarPair('UK','JP',state)
&&conditionAtLeast(state,...CONDITION_LINKAGE.uk.emergencyAirSlotFrom)
&&conditionYm(state)<=CONDITION_LINKAGE.uk.emergencyAirSlotTo[0]*12+CONDITION_LINKAGE.uk.emergencyAirSlotTo[1]},
au:{manpowerCapped:(state.eraYear||1935)>=1944}};}
function abstractCapRatio(side,kind,state=null){const def=ABSTRACT_PRODUCTION[kind];if(!def)return 1;
// 米国船腹上限3.6/3.0倍は総動員（日米または米独伊交戦）が前提。
// 未開戦では武器貸与・欧州情勢で進む範囲（貨物1.8・タンカー1.7倍）で頭打ち。
if(side==='US'&&state&&CONDITION_LINKAGE.us.peaceCapRatio[kind]!=null&&!usTotalWar(state))
return CONDITION_LINKAGE.us.peaceCapRatio[kind];
return def.capRatioBySide?.[side]??def.capRatio;}
function abstractProductionCap(side,kind,state=null){
const def=ABSTRACT_PRODUCTION[kind]; if(!def)return 0;
const base=(kind==='merchantCargo'||kind==='merchantTanker')
?SHIPPING_BASE[side]?.[kind==='merchantCargo'?'cargo':'tanker']
:RAIL_STOCK_BASE[side]?.[kind==='railLocomotive'?'locomotives':'wagons'];
return Math.round((base||0)*abstractCapRatio(side,kind,state));
}
// 保存・正規化用の硬い上限（条件で下がった生産上限で既存船腹を消さない）
function abstractProductionHardCap(side,kind){return abstractProductionCap(side,kind,null);}
function abstractDays(state,side,kind){
const def=ABSTRACT_PRODUCTION[kind]; if(!def)return 0;
let days=def.daysBySide?.[side]??def.days;
// 米緊急造船（ブロック工法・新規ヤード）は総動員下の1942年以降に工期が半減する。
// 未開戦では武器貸与向けの部分転換として工期×0.7まで。
if(side==='US'&&(kind==='merchantCargo'||kind==='merchantTanker')&&(state?.eraYear||1935)>=1942)
days=Math.round(days*(usTotalWar(state)?0.5:CONDITION_LINKAGE.us.emergencyShipDaysPeaceMul));
// 日本の戦時標準船ランプ: 1942年から工期短縮、1943年以降さらに量産化
if(side==='JP'&&kind==='merchantCargo')days=(state?.eraYear||1935)>=1943?120:(state?.eraYear||1935)>=1942?150:days;
if(side==='JP'&&kind==='merchantTanker')days=(state?.eraYear||1935)>=1943?110:(state?.eraYear||1935)>=1942?135:days;
return days;
}
function abstractProductionSpec(state,side,kind){
const def=ABSTRACT_PRODUCTION[kind]; if(!def)return null;
if(!state.historical?.shipping?.[side]||!state.historical?.railStock?.[side])ensureHistoricalSystems(state);
if(kind==='merchantCargo'||kind==='merchantTanker'){
const key=kind==='merchantCargo'?'cargo':'tanker';
const base=SHIPPING_BASE[side]?.[key]||0; if(base<=0)return null;
const lotMax=(side==='US'&&(state?.eraYear||1935)>=1942&&usTotalWar(state))?(kind==='merchantCargo'?90000:60000):def.lotMax;
const rawLot=Math.max(def.lotMin,Math.min(lotMax,Math.round(base*(def.lotFracBySide?.[side]??def.lotFrac)/def.lotStep)*def.lotStep));
const current=Math.max(0,Number.isFinite(state.historical.shipping[side]?.[key])?state.historical.shipping[side][key]:0);
const queued=(state.buildQueue||[]).filter(q=>q.owner===side&&q.kind===kind)
.reduce((a,q)=>a+(Number.isFinite(q.tonnage)&&q.tonnage>0?Math.min(q.tonnage,120000):0),0)
+(side==='US'?(state.usEmergencyShipbuilding?.queue||[]).filter(q=>q.kind===kind)
.reduce((a,q)=>a+(Number.isFinite(q.tonnage)&&q.tonnage>0?Math.min(q.tonnage,120000):0),0):0)
// 英国移管キュー分も建造中として数える（AI目標と移管到着の重なり防止）
+(side==='UK'?(state.shippingTransfers?.queue||[])
.filter(q=>(kind==='merchantTanker')===(q.source==='tanker'))
.reduce((a,q)=>a+(Number.isFinite(q.tonnage)&&q.tonnage>0?Math.min(q.tonnage,60000):0),0):0);
const cap=abstractProductionCap(side,kind,state), remaining=cap-current-queued;
const lot=remaining>0?Math.min(rawLot,remaining):rawLot;
return {kind,label:def.label,unitLabel:'トン',lotSize:lot,tonnage:lot,rawLotSize:rawLot,days:abstractDays(state,side,kind),base,current,queued,cap,
cost:{iron:Math.round(lot*def.ironPerTon),cement:Math.round(lot*def.cementPerTon),heavyOil:Math.round(lot*def.heavyOilPerTon)},
machineTools:def.machineTools,skilled:Math.round(lot*def.skilledPerTon),manpower:0};
}
const key=kind==='railLocomotive'?'locomotives':'wagons';
const base=RAIL_STOCK_BASE[side]?.[key]||0; if(base<=0)return null;
const rawLot=Math.max(def.lotMin,Math.min(def.lotMax,Math.round(base*def.lotFrac)));
const current=Math.max(0,Number.isFinite(state.historical.railStock[side]?.[key])?state.historical.railStock[side][key]:0);
const queued=(state.factoryQueue||[]).filter(q=>q.owner===side&&q.kind===kind)
.reduce((a,q)=>a+(Number.isFinite(q.lotSize)&&q.lotSize>0?Math.min(q.lotSize,def.lotMax):0),0);
const cap=abstractProductionCap(side,kind,state), remaining=cap-current-queued;
const lot=remaining>0?Math.max(1,Math.min(rawLot,Math.floor(remaining))):rawLot;
return {kind,label:def.label,unitLabel:'両',lotSize:lot,rawLotSize:rawLot,days:abstractDays(state,side,kind),base,current,queued,cap,
cost:{iron:Math.round(def.ironBase+lot*def.ironPerUnit),coal:def.coalBase},
machineTools:def.machineTools,skilled:Math.round(def.skilledBase+lot*def.skilledPerUnit),
manpower:Math.round(def.manpowerBase+lot*def.manpowerPerUnit)};
}
// 国家配分の国別・年代別初期値（2026-12-17、docs/allocation-export-domestic-2026-12-17.md）:
// 鉄鋼=[艦艇,商船,護衛艦,航空機,陸軍,民需]、船腹=[軍事輸送,経済輸送,前線補給]。
// 数値は史実統計そのものではなく、産業構造の骨格（日本の造船・航空優先と護衛軽視、
// 米国の平時民需の厚さ→戦時商船・航空・陸軍の大量生産、英国の護衛・商船と欧州優先、
// 独ソの陸軍・航空偏重、中国・共産党の重工業の弱さと陸軍・民需偏重、蘭豪泰満の
// 貿易・農業・民需の厚さ）をゲーム尺度へ圧縮した初期配分である。
// 年代帯は1935/1937/1941/1944年開始。AIと、手動調整していないプレイヤーの配分は
// 年代帯の目標へ緩やかに移行する（processAllocationDrift）。手動調整した種類は移行を止める。
const ALLOCATION_KEYS={steel:['naval','merchant','escort','aircraft','army','civilian'],shipping:['military','economy','frontline']};
const ALLOCATION_PROFILES={
JP:{steel:[[1935,[.30,.12,.04,.15,.17,.22]],[1937,[.31,.11,.04,.17,.20,.17]],[1941,[.33,.12,.05,.20,.17,.13]],[1944,[.27,.14,.10,.24,.15,.10]]],
shipping:[[1935,[.24,.58,.18]],[1937,[.30,.50,.20]],[1941,[.38,.40,.22]],[1944,[.42,.34,.24]]]},
US:{steel:[[1935,[.18,.14,.03,.10,.12,.43]],[1937,[.20,.15,.04,.13,.14,.34]],[1941,[.24,.22,.07,.20,.17,.10]],[1944,[.22,.20,.10,.24,.16,.08]]],
shipping:[[1935,[.16,.68,.16]],[1937,[.20,.62,.18]],[1941,[.36,.38,.26]],[1944,[.40,.34,.26]]]},
UK:{steel:[[1935,[.24,.16,.06,.14,.16,.24]],[1937,[.26,.15,.08,.18,.17,.16]],[1941,[.25,.17,.12,.20,.16,.10]],[1944,[.22,.15,.12,.22,.18,.11]]],
shipping:[[1935,[.24,.56,.20]],[1937,[.30,.50,.20]],[1941,[.38,.38,.24]],[1944,[.40,.36,.24]]]},
NL:{steel:[[1935,[.16,.20,.04,.08,.14,.38]],[1937,[.18,.18,.05,.10,.16,.33]],[1941,[.16,.20,.06,.12,.18,.28]],[1944,[.15,.22,.07,.12,.16,.28]]],
shipping:[[1935,[.20,.62,.18]],[1937,[.26,.54,.20]],[1941,[.30,.48,.22]],[1944,[.30,.48,.22]]]},
AU:{steel:[[1935,[.12,.14,.03,.08,.16,.47]],[1937,[.14,.14,.04,.10,.18,.40]],[1941,[.15,.15,.06,.16,.24,.24]],[1944,[.14,.14,.06,.18,.24,.24]]],
shipping:[[1935,[.18,.64,.18]],[1937,[.24,.56,.20]],[1941,[.34,.42,.24]],[1944,[.36,.40,.24]]]},
IT:{steel:[[1935,[.26,.14,.05,.16,.20,.19]],[1937,[.27,.13,.05,.17,.21,.17]],[1941,[.28,.12,.06,.18,.22,.14]],[1944,[.20,.10,.05,.14,.26,.25]]],
shipping:[[1935,[.28,.52,.20]],[1937,[.32,.48,.20]],[1941,[.38,.40,.22]],[1944,[.34,.46,.20]]]},
DE:{steel:[[1935,[.14,.10,.03,.20,.28,.25]],[1937,[.16,.09,.03,.22,.30,.20]],[1941,[.15,.08,.05,.24,.34,.14]],[1944,[.13,.07,.08,.26,.36,.10]]],
shipping:[[1935,[.24,.56,.20]],[1937,[.30,.50,.20]],[1941,[.38,.40,.22]],[1944,[.40,.38,.22]]]},
CN:{steel:[[1935,[.05,.06,.03,.07,.34,.45]],[1937,[.04,.05,.03,.08,.40,.40]],[1941,[.03,.04,.03,.09,.43,.38]],[1944,[.03,.04,.03,.10,.44,.36]]],
shipping:[[1935,[.30,.50,.20]],[1937,[.36,.44,.20]],[1941,[.40,.38,.22]],[1944,[.40,.38,.22]]]},
CCP:{steel:[[1935,[.03,.03,.03,.03,.48,.40]],[1937,[.03,.03,.03,.04,.49,.38]],[1941,[.03,.03,.03,.04,.50,.37]],[1944,[.03,.03,.03,.05,.50,.36]]],
shipping:[[1935,[.34,.48,.18]],[1937,[.36,.46,.18]],[1941,[.38,.44,.18]],[1944,[.38,.44,.18]]]},
MAN:{steel:[[1935,[.05,.08,.03,.06,.24,.54]],[1937,[.05,.09,.03,.07,.26,.50]],[1941,[.06,.10,.03,.08,.28,.45]],[1944,[.06,.10,.04,.09,.30,.41]]],
shipping:[[1935,[.22,.60,.18]],[1937,[.26,.56,.18]],[1941,[.30,.50,.20]],[1944,[.32,.48,.20]]]},
TH:{steel:[[1935,[.08,.10,.03,.06,.28,.45]],[1937,[.09,.10,.03,.07,.30,.41]],[1941,[.10,.10,.04,.08,.34,.34]],[1944,[.08,.09,.04,.07,.34,.38]]],
shipping:[[1935,[.20,.62,.18]],[1937,[.24,.58,.18]],[1941,[.30,.50,.20]],[1944,[.28,.52,.20]]]},
FR:{steel:[[1935,[.22,.14,.05,.14,.24,.21]],[1937,[.23,.13,.05,.16,.26,.17]],[1941,[.12,.14,.04,.08,.20,.42]],[1944,[.12,.14,.04,.08,.20,.42]]],
shipping:[[1935,[.24,.56,.20]],[1937,[.30,.50,.20]],[1941,[.22,.58,.20]],[1944,[.22,.58,.20]]]},
SU:{steel:[[1935,[.14,.08,.03,.16,.32,.27]],[1937,[.15,.08,.03,.18,.34,.22]],[1941,[.12,.07,.04,.22,.42,.13]],[1944,[.12,.07,.05,.23,.42,.11]]],
shipping:[[1935,[.24,.56,.20]],[1937,[.28,.52,.20]],[1941,[.40,.38,.22]],[1944,[.42,.36,.22]]]}
};
function allocationBandStartYm(side,bandYear){
if(bandYear===1935)return 1935*12+1;
if(bandYear===1937)return 1937*12+(['JP','CN','CCP','MAN'].includes(side)?7:1);
if(bandYear===1941){
 if(['FR','IT','UK','AU'].includes(side))return 1940*12+6; // 仏陥落・伊参戦・英本土戦
 if(side==='NL')return 1940*12+5; // 蘭本土陥落
 if(['DE','SU'].includes(side))return 1941*12+6;
 return 1941*12+12;} // 日米英蘭豪泰満中は太平洋開戦
if(bandYear===1944)return side==='IT'?1943*12+9:1944*12+1;
return bandYear*12+1;}
function initialAllocation(side,kind='steel',year=1935,month=1){
const keys=ALLOCATION_KEYS[kind]||ALLOCATION_KEYS.steel;
const bands=ALLOCATION_PROFILES[side]?.[kind];
const fallback=kind==='shipping'?[.34,.46,.20]:[.28,.16,.08,.16,.18,.14];
let values=fallback;
if(bands){
 const ym=(year||1935)*12+Math.max(1,Math.min(12,month||1));
 // 大きな跳躍は中間帯（前後の中点）を挟み、月粒度の転換にドリフトが追いつく形にする
 const midpointAt={1941:{US:1940*12+7,UK:1939*12+9,AU:1939*12+9,IT:1939*12+9,DE:1939*12+9},
  1944:{JP:1943*12+7,US:1943*12+7,UK:1943*12+7,DE:1943*12+7,SU:1943*12+7}};
 bands.forEach(([from,v],i)=>{
  const start=allocationBandStartYm(side,from),mid=midpointAt[from]?.[side];
  if(mid&&i>0&&ym>=mid&&ym<start)values=v.map((x,j)=>(x+bands[i-1][1][j])/2);
  else if(ym>=start)values=v;});}
const out={};keys.forEach((k,i)=>{out[k]=values[i]??fallback[i];});
const total=Object.values(out).reduce((a,v)=>a+v,0);
if(total>0)keys.forEach((k)=>{out[k]/=total;});
return out;
}
// 配分正規化: 合計1かつ全項目が最低3%を割らないことを保証する。
// 単純な合計割りは最低値付近の項目を3%未満へ押し下げるため、最低3%を先に確保し、
// 残りを「最低値を超える分」に比例配分する（全項目3%以上・合計1の入力では恒等変換）。
function normalizeAllocationShares(alloc,defaults=null){
const keys=Object.keys(alloc||{});if(!keys.length)return alloc;
const floor=0.03,rest=Math.max(0,1-floor*keys.length);
const excess={};let excessTotal=0;
keys.forEach(k=>{const v=Number.isFinite(alloc[k])?alloc[k]:(defaults?.[k]??floor);
excess[k]=Math.max(0,v-floor);excessTotal+=excess[k];});
keys.forEach(k=>{alloc[k]=floor+(excessTotal>0?rest*excess[k]/excessTotal:rest/keys.length);});
return alloc;}
// 年代移行: 目標配分へ1ターン最大0.10%ずつ寄せる（年代帯の差は1〜2年でほぼ移行）。
// プレイヤーが手動調整した種類（allocationAdjusted）は移行対象外とし、選択を上書きしない。
function processAllocationDrift(state){
const h=state?.historical;if(!h?.mobilization||!h?.shipping)return;
const year=state.eraYear||1935,playerSide=state.playerSide||'JP';
FACTIONS.forEach((side)=>{
[['steel',h.mobilization[side]?.steelAllocation],['shipping',h.shipping[side]?.allocation]].forEach(([kind,alloc])=>{
if(!alloc)return;
if(side===playerSide&&h.allocationAdjusted?.[kind])return;
const target=initialAllocation(side,kind,year,state.eraMonth||1);
Object.keys(target).forEach((k)=>{
const cur=Number.isFinite(alloc[k])?alloc[k]:target[k];
alloc[k]=cur+clamp(target[k]-cur,-0.00045,0.00045); // 正規化の増幅込みで実効約0.10%/ターン
});
normalizeAllocationShares(alloc,target); // ドリフト後も最低3%を割らない
});
});
}

// 人的資源モデル（ステップ3）: MOBILIZATION_BASE は「動員可能な総枠」であり、
// プール初期値はその一部だけ。manpower=未配属の予備兵力、skilled=未配属の熟練工、
// aircrew/navalCrew/seamen=訓練済み総数（搭乗中・乗艦中を含む）。
// 動員Lvで上限と流入が決まり、消耗（編成・補充・建造・損失）が実際に効く。
const MOB_INIT_FRAC={manpower:0.10,skilled:0.28,aircrew:0.38,navalCrew:0.28,seamen:0.85};
const MOB_CAP_FRAC={
manpower:[0.14,0.22,0.30,0.38],skilled:[0.38,0.48,0.58,0.68],
aircrew:[0.55,0.85,1.15,1.45],navalCrew:[0.38,0.52,0.68,0.85],seamen:[1.00,1.10,1.20,1.30]};
function mobilizationCap(side,key,level){
const base=MOBILIZATION_BASE[side]?.[key]||0, frac=MOB_CAP_FRAC[key]?.[clamp(Math.round(level||0),0,3)]??1;
return Math.round(base*frac);
}
function initialMobilization(side,year,month=1){
const b=MOBILIZATION_BASE[side]||{};
return {manpower:Math.round((b.manpower||0)*MOB_INIT_FRAC.manpower),
skilled:Math.round((b.skilled||0)*MOB_INIT_FRAC.skilled),
aircrew:Math.round((b.aircrew||0)*MOB_INIT_FRAC.aircrew),
aircrewQuality:b.aircrewQuality||60,
navalCrew:Math.round((b.navalCrew||0)*MOB_INIT_FRAC.navalCrew),
seamen:Math.round((b.seamen||0)*MOB_INIT_FRAC.seamen),
level:year>=1941?2:year>=1937?1:0,fatigue:0,
steelAllocation:initialAllocation(side,'steel',year,month)};
}

// 装備希釈・補充バランス（2026-12-16 A案＋国別難度）:
// 充足率は「カテゴリ別必要数に対する保有率の加重平均」で毎ターン再計算する。
// 初期配置の装備辞書は重火器の代表値であり小銃等の全量ではないため、
// 不足分は equipmentCreditByCat（抽象保有）として初期充足まで補う。
// クレジットは戦闘損耗で減り、人的補充では必要数が増えて薄まる。
// 回復は備蓄在庫からの実装備引き当てのみ（無原資生成なし）。
// 国別係数は史実の補充方式を難度として表すが、船腹・護衛・生産配分・
// 定期輸送・後方再編成への投資で克服できるよう供給係数で上書き可能にする。
const EQUIPMENT_FILL_BALANCE={
categoryWeights:{infantryWeapon:3,artillery:2,armor:2,antiAir:1.5,coastalArtillery:1.5,logistics:1,heavyMachinery:1,landingCraft:1},
categoryLabels:{infantryWeapon:'歩兵火器',artillery:'砲兵',armor:'機甲',antiAir:'対空',coastalArtillery:'沿岸砲',logistics:'輜重',heavyMachinery:'重機',landingCraft:'上陸舟艇'},
// 初期・分割部隊の代表値スケール必要数（1000名あたり）
unitProfiles:{
infantry:{infantryWeapon:6},artillery:{artillery:18},coastalArtillery:{coastalArtillery:12},
armor:{armor:24},antiAir:{antiAir:16},logistics:{logistics:48},
engineer:{heavyMachinery:4,logistics:8},recon:{infantryWeapon:12,logistics:8},
signals:{infantryWeapon:2,logistics:4},medical:{logistics:12},security:{infantryWeapon:4},
heavyMachinery:{heavyMachinery:8},landingCraft:{landingCraft:12}},
// 編成テンプレート由来部隊の必要数（REGULAR_BRANCHES の per1000 と一致させる）
formationProfiles:{
infantry:{infantryWeapon:24,artillery:4,logistics:8},artillery:{artillery:18,logistics:12},
armor:{armor:24,infantryWeapon:6,logistics:10},antiAir:{antiAir:16,logistics:8},
logistics:{logistics:30},engineer:{heavyMachinery:2.5},recon:{infantryWeapon:10},
signals:{infantryWeapon:2,logistics:4},medical:{logistics:4},security:{infantryWeapon:4}},
// 陣営別初期充足（1935年。比島・中国・共産党の装備劣弱を表現）
initialFill:{JP:0.92,US:0.90,UK:0.90,AU:0.85,NL:0.82,FR:0.84,TH:0.68,MAN:0.70,CN:0.55,CCP:0.42,SU:0.78,DE:0.92,IT:0.80},
// 補充方式の国別難度: manpower/equipment=処理能力倍率、recruitExp=補充兵の経験値、
// shippingSensitivity=船腹・護衛・前線配分への感応度（高いほど投資効果も大きい）
replenishment:{
JP:{manpower:0.85,equipment:0.80,recruitExp:38,shippingSensitivity:1.0},   // 留守師団方式・船腹と護衛が隘路
US:{manpower:1.30,equipment:1.35,recruitExp:28,shippingSensitivity:0.45},  // 個別補充・充足は保てるが経験が薄まる
UK:{manpower:0.80,equipment:1.05,recruitExp:40,shippingSensitivity:0.70},  // 装備は本土+インド、人は上限（1944年以降さらに細る）
AU:{manpower:0.90,equipment:0.85,recruitExp:36,shippingSensitivity:0.55},
NL:{manpower:0.70,equipment:0.60,recruitExp:34,shippingSensitivity:0.80},
FR:{manpower:0.75,equipment:0.70,recruitExp:36,shippingSensitivity:0.80},  // 1940年6月以降は補給途絶で大幅減
TH:{manpower:0.80,equipment:0.55,recruitExp:32,shippingSensitivity:0.35},
MAN:{manpower:0.85,equipment:0.65,recruitExp:32,shippingSensitivity:0.35},
CN:{manpower:1.10,equipment:0.50,recruitExp:30,shippingSensitivity:0.25},  // 人は厚いが装備は供与ルート・輸入次第
CCP:{manpower:0.90,equipment:0.35,recruitExp:35,shippingSensitivity:0.10}, // 鹵獲主体（備蓄在庫のみで回復）
SU:{manpower:1.15,equipment:0.95,recruitExp:32,shippingSensitivity:0.30},  // 現地徴発＋後方再編成で回復が速い
DE:{manpower:1.10,equipment:1.10,recruitExp:38,shippingSensitivity:0.40},
IT:{manpower:0.85,equipment:0.75,recruitExp:34,shippingSensitivity:0.60}},
attritionCreditMul:1.15,
needCapPer1000:{infantryWeapon:24,artillery:36,armor:48,antiAir:32,coastalArtillery:24,logistics:96,heavyMachinery:16,landingCraft:24}, // 分割で割り戻した必要数の上限 // 抽象保有の損耗は人的損耗率の1.15倍（装備は人より失われやすい）
refitManpowerMul:1.35,refitEquipmentMul:1.60, // 後方・本土で待機/防御中の再編成
frontlineOrderMul:{attack:0.55,encircle:0.55,bombard:0.70,defense:1.0,wait:1.25,retreat:0.40},
replenishTarget:0.85}; // 装備補充の回復目標（基準が低い部隊も供与・生産でここまで改善できる）
const DECISIONS = {
wang_regime:{year:1940,month:3,title:'汪兆銘政権の樹立',body:'南京に汪兆銘政権を樹立しますか？占領地の治安と資源徴収は改善しますが、重慶との和平は遠のき、米英関係が悪化します。'},
northern_indochina:{year:1940,month:9,title:'北部仏印進駐',body:'北部仏印へ進駐しますか？ハノイ周辺の基地使用権を得て仏印援蒋ルートを遮断できますが、米英蘭の部分禁輸を招きます。'},
tripartite:{year:1940,month:9,title:'日独伊三国同盟',body:'三国同盟を締結しますか？独伊との連携（同盟化による貿易優遇）は強まりますが、米英関係が悪化し禁輸が進みます。'},
soviet_neutrality:{year:1941,month:4,title:'日ソ中立条約',body:'日ソ中立条約を締結しますか？北方の安全が高まり南進しやすくなります。'},
southern_indochina:{year:1941,month:7,title:'南部仏印進駐',body:'南部仏印へ進駐しますか？サイゴン・カムラン湾の使用権を得てマレー方面へ進出できますが、米英蘭豪の資産凍結と石油禁輸を招きます。'},
thai_access:{year:1941,month:12,title:'タイ通行要求',body:'タイへ通行と基地使用を要求しますか？承諾すれば日泰同盟が成立し、タイ領内の通行・基地使用権を得てマレー作戦が容易になります。（史実では1941年12月21日に同盟条約が締結されました）'},
thai_burma_railway:{year:1942,month:6,title:'泰緬鉄道の建設',body:'カンチャナブリとモールメイン（タンビュザヤ接続）を結ぶ泰緬鉄道を建設しますか？前提：両拠点が自軍・同盟・使用権下にあること。カンチャナブリのセメント・鉄鋼を消費し、工期は約420日です。条件未達・見送りの場合は約4か月後に再提示されます。'},
// 改装判断（史実の近代化改装時期。見送りは約1年後に再提示、改装前仕様のままでは対空等が劣る）
refit_kongo_1935:{year:1935,month:8,category:'改装判断',shipName:'金剛',fromClass:'kongo_1935_bb',presetKey:'bb_fast_refit',title:'金剛 第二次近代化改装',body:'金剛を機関換装・高速戦艦化の大改装（約450日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_akagi_1935:{year:1935,month:11,category:'改装判断',shipName:'赤城',fromClass:'akagi_3deck_cv',presetKey:'cv_flush_deck',title:'赤城 一段全通甲板化大改装',body:'赤城を一段全通甲板化の大改装（約540日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_ise_1935:{year:1935,month:12,category:'改装判断',shipName:'伊勢',fromClass:'ise_1935_bb',presetKey:'ise_modernize',title:'伊勢 近代化大改装',body:'伊勢を近代化大改装（約540日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_ryujo_1936:{year:1936,month:6,category:'改装判断',shipName:'龍驤',fromClass:'ryujo_1935_cv',presetKey:'ryujo_reinforce',title:'龍驤 船体補強改装',body:'龍驤を船体補強改装（約180日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_myoko_1937:{year:1935,month:6,category:'改装判断',shipName:'妙高',fromClass:'myoko_1935_ca',presetKey:'myoko_2nd_refit',title:'妙高 第一次改装',body:'妙高を20.3cm砲・四連装魚雷換装の第一次改装（約360日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_nachi_1937:{year:1936,month:1,category:'改装判断',shipName:'那智',fromClass:'myoko_1935_ca',presetKey:'myoko_2nd_refit',title:'那智 第一次改装',body:'那智を20.3cm砲・四連装魚雷換装の第一次改装（約360日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_fuso_1937:{year:1937,month:6,category:'改装判断',shipName:'扶桑',fromClass:'fuso_1935_bb',presetKey:'fuso_aa_refit',title:'扶桑 対空兵装増備改装',body:'扶桑を対空兵装増備改装（約270日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_yamashiro_1938:{year:1938,month:2,category:'改装判断',shipName:'山城',fromClass:'fuso_1935_bb',presetKey:'fuso_aa_refit',title:'山城 対空兵装増備改装',body:'山城を対空兵装増備改装（約270日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_takao_1938:{year:1938,month:5,category:'改装判断',shipName:'高雄',fromClass:'takao_early_ca',presetKey:'takao_modernize',title:'高雄 近代化改装',body:'高雄を近代化改装（約360日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_atago_1938:{year:1938,month:11,category:'改装判断',shipName:'愛宕',fromClass:'takao_early_ca',presetKey:'takao_modernize',title:'愛宕 近代化改装',body:'愛宕を近代化改装（約360日）に入れますか？工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_yamato_1944:{year:1944,month:2,category:'改装判断',shipName:'大和',fromClass:'yamato_bb',presetKey:'yamato_aa_refit_1944',title:'大和 対空兵装大改装',body:'大和を対空兵装大改装（約90日）に入れますか？両舷の副砲を撤去して高角砲と25mm機銃を増備し、13号電探も追加します。工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_musashi_1944:{year:1944,month:4,category:'改装判断',shipName:'武蔵',fromClass:'yamato_bb',presetKey:'yamato_aa_refit_1944',title:'武蔵 対空兵装大改装',body:'武蔵を対空兵装大改装（約90日）に入れますか？両舷の副砲を撤去して25mm機銃を増備し、13号電探も追加します。工事中は出撃不可。見送りは約1年後に再提示します。'},
refit_yamato_1945:{year:1944,month:11,category:'改装判断',shipName:'大和',fromClass:'yamato_1944_bb',presetKey:'yamato_final_refit_1945',title:'大和 最終対空増備',body:'呉へ帰投した大和に最終対空増備（約45日、着工は1945年以降）を行いますか？25mm機銃をさらに増設し、水上偵察機はほぼ降ろされます。1944年中に承認した場合は1945年1月に着工を再提示します。工事中は出撃不可。見送りは約1年後に再提示します。'}
};
const REFIT_DECISION_IDS = Object.keys(DECISIONS).filter((id) => DECISIONS[id].category === '改装判断');

function defaultAlignment(a,b,year=1935,month=1,pacificWar=null) {
// 太平洋戦争の開戦は南部仏印進駐の判断（または宣戦布告）に依存するため、
// 年代だけで共同交戦・敵対にしない。pacificWar未指定（新規に1941年12月以降で
// 始まる状態・戦術シナリオ）のみ年代既定で開戦済みとみなす。
const pacificOpen=pacificWar==null?(year>1941||(year===1941&&month>=12)):pacificWar;
const k=pairKey(a,b);
if (a===b) return 'ally';
if (['JP-MAN'].includes(k)) return 'puppet';
if (k==='CCP-CN') return (year>1937||(year===1937&&month>=7))?'united_front':'hostile';
if (k==='JP-TH') return 'neutral'; // 日泰同盟はタイ通行要求の判断イベント経由でのみ成立する
if (k==='FR-JP') return (year>1940||(year===1940&&month>=6))?'vichy':'neutral'; // ヴィシー体制は1940年6月の仏休戦以降
if (['DE-JP','IT-JP','DE-IT'].includes(k)) return (year>1940||(year===1940&&month>=9))?'ally':'neutral';
// ソ連: 1935年は中立寄り。日ソは国境紛争期(1938-39)敵対、中立条約期(1941-04〜1945-08)は中立、1945-08参戦で敵対。対独は1941-06以降連合側と共同交戦、対中は1937年以降援助関係(共同交戦扱い)
if (a==='SU'||b==='SU') {
const other=a==='SU'?b:a;
if (['JP','MAN'].includes(other)) {
// 太平洋戦争を回避した世界では1945年8月に無条件で敵対化しない（pacificWar不明の新規状態のみ年代既定）
if ((year>1945||(year===1945&&month>=8))&&pacificWar!==false) return 'hostile';
if ((year===1938&&month>=7)||(year===1939&&month<=9)) return 'hostile';
return 'neutral';
}
if (['DE','IT'].includes(other)) return (year>1941||(year===1941&&month>=6))?'hostile':'neutral';
if (other==='UK') return (year>1941||(year===1941&&month>=6))?'co_belligerent':'neutral';
if (other==='US') return (year>1941||(year===1941&&month>=12))?'co_belligerent':'neutral';
if (['AU','NL','FR'].includes(other)) return 'neutral';
if (other==='CN') return 'neutral'; // 1937年8月の不可侵条約と軍事援助は共同交戦ではない（援助は援蒋ルートで表す）
if (other==='CCP') return 'neutral'; // ソ連の援助先は国民政府。中共との共同交戦は史実にない
return 'neutral';
}
// 外交モデル分離第二段階（経済・補給共有に関わる範囲）:
// 1935年時点で米英蘭豪中は一括同盟ではない。補給共有・貿易優遇（isAlliedPair経由）が
// 平時から過剰に効かないよう、共同交戦は実際に戦争が始まる時期から付与する。
// 英豪は英連邦として同盟、英仏は1939年9月〜1940年6月のみ同盟（仏陥落後は中立/ヴィシー）。
// 日満と米英蘭豪も開戦（1941年12月）までは中立（関係値・禁輸で緊張を表す）で、敵対扱いにしない。
const atLeast=(yy,mm)=>year>yy||(year===yy&&month>=mm);
if (k==='AU-UK') return 'ally';
if (k==='FR-UK') return atLeast(1939,9)&&!atLeast(1940,7)?'ally':'neutral';
const western=WESTERN_POWERS;
if (western.includes(a)&&western.includes(b)) return pacificOpen?'co_belligerent':'neutral';
if ((['CN','CCP'].includes(a)&&western.includes(b))||(western.includes(a)&&['CN','CCP'].includes(b))) return pacificOpen?'co_belligerent':'neutral';
if (['FR'].includes(a)||['FR'].includes(b)) {
const other=a==='FR'?b:a;
if (['US','NL','AU','CN','CCP'].includes(other)) return 'neutral';
}
const axisAsia=['JP','MAN'];
if ((axisAsia.includes(a)&&western.includes(b))||(western.includes(a)&&axisAsia.includes(b))) return pacificOpen?'hostile':'neutral';
// 日中は満州事変・華北分離工作の経緯で1935年時点でも敵対（1937年7月に交戦へ移行）
if ((axisAsia.includes(a)&&['CN','CCP'].includes(b))||(['CN','CCP'].includes(a)&&axisAsia.includes(b))) return 'hostile';
if (['DE','IT'].includes(a)||['DE','IT'].includes(b)) {
const other=['DE','IT'].includes(a)?b:a;
if (['US','UK','NL','AU','FR','CN','CCP'].includes(other)) {
if (other==='US') return atLeast(1941,12)?'hostile':'neutral';
if (['DE','IT'].includes(a)&&['DE','IT'].includes(b)) return 'neutral';
if (other==='NL') return atLeast(a==='IT'||b==='IT'?1940:1940,a==='IT'||b==='IT'?6:5)?'hostile':'neutral';
if (other==='FR') return atLeast(a==='IT'||b==='IT'?1940:1939,a==='IT'||b==='IT'?6:9)&&!atLeast(1940,7)?'hostile':'neutral';
return atLeast(a==='IT'||b==='IT'?1940:1939,a==='IT'||b==='IT'?6:9)?'hostile':'neutral';
}
return 'neutral';
}
return 'neutral';
}
function historicalWar(a,b,year=1935,month=1,pacificWar=null) {
const pacificOpen=pacificWar==null?(year>1941||(year===1941&&month>=12)):pacificWar;
const pair=[a,b], has=(...xs)=>xs.some(x=>pair.includes(x));
if (has('CN','CCP')&&has('JP','MAN')) return year>1937||(year===1937&&month>=7);
if (has('JP','MAN')&&has(...WESTERN_POWERS)) return pacificOpen; // タイは判断イベント経由のため年代では交戦にしない
if (has('DE')&&has('UK','AU')) return year>1939||(year===1939&&month>=9);
if (has('DE')&&has('FR')) return (year===1939&&month>=9)||(year===1940&&month<=6); // 1940年6月休戦で終了
if (has('DE')&&has('NL')) return year>1940||(year===1940&&month>=5); // 独蘭開戦は1940年5月
if (has('IT')&&has('UK','AU','NL')) return year>1940||(year===1940&&month>=6);
if (has('IT')&&has('FR')) return year===1940&&month===6; // 仏伊も1940年6月休戦で終了
if (has('DE','IT')&&has('US')) return year>1941||(year===1941&&month>=12);
// ソ連参戦: 1945年8月に対日・対満開戦。ノモンハンは限定紛争として全面戦争にしない（敵対+戦訓イベントで表現）
if (has('SU')&&has('JP','MAN')) return pacificWar!==false&&(year>1945||(year===1945&&month>=8));
if (has('SU')&&has('DE','IT')) return year>1941||(year===1941&&month>=6);
return false;
}
const ensureHistCache=new WeakMap(); const ensureHistInProgress=new WeakSet();
function ensureHistoricalSystems(state) {
if (!state || ensureHistInProgress.has(state)) return state?.historical || null;
ensureHistInProgress.add(state);
try { return ensureHistoricalSystemsInner(state);} finally { ensureHistInProgress.delete(state);}
}
function ensureHistoricalSystemsInner(state) {
activeState=state;
// 高速経路: 同一ターン内の再呼び出しは全正規化（全拠点・全陣営走査）を繰り返さない。
// ターン進行・年月変更・旧形式ミラー出現・拠点数変更で必ず再正規化する。
{
const c=ensureHistCache.get(state);
if(c&&c.h===state.historical&&c.turn===(state.currentTurn||1)&&c.year===(state.eraYear||1935)
&&c.month===(state.eraMonth||1)&&c.bases===(state.bases||[]).length
&&!(state.declaredWars?.length||state.diplomacy)){
// 同ターン内に外部から壊れた値が入った場合は高速経路を使わず再正規化する（安価な健全性確認）
const h=c.h; let sane=Boolean(h.diplomacyMigrationDone&&h.manpowerModelV2&&h.requisitionAccountingV1&&h.requisitionAccountingV2&&Array.isArray(h.heldDecisions)&&h.decisionRetryAfter&&h.objectives);
if(sane){const done=h.decisionsDone||{};const seen=new Set();
for(const id of [...(h.pendingDecisions||[]),...(h.heldDecisions||[])]){if(!DECISIONS[id]||done[id]||seen.has(id)){sane=false;break;}seen.add(id);}}
if(sane)for(const f of FACTIONS){
const sh=h.shipping?.[f],mb=h.mobilization?.[f],rs=h.railStock?.[f];
if(!sh||!mb||!rs||!Number.isFinite(sh.cargo)||!Number.isFinite(sh.tanker)||!Number.isFinite(rs.coal)
||!Number.isFinite(mb.manpower)||mb.manpower>mobilizationCap(f,'manpower',mb.level)){sane=false;break;}
const sum=(o)=>Object.values(o||{}).reduce((a,v)=>a+(Number(v)||0),0);
if(Math.abs(sum(mb.steelAllocation)-1)>1e-6||Math.abs(sum(sh.allocation)-1)>1e-6
||!(mb.steelAllocation?.escort>0)||!(mb.steelAllocation?.civilian>0)||!(sh.allocation?.frontline>=0)){sane=false;break;}
}
if(sane)return h;
}
}
const year=state.eraYear||1935, month=state.eraMonth||1;
const hadHistorical=Boolean(state.historical && typeof state.historical==='object');
if (!hadHistorical) state.historical={};
const h=state.historical;
// 既存セーブでは太平洋戦争の開戦有無を南部仏印フラグ・宣戦布告・既存交戦ペアから判定し、
// 年代だけで共同交戦・敵対へ倒さない。新規状態が1941年12月以降で始まる場合のみ開戦済み既定。
const westernPowers=WESTERN_POWERS;
const pacificWarKnown=hadHistorical
? Boolean(h.flags?.pacificWar||h.flags?.southernIndochina)
  || (state.declaredWars||[]).some(w=>((['JP','MAN'].includes(w.a)&&westernPowers.includes(w.b))||(westernPowers.includes(w.a)&&['JP','MAN'].includes(w.b))))
  || Object.entries(h.diplomacyPairs||{}).some(([k,p])=>p?.war&&k.split('-').some(x=>['JP','MAN'].includes(x))&&k.split('-').some(x=>westernPowers.includes(x)))
: null;
h.version=1;
if (!h.diplomacyPairs) h.diplomacyPairs={};
FACTIONS.forEach((a)=>FACTIONS.forEach((b)=>{
if (a>=b) return;
const k=pairKey(a,b);
if (!h.diplomacyPairs[k]) { const initRel=(a==='JP'||b==='JP')?(global.SolomonStrategicWorld?.INITIAL_DIPLOMACY?.[a==='JP'?b:a]||0):0; h.diplomacyPairs[k]={relation:initRel,alignment:defaultAlignment(a,b,year,month,pacificWarKnown),war:historicalWar(a,b,year,month,pacificWarKnown),access:false}; }
}));
if (!h.embargo) h.embargo={};
['US','UK','NL','AU','FR'].forEach((p)=>{ if(h.embargo[p]==null)h.embargo[p]=0;});
if (!h.flags) h.flags={};
if (!Array.isArray(h.pendingDecisions)) h.pendingDecisions=[];
// 判断の保留・再検討（旧セーブに無くても補完する）
if (!Array.isArray(h.heldDecisions)) h.heldDecisions=[];
h.heldDecisions=h.heldDecisions.filter((id)=>DECISIONS[id]&&!h.pendingDecisions.includes(id));
if (!h.decisionsDone||typeof h.decisionsDone!=='object') h.decisionsDone={};
if (!h.decisionRetryAfter||typeof h.decisionRetryAfter!=='object') h.decisionRetryAfter={};
// 判断状態の正規化（重複・未知ID・実行済みのpending/held残留でモーダルが詰まないように）
const normDecisions=(list)=>[...new Set(list.filter((id)=>DECISIONS[id]&&h.decisionsDone[id]!=='accepted'&&h.decisionsDone[id]!=='expired'))];
h.pendingDecisions=normDecisions(h.pendingDecisions);
h.heldDecisions=normDecisions(h.heldDecisions).filter((id)=>!h.pendingDecisions.includes(id));
if (!h.objectives||typeof h.objectives!=='object') h.objectives={};
if (!h.garrisonDispatchDone||typeof h.garrisonDispatchDone!=='object') h.garrisonDispatchDone={};
if (!h.garrisonDispatchNotified||typeof h.garrisonDispatchNotified!=='object') h.garrisonDispatchNotified={};
if (!h.shipping) h.shipping={};
FACTIONS.forEach((side)=>{
if (!h.shipping[side]) h.shipping[side]={...SHIPPING_BASE[side],allocation:initialAllocation(side,'shipping',year,month),losses:0,efficiency:1};
});
if (!h.mobilization) h.mobilization={};
FACTIONS.forEach((side)=>{
if (!h.mobilization[side]||typeof h.mobilization[side]!=='object') h.mobilization[side]=initialMobilization(side,year,month);
});
if (!h.railStock||typeof h.railStock!=='object') h.railStock={};
FACTIONS.forEach((side)=>{if(!h.railStock[side]||typeof h.railStock[side]!=='object')h.railStock[side]={...RAIL_STOCK_BASE[side],priority:'military'};});
// 配分の手動調整フラグ: 新規開始（1935年・初ターン）は年代移行に任せ、進行済み旧セーブは
// プレイヤーの選択を守るため調整済みとして扱う（年代移行で上書きしない）。
if(!h.allocationAdjusted||typeof h.allocationAdjusted!=='object'){const progressed=hadHistorical&&((state.currentTurn||1)>1||year>1935);
const playerSide0=state.playerSide||'JP';
const atInitial=(alloc,kind)=>{if(!alloc||typeof alloc!=='object')return true;const init=initialAllocation(playerSide0,kind,1935,1);return Object.keys(init).every(k=>Math.abs((Number.isFinite(alloc[k])?alloc[k]:init[k])-init[k])<0.005);};
h.allocationAdjusted={steel:progressed&&!atInitial(h.mobilization?.[playerSide0]?.steelAllocation,'steel'),shipping:progressed&&!atInitial(h.shipping?.[playerSide0]?.allocation,'shipping')};}
if(!Array.isArray(h.medicalReturns))h.medicalReturns=[];h.medicalReturns=h.medicalReturns.filter(r=>r&&Number.isFinite(r.men)&&r.men>0);
if (!h.china) h.china={wangRegime:false,guerrillaPressure:year>=1937?35:8,security:{}};
if (!h.europe) h.europe={barbarossa:year>=1941};
const finite=(v,d)=>Number.isFinite(v)?v:d;
const normalizeAllocation=(alloc,defaults)=>{Object.entries(defaults).forEach(([k,v])=>{alloc[k]=clamp(finite(alloc[k],v),0.03,0.9);});Object.keys(alloc).forEach(k=>{if(!(k in defaults))delete alloc[k];});normalizeAllocationShares(alloc,defaults);};
FACTIONS.forEach((side)=>{const ship=h.shipping[side];ship.cargo=clamp(finite(ship.cargo,SHIPPING_BASE[side].cargo),0,abstractProductionHardCap(side,'merchantCargo'));ship.tanker=clamp(finite(ship.tanker,SHIPPING_BASE[side].tanker),0,abstractProductionHardCap(side,'merchantTanker'));ship.losses=Math.max(0,finite(ship.losses,0));ship.efficiency=clamp(finite(ship.efficiency,1),0.2,1.2);ship.lastCoalImport=Math.max(0,finite(ship.lastCoalImport,0));if(!ship.allocation||typeof ship.allocation!=='object')ship.allocation={};normalizeAllocation(ship.allocation,initialAllocation(side,'shipping',year,month));const mob=h.mobilization[side];const mobInit=initialMobilization(side,year,month);Object.entries(MOBILIZATION_BASE[side]).forEach(([k,v])=>{mob[k]=Math.max(0,finite(mob[k],mobInit[k]??v));});mob.level=clamp(Math.round(finite(mob.level,mobInit.level)),0,3);mob.fatigue=clamp(finite(mob.fatigue,0),0,60);mob.aircrewQuality=clamp(finite(mob.aircrewQuality,MOBILIZATION_BASE[side].aircrewQuality||60),20,98);['lastAircraft','lastShipCrewDemand'].forEach((k)=>{if(mob[k]!=null&&!Number.isFinite(mob[k]))delete mob[k];});if(!mob.steelAllocation||typeof mob.steelAllocation!=='object')mob.steelAllocation={};normalizeAllocation(mob.steelAllocation,initialAllocation(side,'steel',year,month));const rs=h.railStock[side];Object.entries(RAIL_STOCK_BASE[side]).forEach(([k,v])=>{const capK=k==='locomotives'?abstractProductionHardCap(side,'railLocomotive'):k==='wagons'?abstractProductionHardCap(side,'railWagon'):v*1.6;rs[k]=clamp(finite(rs[k],v),0,capK);});if(!['military','civilian','coal'].includes(rs.priority))rs.priority='military';});
// 人的資源モデル移行（旧セーブの巨大プールを動員Lv上限へ寄せる。一回限り）
if(!h.manpowerModelV2){FACTIONS.forEach((side)=>{const mob=h.mobilization[side];['manpower','skilled','aircrew','navalCrew','seamen'].forEach((k)=>{mob[k]=Math.min(mob[k],mobilizationCap(side,k,mob.level));});});h.manpowerModelV2=true;}
// 徴用船腹の勘定移行（2026-12-20、一回限り・冪等）: 既存の徴用系輸送船
// （日本の初期特設輸送船5隻・旧セーブで建造済みの特設/高速貨物船と
// その建造中ジョブ）は船腹から引かれていなかったため、二重計上分を差し引く。
// 艦隊配列が無い部分状態では旗を立てず、完全な状態で初めて移行する。
if(!h.requisitionAccountingV1&&Array.isArray(state.fleets)){
FACTIONS.forEach((side)=>{
let deduct=0,deductTanker=0;
(state.fleets||[]).filter(f=>f.owner===side).forEach(f=>(f.ships||[]).forEach(sh=>{if(sh.classKey!=='aux_gunboat'&&sh.classKey!=='aux_subchaser')deduct+=requisitionedClassTonnage(sh.classKey);deductTanker+=requisitionedTankerTonnage(sh.classKey);})); // 特設艦艇はV2でJP/MANのみ処理 // 沈没分も差し引く（沈んだ徴用商船の船腹を復活させない。除籍済みで艦隊から消えた分は捕捉不能）
(state.buildQueue||[]).filter(q=>q.owner===side&&!q.paidShippingTonnage&&q.classKey!=='aux_gunboat'&&q.classKey!=='aux_subchaser').forEach(q=>{const t=requisitionedClassTonnage(q.classKey);if(t>0){deduct+=t;q.paidShippingTonnage=t;}}); // 支払い記録を補記し取消・中断で返還できるようにする
(state.buildQueue||[]).filter(q=>q.owner===side&&!q.paidTankerTonnage).forEach(q=>{const t=requisitionedTankerTonnage(q.classKey);if(t>0){deductTanker+=t;q.paidTankerTonnage=t;}});
if(deduct>0&&h.shipping[side])h.shipping[side].cargo=Math.max(0,(h.shipping[side].cargo||0)-deduct);
if(deductTanker>0&&h.shipping[side])h.shipping[side].tanker=Math.max(0,(h.shipping[side].tanker||0)-deductTanker);
});
h.requisitionAccountingV1=true;}
// 特設砲艦・特設駆潜艇の船腹勘定移行（2026-12-23監査、一回限り・冪等）:
// 分割後に船腹を引かず建造された既存艦・建造中ジョブ分を差し引く。
// 対象はJP/MAN所有のみ（ソ連初期配備の旧aux_gunboatは国境警備哨戒艦へ
// 移行する別物で、ソ連船腹からは引かない）。沈没分も差し引く。
if(!h.requisitionAccountingV2&&Array.isArray(state.fleets)){
['JP','MAN'].forEach((side)=>{
let deduct=0;
const fleets=[...(state.fleets||[]),...(state.withdrawnFleets||[]),
...((state.pendingReinforcements||[]).map((r)=>r?.fleet).filter(Boolean))];
fleets.filter(f=>f&&f.owner===side).forEach(f=>(f.ships||[]).forEach(sh=>{
if(sh.classKey==='aux_gunboat'||sh.classKey==='aux_subchaser'){
const t=requisitionedClassTonnage(sh.classKey);
if(!(sh.paidShippingTonnage>0)){deduct+=t;sh.paidShippingTonnage=t;}}}));
(state.buildQueue||[]).filter(q=>q.owner===side&&!q.paidShippingTonnage
&&(q.classKey==='aux_gunboat'||q.classKey==='aux_subchaser')).forEach(q=>{
const t=requisitionedClassTonnage(q.classKey);deduct+=t;q.paidShippingTonnage=t;});
if(deduct>0&&h.shipping[side])h.shipping[side].cargo=Math.max(0,(h.shipping[side].cargo||0)-deduct);
});
h.requisitionAccountingV2=true;}
Object.keys(h.embargo).forEach(p=>{h.embargo[p]=clamp(finite(h.embargo[p],0),0,4);});
Object.entries(h.diplomacyPairs).forEach(([k,p])=>{p.relation=clamp(finite(p.relation,0),-100,100);p.war=Boolean(p.war);p.access=Boolean(p.access);const player=state.playerSide||'JP';const partner=k.split('-').find(x=>x!==player);if(p.allyRequest!==undefined){if(k.split('-').includes(player)&&ALLY_REQUEST_PARTNERS.includes(partner))p.allyRequest=normalizeAllyRequestRecord(p.allyRequest,partner);else delete p.allyRequest;}});
importLegacyDiplomacyMirrors(state,h);
// 旧セーブ補完（外交分離第二段階）: 米英蘭豪中仏の内部ペアと日満対米英蘭豪ペアで、
// 旧仕様の一括 ally/hostile が残っていれば年代既定へ寄せる。交戦中ペアと、判断イベントで
// 決まる関係（日泰・日独伊・仏印ヴィシー・国共統一戦線）は対象外。
const MIGRATE_PAIRS=new Set();
['US','UK','NL','AU','CN','CCP','FR'].forEach((x,i,arr)=>arr.slice(i+1).forEach((y)=>MIGRATE_PAIRS.add(pairKey(x,y))));
['JP','MAN'].forEach((x)=>WESTERN_POWERS.forEach((y)=>MIGRATE_PAIRS.add(pairKey(x,y))));
MIGRATE_PAIRS.delete('CCP-CN');
// 移行は一回限り。毎回年代既定へ戻すと、判断イベントやプレイヤー操作で成立した
// 同盟・敵対が ensure のたびに巻き戻る。旧セーブは初回のみ移行してフラグを立てる。
if (!h.diplomacyMigrationDone) {
Object.entries(h.diplomacyPairs).forEach(([k,p])=>{
if (!MIGRATE_PAIRS.has(k)||p.war) return;
if (!['ally','hostile','co_belligerent'].includes(p.alignment)) return;
const [a,b]=k.split('-');
// 旧仕様で開戦前に共同交戦化したペアも、開戦していない場合は中立へ戻す
p.alignment=defaultAlignment(a,b,year,month,pacificWarKnown);
});
h.diplomacyMigrationDone=true;
}
(state.bases||[]).forEach((base)=>{
if (base.security==null) base.security=base.owner==='JP'&&['beiping','shanghai','nanjing','wuhan','guangzhou'].includes(base.id)?45:70;
if (base.occupationResistance==null) base.occupationResistance=base.owner==='JP'?35:0;
if (base.riverPort||base.canLand===false||(base.portLv||0)<=0) base.beachThroughput=0; else if (base.beachThroughput==null) base.beachThroughput=Math.round(650+(base.portLv||0)*260);
if (base.runwayLength==null) base.runwayLength=(base.airbaseLv||0)*450;
(base.groundUnits||[]).forEach((u)=>assignUnitTemplate(u,base));
});
pruneIneligibleAllyRequests(state); // 読込時に提示不可要請を除去し負担係数を再計算する
ensureHistCache.set(state,{h,turn:state.currentTurn||1,year,month,bases:(state.bases||[]).length});
return h;
}
function isEngineerUnit(u){return Boolean(u&&(u.category==='engineer'||u.category==='heavyMachinery'||global.SolomonGround?.getUnitBranchProfile?.(u)?.dominantBranch==='heavyMachinery'));}
function engineerManpower(base,owner){return (base?.groundUnits||[]).filter(u=>u.owner===owner&&!u.marching&&isEngineerUnit(u)).reduce((a,u)=>a+(Number.isFinite(u.manpower)?Math.max(0,u.manpower):0),0);}
function pair(state,a,b) {
const st=state||activeState;
// 旧形式ミラー（declaredWars/diplomacy）が残る状態は高速経路の前に正本へ取り込む
// （isWarPairと同条件。isAlliedPair/setPair/setRelationValue経由でも取込が走る）。
if (st && (st.declaredWars?.length || st.diplomacy)) ensureHistoricalSystems(st);
// 高速経路: 外交ペアが初期化済みなら全システム正規化（全拠点走査）を繰り返さない。
// 正規化自体は processHistoricalSystems 等が明示的に ensureHistoricalSystems を呼ぶ。
const existing=st?.historical?.diplomacyPairs?.[pairKey(a,b)];
if (existing) { activeState=st; return existing; }
if (!FACTIONS.includes(a)||!FACTIONS.includes(b)) return {alignment:'neutral',war:false,access:false,relation:0};
const h=ensureHistoricalSystems(st);
const pwKnown=st?.historical?Boolean(st.historical.flags?.pacificWar||st.historical.flags?.southernIndochina||st.historical.pacificWarTransitionDone):null;
return h?.diplomacyPairs?.[pairKey(a,b)] || {alignment:defaultAlignment(a,b,state?.eraYear||1935,state?.eraMonth||1,pwKnown),war:historicalWar(a,b,state?.eraYear||1935,state?.eraMonth||1,pwKnown),access:false,relation:0};
}
function getAllianceKey(side) {
const state=activeState;
// 固定陣営の早期returnでも旧形式ミラーの取込だけは先に走らせる
if (state && (state.declaredWars?.length || state.diplomacy)) ensureHistoricalSystems(state);
if (!state) return ['JP','MAN'].includes(side)?'AXIS':['US','UK','NL','AU','CN','CCP'].includes(side)?'ALLIES':'NEUTRAL';
// 固定陣営は外交状態に依存しないため全正規化を走らせない（TH/DE/ITのみ pair 参照）
if (!['TH','DE','IT'].includes(side)) return ['JP','MAN'].includes(side)?'AXIS':['US','UK','NL','AU','CN','CCP'].includes(side)?'ALLIES':'NEUTRAL';
if (['JP','MAN'].includes(side)) return 'AXIS';
if (['US','UK','NL','AU','CN','CCP'].includes(side)) return 'ALLIES';
if (side==='TH') return pair(state,'JP','TH').alignment==='ally'?'AXIS':'NEUTRAL';
if (['DE','IT'].includes(side)) return pair(state,'JP',side).alignment==='ally'?'AXIS':'NEUTRAL';
return 'NEUTRAL';
}
function isAlliedPair(a,b,state=activeState) {
if (!a||!b||a==='NEUTRAL'||b==='NEUTRAL') return false;
if (a===b) return true;
const p=(!(state?.declaredWars?.length||state?.diplomacy)&&state?.historical?.diplomacyPairs?.[pairKey(a,b)])||pair(state,a,b);
if (p.war) return false; // 交戦中は同盟扱いにしない（遷移で同盟+交戦が重なった場合の防御）
return p.alignment==='ally'||p.alignment==='co_belligerent'||p.alignment==='puppet'||p.alignment==='united_front';
}
function isWarPair(a,b,state=activeState) {
if (!a||!b||a===b||a==='NEUTRAL'||b==='NEUTRAL') return false;
// 旧形式（ミラーのみ）の状態が直接渡された場合は先に正本へ取り込む
if (state && (state.declaredWars?.length || state.diplomacy)) ensureHistoricalSystems(state);
const ex=state?.historical?.diplomacyPairs?.[pairKey(a,b)];return Boolean(ex?ex.war:pair(state,a,b).war);
}
// 外交モデル分離 第一段階: ペア状態を正本とし、関係区分をここへ集約する。
// AXIS/ALLIES 二分法は技術ツリー選択・魚雷プロファイル等の「陣営色」用途に限定し、
// 敵味方・交戦・使用権の判定は relationOf / isFriendlyPair / isHostilePair / isWarPair を使う。
function relationOf(a,b,state=activeState) {
if (!a||!b||a==='NEUTRAL'||b==='NEUTRAL') return 'neutral';
if (a===b) return 'friendly';
if (isWarPair(a,b,state)) return 'war';
const p=pair(state,a,b);
if (['ally','co_belligerent','puppet','united_front'].includes(p.alignment)) return 'friendly';
if (p.access||p.alignment==='vichy') return 'access';
if (p.alignment==='hostile') return 'hostile';
return 'neutral';
}
const isHostilePair=(a,b,state=activeState)=>['hostile','war'].includes(relationOf(a,b,state));
const visibleToPlayer=(state,owner)=>{const ps=state?.playerSide||'JP';return owner===ps||isAlliedPair(owner,ps,state);};
function setPair(state,a,b,patch) {
const p=pair(state,a,b);
// 交戦中のペアへ同盟系alignmentを上書きしない（海戦検出が消えるため）。停戦はwar:falseを明示すること
if (p.war && patch.alignment && ['ally','co_belligerent','puppet','united_front','vichy'].includes(patch.alignment) && patch.war!==false) {
const {alignment,...rest}=patch; Object.assign(p,rest); return;
}
Object.assign(p,patch);
if(patch.war===true&&state&&!p.warSince) p.warSince={year:state.eraYear||1935,month:state.eraMonth||1};
if(patch.war===false&&state){ delete p.warSince;
(state.tradeContracts||[]).forEach(c=>{if(((c.owner===a&&c.partner===b)||(c.owner===b&&c.partner===a))&&c.status==='suspended'&&c.amountPerTurn>0)c.status='active';});
}
}
// 外交モデル一本化・最終段階: diplomacyPairs が単一正本。
// 旧形式の state.diplomacy（プレイヤー視点関係値）/ declaredWars は、
// 読込・初期化時に一度だけ正本へ取り込んで削除する（以後は書込も読取もしない）。
// 両方ある旧セーブでは従来の実効値どおり、交戦は OR、関係値は diplomacy 側が勝つ。
function importLegacyDiplomacyMirrors(state,h=state?.historical) {
if (!state||!h?.diplomacyPairs) return;
if (!state.declaredWars && !state.diplomacy) return;
(Array.isArray(state.declaredWars)?state.declaredWars:[]).forEach(w=>{
if (!w||!FACTIONS.includes(w.a)||!FACTIONS.includes(w.b)||w.a===w.b) return;
const p=h.diplomacyPairs[pairKey(w.a,w.b)];
if(p&&!p.war){p.war=true; p.warSince=p.warSince||{year:w.year||state.eraYear||1935,month:w.month||state.eraMonth||1};}
});
const player=state.playerSide||'JP';
if (state.diplomacy&&typeof state.diplomacy==='object') {
FACTIONS.forEach((partner)=>{ if(partner===player) return;
const p=h.diplomacyPairs[pairKey(player,partner)]; if(!p) return;
const mirror=state.diplomacy[partner]?.relation;
if (Number.isFinite(mirror)) p.relation=clamp(mirror,-100,100);
});
}
delete state.declaredWars;
delete state.diplomacy;
}
function relationValue(state,partner) {
if (!state||!partner) return 0;
const player=state.playerSide||'JP';
if (partner===player) return 0;
if (state.declaredWars?.length || state.diplomacy) ensureHistoricalSystems(state);
const p=pair(state,player,partner);
return Number.isFinite(p?.relation)?p.relation:0;
}
function setRelationValue(state,partner,value) {
const player=state?.playerSide||'JP', v=clamp(Number(value)||0,-100,100);
const p=pair(state,player,partner); p.relation=v;
return v;
}
function changeRelation(state,partner,delta) {
return setRelationValue(state,partner,relationValue(state,partner)+delta);
}
// === 同盟国への要請 第1〜第3段階（2026-12-19、docs/ally-requests-design-2026-12-19.md） ===
// 要請は命令ではなく、同盟国AIの優先順位と資源配分への働きかけ。状態は外交ペア
// （diplomacyPairs）配下の allyRequest に置き、セーブ形式v3のまま旧セーブでは
// 「要請なし・供与上限は控えめな既定値」で補完する。
// 2026-12-19監査修正: 資格の再検証、負担係数の再導出、実供与による見返り判定、
// 仏印の使用権範囲限定、改竄クランプ強化など（記録文書の監査節参照）。
const ALLY_REQUEST_PARTNERS=['MAN','TH','FR','DE','IT'];
const ALLY_REQUEST_CATEGORIES={
resource:{label:'資源の供出を増やす',burdenWeight:1.15,scorePenalty:0},
construction:{label:'建設の優先順位を傾ける',burdenWeight:0.8,scorePenalty:1},
labor:{label:'労働力の協力を求める',burdenWeight:1.35,scorePenalty:3},
// 第2段階: 軍事行動の方向性・船舶護衛・基地協力。仏印へ軍事・船舶は提示しない。
military:{label:'軍事行動の方向性を求める',burdenWeight:1.5,scorePenalty:6},
shipping:{label:'船舶・護衛の協力を求める',burdenWeight:1.2,scorePenalty:4},
base:{label:'基地・通行の協力を求める',burdenWeight:1.0,scorePenalty:2},
// 第3段階: 遠方の同盟（独伊）向け。軍事・資源供出は提示しない。
technology:{label:'技術協力・技術交流を求める',burdenWeight:0.7,scorePenalty:4},
trade:{label:'貿易拡大を求める',burdenWeight:0.9,scorePenalty:2},
intelligence:{label:'情報・索敵の協力を求める',burdenWeight:0.6,scorePenalty:3}};
// 国ごとに提示できる分類。独伊は技術・貿易・情報のみ、仏印は軍事・船舶なし。
const ALLY_REQUEST_PARTNER_CATEGORIES={
MAN:['resource','construction','labor','military','shipping','base'],
TH:['resource','construction','labor','military','shipping','base'],
FR:['resource','construction','labor','base'],
DE:['technology','trade','intelligence'],
IT:['technology','trade','intelligence']};
// 分類ごとの内容（方面・方向）。拠点単位の指定は直接操作に近づくため方面まで。
const ALLY_REQUEST_OPTIONS={
MAN:{
military:[
{key:'soviet_defense',label:'防衛：対ソ国境方面を固める',detail:'国境方面の部隊の 組織率回復を優先し、無理な進出は控えます。対ソ防衛の主力は関東軍であり、満州国軍はその補助です。'},
{key:'security',label:'防衛：治安維持を優先する',detail:'満州国軍の警備を優先し、治安の回復に力を入れます。'},
{key:'soviet_pressure',label:'攻勢：対ソ国境方面で圧力をかける',detail:'ソ連と交戦している場合に、国境方面への進出を優先します。戦力と補給が足りない進撃はしません。'}],
shipping:[
{key:'transport',label:'輸送船の融通',detail:'商船を日本への輸送へ回し、対日輸送の船腹を厚くします。相手の船腹はその分細ります。'},
{key:'escort',label:'沿岸護衛への協力',detail:'哨戒艇など小艦艇を沿岸哨戒と船団護衛へ優先して回します。'}],
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'飛行場の拡張を優先し、共同使用に備えます。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'港湾の拡張を優先し、共同使用に備えます。'}]},
TH:{
military:[
{key:'burma_offensive',label:'攻勢：シャン州方面へ進出する',detail:'日泰とも英国と交戦している場合に、ビルマ北東部のシャン州方面（ラシオ方面）への進出を優先します。ラングーンなどビルマ中南部は対象にしません。戦力と補給が足りない進撃はしません。'},
{key:'homeland_defense',label:'防衛：本土防衛を固める',detail:'本土の守りを優先し、無理な進出は控えます。'},
{key:'preserve',label:'戦力温存：無理な進出を控える',detail:'艦隊と部隊の温存を優先し、新しい進出作戦は控えます。'}],
shipping:[
{key:'transport',label:'輸送船の融通',detail:'商船を日本への輸送へ回し、対日輸送の船腹を厚くします。相手の船腹はその分細ります。'},
{key:'escort',label:'海上護衛への協力',detail:'艦艇を船団の護衛と哨戒へ優先して回します。'}],
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'飛行場の拡張を優先し、共同使用に備えます。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'港湾の拡張を優先し、共同使用に備えます。'}]},
FR:{
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'使用権のある拠点で飛行場の拡張を優先します。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'使用権のある拠点で港湾の拡張を優先します。'}]}};
const allyRequestOptions=(partner,category)=>ALLY_REQUEST_OPTIONS[partner]?.[category]||[];
const allyOptionDef=(partner,category,option)=>allyRequestOptions(partner,category).find(o=>o.key===option)||null;
const ALLY_REQUEST_STRENGTHS={
light:{label:'軽い',magnitude:0.6,days:90,fatigue:6,scorePenalty:0},
normal:{label:'通常',magnitude:1,days:90,fatigue:12,scorePenalty:12},
strong:{label:'強い',magnitude:1.6,days:60,fatigue:22,scorePenalty:26}};
const ALLY_AID_CAP_DEFAULT=60; // 工作機械/月。1回の輸入補充供与30の2回分（控えめな既定値）
const ALLY_AID_CAP_MAX=300;
const ALLY_AID_BONUS_THRESHOLD=60; // 見返りとみなす直近（当月または前月）の実供与量
const ALLY_RESOURCE_ITEMS={MAN:['ironOre','coal','food'],TH:['food'],FR:['ironOre','food'],DE:['iron','machineTools'],IT:['iron','machineTools']};
const ALLY_FR_INDOCHINA_BASES=['hanoi','haiphong','da_nang','qui_nhon','vientiane','luang_prabang','phnom_penh','saigon','cam_ranh','lang_son','savannakhet'];
const allyPartnerLabel=(partner)=>({MAN:'満州国',TH:'タイ',FR:'仏印',DE:'ドイツ',IT:'イタリア'}[partner]||global.SolomonLogistics?.ownerLabel?.(partner)||partner);
const allyCategoryLabel=(partner,category)=>category==='labor'&&partner==='TH'
?'労働力と警備の協力を求める':(ALLY_REQUEST_CATEGORIES[category]?.label||category);
const allyCategoryDetail=(partner,category)=>{
if(category==='resource')return partner==='MAN'?'鉄鉱石・石炭・糧食の出荷を優先してもらいます。貿易契約で輸入しているこれらの品目に効きます。'
:partner==='TH'?'米（糧食）の出荷を優先してもらいます。貿易契約で輸入している糧食に効きます。'
:'鉄鉱石・米（糧食）の出荷を優先してもらいます。貿易契約で輸入しているこれらの品目に効きます。';
if(category==='construction')return partner==='MAN'?'製鉄・炭鉱など重工業の建設を優先してもらいます。'
:partner==='TH'?'工場など産業施設の建設を優先してもらいます。'
:'使用権のある拠点で産業施設の整備を優先してもらいます。';
if(category==='military')return partner==='MAN'?'満州国軍の守りと進出の方向を傾けます。部隊を直接動かすことはできません。'
:'タイ軍の進出と守りの方向を傾けます。部隊を直接動かすことはできません。';
if(category==='shipping')return partner==='MAN'?'商船の対日輸送と沿岸哨戒の優先順位を傾けます。相手の船腹はその分細ります。':'商船の対日輸送と船団護衛の優先順位を傾けます。相手の船腹はその分細ります。';
if(category==='technology')return partner==='DE'?'潜水艦・航空などの技術交流を深め、こちらの研究を少し速くしてもらいます。遠距離のため効果には上限があります。'
:'航空・艦艇などの技術交流を深め、こちらの研究を少し速くしてもらいます。遠距離のため効果には上限があります。';
if(category==='trade')return '鉄鋼・工作機械の輸出枠を広げてもらいます。貿易契約で輸入している品目に効きます。経路が遮断されると届きません。';
if(category==='intelligence')return '欧州方面の情報と索敵の知見を共有してもらい、こちらの発見率を少し上げます。遠距離のため効果には上限があります。';
if(category==='base')return partner==='FR'?'使用権のある拠点で、飛行場・港湾の整備と共同使用を優先してもらいます。'
:'飛行場・港湾の整備を優先し、共同使用に備えてもらいます。';
return partner==='TH'?'工事への労務提供と警備の肩代わりを求めます。工事は速くなりますが、徴発が過ぎると反発を招きます。'
:'工事への労務提供を求めます。工事は速くなりますが、徴発が過ぎると反発を招きます。';};
const allyNormalizedRecords=new WeakSet();
function normalizeAllyRequestRecord(rec,partner=null){
const out=(rec&&typeof rec==='object'&&!Array.isArray(rec))?rec:{};
out.fatigue=clamp(Number.isFinite(out.fatigue)?out.fatigue:0,0,100);
out.burden=clamp(Number.isFinite(out.burden)?out.burden:0,0,100);
out.aidCapMonthly=clamp(Number.isFinite(out.aidCapMonthly)?Math.round(out.aidCapMonthly/30)*30:ALLY_AID_CAP_DEFAULT,0,ALLY_AID_CAP_MAX);
out.aidUsed=clamp(Number.isFinite(out.aidUsed)?Math.round(out.aidUsed):0,0,ALLY_AID_CAP_MAX);
out.aidUsedPrevMonth=clamp(Number.isFinite(out.aidUsedPrevMonth)?Math.round(out.aidUsedPrevMonth):0,0,ALLY_AID_CAP_MAX);
out.aidMonthKey=Number.isFinite(out.aidMonthKey)?clamp(Math.round(out.aidMonthKey),0,100000):0;
out.aidCapNotifiedMonth=Number.isFinite(out.aidCapNotifiedMonth)?clamp(Math.round(out.aidCapNotifiedMonth),0,100000):0;
out.everAllied=Boolean(out.everAllied);
// 仏印の摩擦蓄積（第3段階）。段階イベントは一度だけ発火し、摩擦自体は緩やかに回復する。
out.friction=partner==='FR'?clamp(Number.isFinite(out.friction)?out.friction:0,0,100):0;
out.frictionStage=partner==='FR'?clamp(Number.isFinite(out.frictionStage)?Math.round(out.frictionStage):0,0,4):0;
out.strongFrictionTurn=Number.isFinite(out.strongFrictionTurn)?clamp(Math.round(out.strongFrictionTurn),0,100000):0;
// 分類ごとの重複は「有効な方」（残り期間×効果量が大きい方）を残す。自前プロパティ
// のみ許可し、constructor 等の prototype 由来キーは通さない。
const byCategory=new Map();
(Array.isArray(out.active)?out.active:[]).forEach(r=>{
if(!r||typeof r!=='object'||Array.isArray(r))return;
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,r.category)||!Object.hasOwn(ALLY_REQUEST_STRENGTHS,r.strength))return;
const maxDays=ALLY_REQUEST_STRENGTHS[r.strength].days;
r.totalDays=clamp(Number.isFinite(r.totalDays)?Math.round(r.totalDays):maxDays,1,maxDays);
r.remainingDays=clamp(Number.isFinite(r.remainingDays)?Math.round(r.remainingDays):r.totalDays,0,r.totalDays);
if(r.remainingDays<=0)return;
// 内容（方面・方向）はその国・分類の許可一覧にあるものだけ残す（改竄対策）。
// 内容が必須の分類（軍事・船舶・基地）で内容が不正・欠落した要請は要請ごと除去する。
const optDefs=partner?allyRequestOptions(partner,r.category)
:Object.values(ALLY_REQUEST_OPTIONS).flatMap(byCat=>byCat[r.category]||[]);
if(optDefs.length&&!optDefs.some(o=>o.key===r.option))return;
if(!optDefs.length&&r.option!==undefined)delete r.option;
if(r.acceptedLevel!==0.5&&r.acceptedLevel!==1)return; // 改竄・欠落した受諾水準の要請は除去
r.startedTurn=Number.isFinite(r.startedTurn)?clamp(Math.round(r.startedTurn),1,100000):1;
if(!['ally','puppet','access','neutral'].includes(r.issuedForm))delete r.issuedForm;
const prev=byCategory.get(r.category);
const weight=(x)=>x.remainingDays*ALLY_REQUEST_STRENGTHS[x.strength].magnitude*x.acceptedLevel;
if(!prev||weight(r)>weight(prev))byCategory.set(r.category,r);});
out.active=[...byCategory.values()];
if(!out.cooldownUntilTurn||typeof out.cooldownUntilTurn!=='object'||Array.isArray(out.cooldownUntilTurn))out.cooldownUntilTurn={};
Object.keys(out.cooldownUntilTurn).forEach(k=>{
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,k)||!Number.isFinite(out.cooldownUntilTurn[k]))delete out.cooldownUntilTurn[k];
else out.cooldownUntilTurn[k]=clamp(Math.round(out.cooldownUntilTurn[k]),0,100000);});
allyNormalizedRecords.add(out);
return out;}
function ensureAllyRequest(state,partner){
if(!state||!ALLY_REQUEST_PARTNERS.includes(partner))return null;
const player=state.playerSide||'JP';
const p=pair(state,player,partner);
if(!p||typeof p!=='object')return null;
if(!allyNormalizedRecords.has(p.allyRequest))p.allyRequest=normalizeAllyRequestRecord(p.allyRequest,partner);
if(p.alignment==='ally')p.allyRequest.everAllied=true;
const monthKey=(state.eraYear||1935)*12+(state.eraMonth||1);
if(p.allyRequest.aidMonthKey!==monthKey){
p.allyRequest.aidUsedPrevMonth=(monthKey-p.allyRequest.aidMonthKey===1)?p.allyRequest.aidUsed
:p.allyRequest.aidMonthKey===0?p.allyRequest.aidUsedPrevMonth:0;
if(p.allyRequest.aidMonthKey===0){p.allyRequest.aidMonthKey=monthKey;return p.allyRequest;}
p.allyRequest.aidMonthKey=monthKey;p.allyRequest.aidUsed=0;}
return p.allyRequest;}
// 提示・継続の資格。仏印はヴィシー単独では不可で使用権が必須。タイは同盟前は
// 資源交渉のみだが、同盟成立後に解消した場合は進行中要請も失効させる。
function allyRequestQualified(state,partner,category,active=null){
if(!state||!ALLY_REQUEST_PARTNERS.includes(partner))return false;
if(category&&!Object.hasOwn(ALLY_REQUEST_CATEGORIES,category))return false;
const p=pair(state,state.playerSide||'JP',partner);
if(!p||p.war)return false;
if(category&&!ALLY_REQUEST_PARTNER_CATEGORIES[partner]?.includes(category))return false;
if(partner==='DE'||partner==='IT'){
// 三国同盟（1940年9月判断）成立後のみ。伊は1943年9月の休戦、独は1945年5月の降伏で失効。
if(p.alignment!=='ally')return false;
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
return ym>=1940*12+9&&(partner==='IT'?ym<1943*12+9:ym<1945*12+5);}
if(partner==='MAN')return p.alignment==='puppet';
if(partner==='FR'){
const rec=p.allyRequest;
// 武装解除後（段階4）と摩擦85以上では協力は停止し、進行中要請も失効する。
// 使用権拠点が残っていなければ資源要請・摩擦イベントも成立しない。
if(!p.access||category==='military'||category==='shipping')return false;
if((rec?.frictionStage||0)>=4||(rec?.friction||0)>=85)return false;
return (state.bases||[]).some(b=>allyBaseInScope(state,'FR',b));}
if(active&&allyRequestOptions(partner,category).length
&&!allyOptionDef(partner,category,active.option))return false;
if(active?.option==='burma_offensive'
&&!(isWarPair('TH','UK',state)&&isWarPair(state.playerSide||'JP','UK',state)))return false;
if(active?.option==='soviet_pressure'&&!isWarPair('MAN','SU',state))return false;
if(partner==='TH'){
if(p.alignment==='ally')return true;
if(active?.issuedForm==='ally')return false;
const rec=p.allyRequest;
if(rec?.everAllied&&category&&category!=='resource')return false;
if(rec?.everAllied&&active)return false;
return !category||category==='resource';}
return false;}
// 負担の反発（産出・治安・関係冷却）が続いてよい相手か。交戦・同盟解消・
// 使用権喪失後は反発も止め、負担は回復だけが進む。
function allyBurdenApplies(state,partner){
if(!allyRequestQualified(state,partner))return false;
if(partner==='TH'){
const p=pair(state,state.playerSide||'JP',partner);
if(p.alignment!=='ally'&&p.allyRequest?.everAllied)return false;}
return true;}
function allyBaseInScope(state,partner,base){
if(!base||base.owner!==partner)return false;
if(partner!=='FR')return true;
// 仏印は使用権のある拠点だけが対象（北部進駐ではハノイ・ハイフォン、
// 南部進駐後は使用権を得た南部拠点も加わる。ラオスなど使用権のない拠点は除く）
return ALLY_FR_INDOCHINA_BASES.includes(base.id)&&base.accessOwner===(state?.playerSide||'JP');}
function allyBurdenFactorFor(state,partner){
if(!ALLY_REQUEST_PARTNERS.includes(partner)||!allyBurdenApplies(state,partner))return 1;
const rec=ensureAllyRequest(state,partner);if(!rec)return 1;
const raw=partner==='MAN'?1-Math.min(0.18,rec.burden*0.0018):1-Math.min(0.10,rec.burden*0.001);
return Number(clamp(raw,0.82,1).toFixed(3));}
// 全拠点を対象に所有者と負担から再導出する（所有者変更・改竄係数の残留防止）
function refreshAllyBurdenFactors(state){
const factors={};
ALLY_REQUEST_PARTNERS.forEach(partner=>{factors[partner]=allyBurdenFactorFor(state,partner);});
(state?.bases||[]).forEach(b=>{
b.allyBurdenFactor=ALLY_REQUEST_PARTNERS.includes(b.owner)&&allyBaseInScope(state,b.owner,b)
?factors[b.owner]:1;});}
function pruneIneligibleAllyRequests(state,logs=null){
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const rec=ensureAllyRequest(state,partner);if(!rec)return;
rec.active=rec.active.filter(r=>{
if(allyRequestQualified(state,partner,r.category,r))return true;
if(logs)logs.push(`${allyPartnerLabel(partner)}との関係が変わったため、「${allyCategoryLabel(partner,r.category)}」は失効しました。`);
return false;});});
refreshAllyBurdenFactors(state);}
function allyRequestEligibility(state,partner,category,option=null){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return{ok:false,reason:'この国への要請はまだ用意されていません。'};
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,category))return{ok:false,reason:'要請の内容を選んでください。'};
const p=pair(state,state.playerSide||'JP',partner),rec=ensureAllyRequest(state,partner);
if(p.war)return{ok:false,reason:'交戦中の相手には要請を出せません。'};
if(partner==='MAN'&&p.alignment!=='puppet')return{ok:false,reason:'満州国との関係が変わっているため、要請を出せません。'};
if(partner==='TH'&&p.alignment!=='ally'&&rec.everAllied)
return{ok:false,reason:'同盟が解消されているため、要請を出せません。'};
if(partner==='TH'&&p.alignment!=='ally'&&category!=='resource')
return{ok:false,reason:'同盟が成立していないため、この要請は出せません。同盟前は資源の交渉のみです。'};
// 独伊は地図の外の相手なので、地図内拠点の有無では判定しない
if(partner!=='DE'&&partner!=='IT'&&!(state.bases||[]).some(b=>b.owner===partner))
return{ok:false,reason:'相手の拠点が残っていないため、要請を出せません。'};
if(partner==='FR'&&!p.access)
return{ok:false,reason:'仏印へ進駐して使用権を得ていないため、要請を出せません。'};
if(partner==='FR'&&(rec.frictionStage||0)>=4)
return{ok:false,reason:'仏印軍の武装解除後は、仏印当局との協力は停止しています。'};
if(partner==='FR'&&(rec.friction||0)>=85)
return{ok:false,reason:'仏印当局との関係が険悪化し、協力はほぼ止まっています。摩擦が和らぐまで要請は出せません。'};
if(partner==='FR'&&!(state.bases||[]).some(b=>allyBaseInScope(state,'FR',b)))
return{ok:false,reason:'使用権のある仏印拠点が残っていないため、要請を出せません。'};
if(partner==='FR'&&(category==='military'||category==='shipping'))
return{ok:false,reason:'仏印は共同で戦う相手ではないため、軍事・船舶の要請は出せません。資源・建設・労働力・基地の協力に限られます。'};
if(!ALLY_REQUEST_PARTNER_CATEGORIES[partner]?.includes(category))
return{ok:false,reason:(partner==='DE'||partner==='IT')
?'遠方の同盟相手には、技術・貿易・情報の協力だけを求められます。軍事行動や資源供出は求められません。'
:'この国にはその内容の要請を出せません。'};
if(partner==='DE'||partner==='IT'){
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
if(partner==='IT'&&ym>=1943*12+9)
return{ok:false,reason:'イタリア王国政府は休戦したため、要請を出せません。'};
if(partner==='DE'&&ym>=1945*12+5)
return{ok:false,reason:'ドイツは降伏したため、要請を出せません。'};
if(p.alignment!=='ally'||ym<1940*12+9)
return{ok:false,reason:'三国同盟が成立していないため、要請を出せません。'};}
// 内容（方面・方向）の指定と年代・交戦条件
const optDefs=allyRequestOptions(partner,category);
if(optDefs.length&&!allyOptionDef(partner,category,option))
return{ok:false,reason:'要請の内容（方面・方向）を選んでください。'};
if(!optDefs.length&&option)
return{ok:false,reason:'この要請には内容（方面・方向）の指定はありません。'};
if(option==='burma_offensive'&&!(isWarPair(partner,'UK',state)&&isWarPair(state.playerSide||'JP','UK',state)))
return{ok:false,reason:'日泰とも英国と交戦していないため、シャン州方面への進出は求められません。'};
if(option==='soviet_pressure'&&!isWarPair(partner,'SU',state))
return{ok:false,reason:'満州国がソ連と交戦していないため、国境方面への圧力は求められません。'};
if(rec.active.some(r=>r.category===category))
return{ok:false,reason:'同じ内容の要請がすでに進行中です。終わるか取り下げるまで待ってください。'};
const cooldown=rec.cooldownUntilTurn[category]||0,turn=state.currentTurn||1;
if(cooldown>turn)return{ok:false,reason:`前回の要請から間隔を空けています。あと約${(cooldown-turn)*3}日お待ちください。`};
return{ok:true,reason:'',pair:p,rec};}
function allyActualAid(rec){return Math.max(rec?.aidUsed||0,rec?.aidUsedPrevMonth||0);}
function allyRequestScore(state,partner,category,strength,option=null){
const player=state?.playerSide||'JP',p=pair(state,player,partner),rec=ensureAllyRequest(state,partner);
const st=Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength)?ALLY_REQUEST_STRENGTHS[strength]:ALLY_REQUEST_STRENGTHS.normal;
const form=p.alignment==='puppet'?{base:78,sensitivity:0.5}
:p.alignment==='ally'?{base:66,sensitivity:1}
:(partner==='FR'&&p.access)?{base:58,sensitivity:1.3}
:{base:38,sensitivity:1.2};
let score=form.base+(Number.isFinite(p.relation)?p.relation:0)*0.25;
const reasons=[]; // {text,positive} 拒否時は負の理由だけを選ぶ
const commonEnemy=FACTIONS.some(o=>o!==player&&o!==partner&&isWarPair(player,o,state)&&isWarPair(partner,o,state));
if(commonEnemy){score+=8;reasons.push({text:'共通の敵と戦っているため、協力の理由があります',positive:true});}
score-=st.scorePenalty*form.sensitivity;
score-=(ALLY_REQUEST_CATEGORIES[category]?.scorePenalty||0);
if(category==='labor')reasons.push({text:'労働力の提供は相手の負担が重い内容です',positive:false});
if(category==='military')reasons.push({text:'軍事行動の方向を変える要請は、相手にとって重い判断です',positive:false});
if(option==='preserve'){score+=4;reasons.push({text:'戦力温存は相手の負担が軽い内容です',positive:true});}
if(option==='burma_offensive'){score-=3;reasons.push({text:'シャン州方面への進出は、補給と損耗の負担が大きい内容です',positive:false});}
// 対ソ緊張期（1938年7月〜1939年9月の国境紛争期、1941年6〜12月の関特演期、
// 1945年以降）は国境防衛の要請が通りやすい。中立条約下の1942〜44年には付けない。
const ymNow=(state.eraYear||1935)*12+(state.eraMonth||1);
if(option==='soviet_defense'&&((ymNow>=1938*12+7&&ymNow<=1939*12+9)
||(ymNow>=1941*12+6&&ymNow<=1941*12+12)||ymNow>=1945*12+1)){
score+=4;reasons.push({text:'ソ連との緊張が高まっており、国境防衛の必要性が共有されています',positive:true});}
if(strength==='strong'){
reasons.push({text:'強い要請は相手の負担が大きくなります',positive:false});
// 傀儡以外への強い要請は、タイ・仏印とも原則拒否される釣り合いにする
if(p.alignment!=='puppet')score-=6;}
score-=rec.fatigue*0.7;
if(rec.fatigue>=25)reasons.push({text:'要請が続いており、相手に疲れが見えます',positive:false});
score-=rec.burden*0.18;
if(rec.burden>=40)reasons.push({text:'これまでの負担が積み重なっています',positive:false});
// タイの冷却は1944年7月のピブン失脚以降（関係値-20と二重にならない弱さ）
const year=state.eraYear||1935,month=state.eraMonth||1;
const phibunFallen=Boolean(state.historical?.flags?.phibunFall)||year>1944||(year===1944&&month>=7);
if(partner==='TH'&&p.alignment==='ally'&&phibunFallen){
score-=year>=1945?20:12;
reasons.push({text:'国内情勢の変化で、日本への協力に慎重になっています',positive:false});}
// 見返りは上限設定ではなく直近の実供与で判定する（同盟前は効かせない）
if(partner==='TH'&&p.alignment==='ally'&&allyActualAid(rec)>=ALLY_AID_BONUS_THRESHOLD){
score+=6;reasons.push({text:'こちらからの支援が実際に届いているため、前向きです',positive:true});}
// 仏印は1944年後半（ヴィシー崩壊）以降、緊張が高まり通りにくくなる
if(partner==='FR'&&p.access&&(year>1944||(year===1944&&month>=8))){
score-=year>=1945?14:8;
reasons.push({text:'仏印側の情勢が不安定で、日本への協力に慎重になっています',positive:false});}
if(partner==='FR'&&strength==='strong'){score-=10;reasons.push({text:'使用権の範囲を超える強い要請は、仏印側の反発を招きます',positive:false});}
// 仏印の摩擦が積もるほど通りが悪くなる（段階イベントと連動）
if(partner==='FR'&&rec.friction>=30){
score-=Math.min(12,rec.friction*0.12);
reasons.push({text:'仏印当局との摩擦が積み重なっており、協力に慎重になっています',positive:false});}
// 独伊は遠距離で、欧州情勢で余力が大きく変わる（効果にも上限を付ける）
if(partner==='DE'||partner==='IT'){
score-=4;reasons.push({text:'遠距離のため、協力できる範囲には限りがあります',positive:false});
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
let europe=0;
if(partner==='DE')europe=ym<=1941*12+12?6:ym<=1942*12+12?2:ym<=1943*12+12?-8:ym<=1944*12+12?-18:-30;
else europe=ym<=1941*12+12?4:ym<=1942*12+12?-2:ym<1943*12+7?-12:-24;
// 独は1945年に入ると貿易・技術に回す余力がほぼない
if(partner==='DE'&&ym>=1945*12+1)europe-=category==='trade'?18:10;
score+=europe;
if(europe>0)reasons.push({text:'欧州情勢に余力があり、協力に応じやすい時期です',positive:true});
else if(europe<0)reasons.push({text:'欧州情勢が厳しく、協力に回す余力が乏しい時期です',positive:false});}
return{score:Math.round(clamp(score,0,100)),reasons,rec,pair:p};}
function allyRequestOutlook(state,partner,category,strength,option=null){
if(!Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength))return{ok:false,reason:'要請の強さを選んでください。',outlook:'出せません'};
const elig=allyRequestEligibility(state,partner,category,option);
if(!elig.ok)return{ok:false,reason:elig.reason,outlook:'出せません'};
const{score,reasons}=allyRequestScore(state,partner,category,strength,option);
// 結果区分（55/38）に寄せた見込み表示
return{ok:true,score,outlook:score>=55?'通りやすい':score>=38?'条件付きになりやすい':'断られやすい',reasons};}
function issueAllyRequest(state,partner,category,strength='normal',logs=[],optionArg=null){
const option=typeof optionArg==='string'?optionArg:(optionArg?.option||null);
const elig=allyRequestEligibility(state,partner,category,option);
if(!elig.ok)return{ok:false,reason:elig.reason};
if(!Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength))return{ok:false,reason:'要請の強さを選んでください。'};
const st=ALLY_REQUEST_STRENGTHS[strength];
const{score,reasons,rec,pair:p}=allyRequestScore(state,partner,category,strength,option);
const optDef=allyOptionDef(partner,category,option);
const label=allyPartnerLabel(partner),catLabel=allyCategoryLabel(partner,category)
+(optDef?`（${optDef.label}）`:'');
rec.fatigue=clamp(rec.fatigue+st.fatigue*(score>=55?1:score>=38?0.7:0.4),0,100);
// 仏印へ使用権の範囲を超える強い要請を出すこと自体が摩擦を積む（断られても同じ）
if(partner==='FR'&&strength==='strong'){
// 同じターンに分類を替えて連打しても摩擦が一気に跳ねないよう逓減させる
const sameTurn=rec.strongFrictionTurn===(state.currentTurn||1);
rec.friction=clamp(rec.friction+(sameTurn?3:10),0,100);
rec.strongFrictionTurn=state.currentTurn||1;}
if(score<38){
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+10;
if(partner!=='MAN')changeRelation(state,partner,strength==='strong'?-5:-3);
const negative=reasons.filter(r=>!r.positive);
const reason=negative[negative.length-1]?.text||'国内事情により、今は応じられないとの回答です';
logs.push(`${label}へ「${catLabel}」（${st.label}）を求めましたが、断られました。${reason}。`);
return{ok:true,result:'rejected',score,reason};}
const acceptedLevel=score>=55?1:0.5;
const issuedForm=p.alignment==='puppet'?'puppet':p.alignment==='ally'?'ally':p.access?'access':'neutral';
rec.active.push({category,strength,acceptedLevel,remainingDays:st.days,totalDays:st.days,startedTurn:state.currentTurn||1,issuedForm,...(optDef?{option:optDef.key}:{})});
// 着工・進撃・航路作成などの「着火」だけ借りて即取り下げる踏み倒しを防ぐため、
// 受諾時に約12日分の負担を先に積む（継続中の負担加算は従来どおり）。
rec.burden=clamp(rec.burden+ALLY_REQUEST_CATEGORIES[category].burdenWeight*st.magnitude*acceptedLevel*4,0,100);
const positive=reasons.filter(r=>r.positive);
const reason=positive[positive.length-1]?.text||'相手の事情の範囲内で応じられるとの回答です';
if(acceptedLevel<1){
logs.push(`${label}へ「${catLabel}」（${st.label}）を求め、弱い形なら可能との条件付きで受け入れられました。効果と負担は半分です。不要なら外交画面から取り下げられます。`);
return{ok:true,result:'conditional',score,acceptedLevel,days:st.days,reason};}
logs.push(`${label}へ「${catLabel}」（${st.label}）を求め、受け入れられました。約${st.days}日間、相手の優先順位が傾きます。`);
return{ok:true,result:'accepted',score,acceptedLevel,days:st.days,reason};}
function withdrawAllyRequest(state,partner,category,logs=[]){
const rec=ensureAllyRequest(state,partner);
if(!rec)return{ok:false,reason:'要請の相手国を選んでください。'};
const idx=rec.active.findIndex(r=>r.category===category);
if(idx<0)return{ok:false,reason:'進行中の要請がありません。'};
const[removed]=rec.active.splice(idx,1);
const ageDays=removed.totalDays-removed.remainingDays;
if(removed.acceptedLevel>=1){
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+10;
if(ageDays<15&&partner!=='MAN')changeRelation(state,partner,-2);
}else if(ageDays>=3){
// 条件付き受諾の無料取り下げは発行直後（効果が動き出す前）だけに限る。
// 数日経ってから取り下げる場合は短い間隔を空ける（関係悪化はない）。
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+5;}
logs.push(`${allyPartnerLabel(partner)}への「${allyCategoryLabel(partner,category)}」を取り下げました。`);
return{ok:true};}
function setAllyAidCap(state,partner,capMonthly){
const rec=ensureAllyRequest(state,partner);
if(!rec||!Number.isFinite(capMonthly))return{ok:false,reason:'支援の上限を入力してください。'};
const prev=rec.aidCapMonthly;
rec.aidCapMonthly=clamp(Math.round(capMonthly/30)*30,0,ALLY_AID_CAP_MAX);
if(rec.aidCapMonthly>prev)rec.aidCapNotifiedMonth=0; // 上限到達通知を再び出せるように
return{ok:true,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,aidRemaining:Math.max(0,rec.aidCapMonthly-rec.aidUsed)};}
function allyAidRemaining(state,partner){
const rec=ensureAllyRequest(state,partner);
return rec?Math.max(0,rec.aidCapMonthly-rec.aidUsed):0;}
// プレイヤーの工作機械が消費されるのは供与上限の範囲内だけ。消費できたら記録する。
function consumeAllyAid(state,partner,amount){
const rec=ensureAllyRequest(state,partner);
if(!rec||!(amount>0))return{ok:false,reason:'供与の相手国を選んでください。'};
if(rec.aidUsed+amount>rec.aidCapMonthly)return{ok:false,reason:'支援の上限に達しています。',aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed};
rec.aidUsed+=amount;
return{ok:true,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,aidRemaining:rec.aidCapMonthly-rec.aidUsed};}
function allyRequestEffect(state,partner,category,base=null){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return 0;
const rec=ensureAllyRequest(state,partner);
const active=rec?.active.find(r=>r.category===category);
if(!active||!allyRequestQualified(state,partner,category,active))return 0;
if(base&&!allyBaseInScope(state,partner,base))return 0;
return (ALLY_REQUEST_STRENGTHS[active.strength]?.magnitude||1)*active.acceptedLevel;}
// 進行中要請の内容（方面・方向）。効果量と合わせてAIの優先順位付けに使う。
function allyRequestOption(state,partner,category){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return null;
const rec=ensureAllyRequest(state,partner);
const active=rec?.active.find(r=>r.category===category);
if(!active||!allyRequestQualified(state,partner,category,active))return null;
return allyOptionDef(partner,category,active.option)?.key||null;}
// 工事ジョブへの労働力効果。泰緬鉄道のように所有者が日本でも、端点がタイなら
// タイの労働力協力が効く。仏印は使用権範囲内の拠点の工事だけに効く。
function allyLaborEffectForJob(state,job){
if(!job)return 0;
const bases=state?.bases||[];
const base=bases.find(b=>b.id===job.baseId)||null;
const owners=new Set();
if(job.owner)owners.add(job.owner);
if(base)owners.add(base.owner);
if(job.railwayId)String(job.railwayId).split('|').forEach(id=>{
const end=bases.find(b=>b.id===id);if(end)owners.add(end.owner);});
let best=0;
owners.forEach(owner=>{
if(!ALLY_REQUEST_PARTNERS.includes(owner))return;
const scopedBase=base&&base.owner===owner?base:null;
best=Math.max(best,allyRequestEffect(state,owner,'labor',scopedBase));});
return best;}
function allyRequestSummary(state,partner){
const rec=ensureAllyRequest(state,partner);
if(!rec)return null;
const burdenLabel=rec.burden>=55?'重い':rec.burden>25?'中くらい':'軽い'; // 摩擦・関係悪化の開始（負担25超）と境界を合わせる
return{active:rec.active.filter(r=>allyRequestQualified(state,partner,r.category,r)).map(r=>({category:r.category,option:r.option||null,
optionLabel:allyOptionDef(partner,r.category,r.option)?.label||'',
label:allyCategoryLabel(partner,r.category)+(allyOptionDef(partner,r.category,r.option)?`（${allyOptionDef(partner,r.category,r.option).label}）`:''),
strength:r.strength,strengthLabel:ALLY_REQUEST_STRENGTHS[r.strength].label,
acceptedLevel:r.acceptedLevel,remainingDays:Math.ceil(r.remainingDays)})),
fatigueLabel:rec.fatigue>=45?'かなり疲れている':rec.fatigue>=22?'疲れが見える':'問題なし',
burden:rec.burden,burdenLabel,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,
aidUsedPrevMonth:rec.aidUsedPrevMonth,
aidRemaining:Math.max(0,rec.aidCapMonthly-rec.aidUsed),
friction:rec.friction||0,
frictionLabel:(rec.frictionStage||0)>=4?'武装解除済み（協力停止）':(rec.friction||0)>=85?'かなり険悪（協力ほぼ停止）':(rec.friction||0)>=60?'険悪':(rec.friction||0)>=30?'摩擦が目立つ':'問題なし'};}
function processAllyRequests(state,logs=[]){
if(!state)return;
const days=Number.isFinite(state.strategicTurnDays)?Math.max(1,state.strategicTurnDays):3;
const turnScale=days/3;
pruneIneligibleAllyRequests(state,logs);
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const rec=ensureAllyRequest(state,partner);
if(!rec)return;
rec.fatigue=clamp(rec.fatigue-0.3*turnScale,0,100);
let burdenAdd=0,magnitudeSum=0;
rec.active=rec.active.filter(r=>{
r.remainingDays-=days;
burdenAdd+=ALLY_REQUEST_CATEGORIES[r.category].burdenWeight
*(ALLY_REQUEST_STRENGTHS[r.strength]?.magnitude||1)*r.acceptedLevel*turnScale;
magnitudeSum+=(ALLY_REQUEST_STRENGTHS[r.strength]?.magnitude||1)*r.acceptedLevel;
if(r.remainingDays>0)return true;
rec.cooldownUntilTurn[r.category]=(state.currentTurn||1)+10;
logs.push(`${allyPartnerLabel(partner)}への「${allyCategoryLabel(partner,r.category)}」の期間が終わりました。同じ内容は約30日空けてから再び求められます。`);
return false;});
// 要請がない間は負担が速く回復し、要請中は遅い。失効後も負担はしばらく残る。
rec.burden=clamp(rec.burden+burdenAdd-(rec.active.length?0.05:0.6)*turnScale,0,100);
const applies=allyBurdenApplies(state,partner);
const laborActive=rec.active.find(r=>r.category==='labor');
const militaryActive=rec.active.find(r=>r.category==='military');
(state.bases||[]).filter(b=>b.owner===partner).forEach(b=>{
if(!allyBaseInScope(state,partner,b)||b.groundBattle?.active)return;
const sec=b.security??70;
if(partner==='MAN'){
if(applies&&(rec.burden>0||magnitudeSum>0)){
const secBonus=(militaryActive?.option==='security')?0.06*(ALLY_REQUEST_STRENGTHS[militaryActive.strength]?.magnitude||1)*militaryActive.acceptedLevel:0;
b.security=clamp(sec-(rec.burden/100*0.12+magnitudeSum*0.03-secBonus)*turnScale,5,95);
b.occupationResistance=clamp(100-b.security,5,95);}
// 要請も負担もないときは occupationResistance を上書きしない
}else if(partner==='FR'){
if(applies&&magnitudeSum>0)b.security=clamp(sec-(rec.burden/100*0.08)*turnScale,20,95);
else b.security=clamp(sec+Math.sign(70-sec)*Math.min(Math.abs(70-sec),0.05*turnScale),20,95);
}else if(partner==='TH'){
if(applies&&((laborActive&&laborActive.strength==='strong')
||(militaryActive&&militaryActive.strength==='strong'&&militaryActive.option!=='preserve')))
b.security=clamp(sec-0.04*turnScale,20,95);
else{
const target=applies&&laborActive?75:70;
b.security=clamp(sec+Math.sign(target-sec)*Math.min(Math.abs(target-sec),0.05*turnScale),20,95);}}});
// 防衛・温存の要請は、対象方面の部隊の組織率回復として効く
// （満州国は対ソ国境拠点、タイは本土拠点。進出抑制はAI側で接続済み）。
if(applies&&militaryActive&&['soviet_defense','homeland_defense','preserve'].includes(militaryActive.option)){
const mag=(ALLY_REQUEST_STRENGTHS[militaryActive.strength]?.magnitude||1)*militaryActive.acceptedLevel;
const borderIds=['manzhouli','hailar','heihe','suifenhe','tsitsihar','jiamusi'];
(state.bases||[]).filter(b=>b.owner===partner&&!b.groundBattle?.active
&&(militaryActive.option!=='soviet_defense'||borderIds.includes(b.id)))
.forEach(b=>{(b.groundUnits||[]).filter(u=>u.owner===partner&&!u.marching)
.forEach(u=>{u.orgPct=clamp((u.orgPct??100)+0.25*mag*turnScale,0,95);});});}
// タイの冷却と仏印の摩擦は関係値に現れる。実供与がある間だけ冷却が緩み、
// 符号が反転して関係が上がることはない。
if(partner==='TH'&&applies&&rec.burden>35){
const p=pair(state,state.playerSide||'JP',partner);
const relief=(p.alignment==='ally'&&allyActualAid(rec)>=ALLY_AID_BONUS_THRESHOLD)?0.05:0;
changeRelation(state,partner,-Math.max(0,(rec.burden-35)/100*0.25-relief)*turnScale);}
if(partner==='FR'&&applies&&rec.burden>25){
changeRelation(state,partner,-((rec.burden-25)/100*0.2)*turnScale);}
// 仏印の摩擦蓄積と段階イベント（第3段階）。負担が重い間は摩擦が積み、
// 軽い間は緩やかに回復する。段階イベントは一度だけ発火する。
if(partner==='FR'){
if(applies&&rec.burden>25)rec.friction=clamp(rec.friction+(rec.burden-25)/100*0.6*turnScale,0,100);
else rec.friction=clamp(rec.friction-0.05*turnScale,0,100);
const accessBases=(state.bases||[]).filter(b=>allyBaseInScope(state,'FR',b));
const frictionEvent=(stage,threshold,relationDelta,securityDelta,text)=>{
if(rec.frictionStage>=stage||rec.friction<threshold)return;
rec.frictionStage=stage;changeRelation(state,'FR',relationDelta);
accessBases.forEach(b=>{b.security=clamp((b.security??70)-securityDelta,5,95);});
logs.push(text);};
// 摩擦85以上では協力停止で applies が偽になるが、段階イベント自体は発火させる
const frictionApplies=accessBases.length>0&&pair(state,state.playerSide||'JP','FR').access
&&!pair(state,state.playerSide||'JP','FR').war&&(rec.frictionStage||0)<4;
if(frictionApplies){
frictionEvent(1,30,-5,3,'【仏印との摩擦】使用権の範囲を超える要求が重なり、仏印当局から抗議を受けました。現地の治安もやや悪化しています。');
frictionEvent(2,60,-8,5,'【仏印との摩擦】仏印軍との緊張が高まり、各地で小競り合いと警戒強化が続いています。協力はますます得にくくなります。');
frictionEvent(3,85,-12,8,'【仏印との摩擦】仏印当局との関係は険悪化し、行政・治安への協力はほぼ止まりました。このままでは実力行使しか残りません。');
// 1945年3月以降、摩擦が限界に達していれば明号作戦型の武装解除へ接続する。
// 摩擦を抑えていれば発火せず、共存のまま終戦を迎えられる。
const ymNow=(state.eraYear||1935)*12+(state.eraMonth||1);
if(rec.frictionStage<4&&rec.friction>=60&&ymNow>=1945*12+3&&ymNow<=1945*12+12){
rec.frictionStage=4;changeRelation(state,'FR',-30);
accessBases.forEach(b=>{
b.security=clamp((b.security??70)-10,5,95);
(b.groundUnits||[]).filter(u=>u.owner==='FR').forEach(u=>{
// 武装解除・抑留: 兵力は抑留分だけ残し、装備を取り上げ、補充・再編成を止める
u.manpower=Math.round((u.manpower||0)*0.25);u.orgPct=clamp(Math.min(u.orgPct??90,15),0,95);
u.equipment={};u.abstractEquipment={};u.equipmentFill=0;u.equipmentFillBaseline=0;u.disarmed=true;});});
rec.active=[]; // 協力停止に伴い進行中の要請も失効する
logs.push('【仏印処理】積み重なった摩擦の末、使用権拠点の仏印軍の武装解除に踏み切りました。仏印当局との協力は停止し、行政・治安は混乱しています。');}}}});
refreshAllyBurdenFactors(state);}
function embargoMultiplier(state,partner,resourceKey) {
const h=ensureHistoricalSystems(state), level=h.embargo[partner]||0;
const year=state.eraYear||1935, month=state.eraMonth||1;
const atLeast=(yy,mm)=>year>yy||(year===yy&&month>=mm);
// 禁輸レベルと個別フラグ・経路遮断は小さい方を取る（全面禁輸Lv4/Lv3が
// 屑鉄・工作機械・鉄鋼・鉄鉱石の個別制限に上書きされて緩まないようにする）。
let levelMul=1;
if (level===1) levelMul=['avgas','iron','ironOre','scrapIron','machineTools'].includes(resourceKey)?0.5:0.85;
else if (level===2) levelMul=['iron','ironOre','bauxite','aluminum','scrapIron','machineTools'].includes(resourceKey)?0.25:resourceKey==='crudeOil'?0.7:0.6;
else if (level===3) levelMul=0.12;
else if (level>=4) levelMul=0;
let flagMul=1;
if (partner==='AU'&&resourceKey==='ironOre'&&h.flags?.auIronEmbargo) flagMul=Math.min(flagMul,0);
// 1940年9月屑鉄禁輸: 屑鉄はほぼ停止、工作機械も段階制限、鉄鋼・鉄鉱石も制限
if (partner==='US'&&h.flags?.usScrapEmbargo1940&&resourceKey==='scrapIron') flagMul=Math.min(flagMul,0.02);
if (partner==='US'&&h.flags?.usScrapEmbargo1940&&resourceKey==='machineTools') flagMul=Math.min(flagMul,0.35);
if (partner==='US'&&h.flags?.usScrapEmbargo1940&&['iron','ironOre'].includes(resourceKey)) flagMul=Math.min(flagMul,0.1);
// 1938年道徳禁輸: 航空燃料を強く、工作機械（航空機・部品）を段階的に制限
if (partner==='US'&&h.flags?.usMoralEmbargo1938&&resourceKey==='avgas') flagMul=Math.min(flagMul,0.3);
if (partner==='US'&&h.flags?.usMoralEmbargo1938&&resourceKey==='machineTools') flagMul=Math.min(flagMul,0.6);
// 独伊仏の経路遮断: 独は1939年9月開戦で細り（シベリア経由のみ）、1941年6月
// 独ソ戦で陸路が閉ざされ、封鎖突破船・潜水艦の細い経路だけになる。かさばる
// 鉄鋼・屑鉄の大量輸送はほぼ途絶え、工作機械も届かない。伊は1940年6月の
// 参戦で地中海経路が細り、1943年9月の休戦で全品目停止。仏は1940年6月陥落で
// 工作機械停止。独は1945年5月降伏で全品目停止。
if (partner==='DE'&&['machineTools','iron','scrapIron'].includes(resourceKey)&&atLeast(1939,9)) flagMul=Math.min(flagMul,0.35);
if (partner==='DE'&&resourceKey==='machineTools'&&atLeast(1941,6)) flagMul=0;
if (partner==='DE'&&['iron','scrapIron'].includes(resourceKey)&&atLeast(1941,6)) flagMul=Math.min(flagMul,0.1);
if (partner==='DE'&&['iron','scrapIron'].includes(resourceKey)&&atLeast(1943,8)) flagMul=Math.min(flagMul,0.02);
if (partner==='IT'&&['machineTools','iron','scrapIron'].includes(resourceKey)&&atLeast(1940,6)) flagMul=Math.min(flagMul,0.25);
if (partner==='IT'&&['machineTools','iron','scrapIron'].includes(resourceKey)&&atLeast(1941,6)) flagMul=Math.min(flagMul,0.05);
if (partner==='IT'&&atLeast(1943,9)) flagMul=0;
if (partner==='FR'&&resourceKey==='machineTools'&&atLeast(1940,6)) flagMul=0;
if (partner==='DE'&&atLeast(1945,5)) flagMul=0;
return Math.min(levelMul,flagMul);
}
function shippingMultiplier(state,owner,resourceKey) {
const h=state?.historical?.shipping ? state.historical : ensureHistoricalSystems(state), ship=h.shipping[owner];
if (!ship) return 1;
const tanker=FUEL_KEYS.includes(resourceKey);
const base=tanker?SHIPPING_BASE[owner]?.tanker:SHIPPING_BASE[owner]?.cargo;
if (!base) return 0.25;
const occupied=tanker?0:Math.max(0,ship.conditionOccupiedTonnage||0);
const tonnage=Math.max(0,(tanker?ship.tanker:ship.cargo)-occupied);
const allocation=ship.allocation?.economy??0.46;
// 輸送船融通の要請: 相手の商船が対日輸送へ回る分、輸送効率が上がる。
// 日本側も同盟国の融通分だけ船腹が厚くなる（実艦の航路配備と併用）。
let allyMul=1;
if(ALLY_REQUEST_PARTNERS.includes(owner)){
const eff=allyRequestEffect(state,owner,'shipping');
if(eff>0&&allyRequestOption(state,owner,'shipping')==='transport')allyMul=1+0.10*eff;
}else if(owner===(state.playerSide||'JP')){
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const eff=allyRequestEffect(state,partner,'shipping');
if(eff>0&&allyRequestOption(state,partner,'shipping')==='transport')allyMul+=0.05*eff;});}
return clamp((tonnage/base)*(allocation/0.46)*(ship.efficiency||1)*allyMul,0,1.25);}
function assignUnitTemplate(unit,_base=null) {
if (!unit) return unit;
if (unit.templateKey) { if (!unit.equipmentFillSeeded) ensureEquipmentFill(unit,_base); return unit; } // 種付け済みは再計算しない（充足更新は補充・戦闘側が明示）
const name=unit.name||'', men=unit.manpower||0;
let key='infantry_division', label='歩兵師団', quality=1;
if (/海兵|陸戦隊/.test(name)) {key='marine';label='海軍陸戦隊';quality=1.08;}
else if (/治安|警備|守備/.test(name)||men<3500) {key='garrison';label='治安・守備部隊';quality=0.72;}
else if (/独立混成|旅団/.test(name)) {key='independent_brigade';label='独立混成旅団';quality=0.86;}
else if (men>=16000) {key='type_a_division';label='甲師団';quality=1.18;}
else if (men>=9000) {key='type_b_division';label='乙師団';quality=1.02;}
if (unit.owner==='CN' && /第87師|第88師|教導|中央軍|装甲部隊/.test(name)) quality=Math.max(quality,1.12);
if (unit.owner==='CN' && /東北軍|張学良|広西/.test(name)) quality*=0.90; // 東北軍・広西軍は装備/訓練が比較的良好
else if (unit.owner==='CN' && /宋哲元|韓復榘|晋綏|広東|川軍|陝西|馬家|滇軍|何鍵|湖南軍|傅作義|盛世才|新疆軍|寧夏軍/.test(name)) quality*=0.82;
if (unit.owner==='CCP') {quality=0.78;}
unit.templateKey=key; unit.templateLabel=label; unit.templateQuality=quality;
unit.experience=unit.experience??Math.round(45+quality*25); unit.establishment=unit.establishment||Math.max(men,Math.min(key==='type_a_division'?19000:key==='type_b_division'?14000:key==='independent_brigade'?7000:key==='garrison'?3500:10000,men*1.25));
ensureEquipmentFill(unit,_base);
return unit;
}
// 判断の再提示間隔（ターン。1ターン=3日）: 外交・改装の見送りは約1年、
// 泰緬鉄道は見送り・条件未達とも約4か月で統一する。
function decisionRetryTurns(id,declineCount=0){const base=id==='thai_burma_railway'?40:120;
// 見送りを繰り返すほど再提示間隔を逓増させる（初回は従来通り、2回目2倍、3回目以降4倍で頭打ち）
return base*Math.pow(2,Math.min(2,Math.max(0,declineCount||0)));}
function decisionExpired(state,id){
const y=state.eraYear||1935,m=state.eraMonth||1,at=(yy,mm)=>y>yy||(y===yy&&m>=mm);
if(id==='soviet_neutrality')return isWarPair('JP','SU',state);
if(id==='tripartite')return at(1945,5); // 独降伏後は同盟の意味がない
if(id==='thai_access')return isWarPair('JP','TH',state)||pair(state,'JP','TH').alignment==='ally'||at(1945,8); // 終戦後の新規同盟は失効
if(id==='wang_regime')return at(1944,1)||!(state.bases||[]).some(b=>b.id==='nanjing'&&['JP','MAN'].includes(b.owner)); // 南京保持が前提
if(id==='northern_indochina'||id==='southern_indochina')return at(1944,1); // 遅すぎる進駐で全面禁輸が再発しないよう失効
if(id==='thai_burma_railway')return (state.facilityQueue||[]).some((q)=>q.kind==='railwayConstruction'&&['kanchanaburi|moulmein','bangkok|rangoon'].includes(q.railwayId)&&q.constructionKind!=='newRoad')
||(state.historical?.customRailways||[]).some((r)=>['kanchanaburi|moulmein','bangkok|rangoon'].includes(r.id)); // 公路完成済みは鉄道化工事（通常経路）に委ね判断は失効（公路工事中は失効させない）
return false;
}
function queueDecision(state,id,logs) {
const h=ensureHistoricalSystems(state);
if(!DECISIONS[id])return;
if(decisionExpired(state,id)){if(h.decisionsDone[id]!=='accepted')h.decisionsDone[id]='expired';
h.pendingDecisions=h.pendingDecisions.filter((x)=>x!==id);h.heldDecisions=h.heldDecisions.filter((x)=>x!==id);return;}
if(h.decisionsDone[id]==='accepted'||h.decisionsDone[id]==='expired')return;
if(h.pendingDecisions.includes(id)||h.heldDecisions.includes(id))return; // 保留中は自動再提示しない
if((h.decisionRetryAfter?.[id]||0)>(state.currentTurn||1))return; // 見送り後は間隔を置いて再提示
if((state.playerSide||'JP')==='JP'){h.pendingDecisions.push(id);logs?.push(`${DECISIONS[id].title}について判断が必要です（保留・見送り後の再検討も可能です）。`);}
else applyDecision(state,id,true,logs);
}
// 判断を保留する。pending から外れて held へ移り、外交画面の「判断事項」からいつでも再表示できる。
function decisionTooEarly(state,id){const d=DECISIONS[id];if(!d)return false;const y=state.eraYear||1935,m=state.eraMonth||1;return y<d.year||(y===d.year&&m<d.month);}
function holdDecision(state,id,logs=[]){
const h=ensureHistoricalSystems(state);
if(!DECISIONS[id])return{ok:false,reason:'判断事項がありません。'};
if(decisionTooEarly(state,id)&&!h.pendingDecisions.includes(id))return{ok:false,reason:'この判断はまだ時期ではありません。'};
if(h.decisionsDone[id]==='accepted')return{ok:false,reason:'すでに実行済みの判断です。'};
h.pendingDecisions=h.pendingDecisions.filter((x)=>x!==id);
if(!h.heldDecisions.includes(id))h.heldDecisions.push(id);
logs.push(`${DECISIONS[id].title}を保留しました。外交画面の判断事項からいつでも再検討できます。`);
return{ok:true};
}
// 保留・見送り済みの判断を再表示（pendingへ戻す）。見送り直後でも手動再検討は可能。
function reopenDecision(state,id,logs=[]){
const h=ensureHistoricalSystems(state);
if(!DECISIONS[id])return{ok:false,reason:'判断事項がありません。'};
if(decisionTooEarly(state,id))return{ok:false,reason:'この判断はまだ時期ではありません。'};
if(h.decisionsDone[id]==='accepted')return{ok:false,reason:'すでに実行済みの判断です。'};
if(decisionExpired(state,id)){h.decisionsDone[id]='expired';h.heldDecisions=h.heldDecisions.filter((x)=>x!==id);return{ok:false,reason:'この判断はすでに時機を逸しています。'};}
h.heldDecisions=h.heldDecisions.filter((x)=>x!==id);
delete h.decisionRetryAfter[id];
if(h.decisionsDone[id]==='declined')delete h.decisionsDone[id];
if(!h.pendingDecisions.includes(id))h.pendingDecisions.push(id);
logs.push(`${DECISIONS[id].title}の再検討を開始しました。`);
return{ok:true};
}
function decisionStatus(state){
const h=ensureHistoricalSystems(state),turn=state.currentTurn||1;
return Object.keys(DECISIONS).map((id)=>{
const def=DECISIONS[id];
const status=h.decisionsDone[id]==='accepted'?'accepted':h.decisionsDone[id]==='expired'?'expired'
:h.pendingDecisions.includes(id)?'pending':h.heldDecisions.includes(id)?'held'
:h.decisionsDone[id]==='declined'?'declined':(h.decisionRetryAfter?.[id]||0)>turn?'retry':'future';
return{id,title:def.title,category:def.category||'外交判断',year:def.year,month:def.month,status,
retryAfterTurn:h.decisionRetryAfter?.[id]||0,retryInTurns:Math.max(0,(h.decisionRetryAfter?.[id]||0)-turn),
canReconsider:['held','declined','pending','retry'].includes(status)};
}).filter((d)=>d.status!=='future');
}
function findRefitTarget(state,def) {
// 日本艦の史実改装判断のため、所属・艦名・艦級の三点が合う艦だけを対象にする
// （同名の他国艦・別艦級で誤爆しない。大和型1・2番艦は建造時に大和・武蔵と命名）
for (const f of (state.fleets||[])) { if (f.owner!=='JP') continue; const sh=(f.ships||[]).find(x=>!x.sunk&&x.name===def.shipName&&x.classKey===def.fromClass); if (sh) return {fleet:f,ship:sh}; }
return null;
}
function tryStartRefitDecision(state,id,logs) {
const h=ensureHistoricalSystems(state), def=DECISIONS[id];
const found=findRefitTarget(state,def);
if (!found) { h.decisionsDone[id]='accepted'; return {ok:true,skipped:true}; }
const base=(state.bases||[]).find(b=>b.id===found.fleet.dockedBaseId);
const retry=(reason)=>{ delete h.decisionsDone[id]; h.decisionRetryAfter[id]=(state.currentTurn||1)+40; logs.push(`${def.title}は現時点では着工できません（${reason}）。約4か月後に再提示されます。`); return {ok:false,reason}; };
// 判断提示年より改装の年代ゲートが後の場合（大和最終形: 1944年11月提示・
// 1945年以降着工）は、ゲート年の1月に再提示する（約4か月後では遅すぎる）
const presetMinYear=global.SolomonShips?.REFIT_PRESETS?.[def.presetKey]?.minYear||0;
if (presetMinYear>(state.eraYear||1935)) {
const monthsLeft=(presetMinYear-(state.eraYear||1935))*12+(1-(state.eraMonth||1));
delete h.decisionsDone[id];
h.decisionRetryAfter[id]=(state.currentTurn||1)+Math.max(1,monthsLeft*10+2);
logs.push(`${def.title}は${presetMinYear}年以降に着工できます。${presetMinYear}年1月に再提示されます。`);
return {ok:false,reason:`着工は${presetMinYear}年以降です。`};
}
if (!base || (base.portLv||0)<4) return retry('港湾Lv4以上の軍港への停泊が必要');
if (found.ship.refitJob || found.ship.repairJob) return retry('工事・修理中');
const r=global.SolomonStrategicEconomy?.startShipRefit?.(found.ship,def.presetKey,base,state,{waiveCost:true,ownerSide:found.fleet.owner});
if (!r?.ok) return retry(r?.reason||'この改装は現在実行できません。');
h.decisionsDone[id]='accepted';
logs.push(`【改装着工】${def.shipName}は${base.short}で「${r.label}」工事に入りました（約${r.days}日）。`);
return {ok:true};
}
function applyDecision(state,id,accept,logs=[]) {
const h=ensureHistoricalSystems(state);
if(!DECISIONS[id])return{ok:false,reason:'判断事項がありません。'};
if(decisionTooEarly(state,id)&&!h.pendingDecisions.includes(id)&&!h.heldDecisions.includes(id))return{ok:false,reason:'この判断はまだ時期ではありません。'};
if(h.decisionsDone[id]==='accepted')return{ok:true,already:true};
if(accept&&decisionExpired(state,id)){h.decisionsDone[id]='expired';h.pendingDecisions=h.pendingDecisions.filter(x=>x!==id);h.heldDecisions=h.heldDecisions.filter(x=>x!==id);logs.push(`${DECISIONS[id].title}は時機を逸したため実行できません。`);return{ok:false,reason:'時機を逸しています。'};}
h.pendingDecisions=h.pendingDecisions.filter(x=>x!==id);
h.heldDecisions=h.heldDecisions.filter(x=>x!==id);
if (!accept) {
h.decisionsDone[id]='declined';
if(!h.decisionDeclineCount||typeof h.decisionDeclineCount!=='object')h.decisionDeclineCount={};
const prevDeclines=h.decisionDeclineCount[id]||0;
h.decisionDeclineCount[id]=prevDeclines+1;
const retryTurns=decisionRetryTurns(id,prevDeclines);
h.decisionRetryAfter[id]=(state.currentTurn||1)+retryTurns;
logs.push(`${DECISIONS[id].title}を見送りました。約${Math.max(1,Math.round(retryTurns/10))}か月後に再提示されます（外交画面から手動で再検討も可能です）。`);
return {ok:true};
}
if (DECISIONS[id]?.category==='改装判断') return tryStartRefitDecision(state,id,logs);
// 交戦中の相手への使用権付与・同盟締結は成立しない。判断を消費せず再提示へ回す
const warBlock={northern_indochina:'FR',southern_indochina:'FR',thai_access:'TH'}[id];
if((warBlock&&isWarPair('JP',warBlock,state))||(id==='tripartite'&&(isWarPair('JP','DE',state)||isWarPair('JP','IT',state)))){
h.decisionRetryAfter[id]=(state.currentTurn||1)+40;
logs.push(`${DECISIONS[id].title}は交戦中のため現在は実行できません。約4か月後に再提示されます。`);
return{ok:false,reason:'交戦中のため実行できません。'};}
h.decisionsDone[id]='accepted';
delete h.decisionRetryAfter[id];
if (id==='wang_regime') {
h.china.wangRegime=true; h.china.guerrillaPressure=Math.max(5,h.china.guerrillaPressure-12);
['US','UK'].forEach(p=>changeRelation(state,p,-12));
logs.push('南京政権が樹立され、占領地統治と資源徴収が改善しました。重慶との和平は遠のきました。');
} else if (id==='northern_indochina') {
h.flags.northernIndochina=true; setPair(state,'JP','FR',{alignment:'vichy',access:true});
['US','UK','NL'].forEach(p=>{h.embargo[p]=Math.max(h.embargo[p]||0,2);changeRelation(state,p,-25);});
['hanoi','haiphong','lang_son'].forEach(id=>{const b=(state.bases||[]).find(x=>x.id===id); if(b&&b.owner==='FR')b.accessOwner='JP';}); // 所有者が仏でない拠点（占領済み等）には使用権を付けない。諒山は北部仏印進駐の国境門戸
logs.push('ハノイ周辺の基地使用権を獲得し、仏印援蒋ルートを遮断しました。米英蘭は部分禁輸を強化しました。');
} else if (id==='tripartite') {
h.flags.tripartite=true; setPair(state,'JP','DE',{alignment:'ally'});
// 伊休戦後に判断を実行しても、休戦したイタリア王国政府は同盟へ戻らない
const itArmistice=(state.eraYear||1935)>1943||((state.eraYear||1935)===1943&&(state.eraMonth||1)>=9);
if(!itArmistice)setPair(state,'JP','IT',{alignment:'ally'});
['US','UK'].forEach(p=>{h.embargo[p]=Math.max(h.embargo[p]||0,1);changeRelation(state,p,-18);});
logs.push(itArmistice?'ドイツとの連携を強める条約を締結しました。休戦したイタリアは同盟に戻りません。米英関係が悪化しました。':'日独伊三国同盟を締結しました。独伊との連携は強まりましたが、米英関係が悪化しました。');
} else if (id==='soviet_neutrality') {
if (isWarPair('JP','SU',state)) { h.decisionsDone[id]='expired'; logs.push('日ソ交戦中のため中立条約は効力を持ちません。'); }
else { h.flags.sovietNeutrality=true; setPair(state,'JP','SU',{alignment:'neutral'}); changeRelation(state,'SU',20); logs.push('日ソ中立条約が締結され、北方の安全が高まりました。'); }
} else if (id==='southern_indochina') {
h.flags.southernIndochina=true; setPair(state,'JP','FR',{alignment:'vichy',access:true});
WESTERN_POWERS.forEach(p=>{h.embargo[p]=4;changeRelation(state,p,-60);});
['saigon','cam_ranh','phnom_penh','da_nang','qui_nhon'].forEach(id=>{const b=(state.bases||[]).find(x=>x.id===id); if(b&&b.owner==='FR')b.accessOwner='JP';}); // 北部（ハノイ・ハイフォン）は北部進駐の判断でのみ得る
logs.push('南部仏印の主要港・飛行場（サイゴン・カムラン湾・トゥーラン・クイニョン等）の使用権を獲得しました。米英蘭豪は資産凍結と石油禁輸に踏み切りました。');
} else if (id==='thai_access') {
setPair(state,'JP','TH',{alignment:'ally',access:true});
(state.bases||[]).filter(b=>b.owner==='TH').forEach(b=>{b.accessOwner='JP';});
logs.push(`日泰同盟が成立し、タイの通行権と基地使用権を獲得しました（${state.eraYear||1941}年${state.eraMonth||12}月。史実の同盟条約は1941年12月21日）。マレー方面作戦が容易になりました。`);
} else if (id==='thai_burma_railway') {
const r=startRailwayConstruction(state,'kanchanaburi','newRail','moulmein',{waiveEngineers:true,daysOverride:420,owner:state.playerSide||'JP'});
if(!r.ok){delete h.decisionsDone[id];h.decisionRetryAfter[id]=(state.currentTurn||1)+decisionRetryTurns(id);logs.push(`泰緬鉄道は現時点では建設できません（${r.reason}）。約4か月後に再提示されます。`);}else logs.push('泰緬鉄道の建設を開始しました。完成まで長期の工事が続きます（約420日）。');
}
return {ok:true};
}
function processTimeline(state,date,logs) {
const h=ensureHistoricalSystems(state), y=date.year,m=date.month; if(!h.timelineDone)h.timelineDone={}; const once=(id,fn)=>{if(!h.timelineDone[id]){h.timelineDone[id]=true;fn();}};
const at=(yy,mm)=>y>yy||(y===yy&&m>=mm);
if (at(1938,5)) once('au_iron_embargo1938',()=>{ h.flags.auIronEmbargo=true; changeRelation(state,'AU',-10); logs.push('豪州がヤンピ・サウンド鉄鉱石の対日輸出を禁止しました。豪州産鉄鉱石の輸入が停止します。'); });

// 豪州・英印・タイ軍の史実増勢（2026-12-16、監査修正）。部隊は動員備蓄から差し引き、
// 拠点が当該陣営の支配下にない場合は期限まで保留し、代替拠点へフォールバックする。
// プール不足時は不足分だけ減員編成し、無原資で満額編成しない。定員は表示兵力どおり。
const ym=(yy,mm)=>yy*12+mm, nowYm=ym(y,m);
const histSpawn=(id,startYm,expiryYm,fn,expiryLabel=null)=>{ if(h.timelineDone[id]||nowYm<startYm)return;
  const done=fn();
  if(done||nowYm>=expiryYm){h.timelineDone[id]=true;
  if(!done&&expiryLabel)logs.push(`【史実イベント期限切れ】${expiryLabel}は条件を満たせないまま期限を過ぎ、実施されませんでした。`);} };
const spawnHistUnit=(id,baseIds,owner,name,manpower,equipment,opts={})=>{
if((state.bases||[]).some(b=>(b.groundUnits||[]).some(u=>u.id===id)))return true;
const base=(Array.isArray(baseIds)?baseIds:[baseIds]).map(bid=>(state.bases||[]).find(b=>b.id===bid)).find(b=>b&&b.owner===owner);
if(!base)return false;
const mob=h.mobilization[owner];
const available=mob?Math.max(0,mob.manpower||0):manpower;
const actual=Math.min(manpower,available);
if(actual<manpower*0.5&&!opts.forcePartial)return false; // プール回復を待って保留
if(mob)mob.manpower=Math.max(0,(mob.manpower||0)-actual);
// 派遣先の守備成長に既に数えられている分は既存守備隊と相殺し、二重計上で崖を作らない
if(opts.offsetGarrison){let left=Math.round(actual*0.7);
  (base.groundUnits||[]).filter(u=>u.owner===owner&&!/師団|軍（/.test(u.name||'')).forEach(u=>{
    if(left<=0)return; const cut=Math.min(left,Math.max(0,(u.manpower||0)-800));
    u.manpower-=cut; if(u.establishment)u.establishment=Math.max(u.manpower,u.establishment-cut); left-=cut;});}
const unit={id,name,owner,category:'infantry',manpower:actual,establishment:manpower,orgPct:92,equipment:{...equipment}};
base.groundUnits=(base.groundUnits||[]).concat([unit]);
try{assignUnitTemplate(unit,base);}catch(e){/* テンプレート割当失敗でも部隊自体は有効 */}
if(visibleToPlayer(state,owner))logs.push(`${name}が${base.short||base.name}で編成されました（${actual.toLocaleString()}名${actual<manpower?'・動員兵力不足のため減員編成':''}）。`);
return true;};
const auEq={au_lee_enfield_set:24,au_vickers_mmg:12,au_bren_lmg:16,au_25pdr:8,horse:20,au_ford_truck:16};
const inEq={in_lee_enfield_set:24,in_vickers_berthier:16,uk_vickers_mmg:10,uk_3in_mortar:10,in_25pdr:8,horse:20,uk_morris_truck:12};
const thEq={th_rifle_set:24,th_madsen_lmg:16,th_vickers_hmg:8,th_81_mortar:8,th_bofors_75_mountain:10,horse:20,th_truck:10};
histSpawn('aif_6div1939',ym(1939,9),ym(1941,9),()=>spawnHistUnit('au_aif_6div',['sydney','melbourne','brisbane'],'AU','豪州第2AIF 第6師団',7000,auEq));
histSpawn('aif_7div1940',ym(1940,4),ym(1942,4),()=>spawnHistUnit('au_aif_7div',['melbourne','sydney','brisbane'],'AU','豪州第2AIF 第7師団',7000,auEq));
histSpawn('aif_8div1940',ym(1940,7),ym(1942,7),()=>spawnHistUnit('au_aif_8div',['brisbane','sydney','melbourne'],'AU','豪州第2AIF 第8師団',6500,auEq));
histSpawn('aif_9div1942',ym(1942,4),ym(1944,4),()=>spawnHistUnit('au_aif_9div',['sydney','melbourne','brisbane'],'AU','豪州第2AIF 第9師団',6500,auEq));
// 第8師団マレー派遣（1941年8月本隊到着）。シンガポール守備成長と相殺する
histSpawn('aif_8div_malaya1941',ym(1941,8),ym(1941,12),()=>{
  const from=(state.bases||[]).find(b=>(b.groundUnits||[]).some(u=>u.id==='au_aif_8div'));
  const dest=(state.bases||[]).find(b=>b.id==='singapore'&&b.owner==='UK');
  if(!from||!dest)return false;
  const idx=from.groundUnits.findIndex(u=>u.id==='au_aif_8div');
  const [unit]=from.groundUnits.splice(idx,1);
  let left=Math.round((unit.manpower||0)*0.7);
  (dest.groundUnits||[]).filter(u=>u.owner==='UK'&&!/師団/.test(u.name||'')).forEach(u=>{
    if(left<=0)return; const cut=Math.min(left,Math.max(0,(u.manpower||0)-800));
    u.manpower-=cut; if(u.establishment)u.establishment=Math.max(u.manpower,u.establishment-cut); left-=cut;});
  dest.groundUnits=(dest.groundUnits||[]).concat([unit]);
  if(visibleToPlayer(state,'AU')||visibleToPlayer(state,'UK'))logs.push('豪州第8師団がマレーへ派遣され、シンガポール防衛に就きました。');
  return true;});
histSpawn('indian_9div1941',ym(1941,3),ym(1943,3),()=>spawnHistUnit('uk_indian_9div',['kuala_lumpur','singapore','delhi','calcutta'],'UK','英印軍 第9インド師団（マレー派遣）',4500,inEq,{offsetGarrison:true}));
histSpawn('indian_11div1941',ym(1941,4),ym(1943,4),()=>spawnHistUnit('uk_indian_11div',['ipoh','kuala_lumpur','singapore','delhi','calcutta'],'UK','英印軍 第11インド師団（マレー派遣）',4500,inEq,{offsetGarrison:true}));
histSpawn('indian_17div1941',ym(1941,12),ym(1943,12),()=>spawnHistUnit('uk_indian_17div',['rangoon','moulmein','calcutta','delhi'],'UK','英印軍 第17インド師団（ビルマ派遣）',4500,inEq,{offsetGarrison:true}));
histSpawn('indian_23div1942',ym(1942,7),ym(1944,7),()=>spawnHistUnit('uk_indian_23div',['imphal','calcutta','delhi'],'UK','英印軍 第23インド師団（アッサム）',5000,inEq));
histSpawn('indian_14div1943',ym(1943,1),ym(1945,1),()=>spawnHistUnit('uk_indian_14div',['calcutta','delhi'],'UK','英印軍 第14インド師団（アラカン）',5000,inEq));
// 史実艦の納入・譲渡（タイ輸入艦、RAN譲渡艦）。拠点喪失時は期限まで納入延期
const spawnHistShips=(owner,baseId,ships,label,opts={})=>{
const home=(state.bases||[]).find(b=>b.id===baseId);
if(!home||home.owner!==owner)return false;
// 停泊艦隊が無い場合の他艦隊への合流は限定する。noFallback指定（海威の営口）
// では佳木斯の江防艦隊などへ合流させず、納入先に新規艦隊を作る。
let fleet=(state.fleets||[]).find(f=>f.owner===owner&&f.dockedBaseId===baseId)
  ||(opts.noFallback?null:(state.fleets||[]).find(f=>f.owner===owner));
if(!fleet){let fleetId=`${owner.toLowerCase()}_${baseId}_fleet`;
if((state.fleets||[]).some(f=>f.id===fleetId))fleetId=`${owner.toLowerCase()}_fleet_reformed`;
fleet={id:fleetId,name:label,short:label,owner,type:'PB',formation:'double_column',lat:home.lat,lon:home.lon,strategicZoneId:home.zoneId,dockedBaseId:baseId,speedMode:'cruise',radioSilence:true,fuel:1000,maxFuel:1000,ammoPct:100,waterPct:100,baseFuelPerHour:10,ecoFuelMultiplier:0.55,maxFuelMultiplier:1.8,ships:[],waypoints:[],collisionIsland:null};state.fleets=(state.fleets||[]).concat([fleet]);}
const added=[];
ships.forEach(([name,classKey])=>{
const allFleets=[...(state.fleets||[]),...(state.withdrawnFleets||[]),
...(state.pendingReinforcements||[]).map(r=>r?.fleet).filter(Boolean)];
if(allFleets.some(f=>(f.ships||[]).some(sh=>sh.name===name)))return;
// 保有・生涯上限でクランプし、台帳commitは艦を加える前に行う
const worldCap=global.SolomonStrategicWorld;
if(worldCap?.limitedCapRoom&&worldCap.limitedCapRoom(state,owner,'ship',classKey)<=0){
if(visibleToPlayer(state,owner))logs.push(`${label}への${name}納入は総数上限のため見送られました。`);return;}
const sh=global.SolomonShips?.ensureShipState?.({name,classKey,mods:[]}); if(!sh)return;
worldCap?.commitLimitedCap?.(state,owner,'ship',classKey,1);
global.SolomonAircraft?.initShipAirUnits?.(sh,owner); fleet.ships.push(sh); added.push(name);});
if(added.length&&visibleToPlayer(state,owner))logs.push(`${label}へ艦艇が納入されました（${added.join('・')}）。`);
return true;};
histSpawn('au_sloops1936',ym(1936,1),ym(1938,1),()=>spawnHistShips('AU','sydney',[['ヤラ','au_grimsby_sloop']],'豪州海軍'));
histSpawn('au_swan1937',ym(1937,1),ym(1939,1),()=>spawnHistShips('AU','sydney',[['スワン','au_grimsby_sloop']],'豪州海軍'));
histSpawn('au_hobart1938',ym(1938,9),ym(1940,9),()=>spawnHistShips('AU','sydney',[['ホバート','au_leander_cl']],'豪州海軍'));
histSpawn('au_perth1939',ym(1939,6),ym(1941,6),()=>spawnHistShips('AU','sydney',[['パース','au_leander_cl']],'豪州海軍'));
// アルバトロスは1938年に英国へ譲渡されショートシャーと交換された
histSpawn('au_albatross_transfer1938',ym(1938,4),ym(1940,4),()=>{
  let removed=false;
  (state.fleets||[]).forEach(f=>{const i=(f.ships||[]).findIndex(sh=>sh.name==='アルバトロス');
    if(i>=0&&f.owner==='AU'){f.ships.splice(i,1);removed=true;}});
  if(removed&&visibleToPlayer(state,'AU'))logs.push('水上機母艦アルバトロスが英国へ譲渡されました。');
  return true;});
histSpawn('thai_sloops1937',ym(1937,6),ym(1940,6),()=>spawnHistShips('TH','bangkok',[['メークローン','th_maeklong_sloop'],['ターチン','th_maeklong_sloop']],'タイ海軍'));
histSpawn('thai_fleet1938',ym(1938,7),ym(1941,7),()=>spawnHistShips('TH','bangkok',[['トンブリー','th_thonburi_cds'],['シーアユタヤ','th_thonburi_cds'],['マッチャーヌ','th_matchanu_ss'],['ウィルン','th_matchanu_ss'],['シンサムット','th_matchanu_ss'],['プライチュンポン','th_matchanu_ss'],['トラート','th_trad_tb'],['プーケット','th_trad_tb']],'タイ海軍'));
// 満州国軍の史実イベント（2026-12-26、監査修正）。飛行隊発足・海威譲渡返還・
// 国兵法・九七式戦供与・TK供与・隼供与。拠点喪失時は期限まで保留し、
// 期限切れ・返還不能時はログに残す。供与は保有・生涯上限でクランプし、
// 飛行場容量・部隊装備上限の溢れは備蓄へ回す（台帳commitは加算前）。
const manCapRoom=(kind,key)=>global.SolomonStrategicWorld?.limitedCapRoom
?global.SolomonStrategicWorld.limitedCapRoom(state,'MAN',kind,key):Infinity;
const manCommit=(kind,key,count)=>global.SolomonStrategicWorld?.commitLimitedCap?.(state,'MAN',kind,key,count);
const manAddAir=(baseIds,airKey,count)=>{
const base=(Array.isArray(baseIds)?baseIds:[baseIds]).map(bid=>(state.bases||[]).find(b=>b.id===bid&&b.owner==='MAN')).find(Boolean);
if(!base)return false;
const total=Math.max(0,Math.min(count,manCapRoom('aircraft',airKey)));
const cap=global.SolomonStrategicStockpile?.effectiveAirCap?.(base)??((base.airbaseLv||0)*24);
const cur=global.SolomonLogistics?.baseAirHeldCount?.(base)??Object.values(base.airUnits||{}).reduce((a,v)=>a+Math.max(0,v||0),0); // 修理中機も容量に数える
const deployed=Math.max(0,Math.min(total,cap-cur));
const pooled=total-deployed;
manCommit('aircraft',airKey,total);
if(deployed>0){base.airUnits=base.airUnits||{};base.airUnits[airKey]=(base.airUnits[airKey]||0)+deployed;}
if(pooled>0){const pool=global.SolomonStrategicStockpile?.getFactionStockpile?.(state,'MAN');
if(pool)pool.aircraft[airKey]=(pool.aircraft[airKey]||0)+pooled;}
if(total<count&&visibleToPlayer(state,'MAN'))logs.push(`満州国軍への航空機供与は総数上限のため${total}機に抑えられました。`);
else if(pooled>0&&visibleToPlayer(state,'MAN'))logs.push(`満州国軍への航空機供与のうち${pooled}機は飛行場容量のため備蓄へ回されました。`);
return {ok:true,total,deployed,pooled,baseId:base.id};};
const manAddEquip=(unitId,baseIds,key,count)=>{
const cat=global.SolomonGround?.GROUND_WEAPON_TYPES?.[key]?.category;
const unitCat={infantryWeapon:'infantry',artillery:'artillery',antiAir:'antiAir',armor:'armor',logistics:'logistics'}[cat]||null;
const allUnits=(state.bases||[]).flatMap(b=>(b.groundUnits||[]).filter(u=>u&&u.owner==='MAN').map(u=>({u,b})));
// 分割サブユニット（man_jingan_army_armor等）から兵科一致の受け皿を探す。
// 高射砲は対空、装甲車は機甲サブユニットにだけ直接配備し、無ければ備蓄へ。
let found=allUnits.find(({u})=>u.id===unitId&&(!unitCat||u.category===unitCat))
||allUnits.find(({u})=>u.id?.startsWith(`${unitId}_`)&&u.category===unitCat)
||(!['antiAir','armor'].includes(cat)?allUnits.find(({u})=>u.id?.startsWith(`${unitId}_`)):null)
||null;
if(!found){
const base=baseIds.map(bid=>(state.bases||[]).find(b=>b.id===bid&&b.owner==='MAN')).find(Boolean);
if(!base)return false;
found=allUnits.find(({u,b})=>b===base&&u.category===unitCat)||null;
if(!found&&!['antiAir','armor'].includes(cat))found=allUnits.find(({b})=>b===base)||null;
}
const total=Math.max(0,Math.min(count,manCapRoom('ground',key)));
const equipCapOf=(u)=>Math.max(12,Math.min(80,Math.round((u.manpower||0)/200)));
const equipHeldOf=(u)=>Object.values(u.equipment||{}).reduce((a,v)=>a+Math.max(0,v||0),0);
const toUnit=found?Math.max(0,Math.min(total,equipCapOf(found.u)-equipHeldOf(found.u))):0;
const pooled=total-toUnit;
manCommit('ground',key,total);
if(toUnit>0){found.u.equipment=found.u.equipment||{};
found.u.equipment[key]=(found.u.equipment[key]||0)+toUnit;
global.SolomonStrategicStockpile?.recalcEquipmentFill?.(found.u);}
if(pooled>0){const pool=global.SolomonStrategicStockpile?.getFactionStockpile?.(state,'MAN');
if(pool)pool.weapons[key]=(pool.weapons[key]||0)+pooled;}
if(total<count&&visibleToPlayer(state,'MAN'))logs.push(`満州国軍への装備供与は総数上限のため${total}門／両に抑えられました。`);
else if(pooled>0&&visibleToPlayer(state,'MAN'))logs.push(`満州国軍への装備供与のうち${pooled}門／両は兵科一致の受け皿・装備上限のため備蓄へ回されました。`);
return {ok:true,total,toUnit,pooled};};
histSpawn('man_flight1937',ym(1937,2),ym(1940,2),()=>{
if(!manAddAir('hsinking','man_type91_fighter',3))return false;
manAddAir('hsinking','man_type88_light_bomber',3);
if(visibleToPlayer(state,'MAN'))logs.push('満州国軍飛行隊が発足しました（九一式戦闘機3機・八八式軽爆撃機3機を日本から供与、新京駐留。残りは自動供与・生産で補充され、各型の生涯上限は24機です）。');
return true;},'満州国軍飛行隊発足');
histSpawn('man_haiwei1937',ym(1937,1),ym(1940,1),()=>spawnHistShips('MAN','yingkou',[['海威','man_haiwei_dd']],'満州国海上警察隊',{noFallback:true}),'駆逐艦「海威」譲渡');
histSpawn('man_kokumin1940',ym(1940,4),ym(1942,4),()=>{
if(!(state.bases||[]).some(b=>b.id==='hsinking'&&b.owner==='MAN'))return false;
manAddEquip('man_hsinking_guard',['hsinking','mukden'],'man_type88_75mm_aa',24);
manAddEquip('man_mukden_guard',['mukden','hsinking'],'man_type88_75mm_aa',24);
if(visibleToPlayer(state,'MAN'))logs.push('国兵法が公布され、満州国軍の徴兵制が法制化されました。あわせて八八式高射砲が日本から供与されました（入隊は壮丁の約1割にとどまります）。');
return true;},'国兵法・八八式高射砲供与');
histSpawn('man_ki27_1942',ym(1942,9),ym(1944,9),()=>{
if(!manAddAir('mukden','man_ki27',24))return false;
if(visibleToPlayer(state,'MAN'))logs.push('九七式戦闘機が日本から満州国軍へ供与されました（奉天駐留、保有上限40機）。');
return true;},'九七式戦闘機供与');
histSpawn('man_haiwei_return1942',ym(1942,6),ym(1944,6),()=>{
// 停泊艦隊だけでなく撤退艦隊・増援待ち・鹵獲艦隊（所有者が変わった艦隊）も探す
const fleets=[...(state.fleets||[]),...(state.withdrawnFleets||[]),
...(state.pendingReinforcements||[]).map(r=>r?.fleet).filter(Boolean)];
let removed=false;
fleets.forEach(f=>{const i=(f.ships||[]).findIndex(sh=>sh.name==='海威'&&!sh.sunk);
if(i>=0){f.ships.splice(i,1);removed=true;}});
if(removed&&visibleToPlayer(state,'MAN'))logs.push('駆逐艦「海威」が日本海軍へ返還されました。満州国側に駆逐艦はなくなりました。');
return removed;},'駆逐艦「海威」返還（返還できる艦が見つかりませんでした）');
histSpawn('man_tk1943',ym(1943,1),ym(1945,1),()=>{
if(!manAddEquip('man_jingan_army',['mukden','hsinking'],'man_type94_tankette',10))return false;
if(visibleToPlayer(state,'MAN'))logs.push('九四式軽装甲車TKが日本から満州国軍へ供与され、装甲中隊が編成されました（生涯上限10輌）。');
return true;},'九四式軽装甲車TK供与');
histSpawn('man_ki43_1945',ym(1945,1),ym(1945,8),()=>{
if(!manAddAir('mukden','man_ki43',4))return false;
if(visibleToPlayer(state,'MAN'))logs.push('一式戦闘機・隼が日本から満州国軍へ供与されました（わずか数機）。');
return true;},'一式戦闘機・隼供与');
// 仏タイ紛争（1940年10月動員・11月本格化、1941年1月停戦、5月東京協定）
if(at(1940,11)&&!h.timelineDone.franco_thai_war1940){
h.timelineDone.franco_thai_war1940=true;
const frBases=(state.bases||[]).some(b=>b.owner==='FR'&&['saigon','cam_ranh','phnom_penh','hanoi','haiphong','da_nang','qui_nhon','vientiane','luang_prabang','zhanjiang','lang_son','savannakhet'].includes(b.id));
if(frBases&&!isWarPair('JP','TH',state)&&pair(state,'JP','TH').alignment!=='ally'&&!isWarPair('TH','FR',state)){
setPair(state,'TH','FR',{alignment:'hostile',war:true});h.flags.francoThaiWar=true;
spawnHistUnit('th_burapha_army',['khorat','bangkok'],'TH','タイ陸軍 ブーラパー軍（カンボジア方面）',5000,thEq,{forcePartial:true});
spawnHistUnit('th_isan_army',['khorat','bangkok'],'TH','タイ陸軍 イサーン軍（ラオス方面）',4000,thEq,{forcePartial:true});
logs.push('タイが仏領インドシナへ進攻し、仏タイ紛争が始まりました（1940年10月動員）。');}}
if(at(1941,2))once('franco_thai_armistice1941',()=>{
if(h.flags.francoThaiWar){setPair(state,'TH','FR',{alignment:'neutral',war:false});
logs.push('仏タイ紛争が停戦しました（1941年1月28日）。領土割譲は東京協定で確定します。');}});
if(at(1941,5))once('franco_thai_ceasefire1941',()=>{
if(h.flags.francoThaiWar){h.flags.francoThaiWar=false;
logs.push('東京協定により仏タイ紛争が終結しました。タイはカンボジア西部・メコン右岸の割譲を受けました。');}});
// 日泰同盟後の対英宣戦（1942年1月25日。対米は宣戦布告が届かず交戦状態に至らなかった）。
// 同盟成立が遅れた場合は成立後に発火し、1945年8月以降の新規同盟では発火しない。
histSpawn('thai_war_declaration1942',ym(1942,1),ym(1945,8),()=>{
if(pair(state,'JP','TH').alignment!=='ally')return false;
if(!isWarPair('TH','UK',state)){setPair(state,'TH','UK',{alignment:'hostile',war:true});
logs.push(`タイが英国へ宣戦布告しました（${y}年${m}月。史実は1942年1月25日。対米布告はワシントンへ届かず交戦状態には至りませんでした）。`);}
h.flags.thaiWarDeclaration1942=true; return true;});
// パヤップ軍シャン州作戦（1942年5月、1943年末までに同盟・交戦条件が揃わなければ失効）
histSpawn('phayap_shan1942',ym(1942,5),ym(1943,12),()=>{
if(pair(state,'JP','TH').alignment!=='ally'||!isWarPair('JP','UK',state))return false;
return spawnHistUnit('th_phayap_army',['chiang_mai','bangkok'],'TH','タイ陸軍 パヤップ軍（シャン州作戦）',6000,thEq);});
// ピブン失脚と自由タイ運動（1944年7月）、終戦時の同盟解消（1945年8月）
histSpawn('phibun_fall1944',ym(1944,7),ym(1945,8),()=>{
if(pair(state,'JP','TH').alignment!=='ally')return false;
h.flags.phibunFall=true;changeRelation(state,'TH',-20);
logs.push('ピブン政権が倒れ、タイ国内で自由タイ運動が広がりました。日泰関係が冷却化しています。');
return true;});
histSpawn('thai_renunciation1945',ym(1945,8),ym(1946,8),()=>{
const wasAlly=pair(state,'JP','TH').alignment==='ally';
if(!wasAlly&&!h.flags.thaiWarDeclaration1942)return false;
if(h.flags.thaiWarDeclaration1942){setPair(state,'TH','UK',{alignment:'neutral',war:false});
h.flags.thaiWarDeclaration1942=false;}
if(wasAlly)setPair(state,'JP','TH',{alignment:'neutral',access:false});
// 使用権の残留を掃除する（解消後も日本がタイ拠点を使い続けられないように）
(state.bases||[]).filter(b=>b.owner==='TH'&&b.accessOwner==='JP').forEach(b=>{delete b.accessOwner;});
logs.push('タイが日泰同盟の無効と対英平和を宣言しました。');
return true;});
// 紅軍陝北到達（1935年10月）: 延安がCCP根拠地化し紅軍主力が配置される。
// 条件（延安がCN所有）を満たすまで保留し、一度きり消費でCCPが永久不在にならないようにする。
// 日本軍など第三国部隊が同居中は所有移管を保留する（監査修正2026-12-25）。
// 旧セーブで既にCCP化済み・紅軍配置済みの場合は二重配置しない。CN守備隊は近隣（西安）へ後退する。
if (at(1935,10) && !h.timelineDone.red_army_shaanbei1935) {
const yb=(state.bases||[]).find(b=>b.id==='yanan');
const ccpCore=(state.bases||[]).flatMap(b=>b.groundUnits||[]).some(u=>u.id==='ccp_red_army_core');
if (ccpCore || yb?.owner==='CCP') { h.timelineDone.red_army_shaanbei1935=true; }
else if (yb && yb.owner==='CN' && !(yb.groundUnits||[]).some(u=>!u.marching&&(u.manpower||0)>0&&!['CN','CCP'].includes(u.owner))) {
h.timelineDone.red_army_shaanbei1935=true;
const retreat=(state.bases||[]).find(b=>b.id==='xian'&&b.owner==='CN')||(state.bases||[]).find(b=>b.owner==='CN'&&b.id!=='yanan');
const cnUnits=(yb.groundUnits||[]).filter(u=>u.owner==='CN');
if (retreat && cnUnits.length) { retreat.groundUnits=(retreat.groundUnits||[]).concat(cnUnits); logs.push(`延安の国民党軍守備隊は${retreat.short}へ後退しました。`); }
yb.owner='CCP'; yb.name='延安（陝北根拠地）'; yb.airUnits={}; delete yb.airRepairQueue; global.SolomonLogistics?.clearBaseEstimateOnOwnerChange?.(yb);
if(yb.industry){yb.industry.ammoFactory=Math.max(yb.industry.ammoFactory||0,1);yb.industry.militaryFactory=Math.max(yb.industry.militaryFactory||0,1);} // 根拠地の兵工廠
yb.groundUnits=(yb.groundUnits||[]).filter(u=>u.owner!=='CN');
yb.groundUnits.push({id:'ccp_red_army_core',name:'紅軍主力（陝北集結）',owner:'CCP',category:'infantry',manpower:4500,orgPct:90,equipment:{ccp_rifle_set:30,ccp_lmg:8,ccp_hmg:2,ccp_82mm_mortar:6,ccp_pack_horse:24,ccp_cavalry:4},initialGarrison:false});
assignUnitTemplate(yb.groundUnits[yb.groundUnits.length-1],yb);
h.china.guerrillaPressure=Math.max(h.china.guerrillaPressure,12);
logs.push('紅軍が長征を終え陝北へ到達しました。延安周辺が共産党の根拠地となりつつあります（延安入城は1937年1月、陝甘寧辺区の成立は同年9月）。');
}
}
if (at(1936,12)) once('xian_incident1936',()=>{ setPair(state,'CN','CCP',{alignment:'neutral'}); logs.push('西安事件: 張学良・楊虎城が蒋介石を拘束し、内戦停止と抗日統一戦線への転機となりました。'); });
// 1937年1月は根拠地化ではなく増強（西安事件後の集結）として再定義。延安がCCPでない場合は保留する。
// 増強は期限付き（1938年末まで）で、後年に紅軍が湧くことはない。第三国部隊
// 同居中は期限内でも保留する（監査修正2026-12-25）。
if (at(1937,1) && !h.timelineDone.ccp_yanan1937) {
const yb=(state.bases||[]).find(b=>b.id==='yanan');
const core=yb&&(yb.groundUnits||[]).find(u=>u.id==='ccp_red_army_core'&&(u.manpower||0)>0);
const foreignPresent=Boolean(yb&&(yb.groundUnits||[]).some(u=>!u.marching&&(u.manpower||0)>0&&!['CN','CCP'].includes(u.owner)));
if (y>1938) { h.timelineDone.ccp_yanan1937=true; }
else if (!foreignPresent && yb && yb.owner==='CCP' && core) {
h.timelineDone.ccp_yanan1937=true;
core.manpower=Math.max(core.manpower||0,6000); core.name='紅軍主力（八路軍基幹）'; core.orgPct=Math.max(core.orgPct||0,92);
core.equipment={...(core.equipment||{}),ccp_rifle_set:Math.max(core.equipment?.ccp_rifle_set||0,36),ccp_lmg:Math.max(core.equipment?.ccp_lmg||0,12),ccp_hmg:Math.max(core.equipment?.ccp_hmg||0,4),ccp_82mm_mortar:Math.max(core.equipment?.ccp_82mm_mortar||0,8),ccp_pack_horse:Math.max(core.equipment?.ccp_pack_horse||0,30)};
yb.name='延安（陝甘寧辺区）';
logs.push('西安事件を経て紅軍主力が延安へ入城し、陝甘寧辺区の防衛が増強されました。');
} else if (!foreignPresent && yb && yb.owner==='CCP' && !(yb.groundUnits||[]).some(u=>u.owner==='CCP'&&(u.manpower||0)>0)) {
h.timelineDone.ccp_yanan1937=true;
yb.groundUnits=(yb.groundUnits||[]).concat([{id:'ccp_red_army_core',name:'紅軍主力（八路軍基幹）',owner:'CCP',category:'infantry',manpower:6000,orgPct:92,equipment:{ccp_rifle_set:36,ccp_lmg:12,ccp_hmg:4,ccp_82mm_mortar:8,ccp_pack_horse:30,ccp_cavalry:4}}]);
assignUnitTemplate(yb.groundUnits[yb.groundUnits.length-1],yb);
logs.push('紅軍主力が延安へ集結しました。');
}
}
if (at(1937,7)) once('china1937',()=>{ setPair(state,'CN','CCP',{alignment:'united_front'}); setPair(state,'JP','CN',{alignment:'hostile',war:true}); setPair(state,'JP','CCP',{alignment:'hostile',war:true}); setPair(state,'MAN','CN',{alignment:'hostile',war:true}); setPair(state,'MAN','CCP',{alignment:'hostile',war:true}); h.china.guerrillaPressure=Math.max(h.china.guerrillaPressure,35); logs.push('盧溝橋事件を機に日中全面戦争が始まり、国共統一戦線が成立しました。');});
if (at(1939,9)) once('ww2_1939',()=>{ setPair(state,'DE','UK',{alignment:'hostile',war:true}); setPair(state,'DE','FR',{alignment:'hostile',war:true}); setPair(state,'DE','AU',{alignment:'hostile',war:true}); setPair(state,'FR','UK',{alignment:'ally'}); logs.push('【第二次世界大戦勃発】ドイツのポーランド侵攻を受け、英仏が対独宣戦しました。オランダはまだ中立です。'); });
if (at(1940,5)) once('de_nl_1940',()=>{ setPair(state,'DE','NL',{alignment:'hostile',war:true}); logs.push('ドイツ軍がオランダへ侵攻し、独蘭戦争が始まりました（1940年5月）。'); });
if (at(1940,6)) once('it_war_1940',()=>{ ['UK','FR','AU','NL'].forEach((x)=>setPair(state,'IT',x,{alignment:'hostile',war:true})); setPair(state,'FR','UK',{alignment:'neutral'}); logs.push('イタリアが英仏へ宣戦して参戦しました（1940年6月）。'); });
// 1941年12月の共同交戦移行は太平洋戦争の開戦時のみ（下の pacific1941 で処理）。
// 南部仏印進駐を見送った場合は米英蘭豪中を共同交戦にしない。
if (at(1940,6)) { setPair(state,'JP','FR',{alignment:'vichy'});}
if (at(1940,3)) queueDecision(state,'wang_regime',logs);
if (at(1940,9)) { queueDecision(state,'northern_indochina',logs); queueDecision(state,'tripartite',logs);}
if (at(1941,4)) queueDecision(state,'soviet_neutrality',logs);
if (at(1941,6)) h.europe.barbarossa=true;
if (at(1941,7)) queueDecision(state,'southern_indochina',logs);
if (at(1942,6)) queueDecision(state,'thai_burma_railway',logs);
if (at(1941,12)&&!h.pacificWarTransitionDone) { // 開戦が1942年以降にずれても開戦時点で遷移する
(()=>{
const western=WESTERN_POWERS;
const alreadyAtWar=western.some(p=>isWarPair('JP',p,state)||isWarPair('MAN',p,state));
if(!h.flags.southernIndochina&&!alreadyAtWar) return; // 開戦していない年は共同交戦へ移行しない
// 日満は米英蘭豪と交戦（満州を取り残さない）。タイは判断イベント経由のまま自動交戦・同盟にしない。
['JP','MAN'].forEach(x=>western.forEach(p=>setPair(state,x,p,{alignment:'hostile',war:true,access:false})));
// 米英蘭豪＋国共が共同交戦側へ（中共を取り残さない。既存の同盟・統一戦線は上書きしない）
const alliedSide=[...western,'CN','CCP'];
alliedSide.forEach((x,i)=>alliedSide.slice(i+1).forEach((y)=>{
if(isWarPair(x,y,state))return;
const cur=pair(state,x,y).alignment;
if(['ally','united_front','puppet'].includes(cur))return;
setPair(state,x,y,{alignment:'co_belligerent'});
}));
h.pacificWarTransitionDone=true;h.flags.pacificWar=true;
setPair(state,'US','DE',{alignment:'hostile',war:true}); setPair(state,'US','IT',{alignment:'hostile',war:true}); // 独伊の対米宣戦（1941年12月）
queueDecision(state,'thai_access',logs);
logs.push('【太平洋戦争勃発】日満は米英蘭豪と交戦状態に入り、米英蘭豪・国共は共同交戦関係となりました。');
})(); }
if(h.pacificWarTransitionDone)queueDecision(state,'thai_access',logs); // 見送り後の再提示
// ディリ（ポルトガル領ティモール）連合軍進駐: 1941年12月17日の史実進駐を、
// 日本と豪蘭の交戦＋南方進出の条件で発火する。史実の進駐は豪州・蘭印両政府の
// 決定であり、英国との交戦までは要求しない（蘭が欠けても失効しないよう、
// 豪蘭交戦で足りる）。南方進出は南部仏印進駐、仏印・タイ方面の占領／使用権、
// 蘭印・マレー・ボルネオ方面の占領のいずれかで判定する（占領が使用権より
// 発火しにくい逆転を作らない）。足場はクパン（最寄り）が連合側なら優先的に
// 使えるが、ダーウィンのみでも可とし、海空優勢までは要求しない。
// 条件を満たさなければ発火せず、1943年1月で失効する（進駐しない回避経路）。
// 日本進駐は判断イベントにせず、上陸作戦に委ねる。
if(at(1941,12)&&!h.timelineDone.dili_allied_occupation1941){
const dili=(state.bases||[]).find(b=>b.id==='dili');
if(!dili||dili.owner!=='NEUTRAL'||at(1943,1)){h.timelineDone.dili_allied_occupation1941=true;}
else{
const atWarAuNl=['AU','NL'].every(p=>isWarPair('JP',p,state)||isWarPair('MAN',p,state));
const southernIds=['tarakan','balikpapan','menado','makassar','ambon','kupang','batavia','soerabaja','jakarta','semarang','bali','bandung','medan','sabang','bintan','pontianak','banjarmasin','kendari','sorong','manokwari','ternate','morotai','biak','kuching','miri','sandakan','singapore','kuala_lumpur','kota_bharu','penang','ipoh','alor_setar','saigon','cam_ranh','qui_nhon','da_nang','hanoi','haiphong','phnom_penh','vientiane','luang_prabang','bangkok','chiang_mai','khorat','hat_yai','kanchanaburi','songkhla','prachuap','chumphon','pattani','padang','labuan','jesselton','lang_son','savannakhet','meiktila','nakhon_si_thammarat'];
const southernAdvance=Boolean(h.flags.southernIndochina)
||(state.bases||[]).some(b=>southernIds.includes(b.id)&&(['JP','MAN'].includes(b.owner)||b.accessOwner==='JP'||b.accessOwner==='MAN'));
const staging=(state.bases||[]).some(b=>['kupang','darwin'].includes(b.id)&&['AU','NL','UK','US'].includes(b.owner));
// 日本側部隊が既にディリにいる場合は無条件削除せず発火を保留する（1943年1月で失効）
const jpPresent=(dili.groundUnits||[]).some(u=>['JP','MAN'].includes(u.owner)&&(u.manpower||0)>0);
if(atWarAuNl&&southernAdvance&&staging&&!jpPresent){
h.timelineDone.dili_allied_occupation1941=true;h.flags.diliAlliedOccupation=true;
dili.owner='AU';dili.name='ディリ（ポルトガル領ティモール・連合軍進駐）'; delete dili.airRepairQueue; global.SolomonLogistics?.clearBaseEstimateOnOwnerChange?.(dili);
// 1941年シナリオでは飛行場Lv1既設、1935年長期では進駐時にLv1化する（既設整備扱い）
dili.airbaseLv=Math.max(dili.airbaseLv||0,1);dili.portLv=Math.max(dili.portLv||0,1);
global.SolomonStrategicEconomy?.recalculateBaseIndustrialCapacity?.(dili);
delete dili.accessOwner;dili.knownBy={...(dili.knownBy||{}),AU:true,NL:true,JP:true};
// 守備は合計400名目安。既存の豪州部隊があればその分を差し引き、動員備蓄が
// 不足すれば減員編成する（無原資で満額編成しない）。非AU部隊は削除しない。
// initialGarrisonは付けず（false明示）、守備成長で定員が膨張しないようにする。
dili.groundUnits=dili.groundUnits||[];
const existingAu=dili.groundUnits.filter(u=>u.owner==='AU').reduce((a,u)=>a+(u.manpower||0),0);
const need=Math.max(0,400-existingAu);
const mob=h.mobilization?.AU;
const actual=mob?Math.min(need,Math.max(0,mob.manpower||0)):need;
if(mob)mob.manpower=Math.max(0,(mob.manpower||0)-actual);
if(actual>0){
const sparrow=dili.groundUnits.find(u=>u.id==='au_dili_sparrow_force');
if(sparrow){sparrow.manpower=(sparrow.manpower||0)+actual;sparrow.establishment=(sparrow.establishment||0)+actual;sparrow.initialGarrison=false;}
else{
const unit={id:'au_dili_sparrow_force',name:'豪州軍 スパロー・フォース分遣隊（蘭印軍分遣隊含む）',owner:'AU',category:'infantry',manpower:actual,establishment:actual,orgPct:90,equipment:{au_lee_enfield_set:2,au_bren_lmg:2,au_vickers_mmg:1},initialGarrison:false};
assignUnitTemplate(unit,dili);dili.groundUnits.push(unit);}}
logs.push('【ディリ進駐】日本軍の南方進出を受け、豪州・蘭印軍がポルトガル領ティモールのディリへ進駐しました。日本軍に使われれば豪州〜ジャワ間の航空中継を断たれる位置を確保するためです。ポルトガル政府は中立侵犯として抗議しました。');
}}}
REFIT_DECISION_IDS.forEach((id)=>{ const def=DECISIONS[id]; if (at(def.year,def.month) && findRefitTarget(state,def)) queueDecision(state,id,logs); });
if (at(1938,7)) once('us_moral_embargo1938',()=>{ h.flags.usMoralEmbargo1938=true; changeRelation(state,'US',-8); logs.push('米国が道徳禁輸を発動し、航空燃料と工作機械の対日輸出を制限しました。'); });
if (at(1940,6)) once('france_armistice1940',()=>{ // 仏独・仏伊休戦（ヴィシー体制。対英は中立のまま）
['DE','IT'].forEach(p=>{setPair(state,'FR',p,{alignment:'neutral',war:false});setPair(state,p,'FR',{alignment:'neutral',war:false});});
logs.push('フランスがドイツ・イタリアと休戦しました。仏印は本土補給を絶たれ自活を強いられます。');});
if (at(1940,9)) once('us_scrap_embargo1940',()=>{ h.flags.usScrapEmbargo1940=true; changeRelation(state,'US',-15); logs.push('米国が屑鉄の対日輸出を禁止しました。屑鉄輸入はほぼ停止し、工作機械も制限されます。製鉄は国内回収と鉄鉱石への依存が高まります。'); });
if (at(1943,9)) once('italy1943',()=>{setPair(state,'JP','IT',{alignment:'neutral'});['US','UK','AU','SU','FR','NL'].forEach(p=>setPair(state,'IT',p,{alignment:'neutral',war:false}));logs.push('イタリアが連合国と休戦しました（1943年9月）。三国同盟は事実上崩壊しました。');});
if (at(1945,5)) once('germany1945',()=>{setPair(state,'JP','DE',{alignment:'neutral'});['US','UK','AU','SU','FR','NL'].forEach(p=>setPair(state,'DE',p,{alignment:'neutral',war:false}));logs.push('ドイツが無条件降伏しました（1945年5月）。欧州の戦争は終わりました。');});
// ノモンハン限定紛争: 1939年5〜9月は敵対・関係悪化のみで全面戦争にしない（停戦で中立へ戻る）
if (at(1939,5)) once('nomonhan1939',()=>{ setPair(state,'JP','SU',{alignment:'hostile'}); setPair(state,'MAN','SU',{alignment:'hostile'}); changeRelation(state,'SU',-25); logs.push('ノモンハン事件: 満蒙国境で日ソ両軍が衝突しました。全面戦争には至っていません。'); });
if (at(1939,10)) once('nomonhan_ceasefire',()=>{ if(!isWarPair('JP','SU',state)){ setPair(state,'JP','SU',{alignment:'neutral'}); setPair(state,'MAN','SU',{alignment:'neutral'}); changeRelation(state,'SU',10); logs.push('ノモンハン停戦協定が成立し、日ソ関係は中立へ戻りました。'); } });
// 判断5 モンゴル: 陣営追加なし・NEUTRAL拠点のまま、1936年相互援助議定書でソ連の
// 使用権（accessOwner）と駐留増強、1939年ノモンハンで守備増強、1945年ソ連対日参戦時に
// モンゴル軍参加として使用権維持＋守備増強を表す。占領済みなら発火しない。
if (at(1936,3)) once('mongolia_soviet_access1936',()=>{
const ub=(state.bases||[]).find(b=>b.id==='ulaanbaatar');
if(ub&&ub.owner==='NEUTRAL'){ ub.accessOwner='SU'; ub.airbaseLv=Math.max(ub.airbaseLv||0,1);
const gs=(ub.groundUnits||[]).filter(u=>u.owner==='NEUTRAL');
const cur=gs.reduce((a,u)=>a+(u.manpower||0),0);
if(gs.length&&cur<6000){const add=6000-cur;gs[0].manpower=(gs[0].manpower||0)+add;gs[0].establishment=Math.max(gs[0].establishment||0,gs[0].manpower);gs[0].name='モンゴル軍・ソ連軍 ウランバートル駐留部隊';}
h.flags.mongoliaSovietAccess=true;
logs.push('モンゴル人民共和国とソ連が相互援助議定書を結び、ソ連軍がモンゴルへ駐留を開始しました（1936年3月）。ウランバートルはソ連の使用権下に入ります。');}});
if (at(1939,5)) once('mongolia_nomonhan1939',()=>{
const ub=(state.bases||[]).find(b=>b.id==='ulaanbaatar');
if(ub&&ub.owner==='NEUTRAL'){ if(!ub.accessOwner)ub.accessOwner='SU';
const gs=(ub.groundUnits||[]).filter(u=>u.owner==='NEUTRAL');
const cur=gs.reduce((a,u)=>a+(u.manpower||0),0);
if(gs.length&&cur<12000){gs[0].manpower=(gs[0].manpower||0)+(12000-cur);gs[0].establishment=Math.max(gs[0].establishment||0,gs[0].manpower);}
logs.push('ノモンハン方面の戦闘を受け、モンゴル軍とソ連軍が東部国境へ増強されました。');}});
if (at(1945,8)&&!h.timelineDone.mongolia_entry1945) {
const ub=(state.bases||[]).find(b=>b.id==='ulaanbaatar');
if(isWarPair('JP','SU',state)){ h.timelineDone.mongolia_entry1945=true;
if(ub&&ub.owner==='NEUTRAL'){ ub.accessOwner='SU';
const gs=(ub.groundUnits||[]).filter(u=>u.owner==='NEUTRAL');
const cur=gs.reduce((a,u)=>a+(u.manpower||0),0);
if(gs.length&&cur<20000){gs[0].manpower=(gs[0].manpower||0)+(20000-cur);gs[0].establishment=Math.max(gs[0].establishment||0,gs[0].manpower);gs[0].name='モンゴル人民軍・ソ連軍 ウランバートル駐留部隊';}
logs.push('モンゴル人民共和国が対日参戦を宣言し、モンゴル軍がソ連軍とともに満州方面へ進攻を開始しました（1945年8月）。');}}
else if (at(1946,1)) h.timelineDone.mongolia_entry1945=true; }
// 判断7 独モンスーン戦隊（監査修正2026-12-25で史実是正）: 三国同盟成立＋
// ペナンが枢軸側保持で、ドイツUボートが段階到着する。U-178（1943年8月）、
// U-183・U-188・U-532（1943年10月末）、U-168（1943年11月）。性能代理は
// 既存の呂号中型潜水艦級を流用しカタログ追加なし。条件未達は1945年4月まで
// 保留し、独降伏後は派遣せず、残存艦隊は解散する。艦名の存在で二重派遣を
// 防ぐため、旧セーブの旧編成（U-511等）とも重複しない。
// U-511はドイツ艦隊に入れない。1943年7月ペナン寄港→8月呉到着で日本へ
// 譲渡され呂500となった史実どおり、別イベントで日本艦として配置する。
const monsunPenang=()=>{
const tripartiteDone=h.flags.tripartite||h.decisionsDone?.tripartite==='accepted';
if(!tripartiteDone||pair(state,'JP','DE').alignment!=='ally'||isWarPair('JP','DE',state))return null;
const penang=(state.bases||[]).find(b=>b.id==='penang');
const axisHeld=penang&&(['JP','MAN','TH'].includes(penang.owner)||['JP','MAN','TH'].includes(penang.accessOwner));
return axisHeld?penang:null;};
const monsunShipExists=(name)=>(state.fleets||[]).some(f=>(f.ships||[]).some(sh=>sh.name===name));
const spawnMonsunWave=(names)=>{
const penang=monsunPenang(); if(!penang)return false;
const toAdd=names.filter(name=>!monsunShipExists(name));
if(!toAdd.length){h.flags.germanMonsun=true;return true;}
let fleet=(state.fleets||[]).find(f=>f.id==='de_monsun_squadron'&&f.owner==='DE');
if(!fleet){
fleet={id:'de_monsun_squadron',name:'ドイツ海軍 モンスーン戦隊',short:'モンスーン戦隊',owner:'DE',type:'SS',formation:'double_column',lat:penang.lat,lon:penang.lon,strategicZoneId:penang.zoneId,dockedBaseId:'penang',speedMode:'cruise',radioSilence:true,fuel:1200,maxFuel:1200,ammoPct:100,waterPct:100,baseFuelPerHour:10,ecoFuelMultiplier:0.55,maxFuelMultiplier:1.8,ships:[],waypoints:[],collisionIsland:null,subDepth:'surface'};
state.fleets=(state.fleets||[]).concat([fleet]);}
toAdd.forEach(name=>{const sh=global.SolomonShips?.ensureShipState?.({name,classKey:'ro_boat_ss',mods:[]});if(sh)fleet.ships.push(sh);});
if(!fleet.ships.length)return false;
h.flags.germanMonsun=true;
logs.push(`ドイツ海軍モンスーン戦隊のUボート${toAdd.join('・')}がペナンへ到着しました（インド洋作戦のため段階派遣）。`);
return true;};
histSpawn('german_monsun_u178_1943',ym(1943,8),ym(1945,5),()=>spawnMonsunWave(['U-178']));
histSpawn('german_monsun_u183_1943',ym(1943,10),ym(1945,5),()=>spawnMonsunWave(['U-183','U-188','U-532']));
histSpawn('german_monsun_u168_1943',ym(1943,11),ym(1945,5),()=>spawnMonsunWave(['U-168']));
histSpawn('u511_transfer_jp1943',ym(1943,8),ym(1944,8),()=>{
if(monsunShipExists('呂500（旧U-511）')||monsunShipExists('U-511'))return true;
if(!monsunPenang())return false;
const kure=(state.bases||[]).find(b=>b.id==='kure');
if(!kure||kure.owner!=='JP')return false;
const sh=global.SolomonShips?.ensureShipState?.({name:'呂500（旧U-511）',classKey:'ro_boat_ss',mods:[]});
if(!sh)return false;
state.fleets=(state.fleets||[]).concat([{id:'jp_ro500_ex_u511',name:'日本海軍 呂500潜水艦（旧U-511）',short:'呂500',owner:'JP',type:'SS',formation:'double_column',lat:kure.lat,lon:kure.lon,strategicZoneId:kure.zoneId,dockedBaseId:'kure',speedMode:'cruise',radioSilence:true,fuel:1200,maxFuel:1200,ammoPct:100,waterPct:100,baseFuelPerHour:10,ecoFuelMultiplier:0.55,maxFuelMultiplier:1.8,ships:[sh],waypoints:[],collisionIsland:null,subDepth:'surface'}]);
logs.push('ドイツから譲渡されたU-511がペナン寄港を経て呉へ到着し、日本海軍の呂500として就役しました（1943年8月到着）。');
return true;});
// ドイツ降伏（1945年5月）後はモンスーン戦隊を解散する（残存艦は武装解除）
if(at(1945,5)&&!h.flags.germanMonsunDissolved){
const before=(state.fleets||[]).length;
state.fleets=(state.fleets||[]).filter(f=>f.id!=='de_monsun_squadron');
if((state.fleets||[]).length<before){h.flags.germanMonsunDissolved=true;
logs.push('ドイツ降伏を受け、ペナンのモンスーン戦隊は解散し、残存Uボートは武装解除されました。');}}
// 判断13 マガダン・ヤクーツク: 拠点としては置かずオフマップ節点として集約する
// （2026-12-25の北拡張で地図範囲内に入ったが、拠点化はしない）。
// ダリストロイ（コリマ金鉱、1931年設立）の金産出は外貨獲得として、ALSIB空路
// （アラスカ—シベリア航空路、1942年9月輸送開始）は米ソ共同交戦下の航空機・物資
// 輸送として、ソ連の補充供給係数へ小幅に反映する（offmapNorthSupplyFactor）。
// 判断4のシベリア鉄道鉄鋼流入とは別系統で、鉄鋼量そのものは二重計上しない。
if (at(1936,1)) once('dalstroy_gold1936',()=>{ h.flags.dalstroyGold=true;
logs.push('ダリストロイ（コリマ金鉱）の金産出が拡大し、ソ連の外貨獲得を支えています。');});
histSpawn('alsib_route1942',ym(1942,9),ym(1946,1),()=>{
if(y>=1946)return true; // 失効後は開始しない（旧セーブ・年代ジャンプで開始ログを出さない）
const usSuOk=!isWarPair('US','SU',state)&&(pair(state,'US','SU').alignment==='co_belligerent'||pair(state,'US','SU').alignment==='ally'||isWarPair('SU','DE',state));
// アメリカ本土追加（2026-12-25）: ALSIBの引渡し地点フェアバンクス（ラッド飛行場）の
// 米国保持を開始・継続条件に結び直す。沿岸拠点（シトカ等）の保持だけでは空路は
// 成立しないため、従来の沿岸4拠点判定は使わない（二重表現の回避）。
const fairbanksHeld=(state.bases||[]).some(b=>b.id==='fairbanks'&&b.owner==='US');
if(!usSuOk||!fairbanksHeld)return false;
h.flags.alsibRoute=true;
logs.push('ALSIB空路（アラスカ—シベリア航空路）の輸送が始まりました。フェアバンクス（ラッド飛行場）でソ連側へ航空機・物資が引き渡されます。');
return true;});
// アメリカ本土追加（2026-12-25）アラスカ防衛強化: エルメンドルフ飛行場・
// フォート・リチャードソン（1940年）とラッド飛行場（1940年）の開設を、
// 飛行場Lv2化と守備増強で表す。占領済みなら期限まで保留し、動員プールから差し引く。
histSpawn('alaska_defense_anchorage1940',ym(1940,6),ym(1943,1),()=>{
const b=(state.bases||[]).find(x=>x.id==='anchorage');
if(!b||b.owner!=='US')return false;
b.airbaseLv=Math.max(b.airbaseLv||0,2);
return spawnHistUnit('us_alaska_anchorage1940',['anchorage'],'US','米陸軍 アラスカ防衛隊（アンカレッジ）',1500,{});});
histSpawn('alaska_defense_fairbanks1940',ym(1940,6),ym(1943,1),()=>{
const b=(state.bases||[]).find(x=>x.id==='fairbanks');
if(!b||b.owner!=='US')return false;
b.airbaseLv=Math.max(b.airbaseLv||0,2);
return spawnHistUnit('us_alaska_fairbanks1940',['fairbanks'],'US','米陸軍 アラスカ防衛隊（フェアバンクス）',800,{});});
if (at(1937,8)) once('su_china_aid1937',()=>{ changeRelation(state,'SU',5); logs.push('ソ連が国民政府と不可侵条約を結び、軍事援助を開始しました（援助は新疆ルートで届きます）。'); });
if (at(1941,6)) once('barbarossa1941',()=>{ setPair(state,'SU','DE',{alignment:'hostile',war:true}); setPair(state,'SU','IT',{alignment:'hostile',war:true}); setPair(state,'SU','UK',{alignment:'co_belligerent'}); logs.push('【独ソ戦勃発】ドイツ軍がソ連へ侵攻しました。英ソは共同交戦関係となります。'); });
if (at(1941,12)) once('su_us_cobelligerent1941',()=>{ setPair(state,'SU','US',{alignment:'co_belligerent'}); });
// ソ連参戦は太平洋戦争（対米英蘭豪開戦）の帰結としてのみ発生する。平和回避時は
// 1945年8月を過ぎても進攻せず、後から開戦した場合にその時点で再判定する。
if (at(1945,8)&&!h.timelineDone.soviet_entry1945) {
const western=WESTERN_POWERS;
const pacificOpen=h.flags?.pacificWar||h.flags?.southernIndochina||h.pacificWarTransitionDone
||western.some(p=>isWarPair('JP',p,state)||isWarPair('MAN',p,state));
if(pacificOpen&&!isWarPair('JP','SU',state)){
h.timelineDone.soviet_entry1945=true;
setPair(state,'JP','SU',{alignment:'hostile',war:true}); setPair(state,'MAN','SU',{alignment:'hostile',war:true});
changeRelation(state,'SU',-100);
logs.push('ソ連が対日参戦しました。極東軍が満州・朝鮮方面へ進攻を開始します。');
}
}
}
// 海路グラフと補給・封鎖の接続 第1段階（2026-12-22、設計 docs/sea-blockade-supply-2026-12-22.md）
// 物理航行は止めず、抽象補給（前線補給・補充供給）だけに封鎖を効かせる。
// 辺通過率 = 1 − 遮断圧P ÷ (P + 護衛圧E + 2.0)（下限0.05）。
// 拠点到達率 = 補給源から海路・陸路グラフの最大通過率経路の積（下限0.05）。
// 交戦相手がいない陣営は全拠点1.00で現行と完全に同一。派生値のためセーブしない。
const SEA_BLOCKADE_BALANCE={floor:0.05,edgeBase:2.0,nearbyNm:300,fleetNm:250,
riverFleetNm:45,riverNarrowMul:2.0, // 河川封鎖（2026-12-23第2段階2b）: ポリライン45nm以内の最寄り1辺へ狭窄倍率2.0
enemyAirLv:0.35,enemyPortLv:0.12,enemyAirPer:40,enemyAirCap:1.5,enemyMenPer:4000,enemyMenCap:1.2,
allyAirLv:0.18,allyAirPer:60,allyAirCap:1.0,convoyEscort:0.8,
transitEnemyMax:0.35,transitEnemyMin:0.10,transitNeutral:0.6,
sourceHomeland:1.0,sourceMajorPort:0.85,sourceFallback:0.8,
replenishBase:0.45,replenishSens:0.55,isolatedRate:0.35};
const seaBlockadeCache=new WeakMap();
const seaBlockadePeaceCache=new WeakMap(); // 平時満額結果（状態×陣営、拠点数で検証）
const seaBlockadeEdgeHashCache=new WeakMap(); // 辺構成ハッシュ（状態ごとに1回だけ計算）
// 署名の文字列混合係数キャッシュ（軽量化2026-12-29）: mixStr の逐次混合
// sig=sig*31+c（各文字）→sig*31+len は、sig*31^(len+1)+add と数学的に
// 同値（mod 2^32）なため、文字列ごとに {pow,add} を1回だけ求めて再利用する。
// 署名値そのものが従来と完全一致し、キャッシュ判定・結果は不変。
const blockadeMixStrCache=new Map();
function blockadeMixStrCoeff(t){
let coeff=blockadeMixStrCache.get(t);
if(!coeff){
let poly=0;for(let i=0;i<t.length;i++)poly=(Math.imul(poly,31)+t.charCodeAt(i))>>>0;
let pow=31;for(let i=0;i<t.length;i++)pow=Math.imul(pow,31);
coeff={pow,add:(Math.imul(poly,31)+t.length)>>>0};
if(blockadeMixStrCache.size>=8192)blockadeMixStrCache.clear();
blockadeMixStrCache.set(t,coeff);}
return coeff;}
const seaBlockadeEdgeWxCache=new Map(); // 辺天候係数（端点＋評価日＋seedで陣営・呼び出しを跨いで共有）
function blockadeNum(v){const n=Number(v);return Number.isFinite(n)?n:0;}
// 署名・圧力計算で拠点ごとに呼ばれるため、Object.values/filter の
// 中間配列を作らずに集計する（加算順序は従来と同じ）。
function blockadeAirCount(b){const units=b?.airUnits&&typeof b.airUnits==='object'?b.airUnits:null;
if(!units)return 0;let total=0;
for(const k in units)if(Object.hasOwn(units,k))total+=Math.max(0,blockadeNum(units[k]));
return total;}
function blockadeMen(b){const units=Array.isArray(b?.groundUnits)?b.groundUnits:null;
if(!units)return 0;let total=0;
for(let i=0;i<units.length;i++){const u=units[i];
if(u&&!u.marching)total+=Math.max(0,blockadeNum(u.manpower));}
return total;}
function blockadeDistNm(aLat,aLon,bLat,bLon){
const dLat=(blockadeNum(aLat)-blockadeNum(bLat))*60;
let dLon=blockadeNum(aLon)-blockadeNum(bLon);if(dLon>180)dLon-=360;if(dLon<-180)dLon+=360;
return Math.hypot(dLat,dLon*60*Math.cos((blockadeNum(aLat)+blockadeNum(bLat))/2*Math.PI/180));}
function seaSupplyArrival(state,side,opts={}){
const bal=SEA_BLOCKADE_BALANCE;
// 反実仮想（遮断加算の限界価値化）: opts.ownerOverride は {拠点ID: 所有者} の
// 上書きで、状態を書き換えずに目標喪失後の到達率を計算する。通常キャッシュへは
// 読まない・書かないため、通常評価を汚染しない。
const ownerOverride=(opts&&typeof opts.ownerOverride==='object'&&opts.ownerOverride)
?(opts.ownerOverride.baseId?{[opts.ownerOverride.baseId]:opts.ownerOverride.owner}:opts.ownerOverride):null;
const hasOwnerOverride=Boolean(ownerOverride&&Object.keys(ownerOverride).length);
const effOwner=(b)=>hasOwnerOverride&&b&&ownerOverride[b.id]?ownerOverride[b.id]:b?.owner;
// 署名ヒット経路では拠点配列を作らない（有効拠点は走査時に数える）。
// 配列化はキャッシュミスでグラフを構築するときだけ行う。
const rawBases=Array.isArray(state?.bases)?state.bases:[];
let baseCount=0;for(let i=0;i<rawBases.length;i++)if(rawBases[i]&&rawBases[i].id)baseCount++;
const empty={byBase:{},edges:[],side};
if(!state||!side||baseCount<2)return empty;
const enemies=[];for(let i=0;i<FACTIONS.length;i++){const o=FACTIONS[i];
if(o!==side&&isWarPair(side,o,state))enemies.push(o);}
// 平時早期終了（2026-12-24軽量化）: 交戦相手がいなければ封鎖は働かず
// 全拠点満額。署名ハッシュ（全拠点・全艦船・全辺の走査）より前に返し、
// 平時ターンの約4割を占めていた署名計算を避ける。交戦判定は毎回行うため
// 開戦したターンは通常経路へ入り、満額が残ることはない。満額結果は
// 状態×陣営でキャッシュし拠点数と拠点IDハッシュで検証する（軽量化2026-12-29、
// 監査でID置換も検出するよう強化。戦時結果も従来から共有オブジェクトを返して
// おり、呼び出し側は書き換えない前提）。
if(!enemies.length){
let peaceIdHash=0;
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(!b||!b.id)continue;
const coeff=blockadeMixStrCoeff(String(b.id));
peaceIdHash=(Math.imul(peaceIdHash,coeff.pow)+coeff.add)>>>0;}
let peacePerState=seaBlockadePeaceCache.get(state);
if(!peacePerState){peacePerState=new Map();seaBlockadePeaceCache.set(state,peacePerState);}
const peaceCached=peacePerState.get(side);
if(peaceCached&&peaceCached.baseCount===baseCount&&peaceCached.idHash===peaceIdHash)return peaceCached.result;
const byBase={};const seen=new Set();
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];
if(!b||!b.id||seen.has(b.id))continue;seen.add(b.id);
byBase[b.id]={rate:1,path:[b.id],bottleneck:null,sourceId:b.id,approachRate:1,approachCause:''};}
const peaceResult={byBase,edges:[],side};
peacePerState.set(side,{baseCount,idHash:peaceIdHash,result:peaceResult});
return peaceResult;}
const allySet=new Set([side]),enemySet=new Set(enemies);
{const owners=new Set();
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(b&&b.id)owners.add(effOwner(b));}
const fleetList=Array.isArray(state.fleets)?state.fleets:[];
for(let i=0;i<fleetList.length;i++)if(fleetList[i])owners.add(fleetList[i].owner);
for(const o of owners)if(o&&o!==side&&isAlliedPair(o,side,state))allySet.add(o);}
// キャッシュ署名（2026-12-22監査で是正）: ターン・年月だけでは、ターン内の
// 開戦・拠点陥落・艦隊任務変更・定期輸送の新設が翌ターンまで反映されず、
// 平時の満額キャッシュが開戦後も返る欠陥があった。到達率に効く入力
// （交戦・同盟、拠点所有と施設・航空機・守備の概数、洋上艦隊の任務と位置、
// 定期輸送、鉄道状態）を軽量ハッシュ化して署名に含める。補充判定は部隊ごとに
// 呼ばれるため、文字列化せず数値ハッシュで済ませる。
let sigHash=((state.currentTurn||0)*2654435761+(state.eraYear||1935)*100+(state.eraMonth||1))>>>0;
const mix=(n)=>{sigHash=((sigHash*31)+(n|0))>>>0;};
const mixStr=(s)=>{const t=typeof s==='string'?s:String(s||'');
const coeff=blockadeMixStrCoeff(t);
sigHash=(Math.imul(sigHash,coeff.pow)+coeff.add)>>>0;};
for(let i=0;i<enemies.length;i++)mixStr(enemies[i]);
const allySorted=[...allySet].sort();
for(let i=0;i<allySorted.length;i++)mixStr(allySorted[i]);
// 天候第2段階: 補給辺通過率へ荒天を反映するため、天候の評価日とseedも
// 署名へ入れる。評価日は状態の年月を正とし、日はターン日付と年月が
// 一致する場合だけその日、そうでなければ15日（テスト・旧状態の防御）。
// 評価日はターン中日に統一する。ターン処理中は weatherEffectDate（中日）、
// 表示時は次ターンの区間中日（現在日+1日）で見積もる。
const wxEff=state.weatherEffectDate;
const wxDerived=wxEff?null:global.SolomonStrategicWorld?.getStrategicDateInfo?.(state.currentTurn||1,state.strategicTurnDays||3);
const wxEraMismatch=!wxEff&&wxDerived&&((state.eraYear&&state.eraYear!==wxDerived.year)||(state.eraMonth&&state.eraMonth!==wxDerived.month));
const wxMid=(wxEff||wxEraMismatch)?null:new Date(Date.UTC(wxDerived?.year||state.eraYear||1935,(wxDerived?.month||state.eraMonth||1)-1,(wxDerived?.day||15)+Math.floor((state.strategicTurnDays||3)/2)));
const wxYear=wxEff?.year||(wxEraMismatch?state.eraYear:wxMid.getUTCFullYear()),wxMonth=wxEff?.month||(wxEraMismatch?state.eraMonth:(wxMid.getUTCMonth()+1));
const wxDay=wxEff?.day||(wxEraMismatch?15:wxMid.getUTCDate());
const wxSeed=global.SolomonWeather?.normalizeSeed?.(state.weatherSeed)??20261223;
mix(wxYear*372+wxMonth*31+wxDay);
mix(wxSeed);
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(!b||!b.id)continue;
mixStr(effOwner(b));
// 施設Lvは合算すると相殺変更（air2/port0→air1/port4等）で決定的に衝突するため分けて混ぜる（監査2026-12-29）
mix(blockadeNum(b.airbaseLv));mix(blockadeNum(b.portLv));mix(blockadeNum(b.fortLevel));
mix(Math.round(blockadeAirCount(b)/5));mix(Math.round(blockadeMen(b)/500));
mix((b.industry?.militaryFactory||0)>0?1:0);mix(b.riverPort?1:0);
// intelは主因ラベルの既知判定（鮮度5ターン以内）だけに効くため、真偽値だけを
// 署名へ入れる（軽量化2026-12-29。intel記録のたびの全面再計算を避け、鮮度切れで
// 真偽が反転するターンは署名が変わる。軍需工場数も補給源判定は有無だけ）
{const snap=b.intel?.[side];const last=Number(snap?.lastTurn)||0;
const age=global.SolomonLogistics?.intelAgeTurns?global.SolomonLogistics.intelAgeTurns(last,state.currentTurn||1):Infinity;
mix(snap?.everInspected&&last>0&&last<=(state.currentTurn||1)&&age<=5?1:0);}}
// 辺の種別・via・接続も署名に含める（移行再適用や動的変更で古い封鎖結果を返さない）。
// 辺構成は通常不変のため状態ごとに1回だけハッシュ化し、辺数が変わったら再計算する。
{let edgeCount=0,edgeSig=0;
const edgeMixStr=(s)=>{const coeff=blockadeMixStrCoeff(typeof s==='string'?s:String(s||''));
edgeSig=(Math.imul(edgeSig,coeff.pow)+coeff.add)>>>0;};
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(!b||!b.id)continue;
edgeMixStr(b.id);
const routes=b.routes||[],landRoutes=b.landRoutes||[];
edgeCount+=routes.length+landRoutes.length;
// 行き先・陸路名・開通年も検証に含める（監査2026-12-29。従来は種別頭文字等だけで
// 行き先変更を検出できなかった。河川via座標の変更だけは依然検出対象外）
for(let j=0;j<routes.length;j++){const r=routes[j];
edgeMixStr(r.to);
edgeSig=((edgeSig*31)+(r.kind?.charCodeAt(0)||0)+(r.seaSegment?7:0)+(r.riverClass?.charCodeAt(0)||0))>>>0;}
for(let j=0;j<landRoutes.length;j++){const lr=landRoutes[j];
edgeMixStr(lr.to);edgeMixStr(lr.name||'');
edgeSig=((edgeSig*31)+blockadeNum(lr.openedYear))>>>0;}}
const cachedEdge=seaBlockadeEdgeHashCache.get(state);
if(cachedEdge&&cachedEdge.edgeCount===edgeCount&&cachedEdge.baseCount===baseCount&&cachedEdge.edgeSig===edgeSig)mix(cachedEdge.hash);
else{let eh=0;const emix=(n)=>{eh=((eh*31)+(n|0))>>>0;};
const emixStr=(s)=>{const t=typeof s==='string'?s:String(s||'');
for(let i=0;i<t.length;i++)emix(t.charCodeAt(i));emix(t.length);};
for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(!b||!b.id)continue;
emixStr(b.id);
const routes=b.routes||[],landRoutes=b.landRoutes||[];
for(let j=0;j<routes.length;j++){const r=routes[j];
emixStr(r.to);emixStr(r.kind||'sea');emix(r.seaSegment?1:0);emixStr(r.riverClass||'');
const wps=r.waypoints||[];
for(let k=0;k<wps.length;k++){emix(Math.round(blockadeNum(wps[k][0])*10));emix(Math.round(blockadeNum(wps[k][1])*10));}}
// 陸路辺名称は水運辺の識別（河川封鎖の並行適用）に効くため署名に含める
for(let j=0;j<landRoutes.length;j++){const lr=landRoutes[j];
emixStr(lr.to);emix(blockadeNum(lr.openedYear));emixStr(lr.name||'');}}
seaBlockadeEdgeHashCache.set(state,{edgeCount,baseCount,edgeSig,hash:eh});mix(eh);}}
{const fleetList=Array.isArray(state.fleets)?state.fleets:[];
for(let i=0;i<fleetList.length;i++){const f=fleetList[i];if(!f||f.dockedBaseId)continue;
mixStr(f.owner);mixStr(f.mission||'patrol');
// 艦隊intelも潜水艦名指しの真偽値だけに効くため真偽値だけを署名へ入れる
// （推定内訳の変化も拾えるようになる。軽量化2026-12-29）
mix(f.intel?.[side]?.visible&&(f.intel?.[side]?.detailLevel||0)>=2
&&(f.intel?.[side]?.estimatedRoles||'').includes('潜水')?1:0);
// 位置は0.1度刻み（河川封鎖の45nm境界を跨ぐ移動を同ターンで拾うため。
// 旧0.5度刻みでは境界跨ぎが署名に現れず古い到達率を返し得た）
mix(Math.round(blockadeNum(f.lat)*100));mix(Math.round(blockadeNum(f.lon)*100));
const ships=f.ships||[];
for(let j=0;j<ships.length;j++){const sh=ships[j];
if(sh&&!sh.sunk&&!sh.repairJob&&!sh.refitJob)mixStr(sh.classKey);}}}
{const convoys=Array.isArray(state.autoConvoys)?state.autoConvoys:[];
const fleetById=new Map();
const fleetListAll=Array.isArray(state.fleets)?state.fleets:[];
for(let i=0;i<fleetListAll.length;i++)if(fleetListAll[i]?.id)fleetById.set(fleetListAll[i].id,fleetListAll[i]);
for(let i=0;i<convoys.length;i++){const ac=convoys[i];
if(ac&&ac.active&&!ac.suspended){mixStr(ac.owner);mixStr(ac.fromBaseId);mixStr(ac.toBaseId);
const nodes=ac.pathNodeIds||[];
for(let j=0;j<nodes.length;j++)mixStr(nodes[j]);
// 護衛加算は船団艦隊に輸送船が生存しているかで決まるが、停泊中艦隊は艦隊署名から
// 除外されるため、fleetIdと輸送船生存の真偽値をここで混ぜる（監査2026-12-29。
// 停泊中の空襲沈没・切り離しで古い護衛加算が残る欠陥の修正）
mixStr(ac.fleetId||'');
const convoyFleet=fleetById.get(ac.fleetId);
mix(convoyFleet&&(convoyFleet.ships||[]).some(sh=>sh&&!sh.sunk
&&['TP','AO','LSV','APD','AF'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role))?1:0);}}}
{const railways=state.historical?.railways||{};
for(const k in railways)if(Object.hasOwn(railways,k))
mix(Math.round(blockadeNum(railways[k]?.condition??100)/5));}
const sig=sigHash;
let perState=seaBlockadeCache.get(state);
if(!perState){perState=new Map();seaBlockadeCache.set(state,perState);}
const cached=perState.get(side);
if(!hasOwnerOverride&&cached&&cached.sig===sig&&cached.baseCount===baseCount)return cached.result;
const bases=[];for(let i=0;i<rawBases.length;i++){const b=rawBases[i];if(b&&b.id)bases.push(b);}
const byId=new Map();bases.forEach(b=>{if(!byId.has(b.id))byId.set(b.id,b);});
const uniq=[...byId.values()];
const result={byBase:{},edges:[],side};
const finish=()=>{if(!hasOwnerOverride)perState.set(side,{sig,baseCount,result});return result;};
// 交戦相手なし: 封鎖は働かず全拠点満額（平時バランス不変）
if(!enemies.length){uniq.forEach(b=>{result.byBase[b.id]={rate:1,path:[b.id],bottleneck:null,sourceId:b.id,approachRate:1,approachCause:''};});return finish();}
// 辺の構築（海路 routes ＋ 陸路 landRoutes。陸路は大きい方を取る形で同じグラフへ）
const edgeMap=new Map();
const addEdge=(a,b,kind,extra={})=>{
if(!a||!b||a.id===b.id)return;
// 同端点の鉄道と水運（佳木斯—ハルビン、コムソモリスク—ハバロフスク）は
// 別辺として両方残す。畳むと鉄道開通後に水運辺が消え、鉄道損傷時の
// 水運代替も河川封鎖の対象も失われる
const key=[a.id,b.id].sort().join('::')+'|'+kind+(extra.waterRoute?'|water':'');
if(!edgeMap.has(key))edgeMap.set(key,{from:a.id,to:b.id,kind,...extra});};
uniq.forEach(b=>{
(b.routes||[]).forEach(r=>addEdge(b,byId.get(r.to),r.kind||'sea',{via:r.waypoints||[],seaSegment:Boolean(r.seaSegment),riverClass:r.riverClass||null})); // 辺種別 sea/river/ferry（2026-12-22海路データ是正）
(b.landRoutes||[]).forEach(lr=>{
if((lr.openedYear||0)>(state.eraYear||1935))return;
// 水運陸路辺は河川辺と並行する水上輸送のため、河川封鎖の艦隊圧を同じく受ける
addEdge(b,byId.get(lr.to),'land',{railwayId:lr.railwayId||null,name:lr.name||'',waterRoute:/水運|連絡船/.test(lr.name||'')});});});
const edges=[...edgeMap.values()];
// 艦隊圧の事前集計（停泊中は数えない。決戦・回避は遮断に数えない）
const roleW={BB:0.5,CV:0.5,CVL:0.45,CVE:0.35,CA:0.35,CL:0.3,CS:0.25,AV:0.2,DD:0.18,DE:0.16,PB:0.12,APD:0.2,SS:0.3,TP:0.03,AO:0.05,AR:0.05,AS:0.08,AMC:0.15,LSV:0.08};
const fleetPressure=(Array.isArray(state.fleets)?state.fleets:[]).filter(f=>f&&!f.dockedBaseId)
.map(f=>{
const ships=(f.ships||[]).filter(sh=>sh&&!sh.sunk&&!sh.repairJob&&!sh.refitJob);
if(!ships.length)return null;
let strength=0,hasSub=false,hasFast=false;
ships.forEach(sh=>{const role=global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role;
strength+=roleW[role]??0.08;if(role==='SS')hasSub=true;if(role==='APD'||role==='DD')hasFast=true;});
return{owner:f.owner,mission:f.mission||'patrol',lat:blockadeNum(f.lat),lon:blockadeNum(f.lon),
strength:Math.min(2.5,strength),hasSub,hasFast,
intelKnown:Boolean(f.intel?.[side]?.visible&&(f.intel?.[side]?.detailLevel||0)>=2
&&(f.intel?.[side]?.estimatedRoles||'').includes('潜水'))};}).filter(Boolean);
// 主因表示の定性化（真値漏れ4〜6、2026-12-26）: 圧力計算は真値のまま、
// 表示用causeだけを分離する。拠点名は鮮度内（5ターン以内）の偵察記録が
// ある場合だけ、潜水艦の名指しは推定内訳に潜水艦が含まれる場合だけ出す。
const causeBaseKnown=(x)=>{const snap=x?.intel?.[side];const last=Number(snap?.lastTurn)||0;
const age=global.SolomonLogistics?.intelAgeTurns?global.SolomonLogistics.intelAgeTurns(last,state.currentTurn||1):Infinity;
return Boolean(snap?.everInspected&&last>0&&last<=(state.currentTurn||1)&&age<=5);};
const causeAirLabel=(x,suffix)=>causeBaseKnown(x)?`${x.short||x.id}${suffix}`:'敵航空・守備圧（推定）';
const causeFleetLabel=(f)=>f.hasSub&&f.intelKnown?'敵潜水艦・哨戒艦隊（推定）':'敵艦隊圧（推定）';
// 定期輸送の護衛加算は航路の全区間辺へ効かせる（2026-12-23第2段階2c。
// 従来は両端直結辺のみで、上海⇔武漢のような多区間河川航路に効かなかった）。
// pathNodeIds が無い旧セーブは両端直結として扱う。
const convoyEdges=new Set();
(state.autoConvoys||[]).filter(ac=>ac&&ac.active&&!ac.suspended&&(allySet.has(ac.owner)))
.forEach(ac=>{
// 船団が実在し輸送船が生存し、両端が友好な航路だけ護衛加算する
const fleet=(state.fleets||[]).find(f=>f.id===ac.fleetId
&&(f.ships||[]).some(sh=>!sh.sunk&&['TP','AO','LSV','APD','AF'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role)));
const fromB=byId.get(ac.fromBaseId),toB=byId.get(ac.toBaseId);
if(!fleet||!fromB||!toB||!allySet.has(effOwner(fromB))||!allySet.has(effOwner(toB)))return;
const nodes=Array.isArray(ac.pathNodeIds)&&ac.pathNodeIds.length>=2
?ac.pathNodeIds:[ac.fromBaseId,ac.toBaseId];
for(let i=1;i<nodes.length;i++)convoyEdges.add([nodes[i-1],nodes[i]].sort().join('::'));});
// 河川封鎖（2026-12-23第2段階2b）: 純河川辺へ艦隊圧を接続する。
// 艦隊ごとに河川ポリライン（両端拠点＋via）への距離が45nm以内の
// 最寄り1辺だけへ割り当てる（辺中点250nm方式だと1艦隊で長江全区間を
// 封鎖できてしまう）。並行する水運陸路辺（同端点・名称に「水運」）へも
// 同じ圧を適用し、最大通過率経路が水運辺へ迂回して封鎖が無効化される
// のを防ぐ。河川辺と対にならない水運辺（松花江水運 佳木斯—ハルビン）は
// 直線区間を対象に単独で判定する。seaSegment付き河川辺
// （ペカンバル—シンガポール）は現行の洋上艦隊圧のまま対象外。
const riverFleetByEdge=new Map();
{
const waterByPair=new Map();
edges.forEach(e=>{if(e.kind==='land'&&e.waterRoute)waterByPair.set([e.from,e.to].sort().join('::'),e);});
const matchedWater=new Set(),riverTargets=[];
edges.forEach(e=>{
if(e.kind!=='river'||e.seaSegment)return;
const a=byId.get(e.from),b=byId.get(e.to);
const parallel=waterByPair.get([e.from,e.to].sort().join('::'))||null;
if(parallel)matchedWater.add(parallel);
riverTargets.push({edge:e,parallel,pts:[[blockadeNum(a.lat),blockadeNum(a.lon)],
...(e.via||[]).map(w=>[blockadeNum(w[0]),blockadeNum(w[1])]),
[blockadeNum(b.lat),blockadeNum(b.lon)]]});});
waterByPair.forEach(e=>{
if(matchedWater.has(e))return;
const a=byId.get(e.from),b=byId.get(e.to);
riverTargets.push({edge:e,parallel:null,pts:[[blockadeNum(a.lat),blockadeNum(a.lon)],[blockadeNum(b.lat),blockadeNum(b.lon)]]});});
const segDistNm=(f,p,q)=>{
const cosLat=Math.cos(f.lat*Math.PI/180);
const xy=(pt)=>{let dLon=pt[1]-f.lon;if(dLon>180)dLon-=360;if(dLon<-180)dLon+=360;
return[dLon*60*cosLat,(pt[0]-f.lat)*60];};
const [ax,ay]=xy(p),[bx,by]=xy(q);
const dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy;
const t=len2>0?clamp(-(ax*dx+ay*dy)/len2,0,1):0;
return Math.hypot(ax+dx*t,ay+dy*t);};
fleetPressure.forEach(f=>{
if(!enemySet.has(f.owner)&&!allySet.has(f.owner))return;
let best=null,bestD=Infinity;
riverTargets.forEach(t=>{
if(t.pts.every(pt=>Math.abs(pt[0]-f.lat)>6))return; // 緯度差6度超は45nmに入り得ない
let d=Infinity;
for(let i=1;i<t.pts.length;i++)d=Math.min(d,segDistNm(f,t.pts[i-1],t.pts[i]));
if(d<=bal.riverFleetNm&&d<bestD){best=t;bestD=d;}});
if(!best)return;
[best.edge,best.parallel].forEach(e=>{
if(!e)return;
if(!riverFleetByEdge.has(e))riverFleetByEdge.set(e,[]);
riverFleetByEdge.get(e).push(f);});});
}
const airBuckets=new Map();
uniq.filter(b=>(blockadeNum(b.airbaseLv)>0||blockadeAirCount(b)>0)
&&(enemySet.has(effOwner(b))||allySet.has(effOwner(b))))
.forEach(b=>{const k=Math.floor(blockadeNum(b.lat)/5)+':'+Math.floor(((blockadeNum(b.lon)+540)%360)/5);
if(!airBuckets.has(k))airBuckets.set(k,[]);airBuckets.get(k).push(b);});
const nearbyAirBases=(lat,lon)=>{const out=[];
const la=Math.floor(lat/5),lo=Math.floor(((lon+540)%360)/5);
// 高緯度では300nmが経度5度セルを大きく超えるため、緯度に応じて経度方向の探索幅を広げる
const lonSpan=Math.min(6,Math.max(1,Math.ceil(5/Math.max(0.25,Math.cos(lat*Math.PI/180)))));
for(let i=-1;i<=1;i++)for(let j=-lonSpan;j<=lonSpan;j++){
const cell=airBuckets.get((la+i)+':'+(((lo+j)%72+72)%72));if(cell)out.push(...cell);}
return out;};
edges.forEach(e=>{
const a=byId.get(e.from),b=byId.get(e.to);
let P=0,E=0;const causes=[];
// 陸路辺: 鉄道・陸路の損傷に加え、敵航空・守備による遮断圧も受ける
// （2026-12-22監査: 旧実装は敵端点0.25／中立端点0.6／味方0.97の固定値で、
// 中継係数transitOfと二重計上になる一方、味方同士の陸路は隣接敵航空圧を
// 全く受けなかった）。中立端点の係数はtransitOfで一度だけ掛け、味方陸路は
// 距離・区間数では細らせない（圧力なし1.00で海路辺と揃える）。
// 陸路の遮断は復旧・迂回が効くため圧力を0.6倍に抑える。艦隊圧と定期輸送
// 護衛は陸路には効かせないが、水運陸路辺だけは河川辺と並行する水上輸送
// のため河川封鎖の対象にする（2026-12-23第2段階2b）。
const landCond=e.kind==='land'
?(e.railwayId?blockadeNum(state.historical?.railways?.[e.railwayId]?.condition??100):100):null;
const pressureScale=e.kind==='land'?0.6:e.kind==='river'?(e.seaSegment?0.85:0.6):1; // 河川辺は圧力を抑える。海峡区間を含む辺（ペカンバル—シンガポール）は海路寄り
let midLat=(blockadeNum(a.lat)+blockadeNum(b.lat))/2;
let midLon=(blockadeNum(a.lon)+blockadeNum(b.lon))/2;
if(Math.abs(blockadeNum(a.lon)-blockadeNum(b.lon))>180)midLon+=midLon<0?180:-180;
// 河川辺は直線中点が陸上に出るため、河川ポリラインの中点で近傍圧力を測る
if(e.kind==='river'&&Array.isArray(e.via)&&e.via.length){const m=e.via[Math.floor(e.via.length/2)];midLat=blockadeNum(m[0]);midLon=blockadeNum(m[1]);}
[a,b].forEach(x=>{
if(enemySet.has(effOwner(x))){
const p=bal.enemyAirLv*blockadeNum(x.airbaseLv)+bal.enemyPortLv*blockadeNum(x.portLv)
+Math.min(bal.enemyAirCap,blockadeAirCount(x)/bal.enemyAirPer)
+Math.min(bal.enemyMenCap,blockadeMen(x)/bal.enemyMenPer)
+0.3*blockadeNum(x.fortLevel);
if(p>0.05){P+=p;causes.push([p,causeAirLabel(x,'の敵航空・守備')]);}
}else if(allySet.has(effOwner(x))){
E+=bal.allyAirLv*blockadeNum(x.airbaseLv)+Math.min(bal.allyAirCap,blockadeAirCount(x)/bal.allyAirPer);}});
nearbyAirBases(midLat,midLon).forEach(x=>{
if(x.id===a.id||x.id===b.id)return;
const d=blockadeDistNm(midLat,midLon,x.lat,x.lon);
if(d>=bal.nearbyNm)return;
const fade=1-d/bal.nearbyNm;
if(enemySet.has(effOwner(x))){
const p=(0.25*blockadeNum(x.airbaseLv)+Math.min(1,blockadeAirCount(x)/50))*fade;
if(p>0.05){P+=p;causes.push([p,causeBaseKnown(x)?`${x.short||x.id}からの敵航空圧`:'敵航空圧（推定）']);}
}else if(allySet.has(effOwner(x))){
E+=(0.12*blockadeNum(x.airbaseLv)+Math.min(0.7,blockadeAirCount(x)/80))*fade;}});
if(e.kind==='sea'||e.kind==='ferry'||e.seaSegment)fleetPressure.forEach(f=>{ // 洋上艦隊圧は辺中点250nm。純河川辺は下の河川封鎖で別に扱う
if(Math.abs(blockadeNum(f.lat)-midLat)>5)return;
const d=blockadeDistNm(midLat,midLon,f.lat,f.lon);
if(d>=bal.fleetNm)return;
const fade=1-d/bal.fleetNm;
if(enemySet.has(f.owner)){
// 回避・輸送任務の敵艦隊は遮断圧に数えない（輸送船団そのものは封鎖戦力ではない）
if(f.mission==='avoid'||f.mission==='transport')return;
const mul=f.mission==='decisive'?0.5:1;
const p=f.strength*mul*fade;
if(p>0.03){P+=p;causes.push([p,causeFleetLabel(f)]);}
}else if(allySet.has(f.owner)){
if(f.mission==='escort'||f.mission==='patrol'||f.mission==='asw')E+=f.strength*fade+(f.hasFast&&f.mission==='escort'?0.3*fade:0);}});
// 河川封鎖: 最寄り1辺へ割り当てられた艦隊だけが効く。河川は狭窄で
// 回避不能なため狭窄倍率2.0を掛け、圧力係数0.6倍の内側に入れる
// （PB×4で通過率0.776、CL+DD×2で0.716）。結氷期（アムール水系
// 11〜4月）は河川航行自体が止まるため艦隊圧はゼロ（敵・味方とも）。
// 結氷判定は緯度閾値を下げず、水系名でも判定する（松花江水運は中点緯度約46.3で
// 47度未満のため対象外だった。青函・稚泊など海峡連絡船は名称に該当せず凍らない）
const frozenSeason=[11,12,1,2,3,4].includes(state.eraMonth||1)
&&(midLat>=47||/松花江|アムール/.test(e.name||''));
const riverFleets=riverFleetByEdge.get(e);
if(riverFleets&&!frozenSeason)riverFleets.forEach(f=>{
if(enemySet.has(f.owner)){
if(f.mission==='avoid'||f.mission==='transport')return;
const p=f.strength*(f.mission==='decisive'?0.5:1)*bal.riverNarrowMul;
if(p>0.03){P+=p;causes.push([p,'敵河川艦隊圧（推定）']);}
}else if(allySet.has(f.owner)){
if(f.mission==='escort'||f.mission==='patrol'||f.mission==='asw')
E+=(f.strength+(f.hasFast&&f.mission==='escort'?0.3:0))*bal.riverNarrowMul;}});
// 定期輸送の護衛加算は河川辺と並行水運辺へも拡張する（2cの河川港宛先で効く）
if((e.kind==='sea'||e.kind==='ferry'||e.seaSegment||e.kind==='river'||e.waterRoute)
&&convoyEdges.has([e.from,e.to].sort().join('::')))E+=bal.convoyEscort;
P*=pressureScale;E*=pressureScale;
e.P=P;e.E=E;
const pressurePass=P<=0?1:clamp(1-P/(P+E+bal.edgeBase),bal.floor,1);
e.pass=landCond===null?pressurePass:clamp(clamp(landCond/100,0.1,1)*pressurePass,bal.floor,1);
// アムール・松花江水系は結氷期（11月〜4月）航行不可に近く、河川辺の通過率を大きく落とす
const frozen=(e.kind==='river'||e.waterRoute)&&frozenSeason;
if(frozen)e.pass=clamp(e.pass*0.4,bal.floor,1);
// 天候第2段階: 海路・河川・短距離航路・水運辺の通過率へ辺中点の荒天を
// 掛ける（陸路辺は対象外）。封鎖・結氷と重なっても下限0.05を割らない。
// 主因は個別ストーム名を出さず「荒天による航行遅延」とだけ表示する。
// 長い辺は1/4・1/2・3/4地点で標本化し、短い辺の積算で罰が膨らまないよう
// 辺長で効きを弱める（同一台風圏の短辺を何本通っても35%級を超えにくくする）。
let wxFactor=1;
if(e.kind!=='land'||e.waterRoute){
// 辺天候係数は端点座標＋評価日＋seedだけで決まるため、陣営・呼び出しを
// 跨いで共有キャッシュする（2026-12-24軽量化。標本3点・辺長係数は従来どおり）。
// 天候モジュール未読込時の係数1は保持しない（読込後に古い満額を返さない）。
const aLat=blockadeNum(a.lat),aLon=blockadeNum(a.lon),bLat=blockadeNum(b.lat),bLon=blockadeNum(b.lon);
const wxKey=aLat+','+aLon+','+bLat+','+bLon+'|'+wxYear+'-'+wxMonth+'-'+wxDay+'|'+wxSeed;
const wxCached=seaBlockadeEdgeWxCache.get(wxKey);
if(wxCached!==undefined)wxFactor=wxCached;
else{
let wxMul=1;
for(let ti=0;ti<3;ti++){const t=ti===0?0.25:ti===1?0.5:0.75;
let sLon=aLon+(bLon-aLon)*t;
if(Math.abs(aLon-bLon)>180)sLon+=sLon<-180?360:sLon>180?-360:0;
const m=clamp(global.SolomonWeather?.getWeatherAt?.(
aLat+(bLat-aLat)*t,sLon,wxMonth,wxDay,wxYear,{seed:wxSeed})?.supplyMul??1,0.65,1);
wxMul=Math.min(wxMul,m);}
const edgeNm=blockadeDistNm(a.lat,a.lon,b.lat,b.lon);
const lenK=clamp(edgeNm/700,0.25,1);
wxFactor=1-(1-wxMul)*lenK;
if(typeof global.SolomonWeather?.getWeatherAt==='function'){
global.SolomonConstants.trimCache(seaBlockadeEdgeWxCache,20000); // 上限では全消去せず間引く
seaBlockadeEdgeWxCache.set(wxKey,wxFactor);}}}
const passBeforeWx=e.pass;
if(wxFactor<1)e.pass=clamp(e.pass*wxFactor,bal.floor,1);
causes.sort((x,y)=>y[0]-x[0]);
e.cause=frozen?(/松花江/.test(e.name||'')?'松花江の結氷期':'アムール水系の結氷期')
:(wxFactor<0.98&&wxFactor<=passBeforeWx)?'荒天による航行遅延'
:causes.length?causes[0][1]:(landCond!==null&&landCond<100?'鉄道・陸路の損傷':'');});
result.edges=edges.filter(e=>e.kind!=='land'||e.waterRoute)
.map(e=>({from:e.from,to:e.to,kind:e.kind,waterRoute:Boolean(e.waterRoute),pass:e.pass,cause:e.cause})); // 敵圧の正確値P/Eは返さない（情報公開範囲）
// 港接近率（2026-12-24封鎖第2段階）: 輸入船がその港へ入れる度合い。
// 到達率は自軍大港湾が補給源（0.85〜1.0）化するため輸入港の封鎖を
// 表せない。接続する最良の海路・短距離航路辺の通過率と、港近傍の
// 敵航空・守備・哨戒圧への直接接近率（辺と同じ式）の幾何平均を取る。
// 河川辺・陸路は輸入船の接近経路ではないため数えない。
const approachById=new Map();
{
const bestSea=new Map();
edges.forEach(e=>{
if(!(e.kind==='sea'||e.kind==='ferry'||e.seaSegment))return;
[e.from,e.to].forEach(id=>{
const cur=bestSea.get(id);
if(!cur||e.pass>cur.pass)bestSea.set(id,{pass:e.pass,cause:e.cause||''});});});
// 近傍圧力の探索用バケット（敵圧は航空基地以外（港・守備・要塞）も数えるため全拠点）
const pressureBuckets=new Map();
uniq.forEach(b=>{const k=Math.floor(blockadeNum(b.lat)/5)+':'+Math.floor(((blockadeNum(b.lon)+540)%360)/5);
if(!pressureBuckets.has(k))pressureBuckets.set(k,[]);pressureBuckets.get(k).push(b);});
const nearbyBases=(lat,lon)=>{const out=[];
const la=Math.floor(lat/5),lo=Math.floor(((lon+540)%360)/5);
const lonSpan=Math.min(6,Math.max(1,Math.ceil(5/Math.max(0.25,Math.cos(lat*Math.PI/180)))));
for(let i=-1;i<=1;i++)for(let j=-lonSpan;j<=lonSpan;j++){
const cell=pressureBuckets.get((la+i)+':'+(((lo+j)%72+72)%72));if(cell)out.push(...cell);}
return out;};
uniq.forEach(b=>{
if(blockadeNum(b.portLv)<=0)return;
let P=0,E=0,topCause='',topP=0;
const bLat=blockadeNum(b.lat),bLon=blockadeNum(b.lon);
nearbyBases(bLat,bLon).forEach(x=>{
const d=blockadeDistNm(bLat,bLon,x.lat,x.lon);
if(d>=bal.nearbyNm)return;
const fade=1-d/bal.nearbyNm;
if(enemySet.has(effOwner(x))){
const p=(bal.enemyAirLv*blockadeNum(x.airbaseLv)+bal.enemyPortLv*blockadeNum(x.portLv)
+Math.min(bal.enemyAirCap,blockadeAirCount(x)/bal.enemyAirPer)
+Math.min(bal.enemyMenCap,blockadeMen(x)/bal.enemyMenPer)
+0.3*blockadeNum(x.fortLevel))*fade;
if(p>0.03){P+=p;if(p>topP){topP=p;topCause=causeBaseKnown(x)?`${x.short||x.id}からの敵航空・守備圧`:'敵航空・守備圧（推定）';}}
}else if(allySet.has(effOwner(x))||effOwner(x)===effOwner(b)){
E+=(bal.allyAirLv*blockadeNum(x.airbaseLv)
+Math.min(bal.allyAirCap,blockadeAirCount(x)/bal.allyAirPer))*fade;}});
fleetPressure.forEach(f=>{
if(Math.abs(f.lat-bLat)>5)return;
const d=blockadeDistNm(bLat,bLon,f.lat,f.lon);
if(d>=bal.fleetNm)return;
const fade=1-d/bal.fleetNm;
if(enemySet.has(f.owner)){
if(f.mission==='avoid'||f.mission==='transport')return;
const p=f.strength*(f.mission==='decisive'?0.5:1)*fade;
if(p>0.03){P+=p;if(p>topP){topP=p;topCause=causeFleetLabel(f);}}
}else if(allySet.has(f.owner)||f.owner===effOwner(b)){
if(f.mission==='escort'||f.mission==='patrol'||f.mission==='asw')
E+=(f.strength+(f.hasFast&&f.mission==='escort'?0.3:0))*fade;}});
const direct=P<=0?1:clamp(1-P/(P+E+bal.edgeBase),bal.floor,1);
const sea=bestSea.get(b.id);
const rate=clamp(Math.sqrt(direct*(sea?sea.pass:direct)),bal.floor,1);
approachById.set(b.id,{rate,
cause:rate>=0.99?'':(sea&&sea.pass<direct&&sea.cause)?sea.cause:topCause});});
}
// 補給源: 本土港=1.0、大港湾（tier1〜2・港Lv3以上）=0.85。無ければ自軍最大港を0.8で代用
const adj=new Map(uniq.map(b=>[b.id,[]]));
edges.forEach(e=>{adj.get(e.from)?.push(e);adj.get(e.to)?.push(e);});
const dist=new Map(),prev=new Map();
const seed=(b,strength)=>{if(strength>(dist.get(b.id)||0)){dist.set(b.id,strength);
prev.set(b.id,{from:null,sourceId:b.id,bottleneck:null});}};
uniq.forEach(b=>{
if(!allySet.has(effOwner(b)))return;
const homeland=global.SolomonStrategicWorld?.isHomelandBase?.(b,effOwner(b));
if(homeland&&(blockadeNum(b.portLv)>=2||(b.landRoutes||[]).length))seed(b,bal.sourceHomeland);
else if((b.tier||2)<=2&&blockadeNum(b.portLv)>=3&&!b.riverPort)seed(b,bal.sourceMajorPort);
else if(homeland&&(b.industry?.militaryFactory||0)>0)seed(b,bal.sourceHomeland);});
if(!dist.size){
const own=uniq.filter(b=>effOwner(b)===side&&(adj.get(b.id)||[]).length)
.sort((x,y)=>blockadeNum(y.portLv)-blockadeNum(x.portLv));
if(own.length)seed(own[0],bal.sourceFallback);}
const transitOf=(b)=>{
if(!b||allySet.has(effOwner(b)))return 1;
if(enemySet.has(effOwner(b)))return clamp(bal.transitEnemyMax
-0.05*blockadeNum(b.airbaseLv)-0.03*blockadeNum(b.portLv)
-Math.min(0.1,blockadeMen(b)/10000),bal.transitEnemyMin,bal.transitEnemyMax);
return bal.transitNeutral;};
// 最大通過率経路（積の最大化、二分ヒープ）
const idxOf=new Map(uniq.map((b,i)=>[b.id,i]));
const distArr=new Float64Array(uniq.length);
dist.forEach((v,id)=>{distArr[idxOf.get(id)]=v;});
const heap=[];dist.forEach((v,id)=>heap.push([v,idxOf.get(id)]));
const heapPush=(item)=>{heap.push(item);let i=heap.length-1;
while(i>0){const par=(i-1)>>1;if(heap[par][0]>=heap[i][0])break;
[heap[par],heap[i]]=[heap[i],heap[par]];i=par;}};
const heapPop=()=>{const top=heap[0],last=heap.pop();
if(heap.length){heap[0]=last;let i=0;for(;;){let l=i*2+1,r=l+1,m=i;
if(l<heap.length&&heap[l][0]>heap[m][0])m=l;
if(r<heap.length&&heap[r][0]>heap[m][0])m=r;
if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}
return top;};
const settled=new Uint8Array(uniq.length);
while(heap.length){
const [best,ui]=heapPop();
if(settled[ui]||best<distArr[ui]-1e-12)continue;
settled[ui]=1;
const u=uniq[ui].id,ub=uniq[ui];
(adj.get(u)||[]).forEach(e=>{
const v=e.from===u?e.to:e.from,vi=idxOf.get(v);
if(settled[vi])return;
// 海路で敵拠点を中継する場合、敵航空・守備の圧力は前後の辺通過率に
// 既に含まれているため中継係数を重ねない（2026-12-22監査: 二重計上で
// コロンバンガラ型の孤立が下限に張り付き、護衛艦隊を置いても到達率が
// 回復しない＝鼠輸送の抽象化が効かなかった）。陸路の敵支配下中継と
// 中立中継は係数を掛ける（中立は辺圧力に含まれていない）。
const leave=prev.get(u)?.from===null?1
:(e.kind!=='land'&&enemySet.has(effOwner(ub)))?1:transitOf(ub);
const cand=best*leave*e.pass;
if(cand>distArr[vi]){
const bottleneckFactor=Math.min(leave,e.pass);
const prevBottleneck=prev.get(u)?.bottleneck||null;
distArr[vi]=cand;dist.set(v,cand);heapPush([cand,vi]);
prev.set(v,{from:u,sourceId:prev.get(u)?.sourceId||u,
bottleneck:(prevBottleneck&&prevBottleneck.factor<=bottleneckFactor)?prevBottleneck
:{factor:bottleneckFactor,from:u,to:v,kind:e.kind,
cause:leave<e.pass?(enemySet.has(effOwner(ub))?'敵支配下の中継（推定）':`${ub.short||u}（中立国）の中継`):e.cause||''}});}});}
uniq.forEach(b=>{
const d=dist.get(b.id);
const hasGraph=(adj.get(b.id)||[]).length>0;
// グラフ外（合成状態・接続なし）は情報なしとして満額にし、既存経路を壊さない
const approach=approachById.get(b.id);
if(!hasGraph||!dist.size){result.byBase[b.id]={rate:1,path:[b.id],bottleneck:null,sourceId:b.id,
approachRate:approach?approach.rate:1,approachCause:approach?approach.cause:''};return;}
const path=[];let cur=b.id,guard=0;
while(cur&&guard++<400){path.unshift(cur);cur=prev.get(cur)?.from;}
result.byBase[b.id]={rate:clamp(d||0,bal.floor,1),path,
bottleneck:prev.get(b.id)?.bottleneck||null,sourceId:prev.get(b.id)?.sourceId||null,
approachRate:approach?approach.rate:1,approachCause:approach?approach.cause:''};});
return finish();
}
function supplyArrivalRate(state,side,baseId){
if(!baseId)return 1;
return seaSupplyArrival(state,side).byBase[baseId]?.rate??1;}
// 輸入港への接近率（封鎖第2段階）。自軍・同盟港の表示と輸入計算用。
// 敵港の正確値をUIへ出す用途には使わない（中国輸入は推定帯表示のみ）。
function portApproachInfo(state,side,baseId){
if(!baseId)return{rate:1,cause:''};
const info=seaSupplyArrival(state,side).byBase[baseId];
return{rate:info?.approachRate??1,cause:info?.approachCause||''};}
function portApproachRate(state,side,baseId){return portApproachInfo(state,side,baseId).rate;}
// 前線補給の配分先計画（2026-12-20 小拠点・前線補給バランス）
// 旧方式は弾薬の絶対量が少ない順に上位6件へ均等割りしていたため、初期弾薬の
// 少ない港1・tier3小拠点（無守備・無航空を含む）が無条件に最優先され、
// 交戦中の大拠点が選外になる逆転と、上限で切り捨てられた分の蒸発が起きた。
// 新方式: 需要（交戦・守備・航空機・工事）のある拠点だけを対象に、目標在庫への
// 不足量で重み付けし、港の揚陸能力で1ターン上限を掛けて反復再配分する。
// 総量式（船腹×配分×効率）は国別難度そのものなので変えない。
const FRONTLINE_SUPPLY_BALANCE={maxTargets:8,throughputBase:30,throughputPerPortLv:35,
ammoTargetFloor:240,ammoTargetCapRatio:0.30,ammoPerMan:0.06,ammoPerAircraft:8,battleAmmoMul:1.6,
foodTargetFloor:300,foodTargetCapRatio:0.35,foodPerMan:0.05,battleFoodMul:1.4,battleWeightMul:3,constructionMen:500,
// 航空機修理部品（2026-12-27 部品供給監査）: 飛行場Lv2以上／部品待ちキューの
// ある拠点へ目標在庫（アルミ60・鉄鋼40）まで小口配分する。プールは弾薬・
// 糧食プールに対する割合で、1拠点1ターンの上限も小さく抑えて船腹を圧迫しない。
partsTargetAluminum:60,partsTargetIron:40,partsPoolShareAluminum:0.10,partsPoolShareIron:0.05,
partsThroughputAluminum:8,partsThroughputIron:5,partsMaxTargets:8};
function frontlineSupplyPlan(state,side,totalSupply){
const bal=FRONTLINE_SUPPLY_BALANCE;
// プール・揚陸上限は品目別（弾薬・糧食それぞれに totalSupply まで）。
// 従来方式も品目別であり、合計へ変えると前線補給が半減するため仕様として固定する。
const poolNum=Number(totalSupply);
const pool=Number.isFinite(poolNum)?Math.max(0,Math.floor(poolNum)):0;
if(!state||pool<=0)return[];
const queue=Array.isArray(state.facilityQueue)?state.facilityQueue:[];
const constructionBases=new Set(queue
.filter(q=>q&&(q.kind==='baseExpansion'||q.kind==='facility')&&(!q.owner||q.owner===side)).map(q=>q.baseId));
const seenBaseIds=new Set();
// 前線補給と定期輸送の二重取り防止の厳密化（2026-12-23判断待ち）:
// ターン処理は前線補給（processShipping）が定期輸送の到着より先に
// 走るため、同じ不足を両方が埋めると目標在庫を超えて二重に届く。
// 今ターン到着する物理輸送（定期船団の到着圏内積載・陸路輸送の
// 到着予定貨物）の弾薬・糧食を不足分から差し引く。河川港受入上限
// ×0.6は桟橋処理の上限として残すが、二重防止はこの差し引きが担う。
const inboundByBase=new Map();
const addInbound=(baseId,cargo)=>{
if(!baseId||!cargo)return;
const cur=inboundByBase.get(baseId)||{ammo:0,food:0,aluminum:0,iron:0};
['ammo','food','aluminum','iron'].forEach(k=>{const v=Number(cargo[k]);if(Number.isFinite(v)&&v>0)cur[k]+=v;});
inboundByBase.set(baseId,cur);};
const logiApi=global.SolomonLogistics;
(Array.isArray(state.autoConvoys)?state.autoConvoys:[]).forEach(ac=>{
if(!ac||(!ac.active&&!ac.suspended))return;
const fleet=(state.fleets||[]).find(f=>f.id===ac.fleetId);
if(!fleet||fleet.owner!==side)return;
const targetId=ac.phase==='return'?ac.fromBaseId:ac.toBaseId;
const target=(state.bases||[]).find(b=>b.id===targetId);
if(!target)return;
// 到着判定は定期輸送側と同じ28nm圏（出港直後の積載中は数えない）
const dist=logiApi?.calcNauticalMiles?logiApi.calcNauticalMiles(fleet.lat,fleet.lon,target.lat,target.lon):Infinity;
if(dist<=28&&(ac.departedTurn??-1)<(state.currentTurn||1))addInbound(targetId,fleet.cargoLoad);});
(Array.isArray(state.landConvoys)?state.landConvoys:[]).forEach(lc=>{
if(!lc||lc.owner!==side||!lc.inTransitCargo)return;
if((lc.etaTurns||0)<=1)addInbound(lc.toBaseId,lc.inTransitCargo);});
// 河川港も配分先に含める（2026-12-23 河川港第3段階3cで点検）。
// 旧実装は !b.riverPort で一律除外していたが、補給到達率（seaSupplyArrival）
// は河川辺・結氷期・河川封鎖まで含めて計算しており、封鎖ログも河川区間を
// 前提にしている。除外は意図的な仕様ではなく、武漢など河川港の前線が
// 抽象前線補給を受けられない穴だった。受入上限だけ河川港は0.6倍に絞る
// （桟橋処理が海港より小さい。定期輸送・陸路配分との二重取り防止も兼ねる）。
const candidates=(Array.isArray(state.bases)?state.bases:[]).filter(b=>{
if(!b||b.owner!==side||b.isPort===false)return false;
const portLv=Number.isFinite(Number(b.portLv))?Math.floor(Number(b.portLv)):0;
if(portLv<1||seenBaseIds.has(b.id))return false;
seenBaseIds.add(b.id);return true;})
.map(b=>{
const portLv=Math.min(5,Math.max(1,Math.floor(Number(b.portLv))));
const battle=b.groundBattle?.active===true||b.groundBattle?.active===1;
const tier=Number.isFinite(Number(b.tier))&&b.tier!==null&&b.tier!==''?Number(b.tier):3;
if(!battle&&tier<2)return null; // tier1は交戦中のみ（従来意図を維持）
const men=(Array.isArray(b.groundUnits)?b.groundUnits:[])
.filter(u=>u&&!u.marching&&(u.owner===side||b.accessOwner===u.owner||isAlliedPair(u.owner,side,state)))
.reduce((a,u)=>a+Math.max(0,Number.isFinite(Number(u.manpower))?Number(u.manpower):0),0);
const aircraft=Object.values(b.airUnits&&typeof b.airUnits==='object'?b.airUnits:{})
.reduce((a,v)=>a+Math.max(0,Number.isFinite(Number(v))?Number(v):0),0);
const construction=constructionBases.has(b.id);
if(!battle&&men<=0&&aircraft<=0&&!construction)return null; // 無人・無航空・非交戦・無工事は需要なし
const demandMen=men+(construction?bal.constructionMen:0);
// 備蓄上限が欠落・壊れている場合は正本式で補う（適用側 addToBaseMax と読み方を揃える）
const canonical=global.SolomonStrategicWorld?.buildMaxStockOf
?global.SolomonStrategicWorld.buildMaxStockOf(b.industry||{},portLv,Number.isFinite(Number(b.airbaseLv))?Math.min(5,Math.max(0,Math.floor(Number(b.airbaseLv)))):0,b.isDockyard):{};
const capOf=(key)=>{const v=Number(b.maxStock?.[key]);return Number.isFinite(v)?Math.max(0,v):Math.max(0,Number(canonical?.[key])||0);};
const maxAmmo=capOf('ammo'),maxFood=capOf('food');
const stockOf=(key)=>{const v=Number(b[key]);return Number.isFinite(v)?Math.max(0,v):0;};
const targetAmmo=Math.round(Math.min(maxAmmo,Math.max(bal.ammoTargetFloor,demandMen*bal.ammoPerMan+aircraft*bal.ammoPerAircraft,maxAmmo*bal.ammoTargetCapRatio)*(battle?bal.battleAmmoMul:1)));
const targetFood=Math.round(Math.min(maxFood,Math.max(bal.foodTargetFloor,demandMen*bal.foodPerMan,maxFood*bal.foodTargetCapRatio)*(battle?bal.battleFoodMul:1)));
const inbound=inboundByBase.get(b.id)||{ammo:0,food:0,aluminum:0,iron:0};
const deficitAmmo=Math.max(0,targetAmmo-stockOf('ammo')-inbound.ammo);
const deficitFood=Math.max(0,targetFood-stockOf('food')-inbound.food);
if(deficitAmmo<=0&&deficitFood<=0)return null;
const throughput=Math.round((bal.throughputBase+bal.throughputPerPortLv*portLv)*(b.riverPort?0.6:1));
const weight=(deficitAmmo+deficitFood)*(battle?bal.battleWeightMul:1);
if(![targetAmmo,targetFood,deficitAmmo,deficitFood,weight].every(Number.isFinite))return null; // 異常値拠点は配分から外し正常拠点のプールを蒸発させない
return{base:b,battle,men,aircraft,construction,targetAmmo,targetFood,deficitAmmo,deficitFood,throughput,weight,ammo:0,food:0,aluminum:0,iron:0};
}).filter(Boolean).sort((a,b)=>(b.weight-a.weight)||((a.base.ammo||0)-(b.base.ammo||0)));
const battleCandidates=candidates.filter(c=>c.battle);
const cap=Math.max(bal.maxTargets,Math.min(10,battleCandidates.length));
// 交戦拠点は枠から押し出されないよう先に確保し、残り枠を重み順で埋める
const targets=[];
battleCandidates.slice(0,cap).forEach(c=>targets.push(c));
candidates.forEach(c=>{if(targets.length<cap&&!targets.includes(c))targets.push(c);});
// 片品目のプールが選出枠の上限で余る場合は、その品目に不足のある候補を繰り上げる
// （糧食不足の大拠点群が枠を占め、弾薬プールが丸ごと未使用になる逆転の防止）
[['deficitAmmo'],['deficitFood']].forEach(([defKey])=>{
let capTotal=targets.reduce((a,c)=>a+Math.min(c[defKey],c.throughput),0);
for(const c of candidates){
if(capTotal>=pool)break;
if(targets.includes(c)||c[defKey]<=0)continue;
targets.push(c);capTotal+=Math.min(c[defKey],c.throughput);
}});
targets.sort((a,b)=>(b.weight-a.weight)||((a.base.ammo||0)-(b.base.ammo||0)));
// 品目ごとに、不足量×交戦重みへ比例配分し、揚陸上限・不足量で余った分を再配分する
[['ammo','deficitAmmo'],['food','deficitFood']].forEach(([key,defKey])=>{
let left=pool;
const caps=new Map(targets.map(c=>[c,Math.min(c[defKey],c.throughput)]));
while(left>0){
const active=targets.filter(c=>caps.get(c)>0.001);
if(!active.length)break;
const totalWeight=active.reduce((a,c)=>a+c[defKey]*(c.battle?bal.battleWeightMul:1),0);
if(totalWeight<=0)break;
let distributed=0;
active.forEach(c=>{
const share=Math.min(caps.get(c),left*(c[defKey]*(c.battle?bal.battleWeightMul:1))/totalWeight);
c[key]+=share;caps.set(c,caps.get(c)-share);distributed+=share;
});
left-=distributed;
if(distributed<0.001)break;
}
// 整数化し、端数は重み順に1ずつ配る（品目ごとの配達総量がプールを超えない）
let assigned=0;
targets.forEach(c=>{c[key]=Math.min(Math.floor(caps.get(c)+c[key]),Math.floor(c[key]));assigned+=c[key];});
let rest=Math.min(pool-assigned,targets.reduce((a,c)=>a+Math.max(0,Math.min(c[defKey],c.throughput)-c[key]),0));
for(const c of targets){if(rest<=0)break;const room=Math.min(c[defKey],c.throughput)-c[key];if(room>=1){c[key]+=1;rest-=1;}}
});
// 修理部品の配分（弾薬・糧食の選出枠とは別枠で、部品だけ不足する大拠点も
// 対象にする。 tier1・交戦なしでも飛行場需要があれば届く）。
{
const seenParts=new Set();const partsTargets=[];
(Array.isArray(state.bases)?state.bases:[]).forEach(b=>{
if(!b||b.owner!==side||b.isPort===false||seenParts.has(b.id))return;
const portLv=Number.isFinite(Number(b.portLv))?Math.floor(Number(b.portLv)):0;
if(portLv<1)return;seenParts.add(b.id);
const waiting=(Array.isArray(b.airRepairQueue)?b.airRepairQueue:[])
.reduce((a,e)=>a+(e&&e.started!==true?Math.min(2000,Math.max(0,Math.floor(Number(e.count))||0)):0),0);
const eligible=(Math.floor(Number(b.airbaseLv))||0)>=2||waiting>0;
if(!eligible)return;
const held=Object.values(b.airUnits&&typeof b.airUnits==='object'?b.airUnits:{})
.reduce((a,v)=>a+(Number.isFinite(Number(v))?Math.min(2000,Math.max(0,Number(v))):0),0)
+(Array.isArray(b.airRepairQueue)?b.airRepairQueue:[])
.reduce((a,e)=>a+Math.min(2000,Math.max(0,Math.floor(Number(e?.count))||0)),0);
if(held<=0)return;
const need=logiApi?.airRepairPartsNeed?logiApi.airRepairPartsNeed(b)
:{aluminum:Math.max(0,bal.partsTargetAluminum-Math.max(0,Number(b.aluminum)||0)),
iron:Math.max(0,bal.partsTargetIron-Math.max(0,Number(b.iron)||0))};
const inbound=inboundByBase.get(b.id)||{aluminum:0,iron:0};
const deficitAluminum=Math.max(0,(need.aluminum||0)-(inbound.aluminum||0));
const deficitIron=Math.max(0,(need.iron||0)-(inbound.iron||0));
if(deficitAluminum<=0&&deficitIron<=0)return;
const battle=b.groundBattle?.active===true||b.groundBattle?.active===1;
const riverMul=b.riverPort?0.6:1;
partsTargets.push({base:b,battle,waiting,held,deficitAluminum,deficitIron,
capAluminum:Math.min(deficitAluminum,Math.max(1,Math.round(bal.partsThroughputAluminum*riverMul))),
capIron:Math.min(deficitIron,Math.max(1,Math.round(bal.partsThroughputIron*riverMul))),
weight:deficitAluminum+deficitIron+waiting*10+(battle?50:0),aluminum:0,iron:0});
});
partsTargets.sort((a,b)=>b.weight-a.weight);
const chosenParts=partsTargets.slice(0,bal.partsMaxTargets);
const allocateParts=(key,defKey,capKey,poolAmt)=>{
let left=Math.max(0,Math.floor(poolAmt));
const caps=new Map(chosenParts.map(c=>[c,c[capKey]]));
while(left>0){
const active=chosenParts.filter(c=>caps.get(c)>0.001);
if(!active.length)break;
const totalWeight=active.reduce((a,c)=>a+c[defKey]+c.waiting*5,0);
if(totalWeight<=0)break;
let distributed=0;
active.forEach(c=>{
const share=Math.min(caps.get(c),left*(c[defKey]+c.waiting*5)/totalWeight);
c[key]+=share;caps.set(c,caps.get(c)-share);distributed+=share;
});
left-=distributed;
if(distributed<0.001)break;
}
let assigned=0;
chosenParts.forEach(c=>{c[key]=Math.min(Math.floor(caps.get(c)+c[key]),Math.floor(c[key]));assigned+=c[key];});
let rest=Math.min(Math.floor(poolAmt)-assigned,
chosenParts.reduce((a,c)=>a+Math.max(0,Math.min(c[defKey],c[capKey])-c[key]),0));
for(const c of chosenParts){if(rest<=0)break;
const room=Math.min(c[defKey],c[capKey])-c[key];
if(room>=1){c[key]+=1;rest-=1;}}
};
allocateParts('aluminum','deficitAluminum','capAluminum',Math.ceil(pool*bal.partsPoolShareAluminum));
allocateParts('iron','deficitIron','capIron',Math.ceil(pool*bal.partsPoolShareIron));
chosenParts.forEach(c=>{
if(c.aluminum<=0&&c.iron<=0)return;
let entry=targets.find(t=>t.base.id===c.base.id);
if(!entry){
entry={base:c.base,battle:c.battle,men:0,aircraft:c.held,construction:false,
targetAmmo:0,targetFood:0,deficitAmmo:0,deficitFood:0,
throughput:Math.round((bal.throughputBase+bal.throughputPerPortLv
*Math.min(5,Math.max(1,Math.floor(Number(c.base.portLv))||1)))*(c.base.riverPort?0.6:1)),
weight:c.weight,ammo:0,food:0,aluminum:0,iron:0};
targets.push(entry);
}
entry.aluminum+=c.aluminum;entry.iron+=c.iron;
});
}
// 封鎖: 配分量へ補給到達率を掛ける。届かなかった分は他拠点へ再配分しない
// （再配分すると封鎖の痛みが消えるため）。未達分は blocked として返す。
const arrival=seaSupplyArrival(state,side);
return targets.filter(c=>c.ammo>0||c.food>0||c.aluminum>0||c.iron>0)
.map(c=>{
const info=arrival.byBase[c.base.id]||{rate:1};
const ammo=Math.floor(c.ammo*info.rate),food=Math.floor(c.food*info.rate);
const aluminum=Math.floor((c.aluminum||0)*info.rate),iron=Math.floor((c.iron||0)*info.rate);
return{baseId:c.base.id,ammo,food,aluminum,iron,battle:c.battle,throughput:c.throughput,weight:c.weight,
arrivalRate:info.rate,blockedAmmo:c.ammo-ammo,blockedFood:c.food-food,
blockedAluminum:(c.aluminum||0)-aluminum,blockedIron:(c.iron||0)-iron,
bottleneck:info.bottleneck||null};})
.filter(c=>c.ammo>0||c.food>0||c.aluminum>0||c.iron>0
||c.blockedAmmo>0||c.blockedFood>0||c.blockedAluminum>0||c.blockedIron>0);
}
// 商船石炭の地図外本土分（2026-12-25監査修正E）。鉄道石炭
// RAIL_COAL_OFFMAP_SHARE と同型で、全国規模の商船石炭需要のうち地図外本土・
// 帝国で給炭される分を認める。旧式は全量を地図内拠点在庫から引いていたため、
// 米国680/T・英国1058/T級の需要で石炭が枯渇し製鉄が崩れた。日中満は地図内
// 中心、米英蘭仏ソは本土分が大半。地図内分だけが拠点在庫と貿易校正
// （partnerDomesticDemand）へ効く。
const MERCHANT_COAL_OFFMAP_SHARE={JP:0.2,US:0.95,UK:0.97,NL:0.95,AU:0.6,IT:1,DE:1,CN:0.1,CCP:0.9,MAN:0.15,TH:0.85,FR:0.98,SU:0.95};
function merchantCoalNeed(state,side,cargo=null){
const year=state?.eraYear||1935;
const coalShipShare=clamp(0.42-(year-1935)*0.025,0.12,0.42);
const cargoTonnage=Number.isFinite(cargo)?cargo:(state?.historical?.shipping?.[side]?.cargo??SHIPPING_BASE[side]?.cargo??0);
const total=Math.round(Math.max(0,cargoTonnage)/100000*coalShipShare*18);
const offmapShare=MERCHANT_COAL_OFFMAP_SHARE[side]??0.5;
const mapNeed=Math.round(total*(1-offmapShare));
return{total,mapNeed,offmapNeed:total-mapNeed,offmapShare,coalShipShare};
}
function processShipping(state,logs) {
const h=ensureHistoricalSystems(state);
FACTIONS.forEach((side)=>{
const ship=h.shipping[side]; if(!ship)return;
const enemies=FACTIONS.filter(other=>isWarPair(side,other,state));
const escortShips=(state.fleets||[]).filter(f=>f.owner===side).reduce((a,f)=>{
const routeFleet=(state.autoConvoys||[]).some(ac=>ac.fleetId===f.id&&(ac.active||ac.suspended));
// 修理・改装中の艦は護衛に数えない。DDは護衛任務かつ定期輸送配属か
// 護衛艦主体の艦隊の場合のみ（主力艦隊の随伴DDを護衛に流用しない）。
const escortFleet=(f.ships||[]).filter(sh=>!sh.sunk).every(sh=>['PB','DE','DD','APD'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role));
return a+(f.ships||[]).filter(sh=>{if(sh.sunk||sh.repairJob||sh.refitJob)return false;const sc=global.SolomonShips?.SHIP_CLASSES?.[sh.classKey];const role=sc?.role;
return ['PB','DE'].includes(role)||Boolean(sc?.isConvoyEscortCapable)
||(role==='DD'&&f.mission==='escort'&&(routeFleet||escortFleet));}).length;},0);
// 主要戦争判定: 中国戦線のみ（対CN/CCP/MAN、またはCN/CCPの対JP/MAN）は限定戦争、
// それ以外（対日単独・対蘭単独・ソ連参戦等）は主要戦争として脅威率を適用する。
const limitedOnly=enemies.every(x=>['CN','CCP','MAN'].includes(x))
||(['CN','CCP'].includes(side)&&enemies.every(x=>['JP','MAN'].includes(x)));
const majorWar=enemies.length>0&&!limitedOnly;
const threat=!enemies.length?0:!majorWar?SHIPPING_LOSS_BALANCE.limitedWarThreat
:shippingThreatRate(side,state.eraYear||1935,state.eraMonth||1,enemies);
const escortAllocMul=0.6+((h.mobilization[side]?.steelAllocation?.escort)??0.08)*5.0;
// 護衛協力の要請: 同盟国の哨戒・護衛が抽象船腹の損失を抑える分を加算する
// （タイ・満州国には造船所がなく実艦建造では増えないため、抽象側で効かせる）。
let allyEscortBonus=0;
if(ALLY_REQUEST_PARTNERS.includes(side)){
const eff=allyRequestEffect(state,side,'shipping');
if(eff>0&&allyRequestOption(state,side,'shipping')==='escort')allyEscortBonus=Math.round(4*eff);
}else if(side===(state.playerSide||'JP')){
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const eff=allyRequestEffect(state,partner,'shipping');
if(eff>0&&allyRequestOption(state,partner,'shipping')==='escort')allyEscortBonus+=Math.round(6*eff);});}
const escortFactor=clamp(1-((escortShips+allyEscortBonus)/SHIPPING_LOSS_BALANCE.escortDenominator)*escortAllocMul,SHIPPING_LOSS_BALANCE.escortFloor,1);
const militaryExposure=SHIPPING_LOSS_BALANCE.exposureBase+SHIPPING_LOSS_BALANCE.exposurePerMilitaryAlloc*(ship.allocation?.military||0.34);
const lossRate=threat*escortFactor*militaryExposure;
const cargoLoss=Math.round(ship.cargo*lossRate), tankerLoss=Math.round(ship.tanker*lossRate*SHIPPING_LOSS_BALANCE.tankerMul);
ship.cargo=Math.max(0,ship.cargo-cargoLoss); ship.tanker=Math.max(0,ship.tanker-tankerLoss);
ship.losses=(ship.losses||0)+cargoLoss+tankerLoss;
// 船員: 商船損失で船員も失われ、船員不足は輸送効率と新造船の就航を制限する
const mobS=h.mobilization[side];
if(mobS){const seamenLoss=Math.round((cargoLoss+tankerLoss)/120*0.55);mobS.seamen=Math.max(0,(mobS.seamen||0)-seamenLoss);}
const merchantCoal=merchantCoalNeed(state,side,ship.cargo);ship.coalShipShare=merchantCoal.coalShipShare;
ship.lastMerchantCoalNeed=merchantCoal.total;ship.lastMerchantCoalMapNeed=merchantCoal.mapNeed;ship.lastMerchantCoalOffmapNeed=merchantCoal.offmapNeed;
const ownedBases=(state.bases||[]).filter(b=>b.owner===side);const coalNeed=merchantCoal.mapNeed;let coalLeft=coalNeed;
ownedBases.filter(b=>(b.coal||0)>0).sort((a,b)=>(b.coal||0)-(a.coal||0)).forEach(b=>{if(coalLeft<=0)return;const take=Math.min(b.coal,coalLeft);b.coal-=take;coalLeft-=take;});
const coalShortage=coalNeed>0?coalLeft/coalNeed:0;
// 輸入石炭の到着量が石炭船の燃料需要を賄うほど商船効率が安定する
const coalImportCover=coalNeed>0?clamp((ship.lastCoalImport||0)/coalNeed,0,1):0;
const seamenDemand=Math.max(1,(ship.cargo+ship.tanker)/(side==='JP'?75:(side==='US'||side==='UK')?120:90));
const seamenRatio=mobS?clamp((mobS.seamen||0)/seamenDemand,0,1.15):1;

ship.efficiency=clamp((1-(enemies.length?0.18:0.03)-Math.max(0,0.45-(ship.allocation?.economy||0.46))*0.35-coalShortage*0.25+coalImportCover*0.03)*clamp(0.55+0.45*seamenRatio,0.55,1.05),0.35,1);
// 商船補充は造船所キューの抽象生産（startMerchantConstruction）でのみ増える。
// 旧: 民需工場数×係数で無原資に毎ターン増えていた経路は廃止した。
ship.lastSeamenRatio=seamenRatio;
// 前線補給配分: 交戦中のみ、需要のある前線拠点へ弾薬・糧食を少量の定期船団で
// 届ける。配分先は不足量・交戦・港の揚陸能力で決める（frontlineSupplyPlan）。
if(enemies.length){
const frontAlloc=(ship.allocation?.frontline??0.20)+0.6*(ship.allocation?.military??0.34); // 軍事配分を下げると前線補給も細る（無償の抜け道防止）
const totalSupply=Math.round((ship.cargo/100000)*frontAlloc*24*(ship.efficiency||1));
let blockedAmmo=0,blockedFood=0,blockedParts=0,worstPlan=null;
frontlineSupplyPlan(state,side,totalSupply).forEach(plan=>{
const b=(state.bases||[]).find(x=>x.id===plan.baseId);if(!b)return;
blockedAmmo+=plan.blockedAmmo||0;blockedFood+=plan.blockedFood||0;
blockedParts+=(plan.blockedAluminum||0)+(plan.blockedIron||0);
if((plan.arrivalRate??1)<0.35&&(!worstPlan||plan.arrivalRate<worstPlan.arrivalRate))worstPlan={...plan,short:b.short||b.id};
const add=global.SolomonStrategicEconomy?.addToBaseMax;
if(add){if(plan.ammo>0)add(b,'ammo',plan.ammo);if(plan.food>0)add(b,'food',plan.food);
if(plan.aluminum>0)add(b,'aluminum',plan.aluminum);if(plan.iron>0)add(b,'iron',plan.iron);}
else{b.ammo=(b.ammo||0)+plan.ammo;b.food=(b.food||0)+plan.food;
b.aluminum=(b.aluminum||0)+(plan.aluminum||0);b.iron=(b.iron||0)+(plan.iron||0);}
});
if(side===(state.playerSide||'JP')&&(blockedAmmo+blockedFood)>=20&&(state.currentTurn%5===0||worstPlan)){
const wxCause=/荒天/.test(worstPlan?.bottleneck?.cause||'');
logs.push(`【${wxCause?'荒天':'封鎖'}】${wxCause?'荒天による航行遅延で':'敵の航空・艦隊圧で'}前線補給の一部が届きませんでした（弾薬${blockedAmmo}・糧食${blockedFood}${blockedParts>0?`・修理部品${blockedParts}`:''}未達${worstPlan?`、${worstPlan.short}の補給到達率${Math.round(worstPlan.arrivalRate*100)}%${worstPlan.bottleneck?.cause?`・主因: ${worstPlan.bottleneck.cause}`:''}`:''}）。${wxCause?'台風・サイクロンが過ぎるまで待つか、荒天を避ける中継経路で改善できます。':worstPlan?.bottleneck?.kind==='river'||/結氷期/.test(worstPlan?.bottleneck?.cause||'')?'河川区間は航空優勢と中継拠点の確保、結氷期は陸路・鉄道への振替で改善できます。':'護衛艦隊・航空優勢・中継拠点の確保で改善できます。'}`);}
}
if (side===(state.playerSide||'JP') && enemies.length && (state.currentTurn%10===0)) {
logs.push(`商船船腹 貨物${Math.round(ship.cargo/10000)}万トン／タンカー${Math.round(ship.tanker/10000)}万トン、輸送効率${Math.round(ship.efficiency*100)}%。護衛不足は輸入と前線補給を圧迫しています。`);
}
});
}
// 航空機・艦艇の総数照合: 戦闘損失・AI増強・配備など経路を問わず、
// 総数の増減から搭乗員・乗員の消耗を計上する（備蓄回収等の非損失移動は
// noteAircraftTransfer で基準値を調整して二重計上を避ける）。
function countAircraft(state,side){
let n=0;
(state.bases||[]).forEach((b)=>{if(b.owner===side)n+=(global.SolomonLogistics?.baseAirHeldCount?.(b)??Object.values(b.airUnits||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0));}); // 修理中機も保有機数（損傷で搭乗員を損失計上しない）
(state.fleets||[]).forEach((f)=>{if(f.owner===side)(f.ships||[]).forEach((sh)=>{if(!sh.sunk)n+=(global.SolomonLogistics?.shipAirHeldCount?.(sh)??Object.values(sh.airUnits||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0));});}); // 艦上修理中機も保有
// 飛行中の機体も保有機数に数える（出撃中に「損失」と誤計上して搭乗員を減らさない・補充枠を空けない）
(state.airFlights||[]).forEach((fl)=>{if(fl&&fl.owner===side)n+=Object.values(fl.squadrons||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0)+Object.values(fl.damagedSquadrons||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0);}); // 損傷帰還中も保有
return Math.round(n);
}
const SHIP_CREW_BY_ROLE={BB:1500,CV:1600,CVL:900,CVE:700,CA:800,CL:550,CS:600,DD:240,DE:180,PB:160,APD:220,SS:80,TP:160,AO:220,AR:500,AV:450};
function shipCrewNeed(classKey){const cls=global.SolomonShips?.SHIP_CLASSES?.[classKey];if(Number.isFinite(cls?.crewNeed))return cls.crewNeed;return SHIP_CREW_BY_ROLE[cls?.role]||380;}
function embarkedCrewDemand(state,side){
return (state.fleets||[]).filter((f)=>f.owner===side).reduce((a,f)=>a+(f.ships||[]).filter((sh)=>!sh.sunk).reduce((x,sh)=>x+shipCrewNeed(sh.classKey),0),0);
}
function noteAircraftTransfer(state,side,delta){
const h=ensureHistoricalSystems(state),mob=h?.mobilization?.[side];
if(mob&&Number.isFinite(mob.lastAircraft))mob.lastAircraft=Math.max(0,mob.lastAircraft+delta);
}
// 艦艇の除籍・解体（スクラップ）は撃沈ではないため、乗員需要の基準値を
// 下げて乗員損失として計上されないようにする（noteAircraftTransferと対称）。
function noteShipScrapped(state,side,classKey,demandBefore=null){
const h=ensureHistoricalSystems(state),mob=h?.mobilization?.[side];
if(mob&&Number.isFinite(mob.lastShipCrewDemand)){
const need=shipCrewNeed(classKey);
// 就役直後（基準未反映）の艦を除籍しても、基準に含まれていた分だけを引く
// （二重減算で撃沈繰越 crewLossCarry が相殺消去されるのを防ぐ）。
const included=Number.isFinite(demandBefore)
?clamp(mob.lastShipCrewDemand-(demandBefore-need),0,need):need;
mob.lastShipCrewDemand=Math.max(0,mob.lastShipCrewDemand-included);
}
}
// 人的資源の直接消費（他モジュール用）。不足時は消費せず ok:false。
function consumeManpower(state,side,costs){
const h=ensureHistoricalSystems(state),mob=h?.mobilization?.[side];
if(!mob)return{ok:false,reason:'動員この操作は現在実行できません。画面を閉じて、対象を選び直してください。'};
const labels={manpower:'人的資源',skilled:'熟練工',aircrew:'搭乗員',navalCrew:'艦艇乗員',seamen:'船員'};
for(const [k,v] of Object.entries(costs||{})){
if(v>0&&(mob[k]||0)<v)return{ok:false,reason:`${labels[k]||k}が不足しています（必要${Math.round(v)}・現在${Math.round(mob[k]||0)}）。`};
}
Object.entries(costs||{}).forEach(([k,v])=>{if(v>0)mob[k]=Math.max(0,(mob[k]||0)-v);});
return{ok:true};
}
// 返還は動員上限で切り捨てられるため、実際に加算できた額を返す
// （ダイアログ・サマリーの表示と実処理を一致させる）。上限超過中の
// プールは返還で切り下げない（返還が没収にならないようにする）。
function refundManpower(state,side,costs){
const h=ensureHistoricalSystems(state),mob=h?.mobilization?.[side];const added={};if(!mob)return added;
Object.entries(costs||{}).forEach(([k,v])=>{const before=mob[k]||0;if(!(v>0)){added[k]=0;return;}
mob[k]=Math.max(before,Math.min(mobilizationCap(side,k,mob.level),before+v));added[k]=mob[k]-before;});
return added;
}
// 編成ジョブ・新規部隊のID: 連番カウンタを混ぜて同ミリ秒・同乱数でも重複させない
let formationSeq=0;
function nextFormationId(prefix){formationSeq=(formationSeq+1)%1000000000;
return `${prefix}_${Date.now()}_${formationSeq}_${Math.floor(rngRandom()*9999)}`;}
// 同拠点に交戦相手の部隊がいるか（groundBattle.active の有無によらず交戦扱い）。
// 行軍中（離脱中）の部隊は作戦命令画面・同盟駐留表示と定義を揃えて除外する。
function hostilePresentAt(state,base,owner){
return (base?.groundUnits||[]).some(u=>u.owner!==owner&&!u.marching&&isWarPair(owner,u.owner,state)&&(u.manpower||0)>0);}
// 装備を備蓄在庫へ返納する（プレイヤー所有分のみ。率で逓減）
function returnEquipmentToPool(state,owner,equipment,rate,abstractEquipment=null){
const back={};
if(!equipment)return back;
const pool=global.SolomonStrategicStockpile?.getFactionStockpile?.(state,owner)
||(owner===(state.playerSide||'JP')?(state.stockpile=state.stockpile||{aircraft:{},weapons:{}}):null);
if(!pool)return back;
if(!pool.weapons)pool.weapons={};
Object.entries(equipment).forEach(([k,n])=>{const real=Math.max(0,(n||0)-Math.max(0,abstractEquipment?.[k]||0));const v=Math.floor(real*rate);
if(v>0){pool.weapons[k]=(pool.weapons[k]||0)+v;back[k]=(back[k]||0)+v;}});
return back;}
// 守備隊等の新規編成用に予備兵力を引き出す（不足分だけ小規模編成になる）
function drawManpower(state,side,amount){
const h=ensureHistoricalSystems(state||activeState),mob=h?.mobilization?.[side];
if(!mob)return amount;
const take=Math.min(amount,Math.max(0,mob.manpower||0));
mob.manpower-=take;return take;
}
function processMobilization(state,logs=[]) {
const h=ensureHistoricalSystems(state), year=state.eraYear||1935;
// 航空機総数・乗員需要は全陣営分を1パスで集計する（長期進行の速度維持）
const aircraftBySide={},crewBySide={};
(state.bases||[]).forEach((b)=>{aircraftBySide[b.owner]=(aircraftBySide[b.owner]||0)+(global.SolomonLogistics?.baseAirHeldCount?.(b)??Object.values(b.airUnits||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0));});
(state.fleets||[]).forEach((f)=>{(f.ships||[]).forEach((sh)=>{if(sh.sunk)return;
aircraftBySide[f.owner]=(aircraftBySide[f.owner]||0)+(global.SolomonLogistics?.shipAirHeldCount?.(sh)??Object.values(sh.airUnits||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0));
crewBySide[f.owner]=(crewBySide[f.owner]||0)+shipCrewNeed(sh.classKey);});});
(state.airFlights||[]).forEach((fl)=>{if(fl&&fl.owner)aircraftBySide[fl.owner]=(aircraftBySide[fl.owner]||0)+Object.values(fl.squadrons||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0)+Object.values(fl.damagedSquadrons||{}).reduce((a,v)=>a+(Number.isFinite(v)?Math.max(0,v):0),0);}); // 損傷帰還中も保有（搭乗員損失にしない）
// 廃棄機（帰還したが修理不能）は搭乗員が帰還済みのため、保有総数の減少を
// 搭乗員損失に数えない。艦上修理キュー投入時に記録された廃棄分を、照合前に
// 基準値 lastAircraft から引く（所有陣営は記録値、無ければ艦名・艦級で解決）。
(global.SolomonLogistics?.takePendingAirScrap?.() || []).forEach((e)=>{
let owner=e.owner;
if(!owner && e.shipName) {
const fleet=(state.fleets||[]).find((f)=>(f.ships||[]).some((sh)=>sh.name===e.shipName && (!e.classKey || sh.classKey===e.classKey)));
owner=fleet?.owner || null;
}
const mob=h.mobilization[owner];
if(mob && Number.isFinite(mob.lastAircraft)) mob.lastAircraft=Math.max(0,mob.lastAircraft-(e.count||0));
});
FACTIONS.forEach((side)=>{
const mob=h.mobilization[side]; if(!mob)return;
const base=MOBILIZATION_BASE[side]||{};
const atWar=FACTIONS.some(other=>isWarPair(side,other,state));
mob.level=year>=1944&&atWar?3:year>=1941&&atWar?2:year>=1937&&atWar?1:0;
mob.fatigue=clamp((mob.fatigue||0)+(mob.level>=3?0.30:mob.level===2?0.10:-0.08),0,60);
const fatigueMul=1-(mob.fatigue||0)/160;
const scale=(base.manpower||1000000)/4200000; // JP=1 基準の陣営規模
// --- 航空機総数の照合（損失で搭乗員が減る。増強自体は総数を減らさないが充足率が下がる）
const aircraftNow=Math.round(aircraftBySide[side]||0);
if(Number.isFinite(mob.lastAircraft)){
const lost=mob.lastAircraft-aircraftNow;
if(lost>0){
const crewLost=Math.round(lost*2.0*0.55);
mob.aircrew=Math.max(0,(mob.aircrew||0)-crewLost);
mob.aircrewQuality=clamp((mob.aircrewQuality||60)-Math.min(1.2,lost*0.012),20,98);
if(side===(state.playerSide||'JP')&&crewLost>=40)logs.push(`【搭乗員損失】航空機${lost}機の喪失に伴い搭乗員約${crewLost}名を失いました（残り${Math.round(mob.aircrew)}名・練度${Math.round(mob.aircrewQuality)}）。`);
}
}
mob.lastAircraft=aircraftNow;
// --- 艦艇乗員需要の照合（撃沈で乗員が失われる）
const crewDemand=crewBySide[side]||0;
if(Number.isFinite(mob.lastShipCrewDemand)){
// 閾値以下の漸減も繰り越して累積で計上する（需要増で相殺）
mob.crewLossCarry=Math.max(0,(Number.isFinite(mob.crewLossCarry)?mob.crewLossCarry:0)+(mob.lastShipCrewDemand-crewDemand));
if(mob.crewLossCarry>400){
const crewLost=Math.round(mob.crewLossCarry*0.45);
mob.navalCrew=Math.max(0,(mob.navalCrew||0)-crewLost);
mob.crewLossCarry=0;
if(side===(state.playerSide||'JP'))logs.push(`【乗員損失】艦艇喪失に伴い乗員約${crewLost}名を失いました（訓練済み乗員${Math.round(mob.navalCrew)}名／必要${crewDemand}名）。`);
}
}
mob.lastShipCrewDemand=crewDemand;
// --- 流入（徴兵・訓練）。上限は動員Lvで決まる。
const manInflow=Math.round([800,2200,3600,4400][mob.level]*scale*fatigueMul);
mob.manpower=Math.max(mob.manpower||0,Math.min(mobilizationCap(side,'manpower',mob.level),(mob.manpower||0)+manInflow));
// 熟練工は養成に時間がかかり、総動員（Lv3）では徴兵で逆に減る
const skilledInflow=Math.round(([130,170,200,70][mob.level])*((base.skilled||200000)/900000)*fatigueMul);
mob.skilled=Math.max(mob.skilled||0,Math.min(mobilizationCap(side,'skilled',mob.level),Math.max(0,(mob.skilled||0)+skilledInflow)));
// 搭乗員訓練: 戦時拡大は練度を薄める。日本は1943年以降燃料不足で養成が鈍る
const fuelFactor=side==='JP'&&year>=1944?0.45:side==='JP'&&year>=1943?0.7:1;
const airInflow=Math.round([14,22,34,42][mob.level]*((base.aircrew||5000)/6000)*fuelFactor*fatigueMul);
const beforeAir=mob.aircrew||0;
mob.aircrew=Math.max(beforeAir,Math.min(mobilizationCap(side,'aircrew',mob.level),beforeAir+airInflow));
const addedAir=mob.aircrew-beforeAir;
if(addedAir>0){ // 新規搭乗員（練度45〜55）の混入で平均練度が薄まる
const traineeQuality=mob.level>=2?46:55;
mob.aircrewQuality=clamp(((mob.aircrewQuality||60)*beforeAir+traineeQuality*addedAir)/Math.max(1,mob.aircrew),20,98);
}
if(mob.level===0)mob.aircrewQuality=clamp((mob.aircrewQuality||60)+0.03,20,98); // 平時訓練で練度回復
// 艦艇乗員・船員の養成
mob.navalCrew=Math.max(mob.navalCrew||0,Math.min(mobilizationCap(side,'navalCrew',mob.level),(mob.navalCrew||0)+Math.round([140,220,340,420][mob.level]*((base.navalCrew||100000)/180000)*fatigueMul)));
mob.seamen=Math.max(mob.seamen||0,Math.min(mobilizationCap(side,'seamen',mob.level),(mob.seamen||0)+Math.round([90,120,160,180][mob.level]*((base.seamen||50000)/90000)*fatigueMul)));
});
}
function processChina(state,logs) {
const h=ensureHistoricalSystems(state);
// 本土・朝鮮・満州の再占領拠点は治安が回復する（中国・南方限定だと奪還後も鉄道破壊工作が永久化する）
const chinaSecurityIds=['beiping','shanghai','nanjing','wuhan','guangzhou','xuzhou','jinan','taiyuan','shijiazhuang','zhengzhou','luoyang','datong','chengdu','chongqing','kunming','xian','lanzhou','changsha','nanchang','hangzhou','nanning','guiyang','guilin','liuzhou','shantou','yanan','hefei','xiangyang','yichang','hengyang','shaoguan','ganzhou','wenzhou','baoji','yinchuan','urumqi','dali','zhanjiang','qingdao','fuzhou','shanhaiguan','zhangjiakou','baotou','kaifeng','tianjin','sanya','haikou','xiamen','lianyungang','tangshan','guisui','bengbu','yueyang'];
(state.bases||[]).forEach((base)=>{
if (!['JP','MAN'].includes(base.owner)) return;
if (base.groundBattle?.active) return;
if ((state.eraYear||1935)>=1937&&chinaSecurityIds.includes(base.id)) return; // 中国処理に任せる（二重回復防止）
if (!['zone_home_islands','zone_sea_of_japan','zone_yellow_sea','zone_kurils','zone_manchuria','zone_east_china_sea'].includes(base.zoneId)) return;
// 要請の負担が積もった満州国は治安の回復上限そのものが下がる（搾れば実りが細る）
const allyCeiling=base.owner==='MAN'?70-(ensureAllyRequest(state,'MAN')?.burden||0)*0.25:70;
if ((base.security??70)>=allyCeiling) return;
const garrison=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching).reduce((a,u)=>a+(u.manpower||0),0);
base.security=clamp((base.security??38)+(garrison>=3000?0.6:garrison>=1000?0.35:0.15),5,85);
base.occupationResistance=clamp(100-base.security,5,95);
});
// 一般の占領地も守備で治安が70まで回復する（生産逓減が永久固定にならないように）。
// 日本の中国・南方（下の既存処理）と本土圏（上の処理）は対象外として二重適用を避ける。
const southernSecurityExcluded=['hong_kong','takao_tw','calcutta','colombo','bombay','saipan','tinian','rota','chichijima','iwo_jima','palau','truk','kwajalein','yap','ulithi','ponape','kusaie','eniwetok','jaluit','wotje','maloelap','mili','majuro','roi_namur','woleai','peleliu'];
(state.bases||[]).forEach((base)=>{
if(!base.owner||base.owner==='NEUTRAL'||(base.security??70)>=70||base.groundBattle?.active)return;
if(['MAN','TH','FR'].includes(base.owner))return; // 同盟要請側の治安処理に任せる
if(['JP','MAN'].includes(base.owner)&&['zone_home_islands','zone_sea_of_japan','zone_yellow_sea','zone_kurils','zone_manchuria','zone_east_china_sea'].includes(base.zoneId)&&!((state.eraYear||1935)>=1937&&chinaSecurityIds.includes(base.id)))return;
// 中国処理が扱う拠点は一般回復から外す。ただし南方の除外ID（香港等）は
// 中国処理も扱わないため一般回復で拾い、治安が永久固定にならないようにする
if((state.eraYear||1935)>=1937&&(base.zoneId==='zone_china_inland'||chinaSecurityIds.includes(base.id)))return;
if(base.owner==='JP'&&(state.eraYear||1935)>=1937&&!southernSecurityExcluded.includes(base.id)&&['zone_java_sea','zone_malacca','zone_philippines','zone_gulf_of_thailand','zone_south_china_sea','zone_indian_ocean','zone_timor_sea','zone_coral_sea','zone_solomons','zone_south_pacific','zone_marianas','zone_marshalls','zone_central_pacific'].includes(base.zoneId))return;
const garrison=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching).reduce((a,u)=>a+(u.manpower||0),0);
base.security=clamp((base.security??65)+(garrison>=8000?0.6:garrison>=3000?0.35:0.15),5,70);
base.occupationResistance=clamp(100-base.security,5,95);});
if ((state.eraYear||1935)<1937) return;
h.china.guerrillaPressure=clamp(h.china.guerrillaPressure+(h.china.wangRegime?-0.03:0.06),5,90);
(state.bases||[]).forEach((base)=>{
const inChina=base.zoneId==='zone_china_inland'||(base.owner==='JP'&&['zone_java_sea','zone_malacca','zone_philippines','zone_gulf_of_thailand','zone_south_china_sea','zone_indian_ocean','zone_timor_sea','zone_coral_sea','zone_solomons','zone_south_pacific','zone_marianas','zone_marshalls','zone_central_pacific'].includes(base.zoneId)&&!['hong_kong','takao_tw','calcutta','colombo','bombay','saipan','tinian','rota','chichijima','iwo_jima','palau','truk','kwajalein','yap','ulithi','ponape','kusaie','eniwetok','jaluit','wotje','maloelap','mili','majuro','roi_namur','woleai','peleliu'].includes(base.id))||['beiping','shanghai','nanjing','wuhan','guangzhou','xuzhou','jinan','taiyuan','shijiazhuang','zhengzhou','luoyang','datong','chengdu','chongqing','kunming','xian','lanzhou','changsha','nanchang','hangzhou','nanning','guiyang','guilin','liuzhou','shantou','yanan','hefei','xiangyang','yichang','hengyang','shaoguan','ganzhou','wenzhou','baoji','yinchuan','urumqi','dali','zhanjiang','qingdao','fuzhou','shanhaiguan','zhangjiakou','baotou','kaifeng','tianjin','sanya','haikou','xiamen','lianyungang','tangshan','guisui','bengbu','yueyang'].includes(base.id);
if (!inChina) return;
const garrison=(base.groundUnits||[]).filter(u=>u.owner===base.owner).reduce((a,u)=>a+(u.manpower||0),0)+supportManpower(base,base.owner,'security')*SUPPORT_BALANCE.security.garrisonWeight;
if (base.owner==='JP') {
base.security=clamp((base.security??45)+(garrison>=8000?0.7:garrison>=3000?0.25:-0.55)+(h.china.wangRegime?0.25:0)+(h.railStock?.JP?.priority==='military'?-0.04:h.railStock?.JP?.priority==='civilian'?0.03:0)-h.china.guerrillaPressure/180,5,95);
base.occupationResistance=clamp(100-base.security,5,95);
if (base.security<35) {
base.ammo=Math.max(0,(base.ammo||0)-18); base.food=Math.max(0,(base.food||0)-24);
if (rngRandom()<0.08) {
const keys=Object.keys(base.industry||{}).filter(k=>(base.industry[k]||0)>0);
if(keys.length){const k=keys[Math.floor(rngRandom()*keys.length)];base.industryDamage=base.industryDamage||{};base.industryDamage[k]=Math.min(base.industry[k],(base.industryDamage[k]||0)+1);}
if ((state.playerSide||'JP')==='JP') logs.push(`${base.short}周辺で遊撃活動が活発化し、補給線と産業施設に被害が出ました。治安度${Math.round(base.security)}。`);
}
}
} else {
base.security=clamp((base.security??70)+0.15,20,95); base.occupationResistance=0;
}
});
}
// 鉄鋼配分そのものの係数（初期配分で≒1）。動員Lv・疲弊を含まないため、
// 工場生産・輸出余力・商船建造など従来配分未配線だった経路の基準を崩さずに配分効果だけを入れる。
// 国家配分係数の飽和緩和（2026-12-17監査）: 従来式は全陣営共通基準＋急な傾きで、
// 民需の厚い国は初期から上限1.30へ張り付き、護衛は下限付近に沈んで国別差が潰れていた。
// 基準を「国別1935年初期値65%＋共通基準35%」へ寄せ傾きも緩めることで、初期係数は
// 0.91〜1.22に収まりつつ産業構造の差（民需・陸軍偏重等）は残る。手動±5%の効きも
// 従来より穏やかになる（護衛+5%で+0.15、民需+5%で+0.08）。
const ALLOCATION_FACTOR_BALANCE={
commonRef:{naval:0.28,merchant:0.16,escort:0.08,aircraft:0.16,army:0.18,civilian:0.14},
countryRefWeight:0.65,
slopes:{naval:1.0,merchant:1.8,escort:3.0,aircraft:1.2,army:1.1,civilian:1.6,industry:0.7},
min:0.70,max:1.25};
function allocationFactor(state,owner,kind='industry') {
const steel=(state?.historical?.mobilization?.[owner]?.steelAllocation)||ensureHistoricalSystems(state)?.mobilization?.[owner]?.steelAllocation||{};
const bal=ALLOCATION_FACTOR_BALANCE,init=initialAllocation(owner,'steel',1935);
const shareOf=(k)=>Number.isFinite(steel[k])?steel[k]:(init[k]??bal.commonRef[k]??0);
const refOf=(k)=>bal.countryRefWeight*(init[k]??bal.commonRef[k]??0)+(1-bal.countryRefWeight)*(bal.commonRef[k]??0);
if(kind==='industry'||!bal.slopes[kind]){
const share=shareOf('civilian')+shareOf('army'),ref=refOf('civilian')+refOf('army');
return clamp(1+bal.slopes.industry*(share-ref),bal.min,bal.max);}
return clamp(1+bal.slopes[kind]*(shareOf(kind)-refOf(kind)),bal.min,bal.max);
}
function productionMultiplier(state,owner,kind='industry') {
const h=state?.historical?.mobilization ? state.historical : ensureHistoricalSystems(state), mob=h.mobilization[owner];
if(!mob)return 1;
const levelMul=[0.72,0.9,1.08,1.16][mob.level||0];
const fatigueMul=1-(mob.fatigue||0)/220;
// 鉄鋼配分6項目すべてを生産へ配線する（初期配分で係数≒1になるよう正規化）。
// naval=艦艇建造、escort=護衛艦建造・商船護衛、merchant=商船建造、
// aircraft=航空機工場、army=陸軍兵器工場、civilian=民需/輸出余力・施設建設・鉄道車両。
const kindMul=allocationFactor(state,owner,kind);
const railPriority=h.railStock?.[owner]?.priority;const railMul=railPriority==='civilian'?1.08:railPriority==='military'?0.94:0.98;
// 熟練工の充足: 初期水準で係数1。建造・生産への配属で減ると工場効率が落ちる
const skilledRef=(MOBILIZATION_BASE[owner]?.skilled||200000)*MOB_INIT_FRAC.skilled;
const skilledMul=clamp(0.68+0.32*((mob.skilled||0)/Math.max(1,skilledRef)),0.62,1.06);
return clamp(levelMul*fatigueMul*kindMul*railMul*skilledMul,0.32,1.45);
}
function shipyardSlots(base,role) {
const port=base?.portLv||0;
if (!base?.isDockyard||port<4)return 0;
if (['BB','CV'].includes(role)) return port>=5?2:1;
if (['CA','CL','CVL','CS'].includes(role)) return 2;
return 4;
}
// 艦級が変わる大改装（空母化・近代化等、工期180日以上）は新造と同じ船台を占有する。
// 対空・対潜の小改装や大和型②90日・③45日の兵装増備は占有しない。
function refitOccupiesShipyard(presetKey) {
const preset=global.SolomonShips?.REFIT_PRESETS?.[presetKey];
return Boolean(preset?.convertMap && (preset.days||180)>=180);
}
function refitShipyardUse(state,baseId,large) {
let used=0;
for (const f of (state?.fleets||[])) for (const sh of (f.ships||[])) {
if (sh.sunk||!sh.refitJob||sh.refitJob.baseId!==baseId||!refitOccupiesShipyard(sh.refitJob.presetKey)) continue;
const r=global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role||'DD';
if (['BB','CV'].includes(r)===large) used+=1;
}
return used;
}
// 船台の使用数（新造＋商船＋大改装）。新造・商船・大改装の開始判定で共通に使う。
// 初期建造艦（historicalInit）と回航ジョブ（historicalArrival）は占有しない。
function shipyardUse(state,base,role) {
const large=['BB','CV'].includes(role);
const buildUsed=(state?.buildQueue||[]).filter(q=>q.baseId===base.id&&!q.historicalInit&&!q.historicalArrival&&!q.emergencyWay).filter(q=>{
const r=q.kind==='merchantCargo'||q.kind==='merchantTanker'?'TP':(global.SolomonShips?.SHIP_CLASSES?.[q.classKey]?.role||'DD');
return ['BB','CV'].includes(r)===large;
}).length;
return buildUsed+refitShipyardUse(state,base.id,large);
}
function canStartShipConstruction(state,base,classKey) {
ensureHistoricalSystems(state);
const role=global.SolomonShips?.SHIP_CLASSES?.[classKey]?.role||'DD';
// ワシントン・ロンドン条約下（1936年末まで）: 日米英の主力艦新規起工禁止、日本重巡は保有枠充足。
// 蒼龍・ヨークタウンは1934年起工済みの条約内建造として各1隻まで例外（初期キュー分）。
// 満州国は日本艦級の主力艦を建造できない（条約迂回・占領工廠での量産防止）。
// 共有範囲はカタログ表示・起工APIと同じ判定（河川砲艦・特設砲艦・輸送船級のみ）で、
// BB/CV禁止だけでなく水雷艇・魚雷艇・掃海艇・駆潜艇・哨戒艇もここで塞ぐ。
if(base.owner==='MAN'){
const scOwner=global.SolomonShips?.SHIP_CLASSES?.[classKey]?.owner;
const shared=global.SolomonStrategicWorld?.manSharedShipClass?.(classKey);
if(scOwner!=='MAN'&&!shared)return{ok:false,reason:'満州国で建造できる日本艦級は河川砲艦・特設砲艦・輸送船級のみです（戦艦・空母・水雷艇・魚雷艇・掃海艇・駆潜艇・哨戒艇は建造できません）。'};
}
const treatyOwner=base.owner==='MAN'?'JP':base.owner; // 満州国経由でも条約帰属は日本
if ((state.eraYear||1935)<=1936 && ['JP','US','UK'].includes(treatyOwner) && ['BB','CV','CA'].includes(role)) {
const allow={soryu_cv:1,yorktown_cv:1}[classKey]||0;
const countedOwners=treatyOwner==='JP'?['JP','MAN']:[treatyOwner];
const existing=(state.fleets||[]).filter(f=>countedOwners.includes(f.owner)).reduce((a,f)=>a+(f.ships||[]).filter(sh=>!sh.sunk&&sh.classKey===classKey).length,0)
+(state.buildQueue||[]).filter(q=>countedOwners.includes(q.owner)&&q.classKey===classKey).length
+(state.sunkShipRecords||[]).filter(r=>countedOwners.includes(r?.owner)&&r?.ship?.classKey===classKey).length; // 例外枠は沈没で復活しない
if (existing>=allow) return {ok:false,reason:`軍縮条約下（1936年末まで）は${role==='CA'?'8インチ砲巡洋艦の保有枠超過':'主力艦の新規起工が禁止'}のため起工できません。無条約時代（1937年〜）に解禁されます。`};
}
const slots=shipyardSlots(base,role);
const used=shipyardUse(state,base,role);
if (used>=slots) return {ok:false,reason:`${base.short}の${['BB','CV'].includes(role)?'大型':'中小型'}船台（最大${slots}隻同時）が満杯です。商船・護衛艦建造や大改装との競合を避けるため起工できません。`};
const mob=state.historical.mobilization[base.owner];
const crewNeed=shipCrewNeed(classKey);
// 乗員は訓練済み総数で管理する。既存艦の需要＋建造中艦の需要＋新規需要が総数を上回る起工は不可
const queuedCrew=(state.buildQueue||[]).filter(q=>q.owner===base.owner&&q.classKey).reduce((a,q)=>a+shipCrewNeed(q.classKey),0); // 商船抽象生産は船員（seamen）側で管理し艦艇乗員を消費しない
const crewDemand=embarkedCrewDemand(state,base.owner)+queuedCrew;
if ((mob?.navalCrew||0)<(crewDemand+crewNeed)*0.92) return {ok:false,reason:`艦艇乗員が不足しています（訓練済み${Math.round(mob?.navalCrew||0)}名／既存・建造中需要${crewDemand}名＋新規${crewNeed}名）。乗員養成が進むまで起工できません。`};
const skilledNeed=Math.round(crewNeed*1.6);
if ((mob?.skilled||0)<skilledNeed) return {ok:false,reason:`造船熟練工が不足しています（必要${skilledNeed}名・現在${Math.round(mob?.skilled||0)}名）。`};
return {ok:true,crewNeed,skilledNeed,slots,used};
}
function consumeShipConstruction(state,base,classKey) {
const check=canStartShipConstruction(state,base,classKey);
if(check.ok){ // 熟練工を造船へ配属（備蓄から消費）。乗員は総数管理のため起工では減らない
const mob=state.historical.mobilization[base.owner];
mob.skilled=Math.max(0,(mob.skilled||0)-(check.skilledNeed||0));
}
return check;
}
function baseExpansionQuote(state,base,kind,actorSide=null) {
ensureHistoricalSystems(state);
if (!base || !['port','airfield'].includes(kind)) return {ok:false,reason:'拡張対象がありません。',blockers:['拡張対象がありません。']};
const cur=kind==='port'?(base.portLv||0):(base.airbaseLv||0);
const terrainCap={atoll:1,small_island:2,medium_island:4,major_island:5}[base.terrainSize]||5;
const max=kind==='port'?(base.riverPort?Math.max(cur,3):Math.max(cur,Math.min(base.maxPortLv||terrainCap,terrainCap))):Math.max(cur,Math.min(base.maxAirbaseLv||terrainCap,terrainCap));
const engineers=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching&&(isEngineerUnit(u)||u.templateKey==='garrison')).reduce((a,u)=>a+(u.manpower||0),0);
const heavy=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching).reduce((a,u)=>a+(u.equipment?.bulldozer||0)+(u.equipment?.grader||0),0);
// 小規模拡張（Lv0→1の応急設営・Lv1→2）は費用・工期を抑える（2026-12-20）。
// tier3小拠点は現地産出がほぼ無く、従来費用では輸送を何往復も重ねないと
// 着工できず死に拠点化していた。Lv2以上への大規模拡張は従来どおり。
// 国別難度は残す: 米設営隊（1942年〜）と工兵・重機の工期短縮は従来どおり効く。
const smallScale=cur===0?0.78:cur===1?0.82:1;
const round10=(v)=>Math.round(v/10)*10;
const cost={cement:round10((180+cur*140)*smallScale),iron:round10((120+cur*100)*smallScale),
manpower:round10((500+cur*350)*smallScale),skilled:round10((100+cur*70)*smallScale)};
cost.materialEquivalent=cost.cement+cost.iron;
const seabees=base.owner==='US'&&(state.eraYear||1935)>=1942?(usTotalWar(state)?1.45:1.15):1;
const smallDaysScale=cur===0?0.73:cur===1?0.80:1;
const occRate=global.SolomonStrategicEconomy?.occupationWorkRate?.(base)??1; // 占領逓減の工期接続（施設建設と同係数）
const days=Math.max(45,Math.round((150+cur*90)*smallDaysScale/(seabees*(1+Math.min(0.6,engineers/4000)+Math.min(0.4,heavy/30))*occRate)));
const mob=state.historical?.mobilization?.[base.owner]||{};const blockers=[];
// 実行側ガード: actorSide指定時は拠点所有者と一致しない操作を拒否（省略時は所有国運用）。
if(actorSide&&actorSide!==base.owner)blockers.push(`${base.short}は同盟国の拠点です。港湾・飛行場の拡張は同盟国が担当します。`);
if(kind==='port'&&(base.isPort===false||(base.canLand===false&&!base.riverPort)))blockers.push('内陸拠点では港湾拡張できません（河川港は拡張可）。');
if(kind==='airfield'&&base.maxAirType&&base.maxAirType!=='airfield')blockers.push('この拠点は水上機専用泊地で、滑走路は建設できません。');
// 上限Lvの水上機泊地→飛行場転換はairType変更のみ・Lv据え置きのため上限判定を免除（ジョンストン島等）。
const seaplaneConversion=kind==='airfield'&&base.airType==='seaplane'&&cur>=1&&cur>=max;
if(cur>=max&&!seaplaneConversion)blockers.push(`${base.short}の${kind==='port'?'港湾':'飛行場'}は最大Lv${max}です。`);
if((state.facilityQueue||[]).some(q=>q.baseId===base.id&&q.kind==='baseExpansion'&&q.expansionKind===kind))blockers.push('同じ拡張工事が進行中です。');
// 施工枠は施設建設・試掘と共通（民需工場Lv由来・最大3件同時）。見積もりにも枠不足を出す。
const queue=(state.facilityQueue||[]).filter(q=>q.baseId===base.id);
const civLv=Math.max(0,(base.industry?.civilianFactory||0)-(base.industryDamage?.civilianFactory||0));
const maxSlots=global.SolomonStrategicEconomy?.getFacilityConstructionSlots?.(base)??Math.min(3,Math.max(1,Math.ceil(civLv/2)));
if(queue.length>=maxSlots)blockers.push(`${base.short}の建設施工枠（最大${maxSlots}件同時）が満杯です。`);
if(cur>=2&&engineers<500)blockers.push(`大規模拡張には工兵・設営部隊500名以上が必要です（現地${Math.round(engineers)}名）。`);
if((base.cement||0)<cost.cement)blockers.push(`セメント不足（必要${cost.cement}・現在${Math.floor(base.cement||0)}・あと${Math.ceil(cost.cement-(base.cement||0))}）`);
if((base.iron||0)<cost.iron)blockers.push(`鉄鋼不足（必要${cost.iron}・現在${Math.floor(base.iron||0)}・あと${Math.ceil(cost.iron-(base.iron||0))}）`);
if((mob.manpower||0)<cost.manpower)blockers.push(`人的資源不足（必要${cost.manpower}名・現在${Math.round(mob.manpower||0)}名）`);
if((mob.skilled||0)<cost.skilled)blockers.push(`熟練工不足（必要${cost.skilled}名・現在${Math.round(mob.skilled||0)}名）`);
const targetLv=kind==='airfield'&&base.airType!=='airfield'?Math.max(1,cur):cur+1;
return{ok:!blockers.length,reason:blockers[0]||'',blockers,kind,cur,max,targetLv,days,cost,engineers,queueLength:queue.length,maxSlots,seaplaneConversion,
stock:{cement:Math.round(base.cement||0),iron:Math.round(base.iron||0),manpower:Math.round(mob.manpower||0),skilled:Math.round(mob.skilled||0)}};
}
function startBaseExpansion(state,base,kind,actorSide=null) {
const quote=baseExpansionQuote(state,base,kind,actorSide);
if(!quote.ok)return{ok:false,reason:quote.reason,quote};
if (!Array.isArray(state.facilityQueue)) state.facilityQueue=[];
const labor=consumeManpower(state,base.owner,{manpower:quote.cost.manpower,skilled:quote.cost.skilled});
if(!labor.ok)return{ok:false,reason:`建設労働力不足（${labor.reason}）`,quote};
base.cement-=quote.cost.cement; base.iron-=quote.cost.iron;
const job={id:nextFormationId('baseexp'),kind:'baseExpansion',expansionKind:kind,baseId:base.id,baseShort:base.short,owner:base.owner,
label:`${kind==='port'?(base.riverPort?'河川港':'港湾'):(base.airType!=='airfield'?'飛行場新設（水上機・不時着場からの転換）':'飛行場')} Lv.${quote.targetLv}`,targetLv:quote.targetLv,daysLeft:quote.days,totalDays:quote.days,cost:{cement:quote.cost.cement,iron:quote.cost.iron,manpower:quote.cost.manpower,skilled:quote.cost.skilled,materialEquivalent:quote.cost.materialEquivalent}};
state.facilityQueue.push(job);
return {ok:true,job,quote};
}
function completeBaseExpansion(state,job,base,logs,playerSide) {
if (job.expansionKind==='port') { const terrainCap={atoll:1,small_island:2,medium_island:4,major_island:5}[base.terrainSize]||5; base.portLv=Math.min(base.riverPort?Math.max(base.portLv||0,3):Math.max(base.portLv||0,Math.min(base.maxPortLv||terrainCap,terrainCap)),(base.portLv||0)+1,Number.isFinite(job.targetLv)?Math.max(base.portLv||0,job.targetLv):Infinity); base.beachThroughput=base.riverPort?0:Math.round(650+base.portLv*260);}
else { const terrainCap={atoll:1,small_island:2,medium_island:4,major_island:5}[base.terrainSize]||5; if(base.airType!=='airfield'){base.airType='airfield';base.airbaseLv=Math.max(1,base.airbaseLv||0);}else base.airbaseLv=Math.min(Math.max(base.airbaseLv||0,Math.min(base.maxAirbaseLv||terrainCap,terrainCap)),(base.airbaseLv||0)+1,Number.isFinite(job.targetLv)?Math.max(base.airbaseLv||0,job.targetLv):Infinity); base.runwayLength=(base.airbaseLv||0)*450;}
// 備蓄上限を新しい港/飛行場Lvへ即時追随させる
global.SolomonStrategicEconomy?.recalculateBaseIndustrialCapacity?.(base);
if (base.owner===playerSide) logs.push(`${base.short}の${job.label}が完成しました。`);
}
function recordLandingPreparation(fleet,base,points=1) {
if(!fleet||!base)return;
if(fleet.amphibPrep?.baseId!==base.id)fleet.amphibPrep={baseId:base.id,points:0};
fleet.amphibPrep.points=clamp((fleet.amphibPrep.points||0)+points,0,5);
}
function adjustAllocation(state,side,kind,key,delta){
// 検証をすべて終えて成功した後にのみ allocationAdjusted を立てる
// （失敗した調整で年代ドリフトが止まってしまわないようにする）。
if(!Number.isFinite(delta))return{ok:false,reason:'配分の変更量を選んでください。'};
if(!['steel','shipping'].includes(kind))return{ok:false,reason:'配分の種類を選んでください。'};
const h=ensureHistoricalSystems(state);
const target=kind==='shipping'?h.shipping[side]?.allocation:h.mobilization[side]?.steelAllocation;
if(!target||target[key]==null)return{ok:false,reason:'配分項目がありません。'};
const next=clamp(target[key]+delta,0.03,0.75),actual=next-target[key];
const others=Object.keys(target).filter(k=>k!==key),otherTotal=others.reduce((a,k)=>a+target[k],0);
if(otherTotal-actual<others.length*0.03)return{ok:false,reason:'他項目の最低配分を下回ります。'};
target[key]=next;
others.forEach(k=>{target[k]=Math.max(0.03,target[k]-actual*(target[k]/otherTotal));});
normalizeAllocationShares(target); // 正規化後も最低3%を割らない
if(actual!==0&&side===(state.playerSide||'JP')){
if(!h.allocationAdjusted||typeof h.allocationAdjusted!=='object')h.allocationAdjusted={steel:false,shipping:false};
h.allocationAdjusted[kind]=true;}
return{ok:true,allocation:{...target}};}
function airReadiness(state,owner,aircraftCount=0){const st=state||activeState;const h=st?.historical?.mobilization ? st.historical : ensureHistoricalSystems(st),mob=h?.mobilization?.[owner];if(!mob)return 1;
// 搭乗員は訓練済み総数。総航空機数（照合値）に対する充足率で効く
const totalAircraft=Number.isFinite(mob.lastAircraft)?mob.lastAircraft:aircraftCount;
const crewRatio=totalAircraft>0?clamp((mob.aircrew||0)/Math.max(1,totalAircraft*2.0),0.35,1.12):1;
const quality=0.55+(mob.aircrewQuality||60)/130;
const skilledRef=(MOBILIZATION_BASE[owner]?.skilled||500000)*MOB_INIT_FRAC.skilled;
const maintenance=clamp(0.72+((mob.skilled||0)/Math.max(1,skilledRef))*0.3,0.62,1.05);
return clamp(crewRatio*quality*maintenance,0.28,1.12);}
// 守備定数の年代成長: 定員（establishment）を年代・動員段階で引き上げ、
// 補充経路（予備備蓄消費・組織率希釈）で埋める。無償生成にしない。
// 倍率は史実動員比をゲーム尺度へ圧縮したもの（KNIL約2.4倍・仏印約2倍・タイ約3.5倍等）。
// 守備バランス定数（2026-12-16調整）: 倍率・役割別シェア・条件連動を一箇所に集約。
// 史実1941年12月（ゲーム尺度へ圧縮）: KNIL総量は民兵含め9万級だが正規守備は
// ジャワ集中、英マレー軍は約8.8万、比島USAFFEは比島軍含め15万級（装備劣弱）、
// 仏印約5万、タイ動員後数万。設計目標はNL45-55k/FR38-45k/TH30-36k/
// UK90-110k/AU55-70k/US地図内60-90k。首都集中を役割係数で緩め、
// 油田・前線・要地（パレンバン/マレー/比島/ダーウィン等）へ配分を寄せる。
// 陸軍総量の史実規模化（2026-12-17、docs/army-expansion-ships-2026-12-17.md）:
// 英印軍は1939年約20万→1945年8月250万超の志願軍拡大、満州国軍は1933年約11万→
// 1945年17〜22万（徴兵開始は1940年）、ソ連極東軍は国境紛争期に増強され対独戦で
// 抽出・頭打ち、1945年5月以降の東送で8月参戦時約158万へ。いずれも実数をそのまま
// 入れず、初期配置の圧縮率に合わせた倍率で骨格だけを表す。増えた定員は人的資源
// プール・装備備蓄・拠点糧食を実際に消費する補充経路でしか埋まらない。
const GARRISON_BALANCE={
unitCap:15000, // 単一ユニット上限（拠点合計ではない）
unitCapBySide:{UK:26000,SU:28000}, // 軍・地区集約部隊（英印軍地区・極東軍主力）の上限。英印軍は22,000→26,000
dispatchBaseCap:18000, // 前進派遣を含む拠点集中上限
dispatchBaseCapByBase:{delhi:40000,calcutta:40000,bombay:40000,madras:40000,karachi:40000,lahore:40000,
khabarovsk:90000,vladivostok:90000,chita:90000,irkutsk:60000,ussuriysk:60000}, // 後方軍管区・極東軍主力拠点
indiaBases:['delhi','calcutta','bombay','madras','karachi','lahore','ahmedabad','nagpur','hyderabad','bangalore','dibrugarh','imphal','chittagong','dimapur'],
// 英印軍本体（インド後方）の拡大倍率。マレー・ビルマ正面はUK一般倍率で抑え、
// 南方上陸が成立不能にならないよう前線集中を避ける（大半はインド・中東方面）。
indiaGrowth:[[1939,9,1.3],[1940,6,1.9],[1941,6,2.7],[1941,12,3.5],[1942,6,4.3],[1943,6,5.3],[1944,6,6.3],[1945,1,7.0]],
warBonus:0.06, // 交戦中の追加動員（成長段階自体が動員を表すため上乗せは控えめ。仏印は1940年6月以降無効）
mobilizationBonus:[0,0.02,0.04,0.06], // 動員Lv連動（実進行ではLv2が常態のため二重計上を抑える）
maxConditionBonus:0.10,
growth:{
NL:[[1939,9,1.25],[1940,5,1.5],[1941,7,1.65],[1941,12,1.75],[1943,1,1.9]],
FR:[[1939,9,1.25],[1940,6,1.6]], // 本国陥落後は補給途絶で成長停止
TH:[[1940,10,1.35],[1941,1,1.65],[1941,12,1.85],[1942,6,2.0]], // 第一段階は1940年10月の泰仏紛争動員
UK:[[1939,9,1.25],[1940,6,1.35],[1941,6,1.5],[1941,12,1.6],[1942,6,1.75],[1943,1,1.9],[1944,1,2.05],[1945,1,2.2]], // マレー・ビルマ正面（インド本体はindiaGrowth）
AU:[[1939,9,1.4],[1941,6,1.6],[1941,12,1.8],[1942,8,2.15]],
US:[[1940,9,1.8],[1941,7,2.6],[1941,12,3.2],[1943,1,4.2]], // 比島軍動員・米本土大増強を地図内へ圧縮
MAN:[[1937,7,1.15],[1940,4,1.5],[1941,12,1.8],[1943,1,2.15],[1945,1,2.0]], // 1940年徴兵開始で増勢。1945年倍率は2.5→2.0（実勢規模へ寄せる）。装備・練度は低めのまま
SU:[[1938,7,1.15],[1939,9,1.3],[1941,6,1.45],[1943,1,1.55],[1945,1,2.1],[1945,5,2.6]]}, // 張鼓峰・ノモンハン期増強→対独戦抽出で頭打ち（条件連動で1.3上限）→1945年東送
roleFactors:{
// 首都・後方集中の緩和
jakarta:0.85,bangkok:0.8,hanoi:0.8,haiphong:0.8,saigon:0.9,cam_ranh:0.9,delhi:0.8,lahore:0.8,calcutta:0.8,bombay:0.8,madras:0.8,karachi:0.85,
sydney:0.9,melbourne:0.9,auckland:0.9,wellington:0.9,seattle:0.95,san_francisco:0.95,san_diego:0.95,
// 前線・要地・油田への配分
batavia:1.35,balikpapan:1.3,tarakan:1.3,medan:1.2,soerabaja:1.1,makassar:1.15,ambon:1.15,menado:1.15,
singapore:1.25,kuala_lumpur:1.35,ipoh:1.35,penang:1.35,rangoon:1.3,hong_kong:1.15,kuching:1.3,miri:1.3,sandakan:1.3,
manila:1.25,baguio:0.85,davao:0.85,cebu:0.7,iloilo:0.7,zamboanga:0.7,legazpi:0.7,puerto_princesa:0.7,guam:1.3,pearl_harbor:1.1,
darwin:1.5,port_moresby:1.6,rabaul:1.6,cairns:1.2,townsville:1.15,
hat_yai:1.4,songkhla:1.4,prachuap:1.2,chumphon:1.1,kota_bharu:1.35,akyab:1.3,phnom_penh:1.1,clark:1.1,lingayen:1.1,kendari:1.1,pontianak:1.1,
yenangyaung:1.3,pekanbaru:1.2,kalewa:1.1,kuantan:1.3,pattani:1.4,tavoy:1.3,aparri:1.1,tacloban:0.9,semarang:1.1,bali:1.15,merauke:1.1,chiang_mai:1.1,khorat:1.1,kanchanaburi:1.15,da_nang:1.2,vientiane:1.15,
sanya:1.1,haikou:1.1,taipei:0.9,tianjin:1.1,okha:1.2,bandung:1.1,bintan:1.2,alor_setar:1.35,sabang:1.2,jolo:1.0,chittagong:1.2,dimapur:1.1,
xiamen:1.1,jiujiang:1.1,lianyungang:1.1,tangshan:1.1,yumen:1.2,baoshan:1.1,hanzhong:1.1,miyako:1.0,ishigaki:1.0,mokpo:1.0,
// 満州国軍の国境警備・ソ連極東軍の正面集団へ配分を寄せる
hailar:1.25,heihe:1.2,suifenhe:1.2,yanji:1.15,jiamusi:1.15,manzhouli:1.2,botanko:1.15,
vladivostok:1.15,khabarovsk:1.15,ussuriysk:1.2,chita:1.1,
// 拠点拡充第3段階（集約側と同係数で定員総量を保存。無守備件は将来用）
thursday_island:1.2,manokwari:1.0,ternate:1.15,qui_nhon:1.2,alice_springs:0.8,adak:1.0,kiska:1.0,kodiak:1.0,dili:1.1,kolombangara:1.0,
// 拠点拡充第4段階A（集約側と同係数で定員総量を保存。諒山はハノイ同等0.8、無守備件は将来用）
etorofu:1.0,amami_oshima:1.0,guisui:1.1,bengbu:1.1,yueyang:1.1,lang_son:0.8,savannakhet:1.15,meiktila:1.3,padang:1.2,labuan:1.2,jesselton:1.3,santa_isabel:1.0,port_blair:1.1,kokoda:1.0,
// 拠点拡充第4段階B（集約側と同係数で定員総量を保存。無守備のコールドベイは将来用）
los_angeles:0.95,portland:0.95,sitka:1.0,cold_bay:1.0,
sovetskaya_gavan:1.0,posyet:1.2,iman:1.2,borzya:1.1,alexandrovsk_sakhalinsky:1.2,birobidzhan:1.15,
// 拠点拡充第4段階C（集約側と同係数で定員総量を保存。無守備件は将来用）
saiki:1.0,zhangye:1.0,nakhon_si_thammarat:1.2,cagayan_de_oro:0.85,shemya:1.0,hilo:1.1,howland_baker:1.0}};
const GARRISON_GROWTH=GARRISON_BALANCE.growth;
// 前進派遣: 編成ジョブ経由（訓練期間・人的資源消費）で前進拠点へ派遣する。
// [年,月,陣営,拠点ID,テンプレート]
const FORWARD_DISPATCH=[
[1940,6,'UK','singapore','infantry_regiment'],[1941,3,'UK','kuala_lumpur','infantry_regiment'],
[1941,3,'UK','ipoh','infantry_battalion'],[1941,6,'UK','rangoon','infantry_regiment'],
[1941,6,'UK','penang','infantry_battalion'],[1941,9,'UK','kuala_lumpur','infantry_battalion'],
[1941,10,'UK','singapore','infantry_battalion'],
[1941,6,'US','guam','infantry_battalion'],
[1941,7,'US','manila','infantry_regiment'],[1941,7,'US','pearl_harbor','infantry_regiment'],
[1941,8,'US','baguio','infantry_regiment'],[1941,9,'US','davao','infantry_battalion'],
[1941,10,'US','manila','infantry_regiment'],[1941,10,'US','pearl_harbor','infantry_battalion'],
[1941,3,'AU','port_moresby','infantry_battalion'],[1941,3,'AU','rabaul','infantry_battalion'],
[1941,10,'AU','darwin','infantry_battalion'],[1941,10,'AU','port_moresby','infantry_battalion'],
[1941,6,'NL','batavia','infantry_battalion'],[1941,8,'NL','balikpapan','infantry_battalion'],
[1941,9,'NL','medan','infantry_battalion'],
[1940,11,'TH','hat_yai','infantry_battalion'],
[1939,10,'FR','da_nang','infantry_battalion'],
// 英印軍の師団新編（1940年5月の5個歩兵師団＋装甲師団合意以降の骨格。編成ジョブ経由で
// 人的資源・熟練工・装備・訓練期間を消費する。後方インドで編成し前線へは自動移動しない）
[1940,6,'UK','delhi','infantry_regiment'],[1941,3,'UK','lahore','infantry_regiment'],
[1941,9,'UK','calcutta','infantry_regiment'],[1942,3,'UK','bombay','infantry_regiment'],
[1942,9,'UK','madras','infantry_regiment'],[1943,3,'UK','delhi','infantry_regiment'],
[1943,9,'UK','calcutta','infantry_regiment'],[1944,3,'UK','lahore','infantry_regiment'],
// 満州国軍の徴兵・再編（1940年徴兵開始以降。関東軍の指導下で小規模編成を積む）
[1940,4,'MAN','hsinking','infantry_battalion'],[1940,10,'MAN','harbin','infantry_battalion'],
[1941,6,'MAN','mukden','infantry_battalion'],[1942,6,'MAN','hsinking','infantry_battalion'],
[1943,6,'MAN','harbin','infantry_battalion'],[1944,6,'MAN','mukden','infantry_battalion'],
// ソ連極東軍（ノモンハン期の増強と、1945年5月以降の東送。対独戦中の抽出は
// 条件連動の守備倍率上限・総兵力上限半減が別途効く）
[1939,9,'SU','khabarovsk','infantry_regiment'],[1941,6,'SU','vladivostok','infantry_regiment'],
[1945,5,'SU','khabarovsk','infantry_regiment'],[1945,6,'SU','chita','infantry_regiment'],
[1945,7,'SU','vladivostok','infantry_regiment']];

// === 装備充足率（カテゴリ別加重平均）と補充供給係数 ===
function equipmentProfileFor(unit){
if(unit?.equipmentNeedProfile&&typeof unit.equipmentNeedProfile==='object'
&&Object.values(unit.equipmentNeedProfile).some(v=>Number.isFinite(v)&&v>0))return unit.equipmentNeedProfile;
const cat=unit?.category||'infantry';
const formed=unit?.formedViaFormation||['new_formation','division_support'].includes(unit?.templateKey);
return {...(formed?EQUIPMENT_FILL_BALANCE.formationProfiles[cat]:null)
||EQUIPMENT_FILL_BALANCE.unitProfiles[cat]||EQUIPMENT_FILL_BALANCE.unitProfiles.infantry};}
const weaponCategoryCache=new Map();
function equipmentHeldByCat(unit){
const held={},eq=unit?.equipment||{},types=global.SolomonGround?.GROUND_WEAPON_TYPES;
for(const k in eq){const c=eq[k],n=Number.isFinite(c)?Math.max(0,c):0;if(n<=0)continue;
let cat=weaponCategoryCache.get(k);
if(cat===undefined){cat=types?.[k]?.category||'infantryWeapon';weaponCategoryCache.set(k,cat);}
held[cat]=(held[cat]||0)+n;}
return held;}
function equipmentNeedsOf(unit){
const men=Math.max(0,unit?.manpower||0),profile=equipmentProfileFor(unit),needs={};
Object.entries(profile).forEach(([cat,per1000])=>{
if(Number.isFinite(per1000)&&per1000>0)needs[cat]=Math.max(0.5,Math.min(per1000,EQUIPMENT_FILL_BALANCE.needCapPer1000[cat]||per1000)*men/1000);});
return needs;}
function initialEquipmentFill(unit,base=null){
let fill=EQUIPMENT_FILL_BALANCE.initialFill[unit?.owner]??0.75;
const name=unit?.name||'';
if(unit?.owner==='CN'){
if(/第87師|第88師|教導|中央軍|装甲部隊/.test(name))fill=0.72;
else if(/東北軍|張学良|広西/.test(name))fill=0.62;
else if(/宋哲元|韓復榘|晋綏|広東|川軍|陝西|馬家|滇軍|何鍵|湖南軍|傅作義|盛世才|新疆軍|寧夏軍|劉湘|龍雲|楊虎城|陳済棠|閻錫山/.test(name))fill=0.48;}
if(unit?.owner==='US'&&base&&['manila','davao','cebu','iloilo','zamboanga','baguio','legazpi','puerto_princesa','clark','lingayen','guam','aparri','tacloban','jolo','cagayan_de_oro'].includes(base.id))fill=0.62; // 比島軍・現地守備の装備劣弱（カガヤン・デ・オロは第4段階C監査2026-12-26で追加）
if(unit?.owner==='US'&&base&&['pearl_harbor','dutch_harbor','midway','wake','hilo'].includes(base.id))fill=0.85; // ヒロもハワイ守備として同率（第4段階C監査2026-12-26）
if(unit?.owner==='UK'&&/英印軍/.test(name))fill=0.82;
if(unit?.owner==='AU'&&/市民軍|警備/.test(name))fill=0.72;
if(unit?.owner==='NL'&&/民兵/.test(name))fill=0.62;
return clamp(fill,0.15,1);}
function computeEquipmentFill(unit){
if(!unit)return 1;
const needs=equipmentNeedsOf(unit),held=equipmentHeldByCat(unit),credit=unit.equipmentCreditByCat||{};
let weighted=0,weightTotal=0;
Object.entries(needs).forEach(([cat,need])=>{
const w=EQUIPMENT_FILL_BALANCE.categoryWeights[cat]||1;
const have=(held[cat]||0)+Math.max(0,Number.isFinite(credit[cat])?credit[cat]:0);
weighted+=w*clamp(have/Math.max(0.5,need),0,1);weightTotal+=w;});
const fill=weightTotal>0?clamp(weighted/weightTotal,0,1):1;
unit.equipmentFill=fill;
return fill;}
// 初回のみ抽象保有を初期充足まで補う。既存の equipmentFill がある旧セーブは
// その値を基準にし、戦闘で失った分まで遡って復活させない範囲で移行する。
function ensureEquipmentFill(unit,base=null){
if(!unit)return 1;
if(!unit.equipmentNeedProfile)unit.equipmentNeedProfile=equipmentProfileFor(unit);
if(!unit.equipmentFillSeeded){
const baseline=Number.isFinite(unit.equipmentFill)?clamp(unit.equipmentFill,0,1):initialEquipmentFill(unit,base);
unit.equipmentFillBaseline=baseline;
const needs=equipmentNeedsOf(unit),held=equipmentHeldByCat(unit),credit={};
Object.entries(needs).forEach(([cat,need])=>{
const short=Math.max(0,need*baseline-(held[cat]||0));
if(short>0.01)credit[cat]=Number(short.toFixed(2));});
unit.equipmentCreditByCat=credit;
unit.equipmentFillSeeded=true;
const fill=computeEquipmentFill(unit);
if(fill>unit.equipmentFillBaseline)unit.equipmentFillBaseline=fill; // 初期状態を基準にし無料ボーナスにしない
return fill;}
if(!unit.equipmentCreditByCat||typeof unit.equipmentCreditByCat!=='object')unit.equipmentCreditByCat={};
Object.keys(unit.equipmentCreditByCat).forEach(cat=>{
const v=unit.equipmentCreditByCat[cat];
if(!Number.isFinite(v)||v<=0)delete unit.equipmentCreditByCat[cat];});
if(!Number.isFinite(unit.equipmentFillBaseline))unit.equipmentFillBaseline=Number.isFinite(unit.equipmentFill)?clamp(unit.equipmentFill,0,1):initialEquipmentFill(unit,base);
return computeEquipmentFill(unit);}
function equipmentShortfall(unit,targetFill=null,state=null){
ensureEquipmentFill(unit);
let target=targetFill==null?Math.max(unit.equipmentFillBaseline??0.9,EQUIPMENT_FILL_BALANCE.replenishTarget):targetFill;
// 仏印自活減衰: 回復目標自体が年々下がる（日本補給網接続時は0.75まで回復可）
if(targetFill==null&&unit.owner==='FR'&&state){
const frTarget=frReplenishTarget(state);
if(frTarget!=null)target=Math.min(target,frTarget);}
const needs=equipmentNeedsOf(unit),held=equipmentHeldByCat(unit),credit=unit.equipmentCreditByCat||{},out={};
Object.entries(needs).forEach(([cat,need])=>{
const have=(held[cat]||0)+Math.max(0,credit[cat]||0);
const short=Math.max(0,Math.ceil(need*target-have));
if(short>0)out[cat]=short;});
return out;}
function equipmentFillDetail(unit,base=null){
ensureEquipmentFill(unit,base);
const needs=equipmentNeedsOf(unit),held=equipmentHeldByCat(unit),credit=unit.equipmentCreditByCat||{};
const categories=Object.entries(needs).map(([cat,need])=>{
const have=(held[cat]||0)+Math.max(0,credit[cat]||0);
return {cat,label:EQUIPMENT_FILL_BALANCE.categoryLabels[cat]||cat,need:Math.round(need),held:Math.round(have),fill:clamp(have/Math.max(0.5,need),0,1)};})
.sort((a,b)=>a.fill-b.fill);
return {fill:unit.equipmentFill,baseline:unit.equipmentFillBaseline,categories,
shortest:categories[0]||null};}
// 戦力への反映: 初期充足はテンプレート品質・代表装備に既に織り込まれているため、
// 基準からの変化分だけを 0.7+0.3×充足率 の形で効かせる（初期バランス不変）。
function equipmentCombatFactor(unit){
if(!unit)return 1;
ensureEquipmentFill(unit);
const base=clamp(unit.equipmentFillBaseline??unit.equipmentFill,0,1);
return clamp((0.7+0.3*unit.equipmentFill)/(0.7+0.3*base),0.65,1.15);}
// 戦闘・爆撃・上陸損害で抽象保有も失う（実装備の個別損失は各戦闘処理側）
function applyEquipmentAttrition(unit,casualtyRate){
if(!unit||!(casualtyRate>0))return unit?.equipmentFill??1;
ensureEquipmentFill(unit);
const lossFrac=clamp(casualtyRate*EQUIPMENT_FILL_BALANCE.attritionCreditMul,0,0.95);
Object.keys(unit.equipmentCreditByCat||{}).forEach(cat=>{
unit.equipmentCreditByCat[cat]=Number(Math.max(0,unit.equipmentCreditByCat[cat]*(1-lossFrac)).toFixed(2));
if(unit.equipmentCreditByCat[cat]<=0.01)delete unit.equipmentCreditByCat[cat];});
return computeEquipmentFill(unit);}
// 補充供給係数: 後方再編成・船腹・護衛・前線配分・定期輸送・供与ルート・鉄道で決まる。
// 投資すれば国別難度を克服できる（係数上限は1.5）。
// 判断13: オフマップ北方節点（マガダン=ダリストロイ金、ヤクーツク=ALSIB空路）の
// ソ連補充供給係数。金は外貨→輸入装備、ALSIBは米ソ共同交戦下の空輸として効く。
// ALSIBは米ソ交戦・フェアバンクス喪失で止まり、1946年以降は失効する。合計上限は約1.10。
function offmapNorthSupplyFactor(state,owner){
if(owner!=='SU')return 1;
const h=state?.historical||{}; let f=1;
if(h.flags?.dalstroyGold)f*=1.03;
// ALSIBはフェアバンクス（引渡し地点）の米国保持が継続条件で、1946年以降は失効する
// （ダリストロイ分は維持。2026-12-25に沿岸4拠点判定から結び直し）
const fairbanksHeld=(state?.bases||[]).some(b=>b.id==='fairbanks'&&b.owner==='US');
if(h.flags?.alsibRoute&&fairbanksHeld&&(state?.eraYear||1935)<1946&&!isWarPair('US','SU',state))f*=1.06;
return Math.min(1.10,f);}
function replenishmentSupplyFactor(state,base,unit,arrivalRateOverride=null){
const owner=unit?.owner||base?.owner;
const prof=EQUIPMENT_FILL_BALANCE.replenishment[owner]||{shippingSensitivity:0.6};
const h=state?.historical?.shipping?state.historical:ensureHistoricalSystems(state);
const ship=h?.shipping?.[owner],shipBase=SHIPPING_BASE[owner]?.cargo||0;
const shippingRatio=ship&&shipBase>0?clamp((ship.cargo||0)/shipBase,0,1.6):1;
const frontlineAlloc=ship?.allocation?.frontline??0.20;
const escortAlloc=h?.mobilization?.[owner]?.steelAllocation?.escort??0.08;
const escortFactor=clamp(0.75+escortAlloc*3.0,0.75,1.45); // 初期8%で約1.0、護衛配分を上げると効く
// 定期輸送船団がこの拠点へ運航していれば補給線として効く
const convoyBonus=(state?.autoConvoys||[]).some(ac=>ac.owner===owner&&!ac.suspended
&&(ac.fromBaseId===base?.id||ac.toBaseId===base?.id))?1.18:1;
const rawShipping=clamp((0.30+0.70*shippingRatio*(ship?.efficiency??1))
*(0.72+frontlineAlloc*1.4)*escortFactor*convoyBonus,0.12,1.45);
const sens=prof.shippingSensitivity??0.6;
let factor=1-sens*(1-rawShipping);
const homeland=global.SolomonStrategicWorld?.isHomelandBase?.(base,owner);
// 後方再編成は本土・大陸陣営の工場拠点・船腹が保たれた大港湾のみ（占領した前線工場は後方にしない）
const rear=Boolean(base&&!base.groundBattle?.active&&!hostilePresentAt(state,base,owner)
&&(homeland||((base.industry?.militaryFactory||0)>0&&base.owner===owner
&&['UK','SU','CN','CCP','DE','IT','TH','MAN'].includes(owner))
||((base.portLv||0)>=3&&base.owner===owner&&['JP','US','UK','AU'].includes(owner)&&shippingRatio>=0.55)));
if(rear)factor=Math.max(factor,1.15);
else if(base&&(base.food||0)<=0)factor*=0.45;
else if(base&&(base.ammo||0)<=0)factor*=0.75;
// 大陸内陸は鉄道容量、英国インドは現地生産、中国は供与ルート開閉が効く
if(['CN','CCP','SU','TH','MAN','DE','IT'].includes(owner))factor*=clamp(0.65+0.45*(railCapacityFactor(state,owner)||1),0.6,1.15);
if(owner==='UK'&&base&&['delhi','bombay','calcutta','madras','karachi','lahore','ahmedabad','nagpur','hyderabad','bangalore','colombo','trincomalee'].includes(base.id))factor=Math.max(factor,0.95);
if(owner==='CN'){
const activeRoutes=Object.values(state?.aidRoutes||{}).filter(r=>r.active&&!r.blocked).length;
factor*=clamp(0.55+0.16*activeRoutes,0.55,1.15);}
if(owner==='FR'&&conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff)){
// 本国陥落・補給途絶で自活（×0.30）。日本進駐で補給網へ接続すれば×0.55まで回復するが、
// 日本の船腹占有・糧食消費と引き換えで、供給品質（船腹・糧食充足）でさらに減衰する。
if(frJapanLinked(state)){
const quality=clamp(state.historical?.conditionLinkage?.frLinkQuality??0.8,0,1);
factor*=CONDITION_LINKAGE.fr.isolatedSupplyMul
+(CONDITION_LINKAGE.fr.linkedSupplyMul-CONDITION_LINKAGE.fr.isolatedSupplyMul)*quality;}
else factor*=CONDITION_LINKAGE.fr.isolatedSupplyMul;}
if(owner==='NL'&&((state?.eraYear||1935)>1940||((state?.eraYear||1935)===1940&&(state?.eraMonth||1)>=5)))factor*=0.65; // 本国占領・現地自給
factor*=offmapNorthSupplyFactor(state,owner); // 判断13: ダリストロイ金・ALSIB空路（SUのみ）
const order=unit?.operationOrder||'defense';
factor*=EQUIPMENT_FILL_BALANCE.frontlineOrderMul[order]??1;
// 封鎖: 拠点の補給到達率を感応度付きで掛ける（孤立拠点は補充も細る）
const arrivalRate=arrivalRateOverride!=null?arrivalRateOverride:(base?supplyArrivalRate(state,owner,base.id):1);
factor*=SEA_BLOCKADE_BALANCE.replenishBase+SEA_BLOCKADE_BALANCE.replenishSens*arrivalRate;
return {factor:clamp(factor,0.08,1.5),rear,shippingRatio,rawShipping,arrivalRate};}
function processGarrisonGrowth(state,logs=[]){
const h=ensureHistoricalSystems(state);
const y=state.eraYear||1935,m=state.eraMonth||1;
const reached=(yy,mm)=>y>yy||(y===yy&&m>=mm);
const monthsSince=(yy,mm)=>(y-yy)*12+(m-mm);
(state.bases||[]).forEach(base=>{
// 英印軍本体（インド後方）は志願軍拡大の倍率、マレー・ビルマ正面はUK一般倍率
const stages=(base.owner==='UK'&&GARRISON_BALANCE.indiaBases.includes(base.id))
?GARRISON_BALANCE.indiaGrowth:GARRISON_GROWTH[base.owner];
if(!stages||base.groundBattle?.active)return;
if(hostilePresentAt(state,base,base.owner))return; // 敵同居中は成長延期
let factor=1;
stages.forEach(([yy,mm,f])=>{if(reached(yy,mm))factor=f;}); // 最新段階の倍率（後年低下も反映）
// 条件連動: 米国1941年12月以降・ソ連1945年増強は交戦条件付き（考証文書参照）
factor=conditionalGarrisonFactor(state,base.owner,factor);
if(factor<=1)return;
// 条件連動: 交戦・動員段階で追加動員する。仏印は1940年6月以降補給途絶で無効。
const atWar=FACTIONS.some(o=>o!==base.owner&&isWarPair(base.owner,o,state));
const frCutoff=base.owner==='FR'&&(y>1940||(y===1940&&m>=6));
const mobLevel=clamp(Math.round(h.mobilization?.[base.owner]?.level||0),0,3);
const conditionBonus=frCutoff?0:Math.min(GARRISON_BALANCE.maxConditionBonus,
(atWar?GARRISON_BALANCE.warBonus:0)+(GARRISON_BALANCE.mobilizationBonus[mobLevel]||0));
const roleFactor=GARRISON_BALANCE.roleFactors[base.id]||1;
factor=factor*roleFactor*(1+conditionBonus);
(base.groundUnits||[]).forEach(unit=>{
if(unit.owner!==base.owner||unit.marching||unit.formedViaFormation)return;
// 初期配置のみ明示フラグで対象化。旧セーブは既存garrisonBaseEst保有を対象とみなす互換。
const eligible=unit.initialGarrison===true||(unit.initialGarrison===undefined&&Number.isFinite(unit.garrisonBaseEst));
if(!eligible)return;
assignUnitTemplate(unit,base);
if(!Number.isFinite(unit.garrisonBaseEst))unit.garrisonBaseEst=unit.establishment||unit.manpower||0;
// 上限は単一ユニット15,000名（軍・地区集約部隊は陣営別上限）。切り捨てで丸め超過を防ぐ
const goal=Math.min(GARRISON_BALANCE.unitCapBySide?.[base.owner]||GARRISON_BALANCE.unitCap,
Math.floor(unit.garrisonBaseEst*factor));
const cur=unit.establishment||0;
if(goal<cur){
// 条件連動の失効（仏印補給途絶・停戦・動員解除）で定員が永久に残るラチェットを防ぐ。
// 現在兵力を下回る定員にはしない（補充先を失わせるだけに留める）。
unit.establishment=Math.max(goal,Math.min(cur,unit.manpower||0));}
else if(goal>cur){
// 奪還直後のキャッチアップ平滑化: 1ターンあたり基礎定員の8%（最低250名）まで
const step=Math.max(250,Math.round(unit.garrisonBaseEst*0.08));
unit.establishment=Math.min(goal,cur+step);unit.garrisonGrowth=true;}
});});
// 前進派遣（所有者が変わった拠点・交戦中・敵同居は延期。期限18か月で失効）
if(!h.garrisonDispatchDone||typeof h.garrisonDispatchDone!=='object')h.garrisonDispatchDone={};
if(!h.garrisonDispatchNotified||typeof h.garrisonDispatchNotified!=='object')h.garrisonDispatchNotified={};
const playerSide=state.playerSide||'JP';
FORWARD_DISPATCH.forEach(([yy,mm,side,baseId,tpl],idx)=>{
const key=`${side}:${baseId}:${yy}-${mm}:${idx}`;
// 米国前進派遣は緊張度連動: 禁輸Lv2以上・関係悪化・交戦がなければ6〜12か月遅れる。
// 外交で緊張を下げれば米軍の前進増強を遅らせられる。
const delayMonths=side==='US'&&!usTensionHigh(state)?CONDITION_LINKAGE.us.forwardDispatchDelayMonths:0;
if(h.garrisonDispatchDone[key]||monthsSince(yy,mm)<delayMonths)return;
const base=(state.bases||[]).find(b=>b.id===baseId);
const expired=monthsSince(yy,mm)>18+delayMonths;
if(expired){
h.garrisonDispatchDone[key]='expired';
if(side===playerSide)logs.push(`${base?.short||baseId}への前進派遣の時機を逸しました（期限18か月）。必要なら手動で編成してください。`);
return;}
if(!base||base.owner!==side||base.groundBattle?.active||hostilePresentAt(state,base,side))return;
const tplDef=allFormationTemplates()[tpl];
const menAtBase=(base.groundUnits||[]).filter(u=>u.owner===side).reduce((a,u)=>a+Math.max(u.manpower||0,u.establishment||0),0)
+(state.facilityQueue||[]).filter(q=>q.kind==='unitFormation'&&q.baseId===baseId).reduce((a,q)=>a+(q.manpower||0)+(q.supportManpower||0),0);
if(menAtBase+(tplDef?.manpower||0)>(GARRISON_BALANCE.dispatchBaseCapByBase?.[baseId]||GARRISON_BALANCE.dispatchBaseCap))return; // 拠点集中上限（後方軍管区は別枠）
if(side===playerSide){
// プレイヤー陣営は自動で人的資源を消費せず、通知のみ（編成は手動判断）
if(!h.garrisonDispatchNotified[key]){
h.garrisonDispatchNotified[key]=true;
logs.push(`${base.short}へ${tplDef?.label||tpl}級の増強派遣が史実時期を迎えました。自軍拠点から編成してください（期限は約18か月）。`);}
return;}
const load=aiFormationLoad(state,side);
if(load.total+load.queued+(tplDef?.manpower||0)>load.cap)return; // 総兵力上限判定
const r=startUnitFormation(state,baseId,tpl);
if(r.ok)h.garrisonDispatchDone[key]=true;
});
}
// 条件連動のターン処理: 仏印自活減衰（装備老朽化・航空減耗）と
// 日本進駐接続のコスト（船腹占有・糧食消費）。1ターンに1回だけ効く。
function processConditionLinkage(state,_logs=[]){
const h=ensureHistoricalSystems(state);
if(!h.conditionLinkage||typeof h.conditionLinkage!=='object')h.conditionLinkage={};
const rec=h.conditionLinkage;
const turn=state.currentTurn||1;
if(rec.lastTurn===turn)return rec;
rec.lastTurn=turn;
const jpShip=h.shipping?.JP;
if(jpShip)jpShip.conditionOccupiedTonnage=0;
if(!conditionAtLeast(state,...CONDITION_LINKAGE.fr.cutoff)){rec.frLinkQuality=null;return rec;}
const linked=frJapanLinked(state);
const frMen=(state.bases||[]).reduce((a,b)=>a+(b.groundUnits||[])
.filter(u=>u.owner==='FR').reduce((x,u)=>x+Math.max(0,u.manpower||0),0),0);
// 日本補給網接続: 糧食を実際に消費し、船腹を占有する。賄えなければ接続品質が下がる。
if(linked){
const foodNeed=Math.round(CONDITION_LINKAGE.fr.japanFoodPerTurnBase
+frMen/10000*CONDITION_LINKAGE.fr.japanFoodPerTurnPer10000Men);
let left=foodNeed;
(state.bases||[]).filter(b=>(b.owner==='JP'||b.accessOwner==='JP')&&(b.food||0)>0)
.sort((a,b)=>(b.food||0)-(a.food||0)).forEach(b=>{
if(left<=0)return;const take=Math.min(left,Math.floor(b.food||0));b.food-=take;left-=take;});
const foodCover=foodNeed>0?clamp((foodNeed-left)/foodNeed,0,1):1;
const cargo=Math.max(0,jpShip?.cargo||0);
const shippingCover=clamp(cargo/Math.max(1,CONDITION_LINKAGE.fr.japanShippingOccupiedTonnage*8),0,1);
rec.frLinkQuality=clamp(Math.min(foodCover,0.35+0.65*shippingCover),0,1);
rec.frFoodConsumed=(rec.frFoodConsumed||0)+(foodNeed-left);
rec.frFoodNeedPerTurn=foodNeed;
if(jpShip)jpShip.conditionOccupiedTonnage=CONDITION_LINKAGE.fr.japanShippingOccupiedTonnage;
}else{rec.frLinkQuality=null;rec.frFoodNeedPerTurn=0;}
// 装備老朽化: 抽象保有クレジットが年率で減る（共食い整備・代替燃料の限界）。
// 実装備そのものは消さず、充足率の低下として効く。接続時は整備が回り減耗が鈍る。
const frTarget=frReplenishTarget(state);
(state.bases||[]).forEach(base=>{(base.groundUnits||[]).filter(u=>u.owner==='FR').forEach(unit=>{
ensureEquipmentFill(unit,base);
const excess=!linked&&frTarget!=null?Math.max(0,(unit.equipmentFill??1)-frTarget):0;
const agingRate=((linked?CONDITION_LINKAGE.fr.linkedAgingAnnualRate:CONDITION_LINKAGE.fr.agingAnnualRate)
 +excess*CONDITION_LINKAGE.fr.excessAgingAnnualRate)*3/365;
Object.keys(unit.equipmentCreditByCat||{}).forEach(cat=>{
unit.equipmentCreditByCat[cat]=Number(Math.max(0,unit.equipmentCreditByCat[cat]*(1-agingRate)).toFixed(3));
if(unit.equipmentCreditByCat[cat]<=0.01)delete unit.equipmentCreditByCat[cat];});
// 抽象保有が無い部隊でも老朽化が効くよう、実装備へ端数繰り越しで減耗させる
const heldTotal=Object.values(unit.equipment||{}).reduce((a,c)=>a+Math.max(0,c||0),0);
unit.conditionAgingDebt=(Number.isFinite(unit.conditionAgingDebt)?unit.conditionAgingDebt:0)+heldTotal*agingRate;
let remove=Math.floor(unit.conditionAgingDebt);
unit.conditionAgingDebt=Number((unit.conditionAgingDebt-remove).toFixed(4));
Object.keys(unit.equipment||{}).sort((a,b)=>(unit.equipment[b]||0)-(unit.equipment[a]||0)).forEach(k=>{
if(remove<=0)return;const take=Math.min(remove,Math.floor(unit.equipment[k]||0));
unit.equipment[k]-=take;remove-=take;if(unit.equipment[k]<=0)delete unit.equipment[k];});
computeEquipmentFill(unit);});});
// 航空減耗: 整備不良で年率約15%（接続時5%）。端数は繰り越し、機体が湧かない。
const airRate=(linked?CONDITION_LINKAGE.fr.linkedAirAttritionAnnualRate:CONDITION_LINKAGE.fr.airAttritionAnnualRate)*3/365;
const decayAir=(holder)=>{
if(!holder.airUnits||typeof holder.airUnits!=='object')return;
if(!holder.conditionAirAttrition||typeof holder.conditionAirAttrition!=='object')holder.conditionAirAttrition={};
Object.keys(holder.airUnits).forEach(k=>{
const n=Math.max(0,holder.airUnits[k]||0);if(n<=0)return;
const carry=(Number.isFinite(holder.conditionAirAttrition[k])?holder.conditionAirAttrition[k]:0)+n*airRate;
const lost=Math.min(n,Math.floor(carry));
holder.conditionAirAttrition[k]=Number((carry-lost).toFixed(4));
if(lost>0){holder.airUnits[k]=n-lost;if(holder.airUnits[k]<=0)delete holder.airUnits[k];
rec.frAirAttritionTotal=(rec.frAirAttritionTotal||0)+lost;}});};
(state.bases||[]).filter(b=>b.owner==='FR').forEach(decayAir);
(state.fleets||[]).filter(f=>f.owner==='FR').forEach(f=>(f.ships||[]).filter(sh=>!sh.sunk).forEach(decayAir));
return rec;}
function processGroundReplenishment(state,logs){
 // 補充は予備兵力プールと訓練・輸送の処理能力（陣営あたり上限）の両方に制限される。
 // 欠員率の高い部隊から優先して補充し、新兵混入で組織率・経験・装備充足が薄まる。
 // 装備は備蓄在庫から実装備を引き当てて基準充足まで回復する（備蓄が空なら希釈したまま）。
 // 国別難度（EQUIPMENT_FILL_BALANCE.replenishment）と供給係数（船腹・護衛・前線配分・
 // 定期輸送・後方再編成・供与ルート）で速度が決まり、補給投資で克服できる。
 const h=ensureHistoricalSystems(state);
 const byOwner={};
 (state.bases||[]).forEach(base=>{(base.groundUnits||[]).forEach(unit=>{
 assignUnitTemplate(unit,base);
 ensureEquipmentFill(unit,base);
 if(unit.disarmed)return; // 武装解除・抑留中の部隊は補充・再編成しない
if((unit.owner!==base.owner&&!isAlliedPair(unit.owner,base.owner,state)&&base.accessOwner!==unit.owner)||unit.marching)return;
 if((base.food||0)<=0||base.groundBattle?.active||hostilePresentAt(state,base,unit.owner))return;
 const target=unit.establishment||unit.manpower||0;
 let fillGoal=unit.garrisonGrowth?1:0.92;
 if(unit.owner==='UK'&&(state.eraYear||1935)>=1944&&!unit.garrisonGrowth)fillGoal=0.85; // 英国の人的上限（合併で定員維持）
 if(unit.owner==='AU'&&(state.eraYear||1935)>=1944&&!unit.garrisonGrowth)fillGoal=CONDITION_LINKAGE.au.fillGoalFrom1944; // 豪州の人的上限
 const menDeficit=(unit.manpower||0)<target*fillGoal;
 const eqShort=Object.keys(equipmentShortfall(unit,null,state)).length>0;
 if(!menDeficit&&!eqShort)return;
 (byOwner[unit.owner]=byOwner[unit.owner]||[]).push({unit,base,target,fillGoal,
 fill:target>0?(unit.manpower||0)/target:1,eqFill:unit.equipmentFill});
 });});
 Object.entries(byOwner).forEach(([owner,list])=>{
 const mob=h.mobilization[owner];if(!mob)return;
 const prof=EQUIPMENT_FILL_BALANCE.replenishment[owner]||{manpower:1,equipment:1,recruitExp:35};
 const scale=(MOBILIZATION_BASE[owner]?.manpower||1000000)/4200000;
 let manpowerMul=prof.manpower;
 if(owner==='UK'&&(state.eraYear||1935)>=1944)manpowerMul*=0.75; // 英本土の人的上限。英印軍の志願兵拡大が一部を相殺する
 if(owner==='AU'&&(state.eraYear||1935)>=1944)manpowerMul*=CONDITION_LINKAGE.au.manpowerMulFrom1944;
 let throughput=Math.round(([1800,3200,5200,6500][mob.level||0])*scale*manpowerMul*(1-(mob.fatigue||0)/200));
 let equipThroughput=Math.round(48*scale*prof.equipment);
 const pool=global.SolomonStrategicStockpile?.getFactionStockpile?.(state,owner);
 const types=global.SolomonGround?.GROUND_WEAPON_TYPES||{};
 list.sort((a,b)=>(a.fill+a.eqFill)-(b.fill+b.eqFill));
 let totalAdded=0,totalEquip=0;
 // 到達率表は陣営ごとに1回だけ引く（軽量化2026-12-29）。補充で変わる署名入力は
 // 兵員数だけで、守備数は敵所有拠点の圧力にしか効かないため、自軍・同盟・中立
 // 拠点の部隊では結果不変。敵所有拠点（使用権駐留）の部隊が混ざる陣営だけ
 // 従来どおり部隊ごとに引く。
 const arrivalByBase=list.some(({base})=>base&&isWarPair(owner,base.owner,state))
 ?null:(seaSupplyArrival(state,owner)?.byBase||{});
 for(const {unit,base,target,fillGoal} of list){
 const supply=replenishmentSupplyFactor(state,base,unit,
 arrivalByBase?(arrivalByBase[base?.id]?.rate??1):null);
 const refitMul=supply.rear?EQUIPMENT_FILL_BALANCE.refitManpowerMul:1;
 // 人的補充（供給係数と後方再編成で部隊あたり上限が変わる）
 if(throughput>0&&(mob.manpower||0)>0){
 const deficit=Math.max(0,Math.round(target*(fillGoal||0.92))-(unit.manpower||0));
 const perUnitCap=Math.max(10,Math.round((unit.garrisonGrowth?Math.max(300,target*0.06)
 :Math.min(300,Math.max(30,target*0.03)))*supply.factor*refitMul));
 const add=Math.min(perUnitCap,deficit,throughput,Math.floor(mob.manpower||0));
 if(add>0){
 const before=unit.manpower||0;
 unit.manpower=before+add;mob.manpower-=add;throughput-=add;totalAdded+=add;
 const dilution=add/Math.max(1,unit.manpower);
 unit.orgPct=clamp((unit.orgPct??80)*(1-dilution*0.5)-dilution*8,20,100);
 unit.experience=clamp(((unit.experience||60)*before+(prof.recruitExp??35)*add)/Math.max(1,unit.manpower),20,100);
 computeEquipmentFill(unit); // 必要数が増え装備充足が薄まる
 }}
 // 装備補充: 備蓄在庫から不足カテゴリへ引き当てる（基準充足まで）
 if(pool&&equipThroughput>0){
 const shortfall=equipmentShortfall(unit,null,state);
 const cats=Object.entries(shortfall).sort((a,b)=>b[1]-a[1]);
 let unitCap=Math.round(Math.max(1,(unit.manpower||0)/1000)
 *supply.factor*(supply.rear?EQUIPMENT_FILL_BALANCE.refitEquipmentMul:1)*prof.equipment);
 for(const [cat,short] of cats){
 if(unitCap<=0||equipThroughput<=0)break;
 // プール内の該当カテゴリ装備を在庫の多い順に使う（他陣営専用・未解禁は備蓄に無い前提）
 const keys=Object.entries(pool.weapons||{})
 .filter(([k,c])=>c>0&&types[k]?.category===cat&&!types[k]?.needsEmplacement)
 .sort((a,b)=>b[1]-a[1]);
 let shortLeft=short;
 for(const [k] of keys){
 if(unitCap<=0||equipThroughput<=0||shortLeft<=0)break;
 const move=Math.min(shortLeft,unitCap,equipThroughput,Math.floor(pool.weapons[k]||0));
 if(move<=0)continue;
 pool.weapons[k]-=move;if(pool.weapons[k]<=0)delete pool.weapons[k];
 unit.equipment=unit.equipment||{};
 unit.equipment[k]=(unit.equipment[k]||0)+move;
 unitCap-=move;equipThroughput-=move;totalEquip+=move;shortLeft-=move;
 }}
 computeEquipmentFill(unit);
 }
 // 後方再編成中は組織率も少しずつ回復する（前線張り付けとの選択に意味を持たせる）
 if(supply.rear&&(unit.operationOrder==='wait'||unit.operationOrder==='defense'))
 unit.orgPct=clamp((unit.orgPct??80)+1.5,20,95);
 }
 if(owner===(state.playerSide||'JP')&&totalAdded>0&&(mob.manpower||0)<30000&&(state.currentTurn%10===0)){
 logs.push(`【人的資源逼迫】予備兵力が${Math.round(mob.manpower)}名まで低下し、部隊補充が制限されています（今ターン補充${totalAdded}名）。`);
 }
 if(owner===(state.playerSide||'JP')&&totalEquip>0&&(state.currentTurn%20===0)){
 logs.push(`【装備補充】備蓄在庫から前線・後方部隊へ装備${totalEquip}門/両を引き当てました（不足分は生産・船腹・護衛への投資で賄えます）。`);
 }
 });
}
// 中間目標6件（ステップ3見直し）:
// - capture型は期間内に一度でも条件を満たせば達成（早期達成可）。hold型は期限時点の保持で判定。
// - 太平洋戦争を開戦していない場合、南方・防衛圏・内南洋・本土防衛は達成にならない
//   （南部仏印見送りで無傷のまま目標ボーナスと勝利を得る逆転を防ぐ）。
const OBJECTIVES=[
{id:'north_china_1937',year:1938,month:6,fromYear:1937,fromMonth:7,mode:'capture',gate:'chinaWar',title:'華北の確保',desc:'北平・石家荘・済南のうち2拠点以上を確保する',ids:['beiping','shijiazhuang','jinan'],need:2,bonus:70},
{id:'southern_resources_1941',year:1943,month:6,fromYear:1941,fromMonth:12,mode:'capture',gate:'pacificWar',title:'南方資源圏の確保',desc:'パレンバン・バタビア・シンガポール・マニラのうち2拠点以上を確保する',ids:['batavia','jakarta','singapore','manila'],need:2,bonus:150},
{id:'defense_perimeter_1942',year:1943,month:12,fromYear:1942,fromMonth:1,mode:'capture',gate:'pacificWar',title:'防衛圏の形成',desc:'ラバウル・ポートモレスビー・ミッドウェー・ウェーク・グアム・タラワのうち2拠点以上を確保する',ids:['rabaul','port_moresby','midway','wake','guam','tarawa'],need:2,bonus:110},
{id:'continental_link_1944',year:1944,month:12,fromYear:1944,fromMonth:4,mode:'capture',gate:'chinaWar',title:'大陸打通',desc:'武漢・長沙・広州・柳州のうち3拠点以上を確保する',ids:['wuhan','changsha','guangzhou','liuzhou'],need:3,bonus:120},
{id:'inner_pacific_1944',year:1944,month:12,fromYear:1944,fromMonth:1,mode:'hold',gate:'pacificWarAndSouthern',title:'内南洋の保持',desc:'サイパン・硫黄島・那覇のうち2拠点以上を1944年末まで保持する',ids:['saipan','iwo_jima','naha'],need:2,bonus:110},
{id:'homeland_1945',year:1945,month:12,fromYear:1945,fromMonth:1,mode:'hold',gate:'pacificWarAndSouthern',title:'本土防衛',desc:'京浜・大阪・呉・横須賀をすべて1945年末まで保持する',ids:['tokyo','osaka','kure','yokosuka'],need:4,bonus:130}];
// 最終判定のスコア閾値。無操作（承認・見送りとも）は届かず、
// 史実に沿った積極策（南方確保＋防衛圏＋戦力保持）で届く水準に置く。
// 2026-12-25判断15: 日本初期スコア638（拠点343・軍事199・備蓄51・外交20・
// 船腹25、判断1〜14実施後も不変を実測）に対し勝利1,000・大勝利1,180は据え置き。
// 2026-12-26拠点拡充第4段階C: 日本所有の佐伯（tier3）追加で初期スコア639
// （拠点344、他内訳不変を実測）。+1のため勝利1,000・大勝利1,180は据え置き。
// 閾値調整は実プレイ確認待ちとし、ここでは変更しない。
const VICTORY_SCORE=1000, GREAT_VICTORY_SCORE=1180;
function pacificWarStarted(state){
const h=state.historical||{};
if(h.flags?.pacificWar||h.flags?.southernIndochina||h.pacificWarTransitionDone)return true;
return ['JP','MAN'].some(x=>WESTERN_POWERS.some(y=>isWarPair(x,y,state)));
}
function objectiveGateOk(state,gate){
if(gate==='pacificWar')return pacificWarStarted(state);
// 防衛系目標は南方進出の実績が前提（開戦だけして何もしない場合の無料ボーナス防止）
if(gate==='pacificWarAndSouthern')return pacificWarStarted(state)
&&(Boolean(state.historical?.objectives?.southern_resources_1941?.achieved)
||heldCount(state,['batavia','jakarta','singapore','manila'],state.playerSide||'JP')>=1);
if(gate==='chinaWar')return isWarPair('JP','CN',state)||(state.eraYear||1935)>1937||((state.eraYear||1935)===1937&&(state.eraMonth||1)>=7);
return true;
}
function heldCount(state,ids,side){return ids.filter((id)=>(state.bases||[]).find((b)=>b.id===id)?.owner===side).length;}
function strategicScore(state,side='JP'){
const h=ensureHistoricalSystems(state);
const owned=(state.bases||[]).filter((b)=>b.owner===side);
const baseScore=owned.reduce((a,b)=>{
const ind=Object.entries(b.industry||{}).reduce((x,[k,v])=>x+Math.max(0,(v||0)-((b.industryDamage||{})[k]||0)),0);
return a+({1:6,2:2.5,3:1}[b.tier]||1)+ind*1.2;
},0);
const shipWeight={BB:7,CV:7,CVL:4.5,CVE:3.5,CA:3.2,CL:2.6,CS:2.6,DD:1,DE:0.8,PB:0.7,APD:0.9,SS:1.6,TP:0.7,AO:1,AR:1.2,AV:1.2};
const shipScore=(state.fleets||[]).filter((f)=>f.owner===side).reduce((a,f)=>a+(f.ships||[]).filter((sh)=>!sh.sunk)
.reduce((x,sh)=>x+(shipWeight[global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role]||0.8),0),0);
const ships=(state.fleets||[]).filter((f)=>f.owner===side).reduce((a,f)=>a+(f.ships||[]).filter((sh)=>!sh.sunk).length,0);
const aircraft=countAircraft(state,side);
const ground=owned.reduce((a,b)=>a+(b.groundUnits||[]).filter((u)=>u.owner===side).reduce((x,u)=>x+(u.manpower||0),0),0)
+(state.fleets||[]).filter((f)=>f.owner===side).reduce((a,f)=>a+(f.troopLoad||[]).reduce((x,u)=>x+(u.manpower||0),0),0);
// 備蓄は上限つき逓減（平時の備蓄積み上げだけでは稼げない）
const reserveWeights={crudeOil:1.5,ironOre:1,bauxite:1.2,scrapIron:0.8,machineTools:2,coal:0.4};
const reserves=Object.entries(reserveWeights).reduce((a,[k,w])=>a+owned.reduce((x,b)=>x+(b[k]||0),0)*w,0);
// 外交は「関係値」ではなく同盟・傀儡・使用権の実績で数える。
// 見送りで米英関係を保つ方が承認より高得点になる逆転を防ぐ。
let diplomacy=0;
if(side==='JP'){
const align=(x)=>pair(state,'JP',x).alignment;
if(align('MAN')==='puppet')diplomacy+=20;
if(align('TH')==='ally')diplomacy+=20;
if(align('DE')==='ally')diplomacy+=15;
if(align('IT')==='ally')diplomacy+=10;
if(pair(state,'JP','FR').access)diplomacy+=12; // ヴィシー化だけでは加点しない（進駐実績のみ）
if(h.flags?.sovietNeutrality)diplomacy+=10;
if(h.china?.wangRegime)diplomacy+=8;
}
diplomacy=Math.min(75,diplomacy);
const shipping=h.shipping[side];
const objectiveBonus=Object.values(h.objectives||{}).filter((o)=>o.achieved).reduce((a,o)=>a+(o.bonus||0),0);
const mob=h.mobilization[side]||{};
// 疲弊・練度低下・予備兵力枯渇のペナルティ
const penalties=-Math.round((mob.fatigue||0)*1.2+Math.max(0,70-(mob.aircrewQuality||70))*1.5
+Math.max(0,100000-(mob.manpower||0))/4000);
const parts={bases:Math.round(baseScore),
military:Math.round(shipScore+Math.min(90,aircraft*0.12)+Math.min(70,ground/3500)),
reserves:Math.round(Math.min(70,reserves/3200)),
diplomacy,shipping:Math.round(Math.min(42,((shipping?.cargo||0)+(shipping?.tanker||0))/160000)),
objectives:objectiveBonus,penalties};
return{total:Object.values(parts).reduce((a,v)=>a+v,0),parts,owned:owned.length,ships,aircraft,ground,
victoryScore:VICTORY_SCORE,greatVictoryScore:GREAT_VICTORY_SCORE};
}
function objectiveStatus(state){
const h=ensureHistoricalSystems(state);
return OBJECTIVES.map((o)=>{
const held=heldCount(state,o.ids,state.playerSide||'JP'),rec=h.objectives[o.id]||{};
return{...o,held,achieved:Boolean(rec.achieved),expired:Boolean(rec.expired),gateOk:objectiveGateOk(state,o.gate)};
});
}
function processObjectives(state,date,logs){
const h=ensureHistoricalSystems(state),side=state.playerSide||'JP';
const atLeast=(y,m)=>date.year>y||(date.year===y&&date.month>=m);
OBJECTIVES.forEach((o)=>{
if(h.objectives[o.id])return;
const held=heldCount(state,o.ids,side),gateOk=objectiveGateOk(state,o.gate);
const inWindow=atLeast(o.fromYear,o.fromMonth),deadline=atLeast(o.year,o.month);
const pastDeadline=date.year>o.year||(date.year===o.year&&date.month>o.month);
// 期限月を過ぎたら遡及達成しない（gateが後から開いても失効として確定する）
if(pastDeadline){
h.objectives[o.id]={achieved:false,expired:true,bonus:0,held,year:date.year,month:date.month};
logs.push(`【中間目標未達成】${o.title}（${o.desc}）は期限（${o.year}年${o.month}月）を過ぎたため未達成となりました。`);
return;
}
if(o.mode==='capture'&&inWindow&&gateOk&&held>=o.need){
h.objectives[o.id]={achieved:true,expired:false,bonus:o.bonus,held,year:date.year,month:date.month};
logs.push(`【中間目標達成】${o.title}（${o.desc}）を達成しました。戦略スコア+${o.bonus}。`);
return;
}
if(!deadline)return;
// 期限月に前提（開戦等）が未達なら未達成として確定する（後からの遡及達成を防ぐ）
const achieved=held>=o.need&&gateOk;
h.objectives[o.id]={achieved,expired:!achieved,bonus:achieved?o.bonus:0,held,year:date.year,month:date.month};
logs.push(achieved?`【中間目標達成】${o.title}（${o.desc}）を達成しました。戦略スコア+${o.bonus}。`
:`【中間目標未達成】${o.title}（${o.desc}）は${held}/${o.need}拠点${gateOk?'':'（前提となる開戦・進出がありません）'}でした。`);
});
const judgment=finalJudgmentFor(state,date);
if(judgment&&!h.finalJudgment&&!h.continueAfterJudgment){
h.finalJudgment=judgment;h.judgmentPendingModal=true;
logs.push(`【最終判定】${judgment.result}（戦略スコア${judgment.score}）${judgment.detail}判定後もそのまま続けることができます。`);
}
}
function finalJudgmentFor(state,date){
const side=state.playerSide||'JP';
const homeland=['tokyo','osaka','kure','yokosuka','nagoya','sasebo'];
const heldHomeland=heldCount(state,homeland,side);
const tokyoHeld=(state.bases||[]).find((b)=>b.id==='tokyo')?.owner===side;
const earlyDefeat=heldHomeland<=2||(!tokyoHeld&&heldHomeland<=3);
if(date.year<1949&&!earlyDefeat)return null;
const score=strategicScore(state,side);
const southern=heldCount(state,['batavia','jakarta','singapore','manila'],side);
const achieved=Object.values(state.historical?.objectives||{}).filter((o)=>o.achieved).length;
const pacific=pacificWarStarted(state);
let result,detail;
if(earlyDefeat&&date.year<1949){result='敗北';detail='本土主要拠点の過半を喪失し、継戦能力を失いました。';}
else if(!pacific){result=heldHomeland>=4?'引き分け':'敗北';
detail='南方進出と対米英開戦を見送り本土は保ちましたが、資源圏確保と講和という戦争目的は未達成です。無傷の存続は勝利には数えません。';}
else if(heldHomeland>=5&&southern>=2&&achieved>=4&&score.total>=GREAT_VICTORY_SCORE){result='大勝利';
detail='南方資源圏と本土・防衛圏を保持したまま1948年末へ到達し、有利な講和に持ち込みました。';}
else if(heldHomeland>=5&&southern>=1&&achieved>=3&&score.total>=VICTORY_SCORE){result='勝利';
detail='本土と南方資源圏の一部を保持し、中間目標の過半を達成して講和に持ち込みました。';}
else if(heldHomeland>=4&&score.total>=VICTORY_SCORE-220){result='引き分け';
detail='本土は保持しましたが、資源圏・防衛圏の保持と戦力温存が講和条件に届きませんでした。';}
else if(heldHomeland>=3){result='敗北';
detail='本土の一部は残りましたが、勢力圏と戦力を大きく失い、不利な講和を強いられました。';}
else{result='敗北';detail='本土主要拠点の過半を喪失しました。';}
return{result,detail,score:score.total,parts:score.parts,objectivesAchieved:achieved,
heldHomeland,southern,pacificWar:pacific,year:date.year,month:date.month,acknowledged:false};
}
// 判定モーダルの「続ける／閉じる」配線先。continueAfterJudgment を立てて再判定を止める。
function acknowledgeJudgment(state,continueSandbox){
const h=ensureHistoricalSystems(state);
h.judgmentPendingModal=false;
if(h.finalJudgment)h.finalJudgment.acknowledged=true;
if(continueSandbox)h.continueAfterJudgment=true;
return{ok:true,continueAfterJudgment:Boolean(h.continueAfterJudgment)};
}
function railCapacityFactor(state,side){const h=state?.historical?.railStock ? state.historical : ensureHistoricalSystems(state),rs=h.railStock?.[side],base=RAIL_STOCK_BASE[side];if(!rs||!base)return 1;const vehicle=Math.sqrt(clamp(rs.locomotives/base.locomotives,0,1.6)*clamp(rs.wagons/base.wagons,0,1.6));const coalFactor=clamp(0.55+0.45*(rs.coal/base.coal),0.45,1.05);const priorityMul=rs.priority==='military'?1.18:rs.priority==='civilian'?0.82:1.0;return clamp(clamp(vehicle*coalFactor,0.4,1.08)*priorityMul,0.35,1.3);}
function effectiveRailCapacity(state,route,owner){if(!route)return 0;const def=typeof route==='string'?allRailwayDefs(state).find(r=>r.id===route):route;if(!def)return 0;const railId=def.id||def.railwayId;const rec=state?.historical?.railways?.[railId]||ensureRailways(state)[railId]||{};const cond=rec.condition??100;if(cond<=0)return 0;const condMul=cond<50?0.5:0.65+0.35*(cond/100);return Math.max(0,Math.round((rec.capacityOverride||def.capacity||550)*(rec.capacityMul||1)*condMul*railCapacityFactor(state,owner||state?.playerSide||'JP')));}
function railUsageForTurn(state,turn){const h=ensureHistoricalSystems(state);if(!h.railUsage||typeof h.railUsage!=='object')h.railUsage={turns:{}};if(!h.railUsage.turns||typeof h.railUsage.turns!=='object'){h.railUsage.turns={};if(h.railUsage.turn!=null&&h.railUsage.routes)h.railUsage.turns[h.railUsage.turn]={routes:h.railUsage.routes};delete h.railUsage.turn;delete h.railUsage.routes;}Object.keys(h.railUsage.turns).forEach(k=>{if(Number(k)<(state.currentTurn||1)-1)delete h.railUsage.turns[k];});if(!h.railUsage.turns[turn]||typeof h.railUsage.turns[turn]!=='object')h.railUsage.turns[turn]={routes:{}};if(!h.railUsage.turns[turn].routes)h.railUsage.turns[turn].routes={};return h.railUsage.turns[turn];}
function reserveRailCapacity(state,railwayId,amount,owner,turn){if(!railwayId||amount<=0)return Math.max(0,amount||0);const routeKey=typeof railwayId==='object'?(railwayId.id||railwayId.railwayId):railwayId;const useTurn=turn??(state.currentTurn||1);const usage=railUsageForTurn(state,useTurn);const cap=effectiveRailCapacity(state,railwayId,owner);const rec=usage.routes[routeKey]||(usage.routes[routeKey]={used:0,capacity:cap});rec.capacity=cap;rec.used=Number.isFinite(rec.used)?Math.max(0,rec.used):0;const granted=Math.max(0,Math.min(Number.isFinite(amount)?amount:0,cap-rec.used));rec.used+=granted;return granted;}
function railRemainingCapacity(state,railwayId,owner,turn){const cap=effectiveRailCapacity(state,railwayId,owner);const routeKey=typeof railwayId==='object'?(railwayId.id||railwayId.railwayId):railwayId;const used=state.historical?.railUsage?.turns?.[turn??(state.currentTurn||1)]?.routes?.[routeKey]?.used||0;return Math.max(0,cap-used);}
function railUsageInfo(state,railwayId,owner){const cap=effectiveRailCapacity(state,railwayId,owner);const turn=state.currentTurn||1;const routeKey=typeof railwayId==='object'?(railwayId.id||railwayId.railwayId):railwayId;const rec=state.historical?.railUsage?.turns?.[turn]?.routes?.[routeKey];const used=Number.isFinite(rec?.used)?Math.max(0,rec.used):0;return{capacity:cap,used,ratio:cap>0?used/cap:0,turn};}
function railCongestionFactor(state,route,demand,owner){const cap=effectiveRailCapacity(state,route,owner);if(cap<=0)return 2;const remaining=railRemainingCapacity(state,route.railwayId||route.id,owner,(state.currentTurn||1)+1);const effective=Math.max(1,remaining);return demand<=effective?1:1+Math.min(1.5,(demand-effective)/effective);}
function setRailPriority(state,side,priority){const h=ensureHistoricalSystems(state);if(!h.railStock[side]||!['military','civilian','coal'].includes(priority))return{ok:false,reason:'鉄道優先の項目を選んでください。'};h.railStock[side].priority=priority;return{ok:true,priority};}
function processRailStock(state,logs){const h=ensureHistoricalSystems(state);FACTIONS.forEach(side=>{const rs=h.railStock[side],base=RAIL_STOCK_BASE[side];if(!rs||!base)return;const owned=(state.bases||[]).filter(b=>b.owner===side);const civilian=owned.reduce((a,b)=>a+(b.industry?.civilianFactory||0),0);const atWar=FACTIONS.some(o=>isWarPair(side,o,state));
// 摩耗は年率換算で平時約2%・戦時約2.5%（日本の1944年以降は空襲・整備崩壊で約4%）。
// 小数で保持し丸めで小規模陣営が摩耗しない問題を避ける（表示側で整数化）。
const wear=!atWar?0.00016:(side==='JP'&&(state.eraYear||1935)>=1944)?0.00033:0.00021;
rs.locomotives=clamp(rs.locomotives-rs.locomotives*wear,0,abstractProductionHardCap(side,'railLocomotive'));
rs.wagons=clamp(rs.wagons-rs.wagons*wear,0,abstractProductionHardCap(side,'railWagon'));const coalProd=owned.reduce((a,b)=>a+Math.max(0,b.prodPerTurn?.coal||0),0);
// 鉄道石炭は全国規模の消費に対し、地図外本土の産出分＋地図内炭鉱産出分で賄う。
// 旧式は地図内施設数だけで全国消費を賄おうとして大国ほど枯渇し、鉄鉱山・民需工場・
// 拠点在庫から無原資に石炭が湧いていた（2026-12-19監査）。地図内分は炭鉱産出に
// 連動させ、地図内需要分を上限とする。輸入石炭は配送時に直接配分済みで再加算しない。
const RAIL_COAL_OFFMAP_SHARE={JP:0.2,US:0.98,UK:0.97,NL:0.95,AU:0.75,IT:1,DE:1,CN:0.1,CCP:0.95,MAN:0.15,TH:0.9,FR:0.98,SU:0.96};
const offmapShare=RAIL_COAL_OFFMAP_SHARE[side]??0.5;
const coalUseBase=base.coal*0.075*(rs.locomotives/base.locomotives);
const mapSupply=Math.min(coalUseBase*(1-offmapShare)*1.15,coalProd*0.75+civilian*2);
const coalSupply=(coalUseBase*offmapShare+mapSupply)*(rs.priority==='coal'?1.2:rs.priority==='civilian'?0.95:1);
const coalUse=coalUseBase*(rs.priority==='military'?1.05:rs.priority==='coal'?0.95:1);
rs.coal=clamp(rs.coal+coalSupply-coalUse,0,base.coal*1.6);if(side===(state.playerSide||'JP')&&rs.coal<base.coal*0.25&&(state.currentTurn%10===0))logs.push(`【石炭不足】鉄道用石炭備蓄が低下し、輸送容量が圧迫されています（備蓄${Math.round(rs.coal)}）。`);});}
function allRailwayDefs(state){
const existing=state?.historical?.customRailways;
const custom=Array.isArray(existing)?existing:(ensureHistoricalSystems(state).customRailways??=[]);
if(!Array.isArray(custom))return [...(global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS||[])];
// 正式路線と同IDのカスタム路線（候補→正式昇格時等）は二重処理を避けて除外する
const formal=global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS||[];
if(!custom.length)return formal;
const formalIds=new Set(formal.map(r=>r.id));
return [...formal,...custom.filter(r=>r&&!formalIds.has(r.id))];}
const railSyncCache=new WeakMap();
function ensureRailways(state){
// 高速経路: 路線レコード・陸路の状態署名が前回同期時と同じなら全走査を省く。
// 改軌・新線・陸路ID欠落など署名が変わる変更は必ず再同期される。
const h0=state?.historical;
if (h0?.railways && Array.isArray(h0.customRailways)) {
const defs0=allRailwayDefs(state);
let routeCount=0,routeIdCount=0;
(state.bases||[]).forEach(b=>{(b.landRoutes||[]).forEach(lr=>{routeCount++;if(lr.railwayId)routeIdCount++;});});
let sigHash=(h0.customRailways.length*1000003+(state.bases||[]).length*1009+routeCount*37+routeIdCount)>>>0;
defs0.forEach(rw=>{const r=h0.railways[rw.id];sigHash=((sigHash*31)+((r?Math.round((r.condition||0)*10+(r.capacityMul||1)*100+(r.capacityOverride||0)+(r.doubleTrack?7:0)):0))+(rw.id.length))>>>0;});
const sig=sigHash;
if (railSyncCache.get(state)===sig) return h0.railways;
railSyncCache.set(state,sig);
}
const h=ensureHistoricalSystems(state);if(!h.railways||typeof h.railways!=='object')h.railways={};const defs=allRailwayDefs(state);defs.forEach(rw=>{if(!h.railways[rw.id]||typeof h.railways[rw.id]!=='object')h.railways[rw.id]={condition:100};const rec=h.railways[rw.id];rec.condition=clamp(Number.isFinite(rec.condition)?rec.condition:100,0,100);rec.capacityMul=clamp(Number.isFinite(rec.capacityMul)?rec.capacityMul:1,0.5,4);if(rec.capacityOverride!=null)rec.capacityOverride=clamp(Number.isFinite(rec.capacityOverride)?rec.capacityOverride:550,0,3000);if(rec.doubleTrack==null)rec.doubleTrack=Boolean(rw.doubleTrack);if(!rec.gauge)rec.gauge=rw.gauge||'standard';if(!rec.kind)rec.kind=rw.kind||'railway';});
const byPair=new Map(),defsById=new Map(),defsByBase=new Map(),baseById=new Map((state.bases||[]).map(b=>[b.id,b]));
defs.forEach(rw=>{defsById.set(rw.id,rw);if(!byPair.has(`${rw.from}|${rw.to}`)){byPair.set(`${rw.from}|${rw.to}`,rw);byPair.set(`${rw.to}|${rw.from}`,rw);}
[rw.from,rw.to].forEach(id=>{if(!defsByBase.has(id))defsByBase.set(id,[]);defsByBase.get(id).push(rw);});});
(state.bases||[]).forEach(base=>{if(!Array.isArray(base.landRoutes))base.landRoutes=[];(defsByBase.get(base.id)||[]).forEach(rw=>{const peer=rw.from===base.id?rw.to:rw.from;if(!base.landRoutes.some(lr=>lr.railwayId===rw.id||(!lr.railwayId&&lr.to===peer))){const dst=baseById.get(peer);const calc=global.SolomonLogistics?.calcNauticalMiles;const pts=dst?[[base.lat,base.lon],...(rw.from===base.id?(rw.via||[]):[...(rw.via||[])].reverse()),[dst.lat,dst.lon]]:[];const nm=dst&&calc?Math.round(pts.reduce((acc,pt,i)=>i?acc+calc(pts[i-1][0],pts[i-1][1],pt[0],pt[1]):acc,0)):180;base.landRoutes.push({to:peer,terrain:rw.kind==='road'?'coastal_track':'railway',name:rw.name,openedYear:rw.openedYear||0,railwayId:rw.id,chokepoint:rw.chokepoint||null,capacity:rw.capacity,gauge:rw.gauge,doubleTrack:rw.doubleTrack,kind:rw.kind,nm});}});
base.landRoutes.forEach(lr=>{const rw=defsById.get(lr.railwayId)||byPair.get(`${base.id}|${lr.to}`);if(rw){const rec=h.railways[rw.id];lr.railwayId=rw.id;lr.chokepoint=rw.chokepoint;lr.capacity=rec.capacityOverride||rw.capacity;lr.gauge=rec.gauge;lr.doubleTrack=rec.doubleTrack;lr.kind=rec.kind;lr.terrain=rec.kind==='road'?'coastal_track':'railway';lr.name=rec.nameOverride||rw.name;lr.openedYear=rw.openedYear||0;}});});
return h.railways;}
function railwayCondition(state,id){if(!id)return 100;return ensureRailways(state)[id]?.condition??100;}
// 情報公開範囲（2026-12-22）: 鉄道の状態・混雑・改軌/複線化は、両端が自軍・同盟の区間か
// 索敵・偵察で確認した区間だけ表示する。確認記録は鮮度劣化し、期限切れで不明に戻る。
// 路線の存在・経路・初期軌間は公知として常時表示する。
function railConditionBand(condition){const c=Number(condition)??100;return c<=0?'不通':c<50?'大破':c<100?'一部損傷':'良好';}
function ensureRailIntel(state,observer){const h=ensureHistoricalSystems(state);if(!h.railIntel||typeof h.railIntel!=='object')h.railIntel={};if(!h.railIntel[observer]||typeof h.railIntel[observer]!=='object')h.railIntel[observer]={};return h.railIntel[observer];}
function recordRailIntel(state,observer,railwayId,source='索敵・偵察',opts={}){
if(!state||!observer||!railwayId)return null;const rec=ensureRailways(state)[railwayId];if(!rec)return null;
const turn=state.currentTurn||1,store=ensureRailIntel(state,observer),prev=store[railwayId];
const detailLevel=Math.max(1,Math.min(2,opts.detailLevel||1));
// 鮮度内（5ターン以内）の既存記録があり詳細度が向上していない場合は
// 再記録で推定を引き直さない（ターンごとの平均化防止。監査2026-12-26）。
// 未来ターンの既存記録は無効として上書きする。
if(prev&&!opts.force&&Number.isFinite(prev.turn)&&prev.turn>0&&prev.turn<=turn
&&turn-prev.turn<=5&&detailLevel<=(prev.detailLevel||1))return prev;
const logi=global.SolomonLogistics;
const errModel=logi?.estimateErrorModel?logi.estimateErrorModel({eraYear:state.eraYear,detailLevel,observer,
reconDoctrine:state.factions?.[observer]?.reconDoctrine,sigintBonus:state.factions?.[observer]?.techBonuses?.sigintBonus||0}):{mul:1,airRate:0.6};
const draw=(kind)=>logi?.intelEstimateDraw?logi.intelEstimateDraw(railwayId,observer,turn,`rail:${kind}`):0.5;
const noise=(kind)=>logi?.intelEstimateNoise?logi.intelEstimateNoise(railwayId,observer,turn,`rail:${kind}`):0;
// 状態帯は隣接帯への決定的ずらし（境界ちょうどで約50%ずれる形にしない）
const bands=['不通','大破','一部損傷','良好'];
let bandIdx=bands.indexOf(railConditionBand(rec.condition??100));
const shiftP=opts.noRandomEstimate?0:Math.min(0.30,errModel.airRate*0.45),sd=draw('condition');
if(sd<shiftP/2)bandIdx=Math.max(0,bandIdx-1);else if(sd>1-shiftP/2)bandIdx=Math.min(bands.length-1,bandIdx+1);
const usage=railUsageInfo(state,railwayId,observer);
const estRatio=(usage.ratio||0)+(opts.noRandomEstimate?0:noise('congested')*(detailLevel>=2?0.12:0.20)*errModel.mul);
// 改軌・複線化・種別変更は見落として公知の初期値のままになる場合がある
const def=allRailwayDefs(state).find(rw=>rw.id===railwayId);
const missP=opts.noRandomEstimate?0:(detailLevel>=2?Math.min(0.35,0.30*errModel.mul):1);
const missed=draw('structure')<missP;
const snap={turn,detailLevel,conditionBand:bands[bandIdx],congested:estRatio>=0.85,
gauge:missed?(def?.gauge||rec.gauge||null):(rec.gauge||null),
doubleTrack:missed?Boolean(def?.doubleTrack):Boolean(rec.doubleTrack),
kind:missed?(def?.kind||rec.kind||'railway'):(rec.kind||'railway'),source};
store[railwayId]=snap;return snap;}
function railIntelFor(state,observer,railwayId){
const raw=state?.historical?.railIntel?.[observer]?.[railwayId];if(!raw||typeof raw!=='object')return null;
// 旧セーブ・破損データの正規化（未知帯・巨大文字列を残さない）
const snap={turn:Number.isFinite(raw.turn)?Math.min(100000,Math.floor(raw.turn)):0,
detailLevel:Math.max(1,Math.min(2,Number(raw.detailLevel)||1)),
// 未知の状態帯は「一部損傷」に化けさせず不明（null）にする
conditionBand:['不通','大破','一部損傷','良好'].includes(raw.conditionBand)?raw.conditionBand:null,
congested:raw.congested===true,gauge:typeof raw.gauge==='string'?raw.gauge.slice(0,20):null,
doubleTrack:raw.doubleTrack===true,kind:typeof raw.kind==='string'?raw.kind.slice(0,20):'railway',
source:typeof raw.source==='string'?raw.source.slice(0,40):'索敵・偵察'};
if(!(snap.turn>0)||snap.turn>(state.currentTurn||1))return null; // 未来・欠落記録は無効
const logi=global.SolomonLogistics;const age=logi?.intelAgeTurns?logi.intelAgeTurns(snap.turn,state.currentTurn||1):Math.max(0,(state.currentTurn||1)-(snap.turn||1));
const weight=logi?.intelFreshnessWeight?logi.intelFreshnessWeight(age):(age>5?0:Math.pow(0.5,age/2));
return weight>0?{...snap,age,weight}:null;}
function updateRailIntel(state,observer){
if(!state||!observer)return 0;const logi=global.SolomonLogistics;const calc=logi?.calcNauticalMiles;if(!calc)return 0;
const bases=state.bases||[],baseById=new Map(bases.map(b=>[b.id,b]));
const friendly=(owner)=>owner===observer||isAlliedPair(owner,observer,state);
const sources=[];
bases.forEach(b=>{if(friendly(b.owner))sources.push({lat:b.lat,lon:b.lon,airbaseLv:b.airbaseLv||1,kind:'base'});});
(state.fleets||[]).forEach(f=>{if(friendly(f.owner)&&(f.ships||[]).some(sh=>!sh.sunk))sources.push({lat:f.lat,lon:f.lon,kind:'fleet'});});
// 軽量化（全体点検2026-12-29）: covered/coveredCloseの二重走査を最小比の1回走査へ。
// 緯度差プリフィルタは「確実に圏外」だけ弾く保守的条件（距離>=緯度差×59nm）で結果不変。
const coverLevel=(lat,lon,war)=>{let level=0;
for(const src of sources){const range=src.kind==='base'?Math.max(260,src.airbaseLv*(war?130:90)):(war?360:280);
if(Math.abs(src.lat-lat)*59>range)continue;
const ratio=calc(src.lat,src.lon,lat,lon)/range;
if(ratio<=0.45)return 2;
if(ratio<=1)level=1;}
return level;};
let recorded=0;
allRailwayDefs(state).forEach(rw=>{
const b1=baseById.get(rw.from),b2=baseById.get(rw.to);if(!b1||!b2)return;
if(friendly(b1.owner)&&friendly(b2.owner))return; // 自軍・同盟区間は正確表示のため記録不要
const war=isWarPair(b1.owner,observer,state)||isWarPair(b2.owner,observer,state);
const pts=[[b1.lat,b1.lon],...(rw.via||[]),[b2.lat,b2.lon]];
const freshDetail=Math.max(0,...[b1,b2].map(b=>{const snap=b.intel?.[observer];
return snap?.everInspected&&logi.intelFreshnessWeight(logi.intelAgeTurns(snap.lastTurn,state.currentTurn||1))>0?(snap.lastDetailLevel||snap.detailLevel||1):0;}));
const cover=Math.max(0,...pts.map(([lat,lon])=>coverLevel(lat,lon,war)));
if(freshDetail>0||cover>=1){
const detailLevel=(freshDetail>=2||cover>=2)?2:1;
recordRailIntel(state,observer,rw.id,'索敵・偵察',{detailLevel});recorded++;}
});
// 期限切れ記録を掃除してセーブを膨らませない
const store=ensureRailIntel(state,observer);
Object.keys(store).forEach(id=>{if(!railIntelFor(state,observer,id))delete store[id];});
return recorded;}
function demolishRailway(state,baseId,railwayId,actorSide=null){const base=(state.bases||[]).find(b=>b.id===baseId);if(!base)return{ok:false,reason:'拠点が見つかりません。'};
if(actorSide&&actorSide!==base.owner)return{ok:false,reason:`${base.short}は同盟国の拠点です。要衝区間の破壊は同盟国が担当します。`};const route=(base.landRoutes||[]).find(lr=>lr.railwayId===railwayId);if(!route?.chokepoint)return{ok:false,reason:'破壊できる要衝区間ではありません。'};const can=(base.groundUnits||[]).some(u=>u.owner===base.owner&&!u.marching&&(isEngineerUnit(u)||global.SolomonGround?.getUnitBranchProfile?.(u)?.hasArtillery));if(!can)return{ok:false,reason:'橋梁破壊には工兵または砲兵が必要です。'};ensureRailways(state)[railwayId].condition=0;return{ok:true,summary:`${route.name}の要衝を破壊し、不通にしました。`};}
const RAIL_REPAIR={cementPerTurn:10,ironPerTurn:5,rate:14,priorityRate:22,engineers:500};
// 復旧見積もり: ボタン表示と実処理（processRailways）で同じ定数を使う
function railwayRepairQuote(state,baseId,railwayId){
const condition=railwayCondition(state,railwayId);
const isPriority=state?.historical?.railwayRepairPriority===railwayId;
// 実処理（processRailways）と一致させる: 復旧速度は優先指定時のみpriorityRate、通常はrate。
const rate=isPriority?RAIL_REPAIR.priorityRate:RAIL_REPAIR.rate;
const turns=condition>=100?0:Math.ceil((100-condition)/rate);
// 両端を評価する。実処理は [from,to] の順で条件を満たす最初の拠点が工兵・資材を負担するため、
// 見積もりも同じ順で負担拠点を決め、その拠点名と在庫でブロッカーを出す。
const def=allRailwayDefs(state).find(r=>r.id===railwayId);
const endIds=def?[def.from,def.to]:[baseId];
const ends=endIds.map(id=>(state?.bases||[]).find(b=>b.id===id)).filter(Boolean);
const evaluate=(b)=>{
const engineers=engineerManpower(b,b.owner),issues=[];
if(b.owner==='NEUTRAL')issues.push(`${b.short}は中立拠点のため復旧を負担できません`);
if(engineers<RAIL_REPAIR.engineers)issues.push(`${b.short}の工兵不足（必要${RAIL_REPAIR.engineers}名・現地${Math.round(engineers)}名）`);
if((b.cement||0)<RAIL_REPAIR.cementPerTurn)issues.push(`${b.short}のセメント不足（必要${RAIL_REPAIR.cementPerTurn}/ターン・現在${Math.round(b.cement||0)}）`);
if((b.iron||0)<RAIL_REPAIR.ironPerTurn)issues.push(`${b.short}の鉄鋼不足（必要${RAIL_REPAIR.ironPerTurn}/ターン・現在${Math.round(b.iron||0)}）`);
return{base:b,engineers,issues};};
const evaluated=ends.map(evaluate);
const repair=evaluated.find(e=>!e.issues.length)||null;
// 負担できる端が無い場合は、不足が最も少ない端（同数なら実処理の評価順で先の端）を代表として出す。
const representative=repair||evaluated.slice().sort((a,b)=>a.issues.length-b.issues.length)[0]||null;
const blockers=condition<100?(representative?representative.issues:['復旧を負担できる拠点がありません。']):[];
return{ok:condition<100&&!blockers.length,condition,turns,rate,isPriority,engineersRequired:RAIL_REPAIR.engineers,
engineersHere:representative?representative.engineers:0,
repairBaseId:representative?representative.base.id:null,repairBaseShort:representative?representative.base.short:null,
ends:evaluated.map(e=>({baseId:e.base.id,baseShort:e.base.short,owner:e.base.owner,engineers:e.engineers,
cement:Math.round(e.base.cement||0),iron:Math.round(e.base.iron||0),issues:e.issues})),
costPerTurn:{cement:RAIL_REPAIR.cementPerTurn,iron:RAIL_REPAIR.ironPerTurn},
totalCost:{cement:RAIL_REPAIR.cementPerTurn*turns,iron:RAIL_REPAIR.ironPerTurn*turns},blockers,reason:blockers[0]||''};}
function processRailways(state,logs){const railways=ensureRailways(state),defs=allRailwayDefs(state);
// 工兵は総量配分: 拠点ごとに工兵兵力を予算化し、1路線の復旧で500名分を消費する
// （同じ工兵部隊が無制限に複数路線を同時復旧しない。優先路線を先に処理する）
const engineerBudget=new Map();
const budgetOf=(b)=>{if(!engineerBudget.has(b.id))engineerBudget.set(b.id,engineerManpower(b,b.owner));return engineerBudget.get(b.id);};
[...defs].sort((a,b)=>(b.id===state.historical?.railwayRepairPriority)-(a.id===state.historical?.railwayRepairPriority)).forEach(rw=>{const rec=railways[rw.id];if(!rec)return;const ends=[rw.from,rw.to].map(id=>(state.bases||[]).find(b=>b.id===id)).filter(Boolean);const lowSec=ends.some(b=>b.owner==='JP'&&(b.security??70)<40);const secMen=ends.reduce((a,b)=>a+supportManpower(b,'JP','security'),0);if(lowSec&&rec.condition>0&&rngRandom()<0.08*Math.max(0.25,1-secMen/2000)){rec.condition=Math.max(0,rec.condition-18);if(ends.some(b=>visibleToPlayer(state,b.owner)))logs.push(`【鉄道破壊工作】${rw.name}が遊撃隊に破壊され、${ends.every(b=>visibleToPlayer(state,b.owner))?`状態${Math.round(rec.condition)}`:`損傷ありと推定`}になりました。`);}
if(rec.condition<100){const repairBase=ends.find(b=>b.owner!=='NEUTRAL'&&budgetOf(b)>=RAIL_REPAIR.engineers&&(b.cement||0)>=RAIL_REPAIR.cementPerTurn&&(b.iron||0)>=RAIL_REPAIR.ironPerTurn);if(repairBase){engineerBudget.set(repairBase.id,budgetOf(repairBase)-RAIL_REPAIR.engineers);repairBase.cement-=RAIL_REPAIR.cementPerTurn;repairBase.iron-=RAIL_REPAIR.ironPerTurn;const before=rec.condition;rec.condition=Math.min(100,rec.condition+(rw.id===state.historical?.railwayRepairPriority?RAIL_REPAIR.priorityRate:RAIL_REPAIR.rate));if(before<50&&rec.condition>=50&&ends.some(b=>visibleToPlayer(state,b.owner)))logs.push(`【鉄道復旧】${rw.name}が再開しました（${ends.every(b=>visibleToPlayer(state,b.owner))?`状態${Math.round(rec.condition)}`:`復旧が進んでいると推定`}）。`);}}});}
function setRailwayRepairPriority(state,railwayId){ensureRailways(state);state.historical.railwayRepairPriority=railwayId||null;return{ok:true,railwayId:state.historical.railwayRepairPriority};}
function damageRailwaysByBombardment(state,base,power,scale=1){const railways=ensureRailways(state);let worst=null;(base.landRoutes||[]).forEach(lr=>{if(!lr.railwayId||!railways[lr.railwayId])return;const dmg=Math.min(9,Math.max(1,(power/90)*(lr.chokepoint?1.8:1)*scale));const rec=railways[lr.railwayId];rec.condition=clamp(rec.condition-dmg,0,100);if(!worst||rec.condition<worst.condition)worst={name:lr.name,condition:rec.condition};});
// 自軍が与えた損傷は戦果報告として確認情報になる（以後は鮮度劣化し、復旧は見えない）
const ps=state?.playerSide||'JP';if(base&&base.owner!==ps&&!isAlliedPair(base.owner,ps,state)&&isWarPair(base.owner,ps,state)){(base.landRoutes||[]).forEach(lr=>{if(lr.railwayId)recordRailIntel(state,ps,lr.railwayId,'戦果報告',{detailLevel:2});});}
return worst?'鉄道損傷ありと推定':'';}
const NEW_LINE_CANDIDATES=[
{from:'kanchanaburi',to:'moulmein',name:'泰緬鉄道（カンチャナブリ—三塔峠—タンビュザヤ）',gauge:'metre',via:[[14.6,99.2],[15.3,98.4],[15.9,97.9]]},
{from:'bangkok',to:'rangoon',name:'泰緬鉄道（バンコク—ラングーン、旧候補）',gauge:'metre',via:[[15.5,99.5],[16.5,98.5],[17.5,97.5]],legacyOnly:true},
{from:'bangkok',to:'phnom_penh',name:'泰カンボジア連絡鉄道（バンコク—バッタンバン—プノンペン）',gauge:'metre',via:[[13.8,102.8],[12.8,103.8]]},
{from:'phnom_penh',to:'saigon',name:'メコン連絡鉄道（プノンペン—サイゴン）',gauge:'metre',via:[[11.0,105.6],[10.6,106.6]]},
{from:'guangzhou',to:'nanning',name:'粤桂鉄道（広州—南寧）',gauge:'standard',via:[[23.2,112.5],[22.8,110.5],[22.8,109.0]]},
{from:'chongqing',to:'kunming',name:'川滇鉄道（重慶—昆明）',gauge:'standard',via:[[28.5,105.5],[27.0,104.5],[25.8,103.5]]},
{from:'xian',to:'zhengzhou',name:'隴海線短絡（西安—鄭州）',gauge:'standard',via:[[34.8,110.5],[34.7,112.0]]},
{from:'sapporo',to:'ominato',name:'函館本線・青函連絡（札幌—大湊）',gauge:'standard',seaCrossing:true,via:[[42.8,141.2],[41.9,141.3]]}];
function railwayConstructionQuote(state,baseId,kind,target,opts={}){const h=ensureHistoricalSystems(state);ensureRailways(state);
const base=(state.bases||[]).find(b=>b.id===baseId);if(!base)return{ok:false,reason:'拠点が見つかりません。',blockers:['拠点が見つかりません。']};
const owner=opts.owner||base.owner;const friendly=(b)=>b&&(b.owner===owner||b.accessOwner===owner||isAlliedPair(owner,b.owner,state));
if(!['double','regauge','upgrade','newRoad','newRail'].includes(kind))return{ok:false,reason:'工事種別が不正です。',blockers:['工事種別が不正です。']};
let railwayId=null,targetBase=null,def=null;const fatal=(reason)=>({ok:false,reason,blockers:[reason],kind,baseId,owner});
if(['double','regauge','upgrade'].includes(kind)){railwayId=target;def=allRailwayDefs(state).find(r=>r.id===railwayId);if(!def)return fatal('対象路線がありません。');
if(def.from!==baseId&&def.to!==baseId)return fatal('対象路線がこの拠点に接続していません。');
if((def.openedYear||0)>(state.eraYear||1935))return fatal('未開通路線は工事できません。');
targetBase=(state.bases||[]).find(b=>b.id===(def.from===baseId?def.to:def.from));const rec=h.railways[railwayId]||{};
if(kind==='double'&&(rec.kind!=='railway'||rec.doubleTrack))return fatal('複線化できる単線鉄道ではありません。');
if(kind==='regauge'&&(rec.kind!=='railway'||!['metre','narrow','light'].includes(rec.gauge)))return fatal('改軌対象ではありません（広軌・標準軌は対象外）。');
if(kind==='upgrade'&&(rec.kind!=='road'||/連絡船|水運/.test(def.name||'')))return fatal('鉄道化できる公路・連絡路ではありません。');}
else{targetBase=(state.bases||[]).find(b=>b.id===target);def=NEW_LINE_CANDIDATES.find(c=>(c.from===baseId&&c.to===target)||(c.to===baseId&&c.from===target));
if(!targetBase||!def)return fatal('新線候補ではありません。');
if(def.seaCrossing&&kind==='newRail')return fatal('津軽海峡を跨ぐため新線鉄道は建設できません（青函連絡船・港湾整備として公路扱いのみ可能です）。');
if((base.landRoutes||[]).some(lr=>lr.to===target))return fatal('すでに接続されています。');railwayId=`${def.from}|${def.to}`;}
if(!targetBase)return fatal('相手拠点が見つかりません。');
const calcNm=global.SolomonLogistics?.calcNauticalMiles;
const viaPts=[[base.lat,base.lon],...((def.from===baseId||!def.from)?(def.via||[]):[...(def.via||[])].reverse()),[targetBase.lat,targetBase.lon]];
const routeNm=calcNm?viaPts.reduce((acc,pt,i)=>i?acc+calcNm(viaPts[i-1][0],viaPts[i-1][1],pt[0],pt[1]):acc,0)
 :Math.hypot((base.lat-targetBase.lat)*60,(base.lon-targetBase.lon)*48);
if(!Number.isFinite(routeNm))return fatal('路線の距離を計算できません（拠点座標が不正です）。');
const actualNm=Math.max(1,Math.round(routeNm));
const nm=Math.max(60,actualNm); // 工事費はvia折れ線長（最低60nmフロア込み）
const costMul={double:1,regauge:0.75,upgrade:1.15,newRoad:0.7,newRail:1.5}[kind]||1;
// via化で総量が約+8%になる分を係数×0.92で相殺し、地理の再配分だけにする
const cost={cement:Math.round(nm*1.02*costMul),iron:Math.round(nm*1.38*costMul),
manpower:opts.waiveEngineers?0:Math.round(nm*1.66*costMul),skilled:opts.waiveEngineers?0:Math.round(nm*0.32*costMul)};
cost.materialEquivalent=cost.cement+cost.iron; // 資金相当の目安（別途消費はしない資材換算）
const localEngineers=engineerManpower(base,owner);
const days=opts.daysOverride||Math.max(60,Math.round(nm*0.92*(kind==='newRail'?1.5:kind==='double'?0.9:0.75)/(1+Math.min(0.6,localEngineers/5000))));
const engineers=(state.bases||[]).filter(b=>b.owner===owner||b.accessOwner===owner).reduce((a,b)=>a+engineerManpower(b,owner),0);
const maxConcurrent=Math.min(4,1+Math.floor(engineers/8000)+((h.mobilization[owner]?.steelAllocation?.army||0)>=0.22?1:0));
const concurrent=(state.facilityQueue||[]).filter(q=>q.kind==='railwayConstruction'&&q.owner===owner).length;
const mob=h.mobilization[owner]||{};const blockers=[];
if(!friendly(base))blockers.push('起点拠点が自軍・同盟・使用権下にありません。');
if(!friendly(targetBase))blockers.push('相手拠点が自軍・同盟・使用権下にありません。');
if((state.facilityQueue||[]).some(q=>q.kind==='railwayConstruction'&&q.railwayId===railwayId))blockers.push('同じ路線の工事が進行中です。');
if(!opts.waiveEngineers&&localEngineers<500)blockers.push(`工兵不足（必要500名以上・現地${Math.round(localEngineers)}名）`);
if(concurrent>=maxConcurrent)blockers.push(`同時鉄道工事の上限（${maxConcurrent}件）に達しています。工兵と陸軍向け鉄鋼配分を増やしてください。`);
if((base.cement||0)<cost.cement)blockers.push(`セメント不足（必要${cost.cement}・現在${Math.floor(base.cement||0)}・あと${Math.ceil(cost.cement-(base.cement||0))}）`);
if((base.iron||0)<cost.iron)blockers.push(`鉄鋼不足（必要${cost.iron}・現在${Math.floor(base.iron||0)}・あと${Math.ceil(cost.iron-(base.iron||0))}）`);
if(cost.manpower>0&&(mob.manpower||0)<cost.manpower)blockers.push(`人的資源不足（必要${cost.manpower}名・現在${Math.round(mob.manpower||0)}名）`);
if(cost.skilled>0&&(mob.skilled||0)<cost.skilled)blockers.push(`熟練工不足（必要${cost.skilled}名・現在${Math.round(mob.skilled||0)}名）`);
const label={double:'複線化',regauge:'改軌',upgrade:'鉄道化',newRoad:'新線公路建設',newRail:'新線鉄道建設'}[kind]+` ${base.short}—${targetBase.short}`;
return{ok:!blockers.length,reason:blockers[0]||'',blockers,kind,baseId,targetBaseId:targetBase.id,railwayId,owner,label,nm,actualNm,days,cost,
engineersRequired:opts.waiveEngineers?0:500,localEngineers,concurrent,maxConcurrent,
stock:{cement:Math.round(base.cement||0),iron:Math.round(base.iron||0),manpower:Math.round(mob.manpower||0),skilled:Math.round(mob.skilled||0)}};}
function railwayConstructionCandidates(state,baseId){ensureRailways(state);const base=(state.bases||[]).find(b=>b.id===baseId);if(!base)return[];const out=[];
const push=(c)=>{c.quote=railwayConstructionQuote(state,baseId,c.kind,c.railwayId||c.targetBaseId);out.push(c);};
(base.landRoutes||[]).forEach(lr=>{const peer=(state.bases||[]).find(b=>b.id===lr.to);const friendlyPeer=peer&&(peer.owner===base.owner||peer.accessOwner===base.owner||isAlliedPair(base.owner,peer.owner,state));if(!friendlyPeer||(lr.openedYear||0)>(state.eraYear||1935))return;if((state.facilityQueue||[]).some(q=>q.kind==='railwayConstruction'&&q.railwayId===lr.railwayId))return;const rec=state.historical.railways[lr.railwayId]||{};if(rec.kind==='railway'&&!rec.doubleTrack)push({kind:'double',railwayId:lr.railwayId,targetBaseId:lr.to,label:`複線化: ${(state.bases||[]).find(b=>b.id===lr.to)?.short||lr.to}`});
if(rec.kind==='railway'&&['metre','narrow','light'].includes(rec.gauge))push({kind:'regauge',railwayId:lr.railwayId,targetBaseId:lr.to,label:`改軌: ${(state.bases||[]).find(b=>b.id===lr.to)?.short||lr.to}`});
if(rec.kind==='road'&&!/連絡船|水運/.test(lr.name||''))push({kind:'upgrade',railwayId:lr.railwayId,targetBaseId:lr.to,label:`鉄道化: ${(state.bases||[]).find(b=>b.id===lr.to)?.short||lr.to}`});});
NEW_LINE_CANDIDATES.filter(c=>!c.legacyOnly&&(c.from===baseId||c.to===baseId)).forEach(c=>{const peer=c.from===baseId?c.to:c.from;const peerBase=(state.bases||[]).find(b=>b.id===peer);
// 相手拠点が敵所有の間は新線候補を出さない（自軍・同盟・使用権下のみ）
const friendlyPeer=peerBase&&(peerBase.owner===base.owner||peerBase.accessOwner===base.owner||isAlliedPair(base.owner,peerBase.owner,state));
if(friendlyPeer&&!(base.landRoutes||[]).some(lr=>lr.to===peer)){
if(c.seaCrossing){push({kind:'newRoad',targetBaseId:peer,label:`青函連絡船・港湾整備: ${peerBase.short}（海峡のため鉄道は建設不可）`});}
else{push({kind:'newRoad',targetBaseId:peer,label:`新線公路: ${peerBase.short}`});push({kind:'newRail',targetBaseId:peer,label:`新線鉄道: ${peerBase.short}`});}}});
return out;}
function startRailwayConstruction(state,baseId,kind,target,opts={}){const quote=railwayConstructionQuote(state,baseId,kind,target,opts);
if(!quote.ok)return{ok:false,reason:quote.reason,quote};
const base=(state.bases||[]).find(b=>b.id===baseId);
if(!Array.isArray(state.facilityQueue))state.facilityQueue=[];
// 見積もりと同額を消費する（表示・確認・実行の一致）
if(quote.cost.manpower>0||quote.cost.skilled>0){const labor=consumeManpower(state,quote.owner,{manpower:quote.cost.manpower,skilled:quote.cost.skilled});
if(!labor.ok)return{ok:false,reason:`鉄道工事の労働力不足（${labor.reason}）`,quote};}
base.cement-=quote.cost.cement;base.iron-=quote.cost.iron;
const job={id:nextFormationId('rail'),kind:'railwayConstruction',constructionKind:kind,railwayId:quote.railwayId,baseId,baseShort:base.short,targetBaseId:quote.targetBaseId,owner:quote.owner,label:quote.label,daysLeft:quote.days,totalDays:quote.days,cost:{cement:quote.cost.cement,iron:quote.cost.iron,manpower:quote.cost.manpower,skilled:quote.cost.skilled,materialEquivalent:quote.cost.materialEquivalent}};
state.facilityQueue.push(job);return{ok:true,job,quote};}
function completeRailwayConstruction(state,job,logs=[],playerSide){const h=ensureHistoricalSystems(state);ensureRailways(state);const base=(state.bases||[]).find(b=>b.id===job.baseId),target=(state.bases||[]).find(b=>b.id===job.targetBaseId);
const friendly=(b)=>b&&(b.owner===job.owner||b.accessOwner===job.owner||isAlliedPair(job.owner,b.owner,state));
if(!friendly(base)||!friendly(target)){if(visibleToPlayer(state,job.owner))logs.push(`【鉄道工事中断】${job.label}は拠点喪失のため中止されました。`);return{ok:false};}
let rec=h.railways[job.railwayId];
if(job.constructionKind==='newRoad'||job.constructionKind==='newRail'){const cand=NEW_LINE_CANDIDATES.find(c=>`${c.from}|${c.to}`===job.railwayId);if(!cand)return{ok:false};if(!h.customRailways.some(r=>r.id===job.railwayId))h.customRailways.push({id:job.railwayId,from:cand.from,to:cand.to,name:cand.name,kind:job.constructionKind==='newRail'?'railway':'road',chokepoint:cand.seaCrossing?'ferry':null,capacity:job.constructionKind==='newRail'?(cand.gauge==='metre'?358:550):160,openedYear:state.eraYear||1935,gauge:cand.gauge||'standard',doubleTrack:false,via:cand.via||[]});ensureRailways(state);rec=h.railways[job.railwayId];}
else if(!rec)return{ok:false};
else if(job.constructionKind==='double'){if(!rec.doubleTrack){rec.doubleTrack=true;rec.capacityMul=clamp((rec.capacityMul||1)*1.8,0.5,4);}}
else if(job.constructionKind==='regauge'){if(rec.gauge!=='standard'){const gaugeMul={metre:0.65,narrow:0.7,light:0.45}[rec.gauge]||0.65;rec.gauge='standard';rec.capacityMul=clamp((rec.capacityMul||1)*(0.9/gaugeMul),0.5,4);}} // 標準軌容量へ寄せる（狭軌改軌が標準軌幹線を上回る逆転を防ぐ）
else if(job.constructionKind==='upgrade'){if(rec.kind==='railway'){ensureRailways(state);return{ok:true};}const cand=NEW_LINE_CANDIDATES.find(c=>`${c.from}|${c.to}`===job.railwayId||`${c.to}|${c.from}`===job.railwayId);rec.kind='railway';if(cand?.gauge)rec.gauge=cand.gauge;rec.capacityOverride=(cand?.gauge||rec.gauge)==='metre'?358:(cand?.gauge||rec.gauge)==='narrow'?385:550;rec.nameOverride=(allRailwayDefs(state).find(r=>r.id===job.railwayId)?.name||'').replace(/公路|連絡路|水運連絡/g,'鉄道');}
ensureRailways(state);
if(job.owner===playerSide)logs.push(`【鉄道工事完成】${job.label}が完成しました。`);
return{ok:true};}
// 支援兵科の効果定数の正本。消費側（ground/logistics/UI）はここを参照し、
// 数値を直書きしない。工兵の数え方（充足逓減・重機支配・カテゴリ厳密）は
// 経路ごとに意図的に異なるため、ここでは統一しない（統一はバランス変更）。
const SUPPORT_BALANCE={
fillFloor:0.5,
engineer:{requiredMen:500,fortCostMul:0.7,buildPowerPerMan:0.02},
recon:{baseAccuracy:0.6,accuracyGain:0.3,fullMen:400,equipMenPerUnit:40,accuracyCap:0.9},
signals:{baseByOwner:{JP:0.85,US:1.15,UK:1.15,DE:1.1,CN:0.8,CCP:0.75,SU:0.9},gain:0.25,fullMen:300,min:0.7,max:1.45},
medical:{evacRate:0.25,fullMen:500,returnTurns:6,jungleThresholdMen:500,jungleOrgMul:1.3},
security:{garrisonWeight:1.5}};
const SUPPORT_TEMPLATES={
engineer:{label:'工兵隊',manpower:800,days:45,skilledFrac:0.35,note:'工事/復旧',equipment:{bulldozer:2}},
recon:{label:'偵察隊',manpower:400,days:30,skilledFrac:0.15,note:'敵推定精度向上',equipmentNeeds:[{cat:'infantryWeapon',prefer:'cavalry',count:4}]},
signals:{label:'通信隊',manpower:300,days:60,skilledFrac:0.45,note:'組織回復/砲撃連携',equipment:{}},
medical:{label:'衛生隊',manpower:500,days:45,skilledFrac:0.30,note:'損害後送',equipmentNeeds:[{cat:'logistics',prefer:'truck',count:2}]},
security:{label:'治安隊',manpower:1000,days:30,skilledFrac:0.05,note:'占領地治安',equipment:{}}};
function supportManpower(base,owner,category){return (base?.groundUnits||[]).filter(u=>u.owner===owner&&!u.marching&&u.category===category).reduce((a,u)=>{
// 装備不足時は効果を逓減する（充足率0で半分、満額で1.0。既存初期部隊は満額扱い）
const fill=Number.isFinite(u.equipmentFill)?Math.max(0,Math.min(1,u.equipmentFill)):1;
return a+(Number.isFinite(u.manpower)?Math.max(0,u.manpower):0)*(SUPPORT_BALANCE.fillFloor+(1-SUPPORT_BALANCE.fillFloor)*fill);},0);}
function reconAccuracy(base,owner){const B=SUPPORT_BALANCE.recon;const recon=supportManpower(base,owner,'recon');const cavalry=(base?.groundUnits||[]).filter(u=>u.owner===owner&&!u.marching).reduce((a,u)=>a+Object.entries(u.equipment||{}).filter(([k])=>/cavalry|armored_car/.test(k)).reduce((x,[,c])=>x+(Number.isFinite(c)?Math.max(0,c):0)*B.equipMenPerUnit,0),0);return clamp(B.baseAccuracy+B.accuracyGain*Math.min(1,(recon+cavalry)/B.fullMen),B.baseAccuracy,B.accuracyCap);}
function signalsFactor(base,owner){const B=SUPPORT_BALANCE.signals;const baseFactor=B.baseByOwner[owner]||1;const signals=supportManpower(base,owner,'signals');return clamp(baseFactor*(1+B.gain*Math.min(1,signals/B.fullMen)),B.min,B.max);}

// 通常兵科の新規編成テンプレート（歩兵・砲兵・機甲・騎兵・対空・輜重 × 規模）
// equipmentNeeds は装備カテゴリ単位の必要数。プレイヤーは備蓄在庫から実装備を
// 引き当て（不足分は充足率として戦力逓減）、AIは国内生産・共通装備の抽象割当とする。
const REGULAR_BRANCHES={
infantry:{label:'歩兵',unitCategory:'infantry',skilledFrac:0.08,order:'defense',needs:[['infantryWeapon',24],['artillery',4],['logistics',8]],sizes:[['battalion','大隊',1000,45],['regiment','連隊',3000,75],['division','師団',7000,120]]},
artillery:{label:'砲兵',unitCategory:'artillery',skilledFrac:0.25,order:'bombard',needs:[['artillery',18],['logistics',12]],sizes:[['battalion','大隊',600,60],['regiment','連隊',1800,90]]},
armor:{label:'機甲',unitCategory:'armor',skilledFrac:0.35,order:'defense',needs:[['armor',24],['infantryWeapon',6],['logistics',10]],sizes:[['battalion','大隊',800,75],['regiment','連隊',2000,110]]},
cavalry:{label:'騎兵',unitCategory:'infantry',skilledFrac:0.10,order:'defense',needs:[['infantryWeapon',18,'cavalry'],['logistics',8]],sizes:[['battalion','大隊',600,45],['regiment','連隊',1500,75]]},
antiAir:{label:'対空',unitCategory:'antiAir',skilledFrac:0.30,order:'defense',needs:[['antiAir',16],['logistics',8]],sizes:[['battalion','大隊',500,60],['regiment','連隊',1200,90]]},
logistics:{label:'輜重',unitCategory:'logistics',skilledFrac:0.15,order:'wait',needs:[['logistics',30]],sizes:[['battalion','大隊',600,40],['regiment','連隊',1500,70]]}};
const REGULAR_TEMPLATES={};
Object.entries(REGULAR_BRANCHES).forEach(([branch,def])=>{def.sizes.forEach(([size,sizeLabel,manpower,days])=>{
REGULAR_TEMPLATES[`${branch}_${size}`]={label:`${def.label}${sizeLabel}`,branch,unitCategory:def.unitCategory,manpower,days,skilledFrac:def.skilledFrac,order:def.order,
equipmentNeeds:def.needs.map(([cat,per1000,prefer])=>({cat,prefer:prefer||null,count:Math.max(1,Math.round(per1000*manpower/1000))}))};});});
function allFormationTemplates(){return {...SUPPORT_TEMPLATES,...REGULAR_TEMPLATES};}
// 装備カテゴリ必要数を実装備キーへ引き当てる。プレイヤーは備蓄在庫から消費し、
// AIは自国・共通の国内生産装備（輸入・供与・鹵獲品は除く）を抽象割当する。
function resolveFormationEquipment(state,owner,tpl,isPlayerOwner){
const types=global.SolomonGround?.GROUND_WEAPON_TYPES||{};
const year=state.eraYear||1935, month=state.eraMonth||1;
const ownerOk=(sp)=>sp.owner===owner||sp.owner==='BOTH'||(sp.owners||[]).includes(owner);
const unlocked=new Set(state.factions?.[owner]?.unlockedTechs||[]);
// 抽象給付の候補は研究解禁・調達区分・年代を満たす国内生産品のみ。
// 未解禁兵器・輸入/供与/鹵獲品を抽象で実在庫化しない（充足クレジットのみ上限0.7）。
const hasFactory=(state.bases||[]).some(b=>b.owner===owner&&(b.industry?.militaryFactory||0)>0);
// 生産終了年（2026-12-21）: 抽象給付でも終了済み旧式を新規に湧かせない。
// ただし同種別に生産可能な候補が無い陣営（ソ連戦車など後継未収録）だけは
// 部隊が丸裸にならないよう旧式キーでの抽象化を残す（下の候補選択で判定）。
const productionOpenKey=(k)=>{
  const entry=global.SolomonStrategicWorld?.getProductionWindow?.('ground',k,owner);
  return !entry||!Number.isFinite(entry.maxYear)||year<=entry.maxYear;};
const abstractOk=(sp,k)=>{
  // 軍需工場のない陣営（蘭印・仏印・タイ等）は輸入が主経路のため、抽象給付で
  // 実装備キーを無原資生成しない（充足クレジットのみ）。仏印1940年6月輸入停止の迂回も防ぐ。
  if(!hasFactory)return false;
  if(k&&!productionOpenKey(k))return false;
  if(owner==='FR'&&(year>1940||(year===1940&&month>=6)))return false;
  if(sp.build?.reqTech&&!unlocked.has(sp.build.reqTech))return false;
  const pr=sp.procurement;
  if(pr){
    if(pr.assemblyOnly&&pr.owner&&pr.owner!==owner)return false;
    if(pr.domesticCopy){
      const from=pr.domesticFrom;
      if(from&&(year<from[0]||(year===from[0]&&month<from[1])))return false;
    }else if(pr.mode&&pr.mode!=='domestic')return false;
    if(pr.until&&(year>pr.until[0]||(year===pr.until[0]&&month>pr.until[1])))return false;
    if(pr.from&&(year<pr.from[0]||(year===pr.from[0]&&month<pr.from[1])))return false;
  }
  return true;};
const equipment={},equipmentReal={},equipmentAbstract={};let needTotal=0,takenTotal=0;
const addEq=(bag,k,n)=>{if(n>0)bag[k]=(bag[k]||0)+n;};
const needs=tpl.equipmentNeeds||Object.entries(tpl.equipment||{}).map(([key,count])=>({key,count}));
needs.forEach((need)=>{
needTotal+=need.count;let left=need.count;
const pool=isPlayerOwner?(state.stockpile?.weapons||{}):(global.SolomonStrategicStockpile?.getFactionStockpile?.(state,owner)?.weapons||{});
const drawReal=(k)=>{
  if(left<=0)return;
  const take=Math.min(left,Math.max(0,Math.floor(pool[k]||0)));
  if(take>0){pool[k]-=take;if(pool[k]<=0)delete pool[k];addEq(equipment,k,take);addEq(equipmentReal,k,take);takenTotal+=take;left-=take;}};
const abstractCredit=(targets)=>{
  if(isPlayerOwner||left<=0)return;
  const floorGive=Math.max(0,Math.ceil(need.count*0.7)-(need.count-left));
  const giveTotal=Math.min(left,floorGive);
  if(giveTotal<=0)return;
  takenTotal+=giveTotal;left-=giveTotal;
  if(!targets.length)return; // 候補なし: 充足クレジットのみ（上限0.7）で実キーを持たせない
  const share=Math.floor(giveTotal/targets.length);let rest=giveTotal-share*targets.length;
  targets.forEach((k)=>{const give=share+(rest>0?1:0);if(rest>0)rest--;
    if(give>0){addEq(equipment,k,give);addEq(equipmentAbstract,k,give);}});};
if(need.key){ // 支援兵科の固定装備
  const spec=types[need.key];
  if(!spec||!ownerOk(spec)){abstractCredit([]);return;}
  drawReal(need.key);
  abstractCredit(abstractOk(spec,need.key)?[need.key]:[]);
  return;}
const candidates=Object.entries(types).filter(([k,sp])=>sp.category===need.cat&&ownerOk(sp)&&!sp.needsEmplacement
  &&(sp.build?.minYear||1935)<=year
  &&(need.prefer==='cavalry'||!k.includes('cavalry'))
)
 .sort((a,b)=>{
   const pref=(e)=>need.prefer&&e[0].includes(need.prefer)?0:1;
   const own=(e)=>e[1].owner===owner?0:1;
   return pref(a)-pref(b)||own(a)-own(b)||((b[1].build?.minYear||0)-(a[1].build?.minYear||0));});
candidates.forEach(([k])=>drawReal(k));
if(!isPlayerOwner){
  let absCands=candidates.filter(([k,sp])=>abstractOk(sp,k));
  if(!absCands.length){
    // 後継未収録で生産可能な候補が無い種別だけ、旧式キーでの抽象化を残す。
    absCands=candidates.filter(([k,sp])=>abstractOk(sp,null)&&!productionOpenKey(k));
  }
  const preferred=need.prefer?absCands.filter(([k])=>k.includes(need.prefer)):[];
  abstractCredit((preferred.length?preferred:absCands).map(([k])=>k));
}
});
return {equipment,equipmentReal,equipmentAbstract,equipmentFill:needTotal>0?takenTotal/needTotal:1,needTotal,takenTotal};}
// 解散返還率: 組織率が高い部隊ほど秩序ある復員・装備返納ができ、
// 壊滅寸前（低組織率）の部隊を解散して全額回収する悪用を防ぐ。
// 経験は小幅に効く（古参ほど装備管理が良い）。実範囲は人的資源
// 32.5〜72.5%・装備42.5〜87.5%・熟練工25〜60%で、組織率75%・経験45では
// 人的資源61%・装備75%・熟練工51%になる。
function disbandRefundRates(unit){
const org=clamp(Number.isFinite(unit?.orgPct)?unit.orgPct:100,0,100)/100;
const exp=clamp(Number.isFinite(unit?.experience)?unit.experience:50,0,100)/100;
return{
manpowerRate:clamp(0.35+0.35*org+0.05*(exp-0.5),0.30,0.75),
equipmentRate:clamp(0.45+0.40*org+0.05*(exp-0.5),0.40,0.90),
skilledRate:clamp(0.25+0.35*org,0.25,0.60),org,exp};}
// 部隊解散: 返還率は組織率・経験で変動（上記）。交戦中・行軍中・乗船中・
// 敵拠点駐留中は解散できない。
function validateStationedUnit(state,baseId,unitId,verb){
const base=(state.bases||[]).find(b=>b.id===baseId);
const unit=(base?.groundUnits||[]).find(u=>u.id===unitId);
if(!base||!unit)return{ok:false,reason:'部隊が見つかりません。'};
if(unit.marching)return{ok:false,reason:`行軍中の部隊は${verb}できません。`,base,unit};
if(unit.embarked||unit.aboardFleetId)return{ok:false,reason:`乗船中の部隊は${verb}できません。`,base,unit};
if(base.owner!==unit.owner)return{ok:false,reason:`自軍拠点に駐留していない部隊は${verb}できません${verb==='解散'?'（前線・占領地での解散不可）':''}。`,base,unit};
if(hostilePresentAt(state,base,unit.owner))return{ok:false,reason:`交戦中の部隊は${verb}できません。`,base,unit};
return{ok:true,base,unit};}
function canDisbandGroundUnit(state,baseId,unitId){return validateStationedUnit(state,baseId,unitId,'解散');}
function disbandGroundUnit(state,baseId,unitId,actorSide=null){
ensureHistoricalSystems(state);
const chk=canDisbandGroundUnit(state,baseId,unitId);
if(chk.ok&&actorSide&&chk.unit.owner!==actorSide)return{ok:false,reason:'同盟国の部隊は解散できません（同盟国が担当します）。'};
if(!chk.ok)return{ok:false,reason:chk.reason};
const {base,unit}=chk;
const rates=disbandRefundRates(unit);
const manpowerNominal=Math.round(Math.max(0,unit.manpower||0)*rates.manpowerRate);
const skilledNominal=unit.formedViaFormation?Math.round(Math.max(0,unit.skilledInvested||0)*rates.skilledRate):0;
const added=refundManpower(state,unit.owner,{manpower:manpowerNominal,skilled:skilledNominal});
const manpowerBack=added.manpower||0,skilledBack=added.skilled||0;
const capped=manpowerBack<manpowerNominal||skilledBack<skilledNominal;
const equipmentBack=returnEquipmentToPool(state,unit.owner,unit.equipment,rates.equipmentRate,unit.abstractEquipment);
// ID重複があっても対象の1件だけを除去する
const idx=base.groundUnits.indexOf(unit);
if(idx>=0)base.groundUnits.splice(idx,1);
return{ok:true,name:unit.name,manpowerBack,skilledBack,manpowerNominal,skilledNominal,equipmentBack,rates,
summary:`${unit.name}を解散しました（組織率${Math.round(rates.org*100)}%・人的資源${manpowerBack}名（返還率${Math.round(rates.manpowerRate*100)}%）${skilledNominal?`・熟練工${skilledBack}名`:''}を返還${capped?'（動員上限のため一部は切り捨て）':''}${Object.keys(equipmentBack).length?`、装備の約${Math.round(rates.equipmentRate*100)}%を備蓄在庫へ返納`:''}）。`};}


// 部隊の合併・再編: 同拠点・同所有者・同兵科の駐留部隊を最大部隊へ寄せる。
// 兵力・装備は単純合計（上限超過分は供出側に残す部分合併）、組織率・経験・
// 装備充足率・テンプレート品質は兵力加重平均、定員・熟練工投資は合算する。
// 上限は兵科ごとの編制上限（歩兵は師団級をやや超える12000名まで）。
const MERGE_CAPS={infantry:12000,artillery:3600,armor:4000,antiAir:2400,logistics:3000,engineer:1600,recon:800,signals:600,medical:1000,security:2000,coastalArtillery:2000,heavyMachinery:1600,landingCraft:1600};
function mergePeersOf(base,unit){
const category=unit.category||'infantry';
return (base.groundUnits||[]).filter(u=>u.owner===unit.owner&&(u.category||'infantry')===category&&!u.marching&&!u.embarked&&!u.aboardFleetId&&(u.manpower||0)>0);}
function canMergeGroundUnits(state,baseId,unitId){
const chk=validateStationedUnit(state,baseId,unitId,'合併');
if(!chk.ok)return chk;
const {base,unit}=chk;
const peers=mergePeersOf(base,unit);
if(peers.length<2)return{ok:false,reason:'同じ兵科の合併相手がこの拠点にいません。',base,unit};
const cap=MERGE_CAPS[unit.category||'infantry']||7000;
const target=peers.reduce((a,b)=>(b.manpower||0)>(a.manpower||0)?b:a,peers[0]);
if((target.manpower||0)>=cap)return{ok:false,reason:`${target.name}は既に合併上限（${cap}名）に達しています。`,base,unit};
return{ok:true,base,unit,peers,target,cap};}
function mergeGroundUnits(state,baseId,unitId,actorSide=null){
ensureHistoricalSystems(state);
const chk=canMergeGroundUnits(state,baseId,unitId);
if(chk.ok&&actorSide&&chk.unit.owner!==actorSide)return{ok:false,reason:'同盟国の部隊は合併できません（同盟国が担当します）。'};
if(!chk.ok)return{ok:false,reason:chk.reason};
const {base,peers,target,cap}=chk;
const donors=peers.filter(u=>u!==target).sort((a,b)=>(a.manpower||0)-(b.manpower||0));
let mergedUnits=0,mergedMen=0;
const absorbed=new Set();
for(const donor of donors){
  if((target.manpower||0)>=cap)break;
  const room=cap-(target.manpower||0);
  const take=Math.min(room,Math.max(0,donor.manpower||0));
  if(take<=0)continue;
  const frac=take/Math.max(1,donor.manpower||0);
  const beforeMen=target.manpower||0,afterMen=beforeMen+take;
  const wavg=(field,fallback)=>{const tv=Number.isFinite(target[field])?target[field]:fallback;const dv=Number.isFinite(donor[field])?donor[field]:fallback;return (tv*beforeMen+dv*take)/Math.max(1,afterMen);};
  target.orgPct=Math.round(wavg('orgPct',100));
  target.experience=Math.round(wavg('experience',50));
  if(Number.isFinite(target.equipmentFill)||Number.isFinite(donor.equipmentFill))target.equipmentFill=wavg('equipmentFill',1);
  if(Number.isFinite(target.templateQuality)||Number.isFinite(donor.templateQuality))target.templateQuality=wavg('templateQuality',1);
  target.equipment=target.equipment||{};
  Object.entries(donor.equipment||{}).forEach(([k,n])=>{const move=frac>=1?Math.max(0,n||0):Math.floor(Math.max(0,n||0)*frac);if(move>0){target.equipment[k]=(target.equipment[k]||0)+move;donor.equipment[k]=Math.max(0,n||0)-move;}});
  target.abstractEquipment=target.abstractEquipment||{};
  Object.entries(donor.abstractEquipment||{}).forEach(([k,n])=>{const move=frac>=1?Math.max(0,n||0):Math.floor(Math.max(0,n||0)*frac);if(move>0){target.abstractEquipment[k]=(target.abstractEquipment[k]||0)+move;donor.abstractEquipment[k]=Math.max(0,n||0)-move;}});
  // 装備充足: 抽象保有は供出割合で移し、必要数プロファイルと基準充足は兵力加重平均
  ensureEquipmentFill(target);ensureEquipmentFill(donor);
  target.equipmentCreditByCat=target.equipmentCreditByCat||{};
  Object.entries(donor.equipmentCreditByCat||{}).forEach(([cat,n])=>{
    const move=frac>=1?Math.max(0,n||0):Math.max(0,(n||0)*frac);
    if(move>0){target.equipmentCreditByCat[cat]=Number(((target.equipmentCreditByCat[cat]||0)+move).toFixed(2));
      donor.equipmentCreditByCat[cat]=Number(Math.max(0,(n||0)-move).toFixed(2));}});
  const mergedProfile={};
  [...new Set([...Object.keys(target.equipmentNeedProfile||{}),...Object.keys(donor.equipmentNeedProfile||{})])]
  .forEach(cat=>{mergedProfile[cat]=(((target.equipmentNeedProfile?.[cat]||0)*beforeMen)
    +((donor.equipmentNeedProfile?.[cat]||0)*take))/Math.max(1,afterMen);});
  target.equipmentNeedProfile=mergedProfile;
  target.equipmentFillBaseline=wavg('equipmentFillBaseline',target.equipmentFillBaseline??1);
  target.equipmentFillSeeded=Boolean(target.equipmentFillSeeded||donor.equipmentFillSeeded);
  const donorBaseEst=Math.max(0,donor.garrisonBaseEst||0);
  if(donorBaseEst>0){
    const moveBaseEst=Math.min(Math.max(0,cap-Math.max(0,target.garrisonBaseEst||0)),frac>=1?donorBaseEst:Math.round(donorBaseEst*frac));
    target.garrisonBaseEst=Math.min(cap,Math.max(0,target.garrisonBaseEst||0)+moveBaseEst);
    donor.garrisonBaseEst=donorBaseEst-moveBaseEst;
    if(donor.garrisonGrowth)target.garrisonGrowth=true;
    if(donor.initialGarrison&&moveBaseEst>0&&target.initialGarrison===undefined)target.initialGarrison=true;
  }
  // 定員・熟練工投資は供出割合で比例配分し、合計を保存する（増殖させない）
  const donorEst=Math.max(0,donor.establishment||donor.manpower||0);
  // 定員も合併上限まで（現在兵力だけ上限にすると補充で上限を大きく超えて増える）
  const estRoom=Math.max(0,cap-Math.max(0,target.establishment||beforeMen));
  const moveEst=Math.min(estRoom,frac>=1?donorEst:Math.round(donorEst*frac));
  target.establishment=Math.min(cap,Math.max(0,target.establishment||beforeMen)+moveEst);
  donor.establishment=donorEst-moveEst;
  const donorSkilled=Math.max(0,donor.skilledInvested||0);
  const moveSkilled=frac>=1?donorSkilled:Math.round(donorSkilled*frac);
  target.skilledInvested=Math.max(0,target.skilledInvested||0)+moveSkilled;
  donor.skilledInvested=donorSkilled-moveSkilled;
  if(donor.formedViaFormation)target.formedViaFormation=true;
  target.manpower=afterMen;
  donor.manpower=Math.max(0,(donor.manpower||0)-take);
  computeEquipmentFill(target);if(donor.manpower>0)computeEquipmentFill(donor);
  mergedMen+=take;
  if(donor.manpower<=0){mergedUnits++;absorbed.add(donor);}
}
if(mergedMen<=0)return{ok:false,reason:'合併できる兵力がありません。'};
// 削除は完全吸収された供出部隊のみ（無関係な0名部隊・他兵科・他所有者を消さない）
if(absorbed.size)base.groundUnits=base.groundUnits.filter(u=>!absorbed.has(u));
return{ok:true,targetId:target.id,name:target.name,manpower:target.manpower,mergedUnits,mergedMen,cap,
summary:`${target.name}へ同兵科${mergedMen}名を合併しました（現在${target.manpower}名・組織率${Math.round(target.orgPct??100)}%）。`};}
// 編成中ジョブの取消: 進捗が浅いほど返還率が高い（人的資源・熟練工は
// 開始直後90%→完了直前50%で、拠点喪失中断の50%と整合。装備は訓練消耗を
// 見て100%→80%）。二重取消はジョブ不在で拒否する。
function cancelUnitFormation(state,jobId,actorSide=null){
ensureHistoricalSystems(state);
if(!Array.isArray(state.facilityQueue))return{ok:false,reason:'編成中の部隊がありません。'};
const idx=state.facilityQueue.findIndex(q=>q.id===jobId&&q.kind==='unitFormation');
if(idx<0)return{ok:false,reason:'編成中の部隊が見つかりません（既に完了・取消済みの可能性）。'};
const job=state.facilityQueue[idx];
if(actorSide&&job.owner!==actorSide)return{ok:false,reason:'同盟国の部隊編成は取り消せません（同盟国が担当します）。'};
// 拠点喪失後の取消は認めない（拠点喪失中断の半分返還を取消の高返還率で回避させない）
const base=(state.bases||[]).find(b=>b.id===job.baseId);
if(!base||base.owner!==job.owner)return{ok:false,reason:'拠点を喪失しているため編成取消はできません（編成中断として処理されます）。'};
const total=Math.max(1,job.totalDays||job.daysLeft||1);
const progress=clamp(1-Math.max(0,job.daysLeft||0)/total,0,1);
const manpowerRate=0.9-0.4*progress,equipmentRate=1-0.2*progress;
const totalMen=Math.max(0,job.manpower||0)+Math.max(0,job.supportManpower||0);
const manpowerNominal=Math.round(totalMen*manpowerRate);
const skilledNominal=Math.round(Math.max(0,job.skilledNeed||0)*manpowerRate);
const added=refundManpower(state,job.owner,{manpower:manpowerNominal,skilled:skilledNominal});
const manpowerBack=added.manpower||0,skilledBack=added.skilled||0;
const capped=manpowerBack<manpowerNominal||skilledBack<skilledNominal;
const equipmentBack=returnEquipmentToPool(state,job.owner,job.equipment,equipmentRate,job.abstractEquipment);
Object.entries(job.supportEquipment||{}).forEach(([cat,eq])=>{
  Object.entries(returnEquipmentToPool(state,job.owner,eq,equipmentRate,job.supportAbstractEquipment?.[cat]))
    .forEach(([k,n])=>{equipmentBack[k]=(equipmentBack[k]||0)+n;});});
state.facilityQueue.splice(idx,1);
return{ok:true,label:job.label,progress,manpowerBack,skilledBack,manpowerNominal,skilledNominal,equipmentBack,
summary:`${job.label}の編成を取消しました（進捗${Math.round(progress*100)}%・人的資源${manpowerBack}名・熟練工${skilledBack}名を返還${capped?'（動員上限のため一部は切り捨て）':''}${Object.keys(equipmentBack).length?'、装備の大半を備蓄在庫へ返納':''}）。`};}

const SUPPORT_SKILLED_FRAC=Object.fromEntries(Object.entries(SUPPORT_TEMPLATES).map(([k,t])=>[k,t.skilledFrac]));
// 師団支援付属パッケージ: 歩兵師団編成時に工兵・偵察・通信・衛生を
// 師団付属部隊として同時編成する（合計1000名・訓練+15日）。
const DIVISION_SUPPORT_PACKAGE=[
{category:'engineer',label:'工兵隊',manpower:400,equipment:{bulldozer:1}},
{category:'recon',label:'偵察隊',manpower:200,equipmentNeeds:[{cat:'infantryWeapon',prefer:'cavalry',count:2}]},
{category:'signals',label:'通信隊',manpower:150,equipment:{}},
{category:'medical',label:'衛生隊',manpower:250,equipmentNeeds:[{cat:'logistics',prefer:'truck',count:1}]}];
function divisionSupportCost(){return{manpower:DIVISION_SUPPORT_PACKAGE.reduce((a,x)=>a+x.manpower,0),
skilled:Math.round(DIVISION_SUPPORT_PACKAGE.reduce((a,x)=>a+x.manpower*(SUPPORT_SKILLED_FRAC[x.category]||0),0)),extraDays:15};}
function startUnitFormation(state,baseId,category,opts={},actorSide=null){const h=ensureHistoricalSystems(state);const base=(state.bases||[]).find(b=>b.id===baseId);const tpl=allFormationTemplates()[category];if(!base||!tpl)return{ok:false,reason:'編成する部隊の種類を選んでください。'};if(base.groundBattle?.active||hostilePresentAt(state,base,base.owner))return{ok:false,reason:`${base.short}は地上戦闘中のため新規編成できません。`};
const actor=actorSide||opts?.actorSide||null; // actorSide指定時は所有国以外の運用を拒否（省略時は従来どおり）
if(actor&&actor!==base.owner)return{ok:false,reason:`${base.short}は同盟国の拠点です。部隊編成は同盟国が担当します。`};
const owner=base.owner;const mob=h.mobilization[owner];
const withSupport=!!opts.withSupport&&category==='infantry_division';
const supportCost=withSupport?divisionSupportCost():{manpower:0,skilled:0,extraDays:0};
const totalManpower=tpl.manpower+supportCost.manpower;
const skilledNeed=Math.round(tpl.manpower*(tpl.skilledFrac??SUPPORT_SKILLED_FRAC[category]??0.1))+supportCost.skilled;
if(!mob||mob.manpower<totalManpower)return{ok:false,reason:`人的資源不足（必要${totalManpower}名・現在${Math.round(mob?.manpower||0)}名）。`};
if((mob.skilled||0)<skilledNeed)return{ok:false,reason:`熟練工不足（${tpl.label}編成には熟練工${skilledNeed}名が必要・現在${Math.round(mob.skilled||0)}名）。`};
if(!Array.isArray(state.facilityQueue))state.facilityQueue=[];
if(state.facilityQueue.filter(q=>q.kind==='unitFormation'&&q.baseId===baseId).length>=2)return{ok:false,reason:'この拠点では同時に2部隊までしか編成できません。'};
const maxConcurrent=Math.max(3,Math.round(6*((MOBILIZATION_BASE[owner]?.manpower||1000000)/4200000))+(mob.level||0)*2);
if(state.facilityQueue.filter(q=>q.kind==='unitFormation'&&q.owner===owner).length>=maxConcurrent)return{ok:false,reason:`同時編成の上限（${maxConcurrent}部隊）に達しています。訓練施設と人的資源の制約です。`};
mob.manpower-=totalManpower;mob.skilled-=skilledNeed;
const isPlayerOwner=owner===(state.playerSide||'JP');
// AIは生産抽象化として装備充足扱い。プレイヤーは備蓄在庫の充足率で効果が逓減する。
// 師団付属の装備は師団本体と分けて保持し、完成時に各付属部隊へ配分する。
const mainRes=resolveFormationEquipment(state,owner,tpl,isPlayerOwner);
const equipment=mainRes.equipment;
let needTotal=mainRes.needTotal,takenTotal=mainRes.takenTotal;
const supportEquipment={},supportEquipmentFills={},supportAbstractEquipment={};
if(withSupport){DIVISION_SUPPORT_PACKAGE.forEach((sp)=>{
const r=resolveFormationEquipment(state,owner,sp,isPlayerOwner);
supportEquipment[sp.category]=r.equipment;supportAbstractEquipment[sp.category]=r.equipmentAbstract;
supportEquipmentFills[sp.category]=r.equipmentFill;
needTotal+=r.needTotal;takenTotal+=r.takenTotal;});}
const equipmentFill=needTotal>0?takenTotal/needTotal:1;
const skilledRef=(MOBILIZATION_BASE[owner]?.skilled||200000)*MOB_INIT_FRAC.skilled;
const skilledMul=clamp(1.35-0.35*((mob.skilled||0)/Math.max(1,skilledRef)),0.9,1.5);
const days=Math.round((tpl.days+supportCost.extraDays)*skilledMul);
const job={id:nextFormationId('form'),kind:'unitFormation',category,baseId,baseShort:base.short,owner,label:`${tpl.label}${withSupport?'（支援付属）':''}編成 ${base.short}`,daysLeft:days,totalDays:days,manpower:tpl.manpower,supportManpower:supportCost.manpower,withSupport,skilledNeed,mainSkilledNeed:skilledNeed-supportCost.skilled,supportSkilledNeed:supportCost.skilled,equipment,abstractEquipment:mainRes.equipmentAbstract,equipmentFill,mainEquipmentFill:mainRes.equipmentFill,supportEquipment,supportAbstractEquipment,supportEquipmentFills};
state.facilityQueue.push(job);return{ok:true,job};}

function formationNeedProfile(tpl,manpower){
const needs=tpl.equipmentNeeds||Object.entries(tpl.equipment||{}).map(([key,count])=>({key,count}));
const profile={};
needs.forEach(need=>{
const cat=need.cat||global.SolomonGround?.GROUND_WEAPON_TYPES?.[need.key]?.category;
if(cat&&need.count>0)profile[cat]=(profile[cat]||0)+need.count/Math.max(1,manpower)*1000;});
return Object.keys(profile).length?profile:{...(EQUIPMENT_FILL_BALANCE.formationProfiles[tpl.unitCategory||tpl.category]
||EQUIPMENT_FILL_BALANCE.unitProfiles[tpl.category]||{infantryWeapon:6})};}
function completeUnitFormation(state,job,logs=[],playerSide){
const base=(state.bases||[]).find(b=>b.id===job.baseId);
const tpl=allFormationTemplates()[job.category];
// 拠点喪失・不明兵科（旧セーブ破損等）は無言で消さず、半分返還＋装備返納＋ログ
if(!base||base.owner!==job.owner||!tpl){
const added=refundManpower(state,job.owner,{
manpower:Math.round((Math.max(0,job.manpower||0)+Math.max(0,job.supportManpower||0))*0.5),
skilled:Math.round(Math.max(0,job.skilledNeed||0)*0.5)});
returnEquipmentToPool(state,job.owner,job.equipment,1,job.abstractEquipment);
Object.entries(job.supportEquipment||{}).forEach(([cat,eq])=>returnEquipmentToPool(state,job.owner,eq,1,job.supportAbstractEquipment?.[cat]));
const why=!tpl?'不明な兵科のため':'拠点喪失のため';
logs.push(`【編成中断】${job.label||'編成中部隊'}は${why}中止されました（人的資源${added.manpower||0}名・熟練工${added.skilled||0}名と装備を返還）。`);
return{ok:false};}
if(!Array.isArray(base.groundUnits))base.groundUnits=[];
const unitCategory=tpl.unitCategory||job.category;
const seq=base.groundUnits.filter(u=>(u.name||'').includes(tpl.label)).length+1;
const fill=clamp(Number.isFinite(job.mainEquipmentFill)?job.mainEquipmentFill
:(Number.isFinite(job.equipmentFill)?job.equipmentFill:1),0,1);
// 師団本体の熟練工投資は師団分のみ（付属分は各付属部隊へ個別計上し二重計上しない）
const supportSkilledTotal=job.withSupport
?DIVISION_SUPPORT_PACKAGE.reduce((a,sp)=>a+Math.round(sp.manpower*(SUPPORT_SKILLED_FRAC[sp.category]||0)),0):0;
const mainSkilled=Number.isFinite(job.mainSkilledNeed)?Math.max(0,job.mainSkilledNeed)
:Math.max(0,(job.skilledNeed||0)-supportSkilledTotal);
base.groundUnits.push({id:nextFormationId(job.category+'_'+base.id),owner:job.owner,name:`${base.short}${tpl.label}${seq>1?seq:''}`,category:unitCategory,manpower:job.manpower,orgPct:75,equipment:job.equipment||{},abstractEquipment:job.abstractEquipment||{},initialGarrison:false,equipmentFill:fill,operationOrder:tpl.order||({recon:'wait',signals:'wait',medical:'wait'}[job.category]||'defense'),establishment:job.manpower,experience:45,formedViaFormation:true,skilledInvested:mainSkilled,templateKey:'new_formation',templateLabel:tpl.label,templateQuality:0.7+0.3*fill,equipmentNeedProfile:formationNeedProfile(tpl,job.manpower),equipmentFillBaseline:fill});
ensureEquipmentFill(base.groundUnits[base.groundUnits.length-1],base);
if(job.withSupport){DIVISION_SUPPORT_PACKAGE.forEach((sp)=>{
const spSkilled=Math.round(sp.manpower*(SUPPORT_SKILLED_FRAC[sp.category]||0));
const spFill=clamp(Number.isFinite(job.supportEquipmentFills?.[sp.category])
?job.supportEquipmentFills[sp.category]
:(Number.isFinite(job.equipmentFill)?job.equipmentFill:1),0,1);
base.groundUnits.push({id:nextFormationId(sp.category+'_'+base.id),owner:job.owner,name:`${base.short}${tpl.label}付属${sp.label}`,category:sp.category,manpower:sp.manpower,orgPct:75,equipment:job.supportEquipment?.[sp.category]||{},abstractEquipment:job.supportAbstractEquipment?.[sp.category]||{},initialGarrison:false,equipmentFill:spFill,operationOrder:({recon:'wait',signals:'wait',medical:'wait'}[sp.category]||'defense'),establishment:sp.manpower,experience:45,formedViaFormation:true,skilledInvested:spSkilled,templateKey:'division_support',templateLabel:`師団付属${sp.label}`,templateQuality:0.7+0.3*spFill,equipmentNeedProfile:formationNeedProfile(sp,sp.manpower),equipmentFillBaseline:spFill});
ensureEquipmentFill(base.groundUnits[base.groundUnits.length-1],base);});}
if(job.owner===playerSide)logs.push(`【部隊編成完了】${base.short}に${tpl.label}（${job.manpower}名）${job.withSupport?'と付属支援部隊（工兵・偵察・通信・衛生 計1000名）':''}が編成されました。`);
return{ok:true};}

// 衛生後送の復帰処理。期限が来た後送兵を人的資源へ戻す。
function processMedicalReturns(state,h,logs) {
  if (!Array.isArray(h.medicalReturns)) return;
  const turn=state.currentTurn||1;
  // 同一陣営・同一復帰ターンの後送は合算して一度だけ計上する（二重計上・ログ重複防止）
  const dueBySide={};
  h.medicalReturns=h.medicalReturns.filter((r)=>{
    if ((r.readyTurn||0)>turn) return true;
    dueBySide[r.side]=(dueBySide[r.side]||0)+(r.men||0);
    return false;
  });
  Object.entries(dueBySide).forEach(([side,men])=>{
    if(men<=0)return;
    const mob=h.mobilization[side];
    if(mob)mob.manpower=Math.min(mobilizationCap(side,'manpower',mob.level),(mob.manpower||0)+men);
    if(side===(state.playerSide||'JP'))logs.push(`【衛生後送】負傷兵${men}名が回復し人的資源へ復帰しました。`);
  });
}
const AI_SUPPORT_CATS=['engineer','recon','signals','medical','security'];
// AI総兵力上限: 動員総枠の12%（CNは30万人で頭打ち）。
// ソ連は対独戦中、極東（地図内）へ総動員級の兵力を編成できないよう×0.5。
// 独降伏＋太平洋交戦で解放され、太平洋戦争回避世界では解放しない。
function aiFormationCap(side,state=null){
const base=Math.min((MOBILIZATION_BASE[side]?.manpower||1000000)*0.12,side==='CN'?300000:Infinity);
if(side==='SU'&&state)return Math.round(base*suFarEastCapMul(state));
return base;}
// 現在兵力・編成中兵力・支援部隊数（編成中ジョブの支援付属分も数える）
function aiFormationLoad(state,side){
let total=0,supportCount=0;
(state.bases||[]).forEach(b=>(b.groundUnits||[]).filter(u=>u.owner===side).forEach(u=>{
  total+=Math.max(0,u.manpower||0);
  if(AI_SUPPORT_CATS.includes(u.category))supportCount++;}));
let queued=0,queuedSupport=0;
(state.facilityQueue||[]).filter(q=>q.kind==='unitFormation'&&q.owner===side).forEach(q=>{
  queued+=Math.max(0,q.manpower||0)+Math.max(0,q.supportManpower||0);
  if(AI_SUPPORT_CATS.includes(q.category))queuedSupport++;
  if(q.withSupport)queuedSupport+=DIVISION_SUPPORT_PACKAGE.length;});
return{total,queued,supportCount,queuedSupport,cap:aiFormationCap(side,state)};}
// AI主要国の支援兵科編成。20ターンごとに兵科を回し、陣営あたり12部隊まで。
function processAiSupportFormation(state) {
  if (((state.currentTurn||1)%20)!==0) return;
  const order=['engineer','signals','medical','recon','security'];
  ['US','UK','CN','DE','IT','SU'].forEach((side)=>{
    if(side===(state.playerSide||'JP'))return;
    const majors=(state.bases||[]).filter((b)=>b.owner===side&&(b.tier||3)<=2);
    const base=majors.find((b)=>!['engineer','signals','medical'].some((cat)=>supportManpower(b,side,cat)>0))||majors[0];
    if (!base) return;
    const cat=order[(((state.currentTurn||1)/20+['US','UK','CN','DE','IT','SU'].indexOf(side))%order.length)|0];
    const load=aiFormationLoad(state,side);
    const tpl=allFormationTemplates()[cat];
    // 支援12部隊上限は編成中ジョブ（支援付属分含む）も数え、総兵力上限も判定する
    if (cat&&tpl&&load.supportCount+load.queuedSupport<12
      &&load.total+load.queued+tpl.manpower<=load.cap) startUnitFormation(state,base.id,cat);
  });
}

// AI通常兵科の新規編成。交戦中または動員Lv1以上の陣営が30ターンごとに、
// 現在の兵科構成が目標比率から最も不足している兵科を編成する
// （歩兵62%・砲兵12%・機甲8%・対空5%・輜重8%・支援5%目安）。
// 総兵力上限は動員総枠の12%（CNは30万人で頭打ち＝人的補充の厚みと
// 二重にしない）。編成中ジョブの兵力も上限判定に含め、増殖を防ぐ。
function processAiRegularFormation(state){
if(((state.currentTurn||1)%30)!==0)return;
const h=ensureHistoricalSystems(state);
['US','UK','CN','DE','IT','SU','FR','NL','AU','TH','MAN','CCP'].forEach((side)=>{
if(side===(state.playerSide||'JP'))return;
const mob=h.mobilization[side];if(!mob)return;
const atWar=FACTIONS.some(x=>x!==side&&isWarPair(side,x,state));
if(!atWar&&(mob.level||0)<1)return;
const byCat={};let total=0;
(state.bases||[]).forEach(b=>(b.groundUnits||[]).filter(u=>u.owner===side).forEach(u=>{const c=u.category||'infantry';byCat[c]=(byCat[c]||0)+(u.manpower||0);total+=(u.manpower||0);}));
const load=aiFormationLoad(state,side);
const queued=load.queued,cap=load.cap;
if(total+queued>=cap)return;
const majors=(state.bases||[]).filter(b=>b.owner===side&&(b.tier||3)<=2&&!b.groundBattle?.active&&!hostilePresentAt(state,b,side))
 .sort((a,b)=>((b.population||0)-(a.population||0)));
// 後方1拠点への集中を避ける: 編成中兵力も含め9,000名未満の最少拠点を優先する
const menAt=(b)=>(b.groundUnits||[]).filter(u=>u.owner===side).reduce((a,u)=>a+(u.manpower||0),0)
 +(state.facilityQueue||[]).filter(q=>q.kind==='unitFormation'&&q.baseId===b.id&&q.owner===side).reduce((a,q)=>a+(q.manpower||0)+(q.supportManpower||0),0);
const free=majors.filter(b=>(state.facilityQueue||[]).filter(q=>q.kind==='unitFormation'&&q.baseId===b.id).length<2)
 .sort((a,b)=>menAt(a)-menAt(b));
const base=free.find(b=>menAt(b)<9000)||free[0]||majors[0];
if(!base)return;
const major=(MOBILIZATION_BASE[side]?.manpower||0)>=3000000;
const supportCats=['engineer','recon','signals','medical','security'];
const supportMen=supportCats.reduce((a,c)=>a+(byCat[c]||0),0);
const supportCount=load.supportCount+load.queuedSupport; // 編成中（支援付属分含む）も上限に数える
// 目標比率に対する不足度（目標兵力-現在兵力）が最大の兵科を選ぶ。
// 機甲は工業基盤のある主要国・交戦時のみ、支援は既存上限12部隊まで。
const desired=[
 {key:major?'infantry_regiment':'infantry_battalion',cat:'infantry',ratio:0.62},
 {key:major?'artillery_regiment':'artillery_battalion',cat:'artillery',ratio:0.12},
 {key:(major&&atWar&&['US','DE','SU','UK'].includes(side))?'armor_regiment':'armor_battalion',cat:'armor',ratio:0.08,ok:major||atWar},
 {key:major?'antiAir_regiment':'antiAir_battalion',cat:'antiAir',ratio:0.05},
 {key:major?'logistics_regiment':'logistics_battalion',cat:'logistics',ratio:0.08},
 {key:supportCats[((state.currentTurn||1)/30+side.length)%supportCats.length|0],cat:'support',ratio:0.05,ok:supportCount<12}];
const denom=Math.max(total,1);
const choice=desired.filter(d=>d.ok!==false)
 .map(d=>({...d,deficit:d.ratio-(d.cat==='support'?supportMen:(byCat[d.cat]||0))/denom}))
 .sort((a,b)=>b.deficit-a.deficit)[0];
if(!choice)return;
// 歩兵師団級に育てる余地がある主要国は、歩兵不足が大きい時に支援付属師団も選ぶ
if(choice.cat==='infantry'&&major&&atWar&&choice.deficit>0.25&&total+queued+8000<=cap
  &&supportCount+DIVISION_SUPPORT_PACKAGE.length<=12){
  const r=startUnitFormation(state,base.id,'infantry_division',{withSupport:true});
  if(r.ok)return;
}
// 今回分を含めて上限を超える編成は開始しない（収まる小規模編成があればそちらへ）
let key=choice.key;
const tplOf=(k)=>allFormationTemplates()[k];
if(tplOf(key)&&total+queued+tplOf(key).manpower>cap){
  const smaller=key.replace('_regiment','_battalion');
  if(smaller!==key&&tplOf(smaller)&&total+queued+tplOf(smaller).manpower<=cap)key=smaller;
  else return;
}
startUnitFormation(state,base.id,key);
});}

function processHistoricalSystems(state,date,logs=[]) {
const h=ensureHistoricalSystems(state);
processTimeline(state,date,logs);
processAllocationDrift(state);
processShipping(state,logs);
processMobilization(state,logs);
processChina(state,logs);
processAllyRequests(state,logs);
processRailStock(state,logs);
processRailways(state,logs);
processGarrisonGrowth(state,logs);
processConditionLinkage(state,logs);
    processGroundReplenishment(state,logs);
processMedicalReturns(state,h,logs);
processAiSupportFormation(state);
processAiRegularFormation(state);
processObjectives(state,date,logs);
return h;
}
function summary(state,side) {
const h=ensureHistoricalSystems(state), ship=h.shipping[side], mob=h.mobilization[side];
return {shipping:ship,mobilization:mob,railStock:h.railStock?.[side],railCapacityFactor:railCapacityFactor(state,side),embargo:{...h.embargo},china:h.china,europe:h.europe,
alignment:Object.fromEntries(FACTIONS.filter(x=>x!==side).map(x=>[x,pair(state,side,x).alignment]))};
}

global.SolomonHistorical={
ensureHistoricalSystems,
setPair,
relationValue,
setRelationValue,
hasActiveState:()=>Boolean(activeState),
getAllianceKey,
isAlliedPair,
isWarPair,
relationOf,
isHostilePair,
FACTIONS,
pair,
embargoMultiplier,
shippingMultiplier,
assignUnitTemplate,
applyDecision,
holdDecision,
reopenDecision,
decisionStatus,
decisionRetryTurns,
DECISIONS,
processHistoricalSystems,
ALLY_REQUEST_PARTNERS,ALLY_REQUEST_CATEGORIES,ALLY_REQUEST_PARTNER_CATEGORIES,ALLY_REQUEST_STRENGTHS,ALLY_AID_CAP_DEFAULT,
allyCategoryDetail,allyCategoryLabel,allyPartnerLabel,ensureAllyRequest,allyRequestEligibility,allyRequestOutlook,allyRequestQualified,allyBaseInScope,allyBurdenFactorFor,refreshAllyBurdenFactors,allyLaborEffectForJob,ALLY_RESOURCE_ITEMS,
issueAllyRequest,withdrawAllyRequest,setAllyAidCap,allyAidRemaining,consumeAllyAid,
allyRequestEffect,allyRequestOption,allyRequestOptions,allyRequestSummary,processAllyRequests,normalizeAllyRequestRecord,
productionMultiplier,
allocationFactor,
canStartShipConstruction,
consumeShipConstruction,
shipyardSlots,shipyardUse,refitOccupiesShipyard,refitShipyardUse,
consumeManpower,
refundManpower,
drawManpower,
noteAircraftTransfer,
noteShipScrapped,
embarkedCrewDemand,
shipCrewNeed,
countAircraft,
mobilizationCap,
startBaseExpansion,
baseExpansionQuote,
frontlineSupplyPlan,
FRONTLINE_SUPPLY_BALANCE,
seaSupplyArrival,
supplyArrivalRate,
offmapNorthSupplyFactor,
replenishmentSupplyFactor,
portApproachInfo,
portApproachRate,
SEA_BLOCKADE_BALANCE,
completeBaseExpansion,
processGarrisonGrowth,
GARRISON_GROWTH,
GARRISON_BALANCE,
FORWARD_DISPATCH,
hostilePresentAt,
resolveFormationEquipment,
returnEquipmentToPool,
recordLandingPreparation,
summary,
adjustAllocation,
initialAllocation,
processAllocationDrift,
airReadiness,
strategicScore,
objectiveStatus,
OBJECTIVES,
finalJudgmentFor,
acknowledgeJudgment,
railwayCondition,
railConditionBand,recordRailIntel,railIntelFor,updateRailIntel,
demolishRailway,
ensureRailways,
setRailwayRepairPriority,
damageRailwaysByBombardment,
railCapacityFactor,
ABSTRACT_PRODUCTION,
REQUISITIONED_TRANSPORT,
requisitionedTransportSpec,requisitionedTransportSpecs,
requisitionedClassTonnage,
requisitionedTankerTonnage,
drawShippingTonnage,
refundShippingTonnage,
abstractProductionSpec,
abstractProductionCap,
SHIPPING_BASE,MERCHANT_COAL_OFFMAP_SHARE,merchantCoalNeed,
effectiveRailCapacity,
reserveRailCapacity,
railRemainingCapacity,
railUsageInfo,
railCongestionFactor,
setRailPriority,
RAIL_STOCK_BASE,
allRailwayDefs,
railwayConstructionCandidates,
railwayConstructionQuote,
railwayRepairQuote,
RAIL_REPAIR,
startRailwayConstruction,
completeRailwayConstruction,
NEW_LINE_CANDIDATES,
SUPPORT_TEMPLATES,
SUPPORT_BALANCE,
REGULAR_TEMPLATES,
allFormationTemplates,
supportManpower,
startUnitFormation,
completeUnitFormation,
disbandGroundUnit,
canDisbandGroundUnit,
disbandRefundRates,
mergeGroundUnits,
canMergeGroundUnits,
cancelUnitFormation,
divisionSupportCost,
engineerManpower,
reconAccuracy,
signalsFactor,
CONDITION_LINKAGE,
SHIPPING_LOSS_BALANCE,
shippingThreatRate,
conditionLinkageSummary,
conditionalGarrisonFactor,
usPacificWarMonths,
usTotalWar,
US_EMERGENCY_SHIPBUILDING,
usEmergencyEra,
usEmergencyWestCoastBonusWays,
frJapanLinked,
frReplenishTarget,
suFarEastCapMul,
processConditionLinkage,
aiFormationCap,
EQUIPMENT_FILL_BALANCE,
computeEquipmentFill,
ensureEquipmentFill,
equipmentShortfall,
equipmentFillDetail,
equipmentCombatFactor,
applyEquipmentAttrition,
processGroundReplenishment
};
})(window);
