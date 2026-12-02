import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Mail,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { CustomPageRecord, useCms } from '../contexts/CmsContext';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { parseBoardMemberBody } from '../cms/boardMetadata';
import { isVideoMediaUrl } from '../services/cloudinary';
import { EditableMedia, EditableText } from './InlineEditable';
import { BoardMemberModal } from './BoardMemberModal';
import { BrandedImage, BrandedVideo } from './RygnMediaLoader';

interface MeetOurBoardViewProps {
  onBack: () => void;
}

export const MeetOurBoardView: React.FC<MeetOurBoardViewProps> = ({ onBack }) => {
  const { user, authReady, isAdmin, canPublishContent } = useFirebase();
  const { editMode, getEffectiveValue, customPages, deleteCustomPage } = useCms();
  const { showToast } = useToast();
  const useDraftPreview = Boolean(authReady && isAdmin && user?.emailVerified && editMode);
  const canManageBoardCards = useDraftPreview && canPublishContent;

  const [memberModalState, setMemberModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    editingMember: CustomPageRecord | null;
  }>({ open: false, mode: 'create', editingMember: null });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const pageTitle = getEffectiveValue('board_page_title', useDraftPreview);

  const boardMembers = [
    {
      id: 'member_1',
      photoId: 'board_member_1_photo',
      nameId: 'board_member_1_name',
      roleId: 'board_member_1_role',
      contactId: 'board_member_1_contact',
      phoneId: 'board_member_1_phone',
      bioId: 'board_member_1_bio',
    },
    {
      id: 'member_2',
      photoId: 'board_member_2_photo',
      nameId: 'board_member_2_name',
      roleId: 'board_member_2_role',
      contactId: 'board_member_2_contact',
      phoneId: 'board_member_2_phone',
      bioId: 'board_member_2_bio',
    },
    {
      id: 'member_3',
      photoId: 'board_member_3_photo',
      nameId: 'board_member_3_name',
      roleId: 'board_member_3_role',
      contactId: 'board_member_3_contact',
      phoneId: 'board_member_3_phone',
      bioId: 'board_member_3_bio',
    },
  ];

  const addedMembers = useMemo(
    () =>
      customPages
        .filter(p => p.parentKey === 'board_members')
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAtMs - b.createdAtMs),
    [customPages]
  );

  const handleDeleteAddedMember = async (member: CustomPageRecord) => {
    setDeletingId(member.pageDocId);
    try {
      await deleteCustomPage(member.pageDocId);
      showToast({
        type: 'success',
        title: `Removed board member "${member.title}".`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Unable to delete board member.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full px-5 sm:px-8 py-6 sm:py-10 space-y-7 bg-white text-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-950 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </button>

        {canManageBoardCards && (
          <button
            type="button"
            onClick={() =>
              setMemberModalState({ open: true, mode: 'create', editingMember: null })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D5B36] hover:bg-[#094227] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#FFD600]" />
            <span>Add Board Member</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0D5B36]">
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>Rohingya Young Generation Network · Governance</span>
        </div>

        <EditableText
          itemId="board_page_title"
          as="h1"
          className="text-[32px] sm:text-[40px] font-black text-slate-950 leading-[1.1] tracking-tight"
        />

        <div className="w-16 h-1 bg-[#FFD600]" aria-hidden="true" />

        <EditableText
          itemId="board_page_intro"
          as="p"
          className="text-[#3A3A3A] text-base sm:text-[17px] leading-[1.7] font-normal whitespace-pre-wrap pt-1"
        />
      </div>

      {/* Board & Governance Feature Photo */}
      <div className="relative rounded-xl overflow-hidden shadow-md bg-slate-100">
        <EditableMedia
          itemId="board_hero_image"
          alt={pageTitle}
          allowVideo
          wrapperClassName="w-full"
          imgClassName="w-full h-auto max-h-[75vh] object-contain mx-auto block"
        />
      </div>

      {/* Board Members Directory */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
        {boardMembers.map(member => {
          const memberName = getEffectiveValue(member.nameId, useDraftPreview);
          return (
            <article
              key={member.id}
              className="rounded-2xl border border-slate-200 bg-[#FAFAF8] overflow-hidden shadow-xs flex flex-col"
            >
              <div className="relative w-full bg-slate-100 overflow-hidden">
                <EditableMedia
                  itemId={member.photoId}
                  alt={memberName}
                  allowVideo
                  wrapperClassName="w-full"
                  imgClassName="w-full h-auto block"
                />
              </div>
              <div className="p-5 space-y-2 flex-1 flex flex-col">
                <h2 className="text-xl font-black text-slate-950 leading-tight tracking-tight">
                  <EditableText itemId={member.nameId} className="font-black" />
                </h2>
                <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-[#0D5B36]">
                  <EditableText itemId={member.roleId} />
                </span>

                <div className="space-y-1.5 text-xs text-slate-700 pt-0.5">
                  <div className="flex items-start gap-2">
                    <Mail className="w-3.5 h-3.5 text-[#0D5B36] shrink-0 mt-0.5" />
                    <EditableText itemId={member.contactId} className="break-all font-medium" />
                  </div>
                  <div className="flex items-start gap-2">
                    <Phone className="w-3.5 h-3.5 text-[#0D5B36] shrink-0 mt-0.5" />
                    <EditableText itemId={member.phoneId} className="font-medium tabular-nums" />
                  </div>
                </div>

                <EditableText
                  itemId={member.bioId}
                  as="p"
                  className="text-xs sm:text-sm text-[#3A3A3A] leading-[1.65] whitespace-pre-wrap pt-1"
                />
              </div>
            </article>
          );
        })}

        {addedMembers.map(member => {
          const parsed = parseBoardMemberBody(member.bodyText);
          return (
            <article
              key={member.pageDocId}
              className="rounded-2xl border border-slate-200 bg-[#FAFAF8] overflow-hidden shadow-xs flex flex-col"
            >
              <div className="relative w-full bg-slate-100 overflow-hidden">
                {member.mediaUrl ? (
                  isVideoMediaUrl(member.mediaUrl) ? (
                    <BrandedVideo
                      src={member.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-auto block bg-black"
                    />
                  ) : (
                    <BrandedImage
                      src={member.mediaUrl}
                      alt={member.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto block"
                    />
                  )
                ) : (
                  <div className="w-full min-h-[210px] bg-gradient-to-br from-slate-100 via-[#FAFAF8] to-emerald-50/50 flex flex-col items-center justify-center px-4 py-8 text-center">
                    <div className="w-16 h-16 rounded-full bg-white border-2 border-[#0D5B36]/25 shadow-xs flex items-center justify-center mb-2">
                      <User className="w-7 h-7 text-[#0D5B36]" />
                    </div>
                    <p className="text-xs font-bold text-slate-700">{member.title}</p>
                  </div>
                )}
                {canManageBoardCards && (
                  <div className="absolute top-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setMemberModalState({
                          open: true,
                          mode: 'edit',
                          editingMember: member,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0D5B36] hover:bg-[#094227] text-white text-[11px] font-bold shadow cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === member.pageDocId}
                      onClick={() => void handleDeleteAddedMember(member)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shadow cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{deletingId === member.pageDocId ? '...' : 'Delete'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="p-5 space-y-2 flex-1 flex flex-col">
                <h2 className="text-xl font-black text-slate-950 leading-tight tracking-tight">
                  {member.title}
                </h2>
                {member.subtitle && (
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-[#0D5B36]">
                    {member.subtitle}
                  </span>
                )}

                {(parsed.contact || parsed.phone) && (
                  <div className="space-y-1.5 text-xs text-slate-700 pt-0.5">
                    {parsed.contact && (
                      <div className="flex items-start gap-2">
                        <Mail className="w-3.5 h-3.5 text-[#0D5B36] shrink-0 mt-0.5" />
                        <span className="break-all font-medium">{parsed.contact}</span>
                      </div>
                    )}
                    {parsed.phone && (
                      <div className="flex items-start gap-2">
                        <Phone className="w-3.5 h-3.5 text-[#0D5B36] shrink-0 mt-0.5" />
                        <span className="font-medium tabular-nums">{parsed.phone}</span>
                      </div>
                    )}
                  </div>
                )}

                {parsed.bio && (
                  <p className="text-xs sm:text-sm text-[#3A3A3A] leading-[1.65] whitespace-pre-wrap pt-1">
                    {parsed.bio}
                  </p>
                )}
              </div>
            </article>
          );
        })}

        {canManageBoardCards && (
          <button
            type="button"
            onClick={() =>
              setMemberModalState({ open: true, mode: 'create', editingMember: null })
            }
            className="min-h-[260px] rounded-2xl border-2 border-dashed border-[#0D5B36] bg-emerald-50/40 hover:bg-emerald-50 flex flex-col items-center justify-center gap-2.5 p-6 text-center transition cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[#0D5B36] text-[#FFD600] flex items-center justify-center shadow-sm">
              <Plus className="w-5 h-5 stroke-[2.5]" />
            </span>
            <span className="text-sm font-black text-[#0D5B36]">Add Board Member</span>
            <span className="text-xs text-slate-600 max-w-[200px]">
              Upload photo and add Name, Position, Contact &amp; Phone Number
            </span>
          </button>
        )}
      </div>

      {/* Governance Commitment */}
      <div className="rounded-2xl border border-slate-200 bg-[#ECECEC]/70 p-5 sm:p-7 flex items-start gap-3.5">
        <span className="w-9 h-9 rounded-full bg-[#0F0F0F] text-[#FFD600] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-4 h-4" />
        </span>
        <EditableText
          itemId="board_governance_note"
          as="p"
          className="text-sm sm:text-[15px] text-slate-800 leading-[1.7] font-normal whitespace-pre-wrap flex-1"
        />
      </div>

      {canManageBoardCards && (
        <BoardMemberModal
          open={memberModalState.open}
          mode={memberModalState.mode}
          editingMember={memberModalState.editingMember}
          onClose={() =>
            setMemberModalState({ open: false, mode: 'create', editingMember: null })
          }
        />
      )}
    </div>
  );
};
