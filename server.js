'use strict';

require('dotenv').config();

if (process.env.VERCEL) {
  if (!process.env.MONGO_STORE_PATH) {
    process.env.MONGO_STORE_PATH = '/tmp/mongo-store.json';
  }
  if (!process.env.PG_FALLBACK_PATH) {
    process.env.PG_FALLBACK_PATH = '/tmp/pg-roster.db';
  }
}

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');

const { initMongo, getCollection, pingMongo, closeMongo } = require('./server/mongo');
const {
  initPostgres,
  insertCandidateRoster,
  listCandidateRoster,
  pingPostgres,
  closePostgres
} = require('./server/postgres');
const { EVENTS, getEventById } = require('./server/events');
const { sendTicketEmail } = require('./server/mailer');
const { recordAuditLog, withRetryAndTimeout } = require('./server/audit');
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
  signSessionToken,
  requireAdminKey,
  requireGatePin,
  encryptField,
  maskEmail,
  maskPhone,
  stripControlChars,
  stripProtoKeys
} = require('./server/security');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

let dbInitPromise = null;
function ensureDbInitialized() {
  if (!dbInitPromise) {
    dbInitPromise = Promise.all([initMongo(), initPostgres()]).catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

if (process.env.VERCEL) {
  app.use(async (_req, _res, next) => {
    try {
      await ensureDbInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });
}

// Feature flags / kill switches (Checklist #20)
const REGISTRATION_OPEN = process.env.REGISTRATION_OPEN !== 'false';
const PAYMENTS_ENABLED = process.env.PAYMENTS_ENABLED !== 'false';
const MAX_REGISTRATIONS = Number(process.env.MAX_REGISTRATIONS || 10000);

// 1. Security Headers & CSP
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
          'https://unpkg.com',
          'https://cdn.jsdelivr.net'
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://cdn.tailwindcss.com'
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

// 3. Payload Size Cap (16kb) & Prototype Pollution Guard (#55, #147)
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = stripProtoKeys(req.body);
  }
  next();
});

// 4. Correlation ID, API Version & Cache Headers (Checklist #28, #36, #57)
app.use('/api', (req, res, next) => {
  const reqId = stripControlChars(req.get('x-request-id') || '') || crypto.randomUUID();
  res.setHeader('X-Request-ID', reqId);
  res.setHeader('X-API-Version', '2.0.0');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

// 5. Multi-Tier Rate Limiters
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

// 6. Static files with dotfiles: 'deny' & Cache-Control
const publicDir = path.join(__dirname, 'public');
app.use(
  express.static(publicDir, {
    dotfiles: 'deny',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
    }
  })
);

// Clean route aliases
app.get('/admin', (_req, res) => res.sendFile(path.join(publicDir, 'admin.html')));
app.get('/verify', (_req, res) => res.sendFile(path.join(publicDir, 'verify.html')));
app.get('/privacy', (_req, res) => res.sendFile(path.join(publicDir, 'privacy.html')));
app.get('/terms', (_req, res) => res.sendFile(path.join(publicDir, 'terms.html')));

async function buildTicketQr(ticketId, req) {
  const origin = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  const verifyUrl = `${origin}/verify.html?ticket=${encodeURIComponent(ticketId)}`;
  return QRCode.toDataURL(verifyUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#09090b', light: '#ffffff' }
  });
}

