# MAGIZH SHOPPING UNIFIED APP – CORRECTIONS PATCH V2.1
## Installation, Migration, Commission Policy & Rollback Guide

> **Package Type:** Correction-Only Patch Package (contains ONLY the 16 modified/added files — NOT a full project rebuild)
> **Target Base:** `MAGIZH_SHOPPING_UNIFIED_APP` (V2.0)
> **Zero Production Impact:** All staging verification ran strictly on local Staging (`http://localhost:3002`). Production server and databases were NOT touched.
> **Zero B5 References:** Verified 0 occurrences across all MG & Admin files.

---

## 1. Exact File Paths & Before/After Change Manifest

| # | Relative Path | Action | Before | After |
|---|---|---|---|---|
| 1 | `migrations/002_wallet_checkout_and_commissions.sql` | **ADDED** | No configurable upline commission or checkout wallet debit ledger tables | Adds `mg_commission_config`, `mg_commission_config_audit`, `mg_upline_commission_ledger` (with `UNIQUE` idempotency constraint), and `mg_checkout_wallet_debits` (with `UNIQUE(order_id)`) |
| 2 | `server/mg/mgSchema.js` | **MODIFIED** | Only initialized Migration 001 tables | Auto-applies Migration 002 idempotently on startup and seeds `PRODUCT_PURCHASE_MG_COIN` & `LEVEL_UPGRADE_SHOPPING_CASH` (`L1=2%, L2=3%, L3=5%, L4=10%`) |
| 3 | `server/mg/services/mgCommissionService.js` | **ADDED** | No dynamic upline commission engine or MG checkout wallet debit service | Complete configurable commission engine (`getAllConfigs`, `updateConfig` with 0–50% / <=100% validation & audit log, `distributeProductPurchaseCommission` -> MG Coin Wallet, `reverseProductPurchaseCommission`, `distributeLevelUpgradeCommission` -> Shopping Cash Wallet, `getCheckoutWalletPreview`, `debitCheckoutWalletAtomic`, `reverseCheckoutWalletAtomic`) |
| 4 | `server/mg/services/mgSeniorityQueueService.js` | **MODIFIED** | Option A level upgrade advanced seniority only | Triggers `mgCommissionService.distributeLevelUpgradeCommission` strictly on approved/paid Option A Level Upgrades (credits Shopping Cash Wallet ONLY) |
| 5 | `server/mg/services/membershipService.js` | **MODIFIED** | Shopping & MG profiles could drift; guest IDs not explicitly rejected | Rejects `cust-guest` / `guest` IDs; adds `syncProfileAcrossShoppingAndMg()` for non-destructive bidirectional sync without overwriting valid fields with blanks |
| 6 | `server/mg/mgApi.js` | **MODIFIED** | No checkout wallet preview or Admin commission APIs | Adds `GET /api/mg/checkout/wallet-preview/:shoppingUserId`, strict 401 guard on guest bridge calls, bidirectional profile sync on `PUT /api/mg/user/profile/:memberId`, and protected Admin endpoints: `GET/PUT /api/mg/admin/commissions/config`, `GET /api/mg/admin/commissions/audit`, `GET /api/mg/admin/commissions/ledger` |
| 7 | `server/api.js` | **MODIFIED** | Checkout debited legacy tables; no MG purchase commission or MG cancellation reversal | Wires Shopping Checkout directly to authoritative MG Unified Wallets with strict mutual exclusion, server-side payable calculation, atomic debit & rollback, Product Purchase MG Coin Commission ONLY on Paid/Verified/Delivered orders (never Pending), full atomic reversal on Cancellation/Payment Rejection, and Shopping->MG profile sync |
| 8 | `server/db.js` | **MODIFIED** | `createOrder()` used `order.finalPayableAmount \|\| ...` which misread `₹0` 100%-wallet-paid orders | Uses explicit null/undefined check (`!== undefined && !== null`) so `₹0` Shopping-Cash-paid orders persist accurately |
| 9 | `src/services/storage.ts` | **MODIFIED** | `DEFAULT_GUEST_USER` in `CURRENT_USER` shadowed logged-in `CUSTOMER_USER`, triggering a second password prompt | Inspects both session keys and always resolves a valid logged-in non-guest user; keeps both keys synchronized |
| 10 | `src/App.tsx` | **MODIFIED** | Subscribed only to `currentUserChanged`; could trigger login prompt on My Membership | Subscribes to both `currentUserChanged` and `customerUserChanged`; opens `MgMembershipPortal` directly from existing authenticated Shopping session (zero second password) |
| 11 | `src/components/customer/CheckoutFlow.tsx` | **MODIFIED** | Fetched legacy wallet balances only | Fetches live `/api/mg/checkout/wallet-preview/:shoppingUserId`; displays **MG Member Wallet Checkout Summary** (Shopping Cash, MG Coins, Selected Wallet, Eligible Discount, Remaining Balance, Final Payable Amount) while keeping non-members working seamlessly |
| 12 | `src/components/admin/AdminSidebar.tsx` | **MODIFIED** | Two flat MG links (`MG Membership Management` & `MG Level & Seniority`) | Expandable/collapsible **`MG Membership`** parent menu revealing all **11 submenu items** underneath (`MG Dashboard`, `Membership Approvals`, `Member Management`, `Referral Management`, `Level Management`, `Seniority & Slot Tracking`, `Incentive Management`, `Wallet Management`, `Withdrawal Management`, `Bank Details`, `Reports & Settings`). Dashboard opens ONLY when `MG Dashboard` is clicked |
| 13 | `src/components/admin/AdminPanel.tsx` | **MODIFIED** | Only routed `membership` / `leveltracking` | Routes all 11 `mg_*` sidebar tabs cleanly into `<MgAdminConsole activeSection={...} />` with URL `?tab=` preservation |
| 14 | `src/components/mg/MgAdminConsole.tsx` | **MODIFIED** | Used top horizontal pill bar; no Commission Config UI | Controlled cleanly by the expandable Admin Sidebar; adds **Incentive Management** (Section A: Product Purchase MG Coin + Section B: Level Upgrade Shopping Cash + Calculation Base Policy + Approval Toggle + Validation + Audit Trail + Ledger) and Member Bank Lookup under **Bank Details** |
| 15 | `server/tests/full_audit_20_tests.mjs` | **ADDED** | Only 18-point integration suite existed | Full 20-point end-to-end audit script testing Workflows A through T across both existing & new members |
| 16 | `INSTALLATION_AND_ROLLBACK_GUIDE.md` | **ADDED** | — | This installation, migration, policy & rollback guide |

