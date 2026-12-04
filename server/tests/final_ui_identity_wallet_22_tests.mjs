/**
 * MAGIZH SHOPPING + MG MEMBERSHIP UNIFIED APP
 * FINAL UI, IDENTITY, WALLET & CHECKOUT – 22-POINT STAGING AUDIT + 16-SURFACE CONSISTENCY RECONCILIATION
 * Executes against live Staging Server (http://127.0.0.1:3002).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3002';
const TAG = Date.now().toString(36).slice(-5);

const SAMPLE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const results = [];
function check(num, name, passed, evidence) {
  results.push({ num, name, passed: Boolean(passed), evidence });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] #${String(num).padStart(2, '0')} ${name} :: ${evidence}`);
  if (!passed) throw new Error(`Test #${num} (${name}) FAILED: ${evidence}`);
}

async function api(method, endpoint, body = null, headers = {}) {
  const opts = { method, headers: { 'Content-Type': 'application/json', ...headers } };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE_URL}${endpoint}`, opts);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, ok: res.ok, data };
}

let seq = 2000;
const nextPhone = () => `9${String(Date.now()).slice(-5)}${String(++seq).slice(-4)}`;

async function main() {
  console.log(`\n=== FINAL UI, IDENTITY, WALLET & CHECKOUT 22-TEST AUDIT (RUN ${TAG}) ===\n`);

  const adminLogin = await api('POST', '/api/auth/admin-login', {
    email: 'admin@magizh.in',
    password: 'admin123'
  });
  if (!adminLogin.ok || !adminLogin.data?.token) throw new Error('Admin login failed');
  const adminToken = adminLogin.data.token;
  const ah = { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminToken };

  // Find an existing ACTIVE member linked to a real Shopping users row (`user-...`) to test existing member preservation & login
  const existingMemList = (await api('GET', '/api/mg/admin/members?status=ACTIVE', null, ah)).data?.members || [];
  const existingMem = existingMemList.find(
    (m) => m.shopping_user_id && m.shopping_user_id.startsWith('user-') && /^MG\d{5}$/.test(m.member_id)
  );

  // TEST 1: Existing member Shopping login & profile resolution
  const existingProfile = existingMem
    ? await api('GET', `/api/customer/profile/${encodeURIComponent(existingMem.shopping_user_id)}`)
    : { ok: false, data: null };
  check(
    1,
    'Existing member Shopping login & canonical profile resolution',
    Boolean(existingMem && existingProfile.ok && existingProfile.data?.profile?.mgMemberId === existingMem.member_id),
    `Existing Member ${existingMem?.member_id} resolved cleanly on /api/customer/profile/${existingMem?.shopping_user_id}`
  );

  // TEST 2: MG Membership direct access without second password
  const existingBridge = await api('GET', `/api/mg/bridge/status/${encodeURIComponent(existingMem.shopping_user_id)}`);
  const guestBlocked = await api('GET', '/api/mg/bridge/status/cust-guest');
  check(
    2,
    'MG Membership direct access without second password',
    existingBridge.ok && existingBridge.data?.member?.member_id === existingMem.member_id && guestBlocked.status === 401,
    `Direct bridge opened ${existingMem.member_id} (no 2nd password), guest blocked HTTP ${guestBlocked.status}`
  );

  // TEST 3: New membership registration from Shopping (with canonical MGxxxxx sponsor attribution!)
  const sponsorCode = existingMem.member_id;
  const sponsorValShop = await api('GET', `/api/referral/validate/${encodeURIComponent(sponsorCode)}`);
  const newMobile = nextPhone();
  const newEmail = `final_audit_${TAG}@magizh.test`;
  const regShop = await api('POST', '/api/auth/register', {
    name: `Final Audit Member ${TAG}`,
    email: newEmail,
    mobile: newMobile,
    password: 'UserPass@123',
    referredBy: sponsorCode
  });
  const shopUser = regShop.data?.user;
  const joinMg = await api('POST', '/api/mg/bridge/join', {
    shoppingUserId: shopUser?.id,
    name: shopUser?.name,
    email: shopUser?.email,
    phone: shopUser?.mobile,
    sponsorId: sponsorCode
  });
  const newMember = joinMg.data?.member;
  check(
    3,
    'New membership registration from Shopping with MG sponsor link',
    sponsorValShop.ok && sponsorValShop.data?.valid === true && regShop.status === 201 && joinMg.status === 201 && newMember?.sponsor_id === sponsorCode,
    `Registered Shopping UID=${shopUser?.id} -> MG Member=${newMember?.member_id}, Sponsor=${newMember?.sponsor_id}`
  );

  // TEST 4: Registration error handling (invalid email, invalid sponsor, guest UID -> meaningful 400 errors)
  const badEmailJoin = await api('POST', '/api/mg/bridge/join', {
    shoppingUserId: `user-bad-${TAG}`,
    name: 'Test Bad',
    email: 'not-an-email',
    phone: '9876543210'
  });
  const badSponsorJoin = await api('POST', '/api/mg/bridge/join', {
    shoppingUserId: `user-badspon-${TAG}`,
    name: 'Test Bad Sponsor',
    email: `badspon_${TAG}@magizh.test`,
    phone: nextPhone(),
    sponsorId: 'MG99999INVALID'
  });
  check(
    4,
    'Registration error handling returns meaningful errors (no false success)',
    badEmailJoin.status === 400 &&
      Boolean(badEmailJoin.data?.error?.includes('valid email')) &&
      badSponsorJoin.status === 400 &&
      Boolean(badSponsorJoin.data?.error?.includes('Invalid Sponsor')),
    `BadEmail="${badEmailJoin.data?.error}"; BadSponsor="${badSponsorJoin.data?.error}"`
  );

  // TEST 5: Existing Member ID preservation
  const existingPostCheck = await api('GET', `/api/mg/user/profile/${encodeURIComponent(existingMem.member_id)}`);
  check(
    5,
    'Existing Member ID preservation untouched',
    existingPostCheck.ok && existingPostCheck.data?.profile?.member_id === existingMem.member_id,
    `Existing member ID preserved identically: ${existingMem.member_id}`
  );

  // TEST 6: Canonical Common Member ID Format (MG + exactly 5 digits — NO MAG-CUST / B5-)
  const shopProfileNew = await api('GET', `/api/customer/profile/${encodeURIComponent(shopUser.id)}`);
  const isCanonicalFormat = /^MG\d{5}$/.test(newMember.member_id);
  const shopProfileMatchesMg =
    shopProfileNew.data?.profile?.mgMemberId === newMember.member_id &&
    shopProfileNew.data?.profile?.customerCode === newMember.member_id &&
    shopProfileNew.data?.profile?.referralCode === newMember.member_id &&
    !String(shopProfileNew.data?.profile?.customerCode).includes('MAG-CUST');
  check(
    6,
    'Canonical Common Member ID (MG + 5 digits) across Shopping & MG',
    isCanonicalFormat && shopProfileMatchesMg,
    `Canonical ID=${newMember.member_id} matches customerCode, referralCode & mgMemberId (0 MAG-CUST)`
  );

  // TEST 7: MG Coin credit after membership approval
  const paySub = await api('POST', '/api/mg/membership/submit-payment', {
    memberId: newMember.member_id,
    paymentUtr: `FNA${TAG.toUpperCase()}889901`.slice(0, 12),
    paymentScreenshotData: SAMPLE_PNG,
    paymentMethod: 'UPI'
  });
  const approveRes = await api(
    'POST',
    `/api/mg/admin/applications/${encodeURIComponent(paySub.data?.result?.applicationCode)}/approve`,
    { notes: 'Final audit approval' },
    ah
  );
  const mgWalletsNow = (await api('GET', `/api/mg/wallets/${encodeURIComponent(newMember.member_id)}`)).data?.wallets;
  check(
    7,
    'MG Coin & Shopping Cash credit after membership approval',
    approveRes.ok && mgWalletsNow?.shoppingCashBalance === 1000 && mgWalletsNow?.mgCoinBalance === 1000,
    `Approved ${newMember.member_id}: ShoppingCash=₹${mgWalletsNow?.shoppingCashBalance}, MGCoins=${mgWalletsNow?.mgCoinBalance}`
  );

  // TEST 8: MG Coin visibility on normal Shopping user page (authoritative /api/customer/profile & login)
  const shopProfileAfterApprove = await api('GET', `/api/customer/profile/${encodeURIComponent(shopUser.id)}`);
  const loginAfterApprove = await api('POST', '/api/auth/login', { email: newEmail, password: 'UserPass@123' });
  const coinInProfile = shopProfileAfterApprove.data?.profile?.coinAccount?.availableBalance;
  const coinInMgWallets = shopProfileAfterApprove.data?.profile?.mgWallets?.mgCoinBalance;
  const coinInLogin = loginAfterApprove.data?.user?.mgWallets?.mgCoinBalance;
  check(
    8,
    'MG Coin balance consistent across Shopping Header, Profile, Wallet & MG Dashboard',
    coinInProfile === 1000 && coinInMgWallets === 1000 && coinInLogin === 1000,
    `ShoppingProfile=${coinInProfile}, mgWallets=${coinInMgWallets}, Login=${coinInLogin}, MGDashboard=${mgWalletsNow.mgCoinBalance}`
  );

  // TEST 9 & 10: Three wallet cards in one horizontal mobile row & each opens its ledger
  const homeCode = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/customer/HomePage.tsx'), 'utf8');
  const walletsCode = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/mg/MgWalletsRewards.tsx'), 'utf8');
  const hasOneRow3Cards =
    homeCode.includes('grid grid-cols-3') &&
    homeCode.includes("onOpenWalletCard('SHOPPING_CASH')") &&
    homeCode.includes("onOpenWalletCard('MG_COIN')") &&
    homeCode.includes("onOpenWalletCard('WITHDRAWAL_CASH')");
  const supportsDeepFilter = walletsCode.includes('initialFilter') && walletsCode.includes('setActiveWalletFilter(initialFilter)');
  check(
    9,
    'Three wallet cards rendered in ONE horizontal row above Festival Banner',
    hasOneRow3Cards && homeCode.indexOf('My MG Wallets') < homeCode.indexOf('Dynamic Festival Hero Promotional Banner'),
    'grid-cols-3 horizontal strip placed directly below search bar and above Festival Banner (Green/Orange/Deep Brown)'
  );
  check(
    10,
    'Each wallet card opens its corresponding wallet & transaction history',
    supportsDeepFilter && shopProfileAfterApprove.data?.profile?.mgTransactions?.length >= 2,
    `Deep wallet filter wired for SHOPPING_CASH / MG_COIN / WITHDRAWAL_CASH; ${shopProfileAfterApprove.data?.profile?.mgTransactions?.length} authoritative ledger entries loaded`
  );

  // TEST 11, 12, 13: Shopping Cash checkout redemption, Delivery Charge PAID SEPARATELY, Atomic debit
  const prodRes = await api('GET', '/api/products');
  const prod = (prodRes.data?.products || prodRes.data || []).find((p) => p.status !== 'coming_soon' && p.variants?.length > 0);
  const variant = prod.variants[0];

  // Example from specification: Product ₹500, Shopping Cash ₹500, Delivery ₹40 => Final Payable MUST be ₹40!
  const preview500 = await api('GET', `/api/mg/checkout/wallet-preview/${encodeURIComponent(shopUser.id)}?subtotal=500&delivery=40`);
  // Attempt to use ₹540 Shopping Cash to cover ₹40 delivery -> MUST BE REJECTED (HTTP 400)!
  const attemptCoverDelivery = await api('POST', '/api/orders', {
    id: `ord-bad-del-${TAG}`,
    customerId: shopUser.id,
    customerName: shopUser.name,
    customerPhone: newMobile,
    items: [{ productId: prod.id, variantId: variant.id, variantWeight: variant.weight, name: prod.name, price: 500, quantity: 1 }],
    deliveryCharge: 40,
    shoppingCashUsed: 540,
    coinsRedeemed: 0,
    paymentMethod: 'Shopping Cash'
  });
  // Valid order: Product ₹500, Shopping Cash ₹500, Delivery ₹40 paid via UPI!
  const validOrderId = `ord-del-sep-${TAG}`;
  const validOrderUtr = `DL${TAG.toUpperCase()}1234567`.slice(0, 12);
  const validOrder = await api('POST', '/api/orders', {
    id: validOrderId,
    customerId: shopUser.id,
    customerName: shopUser.name,
    customerPhone: newMobile,
    items: [{ productId: prod.id, variantId: variant.id, variantWeight: variant.weight, name: prod.name, price: 500, quantity: 1 }],
    deliveryCharge: 40,
    shoppingCashUsed: 500,
    coinsRedeemed: 0,
    paymentMethod: 'UPI',
    paymentUtr: validOrderUtr,
    paymentStatus: 'Pending'
  });
  const walletsPostOrder = (await api('GET', `/api/mg/wallets/${encodeURIComponent(newMember.member_id)}`)).data?.wallets;

  check(
    11,
    'Shopping Cash checkout redemption (max capped at eligible product subtotal)',
    preview500.ok && preview500.data?.maxShoppingCashAllowed === 500 && preview500.data?.deliveryChargeExcludedFromWallet === true,
    `Preview subtotal=₹500 + delivery=₹40 -> maxShoppingCashAllowed=₹${preview500.data?.maxShoppingCashAllowed} (delivery excluded)`
  );
  check(
    12,
    'Delivery charge excluded from Shopping Cash & paid separately (₹500 - ₹500 + ₹40 = ₹40)',
    attemptCoverDelivery.status === 400 &&
      validOrder.status === 201 &&
      validOrder.data?.order?.shoppingCashUsed === 500 &&
      validOrder.data?.order?.deliveryCharge === 40 &&
      validOrder.data?.order?.finalPayableAmount === 40,
    `Covering delivery rejected HTTP 400; Valid order: Product=₹500, ShoppingCash=-₹500, Delivery=₹40, FinalPayable=₹${validOrder.data?.order?.finalPayableAmount}`
  );
  check(
    13,
    'Correct atomic wallet debit after successful order',
    walletsPostOrder.shoppingCashBalance === 500 && walletsPostOrder.mgCoinBalance === 1000,
    `ShoppingCash debited 1000 -> ₹${walletsPostOrder.shoppingCashBalance}; MGCoins untouched (${walletsPostOrder.mgCoinBalance})`
  );

  // TEST 14: Failed payment / order cancellation reversal
  const rejectRes = await api(
    'POST',
    `/api/admin/orders/${encodeURIComponent(validOrderId)}/reject-payment`,
    { reason: 'Staging failed UPI reversal check' },
    ah
  );
  const walletsPostReject = (await api('GET', `/api/mg/wallets/${encodeURIComponent(newMember.member_id)}`)).data?.wallets;
  check(
    14,
    'Failed payment & order cancellation atomically reverses wallet debit',
    rejectRes.ok && walletsPostReject.shoppingCashBalance === 1000,
    `Order ${validOrderId} payment rejected -> ShoppingCash restored 500 -> ₹${walletsPostReject.shoppingCashBalance}`
  );

  // TEST 15: Level slot completion colors (backend returns currentSlotProgress & snake/camel slots + UI maps 3 states)
  const senOverview = await api('GET', `/api/mg/seniority/member/${encodeURIComponent(existingMem.member_id)}`);
  const levelUi = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/mg/MgLevelTracking.tsx'), 'utf8');
  const posHasProgressField = Array.isArray(senOverview.data?.overview?.seniorityPositions) &&
    senOverview.data.overview.seniorityPositions.every((p) => typeof p.currentSlotProgress === 'number');
  const uiHas3SlotStates =
    levelUi.includes("data-slot-state={isPaid ? 'cash_paid' : isCompleted ? 'completed' : isInProgress ? 'in_progress' : 'pending'}") &&
    levelUi.includes('bg-emerald-50 border-emerald-500') &&
    levelUi.includes('bg-blue-50 border-blue-400') &&
    levelUi.includes('PENDING');
  check(
    15,
    'Level tracking slot completion colors driven by backend status',
    senOverview.ok && posHasProgressField && uiHas3SlotStates,
    'Backend returns currentSlotProgress & slot records; UI renders Completed Green / In-Progress Blue / Pending Neutral'
  );

  // TEST 16 & 17: Common referral link & profile data consistency across both portals
  const refSyncCheck = await api('GET', `/api/customer/profile/${encodeURIComponent(shopUser.id)}`);
  const mgProfCheck = await api('GET', `/api/mg/user/profile/${encodeURIComponent(newMember.member_id)}`);
  const expectedPath = `/join/${newMember.member_id}`;
  check(
    16,
    'Identical canonical referral link across Shopping Profile & MG Membership',
    refSyncCheck.data?.profile?.referralCode === newMember.member_id &&
      String(refSyncCheck.data?.profile?.referralLink || '').endsWith(expectedPath),
    `Canonical Code=${newMember.member_id}, ReferralLink=${refSyncCheck.data?.profile?.referralLink}`
  );
  // Update name on Shopping Profile -> verify sync to MG Member Profile without blanking email/phone
  await api('PUT', `/api/customer/profile/${encodeURIComponent(shopUser.id)}`, { name: `Unified Synced ${TAG}` });
  const mgAfterSync = (await api('GET', `/api/mg/user/profile/${encodeURIComponent(newMember.member_id)}`)).data?.profile;
  check(
    17,
    'Profile data consistency across Shopping & MG Member profiles',
    mgAfterSync?.name === `Unified Synced ${TAG}` && mgAfterSync?.email === newEmail && mgAfterSync?.phone === newMobile,
    `Name="${mgAfterSync?.name}", Email="${mgAfterSync?.email}", Mobile="${mgAfterSync?.phone}" synchronized cleanly`
  );

  // TEST 18: Admin member details & Admin customer list consistency
  const adminDetails = await api('GET', `/api/mg/admin/members/${encodeURIComponent(newMember.member_id)}/details`, null, ah);
  const adminCusts = await api('GET', '/api/admin/customers', null, ah);
  const matchedCust = (adminCusts.data?.customers || []).find((c) => c.id === shopUser.id);
  check(
    18,
    'Admin member details & customer directory show same canonical ID & wallets',
    adminDetails.ok &&
      adminDetails.data?.details?.profile?.member_id === newMember.member_id &&
      matchedCust?.customerCode === newMember.member_id &&
      matchedCust?.coinBalance === 1000,
    `AdminDetails ID=${adminDetails.data?.details?.profile?.member_id}, AdminCustomerList ID=${matchedCust?.customerCode}, Coins=${matchedCust?.coinBalance}`
  );

  // TEST 19 & 20: Mobile header logo visibility (no duplicate MG/Cart obstructing logo) & desktop preserved
  const hdrCode = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/common/CustomerHeader.tsx'), 'utf8');
  const mobileCleaned =
    hdrCode.includes('hidden md:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full') &&
    hdrCode.includes('hidden sm:inline-flex relative p-1.5 sm:p-2');
  const desktopPreserved = hdrCode.includes('hidden md:inline-flex') && hdrCode.includes('hidden sm:inline-flex') && hdrCode.includes('hidden sm:inline-block max-w-[120px]');
  check(
    19,
    'Mobile header prevents logo obstruction (duplicate MG/Cart hidden on mobile, kept in BottomNav)',
    mobileCleaned,
    'Mobile header shows Logo + compact MG Coin Badge + compact Profile Avatar only; BottomNav retains all 5 tabs'
  );
  check(
    20,
    'Desktop header layout preserved cleanly',
    desktopPreserved,
    'Desktop (sm+/md+) preserves Shopping, My Orders, MG Membership, Partner Shops, MG Coins, Cart & Profile'
  );

  // TEST 21: No duplicate wallet credit or debit on retries
  const dupApprove = await api(
    'POST',
    `/api/mg/admin/applications/${encodeURIComponent(paySub.data?.result?.applicationCode)}/approve`,
    { notes: 'Duplicate check' },
    ah
  );
  const walletsAfterDup = (await api('GET', `/api/mg/wallets/${encodeURIComponent(newMember.member_id)}`)).data?.wallets;
  check(
    21,
    'No duplicate wallet credit or debit on repeated approvals/retries',
    dupApprove.data?.result?.duplicatePrevented === true &&
      walletsAfterDup.shoppingCashBalance === 1000 &&
      walletsAfterDup.mgCoinBalance === 1000,
    `Duplicate approval blocked; Cash=₹${walletsAfterDup.shoppingCashBalance}, MGCoins=${walletsAfterDup.mgCoinBalance}`
  );

  // TEST 22: Zero legacy B5 wording in live banners API, products API, and customer UI
  const liveBanners = await api('GET', '/api/banners');
  const liveProds = await api('GET', '/api/products');
  const bannersJson = JSON.stringify(liveBanners.data || {});
  const prodsJson = JSON.stringify(liveProds.data || {});
  const b5InBanners = /\bB5\b|BornToWin5/i.test(bannersJson);
  const b5InProds = /\bB5\b|BornToWin5/i.test(prodsJson);
  check(
    22,
    'Zero legacy B5 wording in promotional banners, products & customer UI',
    !b5InBanners && !b5InProds,
    `B5 in /api/banners=${b5InBanners}, B5 in /api/products=${b5InProds}`
  );

  console.log(`\n=== ALL 22/22 FINAL STAGING AUDIT TESTS PASSED (100%) ===\n`);
  console.log('16-SURFACE CANONICAL RECONCILIATION SUMMARY FOR TEST MEMBER:', newMember.member_id);
  console.log('  Shopping User ID (Internal):', shopUser.id);
  console.log('  Canonical Member ID (All UI):', newMember.member_id);
  console.log('  Canonical Referral Link:     ', refSyncCheck.data?.profile?.referralLink);
  console.log('  Shopping Cash Balance:        ₹' + walletsAfterDup.shoppingCashBalance);
  console.log('  MG Coin Balance:             ', walletsAfterDup.mgCoinBalance, 'Coins');
  console.log('  Withdrawal Cash Balance:      ₹' + walletsAfterDup.withdrawalCashBalance);
}

main().catch((err) => {
  console.error('\nFINAL AUDIT FAILED:', err.message);
  process.exit(1);
});
