# MAGIZH SHOPPING + MG MEMBERSHIP – V5
## Seniority, Upgrade Incentive, 5-Level Referral Audit, Mobile Scroll Fix & Staging Reset Preview

> [!CAUTION]
> **SAFETY GATE ACTIVE — NO STAGING RESET EXECUTED & PRODUCTION UNTOUCHED:**
> 1. **Production (`magizhgroup.in`)** and the reference Port `3002` environment (`MAGIZH_SHOPPING_UNIFIED_APP`) were **NOT touched or deployed**.
> 2. **Staging Data Reset has NOT been executed yet.** A verified timestamped backup has been created (`PRAGMA integrity_check: ok`), and the exact table-by-table **Reset Preview** is presented in **Section 6** below.
> 3. **Awaiting your explicit approval** to execute the Staging data reset and create the **ONE fresh test Member ID (`MGxxxxx`)**.

---

## 1. Seniority & Upgrade Incentive Bug Root-Cause Report (Part 1)

A full backend and SQLite read-only audit of `server/mg/services/mgMultiPlanService.js`, `server/mg/services/mgSeniorityQueueService.js`, `server/mg/services/mgCommissionService.js`, `server/mg/mgApi.js`, and `server/data/magizh.sqlite` uncovered **5 exact root causes** explaining why Seniority member names/order appeared right while payments/incentives were NOT credited properly:

1. **Root Cause 1 — Zero Wallet Credit & Zero Immutable Ledger Entry on Slot Opening (`mgMultiPlanService.js`):**
   - In Staging DB (`magizh.sqlite`), `mg_plan_slot_records` contained **22 opened slots totaling ₹26,900** (`Growth`: 4 slots = `₹7,200`, `Premium`: 1 slot = `₹2,700`, `Starter`: 17 slots = `₹17,000`), yet `mg_unified_wallet_transactions` contained **0 (`ZERO`) `SENIORITY_SLOT_INCENTIVE` wallet credits**!
   - `evaluatePlanSlotOpenings()` inserted a row into `mg_plan_slot_records` (with a silent `catch (_) {}`) and updated `active_slots_earned`, but **never credited `mg_unified_wallets.withdrawal_cash_balance`**, **never wrote an immutable transaction to `mg_unified_wallet_transactions`**, **never recorded an idempotency key in `mg_plan_financial_idempotency`**, and **never linked the triggering upgrade member**.
2. **Root Cause 2 — Unordered / Unverified Senior Head Selection (`mgMultiPlanService.js`):**
   - `getOrPromoteHead()` queried `WHERE is_active_head = 1 AND queue_status = 'ACTIVE' LIMIT 1` **without `ORDER BY seniority_number ASC`** and **without joining `mg_member_plan_enrollments`** to verify `enrollment_status IN ('ACTIVE','GRACE_PERIOD')` or `active_slots_earned < maxSlots`.
   - If a head had already reached `maxSlots` or expired, the loop still marked the incoming upgrade member `counted_in_slot_engine = 1`, silently dropping the qualifying activation without crediting the next eligible senior!
3. **Root Cause 3 — Unified Admin Payout Route Failed on Plan Upgrade Requests (`PL-REQ-*`) (`mgApi.js`):**
   - `POST /api/mg/admin/withdrawals/pay` and `GET /api/mg/admin/withdrawals/:code/review` ONLY queried legacy `mg_incentive_withdrawal_requests` (`INC-REQ-*`), returning `404` for multi-plan `mg_plan_upgrade_requests` (`PL-REQ-*`) for Growth, Premium, and Elite!
   - Furthermore, `mgSeniorityQueueService.checkLevelWithdrawalEligibility()` hardcoded `requiredSlots = 5` instead of reading `max_slots_per_member` (`10` for Level 2 & Level 3), and `recordPlanUpgradePayout()` did not pass `planId` to `distributeLevelUpgradeCommission()` or reconcile wallet debits cleanly.
4. **Root Cause 4 — Five-Level Referral Calculation Ignored Per-Plan Percentages (`mgMultiPlanService.js`):**
   - `distributePlanReferralAttribution()` read legacy flat tier amounts (`₹20/₹30/₹50/₹100`) and wrote hardcoded `commission_rate_percent = 0.0` in `mg_five_level_referral_ledger` instead of computing from the selected plan's eligible amount × Admin-configured 5-level percentages in `mg_plan_five_level_config`.
