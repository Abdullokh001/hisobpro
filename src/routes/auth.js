const router = require('express').Router();
const {
  register, verifyCode, resendCode,
  login, loginVerify,
  forgotPassword, resetPassword,
  getMe, changePassword,
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { validate, registerSchema, loginSchema,
        verifyCodeSchema, forgotPasswordSchema,
        resetPasswordSchema, changePasswordSchema } = require('../validators/auth.validator');

// ── Register ─────────────────────────────────────────────────────────
router.post('/register',         validate(registerSchema),      register);
router.post('/verify',           validate(verifyCodeSchema),    verifyCode);
router.post('/resend-code',      resendCode);

// ── Login ─────────────────────────────────────────────────────────────
router.post('/login',            validate(loginSchema),         login);
router.post('/login/verify',     validate(verifyCodeSchema),    loginVerify);

// ── Forgot / Reset Password ───────────────────────────────────────────
router.post('/forgot-password',  validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password',   validate(resetPasswordSchema),  resetPassword);

// ── Protected ─────────────────────────────────────────────────────────
router.get('/me',                protect, getMe);
router.put('/change-password',   protect, validate(changePasswordSchema), changePassword);

module.exports = router;
