import { Redirect } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import type { DimensionValue } from "react-native";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

type Summary = {
  totalMinutes: number;
  eventCount: number;
  topTarget: { id: number; label: string; minutes: number } | null;
  topActivity: { id: number; name: string; minutes: number } | null;
};

type PeopleItem = {
  id: number;
  label: string;
  minutes: number;
  eventCount: number;
};

type ActivityStats = {
  totalMinutes: number;
  items: Array<{ id: number; name: string; minutes: number; eventCount: number; percentage: number }>;
};

type InactiveTargets = {
  thresholdDate: string;
  items: Array<{ id: number; label: string; lastEventDate: string | null; totalMinutes: number }>;
};

type TargetSummaryItem = {
  id: number;
  relationType: string | null;
};

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  return remain === 0 ? `${hours}시간` : `${hours}시간 ${remain}분`;
}

function getBarWidth(percentage: number): DimensionValue {
  return `${Math.max(8, Math.min(100, percentage))}%`;
}

export default function StatsScreen() {
  const { isAuthenticated, isLoading } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [people, setPeople] = useState<PeopleItem[]>([]);
  const [activities, setActivities] = useState<ActivityStats | null>(null);
  const [inactive, setInactive] = useState<InactiveTargets | null>(null);
  const [targets, setTargets] = useState<TargetSummaryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const relationSummaries = useMemo(() => {
    const counts = new Map<string, number>();

    for (const target of targets) {
      const key = target.relationType ?? "관계 없음";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .map(([name, count]) => ({ name, count }));
  }, [targets]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const load = async () => {
      try {
        const [summaryData, peopleData, activityData, inactiveData, targetData] = await Promise.all([
          mobileApiClient.get<Summary>("/api/stats/summary", "요약을 불러오지 못했어요."),
          mobileApiClient.get<PeopleItem[]>("/api/stats/rankings/people", "사람 통계를 불러오지 못했어요."),
          mobileApiClient.get<ActivityStats>("/api/stats/rankings/activities", "활동 통계를 불러오지 못했어요."),
          mobileApiClient.get<InactiveTargets>("/api/stats/inactive-targets", "뜸한 대상을 불러오지 못했어요."),
          mobileApiClient.get<TargetSummaryItem[]>("/api/targets", "대상 현황을 불러오지 못했어요."),
        ]);
        setSummary(summaryData);
        setPeople(peopleData);
        setActivities(activityData);
        setInactive(inactiveData);
        setTargets(targetData);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "통계를 불러오지 못했어요.");
      }
    };

    load();
  }, [isAuthenticated]);

  if (!isLoading && !isAuthenticated) return <Redirect href="/login" />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>통계</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>Insight</Text>
        <Text style={styles.heroTitle}>
          {summary?.topActivity?.name ?? "아직 활동 데이터가 없습니다"}
        </Text>
        <Text style={styles.heroBody}>
          이번 달 가장 많이 쌓인 활동과 대상을 한 눈에 확인합니다.
        </Text>
      </View>
      <View style={styles.grid}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>총 시간</Text>
          <Text style={styles.metricValue}>{formatMinutes(summary?.totalMinutes ?? 0)}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>총 일정</Text>
          <Text style={styles.metricValue}>{summary?.eventCount ?? 0}건</Text>
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>대상 현황</Text>
        <Text style={styles.meta}>총 {targets.length}명</Text>
        <View style={styles.summaryChips}>
          {relationSummaries.map((item) => (
            <View key={item.name} style={styles.summaryChip}>
              <Text style={styles.summaryChipLabel}>{item.name}</Text>
              <Text style={styles.summaryChipValue}>{item.count}명</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>가장 많이 만난 대상</Text>
        <Text style={styles.itemTitle}>{summary?.topTarget?.label ?? "-"}</Text>
        <Text style={styles.meta}>{summary?.topTarget ? formatMinutes(summary.topTarget.minutes) : "-"}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>사람 랭킹</Text>
        {people.map((item, index) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.itemTitle}>{index + 1}. {item.label}</Text>
            <Text style={styles.meta}>{formatMinutes(item.minutes)} · {item.eventCount}건</Text>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>활동 랭킹</Text>
        {activities?.items.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.itemTitle}>{item.name}</Text>
            <Text style={styles.meta}>{formatMinutes(item.minutes)} · {item.percentage}%</Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: getBarWidth(item.percentage) }]} />
            </View>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>뜸한 대상</Text>
        <Text style={styles.meta}>기준일: {inactive?.thresholdDate ?? "-"}</Text>
        {inactive?.items.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.itemTitle}>{item.label}</Text>
            <Text style={styles.meta}>마지막 일정: {item.lastEventDate ?? "없음"}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24, gap: 14 },
  title: { fontSize: 30, fontWeight: "700", color: colors.text },
  error: { marginTop: 12, color: colors.danger },
  heroCard: {
    marginTop: 14,
    borderRadius: radii.xl,
    backgroundColor: colors.secondary,
    padding: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "#f6ddff",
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
    color: "#f2ecff",
  },
  grid: { flexDirection: "row", gap: 12, marginTop: 14 },
  metricCard: { flex: 1, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, padding: 16 },
  metricLabel: { fontSize: 12, fontWeight: "700", color: colors.secondary },
  metricValue: { marginTop: 8, fontSize: 24, fontWeight: "700", color: colors.text },
  card: { marginTop: 14, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, padding: 16 },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: colors.text, marginBottom: 10 },
  summaryChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  summaryChip: {
    borderRadius: 999,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  summaryChipLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textSoft,
  },
  summaryChipValue: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  item: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#eef1ff" },
  itemTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  meta: { marginTop: 4, fontSize: 14, color: colors.textSoft },
  barTrack: {
    marginTop: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.surfaceSoft,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: colors.secondary,
  },
});
