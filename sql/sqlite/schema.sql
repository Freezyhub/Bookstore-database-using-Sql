-- =============================================================================
-- FreezyStore bookstore database  |  SQLite 3.35+ port
-- Used by the in-browser demo (docs/index.html, via sql.js). Mirrors
-- sql/mysql/01_schema.sql and 02_objects.sql; stored procedures have no SQLite
-- equivalent, so the demo performs those steps in a JavaScript transaction.
-- Load order: schema.sql -> ../seed_data.sql
-- =============================================================================
PRAGMA foreign_keys = ON;

CREATE TABLE authors (
    author_id    INTEGER PRIMARY KEY,
    full_name    TEXT NOT NULL UNIQUE,
    nationality  TEXT
);

CREATE TABLE publishers (
    publisher_id    INTEGER PRIMARY KEY,
    publisher_name  TEXT NOT NULL UNIQUE
);

CREATE TABLE books (
    book_id           INTEGER PRIMARY KEY,
    title             TEXT    NOT NULL,
    author_id         INTEGER NOT NULL REFERENCES authors (author_id),
    publisher_id      INTEGER NOT NULL REFERENCES publishers (publisher_id),
    isbn              TEXT    NOT NULL UNIQUE CHECK (length(isbn) = 13 AND isbn GLOB '97[89]*'),
    publication_year  INTEGER NOT NULL CHECK (publication_year BETWEEN 1450 AND 2100),
    genre             TEXT    NOT NULL,
    pages             INTEGER NOT NULL CHECK (pages > 0),
    price             NUMERIC NOT NULL CHECK (price >= 0),
    stock_qty         INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    reorder_level     INTEGER NOT NULL DEFAULT 5 CHECK (reorder_level >= 0)
);

CREATE TABLE customers (
    customer_id   INTEGER PRIMARY KEY,
    first_name    TEXT NOT NULL,
    last_name     TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    phone         TEXT NOT NULL CHECK (phone GLOB '+[0-9]*'),
    address_line  TEXT NOT NULL,
    city          TEXT NOT NULL,
    joined_on     TEXT NOT NULL
);

CREATE TABLE employees (
    employee_id     INTEGER PRIMARY KEY,
    first_name      TEXT    NOT NULL,
    last_name       TEXT    NOT NULL,
    email           TEXT    NOT NULL UNIQUE,
    phone           TEXT    NOT NULL CHECK (phone GLOB '+[0-9]*'),
    job_title       TEXT    NOT NULL,
    monthly_salary  NUMERIC NOT NULL CHECK (monthly_salary > 0),
    hire_date       TEXT    NOT NULL,
    manager_id      INTEGER REFERENCES employees (employee_id),
    nok_name        TEXT,
    nok_phone       TEXT
);

CREATE TABLE suppliers (
    supplier_id    INTEGER PRIMARY KEY,
    supplier_name  TEXT NOT NULL UNIQUE,
    contact_name   TEXT NOT NULL,
    email          TEXT NOT NULL,
    phone          TEXT NOT NULL,
    address        TEXT
);

CREATE TABLE supplies (
    supply_id    INTEGER PRIMARY KEY,
    supplier_id  INTEGER NOT NULL REFERENCES suppliers (supplier_id),
    book_id      INTEGER NOT NULL REFERENCES books (book_id),
    supply_date  TEXT    NOT NULL,
    quantity     INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost    NUMERIC NOT NULL CHECK (unit_cost >= 0)
);
CREATE INDEX ix_supplies_date ON supplies (supply_date);

CREATE TABLE sales (
    sale_id         INTEGER PRIMARY KEY,
    sale_datetime   TEXT    NOT NULL,
    customer_id     INTEGER NOT NULL REFERENCES customers (customer_id),
    employee_id     INTEGER NOT NULL REFERENCES employees (employee_id),
    payment_method  TEXT    NOT NULL CHECK (payment_method IN ('Card', 'Transfer', 'Cash'))
);
CREATE INDEX ix_sales_datetime ON sales (sale_datetime);

CREATE TABLE sale_items (
    sale_id     INTEGER NOT NULL REFERENCES sales (sale_id) ON DELETE CASCADE,
    book_id     INTEGER NOT NULL REFERENCES books (book_id),
    quantity    INTEGER NOT NULL CHECK (quantity > 0),
    unit_price  NUMERIC NOT NULL CHECK (unit_price >= 0),
    PRIMARY KEY (sale_id, book_id)
);
CREATE INDEX ix_sale_items_book ON sale_items (book_id);

-- ---------------------------------------------------------------- triggers ---
CREATE TRIGGER trg_sale_items_before_insert
BEFORE INSERT ON sale_items
BEGIN
    SELECT RAISE(ABORT, 'Insufficient stock for this sale')
    WHERE (SELECT stock_qty FROM books WHERE book_id = NEW.book_id) < NEW.quantity;
END;

CREATE TRIGGER trg_sale_items_after_insert
AFTER INSERT ON sale_items
BEGIN
    UPDATE books SET stock_qty = stock_qty - NEW.quantity WHERE book_id = NEW.book_id;
END;

CREATE TRIGGER trg_sale_items_after_delete
AFTER DELETE ON sale_items
BEGIN
    UPDATE books SET stock_qty = stock_qty + OLD.quantity WHERE book_id = OLD.book_id;
