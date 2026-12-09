import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { EditableMedia, EditableText } from './InlineEditable';

interface StaticEditorialPageViewProps {
  kickerItemId: string;
  titleItemId: string;
  subtitleItemId: string;
  imageItemId: string;
  bodyItemId: string;
  backLabel?: string;
  onBack?: () => void;
}

export const StaticEditorialPageView: React.FC<StaticEditorialPageViewProps> = ({
  kickerItemId,
  titleItemId,
  subtitleItemId,
  imageItemId,
  bodyItemId,
  backLabel,
  onBack,
}) => {
  const { user, authReady, isAdmin } = useFirebase();
  const { editMode, getEffectiveValue } = useCms();

  const useDraftPreview = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const pageTitle = getEffectiveValue(titleItemId, useDraftPreview);

  return (
    <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 bg-white text-slate-900">
      {onBack && backLabel && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-950 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </button>
      )}

      <EditableText
        itemId={kickerItemId}
        as="p"
        className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]"
      />

      <EditableText
        itemId={titleItemId}
        as="h1"
        className="text-[32px] sm:text-[40px] font-black text-slate-950 leading-[1.1] tracking-tight"
      />

      <EditableText
        itemId={subtitleItemId}
        as="p"
        className="text-base sm:text-[17px] font-semibold text-slate-800 leading-[1.6] whitespace-pre-wrap"
      />

      <div className="relative rounded-xl overflow-hidden shadow-md bg-slate-100">
        <EditableMedia
          itemId={imageItemId}
          alt={pageTitle}
          allowVideo
          wrapperClassName="w-full"
          imgClassName="w-full h-auto max-h-[75vh] object-contain mx-auto block"
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-[#FAFAF8] p-5 sm:p-7 space-y-4">
        <EditableText
          itemId={bodyItemId}
          as="p"
          className="text-[#3A3A3A] text-sm sm:text-base leading-[1.7] font-normal whitespace-pre-wrap"
        />
      </div>
    </div>
  );
};
