# MAGIZH SHOPPING + MG MEMBERSHIP UNIFIED APP
## FINAL UI, IDENTITY, WALLET & CHECKOUT – CORRECTION-ONLY PATCH V2.2

> **Package Type:** Correction-Only Patch Package (contains ONLY the 26 modified/added files — NOT a full project archive)
> **Base Version:** `MAGIZH_SHOPPING_UNIFIED_APP` (V2.0 + Patch V2.1)
> **Canonical Member ID Format:** `MG` + exactly 5 digits (e.g., `MG41477` / `MG58738`) — existing Member IDs preserved untouched
> **Production Safety:** Tested strictly on local Staging (`http://localhost:3002`); zero changes to Production or live financial records

---

## 1. Exact List of 26 Modified / Added Files

| # | Relative Path | Action | Summary of Change |
|---|---|---|---|
| 1 | `migrations/003_b5_cleanup_and_canonical_identity.sql` | **ADDED** | Idempotent SQL migration scrubbing legacy `B5` text from `promotional_banners`, `products`, `coin_notifications` and syncing canonical `MGxxxxx` Member ID into linked Shopping `users.customer_code` & `users.referral_code` (preserving every existing `mg_members.member_id`) |
| 2 | `server/mg/mgSchema.js` | **MODIFIED** | Auto-runs Migration 003 idempotently on server startup |
| 3 | `server/mg/services/mgCommissionService.js` | **MODIFIED** | Excludes delivery charge strictly from `maxShoppingCashAllowed` (`Math.min(shoppingCashBalance, cleanSub)` only) and returns `deliveryChargeExcludedFromWallet: true` + `withdrawalCashBalance` |
| 4 | `server/mg/services/mgSeniorityQueueService.js` | **MODIFIED** | Returns live `currentSlotProgress`, `requiredQualifyingCount`, `maxSlotsPerMember`, and both camelCase + snake_case slot fields in `getMemberIncentiveOverview()` for exact backend-driven slot completion colors |
| 5 | `server/mg/services/membershipService.js` | **MODIFIED** | Fixes registration validation, cleanly links unbound email/phone profiles, rejects guest IDs, validates explicit Sponsor IDs with meaningful errors, and syncs canonical `MGxxxxx` Member ID back to `users` |
| 6 | `server/api.js` | **MODIFIED** | Enriches `POST /api/auth/login`, `GET /api/customer/profile/:id`, and `GET /api/admin/customers` with authoritative MG Member ID (`MGxxxxx`), canonical referral link, and live MG Unified Wallets (`mg_unified_wallets`); fixes `POST /api/auth/register` & `GET /api/referral/validate/:code` to validate `MGxxxxx` sponsors; enforces Shopping Cash delivery charge exclusion in `POST /api/orders` |
| 7 | `server/db.js` | **MODIFIED** | Stops generating legacy `B5-xxxxx` member IDs on new user creation |
| 8 | `src/services/storage.ts` | **MODIFIED** | Adds authoritative `syncUnifiedMemberProfile()` + `mgUnifiedStatusChanged` event broadcasting live MG Member ID, 3 wallet balances, and referral link across every page; cleans seed banner `B5` text |
| 9 | `src/App.tsx` | **MODIFIED** | Syncs unified member profile on mount/login/order; saves `/join/:refCode` sponsor code to both session keys; wires Home Page 3-wallet card clicks directly into the exact corresponding wallet ledger; removes `MAG-CUST` fallback |
| 10 | `src/components/common/AuthModal.tsx` | **MODIFIED** | Reads pending sponsor from both `magizh_pending_sponsor` and `pending_sponsor_code`; syncs authoritative MG profile immediately on login |
| 11 | `src/components/common/CustomerHeader.tsx` | **MODIFIED** | Fixes mobile logo obstruction (hides duplicate top-header MG Membership & Cart buttons on mobile `< sm`/`< md`, keeps compact MG Coin badge & avatar while preserving BottomNav & Desktop layout); shows live authoritative MG Coin balance & canonical `Member ID: MGxxxxx` in Profile Dropdown; removes duplicate pre-login Sign In button |
| 12 | `src/components/common/RoyalCelebrationModal.tsx` | **MODIFIED** | Replaces legacy `B5` coin emblem with `MG` |
| 13 | `src/components/common/RoyalConfettiCanvas.tsx` | **MODIFIED** | Replaces legacy `B5` confetti coin symbol with `MG` |
| 14 | `src/components/customer/HomePage.tsx` | **MODIFIED** | Adds **3 Wallet Cards in ONE horizontal mobile/desktop row** (`grid-cols-3`, Green / Orange / Deep Brown) directly below Search & immediately above Festival Banner; loads live `/api/banners`; replaces `+X B5` product reward badges with `+X MG`; prevents 360px banner slide dot clipping |
| 15 | `src/components/customer/CustomerAccount.tsx` | **MODIFIED** | Displays canonical `Member ID: MGxxxxx`, live authoritative MG Coin / Shopping Cash / Withdrawal Cash summary, and **exact same canonical Referral Link** (`/join/MGxxxxx`) with 1-click Copy button |
| 16 | `src/components/customer/MgCoinWalletPage.tsx` | **MODIFIED** | Loads live authoritative MG Coin balance/ledger, displays canonical `Member ID: MGxxxxx`, and scrubs remaining `B5` labels |
| 17 | `src/components/customer/CheckoutFlow.tsx` | **MODIFIED** | Excludes delivery charge strictly from Shopping Cash (`shoppingCashDeduction = Math.min(shoppingCashAvailable, eligibleAmount)`); displays separate `Product Payable`, `Delivery Charge (Payable Separately)`, and `Final Payable`; syncs wallets immediately after order |
| 18 | `src/components/customer/CartPage.tsx` | **MODIFIED** | Clarifies delivery charge payable separately from Shopping Cash / MG Coins |
| 19 | `src/components/customer/OrderHistoryAndTracking.tsx` | **MODIFIED** | Displays separate `Shopping Cash (Products Only)` and `Delivery Charge (Separate)` lines in order breakdown |
| 20 | `src/components/customer/PartnerShopsDirectory.tsx` | **MODIFIED** | Replaces legacy `B5` labels with `MG` / `MG Coin` |
| 21 | `src/components/mg/MgMembershipPortal.tsx` | **MODIFIED** | Fixes Join MG Membership form (pre-filled editable Name/Email/Mobile, clear error messages, no second password, preserves Sponsor ID, immediate wallet/identity sync); supports `initialSubTab` & `initialWalletFilter` deep-linking |
| 22 | `src/components/mg/MgWalletsRewards.tsx` | **MODIFIED** | Supports `initialFilter` prop (`SHOPPING_CASH` / `MG_COIN` / `WITHDRAWAL_CASH`) when opened from Shopping Home Wallet Cards |
| 23 | `src/components/mg/MgLevelTracking.tsx` | **MODIFIED** | Fixes camelCase/snake_case slot matching and renders distinct backend-driven colors: **Completed Green** (`COMPLETED` / `CASH PAID`), **Progress Blue** (`IN PROGRESS`), and **Pending Neutral** (`PENDING`) |
| 24 | `src/components/admin/AdminPanel.tsx` | **MODIFIED** | Scrubs all 10 remaining visible legacy `B5` admin labels to `MG` |
| 25 | `server/tests/final_ui_identity_wallet_22_tests.mjs` | **ADDED** | Automated 22-test Staging Audit & 16-Surface Data Consistency verification script |
| 26 | `INSTALLATION_AND_ROLLBACK_V2_2.md` | **ADDED** | This installation, migration & rollback guide |

