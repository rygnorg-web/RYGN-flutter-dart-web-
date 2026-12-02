import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Newspaper,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { CustomPageRecord, useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { parseNewsSubtitle } from '../cms/newsMetadata';
import { isVideoMediaUrl } from '../services/cloudinary';
import { EditableText } from './InlineEditable';
import { NewsComposerModal } from './NewsComposerModal';
import { BrandedImage, BrandedVideo, RygnLoadingRing } from './RygnMediaLoader';

export type HorizonTargetView =
  | 'latest_news'
  | 'media_press'
  | 'youth_education'
  | 'humanitarian_relief'
  | 'mission'
  | 'custom_page';

export interface HorizonSlide {
  id: string;
  title: string;
  category: string;
  date: string;
  mediaUrl: string;
  sourceLabel: string;
  targetView: HorizonTargetView;
  articleId?: string;
  customPageDocId?: string;
}

interface HorizonCarouselProps {
  onOpenArticle: (slide: HorizonSlide) => void;
}

const AUTO_ROTATE_INTERVAL_MS = 5000;

export const HorizonCarousel: React.FC<HorizonCarouselProps> = ({ onOpenArticle }) => {
  const { user, authReady, isAdmin } = useFirebase();
  const {
    editMode,
    cmsLoading,
    getEffectiveValue,
    customPages,
    saveDraft,
    publishItem,
  } = useCms();
  const { showToast } = useToast();

  const isVerifiedAdmin = Boolean(authReady && isAdmin && user && user.emailVerified);
  const useDraftPreview = isVerifiedAdmin && editMode;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [savingSelection, setSavingSelection] = useState(false);
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>({});
  const [draftOrderIds, setDraftOrderIds] = useState<string[]>([]);
  const touchStartXRef = useRef<number | null>(null);

  // Build complete catalog of reusable articles from existing CMS + Custom Pages (zero duplicate data store)
  const availableArticles = useMemo<HorizonSlide[]>(() => {
    const builtIn: HorizonSlide[] = [
      {
        id: 'latest_news_featured',
        title: getEffectiveValue('latest_news_featured_title', useDraftPreview),
        category: getEffectiveValue('latest_news_featured_badge', useDraftPreview),
        date: getEffectiveValue('latest_news_featured_date', useDraftPreview),
        mediaUrl: getEffectiveValue('latest_news_featured_image', useDraftPreview),
        sourceLabel: 'Latest News · Lead Dispatch',
        targetView: 'latest_news',
        articleId: 'featured',
      },
      {
        id: 'latest_news_item_1',
        title: getEffectiveValue('latest_news_item_1_title', useDraftPreview),
        category: getEffectiveValue('latest_news_item_1_cat', useDraftPreview),
        date: getEffectiveValue('latest_news_item_1_date', useDraftPreview),
        mediaUrl: getEffectiveValue('latest_news_item_1_media', useDraftPreview),
        sourceLabel: 'Latest News · Story 1',
        targetView: 'latest_news',
        articleId: 'item_1',
      },
      {
        id: 'latest_news_item_2',
        title: getEffectiveValue('latest_news_item_2_title', useDraftPreview),
        category: getEffectiveValue('latest_news_item_2_cat', useDraftPreview),
        date: getEffectiveValue('latest_news_item_2_date', useDraftPreview),
        mediaUrl: getEffectiveValue('latest_news_item_2_media', useDraftPreview),
        sourceLabel: 'Latest News · Story 2',
        targetView: 'latest_news',
        articleId: 'item_2',
      },
      {
        id: 'latest_news_item_3',
        title: getEffectiveValue('latest_news_item_3_title', useDraftPreview),
        category: getEffectiveValue('latest_news_item_3_cat', useDraftPreview),
        date: getEffectiveValue('latest_news_item_3_date', useDraftPreview),
        mediaUrl: getEffectiveValue('latest_news_item_3_media', useDraftPreview),
        sourceLabel: 'Latest News · Story 3',
        targetView: 'latest_news',
        articleId: 'item_3',
      },
      {
        id: 'media_press_statement_1',
        title: getEffectiveValue('media_press_statement_1_title', useDraftPreview),
        category: 'Press Release',
        date: getEffectiveValue('media_press_statement_1_date', useDraftPreview),
        mediaUrl: getEffectiveValue('media_press_banner_image', useDraftPreview),
        sourceLabel: 'Media & Press · Statement 1',
        targetView: 'media_press',
        articleId: 'statement_1',
      },
      {
        id: 'media_press_statement_2',
        title: getEffectiveValue('media_press_statement_2_title', useDraftPreview),
        category: 'Press Release',
        date: getEffectiveValue('media_press_statement_2_date', useDraftPreview),
        mediaUrl: getEffectiveValue('media_press_banner_image', useDraftPreview),
        sourceLabel: 'Media & Press · Statement 2',
        targetView: 'media_press',
        articleId: 'statement_2',
      },
      {
        id: 'program_youth_education',
        title: getEffectiveValue('youth_edu_page_title', useDraftPreview),
        category: 'Our Work',
        date: 'Program Spotlight',
        mediaUrl: getEffectiveValue('youth_edu_hero_image', useDraftPreview),
        sourceLabel: 'Our Work · Youth Education',
        targetView: 'youth_education',
      },
      {
        id: 'program_humanitarian_relief',
        title: getEffectiveValue('humanitarian_page_title', useDraftPreview),
        category: 'Our Work',
        date: 'Program Spotlight',
        mediaUrl: getEffectiveValue('humanitarian_hero_image', useDraftPreview),
        sourceLabel: 'Our Work · Humanitarian Relief',
        targetView: 'humanitarian_relief',
      },
      {
        id: 'story_mission_vision',
        title: getEffectiveValue('mission_page_title', useDraftPreview),
        category: 'About Us',
        date: 'Organizational Mission',
        mediaUrl: getEffectiveValue('mission_story_image', useDraftPreview),
        sourceLabel: 'About Us · Mission & Vision',
        targetView: 'mission',
      },
    ];

    const customSlides: HorizonSlide[] = customPages
      .filter((cp: CustomPageRecord) => cp.parentKey !== 'board_members')
      .map((cp: CustomPageRecord) => {
      if (cp.parentKey === 'news') {
        const parsed = parseNewsSubtitle(cp.subtitle, 'News');
        return {
          id: `custom_${cp.pageDocId}`,
          title: cp.title,
          category: parsed.newsType,
          date: parsed.summaryText ? parsed.summaryText.slice(0, 60) : 'Latest News',
          mediaUrl: cp.mediaUrl || '',
          sourceLabel: `News · ${parsed.newsType}`,
          targetView: 'latest_news',
          articleId: cp.pageDocId,
          customPageDocId: cp.pageDocId,
        };
      }
      return {
        id: `custom_${cp.pageDocId}`,
        title: cp.title,
        category: cp.kind === 'page' ? 'Featured Page' : 'Community Story',
        date: cp.subtitle ? cp.subtitle.slice(0, 60) : 'RYGN Feature',
        mediaUrl: cp.mediaUrl || '',
        sourceLabel: `Custom ${cp.kind === 'page' ? 'Page' : 'Subpage'}`,
        targetView: 'custom_page',
        customPageDocId: cp.pageDocId,
      };
    });

    return [...builtIn, ...customSlides];
  }, [getEffectiveValue, useDraftPreview, customPages]);

  const articleMap = useMemo(() => {
    const map: Record<string, HorizonSlide> = {};
    for (const item of availableArticles) {
      map[item.id] = item;
    }
    return map;
  }, [availableArticles]);

  const rawFeaturedIds = getEffectiveValue('home_horizon_featured_ids', useDraftPreview);

  const activeSlides = useMemo(() => {
    const ids = rawFeaturedIds
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const resolved = ids.map(id => articleMap[id]).filter((s): s is HorizonSlide => Boolean(s));
    if (resolved.length > 0) return resolved;
    return availableArticles.slice(0, 4);
  }, [rawFeaturedIds, articleMap, availableArticles]);

  const slideCount = activeSlides.length;
  const safeIndex = slideCount > 0 ? currentIndex % slideCount : 0;

  useEffect(() => {
    if (currentIndex >= slideCount && slideCount > 0) {
      setCurrentIndex(0);
    }
  }, [currentIndex, slideCount]);

  // Automatic 5-second rotation; resets cleanly on manual interaction and pauses while hovered/editing
  useEffect(() => {
    if (slideCount <= 1 || isPaused || managerOpen || composerOpen || useDraftPreview) {
      return;
    }
    const timer = window.setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % slideCount);
    }, AUTO_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [slideCount, isPaused, managerOpen, composerOpen, useDraftPreview, currentIndex]);

  const goToPrev = useCallback(() => {
    if (slideCount <= 1) return;
    setCurrentIndex(prev => (prev - 1 + slideCount) % slideCount);
  }, [slideCount]);

  const goToNext = useCallback(() => {
    if (slideCount <= 1) return;
    setCurrentIndex(prev => (prev + 1) % slideCount);
  }, [slideCount]);

  const openManager = () => {
    const currentIds = activeSlides.map(s => s.id);
    setDraftOrderIds(currentIds);
    setManagerOpen(true);
  };

  const toggleDraftArticle = (articleId: string) => {
    setDraftOrderIds(prev => {
      if (prev.includes(articleId)) {
        if (prev.length <= 1) {
          showToast({
            type: 'info',
            title: 'At least 1 featured story is required.',
          });
          return prev;
        }
        return prev.filter(id => id !== articleId);
      }
      return [...prev, articleId];
    });
  };

  const moveDraftArticle = (index: number, direction: -1 | 1) => {
    setDraftOrderIds(prev => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const saveHorizonSelection = async (publishNow: boolean) => {
    if (draftOrderIds.length === 0) return;
    setSavingSelection(true);
    const serialized = draftOrderIds.join(',');
    try {
      if (publishNow) {
        await publishItem('home_horizon_featured_ids', serialized);
        showToast({
          type: 'success',
          title: 'Featured news stories published live.',
        });
      } else {
        await saveDraft('home_horizon_featured_ids', serialized);
        showToast({
          type: 'success',
          title: 'Featured stories selection saved to drafts.',
        });
      }
      setManagerOpen(false);
      setCurrentIndex(0);
    } catch (error) {
      showToast({
        type: 'error',
        title: error instanceof Error ? error.message : 'Unable to update featured slides.',
      });
    } finally {
      setSavingSelection(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX !== null && endX !== null) {
      const delta = endX - startX;
      if (delta <= -40) {
        goToNext();
      } else if (delta >= 40) {
        goToPrev();
      }
    }
    setIsPaused(false);
  };

  return (
    <section
      aria-label="Latest News & Stories"
      className="space-y-4 pt-2"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]">
            <Newspaper className="w-3.5 h-3.5 shrink-0" />
            <span>Featured Dispatches &amp; Community Highlights</span>
          </div>
          <EditableText
            itemId="home_horizon_heading"
            as="h2"
            className="text-2xl sm:text-[30px] font-black text-slate-950 leading-[1.15] tracking-tight [text-wrap:balance]"
          />
          <EditableText
            itemId="home_horizon_subtitle"
            as="p"
            className="text-xs sm:text-sm text-[#4A4A4A] leading-relaxed"
          />
        </div>

        {useDraftPreview && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-black shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#FFD600]" />
              <span>Upload News / Video</span>
            </button>
            <button
              type="button"
              onClick={openManager}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111315] hover:bg-slate-800 text-[#FFD600] text-xs font-black shadow-xs transition cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Manage Slides ({activeSlides.length})</span>
            </button>
          </div>
        )}
      </div>

      {/* Carousel Viewport (CSS translateX only — never scrolls page) */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured News and Stories Slides"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onFocusCapture={() => setIsPaused(true)}
        onBlurCapture={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950 shadow-md select-none"
      >
        <div
          className="flex transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:duration-0"
          style={{ transform: `translateX(-${safeIndex * 100}%)` }}
        >
          {activeSlides.map((slide, idx) => {
            const isVideo = isVideoMediaUrl(slide.mediaUrl);
            const mediaBroken = Boolean(brokenMediaIds[slide.id]);

            return (
              <div
                key={slide.id}
                aria-hidden={idx !== safeIndex}
                className="w-full shrink-0 relative h-[350px] sm:h-[420px] md:h-[460px] bg-slate-950 flex items-center justify-center"
              >
                {/* Prominent Slide Media (full upload ratio, uncropped) */}
                {isVideo ? (
                  <BrandedVideo
                    src={slide.mediaUrl}
                    muted
                    playsInline
                    autoPlay
                    loop
                    loaderSize="lg"
                    className="w-full h-full object-contain bg-black"
                  />
                ) : !mediaBroken && slide.mediaUrl ? (
                  <BrandedImage
                    src={slide.mediaUrl}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    loaderSize="lg"
                    onError={() =>
                      setBrokenMediaIds(prev => ({ ...prev, [slide.id]: true }))
                    }
                    className="w-full h-full object-contain"
                  />
                ) : !mediaBroken && cmsLoading ? (
                  <div className="relative w-full h-full bg-slate-950">
                    <RygnLoadingRing size="lg" />
                  </div>
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0D5B36] via-slate-900 to-[#111315] flex items-center justify-center p-8">
                    <span className="text-white/25 font-black text-3xl sm:text-5xl tracking-tight text-center">
                      RYGN News &amp; Stories
                    </span>
                  </div>
                )}

                {/* Measured Dark Scrim for High Readability */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15"
                />

                {/* Bottom Content Overlay with Headline, Category/Date, and Read More near bottom edge */}
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 pb-5 sm:pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-2 max-w-2xl min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs font-extrabold tracking-wide text-[#FFD600]">
                      <span>{slide.category}</span>
                      {slide.date && (
                        <>
                          <span aria-hidden="true" className="text-white/60">
                            ·
                          </span>
                          <span className="text-white/90 font-semibold">{slide.date}</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-[20px] sm:text-[26px] md:text-[30px] font-black text-white leading-[1.15] tracking-tight [text-wrap:balance]">
                      {slide.title}
                    </h3>
                  </div>

                  <button
                    type="button"
                    tabIndex={idx === safeIndex ? 0 : -1}
                    onClick={() => onOpenArticle(slide)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black shadow-md transition active:scale-95 shrink-0 self-start sm:self-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap"
                  >
                    <span>Read More</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Manual Left & Right Navigation Arrows */}
        {slideCount > 1 && (
          <>
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Previous featured story"
              className="absolute left-3 top-[38%] sm:top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 backdrop-blur-xs flex items-center justify-center transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FFD600]"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
            </button>

            <button
              type="button"
              onClick={goToNext}
              aria-label="Next featured story"
              className="absolute right-3 top-[38%] sm:top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/25 backdrop-blur-xs flex items-center justify-center transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FFD600]"
            >
              <ChevronRight className="w-5 h-5 stroke-[2.5]" />
            </button>
          </>
        )}
      </div>

      {/* Pagination Dots */}
      {slideCount > 1 && (
        <div
          className="flex items-center justify-center gap-1 pt-0.5"
          role="tablist"
          aria-label="Featured slides pagination"
        >
          {activeSlides.map((slide, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`View slide ${idx + 1} of ${slideCount}: ${slide.title}`}
                onClick={() => setCurrentIndex(idx)}
                className="min-w-[28px] min-h-[32px] flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-950 rounded-full"
              >
                <span
                  className={`block h-2 rounded-full transition-all duration-300 ${
                    active
                      ? 'w-6 bg-slate-950'
                      : 'w-2 bg-slate-300 hover:bg-slate-500'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Admin Slide Selection & Ordering Modal (Edit Mode Only) */}
      {managerOpen && useDraftPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-[#111315] px-5 py-4 flex items-center justify-between gap-3 text-white shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-black">Manage Featured News &amp; Stories</h3>
                <p className="text-[11px] text-neutral-400">
                  Select and reorder existing news, uploaded videos, press releases, or stories shown on the Home page.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setManagerOpen(false);
                    setComposerOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#FFD600]" />
                  <span>Upload News</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManagerOpen(false)}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  aria-label="Close slide manager"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Active Order */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Selected Slides Order ({draftOrderIds.length})
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Rotates every 5 seconds
                  </span>
                </div>

                <div className="space-y-2">
                  {draftOrderIds.map((id, idx) => {
                    const item = articleMap[id];
                    if (!item) return null;
                    return (
                      <div
                        key={id}
                        className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#111315] text-[#FFD600] text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-950 truncate">{item.title}</p>
                            <p className="text-[11px] text-slate-500 truncate">{item.sourceLabel}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDraftArticle(idx, -1)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            title="Move earlier"
                          >
                            <ArrowUp className="w-3.5 h-3.5 text-slate-800" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftOrderIds.length - 1}
                            onClick={() => moveDraftArticle(idx, 1)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            title="Move later"
                          >
                            <ArrowDown className="w-3.5 h-3.5 text-slate-800" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDraftArticle(id)}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                            title="Remove from featured slides"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* All Available Content */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  Available Site Articles &amp; Stories
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableArticles.map(item => {
                    const selected = draftOrderIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleDraftArticle(item.id)}
                        className={`rounded-xl border p-3 text-left flex items-start justify-between gap-2.5 transition cursor-pointer ${
                          selected
                            ? 'border-[#0D5B36] bg-emerald-50/50'
                            : 'border-slate-200 bg-white hover:border-slate-900'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D5B36]">
                            {item.sourceLabel}
                          </p>
                          <p className="text-xs font-black text-slate-950 line-clamp-2">
                            {item.title}
                          </p>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[#0D5B36] text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {selected ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setManagerOpen(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSelection}
                onClick={() => void saveHorizonSelection(false)}
                className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingSelection}
                onClick={() => void saveHorizonSelection(true)}
                className="px-4 py-2 rounded-xl bg-[#FFD600] hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {savingSelection ? 'Saving...' : 'Publish Live'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload News / Video Modal (Edit Mode Only) */}
      {useDraftPreview && (
        <NewsComposerModal
          open={composerOpen}
          mode="create"
          defaultFeatureOnHome
          onClose={() => setComposerOpen(false)}
          onSaved={(_saved, featuredOnHome) => {
            if (featuredOnHome) {
              setCurrentIndex(0);
            }
          }}
        />
      )}
    </section>
  );
};
