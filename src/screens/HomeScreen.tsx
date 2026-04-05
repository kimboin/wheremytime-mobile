import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import {
  clearActiveEventSession,
  getActiveEventSession,
  saveActiveEventSession,
  type ActiveEventSession,
} from "@/events/activeEventSession";
import { colors, radii } from "@/theme";

type EventItem = {
  id: number;
  occurrenceDate: string;
  startAt: string | null;
  endAt: string | null;
  isAllDay: boolean;
  title: string;
  minutes: number;
  targetLabel: string | null;
  activityName: string;
  activityColor: string | null;
};

function getUpcomingSortValue(event: EventItem) {
  const parsed = new Date(`${event.occurrenceDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return Number.MAX_SAFE_INTEGER;
  return parsed.getTime();
}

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

function getEventStartTime(event: EventItem) {
  if (!event.startAt) return null;
  const parsed = new Date(event.startAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function getEventEndTime(event: EventItem) {
  if (!event.endAt) return null;
  const parsed = new Date(event.endAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function compareByStart(left: EventItem, right: EventItem) {
  const leftStart = getEventStartTime(left)?.getTime() ?? getUpcomingSortValue(left);
  const rightStart = getEventStartTime(right)?.getTime() ?? getUpcomingSortValue(right);
  if (leftStart !== rightStart) return leftStart - rightStart;
  return left.id - right.id;
}

function formatDateTimeLabel(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "시간 미정";

  const date = toDateString(parsed);
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][parsed.getDay()];
  return `${date} (${weekday}) ${hours}:${minutes}`;
}

function formatElapsedMinutes(startedAt: string, nowTick: number) {
  const started = new Date(startedAt);
  if (Number.isNaN(started.getTime())) return null;

  const diffMs = Math.max(0, nowTick - started.getTime());
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}분 진행 중`;
  }

  return minutes === 0 ? `${hours}시간 진행 중` : `${hours}시간 ${minutes}분 진행 중`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading, me } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeSession, setActiveSession] = useState<ActiveEventSession | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [sessionNowTick, setSessionNowTick] = useState(() => Date.now());

  const todayKey = useMemo(() => toDateString(new Date()), []);
  const range = useMemo(() => {
    const start = new Date();
    start.setDate(start.getDate() - 1);
    const end = new Date();
    end.setDate(end.getDate() + 1);
    return {
      start: toDateString(start),
      end: toDateString(end),
    };
  }, []);
  const tomorrowKey = useMemo(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return toDateString(tomorrow);
  }, []);
  const yesterdayKey = useMemo(() => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return toDateString(yesterday);
  }, []);

  const nowTick = useMemo(() => Date.now(), [events]);
  const pastEvents = useMemo(
    () =>
      [...events]
        .filter((event) => {
          if (event.occurrenceDate === yesterdayKey) return true;
          if (event.occurrenceDate !== todayKey) return false;
          if (event.isAllDay) return false;

          const endTime = getEventEndTime(event);
          const startTime = getEventStartTime(event);
          const compareTime = endTime ?? startTime;
          return compareTime ? compareTime.getTime() < nowTick : false;
        })
        .sort(compareByStart),
    [events, nowTick, todayKey, yesterdayKey],
  );
  const upcomingEvents = useMemo(
    () =>
      [...events]
        .filter((event) => {
          if (event.occurrenceDate === tomorrowKey) return true;
          if (event.occurrenceDate !== todayKey) return false;
          if (event.isAllDay) return true;

          const endTime = getEventEndTime(event);
          const startTime = getEventStartTime(event);
          const compareTime = endTime ?? startTime;
          return compareTime ? compareTime.getTime() >= nowTick : true;
        })
        .sort(compareByStart),
    [events, nowTick, todayKey, tomorrowKey],
  );
  useEffect(() => {
    if (!isAuthenticated) return;

    void (async () => {
      try {
        setError(null);
        const data = await mobileApiClient.get<EventItem[]>(
          `/api/events?start=${range.start}&end=${range.end}`,
          "홈 일정을 불러오지 못했어요.",
        );
        setEvents(data);
      } catch (loadError) {
        setError(
          loadError instanceof Error ? loadError.message : "홈 일정을 불러오지 못했어요.",
        );
      }
    })();
  }, [isAuthenticated, range.end, range.start]);

  const loadActiveSession = useCallback(async () => {
    const session = await getActiveEventSession();
    setActiveSession(session);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadActiveSession();
    }, [loadActiveSession]),
  );

  useEffect(() => {
    if (!activeSession) return;

    setSessionNowTick(Date.now());
    const timer = setInterval(() => {
      setSessionNowTick(Date.now());
    }, 1_000);

    return () => clearInterval(timer);
  }, [activeSession]);

  const handleQuickTrack = async () => {
    if (isTracking) return;

    setIsTracking(true);
    try {
      if (!activeSession) {
        const nextSession = { startedAt: new Date().toISOString() };
        await saveActiveEventSession(nextSession);
        setActiveSession(nextSession);
        return;
      }

      const endedAt = new Date().toISOString();
      const startedAtDate = new Date(activeSession.startedAt);
      const safeDate = Number.isNaN(startedAtDate.getTime())
        ? todayKey
        : toDateString(startedAtDate);

      router.push({
        pathname: "/event-editor",
        params: {
          compose: "1",
          date: safeDate,
          startAt: activeSession.startedAt,
          endAt: endedAt,
          draftMode: "timer",
        },
      });
    } finally {
      setIsTracking(false);
    }
  };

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
            try {
              setError(null);
              const data = await mobileApiClient.get<EventItem[]>(
                `/api/events?start=${range.start}&end=${range.end}`,
                "홈 일정을 불러오지 못했어요.",
              );
              setEvents(data);
            } catch (loadError) {
              setError(
                loadError instanceof Error ? loadError.message : "홈 일정을 불러오지 못했어요.",
              );
            }
            setIsRefreshing(false);
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Text style={styles.eyebrow}>WhereMyTime</Text>
      <Text style={styles.title}>{me?.nickname ?? me?.email ?? "사용자"}님</Text>
      <Text style={styles.todayLabel}>{formatDateWithWeekday(todayKey)}</Text>
      <Text style={styles.description}>이번 주 일정 흐름만 빠르게 보고, 상세 관리는 일정 탭에서 이어갑니다.</Text>

      <View style={styles.card}>
        <View style={styles.columns}>
          <View style={[styles.columnSection, styles.pastSection]}>
            <Text style={[styles.cardTitle, styles.pastCardTitle]}>지난 일정</Text>
            {pastEvents.slice(0, 4).map((event) => (
              <Pressable
                key={`past-${event.id}-${event.occurrenceDate}`}
                style={styles.eventRow}
                onPress={() =>
                  router.push({
                    pathname: "/event-editor",
                    params: {
                      date: event.occurrenceDate,
                      eventId: String(event.id),
                      occurrenceDate: event.occurrenceDate,
                    },
                  })
                }
              >
                <View style={styles.eventRowContent}>
                  <Text style={[styles.eventTitle, styles.pastEventTitle]}>{event.title}</Text>
                  <Text style={[styles.eventMeta, styles.pastEventMeta]}>
                    {formatDateWithWeekday(event.occurrenceDate)}
                  </Text>
                  <Text style={[styles.eventMeta, styles.pastEventMeta]}>
                    {event.targetLabel ? `${event.targetLabel} · ` : ""}
                    {event.activityName}
                  </Text>
                </View>
                <View
                  style={[
                    styles.dot,
                    styles.pastDot,
                    { backgroundColor: event.activityColor ?? colors.borderStrong },
                  ]}
                />
              </Pressable>
            ))}
            {pastEvents.length === 0 ? (
              <Text style={[styles.eventMeta, styles.pastEventMeta]}>
                어제부터 지금까지 지난 일정이 없습니다.
              </Text>
            ) : null}
          </View>

          <View style={styles.columnDivider} />

          <View style={styles.columnSection}>
            <Text style={styles.cardTitle}>다가오는 일정</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {upcomingEvents.slice(0, 4).map((event) => (
              <Pressable
                key={`${event.id}-${event.occurrenceDate}`}
                style={styles.eventRow}
                onPress={() =>
                  router.push({
                    pathname: "/event-editor",
                    params: {
                      date: event.occurrenceDate,
                      eventId: String(event.id),
                      occurrenceDate: event.occurrenceDate,
                    },
                  })
                }
              >
                <View style={styles.eventRowContent}>
                  <Text style={styles.eventTitle}>{event.title}</Text>
                  <Text style={styles.eventMeta}>{formatDateWithWeekday(event.occurrenceDate)}</Text>
                  <Text style={styles.eventMeta}>
                    {event.targetLabel ? `${event.targetLabel} · ` : ""}
                    {event.activityName}
                  </Text>
                </View>
                <View style={[styles.dot, { backgroundColor: event.activityColor ?? colors.primary }]} />
              </Pressable>
            ))}
            {upcomingEvents.length === 0 ? (
              <Text style={styles.eventMeta}>다가오는 일정이 없습니다.</Text>
            ) : null}
          </View>
        </View>
      </View>

      <View style={styles.quickActionRow}>
        <Pressable
          style={[
            styles.quickActionButton,
            activeSession ? styles.stopButton : styles.startButton,
            isTracking ? styles.quickActionButtonDisabled : null,
          ]}
          onPress={handleQuickTrack}
          disabled={isTracking}
        >
          <Text style={styles.quickActionButtonText}>
            {activeSession
              ? isTracking
                ? "종료 중..."
                : "일정 종료"
              : isTracking
                ? "시작 중..."
                : "일정 시작"}
          </Text>
        </Pressable>
      </View>
      <Text style={styles.sessionHint}>
        {activeSession
          ? `${formatElapsedMinutes(activeSession.startedAt, sessionNowTick) ?? "진행 중"} · 시작 ${formatDateTimeLabel(activeSession.startedAt)}`
          : "시작을 누르면 현재 시각을 기록하고, 종료 후 상세 내용을 입력합니다."}
      </Text>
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
  quickActionRow: {
    marginTop: 18,
    flexDirection: "row",
    gap: 10,
  },
  quickActionButton: {
    flex: 1,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  quickActionButtonDisabled: {
    opacity: 0.72,
  },
  startButton: {
    backgroundColor: colors.primary,
  },
  stopButton: {
    backgroundColor: colors.danger,
  },
  quickActionButtonText: {
    textAlign: "center",
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 15,
  },
  sessionHint: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textSoft,
  },
  columns: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  card: {
    marginTop: 22,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
  },
  columnSection: {
    flex: 1,
  },
  pastSection: {
    opacity: 0.72,
  },
  columnDivider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: colors.border,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  pastCardTitle: {
    color: colors.textSoft,
  },
  eventRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  eventRowContent: {
    flex: 1,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  pastEventTitle: {
    color: colors.textSoft,
  },
  eventMeta: {
    marginTop: 4,
    fontSize: 14,
    color: colors.textSoft,
  },
  pastEventMeta: {
    color: colors.textMuted,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 999,
  },
  pastDot: {
    opacity: 0.65,
  },
  error: {
    marginTop: 12,
    color: colors.danger,
    fontSize: 14,
  },
  primaryButton: {
    marginTop: 18,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    paddingVertical: 14,
  },
  primaryButtonText: {
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
  },
});
