'use strict';

const { getCollection } = require('./mongo');

async function recordAuditLog({ action, actor = 'system', targetId = null, details = {} }) {
  try {
    const col = getCollection('audit_logs');
    await col.insertOne({
      action,
      actor,
      targetId,
      details,
      createdAt: new Date().toISOString(),
      istTime: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    });
  } catch {
    // Audit logging must not crash primary transaction
  }
}

async function withRetryAndTimeout(fn, { retries = 2, timeoutMs = 8000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await Promise.race([
        fn(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Operation timed out')), timeoutMs))
      ]);
      return result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

module.exports = { recordAuditLog, withRetryAndTimeout };
