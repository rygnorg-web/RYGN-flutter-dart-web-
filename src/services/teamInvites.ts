import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';

export type TeamRole = 'admin' | 'editor' | 'contributor' | 'viewer';
export type InviteStatus = 'pending' | 'accepted' | 'revoked';

export interface RoleOptionMetadata {
  id: TeamRole;
  label: string;
  shortDesc: string;
  badgeClass: string;
  capabilities: string[];
}

export const TEAM_ROLES: RoleOptionMetadata[] = [
  {
    id: 'admin',
    label: 'Admin',
    shortDesc: 'Full access to content, publishing, analytics, app settings, and team invites.',
    badgeClass: 'bg-[#FFD600] text-slate-950 border-amber-400',
    capabilities: [
      'Invite, update roles, and remove members',
      'Edit & publish pages, news, board & media',
      'Access full dashboard & change history',
    ],
  },
  {
    id: 'editor',
    label: 'Editor',
    shortDesc: 'Edit text, upload media, create custom pages/news, and publish changes live.',
    badgeClass: 'bg-emerald-100 text-[#0D5B36] border-emerald-300',
    capabilities: [
      'Edit inline & upload photos/videos to Cloudinary',
      'Create, edit & publish pages, news & board cards',
      'Review previews & restore change history',
    ],
  },
  {
    id: 'contributor',
    label: 'Contributor',
    shortDesc: 'Use Edit Mode to prepare and save content drafts for Admin or Editor approval.',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    capabilities: [
      'Edit content in Edit Mode & save drafts',
      'Preview draft changes in Dashboard',
      'Cannot publish live or manage team settings',
    ],
  },
  {
    id: 'viewer',
    label: 'Viewer',
    shortDesc: 'Read-only access to Content Preview and Change History inside Dashboard.',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    capabilities: [
      'View Content Preview inside Dashboard',
      'Inspect change history',
      'Cannot edit, upload, or modify live pages',
    ],
  },
];

export const TEAM_ROLE_MAP: Record<TeamRole, RoleOptionMetadata> = TEAM_ROLES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<TeamRole, RoleOptionMetadata>
);

export interface MemberInviteRecord {
  inviteId: string;
  email: string;
  inviteeName: string;
  role: TeamRole;
  note: string;
  status: InviteStatus;
  invitedBy: string;
  invitedByEmail: string;
  acceptedBy: string;
  acceptedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TeamMemberRecord {
  uid: string;
  email: string;
  role: TeamRole;
  inviteId?: string;
  grantedBy: string;
  createdAtMs: number;
  isPrimary?: boolean;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{2,128}$/;
const VALID_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as Timestamp).toMillis === 'function'
  ) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function normalizeRole(value: unknown): TeamRole {
  if (value === 'admin' || value === 'editor' || value === 'contributor' || value === 'viewer') {
    return value;
  }
  return 'admin';
}

export function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isValidInviteEmail(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 254 && VALID_EMAIL_REGEX.test(clean);
}

