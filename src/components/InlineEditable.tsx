import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Mail,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import rygnLogo from '../assets/rygn-logo.jpg';
import {
  CMS_PAGES,
  CMS_REGISTRY_MAP,
  CMS_TEXT_MAX_LENGTH,
  validateCmsValue,
} from '../cms/contentRegistry';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { isVideoMediaUrl, uploadMediaToCloudinary } from '../services/cloudinary';
import { BoardMemberModal } from './BoardMemberModal';
import { BrandedImage, BrandedVideo, RygnLoadingRing } from './RygnMediaLoader';

interface EditableTextProps {
  itemId: string;
  children?: React.ReactNode;
  className?: string;
  as?: 'span' | 'div' | 'p' | 'h1' | 'h2';
  directTapEdits?: boolean;
  badgeInset?: boolean;
  darkSurface?: boolean;
}

export const EditableText: React.FC<EditableTextProps> = ({
  itemId,
  children,
  className = '',
  as = 'span',
  directTapEdits = true,
  badgeInset = false,
  darkSurface = false,
}) => {
  const { user, authReady, isAdmin } = useFirebase();
  const { editMode, getEffectiveValue, getDraftValue, openInlineEdit } = useCms();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const value = getEffectiveValue(itemId, canEdit);
  const hasDraft = canEdit && getDraftValue(itemId) !== undefined;
  const reg = CMS_REGISTRY_MAP[itemId];
  const Tag = as;
  const isBlockTag = as === 'div' || as === 'p' || as === 'h1' || as === 'h2';

  if (!canEdit) {
    return <Tag className={className}>{children ?? value}</Tag>;
  }

  const handleOpen = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    openInlineEdit(itemId);
  };

  return (
    <Tag
      onClick={directTapEdits ? handleOpen : undefined}
      className={`${className} relative ${isBlockTag ? 'block' : 'inline-block'} border border-dashed ${
        hasDraft
          ? 'border-amber-400 bg-amber-400/10'
          : darkSurface
            ? 'border-emerald-400/80 hover:bg-emerald-500/10'
            : 'border-[#0D5B36]/80 hover:bg-emerald-50/40'
      } rounded-md ${isBlockTag ? 'p-1.5 pr-7' : 'px-1.5 py-0.5 pr-6'} transition ${
        directTapEdits ? 'cursor-pointer' : ''
      }`}
    >
      {children ?? value}
      <span
        role="button"
        tabIndex={0}
        onClick={handleOpen}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') handleOpen(e);
        }}
        title={`Edit ${reg?.label || itemId}`}
        aria-label={`Edit ${reg?.label || itemId}`}
        className={`absolute ${
          badgeInset ? 'top-1 right-1' : '-top-2.5 -right-2'
        } z-20 w-5 h-5 rounded-full ${
          hasDraft ? 'bg-amber-500 text-slate-950' : 'bg-[#0D5B36] hover:bg-[#094227] text-white'
        } border border-white shadow-md flex items-center justify-center cursor-pointer transition hover:scale-110`}
      >
        <Pencil className="w-2.5 h-2.5" />
      </span>
    </Tag>
  );
};

interface EditableMediaProps {
  itemId: string;
  alt: string;
  imgClassName?: string;
  wrapperClassName?: string;
  directTapEdits?: boolean;
  compactBadge?: boolean;
  allowVideo?: boolean;
  fallbackNode?: React.ReactNode;
}

