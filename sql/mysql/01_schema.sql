-- =============================================================================
-- FreezyStore bookstore database  |  MySQL 8.0+
-- 01_schema.sql : database, tables, keys, constraints and indexes
--
-- Re-runnable: drops and recreates the freezystore database.
-- Run order (see run_all.sql):
--   01_schema.sql -> 02_objects.sql -> ../seed_data.sql -> 03_analysis_queries.sql
-- The objects (triggers) are created before the seed data on purpose, so every
-- seeded sale and delivery moves stock exactly as it would in production.
-- =============================================================================

DROP DATABASE IF EXISTS freezystore;
CREATE DATABASE freezystore
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;
USE freezystore;

-- -----------------------------------------------------------------------------
-- Reference data
-- -----------------------------------------------------------------------------
CREATE TABLE authors (
    author_id     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    full_name     VARCHAR(100)  NOT NULL,
    nationality   VARCHAR(50)   NULL,
    CONSTRAINT pk_authors PRIMARY KEY (author_id),
    CONSTRAINT uq_authors_name UNIQUE (full_name)
) ENGINE = InnoDB;

CREATE TABLE publishers (
    publisher_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    publisher_name  VARCHAR(100)  NOT NULL,
    CONSTRAINT pk_publishers PRIMARY KEY (publisher_id),
    CONSTRAINT uq_publishers_name UNIQUE (publisher_name)
) ENGINE = InnoDB;

-- -----------------------------------------------------------------------------
-- Catalogue / inventory
-- -----------------------------------------------------------------------------
CREATE TABLE books (
    book_id           INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    title             VARCHAR(200)   NOT NULL,
    author_id         INT UNSIGNED   NOT NULL,
    publisher_id      INT UNSIGNED   NOT NULL,
    isbn              CHAR(13)       NOT NULL,
    publication_year  SMALLINT       NOT NULL,
    genre             VARCHAR(50)    NOT NULL,
    pages             SMALLINT UNSIGNED NOT NULL,
    price             DECIMAL(10,2)  NOT NULL COMMENT 'Selling price in NGN',
    stock_qty         INT            NOT NULL DEFAULT 0,
    reorder_level     INT            NOT NULL DEFAULT 5,
    created_at        TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_books PRIMARY KEY (book_id),
    CONSTRAINT uq_books_isbn UNIQUE (isbn),
    CONSTRAINT fk_books_author    FOREIGN KEY (author_id)    REFERENCES authors (author_id),
    CONSTRAINT fk_books_publisher FOREIGN KEY (publisher_id) REFERENCES publishers (publisher_id),
    CONSTRAINT ck_books_isbn   CHECK (isbn REGEXP '^97[89][0-9]{10}$'),
    CONSTRAINT ck_books_year   CHECK (publication_year BETWEEN 1450 AND 2100),
    CONSTRAINT ck_books_pages  CHECK (pages > 0),
    CONSTRAINT ck_books_price  CHECK (price >= 0),
    CONSTRAINT ck_books_stock  CHECK (stock_qty >= 0),
    CONSTRAINT ck_books_reorder CHECK (reorder_level >= 0)
) ENGINE = InnoDB;

CREATE INDEX ix_books_genre ON books (genre);

-- -----------------------------------------------------------------------------
-- People
-- -----------------------------------------------------------------------------
CREATE TABLE customers (
    customer_id   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    first_name    VARCHAR(50)   NOT NULL,
    last_name     VARCHAR(50)   NOT NULL,
    email         VARCHAR(254)  NOT NULL,
    phone         VARCHAR(20)   NOT NULL COMMENT 'E.164 format, e.g. +2348031234567',
    address_line  VARCHAR(150)  NOT NULL,
    city          VARCHAR(60)   NOT NULL,
    joined_on     DATE          NOT NULL,
    CONSTRAINT pk_customers PRIMARY KEY (customer_id),
    CONSTRAINT uq_customers_email UNIQUE (email),
    CONSTRAINT ck_customers_phone CHECK (phone REGEXP '^\\+[0-9]{8,15}$')
) ENGINE = InnoDB;

