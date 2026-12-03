const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("node:sqlite");
const { MongoClient } = require("mongodb");
const { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } = require("node:crypto");

const legacyFile = path.join(__dirname, "data", "pamojaway.sqlite");
const samplePlacesFile = path.join(__dirname, "data", "places.json");

function idOf(value) {
  return String(value?._id ?? value?.id ?? "");
}

function dateValue(value) {
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string" && value) {
    const parsed = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: idOf(user), email: user.email, name: user.name, photo: user.photoData || "",
    registeredAt: user.createdAt ? dateValue(user.createdAt).toISOString() : null,
    updatedAt: user.updatedAt ? dateValue(user.updatedAt).toISOString() : null,
  };
}

function mapJob(job) {
  return {
    id: idOf(job), title: job.title, employer: job.employer, location: job.location,
    type: job.type, pay: job.pay, contact: job.contact, description: job.description,
    sample: Boolean(job.sample), createdAt: dateValue(job.createdAt).toISOString(),
  };
}

function mapPlace(place) {
  return {
    id: idOf(place), name: place.name, category: place.category,
    description: place.description, distance: place.distance || "", symbol: place.symbol || "•",
  };
}

async function importLegacySqlite(db) {
  if (!fs.existsSync(legacyFile)) return;
  const migrations = db.collection("_migrations");
  const migrationId = "sqlite-data-v1";
  if (await migrations.findOne({ _id: migrationId })) return;

  const sqlite = new Database(legacyFile, { readOnly: true });
  try {
    const definitions = [
      ["places", "SELECT * FROM places", (row) => ({
        _id: String(row.id), name: row.name, category: row.category, description: row.description,
        distance: row.distance || "", symbol: row.symbol || "•", keywords: row.keywords || "",
        createdAt: dateValue(row.created_at), updatedAt: dateValue(row.created_at),
      })],
      ["jobs", "SELECT * FROM jobs", (row) => ({
        _id: String(row.id), title: row.title, employer: row.employer, location: row.location,
        type: row.type, pay: row.pay || "", contact: row.contact, description: row.description,
        sample: Boolean(row.sample), createdAt: dateValue(row.created_at), updatedAt: dateValue(row.created_at),
      })],
      ["users", "SELECT * FROM users", (row) => ({
        _id: String(row.id), email: String(row.email).trim().toLowerCase(), name: row.name,
        passwordSalt: row.password_salt || "", passwordHash: row.password_hash || "",
        ...(row.google_sub ? { googleSub: row.google_sub } : {}), photoData: row.photo_data || "",
        emailVerified: Boolean(row.email_verified),
        emailVerifiedAt: null,
        createdAt: dateValue(row.created_at), updatedAt: dateValue(row.created_at),
      })],
      ["work_reviews", "SELECT * FROM work_reviews", (row) => ({
        _id: String(row.id), userId: String(row.user_id), provider: row.provider, service: row.service,
        rating: Number(row.rating), comment: row.comment, createdAt: dateValue(row.created_at), updatedAt: dateValue(row.created_at),
      })],
      ["auth_sessions", "SELECT * FROM auth_sessions WHERE expires_at > ?", (row) => ({
        _id: String(row.token_hash), userId: String(row.user_id), expiresAt: new Date(Number(row.expires_at)),
      }), Date.now()],
      ["email_verification_tokens", "SELECT * FROM email_verification_tokens WHERE expires_at > ?", (row) => ({
        _id: String(row.token_hash), userId: String(row.user_id), expiresAt: new Date(Number(row.expires_at)),
      }), Date.now()],
    ];

    for (const [collectionName, query, convert, parameter] of definitions) {
      const rows = sqlite.prepare(query).all(...(parameter === undefined ? [] : [parameter]));
      if (!rows.length) continue;
      const collection = db.collection(collectionName);
      await collection.bulkWrite(rows.map((row) => ({
        updateOne: { filter: { _id: convert(row)._id }, update: { $setOnInsert: convert(row) }, upsert: true },
      })), { ordered: false });
    }
    await migrations.insertOne({ _id: migrationId, completedAt: new Date() });
  } finally {
    sqlite.close();
  }
}

