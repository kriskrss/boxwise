import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";
import { Button } from "./Button";

export type StatusBannerVariant = "error" | "warning" | "success" | "info";

export interface StatusBannerProps {
  variant: StatusBannerVariant;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compact Warm Workshop status banner for inline feedback, errors, and empty-only delete guards.
 */
export function StatusBanner({
  variant,
  message,
  actionLabel,
  onAction,
  onDismiss,
  testID,
  style,
}: StatusBannerProps) {
  const { palette } = useTheme();

  const toneColor = (() => {
    switch (variant) {
      case "error":
        return palette.danger;
      case "warning":
        return palette.warning;
      case "success":
        return palette.success;
      default:
        return palette.accent;
    }
  })();

  return (
    <View
      testID={testID}
      accessibilityRole={variant === "error" || variant === "warning" ? "alert" : "text"}
      style={[
        styles.banner,
        {
          backgroundColor: palette.inset,
          borderColor: toneColor,
        },
        style,
      ]}
    >
      <Text style={[TYPOGRAPHY.bodySecondary, styles.message, { color: toneColor }]}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} variant="secondary" size="sm" onPress={onAction} />
      ) : null}
      {onDismiss ? (
        <Button label="Dismiss" variant="ghost" size="sm" onPress={onDismiss} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: RADII.button,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  message: {
    flex: 1,
    minWidth: 180,
  },
});
