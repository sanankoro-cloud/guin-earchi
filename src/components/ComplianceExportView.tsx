import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Sun,
  Thermometer,
} from 'lucide-react';
import type {
  BoqSummary,
  PlanGeometryMetrics,
  ProjectSpecs,
  RoomBlock,
} from '../types/plan';

interface ComplianceExportViewProps {
  rooms: RoomBlock[];
  metrics: PlanGeometryMetrics;
  boq: BoqSummary;
  specs: ProjectSpecs;
  onAddWindowQuickFix: () => void;
  onExportExcel: () => Promise<void>;
  onExportPdf: () => void;
  onExport2DPng: () => void;
}

export const ComplianceExportView: React.FC<ComplianceExportViewProps> = ({
  rooms,
  metrics,
  boq,
  specs,
  onAddWindowQuickFix,
  onExportExcel,
  onExportPdf,
  onExport2DPng,
}) => {
  const [exportingExcel, setExportingExcel] = useState(false);

  const glazingPct = (metrics.glazingRatio * 100).toFixed(1);
  const progressPct = Math.min(
    100,
    metrics.requiredRe2020GlazingArea > 0
      ? (metrics.totalGlazedArea / metrics.requiredRe2020GlazingArea) * 100
      : 100
  );

  const handleExcel = async () => {
    setExportingExcel(true);
    try {
      await onExportExcel();
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* RE2020 Compliance Card + Export Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Contrôle de Faisabilité Réglementaire RE2020
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Règle d’accès à l’éclairage naturel : la surface totale des baies vitrées doit être au moins égale à 1/6 (16,7%) de la surface habitable.
                </p>
              </div>
              {metrics.isRe2020Compliant ? (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  Conforme RE2020
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                  Alerte vitrage insuffisant
                </div>
              )}
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-slate-600">
                  Surface vitrée actuelle : <strong className="text-slate-900">{metrics.totalGlazedArea.toFixed(2)} m²</strong> ({glazingPct}%)
                </span>
                <span className="text-slate-600">
                  Seuil requis (1/6 SHAB) : <strong className="text-slate-900">{metrics.requiredRe2020GlazingArea.toFixed(2)} m²</strong>
                </span>
              </div>
              <div className="h-3 w-full bg-slate-100 rounded overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    metrics.isRe2020Compliant ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {!metrics.isRe2020Compliant && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-amber-900">
                  Il manque{' '}
                  <strong className="font-mono tabular-nums">
                    {metrics.glazingDeficitArea.toFixed(2)} m²
                  </strong>{' '}
                  de surface vitrée pour atteindre la conformité RE2020.
                </div>
                {rooms.length > 0 && (
                  <button
                    type="button"
                    onClick={onAddWindowQuickFix}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium rounded transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter une baie vitrée (2.4×2.15m)
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Murs bruts / Déduits</div>
              <div className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {metrics.grossExteriorWallArea.toFixed(1)} m² · -{metrics.totalDeductedOpeningsArea.toFixed(1)} m²
              </div>
            </div>
            <div>
              <div className="text-slate-500">Murs nets à enduire/peindre</div>
              <div className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {metrics.netPaintableWallArea.toFixed(1)} m²
              </div>
            </div>
            <div>
              <div className="text-slate-500">Besoin thermique global</div>
              <div className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {(metrics.totalHeatingWatts / 1000).toFixed(2)} kW · {metrics.totalHeatingBtu.toLocaleString('fr-FR')} BTU/h
              </div>
            </div>
          </div>
        </div>

        {/* Multi-Format Export Center */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Centre d’Exportations Multi-Formats
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Téléchargez votre dossier technique complet prêt pour les artisans, banques ou dépôt de permis.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={exportingExcel || boq.items.length === 0}
              onClick={handleExcel}
              className="w-full flex items-center justify-between px-4 py-3 border border-slate-200 rounded-md hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors text-left disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Classeur Excel BOQ (.xlsx)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    4 onglets avec formules actives, fournitures & heures MO
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              disabled={rooms.length === 0}
              onClick={onExportPdf}
              className="w-full flex items-center justify-between px-4 py-3 border border-slate-200 rounded-md hover:border-blue-500 hover:bg-blue-50/40 transition-colors text-left disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Dossier de Conception PDF (.pdf)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Plan 2D à l’échelle, rendu 3D, tableau thermique & devis
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              disabled={rooms.length === 0}
              onClick={onExport2DPng}
              className="w-full flex items-center justify-between px-4 py-3 border border-slate-200 rounded-md hover:border-slate-400 hover:bg-slate-50 transition-colors text-left disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <Sun className="w-5 h-5 text-slate-700 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Plan 2D Coté Haute Définition (.png)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Image 1400×920 px à l’échelle avec cartouche technique
                  </div>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Room-by-Room Geometric & Thermal BTU Sizing Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Métrés détaillés & Dimensionnement Thermique par pièce ({specs.projectName})
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {metrics.roomMetrics.length} pièces analysées
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Pièce</th>
                <th className="py-2.5 px-4 text-right">Surface sol</th>
                <th className="py-2.5 px-4 text-right">Plinthes</th>
                <th className="py-2.5 px-4 text-right">Murs bruts</th>
                <th className="py-2.5 px-4 text-right">Déductions</th>
                <th className="py-2.5 px-4 text-right">Murs nets</th>
                <th className="py-2.5 px-4 text-right">Vitrage</th>
                <th className="py-2.5 px-4 text-right">Puissance (W)</th>
                <th className="py-2.5 px-4 text-right">BTU/h</th>
                <th className="py-2.5 px-4 text-right">Prises / Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {metrics.roomMetrics.map((rm) => (
                <tr key={rm.roomId} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{rm.name}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {rm.area.toFixed(2)} m²
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {rm.skirtingLength.toFixed(2)} ml
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {rm.grossWallArea.toFixed(1)} m²
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                    -{rm.deductedOpeningsArea.toFixed(1)} m²
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {rm.netPaintableWallArea.toFixed(1)} m²
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {rm.glazedArea.toFixed(2)} m²
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {rm.heatingWatts} W
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {rm.heatingBtu.toLocaleString('fr-FR')}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {rm.socketsCount} / {rm.lightPointsCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
