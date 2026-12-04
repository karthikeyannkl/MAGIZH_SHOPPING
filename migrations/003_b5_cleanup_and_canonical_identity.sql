-- =========================================================================
-- MIGRATION 003: LEGACY B5 BRANDING CLEANUP & CANONICAL MG MEMBER ID SYNC
-- Strictly safe & idempotent: preserves all existing member IDs & balances.
-- =========================================================================

-- 1. Replace legacy B5 wording in promotional banners with MG branding
UPDATE promotional_banners
SET
  title = REPLACE(REPLACE(REPLACE(title, 'B5 Coins', 'MG Coins'), 'B5 Rewards', 'MG Rewards'), 'B5', 'MG'),
  subtitle = REPLACE(REPLACE(REPLACE(subtitle, 'B5 Coins', 'MG Coins'), 'B5 Rewards', 'MG Rewards'), 'B5', 'MG'),
  tag = REPLACE(REPLACE(tag, 'B5', 'MG'), 'b5', 'MG')
WHERE title LIKE '%B5%' OR subtitle LIKE '%B5%' OR tag LIKE '%B5%'
   OR title LIKE '%b5%' OR subtitle LIKE '%b5%' OR tag LIKE '%b5%';

-- 2. Replace legacy B5 wording in products and categories if any
UPDATE products
SET
  name = REPLACE(REPLACE(name, 'B5 Coins', 'MG Coins'), 'B5', 'MG'),
  description = REPLACE(REPLACE(REPLACE(description, 'B5 Coins', 'MG Coins'), 'B5 Rewards', 'MG Rewards'), 'B5', 'MG')
WHERE name LIKE '%B5%' OR description LIKE '%B5%';

-- 3. Replace legacy B5 wording in coin notifications
UPDATE coin_notifications
SET
  title = REPLACE(REPLACE(title, 'B5 Coins', 'MG Coins'), 'B5', 'MG'),
  message = REPLACE(REPLACE(message, 'B5 Coins', 'MG Coins'), 'B5', 'MG')
WHERE title LIKE '%B5%' OR message LIKE '%B5%';

-- 4. Synchronize canonical MG Member ID (MG + 5 digits) into linked Shopping users table
--    (Preserves every existing mg_members.member_id untouched!)
UPDATE users
SET
  customer_code = (
    SELECT m.member_id FROM mg_members m WHERE m.shopping_user_id = users.id LIMIT 1
  ),
  referral_code = (
    SELECT m.member_id FROM mg_members m WHERE m.shopping_user_id = users.id LIMIT 1
  )
WHERE EXISTS (
  SELECT 1 FROM mg_members m WHERE m.shopping_user_id = users.id AND m.member_id LIKE 'MG%'
);
