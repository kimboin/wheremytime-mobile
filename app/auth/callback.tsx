import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { token, error } = useLocalSearchParams<{
    token?: string | string[];
    error?: string | string[];
  }>();
  const { completeSocialLogin } = useAuth();
  const [message, setMessage] = useState("로그인 정보를 확인하는 중...");

  useEffect(() => {
    const authToken = Array.isArray(token) ? token[0] : token;
    const authError = Array.isArray(error) ? error[0] : error;

    if (authError) {
      setMessage("Google 로그인에 실패했어요.");
      return;
    }

    if (!authToken) {
      setMessage("로그인 토큰이 없어요.");
      return;
    }

    let isActive = true;

    const complete = async () => {
      try {
        await completeSocialLogin(authToken);
        if (!isActive) return;
        router.replace("/(tabs)");
      } catch (completionError) {
        console.error("[auth] completeSocialLogin failed", completionError);
        if (!isActive) return;
        setMessage("세션을 저장하지 못했어요.");
      }
    };

    void complete();

    return () => {
      isActive = false;
    };
  }, [completeSocialLogin, error, router, token]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Google 로그인</Text>
      <Text style={styles.description}>{message}</Text>
      <Pressable style={styles.button} onPress={() => router.replace("/login")}>
        <Text style={styles.buttonText}>로그인 화면으로 돌아가기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: "center",
    backgroundColor: "#f5f7ff",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#151b4a",
  },
  description: {
    marginTop: 12,
    marginBottom: 24,
    fontSize: 15,
    lineHeight: 22,
    color: "#4f4a77",
  },
  button: {
    borderRadius: 16,
    backgroundColor: "#151b4a",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
});
