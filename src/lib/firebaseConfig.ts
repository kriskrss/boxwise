export const REQUIRED_FIREBASE_ENV_KEYS = [
  "EXPO_PUBLIC_FIREBASE_API_KEY",
  "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "EXPO_PUBLIC_FIREBASE_PROJECT_ID",
  "EXPO_PUBLIC_FIREBASE_APP_ID",
] as const;

export interface FirebaseClientEnv {
  EXPO_PUBLIC_FIREBASE_API_KEY?: string;
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?: string;
  EXPO_PUBLIC_FIREBASE_PROJECT_ID?: string;
  EXPO_PUBLIC_FIREBASE_APP_ID?: string;
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?: string;
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?: string;
  EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID?: string;
  EXPO_PUBLIC_USE_EMULATORS?: string;
  EXPO_PUBLIC_AUTH_EMULATOR_URL?: string;
  EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST?: string;
  EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT?: string;
}

export interface FirebaseWebOptions {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

export interface ResolvedFirebaseClientConfig {
  isEmulatorMode: boolean;
  firebaseConfig: FirebaseWebOptions;
  emulatorAuthUrl: string;
  emulatorFirestoreHost: string;
  emulatorFirestorePort: number;
}

export class FirebaseConfigError extends Error {
  constructor(
    public readonly missingKeys: string[],
    message: string,
  ) {
    super(message);
    this.name = "FirebaseConfigError";
  }
}

function cleanEnvValue(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function isPlaceholder(value: string): boolean {
  if (!value) {
    return true;
  }
  const lower = value.toLowerCase();
  if (/^<[^>]+>$/.test(value) || value.includes("<project-id>") || value.includes("<your-")) {
    return true;
  }
  if (/^your[-_]/.test(lower) || lower === "replace_me" || lower.includes("replace_me")) {
    return true;
  }
  return false;
}

/**
 * Resolves the Firebase Web SDK configuration from EXPO_PUBLIC_* environment
 * variables. Requires explicit `EXPO_PUBLIC_USE_EMULATORS=true` to fall back to
 * local demo emulator defaults; otherwise fails fast with an actionable error.
 */
export function resolveFirebaseClientConfig(env: FirebaseClientEnv): ResolvedFirebaseClientConfig {
  const useEmulators = cleanEnvValue(env.EXPO_PUBLIC_USE_EMULATORS).toLowerCase() === "true";

  const emulatorAuthUrl =
    cleanEnvValue(env.EXPO_PUBLIC_AUTH_EMULATOR_URL) || "http://127.0.0.1:9099";
  const emulatorFirestoreHost =
    cleanEnvValue(env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST) || "127.0.0.1";
  const rawPort = cleanEnvValue(env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT) || "8080";
  const parsedPort = Number(rawPort);
  const emulatorFirestorePort =
    Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 8080;

  if (useEmulators) {
    const projectId = cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID) || "demo-boxwise";
    return {
      isEmulatorMode: true,
      firebaseConfig: {
        apiKey: cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_API_KEY) || "demo-boxwise-api-key",
        authDomain:
          cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN) || `${projectId}.firebaseapp.com`,
        projectId,
        appId:
          cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_APP_ID) || "1:000000000000:web:demo-boxwise",
      },
      emulatorAuthUrl,
      emulatorFirestoreHost,
      emulatorFirestorePort,
    };
  }

  const missingKeys: string[] = [];
  for (const key of REQUIRED_FIREBASE_ENV_KEYS) {
    const val = cleanEnvValue(env[key]);
    if (isPlaceholder(val)) {
      missingKeys.push(key);
    }
  }

  if (missingKeys.length > 0) {
    throw new FirebaseConfigError(
      missingKeys,
      `Missing required Firebase web configuration: ${missingKeys.join(", ")}. Copy .env.example to .env and paste the firebaseConfig values from Firebase Console (Project Settings -> Your apps -> Web), or set EXPO_PUBLIC_USE_EMULATORS=true for local Firebase Emulators.`,
    );
  }

  const firebaseConfig: FirebaseWebOptions = {
    apiKey: cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_API_KEY),
    authDomain: cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN),
    projectId: cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID),
    appId: cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_APP_ID),
  };

  const storageBucket = cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET);
  if (!isPlaceholder(storageBucket)) {
    firebaseConfig.storageBucket = storageBucket;
  }

  const messagingSenderId = cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID);
  if (!isPlaceholder(messagingSenderId)) {
    firebaseConfig.messagingSenderId = messagingSenderId;
  }

  const measurementId = cleanEnvValue(env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID);
  if (!isPlaceholder(measurementId)) {
    firebaseConfig.measurementId = measurementId;
  }

  return {
    isEmulatorMode: false,
    firebaseConfig,
    emulatorAuthUrl,
    emulatorFirestoreHost,
    emulatorFirestorePort,
  };
}
