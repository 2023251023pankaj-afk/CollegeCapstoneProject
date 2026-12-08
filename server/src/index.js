'use strict';

const config = require('./config');
const db = require('./config/db');
const { createApp } = require('./app');

async function start() {
  try {
    await db.connect();
    console.log('connected to MongoDB');
  } catch (error) {
    console.error('could not connect to MongoDB:', error.message);
    console.error(`  tried: ${config.mongoUri.replace(/\/\/[^@]*@/, '//***@')}`);
    console.error('  start a local mongod, or set MONGODB_URI to your Atlas connection string.');
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`FindYourCollege API listening on http://localhost:${config.port}`);
    console.log(`recommendation service: ${config.mlServiceUrl}`);
  });

  const shutdown = (signal) => {
    console.log(`\n${signal} received, shutting down`);
    server.close(async () => {
      await db.disconnect();
      process.exit(0);
    });
    // Do not hang forever if a connection refuses to close.
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
