import { warmWorkshopTheme, type WarmWorkshopTheme } from "./tokens";

export { warmWorkshopTheme, type WarmWorkshopTheme };

export const activeTheme = warmWorkshopTheme;

export const themes = {
  warmWorkshop: warmWorkshopTheme,
} as const;

export type ThemeMode = "light" | "dark";

export type DensityTier = 0 | 1 | 2 | 3;

/**
 * Computes the honest 4-tier Item Count Density level (D11) for a box tile:
 * - Tier 0: Empty (0 items)
 * - Tier 1: Light (1-4 items)
 * - Tier 2: Medium (5-11 items)
 * - Tier 3: Dense (12+ items, or >= max(12, p90BoxItemCount) for large inventories)
 */
export function getDensityTier(itemCount: number, p90BoxItemCount = 0): DensityTier {
  if (itemCount <= 0) {
    return 0;
  }
  if (itemCount <= 4) {
    return 1;
  }
  const denseThreshold = Math.max(12, p90BoxItemCount);
  if (itemCount >= denseThreshold) {
    return 3;
  }
  return 2;
}
