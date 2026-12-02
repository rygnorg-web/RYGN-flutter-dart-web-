import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { useToast } from '../contexts/ToastContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import {
  createMemberInvite,
  deleteMemberInvite,
  fetchMemberInvites,
  fetchTeamMembers,
  isValidInviteEmail,
  MemberInviteRecord,
  normalizeEmail,
  removeTeamMember,
  revokeMemberInvite,
  TEAM_ROLE_MAP,
  TEAM_ROLES,
  TeamMemberRecord,
  TeamRole,
  updatePendingInviteRole,
  updateTeamMemberRole,
} from '../services/teamInvites';

interface AppSettingsTeamSectionProps {
  onBanner?: (banner: { type: 'success' | 'error'; text: string }) => void;
}

export const AppSettingsTeamSection: React.FC<AppSettingsTeamSectionProps> = ({ onBanner }) => {
  const { user, userRole, canManageTeam } = useFirebase();
  const { showToast } = useToast();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteeName, setInviteeName] = useState('');
  const [selectedRole, setSelectedRole] = useState<TeamRole>('editor');
  const [inviteNote, setInviteNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [loadingLists, setLoadingLists] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [latestCreatedInvite, setLatestCreatedInvite] = useState<MemberInviteRecord | null>(null);

  const [invites, setInvites] = useState<MemberInviteRecord[]>([]);
  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  const loadTeamData = useCallback(async () => {
    if (!canManageTeam || !user?.uid || !user?.email) return;
    setLoadingLists(true);
    try {
      const [fetchedMembers, fetchedInvites] = await Promise.all([
        fetchTeamMembers(user.uid, user.email),
        fetchMemberInvites(user.uid, user.email),
      ]);
      setMembers(fetchedMembers);
      setInvites(fetchedInvites);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load team members and invites.';
      onBanner?.({ type: 'error', text: msg });
    } finally {
      setLoadingLists(false);
    }
  }, [canManageTeam, user?.uid, user?.email, onBanner]);

  useEffect(() => {
    void loadTeamData();
  }, [loadTeamData]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTeam || !user?.uid || !user?.email || submitting) return;

    const cleanEmail = normalizeEmail(inviteEmail);
    setFormError(null);

    if (!isValidInviteEmail(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    const alreadyMember =
      cleanEmail === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL) ||
      members.some(m => normalizeEmail(m.email) === cleanEmail);
    if (alreadyMember) {
      setFormError(
        `${cleanEmail} already has active access. Update their role directly in the Active Team Members list below.`
      );
      return;
    }

    const alreadyPending = invites.some(
      inv => inv.status === 'pending' && normalizeEmail(inv.email) === cleanEmail
    );
    if (alreadyPending) {
      setFormError(
        `A pending invitation already exists for ${cleanEmail}. You can adjust their assigned role below.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await createMemberInvite({
        email: cleanEmail,
        inviteeName,
        role: selectedRole,
        note: inviteNote,
        invitedByUid: user.uid,
        invitedByEmail: user.email,
      });

      setInvites(prev => [created, ...prev]);
      setLatestCreatedInvite(created);
      setInviteEmail('');
      setInviteeName('');
      setInviteNote('');
      showToast({
        type: 'success',
        title: `Invited ${created.email}`,
        message: `Assigned role: ${TEAM_ROLE_MAP[created.role].label}. They can sign in directly with this Gmail account.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create member invitation.';
      setFormError(msg);
      onBanner?.({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePendingInviteRole = async (invite: MemberInviteRecord, newRole: TeamRole) => {
    if (invite.role === newRole) return;
    setBusyRowId(invite.inviteId);
    try {
      await updatePendingInviteRole(invite.inviteId, newRole);
      setInvites(prev =>
        prev.map(item =>
          item.inviteId === invite.inviteId
            ? { ...item, role: newRole, updatedAtMs: Date.now() }
            : item
        )
      );
      showToast({
        type: 'success',
        title: `Updated invite role to ${TEAM_ROLE_MAP[newRole].label}`,
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update invite role.',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleRevokeInvite = async (invite: MemberInviteRecord) => {
    setBusyRowId(invite.inviteId);
    try {
      await revokeMemberInvite(invite.inviteId);
      setInvites(prev =>
        prev.map(item =>
          item.inviteId === invite.inviteId
            ? { ...item, status: 'revoked', updatedAtMs: Date.now() }
            : item
        )
      );
      if (latestCreatedInvite?.inviteId === invite.inviteId) {
        setLatestCreatedInvite(null);
      }
      showToast({
        type: 'success',
        title: `Revoked invite for ${invite.email}`,
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to revoke invitation.',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDeleteInvite = async (invite: MemberInviteRecord) => {
    setBusyRowId(invite.inviteId);
    try {
      await deleteMemberInvite(invite.inviteId);
      setInvites(prev => prev.filter(item => item.inviteId !== invite.inviteId));
      if (latestCreatedInvite?.inviteId === invite.inviteId) {
        setLatestCreatedInvite(null);
      }
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove invitation record.',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleUpdateMemberRole = async (member: TeamMemberRecord, newRole: TeamRole) => {
    if (member.role === newRole) return;
    setBusyRowId(member.uid);
    try {
      await updateTeamMemberRole(member.uid, member.email, newRole);
      setMembers(prev =>
        prev.map(m => (m.uid === member.uid ? { ...m, role: newRole } : m))
      );
      showToast({
        type: 'success',
        title: `Updated ${member.email} to ${TEAM_ROLE_MAP[newRole].label}`,
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update team member role.',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleRemoveMember = async (member: TeamMemberRecord) => {
    setBusyRowId(member.uid);
    try {
      await removeTeamMember(member.uid);
      setMembers(prev => prev.filter(m => m.uid !== member.uid));
      setConfirmRemoveUid(null);
      showToast({
        type: 'success',
        title: `Removed access for ${member.email}`,
      });
    } catch (err) {
      onBanner?.({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove team member.',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const currentRoleMeta = TEAM_ROLE_MAP[userRole || 'viewer'];
  const primaryAccountExistsInList = members.some(
    m => normalizeEmail(m.email) === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL)
  );

  return (
    <div className="space-y-6">
      {/* Current Account & App Settings Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0D5B36]" />
              <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
                Dashboard App Settings &amp; Access Control
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Manage your RYGN portal access, invite members with specific permissions (Admin, Editor,
              Contributor, or Viewer), and review active accounts.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-black border ${currentRoleMeta.badgeClass}`}
          >
            Role: {currentRoleMeta.label}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 space-y-1.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              Signed-In Account
            </p>
            <p className="font-black text-sm text-slate-950 break-all">{user?.email}</p>
            <p className="text-slate-600 leading-relaxed">{currentRoleMeta.shortDesc}</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-4 space-y-1.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              Your Permissions
            </p>
            <ul className="space-y-1 text-slate-700">
              {currentRoleMeta.capabilities.map(cap => (
                <li key={cap} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0D5B36] shrink-0" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {!canManageTeam ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs flex items-start gap-3 text-xs text-slate-600">
          <Shield className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black text-sm text-slate-950">Admin Privileges Required for Invites</p>
            <p className="leading-relaxed">
              You are signed in with <span className="font-bold text-slate-900">{currentRoleMeta.label}</span>{' '}
              access. Only full Admins can invite new members, change team roles, or revoke access.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Invite Member Form */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-950 tracking-tight flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#0D5B36]" />
                  <span>Invite Member to RYGN Dashboard</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter the member&apos;s Gmail address and select their role. They can sign in
                  directly with that Gmail account to receive their assigned access immediately.
                </p>
              </div>
            </div>

            <form onSubmit={e => void handleCreateInvite(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-member-email"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Google Email Address *
                  </label>
                  <input
                    id="invite-member-email"
                    type="email"
                    required
                    maxLength={254}
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="member@gmail.com"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-950 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-member-name"
                    className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                  >
                    Member Name / Title (Optional)
                  </label>
                  <input
                    id="invite-member-name"
                    type="text"
                    maxLength={100}
                    value={inviteeName}
                    onChange={e => setInviteeName(e.target.value)}
                    placeholder="e.g., Amina — Media Coordinator"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
                  />
                </div>
              </div>

              {/* Role Selector */}
              <div className="space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                  Assign Role *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {TEAM_ROLES.map(roleOption => {
                    const active = selectedRole === roleOption.id;
                    return (
                      <button
                        key={roleOption.id}
                        type="button"
                        onClick={() => setSelectedRole(roleOption.id)}
                        className={`text-left rounded-xl p-3 border transition cursor-pointer flex flex-col justify-between gap-2 ${
                          active
                            ? 'bg-slate-950 text-white border-slate-950 shadow-sm ring-2 ring-[#FFD600]'
                            : 'bg-[#FAFAF8] text-slate-800 border-slate-200 hover:border-slate-900 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-xs">{roleOption.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#FFD600]" />}
                        </div>
                        <p
                          className={`text-[11px] leading-snug ${
                            active ? 'text-neutral-300' : 'text-slate-500'
                          }`}
                        >
                          {roleOption.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="invite-member-note"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700"
                >
                  Personal Message / Note (Optional)
                </label>
                <input
                  id="invite-member-note"
                  type="text"
                  maxLength={240}
                  value={inviteNote}
                  onChange={e => setInviteNote(e.target.value)}
                  placeholder="Optional welcome message or instructions..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
                />
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#0D5B36] hover:bg-[#094227] disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2 shadow-xs transition cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#FFD600]" />
                  ) : (
                    <UserPlus className="w-4 h-4 text-[#FFD600]" />
                  )}
                  <span>{submitting ? 'Inviting...' : 'Invite Gmail Member'}</span>
                </button>
              </div>
            </form>

            {/* Latest Created Invite Confirmation Banner */}
            {latestCreatedInvite && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0D5B36] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-black text-slate-950">
                      Invitation Saved for {latestCreatedInvite.email} (
                      {TEAM_ROLE_MAP[latestCreatedInvite.role].label})
                    </p>
                    <p className="text-[11px] text-slate-600">
                      No link needed — when they sign in with this Gmail account, their{' '}
                      <span className="font-bold text-slate-900">
                        {TEAM_ROLE_MAP[latestCreatedInvite.role].label}
                      </span>{' '}
                      role will activate automatically.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLatestCreatedInvite(null)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {/* Pending & Sent Invitations */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-slate-950 tracking-tight flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0D5B36]" />
                  <span>Invited Gmail Accounts ({invites.length})</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Invited members sign in directly with their Gmail account to activate their
                  assigned role. Adjust pending roles or revoke invitations anytime.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingLists}
                onClick={() => void loadTeamData()}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLists ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {invites.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-4 text-xs text-slate-500">
                No invitations sent yet. Create one above to invite an Admin, Editor, Contributor, or
                Viewer.
              </div>
            ) : (
              <div className="space-y-2.5">
                {invites.map(inv => {
                  const rowBusy = busyRowId === inv.inviteId;
                  const roleMeta = TEAM_ROLE_MAP[inv.role];
                  const statusClass =
                    inv.status === 'accepted'
                      ? 'bg-emerald-50 text-[#0D5B36] border-emerald-200'
                      : inv.status === 'revoked'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';

                  return (
                    <div
                      key={inv.inviteId}
                      className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-black text-xs sm:text-sm text-slate-950 break-all">
                            {inv.inviteeName ? `${inv.inviteeName} (${inv.email})` : inv.email}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${statusClass}`}
                          >
                            {inv.status}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${roleMeta.badgeClass}`}
                          >
                            {roleMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Invited {new Date(inv.createdAtMs).toLocaleDateString()} by{' '}
                          {inv.invitedByEmail}
                          {inv.note ? ` • "${inv.note}"` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {inv.status === 'pending' ? (
                          <>
                            <select
                              aria-label={`Role for ${inv.email}`}
                              disabled={rowBusy}
                              value={inv.role}
                              onChange={e =>
                                void handleChangePendingInviteRole(inv, e.target.value as TeamRole)
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
                            >
                              {TEAM_ROLES.map(r => (
                                <option key={r.id} value={r.id}>
                                  {r.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => void handleRevokeInvite(inv)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-1 cursor-pointer transition"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Revoke</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => void handleDeleteInvite(inv)}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-xs font-bold text-slate-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Team Members */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-950 tracking-tight flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0D5B36]" />
                <span>Active Team Members</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Adjust permissions for active members or remove access at any time.
              </p>
            </div>

            <div className="space-y-2.5">
              {!primaryAccountExistsInList && (
                <div className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-xs sm:text-sm text-slate-950">
                        {BOOTSTRAPPED_ADMIN_EMAIL}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FFD600] text-slate-950 border border-amber-400">
                        Primary Admin
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">Organization Owner Account</p>
                  </div>
                </div>
              )}

              {members.map(member => {
                const isSelf = member.uid === user?.uid;
                const isProtected = member.isPrimary || isSelf;
                const rowBusy = busyRowId === member.uid;
                const roleMeta = TEAM_ROLE_MAP[member.role];

                return (
                  <div
                    key={member.uid}
                    className="rounded-xl border border-slate-200 bg-[#FAFAF8] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-xs sm:text-sm text-slate-950 break-all">
                          {member.email}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${roleMeta.badgeClass}`}
                        >
                          {member.isPrimary ? 'Primary Admin' : roleMeta.label}
                        </span>
                        {isSelf && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Active since {new Date(member.createdAtMs).toLocaleDateString()}
                      </p>
                    </div>

                    {!isProtected && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Change role for ${member.email}`}
                          disabled={rowBusy}
                          value={member.role}
                          onChange={e =>
                            void handleUpdateMemberRole(member, e.target.value as TeamRole)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#FFD600]"
                        >
                          {TEAM_ROLES.map(r => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>

                        {confirmRemoveUid === member.uid ? (
                          <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-300 rounded-lg px-2.5 py-1">
                            <span className="text-[11px] font-bold text-rose-800">Remove?</span>
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => void handleRemoveMember(member)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              {rowBusy ? '...' : 'Yes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveUid(null)}
                              className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => setConfirmRemoveUid(member.uid)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-1 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
