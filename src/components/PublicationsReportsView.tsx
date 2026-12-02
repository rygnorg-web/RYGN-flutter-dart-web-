import React, { useState } from 'react';
import { BookMarked, Download, ExternalLink, FileSpreadsheet, Search } from 'lucide-react';
import { useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { EditableMedia, EditableText } from './InlineEditable';

type DocFilter = 'All' | 'Annual Report' | 'Policy Brief' | 'Field Assessment';

function normalizeSafeDocUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'not_configured') {
    return null;
  }
  return /^https:\/\/[^\s]+$/i.test(trimmed) ? trimmed : null;
}

export const PublicationsReportsView: React.FC = () => {
  const { user, authReady, isAdmin } = useFirebase();
  const { editMode, getEffectiveValue } = useCms();
  const { showToast } = useToast();

  const canEdit = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const useDraftPreview = canEdit;

  const [docTypeFilter, setDocTypeFilter] = useState<DocFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const pageTitle = getEffectiveValue('publications_page_title', useDraftPreview);
  const featuredPdfUrl = normalizeSafeDocUrl(
    getEffectiveValue('publications_featured_pdf_url', useDraftPreview)
  );

  const documents = [
    {
      id: 'doc_1',
      typeId: 'publications_doc_1_type',
      yearId: 'publications_doc_1_year',
      titleId: 'publications_doc_1_title',
      descId: 'publications_doc_1_desc',
      urlId: 'publications_doc_1_url',
      imageId: 'publications_doc_1_image',
    },
    {
      id: 'doc_2',
      typeId: 'publications_doc_2_type',
      yearId: 'publications_doc_2_year',
      titleId: 'publications_doc_2_title',
      descId: 'publications_doc_2_desc',
      urlId: 'publications_doc_2_url',
      imageId: 'publications_doc_2_image',
    },
    {
      id: 'doc_3',
      typeId: 'publications_doc_3_type',
      yearId: 'publications_doc_3_year',
      titleId: 'publications_doc_3_title',
      descId: 'publications_doc_3_desc',
      urlId: 'publications_doc_3_url',
      imageId: 'publications_doc_3_image',
    },
  ];

  const filteredDocs = documents.filter(docItem => {
    if (useDraftPreview) return true;
    const typeVal = getEffectiveValue(docItem.typeId, useDraftPreview);
    const titleVal = getEffectiveValue(docItem.titleId, useDraftPreview);
    const descVal = getEffectiveValue(docItem.descId, useDraftPreview);

    const matchesType =
      docTypeFilter === 'All' || typeVal.toLowerCase().includes(docTypeFilter.toLowerCase());
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      titleVal.toLowerCase().includes(q) ||
      descVal.toLowerCase().includes(q) ||
      typeVal.toLowerCase().includes(q);

    return matchesType && matchesSearch;
  });

  const filterOptions: DocFilter[] = ['All', 'Annual Report', 'Policy Brief', 'Field Assessment'];

  const handleUnavailableDoc = (title: string) => {
    showToast({
      type: 'info',
      title: `Digital PDF for "${title}" has not been uploaded yet. Contact RYGN to request a copy.`,
    });
  };

  return (
    <div className="@container w-full bg-white text-slate-900">
      {/* Library Masthead */}
      <section className="px-5 pt-6 pb-6 @[500px]:px-7 @[500px]:pt-8 border-b border-slate-200 bg-[#FAFAF8]">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36] mb-2">
          <BookMarked className="w-3.5 h-3.5 shrink-0" />
          <EditableText itemId="publications_kicker" />
        </div>

        <EditableText
          itemId="publications_page_title"
          as="h1"
          className="text-[28px] @[500px]:text-[36px] font-black text-slate-950 leading-[1.1] tracking-tight [text-wrap:balance]"
        />

        <EditableText
          itemId="publications_hero_subtitle"
          as="p"
          className="mt-3 text-sm @[500px]:text-[15px] text-[#3A3A3A] leading-[1.6] font-normal whitespace-pre-wrap max-w-3xl"
        />

        {/* Flagship Report Feature Card */}
        <div className="mt-6 rounded-2xl overflow-hidden border border-slate-950 bg-white shadow-xs grid grid-cols-1 @[680px]:grid-cols-12 items-start">
          <div className="relative @[680px]:col-span-5 bg-slate-100 overflow-hidden">
            <EditableMedia
              itemId="publications_banner_image"
              alt={pageTitle}
              allowVideo
              wrapperClassName="w-full"
              imgClassName="w-full h-auto block"
            />
          </div>

          <div className="p-5 @[500px]:p-6 @[680px]:col-span-7 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 bg-[#FFD600] text-slate-950 text-[11px] font-black uppercase tracking-wider">
                  <EditableText itemId="publications_featured_badge" />
                </span>
                <EditableText
                  itemId="publications_featured_meta"
                  as="span"
                  className="text-xs font-bold text-slate-500"
                />
              </div>

              <EditableText
                itemId="publications_featured_title"
                as="h2"
                className="text-xl @[500px]:text-2xl font-black text-slate-950 leading-snug"
              />

              <EditableText
                itemId="publications_featured_desc"
                as="p"
                className="text-xs @[500px]:text-sm text-[#3A3A3A] leading-relaxed whitespace-pre-wrap"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {featuredPdfUrl ? (
                <a
                  href={featuredPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#FFD600] hover:bg-amber-400 text-slate-950 text-xs font-black shadow-xs transition"
                >
                  <Download className="w-4 h-4 stroke-[2.4]" />
                  <span>Download Full Report (PDF)</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    handleUnavailableDoc(getEffectiveValue('publications_featured_title', useDraftPreview))
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-950 text-white text-xs font-black cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#FFD600]" />
                  <span>Request PDF Copy</span>
                </button>
              )}

              {useDraftPreview && (
                <EditableText
                  itemId="publications_featured_pdf_url"
                  as="span"
                  className="text-[11px] font-bold text-slate-700 underline"
                >
                  <span>Edit Report PDF URL</span>
                </EditableText>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Controls + Document Repository */}
      <section className="px-5 py-6 @[500px]:px-7 space-y-5 bg-white">
        <div className="flex flex-col @[640px]:flex-row @[640px]:items-center @[640px]:justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Document categories">
            {filterOptions.map(option => {
              const active = docTypeFilter === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDocTypeFilter(option)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                    active
                      ? 'bg-slate-950 text-white border-slate-950'
                      : 'bg-[#FAFAF8] text-slate-800 border-slate-300 hover:border-slate-950'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          <label className="relative block w-full @[640px]:w-64">
            <span className="sr-only">Search publications</span>
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filter reports or keywords..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 bg-[#FAFAF8] text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-slate-950"
            />
          </label>
        </div>

        {/* Repository Rows */}
        <div className="space-y-3">
          {filteredDocs.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-8 text-center text-sm text-slate-600">
              No publications matched your filter criteria.
            </div>
          ) : (
            filteredDocs.map(docItem => {
              const safeUrl = normalizeSafeDocUrl(getEffectiveValue(docItem.urlId, useDraftPreview));
              const docTitle = getEffectiveValue(docItem.titleId, useDraftPreview);

              return (
                <div
                  key={docItem.id}
                  className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 @[500px]:p-5 flex flex-col @[560px]:flex-row @[560px]:items-center justify-between gap-4"
                >
                  <div className="w-full @[560px]:w-28 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                    <EditableMedia
                      itemId={docItem.imageId}
                      alt={docTitle}
                      wrapperClassName="w-full"
                      imgClassName="w-full h-auto block"
                      compactBadge
                    />
                  </div>

                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 text-slate-900 uppercase tracking-wider">
                        <FileSpreadsheet className="w-3 h-3 text-[#0D5B36]" />
                        <EditableText itemId={docItem.typeId} />
                      </span>
                      <span className="text-slate-500">
                        Year: <EditableText itemId={docItem.yearId} />
                      </span>
                    </div>

                    <h3 className="text-sm @[500px]:text-base font-black text-slate-950 leading-snug">
                      <EditableText itemId={docItem.titleId} />
                    </h3>

                    <EditableText
                      itemId={docItem.descId}
                      as="p"
                      className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap"
                    />
                  </div>

                  <div className="flex flex-col @[560px]:items-end gap-1.5 shrink-0">
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFD600] hover:bg-amber-400 text-slate-950 text-xs font-black transition"
                      >
                        <span>Open Document</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUnavailableDoc(docTitle)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:border-slate-950 text-slate-900 text-xs font-extrabold transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Request Copy</span>
                      </button>
                    )}

                    {useDraftPreview && (
                      <EditableText
                        itemId={docItem.urlId}
                        as="span"
                        className="text-[10px] font-bold text-slate-700 underline"
                      >
                        <span>Edit PDF URL</span>
                      </EditableText>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
