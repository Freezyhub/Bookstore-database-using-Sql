# FreezyStore: Bookstore Database (MySQL)

**[▶ Live demo: run the queries in your browser](https://freezyhub.github.io/Bookstore-database-using-Sql/)**

A relational database for a Lagos bookstore. It tracks the catalogue, stock, suppliers, customers, staff and sales. Triggers keep stock correct automatically, stored procedures wrap sales in transactions, and a set of views and analysis queries answer the owner's business questions.

![MySQL](https://img.shields.io/badge/MySQL-8.0%2B-1f6f5c) ![SQL](https://img.shields.io/badge/SQL-CTEs%20%7C%20window%20functions-1f6f5c) ![Python](https://img.shields.io/badge/Python-seed%20generator-1f6f5c)

## The business problem

The owner tracked stock and sales by hand. Popular titles ran out without warning, nobody knew which books or customers drove revenue, and staff performance was a guess. The database needed to:

1. Keep stock levels correct while several people sell at once, and refuse sales the shelf cannot fill.
2. Flag titles to reorder, with the supplier and cost from the last delivery.
3. Report revenue, margins, customer value and staff performance on demand.

## What's in the repository

| Path | Contents |
|---|---|
| `sql/mysql/01_schema.sql` | Database, 9 tables, primary/foreign keys, `UNIQUE` and `CHECK` constraints, indexes |
| `sql/mysql/02_objects.sql` | 5 triggers, 4 stored procedures, 6 reporting views |
| `sql/seed_data.sql` | Two years of sample trading: 727 orders, 66 deliveries, 120 customers |
| `sql/mysql/03_analysis_queries.sql` | 12 business questions answered with CTEs and window functions |
| `sql/mysql/run_all.sql` | Builds everything in the right order |
| `sql/sqlite/schema.sql` | SQLite port used by the in-browser demo |
| `scripts/generate_seed_data.py` | Reproducible generator for the sample data |
| `docs/` | Interactive demo site (GitHub Pages) |

## Schema

```mermaid
erDiagram
    authors    ||--o{ books      : writes
    publishers ||--o{ books      : publishes
    books      ||--o{ supplies   : "restocked by"
    suppliers  ||--o{ supplies   : delivers
    books      ||--o{ sale_items : "sold as"
    sales      ||--|{ sale_items : contains
    customers  ||--o{ sales      : places
    employees  ||--o{ sales      : serves
    employees  ||--o{ employees  : manages
```

Key design decisions:

- **Order header + order lines** (`sales` / `sale_items`), so one order can contain several titles. The price charged is stored on each line, so history stays correct when list prices change.
- **Stock is maintained by triggers**, never by hand: sales and returns move it down and up, deliveries move it up, and a `BEFORE INSERT` trigger rejects a sale larger than the stock on the shelf. A `CHECK (stock_qty >= 0)` constraint is the last line of defence.
- **Sale lines are immutable.** An update trigger blocks edits that would desynchronise stock; corrections are a delete plus a re-insert.
- **Phone numbers are `VARCHAR` in E.164 format** (`+2348031234567`) with a `CHECK` constraint, not integers.
- **Stored procedures** (`sp_record_sale`, `sp_cancel_sale`, `sp_receive_supply`, `sp_sales_report`) are the application API. `sp_record_sale` runs in a transaction with an exit handler, so a rejected sale leaves no orphan order.

## How to run it

Requires MySQL 8.0 or later. From the repository root:

```bash
mysql -u root -p < sql/mysql/run_all.sql
```

```bash
mysql -u root -p -t freezystore < sql/mysql/03_analysis_queries.sql
```

Try the API:

```sql
CALL sp_record_sale(3, 2, 6, 1, 'Card', @sale_id);   -- customer 3 buys 1 copy of Americanah
SELECT @sale_id;
CALL sp_record_sale(3, 2, 12, 1, 'Card', @x);        -- fails: The Last Duty is out of stock
CALL sp_sales_report('2024-01-01', '2024-12-31');
SELECT * FROM v_reorder_list;
```

To regenerate the sample data or rebuild the demo:

```bash
python scripts/generate_seed_data.py
```

```bash
python scripts/build_demo_data.py
```

## Findings from the sample data (Jan 2023 – Dec 2024)

| Measure | Result |
|---|---|
| Revenue | ₦11.02M from 727 orders (average order ₦15,156) |
| Growth | +23% year on year in H1 2024, flat in H2 2024 (−1%) |
| Best sellers | *Half of a Yellow Sun* (14% of revenue) and *Americanah* (13%) |
| Genre mix | Literary fiction is 59% of revenue |
| Customers | 74 of 101 buyers (73%) came back at least once |
| Busiest day | Saturday, with about 55% more orders than an average weekday |

All of these are produced by the queries in `03_analysis_queries.sql`, and you can run them yourself in the [live demo](https://freezyhub.github.io/Bookstore-database-using-Sql/).

## Testing

The MySQL scripts were run end to end on MySQL 8.4.6 with the default `sql_mode` (`ONLY_FULL_GROUP_BY`, strict mode). The following were checked:

- every view and all 12 analysis queries run without error;
- a sale reduces stock and `sp_cancel_sale` restores it;
- selling more than the stock on hand raises `Insufficient stock for this sale` and leaves no orphan `sales` row;
- updating a sale line, setting negative stock, or inserting a phone number without the `+` country code is rejected.

## Changes from version 1

| Issue in v1 | Fix in v2 |
|---|---|
| Stock trigger was created *after* the sample sale, so stock never moved | Triggers are created before any data is loaded |
| Stock could go negative | `BEFORE INSERT` trigger plus a `CHECK` constraint |
| Top-sellers view grouped by `title` only, which fails under `ONLY_FULL_GROUP_BY` | Grouped by the primary key, ranked with `DENSE_RANK()` |
| `INSERT INTO Books` vs table `books` (fails on case-sensitive Linux servers) | Consistent lower-case names |
| Phone numbers stored as `BIGINT`, losing `+` and leading zeros | `VARCHAR(20)` with format check |
| Sales recorded the employee as free text | `employee_id` foreign key |
| One book per sale | Order header + order lines |
| `suppliers` and `supplies` were never populated | 4 suppliers, 66 deliveries |
| No unique keys on ISBN or email | `UNIQUE` constraints |
| Staff job titles unrelated to a bookstore | Realistic roles with a reporting line (`manager_id`) |
| *The Last Duty* listed as an Achebe memoir | Corrected to Isidore Okpewho (1976); Achebe's memoir *There Was a Country* added |

---

All customers, staff, contact details, ISBNs, prices and transactions are fictional sample data. Book titles, authors and publication years are real.
