const http = require("node:http");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { openDatabase, searchPlaces, searchJobs, addJob, createUser, getPendingUserByEmail, updatePendingUser, saveEmailVerificationToken, confirmEmailVerification, removePendingUser, authenticateUser, storeSession, findSessionUser, removeSession, getUserByGoogle, updateUser, listReviews, addReview } = require("./mongo-database");

const projectFolder = __dirname;
const port = Number(process.env.PORT) || 3000;
let database;
const verificationAttempts = new Map();
const loginAttempts = new Map();

function loadLocalSecrets() {
  const envFile = path.join(projectFolder, ".env");
  if (!fsSync.existsSync(envFile)) return;

  const lines = fsSync.readFileSync(envFile, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

loadLocalSecrets();

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function applySecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "geolocation=(self), camera=(), microphone=()");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    "connect-src 'self' https://accounts.google.com https://ipwho.is https://nominatim.openstreetmap.org",
    "frame-src https://accounts.google.com",
  ].join("; "));
  let httpsDeployment = process.env.NODE_ENV === "production";
  try {
    httpsDeployment ||= new URL(process.env.APP_BASE_URL).protocol === "https:";
  } catch {}
  if (httpsDeployment) response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

function isSameOriginRequest(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    const expected = process.env.APP_BASE_URL
      ? new URL(process.env.APP_BASE_URL).origin
      : `http://${request.headers.host || "localhost:3000"}`;
    return new URL(origin).origin === expected;
  } catch {
    return false;
  }
}

function allowLoginAttempt(request, email) {
  const now = Date.now();
  const windowStart = now - 15 * 60 * 1000;
  const key = `email:${email}`;
  const recent = (loginAttempts.get(key) || []).filter((time) => time > windowStart);
  if (recent.length >= 12) return false;
  loginAttempts.set(key, [...recent, now]);
  if (loginAttempts.size > 10000) {
    for (const [key, times] of loginAttempts) {
      const fresh = times.filter((time) => time > windowStart);
      if (fresh.length) loginAttempts.set(key, fresh);
      else loginAttempts.delete(key);
    }
  }
  return true;
}

function sendVerificationPage(response, title, message, token = "") {
  const action = token
    ? `<form method="post" action="/api/auth/verify?token=${encodeURIComponent(token)}"><button type="submit">Confirm email address</button></form>`
    : `<a href="/">Return to PamojaWay</a>`;
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · PamojaWay</title><body style="font:16px system-ui;max-width:560px;margin:12vh auto;padding:24px;color:#18352b"><h1>${title}</h1><p>${message}</p>${action}</body></html>`);
}

function verificationConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL && process.env.APP_BASE_URL);
}

function allowVerificationRequest(email) {
  const now = Date.now();
  const windowStart = now - 15 * 60 * 1000;
  const key = `email:${email}`;
  const recent = (verificationAttempts.get(key) || []).filter((time) => time > windowStart);
  if (recent.length >= 3) return false;
  verificationAttempts.set(key, [...recent, now]);
  if (verificationAttempts.size > 10000) {
    for (const [key, times] of verificationAttempts) {
      const fresh = times.filter((time) => time > windowStart);
      if (fresh.length) verificationAttempts.set(key, fresh);
      else verificationAttempts.delete(key);
    }
  }
  return true;
}

async function sendVerificationEmail({ email, name, token }) {
  if (!verificationConfigured()) throw new Error("Email verification is not configured yet. Add the Resend settings to .env first.");
  const verifyUrl = new URL("/api/auth/verify", process.env.APP_BASE_URL);
  verifyUrl.searchParams.set("token", token);
  const safeName = String(name).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL,
      to: [email],
      subject: "Confirm your PamojaWay email",
      html: `<p>Hello ${safeName},</p><p>Confirm this email address to activate your PamojaWay account.</p><p><a href="${verifyUrl.href}">Confirm my email</a></p><p>This link expires in 30 minutes. If you did not request it, ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.error(`Resend could not send a verification email (HTTP ${response.status}).`);
    throw new Error("PamojaWay could not send the verification email. Check your Resend sender setup and try again.");
  }
}

async function sessionUser(request) {
  const cookieHeader = request.headers.cookie || "";
  const sessionCookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("pw_session="));
  const token = sessionCookie?.slice("pw_session=".length);
  return token ? await findSessionUser(database, token) : null;
}

