// Tests de l'API (comptes, sessions, sécurité, commandes). Lance d'abord « npm run dev », puis : npm run test:api
// ATTENTION : crée des comptes de test dans la base -> à utiliser sur une base de DÉVELOPPEMENT, pas en production.
const BASE = process.env.BASE_URL || 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (cond, label, extra) => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + label + (cond ? '' : '  -> ' + JSON.stringify(extra))); };
class Client {
    constructor() { this.cookie = ''; }
    async call(method, path, body, headers = {}) {
        const h = { ...headers }; if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
        if (this.cookie) h.Cookie = this.cookie;
        const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
        const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
        for (const c of sc) { const [kv] = c.split(';'); if (/Max-Age=0/i.test(c)) this.cookie = ''; else this.cookie = kv; }
        let data = null; try { data = await res.json(); } catch {}
        return { status: res.status, data, setCookie: sc, headers: res.headers };
    }
}
const rnd = Math.random().toString(36).slice(2, 8);
const ship = { fullname: 'Sok Dara', email: 'sok@example.com', address: '1 rue de Paris', zip: '75001', city: 'Paris', country: 'France' };

(async () => {
    const a = new Client(), b = new Client(), anon = new Client();
    const emailA = `alice_${rnd}@example.com`, emailB = `bob_${rnd}@example.com`;

    // ---------- comptes ----------
    let r = await a.call('POST', '/api/auth/register', { name: 'Alice', email: emailA, password: 'Passw0rdOK' });
    ok(r.status === 201 && r.data.user.email === emailA, 'inscription -> 201', r);
    ok(r.setCookie.some(c => /nf_session=/.test(c) && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)), 'cookie de session HttpOnly + SameSite=Lax', r.setCookie);
    ok(!JSON.stringify(r.data).includes('password'), "la réponse ne contient aucun mot de passe/hash", r.data);
    r = await a.call('GET', '/api/auth/me'); ok(r.status === 200 && r.data.user.name === 'Alice', '/me connecté', r);
    r = await anon.call('POST', '/api/auth/register', { name: 'Alice2', email: emailA.toUpperCase(), password: 'Passw0rdOK' });
    ok(r.status === 409 && r.data.error === 'email_exists', 'e-mail déjà pris (casse ignorée) -> 409', r);
    r = await anon.call('POST', '/api/auth/register', { name: 'X', email: `weak_${rnd}@example.com`, password: 'short1' }); ok(r.status === 400 && r.data.error === 'weak_password', 'mot de passe trop court -> 400', r);
    r = await anon.call('POST', '/api/auth/register', { name: 'X', email: `weak2_${rnd}@example.com`, password: 'onlyletters' }); ok(r.status === 400 && r.data.error === 'weak_password', 'mot de passe sans chiffre -> 400', r);
    r = await anon.call('POST', '/api/auth/register', { name: 'X', email: 'pas-un-email', password: 'Passw0rdOK' }); ok(r.status === 400 && r.data.error === 'invalid_email', 'e-mail invalide -> 400', r);
    r = await anon.call('POST', '/api/auth/register', { name: '   ', email: `n_${rnd}@example.com`, password: 'Passw0rdOK' }); ok(r.status === 400 && r.data.error === 'invalid_name', 'nom vide -> 400', r);
    r = await anon.call('POST', '/api/auth/register', { name: 'Robert\'); DROP TABLE users;--', email: `sqli_${rnd}@example.com`, password: 'Passw0rdOK' });
    ok(r.status === 201 && r.data.user.name.includes('DROP TABLE'), "tentative d'injection SQL dans le nom : stockée comme simple texte (requêtes paramétrées)", r);
    r = await anon.call('POST', '/api/auth/login', { email: "x' OR '1'='1", password: 'Passw0rdOK' }); ok(r.status === 400, "injection SQL dans l'e-mail du login -> rejetée (400)", r);

    // ---------- connexion / déconnexion ----------
    await a.call('POST', '/api/auth/logout', {});
    r = await a.call('GET', '/api/auth/me'); ok(r.status === 401, 'après logout : /me -> 401', r);
    r = await a.call('POST', '/api/auth/login', { email: emailA, password: 'MauvaisMdp1' }); ok(r.status === 401 && r.data.error === 'bad_credentials', 'mauvais mot de passe -> 401', r);
    r = await a.call('POST', '/api/auth/login', { email: `inconnu_${rnd}@example.com`, password: 'Passw0rdOK' }); ok(r.status === 401 && r.data.error === 'bad_credentials', 'compte inconnu -> même réponse 401', r);
    r = await a.call('POST', '/api/auth/login', { email: emailA, password: 'Passw0rdOK' }); ok(r.status === 200, 'connexion correcte -> 200', r);
    r = await a.call('GET', '/api/auth/me'); ok(r.status === 200, 'session ouverte', r);
    const oldCookie = a.cookie;
    await a.call('POST', '/api/auth/logout', {});
    a.cookie = oldCookie; r = await a.call('GET', '/api/auth/me'); ok(r.status === 401, "l'ancien cookie est invalide côté serveur après logout", r);
    a.cookie = 'nf_session=jeton-bidon-inventé'; r = await a.call('GET', '/api/auth/me'); ok(r.status === 401, 'faux cookie -> 401', r);
    await a.call('POST', '/api/auth/login', { email: emailA, password: 'Passw0rdOK' });

    // ---------- protection CSRF / format ----------
    r = await a.call('POST', '/api/auth/logout', {}, { Origin: 'https://site-pirate.example' }); ok(r.status === 403 && r.data.error === 'bad_origin', 'Origin étranger -> 403', r);
    r = await a.call('GET', '/api/auth/me'); ok(r.status === 200, "…et la session n'a pas été supprimée", r);
    r = await a.call('POST', '/api/orders', 'items=1', { 'Content-Type': 'application/x-www-form-urlencoded' }); ok(r.status === 415, 'formulaire HTML (non JSON) -> 415', r);
    r = await a.call('POST', '/api/auth/login', '{pas du json', { 'Content-Type': 'application/json' }); ok(r.status === 400, 'JSON invalide -> 400', r);
    r = await a.call('PUT', '/api/products', {}); ok(r.status === 405, 'méthode interdite -> 405', r);

    // ---------- catalogue ----------
    r = await anon.call('GET', '/api/products');
    ok(r.status === 200 && r.data.products.length === 3 && r.data.products[0].price === 45 && r.data.shipping.freeFrom === 100 && r.data.shipping.fee === 4.9, 'catalogue : 3 produits, prix en euros, règles de livraison', r.data && r.data.shipping);

    // ---------- commandes ----------
    const visitor = new Client();
    r = await visitor.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'black', qty: 1 }], shipping: ship }); ok(r.status === 401, 'commande sans être connecté -> 401', r);
    r = await visitor.call('GET', '/api/orders'); ok(r.status === 401, 'liste des commandes sans connexion -> 401', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'red', qty: 1 }], shipping: ship });
    ok(r.status === 201 && r.data.order.total === 49.9 && r.data.order.shipping === 4.9 && /^#NF-\d{6}$/.test(r.data.order.number), 'commande 45 € + 4,90 € de port = 49,90 €', r.data);
    const n1 = r.data.order.number;
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'black', qty: 1, price: 0.01, unit_price_cents: 1 }], total: 0.01, shipping: { ...ship, total: 0 } });
    ok(r.status === 201 && r.data.order.items[0].price === 85 && r.data.order.total === 89.9, 'prix falsifié par le navigateur : IGNORÉ (85 € facturés, pas 0,01 €)', r.data);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'black', qty: 1 }, { id: 'nova-classic-tee', color: 'black', qty: 1 }, { id: 'faith-hoodie', color: 'white', qty: 1 }], shipping: ship });
    ok(r.status === 201 && r.data.order.items.length === 2 && r.data.order.items.find(i => i.id === 'nova-classic-tee').qty === 2 && r.data.order.shipping === 0 && r.data.order.total === 175, 'doublons regroupés, 175 € >= 100 € : livraison offerte', r.data);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'black', qty: 2 }, { id: 'sweatshirt-nova', color: 'red', qty: 0 }], shipping: ship }); ok(r.status === 400 && r.data.error === 'invalid_items', 'quantité 0 -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'black', qty: -3 }], shipping: ship }); ok(r.status === 400, 'quantité négative -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'black', qty: 1.5 }], shipping: ship }); ok(r.status === 400, 'quantité décimale -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'nova-classic-tee', color: 'black', qty: 999 }], shipping: ship }); ok(r.status === 400, 'quantité 999 -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'produit-inexistant', color: 'black', qty: 1 }], shipping: ship }); ok(r.status === 400 && r.data.error === 'invalid_items', 'produit inconnu -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'vert', qty: 1 }], shipping: ship }); ok(r.status === 400, 'couleur inconnue -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [], shipping: ship }); ok(r.status === 400, 'panier vide -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'black', qty: 1 }], shipping: { ...ship, address: '' } }); ok(r.status === 400 && r.data.error === 'invalid_shipping', 'adresse vide -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'black', qty: 1 }], shipping: { ...ship, email: 'nope' } }); ok(r.status === 400, 'e-mail de livraison invalide -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', color: 'black', qty: 1 }], shipping: { ...ship, city: 'x'.repeat(500) } }); ok(r.status === 400, 'ville de 500 caractères -> 400', r);
    r = await a.call('POST', '/api/orders', { items: [{ id: 'faith-hoodie', qty: 1 }], shipping: ship }); ok(r.status === 201 && r.data.order.items[0].color === 'black', 'sans couleur envoyée : 1re couleur du produit', r);

    // ---------- isolation entre comptes ----------
    await b.call('POST', '/api/auth/register', { name: 'Bob', email: emailB, password: 'Passw0rdOK' });
    r = await b.call('GET', '/api/orders'); ok(r.status === 200 && r.data.orders.length === 0, 'Bob ne voit AUCUNE commande de Alice', r.data);
    r = await a.call('GET', '/api/orders'); ok(r.status === 200 && r.data.orders.length === 4 && r.data.orders[0].number !== n1 && r.data.orders.some(o => o.number === n1), 'Alice voit ses 4 commandes (récentes d\'abord)', r.data && r.data.orders.map(o => o.number));
    ok(r.data.orders.every(o => o.items.length && o.items.every(i => i.name && typeof i.price === 'number' && i.qty >= 1)), 'chaque commande contient ses lignes', r.data);

    // ---------- anti force-brute ----------
    const c = new Client(); let codes = [];
    for (let i = 0; i < 10; i++) { const x = await c.call('POST', '/api/auth/login', { email: emailB, password: 'Faux' + i + 'aaaa' }); codes.push(x.status); }
    ok(codes.slice(0, 8).every(s => s === 401) && codes.slice(8).every(s => s === 429), 'après 8 échecs : 429 (anti force-brute)', codes);
    r = await c.call('POST', '/api/auth/login', { email: emailB, password: 'Passw0rdOK' }); ok(r.status === 429, "…même avec le BON mot de passe pendant le blocage", r);

    console.log(`\n${pass} réussis, ${fail} échoués`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
