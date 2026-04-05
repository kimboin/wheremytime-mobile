import { Redirect } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";

export default function IndexScreen() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <View style={{ flex: 1 }} />;
  }

  return <Redirect href={isAuthenticated ? "/(tabs)" : "/login"} />;
}
