import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Badge, Button } from "../../../src/components";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../../src/theme/ThemeContext";

export default function RoomPlaceholderScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const resolvedRoomId = Array.isArray(roomId) ? roomId[0] : roomId;

  return (
    <View style={styles.container} testID="screen-room-detail">
      <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>
        Rooms / {resolvedRoomId || "room"}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            Room View ({resolvedRoomId || "unknown"})
          </Text>
          <Badge label="Phase 4 Placeholder" variant="neutral" />
        </View>
        <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
          Room boxes sorted by serial number and box creation controls will be wired here in Phase 4.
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
