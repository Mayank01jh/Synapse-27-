'use strict';

require('dotenv').config();

const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');

const { getDb } = require('./server/db');
const { EVENTS, getEventById } = require('./server/events');
const { sendTicketEmail } = require('./server/mailer');
const {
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
} = require('./server/security');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

// 1. Disable X-Powered-By & configure Helmet security headers + CSP
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    frameguard: { action: 'sameorigin' },
    referrerPolicy: { policy: 'no-referrer' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://cdn.tailwindcss.com',
          'https://cdnjs.cloudflare.com',
          'https://unpkg.com',
          'https://cdn.jsdelivr.net'
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://cdn.tailwindcss.com',
          'https://cdnjs.cloudflare.com'
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"]
      }
    }
  })
);

// 2. Strict CORS
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('CORS origin denied'));
    },
    credentials: true
  })
);

// 3. Request Payload Size Cap (16kb)
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));

// 4. Multi-Tier Rate Limiters
const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_GLOBAL || 300),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' }
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_REGISTER || 20),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Registration rate limit exceeded. Try again in 15 minutes.' }
});

const paymentLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_PAYMENT || 15),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Payment confirmation rate limit exceeded. Wait 5 minutes.' }
});

const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_ADMIN || 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Admin API rate limit exceeded.' }
});

app.use('/api', globalApiLimiter);

// 5. Static files with dotfiles: 'deny'
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, { dotfiles: 'deny' }));

// Clean route aliases matching PRD
app.get('/admin', (_req, res) => res.sendFile(path.join(publicDir, 'admin.html')));
app.get('/verify', (_req, res) => res.sendFile(path.join(publicDir, 'verify.html')));

// Helper to build QR data URL for a ticket
async function buildTicketQr(ticketId, req) {
  const origin = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  const verifyUrl = `${origin}/verify.html?ticket=${encodeURIComponent(ticketId)}`;
  return QRCode.toDataURL(verifyUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#09090b', light: '#ffffff' }
  });
}

function formatTicketRow(row) {
  if (!row) return null;
  let teamMembers = [];
  if (row.team_members) {
    try {
      teamMembers = JSON.parse(row.team_members);
    } catch {
      teamMembers = [];
    }
  }
  const eventMeta = getEventById(row.event_id);
  return {
    ticketId: row.ticket_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    college: row.college,
    studentId: row.student_id,
    track: row.track,
    eventId: row.event_id,
    eventName: row.event_name,
    role: row.role,
    teamName: row.team_name,
    teamMembers,
    registrationStatus: row.registration_status,
    createdAt: row.created_at,
    paymentId: row.payment_id || null,
    amount: row.amount ?? 0,
    currency: row.currency || 'INR',
    paymentMethod: row.payment_method || null,
    paymentStatus: row.payment_status || null,
    transactionRef: row.transaction_ref || null,
    capturedAt: row.captured_at || null,
    venue: eventMeta?.venue || 'IILM University Gurugram',
    gate: eventMeta?.gate || 'Gate 01 — Main Plaza',
    reportingTime: eventMeta?.reportingTime || '12 Mar 2027, 09:00 AM IST'
  };
}

// --- API ROUTES ---

app.get('/api/health', (_req, res) => {
  const db = getDb();
  db.prepare('SELECT 1').get();
  res.json({ status: 'ok', service: 'SYNAPSE 2027 API' });
});

app.get('/api/events', (_req, res) => {
  res.json({ success: true, events: EVENTS });
});

// POST /api/auth/verify-pin
app.post('/api/auth/verify-pin', (req, res) => {
  const scope = sanitize(req.body?.scope || '', 16).toLowerCase();
  const pin = sanitize(req.body?.pin || '', 16);
  if (!/^\d{6}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'Enter a valid 6-digit PIN.' });
  }
  if (scope === 'admin' && timingSafeCompare(getAdminPin(), pin)) {
    return res.json({ success: true, scope: 'admin' });
  }
  if (scope === 'gate' && timingSafeCompare(getGatePin(), pin)) {
    return res.json({ success: true, scope: 'gate' });
  }
  return res.status(401).json({ success: false, error: 'Incorrect 6-digit PIN.' });
});

