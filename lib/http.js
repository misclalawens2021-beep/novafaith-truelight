// Petits outils HTTP (réponses JSON, erreurs, cookies, protection CSRF). Aucune dépendance.
const { explain } = require('./diagnose');
const MAX_BODY = 100 * 1024;   // 100 Ko
const DEV = !process.env.VERCEL && process.env.NODE_ENV !== 'production';   // en développement, on aide à comprendre l'erreur

class HttpError extends Error {
    constructor(status, code) { super(code); this.status = status; this.code = code; }
}

function send(res, status, data, headers = {}) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    for (const k in headers) res.setHeader(k, headers[k]);
    res.end(JSON.stringify(data));
}

function allow(req, methods) {
    if (!methods.includes(req.method)) throw new HttpError(405, 'method_not_allowed');
}

const host = req => req.headers['x-forwarded-host'] || req.headers.host || '';
const isHttps = req => (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted);

// Protection CSRF pour les requêtes qui modifient des données :
//  1) l'en-tête Origin (s'il existe) doit venir de notre propre site
//  2) le corps doit être du JSON (un formulaire HTML d'un autre site ne peut pas en envoyer)
//  Le cookie de session est en plus SameSite=Lax.
function protectWrite(req) {
    const origin = req.headers.origin;
    if (origin) {
        let ok = false;
        try { ok = new URL(origin).host === host(req); } catch {}
        if (!ok) throw new HttpError(403, 'bad_origin');
    } else if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) {
        throw new HttpError(403, 'bad_origin');
    }
    const type = (req.headers['content-type'] || '').toLowerCase();
    if (req.method !== 'DELETE' && !type.startsWith('application/json')) throw new HttpError(415, 'json_required');
}

async function readJson(req) {
    let raw;
    if (req.body !== undefined && req.body !== null) {            // Vercel a déjà lu le corps
        if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
        else if (typeof req.body === 'string') raw = req.body;
        else if (typeof req.body === 'object' && !Array.isArray(req.body)) return req.body;
        else throw new HttpError(400, 'invalid_json');
    } else {                                                      // serveur local : on lit le flux nous-mêmes
        const chunks = []; let size = 0;
        for await (const chunk of req) {
            size += chunk.length;
            if (size > MAX_BODY) throw new HttpError(413, 'too_large');
            chunks.push(chunk);
        }
        raw = Buffer.concat(chunks).toString('utf8');
    }
    if (raw.length > MAX_BODY) throw new HttpError(413, 'too_large');
    if (!raw.trim()) return {};
    try {
        const data = JSON.parse(raw);
        if (data === null || typeof data !== 'object' || Array.isArray(data)) throw 0;
        return data;
    } catch { throw new HttpError(400, 'invalid_json'); }
}

function parseCookies(req) {
    const out = {};
    for (const part of (req.headers.cookie || '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
}

function setCookie(res, req, name, value, { maxAgeSeconds } = {}) {
    const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (maxAgeSeconds !== undefined) parts.push(`Max-Age=${maxAgeSeconds}`);
    if (isHttps(req)) parts.push('Secure');
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', prev ? [].concat(prev, parts.join('; ')) : parts.join('; '));
}

const clientIp = req => ((req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || (req.socket && req.socket.remoteAddress) || 'unknown';

// Enveloppe commune : gère les erreurs une seule fois, sans jamais montrer de détail interne au visiteur
const handler = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (err) {
        if (err instanceof HttpError) return send(res, err.status, { error: err.code });
        const hint = explain(err);
        console.error('[api]', req.method, req.url, err);
        if (hint) console.error('   → ' + hint);
        // En ligne : réponse générique (aucun détail interne). En local : détail + conseil visibles dans l'onglet Réseau.
        send(res, 500, DEV ? { error: 'server_error', detail: err.message, hint } : { error: 'server_error' });
    }
};

module.exports = { HttpError, send, allow, protectWrite, readJson, parseCookies, setCookie, clientIp, isHttps, handler };
