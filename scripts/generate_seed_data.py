"""Generate sql/seed_data.sql for the FreezyStore database.

The seed file uses only portable INSERT syntax, so the same file loads into
MySQL 8 (sql/mysql) and SQLite (sql/sqlite, used by the web demo).

Sales are simulated against running stock levels so that no insert is ever
rejected by the stock-check trigger. A fixed random seed keeps the output
reproducible:  python scripts/generate_seed_data.py
"""
from __future__ import annotations

import random
from datetime import date, timedelta
from pathlib import Path

random.seed(2024)
OUT = Path(__file__).resolve().parents[1] / "sql" / "seed_data.sql"

AUTHORS = [
    ("Chinua Achebe", "Nigerian"),
    ("Chimamanda Ngozi Adichie", "Nigerian"),
    ("Ben Okri", "Nigerian"),
    ("Lola Shoneyin", "Nigerian"),
    ("Buchi Emecheta", "Nigerian"),
    ("Isidore Okpewho", "Nigerian"),
    ("Wole Soyinka", "Nigerian"),
    ("Ayobami Adebayo", "Nigerian"),
    ("Oyinkan Braithwaite", "Nigerian"),
    ("Chigozie Obioma", "Nigerian"),
]

PUBLISHERS = [
    "Heinemann", "Penguin Press", "Fourth Estate", "Jonathan Cape",
    "Serpent's Tail", "Allison & Busby", "Longman", "Eyre Methuen",
    "Canongate", "Doubleday", "Pushkin Press",
]

# title, author, publisher, year, genre, pages, price (NGN), opening stock, reorder level
BOOKS = [
    ("Things Fall Apart", 1, 1, 1958, "Literary fiction", 209, 6500, 40, 10),
    ("Arrow of God", 1, 1, 1964, "Literary fiction", 288, 7000, 18, 5),
    ("A Man of the People", 1, 1, 1966, "Political satire", 160, 5500, 12, 5),
    ("There Was a Country", 1, 2, 2012, "Memoir", 352, 12500, 10, 4),
    ("Half of a Yellow Sun", 2, 3, 2006, "Historical fiction", 448, 11000, 35, 10),
    ("Americanah", 2, 3, 2013, "Literary fiction", 477, 12000, 38, 10),
    ("The Thing Around Your Neck", 2, 3, 2009, "Short stories", 224, 8500, 16, 5),
    ("Purple Hibiscus", 2, 3, 2003, "Literary fiction", 307, 9000, 25, 8),
    ("The Famished Road", 3, 4, 1991, "Magical realism", 500, 10500, 8, 4),
    ("The Secret Lives of Baba Segi's Wives", 4, 5, 2010, "Literary fiction", 256, 8000, 20, 6),
    ("The Joys of Motherhood", 5, 6, 1979, "Literary fiction", 224, 7500, 12, 5),
    ("The Last Duty", 6, 7, 1976, "Historical fiction", 244, 6000, 6, 3),
    ("Death and the King's Horseman", 7, 8, 1975, "Drama", 96, 5000, 10, 4),
    ("Stay With Me", 8, 9, 2017, "Literary fiction", 304, 9500, 22, 6),
    ("My Sister, the Serial Killer", 9, 10, 2018, "Thriller", 240, 9000, 30, 8),
    ("The Fishermen", 10, 11, 2015, "Literary fiction", 304, 9500, 15, 5),
]
# Relative demand weights (index-aligned with BOOKS).
DEMAND = [10, 4, 3, 3, 8, 9, 4, 6, 2, 5, 3, 1, 2, 5, 7, 4]

FIRST = ["Adebayo", "Ngozi", "Tunde", "Amaka", "Ifeoma", "Segun", "Halima", "Emeka",
         "Funmilayo", "Chidi", "Zainab", "Kelechi", "Bisola", "Uche", "Yetunde",
         "Ibrahim", "Nneka", "Olumide", "Aisha", "Tobi", "Chiamaka", "Femi",
         "Blessing", "Musa", "Temitope"]
LAST = ["Adekola", "Okafor", "Bakare", "Eze", "Nwosu", "Adeyemi", "Bello", "Obi",
        "Ogunleye", "Okeke", "Lawal", "Nwachukwu", "Afolabi", "Chukwu", "Oladipo",
        "Abubakar", "Igwe", "Fashola", "Yusuf", "Balogun", "Okonkwo", "Coker",
        "Ojo", "Sani", "Akinola"]
CITIES = ["Lagos", "Lagos", "Lagos", "Abuja", "Ibadan", "Port Harcourt", "Enugu",
          "Abeokuta", "Benin City", "Kano"]