function formatTicketDoc(reg, pay) {
  if (!reg) return null;
  const eventMeta = getEventById(reg.eventId);
  return {
    ticketId: reg.ticketId,
    fullName: reg.fullName,
    email: reg.email,
    phone: reg.phone,
    college: reg.college,
    studentId: reg.studentId || null,
    track: reg.track,
    eventId: reg.eventId,
    eventName: reg.eventName,
    role: reg.role,
    teamName: reg.teamName || null,
    teamMembers: reg.teamMembers || [],
    stayNights: reg.stayNights || 0,
    snackBreakfast: Boolean(reg.snackBreakfast),
    lunchDinner: Boolean(reg.lunchDinner),
    registrationStatus: reg.registrationStatus,
    createdAt: reg.createdAt,
    paymentId: pay?.paymentId || null,
    amount: pay?.amount ?? 0,
    amountPaise: pay?.amountPaise ?? 0,
    currency: pay?.currency || 'INR',
    paymentMethod: pay?.paymentMethod || null,
    paymentStatus: pay?.paymentStatus || null,
    transactionRef: pay?.transactionRef || null,
    capturedAt: pay?.capturedAt || null,
    venue: eventMeta?.venue || 'IILM University Gurugram',
    gate: eventMeta?.gate || 'Main Gate — IILM Campus',
    reportingTime: eventMeta?.reportingTime || '19 Jan 2027, 08:00 AM IST'
  };
}

// --- API ROUTES ---

app.get('/api/health', async (_req, res, next) => {
  try {
    const [mongoStatus, pgStatus] = await Promise.all([pingMongo(), pingPostgres()]);
    res.json({
      status: 'ok',
      service: 'SYNAPSE 2027 API',
      version: '2.0.0',
      databases: {
        mongodb: mongoStatus,
        postgresql: pgStatus
      },
      email: {
        configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
        mode: process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS ? 'smtp' : 'ethereal-dev'
      },
      flags: {
        registrationOpen: REGISTRATION_OPEN,
        paymentsEnabled: PAYMENTS_ENABLED
      },
      timestampUtc: new Date().toISOString(),
      timestampIst: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/events', (_req, res) => {
  res.json({ success: true, events: EVENTS });
});

// POST /api/auth/verify-pin (sets HttpOnly Signed Session Cookie + returns success)
app.post('/api/auth/verify-pin', (req, res) => {
  const scope = sanitize(req.body?.scope || '', 16).toLowerCase();
  const pin = sanitize(req.body?.pin || '', 16);
  if (!/^\d{6}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'Enter a valid 6-digit PIN.' });
  }
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    maxAge: 4 * 3600 * 1000,
    path: '/'
  };

  if (scope === 'admin' && timingSafeCompare(getAdminPin(), pin)) {
    res.cookie('synapse_admin_session', signSessionToken('admin'), cookieOpts);
    return res.json({ success: true, scope: 'admin' });
  }
  if (scope === 'gate' && timingSafeCompare(getGatePin(), pin)) {
    res.cookie('synapse_gate_session', signSessionToken('gate'), cookieOpts);
    return res.json({ success: true, scope: 'gate' });
  }
  return res.status(401).json({ success: false, error: 'Incorrect 6-digit PIN.' });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('synapse_admin_session', { path: '/' });
  res.clearCookie('synapse_gate_session', { path: '/' });
  res.json({ success: true });
});

