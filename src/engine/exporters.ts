import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import type {
  BoqSummary,
  Opening,
  PlanGeometryMetrics,
  ProjectSpecs,
  RoomBlock,
} from '../types/plan';
import { ROOM_CATALOG_MAP } from '../data/presets';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'projet_batiplan'
  );
}

function formatEur(n: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(n);
}

/**
 * Generates a high-resolution, scaled 2D blueprint PNG offscreen
 * so PDF export always includes an up-to-date architectural 2D plan.
 */
export function renderScaled2DPlanToDataUrl(
  rooms: RoomBlock[],
  openings: Opening[],
  metrics: PlanGeometryMetrics,
  specs: ProjectSpecs
): string {
  const canvas = document.createElement('canvas');
  const W = 1400;
  const H = 920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Blueprint header band
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`PLAN ARCHITECTURAL 2D — ${specs.projectName.toUpperCase()}`, 32, 40);
  ctx.font = '14px monospace';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(
    `SHAB: ${metrics.habitableArea.toFixed(1)} m² | Vitrage: ${metrics.totalGlazedArea.toFixed(1)} m² | Emprise: ${metrics.totalFootprintArea.toFixed(1)} m²`,
    W - 560,
    40
  );

  if (rooms.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '18px sans-serif';
    ctx.fillText('Aucune pièce définie sur le plan.', 60, 140);
    return canvas.toDataURL('image/png');
  }

  const bb = metrics.boundingBox;
  const padPx = 110;
  const availW = W - padPx * 2;
  const availH = H - 64 - padPx * 2;
  const pxPerMeter = Math.min(availW / Math.max(4, bb.width), availH / Math.max(4, bb.depth));
  const originX = (W - bb.width * pxPerMeter) / 2 - bb.minX * pxPerMeter;
  const originY = 64 + (H - 64 - bb.depth * pxPerMeter) / 2 - bb.minY * pxPerMeter;

  // Light 1m architectural grid
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let gx = Math.floor(bb.minX) - 2; gx <= Math.ceil(bb.maxX) + 2; gx++) {
    const px = originX + gx * pxPerMeter;
    ctx.beginPath();
    ctx.moveTo(px, 64);
    ctx.lineTo(px, H);
    ctx.stroke();
  }
  for (let gy = Math.floor(bb.minY) - 2; gy <= Math.ceil(bb.maxY) + 2; gy++) {
    const py = originY + gy * pxPerMeter;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(W, py);
    ctx.stroke();
  }

  // Rooms fill
  for (const r of rooms) {
    const rx = originX + r.x * pxPerMeter;
    const ry = originY + r.y * pxPerMeter;
    const rw = r.width * pxPerMeter;
    const rd = r.depth * pxPerMeter;
    const cat = ROOM_CATALOG_MAP[r.type];
    ctx.fillStyle = cat ? cat.fillHex : '#F8FAFC';
    ctx.fillRect(rx, ry, rw, rd);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, ry, rw, rd);
  }

  // Walls (exterior thick vs interior partition)
  for (const seg of metrics.wallSegments) {
    ctx.beginPath();
    ctx.moveTo(originX + seg.x1 * pxPerMeter, originY + seg.y1 * pxPerMeter);
    ctx.lineTo(originX + seg.x2 * pxPerMeter, originY + seg.y2 * pxPerMeter);
    ctx.strokeStyle = seg.isExterior ? '#0F172A' : '#475569';
    ctx.lineWidth = seg.isExterior ? 7 : 3.5;
    ctx.lineCap = 'square';
    ctx.stroke();
  }

  // Openings
  for (const op of openings) {
    const room = rooms.find((r) => r.id === op.roomId);
    if (!room) continue;
    let cx = originX + room.x * pxPerMeter;
    let cy = originY + room.y * pxPerMeter;
    const lenPx = op.width * pxPerMeter;
    const offPx = op.offset * pxPerMeter;

    ctx.save();
    if (op.edge === 'top') {
      cx += offPx;
    } else if (op.edge === 'bottom') {
      cx += offPx;
      cy += room.depth * pxPerMeter;
    } else if (op.edge === 'left') {
      cy += offPx;
    } else {
      cx += room.width * pxPerMeter;
      cy += offPx;
    }

    const isHoriz = op.edge === 'top' || op.edge === 'bottom';
    ctx.fillStyle = '#FFFFFF';
    if (isHoriz) {
      ctx.fillRect(cx, cy - 5, lenPx, 10);
      ctx.strokeStyle = op.kind === 'bay_window' || op.kind === 'window' ? '#2563EB' : '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx, cy - 4, lenPx, 8);
    } else {
      ctx.fillRect(cx - 5, cy, 10, lenPx);
      ctx.strokeStyle = op.kind === 'bay_window' || op.kind === 'window' ? '#2563EB' : '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - 4, cy, 8, lenPx);
    }
    ctx.restore();
  }

  // Room labels
  for (const r of rooms) {
    const cx = originX + (r.x + r.width / 2) * pxPerMeter;
    const cy = originY + (r.y + r.depth / 2) * pxPerMeter;
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(r.name, cx, cy - 6);
    ctx.fillStyle = '#475569';
    ctx.font = '12px monospace';
    ctx.fillText(`${(r.width * r.depth).toFixed(1)} m² (${r.width.toFixed(2)}×${r.depth.toFixed(2)}m)`, cx, cy + 14);
  }

  // Overall dimension bars
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#2563EB';
  ctx.fillStyle = '#2563EB';
  ctx.lineWidth = 1.5;
  const topDimY = originY + bb.minY * pxPerMeter - 28;
  const leftX = originX + bb.minX * pxPerMeter;
  const rightX = originX + bb.maxX * pxPerMeter;
  ctx.beginPath();
  ctx.moveTo(leftX, topDimY);
  ctx.lineTo(rightX, topDimY);
  ctx.stroke();
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`${bb.width.toFixed(2)} m`, (leftX + rightX) / 2, topDimY - 8);

  // Scale bar (bottom left)
  const scaleLen = 2 * pxPerMeter;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(40, H - 38, scaleLen, 6);
  ctx.textAlign = 'left';
  ctx.font = '12px monospace';
  ctx.fillText('Échelle : 2,00 m', 40, H - 46);

  return canvas.toDataURL('image/png');
}

