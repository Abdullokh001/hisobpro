const router = require('express').Router();
const { protect } = require('../middleware/auth');
const { getInvoices, getInvoice, createInvoice, updateStatus, addPayment, generatePDF } = require('../controllers/invoiceController');

router.use(protect);
router.get('/', getInvoices);
router.post('/', createInvoice);
router.get('/:id', getInvoice);
router.put('/:id/status', updateStatus);
router.post('/:id/payment', addPayment);
router.get('/:id/pdf', generatePDF);

module.exports = router;
