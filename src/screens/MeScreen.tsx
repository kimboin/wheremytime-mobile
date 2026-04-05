import { Redirect, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

export default function MeScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>설정</Text>
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>Settings</Text>
        <Text style={styles.heroTitle}>앱 설정</Text>
        <Text style={styles.heroBody}>계정 정보와 관리 메뉴를 여기서 정리합니다.</Text>
      </View>
      {isLoading ? <Text style={styles.description}>불러오는 중...</Text> : null}
      <View style={styles.menuGroup}>
        <Pressable style={styles.menuItem} onPress={() => router.push("/my-info")}>
          <View>
            <Text style={styles.menuTitle}>내 정보</Text>
            <Text style={styles.menuBody}>이메일, 닉네임, 시간대, 가입일 확인</Text>
          </View>
          <Text style={styles.menuArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.menuItem} onPress={() => router.push("/relation-types")}>
          <View>
            <Text style={styles.menuTitle}>관계 관리</Text>
            <Text style={styles.menuBody}>관계 유형 정리와 순서 조정</Text>
          </View>
          <Text style={styles.menuArrow}>›</Text>
        </Pressable>
        <Pressable style={styles.menuItem} onPress={() => router.push("/activities")}>
          <View>
            <Text style={styles.menuTitle}>활동 관리</Text>
            <Text style={styles.menuBody}>활동 이름, 색상, 표시 여부 관리</Text>
          </View>
          <Text style={styles.menuArrow}>›</Text>
        </Pressable>
      </View>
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
  heroCard: {
    marginTop: 14,
    borderRadius: radii.xl,
    backgroundColor: colors.teal,
    padding: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "#c8fff2",
  },
  heroTitle: {
    marginTop: 8,
    fontSize: 24,
    fontWeight: "700",
    color: "#fff",
  },
  heroBody: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: "#d8fff7",
  },
  menuGroup: {
    marginTop: 20,
    gap: 8,
  },
  menuItem: {
    marginTop: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  menuBody: {
    marginTop: 4,
    fontSize: 13,
    color: colors.textSoft,
  },
  menuArrow: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.secondary,
  },
});
