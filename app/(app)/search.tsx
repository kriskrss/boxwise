import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Badge, WorkshopInput } from "../../src/components";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

export default function SearchPlaceholderScreen() {
  const { palette } = useTheme();

  return (
    <View style={styles.container} testID="screen-search">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>Search</Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Shared fuzzy item search across all rooms and boxes (Phase 5 screen).
          </Text>
        </View>
        <Badge label="Phase 5 Placeholder" variant="accent" />
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <WorkshopInput
          label="Item lookup"
          placeholder="Where is…?"
          editable={false}
          helperText="Live client-side fuzzy matching via shared/fuzzy.ts will be wired here in Phase 5."
          testID="search-placeholder-input"
        />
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
  },
});
