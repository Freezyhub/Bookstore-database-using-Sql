-- =============================================================================
-- FreezyStore bookstore database  |  MySQL 8.0+
-- 02_objects.sql : triggers, views and stored procedures
-- Run after 01_schema.sql and before ../seed_data.sql.
-- =============================================================================
USE freezystore;

DELIMITER $$

-- -----------------------------------------------------------------------------
-- Triggers: keep books.stock_qty in step with every stock movement
-- -----------------------------------------------------------------------------

-- Reject a sale line that would take stock below zero, and default the price
-- charged to the current list price when the caller does not supply one.
CREATE TRIGGER trg_sale_items_before_insert
BEFORE INSERT ON sale_items
FOR EACH ROW
BEGIN
    DECLARE v_stock INT;
    DECLARE v_price DECIMAL(10,2);

    SELECT stock_qty, price INTO v_stock, v_price
    FROM books
    WHERE book_id = NEW.book_id
    FOR UPDATE;

    IF v_stock IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Unknown book_id';
    END IF;

    IF v_stock < NEW.quantity THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient stock for this sale';
    END IF;

    IF NEW.unit_price IS NULL THEN
        SET NEW.unit_price = v_price;
    END IF;
END$$

CREATE TRIGGER trg_sale_items_after_insert
AFTER INSERT ON sale_items
FOR EACH ROW
BEGIN
    UPDATE books
    SET stock_qty = stock_qty - NEW.quantity
    WHERE book_id = NEW.book_id;
END$$

-- Returns / cancelled lines put the copies back on the shelf.
-- The sale-to-line FK uses RESTRICT because MySQL does not fire triggers for
-- cascaded deletes. Cancel whole orders through sp_cancel_sale.
CREATE TRIGGER trg_sale_items_after_delete
AFTER DELETE ON sale_items
FOR EACH ROW
BEGIN
    UPDATE books
    SET stock_qty = stock_qty + OLD.quantity
    WHERE book_id = OLD.book_id;
END$$

-- Editing a recorded sale line would silently desynchronise stock, so it is
-- blocked: delete the line and insert a corrected one instead.
CREATE TRIGGER trg_sale_items_before_update
BEFORE UPDATE ON sale_items
FOR EACH ROW
BEGIN
    IF NEW.quantity <> OLD.quantity OR NEW.book_id <> OLD.book_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Sale lines are immutable: delete and re-insert to correct them';
    END IF;
END$$

CREATE TRIGGER trg_supplies_after_insert
AFTER INSERT ON supplies
FOR EACH ROW
BEGIN
    UPDATE books
    SET stock_qty = stock_qty + NEW.quantity
    WHERE book_id = NEW.book_id;
END$$

-- Correcting a delivery moves stock by the difference. If the copies have
-- already been sold, ck_books_stock (stock_qty >= 0) rejects the change.
CREATE TRIGGER trg_supplies_after_update
AFTER UPDATE ON supplies
FOR EACH ROW
BEGIN
    IF NEW.book_id = OLD.book_id THEN
        UPDATE books SET stock_qty = stock_qty + NEW.quantity - OLD.quantity WHERE book_id = NEW.book_id;
    ELSE
        UPDATE books SET stock_qty = stock_qty - OLD.quantity WHERE book_id = OLD.book_id;
        UPDATE books SET stock_qty = stock_qty + NEW.quantity WHERE book_id = NEW.book_id;
    END IF;
END$$

CREATE TRIGGER trg_supplies_after_delete
AFTER DELETE ON supplies
FOR EACH ROW
BEGIN
    UPDATE books
    SET stock_qty = stock_qty - OLD.quantity
    WHERE book_id = OLD.book_id;
END$$

-- -----------------------------------------------------------------------------
-- Stored procedures: the application-facing API
-- -----------------------------------------------------------------------------

