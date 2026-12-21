'use strict';

const crypto = require('node:crypto');

const TICKET_ID_REGEX = /^SYN27-[A-F0-9]{8}$/i;
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const VALID_TRACKS = new Set(['software', 'robotics', 'startup', 'cultural', 'gaming', 'general']);
const VALID_ROLES = new Set(['Hacker', 'Roboticist', 'Pitcher', 'Attendee']);
const VALID_PAYMENT_METHODS = new Set(['UPI', 'CARD', 'NETBANKING', 'FREE']);

// Ephemeral fallback secret in dev; set SESSION_SECRET in production
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret() {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

function sanitize(value, maxLen = 500) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_REGEX.test(email);
}

function isValidPhone(phone) {
  return typeof phone === 'string' && PHONE_REGEX.test(phone);
}

function isValidTicketId(ticketId) {
  return typeof ticketId === 'string' && TICKET_ID_REGEX.test(ticketId);
}

function generateTicketId() {
  return `SYN27-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function generatePaymentId() {
  const num = crypto.randomInt(100000, 999999);
  return `PAY-SYN27-${num}`;
}

function getAdminPin() {
  return process.env.ADMIN_KEY || '123001';
}

function getGatePin() {
  return process.env.GATE_PIN || '121121';
}

function timingSafeCompare(expected, provided) {
  const a = Buffer.from(String(expected || ''), 'utf8');
  const b = Buffer.from(String(provided || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// --- HMAC-Signed HttpOnly Session Cookies (Checklist #21, #33, #37) ---
function signSessionToken(scope, ttlSeconds = 4 * 3600) {
  const payload = Buffer.from(
    JSON.stringify({
      scope,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      nonce: crypto.randomBytes(8).toString('hex')
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token, expectedScope) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  if (!timingSafeCompare(expectedSig, sig)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.scope !== expectedScope) return false;
    if (typeof data.exp !== 'number' || data.exp < Math.floor(Date.now() / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function requireAdminKey(req, res, next) {
  const provided = req.get('x-admin-token') || '';
  const cookies = parseCookies(req);
  if (timingSafeCompare(getAdminPin(), provided) || verifySessionToken(cookies.synapse_admin_session, 'admin')) {
    return next();
  }
  return res.status(401).json({ success: false, error: 'Unauthorized: valid 6-digit Admin PIN required.' });
}

function requireGatePin(req, res, next) {
  const provided = req.get('x-gate-token') || '';
  const cookies = parseCookies(req);
  if (timingSafeCompare(getGatePin(), provided) || verifySessionToken(cookies.synapse_gate_session, 'gate')) {
    return next();
  }
  return res.status(401).json({ success: false, valid: false, error: 'Unauthorized: valid 6-digit Gate PIN required.' });
}

// --- Field-Level AES-256-GCM Encryption (Checklist #35) ---
function getEncKeyBuffer() {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptField(plaintext) {
  const key = getEncKeyBuffer();
  if (!key || !plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

// --- PII Scrubbing for Logs (Checklist #41) ---
function maskEmail(email) {
  const s = String(email || '');
  const [local, domain] = s.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

function maskPhone(phone) {
  const s = String(phone || '');
  return s.length > 4 ? `${'*'.repeat(s.length - 4)}${s.slice(-4)}` : '****';
}

// --- Log Injection & Prototype Pollution Guards (Checklist #147, #181) ---
function stripControlChars(value) {
  return String(value ?? '').replace(/[\r\n\x00-\x1f\x7f]/g, ' ');
}

function stripProtoKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripProtoKeys);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = stripProtoKeys(v);
  }
  return clean;
}

module.exports = {
  TICKET_ID_REGEX,
  VALID_TRACKS,
  VALID_ROLES,
  VALID_PAYMENT_METHODS,
  sanitize,
  isValidEmail,
  isValidPhone,
  isValidTicketId,
  generateTicketId,
  generatePaymentId,
  getAdminPin,
  getGatePin,
  timingSafeCompare,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  requireAdminKey,
  requireGatePin,
  encryptField,
  maskEmail,
  maskPhone,
  stripControlChars,
  stripProtoKeys
};
