import { Redirect } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function MyInfoScreen() {
  const { isAuthenticated, isLoading, me, refreshMe, logout } = useAuth();

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>내 정보</Text>
      {isLoading ? <Text style={styles.description}>불러오는 중...</Text> : null}
      {me ? (
        <View style={styles.card}>
          <Text style={styles.label}>이메일</Text>
          <Text style={styles.value}>{me.email ?? "-"}</Text>
          <Text style={styles.label}>닉네임</Text>
          <Text style={styles.value}>{me.nickname ?? "-"}</Text>
          <Text style={styles.label}>시간대</Text>
          <Text style={styles.value}>{me.timeZone ?? "-"}</Text>
          <Text style={styles.label}>가입일</Text>
          <Text style={styles.value}>{formatDateTime(me.createdAt)}</Text>
        </View>
      ) : null}
      <Pressable style={styles.button} onPress={refreshMe}>
        <Text style={styles.buttonText}>새로고침</Text>
      </Pressable>
      <Pressable style={[styles.button, styles.logoutButton]} onPress={logout}>
        <Text style={[styles.buttonText, styles.logoutText]}>로그아웃</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: 24,
  },
  title: {
    fontSize: 30,
    fontWeight: "700",
    color: colors.text,
  },
  description: {
    marginTop: 10,
    color: colors.textSoft,
    fontSize: 15,
  },
  card: {
    marginTop: 20,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 18,
    gap: 8,
  },
  label: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
  },
  value: {
    fontSize: 16,
    color: colors.text,
  },
  button: {
    marginTop: 14,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  buttonText: {
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
  logoutButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoutText: {
    color: colors.text,
  },
});
