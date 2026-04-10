import {
  Redirect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  type NativeScrollEvent,
  Pressable,
  RefreshControl,
  SafeAreaView as NativeSafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { clearActiveEventSession } from "@/events/activeEventSession";
import {
  getPreferredQuickTrackActivityId,
  savePreferredQuickTrackActivityId,
} from "@/events/quickTrackPreferences";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, radii } from "@/theme";

type EventItem = {
  id: number;
  occurrenceDate: string;
  targetId: number | null;
  activityTypeId: number;
  title: string;
  note: string | null;
  location: string | null;
  eventDate: string;
  startAt: string | null;
  endAt: string | null;
  isAllDay: boolean;
  travelTime: number;
  minutes: number;
  emotion: number | null;
  repeatRule: string | null;
  repeatEndType: string | null;
  repeatEndDate: string | null;
  targetLabel: string | null;
  activityName: string;
  activityColor: string | null;
};

type Activity = {
  id: number;
  name: string;
  color: string | null;
};

type Target = {
  id: number;
  label: string;
};

type CalendarDay = {
  key: string;
  date: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  eventCount: number;
  totalMinutes: number;
  eventTitles: Array<{
    title: string;
    color: string | null;
  }>;
};

const repeatRules = ["NONE", "DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "YEARLY"];
const repeatRuleLabels: Record<string, string> = {
  NONE: "반복 안 함",
  DAILY: "매일",
  WEEKLY: "매주",
  BIWEEKLY: "2주마다",
  MONTHLY: "매월",
  YEARLY: "매년",
};
const travelTimeOptions = [
  { value: "0", label: "없음" },
  { value: "5", label: "5분" },
  { value: "15", label: "15분" },
  { value: "30", label: "30분" },
  { value: "45", label: "45분" },
  { value: "60", label: "1시간" },
  { value: "90", label: "1시간 30분" },
  { value: "120", label: "2시간" },
] as const;

type SelectionSheet =
  | "activity"
  | "target"
  | "travelTime"
  | "repeat"
  | "repeatEndType"
  | "emotion"
  | "startDate"
  | "endDate"
  | "startTime"
  | "endTime"
  | "repeatEndDate";

type TimeDraft = {
  period: "AM" | "PM";
  hour: string;
  minute: string;
};

type WheelItem = {
  key: string;
  value: string;
};

type HourSlot = {
  hour: number;
  events: EventItem[];
};

function toDateString(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTime(value: string | null) {
  if (!value) return "시간 미정";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "시간 미정";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function formatInputDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return toDateString(date);
}

function formatInputTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatRepeatRuleLabel(value: string | null) {
  if (!value) return repeatRuleLabels.NONE;
  return repeatRuleLabels[value] ?? value;
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  return remain === 0 ? `${hours}시간` : `${hours}시간 ${remain}분`;
}

function getEventSortValue(event: EventItem) {
  if (event.isAllDay) return -1;
  if (!event.startAt) return Number.MAX_SAFE_INTEGER;
  const date = new Date(event.startAt);
  if (Number.isNaN(date.getTime())) return Number.MAX_SAFE_INTEGER;
  return date.getHours() * 60 + date.getMinutes();
}

function sortEventsByTime(events: EventItem[]) {
  return [...events].sort((left, right) => {
    if (left.isAllDay !== right.isAllDay) {
      return left.isAllDay ? -1 : 1;
    }

    const leftTime = getEventSortValue(left);
    const rightTime = getEventSortValue(right);
    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }

    return left.id - right.id;
  });
}

function getMonthTotalMinutes(value: Date) {
  const daysInMonth = new Date(value.getFullYear(), value.getMonth() + 1, 0).getDate();
  return daysInMonth * 24 * 60;
}

function getOccupiedMinutesForDay(events: EventItem[]) {
  if (events.some((event) => event.isAllDay)) {
    return 24 * 60;
  }

  const ranges = events
    .map((event) => {
      if (!event.startAt) return null;
      const start = new Date(event.startAt);
      if (Number.isNaN(start.getTime())) return null;

      const end = event.endAt ? new Date(event.endAt) : new Date(start.getTime() + event.minutes * 60_000);
      if (Number.isNaN(end.getTime())) return null;

      const startMinutes = start.getHours() * 60 + start.getMinutes();
      const endMinutes = end.getHours() * 60 + end.getMinutes();
      return {
        start: Math.max(0, Math.min(24 * 60, startMinutes)),
        end: Math.max(0, Math.min(24 * 60, endMinutes)),
      };
    })
    .filter((range): range is { start: number; end: number } => range !== null)
    .sort((left, right) => left.start - right.start);

  if (ranges.length === 0) {
    return 0;
  }

  let occupied = 0;
  let current = ranges[0];

  for (let index = 1; index < ranges.length; index += 1) {
    const next = ranges[index];
    if (next.start <= current.end) {
      current = {
        start: current.start,
        end: Math.max(current.end, next.end),
      };
      continue;
    }

    occupied += Math.max(0, current.end - current.start);
    current = next;
  }

  occupied += Math.max(0, current.end - current.start);
  return Math.min(24 * 60, occupied);
}

function getMonthRemainingMinutes(baseDate: Date, events: EventItem[]) {
  const daysInMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0).getDate();
  let remaining = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = toDateString(new Date(baseDate.getFullYear(), baseDate.getMonth(), day));
    const dayEvents = events.filter((event) => event.occurrenceDate === dateKey);
    remaining += 24 * 60 - getOccupiedMinutesForDay(dayEvents);
  }

  return Math.max(0, remaining);
}

function formatDateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("ko-KR", {
    month: "short",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function formatFullDateLabel(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

function formatShortDate(value: Date) {
  return `${value.getMonth() + 1}월 ${value.getDate()}일`;
}

function getWeekRangeLabel(dateString: string) {
  const selected = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(selected.getTime())) return "-";

  const start = new Date(selected);
  start.setDate(selected.getDate() - selected.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  return `${formatShortDate(start)} - ${formatShortDate(end)}`;
}

function getEventTimeWindow(event: EventItem) {
  if (event.isAllDay) {
    return { startMinutes: 0, endMinutes: 24 * 60 };
  }

  const start = event.startAt ? new Date(event.startAt) : null;
  const end = event.endAt ? new Date(event.endAt) : null;
  const startMinutes =
    start && !Number.isNaN(start.getTime())
      ? start.getHours() * 60 + start.getMinutes()
      : null;
  const endMinutes =
    end && !Number.isNaN(end.getTime())
      ? end.getHours() * 60 + end.getMinutes()
      : startMinutes;

  return {
    startMinutes: startMinutes ?? 0,
    endMinutes:
      endMinutes && endMinutes > (startMinutes ?? 0)
        ? endMinutes
        : Math.min((startMinutes ?? 0) + 60, 24 * 60),
  };
}

function buildHourlySchedule(events: EventItem[]): HourSlot[] {
  const timedEvents = events.filter((event) => !event.isAllDay);

  return Array.from({ length: 24 }, (_, hour) => {
    const slotStart = hour * 60;
    const slotEnd = slotStart + 60;

    return {
      hour,
      events: timedEvents.filter((event) => {
        const { startMinutes, endMinutes } = getEventTimeWindow(event);
        return startMinutes < slotEnd && endMinutes > slotStart;
      }),
    };
  });
}

function getTimelineEventStyle(event: EventItem) {
  const { startMinutes, endMinutes } = getEventTimeWindow(event);
  const safeEndMinutes = Math.max(endMinutes, startMinutes + 30);
  const top = (startMinutes / 60) * 64;
  const height = ((safeEndMinutes - startMinutes) / 60) * 64;

  return {
    top,
    height: Math.max(height, 48),
  };
}

function getTravelTimelineStyle(event: EventItem) {
  const { startMinutes } = getEventTimeWindow(event);
  const travelMinutes = Math.max(0, event.travelTime);
  const travelStartMinutes = Math.max(0, startMinutes - travelMinutes);
  const top = (travelStartMinutes / 60) * 64;
  const height = ((startMinutes - travelStartMinutes) / 60) * 64;

  return {
    top,
    height: Math.max(height, 24),
  };
}

function formatMonthTitle(value: Date) {
  return `${value.getFullYear()}년 ${value.getMonth() + 1}월`;
}

function addMonths(value: Date, amount: number) {
  return new Date(value.getFullYear(), value.getMonth() + amount, 1);
}

function getMonthRange(baseDate: Date) {
  const start = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  const end = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);

  return {
    start: toDateString(start),
    end: toDateString(end),
  };
}

function buildCalendarDays(baseDate: Date, events: EventItem[]): CalendarDay[] {
  const firstDay = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  const startOffset = firstDay.getDay();
  const start = new Date(firstDay);
  start.setDate(start.getDate() - startOffset);

  return Array.from({ length: 35 }, (_, index) => {
    const current = new Date(start);
    current.setDate(start.getDate() + index);
    const dateKey = toDateString(current);
    const dayEvents = sortEventsByTime(
      events.filter((event) => event.occurrenceDate === dateKey),
    );

    return {
      key: dateKey,
      date: current.getDate(),
      isCurrentMonth: current.getMonth() === baseDate.getMonth(),
      isToday: dateKey === toDateString(new Date()),
      eventCount: dayEvents.length,
      totalMinutes: dayEvents.reduce((sum, event) => sum + event.minutes, 0),
      eventTitles: dayEvents.slice(0, 3).map((event) => ({
        title: event.title,
        color: event.activityColor,
      })),
    };
  });
}

function parseTimeDraft(value: string) {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  const hours24 = match ? Number.parseInt(match[1], 10) : 9;
  const minute = match?.[2] ?? "00";
  const normalizedHours = Number.isFinite(hours24) ? hours24 : 9;
  const period: "AM" | "PM" = normalizedHours >= 12 ? "PM" : "AM";
  const hourWithinPeriod = normalizedHours >= 12 ? normalizedHours - 12 : normalizedHours;

  return {
    period,
    hour: String(hourWithinPeriod).padStart(2, "0"),
    minute,
  };
}

function composeTimeDraft(draft: TimeDraft) {
  const parsedHour = Number.parseInt(draft.hour, 10);
  const safeHour = Number.isFinite(parsedHour) ? parsedHour : 9;
  const clampedHour = Math.max(0, Math.min(11, safeHour));
  const hours24 = draft.period === "AM" ? clampedHour : clampedHour + 12;

  return `${String(hours24).padStart(2, "0")}:${draft.minute}`;
}

function formatPeriodLabel(value: "AM" | "PM") {
  return value === "AM" ? "오전" : "오후";
}

function formatHourLabel(value: string) {
  return value === "00" ? "12" : value;
}

const TIME_WHEEL_ITEM_HEIGHT = 52;
const WHEEL_REPEAT_COUNT = 40;

function getWheelIndex(offsetY: number, length: number) {
  const index = Math.round(offsetY / TIME_WHEEL_ITEM_HEIGHT);
  return Math.max(0, Math.min(length - 1, index));
}

function buildLoopWheelItems(values: string[]): WheelItem[] {
  return Array.from({ length: WHEEL_REPEAT_COUNT }, (_, repeatIndex) =>
    values.map((value, valueIndex) => ({
      key: `${repeatIndex}-${value}-${valueIndex}`,
      value,
    })),
  ).flat();
}

function getLoopAnchorIndex(values: string[], currentValue: string) {
  const baseIndex = Math.max(0, values.findIndex((item) => item === currentValue));
  return Math.floor(WHEEL_REPEAT_COUNT / 2) * values.length + baseIndex;
}

function getLoopValue(values: string[], offsetY: number) {
  const rawIndex = Math.round(offsetY / TIME_WHEEL_ITEM_HEIGHT);
  const normalizedIndex = ((rawIndex % values.length) + values.length) % values.length;
  return values[normalizedIndex];
}

function toMonthDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  }
  return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
}

