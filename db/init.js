// Crée les tables et le catalogue : npm run db:init   (DATABASE_URL doit être défini, voir .env)
require('../lib/env').load();
const fs = require('fs');
const path = require('path');
const { getPool } = require('../lib/db');

(async () => {
    const pool = getPool();
    for (const file of ['schema.sql', 'seed.sql']) {
        process.stdout.write('→ ' + file + ' ... ');
        await pool.query(fs.readFileSync(path.join(__dirname, file), 'utf8'));
        console.log('ok');
    }
    const { rows } = await pool.query('SELECT (SELECT count(*) FROM products) AS produits, (SELECT count(*) FROM users) AS comptes, (SELECT count(*) FROM orders) AS commandes');
    console.log('Base prête :', rows[0]);
    await pool.end();
})().catch(err => {
    console.error('\nÉchec : ' + (err.message || err.code));
    const hint = require('../lib/diagnose').explain(err);
    if (hint) console.error('→ ' + hint);
    console.error('→ Diagnostic détaillé : npm run db:check\n');
    process.exit(1);
});
