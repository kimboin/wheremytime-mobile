import { AuthProvider } from "@/auth/AuthProvider";
import { Stack } from "expo-router";
import { enableScreens } from "react-native-screens";
import { SafeAreaProvider } from "react-native-safe-area-context";

enableScreens(false);

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ title: "로그인" }} />
          <Stack.Screen name="my-info" options={{ title: "내 정보" }} />
          <Stack.Screen name="relation-types" options={{ title: "관계" }} />
          <Stack.Screen name="activities" options={{ title: "활동" }} />
          <Stack.Screen
            name="event-editor"
            options={{
              headerShown: false,
              presentation: "modal",
              animation: "slide_from_bottom",
            }}
          />
          <Stack.Screen
            name="events-day"
            options={{
              headerShown: false,
              presentation: "card",
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="target-editor"
            options={{
              headerShown: false,
              presentation: "modal",
              animation: "slide_from_bottom",
            }}
          />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
