import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sha256Hex } from "../functions/src/errors";
import { resolveFuzzyWinner } from "../functions/src/services/inventory";

describe("D2 token hashing & D6 fuzzy winner resolution", () => {
  it("computes deterministic 64-char lowercase SHA-256 hex digests", () => {
    const digestA = sha256Hex("bxw_live_example_token");
    const digestB = sha256Hex("bxw_live_example_token");
    const digestC = sha256Hex("bxw_live_other_token");
    assert.equal(digestA, digestB);
    assert.notEqual(digestA, digestC);
    assert.match(digestA, /^[0-9a-f]{64}$/);
  });

  it("returns none when no item in the box matches", () => {
    const res = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "Extension cord" },
        { id: "itm_2", name: "Flashlight" },
      ],
      "camping stove",
    );
    assert.equal(res.kind, "none");
  });

  it("returns single winner for unique match or exact threshold winner", () => {
    const single = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "Coleman camping stove" },
        { id: "itm_2", name: "Extension cord" },
      ],
      "campng stove",
    );
    assert.equal(single.kind, "winner");
    if (single.kind === "winner") {
      assert.equal(single.match.item.id, "itm_1");
    }

    const exact = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "HDMI cable" },
        { id: "itm_2", name: "HDMI cabl" },
      ],
      "HDMI cable",
    );
    assert.equal(exact.kind, "winner");
    if (exact.kind === "winner") {
      assert.equal(exact.match.item.id, "itm_1");
    }
  });

  it("returns winner when top match leads runner-up by >= 0.15 margin", () => {
    const res = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "Camp stove" },
        { id: "itm_2", name: "Encampment" },
      ],
      "camp",
    );
    assert.equal(res.kind, "winner");
    if (res.kind === "winner") {
      assert.equal(res.match.item.id, "itm_1");
    }
  });

  it("returns ambiguous for tied or near-tied candidates", () => {
    const tied = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "HDMI cable 6ft" },
        { id: "itm_2", name: "HDMI cable 10ft" },
      ],
      "hdmi cable",
    );
    assert.equal(tied.kind, "ambiguous");
    if (tied.kind === "ambiguous") {
      assert.equal(tied.candidates.length, 2);
    }

    const nearTie = resolveFuzzyWinner(
      [
        { id: "itm_1", name: "Camping stove" },
        { id: "itm_2", name: "Camping stove fuel" },
      ],
      "campng stove",
    );
    assert.equal(nearTie.kind, "ambiguous");
    if (nearTie.kind === "ambiguous") {
      assert.equal(nearTie.candidates.length, 2);
    }
  });
});
