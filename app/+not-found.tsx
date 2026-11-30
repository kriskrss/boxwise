import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../src/components";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../src/theme/ThemeContext";

export default function NotFoundScreen() {
  const { palette } = useTheme();
  const router = useRouter();

  return (
    <View style={[styles.page, { backgroundColor: palette.canvas }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>Page not found</Text>
        <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
          The requested Boxwise route does not exist.
        </Text>
        <Button label="Go to Rooms" variant="primary" onPress={() => router.replace("/")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
    alignItems: "flex-start",
  },
});
