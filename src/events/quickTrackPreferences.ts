import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const QUICK_TRACK_ACTIVITY_KEY = "wheremytime_quick_track_activity_id";

function getWebStorage() {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

export async function getPreferredQuickTrackActivityId() {
  try {
    const raw =
      Platform.OS === "web"
        ? getWebStorage()?.getItem(QUICK_TRACK_ACTIVITY_KEY) ?? null
        : await SecureStore.getItemAsync(QUICK_TRACK_ACTIVITY_KEY);

    if (!raw) return null;

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch (error) {
    console.error("[events] getPreferredQuickTrackActivityId failed", error);
    return null;
  }
}

export async function savePreferredQuickTrackActivityId(activityId: number) {
  const value = String(activityId);

  try {
    if (Platform.OS === "web") {
      getWebStorage()?.setItem(QUICK_TRACK_ACTIVITY_KEY, value);
      return;
    }

    await SecureStore.setItemAsync(QUICK_TRACK_ACTIVITY_KEY, value);
  } catch (error) {
    console.error("[events] savePreferredQuickTrackActivityId failed", error);
  }
}
