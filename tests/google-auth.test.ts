import assert from "node:assert/strict";
import test from "node:test";
import type { Auth } from "firebase/auth";
import {
  classifyGoogleAuthError,
  createGoogleProvider,
  isEmbeddedWebViewUserAgent,
  signInWithEmulatorGoogleCredential,
} from "../src/lib/googleAuth";

test("Google auth helper utilities", async (t) => {
  await t.test("classifyGoogleAuthError maps Firebase auth codes and fallbacks", () => {
    assert.deepEqual(classifyGoogleAuthError({ code: "auth/popup-closed-by-user" }), {
      kind: "cancelled",
      message:
        "The Google sign-in window was closed before finishing. Click Sign in with Google when ready.",
    });

    assert.deepEqual(classifyGoogleAuthError({ code: "auth/cancelled-popup-request" }), {
      kind: "cancelled",
      message:
        "The Google sign-in window was closed before finishing. Click Sign in with Google when ready.",
    });

    assert.deepEqual(classifyGoogleAuthError({ code: "auth/popup-blocked" }), {
      kind: "popup-blocked",
      message:
        "Your browser blocked the Google sign-in window. Allow popups and try again, or continue with full-page sign-in.",
    });

    assert.deepEqual(
      classifyGoogleAuthError({ code: "auth/operation-not-supported-in-this-environment" }),
      {
        kind: "popup-blocked",
        message:
          "Your browser blocked the Google sign-in window. Allow popups and try again, or continue with full-page sign-in.",
      },
    );

    assert.deepEqual(classifyGoogleAuthError({ code: "auth/unauthorized-domain" }), {
      kind: "error",
      message:
        "This domain is not authorized for sign-in yet. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.",
    });

    assert.deepEqual(classifyGoogleAuthError({ code: "auth/operation-not-allowed" }), {
      kind: "error",
      message:
        "Google sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Google).",
    });

    assert.deepEqual(classifyGoogleAuthError({ code: "auth/network-request-failed" }), {
      kind: "error",
      message:
        "Network error while contacting Google sign-in. Check your connection and try again.",
    });

    assert.deepEqual(classifyGoogleAuthError(new Error("Custom failure")), {
      kind: "error",
      message: "Custom failure",
    });

    assert.deepEqual(classifyGoogleAuthError("unexpected-string"), {
      kind: "error",
      message: "Could not complete Google sign-in.",
    });
  });

  await t.test("createGoogleProvider configures google.com with prompt=select_account", () => {
    const provider = createGoogleProvider();
    assert.equal(provider.providerId, "google.com");
    assert.deepEqual(provider.getCustomParameters(), { prompt: "select_account" });
  });

  await t.test("isEmbeddedWebViewUserAgent detects embedded app webviews and allows standard browsers", () => {
    const embeddedUserAgents = [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 [FBAN/FBIOS;FBAV/458.0.0.40.107]",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.6312.80 Mobile Safari/537.36 [FBAV/458.0]",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 326.0.0.15.90",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Safari/604.1 Line/14.4.0",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Slack/4.37.98 Chrome/122.0.6261.156 Electron/29.2.0 Safari/537.36",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.80 Mobile Safari/537.36 MicroMessenger/8.0.48",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A.240305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.6312.80 Mobile Safari/537.36",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.6312.80 Mobile WebView",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219",
    ];

    for (const ua of embeddedUserAgents) {
      assert.equal(isEmbeddedWebViewUserAgent(ua), true, `Expected embedded webview for UA: ${ua}`);
    }

    const standardUserAgents = [
      "",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:125.0) Gecko/20100101 Firefox/125.0",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36",
    ];

    for (const ua of standardUserAgents) {
      assert.equal(isEmbeddedWebViewUserAgent(ua), false, `Expected standard browser for UA: ${ua}`);
    }
  });

  await t.test("signInWithEmulatorGoogleCredential rejects when isEmulatorMode is false", async () => {
    const fakeAuth = {} as Auth;
    await assert.rejects(
      () => signInWithEmulatorGoogleCredential(fakeAuth, false, "owner@boxwise.test"),
      /Local Emulator Mode/,
    );
  });
});
