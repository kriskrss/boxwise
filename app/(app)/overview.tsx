import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  BoxDensityTile,
  Button,
  DensityLegend,
  RoomZoneCard,
  StatusBanner,
} from "../../src/components";
import { useSpaceInventoryContext } from "../../src/hooks/useSpaceInventory";
import { buildInventoryIndexes, type RoomSummaryEntry } from "../../src/lib/inventoryUtils";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

function chunkRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }
  return rows;
}

export default function StorageOverviewScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { rooms, boxes, items, loading, error: inventoryError } = useSpaceInventoryContext();

  const indexes = useMemo(
    () => buildInventoryIndexes(rooms, boxes, items),
    [rooms, boxes, items],
  );

  const emptyBoxCount = useMemo(
    () => boxes.filter((box) => (indexes.itemCountByBoxId.get(box.id) ?? 0) === 0).length,
    [boxes, indexes.itemCountByBoxId],
  );

  const totalBoxes = boxes.length;
  const denseThreshold = Math.max(12, indexes.p90BoxItemCount);

  const columns =
    width >= 1020
      ? Math.min(3, Math.max(1, indexes.roomSummaries.length))
      : width >= 720
        ? Math.min(2, Math.max(1, indexes.roomSummaries.length))
        : 1;

  const bentoRows = useMemo<RoomSummaryEntry[][]>(
    () => chunkRows(indexes.roomSummaries, columns),
    [indexes.roomSummaries, columns],
  );

  return (
    <View style={styles.container} testID="screen-overview">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>
            Storage Overview
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Visual room-zone map and honest item-count density across your space.
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Button
            label="Manage Rooms"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/")}
            testID="overview-manage-rooms-btn"
          />
          <Button
            label="Search Items"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/search")}
            testID="overview-search-items-btn"
          />
        </View>
      </View>

      <View style={styles.summaryBar} testID="overview-summary-bar">
        <View
          style={[
            styles.statCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>Rooms</Text>
          <Text
            testID="overview-stat-rooms"
            style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}
          >
            {rooms.length}
          </Text>
        </View>

        <View
          style={[
            styles.statCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>Boxes</Text>
          <Text
            testID="overview-stat-boxes"
            style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}
          >
            {boxes.length}
          </Text>
        </View>

        <View
          style={[
            styles.statCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>Items</Text>
          <Text
            testID="overview-stat-items"
            style={[TYPOGRAPHY.display, { color: palette.accent }]}
          >
            {items.length}
          </Text>
        </View>

        <View
          style={[
            styles.statCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.microCaption, { color: palette.textMuted }]}>
            Empty boxes ready
          </Text>
          <Text
            testID="overview-stat-empty-boxes"
            style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}
          >
            {emptyBoxCount}
          </Text>
        </View>
      </View>

      <DensityLegend denseThreshold={denseThreshold} />

      {inventoryError ? (
        <StatusBanner
          variant="error"
          message={`Live inventory listener error: ${inventoryError}`}
          testID="overview-listener-error"
        />
      ) : null}

      {loading && rooms.length === 0 ? (
        <View
          testID="overview-loading"
          style={[
            styles.card,
            styles.centered,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading storage overview…
          </Text>
        </View>
      ) : rooms.length === 0 ? (
        <View
          testID="overview-empty"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            No rooms to map yet
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Create rooms and numbered boxes in Rooms to see your household storage zones and box density tiles here.
          </Text>
          <View style={styles.emptyAction}>
            <Button
              label="Go to Rooms"
              variant="primary"
              size="sm"
              onPress={() => router.push("/")}
              testID="overview-empty-rooms-btn"
            />
          </View>
        </View>
      ) : (
        <View style={styles.bentoGrid} testID="overview-bento-grid">
          {bentoRows.map((row, rowIndex) => {
            const fillerCount = columns - row.length;
            return (
              <View key={`row-${rowIndex}`} style={styles.bentoRow}>
                {row.map(({ room, boxes: roomBoxes, boxCount, itemCount }) => (
                  <View key={room.id} style={styles.bentoCell}>
                    <RoomZoneCard
                      name={room.name}
                      boxCount={boxCount}
                      itemCount={itemCount}
                      allocationRatio={totalBoxes > 0 ? boxCount / totalBoxes : 0}
                      onPressHeader={() => router.push(`/rooms/${room.id}`)}
                      testID={`overview-room-${room.id}`}
                      headerTestID={`overview-room-header-${room.id}`}
                      allocationBarTestID={`overview-room-alloc-${room.id}`}
                      style={styles.bentoCard}
                    >
                      {roomBoxes.length > 0 ? (
                        roomBoxes.map((box) => (
                          <BoxDensityTile
                            key={box.id}
                            serialNumber={box.serialNumber}
                            label={box.label}
                            itemCount={indexes.itemCountByBoxId.get(box.id) ?? 0}
                            p90BoxItemCount={indexes.p90BoxItemCount}
                            onPress={() => router.push(`/boxes/${box.serialNumber}`)}
                            testID={`overview-box-tile-${box.serialNumber}`}
                          />
                        ))
                      ) : (
                        <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
                          No boxes in this room yet — tap the room name to add one.
                        </Text>
                      )}
                    </RoomZoneCard>
                  </View>
                ))}
                {Array.from({ length: fillerCount }, (_, idx) => (
                  <View key={`spacer-${rowIndex}-${idx}`} style={styles.bentoCell} />
                ))}
              </View>
            );
          })}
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
    flex: 1,
    minWidth: 240,
    gap: SPACING.xs,
  },
  headerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  summaryBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  statCard: {
    flex: 1,
    minWidth: 140,
    borderRadius: RADII.card,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    gap: 2,
  },
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  centered: {
    alignItems: "center",
    paddingVertical: SPACING.xl,
  },
  emptyCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  emptyAction: {
    flexDirection: "row",
    marginTop: SPACING.xs,
  },
  bentoGrid: {
    gap: SPACING.md,
  },
  bentoRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: SPACING.md,
  },
  bentoCell: {
    flex: 1,
  },
  bentoCard: {
    flex: 1,
  },
});
