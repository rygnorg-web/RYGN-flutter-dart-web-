import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  isValidHeroImageUrl,
  OperationType,
} from '../firebase';
import {
  CMS_REGISTRY,
  CMS_REGISTRY_MAP,
  CmsContentType,
  CmsPageId,
  validateCmsValue,
} from '../cms/contentRegistry';
import type { CloudinaryUploadResult } from '../services/cloudinary';
import { useFirebase } from './FirebaseContext';

const PUBLISHED_CACHE_KEY = 'rygn_cms_published_cache_v1';
const CUSTOM_PAGES_CACHE_KEY = 'rygn_custom_pages_cache_v1';

export type CustomPageKind = 'page' | 'subpage';
export type MediaAssetTargetType = 'cms_item' | 'custom_page' | 'news_article' | 'board_member';

export interface CustomPageRecord {
  pageDocId: string;
  kind: CustomPageKind;
  parentKey: string;
  title: string;
  subtitle: string;
  bodyText: string;
  mediaUrl: string;
  sortOrder: number;
  isPublic: boolean;
  updatedBy: string;
  updatedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CreateCustomPageInput {
  kind: CustomPageKind;
  parentKey: string;
  title: string;
  subtitle?: string;
  bodyText?: string;
  mediaUrl?: string;
}

export interface UpdateCustomPagePatch {
  parentKey?: string;
  title?: string;
  subtitle?: string;
  bodyText?: string;
  mediaUrl?: string;
  sortOrder?: number;
}

export interface CmsPublishedRecord {
  itemId: string;
  pageId: CmsPageId;
  sectionId: string;
  contentType: CmsContentType;
  value: string;
  isPublic: boolean;
  updatedBy: string;
  updatedByEmail: string;
  updatedAtMs: number;
}

export interface CmsDraftRecord {
  itemId: string;
  pageId: CmsPageId;
  sectionId: string;
  contentType: CmsContentType;
  draftValue: string;
  updatedBy: string;
  updatedByEmail: string;
  updatedAtMs: number;
}

export interface CmsHistoryRecord {
  historyId: string;
  itemId: string;
  pageId: CmsPageId;
  sectionId: string;
  contentType: CmsContentType;
  action: 'draft' | 'publish' | 'restore';
  previousValue: string;
  newValue: string;
  updatedBy: string;
  updatedByEmail: string;
  createdAtMs: number;
}

interface CmsContextValue {
  publishedMap: Record<string, string>;
  publishedMeta: Record<string, CmsPublishedRecord>;
  legacyMap: Record<string, string>;
  draftsMap: Record<string, CmsDraftRecord>;
  history: CmsHistoryRecord[];
  customPages: CustomPageRecord[];
  cmsLoading: boolean;
  adminDataLoading: boolean;
  cmsError: string | null;
  editMode: boolean;
  setEditMode: (enabled: boolean) => void;
  adminDashboardOpen: boolean;
  setAdminDashboardOpen: (open: boolean) => void;
  activeInlineItemId: string | null;
  openInlineEdit: (itemId: string) => void;
  closeInlineEdit: () => void;
  pendingInlineMedia: { itemId: string; file: File } | null;
  openInlineMediaFile: (itemId: string, file: File) => void;
  clearInlineMediaFile: () => void;
  getPublished: (itemId: string) => string;
  getDraftValue: (itemId: string) => string | undefined;
  getEffectiveValue: (itemId: string, useDraft?: boolean) => string;
  pendingDraftCount: (pageId?: CmsPageId) => number;
  clearCmsError: () => void;
  refreshAdminData: () => Promise<void>;
  saveDraft: (itemId: string, value: string) => Promise<void>;
  discardDraft: (itemId: string) => Promise<void>;
  publishItem: (itemId: string, overrideValue?: string) => Promise<void>;
  publishAllDrafts: (pageId?: CmsPageId) => Promise<number>;
  restoreValue: (itemId: string, value: string, mode: 'draft' | 'publish') => Promise<void>;
  resetItemToDefault: (itemId: string) => Promise<void>;
  createCustomPage: (input: CreateCustomPageInput) => Promise<CustomPageRecord>;
  updateCustomPage: (pageDocId: string, patch: UpdateCustomPagePatch) => Promise<void>;
  deleteCustomPage: (pageDocId: string) => Promise<void>;
  recordMediaAsset: (
    asset: CloudinaryUploadResult,
    target: { targetType: MediaAssetTargetType; targetId: string }
  ) => Promise<string | null>;
}

const CmsContext = createContext<CmsContextValue | undefined>(undefined);

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

function loadCachedPublished(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PUBLISHED_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore invalid local cache
  }
  return {};
}

