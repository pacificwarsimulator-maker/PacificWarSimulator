// 貿易契約・外交関係・宣戦布告（strategic-economy.js から分離）
(function(global) {
  const getLogi = () => global.SolomonLogistics || {};

  // === 宣戦布告（年代固定の交戦判定に加え、プレイヤーの意思による開戦を記録する） ===
  function isAtWar(strategicState, sideA, sideB) {
    // ペア正本を優先し、年代固定判定はフォールバック
    if (global.SolomonHistorical?.isWarPair?.(sideA, sideB, strategicState)) return true;
    return Boolean(getLogi().areFactionsAtWar?.(sideA, sideB, strategicState.eraYear || 1935, strategicState.eraMonth || 1));
  }
  function declareWar(strategicState, sideA, sideB, logs = []) {
    if (!sideA || !sideB || sideA === sideB || sideA === 'NEUTRAL' || sideB === 'NEUTRAL') return { ok: false, reason: '宣戦布告の相手国を選んでください。' };
    const hp0 = global.SolomonHistorical?.pair?.(strategicState, sideA, sideB);
    if (hp0 && ['ally', 'co_belligerent', 'puppet', 'united_front', 'vichy'].includes(hp0.alignment)) {
      return { ok: false, reason: '同盟・共同交戦・傀儡・統一戦線の相手には宣戦布告できません。' };
    }
    if (getLogi().isAlliedFaction?.(sideA, sideB)) return { ok: false, reason: '同盟国には宣戦布告できません。' };
    if (isAtWar(strategicState, sideA, sideB)) return { ok: false, reason: 'すでに交戦状態です。' };
    // ペア正本へ書く（warSince は setPair が付ける。関係値もペアへ-100）
    const hist = global.SolomonHistorical;
    if (!hist?.setPair) return { ok: false, reason: '外交システムが初期化されていません。' };
    hist.setPair(strategicState, sideA, sideB, { war: true, alignment: 'hostile', access: false, relation: -100 });
    (strategicState.tradeContracts || []).forEach((c) => {
      if ((c.owner === sideA && c.partner === sideB) || (c.owner === sideB && c.partner === sideA)) c.status = 'suspended';
    });
    logs.push(`【宣戦布告】${getLogi().ownerLabel?.(sideA) || sideA}は${getLogi().ownerLabel?.(sideB) || sideB}に対して宣戦を布告しました。両国間の貿易契約は停止し、関係は決裂しました。`);
    return { ok: true };
  }

  // 停戦: ペアの交戦を解除し、停止中の貿易契約を再有効化する
  function makePeace(strategicState, sideA, sideB, logs = []) {
    if (!strategicState || !sideA || !sideB || sideA === sideB || sideA === 'NEUTRAL' || sideB === 'NEUTRAL') return { ok: false, reason: '停戦の相手国を選んでください。' };
    if (!isAtWar(strategicState, sideA, sideB)) return { ok: false, reason: '交戦状態ではありません。' };
    const hist = global.SolomonHistorical;
    const hp = hist?.pair?.(strategicState, sideA, sideB);
    if (!hist?.setPair) return { ok: false, reason: '外交システムが初期化されていません。' };
    hist.setPair(strategicState, sideA, sideB, { war: false, alignment: hp?.alignment === 'hostile' ? 'neutral' : hp?.alignment });
    (strategicState.tradeContracts || []).forEach((c) => {
      if (((c.owner === sideA && c.partner === sideB) || (c.owner === sideB && c.partner === sideA)) && c.status === 'suspended' && c.amountPerTurn > 0) c.status = 'active';
    });
    logs.push(`【停戦】${getLogi().ownerLabel?.(sideA) || sideA}と${getLogi().ownerLabel?.(sideB) || sideB}は停戦し、貿易契約が再開可能になりました。`);
    return { ok: true };
  }

  // === 貿易契約（外交画面で交渉、対価は民需工場の輸出余力） ===
  function getExportCapacity(strategicState, owner = 'JP') {
    // 民需工場の輸出余力。工作機械不足の拠点は効率が下がる
    const econ = global.SolomonStrategicEconomy;
    const weighted = (strategicState.bases || []).filter((b) => b.owner === owner)
      .reduce((a, b) => a + (econ?.effectiveIndustryLv ? econ.effectiveIndustryLv(b, 'civilianFactory')
        : Math.max(0, (b.industry?.civilianFactory || 0) - (b.industryDamage?.civilianFactory || 0)))
        * (econ?.getMachineToolFactor ? econ.getMachineToolFactor(b) : 1), 0);
    const civilianAllocMul = global.SolomonHistorical?.allocationFactor?.(strategicState, owner, 'civilian') ?? 1;
    return Math.round(weighted * 60 * civilianAllocMul);
  }

  // === 輸出枠在庫（相手国×品目）: 相手国の産出・在庫・輸出枠で制限され無限に買えない ===
  // プールは輸出枠の24ターン分を上限とし、毎ターン相手国の供給力ぶんだけ補充される。
  // 供給力は相手国拠点の産出（占領で減少）と地図外供給（米本土・独伊等）の合成から、
  // 相手国の国内消費（基準構造を上回る増加分。動員・交戦・工場増設で膨らむ）を差し引く。
  // 禁輸・交戦は配送側（getTradeCap/契約停止）で効く。
  // UKの0.55は貿易輸出枠側の地図外供給シェア（本土・帝国総量が母集団）。
  // 英国東洋補充の原資（東洋配分のみ、game/strategic-offmap.js）とは別勘定で、
  // 全面統一はしない（2026-12-25判断8。UI・wikiで前提差を明示）。
  const OFFMAP_SHARE = { JP: 0, US: 0.72, UK: 0.55, DE: 1, IT: 1, FR: 0.5, SU: 0.6, NL: 0.25, AU: 0.3, CN: 0.2, MAN: 0.1, TH: 0.2 };
  // 産出推定は設備能力（名目産出）であり、原料不足・備蓄上限で止まる分は差し引かない
  function partnerOutputEstimate(strategicState, partner, resourceKey) {
    const recipes = global.SolomonStrategicWorld?.REFINING_RECIPES || {};
    return (strategicState.bases || []).filter((b) => b.owner === partner).reduce((a, b) => {
      const econ = global.SolomonStrategicEconomy;
      let out = econ?.getEffectivePrimaryProd ? econ.getEffectivePrimaryProd(b, resourceKey) : (b.prodPerTurn?.[resourceKey] || 0);
      Object.values(recipes).forEach((rec) => {
        const perLv = rec.outputsPerLv?.[resourceKey];
        // 工業・資源の個性の産出倍率も名目産出へ1回だけ含める
        // （一次産出は getEffectivePrimaryProd 側で反映済み）
        const traitMul = global.SolomonLogistics?.getBaseIndustryTrait?.(b)?.outputMul?.[rec.facilityKey] || 1;
        if (perLv) out += perLv * traitMul * (econ?.effectiveIndustryLv ? econ.effectiveIndustryLv(b, rec.facilityKey)
          : Math.max(0, (b.industry?.[rec.facilityKey] || 0) - (b.industryDamage?.[rec.facilityKey] || 0)));
      });
      // 要請負担による産出低下を輸出余力推定にも反映する（係数は再導出済みの値）
      const burdenMul = Number.isFinite(b.allyBurdenFactor)
        ? Math.max(0.82, Math.min(1, b.allyBurdenFactor)) : 1;
      const occupationMul = econ?.occupationProductionMul ? econ.occupationProductionMul(b) : 1;
      return a + out * burdenMul * occupationMul;
    }, 0);
  }
  // 国内消費の基準量（1935年の産業構造での自国消費、ゲーム尺度）。
  // TRADE_EXPORT_CAPACITY は「基準構造での輸出余力（純輸出枠）」であり、総供給は
  // 純輸出枠＋基準国内消費。補充時は現在の国内消費（施設稼働・維持消費）を推定し、
  // 基準を上回る増加分を輸出余力から差し引く。動員・交戦で国内軍需が膨らむほど、
  // また相手国の工場・製鉄所が増えるほど、輸出余力は国内消費と競合して細る。
  // 独伊は地図外のため基準量をそのまま現在消費とし、動員倍率だけが効く。
  // 2026-12-25監査修正E: 商船石炭の地図内分を国内需要へ接続（基準も同量
  // 引き上げ初期補充量は不変。地図外本土分は需要に入れない）。
  // 2026-12-25判断1〜4・10で再校正: 米国西海岸の鉱山・製鉄削減（ボーキサイト・
  // 石炭は輸出枠側へ移転）、中国炭鉱14Lv・弾薬10Lv、ソ連炭鉱5Lv・弾薬3Lv・民需12Lv、
  // 弾薬レシピ鉄鋼70→70。国内消費基準・初期産出比を初期実測へ合わせ初期補充量を保つ
  // （docs/all-bases-decisions-2026-12-25.md）。
  // 2026-12-25全拠点規模点検で355拠点初期状態の実測へ再校正（docs/all-bases-scale-audit-2026-12-25.md）。
  // 2026-12-25ロサンゼルスtier2化で355拠点初期状態の実測へ再校正（US国内消費基準を引き上げ初期補充量を保つ。docs/los-angeles-tier2-2026-12-25.md）。
  // 2026-12-25拠点拡充第4段階Aで345拠点初期状態の実測へ再校正（tier3自給下限の糧食純増分を産出比へ反映し初期補充量を保つ）。
  // 2026-12-19コロンバンガラ追加で331拠点初期状態の実測へ再校正（UK糧食自給+8/Tを反映）（tier3生産ゼロ化・拠点拡充・
  // 米西海岸アルミ精錬是正を反映）。独伊は地図外のため基準値をそのまま現在消費とする。
  const DOMESTIC_DEMAND_REFERENCE = {
    US: { crudeOil: 720, ironOre: 420, iron: 1050, /* 判断14: 東海岸建造6隻を回航方式化しジョブ需要11を除外 */ bauxite: 320, coal: 614, scrapIron: 350, machineTools: 154 } /* 残り18件でジュノー維持需要 */, // 石炭=施設580+商船地図内分34（デンバー追加2027-01-01で製鉄7・セメント9となり施設500→580。鉄鉱360→420・屑鉄300→350も製鉄7Lvの初期実測へ再校正し初期補充量を保つ）。工作機械はサクラメント追加（軍需1・民需2の維持需要+7）で143→150（2026-12-25）
    NL: { crudeOil: 540, bauxite: 0, scrapIron: 0, machineTools: 22 },
    UK: { crudeOil: 270, ironOre: 120, bauxite: 0, food: 263, /* 港湾個性第4段階（コロンボ・ボンベイ・カラチの糧食消費増、ペナン減の差引）で260→263（2027-01-02） */ scrapIron: 100, machineTools: 85, coal: 182 }, // 糧食は拠点追加第2段階（パトナ・クリスマス島）で252→256。石炭=施設150+商船地図内分32
    AU: { ironOre: 120, bauxite: 0, food: 121, scrapIron: 100 },
    FR: { ironOre: 0, food: 62, machineTools: 18 },
    MAN: { ironOre: 291, /* 鞍山個性の原料消費減（2027-01-01工業個性）で300→293、本渓湖個性の原料消費減（2027-01-02工業個性第5段階）で293→291 */ food: 267, /* 満州国軍7万人編成で国内糧食需要163→265（2026-12-26） */ iron: 280, coal: 500, scrapIron: 250, machineTools: 61 }, // 石炭=施設480+商船地図内分20
    TH: { food: 42 }, // バンコク個性の糧食調達減（2027-01-01港湾個性）で44→42へ再校正し初期補充量を保つ
    CN: { ironOre: 60, food: 803 /* 港湾個性第4段階（青島・広州・武漢の糧食調達減、天津増の差引）で806→803（2027-01-02） */, /* 上海個性の糧食消費増（2027-01-01港湾個性）で763→766 */ coal: 131, scrapIron: 50 }, // 石炭=施設90+商船地図内分41
    DE: { iron: 300, scrapIron: 60, machineTools: 160 },
    IT: { iron: 180, machineTools: 70 },
    SU: { crudeOil: 0, ironOre: 0, iron: 210, coal: 16, food: 342, scrapIron: 0, machineTools: 102 } // 石炭=施設10+商船地図内分6。糧食は拠点追加第2段階で294→324、ウラジオストク個性の糧食消費増（2027-01-01港湾個性）で324→328へ再校正
  };
  // 1935年初期の産出比（partnerOutputEstimate / 輸出枠）が1を超える品目。
  // 総供給の頭打ち緩和は「初期産出を上回る増産分」だけを1.2まで数える形にし、
  // 初期補充量を従来値のまま保ちながら、工場・鉱山増設で輸出余力が増える余地を残す
  // （初期比そのものを1.2まで数えると初期補充が一斉に増えてしまうため）。
  const INITIAL_OUTPUT_RATIO = {
    US: { ironOre: 1.2, iron: 2.016 }, // ボーキサイトは地図内産出ゼロ（地図外流入・輸出枠側）。鉄鋼はデンバー製鉄1Lv追加（2027-01-01）で初期産出432→504/T、比1.728→2.016へ再校正
    NL: { crudeOil: 2.924, /* タラカン個性で2.889→2.924（2027-01-01） */ scrapIron: 1.2 },
    UK: { crudeOil: 2.704, /* イェナンジャウン個性で2.6→2.652（2027-01-01）、ミリ個性で2.652→2.704（2027-01-02第5段階） */ bauxite: 1.05, food: 20.249 /* マンダレー個性で20.187→20.249（2027-01-02第7段階） */, scrapIron: 1.488, machineTools: 2.75, coal: 4.0 }, // 糧食は拠点追加第2段階で19.8→19.98
    AU: { food: 11.231, /* ウェリントン個性で11.165→11.231（2027-01-02第7段階） */ scrapIron: 3.08 }, // 糧食は拠点追加第2段階（カルグーリー・ジェラルトン）で11.04→11.125
    FR: { food: 2.632 } /* ハノイ個性で2.580→2.632（2027-01-02第7段階） */, // 糧食は拠点追加第2段階（タヒチ）で2.495→2.54
    MAN: { food: 5.286, /* 新京個性で5.249→5.286（2027-01-02第7段階） */ /* 多倫MAN化（2027-01-01）で再校正 */ iron: 2.530, coal: 1.968, /* 鞍山・撫順個性で鉄2.4→2.501・石炭1.867→1.952（2027-01-01）、本渓湖・鶏西個性で鉄2.501→2.530・石炭1.952→1.968（2027-01-02第5段階） */ scrapIron: 2.22, machineTools: 2.35 },
    CN: { ironOre: 2.4, food: 21.856, /* 長沙・成都個性で21.705→21.856（2027-01-02第7段階） */ /* 多倫MAN化（2027-01-01）で再校正 */ coal: 7.611, /* 唐山・大同個性で7.467→7.611（2027-01-02第5段階） */ scrapIron: 3.86 },
    SU: { crudeOil: 1.378, /* オハ個性で1.3→1.378（2027-01-02第5段階） */ coal: 9.080, /* ケメロヴォ個性で8.8→8.968（2027-01-01）、カラガンダ個性で8.968→9.080（2027-01-02第5段階） */ food: 12.736, /* オムスク個性で12.670→12.736（2027-01-02第7段階） */ scrapIron: 2.56, machineTools: 1.933 } // 拠点追加第2段階（2027-01-01）で初期実測へ再校正（カラガンダ炭鉱2で石炭産出720→880/T）
  };
  // 1935年初期の保有拠点数。地図外比率の低い国（満州・タイ・中国・蘭印・豪州）は
  // 本土が地図内にあるため、残存拠点割合で地図外供給分も絞る（全土占領後に
  // 輸入が湧き続けないようにする）。米英仏ソ・独伊は地図外本土が残るため従来どおり。
  const INITIAL_BASE_COUNT = { MAN: 28, TH: 10, CN: 81, NL: 28, AU: 43 }; // AUは拠点追加第2段階で40→42。TH・CNは第4段階C追加分（ナコンシータンマラート・張掖）の未反映を是正（監査2027-01-01）
  const LOW_OFFMAP_THRESHOLD = 0.3;
  // 基準国内消費ゼロ品目（地図内に消費施設が無い品目）の地図外国内消費の最低基準。
  // 総供給側にも同じ量を足すため1935年初期補充量は不変で、動員倍率が掛かる分だけ細る。
  const OFFMAP_DOMESTIC_FLOOR_RATIO = 0.5;
  // 国内消費の基準超過分は逓減して数える（工場増設のたびに輸出が崩壊する逆転の緩和。
  // 初期は超過ゼロのため初期補充量に影響しない）。
  const EXCESS_DEMAND_FACTOR = 0.7;
  // 相手国の国内消費推定（1ターンあたり）。精製・製鉄等の原料消費と維持消費を
  // 実処理（processBaseIndustryAndRefining / getBaseResourceBreakdown）と同じ単価で数える。
  // 在庫不足で止まっている分まで数える「需要」であり、実消費ではない（輸出競合の判定用）。
  function partnerDomesticDemand(strategicState, partner, resourceKey) {
    const econ = global.SolomonStrategicEconomy;
    const effLv = (b, fk) => econ?.effectiveIndustryLv ? econ.effectiveIndustryLv(b, fk)
      : Math.max(0, (b.industry?.[fk] || 0) - (b.industryDamage?.[fk] || 0));
    // 単価は REFINING_RECIPES が正本。鉄鉱石だけは屑鉄代替が満額効く前提の実効単価
    // （inputPerLv - scrapSubstitutePerLv）で数える推定であり、実消費ではない
    const recs = global.SolomonStrategicWorld?.REFINING_RECIPES || {};
    const merchantCoalMap = resourceKey === 'coal'
      ? (global.SolomonHistorical?.merchantCoalNeed?.(strategicState, partner)?.mapNeed || 0)
      : 0;
    return merchantCoalMap + (strategicState.bases || []).filter((b) => b.owner === partner).reduce((a, b) => {
      let d = 0;
      if (resourceKey === 'coal') d = Object.values(recs).reduce((x, r) => x + effLv(b, r.facilityKey) * (r.coalPerLv || 0), 0);
      else if (resourceKey === 'machineTools') d = econ?.getMachineToolNeed ? econ.getMachineToolNeed(b) : 0;
      else if (resourceKey === 'food') d = econ?.getBaseUpkeepConsumption ? econ.getBaseUpkeepConsumption(b).food : 0;
      else {
        d = Object.values(recs).reduce((x, r) => {
          if (r.inputKey === resourceKey) {
            // 工業・資源の個性の主原料消費倍率も需要推定へ含める
            const traitMul = global.SolomonLogistics?.getBaseIndustryTrait?.(b)?.inputMul?.[r.facilityKey] || 1;
            const perLv = (r.inputPerLv - (r.scrapSubstitutePerLv || 0)) * traitMul;
            return x + effLv(b, r.facilityKey) * perLv;
          }
          if (resourceKey === 'scrapIron' && r.scrapPerLv) return x + effLv(b, r.facilityKey) * r.scrapPerLv;
          return x;
        }, 0);
      }
      return a + d;
    }, 0);
  }
  // 国内消費の実消費接続: 進行中ジョブの支払済み費用を工期で割り1ターン当たりへ換算する。
  // 米国緊急造船・英国オフマップ商船は輸出枠在庫から既に引いているため除外（二重計上防止）。
  function partnerActualJobDemand(strategicState, partner, resourceKey) {
    const cap = { iron: 120, coal: 60, machineTools: 60 }[resourceKey];
    if (!cap) return 0;
    let total = 0;
    const world = global.SolomonStrategicWorld;
    const catalogEntry = (job) => {
      if (job.classKey) return world?.SHIP_BUILD_CATALOG?.find((c) => c.classKey === job.classKey);
      if (job.itemKey && job.kind === 'aircraft') return world?.AIRCRAFT_BUILD_CATALOG?.find((c) => c.airKey === job.itemKey && c.owner === partner);
      if (job.itemKey) return world?.GROUND_BUILD_CATALOG?.find((c) => c.weaponKey === job.itemKey && c.owner === partner);
      return null;
    };
    const addJob = (job, ownerOverride = null) => {
      if (!job || (ownerOverride || job.owner) !== partner) return;
      if (job.historicalArrival) return; // 就役済み艦の回航（レンジャー）は建造消費ではない
      // 緊急造船・英国オフマップは鉄鋼だけ輸出枠在庫から引くため、鉄鋼のみ除外する
      if (resourceKey === 'iron' && (job.emergencyWay || job.paidIronPool || job.paidUkOffmapIron)) return;
      const entry = catalogEntry(job);
      const cost = job.paidCost || job.cost || job.resourceCost || entry?.resourceCost || {};
      let amount = Number.isFinite(cost[resourceKey]) ? Math.max(0, cost[resourceKey]) : 0;
      if (resourceKey === 'machineTools' && Number.isFinite(job.paidMachineTools)) amount += Math.max(0, job.paidMachineTools);
      // 初期ジョブは totalDays=残日数のため、カタログ工期と比べて長い方を分母にする
      const days = Math.max(30, Number.isFinite(job.totalDays) ? job.totalDays : (Number.isFinite(job.daysLeft) ? job.daysLeft : 180),
        (!job.paidCost && Number.isFinite(entry?.buildDays)) ? entry.buildDays : 0);
      total += amount * 3 / days;
    };
    (strategicState.buildQueue || []).forEach((j) => addJob(j));
    (strategicState.factoryQueue || []).forEach((j) => addJob(j));
    (strategicState.facilityQueue || []).forEach((j) => addJob(j));
    // 修理・改装ジョブ（艦隊内）も実消費として数える。資材は停泊拠点の在庫から
    // 引かれるため、帰属は艦隊所有国ではなく拠点所有国にする
    const baseOwnerById = new Map((strategicState.bases || []).map((b) => [b.id, b.owner]));
    (strategicState.fleets || []).forEach((f) => (f.ships || []).forEach((sh) => {
      if (sh.repairJob) addJob(sh.repairJob, baseOwnerById.get(sh.repairJob.baseId) || f.owner);
      if (sh.refitJob) addJob(sh.refitJob, baseOwnerById.get(sh.refitJob.baseId) || f.owner);
    }));
    return Math.min(cap, total);
  }
  function getTradeSupplyDetail(strategicState, partner, resourceKey) {
    const baseCap = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    if (!baseCap) return { supplyPerTurn: 0, grossSupply: 0, domesticDemand: 0, referenceDemand: 0, demandMultiplier: 1 };
    const offmap = OFFMAP_SHARE[partner] ?? 0.3;
    const partnerBases = (strategicState.bases || []).filter((b) => b.owner === partner);
    const hasBases = partnerBases.length > 0;
    // 地図外比率の低い国は残存拠点割合で地図外供給分を絞る。産出推定自体も
    // 占領で減るため、総供給は領土喪失に比例して細り、全土占領でゼロになる。
    const territoryRatio = offmap <= LOW_OFFMAP_THRESHOLD && INITIAL_BASE_COUNT[partner]
      ? Math.max(0, Math.min(1, partnerBases.length / INITIAL_BASE_COUNT[partner])) : 1;
    // 総供給の上限緩和: 産出比は1.2まで反映する。ただし1935年初期に産出比が
    // 1を超えていた品目は初期比を起点に+0.2までを増産分として数え、初期補充量を保つ。
    const outputRatio = partnerOutputEstimate(strategicState, partner, resourceKey) / baseCap;
    const headroomStart = Math.max(1, INITIAL_OUTPUT_RATIO[partner]?.[resourceKey] || 0);
    const effectiveRatio = outputRatio <= headroomStart
      ? Math.min(1, outputRatio)
      : 1 + Math.min(0.2, outputRatio - headroomStart);
    const outputFactor = offmap * territoryRatio + (1 - offmap) * effectiveRatio;
    const referenceBase = DOMESTIC_DEMAND_REFERENCE[partner]?.[resourceKey] || 0;
    // 基準ゼロ品目にも地図外国内消費の最低基準を置く（総供給へ同量を足すので初期不変）
    const offmapDemandFloor = referenceBase > 0 ? 0 : Math.round(baseCap * OFFMAP_DOMESTIC_FLOOR_RATIO);
    const referenceDemand = referenceBase + offmapDemandFloor;
    const currentDemand = hasBases
      ? partnerDomesticDemand(strategicState, partner, resourceKey) + offmapDemandFloor
      : referenceDemand;
    // 動員・交戦による国内軍需の膨張（旧「第三国交戦で一律7割」を置き換える）。
    // 糧食・工作機械維持は駐留兵力・工場数の増加自体で需要が膨らむため、
    // 動員倍率まで掛けると二重膨張になるので倍率を掛けない。
    const hist = global.SolomonHistorical;
    const mobLevel = strategicState.historical?.mobilization?.[partner]?.level;
    const atWar = hist?.FACTIONS?.some((o) => o !== partner && hist.isWarPair?.(partner, o, strategicState));
    const mobilizationMultiplier = [1, 1.15, 1.35, 1.55][Math.max(0, Math.min(3, Math.round(Number.isFinite(mobLevel) ? mobLevel : (atWar ? 1 : 0))))];
    const demandMultiplier = (resourceKey === 'food' || resourceKey === 'machineTools') ? 1 : mobilizationMultiplier;
    // 実ジョブ燃焼は戦時動員自体を反映するため動員倍率を掛けない
    const domesticDemand = currentDemand * demandMultiplier
      + (hasBases ? partnerActualJobDemand(strategicState, partner, resourceKey) : 0);
    // 同盟・傀儡は輸出を優先配分するため国内競合の効きを弱める（満州の石炭・鉄鉱石等）
    const alignment = hist?.pair?.(strategicState, strategicState.playerSide || 'JP', partner)?.alignment;
    const passThrough = ['ally', 'puppet', 'co_belligerent'].includes(alignment) ? 0.35 : 0.75;
    const grossSupply = baseCap * outputFactor + referenceDemand;
    const excessDemand = Math.max(0, domesticDemand - referenceDemand) * EXCESS_DEMAND_FACTOR;
    // 補充の下限も残存領土で絞る（全土占領後に下限分が湧き続けないように）
    // 同盟国への資源供出要請: 受諾中は輸出余力の補充が上乗せされる（相手の負担は要請側で蓄積）
    const allyItems = global.SolomonHistorical?.ALLY_RESOURCE_ITEMS?.[partner];
    const allyResourceMag = (!allyItems || allyItems.includes(resourceKey))
      ? (global.SolomonHistorical?.allyRequestEffect?.(strategicState, partner, 'resource') || 0)
        + (global.SolomonHistorical?.allyRequestEffect?.(strategicState, partner, 'trade') || 0) : 0;
    // 補充も経路遮断・禁輸・交戦を受ける（上限0なのに在庫だけ積み上がらない）
    const routeMul = (hist?.isWarPair?.(strategicState.playerSide || 'JP', partner, strategicState)) ? 0
      : (hist?.embargoMultiplier?.(strategicState, partner, resourceKey) ?? 1);
    const supply = Math.max(baseCap * 0.05 * territoryRatio, Math.min(baseCap * (1.15 + 0.3 * allyResourceMag),
      (grossSupply - referenceDemand - passThrough * excessDemand) * (1 + 0.18 * allyResourceMag))) * routeMul;
    return {
      supplyPerTurn: Math.round(supply), grossSupply: Math.round(grossSupply),
      domesticDemand: Math.round(domesticDemand), referenceDemand, demandMultiplier
    };
  }
  function getTradeSupplyPerTurn(strategicState, partner, resourceKey) {
    return getTradeSupplyDetail(strategicState, partner, resourceKey).supplyPerTurn;
  }
  function ensureTradePools(strategicState) {
    if (!strategicState) return {};
    if (!strategicState.tradePools || typeof strategicState.tradePools !== 'object') strategicState.tradePools = {};
    const capacity = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY || {};
    Object.entries(capacity).forEach(([partner, items]) => {
      if (!strategicState.tradePools[partner]) strategicState.tradePools[partner] = {};
      Object.entries(items).forEach(([resourceKey, baseCap]) => {
        const cap = baseCap * 24;
        const rec = strategicState.tradePools[partner][resourceKey];
        if (!rec || typeof rec !== 'object') {
          strategicState.tradePools[partner][resourceKey] = { stock: Math.round(cap * 0.75), cap, lastDelivered: 0, lastSupplyRate: null };
        } else {
          rec.cap = cap;
          rec.stock = Math.max(0, Math.min(cap, Number.isFinite(rec.stock) ? rec.stock : Math.round(cap * 0.75)));
          rec.lastDelivered = Number.isFinite(rec.lastDelivered) ? Math.max(0, rec.lastDelivered) : 0;
          rec.lastImportFactor = Number.isFinite(rec.lastImportFactor)
            ? Math.max(0, Math.min(1, rec.lastImportFactor)) : null;
          rec.lastExportFactor = Number.isFinite(rec.lastExportFactor)
            ? Math.max(0, Math.min(1, rec.lastExportFactor)) : null;
        }
      });
    });
    return strategicState.tradePools;
  }
  function getTradePoolInfo(strategicState, partner, resourceKey) {
    const pools = ensureTradePools(strategicState);
    const rec = pools?.[partner]?.[resourceKey];
    if (!rec) return null;
    const detail = getTradeSupplyDetail(strategicState, partner, resourceKey);
    const supplyPerTurn = detail.supplyPerTurn;
    const baseCap = global.SolomonStrategicWorld?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    return {
      stock: Math.round(rec.stock), cap: rec.cap, supplyPerTurn,
      grossSupply: detail.grossSupply, domesticDemand: detail.domesticDemand,
      referenceDemand: detail.referenceDemand, demandMultiplier: detail.demandMultiplier,
      supplyRate: baseCap > 0 ? supplyPerTurn / baseCap : 0,
      lastDelivered: rec.lastDelivered || 0,
      price: global.SolomonStrategicWorld?.TRADE_PRICES?.[resourceKey] || 1
    };
  }
  function replenishTradePools(strategicState) {
    const pools = ensureTradePools(strategicState);
    const turn = strategicState.currentTurn || 1;
    if (strategicState.tradePoolTurn === turn) return; // 同ターン内の再呼び出しで二重補充しない
    strategicState.tradePoolTurn = turn;
    Object.entries(pools).forEach(([partner, items]) => {
      Object.entries(items).forEach(([resourceKey, rec]) => {
        const supply = getTradeSupplyPerTurn(strategicState, partner, resourceKey);
        rec.stock = Math.min(rec.cap, rec.stock + supply);
        rec.lastSupplyRate = supply;
      });
    });
  }
  // 配送分の一部を相手国拠点の在庫から実際に差し引く（備蓄下限を割らない範囲）
  function consumePartnerStock(strategicState, partner, resourceKey, amount) {
    let left = Math.round(amount * 0.5);
    if (left <= 0) return 0;
    const bases = (strategicState.bases || []).filter((b) => b.owner === partner && (b[resourceKey] || 0) > 0)
      .sort((a, b) => (b[resourceKey] || 0) - (a[resourceKey] || 0));
    let taken = 0;
    bases.forEach((b) => {
      if (left <= 0) return;
      const reserve = Math.round((b.maxStock?.[resourceKey] || 0) * 0.2);
      const take = Math.min(left, Math.max(0, (b[resourceKey] || 0) - reserve));
      if (take > 0) { b[resourceKey] -= take; left -= take; taken += take; }
    });
    return taken;
  }
  function getTradeContractCost(strategicState, owner = 'JP') {
    const prices = global.SolomonStrategicWorld?.TRADE_PRICES || {};
    return Math.round((strategicState.tradeContracts || []).filter((c) => c.owner === owner && c.status === 'active')
      .reduce((a, c) => a + c.amountPerTurn * (prices[c.resourceKey] || 1), 0));
  }
  function getTradeCap(strategicState, partner, resourceKey) {
    const world = global.SolomonStrategicWorld, logi = getLogi();
    const baseCap = world?.TRADE_EXPORT_CAPACITY?.[partner]?.[resourceKey] || 0;
    if (!baseCap) return 0;
    const playerSide = strategicState.playerSide || 'JP';
    if (logi.areFactionsAtWar?.(playerSide, partner, strategicState.eraYear || 1935, strategicState.eraMonth || 1)) return 0;
    const relation = global.SolomonHistorical?.relationValue?.(strategicState, partner) ?? 0;
    // 外交ペア基準の貿易優遇: 同盟・共同交戦は上限+15%、敵対は-30%（1935年の米英蘭豪は中立=等倍）
    const alignment = global.SolomonHistorical?.pair?.(strategicState, playerSide, partner)?.alignment;
    const alignMul = ['ally','co_belligerent','puppet'].includes(alignment) ? 1.15 : alignment === 'hostile' ? 0.7 : alignment === 'vichy' ? 0.45 : 1;
    const allyItems = global.SolomonHistorical?.ALLY_RESOURCE_ITEMS?.[partner];
    const allyResourceMag = (!allyItems || allyItems.includes(resourceKey))
      ? (global.SolomonHistorical?.allyRequestEffect?.(strategicState, partner, 'resource') || 0)
        + (global.SolomonHistorical?.allyRequestEffect?.(strategicState, partner, 'trade') || 0) : 0;
    return Math.round(baseCap * Math.max(0.2, Math.min(1.5, 1 + relation / 200)) * alignMul * (1 + 0.15 * allyResourceMag) * (global.SolomonHistorical?.embargoMultiplier?.(strategicState,partner,resourceKey) ?? 1));
  }
  function setTradeContract(strategicState, partner, resourceKey, amountPerTurn) {
    const owner = strategicState.playerSide || 'JP';
    if (!Array.isArray(strategicState.tradeContracts)) strategicState.tradeContracts = [];
    if (!Number.isFinite(amountPerTurn)) return { ok: false, reason: '契約量を入力してください。' };
    const existing = strategicState.tradeContracts.find((c) => c.owner === owner && c.partner === partner && c.resourceKey === resourceKey);
    // 停止中（交戦・禁輸で遮断）の契約は数量変更を受け付けない。無言で書き換えると
    // 停戦再開時に意図しない量で再開してしまうため、理由付きで拒否する。
    if (existing && existing.status === 'suspended') {
      return { ok: false, reason: `${getLogi().ownerLabel?.(partner) || partner}との契約は交戦等により停止中のため変更できません。交戦が終わるまで再交渉はできません。` };
    }
    const cap = getTradeCap(strategicState, partner, resourceKey);
    if (amountPerTurn > 0 && cap <= 0) {
      return { ok: false, reason: `${getLogi().ownerLabel?.(partner) || partner}からは現在輸入できません（交戦・禁輸・輸出枠なし）。` };
    }
    const amount = Math.max(0, Math.min(cap, Math.round(amountPerTurn / 50) * 50));
    const prevAmount = existing?.amountPerTurn || 0;
    if (existing) existing.amountPerTurn = amount;
    else if (amount > 0) strategicState.tradeContracts.push({ id: `trade_${partner}_${resourceKey}`, owner, partner, resourceKey, amountPerTurn: amount, status: 'active' });
    const cost = getTradeContractCost(strategicState, owner), capacity = getExportCapacity(strategicState, owner);
    if (cost > capacity) {
      if (existing) existing.amountPerTurn = prevAmount;
      else strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => !(c.partner === partner && c.resourceKey === resourceKey));
      return { ok: false, reason: `輸出枠不足（必要${cost} / 上限${capacity}）。民需工場を増やすか他の契約を減らしてください。` };
    }
    strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => c.amountPerTurn > 0);
    return { ok: true, amount, cap, cost, capacity };
  }
  // === 貿易輸入の港ごと封鎖減衰（2026-12-24封鎖第2段階） ===
  // 受け入れ港（港Lv3以上・非河川港）ごとの接近率（海路グラフ＋港近傍圧力）
  // から到着係数 0.5＋0.5×接近率 を作る。船腹係数で商船損耗を既に数えて
  // いるため感応度は半分にし、完全封鎖でも細い経路が残る下限0.5とする。
  // 配分重みにも係数を掛けて安全な港へ寄せ、総量は港重み・空き容量で
  // 加重した係数で減衰させる。平時（交戦相手なし）は接近率1で不変。
  const TRADE_BLOCKADE_FLOOR = 0.5;
  function importPortWeight(resourceKey, b) {
    const ind = b.industry || {}, port = b.portLv || 0;
    if (resourceKey === 'scrapIron' || resourceKey === 'ironOre') return (ind.steelWorks || 0) * 3000 + port * 100;
    if (resourceKey === 'coal') return ((ind.steelWorks || 0) + (ind.syntheticFuel || 0)) * 4000 + port * 100;
    if (resourceKey === 'machineTools') return (ind.militaryFactory || 0) * 2000 + (ind.civilianFactory || 0) * 800 + port * 100;
    return b.maxStock?.[resourceKey] || 0;
  }
  // 到達率結果の陣営別キャッシュ（軽量化2026-12-29）: 契約・表示のループで
  // 同じ陣営の署名計算を繰り返さない。評価中に到達率の入力は変わらない
  // 前提で呼び出し側が Map を渡す（未指定時は従来どおり都度引く）。
  // キーは陣営コードのみのため、Map は1回の評価区間専用とし、ターン・状態を
  // 跨いで使い回さないこと（監査2026-12-29）。
  function arrivalBySide(strategicState, side, arrivalCache) {
    const hist = global.SolomonHistorical;
    if (!hist?.seaSupplyArrival) return null;
    if (!arrivalCache) return hist.seaSupplyArrival(strategicState, side);
    if (!arrivalCache.has(side)) arrivalCache.set(side, hist.seaSupplyArrival(strategicState, side));
    return arrivalCache.get(side);
  }
  function tradeImportBlockadeInfo(strategicState, owner, resourceKey, gross = 0, arrivalCache = null) {
    // 港ごとに portApproachInfo を呼ぶと封鎖キャッシュ署名（全拠点・全艦隊走査）を
    // 港数だけ再計算する（外交画面は貿易行48件分呼ぶため描画が重くなる）。
    // 到達率表を1回だけ引いて港ごとの接近率を読む（2026-12-24監査）。
    const arrival = arrivalBySide(strategicState, owner, arrivalCache);
    const ports = (strategicState.bases || [])
      .filter((b) => b.owner === owner && !b.riverPort && (b.portLv || 0) >= 3)
      .map((b) => {
        const weight = importPortWeight(resourceKey, b);
        const info = arrival?.byBase?.[b.id];
        const approach = { rate: info?.approachRate ?? 1, cause: info?.approachCause || '' };
        const factor = TRADE_BLOCKADE_FLOOR + (1 - TRADE_BLOCKADE_FLOOR) * Math.max(0, Math.min(1, approach.rate));
        const free = Math.max(0, (b.maxStock?.[resourceKey] || 0) - (b[resourceKey] || 0));
        // 空きの少ない港は、配送量に対して受け入れ可能な割合だけ重みを持つ
        const effWeight = weight * (gross > 0 ? Math.max(0, Math.min(1, free / gross)) : 1);
        return { base: b, weight, effWeight, free, approachRate: approach.rate, cause: approach.cause || '', factor };
      })
      .filter((x) => x.weight > 0);
    const wTotal = ports.reduce((a, x) => a + x.effWeight, 0);
    if (!ports.length || wTotal <= 0) return { factor: 1, ports, worst: null };
    const factor = ports.reduce((a, x) => a + x.effWeight * x.factor, 0) / wTotal;
    const worst = ports.slice().sort((a, b) => b.effWeight * (1 - b.factor) - a.effWeight * (1 - a.factor))[0];
    return { factor, ports, worst: worst && worst.factor < 0.99 ? worst : null };
  }
  // === 輸出側（積出港）の封鎖減衰（2026-12-24 輸出側封鎖） ===
  // 相手国港近海の敵圧で積み出し自体が細る。接近率は「輸入国の敵」と
  // 「相手国の敵」の両視点で読み、港ごとに小さい方を取る（積にすると
  // 共通の敵・荒天を二重に数えるため）。地図外供給分（米本土・独伊等）は
  // 地図内積出港を通らないため、地図外比率の分だけ効きを弱める。
  // 感応度は受け入れ側と同じ半分（船腹係数で商船損耗を既に数える）。
  // 輸出枠在庫の補充側へは重ねて効かせない（二重計上回避）。
  function tradeExportBlockadeInfo(strategicState, owner, partner, resourceKey, arrivalCache = null) {
    const hist = global.SolomonHistorical;
    const offmap = OFFMAP_SHARE[partner] ?? 0.3;
    if (offmap >= 1 || !hist?.seaSupplyArrival) return { factor: 1, ports: [], worst: null, approachRate: 1 };
    const ownerArrival = arrivalBySide(strategicState, owner, arrivalCache);
    const partnerArrival = partner === owner ? ownerArrival : arrivalBySide(strategicState, partner, arrivalCache);
    // 積出港はLv2以上（タラカン等の油田港・満州の安東／営口はLv2で、
    // Lv3条件では積出港が無い相手国が常時満額になる。2026-12-24監査）
    const ports = (strategicState.bases || [])
      .filter((b) => b.owner === partner && !b.riverPort && (b.portLv || 0) >= 2)
      .map((b) => {
        const weight = importPortWeight(resourceKey, b);
        const own = ownerArrival?.byBase?.[b.id];
        const par = partnerArrival?.byBase?.[b.id];
        const ownRate = own?.approachRate ?? 1;
        const parRate = par?.approachRate ?? 1;
        const rate = Math.min(ownRate, parRate);
        const cause = rate >= 0.99 ? '' : (ownRate <= parRate ? (own?.approachCause || '') : (par?.approachCause || ''));
        return { base: b, weight, approachRate: rate, cause };
      })
      .filter((x) => x.weight > 0);
    const wTotal = ports.reduce((a, x) => a + x.weight, 0);
    // 積出港が無い場合は満額に戻さず、地図内分は積み出せないものとして
    // 接近率0で数える（地図外比率分だけが残る。2026-12-24監査）
    const approachRate = wTotal > 0
      ? ports.reduce((a, x) => a + x.weight * x.approachRate, 0) / wTotal : 0;
    const portFactor = TRADE_BLOCKADE_FLOOR + (1 - TRADE_BLOCKADE_FLOOR) * Math.max(0, Math.min(1, approachRate));
    const factor = 1 - (1 - offmap) * (1 - portFactor);
    const worst = ports.slice().sort((a, b) => b.weight * (1 - b.approachRate) - a.weight * (1 - a.approachRate))[0];
    return { factor, ports, worst: worst && worst.approachRate < 0.99 ? worst : null, approachRate };
  }
  // 受け入れ側×積出側の合算（配送・表示の正本）。主因は効きの大きい側。
  function tradeBlockadeInfo(strategicState, owner, partner, resourceKey, gross = 0, importInfoOverride = null, arrivalCache = null) {
    const importInfo = importInfoOverride || tradeImportBlockadeInfo(strategicState, owner, resourceKey, gross, arrivalCache);
    const exportInfo = tradeExportBlockadeInfo(strategicState, owner, partner, resourceKey, arrivalCache);
    const factor = importInfo.factor * exportInfo.factor;
    const exportWorse = (1 - exportInfo.factor) > (1 - importInfo.factor);
    return {
      factor,
      importFactor: importInfo.factor,
      exportFactor: exportInfo.factor,
      ports: importInfo.ports,
      exportPorts: exportInfo.ports,
      worst: exportWorse ? exportInfo.worst : importInfo.worst,
      worstSide: exportWorse ? 'export' : 'import'
    };
  }
  function processTradeContracts(strategicState, logs = []) {
    const logi = getLogi();
    // 旧セーブの重複契約（同一 owner/partner/resource）は統合し、交渉上限の迂回を防ぐ
    if (Array.isArray(strategicState.tradeContracts)) {
      const seen = new Map();
      strategicState.tradeContracts = strategicState.tradeContracts.filter((c) => {
        const key = `${c.owner}|${c.partner}|${c.resourceKey}`;
        const prev = seen.get(key);
        if (prev) { prev.amountPerTurn = Math.max(prev.amountPerTurn || 0, c.amountPerTurn || 0); return false; }
        seen.set(key, c); return true;
      });
    }
    replenishTradePools(strategicState);
    const pools = ensureTradePools(strategicState);
    const coalImported = {};
    const prices = global.SolomonStrategicWorld?.TRADE_PRICES || {};
    // 第1パス: 契約ごとの希望配送量（契約量・交渉上限・船腹）を確定する
    const plans = [];
    (strategicState.tradeContracts || []).forEach((c) => {
      if (c.status !== 'active' || !(c.amountPerTurn > 0)) return;
      if (isAtWar(strategicState, c.owner, c.partner)) {
        c.status = 'suspended';
        if (c.owner === (strategicState.playerSide || 'JP')) logs.push(`【貿易遮断】${logi.ownerLabel?.(c.partner) || c.partner}との${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸入契約は交戦により停止しました。`);
        return;
      }
      const shipMul = Math.min(1, global.SolomonHistorical?.shippingMultiplier?.(strategicState, c.owner, c.resourceKey) ?? 1);
      const desired = Math.round(Math.min(c.amountPerTurn, getTradeCap(strategicState, c.partner, c.resourceKey)) * shipMul);
      plans.push({ c, desired });
    });
    // 輸出枠（民需工場の輸出余力）を超える場合は希望量を比例配分で制限する。
    // 枠超過のまま契約配送を継続しない（施設損傷・配分変更で枠が細った場合も同様）。
    const owners = [...new Set(plans.map((pl) => pl.c.owner))];
    owners.forEach((owner) => {
      const own = plans.filter((pl) => pl.c.owner === owner);
      const desiredCost = own.reduce((a, pl) => a + pl.desired * (prices[pl.c.resourceKey] || 1), 0);
      const capacity = getExportCapacity(strategicState, owner);
      if (desiredCost > capacity && desiredCost > 0) {
        const ratio = Math.max(0, capacity) / desiredCost;
        own.forEach((pl) => { pl.desired = Math.floor(pl.desired * ratio); });
        if (owner === (strategicState.playerSide || 'JP') && (strategicState.currentTurn || 1) % 10 === 0) {
          logs.push(`【輸出枠不足】輸出余力${capacity}に対し契約配送の対価が${Math.round(desiredCost)}必要なため、輸入量を比例配分で制限しています。民需配分・民需工場の増強をご検討ください。`);
        }
      }
    });
    // 第2パス: 輸出枠在庫残量で制限して配送する。配送で変わるのは在庫のみで
    // 到達率の入力（所有・施設・艦隊・船団・鉄道）は変わらないため、到達率結果は
    // 陣営ごとに1回だけ引く（軽量化2026-12-29）
    const arrivalCache = new Map();
    plans.forEach(({ c, desired }) => {
      const pool = pools?.[c.partner]?.[c.resourceKey];
      const gross = pool ? Math.min(desired, Math.floor(pool.stock)) : desired;
      // 港ごと封鎖減衰（受け入れ側×積出側）: 届かなかった分は輸出枠在庫を
      // 消費せずプールへ残す
      const blockade = tradeBlockadeInfo(strategicState, c.owner, c.partner, c.resourceKey, gross, null, arrivalCache);
      const delivered = Math.round(gross * blockade.factor);
      const blocked = Math.max(0, gross - delivered);
      if (pool) {
        pool.stock = Math.max(0, pool.stock - delivered);
        pool.lastImportFactor = blockade.importFactor;
        pool.lastExportFactor = blockade.exportFactor;
      }
      if (blocked >= 20 && blockade.factor < 0.92
        && c.owner === (strategicState.playerSide || 'JP') && (strategicState.currentTurn || 1) % 5 === 0) {
        const worst = blockade.worst;
        const sideLabel = blockade.worstSide === 'export' ? '積出港' : '受け入れ港';
        logs.push(`【港湾封鎖】${logi.ownerLabel?.(c.partner) || c.partner}からの${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸入は、${sideLabel}への敵圧・荒天で到着が約${Math.round(blockade.factor * 100)}%に細っています（${blocked}未達${worst ? `、${worst.base.short || worst.base.id}方面${worst.cause ? `・主因: ${worst.cause}` : ''}` : ''}）。護衛艦隊・航空優勢・安全な港の確保で改善できます。`);
      }
      if (delivered <= 0) {
        if (desired > 0 && gross <= 0 && c.owner === (strategicState.playerSide || 'JP') && (strategicState.currentTurn || 1) % 10 === 0) {
          logs.push(`【輸出枠在庫枯渇】${logi.ownerLabel?.(c.partner) || c.partner}の${logi.getResourceLabel?.(c.resourceKey) || c.resourceKey}輸出余力が尽き、輸入が止まっています。`);
        }
        return;
      }
      // 輸入分は自国港へ備蓄上限に比例して配分する（一港集中による上限廃棄を防ぐ）。
      // 屑鉄・石炭は製鉄所、工作機械は工場のある港へ寄せ、封鎖の弱い港を優先する。
      const ports = blockade.ports.map((x) => x.base);
      const factorByBaseId = new Map(blockade.ports.map((x) => [x.base.id, x.factor]));
      const weightOf = (b) => importPortWeight(c.resourceKey, b) * (factorByBaseId.get(b.id) ?? 1);
      // 石炭は到着分を港（65%）と鉄道石炭備蓄（35%）へ分割する。
      // 全量を港へ入れた上に鉄道へ上乗せする二重計上はしない。
      const railShare = c.resourceKey === 'coal' ? Math.round(delivered * 0.35) : 0;
      const portShare = delivered - railShare;
      let portStored = 0;
      if (ports.length && portShare > 0) {
        // 港ごとの空き容量（maxStock-現在量）を上限に、施設重みで比例配分する。
        // 満杯港の取り分は空きのある他港へ反復再配分し、入り切らない分だけプールへ戻す。
        const freeOf = (b) => Math.max(0, (b.maxStock?.[c.resourceKey] || 0) - (b[c.resourceKey] || 0));
        const shares = ports.map((port) => ({ base: port, share: 0, frac: 0 }));
        let remaining = portShare;
        for (let iter = 0; iter < 8 && remaining > 0; iter++) {
          const active = shares.filter((x) => weightOf(x.base) > 0 && x.share < freeOf(x.base));
          if (!active.length) break;
          const wTotal = active.reduce((a, x) => a + weightOf(x.base), 0);
          let assigned = 0;
          active.forEach((x) => {
            const raw = remaining * weightOf(x.base) / wTotal;
            x.frac = raw - Math.floor(raw);
            const give = Math.min(freeOf(x.base) - x.share, Math.floor(raw));
            x.share += give; assigned += give;
          });
          remaining -= assigned;
          if (assigned === 0) {
            // 端数だけが残った場合は空きのある港へ1ずつ配る
            const sorted = active.slice().sort((x, y) => y.frac - x.frac);
            let progressed = false;
            for (const x of sorted) {
              if (remaining <= 0) break;
              if (x.share < freeOf(x.base)) { x.share += 1; remaining -= 1; progressed = true; }
            }
            if (!progressed) break;
          }
        }
        shares.forEach(({ base: b, share }) => {
          if (share > 0) {
            const before = b[c.resourceKey] || 0;
            global.SolomonStrategicEconomy.addToBaseMax(b, c.resourceKey, share);
            global.SolomonStrategicEconomy.syncBaseFuelTotal(b);
            portStored += Math.max(0, (b[c.resourceKey] || 0) - before);
          }
        });
      }
      if (c.resourceKey === 'coal') {
        // 港へ入り切らなかった分は鉄道備蓄へ回し、実到着（実際に格納できた量）だけを記録する
        const hist = global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
        const rs = hist?.railStock?.[c.owner], railBase = global.SolomonHistorical?.RAIL_STOCK_BASE?.[c.owner];
        let railStored = 0;
        // 受け入れ港が1つも無い場合は輸入船が着けないため、鉄道備蓄への
        // 直接配送もしない（港へ着いた石炭の内陸配分が鉄道分。2026-12-24監査）
        if (rs && railBase && ports.length) {
          const want = railShare + Math.max(0, portShare - portStored);
          railStored = Math.max(0, Math.min(want, Math.round(railBase.coal * 1.6) - (rs.coal || 0)));
          rs.coal = (rs.coal || 0) + railStored;
        }
        coalImported[c.owner] = (coalImported[c.owner] || 0) + portStored + railStored;
        finishDelivery(portStored + railStored);
      } else {
        finishDelivery(portStored);
      }
      function finishDelivery(stored) {
        // 格納できた実績分だけ消費・記録し、満杯で入らなかった分は輸出枠在庫へ戻す
        const unstored = Math.max(0, delivered - stored);
        if (pool) {
          pool.stock = Math.min(pool.cap || Infinity, pool.stock + unstored);
          pool.lastDelivered = stored;
        }
        if (stored > 0) consumePartnerStock(strategicState, c.partner, c.resourceKey, stored);
      }
    });
    // 石炭輸入の実到着量を商船燃料のカバー率へ接続する（鉄道備蓄への加算は配送時の分割のみ）
    Object.entries(coalImported).forEach(([owner, amount]) => {
      const hist = global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
      if (hist?.shipping?.[owner]) hist.shipping[owner].lastCoalImport = amount;
    });
    // 輸入が止まった国は前ターンの石炭輸入量を残さない
    const histAll = strategicState.historical;
    if (histAll?.shipping) Object.entries(histAll.shipping).forEach(([owner, ship]) => {
      if (!coalImported[owner]) ship.lastCoalImport = 0;
    });
  }

  const tradeExports = { getExportCapacity, getTradeContractCost, getTradeCap, setTradeContract, processTradeContracts, isAtWar, declareWar, makePeace, ensureTradePools, getTradePoolInfo, getTradeSupplyPerTurn, getTradeSupplyDetail, tradeImportBlockadeInfo, tradeExportBlockadeInfo, tradeBlockadeInfo, TRADE_BLOCKADE_FLOOR, partnerOutputEstimate, partnerDomesticDemand, partnerActualJobDemand, DOMESTIC_DEMAND_REFERENCE, INITIAL_OUTPUT_RATIO, INITIAL_BASE_COUNT };
  global.SolomonStrategicTrade = tradeExports;
  if (global.SolomonLogistics) Object.assign(global.SolomonLogistics, tradeExports);
  if (global.SolomonStrategicEconomy) Object.assign(global.SolomonStrategicEconomy, tradeExports);
})(window);