export async function exportBOQToExcel(
  rooms: RoomBlock[],
  metrics: PlanGeometryMetrics,
  boq: BoqSummary,
  specs: ProjectSpecs
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BâtiPlan';
  wb.created = new Date();

  const euroFmt = '#,##0.00 "€"';
  const numFmt = '#,##0.00';

  // =========================================================================
  // ONGLET 1 : SYNTHÈSE BUDGÉTAIRE
  // =========================================================================
  const wsSum = wb.addWorksheet('Synthèse Budgétaire');
  wsSum.columns = [
    { width: 34 },
    { width: 22 },
    { width: 22 },
    { width: 18 },
    { width: 18 },
  ];

  wsSum.getCell('A1').value = `DEVIS QUANTITATIF ESTIMATIF (BOQ) — ${specs.projectName}`;
  wsSum.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FF0F172A' } };

  wsSum.getCell('A3').value = 'Paramètres du projet';
  wsSum.getCell('A3').font = { bold: true, size: 11 };
  wsSum.getCell('A4').value = 'Surface Habitable (SHAB m²)';
  wsSum.getCell('B4').value = metrics.habitableArea;
  wsSum.getCell('B4').numFmt = numFmt;

  wsSum.getCell('A5').value = 'Taux de TVA applicable';
  wsSum.getCell('B5').value = specs.tvaRate;
  wsSum.getCell('B5').numFmt = '0.0%';

  wsSum.getCell('A6').value = 'Marge Imprévus (%)';
  wsSum.getCell('B6').value = specs.contingencyRate;
  wsSum.getCell('B6').numFmt = '0.0%';

  wsSum.getCell('A7').value = 'Taux horaire Main-d’œuvre HT';
  wsSum.getCell('B7').value = 52;
  wsSum.getCell('B7').numFmt = euroFmt;

  const headerRow = wsSum.getRow(9);
  headerRow.values = ['Lot Structurel', 'Total HT (€)', 'Total TTC (€)', 'Part du Budget', 'Coût / m² HT'];
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  const lotNames = ['Gros Œuvre', 'Second Œuvre', 'Finitions & Frais Annexes'];
  lotNames.forEach((lotName, idx) => {
    const r = 10 + idx;
    wsSum.getCell(`A${r}`).value = lotName;
    wsSum.getCell(`B${r}`).value = {
      formula: `SUMIF('Détail BOQ'!$B$5:$B$${4 + boq.items.length}, "${lotName}", 'Détail BOQ'!$K$5:$K$${4 + boq.items.length})`,
    };
    wsSum.getCell(`C${r}`).value = { formula: `B${r}*(1+$B$5)` };
    wsSum.getCell(`D${r}`).value = { formula: `IF($B$13>0, B${r}/$B$13, 0)` };
    wsSum.getCell(`E${r}`).value = { formula: `IF($B$4>0, B${r}/$B$4, 0)` };

    wsSum.getCell(`B${r}`).numFmt = euroFmt;
    wsSum.getCell(`C${r}`).numFmt = euroFmt;
    wsSum.getCell(`D${r}`).numFmt = '0.0%';
    wsSum.getCell(`E${r}`).numFmt = euroFmt;
  });

  wsSum.getCell('A13').value = 'TOTAL GÉNÉRAL PROJET';
  wsSum.getCell('A13').font = { bold: true };
  wsSum.getCell('B13').value = { formula: 'SUM(B10:B12)' };
  wsSum.getCell('C13').value = { formula: 'SUM(C10:C12)' };
  wsSum.getCell('D13').value = { formula: 'SUM(D10:D12)' };
  wsSum.getCell('E13').value = { formula: 'IF(B4>0, B13/B4, 0)' };
  ['B13', 'C13', 'E13'].forEach((ref) => {
    wsSum.getCell(ref).font = { bold: true };
    wsSum.getCell(ref).numFmt = euroFmt;
  });
  wsSum.getCell('D13').font = { bold: true };
  wsSum.getCell('D13').numFmt = '0.0%';

  // =========================================================================
  // ONGLET 2 : DÉTAIL BOQ PAR LOTS (AVEC FORMULES DYNAMIQUES)
  // =========================================================================
  const wsBoq = wb.addWorksheet('Détail BOQ');
  wsBoq.columns = [
    { width: 9 },
    { width: 24 },
    { width: 20 },
    { width: 44 },
    { width: 10 },
    { width: 12 },
    { width: 15 },
    { width: 13 },
    { width: 13 },
    { width: 17 },
    { width: 17 },
    { width: 17 },
    { width: 17 },
  ];

  wsBoq.getCell('A1').value = 'BORDEREAU DES PRIX & QUANTITATIFS (FORMULES ACTIVES)';
  wsBoq.getCell('A1').font = { bold: true, size: 13 };
  wsBoq.getCell('A2').value = 'Modifiez les quantités (col. F) ou prix unitaires (col. G) : les totaux HT/TTC et la synthèse se recalculent automatiquement.';

  const boqHead = wsBoq.getRow(4);
  boqHead.values = [
    'Code',
    'Lot',
    'Corps d’état',
    'Désignation de l’ouvrage',
    'Unité',
    'Quantité',
    'PU Matériaux',
    'Heures MO',
    'Taux MO/h',
    'Total Matériaux',
    'Total HT',
    'Total TTC',
    'Total MO',
  ];
  boqHead.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  boqHead.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  });

  boq.items.forEach((item, index) => {
    const rowNum = 5 + index;
    const row = wsBoq.getRow(rowNum);
    row.values = [
      item.code,
      item.lotLabel,
      item.trade,
      item.designation,
      item.unit,
      item.quantity,
      item.unitMaterialCost,
      item.laborHours,
      item.hourlyRate,
      { formula: `F${rowNum}*G${rowNum}` },
      { formula: `J${rowNum}+M${rowNum}` },
      { formula: `K${rowNum}*(1+'Synthèse Budgétaire'!$B$5)` },
      { formula: `H${rowNum}*I${rowNum}` },
    ];
    row.getCell(6).numFmt = numFmt;
    row.getCell(7).numFmt = euroFmt;
    row.getCell(8).numFmt = numFmt;
    row.getCell(9).numFmt = euroFmt;
    row.getCell(10).numFmt = euroFmt;
    row.getCell(11).numFmt = euroFmt;
    row.getCell(12).numFmt = euroFmt;
    row.getCell(13).numFmt = euroFmt;
  });

  const totRowNum = 5 + boq.items.length;
  const totRow = wsBoq.getRow(totRowNum);
  totRow.getCell(4).value = 'TOTAL GÉNÉRAL BOQ';
  totRow.getCell(8).value = { formula: `SUM(H5:H${totRowNum - 1})` };
  totRow.getCell(10).value = { formula: `SUM(J5:J${totRowNum - 1})` };
  totRow.getCell(11).value = { formula: `SUM(K5:K${totRowNum - 1})` };
  totRow.getCell(12).value = { formula: `SUM(L5:L${totRowNum - 1})` };
  totRow.getCell(13).value = { formula: `SUM(M5:M${totRowNum - 1})` };
  totRow.font = { bold: true };
  [10, 11, 12, 13].forEach((c) => {
    totRow.getCell(c).numFmt = euroFmt;
  });
  totRow.getCell(8).numFmt = numFmt;

  // =========================================================================
  // ONGLET 3 : SURFACES & THERMIQUE PAR PIÈCE
  // =========================================================================
  const wsRooms = wb.addWorksheet('Pièces & Thermique');
  wsRooms.columns = [
    { width: 24 },
    { width: 14 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
    { width: 15 },
    { width: 15 },
    { width: 14 },
    { width: 14 },
  ];
  const rHead = wsRooms.getRow(1);
  rHead.values = [
    'Pièce',
    'Orientation',
    'Surface (m²)',
    'Périmètre (ml)',
    'Plinthes (ml)',
    'Murs Nets (m²)',
    'Vitrage (m²)',
    'Chauffage (W)',
    'Chauffage (BTU/h)',
  ];
  rHead.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  rHead.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  });

  metrics.roomMetrics.forEach((rm, idx) => {
    const r = rooms[idx];
    const row = wsRooms.getRow(2 + idx);
    row.values = [
      rm.name,
      r ? r.orientation : 'S',
      rm.area,
      rm.perimeter,
      rm.skirtingLength,
      rm.netPaintableWallArea,
      rm.glazedArea,
      rm.heatingWatts,
      rm.heatingBtu,
    ];
    [3, 4, 5, 6, 7].forEach((c) => {
      row.getCell(c).numFmt = numFmt;
    });
  });

  // =========================================================================
  // ONGLET 4 : LISTE DES FOURNITURES & HEURES MO
  // =========================================================================
  const wsMat = wb.addWorksheet('Fournitures & Main d’Œuvre');
  wsMat.columns = [{ width: 10 }, { width: 24 }, { width: 58 }, { width: 16 }];
  const mHead = wsMat.getRow(1);
  mHead.values = ['Code', 'Corps d’état', 'Fournitures & Matériaux estimés', 'Heures MO (h)'];
  mHead.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  mHead.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });
  boq.items.forEach((item, idx) => {
    const row = wsMat.getRow(2 + idx);
    row.values = [item.code, item.trade, item.materialsNote, item.laborHours];
    row.getCell(4).numFmt = numFmt;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `Devis_BOQ_${slugify(specs.projectName)}.xlsx`);
}

