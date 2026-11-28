// POST /api/auth/logout  ->  200 { ok: true }   (supprime la session en base et le cookie)
const { handler, send, allow, protectWrite } = require('../../lib/http');
const A = require('../../lib/auth');

module.exports = handler(async (req, res) => {
    allow(req, ['POST']);
    protectWrite(req);
    await A.destroySession(req, res);
    send(res, 200, { ok: true });
});
