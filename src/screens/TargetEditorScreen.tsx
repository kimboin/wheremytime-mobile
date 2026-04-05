import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

type Target = {
  id: number;
  label: string;
  name: string | null;
  phone: string | null;
  relationTypeId: number | null;
  relationType: string | null;
  birthDate: string | null;
  birthCalendar: string | null;
  gender: string | null;
  notifyCycle: string | null;
  notifyIntervalValue: number | null;
  notifyIntervalUnit: string | null;
  memo: string | null;
};

type RelationType = {
  id: number;
  name: string;
};

type SelectionSheet = "relation" | "birthCalendar" | "gender" | "notifyPreset" | "notifyUnit";

const initialForm = {
  name: "",
  phone: "",
  relationTypeId: "",
  birthDate: "",
  birthCalendar: "SOLAR",
  gender: "",
  notifyPreset: "",
  notifyIntervalValue: "",
  notifyIntervalUnit: "",
  memo: "",
};

const notifyPresetOptions = [
  { value: "", label: "선택 안 함" },
  { value: "1-DAY", label: "매일" },
  { value: "1-WEEK", label: "매주" },
  { value: "2-WEEK", label: "2주마다" },
  { value: "1-MONTH", label: "매월" },
  { value: "3-MONTH", label: "3개월마다" },
  { value: "6-MONTH", label: "6개월마다" },
  { value: "1-YEAR", label: "매년" },
  { value: "CUSTOM", label: "직접 입력" },
] as const;

const notifyUnitOptions = [
  { value: "DAY", label: "일" },
  { value: "WEEK", label: "주" },
  { value: "MONTH", label: "개월" },
  { value: "YEAR", label: "년" },
] as const;

function parseLegacyNotifyCycle(value: string | null) {
  if (!value) {
    return { notifyPreset: "", notifyIntervalValue: "", notifyIntervalUnit: "" };
  }

  const match = value.trim().match(/^(\d+)\s*(일|주|개월|달|월|년)$/);
  if (!match) {
    return { notifyPreset: "CUSTOM", notifyIntervalValue: "", notifyIntervalUnit: "" };
  }

  const unit =
    match[2] === "일"
      ? "DAY"
      : match[2] === "주"
        ? "WEEK"
        : match[2] === "년"
          ? "YEAR"
          : "MONTH";
  const presetValue = `${match[1]}-${unit}`;
  const hasPreset = notifyPresetOptions.some((option) => option.value === presetValue);

  return {
    notifyPreset: hasPreset ? presetValue : "CUSTOM",
    notifyIntervalValue: match[1],
    notifyIntervalUnit: unit,
  };
}

function formatBirth(target: Target) {
  if (!target.birthDate) return null;
  return `${target.birthDate}${target.birthCalendar === "LUNAR" ? " · 음력" : " · 양력"}`;
}

function formatGender(value: string | null) {
  if (value === "M") return "남성";
  if (value === "F") return "여성";
  if (value === "O") return "기타";
  return null;
}

