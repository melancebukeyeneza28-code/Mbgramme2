import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useMarketplace, type Product } from "@/contexts/MarketplaceContext";

const C = Colors.dark;

const CATEGORIES = ["Agriculture", "Textiles", "Electronics", "Cosmetics", "Food & Beverage", "Other"];

function fmt(n: number) {
  return `$${n.toFixed(2)}`;
}

/* ─── Add Listing Modal ─── */
function AddListingModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { addProduct } = useMarketplace();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [moq, setMoq] = useState("");
  const [stock, setStock] = useState("");
  const [category, setCategory] = useState("Other");
  const [imageUri, setImageUri] = useState("");
  const [busy, setBusy] = useState(false);

  const valid = title.trim() && parseFloat(price) > 0 && parseInt(moq) > 0;

  const handleSubmit = async () => {
    if (!valid || !user) return;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await addProduct({
        ownerId: user.id,
        ownerName: user.name,
        ownerAvatar: user.avatar,
        title: title.trim(),
        description: description.trim(),
        pricePerUnit: parseFloat(price),
        minOrderQuantity: parseInt(moq),
        stockCount: parseInt(stock) || 0,
        category,
        imageUri: imageUri.trim() || null,
        isVerifiedSupplier: false,
      } as any);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Listed!", "Your product is now live on the marketplace.", [
        { text: "OK", onPress: onClose },
      ]);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to create listing");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={modal.container}>
          <View style={modal.handle} />
          <View style={modal.header}>
            <Text style={modal.title}>Add New Listing</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color={C.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={modal.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Field label="Product Title *" placeholder="e.g. Premium Arabica Coffee Beans" value={title} onChangeText={setTitle} />
            <Field label="Description" placeholder="Quality, certifications, features..." value={description} onChangeText={setDescription} multiline />
            <Field label="Price per Unit (USD) *" placeholder="0.00" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
            <Field label="Min. Order Quantity (MOQ) *" placeholder="100" value={moq} onChangeText={setMoq} keyboardType="number-pad" />
            <Field label="Stock Count" placeholder="1000" value={stock} onChangeText={setStock} keyboardType="number-pad" />
            <Field label="Product Image URL (optional)" placeholder="https://..." value={imageUri} onChangeText={setImageUri} autoCapitalize="none" />

            <Text style={modal.fieldLabel}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={modal.catRow}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[modal.catChip, category === cat && modal.catChipActive]}
                  onPress={() => setCategory(cat)}
                  activeOpacity={0.8}
                >
                  <Text style={[modal.catText, category === cat && modal.catTextActive]}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={modal.escrowNote}>
              <Ionicons name="information-circle-outline" size={14} color={C.tint} />
              <Text style={modal.escrowNoteText}>
                Products are visible to all users globally. Get a Gold Verified badge by completing KYC in your profile.
              </Text>
            </View>
          </ScrollView>

          <View style={modal.footer}>
            <TouchableOpacity
              style={[modal.submitBtn, (!valid || busy) && { opacity: 0.5 }]}
              onPress={handleSubmit}
              disabled={!valid || busy}
              activeOpacity={0.85}
            >
              <LinearGradient colors={[C.tint, C.tintSecondary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={modal.submitGrad}>
                {busy ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <Ionicons name="add-circle" size={18} color="#fff" />
                    <Text style={modal.submitText}>Publish Listing</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label, placeholder, value, onChangeText, multiline, keyboardType, autoCapitalize,
}: {
  label: string; placeholder: string; value: string; onChangeText: (t: string) => void;
  multiline?: boolean; keyboardType?: any; autoCapitalize?: any;
}) {
  return (
    <View style={modal.field}>
      <Text style={modal.fieldLabel}>{label}</Text>
      <TextInput
        style={[modal.fieldInput, multiline && { height: 80, textAlignVertical: "top", paddingTop: 10 }]}
        placeholder={placeholder}
        placeholderTextColor={C.textMuted}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize || "sentences"}
      />
    </View>
  );
}

/* ─── Product card (seller view) ─── */
function SellerProductCard({ product }: { product: Product }) {
  return (
    <View style={s.card}>
      <View style={s.cardLeft}>
        {product.isVerifiedSupplier && (
          <View style={s.goldBadge}>
            <Ionicons name="star" size={10} color="#F59E0B" />
            <Text style={s.goldBadgeText}>Gold Verified</Text>
          </View>
        )}
        <Text style={s.cardTitle} numberOfLines={2}>{product.title}</Text>
        <Text style={s.cardCat}>{product.category}</Text>
        <View style={s.cardStats}>
          <View style={s.cardStat}>
            <Text style={s.cardStatVal}>{fmt(product.pricePerUnit)}</Text>
            <Text style={s.cardStatLabel}>/unit</Text>
          </View>
          <View style={s.cardStat}>
            <Text style={s.cardStatVal}>{product.minOrderQuantity.toLocaleString()}</Text>
            <Text style={s.cardStatLabel}>MOQ</Text>
          </View>
          <View style={s.cardStat}>
            <Text style={s.cardStatVal}>{product.stockCount.toLocaleString()}</Text>
            <Text style={s.cardStatLabel}>Stock</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/* ─── Main screen ─── */
export default function SellerDashboardScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { myProducts, orders, wallet, isLoading, refreshMarketplace } = useMarketplace();
  const [showAdd, setShowAdd] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const mySales = orders.filter((o) => o.sellerId === user?.id);
  const totalEarned = mySales
    .filter((o) => o.status === "COMPLETED")
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingEscrow = mySales
    .filter((o) => o.status === "PAID_TO_ESCROW" || o.status === "SHIPPED")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  return (
    <View style={[s.container]}>
      {/* Header */}
      <LinearGradient
        colors={[C.tint + "33", "transparent"]}
        style={[s.headerGrad, { paddingTop: topPad }]}
      >
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={22} color={C.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle}>Seller Dashboard</Text>
            <Text style={s.headerSub}>Manage your listings & sales</Text>
          </View>
          <TouchableOpacity style={s.addBtn} onPress={() => setShowAdd(true)} activeOpacity={0.85}>
            <LinearGradient colors={[C.tint, C.tintSecondary]} style={s.addBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={s.addBtnText}>Add Listing</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <FlatList
        data={myProducts}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <SellerProductCard product={item} />}
        refreshing={isLoading}
        onRefresh={refreshMarketplace}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={s.statsRow}>
            <StatCard icon="checkmark-circle" color="#22C55E" label="Total Earned" value={`$${totalEarned.toFixed(2)}`} />
            <StatCard icon="lock-closed" color={C.warning} label="In Escrow" value={`$${pendingEscrow.toFixed(2)}`} />
            <StatCard icon="cube" color={C.tint} label="Listings" value={String(myProducts.length)} />
          </View>
        }
        ListEmptyComponent={
          <View style={s.empty}>
            <Ionicons name="storefront-outline" size={48} color={C.textMuted} />
            <Text style={s.emptyText}>No listings yet</Text>
            <Text style={s.emptySubText}>Tap "Add Listing" to start selling</Text>
            <TouchableOpacity style={s.emptyBtn} onPress={() => setShowAdd(true)}>
              <Text style={s.emptyBtnText}>Add Your First Product</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {showAdd && <AddListingModal onClose={() => { setShowAdd(false); refreshMarketplace(); }} />}
    </View>
  );
}

function StatCard({ icon, color, label, value }: { icon: any; color: string; label: string; value: string }) {
  return (
    <View style={[s.statCard, { borderColor: color + "44" }]}>
      <View style={[s.statIcon, { backgroundColor: color + "22" }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  headerGrad: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 8 },
  backBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19 },
  headerTitle: { color: C.text, fontSize: 18, fontWeight: "800" },
  headerSub: { color: C.textMuted, fontSize: 12, marginTop: 1 },
  addBtn: { borderRadius: 20, overflow: "hidden" },
  addBtnGrad: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9 },
  addBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  list: { padding: 16, gap: 12 },
  statsRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  statCard: { flex: 1, backgroundColor: C.surface, borderRadius: 14, padding: 12, alignItems: "center", gap: 6, borderWidth: 1 },
  statIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  statValue: { color: C.text, fontSize: 15, fontWeight: "800" },
  statLabel: { color: C.textMuted, fontSize: 10, fontWeight: "600", textAlign: "center" },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.border, gap: 8 },
  cardLeft: { gap: 6 },
  goldBadge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", backgroundColor: "#F59E0B22", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: "#F59E0B66" },
  goldBadgeText: { color: "#F59E0B", fontSize: 10, fontWeight: "700" },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: "700" },
  cardCat: { color: C.textMuted, fontSize: 12 },
  cardStats: { flexDirection: "row", gap: 16, marginTop: 4 },
  cardStat: { alignItems: "flex-start" },
  cardStatVal: { color: C.tint, fontSize: 15, fontWeight: "800" },
  cardStatLabel: { color: C.textMuted, fontSize: 11 },
  empty: { alignItems: "center", paddingTop: 60, gap: 10 },
  emptyText: { color: C.text, fontSize: 16, fontWeight: "700" },
  emptySubText: { color: C.textMuted, fontSize: 13 },
  emptyBtn: { marginTop: 8, backgroundColor: C.tint + "22", borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: C.tint + "44" },
  emptyBtnText: { color: C.tint, fontSize: 13, fontWeight: "700" },
});

const modal = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: "center", marginTop: 12, marginBottom: 4 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontSize: 17, fontWeight: "800" },
  body: { padding: 20, gap: 14 },
  field: { gap: 6 },
  fieldLabel: { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  fieldInput: { backgroundColor: C.inputBackground, borderRadius: 12, borderWidth: 1, borderColor: C.border, color: C.text, fontSize: 15, paddingHorizontal: 14, paddingVertical: 12 },
  catRow: { gap: 8, paddingVertical: 4 },
  catChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.surfaceElevated, borderWidth: 1, borderColor: C.border },
  catChipActive: { backgroundColor: C.tint + "22", borderColor: C.tint },
  catText: { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  catTextActive: { color: C.tint },
  escrowNote: { flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: C.tint + "12", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.tint + "33" },
  escrowNoteText: { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  footer: { padding: 20, borderTopWidth: 1, borderTopColor: C.border },
  submitBtn: { borderRadius: 14, overflow: "hidden" },
  submitGrad: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 15 },
  submitText: { color: "#fff", fontSize: 14, fontWeight: "800" },
});
