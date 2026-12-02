import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  OperationType,
} from '../firebase';

const SESSION_ID_KEY = 'rygn_analytics_session_id_v1';
const SESSION_STARTED_KEY = 'rygn_analytics_session_started_v1';
const VISITOR_ID_KEY = 'rygn_analytics_visitor_id_v1';
const GEO_CACHE_KEY = 'rygn_analytics_geo_cache_v1';

export type DeviceType = 'mobile' | 'tablet' | 'desktop';

export interface AnalyticsEventRecord {
  eventId: string;
  sessionId: string;
  visitorId: string;
  isNewSession: boolean;
  pageKey: string;
  pageTitle: string;
  monthKey: string;
  dayKey: string;
  country: string;
  countryCode: string;
  region: string;
  timezone: string;
  deviceType: DeviceType;
  referrer: string;
  createdAtMs: number;
}

export interface MonthlyAnalyticsPoint {
  monthKey: string;
  label: string;
  shortLabel: string;
  visits: number;
  pageViews: number;
  uniqueVisitors: number;
}

export interface PageAnalyticsRow {
  pageKey: string;
  pageTitle: string;
  views: number;
  visits: number;
  sharePct: number;
}

export interface GeographyAnalyticsRow {
  country: string;
  countryCode: string;
  regions: string[];
  visits: number;
  views: number;
  sharePct: number;
}

export interface DeviceAnalyticsRow {
  deviceType: DeviceType;
  label: string;
  visits: number;
  views: number;
  sharePct: number;
}

export interface ReferrerAnalyticsRow {
  source: string;
  visits: number;
  views: number;
  sharePct: number;
}

export interface AnalyticsSummary {
  totalVisits: number;
  totalPageViews: number;
  uniqueVisitors: number;
  pagesPerVisit: number;
  returningVisitors: number;
  todayVisits: number;
  todayPageViews: number;
  currentMonthKey: string;
  currentMonthVisits: number;
  currentMonthPageViews: number;
  previousMonthVisits: number;
  monthGrowthPct: number | null;
  activeCountriesCount: number;
  topCountryName: string;
  topPageTitle: string;
  availableMonths: string[];
  monthlySeries: MonthlyAnalyticsPoint[];
  topPages: PageAnalyticsRow[];
  geography: GeographyAnalyticsRow[];
  devices: DeviceAnalyticsRow[];
  referrers: ReferrerAnalyticsRow[];
  recentEvents: AnalyticsEventRecord[];
}

interface GeoResolution {
  country: string;
  countryCode: string;
  region: string;
}

