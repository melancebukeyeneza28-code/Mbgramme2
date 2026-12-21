import { Router } from "express";
import { nanoid } from "nanoid";
import { db } from "@workspace/db";
import {
  productsTable,
  ordersTable,
  walletsTable,
  usersTable,
} from "@workspace/db/schema";
import { eq, desc, or } from "drizzle-orm";
import { isAdminTokenValid } from "../lib/admin-auth.js";
import { getUserIdFromSessionToken } from "../lib/user-auth.js";

const router: Router = Router();

/* ─── helpers ─── */
function toNum(s: string | null | undefined): number {
  return parseFloat(s ?? "0") || 0;
}

function toCents(value: string | number | null | undefined): number {
  return Math.round(toNum(String(value ?? "0")) * 100);
}

function requireSignedInUser(req: any, res: any, expectedUserId?: string): string | undefined {
  const authorization = req.headers.authorization;
  const token = typeof authorization === "string" ? authorization.replace(/^Bearer\s+/i, "") : undefined;
  const userId = getUserIdFromSessionToken(token);
  if (!userId) {
    res.status(401).json({ error: "Sign in to continue." });
    return undefined;
  }
  if (expectedUserId && expectedUserId !== userId) {
    res.status(403).json({ error: "You can only access your own account." });
    return undefined;
  }
  return userId;
}

async function getOrCreateWallet(userId: string) {
  const rows = await db.select().from(walletsTable).where(eq(walletsTable.userId, userId));
  if (rows[0]) return rows[0];
  const w = {
    userId,
    availableBalance: "0",
    escrowLockedBalance: "0",
    // A real address must come from a connected wallet/payment provider.
    usdtDepositAddress: "",
  };
  await db.insert(walletsTable).values(w).onConflictDoNothing();
  const [wallet] = await db.select().from(walletsTable).where(eq(walletsTable.userId, userId));
  if (!wallet) throw new Error("Could not initialize the marketplace wallet.");
  return wallet;
}

/* ══════════════════════ PRODUCTS ══════════════════════ */

/** GET /api/marketplace/products — list all */
router.get("/products", async (req, res) => {
  try {
    const rows = await db
      .select()
      .from(productsTable)
      .orderBy(desc(productsTable.createdAt));

    // Enrich isVerifiedSupplier from user KYC status
    const ownerIds = [...new Set(rows.map((r) => r.ownerId))];
    let userMap: Record<string, string> = {};
    if (ownerIds.length > 0) {
      const users = await db
        .select({ id: usersTable.id, kycStatus: usersTable.kycStatus })
        .from(usersTable);
      for (const u of users) userMap[u.id] = u.kycStatus;
    }

    const enriched = rows.map((r) => ({
      ...r,
      pricePerUnit: toNum(r.pricePerUnit),
      isVerifiedSupplier: r.isVerifiedSupplier || userMap[r.ownerId] === "verified",
    }));
    res.json(enriched);
  } catch (err) {
    req.log.error({ err }, "list products err");
    res.status(500).json({ error: "server error" });
  }
});

/** POST /api/marketplace/products — create product (seller) */
router.post("/products", async (req, res) => {
  const { ownerId, ownerName, title, description, pricePerUnit, minOrderQuantity, stockCount, category, imageUri } =
    req.body as {
      ownerId: string;
      ownerName: string;
      title: string;
      description: string;
      pricePerUnit: number;
      minOrderQuantity: number;
      stockCount: number;
      category?: string;
      imageUri?: string;
    };

  if (!ownerId || !title || !pricePerUnit || !minOrderQuantity) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }
  if (!requireSignedInUser(req, res, ownerId)) return;

  try {
    // Check if owner is KYC verified
    const [owner] = await db.select().from(usersTable).where(eq(usersTable.id, ownerId));
    const isVerified = owner?.kycStatus === "verified";

    const id = "prod-" + nanoid(10);
    await db.insert(productsTable).values({
      id,
      ownerId,
      ownerName,
      title,
      description: description || "",
      pricePerUnit: String(pricePerUnit),
      minOrderQuantity: Number(minOrderQuantity),
      stockCount: Number(stockCount || 0),
      category: category || "Other",
      imageUri: imageUri || null,
      isVerifiedSupplier: isVerified,
    });
    const [created] = await db.select().from(productsTable).where(eq(productsTable.id, id));
    res.json({ ...created, pricePerUnit: toNum(created.pricePerUnit) });
  } catch (err) {
    req.log.error({ err }, "create product err");
    res.status(500).json({ error: "server error" });
  }
});

/** GET /api/marketplace/products/mine?ownerId=xxx — seller's own listings */
router.get("/products/mine", async (req, res) => {
  const ownerId = String(req.query["ownerId"] || "");
  if (!ownerId) { res.status(400).json({ error: "ownerId required" }); return; }
  if (!requireSignedInUser(req, res, ownerId)) return;
  try {
    const rows = await db
      .select()
      .from(productsTable)
      .where(eq(productsTable.ownerId, ownerId))
      .orderBy(desc(productsTable.createdAt));
    res.json(rows.map((r) => ({ ...r, pricePerUnit: toNum(r.pricePerUnit) })));
  } catch (err) {
    req.log.error({ err }, "mine products err");
    res.status(500).json({ error: "server error" });
  }
});

