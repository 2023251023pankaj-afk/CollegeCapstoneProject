'use strict';

/**
 * Minimal request logger.
 *
 * `morgan` would do this in one line, but keeping the dependency list to the
 * things that genuinely need a library matters more than the extra log formats
 * it offers. This way the API installs with nothing beyond express, mongoose,
 * jsonwebtoken, bcryptjs, cors and dotenv.
 *
 * Logs after the response finishes, so the status code and duration are real
 * rather than guessed at the start of the request.
 */

function level(status) {
  if (status >= 500) return 'ERROR';
  if (status >= 400) return 'WARN ';
  return 'INFO ';
}

function requestLogger({ enabled = true, log = console.log } = {}) {
  if (!enabled) return (req, res, next) => next();

  return function logRequest(req, res, next) {
    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
      log(
        `${new Date().toISOString()} ${level(res.statusCode)} ` +
          `${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`
      );
    });

    next();
  };
}

module.exports = { requestLogger, level };
