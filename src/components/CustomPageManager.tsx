import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronRight,
  Film,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  CustomPageKind,
  CustomPageRecord,
  MediaAssetTargetType,
  useCms,
} from '../contexts/CmsContext';
import { useToast } from '../contexts/ToastContext';
import { formatNewsSubtitle, NEWS_TYPES, parseNewsSubtitle } from '../cms/newsMetadata';
import { isVideoMediaUrl, uploadMediaToCloudinary } from '../services/cloudinary';
import { BrandedImage, BrandedVideo, RygnLoadingRing } from './RygnMediaLoader';

export interface CustomParentOption {
  key: string;
  label: string;
}

interface CustomPageEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialKind?: CustomPageKind;
  initialParentKey?: string;
  editingPage?: CustomPageRecord | null;
  parentOptions: CustomParentOption[];
  onClose: () => void;
  onSaved?: (saved: CustomPageRecord) => void;
}

export const CustomPageEditorModal: React.FC<CustomPageEditorModalProps> = ({
  open,
  mode,
  initialKind = 'page',
  initialParentKey = 'about',
  editingPage = null,
  parentOptions,
  onClose,
  onSaved,
}) => {
  const { createCustomPage, updateCustomPage, recordMediaAsset } = useCms();
  const { showToast } = useToast();

  const [kind, setKind] = useState<CustomPageKind>(initialKind);
  const [entryType, setEntryType] = useState<'page' | 'subpage' | 'news'>(
    initialKind === 'page' ? 'page' : initialParentKey === 'news' ? 'news' : 'subpage'
  );
  const [newsCategory, setNewsCategory] = useState<string>('Education');
  const [parentKey, setParentKey] = useState<string>(initialParentKey);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);
  const [lastMediaFile, setLastMediaFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadingRef = useRef(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setUploadSuccessMsg(null);
    setUploadPercent(0);
    setUploadStage('');
    setLastMediaFile(null);
    if (mode === 'edit' && editingPage) {
      setKind(editingPage.kind);
      const isNewsEdit = editingPage.kind === 'subpage' && editingPage.parentKey === 'news';
      setEntryType(
        editingPage.kind === 'page' ? 'page' : isNewsEdit ? 'news' : 'subpage'
      );
      setParentKey(
        editingPage.kind === 'subpage'
          ? editingPage.parentKey
          : parentOptions[0]?.key || 'about'
      );
      setTitle(editingPage.title);
      if (isNewsEdit) {
        const parsed = parseNewsSubtitle(editingPage.subtitle, 'Community');
        setNewsCategory(parsed.newsType);
        setSubtitle(parsed.summaryText);
      } else {
        setNewsCategory('Education');
        setSubtitle(editingPage.subtitle);
      }
      setBodyText(editingPage.bodyText);
      setMediaUrl(editingPage.mediaUrl);
    } else {
      const startAsNews = initialKind === 'subpage' && initialParentKey === 'news';
      setKind(initialKind);
      setEntryType(initialKind === 'page' ? 'page' : startAsNews ? 'news' : 'subpage');
      setNewsCategory('Education');
      setParentKey(initialParentKey || parentOptions[0]?.key || 'about');
      setTitle('');
      setSubtitle('');
      setBodyText('');
      setMediaUrl('');
    }
  }, [open, mode, editingPage, initialKind, initialParentKey, parentOptions]);

  if (!open) return null;

  const uploadSelectedFile = async (file: File) => {
    if (uploadingRef.current || savingRef.current) return;
    uploadingRef.current = true;
    setLastMediaFile(file);
    setUploadingMedia(true);
    setErrorMsg(null);
    setUploadSuccessMsg(null);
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
      const targetType: MediaAssetTargetType =
        entryType === 'news' ? 'news_article' : 'custom_page';
      await recordMediaAsset(result, {
        targetType,
        targetId:
          editingPage?.pageDocId ||
          (entryType === 'news' ? 'new_news_article' : 'new_custom_page'),
      });
      setMediaUrl(result.secure_url);
      setUploadPercent(100);
      setLastMediaFile(null);
      setUploadSuccessMsg('Media uploaded to Cloudinary and attached.');
      showToast({ type: 'success', title: 'Media uploaded and attached.' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload media.');
    } finally {
      uploadingRef.current = false;
      setUploadingMedia(false);
      setUploadStage('');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || uploadingRef.current) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Please enter a title.');
      return;
    }

    const effectiveKind: CustomPageKind = entryType === 'page' ? 'page' : 'subpage';
    const effectiveParent =
      entryType === 'page' ? 'root' : entryType === 'news' ? 'news' : parentKey;
    const effectiveSubtitle =
      entryType === 'news'
        ? formatNewsSubtitle(newsCategory, subtitle)
        : subtitle.trim();

    savingRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (mode === 'edit' && editingPage) {
        await updateCustomPage(editingPage.pageDocId, {
          parentKey: editingPage.kind === 'subpage' ? effectiveParent : 'root',
          title: trimmedTitle,
          subtitle: effectiveSubtitle,
          bodyText,
          mediaUrl: mediaUrl.trim(),
        });
        showToast({
          type: 'success',
          title: `Updated ${
            entryType === 'news'
              ? 'news article'
              : editingPage.kind === 'page'
                ? 'page'
                : 'subpage'
          } "${trimmedTitle}".`,
        });
        onSaved?.({
          ...editingPage,
          parentKey: editingPage.kind === 'subpage' ? effectiveParent : 'root',
          title: trimmedTitle,
          subtitle: effectiveSubtitle,
          bodyText,
          mediaUrl: mediaUrl.trim(),
          updatedAtMs: Date.now(),
        });
      } else {
        const created = await createCustomPage({
          kind: effectiveKind,
          parentKey: effectiveParent,
          title: trimmedTitle,
          subtitle: effectiveSubtitle,
          bodyText,
          mediaUrl: mediaUrl.trim(),
        });
        showToast({
          type: 'success',
          title: `Created ${
            entryType === 'news' ? 'news article' : effectiveKind === 'page' ? 'page' : 'subpage'
          } "${created.title}".`,
        });
        onSaved?.(created);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save page.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const isVideo = isVideoMediaUrl(mediaUrl);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden my-auto">
        <div className="bg-[#0F0F0F] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderPlus className="w-5 h-5 text-[#FFD600] shrink-0" />
            <h2 className="font-black text-base tracking-tight truncate">
              {mode === 'edit'
                ? `Edit ${editingPage?.kind === 'subpage' ? 'Subpage' : 'Page'}`
                : 'Add Page or Subpage'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={e => void handleSubmit(e)} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {mode === 'create' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                Select Content Type
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('page');
                    setKind('page');
                  }}
                  className={`px-2.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                    entryType === 'page'
                      ? 'bg-[#FFD600] border-slate-950 text-slate-950 shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  New Page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('subpage');
                    setKind('subpage');
                  }}
                  className={`px-2.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                    entryType === 'subpage'
                      ? 'bg-[#FFD600] border-slate-950 text-slate-950 shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  New Subpage
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('news');
                    setKind('subpage');
                    setParentKey('news');
                  }}
                  className={`px-2.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                    entryType === 'news'
                      ? 'bg-[#0D5B36] border-[#0D5B36] text-white shadow-xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  News Article
                </button>
              </div>
            </div>
          )}

          {entryType === 'news' && (
            <div className="space-y-1.5">
              <label
                htmlFor="custom-news-type"
                className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
              >
                Select News Type
              </label>
              <select
                id="custom-news-type"
                value={newsCategory}
                onChange={e => setNewsCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
              >
                {NEWS_TYPES.map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {entryType === 'subpage' && (
            <div className="space-y-1.5">
              <label
                htmlFor="custom-page-parent"
                className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
              >
                Parent Page / Section
              </label>
              <select
                id="custom-page-parent"
                value={parentKey}
                onChange={e => setParentKey(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
              >
                {parentOptions.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="custom-page-title"
              className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
            >
              {entryType === 'news'
                ? 'News Title'
                : kind === 'page'
                  ? 'Page Title'
                  : 'Subpage Title'}
            </label>
            <input
              id="custom-page-title"
              type="text"
              value={title}
              maxLength={200}
              onChange={e => setTitle(e.target.value)}
              placeholder={
                entryType === 'news'
                  ? 'e.g., Youth Digital Learning Center Opens'
                  : kind === 'page'
                    ? 'e.g., Community Programs'
                    : 'e.g., Youth Leadership Training'
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-950 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="custom-page-subtitle"
              className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
            >
              {entryType === 'news' ? 'Date or Short Lead (Optional)' : 'Subtitle (Optional)'}
            </label>
            <input
              id="custom-page-subtitle"
              type="text"
              value={subtitle}
              maxLength={420}
              onChange={e => setSubtitle(e.target.value)}
              placeholder={
                entryType === 'news'
                  ? 'e.g., 1 December 2026 — Field report'
                  : 'Short summary shown beneath the title'
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="custom-page-media"
              className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
            >
              Photo or Video (Optional)
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingMedia}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {uploadingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FFD600]" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-[#FFD600]" />
                )}
                <span>{uploadingMedia ? uploadStage || 'Uploading...' : 'Upload Photo / Video'}</span>
              </button>
              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Remove Media</span>
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={e => void handleFileChange(e)}
              className="hidden"
            />
            <input
              id="custom-page-media"
              type="url"
              value={mediaUrl}
              onChange={e => setMediaUrl(e.target.value)}
              placeholder="Or paste https:// photo/video link"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />
            {uploadingMedia && (
              <div className="space-y-1 pt-1">
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0D5B36] transition-all duration-200"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>{uploadStage}</span>
                  <span className="tabular-nums font-bold">{uploadPercent}%</span>
                </div>
              </div>
            )}
            {uploadSuccessMsg && !uploadingMedia && (
              <p className="text-[11px] font-bold text-[#0D5B36]">{uploadSuccessMsg}</p>
            )}
            {(mediaUrl || uploadingMedia) && (
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 min-h-[140px] max-h-64 relative flex items-center justify-center">
                {mediaUrl &&
                  (isVideo ? (
                    <BrandedVideo
                      src={mediaUrl}
                      controls
                      className="w-full h-auto max-h-64 object-contain bg-slate-950"
                    />
                  ) : (
                    <BrandedImage
                      src={mediaUrl}
                      alt={title || 'Page preview'}
                      className="w-full h-auto max-h-64 object-contain mx-auto"
                    />
                  ))}
                {mediaUrl && !uploadingMedia && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[10px] font-bold flex items-center gap-1">
                    {isVideo ? <Film className="w-3 h-3" /> : <Camera className="w-3 h-3" />}
                    <span>{isVideo ? 'Video' : 'Photo'}</span>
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

          <div className="space-y-1.5">
            <label
              htmlFor="custom-page-body"
              className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider"
            >
              {entryType === 'news' ? 'News Article Written Box' : 'Page Text / Content'}
            </label>
            <textarea
              id="custom-page-body"
              rows={6}
              value={bodyText}
              maxLength={100000}
              onChange={e => setBodyText(e.target.value)}
              placeholder={
                entryType === 'news'
                  ? 'Write the full news article here...'
                  : 'Write the full text and details to display on this page...'
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {lastMediaFile && (
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => void uploadSelectedFile(lastMediaFile)}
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
              className="px-4 py-2.5 rounded-xl bg-[#0D5B36] hover:bg-[#094227] disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 shadow transition cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Publish & Add'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CustomPageViewProps {
  page: CustomPageRecord;
  childSubpages: CustomPageRecord[];
  parentLabel?: string;
  editMode: boolean;
  onBack: () => void;
  onOpenSubpage: (subpageId: string) => void;
  onEditPage: (page: CustomPageRecord) => void;
  onAddSubpage: (parentPageId: string) => void;
  onDeletePage: (page: CustomPageRecord) => Promise<void>;
}

export const CustomPageView: React.FC<CustomPageViewProps> = ({
  page,
  childSubpages,
  parentLabel,
  editMode,
  onBack,
  onOpenSubpage,
  onEditPage,
  onAddSubpage,
  onDeletePage,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(true);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isVideo = isVideoMediaUrl(page.mediaUrl);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeletePage(page);
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full px-5 sm:px-8 py-8 sm:py-12 space-y-6 bg-white text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-950 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{page.kind === 'subpage' && parentLabel ? `Back to ${parentLabel}` : 'Back to Menu'}</span>
        </button>

        {editMode && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditPage(page)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit Text &amp; Media</span>
            </button>

            {!confirmingDelete ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 rounded-lg px-2.5 py-1">
                <span className="text-[11px] font-bold text-rose-800">Delete?</span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  {deleting ? '...' : 'Yes'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  No
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {page.kind === 'subpage' && parentLabel && (
        <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]">
          {parentLabel}
        </p>
      )}

      {page.kind === 'page' && childSubpages.length > 0 ? (
        <button
          type="button"
          onClick={() => setDropdownOpen(prev => !prev)}
          aria-expanded={dropdownOpen}
          className="w-full flex items-center justify-between gap-4 py-1 text-left group cursor-pointer"
        >
          <h1
            onClick={e => {
              if (editMode) {
                e.stopPropagation();
                onEditPage(page);
              }
            }}
            className={`text-[28px] sm:text-[36px] font-black text-slate-950 leading-[1.1] tracking-tight ${
              editMode ? 'border border-dashed border-[#0D5B36]/80 rounded-md px-2 py-1' : ''
            }`}
          >
            {page.title}
          </h1>
          <span className="w-9 h-9 rounded-full bg-slate-100 group-hover:bg-[#FFD600] text-slate-950 flex items-center justify-center transition shrink-0">
            <ChevronDown
              className={`w-5 h-5 stroke-[2.5] transition-transform duration-200 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>
      ) : (
        <h1
          onClick={() => {
            if (editMode) onEditPage(page);
          }}
          className={`text-[30px] sm:text-[38px] font-black text-slate-950 leading-[1.1] tracking-tight ${
            editMode ? 'border border-dashed border-[#0D5B36]/80 rounded-md px-2 py-1 cursor-pointer hover:bg-emerald-50/40' : ''
          }`}
        >
          {page.title}
        </h1>
      )}

      {(page.subtitle || editMode) && (
        <p
          onClick={() => {
            if (editMode) onEditPage(page);
          }}
          className={`text-base sm:text-[17px] font-semibold text-slate-700 leading-[1.6] whitespace-pre-wrap ${
            editMode ? 'border border-dashed border-[#0D5B36]/80 rounded-md p-2 cursor-pointer hover:bg-emerald-50/40' : ''
          }`}
        >
          {page.subtitle || (editMode ? 'Tap to add a subtitle...' : '')}
        </p>
      )}

      {page.mediaUrl && (
        <div
          onClick={() => {
            if (editMode) onEditPage(page);
          }}
          className={`relative rounded-xl overflow-hidden shadow-md bg-slate-100 ${
            editMode ? 'ring-2 ring-dashed ring-[#0D5B36] cursor-pointer' : ''
          }`}
        >
          {isVideo ? (
            <BrandedVideo
              src={page.mediaUrl}
              controls
              preload="metadata"
              loaderSize="lg"
              className="w-full h-auto max-h-[75vh] object-contain mx-auto block bg-slate-950"
            />
          ) : (
            <BrandedImage
              src={page.mediaUrl}
              alt={page.title}
              referrerPolicy="no-referrer"
              loaderSize="lg"
              className="w-full h-auto max-h-[75vh] object-contain mx-auto block"
            />
          )}
        </div>
      )}

      {(page.bodyText || editMode) && (
        <div
          onClick={() => {
            if (editMode) onEditPage(page);
          }}
          className={`text-[#3A3A3A] text-base sm:text-[17px] leading-[1.7] font-normal whitespace-pre-wrap ${
            editMode ? 'border border-dashed border-[#0D5B36]/80 rounded-xl p-4 cursor-pointer hover:bg-emerald-50/40' : ''
          }`}
        >
          {page.bodyText || (editMode ? 'Tap to add page text content...' : '')}
        </div>
      )}

      {page.kind === 'page' && (childSubpages.length > 0 || editMode) && dropdownOpen && (
        <div className="border-l-[3px] border-[#FFD600] pl-4 sm:pl-5 space-y-3 py-1">
          {childSubpages.map(sub => (
            <button
              key={sub.pageDocId}
              type="button"
              onClick={() => onOpenSubpage(sub.pageDocId)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white hover:bg-[#FAFAF8] hover:border-slate-900 px-5 py-4 shadow-sm hover:shadow-md text-left transition-all cursor-pointer group"
            >
              <span className="text-[18px] sm:text-[19px] font-black text-slate-950 tracking-[-0.015em] leading-snug">
                {sub.title}
              </span>
              <span className="w-7 h-7 rounded-full bg-slate-100 group-hover:bg-[#FFD600] text-slate-800 group-hover:text-slate-950 flex items-center justify-center transition shrink-0">
                <ChevronRight className="w-4 h-4 stroke-[2.5] group-hover:translate-x-0.5 transition-transform" />
              </span>
            </button>
          ))}

          {editMode && (
            <button
              type="button"
              onClick={() => onAddSubpage(page.pageDocId)}
              className="w-full flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0D5B36] bg-emerald-50/50 hover:bg-emerald-50 px-5 py-3.5 text-sm font-extrabold text-[#0D5B36] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Subpage to {page.title}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
