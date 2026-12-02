import express from 'express';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production' || __filename.endsWith('server.js');

app.use(express.json({ limit: '10mb' }));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Privacy-safe geography resolution from proxy headers or public IP (never stores IP)
const geoCache = new Map<string, { country: string; countryCode: string; region: string; expiresAt: number }>();
const regionDisplayNames =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

function countryNameFromCode(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX' || upper === 'ZZ') return 'Unknown';
  try {
    return regionDisplayNames?.of(upper) || upper;
  } catch {
    return upper;
  }
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (!clean) return true;
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost') return true;
  if (clean.startsWith('10.') || clean.startsWith('192.168.') || clean.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) return true;
  if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) return true;
  return false;
}

app.get('/api/analytics/geo', async (req, res) => {
  try {
    const headerCodeRaw =
      (req.headers['x-appengine-country'] as string | undefined) ||
      (req.headers['cf-ipcountry'] as string | undefined) ||
      (req.headers['x-vercel-ip-country'] as string | undefined) ||
      (req.headers['x-country-code'] as string | undefined) ||
      '';
    const headerCode = headerCodeRaw.trim().toUpperCase();
    const headerRegionRaw =
      (req.headers['x-appengine-city'] as string | undefined) ||
      (req.headers['x-vercel-ip-city'] as string | undefined) ||
      (req.headers['x-appengine-region'] as string | undefined) ||
      '';
    const headerRegion = headerRegionRaw ? decodeURIComponent(headerRegionRaw).trim().slice(0, 80) : '';

    if (/^[A-Z]{2}$/.test(headerCode) && headerCode !== 'XX' && headerCode !== 'ZZ') {
      return res.json({
        country: countryNameFromCode(headerCode),
        countryCode: headerCode,
        region: headerRegion,
        source: 'header',
      });
    }

    const xff = (req.headers['x-forwarded-for'] as string | undefined) || '';
    const candidateIp = (xff.split(',')[0] || req.socket.remoteAddress || '').replace(/^::ffff:/, '').trim();

    if (!candidateIp || isPrivateOrLoopbackIp(candidateIp)) {
      return res.json({
        country: 'Unknown',
        countryCode: 'XX',
        region: '',
        source: 'local',
      });
    }

    const cached = geoCache.get(candidateIp);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({
        country: cached.country,
        countryCode: cached.countryCode,
        region: cached.region,
        source: 'ip',
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    try {
      const geoRes = await fetch(`https://ipapi.co/${encodeURIComponent(candidateIp)}/json/`, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'rygn-analytics-geo/1.0' },
      });
      if (geoRes.ok) {
        const geoJson = (await geoRes.json()) as {
          country_name?: string;
          country_code?: string;
          city?: string;
          region?: string;
          error?: boolean;
        };
        if (!geoJson.error && typeof geoJson.country_code === 'string' && /^[A-Z]{2}$/i.test(geoJson.country_code)) {
          const countryCode = geoJson.country_code.toUpperCase();
          const country = (geoJson.country_name || countryNameFromCode(countryCode)).trim().slice(0, 80);
          const region = (geoJson.city || geoJson.region || '').trim().slice(0, 80);
          if (geoCache.size > 500) geoCache.clear();
          geoCache.set(candidateIp, {
            country,
            countryCode,
            region,
            expiresAt: Date.now() + 60 * 60 * 1000,
          });
          return res.json({ country, countryCode, region, source: 'ip' });
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }

    return res.json({
      country: 'Unknown',
      countryCode: 'XX',
      region: '',
      source: 'unknown',
    });
  } catch {
    return res.json({
      country: 'Unknown',
      countryCode: 'XX',
      region: '',
      source: 'unknown',
    });
  }
});

// API route for AI Flutter Assistance & Code Generation
app.post('/api/flutter/assist', async (req, res) => {
  try {
    const { prompt, mode, currentCode, stateManagement } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured' });
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `You are FlutterCraft, an expert Senior Flutter & Dart Software Architect and Google Developer Expert (GDE) in Flutter.
Your goal is to assist developers in writing clean, sound, idiomatic Dart code and high-performance Flutter applications.
Follow these rules:
1. Always write modern Dart code with Sound Null Safety (Dart 3+ features like records, pattern matching, sealed classes, and class modifiers when applicable).
2. Follow clean architecture, single responsibility principle, and standard Flutter conventions.
3. Support requested state management libraries (Riverpod 2.0 with annotations/Notifier, Flutter BLoC/Cubit, Provider, Signals, or setState).
4. Return responses structured cleanly. Use standard markdown formatting for code blocks (\`\`\`dart ... \`\`\`).
5. Include helpful explanatory comments explaining state handling, widget lifecycles, and performance optimizations (like const constructors, RepaintBoundary, and ListView.builder).`;

    let userMessage = prompt;
    if (mode === 'refactor') {
      userMessage = `Refactor the following Dart/Flutter code to use best practices, sound null safety, and ${stateManagement || 'Riverpod'}:\n\n\`\`\`dart\n${currentCode}\n\`\`\`\n\nRequest: ${prompt}`;
    } else if (mode === 'convert_state') {
      userMessage = `Convert this Flutter widget code to use ${stateManagement || 'Riverpod 2.0'}:\n\n\`\`\`dart\n${currentCode}\n\`\`\`\n\nSpecific instructions: ${prompt}`;
    } else if (mode === 'explain_debug') {
      userMessage = `Debug and explain any issues or errors in this Dart/Flutter code:\n\n\`\`\`dart\n${currentCode}\n\`\`\`\n\nProblem/Error: ${prompt}`;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: userMessage,
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });

    res.json({
      result: response.text,
    });
  } catch (error: any) {
    console.error('Error calling Gemini API:', error);
    res.status(500).json({
      error: error?.message || 'Failed to generate Flutter response from AI',
    });
  }
});

// Serve static build in production or Vite dev server middleware in development
if (!isProd) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'custom',
  });
  app.use(vite.middlewares);
  app.use('*', async (req, res, next) => {
    const url = req.originalUrl;
    try {
      let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
      template = await vite.transformIndexHtml(url, template);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`RYGN Flutter Studio Server running on http://0.0.0.0:${PORT}`);
});