const TIMEZONE_TO_GEO: Record<string, GeoResolution> = {
  'Asia/Dhaka': { country: 'Bangladesh', countryCode: 'BD', region: 'Dhaka' },
  'Asia/Rangoon': { country: 'Myanmar', countryCode: 'MM', region: 'Yangon' },
  'Asia/Yangon': { country: 'Myanmar', countryCode: 'MM', region: 'Yangon' },
  'Asia/Kuala_Lumpur': { country: 'Malaysia', countryCode: 'MY', region: 'Kuala Lumpur' },
  'Asia/Kuching': { country: 'Malaysia', countryCode: 'MY', region: 'Sarawak' },
  'Asia/Singapore': { country: 'Singapore', countryCode: 'SG', region: 'Singapore' },
  'Asia/Bangkok': { country: 'Thailand', countryCode: 'TH', region: 'Bangkok' },
  'Asia/Jakarta': { country: 'Indonesia', countryCode: 'ID', region: 'Jakarta' },
  'Asia/Makassar': { country: 'Indonesia', countryCode: 'ID', region: 'Makassar' },
  'Asia/Kolkata': { country: 'India', countryCode: 'IN', region: 'India' },
  'Asia/Calcutta': { country: 'India', countryCode: 'IN', region: 'India' },
  'Asia/Karachi': { country: 'Pakistan', countryCode: 'PK', region: 'Karachi' },
  'Asia/Riyadh': { country: 'Saudi Arabia', countryCode: 'SA', region: 'Riyadh' },
  'Asia/Dubai': { country: 'United Arab Emirates', countryCode: 'AE', region: 'Dubai' },
  'Europe/Istanbul': { country: 'Turkey', countryCode: 'TR', region: 'Istanbul' },
  'Asia/Istanbul': { country: 'Turkey', countryCode: 'TR', region: 'Istanbul' },
  'Asia/Tokyo': { country: 'Japan', countryCode: 'JP', region: 'Tokyo' },
  'Asia/Seoul': { country: 'South Korea', countryCode: 'KR', region: 'Seoul' },
  'Europe/London': { country: 'United Kingdom', countryCode: 'GB', region: 'London' },
  'Europe/Dublin': { country: 'Ireland', countryCode: 'IE', region: 'Dublin' },
  'Europe/Berlin': { country: 'Germany', countryCode: 'DE', region: 'Berlin' },
  'Europe/Vienna': { country: 'Austria', countryCode: 'AT', region: 'Vienna' },
  'Europe/Zurich': { country: 'Switzerland', countryCode: 'CH', region: 'Zurich' },
  'Europe/Paris': { country: 'France', countryCode: 'FR', region: 'Paris' },
  'Europe/Amsterdam': { country: 'Netherlands', countryCode: 'NL', region: 'Amsterdam' },
  'Europe/Stockholm': { country: 'Sweden', countryCode: 'SE', region: 'Stockholm' },
  'Europe/Oslo': { country: 'Norway', countryCode: 'NO', region: 'Oslo' },
  'America/New_York': { country: 'United States', countryCode: 'US', region: 'East Coast' },
  'America/Chicago': { country: 'United States', countryCode: 'US', region: 'Central' },
  'America/Denver': { country: 'United States', countryCode: 'US', region: 'Mountain' },
  'America/Los_Angeles': { country: 'United States', countryCode: 'US', region: 'West Coast' },
  'America/Toronto': { country: 'Canada', countryCode: 'CA', region: 'Toronto' },
  'America/Vancouver': { country: 'Canada', countryCode: 'CA', region: 'Vancouver' },
  'Australia/Sydney': { country: 'Australia', countryCode: 'AU', region: 'Sydney' },
  'Australia/Melbourne': { country: 'Australia', countryCode: 'AU', region: 'Melbourne' },
  'Australia/Perth': { country: 'Australia', countryCode: 'AU', region: 'Perth' },
  'Pacific/Auckland': { country: 'New Zealand', countryCode: 'NZ', region: 'Auckland' },
};

function sanitizeId(raw: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned.length >= 4 ? cleaned : `id_${Date.now().toString(36)}`;
}

function generateToken(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return sanitizeId(`${prefix}_${rand}`, 64);
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const created = generateToken('vis');
    localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return generateToken('vis');
  }
}

function getOrCreateSessionState(): { sessionId: string; isNewSession: boolean } {
  try {
    let sessionId = sessionStorage.getItem(SESSION_ID_KEY);
    if (!sessionId || !/^[a-zA-Z0-9_-]{4,64}$/.test(sessionId)) {
      sessionId = generateToken('ses');
      sessionStorage.setItem(SESSION_ID_KEY, sessionId);
    }
    const started = sessionStorage.getItem(SESSION_STARTED_KEY) === '1';
    if (!started) {
      sessionStorage.setItem(SESSION_STARTED_KEY, '1');
      return { sessionId, isNewSession: true };
    }
    return { sessionId, isNewSession: false };
  } catch {
    return { sessionId: generateToken('ses'), isNewSession: true };
  }
}

function detectDeviceType(): DeviceType {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth || 1024;
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (width >= 640 && width < 1024 && /Android/i.test(ua))) {
    return 'tablet';
  }
  if (/Mobi|Android|iPhone|iPod/i.test(ua) || width < 640) {
    return 'mobile';
  }
  if (width < 1024) {
    return 'tablet';
  }
  return 'desktop';
}

function detectReferrerSource(): string {
  if (typeof document === 'undefined' || !document.referrer) return 'Direct';
  try {
    const refUrl = new URL(document.referrer);
    if (typeof window !== 'undefined' && refUrl.hostname === window.location.hostname) {
      return 'Direct';
    }
    return (refUrl.hostname.replace(/^www\./, '') || 'Direct').slice(0, 120);
  } catch {
    return 'Direct';
  }
}

