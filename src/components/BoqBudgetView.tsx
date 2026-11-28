import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Search } from 'lucide-react';
import type {
  BoqLotId,
  BoqSummary,
  HeatingType,
  PlanGeometryMetrics,
  ProjectSpecs,
  QualityTier,
  RoofType,
  StructureMaterial,
  VmcType,
} from '../types/plan';

interface BoqBudgetViewProps {
  metrics: PlanGeometryMetrics;
  boq: BoqSummary;
  specs: ProjectSpecs;
  onChangeSpecs: (patch: Partial<ProjectSpecs>) => void;
  onExportExcel: () => Promise<void>;
}

function formatEur(val: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);
}

export const BoqBudgetView: React.FC<BoqBudgetViewProps> = ({
  metrics,
  boq,
  specs,
  onChangeSpecs,
  onExportExcel,
}) => {
  const [lotFilter, setLotFilter] = useState<'all' | BoqLotId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return boq.items.filter((item) => {
      if (lotFilter !== 'all' && item.lotId !== lotFilter) return false;
      if (!q) return true;
      return (
        item.designation.toLowerCase().includes(q) ||
        item.trade.toLowerCase().includes(q) ||
        item.materialsNote.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [boq.items, lotFilter, searchQuery]);

  const handleExcelClick = async () => {
    setIsExporting(true);
    try {
      await onExportExcel();
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-Column Structural KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Budget Global Estimé (TTC)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {formatEur(boq.grandTotalTTC)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatEur(boq.grandTotalHT)} HT · TVA {Math.round(specs.tvaRate * 100)}%
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Coût au m² habitable</div>
          <div className="mt-1.5 text-2xl font-bold font-mono text-blue-600 tabular-nums">
            {formatEur(boq.costPerHabitableSqmTTC)} / m²
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Gros Œuvre {formatEur(boq.grossWorksPerSqmHT)} · Second Œuvre {formatEur(boq.secondOeuvrePerSqmHT)} HT/m²
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Répartition Structurelle</div>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded bg-slate-100">
            <div
              className="bg-slate-900"
              style={{ width: `${boq.lots[0]?.shareOfWorksPercent || 0}%` }}
              title="Gros Œuvre"
            />
            <div
              className="bg-blue-600"
              style={{ width: `${boq.lots[1]?.shareOfWorksPercent || 0}%` }}
              title="Second Œuvre"
            />
            <div
              className="bg-amber-500"
              style={{ width: `${boq.lots[2]?.shareOfWorksPercent || 0}%` }}
              title="Finitions & Annexes"
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
            <span>Gros {boq.lots[0]?.shareOfWorksPercent.toFixed(0)}%</span>
            <span>Second {boq.lots[1]?.shareOfWorksPercent.toFixed(0)}%</span>
            <span>Finitions {boq.lots[2]?.shareOfWorksPercent.toFixed(0)}%</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Main-d’Œuvre & Imprévus</div>
          <div className="mt-1.5 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {Math.round(boq.totalLaborHours).toLocaleString('fr-FR')} h
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Provision imprévus {Math.round(specs.contingencyRate * 100)}% : {formatEur(boq.contingencyHT)} HT
          </div>
        </div>
      </div>

      {/* Technical Presets & Administrative Options */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Paramètres constructifs & niveaux de gamme
            </h2>
            <p className="text-xs text-slate-500">
              Chaque choix recalcule instantanément les quantités de matériaux, heures de pose et postes annexes.
            </p>
          </div>
          <button
            type="button"
            disabled={isExporting || boq.items.length === 0}
            onClick={handleExcelClick}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {isExporting ? 'Génération Excel...' : 'Exporter le BOQ Excel (.xlsx)'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Niveau de gamme
            </label>
            <select
              value={specs.qualityTier}
              onChange={(e) =>
                onChangeSpecs({ qualityTier: e.target.value as QualityTier })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white text-slate-900"
            >
              <option value="economique">Économique / Kit</option>
              <option value="standard">Standard (Recommandé)</option>
              <option value="haut_de_gamme">Haut de Gamme / Sur-Mesure</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Murs porteurs
            </label>
            <select
              value={specs.structureMaterial}
              onChange={(e) =>
                onChangeSpecs({
                  structureMaterial: e.target.value as StructureMaterial,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white text-slate-900"
            >
              <option value="parpaing">Parpaing + ITI</option>
              <option value="brique_monomur">Brique Monomur</option>
              <option value="ossature_bois">Ossature Bois</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Charpente & Couverture
            </label>
            <select
              value={specs.roofType}
              onChange={(e) =>
                onChangeSpecs({ roofType: e.target.value as RoofType })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white text-slate-900"
            >
              <option value="tuiles_2pans">Tuiles terre cuite (2 pans)</option>
              <option value="toit_plat_epdm">Toit plat étanchéité EPDM</option>
              <option value="ardoise">Ardoises naturelles</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Chauffage & Ventilation
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={specs.heatingType}
                onChange={(e) =>
                  onChangeSpecs({ heatingType: e.target.value as HeatingType })
                }
                className="w-full px-2 py-2 border border-slate-200 rounded-md bg-white text-slate-900"
              >
                <option value="pac_air_eau">PAC Air/Eau</option>
                <option value="plancher_chauffant">Plancher chauf.</option>
                <option value="radiateurs_electriques">Radiateurs élec.</option>
              </select>
              <select
                value={specs.vmcType}
                onChange={(e) =>
                  onChangeSpecs({ vmcType: e.target.value as VmcType })
                }
                className="w-full px-2 py-2 border border-slate-200 rounded-md bg-white text-slate-900"
              >
                <option value="double_flux">VMC Double</option>
                <option value="simple_flux">VMC Simple</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Provision Imprévus ({Math.round(specs.contingencyRate * 100)}%) & TVA
            </label>
            <div className="flex items-center gap-3 pt-1">
              <input
                type="range"
                min="0.10"
                max="0.15"
                step="0.01"
                value={specs.contingencyRate}
                onChange={(e) =>
                  onChangeSpecs({ contingencyRate: Number(e.target.value) })
                }
                className="flex-1 accent-blue-600 cursor-pointer"
              />
              <select
                value={specs.tvaRate}
                onChange={(e) =>
                  onChangeSpecs({ tvaRate: Number(e.target.value) as 0.1 | 0.2 })
                }
                className="px-2 py-1 border border-slate-200 rounded bg-white font-mono text-xs"
              >
                <option value={0.2}>TVA 20%</option>
                <option value={0.1}>TVA 10%</option>
              </select>
            </div>
          </div>
        </div>

        {/* Administrative toggles */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={specs.includeG2Study}
              onChange={(e) => onChangeSpecs({ includeG2Study: e.target.checked })}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Étude géotechnique G2 (1 500–3 000 €)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={specs.includeViabilisation}
              onChange={(e) =>
                onChangeSpecs({ includeViabilisation: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Viabilisation & Raccordements (5 000–15 000 €)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={specs.includeDommagesOuvrage}
              onChange={(e) =>
                onChangeSpecs({ includeDommagesOuvrage: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Dommages-Ouvrage (2.5%) & Taxe d’aménagement</span>
          </label>
        </div>
      </div>

      {/* Itemized BOQ Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'Tous les lots' },
                { id: 'gros_oeuvre', label: 'Gros Œuvre' },
                { id: 'second_oeuvre', label: 'Second Œuvre' },
                { id: 'finitions_annexes', label: 'Finitions & Annexes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLotFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  lotFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer un corps d’état ou matériau..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
            />
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {metrics.totalFootprintArea === 0
              ? 'Ajoutez au moins une pièce dans l’éditeur 2D pour générer le devis BOQ.'
              : 'Aucun poste ne correspond à votre recherche.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Lot · Corps d’état</th>
                  <th className="py-2.5 px-4">Désignation & Fournitures</th>
                  <th className="py-2.5 px-4 text-right">Quantité</th>
                  <th className="py-2.5 px-4 text-right">Matériaux HT</th>
                  <th className="py-2.5 px-4 text-right">Main-d’Œuvre</th>
                  <th className="py-2.5 px-4 text-right">Total HT</th>
                  <th className="py-2.5 px-4 text-right">Total TTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 tabular-nums align-top">
                      {item.code}
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-medium text-slate-900">{item.lotLabel}</div>
                      <div className="text-[11px] text-slate-500">{item.trade}</div>
                    </td>
                    <td className="py-3 px-4 align-top max-w-md">
                      <div className="font-medium text-slate-900">{item.designation}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.materialsNote}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-800 tabular-nums align-top whitespace-nowrap">
                      {item.quantity.toFixed(1)} {item.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums align-top whitespace-nowrap">
                      {formatEur(item.materialTotal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums align-top whitespace-nowrap">
                      <div>{formatEur(item.laborTotal)}</div>
                      {item.laborHours > 0 && (
                        <div className="text-[11px] text-slate-400">
                          {item.laborHours.toFixed(0)} h
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums align-top whitespace-nowrap">
                      {formatEur(item.totalHT)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700 tabular-nums align-top whitespace-nowrap">
                      {formatEur(item.totalTTC)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
