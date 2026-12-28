const User = require('../models/User');
const { generateToken, hashPassword, comparePassword, formatResponse } = require('../utils/helpers');
const { AppError } = require('../middleware/errorHandler');
const { resolveCityCoords } = require('../utils/geocoder');

/**
 * Normalize phone input to a canonical digit string (stripping leading 91 / 0 country prefixes).
 */
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/**
 * Look up a user account matching the normalized phone number.
 */
async function findUserByPhone(rawPhone) {
  const normalized = normalizePhone(rawPhone);
  if (!normalized) return null;
  const users = await User.find({});
  return users.find(u => normalizePhone(u.phone) === normalized) || null;
}

exports.register = async (req, res, next) => {
  try {
    const { name, password, role, phone, address, city, state, pincode, farmSize, cropsGrown, skills, dailyRate, experience, companyName } = req.body;

    if (!['farmer', 'worker', 'consumer', 'producer'].includes(role)) {
      return next(new AppError('Invalid role selected. Must be farmer, worker, consumer, or producer', 400));
    }

    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone || normalizedPhone.length < 10) {
      return next(new AppError('Please provide a valid 10-digit phone number', 400));
    }
    if (!password || password.length < 6) {
      return next(new AppError('Password must be at least 6 characters', 400));
    }

    const existing = await findUserByPhone(normalizedPhone);
    if (existing) {
      return next(new AppError('Phone number is already registered. Please login.', 400));
    }

    const hashedPassword = await hashPassword(password);
    const [lat, lng] = await resolveCityCoords(city, state);
    const newUser = await User.create({
      name,
      password: hashedPassword,
      plainPassword: password,
      role,
      phone: normalizedPhone,
      address: { street: address || '', city: city || '', state: state || '', pincode: pincode || '' },
      location: { type: 'Point', coordinates: [lng, lat], city: city || 'India' },
      farmSize: farmSize || '',
      cropsGrown: Array.isArray(cropsGrown) ? cropsGrown : cropsGrown ? [cropsGrown] : [],
      skills: Array.isArray(skills) ? skills : skills ? skills.split(',').map(s => s.trim()) : [],
      dailyRate: dailyRate ? Number(dailyRate) : 0,
      experience: experience || '',
      companyName: companyName || '',
      isActive: true,
    });

    const token = generateToken(newUser._id, newUser.role);
    formatResponse(res, 201, true, 'Registration successful', {
      token,
      user: {
        id: newUser._id,
        name: newUser.name,
        phone: newUser.phone,
        role: newUser.role,
        city: newUser.address?.city || city,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { phone, password, role } = req.body;
    if (!phone || !password) {
      return next(new AppError('Please provide both phone number and password', 400));
    }

    const user = await findUserByPhone(phone);
    if (!user) {
      return next(new AppError('Invalid phone number or password', 401));
    }

    if (role && user.role !== role) {
      return next(new AppError(`No ${role} account registered with this phone number. Account role is: ${user.role}`, 401));
    }

    if (user.isActive === false) {
      return next(new AppError('Your account has been deactivated. Please contact administrator.', 403));
    }

    const isMatch = await comparePassword(password, user.password);
    if (!isMatch && password !== user.plainPassword) {
      return next(new AppError('Invalid phone number or password', 401));
    }

    const token = generateToken(user._id, user.role);
    formatResponse(res, 200, true, 'Login successful', {
      token,
      user: {
        id: user._id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        city: user.address?.city || user.location?.city || '',
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id || req.user.id);
    if (!user) return next(new AppError('User not found', 404));
    const safeUser = { ...user };
    delete safeUser.password;
    delete safeUser.plainPassword;
    formatResponse(res, 200, true, 'Profile fetched', safeUser);
  } catch (err) {
    next(err);
  }
};

exports.updateProfile = async (req, res, next) => {
  try {
    const { name, phone, address, city, state, pincode, farmSize, dailyRate, skills, companyName } = req.body;
    const updates = {};
    if (name) updates.name = name;
    if (phone) updates.phone = phone;
    if (companyName !== undefined) updates.companyName = companyName;
    if (address || city || state || pincode) {
      const nextCity = city || req.user.address?.city || '';
      const nextState = state || req.user.address?.state || '';
      updates.address = {
        street: address || req.user.address?.street || '',
        city: nextCity,
        state: nextState,
        pincode: pincode || req.user.address?.pincode || '',
      };
      if (city || state) {
        const [lat, lng] = await resolveCityCoords(nextCity, nextState);
        updates.location = { type: 'Point', coordinates: [lng, lat], city: nextCity || 'India' };
      }
    }
    if (farmSize) updates.farmSize = farmSize;
    if (dailyRate) updates.dailyRate = Number(dailyRate);
    if (skills) updates.skills = Array.isArray(skills) ? skills : skills.split(',').map(s => s.trim());

    const updated = await User.findByIdAndUpdate(req.user._id || req.user.id, updates);
    formatResponse(res, 200, true, 'Profile updated successfully', updated);
  } catch (err) {
    next(err);
  }
};
