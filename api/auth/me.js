// GET /api/auth/me  ->  200 { user } si connecté, 401 sinon
const { handler, send, allow } = require('../../lib/http');
const A = require('../../lib/auth');

module.exports = handler(async (req, res) => {
    allow(req, ['GET']);
    const user = await A.getUser(req);
    if (!user) return send(res, 401, { error: 'unauthenticated' });
    send(res, 200, { user: { name: user.name, email: user.email } });
});
