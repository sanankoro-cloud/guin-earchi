import { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileDown } from 'lucide-react';
import { DEFAULT_SPECS, PLAN_TEMPLATES } from './data/presets';
import { computePlanMetrics } from './engine/geometry';
import { computeBoq } from './engine/boq';
import {
  exportBOQToExcel,
  exportDesignDossierPDF,
  renderScaled2DPlanToDataUrl,
} from './engine/exporters';
import { FloorPlan2DEditor } from './components/FloorPlan2DEditor';
import { FloorPlan3DViewer } from './components/FloorPlan3DViewer';
import { SketchScannerView } from './components/SketchScannerModal';
import { BoqBudgetView } from './components/BoqBudgetView';
import { ComplianceExportView } from './components/ComplianceExportView';
import type { Opening, ProjectSpecs, QualityTier, RoomBlock } from './types/plan';

type WorkspaceTab = 'plan2d' | 'view3d' | 'scanner' | 'boq' | 'compliance';

function formatEur(val: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);
}

export default function App() {
  const initialTemplate = PLAN_TEMPLATES[0];
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('plan2d');
  const [rooms, setRooms] = useState<RoomBlock[]>(initialTemplate.rooms);
  const [openings, setOpenings] = useState<Opening[]>(initialTemplate.openings);
  const [specs, setSpecs] = useState<ProjectSpecs>({
    ...DEFAULT_SPECS,
    ...initialTemplate.specsPatch,
  });

  const last3DSnapshotRef = useRef<string | null>(null);
  const capture3DRef = useRef<(() => string | null) | null>(null);

  const metrics = useMemo(
    () => computePlanMetrics(rooms, openings, specs),
    [rooms, openings, specs]
  );

  const boq = useMemo(
    () => computeBoq(rooms, openings, metrics, specs),
    [rooms, openings, metrics, specs]
  );

  const handleUpdateSpecs = useCallback((patch: Partial<ProjectSpecs>) => {
    setSpecs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleLoadTemplate = useCallback((templateId: string) => {
    const tpl = PLAN_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setRooms(tpl.rooms);
    setOpenings(tpl.openings);
    setSpecs((prev) => ({ ...prev, ...tpl.specsPatch }));
  }, []);

  const handleApplyScannedPlan = useCallback(
    (projectName: string, newRooms: RoomBlock[], newOpenings: Opening[]) => {
      setRooms(newRooms);
      setOpenings(newOpenings);
      setSpecs((prev) => ({ ...prev, projectName }));
      setActiveTab('plan2d');
    },
    []
  );

  const handleQuickFixRe2020 = useCallback(() => {
    const targetRoom =
      rooms.find((r) => r.type === 'living') ??
      rooms.find((r) => r.type !== 'garage' && r.type !== 'terrace');
    if (!targetRoom) return;
    const width = Math.min(2.4, Math.max(1.2, targetRoom.width - 0.4));
    const offset = Math.max(0.2, Math.round(((targetRoom.width - width) / 2) * 10) / 10);
    const newOp: Opening = {
      id: `op-re2020-${Date.now()}`,
      roomId: targetRoom.id,
      edge: 'top',
      offset,
      kind: 'bay_window',
      width,
      height: 2.15,
      sillHeight: 0,
    };
    setOpenings((prev) => [...prev, newOp]);
  }, [rooms]);

  const handleExportExcel = useCallback(async () => {
    await exportBOQToExcel(rooms, metrics, boq, specs);
  }, [rooms, metrics, boq, specs]);

  const handleExportPdf = useCallback(() => {
    const plan2DUrl = renderScaled2DPlanToDataUrl(rooms, openings, metrics, specs);
    if (capture3DRef.current) {
      const snap = capture3DRef.current();
      if (snap) last3DSnapshotRef.current = snap;
    }
    exportDesignDossierPDF(
      metrics,
      boq,
      specs,
      plan2DUrl,
      last3DSnapshotRef.current
    );
  }, [rooms, openings, metrics, boq, specs]);

  const handleExport2DPng = useCallback(() => {
    const url = renderScaled2DPlanToDataUrl(rooms, openings, metrics, specs);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `Plan_2D_${specs.projectName.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [rooms, openings, metrics, specs]);

  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'plan2d', label: 'Plan 2D' },
    { id: 'view3d', label: 'Vue 3D' },
    { id: 'scanner', label: 'Scanner IA' },
    { id: 'boq', label: 'Devis BOQ' },
    { id: 'compliance', label: 'Conformité & Export' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('plan2d');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
        >
          BâtiPlan
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-600 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA button */}
        <div className="shrink-0">
          <button
            type="button"
            disabled={rooms.length === 0}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            Exporter le dossier
          </button>
        </div>
      </header>

      {/* Live Real-Time Project Summary & Quick Tier Bar (Below Header) */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Unboxed clean metadata with typographic separators */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{specs.projectName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.habitableArea.toFixed(1)} m² hab.
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatEur(boq.grandTotalTTC)} TTC
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-blue-700">
              {formatEur(boq.costPerHabitableSqmTTC)} / m²
            </span>
            <span aria-hidden="true">·</span>
            {metrics.isRe2020Compliant ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                RE2020 Conforme ({(metrics.glazingRatio * 100).toFixed(1)}% vitré)
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('compliance')}
                className="inline-flex items-center gap-1 text-amber-700 font-medium hover:underline"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                RE2020 : -{metrics.glazingDeficitArea.toFixed(1)} m² vitrés requis
              </button>
            )}
          </div>

          {/* Quick Gamme Selector */}
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                { id: 'economique', label: 'Économique' },
                { id: 'standard', label: 'Standard' },
                { id: 'haut_de_gamme', label: 'Haut de Gamme' },
              ] as { id: QualityTier; label: string }[]
            ).map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => handleUpdateSpecs({ qualityTier: tier.id })}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  specs.qualityTier === tier.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Workspace Viewport */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 sm:p-6">
        {activeTab === 'plan2d' && (
          <FloorPlan2DEditor
            rooms={rooms}
            openings={openings}
            metrics={metrics}
            onChangeRooms={setRooms}
            onChangeOpenings={setOpenings}
            onLoadTemplate={handleLoadTemplate}
          />
        )}

        {activeTab === 'view3d' && (
          <FloorPlan3DViewer
            rooms={rooms}
            openings={openings}
            metrics={metrics}
            specs={specs}
            captureRef={capture3DRef}
            onCaptureSnapshot={(url) => {
              last3DSnapshotRef.current = url;
            }}
          />
        )}

        {activeTab === 'scanner' && (
          <SketchScannerView onApplyScannedPlan={handleApplyScannedPlan} />
        )}

        {activeTab === 'boq' && (
          <BoqBudgetView
            metrics={metrics}
            boq={boq}
            specs={specs}
            onChangeSpecs={handleUpdateSpecs}
            onExportExcel={handleExportExcel}
          />
        )}

        {activeTab === 'compliance' && (
          <ComplianceExportView
            rooms={rooms}
            metrics={metrics}
            boq={boq}
            specs={specs}
            onAddWindowQuickFix={handleQuickFixRe2020}
            onExportExcel={handleExportExcel}
            onExportPdf={handleExportPdf}
            onExport2DPng={handleExport2DPng}
          />
        )}
      </main>
    </div>
  );
}