async function setSession(response, user) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  await storeSession(database, token, user.id, expiresAt);
  let httpsDeployment = process.env.NODE_ENV === "production";
  try {
    httpsDeployment ||= new URL(process.env.APP_BASE_URL).protocol === "https:";
  } catch {}
  const secure = httpsDeployment ? "; Secure" : "";
  response.setHeader("Set-Cookie", `pw_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure}`);
}

async function clearSession(request, response) {
  const cookieHeader = request.headers.cookie || "";
  const sessionCookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("pw_session="));
  const token = sessionCookie?.slice("pw_session=".length);
  if (token) await removeSession(database, token);
  let httpsDeployment = process.env.NODE_ENV === "production";
  try {
    httpsDeployment ||= new URL(process.env.APP_BASE_URL).protocol === "https:";
  } catch {}
  const secure = httpsDeployment ? "; Secure" : "";
  response.setHeader("Set-Cookie", `pw_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

async function readJson(request, maximum = 2_500_000) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > maximum) throw new Error("The submitted information is too large.");
  }
  return JSON.parse(body || "{}");
}

async function sendSession(response, user) {
  await setSession(response, user);
  sendJson(response, 200, { user });
}

async function handleAccountApi(request, requestUrl, response) {
  const route = requestUrl.pathname;
  const user = await sessionUser(request);
  if (route === "/api/auth/config" && request.method === "GET") {
    sendJson(response, 200, { googleClientId: process.env.GOOGLE_OAUTH_CLIENT_ID || "", emailVerificationConfigured: verificationConfigured() });
    return;
  }
  if (route === "/api/auth/me" && request.method === "GET") {
    sendJson(response, 200, { user });
    return;
  }
  if (route === "/api/reviews" && request.method === "GET") {
    sendJson(response, 200, { reviews: await listReviews(database) });
    return;
  }
  if (route === "/api/auth/verify" && request.method === "GET") {
    const token = requestUrl.searchParams.get("token") || "";
    if (!/^[a-f0-9]{64}$/.test(token)) {
      sendVerificationPage(response, "That link is not valid", "Ask PamojaWay to send you a fresh verification email.");
      return;
    }
    sendVerificationPage(response, "Confirm your email", "Select the button below to activate your PamojaWay account.", token);
    return;
  }
  if (route === "/api/auth/verify" && request.method === "POST") {
    const token = requestUrl.searchParams.get("token") || "";
    const email = /^[a-f0-9]{64}$/.test(token) ? await confirmEmailVerification(database, token) : null;
    if (!email) {
      sendVerificationPage(response, "This link has expired", "Request a new verification email from the sign-in form.");
      return;
    }
    sendVerificationPage(response, "Email confirmed", "Your PamojaWay account is ready. Return to the website and sign in.");
    return;
  }
  if (request.method !== "POST") {
    sendJson(response, 405, { error: "This account action is not available." });
    return;
  }

  try {
    if (route === "/api/auth/signup") {
      const input = await readJson(request, 12000);
      const name = typeof input.name === "string" ? input.name.trim() : "";
      const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
      const password = typeof input.password === "string" ? input.password : "";
      if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 7 || password.length > 256) {
        sendJson(response, 400, { error: "Enter your name, a valid email, and a password with at least 7 characters." });
        return;
      }
      if (!allowVerificationRequest(email)) {
        sendJson(response, 429, { error: "Too many verification requests. Wait 15 minutes, then try again." });
        return;
      }
      if (!verificationConfigured()) {
        sendJson(response, 503, { error: "Email verification is not ready yet. PamojaWay will only create email accounts after its Resend sender is configured." });
        return;
      }
      let pendingUser = await getPendingUserByEmail(database, email);
      let createdPendingUser = false;
      try {
        if (pendingUser) {
          await updatePendingUser(database, pendingUser.id, { name, password });
        } else {
          pendingUser = await createUser(database, { name, email, password });
          createdPendingUser = true;
        }
        const token = randomBytes(32).toString("hex");
        await saveEmailVerificationToken(database, pendingUser.id, token, Date.now() + 30 * 60 * 1000);
        await sendVerificationEmail({ email, name, token });
        sendJson(response, 200, { verificationRequired: true, message: "Check your inbox and confirm your email before signing in." });
      } catch (error) {
        if (error.code === 11000 || /UNIQUE|E11000|duplicate key/i.test(String(error.message))) sendJson(response, 409, { error: "An account already uses that email. Sign in instead." });
        else {
          if (createdPendingUser && pendingUser) await removePendingUser(database, pendingUser.id);
          console.error("Signup processing failed.", error.code || error.name || "unknown error");
          sendJson(response, 502, { error: "PamojaWay could not finish sign-up. Check the email setup or try again later." });
        }
      }
      return;
    }
    if (route === "/api/auth/verification/resend") {
      const input = await readJson(request, 12000);
      const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
      if (!allowVerificationRequest(email)) {
        sendJson(response, 429, { error: "Too many verification requests. Wait 15 minutes, then try again." });
        return;
      }
      if (!verificationConfigured()) {
        sendJson(response, 503, { error: "Email verification is not configured yet." });
        return;
      }
      const pendingUser = await getPendingUserByEmail(database, email);
      if (pendingUser) {
        const token = randomBytes(32).toString("hex");
        await saveEmailVerificationToken(database, pendingUser.id, token, Date.now() + 30 * 60 * 1000);
        await sendVerificationEmail({ email, name: pendingUser.name, token });
      }
      sendJson(response, 200, { message: "If an unverified account uses that email, a fresh link has been sent." });
      return;
    }
    if (route === "/api/auth/login") {
      const input = await readJson(request, 12000);
      const email = typeof input.email === "string" ? input.email.trim() : "";
      const password = typeof input.password === "string" ? input.password : "";
      if (!allowLoginAttempt(request, email.toLowerCase())) {
        sendJson(response, 429, { error: "Too many sign-in attempts. Wait 15 minutes, then try again." });
        return;
      }
      const signedInUser = await authenticateUser(database, email, password);
      if (signedInUser?.unverified) {
        sendJson(response, 403, { error: "This email still needs verification. Request a new verification link." });
        return;
      }
      if (!signedInUser) {
        sendJson(response, 401, { error: "That email and password did not match an account." });
        return;
      }
      await sendSession(response, signedInUser);
      return;
    }
    if (route === "/api/auth/google") {
      if (!process.env.GOOGLE_OAUTH_CLIENT_ID) {
        sendJson(response, 503, { error: "Google sign-in needs a Google web client ID. Use email sign-in for now." });
        return;
      }
      const input = await readJson(request, 12000);
      if (typeof input.credential !== "string" || input.credential.length > 10000) {
        sendJson(response, 400, { error: "Google could not provide a sign-in credential." });
        return;
      }
      const verifyResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(input.credential)}`, { signal: AbortSignal.timeout(10000) });
      if (!verifyResponse.ok) {
        sendJson(response, 401, { error: "Google sign-in could not be verified. Please try again." });
        return;
      }
      const claims = await verifyResponse.json();
      const validIssuer = ["accounts.google.com", "https://accounts.google.com"].includes(claims.iss);
      const validToken = claims.aud === process.env.GOOGLE_OAUTH_CLIENT_ID && validIssuer
        && Number(claims.exp) * 1000 > Date.now() && claims.email_verified === "true" && claims.sub && claims.email;
      if (!validToken) {
        sendJson(response, 401, { error: "Google could not confirm this account. Please try again." });
        return;
      }
      await sendSession(response, await getUserByGoogle(database, { subject: claims.sub, email: claims.email, name: claims.name, photo: claims.picture }));
      return;
    }
    if (route === "/api/auth/profile") {
      if (!user) {
        sendJson(response, 401, { error: "Sign in to edit your profile." });
        return;
      }
      const input = await readJson(request);
      const name = typeof input.name === "string" ? input.name.trim() : "";
      const photo = typeof input.photo === "string" ? input.photo : "";
      if (!name || name.length > 80) {
        sendJson(response, 400, { error: "Your display name must be between 1 and 80 characters." });
        return;
      }
      const isUploadedImage = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(photo) && photo.length <= 2_000_000;
      const isGoogleProfileImage = /^https:\/\/lh3\.googleusercontent\.com\/[A-Za-z0-9/_=-]{1,1000}$/.test(photo);
      if (photo && !isUploadedImage && !isGoogleProfileImage) {
        sendJson(response, 400, { error: "Choose a PNG, JPG, or WEBP profile picture smaller than about 1.5 MB." });
        return;
      }
      const updatedUser = await updateUser(database, user.id, { name, photo });
      sendJson(response, 200, { user: updatedUser });
      return;
    }
    if (route === "/api/auth/logout") {
      await clearSession(request, response);
      sendJson(response, 200, { ok: true });
      return;
    }
    if (route === "/api/reviews") {
      if (!user) {
        sendJson(response, 401, { error: "Sign in to post a review." });
        return;
      }
      const input = await readJson(request, 20000);
      const provider = typeof input.provider === "string" ? input.provider.trim() : "";
      const service = typeof input.service === "string" ? input.service.trim() : "";
      const comment = typeof input.comment === "string" ? input.comment.trim() : "";
      const rating = Number(input.rating);
      if (!provider || provider.length > 100 || !service || service.length > 80 || !Number.isInteger(rating) || rating < 1 || rating > 5 || !comment || comment.length > 600) {
        sendJson(response, 400, { error: "Add the worker or business, work type, a one-to-five star rating, and a short review." });
        return;
      }
      await addReview(database, user.id, { provider, service, rating, comment });
      sendJson(response, 201, { ok: true });
      return;
    }
    sendJson(response, 404, { error: "That account page could not be found." });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof SyntaxError ? "The submitted information could not be read." : error.message });
  }
}

