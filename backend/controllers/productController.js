const Product = require('../models/Product');
const { paginate, formatResponse } = require('../utils/helpers');
const { AppError } = require('../middleware/errorHandler');

exports.getProducts = async (req, res, next) => {
  try {
    const { category, minPrice, maxPrice, search, city, sortBy = 'createdAt', page = 1, limit = 12 } = req.query;
    const query = { isAvailable: true };

    if (category && category !== 'all') query.category = category;
    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = Number(minPrice);
      if (maxPrice) query.price.$lte = Number(maxPrice);
    }
    if (search) {
      query.$or = [
        { title: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
      ];
    }
    if (city) {
      query['location.city'] = new RegExp(city, 'i');
    }

    const { skip, limit: lim } = paginate(page, limit);
    const [products, total] = await Promise.all([
      Product.find(query).populate('farmer', 'name phone address location').sort({ [sortBy]: -1 }).skip(skip).limit(lim),
      Product.countDocuments(query),
    ]);

    formatResponse(res, 200, true, 'Products retrieved successfully', {
      products,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / lim) || 1,
    });
  } catch (err) {
    next(err);
  }
};

exports.getProductById = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id).populate('farmer', 'name phone address location');
    if (!product) return next(new AppError('Product not found', 404));
    formatResponse(res, 200, true, 'Product fetched', product);
  } catch (err) {
    next(err);
  }
};

exports.createProduct = async (req, res, next) => {
  try {
    const { title, category, price, unit, quantity, description, isOrganic, isAvailable, city } = req.body;
    if (!title || !category || !price) {
      return next(new AppError('Title, category, and price are required', 400));
    }

    const parsedQty = quantity === undefined || quantity === '' ? 10 : Number(quantity);
    const product = await Product.create({
      title: String(title).trim(),
      category,
      price: Number(price),
      unit: unit || 'kg',
      quantity: Number.isNaN(parsedQty) ? 10 : parsedQty,
      description: description || '',
      farmer: req.user._id || req.user.id,
      location: { city: city || req.user.address?.city || 'India', state: req.user.address?.state || '' },
      isAvailable: isAvailable === undefined ? true : Boolean(isAvailable),
      isOrganic: Boolean(isOrganic),
      rating: 4.8,
    });

    formatResponse(res, 201, true, 'Product listed successfully', product);
  } catch (err) {
    next(err);
  }
};

exports.updateProduct = async (req, res, next) => {
  try {
    const existing = await Product.findById(req.params.id);
    if (!existing) return next(new AppError('Product not found', 404));

    const userId = String(req.user._id || req.user.id);
    const ownerId = String(existing.farmer?._id || existing.farmer || '');
    if (req.user.role !== 'admin' && ownerId !== userId) {
      return next(new AppError('Not authorized to update this product', 403));
    }

    const updates = {};
    if (req.body.title !== undefined) updates.title = String(req.body.title).trim();
    if (req.body.category !== undefined) updates.category = req.body.category;
    if (req.body.price !== undefined) updates.price = Number(req.body.price);
    if (req.body.unit !== undefined) updates.unit = req.body.unit;
    if (req.body.quantity !== undefined) updates.quantity = Number(req.body.quantity);
    if (req.body.description !== undefined) updates.description = String(req.body.description);
    if (req.body.isOrganic !== undefined) updates.isOrganic = Boolean(req.body.isOrganic);
    if (req.body.isAvailable !== undefined) updates.isAvailable = Boolean(req.body.isAvailable);
    if (req.body.city !== undefined) {
      updates.location = {
        ...(existing.location || {}),
        city: String(req.body.city).trim() || existing.location?.city || 'India',
      };
    }

    const updated = await Product.findByIdAndUpdate(req.params.id, updates);
    formatResponse(res, 200, true, 'Product updated successfully', updated);
  } catch (err) {
    next(err);
  }
};

exports.deleteProduct = async (req, res, next) => {
  try {
    const existing = await Product.findById(req.params.id);
    if (!existing) return next(new AppError('Product not found', 404));

    const userId = String(req.user._id || req.user.id);
    const ownerId = String(existing.farmer?._id || existing.farmer || '');
    if (req.user.role !== 'admin' && ownerId !== userId) {
      return next(new AppError('Not authorized to delete this product', 403));
    }

    await Product.findByIdAndDelete(req.params.id);
    formatResponse(res, 200, true, 'Product deleted successfully');
  } catch (err) {
    next(err);
  }
};

exports.getMyProducts = async (req, res, next) => {
  try {
    const sellerId = req.user._id || req.user.id;
    const products = await Product.find({ farmer: sellerId }).sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'Products retrieved successfully', products);
  } catch (err) {
    next(err);
  }
};
