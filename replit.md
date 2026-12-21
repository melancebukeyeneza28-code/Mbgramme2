# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Mobile**: Expo + React Native (Expo Router)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   ├── api-server/         # Express API server
│   └── mobile/             # Expo mobile app (Mbgramme social app)
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts, run via `pnpm --filter @workspace/scripts run <script>`
├── pnpm-workspace.yaml     # pnpm workspace (artifacts/*, lib/*, lib/integrations/*, scripts)
├── tsconfig.base.json      # Shared TS options (composite, bundler resolution, es2022)
├── tsconfig.json           # Root TS project references
└── package.json            # Root package with hoisted devDeps
```

## Mbgramme Mobile App — Phase 1

The mobile app is a social super-app built with Expo Router.

### Features
- **Auth**: Dark-themed Login/Signup with Email + Phone tabs
- **Navigation**: Bottom Tab Bar (Home, Search, Profile)
- **Home Feed**: Scrollable post timeline with Like & Comment
- **User Profiles**: Bio + posts grid, edit/privacy settings (Facebook-like)
- **Admin Panel**: Visible only to `melancebukeyeneza28@gmail.com`
- **Persistence**: AsyncStorage for users, posts, and auth state

### Key Files
- `artifacts/mobile/contexts/AuthContext.tsx` — auth state, user management
- `artifacts/mobile/contexts/PostsContext.tsx` — posts state with CRUD
- `artifacts/mobile/app/(auth)/login.tsx` — login screen
- `artifacts/mobile/app/(auth)/signup.tsx` — signup screen
- `artifacts/mobile/app/(tabs)/index.tsx` — home feed
- `artifacts/mobile/app/(tabs)/search.tsx` — search users/posts
- `artifacts/mobile/app/(tabs)/profile.tsx` — user profile + grid
- `artifacts/mobile/app/profile/edit.tsx` — edit profile + privacy
- `artifacts/mobile/app/admin.tsx` — admin panel (admin email only)
- `artifacts/mobile/constants/colors.ts` — dark theme colors

### Admin Access
Email: `melancebukeyeneza28@gmail.com` — shows Admin button in Profile tab.

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck` (which runs `tsc --build --emitDeclarationOnly`). This builds the full dependency graph so that cross-package imports resolve correctly. Running `tsc` inside a single package will fail if its dependencies haven't been built yet.
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck; actual JS bundling is handled by esbuild/tsx/vite...etc, not `tsc`.
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array. `tsc --build` uses this to determine build order and skip up-to-date packages.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages that define it
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Real-Time Chat & Notification System (Phase 4)

### Backend (`@workspace/api-server`)
- **Socket.IO server** attached to Express HTTP server at path `/api/socket.io`
- Events:
  - `register { userId, name, publicKey }` → upserts user + marks online + broadcasts presence
  - `join_conversation`, `leave_conversation` → room management
  - `send_message { conversationId, body, nonce?, kind?, mediaUrl?, mediaName? }` → persists, broadcasts to room, creates notifications for offline participants
  - `typing { conversationId, isTyping }` → broadcasts to room
  - `mark_read { conversationId, messageId }` → persists read receipt
  - `presence` (server → clients), `read_receipt`, `notification`, `message` (server → clients)
- REST routes:
  - `POST /api/users/sync` — upsert current user
  - `GET  /api/users?exclude=<id>` — list users for People picker
  - `POST /api/users/by-ids` — hydrate participants
  - `GET  /api/conversations?userId=<id>` — list with last message + unread count
  - `POST /api/conversations` — create 1-on-1 (auto-dedupe) or group
  - `GET  /api/conversations/:id/messages` — full history with read receipts
  - `POST /api/conversations/:id/read` — mark all read
  - `GET  /api/notifications?userId=<id>`, `POST /api/notifications`, `POST /api/notifications/mark-read`
  - `POST /api/upload` — accepts `{dataUrl}` base64 → saves to `/uploads`, returns `/api/upload/:filename`

### Database (`@workspace/db`)
- `users` — id, name, username, email, **password (nullable)**, avatar, publicKey (E2EE), online, lastSeen
- `conversations` — id, isGroup, name, avatar, createdBy, lastMessageAt
- `conversation_participants` — conversationId + userId composite PK
- `messages` — id, conversationId, senderId, body (ciphertext), nonce, kind, mediaUrl, mediaName, **replyToId, deleted**
- `message_reads` — messageId + userId composite PK
- `notifications` — id, userId, type, title, body, refId, read

