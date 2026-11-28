// Lecture du catalogue (produits + couleurs) depuis PostgreSQL
const { query } = require('./db');

const euros = cents => cents / 100;

// ids = tableau d'identifiants, ou null pour tout le catalogue actif
async function loadProducts(ids = null) {
    const { rows } = await query(
        `SELECT p.id, p.name, p.price_cents, p.image,
                coalesce(json_agg(json_build_object('id', c.color_id, 'name', c.name, 'hex', c.hex, 'img', c.image)
                                  ORDER BY c.sort_order, c.color_id) FILTER (WHERE c.color_id IS NOT NULL), '[]') AS colors
         FROM products p LEFT JOIN product_colors c ON c.product_id = p.id
         WHERE p.active ${ids ? 'AND p.id = ANY($1::text[])' : ''}
         GROUP BY p.id ORDER BY p.sort_order, p.id`, ids ? [ids] : []);
    return rows.map(r => ({ id: r.id, name: r.name, priceCents: r.price_cents, price: euros(r.price_cents), image: r.image, colors: r.colors }));
}

module.exports = { loadProducts, euros };