function saveCachedPublished(map: Record<string, string>) {
  try {
    localStorage.setItem(PUBLISHED_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeCustomPageTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

const RESERVED_BUILTIN_PAGE_TITLES = new Set([
  'home',
  'about us',
  'our work',
  'news',
  'work with us',
  'membership',
  'rygn membership',
  'donate',
  'donate now',
  'donations & support',
  'mission & vision',
  'our goal & mission',
  'leadership',
  'our people',
  'youth education',
  'humanitarian relief',
  'latest news',
  'media & press',
  'publications & reports',
  'meet our board',
  'our organisation & governance',
  'our approach',
  'focus countries',
  'focus countries & regional chapters',
  'careers & volunteering',
  'tenders & partnerships',
  'privacy policy',
  'transparency',
  'transparency & accountability',
  'imprint',
]);

function deduplicateCustomPages(pages: CustomPageRecord[]): CustomPageRecord[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const unique: CustomPageRecord[] = [];
  for (const page of pages) {
    if (!page.pageDocId || seenIds.has(page.pageDocId)) continue;
    const scopeKey = `${page.kind}::${page.parentKey}::${normalizeCustomPageTitle(page.title)}`;
    if (seenKeys.has(scopeKey)) continue;
    seenIds.add(page.pageDocId);
    seenKeys.add(scopeKey);
    unique.push(page);
  }
  return unique;
}

function loadCachedCustomPages(): CustomPageRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PAGES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return deduplicateCustomPages(parsed as CustomPageRecord[]);
    }
  } catch {
    // Ignore invalid local cache
  }
  return [];
}

function saveCachedCustomPages(pages: CustomPageRecord[]) {
  try {
    localStorage.setItem(CUSTOM_PAGES_CACHE_KEY, JSON.stringify(pages));
  } catch {
    // Ignore storage quota errors
  }
}