// POST /api/register
app.post('/api/register', registerLimiter, (req, res) => {
  const body = req.body || {};
  const fullName = sanitize(body.fullName, 120);
  const email = sanitize(body.email, 254).toLowerCase();
  const phone = sanitize(body.phone, 20);
  const college = sanitize(body.college, 180);
  const studentId = sanitize(body.studentId, 60);
  const trackInput = sanitize(body.track, 32).toLowerCase();
  const eventId = sanitize(body.eventId, 64);
  const roleInput = sanitize(body.role, 32);
  const teamName = sanitize(body.teamName, 100);

  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ success: false, error: 'Valid fullName is required.' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ success: false, error: 'Valid email address is required.' });
  }
  if (!isValidPhone(phone)) {
    return res.status(400).json({ success: false, error: 'Valid phone number (7-20 chars) is required.' });
  }
  if (!college || college.length < 2) {
    return res.status(400).json({ success: false, error: 'College/University name is required.' });
  }

  const eventMeta = getEventById(eventId);
  const track = eventMeta ? eventMeta.track : trackInput;
  const eventName = eventMeta ? eventMeta.name : sanitize(body.eventName, 160);

  if (!VALID_TRACKS.has(track)) {
    return res.status(400).json({ success: false, error: 'Invalid track selected.' });
  }
  if (!eventId || !eventName) {
    return res.status(400).json({ success: false, error: 'Valid eventId and eventName are required.' });
  }

  const role = VALID_ROLES.has(roleInput) ? roleInput : (eventMeta?.defaultRole || 'Attendee');

  // Server-authoritative fee + Accommodation & Food add-ons
  const stayNights = Math.max(0, Math.min(2, Number.parseInt(body.stayNights || 0, 10) || 0));
  const wantSnackBreakfast = Boolean(body.snackBreakfast);
  const wantLunchDinner = Boolean(body.lunchDinner);
  const addonsFee = stayNights * 400 + (wantSnackBreakfast ? 50 : 0) + (wantLunchDinner ? 88 : 0);

  let amount = eventMeta ? eventMeta.fee + addonsFee : Number(body.amount ?? 0);
  if (!Number.isInteger(amount) || amount < 0 || amount > 100000) {
    return res.status(400).json({ success: false, error: 'Invalid fee amount.' });
  }

  let teamMembers = [];
  if (Array.isArray(body.teamMembers)) {
    teamMembers = body.teamMembers.slice(0, 10).map((m) => sanitize(m, 100)).filter(Boolean);
  } else if (typeof body.teamMembers === 'string' && body.teamMembers.trim()) {
    teamMembers = body.teamMembers
      .split(',')
      .slice(0, 10)
      .map((m) => sanitize(m, 100))
      .filter(Boolean);
  }

  const db = getDb();

  // Duplicate check for same email + event
  const existing = db
    .prepare(
      `SELECT r.ticket_id, r.registration_status, p.payment_id, p.amount
       FROM registrations r
       LEFT JOIN payments p ON p.ticket_id = r.ticket_id
       WHERE r.email = ? AND r.event_id = ?
       ORDER BY r.id DESC LIMIT 1`
    )
    .get(email, eventId);

  if (existing && existing.registration_status === 'CONFIRMED') {
    return res.status(409).json({
      success: false,
      error: `Email ${email} is already confirmed for this event (${existing.ticket_id}).`,
      ticketId: existing.ticket_id
    });
  }

  const ticketId = generateTicketId();
  const paymentId = generatePaymentId();
  const initialMethod = amount === 0 ? 'FREE' : 'UPI';

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO registrations (
        ticket_id, full_name, email, phone, college, student_id,
        track, event_id, event_name, role, team_name, team_members, registration_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
    ).run(
      ticketId,
      fullName,
      email,
      phone,
      college,
      studentId || null,
      track,
      eventId,
      eventName,
      role,
      teamName || null,
      JSON.stringify(teamMembers)
    );

    db.prepare(
      `INSERT INTO payments (
        payment_id, ticket_id, amount, currency, payment_method, payment_status
      ) VALUES (?, ?, ?, 'INR', ?, 'PENDING')`
    ).run(paymentId, ticketId, amount, initialMethod);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return res.status(201).json({
    success: true,
    ticketId,
    amount,
    paymentId
  });
});

