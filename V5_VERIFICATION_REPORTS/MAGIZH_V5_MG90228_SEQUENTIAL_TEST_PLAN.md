# MAGIZH SHOPPING + MG MEMBERSHIP (V5 STAGING)
## Sequential Test Plan & Testing Sequence — Starting with `MG90228`

> [!IMPORTANT]
> **STRICT EXECUTION FREEZE ACTIVE (PLANNING ONLY)**
> - **Database Modifications:** `0` (Zero records altered, zero tables touched)
> - **Business Logic Modifications:** `0` (Zero code changes)
> - **Additional Test Members Created:** `0` (Only `MG90228` exists as test member; `MG00000` remains protected System Root Sponsor)
> - **Production (`magizhgroup.in`) & Port `3002`:** `100% Untouched`
> - **Target Environment:** Staging ONLY (`MAGIZH_SHOPPING_MULTI_PLAN_STAGING` — `http://localhost:3003/`)

---

## 1. Current Verified Staging Baseline (Stage 0 — Read-Only Snapshot)

Before running any test, the live Staging SQLite database (`server/data/magizh.sqlite` on Port `3003`) has been verified read-only in its exact clean post-reset state:

### 1.1 Active Member & Wallet Baseline
| Member ID | Role | Status | Shopping Cash | MG Coins | Withdrawal / Income Wallet | Lifetime Earnings |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: |
| `MG00000` | Protected System Root Sponsor (hidden from customer list, blocked from test commissions) | `ACTIVE` | ₹0 | 0 | ₹0 | ₹0 |
| **`MG90228`** | **Sole Clean Staging Test Member (`Staging Test Member 01`)** | `REGISTERED` | **₹0** | **0** | **₹0** | **₹0** |

### 1.2 Baseline Row Counts Across Audited Financial & Queue Tables
| SQLite Table | Current Baseline Rows | Purpose in Before/After Audit |
| :--- | ---: | :--- |
| `mg_members` | `2` (`MG00000` + `MG90228`) | Member accounts & sponsor hierarchy |
| `mg_unified_wallets` | `2` (`₹0` / `0` / `₹0`) | Real-time 3-wallet balances |
| `mg_member_plan_enrollments` | `0` | Per-plan independent enrollments (`STARTER`, `GROWTH`, `PREMIUM`, `ELITE`) |
| `mg_plan_seniority_queues` | `0` | Per-plan, per-level independent Seniority Queue (`seniority_number`, `is_active_head`) |
| `mg_plan_slot_records` | `0` | Per-slot opening, progress (`0/5`..`5/5`), and incentive records |
| `mg_seniority_payout_ledger` | `0` | Immutable Seniority Payout Audit Ledger (Migration 007) |
| `mg_five_level_referral_ledger` | `0` | Immutable 5-Level Referral Percentage Ledger (`L1–L5`) |
| `mg_plan_referral_attributions` | `0` | Plan-wise referral attribution records |
| `mg_unified_wallet_transactions` | `0` | Immutable wallet credit/debit ledger entries |
| `mg_plan_financial_idempotency` | `0` | Idempotency guard keys preventing duplicate credits |
| `mg_plan_upgrade_requests` | `0` | Option A (`Upgrade + Cash`) / Option B payout & upgrade requests |
| `mg_incentive_withdrawal_requests` | `0` | Payout/withdrawal tracking records |

---

## 2. Live Staging Configuration Reference (Expected Mathematical Values)

Every test assertion in this sequence will be checked strictly against the live Admin-configured rules currently saved in Staging DB (`mg_membership_plans`, `mg_plan_level_configurations`, `mg_plan_five_level_config`):

