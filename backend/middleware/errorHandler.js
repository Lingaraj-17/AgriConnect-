class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'Field';
    message = `${field.charAt(0).toUpperCase() + field.slice(1)} already exists`;
    statusCode = 400;
  }

  if (err.name === 'ValidationError') {
    message = Object.values(err.errors || {}).map(e => e.message).join(', ');
    statusCode = 400;
  }

  if (err.name === 'JsonWebTokenError') { message = 'Invalid authentication token'; statusCode = 401; }
  if (err.name === 'TokenExpiredError') { message = 'Token expired. Please login again.'; statusCode = 401; }

  res.status(statusCode).json({
    success: false,
    message,
  });
};

module.exports = { AppError, errorHandler };
