
const path = require('path');
const express = require('express');
const cors = require('cors');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { errorHandler } = require('./middleware/errorHandler');

const app = express();
const frontendDir = path.join(__dirname, '..', 'frontend');

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'AgriConnect Backend is Running!'
    });
});

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/locations', require('./routes/locations'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/search', require('./routes/search'));
app.use('/api/weather', require('./routes/weather'));
app.use('/api/workers', require('./routes/workers'));

// API 404 Handler
app.use('/api', (req, res) => {
    res.status(404).json({
        success: false,
        message: 'API route not found'
    });
});

// Serve Frontend Static Files
app.use(express.static(frontendDir));

// Error Handler
app.use(errorHandler);

// Start Server
const PORT = process.env.PORT || 5000;

app.listen(PORT, (err) => {
    if (err) {
        console.error(`Failed to start server on port ${PORT}:`, err.message);
        process.exit(1);
    }
    console.log(`AgriConnect server running on http://localhost:${PORT}`);
});
