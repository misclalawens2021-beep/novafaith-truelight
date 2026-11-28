NF.ready(async () => {
    // Il faut être connecté pour voir ses commandes
    const session = NF.session();
    if (!session) {
        window.location.replace('/assets/includes/auth.html?next=orders.html');
        return;
    }
    NF.sessionReady.then(() => { if (!NF.session()) window.location.replace('/assets/includes/auth.html?next=orders.html'); });

    const t = NF.t;
    const euro = n => Number(n).toFixed(2) + ' €';
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // Les commandes de CE compte, lues dans la base PostgreSQL (la plus récente d'abord)
    let orders = null;      // null = chargement en cours
    let failed = false;

    function render() {
        document.getElementById('orders-empty').hidden = failed || orders === null || orders.length > 0;
        if (failed) {
            document.getElementById('orders-list').innerHTML = `<p class="co-error" role="alert">${esc(t('err.server'))}</p>`;
            return;
        }
        document.getElementById('orders-list').innerHTML = (orders || []).map(o => {
            const date = new Date(o.date).toLocaleDateString(NF.locale(), { day: 'numeric', month: 'long', year: 'numeric' });
            const rows = (o.items || []).map(i => `
            <div class="order-row">
                <img src="${esc(i.img || '')}" alt="${esc(i.name)}">
                <div class="order-name"><strong>${esc(i.name)}</strong>${i.color ? `<span class="cart-color-name"><i class="dot" style="--c:${esc(i.hex || '#999')}"></i>${esc(NF.colorName(i.color, i.colorName))}</span>` : ''}<span>${i.qty} × ${euro(i.price)}</span></div>
                <div class="order-line">${euro(i.price * i.qty)}</div>
            </div>`).join('');
            const items = (o.items || []).reduce((s, i) => s + i.price * i.qty, 0);
            return `
        <section class="co-block order-card">
            <div class="order-head"><h2>${esc(o.number)}</h2><span>${esc(date)}</span></div>
            ${rows}
            <div class="order-foot">
                <div class="sum-row"><span>${t('co.sumItems')}</span><span>${euro(items)}</span></div>
                <div class="sum-row"><span>${t('co.sumShip')}</span><span>${o.shipping === 0 ? t('co.free') : euro(o.shipping)}</span></div>
                <div class="sum-row total"><span>${t('co.total')}</span><span>${euro(o.total)}</span></div>
            </div>
        </section>`;
        }).join('');
    }

    document.addEventListener('nf:lang', render);
    render();

    try {
        const r = await NF.api('/orders');
        if (r.status === 401) { window.location.replace('/assets/includes/auth.html?next=orders.html'); return; }
        if (r.ok && r.data && Array.isArray(r.data.orders)) orders = r.data.orders; else failed = true;
    } catch { failed = true; }
    render();
});