// POST /api/register -> MongoDB (full candidate) + PostgreSQL (ONLY name, date, contact, college_or_university)
app.post('/api/register', registerLimiter, async (req, res, next) => {
  try {
    if (!REGISTRATION_OPEN) {
      return res.status(503).json({ success: false, error: 'Registrations are currently paused.' });
    }

    const body = req.body || {};
    // Honeypot bot check (Checklist #2)
    if (body.website || body.hp_field) {
      return res.status(400).json({ success: false, error: 'Bot submission rejected.' });
    }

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

    const stayNights = Math.max(0, Math.min(2, Number.parseInt(body.stayNights || 0, 10) || 0));
    const snackBreakfast = Boolean(body.snackBreakfast);
    const lunchDinner = Boolean(body.lunchDinner);
    const addonsFee = stayNights * 400 + (snackBreakfast ? 50 : 0) + (lunchDinner ? 88 : 0);

    const amount = eventMeta ? eventMeta.fee + addonsFee : Number(body.amount ?? 0);
    if (!Number.isInteger(amount) || amount < 0 || amount > 100000) {
      return res.status(400).json({ success: false, error: 'Invalid fee amount.' });
    }
    const amountPaise = amount * 100; // Integer paise (Checklist #43)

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

    const regsCol = getCollection('registrations');
    const paysCol = getCollection('payments');

    const totalCount = await regsCol.countDocuments({ deletedAt: null });
    if (totalCount >= MAX_REGISTRATIONS) {
      return res.status(503).json({ success: false, error: 'Festival capacity reached.' });
    }

    const existing = await regsCol.findOne({ email, eventId, deletedAt: null });
    if (existing && existing.registrationStatus === 'CONFIRMED') {
      return res.status(409).json({
        success: false,
        error: `Email ${email} is already confirmed for this event (${existing.ticketId}).`,
        ticketId: existing.ticketId
      });
    }

    const ticketId = generateTicketId();
    const paymentId = generatePaymentId();
    const initialMethod = amount === 0 ? 'FREE' : 'UPI';
    const createdAt = new Date().toISOString();

    // 1. Store full candidate record in MongoDB
    await regsCol.insertOne({
      ticketId,
      fullName,
      email,
      phone,
      phoneEncrypted: encryptField(phone),
      college,
      studentId: studentId || null,
      track,
      eventId,
      eventName,
      role,
      teamName: teamName || null,
      teamMembers,
      stayNights,
      snackBreakfast,
      lunchDinner,
      consentAccepted: body.consentAccepted !== false,
      registrationStatus: 'PENDING',
      deletedAt: null,
      createdAt
    });

    await paysCol.insertOne({
      paymentId,
      ticketId,
      amount,
      amountPaise,
      currency: 'INR',
      paymentMethod: initialMethod,
      paymentStatus: 'PENDING',
      transactionRef: null,
      capturedAt: null,
      createdAt
    });

    // 2. Store ONLY name, date, contact, college_or_university in PostgreSQL
    await insertCandidateRoster({
      name: fullName,
      registrationDate: createdAt,
      contact: phone,
      collegeOrUniversity: college
    });

    await recordAuditLog({
      action: 'REGISTER_CANDIDATE',
      actor: maskEmail(email),
      targetId: ticketId,
      details: { eventId, amount, contactMasked: maskPhone(phone) }
    });

    return res.status(201).json({
      success: true,
      ticketId,
      amount,
      amountPaise,
      paymentId
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/payment/confirm
app.post('/api/payment/confirm', paymentLimiter, async (req, res, next) => {
  try {
    if (!PAYMENTS_ENABLED) {
      return res.status(503).json({ success: false, error: 'Payments are temporarily paused.' });
    }

    const body = req.body || {};
    const ticketId = sanitize(body.ticketId, 32).toUpperCase();
    const paymentId = sanitize(body.paymentId, 40).toUpperCase();
    const paymentMethodInput = sanitize(body.paymentMethod, 20).toUpperCase();
    const transactionRef = sanitize(body.transactionRef, 100);
    const idempotencyKey = sanitize(req.get('idempotency-key') || '', 80);

    if (!isValidTicketId(ticketId)) {
      return res.status(400).json({ success: false, error: 'Invalid ticketId format.' });
    }

    const regsCol = getCollection('registrations');
    const paysCol = getCollection('payments');
    const idemCol = getCollection('idempotency_keys');

    if (idempotencyKey) {
      const seen = await idemCol.findOne({ key: idempotencyKey });
      if (seen) {
        return res.json(seen.response);
      }
    }

    const reg = await regsCol.findOne({ ticketId, deletedAt: null });
    const pay = await paysCol.findOne({ ticketId });

    if (!reg || !pay) {
      return res.status(404).json({ success: false, error: 'Registration not found.' });
    }

    if (paymentId && pay.paymentId !== paymentId) {
      return res.status(400).json({ success: false, error: 'Payment ID mismatch for ticket.' });
    }

    const qrDataUrl = await buildTicketQr(ticketId, req);

    // Idempotent check
    if (pay.paymentStatus === 'CAPTURED' && reg.registrationStatus === 'CONFIRMED') {
      return res.json({
        success: true,
        idempotent: true,
        ticket: { ...formatTicketDoc(reg, pay), qrDataUrl },
        emailSent: false
      });
    }

    const finalMethod =
      pay.amount === 0
        ? 'FREE'
        : VALID_PAYMENT_METHODS.has(paymentMethodInput)
          ? paymentMethodInput
          : 'UPI';

    const finalTxRef = transactionRef || `TXN-${Date.now().toString(36).toUpperCase()}`;
    const capturedAt = new Date().toISOString();

    await paysCol.updateOne(
      { ticketId },
      {
        $set: {
          paymentStatus: 'CAPTURED',
          paymentMethod: finalMethod,
          transactionRef: finalTxRef,
          capturedAt
        }
      }
    );

    await regsCol.updateOne(
      { ticketId },
      { $set: { registrationStatus: 'CONFIRMED' } }
    );

    const updatedReg = await regsCol.findOne({ ticketId });
    const updatedPay = await paysCol.findOne({ ticketId });
    const eventMeta = getEventById(updatedReg.eventId);
    const origin = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;

    let emailResult = { emailSent: false };
    try {
      emailResult = await withRetryAndTimeout(
        () =>
          sendTicketEmail({
            ticket: {
              ticket_id: updatedReg.ticketId,
              full_name: updatedReg.fullName,
              email: updatedReg.email,
              college: updatedReg.college,
              event_name: updatedReg.eventName,
              track: updatedReg.track,
              role: updatedReg.role,
              payment_id: updatedPay.paymentId,
              amount: updatedPay.amount
            },
            eventMeta,
            qrDataUrl,
            baseUrl: origin
          }),
        { retries: 1, timeoutMs: 7000 }
      );
    } catch {
      emailResult = { emailSent: false };
    }

    await recordAuditLog({
      action: 'CONFIRM_PAYMENT',
      actor: maskEmail(updatedReg.email),
      targetId: ticketId,
      details: { paymentId: updatedPay.paymentId, amount: updatedPay.amount, method: finalMethod }
    });

    const responsePayload = {
      success: true,
      ticket: { ...formatTicketDoc(updatedReg, updatedPay), qrDataUrl },
      emailSent: emailResult.emailSent,
      emailPreviewUrl: emailResult.emailPreviewUrl
    };

    if (idempotencyKey) {
      await idemCol.insertOne({ key: idempotencyKey, response: responsePayload, createdAt: capturedAt });
    }

    return res.json(responsePayload);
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

    const reg = await getCollection('registrations').findOne({ ticketId, deletedAt: null });
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }
    const pay = await getCollection('payments').findOne({ ticketId });
    const qrDataUrl = await buildTicketQr(ticketId, req);

    return res.json({
      success: true,
      ticket: { ...formatTicketDoc(reg, pay), qrDataUrl }
    });
  } catch (err) {
    return next(err);
  }
});

// Privacy Rights: Data Export & Soft Delete (Checklist #9, #27, #42)
app.get('/api/privacy/export', async (req, res, next) => {
  try {
    const ticketId = sanitize(req.query.ticketId || '', 32).toUpperCase();
    const email = sanitize(req.query.email || '', 254).toLowerCase();
    if (!isValidTicketId(ticketId) || !isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'Valid ticketId and email are required.' });
    }
    const reg = await getCollection('registrations').findOne({ ticketId, email, deletedAt: null });
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Matching record not found.' });
    }
    const pay = await getCollection('payments').findOne({ ticketId });
    return res.json({ success: true, data: formatTicketDoc(reg, pay) });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/privacy/delete', async (req, res, next) => {
  try {
    const ticketId = sanitize(req.body?.ticketId || '', 32).toUpperCase();
    const email = sanitize(req.body?.email || '', 254).toLowerCase();
    if (!isValidTicketId(ticketId) || !isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'Valid ticketId and email are required.' });
    }
    const regsCol = getCollection('registrations');
    const reg = await regsCol.findOne({ ticketId, email, deletedAt: null });
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Matching record not found.' });
    }
    await regsCol.updateOne(
      { ticketId },
      {
        $set: {
          fullName: 'REDACTED USER',
          email: `redacted-${ticketId.toLowerCase()}@deleted.local`,
          phone: 'REDACTED',
          phoneEncrypted: null,
          studentId: null,
          teamMembers: [],
          registrationStatus: 'CANCELLED',
          deletedAt: new Date().toISOString()
        }
      }
    );
    await recordAuditLog({ action: 'PRIVACY_SOFT_DELETE', actor: 'candidate', targetId: ticketId });
    return res.json({ success: true, message: 'Candidate PII anonymized and soft-deleted.' });
  } catch (err) {
    return next(err);
  }
});