CREATE TABLE employees (
    employee_id     INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    first_name      VARCHAR(50)    NOT NULL,
    last_name       VARCHAR(50)    NOT NULL,
    email           VARCHAR(254)   NOT NULL,
    phone           VARCHAR(20)    NOT NULL,
    job_title       VARCHAR(50)    NOT NULL,
    monthly_salary  DECIMAL(12,2)  NOT NULL COMMENT 'NGN',
    hire_date       DATE           NOT NULL,
    manager_id      INT UNSIGNED   NULL,
    nok_name        VARCHAR(100)   NULL COMMENT 'Next of kin',
    nok_phone       VARCHAR(20)    NULL,
    CONSTRAINT pk_employees PRIMARY KEY (employee_id),
    CONSTRAINT uq_employees_email UNIQUE (email),
    CONSTRAINT fk_employees_manager FOREIGN KEY (manager_id) REFERENCES employees (employee_id),
    CONSTRAINT ck_employees_salary CHECK (monthly_salary > 0),
    CONSTRAINT ck_employees_phone  CHECK (phone REGEXP '^\\+[0-9]{8,15}$')
) ENGINE = InnoDB;

CREATE TABLE suppliers (
    supplier_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    supplier_name  VARCHAR(100)  NOT NULL,
    contact_name   VARCHAR(100)  NOT NULL,
    email          VARCHAR(254)  NOT NULL,
    phone          VARCHAR(20)   NOT NULL,
    address        VARCHAR(150)  NULL,
    CONSTRAINT pk_suppliers PRIMARY KEY (supplier_id),
    CONSTRAINT uq_suppliers_name UNIQUE (supplier_name)
) ENGINE = InnoDB;

-- -----------------------------------------------------------------------------
-- Transactions
-- -----------------------------------------------------------------------------
-- One row per delivery of one title from a supplier (stock in).
CREATE TABLE supplies (
    supply_id    INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    supplier_id  INT UNSIGNED   NOT NULL,
    book_id      INT UNSIGNED   NOT NULL,
    supply_date  DATE           NOT NULL,
    quantity     INT            NOT NULL,
    unit_cost    DECIMAL(10,2)  NOT NULL COMMENT 'Cost price per copy in NGN',
    CONSTRAINT pk_supplies PRIMARY KEY (supply_id),
    CONSTRAINT fk_supplies_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (supplier_id),
    CONSTRAINT fk_supplies_book     FOREIGN KEY (book_id)     REFERENCES books (book_id),
    CONSTRAINT ck_supplies_qty  CHECK (quantity > 0),
    CONSTRAINT ck_supplies_cost CHECK (unit_cost >= 0)
) ENGINE = InnoDB;

CREATE INDEX ix_supplies_date ON supplies (supply_date);

-- Order header: who bought, who served, when, how they paid.
CREATE TABLE sales (
    sale_id         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    sale_datetime   DATETIME      NOT NULL,
    customer_id     INT UNSIGNED  NOT NULL,
    employee_id     INT UNSIGNED  NOT NULL,
    payment_method  ENUM('Card', 'Transfer', 'Cash') NOT NULL,
    CONSTRAINT pk_sales PRIMARY KEY (sale_id),
    CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers (customer_id),
    CONSTRAINT fk_sales_employee FOREIGN KEY (employee_id) REFERENCES employees (employee_id)
) ENGINE = InnoDB;

CREATE INDEX ix_sales_datetime ON sales (sale_datetime);

-- Order lines: one row per title in an order. unit_price is the price
-- actually charged, kept separately from books.price so history survives
-- future price changes.
CREATE TABLE sale_items (
    sale_id     INT UNSIGNED   NOT NULL,
    book_id     INT UNSIGNED   NOT NULL,
    quantity    INT            NOT NULL,
    unit_price  DECIMAL(10,2)  NOT NULL,
    CONSTRAINT pk_sale_items PRIMARY KEY (sale_id, book_id),
    CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales (sale_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sale_items_book FOREIGN KEY (book_id) REFERENCES books (book_id),
    CONSTRAINT ck_sale_items_qty   CHECK (quantity > 0),
    CONSTRAINT ck_sale_items_price CHECK (unit_price >= 0)
) ENGINE = InnoDB;

CREATE INDEX ix_sale_items_book ON sale_items (book_id);