---

## 2. Installation Instructions

1. **Backup Current Application & SQLite Database:**
   ```bash
   cp server/data/magizh.sqlite server/data/magizh.sqlite.backup_$(date +%Y%m%d_%H%M%S)
   ```
2. **Extract `MAGIZH_SHOPPING_UNIFIED_FINAL_UI_WALLET_PATCH_V2_2.zip` Over Project Root:**
   Copy the 26 files into `MAGIZH_SHOPPING_UNIFIED_APP` preserving exact relative paths.
3. **Run Migration 003 (Automatic on Server Start or Manual SQLite CLI):**
   - Automatic: `server/mg/mgSchema.js` executes `migrations/003_b5_cleanup_and_canonical_identity.sql` automatically on startup.
   - Manual (optional): `sqlite3 server/data/magizh.sqlite < migrations/003_b5_cleanup_and_canonical_identity.sql`
4. **Rebuild Frontend Bundle & Restart Server:**
   ```bash
   npm run build
   node server/server.js
   ```
5. **Run Verification Suites on Staging:**
   ```bash
   node server/tests/final_ui_identity_wallet_22_tests.mjs
   node server/tests/full_audit_20_tests.mjs
   node server/tests/integration_18_tests.mjs
   ```

---

## 3. Rollback Instructions

1. Stop the Node server (`node server/server.js`).
2. Restore the 23 modified files from your pre-patch Git commit/backup and optionally delete the 3 added files (`migrations/003_b5_cleanup_and_canonical_identity.sql`, `server/tests/final_ui_identity_wallet_22_tests.mjs`, `INSTALLATION_AND_ROLLBACK_V2_2.md`).
3. If needed, restore the SQLite backup created in Step 1 (`cp server/data/magizh.sqlite.backup_* server/data/magizh.sqlite`). Note that Migration 003 never deletes any record or alters any `mg_members.member_id`.
4. Run `npm run build` and restart `node server/server.js`.