/* ══════════════════════ TRADE / ORDERS ══════════════════════ */

/** POST /api/marketplace/trade — Trade Assurance Buy (moves funds to escrow) */
router.post("/trade", async (req, res) => {
  const { productId, buyerId, quantity } = req.body as {
    productId: string;
    buyerId: string;
    quantity: number;
  };

  if (!productId || !buyerId || !quantity) {
    res.status(400).json({ ok: false, message: "Missing fields" });
    return;
  }
  const signedInUserId = requireSignedInUser(req, res, buyerId);
  if (!signedInUserId) return;
  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty <= 0) {
    res.status(400).json({ ok: false, message: "Quantity must be a positive whole number." });
    return;
  }

  try {
    await getOrCreateWallet(signedInUserId);
    const result = await db.transaction(async (tx) => {
      const [product] = await tx.select().from(productsTable).where(eq(productsTable.id, productId)).for("update");
      if (!product) return { status: 404, error: "Product not found." };
      if (product.ownerId === signedInUserId) {
        return { status: 400, error: "You cannot buy your own product." };
      }
      if (qty < product.minOrderQuantity) {
        return { status: 400, error: `Minimum order is ${product.minOrderQuantity} units.` };
      }
      if (qty > product.stockCount) return { status: 400, error: "Not enough stock." };

      const unitPriceCents = toCents(product.pricePerUnit);
      const totalCents = unitPriceCents * qty;
      if (unitPriceCents <= 0 || !Number.isSafeInteger(totalCents)) {
        return { status: 400, error: "This product has an invalid price." };
      }
      const [wallet] = await tx.select().from(walletsTable).where(eq(walletsTable.userId, signedInUserId)).for("update");
      if (!wallet) return { status: 409, error: "Wallet is not ready. Refresh and try again." };

      const availableCents = toCents(wallet.availableBalance);
      const escrowCents = toCents(wallet.escrowLockedBalance);
      if (availableCents < totalCents) {
        return {
          status: 400,
          error: `Insufficient balance. Need $${(totalCents / 100).toFixed(2)}, have $${(availableCents / 100).toFixed(2)}.`,
        };
      }

      const orderId = "ord-" + nanoid(10);
      const totalAmount = (totalCents / 100).toFixed(2);
      await tx.update(walletsTable).set({
        availableBalance: ((availableCents - totalCents) / 100).toFixed(2),
        escrowLockedBalance: ((escrowCents + totalCents) / 100).toFixed(2),
      }).where(eq(walletsTable.userId, signedInUserId));
      await tx.update(productsTable).set({ stockCount: product.stockCount - qty })
        .where(eq(productsTable.id, productId));
      await tx.insert(ordersTable).values({
        id: orderId,
        productId,
        productTitle: product.title,
        buyerId: signedInUserId,
        sellerId: product.ownerId,
        quantity: qty,
        totalAmount,
        status: "PAID_TO_ESCROW",
      });
      const [order] = await tx.select().from(ordersTable).where(eq(ordersTable.id, orderId));
      return { order, totalAmount };
    });
    if ("error" in result) {
      res.status(result.status ?? 400).json({ ok: false, message: result.error });
      return;
    }
    res.json({
      ok: true,
      message: "Funds held in escrow. Order placed!",
      order: { ...result.order, totalAmount: toNum(result.totalAmount) },
    });
  } catch (err) {
    req.log.error({ err }, "trade err");
    res.status(500).json({ ok: false, message: "Server error" });
  }
});