---

## 2. Documented Commission Calculation Bases (Transparent & Configurable)

Both calculation bases are stored in `mg_commission_config`, visible in **Admin -> MG Membership -> Incentive Management**, and recorded on every immutable ledger row in `mg_upline_commission_ledger`:

1. **Product Purchase Referral MG Coin Commission (`PRODUCT_PURCHASE_MG_COIN`)**
   - **Destination Wallet:** MG Coin Wallet (`mg_unified_wallets.mg_coin_balance`)
   - **Default Seeded Rates (Admin Configurable):** `L1 = 2%`, `L2 = 3%`, `L3 = 5%`, `L4 = 10%`
   - **Calculation Base Policy:** `ELIGIBLE_SUBTOTAL_AFTER_DISCOUNT`
   - **Exact Formula:** `MAX(0, merchandise_subtotal - coupon_discount - shopping_cash_used - mg_coin_discount)`
   - **Explicit Exclusions:** Delivery charges, taxes, and cancelled/refunded orders are **strictly excluded**. Commissions are **NEVER** credited while an order is `Pending` / `Unpaid`; they trigger ONLY after payment is verified (`Paid` / `Delivered` / `Completed`) and are automatically reversed if cancelled/refunded.

2. **Level Upgrade Shopping Cash Commission (`LEVEL_UPGRADE_SHOPPING_CASH`)**
   - **Destination Wallet:** Shopping Cash Wallet (`mg_unified_wallets.shopping_cash_balance`) — strictly isolated from MG Coins and Referral Income.
   - **Default Seeded Rates (Admin Configurable):** `L1 = 2%`, `L2 = 3%`, `L3 = 5%`, `L4 = 10%`
   - **Calculation Base Policy:** `APPROVED_UPGRADE_FEE_RECEIVED`
   - **Exact Formula:** Actual approved next-level upgrade fee deducted/received on Option A Upgrade completion (e.g., `₹3,500` for L1 -> L2 yields `L1=₹70, L2=₹105, L3=₹175, L4=₹350`).
   - **Explicit Exclusions:** Non-commissionable charges and pending/rejected upgrades are **strictly excluded**.

