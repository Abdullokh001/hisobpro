const router = require('express').Router();
const { protect } = require('../middleware/auth');
const { getDashboard, getSalesReport, getStockReport, getClientsReport } = require('../controllers/reportController');

router.use(protect);
router.get('/dashboard', getDashboard);
router.get('/sales', getSalesReport);
router.get('/stock', getStockReport);
router.get('/clients', getClientsReport);

module.exports = router;
