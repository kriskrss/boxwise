import React, { useMemo, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Button, ThemeToggle } from "../src/components";
import { useAuth } from "../src/hooks/useAuth";
import { isCurrentBrowserEmbeddedWebView } from "../src/lib/googleAuth";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../src/theme/ThemeContext";

type SignInUiState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "popup-closed"; message: string }
  | { kind: "blocked"; message: string }
  | { kind: "error"; message: string };

export default function SignInScreen() {
  const { palette, isDark } = useTheme();
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    signInWithEmulatorGoogle,
    redirectError,
    clearRedirectError,
    isEmulatorMode,
  } = useAuth();

  const [uiState, setUiState] = useState<SignInUiState>({ kind: "idle" });
  const [emulatorSubmitting, setEmulatorSubmitting] = useState(false);

  const isEmbeddedWebView = useMemo(() => isCurrentBrowserEmbeddedWebView(), []);

  const handlePopupSignIn = () => {
    clearRedirectError();
    setUiState({ kind: "loading" });

    void signInWithGoogle().then((outcome) => {
      if (outcome.status === "signed-in") {
        setUiState({ kind: "idle" });
      } else if (outcome.status === "cancelled") {
        setUiState({ kind: "popup-closed", message: outcome.message });
      } else if (outcome.status === "popup-blocked") {
        setUiState({ kind: "blocked", message: outcome.message });
      } else {
        setUiState({ kind: "error", message: outcome.message });
      }
    });
  };

  const handleRedirectFallback = () => {
    clearRedirectError();
    setUiState({ kind: "loading" });
    void signInWithGoogleRedirect().catch((err) => {
      setUiState({
        kind: "error",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Could not start full-page Google sign-in.",
      });
    });
  };

  const handleEmulatorSignIn = () => {
    clearRedirectError();
    setEmulatorSubmitting(true);
    setUiState({ kind: "idle" });
    void signInWithEmulatorGoogle("owner@boxwise.test")
      .catch((err) => {
        setUiState({
          kind: "error",
          message:
            err instanceof Error && err.message
              ? err.message
              : "Could not sign in with Emulator Owner.",
        });
      })
      .finally(() => {
        setEmulatorSubmitting(false);
      });
  };

  const activeErrorMessage =
    uiState.kind === "error" ? uiState.message : redirectError;
  const isLoading = uiState.kind === "loading" || emulatorSubmitting;

  return (
    <View style={[styles.page, { backgroundColor: palette.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Image
              source={
                isDark
                  ? require("../assets/icon-dark-theme.png")
                  : require("../assets/icon-light-theme.png")
              }
              style={styles.brandIcon}
            />
            <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>Boxwise</Text>
          </View>
          <ThemeToggle />
        </View>

        <View style={styles.centerWrap}>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.cardHeader}>
              <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>
                Sign in to Boxwise
              </Text>
              <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
                Sign in with your Google account to access your home storage inventory.
              </Text>
            </View>

            {isEmbeddedWebView ? (
              <View
                testID="webview-warning-banner"
                accessibilityRole="alert"
                style={[
                  styles.noticeBox,
                  { backgroundColor: palette.accentTint, borderColor: palette.accent },
                ]}
              >
                <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
                  Open in Safari or Chrome
                </Text>
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  Google blocks sign-in inside embedded app browsers. Use the menu to open Boxwise in Safari or Chrome.
                </Text>
              </View>
            ) : null}

            {uiState.kind === "popup-closed" ? (
              <View
                testID="google-popup-closed-notice"
                style={[
                  styles.noticeBox,
                  { backgroundColor: palette.inset, borderColor: palette.border },
                ]}
              >
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  {uiState.message}
                </Text>
              </View>
            ) : null}

            {activeErrorMessage && uiState.kind !== "blocked" ? (
              <View
                testID="google-sign-in-error"
                accessibilityRole="alert"
                style={[
                  styles.noticeBox,
                  { backgroundColor: palette.inset, borderColor: palette.danger },
                ]}
              >
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.danger }]}>
                  {activeErrorMessage}
                </Text>
              </View>
            ) : null}

            {uiState.kind === "blocked" ? (
              <View
                testID="google-popup-blocked-state"
                style={[
                  styles.blockedCard,
                  { backgroundColor: palette.accentTint, borderColor: palette.accent },
                ]}
              >
                <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
                  Popup blocked by your browser
                </Text>
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  Allow popups for this site and try again, or continue with full-page Google sign-in.
                </Text>
                <View style={styles.blockedActions}>
                  <Button
                    label="Continue with full-page redirect"
                    variant="primary"
                    fullWidth
                    loading={isLoading}
                    onPress={handleRedirectFallback}
                    testID="google-redirect-fallback-btn"
                  />
                  <Button
                    label="Try popup again"
                    variant="secondary"
                    fullWidth
                    disabled={isLoading}
                    onPress={handlePopupSignIn}
                    testID="google-retry-popup-btn"
                  />
                </View>
              </View>
            ) : (
              <View style={styles.actionBlock}>
                <Button
                  label="Sign in with Google"
                  variant="primary"
                  fullWidth
                  loading={uiState.kind === "loading"}
                  disabled={emulatorSubmitting}
                  onPress={handlePopupSignIn}
                  testID="google-sign-in-btn"
                />
                {uiState.kind === "loading" ? (
                  <Text
                    testID="google-sign-in-loading"
                    style={[TYPOGRAPHY.bodySecondary, styles.loadingText, { color: palette.textSecondary }]}
                  >
                    Waiting for Google sign-in…
                  </Text>
                ) : null}
              </View>
            )}

            {isEmulatorMode ? (
              <View
                style={[
                  styles.emulatorBanner,
                  { backgroundColor: palette.accentTint, borderColor: palette.accent },
                ]}
              >
                <Badge label="Local Emulator Mode" variant="accent" />
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  Firebase Auth Emulator active on port 9099.
                </Text>
                <Button
                  label="Sign in as Emulator Owner (owner@boxwise.test)"
                  variant="secondary"
                  fullWidth
                  loading={emulatorSubmitting}
                  disabled={uiState.kind === "loading"}
                  onPress={handleEmulatorSignIn}
                  testID="emulator-google-sign-in-btn"
                />
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    minHeight: "100%",
  },
  scrollContent: {
    flexGrow: 1,
    padding: SPACING.xl,
    maxWidth: 1180,
    width: "100%",
    alignSelf: "center",
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
    flexWrap: "wrap",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + 2,
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: RADII.button,
  },
  centerWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: SPACING.xxl,
  },
  card: {
    width: "100%",
    maxWidth: 460,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  cardHeader: {
    gap: SPACING.sm,
  },
  actionBlock: {
    gap: SPACING.sm,
  },
  loadingText: {
    textAlign: "center",
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  blockedCard: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  blockedActions: {
    gap: SPACING.sm,
  },
  emulatorBanner: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
});
