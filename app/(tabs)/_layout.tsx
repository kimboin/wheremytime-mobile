import { Tabs } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

export default function TabsLayout() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
      <Tabs
        screenOptions={{
          headerShown: false,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "홈",
          }}
        />
        <Tabs.Screen
          name="events"
          options={{
            title: "일정",
          }}
        />
        <Tabs.Screen
          name="targets"
          options={{
            title: "대상",
          }}
        />
        <Tabs.Screen
          name="stats"
          options={{
            title: "통계",
          }}
        />
        <Tabs.Screen
          name="me"
          options={{
            title: "설정",
          }}
        />
      </Tabs>
    </SafeAreaView>
  );
}
