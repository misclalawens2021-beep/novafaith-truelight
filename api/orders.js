// GET  /api/orders  ->  { orders: [...] }          commandes DU compte connecté
// POST /api/orders  { items: [{ id, color, qty }], shipping: { fullname, email, address, zip, city, country } }  ->  201 { order }
//
// Le prix, le nom, la couleur et les frais de port sont recalculés ICI à partir de la base :
// ce que le navigateur envoie comme prix est ignoré (il n'envoie d'ailleurs que id / couleur / quantité).
// Paiement : toujours simulé, aucune donnée de carte ne transite par le serveur.
const { query, tx } = require('../lib/db');
const { handler, send, allow, protectWrite, readJson, HttpError } = require('../lib/http');
const V = require('../lib/validate');
const A = require('../lib/auth');
const { loadProducts, euros } = require('../lib/catalog');
const { FREE_SHIPPING_FROM_CENTS, SHIPPING_FEE_CENTS, MAX_ITEM_QTY, MAX_LINES } = require('../lib/config');

const shape = (o, items) => ({
    number: o.number,
    date: o.created_at,
    status: o.status,
    items: items.map(i => ({
        id: i.product_id, name: i.name, price: euros(i.unit_price_cents), qty: i.qty,
        color: i.color_id, colorName: i.color_name, hex: i.color_hex, img: i.image
    })),
    shipping: euros(o.shipping_cents),
    total: euros(o.total_cents)
});

async function list(req, res) {
    const user = await A.requireUser(req);
    const { rows: orders } = await query(
        `SELECT id, number, status, shipping_cents, total_cents, created_at FROM orders
         WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`, [user.id]);
    const byOrder = {};
    if (orders.length) {
        const { rows } = await query(
            `SELECT order_id, product_id, name, unit_price_cents, qty, color_id, color_name, color_hex, image
             FROM order_items WHERE order_id = ANY($1::bigint[]) ORDER BY id`, [orders.map(o => o.id)]);
        rows.forEach(r => (byOrder[r.order_id] = byOrder[r.order_id] || []).push(r));
    }
    send(res, 200, { orders: orders.map(o => shape(o, byOrder[o.id] || [])) });
}

async function create(req, res) {
    protectWrite(req);
    const user = await A.requireUser(req);
    const body = await readJson(req);

    // ----- lignes du panier : on ne garde que id / couleur / quantité, et on regroupe les doublons -----
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > MAX_LINES) throw new HttpError(400, 'invalid_items');
    const lines = new Map();
    for (const raw of body.items) {
        const id = typeof raw.id === 'string' ? raw.id.slice(0, 64) : '';
        const color = typeof raw.color === 'string' ? raw.color.slice(0, 32) : null;
        const qty = raw.qty;
        if (!id || !Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QTY) throw new HttpError(400, 'invalid_items');
        const key = id + '|' + (color || '');
        lines.set(key, { id, color, qty: Math.min((lines.get(key) || { qty: 0 }).qty + qty, MAX_ITEM_QTY) });
    }

    // ----- adresse de livraison -----
    const s = body.shipping || {};
    const ship = {
        name: V.field(s.fullname, 100), email: V.email(s.email), address: V.field(s.address, 200),
        zip: V.field(s.zip, 20), city: V.field(s.city, 100), country: V.field(s.country, 100)
    };

    // ----- prix et produits viennent de la base -----
    const catalog = new Map((await loadProducts([...new Set([...lines.values()].map(l => l.id))])).map(p => [p.id, p]));
    const priced = [];
    for (const l of lines.values()) {
        const p = catalog.get(l.id);
        if (!p) throw new HttpError(400, 'invalid_items');                       // inconnu ou retiré de la vente
        let c = null;
        if (p.colors.length) {
            c = p.colors.find(x => x.id === (l.color || p.colors[0].id));         // pas de couleur envoyée : la 1re
            if (!c) throw new HttpError(400, 'invalid_items');
        }
        priced.push({ product: p, color: c, qty: l.qty });
    }
    const itemsCents = priced.reduce((sum, l) => sum + l.product.priceCents * l.qty, 0);
    const shippingCents = itemsCents >= FREE_SHIPPING_FROM_CENTS ? 0 : SHIPPING_FEE_CENTS;
    const totalCents = itemsCents + shippingCents;

    // ----- enregistrement : tout ou rien -----
    const order = await tx(async db => {
        const { rows: [{ n }] } = await db.query("SELECT nextval('order_number_seq') AS n");
        const number = '#NF-' + n;
        const { rows: [o] } = await db.query(
            `INSERT INTO orders (number, user_id, customer_email, ship_name, ship_address, ship_zip, ship_city, ship_country,
                                 items_cents, shipping_cents, total_cents)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             RETURNING id, number, status, shipping_cents, total_cents, created_at`,
            [number, user.id, ship.email, ship.name, ship.address, ship.zip, ship.city, ship.country, itemsCents, shippingCents, totalCents]);
        const items = [];
        for (const l of priced) {
            const { rows: [it] } = await db.query(
                `INSERT INTO order_items (order_id, product_id, name, unit_price_cents, qty, color_id, color_name, color_hex, image)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                 RETURNING product_id, name, unit_price_cents, qty, color_id, color_name, color_hex, image`,
                [o.id, l.product.id, l.product.name, l.product.priceCents, l.qty,
                 l.color && l.color.id, l.color && l.color.name, l.color && l.color.hex, (l.color && l.color.img) || l.product.image]);
            items.push(it);
        }
        return shape(o, items);
    });
    send(res, 201, { order });
}

module.exports = handler(async (req, res) => {
    allow(req, ['GET', 'POST']);
    if (req.method === 'GET') return list(req, res);
    return create(req, res);
});
