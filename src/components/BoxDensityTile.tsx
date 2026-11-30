import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial } from "../../shared/types";
import { getDensityTier, type DensityTier } from "../theme/schemes";
import { FONT_FAMILIES, RADII, SPACING, TYPOGRAPHY, useTheme } from "../theme/ThemeContext";

export interface BoxDensityTileProps {
  serialNumber: number;
  itemCount: number;
  label?: string | null;
  p90BoxItemCount?: number;
  onPress?: () => void;
  testID?: string;
}

const PIP_COUNT: Record<DensityTier, number> = {
  0: 0,
  1: 1,
  2: 2,
  3: 3,
};

const TIER_LABEL: Record<DensityTier, string> = {
  0: "Empty",
  1: "Light",
  2: "Medium",
  3: "Dense",
};

export function BoxDensityTile({
  serialNumber,
  itemCount,
  label,
  p90BoxItemCount = 0,
  onPress,
  testID,
}: BoxDensityTileProps) {
  const { palette } = useTheme();
  const tier = getDensityTier(itemCount, p90BoxItemCount);
  const tierTokens = palette.density[`tier${tier}`];
  const litPips = PIP_COUNT[tier];
  const countText = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;

  const content = (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: tierTokens.fill,
          borderColor: tierTokens.border,
          borderStyle: tierTokens.dashed ? "dashed" : "solid",
        },
      ]}
    >
      <View>
        <Text style={[TYPOGRAPHY.serialBadge, { color: tierTokens.text }]}>
          {formatBoxSerial(serialNumber)}
        </Text>
        {label ? (
          <Text
            style={[styles.boxLabel, { color: tierTokens.text }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        ) : null}
        <Text style={[styles.count, { color: tierTokens.text }]}>
          {countText}
        </Text>
      </View>

      <View style={styles.pips} accessibilityElementsHidden>
        {[0, 1, 2].map((index) => (
          <View
            key={index}
            style={[
              styles.pip,
              {
                backgroundColor: tierTokens.text,
                opacity: index < litPips ? 1 : 0.28,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );

  if (!onPress) {
    return <View testID={testID}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Box ${formatBoxSerial(serialNumber)}${label ? `, ${label}` : ""}, ${countText}, ${TIER_LABEL[tier]}`}
      onPress={onPress}
      testID={testID}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    minWidth: 88,
    minHeight: 88,
    borderRadius: RADII.boxTile,
    borderWidth: 1,
    padding: 10,
    justifyContent: "space-between",
  },
  boxLabel: {
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 11,
    lineHeight: 14,
    marginTop: 2,
    opacity: 0.9,
  },
  count: {
    fontFamily: FONT_FAMILIES.contentRegular,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  pips: {
    flexDirection: "row",
    gap: 3,
    marginTop: SPACING.sm,
  },
  pip: {
    flex: 1,
    height: 4,
    borderRadius: RADII.pill,
  },
});