// POST /api/payment/confirm
app.post('/api/payment/confirm', paymentLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const ticketId = sanitize(body.ticketId, 32).toUpperCase();
    const paymentId = sanitize(body.paymentId, 40).toUpperCase();
    const paymentMethodInput = sanitize(body.paymentMethod, 20).toUpperCase();
    const transactionRef = sanitize(body.transactionRef, 100);

    if (!isValidTicketId(ticketId)) {
      return res.status(400).json({ success: false, error: 'Invalid ticketId format.' });
    }

    const db = getDb();
    const row = db
      .prepare(
        `SELECT r.*, p.payment_id, p.amount, p.currency, p.payment_method, p.payment_status, p.transaction_ref, p.captured_at
         FROM registrations r
         JOIN payments p ON p.ticket_id = r.ticket_id
         WHERE r.ticket_id = ?`
      )
      .get(ticketId);

    if (!row) {
      return res.status(404).json({ success: false, error: 'Registration not found.' });
    }

    if (paymentId && row.payment_id !== paymentId) {
      return res.status(400).json({ success: false, error: 'Payment ID mismatch for ticket.' });
    }

    const qrDataUrl = await buildTicketQr(ticketId, req);

    // Idempotent check: if already confirmed/captured, return without re-charging
    if (row.payment_status === 'CAPTURED' && row.registration_status === 'CONFIRMED') {
      return res.json({
        success: true,
        idempotent: true,
        ticket: { ...formatTicketRow(row), qrDataUrl },
        emailSent: false
      });
    }

    const finalMethod =
      row.amount === 0
        ? 'FREE'
        : VALID_PAYMENT_METHODS.has(paymentMethodInput)
          ? paymentMethodInput
          : 'UPI';

    const finalTxRef = transactionRef || `TXN-${Date.now().toString(36).toUpperCase()}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE payments
         SET payment_status = 'CAPTURED',
             payment_method = ?,
             transaction_ref = ?,
             captured_at = CURRENT_TIMESTAMP
         WHERE ticket_id = ?`
      ).run(finalMethod, finalTxRef, ticketId);

      db.prepare(
        `UPDATE registrations
         SET registration_status = 'CONFIRMED'
         WHERE ticket_id = ?`
      ).run(ticketId);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updatedRow = db
      .prepare(
        `SELECT r.*, p.payment_id, p.amount, p.currency, p.payment_method, p.payment_status, p.transaction_ref, p.captured_at
         FROM registrations r
         JOIN payments p ON p.ticket_id = r.ticket_id
         WHERE r.ticket_id = ?`
      )
      .get(ticketId);

    const eventMeta = getEventById(updatedRow.event_id);
    const origin = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;

    let emailResult = { emailSent: false };
    try {
      emailResult = await sendTicketEmail({
        ticket: updatedRow,
        eventMeta,
        qrDataUrl,
        baseUrl: origin
      });
    } catch {
      emailResult = { emailSent: false };
    }

    return res.json({
      success: true,
      ticket: { ...formatTicketRow(updatedRow), qrDataUrl },
      emailSent: emailResult.emailSent,
      emailPreviewUrl: emailResult.emailPreviewUrl
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/ticket/:ticketId
app.get('/api/ticket/:ticketId', async (req, res, next) => {
  try {
    const ticketId = sanitize(req.params.ticketId, 32).toUpperCase();
    if (!isValidTicketId(ticketId)) {
      return res.status(400).json({ success: false, error: 'Invalid ticketId format.' });
    }

    const db = getDb();
    const row = db
      .prepare(
        `SELECT r.*, p.payment_id, p.amount, p.currency, p.payment_method, p.payment_status, p.transaction_ref, p.captured_at
         FROM registrations r
         LEFT JOIN payments p ON p.ticket_id = r.ticket_id
         WHERE r.ticket_id = ?`
      )
      .get(ticketId);

    if (!row) {
      return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }

    const qrDataUrl = await buildTicketQr(ticketId, req);
    return res.json({
      success: true,
      ticket: { ...formatTicketRow(row), qrDataUrl }
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/verify/:ticketId
app.get('/api/verify/:ticketId', requireGatePin, (req, res) => {
  const ticketId = sanitize(req.params.ticketId, 32).toUpperCase();
  if (!isValidTicketId(ticketId)) {
    return res.status(400).json({ valid: false, error: 'Invalid ticketId format.' });
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT r.*, p.payment_id, p.amount, p.currency, p.payment_method, p.payment_status, p.transaction_ref, p.captured_at
       FROM registrations r
       LEFT JOIN payments p ON p.ticket_id = r.ticket_id
       WHERE r.ticket_id = ?`
    )
    .get(ticketId);

  if (!row || row.registration_status !== 'CONFIRMED') {
    return res.json({
      valid: false,
      ticket: row ? formatTicketRow(row) : null,
      alreadyCheckedIn: false,
      checkinTime: null
    });
  }

  const checkin = db
    .prepare('SELECT gate_name, scanned_by, scanned_at FROM checkins WHERE ticket_id = ? ORDER BY id ASC LIMIT 1')
    .get(ticketId);

  return res.json({
    valid: true,
    ticket: formatTicketRow(row),
    alreadyCheckedIn: Boolean(checkin),
    checkinTime: checkin ? checkin.scanned_at : null,
    gateName: checkin ? checkin.gate_name : null
  });
});

// POST /api/checkin/:ticketId
app.post('/api/checkin/:ticketId', requireGatePin, (req, res) => {
  const ticketId = sanitize(req.params.ticketId, 32).toUpperCase();
  if (!isValidTicketId(ticketId)) {
    return res.status(400).json({ success: false, error: 'Invalid ticketId format.' });
  }

  const body = req.body || {};
  const gateName = sanitize(body.gateName || 'Main Gate 01', 80) || 'Main Gate 01';
  const scannedBy = sanitize(body.scannedBy || 'VERVE Coordinator', 80) || 'VERVE Coordinator';

  const db = getDb();
  const reg = db
    .prepare('SELECT ticket_id, registration_status FROM registrations WHERE ticket_id = ?')
    .get(ticketId);

  if (!reg) {
    return res.status(404).json({ success: false, error: 'Ticket not found.' });
  }
  if (reg.registration_status !== 'CONFIRMED') {
    return res.status(400).json({ success: false, error: 'Ticket payment is not confirmed.' });
  }

  const existing = db
    .prepare('SELECT scanned_at FROM checkins WHERE ticket_id = ? LIMIT 1')
    .get(ticketId);

  if (existing) {
    return res.status(409).json({
      success: false,
      error: `Already checked in at ${existing.scanned_at}`,
      checkinTime: existing.scanned_at
    });
  }

  db.prepare(
    'INSERT INTO checkins (ticket_id, gate_name, scanned_by) VALUES (?, ?, ?)'
  ).run(ticketId, gateName, scannedBy);

  const created = db
    .prepare('SELECT scanned_at FROM checkins WHERE ticket_id = ? ORDER BY id DESC LIMIT 1')
    .get(ticketId);

  return res.json({
    success: true,
    message: 'Check-in recorded',
    checkinTime: created?.scanned_at || null
  });
});

// --- ADMIN ENDPOINTS ---

app.get('/api/admin/stats', adminLimiter, requireAdminKey, (_req, res) => {
  const db = getDb();

  const regTotals = db
    .prepare(
      `SELECT
         COUNT(*) AS totalRegistrations,
         SUM(CASE WHEN registration_status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmedRegistrations
       FROM registrations`
    )
    .get();

  const revTotals = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS totalRevenue
       FROM payments
       WHERE payment_status = 'CAPTURED'`
    )
    .get();

  const checkinTotals = db
    .prepare('SELECT COUNT(DISTINCT ticket_id) AS totalCheckins FROM checkins')
    .get();

  const trackRows = db
    .prepare('SELECT track, COUNT(*) AS count FROM registrations GROUP BY track')
    .all();

  const trackCounts = {};
  for (const r of trackRows) {
    trackCounts[r.track] = r.count;
  }

  const recentRegistrations = db
    .prepare(
      `SELECT r.*, p.payment_id, p.amount, p.payment_method, p.payment_status,
              (SELECT scanned_at FROM checkins c WHERE c.ticket_id = r.ticket_id LIMIT 1) AS checkin_time
       FROM registrations r
       LEFT JOIN payments p ON p.ticket_id = r.ticket_id
       ORDER BY r.id DESC
       LIMIT 10`
    )
    .all()
    .map((r) => ({
      ...formatTicketRow(r),
      checkedIn: Boolean(r.checkin_time),
      checkinTime: r.checkin_time || null
    }));

  return res.json({
    totalRegistrations: regTotals.totalRegistrations || 0,
    confirmedRegistrations: regTotals.confirmedRegistrations || 0,
    totalRevenue: revTotals.totalRevenue || 0,
    totalCheckins: checkinTotals.totalCheckins || 0,
    trackCounts,
    recentRegistrations
  });
});

app.get('/api/admin/registrations', adminLimiter, requireAdminKey, (req, res) => {
  const db = getDb();
  const track = sanitize(req.query.track || '', 32).toLowerCase();
  const status = sanitize(req.query.status || '', 32).toUpperCase();
  const query = sanitize(req.query.q || '', 120).toLowerCase();
  const format = sanitize(req.query.format || '', 16).toLowerCase();

  const conditions = [];
  const params = [];

  if (track && VALID_TRACKS.has(track)) {
    conditions.push('r.track = ?');
    params.push(track);
  }
  if (status && ['PENDING', 'CONFIRMED', 'CANCELLED'].includes(status)) {
    conditions.push('r.registration_status = ?');
    params.push(status);
  }
  if (query) {
    conditions.push(
      '(LOWER(r.ticket_id) LIKE ? OR LOWER(r.full_name) LIKE ? OR LOWER(r.email) LIKE ? OR LOWER(r.college) LIKE ?)'
    );
    const like = `%${query}%`;
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT r.*, p.payment_id, p.amount, p.currency, p.payment_method, p.payment_status, p.transaction_ref, p.captured_at,
              (SELECT scanned_at FROM checkins c WHERE c.ticket_id = r.ticket_id LIMIT 1) AS checkin_time
       FROM registrations r
       LEFT JOIN payments p ON p.ticket_id = r.ticket_id
       ${whereClause}
       ORDER BY r.id DESC`
    )
    .all(...params);

  const registrations = rows.map((r) => ({
    ...formatTicketRow(r),
    checkedIn: Boolean(r.checkin_time),
    checkinTime: r.checkin_time || null
  }));

  if (format === 'csv') {
    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Ticket ID',
      'Full Name',
      'Email',
      'Phone',
      'College',
      'Track',
      'Event',
      'Role',
      'Status',
      'Amount (INR)',
      'Payment Status',
      'Checked In',
      'Created At'
    ];
    const lines = [headers.join(',')];
    for (const item of registrations) {
      lines.push(
        [
          item.ticketId,
          item.fullName,
          item.email,
          item.phone,
          item.college,
          item.track,
          item.eventName,
          item.role,
          item.registrationStatus,
          item.amount,
          item.paymentStatus,
          item.checkedIn ? 'YES' : 'NO',
          item.createdAt
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="synapse-2027-registrations.csv"');
    return res.send(lines.join('\n'));
  }

  return res.json({ success: true, count: registrations.length, registrations });
});

// 6. Safe Global Error Handler (no stack traces / internal paths leaked)
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Payload exceeds 16kb limit.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Malformed JSON body.' });
  }
  if (err && err.message === 'CORS origin denied') {
    return res.status(403).json({ success: false, error: 'CORS origin denied.' });
  }
  const isProd = process.env.NODE_ENV === 'production';
  return res.status(500).json({
    success: false,
    error: isProd ? 'Internal server error' : (err?.message || 'Internal server error')
  });
});

if (require.main === module) {
  getDb();
  app.listen(PORT, HOST, () => {
    console.log(`SYNAPSE 2027 server listening on http://${HOST}:${PORT}`);
  });
}

module.exports = { app };
