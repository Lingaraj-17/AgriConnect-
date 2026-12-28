const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Product = require('../models/Product');
const WorkerService = require('../models/WorkerService');
const { formatResponse } = require('../utils/helpers');
const { PLACE_COORDS, resolveCityCoords, isPlaceholderPune } = require('../utils/geocoder');

async function getCoords(city, state, location) {
  if (
    location?.coordinates &&
    location.coordinates[1] &&
    location.coordinates[0] &&
    !isPlaceholderPune(location.coordinates, city)
  ) {
    return [location.coordinates[1], location.coordinates[0]];
  }
  return resolveCityCoords(city, state);
}

/**
 * Keep the first marker at exact coordinates; apply a tiny deterministic ring offset
 * only when multiple markers share the exact same coordinate so pins never overlap invisibly.
 */
function placeMarkerCoords(lat, lng, seenCounts) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const idx = seenCounts.get(key) || 0;
  seenCounts.set(key, idx + 1);
  if (idx === 0) return [lat, lng];
  const angle = ((idx - 1) * 2 * Math.PI) / 6;
  const radius = 0.004 * (1 + Math.floor((idx - 1) / 6));
  return [lat + Math.sin(angle) * radius, lng + Math.cos(angle) * radius];
}

// GET /api/locations - Returns all geo-tagged farmers, workers, and produce for the map
router.get('/', async (req, res) => {
  try {
    const { role, city } = req.query;

    const [users, products, workers] = await Promise.all([
      User.find({ isActive: true }),
      Product.find({ isAvailable: true }).populate('farmer', 'name phone address location'),
      WorkerService.find({ isActive: true }).populate('worker', 'name phone address location'),
    ]);

    const locations = [];
    const seenCounts = new Map();
    const mappedWorkerUserIds = new Set();

    // Map Farmers
    for (const f of users.filter(u => u.role === 'farmer')) {
      const cityName = f.address?.city || f.location?.city || 'Chikkamagaluru';
      const stateName = f.address?.state || '';
      const [baseLat, baseLng] = await getCoords(cityName, stateName, f.location);
      const [lat, lng] = placeMarkerCoords(baseLat, baseLng, seenCounts);
      const farmerProducts = products.filter(p => (p.farmer?._id || p.farmer) === f._id);

      locations.push({
        id: f._id,
        name: f.name,
        role: 'farmer',
        city: cityName,
        state: stateName || 'India',
        lat,
        lng,
        phone: f.phone || '',
        farmSize: f.farmSize || '15 Acres',
        cropsGrown: f.cropsGrown || ['Wheat', 'Tomato'],
        itemCount: farmerProducts.length,
        items: farmerProducts.map(p => ({ id: p._id, title: p.title, price: p.price, unit: p.unit, category: p.category })),
        icon: '🌾',
        badgeClass: 'badge-green',
      });
    }

    // Map Worker Services
    for (const w of workers) {
      const workerUserId = w.worker?._id || w.worker;
      if (workerUserId) mappedWorkerUserIds.add(workerUserId);
      const cityName = w.location?.city || w.worker?.address?.city || 'Chikkamagaluru';
      const stateName = w.location?.state || w.worker?.address?.state || '';
      const [baseLat, baseLng] = await getCoords(cityName, stateName, w.worker?.location || w.location);
      const [lat, lng] = placeMarkerCoords(baseLat, baseLng, seenCounts);

      locations.push({
        id: w._id,
        name: w.worker?.name || w.title,
        role: 'worker',
        title: w.title,
        serviceType: w.serviceType,
        dailyRate: w.dailyRate,
        skills: w.skills || ['Tomato Cutting', 'Harvesting'],
        city: cityName,
        state: stateName || 'India',
        lat,
        lng,
        phone: w.worker?.phone || '',
        experience: w.experience || '5+ Years',
        icon: '👨‍🌾',
        badgeClass: 'badge-amber',
      });
    }

    // Map Registered Workers who do not yet have a WorkerService listing
    for (const wu of users.filter(u => u.role === 'worker' && !mappedWorkerUserIds.has(u._id))) {
      const cityName = wu.address?.city || wu.location?.city || 'Chikkamagaluru';
      const stateName = wu.address?.state || '';
      const [baseLat, baseLng] = await getCoords(cityName, stateName, wu.location);
      const [lat, lng] = placeMarkerCoords(baseLat, baseLng, seenCounts);

      locations.push({
        id: wu._id,
        name: wu.name,
        role: 'worker',
        title: wu.skills?.[0] || 'Agricultural Worker',
        serviceType: wu.skills?.[0] || 'cutting',
        dailyRate: wu.dailyRate || 450,
        skills: wu.skills || [],
        city: cityName,
        state: stateName || 'India',
        lat,
        lng,
        phone: wu.phone || '',
        experience: wu.experience || 'Experienced',
        icon: '👨‍🌾',
        badgeClass: 'badge-amber',
      });
    }

    // Map Buyers & Producers
    for (const b of users.filter(u => u.role === 'consumer' || u.role === 'producer')) {
      const cityName = b.address?.city || b.location?.city || 'Bengaluru';
      const stateName = b.address?.state || '';
      const [baseLat, baseLng] = await getCoords(cityName, stateName, b.location);
      const [lat, lng] = placeMarkerCoords(baseLat, baseLng, seenCounts);

      const sellerProducts = b.role === 'producer'
        ? products.filter(p => (p.farmer?._id || p.farmer) === b._id)
        : [];

      locations.push({
        id: b._id,
        name: b.name,
        role: b.role,
        city: cityName,
        state: stateName || 'India',
        lat,
        lng,
        companyName: b.companyName || (b.role === 'producer' ? 'Agro Processing' : 'Direct Consumer'),
        ...(b.role === 'producer' && {
          itemCount: sellerProducts.length,
          items: sellerProducts.map(p => ({ id: p._id, title: p.title, price: p.price, unit: p.unit, category: p.category })),
        }),
        icon: b.role === 'producer' ? '🏭' : '🛒',
        badgeClass: 'badge-blue',
      });
    }

    let filtered = locations;
    if (role && role !== 'all') {
      filtered = filtered.filter(l => l.role === role);
    }
    if (city && city !== 'all') {
      filtered = filtered.filter(l => l.city.toLowerCase().includes(city.toLowerCase()));
    }

    formatResponse(res, 200, true, 'Location data fetched for map', {
      locations: filtered,
      total: filtered.length,
      cities: Object.keys(PLACE_COORDS).map(c => c.charAt(0).toUpperCase() + c.slice(1)),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch map locations' });
  }
});

module.exports = router;
