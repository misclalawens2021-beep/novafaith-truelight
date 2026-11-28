// POST /api/auth/login  { email, password }  ->  200 { user }
const { query } = require('../../lib/db');
const { handler, send, allow, protectWrite, readJson, HttpError } = require('../../lib/http');
const V = require('../../lib/validate');
const A = require('../../lib/auth');

module.exports = handler(async (req, res) => {
    allow(req, ['POST']);
    protectWrite(req);
    const body = await readJson(req);
    if (typeof body.email !== 'string' || typeof body.password !== 'string' || !body.password || body.password.length > 200) {
        throw new HttpError(400, 'invalid_credentials');
    }
    const email = V.email(body.email);
    await A.checkRateLimit('login', req, email);

    const { rows } = await query('SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]);
    const user = rows[0];
    let ok = false;
    if (user && user.password_hash) ok = await A.verifyPassword(body.password, user.password_hash);
    else await A.burnTime(body.password);                     // compte inconnu ou compte Google : même durée de calcul

    if (!ok) {
        await A.recordAttempt('login', req, email);
        return send(res, 401, { error: 'bad_credentials' });
    }
    await A.clearAttempts('login', email);
    await A.createSession(req, res, user.id);
    send(res, 200, { user: { name: user.name, email: user.email } });
});
