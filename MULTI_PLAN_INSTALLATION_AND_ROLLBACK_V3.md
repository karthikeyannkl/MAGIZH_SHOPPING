# MAGIZH SHOPPING – MG MULTI-PLAN MEMBERSHIP SYSTEM (V3.1 FINAL RELEASE)
## Installation, Migration, Rollback & Release Verification Guide

---

## 1. Overview
This incremental Multi-Plan Membership V3.1 release enhances the existing **MAGIZH SHOPPING + MG MEMBERSHIP Unified Application** without rebuilding or redesigning the approved application, and without altering the original **₹1,100 Starter Membership Plan** or any existing member records, canonical `MGxxxxx` Member IDs, wallets, or orders.

### Key Capabilities & V3.1 Release Corrections Included
1. **MG Multi-Plan Membership Engine (V3)**:
   - Admin Plan Management (`MG Membership → Plan Management`) for unlimited plans (`Growth – ₹2,000`, `Premium – ₹3,000`, `Elite – ₹5,000`, etc.) with independent L1–L7+ level rules.
   - Configurable plan durations (`3_MONTHS`, `6_MONTHS`, `1_YEAR`, `2_YEARS`, `LIFETIME`, `CUSTOM` days) + approved **15-Day Grace Period** expiry/renewal lifecycle (`ACTIVE → GRACE_PERIOD → EXPIRED → RENEWED`).
   - Admin per-plan payout toggles (`referral_payout_enabled`, `activation_shopping_cash`, `activation_mg_coins`) with immutable plan versioning (`mg_membership_plan_versions`) and audit logging (`mg_admin_configuration_audit`).
   - One Shopping login, ONE canonical `MGxxxxx` Member ID, ONE referral link (`/join/MGxxxxx`), multiple simultaneously active plans with strictly isolated Level Tracking, Seniority Queues, Slot Counters, and zero referral commission multiplication.
2. **V3.1 Admin Login React Error #300 Fix & Strict Server-Side Authorization (`src/components/common/AdminAuthGuard.tsx`)**:
   - Fixed conditional React Hook ordering (`useState` called after early `return`) that triggered `Minified React error #300` on Admin login transition.
   - Removed hardcoded password auto-relogin and client-side `localStorage` fallback; Admin session restoration and login are strictly verified server-side via `/api/auth/admin-login` and `/api/auth/verify-admin`.
3. **V3.1 Admin Dashboard Stats HTTP 500 Fix & Real DB Solvency (`server/mg/services/mgSeniorityQueueService.js`, `server/mg/mgApi.js`)**:
   - Fixed SQLite `no such column: net_available_profit` mismatch to use the real `net_retail_profit` column in `mg_retail_sales_profit_ledger`.
   - Removed fabricated zero-sales fallback numbers (`gross = 150000`, `budgetPool = 18000`) — empty ledgers return strictly `0`.
   - Enhanced `/api/mg/admin/dashboard-stats` to return database-verified wallet totals, solvency totals, and per-plan + consolidated Multi-Plan summaries.
4. **V3.1 Obsolete B5 Removal (`src/`, `tailwind.config.js`, `server/api.js`, `server/db.js`, `server/membershipService.js`)**:
   - Removed obsolete `fetch('/api/b5-cloud/status')` (HTTP 404) and `b5CloudStatus` UI state from `AdminPanel.tsx`.
   - Removed obsolete B5 SSO endpoint `/api/auth/mg-session-token`, `b5_member_token` cookie, `generateB5SsoTicket`, `verifyB5SsoTicket`, and `_activateB5MemberProfile`.
   - Renamed Tailwind `b5-*` palette token cleanly to `mgcoin-*` (exact same hex palette) and frontend TypeScript interfaces/fields (`B5Transaction → MgCoinTransaction`, `B5CoinAccount → MgCoinAccount`, `b5RewardPercentage → mgRewardPercentage`, `b5CoinRedemptionPercentage → mgCoinRedemptionPercentage`, `b5Id → mgMemberRefId`) — resulting in **0 B5 references across `src/`, `tailwind.config.js`, `server/api.js`, and `server/mg/`**.

