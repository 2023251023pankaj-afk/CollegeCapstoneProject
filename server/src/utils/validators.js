'use strict';

/**
 * Small dependency-free validation helpers.
 *
 * Deliberately hand-rolled rather than pulling in a schema library: the API
 * surface is small, the rules are easy to read, and every one of them is unit
 * tested in tests/validators.test.js.
 */

class ValidationError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'ValidationError';
    this.status = 422;
    this.details = details;
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isEmail(value) {
  return typeof value === 'string' && EMAIL_PATTERN.test(value.trim());
}

/**
 * Password rules: at least 8 characters with a letter and a digit. Long enough
 * to matter, simple enough that students actually get through signup.
 */
function passwordProblem(value) {
  if (typeof value !== 'string' || value.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return 'Password must contain at least one letter and one digit';
  }
  return null;
}

function requireFields(body, fields) {
  const missing = fields.filter((field) => {
    const value = body ? body[field] : undefined;
    return value === undefined || value === null || String(value).trim() === '';
  });
  if (missing.length) {
    throw new ValidationError(`Missing required field${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`, {
      missing,
    });
  }
}

function cleanString(value, { maxLength = 200 } = {}) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

function toNumber(value, { min, max, field = 'value' } = {}) {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new ValidationError(`${field} must be a number`, { field });
  }
  if (min !== undefined && parsed < min) {
    throw new ValidationError(`${field} must be at least ${min}`, { field });
  }
  if (max !== undefined && parsed > max) {
    throw new ValidationError(`${field} must be at most ${max}`, { field });
  }
  return parsed;
}

function toStringArray(value, { maxItems = 40, maxLength = 120 } = {}) {
  if (value === undefined || value === null) return undefined;
  const list = Array.isArray(value) ? value : [value];
  return list
    .map((item) => cleanString(String(item), { maxLength }))
    .filter(Boolean)
    .slice(0, maxItems);
}

function oneOf(value, allowed, { field = 'value' } = {}) {
  if (value === undefined || value === null || value === '') return undefined;
  const candidate = String(value).trim().toUpperCase();
  const match = allowed.find((option) => option.toUpperCase() === candidate);
  if (!match) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(', ')}`, { field });
  }
  return match;
}

function toBoolean(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'y'].includes(String(value).trim().toLowerCase());
}

/**
 * Pagination that cannot be abused: page >= 1, limit clamped to [1, 100].
 */
function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const requested = Math.floor(Number(query.limit) || defaultLimit);
  const limit = Math.min(Math.max(1, requested), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

module.exports = {
  ValidationError,
  isEmail,
  passwordProblem,
  requireFields,
  cleanString,
  toNumber,
  toStringArray,
  oneOf,
  toBoolean,
  parsePagination,
};