### Realtime additions
- Socket events: `delete_message` (sender-only soft delete + broadcast `message_deleted`), `call_offer` / `call_answer` / `call_ice` / `call_end` (relayed peer-to-peer signaling for WebRTC)
- `send_message` accepts `replyToId` + `replyToPreview` for threaded replies
- `messages` GET hides body when `deleted=true`

### Mobile additions
- **`lib/sound.ts`** — cross-platform notification + ringtone (HTML Audio on web, expo-av on native)
- **`contexts/AuthContext.tsx`** — login verifies password, legacy accounts adopt password on first login
- **`contexts/CallContext.tsx`** — WebRTC peer connection (web) + signaling, ring sound on incoming
- **`components/IncomingCallOverlay.tsx`** — full-screen incoming/outgoing/in-call modal with Accept/Decline/End
- **`app/profile/[id].tsx`** — public profile (avatar, stats, Follow + Message buttons, posts grid)
- **`app/(tabs)/search.tsx`** — user rows tap → navigate to `/profile/[id]`
- **`app/chat/[id].tsx`** — long-press/tap message for action sheet (Reply / Copy / Delete-own); call + video call buttons in 1-on-1 chat header; reply preview bar above input

### Mobile (`@workspace/mobile`)
- **`lib/api.ts`** — REST helper using `EXPO_PUBLIC_DOMAIN` proxy
- **`lib/crypto.ts`** — TweetNaCl X25519 keypair (stored in AsyncStorage), `encryptMessage`/`decryptMessage` with `nacl.box`
- **`contexts/ChatContext.tsx`** — manages socket lifecycle, conversations, messages, typing, presence; auto-encrypts 1-on-1 messages with recipient's public key
- **`(tabs)/messages.tsx`** — conversation list with online dots, unread badges, last-message preview, "Live"/"Offline" socket status pill
- **`chat/new.tsx`** — modal user picker (toggleable group mode)
- **`chat/[id].tsx`** — conversation screen with gradient bubbles, read receipts (✓ / ✓✓ blue), typing indicator, image picker (uploads via `/api/upload`), E2EE lock badge
- Notifications flow into the existing `NotificationsContext` automatically when socket emits `notification`

## Mbgramme — Phase 5: Marketplace PostgreSQL + WebRTC Video + KYC + Seller Dashboard

### Database additions (`lib/db/src/schema/`)
- **`marketplace.ts`** — `products`, `orders`, `wallets` tables (numeric escrow amounts, status machine)
- **`users.ts`** — added `kycStatus` (none/pending/verified) and `kycDocUrl` columns

### API Server additions (`/api/marketplace/*`)
- `GET  /api/marketplace/products` — list all products (enriches isVerifiedSupplier from user KYC)
- `POST /api/marketplace/products` — create product (auto-marks isVerifiedSupplier if owner is KYC verified)
- `GET  /api/marketplace/products/mine?ownerId=` — seller's own listings
- `POST /api/marketplace/trade` — Trade Assurance Buy: validates MOQ/stock, debits buyer, locks funds in escrow, creates PAID_TO_ESCROW order
- `POST /api/marketplace/confirm` — Buyer confirms delivery: releases escrow to seller wallet, marks COMPLETED
- `GET  /api/marketplace/orders?userId=` — all orders for buyer or seller
- `GET  /api/marketplace/wallets/:userId` — get/create wallet
- `POST /api/marketplace/wallets/:userId/deposit` — add funds (demo)
- `POST /api/marketplace/kyc` — submit KYC request (sets kycStatus=pending)
- `POST /api/marketplace/kyc/verify` — admin: mark user verified, update all their products
- Auto-seeds 4 default products on first startup

### Mobile additions
- **`contexts/MarketplaceContext.tsx`** — switched from AsyncStorage to real PostgreSQL API calls; same interface
- **`contexts/CallContext.tsx`** — exposes `localStream` and `remoteStream` as state (not just refs), set when getUserMedia succeeds or remote track arrives
- **`components/IncomingCallOverlay.tsx`** — full video call UI: remote stream full-screen, local PIP corner, gradient overlays, live timer; audio-call layout separate from video layout
- **`app/seller-dashboard.tsx`** — new screen: stats (earned/escrow/listings), product list, Add Listing modal with title/price/MOQ/stock/category/imageUrl fields
- **`app/(tabs)/marketplace.tsx`** — Gold Verified badge (⭐ amber) replaces green badge; "Sell" button → seller-dashboard; products from real API
- **`app/(tabs)/profile.tsx`** — KYC identity verification section (Verify/Pending/Gold badge states), quick links to Seller Dashboard + Wallet
- **`app/(tabs)/index.tsx`** — removed isBlocked filter; feed shows ALL posts
- **`app/(tabs)/search.tsx`** — removed isBlocked filter; People tab shows ALL registered users