async function openDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing. Add the private Atlas connection string to .env.");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 15 });
  try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || "pamojaway");
  await db.command({ ping: 1 });
  await importLegacySqlite(db);

  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true, name: "users_email_unique" }),
    db.collection("users").createIndex({ googleSub: 1 }, { unique: true, sparse: true, name: "users_google_unique" }),
    db.collection("work_reviews").createIndex({ userId: 1, createdAt: -1 }, { name: "reviews_user_created" }),
    db.collection("auth_sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "sessions_expiry" }),
    db.collection("email_verification_tokens").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "verification_expiry" }),
    db.collection("jobs").createIndex({ createdAt: -1 }, { name: "jobs_created" }),
  ]);

  const places = db.collection("places");
  if (await places.estimatedDocumentCount() === 0) {
    const samples = JSON.parse(fs.readFileSync(samplePlacesFile, "utf8"));
    await places.insertMany(samples.map((place) => ({
      _id: String(place.id), name: place.name, category: place.category, description: place.description,
      distance: place.distance || "", symbol: place.symbol || "•", keywords: place.keywords || "",
      createdAt: new Date(), updatedAt: new Date(),
    })), { ordered: false });
  }
  const jobs = db.collection("jobs");
  if (await jobs.estimatedDocumentCount() === 0) {
    const rows = [
      ["example-mechanic", "Motorcycle Mechanic", "Example local garage", "Kilimani, Nairobi", "Full-time", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: service and repair motorcycles. Applicants should have relevant hands-on experience."],
      ["example-shop-assistant", "Shop Assistant", "Example neighbourhood shop", "Kilimani, Nairobi", "Part-time", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: help customers, arrange stock, and keep the shop tidy. Training may be provided."],
      ["example-cleaner", "House Cleaner", "Example home services team", "Nairobi", "Casual", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: home cleaning shifts in Nairobi. Agree on duties and pay before accepting work."],
      ["example-apprentice", "Electrical Assistant Apprentice", "Example repair workshop", "Nairobi", "Apprenticeship", "Pay to be agreed", "Example only · replace with a real employer contact", "Example listing: assist a qualified electrician and learn through supervised practical work."],
    ];
    const now = new Date();
    await jobs.insertMany(rows.map((row) => ({
      _id: row[0], title: row[1], employer: row[2], location: row[3], type: row[4], pay: row[5],
      contact: row[6], description: row[7], sample: true, createdAt: now, updatedAt: now,
    })), { ordered: false });
  }

  return {
    client,
    db,
    async ping() { await db.command({ ping: 1 }); return true; },
  };
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

async function searchPlaces(database, { search = "", category = "" } = {}) {
  const filters = [];
  if (category.trim()) filters.push({ category: new RegExp(`^${escapeRegex(category.trim())}$`, "i") });
  if (search.trim()) {
    const expression = new RegExp(escapeRegex(search.trim()), "i");
    filters.push({ $or: [{ name: expression }, { category: expression }, { description: expression }, { keywords: expression }] });
  }
  const query = filters.length ? { $and: filters } : {};
  return (await database.db.collection("places").find(query).sort({ name: 1 }).limit(100).toArray()).map(mapPlace);
}

async function searchJobs(database, { search = "", location = "", type = "" } = {}) {
  const filters = [];
  if (search.trim()) {
    const expression = new RegExp(escapeRegex(search.trim()), "i");
    filters.push({ $or: [{ title: expression }, { employer: expression }, { description: expression }] });
  }
  if (location.trim()) filters.push({ location: new RegExp(escapeRegex(location.trim()), "i") });
  if (type.trim()) filters.push({ type: new RegExp(`^${escapeRegex(type.trim())}$`, "i") });
  const query = filters.length ? { $and: filters } : {};
  return (await database.db.collection("jobs").find(query).sort({ sample: 1, createdAt: -1, title: 1 }).limit(200).toArray()).map(mapJob);
}

async function addJob(database, job) {
  const now = new Date();
  const document = { _id: randomUUID(), ...job, sample: false, createdAt: now, updatedAt: now };
  await database.db.collection("jobs").insertOne(document);
  return mapJob(document);
}

async function createUser(database, { name, email, password }) {
  const id = randomUUID();
  const passwordSalt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, passwordSalt, 64).toString("hex");
  const now = new Date();
  const user = { _id: id, email: email.toLowerCase(), name, passwordSalt, passwordHash, photoData: "", emailVerified: false, emailVerifiedAt: null, createdAt: now, updatedAt: now };
  await database.db.collection("users").insertOne(user);
  return publicUser(user);
}

async function getPendingUserByEmail(database, email) {
  const user = await database.db.collection("users").findOne({ email: email.trim().toLowerCase(), emailVerified: false, passwordHash: { $ne: "" } });
  return user ? { id: idOf(user), email: user.email, name: user.name } : null;
}

async function updatePendingUser(database, userId, { name, password }) {
  const passwordSalt = randomBytes(16).toString("hex");
  const passwordHash = scryptSync(password, passwordSalt, 64).toString("hex");
  const result = await database.db.collection("users").findOneAndUpdate(
    { _id: userId, emailVerified: false },
    { $set: { name, passwordSalt, passwordHash, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  return publicUser(result);
}

async function saveEmailVerificationToken(database, userId, token, expiresAt) {
  const tokens = database.db.collection("email_verification_tokens");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await tokens.deleteMany({ userId });
  await tokens.insertOne({ _id: tokenHash, userId, expiresAt: new Date(expiresAt), createdAt: new Date() });
}

async function confirmEmailVerification(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const tokens = database.db.collection("email_verification_tokens");
  const match = await tokens.findOne({ _id: tokenHash, expiresAt: { $gt: new Date() } });
  if (!match) return null;
  const now = new Date();
  const user = await database.db.collection("users").findOneAndUpdate(
    { _id: match.userId, emailVerified: false },
    { $set: { emailVerified: true, emailVerifiedAt: now, updatedAt: now } },
    { returnDocument: "after" },
  );
  await tokens.deleteOne({ _id: tokenHash });
  return user?.email || null;
}

async function removePendingUser(database, userId) {
  await database.db.collection("users").deleteOne({ _id: userId, emailVerified: false });
  await database.db.collection("email_verification_tokens").deleteMany({ userId });
}

async function authenticateUser(database, email, password) {
  const user = await database.db.collection("users").findOne({ email: email.trim().toLowerCase() });
  if (!user || !user.passwordSalt || !user.passwordHash) return null;
  const supplied = scryptSync(password, user.passwordSalt, 64);
  const expected = Buffer.from(user.passwordHash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  return user.emailVerified ? publicUser(user) : { unverified: true, email: user.email };
}

async function storeSession(database, token, userId, expiresAt) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await database.db.collection("auth_sessions").insertOne({ _id: tokenHash, userId, expiresAt: new Date(expiresAt), createdAt: new Date() });
}

async function findSessionUser(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const session = await database.db.collection("auth_sessions").findOne({ _id: tokenHash, expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await database.db.collection("users").findOne({ _id: session.userId, emailVerified: true });
  return publicUser(user);
}

async function removeSession(database, token) {
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await database.db.collection("auth_sessions").deleteOne({ _id: tokenHash });
}

async function getUserByGoogle(database, { subject, email, name, photo }) {
  const users = database.db.collection("users");
  let user = await users.findOne({ googleSub: subject });
  if (!user) {
    const normalizedEmail = email.toLowerCase();
    const existing = await users.findOne({ email: normalizedEmail });
    const now = new Date();
    if (existing) {
      await users.updateOne({ _id: existing._id }, { $set: { googleSub: subject, name: name || existing.name, photoData: photo || "", emailVerified: true, emailVerifiedAt: existing.emailVerifiedAt || now, updatedAt: now } });
      user = await users.findOne({ _id: existing._id });
    } else {
      user = { _id: randomUUID(), email: normalizedEmail, name: name || normalizedEmail.split("@")[0], passwordSalt: "", passwordHash: "", googleSub: subject, photoData: photo || "", emailVerified: true, emailVerifiedAt: now, createdAt: now, updatedAt: now };
      await users.insertOne(user);
    }
  }
  return publicUser(user);
}

async function updateUser(database, userId, { name, photo }) {
  const users = database.db.collection("users");
  const result = await users.findOneAndUpdate({ _id: userId }, { $set: { name, photoData: photo, updatedAt: new Date() } }, { returnDocument: "after" });
  return publicUser(result);
}

async function listReviews(database) {
  const rows = await database.db.collection("work_reviews").aggregate([
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 50 },
    { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "authorUser" } },
    { $unwind: "$authorUser" },
    { $match: { "authorUser.emailVerified": true } },
    { $project: { provider: 1, service: 1, rating: 1, comment: 1, createdAt: 1, author: "$authorUser.name", authorPhoto: "$authorUser.photoData" } },
  ]).toArray();
  return rows.map((review) => ({ id: idOf(review), provider: review.provider, service: review.service, rating: review.rating, comment: review.comment, createdAt: dateValue(review.createdAt).toISOString(), author: review.author, authorPhoto: review.authorPhoto || "" }));
}

async function addReview(database, userId, review) {
  const now = new Date();
  await database.db.collection("work_reviews").insertOne({ _id: randomUUID(), userId, provider: review.provider, service: review.service, rating: review.rating, comment: review.comment, createdAt: now, updatedAt: now });
}

module.exports = {
  openDatabase, searchPlaces, searchJobs, addJob, publicUser, createUser, getPendingUserByEmail,
  updatePendingUser, saveEmailVerificationToken, confirmEmailVerification, removePendingUser,
  authenticateUser, storeSession, findSessionUser, removeSession, getUserByGoogle, updateUser,
  listReviews, addReview,
};