5. **Root Cause 5 — Fresh DB Plan Seeding Column Mismatches (`mgSchema.js`):**
   - `seedDefaultAdditionalThreePlansIfMissing()` referenced non-existent columns (`joining_amount` on `mg_membership_plan_versions`, `max_total_level_incentive` and `is_active` on `mg_plan_level_configurations`), which failed on fresh database initialization.

### Corrected V5 Seniority & Financial Architecture
- **Additive Migration 007 ([007_v5_seniority_wallet_audit.sql](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/migrations/007_v5_seniority_wallet_audit.sql)):** Introduces immutable `mg_seniority_payout_ledger` (`UNIQUE(idempotency_key)`) plus additive traceability columns (`triggering_queue_id`, `triggering_member_id`, `wallet_credited`, `wallet_tx_ref`) on `mg_plan_slot_records`.
- **Authoritative Seniority Selection:** Strictly selects `ORDER BY q.seniority_number ASC` within `(plan_id, level_number)`, validates `e.enrollment_status IN ('ACTIVE','GRACE_PERIOD')` and `active_slots_earned < maxSlots`, enforces strictly ONE active head per `(plan_id, level_number)`, and never mixes queues between plans.
- **Atomic, Idempotent Slot Credit:** Inside the same DB transaction, locks `SLOT-INC:${planId}:L${lvl}:${enrollmentId}:S${slot}` in `mg_plan_financial_idempotency`, credits `mg_unified_wallets.withdrawal_cash_balance` & `lifetime_earnings` **exactly once**, writes immutable `SENIORITY_SLOT_INCENTIVE` into `mg_unified_wallet_transactions` (tagged with `plan_id`), and writes immutable audit row into `mg_seniority_payout_ledger`.
- **Reconciled Option A / Option B Payouts:** `recordPlanUpgradePayout()` cleanly debits settled `wallet_credited = 1` slot amounts (`LEVEL_UPGRADE_FEE_DEDUCTION` + `BANK_CASH_PAYOUT`, tagged with `plan_id`), routes both `PL-REQ-*` and `INC-REQ-*` cleanly through Admin payouts, advances the upgrading member into `Level + 1` seniority queue (`triggerEventType: 'LEVEL_UPGRADE'`), and prevents double-counting in dashboard summaries.

---

## 2. All 4 Plans × Levels 1–7 Complete Test Matrix — 28 / 28 PASSED (Part 2)

Executed via [v5_seniority_and_referral_audit.mjs](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/tests/v5_seniority_and_referral_audit.mjs) against an isolated temporary SQLite fixture (live Staging DB untouched). Full evidence JSON: [v5_seniority_and_referral_audit_results.json](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/audit_evidence/v5_seniority_and_referral_audit_results.json).

Every row independently verified: **expired member NOT credited (`expiredMemberCredited: false`)**, **idempotent replay produced `0` duplicate credits**, **exact 1 wallet transaction matching `mg_seniority_payout_ledger`**.