export function buildInviteLink(inviteId: string): string {
  if (typeof window === 'undefined') return `?invite=${encodeURIComponent(inviteId)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('invite', inviteId);
  return url.toString();
}

export function getPendingInviteIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = new URLSearchParams(window.location.search).get('invite')?.trim() || '';
    return VALID_ID_REGEX.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function clearInviteIdFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('invite')) return;
    url.searchParams.delete('invite');
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', nextUrl);
  } catch {
    // Ignore history state errors
  }
}

function parseInviteDoc(docId: string, data: Record<string, unknown>): MemberInviteRecord {
  const rawStatus = data.status;
  const status: InviteStatus =
    rawStatus === 'accepted' || rawStatus === 'revoked' ? rawStatus : 'pending';
  return {
    inviteId: typeof data.inviteId === 'string' && data.inviteId ? data.inviteId : docId,
    email: normalizeEmail(typeof data.email === 'string' ? data.email : ''),
    inviteeName: typeof data.inviteeName === 'string' ? data.inviteeName : '',
    role: normalizeRole(data.role),
    note: typeof data.note === 'string' ? data.note : '',
    status,
    invitedBy: typeof data.invitedBy === 'string' ? data.invitedBy : '',
    invitedByEmail: typeof data.invitedByEmail === 'string' ? data.invitedByEmail : '',
    acceptedBy: typeof data.acceptedBy === 'string' ? data.acceptedBy : '',
    acceptedAtMs: data.acceptedAt ? timestampToMs(data.acceptedAt) : undefined,
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export async function fetchTeamMembers(
  currentUserUid: string,
  currentUserEmail: string
): Promise<TeamMemberRecord[]> {
  const isPrimary = normalizeEmail(currentUserEmail) === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL);
  const targetQuery = isPrimary
    ? collection(db, 'admins')
    : query(collection(db, 'admins'), where('grantedBy', '==', currentUserUid));

  try {
    const snap = await getDocs(targetQuery);
    const list: TeamMemberRecord[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data() as Record<string, unknown>;
      const email = normalizeEmail(typeof data.email === 'string' ? data.email : '');
      list.push({
        uid: docSnap.id,
        email,
        role: normalizeRole(data.role),
        inviteId: typeof data.inviteId === 'string' ? data.inviteId : undefined,
        grantedBy: typeof data.grantedBy === 'string' ? data.grantedBy : '',
        createdAtMs: timestampToMs(data.createdAt),
        isPrimary: email === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL),
      });
    });
    list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
    return [];
  }
}

export async function fetchMemberInvites(
  currentUserUid: string,
  currentUserEmail: string
): Promise<MemberInviteRecord[]> {
  const isPrimary = normalizeEmail(currentUserEmail) === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL);
  const targetQuery = isPrimary
    ? collection(db, 'member_invites')
    : query(collection(db, 'member_invites'), where('invitedBy', '==', currentUserUid));

  try {
    const snap = await getDocs(targetQuery);
    const list: MemberInviteRecord[] = [];
    snap.forEach(docSnap => {
      list.push(parseInviteDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
    });
    list.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'member_invites');
    return [];
  }
}

export async function createMemberInvite(params: {
  email: string;
  inviteeName: string;
  role: TeamRole;
  note: string;
  invitedByUid: string;
  invitedByEmail: string;
}): Promise<MemberInviteRecord> {
  const cleanEmail = normalizeEmail(params.email);
  if (!isValidInviteEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanEmail === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL)) {
    throw new Error('The primary RYGN administrator already has full Admin access.');
  }
  if (cleanEmail === normalizeEmail(params.invitedByEmail)) {
    throw new Error('You cannot create an invite for your own active account.');
  }

  const cleanName = params.inviteeName.trim().slice(0, 100);
  const cleanNote = params.note.trim().slice(0, 240);
  const role = normalizeRole(params.role);
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const inviteId = `inv_${Date.now()}_${randomSuffix}`;
  const invitePath = `member_invites/${inviteId}`;

  try {
    await setDoc(doc(db, 'member_invites', inviteId), {
      inviteId,
      email: cleanEmail,
      inviteeName: cleanName,
      role,
      note: cleanNote,
      status: 'pending',
      invitedBy: params.invitedByUid,
      invitedByEmail: params.invitedByEmail,
      acceptedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const now = Date.now();
    return {
      inviteId,
      email: cleanEmail,
      inviteeName: cleanName,
      role,
      note: cleanNote,
      status: 'pending',
      invitedBy: params.invitedByUid,
      invitedByEmail: params.invitedByEmail,
      acceptedBy: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, invitePath);
    throw error;
  }
}

export async function revokeMemberInvite(inviteId: string): Promise<void> {
  const path = `member_invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'member_invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePendingInviteRole(inviteId: string, role: TeamRole): Promise<void> {
  const path = `member_invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'member_invites', inviteId), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemberInvite(inviteId: string): Promise<void> {
  const path = `member_invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'member_invites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTeamMemberRole(
  uid: string,
  email: string,
  role: TeamRole
): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await updateDoc(doc(db, 'admins', uid), {
      email: normalizeEmail(email),
      role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTeamMember(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function findPendingInviteForUser(
  userEmail: string,
  preferredInviteId?: string | null
): Promise<MemberInviteRecord | null> {
  const cleanEmail = normalizeEmail(userEmail);
  if (!cleanEmail) return null;

  if (preferredInviteId && VALID_ID_REGEX.test(preferredInviteId)) {
    try {
      const snap = await getDoc(doc(db, 'member_invites', preferredInviteId));
      if (snap.exists()) {
        const parsed = parseInviteDoc(snap.id, snap.data() as Record<string, unknown>);
        if (parsed.status === 'pending' && parsed.email === cleanEmail) {
          return parsed;
        }
      }
    } catch {
      // Fall back to email query if direct invite doc isn't readable or doesn't match
    }
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'member_invites'), where('email', '==', cleanEmail))
    );
    const pending: MemberInviteRecord[] = [];
    snap.forEach(docSnap => {
      const parsed = parseInviteDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (parsed.status === 'pending') {
        pending.push(parsed);
      }
    });
    pending.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return pending[0] ?? null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'member_invites');
    return null;
  }
}

export async function acceptMemberInvite(
  invite: MemberInviteRecord,
  currentUser: { uid: string; email: string }
): Promise<TeamRole> {
  const cleanEmail = normalizeEmail(currentUser.email);
  if (cleanEmail !== normalizeEmail(invite.email)) {
    throw new Error(
      `This invitation was issued for ${invite.email}. Please sign in with that Google account.`
    );
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'admins', currentUser.uid), {
    email: cleanEmail,
    role: invite.role,
    inviteId: invite.inviteId,
    grantedBy: invite.invitedBy,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'member_invites', invite.inviteId), {
    status: 'accepted',
    acceptedBy: currentUser.uid,
    acceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return invite.role;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `member_invites/${invite.inviteId}`);
    throw error;
  }
}
