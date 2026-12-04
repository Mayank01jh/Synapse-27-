'use strict';

const crypto = require('node:crypto');

const TICKET_ID_REGEX = /^SYN27-[A-F0-9]{8}$/i;
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const VALID_TRACKS = new Set(['software', 'robotics', 'startup', 'cultural', 'gaming', 'general']);
const VALID_ROLES = new Set(['Hacker', 'Roboticist', 'Pitcher', 'Attendee']);
const VALID_PAYMENT_METHODS = new Set(['UPI', 'CARD', 'NETBANKING', 'FREE']);

/**
 * Strips HTML angle brackets and truncates input to 500 chars.
 */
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

function requireAdminKey(req, res, next) {
  const provided = req.get('x-admin-token') || '';
  if (!timingSafeCompare(getAdminPin(), provided)) {
    return res.status(401).json({ success: false, error: 'Unauthorized: valid 6-digit Admin PIN required.' });
  }
  return next();
}

function requireGatePin(req, res, next) {
  const provided = req.get('x-gate-token') || '';
  if (!timingSafeCompare(getGatePin(), provided)) {
    return res.status(401).json({ success: false, valid: false, error: 'Unauthorized: valid 6-digit Gate PIN required.' });
  }
  return next();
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
  requireAdminKey,
  requireGatePin
};
