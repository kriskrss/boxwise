import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOSTING_ORIGIN = "http://127.0.0.1:5050";
const TEST_EMAIL = "owner@boxwise.test";
const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, { timeoutMs = 20000, intervalMs = 200, label = "condition" } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(
    `Timed out waiting for ${label} after ${timeoutMs}ms${lastError ? `: ${lastError.message}` : ""}`,
  );
}

async function launchHeadlessChrome() {
  assert.ok(fs.existsSync(CHROME_BIN), `Chrome binary not found at ${CHROME_BIN}`);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "boxwise-chrome-e2e-"));
  const proc = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let stderrText = "";
  proc.stderr.on("data", (chunk) => {
    stderrText += chunk.toString("utf8");
  });

  const wsBrowserUrl = await waitFor(
    () => {
      const match = stderrText.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      return match ? match[1] : null;
    },
    { timeoutMs: 15000, intervalMs: 100, label: "Chrome DevTools endpoint" },
  );

  const debugOrigin = wsBrowserUrl.replace("ws://", "http://").split("/devtools/")[0];
  const pages = await waitFor(
    async () => {
      const res = await fetch(`${debugOrigin}/json/list`);
      const list = await res.json();
      return list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    },
    { timeoutMs: 10000, intervalMs: 100, label: "Chrome page target" },
  );

  const cleanup = async () => {
    proc.kill("SIGTERM");
    await sleep(300);
    if (!proc.killed) {
      proc.kill("SIGKILL");
    }
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };

  return { pageWsUrl: pages.webSocketDebuggerUrl, cleanup };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });

    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(`CDP error ${msg.error.code}: ${msg.error.message}`));
        } else {
          resolve(msg.result);
        }
      } else if (msg.method === "Runtime.exceptionThrown") {
        const desc =
          msg.params?.exceptionDetails?.exception?.description ||
          msg.params?.exceptionDetails?.text ||
          "Unknown runtime exception";
        this.errors.push(`Runtime exception: ${desc}`);
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
        this.errors.push(`Console error: ${text}`);
      }
    });

    await this.send("Page.enable");
    await this.send("Runtime.enable");
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Evaluation threw",
      );
    }
    return res.result?.value;
  }

  async navigate(url) {
    await this.send("Page.navigate", { url });
  }

  async reload() {
    await this.send("Page.reload");
  }

  async close() {
    this.ws.close();
  }
}

