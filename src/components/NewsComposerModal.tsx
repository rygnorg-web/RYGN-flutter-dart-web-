import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Film,
  Loader2,
  Newspaper,
  Save,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { CustomPageRecord, useCms } from '../contexts/CmsContext';
import { useToast } from '../contexts/ToastContext';
import {
  formatNewsSubtitle,
  NEWS_TYPES,
  parseNewsSubtitle,
} from '../cms/newsMetadata';
import { isVideoMediaUrl, uploadMediaToCloudinary } from '../services/cloudinary';
import { BrandedImage, BrandedVideo, RygnLoadingRing } from './RygnMediaLoader';

interface NewsComposerModalProps {
  open: boolean;
  mode?: 'create' | 'edit';
  editingArticle?: CustomPageRecord | null;
  defaultFeatureOnHome?: boolean;
  onClose: () => void;
  onSaved?: (saved: CustomPageRecord, featuredOnHome: boolean) => void;
}

export const NewsComposerModal: React.FC<NewsComposerModalProps> = ({
  open,
  mode = 'create',
  editingArticle = null,
  defaultFeatureOnHome = true,
  onClose,
  onSaved,
}) => {
  const {
    createCustomPage,
    updateCustomPage,
    getEffectiveValue,
    publishItem,
    recordMediaAsset,
  } = useCms();
  const { showToast } = useToast();

  const [newsType, setNewsType] = useState<string>('Education');
  const [customTypeText, setCustomTypeText] = useState<string>('');
  const [useCustomType, setUseCustomType] = useState<boolean>(false);
  const [title, setTitle] = useState<string>('');
  const [leadOrDate, setLeadOrDate] = useState<string>('');
  const [articleBody, setArticleBody] = useState<string>('');
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [featureOnHome, setFeatureOnHome] = useState<boolean>(defaultFeatureOnHome);

  const [uploadingMedia, setUploadingMedia] = useState<boolean>(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [uploadStage, setUploadStage] = useState<string>('');
  const [lastMediaFile, setLastMediaFile] = useState<File | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const uploadingRef = useRef<boolean>(false);
  const savingRef = useRef<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setUploadPercent(0);
    setUploadStage('');
    setLastMediaFile(null);

    if (mode === 'edit' && editingArticle) {
      const parsed = parseNewsSubtitle(editingArticle.subtitle);
      const isKnown = NEWS_TYPES.some(
        t => t.toLowerCase() === parsed.newsType.toLowerCase()
      );
      if (isKnown) {
        const matched = NEWS_TYPES.find(
          t => t.toLowerCase() === parsed.newsType.toLowerCase()
        )!;
        setUseCustomType(false);
        setNewsType(matched);
        setCustomTypeText('');
      } else {
        setUseCustomType(true);
        setNewsType(parsed.newsType);
        setCustomTypeText(parsed.newsType);
      }
      setTitle(editingArticle.title);
      setLeadOrDate(parsed.summaryText);
      setArticleBody(editingArticle.bodyText);
      setMediaUrl(editingArticle.mediaUrl);
      const currentIds = getEffectiveValue('home_horizon_featured_ids', true)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      setFeatureOnHome(currentIds.includes(`custom_${editingArticle.pageDocId}`));
    } else {
      const todayLabel = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date());
      setUseCustomType(false);
      setNewsType('Education');
      setCustomTypeText('');
      setTitle('');
      setLeadOrDate(todayLabel);
      setArticleBody('');
      setMediaUrl('');
      setFeatureOnHome(defaultFeatureOnHome);
    }
  }, [open, mode, editingArticle, defaultFeatureOnHome, getEffectiveValue]);

  if (!open) return null;

  const handleMediaFileSelected = async (file: File) => {
    if (uploadingRef.current || savingRef.current) return;
    uploadingRef.current = true;
    setLastMediaFile(file);
    setUploadingMedia(true);
    setErrorMsg(null);
    setUploadPercent(0);
    setUploadStage('Preparing upload...');
    try {
      const result = await uploadMediaToCloudinary(file, {
        allowVideo: true,
        onProgress: (pct, stage) => {
          setUploadPercent(pct);
          setUploadStage(stage);
        },
      });
      setUploadStage('Saving media metadata...');
      await recordMediaAsset(result, {
        targetType: 'news_article',
        targetId: editingArticle?.pageDocId || 'new_news_article',
      });
      setMediaUrl(result.secure_url);
      setUploadPercent(100);
      setLastMediaFile(null);
      showToast({
        type: 'success',
        title:
          result.resource_type === 'video' || isVideoMediaUrl(result.secure_url)
            ? 'Video uploaded and attached.'
            : 'Photo uploaded and attached.',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload selected file.');
    } finally {
      uploadingRef.current = false;
      setUploadingMedia(false);
      setUploadStage('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || uploadingRef.current) return;
    const cleanTitle = title.trim();
    const cleanBody = articleBody.trim();
    const chosenType = (useCustomType ? customTypeText : newsType).trim();

    if (!chosenType) {
      setErrorMsg('Please select or enter a news type.');
      return;
    }
    if (!cleanTitle) {
      setErrorMsg('Please enter a news title.');
      return;
    }
    if (!cleanBody) {
      setErrorMsg('Please write the news article content in the article box.');
      return;
    }

    const formattedSubtitle = formatNewsSubtitle(chosenType, leadOrDate);

    savingRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      let savedRecord: CustomPageRecord;
      if (mode === 'edit' && editingArticle) {
        await updateCustomPage(editingArticle.pageDocId, {
          parentKey: 'news',
          title: cleanTitle,
          subtitle: formattedSubtitle,
          bodyText: cleanBody,
          mediaUrl: mediaUrl.trim(),
        });
        savedRecord = {
          ...editingArticle,
          parentKey: 'news',
          title: cleanTitle,
          subtitle: formattedSubtitle,
          bodyText: cleanBody,
          mediaUrl: mediaUrl.trim(),
          updatedAtMs: Date.now(),
        };
      } else {
        savedRecord = await createCustomPage({
          kind: 'subpage',
          parentKey: 'news',
          title: cleanTitle,
          subtitle: formattedSubtitle,
          bodyText: cleanBody,
          mediaUrl: mediaUrl.trim(),
        });
      }

      const customSlideId = `custom_${savedRecord.pageDocId}`;
      const existingIds = getEffectiveValue('home_horizon_featured_ids', true)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      if (featureOnHome && !existingIds.includes(customSlideId)) {
        const nextIds = [customSlideId, ...existingIds].join(',');
        await publishItem('home_horizon_featured_ids', nextIds);
      } else if (!featureOnHome && existingIds.includes(customSlideId)) {
        const remaining = existingIds.filter(id => id !== customSlideId);
        if (remaining.length > 0) {
          await publishItem('home_horizon_featured_ids', remaining.join(','));
        }
      }

      showToast({
        type: 'success',
        title:
          mode === 'edit'
            ? `Updated news article "${cleanTitle}".`
            : `Published news article "${cleanTitle}".`,
      });
      onSaved?.(savedRecord, featureOnHome);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save news article.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const isVideo = isVideoMediaUrl(mediaUrl);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto">
        <div className="bg-[#111315] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Newspaper className="w-5 h-5 text-[#FFD600] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-black text-base tracking-tight truncate">
                {mode === 'edit' ? 'Edit News Article & Video' : 'Upload News Article & Video'}
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                Choose a news type, upload photo or video, add title, and write the full article.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close news uploader"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={e => void handleSave(e)}
          className="p-5 space-y-4 max-h-[82vh] overflow-y-auto"
        >
          {/* 1. Select News Type */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="news-type-select"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 uppercase tracking-wider"
              >
                <Tag className="w-3.5 h-3.5 text-[#0D5B36]" />
                <span>Select News Type</span>
              </label>
              <span className="text-[11px] font-semibold text-slate-500">
                Used for badge &amp; filtering
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {NEWS_TYPES.map(typeOpt => {
                const active = !useCustomType && newsType === typeOpt;
                return (
                  <button
                    key={typeOpt}
                    type="button"
                    onClick={() => {
                      setUseCustomType(false);
                      setNewsType(typeOpt);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                      active
                        ? 'bg-[#FFD600] border-slate-950 text-slate-950 shadow-xs'
                        : 'bg-[#FAFAF8] border-slate-200 text-slate-700 hover:border-slate-900'
                    }`}
                  >
                    {typeOpt}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setUseCustomType(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                  useCustomType
                    ? 'bg-[#0D5B36] border-[#0D5B36] text-white shadow-xs'
                    : 'bg-[#FAFAF8] border-slate-200 text-slate-700 hover:border-slate-900'
                }`}
              >
                Other Type
              </button>
            </div>

            {useCustomType ? (
              <input
                id="news-type-select"
                type="text"
                maxLength={40}
                value={customTypeText}
                onChange={e => setCustomTypeText(e.target.value)}
                placeholder="Enter custom news type (e.g., Youth Summit, Relief Alert)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-950 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
              />
            ) : (
              <select
                id="news-type-select"
                value={newsType}
                onChange={e => {
                  setUseCustomType(false);
                  setNewsType(e.target.value);
                }}
                className="sr-only"
                aria-label="News Type"
              >
                {NEWS_TYPES.map(typeOpt => (
                  <option key={typeOpt} value={typeOpt}>
                    {typeOpt}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 2. News Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="news-composer-title"
              className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider"
            >
              News Title
            </label>
            <input
              id="news-composer-title"
              dir="auto"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Enter headline / news title..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-950 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />
          </div>

          {/* 3. Date or Short Summary */}
          <div className="space-y-1.5">
            <label
              htmlFor="news-composer-lead"
              className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider"
            >
              Date or Short Lead Note (Optional)
            </label>
            <input
              id="news-composer-lead"
              dir="auto"
              type="text"
              maxLength={420}
              value={leadOrDate}
              onChange={e => setLeadOrDate(e.target.value)}
              placeholder="e.g., 1 December 2026 — Field update from Youth Center"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />
          </div>

          {/* 4. Upload Photo or Video */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5">
            <label
              htmlFor="news-composer-media-url"
              className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider"
            >
              News Photo or Video (Upload from Gallery)
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {uploadingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FFD600]" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#FFD600]" />
                )}
                <span>{uploadingMedia ? uploadStage || 'Uploading...' : 'Upload Photo / Video'}</span>
              </button>

              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D5B36] hover:bg-[#094227] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-[#FFD600]" />
                <span>Select Video</span>
              </button>

              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear Media</span>
                </button>
              )}
            </div>

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleMediaFileSelected(file);
              }}
              className="hidden"
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleMediaFileSelected(file);
              }}
              className="hidden"
            />

            {uploadingMedia && (
              <div className="space-y-1 pt-1">
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0D5B36] transition-all duration-200"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
                <p className="text-[11px] font-semibold text-slate-600">{uploadStage}</p>
              </div>
            )}

            <input
              id="news-composer-media-url"
              type="url"
              value={mediaUrl}
              onChange={e => setMediaUrl(e.target.value)}
              placeholder="Or paste https:// photo or video link"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />

            {(mediaUrl || uploadingMedia) && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 min-h-[140px] max-h-72 relative flex items-center justify-center">
                {mediaUrl &&
                  (isVideo ? (
                    <BrandedVideo
                      src={mediaUrl}
                      controls
                      playsInline
                      className="w-full h-auto max-h-72 object-contain bg-black"
                    />
                  ) : (
                    <BrandedImage
                      src={mediaUrl}
                      alt={title || 'News media preview'}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto max-h-72 object-contain mx-auto"
                    />
                  ))}
                {mediaUrl && !uploadingMedia && (
                  <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-slate-950/80 text-white text-[10px] font-bold flex items-center gap-1">
                    {isVideo ? <Film className="w-3 h-3 text-[#FFD600]" /> : <Camera className="w-3 h-3 text-[#FFD600]" />}
                    <span>{isVideo ? 'Video Ready' : 'Photo Ready'}</span>
                  </span>
                )}
                {uploadingMedia && (
                  <RygnLoadingRing
                    size="md"
                    statusText={uploadStage || 'Uploading media...'}
                    progressPercent={uploadPercent}
                    overlayClassName="bg-slate-950/65"
                  />
                )}
              </div>
            )}
          </div>

          {/* 5. News Article Written Box */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="news-composer-body"
                className="block text-xs font-extrabold text-slate-800 uppercase tracking-wider"
              >
                News Article Written Box
              </label>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {articleBody.length.toLocaleString()} / 100,000
              </span>
            </div>
            <textarea
              id="news-composer-body"
              dir="auto"
              rows={7}
              required
              maxLength={100000}
              value={articleBody}
              onChange={e => setArticleBody(e.target.value)}
              placeholder="Write the full news article here..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600] resize-y"
            />
          </div>

          {/* 6. Home Carousel Feature Toggle */}
          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#FAFAF8] px-3.5 py-2.5 cursor-pointer select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={featureOnHome}
              onClick={() => setFeatureOnHome(prev => !prev)}
              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                featureOnHome
                  ? 'bg-[#0D5B36] border-[#0D5B36] text-white'
                  : 'bg-white border-slate-300 text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </button>
            <div className="text-xs">
              <span className="font-extrabold text-slate-950 block">
                Feature this article in Home Page News &amp; Stories Carousel
              </span>
              <span className="text-slate-500">
                Visitors can tap Read More on the Home slide to open the full article and video.
              </span>
            </div>
          </label>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {lastMediaFile && (
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => void handleMediaFileSelected(lastMediaFile)}
                  className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingMedia}
              className="px-5 py-2.5 rounded-xl bg-[#0D5B36] hover:bg-[#094227] disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 shadow transition cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[#FFD600]" />
              )}
              <span>
                {saving ? 'Publishing...' : mode === 'edit' ? 'Save News Article' : 'Publish News Article'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
