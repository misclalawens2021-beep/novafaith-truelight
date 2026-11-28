// Diagnostic de la base : npm run db:check
require('../lib/env').load();
const fs = require('fs');
const path = require('path');
const { getPool } = require('../lib/db');
const { explain, urlWarnings } = require('../lib/diagnose');

const ok = m => console.log('  ✔ ' + m);
const ko = m => console.log('  ✘ ' + m);
const tip = m => console.log('    → ' + m);

(async () => {
    console.log('\nDiagnostic NovaFaith / PostgreSQL\n');

    const envFile = path.join(__dirname, '..', '.env');
    fs.existsSync(envFile) ? ok('Fichier .env trouvé : ' + envFile) : ko('Aucun fichier .env à la racine du projet (' + path.dirname(envFile) + ')');

    const url = process.env.DATABASE_URL;
    if (!url) {
        ko('DATABASE_URL est vide ou absente');
        tip(explain(new Error('DATABASE_URL manquante')));
        return process.exit(1);
    }
    ok('DATABASE_URL définie');
    urlWarnings(url).forEach(w => { ko(w); });

    try {
        const u = new URL(url);
        ok(`Adresse lue : utilisateur « ${decodeURIComponent(u.username)} » · serveur « ${u.hostname}${u.port ? ':' + u.port : ''} » · base « ${u.pathname.slice(1)} » · mot de passe ${u.password ? '(' + decodeURIComponent(u.password).length + ' caractères, masqué)' : 'ABSENT'}`);
        if (!u.hostname) ko("Aucun nom de serveur lu dans l'adresse (souvent causé par un # ou un @ non encodé dans le mot de passe)");
    } catch (e) {
        ko("Adresse illisible : " + e.message);
        tip(explain(e));
        return process.exit(1);
    }

    let pool;
    try {
        pool = getPool();
        const { rows: [v] } = await pool.query('SELECT version() AS v, current_database() AS db');
        ok('Connexion réussie · base « ' + v.db + ' » · ' + v.v.split(',')[0]);
    } catch (e) {
        ko('Connexion impossible : ' + (e.message || e.code));
        const h = explain(e);
        if (h) tip(h);
        await pool.end().catch(() => {});
        return process.exit(1);
    }

    try {
        const { rows } = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
        const have = new Set(rows.map(r => r.table_name));
        const need = ['users', 'sessions', 'login_attempts', 'products', 'product_colors', 'orders', 'order_items'];
        const missing = need.filter(t => !have.has(t));
        if (missing.length) {
            ko('Tables manquantes : ' + missing.join(', '));
            tip("Lance « npm run db:init » pour les créer.");
            await pool.end(); return process.exit(1);
        }
        ok('Les 7 tables existent');
        const { rows: [c] } = await pool.query('SELECT (SELECT count(*) FROM products) AS produits, (SELECT count(*) FROM users) AS comptes, (SELECT count(*) FROM orders) AS commandes');
        ok(`Contenu : ${c.produits} produits · ${c.comptes} comptes · ${c.commandes} commandes`);
        if (+c.produits === 0) { ko('Le catalogue est vide'); tip('Lance « npm run db:init » (il charge db/seed.sql).'); await pool.end(); return process.exit(1); }
    } catch (e) {
        ko('Lecture impossible : ' + e.message); const h = explain(e); if (h) tip(h);
        await pool.end().catch(() => {}); return process.exit(1);
    }
    console.log('\nTout est prêt ✔  Tu peux lancer « npm run dev ».\n');
    await pool.end();
})().catch(e => { console.error(e); process.exit(1); });
