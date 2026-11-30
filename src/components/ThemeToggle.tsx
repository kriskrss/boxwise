import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type ThemeMode } from "../theme/schemes";
import { FONT_FAMILIES, RADII, SPACING, useTheme } from "../theme/ThemeContext";

export function ThemeToggle() {
  const { mode, setMode, palette } = useTheme();

  const renderOption = (option: ThemeMode, label: string) => {
    const active = mode === option;
    return (
      <Pressable
        key={option}
        accessibilityRole="radio"
        accessibilityLabel={`${label} theme`}
        accessibilityState={{ checked: active }}
        testID={`theme-toggle-${option}`}
        onPress={() => setMode(option)}
        style={[
          styles.option,
          {
            backgroundColor: active ? palette.primary : "transparent",
          },
        ]}
      >
        <Text
          style={[
            styles.optionLabel,
            {
              color: active ? palette.onPrimary : palette.textSecondary,
            },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Color theme"
      style={[
        styles.group,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      {renderOption("light", "Light")}
      {renderOption("dark", "Dark")}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: RADII.button,
    borderWidth: 1,
    padding: 3,
    gap: SPACING.xs,
  },
  option: {
    borderRadius: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLabel: {
    fontFamily: FONT_FAMILIES.contentBold,
    fontSize: 13,
    lineHeight: 16,
  },
});
