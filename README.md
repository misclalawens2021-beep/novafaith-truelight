# NovaFaith — site + API + base PostgreSQL

Le site reste du HTML/CSS/JS (dossier `public/`). Ce qui change : les **comptes, sessions, produits et commandes**
sont maintenant enregistrés dans **PostgreSQL** via une petite API (dossier `api/`, fonctions serverless Vercel).

```
Navigateur ──(fetch /api/...)──▶ api/*.js (Node) ──(pg)──▶ PostgreSQL
 public/                            lib/ (sécurité, base)       db/schema.sql
```

| Donnée | Avant | Maintenant |
|---|---|---|
| Comptes + mots de passe | localStorage du visiteur | table `users` (mot de passe haché **scrypt**) |
| Connexion | copie locale | cookie `HttpOnly` + table `sessions` (jeton haché SHA-256) |
| Produits, prix, couleurs | `collection.html` | tables `products` / `product_colors` (le HTML reste un plan B) |
| Commandes | localStorage | tables `orders` / `order_items` (prix recalculés par le serveur) |
| Panier | localStorage | **inchangé** (dans le navigateur) |
| Paiement | simulé | **toujours simulé** : aucune donnée de carte n'est envoyée ni stockée |

## Structure

```
public/            le site (index.html + assets/css|js|includes|img)   ← mets ici ton dossier assets/img
api/               auth/{register,login,logout,me,google}.js · products.js · orders.js · health.js
lib/               db.js · auth.js · http.js · validate.js · catalog.js · config.js
db/                schema.sql · seed.sql · init.js
tests/api.test.js  tests automatiques de l'API
dev-server.js      serveur local (site + API)
vercel.json        « le site est dans public/ »
```

## 1. Créer la base PostgreSQL (gratuit)

**Option A – depuis Vercel (le plus simple)** : projet → onglet *Storage* → *Create Database* → **Neon (Postgres)** → connecter au projet.
Vercel ajoute tout seul la variable `DATABASE_URL`.

**Option B – Neon / Supabase directement** : crée un projet, copie l'adresse de connexion (`postgresql://…`).

Ensuite, crée les tables et le catalogue :
- soit dans l'éditeur SQL du fournisseur : colle `db/schema.sql`, exécute, puis `db/seed.sql` ;
- soit en ligne de commande : `npm install`, copie `.env.example` en `.env`, colle ton `DATABASE_URL`, puis `npm run db:init`.

