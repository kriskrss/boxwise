import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Badge, Button } from "../../src/components";
import { useAuth } from "../../src/hooks/useAuth";
import { useSpaceInventoryContext } from "../../src/hooks/useSpaceInventory";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

export default function RoomsPlaceholderScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { space, user } = useAuth();
  const { rooms, boxes, items, loading } = useSpaceInventoryContext();

  return (
    <View style={styles.container} testID="screen-rooms">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>Rooms</Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Space: {space?.name ?? "Home"} · Signed in as {user?.email ?? "owner"}
          </Text>
        </View>
        <Badge label="Phase 3 Shell" variant="accent" />
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
          Live Space Snapshot
        </Text>
        <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
          {loading
            ? "Connecting to Firestore live listener…"
            : `${rooms.length} rooms · ${boxes.length} boxes · ${items.length} items`}
        </Text>
        <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
          Room creation, renaming, and room-by-room box management arrive in Phase 4. Use Agent Keys in the header to issue or revoke bxw_live_ tokens now.
        </Text>
        <View style={styles.linksRow}>
          <Button
            label="Open Overview"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/overview")}
          />
          <Button
            label="Open Search"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/search")}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.lg,
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  headingText: {
    gap: SPACING.xs,
  },
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  linksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
