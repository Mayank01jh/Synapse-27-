'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');

const tmpDb = path.join(os.tmpdir(), `synapse-test-${Date.now()}.db`);
process.env.DB_PATH = tmpDb;
process.env.DISABLE_ETHEREAL = 'true';
process.env.NODE_ENV = 'production';
process.env.ADMIN_KEY = '123001';
process.env.GATE_PIN = '121121';

const { app } = require('./server');
const { closeDb } = require('./server/db');

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${tmpDb}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

test('1. Health check & 14 official events catalog', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  const hJson = await health.json();
  assert.equal(hJson.status, 'ok');

  const eventsRes = await fetch(`${baseUrl}/api/events`);
  assert.equal(eventsRes.status, 200);
  const eJson = await eventsRes.json();
  assert.equal(eJson.success, true);
  assert.equal(eJson.events.length, 14);
});

test('2. Security headers, CSP, no X-Powered-By, RateLimit headers', async () => {
  const res = await fetch(`${baseUrl}/api/events`);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.ok(res.headers.get('content-security-policy'));
  assert.ok(res.headers.get('ratelimit-limit'));
});

test('3. Dotfile shielding blocks /.env', async () => {
  const res = await fetch(`${baseUrl}/.env`);
  assert.ok(res.status === 403 || res.status === 404);
});

test('4. Payload size cap returns HTTP 413 for >16kb JSON', async () => {
  const big = 'A'.repeat(20000);
  const res = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: big })
  });
  assert.equal(res.status, 413);
});

test('5. Strict validation rejects invalid email, phone, and ticketId', async () => {
  const badEmail = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test User',
      email: 'not-an-email',
      phone: '9876543210',
      college: 'IILM University',
      eventId: 'hackathon-24h'
    })
  });
  assert.equal(badEmail.status, 400);

  const badPhone = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test User',
      email: 'test@iilm.edu',
      phone: '123',
      college: 'IILM University',
      eventId: 'hackathon-24h'
    })
  });
  assert.equal(badPhone.status, 400);

  const badTicket = await fetch(`${baseUrl}/api/ticket/INVALID-ID`);
  assert.equal(badTicket.status, 400);
});

test('6. End-to-end registration, XSS sanitization, payment, idempotency, QR, and gate check-in', async () => {
  // Register with XSS payload in name
  const regRes = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: '<script>alert(1)</script>Aarav Sharma',
      email: 'aarav.synapse@iilm.edu',
      phone: '+91 9876543210',
      college: 'IILM University, Gurugram',
      studentId: 'IILM-2027-01',
      eventId: 'hackathon-6h',
      role: 'Hacker',
      teamName: 'CyberVerve',
      teamMembers: ['Riya', 'Kabir']
    })
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.match(regData.ticketId, /^SYN27-[A-F0-9]{8}$/);
  assert.match(regData.paymentId, /^PAY-SYN27-\d{6}$/);
  assert.equal(regData.amount, 350);

  // Confirm payment
  const payRes = await fetch(`${baseUrl}/api/payment/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticketId: regData.ticketId,
      paymentId: regData.paymentId,
      paymentMethod: 'UPI',
      transactionRef: 'UTR123456789'
    })
  });
  assert.equal(payRes.status, 200);
  const payData = await payRes.json();
  assert.equal(payData.success, true);
  assert.equal(payData.ticket.registrationStatus, 'CONFIRMED');
  assert.equal(payData.ticket.paymentStatus, 'CAPTURED');
  assert.ok(!payData.ticket.fullName.includes('<'));
  assert.ok(payData.ticket.qrDataUrl.startsWith('data:image/png;base64,'));

  // Idempotent payment confirmation
  const payAgain = await fetch(`${baseUrl}/api/payment/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ticketId: regData.ticketId,
      paymentId: regData.paymentId,
      paymentMethod: 'UPI'
    })
  });
  assert.equal(payAgain.status, 200);
  const againJson = await payAgain.json();
  assert.equal(againJson.idempotent, true);

  // Duplicate confirmed registration blocked (409)
  const dupReg = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Aarav Sharma',
      email: 'aarav.synapse@iilm.edu',
      phone: '+91 9876543210',
      college: 'IILM University, Gurugram',
      eventId: 'hackathon-6h'
    })
  });
  assert.equal(dupReg.status, 409);

  // Verify before check-in (requires 6-digit Gate PIN)
  const unauthVerify = await fetch(`${baseUrl}/api/verify/${regData.ticketId}`);
  assert.equal(unauthVerify.status, 401);

  const v1 = await fetch(`${baseUrl}/api/verify/${regData.ticketId}`, {
    headers: { 'x-gate-token': '121121' }
  });
  const v1Json = await v1.json();
  assert.equal(v1Json.valid, true);
  assert.equal(v1Json.alreadyCheckedIn, false);

  // Gate check-in
  const c1 = await fetch(`${baseUrl}/api/checkin/${regData.ticketId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gate-token': '121121' },
    body: JSON.stringify({ gateName: 'Gate 02 — Tech Wing', scannedBy: 'Mayank' })
  });
  assert.equal(c1.status, 200);

  // Duplicate check-in rejected (409)
  const c2 = await fetch(`${baseUrl}/api/checkin/${regData.ticketId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gate-token': '121121' },
    body: JSON.stringify({ gateName: 'Gate 02 — Tech Wing' })
  });
  assert.equal(c2.status, 409);

  // Verify after check-in
  const v2 = await fetch(`${baseUrl}/api/verify/${regData.ticketId}`, {
    headers: { 'x-gate-token': '121121' }
  });
  const v2Json = await v2.json();
  assert.equal(v2Json.valid, true);
  assert.equal(v2Json.alreadyCheckedIn, true);
  assert.ok(v2Json.checkinTime);
  // Verify hospitality stay & food add-on fee calculation (1 night 400 + snack 50 + lunch/dinner 88 = 538)
  const stayRes = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Riya Verma',
      email: 'riya.stay@iilm.edu',
      phone: '+91 9876543211',
      college: 'DTU Delhi',
      eventId: 'hospitality-pass',
      stayNights: 1,
      snackBreakfast: true,
      lunchDinner: true
    })
  });
  assert.equal(stayRes.status, 201);
  const stayData = await stayRes.json();
  assert.equal(stayData.amount, 538);
});

test('7. Admin endpoints enforce 6-digit PIN and return stats + CSV', async () => {
  const unauth = await fetch(`${baseUrl}/api/admin/stats`);
  assert.equal(unauth.status, 401);

  const pinVerify = await fetch(`${baseUrl}/api/auth/verify-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'admin', pin: '123001' })
  });
  assert.equal(pinVerify.status, 200);

  const statsRes = await fetch(`${baseUrl}/api/admin/stats`, {
    headers: { 'x-admin-token': '123001' }
  });
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.equal(stats.totalRegistrations, 2);
  assert.equal(stats.confirmedRegistrations, 1);
  assert.equal(stats.totalRevenue, 350);
  assert.equal(stats.totalCheckins, 1);

  const csvRes = await fetch(`${baseUrl}/api/admin/registrations?format=csv`, {
    headers: { 'x-admin-token': '123001' }
  });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('SYN27-'));
  assert.ok(csvText.includes('aarav.synapse@iilm.edu'));
});