function resolveTimezoneGeoFallback(): GeoResolution {
  let tz = 'UTC';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    tz = 'UTC';
  }

  const mapped = TIMEZONE_TO_GEO[tz];
  if (mapped) return mapped;

  try {
    const locale = navigator.language || '';
    const regionMatch = locale.match(/[-_]([A-Za-z]{2})\b/);
    if (regionMatch) {
      const code = regionMatch[1].toUpperCase();
      const displayNames =
        typeof Intl.DisplayNames === 'function'
          ? new Intl.DisplayNames(['en'], { type: 'region' })
          : null;
      const name = displayNames?.of(code);
      if (name && name.length >= 2) {
        return {
          country: name.slice(0, 80),
          countryCode: code,
          region: tz.includes('/') ? tz.split('/').slice(1).join(' ').replace(/_/g, ' ').slice(0, 80) : '',
        };
      }
    }
  } catch {
    // Ignore Intl errors
  }

  return {
    country: 'Unknown',
    countryCode: 'XX',
    region: tz.includes('/') ? tz.split('/').slice(1).join(' ').replace(/_/g, ' ').slice(0, 80) : '',
  };
}

let geoPromise: Promise<GeoResolution> | null = null;

async function resolveVisitorGeography(): Promise<GeoResolution> {
  try {
    const cachedRaw = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as GeoResolution;
      if (
        parsed &&
        typeof parsed.country === 'string' &&
        parsed.country.length >= 2 &&
        typeof parsed.countryCode === 'string' &&
        /^[A-Z]{2}$/.test(parsed.countryCode)
      ) {
        return parsed;
      }
    }
  } catch {
    // Ignore cache parse error
  }

  if (geoPromise) return geoPromise;

  geoPromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2200);
      try {
        const res = await fetch('/api/analytics/geo', { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as {
            country?: string;
            countryCode?: string;
            region?: string;
          };
          if (
            typeof data.countryCode === 'string' &&
            /^[A-Z]{2}$/.test(data.countryCode) &&
            data.countryCode !== 'XX' &&
            typeof data.country === 'string' &&
            data.country.trim().length >= 2
          ) {
            const resolved: GeoResolution = {
              country: data.country.trim().slice(0, 80),
              countryCode: data.countryCode,
              region: typeof data.region === 'string' ? data.region.trim().slice(0, 80) : '',
            };
            try {
              sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(resolved));
            } catch {
              // Ignore storage quota
            }
            return resolved;
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // Fallback to browser timezone/locale
    }

    const fallback = resolveTimezoneGeoFallback();
    try {
      sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(fallback));
    } catch {
      // Ignore storage quota
    }
    return fallback;
  })();

  return geoPromise;
}

