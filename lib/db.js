// Connexion PostgreSQL (pool réutilisé entre deux appels d'une même fonction serverless)
const { Pool } = require('pg');

let pool;
function getPool() {
    if (pool) return pool;
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
    const local = /@(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(url) || process.env.PGSSL === 'disable';
    pool = new Pool({
        connectionString: url,
        // En ligne : connexion chiffrée et certificat vérifié. Si ton hébergeur utilise un certificat non reconnu,
        // mets PGSSL_REJECT_UNAUTHORIZED=false (moins sûr).
        ssl: local ? false : { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' },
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