export default function TargetEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ compose?: string; targetId?: string }>();
  const { isAuthenticated, isLoading } = useAuth();
  const [targets, setTargets] = useState<Target[]>([]);
  const [relationTypes, setRelationTypes] = useState<RelationType[]>([]);
  const [selectionSheet, setSelectionSheet] = useState<SelectionSheet | null>(null);
  const [form, setForm] = useState(initialForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Target | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedTargetId = typeof params.targetId === "string" ? Number(params.targetId) : null;
  const selectedTarget =
    selectedTargetId === null || Number.isNaN(selectedTargetId)
      ? null
      : targets.find((item) => item.id === selectedTargetId) ?? null;
  const isCreateOpen = params.compose === "1";
  const isEditing = selectedTarget !== null;

  const selectedRelation =
    relationTypes.find((item) => String(item.id) === form.relationTypeId) ?? null;
  const selectedNotifyPreset =
    notifyPresetOptions.find((item) => item.value === form.notifyPreset) ?? notifyPresetOptions[0];
  const selectedNotifyUnit =
    notifyUnitOptions.find((item) => item.value === form.notifyIntervalUnit) ?? null;
  const selectedGender = formatGender(form.gender || null);

  useEffect(() => {
    if (!isAuthenticated) return;

    const load = async () => {
      try {
        setError(null);
        const [targetData, relationData] = await Promise.all([
          mobileApiClient.get<Target[]>("/api/targets", "대상을 불러오지 못했어요."),
          mobileApiClient.get<RelationType[]>("/api/relation-types", "관계를 불러오지 못했어요."),
        ]);
        setTargets(targetData);
        setRelationTypes(relationData);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "대상을 불러오지 못했어요.");
      }
    };

    load();
  }, [isAuthenticated]);

  useEffect(() => {
    if (selectedTarget) {
      const parsedLegacyNotifyCycle = parseLegacyNotifyCycle(selectedTarget.notifyCycle);
      setForm({
        name: selectedTarget.name ?? selectedTarget.label,
        phone: selectedTarget.phone ?? "",
        relationTypeId: selectedTarget.relationTypeId ? String(selectedTarget.relationTypeId) : "",
        birthDate: selectedTarget.birthDate ?? "",
        birthCalendar: selectedTarget.birthCalendar === "LUNAR" ? "LUNAR" : "SOLAR",
        gender: selectedTarget.gender ?? "",
        notifyPreset:
          selectedTarget.notifyIntervalValue !== null && selectedTarget.notifyIntervalUnit
            ? notifyPresetOptions.some(
                (option) =>
                  option.value === `${selectedTarget.notifyIntervalValue}-${selectedTarget.notifyIntervalUnit}`,
              )
              ? `${selectedTarget.notifyIntervalValue}-${selectedTarget.notifyIntervalUnit}`
              : "CUSTOM"
            : parsedLegacyNotifyCycle.notifyPreset,
        notifyIntervalValue:
          selectedTarget.notifyIntervalValue === null
            ? parsedLegacyNotifyCycle.notifyIntervalValue
            : String(selectedTarget.notifyIntervalValue),
        notifyIntervalUnit:
          selectedTarget.notifyIntervalUnit ?? parsedLegacyNotifyCycle.notifyIntervalUnit,
        memo: selectedTarget.memo ?? "",
      });
      setError(null);
      return;
    }

    if (isCreateOpen) {
      setForm(initialForm);
      setError(null);
    }
  }, [isCreateOpen, selectedTarget]);

  const closeEditor = () => {
    setSelectionSheet(null);
    setPendingDelete(null);
    setError(null);
    router.back();
  };

  const submit = async () => {
    if (!form.name.trim()) {
      setError("이름은 필수입니다.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      const resolvedNotifyIntervalValue =
        form.notifyPreset === ""
          ? null
          : form.notifyPreset === "CUSTOM"
            ? form.notifyIntervalValue
              ? Number(form.notifyIntervalValue)
              : null
            : Number(form.notifyPreset.split("-")[0]);
      const resolvedNotifyIntervalUnit =
        form.notifyPreset === ""
          ? null
          : form.notifyPreset === "CUSTOM"
            ? form.notifyIntervalValue
              ? form.notifyIntervalUnit || null
              : null
            : form.notifyPreset.split("-").slice(1).join("-") || null;

      await (
        selectedTarget === null
          ? mobileApiClient.post<Target>(
              "/api/targets",
              {
                label: form.name.trim(),
                name: form.name.trim(),
                phone: form.phone.trim() || null,
                relationTypeId: form.relationTypeId ? Number(form.relationTypeId) : null,
                birthDate: form.birthDate.trim() || null,
                birthCalendar: form.birthDate.trim() ? form.birthCalendar : null,
                gender: form.gender || null,
                notifyIntervalValue: resolvedNotifyIntervalValue,
                notifyIntervalUnit: resolvedNotifyIntervalUnit,
                memo: form.memo.trim() || null,
              },
              "대상을 저장하지 못했어요.",
            )
          : mobileApiClient.request<Target>(`/api/targets/${selectedTarget.id}`, {
              method: "PATCH",
              body: {
                label: form.name.trim(),
                name: form.name.trim(),
                phone: form.phone.trim() || null,
                relationTypeId: form.relationTypeId ? Number(form.relationTypeId) : null,
                birthDate: form.birthDate.trim() || null,
                birthCalendar: form.birthDate.trim() ? form.birthCalendar : null,
                gender: form.gender || null,
                notifyIntervalValue: resolvedNotifyIntervalValue,
                notifyIntervalUnit: resolvedNotifyIntervalUnit,
                memo: form.memo.trim() || null,
              },
              fallbackMessage: "대상을 저장하지 못했어요.",
            })
      );

      router.replace("/(tabs)/targets");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "대상을 저장하지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const remove = async (targetId: number) => {
    try {
      await mobileApiClient.request(`/api/targets/${targetId}`, {
        method: "DELETE",
        fallbackMessage: "대상을 삭제하지 못했어요.",
      });
      router.replace("/(tabs)/targets");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "대상을 삭제하지 못했어요.");
    }
  };

  const title = useMemo(() => (isEditing ? "대상 상세" : "새 대상 추가"), [isEditing]);

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable style={styles.headerGhostButton} onPress={closeEditor}>
            <Text style={styles.headerGhostText}>닫기</Text>
          </Pressable>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              placeholder="이름"
              placeholderTextColor={colors.textMuted}
              value={form.name}
              onChangeText={(value) => setForm((prev) => ({ ...prev, name: value }))}
            />
            <TextInput
              style={styles.input}
              placeholder="전화번호"
              placeholderTextColor={colors.textMuted}
              value={form.phone}
              onChangeText={(value) => setForm((prev) => ({ ...prev, phone: value }))}
            />
            <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("relation")}>
              <Text style={styles.selectorLabel}>관계</Text>
              <Text style={selectedRelation ? styles.selectorValue : styles.selectorPlaceholder}>
                {selectedRelation?.name ?? "관계를 선택하세요"}
              </Text>
            </Pressable>
            <TextInput
              style={styles.input}
              placeholder="생일 YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              value={form.birthDate}
              onChangeText={(value) => setForm((prev) => ({ ...prev, birthDate: value }))}
            />
            <Pressable
              style={styles.selectorField}
              onPress={() => setSelectionSheet("birthCalendar")}
            >
              <Text style={styles.selectorLabel}>생일 구분</Text>
              <Text style={styles.selectorValue}>
                {form.birthCalendar === "LUNAR" ? "음력" : "양력"}
              </Text>
            </Pressable>
            <Pressable style={styles.selectorField} onPress={() => setSelectionSheet("gender")}>
              <Text style={styles.selectorLabel}>성별</Text>
              <Text style={selectedGender ? styles.selectorValue : styles.selectorPlaceholder}>
                {selectedGender ?? "성별 선택"}
              </Text>
            </Pressable>
            <Pressable
              style={styles.selectorField}
              onPress={() => setSelectionSheet("notifyPreset")}
            >
              <Text style={styles.selectorLabel}>연락/만남 주기</Text>
              <Text style={form.notifyPreset ? styles.selectorValue : styles.selectorPlaceholder}>
                {selectedNotifyPreset.label}
              </Text>
            </Pressable>
            {form.notifyPreset === "CUSTOM" ? (
              <View style={styles.inlineRow}>
                <TextInput
                  style={[styles.input, styles.halfInput]}
                  placeholder="주기 값"
                  placeholderTextColor={colors.textMuted}
                  value={form.notifyIntervalValue}
                  onChangeText={(value) =>
                    setForm((prev) => ({ ...prev, notifyIntervalValue: value }))
                  }
                />
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => setSelectionSheet("notifyUnit")}
                >
                  <Text style={styles.selectorLabel}>단위</Text>
                  <Text style={selectedNotifyUnit ? styles.selectorValue : styles.selectorPlaceholder}>
                    {selectedNotifyUnit?.label ?? "단위 선택"}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <TextInput
              style={[styles.input, styles.textarea]}
              placeholder="메모"
              placeholderTextColor={colors.textMuted}
              value={form.memo}
              multiline
              onChangeText={(value) => setForm((prev) => ({ ...prev, memo: value }))}
            />
          </View>

          {selectedTarget ? (
            <View style={styles.detailCard}>
              <Text style={styles.detailLine}>관계: {selectedTarget.relationType ?? "관계 없음"}</Text>
              <Text style={styles.detailLine}>생일: {formatBirth(selectedTarget) ?? "-"}</Text>
              <Text style={styles.detailLine}>성별: {formatGender(selectedTarget.gender) ?? "-"}</Text>
              <Text style={styles.detailLine}>연락 주기: {selectedTarget.notifyCycle ?? "-"}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.actionBar}>
          {selectedTarget ? (
            <Pressable style={styles.deleteButton} onPress={() => setPendingDelete(selectedTarget)}>
              <Text style={styles.deleteButtonText}>삭제</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.saveButton} onPress={submit} disabled={isSubmitting}>
            <Text style={styles.saveButtonText}>{isSubmitting ? "저장 중..." : "저장"}</Text>
          </Pressable>
        </View>
      </View>

      <Modal
        visible={selectionSheet !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectionSheet(null)}
      >
        <Pressable style={styles.sheetOverlay} onPress={() => setSelectionSheet(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>
              {selectionSheet === "relation"
                ? "관계 선택"
                : selectionSheet === "birthCalendar"
                  ? "생일 구분"
                  : selectionSheet === "gender"
                    ? "성별 선택"
                    : selectionSheet === "notifyPreset"
                      ? "연락/만남 주기"
                      : "단위 선택"}
            </Text>
            <ScrollView style={styles.sheetList}>
              {selectionSheet === "relation" ? (
                <>
                  <Pressable
                    style={[styles.sheetOption, !form.relationTypeId ? styles.sheetOptionActive : null]}
                    onPress={() => {
                      setForm((prev) => ({ ...prev, relationTypeId: "" }));
                      setSelectionSheet(null);
                    }}
                  >
                    <Text style={styles.sheetOptionTitle}>선택 안 함</Text>
                  </Pressable>
                  {relationTypes.map((item) => (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.sheetOption,
                        form.relationTypeId === String(item.id) ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, relationTypeId: String(item.id) }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.name}</Text>
                    </Pressable>
                  ))}
                </>
              ) : null}
              {selectionSheet === "birthCalendar"
                ? ["SOLAR", "LUNAR"].map((item) => (
                    <Pressable
                      key={item}
                      style={[
                        styles.sheetOption,
                        form.birthCalendar === item ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, birthCalendar: item }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item === "LUNAR" ? "음력" : "양력"}</Text>
                    </Pressable>
                  ))
                : null}
              {selectionSheet === "gender"
                ? [
                    { value: "", label: "선택 안 함" },
                    { value: "M", label: "남성" },
                    { value: "F", label: "여성" },
                    { value: "O", label: "기타" },
                  ].map((item) => (
                    <Pressable
                      key={item.value || "none"}
                      style={[
                        styles.sheetOption,
                        form.gender === item.value ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, gender: item.value }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.label}</Text>
                    </Pressable>
                  ))
                : null}
              {selectionSheet === "notifyPreset"
                ? notifyPresetOptions.map((item) => (
                    <Pressable
                      key={item.value || "none"}
                      style={[
                        styles.sheetOption,
                        form.notifyPreset === item.value ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({
                          ...prev,
                          notifyPreset: item.value,
                          notifyIntervalValue: item.value === "CUSTOM" ? prev.notifyIntervalValue : "",
                          notifyIntervalUnit: item.value === "CUSTOM" ? prev.notifyIntervalUnit : "",
                        }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.label}</Text>
                    </Pressable>
                  ))
                : null}
              {selectionSheet === "notifyUnit"
                ? notifyUnitOptions.map((item) => (
                    <Pressable
                      key={item.value}
                      style={[
                        styles.sheetOption,
                        form.notifyIntervalUnit === item.value ? styles.sheetOptionActive : null,
                      ]}
                      onPress={() => {
                        setForm((prev) => ({ ...prev, notifyIntervalUnit: item.value }));
                        setSelectionSheet(null);
                      }}
                    >
                      <Text style={styles.sheetOptionTitle}>{item.label}</Text>
                    </Pressable>
                  ))
                : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>대상을 삭제할까요?</Text>
            <Text style={styles.dialogBody}>
              {pendingDelete?.name ?? pendingDelete?.label ?? ""} 항목을 삭제합니다.
            </Text>
            <View style={styles.dialogActions}>
              <Pressable style={styles.dialogGhost} onPress={() => setPendingDelete(null)}>
                <Text style={styles.dialogGhostText}>취소</Text>
              </Pressable>
              <Pressable
                style={styles.dialogDanger}
                onPress={async () => {
                  if (!pendingDelete) return;
                  await remove(pendingDelete.id);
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
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.text,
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
  headerSpacer: {
    width: 48,
  },
  error: {
    marginBottom: 10,
    color: colors.danger,
    fontSize: 14,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: 24,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
  },
  detailCard: {
    marginTop: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    padding: 16,
  },
  detailLine: {
    fontSize: 14,
    color: colors.textSoft,
    marginTop: 4,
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
    backgroundColor: colors.surfaceSoft,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  selectorLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
  },
  selectorValue: {
    marginTop: 6,
    fontSize: 15,
    color: colors.text,
  },
  selectorPlaceholder: {
    marginTop: 6,
    fontSize: 15,
    color: colors.textMuted,
  },
  inlineRow: {
    flexDirection: "row",
    gap: 10,
  },
  halfInput: {
    flex: 1,
  },
  textarea: {
    minHeight: 100,
    textAlignVertical: "top",
  },
  actionBar: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 12,
    paddingBottom: 16,
  },
  saveButton: {
    flex: 1,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    paddingVertical: 14,
  },
  saveButtonText: {
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
  },
  deleteButton: {
    flex: 1,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
  },
  deleteButtonText: {
    textAlign: "center",
    color: colors.danger,
    fontWeight: "700",
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 16, 40, 0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "70%",
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    backgroundColor: colors.surface,
    padding: 20,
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
  sheetOptionActive: {
    borderColor: colors.accent,
    backgroundColor: "#eef1ff",
  },
  sheetOptionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: "rgba(12, 16, 40, 0.35)",
    justifyContent: "center",
    padding: 24,
  },
  dialog: {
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
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSoft,
  },
  dialogActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  dialogGhost: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    backgroundColor: colors.surface,
  },
  dialogGhostText: {
    textAlign: "center",
    color: colors.text,
    fontWeight: "700",
  },
  dialogDanger: {
    flex: 1,
    borderRadius: radii.md,
    paddingVertical: 12,
    backgroundColor: colors.danger,
  },
  dialogDangerText: {
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
  },
});
