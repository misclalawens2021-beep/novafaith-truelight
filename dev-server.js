// Serveur local : npm run dev  ->  http://localhost:3000
// Sert le dossier public/ et exécute les fonctions du dossier api/ (comme Vercel le fait en ligne).
require('./lib/env').load();
const http = require('http');
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, 'public');
let port = Number(process.env.PORT) || 3000;
let retries = 10;
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { res.statusCode = 400; return res.end('Bad request'); }

    // ----- API : /api/auth/login -> api/auth/login.js -----
    if (pathname.startsWith('/api/')) {
        const rel = pathname.slice(5).replace(/\/$/, '');
        if (!/^[a-z0-9/_-]+$/i.test(rel) || rel.includes('..')) { res.statusCode = 404; return res.end('{"error":"not_found"}'); }
        const file = path.join(__dirname, 'api', rel + '.js');
        if (!fs.existsSync(file)) { res.statusCode = 404; res.setHeader('Content-Type', 'application/json'); return res.end('{"error":"not_found"}'); }
        try { return await require(file)(req, res); }
        catch (err) { console.error(err); res.statusCode = 500; return res.end('{"error":"server_error"}'); }
    }

    // ----- Fichiers statiques (uniquement dans public/) -----
    let file = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(PUBLIC + path.sep) && file !== PUBLIC) { res.statusCode = 403; return res.end('Forbidden'); }
    fs.stat(file, (err, st) => {
        if (!err && st.isDirectory()) file = path.join(file, 'index.html');
        fs.readFile(file, (err2, data) => {
            if (err2) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.end('404'); }
            res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
            res.end(data);
        });
    });
});

// Port déjà pris (un autre « npm run dev » ou un autre projet) : on essaie le suivant au lieu de planter
server.on('error', err => {
    if (err.code === 'EADDRINUSE' && retries-- > 0) {
        console.log(`Le port ${port} est déjà utilisé (un autre serveur tourne peut-être). Essai sur le port ${port + 1}…`);
        port++;
        server.listen(port);
    } else {
        console.error(err);
        process.exit(1);
    }
});
server.on('listening', () => {
    console.log(`NovaFaith : http://localhost:${port}`);
    // Contrôle de la base dès le démarrage : on voit tout de suite si DATABASE_URL ou les tables posent problème
    require('./lib/db').query('SELECT count(*) FROM products').then(
        () => console.log('Base PostgreSQL : connectée ✔'),
        err => {
            const { explain } = require('./lib/diagnose');
            console.log('\n⚠  Base PostgreSQL inaccessible : ' + (err.message || err.code));
            const hint = explain(err);
            if (hint) console.log('   → ' + hint);
            console.log('   → Diagnostic détaillé : npm run db:check\n');
        });
});
server.listen(port);
