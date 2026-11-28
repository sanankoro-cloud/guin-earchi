import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Loader2,
  Ruler,
  ScanLine,
  Upload,
} from 'lucide-react';
import { ROOM_CATALOG_MAP } from '../data/presets';
import type { Opening, OpeningKind, RoomBlock, RoomType, WallEdge } from '../types/plan';

interface SketchScannerViewProps {
  onApplyScannedPlan: (
    projectName: string,
    rooms: RoomBlock[],
    openings: Opening[]
  ) => void;
}

interface ScannedRoomRaw {
  name: string;
  type: string;
  normX: number;
  normY: number;
  normW: number;
  normD: number;
}

interface ScannedOpeningRaw {
  roomIndex: number;
  edge: string;
  normOffset: number;
  kind: string;
  widthMeters: number;
}

interface ScanApiResponse {
  projectTitle: string;
  rooms: ScannedRoomRaw[];
  openings: ScannedOpeningRaw[];
  referenceMatch: {
    description: string;
    normSpan: number;
    estimatedMeters: number;
  };
  notes: string;
}

const VALID_ROOM_TYPES = new Set<RoomType>([
  'living',
  'kitchen',
  'bedroom',
  'bathroom',
  'wc',
  'hallway',
  'office',
  'garage',
  'terrace',
]);

const VALID_EDGES = new Set<WallEdge>(['top', 'bottom', 'left', 'right']);
const VALID_OPENINGS = new Set<OpeningKind>([
  'window',
  'bay_window',
  'exterior_door',
  'interior_door',
]);

function roundQuarter(val: number): number {
  return Math.max(0.5, Math.round(val * 4) / 4);
}

/**
 * Draws a crisp sample hand-drawn architectural sketch onto a PNG data URL
 * so users can test the real Gemini AI /api/scan-plan vectorization immediately.
 */
function createSampleSketchDataUrl(): string {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 680;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 960, 680);

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  // Outer rectangle
  ctx.strokeRect(120, 100, 720, 460);
  // Vertical split: Salon (left 420px) | Cuisine + Chambres (right 300px)
  ctx.beginPath();
  ctx.moveTo(540, 100);
  ctx.lineTo(540, 560);
  ctx.stroke();
  // Horizontal split right side: Cuisine top, SDB middle, Chambre bottom
  ctx.beginPath();
  ctx.moveTo(540, 290);
  ctx.lineTo(840, 290);
  ctx.stroke();
  // Horizontal split left side: Salon top, Chambre 1 bottom
  ctx.beginPath();
  ctx.moveTo(120, 360);
  ctx.lineTo(540, 360);
  ctx.stroke();

  // Windows & doors markers
  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(220, 100);
  ctx.lineTo(390, 100); // Baie vitrée salon
  ctx.moveTo(640, 100);
  ctx.lineTo(740, 100); // Fenêtre cuisine
  ctx.moveTo(120, 420);
  ctx.lineTo(120, 500); // Fenêtre chambre
  ctx.stroke();

  // Labels & dimension note
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Salon (L = 5.50 m)', 220, 230);
  ctx.fillText('Cuisine', 640, 195);
  ctx.fillText('Chambre 1', 260, 465);
  ctx.fillText('Chambre 2', 630, 430);

  ctx.fillStyle = '#2563EB';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('<-------- 5.50 m -------->', 180, 82);

  return c.toDataURL('image/png');
}

