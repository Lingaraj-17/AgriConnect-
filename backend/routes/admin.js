const express = require('express');
const router = express.Router();
const { verifyToken, checkRole } = require('../middleware/auth');
const User = require('../models/User');
const Product = require('../models/Product');
const WorkerService = require('../models/WorkerService');
const Order = require('../models/Order');
const { paginate, formatResponse } = require('../utils/helpers');

router.use(verifyToken, checkRole('admin'));

router.get('/stats', async (req, res, next) => {
  try {
    const [totalUsers, totalProducts, totalWorkers, totalOrders, farmers, workers, consumers, producers] = await Promise.all([
      User.countDocuments(),
      Product.countDocuments({ isAvailable: true }),
      WorkerService.countDocuments({ isActive: true }),
      Order.countDocuments(),
      User.countDocuments({ role: 'farmer' }),
      User.countDocuments({ role: 'worker' }),
      User.countDocuments({ role: 'consumer' }),
      User.countDocuments({ role: 'producer' }),
    ]);

    formatResponse(res, 200, true, 'Admin platform stats retrieved', {
      totalUsers,
      totalProducts,
      totalWorkers,
      totalOrders,
      farmers,
      workers,
      consumers: consumers + producers,
      producers,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const { role, page = 1, limit = 20 } = req.query;
    const q = role ? { role } : {};
    const { skip, limit: lim } = paginate(page, limit);

    const [users, total] = await Promise.all([
      User.find(q).sort({ createdAt: -1 }).skip(skip).limit(lim),
      User.countDocuments(q),
    ]);

    const sanitizedUsers = users.map(u => {
      const copy = { ...u };
      delete copy.password;
      delete copy.plainPassword;
      return copy;
    });

    formatResponse(res, 200, true, 'User records fetched', { users: sanitizedUsers, total });
  } catch (err) {
    next(err);
  }
});

router.put('/users/:id/status', async (req, res, next) => {
  try {
    const { isActive } = req.body;
    const updated = await User.findByIdAndUpdate(req.params.id, { isActive });
    formatResponse(res, 200, true, 'User status modified', updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:id', async (req, res, next) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    formatResponse(res, 200, true, 'User removed from system');
  } catch (err) {
    next(err);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const { skip, limit: lim } = paginate(page, limit);
    const [products, total] = await Promise.all([
      Product.find().populate('farmer', 'name phone').sort({ createdAt: -1 }).skip(skip).limit(lim),
      Product.countDocuments(),
    ]);
    formatResponse(res, 200, true, 'Products for moderation', { products, total });
  } catch (err) {
    next(err);
  }
});

router.delete('/products/:id', async (req, res, next) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    formatResponse(res, 200, true, 'Product deleted by admin');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
