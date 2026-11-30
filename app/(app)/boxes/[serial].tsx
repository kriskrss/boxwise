import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Badge, Button } from "../../../src/components";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../../src/theme/ThemeContext";

export default function BoxPlaceholderScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { serial } = useLocalSearchParams<{ serial: string }>();
  const resolvedSerial = Array.isArray(serial) ? serial[0] : serial;

  return (
    <View style={styles.container} testID="screen-box-detail">
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.headerRow}>
          <Badge label={`BOX #${resolvedSerial || "?"}`} variant="serial" />
          <Badge label="Phase 4 Placeholder" variant="neutral" />
        </View>
        <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
          Box #{resolvedSerial || "?"}
        </Text>
        <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
          Rapid item cataloging, 1-tap item Move, and room reassignment will be wired here in Phase 4.
        </Text>
        <View style={styles.actions}>
          <Button
            label="Back to Rooms"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/")}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  actions: {
    flexDirection: "row",
  },
});
