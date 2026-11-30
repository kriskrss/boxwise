import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial, type Box, type Item, type MoveItemResponse, type Room } from "../../shared/types";
import { useBoxwiseApi } from "../hooks/useBoxwiseApi";
import { formatApiError } from "../lib/inventoryUtils";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";
import { Badge } from "./Badge";
import { ModalShell } from "./ModalShell";
import { StatusBanner } from "./StatusBanner";

export interface MoveItemModalProps {
  visible: boolean;
  item: Item | null;
  sourceBox: Box | null;
  sourceRoomName?: string;
  boxes: readonly Box[];
  rooms: readonly Room[];
  itemCountByBoxId: ReadonlyMap<string, number>;
  onClose: () => void;
  onMoved?: (res: MoveItemResponse) => void;
}

/**
 * 1-tap item Move dialog backed directly by POST /api/v1/items/move so the UI
 * and external agents share identical transactional behavior.
 */
export function MoveItemModal({
  visible,
  item,
  sourceBox,
  sourceRoomName,
  boxes,
  rooms,
  itemCountByBoxId,
  onClose,
  onMoved,
}: MoveItemModalProps) {
  const { palette, focusColor } = useTheme();
  const api = useBoxwiseApi();

  const [movingBoxId, setMovingBoxId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setMovingBoxId(null);
      setError(null);
    }
  }, [visible, item?.id]);

  const roomById = useMemo(() => {
    const map = new Map<string, Room>();
    for (const room of rooms) {
      map.set(room.id, room);
    }
    return map;
  }, [rooms]);

  const destinations = useMemo(() => {
    return [...boxes]
      .filter((b) => !sourceBox || b.id !== sourceBox.id)
      .sort((a, b) => a.serialNumber - b.serialNumber);
  }, [boxes, sourceBox]);

  const handleSelectDestination = async (destBox: Box) => {
    if (!item || movingBoxId) {
      return;
    }
    setMovingBoxId(destBox.id);
    setError(null);
    try {
      const res = await api.moveItem({
        itemId: item.id,
        toSerialNumber: destBox.serialNumber,
      });
      onMoved?.(res);
      onClose();
    } catch (err) {
      setError(formatApiError(err, "Failed to move item."));
    } finally {
      setMovingBoxId(null);
    }
  };

  const subtitle =
    item && sourceBox
      ? `From Box ${formatBoxSerial(sourceBox.serialNumber)}${sourceRoomName ? ` (${sourceRoomName})` : ""}`
      : undefined;

  return (
    <ModalShell
      visible={visible}
      title={item ? `Move "${item.name}"` : "Move item"}
      subtitle={subtitle}
      onClose={onClose}
    >
      {error ? (
        <StatusBanner variant="error" message={error} testID="move-item-error" />
      ) : null}

      {destinations.length === 0 ? (
        <View
          testID="move-item-empty"
          style={[
            styles.emptyBox,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            No other boxes exist in this space yet. Add another box in a room before moving items.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Tap a destination box to move this item immediately:
          </Text>
          {destinations.map((destBox) => {
            const roomName = roomById.get(destBox.roomId)?.name ?? "Unknown room";
            const count = itemCountByBoxId.get(destBox.id) ?? 0;
            const isMovingHere = movingBoxId === destBox.id;
            return (
              <Pressable
                key={destBox.id}
                accessibilityRole="button"
                accessibilityLabel={`Move to Box ${formatBoxSerial(destBox.serialNumber)} in ${roomName}`}
                disabled={movingBoxId !== null}
                onPress={() => void handleSelectDestination(destBox)}
                testID={`move-dest-box-${destBox.serialNumber}`}
                style={(state) => {
                  const hovered =
                    "hovered" in state && Boolean((state as { hovered?: boolean }).hovered);
                  return [
                    styles.row,
                    {
                      backgroundColor: hovered || state.pressed ? palette.inset : palette.canvas,
                      borderColor: isMovingHere
                        ? focusColor
                        : hovered
                          ? palette.borderHover
                          : palette.border,
                      opacity: movingBoxId !== null && !isMovingHere ? 0.55 : 1,
                    },
                  ];
                }}
              >
                <View style={styles.rowLeft}>
                  <Badge label={formatBoxSerial(destBox.serialNumber)} variant="serial" />
                  <View style={styles.rowMeta}>
                    <View style={styles.rowTitleLine}>
                      <Badge label={roomName} variant="accent" />
                      {destBox.label ? (
                        <Text
                          style={[TYPOGRAPHY.bodyPrimary, { color: palette.textPrimary }]}
                          numberOfLines={1}
                        >
                          {destBox.label}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
                      {count} {count === 1 ? "item" : "items"}
                    </Text>
                  </View>
                </View>

                {isMovingHere ? (
                  <ActivityIndicator size="small" color={palette.primary} />
                ) : (
                  <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.primary }]}>
                    Move here
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </ModalShell>
  );
}

const styles = StyleSheet.create({
  emptyBox: {
    borderWidth: 1,
    borderRadius: RADII.button,
    padding: SPACING.md,
  },
  list: {
    gap: SPACING.sm,
  },
  row: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    flexWrap: "wrap",
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    flex: 1,
    minWidth: 200,
  },
  rowMeta: {
    flex: 1,
    gap: 3,
  },
  rowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
});
