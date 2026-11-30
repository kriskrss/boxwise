import { Link, Slot, usePathname } from "expo-router";
import React, { useState } from "react";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { AgentTokensModal, Button, ThemeToggle } from "../../src/components";
import { useAuth } from "../../src/hooks/useAuth";
import { SpaceInventoryProvider } from "../../src/hooks/useSpaceInventory";
import { FONT_FAMILIES, RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

const NAV_ITEMS = [
  { href: "/" as const, label: "Rooms", match: (p: string) => p === "/" || p.startsWith("/rooms") || p.startsWith("/boxes") },
  { href: "/overview" as const, label: "Overview", match: (p: string) => p.startsWith("/overview") },
  { href: "/search" as const, label: "Search", match: (p: string) => p.startsWith("/search") },
];

export default function AuthenticatedLayout() {
  const { palette, isDark } = useTheme();
  const { user, space, signOut } = useAuth();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const isCompact = width < 720;

  const [keysModalOpen, setKeysModalOpen] = useState(false);

  return (
    <SpaceInventoryProvider spaceId={space?.id ?? null}>
      <View style={[styles.shell, { backgroundColor: palette.canvas }]}>
        <View
          style={[
            styles.headerOuter,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <View style={styles.headerInner}>
            <View style={styles.leftCluster}>
              <Link href="/" style={styles.brandLink}>
                <View style={styles.brandRow}>
                  <Image
                    source={
                      isDark
                        ? require("../../assets/icon-dark-theme.png")
                        : require("../../assets/icon-light-theme.png")
                    }
                    style={styles.brandIcon}
                  />
                  <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
                    Boxwise
                  </Text>
                </View>
              </Link>

              {!isCompact ? (
                <View style={styles.navRow} accessibilityRole="tablist">
                  {NAV_ITEMS.map((item) => {
                    const active = item.match(pathname);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        testID={`nav-${item.label.toLowerCase()}`}
                        style={styles.navLink}
                      >
                        <View
                          style={[
                            styles.navTab,
                            {
                              backgroundColor: active ? palette.accentTint : "transparent",
                              borderColor: active ? palette.accent : "transparent",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.navTabLabel,
                              { color: active ? palette.accent : palette.textSecondary },
                            ]}
                          >
                            {item.label}
                          </Text>
                        </View>
                      </Link>
                    );
                  })}
                </View>
              ) : null}
            </View>

            <View style={styles.rightCluster}>
              {!isCompact && user?.email ? (
                <Text
                  style={[TYPOGRAPHY.bodySecondary, styles.userEmail, { color: palette.textMuted }]}
                  numberOfLines={1}
                >
                  {user.email}
                </Text>
              ) : null}
              <ThemeToggle />
              <Button
                label="Agent Keys"
                variant="secondary"
                size="sm"
                onPress={() => setKeysModalOpen(true)}
                testID="open-agent-keys-btn"
              />
              <Button
                label="Sign out"
                variant="ghost"
                size="sm"
                onPress={() => void signOut()}
                testID="sign-out-btn"
              />
            </View>
          </View>

          {isCompact ? (
            <View
              style={[styles.mobileNavRow, { borderTopColor: palette.border }]}
              accessibilityRole="tablist"
            >
              {NAV_ITEMS.map((item) => {
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    testID={`mobile-nav-${item.label.toLowerCase()}`}
                    style={styles.mobileNavLink}
                  >
                    <View
                      style={[
                        styles.mobileNavTab,
                        {
                          backgroundColor: active ? palette.accentTint : "transparent",
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.navTabLabel,
                          { color: active ? palette.accent : palette.textSecondary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </View>
                  </Link>
                );
              })}
            </View>
          ) : null}
        </View>

        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={styles.mainContent}
          keyboardShouldPersistTaps="handled"
        >
          <Slot />
        </ScrollView>

        <AgentTokensModal
          visible={keysModalOpen}
          onClose={() => setKeysModalOpen(false)}
        />
      </View>
    </SpaceInventoryProvider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    minHeight: "100%",
  },
  headerOuter: {
    borderBottomWidth: 1,
  },
  headerInner: {
    maxWidth: 1180,
    width: "100%",
    alignSelf: "center",
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    flexWrap: "wrap",
  },
  leftCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.lg,
  },
  brandLink: {
    textDecorationLine: "none",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + 2,
  },
  brandIcon: {
    width: 32,
    height: 32,
    borderRadius: RADII.button,
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs + 2,
  },
  navLink: {
    textDecorationLine: "none",
  },
  navTab: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADII.button,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  navTabLabel: {
    fontFamily: FONT_FAMILIES.contentBold,
    fontSize: 14,
    lineHeight: 18,
  },
  rightCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  userEmail: {
    maxWidth: 200,
  },
  mobileNavRow: {
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    flexDirection: "row",
    gap: SPACING.sm,
  },
  mobileNavLink: {
    flex: 1,
    textDecorationLine: "none",
  },
  mobileNavTab: {
    width: "100%",
    minHeight: 36,
    borderRadius: RADII.button,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  mainScroll: {
    flex: 1,
  },
  mainContent: {
    maxWidth: 1180,
    width: "100%",
    alignSelf: "center",
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
});
