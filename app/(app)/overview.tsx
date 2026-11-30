import React from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Badge,
  BoxDensityTile,
  DensityLegend,
  RoomZoneCard,
} from "../../src/components";
import { useSpaceInventoryContext } from "../../src/hooks/useSpaceInventory";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

export default function OverviewPlaceholderScreen() {
  const { palette } = useTheme();
  const { rooms, boxes, items } = useSpaceInventoryContext();

  const totalBoxes = boxes.length;

  return (
    <View style={styles.container} testID="screen-overview">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>
            Storage Overview
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Visual room-zone map and 4-tier item count density grid (Phase 5 screen).
          </Text>
        </View>
        <Badge label="Phase 5 Placeholder" variant="accent" />
      </View>

      <DensityLegend />

      {rooms.length > 0 ? (
        <View style={styles.grid}>
          {rooms.map((room) => {
            const roomBoxes = boxes.filter((b) => b.roomId === room.id);
            const roomItemsCount = roomBoxes.reduce(
              (acc, box) => acc + items.filter((it) => it.boxId === box.id).length,
              0,
            );
            return (
              <RoomZoneCard
                key={room.id}
                name={room.name}
                boxCount={roomBoxes.length}
                itemCount={roomItemsCount}
                allocationRatio={totalBoxes > 0 ? roomBoxes.length / totalBoxes : 0}
              >
                {roomBoxes.map((box) => (
                  <BoxDensityTile
                    key={box.id}
                    serialNumber={box.serialNumber}
                    label={box.label}
                    itemCount={items.filter((it) => it.boxId === box.id).length}
                  />
                ))}
              </RoomZoneCard>
            );
          })}
        </View>
      ) : (
        <View
          style={[
            styles.previewCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
            Warm Workshop theme primitive preview (no inventory rooms created yet):
          </Text>
          <RoomZoneCard name="Sample Room Zone" boxCount={4} itemCount={26} allocationRatio={0.75}>
            <BoxDensityTile serialNumber={1} itemCount={14} label="Tools" />
            <BoxDensityTile serialNumber={3} itemCount={8} label="Camping" />
            <BoxDensityTile serialNumber={5} itemCount={3} />
            <BoxDensityTile serialNumber={8} itemCount={0} />
          </RoomZoneCard>
        </View>
      )}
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
  grid: {
    gap: SPACING.md,
  },
  previewCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
});
