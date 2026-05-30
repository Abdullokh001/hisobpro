-- ════════════════════════════════════════════════════════════
-- Migration 002: Telegram va verify ustunlari qo'shish
-- ════════════════════════════════════════════════════════════

DO $$ BEGIN

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='users' AND column_name='telegram_chat_id') THEN
    ALTER TABLE users ADD COLUMN telegram_chat_id BIGINT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='users' AND column_name='verify_method') THEN
    ALTER TABLE users ADD COLUMN verify_method VARCHAR(10) DEFAULT 'email';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='users' AND column_name='verify_code') THEN
    ALTER TABLE users ADD COLUMN verify_code VARCHAR(10);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='users' AND column_name='verify_code_expires') THEN
    ALTER TABLE users ADD COLUMN verify_code_expires TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='users' AND column_name='phone') THEN
    ALTER TABLE users ADD COLUMN phone VARCHAR(20);
  END IF;

END $$;

-- Phone ustuniga UNIQUE index (mavjud bo'lmasa)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE tablename='users' AND indexname='users_phone_unique'
  ) THEN
    CREATE UNIQUE INDEX users_phone_unique ON users(phone) WHERE phone IS NOT NULL;
  END IF;
END $$;

SELECT 'Migration 002 muvaffaqiyatli bajarildi!' as result;