### 2.1 Four Independent Membership Plans
| Plan ID | Plan Name | Joining Fee | Validity (+Grace) | Activation Shopping Cash | Activation MG Coins | Referral Base | L1 Req. Count / Max Slots | L1 Incentive / Slot (Total L1) | 5-Level Payout Status |
| :--- | :--- | ---: | :--- | ---: | ---: | ---: | :---: | ---: | :--- |
| `PLAN_STARTER_1100` | **Starter** | ₹1,100 | Lifetime | ₹1,000 | 1,000 | ₹1,000 | `5` / `5` | ₹1,000 (₹5,000) | `ENABLED` (`payout_enabled = 1`) |
| `PLAN_GROWTH_2000` | **Growth Plan** | ₹2,000 | 1 Year (+15d) | ₹500 | 500 | ₹2,000 | `5` / `5` | ₹1,800 (₹9,000) | `ENABLED` (`payout_enabled = 1`) |
| `PLAN_PREMIUM_3000` | **Premium Plan** | ₹3,000 | 6 Months (+15d) | ₹0 | 1,000 | ₹3,000 | `5` / `5` | ₹2,700 (₹13,500) | `ENABLED` (`payout_enabled = 1`) |
| `PLAN_ELITE_5000` | **Elite Plan** | ₹5,000 | Custom 45d (+15d) | ₹0 | 0 | ₹5,000 | `5` / `5` | ₹4,500 (₹22,500) | `COMPLIANCE HOLD` (`payout_enabled = 0` → `TRACKED`, ₹0 wallet credit) |

### 2.2 Admin-Configured 5-Level Referral Percentages (`mg_plan_five_level_config`)
Current live rates across all 4 plans: **`L1 = 2%`**, **`L2 = 3%`**, **`L3 = 5%`**, **`L4 = 10%`**, **`L5 = 0% (DISABLED)`**, Max Cap = `30%`.

| Plan | Base Amount | L1 (`2%`) | L2 (`3%`) | L3 (`5%`) | L4 (`10%`) | L5 (`0% / OFF`) | Ledger Status & Wallet Credit |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Starter** | ₹1,000 | **₹20** | **₹30** | **₹50** | **₹100** | ₹0 (`SKIPPED_ZERO_RATE`) | `CREDITED` → Immediate Income Wallet credit |
| **Growth Plan** | ₹2,000 | **₹40** | **₹60** | **₹100** | **₹200** | ₹0 (`SKIPPED_ZERO_RATE`) | `CREDITED` → Immediate Income Wallet credit |
| **Premium Plan** | ₹3,000 | **₹60** | **₹90** | **₹150** | **₹300** | ₹0 (`SKIPPED_ZERO_RATE`) | `CREDITED` → Immediate Income Wallet credit |
| **Elite Plan** | ₹5,000 | **₹100** | **₹150** | **₹250** | **₹500** | ₹0 (`SKIPPED_ZERO_RATE`) | `TRACKED` (Compliance Hold → ₹0 wallet release) |

---

## 3. Master Testing Sequence (Gated Approval Flow)

```mermaid
flowchart TD
    S0["Stage 0: Baseline Snapshot (MG90228 Only - Read-Only)"] --> G1{"User Approval #1: Run Stage 1 (MG90228 Only)?"}
    G1 -->|Approved| S1["Stage 1: 4-Plan Independent Activation, Seniority #1 Queue & Replay Idempotency (MG90228 ONLY - 0 Extra Members)"]
    S1 --> G2{"User Approval #2: Create 5 Controlled Members (T1-T5)?"}
    G2 -->|Approved| S2["Stage 2: 5-Level Referral Chain (All 4 Plans) + Slot #1 Seniority Incentive Credit to MG90228 + Replay Guard"]
    S2 --> G3{"User Approval #3: Stage 3 Upgrade Scope (Option 3A or 3B)?"}
    G3 -->|Approved| S3["Stage 3: 5-Slot Completion, Seniority Rotation (#1 -> #2), Option A Upgrade (L1 -> L2) & L2 Senior Incentive Credit"]
    S3 --> S4["Stage 4: Per-Plan Isolation UI/API Audit, Wallet Reconciliation (0.00 Variance) & Final Evidence Pack"]
```

---

## 4. Detailed Stage-by-Stage Test Plan

