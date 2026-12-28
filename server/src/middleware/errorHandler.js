'use strict';

const config = require('../config');

/** Wraps async route handlers so rejected promises reach the error handler. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res) {
  res.status(404).json({ error: `No route for ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, next) {
  // Part of the answer has gone out already, so all that is left is to let
  // Express close the connection. Writing a second answer would throw.
  if (res.headersSent) return next(err);

  // Duplicate key: the only one worth a friendly message is the email index.
  if (err.code === 11000) {
    const isEmail = Object.keys(err.keyPattern || {}).includes('email');
    return res.status(409).json({
      error: isEmail ? 'That email is already registered' : 'That has already been saved',
    });
  }

  if (err.name === 'ValidationError' && err.errors) {
    // Mongoose schema validation
    return res.status(422).json({
      error: 'Validation failed',
      details: Object.fromEntries(
        Object.entries(err.errors).map(([field, detail]) => [field, detail.message])
      ),
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid value for ${err.path}` });
  }

  const status = err.status || 500;
  if (status >= 500) {
    console.error('[error]', err);
  }

  return res.status(status).json({
    error: status >= 500 && config.env === 'production' ? 'Internal server error' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
}

module.exports = { asyncHandler, notFound, errorHandler };
