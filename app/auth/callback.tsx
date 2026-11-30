import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import { Button, WorkshopInput } from "../../src/components";
import { useAuth } from "../../src/hooks/useAuth";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthCallbackScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const linkingUrl = Linking.useURL();
  const { isEmailSignInLinkUrl, getStoredSignInEmail, completeSignInLink } = useAuth();

  const [status, setStatus] = useState<"verifying" | "needs-email" | "error">("verifying");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manualEmail, setManualEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const attemptedUrlRef = useRef<string | null>(null);
  const activeUrl =
    Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : linkingUrl;

  const finalizeWithEmail = useCallback(
    async (email: string, href: string) => {
      setSubmitting(true);
      setErrorMessage(null);
      try {
        await completeSignInLink(email, href);
        router.replace("/");
      } catch (err) {
        setStatus("error");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "This sign-in link could not be verified or has expired.",
        );
      } finally {
        setSubmitting(false);
      }
    },
    [completeSignInLink, router],
  );

  useEffect(() => {
    if (!activeUrl) {
      return;
    }
    if (attemptedUrlRef.current === activeUrl) {
      return;
    }
    attemptedUrlRef.current = activeUrl;

    if (!isEmailSignInLinkUrl(activeUrl)) {
      setStatus("error");
      setErrorMessage("Invalid or incomplete sign-in link.");
      return;
    }

    let cancelled = false;
    void (async () => {
      const storedEmail = await getStoredSignInEmail();
      if (cancelled) return;
      if (!storedEmail) {
        setStatus("needs-email");
        return;
      }
      setStatus("verifying");
      await finalizeWithEmail(storedEmail, activeUrl);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeUrl, finalizeWithEmail, getStoredSignInEmail, isEmailSignInLinkUrl]);

  const handleManualSubmit = () => {
    if (!activeUrl) return;
    const trimmed = manualEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setErrorMessage("Enter the email address you requested this link with.");
      return;
    }
    setStatus("verifying");
    void finalizeWithEmail(trimmed, activeUrl);
  };

  return (
    <View style={[styles.page, { backgroundColor: palette.canvas }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        {status === "verifying" ? (
          <View style={styles.centered} testID="auth-callback-verifying">
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
              Completing sign-in
            </Text>
            <Text style={[TYPOGRAPHY.bodySecondary, styles.centerText, { color: palette.textSecondary }]}>
              Verifying your email link and preparing your Boxwise space…
            </Text>
          </View>
        ) : status === "needs-email" ? (
          <View style={styles.formBlock} testID="auth-callback-needs-email">
            <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
              Confirm your email
            </Text>
            <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
              It looks like you opened this link in a new browser or device. Enter your email address to finish signing in.
            </Text>
            <WorkshopInput
              label="Email address"
              placeholder="you@example.com"
              value={manualEmail}
              onChangeText={(v) => {
                setManualEmail(v);
                if (errorMessage) setErrorMessage(null);
              }}
              error={errorMessage}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              returnKeyType="done"
              onSubmitEditing={handleManualSubmit}
              testID="callback-email-input"
            />
            <Button
              label="Complete sign-in"
              variant="primary"
              fullWidth
              loading={submitting}
              onPress={handleManualSubmit}
              testID="callback-complete-btn"
            />
          </View>
        ) : (
          <View style={styles.formBlock} testID="auth-callback-error">
            <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
              Sign-in link unavailable
            </Text>
            <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.danger }]}>
              {errorMessage || "This sign-in link is invalid or has already been used."}
            </Text>
            <Button
              label="Back to sign-in"
              variant="primary"
              onPress={() => router.replace("/sign-in")}
              testID="back-to-sign-in-btn"
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    minHeight: "100%",
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.xl,
  },
  card: {
    width: "100%",
    maxWidth: 460,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
  },
  centered: {
    alignItems: "center",
    gap: SPACING.md,
  },
  centerText: {
    textAlign: "center",
  },
  formBlock: {
    gap: SPACING.md,
  },
});