### STAGE 1 — Four-Plan Independent Activation, Seniority `#1` Placement & Duplicate Guard (`MG90228` ONLY)
- **Additional Test Members Required:** **`0` (Strictly `MG90228` alone)**
- **Pillars Verified:** `#1` (4-Plan Independent Activation), `#2` (Per-Plan Seniority Queue), `#5` (No Duplicate Credit), `#6` (Per-Plan Isolation), `#7` (Before/After DB & Ledger Report)

| Step | Action on `MG90228` (Staging Port `3003`) | Expected Database, Queue, Wallet & Ledger Result | Idempotency & Isolation Check |
| :--- | :--- | :--- | :--- |
| **1A** | **Starter Plan (`₹1,100`)** Enrollment → UTR Submit → Admin Approve | • `mg_member_plan_enrollments`: `1` row (`PLAN_STARTER_1100`, `ACTIVE`, Level `1`)<br>• `mg_plan_seniority_queues`: `seniority_number = 1`, `is_active_head = 1`, `queue_status = ACTIVE_HEAD`, `active_slots_earned = 0/5`<br>• `mg_unified_wallets`: Shopping Cash **`+₹1,000`**, MG Coins **`+1,000`**, Income `₹0`<br>• `mg_unified_wallet_transactions`: Exact 2 activation credit rows (`plan_id = PLAN_STARTER_1100`) | • **Replay same Admin Approval API:** Must return `duplicatePrevented: true`; Shopping Cash stays `₹1,000`, MG Coins stays `1,000`, `0` extra ledger rows.<br>• **Isolation:** Growth, Premium, Elite remain `AVAILABLE` (`0` enrollments, `0` queue rows).<br>• **Root Protection:** `MG00000` wallet stays `₹0`. |
| **1B** | **Growth Plan (`₹2,000`)** Enrollment → UTR Submit → Admin Approve | • `mg_member_plan_enrollments`: Total `2` rows (`PLAN_GROWTH_2000` = `ACTIVE`, 1-Year expiry + 15d grace)<br>• `mg_plan_seniority_queues`: Separate row (`PLAN_GROWTH_2000`, Level `1`, **`seniority_number = 1`**, `is_active_head = 1`)<br>• `mg_unified_wallets`: Shopping Cash **`+₹500`** (Cumulative `₹1,500`), MG Coins **`+500`** (Cumulative `1,500`), Income `₹0`<br>• `mg_unified_wallet_transactions`: Exact 2 new rows tagged `PLAN_GROWTH_2000` | • **Replay same Growth Approval:** `duplicatePrevented: true`, `₹0` extra credit.<br>• **Isolation:** Starter queue & Starter level tracking untouched; Premium & Elite still `AVAILABLE`. |
| **1C** | **Premium Plan (`₹3,000`)** Enrollment → UTR Submit → Admin Approve | • `mg_member_plan_enrollments`: Total `3` rows (`PLAN_PREMIUM_3000` = `ACTIVE`, 6-Month expiry + 15d grace)<br>• `mg_plan_seniority_queues`: Separate row (`PLAN_PREMIUM_3000`, Level `1`, **`seniority_number = 1`**, `is_active_head = 1`)<br>• `mg_unified_wallets`: Shopping Cash `+₹0` (Stays `₹1,500`), MG Coins **`+1,000`** (Cumulative `2,500`), Income `₹0`<br>• `mg_unified_wallet_transactions`: Exact 1 new MG Coin row tagged `PLAN_PREMIUM_3000` | • **Replay same Premium Approval:** `duplicatePrevented: true`, `0` extra coins.<br>• **Isolation:** Starter & Growth queues untouched; Elite still `AVAILABLE`. |
| **1D** | **Elite Plan (`₹5,000`)** Enrollment → UTR Submit → Admin Approve | • `mg_member_plan_enrollments`: Total `4` rows (`PLAN_ELITE_5000` = `ACTIVE`, 45-Day expiry + 15d grace)<br>• `mg_plan_seniority_queues`: Separate row (`PLAN_ELITE_5000`, Level `1`, **`seniority_number = 1`**, `is_active_head = 1`)<br>• `mg_unified_wallets`: Shopping Cash `+₹0` (`₹1,500`), MG Coins `+0` (`2,500`), Income `₹0` | • **Replay same Elite Approval:** `duplicatePrevented: true`.<br>• **Per-Plan Isolation Audit:** Query Customer Plan Hub & Admin Seniority API for all 4 plans separately — each returns ONLY its own enrollment, Seniority `#1`, Level 1–7 matrix, and payment record. |

