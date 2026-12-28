const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const Order = require('../models/Order');
const Product = require('../models/Product');
const { formatResponse } = require('../utils/helpers');
const { AppError } = require('../middleware/errorHandler');

const VALID_STATUSES = ['pending', 'confirmed', 'rejected', 'out_for_delivery', 'delivered', 'cancelled'];

router.post('/', verifyToken, async (req, res, next) => {
  try {
    const { productId, quantity, deliveryAddress } = req.body;
    if (!productId) {
      return next(new AppError('Product ID is required', 400));
    }

    const product = await Product.findById(productId).populate('farmer', 'name role');
    if (!product) return next(new AppError('Product not found', 404));

    const sellerId = product.farmer?._id || product.farmer;
    const sellerName = product.farmer?.name || 'Seller';
    const qty = Number(quantity) || 1;
    const totalPrice = product.price * qty;

    const order = await Order.create({
      product: product._id,
      productTitle: product.title,
      buyer: req.user._id || req.user.id,
      buyerName: req.user.name,
      seller: sellerId,
      sellerName,
      quantity: qty,
      unit: product.unit || 'kg',
      unitPrice: product.price,
      totalPrice,
      status: 'pending',
      deliveryAddress: deliveryAddress || req.user.address?.street || 'Customer Address',
      deliveryPartner: '',
      deliveryDate: '',
      trackingId: '',
      deliveryNotes: '',
    });

    formatResponse(res, 201, true, 'Order placed successfully', order);
  } catch (err) {
    next(err);
  }
});

router.get('/my-orders', verifyToken, async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const orders = await Order.find({ buyer: userId }).populate('product seller', 'title name phone').sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'Buyer orders fetched', orders);
  } catch (err) {
    next(err);
  }
});

router.get('/my-sales', verifyToken, async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const orders = await Order.find({ seller: userId }).populate('product buyer', 'title name phone address').sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'Seller orders fetched', orders);
  } catch (err) {
    next(err);
  }
});

router.get('/sales-report', verifyToken, async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const orders = await Order.find({ seller: userId }).sort({ createdAt: -1 });

    const counts = {
      total: orders.length,
      pending: 0,
      confirmed: 0,
      out_for_delivery: 0,
      delivered: 0,
      rejected: 0,
      cancelled: 0,
    };

    let totalSales = 0;
    let completedSales = 0;
    let totalUnitsSold = 0;
    const byProductMap = new Map();

    for (const o of orders) {
      const st = o.status || 'pending';
      if (counts[st] !== undefined) counts[st] += 1;

      const amount = Number(o.totalPrice) || 0;
      const qty = Number(o.quantity) || 0;
      const isActiveSale = st !== 'rejected' && st !== 'cancelled';

      if (isActiveSale) {
        totalSales += amount;
        totalUnitsSold += qty;
      }
      if (st === 'delivered') {
        completedSales += amount;
      }

      const prodKey = o.productTitle || o.product || 'Produce';
      const entry = byProductMap.get(prodKey) || {
        productTitle: prodKey,
        unit: o.unit || 'kg',
        ordersCount: 0,
        completedCount: 0,
        unitsSold: 0,
        revenue: 0,
      };
      entry.ordersCount += 1;
      if (st === 'delivered') entry.completedCount += 1;
      if (isActiveSale) {
        entry.unitsSold += qty;
        entry.revenue += amount;
      }
      byProductMap.set(prodKey, entry);
    }

    const byProduct = Array.from(byProductMap.values()).sort((a, b) => b.revenue - a.revenue);

    formatResponse(res, 200, true, 'Sales report fetched', {
      totalSales,
      completedSales,
      totalUnitsSold,
      counts,
      byProduct,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/status', verifyToken, async (req, res, next) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (!existing) return next(new AppError('Order not found', 404));

    const userId = String(req.user._id || req.user.id);
    const sellerId = String(existing.seller?._id || existing.seller || '');
    if (req.user.role !== 'admin' && sellerId !== userId) {
      return next(new AppError('Not authorized to update this order', 403));
    }

    const { status, deliveryPartner, deliveryDate, trackingId, deliveryNotes } = req.body;
    const updates = {};

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return next(new AppError('Invalid order status', 400));
      }
      updates.status = status;
    }
    if (deliveryPartner !== undefined) updates.deliveryPartner = String(deliveryPartner).trim();
    if (deliveryDate !== undefined) updates.deliveryDate = String(deliveryDate).trim();
    if (trackingId !== undefined) updates.trackingId = String(trackingId).trim();
    if (deliveryNotes !== undefined) updates.deliveryNotes = String(deliveryNotes).trim();

    if (Object.keys(updates).length === 0) {
      return next(new AppError('No update fields provided', 400));
    }

    const order = await Order.findByIdAndUpdate(req.params.id, updates);
    formatResponse(res, 200, true, 'Order updated successfully', order);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