export const EditableMedia: React.FC<EditableMediaProps> = ({
  itemId,
  alt,
  imgClassName = '',
  wrapperClassName = '',
  directTapEdits = true,
  compactBadge = false,
  allowVideo,
  fallbackNode,
}) => {
  const { user, authReady, isAdmin } = useFirebase();
  const {
    editMode,
    cmsLoading,
    getEffectiveValue,
    getDraftValue,
    openInlineMediaFile,
    openInlineEdit,
  } = useCms();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const src = getEffectiveValue(itemId, canEdit);
  const hasDraft = canEdit && getDraftValue(itemId) !== undefined;
  const reg = CMS_REGISTRY_MAP[itemId];
  const supportsVideo = Boolean(allowVideo ?? reg?.allowVideo);
  const isVideo = isVideoMediaUrl(src);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const isLogoItem = reg?.contentType === 'logo';
  const hasMedia = Boolean(src && src.trim());
  const showInitialCmsLoader = !hasMedia && !isLogoItem && cmsLoading;
  const isBoardPortrait = itemId.startsWith('board_member_') && itemId.endsWith('_photo');

  const defaultNeutralFallback = isBoardPortrait ? (
    <div className="w-full min-h-[210px] bg-gradient-to-br from-slate-100 via-[#FAFAF8] to-emerald-50/50 flex flex-col items-center justify-center px-4 py-8 text-center">
      <div className="w-16 h-16 rounded-full bg-white border-2 border-[#0D5B36]/25 shadow-xs flex items-center justify-center mb-2">
        <User className="w-7 h-7 text-[#0D5B36]" />
      </div>
      <p className="text-xs font-bold text-slate-700">{alt || 'Board Member'}</p>
    </div>
  ) : compactBadge ? (
    <div className="w-full aspect-[4/3] min-h-[84px] bg-gradient-to-br from-slate-100 via-[#FAFAF8] to-emerald-50/40 flex flex-col items-center justify-center p-3 text-center">
      <ImageIcon className="w-6 h-6 text-[#0D5B36]/75" />
    </div>
  ) : (
    <div className="w-full min-h-[200px] sm:min-h-[240px] bg-gradient-to-br from-[#0F0F0F] via-[#0D5B36]/90 to-[#093B23] flex flex-col items-center justify-center gap-3 px-6 py-10 text-center text-white">
      <div className="w-12 h-12 rounded-xl bg-[#EAEAEA] p-1.5 shadow-md ring-1 ring-white/30 flex items-center justify-center">
        <img
          src={rygnLogo}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-contain"
        />
      </div>
      <div className="space-y-1 max-w-md">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#FFD600]">
          Rohingya Young Generation Network
        </p>
        {alt && (
          <p className="text-sm sm:text-base font-black text-white/95 leading-snug">
            {alt}
          </p>
        )}
      </div>
    </div>
  );

  const renderedMedia = showInitialCmsLoader ? (
    <div
      className={`relative w-full overflow-hidden bg-slate-100 ${
        compactBadge ? 'aspect-[4/3] min-h-[96px]' : 'min-h-[200px] sm:min-h-[240px]'
      }`}
    >
      <RygnLoadingRing size={compactBadge ? 'sm' : 'md'} />
    </div>
  ) : !hasMedia || imgFailed ? (
    fallbackNode ? <>{fallbackNode}</> : defaultNeutralFallback
  ) : isVideo ? (
    <BrandedVideo
      src={src}
      controls
      playsInline
      preload="metadata"
      aria-label={alt}
      loaderSize={compactBadge ? 'sm' : 'md'}
      minLoadingHeightClassName={compactBadge ? 'min-h-[96px]' : 'min-h-[180px]'}
      className={`${imgClassName} bg-black`}
    />
  ) : (
    <BrandedImage
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      disableLoader={isLogoItem}
      loaderSize={compactBadge ? 'sm' : 'md'}
      minLoadingHeightClassName={compactBadge ? 'min-h-[96px]' : 'min-h-[160px]'}
      className={imgClassName}
    />
  );

  if (!canEdit) {
    return wrapperClassName ? <div className={wrapperClassName}>{renderedMedia}</div> : <>{renderedMedia}</>;
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      openInlineMediaFile(itemId, file);
    }
  };

  const acceptAttr = supportsVideo ? 'image/*,video/*' : 'image/*';

  return (
    <div
      className={`relative ${wrapperClassName} border-2 border-dashed ${
        hasDraft ? 'border-amber-400' : 'border-[#0D5B36]/85'
      } rounded-xl`}
    >
      {renderedMedia}

      {/* Direct tap overlay to open gallery when directTapEdits is enabled */}
      {directTapEdits && (
        <label
          onClick={e => e.stopPropagation()}
          title={`Tap to replace ${reg?.label || itemId} from gallery`}
          aria-label={`Select ${reg?.label || itemId} from device gallery`}
          className={`absolute inset-x-0 top-0 ${
            isVideo ? 'bottom-12' : 'bottom-0'
          } z-10 cursor-pointer flex items-end justify-start p-2 bg-slate-950/0 hover:bg-slate-950/25 transition group`}
        >
          <input
            type="file"
            accept={acceptAttr}
            onChange={handleFileChange}
            className="sr-only"
          />
          {!compactBadge && (
            <span className="opacity-0 group-hover:opacity-100 px-2.5 py-1 rounded-lg bg-[#0D5B36]/95 text-white text-[11px] font-bold shadow flex items-center gap-1.5 transition">
              <Upload className="w-3.5 h-3.5" />
              <span>{supportsVideo ? 'Tap to upload photo or video' : 'Tap to update photo'}</span>
            </span>
          )}
        </label>
      )}

      {/* Always-visible circular gallery/camera badge in Edit Mode */}
      <label
        onClick={e => e.stopPropagation()}
        title={`Change ${reg?.label || itemId} from gallery${supportsVideo ? ' (photo or video)' : ' or camera'}`}
        aria-label={`Change ${reg?.label || itemId} from gallery${supportsVideo ? ' (photo or video)' : ' or camera'}`}
        className={`absolute ${
          compactBadge ? '-top-2 -right-2 w-6 h-6' : 'top-2 right-2 w-8 h-8'
        } z-20 rounded-full ${
          hasDraft ? 'bg-amber-500 text-slate-950' : 'bg-[#0D5B36] hover:bg-[#094227] text-white'
        } border-2 border-white shadow-lg flex items-center justify-center cursor-pointer transition hover:scale-110`}
      >
        {supportsVideo ? (
          <Film className={compactBadge ? 'w-3 h-3' : 'w-4 h-4'} />
        ) : (
          <Camera className={compactBadge ? 'w-3 h-3' : 'w-4 h-4'} />
        )}
        <input
          type="file"
          accept={acceptAttr}
          onChange={handleFileChange}
          className="sr-only"
        />
      </label>

      {!compactBadge && (
        <span
          role="button"
          tabIndex={0}
          onClick={e => {
            e.stopPropagation();
            openInlineEdit(itemId);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.stopPropagation();
              openInlineEdit(itemId);
            }
          }}
          title="Open URL, gallery, or draft options"
          className="absolute bottom-2 right-2 z-20 px-2 py-1 rounded-md bg-slate-950/80 hover:bg-slate-950 text-white text-[10px] font-bold shadow cursor-pointer"
        >
          {supportsVideo ? 'Gallery / Video / URL' : 'URL / Draft'}
        </span>
      )}
    </div>
  );
};