> **Policy Approval Switch:** Admin can review and toggle `policy_approved` per commission type in **Admin -> MG Membership -> Incentive Management** before enabling on Production.

---

## 3. Installation & File Replacement Instructions

1. **Backup Current Application & SQLite Database:**
   ```bash
   cp server/data/magizh.sqlite server/data/magizh.sqlite.backup_$(date +%Y%m%d_%H%M%S)
   ```
   Also archive or commit your existing project files before applying the patch.

2. **Extract Correction-Only Patch ZIP Directly Over Project Root:**
   Extract `MAGIZH_SHOPPING_UNIFIED_CORRECTIONS_PATCH_V2_1.zip` into your `MAGIZH_SHOPPING_UNIFIED_APP` root folder, replacing the 12 modified files and adding the 4 new files at their exact relative paths listed in Section 1.

3. **Apply Database Migration (`migrations/002_wallet_checkout_and_commissions.sql`):**
   - **Automatic (Recommended):** Restarting `node server/server.js` automatically runs `migrations/002_wallet_checkout_and_commissions.sql` idempotently (`CREATE TABLE IF NOT EXISTS`) via `server/mg/mgSchema.js` without modifying or dropping any existing table or record.
   - **Manual SQLite CLI (Optional):**
     ```bash
     sqlite3 server/data/magizh.sqlite < migrations/002_wallet_checkout_and_commissions.sql
     ```

4. **Rebuild Frontend Bundle & Restart Server:**
   ```bash
   npm run build
   node server/server.js
   ```

5. **Run Verification Suites on Staging:**
   ```bash
   node server/tests/full_audit_20_tests.mjs
   node server/tests/integration_18_tests.mjs
   ```

---

## 4. Rollback Instructions

If you ever need to revert this patch cleanly:

1. Stop the Node server (`pm2 stop ...` or terminate `node server/server.js`).
2. Restore the 12 modified source files from your pre-patch Git commit or backup archive, and optionally remove the 4 newly added files (`migrations/002_wallet_checkout_and_commissions.sql`, `server/mg/services/mgCommissionService.js`, `server/tests/full_audit_20_tests.mjs`, `INSTALLATION_AND_ROLLBACK_GUIDE.md`).
3. **Database Rollback (Additive-Safe):**
   - Migration 002 is strictly additive (4 new tables only; zero alterations to existing tables).
   - Either restore `server/data/magizh.sqlite.backup_*`, OR drop only the 4 new tables without touching any existing Shopping or MG data:
     ```sql
     DROP TABLE IF EXISTS mg_checkout_wallet_debits;
     DROP TABLE IF EXISTS mg_upline_commission_ledger;
     DROP TABLE IF EXISTS mg_commission_config_audit;
     DROP TABLE IF EXISTS mg_commission_config;
     ```
4. Rebuild (`npm run build`) and restart `node server/server.js`.
