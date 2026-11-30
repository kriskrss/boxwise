import React, { forwardRef, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { CONTROL_HEIGHT, FONT_FAMILIES, RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";

export interface WorkshopInputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  errorTestID?: string;
  helperText?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

export type WorkshopInputRef = React.ComponentRef<typeof RNTextInput>;

export const WorkshopInput = forwardRef<WorkshopInputRef, WorkshopInputProps>(function WorkshopInput(
  {
    label,
    error,
    errorTestID,
    helperText,
    containerStyle,
    style,
    editable = true,
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const { palette, focusColor } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? palette.danger
    : focused
      ? focusColor
      : palette.border;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={[TYPOGRAPHY.bodySecondary, styles.label, { color: palette.textSecondary }]}>
          {label}
        </Text>
      ) : null}
      <RNTextInput
        ref={ref}
        editable={editable}
        placeholderTextColor={palette.textMuted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            backgroundColor: editable ? palette.canvas : palette.inset,
            borderColor,
            color: editable ? palette.textPrimary : palette.textMuted,
          },
          focused && Platform.OS === "web"
            ? ({ outlineStyle: "solid", outlineWidth: 2, outlineColor: focusColor, outlineOffset: 1 } as unknown as ViewStyle)
            : null,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text
          testID={errorTestID}
          style={[TYPOGRAPHY.bodySecondary, styles.message, { color: palette.danger }]}
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text style={[TYPOGRAPHY.bodySecondary, styles.message, { color: palette.textMuted }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
});

WorkshopInput.displayName = "WorkshopInput";

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  label: {
    fontFamily: FONT_FAMILIES.contentBold,
    marginBottom: SPACING.xs + 2,
  },
  input: {
    minHeight: CONTROL_HEIGHT.touch,
    borderRadius: RADII.input,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 15,
    lineHeight: 20,
  },
  message: {
    marginTop: SPACING.xs + 2,
  },
});
