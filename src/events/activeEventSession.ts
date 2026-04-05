import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const ACTIVE_EVENT_SESSION_KEY = "wheremytime_active_event_session";

export type ActiveEventSession = {
  startedAt: string;
};

function getWebStorage() {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

export async function getActiveEventSession() {
  try {
    const raw =
      Platform.OS === "web"
        ? getWebStorage()?.getItem(ACTIVE_EVENT_SESSION_KEY) ?? null
        : await SecureStore.getItemAsync(ACTIVE_EVENT_SESSION_KEY);

    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<ActiveEventSession>;
    if (typeof parsed.startedAt !== "string" || !parsed.startedAt) {
      return null;
    }

    return { startedAt: parsed.startedAt };
  } catch (error) {
    console.error("[events] getActiveEventSession failed", error);
    return null;
  }
}

export async function saveActiveEventSession(session: ActiveEventSession) {
  const payload = JSON.stringify(session);

  try {
    if (Platform.OS === "web") {
      getWebStorage()?.setItem(ACTIVE_EVENT_SESSION_KEY, payload);
      return;
    }

    await SecureStore.setItemAsync(ACTIVE_EVENT_SESSION_KEY, payload);
  } catch (error) {
    console.error("[events] saveActiveEventSession failed", error);
  }
}

export async function clearActiveEventSession() {
  try {
    if (Platform.OS === "web") {
      getWebStorage()?.removeItem(ACTIVE_EVENT_SESSION_KEY);
      return;
    }

    await SecureStore.deleteItemAsync(ACTIVE_EVENT_SESSION_KEY);
  } catch (error) {
    console.error("[events] clearActiveEventSession failed", error);
  }
}
