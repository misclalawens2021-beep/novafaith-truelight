-- =====================================================================
--  NovaFaith : catalogue initial (les 3 produits de la collection)
--  À lancer UNE fois. Pour changer un prix ensuite, utilise un UPDATE :
--     UPDATE products SET price_cents = 4000 WHERE id = 'nova-classic-tee';
--  (relancer ce fichier remet les valeurs ci-dessous)
-- =====================================================================
INSERT INTO products (id, name, price_cents, image, sort_order) VALUES
    ('nova-classic-tee', 'NOVA CLASSIC TEE-SHIRT', 4500, '/assets/img/shopping.webp', 1),
    ('faith-hoodie',     'FAITH HOODIE',           8500, '/assets/img/images.jpg', 2),
    ('sweatshirt-nova',  'SWEATSHIRT Nova',        5500, '/assets/img/le-sweatshirt--capuche-unisexe-medium-fit-en-terry-effet-dlav.jpg', 3)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, price_cents = EXCLUDED.price_cents, image = EXCLUDED.image, sort_order = EXCLUDED.sort_order;

-- Une couleur = une ligne. 'image' = photo de CETTE couleur (aujourd'hui la même photo pour les 3 couleurs : à remplacer).
INSERT INTO product_colors (product_id, color_id, name, hex, image, sort_order)
SELECT p.id, c.color_id, c.name, c.hex, p.image, c.sort_order
FROM products p
CROSS JOIN (VALUES
    ('black', 'Black', '#111111', 1),
    ('white', 'White', '#f2f2f2', 2),
    ('red',   'Red',   '#c62828', 3)
) AS c(color_id, name, hex, sort_order)
WHERE p.id IN ('nova-classic-tee', 'faith-hoodie', 'sweatshirt-nova')
ON CONFLICT (product_id, color_id) DO UPDATE SET name = EXCLUDED.name, hex = EXCLUDED.hex, image = EXCLUDED.image, sort_order = EXCLUDED.sort_order;
