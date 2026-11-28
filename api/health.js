// GET /api/health  ->  { ok: true }  si la base répond (utile pour vérifier la configuration)
const { query } = require('../lib/db');
const { handler, send, allow } = require('../lib/http');

module.exports = handler(async (req, res) => {
    allow(req, ['GET']);
    await query('SELECT 1');
    send(res, 200, { ok: true });
});