-- Record a single-title sale atomically. Returns the new sale_id.
-- Example: CALL sp_record_sale(3, 2, 6, 1, 'Card', @id); SELECT @id;
CREATE PROCEDURE sp_record_sale(
    IN  p_customer_id    INT UNSIGNED,
    IN  p_employee_id    INT UNSIGNED,
    IN  p_book_id        INT UNSIGNED,
    IN  p_quantity       INT,
    IN  p_payment_method VARCHAR(10),
    OUT p_sale_id        INT UNSIGNED
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
        INSERT INTO sales (sale_datetime, customer_id, employee_id, payment_method)
        VALUES (NOW(), p_customer_id, p_employee_id, p_payment_method);
        SET p_sale_id = LAST_INSERT_ID();

        -- unit_price NULL -> trigger fills in the current list price
        INSERT INTO sale_items (sale_id, book_id, quantity, unit_price)
        VALUES (p_sale_id, p_book_id, p_quantity, NULL);
    COMMIT;
END$$

-- Cancel a whole order and return its copies to stock.
CREATE PROCEDURE sp_cancel_sale(IN p_sale_id INT UNSIGNED)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
        DELETE FROM sale_items WHERE sale_id = p_sale_id;  -- fires stock restore
        DELETE FROM sales      WHERE sale_id = p_sale_id;
    COMMIT;
END$$

-- Book in a delivery from a supplier.
CREATE PROCEDURE sp_receive_supply(
    IN p_supplier_id INT UNSIGNED,
    IN p_book_id     INT UNSIGNED,
    IN p_quantity    INT,
    IN p_unit_cost   DECIMAL(10,2)
)
BEGIN
    INSERT INTO supplies (supplier_id, book_id, supply_date, quantity, unit_cost)
    VALUES (p_supplier_id, p_book_id, CURRENT_DATE, p_quantity, p_unit_cost);
END$$

-- Headline figures for any date range (inclusive).
-- Example: CALL sp_sales_report('2024-01-01', '2024-12-31');
CREATE PROCEDURE sp_sales_report(IN p_from DATE, IN p_to DATE)
BEGIN
    SELECT
        COUNT(DISTINCT s.sale_id)                                AS orders,
        SUM(si.quantity)                                         AS units_sold,
        SUM(si.quantity * si.unit_price)                         AS revenue,
        ROUND(SUM(si.quantity * si.unit_price)
              / NULLIF(COUNT(DISTINCT s.sale_id), 0), 2)         AS avg_order_value,
        COUNT(DISTINCT s.customer_id)                            AS active_customers
    FROM sales s
    JOIN sale_items si ON si.sale_id = s.sale_id
    WHERE s.sale_datetime >= p_from
      AND s.sale_datetime <  p_to + INTERVAL 1 DAY;
END$$

DELIMITER ;

-- -----------------------------------------------------------------------------
-- Views: reusable reporting layer
-- -----------------------------------------------------------------------------

-- Every title with its stock position and the value of stock at list price.
CREATE OR REPLACE VIEW v_inventory_status AS
SELECT
    b.book_id,
    b.title,
    a.full_name                       AS author,
    b.genre,
    b.price,
    b.stock_qty,
    b.reorder_level,
    b.stock_qty * b.price             AS stock_value,
    CASE
        WHEN b.stock_qty = 0                THEN 'Out of stock'
        WHEN b.stock_qty <= b.reorder_level THEN 'Low stock'
        ELSE 'In stock'
    END                               AS stock_status
FROM books b
JOIN authors a ON a.author_id = b.author_id;

-- Titles at or below their reorder level, with a suggested order quantity
-- (enough to reach 3x the reorder level) and the last supplier/cost used.
CREATE OR REPLACE VIEW v_reorder_list AS
WITH last_supply AS (
    SELECT
        sp.book_id,
        sp.supplier_id,
        sp.unit_cost,
        sp.supply_date,
        ROW_NUMBER() OVER (PARTITION BY sp.book_id
                           ORDER BY sp.supply_date DESC, sp.supply_id DESC) AS rn
    FROM supplies sp
)
SELECT
    b.book_id,
    b.title,
    b.stock_qty,
    b.reorder_level,
    GREATEST(b.reorder_level * 3 - b.stock_qty, 0) AS suggested_order_qty,
    s.supplier_name                                AS last_supplier,
    ls.unit_cost                                   AS last_unit_cost,
    ls.supply_date                                 AS last_delivery
FROM books b
LEFT JOIN last_supply ls ON ls.book_id = b.book_id AND ls.rn = 1
LEFT JOIN suppliers  s  ON s.supplier_id = ls.supplier_id
WHERE b.stock_qty <= b.reorder_level;

-- Lifetime sales per title, ranked by revenue. Grouped by the primary key so
-- it is valid under ONLY_FULL_GROUP_BY (the MySQL default).
CREATE OR REPLACE VIEW v_book_sales AS
SELECT
    b.book_id,
    b.title,
    a.full_name                                         AS author,
    b.genre,
    COALESCE(SUM(si.quantity), 0)                       AS units_sold,
    COALESCE(SUM(si.quantity * si.unit_price), 0)       AS revenue,
    DENSE_RANK() OVER (ORDER BY COALESCE(SUM(si.quantity * si.unit_price), 0) DESC) AS revenue_rank
FROM books b
JOIN authors a          ON a.author_id = b.author_id
LEFT JOIN sale_items si ON si.book_id  = b.book_id
GROUP BY b.book_id, b.title, a.full_name, b.genre;

-- Monthly trading summary.
CREATE OR REPLACE VIEW v_monthly_sales AS
SELECT
    DATE_FORMAT(s.sale_datetime, '%Y-%m')               AS sales_month,
    COUNT(DISTINCT s.sale_id)                           AS orders,
    SUM(si.quantity)                                    AS units_sold,
    SUM(si.quantity * si.unit_price)                    AS revenue,
    ROUND(SUM(si.quantity * si.unit_price) / COUNT(DISTINCT s.sale_id), 2) AS avg_order_value
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY DATE_FORMAT(s.sale_datetime, '%Y-%m');

-- One row per customer: how often, how much, how recently.
CREATE OR REPLACE VIEW v_customer_summary AS
SELECT
    c.customer_id,
    CONCAT(c.first_name, ' ', c.last_name)              AS customer_name,
    c.city,
    COUNT(DISTINCT s.sale_id)                           AS orders,
    COALESCE(SUM(si.quantity * si.unit_price), 0)       AS lifetime_value,
    MIN(s.sale_datetime)                                AS first_purchase,
    MAX(s.sale_datetime)                                AS last_purchase
FROM customers c
LEFT JOIN sales s       ON s.customer_id = c.customer_id
LEFT JOIN sale_items si ON si.sale_id    = s.sale_id
GROUP BY c.customer_id, c.first_name, c.last_name, c.city;

-- Sales handled by each employee.
CREATE OR REPLACE VIEW v_employee_performance AS
SELECT
    e.employee_id,
    CONCAT(e.first_name, ' ', e.last_name)              AS employee_name,
    e.job_title,
    COUNT(DISTINCT s.sale_id)                           AS orders_handled,
    COALESCE(SUM(si.quantity * si.unit_price), 0)       AS revenue_handled
FROM employees e
LEFT JOIN sales s       ON s.employee_id = e.employee_id
LEFT JOIN sale_items si ON si.sale_id    = s.sale_id
GROUP BY e.employee_id, e.first_name, e.last_name, e.job_title;
