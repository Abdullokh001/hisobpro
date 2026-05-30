const Joi = require('joi');

// ─── Uzbekiston telefon raqami pattern ───────────────────────────────
const phonePattern = /^(\+998|998)?[\s\-]?([0-9]{2})[\s\-]?([0-9]{3})[\s\-]?([0-9]{2})[\s\-]?([0-9]{2})$/;

// ─── To'liq ism validatsiyasi (kamida 2 so'z) ─────────────────────
const fullNamePattern = /^[a-zA-ZÀ-ÿа-яА-ЯёЁa-zA-Z'ʻ\s]{3,100}$/;

// ════════════════════════════════════════════════════════════
// REGISTER SCHEMA
// ════════════════════════════════════════════════════════════
const registerSchema = Joi.object({
  full_name: Joi.string()
    .pattern(fullNamePattern)
    .min(3)
    .max(100)
    .required()
    .messages({
      'string.empty': 'To\'liq ism kiritilishi shart',
      'string.min': 'Ism kamida 3 ta belgi bo\'lishi kerak',
      'string.max': 'Ism 100 ta belgidan oshmasligi kerak',
      'string.pattern.base': 'Iltimos, to\'liq ism va familyangizni kiriting',
      'any.required': 'To\'liq ism majburiy',
    }),

  email: Joi.string()
    .email({ tlds: { allow: false } })
    .lowercase()
    .max(150)
    .required()
    .messages({
      'string.empty': 'Email kiritilishi shart',
      'string.email': 'Email formati noto\'g\'ri (masalan: name@gmail.com)',
      'any.required': 'Email majburiy',
    }),

  phone: Joi.string()
    .pattern(phonePattern)
    .required()
    .messages({
      'string.empty': 'Telefon raqam kiritilishi shart',
      'string.pattern.base': 'Telefon raqam noto\'g\'ri formatda (masalan: +998901234567)',
      'any.required': 'Telefon raqam majburiy',
    }),

  password: Joi.string()
    .min(6)
    .max(128)
    .required()
    .messages({
      'string.empty': 'Parol kiritilishi shart',
      'string.min': 'Parol kamida 6 ta belgi bo\'lishi kerak',
      'string.max': 'Parol juda uzun',
      'any.required': 'Parol majburiy',
    }),

  verify_method: Joi.string()
    .valid('email', 'telegram')
    .default('email')
    .messages({
      'any.only': 'Tasdiqlash usuli faqat "email" yoki "telegram" bo\'lishi mumkin',
    }),

  telegram_chat_id: Joi.when('verify_method', {
    is: 'telegram',
    then: Joi.number().integer().positive().required().messages({
      'any.required': 'Telegram Chat ID majburiy (telegram orqali tasdiqlash uchun)',
      'number.base': 'Telegram Chat ID noto\'g\'ri',
    }),
    otherwise: Joi.optional(),
  }),
});

// ════════════════════════════════════════════════════════════
// LOGIN SCHEMA
// ════════════════════════════════════════════════════════════
const loginSchema = Joi.object({
  // Email yoki telefon orqali kirish
  identifier: Joi.string()
    .required()
    .messages({
      'string.empty': 'Email yoki telefon raqam kiritilishi shart',
      'any.required': 'Email yoki telefon raqam majburiy',
    }),

  password: Joi.string()
    .required()
    .messages({
      'string.empty': 'Parol kiritilishi shart',
      'any.required': 'Parol majburiy',
    }),

  verify_method: Joi.string()
    .valid('email', 'telegram')
    .default('email')
    .messages({
      'any.only': 'Tasdiqlash usuli faqat "email" yoki "telegram" bo\'lishi mumkin',
    }),
});

// ════════════════════════════════════════════════════════════
// VERIFY CODE SCHEMA
// ════════════════════════════════════════════════════════════
const verifyCodeSchema = Joi.object({
  user_id: Joi.string().uuid().required().messages({
    'any.required': 'User ID majburiy',
    'string.guid': 'User ID noto\'g\'ri formatda',
  }),

  code: Joi.string()
    .length(6)
    .pattern(/^\d+$/)
    .required()
    .messages({
      'string.empty': 'Tasdiqlash kodi kiritilishi shart',
      'string.length': 'Kod 6 ta raqamdan iborat bo\'lishi kerak',
      'string.pattern.base': 'Kod faqat raqamlardan iborat bo\'lishi kerak',
      'any.required': 'Tasdiqlash kodi majburiy',
    }),
});

// ════════════════════════════════════════════════════════════
// FORGOT PASSWORD SCHEMA
// ════════════════════════════════════════════════════════════
const forgotPasswordSchema = Joi.object({
  identifier: Joi.string().required().messages({
    'any.required': 'Email yoki telefon raqam majburiy',
  }),
  verify_method: Joi.string().valid('email', 'telegram').default('email'),
});

// ════════════════════════════════════════════════════════════
// RESET PASSWORD SCHEMA
// ════════════════════════════════════════════════════════════
const resetPasswordSchema = Joi.object({
  user_id: Joi.string().uuid().required(),
  code: Joi.string().length(6).pattern(/^\d+$/).required().messages({
    'string.length': 'Kod 6 ta raqamdan iborat bo\'lishi kerak',
  }),
  new_password: Joi.string().min(6).max(128).required().messages({
    'string.min': 'Yangi parol kamida 6 ta belgi bo\'lishi kerak',
    'any.required': 'Yangi parol majburiy',
  }),
  confirm_password: Joi.any()
    .valid(Joi.ref('new_password'))
    .required()
    .messages({
      'any.only': 'Parollar mos kelmadi',
      'any.required': 'Parolni tasdiqlash majburiy',
    }),
});

// ════════════════════════════════════════════════════════════
// CHANGE PASSWORD SCHEMA
// ════════════════════════════════════════════════════════════
const changePasswordSchema = Joi.object({
  current_password: Joi.string().required().messages({
    'any.required': 'Joriy parol majburiy',
  }),
  new_password: Joi.string().min(6).max(128).required().messages({
    'string.min': 'Yangi parol kamida 6 ta belgi bo\'lishi kerak',
  }),
  confirm_password: Joi.any()
    .valid(Joi.ref('new_password'))
    .required()
    .messages({
      'any.only': 'Parollar mos kelmadi',
    }),
});

// ════════════════════════════════════════════════════════════
// VALIDATOR MIDDLEWARE
// ════════════════════════════════════════════════════════════
const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,    // Barcha xatolarni bir vaqtda ko'rsat
      stripUnknown: true,   // Noma'lum fieldlarni olib tashlash
      convert: true,        // Avtomatik konversiya (string → number)
    });

    if (error) {
      const errors = error.details.map(d => ({
        field: d.path.join('.'),
        message: d.message,
      }));

      return res.status(400).json({
        success: false,
        message: errors[0].message, // Birinchi xato
        errors,                      // Barcha xatolar
      });
    }

    req.body = value; // Tozalangan ma'lumot
    next();
  };
};

module.exports = {
  validate,
  registerSchema,
  loginSchema,
  verifyCodeSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
};