> **Stage 1 Deliverable:** Complete Before/After DB table snapshot + Wallet Ledger table + Idempotency Key table for Steps `1A → 1D`. **Execution pauses here until you review Stage 1 results and grant approval for Stage 2.**

---

### STAGE 2 — 5-Level Referral Percentage Audit (All 4 Plans) & L1 Slot `#1` Seniority Incentive Credit to `MG90228`
- **Additional Test Members Required (ONLY AFTER YOUR EXPLICIT APPROVAL):** **`5` controlled Staging test members (`T1`, `T2`, `T3`, `T4`, `T5`)**
- **Why Exactly `5` Controlled Members?**
  1. Forming a single linear **5-Level Referral Chain** under `MG90228`:
     `MG90228` → `T1` (L1) → `T2` (L2) → `T3` (L3) → `T4` (L4) → `T5` (L5)
     When **`T5`** activates each plan, `T4` is Level 1 (`2%`), `T3` is Level 2 (`3%`), `T2` is Level 3 (`5%`), `T1` is Level 4 (`10%`), and **`MG90228` is Level 5 (`0% / DISABLED`)** — proving all 5 tiers in ONE activation!
     And when **`T4`** activates each plan, **`MG90228` is Level 4 (`10%`)**, **`T1` is Level 3 (`5%`)**, **`T2` is Level 2 (`3%`)**, **`T3` is Level 1 (`2%`)** — proving `MG90228` directly earns L1, L2, L3, L4 across `T1`, `T2`, `T3`, `T4` AND earns `₹0` at L5 on `T5`!
  2. Simultaneously, Level 1 requires **`5` qualifying activations** (`required_qualifying_count = 5`) to open **Slot `#1`** for the existing Senior Head (`MG90228`, `#1`). Therefore, activating `T1`, `T2`, `T3`, `T4`, `T5` on a plan triggers **BOTH** the full 5-Level Referral Percentage test **AND** the exact **L1 Slot `#1` Seniority Incentive Credit to `MG90228`** with the minimum possible number of test members!

