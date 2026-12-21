import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api } from "@/lib/api";
import { useAuth } from "./AuthContext";

/* ─────────────────────────────── Types ─────────────────────────────── */

export type OrderStatus = "PENDING" | "PAID_TO_ESCROW" | "SHIPPED" | "COMPLETED";

export interface Product {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  pricePerUnit: number;
  minOrderQuantity: number;
  stockCount: number;
  imageUri?: string | null;
  category: string;
  isVerifiedSupplier: boolean;
  createdAt: string;
}

export interface Order {
  id: string;
  productId: string;
  productTitle: string;
  buyerId: string;
  sellerId: string;
  quantity: number;
  totalAmount: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Wallet {
  userId: string;
  availableBalance: number;
  escrowLockedBalance: number;
  usdtDepositAddress: string;
}

interface MarketplaceContextType {
  products: Product[];
  myProducts: Product[];
  orders: Order[];
  wallet: Wallet | null;
  isLoading: boolean;
  addProduct: (data: Omit<Product, "id" | "createdAt">) => Promise<void>;
  deposit: (amount: number) => Promise<void>;
  processTrade: (product: Product, quantity: number) => Promise<{ ok: boolean; message: string }>;
  confirmDelivery: (orderId: string) => Promise<{ ok: boolean; message: string }>;
  refreshMarketplace: () => Promise<void>;
}

const MarketplaceContext = createContext<MarketplaceContextType | null>(null);

function authHeaders(sessionToken?: string): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [prods, ords, wal] = await Promise.all([
        api<Product[]>("/marketplace/products"),
        api<Order[]>(`/marketplace/orders?userId=${encodeURIComponent(user.id)}`, {
          headers: authHeaders(user.sessionToken),
        }),
        api<Wallet>(`/marketplace/wallets/${encodeURIComponent(user.id)}`, {
          headers: authHeaders(user.sessionToken),
        }),
      ]);
      setProducts(prods);
      setOrders(ords);
      setWallet(wal);
    } catch (e) {
      /* network may not be available — silent fail, keep last state */
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const myProducts = products.filter((p) => p.ownerId === user?.id);

  const addProduct = useCallback(
    async (data: Omit<Product, "id" | "createdAt">) => {
      if (!user) return;
      const created = await api<Product>("/marketplace/products", {
        method: "POST",
        headers: authHeaders(user.sessionToken),
        body: JSON.stringify({ ...data, ownerId: user.id, ownerName: user.name }),
      });
      setProducts((prev) => [created, ...prev]);
    },
    [user]
  );

  const deposit = useCallback(
    async (amount: number) => {
      if (!user) return;
      const updated = await api<Wallet>(`/marketplace/wallets/${user.id}/deposit`, {
        method: "POST",
        headers: authHeaders(user.sessionToken),
        body: JSON.stringify({ amount }),
      });
      setWallet(updated);
    },
    [user]
  );

  const processTrade = useCallback(
    async (product: Product, quantity: number): Promise<{ ok: boolean; message: string }> => {
      if (!user) return { ok: false, message: "Not authenticated" };
      try {
        const result = await api<{ ok: boolean; message: string; order?: Order }>(
          "/marketplace/trade",
          {
            method: "POST",
            headers: authHeaders(user.sessionToken),
            body: JSON.stringify({ productId: product.id, buyerId: user.id, quantity }),
          }
        );
        if (result.ok) {
          await load();
        }
        return result;
      } catch (e: any) {
        const msg = e?.message?.replace("API 400: ", "").replace("API 500: ", "") || "Trade failed";
        return { ok: false, message: msg };
      }
    },
    [user, load]
  );

  const confirmDelivery = useCallback(
    async (orderId: string): Promise<{ ok: boolean; message: string }> => {
      if (!user) return { ok: false, message: "Not authenticated" };
      try {
        const result = await api<{ ok: boolean; message: string }>(
          "/marketplace/confirm",
          {
            method: "POST",
            headers: authHeaders(user.sessionToken),
            body: JSON.stringify({ orderId, buyerId: user.id }),
          }
        );
        if (result.ok) {
          await load();
        }
        return result;
      } catch (e: any) {
        const msg = e?.message?.replace("API 400: ", "").replace("API 500: ", "") || "Confirm failed";
        return { ok: false, message: msg };
      }
    },
    [user, load]
  );

  const refreshMarketplace = useCallback(async () => {
    setIsLoading(true);
    await load();
  }, [load]);

  return (
    <MarketplaceContext.Provider
      value={{
        products,
        myProducts,
        orders,
        wallet,
        isLoading,
        addProduct,
        deposit,
        processTrade,
        confirmDelivery,
        refreshMarketplace,
      }}
    >
      {children}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) throw new Error("useMarketplace must be used within MarketplaceProvider");
  return ctx;
}
