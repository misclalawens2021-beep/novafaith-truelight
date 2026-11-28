// Mots de passe (scrypt), sessions (cookie + table sessions) et anti force-brute
const crypto = require('crypto');
const { promisify } = require('util');
const { query } = require('./db');
const { HttpError, parseCookies, setCookie, clientIp } = require('./http');
const { COOKIE_NAME, SESSION_DAYS } = require('./config');

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 5, keylen: 32 };       // ≈ 16 Mo de mémoire, quelques centaines de ms

// ---------- Mots de passe : jamais en clair, sel aléatoire, format "scrypt$N$r$p$sel$hash" ----------
async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
    return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
    const [algo, N, r, p, salt, hash] = String(stored || '').split('$');
    if (algo !== 'scrypt' || !hash) return false;
    const expected = Buffer.from(hash, 'base64');
    const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// Compte inconnu : on fait quand même le calcul pour que la réponse ne soit pas plus rapide (évite de deviner quels e-mails existent)
let dummyHash;
async function burnTime(password) {
    dummyHash = dummyHash || await hashPassword('dummy-password-1');
    await verifyPassword(password, dummyHash);
}

// ---------- Sessions ----------
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

async function createSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    await query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`,
        [sha256(token), userId, SESSION_DAYS]);
    setCookie(res, req, COOKIE_NAME, token, { maxAgeSeconds: SESSION_DAYS * 86400 });
    if (Math.random() < 0.02) query('DELETE FROM sessions WHERE expires_at < now()').catch(() => {});   // ménage de temps en temps
}

async function getUser(req) {
    const token = parseCookies(req)[COOKIE_NAME];
    if (!token || token.length > 100) return null;
    const { rows } = await query(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(token)]);
    return rows[0] || null;
}

async function requireUser(req) {
    const user = await getUser(req);
    if (!user) throw new HttpError(401, 'unauthenticated');
    return user;
}

async function destroySession(req, res) {
    const token = parseCookies(req)[COOKIE_NAME];
    if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
    setCookie(res, req, COOKIE_NAME, '', { maxAgeSeconds: 0 });
}

// ---------- Anti force-brute ----------
const LIMITS = {
    login:    { perEmail: 8,  perIp: 40, windowMinutes: 15 },
    register: { perEmail: 100, perIp: 20, windowMinutes: 60 }
};

async function checkRateLimit(kind, req, email) {
    const L = LIMITS[kind];
    const ip = clientIp(req);
    const { rows } = await query(
        `SELECT count(*) FILTER (WHERE email = $2) AS by_email, count(*) FILTER (WHERE ip = $3) AS by_ip
         FROM login_attempts WHERE kind = $1 AND created_at > now() - make_interval(mins => $4)
           AND (email = $2 OR ip = $3)`, [kind, email || '', ip, L.windowMinutes]);
    if (+rows[0].by_email >= L.perEmail || +rows[0].by_ip >= L.perIp) throw new HttpError(429, 'rate_limited');
}
const recordAttempt = (kind, req, email) =>
    query('INSERT INTO login_attempts (kind, email, ip) VALUES ($1, $2, $3)', [kind, email || null, clientIp(req)]);
const clearAttempts = (kind, email) => query('DELETE FROM login_attempts WHERE kind = $1 AND email = $2', [kind, email]);

module.exports = { hashPassword, verifyPassword, burnTime, createSession, getUser, requireUser, destroySession, checkRateLimit, recordAttempt, clearAttempts };
