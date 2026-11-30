import * as Linking from "expo-linking";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { Platform } from "react-native";

const configuredApiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim();

export const isEmulatorMode =
  process.env.EXPO_PUBLIC_USE_EMULATORS === "true" || !configuredApiKey;

export const EMULATOR_AUTH_URL =
  process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL?.trim() || "http://127.0.0.1:9099";

export const EMULATOR_FIRESTORE_HOST =
  process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST?.trim() || "127.0.0.1";

export const EMULATOR_FIRESTORE_PORT = Number(
  process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT?.trim() || "8080",
);

export const FIREBASE_PROJECT_ID =
  process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "demo-boxwise";

const firebaseConfig = {
  apiKey: configuredApiKey || "demo-boxwise-api-key",
  authDomain:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ||
    `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
  projectId: FIREBASE_PROJECT_ID,
  appId:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() ||
    "1:000000000000:web:demo-boxwise",
};

export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);

let authEmulatorConnected = false;
let firestoreEmulatorConnected = false;

if (isEmulatorMode) {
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
