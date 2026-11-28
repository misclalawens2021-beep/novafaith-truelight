// Validation des données reçues (on ne fait JAMAIS confiance au navigateur)
const { HttpError } = require('./http');

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max + 1) : '');

exports.email = v => {
    const e = str(v, 254).toLowerCase();
    if (!e || e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, 'invalid_email');
    return e;
};
exports.name = v => {
    const n = str(v, 100);
    if (!n || n.length > 100) throw new HttpError(400, 'invalid_name');
    return n;
};
exports.password = v => {
    if (typeof v !== 'string' || v.length < 8 || v.length > 200 || !/[A-Za-z]/.test(v) || !/\d/.test(v)) throw new HttpError(400, 'weak_password');
    return v;
};
// Champ texte obligatoire d'une adresse
exports.field = (v, max, code = 'invalid_shipping') => {
    const s = str(v, max);
    if (!s || s.length > max) throw new HttpError(400, code);
    return s;
};
exports.str = str;
