import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { FONT_FAMILIES, RADII, SPACING, useTheme } from "../theme/ThemeContext";

export type BadgeVariant = "serial" | "accent" | "neutral" | "success" | "danger";

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  style?: StyleProp<ViewStyle>;
}

export function Badge({ label, variant = "neutral", style }: BadgeProps) {
  const { palette } = useTheme();

  const colors = (() => {
    switch (variant) {
      case "serial":
        return {
          bg: palette.density.tier1.fill,
          border: palette.density.tier1.border,
          text: palette.density.tier1.text,
        };
      case "accent":
        return {
          bg: palette.accentTint,
          border: palette.accent,
          text: palette.accent,
        };
      case "success":
        return {
          bg: palette.inset,
          border: palette.success,
          text: palette.success,
        };
      case "danger":
        return {
          bg: palette.inset,
          border: palette.danger,
          text: palette.danger,
        };
      default:
        return {
          bg: palette.inset,
          border: palette.border,
          text: palette.textSecondary,
        };
    }
  })();

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.label,
          variant === "serial" ? styles.serialLabel : null,
          { color: colors.text },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
    alignSelf: "flex-start",
  },
  label: {
    fontFamily: FONT_FAMILIES.contentBold,
    fontSize: 12,
    lineHeight: 15,
  },
  serialLabel: {
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.3,
  },
});