// GET /api/verify/:ticketId
app.get('/api/verify/:ticketId', requireGatePin, async (req, res, next) => {
  try {
    const ticketId = sanitize(req.params.ticketId, 32).toUpperCase();
    if (!isValidTicketId(ticketId)) {
      return res.status(400).json({ valid: false, error: 'Invalid ticketId format.' });
    }

    const reg = await getCollection('registrations').findOne({ ticketId, deletedAt: null });
    const pay = reg ? await getCollection('payments').findOne({ ticketId }) : null;

    if (!reg || reg.registrationStatus !== 'CONFIRMED') {
      return res.json({
        valid: false,
        ticket: reg ? formatTicketDoc(reg, pay) : null,
        alreadyCheckedIn: false,
        checkinTime: null
      });
    }

    const checkin = await getCollection('checkins').findOne({ ticketId });
    return res.json({
      valid: true,
      ticket: formatTicketDoc(reg, pay),
      alreadyCheckedIn: Boolean(checkin),
      checkinTime: checkin ? checkin.scannedAt : null,
      gateName: checkin ? checkin.gateName : null
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/checkin/:ticketId
app.post('/api/checkin/:ticketId', requireGatePin, async (req, res, next) => {
  try {
    const ticketId = sanitize(req.params.ticketId, 32).toUpperCase();
    if (!isValidTicketId(ticketId)) {
      return res.status(400).json({ success: false, error: 'Invalid ticketId format.' });
    }

    const body = req.body || {};
    const gateName = sanitize(body.gateName || 'Main Gate — IILM Campus', 80) || 'Main Gate — IILM Campus';
    const scannedBy = sanitize(body.scannedBy || 'VERVE Coordinator', 80) || 'VERVE Coordinator';

    const reg = await getCollection('registrations').findOne({ ticketId, deletedAt: null });
    if (!reg) {
      return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }
    if (reg.registrationStatus !== 'CONFIRMED') {
      return res.status(400).json({ success: false, error: 'Ticket payment is not confirmed.' });
    }

    const checkinsCol = getCollection('checkins');
    const existing = await checkinsCol.findOne({ ticketId });
    if (existing) {
      return res.status(409).json({
        success: false,
        error: `Already checked in at ${existing.scannedAt}`,
        checkinTime: existing.scannedAt
      });
    }

    const scannedAt = new Date().toISOString();
    await checkinsCol.insertOne({ ticketId, gateName, scannedBy, scannedAt });
    await recordAuditLog({
      action: 'GATE_CHECKIN',
      actor: scannedBy,
      targetId: ticketId,
      details: { gateName }
    });

    return res.json({
      success: true,
      message: 'Check-in recorded',
      checkinTime: scannedAt
    });
  } catch (err) {
    return next(err);
  }
});

// --- ADMIN ENDPOINTS ---

app.get('/api/admin/stats', adminLimiter, requireAdminKey, async (_req, res, next) => {
  try {
    const regs = await getCollection('registrations').findAll({ deletedAt: null });
    const pays = await getCollection('payments').findAll();
    const checkins = await getCollection('checkins').findAll();

    const payMap = new Map(pays.map((p) => [p.ticketId, p]));
    const checkinMap = new Map(checkins.map((c) => [c.ticketId, c]));

    let confirmedRegistrations = 0;
    let totalRevenue = 0;
    const trackCounts = {};

    for (const r of regs) {
      if (r.registrationStatus === 'CONFIRMED') confirmedRegistrations++;
      trackCounts[r.track] = (trackCounts[r.track] || 0) + 1;
      const p = payMap.get(r.ticketId);
      if (p && p.paymentStatus === 'CAPTURED') totalRevenue += Number(p.amount || 0);
    }

    const recentRegistrations = regs.slice(0, 10).map((r) => {
      const p = payMap.get(r.ticketId);
      const c = checkinMap.get(r.ticketId);
      return {
        ...formatTicketDoc(r, p),
        checkedIn: Boolean(c),
        checkinTime: c?.scannedAt || null
      };
    });

    return res.json({
      totalRegistrations: regs.length,
      confirmedRegistrations,
      totalRevenue,
      totalCheckins: checkinMap.size,
      trackCounts,
      recentRegistrations
    });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/admin/registrations', adminLimiter, requireAdminKey, async (req, res, next) => {
  try {
    const track = sanitize(req.query.track || '', 32).toLowerCase();
    const status = sanitize(req.query.status || '', 32).toUpperCase();
    const query = sanitize(req.query.q || '', 120).toLowerCase();
    const format = sanitize(req.query.format || '', 16).toLowerCase();

    const mongoQuery = { deletedAt: null };
    if (track && VALID_TRACKS.has(track)) mongoQuery.track = track;
    if (status && ['PENDING', 'CONFIRMED', 'CANCELLED'].includes(status)) {
      mongoQuery.registrationStatus = status;
    }

    let regs = await getCollection('registrations').findAll(mongoQuery);
    if (query) {
      regs = regs.filter(
        (r) =>
          String(r.ticketId || '').toLowerCase().includes(query) ||
          String(r.fullName || '').toLowerCase().includes(query) ||
          String(r.email || '').toLowerCase().includes(query) ||
          String(r.college || '').toLowerCase().includes(query)
      );
    }

    const pays = await getCollection('payments').findAll();
    const checkins = await getCollection('checkins').findAll();
    const payMap = new Map(pays.map((p) => [p.ticketId, p]));
    const checkinMap = new Map(checkins.map((c) => [c.ticketId, c]));

    const registrations = regs.map((r) => {
      const p = payMap.get(r.ticketId);
      const c = checkinMap.get(r.ticketId);
      return {
        ...formatTicketDoc(r, p),
        checkedIn: Boolean(c),
        checkinTime: c?.scannedAt || null
      };
    });

    if (format === 'csv') {
      const csvEscape = (v) => {
        let s = String(v ?? '');
        // Prevent CSV Formula Injection / DDE attacks (Checklist #137)
        if (/^[=+\-@\t\r]/.test(s)) {
          s = `'${s}`;
        }
        return `"${s.replace(/"/g, '""')}"`;
      };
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
  } catch (err) {
    return next(err);
  }
});

// PostgreSQL minimal candidate roster endpoint (ONLY name, date, contact, college_or_university)
app.get('/api/admin/roster', adminLimiter, requireAdminKey, async (req, res, next) => {
  try {
    const limit = Number(req.query.limit || 200);
    const rows = await listCandidateRoster(limit);
    return res.json({ success: true, count: rows.length, roster: rows });
  } catch (err) {
    return next(err);
  }
});

// MongoDB Audit Log endpoint
app.get('/api/admin/audit', adminLimiter, requireAdminKey, async (_req, res, next) => {
  try {
    const logs = await getCollection('audit_logs').findAll({}, { limit: 100 });
    return res.json({ success: true, count: logs.length, logs });
  } catch (err) {
    return next(err);
  }
});

// Custom 404 handler (Checklist #22)
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, error: 'API endpoint not found.' });
  }
  return res.status(404).sendFile(path.join(publicDir, '404.html'));
});

// Safe Global Error Handler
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

async function startServer() {
  await initMongo();
  await initPostgres();
  const server = app.listen(PORT, HOST, () => {
    console.log(`SYNAPSE 2027 server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeMongo();
      await closePostgres();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Startup failed:', err);
    process.exit(1);
  });
}

app.app = app;
app.initMongo = initMongo;
app.initPostgres = initPostgres;
app.closeMongo = closeMongo;
app.closePostgres = closePostgres;

module.exports = app;
