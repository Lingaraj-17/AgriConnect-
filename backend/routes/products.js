const express = require('express');
const router = express.Router();
const { verifyToken, checkRole } = require('../middleware/auth');
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getMyProducts,
} = require('../controllers/productController');

router.get('/', getProducts);
router.get('/my-products', verifyToken, checkRole('farmer', 'producer'), getMyProducts);
router.get('/:id', getProductById);
router.post('/', verifyToken, checkRole('farmer', 'producer'), createProduct);
router.put('/:id', verifyToken, checkRole('farmer', 'producer', 'admin'), updateProduct);
router.delete('/:id', verifyToken, checkRole('farmer', 'producer', 'admin'), deleteProduct);

module.exports = router;
