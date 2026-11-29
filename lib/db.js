// Connexion PostgreSQL (pool réutilisé entre deux appels d'une même fonction serverless)
const fs = require('fs');
const { Pool } = require('pg');
const { parse } = require('pg-connection-string');

// Lit DATABASE_URL et décide NOUS-MÊMES de la connexion chiffrée (SSL).
// (La bibliothèque pg ignorerait nos réglages dès que l'adresse contient « ?sslmode=require », ce qui est le cas chez Neon.)
//   - base locale (localhost) ou PGSSL=disable ou sslmode=disable : pas de SSL
//   - sinon : SSL avec vérification du certificat (recommandé)
//       PGSSL_CA_FILE=chemin/vers/ca.pem       -> certificat à faire confiance (antivirus/proxy, ou CA de ta base)
//       PGSSL_REJECT_UNAUTHORIZED=false        -> ne pas vérifier le certificat (dépannage local uniquement)
function buildConfig(url) {
    // On retire « sslmode » de l'adresse avant lecture (on le gère nous-mêmes plus bas ; cela évite un avertissement de pg)
    const cfg = parse(url.replace(/([?&])sslmode=[^&#]*&?/i, '$1').replace(/[?&]$/, ''));   // lève une erreur si l'adresse est mal formée
    let mode = '';
    try { mode = (new URL(url).searchParams.get('sslmode') || '').toLowerCase(); } catch {}
    const local = /^(localhost|127\.0\.0\.1|::1)$/.test(cfg.host || '') || process.env.PGSSL === 'disable' || mode === 'disable';
    if (local) {
        cfg.ssl = false;
    } else {
        const insecure = process.env.PGSSL_REJECT_UNAUTHORIZED === 'false' || mode === 'no-verify';
        cfg.ssl = { rejectUnauthorized: !insecure };
        if (process.env.PGSSL_CA_FILE) cfg.ssl.ca = fs.readFileSync(process.env.PGSSL_CA_FILE, 'utf8');
    }
    return cfg;
}

let pool;
function getPool() {
    if (pool) return pool;
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
    pool = new Pool({
        ...buildConfig(url),
        max: 3,                          // peu de connexions : chaque fonction serverless a son propre pool
        idleTimeoutMillis: 10000,
        connectionTimeoutMillis: 8000
    });
    pool.on('error', err => console.error('[pg] erreur sur une connexion inactive :', err.message));
    return pool;
}

// async : une adresse DATABASE_URL invalide devient une erreur « rattrapable » au lieu de faire planter le programme
const query = async (text, params) => getPool().query(text, params);

// Transaction : tout réussit ou rien n'est enregistré
async function tx(fn) {
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch {}
        throw err;
    } finally {
        client.release();
    }
}

module.exports = { getPool, query, tx };