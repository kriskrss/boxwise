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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "boxwise-chrome-phase4-"));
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

async function pressEnterKey(cdp) {
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
    text: "\r",
  });
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  });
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

  // Mint a JARVIS agent token via Agent Keys modal for concurrent API calls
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

async function main() {
  console.log("Starting Boxwise Phase 4 CRUD, Move Round-Trip & Live Snapshot E2E...");

  const chrome = await launchHeadlessChrome();
  const cdp = new CdpClient(chrome.pageWsUrl);
  try {
    await cdp.connect();

    // 1 & 2. Sign in and mint JARVIS agent token
    const jarvisToken = await signInAndMintJarvisKey(cdp);
    console.log("[1] Signed in via Auth Emulator and minted JARVIS token");

    // 3. Rooms List CRUD: create Garage, Basement; duplicate conflict; create/rename/delete Temp Attic
    await fillInputTestId(cdp, "add-room-input", "Garage");
    await clickTestId(cdp, "add-room-btn");
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const input = document.querySelector('[data-testid="add-room-input"]');
          const cards = Array.from(document.querySelectorAll('[data-testid^="room-card-"]'));
          return input?.value === "" && cards.some((c) => c.innerText.includes("Garage"));
        })()`),
      { label: "Garage room created live" },
    );

    await fillInputTestId(cdp, "add-room-input", "Basement");
    await clickTestId(cdp, "add-room-btn");
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const input = document.querySelector('[data-testid="add-room-input"]');
          const cards = Array.from(document.querySelectorAll('[data-testid^="room-card-"]'));
          return input?.value === "" && cards.some((c) => c.innerText.includes("Basement"));
        })()`),
      { label: "Basement room created live" },
    );

    // Case-insensitive duplicate room conflict
    await fillInputTestId(cdp, "add-room-input", "  garage  ");
    await clickTestId(cdp, "add-room-btn");
    await waitForSelector(cdp, '[data-testid="add-room-error"]', "room name conflict error");
    const dupRoomMsg = await cdp.evaluate(
      `document.querySelector('[data-testid="add-room-error"]').textContent`,
    );
    assert.match(dupRoomMsg, /already exists/i);

    // Create Temp Attic -> rename to Loft -> delete empty Loft
    await fillInputTestId(cdp, "add-room-input", "Temp Attic");
    await clickTestId(cdp, "add-room-btn");
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const input = document.querySelector('[data-testid="add-room-input"]');
          const cards = Array.from(document.querySelectorAll('[data-testid^="room-card-"]'));
          return input?.value === "" && cards.some((c) => c.innerText.includes("Temp Attic"));
        })()`),
      { label: "Temp Attic created" },
    );

    const roomsListRes = await fetch(`${HOSTING_ORIGIN}/api/v1/rooms`, {
      headers: { Authorization: `Bearer ${jarvisToken}` },
    });
    assert.equal(roomsListRes.status, 200);
    const roomsData = await roomsListRes.json();
    const garageId = roomsData.rooms.find((r) => r.name === "Garage")?.id;
    const basementId = roomsData.rooms.find((r) => r.name === "Basement")?.id;
    const tempAtticId = roomsData.rooms.find((r) => r.name === "Temp Attic")?.id;
    assert.ok(garageId && basementId && tempAtticId, "Expected all 3 rooms in API");

    await clickTestId(cdp, `room-rename-btn-${tempAtticId}`);
    await fillInputTestId(cdp, `room-rename-input-${tempAtticId}`, "Loft");
    await clickTestId(cdp, `room-rename-save-${tempAtticId}`);
    await waitFor(
      () => cdp.evaluate(`document.body.innerText.includes("Loft") && !document.body.innerText.includes("Temp Attic")`),
      { label: "renamed Temp Attic to Loft" },
    );

    await clickTestId(cdp, `room-delete-btn-${tempAtticId}`);
    await clickTestId(cdp, `room-delete-confirm-${tempAtticId}`);
    await waitFor(
      () => cdp.evaluate(`!document.querySelector('[data-testid="room-card-${tempAtticId}"]')`),
      { label: "deleted empty Loft room" },
    );
    console.log("[2] Verified Rooms List CRUD + case-insensitive duplicate guard + empty delete");

    // 4. Room View CRUD: open Garage, add auto box #1, explicit #3, conflict #3, add & delete #7
    await clickTestId(cdp, `open-room-${garageId}`);
    await waitForSelector(cdp, '[data-testid="screen-room-detail"]', "Garage Room View");

    await fillInputTestId(cdp, "add-box-label-input", "Tools");
    await clickTestId(cdp, "add-box-btn");
    await waitFor(
      () =>
        cdp.evaluate(
          `Boolean(document.querySelector('[data-testid="room-box-card-1"]')) && document.querySelector('[data-testid="add-box-label-input"]')?.value === ""`,
        ),
      { label: "auto-assigned Box #1" },
    );

    await fillInputTestId(cdp, "add-box-label-input", "Outdoor gear");
    await fillInputTestId(cdp, "add-box-serial-input", "3");
    await clickTestId(cdp, "add-box-btn");
    await waitFor(
      () =>
        cdp.evaluate(
          `Boolean(document.querySelector('[data-testid="room-box-card-3"]')) && document.querySelector('[data-testid="add-box-serial-input"]')?.value === ""`,
        ),
      { label: "explicit Box #3" },
    );

    // Explicit serial conflict on #3
    await fillInputTestId(cdp, "add-box-serial-input", "3");
    await clickTestId(cdp, "add-box-btn");
    await waitForSelector(cdp, '[data-testid="add-box-error"]', "serial conflict error");
    const conflictText = await cdp.evaluate(
      `document.querySelector('[data-testid="add-box-error"]').textContent`,
    );
    assert.match(conflictText, /#3 already exists/i);

    // Add & delete empty Box #7
    await fillInputTestId(cdp, "add-box-serial-input", "7");
    await clickTestId(cdp, "add-box-btn");
    await waitForSelector(cdp, '[data-testid="room-box-card-7"]', "empty Box #7");
    await clickTestId(cdp, "delete-box-btn-7");
    await clickTestId(cdp, "delete-box-confirm-7");
    await waitFor(
      () => cdp.evaluate(`!document.querySelector('[data-testid="room-box-card-7"]')`),
      { label: "empty Box #7 deleted" },
    );

    // Return to / and verify non-empty Garage delete guard
    await clickTestId(cdp, "breadcrumb-rooms");
    await waitForSelector(cdp, '[data-testid="screen-rooms"]', "Rooms List");
    await clickTestId(cdp, `room-delete-btn-${garageId}`);
    await waitForSelector(cdp, `[data-testid="room-delete-guard-${garageId}"]`, "non-empty room guard");
    const roomGuardText = await cdp.evaluate(
      `document.querySelector('[data-testid="room-delete-guard-${garageId}"]').textContent`,
    );
    assert.match(roomGuardText, /holds 2 boxes/i);

    // Open Basement and add Box #5
    await clickTestId(cdp, `open-room-${basementId}`);
    await waitForSelector(cdp, '[data-testid="screen-room-detail"]', "Basement Room View");
    await fillInputTestId(cdp, "add-box-label-input", "Camping");
    await fillInputTestId(cdp, "add-box-serial-input", "5");
    await clickTestId(cdp, "add-box-btn");
    await waitForSelector(cdp, '[data-testid="room-box-card-5"]', "Box #5 in Basement");
    console.log("[3] Verified Room View box creation (#1 auto, #3/#5 explicit, conflict, empty delete, room non-empty guard)");

    // 5. Box View: Enter-to-add rapid entry keeping focus, remove item, relabel, re-number + conflict, room reassign
    await cdp.navigate(`${HOSTING_ORIGIN}/boxes/3`);
    await waitForSelector(cdp, '[data-testid="add-item-input"]', "Box #3 View");

    // Focus input once, insert text, press Enter -> verify item added AND focus kept
    await cdp.evaluate(`document.querySelector('[data-testid="add-item-input"]').focus()`);
    await cdp.send("Input.insertText", { text: "Coleman camping stove" });
    await pressEnterKey(cdp);

    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const input = document.querySelector('[data-testid="add-item-input"]');
          const rows = Array.from(document.querySelectorAll('[data-testid^="box-item-row-"]'));
          return input?.value === "" && rows.some((r) => r.innerText.includes("Coleman camping stove"));
        })()`),
      { label: "Coleman camping stove added via Enter" },
    );
    const focusedAfterFirst = await cdp.evaluate(
      `document.activeElement === document.querySelector('[data-testid="add-item-input"]')`,
    );
    assert.equal(focusedAfterFirst, true, "Expected add-item-input to retain focus after first Enter");

    // Type second item WITHOUT calling .focus() again, press Enter -> proves rapid continuous cataloging
    await cdp.send("Input.insertText", { text: "Extension cord" });
    await pressEnterKey(cdp);
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const input = document.querySelector('[data-testid="add-item-input"]');
          const rows = Array.from(document.querySelectorAll('[data-testid^="box-item-row-"]'));
          return input?.value === "" && rows.some((r) => r.innerText.includes("Extension cord"));
        })()`),
      { label: "Extension cord added via Enter without re-focusing" },
    );
    const focusedAfterSecond = await cdp.evaluate(
      `document.activeElement === document.querySelector('[data-testid="add-item-input"]')`,
    );
    assert.equal(focusedAfterSecond, true, "Expected add-item-input to retain focus after second Enter");

    // Add Temp item and remove it
    await cdp.send("Input.insertText", { text: "Temp item" });
    await pressEnterKey(cdp);
    await waitFor(
      () =>
        cdp.evaluate(`(() => {
          const rows = Array.from(document.querySelectorAll('[data-testid^="box-item-row-"]'));
          return rows.some((r) => r.innerText.includes("Temp item"));
        })()`),
      { label: "Temp item added" },
    );
    const box3DetailBeforeRemove = await (
      await fetch(`${HOSTING_ORIGIN}/api/v1/boxes/by-serial/3`, {
        headers: { Authorization: `Bearer ${jarvisToken}` },
      })
    ).json();
    const tempItemId = box3DetailBeforeRemove.items.find((i) => i.name === "Temp item")?.id;
    const stoveItemId = box3DetailBeforeRemove.items.find((i) => i.name === "Coleman camping stove")?.id;
    assert.ok(tempItemId && stoveItemId, "Expected Temp item and Coleman camping stove IDs");

    await clickTestId(cdp, `remove-item-btn-${tempItemId}`);
    await waitFor(
      () => cdp.evaluate(`!document.body.innerText.includes("Temp item")`),
      { label: "Temp item removed" },
    );

    // Rename box label
    await clickTestId(cdp, "edit-box-label-btn");
    await fillInputTestId(cdp, "box-label-input", "Garage Outdoor");
    await clickTestId(cdp, "save-box-label-btn");
    await waitFor(
      () => cdp.evaluate(`document.querySelector('[data-testid="box-label-display"]').textContent.includes("Garage Outdoor")`),
      { label: "updated box label" },
    );

    // Re-number conflict (#5) -> re-number to #13 -> back to #3
    await clickTestId(cdp, "renumber-box-btn");
    await fillInputTestId(cdp, "renumber-box-input", "5");
    await clickTestId(cdp, "renumber-box-save-btn");
    await waitForSelector(cdp, '[data-testid="renumber-box-error"]', "re-number serial conflict");
    const renumConflict = await cdp.evaluate(
      `document.querySelector('[data-testid="renumber-box-error"]').textContent`,
    );
    assert.match(renumConflict, /#5 already exists/i);

    await fillInputTestId(cdp, "renumber-box-input", "13");
    await clickTestId(cdp, "renumber-box-save-btn");
    await waitFor(
      () =>
        cdp.evaluate(
          `window.location.pathname === "/boxes/13" && document.body.innerText.includes("Coleman camping stove")`,
        ),
      { label: "re-numbered Box #3 -> #13 keeping items" },
    );

    await clickTestId(cdp, "renumber-box-btn");
    await fillInputTestId(cdp, "renumber-box-input", "3");
    await clickTestId(cdp, "renumber-box-save-btn");
    await waitFor(
      () => cdp.evaluate(`window.location.pathname === "/boxes/3"`),
      { label: "re-numbered Box #13 -> #3" },
    );

    // Reassign Box #3 to Basement via room pill, then back to Garage
    await clickTestId(cdp, "box-room-pill");
    await clickTestId(cdp, `reassign-room-option-${basementId}`);
    await waitFor(
      () => cdp.evaluate(`document.querySelector('[data-testid="box-room-pill"]').textContent.includes("Basement")`),
      { label: "reassigned Box #3 to Basement" },
    );
    await clickTestId(cdp, "box-room-pill");
    await clickTestId(cdp, `reassign-room-option-${garageId}`);
    await waitFor(
      () => cdp.evaluate(`document.querySelector('[data-testid="box-room-pill"]').textContent.includes("Garage")`),
      { label: "reassigned Box #3 back to Garage" },
    );

    // Verify non-empty box delete guard in Room View
    await clickTestId(cdp, "breadcrumb-room");
    await waitForSelector(cdp, '[data-testid="room-box-card-3"]', "Garage Room View with Box #3");
    await clickTestId(cdp, "delete-box-btn-3");
    await waitForSelector(cdp, '[data-testid="box-delete-guard-3"]', "non-empty box delete guard");
    const boxGuardText = await cdp.evaluate(
      `document.querySelector('[data-testid="box-delete-guard-3"]').textContent`,
    );
    assert.match(boxGuardText, /holds 2 items/i);
    console.log("[4] Verified Box View Enter-to-add focus retention, remove, relabel, re-number + conflict, room reassign, and box delete guard");

    // 6. UI 1-tap Move round-trip through Phase 2 API
    await clickTestId(cdp, "open-box-3");
    await waitForSelector(cdp, `[data-testid="move-item-btn-${stoveItemId}"]`, "Move button for stove");
    await clickTestId(cdp, `move-item-btn-${stoveItemId}`);
    await waitForSelector(cdp, '[data-testid="move-dest-box-5"]', "Move modal destination Box #5");
    const dest5Text = await cdp.evaluate(
      `document.querySelector('[data-testid="move-dest-box-5"]').innerText`,
    );
    assert.ok(dest5Text.includes("#5") && dest5Text.includes("Basement"), `Unexpected dest row: ${dest5Text}`);

    await clickTestId(cdp, "move-dest-box-5");
    await waitFor(
      () =>
        cdp.evaluate(
          `!document.querySelector('[data-testid="box-item-row-${stoveItemId}"]') && Boolean(document.querySelector('[data-testid="box-status-banner"]'))`,
        ),
      { label: "UI move removed stove from Box #3 and displayed confirmation" },
    );

    // Verify via Phase 2 API as JARVIS that stove is now in Box #5
    const box5ApiAfterUiMove = await (
      await fetch(`${HOSTING_ORIGIN}/api/v1/boxes/by-serial/5/items`, {
        headers: { Authorization: `Bearer ${jarvisToken}` },
      })
    ).json();
    assert.equal(box5ApiAfterUiMove.items.length, 1);
    assert.equal(box5ApiAfterUiMove.items[0].name, "Coleman camping stove");
    console.log("[5] Verified 1-tap UI Move round-tripped through POST /api/v1/items/move -> Box #5");

    // 7. Live onSnapshot reactivity when JARVIS moves item back via API while browser stays open on /boxes/3
    const jarvisMoveRes = await fetch(`${HOSTING_ORIGIN}/api/v1/items/move`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jarvisToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fromSerialNumber: 5,
        toSerialNumber: 3,
        itemQuery: "campng stove",
      }),
    });
    assert.equal(jarvisMoveRes.status, 200, "Expected JARVIS API move to succeed");

    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('[data-testid="box-item-row-${stoveItemId}"]'))`),
      { label: "live onSnapshot update after JARVIS API move" },
    );

    // Verify Rooms List counts reflect live totals (2 rooms, 3 boxes, 2 items)
    await clickTestId(cdp, "breadcrumb-rooms");
    await waitForSelector(cdp, '[data-testid="screen-rooms"]', "Rooms List live totals");
    const roomsPageText = await cdp.evaluate(`document.body.innerText`);
    assert.ok(roomsPageText.includes("2 rooms"), "Expected 2 rooms");
    assert.ok(roomsPageText.includes("3 boxes"), "Expected 3 boxes");
    assert.ok(roomsPageText.includes("2 items"), "Expected 2 items");
    console.log("[6] Verified JARVIS API move propagated live via onSnapshot to Box View and Rooms List");

    assert.deepEqual(cdp.errors, [], `Unexpected browser errors: ${cdp.errors.join(" | ")}`);
    console.log("\nALL PHASE 4 CRUD, UI MOVE & LIVE SNAPSHOT E2E ASSERTIONS PASSED!");
  } catch (err) {
    const diagUrl = await cdp.evaluate(`window.location.href`).catch(() => "unknown");
    const diagText = await cdp.evaluate(`document.body.innerText`).catch(() => "unknown");
    console.error("E2E DIAGNOSTIC URL:", diagUrl);
    console.error("E2E DIAGNOSTIC ERRORS:", cdp.errors);
    console.error("E2E DIAGNOSTIC TEXT:", diagText.slice(0, 900));
    throw err;
  } finally {
    await cdp.close().catch(() => {});
    await chrome.cleanup();
  }
}

main().catch((err) => {
  console.error("PHASE 4 E2E FAILED:", err);
  process.exit(1);
});
