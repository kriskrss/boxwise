import { Play_400Regular, Play_700Bold } from "@expo-google-fonts/play";
import {
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { useFonts } from "expo-font";
import { Slot, useRootNavigationState, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Button } from "../src/components";
import { AuthProvider, useAuth } from "../src/hooks/useAuth";
import { firebaseConfigError } from "../src/lib/firebase";
import { SPACING, ThemeProvider, TYPOGRAPHY, useTheme } from "../src/theme/ThemeContext";

void SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore on platforms where splash auto-hide is unavailable
});

function FullScreenStatus({
  message,
  error,
  onRetry,
  onSignOut,
  testID,
}: {
  message: string;
  error?: string | null;
  onRetry?: () => void;
  onSignOut?: () => void;
  testID?: string;
}) {
  const { palette } = useTheme();
  return (
    <View testID={testID} style={[styles.statusScreen, { backgroundColor: palette.canvas }]}>
      <Image
        source={require("../assets/splash-icon.png")}
        style={styles.statusLogo}
        resizeMode="contain"
      />
      <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>Boxwise</Text>
      {error ? (
        <View style={styles.errorActions}>
          <Text style={[TYPOGRAPHY.bodyPrimary, styles.centerText, { color: palette.danger }]}>
            {error}
          </Text>
          <View style={styles.buttonRow}>
            {onRetry ? <Button label="Retry" variant="primary" onPress={onRetry} /> : null}
            {onSignOut ? <Button label="Sign out" variant="secondary" onPress={onSignOut} /> : null}
          </View>
        </View>
      ) : (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            {message}
          </Text>
        </View>
      )}
    </View>
  );
}

function AuthGate() {
  const { user, space, loading, bootstrapping, bootstrapError, retryBootstrap, signOut } =
    useAuth();
  const { mode } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();

  const firstSegment = segments[0];
  const isSignInRoute = firstSegment === "sign-in";
  const isAuthCallbackRoute = firstSegment === "auth";
  const isPublicAuthRoute = isSignInRoute || isAuthCallbackRoute;
  const navigationReady = Boolean(rootNavigationState?.key);

  useEffect(() => {
    if (!navigationReady || loading) {
      return;
    }

    if (!user) {
      if (!isPublicAuthRoute) {
        router.replace("/sign-in");
      }
      return;
    }

    if (space && isSignInRoute) {
      router.replace("/");
    }
  }, [navigationReady, loading, user, space, isPublicAuthRoute, isSignInRoute, router]);

  let content: React.ReactNode;
  if (firebaseConfigError) {
    content = (
      <FullScreenStatus
        message="Firebase configuration required"
        error={firebaseConfigError}
        testID="firebase-config-error"
      />
    );
  } else if (loading) {
    content = <FullScreenStatus message="Checking session…" />;
  } else if (!user && !isPublicAuthRoute) {
    content = <FullScreenStatus message="Redirecting to sign-in…" />;
  } else if (user && !space && !isAuthCallbackRoute) {
    if (bootstrapError && !bootstrapping) {
      content = (
        <FullScreenStatus
          message="Unable to initialize your space"
          error={bootstrapError}
          onRetry={() => void retryBootstrap()}
          onSignOut={() => void signOut()}
        />
      );
    } else {
      content = <FullScreenStatus message="Preparing your Boxwise space…" />;
    }
  } else {
    content = <Slot />;
  }

  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      {content}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Play_400Regular,
    Play_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <AuthGate />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  statusScreen: {
    flex: 1,
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  statusLogo: {
    width: 84,
    height: 84,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  errorActions: {
    alignItems: "center",
    gap: SPACING.md,
    maxWidth: 420,
  },
  buttonRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  centerText: {
    textAlign: "center",
  },
});
