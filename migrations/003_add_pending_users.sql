-- ════════════════════════════════════════════════════════════
-- Migration 003: pending_users jadvali qo'shish
-- ════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS pending_users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  phone VARCHAR(20),
  password_hash VARCHAR(255) NOT NULL,
  verify_method VARCHAR(10) DEFAULT 'email',
  verify_code VARCHAR(10),
  verify_code_expires TIMESTAMPTZ,
  telegram_chat_id BIGINT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

SELECT 'Migration 003 muvaffaqiyatli bajarildi!' as result;
