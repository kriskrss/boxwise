import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

/** Lazily initializes Firebase Admin on first request so offline OpenAPI/unit tests require no GCP config. */
export function getFirebaseApp(): App {
  return getApps().length > 0 ? getApp() : initializeApp();
}

export function getDb(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}