function distanceInKilometres(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(toLatitude - fromLatitude);
  const longitudeDifference = radians(toLongitude - fromLongitude);
  const arc = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(radians(fromLatitude)) * Math.cos(radians(toLatitude))
    * Math.sin(longitudeDifference / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

async function searchGooglePlaces({ search, category, latitude, longitude, hasLocation }) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;

  const query = [category, search].filter(Boolean).join(" ").trim();
  const isTextSearch = Boolean(query);
  const endpoint = isTextSearch
    ? "https://places.googleapis.com/v1/places:searchText"
    : "https://places.googleapis.com/v1/places:searchNearby";
  const circle = hasLocation ? { center: { latitude, longitude }, radius: 15000 } : null;
  const body = isTextSearch
    ? {
        textQuery: query,
        maxResultCount: 20,
        ...(circle ? { rankPreference: "DISTANCE", locationBias: { circle } } : {}),
      }
    : {
        maxResultCount: 20,
        rankPreference: "DISTANCE",
        locationRestriction: { circle },
      };

  const googleResponse = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.googleMapsUri",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  if (!googleResponse.ok) {
    console.error(`Google Places request failed with status ${googleResponse.status}.`);
    throw new Error("Google Places could not complete the search.");
  }

  const payload = await googleResponse.json();
  const places = (payload.places || []).map((place) => {
    const placeLatitude = place.location?.latitude;
    const placeLongitude = place.location?.longitude;
    const kilometres = hasLocation && Number.isFinite(placeLatitude) && Number.isFinite(placeLongitude)
      ? distanceInKilometres(latitude, longitude, placeLatitude, placeLongitude)
      : null;
    const categoryName = (place.primaryType || "local place").replaceAll("_", " ");

    return {
      id: place.id,
      name: place.displayName?.text || "Unnamed place",
      category: categoryName,
      description: place.formattedAddress || categoryName,
      distance: kilometres === null ? "Nearby" : `${kilometres.toFixed(1)} km away`,
      symbol: "⌖",
      googleMapsUri: place.googleMapsUri || "",
    };
  });

  return places;
}