| Plan | Level | Upgrade Fee | Trigger Member | Eligible Senior | Slot (Req/Slot) | Incentive | Wallet Credit | Ledger ID | Counter After | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| Starter | L1 | ₹1,100 | `MG10006` | `MG10001` | #1 (5/slot) | ₹1,000 | +₹1,000 (1×) | `#1` | `1/5 (prog 0/5)` | **PASS** |
| Starter | L2 | ₹3,500 | `MG10016` | `MG10001` | #1 (10/slot) | ₹1,000 | +₹1,000 (1×) | `#2` | `1/10 (prog 0/10)` | **PASS** |
| Starter | L3 | ₹7,000 | `MG10026` | `MG10001` | #1 (10/slot) | ₹2,000 | +₹2,000 (1×) | `#3` | `1/10 (prog 0/10)` | **PASS** |
| Starter | L4 | ₹15,000 | `MG10031` | `MG10001` | #1 (5/slot) | ₹6,000 | +₹6,000 (1×) | `#4` | `1/5 (prog 0/5)` | **PASS** |
| Starter | L5 | ₹25,000 | `MG10036` | `MG10001` | #1 (5/slot) | ₹10,000 | +₹10,000 (1×) | `#5` | `1/5 (prog 0/5)` | **PASS** |
| Starter | L6 | ₹40,000 | `MG10041` | `MG10001` | #1 (5/slot) | ₹16,000 | +₹16,000 (1×) | `#6` | `1/5 (prog 0/5)` | **PASS** |
| Starter | L7 | ₹60,000 | `MG10046` | `MG10001` | #1 (5/slot) | ₹24,000 | +₹24,000 (1×) | `#7` | `1/5 (prog 0/5)` | **PASS** |
| Growth Plan | L1 | ₹2,000 | `MG10052` | `MG10047` | #1 (5/slot) | ₹1,800 | +₹1,800 (1×) | `#8` | `1/5 (prog 0/5)` | **PASS** |
| Growth Plan | L2 | ₹6,300 | `MG10062` | `MG10047` | #1 (10/slot) | ₹1,800 | +₹1,800 (1×) | `#9` | `1/10 (prog 0/10)` | **PASS** |
| Growth Plan | L3 | ₹12,600 | `MG10072` | `MG10047` | #1 (10/slot) | ₹3,600 | +₹3,600 (1×) | `#10` | `1/10 (prog 0/10)` | **PASS** |
| Growth Plan | L4 | ₹27,000 | `MG10077` | `MG10047` | #1 (5/slot) | ₹10,800 | +₹10,800 (1×) | `#11` | `1/5 (prog 0/5)` | **PASS** |
| Growth Plan | L5 | ₹45,000 | `MG10082` | `MG10047` | #1 (5/slot) | ₹18,000 | +₹18,000 (1×) | `#12` | `1/5 (prog 0/5)` | **PASS** |
| Growth Plan | L6 | ₹72,000 | `MG10087` | `MG10047` | #1 (5/slot) | ₹28,800 | +₹28,800 (1×) | `#13` | `1/5 (prog 0/5)` | **PASS** |
| Growth Plan | L7 | ₹108,000 | `MG10092` | `MG10047` | #1 (5/slot) | ₹43,200 | +₹43,200 (1×) | `#14` | `1/5 (prog 0/5)` | **PASS** |
| Premium Plan | L1 | ₹3,000 | `MG10098` | `MG10093` | #1 (5/slot) | ₹2,700 | +₹2,700 (1×) | `#15` | `1/5 (prog 0/5)` | **PASS** |
| Premium Plan | L2 | ₹9,500 | `MG10108` | `MG10093` | #1 (10/slot) | ₹2,700 | +₹2,700 (1×) | `#16` | `1/10 (prog 0/10)` | **PASS** |
| Premium Plan | L3 | ₹18,900 | `MG10118` | `MG10093` | #1 (10/slot) | ₹5,400 | +₹5,400 (1×) | `#17` | `1/10 (prog 0/10)` | **PASS** |
| Premium Plan | L4 | ₹40,500 | `MG10123` | `MG10093` | #1 (5/slot) | ₹16,200 | +₹16,200 (1×) | `#18` | `1/5 (prog 0/5)` | **PASS** |
| Premium Plan | L5 | ₹67,500 | `MG10128` | `MG10093` | #1 (5/slot) | ₹27,000 | +₹27,000 (1×) | `#19` | `1/5 (prog 0/5)` | **PASS** |
| Premium Plan | L6 | ₹108,000 | `MG10133` | `MG10093` | #1 (5/slot) | ₹43,200 | +₹43,200 (1×) | `#20` | `1/5 (prog 0/5)` | **PASS** |
| Premium Plan | L7 | ₹162,000 | `MG10138` | `MG10093` | #1 (5/slot) | ₹64,800 | +₹64,800 (1×) | `#21` | `1/5 (prog 0/5)` | **PASS** |
| Elite Plan | L1 | ₹5,000 | `MG10144` | `MG10139` | #1 (5/slot) | ₹4,500 | +₹4,500 (1×) | `#22` | `1/5 (prog 0/5)` | **PASS** |
| Elite Plan | L2 | ₹15,800 | `MG10154` | `MG10139` | #1 (10/slot) | ₹4,500 | +₹4,500 (1×) | `#23` | `1/10 (prog 0/10)` | **PASS** |
| Elite Plan | L3 | ₹31,500 | `MG10164` | `MG10139` | #1 (10/slot) | ₹9,000 | +₹9,000 (1×) | `#24` | `1/10 (prog 0/10)` | **PASS** |
| Elite Plan | L4 | ₹67,500 | `MG10169` | `MG10139` | #1 (5/slot) | ₹27,000 | +₹27,000 (1×) | `#25` | `1/5 (prog 0/5)` | **PASS** |
| Elite Plan | L5 | ₹112,500 | `MG10174` | `MG10139` | #1 (5/slot) | ₹45,000 | +₹45,000 (1×) | `#26` | `1/5 (prog 0/5)` | **PASS** |
| Elite Plan | L6 | ₹180,000 | `MG10179` | `MG10139` | #1 (5/slot) | ₹72,000 | +₹72,000 (1×) | `#27` | `1/5 (prog 0/5)` | **PASS** |
| Elite Plan | L7 | ₹270,000 | `MG10184` | `MG10139` | #1 (5/slot) | ₹108,000 | +₹108,000 (1×) | `#28` | `1/5 (prog 0/5)` | **PASS** |

