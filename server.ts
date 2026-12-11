import express from 'express';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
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

// Sitemap.xml endpoint
app.get('/sitemap.xml', (_req, res) => {
  const sitemapPath = path.resolve(__dirname, 'public/sitemap.xml');
  if (fs.existsSync(sitemapPath)) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).sendFile(sitemapPath);
  }
  res.status(404).send('Sitemap not found');
});

// Robots.txt endpoint
app.get('/robots.txt', (_req, res) => {
  const robotsPath = path.resolve(__dirname, 'public/robots.txt');
  if (fs.existsSync(robotsPath)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).sendFile(robotsPath);
  }
  res.status(404).send('Robots.txt not found');
});

// Favicon routes
app.get(['/favicon.ico', '/favicon.png', '/favicon-48x48.png', '/favicon-96x96.png', '/favicon-144x144.png', '/apple-touch-icon.png'], (req, res) => {
  const filename = req.path.replace(/^\//, '');
  const filePath = path.resolve(__dirname, 'public', filename);
  if (fs.existsSync(filePath)) {
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.png') res.setHeader('Content-Type', 'image/png');
    else if (ext === '.ico') res.setHeader('Content-Type', 'image/x-icon');
    else if (ext === '.jpg' || ext === '.jpeg') res.setHeader('Content-Type', 'image/jpeg');
    return res.status(200).sendFile(filePath);
  }
  res.status(404).send('Favicon not found');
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

// ============================================================================
// RYGN Mobile Banking & Card Payment Gateway Integration (Server-Side Only)
// ============================================================================
type ServerPaymentProvider = 'bkash' | 'nagad' | 'rocket' | 'debit_card' | 'credit_card' | 'virtual_card';

interface InFlightPaymentSession {
  invoiceNumber: string;
  paymentId: string;
  provider: ServerPaymentProvider;
  amount: number;
  currencyCode: string;
  donorName: string;
  donorEmail: string;
  payerAccountMasked: string;
  status: 'initiated' | 'successful' | 'failed' | 'cancelled';
  transactionReference: string;
  createdAt: number;
}

const paymentSessionStore = new Map<string, InFlightPaymentSession>();
const invoiceIdempotencyLock = new Map<string, number>();
const RUNTIME_PAYMENT_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

const ALLOWED_GATEWAY_HOSTS = new Set([
  'tokenized.sandbox.bka.sh',
  'tokenized.pay.bka.sh',
  'sandbox.mynagad.com',
  'api.mynagad.com',
  'checkout.sandbox.bka.sh',
  'checkout.pay.bka.sh',
]);

function isSafeGatewayUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (ALLOWED_GATEWAY_HOSTS.has(parsed.hostname)) {
      return parsed.protocol === 'https:' || (parsed.hostname === 'sandbox.mynagad.com' && parsed.protocol === 'http:');
    }
    return parsed.protocol === 'https:' && !isPrivateOrLoopbackIp(parsed.hostname);
  } catch {
    return false;
  }
}

function getServerGatewayAvailability() {
  const bkashConfigured = Boolean(
    process.env.BKASH_BASE_URL &&
      process.env.BKASH_APP_KEY &&
      process.env.BKASH_APP_SECRET &&
      process.env.BKASH_USERNAME &&
      process.env.BKASH_PASSWORD &&
      isSafeGatewayUrl(process.env.BKASH_BASE_URL)
  );
  const nagadConfigured = Boolean(
    process.env.NAGAD_BASE_URL &&
      process.env.NAGAD_MERCHANT_ID &&
      process.env.NAGAD_MERCHANT_NUMBER &&
      process.env.NAGAD_PUBLIC_KEY &&
      process.env.NAGAD_PRIVATE_KEY &&
      isSafeGatewayUrl(process.env.NAGAD_BASE_URL)
  );
  const rocketConfigured = Boolean(
    process.env.ROCKET_BASE_URL &&
      process.env.ROCKET_MERCHANT_ID &&
      process.env.ROCKET_API_KEY &&
      isSafeGatewayUrl(process.env.ROCKET_BASE_URL)
  );
  const cardConfigured = Boolean(
    process.env.CARD_GATEWAY_CHECKOUT_URL &&
      process.env.CARD_GATEWAY_API_KEY &&
      isSafeGatewayUrl(process.env.CARD_GATEWAY_CHECKOUT_URL)
  );

  return {
    bkash: {
      configured: bkashConfigured,
      label: 'bKash Tokenized Checkout API',
      requiredEnvVars: ['BKASH_BASE_URL', 'BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'],
    },
    nagad: {
      configured: nagadConfigured,
      label: 'Nagad Remote Payment Gateway API',
      requiredEnvVars: ['NAGAD_BASE_URL', 'NAGAD_MERCHANT_ID', 'NAGAD_MERCHANT_NUMBER', 'NAGAD_PUBLIC_KEY', 'NAGAD_PRIVATE_KEY'],
    },
    rocket: {
      configured: rocketConfigured,
      label: 'Rocket Payment Gateway API',
      requiredEnvVars: ['ROCKET_BASE_URL', 'ROCKET_MERCHANT_ID', 'ROCKET_API_KEY'],
    },
    card: {
      configured: cardConfigured,
      label: 'PCI Card Payment Gateway API',
      requiredEnvVars: ['CARD_GATEWAY_CHECKOUT_URL', 'CARD_GATEWAY_API_KEY'],
    },
  };
}

function maskMobileNumber(num: string): string {
  const digits = num.replace(/\D/g, '');
  if (digits.length < 6) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

function signVerificationToken(payload: {
  invoiceNumber: string;
  transactionReference: string;
  amount: number;
  provider: string;
  status: string;
}): string {
  const body = `${payload.invoiceNumber}|${payload.transactionReference}|${payload.amount}|${payload.provider}|${payload.status}`;
  return crypto.createHmac('sha256', RUNTIME_PAYMENT_SECRET).update(body).digest('hex');
}

function resolveOriginFromRequest(req: express.Request): string {
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol || 'https';
  const proto = protoHeader.split(',')[0].trim() === 'http' ? 'http' : 'https';
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host.split(',')[0].trim()}`;
}

app.get('/api/payments/gateway-status', (_req, res) => {
  res.status(200).json({
    providers: getServerGatewayAvailability(),
    serverTimestamp: new Date().toISOString(),
  });
});

app.post('/api/payments/create', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      provider?: string;
      amount?: number;
      currencyCode?: string;
      donorName?: string;
      donorEmail?: string;
      accountNumber?: string;
      invoiceNumber?: string;
    };

    const allowedProviders: ServerPaymentProvider[] = [
      'bkash',
      'nagad',
      'rocket',
      'debit_card',
      'credit_card',
      'virtual_card',
    ];
    if (!body.provider || !allowedProviders.includes(body.provider as ServerPaymentProvider)) {
      return res.status(400).json({ error: 'Unsupported payment provider.' });
    }
    const provider = body.provider as ServerPaymentProvider;

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      return res.status(400).json({ error: 'Donation amount must be a valid positive number.' });
    }

    const donorName = typeof body.donorName === 'string' ? body.donorName.trim() : '';
    const donorEmail = typeof body.donorEmail === 'string' ? body.donorEmail.trim().toLowerCase() : '';
    if (donorName.length < 2 || donorName.length > 120) {
      return res.status(400).json({ error: 'Please enter a valid full name (2-120 characters).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donorEmail) || donorEmail.length > 254) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const isMobileWallet = provider === 'bkash' || provider === 'nagad' || provider === 'rocket';
    const rawAccount = typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '';
    const cleanPhone = rawAccount.replace(/[\s-]/g, '');
    if (isMobileWallet && !/^(?:\+?88)?01[3-9]\d{8,9}$/.test(cleanPhone)) {
      return res.status(400).json({
        error: `Please enter a valid ${provider.toUpperCase()} account number (e.g. 01XXXXXXXXX).`,
      });
    }

    const invoiceNumber =
      typeof body.invoiceNumber === 'string' && /^[A-Z0-9_-]{6,48}$/i.test(body.invoiceNumber.trim())
        ? body.invoiceNumber.trim()
        : `RYGN-INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Guard against rapid duplicate submissions for the same invoice
    const existingLock = invoiceIdempotencyLock.get(invoiceNumber);
    if (existingLock && Date.now() - existingLock < 8000) {
      return res.status(409).json({
        error: 'This invoice is already being processed. Please wait a moment.',
        code: 'DUPLICATE_SUBMISSION',
      });
    }
    invoiceIdempotencyLock.set(invoiceNumber, Date.now());
    if (invoiceIdempotencyLock.size > 1000) invoiceIdempotencyLock.clear();

    const availability = getServerGatewayAvailability();
    const currencyCode = typeof body.currencyCode === 'string' && /^[A-Z]{3}$/.test(body.currencyCode) ? body.currencyCode : 'BDT';
    const origin = resolveOriginFromRequest(req);

    // 1. bKash Tokenized Checkout v1.2.0-beta
    if (provider === 'bkash') {
      if (!availability.bkash.configured) {
        return res.status(503).json({
          configured: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          provider,
          invoiceNumber,
          message:
            'Official bKash Checkout API credentials are not configured on the server yet. Use the Approved Manual Transfer Fallback or configure bKash merchant credentials.',
          requiredEnvVars: availability.bkash.requiredEnvVars,
        });
      }

      const baseUrl = process.env.BKASH_BASE_URL!.replace(/\/+$/, '');
      const tokenRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          username: process.env.BKASH_USERNAME!,
          password: process.env.BKASH_PASSWORD!,
        },
        body: JSON.stringify({
          app_key: process.env.BKASH_APP_KEY!,
          app_secret: process.env.BKASH_APP_SECRET!,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { id_token?: string; statusMessage?: string };
      if (!tokenRes.ok || !tokenJson.id_token) {
        return res.status(502).json({
          error: tokenJson.statusMessage || 'Unable to authenticate with bKash Checkout API.',
        });
      }

      const callbackURL = `${origin}/?rygn_payment_provider=bkash&rygn_invoice=${encodeURIComponent(invoiceNumber)}`;
      const createRes = await fetch(`${baseUrl}/tokenized/checkout/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: tokenJson.id_token,
          'X-APP-Key': process.env.BKASH_APP_KEY!,
        },
        body: JSON.stringify({
          mode: '0011',
          payerReference: cleanPhone,
          callbackURL,
          amount: amount.toFixed(2),
          currency: 'BDT',
          intent: 'sale',
          merchantInvoiceNumber: invoiceNumber,
        }),
      });
      const createJson = (await createRes.json()) as {
        paymentID?: string;
        bkashURL?: string;
        statusMessage?: string;
      };
      if (!createRes.ok || !createJson.paymentID || !createJson.bkashURL) {
        return res.status(502).json({
          error: createJson.statusMessage || 'Failed to initiate bKash checkout session.',
        });
      }

      paymentSessionStore.set(createJson.paymentID, {
        invoiceNumber,
        paymentId: createJson.paymentID,
        provider: 'bkash',
        amount,
        currencyCode: 'BDT',
        donorName,
        donorEmail,
        payerAccountMasked: maskMobileNumber(cleanPhone),
        status: 'initiated',
        transactionReference: createJson.paymentID,
        createdAt: Date.now(),
      });

      return res.status(200).json({
        configured: true,
        provider: 'bkash',
        invoiceNumber,
        paymentId: createJson.paymentID,
        checkoutUrl: createJson.bkashURL,
      });
    }

    // 2. Nagad Remote Payment Gateway
    if (provider === 'nagad') {
      if (!availability.nagad.configured) {
        return res.status(503).json({
          configured: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          provider,
          invoiceNumber,
          message:
            'Official Nagad merchant gateway credentials are not configured on the server yet. Use the Approved Manual Transfer Fallback or configure Nagad merchant credentials.',
          requiredEnvVars: availability.nagad.requiredEnvVars,
        });
      }

      return res.status(503).json({
        configured: false,
        code: 'GATEWAY_CALLBACK_PENDING',
        provider,
        invoiceNumber,
        message:
          'Nagad RSA signature handshake requires merchant certificate verification. Use the Approved Manual Transfer Fallback or complete merchant certificate setup.',
      });
    }

    // 3. Rocket Payment Gateway
    if (provider === 'rocket') {
      if (!availability.rocket.configured) {
        return res.status(503).json({
          configured: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          provider,
          invoiceNumber,
          message:
            'Approved Rocket merchant API credentials are not configured on the server yet. Use the Approved Manual Transfer Fallback or configure Rocket merchant credentials.',
          requiredEnvVars: availability.rocket.requiredEnvVars,
        });
      }

      const rocketRes = await fetch(process.env.ROCKET_BASE_URL!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.ROCKET_API_KEY!}`,
        },
        body: JSON.stringify({
          merchantId: process.env.ROCKET_MERCHANT_ID!,
          invoiceNumber,
          amount: amount.toFixed(2),
          currency: currencyCode,
          customerName: donorName,
          customerEmail: donorEmail,
          payerAccount: cleanPhone,
          callbackUrl: `${origin}/?rygn_payment_provider=rocket&rygn_invoice=${encodeURIComponent(invoiceNumber)}`,
        }),
      });
      const rocketJson = (await rocketRes.json()) as { checkoutUrl?: string; paymentId?: string; message?: string };
      if (!rocketRes.ok || !rocketJson.checkoutUrl) {
        return res.status(502).json({
          error: rocketJson.message || 'Failed to initiate Rocket checkout session.',
        });
      }

      const paymentId = rocketJson.paymentId || `RKT-${invoiceNumber}`;
      paymentSessionStore.set(paymentId, {
        invoiceNumber,
        paymentId,
        provider: 'rocket',
        amount,
        currencyCode,
        donorName,
        donorEmail,
        payerAccountMasked: maskMobileNumber(cleanPhone),
        status: 'initiated',
        transactionReference: paymentId,
        createdAt: Date.now(),
      });

      return res.status(200).json({
        configured: true,
        provider: 'rocket',
        invoiceNumber,
        paymentId,
        checkoutUrl: rocketJson.checkoutUrl,
      });
    }

    // 4. Card Payment Gateway (Debit, Credit, Virtual Card — zero card data collected in RYGN)
    if (!availability.card.configured) {
      return res.status(503).json({
        configured: false,
        code: 'GATEWAY_NOT_CONFIGURED',
        provider,
        invoiceNumber,
        message:
          'PCI-compliant Card Payment Gateway credentials are not configured on the server yet. Card details are never collected directly in RYGN.',
        requiredEnvVars: availability.card.requiredEnvVars,
      });
    }

    const cardRes = await fetch(process.env.CARD_GATEWAY_CHECKOUT_URL!, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.CARD_GATEWAY_API_KEY!}`,
      },
      body: JSON.stringify({
        invoiceNumber,
        channel: provider,
        amount: amount.toFixed(2),
        currency: currencyCode,
        donorName,
        donorEmail,
        successUrl: `${origin}/?rygn_payment_provider=${provider}&rygn_invoice=${encodeURIComponent(invoiceNumber)}&status=success`,
        cancelUrl: `${origin}/?rygn_payment_provider=${provider}&rygn_invoice=${encodeURIComponent(invoiceNumber)}&status=cancel`,
      }),
    });
    const cardJson = (await cardRes.json()) as { checkoutUrl?: string; sessionId?: string; message?: string };
    if (!cardRes.ok || !cardJson.checkoutUrl) {
      return res.status(502).json({
        error: cardJson.message || 'Failed to create secure card checkout session.',
      });
    }

    const sessionId = cardJson.sessionId || `CARD-${invoiceNumber}`;
    paymentSessionStore.set(sessionId, {
      invoiceNumber,
      paymentId: sessionId,
      provider,
      amount,
      currencyCode,
      donorName,
      donorEmail,
      payerAccountMasked: provider.replace('_', ' ').toUpperCase(),
      status: 'initiated',
      transactionReference: sessionId,
      createdAt: Date.now(),
    });

    return res.status(200).json({
      configured: true,
      provider,
      invoiceNumber,
      paymentId: sessionId,
      checkoutUrl: cardJson.checkoutUrl,
    });
  } catch (error) {
    console.error('Payment create error:', error);
    return res.status(500).json({
      error: 'Unable to reach the payment gateway service. Please try again.',
    });
  }
});

app.post('/api/payments/bkash/execute', async (req, res) => {
  try {
    const paymentID = typeof req.body?.paymentID === 'string' ? req.body.paymentID.trim() : '';
    const callbackStatus = typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';
    if (!paymentID) {
      return res.status(400).json({ error: 'Missing bKash paymentID.' });
    }

    const session = paymentSessionStore.get(paymentID);
    if (callbackStatus === 'cancel' || callbackStatus === 'cancelled') {
      if (session) session.status = 'cancelled';
      return res.status(200).json({
        status: 'cancelled',
        invoiceNumber: session?.invoiceNumber || '',
        message: 'Payment was cancelled in bKash Checkout.',
      });
    }
    if (callbackStatus === 'failure' || callbackStatus === 'failed') {
      if (session) session.status = 'failed';
      return res.status(200).json({
        status: 'failed',
        invoiceNumber: session?.invoiceNumber || '',
        message: 'bKash reported that the payment failed.',
      });
    }

    const availability = getServerGatewayAvailability();
    if (!availability.bkash.configured) {
      return res.status(503).json({
        configured: false,
        code: 'GATEWAY_NOT_CONFIGURED',
        error: 'bKash gateway credentials are not configured on the server.',
      });
    }

    const baseUrl = process.env.BKASH_BASE_URL!.replace(/\/+$/, '');
    const tokenRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username: process.env.BKASH_USERNAME!,
        password: process.env.BKASH_PASSWORD!,
      },
      body: JSON.stringify({
        app_key: process.env.BKASH_APP_KEY!,
        app_secret: process.env.BKASH_APP_SECRET!,
      }),
    });
    const tokenJson = (await tokenRes.json()) as { id_token?: string };
    if (!tokenRes.ok || !tokenJson.id_token) {
      return res.status(502).json({ error: 'Failed to authenticate bKash verification call.' });
    }

    const execRes = await fetch(`${baseUrl}/tokenized/checkout/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: tokenJson.id_token,
        'X-APP-Key': process.env.BKASH_APP_KEY!,
      },
      body: JSON.stringify({ paymentID }),
    });
    const execJson = (await execRes.json()) as {
      trxID?: string;
      transactionStatus?: string;
      amount?: string;
      currency?: string;
      merchantInvoiceNumber?: string;
      statusMessage?: string;
    };

    if (!execRes.ok || execJson.transactionStatus !== 'Completed' || !execJson.trxID) {
      if (session) session.status = 'failed';
      return res.status(400).json({
        status: 'failed',
        error: execJson.statusMessage || 'bKash transaction verification failed.',
      });
    }

    const verifiedAmount = Number(execJson.amount) || session?.amount || 0;
    const invoiceNumber = execJson.merchantInvoiceNumber || session?.invoiceNumber || `RYGN-INV-${paymentID}`;
    const transactionReference = execJson.trxID;
    if (session) {
      session.status = 'successful';
      session.transactionReference = transactionReference;
    }

    const verificationToken = signVerificationToken({
      invoiceNumber,
      transactionReference,
      amount: verifiedAmount,
      provider: 'bkash',
      status: 'successful',
    });

    return res.status(200).json({
      status: 'successful',
      verifiedByServer: true,
      provider: 'bkash',
      invoiceNumber,
      transactionReference,
      trxId: execJson.trxID,
      amount: verifiedAmount,
      currencyCode: execJson.currency || 'BDT',
      verificationToken,
      donorName: session?.donorName || '',
      donorEmail: session?.donorEmail || '',
      payerAccountMasked: session?.payerAccountMasked || '',
      verifiedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('bKash execute error:', error);
    return res.status(500).json({ error: 'Server error while verifying bKash transaction.' });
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
