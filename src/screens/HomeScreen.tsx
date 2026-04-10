import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

type HomeSummaryTarget = {
  id: number;
  label: string;
  minutes: number;
  eventCount: number;
  lastEventDate: string | null;
};

type HomeSummaryActivity = {
  id: number;
  name: string;
  minutes: number;
  eventCount: number;
};

type HomeSummary = {
  recentWindowStart: string;
  recentWindowEnd: string;
  mostMetTarget: HomeSummaryTarget | null;
  mostTimeTarget: HomeSummaryTarget | null;
  mostActiveActivity: HomeSummaryActivity | null;
  leastActiveActivity: HomeSummaryActivity | null;
  overdueTarget: {
    id: number;
    label: string;
    lastEventDate: string | null;
    cycleLabel: string;
    dueDate: string | null;
    overdueDays: number | null;
  } | null;
};

function toDateString(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateWithWeekday(value: string) {
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;

  const weekday = ["일", "월", "화", "수", "목", "금", "토"][parsed.getDay()];
  return `${value} (${weekday})`;
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  return remain === 0 ? `${hours}시간` : `${hours}시간 ${remain}분`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading, me } = useAuth();
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const todayKey = toDateString(new Date());

  const loadSummary = useCallback(async () => {
    try {
      setError(null);
      const data = await mobileApiClient.get<HomeSummary>(
        "/api/home/summary",
        "홈 요약을 불러오지 못했어요.",
      );
      setSummary(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "홈 요약을 불러오지 못했어요.");
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    void loadSummary();
  }, [isAuthenticated, loadSummary]);

  if (isLoading) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.title}>불러오는 중...</Text>
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.eyebrow}>WhereMyTime</Text>
        <Text style={styles.title}>React Native 전환 스캐폴드</Text>
        <Text style={styles.description}>
          인증, API 클라이언트, 화면 구조를 순차적으로 이식하기 위한 모바일 시작점입니다.
        </Text>
        <Pressable style={styles.primaryButton} onPress={() => router.push("/login")}>
          <Text style={styles.primaryButtonText}>로그인 화면 보기</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={async () => {
            setIsRefreshing(true);
            await loadSummary();
            setIsRefreshing(false);
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Text style={styles.eyebrow}>WhereMyTime</Text>
      <Text style={styles.title}>{me?.nickname ?? me?.email ?? "사용자"}님</Text>
      <Text style={styles.todayLabel}>{formatDateWithWeekday(todayKey)}</Text>
      <Text style={styles.description}>
        최근 흐름과 연락 주기를 넘긴 대상을 분리해서 보여줍니다. 최근 30일 요약과 지금 챙겨야 할
        대상을 함께 확인할 수 있습니다.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>최근 30일 요약</Text>
        <Text style={styles.cardDescription}>
          {summary
            ? `${summary.recentWindowStart}부터 ${summary.recentWindowEnd}까지의 기록을 기준으로 자주 만난 대상과 활동 흐름을 요약합니다.`
            : "최근 30일 기록을 기준으로 자주 만난 대상과 활동 흐름을 요약합니다."}
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>가장 여러번 만난 대상</Text>
          <Text style={styles.summaryValue}>{summary?.mostMetTarget?.label ?? "-"}</Text>
          <Text style={styles.summaryMeta}>
            {summary?.mostMetTarget
              ? `${summary.mostMetTarget.eventCount}번`
              : "기록 없음"}
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>가장 시간을 많이 보낸 대상</Text>
          <Text style={styles.summaryValue}>{summary?.mostTimeTarget?.label ?? "-"}</Text>
          <Text style={styles.summaryMeta}>
            {summary?.mostTimeTarget
              ? `${formatMinutes(summary.mostTimeTarget.minutes)} · ${summary.mostTimeTarget.eventCount}번`
              : "기록 없음"}
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>가장 많이 가진 활동</Text>
          <Text style={styles.summaryValue}>{summary?.mostActiveActivity?.name ?? "-"}</Text>
          <Text style={styles.summaryMeta}>
            {summary?.mostActiveActivity
              ? `${formatMinutes(summary.mostActiveActivity.minutes)} · ${summary.mostActiveActivity.eventCount}건`
              : "기록 없음"}
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>가장 적은 활동</Text>
          <Text style={styles.summaryValue}>{summary?.leastActiveActivity?.name ?? "-"}</Text>
          <Text style={styles.summaryMeta}>
            {summary?.leastActiveActivity
              ? `${formatMinutes(summary.leastActiveActivity.minutes)} · ${summary.leastActiveActivity.eventCount}건`
              : "기록 없음"}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>주기 지난 대상</Text>
        <Text style={styles.cardDescription}>
          입력한 연락/만남 주기를 지난 대상 중, 가장 오래 전에 챙겨야 했던 사람을 먼저 보여줍니다.
        </Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>지금 가장 먼저 챙길 대상</Text>
          <Text style={styles.summaryValue}>{summary?.overdueTarget?.label ?? "-"}</Text>
          <Text style={styles.summaryMeta}>
            {summary?.overdueTarget
              ? `${summary.overdueTarget.cycleLabel} 주기 · 마지막 일정 ${summary.overdueTarget.lastEventDate ?? "없음"}`
              : "주기를 지난 대상이 없습니다."}
          </Text>
          {summary?.overdueTarget?.dueDate ? (
            <Text style={styles.summaryMeta}>
              기준일 {summary.overdueTarget.dueDate}
              {summary.overdueTarget.overdueDays !== null
                ? ` · ${summary.overdueTarget.overdueDays}일 지남`
                : ""}
            </Text>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: colors.bg,
  },
  centeredContainer: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: colors.bg,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 3,
    textTransform: "uppercase",
    color: colors.secondary,
  },
  title: {
    marginTop: 12,
    fontSize: 32,
    fontWeight: "700",
    color: colors.text,
  },
  description: {
    marginTop: 12,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textSoft,
  },
  todayLabel: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: "700",
    color: colors.secondary,
  },
  card: {
    marginTop: 22,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  cardDescription: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSoft,
  },
  summaryRow: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.secondary,
  },
  summaryValue: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  summaryMeta: {
    marginTop: 4,
    fontSize: 14,
    color: colors.textSoft,
  },
  error: {
    marginTop: 10,
    color: colors.danger,
  },
  primaryButton: {
    marginTop: 20,
    alignSelf: "flex-start",
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radii.md,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "600",
  },
});
