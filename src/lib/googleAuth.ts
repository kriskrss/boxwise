import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  type Auth,
  type UserCredential,
} from "firebase/auth";

export const PENDING_REDIRECT_STORAGE_KEY = "boxwise.pendingGoogleRedirect";

export type GoogleAuthClassifiedError =
  | { kind: "cancelled"; message: string }
  | { kind: "popup-blocked"; message: string }
  | { kind: "error"; message: string };

export type GoogleRedirectConsumptionResult =
  | { status: "signed-in"; credential: UserCredential }
  | { status: "none" }
  | { status: "cancelled"; message: string }
  | { status: "error"; message: string };

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export function classifyGoogleAuthError(err: unknown): GoogleAuthClassifiedError {
  const code =
    typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
      ? err.code
      : "";

  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return {
      kind: "cancelled",
      message:
        "The Google sign-in window was closed before finishing. Click Sign in with Google when ready.",
    };
  }
  if (
    code === "auth/popup-blocked" ||
    code === "auth/operation-not-supported-in-this-environment"
  ) {
    return {
      kind: "popup-blocked",
      message:
        "Your browser blocked the Google sign-in window. Allow popups and try again, or continue with full-page sign-in.",
    };
  }
  if (code === "auth/unauthorized-domain") {
    return {
      kind: "error",
      message:
        "This domain is not authorized for sign-in yet. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.",
    };
  }
  if (code === "auth/operation-not-allowed") {
    return {
      kind: "error",
      message:
        "Google sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Google).",
    };
  }
  if (code === "auth/network-request-failed") {
    return {
      kind: "error",
      message: "Network error while contacting Google sign-in. Check your connection and try again.",
    };
  }
  return {
    kind: "error",
    message: err instanceof Error && err.message ? err.message : "Could not complete Google sign-in.",
  };
}

export function isEmbeddedWebViewUserAgent(ua: string): boolean {
  if (!ua) return false;
  if (/(FBAN|FBAV|Instagram|Line\/|Slack|MicroMessenger|wv\)|WebView)/i.test(ua)) {
    return true;
  }
  // iOS WebKit wrapper without Safari token
  return /(iPhone|iPod|iPad).*AppleWebKit/i.test(ua) && !/Safari/i.test(ua);
}

export function isCurrentBrowserEmbeddedWebView(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
    ? isEmbeddedWebViewUserAgent(navigator.userAgent)
    : false;
}

export function runGooglePopup(auth: Auth): Promise<UserCredential> {
  // Call signInWithPopup synchronously with no preceding await so mobile Safari/Chrome
  // retain the user-tap gesture and allow the popup tab/window to open.
  return signInWithPopup(auth, createGoogleProvider());
}

export async function startGoogleRedirect(auth: Auth): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(PENDING_REDIRECT_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }
  await signInWithRedirect(auth, createGoogleProvider());
}

export async function consumeGoogleRedirectResult(
  auth: Auth,
): Promise<GoogleRedirectConsumptionResult> {
  let hadPendingRedirect = false;
  if (typeof window !== "undefined") {
    try {
      hadPendingRedirect = window.sessionStorage.getItem(PENDING_REDIRECT_STORAGE_KEY) === "1";
      window.sessionStorage.removeItem(PENDING_REDIRECT_STORAGE_KEY);
    } catch {
      hadPendingRedirect = false;
    }
  }

  try {
    const credential = await getRedirectResult(auth);
    if (credential) {
      return { status: "signed-in", credential };
    }
    if (hadPendingRedirect && !auth.currentUser) {
      return {
        status: "error",
        message:
          "Google sign-in redirect did not return a session. Your browser may be blocking cross-site storage — allow popups for Boxwise and try Sign in with Google again.",
      };
    }
    return { status: "none" };
  } catch (err) {
    const classified = classifyGoogleAuthError(err);
    if (classified.kind === "cancelled") {
      return { status: "cancelled", message: classified.message };
    }
    return { status: "error", message: classified.message };
  }
}

export async function signInWithEmulatorGoogleCredential(
  auth: Auth,
  isEmulatorMode: boolean,
  email = "owner@boxwise.test",
): Promise<UserCredential> {
  if (!isEmulatorMode) {
    throw new Error("Emulator Google sign-in is only available in Local Emulator Mode.");
  }
  const normalizedEmail = email.trim().toLowerCase() || "owner@boxwise.test";
  const fakeIdToken = JSON.stringify({
    sub: `emulator-google-${normalizedEmail}`,
    email: normalizedEmail,
    email_verified: true,
    name: normalizedEmail.split("@")[0],
  });
  return signInWithCredential(auth, GoogleAuthProvider.credential(fakeIdToken));
}