export const InlineEditModalHost: React.FC = () => {
  const { user, authReady, isAdmin, canPublishContent } = useFirebase();
  const { showToast } = useToast();
  const {
    activeInlineItemId,
    closeInlineEdit,
    pendingInlineMedia,
    clearInlineMediaFile,
    getPublished,
    getDraftValue,
    saveDraft,
    discardDraft,
    publishItem,
    resetItemToDefault,
    recordMediaAsset,
  } = useCms();

  const [textValue, setTextValue] = useState('');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberPosition, setMemberPosition] = useState('');
  const [memberContact, setMemberContact] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [addMemberModalOpen, setAddMemberModalOpen] = useState(false);
  const [mediaProgress, setMediaProgress] = useState<{ percent: number; stage: string } | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const uploadingRef = useRef(false);
  const submittingRef = useRef(false);

  const isVerifiedAdmin = Boolean(authReady && isAdmin && user?.emailVerified);
  const activeItem = activeInlineItemId ? CMS_REGISTRY_MAP[activeInlineItemId] : undefined;
  const boardMemberIndex =
    activeItem?.id === 'board_member_1_photo'
      ? 1
      : activeItem?.id === 'board_member_2_photo'
        ? 2
        : activeItem?.id === 'board_member_3_photo'
          ? 3
          : null;
  const isBoardSectionMedia =
    boardMemberIndex !== null || activeItem?.id === 'board_hero_image';

  // Initialize editor state when opening an item
  useEffect(() => {
    if (!isVerifiedAdmin || !activeItem) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setMediaProgress(null);
    setLastFile(null);

    const existingValue = getDraftValue(activeItem.id) ?? getPublished(activeItem.id);
    if (activeItem.contentType === 'text') {
      setTextValue(existingValue);
    } else {
      setMediaPreviewUrl(existingValue);
    }

    if (boardMemberIndex !== null) {
      setMemberName(
        getDraftValue(`board_member_${boardMemberIndex}_name`) ??
          getPublished(`board_member_${boardMemberIndex}_name`)
      );
      setMemberPosition(
        getDraftValue(`board_member_${boardMemberIndex}_role`) ??
          getPublished(`board_member_${boardMemberIndex}_role`)
      );
      setMemberContact(
        getDraftValue(`board_member_${boardMemberIndex}_contact`) ??
          getPublished(`board_member_${boardMemberIndex}_contact`)
      );
      setMemberPhone(
        getDraftValue(`board_member_${boardMemberIndex}_phone`) ??
          getPublished(`board_member_${boardMemberIndex}_phone`)
      );
    }
  }, [isVerifiedAdmin, activeItem?.id, boardMemberIndex]);

  // Upload newly selected gallery / camera photo or video directly to Cloudinary and save secure_url to Firestore
  useEffect(() => {
    if (!isVerifiedAdmin || !activeItem || !pendingInlineMedia) return;
    if (pendingInlineMedia.itemId !== activeItem.id) return;
    if (uploadingRef.current) return;

    const file = pendingInlineMedia.file;
    const allowVideoForItem = Boolean(activeItem.allowVideo);
    setLastFile(file);
    const abortController = new AbortController();
    let cancelled = false;

    const uploadAndSave = async () => {
      uploadingRef.current = true;
      setBusy(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      setMediaProgress({ percent: 0, stage: 'Preparing upload to Cloudinary...' });
      try {
        const result = await uploadMediaToCloudinary(file, {
          allowVideo: allowVideoForItem,
          signal: abortController.signal,
          onProgress: (percent, stage) => {
            if (!cancelled) {
              setMediaProgress({ percent, stage });
            }
          },
        });
        if (cancelled) return;

        setMediaPreviewUrl(result.secure_url);
        setMediaProgress({ percent: 99, stage: 'Saving media URL & metadata to database...' });

        if (canPublishContent) {
          await publishItem(activeItem.id, result.secure_url);
          await recordMediaAsset(result, {
            targetType: 'cms_item',
            targetId: activeItem.id,
          });
        } else {
          await saveDraft(activeItem.id, result.secure_url);
        }
        if (cancelled) return;

        const isVideoResult = result.resource_type === 'video' || isVideoMediaUrl(result.secure_url);
        setMediaProgress({
          percent: 100,
          stage: canPublishContent
            ? `Uploaded ${isVideoResult ? 'video' : 'image'} to Cloudinary & saved`
            : `Uploaded ${isVideoResult ? 'video' : 'image'} to draft`,
        });
        setSuccessMsg(
          canPublishContent
            ? `${isVideoResult ? 'Video' : 'Image'} uploaded & saved to database!`
            : `${isVideoResult ? 'Video' : 'Image'} uploaded & saved as draft for review!`
        );
        clearInlineMediaFile();
        showToast({
          type: 'success',
          title: canPublishContent
            ? `${isVideoResult ? 'Video' : 'Image'} Uploaded & Saved`
            : `${isVideoResult ? 'Video' : 'Image'} Saved as Draft`,
          message: `${activeItem.label} updated with Cloudinary URL.`,
        });
      } catch (error) {
        if (!cancelled) {
          const msg = error instanceof Error ? error.message : 'Unable to upload media to Cloudinary.';
          setMediaProgress(null);
          setErrorMsg(msg);
          clearInlineMediaFile();
          showToast({
            type: 'error',
            title: 'Media Upload Failed',
            message: msg,
          });
        }
      } finally {
        uploadingRef.current = false;
        if (!cancelled) {
          setBusy(false);
        }
      }
    };

    void uploadAndSave();
    return () => {
      cancelled = true;
      uploadingRef.current = false;
      abortController.abort();
    };
  }, [isVerifiedAdmin, activeItem?.id, pendingInlineMedia]);

  if (!isVerifiedAdmin || !activeItem) {
    return addMemberModalOpen ? (
      <BoardMemberModal
        open={addMemberModalOpen}
        mode="create"
        onClose={() => setAddMemberModalOpen(false)}
      />
    ) : null;
  }

  const pageName = CMS_PAGES.find(p => p.id === activeItem.pageId)?.name || activeItem.pageId;
  const publishedValue = getPublished(activeItem.id);
  const hasSavedDraft = getDraftValue(activeItem.id) !== undefined;
  const isMedia = activeItem.contentType !== 'text';
  const allowVideoForModal = Boolean(activeItem.allowVideo);
  const currentWorkingValue = isMedia ? mediaPreviewUrl : textValue;

  const handleGalleryOrCameraUpload = async (file: File) => {
    if (uploadingRef.current || submittingRef.current) return;
    uploadingRef.current = true;
    setLastFile(file);
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setMediaProgress({ percent: 0, stage: 'Preparing upload to Cloudinary...' });
    try {
      const result = await uploadMediaToCloudinary(file, {
        allowVideo: allowVideoForModal,
        onProgress: (percent, stage) => setMediaProgress({ percent, stage }),
      });
      setMediaPreviewUrl(result.secure_url);
      setMediaProgress({ percent: 99, stage: 'Saving media URL & metadata to database...' });

      if (canPublishContent) {
        await publishItem(activeItem.id, result.secure_url);
        await recordMediaAsset(result, {
          targetType: 'cms_item',
          targetId: activeItem.id,
        });
      } else {
        await saveDraft(activeItem.id, result.secure_url);
      }
      const isVideoResult = result.resource_type === 'video' || isVideoMediaUrl(result.secure_url);
      setMediaProgress({
        percent: 100,
        stage: canPublishContent
          ? `Uploaded ${isVideoResult ? 'video' : 'image'} to Cloudinary & saved`
          : `Uploaded ${isVideoResult ? 'video' : 'image'} to draft`,
      });
      setSuccessMsg(
        canPublishContent
          ? `${isVideoResult ? 'Video' : 'Image'} uploaded & saved to database!`
          : `${isVideoResult ? 'Video' : 'Image'} uploaded & saved as draft for review!`
      );
      showToast({
        type: 'success',
        title: canPublishContent
          ? `${isVideoResult ? 'Video' : 'Image'} Uploaded & Saved`
          : `${isVideoResult ? 'Video' : 'Image'} Saved as Draft`,
        message: `${activeItem.label} updated with Cloudinary URL.`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to upload selected media.';
      setMediaProgress(null);
      setErrorMsg(msg);
      showToast({
        type: 'error',
        title: 'Media Upload Failed',
        message: msg,
      });
    } finally {
      uploadingRef.current = false;
      setBusy(false);
    }
  };

  const validateCurrent = (): string | null => {
    const err = validateCmsValue(activeItem.contentType, currentWorkingValue);
    if (err) return err;
    if (
      (activeItem.id === 'home_report_pdf_url' || activeItem.id === 'donate_report_url') &&
      !/^https:\/\/[^\s]+$/i.test(currentWorkingValue.trim())
    ) {
      return 'Report PDF URL must start with https://';
    }
    if (
      (activeItem.id === 'publications_featured_pdf_url' ||
        activeItem.id === 'publications_doc_1_url' ||
        activeItem.id === 'publications_doc_2_url' ||
        activeItem.id === 'publications_doc_3_url') &&
      currentWorkingValue.trim().toLowerCase() !== 'not_configured' &&
      !/^https:\/\/[^\s]+$/i.test(currentWorkingValue.trim())
    ) {
      return 'Document PDF URL must start with https:// or be set to "not_configured"';
    }
    return null;
  };

  const saveBoardMemberFields = async (publishLive: boolean) => {
    if (boardMemberIndex === null) return;
    const pairs: Array<[string, string]> = [
      [`board_member_${boardMemberIndex}_name`, memberName.trim() || 'Board Member'],
      [`board_member_${boardMemberIndex}_role`, memberPosition.trim() || 'Board Member'],
      [`board_member_${boardMemberIndex}_contact`, memberContact.trim() || '—'],
      [`board_member_${boardMemberIndex}_phone`, memberPhone.trim() || '—'],
    ];
    for (const [id, val] of pairs) {
      if (publishLive) {
        await publishItem(id, val);
      } else {
        await saveDraft(id, val);
      }
    }
  };

  const handleSaveDraft = async () => {
    if (submittingRef.current || uploadingRef.current) return;
    const skipMediaValidation =
      boardMemberIndex !== null && isMedia && !currentWorkingValue.trim();
    if (!skipMediaValidation) {
      const err = validateCurrent();
      if (err) {
        setErrorMsg(err);
        return;
      }
    }
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (!skipMediaValidation) {
        await saveDraft(activeItem.id, currentWorkingValue);
      }
      await saveBoardMemberFields(false);
      setSuccessMsg('Saved as draft.');
      window.setTimeout(() => closeInlineEdit(), 450);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to save draft.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (submittingRef.current || uploadingRef.current) return;
    const skipMediaValidation =
      boardMemberIndex !== null && isMedia && !currentWorkingValue.trim();
    if (!skipMediaValidation) {
      const err = validateCurrent();
      if (err) {
        setErrorMsg(err);
        return;
      }
    }
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (!skipMediaValidation) {
        await publishItem(activeItem.id, currentWorkingValue);
      }
      await saveBoardMemberFields(true);
      setSuccessMsg('Published live!');
      window.setTimeout(() => closeInlineEdit(), 450);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to publish changes.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (submittingRef.current || uploadingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      await discardDraft(activeItem.id);
      closeInlineEdit();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to discard draft.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleResetDefault = async () => {
    if (submittingRef.current || uploadingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    try {
      await resetItemToDefault(activeItem.id);
      closeInlineEdit();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to reset to default.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-5 sm:p-6 text-slate-100 space-y-4 max-h-[92vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-[#0D5B36] text-white text-[10px] font-bold">
                {pageName}
              </span>
              <code className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                {activeItem.id}
              </code>
              {hasSavedDraft && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-bold">
                  Has Saved Draft
                </span>
              )}
            </div>
            <h3 className="font-black text-base text-white">{activeItem.label}</h3>
            <p className="text-xs text-slate-400">{activeItem.description}</p>
          </div>
          <button
            type="button"
            onClick={closeInlineEdit}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            aria-label="Close editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
          {isMedia ? (
            <div className="space-y-3">
              <div
                className={`relative rounded-xl overflow-hidden border border-slate-700 ${
                  activeItem.contentType === 'logo'
                    ? 'h-36 bg-[#EAEAEA] flex items-center justify-center p-4'
                    : 'min-h-[140px] max-h-[52vh] bg-slate-950 flex items-center justify-center'
                }`}
              >
                {mediaPreviewUrl ? (
                  isVideoMediaUrl(mediaPreviewUrl) ? (
                    <BrandedVideo
                      src={mediaPreviewUrl}
                      controls
                      playsInline
                      className="w-full h-auto max-h-[52vh] object-contain bg-black"
                    />
                  ) : (
                    <BrandedImage
                      src={mediaPreviewUrl}
                      alt={`${activeItem.label} preview`}
                      referrerPolicy="no-referrer"
                      disableLoader={activeItem.contentType === 'logo'}
                      className={
                        activeItem.contentType === 'logo'
                          ? 'max-h-full w-auto object-contain'
                          : 'w-full h-auto max-h-[52vh] object-contain mx-auto'
                      }
                    />
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-slate-400">
                    <ImageIcon className="w-7 h-7 text-slate-500" />
                    <p className="text-xs">
                      No media uploaded yet. Select from Gallery or Camera below.
                    </p>
                  </div>
                )}
                {busy && mediaProgress && (
                  <RygnLoadingRing
                    size="lg"
                    statusText={mediaProgress.stage}
                    progressPercent={mediaProgress.percent}
                    overlayClassName="bg-slate-950/65"
                  />
                )}
              </div>

              {mediaProgress && (
                <div className="space-y-1">
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#FFD600] transition-all duration-200"
                      style={{ width: `${mediaProgress.percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{mediaProgress.stage}</span>
                    <span className="tabular-nums font-bold text-slate-300">{mediaProgress.percent}%</span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-1.5 transition">
                  <Upload className="w-4 h-4 text-[#FFD600]" />
                  <span>{allowVideoForModal ? 'Gallery (Photo / Video)' : 'Gallery'}</span>
                  <input
                    type="file"
                    accept={allowVideoForModal ? 'image/*,video/*' : 'image/*'}
                    disabled={busy}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleGalleryOrCameraUpload(file);
                    }}
                    className="sr-only"
                  />
                </label>

                {allowVideoForModal && (
                  <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-1.5 transition">
                    <Film className="w-4 h-4 text-[#FFD600]" />
                    <span>Video</span>
                    <input
                      type="file"
                      accept="video/*"
                      disabled={busy}
                      onChange={e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleGalleryOrCameraUpload(file);
                      }}
                      className="sr-only"
                    />
                  </label>
                )}

                <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer flex items-center justify-center gap-1.5 transition">
                  <Camera className="w-4 h-4 text-[#FFD600]" />
                  <span>Camera</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={busy}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleGalleryOrCameraUpload(file);
                    }}
                    className="sr-only"
                  />
                </label>

                <input
                  type="url"
                  value={mediaPreviewUrl.startsWith('data:') ? '' : mediaPreviewUrl}
                  onChange={e => setMediaPreviewUrl(e.target.value)}
                  placeholder={allowVideoForModal ? 'Or paste https:// photo or video URL...' : 'Or paste https:// image URL...'}
                  className="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              {boardMemberIndex !== null && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#FFD600]">
                      Member Details (Publish Preview)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        closeInlineEdit();
                        setAddMemberModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <UserPlus className="w-3 h-3 text-[#FFD600]" />
                      <span>Add New Member</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">
                        Name
                      </label>
                      <input
                        type="text"
                        value={memberName}
                        onChange={e => setMemberName(e.target.value)}
                        placeholder="Full name"
                        className="w-full bg-slate-900 border border-slate-700 focus:border-[#FFD600] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">
                        Position
                      </label>
                      <input
                        type="text"
                        value={memberPosition}
                        onChange={e => setMemberPosition(e.target.value)}
                        placeholder="e.g., Board Chair"
                        className="w-full bg-slate-900 border border-slate-700 focus:border-[#FFD600] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">
                        Contact
                      </label>
                      <input
                        type="text"
                        value={memberContact}
                        onChange={e => setMemberContact(e.target.value)}
                        placeholder="Email / contact handle"
                        className="w-full bg-slate-900 border border-slate-700 focus:border-[#FFD600] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        value={memberPhone}
                        onChange={e => setMemberPhone(e.target.value)}
                        placeholder="+43 ..."
                        className="w-full bg-slate-900 border border-slate-700 focus:border-[#FFD600] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                      />
                    </div>
                  </div>

                  {/* Live Member Card Publish Preview */}
                  <div className="rounded-xl bg-white text-slate-900 p-2.5 flex items-center gap-3">
                    {mediaPreviewUrl ? (
                      <BrandedImage
                        src={mediaPreviewUrl}
                        alt={memberName || 'Preview'}
                        referrerPolicy="no-referrer"
                        loaderSize="sm"
                        className="w-14 h-auto max-h-20 rounded-lg object-contain bg-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        <User className="w-6 h-6 text-[#0D5B36]" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <p className="text-sm font-black text-slate-950 tracking-tight truncate">
                        {memberName.trim() || 'Name'}
                      </p>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D5B36] truncate">
                        {memberPosition.trim() || 'Position'}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                        {memberContact.trim() && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Mail className="w-3 h-3 text-[#0D5B36]" />
                            <span>{memberContact.trim()}</span>
                          </span>
                        )}
                        {memberPhone.trim() && (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Phone className="w-3 h-3 text-[#0D5B36]" />
                            <span>{memberPhone.trim()}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {isBoardSectionMedia && boardMemberIndex === null && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-300 font-semibold">
                    Want to add a new member with Name, Position, Contact &amp; Phone?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      closeInlineEdit();
                      setAddMemberModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-[11px] font-extrabold shrink-0 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#FFD600]" />
                    <span>Add Member</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Currently Published Live
                </span>
                <p className="text-slate-300 whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                  {publishedValue}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-bold text-slate-200">Updated Text (Unlimited / Multilingual)</span>
                  <span>
                    {textValue.length.toLocaleString()} / {CMS_TEXT_MAX_LENGTH.toLocaleString()}
                  </span>
                </div>
                {activeItem.multiline ? (
                  <textarea
                    dir="auto"
                    rows={5}
                    value={textValue}
                    onChange={e => setTextValue(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none resize-y"
                  />
                ) : (
                  <input
                    dir="auto"
                    type="text"
                    value={textValue}
                    onChange={e => setTextValue(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl p-3 bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {lastFile && isMedia && (
                <button
                  type="button"
                  onClick={() => void handleGalleryOrCameraUpload(lastFile)}
                  className="px-2.5 py-1 rounded bg-rose-500 text-white font-bold shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl p-3 bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={closeInlineEdit}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveDraft()}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1.5 transition"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              disabled={busy || !canPublishContent}
              title={!canPublishContent ? 'Admin or Editor access required to publish live' : undefined}
              onClick={() => void handlePublish()}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#FFD600] hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{canPublishContent ? 'Publish Live' : 'Publish (Admin/Editor)'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1">
            {hasSavedDraft && canPublishContent ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDiscardDraft()}
                className="text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Discard Draft</span>
              </button>
            ) : (
              <span />
            )}
            {canPublishContent && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetDefault()}
                className="text-slate-400 hover:text-white font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset to Default</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
