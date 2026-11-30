import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";

export interface RoomZoneCardProps {
  name: string;
  boxCount: number;
  itemCount: number;
  /** Ratio in [0, 1] for proportional horizontal allocation bar. */
  allocationRatio?: number;
  onPressHeader?: () => void;
  headerTestID?: string;
  allocationBarTestID?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  testID?: string;
}

export function RoomZoneCard({
  name,
  boxCount,
  itemCount,
  allocationRatio = 0,
  onPressHeader,
  headerTestID,
  allocationBarTestID,
  style,
  children,
  testID,
}: RoomZoneCardProps) {
  const { palette } = useTheme();
  const clampedPct = Math.max(0, Math.min(1, allocationRatio)) * 100;
  const metaText = `${boxCount} ${boxCount === 1 ? "box" : "boxes"} · ${itemCount} ${itemCount === 1 ? "item" : "items"}`;

  const headerInner = (
    <View style={styles.headerRow}>
      <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
        {metaText}
      </Text>
    </View>
  );

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {onPressHeader ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open room ${name}, ${metaText}`}
          onPress={onPressHeader}
          testID={headerTestID}
        >
          {headerInner}
        </Pressable>
      ) : (
        headerInner
      )}

      <View style={[styles.allocTrack, { backgroundColor: palette.inset }]}>
        <View
          testID={allocationBarTestID}
          style={[
            styles.allocFill,
            {
              width: `${clampedPct}%`,
              backgroundColor: palette.accent,
            },
          ]}
        />
      </View>

      {children ? <View style={styles.tilesWrap}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  allocTrack: {
    height: 6,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  allocFill: {
    height: "100%",
    borderRadius: RADII.pill,
  },
  tilesWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 2,
  },
});
