import * as Linking from "expo-linking";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { Platform } from "react-native";
import {
  resolveFirebaseClientConfig,
  type FirebaseClientEnv,
  type ResolvedFirebaseClientConfig,
} from "./firebaseConfig";

// Read every EXPO_PUBLIC_* variable with literal dot-notation so Expo Metro
// statically inlines them during production web/native bundling.
const rawEnv: FirebaseClientEnv = {
  EXPO_PUBLIC_FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  EXPO_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
  EXPO_PUBLIC_USE_EMULATORS: process.env.EXPO_PUBLIC_USE_EMULATORS,
  EXPO_PUBLIC_AUTH_EMULATOR_URL: process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL,
  EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST: process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST,
  EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT: process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT,
};

let resolvedConfig: ResolvedFirebaseClientConfig | null = null;
let configError: string | null = null;

try {
  resolvedConfig = resolveFirebaseClientConfig(rawEnv);
} catch (err) {
  configError =
    err instanceof Error
      ? err.message
      : "Missing required Firebase web configuration. Check .env.example.";
  console.error("[Boxwise] Firebase configuration error:", configError);
}

export const firebaseConfigError: string | null = configError;
export const isEmulatorMode = resolvedConfig?.isEmulatorMode ?? false;
export const EMULATOR_AUTH_URL = resolvedConfig?.emulatorAuthUrl ?? "http://127.0.0.1:9099";
export const EMULATOR_FIRESTORE_HOST = resolvedConfig?.emulatorFirestoreHost ?? "127.0.0.1";
export const EMULATOR_FIRESTORE_PORT = resolvedConfig?.emulatorFirestorePort ?? 8080;
export const FIREBASE_PROJECT_ID =
  resolvedConfig?.firebaseConfig.projectId ?? "unconfigured-boxwise";

export const firebaseApp: FirebaseApp | null = resolvedConfig
  ? getApps().length
    ? getApp()
    : initializeApp(resolvedConfig.firebaseConfig)
  : null;

export const auth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
export const db: Firestore | null = firebaseApp ? getFirestore(firebaseApp) : null;

let authEmulatorConnected = false;
let firestoreEmulatorConnected = false;

if (isEmulatorMode && auth && db) {
  if (!authEmulatorConnected) {
    try {
      connectAuthEmulator(auth, EMULATOR_AUTH_URL, { disableWarnings: true });
      authEmulatorConnected = true;
    } catch {
      // Ignore duplicate connection attempts under Fast Refresh
    }
  }
  if (!firestoreEmulatorConnected) {
    try {
      connectFirestoreEmulator(db, EMULATOR_FIRESTORE_HOST, EMULATOR_FIRESTORE_PORT);
      firestoreEmulatorConnected = true;
    } catch {
      // Ignore duplicate connection attempts under Fast Refresh
    }
  }
}

export function getSignInActionUrl(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/auth/callback`;
  }
  return Linking.createURL("/auth/callback");
}