- **5-Slot Head Rotation & Option A Upgrade Reconciliation (`V5-ROTATION-UPG` — PASS):** Completed 5/5 slots on Growth Level 1 for `MG10047` → `queue_status = COMPLETED`, `is_active_head = 0`, promoted next eligible Senior `MG10049` to Active Head; Option A (`₹9,000` total = `₹6,300` Level 2 upgrade + `₹2,700` cash payout) reconciled exact `₹9,000` wallet debit (`₹115,200 → ₹106,200`), and duplicate payout replay returned `duplicatePrevented: true` with `₹0` extra debit.

---

## 3. Five-Level Referral Percentage Results Across All Four Plans (Part 3)

Tested on a verified 5-level upline chain (`MG10205 [L5] → MG10206 [L4] → MG10207 [L3] → MG10208 [L2] → MG10209 [L1] → Buyer`):

| Plan | Eligible Base | Configured L1–L5 Rates | Calculated Amounts (L1 / L2 / L3 / L4 / L5) | Mode / Wallet Action | Level 5 Status |
|---|---|---|---|---|---|
| **Starter** | ₹1,000 | `2% / 3% / 5% / 10% / 0%` | `₹20 / ₹30 / ₹50 / ₹100 / ₹0` | Staging Active (`CREDITED`, L1 +₹20) | `0% / DISABLED (SKIPPED_ZERO_RATE)` |
| **Growth Plan** | ₹2,000 | `1% / 2% / 3% / 4% / 0%` | `₹20 / ₹40 / ₹60 / ₹80 / ₹0` | Staging Active (`CREDITED`, L1 +₹20) | `0% / DISABLED (SKIPPED_ZERO_RATE)` |
| **Premium Plan** | ₹3,000 | `2% / 3% / 5% / 10% / 0%` | `₹60 / ₹90 / ₹150 / ₹300 / ₹0` | Staging Active (`CREDITED`, L1 +₹60) | `0% / DISABLED (SKIPPED_ZERO_RATE)` |
| **Elite Plan** | ₹5,000 | `1% / 2% / 3% / 4% / 0%` | `₹50 / ₹100 / ₹150 / ₹200 / ₹0` | **Compliance Hold** (`TRACKED`, Wallet = ₹0) | `0% / DISABLED (SKIPPED_ZERO_RATE)` |

> [!NOTE]
> **Compliance Boundary Enforced:** Level 5 strictly defaults to `0%` and `DISABLED` across all four plans. Plans with `payout_enabled = 0` (such as Elite) accurately compute and log the percentage calculation in `mg_five_level_referral_ledger` (`status = TRACKED`) while releasing **₹0** to wallets until legal/compliance review is explicitly approved.

---

## 4. Mobile Membership Page Scroll Correction & Screenshots (Part 4)

