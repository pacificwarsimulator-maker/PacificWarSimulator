// AI輸入・供与補充: game/strategic-ai.js から切り出し（2026-12-30 巨大ファイル分割）。
// 読み込み順: strategic-ai.js の前、戦略ページのみ。
// strategic-ai 側は読み込み時の分割代入で同一参照を受け取り、従来の公開API名
// （SolomonStrategicAI.runImportedReplenishment 等）を維持する（本ファイルの
// 同梱が欠けると strategic-ai 自体が読み込めないため、push時の同梱確認が必須）。
// 依存は getLogi・getWorld・getEcon・ensureUkOffmap（呼び出し時解決）と
// UK_OFFMAP（offmap が先に読まれるため読み込み時捕捉。元の strategic-ai 側と同じ）。ロジック自体は切り出し前と逐語同一で、
// 動作・バランスは不変。
(function(global) {
  const getLogi = () => global.SolomonLogistics || {};
  const getWorld = () => global.SolomonStrategicWorld || {};
  const getEcon = () => global.SolomonStrategicEconomy || {};
  const UK_OFFMAP = global.SolomonStrategicOffmap.UK_OFFMAP;
  const ensureUkOffmap = (...a) => global.SolomonStrategicOffmap.ensureUkOffmap(...a);

  // 3b. 輸入・供与による補充（軍需工場のない蘭印・仏印・タイと、生産基盤の小さい豪州、
  // 日本供与に頼る満州国軍。1937年飛行隊発足前は航空カタログが空のため陸装備のみ届く）
  // 平時は輸入購入、共通の敵と交戦中は供与（レンドリース型）で厚くなり、
  // 供給国と交戦・供給国の輸出枠在庫枯渇・船腹低下で細る。減耗のみにならないための経路。
  const IMPORT_SUPPLIERS = { NL: ['US', 'UK'], AU: ['UK', 'US'], FR: ['UK', 'US'], TH: ['US', 'JP'], MAN: ['JP'] };
  const IMPORT_BASE_RATE = { NL: 0.12, AU: 0.08, FR: 0.11, TH: 0.09, MAN: 0.06 };
  function importSupplyFactor(strategicState, side, supplier) {
    const hist = global.SolomonHistorical;
    const year = strategicState.eraYear || 1935, month = strategicState.eraMonth || 1;
    // 仏印は1940年6月の仏陥落以降、英米からの供与・輸入が止まる（ヴィシー化・日本進駐）
    if (side === 'FR' && (year > 1940 || (year === 1940 && month >= 6))) return 0;
    if (!hist?.isWarPair) return 0.75;
    if (hist.isWarPair(side, supplier, strategicState)) return 0;
    const others = (getLogi().ALL_FACTIONS || []).filter((o) => o !== side && o !== supplier);
    // 受入国が供給国の敵と同盟・共同交戦している場合（日本同盟タイへの米供与等）は遮断する。
    // 逆に供給国が受入国の敵と同盟している場合も同様。
    const alliedWithEnemy = others.some((o) =>
      (hist.isWarPair(supplier, o, strategicState) && hist.isAlliedPair?.(side, o, strategicState))
      || (hist.isWarPair(side, o, strategicState) && hist.isAlliedPair?.(supplier, o, strategicState)));
    if (alliedWithEnemy) return 0;
    const commonEnemy = others.some((o) => hist.isWarPair(side, o, strategicState) && hist.isWarPair(supplier, o, strategicState));
    if (commonEnemy) return 1.15;
    const sideAtWar = others.some((o) => hist.isWarPair(side, o, strategicState));
    const supplierAtWar = others.some((o) => hist.isWarPair(supplier, o, strategicState));
    if (sideAtWar && !supplierAtWar) return 0.45; // 中立国の輸出制限
    if (supplierAtWar) return 0.55; // 供給国自身の戦時需要
    return 0.75; // 平時輸入
  }
  // 供給国の供与原資: 工作機械輸出枠在庫。プールを持たない供給国（タイへの日本等）は
  // 自国拠点の工作機械備蓄を原資とし、実際に差し引く（無原資で供与しない）。
  function supplierMachineToolStock(strategicState, supplier) {
    const pool = global.SolomonStrategicTrade?.ensureTradePools?.(strategicState)?.[supplier]?.machineTools;
    if (pool) return { pool, stock: Math.max(0, pool.stock || 0) };
    const stock = (strategicState.bases || []).filter((b) => b.owner === supplier)
      .reduce((a, b) => a + Math.max(0, b.machineTools || 0), 0);
    return { pool: null, stock };
  }
  function consumeSupplierMachineTools(strategicState, supplier, amount) {
    const { pool } = supplierMachineToolStock(strategicState, supplier);
    if (pool) { pool.stock = Math.max(0, pool.stock - amount); return; }
    let left = amount;
    (strategicState.bases || []).filter((b) => b.owner === supplier && (b.machineTools || 0) > 0)
      .sort((a, b) => (b.machineTools || 0) - (a.machineTools || 0))
      .forEach((b) => {
        if (left <= 0) return;
        const take = Math.min(left, b.machineTools || 0);
        b.machineTools -= take;
        left -= take;
      });
  }
  const IMPORT_POOL_COST = 30; // 1回（航空機最大4機＋装備）の供与に要する工作機械原資
  // 輸入・供与補充への港接近率接続（2026-12-24 輸出側封鎖）:
  // 受入国の港（港Lv2以上・非河川港、港Lv加重）の接近率から係数
  // 0.5＋0.5×接近率を作り、供給国の積出側係数（貿易の輸出側封鎖と共通）と
  // 合わせてクレジット蓄積へ掛ける。船腹係数とは別要因のため感応度は半分。
  // 原資消費量は変えず、届く頻度だけが細る。
  function importBlockadeInfo(strategicState, side, supplier, arrivalCache = null) {
    const hist = global.SolomonHistorical;
    // 到達率結果は供給国ループで共有する（軽量化2026-12-29。Map は1回の
    // 評価区間専用で、ターン・状態を跨いで使い回さないこと）
    let arrival = arrivalCache?.get(side);
    if (!arrival) {
      arrival = hist?.seaSupplyArrival ? hist.seaSupplyArrival(strategicState, side) : null;
      if (arrivalCache && arrival) arrivalCache.set(side, arrival);
    }
    const approachById = new Map();
    let wTotal = 0, wRate = 0;
    (strategicState.bases || []).forEach((b) => {
      const rate = arrival?.byBase?.[b.id]?.approachRate ?? 1;
      approachById.set(b.id, rate);
      if (b.owner === side && !b.riverPort && (b.portLv || 0) >= 2) {
        wTotal += b.portLv; wRate += b.portLv * rate;
      }
    });
    // 受入港が無い場合は満額に戻さず接近率0（下限係数0.5）とする。
    // 内陸飛行場など港でない拠点の接近率は受入港平均で代表させ、
    // 接近率1として沿岸拠点より優先されないようにする（2026-12-24監査）
    const recipientApproach = wTotal > 0 ? wRate / wTotal : 0;
    (strategicState.bases || []).forEach((b) => {
      if (!(b.owner === side && !b.riverPort && (b.portLv || 0) >= 2)) {
        approachById.set(b.id, recipientApproach);
      }
    });
    const recipientFactor = 0.5 + 0.5 * Math.max(0, Math.min(1, recipientApproach));
    const exportFactor = global.SolomonStrategicTrade?.tradeExportBlockadeInfo
      ? global.SolomonStrategicTrade.tradeExportBlockadeInfo(strategicState, side, supplier, 'machineTools', arrivalCache).factor : 1;
    return { factor: recipientFactor * exportFactor, recipientFactor, exportFactor, recipientApproach, approachById };
  }
  function runImportedReplenishment(strategicState, side) {
    const suppliers = IMPORT_SUPPLIERS[side];
    if (!suppliers || side === (strategicState.playerSide || 'JP')) return null;
    const world = getWorld(), airApi = global.SolomonAircraft;
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side && (b.airbaseLv || 0) > 0
      && ['airfield', 'seaplane'].includes(b.airType));
    // 飛行場を失っても陸装備供与は続けられるよう、自軍拠点が残る限り進める
    if (!ownBases.length && !(strategicState.bases || []).some((b) => b.owner === side)) return null;
    if (!strategicState.importReplenishment || typeof strategicState.importReplenishment !== 'object') strategicState.importReplenishment = {};
    const rec = strategicState.importReplenishment[side]
      || (strategicState.importReplenishment[side] = { credit: 0, totalAircraft: 0, totalEquipment: 0, lastSupplier: null });
    rec.credit = Number.isFinite(rec.credit) ? Math.max(0, Math.min(1.5, rec.credit)) : 0;
    rec.totalAircraft = Number.isFinite(rec.totalAircraft) ? Math.max(0, rec.totalAircraft) : 0;
    rec.totalEquipment = Number.isFinite(rec.totalEquipment) ? Math.max(0, rec.totalEquipment) : 0;

    // 船腹が尽きれば輸送できない（下限で誤魔化さず停止）。低下時は比例して減衰する。
    const ship = strategicState.historical?.shipping?.[side];
    const cargoTonnage = ship ? Math.max(0, ship.cargo || 0) : null;
    const shippingMul = cargoTonnage === 0 ? 0
      : Math.max(0, Math.min(1, global.SolomonHistorical?.shippingMultiplier?.(strategicState, side, 'iron') ?? 1));
    if (shippingMul <= 0) return { side, factor: 0, delivered: 0, reason: 'noShipping' };

    // 供給国は原資（プール/備蓄）が実在する候補から選ぶ。枯渇した供給国では継続しない。
    const playerSide = strategicState.playerSide || 'JP';
    const scored = suppliers.filter((supplier) => supplier !== playerSide
      || global.SolomonHistorical?.isAlliedPair?.(side, supplier, strategicState)).map((supplier) => ({ // プレイヤー国は同盟供与の場合のみ原資を引く
      supplier,
      factor: importSupplyFactor(strategicState, side, supplier),
      stock: supplierMachineToolStock(strategicState, supplier).stock,
      // プレイヤーの工作機械は外交画面で設定した供与上限の範囲内だけ消費する（無断消費の解消）
      aidRemaining: supplier === playerSide
        ? (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) : Infinity
    })).filter((x) => x.factor > 0 && x.stock >= IMPORT_POOL_COST && x.aidRemaining >= IMPORT_POOL_COST
      // 英国供与は東洋配分原資の工作機械も同じ勘定から引くため、枯渇時は供与元になれない
      && (x.supplier !== 'UK'
        || (ensureUkOffmap(strategicState)?.stock?.machineTools || 0) >= UK_OFFMAP.supplyAidMachineTools));
    // 供給国選択にも封鎖係数を効かせる（積出港が封鎖された供給国より
    // 安全な供給国を優先する。2026-12-24監査）
    const importArrivalCache = new Map();
    scored.forEach((x) => { x.blockade = importBlockadeInfo(strategicState, side, x.supplier, importArrivalCache); });
    scored.sort((a, b) => b.factor * b.blockade.factor - a.factor * a.blockade.factor);
    if (!scored.length) {
      const aidBlocked = suppliers.includes(playerSide)
        && global.SolomonHistorical?.isAlliedPair?.(side, playerSide, strategicState)
        && importSupplyFactor(strategicState, side, playerSide) > 0
        && supplierMachineToolStock(strategicState, playerSide).stock >= IMPORT_POOL_COST
        && (global.SolomonHistorical?.allyAidRemaining?.(strategicState, side) ?? 0) < IMPORT_POOL_COST;
      return { side, factor: 0, delivered: 0, reason: aidBlocked ? 'aidCap' : 'noSupplierStock' };
    }
    const { supplier, factor } = scored[0];
    // 原資が薄いほど減衰（30で0.5倍、60以上で等倍）
    const poolMul = Math.min(1, 0.5 + scored[0].stock / 120);
    // 受入港・積出港の封鎖圧で補充の届く頻度が細る（原資消費量は不変）
    const blockade = scored[0].blockade;
    rec.credit = Math.min(1.5, rec.credit + (IMPORT_BASE_RATE[side] || 0.25) * factor * shippingMul * poolMul * blockade.factor);
    if (rec.credit < 1) return { side, supplier, factor, credit: rec.credit, delivered: 0, blockadeFactor: blockade.factor };

    // 航空と陸装備は分離して判定する（2026-12-26監査）。航空カタログが空
    // （1937年2月以前の満州国軍）・航空満杯・搭乗員不足でも、陸装備だけの
    // 自動供与は届く。逆に陸装備候補が無くても航空供与は止まらない。
    // クレジット・工作機械原資・供与上限の消費は1回分で共通とし、
    // どちらか一方でも納入できたときだけ消費する。
    const yearNow = strategicState.eraYear || 1935;
    const monthNow = strategicState.eraMonth || 1;
    const capOf = (b) => global.SolomonStrategicStockpile?.effectiveAirCap?.(b) ?? ((b.airbaseLv || 0) * (b.airType === 'airfield' ? 24 : 12));
    const airUnitsOf = (b) => getLogi().baseAirHeldCount?.(b) ?? Object.values(b.airUnits || {}).reduce((x, v) => x + Math.max(0, v || 0), 0); // 修理中機も容量・総数に含める
    let airPlan = null;
    {
      const airCat = world.getAvailableAircraftCatalog?.(strategicState, side) || [];
      const totalCap = ownBases.reduce((a, b) => a + capOf(b), 0);
      const poolAir = Object.values(global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side)?.aircraft || {})
        .reduce((a, v) => a + Math.max(0, v || 0), 0);
      const queuedAir = (strategicState.factoryQueue || []).filter((q) => q.owner === side && q.kind === 'aircraft')
        .reduce((a, q) => a + Math.max(0, q.lotSize || 0), 0);
      // 工場生産と輸入の二重経路（豪州等）は需要上限で抑制する
      const totalAir = ownBases.reduce((a, b) => a + airUnitsOf(b), 0) + poolAir + queuedAir;
      const sideAtWar = (getLogi().ALL_FACTIONS || []).some((o) => o !== side && global.SolomonHistorical?.isWarPair?.(side, o, strategicState));
      // 満杯拠点は到着先から外す（接近率優先で満杯の安全拠点が選ばれ
      // 配送が止まり続ける経路の封鎖。2026-12-24監査）
      const compatibleBases = (airCat.length && totalCap > 0 && totalAir < totalCap * (sideAtWar ? 0.85 : 0.65))
        ? ownBases.filter((b) => (b.iron || 0) > 0 && (b.ammo || 0) > 0
          && capOf(b) - airUnitsOf(b) > 0
          && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side)
          && airCat.some((c) => b.airType !== 'seaplane' || airApi?.AIRCRAFT_TYPES?.[c.airKey]?.isSeaplane))
        : [];
      // 到着拠点は空き割合を主とし、封鎖圧の弱い（接近率の高い）拠点を優先する
      const target = compatibleBases.slice().sort((a, b) => {
        const ra = airUnitsOf(a) / Math.max(1, capOf(a));
        const rb = airUnitsOf(b) / Math.max(1, capOf(b));
        const scoreA = ra - 0.25 * (blockade.approachById.get(a.id) ?? 1);
        const scoreB = rb - 0.25 * (blockade.approachById.get(b.id) ?? 1);
        return scoreA - scoreB;
      })[0] || null;
      if (target) {
        const room = capOf(target) - airUnitsOf(target);
        // 到着拠点の資材（鉄鋼・弾薬）が無ければ受け入れ整備ができず停止、不足時は比例減衰
        const materialMul = Math.min(1, Math.max(0, target.iron || 0) / 40, Math.max(0, target.ammo || 0) / 30);
        const compatible = airCat.filter((c) => {
          const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey];
          // 他国専用の国内組立機（ホークII/III等）は輸入補充の対象にしない（総数上限の迂回防止）
          if (sp?.procurement?.assemblyOnly && sp.procurement.owner && sp.procurement.owner !== side) return false;
          // 供与機は供給国が今回の供給元の場合のみ届く（日本供与機が米供給で届かない）
          if (sp?.procurement?.mode === 'aid' && sp.procurement.supplier && sp.procurement.supplier !== supplier) return false;
          if (world.limitedCapRoom && world.limitedCapRoom(strategicState, side, 'aircraft', c.airKey) <= 0) return false;
          return target.airType !== 'seaplane' || sp?.isSeaplane;
        });
        if (room > 0 && materialMul > 0 && compatible.length) {
          // 機種選択: 既存配備機種に整備共通化ボーナスを与えつつ、能力・年代で評価する。
          // カタログ先頭固定だと新型（バッファロー以降等）が永遠に選ばれないため。
          const airScore = (c) => {
            const sp = airApi?.AIRCRAFT_TYPES?.[c.airKey] || {};
            const power = (sp.airCombat || 0) * 2 + (sp.bombPower || 0) * 0.6 + (sp.reconPower || 0) * 1.5 + (sp.defense || 0);
            const recency = Math.max(0, 6 - Math.max(0, yearNow - (sp.build?.minYear || 1935)) * 1.2);
            const commonality = (target.airUnits?.[c.airKey] || 0) > 0 ? 10 : 0;
            return power + recency + commonality;
          };
          const pick = compatible.slice().sort((a, b) => airScore(b) - airScore(a))[0];
          global.SolomonHistorical?.ensureHistoricalSystems?.(strategicState);
          const crewRoom = global.SolomonStrategicStockpile?.aircrewSupportedDeploy
            ? global.SolomonStrategicStockpile.aircrewSupportedDeploy(strategicState, side) : 0;
          const deliveredAir = Math.max(0, Math.min(4, room, Math.round(4 * materialMul), crewRoom,
            world.limitedCapRoom ? world.limitedCapRoom(strategicState, side, 'aircraft', pick.airKey) : Infinity));
          if (deliveredAir > 0) airPlan = { target, pick, delivered: deliveredAir };
        }
      }
    }
    // 陸装備の納入計画（変更はまだ加えない）。保有・生涯上限でクランプし、
    // 配備先は兵科一致サブユニットを優先する（高射砲は対空、装甲車は機甲。
    // 一致する受け皿が無い／上限超過分は備蓄へ回す。2026-12-26監査）。
    let groundPlan = null;
    {
      const groundApi = global.SolomonGround;
      const equipmentCapOf = (u) => Math.max(12, Math.min(80, Math.round((u.manpower || 0) / 200)));
      const equipmentTotalOf = (u) => Object.values(u.equipment || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
      const capRoomOf = (key) => (world.limitedCapRoom
        ? world.limitedCapRoom(strategicState, side, 'ground', key) : Infinity);
      const allowedCatsOf = (key) => {
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[key]?.category;
        // 高射砲・装甲車両は兵科一致のサブユニットにだけ直接配備する
        if (cat === 'antiAir') return ['antiAir'];
        if (cat === 'armor') return ['armor'];
        return global.SolomonStrategicStockpile?.EQUIP_UNIT_CATEGORIES?.[cat] || null;
      };
      const unitCatOfEquip = (key) => ({
        infantryWeapon: 'infantry', artillery: 'artillery', antiAir: 'antiAir',
        armor: 'armor', logistics: 'logistics', coastalArtillery: 'coastalArtillery'
      })[groundApi?.GROUND_WEAPON_TYPES?.[key]?.category] || null;
      const ownGroundBases = (strategicState.bases || []).filter((b) => b.owner === side);
      const orderedBases = [...(airPlan ? [airPlan.target] : []),
        ...ownGroundBases.filter((b) => b !== airPlan?.target)];
      const unitCandidates = orderedBases.flatMap((b) => (b.groundUnits || [])
        .filter((u) => u.owner === side && !u.marching && (u.manpower || 0) > 0)
        .map((u) => ({ unit: u, base: b })));
      const findUnitFor = (key) => {
        const allowed = allowedCatsOf(key);
        const exact = unitCatOfEquip(key);
        return unitCandidates
          .filter(({ unit }) => (!allowed || allowed.includes(unit.category || 'infantry'))
            && equipmentTotalOf(unit) < equipmentCapOf(unit))
          .sort((a, b) => ((b.unit.category === exact) - (a.unit.category === exact))
            || (((b.unit.equipment?.[key] || 0) > 0) - ((a.unit.equipment?.[key] || 0) > 0)))[0] || null;
      };
      let key = null;
      if (side === 'MAN') {
        // 満州国軍は日本供与装備を優先し、国内生産装備を供与名目で増やさない。
        // 供与候補は procurementCandidates（解禁年・調達期間・総数上限）に
        // 供給元（日本）と保有・生涯上限（limitedCapRoom）を重ねて絞る。
        // 八九式重擲弾筒・九二式重機関銃・九四式37mmはこの経路でのみ届く。
        const transportApi = global.SolomonStrategicTransport;
        const aidCands = (transportApi?.procurementCandidates
          ? transportApi.procurementCandidates(strategicState, 'ground', side, 'aid', { year: yearNow, month: monthNow })
          : Object.entries(groundApi?.GROUND_WEAPON_TYPES || {})
            .filter(([, sp]) => sp?.procurement?.mode === 'aid' && sp.procurement.owner === side)
            .map(([k, sp]) => ({ key: k, sp, weight: sp.procurement.weight || 1 })))
          .filter(({ key: k, sp }) => {
            const pr = sp?.procurement || {};
            if (pr.supplier && pr.supplier !== supplier) return false;
            if (Number.isFinite(sp?.build?.maxYear) && yearNow > sp.build.maxYear) return false;
            return capRoomOf(k) > 0;
          })
          // 保有率の低い供与装備から回し、特定装備だけが上限まで積み上がらないようにする
          .sort((a, b) => {
            const ratio = ({ key: k, sp }) => (world.countLimitedHoldings
              ? world.countLimitedHoldings(strategicState, side, 'ground', k) : 0)
              / Math.max(1, world.limitedCapOf?.('ground', k)?.total || sp?.procurement?.totalCap || 999);
            return ratio(a) - ratio(b) || (b.weight || 1) - (a.weight || 1) || a.key.localeCompare(b.key);
          });
        key = aidCands[0]?.key || null;
      } else {
        const allowedFor = (unit, k) => {
          const allowed = allowedCatsOf(k);
          return !allowed || allowed.includes(unit.category || 'infantry');
        };
        // 生産終了済みの既存装備は輸入・供与でも新規補充しない（終了年の迂回防止）。
        const productionOpenForImport = (k) => {
          const entry = world.getProductionWindow?.('ground', k, side)
            || world.getProductionWindow?.('ground', k, null);
          return !entry || !Number.isFinite(entry.maxYear) || yearNow <= entry.maxYear;
        };
        // 既存装備の補充を優先する（上限到達分は候補から外す。FT等の生涯上限迂回防止）
        for (const { unit } of unitCandidates) {
          if (equipmentTotalOf(unit) >= equipmentCapOf(unit)) continue;
          const suitable = Object.entries(unit.equipment || {})
            .filter(([k, v]) => (v || 0) > 0 && allowedFor(unit, k)
              && productionOpenForImport(k) && capRoomOf(k) > 0)
            .sort((a, b) => (b[1] || 0) - (a[1] || 0));
          if (suitable.length) { key = suitable[0][0]; break; }
        }
        if (!key) {
          // 自陣営カタログ（解禁済み・上限内）を外国製既定装備より優先する。
          const ownGround = (world.getAvailableGroundCatalog?.(strategicState, side) || [])
            .filter((c) => capRoomOf(c.weaponKey) > 0)
            .sort((a, b) => {
              const ga = groundApi?.GROUND_WEAPON_TYPES?.[a.weaponKey] || {}, gb = groundApi?.GROUND_WEAPON_TYPES?.[b.weaponKey] || {};
              const score = (g) => (g.softAttack || 0) + (g.hardAttack || 0) + (g.airAttack || 0) + (g.coastalAttack || 0) * 0.5
                + Math.max(0, 6 - Math.max(0, yearNow - (g.build?.minYear || 1935)) * 1.2);
              return score(gb) - score(ga);
            });
          key = ownGround[0]?.weaponKey || null;
          if (!key && !(world.GROUND_BUILD_CATALOG || []).some((c) => c.owner === side)) {
            // 自陣営カタログ自体が無い陣営だけ、汎用既定装備の抽象で残す。
            // 自陣営カタログがある陣営の備蓄へ外国製既定装備を入れない。
            key = yearNow >= 1942 ? 'bofors_40mm' : 'cn_20mm_aa';
          }
        }
      }
      if (key) {
        const total = Math.max(0, Math.min(3, capRoomOf(key)));
        // 受け入れ整備の資材がある拠点を原資控除先にする（航空到着拠点を優先）
        const groundBase = airPlan?.target || orderedBases.find((b) => (b.iron || 0) > 0 && (b.ammo || 0) > 0
          && !b.groundBattle?.active && !global.SolomonHistorical?.hostilePresentAt?.(strategicState, b, side)) || null;
        if (total > 0 && groundBase) {
          const found = findUnitFor(key);
          const toUnit = found
            ? Math.max(0, Math.min(total, equipmentCapOf(found.unit) - equipmentTotalOf(found.unit))) : 0;
          const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side);
          const pooled = pool ? total - toUnit : 0;
          const deliveredGround = toUnit + pooled;
          if (deliveredGround > 0) {
            groundPlan = { key, base: groundBase, unit: found?.unit || null, toUnit, pooled, total: deliveredGround };
          }
        }
      }
    }
    if (!airPlan && !groundPlan) {
      return { side, supplier, factor, credit: rec.credit, delivered: 0, equipmentDelivered: 0, blockadeFactor: blockade.factor };
    }
    rec.credit -= 1;
    rec.lastSupplier = supplier;
    consumeSupplierMachineTools(strategicState, supplier, IMPORT_POOL_COST);
    let aidConsumed = 0;
    if (supplier === playerSide) {
      const aid = global.SolomonHistorical?.consumeAllyAid?.(strategicState, side, IMPORT_POOL_COST);
      aidConsumed = aid?.ok ? IMPORT_POOL_COST : 0;
    }
    if (supplier === 'UK') {
      // 統合勘定: 供与の工作機械は東洋補充・商船建造と同じ原資プールからも引く
      const o = ensureUkOffmap(strategicState);
      if (o) {
        o.stock.machineTools = Math.max(0, (o.stock.machineTools || 0) - UK_OFFMAP.supplyAidMachineTools);
        o.spent.machineTools = (o.spent.machineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
        o.spent.aidMachineTools = (o.spent.aidMachineTools || 0) + UK_OFFMAP.supplyAidMachineTools;
      }
    }
    const target = airPlan?.target || groundPlan.base;
    target.iron = Math.max(0, (target.iron || 0) - Math.min(target.iron || 0, 40));
    target.ammo = Math.max(0, (target.ammo || 0) - Math.min(target.ammo || 0, 30));
    let delivered = 0;
    if (airPlan) {
      delivered = airPlan.delivered;
      rec.totalAircraft += delivered;
      // 生涯上限台帳へは配備を加える前にcommitする。加えた後にcommitすると
      // 台帳種付けが納入分を含んだ保有を拾い、同じ分を二重計上する（監査修正）。
      world.commitLimitedCap?.(strategicState, side, 'aircraft', airPlan.pick.airKey, delivered);
      airApi?.initBaseAirUnits?.(airPlan.target);
      airPlan.target.airUnits[airPlan.pick.airKey] = (airPlan.target.airUnits[airPlan.pick.airKey] || 0) + delivered;
      global.SolomonHistorical?.noteAircraftTransfer?.(strategicState, side, delivered);
    }
    let equipmentDelivered = 0;
    if (groundPlan) {
      // 陸装備も配備・備蓄へ加える前に台帳commit（航空と同じ二重計上防止）
      world.commitLimitedCap?.(strategicState, side, 'ground', groundPlan.key, groundPlan.total);
      if (groundPlan.toUnit > 0 && groundPlan.unit) {
        if (!groundPlan.unit.equipment) groundPlan.unit.equipment = {};
        groundPlan.unit.equipment[groundPlan.key] = (groundPlan.unit.equipment[groundPlan.key] || 0) + groundPlan.toUnit;
        global.SolomonStrategicStockpile?.recalcEquipmentFill?.(groundPlan.unit);
      }
      if (groundPlan.pooled > 0) {
        const pool = global.SolomonStrategicStockpile?.getFactionStockpile?.(strategicState, side);
        if (pool) pool.weapons[groundPlan.key] = (pool.weapons[groundPlan.key] || 0) + groundPlan.pooled;
      }
      equipmentDelivered = groundPlan.toUnit;
      rec.totalEquipment += equipmentDelivered;
      rec.totalEquipmentPooled = (rec.totalEquipmentPooled || 0) + groundPlan.pooled;
    }
    getEcon().syncBaseFuelTotal?.(target);
    return { side, supplier, factor, credit: rec.credit, delivered, equipmentDelivered,
      equipmentPooled: groundPlan?.pooled || 0, groundDelivered: groundPlan?.total || 0,
      groundKey: groundPlan?.key || null, baseId: target.id, airKey: airPlan?.pick.airKey || null, aidConsumed };
  }

  global.SolomonStrategicAIImport = {
    IMPORT_SUPPLIERS, IMPORT_BASE_RATE, IMPORT_POOL_COST,
    importSupplyFactor, importBlockadeInfo, runImportedReplenishment
  };
})(window);