| Step | Plan Tested Sequentially (`T1 → T5`) | Expected 5-Level Referral Outcome (on `T5` activation) | Expected Seniority Queue & Slot `#1` Credit to `MG90228` |
| :--- | :--- | :--- | :--- |
| **2A** | **Starter (`₹1,100`)** — Activate `T1`, `T2`, `T3`, `T4`, `T5` one by one | • `T4` (L1 `2%` of `₹1,000`): **`+₹20`** (`CREDITED`)<br>• `T3` (L2 `3%`): **`+₹30`** (`CREDITED`)<br>• `T2` (L3 `5%`): **`+₹50`** (`CREDITED`)<br>• `T1` (L4 `10%`): **`+₹100`** (`CREDITED`)<br>• `MG90228` (L5 `0%` OFF): **`₹0`** (`SKIPPED_ZERO_RATE`)<br>• `MG00000`: **`₹0`** | • Queue positions `#2..#6` assigned strictly in `PLAN_STARTER_1100` L1.<br>• On `T5` (5th qualifying activation): **Slot `#1` opens for `MG90228`** → **`+₹1,000`** credited to `MG90228` Income Wallet + `1` row in `mg_seniority_payout_ledger` + `1` row in `mg_unified_wallet_transactions` + `active_slots_earned = 1/5`.<br>• **Replay `T5` approval:** `0` duplicate referral credit, `0` duplicate slot credit! |
| **2B** | **Growth Plan (`₹2,000`)** — Activate `T1 → T5` one by one | • `T4` (`2%` of `₹2,000`): **`+₹40`**<br>• `T3` (`3%`): **`+₹60`**<br>• `T2` (`5%`): **`+₹100`**<br>• `T1` (`10%`): **`+₹200`**<br>• `MG90228` (L5 `0%` OFF): **`₹0`** (`SKIPPED_ZERO_RATE`) | • Separate Growth queue `#2..#6`.<br>• On `T5`: **Slot `#1` opens for `MG90228`** → **`+₹1,800`** credited to `MG90228` Income Wallet + `mg_seniority_payout_ledger` row (`PLAN_GROWTH_2000`, L1, Slot 1).<br>• Starter slots/counters unchanged! |
| **2C** | **Premium Plan (`₹3,000`)** — Activate `T1 → T5` one by one | • `T4` (`2%` of `₹3,000`): **`+₹60`**<br>• `T3` (`3%`): **`+₹90`**<br>• `T2` (`5%`): **`+₹150`**<br>• `T1` (`10%`): **`+₹300`**<br>• `MG90228` (L5 `0%` OFF): **`₹0`** (`SKIPPED_ZERO_RATE`) | • Separate Premium queue `#2..#6`.<br>• On `T5`: **Slot `#1` opens for `MG90228`** → **`+₹2,700`** credited to `MG90228` Income Wallet + `mg_seniority_payout_ledger` row (`PLAN_PREMIUM_3000`, L1, Slot 1). |
| **2D** | **Elite Plan (`₹5,000`)** — Activate `T1 → T5` one by one | • `T4` (`2%` of `₹5,000`): `₹100` **`TRACKED`** (₹0 wallet)<br>• `T3` (`3%`): `₹150` **`TRACKED`** (₹0 wallet)<br>• `T2` (`5%`): `₹250` **`TRACKED`** (₹0 wallet)<br>• `T1` (`10%`): `₹500` **`TRACKED`** (₹0 wallet)<br>• `MG90228` (L5 `0%`): `₹0` **`SKIPPED_ZERO_RATE`**<br>*(Verifies Compliance Hold `payout_enabled = 0` tracks exact % without premature payout!)* | • Separate Elite queue `#2..#6`.<br>• On `T5`: **Slot `#1` opens for `MG90228`** → **`+₹4,500`** credited to `MG90228` Income Wallet + `mg_seniority_payout_ledger` row (`PLAN_ELITE_5000`, L1, Slot 1).<br>• **Optional Admin % Change Check (if approved):** Temporarily test non-default Admin % on 1 plan (or verify formula dynamically) and restore exact original config. |

> **Stage 2 Deliverable:** Plan-by-plan Before/After DB snapshots, 5-Level Referral Ledger rows (`20` rows across 4 plans for `T5` alone + full chain summary), Seniority Payout Ledger (`4` Slot `#1` rows totaling `₹10,000` across the 4 plans), and exact Wallet Reconciliation for `MG90228` and `T1–T5`.

---

### STAGE 3 — Full 5-Slot Completion, Head Rotation, Member Upgrade (`L1 → L2`) & Existing Senior Level 2 Incentive Credit
- **Pillar Verified:** `#3` (When a newer member upgrades, does the existing Senior in the target level receive the exact Level Incentive?), `#5` (Upgrade Payout Idempotency), `#6` (Upgrade History Isolation per Plan)
- **Mathematical Requirement:**
  - Completing all **5 Slots** at Level 1 (`5 slots × 5 qualifying activations = 25` total qualifying activations after `#1`) completes `MG90228` at Level 1, automatically promotes Senior `#2` (`T1`) to Active Head, and unlocks `MG90228`'s **Option A (`Upgrade to Level 2 + Cash Withdrawal`)**.
  - Once `MG90228` upgrades to **Level 2 (`Seniority #1` in L2)**, **10 subsequent L2 upgrades** (`required_qualifying_count = 10` at L2) trigger **Level 2 Slot `#1` Incentive Credit** to `MG90228` (`+₹1,000` Starter / `+₹1,800` Growth / `+₹2,700` Premium / `+₹4,500` Elite).