export function exportDesignDossierPDF(
  metrics: PlanGeometryMetrics,
  boq: BoqSummary,
  specs: ProjectSpecs,
  plan2DDataUrl: string,
  render3DDataUrl: string | null
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Page 1: Cover & Synthèse
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text('DOSSIER DE CONCEPTION & CHIFFRAGE (BOQ)', 16, 18);
  doc.setFontSize(11);
  doc.text(`${specs.projectName} · Généré par BâtiPlan`, 16, 28);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.text('Synthèse Technique & Conformité RE2020', 16, 52);

  doc.setFontSize(10);
  const kpis = [
    `Surface Habitable (SHAB) : ${metrics.habitableArea.toFixed(1)} m²`,
    `Emprise au sol totale : ${metrics.totalFootprintArea.toFixed(1)} m²`,
    `Périmètre extérieur : ${metrics.exteriorPerimeter.toFixed(1)} ml`,
    `Cloisons intérieures : ${metrics.interiorPartitionLength.toFixed(1)} ml`,
    `Surface vitrée : ${metrics.totalGlazedArea.toFixed(1)} m² (${(metrics.glazingRatio * 100).toFixed(1)}% vs 16.7% RE2020)`,
    `Statut RE2020 : ${metrics.isRe2020Compliant ? 'CONFORME' : `ALERTE (-${metrics.glazingDeficitArea.toFixed(1)} m²)`}`,
    `Dimensionnement Thermique : ${(metrics.totalHeatingWatts / 1000).toFixed(1)} kW (${metrics.totalHeatingBtu.toLocaleString('fr-FR')} BTU/h)`,
    `Déductions ouvertures sur murs : -${metrics.totalDeductedOpeningsArea.toFixed(1)} m²`,
  ];
  kpis.forEach((line, i) => {
    doc.text(line, 16, 62 + i * 7);
  });

  doc.setFontSize(13);
  doc.text('Synthèse Budgétaire (TTC)', 155, 52);
  doc.setFontSize(10);
  boq.lots.forEach((lot, i) => {
    doc.text(
      `${lot.label} : ${formatEur(lot.totalTTC)} TTC (${lot.shareOfWorksPercent.toFixed(1)}%)`,
      155,
      62 + i * 8
    );
  });
  doc.setFontSize(14);
  doc.setTextColor(37, 99, 235);
  doc.text(`TOTAL PROJET TTC : ${formatEur(boq.grandTotalTTC)}`, 155, 96);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Soit ${formatEur(boq.costPerHabitableSqmTTC)} TTC / m² habitable · ${Math.round(boq.totalLaborHours)} h de main-d’œuvre`,
    155,
    104
  );

  // Room schedule table on Page 1
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text('Tableau des Pièces & Besoins Thermiques', 16, 128);
  doc.setFontSize(9);
  let y = 136;
  doc.text('Pièce', 16, y);
  doc.text('Surface', 82, y);
  doc.text('Plinthes', 112, y);
  doc.text('Murs nets', 142, y);
  doc.text('Vitrage', 174, y);
  doc.text('Puissance (W / BTU)', 204, y);
  doc.line(16, y + 2, pageW - 16, y + 2);
  y += 7;
  metrics.roomMetrics.slice(0, 10).forEach((rm) => {
    doc.text(rm.name.slice(0, 28), 16, y);
    doc.text(`${rm.area.toFixed(1)} m²`, 82, y);
    doc.text(`${rm.skirtingLength.toFixed(1)} ml`, 112, y);
    doc.text(`${rm.netPaintableWallArea.toFixed(1)} m²`, 142, y);
    doc.text(`${rm.glazedArea.toFixed(1)} m²`, 174, y);
    doc.text(`${rm.heatingWatts} W / ${rm.heatingBtu.toLocaleString('fr-FR')} BTU`, 204, y);
    y += 6.5;
  });

  // Page 2: Plan 2D à l'échelle
  if (plan2DDataUrl) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Plan Architectural 2D Coté à l’Échelle', 16, 16);
    doc.addImage(plan2DDataUrl, 'PNG', 16, 22, pageW - 32, pageH - 36);
  }

  // Page 3: Rendu 3D WebGL
  if (render3DDataUrl) {
    doc.addPage();
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Visualisation Architecturale 3D Temps Réel', 16, 16);
    doc.addImage(render3DDataUrl, 'PNG', 16, 22, pageW - 32, pageH - 36);
  }

  // Page 4: Détail complet BOQ
  doc.addPage();
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Devis Quantitatif Estimatif (BOQ) Détaillé', 16, 16);

  let by = 26;
  doc.setFontSize(8.5);
  doc.text('Code', 16, by);
  doc.text('Désignation', 30, by);
  doc.text('Qté', 165, by);
  doc.text('Matériaux HT', 188, by);
  doc.text('MO (h)', 218, by);
  doc.text('Total HT', 238, by);
  doc.text('Total TTC', 262, by);
  doc.line(16, by + 2, pageW - 16, by + 2);
  by += 7;

  boq.items.forEach((item) => {
    if (by > pageH - 18) {
      doc.addPage();
      by = 20;
    }
    doc.text(item.code, 16, by);
    doc.text(item.designation.slice(0, 68), 30, by);
    doc.text(`${item.quantity.toFixed(1)} ${item.unit}`, 165, by);
    doc.text(formatEur(item.materialTotal), 188, by);
    doc.text(`${item.laborHours.toFixed(0)}h`, 218, by);
    doc.text(formatEur(item.totalHT), 238, by);
    doc.text(formatEur(item.totalTTC), 262, by);
    by += 6.5;
  });

  doc.save(`Dossier_Conception_${slugify(specs.projectName)}.pdf`);
}
