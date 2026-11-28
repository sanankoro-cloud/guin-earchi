import type {
  BoqLineItem,
  BoqLotId,
  BoqSummary,
  Opening,
  PlanGeometryMetrics,
  ProjectSpecs,
  RoomBlock,
} from '../types/plan';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const TIER_MULTIPLIER = {
  economique: 0.85,
  standard: 1.0,
  haut_de_gamme: 1.32,
} as const;

const HOURLY_RATE = 52; // €/h main d'œuvre bâtiment qualifiée HT

export function computeBoq(
  rooms: RoomBlock[],
  openings: Opening[],
  metrics: PlanGeometryMetrics,
  specs: ProjectSpecs
): BoqSummary {
  const tva = specs.tvaRate;
  const tierFactor = TIER_MULTIPLIER[specs.qualityTier];
  const footprint = metrics.totalFootprintArea;
  const habArea = metrics.habitableArea;
  const items: BoqLineItem[] = [];

  const addItem = (
    code: string,
    lotId: BoqLotId,
    lotLabel: string,
    trade: string,
    designation: string,
    unit: string,
    quantity: number,
    unitMaterialCost: number,
    laborHours: number,
    materialsNote: string
  ) => {
    const qty = round2(Math.max(0, quantity));
    const matPU = round2(unitMaterialCost);
    const hrs = round2(Math.max(0, laborHours));
    const materialTotal = round2(qty * matPU);
    const laborTotal = round2(hrs * HOURLY_RATE);
    const totalHT = round2(materialTotal + laborTotal);
    const totalTTC = round2(totalHT * (1 + tva));

    items.push({
      id: code,
      code,
      lotId,
      lotLabel,
      trade,
      designation,
      unit,
      quantity: qty,
      unitMaterialCost: matPU,
      laborHours: hrs,
      hourlyRate: HOURLY_RATE,
      materialTotal,
      laborTotal,
      totalHT,
      totalTTC,
      materialsNote,
    });
  };

  if (footprint > 0) {
    // =========================================================================
    // LOT 1 : GROS ŒUVRE (45–55% budget / ~900–1400 €/m²)
    // =========================================================================
    const lot1 = 'Gros Œuvre';

    // 1.1 Terrassement et VRD (35–60 €/m²)
    const earthworkRate =
      specs.qualityTier === 'economique' ? 38 : specs.qualityTier === 'standard' ? 48 : 58;
    const earthworkQty = round2(footprint + metrics.terraceArea * 0.5);
    addItem(
      '1.1',
      'gros_oeuvre',
      lot1,
      'Terrassement',
      'Terrassement général, décapage terre végétale & VRD',
      'm²',
      earthworkQty,
      earthworkRate * 0.45,
      (earthworkQty * earthworkRate * 0.55) / HOURLY_RATE,
      `Location pelle + évacuation terres (~${Math.round(earthworkQty * 0.35)} m³) + géotextile`
    );

    // 1.2 Fondations & Soubassement (80–190 €/m²)
    const foundationBase =
      specs.structureMaterial === 'ossature_bois'
        ? 110
        : specs.structureMaterial === 'brique_monomur'
        ? 145
        : 135;
    const foundationRate = foundationBase * (specs.qualityTier === 'economique' ? 0.88 : tierFactor);
    addItem(
      '1.2',
      'gros_oeuvre',
      lot1,
      'Maçonnerie',
      'Fondations semelles filantes, soubassement & dalle béton armé',
      'm²',
      footprint,
      foundationRate * 0.6,
      (footprint * foundationRate * 0.4) / HOURLY_RATE,
      `Béton C25/30 (~${round2(footprint * 0.18)} m³), treillis ST25C, rupteurs thermiques`
    );

    // 1.3 Structure & Murs porteurs (net exterior wall area, after opening deductions)
    const wallUnitMat =
      specs.structureMaterial === 'parpaing'
        ? 95
        : specs.structureMaterial === 'brique_monomur'
        ? 145
        : 175;
    const wallHoursPerSqm =
      specs.structureMaterial === 'ossature_bois' ? 1.55 : 2.15;
    const wallMatLabel =
      specs.structureMaterial === 'parpaing'
        ? `Parpaings creux 20×20×50 (~${Math.ceil(metrics.netExteriorWallArea * 10)} blocs) + mortier + chaînages`
        : specs.structureMaterial === 'brique_monomur'
        ? `Briques Monomur R=1.3 (~${Math.ceil(metrics.netExteriorWallArea * 12)} unités) + colle mince`
        : `Montants bois Douglas C24 45×145 + panneaux OSB3 + pare-pluie + bardage`;

    // Ensure baseline structural slab/beam/lintel contribution aligned with 450-650 €/m²
    const structuralOverheadFactor = Math.max(1, (footprint * 490) / Math.max(1, metrics.netExteriorWallArea * (wallUnitMat + wallHoursPerSqm * HOURLY_RATE)));
    const adjustedWallMat = wallUnitMat * Math.min(2.2, structuralOverheadFactor);
    const adjustedWallHrs = metrics.netExteriorWallArea * wallHoursPerSqm * Math.min(2.0, structuralOverheadFactor);

    addItem(
      '1.3',
      'gros_oeuvre',
      lot1,
      'Maçonnerie / Structure',
      `Murs porteurs (${specs.structureMaterial === 'parpaing' ? 'Parpaing' : specs.structureMaterial === 'brique_monomur' ? 'Brique Monomur' : 'Ossature Bois'}) — surface nette déductions faites`,
      'm²',
      metrics.netExteriorWallArea,
      adjustedWallMat,
      adjustedWallHrs,
      wallMatLabel
    );

    // 1.4 Charpente & Couverture / Étanchéité (180–320 €/m²)
    const roofBaseRate =
      specs.roofType === 'tuiles_2pans'
        ? 215
        : specs.roofType === 'toit_plat_epdm'
        ? 265
        : 295;
    const roofArea = round2(
      specs.roofType === 'toit_plat_epdm' ? footprint * 1.05 : footprint * 1.18
    );
    const roofUnitTotal = roofBaseRate * (specs.qualityTier === 'economique' ? 0.9 : tierFactor);
    addItem(
      '1.4',
      'gros_oeuvre',
      lot1,
      'Charpente / Couverture',
      `Charpente, couverture & zinguerie (${specs.roofType === 'tuiles_2pans' ? 'Tuiles terre cuite' : specs.roofType === 'toit_plat_epdm' ? 'Toit plat étanchéité EPDM' : 'Ardoises naturelles'})`,
      'm²',
      roofArea,
      roofUnitTotal * 0.58,
      (roofArea * roofUnitTotal * 0.42) / HOURLY_RATE,
      specs.roofType === 'toit_plat_epdm'
        ? 'Membrane EPDM, isolant PIR 140mm, couvertines aluminium'
        : 'Fermettes/pannes traitées classe 2, écran HPV, liteaux, tuiles/ardoises, gouttières zinc'
    );

    // 1.5 Menuiseries extérieures (fenêtres, baies vitrées, portes d'entrée)
    const glazedUnitsTotal = metrics.windowsCount + metrics.bayWindowsCount;
    const menuiserieMatPerSqm =
      specs.qualityTier === 'economique'
        ? 340
        : specs.qualityTier === 'standard'
        ? 490
        : 720;
    const extDoorsMat =
      metrics.exteriorDoorsCount *
      (specs.qualityTier === 'economique' ? 1100 : specs.qualityTier === 'standard' ? 1850 : 3200);
    const menuiserieQty = round2(metrics.totalGlazedArea + metrics.exteriorDoorsCount * 2.0);
    const totalMenuiserieMat = round2(metrics.totalGlazedArea * menuiserieMatPerSqm + extDoorsMat);
    addItem(
      '1.5',
      'gros_oeuvre',
      lot1,
      'Menuiserie Extérieure',
      `Menuiseries extérieures (${metrics.windowsCount} fen., ${metrics.bayWindowsCount} baies, ${metrics.exteriorDoorsCount} porte ext.)`,
      'm²',
      Math.max(1, menuiserieQty),
      menuiserieQty > 0 ? totalMenuiserieMat / Math.max(1, menuiserieQty) : 0,
      glazedUnitsTotal * 4.5 + metrics.exteriorDoorsCount * 5,
      specs.qualityTier === 'haut_de_gamme'
        ? 'Menuiseries Aluminium rupture pont thermique, double vitrage Uw 1.1 + volets roulants motorisés'
        : 'Menuiseries PVC/Alu double vitrage argon Uw 1.3 + coffres volets roulants'
    );

    // =========================================================================
    // LOT 2 : SECOND ŒUVRE (25–35% budget / ~600–800 €/m²)
    // =========================================================================
    const lot2 = 'Second Œuvre';

    // 2.1 Isolation & Cloisonnement RE2020
    const liningArea = round2(metrics.netExteriorWallArea + metrics.interiorPartitionLength * 2.5 * 2);
    const isoUnitMat =
      specs.qualityTier === 'economique' ? 28 : specs.qualityTier === 'standard' ? 36 : 48;
    const interiorDoorsMat =
      metrics.interiorDoorsCount *
      (specs.qualityTier === 'economique' ? 160 : specs.qualityTier === 'standard' ? 260 : 480);
    const totalIsoMat = liningArea * isoUnitMat + habArea * 18 + interiorDoorsMat;
    addItem(
      '2.1',
      'second_oeuvre',
      lot2,
      'Plâtrerie / Isolation',
      `Doublage thermique RE2020, cloisons acoustiques & ${metrics.interiorDoorsCount} portes intérieures`,
      'm²',
      Math.max(1, liningArea),
      liningArea > 0 ? totalIsoMat / Math.max(1, liningArea) : 0,
      liningArea * 0.55 + metrics.interiorDoorsCount * 2.5,
      `Laine minérale/biosourcée R=4.5 murs & R=8 combles, plaques BA13 (~${Math.ceil(liningArea / 3)} plaques), rails R48`
    );

    // 2.2 Électricité & Domotique (110–180 €/m²)
    const elecRate =
      specs.qualityTier === 'economique' ? 115 : specs.qualityTier === 'standard' ? 145 : 180;
    addItem(
      '2.2',
      'second_oeuvre',
      lot2,
      'Électricité',
      `Installation électrique NF C 15-100 (${metrics.totalSockets} prises, ${metrics.totalLightPoints} pts lumineux)`,
      'm²',
      Math.max(1, habArea),
      elecRate * 0.45,
      (Math.max(1, habArea) * elecRate * 0.55) / HOURLY_RATE,
      `Tableau électrique 3 rangées, câbles R2V (~${Math.ceil(habArea * 6.5)} ml), prises RJ45 & appareillage`
    );

    // 2.3 Plomberie, Sanitaires & Chauffage (140–220 €/m² + dimensionnement thermique)
    const wetRoomsCount = rooms.filter(
      (r) => r.type === 'bathroom' || r.type === 'wc' || r.type === 'kitchen'
    ).length;
    const heatingRate =
      specs.heatingType === 'plancher_chauffant'
        ? 210
        : specs.heatingType === 'pac_air_eau'
        ? 180
        : 142;
    const plumbTotalRate = heatingRate * (specs.qualityTier === 'economique' ? 0.92 : tierFactor * 0.95);
    const heatingPowerKw = round2(metrics.totalHeatingWatts / 1000);
    addItem(
      '2.3',
      'second_oeuvre',
      lot2,
      'Plomberie / CVC',
      `Plomberie (${wetRoomsCount} pièces d'eau) & Chauffage ${heatingPowerKw} kW (${metrics.totalHeatingBtu.toLocaleString('fr-FR')} BTU/h)`,
      'm²',
      Math.max(1, habArea),
      plumbTotalRate * 0.58,
      (Math.max(1, habArea) * plumbTotalRate * 0.42) / HOURLY_RATE,
      specs.heatingType === 'radiateurs_electriques'
        ? 'Ballon thermodynamique 250L, collecteurs PER, radiateurs inertie fluide'
        : 'Pompe à chaleur Air/Eau + ballon ECS 250L, réseau PER multicouche, émetteurs dimensionnés'
    );

    // 2.4 Ventilation VMC
    const vmcCost =
      specs.vmcType === 'double_flux'
        ? 4600 * (specs.qualityTier === 'haut_de_gamme' ? 1.2 : 1.0)
        : 1350;
    addItem(
      '2.4',
      'second_oeuvre',
      lot2,
      'Ventilation',
      specs.vmcType === 'double_flux'
        ? 'VMC Double Flux haut rendement + réseau insufflation/extraction'
        : 'VMC Simple Flux hygroréglable type B',
      'forfait',
      1,
      vmcCost * 0.65,
      (vmcCost * 0.35) / HOURLY_RATE,
      specs.vmcType === 'double_flux'
        ? 'Centrale échangeur 92%, plénums, bouches acoustiques & gaines PEHD'
        : 'Caisson basse consommation + bouches hygroréglables'
    );

    // =========================================================================
    // LOT 3 : FINITIONS & FRAIS ANNEXES (15–25% budget)
    // =========================================================================
    const lot3 = 'Finitions & Frais Annexes';

    // 3.1 Sols & Plinthes (tier presets: Éco 45-70, Standard 35-65+, HDG 75-120)
    const floorMatPerSqm =
      specs.qualityTier === 'economique' ? 32 : specs.qualityTier === 'standard' ? 48 : 85;
    const floorTotalSqm = round2(habArea + metrics.terraceArea);
    addItem(
      '3.1',
      'finitions_annexes',
      lot3,
      'Revêtements de Sol',
      `Revêtements de sols & ${metrics.totalSkirtingLength} ml de plinthes posées`,
      'm²',
      Math.max(1, floorTotalSqm),
      floorMatPerSqm,
      floorTotalSqm * 0.65 + metrics.totalSkirtingLength * 0.12,
      `Carrelage grès cérame / Parquet selon pièce (+5% chute), colle C2S, joints & plinthes assorties`
    );

    // 3.2 Peintures & Revêtements muraux (~40 €/m² sur surface nette développée murs + plafonds)
    const paintSurface = round2(metrics.netPaintableWallArea + metrics.ceilingArea);
    const paintUnitTotal =
      specs.qualityTier === 'economique' ? 34 : specs.qualityTier === 'standard' ? 40 : 52;
    addItem(
      '3.2',
      'finitions_annexes',
      lot3,
      'Peinture',
      'Préparation supports, impression & 2 couches peinture murs/plafonds (ouvertures déduites)',
      'm²',
      paintSurface,
      paintUnitTotal * 0.35,
      (paintSurface * paintUnitTotal * 0.65) / HOURLY_RATE,
      `Enduit de lissage, sous-couche + peinture acrylique mate/satinée (~${Math.ceil(paintSurface / 5)} L)`
    );

    // 3.3 Cuisine équipée (si pièce cuisine présente)
    const hasKitchen = rooms.some((r) => r.type === 'kitchen');
    if (hasKitchen) {
      const kitchenBudget =
        specs.qualityTier === 'economique'
          ? 5500
          : specs.qualityTier === 'standard'
          ? 11000
          : 21000;
      addItem(
        '3.3',
        'finitions_annexes',
        lot3,
        'Agencement Cuisine',
        `Cuisine équipée (${specs.qualityTier === 'economique' ? 'Kit Économique 4k-7k €' : specs.qualityTier === 'standard' ? 'Standard 8k-14k €' : 'Haut de Gamme Sur-Mesure'})`,
        'forfait',
        1,
        kitchenBudget * 0.8,
        (kitchenBudget * 0.2) / HOURLY_RATE,
        'Meubles bas/hauts, plan de travail, évier, mitigeur & pose électroménager'
      );
    }

    // 3.4 Postes Annexes & Administratifs
    if (specs.includeG2Study) {
      const g2Price = specs.qualityTier === 'haut_de_gamme' ? 2600 : 1950;
      addItem(
        '3.4a',
        'finitions_annexes',
        lot3,
        'Études & Ingénierie',
        'Étude géotechnique de sol G2 (Loi ÉLAN)',
        'forfait',
        1,
        g2Price,
        0,
        'Sondages pénétrométriques, essais laboratoire & préconisations fondations'
      );
    }

    if (specs.includeViabilisation) {
      const viabPrice =
        specs.qualityTier === 'economique' ? 6500 : specs.qualityTier === 'standard' ? 9500 : 13500;
      addItem(
        '3.4b',
        'finitions_annexes',
        lot3,
        'Viabilisation / VRD',
        'Viabilisation & raccordements (Eau, Enedis, Télécom, Assainissement)',
        'forfait',
        1,
        viabPrice * 0.55,
        (viabPrice * 0.45) / HOURLY_RATE,
        'Tranchées techniques, coffrets de comptage, fourreaux TPC & taxes de raccordement'
      );
    }

    if (specs.includeDommagesOuvrage) {
      const baseWorksSoFar = items
        .filter((i) => !i.code.startsWith('3.4'))
        .reduce((s, i) => s + i.totalHT, 0);
      const doInsurance = round2(baseWorksSoFar * 0.025);
      const taxAmenagement = round2(habArea * 38 + 1800);
      addItem(
        '3.4c',
        'finitions_annexes',
        lot3,
        'Assurances & Taxes',
        "Assurance Dommages-Ouvrage (~2.5%), Taxe d'aménagement & Frais dossier permis",
        'forfait',
        1,
        doInsurance + taxAmenagement,
        0,
        "Garantie décennale obligatoire + taxe d'aménagement + dépôt PC/RE2020"
      );
    }
  }

  // Subtotals by lot
  const lotIds: { id: BoqLotId; label: string }[] = [
    { id: 'gros_oeuvre', label: 'Gros Œuvre' },
    { id: 'second_oeuvre', label: 'Second Œuvre' },
    { id: 'finitions_annexes', label: 'Finitions & Frais Annexes' },
  ];

  const adminCodes = new Set(['3.4a', '3.4b', '3.4c']);
  const worksTotalHT = round2(
    items.filter((i) => !adminCodes.has(i.code)).reduce((s, i) => s + i.totalHT, 0)
  );
  const adminTotalHT = round2(
    items.filter((i) => adminCodes.has(i.code)).reduce((s, i) => s + i.totalHT, 0)
  );

  const preContingencyHT = round2(worksTotalHT + adminTotalHT);
  const contingencyHT = round2(preContingencyHT * specs.contingencyRate);

  if (preContingencyHT > 0) {
    addItem(
      '3.5',
      'finitions_annexes',
      'Finitions & Frais Annexes',
      'Provision Imprévus',
      `Provision Imprévus & Aléas de chantier (${Math.round(specs.contingencyRate * 100)}%)`,
      'forfait',
      1,
      contingencyHT,
      0,
      'Marge de sécurité budgétaire recommandée pour aléas terrain et hausses matériaux'
    );
  }

  const grandTotalHT = round2(preContingencyHT + contingencyHT);
  const grandTotalTTC = round2(grandTotalHT * (1 + tva));

  const lots = lotIds.map((l) => {
    const lotItems = items.filter((i) => i.lotId === l.id);
    const totalHT = round2(lotItems.reduce((s, i) => s + i.totalHT, 0));
    const totalTTC = round2(lotItems.reduce((s, i) => s + i.totalTTC, 0));
    const laborHours = round2(lotItems.reduce((s, i) => s + i.laborHours, 0));
    return {
      id: l.id,
      label: l.label,
      totalHT,
      totalTTC,
      shareOfWorksPercent: grandTotalHT > 0 ? round2((totalHT / grandTotalHT) * 100) : 0,
      costPerSqmHT: habArea > 0 ? round2(totalHT / habArea) : 0,
      laborHours,
    };
  });

  const totalLaborHours = round2(items.reduce((s, i) => s + i.laborHours, 0));

  return {
    items,
    lots,
    worksTotalHT,
    adminTotalHT,
    contingencyHT,
    grandTotalHT,
    grandTotalTTC,
    costPerHabitableSqmHT: habArea > 0 ? round2(grandTotalHT / habArea) : 0,
    costPerHabitableSqmTTC: habArea > 0 ? round2(grandTotalTTC / habArea) : 0,
    totalLaborHours,
    grossWorksPerSqmHT: lots[0].costPerSqmHT,
    secondOeuvrePerSqmHT: lots[1].costPerSqmHT,
  };
}
