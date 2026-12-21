'use strict';

const http = require('node:http');
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');

process.env.MONGO_STORE_PATH = ':memory:';
process.env.PG_FALLBACK_PATH = ':memory:';
process.env.DISABLE_ETHEREAL = 'true';
process.env.NODE_ENV = 'production';
process.env.ADMIN_KEY = '123001';
process.env.GATE_PIN = '121121';
process.env.SESSION_SECRET = 'test-session-secret-32-chars-long!';
process.env.DATA_ENCRYPTION_KEY = 'test-field-encryption-key-2027!';

const { app, initMongo, initPostgres, closeMongo, closePostgres } = require('./server');

let server;
let baseUrl;

before(async () => {
  await initMongo();
  await initPostgres();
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
  await closeMongo();
  await closePostgres();
});

test('1. Health check (MongoDB + PostgreSQL) & 14 official events catalog', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  const hJson = await health.json();
  assert.equal(hJson.status, 'ok');
  assert.equal(hJson.databases.mongodb.status, 'connected');
  assert.equal(hJson.databases.postgresql.status, 'connected');

  const eventsRes = await fetch(`${baseUrl}/api/events`);
  assert.equal(eventsRes.status, 200);
  const eJson = await eventsRes.json();
  assert.equal(eJson.success, true);
  assert.equal(eJson.events.length, 14);
});

test('2. Security headers, CSP, API version, Cache-Control, RateLimit headers', async () => {
  const res = await fetch(`${baseUrl}/api/events`);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('x-api-version'), '2.0.0');
  assert.ok(res.headers.get('x-request-id'));
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.ok(res.headers.get('content-security-policy'));
  assert.ok(res.headers.get('ratelimit-limit'));
});

test('3. Dotfile shielding, robots.txt, and custom 404', async () => {
  const envRes = await fetch(`${baseUrl}/.env`);
  assert.ok(envRes.status === 403 || envRes.status === 404);

  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robotsTxt = await robotsRes.text();
  assert.ok(robotsTxt.includes('Disallow: /admin'));

  const notFound = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFound.status, 404);
});

test('4. Payload size cap (413) & honeypot bot rejection (400)', async () => {
  const big = 'A'.repeat(20000);
  const res = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName: big })
  });
  assert.equal(res.status, 413);

  const botRes = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Bot',
      email: 'bot@spam.com',
      phone: '9876543210',
      college: 'Spam U',
      eventId: 'hackathon-6h',
      website: 'https://spam.example'
    })
  });
  assert.equal(botRes.status, 400);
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
      eventId: 'hackathon-6h'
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
      eventId: 'hackathon-6h'
    })
  });
  assert.equal(badPhone.status, 400);

  const badTicket = await fetch(`${baseUrl}/api/ticket/INVALID-ID`);
  assert.equal(badTicket.status, 400);
});

test('6. End-to-end MongoDB + Postgres dual-DB registration, payment, QR, check-in & privacy', async () => {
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
  assert.equal(regData.amount, 350);
  assert.equal(regData.amountPaise, 35000);

  const payRes = await fetch(`${baseUrl}/api/payment/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-test-1' },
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
  assert.ok(!payData.ticket.fullName.includes('<'));
  assert.ok(payData.ticket.qrDataUrl.startsWith('data:image/png;base64,'));

  // Idempotent replay
  const payAgain = await fetch(`${baseUrl}/api/payment/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketId: regData.ticketId, paymentId: regData.paymentId, paymentMethod: 'UPI' })
  });
  assert.equal((await payAgain.json()).idempotent, true);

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

  // Gate PIN & Check-in
  assert.equal((await fetch(`${baseUrl}/api/verify/${regData.ticketId}`)).status, 401);
  const v1 = await (await fetch(`${baseUrl}/api/verify/${regData.ticketId}`, { headers: { 'x-gate-token': '121121' } })).json();
  assert.equal(v1.valid, true);
  assert.equal(v1.alreadyCheckedIn, false);

  const c1 = await fetch(`${baseUrl}/api/checkin/${regData.ticketId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gate-token': '121121' },
    body: JSON.stringify({ gateName: 'Gate 02 — Tech Wing', scannedBy: 'VERVE Coordinator' })
  });
  assert.equal(c1.status, 200);
  assert.equal((await fetch(`${baseUrl}/api/checkin/${regData.ticketId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gate-token': '121121' },
    body: JSON.stringify({ gateName: 'Gate 02 — Tech Wing' })
  })).status, 409);

  // Hospitality add-ons fee calculation (1 night 400 + snack 50 + lunch 88 = 538)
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

  // Privacy export & soft delete
  const expRes = await fetch(`${baseUrl}/api/privacy/export?ticketId=${stayData.ticketId}&email=riya.stay@iilm.edu`);
  assert.equal(expRes.status, 200);
  const delRes = await fetch(`${baseUrl}/api/privacy/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketId: stayData.ticketId, email: 'riya.stay@iilm.edu' })
  });
  assert.equal(delRes.status, 200);
});

test('7. Admin endpoints enforce PIN/HttpOnly cookie, return stats, CSV & Postgres 4-col roster', async () => {
  assert.equal((await fetch(`${baseUrl}/api/admin/stats`)).status, 401);

  const pinRes = await fetch(`${baseUrl}/api/auth/verify-pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'admin', pin: '123001' })
  });
  assert.equal(pinRes.status, 200);
  const setCookie = pinRes.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes('HttpOnly') && setCookie.includes('SameSite=Strict'));

  const cookieHeader = setCookie.split(';')[0];
  const statsRes = await fetch(`${baseUrl}/api/admin/stats`, { headers: { Cookie: cookieHeader } });
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.equal(stats.totalRegistrations, 1); // Riya was soft-deleted
  assert.equal(stats.totalRevenue, 350);
  assert.equal(stats.totalCheckins, 1);

  // PostgreSQL roster must ONLY contain id, name, registration_date, contact, college_or_university
  const rosterRes = await fetch(`${baseUrl}/api/admin/roster`, { headers: { Cookie: cookieHeader } });
  assert.equal(rosterRes.status, 200);
  const rosterJson = await rosterRes.json();
  assert.equal(rosterJson.roster.length, 2);
  const cols = Object.keys(rosterJson.roster[0]).sort();
  assert.deepEqual(cols, ['college_or_university', 'contact', 'id', 'name', 'registration_date']);

  const csvRes = await fetch(`${baseUrl}/api/admin/registrations?format=csv`, {
    headers: { 'x-admin-token': '123001' }
  });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);

  // Verify CSV formula injection guard
  const formulaReg = await fetch(`${baseUrl}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: '=CMD|calc!A0',
      email: 'csv.guard@iilm.edu',
      phone: '+91 9876543219',
      college: '+IILM',
      eventId: 'hackathon-6h'
    })
  });
  assert.equal(formulaReg.status, 201);
  const csv2 = await (await fetch(`${baseUrl}/api/admin/registrations?format=csv`, {
    headers: { 'x-admin-token': '123001' }
  })).text();
  assert.ok(csv2.includes("'=CMD|calc!A0"));
  assert.ok(csv2.includes("'+IILM"));
});
