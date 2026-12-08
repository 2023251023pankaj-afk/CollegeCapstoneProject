'use strict';

const mongoose = require('mongoose');
const config = require('./index');

mongoose.set('strictQuery', true);

async function connect() {
  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });
  return mongoose.connection;
}

async function disconnect() {
  await mongoose.disconnect();
}

function status() {
  // 0 disconnected, 1 connected, 2 connecting, 3 disconnecting
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
}

module.exports = { connect, disconnect, status, mongoose };
