import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const AUTH_TOKEN_KEY = "wheremytime_auth_token";

function getWebStorage() {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

export function getAuthToken() {
  if (Platform.OS === "web") {
    return Promise.resolve(getWebStorage()?.getItem(AUTH_TOKEN_KEY) ?? null);
  }
  return SecureStore.getItemAsync(AUTH_TOKEN_KEY).catch((error) => {
    console.error("[auth] getAuthToken failed", error);
    return null;
  });
}

export function saveAuthToken(token: string) {
  if (Platform.OS === "web") {
    getWebStorage()?.setItem(AUTH_TOKEN_KEY, token);
    return Promise.resolve();
  }
  return SecureStore.setItemAsync(AUTH_TOKEN_KEY, token).catch((error) => {
    console.error("[auth] saveAuthToken failed", error);
  });
}

export function clearAuthToken() {
  if (Platform.OS === "web") {
    getWebStorage()?.removeItem(AUTH_TOKEN_KEY);
    return Promise.resolve();
  }
  return SecureStore.deleteItemAsync(AUTH_TOKEN_KEY).catch((error) => {
    console.error("[auth] clearAuthToken failed", error);
  });
}