export const SketchScannerView: React.FC<SketchScannerViewProps> = ({
  onApplyScannedPlan,
}) => {
  const [fileName, setFileName] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [referenceTarget, setReferenceTarget] = useState<string>('Largeur du Salon');
  const [referenceMeters, setReferenceMeters] = useState<string>('5.5');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<{
    raw: ScanApiResponse;
    rooms: RoomBlock[];
    openings: Opening[];
    scaleMetersPerNorm: number;
  } | null>(null);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setScanResult(null);

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setErrorMsg('Format non supporté. Choisissez un fichier PNG, JPG, WebP ou PDF.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Fichier trop volumineux (10 Mo maximum).');
      return;
    }

    setFileName(file.name);
    setMimeType(file.type);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSampleSketch = () => {
    const url = createSampleSketchDataUrl();
    setFileName('croquis_exemple_villa.png');
    setMimeType('image/png');
    setPreviewDataUrl(url);
    setReferenceTarget('Largeur du Salon');
    setReferenceMeters('5.5');
    setErrorMsg(null);
    setScanResult(null);
  };

  const handleRunVectorization = async () => {
    if (!previewDataUrl || !mimeType) {
      setErrorMsg('Veuillez d’abord importer un plan ou charger l’exemple.');
      return;
    }

    setIsScanning(true);
    setErrorMsg(null);

    try {
      const refNum = Number(referenceMeters);
      const res = await fetch('/api/scan-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: previewDataUrl,
          mimeType,
          referenceDimensionMeters: Number.isFinite(refNum) && refNum > 0 ? refNum : undefined,
          referenceTarget: referenceTarget.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Erreur serveur lors de l’analyse.');
      }

      const parsed = data as ScanApiResponse;
      const refKnown = Number(referenceMeters);
      const refSpan = Math.max(0.05, parsed.referenceMatch?.normSpan || 0.35);
      const scaleMetersPerNorm =
        Number.isFinite(refKnown) && refKnown > 0.5
          ? refKnown / refSpan
          : (parsed.referenceMatch?.estimatedMeters || 5) / refSpan;

      // Convert normalized coordinates to snapped real-world meters
      const mappedRooms: RoomBlock[] = (parsed.rooms || []).map((r, idx) => {
        const type: RoomType = VALID_ROOM_TYPES.has(r.type as RoomType)
          ? (r.type as RoomType)
          : 'living';
        const cat = ROOM_CATALOG_MAP[type];
        const w = roundQuarter(Math.max(1.25, r.normW * scaleMetersPerNorm));
        const d = roundQuarter(Math.max(1.25, r.normD * scaleMetersPerNorm));
        const x = roundQuarter(r.normX * scaleMetersPerNorm);
        const y = roundQuarter(r.normY * scaleMetersPerNorm);

        return {
          id: `scan-r-${idx}-${Date.now()}`,
          type,
          name: r.name || cat.label,
          x,
          y,
          width: w,
          depth: d,
          height: 2.5,
          floorFinish: cat.floorFinish,
          wallFinish: cat.wallFinish,
          orientation: 'S',
        };
      });

      const mappedOpenings: Opening[] = [];
      (parsed.openings || []).forEach((op, idx) => {
        const targetRoom = mappedRooms[op.roomIndex];
        if (!targetRoom) return;
        const edge: WallEdge = VALID_EDGES.has(op.edge as WallEdge)
          ? (op.edge as WallEdge)
          : 'top';
        const kind: OpeningKind = VALID_OPENINGS.has(op.kind as OpeningKind)
          ? (op.kind as OpeningKind)
          : 'window';
        const edgeLen = edge === 'top' || edge === 'bottom' ? targetRoom.width : targetRoom.depth;
        const width = Math.min(
          Math.max(0.7, op.widthMeters || (kind === 'bay_window' ? 2.2 : 1.2)),
          Math.max(0.7, edgeLen - 0.2)
        );
        const rawOffset = Math.max(0, Math.min(1, op.normOffset || 0.3)) * edgeLen;
        const offset = Math.max(
          0.1,
          Math.min(edgeLen - width - 0.1, Math.round(rawOffset * 10) / 10)
        );

        mappedOpenings.push({
          id: `scan-op-${idx}-${Date.now()}`,
          roomId: targetRoom.id,
          edge,
          offset,
          kind,
          width: Math.round(width * 100) / 100,
          height: kind === 'window' ? 1.25 : 2.15,
          sillHeight: kind === 'window' ? 0.9 : 0,
        });
      });

      setScanResult({
        raw: parsed,
        rooms: mappedRooms,
        openings: mappedOpenings,
        scaleMetersPerNorm,
      });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible d’analyser ce document.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left Column: Upload & Reference Calibration */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Scanner & Vectorisation IA (Sketch-to-Plan)
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Importez un croquis à la main, une photo ou un plan PDF d’agence immobilière. Indiquez une seule cote connue pour calibrer automatiquement toutes les pièces et ouvertures.
            </p>
          </div>

          <div className="border border-dashed border-slate-300 rounded-lg p-5 bg-slate-50/70 text-center space-y-3">
            <div className="flex justify-center">
              <Upload className="w-7 h-7 text-blue-600" />
            </div>
            <div className="text-xs text-slate-700 font-medium">
              {fileName ? fileName : 'PNG, JPG, WebP ou PDF (max 10 Mo)'}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-medium rounded-md hover:bg-slate-800 cursor-pointer transition-colors">
                <FileImage className="w-3.5 h-3.5" />
                Choisir un fichier
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleFileSelected}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleLoadSampleSketch}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
              >
                Charger un croquis exemple
              </button>
            </div>
          </div>

          {/* Étalonnage par cote de référence */}
          <div className="pt-2 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Ruler className="w-4 h-4 text-blue-600" />
              Étalonnage par cote de référence (précision ~5%)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Élément de référence
                </label>
                <input
                  type="text"
                  value={referenceTarget}
                  onChange={(e) => setReferenceTarget(e.target.value)}
                  placeholder="ex: Largeur du Salon"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dimension réelle (mètres)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="100"
                  value={referenceMeters}
                  onChange={(e) => setReferenceMeters(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-md bg-white"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={isScanning || !previewDataUrl}
          onClick={handleRunVectorization}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-sm font-medium rounded-md transition-colors"
        >
          {isScanning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Analyse & vectorisation en cours...
            </>
          ) : (
            <>
              <ScanLine className="w-4 h-4" />
              Vectoriser et calibrer le plan
            </>
          )}
        </button>
      </div>

      {/* Right Column: Preview & Detected Geometry */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Aperçu du document & pièces détectées
          </h3>
          {scanResult && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              {scanResult.rooms.length} pièces · {scanResult.openings.length} ouvertures
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
          <div className="border border-slate-200 rounded-md bg-slate-50 flex items-center justify-center min-h-[260px] overflow-hidden p-2">
            {previewDataUrl ? (
              mimeType === 'application/pdf' ? (
                <div className="text-center p-4 space-y-1">
                  <FileImage className="w-10 h-10 text-slate-400 mx-auto" />
                  <div className="text-xs font-medium text-slate-700">{fileName}</div>
                  <div className="text-[11px] text-slate-500">Document PDF prêt pour l’analyse IA</div>
                </div>
              ) : (
                <img
                  src={previewDataUrl}
                  alt="Aperçu du plan importé"
                  referrerPolicy="no-referrer"
                  className="max-h-72 w-auto object-contain"
                />
              )
            ) : (
              <div className="text-xs text-slate-400 text-center px-6">
                Aucun plan importé. Utilisez « Choisir un fichier » ou « Charger un croquis exemple ».
              </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-md p-4 flex flex-col justify-between bg-slate-50/40">
            {scanResult ? (
              <>
                <div className="space-y-3 overflow-y-auto max-h-64">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">Étalonnage : </span>
                    {scanResult.raw.referenceMatch.description}
                  </div>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded bg-white">
                    {scanResult.rooms.map((rm) => (
                      <div
                        key={rm.id}
                        className="px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-slate-900 truncate">{rm.name}</span>
                        <span className="font-mono text-slate-600 tabular-nums shrink-0 ml-2">
                          {rm.width.toFixed(2)}×{rm.depth.toFixed(2)} m ·{' '}
                          {(rm.width * rm.depth).toFixed(1)} m²
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {scanResult.raw.notes}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onApplyScannedPlan(
                      scanResult.raw.projectTitle || 'Plan Vectorisé',
                      scanResult.rooms,
                      scanResult.openings
                    )
                  }
                  className="mt-4 w-full px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors"
                >
                  Importer dans l’éditeur 2D/3D et chiffrer
                </button>
              </>
            ) : (
              <div className="text-xs text-slate-500 space-y-2 my-auto">
                <div className="font-medium text-slate-700">Pipeline de vectorisation</div>
                <p>1. Détection des contours de pièces et cloisons.</p>
                <p>2. Identification des fenêtres, baies vitrées et portes.</p>
                <p>3. Mise à l’échelle proportionnelle via votre cote de référence.</p>
                <p>4. Calcul immédiat du BOQ et génération 3D.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