function getDateKeys(now: Date): { monthKey: string; dayKey: string; timezone: string } {
  const year = Math.min(2099, Math.max(2020, now.getFullYear()));
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  let timezone = 'UTC';
  try {
    timezone = (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC').slice(0, 64);
  } catch {
    timezone = 'UTC';
  }
  return {
    monthKey: `${year}-${month}`,
    dayKey: `${year}-${month}-${day}`,
    timezone: timezone || 'UTC',
  };
}

let lastTrackedPageKey = '';
let lastTrackedAtMs = 0;

export async function trackPageView(pageKey: string, pageTitle: string): Promise<void> {
  const safePageKey = (pageKey.replace(/[^a-zA-Z0-9_:-]/g, '_').slice(0, 128) || 'home');
  const safePageTitle = (pageTitle.trim().slice(0, 160) || 'Home');

  const nowMs = Date.now();
  if (safePageKey === lastTrackedPageKey && nowMs - lastTrackedAtMs < 1500) {
    return;
  }
  lastTrackedPageKey = safePageKey;
  lastTrackedAtMs = nowMs;

  const { sessionId, isNewSession } = getOrCreateSessionState();
  const visitorId = getOrCreateVisitorId();
  const { monthKey, dayKey, timezone } = getDateKeys(new Date(nowMs));
  const geo = await resolveVisitorGeography();
  const deviceType = detectDeviceType();
  const referrer = detectReferrerSource();
  const eventId = generateToken(`evt_${nowMs.toString(36)}`);

  try {
    await setDoc(doc(db, 'analytics_events', eventId), {
      eventId,
      sessionId,
      visitorId,
      isNewSession,
      pageKey: safePageKey,
      pageTitle: safePageTitle,
      monthKey,
      dayKey,
      country: geo.country.slice(0, 80) || 'Unknown',
      countryCode: /^[A-Z]{2}$/.test(geo.countryCode) ? geo.countryCode : 'XX',
      region: geo.region.slice(0, 80),
      timezone,
      deviceType,
      referrer,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      return;
    }
    console.warn('Analytics tracking skipped:', error);
  }
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function parseAnalyticsDoc(docId: string, data: Record<string, unknown>): AnalyticsEventRecord | null {
  const sessionId = typeof data.sessionId === 'string' ? data.sessionId : '';
  const visitorId = typeof data.visitorId === 'string' ? data.visitorId : sessionId;
  const pageKey = typeof data.pageKey === 'string' ? data.pageKey : '';
  const pageTitle = typeof data.pageTitle === 'string' ? data.pageTitle : pageKey;
  const monthKey = typeof data.monthKey === 'string' ? data.monthKey : '';
  const dayKey = typeof data.dayKey === 'string' ? data.dayKey : '';
  if (!sessionId || !pageKey || !monthKey || !dayKey) return null;

  const deviceRaw = data.deviceType;
  const deviceType: DeviceType =
    deviceRaw === 'mobile' || deviceRaw === 'tablet' || deviceRaw === 'desktop' ? deviceRaw : 'desktop';

  return {
    eventId: typeof data.eventId === 'string' ? data.eventId : docId,
    sessionId,
    visitorId,
    isNewSession: Boolean(data.isNewSession),
    pageKey,
    pageTitle,
    monthKey,
    dayKey,
    country: typeof data.country === 'string' && data.country ? data.country : 'Unknown',
    countryCode: typeof data.countryCode === 'string' && /^[A-Z]{2}$/.test(data.countryCode) ? data.countryCode : 'XX',
    region: typeof data.region === 'string' ? data.region : '',
    timezone: typeof data.timezone === 'string' ? data.timezone : 'UTC',
    deviceType,
    referrer: typeof data.referrer === 'string' && data.referrer ? data.referrer : 'Direct',
    createdAtMs: timestampToMs(data.createdAt),
  };
}

export function subscribeAnalyticsEvents(
  onData: (events: AnalyticsEventRecord[]) => void,
  onError: (err: Error) => void,
  maxEvents = 2500
): () => void {
  const analyticsQuery = query(
    collection(db, 'analytics_events'),
    orderBy('createdAt', 'desc'),
    limit(maxEvents)
  );

  return onSnapshot(
    analyticsQuery,
    snapshot => {
      const records: AnalyticsEventRecord[] = [];
      snapshot.forEach(docSnap => {
        const parsed = parseAnalyticsDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) records.push(parsed);
      });
      onData(records);
    },
    error => {
      if (isFirestoreOfflineError(error)) {
        onError(new Error('Analytics unavailable while offline.'));
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, 'analytics_events');
      } catch (structuredErr) {
        onError(structuredErr instanceof Error ? structuredErr : new Error('Failed to load analytics.'));
      }
    }
  );
}

export async function fetchAnalyticsEvents(maxEvents = 2500): Promise<AnalyticsEventRecord[]> {
  try {
    const analyticsQuery = query(
      collection(db, 'analytics_events'),
      orderBy('createdAt', 'desc'),
      limit(maxEvents)
    );
    const snap = await getDocs(analyticsQuery);
    const records: AnalyticsEventRecord[] = [];
    snap.forEach(docSnap => {
      const parsed = parseAnalyticsDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (parsed) records.push(parsed);
    });
    return records;
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      throw new Error('Analytics unavailable while offline.');
    }
    handleFirestoreError(error, OperationType.LIST, 'analytics_events');
  }
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', {
    month: short ? 'short' : 'long',
    year: short ? '2-digit' : 'numeric',
  });
}

