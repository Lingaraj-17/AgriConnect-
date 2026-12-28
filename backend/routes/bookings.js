const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const Booking = require('../models/Booking');
const WorkerService = require('../models/WorkerService');
const User = require('../models/User');
const { formatResponse } = require('../utils/helpers');
const { AppError } = require('../middleware/errorHandler');

const VALID_STATUSES = ['pending', 'confirmed', 'rejected', 'completed', 'cancelled'];

// POST /api/bookings - Create a real booking request for a farm worker
router.post('/', verifyToken, async (req, res, next) => {
  try {
    const { workerServiceId, workerTitle, dailyRate, days, notes, location } = req.body;
    if (!workerServiceId) {
      return next(new AppError('Worker ID is required', 400));
    }

    const numDays = Math.max(1, Number(days) || 1);
    let workerUserId = null;
    let workerName = 'Farm Worker';
    let serviceTitle = workerTitle || 'Farm Labor Service';
    let rate = Number(dailyRate) || 0;
    let jobLocation = location || '';
    let resolvedServiceId = workerServiceId;

    const service = await WorkerService.findById(workerServiceId).populate('worker', 'name phone address');
    if (service) {
      workerUserId = service.worker?._id || service.worker;
      workerName = service.worker?.name || service.title || 'Farm Worker';
      serviceTitle = service.title || serviceTitle;
      rate = Number(service.dailyRate) || rate;
      jobLocation = jobLocation || service.location?.city || service.worker?.address?.city || '';
      resolvedServiceId = service._id;
    } else {
      const workerUser = await User.findById(workerServiceId);
      if (!workerUser) {
        return next(new AppError('Worker not found', 404));
      }
      workerUserId = workerUser._id;
      workerName = workerUser.name || 'Farm Worker';
      serviceTitle = workerTitle || workerUser.skills?.[0] || 'Farm Labor Service';
      rate = rate || Number(workerUser.dailyRate) || 450;
      jobLocation = jobLocation || workerUser.address?.city || '';
      resolvedServiceId = '';
    }

    const estimatedWage = rate * numDays;

    const booking = await Booking.create({
      worker: workerUserId,
      workerName,
      workerService: resolvedServiceId,
      serviceTitle,
      client: req.user._id || req.user.id,
      clientName: req.user.name || 'Client',
      clientRole: req.user.role || 'farmer',
      clientPhone: req.user.phone || '',
      dailyRate: rate,
      days: numDays,
      estimatedWage,
      notes: String(notes || '').trim(),
      location: String(jobLocation || req.user.address?.city || '').trim(),
      status: 'pending',
    });

    formatResponse(res, 201, true, 'Booking request sent successfully', booking);
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings/my-bookings - Incoming bookings for the logged-in worker
router.get('/my-bookings', verifyToken, async (req, res, next) => {
  try {
    const userId = String(req.user._id || req.user.id);
    const bookings = await Booking.find({ worker: userId })
      .populate('client', 'name phone role address')
      .sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'Worker bookings fetched', bookings);
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings/sent - Bookings requested by the logged-in farmer/client
router.get('/sent', verifyToken, async (req, res, next) => {
  try {
    const userId = String(req.user._id || req.user.id);
    const bookings = await Booking.find({ client: userId })
      .populate('worker', 'name phone address')
      .sort({ createdAt: -1 });
    formatResponse(res, 200, true, 'Sent bookings fetched', bookings);
  } catch (err) {
    next(err);
  }
});

// PUT /api/bookings/:id/status - Accept, reject, complete, or cancel a booking
router.put('/:id/status', verifyToken, async (req, res, next) => {
  try {
    const existing = await Booking.findById(req.params.id);
    if (!existing) return next(new AppError('Booking not found', 404));

    const userId = String(req.user._id || req.user.id);
    const workerId = String(existing.worker?._id || existing.worker || '');
    const clientId = String(existing.client?._id || existing.client || '');

    const { status } = req.body;
    if (!status || !VALID_STATUSES.includes(status)) {
      return next(new AppError('Valid booking status is required', 400));
    }

    if (req.user.role !== 'admin') {
      const isWorker = workerId === userId;
      const isClientCancelling = clientId === userId && status === 'cancelled';
      if (!isWorker && !isClientCancelling) {
        return next(new AppError('Not authorized to update this booking', 403));
      }
    }

    const updated = await Booking.findByIdAndUpdate(req.params.id, { status });
    formatResponse(res, 200, true, 'Booking status updated', updated);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
