import {
  GoogleAuthProvider,
  signInWithCredential,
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

function createNativeUnsupportedError(): Error & { code: string } {
  const error = new Error(
    "Google sign-in on native iOS/Android requires @react-native-google-signin/google-signin.",
  ) as Error & { code: string };
  error.code = "auth/operation-not-supported-in-this-environment";
  return error;
}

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
  return /(iPhone|iPod|iPad).*AppleWebKit/i.test(ua) && !/Safari/i.test(ua);
}

export function isCurrentBrowserEmbeddedWebView(): boolean {
  return false;
}

export function runGooglePopup(_auth: Auth): Promise<UserCredential> {
  return Promise.reject(createNativeUnsupportedError());
}

export function startGoogleRedirect(_auth: Auth): Promise<void> {
  return Promise.reject(createNativeUnsupportedError());
}

export function consumeGoogleRedirectResult(
  _auth: Auth,
): Promise<GoogleRedirectConsumptionResult> {
  return Promise.resolve({ status: "none" });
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
