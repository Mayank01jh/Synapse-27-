'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { DatabaseSync } = require('node:sqlite');

let pgPool = null;
let supabaseReady = false;
let fallbackDb = null;

function getFallbackPath() {
  return process.env.PG_FALLBACK_PATH || path.join(__dirname, '..', 'data', 'pg-roster.db');
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || '';
  return url && key ? { url, key } : null;
}

function getFallbackDb() {
  if (fallbackDb) return fallbackDb;
  const p = getFallbackPath();
  if (p !== ':memory:') {
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(p);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS candidate_roster (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      registration_date TEXT NOT NULL,
      contact TEXT NOT NULL,
      college_or_university TEXT NOT NULL
    );
  `);
  db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (1, ?)').run(
    new Date().toISOString()
  );
  fallbackDb = db;
  return fallbackDb;
}

async function initPostgres() {
  const connStr = process.env.DATABASE_URL;
  if (connStr) {
    const isLocal = connStr.includes('localhost') || connStr.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString: connStr,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: Number(process.env.PG_MAX_POOL || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS candidate_roster (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        registration_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        contact TEXT NOT NULL,
        college_or_university TEXT NOT NULL
      );
      INSERT INTO schema_migrations (version) VALUES (1) ON CONFLICT (version) DO NOTHING;
    `);
    return { mode: 'postgresql' };
  }

  const sb = getSupabaseConfig();
  if (sb && process.env.PG_FALLBACK_PATH !== ':memory:') {
    try {
      const res = await fetch(`${sb.url}/rest/v1/candidate_roster?select=id&limit=1`, {
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`
        }
      });
      if (res.ok) {
        supabaseReady = true;
        return { mode: 'supabase-postgresql' };
      }
    } catch {
      // fall through to local fallback
    }
  }

  getFallbackDb();
  return { mode: 'postgresql-local' };
}

/**
 * PostgreSQL stores ONLY: name, date, contact, college_or_university.
 */
async function insertCandidateRoster({ name, registrationDate, contact, collegeOrUniversity }) {
  const isoDate = registrationDate || new Date().toISOString();
  if (pgPool) {
    const res = await pgPool.query(
      `INSERT INTO candidate_roster (name, registration_date, contact, college_or_university)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, registration_date, contact, college_or_university`,
      [name, isoDate, contact, collegeOrUniversity]
    );
    return res.rows[0];
  }

  if (supabaseReady) {
    const sb = getSupabaseConfig();
    const res = await fetch(`${sb.url}/rest/v1/candidate_roster`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({
        name,
        registration_date: isoDate,
        contact,
        college_or_university: collegeOrUniversity
      })
    });
    if (res.ok) {
      const rows = await res.json();
      return rows[0];
    }
  }

  const db = getFallbackDb();
  const info = db
    .prepare(
      `INSERT INTO candidate_roster (name, registration_date, contact, college_or_university)
       VALUES (?, ?, ?, ?)`
    )
    .run(name, isoDate, contact, collegeOrUniversity);

  return db
    .prepare(
      'SELECT id, name, registration_date, contact, college_or_university FROM candidate_roster WHERE id = ?'
    )
    .get(info.lastInsertRowid);
}

async function listCandidateRoster(limit = 200) {
  const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 200));
  if (pgPool) {
    const res = await pgPool.query(
      `SELECT id, name, registration_date, contact, college_or_university
       FROM candidate_roster
       ORDER BY id DESC
       LIMIT $1`,
      [safeLimit]
    );
    return res.rows;
  }

  if (supabaseReady) {
    const sb = getSupabaseConfig();
    const res = await fetch(
      `${sb.url}/rest/v1/candidate_roster?select=id,name,registration_date,contact,college_or_university&order=id.desc&limit=${safeLimit}`,
      {
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`
        }
      }
    );
    if (res.ok) {
      return res.json();
    }
  }

  const db = getFallbackDb();
  return db
    .prepare(
      `SELECT id, name, registration_date, contact, college_or_university
       FROM candidate_roster
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit);
}

async function pingPostgres() {
  if (pgPool) {
    await pgPool.query('SELECT 1');
    return { status: 'connected', driver: 'postgresql' };
  }
  if (supabaseReady) {
    const sb = getSupabaseConfig();
    const res = await fetch(`${sb.url}/rest/v1/candidate_roster?select=id&limit=1`, {
      headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` }
    });
    if (res.ok) {
      return { status: 'connected', driver: 'supabase-postgresql' };
    }
  }
  getFallbackDb().prepare('SELECT 1').get();
  return { status: 'connected', driver: 'postgresql-local-roster' };
}

async function closePostgres() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  supabaseReady = false;
  if (fallbackDb) {
    fallbackDb.close();
    fallbackDb = null;
  }
}

module.exports = {
  initPostgres,
  insertCandidateRoster,
  listCandidateRoster,
  pingPostgres,
  closePostgres
};
