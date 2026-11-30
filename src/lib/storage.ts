import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const memoryFallback = new Map<string, string>();

function getWebStorage(): Storage | null {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export async function getStorageItem(key: string): Promise<string | null> {
  const webStorage = getWebStorage();
  if (webStorage) {
    return webStorage.getItem(key);
  }
  if (Platform.OS === "web") {
    return memoryFallback.get(key) ?? null;
  }
  return AsyncStorage.getItem(key);
}

export async function setStorageItem(key: string, value: string): Promise<void> {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.setItem(key, value);
    return;
  }
  if (Platform.OS === "web") {
    memoryFallback.set(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

export async function removeStorageItem(key: string): Promise<void> {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.removeItem(key);
    return;
  }
  if (Platform.OS === "web") {
    memoryFallback.delete(key);
    return;
  }
  await AsyncStorage.removeItem(key);
}