/** POST /api/marketplace/confirm — Buyer confirms delivery, releases escrow to seller */
router.post("/confirm", async (req, res) => {
  const { orderId, buyerId } = req.body as { orderId: string; buyerId: string };
  if (!orderId || !buyerId) { res.status(400).json({ ok: false, message: "Missing fields" }); return; }
  const signedInUserId = requireSignedInUser(req, res, buyerId);
  if (!signedInUserId) return;

  try {
    const [beforeLock] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    if (!beforeLock) { res.status(404).json({ ok: false, message: "Order not found." }); return; }
    if (beforeLock.buyerId !== signedInUserId) { res.status(403).json({ ok: false, message: "Not your order." }); return; }
    await Promise.all([getOrCreateWallet(signedInUserId), getOrCreateWallet(beforeLock.sellerId)]);

    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(ordersTable).where(eq(ordersTable.id, orderId)).for("update");
      if (!order) return { status: 404, error: "Order not found." };
      if (order.buyerId !== signedInUserId) return { status: 403, error: "Not your order." };
      if (order.status !== "PAID_TO_ESCROW" && order.status !== "SHIPPED") {
        return { status: 409, error: "Order is not waiting for delivery confirmation." };
      }

      const totalCents = toCents(order.totalAmount);
      const lockedUserIds = [order.buyerId, order.sellerId].sort();
      const lockedWallets = new Map<string, typeof walletsTable.$inferSelect>();
      for (const userId of lockedUserIds) {
        const [wallet] = await tx.select().from(walletsTable).where(eq(walletsTable.userId, userId)).for("update");
        if (wallet) lockedWallets.set(userId, wallet);
      }
      const buyerWallet = lockedWallets.get(order.buyerId);
      const sellerWallet = lockedWallets.get(order.sellerId);
      if (!buyerWallet || !sellerWallet) return { status: 409, error: "Wallet is not ready. Contact support." };
      const buyerEscrowCents = toCents(buyerWallet.escrowLockedBalance);
      if (totalCents <= 0 || buyerEscrowCents < totalCents) {
        return { status: 409, error: "Escrow balance does not match this order. No funds were released." };
      }

      await tx.update(walletsTable).set({
        escrowLockedBalance: ((buyerEscrowCents - totalCents) / 100).toFixed(2),
      }).where(eq(walletsTable.userId, order.buyerId));
      await tx.update(walletsTable).set({
        availableBalance: ((toCents(sellerWallet.availableBalance) + totalCents) / 100).toFixed(2),
      }).where(eq(walletsTable.userId, order.sellerId));
      await tx.update(ordersTable)
        .set({ status: "COMPLETED", updatedAt: new Date() })
        .where(eq(ordersTable.id, orderId));
      return { completed: true };
    });
    if ("error" in result) {
      res.status(result.status ?? 400).json({ ok: false, message: result.error });
      return;
    }
    res.json({ ok: true, message: "Delivery confirmed. Escrow released to the seller." });
  } catch (err) {
    req.log.error({ err }, "confirm err");
    res.status(500).json({ ok: false, message: "Server error" });
  }
});

/** GET /api/marketplace/orders?userId=xxx — orders for buyer or seller */
router.get("/orders", async (req, res) => {
  const userId = String(req.query["userId"] || "");
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  if (!requireSignedInUser(req, res, userId)) return;
  try {
    const rows = await db
      .select()
      .from(ordersTable)
      .where(or(eq(ordersTable.buyerId, userId), eq(ordersTable.sellerId, userId)))
      .orderBy(desc(ordersTable.createdAt));
    res.json(rows.map((r) => ({ ...r, totalAmount: toNum(r.totalAmount) })));
  } catch (err) {
    req.log.error({ err }, "orders err");
    res.status(500).json({ error: "server error" });
  }
});

/* ══════════════════════ WALLETS ══════════════════════ */

/** GET /api/marketplace/wallets/:userId */
router.get("/wallets/:userId", async (req, res) => {
  try {
    const userId = req.params["userId"]!;
    if (!requireSignedInUser(req, res, userId)) return;
    const w = await getOrCreateWallet(userId);
    res.json({
      ...w,
      usdtDepositAddress: "",
      availableBalance: toNum(w.availableBalance),
      escrowLockedBalance: toNum(w.escrowLockedBalance),
    });
  } catch (err) {
    req.log.error({ err }, "wallet get err");
    res.status(500).json({ error: "server error" });
  }
});

/** Deposits remain unavailable until a real provider confirms payment. */
router.post("/wallets/:userId/deposit", (_req, res) => {
  res.status(503).json({
    error: "Deposits are unavailable until a verified payment provider is connected.",
  });
});

/* ══════════════════════ KYC ══════════════════════ */

/** POST /api/marketplace/kyc — submit KYC doc */
router.post("/kyc", async (req, res) => {
  const { userId, kycDocUrl } = req.body as { userId: string; kycDocUrl: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await db
      .update(usersTable)
      .set({ kycStatus: "pending", kycDocUrl: kycDocUrl || "submitted" })
      .where(eq(usersTable.id, userId));
    res.json({ ok: true, kycStatus: "pending" });
  } catch (err) {
    req.log.error({ err }, "kyc err");
    res.status(500).json({ error: "server error" });
  }
});

/** POST /api/marketplace/kyc/verify — admin approves KYC */
router.post("/kyc/verify", async (req, res) => {
  if (!isAdminTokenValid(req.headers["x-admin-token"] as string | undefined)) {
    res.status(403).json({ error: "Admin access required" }); return;
  }
  const { userId } = req.body as { userId: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await db
      .update(usersTable)
      .set({ kycStatus: "verified" })
      .where(eq(usersTable.id, userId));
    // Also mark all their products as verified supplier
    await db
      .update(productsTable)
      .set({ isVerifiedSupplier: true })
      .where(eq(productsTable.ownerId, userId));
    res.json({ ok: true, kycStatus: "verified" });
  } catch (err) {
    req.log.error({ err }, "kyc verify err");
    res.status(500).json({ error: "server error" });
  }
});

export default router;
