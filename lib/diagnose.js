// Traduit les erreurs de connexion PostgreSQL en conseils clairs (utilisé par db:check, le serveur local et l'API en développement)
exports.explain = err => {
    const msg = String((err && err.message) || err || '');
    const code = err && err.code;
    if (/DATABASE_URL manquante/i.test(msg) && process.env.VERCEL)
        return "Variable DATABASE_URL absente sur Vercel : Settings → Environment Variables → ajoute DATABASE_URL (coche Production, et Preview si tu testes une adresse de prévisualisation), puis REDÉPLOIE : une variable n'est prise en compte que par un nouveau déploiement.";
    if (/DATABASE_URL manquante/i.test(msg))
        return "Variable DATABASE_URL introuvable. Vérifie que le fichier s'appelle bien « .env » (et pas « .env.txt »), qu'il est à la racine du projet (à côté de package.json), qu'il contient une ligne DATABASE_URL=…, puis RELANCE le serveur (il ne relit .env qu'au démarrage).";
    if (/Invalid URL|invalid connection string|ERR_INVALID_URL/i.test(msg))
        return "L'adresse DATABASE_URL est mal formée. Pas d'espace ni de guillemets, et les caractères spéciaux du mot de passe doivent être encodés (# → %23, @ → %40, / → %2F, : → %3A).";
    if (code === '28P01' || code === '28000' || /password authentication failed/i.test(msg))
        return "Utilisateur ou mot de passe refusé. Vérifie-les, et encode les caractères spéciaux du mot de passe dans l'adresse (# → %23, @ → %40, / → %2F, : → %3A). Sur Neon, tu peux réinitialiser le mot de passe du rôle.";
    if (code === '3D000')
        return "La base de données indiquée à la fin de l'adresse n'existe pas. Crée-la (CREATE DATABASE …) ou corrige son nom.";
    if (code === '42P01' || /relation .* does not exist/i.test(msg))
        return "Les tables n'existent pas encore dans cette base : lance « npm run db:init ».";
    if (code === 'ENOENT' && /PGSSL_CA_FILE|\.pem|\.crt/i.test(msg))
        return "Le fichier indiqué dans PGSSL_CA_FILE est introuvable : vérifie le chemin complet (ex. C:\\certs\\ca.pem).";
    if (/self.signed|unable to verify|certificate/i.test(msg))
        return "Ton ordinateur ne reconnaît pas le certificat SSL de la base. Causes fréquentes : un antivirus qui analyse le HTTPS (Kaspersky, ESET, Avast, Bitdefender…), un proxy/VPN d'entreprise ou d'école, ou (Supabase) un certificat à télécharger. Solutions : (1) pour tester EN LOCAL seulement : ajoute PGSSL_REJECT_UNAUTHORIZED=false dans .env et relance (connexion chiffrée, mais le serveur n'est pas vérifié) ; (2) plus propre : exporte le certificat racine de l'antivirus/proxy (ou le certificat CA de ta base) au format .pem et ajoute PGSSL_CA_FILE=C:\\chemin\\ca.pem ; (3) ou désactive temporairement l'analyse HTTPS de l'antivirus. Sur Vercel, ne mets JAMAIS PGSSL_REJECT_UNAUTHORIZED=false.";
    if (/SSL|TLS|encryption|pg_hba/i.test(msg))
        return "La base exige (ou refuse) une connexion chiffrée : termine l'adresse par ?sslmode=require (base en ligne) ; pour PostgreSQL installé sur ton PC, ajoute PGSSL=disable dans .env.";
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN')
        return "Nom de serveur introuvable : l'adresse est fausse (ou tu n'as pas Internet). Recopie-la depuis Neon (bouton Connect). Si ton mot de passe contient # ou @, il doit être encodé : le reste de l'adresse est sinon mal lu.";
    if (code === 'ECONNREFUSED')
        return "Connexion refusée : rien n'écoute à cette adresse. En local, vérifie que PostgreSQL est démarré (service « postgresql-x64… » sous Windows) et le port (5432 par défaut). ASTUCE : un mot de passe contenant # non encodé fait lire une mauvaise adresse (localhost) → remplace # par %23.";
    if (code === 'ETIMEDOUT' || /timeout/i.test(msg))
        return "Délai dépassé : la base ne répond pas. Vérifie l'adresse et ton pare-feu ; une base Neon en veille met quelques secondes à se réveiller : réessaie.";
    return null;
};

// Avertissements sur la forme de l'adresse, avant même de se connecter
exports.urlWarnings = url => {
    const out = [];
    if (/\s/.test(url)) out.push("L'adresse contient un espace ou un retour à la ligne.");
    if (/^["']|["']$/.test(url)) out.push("L'adresse est entourée de guillemets : retire-les.");
    if (!/^postgres(ql)?:\/\//i.test(url)) out.push("L'adresse doit commencer par postgresql:// ou postgres://");
    const rest = url.replace(/^postgres(ql)?:\/\//i, '');
    const beforeSlash = rest.split('/')[0];
    if (url.includes('#')) out.push("L'adresse contient « # » : si c'est dans le mot de passe, remplace-le par %23 (sinon tout ce qui suit est ignoré).");
    if ((beforeSlash.match(/@/g) || []).length > 1) out.push("Plusieurs « @ » avant le nom du serveur : le « @ » du mot de passe doit être écrit %40.");
    return out;
};