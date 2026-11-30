import assert from "node:assert/strict";
import test from "node:test";
import { getDensityTier } from "../src/theme/schemes";
import { warmWorkshopTheme } from "../src/theme/tokens";

test("Warm Workshop theme tokens and D11 density tiers", async (t) => {
  await t.test("computes honest 4-tier density levels from item counts", () => {
    assert.equal(getDensityTier(0), 0);
    assert.equal(getDensityTier(-1), 0);
    assert.equal(getDensityTier(1), 1);
    assert.equal(getDensityTier(4), 1);
    assert.equal(getDensityTier(5), 2);
    assert.equal(getDensityTier(11), 2);
    assert.equal(getDensityTier(12), 3);
    assert.equal(getDensityTier(20, 15), 3);
    assert.equal(getDensityTier(12, 18), 2);
  });

  await t.test("provides Play content font, Space Grotesk title font, and light/dark palettes", () => {
    assert.match(warmWorkshopTheme.fonts.content, /Play/);
    assert.match(warmWorkshopTheme.fonts.title, /Space Grotesk/);
    assert.equal(warmWorkshopTheme.radii.button, "8px");
    assert.equal(warmWorkshopTheme.radii.input, "8px");
    assert.equal(warmWorkshopTheme.light.canvas, "#F6F3EC");
    assert.equal(warmWorkshopTheme.dark.canvas, "#13161A");
  });
});
