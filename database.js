const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("node:sqlite");
const { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } = require("node:crypto");

const dataFolder = path.join(__dirname, "data");
const databaseFile = path.join(dataFolder, "pamojaway.sqlite");
const samplePlacesFile = path.join(dataFolder, "places.json");

function openDatabase() {
  fs.mkdirSync(dataFolder, { recursive: true });
  const database = new Database(databaseFile);

  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS places (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      distance TEXT NOT NULL DEFAULT '',
      symbol TEXT NOT NULL DEFAULT '•',
      keywords TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      employer TEXT NOT NULL,
      location TEXT NOT NULL,
      type TEXT NOT NULL,
      pay TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL,
      description TEXT NOT NULL,
      sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_salt TEXT,
      password_hash TEXT,
      google_sub TEXT UNIQUE,
      photo_data TEXT NOT NULL DEFAULT '',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS work_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      service TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
  `);
  const userColumns = database.prepare("PRAGMA table_info(users)").all().map((column) => column.name);
  if (!userColumns.includes("email_verified")) {
    database.exec("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0");
  }
  database.exec("UPDATE users SET email_verified = 1 WHERE google_sub IS NOT NULL");
  database.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(Date.now());
  database.prepare("DELETE FROM email_verification_tokens WHERE expires_at <= ?").run(Date.now());

  const placeCount = database.prepare("SELECT COUNT(*) AS total FROM places").get().total;
  if (placeCount === 0) {
    const samplePlaces = JSON.parse(fs.readFileSync(samplePlacesFile, "utf8"));
    const insertPlace = database.prepare(`
      INSERT INTO places (id, name, category, description, distance, symbol, keywords)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    database.exec("BEGIN IMMEDIATE");
    try {
      for (const place of samplePlaces) {
        insertPlace.run(
          place.id,
          place.name,
          place.category,
          place.description,
          place.distance || "",
          place.symbol || "•",
          place.keywords || ""
        );
      }
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  const jobCount = database.prepare("SELECT COUNT(*) AS total FROM jobs").get().total;
  if (jobCount === 0) {
    const exampleJobs = [
      ["example-mechanic", "Motorcycle Mechanic", "Example local garage", "Kilimani, Nairobi", "Full-time", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: service and repair motorcycles. Applicants should have relevant hands-on experience.", 1],
      ["example-shop-assistant", "Shop Assistant", "Example neighbourhood shop", "Kilimani, Nairobi", "Part-time", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: help customers, arrange stock, and keep the shop tidy. Training may be provided.", 1],
      ["example-cleaner", "House Cleaner", "Example home services team", "Nairobi", "Casual", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: home cleaning shifts in Nairobi. Agree on duties and pay before accepting work.", 1],
      ["example-apprentice", "Electrical Assistant Apprentice", "Example repair workshop", "Nairobi", "Apprenticeship", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: assist a qualified electrician and learn through supervised practical work.", 1],
    ];
    const insertJob = database.prepare(`
      INSERT INTO jobs (id, title, employer, location, type, pay, contact, description, sample)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const job of exampleJobs) insertJob.run(...job);
  }

  return database;
}

function searchPlaces(database, { search = "", category = "" } = {}) {
  const normalizedSearch = search.trim().toLowerCase();
  const normalizedCategory = category.trim().toLowerCase();
  const statement = database.prepare(`
    SELECT id, name, category, description, distance, symbol
    FROM places
    WHERE (? = '' OR lower(category) = ?)
      AND (
        ? = '' OR instr(
          lower(name || ' ' || category || ' ' || description || ' ' || keywords),
          ?
        ) > 0
      )
    ORDER BY name COLLATE NOCASE
  `);

  return statement.all(normalizedCategory, normalizedCategory, normalizedSearch, normalizedSearch);
}

function searchJobs(database, { search = "", location = "", type = "" } = {}) {
  const query = search.trim().toLowerCase();
  const area = location.trim().toLowerCase();
  const workType = type.trim().toLowerCase();
  return database.prepare(`
    SELECT id, title, employer, location, type, pay, contact, description, sample, created_at AS createdAt
    FROM jobs
    WHERE (? = '' OR instr(lower(title || ' ' || employer || ' ' || description), ?) > 0)
      AND (? = '' OR instr(lower(location), ?) > 0)
      AND (? = '' OR lower(type) = ?)
    ORDER BY sample ASC, created_at DESC, title COLLATE NOCASE
  `).all(query, query, area, area, workType, workType);
}

function addJob(database, job) {
  const id = require("node:crypto").randomUUID();
  database.prepare(`
    INSERT INTO jobs (id, title, employer, location, type, pay, contact, description, sample)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, job.title, job.employer, job.location, job.type, job.pay, job.contact, job.description);
  return database.prepare(`
    SELECT id, title, employer, location, type, pay, contact, description, sample, created_at AS createdAt
    FROM jobs WHERE id = ?
  `).get(id);
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, email: user.email, name: user.name, photo: user.photo_data || "" };
}

function createUser(database, { name, email, password }) {
  const id = randomUUID();
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  database.prepare("INSERT INTO users (id, email, name, password_salt, password_hash) VALUES (?, ?, ?, ?, ?)")
    .run(id, email.toLowerCase(), name, salt, passwordHash);
  return publicUser(database.prepare("SELECT * FROM users WHERE id = ?").get(id));
}

function getPendingUserByEmail(database, email) {
  return database.prepare("SELECT id, email, name FROM users WHERE email = ? COLLATE NOCASE AND email_verified = 0 AND password_hash IS NOT NULL")
    .get(email.trim());
}

function updatePendingUser(database, userId, { name, password }) {
  const salt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  database.prepare("UPDATE users SET name = ?, password_salt = ?, password_hash = ? WHERE id = ? AND email_verified = 0")
    .run(name, salt, passwordHash, userId);
  return publicUser(database.prepare("SELECT * FROM users WHERE id = ?").get(userId));
}

function saveEmailVerificationToken(database, userId, token, expiresAt) {
  database.prepare("DELETE FROM email_verification_tokens WHERE user_id = ?").run(userId);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  database.prepare("INSERT INTO email_verification_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(tokenHash, userId, expiresAt);
}

function confirmEmailVerification(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const match = database.prepare(`
    SELECT user_id FROM email_verification_tokens WHERE token_hash = ? AND expires_at > ?
  `).get(tokenHash, Date.now());
  if (!match) return null;
  database.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(match.user_id);
  database.prepare("DELETE FROM email_verification_tokens WHERE token_hash = ?").run(tokenHash);
  return database.prepare("SELECT email FROM users WHERE id = ?").get(match.user_id)?.email || null;
}

function removePendingUser(database, userId) {
  database.prepare("DELETE FROM users WHERE id = ? AND email_verified = 0").run(userId);
}

function authenticateUser(database, email, password) {
  const user = database.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE").get(email.trim());
  if (!user || !user.password_salt || !user.password_hash) return null;
  const supplied = scryptSync(password, user.password_salt, 64);
  const expected = Buffer.from(user.password_hash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  return user.email_verified === 1 ? publicUser(user) : { unverified: true, email: user.email };
}

function storeSession(database, token, userId, expiresAt) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  database.prepare("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(tokenHash, userId, expiresAt);
}

function findSessionUser(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const user = database.prepare(`
    SELECT users.* FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id
    WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ? AND users.email_verified = 1
  `).get(tokenHash, Date.now());
  return publicUser(user);
}

function removeSession(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  database.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash);
}

function getUserByGoogle(database, { subject, email, name, photo }) {
  let user = database.prepare("SELECT * FROM users WHERE google_sub = ?").get(subject);
  if (!user) {
    user = database.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE").get(email);
    if (user) {
      database.prepare("UPDATE users SET google_sub = ?, name = ?, photo_data = ?, email_verified = 1 WHERE id = ?")
        .run(subject, name || user.name, photo || "", user.id);
    } else {
      const id = randomUUID();
      database.prepare("INSERT INTO users (id, email, name, google_sub, photo_data, email_verified) VALUES (?, ?, ?, ?, ?, 1)")
        .run(id, email.toLowerCase(), name || email.split("@")[0], subject, photo || "");
    }
    user = database.prepare("SELECT * FROM users WHERE google_sub = ?").get(subject);
  }
  return publicUser(user);
}

function updateUser(database, userId, { name, photo }) {
  database.prepare("UPDATE users SET name = ?, photo_data = ? WHERE id = ?").run(name, photo, userId);
  return publicUser(database.prepare("SELECT * FROM users WHERE id = ?").get(userId));
}

function listReviews(database) {
  return database.prepare(`
    SELECT r.id, r.provider, r.service, r.rating, r.comment, r.created_at AS createdAt,
      u.name AS author, u.photo_data AS authorPhoto
    FROM work_reviews r JOIN users u ON u.id = r.user_id
    WHERE u.email_verified = 1
    ORDER BY r.created_at DESC, r.rowid DESC LIMIT 50
  `).all();
}

function addReview(database, userId, review) {
  const id = randomUUID();
  database.prepare(`INSERT INTO work_reviews (id, user_id, provider, service, rating, comment)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, userId, review.provider, review.service, review.rating, review.comment);
  return id;
}

module.exports = { openDatabase, searchPlaces, searchJobs, addJob, publicUser, createUser, getPendingUserByEmail, updatePendingUser, saveEmailVerificationToken, confirmEmailVerification, removePendingUser, authenticateUser, storeSession, findSessionUser, removeSession, getUserByGoogle, updateUser, listReviews, addReview };