Anchored `#mg-membership-plans-heading`, `#mg-plan-detail-heading`, `#mg-plan-payment-heading`, `#mg-plan-upgrade-section`, and `#mg-level-tracking-heading` with responsive sticky-header offset (`76px` on mobile `< 1024px`) while keeping Desktop (`1366px`) completely unchanged:

| Viewport | Opening `/membership` (`#mg-membership-plans-heading`) | Opening Growth Plan (`#mg-plan-detail-heading`) | Opening Upgrade / Level Tracking (`#mg-plan-upgrade-section`) | Horizontal Overflow |
|---|---|---|---|---|
| **360×800** | `scrollY: 498px`, `rect.top: 76px` | `scrollY: 498px`, `rect.top: 76px` | `scrollY: 1072px`, `rect.top: 75.5px` | **0px** |
| **375×812** | `scrollY: 498px`, `rect.top: 76px` | `scrollY: 498px`, `rect.top: 76px` | `scrollY: 1056px`, `rect.top: 75.5px` | **0px** |
| **390×844** | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 1037px`, `rect.top: 75.5px` | **0px** |
| **414×896** | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 1037px`, `rect.top: 75.5px` | **0px** |
| **430×932** | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 495px`, `rect.top: 76px` | `scrollY: 1037px`, `rect.top: 75.5px` | **0px** |
| **1366×900 (Desktop)** | `scrollY: 0px` (Unchanged 4-column grid) | Clean top focus | Clean section focus | **0px** |

````carousel
![Mobile 360px — Opens Directly at Select a Membership Plan Heading](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_mobile_360_plans_scroll.png)
<!-- slide -->
![Mobile 360px — Opens Directly at Selected Growth Plan Heading](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_mobile_360_growth_scroll.png)
<!-- slide -->
![Mobile 360px — Opens Directly at Upgrade & Level Tracking Section](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_mobile_360_upgrade_scroll.png)
<!-- slide -->
![Mobile 390px — Opens Directly at Select a Membership Plan Heading](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_mobile_390_plans_scroll.png)
<!-- slide -->
![Mobile 430px — Opens Directly at Select a Membership Plan Heading](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_mobile_430_plans_scroll.png)
<!-- slide -->
![Desktop 1366px — Layout Unchanged (scrollY=0, 4-Column Grid)](/C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/screenshots/v5_desktop_1366_plans.png)
````

---

## 5. Verified Timestamped Staging Backup (Part 5.2)

- **Target Environment:** `MAGIZH_SHOPPING_MULTI_PLAN_STAGING` (Isolated Staging, Port `3003` ONLY)
- **Source Database File:** `C:\Users\SARAVANA STUDIO\.gemini\antigravity\scratch\MAGIZH_SHOPPING_MULTI_PLAN_STAGING\server\data\magizh.sqlite`
- **Timestamped Backup File:** [magizh.sqlite.pre_v5_reset_backup_2026-12-07T16-16-40.sqlite](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/data/backups/magizh.sqlite.pre_v5_reset_backup_2026-12-07T16-16-40.sqlite)
- **Schema Snapshot File:** [magizh.schema.pre_v5_reset_2026-12-07T16-16-40.sql](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/data/backups/magizh.schema.pre_v5_reset_2026-12-07T16-16-40.sql)
- **Verified File Size:** `3,006,464` bytes (100% byte-for-byte match with live Staging DB)
- **Verified SHA-256:** `5E8DEAD09C0CBD2CF44702063AC32C499773E2CF78BD8E75144E9CF8F2801B43`
- **SQLite Integrity Verification (`PRAGMA integrity_check`):** **`ok`** (opened and read all 68 tables cleanly)
- **Rollback Procedure:** If ever needed, stop Staging server (`port 3003`), copy `magizh.sqlite.pre_v5_reset_backup_2026-12-07T16-16-40.sqlite` back to `server/data/magizh.sqlite`, verify SHA-256 matches `5E8DEAD0...`, and restart.

---

## 6. STAGING DATA INVENTORY & EXACT RESET PREVIEW (Part 5.1 & 5.3 — NOT EXECUTED YET)

> [!IMPORTANT]
> **Approval Required:** Review the exact Staging deletion & retention counts below. **Zero rows have been deleted yet.** Reply to approve this reset preview (and confirm whether `MG00000` root sponsor should be removed so strictly 1 fresh `MGxxxxx` test member exists, or kept as Admin's root sponsor).

Full JSON inventory: [v5_staging_inventory_and_reset_preview.json](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/brain/f61d9fdf-6154-4644-a9e7-2e448bb15a69/V5_AUDIT_AND_RESET_PREVIEW_BUNDLE/audit_evidence/v5_staging_inventory_and_reset_preview.json).

### A. Proposed Staging Test Data to DELETE (Dependency-Safe Transaction — Zero `DROP TABLE`)

| Category | Table Name | Current Rows | Proposed to Delete | Retained |
|---|---|---:|---:|---:|
| **Test Registrations** | `users` *(retains `user-admin-1` & seed `user-partner-1`)* | 230 | **228** | 2 |
| **Test Members** | `mg_members` | 162 | **162** | 0 |
| **Test Plan Enrollments** | `mg_member_plan_enrollments` | 183 | **183** | 0 |
| **Test Payment Submissions** | `mg_membership_applications` / `membership_applications` | 83 / 7 | **90** | 0 |
| **Test Upgrades & Withdrawals** | `mg_plan_upgrade_requests` / `mg_incentive_withdrawal_requests` / `withdrawal_requests` | 0 / 8 / 2 | **10** | 0 |
| **Test Seniority Queues** | `mg_plan_seniority_queues` / `mg_member_seniority_queue` | 126 / 89 | **215** | 0 |
| **Test Slot & Payout Ledgers** | `mg_plan_slot_records` / `mg_seniority_slot_ledger` / `mg_seniority_payout_ledger` | 22 / 17 / 0 | **39** | 0 |
| **Test Referral Transactions** | `mg_four_tier_referral_ledger` / `mg_five_level_referral_ledger` / `mg_plan_referral_attributions` / `mg_upline_commission_ledger` | 199 / 21 / 37 / 15 | **272** | 0 |
| **Test Wallets & Wallet Txns** | `mg_unified_wallets` / `mg_unified_wallet_transactions` / `mg_checkout_wallet_debits` / `mg_plan_financial_idempotency` | 162 / 519 / 6 / 175 | **862** | 0 |
| **Test Legacy Wallets & Coin Cache** | `coin_accounts` / `coin_ledger` / `coin_notifications` / `manual_coin_requests` / `reward_coin_wallets` / `shopping_cash_wallets` / `withdrawal_cash_wallets` / `unified_wallet_transactions` | 229 / 102 / 66 / 20 / 208 / 208 / 208 / 40 | **1,081** | 0 |
| **Test Orders & Partner Bills** | `orders` / `partner_bills` / `partner_local_transactions` / `mg_retail_sales_profit_ledger` | 43 / 42 / 14 / 1 | **100** | 0 |
| **Test Bank, Expiry & Tokens** | `mg_member_bank_accounts` / `mg_member_bank_audit_history` / `mg_plan_expiry_records` / `mg_email_verification_tokens` / `password_resets` | 18 / 24 / 47 / 65 / 1 | **155** | 0 |
| **Test Email & Audit Logs** | `mg_email_delivery_logs` / `audit_logs` / `admin_configuration_audit` / `mg_admin_configuration_audit` / `mg_commission_config_audit` | 519 / 621 / 5 / 18 / 14 | **1,177** | 0 |
| **Dummy Inactive `VTEST` Plans** | `mg_membership_plans` (3) / `mg_plan_level_configurations` (21) / `mg_plan_five_level_config` (3) / `mg_membership_plan_versions` (6) | 7 / 49 / 7 / 10 | **33** | 40 |
| **TOTAL PROPOSED TO DELETE** | *(Zero production rows affected)* | — | **4,607** | — |

### B. Configuration & System Data Strictly RETAINED (100% Preserved)

| Retained Asset | Exact Tables & Details | Rows Retained |
|---|---|---:|
| **Admin & Seed Staff Accounts** | `users`: `user-admin-1` (`admin@magizh.in`, role `admin`) & `user-partner-1` (`kovaiorganics@magizh.in`, role `partner`) | **2** |
| **4 Official Membership Plans** | `mg_membership_plans`: `Starter (₹1,100)`, `Growth Plan (₹2,000)`, `Premium Plan (₹3,000)`, `Elite Plan (₹5,000)` + 4 versions | **8** |
| **All L1–L7 Plan Level & Slot Rules** | `mg_plan_level_configurations` (4 plans × 7 levels = 28) + `mg_membership_levels` (8) + `membership_levels` (8) | **44** |
| **5-Level Referral & Commission Config** | `mg_plan_five_level_config` (4 plans, L5=0%/OFF) + `mg_five_level_referral_config` (1) + `mg_commission_config` (2) | **7** |
| **Bank Details & Payment QR Config** | `mg_admin_payment_config` (SBI Primary `41234567890` / `SBIN0001234` + HDFC Secondary `50200012345678`) + `membership_payment_config` (1) | **2** |
| **SMTP & Email Settings** | `mg_email_settings` (`no-reply@magizhgroup.in`, `admin@magizh.in`, notifications enabled) | **1** |
| **Store Catalog & System Settings** | `store_settings` (3), `products` (26), `product_images` (15), `categories` (7), `coupons` (3), `promotional_banners` (19), `partner_shops` (28) | **101** |
| **TOTAL RETAINED** | Complete schema (69 tables) + all Admin, Plan, Referral, Bank/QR, SMTP & Store settings | **165** |

---

## 7. Modified Files List (V5 Staging Code Corrections)

1. [007_v5_seniority_wallet_audit.sql](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/migrations/007_v5_seniority_wallet_audit.sql) *(NEW)* — Immutable `mg_seniority_payout_ledger` table + indexes.
2. [007_v5_seniority_wallet_audit_rollback.sql](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/migrations/007_v5_seniority_wallet_audit_rollback.sql) *(NEW)* — Safe non-destructive rollback for Migration 007.
3. [mgSchema.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/mg/mgSchema.js) — Runs Migration 007, adds slot traceability columns, and fixes fresh-DB column names in `seedDefaultAdditionalThreePlansIfMissing()`.
4. [db.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/db.js) — Supports `MAGIZH_TEST_DB_FILE` env override for 100% isolated test runs without touching Staging/Prod DB.
5. [mgMultiPlanService.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/mg/services/mgMultiPlanService.js) — Fixes Seniority head selection, atomic idempotent slot wallet credit + immutable ledger, Option A/B wallet reconciliation, and 5-level referral percentage calculation across all 4 plans.
6. [mgCommissionService.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/mg/services/mgCommissionService.js) — Tags `LEVEL_UPGRADE_COMMISSION` wallet transactions with `plan_id`.
7. [mgSeniorityQueueService.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/mg/services/mgSeniorityQueueService.js) — Uses configured `max_slots_per_member` instead of hardcoded `5` in `checkLevelWithdrawalEligibility()`.
8. [mgApi.js](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/mg/mgApi.js) — Routes `PL-REQ-*` plan upgrade payouts cleanly through Admin withdraw review/pay endpoints and adds `GET /api/mg/admin/seniority-payout-ledger`.
9. [App.tsx](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/src/App.tsx) — Prevents mobile `window.scrollTo(0, 0)` override when opening Membership Plans.
10. [MgMultiPlanHub.tsx](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/src/components/mg/MgMultiPlanHub.tsx) — Adds section anchors (`#mg-membership-plans-heading`, `#mg-plan-detail-heading`, `#mg-plan-payment-heading`, `#mg-plan-upgrade-section`) and mobile scroll positioning.
11. [MgLevelTracking.tsx](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/src/components/mg/MgLevelTracking.tsx) — Adds `#mg-level-tracking-heading` anchor and mobile scroll positioning.
12. [v5_seniority_and_referral_audit.mjs](file:///C:/Users/SARAVANA%20STUDIO/.gemini/antigravity/scratch/MAGIZH_SHOPPING_MULTI_PLAN_STAGING/server/tests/v5_seniority_and_referral_audit.mjs) *(NEW)* — Isolated 28-cell (4 Plans × L1–L7) + 5-Level Referral + Migration 007 automated verification suite.
