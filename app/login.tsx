import { Redirect } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";

export default function LoginScreen() {
  const { isAuthenticated, isLoading, loginAsTestUser, loginWithGoogle, loginWithKakao } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isTestSubmitting, setIsTestSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [isKakaoSubmitting, setIsKakaoSubmitting] = useState(false);

  const isAnySubmitting = isTestSubmitting || isGoogleSubmitting || isKakaoSubmitting;

  const handleTestLogin = async () => {
    setIsTestSubmitting(true);
    setError(null);

    try {
      await loginAsTestUser();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "테스트 로그인에 실패했어요.",
      );
    } finally {
      setIsTestSubmitting(false);
    }
  };

  if (!isLoading && isAuthenticated) {
    return <Redirect href="/(tabs)" />;
  }

  const handleGoogleLogin = async () => {
    setIsGoogleSubmitting(true);
    setError(null);

    try {
      await loginWithGoogle();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Google 로그인에 실패했어요.",
      );
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  const handleKakaoLogin = async () => {
    setIsKakaoSubmitting(true);
    setError(null);

    try {
      await loginWithKakao();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "카카오 로그인에 실패했어요.",
      );
    } finally {
      setIsKakaoSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>로그인</Text>
      <Text style={styles.description}>
        카카오 또는 Google 계정으로 로그인할 수 있습니다.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.testButton, isTestSubmitting ? styles.buttonDisabled : null]}
        onPress={handleTestLogin}
        disabled={isAnySubmitting}
      >
        <Text style={styles.testButtonText}>
          {isTestSubmitting ? "테스트 계정 준비 중..." : "테스트용 로그인"}
        </Text>
      </Pressable>
      <Pressable
        style={[styles.secondaryButton, isGoogleSubmitting ? styles.buttonDisabled : null]}
        onPress={handleGoogleLogin}
        disabled={isAnySubmitting}
      >
        <Text style={styles.secondaryButtonText}>
          {isGoogleSubmitting ? "Google로 이동 중..." : "Google로 계속하기"}
        </Text>
      </Pressable>
      <Pressable
        style={[styles.kakaoButton, isKakaoSubmitting ? styles.buttonDisabled : null]}
        onPress={handleKakaoLogin}
        disabled={isAnySubmitting}
      >
        <Text style={styles.kakaoButtonText}>
          {isKakaoSubmitting ? "카카오로 이동 중..." : "카카오로 계속하기"}
        </Text>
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
    fontSize: 30,
    fontWeight: "700",
    color: "#151b4a",
  },
  description: {
    marginTop: 10,
    marginBottom: 20,
    fontSize: 15,
    lineHeight: 22,
    color: "#4f4a77",
  },
  error: {
    marginBottom: 12,
    color: "#a14b1e",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  testButton: {
    borderRadius: 16,
    backgroundColor: "#151b4a",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  testButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  secondaryButton: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#151b4a",
    backgroundColor: "#ffffff",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: "#151b4a",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  kakaoButton: {
    marginTop: 12,
    borderRadius: 16,
    backgroundColor: "#fee500",
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  kakaoButtonText: {
    color: "#191919",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
});
