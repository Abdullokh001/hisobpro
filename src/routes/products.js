const router = require('express').Router();
const { protect } = require('../middleware/auth');
const {
  getProducts, getProduct, createProduct, updateProduct, deleteProduct,
  getCategories, createCategory, getStockMovements
} = require('../controllers/productController');

router.use(protect);
router.get('/categories', getCategories);
router.post('/categories', createCategory);
router.get('/', getProducts);
router.post('/', createProduct);
router.get('/:id', getProduct);
router.put('/:id', updateProduct);
router.delete('/:id', deleteProduct);
router.get('/:id/movements', getStockMovements);

module.exports = router;