STREETS = ["Allen Avenue", "Admiralty Way", "Awolowo Road", "Ahmadu Bello Way",
           "Ring Road", "Aba Road", "Ogui Road", "Oke-Mosan Road", "Airport Road",
           "Zoo Road"]

# first, last, job_title, monthly salary (NGN), hire date, manager (employee_id)
EMPLOYEES = [
    ("Mark", "Adeleke", "Store Manager", 650000, "2021-03-01", None),
    ("Jessica", "Okoro", "Assistant Manager", 420000, "2021-06-14", 1),
    ("Emily", "Williams", "Sales Associate", 210000, "2022-01-10", 2),
    ("Brian", "Okon", "Sales Associate", 200000, "2022-05-03", 2),
    ("Mary", "Johnson", "Cashier", 180000, "2022-08-22", 2),
    ("David", "Brown", "Inventory Clerk", 230000, "2021-09-01", 1),
    ("Ashley", "Ogunbiyi", "Accountant", 380000, "2021-04-19", 1),
]
SELLERS = [2, 3, 4, 5]  # employee_ids that ring up sales
N_CUSTOMERS = 120

SUPPLIERS = [
    ("Booknook Distributors Ltd", "Kunle Ajayi", "orders@booknook.example", "+2348031112233", "12 Oregun Road, Ikeja, Lagos"),
    ("West African Book Hub", "Grace Mensah", "sales@wabookhub.example", "+2348092223344", "4 Ogui Road, Enugu"),
    ("Paperleaf Imports", "Daniel Eke", "trade@paperleaf.example", "+2348053334455", "27 Herbert Macaulay Way, Abuja"),
    ("Lagos Literary Supplies", "Rukayat Hassan", "hello@lls.example", "+2348074445566", "9 Adeola Odeku Street, Victoria Island, Lagos"),
]


def q(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)):
        return f"{value:.2f}" if isinstance(value, float) else str(value)
    return "'" + str(value).replace("'", "''") + "'"


def isbn13(n: int) -> str:
    """Sample (non-real) ISBN-13 with a valid check digit."""
    body = f"9789780{n:05d}"
    total = sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(body))
    return body + str((10 - total % 10) % 10)


def phone(i: int) -> str:
    return f"+234{random.choice(['803', '805', '807', '809', '810', '813', '816'])}{1000000 + i * 37919 % 9000000:07d}"


def values(rows) -> str:
    return ",\n".join("    (" + ", ".join(q(v) for v in row) + ")" for row in rows)


