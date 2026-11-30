import { useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial } from "../../shared/types";
import {
  Badge,
  Button,
  MoveItemModal,
  StatusBanner,
  WorkshopInput,
  type WorkshopInputRef,
} from "../../src/components";
import { useSpaceInventoryContext } from "../../src/hooks/useSpaceInventory";
import {
  buildInventoryIndexes,
  searchSpaceInventory,
  type ClientSearchResult,
} from "../../src/lib/inventoryUtils";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

export default function SearchScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { rooms, boxes, items, loading, error: inventoryError } = useSpaceInventoryContext();

  const inputRef = useRef<WorkshopInputRef | null>(null);
  const [query, setQuery] = useState("");
  const [moveTarget, setMoveTarget] = useState<ClientSearchResult | null>(null);
  const [moveSuccess, setMoveSuccess] = useState<{
    message: string;
    toSerialNumber: number;
  } | null>(null);

  const indexes = useMemo(
    () => buildInventoryIndexes(rooms, boxes, items),
    [rooms, boxes, items],
  );

  const trimmedQuery = query.trim();
  const results = useMemo(
    () => searchSpaceInventory(indexes, items, query, 50),
    [indexes, items, query],
  );

  const handleClearSearch = () => {
    setQuery("");
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  return (
    <View style={styles.container} testID="screen-search">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>Search</Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Instant client-side fuzzy lookup across {items.length}{" "}
            {items.length === 1 ? "item" : "items"} in {boxes.length}{" "}
            {boxes.length === 1 ? "box" : "boxes"} — partial words, typos, any order.
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.searchCard,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.searchRow}>
          <View style={styles.searchInputWrap}>
            <WorkshopInput
              ref={inputRef}
              label="Find an item"
              placeholder="Where is…?"
              autoFocus
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              value={query}
              onChangeText={setQuery}
              testID="search-input"
            />
          </View>
          {query.length > 0 ? (
            <View style={styles.clearBtnWrap}>
              <Button
                label="Clear"
                variant="secondary"
                size="sm"
                onPress={handleClearSearch}
                testID="search-clear-btn"
              />
            </View>
          ) : null}
        </View>
      </View>

      {moveSuccess ? (
        <StatusBanner
          variant="success"
          message={moveSuccess.message}
          actionLabel={`Open Box ${formatBoxSerial(moveSuccess.toSerialNumber)}`}
          onAction={() => router.push(`/boxes/${moveSuccess.toSerialNumber}`)}
          onDismiss={() => setMoveSuccess(null)}
          testID="search-move-success"
        />
      ) : null}

      {inventoryError ? (
        <StatusBanner
          variant="error"
          message={`Live inventory listener error: ${inventoryError}`}
          testID="search-listener-error"
        />
      ) : null}

      {loading && items.length === 0 ? (
        <View
          testID="search-loading"
          style={[
            styles.card,
            styles.centered,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading inventory…
          </Text>
        </View>
      ) : trimmedQuery.length === 0 && items.length === 0 ? (
        <View
          testID="search-empty-inventory"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            No items cataloged yet
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Add rooms, boxes, and items in Rooms first — every item becomes instantly searchable here.
          </Text>
          <View style={styles.emptyAction}>
            <Button
              label="Go to Rooms"
              variant="primary"
              size="sm"
              onPress={() => router.push("/")}
              testID="search-empty-rooms-btn"
            />
          </View>
        </View>
      ) : trimmedQuery.length === 0 ? (
        <View
          testID="search-idle"
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
            Start typing to find any item
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Try partial words, small typos, or any word order — for example, &ldquo;stove campng&rdquo; or &ldquo;lights diwli&rdquo;.
          </Text>
        </View>
      ) : results.length === 0 ? (
        <View
          testID="search-no-results"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            No items matching &ldquo;{trimmedQuery}&rdquo;
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Try fewer words or check your spelling. Search runs instantly over all {items.length}{" "}
            {items.length === 1 ? "item" : "items"} in your space.
          </Text>
          <View style={styles.emptyAction}>
            <Button
              label="Clear search"
              variant="secondary"
              size="sm"
              onPress={handleClearSearch}
              testID="search-no-results-clear-btn"
            />
          </View>
        </View>
      ) : (
        <View style={styles.resultsSection}>
          <Text
            testID="search-results-count"
            style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}
          >
            {results.length} matching {results.length === 1 ? "item" : "items"}
          </Text>

          <View style={styles.resultsList}>
            {results.map((result) => {
              const serialLabel = `Box ${formatBoxSerial(result.box.serialNumber)}`;
              return (
                <View
                  key={result.item.id}
                  testID={`search-result-${result.item.id}`}
                  style={[
                    styles.resultCard,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${serialLabel} in ${result.room.name} for ${result.item.name}`}
                    onPress={() => router.push(`/boxes/${result.box.serialNumber}`)}
                    testID={`search-result-open-${result.item.id}`}
                    style={styles.resultMain}
                  >
                    <Text
                      style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}
                      numberOfLines={2}
                    >
                      {result.item.name}
                    </Text>
                    <View style={styles.badgeRow}>
                      <Badge label={serialLabel} variant="serial" />
                      <Badge label={result.room.name} variant="accent" />
                      {result.box.label ? (
                        <Badge label={result.box.label} variant="neutral" />
                      ) : null}
                    </View>
                  </Pressable>

                  <View style={styles.resultActions}>
                    <Button
                      label="Move…"
                      variant="secondary"
                      size="sm"
                      onPress={() => setMoveTarget(result)}
                      testID={`search-result-move-${result.item.id}`}
                    />
                    <Button
                      label="Open"
                      variant="ghost"
                      size="sm"
                      onPress={() => router.push(`/boxes/${result.box.serialNumber}`)}
                      testID={`search-result-open-btn-${result.item.id}`}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <MoveItemModal
        visible={moveTarget !== null}
        item={moveTarget?.item ?? null}
        sourceBox={moveTarget?.box ?? null}
        sourceRoomName={moveTarget?.room.name}
        boxes={boxes}
        rooms={rooms}
        itemCountByBoxId={indexes.itemCountByBoxId}
        onClose={() => setMoveTarget(null)}
        onMoved={(res) =>
          setMoveSuccess({
            message: `Moved "${res.item.name}" from Box ${formatBoxSerial(res.fromBox.serialNumber)} (${res.fromBox.room.name}) to Box ${formatBoxSerial(res.toBox.serialNumber)} (${res.toBox.room.name}).`,
            toSerialNumber: res.toBox.serialNumber,
          })
        }
      />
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
    gap: SPACING.xs,
  },
  searchCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  searchInputWrap: {
    flex: 1,
    minWidth: 220,
  },
  clearBtnWrap: {
    paddingBottom: 5,
  },
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.xs + 2,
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
  resultsSection: {
    gap: SPACING.sm + 2,
  },
  resultsList: {
    gap: SPACING.sm + 2,
  },
  resultCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.md + 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  resultMain: {
    flex: 1,
    minWidth: 220,
    gap: SPACING.xs + 2,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  resultActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
});
