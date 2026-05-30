const TelegramBot = require('node-telegram-bot-api');

let bot = null;

// Bot yaratish — polling bilan (webhook o'rniga)
const initBot = () => {
  if (bot) return bot;
  
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.warn('⚠️  TELEGRAM_BOT_TOKEN .env da yo\'q!');
    return null;
  }

  bot = new TelegramBot(token, { polling: true });

  // /start komandasi
  bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    const firstName = msg.from.first_name || 'Do\'st';
    
    bot.sendMessage(chatId,
      `👋 Salom, <b>${firstName}</b>!\n\n` +
      `🔐 <b>HisobPro</b> tizimiga xush kelibsiz!\n\n` +
      `Sizning <b>Telegram Chat ID</b> ingiz:\n\n` +
      `<code>${chatId}</code>\n\n` +
      `📋 Bu raqamni ro'yxatdan o'tishda "Telegram Chat ID" maydoniga kiriting.\n\n` +
      `Keyin tasdiqlash kodi shu yerga keladi ✅`,
      { parse_mode: 'HTML' }
    );
  });

  // /help komandasi
  bot.onText(/\/help/, (msg) => {
    bot.sendMessage(msg.chat.id,
      `ℹ️ <b>HisobPro Bot yordami</b>\n\n` +
      `📌 <b>/start</b> — Chat ID ni olish\n` +
      `📌 <b>/id</b> — Chat ID ni qayta ko'rish\n\n` +
      `Muammo bo'lsa, administrator bilan bog'laning.`,
      { parse_mode: 'HTML' }
    );
  });

  // /id komandasi
  bot.onText(/\/id/, (msg) => {
    bot.sendMessage(msg.chat.id,
      `🆔 Sizning Chat ID: <code>${msg.chat.id}</code>`,
      { parse_mode: 'HTML' }
    );
  });

  bot.on('polling_error', (err) => {
    console.error('❌ Telegram polling xatosi:', err.message);
  });

  console.log('✅ Telegram bot ishga tushdi (polling)');
  return bot;
};

// Xabar yuborish
const sendMessage = async (chatId, text) => {
  try {
    const b = bot || initBot();
    if (!b) return false;
    await b.sendMessage(String(chatId), text, { parse_mode: 'HTML' });
    return true;
  } catch (err) {
    console.error('❌ Telegram xabar xatosi:', err.message);
    return false;
  }
};

// Verify kodi yuborish
const sendVerifyCode = async (chatId, code, fullName) => {
  const text =
    `🔐 <b>HisobPro — Tasdiqlash kodi</b>\n\n` +
    `Salom, <b>${fullName}</b>! 👋\n\n` +
    `Sizning tasdiqlash kodingiz:\n\n` +
    `<code>${code}</code>\n\n` +
    `⏱ Kod <b>10 daqiqa</b> ichida amal qiladi\n` +
    `❗ Bu kodni hech kimga bermang!\n\n` +
    `━━━━━━━━━━━━━━━\n` +
    `<i>HisobPro — Kichik tadbirkorlik uchun</i>`;
  return await sendMessage(chatId, text);
};

// Xush kelibsiz xabari
const sendWelcome = async (chatId, fullName) => {
  const text =
    `✅ <b>Tabriklaymiz, ${fullName}!</b>\n\n` +
    `HisobPro tizimiga muvaffaqiyatli kirdingiz! 🎉\n\n` +
    `<b>Imkoniyatlar:</b>\n` +
    `📊 Dashboard — biznes statistikasi\n` +
    `🧾 Hisob-faktura yaratish\n` +
    `📦 Ombor boshqaruvi\n` +
    `👥 Mijozlar bazasi\n` +
    `📈 Hisobotlar va grafiklar\n\n` +
    `━━━━━━━━━━━━━━━\n` +
    `<i>HisobPro tizimi</i>`;
  return await sendMessage(chatId, text);
};

// Qarzdorlik eslatmasi
const sendDebtAlert = async (chatId, data) => {
  const text =
    `${data.isOverdue ? '🔴' : '⚠️'} <b>Qarzdorlik eslatmasi</b>\n\n` +
    `👤 Mijoz: <b>${data.clientName}</b>\n` +
    `💰 Qarz: <b>${Number(data.amount).toLocaleString()} so'm</b>\n` +
    `📄 Faktura: <b>${data.invoiceNumber}</b>\n` +
    `📅 Muddati: <b>${data.dueDate || 'Belgilanmagan'}</b>\n\n` +
    `${data.isOverdue ? '🔴 <b>MUDDATI O\'TGAN!</b>' : '🟡 Muddati yaqinlashmoqda'}\n\n` +
    `━━━━━━━━━━━━━━━\n` +
    `<i>HisobPro tizimi</i>`;
  return await sendMessage(chatId, text);
};

module.exports = { initBot, sendVerifyCode, sendWelcome, sendDebtAlert };
