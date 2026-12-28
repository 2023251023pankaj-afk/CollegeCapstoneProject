'use strict';

const bcrypt = require('bcryptjs');

const User = require('../models/User');
const { signToken } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const {
  ValidationError,
  isEmail,
  passwordProblem,
  requireFields,
  cleanString,
} = require('../utils/validators');

const SALT_ROUNDS = 10;

// Compared against when the email is unknown, so that answer takes as long as a
// wrong password does. A quick refusal would give away which emails exist.
const UNKNOWN_USER_HASH = bcrypt.hashSync('no account has this password', SALT_ROUNDS);

const register = asyncHandler(async (req, res) => {
  requireFields(req.body, ['name', 'email', 'password']);

  const name = cleanString(req.body.name, { maxLength: 80 });
  const email = String(req.body.email).trim().toLowerCase();
  const { password } = req.body;

  if (!isEmail(email)) throw new ValidationError('Please enter a valid email address', { field: 'email' });
  const problem = passwordProblem(password);
  if (problem) throw new ValidationError(problem, { field: 'password' });

  const existing = await User.findOne({ email });
  if (existing) {
    return res.status(409).json({ error: 'That email is already registered' });
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });

  return res.status(201).json({ token: signToken(user), user: user.toSafeJSON() });
});

const login = asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = String(req.body.email).trim().toLowerCase();

  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message either way: telling an attacker which emails exist is free
  // information they should not get.
  const matches = await bcrypt.compare(
    String(req.body.password),
    user?.passwordHash || UNKNOWN_USER_HASH
  );
  if (!user || !matches) return res.status(401).json({ error: 'Incorrect email or password' });

  return res.json({ token: signToken(user), user: user.toSafeJSON() });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user.toSafeJSON() });
});

module.exports = { register, login, me };