function getRecentMonthKeys(count: number, now = new Date()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

export function buildAnalyticsSummary(
  allEvents: AnalyticsEventRecord[],
  selectedMonth: string | 'all' = 'all',
  monthWindow: 6 | 12 = 6
): AnalyticsSummary {
  const now = new Date();
  const { monthKey: currentMonthKey, dayKey: todayKey } = getDateKeys(now);

  const monthSet = new Set<string>([currentMonthKey]);
  allEvents.forEach(ev => monthSet.add(ev.monthKey));
  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  const scopedEvents =
    selectedMonth === 'all'
      ? allEvents
      : allEvents.filter(ev => ev.monthKey === selectedMonth);

  const sessionSet = new Set<string>();
  const visitorSessionMap = new Map<string, Set<string>>();
  const todaySessionSet = new Set<string>();
  let todayPageViews = 0;

  const pageMap = new Map<string, { pageTitle: string; views: number; sessions: Set<string> }>();
  const countryMap = new Map<
    string,
    { country: string; countryCode: string; regions: Set<string>; views: number; sessions: Set<string> }
  >();
  const deviceMap = new Map<DeviceType, { views: number; sessions: Set<string> }>([
    ['mobile', { views: 0, sessions: new Set() }],
    ['desktop', { views: 0, sessions: new Set() }],
    ['tablet', { views: 0, sessions: new Set() }],
  ]);
  const referrerMap = new Map<string, { views: number; sessions: Set<string> }>();

  for (const ev of scopedEvents) {
    sessionSet.add(ev.sessionId);

    const vSessions = visitorSessionMap.get(ev.visitorId) || new Set<string>();
    vSessions.add(ev.sessionId);
    visitorSessionMap.set(ev.visitorId, vSessions);

    if (ev.dayKey === todayKey) {
      todayPageViews++;
      todaySessionSet.add(ev.sessionId);
    }

    const existingPage = pageMap.get(ev.pageKey) || {
      pageTitle: ev.pageTitle,
      views: 0,
      sessions: new Set<string>(),
    };
    existingPage.views++;
    existingPage.sessions.add(ev.sessionId);
    if (ev.pageTitle && ev.pageTitle !== ev.pageKey) {
      existingPage.pageTitle = ev.pageTitle;
    }
    pageMap.set(ev.pageKey, existingPage);

    const countryGroupKey = `${ev.countryCode}::${ev.country}`;
    const existingGeo = countryMap.get(countryGroupKey) || {
      country: ev.country,
      countryCode: ev.countryCode,
      regions: new Set<string>(),
      views: 0,
      sessions: new Set<string>(),
    };
    existingGeo.views++;
    existingGeo.sessions.add(ev.sessionId);
    if (ev.region) existingGeo.regions.add(ev.region);
    countryMap.set(countryGroupKey, existingGeo);

    const devEntry = deviceMap.get(ev.deviceType)!;
    devEntry.views++;
    devEntry.sessions.add(ev.sessionId);

    const refEntry = referrerMap.get(ev.referrer) || { views: 0, sessions: new Set<string>() };
    refEntry.views++;
    refEntry.sessions.add(ev.sessionId);
    referrerMap.set(ev.referrer, refEntry);
  }

  const totalVisits = sessionSet.size;
  const totalPageViews = scopedEvents.length;
  const uniqueVisitors = visitorSessionMap.size;
  const returningVisitors = Array.from(visitorSessionMap.values()).filter(s => s.size > 1).length;
  const pagesPerVisit = totalVisits > 0 ? Number((totalPageViews / totalVisits).toFixed(1)) : 0;

  // Monthly aggregates from ALL events (for trend chart & MoM comparison)
  const monthBuckets = new Map<
    string,
    { sessions: Set<string>; visitors: Set<string>; views: number }
  >();
  for (const ev of allEvents) {
    const b = monthBuckets.get(ev.monthKey) || {
      sessions: new Set<string>(),
      visitors: new Set<string>(),
      views: 0,
    };
    b.views++;
    b.sessions.add(ev.sessionId);
    b.visitors.add(ev.visitorId);
    monthBuckets.set(ev.monthKey, b);
  }

  const recentKeys = getRecentMonthKeys(monthWindow, now);
  const monthlySeries: MonthlyAnalyticsPoint[] = recentKeys.map(mk => {
    const b = monthBuckets.get(mk);
    return {
      monthKey: mk,
      label: formatMonthLabel(mk, false),
      shortLabel: formatMonthLabel(mk, true),
      visits: b ? b.sessions.size : 0,
      pageViews: b ? b.views : 0,
      uniqueVisitors: b ? b.visitors.size : 0,
    };
  });

  const referenceMonthKey = selectedMonth === 'all' ? currentMonthKey : selectedMonth;
  const [refY, refM] = referenceMonthKey.split('-').map(Number);
  const prevDate = new Date(refY, refM - 2, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const currentBucket = monthBuckets.get(referenceMonthKey);
  const previousBucket = monthBuckets.get(prevMonthKey);
  const currentMonthVisits = currentBucket ? currentBucket.sessions.size : 0;
  const currentMonthPageViews = currentBucket ? currentBucket.views : 0;
  const previousMonthVisits = previousBucket ? previousBucket.sessions.size : 0;
  const monthGrowthPct =
    previousMonthVisits > 0
      ? Math.round(((currentMonthVisits - previousMonthVisits) / previousMonthVisits) * 100)
      : null;

  const topPages: PageAnalyticsRow[] = Array.from(pageMap.entries())
    .map(([pageKey, p]) => ({
      pageKey,
      pageTitle: p.pageTitle,
      views: p.views,
      visits: p.sessions.size,
      sharePct: totalPageViews > 0 ? Math.round((p.views / totalPageViews) * 100) : 0,
    }))
    .sort((a, b) => b.views - a.views || b.visits - a.visits);

  const geography: GeographyAnalyticsRow[] = Array.from(countryMap.values())
    .map(g => ({
      country: g.country,
      countryCode: g.countryCode,
      regions: Array.from(g.regions).slice(0, 4),
      visits: g.sessions.size,
      views: g.views,
      sharePct: totalVisits > 0 ? Math.round((g.sessions.size / totalVisits) * 100) : 0,
    }))
    .sort((a, b) => b.visits - a.visits || b.views - a.views);

  const deviceLabels: Record<DeviceType, string> = {
    mobile: 'Mobile',
    desktop: 'Desktop',
    tablet: 'Tablet',
  };

  const devices: DeviceAnalyticsRow[] = (['mobile', 'desktop', 'tablet'] as DeviceType[])
    .map(dt => {
      const entry = deviceMap.get(dt)!;
      return {
        deviceType: dt,
        label: deviceLabels[dt],
        visits: entry.sessions.size,
        views: entry.views,
        sharePct: totalVisits > 0 ? Math.round((entry.sessions.size / totalVisits) * 100) : 0,
      };
    })
    .sort((a, b) => b.visits - a.visits);

  const referrers: ReferrerAnalyticsRow[] = Array.from(referrerMap.entries())
    .map(([source, r]) => ({
      source,
      visits: r.sessions.size,
      views: r.views,
      sharePct: totalVisits > 0 ? Math.round((r.sessions.size / totalVisits) * 100) : 0,
    }))
    .sort((a, b) => b.visits - a.visits || b.views - a.views);

  return {
    totalVisits,
    totalPageViews,
    uniqueVisitors,
    pagesPerVisit,
    returningVisitors,
    todayVisits: todaySessionSet.size,
    todayPageViews,
    currentMonthKey: referenceMonthKey,
    currentMonthVisits,
    currentMonthPageViews,
    previousMonthVisits,
    monthGrowthPct,
    activeCountriesCount: geography.filter(g => g.country !== 'Unknown').length || geography.length,
    topCountryName: geography[0]?.country || 'No data yet',
    topPageTitle: topPages[0]?.pageTitle || 'No data yet',
    availableMonths,
    monthlySeries,
    topPages,
    geography,
    devices,
    referrers,
    recentEvents: scopedEvents.slice(0, 12),
  };
}
