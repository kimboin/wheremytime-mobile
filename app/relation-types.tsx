import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { mobileApiClient } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { colors, radii } from "@/theme";

type RelationType = {
  id: number;
  name: string;
  sortOrder: number;
};

export default function RelationTypesScreen() {
  const { isAuthenticated, isLoading } = useAuth();
  const [items, setItems] = useState<RelationType[]>([]);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RelationType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const load = async () => {
    try {
      const data = await mobileApiClient.get<RelationType[]>(
        "/api/relation-types",
        "관계를 불러오지 못했어요.",
      );
      setItems(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "관계를 불러오지 못했어요.");
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;

    void (async () => {
      try {
        const data = await mobileApiClient.get<RelationType[]>(
          "/api/relation-types",
          "관계를 불러오지 못했어요.",
        );
        setItems(data);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "관계를 불러오지 못했어요.");
      }
    })();
  }, [isAuthenticated]);

  if (!isLoading && !isAuthenticated) return <Redirect href="/login" />;

  const submit = async () => {
    if (!name.trim()) {
      setError("관계 이름은 필수입니다.");
      return;
    }

    try {
      setError(null);
      await mobileApiClient.request(
        editingId === null ? "/api/relation-types" : `/api/relation-types/${editingId}`,
        {
          method: editingId === null ? "POST" : "PATCH",
          body: { name: name.trim() },
          fallbackMessage: "관계를 저장하지 못했어요.",
        },
      );
      setName("");
      setEditingId(null);
      await load();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "관계를 저장하지 못했어요.",
      );
    }
  };

  const move = async (id: number, direction: "up" | "down") => {
    await mobileApiClient.request(`/api/relation-types/${id}`, {
      method: "PATCH",
      body: { move: direction },
      fallbackMessage: "정렬 변경에 실패했어요.",
    });
    await load();
  };

  const remove = async (id: number) => {
    await mobileApiClient.request(`/api/relation-types/${id}`, {
      method: "DELETE",
      fallbackMessage: "관계를 삭제하지 못했어요.",
    });
    if (editingId === id) {
      setEditingId(null);
      setName("");
    }
    await load();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>Relationship Studio</Text>
        <Text style={styles.title}>관계 관리</Text>
        <Text style={styles.heroBody}>
          대상과 연결되는 관계 유형을 정리하고 노출 순서를 조정합니다.
        </Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{editingId === null ? "관계 추가" : "관계 수정"}</Text>
        <TextInput
          style={styles.input}
          placeholder="관계 이름"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
        />
        <Pressable style={styles.primaryButton} onPress={submit}>
          <Text style={styles.primaryButtonText}>저장</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>관계 목록</Text>
        <TextInput
          style={styles.input}
          placeholder="관계 검색"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
        />
        {filteredItems.map((item) => (
          <View key={item.id} style={styles.item}>
            <Text style={styles.itemTitle}>{item.sortOrder}. {item.name}</Text>
            <View style={styles.actionRow}>
              <Pressable onPress={() => { setEditingId(item.id); setName(item.name); }}>
                <Text style={styles.link}>수정</Text>
              </Pressable>
              <Pressable onPress={() => move(item.id, "up")}>
                <Text style={styles.link}>위로</Text>
              </Pressable>
              <Pressable onPress={() => move(item.id, "down")}>
                <Text style={styles.link}>아래로</Text>
              </Pressable>
              <Pressable onPress={() => setPendingDelete(item)}>
                <Text style={styles.delete}>삭제</Text>
              </Pressable>
            </View>
          </View>
        ))}
        {filteredItems.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>검색 결과가 없습니다.</Text>
          </View>
        ) : null}
      </View>
      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>관계를 삭제할까요?</Text>
            <Text style={styles.dialogBody}>
              {pendingDelete?.name ?? ""} 항목을 삭제합니다.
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
                  setPendingDelete(null);
                }}
              >
                <Text style={styles.dialogDangerText}>삭제</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24, gap: 14 },
  heroCard: {
    borderRadius: radii.xl,
    backgroundColor: colors.primary,
    padding: 20,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
    textTransform: "uppercase",
    color: colors.mint,
  },
  title: { marginTop: 10, fontSize: 30, fontWeight: "700", color: "#ffffff" },
  heroBody: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 22,
    color: "#dbe3ff",
  },
  error: { marginTop: 4, color: "#a14b1e" },
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    padding: 16,
  },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: colors.text, marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    marginBottom: 10,
    backgroundColor: colors.surfaceSoft,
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
  primaryButton: { borderRadius: radii.md, backgroundColor: colors.primary, paddingVertical: 14 },
  primaryButtonText: { textAlign: "center", color: "#fff", fontWeight: "700" },
  item: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#eef1ff" },
  itemTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  actionRow: { flexDirection: "row", gap: 16, marginTop: 8, flexWrap: "wrap" },
  link: { color: colors.accent, fontWeight: "700" },
  delete: { color: colors.danger, fontWeight: "700" },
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
    gap: 10,
    marginTop: 18,
  },
  dialogGhost: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
  },
  dialogGhostText: {
    textAlign: "center",
    color: colors.text,
    fontWeight: "700",
  },
  dialogDanger: {
    flex: 1,
    borderRadius: radii.md,
    backgroundColor: colors.danger,
    paddingVertical: 12,
  },
  dialogDangerText: {
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
  },
});
