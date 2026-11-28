NF.ready(() => {
    // Identifiant Google : renseigné une fois par le développeur dans config.js
    const CFG = window.NF_CONFIG || {};
    const GOOGLE_CLIENT_ID = CFG.GOOGLE_CLIENT_ID || '713130786067-98n3fcgbd15pp96s0bui2g5dr8c6efu1.apps.googleusercontent.com';

    const SESSION_KEY = 'novafaith-session';   // simple copie d'affichage : la vraie session est le cookie du serveur
    // Pages autorisées après connexion (évite les redirections vers un site externe)
    const NEXT_PAGES = { 'index.html': '/index.html', 'detail.html': '/assets/includes/detail.html', 'orders.html': '/assets/includes/orders.html' };

    const $ = id => document.getElementById(id);
    const t = NF.t;
    const write = (key, value) => {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
    };

    // Codes d'erreur renvoyés par le serveur -> message traduit
    const SERVER_ERRORS = {
        invalid_name: 'auth.err.name', invalid_email: 'err.email', weak_password: 'auth.err.pw',
        email_exists: 'auth.err.exists', bad_credentials: 'auth.err.wrong', invalid_credentials: 'auth.err.cred',
        rate_limited: 'auth.err.rate'
    };
    const failKey = r => SERVER_ERRORS[r && r.data && r.data.error] || 'err.server';

    const nextPage = () => {
        const n = new URLSearchParams(location.search).get('next');
        return NEXT_PAGES[n] || '/index.html';
    };

    // Le mot de passe part au serveur (en HTTPS) qui ne garde que son empreinte scrypt : rien n'est stocké dans le navigateur.

    // Les messages d'erreur sont mémorisés par clé pour être retraduits si on change de langue
    const errors = { 'login-error': null, 'register-error': null, 'social-error': null };
    function setError(id, key, vars) {
        errors[id] = key ? { key, vars } : null;
        $(id).textContent = key ? t(key, vars) : '';
    }
    const refreshErrors = () => Object.keys(errors).forEach(id => {
        $(id).textContent = errors[id] ? t(errors[id].key, errors[id].vars) : '';
    });

    // --- Affichage ---
    const forms = { login: $('login-form'), register: $('register-form') };
    const tabs = { login: $('tab-login'), register: $('tab-register') };

    function showForm(name) {
        for (const k of Object.keys(forms)) {
            forms[k].hidden = k !== name;
            tabs[k].classList.toggle('active', k === name);
            tabs[k].setAttribute('aria-selected', String(k === name));
        }
        Object.keys(errors).forEach(id => setError(id, null));
    }

    function render() {
        const session = NF.session();
        $('auth-logged').hidden = !session;
        $('auth-forms').hidden = !!session;
        if (session) {
            $('auth-welcome').textContent = t('auth.welcome', { name: session.name });
            $('auth-email').textContent = session.email;
        }
    }

    function startSession(user) {
        write(SESSION_KEY, { name: user.name, email: user.email });
        NF.mergeGuestCart(user.email); // le panier fait avant la connexion rejoint celui du compte
        window.location.href = nextPage();
    }

    tabs.login.addEventListener('click', () => showForm('login'));
    tabs.register.addEventListener('click', () => showForm('register'));

    document.querySelectorAll('.show-pw').forEach(cb => {
        cb.addEventListener('change', () => {
            cb.closest('form').querySelectorAll('input[data-pw]').forEach(i => { i.type = cb.checked ? 'text' : 'password'; });
        });
    });

    // --- Connexion ---
    forms.login.addEventListener('submit', async e => {
        e.preventDefault();
        setError('login-error', null);

        const email = $('login-email').value.trim().toLowerCase();
        const password = $('login-password').value;
        if (!/^\S+@\S+\.\S+$/.test(email) || !password) return setError('login-error', 'auth.err.cred');

        const btn = forms.login.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
            const r = await NF.api('/auth/login', { method: 'POST', body: { email, password } });
            if (r.ok) return startSession(r.data.user);
            setError('login-error', failKey(r));
        } catch { setError('login-error', 'err.server'); }
        finally { btn.disabled = false; }
    });

    // --- Création de compte ---
    forms.register.addEventListener('submit', async e => {
        e.preventDefault();
        setError('register-error', null);

        const name = $('reg-name').value.trim();
        const email = $('reg-email').value.trim().toLowerCase();
        const password = $('reg-password').value;
        const confirm = $('reg-confirm').value;

        if (!name) return setError('register-error', 'auth.err.name');
        if (!/^\S+@\S+\.\S+$/.test(email)) return setError('register-error', 'err.email');
        if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError('register-error', 'auth.err.pw');
        if (password !== confirm) return setError('register-error', 'auth.err.match');

        const btn = forms.register.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
            const r = await NF.api('/auth/register', { method: 'POST', body: { name, email, password } });
            if (r.ok) return startSession(r.data.user);
            setError('register-error', failKey(r));
        } catch { setError('register-error', 'err.server'); }
        finally { btn.disabled = false; }
    });

    // --- Connexion via Google : le serveur vérifie lui-même le jeton auprès de Google ---

    const loadScript = src => new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src; s.async = true; s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
    });

    // Google : les scripts sont chargés dès l'ouverture de la page pour que le clic ouvre bien la fenêtre
    let googleClient = null;
    if (GOOGLE_CLIENT_ID) {
        loadScript('https://accounts.google.com/gsi/client').then(() => {
            googleClient = google.accounts.oauth2.initTokenClient({
                client_id: GOOGLE_CLIENT_ID,
                scope: 'openid email profile',
                callback: async resp => {
                    if (resp.error) return setError('social-error', 'auth.err.socialFail');
                    try {
                        const r = await NF.api('/auth/google', { method: 'POST', body: { access_token: resp.access_token } });
                        if (r.ok) startSession(r.data.user);
                        else setError('social-error', r.data && r.data.error === 'rate_limited' ? 'auth.err.rate' : 'auth.err.socialFail');
                    } catch { setError('social-error', 'auth.err.socialFail'); }
                }
            });
        }).catch(() => {});
    }
    $('google-btn').addEventListener('click', () => {
        setError('social-error', null);
        if (!GOOGLE_CLIENT_ID) return setError('social-error', 'auth.err.social', { p: 'Google' });
        if (!googleClient) return setError('social-error', 'auth.err.socialFail');
        googleClient.requestAccessToken();
    });

    // --- Déconnexion : le serveur supprime la session, puis on efface l'affichage local ---
    $('logout-btn').addEventListener('click', async () => {
        try { await NF.api('/auth/logout', { method: 'POST', body: {} }); } catch {}
        try { localStorage.removeItem(SESSION_KEY); } catch {}
        document.dispatchEvent(new CustomEvent('nf:session'));
        render();
        showForm('login');
    });

    document.addEventListener('nf:lang', () => { render(); refreshErrors(); });

    showForm(location.hash === '#register' ? 'register' : 'login');
    render();
    NF.sessionReady.then(render);     // après vérification par le serveur
});