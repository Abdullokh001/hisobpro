const nodemailer = require('nodemailer');

const getTransporter = () => nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// ─── Verify kodi emaili ──────────────────────────────────────────────
const sendVerifyCodeEmail = async (email, code, fullName) => {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      console.warn('⚠️ SMTP sozlanmagan'); return false;
    }
    await getTransporter().sendMail({
      from: `"HisobPro" <${process.env.SMTP_USER}>`,
      to: email,
      subject: 'HisobPro — Tasdiqlash kodi',
      // OTP autofill uchun standart format
      text: `HisobPro tasdiqlash kodi: ${code}. 10 daqiqa amal qiladi.`,
      html: `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#F0F7FF;font-family:Arial,sans-serif;">
  <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(21,101,192,0.12);">

    <!-- Header -->
    <div style="background:#1565C0;padding:28px 32px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:24px;font-weight:700;">🔐 HisobPro</h1>
      <p style="margin:8px 0 0;color:#BBDEFB;font-size:14px;">Tasdiqlash kodi</p>
    </div>

    <!-- Body -->
    <div style="padding:32px;">
      <p style="color:#333;font-size:16px;margin:0 0 8px;">Salom, <b>${fullName}</b>! 👋</p>
      <p style="color:#666;font-size:14px;margin:0 0 24px;">
        Tizimga kirish uchun quyidagi tasdiqlash kodini kiriting:
      </p>

      <!-- Code box -->
      <div style="background:#E3F2FD;border:2px dashed #1565C0;border-radius:12px;padding:24px;text-align:center;margin:0 0 24px;">
        <div style="font-size:42px;font-weight:900;letter-spacing:12px;color:#1565C0;font-family:monospace;">${code}</div>
      </div>

      <p style="color:#666;font-size:13px;margin:0 0 8px;">⏱ Kod <b>10 daqiqa</b> ichida amal qiladi.</p>
      <p style="color:#666;font-size:13px;margin:0;">❗ Bu kodni hech kimga bermang!</p>
    </div>

    <!-- Footer -->
    <div style="background:#F5F5F5;padding:16px 32px;text-align:center;">
      <p style="color:#999;font-size:12px;margin:0;">
        HisobPro — Kichik tadbirkorlik uchun elektron hisob-faktura tizimi
      </p>
    </div>
  </div>
</body>
</html>`
    });
    return true;
  } catch (err) {
    console.error('❌ Email xatosi:', err.message);
    return false;
  }
};

// ─── Xush kelibsiz emaili ─────────────────────────────────────────────
const sendWelcomeEmail = async (email, fullName) => {
  try {
    if (!process.env.SMTP_USER) return false;
    await getTransporter().sendMail({
      from: `"HisobPro" <${process.env.SMTP_USER}>`,
      to: email,
      subject: `Xush kelibsiz, ${fullName}! — HisobPro`,
      html: `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#F0F7FF;font-family:Arial,sans-serif;">
  <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(21,101,192,0.12);">
    <div style="background:#1565C0;padding:28px 32px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:24px;">✅ HisobPro</h1>
    </div>
    <div style="padding:32px;">
      <h2 style="color:#1565C0;margin:0 0 16px;">Tabriklaymiz, ${fullName}! 🎉</h2>
      <p style="color:#666;">Siz HisobPro tizimiga muvaffaqiyatli kirdingiz.</p>
      <div style="background:#E3F2FD;border-radius:8px;padding:16px;margin:20px 0;">
        <p style="margin:4px 0;color:#333;">📊 Dashboard — biznes statistikasi</p>
        <p style="margin:4px 0;color:#333;">🧾 Hisob-faktura yaratish va PDF</p>
        <p style="margin:4px 0;color:#333;">📦 Ombor boshqaruvi</p>
        <p style="margin:4px 0;color:#333;">👥 Mijozlar bazasi</p>
        <p style="margin:4px 0;color:#333;">📈 Hisobotlar va grafiklar</p>
      </div>
    </div>
    <div style="background:#F5F5F5;padding:16px 32px;text-align:center;">
      <p style="color:#999;font-size:12px;margin:0;">HisobPro — Kichik tadbirkorlik uchun</p>
    </div>
  </div>
</body>
</html>`
    });
    return true;
  } catch (err) {
    console.error('❌ Welcome email xatosi:', err.message);
    return false;
  }
};

// ─── Qarzdorlik eslatmasi emaili ─────────────────────────────────────
const sendDebtAlertEmail = async (email, data) => {
  try {
    if (!process.env.SMTP_USER) return false;
    await getTransporter().sendMail({
      from: `"HisobPro" <${process.env.SMTP_USER}>`,
      to: email,
      subject: `${data.isOverdue ? '🔴 Muddati o\'tgan qarz' : '⚠️ Qarzdorlik eslatmasi'} — ${data.clientName}`,
      html: `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#F0F7FF;font-family:Arial,sans-serif;">
  <div style="max-width:480px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.1);">
    <div style="background:${data.isOverdue ? '#C62828' : '#E65100'};padding:28px 32px;text-align:center;">
      <h1 style="margin:0;color:#fff;font-size:22px;">
        ${data.isOverdue ? '🔴 Muddati o\'tgan qarz!' : '⚠️ Qarzdorlik eslatmasi'}
      </h1>
    </div>
    <div style="padding:32px;">
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:10px;color:#666;border-bottom:1px solid #eee;">👤 Mijoz</td>
            <td style="padding:10px;font-weight:bold;border-bottom:1px solid #eee;">${data.clientName}</td></tr>
        <tr><td style="padding:10px;color:#666;border-bottom:1px solid #eee;">💰 Qarz summasi</td>
            <td style="padding:10px;font-weight:bold;color:#C62828;border-bottom:1px solid #eee;">${Number(data.amount).toLocaleString()} so'm</td></tr>
        <tr><td style="padding:10px;color:#666;border-bottom:1px solid #eee;">📄 Faktura</td>
            <td style="padding:10px;border-bottom:1px solid #eee;">${data.invoiceNumber}</td></tr>
        <tr><td style="padding:10px;color:#666;">📅 To'lov muddati</td>
            <td style="padding:10px;">${data.dueDate || 'Belgilanmagan'}</td></tr>
      </table>
    </div>
    <div style="background:#F5F5F5;padding:16px;text-align:center;">
      <p style="color:#999;font-size:12px;margin:0;">HisobPro tizimi</p>
    </div>
  </div>
</body>
</html>`
    });
    return true;
  } catch (err) {
    console.error('❌ Debt email xatosi:', err.message);
    return false;
  }
};

module.exports = { sendVerifyCodeEmail, sendWelcomeEmail, sendDebtAlertEmail };
