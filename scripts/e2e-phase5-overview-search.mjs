import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOSTING_ORIGIN = "http://127.0.0.1:5050";
const AUTH_EMULATOR_ORIGIN = "http://127.0.0.1:9099";
const PROJECT_ID = "demo-boxwise";
const TEST_EMAIL = "owner@boxwise.test";
const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, { timeoutMs = 20000, intervalMs = 150, label = "condition" } = {}) {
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "boxwise-chrome-phase5-"));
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
      const match = stderrText.match(
        /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/,
      );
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
    this.recordedRequests = [];
    this.recordingNetwork = false;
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
      } else if (msg.method === "Network.requestWillBeSent" && this.recordingNetwork) {
        const url = msg.params?.request?.url || "";
        this.recordedRequests.push(url);
      }
    });

    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Network.enable");
  }

  startRecordingNetwork() {
    this.recordedRequests = [];
    this.recordingNetwork = true;
  }

  stopRecordingNetwork() {
    this.recordingNetwork = false;
    return [...this.recordedRequests];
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

  async close() {
    this.ws.close();
  }
}

async function waitForSelector(cdp, selector, label) {
  return waitFor(
    () => cdp.evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`),
    { timeoutMs: 20000, intervalMs: 120, label: label || `selector ${selector}` },
  );
}

async function clickTestId(cdp, testId) {
  await waitFor(
    () =>
      cdp.evaluate(`(() => {
        const el = document.querySelector('[data-testid="${testId}"]');
        if (!el) return false;
        return !el.disabled && el.getAttribute('aria-disabled') !== 'true';
      })()`),
    { timeoutMs: 20000, intervalMs: 120, label: `enabled [data-testid="${testId}"]` },
  );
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

async function fetchEmulatorOobLink(email) {
  return waitFor(
    async () => {
      const res = await fetch(
        `${AUTH_EMULATOR_ORIGIN}/emulator/v1/projects/${PROJECT_ID}/oobCodes`,
      );
      if (!res.ok) return null;
      const data = await res.json();
      const codes = (data.oobCodes || []).filter(
        (c) => c.email === email && c.requestType === "EMAIL_SIGNIN",
      );
      return codes.length > 0 ? codes[codes.length - 1].oobLink : null;
    },
    { timeoutMs: 15000, intervalMs: 200, label: "Auth Emulator oobCode link" },
  );
}

async function signInAndMintJarvisKey(cdp) {
  await cdp.navigate(`${HOSTING_ORIGIN}/`);
  await waitFor(
    () => cdp.evaluate(`window.location.pathname === "/sign-in"`),
    { label: "redirect to /sign-in" },
  );
  await fillInputTestId(cdp, "sign-in-email-input", TEST_EMAIL);
  await clickTestId(cdp, "send-sign-in-link-btn");
  await waitForSelector(cdp, '[data-testid="check-your-email-state"]', "Check your email state");

  const oobLink = await fetchEmulatorOobLink(TEST_EMAIL);
  await cdp.navigate(oobLink);
  await waitFor(
    () =>
      cdp.evaluate(
        `window.location.pathname === "/" && Boolean(document.querySelector('[data-testid="screen-rooms"]'))`,
      ),
    { timeoutMs: 25000, label: "authenticated Rooms screen" },
  );

  await clickTestId(cdp, "open-agent-keys-btn");
  await fillInputTestId(cdp, "agent-key-name-input", "JARVIS");
  await clickTestId(cdp, "create-agent-key-btn");
  await waitForSelector(cdp, '[data-testid="agent-token-secret"]', "JARVIS token secret");
  const jarvisToken = await cdp.evaluate(
    `document.querySelector('[data-testid="agent-token-secret"]').textContent.trim()`,
  );
  assert.match(jarvisToken, /^bxw_live_[A-Za-z0-9_-]{43}$/);
  await clickTestId(cdp, "modal-close-btn");
  return jarvisToken;
}

async function apiJson(pathSuffix, { method = "GET", token, body } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${HOSTING_ORIGIN}${pathSuffix}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function getTileVisualStyle(cdp, serial) {
  return cdp.evaluate(`(() => {
    const wrapper = document.querySelector('[data-testid="overview-box-tile-${serial}"]');
    if (!wrapper) return null;
    const tile = wrapper.firstElementChild || wrapper;
    const cs = getComputedStyle(tile);
    return {
      backgroundColor: cs.backgroundColor,
      borderStyle: cs.borderStyle,
      text: wrapper.innerText,
    };
  })()`);
}

async function main() {
  console.log("Starting Boxwise Phase 5 Overview Density & Fuzzy Search E2E...");

  const chrome = await launchHeadlessChrome();
  const cdp = new CdpClient(chrome.pageWsUrl);
  try {
    await cdp.connect();

    // 1. Sign in via Auth Emulator and mint a JARVIS token
    const jarvisToken = await signInAndMintJarvisKey(cdp);
    console.log("[1] Signed in via Auth Emulator and minted JARVIS token");

    // 2. Seed 3 rooms & 5 boxes spanning all 4 Warm Workshop item-count density tiers (23 items total)
    const garageRes = await apiJson("/api/v1/rooms", {
      method: "POST",
      token: jarvisToken,
      body: { name: "Garage" },
    });
    assert.equal(garageRes.status, 201);
    const garageId = garageRes.json.room.id;

    const basementRes = await apiJson("/api/v1/rooms", {
      method: "POST",
      token: jarvisToken,
      body: { name: "Basement" },
    });
    assert.equal(basementRes.status, 201);
    const basementId = basementRes.json.room.id;

    const closetRes = await apiJson("/api/v1/rooms", {
      method: "POST",
      token: jarvisToken,
      body: { name: "Hall Closet" },
    });
    assert.equal(closetRes.status, 201);
    const closetId = closetRes.json.room.id;

    for (const [roomId, serialNumber, label] of [
      [garageId, 1, "Empty bin"],
      [garageId, 2, "Light bin"],
      [garageId, 3, "Outdoor gear"],
      [basementId, 5, "Electronics & dense"],
      [basementId, 8, null],
    ]) {
      const boxRes = await apiJson("/api/v1/boxes", {
        method: "POST",
        token: jarvisToken,
        body: { roomId, serialNumber, ...(label ? { label } : {}) },
      });
      assert.equal(boxRes.status, 201);
    }

    // Box #2 -> 3 items (Tier 1: 1-4)
    const addBox2 = await apiJson("/api/v1/boxes/by-serial/2/items", {
      method: "POST",
      token: jarvisToken,
      body: { names: ["Hammer", "Measuring tape", "Work gloves"] },
    });
    assert.equal(addBox2.status, 201);

    // Box #3 -> 7 items (Tier 2: 5-11)
    const addBox3 = await apiJson("/api/v1/boxes/by-serial/3/items", {
      method: "POST",
      token: jarvisToken,
      body: {
        names: [
          "Coleman camping stove",
          "Diwali string lights",
          "Lantern",
          "Tarpaulin",
          "Bungee cords",
          "Sleeping pad",
          "Camp mug",
        ],
      },
    });
    assert.equal(addBox3.status, 201);
    const stoveItemId = addBox3.json.items.find(
      (it) => it.name === "Coleman camping stove",
    )?.id;
    assert.ok(stoveItemId, "Expected Coleman camping stove itemId");

    // Box #5 -> 13 items (Tier 3: 12+)
    const addBox5 = await apiJson("/api/v1/boxes/by-serial/5/items", {
      method: "POST",
      token: jarvisToken,
      body: {
        names: [
          "HDMI cable 6ft",
          "USB-C charger",
          "Ethernet switch",
          "Power strip",
          "AA batteries",
          "AAA batteries",
          "Extension cord",
          "DisplayPort cable",
          "Router spare",
          "Label roll",
          "Multimeter",
          "Soldering iron",
          "Heat shrink tubing",
        ],
      },
    });
    assert.equal(addBox5.status, 201);
    console.log("[2] Seeded 3 rooms, 5 boxes, and 23 items covering density tiers 0, 1, 2, 3");

    // 3. Navigate to /overview and verify summary bar, Bento room cards, honest counts, and 4 density tiers
    await clickTestId(cdp, "nav-overview");
    await waitForSelector(cdp, '[data-testid="overview-bento-grid"]', "Overview Bento grid");

    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const itemsStat = document.querySelector('[data-testid="overview-stat-items"]');
          return itemsStat && itemsStat.innerText.trim() === "23";
        })()`),
      { label: "Overview live totals (23 items)" },
    );

    const stats = await cdp.evaluate(`({
      rooms: document.querySelector('[data-testid="overview-stat-rooms"]')?.innerText.trim(),
      boxes: document.querySelector('[data-testid="overview-stat-boxes"]')?.innerText.trim(),
      items: document.querySelector('[data-testid="overview-stat-items"]')?.innerText.trim(),
      emptyBoxes: document.querySelector('[data-testid="overview-stat-empty-boxes"]')?.innerText.trim(),
      bodyText: document.body.innerText,
    })`);
    assert.equal(stats.rooms, "3");
    assert.equal(stats.boxes, "5");
    assert.equal(stats.items, "23");
    assert.equal(stats.emptyBoxes, "2");
    assert.equal(
      /\d+\s*%/.test(stats.bodyText),
      false,
      "Overview must never render fake '% full' percentages",
    );

    // Proportional room share bars (Garage 3/5 = 60%, Basement 2/5 = 40%, Hall Closet 0/5 = 0%)
    const allocWidths = await cdp.evaluate(`({
      garage: document.querySelector('[data-testid="overview-room-alloc-${garageId}"]')?.style.width,
      basement: document.querySelector('[data-testid="overview-room-alloc-${basementId}"]')?.style.width,
      closet: document.querySelector('[data-testid="overview-room-alloc-${closetId}"]')?.style.width,
    })`);
    assert.equal(allocWidths.garage, "60%");
    assert.equal(allocWidths.basement, "40%");
    assert.equal(allocWidths.closet, "0%");

    // Verify Light mode Warm Workshop density tiers
    await clickTestId(cdp, "theme-toggle-light");
    await waitFor(
      () => cdp.evaluate(`document.documentElement.getAttribute("data-theme") === "light"`),
      { label: "light mode on overview" },
    );

    const t1 = await getTileVisualStyle(cdp, 1);
    const t2 = await getTileVisualStyle(cdp, 2);
    const t3 = await getTileVisualStyle(cdp, 3);
    const t5 = await getTileVisualStyle(cdp, 5);
    const t8 = await getTileVisualStyle(cdp, 8);

    assert.equal(t1.borderStyle, "dashed");
    assert.equal(t1.backgroundColor, "rgb(239, 234, 224)");
    assert.ok(t1.text.includes("#1") && t1.text.includes("0 items"));

    assert.equal(t2.borderStyle, "solid");
    assert.equal(t2.backgroundColor, "rgb(253, 241, 226)");
    assert.ok(t2.text.includes("#2") && t2.text.includes("3 items"));

    assert.equal(t3.borderStyle, "solid");
    assert.equal(t3.backgroundColor, "rgb(248, 213, 174)");
    assert.ok(t3.text.includes("#3") && t3.text.includes("7 items"));

    assert.equal(t5.borderStyle, "solid");
    assert.equal(t5.backgroundColor, "rgb(217, 119, 36)");
    assert.ok(t5.text.includes("#5") && t5.text.includes("13 items"));

    assert.equal(t8.borderStyle, "dashed");
    assert.ok(t8.text.includes("#8") && t8.text.includes("0 items"));

    // Verify Dark mode density styling too
    await clickTestId(cdp, "theme-toggle-dark");
    await waitFor(
      () => cdp.evaluate(`document.documentElement.getAttribute("data-theme") === "dark"`),
      { label: "dark mode on overview" },
    );
    const darkT2 = await getTileVisualStyle(cdp, 2);
    const darkT3 = await getTileVisualStyle(cdp, 3);
    const darkT5 = await getTileVisualStyle(cdp, 5);
    assert.equal(darkT2.backgroundColor, "rgb(42, 33, 27)");
    assert.equal(darkT3.backgroundColor, "rgb(74, 48, 25)");
    assert.equal(darkT5.backgroundColor, "rgb(217, 119, 36)");

    await clickTestId(cdp, "theme-toggle-light");
    console.log("[3] Verified Overview summary bar, Bento room share bars, honest counts, and all 4 density tiers");

    // 4. Tap Box #3 tile -> /boxes/3, then return and tap Garage header -> /rooms/<garageId>
    await clickTestId(cdp, "overview-box-tile-3");
    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/boxes/3" && Boolean(document.querySelector('[data-testid="screen-box-detail"]'))`,
        ),
      { label: "navigate from Overview tile #3 to Box View" },
    );

    await clickTestId(cdp, "nav-overview");
    await waitForSelector(cdp, `[data-testid="overview-room-header-${garageId}"]`, "Garage header");
    await clickTestId(cdp, `overview-room-header-${garageId}`);
    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/rooms/${garageId}" && Boolean(document.querySelector('[data-testid="screen-room-detail"]'))`,
        ),
      { label: "navigate from Overview room header to Room View" },
    );
    console.log("[4] Verified Overview tile -> /boxes/3 and room header -> /rooms/:roomId navigation");

    // 5. Navigate to /search and verify zero extra Firestore/API reads during fuzzy search queries
    await clickTestId(cdp, "nav-search");
    await waitForSelector(cdp, '[data-testid="search-input"]', "Search input");
    await waitForSelector(cdp, '[data-testid="search-idle"]', "Search idle prompt");
    await sleep(300);

    cdp.startRecordingNetwork();

    await fillInputTestId(cdp, "search-input", "stove campng");
    await waitForSelector(cdp, `[data-testid="search-result-${stoveItemId}"]`, "stove fuzzy hit");
    const stoveResultText = await cdp.evaluate(
      `document.querySelector('[data-testid="search-result-${stoveItemId}"]').innerText`,
    );
    assert.ok(stoveResultText.includes("Coleman camping stove"));
    assert.ok(stoveResultText.includes("Box #3"));
    assert.ok(stoveResultText.includes("Garage"));

    await fillInputTestId(cdp, "search-input", "lights diwli");
    await waitFor(
      () => cdp.evaluate(`document.body.innerText.includes("Diwali string lights")`),
      { label: "Diwali lights typo/order hit" },
    );

    await fillInputTestId(cdp, "search-input", "charg");
    await waitFor(
      () =>
        cdp.evaluate(
          `document.body.innerText.includes("USB-C charger") && document.body.innerText.includes("Box #5") && document.body.innerText.includes("Basement")`,
        ),
      { label: "partial word charger hit" },
    );

    await fillInputTestId(cdp, "search-input", "zzzznomatch");
    await waitForSelector(cdp, '[data-testid="search-no-results"]', "no results state");

    const requestsDuringSearch = cdp.stopRecordingNetwork();
    const firestoreRequests = requestsDuringSearch.filter(
      (url) => url.includes("127.0.0.1:8080") || url.includes("firestore"),
    );
    const searchApiRequests = requestsDuringSearch.filter((url) =>
      url.includes("/api/v1/items/search"),
    );
    assert.deepEqual(
      firestoreRequests,
      [],
      `Expected 0 Firestore reads during search, saw: ${firestoreRequests.join(", ")}`,
    );
    assert.deepEqual(
      searchApiRequests,
      [],
      `Expected 0 /api/v1/items/search calls during client search, saw: ${searchApiRequests.join(", ")}`,
    );
    console.log("[5] Verified instant fuzzy search (word order, typos, partial words, empty hit) with 0 extra Firestore/API reads");

    // 6. Search Move shortcut: move "Coleman camping stove" from Box #3 -> Box #5, verify live update + tap through
    await fillInputTestId(cdp, "search-input", "stove campng");
    await waitForSelector(cdp, `[data-testid="search-result-move-${stoveItemId}"]`, "Move shortcut");
    await clickTestId(cdp, `search-result-move-${stoveItemId}`);
    await waitForSelector(cdp, '[data-testid="move-dest-box-5"]', "Move modal destination Box #5");
    await clickTestId(cdp, "move-dest-box-5");

    await waitForSelector(cdp, '[data-testid="search-move-success"]', "Move success banner");
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const row = document.querySelector('[data-testid="search-result-${stoveItemId}"]');
          return row && row.innerText.includes("Box #5") && row.innerText.includes("Basement");
        })()`),
      { label: "live onSnapshot update of search hit to Box #5 (Basement)" },
    );

    const box5After = await apiJson("/api/v1/boxes/by-serial/5/items", { token: jarvisToken });
    assert.equal(box5After.status, 200);
    assert.ok(
      box5After.json.items.some((it) => it.name === "Coleman camping stove"),
      "Expected Coleman camping stove persisted in Box #5",
    );

    await clickTestId(cdp, `search-result-open-${stoveItemId}`);
    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/boxes/5" && Boolean(document.querySelector('[data-testid="screen-box-detail"]')) && document.body.innerText.includes("Coleman camping stove")`,
        ),
      { label: "tap through search result to Box #5" },
    );
    console.log("[6] Verified Search Move shortcut (#3 -> #5), live result update, and tap-through to /boxes/5");

    assert.deepEqual(cdp.errors, [], `Unexpected browser errors: ${cdp.errors.join(" | ")}`);
    console.log("\nALL PHASE 5 OVERVIEW & SEARCH E2E ASSERTIONS PASSED!");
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
  console.error("PHASE 5 OVERVIEW & SEARCH E2E FAILED:", err);
  process.exit(1);
});
