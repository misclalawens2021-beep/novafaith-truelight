// POST /api/auth/google  { access_token }  ->  200 { user }
// Le jeton est VÉRIFIÉ côté serveur auprès de Google (le navigateur ne peut pas se déclarer « Alice »).
const { query } = require('../../lib/db');
const { handler, send, allow, protectWrite, readJson, HttpError } = require('../../lib/http');
const V = require('../../lib/validate');
const A = require('../../lib/auth');
const { GOOGLE_CLIENT_ID } = require('../../lib/config');

async function getJson(url, headers) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
        const r = await fetch(url, { headers, signal: ctrl.signal });
        if (!r.ok) return null;
        return await r.json();
    } catch { return null; } finally { clearTimeout(timer); }
}

module.exports = handler(async (req, res) => {
    allow(req, ['POST']);
    protectWrite(req);
    const { access_token: token } = await readJson(req);
    if (typeof token !== 'string' || token.length < 10 || token.length > 2048) throw new HttpError(400, 'invalid_token');

    // 1) le jeton a bien été émis pour NOTRE application
    const info = await getJson('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token));
    if (!info || (info.aud !== GOOGLE_CLIENT_ID && info.azp !== GOOGLE_CLIENT_ID)) throw new HttpError(401, 'invalid_token');

    // 2) profil (e-mail vérifié par Google)
    const profile = await getJson('https://www.googleapis.com/oauth2/v3/userinfo', { Authorization: 'Bearer ' + token });
    if (!profile || !(profile.email_verified === true || profile.email_verified === 'true')) throw new HttpError(401, 'invalid_token');
    const email = V.email(profile.email);
    const name = V.str(profile.name, 100) || email.split('@')[0];

    let { rows } = await query('SELECT id, name, email FROM users WHERE email = $1', [email]);
    if (!rows.length) {
        ({ rows } = await query(
            `INSERT INTO users (name, email, provider) VALUES ($1, $2, 'google')
             ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id, name, email`, [name, email]));
    }
    await A.createSession(req, res, rows[0].id);
    send(res, 200, { user: { name: rows[0].name, email: rows[0].email } });
});
