import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreOfflineError,
  OperationType,
} from '../firebase';
import {
  acceptMemberInvite,
  clearInviteIdFromUrl,
  findPendingInviteForUser,
  getPendingInviteIdFromUrl,
  MemberInviteRecord,
  normalizeEmail,
  normalizeRole,
  TeamRole,
} from '../services/teamInvites';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  userRole: TeamRole | null;
  canManageTeam: boolean;
  canPublishContent: boolean;
  canEditContent: boolean;
  pendingInvite: MemberInviteRecord | null;
  acceptPendingInvite: () => Promise<TeamRole | null>;
  dismissPendingInvite: () => void;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userRole, setUserRole] = useState<TeamRole | null>(null);
  const [pendingInvite, setPendingInvite] = useState<MemberInviteRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const authEventSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      if (!active) return;
      const eventSeq = ++authEventSeqRef.current;

      setAuthReady(false);
      setIsAdmin(false);
      setUserRole(null);
      setPendingInvite(null);
      setUser(currentUser);

      if (!currentUser || !currentUser.emailVerified) {
        setAuthReady(true);
        return;
      }

      if (normalizeEmail(currentUser.email || '') === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL)) {
        setIsAdmin(true);
        setUserRole('admin');
        setPendingInvite(null);
        setAuthReady(true);
        return;
      }

      const adminPath = `admins/${currentUser.uid}`;
      try {
        await currentUser.getIdToken();
        if (!active || authEventSeqRef.current !== eventSeq || auth.currentUser?.uid !== currentUser.uid) {
          return;
        }
        const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
        if (!active || authEventSeqRef.current !== eventSeq) return;

        if (adminSnap.exists()) {
          const resolvedRole = normalizeRole(adminSnap.data()?.role);
          setIsAdmin(true);
          setUserRole(resolvedRole);
          setPendingInvite(null);
          clearInviteIdFromUrl();
        } else {
          const urlInviteId = getPendingInviteIdFromUrl();
          let activatedRole: TeamRole | null = null;
          let fallbackInvite: MemberInviteRecord | null = null;

          try {
            const matchedInvite = await findPendingInviteForUser(
              currentUser.email || '',
              urlInviteId
            );
            if (matchedInvite && currentUser.email) {
              try {
                activatedRole = await acceptMemberInvite(matchedInvite, {
                  uid: currentUser.uid,
                  email: currentUser.email,
                });
                clearInviteIdFromUrl();
              } catch (acceptErr) {
                console.warn('Automatic invite activation fell back to confirmation:', acceptErr);
                fallbackInvite = matchedInvite;
              }
            }
          } catch (inviteErr) {
            console.warn('Pending invite lookup failed:', inviteErr);
          }

          if (!active || authEventSeqRef.current !== eventSeq) return;

          if (activatedRole) {
            setIsAdmin(true);
            setUserRole(activatedRole);
            setPendingInvite(null);
          } else {
            setIsAdmin(false);
            setUserRole(null);
            setPendingInvite(fallbackInvite);
          }
        }
      } catch (error) {
        if (!active || authEventSeqRef.current !== eventSeq || auth.currentUser?.uid !== currentUser.uid) {
          return;
        }
        setIsAdmin(false);
        setUserRole(null);
        if (isFirestoreOfflineError(error)) {
          console.warn('Admin status check deferred while offline.');
          return;
        }
        try {
          handleFirestoreError(error, OperationType.GET, adminPath);
        } catch (err) {
          console.warn('Admin status check failed:', err);
        }
      } finally {
        if (active && authEventSeqRef.current === eventSeq) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const acceptPendingInvite = useCallback(async (): Promise<TeamRole | null> => {
    if (!user || !user.emailVerified || !user.email || !pendingInvite) {
      return null;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      const grantedRole = await acceptMemberInvite(pendingInvite, {
        uid: user.uid,
        email: user.email,
      });
      setIsAdmin(true);
      setUserRole(grantedRole);
      setPendingInvite(null);
      clearInviteIdFromUrl();
      return grantedRole;
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'Unable to accept team invitation right now.';
      setAuthError(msg);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [user, pendingInvite]);

  const dismissPendingInvite = useCallback(() => {
    setPendingInvite(null);
    clearInviteIdFromUrl();
  }, []);

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign in with Google right now.';
      setAuthError(message);
    } finally {
      setAuthLoading(false);
    }
  };

  const signOutUser = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setIsAdmin(false);
      setUserRole(null);
      setPendingInvite(null);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign out right now.';
      setAuthError(message);
    } finally {
      setAuthLoading(false);
    }
  };

  const clearAuthError = () => setAuthError(null);

  const canManageTeam = isAdmin && userRole === 'admin';
  const canPublishContent = isAdmin && (userRole === 'admin' || userRole === 'editor');
  const canEditContent =
    isAdmin && (userRole === 'admin' || userRole === 'editor' || userRole === 'contributor');

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        userRole,
        canManageTeam,
        canPublishContent,
        canEditContent,
        pendingInvite,
        acceptPendingInvite,
        dismissPendingInvite,
        authLoading,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within a FirebaseProvider');
  }
  return ctx;
}
