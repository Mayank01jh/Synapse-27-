'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { MongoClient } = require('mongodb');

let mongoClient = null;
let mongoDb = null;
let fallbackStore = null;

function getStorePath() {
  return process.env.MONGO_STORE_PATH || path.join(__dirname, '..', 'data', 'mongo-store.json');
}

function loadFallback() {
  if (fallbackStore) return fallbackStore;
  const storePath = getStorePath();
  if (storePath !== ':memory:' && fs.existsSync(storePath)) {
    try {
      fallbackStore = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    } catch {
      fallbackStore = null;
    }
  }
  if (!fallbackStore) {
    fallbackStore = {
      registrations: [],
      payments: [],
      checkins: [],
      audit_logs: [],
      idempotency_keys: []
    };
  }
  return fallbackStore;
}

function persistFallback() {
  const storePath = getStorePath();
  if (storePath === ':memory:' || !fallbackStore) return;
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${storePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(fallbackStore, null, 2), 'utf8');
  fs.renameSync(tmp, storePath);
}

function matchesQuery(doc, query = {}) {
  for (const [k, v] of Object.entries(query)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof RegExp)) {
      if ('$ne' in v && doc[k] === v.$ne) return false;
      if ('$in' in v && !v.$in.includes(doc[k])) return false;
      if ('$exists' in v && Boolean(k in doc && doc[k] !== undefined) !== v.$exists) return false;
      continue;
    }
    if (v instanceof RegExp) {
      if (!v.test(String(doc[k] || ''))) return false;
      continue;
    }
    if (doc[k] !== v) return false;
  }
  return true;
}

function createFallbackCollection(name) {
  return {
    async insertOne(doc) {
      const store = loadFallback();
      store[name] = store[name] || [];
      const copy = { _id: `${name}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...doc };
      store[name].push(copy);
      persistFallback();
      return { insertedId: copy._id };
    },
    async findOne(query = {}) {
      const store = loadFallback();
      const list = store[name] || [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (matchesQuery(list[i], query)) return { ...list[i] };
      }
      return null;
    },
    async findAll(query = {}, { sortDesc = true, limit = 0 } = {}) {
      const store = loadFallback();
      let list = (store[name] || []).filter((d) => matchesQuery(d, query)).map((d) => ({ ...d }));
      if (sortDesc) list.reverse();
      if (limit > 0) list = list.slice(0, limit);
      return list;
    },
    async updateOne(query, update) {
      const store = loadFallback();
      const list = store[name] || [];
      const idx = list.findIndex((d) => matchesQuery(d, query));
      if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) {
        list[idx] = { ...list[idx], ...update.$set };
      }
      persistFallback();
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async countDocuments(query = {}) {
      const store = loadFallback();
      return (store[name] || []).filter((d) => matchesQuery(d, query)).length;
    }
  };
}

function wrapMongoCollection(col) {
  return {
    insertOne: (doc) => col.insertOne(doc),
    findOne: (query = {}) => col.findOne(query, { sort: { _id: -1 } }),
    async findAll(query = {}, { sortDesc = true, limit = 0 } = {}) {
      let cursor = col.find(query).sort({ _id: sortDesc ? -1 : 1 });
      if (limit > 0) cursor = cursor.limit(limit);
      return cursor.toArray();
    },
    updateOne: (query, update) => col.updateOne(query, update),
    countDocuments: (query = {}) => col.countDocuments(query)
  };
}

async function initMongo() {
  if (mongoDb) return { mode: 'mongodb', db: mongoDb };
  const uri = process.env.MONGODB_URI;

  if (uri && process.env.MONGO_STORE_PATH !== ':memory:') {
    try {
      mongoClient = new MongoClient(uri, {
        maxPoolSize: Number(process.env.MONGO_MAX_POOL || 20),
        serverSelectionTimeoutMS: 4000,
        connectTimeoutMS: 4000
      });
      await mongoClient.connect();
      const dbName = process.env.MONGODB_DB || 'synapse2027';
      mongoDb = mongoClient.db(dbName);

      // Ensure indexes for fast queries & uniqueness
      await mongoDb.collection('registrations').createIndex({ ticketId: 1 }, { unique: true });
      await mongoDb.collection('registrations').createIndex({ email: 1, eventId: 1 });
      await mongoDb.collection('registrations').createIndex({ deletedAt: 1 });
      await mongoDb.collection('payments').createIndex({ paymentId: 1 }, { unique: true });
      await mongoDb.collection('payments').createIndex({ ticketId: 1 });
      await mongoDb.collection('checkins').createIndex({ ticketId: 1 }, { unique: true });
      await mongoDb.collection('audit_logs').createIndex({ createdAt: -1 });
      await mongoDb.collection('idempotency_keys').createIndex({ key: 1 }, { unique: true });

      return { mode: 'mongodb', db: mongoDb };
    } catch (err) {
      console.warn('MongoDB Atlas unavailable, falling back to local store:', err.code || err.message);
      if (mongoClient) {
        await mongoClient.close().catch(() => {});
        mongoClient = null;
      }
      mongoDb = null;
    }
  }

  loadFallback();
  return { mode: 'mongodb-local', db: null };
}

function getCollection(name) {
  if (mongoDb) {
    return wrapMongoCollection(mongoDb.collection(name));
  }
  return createFallbackCollection(name);
}

async function pingMongo() {
  if (mongoDb) {
    await mongoDb.command({ ping: 1 });
    return { status: 'connected', driver: 'mongodb' };
  }
  loadFallback();
  return { status: 'connected', driver: 'mongodb-local-store' };
}

async function closeMongo() {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    mongoDb = null;
  }
  fallbackStore = null;
}

module.exports = {
  initMongo,
  getCollection,
  pingMongo,
  closeMongo
};
