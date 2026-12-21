import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  RefreshControl,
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

const CATEGORIES = ["All", "Agriculture", "Textiles", "Electronics", "Cosmetics", "Other"];

/* ─── helpers ─── */
function fmt(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function timeAgo(d: string) {
  const diff = Date.now() - new Date(d).getTime();
  const days = Math.floor(diff / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

/* ─── Quote modal ─── */
function QuoteModal({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const { wallet, processTrade } = useMarketplace();
  const [qty, setQty] = useState(String(product.minOrderQuantity));
  const [busy, setBusy] = useState(false);

  const quantity = Math.max(0, parseInt(qty) || 0);
  const total = product.pricePerUnit * quantity;
  const valid = quantity >= product.minOrderQuantity && quantity <= product.stockCount;

  const handleBuy = async () => {
    if (!valid) return;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const result = await processTrade(product, quantity);
    setBusy(false);
    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Order Placed", result.message, [{ text: "Great!", onPress: onClose }]);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("Cannot Complete Trade", result.message);
    }
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={modal.container}>
        <View style={modal.handle} />
        <View style={modal.header}>
          <Text style={modal.title}>Request Quote / Trade Assurance</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={24} color={C.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={modal.body} showsVerticalScrollIndicator={false}>
          {/* Product summary */}
          <View style={modal.prodRow}>
            {product.imageUri ? (
              <Image source={{ uri: product.imageUri }} style={modal.prodImg} />
            ) : (
              <View style={[modal.prodImg, { backgroundColor: C.surface }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={modal.prodTitle} numberOfLines={2}>{product.title}</Text>
              <Text style={modal.prodPrice}>{fmt(product.pricePerUnit)} / unit</Text>
              <Text style={modal.prodMoq}>MOQ: {product.minOrderQuantity.toLocaleString()} units</Text>
            </View>
          </View>

          {/* Quantity selector */}
          <Text style={modal.label}>Order Quantity</Text>
          <View style={modal.qtyRow}>
            <TouchableOpacity
              style={modal.qtyBtn}
              onPress={() => setQty(String(Math.max(product.minOrderQuantity, quantity - product.minOrderQuantity)))}
            >
              <Ionicons name="remove" size={18} color={C.tint} />
            </TouchableOpacity>
            <TextInput
              style={modal.qtyInput}
              value={qty}
              onChangeText={setQty}
              keyboardType="number-pad"
              selectTextOnFocus
            />
            <TouchableOpacity
              style={modal.qtyBtn}
              onPress={() => setQty(String(Math.min(product.stockCount, quantity + product.minOrderQuantity)))}
            >
              <Ionicons name="add" size={18} color={C.tint} />
            </TouchableOpacity>
          </View>
          {quantity > 0 && quantity < product.minOrderQuantity && (
            <Text style={modal.warn}>Minimum order: {product.minOrderQuantity} units</Text>
          )}

          {/* Total */}
          <View style={modal.totalRow}>
            <Text style={modal.totalLabel}>Total Amount</Text>
            <Text style={modal.totalValue}>{fmt(total)}</Text>
          </View>

          {/* Escrow info */}
          <View style={modal.escrowBox}>
            <Ionicons name="shield-checkmark" size={16} color="#22C55E" />
            <Text style={modal.escrowText}>
              Funds will be held in <Text style={{ color: "#22C55E" }}>Trade Assurance Escrow</Text> and
              released to the supplier only after you confirm delivery.
            </Text>
          </View>

          {/* Wallet balance */}
          <View style={modal.balanceRow}>
            <Ionicons name="wallet-outline" size={14} color={C.textMuted} />
            <Text style={modal.balanceText}>
              Your balance: <Text style={{ color: C.tint }}>{fmt(wallet?.availableBalance ?? 0)}</Text>
            </Text>
            <TouchableOpacity onPress={() => { onClose(); router.push("/wallet"); }}>
              <Text style={modal.topUpLink}>Top up →</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        <View style={modal.footer}>
          <TouchableOpacity
            style={[modal.buyBtn, (!valid || busy) && { opacity: 0.5 }]}
            onPress={handleBuy}
            activeOpacity={0.85}
            disabled={!valid || busy}
          >
            <LinearGradient
              colors={[C.tint, C.tintSecondary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={modal.buyGrad}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="shield-checkmark" size={16} color="#fff" />
                  <Text style={modal.buyText}>Trade Assurance Buy · {fmt(total)}</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/* ─── Product card ─── */
function ProductCard({ product }: { product: Product }) {
  const [showQuote, setShowQuote] = useState(false);

  return (
    <>
      <View style={card.wrap}>
        {product.imageUri ? (
          <Image source={{ uri: product.imageUri }} style={card.image} />
        ) : (
          <LinearGradient
            colors={[C.tint + "44", C.tintSecondary + "22"]}
            style={[card.image, { alignItems: "center", justifyContent: "center" }]}
          >
            <Ionicons name="cube-outline" size={40} color={C.tint} />
          </LinearGradient>
        )}

        {/* Badges */}
        <View style={card.badges}>
          {product.isVerifiedSupplier && (
            <View style={card.goldBadge}>
              <Ionicons name="star" size={10} color="#F59E0B" />
              <Text style={card.goldText}>Gold Verified</Text>
            </View>
          )}
          <View style={card.catBadge}>
            <Text style={card.catText}>{product.category}</Text>
          </View>
        </View>

        <View style={card.body}>
          <Text style={card.title} numberOfLines={2}>{product.title}</Text>
          <Text style={card.desc} numberOfLines={2}>{product.description}</Text>

          <View style={card.priceRow}>
            <View>
              <Text style={card.price}>{fmt(product.pricePerUnit)}<Text style={card.priceUnit}> / unit</Text></Text>
              <View style={card.moqRow}>
                <Ionicons name="layers-outline" size={11} color={C.tint} />
                <Text style={card.moq}>MOQ: {product.minOrderQuantity.toLocaleString()} units</Text>
              </View>
            </View>
            <View style={card.stockCol}>
              <Text style={card.stockNum}>{product.stockCount.toLocaleString()}</Text>
              <Text style={card.stockLabel}>in stock</Text>
            </View>
          </View>

          <View style={card.sellerRow}>
            <View style={card.sellerAvatar}>
              <Text style={card.sellerInitial}>
                {product.ownerName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={card.sellerName}>{product.ownerName}</Text>
            <Text style={card.postedAt}>{timeAgo(product.createdAt)}</Text>
          </View>

          <TouchableOpacity
            style={card.quoteBtn}
            onPress={() => {
              Haptics.selectionAsync();
              setShowQuote(true);
            }}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={[C.tint, C.tintSecondary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={card.quoteBtnGrad}
            >
              <Ionicons name="shield-checkmark-outline" size={14} color="#fff" />
              <Text style={card.quoteBtnText}>Request Quote / Trade Assurance Buy</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
      {showQuote && (
        <QuoteModal product={product} onClose={() => setShowQuote(false)} />
      )}
    </>
  );
}

/* ─── Main screen ─── */
export default function MarketplaceScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { products, orders, wallet, isLoading, refreshMarketplace } = useMarketplace();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [refreshing, setRefreshing] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : 0;

  const myOrders = useMemo(
    () => orders.filter((o) => o.buyerId === user?.id),
    [orders, user]
  );
  const pendingOrders = myOrders.filter(
    (o) => o.status === "PAID_TO_ESCROW" || o.status === "SHIPPED"
  );

  const filtered = useMemo(() => {
    let list = products;
    if (category !== "All") list = list.filter((p) => p.category === category);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.ownerName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
    }
    return list;
  }, [products, category, query]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshMarketplace();
    setRefreshing(false);
  };

  return (
    <View style={[s.container, { paddingBottom: bottomPad }]}>
      {/* Header */}
      <View style={[s.header, { paddingTop: topPad }]}>
        <View style={s.headerTop}>
          <View>
            <Text style={s.headerTitle}>Wholesale Market</Text>
            <Text style={s.headerSub}>Trade Assurance · Escrow Protected</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity
              style={s.sellerBtn}
              onPress={() => router.push("/seller-dashboard")}
              activeOpacity={0.8}
            >
              <Ionicons name="storefront-outline" size={13} color={C.tintSecondary} />
              <Text style={s.sellerBtnText}>Sell</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.walletChip}
              onPress={() => router.push("/wallet")}
              activeOpacity={0.8}
            >
              <Ionicons name="wallet" size={13} color={C.tint} />
              <Text style={s.walletChipText}>{fmt(wallet?.availableBalance ?? 0)}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Search */}
        <View style={s.searchBar}>
          <Ionicons name="search-outline" size={16} color={C.textMuted} />
          <TextInput
            style={s.searchInput}
            placeholder="Search products, suppliers..."
            placeholderTextColor={C.textMuted}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={C.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Category chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.chips}
        >
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[s.chip, category === cat && s.chipActive]}
              onPress={() => setCategory(cat)}
              activeOpacity={0.8}
            >
              <Text style={[s.chipText, category === cat && s.chipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Pending orders banner */}
      {pendingOrders.length > 0 && (
        <TouchableOpacity style={s.orderBanner} onPress={() => router.push("/wallet")} activeOpacity={0.85}>
          <Ionicons name="time-outline" size={14} color={C.warning} />
          <Text style={s.orderBannerText}>
            {pendingOrders.length} order{pendingOrders.length > 1 ? "s" : ""} in escrow — tap to manage
          </Text>
          <Ionicons name="chevron-forward" size={14} color={C.warning} />
        </TouchableOpacity>
      )}

      {isLoading ? (
        <View style={s.loader}>
          <ActivityIndicator color={C.tint} size="large" />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ProductCard product={item} />}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={C.tint}
            />
          }
          ListEmptyComponent={
            <View style={s.empty}>
              <Ionicons name="storefront-outline" size={48} color={C.textMuted} />
              <Text style={s.emptyText}>No products found</Text>
              <Text style={s.emptySub}>Try a different search or category</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

/* ─────────── Styles ─────────── */
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  header: { backgroundColor: C.surface, borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 8 },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  headerTitle: { color: C.text, fontSize: 20, fontWeight: "800" },
  headerSub: { color: C.textMuted, fontSize: 11, marginTop: 1 },
  walletChip: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.tint + "18", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: C.tint + "44" },
  walletChipText: { color: C.tint, fontSize: 13, fontWeight: "700" },
  sellerBtn: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: C.tintSecondary + "18", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: C.tintSecondary + "44" },
  sellerBtnText: { color: C.tintSecondary, fontSize: 13, fontWeight: "700" },
  searchBar: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginBottom: 10, backgroundColor: C.inputBackground, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  searchInput: { flex: 1, color: C.text, fontSize: 14, padding: 0 },
  chips: { paddingHorizontal: 16, gap: 8, paddingBottom: 2 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: C.surfaceElevated, borderWidth: 1, borderColor: C.border },
  chipActive: { backgroundColor: C.tint + "22", borderColor: C.tint },
  chipText: { color: C.textMuted, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: C.tint },
  orderBanner: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 10, backgroundColor: C.warning + "18", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: C.warning + "44" },
  orderBannerText: { flex: 1, color: C.warning, fontSize: 12, fontWeight: "600" },
  list: { padding: 16, gap: 16 },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", paddingTop: 80, gap: 10 },
  emptyText: { color: C.text, fontSize: 16, fontWeight: "700" },
  emptySub: { color: C.textMuted, fontSize: 13 },
});

const card = StyleSheet.create({
  wrap: { backgroundColor: C.surface, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: C.border },
  image: { width: "100%", height: 190 },
  badges: { position: "absolute", top: 10, left: 10, flexDirection: "row", gap: 6, flexWrap: "wrap" },
  verifiedBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(34,197,94,0.18)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: "#22C55E66" },
  verifiedText: { color: "#22C55E", fontSize: 10, fontWeight: "700" },
  goldBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(245,158,11,0.2)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: "#F59E0B88" },
  goldText: { color: "#F59E0B", fontSize: 10, fontWeight: "700" },
  catBadge: { backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 },
  catText: { color: "#fff", fontSize: 10, fontWeight: "600" },
  body: { padding: 14, gap: 8 },
  title: { color: C.text, fontSize: 15, fontWeight: "800", lineHeight: 20 },
  desc: { color: C.textSecondary, fontSize: 12, lineHeight: 17 },
  priceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 4 },
  price: { color: C.tint, fontSize: 18, fontWeight: "800" },
  priceUnit: { color: C.textMuted, fontSize: 12, fontWeight: "400" },
  moqRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  moq: { color: C.tint, fontSize: 11, fontWeight: "700" },
  stockCol: { alignItems: "flex-end" },
  stockNum: { color: C.text, fontSize: 15, fontWeight: "700" },
  stockLabel: { color: C.textMuted, fontSize: 10, marginTop: 1 },
  sellerRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  sellerAvatar: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.tint + "33", alignItems: "center", justifyContent: "center" },
  sellerInitial: { color: C.tint, fontSize: 10, fontWeight: "700" },
  sellerName: { flex: 1, color: C.textSecondary, fontSize: 12, fontWeight: "600" },
  postedAt: { color: C.textMuted, fontSize: 11 },
  quoteBtn: { borderRadius: 12, overflow: "hidden", marginTop: 4 },
  quoteBtnGrad: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 },
  quoteBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
});

const modal = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: "center", marginTop: 12, marginBottom: 4 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontSize: 16, fontWeight: "800" },
  body: { padding: 20, gap: 16 },
  prodRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  prodImg: { width: 80, height: 80, borderRadius: 12 },
  prodTitle: { color: C.text, fontSize: 14, fontWeight: "700", flex: 1 },
  prodPrice: { color: C.tint, fontSize: 16, fontWeight: "800", marginTop: 4 },
  prodMoq: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  label: { color: C.textSecondary, fontSize: 13, fontWeight: "600" },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  qtyBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.tint + "22", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.tint + "44" },
  qtyInput: { flex: 1, backgroundColor: C.inputBackground, borderRadius: 12, borderWidth: 1, borderColor: C.border, color: C.text, fontSize: 18, fontWeight: "700", textAlign: "center", paddingVertical: 10 },
  warn: { color: C.warning, fontSize: 12, fontWeight: "600" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: C.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: C.border },
  totalLabel: { color: C.textSecondary, fontSize: 14, fontWeight: "600" },
  totalValue: { color: C.tint, fontSize: 20, fontWeight: "800" },
  escrowBox: { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: "#22C55E18", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#22C55E33" },
  escrowText: { flex: 1, color: C.textSecondary, fontSize: 12, lineHeight: 18 },
  balanceRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  balanceText: { flex: 1, color: C.textMuted, fontSize: 12 },
  topUpLink: { color: C.tint, fontSize: 12, fontWeight: "700" },
  footer: { padding: 20, borderTopWidth: 1, borderTopColor: C.border },
  buyBtn: { borderRadius: 14, overflow: "hidden" },
  buyGrad: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 15 },
  buyText: { color: "#fff", fontSize: 14, fontWeight: "800" },
});
