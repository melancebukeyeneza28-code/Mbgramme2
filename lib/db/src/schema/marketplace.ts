import { pgTable, text, timestamp, integer, numeric, boolean } from "drizzle-orm/pg-core";

export const productsTable = pgTable("products", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  ownerName: text("owner_name").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  pricePerUnit: numeric("price_per_unit", { precision: 12, scale: 2 }).notNull(),
  minOrderQuantity: integer("min_order_quantity").notNull(),
  stockCount: integer("stock_count").notNull(),
  category: text("category").notNull().default("Other"),
  imageUri: text("image_uri"),
  isVerifiedSupplier: boolean("is_verified_supplier").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type DBProduct = typeof productsTable.$inferSelect;
export type InsertProduct = typeof productsTable.$inferInsert;

export const ordersTable = pgTable("orders", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  productTitle: text("product_title").notNull(),
  buyerId: text("buyer_id").notNull(),
  sellerId: text("seller_id").notNull(),
  quantity: integer("quantity").notNull(),
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
  status: text("status").notNull().default("PENDING"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type DBOrder = typeof ordersTable.$inferSelect;
export type InsertOrder = typeof ordersTable.$inferInsert;

export const walletsTable = pgTable("wallets", {
  userId: text("user_id").primaryKey(),
  availableBalance: numeric("available_balance", { precision: 14, scale: 2 }).default("0").notNull(),
  escrowLockedBalance: numeric("escrow_locked_balance", { precision: 14, scale: 2 }).default("0").notNull(),
  usdtDepositAddress: text("usdt_deposit_address").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type DBWallet = typeof walletsTable.$inferSelect;
export type InsertWallet = typeof walletsTable.$inferInsert;
