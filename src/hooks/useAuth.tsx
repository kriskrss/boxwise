import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import type { Space } from "../../shared/types";
import { boxwiseApi } from "../lib/api";
import {
  auth,
  firebaseConfigError,
  getSignInActionUrl,
  isEmulatorMode,
} from "../lib/firebase";
import { getStorageItem, removeStorageItem, setStorageItem } from "../lib/storage";

export const EMAIL_FOR_SIGN_IN_KEY = "boxwise.emailForSignIn";

export interface AuthContextValue {
  user: User | null;
  space: Space | null;
  loading: boolean;
  bootstrapping: boolean;
  bootstrapError: string | null;
  isEmulatorMode: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  sendSignInLink: (email: string) => Promise<void>;
  getStoredSignInEmail: () => Promise<string | null>;
  isEmailSignInLinkUrl: (href: string) => boolean;
  completeSignInLink: (email: string, href: string) => Promise<Space>;
  retryBootstrap: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [space, setSpace] = useState<Space | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const bootstrapPromises = useRef<Map<string, Promise<Space>>>(new Map());

  const ensureBootstrapped = useCallback(async (firebaseUser: User): Promise<Space> => {
    const existing = bootstrapPromises.current.get(firebaseUser.uid);
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      setBootstrapping(true);
      setBootstrapError(null);
      try {
        const idToken = await firebaseUser.getIdToken();
        const { space: bootstrapped } = await boxwiseApi.bootstrapSpace(idToken);
        setSpace(bootstrapped);
        return bootstrapped;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to initialize your Boxwise space.";
        setBootstrapError(message);
        throw err;
      } finally {
        setBootstrapping(false);
        bootstrapPromises.current.delete(firebaseUser.uid);
      }
    })();

    bootstrapPromises.current.set(firebaseUser.uid, promise);
    return promise;
  }, []);

  useEffect(() => {
    if (!auth) {
      setUser(null);
      setSpace(null);
      setLoading(false);
      setBootstrapping(false);
      setBootstrapError(firebaseConfigError);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);

      if (!nextUser) {
        setSpace(null);
        setBootstrapError(null);
        setBootstrapping(false);
        return;
      }

      void ensureBootstrapped(nextUser).catch(() => {
        // Error captured in bootstrapError state for AuthGate retry UI
      });
    });

    return unsubscribe;
  }, [ensureBootstrapped]);

  const getIdToken = useCallback(
    async (forceRefresh = false) => {
      if (!auth) {
        throw new Error(firebaseConfigError ?? "Firebase Auth is not configured.");
      }
      const current = auth.currentUser ?? user;
      if (!current) {
        throw new Error("No authenticated user session.");
      }
      return current.getIdToken(forceRefresh);
    },
    [user],
  );

  const sendSignInLink = useCallback(async (email: string) => {
    if (!auth) {
      throw new Error(firebaseConfigError ?? "Firebase Auth is not configured.");
    }
    const normalized = email.trim().toLowerCase();
    await sendSignInLinkToEmail(auth, normalized, {
      url: getSignInActionUrl(),
      handleCodeInApp: true,
    });
    await setStorageItem(EMAIL_FOR_SIGN_IN_KEY, normalized);
  }, []);

  const getStoredSignInEmail = useCallback(() => getStorageItem(EMAIL_FOR_SIGN_IN_KEY), []);

  const isEmailSignInLinkUrl = useCallback(
    (href: string) => (auth ? isSignInWithEmailLink(auth, href) : false),
    [],
  );

  const completeSignInLink = useCallback(
    async (email: string, href: string): Promise<Space> => {
      if (!auth) {
        throw new Error(firebaseConfigError ?? "Firebase Auth is not configured.");
      }
      const normalized = email.trim().toLowerCase();
      const credential = await signInWithEmailLink(auth, normalized, href);
      await removeStorageItem(EMAIL_FOR_SIGN_IN_KEY);
      setUser(credential.user);
      return ensureBootstrapped(credential.user);
    },
    [ensureBootstrapped],
  );

  const retryBootstrap = useCallback(async () => {
    if (!auth) {
      return;
    }
    const current = auth.currentUser ?? user;
    if (!current) return;
    await ensureBootstrapped(current);
  }, [ensureBootstrapped, user]);

  const signOut = useCallback(async () => {
    if (auth) {
      await firebaseSignOut(auth);
    }
    setUser(null);
    setSpace(null);
    setBootstrapError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      space,
      loading,
      bootstrapping,
      bootstrapError,
      isEmulatorMode,
      getIdToken,
      sendSignInLink,
      getStoredSignInEmail,
      isEmailSignInLinkUrl,
      completeSignInLink,
      retryBootstrap,
      signOut,
    }),
    [
      user,
      space,
      loading,
      bootstrapping,
      bootstrapError,
      getIdToken,
      sendSignInLink,
      getStoredSignInEmail,
      isEmailSignInLinkUrl,
      completeSignInLink,
      retryBootstrap,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
