import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";

export interface DensityLegendProps {
  denseThreshold?: number;
}

export function DensityLegend({ denseThreshold = 12 }: DensityLegendProps) {
  const { palette } = useTheme();
  const threshold = Math.max(12, Math.floor(denseThreshold));
  const legendItems = [
    { tier: 0 as const, label: "Tier 0 · 0 items" },
    { tier: 1 as const, label: "Tier 1 · 1–4" },
    { tier: 2 as const, label: `Tier 2 · 5–${threshold - 1}` },
    { tier: 3 as const, label: `Tier 3 · ${threshold}+` },
  ] as const;

  return (
    <View style={styles.row}>
      {legendItems.map(({ tier, label }) => {
        const tokens = palette.density[`tier${tier}`];
        return (
          <View
            key={tier}
            style={[
              styles.pill,
              {
                backgroundColor: palette.inset,
                borderColor: palette.border,
              },
            ]}
          >
            <View
              style={[
                styles.swatch,
                {
                  backgroundColor: tokens.fill === "transparent" ? palette.canvas : tokens.fill,
                  borderColor: tokens.border,
                  borderStyle: tokens.dashed ? "dashed" : "solid",
                },
              ]}
            />
            <Text style={[TYPOGRAPHY.microCaption, { color: palette.textSecondary }]}>
              {label}
            </Text>
          </View>
        );
      })}
      <View
        style={[
          styles.pill,
          {
            backgroundColor: palette.inset,
            borderColor: palette.border,
          },
        ]}
      >
        <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>
          Honest counts — never &ldquo;% full&rdquo;
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
    borderWidth: 1,
  },
});
