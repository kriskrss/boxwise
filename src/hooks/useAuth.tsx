import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import type { Space } from "../../shared/types";
import { boxwiseApi } from "../lib/api";
import {
  auth,
  firebaseConfigError,
  isEmulatorMode,
} from "../lib/firebase";
import {
  classifyGoogleAuthError,
  consumeGoogleRedirectResult,
  runGooglePopup,
  signInWithEmulatorGoogleCredential,
  startGoogleRedirect,
} from "../lib/googleAuth";

export type GoogleSignInOutcome =
  | { status: "signed-in"; space: Space }
  | { status: "cancelled"; message: string }
  | { status: "popup-blocked"; message: string }
  | { status: "error"; message: string };

export interface AuthContextValue {
  user: User | null;
  space: Space | null;
  loading: boolean;
  bootstrapping: boolean;
  bootstrapError: string | null;
  redirectError: string | null;
  isEmulatorMode: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  signInWithGoogle: () => Promise<GoogleSignInOutcome>;
  signInWithGoogleRedirect: () => Promise<void>;
  signInWithEmulatorGoogle: (email?: string) => Promise<Space>;
  clearRedirectError: () => void;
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
  const [redirectError, setRedirectError] = useState<string | null>(null);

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

    let active = true;

    void consumeGoogleRedirectResult(auth).then((result) => {
      if (!active) return;
      if (result.status === "signed-in") {
        setRedirectError(null);
        setUser(result.credential.user);
        void ensureBootstrapped(result.credential.user).catch(() => {
          // Error captured in bootstrapError state for AuthGate retry UI
        });
      } else if (result.status === "error" || result.status === "cancelled") {
        setRedirectError(result.message);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);

      if (!nextUser) {
        setSpace(null);
        setBootstrapError(null);
        setBootstrapping(false);
        return;
      }

      setRedirectError(null);
      void ensureBootstrapped(nextUser).catch(() => {
        // Error captured in bootstrapError state for AuthGate retry UI
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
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

  const clearRedirectError = useCallback(() => {
    setRedirectError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<GoogleSignInOutcome> => {
    if (!auth) {
      return {
        status: "error",
        message: firebaseConfigError ?? "Firebase Auth is not configured.",
      };
    }

    setRedirectError(null);
    let credential;
    try {
      // Trigger popup synchronously before any await so browsers preserve the user gesture.
      credential = await runGooglePopup(auth);
    } catch (err) {
      const classified = classifyGoogleAuthError(err);
      if (classified.kind === "cancelled") {
        return { status: "cancelled", message: classified.message };
      }
      if (classified.kind === "popup-blocked") {
        return { status: "popup-blocked", message: classified.message };
      }
      return { status: "error", message: classified.message };
    }

    setUser(credential.user);
    try {
      const bootstrapped = await ensureBootstrapped(credential.user);
      return { status: "signed-in", space: bootstrapped };
    } catch (err) {
      return {
        status: "error",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Signed in with Google, but could not initialize your Boxwise space.",
      };
    }
  }, [ensureBootstrapped]);

  const signInWithGoogleRedirect = useCallback(async () => {
    if (!auth) {
      throw new Error(firebaseConfigError ?? "Firebase Auth is not configured.");
    }
    setRedirectError(null);
    try {
      await startGoogleRedirect(auth);
    } catch (err) {
      const classified = classifyGoogleAuthError(err);
      setRedirectError(classified.message);
      throw err;
    }
  }, []);

  const signInWithEmulatorGoogle = useCallback(
    async (email?: string): Promise<Space> => {
      if (!auth) {
        throw new Error(firebaseConfigError ?? "Firebase Auth is not configured.");
      }
      setRedirectError(null);
      const credential = await signInWithEmulatorGoogleCredential(auth, isEmulatorMode, email);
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
    setRedirectError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      space,
      loading,
      bootstrapping,
      bootstrapError,
      redirectError,
      isEmulatorMode,
      getIdToken,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signInWithEmulatorGoogle,
      clearRedirectError,
      retryBootstrap,
      signOut,
    }),
    [
      user,
      space,
      loading,
      bootstrapping,
      bootstrapError,
      redirectError,
      getIdToken,
      signInWithGoogle,
      signInWithGoogleRedirect,
      signInWithEmulatorGoogle,
      clearRedirectError,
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
