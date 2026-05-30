const router = require('express').Router();
const { protect } = require('../middleware/auth');
const { getSettings, updateSettings, updateProfile } = require('../controllers/settingsController');

router.use(protect);
router.get('/', getSettings);
router.put('/', updateSettings);
router.put('/profile', updateProfile);

module.exports = router;
