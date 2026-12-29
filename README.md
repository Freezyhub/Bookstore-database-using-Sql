# FreezyStore: Bookstore Database (MySQL)

**[▶ Project website: dashboard, records, dataset and SQL lab](https://freezyhub.github.io/Bookstore-database-using-Sql/)**

A relational database for a Lagos bookstore. It tracks the catalogue, stock, suppliers, customers, staff and sales. Triggers keep stock correct automatically, stored procedures wrap sales in transactions, and a set of views and analysis queries answer the owner's business questions.

![MySQL](https://img.shields.io/badge/MySQL-8.0%2B-1F6A8C) ![SQL](https://img.shields.io/badge/SQL-CTEs%20%7C%20window%20functions-1F6A8C) ![Python](https://img.shields.io/badge/Python-seed%20generator-1F6A8C)

## The business problem

The owner tracked stock and sales by hand. Popular titles ran out without warning, nobody knew which books or customers drove revenue, and staff performance was a guess. The database needed to:

1. Keep stock levels correct while several people sell at once, and refuse sales the shelf cannot fill.
2. Flag titles to reorder, with the supplier and cost from the last delivery.
3. Report revenue, margins, customer value and staff performance on demand.

## What's in the repository

| Path | Contents |
|---|---|
| `sql/mysql/01_schema.sql` | Database, 9 tables, primary/foreign keys, `UNIQUE` and `CHECK` constraints, indexes |
| `sql/mysql/02_objects.sql` | 7 triggers, 4 stored procedures, 6 reporting views |
| `sql/seed_data.sql` | Two years of sample trading: 727 orders, 66 deliveries, 120 customers |
| `sql/mysql/03_analysis_queries.sql` | 12 business questions answered with CTEs and window functions |
| `sql/mysql/run_all.sql` | Builds everything in the right order |
| `sql/sqlite/schema.sql` | SQLite port used by the in-browser demo |
| `scripts/generate_seed_data.py` | Reproducible generator for the sample data |
| `docs/` | Five-page project website (GitHub Pages), described below |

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
- **Stock is maintained by triggers**, never by hand: sales and returns move it down and up, deliveries move it up (and correcting or deleting a delivery moves it back), and a `BEFORE INSERT` trigger rejects a sale larger than the stock on the shelf. The sale header foreign key uses `ON DELETE RESTRICT` to prevent MySQL cascades bypassing stock-restoration triggers; use `sp_cancel_sale` for cancellations. A `CHECK (stock_qty >= 0)` constraint is the last line of defence, so a delivery whose copies have already been sold cannot be deleted.
- **Sale lines are immutable.** An update trigger blocks edits that would desynchronise stock; corrections are a delete plus a re-insert.
- **Phone numbers are `VARCHAR` in E.164 format** (`+2348031234567`) with a `CHECK` constraint, not integers.
- **Stored procedures** (`sp_record_sale`, `sp_cancel_sale`, `sp_receive_supply`, `sp_sales_report`) are the application API. `sp_record_sale` runs in a transaction with an exit handler, so a rejected sale leaves no orphan order.

## The project website

The `docs/` folder is a five-page site that runs the real database in the visitor's browser (SQLite through sql.js):

| Page | What it does |
|---|---|
| `index.html` · Overview | Project summary, the problem solved, who benefits, tools used, and the author's profile |
| `dashboard.html` · Dashboard | Live KPIs, monthly trend, genre mix, top titles, stock health and staff league, with year and genre filters and drill-down pop-ups |
| `records.html` · Sales & Deliveries | Browse, search and open every sale and delivery. Approved visitors can record and edit them, and the dashboard updates immediately |
| `data.html` · Dataset | Browse all tables with a data dictionary; download Excel, CSV (ZIP), JSON or the SQLite file |
| `lab.html` · SQL Lab | Run the 14 business questions or write your own SQL |
| `approve.html` | Owner console for approving edit access (not linked from the menu) |

### How edit access works

GitHub Pages only serves static files, so approval works without a server:

1. A visitor clicks **Request edit access** and fills in the form. The request is emailed to the owner through [FormSubmit](https://formsubmit.co). The very first request sends a one-time activation email to the owner's address, which must be confirmed once.
2. The email contains an **Approve** link to `approve.html`. The owner loads the private approval key file (kept on their own computer, never in this repository), chooses how long access lasts, and emails the visitor a personal link.
3. The link carries a signed token (ECDSA P-256). The site checks it against the public key in `docs/assets/js/core.js`, so links cannot be forged or edited, and they expire.
4. Edits are saved in the visitor's browser (`localStorage`), so the dashboard reflects them at once while other visitors keep seeing the original data. **Reset to original data** restores the sample.

This is a demonstration of an approval workflow, not a security boundary: the data lives in each visitor's own browser, so nothing a visitor does can change what anyone else sees.

To change the profile photo, save a square image as `docs/assets/img/headshot.jpg`. To pick a photo in the browser, open `index.html?owner` once (or load the key on `approve.html`): owner mode is remembered in that browser, and clicking the Overview photo opens your file picker. Open `index.html?owner=off` to switch it off.

## How to run it

### Run the browser demo locally

Requires Python 3. From the project root:

```bash
python scripts/run_demo.py
```

The script serves the project website at `http://127.0.0.1:8000/` and
opens it in your browser. Press `Ctrl+C` in the terminal to stop the server.
Use `python scripts/run_demo.py --port 8080` to choose another port, or add
`--no-browser` to start the server without opening a browser.

### Run the MySQL database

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

The regression script `tests/mysql_stock_integrity.sql` runs against a disposable seeded database. It checks direct deletion is rejected, explicit cancellation restores stock, and overselling rolls back. GitHub Actions is configured to execute these checks on MySQL 8.4. Existing MySQL installations can apply `sql/mysql/migrations/001_restrict_sale_delete.sql` rather than rebuilding their database.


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