async function handlePlaces(requestUrl, response) {
  const search = requestUrl.searchParams.get("search") || "";
  const category = requestUrl.searchParams.get("category") || "";
  const latitudeValue = requestUrl.searchParams.get("latitude");
  const longitudeValue = requestUrl.searchParams.get("longitude");
  const latitude = latitudeValue === null ? NaN : Number(latitudeValue);
  const longitude = longitudeValue === null ? NaN : Number(longitudeValue);
  const hasLocation = latitudeValue !== null && longitudeValue !== null
    && Number.isFinite(latitude) && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;

  if (process.env.GOOGLE_MAPS_API_KEY && (hasLocation || search.trim() || category.trim())) {
    try {
      const places = await searchGooglePlaces({ search, category, latitude, longitude, hasLocation });
      sendJson(response, 200, { source: "google-places", hasLocation, places });
    } catch (error) {
      console.error(error.message);
      sendJson(response, 502, { error: "Google Places search is unavailable right now." });
    }
    return;
  }

  const places = await searchPlaces(database, { search, category });
  sendJson(response, 200, {
    source: "sample-database",
    needsLocation: Boolean(process.env.GOOGLE_MAPS_API_KEY) && !hasLocation,
    places,
  });
}

async function handleJobs(request, requestUrl, response) {
  if (!await sessionUser(request)) {
    sendJson(response, 401, { error: "Sign in or create a free account to find or post work." });
    return;
  }
  if (request.method === "GET") {
    const jobs = await searchJobs(database, {
      search: requestUrl.searchParams.get("search") || "",
      location: requestUrl.searchParams.get("location") || "",
      type: requestUrl.searchParams.get("type") || "",
    });
    sendJson(response, 200, { source: "local-job-board", jobs });
    return;
  }

  if (request.method !== "POST") {
    sendJson(response, 405, { error: "Use GET to search jobs or POST to add a job." });
    return;
  }

  try {
    const input = await readJson(request, 20000);
    const limits = { title: 100, employer: 100, location: 100, type: 30, pay: 80, contact: 160, description: 1200 };
    const job = {};
    for (const [field, max] of Object.entries(limits)) {
      job[field] = typeof input[field] === "string" ? input[field].trim() : "";
      if (job[field].length > max) throw new Error(`Please shorten the ${field} field.`);
    }
    const types = ["Full-time", "Part-time", "Casual", "Contract", "Apprenticeship"];
    if (!job.title || !job.employer || !job.location || !job.contact || !job.description || !types.includes(job.type)) {
      sendJson(response, 400, { error: "Fill in the required fields and choose a valid work type." });
      return;
    }
    sendJson(response, 201, { job: await addJob(database, job) });
  } catch (error) {
    sendJson(response, 400, { error: error instanceof SyntaxError ? "The job details could not be read." : error.message });
  }
}