async function waitForSelector(cdp, selector, label) {
  return waitFor(
    () => cdp.evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`),
    { timeoutMs: 20000, intervalMs: 150, label: label || `selector ${selector}` },
  );
}

async function clickTestId(cdp, testId) {
  await waitForSelector(cdp, `[data-testid="${testId}"]`, `click [data-testid="${testId}"]`);
  const clicked = await cdp.evaluate(`(() => {
    const el = document.querySelector('[data-testid="${testId}"]');
    if (!el) return false;
    el.click();
    return true;
  })()`);
  assert.equal(clicked, true, `Failed to click [data-testid="${testId}"]`);
}

async function fillInputTestId(cdp, testId, value) {
  await waitForSelector(cdp, `[data-testid="${testId}"]`, `input [data-testid="${testId}"]`);
  const ok = await cdp.evaluate(`(() => {
    const el = document.querySelector('[data-testid="${testId}"]');
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert.equal(ok, true, `Failed to fill [data-testid="${testId}"]`);
}

async function verifySpaDeepLinks() {
  for (const route of ["/", "/sign-in", "/overview", "/search", "/rooms/test", "/boxes/3"]) {
    const res = await fetch(`${HOSTING_ORIGIN}${route}`);
    assert.equal(res.status, 200, `Expected HTTP 200 for SPA route ${route}, got ${res.status}`);
    const html = await res.text();
    assert.ok(html.includes("<div id=\"root\">"), `Expected Expo SPA root HTML on ${route}`);
  }
  console.log("[1] Verified HTTP 200 SPA deep-link rewrites across all routes");
}

async function main() {
  console.log("Starting Boxwise Google Auth, Theme & Agent Keys E2E verification...");

  await verifySpaDeepLinks();

  const chrome = await launchHeadlessChrome();
  const cdp = new CdpClient(chrome.pageWsUrl);
  try {
    await cdp.connect();

    // 2. Load / unauthenticated -> redirects to /sign-in; verify Google-only UI and stale /auth/callback redirect
    await cdp.navigate(`${HOSTING_ORIGIN}/`);
    await waitFor(
      () => cdp.evaluate(`window.location.pathname === "/sign-in"`),
      { label: "redirect to /sign-in" },
    );
    await waitForSelector(cdp, '[data-testid="google-sign-in-btn"]', "Sign in with Google button");
    const legacyEmailPresent = await cdp.evaluate(
      `Boolean(document.querySelector('[data-testid="sign-in-email-input"]')) || window.localStorage.getItem("boxwise.emailForSignIn") !== null`,
    );
    assert.equal(legacyEmailPresent, false, "Legacy email-link input and storage must be absent");

    await cdp.navigate(`${HOSTING_ORIGIN}/auth/callback`);
    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/sign-in" && Boolean(document.querySelector('[data-testid="google-sign-in-btn"]'))`,
        ),
      { label: "stale /auth/callback redirect to /sign-in" },
    );
    console.log("[2] Unauthenticated visitor redirected cleanly from / and stale /auth/callback to /sign-in");

    // 3. Theme toggle Light <-> Dark
    const initialTheme = await cdp.evaluate(`document.documentElement.getAttribute("data-theme")`);
    await clickTestId(cdp, "theme-toggle-dark");
    await waitFor(
      () => cdp.evaluate(`document.documentElement.getAttribute("data-theme") === "dark"`),
      { label: "dark theme attribute" },
    );
    const darkBg = await cdp.evaluate(`getComputedStyle(document.body).backgroundColor`);
    assert.equal(darkBg, "rgb(19, 22, 26)", `Expected Warm Workshop dark canvas #13161A, got ${darkBg}`);

    await clickTestId(cdp, "theme-toggle-light");
    await waitFor(
      () => cdp.evaluate(`document.documentElement.getAttribute("data-theme") === "light"`),
      { label: "light theme attribute" },
    );
    const lightBg = await cdp.evaluate(`getComputedStyle(document.body).backgroundColor`);
    assert.equal(lightBg, "rgb(246, 243, 236)", `Expected Warm Workshop light canvas #F6F3EC, got ${lightBg}`);
    console.log(`[3] Verified Light/Dark theme toggle (initial=${initialTheme}, #F6F3EC <-> #13161A)`);

    // 4. Simulate blocked popup (window.open = () => null) and verify popup-blocked recovery UI
    await cdp.evaluate(`(() => {
      window.__origOpen = window.open;
      window.open = () => null;
    })()`);
    await clickTestId(cdp, "google-sign-in-btn");
    await waitForSelector(cdp, '[data-testid="google-popup-blocked-state"]', "Popup blocked recovery state");
    await waitForSelector(cdp, '[data-testid="google-redirect-fallback-btn"]', "Full-page redirect fallback button");
    await waitForSelector(cdp, '[data-testid="google-retry-popup-btn"]', "Try popup again button");
    await cdp.evaluate(`(() => {
      if (window.__origOpen) {
        window.open = window.__origOpen;
        delete window.__origOpen;
      }
    })()`);
    console.log("[4] Verified popup-blocked fallback UI renders cleanly when window.open returns null");

    // 5. Complete offline Google sign-in via Auth Emulator credential -> space bootstrap -> /
    await clickTestId(cdp, "emulator-google-sign-in-btn");

    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/" && Boolean(document.querySelector('[data-testid="screen-rooms"]'))`,
        ),
      { timeoutMs: 25000, label: "authenticated Rooms landing after emulator Google sign-in & bootstrap" },
    );
    const roomsText = await cdp.evaluate(`document.body.innerText`);
    assert.ok(roomsText.includes(TEST_EMAIL), "Expected signed-in user email on Rooms screen");
    assert.ok(roomsText.includes("Space: Home"), "Expected bootstrapped 'Home' space");
    console.log("[5] Completed emulator Google credential sign-in -> space bootstrap -> landed on /");

    // 6. Navigate to /overview, /search, /rooms/demo, /boxes/3 and verify session persistence on reload
    await clickTestId(cdp, "nav-overview");
    await waitForSelector(cdp, '[data-testid="screen-overview"]', "Overview screen");
    await clickTestId(cdp, "nav-search");
    await waitForSelector(cdp, '[data-testid="screen-search"]', "Search screen");

    await cdp.navigate(`${HOSTING_ORIGIN}/rooms/demo`);
    await waitForSelector(cdp, '[data-testid="screen-room-detail"]', "Room detail placeholder");
    await cdp.navigate(`${HOSTING_ORIGIN}/boxes/3`);
    await waitForSelector(cdp, '[data-testid="screen-box-detail"]', "Box detail placeholder");

    await cdp.navigate(`${HOSTING_ORIGIN}/search`);
    await waitForSelector(cdp, '[data-testid="screen-search"]', "Search screen before reload");

    await cdp.reload();
    await waitForSelector(cdp, '[data-testid="screen-search"]', "persisted Search screen after reload");
    const postReloadPath = await cdp.evaluate(`window.location.pathname`);
    assert.equal(postReloadPath, "/search", "Expected session persistence to stay on /search after reload");
    console.log("[6] Verified navigation (/overview, /search, /rooms/demo, /boxes/3) and session persistence across reload");

    // 7. Agent Keys modal: list -> mint (shown once) -> close/reopen (secret gone) -> revoke -> 401 check
    await clickTestId(cdp, "open-agent-keys-btn");
    await waitForSelector(cdp, '[data-testid="agent-key-name-input"]', "Agent Keys modal");

    await fillInputTestId(cdp, "agent-key-name-input", "JARVIS");
    await clickTestId(cdp, "create-agent-key-btn");
    await waitForSelector(cdp, '[data-testid="agent-token-secret"]', "one-time agent token reveal");
    const mintedSecret = await cdp.evaluate(
      `document.querySelector('[data-testid="agent-token-secret"]').textContent.trim()`,
    );
    assert.match(mintedSecret, /^bxw_live_[A-Za-z0-9_-]{43}$/);

    // Verify minted token works before revocation
    const preRevokeRes = await fetch(`${HOSTING_ORIGIN}/api/v1/overview`, {
      headers: { Authorization: `Bearer ${mintedSecret}` },
    });
    assert.equal(preRevokeRes.status, 200, "Expected minted agent key to authorize /api/v1/overview");

    // Close and reopen modal: secret must NOT be displayed again, JARVIS metadata must be listed
    await clickTestId(cdp, "modal-close-btn");
    await sleep(200);
    await clickTestId(cdp, "open-agent-keys-btn");
    await waitForSelector(cdp, '[data-testid="agent-key-name-input"]', "reopened Agent Keys modal");
    await waitFor(
      () => cdp.evaluate(`document.body.innerText.includes("JARVIS")`),
      { label: "JARVIS token in list" },
    );
    const modalText = await cdp.evaluate(`document.body.innerText`);
    assert.ok(modalText.includes(mintedSecret.slice(0, 13)), "Expected token prefix in Agent Keys list");
    assert.ok(modalText.includes("Created "), "Expected created timestamp in Agent Keys list");
    assert.ok(modalText.includes("Last used: Never used"), "Expected last used metadata in Agent Keys list");
    const hasSecretOnReopen = await cdp.evaluate(
      `Boolean(document.querySelector('[data-testid="agent-token-secret"]')) || document.body.innerText.includes(${JSON.stringify(mintedSecret)})`,
    );
    assert.equal(hasSecretOnReopen, false, "Full secret must never be displayed after modal closes");

    // Revoke in 1 click
    const revokeTestId = await cdp.evaluate(`(() => {
      const btn = document.querySelector('[data-testid^="revoke-token-"]');
      return btn ? btn.getAttribute('data-testid') : null;
    })()`);
    assert.ok(revokeTestId, "Expected a Revoke button for active JARVIS key");
    await clickTestId(cdp, revokeTestId);

    await waitFor(
      () => cdp.evaluate(`!document.querySelector('[data-testid^="revoke-token-"]') && document.body.innerText.includes("Revoked")`),
      { label: "Revoked badge after 1-click revoke" },
    );

    const postRevokeRes = await fetch(`${HOSTING_ORIGIN}/api/v1/overview`, {
      headers: { Authorization: `Bearer ${mintedSecret}` },
    });
    assert.equal(postRevokeRes.status, 401, "Expected revoked agent key to return 401 UNAUTHORIZED");
    const postRevokeJson = await postRevokeRes.json();
    assert.equal(postRevokeJson.error.code, "UNAUTHORIZED");
    console.log("[7] Verified Agent Keys modal: mint once, secret hidden on reopen, 1-click revoke -> 401");

    await clickTestId(cdp, "modal-close-btn");

    // 8. Sign out & confirm reload stays on /sign-in
    await clickTestId(cdp, "sign-out-btn");
    await waitFor(
      () => cdp.evaluate(`window.location.pathname === "/sign-in"`),
      { label: "redirect to /sign-in after sign-out" },
    );
    await cdp.reload();
    await waitForSelector(cdp, '[data-testid="google-sign-in-btn"]', "sign-in screen after post-signout reload");
    console.log("[8] Verified Sign out clears session and reload stays on /sign-in");

    assert.deepEqual(cdp.errors, [], `Unexpected browser errors: ${cdp.errors.join(" | ")}`);
    console.log("\nALL PHASE 3 AUTH & AGENT KEYS E2E ASSERTIONS PASSED!");
  } catch (err) {
    const diagUrl = await cdp.evaluate(`window.location.href`).catch(() => "unknown");
    const diagText = await cdp.evaluate(`document.body.innerText`).catch(() => "unknown");
    console.error("E2E DIAGNOSTIC URL:", diagUrl);
    console.error("E2E DIAGNOSTIC ERRORS:", cdp.errors);
    console.error("E2E DIAGNOSTIC TEXT:", diagText.slice(0, 800));
    throw err;
  } finally {
    await cdp.close().catch(() => {});
    await chrome.cleanup();
  }
}

main().catch((err) => {
  console.error("PHASE 3 AUTH E2E FAILED:", err);
  process.exit(1);
});
