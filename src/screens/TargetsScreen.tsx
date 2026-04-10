import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Platform } from "react-native";
import { getAuthToken } from "@/auth/storage";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { env } from "@/config/env";
import { colors, radii } from "@/theme";

type Target = {
  id: number;
  label: string;
  name: string | null;
  relationTypeId: number | null;
  relationType: string | null;
  notifyCycle: string | null;
};

type RelationType = {
  id: number;
  name: string;
};

const UNCLASSIFIED_RELATION_FILTER = "__unclassified__";

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const CHOSEONG_INTERVAL = 588;
const CHOSEONG = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

function toChoseong(value: string) {
  return [...value]
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code < HANGUL_START || code > HANGUL_END) return char;
      return CHOSEONG[Math.floor((code - HANGUL_START) / CHOSEONG_INTERVAL)] ?? char;
    })
    .join("");
}

function getIndexKey(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "#";

  const first = trimmed[0];
  const code = first.charCodeAt(0);

  if (code >= HANGUL_START && code <= HANGUL_END) {
    return CHOSEONG[Math.floor((code - HANGUL_START) / CHOSEONG_INTERVAL)] ?? "#";
  }

  const consonant = toChoseong(first);
  if (CHOSEONG.includes(consonant)) return consonant;

  return /^[A-Za-z]$/.test(first) ? first.toUpperCase() : "#";
}

function matchesTargetQuery(name: string, query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;

  const normalizedName = name.toLowerCase();
  if (normalizedName.includes(normalizedQuery)) return true;

  return toChoseong(name).includes(query.trim());
}