---

## 2. Database Migration & Rollback Scripts
- **Migration 004 (Unchanged from V3):** `migrations/004_mg_multi_plan_membership.sql` (10 additive tables, auto-executed idempotently on server startup by `server/mg/mgSchema.js` with lossless Starter backfill and 0.00 wallet variance).
- **Rollback 004 (Unchanged from V3):** `migrations/004_mg_multi_plan_rollback.sql` (cleanly drops only the 10 additive Multi-Plan tables while preserving all Shopping and Starter tables).

---

## 3. Safe Staging / Production Deployment Steps

> **IMPORTANT:** Always take a full database backup before applying any update. Do NOT deploy to Production without explicit sign-off.

### CRITICAL: Removing Stale Legacy Files If Updating an Existing GitHub Repository
If you are uploading this package into an **existing GitHub repository** from an earlier pre-V2.2 build, ZIP extraction only adds/overwrites files — it does **NOT** delete stale legacy files. Before committing or deploying, ensure obsolete legacy B5 files are deleted from Git:

```bash
# Remove obsolete legacy component replaced by src/components/customer/MgCoinWalletPage.tsx
git rm -f src/components/customer/B5CoinWalletPage.tsx 2>/dev/null || rm -f src/components/customer/B5CoinWalletPage.tsx
git rm -f server/b5CloudApi.js 2>/dev/null || rm -f server/b5CloudApi.js
```

> **Recommended:** For the cleanest deployment, extract `MAGIZH_SHOPPING_MULTI_PLAN_COMPLETE_V3_1.zip` into a **brand-new clean directory / repository** (zero stale legacy files), verify `npm ci && npm run build`, then deploy.

### Hosting / AI-Verse Deployment Settings (`magizhgroup.in`)
- **Runtime:** Node.js 20+
- **Install Command:** `npm ci`
- **Build Command:** `npm run build` *(executes `tsc && vite build`, outputs `dist/`)*
- **Start Command:** `npm start` *(executes `node server/server.js`, binds `0.0.0.0:$PORT`, serves `dist/` at `/` and APIs at `/api/*` + `/api/mg/*`)*
- **Health Check Path:** `/healthz` or `/api/health`
- **Domain Mapping:** Map `magizhgroup.in` and `www.magizhgroup.in` directly to this running Node.js service inside AI-Verse (DNS `A -> 37.187.139.100` and `www CNAME -> magizhgroup.in` are already pointing to AI-Verse Caddy).

```bash
# 1. Backup existing SQLite database
cp server/data/magizh.sqlite server/data/magizh.sqlite.pre_multiplan_backup

# 2. Extract complete source ZIP (or apply correction-only patch ZIP)
unzip -o MAGIZH_SHOPPING_MULTI_PLAN_COMPLETE_V3_1.zip -d .

# 3. Clean old dist, install dependencies from lockfile & build fresh
rm -rf dist
npm ci
npm run build

# 4. Start server (Migration 004 & lossless Starter backfill run automatically & idempotently)
PORT=3003 node server/server.js

# 5. Execute all 51 automated verification tests
TEST_BASE_URL=http://127.0.0.1:3003 node server/tests/multi_plan_22_tests.mjs
TEST_BASE_URL=http://127.0.0.1:3003 node server/tests/final_ui_identity_wallet_22_tests.mjs
TEST_BASE_URL=http://127.0.0.1:3003 node server/tests/admin_release_verification_tests.mjs
```

---

## 4. Safe Rollback Procedure
1. Stop the application server.
2. Restore `server/data/magizh.sqlite.pre_multiplan_backup`, **OR** run `migrations/004_mg_multi_plan_rollback.sql` against `server/data/magizh.sqlite`.
3. Revert modified files from your pre-patch backup/Git commit, run `npm run build`, and restart.