END;

CREATE TRIGGER trg_sale_items_before_update
BEFORE UPDATE OF quantity, book_id ON sale_items
BEGIN
    SELECT RAISE(ABORT, 'Sale lines are immutable: delete and re-insert to correct them');
END;

CREATE TRIGGER trg_supplies_after_insert
AFTER INSERT ON supplies
BEGIN
    UPDATE books SET stock_qty = stock_qty + NEW.quantity WHERE book_id = NEW.book_id;
END;

-- Correcting a delivery moves stock by the difference. If the copies have
-- already been sold, the CHECK (stock_qty >= 0) on books rejects the change.
CREATE TRIGGER trg_supplies_after_update
AFTER UPDATE OF quantity, book_id ON supplies
BEGIN
    UPDATE books SET stock_qty = stock_qty + NEW.quantity - OLD.quantity
    WHERE book_id = NEW.book_id AND NEW.book_id = OLD.book_id;
    UPDATE books SET stock_qty = stock_qty - OLD.quantity
    WHERE book_id = OLD.book_id AND NEW.book_id <> OLD.book_id;
    UPDATE books SET stock_qty = stock_qty + NEW.quantity
    WHERE book_id = NEW.book_id AND NEW.book_id <> OLD.book_id;
END;

CREATE TRIGGER trg_supplies_after_delete
AFTER DELETE ON supplies
BEGIN
    UPDATE books SET stock_qty = stock_qty - OLD.quantity WHERE book_id = OLD.book_id;
END;

-- ------------------------------------------------------------------- views ---
CREATE VIEW v_inventory_status AS
SELECT
    b.book_id, b.title, a.full_name AS author, b.genre, b.price,
    b.stock_qty, b.reorder_level,
    b.stock_qty * b.price AS stock_value,
    CASE
        WHEN b.stock_qty = 0                THEN 'Out of stock'
        WHEN b.stock_qty <= b.reorder_level THEN 'Low stock'
        ELSE 'In stock'
    END AS stock_status
FROM books b
JOIN authors a ON a.author_id = b.author_id;

CREATE VIEW v_reorder_list AS
WITH last_supply AS (
    SELECT sp.book_id, sp.supplier_id, sp.unit_cost, sp.supply_date,
           ROW_NUMBER() OVER (PARTITION BY sp.book_id
                              ORDER BY sp.supply_date DESC, sp.supply_id DESC) AS rn
    FROM supplies sp
)
SELECT
    b.book_id, b.title, b.stock_qty, b.reorder_level,
    MAX(b.reorder_level * 3 - b.stock_qty, 0) AS suggested_order_qty,
    s.supplier_name AS last_supplier,
    ls.unit_cost    AS last_unit_cost,
    ls.supply_date  AS last_delivery
FROM books b
LEFT JOIN last_supply ls ON ls.book_id = b.book_id AND ls.rn = 1
LEFT JOIN suppliers  s  ON s.supplier_id = ls.supplier_id
WHERE b.stock_qty <= b.reorder_level;

CREATE VIEW v_book_sales AS
SELECT
    b.book_id, b.title, a.full_name AS author, b.genre,
    COALESCE(SUM(si.quantity), 0)                 AS units_sold,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue,
    DENSE_RANK() OVER (ORDER BY COALESCE(SUM(si.quantity * si.unit_price), 0) DESC) AS revenue_rank
FROM books b
JOIN authors a          ON a.author_id = b.author_id
LEFT JOIN sale_items si ON si.book_id  = b.book_id
GROUP BY b.book_id, b.title, a.full_name, b.genre;

CREATE VIEW v_monthly_sales AS
SELECT
    strftime('%Y-%m', s.sale_datetime)  AS sales_month,
    COUNT(DISTINCT s.sale_id)           AS orders,
    SUM(si.quantity)                    AS units_sold,
    SUM(si.quantity * si.unit_price)    AS revenue,
    ROUND(SUM(si.quantity * si.unit_price) / COUNT(DISTINCT s.sale_id), 2) AS avg_order_value
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY strftime('%Y-%m', s.sale_datetime);

CREATE VIEW v_customer_summary AS
SELECT
    c.customer_id,
    c.first_name || ' ' || c.last_name            AS customer_name,
    c.city,
    COUNT(DISTINCT s.sale_id)                     AS orders,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS lifetime_value,
    MIN(s.sale_datetime)                          AS first_purchase,
    MAX(s.sale_datetime)                          AS last_purchase
FROM customers c
LEFT JOIN sales s       ON s.customer_id = c.customer_id
LEFT JOIN sale_items si ON si.sale_id    = s.sale_id
GROUP BY c.customer_id, c.first_name, c.last_name, c.city;

CREATE VIEW v_employee_performance AS
SELECT
    e.employee_id,
    e.first_name || ' ' || e.last_name            AS employee_name,
    e.job_title,
    COUNT(DISTINCT s.sale_id)                     AS orders_handled,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue_handled
FROM employees e
LEFT JOIN sales s       ON s.employee_id = e.employee_id
LEFT JOIN sale_items si ON si.sale_id    = s.sale_id
GROUP BY e.employee_id, e.first_name, e.last_name, e.job_title;
