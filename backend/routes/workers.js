const express = require('express');
const router = express.Router();
const { verifyToken, checkRole } = require('../middleware/auth');
const WorkerService = require('../models/WorkerService');
const { paginate, formatResponse } = require('../utils/helpers');
const { AppError } = require('../middleware/errorHandler');

router.get('/', async (req, res, next) => {
  try {
    const { serviceType, minRate, maxRate, search, city, page = 1, limit = 12 } = req.query;
    const q = { isActive: true };

    if (serviceType && serviceType !== 'all') {
      q.serviceType = serviceType;
    }
    if (minRate || maxRate) {
      q.dailyRate = {};
      if (minRate) q.dailyRate.$gte = Number(minRate);
      if (maxRate) q.dailyRate.$lte = Number(maxRate);
    }
    if (search) {
      q.$or = [
        { title: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
        { skills: new RegExp(search, 'i') },
      ];
    }
    if (city) {
      q['location.city'] = new RegExp(city, 'i');
    }

    const { skip, limit: lim } = paginate(page, limit);
    const [workers, total] = await Promise.all([
      WorkerService.find(q).populate('worker', 'name phone address location').sort({ createdAt: -1 }).skip(skip).limit(lim),
      WorkerService.countDocuments(q),
    ]);

    formatResponse(res, 200, true, 'Worker services fetched', {
      workers,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / lim) || 1,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/my-services', verifyToken, checkRole('worker'), async (req, res, next) => {
  try {
    const workerId = req.user._id || req.user.id;
    const services = await WorkerService.find({ worker: workerId }).sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'My services retrieved', services);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const service = await WorkerService.findById(req.params.id).populate('worker', 'name phone address location');
    if (!service) return next(new AppError('Worker service not found', 404));
    formatResponse(res, 200, true, 'Service fetched', service);
  } catch (err) {
    next(err);
  }
});

router.post('/', verifyToken, checkRole('worker'), async (req, res, next) => {
  try {
    const { title, serviceType, description, dailyRate, experience, skills, city } = req.body;
    if (!title || !dailyRate) {
      return next(new AppError('Title and daily rate are required', 400));
    }

    const service = await WorkerService.create({
      worker: req.user._id || req.user.id,
      title,
      serviceType: serviceType || 'cutting',
      description: description || '',
      dailyRate: Number(dailyRate),
      experience: experience || '3 Years',
      skills: Array.isArray(skills) ? skills : (skills || '').split(',').map(s => s.trim()),
      location: { city: city || req.user.address?.city || 'India', state: req.user.address?.state || '' },
      availability: 'Available Daily',
      isActive: true,
      rating: 4.9,
      completedJobs: 0,
    });

    formatResponse(res, 201, true, 'Worker service published', service);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', verifyToken, checkRole('worker', 'admin'), async (req, res, next) => {
  try {
    const updated = await WorkerService.findByIdAndUpdate(req.params.id, req.body);
    if (!updated) return next(new AppError('Service not found', 404));
    formatResponse(res, 200, true, 'Service updated', updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', verifyToken, checkRole('worker', 'admin'), async (req, res, next) => {
  try {
    const deleted = await WorkerService.findByIdAndDelete(req.params.id);
    if (!deleted) return next(new AppError('Service not found', 404));
    formatResponse(res, 200, true, 'Service deleted');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