(Les deux fichiers sont rejouables sans danger. Attention : `seed.sql` remet les 3 produits à leurs valeurs d'origine.)

## 2. Tester en local

```
npm install
cp .env.example .env        # puis remplis DATABASE_URL
npm run db:init
npm run db:check             # vérifie .env, la connexion et les tables
npm run dev                 # http://localhost:3000 (ou le port suivant s'il est pris)
npm run test:api            # (base de DÉVELOPPEMENT uniquement : crée des comptes de test)
```
`python -m http.server` ne suffit plus : il ne sait pas exécuter l'API.

## 3. Mettre en ligne (Vercel)

1. Remplace le contenu du dépôt Git par ce projet (garde ton dossier d'images : `public/assets/img/`).
2. Vérifie les variables d'environnement du projet : `DATABASE_URL` (obligatoire). `GOOGLE_CLIENT_ID` est optionnel (il y a déjà ta valeur par défaut).
3. Déploie, puis ouvre `https://ton-site.vercel.app/api/health` → doit afficher `{"ok":true}`.
4. Vérifie que `https://ton-site.vercel.app/lib/db.js` donne **404** (le code serveur ne doit pas être public).

## 4. Gérer la boutique en SQL (éditeur SQL de Neon/Supabase)

```sql
-- changer un prix (en centimes)
UPDATE products SET price_cents = 4000 WHERE id = 'nova-classic-tee';
-- retirer / remettre un produit de la vente
UPDATE products SET active = false WHERE id = 'sweatshirt-nova';
-- ajouter une couleur avec sa vraie photo
INSERT INTO product_colors (product_id, color_id, name, hex, image, sort_order)
VALUES ('faith-hoodie', 'green', 'Green', '#2e7d32', '/assets/img/hoodie-green.jpg', 4);
-- nouvelles commandes
SELECT number, customer_email, total_cents / 100.0 AS total, status, created_at FROM orders ORDER BY id DESC LIMIT 20;
-- marquer une commande expédiée
UPDATE orders SET status = 'shipped' WHERE number = '#NF-100001';
-- supprimer les sessions expirées
DELETE FROM sessions WHERE expires_at < now();
```

## 5. Sécurité : ce qui est en place

- Mots de passe : jamais en clair, **scrypt** + sel aléatoire. Jetons de session : seule l'empreinte SHA-256 est en base.
- Cookie `HttpOnly` (illisible par JavaScript), `SameSite=Lax`, `Secure` en HTTPS ; vérification de l'en-tête `Origin` + JSON obligatoire (anti-CSRF).
- Requêtes SQL **paramétrées** partout (pas d'injection SQL) ; contraintes SQL en plus (total = articles + livraison, etc.).
- Anti force-brute : 8 échecs / 15 min par e-mail (40 par IP) → erreur 429.
- Commandes : le navigateur n'envoie que *id / couleur / quantité*. **Prix, noms et livraison sont recalculés côté serveur** ; un prix falsifié est ignoré.
- Connexion Google : le jeton est **vérifié côté serveur** auprès de Google (audience + e-mail vérifié).
- Messages d'erreur génériques (pas de détail technique), taille des requêtes limitée.

Limites connues : pas de « mot de passe oublié », pas de confirmation d'e-mail, pas d'e-mail de commande, pas de suppression de compte depuis le site, l'inscription indique si un e-mail existe déjà.

## 6. Légal (important, tu stockes maintenant des données personnelles)

- `legal.html` : remplace `[FULL NAME]` et `[PROVIDER]` (hébergeur de la base) par tes informations.
- Prévois une réponse aux demandes d'accès / suppression de données (formulaire de contact) : `DELETE FROM users WHERE email = '…'` supprime le compte et ses sessions ; les commandes sont conservées (obligations comptables) mais détachées du compte.
- Une vraie boutique demande aussi CGV, droit de rétractation, etc. (voir mes conseils précédents).

## Dépannage : « Une erreur serveur est survenue »

Ce message du site cache la vraie cause (c'est voulu, pour ne rien montrer aux visiteurs). Pour la voir :

1. Regarde le **terminal où tourne `npm run dev`** : au démarrage il affiche `Base PostgreSQL : connectée ✔` ou un avertissement ⚠ avec le conseil.
2. Lance **`npm run db:check`** : il vérifie le fichier `.env`, l'adresse, la connexion et les tables, et explique quoi corriger.
3. En local, l'onglet *Réseau* du navigateur montre aussi `detail` et `hint` dans la réponse de l'API (jamais en ligne).

Causes fréquentes : `.env` absent ou mal nommé (`.env.txt`) · serveur pas relancé après modification de `.env` ·
**caractère spécial dans le mot de passe non encodé** (`#` → `%23`, `@` → `%40`, `/` → `%2F`, `:` → `%3A`) ·
tables pas créées (`npm run db:init`) · PostgreSQL local non démarré.

**« self-signed certificate in certificate chain »** : ton ordinateur ne fait pas confiance au certificat de la base (antivirus qui analyse
le HTTPS, proxy/VPN d'école ou d'entreprise, certificat Supabase). Dans `.env`, au choix :
- `PGSSL_CA_FILE=C:\chemin\ca.pem` : le certificat racine de l'antivirus/proxy (ou de ta base) exporté en `.pem`. **Option propre** : la vérification reste active.
- `PGSSL_REJECT_UNAUTHORIZED=false` : dépannage **local** uniquement (connexion chiffrée mais serveur non vérifié). Ne jamais le mettre sur Vercel.

## 7. Prochaines étapes conseillées

1. **Vrai paiement** avec Stripe Checkout (ne jamais recevoir de numéros de carte sur ton serveur) : `status` passera de `placed` à `paid` via le webhook Stripe.
2. E-mail de confirmation de commande (Resend, Brevo…).
3. Tailles (S–XL) : ajouter une table `product_sizes` + stock.
4. Mot de passe oublié, suppression de compte, petite page d'administration des commandes.