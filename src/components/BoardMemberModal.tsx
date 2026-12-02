import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  Loader2,
  Mail,
  Phone,
  Send,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { CustomPageRecord, useCms } from '../contexts/CmsContext';
import { useToast } from '../contexts/ToastContext';
import { formatBoardMemberBody, parseBoardMemberBody } from '../cms/boardMetadata';
import { uploadMediaToCloudinary } from '../services/cloudinary';
import { BrandedImage, RygnLoadingRing } from './RygnMediaLoader';

interface BoardMemberModalProps {
  open: boolean;
  mode?: 'create' | 'edit';
  editingMember?: CustomPageRecord | null;
  onClose: () => void;
}

export const BoardMemberModal: React.FC<BoardMemberModalProps> = ({
  open,
  mode = 'create',
  editingMember = null,
  onClose,
}) => {
  const { createCustomPage, updateCustomPage, recordMediaAsset } = useCms();
  const { showToast } = useToast();

  const [photoUrl, setPhotoUrl] = useState('');
  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [showPreview, setShowPreview] = useState(true);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [lastPhotoFile, setLastPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadingRef = useRef(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setUploadStage('');
    setUploadPercent(0);
    setLastPhotoFile(null);

    if (mode === 'edit' && editingMember) {
      const parsed = parseBoardMemberBody(editingMember.bodyText);
      setPhotoUrl(editingMember.mediaUrl || '');
      setName(editingMember.title);
      setPosition(editingMember.subtitle);
      setContact(parsed.contact);
      setPhone(parsed.phone);
      setBio(parsed.bio);
    } else {
      setPhotoUrl('');
      setName('');
      setPosition('');
      setContact('');
      setPhone('');
      setBio('');
    }
  }, [open, mode, editingMember]);

  if (!open) return null;

  const handlePhotoSelect = async (file: File) => {
    if (uploadingRef.current || savingRef.current) return;
    uploadingRef.current = true;
    setLastPhotoFile(file);
    setUploadingPhoto(true);
    setErrorMsg(null);
    setUploadPercent(0);
    setUploadStage('Preparing photo upload...');
    try {
      const result = await uploadMediaToCloudinary(file, {
        allowVideo: false,
        onProgress: (pct, stage) => {
          setUploadPercent(pct);
          setUploadStage(stage);
        },
      });
      setUploadStage('Saving photo metadata...');
      await recordMediaAsset(result, {
        targetType: 'board_member',
        targetId: editingMember?.pageDocId || 'new_board_member',
      });
      setPhotoUrl(result.secure_url);
      setUploadPercent(100);
      setLastPhotoFile(null);
      showToast({
        type: 'success',
        title: 'Member photo ready.',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process selected photo.');
    } finally {
      uploadingRef.current = false;
      setUploadingPhoto(false);
      setUploadStage('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || uploadingRef.current) return;
    const cleanName = name.trim();
    const cleanPosition = position.trim();
    const resolvedPhotoUrl = photoUrl.trim();

    if (!cleanName) {
      setErrorMsg('Please enter the board member Name.');
      return;
    }
    if (!cleanPosition) {
      setErrorMsg('Please enter the board member Position.');
      return;
    }
    if (resolvedPhotoUrl && !/^https:\/\/[^\s]+$/i.test(resolvedPhotoUrl)) {
      setErrorMsg('Member photo URL must be a valid Cloudinary or HTTPS link.');
      return;
    }

    const formattedBody = formatBoardMemberBody({
      contact,
      phone,
      bio,
    });

    savingRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (mode === 'edit' && editingMember) {
        await updateCustomPage(editingMember.pageDocId, {
          parentKey: 'board_members',
          title: cleanName,
          subtitle: cleanPosition,
          bodyText: formattedBody,
          mediaUrl: resolvedPhotoUrl,
        });
        showToast({
          type: 'success',
          title: `Updated board member "${cleanName}".`,
        });
      } else {
        await createCustomPage({
          kind: 'subpage',
          parentKey: 'board_members',
          title: cleanName,
          subtitle: cleanPosition,
          bodyText: formattedBody,
          mediaUrl: resolvedPhotoUrl,
        });
        showToast({
          type: 'success',
          title: `Published board member "${cleanName}".`,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save board member.');
    } finally {
      savingRef.current = false;
      setSaving(false);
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
                Meet Our Board
              </span>
              <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                {mode === 'edit' ? 'edit_member' : 'add_member'}
              </span>
            </div>
            <h3 className="font-black text-base text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#FFD600]" />
              <span>{mode === 'edit' ? 'Edit Board Member' : 'Add Board Member'}</span>
            </h3>
            <p className="text-xs text-slate-400">
              Upload photo and enter Name, Position, Contact, and Phone Number before publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close board member editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form id="board-member-form" onSubmit={e => void handleSubmit(e)} className="space-y-3.5 overflow-y-auto pr-1 flex-1">
          {/* Photo Upload Preview */}
          <div className="relative rounded-xl overflow-hidden border border-slate-700 min-h-[120px] max-h-72 bg-slate-950 flex items-center justify-center">
            {photoUrl ? (
              <BrandedImage
                src={photoUrl}
                alt={name || 'Board member preview'}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-72 object-contain mx-auto"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-slate-400">
                <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                  <User className="w-6 h-6 text-[#FFD600]" />
                </div>
                <p className="text-xs">No photo uploaded yet (optional)</p>
              </div>
            )}
            {uploadingPhoto && (
              <RygnLoadingRing
                size="md"
                statusText={uploadStage || 'Uploading photo...'}
                progressPercent={uploadPercent}
                overlayClassName="bg-slate-950/65"
              />
            )}
          </div>

          {uploadingPhoto && (
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#FFD600] transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          )}

          {/* Gallery / Camera / URL Controls */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => galleryInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer flex items-center gap-1.5 transition"
            >
              <Upload className="w-4 h-4 text-[#FFD600]" />
              <span>Gallery</span>
            </button>

            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => cameraInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer flex items-center gap-1.5 transition"
            >
              <Camera className="w-4 h-4 text-[#FFD600]" />
              <span>Camera</span>
            </button>

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handlePhotoSelect(file);
              }}
              className="sr-only"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handlePhotoSelect(file);
              }}
              className="sr-only"
            />

            <input
              type="url"
              value={photoUrl.startsWith('data:') ? '' : photoUrl}
              onChange={e => setPhotoUrl(e.target.value)}
              placeholder="Or paste https:// photo URL..."
              className="flex-1 min-w-[170px] bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
          </div>

          {/* Member Details Inputs: Name, Position, Contact, Phone Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label htmlFor="bm-name" className="block text-[11px] font-bold text-slate-300">
                Name *
              </label>
              <input
                id="bm-name"
                type="text"
                required
                maxLength={200}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Full name"
                className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bm-position" className="block text-[11px] font-bold text-slate-300">
                Position *
              </label>
              <input
                id="bm-position"
                type="text"
                required
                maxLength={500}
                value={position}
                onChange={e => setPosition(e.target.value)}
                placeholder="e.g., Board Chair"
                className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bm-contact" className="block text-[11px] font-bold text-slate-300">
                Contact
              </label>
              <input
                id="bm-contact"
                type="text"
                maxLength={200}
                value={contact}
                onChange={e => setContact(e.target.value)}
                placeholder="e.g., name@rohingyayouthnetwork.org"
                className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bm-phone" className="block text-[11px] font-bold text-slate-300">
                Phone Number
              </label>
              <input
                id="bm-phone"
                type="tel"
                maxLength={60}
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="e.g., +43 1 810 13 00"
                className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="bm-bio" className="block text-[11px] font-bold text-slate-300">
              Short Bio (Optional)
            </label>
            <textarea
              id="bm-bio"
              rows={2}
              maxLength={4000}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="Role summary or background..."
              className="w-full bg-slate-950 border border-slate-700 focus:border-[#FFD600] rounded-xl px-3 py-2 text-xs text-white outline-none resize-y"
            />
          </div>

          {/* Publish Preview Box */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-2">
            <button
              type="button"
              onClick={() => setShowPreview(prev => !prev)}
              className="w-full flex items-center justify-between text-[11px] font-bold text-[#FFD600] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                <span>Publish Preview</span>
              </span>
              <span className="text-slate-400">{showPreview ? 'Hide' : 'Show'}</span>
            </button>

            {showPreview && (
              <div className="rounded-xl bg-white text-slate-900 p-3 flex items-center gap-3">
                {photoUrl ? (
                  <BrandedImage
                    src={photoUrl}
                    alt={name || 'Preview'}
                    loaderSize="sm"
                    className="w-16 h-auto max-h-24 rounded-lg object-contain bg-slate-100 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                    <User className="w-6 h-6 text-[#0D5B36]" />
                  </div>
                )}
                <div className="min-w-0 space-y-0.5 text-xs">
                  <p className="text-sm font-black text-slate-950 tracking-tight truncate">
                    {name.trim() || 'Member Name'}
                  </p>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0D5B36] truncate">
                    {position.trim() || 'Position'}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                    {contact.trim() && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Mail className="w-3 h-3 text-[#0D5B36]" />
                        <span>{contact.trim()}</span>
                      </span>
                    )}
                    {phone.trim() && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <Phone className="w-3 h-3 text-[#0D5B36]" />
                        <span>{phone.trim()}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {lastPhotoFile && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => void handlePhotoSelect(lastPhotoFile)}
                  className="px-2.5 py-1 rounded bg-rose-500 hover:bg-rose-400 text-white font-bold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="pt-2 border-t border-slate-800 flex items-center gap-2">
          <button
            type="button"
            disabled={saving || uploadingPhoto}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="board-member-form"
            disabled={saving || uploadingPhoto}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#FFD600] hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{saving ? 'Publishing...' : mode === 'edit' ? 'Save & Publish' : 'Publish Live'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
