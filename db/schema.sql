-- =====================================================================
--  NovaFaith : schéma PostgreSQL
--  Idempotent : peut être rejoué sans rien casser (CREATE ... IF NOT EXISTS)
--  Les montants sont en CENTIMES (entiers) pour éviter les erreurs d'arrondi.
-- =====================================================================

-- ---------- Comptes ----------
CREATE TABLE IF NOT EXISTS users (
    id             BIGSERIAL PRIMARY KEY,
    name           TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    email          TEXT        NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
    password_hash  TEXT,                                   -- NULL pour un compte créé via Google
    provider       TEXT        NOT NULL DEFAULT 'password' CHECK (provider IN ('password', 'google')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Sessions (le cookie contient le jeton, la base ne garde que son empreinte SHA-256) ----------
CREATE TABLE IF NOT EXISTS sessions (
    token_hash  TEXT        PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx    ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- ---------- Anti force-brute (tentatives de connexion / inscription) ----------
CREATE TABLE IF NOT EXISTS login_attempts (
    id          BIGSERIAL PRIMARY KEY,
    kind        TEXT        NOT NULL CHECK (kind IN ('login', 'register')),
    email       TEXT,
    ip          TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON login_attempts (kind, email, created_at);
CREATE INDEX IF NOT EXISTS login_attempts_ip_idx    ON login_attempts (kind, ip, created_at);

-- ---------- Catalogue ----------
CREATE TABLE IF NOT EXISTS products (
    id           TEXT    PRIMARY KEY,                       -- ex. 'faith-hoodie'
    name         TEXT    NOT NULL,
    price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
    image        TEXT    NOT NULL,                          -- image par défaut
    active       BOOLEAN NOT NULL DEFAULT TRUE,             -- FALSE = masqué et non commandable
    sort_order   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_colors (
    product_id  TEXT    NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    color_id    TEXT    NOT NULL,                           -- ex. 'black'
    name        TEXT    NOT NULL,                           -- ex. 'Black'
    hex         TEXT    NOT NULL CHECK (hex ~ '^#[0-9a-fA-F]{6}$'),
    image       TEXT    NOT NULL,                           -- photo de CETTE couleur
    sort_order  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, color_id)
);

-- ---------- Commandes ----------
CREATE SEQUENCE IF NOT EXISTS order_number_seq START 100001;

CREATE TABLE IF NOT EXISTS orders (
    id              BIGSERIAL   PRIMARY KEY,
    number          TEXT        NOT NULL UNIQUE,            -- ex. '#NF-100001'
    user_id         BIGINT      REFERENCES users(id) ON DELETE SET NULL,   -- la commande survit à la suppression du compte
    customer_email  TEXT        NOT NULL,
    ship_name       TEXT        NOT NULL,
    ship_address    TEXT        NOT NULL,
    ship_zip        TEXT        NOT NULL,
    ship_city       TEXT        NOT NULL,
    ship_country    TEXT        NOT NULL,
    items_cents     INTEGER     NOT NULL CHECK (items_cents >= 0),
    shipping_cents  INTEGER     NOT NULL CHECK (shipping_cents >= 0),
    total_cents     INTEGER     NOT NULL CHECK (total_cents >= 0),
    status          TEXT        NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'paid', 'shipped', 'cancelled')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (total_cents = items_cents + shipping_cents)
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
    id                BIGSERIAL PRIMARY KEY,
    order_id          BIGINT    NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id        TEXT      REFERENCES products(id) ON DELETE SET NULL,
    name              TEXT      NOT NULL,                   -- copie du nom au moment de l'achat
    unit_price_cents  INTEGER   NOT NULL CHECK (unit_price_cents >= 0),   -- copie du prix au moment de l'achat
    qty               INTEGER   NOT NULL CHECK (qty BETWEEN 1 AND 100),
    color_id          TEXT,
    color_name        TEXT,
    color_hex         TEXT,
    image             TEXT
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);
