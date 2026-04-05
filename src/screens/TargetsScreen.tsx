import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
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

export default function TargetsScreen() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [targets, setTargets] = useState<Target[]>([]);
  const [relationTypes, setRelationTypes] = useState<RelationType[]>([]);
  const [query, setQuery] = useState("");
  const [relationFilterId, setRelationFilterId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedRelationFilter =
    relationTypes.find((item) => String(item.id) === relationFilterId) ?? null;
  const filteredTargets = useMemo(
    () =>
      targets.filter((target) => {
        const matchesQuery = [target.name ?? target.label]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase());
        const matchesRelation =
          !relationFilterId || String(target.relationTypeId ?? "") === relationFilterId;
        return matchesQuery && matchesRelation;
      }),
    [query, relationFilterId, targets],
  );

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
      <View style={styles.listCard}>
        <Text style={styles.listTitle}>대상 목록</Text>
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
          </ScrollView>
        </View>
        <ScrollView>
          {filteredTargets.map((target) => (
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
              <View>
                <Text style={styles.rowTitle}>{target.name ?? target.label}</Text>
                <Text style={styles.rowMeta}>
                  {target.relationType ?? selectedRelationFilter?.name ?? "관계 없음"}
                </Text>
                <Text style={styles.rowMeta}>연락/만남 주기: {target.notifyCycle ?? "-"}</Text>
              </View>
              <Text style={styles.rowArrow}>›</Text>
            </Pressable>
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
    padding: 14,
  },
  listCard: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 14,
  },
  listTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 12,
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
    marginBottom: 12,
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
  rowItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: "#eef1ff",
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  rowMeta: {
    marginTop: 4,
    fontSize: 14,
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