async function serveFile(requestPath, response) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Invalid page path");
    return;
  }

  const relativeInput = decodedPath === "/" ? "index.html" : decodedPath.replace(/^[/\\]+/, "");
  const relativePath = path.normalize(relativeInput);
  const filePath = path.resolve(projectFolder, relativePath);
  const pathFromProject = path.relative(projectFolder, filePath);

  const allowedFiles = new Set([
    "index.html",
    "app.js",
    "dashboard.js",
    "styles.css",
    "favicon.svg",
    "google45d74cc313c2c32d.html",
    "sitemap.xml",
  ]);
  if (!allowedFiles.has(relativePath.replaceAll("\\", "/"))) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("Page not found");
    return;
  }

  if (pathFromProject === ".." || pathFromProject.startsWith(`..${path.sep}`) || path.isAbsolute(pathFromProject)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }

  try {
    const fileContents = await fs.readFile(filePath);
    const contentType = contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    response.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": filePath.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
    });
    response.end(fileContents);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Page not found");
  }
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("PamojaWay request failed:", error.message);
    if (!response.headersSent) sendJson(response, 503, { error: "PamojaWay could not complete that request. Please try again." });
    else response.end();
  });
});

async function handleRequest(request, response) {
  applySecurityHeaders(response);
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && !isSameOriginRequest(request)) {
    sendJson(response, 403, { error: "This request could not be verified. Reload PamojaWay and try again." });
    return;
  }
  if (requestUrl.pathname === "/api/jobs") {
    await handleJobs(request, requestUrl, response);
    return;
  }
  if (requestUrl.pathname.startsWith("/api/auth/") || requestUrl.pathname === "/api/reviews") {
    await handleAccountApi(request, requestUrl, response);
    return;
  }
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "This demo server only accepts GET requests." });
    return;
  }

  if (requestUrl.pathname === "/api/places") {
    await handlePlaces(requestUrl, response);
    return;
  }

  if (requestUrl.pathname === "/api/health") {
    try {
      await database.ping();
      sendJson(response, 200, { status: "ok", database: "mongodb", googlePlaces: process.env.GOOGLE_MAPS_API_KEY ? "configured" : "not configured" });
    } catch {
      sendJson(response, 503, { status: "error", database: "unavailable" });
    }
    return;
  }

  await serveFile(requestUrl.pathname, response);
}

async function startServer() {
  try {
    database = await openDatabase();
    server.listen(port, "0.0.0.0", () => {
      console.log(`PamojaWay is running on port ${port}`);
      console.log("MongoDB Atlas is connected.");
    });
  } catch (error) {
    console.error("PamojaWay could not connect to MongoDB Atlas:", error.message);
    process.exitCode = 1;
  }
}

startServer();

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already being used. Stop the other site or choose another PORT.`);
  } else {
    console.error("The site could not start:", error.message);
  }
  process.exitCode = 1;
});