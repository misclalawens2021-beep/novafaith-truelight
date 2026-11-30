// GET /api/health  ->  { ok: true }  si la base répond ET que les tables existent
//
// Diagnostic en ligne : si ça ne marche pas, la réponse reste volontairement vague pour le public ({ ok: false }).
// Pour voir la cause exacte, ajoute dans Vercel (Settings → Environment Variables) :  HEALTH_TOKEN = un-mot-secret-long
// puis redéploie et ouvre  /api/health?token=un-mot-secret-long   (en local, le détail est toujours affiché).
const crypto = require('crypto');
const { query } = require('../lib/db');
const { handler, send, allow } = require('../lib/http');
const { explain } = require('../lib/diagnose');

const sameSecret = (a, b) => {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

module.exports = handler(async (req, res) => {
    allow(req, ['GET']);
    const token = new URL(req.url, 'http://x').searchParams.get('token');
    const detailed = !process.env.VERCEL || (!!process.env.HEALTH_TOKEN && token !== null && sameSecret(token, process.env.HEALTH_TOKEN));
    try {
        await query('SELECT count(*) FROM products');          // vérifie la connexion ET l'existence des tables
        return send(res, 200, { ok: true });
    } catch (err) {
        console.error('[health]', err.message);
        const body = { ok: false };
        if (detailed) {
            body.detail = err.message;
            body.hint = explain(err);
            body.databaseUrlDefined = !!process.env.DATABASE_URL;
            body.node = process.version;
        }
        return send(res, 503, body);
    }
});