function getTodayForm(baseDate?: string) {
  const today = baseDate || toDateString(new Date());
  return {
    title: "",
    location: "",
    note: "",
    startDate: today,
    startTime: "09:00",
    endDate: today,
    endTime: "10:00",
    isAllDay: false,
    travelTime: "0",
    activityTypeId: "",
    targetId: "",
    emotion: "",
    repeatRule: "NONE",
    repeatEndType: "NONE",
    repeatEndDate: "",
  };
}

function getTimedDraftForm(startAt: string, endAt: string, fallbackDate: string) {
  const startDate = formatInputDate(startAt) || fallbackDate;
  const endDate = formatInputDate(endAt) || startDate;
  const startTime = formatInputTime(startAt) || "09:00";
  const endTime = formatInputTime(endAt) || "10:00";

  return {
    ...getTodayForm(startDate),
    startDate,
    startTime,
    endDate,
    endTime,
  };
}

export default function EventsScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{
    date?: string;
    view?: string;
    compose?: string;
    eventId?: string;
    occurrenceDate?: string;
    startAt?: string;
    endAt?: string;
    draftMode?: string;
  }>();
  const { isAuthenticated, isLoading } = useAuth();
  const { width: windowWidth } = useWindowDimensions();

  const todayKey = useMemo(() => toDateString(new Date()), []);
  const externalDate = typeof params.date === "string" ? params.date : null;
  const isDayView = params.view === "day";
  const draftStartAt = typeof params.startAt === "string" ? params.startAt : null;
  const draftEndAt = typeof params.endAt === "string" ? params.endAt : null;
  const isTimedDraft = params.draftMode === "timer" && !!draftStartAt && !!draftEndAt;

  const [calendarMonth, setCalendarMonth] = useState(() =>
    externalDate ? new Date(externalDate) : new Date(),
  );
  const [selectedDate, setSelectedDate] = useState(externalDate ?? todayKey);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingOccurrenceDate, setEditingOccurrenceDate] = useState<string | null>(null);
  const [form, setForm] = useState(() => getTodayForm(externalDate ?? todayKey));
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<EventItem | null>(null);
  const [pendingDeleteScope, setPendingDeleteScope] = useState<"THIS" | "FOLLOWING" | "ALL">("THIS");
  const [pendingEditScope, setPendingEditScope] = useState<"THIS" | "FOLLOWING" | "ALL">("THIS");
  const [isEditScopeDialogOpen, setIsEditScopeDialogOpen] = useState(false);
  const [selectionSheet, setSelectionSheet] = useState<SelectionSheet | null>(null);
  const [timeDraft, setTimeDraft] = useState<TimeDraft | null>(null);
  const [datePickerMonth, setDatePickerMonth] = useState(() => new Date());
  const [isAutoCreatingDraft, setIsAutoCreatingDraft] = useState(false);
  const [preferredQuickTrackActivityId, setPreferredQuickTrackActivityId] = useState<number | null>(null);
  const [calendarPagerWidth, setCalendarPagerWidth] = useState(0);
  const hourWheelRef = useRef<FlatList<WheelItem>>(null);
  const minuteWheelRef = useRef<FlatList<WheelItem>>(null);
  const calendarPagerRef = useRef<ScrollView>(null);

  const range = useMemo(() => getMonthRange(calendarMonth), [calendarMonth]);
  const calendarDays = useMemo(
    () => buildCalendarDays(calendarMonth, events),
    [calendarMonth, events],
  );
  const calendarPageWidth = calendarPagerWidth || Math.max(windowWidth - 20, 0);
  const calendarPageHeight = Math.max(Math.min(windowWidth * 1.16, 620), 500);
  const calendarPages = useMemo(
    () =>
      [-1, 0, 1].map((offset) => {
        const month = addMonths(calendarMonth, offset);
        return {
          key: `${month.getFullYear()}-${month.getMonth()}`,
          month,
          days: offset === 0 ? calendarDays : buildCalendarDays(month, events),
        };
      }),
    [calendarDays, calendarMonth, events],
  );
  const selectedEvents = useMemo(
    () => sortEventsByTime(events.filter((event) => event.occurrenceDate === selectedDate)),
    [events, selectedDate],
  );
  const selectedWeekLabel = useMemo(() => getWeekRangeLabel(selectedDate), [selectedDate]);
  const selectedDateLabel = useMemo(() => formatFullDateLabel(selectedDate), [selectedDate]);
  const selectedAllDayEvents = useMemo(
    () => selectedEvents.filter((event) => event.isAllDay),
    [selectedEvents],
  );
  const selectedTimedEvents = useMemo(
    () => selectedEvents.filter((event) => !event.isAllDay),
    [selectedEvents],
  );
  const selectedHourlySchedule = useMemo(
    () => buildHourlySchedule(selectedEvents),
    [selectedEvents],
  );
  const selectedActivity = activities.find((item) => String(item.id) === form.activityTypeId) ?? null;
  const selectedTarget = targets.find((item) => String(item.id) === form.targetId) ?? null;
  const selectedTravelTime =
    travelTimeOptions.find((item) => item.value === form.travelTime) ?? travelTimeOptions[0];
  const hourOptions = useMemo(
    () => Array.from({ length: 12 }, (_, index) => String(index).padStart(2, "0")),
    [],
  );
  const minuteOptions = useMemo(
    () => Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")),
    [],
  );
  const loopedHourItems = useMemo(() => buildLoopWheelItems(hourOptions), [hourOptions]);
  const loopedMinuteItems = useMemo(() => buildLoopWheelItems(minuteOptions), [minuteOptions]);
  const periodOptions: Array<"AM" | "PM"> = ["AM", "PM"];
  const datePickerSelectedValue =
    selectionSheet === "startDate"
      ? form.startDate
      : selectionSheet === "endDate"
        ? form.endDate || form.startDate
        : selectionSheet === "repeatEndDate"
          ? form.repeatEndDate || form.endDate || form.startDate
          : form.startDate;
  const datePickerDays = useMemo(
    () => buildCalendarDays(datePickerMonth, []),
    [datePickerMonth],
  );
  const selectedEventId = typeof params.eventId === "string" ? Number(params.eventId) : null;
  const selectedOccurrenceDate =
    typeof params.occurrenceDate === "string" ? params.occurrenceDate : null;
  const selectedEvent =
    selectedEventId === null || Number.isNaN(selectedEventId)
      ? null
      : events.find(
          (event) =>
            event.id === selectedEventId &&
            (selectedOccurrenceDate ? event.occurrenceDate === selectedOccurrenceDate : true),
        ) ?? null;
  const isCreateOpen = params.compose === "1";
  const isEditorOpen = isCreateOpen || selectedEvent !== null;

  useEffect(() => {
    if (!externalDate) return;
    const nextDate = new Date(externalDate);
    if (Number.isNaN(nextDate.getTime())) return;
    setSelectedDate(externalDate);
    setCalendarMonth(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
  }, [externalDate]);

  useEffect(() => {
    const monthKey = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}`;
    if (!selectedDate.startsWith(monthKey)) {
      setSelectedDate(range.start);
    }
  }, [calendarMonth, range.start, selectedDate]);

  useEffect(() => {
    if (calendarPageHeight <= 0) return;
    calendarPagerRef.current?.scrollTo({ y: calendarPageHeight, animated: false });
  }, [calendarMonth, calendarPageHeight]);

  useEffect(() => {
    void (async () => {
      const activityId = await getPreferredQuickTrackActivityId();
      setPreferredQuickTrackActivityId(activityId);
    })();
  }, []);

  useEffect(() => {
    if (selectedEvent) {
      setEditingId(selectedEvent.id);
      setEditingOccurrenceDate(selectedEvent.occurrenceDate);
      setSelectedDate(selectedEvent.occurrenceDate);
      setForm({
        title: selectedEvent.title,
        location: selectedEvent.location ?? "",
        note: selectedEvent.note ?? "",
        startDate: formatInputDate(selectedEvent.startAt) || selectedEvent.eventDate,
        startTime: formatInputTime(selectedEvent.startAt) || "09:00",
        endDate:
          formatInputDate(selectedEvent.endAt) ||
          formatInputDate(selectedEvent.startAt) ||
          selectedEvent.eventDate,
        endTime: formatInputTime(selectedEvent.endAt) || "10:00",
        isAllDay: selectedEvent.isAllDay,
        travelTime: String(selectedEvent.travelTime),
        activityTypeId: String(selectedEvent.activityTypeId),
        targetId: selectedEvent.targetId ? String(selectedEvent.targetId) : "",
        emotion: selectedEvent.emotion === null ? "" : String(selectedEvent.emotion),
        repeatRule: selectedEvent.repeatRule ?? "NONE",
        repeatEndType:
          selectedEvent.repeatRule && selectedEvent.repeatRule !== "NONE"
            ? selectedEvent.repeatEndType ?? "NONE"
            : "NONE",
        repeatEndDate: selectedEvent.repeatEndDate ?? "",
      });
      return;
    }

    if (isCreateOpen) {
      const next =
        draftStartAt && draftEndAt
          ? getTimedDraftForm(draftStartAt, draftEndAt, selectedDate)
          : getTodayForm(selectedDate);
      const preferredActivity =
        activities.find((item) => item.id === preferredQuickTrackActivityId) ?? activities[0] ?? null;
      if (preferredActivity) {
        next.activityTypeId = String(preferredActivity.id);
      }
      setForm(next);
      setEditingId(null);
      setEditingOccurrenceDate(null);
    }
  }, [
    activities,
    draftEndAt,
    draftStartAt,
    isCreateOpen,
    preferredQuickTrackActivityId,
    selectedDate,
    selectedEvent,
  ]);

  useEffect(() => {
    if (!isTimedDraft || !isCreateOpen || selectedEvent || isAutoCreatingDraft) {
      return;
    }

    const defaultActivity =
      activities.find((item) => item.id === preferredQuickTrackActivityId) ?? activities[0] ?? null;
    if (!defaultActivity || !draftStartAt || !draftEndAt) {
      return;
    }

    void (async () => {
      try {
        setIsAutoCreatingDraft(true);
        setError(null);

        const startDate = formatInputDate(draftStartAt) || selectedDate;
        const endDate = formatInputDate(draftEndAt) || startDate;
        const created = await mobileApiClient.post<EventItem>(
          "/api/events",
          {
            title: undefined,
            location: null,
            note: null,
            startDate,
            endDate,
            startTime: formatInputTime(draftStartAt) || "09:00",
            endTime: formatInputTime(draftEndAt) || "10:00",
            isAllDay: false,
            travelTime: 0,
            activityTypeId: defaultActivity.id,
            targetId: null,
            emotion: null,
            repeatRule: "NONE",
            repeatEndType: "NONE",
            repeatEndDate: null,
            eventDate: startDate,
          },
          "일정을 저장하지 못했어요.",
        );

        await clearActiveEventSession();
        await savePreferredQuickTrackActivityId(defaultActivity.id);
        setPreferredQuickTrackActivityId(defaultActivity.id);
        setEvents((prev) => sortEventsByTime([...prev, created]));
        setSelectedDate(created.occurrenceDate);
        setCalendarMonth(new Date(`${created.occurrenceDate}T00:00:00`));
        router.setParams({
          compose: undefined,
          eventId: String(created.id),
          occurrenceDate: created.occurrenceDate,
          date: created.occurrenceDate,
          startAt: undefined,
          endAt: undefined,
          draftMode: undefined,
        });
      } catch (createError) {
        setError(
          createError instanceof Error ? createError.message : "일정을 저장하지 못했어요.",
        );
      } finally {
        setIsAutoCreatingDraft(false);
      }
    })();
  }, [
    activities,
    draftEndAt,
    draftStartAt,
    isAutoCreatingDraft,
    isCreateOpen,
    isTimedDraft,
    preferredQuickTrackActivityId,
    router,
    selectedDate,
    selectedEvent,
  ]);

  useEffect(() => {
    setIsFetching(true);
    if (!isAuthenticated) {
      setIsFetching(false);
      return;
    }

    void (async () => {
      try {
        setError(null);
        const [eventResult, activityResult, targetResult] = await Promise.allSettled([
          mobileApiClient.get<EventItem[]>(
            `/api/events?start=${range.start}&end=${range.end}`,
            "일정을 불러오지 못했어요.",
          ),
          mobileApiClient.get<Activity[]>("/api/activities", "활동을 불러오지 못했어요."),
          mobileApiClient.get<Target[]>("/api/targets", "대상을 불러오지 못했어요."),
        ]);

        const messages: string[] = [];

        if (eventResult.status === "fulfilled") {
          setEvents(eventResult.value);
        } else {
          messages.push(
            eventResult.reason instanceof Error
              ? eventResult.reason.message
              : "일정을 불러오지 못했어요.",
          );
        }

        if (activityResult.status === "fulfilled") {
          setActivities(activityResult.value);
          if (!editingId && activityResult.value[0]) {
            const defaultActivity =
              activityResult.value.find((item) => item.id === preferredQuickTrackActivityId) ??
              activityResult.value[0];
            setForm((prev) =>
              prev.activityTypeId
                ? prev
                : { ...prev, activityTypeId: String(defaultActivity.id) },
            );
          }
        } else {
          messages.push(
            activityResult.reason instanceof Error
              ? activityResult.reason.message
              : "활동을 불러오지 못했어요.",
          );
        }

        if (targetResult.status === "fulfilled") {
          setTargets(targetResult.value);
        } else {
          messages.push(
            targetResult.reason instanceof Error
              ? targetResult.reason.message
              : "대상을 불러오지 못했어요.",
          );
        }

        if (messages.length > 0) {
          setError(messages[0]);
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "일정을 불러오지 못했어요.");
      } finally {
        setIsFetching(false);
        setIsRefreshing(false);
      }
    })();
  }, [editingId, isAuthenticated, preferredQuickTrackActivityId, range.end, range.start, reloadKey]);

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  const resetForm = () => {
    const next = getTodayForm(selectedDate);
    const defaultActivity =
      activities.find((item) => item.id === preferredQuickTrackActivityId) ?? activities[0] ?? null;
    if (defaultActivity) {
      next.activityTypeId = String(defaultActivity.id);
    }
    setForm(next);
    setEditingId(null);
    setEditingOccurrenceDate(null);
  };

  const closeEditor = () => {
    resetForm();
    setTimeDraft(null);
    if (isTimedDraft) {
      void clearActiveEventSession();
    }
    router.setParams({
      compose: undefined,
      eventId: undefined,
      occurrenceDate: undefined,
      startAt: undefined,
      endAt: undefined,
      draftMode: undefined,
    });
  };

  const resetToTodayView = useCallback(() => {
    const today = new Date();
    const todayKey = toDateString(today);

    setSelectedDate(todayKey);
    setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectionSheet(null);
    setTimeDraft(null);
    setPendingDelete(null);
    setPendingDeleteScope("THIS");
    setPendingEditScope("THIS");
    setIsEditScopeDialogOpen(false);
    setEditingId(null);
    setEditingOccurrenceDate(null);
    setForm((prev) => {
      const next = getTodayForm(todayKey);
      next.activityTypeId =
        prev.activityTypeId ||
        String(
          (
            activities.find((item) => item.id === preferredQuickTrackActivityId) ??
            activities[0] ?? { id: "" }
          ).id,
        );
      return next;
    });
    router.setParams({
      compose: undefined,
      eventId: undefined,
      occurrenceDate: undefined,
      date: undefined,
      view: undefined,
      startAt: undefined,
      endAt: undefined,
      draftMode: undefined,
    });
    setReloadKey((value) => value + 1);
  }, [activities, preferredQuickTrackActivityId, router]);

  useEffect(() => {
    const parentNavigation = navigation.getParent();
    if (!parentNavigation) return;

    const unsubscribe = (parentNavigation as {
      addListener: (eventName: string, callback: () => void) => () => void;
    }).addListener("tabPress", () => {
      resetToTodayView();
    });

    return unsubscribe;
  }, [navigation, resetToTodayView]);

  const openTimeSheet = (kind: "startTime" | "endTime") => {
    setTimeDraft(parseTimeDraft(kind === "startTime" ? form.startTime : form.endTime));
    setSelectionSheet(kind);
  };

  const openDateSheet = (kind: "startDate" | "endDate" | "repeatEndDate") => {
    const seed =
      kind === "startDate"
        ? form.startDate
        : kind === "endDate"
          ? form.endDate || form.startDate
          : form.repeatEndDate || form.endDate || form.startDate;
    setDatePickerMonth(toMonthDate(seed));
    setSelectionSheet(kind);
  };

  const closeSelectionSheet = () => {
    if (
      (selectionSheet === "startTime" || selectionSheet === "endTime") &&
      timeDraft
    ) {
      const nextValue = composeTimeDraft(timeDraft);
      setForm((prev) => ({
        ...prev,
        ...(selectionSheet === "startTime"
          ? { startTime: nextValue }
          : { endTime: nextValue }),
      }));
    }

    setSelectionSheet(null);
    setTimeDraft(null);
  };

  const syncLoopWheel = (
    ref: React.RefObject<FlatList<WheelItem> | null>,
    values: string[],
    scrollEvent: NativeScrollEvent,
  ) => {
    const nextValue = getLoopValue(values, scrollEvent.contentOffset.y);
    const normalizedIndex = values.findIndex((item) => item === nextValue);
    const rawIndex = Math.round(scrollEvent.contentOffset.y / TIME_WHEEL_ITEM_HEIGHT);
    const desiredIndex =
      Math.floor(WHEEL_REPEAT_COUNT / 2) * values.length + Math.max(0, normalizedIndex);

    if (Math.abs(rawIndex - desiredIndex) > values.length) {
      ref.current?.scrollToOffset({
        offset: desiredIndex * TIME_WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    }

    return nextValue;
  };

  const submit = async () => {
    if (!form.startDate || !form.activityTypeId) {
      setError("날짜와 활동은 필수입니다.");
      return;
    }

    if (editingId !== null && editingOccurrenceDate !== null && selectedEvent?.repeatRule && selectedEvent.repeatRule !== "NONE") {
      setPendingEditScope("THIS");
      setIsEditScopeDialogOpen(true);
      return;
    }

    await submitWithScope("ALL");
  };

  const handleCalendarPagerMomentumEnd = useCallback(
    (event: { nativeEvent: NativeScrollEvent }) => {
      if (calendarPageHeight <= 0) return;
      const pageIndex = Math.round(event.nativeEvent.contentOffset.y / calendarPageHeight);
      if (pageIndex === 1) return;

      setCalendarMonth((value) => addMonths(value, pageIndex < 1 ? -1 : 1));
    },
    [calendarPageHeight],
  );

  const returnToCalendar = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    router.replace("/events");
  }, [navigation, router]);

  const submitWithScope = async (scope: "THIS" | "FOLLOWING" | "ALL") => {
    if (!form.startDate || !form.activityTypeId) {
      setError("날짜와 활동은 필수입니다.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const body = {
        title: form.title.trim() || undefined,
        location: form.location.trim() || null,
        note: form.note.trim() || null,
        startDate: form.startDate,
        endDate: form.endDate || form.startDate,
        startTime: form.isAllDay ? null : form.startTime,
        endTime: form.isAllDay ? null : form.endTime,
        isAllDay: form.isAllDay,
        travelTime: Number(form.travelTime || "0"),
        activityTypeId: Number(form.activityTypeId),
        targetId: form.targetId ? Number(form.targetId) : null,
        emotion: form.emotion === "" ? null : Number(form.emotion),
        repeatRule: form.repeatRule,
        repeatEndType: form.repeatRule === "NONE" ? "NONE" : form.repeatEndType,
        repeatEndDate:
          form.repeatRule !== "NONE" && form.repeatEndType === "DATE" && form.repeatEndDate
            ? form.repeatEndDate
            : null,
        eventDate: form.startDate,
      };

      const path =
        editingId === null
          ? "/api/events"
          : editingOccurrenceDate
            ? `/api/events/${editingId}?occurrenceDate=${editingOccurrenceDate}&scope=${scope}`
            : `/api/events/${editingId}`;

      await mobileApiClient.request<EventItem>(path, {
        method: editingId === null ? "POST" : "PATCH",
        body,
        fallbackMessage: "일정을 저장하지 못했어요.",
      });
      await savePreferredQuickTrackActivityId(Number(form.activityTypeId));
      setPreferredQuickTrackActivityId(Number(form.activityTypeId));

      if (isTimedDraft) {
        await clearActiveEventSession();
      }

      setSelectedDate(form.startDate);
      setCalendarMonth(new Date(form.startDate));
      closeEditor();
      setIsEditScopeDialogOpen(false);
      setReloadKey((value) => value + 1);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "일정을 저장하지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const remove = async (event: EventItem) => {
    try {
      const query =
        event.repeatRule && event.repeatRule !== "NONE"
          ? `?occurrenceDate=${event.occurrenceDate}&scope=${pendingDeleteScope}`
          : "";
      await mobileApiClient.request(`/api/events/${event.id}${query}`, {
        method: "DELETE",
        fallbackMessage: "일정을 삭제하지 못했어요.",
      });
      if (editingId === event.id) {
        closeEditor();
      }
      setReloadKey((value) => value + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "일정을 삭제하지 못했어요.");
    }
  };

  return (
    <SafeAreaView
      style={styles.container}
      edges={isDayView ? ["top", "left", "right"] : ["left", "right"]}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              setReloadKey((value) => value + 1);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {isDayView ? (
          <View style={styles.dayViewHeader}>
            <Pressable style={styles.headerGhostButton} onPress={returnToCalendar}>
              <Text style={styles.headerGhostText}>캘린더</Text>
            </Pressable>
            <View style={styles.dayViewHeaderText}>
              <Text style={styles.cardCaption}>선택 날짜 일정</Text>
              <Text style={styles.selectedDateTitle}>{selectedDateLabel}</Text>
            </View>
          </View>
        ) : null}

        {!isDayView ? (
          <View style={[styles.card, styles.calendarCard]}>
            <View style={styles.cardHeader}>
              <View style={styles.monthHeaderCenter}>
                <Text style={styles.calendarMonthTitle}>{formatMonthTitle(calendarMonth)}</Text>
                <Text style={styles.cardCaption}>{selectedDate}</Text>
              </View>
            </View>
            <View style={styles.todayButtonRow}>
              <Pressable
                style={styles.todayButton}
                onPress={() => {
                  const today = new Date();
                  setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  setSelectedDate(toDateString(today));
                }}
              >
                <Text style={styles.todayButtonText}>오늘</Text>
              </Pressable>
            </View>

            <View style={styles.weekHeader}>
              {["일", "월", "화", "수", "목", "금", "토"].map((label) => (
                <Text key={label} style={styles.weekdayLabel}>
                  {label}
                </Text>
              ))}
            </View>

            <View
              style={[styles.calendarPagerViewport, { height: calendarPageHeight }]}
              onLayout={(event) => {
                const nextWidth = event.nativeEvent.layout.width;
                if (nextWidth !== calendarPagerWidth) {
                  setCalendarPagerWidth(nextWidth);
                }
              }}
            >
              <ScrollView
                ref={calendarPagerRef}
                nestedScrollEnabled
                pagingEnabled
                showsVerticalScrollIndicator={false}
                bounces={false}
                onMomentumScrollEnd={handleCalendarPagerMomentumEnd}
                scrollEventThrottle={16}
              >
                {calendarPages.map((page) => (
                  <View
                    key={page.key}
                    style={[
                      styles.calendarPage,
                      { width: calendarPageWidth, height: calendarPageHeight },
                    ]}
                  >
                    <View style={styles.calendarGrid}>
                      {page.days.map((day) => (
                        <Pressable
                          key={day.key}
                          onPress={() => {
                            setSelectedDate(day.key);
                            if (!day.isCurrentMonth) {
                              const nextDate = new Date(`${day.key}T00:00:00`);
                              setCalendarMonth(
                                new Date(nextDate.getFullYear(), nextDate.getMonth(), 1),
                              );
                            }
                            router.push({
                              pathname: "/events-day",
                              params: { date: day.key, view: "day" },
                            });
                          }}
                          style={[
                            styles.calendarCell,
                            day.isToday ? styles.calendarCellToday : null,
                            selectedDate === day.key ? styles.calendarCellSelected : null,
                            !day.isCurrentMonth ? styles.calendarCellMuted : null,
                          ]}
                        >
                          <Text
                            style={[
                              styles.calendarDate,
                              !day.isCurrentMonth ? styles.calendarDateMuted : null,
                              day.isToday ? styles.calendarDateToday : null,
                              selectedDate === day.key ? styles.calendarDateSelected : null,
                            ]}
                          >
                            {day.date}
                          </Text>
                          {day.eventCount > 0 ? (
                            <>
                              {day.eventTitles.map((event, index) => (
                                <Text
                                  key={`${day.key}-${event.title}-${index}`}
                                  numberOfLines={1}
                                  style={[
                                    styles.calendarEventTitle,
                                    { borderLeftColor: event.color ?? colors.primary },
                                    selectedDate === day.key
                                      ? styles.calendarEventTitleSelected
                                      : null,
                                  ]}
                                >
                                  {event.title}
                                </Text>
                              ))}
                              {day.eventCount > day.eventTitles.length ? (
                                <Text
                                  style={[
                                    styles.calendarMoreLabel,
                                    selectedDate === day.key
                                      ? styles.calendarMoreLabelSelected
                                      : null,
                                  ]}
                                >
                                  +{day.eventCount - day.eventTitles.length}
                                </Text>
                              ) : null}
                            </>
                          ) : null}
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {isDayView ? (
          <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.selectedHeader}>
              <Text style={styles.cardTitle}>선택 날짜 일정</Text>
              <Text style={styles.selectedDateCaption}>이번 주: {selectedWeekLabel}</Text>
              <Text style={styles.selectedDateTitle}>{selectedDateLabel}</Text>
            </View>
            <Pressable
              style={styles.inlineAddButton}
              onPress={() =>
                router.push({
                  pathname: "/event-editor",
                  params: { compose: "1", date: selectedDate },
                })
              }
            >
              <Text style={styles.inlineAddButtonText}>+ 추가</Text>
            </Pressable>
          </View>

          {isFetching ? <Text style={styles.helper}>불러오는 중...</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {selectedEvents.map((event) => (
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
                <Text style={styles.eventMeta}>
                  {event.isAllDay
                    ? "하루 종일"
                    : `${formatTime(event.startAt)} - ${formatTime(event.endAt)}`}
                </Text>
                <Text style={styles.eventMeta}>
                  {event.targetLabel ? `${event.targetLabel} · ` : ""}
                  {event.activityName}
                </Text>
              </View>
              <View style={[styles.dot, { backgroundColor: event.activityColor ?? colors.primary }]} />
            </Pressable>
          ))}

          {!isFetching && selectedEvents.length === 0 ? (
            <Text style={styles.helper}>선택한 날짜의 일정이 없습니다.</Text>
          ) : null}

          {selectedAllDayEvents.length > 0 ? (
            <View style={styles.allDaySection}>
              {selectedAllDayEvents.map((event) => (
                <Pressable
                  key={`allday-${event.id}-${event.occurrenceDate}`}
                  style={styles.allDayCard}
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
                  <View style={styles.eventTitleRow}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: event.activityColor ?? colors.primary },
                      ]}
                    />
                    <Text style={styles.eventTitle}>{event.title}</Text>
                  </View>
                  <Text style={styles.eventMeta}>하루 종일</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.timelineSection}>
            <Text style={styles.sectionSubTitle}>시간대 보기</Text>
            <View style={styles.timelineWrapper}>
              <View style={styles.timelineHours}>
                {selectedHourlySchedule.map((slot) => (
                  <View key={slot.hour} style={styles.timelineHourCell}>
                    <Text style={styles.timelineHourLabel}>
                      {String(slot.hour).padStart(2, "0")}:00
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.timelineTrack}>
                <View style={styles.timelineGrid}>
                  {selectedHourlySchedule.map((slot) => (
                    <View key={`grid-${slot.hour}`} style={styles.timelineGridLine} />
                  ))}
                </View>

                {selectedTimedEvents.length === 0 ? (
                  <View style={styles.timelineEmptyState}>
                    <Text style={styles.helper}>시간 일정이 없습니다.</Text>
                  </View>
                ) : (
                  <View style={styles.timelineOverlay}>
                    {selectedTimedEvents.map((event) => (
                      <View key={`timeline-${event.id}-${event.occurrenceDate}`}>
                        {event.travelTime > 0 ? (
                          <View
                            style={[
                              styles.timelineTravelEvent,
                              getTravelTimelineStyle(event),
                              {
                                borderColor: `${event.activityColor ?? colors.primary}44`,
                              },
                            ]}
                          >
                            <Text style={styles.timelineTravelTitle} numberOfLines={1}>
                              이동 {formatMinutes(event.travelTime)}
                            </Text>
                          </View>
                        ) : null}
                        <Pressable
                          style={[
                            styles.timelineEvent,
                            getTimelineEventStyle(event),
                            {
                              backgroundColor: `${event.activityColor ?? colors.primary}22`,
                              borderColor: `${event.activityColor ?? colors.primary}55`,
                            },
                          ]}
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
                          <Text style={styles.timelineEventTitle} numberOfLines={1}>
                            {event.title}
                          </Text>
                          <Text style={styles.timelineEventMeta} numberOfLines={1}>
                            {event.isAllDay
                              ? "하루 종일"
                              : `${formatTime(event.startAt)} - ${formatTime(event.endAt)}`}
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </View>
          </View>
        ) : null}
      </ScrollView>
      <Pressable
        style={styles.floatingAddButton}
        onPress={() =>
          router.push({
            pathname: "/event-editor",
            params: { compose: "1", date: selectedDate },
          })
        }
      >
        <Text style={styles.floatingAddButtonText}>+</Text>
      </Pressable>

      <Modal visible={isEditorOpen} animationType="slide" onRequestClose={closeEditor}>
        <NativeSafeAreaView style={styles.modalSafeArea}>
          <ScrollView style={styles.editorScreen} contentContainerStyle={styles.editorContent}>
            <View style={styles.editorHeader}>
              <Pressable style={styles.headerGhostButton} onPress={closeEditor}>
                <Text style={styles.headerGhostText}>닫기</Text>
              </Pressable>
              <Text style={styles.editorTitle}>{editingId === null ? "일정 추가" : "일정 수정"}</Text>
              <View style={styles.headerSpacer} />
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{editingId === null ? "새 일정" : "일정 수정"}</Text>
              <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("activity")}>
                <Text style={styles.selectorLabel}>활동</Text>
                {selectedActivity ? (
                  <View style={styles.selectorOptionRow}>
                    <View
                      style={[
                        styles.selectorColorDot,
                        { backgroundColor: selectedActivity.color ?? colors.primary },
                      ]}
                    />
                    <Text style={styles.selectorValueInline}>{selectedActivity.name}</Text>
                  </View>
                ) : (
                  <Text style={styles.selectorPlaceholder}>활동 선택</Text>
                )}
              </Pressable>
              {activities.length === 0 ? (
                <Text style={styles.inlineWarning}>
                  등록된 활동이 없습니다. 전체 탭의 활동 관리에서 먼저 추가해주세요.
                </Text>
              ) : null}
              <TextInput
                style={styles.input}
                placeholder="제목"
                placeholderTextColor={colors.textMuted}
                value={form.title}
                onChangeText={(value) => setForm((prev) => ({ ...prev, title: value }))}
              />
              <TextInput
                style={styles.input}
                placeholder="장소"
                placeholderTextColor={colors.textMuted}
                value={form.location}
                onChangeText={(value) => setForm((prev) => ({ ...prev, location: value }))}
              />
              <View style={styles.switchRow}>
                <Text style={styles.meta}>하루 종일</Text>
                <Switch
                  value={form.isAllDay}
                  onValueChange={(value) => setForm((prev) => ({ ...prev, isAllDay: value }))}
                />
              </View>
              <View style={styles.row}>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => openDateSheet("startDate")}
                >
                  <Text style={styles.selectorLabel}>시작 날짜</Text>
                  <Text style={styles.selectorValue}>{form.startDate}</Text>
                </Pressable>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => !form.isAllDay && openTimeSheet("startTime")}
                >
                  <Text style={styles.selectorLabel}>시작 시간</Text>
                  <Text style={form.isAllDay ? styles.selectorPlaceholder : styles.selectorValue}>
                    {form.isAllDay ? "하루 종일" : form.startTime}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.row}>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => openDateSheet("endDate")}
                >
                  <Text style={styles.selectorLabel}>종료 날짜</Text>
                  <Text style={styles.selectorValue}>{form.endDate}</Text>
                </Pressable>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => !form.isAllDay && openTimeSheet("endTime")}
                >
                  <Text style={styles.selectorLabel}>종료 시간</Text>
                  <Text style={form.isAllDay ? styles.selectorPlaceholder : styles.selectorValue}>
                    {form.isAllDay ? "하루 종일" : form.endTime}
                  </Text>
                </Pressable>
              </View>
              <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("travelTime")}>
                <Text style={styles.selectorLabel}>이동시간</Text>
                <Text style={styles.selectorValue}>{selectedTravelTime.label}</Text>
              </Pressable>
              <View style={styles.row}>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => setSelectionSheet("repeat")}
                >
                  <Text style={styles.selectorLabel}>반복</Text>
                  <Text style={styles.selectorValue}>{formatRepeatRuleLabel(form.repeatRule)}</Text>
                </Pressable>
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => form.repeatRule !== "NONE" && setSelectionSheet("repeatEndType")}
                >
                  <Text style={styles.selectorLabel}>반복 종료</Text>
                  <Text style={form.repeatRule === "NONE" ? styles.selectorPlaceholder : styles.selectorValue}>
                    {form.repeatRule === "NONE"
                      ? "반복 없음"
                      : form.repeatEndType === "DATE"
                        ? "날짜 지정"
                        : "종료 없음"}
                  </Text>
                </Pressable>
              </View>
              {form.repeatRule !== "NONE" && form.repeatEndType === "DATE" ? (
                <Pressable style={styles.selectorField} onPress={() => openDateSheet("repeatEndDate")}>
                  <Text style={styles.selectorLabel}>반복 종료일</Text>
                  <Text style={form.repeatEndDate ? styles.selectorValue : styles.selectorPlaceholder}>
                    {form.repeatEndDate || "종료 없음"}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("target")}>
                <Text style={styles.selectorLabel}>대상</Text>
                <Text style={selectedTarget ? styles.selectorValue : styles.selectorPlaceholder}>
                  {selectedTarget?.label ?? "대상 선택"}
                </Text>
              </Pressable>
              <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("emotion")}>
                <Text style={styles.selectorLabel}>감정 점수</Text>
                <Text style={form.emotion === "" ? styles.selectorPlaceholder : styles.selectorValue}>
                  {form.emotion === "" ? "선택 안 함" : form.emotion}
                </Text>
              </Pressable>
              <TextInput
                style={[styles.input, styles.textarea]}
                placeholder="메모"
                placeholderTextColor={colors.textMuted}
                value={form.note}
                multiline
                onChangeText={(value) => setForm((prev) => ({ ...prev, note: value }))}
              />
            <Pressable style={styles.primaryButton} onPress={submit} disabled={isSubmitting}>
              <Text style={styles.primaryButtonText}>
                {isSubmitting ? "저장 중..." : editingId === null ? "일정 저장" : "수정 저장"}
              </Text>
            </Pressable>
              {selectedEvent ? (
                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => setPendingDelete(selectedEvent)}
                >
                  <Text style={styles.secondaryButtonText}>삭제</Text>
                </Pressable>
              ) : null}
              {selectedEvent && pendingDelete?.id === selectedEvent.id ? (
                <View style={styles.inlineDeleteConfirm}>
                  <Text style={styles.dialogTitle}>일정을 삭제할까요?</Text>
                  <Text style={styles.dialogBody}>{pendingDelete.title} 일정을 삭제합니다.</Text>
                  {pendingDelete.repeatRule && pendingDelete.repeatRule !== "NONE" ? (
                    <View style={styles.deleteScopeGroup}>
                      <Pressable
                        style={[
                          styles.deleteScopeOption,
                          pendingDeleteScope === "THIS" ? styles.deleteScopeOptionActive : null,
                        ]}
                        onPress={() => setPendingDeleteScope("THIS")}
                      >
                        <Text
                          style={[
                            styles.deleteScopeTitle,
                            pendingDeleteScope === "THIS" ? styles.deleteScopeTitleActive : null,
                          ]}
                        >
                          이 일정만
                        </Text>
                        <Text
                          style={[
                            styles.deleteScopeBody,
                            pendingDeleteScope === "THIS" ? styles.deleteScopeBodyActive : null,
                          ]}
                        >
                          선택한 회차만 삭제
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.deleteScopeOption,
                          pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeOptionActive : null,
                        ]}
                        onPress={() => setPendingDeleteScope("FOLLOWING")}
                      >
                        <Text
                          style={[
                            styles.deleteScopeTitle,
                            pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeTitleActive : null,
                          ]}
                        >
                          이후 일정 모두
                        </Text>
                        <Text
                          style={[
                            styles.deleteScopeBody,
                            pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeBodyActive : null,
                          ]}
                        >
                          이 회차부터 이후 반복 삭제
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.deleteScopeOption,
                          pendingDeleteScope === "ALL" ? styles.deleteScopeOptionActive : null,
                        ]}
                        onPress={() => setPendingDeleteScope("ALL")}
                      >
                        <Text
                          style={[
                            styles.deleteScopeTitle,
                            pendingDeleteScope === "ALL" ? styles.deleteScopeTitleActive : null,
                          ]}
                        >
                          전체 일정
                        </Text>
                        <Text
                          style={[
                            styles.deleteScopeBody,
                            pendingDeleteScope === "ALL" ? styles.deleteScopeBodyActive : null,
                          ]}
                        >
                          반복 일정을 전부 삭제
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                  <View style={styles.dialogActions}>
                    <Pressable
                      style={styles.dialogGhost}
                      onPress={() => {
                        setPendingDelete(null);
                        setPendingDeleteScope("THIS");
                      }}
                    >
                      <Text style={styles.dialogGhostText}>취소</Text>
                    </Pressable>
                    <Pressable
                      style={styles.dialogDanger}
                      onPress={async () => {
                        await remove(pendingDelete);
                        setPendingDelete(null);
                        setPendingDeleteScope("THIS");
                      }}
                    >
                      <Text style={styles.dialogDangerText}>삭제</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </NativeSafeAreaView>
      </Modal>

      <Modal
        visible={selectionSheet !== null}
        transparent
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={closeSelectionSheet}
      >
        <View style={styles.sheetOverlay}>
          <Pressable style={styles.sheetBackdrop} onPress={closeSelectionSheet} />
          <SafeAreaView style={styles.sheetSafeArea} edges={["bottom", "left", "right"]}>
            <View
              style={[
                styles.sheet,
                selectionSheet === "startTime" || selectionSheet === "endTime"
                  ? styles.timeSheet
                  : null,
              ]}
            >
            <Text style={styles.sheetTitle}>
              {selectionSheet === "activity"
                ? "활동 선택"
                : selectionSheet === "target"
                  ? "대상 선택"
                  : selectionSheet === "travelTime"
                    ? "이동시간"
                  : selectionSheet === "repeat"
                    ? "반복 설정"
                    : selectionSheet === "repeatEndType"
                      ? "반복 종료"
                      : selectionSheet === "emotion"
                        ? "감정 점수"
                        : selectionSheet === "startDate"
                          ? "시작 날짜"
                          : selectionSheet === "endDate"
                            ? "종료 날짜"
                            : selectionSheet === "repeatEndDate"
                              ? "반복 종료일"
                              : selectionSheet === "startTime"
                                ? "시작 시간"
                                : "종료 시간"}
            </Text>
            <ScrollView style={styles.sheetList}>
              {selectionSheet === "target" ? (
                <>
                  <Pressable
                    style={[styles.sheetOption, !form.targetId ? styles.sheetOptionActive : null]}
                    onPress={() => {
                      setForm((prev) => ({ ...prev, targetId: "" }));
                      setSelectionSheet(null);
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>대상 없음</Text>
                  </Pressable>
                  {targets.map((item) => (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.sheetOption,
                        form.targetId === String(item.id) ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, targetId: String(item.id) }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.label}</Text>
                    </Pressable>
                  ))}
                </>
              ) : null}
              {selectionSheet === "activity"
                ? activities.length > 0
                  ? activities.map((item) => (
                      <Pressable
                        key={item.id}
                        style={[
                          styles.sheetOption,
                          form.activityTypeId === String(item.id) ? styles.sheetOptionActive : null,
                        ]}
                        onPress={() => {
                          setForm((prev) => ({ ...prev, activityTypeId: String(item.id) }));
                          setSelectionSheet(null);
                        }}
                      >
                        <View style={styles.sheetOptionRow}>
                          <View
                            style={[
                              styles.sheetColorDot,
                              { backgroundColor: item.color ?? colors.primary },
                            ]}
                          />
                          <Text style={styles.sheetOptionTitle}>{item.name}</Text>
                        </View>
                      </Pressable>
                    ))
                  : (
                    <View style={styles.sheetEmptyCard}>
                      <Text style={styles.sheetEmptyTitle}>등록된 활동이 없습니다.</Text>
                      <Text style={styles.sheetEmptyBody}>
                        전체 탭에서 활동을 하나 이상 만든 뒤 다시 일정 추가를 열어주세요.
                      </Text>
                      <Pressable
                        style={styles.sheetActionButton}
                        onPress={() => {
                          setSelectionSheet(null);
                          closeEditor();
                          router.push("/activities");
                        }}
                      >
                        <Text style={styles.sheetActionButtonText}>활동 관리로 이동</Text>
                      </Pressable>
                    </View>
                  )
                : null}
              {selectionSheet === "travelTime"
                ? travelTimeOptions.map((item) => (
                    <Pressable
                      key={item.value}
                      style={[
                        styles.sheetOption,
                        form.travelTime === item.value ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, travelTime: item.value }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.label}</Text>
                    </Pressable>
                  ))
                : null}
              {selectionSheet === "repeat"
                ? repeatRules.map((item) => (
                    <Pressable
                      key={item}
                      style={[
                        styles.sheetOption,
                        form.repeatRule === item ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, repeatRule: item }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{formatRepeatRuleLabel(item)}</Text>
                    </Pressable>
                  ))
                : null}
              {selectionSheet === "repeatEndType" ? (
                <>
                  <Pressable
                    style={[
                      styles.sheetOption,
                      form.repeatEndType === "NONE" ? styles.sheetOptionActive : null,
                    ]}
                    onPress={() => {
                      setForm((prev) => ({ ...prev, repeatEndType: "NONE", repeatEndDate: "" }));
                      setSelectionSheet(null);
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>종료 없음</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.sheetOption,
                      form.repeatEndType === "DATE" ? styles.sheetOptionActive : null,
                    ]}
                    onPress={() => {
                      setForm((prev) => ({
                        ...prev,
                        repeatEndType: "DATE",
                        repeatEndDate: prev.repeatEndDate || prev.endDate || prev.startDate,
                      }));
                      setSelectionSheet(null);
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>날짜 지정</Text>
                  </Pressable>
                </>
              ) : null}
              {selectionSheet === "emotion" ? (
                <>
                  <Pressable
                    style={[styles.sheetOption, form.emotion === "" ? styles.sheetOptionActive : null]}
                    onPress={() => {
                      setForm((prev) => ({ ...prev, emotion: "" }));
                      setSelectionSheet(null);
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>선택 안 함</Text>
                  </Pressable>
                  {["-2", "-1", "0", "1", "2"].map((item) => (
                    <Pressable
                      key={item}
                      style={[
                        styles.sheetOption,
                        form.emotion === item ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, emotion: item }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item}</Text>
                    </Pressable>
                  ))}
                </>
              ) : null}
              {selectionSheet === "startDate" ||
              selectionSheet === "endDate" ||
              selectionSheet === "repeatEndDate" ? (
                <View style={styles.datePickerCard}>
                  <View style={styles.cardHeader}>
                    <Pressable
                      style={styles.monthButton}
                      onPress={() =>
                        setDatePickerMonth(
                          (value) => new Date(value.getFullYear(), value.getMonth() - 1, 1),
                        )
                      }
                    >
                      <Text style={styles.monthButtonText}>이전</Text>
                    </Pressable>
                    <View style={styles.monthHeaderCenter}>
                      <Text style={styles.cardTitle}>{formatMonthTitle(datePickerMonth)}</Text>
                      <Text style={styles.cardCaption}>{formatDateLabel(datePickerSelectedValue)}</Text>
                    </View>
                    <Pressable
                      style={styles.monthButton}
                      onPress={() =>
                        setDatePickerMonth(
                          (value) => new Date(value.getFullYear(), value.getMonth() + 1, 1),
                        )
                      }
                    >
                      <Text style={styles.monthButtonText}>다음</Text>
                    </Pressable>
                  </View>
                  <View style={styles.weekHeader}>
                    {["일", "월", "화", "수", "목", "금", "토"].map((label) => (
                      <Text key={label} style={styles.weekdayLabel}>
                        {label}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.calendarGrid}>
                    {datePickerDays.map((day) => (
                      <Pressable
                        key={day.key}
                        style={[
                          styles.calendarCell,
                          day.key === datePickerSelectedValue ? styles.calendarCellSelected : null,
                          !day.isCurrentMonth ? styles.calendarCellMuted : null,
                          day.isToday ? styles.calendarCellToday : null,
                        ]}
                        onPress={() => {
                          if (selectionSheet === "startDate") {
                            setForm((prev) => ({
                              ...prev,
                              startDate: day.key,
                              endDate: prev.endDate < day.key ? day.key : prev.endDate,
                              repeatEndDate:
                                prev.repeatEndDate && prev.repeatEndDate < day.key
                                  ? day.key
                                  : prev.repeatEndDate,
                            }));
                          } else if (selectionSheet === "endDate") {
                            setForm((prev) => ({ ...prev, endDate: day.key }));
                          } else {
                            setForm((prev) => ({ ...prev, repeatEndDate: day.key }));
                          }
                          setSelectionSheet(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.calendarDate,
                            !day.isCurrentMonth ? styles.calendarDateMuted : null,
                            day.isToday ? styles.calendarDateToday : null,
                            day.key === datePickerSelectedValue ? styles.calendarDateSelected : null,
                          ]}
                        >
                          {day.date}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {selectionSheet === "repeatEndDate" ? (
                    <Pressable
                      style={[styles.secondaryButton, styles.datePickerClearButton]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, repeatEndDate: "" }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.secondaryButtonText}>종료 없음</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {selectionSheet === "startTime" || selectionSheet === "endTime" ? (
                <View style={styles.timePickerCard}>
                  <Text style={styles.timePickerLabel}>시간 선택</Text>
                  <Text style={styles.timePickerHint}>팝업을 닫으면 현재 선택한 시간이 적용됩니다.</Text>
                  <View style={styles.timeWheelRow}>
                    <View style={styles.timeWheelColumn}>
                      <Text style={styles.timeWheelHeader}>오전/오후</Text>
                      <FlatList
                        data={periodOptions}
                        keyExtractor={(item) => item}
                        nestedScrollEnabled
                        initialScrollIndex={Math.max(
                          0,
                          periodOptions.findIndex((item) => item === (timeDraft?.period ?? "AM")),
                        )}
                        getItemLayout={(_, index) => ({
                          length: TIME_WHEEL_ITEM_HEIGHT,
                          offset: TIME_WHEEL_ITEM_HEIGHT * index,
                          index,
                        })}
                        snapToInterval={TIME_WHEEL_ITEM_HEIGHT}
                        decelerationRate="fast"
                        showsVerticalScrollIndicator={false}
                        scrollEventThrottle={16}
                        contentContainerStyle={styles.timeWheelContent}
                        onScroll={(event) => {
                          const index = getWheelIndex(
                            event.nativeEvent.contentOffset.y,
                            periodOptions.length,
                          );
                          const next = periodOptions[index];
                          if (!next) return;
                          setTimeDraft((prev) =>
                            prev?.period === next
                              ? prev
                              : {
                                  period: next,
                                  hour: prev?.hour ?? "09",
                                  minute: prev?.minute ?? "00",
                                },
                          );
                        }}
                        onMomentumScrollEnd={(event) => {
                          const index = getWheelIndex(
                            event.nativeEvent.contentOffset.y,
                            periodOptions.length,
                          );
                          const next = periodOptions[index];
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: next,
                            hour: prev?.hour ?? "09",
                            minute: prev?.minute ?? "00",
                          }));
                        }}
                        onScrollEndDrag={(event) => {
                          const index = getWheelIndex(
                            event.nativeEvent.contentOffset.y,
                            periodOptions.length,
                          );
                          const next = periodOptions[index];
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: next,
                            hour: prev?.hour ?? "09",
                            minute: prev?.minute ?? "00",
                          }));
                        }}
                        renderItem={({ item }) => (
                          <View
                            style={[
                              styles.timeWheelItem,
                              timeDraft?.period === item ? styles.timeWheelItemActive : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeWheelText,
                                timeDraft?.period === item ? styles.timeWheelTextActive : null,
                              ]}
                            >
                              {formatPeriodLabel(item)}
                            </Text>
                          </View>
                        )}
                      />
                    </View>

                    <View style={styles.timeWheelColumn}>
                      <Text style={styles.timeWheelHeader}>시</Text>
                      <FlatList
                        ref={hourWheelRef}
                        data={loopedHourItems}
                        keyExtractor={(item) => item.key}
                        nestedScrollEnabled
                        initialScrollIndex={getLoopAnchorIndex(hourOptions, timeDraft?.hour ?? "09")}
                        getItemLayout={(_, index) => ({
                          length: TIME_WHEEL_ITEM_HEIGHT,
                          offset: TIME_WHEEL_ITEM_HEIGHT * index,
                          index,
                        })}
                        snapToInterval={TIME_WHEEL_ITEM_HEIGHT}
                        decelerationRate="fast"
                        showsVerticalScrollIndicator={false}
                        scrollEventThrottle={16}
                        contentContainerStyle={styles.timeWheelContent}
                        onScroll={(event) => {
                          const next = getLoopValue(hourOptions, event.nativeEvent.contentOffset.y);
                          if (!next) return;
                          setTimeDraft((prev) =>
                            prev?.hour === next
                              ? prev
                              : {
                                  period: prev?.period ?? "AM",
                                  hour: next,
                                  minute: prev?.minute ?? "00",
                                },
                          );
                        }}
                        onMomentumScrollEnd={(event) => {
                          const next = syncLoopWheel(hourWheelRef, hourOptions, event.nativeEvent);
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: prev?.period ?? "AM",
                            hour: next,
                            minute: prev?.minute ?? "00",
                          }));
                        }}
                        onScrollEndDrag={(event) => {
                          const next = syncLoopWheel(hourWheelRef, hourOptions, event.nativeEvent);
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: prev?.period ?? "AM",
                            hour: next,
                            minute: prev?.minute ?? "00",
                          }));
                        }}
                        renderItem={({ item }) => (
                          <View
                            style={[
                              styles.timeWheelItem,
                              timeDraft?.hour === item.value ? styles.timeWheelItemActive : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeWheelText,
                                timeDraft?.hour === item.value ? styles.timeWheelTextActive : null,
                              ]}
                            >
                              {formatHourLabel(item.value)}
                            </Text>
                          </View>
                        )}
                      />
                    </View>

                    <View style={styles.timeWheelColumn}>
                      <Text style={styles.timeWheelHeader}>분</Text>
                      <FlatList
                        ref={minuteWheelRef}
                        data={loopedMinuteItems}
                        keyExtractor={(item) => item.key}
                        nestedScrollEnabled
                        initialScrollIndex={getLoopAnchorIndex(minuteOptions, timeDraft?.minute ?? "00")}
                        getItemLayout={(_, index) => ({
                          length: TIME_WHEEL_ITEM_HEIGHT,
                          offset: TIME_WHEEL_ITEM_HEIGHT * index,
                          index,
                        })}
                        snapToInterval={TIME_WHEEL_ITEM_HEIGHT}
                        decelerationRate="fast"
                        showsVerticalScrollIndicator={false}
                        scrollEventThrottle={16}
                        contentContainerStyle={styles.timeWheelContent}
                        onScroll={(event) => {
                          const next = getLoopValue(minuteOptions, event.nativeEvent.contentOffset.y);
                          if (!next) return;
                          setTimeDraft((prev) =>
                            prev?.minute === next
                              ? prev
                              : {
                                  period: prev?.period ?? "AM",
                                  hour: prev?.hour ?? "09",
                                  minute: next,
                                },
                          );
                        }}
                        onMomentumScrollEnd={(event) => {
                          const next = syncLoopWheel(minuteWheelRef, minuteOptions, event.nativeEvent);
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: prev?.period ?? "AM",
                            hour: prev?.hour ?? "09",
                            minute: next,
                          }));
                        }}
                        onScrollEndDrag={(event) => {
                          const next = syncLoopWheel(minuteWheelRef, minuteOptions, event.nativeEvent);
                          if (!next) return;
                          setTimeDraft((prev) => ({
                            period: prev?.period ?? "AM",
                            hour: prev?.hour ?? "09",
                            minute: next,
                          }));
                        }}
                        renderItem={({ item }) => (
                          <View
                            style={[
                              styles.timeWheelItem,
                              timeDraft?.minute === item.value ? styles.timeWheelItemActive : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeWheelText,
                                timeDraft?.minute === item.value ? styles.timeWheelTextActive : null,
                              ]}
                            >
                              {item.value}
                            </Text>
                          </View>
                        )}
                      />
                    </View>
                  </View>

                </View>
              ) : null}
            </ScrollView>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      <Modal
        visible={isEditScopeDialogOpen}
        transparent
        animationType="fade"
        presentationStyle="overFullScreen"
        onRequestClose={() => setIsEditScopeDialogOpen(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>수정 범위를 선택하세요</Text>
            <Text style={styles.dialogBody}>
              반복 일정 변경 내용을 어디까지 적용할지 선택합니다.
            </Text>
            <View style={styles.deleteScopeGroup}>
              <Pressable
                style={[
                  styles.deleteScopeOption,
                  pendingEditScope === "ALL" ? styles.deleteScopeOptionActive : null,
                ]}
                onPress={() => setPendingEditScope("ALL")}
              >
                <Text
                  style={[
                    styles.deleteScopeTitle,
                    pendingEditScope === "ALL" ? styles.deleteScopeTitleActive : null,
                  ]}
                >
                  전체 적용
                </Text>
                <Text
                  style={[
                    styles.deleteScopeBody,
                    pendingEditScope === "ALL" ? styles.deleteScopeBodyActive : null,
                  ]}
                >
                  반복 일정 전체를 수정
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.deleteScopeOption,
                  pendingEditScope === "THIS" ? styles.deleteScopeOptionActive : null,
                ]}
                onPress={() => setPendingEditScope("THIS")}
              >
                <Text
                  style={[
                    styles.deleteScopeTitle,
                    pendingEditScope === "THIS" ? styles.deleteScopeTitleActive : null,
                  ]}
                >
                  이 일정만 적용
                </Text>
                <Text
                  style={[
                    styles.deleteScopeBody,
                    pendingEditScope === "THIS" ? styles.deleteScopeBodyActive : null,
                  ]}
                >
                  선택한 회차만 따로 수정
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.deleteScopeOption,
                  pendingEditScope === "FOLLOWING" ? styles.deleteScopeOptionActive : null,
                ]}
                onPress={() => setPendingEditScope("FOLLOWING")}
              >
                <Text
                  style={[
                    styles.deleteScopeTitle,
                    pendingEditScope === "FOLLOWING" ? styles.deleteScopeTitleActive : null,
                  ]}
                >
                  이 이후 일정까지 적용
                </Text>
                <Text
                  style={[
                    styles.deleteScopeBody,
                    pendingEditScope === "FOLLOWING" ? styles.deleteScopeBodyActive : null,
                  ]}
                >
                  이번 회차부터 이후 반복 일정 수정
                </Text>
              </Pressable>
            </View>
            <View style={styles.dialogActions}>
              <Pressable
                style={styles.dialogGhost}
                onPress={() => {
                  setIsEditScopeDialogOpen(false);
                  setPendingEditScope("THIS");
                }}
              >
                <Text style={styles.dialogGhostText}>취소</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDanger}
                disabled={isSubmitting}
                onPress={async () => {
                  await submitWithScope(pendingEditScope);
                }}
              >
                <Text style={styles.dialogDangerText}>
                  {isSubmitting ? "저장 중..." : "적용"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={pendingDelete !== null && !isEditorOpen}
        transparent
        animationType="fade"
        presentationStyle="overFullScreen"
        onRequestClose={() => setPendingDelete(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>일정을 삭제할까요?</Text>
            <Text style={styles.dialogBody}>{pendingDelete?.title ?? ""} 일정을 삭제합니다.</Text>
            {pendingDelete?.repeatRule && pendingDelete.repeatRule !== "NONE" ? (
              <View style={styles.deleteScopeGroup}>
                <Pressable
                  style={[
                    styles.deleteScopeOption,
                    pendingDeleteScope === "THIS" ? styles.deleteScopeOptionActive : null,
                  ]}
                  onPress={() => setPendingDeleteScope("THIS")}
                >
                  <Text
                    style={[
                      styles.deleteScopeTitle,
                      pendingDeleteScope === "THIS" ? styles.deleteScopeTitleActive : null,
                    ]}
                  >
                    이 일정만
                  </Text>
                  <Text
                    style={[
                      styles.deleteScopeBody,
                      pendingDeleteScope === "THIS" ? styles.deleteScopeBodyActive : null,
                    ]}
                  >
                    선택한 회차만 삭제
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.deleteScopeOption,
                    pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeOptionActive : null,
                  ]}
                  onPress={() => setPendingDeleteScope("FOLLOWING")}
                >
                  <Text
                    style={[
                      styles.deleteScopeTitle,
                      pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeTitleActive : null,
                    ]}
                  >
                    이후 일정 모두
                  </Text>
                  <Text
                    style={[
                      styles.deleteScopeBody,
                      pendingDeleteScope === "FOLLOWING" ? styles.deleteScopeBodyActive : null,
                    ]}
                  >
                    이 회차부터 이후 반복 삭제
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.deleteScopeOption,
                    pendingDeleteScope === "ALL" ? styles.deleteScopeOptionActive : null,
                  ]}
                  onPress={() => setPendingDeleteScope("ALL")}
                >
                  <Text
                    style={[
                      styles.deleteScopeTitle,
                      pendingDeleteScope === "ALL" ? styles.deleteScopeTitleActive : null,
                    ]}
                  >
                    전체 일정
                  </Text>
                  <Text
                    style={[
                      styles.deleteScopeBody,
                      pendingDeleteScope === "ALL" ? styles.deleteScopeBodyActive : null,
                    ]}
                  >
                    반복 일정을 전부 삭제
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.dialogActions}>
              <Pressable
                style={styles.dialogGhost}
                onPress={() => {
                  setPendingDelete(null);
                  setPendingDeleteScope("THIS");
                }}
              >
                <Text style={styles.dialogGhostText}>취소</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDanger}
                onPress={async () => {
                  if (!pendingDelete) return;
                  await remove(pendingDelete);
                  setPendingDelete(null);
                  setPendingDeleteScope("THIS");
                }}
              >
                <Text style={styles.dialogDangerText}>삭제</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: 14,
    paddingVertical: 16,
    paddingBottom: 96,
    backgroundColor: colors.bg,
  },
  dayViewHeader: {
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dayViewHeaderText: {
    flex: 1,
  },
  summaryRow: {
    marginBottom: 10,
  },
  summaryText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  quickLinkRow: {
    marginBottom: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  quickLinkButton: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  quickLinkButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary,
  },
  floatingAddButton: {
    position: "absolute",
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  floatingAddButtonText: {
    color: "#ffffff",
    fontSize: 28,
    lineHeight: 30,
    fontWeight: "700",
  },
  summaryHint: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textSoft,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
    marginBottom: 14,
  },
  calendarCard: {
    marginHorizontal: -10,
    paddingHorizontal: 2,
    paddingVertical: 12,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 12,
  },
  selectedHeader: {
    flex: 1,
  },
  monthHeaderCenter: {
    flex: 1,
    alignItems: "center",
  },
  monthButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  monthButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  calendarMonthTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    color: colors.text,
  },
  cardCaption: {
    marginTop: 4,
    color: colors.secondary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  selectedDateCaption: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  selectedDateTitle: {
    marginTop: 6,
    fontSize: 20,
    fontWeight: "700",
    color: colors.text,
  },
  weekHeader: {
    flexDirection: "row",
    marginBottom: 6,
  },
  todayButtonRow: {
    alignItems: "center",
    marginBottom: 12,
  },
  todayButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  todayButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary,
  },
  weekdayLabel: {
    width: "14.285714%",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    width: "100%",
    flex: 1,
  },
  calendarPagerViewport: {
    overflow: "hidden",
  },
  calendarPage: {
    justifyContent: "stretch",
  },
  calendarCell: {
    width: "14.285714%",
    height: "20%",
    borderRadius: 0,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderWidth: 0.5,
    borderColor: "#eef1ff",
  },
  calendarCellToday: {
    backgroundColor: "#eef1ff",
    borderColor: colors.secondary,
  },
  calendarCellSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  calendarCellMuted: {
    opacity: 0.45,
  },
  calendarDate: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  calendarDateMuted: {
    color: colors.textMuted,
  },
  calendarDateToday: {
    color: colors.secondary,
  },
  calendarDateSelected: {
    color: "#ffffff",
  },
  calendarEventTitle: {
    marginTop: 3,
    borderRadius: 8,
    backgroundColor: "#eef1ff",
    borderLeftWidth: 3,
    paddingHorizontal: 4,
    paddingVertical: 2,
    fontSize: 9,
    color: colors.text,
    overflow: "hidden",
  },
  calendarEventTitleSelected: {
    backgroundColor: "rgba(255,255,255,0.16)",
    color: "#ffffff",
  },
  calendarMoreLabel: {
    marginTop: 4,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "700",
    color: colors.textSoft,
  },
  calendarMoreLabelSelected: {
    color: "#dbe3ff",
  },
  inlineAddButton: {
    borderRadius: 999,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  inlineAddButtonText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  eventRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#eef1ff",
    gap: 12,
  },
  eventTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  eventRowContent: {
    flex: 1,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  eventMeta: {
    marginTop: 4,
    fontSize: 14,
    color: colors.textSoft,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 999,
  },
  helper: {
    marginTop: 12,
    color: colors.textSoft,
    fontSize: 14,
  },
  inlineWarning: {
    marginBottom: 10,
    color: colors.danger,
    fontSize: 13,
    lineHeight: 20,
  },
  error: {
    marginTop: 12,
    color: colors.danger,
    fontSize: 14,
  },
  sectionSubTitle: {
    marginTop: 18,
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  allDaySection: {
    gap: 10,
    marginTop: 14,
  },
  allDayCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    padding: 12,
  },
  timelineSection: {
    marginTop: 6,
  },
  timelineWrapper: {
    marginTop: 14,
    flexDirection: "row",
    gap: 10,
  },
  timelineHours: {
    width: 52,
  },
  timelineHourCell: {
    height: 64,
  },
  timelineHourLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
  },
  timelineTrack: {
    flex: 1,
    position: "relative",
    minHeight: 24 * 64,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    overflow: "hidden",
  },
  timelineGrid: {
    flex: 1,
  },
  timelineGridLine: {
    height: 64,
    borderBottomWidth: 1,
    borderBottomColor: "#e8ecfb",
    borderStyle: "dashed",
  },
  timelineOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  timelineEmptyState: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "flex-start",
    justifyContent: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  timelineEvent: {
    position: "absolute",
    left: 8,
    right: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: "center",
  },
  timelineTravelEvent: {
    position: "absolute",
    left: 18,
    right: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    backgroundColor: "#ffffff",
    paddingHorizontal: 8,
    paddingVertical: 4,
    justifyContent: "center",
  },
  timelineEventTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  timelineEventMeta: {
    marginTop: 2,
    fontSize: 11,
    color: colors.textSoft,
  },
  timelineTravelTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textSoft,
  },
  editorScreen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  modalSafeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  editorContent: {
    padding: 14,
    paddingBottom: 32,
  },
  editorHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  headerGhostButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  headerGhostText: {
    color: colors.text,
    fontWeight: "700",
  },
  editorTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.text,
  },
  headerSpacer: {
    width: 48,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    marginBottom: 10,
  },
  selectorField: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  selectorLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
  },
  selectorOptionRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectorColorDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  selectorValue: {
    marginTop: 6,
    fontSize: 15,
    color: colors.text,
  },
  selectorValueInline: {
    fontSize: 15,
    color: colors.text,
  },
  selectorPlaceholder: {
    marginTop: 6,
    fontSize: 15,
    color: colors.textMuted,
  },
  halfInput: {
    flex: 1,
  },
  textarea: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  meta: {
    marginTop: 6,
    color: colors.textSoft,
    fontSize: 14,
  },
  primaryButton: {
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    marginTop: 4,
  },
  primaryButtonText: {
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
  },
  secondaryButton: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    marginTop: 10,
  },
  secondaryButtonText: {
    textAlign: "center",
    color: colors.text,
    fontWeight: "700",
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 16, 40, 0.35)",
    justifyContent: "flex-end",
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheetSafeArea: {
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "72%",
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    backgroundColor: colors.surface,
    padding: 20,
  },
  timeSheet: {
    maxHeight: "92%",
    paddingBottom: 40,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 10,
  },
  sheetList: {
    flexGrow: 0,
  },
  sheetOption: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 10,
  },
  sheetOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sheetColorDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    flexShrink: 0,
  },
  sheetOptionActive: {
    borderColor: colors.accent,
    backgroundColor: "#eef1ff",
  },
  sheetOptionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  sheetOptionMeta: {
    marginTop: 4,
    fontSize: 13,
    color: colors.textSoft,
  },
  timePickerCard: {
    marginTop: 10,
    flexShrink: 1,
  },
  datePickerCard: {
    marginTop: 10,
  },
  datePickerClearButton: {
    marginTop: 12,
  },
  timePickerLabel: {
    marginTop: 12,
    marginBottom: 6,
    fontSize: 13,
    fontWeight: "700",
    color: colors.secondary,
  },
  timePickerHint: {
    marginBottom: 10,
    fontSize: 12,
    color: colors.textSoft,
  },
  timeWheelRow: {
    flexDirection: "row",
    gap: 10,
  },
  timeWheelColumn: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    minHeight: TIME_WHEEL_ITEM_HEIGHT * 3 + 44,
    maxHeight: TIME_WHEEL_ITEM_HEIGHT * 3 + 44,
    overflow: "hidden",
    position: "relative",
  },
  timeWheelHeader: {
    paddingTop: 12,
    paddingBottom: 8,
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  timeWheelContent: {
    paddingTop: TIME_WHEEL_ITEM_HEIGHT,
    paddingBottom: TIME_WHEEL_ITEM_HEIGHT,
    paddingHorizontal: 10,
  },
  timeWheelItem: {
    borderRadius: 12,
    height: TIME_WHEEL_ITEM_HEIGHT,
    paddingHorizontal: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  timeWheelItemActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    transform: [{ scale: 1.02 }],
  },
  timeWheelText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  timeWheelTextActive: {
    color: "#ffffff",
  },
  sheetActionButton: {
    alignSelf: "stretch",
    marginTop: 14,
    borderRadius: 999,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sheetActionButtonText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  sheetEmptyCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    padding: 16,
    marginTop: 10,
  },
  sheetEmptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  sheetEmptyBody: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSoft,
  },
  dialogOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(12, 16, 40, 0.35)",
    padding: 24,
  },
  inlineDeleteConfirm: {
    marginTop: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSoft,
    padding: 16,
  },
  dialog: {
    width: "100%",
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    padding: 20,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  dialogBody: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSoft,
  },
  dialogActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
  },
  deleteScopeGroup: {
    marginTop: 16,
    gap: 10,
  },
  deleteScopeOption: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  deleteScopeOptionActive: {
    borderColor: colors.primary,
    backgroundColor: "#eef1ff",
  },
  deleteScopeTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  deleteScopeTitleActive: {
    color: colors.primary,
  },
  deleteScopeBody: {
    marginTop: 4,
    fontSize: 13,
    color: colors.textSoft,
  },
  deleteScopeBodyActive: {
    color: colors.text,
  },
  dialogGhost: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dialogGhostText: {
    color: colors.text,
    fontWeight: "700",
  },
  dialogDanger: {
    borderRadius: radii.md,
    backgroundColor: colors.danger,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dialogDangerText: {
    color: "#fff",
    fontWeight: "700",
  },
});
