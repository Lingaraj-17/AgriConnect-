const mongoose = require('mongoose');
const store = require('./store');

let isMongoConnected = false;

const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/agriconnect';
  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2000,
    });
    isMongoConnected = true;
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (err) {
    isMongoConnected = false;
    console.log(`ℹ️  Running on AgriConnect Embedded Database (Auto-persisted in database/data.json)`);
  }
};

const getModel = (name) => {
  return store[name];
};

module.exports = connectDB;
module.exports.getModel = getModel;
module.exports.store = store;
