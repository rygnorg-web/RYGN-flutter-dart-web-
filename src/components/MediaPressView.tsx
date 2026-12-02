import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Download, FileText, Mail, Megaphone } from 'lucide-react';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { EditableMedia, EditableText } from './InlineEditable';

interface MediaPressViewProps {
  focusStatement?: { itemId: string; token: number } | null;
}

export const MediaPressView: React.FC<MediaPressViewProps> = ({ focusStatement }) => {
  const { user, authReady, isAdmin } = useFirebase();
  const { editMode, getEffectiveValue } = useCms();
  const { showToast } = useToast();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const useDraftPreview = canEdit;

  const [expandedStatement, setExpandedStatement] = useState<string | null>(
    () => focusStatement?.itemId || 'statement_1'
  );
  const statementRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!focusStatement?.itemId) return;
    setExpandedStatement(focusStatement.itemId);
    const timer = window.setTimeout(() => {
      statementRefs.current[focusStatement.itemId]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [focusStatement]);

  const pageTitle = getEffectiveValue('media_press_page_title', useDraftPreview);
  const pressEmail = getEffectiveValue('media_press_desk_email', useDraftPreview).trim();
  const officialLogoSrc = getEffectiveValue('global_app_logo', useDraftPreview);

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast({
        type: 'success',
        title: `${label} copied to clipboard.`,
      });
    } catch {
      showToast({
        type: 'info',
        title: `Unable to access clipboard automatically. ${label}: ${value}`,
      });
    }
  };

  const statements = [
    {
      id: 'statement_1',
      dateId: 'media_press_statement_1_date',
      titleId: 'media_press_statement_1_title',
      bodyId: 'media_press_statement_1_body',
    },
    {
      id: 'statement_2',
      dateId: 'media_press_statement_2_date',
      titleId: 'media_press_statement_2_title',
      bodyId: 'media_press_statement_2_body',
    },
  ];

  return (
    <div className="@container w-full bg-white text-slate-900">
      {/* Press Room Header */}
      <section className="px-5 pt-6 pb-6 @[500px]:px-7 @[500px]:pt-8 border-b border-slate-200 bg-[#FAFAF8]">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36] mb-2">
          <Megaphone className="w-3.5 h-3.5 shrink-0" />
          <EditableText itemId="media_press_kicker" />
        </div>

        <EditableText
          itemId="media_press_page_title"
          as="h1"
          className="text-[28px] @[500px]:text-[36px] font-black text-slate-950 leading-[1.1] tracking-tight [text-wrap:balance]"
        />

        <EditableText
          itemId="media_press_hero_subtitle"
          as="p"
          className="mt-3 text-sm @[500px]:text-[15px] text-[#3A3A3A] leading-[1.6] font-normal whitespace-pre-wrap max-w-3xl"
        />

        <div className="mt-6 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-xs">
          <EditableMedia
            itemId="media_press_banner_image"
            alt={pageTitle}
            allowVideo
            wrapperClassName="w-full"
            imgClassName="w-full h-auto max-h-[75vh] object-contain mx-auto block"
          />
        </div>
      </section>

      {/* Official Press Releases & Statements */}
      <section className="px-5 py-6 @[500px]:px-7 border-b border-slate-200 space-y-5 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <EditableText
            itemId="media_press_releases_heading"
            as="h2"
            className="text-lg @[500px]:text-xl font-black text-slate-950 tracking-tight"
          />
          <EditableText
            itemId="media_press_releases_badge"
            as="span"
            className="text-[11px] font-bold uppercase tracking-wider text-slate-500"
          />
        </div>

        <div className="space-y-4">
          {statements.map(statement => {
            const isOpen = expandedStatement === statement.id || useDraftPreview;
            const statementTitle = getEffectiveValue(statement.titleId, useDraftPreview);
            const statementBody = getEffectiveValue(statement.bodyId, useDraftPreview);

            return (
              <article
                key={statement.id}
                ref={el => {
                  statementRefs.current[statement.id] = el;
                }}
                className="border border-slate-950 bg-white p-4 @[500px]:p-5 space-y-3 scroll-mt-20"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#0D5B36]">
                    <EditableText itemId={statement.dateId} />
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleCopyText(`${statementTitle}\n\n${statementBody}`, 'Press statement')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold border border-slate-300 bg-[#FAFAF8] hover:border-slate-950 text-slate-900 transition cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy Statement</span>
                  </button>
                </div>

                <h3 className="text-base @[500px]:text-lg font-black text-slate-950 leading-snug">
                  <EditableText itemId={statement.titleId} />
                </h3>

                {isOpen && (
                  <div className="pt-2 border-t border-slate-200">
                    <EditableText
                      itemId={statement.bodyId}
                      as="p"
                      className="text-xs @[500px]:text-sm text-[#3A3A3A] leading-[1.7] whitespace-pre-wrap"
                    />
                  </div>
                )}

                {!useDraftPreview && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedStatement(prev => (prev === statement.id ? null : statement.id))
                    }
                    aria-expanded={isOpen}
                    className="inline-flex items-center gap-1 text-xs font-black text-slate-950 hover:text-[#0D5B36] transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isOpen ? 'Collapse Statement' : 'Read Full Press Release'}</span>
                    {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Media Desk Contact & Press Kit Tools */}
      <section className="px-5 py-6 @[500px]:px-7 bg-[#FAFAF8] grid grid-cols-1 @[640px]:grid-cols-2 gap-4">
        {/* Press Contact Desk */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 text-slate-950">
            <Mail className="w-4 h-4 text-[#0D5B36] shrink-0" />
            <h3 className="text-base font-black">
              <EditableText itemId="media_press_desk_heading" />
            </h3>
          </div>

          <EditableText
            itemId="media_press_desk_note"
            as="p"
            className="text-xs @[500px]:text-sm text-slate-600 leading-relaxed whitespace-pre-wrap"
          />

          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3 flex flex-wrap items-center justify-between gap-2">
            <EditableText
              itemId="media_press_desk_email"
              as="span"
              className="text-xs @[500px]:text-sm font-black text-slate-950 underline break-all"
            />
            <button
              type="button"
              onClick={() => void handleCopyText(pressEmail, 'Press desk email')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-slate-950 text-[11px] font-bold text-slate-900 transition cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </div>

          {pressEmail && !useDraftPreview && (
            <a
              href={`mailto:${encodeURIComponent(pressEmail)}?subject=${encodeURIComponent('Media Inquiry - RYGN')}`}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-extrabold transition"
            >
              <Mail className="w-3.5 h-3.5 text-[#FFD600]" />
              <span>Send Press Inquiry</span>
            </a>
          )}
        </div>

        {/* Media Kit & Brand Assets */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-base font-black text-slate-950">
            <EditableText itemId="media_press_kit_heading" />
          </h3>

          <EditableText
            itemId="media_press_kit_description"
            as="p"
            className="text-xs @[500px]:text-sm text-slate-600 leading-relaxed whitespace-pre-wrap"
          />

          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 flex items-center gap-4">
            <div className="w-14 h-14 rounded-lg bg-[#EAEAEA] border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
              <EditableMedia
                itemId="global_app_logo"
                alt="RYGN Official Emblem"
                wrapperClassName="w-full h-full flex items-center justify-center"
                imgClassName="w-full h-full object-contain"
                compactBadge
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              <EditableText
                itemId="media_press_logo_title"
                as="p"
                className="text-xs font-black text-slate-950"
              />
              <EditableText
                itemId="media_press_logo_subtitle"
                as="p"
                className="text-[11px] text-slate-600"
              />
              {!useDraftPreview && (
                <a
                  href={officialLogoSrc}
                  download="rygn-official-emblem"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-black text-[#0D5B36] hover:underline pt-0.5"
                >
                  <Download className="w-3 h-3" />
                  <span>Open / Download Asset</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