export default function TargetsScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const listScrollRef = useRef<ScrollView | null>(null);
  const sectionOffsetsRef = useRef<Record<string, number>>({});
  const [targets, setTargets] = useState<Target[]>([]);
  const [relationTypes, setRelationTypes] = useState<RelationType[]>([]);
  const [query, setQuery] = useState("");
  const [relationFilterId, setRelationFilterId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const selectedRelationFilter =
    relationFilterId === UNCLASSIFIED_RELATION_FILTER
      ? null
      : relationTypes.find((item) => String(item.id) === relationFilterId) ?? null;
  const filteredTargets = useMemo(
    () =>
      targets
        .filter((target) => {
          const matchesQuery = matchesTargetQuery(target.name ?? target.label, query);
          const matchesRelation =
            !relationFilterId
              ? true
              : relationFilterId === UNCLASSIFIED_RELATION_FILTER
                ? target.relationTypeId === null
                : String(target.relationTypeId ?? "") === relationFilterId;
          return matchesQuery && matchesRelation;
        })
        .sort((left, right) => {
          const leftName = (left.name ?? left.label).trim();
          const rightName = (right.name ?? right.label).trim();
          return leftName.localeCompare(rightName, "ko") || left.id - right.id;
        }),
    [query, relationFilterId, targets],
  );
  const groupedTargets = useMemo(() => {
    const groups = new Map<string, Target[]>();

    for (const target of filteredTargets) {
      const key = getIndexKey(target.name ?? target.label);
      const current = groups.get(key) ?? [];
      current.push(target);
      groups.set(key, current);
    }

    return [...groups.entries()]
      .sort(([left], [right]) => {
        const leftIndex = CHOSEONG.indexOf(left);
        const rightIndex = CHOSEONG.indexOf(right);

        if (leftIndex >= 0 && rightIndex >= 0) return leftIndex - rightIndex;
        if (leftIndex >= 0) return -1;
        if (rightIndex >= 0) return 1;
        return left.localeCompare(right, "ko");
      })
      .map(([key, items]) => ({ key, items }));
  }, [filteredTargets]);
  const visibleIndexKeys = useMemo(() => groupedTargets.map((group) => group.key), [groupedTargets]);

  const handlePressIndex = (key: string) => {
    const offset = sectionOffsetsRef.current[key];
    if (offset === undefined) return;
    listScrollRef.current?.scrollTo({ y: Math.max(0, offset - 8), animated: true });
  };

  const load = useCallback(async () => {
    if (!isAuthenticated) return;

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
  }, [isAuthenticated]);

  const handleExportTargets = useCallback(async () => {
    try {
      setIsDownloading(true);
      setError(null);

      const token = await getAuthToken();
      const url = `${env.apiBaseUrl}/api/targets/export`;
      const filename = `targets-${new Date().toISOString().slice(0, 10)}.xlsx`;

      if (Platform.OS === "web") {
        const response = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });

        if (!response.ok) {
          throw new Error("엑셀 파일을 내려받지 못했어요.");
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
        return;
      }

      const fileUri = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}${filename}`;
      const download = await FileSystem.downloadAsync(url, fileUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error("이 기기에서는 파일 공유를 지원하지 않아요.");
      }

      await Sharing.shareAsync(download.uri, {
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        dialogTitle: "대상 목록 엑셀 공유",
      });
    } catch (downloadError) {
      setError(
        downloadError instanceof Error ? downloadError.message : "엑셀 파일을 내려받지 못했어요.",
      );
    } finally {
      setIsDownloading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!isLoading && !isAuthenticated) {
    return <Redirect href="/login" />;
  }

  return (
    <View style={styles.container}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.listHeader}>
        <View style={styles.listHeaderTitleRow}>
          <Text style={styles.listTitle}>대상 목록</Text>
          <Text style={styles.listCount}>{targets.length}명</Text>
        </View>
        <Pressable
          style={[styles.exportButton, isDownloading ? styles.exportButtonDisabled : null]}
          onPress={handleExportTargets}
          disabled={isDownloading}
        >
          <Text style={styles.exportButtonText}>
            {isDownloading ? "다운로드 중..." : "엑셀 다운로드"}
          </Text>
        </Pressable>
      </View>
      <TextInput
        style={styles.searchInput}
        placeholder="이름 검색"
        placeholderTextColor={colors.textMuted}
        value={query}
        onChangeText={setQuery}
      />
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>관계 필터</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
          <Pressable
            style={[styles.filterChip, !relationFilterId ? styles.filterChipActive : null]}
            onPress={() => setRelationFilterId("")}
          >
            <Text
              style={[styles.filterChipText, !relationFilterId ? styles.filterChipTextActive : null]}
            >
              전체
            </Text>
          </Pressable>
          {relationTypes.map((item) => (
            <Pressable
              key={item.id}
              style={[
                styles.filterChip,
                relationFilterId === String(item.id) ? styles.filterChipActive : null,
              ]}
              onPress={() => setRelationFilterId(String(item.id))}
            >
              <Text
                style={[
                  styles.filterChipText,
                  relationFilterId === String(item.id) ? styles.filterChipTextActive : null,
                ]}
              >
                {item.name}
              </Text>
            </Pressable>
          ))}
          <Pressable
            style={[
              styles.filterChip,
              relationFilterId === UNCLASSIFIED_RELATION_FILTER ? styles.filterChipActive : null,
            ]}
            onPress={() => setRelationFilterId(UNCLASSIFIED_RELATION_FILTER)}
          >
            <Text
              style={[
                styles.filterChipText,
                relationFilterId === UNCLASSIFIED_RELATION_FILTER
                  ? styles.filterChipTextActive
                  : null,
              ]}
            >
              미분류
            </Text>
          </Pressable>
        </ScrollView>
      </View>
      <View style={styles.listArea}>
        {visibleIndexKeys.length > 0 ? (
          <View style={styles.indexRail}>
            {visibleIndexKeys.map((key) => (
              <Pressable key={key} style={styles.indexButton} onPress={() => handlePressIndex(key)}>
                <Text style={styles.indexButtonText}>{key}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ScrollView ref={listScrollRef} contentContainerStyle={styles.listContent}>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderText, styles.nameColumn]}>이름</Text>
            <Text style={[styles.tableHeaderText, styles.relationColumn]}>관계</Text>
            <Text style={[styles.tableHeaderText, styles.cycleColumn]}>만남 주기</Text>
            <View style={styles.arrowColumn} />
          </View>
          {groupedTargets.map((group) => (
            <View
              key={group.key}
              onLayout={(event) => {
                sectionOffsetsRef.current[group.key] = event.nativeEvent.layout.y;
              }}
            >
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionHeaderText}>{group.key}</Text>
              </View>
              {group.items.map((target) => (
                <Pressable
                  key={target.id}
                  style={styles.rowItem}
                  onPress={() =>
                    router.push({
                      pathname: "/target-editor",
                      params: { targetId: String(target.id) },
                    })
                  }
                >
                  <View style={styles.rowMain}>
                    <Text style={[styles.rowTitle, styles.nameColumn]} numberOfLines={1}>
                      {target.name ?? target.label}
                    </Text>
                    <Text style={[styles.rowMetaInline, styles.relationColumn]} numberOfLines={1}>
                      {target.relationType ?? "-"}
                    </Text>
                    <Text style={[styles.rowMetaInline, styles.cycleColumn]} numberOfLines={1}>
                      {target.notifyCycle ?? "-"}
                    </Text>
                  </View>
                  <Text style={[styles.rowArrow, styles.arrowColumn]}>›</Text>
                </Pressable>
              ))}
            </View>
          ))}
          {filteredTargets.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>표시할 대상이 없습니다.</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
      <Pressable
        style={styles.floatingAddButton}
        onPress={() => router.push({ pathname: "/target-editor", params: { compose: "1" } })}
      >
        <Text style={styles.floatingAddButtonText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
    paddingTop: 14,
    paddingBottom: 14,
  },
  listTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  listHeaderTitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    flexShrink: 1,
  },
  listCount: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textSoft,
  },
  exportButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  exportButtonDisabled: {
    opacity: 0.7,
  },
  exportButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  error: {
    marginBottom: 10,
    color: colors.danger,
    fontSize: 14,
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
    marginBottom: 12,
  },
  filterRow: {
    marginBottom: 20,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
    marginBottom: 8,
  },
  filterChips: {
    gap: 8,
    paddingRight: 4,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChipActive: {
    borderColor: colors.accent,
    backgroundColor: "#eef1ff",
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSoft,
  },
  filterChipTextActive: {
    color: colors.text,
  },
  listArea: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
  },
  listContent: {
    paddingBottom: 12,
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tableHeaderText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.secondary,
  },
  sectionHeader: {
    paddingTop: 10,
    paddingBottom: 6,
  },
  sectionHeaderText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.secondary,
  },
  rowItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: "#eef1ff",
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingRight: 12,
  },
  nameColumn: {
    flex: 1.3,
  },
  relationColumn: {
    flex: 0.9,
  },
  cycleColumn: {
    flex: 0.9,
  },
  arrowColumn: {
    width: 20,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  rowMetaInline: {
    fontSize: 13,
    color: colors.textSoft,
  },
  rowArrow: {
    fontSize: 22,
    fontWeight: "700",
    color: colors.secondary,
  },
  emptyCard: {
    marginTop: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    padding: 14,
    backgroundColor: colors.surfaceSoft,
  },
  emptyText: {
    color: colors.textSoft,
    fontSize: 14,
  },
  indexRail: {
    alignSelf: "stretch",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
  },
  indexButton: {
    minWidth: 24,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  indexButtonText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.secondary,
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
});
