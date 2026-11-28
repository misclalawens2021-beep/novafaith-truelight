// Réglages métier. Le serveur est la SEULE source de vérité pour les prix et la livraison.
module.exports = {
    COOKIE_NAME: 'nf_session',
    SESSION_DAYS: Number(process.env.SESSION_DAYS) || 30,
    FREE_SHIPPING_FROM_CENTS: 10000,   // livraison offerte dès 100 €
    SHIPPING_FEE_CENTS: 490,           // sinon 4,90 €
    MAX_ITEM_QTY: 20,                  // quantité max par ligne
    MAX_LINES: 30,                     // lignes max par commande
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '713130786067-98n3fcgbd15pp96s0bui2g5dr8c6efu1.apps.googleusercontent.com'
};