export const CmsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady, isAdmin, canEditContent, canPublishContent } = useFirebase();

  const [publishedMeta, setPublishedMeta] = useState<Record<string, CmsPublishedRecord>>({});
  const [publishedMap, setPublishedMap] = useState<Record<string, string>>(() => loadCachedPublished());
  const [legacyMap, setLegacyMap] = useState<Record<string, string>>({});
  const [draftsMap, setDraftsMap] = useState<Record<string, CmsDraftRecord>>({});
  const [history, setHistory] = useState<CmsHistoryRecord[]>([]);
  const [customPages, setCustomPages] = useState<CustomPageRecord[]>(() => loadCachedCustomPages());
  const [publishedLoaded, setPublishedLoaded] = useState(false);
  const [legacyLoaded, setLegacyLoaded] = useState(false);
  const [customPagesLoaded, setCustomPagesLoaded] = useState(false);
  const [cmsLoadingTimedOut, setCmsLoadingTimedOut] = useState(false);
  const cmsLoading = !cmsLoadingTimedOut && (!publishedLoaded || !legacyLoaded || !customPagesLoaded);
  const [adminDataLoading, setAdminDataLoading] = useState(false);
  const [cmsError, setCmsError] = useState<string | null>(null);
  const [editModeState, setEditModeState] = useState(false);
  const [adminDashboardOpenState, setAdminDashboardOpenState] = useState(false);
  const [activeInlineItemId, setActiveInlineItemId] = useState<string | null>(null);
  const [pendingInlineMedia, setPendingInlineMedia] = useState<{ itemId: string; file: File } | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const isVerifiedAdmin = Boolean(authReady && isAdmin && user && user.emailVerified);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setEditModeState(false);
      setAdminDashboardOpenState(false);
      setActiveInlineItemId(null);
      setPendingInlineMedia(null);
    } else if (!canEditContent) {
      setEditModeState(false);
      setActiveInlineItemId(null);
      setPendingInlineMedia(null);
    }
  }, [isVerifiedAdmin, canEditContent]);

  const editMode = isVerifiedAdmin && canEditContent && editModeState;
  const adminDashboardOpen = isVerifiedAdmin && adminDashboardOpenState;

  const setEditMode = useCallback(
    (enabled: boolean) => {
      if (!isVerifiedAdmin || !canEditContent) {
        setEditModeState(false);
        return;
      }
      setEditModeState(enabled);
    },
    [isVerifiedAdmin, canEditContent]
  );

  const setAdminDashboardOpen = useCallback(
    (open: boolean) => {
      if (!isVerifiedAdmin) {
        setAdminDashboardOpenState(false);
        return;
      }
      setAdminDashboardOpenState(open);
    },
    [isVerifiedAdmin]
  );

  const openInlineEdit = useCallback(
    (itemId: string) => {
      if (!isVerifiedAdmin || !canEditContent) return;
      setActiveInlineItemId(itemId);
    },
    [isVerifiedAdmin, canEditContent]
  );

  const closeInlineEdit = useCallback(() => {
    setActiveInlineItemId(null);
    setPendingInlineMedia(null);
  }, []);

  const openInlineMediaFile = useCallback(
    (itemId: string, file: File) => {
      if (!isVerifiedAdmin || !canEditContent) return;
      setPendingInlineMedia({ itemId, file });
      setActiveInlineItemId(itemId);
    },
    [isVerifiedAdmin, canEditContent]
  );

  const clearInlineMediaFile = useCallback(() => {
    setPendingInlineMedia(null);
  }, []);

  // Subscribe to public published CMS items + legacy config fallbacks
  useEffect(() => {
    let active = true;
    const safetyTimer = window.setTimeout(() => {
      if (active) {
        setCmsLoadingTimedOut(true);
      }
    }, 6000);

    const loadLegacyFallbacks = async () => {
      try {
        const [
          heroSnap,
          donateSnap,
          missionSnap,
          leadershipSnap,
          homeTextSnap,
          donateTextSnap,
          missionTextSnap,
          leadershipTextSnap,
        ] = await Promise.all([
          getDoc(doc(db, 'site_config', 'hero')),
          getDoc(doc(db, 'site_config', 'donate')),
          getDoc(doc(db, 'site_config', 'mission')),
          getDoc(doc(db, 'site_config', 'leadership')),
          getDoc(doc(db, 'page_texts', 'home')),
          getDoc(doc(db, 'page_texts', 'donate')),
          getDoc(doc(db, 'page_texts', 'mission')),
          getDoc(doc(db, 'page_texts', 'leadership')),
        ]);

        if (!active) return;

        const nextLegacy: Record<string, string> = {};
        if (heroSnap.exists()) {
          const url = heroSnap.data()?.imageUrl;
          if (typeof url === 'string' && isValidHeroImageUrl(url)) {
            nextLegacy.home_hero_banner = url;
          }
        }
        if (donateSnap.exists()) {
          const url = donateSnap.data()?.imageUrl;
          if (typeof url === 'string' && isValidHeroImageUrl(url)) {
            nextLegacy.donate_story_image = url;
          }
        }
        if (missionSnap.exists()) {
          const url = missionSnap.data()?.imageUrl;
          if (typeof url === 'string' && isValidHeroImageUrl(url)) {
            nextLegacy.mission_story_image = url;
          }
        }
        if (leadershipSnap.exists()) {
          const url = leadershipSnap.data()?.imageUrl;
          if (typeof url === 'string' && isValidHeroImageUrl(url)) {
            nextLegacy.leadership_story_image = url;
          }
        }
        if (homeTextSnap.exists()) {
          const data = homeTextSnap.data() as Record<string, unknown>;
          if (typeof data.title === 'string' && data.title.trim()) nextLegacy.home_page_title = data.title;
          if (typeof data.aboutTitle === 'string' && data.aboutTitle.trim()) nextLegacy.home_about_box_title = data.aboutTitle;
          if (typeof data.aboutContent === 'string' && data.aboutContent.trim()) nextLegacy.home_about_box_content = data.aboutContent;
          if (typeof data.mainParagraph === 'string' && data.mainParagraph.trim()) nextLegacy.home_main_paragraph = data.mainParagraph;
          if (typeof data.reportsHeading === 'string' && data.reportsHeading.trim()) nextLegacy.home_policies_heading = data.reportsHeading;
        }
        if (donateTextSnap.exists()) {
          const data = donateTextSnap.data() as Record<string, unknown>;
          if (typeof data.title === 'string' && data.title.trim()) nextLegacy.donate_page_title = data.title;
          if (typeof data.storyText === 'string' && data.storyText.trim()) nextLegacy.donate_story_text = data.storyText;
        }
        if (missionTextSnap.exists()) {
          const data = missionTextSnap.data() as Record<string, unknown>;
          if (typeof data.title === 'string' && data.title.trim()) nextLegacy.mission_page_title = data.title;
          if (typeof data.storyText === 'string' && data.storyText.trim()) nextLegacy.mission_story_text = data.storyText;
        }
        if (leadershipTextSnap.exists()) {
          const data = leadershipTextSnap.data() as Record<string, unknown>;
          if (typeof data.title === 'string' && data.title.trim()) nextLegacy.leadership_page_title = data.title;
          if (typeof data.storyText === 'string' && data.storyText.trim()) nextLegacy.leadership_story_text = data.storyText;
        }

        setLegacyMap(nextLegacy);
      } catch (error) {
        if (isFirestoreOfflineError(error)) {
          console.warn('Firestore legacy config unreachable while offline; using defaults/cache.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.GET, 'site_config/hero');
        } catch (structuredError) {
          if (active && structuredError instanceof Error) {
            setFatalError(structuredError);
          }
        }
      } finally {
        if (active) {
          setLegacyLoaded(true);
        }
      }
    };

    void loadLegacyFallbacks();

    const publishedQuery = query(collection(db, 'cms_published'), where('isPublic', '==', true));
    const unsubscribePublished = onSnapshot(
      publishedQuery,
      snapshot => {
        if (!active) return;
        const nextMeta: Record<string, CmsPublishedRecord> = {};
        const nextValues: Record<string, string> = {};

        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          const itemId = typeof data.itemId === 'string' ? data.itemId : docSnap.id;
          const reg = CMS_REGISTRY_MAP[itemId];
          if (!reg) return;
          if (typeof data.value !== 'string') return;
          if (validateCmsValue(reg.contentType, data.value) !== null) return;

          nextValues[itemId] = data.value;
          nextMeta[itemId] = {
            itemId,
            pageId: data.pageId as CmsPageId,
            sectionId: String(data.sectionId || reg.sectionId),
            contentType: data.contentType as CmsContentType,
            value: data.value,
            isPublic: Boolean(data.isPublic),
            updatedBy: String(data.updatedBy || ''),
            updatedByEmail: String(data.updatedByEmail || ''),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });

        setPublishedMeta(nextMeta);
        setPublishedMap(nextValues);
        saveCachedPublished(nextValues);
        setPublishedLoaded(true);
      },
      error => {
        if (!active) return;
        setPublishedLoaded(true);
        if (isFirestoreOfflineError(error)) {
          console.warn('Firestore live CMS listener offline; displaying cached/default content.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, 'cms_published');
        } catch (structuredError) {
          if (active && structuredError instanceof Error) {
            setFatalError(structuredError);
          }
        }
      }
    );

    const customPagesQuery = query(collection(db, 'custom_pages'), where('isPublic', '==', true));
    const unsubscribeCustomPages = onSnapshot(
      customPagesQuery,
      snapshot => {
        if (!active) return;
        const nextPages: CustomPageRecord[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          const pageDocId = typeof data.pageDocId === 'string' ? data.pageDocId : docSnap.id;
          const kind = data.kind === 'page' || data.kind === 'subpage' ? data.kind : null;
          if (!kind) return;
          if (typeof data.title !== 'string' || !data.title.trim()) return;

          nextPages.push({
            pageDocId,
            kind,
            parentKey: typeof data.parentKey === 'string' && data.parentKey ? data.parentKey : 'root',
            title: data.title,
            subtitle: typeof data.subtitle === 'string' ? data.subtitle : '',
            bodyText: typeof data.bodyText === 'string' ? data.bodyText : '',
            mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : '',
            sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
            isPublic: Boolean(data.isPublic),
            updatedBy: String(data.updatedBy || ''),
            updatedByEmail: String(data.updatedByEmail || ''),
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          });
        });

        nextPages.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAtMs - b.createdAtMs);
        const uniquePages = deduplicateCustomPages(nextPages);
        setCustomPages(uniquePages);
        saveCachedCustomPages(uniquePages);
        setCustomPagesLoaded(true);
      },
      error => {
        if (!active) return;
        setCustomPagesLoaded(true);
        if (isFirestoreOfflineError(error)) {
          console.warn('Firestore custom pages listener offline; displaying cached pages.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, 'custom_pages');
        } catch (structuredError) {
          if (active && structuredError instanceof Error) {
            setFatalError(structuredError);
          }
        }
      }
    );

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      unsubscribePublished();
      unsubscribeCustomPages();
    };
  }, []);

  const refreshAdminData = useCallback(async () => {
    if (!authReady || !isAdmin || !user || !user.emailVerified || !user.email) {
      setDraftsMap({});
      setHistory([]);
      return;
    }

    setAdminDataLoading(true);
    setCmsError(null);
    try {
      const draftResults = await Promise.all(
        CMS_REGISTRY.map(async item => {
          const snap = await getDoc(doc(db, 'cms_drafts', item.id));
          return { item, snap };
        })
      );

      const nextDrafts: Record<string, CmsDraftRecord> = {};
      for (const { item, snap } of draftResults) {
        if (!snap.exists()) continue;
        const data = snap.data();
        if (typeof data.draftValue !== 'string') continue;
        nextDrafts[item.id] = {
          itemId: item.id,
          pageId: item.pageId,
          sectionId: item.sectionId,
          contentType: item.contentType,
          draftValue: data.draftValue,
          updatedBy: String(data.updatedBy || ''),
          updatedByEmail: String(data.updatedByEmail || ''),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      }
      setDraftsMap(nextDrafts);

      const historyQuery =
        user.email === BOOTSTRAPPED_ADMIN_EMAIL
          ? collection(db, 'cms_history')
          : query(collection(db, 'cms_history'), where('updatedBy', '==', user.uid));
      const historySnap = await getDocs(historyQuery);
      const nextHistory: CmsHistoryRecord[] = [];
      historySnap.forEach(docSnap => {
        const data = docSnap.data();
        nextHistory.push({
          historyId: docSnap.id,
          itemId: String(data.itemId || ''),
          pageId: (data.pageId as CmsPageId) || 'home',
          sectionId: String(data.sectionId || ''),
          contentType: (data.contentType as CmsContentType) || 'text',
          action: (data.action as 'draft' | 'publish' | 'restore') || 'publish',
          previousValue: String(data.previousValue || ''),
          newValue: String(data.newValue || ''),
          updatedBy: String(data.updatedBy || ''),
          updatedByEmail: String(data.updatedByEmail || ''),
          createdAtMs: timestampToMs(data.createdAt),
        });
      });
      nextHistory.sort((a, b) => b.createdAtMs - a.createdAtMs);
      setHistory(nextHistory);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to load admin drafts and history.';
      setCmsError(msg);
      try {
        handleFirestoreError(error, OperationType.GET, 'cms_drafts');
      } catch (structuredError) {
        console.warn('Admin CMS data fetch error:', structuredError);
      }
    } finally {
      setAdminDataLoading(false);
    }
  }, [authReady, isAdmin, user]);

  useEffect(() => {
    void refreshAdminData();
  }, [refreshAdminData]);

  const getPublished = useCallback(
    (itemId: string): string => {
      if (Object.prototype.hasOwnProperty.call(publishedMap, itemId)) {
        return publishedMap[itemId];
      }
      if (Object.prototype.hasOwnProperty.call(legacyMap, itemId)) {
        return legacyMap[itemId];
      }
      return CMS_REGISTRY_MAP[itemId]?.defaultValue ?? '';
    },
    [publishedMap, legacyMap]
  );

  const getDraftValue = useCallback(
    (itemId: string): string | undefined => {
      if (!authReady || !isAdmin) return undefined;
      return draftsMap[itemId]?.draftValue;
    },
    [authReady, isAdmin, draftsMap]
  );

  const getEffectiveValue = useCallback(
    (itemId: string, useDraft = false): string => {
      if (useDraft && authReady && isAdmin && draftsMap[itemId]) {
        return draftsMap[itemId].draftValue;
      }
      return getPublished(itemId);
    },
    [authReady, isAdmin, draftsMap, getPublished]
  );

  const pendingDraftCount = useCallback(
    (pageId?: CmsPageId): number => {
      if (!authReady || !isAdmin) return 0;
      return Object.values(draftsMap).filter(d => !pageId || d.pageId === pageId).length;
    },
    [authReady, isAdmin, draftsMap]
  );

  const requireVerifiedAdmin = useCallback(() => {
    if (!authReady || !isAdmin || !user || !user.emailVerified || !user.email) {
      throw new Error('Unauthorized: Verified team authentication is required.');
    }
    return {
      uid: user.uid,
      email: user.email,
    };
  }, [authReady, isAdmin, user]);

  const requireEditPermission = useCallback(() => {
    const identity = requireVerifiedAdmin();
    if (!canEditContent) {
      throw new Error('Viewers have read-only access and cannot modify content.');
    }
    return identity;
  }, [requireVerifiedAdmin, canEditContent]);

  const requirePublishPermission = useCallback(() => {
    const identity = requireVerifiedAdmin();
    if (!canPublishContent) {
      throw new Error('Contributors can save drafts; an Admin or Editor is required to publish live.');
    }
    return identity;
  }, [requireVerifiedAdmin, canPublishContent]);

  const recordHistory = useCallback(
    async (
      itemId: string,
      action: 'draft' | 'publish' | 'restore',
      previousValue: string,
      newValue: string
    ) => {
      const admin = requireVerifiedAdmin();
      const item = CMS_REGISTRY_MAP[itemId];
      if (!item) return;

      const truncatedPrev = previousValue.slice(0, 750000);
      const docRef = await addDoc(collection(db, 'cms_history'), {
        itemId: item.id,
        pageId: item.pageId,
        sectionId: item.sectionId,
        contentType: item.contentType,
        action,
        previousValue: truncatedPrev,
        newValue,
        updatedBy: admin.uid,
        updatedByEmail: admin.email,
        createdAt: serverTimestamp(),
      });

      const entry: CmsHistoryRecord = {
        historyId: docRef.id,
        itemId: item.id,
        pageId: item.pageId,
        sectionId: item.sectionId,
        contentType: item.contentType,
        action,
        previousValue: truncatedPrev,
        newValue,
        updatedBy: admin.uid,
        updatedByEmail: admin.email,
        createdAtMs: Date.now(),
      };
      setHistory(prev => [entry, ...prev]);
    },
    [requireVerifiedAdmin]
  );

  const saveDraft = useCallback(
    async (itemId: string, rawValue: string) => {
      const admin = requireEditPermission();
      const item = CMS_REGISTRY_MAP[itemId];
      if (!item) throw new Error(`Unknown content item: ${itemId}`);

      const value = item.contentType === 'text' ? rawValue : rawValue.trim();
      const validationError = validateCmsValue(item.contentType, value);
      if (validationError) {
        throw new Error(validationError);
      }

      const previousValue = draftsMap[itemId]?.draftValue ?? getPublished(itemId);
      const draftPath = `cms_drafts/${itemId}`;
      try {
        await setDoc(doc(db, 'cms_drafts', itemId), {
          itemId: item.id,
          pageId: item.pageId,
          sectionId: item.sectionId,
          contentType: item.contentType,
          draftValue: value,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          updatedAt: serverTimestamp(),
        });

        setDraftsMap(prev => ({
          ...prev,
          [itemId]: {
            itemId: item.id,
            pageId: item.pageId,
            sectionId: item.sectionId,
            contentType: item.contentType,
            draftValue: value,
            updatedBy: admin.uid,
            updatedByEmail: admin.email,
            updatedAtMs: Date.now(),
          },
        }));

        await recordHistory(itemId, 'draft', previousValue, value);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, draftPath);
      }
    },
    [requireEditPermission, draftsMap, getPublished, recordHistory]
  );

  const discardDraft = useCallback(
    async (itemId: string) => {
      requirePublishPermission();
      const draftPath = `cms_drafts/${itemId}`;
      try {
        await deleteDoc(doc(db, 'cms_drafts', itemId));
        setDraftsMap(prev => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, draftPath);
      }
    },
    [requirePublishPermission]
  );

  const publishItem = useCallback(
    async (itemId: string, overrideValue?: string) => {
      const admin = requirePublishPermission();
      const item = CMS_REGISTRY_MAP[itemId];
      if (!item) throw new Error(`Unknown content item: ${itemId}`);

      const candidate =
        overrideValue !== undefined
          ? overrideValue
          : draftsMap[itemId]?.draftValue ?? getPublished(itemId);
      const value = item.contentType === 'text' ? candidate : candidate.trim();

      const validationError = validateCmsValue(item.contentType, value);
      if (validationError) {
        throw new Error(validationError);
      }

      const previousPublished = getPublished(itemId);
      const pubPath = `cms_published/${itemId}`;

      try {
        await setDoc(doc(db, 'cms_published', itemId), {
          itemId: item.id,
          pageId: item.pageId,
          sectionId: item.sectionId,
          contentType: item.contentType,
          value,
          isPublic: true,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          updatedAt: serverTimestamp(),
        });

        if (draftsMap[itemId]) {
          await deleteDoc(doc(db, 'cms_drafts', itemId));
          setDraftsMap(prev => {
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        }

        await recordHistory(itemId, 'publish', previousPublished, value);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, pubPath);
      }
    },
    [requireVerifiedAdmin, draftsMap, getPublished, recordHistory]
  );

  const publishAllDrafts = useCallback(
    async (pageId?: CmsPageId): Promise<number> => {
      requirePublishPermission();
      const targetDrafts = Object.values(draftsMap).filter(d => !pageId || d.pageId === pageId);
      let count = 0;
      for (const draft of targetDrafts) {
        await publishItem(draft.itemId, draft.draftValue);
        count += 1;
      }
      return count;
    },
    [requirePublishPermission, draftsMap, publishItem]
  );

  const restoreValue = useCallback(
    async (itemId: string, rawValue: string, mode: 'draft' | 'publish') => {
      const admin = mode === 'publish' ? requirePublishPermission() : requireEditPermission();
      const item = CMS_REGISTRY_MAP[itemId];
      if (!item) throw new Error(`Unknown content item: ${itemId}`);

      const value = item.contentType === 'text' ? rawValue : rawValue.trim();
      const validationError = validateCmsValue(item.contentType, value);
      if (validationError) {
        throw new Error(validationError);
      }

      const previousValue = mode === 'publish' ? getPublished(itemId) : draftsMap[itemId]?.draftValue ?? getPublished(itemId);

      if (mode === 'draft') {
        await setDoc(doc(db, 'cms_drafts', itemId), {
          itemId: item.id,
          pageId: item.pageId,
          sectionId: item.sectionId,
          contentType: item.contentType,
          draftValue: value,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          updatedAt: serverTimestamp(),
        });
        setDraftsMap(prev => ({
          ...prev,
          [itemId]: {
            itemId: item.id,
            pageId: item.pageId,
            sectionId: item.sectionId,
            contentType: item.contentType,
            draftValue: value,
            updatedBy: admin.uid,
            updatedByEmail: admin.email,
            updatedAtMs: Date.now(),
          },
        }));
      } else {
        await setDoc(doc(db, 'cms_published', itemId), {
          itemId: item.id,
          pageId: item.pageId,
          sectionId: item.sectionId,
          contentType: item.contentType,
          value,
          isPublic: true,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          updatedAt: serverTimestamp(),
        });
        if (draftsMap[itemId]) {
          await deleteDoc(doc(db, 'cms_drafts', itemId));
          setDraftsMap(prev => {
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        }
      }

      await recordHistory(itemId, 'restore', previousValue, value);
    },
    [requireVerifiedAdmin, draftsMap, getPublished, recordHistory]
  );

  const resetItemToDefault = useCallback(
    async (itemId: string) => {
      requirePublishPermission();
      try {
        await deleteDoc(doc(db, 'cms_published', itemId));
        if (draftsMap[itemId]) {
          await deleteDoc(doc(db, 'cms_drafts', itemId));
          setDraftsMap(prev => {
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `cms_published/${itemId}`);
      }
    },
    [requirePublishPermission, draftsMap]
  );

  const createCustomPage = useCallback(
    async (input: CreateCustomPageInput): Promise<CustomPageRecord> => {
      const admin = requirePublishPermission();
      const title = input.title.trim();
      if (!title || title.length > 200) {
        throw new Error('Title is required and must be 200 characters or fewer.');
      }

      const subtitle = (input.subtitle ?? '').trim().slice(0, 500);
      const bodyText = (input.bodyText ?? '').slice(0, 100000);
      const mediaUrl = (input.mediaUrl ?? '').trim();
      if (mediaUrl && !isValidHeroImageUrl(mediaUrl)) {
        throw new Error('Media URL must be a valid HTTPS link or uploaded image.');
      }

      const sanitizedParent =
        input.kind === 'page'
          ? 'root'
          : (input.parentKey || 'about').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      if (input.kind === 'subpage' && (!sanitizedParent || sanitizedParent === 'root')) {
        throw new Error('Subpages must belong to a valid parent page.');
      }

      const normalizedTitle = normalizeCustomPageTitle(title);
      if (input.kind === 'page' && RESERVED_BUILTIN_PAGE_TITLES.has(normalizedTitle)) {
        throw new Error(
          `A built-in page named "${title}" already exists. Please use a unique page title.`
        );
      }
      const duplicateExisting = customPages.some(
        p =>
          p.kind === input.kind &&
          p.parentKey === sanitizedParent &&
          normalizeCustomPageTitle(p.title) === normalizedTitle
      );
      if (duplicateExisting) {
        throw new Error(
          `A ${input.kind === 'page' ? 'page' : 'subpage'} named "${title}" already exists. No duplicate pages are allowed.`
        );
      }

      const randomSuffix = Math.random().toString(36).slice(2, 7);
      const pageDocId = `custom_${input.kind}_${Date.now()}_${randomSuffix}`;
      const nextSortOrder =
        customPages.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 10;

      const docPath = `custom_pages/${pageDocId}`;
      try {
        await setDoc(doc(db, 'custom_pages', pageDocId), {
          pageDocId,
          kind: input.kind,
          parentKey: sanitizedParent,
          title,
          subtitle,
          bodyText,
          mediaUrl,
          sortOrder: Math.min(100000, nextSortOrder),
          isPublic: true,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const created: CustomPageRecord = {
          pageDocId,
          kind: input.kind,
          parentKey: sanitizedParent,
          title,
          subtitle,
          bodyText,
          mediaUrl,
          sortOrder: Math.min(100000, nextSortOrder),
          isPublic: true,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        };

        setCustomPages(prev => {
          if (prev.some(p => p.pageDocId === pageDocId)) return prev;
          const next = [...prev, created].sort(
            (a, b) => a.sortOrder - b.sortOrder || a.createdAtMs - b.createdAtMs
          );
          saveCachedCustomPages(next);
          return next;
        });

        return created;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
        throw error;
      }
    },
    [requireVerifiedAdmin, customPages]
  );

  const updateCustomPage = useCallback(
    async (pageDocId: string, patch: UpdateCustomPagePatch) => {
      const admin = requirePublishPermission();
      const existingPage = customPages.find(p => p.pageDocId === pageDocId);
      if (!existingPage) {
        throw new Error('Custom page was not found.');
      }

      const nextTitle = (patch.title !== undefined ? patch.title : existingPage.title).trim();
      if (!nextTitle || nextTitle.length > 200) {
        throw new Error('Title is required and must be 200 characters or fewer.');
      }

      const nextSubtitle = (patch.subtitle !== undefined ? patch.subtitle : existingPage.subtitle)
        .trim()
        .slice(0, 500);
      const nextBodyText = (
        patch.bodyText !== undefined ? patch.bodyText : existingPage.bodyText
      ).slice(0, 100000);
      const nextMediaUrl = (
        patch.mediaUrl !== undefined ? patch.mediaUrl : existingPage.mediaUrl
      ).trim();
      if (nextMediaUrl && !isValidHeroImageUrl(nextMediaUrl)) {
        throw new Error('Media URL must be a valid HTTPS link or uploaded image.');
      }

      const nextParentKey =
        existingPage.kind === 'page'
          ? 'root'
          : (patch.parentKey ?? existingPage.parentKey)
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 100) || existingPage.parentKey;

      const normalizedNextTitle = normalizeCustomPageTitle(nextTitle);
      if (existingPage.kind === 'page' && RESERVED_BUILTIN_PAGE_TITLES.has(normalizedNextTitle)) {
        throw new Error(
          `A built-in page named "${nextTitle}" already exists. Please use a unique page title.`
        );
      }
      const duplicateTitle = customPages.some(
        p =>
          p.pageDocId !== pageDocId &&
          p.kind === existingPage.kind &&
          p.parentKey === nextParentKey &&
          normalizeCustomPageTitle(p.title) === normalizedNextTitle
      );
      if (duplicateTitle) {
        throw new Error(
          `A ${existingPage.kind === 'page' ? 'page' : 'subpage'} named "${nextTitle}" already exists. No duplicate pages are allowed.`
        );
      }

      const nextSortOrder =
        typeof patch.sortOrder === 'number'
          ? Math.max(0, Math.min(100000, patch.sortOrder))
          : existingPage.sortOrder;

      const docPath = `custom_pages/${pageDocId}`;
      try {
        await updateDoc(doc(db, 'custom_pages', pageDocId), {
          parentKey: nextParentKey,
          title: nextTitle,
          subtitle: nextSubtitle,
          bodyText: nextBodyText,
          mediaUrl: nextMediaUrl,
          sortOrder: nextSortOrder,
          isPublic: true,
          updatedBy: admin.uid,
          updatedByEmail: admin.email,
          updatedAt: serverTimestamp(),
        });

        setCustomPages(prev => {
          const next = prev.map(p =>
            p.pageDocId === pageDocId
              ? {
                  ...p,
                  parentKey: nextParentKey,
                  title: nextTitle,
                  subtitle: nextSubtitle,
                  bodyText: nextBodyText,
                  mediaUrl: nextMediaUrl,
                  sortOrder: nextSortOrder,
                  updatedBy: admin.uid,
                  updatedByEmail: admin.email,
                  updatedAtMs: Date.now(),
                }
              : p
          );
          saveCachedCustomPages(next);
          return next;
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
        throw error;
      }
    },
    [requirePublishPermission, customPages]
  );

  const deleteCustomPage = useCallback(
    async (pageDocId: string) => {
      requirePublishPermission();
      const docPath = `custom_pages/${pageDocId}`;
      try {
        const children = customPages.filter(
          p => p.kind === 'subpage' && p.parentKey === pageDocId
        );
        await deleteDoc(doc(db, 'custom_pages', pageDocId));
        for (const child of children) {
          await deleteDoc(doc(db, 'custom_pages', child.pageDocId));
        }

        setCustomPages(prev => {
          const next = prev.filter(
            p => p.pageDocId !== pageDocId && p.parentKey !== pageDocId
          );
          saveCachedCustomPages(next);
          return next;
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, docPath);
        throw error;
      }
    },
    [requirePublishPermission, customPages]
  );

  const recordMediaAsset = useCallback(
    async (
      asset: CloudinaryUploadResult,
      target: { targetType: MediaAssetTargetType; targetId: string }
    ): Promise<string | null> => {
      const admin = requirePublishPermission();
      const secureUrl = String(asset.secure_url || '').trim().slice(0, 2048);
      const publicId = String(asset.public_id || '').trim().slice(0, 300);
      if (!secureUrl || !/^https:\/\/[^\s]+$/i.test(secureUrl) || !publicId) {
        throw new Error('Cloudinary upload result is missing a valid HTTPS URL or public ID.');
      }

      const resourceType: 'image' | 'video' | 'raw' =
        asset.resource_type === 'video'
          ? 'video'
          : asset.resource_type === 'raw'
            ? 'raw'
            : 'image';
      const assetFolder = String(asset.asset_folder ?? 'rygn bucket').trim().slice(0, 128);
      const format = String(asset.format ?? '').trim().slice(0, 32);
      const width =
        typeof asset.width === 'number' && Number.isFinite(asset.width)
          ? Math.max(0, Math.min(100000, Math.round(asset.width)))
          : 0;
      const height =
        typeof asset.height === 'number' && Number.isFinite(asset.height)
          ? Math.max(0, Math.min(100000, Math.round(asset.height)))
          : 0;
      const bytes =
        typeof asset.bytes === 'number' && Number.isFinite(asset.bytes)
          ? Math.max(0, Math.min(10000000000, Math.round(asset.bytes)))
          : 0;
      const originalFilename = String(asset.original_filename ?? '').trim().slice(0, 300);
      const targetId =
        (target.targetId || 'unknown')
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 128) || 'unknown';

      const randomSuffix = Math.random().toString(36).slice(2, 8);
      const assetDocId = `asset_${Date.now()}_${randomSuffix}`;
      const docPath = `media_assets/${assetDocId}`;

      try {
        await setDoc(doc(db, 'media_assets', assetDocId), {
          assetDocId,
          publicId,
          secureUrl,
          resourceType,
          assetFolder,
          format,
          width,
          height,
          bytes,
          originalFilename,
          targetType: target.targetType,
          targetId,
          uploadedBy: admin.uid,
          uploadedByEmail: admin.email,
          createdAt: serverTimestamp(),
        });
        return assetDocId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
        return null;
      }
    },
    [requireVerifiedAdmin]
  );

  const clearCmsError = useCallback(() => setCmsError(null), []);

  const value = useMemo<CmsContextValue>(
    () => ({
      publishedMap,
      publishedMeta,
      legacyMap,
      draftsMap,
      history,
      customPages,
      cmsLoading,
      adminDataLoading,
      cmsError,
      editMode,
      setEditMode,
      adminDashboardOpen,
      setAdminDashboardOpen,
      activeInlineItemId,
      openInlineEdit,
      closeInlineEdit,
      pendingInlineMedia,
      openInlineMediaFile,
      clearInlineMediaFile,
      getPublished,
      getDraftValue,
      getEffectiveValue,
      pendingDraftCount,
      clearCmsError,
      refreshAdminData,
      saveDraft,
      discardDraft,
      publishItem,
      publishAllDrafts,
      restoreValue,
      resetItemToDefault,
      createCustomPage,
      updateCustomPage,
      deleteCustomPage,
      recordMediaAsset,
    }),
    [
      publishedMap,
      publishedMeta,
      legacyMap,
      draftsMap,
      history,
      customPages,
      cmsLoading,
      adminDataLoading,
      cmsError,
      editMode,
      setEditMode,
      adminDashboardOpen,
      setAdminDashboardOpen,
      activeInlineItemId,
      openInlineEdit,
      closeInlineEdit,
      pendingInlineMedia,
      openInlineMediaFile,
      clearInlineMediaFile,
      getPublished,
      getDraftValue,
      getEffectiveValue,
      pendingDraftCount,
      clearCmsError,
      refreshAdminData,
      saveDraft,
      discardDraft,
      publishItem,
      publishAllDrafts,
      restoreValue,
      resetItemToDefault,
      createCustomPage,
      updateCustomPage,
      deleteCustomPage,
      recordMediaAsset,
    ]
  );

  return <CmsContext.Provider value={value}>{children}</CmsContext.Provider>;
};

export function useCms(): CmsContextValue {
  const ctx = useContext(CmsContext);
  if (!ctx) {
    throw new Error('useCms must be used within a CmsProvider');
  }
  return ctx;
}
