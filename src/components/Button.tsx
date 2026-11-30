import React, { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { CONTROL_HEIGHT, FONT_FAMILIES, RADII, SPACING, useTheme } from "../theme/ThemeContext";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "md" | "sm";

export interface ButtonProps extends Omit<PressableProps, "style"> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  variant = "secondary",
  size = "md",
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const { palette, focusColor } = useTheme();
  const [focused, setFocused] = useState(false);
  const isDisabled = disabled || loading;

  const getColors = (hovered: boolean, pressed: boolean) => {
    if (variant === "primary") {
      return {
        backgroundColor: hovered || pressed ? palette.primaryHover : palette.primary,
        borderColor: hovered || pressed ? palette.primaryHover : palette.primary,
        textColor: palette.onPrimary,
      };
    }
    if (variant === "danger") {
      return {
        backgroundColor: hovered || pressed ? palette.inset : palette.surface,
        borderColor: hovered || pressed ? palette.danger : palette.border,
        textColor: palette.danger,
      };
    }
    if (variant === "ghost") {
      return {
        backgroundColor: hovered || pressed ? palette.inset : "transparent",
        borderColor: "transparent",
        textColor: palette.textSecondary,
      };
    }
    return {
      backgroundColor: hovered || pressed ? palette.inset : palette.surface,
      borderColor: hovered || pressed ? palette.borderHover : palette.border,
      textColor: palette.textPrimary,
    };
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rest.accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
      style={(state) => {
        const hovered = "hovered" in state && Boolean((state as { hovered?: boolean }).hovered);
        const colors = getColors(hovered && !isDisabled, state.pressed && !isDisabled);
        return [
          styles.base,
          size === "sm" ? styles.sm : styles.md,
          fullWidth ? styles.fullWidth : null,
          {
            backgroundColor: colors.backgroundColor,
            borderColor: focused ? focusColor : colors.borderColor,
            opacity: isDisabled ? 0.55 : 1,
          },
          focused && Platform.OS === "web"
            ? ({ outlineStyle: "solid", outlineWidth: 2, outlineColor: focusColor, outlineOffset: 2 } as unknown as ViewStyle)
            : null,
          style,
        ];
      }}
      {...rest}
    >
      {(state) => {
        const hovered = "hovered" in state && Boolean((state as { hovered?: boolean }).hovered);
        const colors = getColors(hovered && !isDisabled, state.pressed && !isDisabled);
        return loading ? (
          <ActivityIndicator size="small" color={colors.textColor} />
        ) : (
          <Text
            style={[
              styles.label,
              size === "sm" ? styles.labelSm : styles.labelMd,
              { color: colors.textColor },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: RADII.button,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  md: {
    minHeight: CONTROL_HEIGHT.touch,
    paddingHorizontal: SPACING.md + 2,
  },
  sm: {
    minHeight: 36,
    paddingHorizontal: SPACING.sm + 2,
  },
  fullWidth: {
    width: "100%",
  },
  label: {
    fontFamily: FONT_FAMILIES.contentBold,
  },
  labelMd: {
    fontSize: 14,
    lineHeight: 18,
  },
  labelSm: {
    fontSize: 13,
    lineHeight: 16,
  },
});
