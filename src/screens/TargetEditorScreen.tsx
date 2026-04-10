import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import * as Contacts from "expo-contacts";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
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
  extraPhone: string | null;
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

type ContactItem = {
  id: string;
  name: string;
  phone: string;
};

type SelectionSheet = "relation" | "birthCalendar" | "gender" | "notifyPreset" | "notifyUnit";

const initialForm = {
  name: "",
  phone: "",
  extraPhone: "",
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

function formatGender(value: string | null) {
  if (value === "M") return "남성";
  if (value === "F") return "여성";
  return null;
}

function normalizePhoneNumber(value: string) {
  const hasPlusPrefix = value.trim().startsWith("+");
  const digits = value.replace(/\D/g, "");

  if (digits.startsWith("82")) {
    const local = digits.slice(2);
    if (!local) return "";
    if (local.startsWith("0")) return local;
    return `0${local}`;
  }

  return hasPlusPrefix ? `+${digits}` : digits;
}

function isKoreanPhoneNumber(value: string) {
  return /^0\d+$/.test(value);
}

function formatBirthDate(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);

  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function formatPhoneNumber(value: string) {
  const normalized = normalizePhoneNumber(value);

  if (!normalized) return "";
  if (!isKoreanPhoneNumber(normalized)) return normalized;

  const digits = normalized.slice(0, 11);

  if (digits.startsWith("02")) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2, digits.length - 4)}-${digits.slice(-4)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
  }

  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export default function TargetEditorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ compose?: string; targetId?: string }>();
  const { isAuthenticated, isLoading } = useAuth();
  const [targets, setTargets] = useState<Target[]>([]);
  const [relationTypes, setRelationTypes] = useState<RelationType[]>([]);
  const [selectionSheet, setSelectionSheet] = useState<SelectionSheet | null>(null);
  const [form, setForm] = useState(initialForm);
  const [contactQuery, setContactQuery] = useState("");
  const [contactOptions, setContactOptions] = useState<ContactItem[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [isContactPickerOpen, setIsContactPickerOpen] = useState(false);
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [isLoadingTargetData, setIsLoadingTargetData] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Target | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedTargetId = typeof params.targetId === "string" ? Number(params.targetId) : null;
  const hasTargetId = selectedTargetId !== null && !Number.isNaN(selectedTargetId);
  const selectedTarget =
    !hasTargetId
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
  const filteredContactOptions = useMemo(
    () =>
      contactOptions.filter((contact) =>
        `${contact.name} ${contact.phone}`.toLowerCase().includes(contactQuery.trim().toLowerCase()),
      ),
    [contactOptions, contactQuery],
  );
  const selectedContactCount = selectedContactIds.length;
  const isAllFilteredSelected =
    filteredContactOptions.length > 0 &&
    filteredContactOptions.every((contact) => selectedContactIds.includes(contact.id));

  useEffect(() => {
    if (!isAuthenticated) return;

    const load = async () => {
      try {
        setIsLoadingTargetData(true);
        setError(null);
        const [targetData, relationData] = await Promise.all([
          mobileApiClient.get<Target[]>("/api/targets", "대상을 불러오지 못했어요."),
          mobileApiClient.get<RelationType[]>("/api/relation-types", "관계를 불러오지 못했어요."),
        ]);
        setTargets(targetData);
        setRelationTypes(relationData);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "대상을 불러오지 못했어요.");
      } finally {
        setIsLoadingTargetData(false);
      }
    };

    load();
  }, [isAuthenticated]);

  useEffect(() => {
    if (selectedTarget) {
      const parsedLegacyNotifyCycle = parseLegacyNotifyCycle(selectedTarget.notifyCycle);
      setForm({
        name: selectedTarget.name ?? selectedTarget.label,
        phone: formatPhoneNumber(selectedTarget.phone ?? ""),
        extraPhone: formatPhoneNumber(selectedTarget.extraPhone ?? ""),
        relationTypeId: selectedTarget.relationTypeId ? String(selectedTarget.relationTypeId) : "",
        birthDate: formatBirthDate(selectedTarget.birthDate ?? ""),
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
    setIsContactPickerOpen(false);
    setSelectedContactIds([]);
    setError(null);
    router.back();
  };

  const openContactPicker = async () => {
    try {
      setIsLoadingContacts(true);
      setError(null);

      const existingPermission = await Contacts.getPermissionsAsync();
      const permission =
        existingPermission.status === "granted"
          ? existingPermission
          : await Contacts.requestPermissionsAsync();

      if (permission.status !== "granted") {
        setError("연락처 권한이 없어 가져올 수 없어요.");
        return;
      }

      const response = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers],
        sort: Contacts.SortTypes.FirstName,
      });

      const nextContacts = response.data
        .map((contact) => {
          const phone = contact.phoneNumbers
            ?.map((item) => item.number?.trim() ?? "")
            .find((item) => item.length > 0);

          if (!contact.name || !phone) return null;

          return {
            id: contact.id,
            name: contact.name,
            phone: formatPhoneNumber(phone),
          };
        })
        .filter((contact): contact is ContactItem => Boolean(contact))
        .sort((left, right) => left.name.localeCompare(right.name, "ko"));

      if (nextContacts.length === 0) {
        setError("전화번호가 있는 연락처가 없습니다.");
        return;
      }

      setContactOptions(nextContacts);
      setContactQuery("");
      setSelectedContactIds([]);
      setIsContactPickerOpen(true);
    } catch (contactError) {
      setError(contactError instanceof Error ? contactError.message : "연락처를 불러오지 못했어요.");
    } finally {
      setIsLoadingContacts(false);
    }
  };

  const toggleContact = (contactId: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId],
    );
  };

  const toggleSelectAllFilteredContacts = () => {
    setSelectedContactIds((prev) => {
      if (isAllFilteredSelected) {
        return prev.filter((id) => !filteredContactOptions.some((contact) => contact.id === id));
      }

      const next = new Set(prev);
      for (const contact of filteredContactOptions) {
        next.add(contact.id);
      }
      return [...next];
    });
  };

  const createTargetsFromSelectedContacts = async () => {
    if (selectedContactIds.length === 0) {
      setError("추가할 연락처를 선택하세요.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const selectedContacts = contactOptions.filter((contact) => selectedContactIds.includes(contact.id));

      await Promise.all(
        selectedContacts.map((contact) =>
          mobileApiClient.post<Target>(
            "/api/targets",
            {
              label: contact.name,
              name: contact.name,
              phone: formatPhoneNumber(contact.phone) || null,
              extraPhone: null,
              relationTypeId: null,
              birthDate: null,
              birthCalendar: null,
              gender: null,
              notifyIntervalValue: null,
              notifyIntervalUnit: null,
              memo: null,
            },
            "대상을 저장하지 못했어요.",
          ),
        ),
      );

      setIsContactPickerOpen(false);
      setSelectedContactIds([]);
      setContactQuery("");
      router.replace("/(tabs)/targets");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "대상을 저장하지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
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
                extraPhone: form.extraPhone.trim() || null,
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
                extraPhone: form.extraPhone.trim() || null,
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

      router.back();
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
      router.back();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "대상을 삭제하지 못했어요.");
    }
  };

  const title = useMemo(() => (hasTargetId ? "대상 상세" : "새 대상 추가"), [hasTargetId]);

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  if (hasTargetId && isLoadingTargetData && !selectedTarget) {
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
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>대상 정보를 불러오는 중...</Text>
          </View>
        </View>
      </SafeAreaView>
    );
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
            {!isEditing ? (
              <Pressable
                style={[
                  styles.contactImportButton,
                  isLoadingContacts ? styles.contactImportButtonDisabled : null,
                ]}
                onPress={openContactPicker}
                disabled={isLoadingContacts || isSubmitting}
              >
                <Text style={styles.contactImportButtonText}>
                  {isLoadingContacts ? "연락처 불러오는 중..." : "휴대폰 연락처 가져오기"}
                </Text>
              </Pressable>
            ) : null}
            <TextInput
              style={styles.input}
              placeholder="이름"
              placeholderTextColor={colors.textMuted}
              value={form.name}
              onChangeText={(value) => setForm((prev) => ({ ...prev, name: value }))}
            />
            <TextInput
              style={styles.input}
              placeholder="연락처1"
              placeholderTextColor={colors.textMuted}
              value={form.phone}
              keyboardType="phone-pad"
              onChangeText={(value) =>
                setForm((prev) => ({ ...prev, phone: formatPhoneNumber(value) }))
              }
            />
            <TextInput
              style={styles.input}
              placeholder="연락처2"
              placeholderTextColor={colors.textMuted}
              value={form.extraPhone}
              keyboardType="phone-pad"
              onChangeText={(value) =>
                setForm((prev) => ({ ...prev, extraPhone: formatPhoneNumber(value) }))
              }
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
              keyboardType="number-pad"
              onChangeText={(value) =>
                setForm((prev) => ({ ...prev, birthDate: formatBirthDate(value) }))
              }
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
                <Pressable
                  style={[styles.selectorField, styles.halfInput]}
                  onPress={() => setSelectionSheet("notifyUnit")}
                >
                  <Text style={styles.selectorLabel}>주기 단위</Text>
                  <Text style={selectedNotifyUnit ? styles.selectorValue : styles.selectorPlaceholder}>
                    {selectedNotifyUnit?.label ?? "단위 선택"}
                  </Text>
                </Pressable>
                <TextInput
                  style={[styles.input, styles.halfInput]}
                  placeholder="주기 수"
                  placeholderTextColor={colors.textMuted}
                  value={form.notifyIntervalValue}
                  onChangeText={(value) =>
                    setForm((prev) => ({ ...prev, notifyIntervalValue: value }))
                  }
                />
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
        visible={isContactPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsContactPickerOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalKeyboardFrame}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
        >
          <Pressable style={styles.sheetOverlay} onPress={() => setIsContactPickerOpen(false)}>
            <Pressable style={[styles.sheet, styles.contactSheet]} onPress={() => {}}>
              <Text style={styles.sheetTitle}>연락처 선택</Text>
              <View style={styles.contactPickerToolbar}>
                <Text style={styles.contactPickerMeta}>선택 {selectedContactCount}건</Text>
                <Pressable style={styles.contactSelectAllButton} onPress={toggleSelectAllFilteredContacts}>
                  <Text style={styles.contactSelectAllButtonText}>
                    {isAllFilteredSelected ? "전체 해제" : "전체 선택"}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                style={styles.searchInput}
                placeholder="이름 또는 전화번호 검색"
                placeholderTextColor={colors.textMuted}
                value={contactQuery}
                onChangeText={setContactQuery}
              />
              <ScrollView style={styles.sheetList} keyboardShouldPersistTaps="handled">
                {filteredContactOptions.map((contact) => (
                  <Pressable
                    key={contact.id}
                    style={[
                      styles.sheetOption,
                      selectedContactIds.includes(contact.id) ? styles.sheetOptionActive : null,
                    ]}
                    onPress={() => toggleContact(contact.id)}
                  >
                    <View style={styles.contactOptionRow}>
                      <View style={styles.contactOptionText}>
                        <Text style={styles.sheetOptionTitle}>{contact.name}</Text>
                        <Text style={styles.sheetOptionMeta}>{contact.phone}</Text>
                      </View>
                      <View
                        style={[
                          styles.contactCheck,
                          selectedContactIds.includes(contact.id) ? styles.contactCheckActive : null,
                        ]}
                      >
                        <Text style={styles.contactCheckText}>
                          {selectedContactIds.includes(contact.id) ? "✓" : ""}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
                {filteredContactOptions.length === 0 ? (
                  <View style={styles.emptyContactCard}>
                    <Text style={styles.emptyContactText}>표시할 연락처가 없습니다.</Text>
                  </View>
                ) : null}
              </ScrollView>
              <View style={styles.contactPickerActions}>
                <Pressable
                  style={styles.dialogGhost}
                  onPress={() => {
                    setIsContactPickerOpen(false);
                    setSelectedContactIds([]);
                    setContactQuery("");
                  }}
                >
                  <Text style={styles.dialogGhostText}>취소</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.saveButton,
                    selectedContactCount === 0 || isSubmitting ? styles.contactImportButtonDisabled : null,
                  ]}
                  onPress={createTargetsFromSelectedContacts}
                  disabled={selectedContactCount === 0 || isSubmitting}
                >
                  <Text style={styles.saveButtonText}>
                    {isSubmitting ? "추가 중..." : `선택한 연락처 추가${selectedContactCount ? ` (${selectedContactCount})` : ""}`}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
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
  modalKeyboardFrame: {
    flex: 1,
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
  loadingCard: {
    marginTop: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
  },
  loadingText: {
    fontSize: 15,
    color: colors.textSoft,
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
  searchInput: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    marginTop: 4,
    marginBottom: 10,
  },
  contactImportButton: {
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  contactImportButtonDisabled: {
    opacity: 0.7,
  },
  contactImportButtonText: {
    textAlign: "center",
    color: colors.text,
    fontWeight: "700",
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
  contactSheet: {
    maxHeight: "82%",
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
  contactPickerToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 2,
  },
  contactPickerMeta: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.secondary,
  },
  contactSelectAllButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  contactSelectAllButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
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
  contactOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  contactOptionText: {
    flex: 1,
  },
  contactCheck: {
    width: 24,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  contactCheckActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  contactCheckText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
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
  emptyContactCard: {
    marginTop: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    padding: 14,
    backgroundColor: colors.surfaceSoft,
  },
  emptyContactText: {
    fontSize: 14,
    color: colors.textSoft,
  },
  contactPickerActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 14,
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
