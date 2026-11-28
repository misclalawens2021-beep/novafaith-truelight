// POST /api/auth/register  { name, email, password }  ->  201 { user }
const { query } = require('../../lib/db');
const { handler, send, allow, protectWrite, readJson } = require('../../lib/http');
const V = require('../../lib/validate');
const A = require('../../lib/auth');

module.exports = handler(async (req, res) => {
    allow(req, ['POST']);
    protectWrite(req);
    const body = await readJson(req);
    await A.checkRateLimit('register', req, null);
    await A.recordAttempt('register', req, null);

    const name = V.name(body.name);
    const email = V.email(body.email);
    const password = V.password(body.password);

    const passwordHash = await A.hashPassword(password);
    const { rows } = await query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id, name, email`, [name, email, passwordHash]);
    if (!rows.length) return send(res, 409, { error: 'email_exists' });

    await A.createSession(req, res, rows[0].id);
    send(res, 201, { user: { name: rows[0].name, email: rows[0].email } });
});
