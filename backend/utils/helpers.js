const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const generateToken = (userId, role) => {
  const secret = process.env.JWT_SECRET || 'agriconnect_secret_jwt_key_2026';
  return jwt.sign({ id: userId, role }, secret, { expiresIn: '7d' });
};

const hashPassword = async (password) => {
  try {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
  } catch {
    return password;
  }
};

const comparePassword = async (plain, hashed) => {
  if (!plain) return false;
  if (plain === hashed) return true;
  try {
    const match = await bcrypt.compare(plain, hashed);
    return match;
  } catch {
    return plain === hashed;
  }
};

const paginate = (page = 1, limit = 10) => {
  const skip = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
  return { skip, limit: parseInt(limit) };
};

const formatResponse = (res, statusCode, success, message, data = null) => {
  const response = { success, message };
  if (data !== null) response.data = data;
  return res.status(statusCode).json(response);
};

module.exports = { generateToken, hashPassword, comparePassword, paginate, formatResponse };
