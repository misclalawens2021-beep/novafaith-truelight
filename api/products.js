// GET /api/products  ->  { products: [{ id, name, price, image, colors: [{ id, name, hex, img }] }], shipping: { freeFrom, fee } }
const { handler, send, allow } = require('../lib/http');
const { loadProducts, euros } = require('../lib/catalog');
const { FREE_SHIPPING_FROM_CENTS, SHIPPING_FEE_CENTS } = require('../lib/config');

module.exports = handler(async (req, res) => {
    allow(req, ['GET']);
    const products = (await loadProducts()).map(({ id, name, price, image, colors }) => ({ id, name, price, image, colors }));
    send(res, 200, { products, shipping: { freeFrom: euros(FREE_SHIPPING_FROM_CENTS), fee: euros(SHIPPING_FEE_CENTS) } });
});
