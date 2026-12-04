# MAGIZH SHOPPING + MG MEMBERSHIP – UNIFIED APPLICATION (V2.0)

One complete, integrated **MAGIZH SHOPPING** application uniting:
1. **MAGIZH SHOPPING (Project A):** Products, Categories, Search, Cart, Checkout, Orders, Payments, Partner Franchise Shops, Customer Accounts, Shopping MG Coin Wallet, and Shopping Administration.
2. **MG MEMBERSHIP (Project B):** Single Sign-On Bridge (`shopping_user_id <-> MGxxxxx`), QR Payment + Direct Screenshot Upload, Admin Approval Verification Modal (Yes/No), Atomic Dual Wallet Credit (`₹1,000 Shopping Cash + 1,000 MG Coins`), 4-Tier Referral Income (`L1: ₹20, L2: ₹30, L3: ₹50, L4: ₹100`), Level 1–7+ Dynamic Rules, Strict Incremental Slot Counting, Separate 3-Wallet Ledgers, Display-Only Total Income Overview, Dual Withdrawal Rules, Admin 7-Submenu Referral Console, Full Member Profile & Dual Bank Details with Masking & Immutable Audit History.

## Unified Navigation
- **Customer User Portal (`/`):**
  - **Shopping** (`/`)
  - **My Orders** (`/orders`)
  - **My Wallet** (`/wallet`)
  - **MG Membership** (`/membership`) — Single login, zero second password
  - **Referral Join Links** (`/join/<MG_MEMBER_ID>`)
- **Unified Admin Portal (`/admin`):**
  - **Shopping Administration** (Dashboard, Orders, Products, Categories, Gallery, Banners, Customers, MG Coins, Payments, Partners, Inventory, Reports, Settings, Database)
  - **MG Membership Management** (Overview, Payment Approvals & Screenshot Modal, Members & Dual Bank Details, Referrals 7 Reports, Seniority & Slots, Withdrawals Review, Level Rules L1–L7+, Wallet Adjustments, Solvency, Audit History, Dual Bank & QR Config)

## Commands
```bash
npm install
npm run build
npm start        # Starts unified server on PORT (default 3002)
npm test         # Runs 18-Point Unified Integration Test Suite
```

See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) and `.env.example` for complete environment variables, database migrations (`migrations/001_mg_membership_integration.sql`), and deployment steps.
