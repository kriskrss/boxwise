import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  damerauLevenshteinBounded,
  normalizeText,
  scoreItemMatch,
  searchItemsFuzzy,
} from "../shared/fuzzy";

const SAMPLE_ITEMS = [
  { id: "itm_1", name: "Coleman camping stove" },
  { id: "itm_2", name: "Diwali string lights" },
  { id: "itm_3", name: "Extension cord" },
  { id: "itm_4", name: "HDMI cable 6ft" },
  { id: "itm_5", name: "HDMI cable 10ft" },
  { id: "itm_6", name: "Flashlight" },
  { id: "itm_7", name: "USB C charger" },
  { id: "itm_8", name: "Décor garland" },
];

describe("D12 fuzzy item matcher", () => {
  it("passes worked example 1: 'stove campng' -> 'Coleman camping stove'", () => {
    const hits = searchItemsFuzzy(SAMPLE_ITEMS, "stove campng");
    assert.ok(hits.length >= 1);
    assert.equal(hits[0].item.name, "Coleman camping stove");
    assert.ok(hits[0].score >= 0.8);
  });

  it("passes worked example 2: 'lights diwli' -> 'Diwali string lights'", () => {
    const hits = searchItemsFuzzy(SAMPLE_ITEMS, "lights diwli");
    assert.ok(hits.length >= 1);
    assert.equal(hits[0].item.name, "Diwali string lights");
    assert.ok(hits[0].score >= 0.8);
  });

  it("matches partial words and prefixes", () => {
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "camp")[0]?.item.name, "Coleman camping stove");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "ext")[0]?.item.name, "Extension cord");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "diw")[0]?.item.name, "Diwali string lights");
  });

  it("handles 1-char typos (deletion, insertion, substitution)", () => {
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "campng")[0]?.item.name, "Coleman camping stove");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "diwli")[0]?.item.name, "Diwali string lights");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "stov")[0]?.item.name, "Coleman camping stove");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "cammping")[0]?.item.name, "Coleman camping stove");
  });

  it("handles 2-char typos for tokens >= 6 chars", () => {
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "extnsin")[0]?.item.name, "Extension cord");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "flshlght")[0]?.item.name, "Flashlight");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "extnsin cord")[0]?.item.name, "Extension cord");
  });

  it("treats adjacent transpositions as edit distance 1 (Damerau-Levenshtein)", () => {
    assert.equal(damerauLevenshteinBounded("ligths", "lights", 1), 1);
    assert.equal(damerauLevenshteinBounded("hmdi", "hdmi", 1), 1);
    assert.equal(damerauLevenshteinBounded("dhmi", "hdmi", 1), 1);

    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "ligths")[0]?.item.name, "Diwali string lights");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "hmdi cable 6ft")[0]?.item.name, "HDMI cable 6ft");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "hdni cable 6ft")[0]?.item.name, "HDMI cable 6ft");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "capm")[0]?.item.name, "Coleman camping stove");
  });

  it("is word-order independent while favoring preserved order", () => {
    const reversed = searchItemsFuzzy(SAMPLE_ITEMS, "stove coleman camping");
    assert.equal(reversed[0]?.item.name, "Coleman camping stove");

    const diwaliRev = searchItemsFuzzy(SAMPLE_ITEMS, "lights diwali");
    assert.equal(diwaliRev[0]?.item.name, "Diwali string lights");

    const cordRev = searchItemsFuzzy(SAMPLE_ITEMS, "cord extension");
    assert.equal(cordRev[0]?.item.name, "Extension cord");

    const inOrderScore = scoreItemMatch("Coleman camping stove", "campng stov")?.score ?? 0;
    const outOrderScore = scoreItemMatch("Coleman camping stove", "stov campng")?.score ?? 0;
    assert.ok(inOrderScore > outOrderScore);
  });

  it("handles singular/plural stemming and diacritics/punctuation", () => {
    assert.equal(normalizeText("Décor — USB-C!"), "decor usb c");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "cords")[0]?.item.name, "Extension cord");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "light diwali")[0]?.item.name, "Diwali string lights");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "decor")[0]?.item.name, "Décor garland");
    assert.equal(searchItemsFuzzy(SAMPLE_ITEMS, "usb-c")[0]?.item.name, "USB C charger");
  });

  it("enforces conjunctive token gate and produces tied candidates for ambiguous queries", () => {
    const mismatch = searchItemsFuzzy(SAMPLE_ITEMS, "camping umbrella");
    assert.equal(mismatch.length, 0);

    assert.deepEqual(searchItemsFuzzy(SAMPLE_ITEMS, "   ---   "), []);

    const limited = searchItemsFuzzy(SAMPLE_ITEMS, "hdmi", { limit: 1 });
    assert.equal(limited.length, 1);

    const ambiguous = searchItemsFuzzy(
      [
        { id: "itm_6ft", name: "HDMI cable 6ft" },
        { id: "itm_10ft", name: "HDMI cable 10ft" },
      ],
      "hdmi cable",
    );
    assert.equal(ambiguous.length, 2);
    assert.ok(Math.abs(ambiguous[0].score - ambiguous[1].score) < 0.05);
  });
});
