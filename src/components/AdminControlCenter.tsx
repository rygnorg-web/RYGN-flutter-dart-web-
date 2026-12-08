import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Eye,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  CMS_PAGES,
  CMS_REGISTRY,
  CMS_REGISTRY_MAP,
  CmsPageId,
  validateCmsValue,
} from '../cms/contentRegistry';
import { CmsHistoryRecord, useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import {
  AnalyticsEventRecord,
  fetchAnalyticsEvents,
  subscribeAnalyticsEvents,
} from '../services/analytics';
import { isVideoMediaUrl } from '../services/cloudinary';
import {
  DonationRecord,
  fetchDonations,
  subscribeDonations,
} from '../services/donations';
import { TEAM_ROLE_MAP } from '../services/teamInvites';
import { AdminDonationsSection } from './AdminDonationsSection';
import { AnalyticsDashboardSection } from './AnalyticsDashboardSection';
import { AppSettingsTeamSection } from './AppSettingsTeamSection';
import { BrandedImage, BrandedVideo } from './RygnMediaLoader';

interface AdminControlCenterProps {
  onClose: () => void;
  onOpenEditMode?: (pageId: CmsPageId) => void;
  onOpenCustomPage?: (pageDocId: string) => void;
  onAddCustomPage?: () => void;
}

type AdminTab = 'dashboard' | 'donations' | 'preview' | 'history' | 'settings';

interface BannerMessage {
  type: 'success' | 'error';
  text: string;
}

export const AdminControlCenter: React.FC<AdminControlCenterProps> = ({
  onClose,
  onOpenEditMode,
  onOpenCustomPage,
  onAddCustomPage,
}) => {
  const { user, authReady, isAdmin } = useFirebase();

  // Strict security gate BEFORE mounting or rendering any admin interface
  if (!authReady || !isAdmin || !user || !user.emailVerified) {
    return null;
  }

  return (
    <AdminControlCenterPanel
      onClose={onClose}
      onOpenEditMode={onOpenEditMode}
      onOpenCustomPage={onOpenCustomPage}
      onAddCustomPage={onAddCustomPage}
    />
  );
};

const AdminControlCenterPanel: React.FC<AdminControlCenterProps> = ({
  onClose,
  onOpenEditMode,
  onOpenCustomPage,
  onAddCustomPage,
}) => {
  const {
    user,
    userRole,
    canEditContent,
    canPublishContent,
    signOutUser,
    authLoading,
  } = useFirebase();
  const {
    publishedMap,
    history,
    customPages,
    adminDataLoading,
    cmsError,
    getPublished,
    getDraftValue,
    pendingDraftCount,
    clearCmsError,
    refreshAdminData,
    publishAllDrafts,
    restoreValue,
    setEditMode,
  } = useCms();

  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const activeRoleLabel = TEAM_ROLE_MAP[userRole || 'admin']?.label || 'Admin';
  const [busyItems, setBusyItems] = useState<Record<string, boolean>>({});
  const [confirmPublishAllPage, setConfirmPublishAllPage] = useState<CmsPageId | 'all' | null>(null);
  const [globalBanner, setGlobalBanner] = useState<BannerMessage | null>(null);
  const [publishingAll, setPublishingAll] = useState(false);

  // Preview state
  const [previewPage, setPreviewPage] = useState<
    'home' | 'donate' | 'mission' | 'leadership' | 'navigation'
  >('home');
  const [previewIncludeDrafts, setPreviewIncludeDrafts] = useState(true);
  const [previewAboutExpanded, setPreviewAboutExpanded] = useState(false);

  // History filters
  const [historyPageFilter, setHistoryPageFilter] = useState<'all' | CmsPageId>('all');
  const [historyActionFilter, setHistoryActionFilter] = useState<
    'all' | 'draft' | 'publish' | 'restore'
  >('all');

  // Real-time Firestore analytics state
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEventRecord[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const canQueryAnalytics = Boolean(user?.emailVerified && user?.email === BOOTSTRAPPED_ADMIN_EMAIL);

  // Real-time Firestore donations ledger state
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [donationsLoading, setDonationsLoading] = useState(true);
  const [donationsError, setDonationsError] = useState<string | null>(null);

  useEffect(() => {
    if (!canQueryAnalytics) {
      setAnalyticsLoading(false);
      setDonationsLoading(false);
      return;
    }
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    setDonationsLoading(true);
    setDonationsError(null);

    const unsubscribeAnalytics = subscribeAnalyticsEvents(
      events => {
        setAnalyticsEvents(events);
        setAnalyticsLoading(false);
        setAnalyticsError(null);
      },
      err => {
        setAnalyticsLoading(false);
        setAnalyticsError(err.message);
      }
    );

    const unsubscribeDonations = subscribeDonations(
      records => {
        setDonations(records);
        setDonationsLoading(false);
        setDonationsError(null);
      },
      err => {
        setDonationsLoading(false);
        setDonationsError(err.message);
      }
    );

    return () => {
      unsubscribeAnalytics();
      unsubscribeDonations();
    };
  }, [canQueryAnalytics]);

  const handleRefreshAnalytics = useCallback(async () => {
    if (!canQueryAnalytics) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const fresh = await fetchAnalyticsEvents();
      setAnalyticsEvents(fresh);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : 'Failed to refresh analytics.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [canQueryAnalytics]);

  const handleRefreshDonations = useCallback(async () => {
    if (!canQueryAnalytics) return;
    setDonationsLoading(true);
    setDonationsError(null);
    try {
      const fresh = await fetchDonations();
      setDonations(fresh);
    } catch (err) {
      setDonationsError(err instanceof Error ? err.message : 'Failed to refresh donations.');
    } finally {
      setDonationsLoading(false);
    }
  }, [canQueryAnalytics]);

  const pendingDonationsCount = useMemo(
    () => donations.filter(d => d.status === 'pending_verification').length,
    [donations]
  );

  const totalPendingDrafts = pendingDraftCount();
  const totalPublishedOverrides = Object.keys(publishedMap).length;

  const filteredHistory = useMemo(() => {
    return history.filter(entry => {
      if (historyPageFilter !== 'all' && entry.pageId !== historyPageFilter) return false;
      if (historyActionFilter !== 'all' && entry.action !== historyActionFilter) return false;
      return true;
    });
  }, [history, historyPageFilter, historyActionFilter]);

  const setItemBusy = (itemId: string, busy: boolean) => {
    setBusyItems(prev => ({ ...prev, [itemId]: busy }));
  };

  const handlePublishAll = async (target: CmsPageId | 'all') => {
    setPublishingAll(true);
    setGlobalBanner(null);
    try {
      const count = await publishAllDrafts(target === 'all' ? undefined : target);
      setConfirmPublishAllPage(null);
      setGlobalBanner({
        type: 'success',
        text:
          count > 0
            ? `Published ${count} draft change(s) to the live public app.`
            : 'No pending drafts to publish.',
      });
    } catch (error) {
      setGlobalBanner({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to publish drafts.',
      });
    } finally {
      setPublishingAll(false);
    }
  };

  const handleRestoreHistory = async (
    entry: CmsHistoryRecord,
    valueToRestore: string,
    mode: 'draft' | 'publish'
  ) => {
    const reg = CMS_REGISTRY_MAP[entry.itemId];
    if (!reg) return;
    const err = validateCmsValue(reg.contentType, valueToRestore);
    if (err) {
      setGlobalBanner({ type: 'error', text: `Cannot restore: ${err}` });
      return;
    }

    setItemBusy(entry.historyId, true);
    setGlobalBanner(null);
    try {
      await restoreValue(entry.itemId, valueToRestore, mode);
      setGlobalBanner({
        type: 'success',
        text:
          mode === 'publish'
            ? `Restored & published "${reg.label}" from history.`
            : `Restored "${reg.label}" to draft for review.`,
      });
    } catch (error) {
      setGlobalBanner({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to restore previous content.',
      });
    } finally {
      setItemBusy(entry.historyId, false);
    }
  };

  const getPreviewVal = (itemId: string): string => {
    if (previewIncludeDrafts) {
      const draft = getDraftValue(itemId);
      if (draft !== undefined) return draft;
    }
    return getPublished(itemId);
  };

  const handleEnterEditModeForPage = (pageId: CmsPageId) => {
    if (onOpenEditMode) {
      onOpenEditMode(pageId);
      return;
    }
    setEditMode(true);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#F6F6F3] text-slate-900 flex flex-col overflow-hidden">
      {/* Top Sticky Admin Bar */}
      <header className="bg-[#111315] border-b border-neutral-800 px-4 sm:px-6 py-3.5 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold flex items-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Exit to App</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#FFD600] shrink-0" />
                <h1 className="font-black text-sm sm:text-base text-white tracking-tight truncate">
                  RYGN Admin Control Center
                </h1>
              </div>
              <p className="text-[11px] text-neutral-400 truncate">
                Verified {activeRoleLabel}:{' '}
                <span className="text-neutral-100 font-semibold">{user?.email}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEditContent && (
              <button
                type="button"
                onClick={() => handleEnterEditModeForPage('home')}
                className="px-3.5 py-2 rounded-xl bg-[#0D5B36] hover:bg-[#0A492B] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Open Edit Mode</span>
              </button>
            )}
            {canPublishContent && totalPendingDrafts > 0 && (
              <button
                type="button"
                onClick={() => setConfirmPublishAllPage('all')}
                className="px-3.5 py-2 rounded-xl bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publish Drafts ({totalPendingDrafts})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void refreshAdminData();
                void handleRefreshAnalytics();
                void handleRefreshDonations();
              }}
              disabled={adminDataLoading || analyticsLoading || donationsLoading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-neutral-200 transition cursor-pointer"
              title="Refresh analytics, donations, drafts & history"
            >
              <RefreshCw
                className={`w-4 h-4 ${adminDataLoading || analyticsLoading || donationsLoading ? 'animate-spin text-[#FFD600]' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                void signOutUser().then(() => onClose());
              }}
              disabled={authLoading}
              className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2.5 shrink-0">
        <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto">
          {[
            { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard, badge: totalPendingDrafts },
            { id: 'donations' as const, label: 'Donations', icon: Wallet, badge: pendingDonationsCount },
            { id: 'preview' as const, label: 'Content Preview', icon: Eye },
            { id: 'history' as const, label: 'Change History', icon: History, badge: history.length },
            { id: 'settings' as const, label: 'App Settings', icon: Settings },
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#111315] text-white shadow-xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-950'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#FFD600]' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                      active ? 'bg-[#FFD600] text-slate-950' : 'bg-white text-slate-800 border border-slate-200'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {(globalBanner || cmsError) && (
            <div
              className={`rounded-xl p-3.5 text-xs font-medium flex items-center justify-between gap-3 border shadow-xs ${
                globalBanner?.type === 'success' && !cmsError
                  ? 'bg-emerald-50 border-emerald-200 text-[#0D5B36]'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {globalBanner?.type === 'success' && !cmsError ? (
                  <CheckCircle2 className="w-4 h-4 text-[#0D5B36] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{cmsError || globalBanner?.text}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGlobalBanner(null);
                  clearCmsError();
                }}
                className="font-bold underline underline-offset-2 hover:opacity-75 shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* TAB 1: DASHBOARD HOME */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Managed Pages</p>
                    <span className="w-2 h-2 rounded-full bg-slate-900" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-slate-950 mt-2 tabular-nums">{CMS_PAGES.length}</p>
                  <p className="text-[11px] text-slate-500 mt-1">All app routes &amp; header/footer</p>
                </div>
                <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Editable Fields</p>
                    <span className="w-2 h-2 rounded-full bg-[#FFD600]" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-slate-950 mt-2 tabular-nums">{CMS_REGISTRY.length}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Text, photos, banners &amp; logo</p>
                </div>
                <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pending Drafts</p>
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-amber-600 mt-2 tabular-nums">{totalPendingDrafts}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Saved via Edit Mode</p>
                </div>
                <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Published Overrides</p>
                    <span className="w-2 h-2 rounded-full bg-[#0D5B36]" />
                  </div>
                  <p className="text-2xl sm:text-3xl font-black text-[#0D5B36] mt-2 tabular-nums">{totalPublishedOverrides}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Live in Firestore CMS</p>
                </div>
              </div>

              {/* Real-Time Website Visits, Page Views, Monthly Analytics & Geography (Firestore) */}
              <AnalyticsDashboardSection
                events={analyticsEvents}
                loading={analyticsLoading}
                error={analyticsError}
                onRefresh={() => void handleRefreshAnalytics()}
              />

              {/* All Pages Selector */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                      App Pages &amp; Inline Edit Mode
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Jump directly into any page with Edit Mode enabled to edit titles, descriptions, photos, banners, and logos inline.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('preview')}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-900 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Eye className="w-4 h-4 text-[#0D5B36]" />
                    <span>Open Live Preview</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {CMS_PAGES.map(page => {
                    const itemsForPage = CMS_REGISTRY.filter(i => i.pageId === page.id);
                    const draftsForPage = pendingDraftCount(page.id);
                    const mediaCount = itemsForPage.filter(i => i.contentType !== 'text').length;
                    const textCount = itemsForPage.filter(i => i.contentType === 'text').length;

                    return (
                      <div
                        key={page.id}
                        className="bg-[#FAFAF8] border border-slate-200/90 hover:border-slate-900 hover:bg-white rounded-2xl p-4 flex flex-col justify-between gap-4 transition-all hover:shadow-sm"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-black text-sm text-slate-950 tracking-tight">{page.name}</h3>
                            {draftsForPage > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold">
                                {draftsForPage} draft{draftsForPage > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{page.description}</p>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-200/80">
                          <span className="text-[11px] font-semibold text-slate-500">
                            {textCount} text • {mediaCount} media
                          </span>
                          {canEditContent && (
                            <button
                              type="button"
                              onClick={() => handleEnterEditModeForPage(page.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit Mode</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Custom Pages & Subpages */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                      Custom Pages &amp; Subpages
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Add new main-menu pages or subpages inside any section, complete with editable titles, subtitles, photos/videos, and body text.
                    </p>
                  </div>
                  {canPublishContent && onAddCustomPage && (
                    <button
                      type="button"
                      onClick={onAddCustomPage}
                      className="px-3.5 py-2 rounded-xl bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Add Page / Subpage</span>
                    </button>
                  )}
                </div>

                {customPages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-4 text-xs text-slate-500">
                    No custom pages or subpages created yet. Click &ldquo;Add Page / Subpage&rdquo; above or in Edit Mode to create one.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {customPages.map(cp => (
                      <div
                        key={cp.pageDocId}
                        className="bg-[#FAFAF8] border border-slate-200/90 hover:border-slate-900 hover:bg-white rounded-2xl p-4 flex flex-col justify-between gap-3 transition-all hover:shadow-sm"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100/90 text-amber-900 border border-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
                              {cp.kind === 'page' ? 'Page' : `Subpage • ${cp.parentKey}`}
                            </span>
                          </div>
                          <h3 className="font-black text-sm text-slate-950 truncate">{cp.title}</h3>
                          {cp.subtitle && (
                            <p className="text-xs text-slate-600 line-clamp-2">{cp.subtitle}</p>
                          )}
                        </div>
                        <div className="flex items-center justify-end pt-3 border-t border-slate-200/80">
                          {onOpenCustomPage && (
                            <button
                              type="button"
                              onClick={() => onOpenCustomPage(cp.pageDocId)}
                              className="px-3 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Open &amp; Edit</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LIVE CONTENT PREVIEW */}
          {activeTab === 'preview' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['home', 'donate', 'mission', 'leadership', 'navigation'] as const).map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPreviewPage(p)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold capitalize transition cursor-pointer ${
                        previewPage === p
                          ? 'bg-[#111315] text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-950'
                      }`}
                    >
                      {p === 'navigation' ? 'Menu Drawer' : p}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={previewIncludeDrafts}
                      onChange={e => setPreviewIncludeDrafts(e.target.checked)}
                      className="accent-[#0D5B36] w-4 h-4"
                    />
                    <span>Include Pending Drafts</span>
                  </label>

                  {canPublishContent && totalPendingDrafts > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmPublishAllPage('all')}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Publish All ({totalPendingDrafts})</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex justify-center">
                <div className="w-[360px] max-w-full rounded-[32px] border-[5px] border-slate-900 ring-1 ring-slate-300 bg-white text-slate-900 shadow-2xl overflow-hidden">
                  {/* Top Bar */}
                  <div className="bg-[#1A1A1A] px-4 py-2 flex items-center justify-between text-white text-[11px]">
                    <span className="flex items-center gap-1">
                      <span>{getPreviewVal('global_default_country')}</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </span>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-3 h-3 text-[#FFD600]" />
                      <span className="font-bold">
                        {previewIncludeDrafts ? 'Draft Preview' : 'Published View'}
                      </span>
                    </div>
                  </div>

                  {/* App Header with centrally managed Logo */}
                  <div className="px-4 py-3 bg-white flex items-center justify-between border-b border-slate-100">
                    <img
                      src={getPreviewVal('global_app_logo')}
                      alt="App Logo Preview"
                      className="h-11 w-auto object-contain rounded"
                    />
                    <span className="px-4 py-1.5 rounded-full bg-[#0F0F0F] text-white font-black text-[11px] tracking-wider flex items-center gap-1.5">
                      <span>{getPreviewVal('global_donate_btn_label')}</span>
                      <span className="text-[#FFD600]">♥</span>
                    </span>
                    <Menu className="w-6 h-6 text-slate-950" />
                  </div>

                  {/* Preview Body */}
                  <div className="max-h-[540px] overflow-y-auto bg-white">
                    {previewPage === 'navigation' && (
                      <div className="px-7 py-8 space-y-5">
                        {[
                          getPreviewVal('nav_group_about_label'),
                          getPreviewVal('nav_group_work_label'),
                          getPreviewVal('nav_group_news_label'),
                          getPreviewVal('nav_group_partner_label'),
                        ].map(label => (
                          <div
                            key={label}
                            className="flex items-center justify-between text-[22px] font-black text-slate-950"
                          >
                            <span>{label}</span>
                            <ChevronDown className="w-5 h-5" />
                          </div>
                        ))}
                        <hr className="border-slate-300 my-5" />
                        <div className="space-y-4">
                          <div className="text-[18px] font-bold text-slate-950">
                            {getPreviewVal('nav_cta_donate')}
                          </div>
                          <div className="text-base text-slate-900">
                            {getPreviewVal('nav_link_transparency')}
                          </div>
                          <div className="text-base text-slate-900">
                            {getPreviewVal('nav_link_imprint')}
                          </div>
                          <div className="text-base text-slate-900">
                            {getPreviewVal('nav_link_careers')}
                          </div>
                        </div>
                      </div>
                    )}

                    {previewPage === 'home' && (
                      <div className="p-4 space-y-5">
                        <div className="rounded-lg overflow-hidden bg-slate-100 shadow">
                          {getPreviewVal('home_hero_banner') ? (
                            isVideoMediaUrl(getPreviewVal('home_hero_banner')) ? (
                              <BrandedVideo
                                src={getPreviewVal('home_hero_banner')}
                                controls
                                playsInline
                                className="w-full h-auto max-h-[340px] object-contain mx-auto block bg-black"
                              />
                            ) : (
                              <BrandedImage
                                src={getPreviewVal('home_hero_banner')}
                                alt="Home Banner Preview"
                                className="w-full h-auto max-h-[340px] object-contain mx-auto block"
                              />
                            )
                          ) : (
                            <div className="w-full min-h-[180px] bg-gradient-to-br from-[#0F0F0F] via-[#0D5B36]/90 to-[#093B23] flex flex-col items-center justify-center gap-2 p-6 text-white text-center">
                              <ImageIcon className="w-6 h-6 text-[#FFD600]" />
                              <span className="text-xs font-bold text-white/85">
                                No banner media uploaded yet
                              </span>
                            </div>
                          )}
                        </div>
                        <h2 className="text-[30px] font-black text-slate-950 leading-[1.1]">
                          {getPreviewVal('home_page_title')}
                        </h2>
                        <div className="border-[1.5px] border-slate-950 rounded bg-white">
                          <button
                            type="button"
                            onClick={() => setPreviewAboutExpanded(prev => !prev)}
                            className="w-full p-4 flex items-center justify-between font-bold text-base text-slate-950"
                          >
                            <span>{getPreviewVal('home_about_box_title')}</span>
                            <Menu className="w-5 h-5" />
                          </button>
                          {previewAboutExpanded && (
                            <div className="p-4 border-t border-slate-200 bg-slate-50 text-xs text-[#4A4A4A] whitespace-pre-wrap">
                              {getPreviewVal('home_about_box_content')}
                            </div>
                          )}
                        </div>
                        <p className="text-[#4A4A4A] text-sm leading-[1.6] whitespace-pre-wrap">
                          {getPreviewVal('home_main_paragraph')}
                        </p>
                        <div className="space-y-3 pt-2">
                          <h3 className="text-2xl font-black text-slate-950">
                            {getPreviewVal('home_policies_heading')}
                          </h3>
                          <hr className="border-slate-300" />
                          <div className="flex items-start justify-between gap-4 pt-2">
                            <div className="font-black text-sm text-slate-950 leading-[1.25] whitespace-pre-line">
                              {getPreviewVal('home_report_title')}
                              <div className="text-[11px] text-slate-500 font-bold mt-2">
                                {getPreviewVal('home_report_meta')}
                              </div>
                            </div>
                            <div className="flex flex-col items-center gap-1 shrink-0">
                              <div className="w-12 h-12 rounded-full bg-[#FFD600] flex items-center justify-center text-slate-950 shadow">
                                <Download className="w-5 h-5" />
                              </div>
                              <span className="text-xs font-black text-slate-950 underline">
                                {getPreviewVal('home_report_btn_label')}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {(previewPage === 'donate' ||
                      previewPage === 'mission' ||
                      previewPage === 'leadership') && (
                      <div className="p-6 space-y-5">
                        <h2 className="text-[32px] font-black text-slate-950 leading-[1.1]">
                          {getPreviewVal(`${previewPage}_page_title`)}
                        </h2>
                        <div className="rounded-xl overflow-hidden bg-slate-100 shadow">
                          {getPreviewVal(`${previewPage}_story_image`) ? (
                            isVideoMediaUrl(getPreviewVal(`${previewPage}_story_image`)) ? (
                              <BrandedVideo
                                src={getPreviewVal(`${previewPage}_story_image`)}
                                controls
                                playsInline
                                className="w-full h-auto max-h-[340px] object-contain mx-auto block bg-black"
                              />
                            ) : (
                              <BrandedImage
                                src={getPreviewVal(`${previewPage}_story_image`)}
                                alt={`${previewPage} preview`}
                                className="w-full h-auto max-h-[340px] object-contain mx-auto block"
                              />
                            )
                          ) : (
                            <div className="w-full min-h-[180px] bg-gradient-to-br from-[#0F0F0F] via-[#0D5B36]/90 to-[#093B23] flex flex-col items-center justify-center gap-2 p-6 text-white text-center">
                              <ImageIcon className="w-6 h-6 text-[#FFD600]" />
                              <span className="text-xs font-bold text-white/85">
                                No story media uploaded yet
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="text-[#3A3A3A] text-base leading-[1.65] whitespace-pre-wrap">
                          {getPreviewVal(`${previewPage}_story_text`)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CHANGE HISTORY & RESTORE */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={historyPageFilter}
                    onChange={e => setHistoryPageFilter(e.target.value as 'all' | CmsPageId)}
                    className="bg-[#FAFAF8] border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                  >
                    <option value="all">All Pages</option>
                    {CMS_PAGES.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={historyActionFilter}
                    onChange={e =>
                      setHistoryActionFilter(
                        e.target.value as 'all' | 'draft' | 'publish' | 'restore'
                      )
                    }
                    className="bg-[#FAFAF8] border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600]"
                  >
                    <option value="all">All Actions</option>
                    <option value="publish">Published</option>
                    <option value="draft">Draft Saved</option>
                    <option value="restore">Restored</option>
                  </select>
                </div>

                <span className="text-xs font-semibold text-slate-500">
                  Showing {filteredHistory.length} audit record
                  {filteredHistory.length === 1 ? '' : 's'}
                </span>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="bg-white border border-slate-200/90 rounded-2xl p-8 text-center text-xs text-slate-500 shadow-xs">
                  No change history entries recorded yet for the selected filters.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredHistory.map(entry => {
                    const reg = CMS_REGISTRY_MAP[entry.itemId];
                    const isMedia = entry.contentType !== 'text';
                    const canRestoreNew =
                      validateCmsValue(entry.contentType, entry.newValue) === null;
                    const canRestorePrev =
                      entry.previousValue.length > 0 &&
                      validateCmsValue(entry.contentType, entry.previousValue) === null;
                    const isBusy = Boolean(busyItems[entry.historyId]);

                    return (
                      <div
                        key={entry.historyId}
                        className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                entry.action === 'publish'
                                  ? 'bg-emerald-50 text-[#0D5B36] border border-emerald-200'
                                  : entry.action === 'restore'
                                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {entry.action}
                            </span>
                            <span className="text-sm font-black text-slate-950">
                              {reg?.label || entry.itemId}
                            </span>
                            <code className="text-[10px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                              {entry.itemId}
                            </code>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{new Date(entry.createdAtMs).toLocaleString()}</span>
                            <span>• {entry.updatedByEmail}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="bg-[#FAFAF8] border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              Previous Value
                            </span>
                            {isMedia ? (
                              entry.previousValue ? (
                                isVideoMediaUrl(entry.previousValue) ? (
                                  <BrandedVideo
                                    src={entry.previousValue}
                                    controls
                                    playsInline
                                    loaderSize="sm"
                                    className="h-24 w-auto rounded bg-black"
                                  />
                                ) : (
                                  <BrandedImage
                                    src={entry.previousValue}
                                    alt="Previous media"
                                    loaderSize="sm"
                                    className="h-24 w-auto rounded object-contain bg-slate-100"
                                  />
                                )
                              ) : (
                                <p className="text-slate-400 italic">None</p>
                              )
                            ) : (
                              <p className="text-slate-600 whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                                {entry.previousValue}
                              </p>
                            )}
                          </div>

                          <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-xl p-3.5 space-y-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D5B36]">
                              New Value
                            </span>
                            {isMedia ? (
                              entry.newValue ? (
                                isVideoMediaUrl(entry.newValue) ? (
                                  <BrandedVideo
                                    src={entry.newValue}
                                    controls
                                    playsInline
                                    loaderSize="sm"
                                    className="h-24 w-auto rounded bg-black"
                                  />
                                ) : (
                                  <BrandedImage
                                    src={entry.newValue}
                                    alt="Updated media"
                                    loaderSize="sm"
                                    className="h-24 w-auto rounded object-contain bg-slate-100"
                                  />
                                )
                              ) : (
                                <p className="text-slate-400 italic">None</p>
                              )
                            ) : (
                              <p className="text-slate-900 font-medium whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                                {entry.newValue}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {canRestoreNew && canEditContent && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleRestoreHistory(entry, entry.newValue, 'draft')
                                }
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer transition"
                              >
                                <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                                <span>Restore Version to Draft</span>
                              </button>
                              {canPublishContent && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleRestoreHistory(entry, entry.newValue, 'publish')
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Publish This Version</span>
                                </button>
                              )}
                            </>
                          )}
                          {canRestorePrev && canEditContent && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleRestoreHistory(entry, entry.previousValue, 'draft')
                              }
                              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer transition"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-[#0D5B36]" />
                              <span>Revert Previous to Draft</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DONATIONS & PAYMENT GATEWAYS */}
          {activeTab === 'donations' && (
            <AdminDonationsSection
              donations={donations}
              loading={donationsLoading}
              error={donationsError}
              canQueryLedger={canQueryAnalytics}
              onRefresh={() => void handleRefreshDonations()}
              onBanner={setGlobalBanner}
            />
          )}

          {/* TAB 4: APP SETTINGS & TEAM INVITES */}
          {activeTab === 'settings' && (
            <AppSettingsTeamSection onBanner={setGlobalBanner} />
          )}
        </div>
      </main>

      {/* Bulk Publish Confirmation Modal */}
      {confirmPublishAllPage && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-black text-base text-slate-950">Confirm Live Publication</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Publish{' '}
              <span className="font-black text-[#0D5B36]">
                {confirmPublishAllPage === 'all'
                  ? totalPendingDrafts
                  : pendingDraftCount(confirmPublishAllPage)}
              </span>{' '}
              pending draft(s) immediately to the public application? All visitors will see the
              updated content.
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPublishAllPage(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={publishingAll}
                onClick={() => void handlePublishAll(confirmPublishAllPage)}
                className="flex-1 py-2.5 rounded-xl bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer transition"
              >
                {publishingAll ? 'Publishing...' : 'Publish Live'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
