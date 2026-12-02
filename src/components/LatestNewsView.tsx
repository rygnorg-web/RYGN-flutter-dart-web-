import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Film,
  Newspaper,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import { CustomPageRecord, useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { NEWS_TYPES, parseNewsSubtitle } from '../cms/newsMetadata';
import { isVideoMediaUrl } from '../services/cloudinary';
import { EditableMedia, EditableText } from './InlineEditable';
import { NewsComposerModal } from './NewsComposerModal';
import { BrandedImage, BrandedVideo } from './RygnMediaLoader';

type NewsCategoryFilter = 'All' | string;

interface LatestNewsViewProps {
  focusArticle?: { itemId: string; token: number } | null;
}

export const LatestNewsView: React.FC<LatestNewsViewProps> = ({ focusArticle }) => {
  const { user, authReady, isAdmin, canPublishContent } = useFirebase();
  const { editMode, getEffectiveValue, customPages, deleteCustomPage } = useCms();
  const { showToast } = useToast();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const useDraftPreview = canEdit;
  const canManageNewsPosts = canEdit && canPublishContent;

  const [selectedCategory, setSelectedCategory] = useState<NewsCategoryFilter>('All');
  const [featuredExpanded, setFeaturedExpanded] = useState(() => focusArticle?.itemId === 'featured');
  const [expandedStoryId, setExpandedStoryId] = useState<string | null>(() =>
    focusArticle?.itemId && focusArticle.itemId !== 'featured' ? focusArticle.itemId : null
  );
  const [composerState, setComposerState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    editingArticle: CustomPageRecord | null;
  }>({ open: false, mode: 'create', editingArticle: null });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const featuredArticleRef = useRef<HTMLElement | null>(null);
  const storyRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!focusArticle?.itemId) return;
    setSelectedCategory('All');
    if (focusArticle.itemId === 'featured') {
      setFeaturedExpanded(true);
      const timer = window.setTimeout(() => {
        featuredArticleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(timer);
    }
    setExpandedStoryId(focusArticle.itemId);
    const timer = window.setTimeout(() => {
      storyRefs.current[focusArticle.itemId]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [focusArticle]);

  const pageTitle = getEffectiveValue('latest_news_page_title', useDraftPreview);

  const dispatches = [
    {
      id: 'item_1',
      catId: 'latest_news_item_1_cat',
      dateId: 'latest_news_item_1_date',
      titleId: 'latest_news_item_1_title',
      summaryId: 'latest_news_item_1_summary',
      bodyId: 'latest_news_item_1_body',
      mediaId: 'latest_news_item_1_media',
    },
    {
      id: 'item_2',
      catId: 'latest_news_item_2_cat',
      dateId: 'latest_news_item_2_date',
      titleId: 'latest_news_item_2_title',
      summaryId: 'latest_news_item_2_summary',
      bodyId: 'latest_news_item_2_body',
      mediaId: 'latest_news_item_2_media',
    },
    {
      id: 'item_3',
      catId: 'latest_news_item_3_cat',
      dateId: 'latest_news_item_3_date',
      titleId: 'latest_news_item_3_title',
      summaryId: 'latest_news_item_3_summary',
      bodyId: 'latest_news_item_3_body',
      mediaId: 'latest_news_item_3_media',
    },
  ];

  const uploadedNews = useMemo(() => {
    return customPages
      .filter(p => p.parentKey === 'news')
      .slice()
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [customPages]);

  const filteredUploadedNews = uploadedNews.filter(article => {
    if (selectedCategory === 'All' || useDraftPreview) return true;
    const { newsType } = parseNewsSubtitle(article.subtitle, 'Community');
    return newsType.toLowerCase().includes(selectedCategory.toLowerCase());
  });

  const filteredDispatches = dispatches.filter(item => {
    if (selectedCategory === 'All' || useDraftPreview) return true;
    const catValue = getEffectiveValue(item.catId, useDraftPreview).toLowerCase();
    return catValue.includes(selectedCategory.toLowerCase());
  });

  const extraUploadedTypes = useMemo(() => {
    const builtInLower = new Set<string>(NEWS_TYPES.map(t => t.toLowerCase()));
    const extras: string[] = [];
    for (const item of uploadedNews) {
      const { newsType } = parseNewsSubtitle(item.subtitle, 'Community');
      if (newsType && !builtInLower.has(newsType.toLowerCase()) && !extras.includes(newsType)) {
        extras.push(newsType);
      }
    }
    return extras;
  }, [uploadedNews]);

  const categories: NewsCategoryFilter[] = ['All', ...NEWS_TYPES, ...extraUploadedTypes];

  const handleDeleteUploadedNews = async (article: CustomPageRecord) => {
    setDeletingId(article.pageDocId);
    try {
      await deleteCustomPage(article.pageDocId);
      showToast({
        type: 'success',
        title: `Deleted news article "${article.title}".`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Unable to delete news article.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const mediaGalleryItems = [
    {
      id: 'gallery_1',
      mediaId: 'latest_news_gallery_1_media',
      captionId: 'latest_news_gallery_1_caption',
    },
    {
      id: 'gallery_2',
      mediaId: 'latest_news_gallery_2_media',
      captionId: 'latest_news_gallery_2_caption',
    },
  ];

  return (
    <div className="@container w-full bg-white text-slate-900">
      {/* Newsroom Masthead */}
      <section className="px-5 pt-6 pb-6 @[500px]:px-7 @[500px]:pt-8 border-b border-slate-200 bg-[#FAFAF8]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]">
            <Newspaper className="w-3.5 h-3.5 shrink-0" />
            <EditableText itemId="latest_news_kicker" />
          </div>

          {canManageNewsPosts && (
            <button
              type="button"
              onClick={() =>
                setComposerState({ open: true, mode: 'create', editingArticle: null })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#FFD600]" />
              <span>Upload News / Video</span>
            </button>
          )}
        </div>

        <EditableText
          itemId="latest_news_page_title"
          as="h1"
          className="text-[28px] @[500px]:text-[36px] font-black text-slate-950 leading-[1.1] tracking-tight [text-wrap:balance]"
        />

        <EditableText
          itemId="latest_news_hero_subtitle"
          as="p"
          className="mt-3 text-sm @[500px]:text-[15px] text-[#3A3A3A] leading-[1.6] font-normal whitespace-pre-wrap max-w-3xl"
        />

        {/* Lead Featured Story Card (supports both Photo & Video upload from device gallery) */}
        <article
          ref={featuredArticleRef}
          className="mt-6 rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs grid grid-cols-1 @[680px]:grid-cols-12 items-start scroll-mt-20"
        >
          <div className="relative @[680px]:col-span-5 bg-slate-100 overflow-hidden">
            <EditableMedia
              itemId="latest_news_featured_image"
              alt={pageTitle}
              allowVideo
              wrapperClassName="w-full"
              imgClassName="w-full h-auto block"
            />
          </div>

          <div className="p-5 @[500px]:p-6 @[680px]:col-span-7 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold">
                <span className="inline-flex items-center px-2.5 py-0.5 bg-[#FFD600] text-slate-950 uppercase tracking-wider font-black">
                  <EditableText itemId="latest_news_featured_badge" />
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <Calendar className="w-3.5 h-3.5 text-[#0D5B36]" />
                  <EditableText itemId="latest_news_featured_date" />
                </span>
              </div>

              <EditableText
                itemId="latest_news_featured_title"
                as="h2"
                className="text-xl @[500px]:text-2xl font-black text-slate-950 leading-[1.2] tracking-tight"
              />

              <EditableText
                itemId="latest_news_featured_summary"
                as="p"
                className="text-sm text-[#3A3A3A] leading-[1.65] whitespace-pre-wrap"
              />

              {(featuredExpanded || useDraftPreview) && (
                <div className="pt-3 border-t border-slate-100">
                  <EditableText
                    itemId="latest_news_featured_body"
                    as="p"
                    className="text-sm text-slate-700 leading-[1.7] whitespace-pre-wrap"
                  />
                </div>
              )}
            </div>

            {!useDraftPreview && (
              <div>
                <button
                  type="button"
                  onClick={() => setFeaturedExpanded(prev => !prev)}
                  aria-expanded={featuredExpanded}
                  className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-950 border-b-2 border-[#FFD600] pb-0.5 hover:text-[#0D5B36] transition cursor-pointer"
                >
                  <span>{featuredExpanded ? 'Show Less' : 'Read Full Dispatch'}</span>
                  {featuredExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>
        </article>
      </section>

      {/* Topic Filter & Chronological Updates */}
      <section className="px-5 py-6 @[500px]:px-7 border-b border-slate-200 space-y-5 bg-white">
        <div className="flex flex-col @[560px]:flex-row @[560px]:items-center @[560px]:justify-between gap-3 border-b border-slate-200 pb-4">
          <EditableText
            itemId="latest_news_feed_heading"
            as="h2"
            className="text-lg @[500px]:text-xl font-black text-slate-950 tracking-tight"
          />

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter news by topic">
            {categories.map(category => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                    active
                      ? 'bg-slate-950 text-white border-slate-950'
                      : 'bg-[#FAFAF8] text-slate-800 border-slate-300 hover:border-slate-950'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {filteredUploadedNews.length === 0 && filteredDispatches.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-600">
              No updates match the selected topic filter right now.
            </div>
          ) : (
            <>
              {filteredUploadedNews.map(article => {
                const { newsType, summaryText } = parseNewsSubtitle(article.subtitle, 'Community');
                const isOpen = expandedStoryId === article.pageDocId || useDraftPreview;
                const isVideo = isVideoMediaUrl(article.mediaUrl);
                const excerpt =
                  article.bodyText.length > 220
                    ? `${article.bodyText.slice(0, 220).trim()}...`
                    : article.bodyText;

                return (
                  <article
                    key={article.pageDocId}
                    ref={el => {
                      storyRefs.current[article.pageDocId] = el;
                    }}
                    className="py-5 grid grid-cols-1 @[600px]:grid-cols-12 gap-4 items-start scroll-mt-20"
                  >
                    <div
                      className={`@[600px]:col-span-4 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative ${
                        article.mediaUrl ? '' : 'h-[180px] @[600px]:h-[160px]'
                      }`}
                    >
                      {article.mediaUrl ? (
                        isVideo ? (
                          <BrandedVideo
                            src={article.mediaUrl}
                            controls
                            playsInline
                            preload="metadata"
                            aria-label={article.title}
                            className="w-full h-auto block bg-black"
                          />
                        ) : (
                          <BrandedImage
                            src={article.mediaUrl}
                            alt={article.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-auto block"
                          />
                        )
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#0D5B36] to-slate-900 flex items-center justify-center p-4 text-center">
                          <span className="text-white/75 text-xs font-extrabold uppercase tracking-wider">
                            {newsType}
                          </span>
                        </div>
                      )}
                      {isVideo && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/80 text-[#FFD600] text-[10px] font-extrabold inline-flex items-center gap-1 pointer-events-none">
                          <Film className="w-3 h-3" />
                          <span>Video</span>
                        </span>
                      )}
                    </div>

                    <div className="@[600px]:col-span-8 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-[#0D5B36] border border-emerald-200 uppercase tracking-wider">
                            <Tag className="w-3 h-3" />
                            <span>{newsType}</span>
                          </span>
                          {summaryText && <span className="text-slate-500">{summaryText}</span>}
                        </div>

                        {canManageNewsPosts && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setComposerState({
                                  open: true,
                                  mode: 'edit',
                                  editingArticle: article,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-[11px] font-bold cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === article.pageDocId}
                              onClick={() => void handleDeleteUploadedNews(article)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{deletingId === article.pageDocId ? '...' : 'Delete'}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <h3 className="text-base @[500px]:text-lg font-black text-slate-950 leading-snug">
                        {article.title}
                      </h3>

                      {!isOpen && excerpt && (
                        <p className="text-sm text-[#3A3A3A] leading-[1.65] whitespace-pre-wrap">
                          {excerpt}
                        </p>
                      )}

                      {isOpen && article.bodyText && (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-[#FAFAF8] p-4">
                          <p className="text-xs @[500px]:text-sm text-slate-700 leading-[1.7] whitespace-pre-wrap">
                            {article.bodyText}
                          </p>
                        </div>
                      )}

                      {!useDraftPreview && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedStoryId(prev =>
                              prev === article.pageDocId ? null : article.pageDocId
                            )
                          }
                          aria-expanded={isOpen}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-950 hover:text-[#0D5B36] transition cursor-pointer pt-1"
                        >
                          <span>{isOpen ? 'Close Story' : 'Read Update'}</span>
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}

              {filteredDispatches.map(story => {
                const isOpen = expandedStoryId === story.id || useDraftPreview;
                const storyTitle = getEffectiveValue(story.titleId, useDraftPreview);
                return (
                  <article
                    key={story.id}
                    ref={el => {
                      storyRefs.current[story.id] = el;
                    }}
                    className="py-5 grid grid-cols-1 @[600px]:grid-cols-12 gap-4 items-start scroll-mt-20"
                  >
                    <div className="@[600px]:col-span-4 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <EditableMedia
                        itemId={story.mediaId}
                        alt={storyTitle}
                        allowVideo
                        wrapperClassName="w-full"
                        imgClassName="w-full h-auto block"
                      />
                    </div>

                    <div className="@[600px]:col-span-8 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-[#0D5B36] border border-emerald-200 uppercase tracking-wider">
                          <Tag className="w-3 h-3" />
                          <EditableText itemId={story.catId} />
                        </span>
                        <span className="text-slate-500">
                          <EditableText itemId={story.dateId} />
                        </span>
                      </div>

                      <h3 className="text-base @[500px]:text-lg font-black text-slate-950 leading-snug">
                        <EditableText itemId={story.titleId} />
                      </h3>

                      <EditableText
                        itemId={story.summaryId}
                        as="p"
                        className="text-sm text-[#3A3A3A] leading-[1.65] whitespace-pre-wrap"
                      />

                      {isOpen && (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-[#FAFAF8] p-4">
                          <EditableText
                            itemId={story.bodyId}
                            as="p"
                            className="text-xs @[500px]:text-sm text-slate-700 leading-[1.7] whitespace-pre-wrap"
                          />
                        </div>
                      )}

                      {!useDraftPreview && (
                        <button
                          type="button"
                          onClick={() => setExpandedStoryId(prev => (prev === story.id ? null : story.id))}
                          aria-expanded={isOpen}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-950 hover:text-[#0D5B36] transition cursor-pointer pt-1"
                        >
                          <span>{isOpen ? 'Close Story' : 'Read Update'}</span>
                          {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </>
          )}
        </div>
      </section>

      {/* News Photos & Videos Reel (Device Gallery Photo & Video Upload in Edit Mode) */}
      <section className="px-5 py-6 @[500px]:px-7 bg-[#FAFAF8] space-y-4">
        <div className="flex items-center gap-2 text-[#0D5B36]">
          <Film className="w-4 h-4 shrink-0" />
          <EditableText
            itemId="latest_news_gallery_heading"
            as="h2"
            className="text-lg @[500px]:text-xl font-black text-slate-950 tracking-tight"
          />
        </div>

        <div className="grid grid-cols-1 @[560px]:grid-cols-2 gap-4 items-start">
          {mediaGalleryItems.map(item => {
            const caption = getEffectiveValue(item.captionId, useDraftPreview);
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs flex flex-col"
              >
                <div className="relative w-full bg-slate-100 overflow-hidden">
                  <EditableMedia
                    itemId={item.mediaId}
                    alt={caption}
                    allowVideo
                    wrapperClassName="w-full"
                    imgClassName="w-full h-auto block"
                  />
                </div>
                <div className="p-4 border-t border-slate-100">
                  <EditableText
                    itemId={item.captionId}
                    as="p"
                    className="text-xs @[500px]:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {canManageNewsPosts && (
        <NewsComposerModal
          open={composerState.open}
          mode={composerState.mode}
          editingArticle={composerState.editingArticle}
          defaultFeatureOnHome
          onClose={() =>
            setComposerState({ open: false, mode: 'create', editingArticle: null })
          }
        />
      )}
    </div>
  );
};
