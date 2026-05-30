const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');
const { sendVerifyCode, sendWelcome } = require('../utils/telegram');
const { sendVerifyCodeEmail, sendWelcomeEmail } = require('../utils/mailer');

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const generateCode = () =>
  String(Math.floor(100000 + Math.random() * 900000));

const normalizePhone = (phone) => {
  if (!phone) return null;
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('998') && d.length === 12) return '+' + d;
  if (d.length === 9) return '+998' + d;
  return '+' + d;
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/register  — pending_users ga yozamiz
// ════════════════════════════════════════════════════════════
const register = async (req, res) => {
  try {
    const { full_name, email, phone, password, verify_method, telegram_chat_id } = req.body;
    const normalPhone = normalizePhone(phone);

    // Email users jadvalida bormi?
    const emailInUsers = await db.query(
      'SELECT id FROM users WHERE email = $1', [email.toLowerCase()]
    );
    if (emailInUsers.rows.length > 0) {
      return sendError(res, 'Bu email allaqachon ro\'yxatdan o\'tgan', 400);
    }

    // Telefon users jadvalida bormi?
    if (normalPhone) {
      const phoneInUsers = await db.query(
        'SELECT id FROM users WHERE phone = $1', [normalPhone]
      );
      if (phoneInUsers.rows.length > 0) {
        return sendError(res, 'Bu telefon raqam allaqachon ro\'yxatdan o\'tgan', 400);
      }
    }

    // Eski pending_users yozuvini o'chirish (shu email bilan)
    await db.query('DELETE FROM pending_users WHERE email = $1', [email.toLowerCase()]);

    const password_hash = await bcrypt.hash(password, 12);
    const code = generateCode();
    const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 daqiqa
    const method = verify_method || 'email';

    // pending_users ga yozamiz (users ga EMAS!)
    const result = await db.query(
      `INSERT INTO pending_users
        (full_name, email, phone, password_hash, verify_method, verify_code, verify_code_expires, telegram_chat_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, full_name, email`,
      [full_name.trim(), email.toLowerCase(), normalPhone,
       password_hash, method, code, expires,
       telegram_chat_id || null]
    );

    const pending = result.rows[0];

    // Kod yuborish
    let codeSent = false;
    if (method === 'telegram' && telegram_chat_id) {
      codeSent = await sendVerifyCode(telegram_chat_id, code, full_name);
    } else {
      codeSent = await sendVerifyCodeEmail(email, code, full_name);
    }

    if (!codeSent && method === 'email') {
      // Email yuborilmasa ham davom etamiz, dev da ko'rsatamiz
      console.warn('⚠️ Email yuborilmadi, dev mode da kodni ko\'rsatamiz');
    }

    sendSuccess(res, {
      user_id: pending.id,
      verify_method: method,
      code_sent: codeSent,
      ...(process.env.NODE_ENV === 'development' && { debug_code: code }),
    }, `Tasdiqlash kodi ${method === 'telegram' ? 'Telegramingizga' : 'emailingizga'} yuborildi`, 201);

  } catch (err) {
    console.error('Register xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/verify  — pending dan users ga ko'chiramiz
// ════════════════════════════════════════════════════════════
const verifyCode = async (req, res) => {
  try {
    const { user_id, code } = req.body;

    // pending_users dan topish
    const result = await db.query(
      `SELECT * FROM pending_users WHERE id = $1`,
      [user_id]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'So\'rov topilmadi yoki muddati tugagan. Qayta ro\'yxatdan o\'ting', 404);
    }

    const pending = result.rows[0];

    // Muddati tekshirish
    if (new Date() > new Date(pending.verify_code_expires)) {
      await db.query('DELETE FROM pending_users WHERE id = $1', [user_id]);
      return sendError(res, 'Kod muddati tugagan (10 daqiqa). Qayta ro\'yxatdan o\'ting', 400);
    }

    // Kod tekshirish
    if (pending.verify_code !== String(code)) {
      return sendError(res, 'Tasdiqlash kodi noto\'g\'ri', 400);
    }

    // ✅ Kod to'g'ri — endi users ga yozamiz
    const userResult = await db.query(
      `INSERT INTO users
        (full_name, email, phone, password_hash, role, is_verified,
         verify_method, telegram_chat_id, last_login)
       VALUES ($1,$2,$3,$4,'owner',true,$5,$6,NOW())
       RETURNING id, full_name, email, phone, role`,
      [pending.full_name, pending.email, pending.phone,
       pending.password_hash, pending.verify_method,
       pending.telegram_chat_id]
    );

    const user = userResult.rows[0];

    // Kompaniya sozlamalari
    await db.query(
      'INSERT INTO company_settings (owner_id, company_name) VALUES ($1,$2)',
      [user.id, `${user.full_name} kompaniyasi`]
    );

    // pending dan o'chirish
    await db.query('DELETE FROM pending_users WHERE id = $1', [user_id]);

    // Xush kelibsiz xabari
    if (pending.verify_method === 'telegram' && pending.telegram_chat_id) {
      await sendWelcome(pending.telegram_chat_id, user.full_name);
    } else {
      await sendWelcomeEmail(user.email, user.full_name);
    }

    const token = generateToken(user.id);

    sendSuccess(res, {
      user: { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role },
      token,
    }, `Xush kelibsiz, ${user.full_name}! 🎉`);

  } catch (err) {
    console.error('Verify xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/resend-code
// ════════════════════════════════════════════════════════════
const resendCode = async (req, res) => {
  try {
    const { user_id } = req.body;

    const result = await db.query(
      'SELECT * FROM pending_users WHERE id = $1', [user_id]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'So\'rov topilmadi. Qayta ro\'yxatdan o\'ting', 404);
    }

    const pending = result.rows[0];
    const code = generateCode();
    const expires = new Date(Date.now() + 10 * 60 * 1000);

    await db.query(
      'UPDATE pending_users SET verify_code=$1, verify_code_expires=$2 WHERE id=$3',
      [code, expires, user_id]
    );

    let sent = false;
    if (pending.verify_method === 'telegram' && pending.telegram_chat_id) {
      sent = await sendVerifyCode(pending.telegram_chat_id, code, pending.full_name);
    } else {
      sent = await sendVerifyCodeEmail(pending.email, code, pending.full_name);
    }

    sendSuccess(res, {
      code_sent: sent,
      ...(process.env.NODE_ENV === 'development' && { debug_code: code }),
    }, 'Yangi tasdiqlash kodi yuborildi');

  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/login  — 1-qadam
// ════════════════════════════════════════════════════════════
const login = async (req, res) => {
  try {
    const { identifier, password, verify_method } = req.body;

    const isEmail = identifier.includes('@');
    const query = isEmail
      ? 'SELECT * FROM users WHERE email = $1'
      : 'SELECT * FROM users WHERE phone = $1';
    const value = isEmail ? identifier.toLowerCase() : normalizePhone(identifier);

    const result = await db.query(query, [value]);

    if (result.rows.length === 0) {
      return sendError(res, 'Email/telefon yoki parol noto\'g\'ri', 401);
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return sendError(res, 'Hisob bloklangan. Admin bilan bog\'laning', 403);
    }

    if (!user.is_verified) {
      return sendError(res, 'Hisob tasdiqlanmagan. Qayta ro\'yxatdan o\'ting', 403);
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return sendError(res, 'Email/telefon yoki parol noto\'g\'ri', 401);
    }

    // Login verify kodi
    const code = generateCode();
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    const method = verify_method || user.verify_method || 'email';

    await db.query(
      'UPDATE users SET verify_code=$1, verify_code_expires=$2, verify_method=$3 WHERE id=$4',
      [code, expires, method, user.id]
    );

    let sent = false;
    if (method === 'telegram' && user.telegram_chat_id) {
      sent = await sendVerifyCode(user.telegram_chat_id, code, user.full_name);
    } else {
      sent = await sendVerifyCodeEmail(user.email, code, user.full_name);
    }

    sendSuccess(res, {
      user_id: user.id,
      verify_method: method,
      code_sent: sent,
      ...(process.env.NODE_ENV === 'development' && { debug_code: code }),
    }, `Tasdiqlash kodi ${method === 'telegram' ? 'Telegramingizga' : 'emailingizga'} yuborildi`);

  } catch (err) {
    console.error('Login xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/login/verify  — 2-qadam
// ════════════════════════════════════════════════════════════
const loginVerify = async (req, res) => {
  try {
    const { user_id, code } = req.body;

    const result = await db.query(
      `SELECT id, full_name, email, phone, role, verify_code, verify_code_expires
       FROM users WHERE id=$1 AND is_verified=true AND is_active=true`,
      [user_id]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'Foydalanuvchi topilmadi', 404);
    }

    const user = result.rows[0];

    if (new Date() > new Date(user.verify_code_expires)) {
      return sendError(res, 'Kod muddati tugagan. Qayta kiring', 400);
    }

    if (user.verify_code !== code) {
      return sendError(res, 'Tasdiqlash kodi noto\'g\'ri', 400);
    }

    await db.query(
      'UPDATE users SET verify_code=NULL, verify_code_expires=NULL, last_login=NOW() WHERE id=$1',
      [user_id]
    );

    const token = generateToken(user.id);

    sendSuccess(res, {
      user: { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role },
      token,
    }, `Xush kelibsiz, ${user.full_name}!`);

  } catch (err) {
    console.error('Login verify xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/forgot-password
// ════════════════════════════════════════════════════════════
const forgotPassword = async (req, res) => {
  try {
    const { identifier, verify_method } = req.body;

    const isEmail = identifier.includes('@');
    const query = isEmail
      ? 'SELECT * FROM users WHERE email=$1 AND is_verified=true AND is_active=true'
      : 'SELECT * FROM users WHERE phone=$1 AND is_verified=true AND is_active=true';
    const value = isEmail ? identifier.toLowerCase() : normalizePhone(identifier);

    const result = await db.query(query, [value]);

    // Xavfsizlik: user topilmasa ham xuddi shu javob
    if (result.rows.length === 0) {
      return sendSuccess(res, null, 'Agar hisob mavjud bo\'lsa, kod yuborildi');
    }

    const user = result.rows[0];
    const code = generateCode();
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    const method = verify_method || user.verify_method || 'email';

    await db.query(
      'UPDATE users SET verify_code=$1, verify_code_expires=$2 WHERE id=$3',
      [code, expires, user.id]
    );

    let sent = false;
    if (method === 'telegram' && user.telegram_chat_id) {
      sent = await sendVerifyCode(user.telegram_chat_id, code, user.full_name);
    } else {
      sent = await sendVerifyCodeEmail(user.email, code, user.full_name);
    }

    sendSuccess(res, {
      user_id: user.id,
      verify_method: method,
      code_sent: sent,
      ...(process.env.NODE_ENV === 'development' && { debug_code: code }),
    }, 'Parolni tiklash kodi yuborildi');

  } catch (err) {
    console.error('Forgot password xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/auth/reset-password
// ════════════════════════════════════════════════════════════
const resetPassword = async (req, res) => {
  try {
    const { user_id, code, new_password } = req.body;

    const result = await db.query(
      'SELECT verify_code, verify_code_expires FROM users WHERE id=$1', [user_id]
    );

    if (result.rows.length === 0) return sendError(res, 'Foydalanuvchi topilmadi', 404);

    const user = result.rows[0];

    if (new Date() > new Date(user.verify_code_expires)) {
      return sendError(res, 'Kod muddati tugagan', 400);
    }

    if (user.verify_code !== code) {
      return sendError(res, 'Kod noto\'g\'ri', 400);
    }

    const password_hash = await bcrypt.hash(new_password, 12);
    await db.query(
      'UPDATE users SET password_hash=$1, verify_code=NULL, verify_code_expires=NULL WHERE id=$2',
      [password_hash, user_id]
    );

    sendSuccess(res, null, 'Parol muvaffaqiyatli o\'zgartirildi! Endi kiring.');

  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// GET /api/auth/me
// ════════════════════════════════════════════════════════════
const getMe = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.avatar, u.last_login,
              u.verify_method, u.telegram_chat_id,
              cs.company_name, cs.logo, cs.currency, cs.language,
              cs.tax_rate, cs.invoice_prefix
       FROM users u
       LEFT JOIN company_settings cs ON cs.owner_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    );
    sendSuccess(res, result.rows[0]);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// PUT /api/auth/change-password
// ════════════════════════════════════════════════════════════
const changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const result = await db.query(
      'SELECT password_hash FROM users WHERE id=$1', [req.user.id]
    );
    const isMatch = await bcrypt.compare(current_password, result.rows[0].password_hash);
    if (!isMatch) return sendError(res, 'Joriy parol noto\'g\'ri', 400);

    const password_hash = await bcrypt.hash(new_password, 12);
    await db.query(
      'UPDATE users SET password_hash=$1 WHERE id=$2', [password_hash, req.user.id]
    );
    sendSuccess(res, null, 'Parol muvaffaqiyatli o\'zgartirildi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

module.exports = {
  register, verifyCode, resendCode,
  login, loginVerify,
  forgotPassword, resetPassword,
  getMe, changePassword,
};
