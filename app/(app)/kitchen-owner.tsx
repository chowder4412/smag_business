import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions, businessSignOut } from "@/lib/firebase";
import { useBusinessProfile } from "@/lib/useBusinessProfile";
import { useBusinessStore } from "@/lib/store";
import { BusinessAccessGuard } from "@/components/BusinessAccessGuard";

type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  imageUrl?: string;
  available: boolean;
  restaurantId?: string;
  restaurantName?: string;
};

export default function KitchenOwnerDashboard() {
  const { profile } = useBusinessProfile();
  return (
    <BusinessAccessGuard permission="business_menu">
      <KitchenOwnerDashboardContent profile={profile} />
    </BusinessAccessGuard>
  );
}

function KitchenOwnerDashboardContent({ profile }: { profile: ReturnType<typeof useBusinessProfile>["profile"] }) {
  const router = useRouter() as { replace: (href: string) => void; push: (href: string) => void };
  const { assignedOrders: orders, ordersLoading, startOrderSubscriptions } = useBusinessStore();
  const canManageOrders = profile?.permissions.includes("business_orders") ?? false;
  const canManageMenu = profile?.permissions.includes("business_menu") ?? false;
  const [tab, setTab] = useState<"orders" | "menu">(canManageOrders ? "orders" : "menu");

  // Scoped strictly to authenticated account's assigned restaurant
  const restaurantId = profile?.restaurantId || "smag_kitchen";
  const isSmagKitchen = restaurantId === "smag_kitchen";
  const restaurantName = profile?.restaurantName || (isSmagKitchen ? "Smag Kitchen" : "Your Kitchen");
  const targetCollection = isSmagKitchen ? "menu_items" : "external_menu_items";

  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuSearch, setMenuSearch] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState("All");

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [newItem, setNewItem] = useState({ name: "", description: "", price: "", category: "", imageUrl: "" });
  const [addingItem, setAddingItem] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [editForm, setEditForm] = useState({ name: "", description: "", price: "", category: "", imageUrl: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  const [signingOut, setSigningOut] = useState(false);

  // Keep tab aligned with permissions
  useEffect(() => {
    if (canManageOrders && !canManageMenu && tab !== "orders") setTab("orders");
    if (canManageMenu && !canManageOrders && tab !== "menu") setTab("menu");
    if (!canManageOrders && tab === "orders") setTab("menu");
    if (!canManageMenu && tab === "menu") setTab("orders");
  }, [canManageMenu, canManageOrders, tab]);

  async function handleSignOut() {
    setSigningOut(true);
    try { await businessSignOut(); router.replace("/(auth)/login"); }
    finally { setSigningOut(false); }
  }

  // Subscribe to orders for this assigned restaurant only
  useEffect(() => {
    if (!restaurantId) return;
    startOrderSubscriptions("", restaurantId);
  }, [restaurantId, startOrderSubscriptions]);

  // Subscribe to menu items strictly for this assigned restaurant
  useEffect(() => {
    if (!restaurantId) return;
    const menuQ = query(collection(db, targetCollection), where("restaurantId", "==", restaurantId));
    const unsubMenu = onSnapshot(menuQ, (snap) => {
      setMenuItems(snap.docs.map((d) => ({ id: d.id, ...d.data() } as MenuItem)));
    }, () => { });
    return () => { unsubMenu(); };
  }, [restaurantId, targetCollection]);

  async function updateOrderStatus(orderId: string, status: string) {
    setUpdatingId(orderId);
    try {
      const fn = httpsCallable<{ orderId: string; status: string }, { ok: boolean }>(functions, "updateOrderStatus");
      await fn({ orderId, status });
    } catch (err: unknown) {
      Alert.alert("Error", (err as Error).message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function toggleMenuItem(item: MenuItem) {
    try {
      await updateDoc(doc(db, targetCollection, item.id), { available: !item.available });
    } catch (err: unknown) {
      Alert.alert("Error", (err as Error).message);
    }
  }

  function confirmDeleteMenuItem(item: MenuItem) {
    Alert.alert(
      "Delete Menu Item",
      `Are you sure you want to delete "${item.name}"? This item will be permanently removed from the customer app.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteDoc(doc(db, targetCollection, item.id));
              Alert.alert("Deleted", `"${item.name}" has been deleted.`);
            } catch (err: unknown) {
              Alert.alert("Error", (err as Error).message);
            }
          }
        }
      ]
    );
  }

  function openEditModal(item: MenuItem) {
    setEditingItem(item);
    setEditForm({
      name: item.name,
      description: item.description,
      price: String(item.price),
      category: item.category,
      imageUrl: item.imageUrl ?? ""
    });
  }

  async function saveEditMenuItem() {
    if (!editingItem) return;
    const trimmedName = editForm.name.trim();
    const parsedPrice = Number(editForm.price);
    if (!trimmedName) {
      Alert.alert("Validation", "Item name is required.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 10_000_000) {
      Alert.alert("Validation", "Enter a valid positive price.");
      return;
    }

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, targetCollection, editingItem.id), {
        name: trimmedName.slice(0, 100),
        description: editForm.description.trim().slice(0, 500),
        price: Math.round(parsedPrice),
        category: (editForm.category.trim() || "Main").slice(0, 50),
        imageUrl: editForm.imageUrl.trim()
      });
      setEditingItem(null);
      Alert.alert("Saved", "Menu item updated successfully.");
    } catch (err: unknown) {
      Alert.alert("Error", (err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function addMenuItem() {
    if (!restaurantId) return;
    const trimmedName = newItem.name.trim();
    const parsedPrice = Number(newItem.price);
    if (!trimmedName) {
      Alert.alert("Validation", "Item name is required.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 10_000_000) {
      Alert.alert("Validation", "Enter a valid positive price.");
      return;
    }
    setAddingItem(true);
    try {
      await addDoc(collection(db, targetCollection), {
        restaurantId,
        restaurantName,
        name: trimmedName.slice(0, 100),
        description: newItem.description.trim().slice(0, 500),
        price: Math.round(parsedPrice),
        category: (newItem.category.trim() || "Main").slice(0, 50),
        imageUrl: newItem.imageUrl.trim(),
        available: true
      });
      setNewItem({ name: "", description: "", price: "", category: "", imageUrl: "" });
      setShowAddModal(false);
      Alert.alert("Success", `"${trimmedName}" added to ${restaurantName}.`);
    } catch (err: unknown) {
      Alert.alert("Error", (err as Error).message);
    } finally {
      setAddingItem(false);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    menuItems.forEach((i) => { if (i.category) set.add(i.category); });
    return ["All", ...Array.from(set)];
  }, [menuItems]);

  const filteredMenuItems = useMemo(() => {
    let list = menuItems;
    if (selectedCategoryFilter !== "All") {
      list = list.filter((i) => i.category === selectedCategoryFilter);
    }
    if (menuSearch.trim()) {
      const q = menuSearch.toLowerCase();
      list = list.filter((i) =>
        i.name.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    }
    return list;
  }, [menuItems, selectedCategoryFilter, menuSearch]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <View style={[styles.kitchenTypeBadge, isSmagKitchen ? styles.smagBadge : styles.partnerBadge]}>
                <MaterialIcons
                  name={isSmagKitchen ? "restaurant" : "storefront"}
                  size={13}
                  color={isSmagKitchen ? "#ff7941" : "#4caf50"}
                />
                <Text style={[styles.kitchenTypeBadgeText, { color: isSmagKitchen ? "#ff7941" : "#4caf50" }]}>
                  {isSmagKitchen ? "Smag Kitchen Official" : "Partner Kitchen"}
                </Text>
              </View>
            </View>
            <Text style={styles.title}>{restaurantName}</Text>
            <Text style={styles.subtitle}>
              {profile?.name ? `Logged in as ${profile.name}` : "Menu & Order Management"}
            </Text>
          </View>
          <View style={styles.headerRight}>
            {canManageMenu ? (
              <Pressable
                onPress={() => router.push("/(app)/kitchen-profile")}
                style={styles.headerIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Settings"
              >
                <MaterialIcons name="settings" size={22} color="#4caf50" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={handleSignOut}
              disabled={signingOut}
              style={styles.headerIconBtn}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
            >
              {signingOut
                ? <ActivityIndicator color="#6b3a1f" size="small" />
                : <MaterialIcons name="logout" size={22} color="#6b3a1f" />}
            </Pressable>
          </View>
        </View>

        {/* Orders / Menu Tab Row */}
        <View style={styles.tabRow}>
          {canManageOrders ? (
            <Pressable style={[styles.tabBtn, tab === "orders" && styles.tabBtnActive]} onPress={() => setTab("orders")}>
              <Text style={[styles.tabText, tab === "orders" && styles.tabTextActive]}>Orders ({orders.length})</Text>
            </Pressable>
          ) : null}
          {canManageMenu ? (
            <Pressable style={[styles.tabBtn, tab === "menu" && styles.tabBtnActive]} onPress={() => setTab("menu")}>
              <Text style={[styles.tabText, tab === "menu" && styles.tabTextActive]}>Menu Items ({menuItems.length})</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={styles.list}>
          {tab === "orders" && canManageOrders ? (
            ordersLoading ? <ActivityIndicator color="#4caf50" style={{ marginTop: 60 }} /> :
              orders.length === 0 ? (
                <View style={styles.empty}>
                  <MaterialIcons name="receipt-long" size={48} color="#2a1508" />
                  <Text style={styles.emptyText}>No active orders for {restaurantName}</Text>
                </View>
              ) : orders.map((order) => (
                <View key={order.id} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.orderId}>#{order.id.slice(-6).toUpperCase()}</Text>
                    <Text style={styles.total}>₦{order.total?.toLocaleString()}</Text>
                  </View>
                  <Text style={styles.items}>{order.items?.map(i => `${i.quantity}x ${i.name}`).join(", ")}</Text>
                  <View style={styles.actions}>
                    {order.status === "confirmed" && (
                      <Pressable style={[styles.btn, { backgroundColor: "#f8a91f" }]} onPress={() => updateOrderStatus(order.id, "preparing")} disabled={updatingId !== null}>
                        <Text style={styles.btnText}>Start Preparing</Text>
                      </Pressable>
                    )}
                    {order.status === "preparing" && (
                      <Pressable style={[styles.btn, { backgroundColor: "#4caf50" }]} onPress={() => updateOrderStatus(order.id, "on_delivery")} disabled={updatingId !== null}>
                        <Text style={styles.btnText}>Ready for Pickup</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))
          ) : canManageMenu ? (
            <>
              {/* Menu Controls: Search & Add button */}
              <View style={styles.menuControlsRow}>
                <View style={styles.searchBar}>
                  <MaterialIcons name="search" size={18} color="#6b3a1f" />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search dishes..."
                    placeholderTextColor="#6b3a1f"
                    value={menuSearch}
                    onChangeText={setMenuSearch}
                  />
                  {menuSearch.length > 0 && (
                    <Pressable onPress={() => setMenuSearch("")}>
                      <MaterialIcons name="close" size={16} color="#6b3a1f" />
                    </Pressable>
                  )}
                </View>
                <Pressable
                  style={styles.addDishTriggerBtn}
                  onPress={() => setShowAddModal(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Add new dish"
                >
                  <MaterialIcons name="add" size={18} color="#1a0d06" />
                  <Text style={styles.addDishTriggerText}>Add Dish</Text>
                </Pressable>
              </View>

              {/* Category Filter Chips */}
              {categories.length > 2 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChipsRow}>
                  {categories.map((cat) => {
                    const isSelected = cat === selectedCategoryFilter;
                    return (
                      <Pressable
                        key={cat}
                        style={[styles.catChip, isSelected && styles.catChipActive]}
                        onPress={() => setSelectedCategoryFilter(cat)}
                      >
                        <Text style={[styles.catChipText, isSelected && styles.catChipTextActive]}>{cat}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              {/* Menu Items List */}
              {filteredMenuItems.length === 0 ? (
                <View style={styles.empty}>
                  <MaterialIcons name="restaurant" size={48} color="#2a1508" />
                  <Text style={styles.emptyText}>No items found</Text>
                  <Text style={styles.emptySubText}>
                    {menuItems.length === 0
                      ? `No dishes in ${restaurantName}. Tap 'Add Dish' to add one.`
                      : "Try adjusting your search or category filter."}
                  </Text>
                </View>
              ) : (
                filteredMenuItems.map((item) => (
                  <View key={item.id} style={styles.menuCard}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.cardTopRow}>
                        <Text style={styles.menuName}>{item.name}</Text>
                        <View style={[styles.categoryBadge]}>
                          <Text style={styles.categoryBadgeText}>{item.category || "General"}</Text>
                        </View>
                      </View>
                      <Text style={styles.menuDesc} numberOfLines={2}>{item.description}</Text>
                      <Text style={styles.menuPrice}>₦{item.price?.toLocaleString?.() ?? item.price}</Text>
                    </View>

                    {/* Actions: Toggle, Edit, Delete */}
                    <View style={styles.itemActionGroup}>
                      <Pressable
                        style={[styles.toggleBtn, item.available && styles.toggleBtnActive]}
                        onPress={() => toggleMenuItem(item)}
                        accessibilityRole="button"
                        accessibilityLabel={item.available ? "Mark as hidden" : "Mark as available"}
                      >
                        <Text style={[styles.toggleText, item.available && styles.toggleTextActive]}>
                          {item.available ? "Available" : "Hidden"}
                        </Text>
                      </Pressable>

                      <Pressable
                        style={styles.iconActionBtn}
                        onPress={() => openEditModal(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${item.name}`}
                      >
                        <MaterialIcons name="edit" size={18} color="#4caf50" />
                      </Pressable>

                      <Pressable
                        style={[styles.iconActionBtn, styles.deleteActionBtn]}
                        onPress={() => confirmDeleteMenuItem(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.name}`}
                      >
                        <MaterialIcons name="delete-outline" size={19} color="#fb5151" />
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </>
          ) : (
            <View style={styles.empty}>
              <MaterialIcons name="lock-outline" size={48} color="#2a1508" />
              <Text style={styles.emptyText}>This workspace is not assigned to your role.</Text>
            </View>
          )}
        </ScrollView>

        {/* Add Item Modal */}
        <Modal visible={showAddModal} animationType="slide" transparent={true} onRequestClose={() => setShowAddModal(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Add Dish to {restaurantName}</Text>
                <Pressable onPress={() => setShowAddModal(false)}>
                  <MaterialIcons name="close" size={22} color="#ffd4bd" />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={styles.modalScroll}>
                <Text style={styles.fieldLabel}>Item Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Smoky Party Jollof"
                  placeholderTextColor="#6b3a1f"
                  value={newItem.name}
                  onChangeText={(t) => setNewItem((p) => ({ ...p, name: t }))}
                />

                <Text style={styles.fieldLabel}>Description</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Rich firewood flavours, peppered sauce..."
                  placeholderTextColor="#6b3a1f"
                  multiline
                  numberOfLines={3}
                  value={newItem.description}
                  onChangeText={(t) => setNewItem((p) => ({ ...p, description: t }))}
                />

                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Price (₦) *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="4500"
                      placeholderTextColor="#6b3a1f"
                      keyboardType="numeric"
                      value={newItem.price}
                      onChangeText={(t) => setNewItem((p) => ({ ...p, price: t }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Category</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Lunch / Rice"
                      placeholderTextColor="#6b3a1f"
                      value={newItem.category}
                      onChangeText={(t) => setNewItem((p) => ({ ...p, category: t }))}
                    />
                  </View>
                </View>

                <Text style={styles.fieldLabel}>Image URL (optional)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://..."
                  placeholderTextColor="#6b3a1f"
                  value={newItem.imageUrl}
                  onChangeText={(t) => setNewItem((p) => ({ ...p, imageUrl: t }))}
                />

                <Pressable
                  style={[styles.modalSubmitBtn, addingItem && { opacity: 0.6 }]}
                  onPress={addMenuItem}
                  disabled={addingItem}
                >
                  {addingItem ? (
                    <ActivityIndicator color="#1a0d06" size="small" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Add Item</Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Edit Item Modal */}
        <Modal visible={Boolean(editingItem)} animationType="slide" transparent={true} onRequestClose={() => setEditingItem(null)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Modify Dish</Text>
                <Pressable onPress={() => setEditingItem(null)}>
                  <MaterialIcons name="close" size={22} color="#ffd4bd" />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={styles.modalScroll}>
                <Text style={styles.fieldLabel}>Item Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Dish name"
                  placeholderTextColor="#6b3a1f"
                  value={editForm.name}
                  onChangeText={(t) => setEditForm((p) => ({ ...p, name: t }))}
                />

                <Text style={styles.fieldLabel}>Description</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Dish description"
                  placeholderTextColor="#6b3a1f"
                  multiline
                  numberOfLines={3}
                  value={editForm.description}
                  onChangeText={(t) => setEditForm((p) => ({ ...p, description: t }))}
                />

                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Price (₦) *</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Price in Naira"
                      placeholderTextColor="#6b3a1f"
                      keyboardType="numeric"
                      value={editForm.price}
                      onChangeText={(t) => setEditForm((p) => ({ ...p, price: t }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Category</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Category"
                      placeholderTextColor="#6b3a1f"
                      value={editForm.category}
                      onChangeText={(t) => setEditForm((p) => ({ ...p, category: t }))}
                    />
                  </View>
                </View>

                <Text style={styles.fieldLabel}>Image URL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://..."
                  placeholderTextColor="#6b3a1f"
                  value={editForm.imageUrl}
                  onChangeText={(t) => setEditForm((p) => ({ ...p, imageUrl: t }))}
                />

                <Pressable
                  style={[styles.modalSubmitBtn, savingEdit && { opacity: 0.6 }]}
                  onPress={saveEditMenuItem}
                  disabled={savingEdit}
                >
                  {savingEdit ? (
                    <ActivityIndicator color="#1a0d06" size="small" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Save Changes</Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#1a0d06" },
  container: { flex: 1, width: "100%", maxWidth: 720, alignSelf: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, paddingBottom: 10 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerIconBtn: { padding: 6 },
  title: { color: "#ffd4bd", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#6b3a1f", fontSize: 13, marginTop: 2 },

  kitchenTypeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1
  },
  smagBadge: { backgroundColor: "#ff794122", borderColor: "#ff794155" },
  partnerBadge: { backgroundColor: "#4caf5022", borderColor: "#4caf5055" },
  kitchenTypeBadgeText: { fontSize: 11, fontWeight: "800" },

  tabRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, marginBottom: 10 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 999, backgroundColor: "#2a1508", alignItems: "center" },
  tabBtnActive: { backgroundColor: "#4caf50" },
  tabText: { color: "#6b3a1f", fontWeight: "700" },
  tabTextActive: { color: "#1a0d06" },

  list: { padding: 16, gap: 12 },
  empty: { alignItems: "center", marginTop: 40, gap: 8, paddingHorizontal: 24 },
  emptyText: { color: "#ffd4bd", fontSize: 16, fontWeight: "700" },
  emptySubText: { color: "#6b3a1f", fontSize: 13, textAlign: "center" },

  card: { backgroundColor: "#2a1508", borderRadius: 18, padding: 14, gap: 8 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between" },
  orderId: { color: "#4caf50", fontWeight: "900", fontFamily: "monospace" },
  total: { color: "#ffd4bd", fontWeight: "900", fontSize: 16 },
  items: { color: "#805032", fontSize: 13 },
  actions: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  btnText: { color: "#1a0d06", fontWeight: "900", fontSize: 14 },

  menuControlsRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2a1508",
    borderRadius: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  searchInput: { flex: 1, color: "#ffd4bd", fontSize: 13, paddingVertical: 10, paddingHorizontal: 8 },
  addDishTriggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#4caf50",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  addDishTriggerText: { color: "#1a0d06", fontWeight: "900", fontSize: 13 },

  catChipsRow: { flexDirection: "row", gap: 8, paddingVertical: 4 },
  catChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "#2a1508" },
  catChipActive: { backgroundColor: "#ff7941" },
  catChipText: { color: "#6b3a1f", fontSize: 12, fontWeight: "700" },
  catChipTextActive: { color: "#1a0d06", fontWeight: "900" },

  menuCard: {
    backgroundColor: "#2a1508",
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  cardTopRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  menuName: { color: "#ffd4bd", fontWeight: "800", fontSize: 15, flex: 1 },
  categoryBadge: { backgroundColor: "#1a0d06", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  categoryBadgeText: { color: "#ff7941", fontSize: 10, fontWeight: "800" },
  menuDesc: { color: "#6b3a1f", fontSize: 12, marginTop: 4 },
  menuPrice: { color: "#4caf50", fontWeight: "800", fontSize: 14, marginTop: 6 },

  itemActionGroup: { alignItems: "center", gap: 8 },
  toggleBtn: { backgroundColor: "#3a1e0a", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  toggleBtnActive: { backgroundColor: "#4caf5033" },
  toggleText: { color: "#fb5151", fontWeight: "800", fontSize: 11 },
  toggleTextActive: { color: "#4caf50" },
  iconActionBtn: {
    padding: 7,
    borderRadius: 10,
    backgroundColor: "#1a0d06",
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  deleteActionBtn: { borderColor: "#fb515144" },

  modalBackdrop: { flex: 1, backgroundColor: "#000000aa", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: "#1a0d06",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "85%",
    padding: 20,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  modalTitle: { color: "#ffd4bd", fontSize: 18, fontWeight: "900" },
  modalScroll: { gap: 10, paddingBottom: 24 },
  fieldLabel: { color: "#ffd4bd", fontSize: 12, fontWeight: "800", marginTop: 4 },
  input: {
    backgroundColor: "#2a1508",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#ffd4bd",
    fontSize: 14,
    borderWidth: 1,
    borderColor: "#3a1e0a"
  },
  textArea: { minHeight: 64, textAlignVertical: "top" },
  modalSubmitBtn: {
    backgroundColor: "#4caf50",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8
  },
  modalSubmitBtnText: { color: "#1a0d06", fontWeight: "900", fontSize: 15 }
});
