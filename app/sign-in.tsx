import React, { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Button, ThemeToggle, WorkshopInput } from "../src/components";
import { useAuth } from "../src/hooks/useAuth";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../src/theme/ThemeContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignInScreen() {
  const { palette, isDark } = useTheme();
  const { sendSignInLink, isEmulatorMode } = useAuth();

  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSendLink = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await sendSignInLink(trimmed);
      setSentTo(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send sign-in link.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.page, { backgroundColor: palette.canvas }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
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
                {sentTo ? "Check your email" : "Sign in to Boxwise"}
              </Text>
              <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
                {sentTo
                  ? `We sent a passwordless sign-in link to ${sentTo}. Open the link to access your storage space.`
                  : "Enter your email address and we will send a one-click sign-in link — no password required."}
              </Text>
            </View>

            {isEmulatorMode ? (
              <View
                style={[
                  styles.emulatorBanner,
                  { backgroundColor: palette.accentTint, borderColor: palette.accent },
                ]}
              >
                <Badge label="Local Emulator Mode" variant="accent" />
                <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                  Sign-in links are delivered to the local Firebase Auth Emulator inbox (port 9099).
                </Text>
              </View>
            ) : null}

            {sentTo ? (
              <View style={styles.sentBlock} testID="check-your-email-state">
                <View
                  style={[
                    styles.sentEmailBox,
                    { backgroundColor: palette.inset, borderColor: palette.border },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                    Waiting for confirmation link for:
                  </Text>
                  <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
                    {sentTo}
                  </Text>
                </View>

                {error ? (
                  <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.danger }]}>
                    {error}
                  </Text>
                ) : null}

                <View style={styles.sentActions}>
                  <Button
                    label="Resend link"
                    variant="primary"
                    loading={submitting}
                    onPress={() => void handleSendLink()}
                    testID="resend-sign-in-link-btn"
                  />
                  <Button
                    label="Use a different email"
                    variant="secondary"
                    onPress={() => {
                      setSentTo(null);
                      setError(null);
                    }}
                    testID="change-email-btn"
                  />
                </View>
              </View>
            ) : (
              <View style={styles.formBlock}>
                <WorkshopInput
                  label="Email address"
                  placeholder="you@example.com"
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    if (error) setError(null);
                  }}
                  error={error}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  returnKeyType="send"
                  onSubmitEditing={() => void handleSendLink()}
                  testID="sign-in-email-input"
                />
                <Button
                  label="Send sign-in link"
                  variant="primary"
                  fullWidth
                  loading={submitting}
                  onPress={() => void handleSendLink()}
                  testID="send-sign-in-link-btn"
                />
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  emulatorBanner: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.xs + 2,
  },
  formBlock: {
    gap: SPACING.md,
  },
  sentBlock: {
    gap: SPACING.md,
  },
  sentEmailBox: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  sentActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
});
