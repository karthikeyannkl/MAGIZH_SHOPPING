# MAGIZH SHOPPING + MG MEMBERSHIP – UNIFIED DEPLOYMENT GUIDE

## 1. Unified Architecture Overview
This repository contains the complete, integrated **MAGIZH SHOPPING** application combining:
- **Project A (MAGIZH SHOPPING):** Products, Categories, Search, Cart, Checkout, Orders, Payments, Partner Shops, Customer Accounts, Shopping Wallet, and Existing Shopping Administration.
- **Project B (MG MEMBERSHIP):** Single Sign-On Bridge (`shopping_user_id <-> MGxxxxx`), QR Payment + Direct Screenshot Upload, Admin Approval Verification Modal (Yes/No), Atomic Dual Wallet Credit (`₹1,000 Shopping Cash + 1,000 MG Coins`), 4-Tier Referral Income (`L1=₹20, L2=₹30, L3=₹50, L4=₹100`), Level 1–7+ Dynamic Rules, Strict Incremental Slot Counting, Separate 3-Wallet Ledgers, Total Income Display, Dual Withdrawal Rules, Admin 7-Submenu Referral Console, Full Member Profile & Dual Bank Details with Masking & Immutable Audit History.

## 2. Quick Start (Local / Staging / Production)
```bash
# 1. Extract and enter project folder
unzip MAGIZH_SHOPPING_UNIFIED_APP_V2.zip -d magizh-shopping-unified
cd magizh-shopping-unified

# 2. Configure environment variables
cp .env.example .env

# 3. Install dependencies
npm install

# 4. Build frontend bundle (React + TypeScript + Vite)
npm run build

# 5. Start Unified Express Server (auto-runs DB migration 001_mg_membership_integration.sql)
npm start
```

## 3. Portal URLs
- **Customer Shopping & User Portal:** `http://localhost:3002/`
  - Native Menu Options: **Shopping** (`/`), **My Orders** (`/orders`), **My Wallet** (`/wallet`), **MG Membership** (`/membership`)
  - Referral Invite Link: `http://localhost:3002/join/<MG_MEMBER_ID>`
- **Unified Admin Portal:** `http://localhost:3002/admin`
  - Default Staging Admin Credentials: `admin@magizh.in` / `admin123`
  - Includes **Existing Shopping Administration** + **MG Membership Management** natively in the same sidebar.
- **Partner Franchise Portal:** `http://localhost:3002/partner`

## 4. Database Migration
- Database file: `server/data/magizh.sqlite` (all existing Shopping tables preserved untouched).
- Additive MG Membership migration script: `migrations/001_mg_membership_integration.sql` (automatically executed idempotently at server startup via `server/mg/mgSchema.js`).
- Zero existing Shopping tables or balances are overwritten or deleted.

## 5. Run the 18-Point Unified Integration Test Suite
With the server running on port 3002:
```bash
npm test
# Or: node server/tests/integration_18_tests.mjs
```
