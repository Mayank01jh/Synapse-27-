'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { DatabaseSync } = require('node:sqlite');

let pgPool = null;
let fallbackDb = null;

function getFallbackPath() {
  return process.env.PG_FALLBACK_PATH || path.join(__dirname, '..', 'data', 'pg-roster.db');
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
    pgPool = new Pool({
      connectionString: connStr,
      max: Number(process.env.PG_MAX_POOL || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 4000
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
  getFallbackDb().prepare('SELECT 1').get();
  return { status: 'connected', driver: 'postgresql-local-roster' };
}

async function closePostgres() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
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
