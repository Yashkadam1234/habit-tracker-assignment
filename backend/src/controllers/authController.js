const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { isValidTimezone } = require('../services/localDay');
const { ApiError } = require('../middleware/errorHandler');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, timezone: user.timezone },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function sanitizeUser(user) {
  return { id: user.id, email: user.email, timezone: user.timezone, createdAt: user.created_at };
}

async function register(req, res, next) {
  try {
    const { email, password, timezone } = req.body || {};

    if (!email || !EMAIL_RE.test(String(email).trim())) {
      throw new ApiError(400, 'A valid email is required');
    }
    if (!password || String(password).length < 8) {
      throw new ApiError(400, 'Password must be at least 8 characters');
    }
    if (!isValidTimezone(timezone)) {
      throw new ApiError(400, 'A valid IANA timezone is required (e.g. "Asia/Kolkata")');
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (existing) {
      throw new ApiError(409, 'An account with that email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const info = db
      .prepare('INSERT INTO users (email, password_hash, timezone) VALUES (?, ?, ?)')
      .run(email.trim().toLowerCase(), passwordHash, timezone);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = signToken(user);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new ApiError(400, 'Email and password are required');
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
    if (!user) {
      throw new ApiError(401, 'Invalid email or password');
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new ApiError(401, 'Invalid email or password');
    }

    const token = signToken(user);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!user) throw new ApiError(404, 'User not found');
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

async function updateTimezone(req, res, next) {
  try {
    const { timezone } = req.body || {};
    if (!isValidTimezone(timezone)) {
      throw new ApiError(400, 'A valid IANA timezone is required');
    }
    // Note: we intentionally do NOT retroactively recompute stored
    // local_date values on existing check-ins when the timezone changes.
    // Each check-in's local_date reflects the timezone that was in effect
    // when it was recorded (see README: "Timezone updates" section).
    db.prepare('UPDATE users SET timezone = ? WHERE id = ?').run(timezone, req.user.id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, me, updateTimezone };