- **Two Clean Execution Options for Your Choice (Requires Your Approval Before Executing Stage 3):**
  - **Option 3A (Live Staging DB — 1 Selected Plan, e.g., Growth or Starter):** Create the controlled Staging fixture members needed to complete `MG90228`'s 5 slots at L1 → promote `T1` to Head `#2` → execute `MG90228`'s **Option A Upgrade (`L1 → L2`)** via `PL-REQ-*` → verify wallet debit reconciliation (`₹9,000` Growth: `₹6,300` upgrade + `₹2,700` cash, or `₹5,000` Starter: `₹3,500` upgrade + `₹1,500` cash) → execute L2 upgrades to credit `MG90228` as L2 Senior `#1` → verify replay idempotency.
  - **Option 3B (Keep Live Staging Lean with ONLY `MG90228` + `T1–T5`, Run Full L1→L7 Upgrade Stress Matrix on a Cloned Staging DB Snapshot):** Keep live Staging Port `3003` clean with only 6 test accounts (`MG90228` + `T1–T5`), and execute the full **4 Plans × L1→L2 Option A Upgrades + L2–L7 Senior Incentive Matrix** on an exact file-copy clone of live Staging DB (`MAGIZH_TEST_DB_FILE`), producing full Before/After SQLite & Ledger reports without cluttering live Staging with 30+ test accounts.

---

### STAGE 4 — Cross-Plan Isolation, UI Verification & Final Reconciliation Report
- **Checks Executed:**
  1. **Customer Dashboard Isolation (`MG90228`):** Switch across `Starter`, `Growth Plan`, `Premium Plan`, and `Elite Plan` — verify each plan displays **strictly its own** Seniority status (customer-safe), Level Tracking (`L1–L7`), Upgrade History, and Referral Income with zero cross-plan leakage.
  2. **Admin Panel Audit:** Verify Member Management hides `MG00000`, Seniority Queue tab filters cleanly per plan & level, Seniority Payout Ledger (`GET /api/mg/admin/seniority-payout-ledger`) matches wallet balances `100%`, and 5-Level Referral Ledger shows per-plan percentages accurately.
  3. **Zero-Variance Financial Reconciliation:**
     $$\text{Final Wallet Balance} = \sum(\text{Activation Credits}) + \sum(\text{Seniority Payout Ledger}) + \sum(\text{Credited 5-Level Referrals}) - \sum(\text{Approved Upgrade/Cash Debits})$$
     Expected variance across every test member: **`₹0.00`**.

---

## 5. Standard Evidence Format Provided After Every Single Test Step

For **every step (`1A`, `1B`, `1C`, `1D`, `2A–2D`, `3`, `4`)**, the execution report will include:
1. **Before Snapshot** (exact row counts + `MG90228` wallet balances + target queue state before action).
2. **Action & API / Workflow Executed** (exact endpoint/action, transaction reference, UTR/Request ID).
3. **After Snapshot** (exact row counts + deltas + updated `MG90228` wallet balances + updated queue rows).
4. **Immutable Ledger Entries Created** (`mg_unified_wallet_transactions`, `mg_seniority_payout_ledger`, `mg_five_level_referral_ledger`, `mg_plan_financial_idempotency`).
5. **Idempotency Replay Proof** (exact second-call response showing `duplicatePrevented: true` and `₹0` extra credit).
6. **Pass / Fail Verdict** with any anomalies flagged immediately before advancing to the next step.

---

## 6. Decisions Needed From You Before Execution

Please confirm how you would like to proceed:
1. **Stage 1 Approval (`MG90228` ONLY — 0 extra members):** May I start **Stage 1 (`Steps 1A → 1D`)** now on Staging Port `3003`?
2. **Stage 2 Approval (`5` controlled members `T1–T5`):** After Stage 1 passes and you review its report, do you want me to pause for approval before creating `T1–T5`, or pre-approve creating `T1–T5` immediately after Stage 1?
3. **Stage 3 Preference (L1→L2 & L2–L7 Upgrade Incentives):** Do you prefer **Option 3A** (run L1→L2 upgrade fixtures directly on live Staging DB) or **Option 3B** (keep live Staging clean with `MG90228` + `T1–T5`, and run full L1→L7 upgrade fixtures on a cloned Staging DB snapshot)?