def main() -> None:
    out = [
        "-- FreezyStore sample data (generated by scripts/generate_seed_data.py).",
        "-- All people, contact details, ISBNs, prices and transactions are fictional sample data.",
        "-- Portable INSERT syntax: loads into both MySQL 8 and SQLite.",
        "",
        "INSERT INTO authors (author_id, full_name, nationality) VALUES",
        values([(i + 1, *a) for i, a in enumerate(AUTHORS)]) + ";",
        "",
        "INSERT INTO publishers (publisher_id, publisher_name) VALUES",
        values([(i + 1, p) for i, p in enumerate(PUBLISHERS)]) + ";",
        "",
        "INSERT INTO books (book_id, title, author_id, publisher_id, isbn, publication_year, genre, pages, price, stock_qty, reorder_level) VALUES",
        values([(i + 1, b[0], b[1], b[2], isbn13(i + 1), b[3], b[4], b[5], float(b[6]), b[7], b[8])
                for i, b in enumerate(BOOKS)]) + ";",
        "",
    ]

    # 120 customers; a few heavy buyers and a long tail of occasional ones.
    names = sorted({(f, l) for f in FIRST for l in LAST})
    random.shuffle(names)
    customers = []
    for i in range(N_CUSTOMERS):
        first, last = names[i]
        city = CITIES[i % len(CITIES)]
        joined = date(2022, 11, 1) + timedelta(days=0 if i < 10 else random.randint(0, 600))
        customers.append((i + 1, first, last, f"{first.lower()}.{last.lower()}@example.com", phone(i),
                          f"{random.randint(1, 120)} {random.choice(STREETS)}", city, joined.isoformat()))
    out += ["INSERT INTO customers (customer_id, first_name, last_name, email, phone, address_line, city, joined_on) VALUES",
            values(customers) + ";", ""]

    employees = []
    for i, (first, last, title, salary, hired, manager) in enumerate(EMPLOYEES):
        employees.append((i + 1, first, last, f"{first.lower()}.{last.lower()}@freezystore.example", phone(100 + i),
                          title, float(salary), hired, manager, f"{random.choice(FIRST)} {last}", phone(200 + i)))
    out += ["INSERT INTO employees (employee_id, first_name, last_name, email, phone, job_title, monthly_salary, hire_date, manager_id, nok_name, nok_phone) VALUES",
            values(employees) + ";", ""]

    out += ["INSERT INTO suppliers (supplier_id, supplier_name, contact_name, email, phone, address) VALUES",
            values([(i + 1, *s) for i, s in enumerate(SUPPLIERS)]) + ";", ""]

    # Simulate two years of trading day by day so stock never goes negative.
    stock = [b[7] for b in BOOKS]
    events: list[tuple] = []
    sale_id = 0
    supply_id = 0
    day = date(2023, 1, 2)
    end = date(2024, 12, 31)
    while day <= end:
        # Weekly restock run (Mondays) for titles at or below reorder level,
        # except the slow title that is deliberately left to run out.
        if day.weekday() == 0:
            for idx, b in enumerate(BOOKS):
                if stock[idx] <= b[8] and idx != 11 and random.random() < 0.7:
                    qty = random.choice([10, 15, 20, 25])
                    supply_id += 1
                    cost = round(b[6] * random.uniform(0.55, 0.65), -1)
                    events.append(("supply", supply_id, random.randint(1, len(SUPPLIERS)), idx + 1,
                                   day.isoformat(), qty, float(cost)))
                    stock[idx] += qty
        # 0-3 orders a day, busier in December and on Saturdays.
        busy = 1.6 if day.month == 12 else 1.0
        busy *= 1.5 if day.weekday() == 5 else 1.0
        busy *= 1.15 if day.year == 2024 else 1.0
        for _ in range(sum(random.random() < 0.28 * busy for _ in range(3))):
            n_items = random.choices([1, 2, 3], weights=[70, 22, 8])[0]
            picks = set()
            while len(picks) < n_items:
                picks.add(random.choices(range(len(BOOKS)), weights=DEMAND)[0])
            items = []
            for idx in picks:
                qty = random.choices([1, 2, 3], weights=[80, 15, 5])[0]
                if stock[idx] >= qty:
                    stock[idx] -= qty
                    items.append((idx + 1, qty, float(BOOKS[idx][6])))
            if not items:
                continue
            sale_id += 1
            ts = f"{day.isoformat()} {random.randint(9, 19):02d}:{random.randint(0, 59):02d}:00"
            # Only customers who have joined by this date can buy; Pareto-style weights.
            eligible = [c[0] for c in customers if c[7] <= day.isoformat()]
            buyer = random.choices(eligible, weights=[1 / cid ** 0.9 for cid in eligible])[0]
            events.append(("sale", sale_id, ts, buyer, random.choice(SELLERS),
                           random.choices(["Card", "Transfer", "Cash"], weights=[45, 40, 15])[0], items))
        day += timedelta(days=1)

    # Keep chronological order so the triggers see the same stock path as the simulation.
    supply_rows, sale_rows, item_rows = [], [], []
    for e in events:
        if e[0] == "supply":
            supply_rows.append(e[1:])
        else:
            _, sid, ts, cust, emp, pay, items = e
            sale_rows.append((sid, ts, cust, emp, pay))
            item_rows += [(sid, b, qty, price) for b, qty, price in items]

    out.append("-- Stock movements are applied by the triggers (sql/mysql/02_objects.sql, sql/sqlite/schema.sql), in date order.")
    for e in events:
        if e[0] == "supply":
            out.append("INSERT INTO supplies (supply_id, supplier_id, book_id, supply_date, quantity, unit_cost) VALUES "
                       "(" + ", ".join(q(v) for v in e[1:]) + ");")
        else:
            _, sid, ts, cust, emp, pay, items = e
            out.append("INSERT INTO sales (sale_id, sale_datetime, customer_id, employee_id, payment_method) VALUES "
                       f"({sid}, {q(ts)}, {cust}, {emp}, {q(pay)});")
            out.append("INSERT INTO sale_items (sale_id, book_id, quantity, unit_price) VALUES "
                       + ", ".join(f"({sid}, {b}, {qty}, {price:.2f})" for b, qty, price in items) + ";")

    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} - {len(sale_rows)} sales, {len(item_rows)} line items, {len(supply_rows)} deliveries")
    print("Closing stock:", dict(zip([b[0] for b in BOOKS], stock)))


if __name__ == "__main__":
    main()
