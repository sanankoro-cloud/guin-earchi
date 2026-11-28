import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

interface ScanPlanBody {
  imageBase64?: unknown;
  mimeType?: unknown;
  referenceDimensionMeters?: unknown;
  referenceTarget?: unknown;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/scan-plan', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as ScanPlanBody;
      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

      if (!rawBase64 || !ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error:
            'Format invalide. Veuillez importer une image (PNG, JPG, WebP) ou un plan PDF valide.',
        });
        return;
      }

      const cleanedBase64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
      if (cleanedBase64.length > 15_000_000) {
        res.status(413).json({
          error: 'Le fichier dépasse la limite autorisée (10 Mo max).',
        });
        return;
      }

      const refMetersRaw = Number(body.referenceDimensionMeters);
      const hasRefMeters =
        Number.isFinite(refMetersRaw) && refMetersRaw >= 0.5 && refMetersRaw <= 100;
      const refTarget =
        typeof body.referenceTarget === 'string'
          ? body.referenceTarget.trim().slice(0, 120)
          : '';

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "La clé d'API Gemini n'est pas configurée côté serveur. Ajoutez GEMINI_API_KEY dans Settings > Secrets.",
        });
        return;
      }

      const calibrationInstruction = hasRefMeters
        ? `L'utilisateur indique une cote de référence connue : "${refTarget || 'élément principal'}" mesure exactement ${refMetersRaw} mètres. Identifie cet élément dans referenceMatch et donne son étendue normalisée (normSpan entre 0.05 et 0.95) sur le plan.`
        : `Si aucune cote de référence n'est fournie, identifie la pièce ou façade principale dans referenceMatch et estime une échelle réaliste (ex: largeur d'une chambre standard ~3.5m ou porte ~0.90m).`;

      const prompt = `Tu es un expert en vectorisation de plans d'architecture et lecture de croquis immobiliers.
Analyse ce plan ou croquis à la main et extrais une représentation rectangulaire propre et cohérente des pièces adjacentes, ainsi que les portes et fenêtres visibles.

Règles strictes :
1. Coordonnées normalisées [0..1] : normX (gauche), normY (haut), normW (largeur), normD (hauteur/profondeur) dans le repère de l'image. Fais en sorte que les pièces mitoyennes se touchent proprement (bords alignés sans chevauchement).
2. Types de pièces autorisés : 'living', 'kitchen', 'bedroom', 'bathroom', 'wc', 'hallway', 'office', 'garage', 'terrace'.
3. Pour chaque ouverture détectée (fenêtre, baie vitrée, porte extérieure, porte intérieure), rattache-la à l'index de pièce le plus pertinent ('roomIndex', 0-based), au bord ('top', 'bottom', 'left', 'right'), à la position normalisée le long du bord ('normOffset' entre 0.05 et 0.9), au type ('window', 'bay_window', 'exterior_door', 'interior_door') et à une largeur estimée en mètres ('widthMeters').
4. ${calibrationInstruction}
5. Rédige les noms des pièces et les notes d'analyse en français clair, accessible aux particuliers.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectTitle: { type: Type.STRING },
              rooms: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    type: { type: Type.STRING },
                    normX: { type: Type.NUMBER },
                    normY: { type: Type.NUMBER },
                    normW: { type: Type.NUMBER },
                    normD: { type: Type.NUMBER },
                  },
                  required: ['name', 'type', 'normX', 'normY', 'normW', 'normD'],
                },
              },
              openings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    roomIndex: { type: Type.INTEGER },
                    edge: { type: Type.STRING },
                    normOffset: { type: Type.NUMBER },
                    kind: { type: Type.STRING },
                    widthMeters: { type: Type.NUMBER },
                  },
                  required: ['roomIndex', 'edge', 'normOffset', 'kind', 'widthMeters'],
                },
              },
              referenceMatch: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  normSpan: { type: Type.NUMBER },
                  estimatedMeters: { type: Type.NUMBER },
                },
                required: ['description', 'normSpan', 'estimatedMeters'],
              },
              notes: { type: Type.STRING },
            },
            required: ['projectTitle', 'rooms', 'openings', 'referenceMatch', 'notes'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: "Le modèle n'a pas retourné de géométrie exploitable pour ce document.",
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Erreur inattendue lors de la vectorisation.';
      res.status(500).json({
        error: `Échec de l'analyse du plan : ${message}`,
      });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isProd =
    fs.existsSync(distDir) &&
    (process.env.NODE_ENV === 'production' ||
      process.env.npm_lifecycle_event === 'start' ||
      process.argv.includes('--prod'));

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BatiPlan server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
