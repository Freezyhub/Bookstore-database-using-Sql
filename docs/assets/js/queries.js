// The 14 business questions shown in the SQL Lab (SQLite dialect).
window.LAB_QUERIES = [
    { group: "Sales", title: "Headline KPIs", why: "One row that sums up two years of trading: orders, units, revenue, average order value and how many customers bought.",
      sql: `SELECT
    COUNT(DISTINCT s.sale_id)                     AS orders,
    SUM(si.quantity)                              AS units_sold,
    SUM(si.quantity * si.unit_price)              AS revenue,
    ROUND(SUM(si.quantity * si.unit_price) * 1.0 / COUNT(DISTINCT s.sale_id), 2) AS avg_order_value,
    COUNT(DISTINCT s.customer_id)                 AS buying_customers
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id;` },
    { group: "Sales", title: "Monthly revenue and growth", why: "Month-on-month growth with LAG() and a year-to-date running total with a window frame. December spikes both years.",
      chart: { type: "line", x: "sales_month", y: "revenue" },
      sql: `SELECT
    sales_month,
    revenue,
    ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY sales_month))
          / LAG(revenue) OVER (ORDER BY sales_month), 1)  AS mom_growth_pct,
    SUM(revenue) OVER (PARTITION BY substr(sales_month, 1, 4)
                       ORDER BY sales_month)               AS ytd_revenue
FROM v_monthly_sales
ORDER BY sales_month;` },
    { group: "Sales", title: "Year-on-year by quarter", why: "Conditional aggregation puts 2023 and 2024 side by side. The first half of 2024 grew strongly; the second half was flat.",
      chart: { type: "bar", x: "qtr", y: ["revenue_2023", "revenue_2024"] },
      sql: `SELECT
    'Q' || ((CAST(strftime('%m', s.sale_datetime) AS INTEGER) + 2) / 3) AS qtr,
    SUM(CASE WHEN strftime('%Y', s.sale_datetime) = '2023' THEN si.quantity * si.unit_price END) AS revenue_2023,
    SUM(CASE WHEN strftime('%Y', s.sale_datetime) = '2024' THEN si.quantity * si.unit_price END) AS revenue_2024,
    ROUND(100.0 * SUM(CASE WHEN strftime('%Y', s.sale_datetime) = '2024' THEN si.quantity * si.unit_price END)
          / SUM(CASE WHEN strftime('%Y', s.sale_datetime) = '2023' THEN si.quantity * si.unit_price END) - 100, 1) AS yoy_growth_pct
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY qtr
ORDER BY qtr;` },
    { group: "Sales", title: "Busiest days of the week", why: "Saturday takes the most orders, so it is the day to roster extra staff.",
      chart: { type: "bar", x: "weekday", y: "orders" },
      sql: `SELECT
    CASE strftime('%w', s.sale_datetime)
        WHEN '0' THEN 'Sun' WHEN '1' THEN 'Mon' WHEN '2' THEN 'Tue' WHEN '3' THEN 'Wed'
        WHEN '4' THEN 'Thu' WHEN '5' THEN 'Fri' ELSE 'Sat' END   AS weekday,
    COUNT(DISTINCT s.sale_id)                                    AS orders,
    SUM(si.quantity * si.unit_price)                             AS revenue
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY strftime('%w', s.sale_datetime)
ORDER BY strftime('%w', s.sale_datetime);` },
    { group: "Products", title: "Top 5 titles by revenue", why: "Uses the v_book_sales view plus a window total to show each title's share of all revenue.",
      chart: { type: "hbar", x: "title", y: "revenue" },
      sql: `SELECT
    title,
    author,
    units_sold,
    revenue,
    ROUND(100.0 * revenue / SUM(revenue) OVER (), 1) AS revenue_share_pct
FROM v_book_sales
ORDER BY revenue DESC
LIMIT 5;` },
    { group: "Products", title: "Revenue by genre", why: "Literary fiction earns well over half of revenue. Drama and political satire are small enough to stock lightly.",
      chart: { type: "hbar", x: "genre", y: "revenue" },
      sql: `SELECT
    genre,
    SUM(units_sold)                                         AS units_sold,
    SUM(revenue)                                            AS revenue,
    ROUND(100.0 * SUM(revenue) / SUM(SUM(revenue)) OVER (), 1) AS revenue_share_pct
FROM v_book_sales
GROUP BY genre
ORDER BY revenue DESC;` },
    { group: "Products", title: "Gross margin per title", why: "Compares the price charged with the weighted-average cost from supplier deliveries.",
      sql: `WITH avg_cost AS (
    SELECT book_id, SUM(quantity * unit_cost) * 1.0 / SUM(quantity) AS wac
    FROM supplies
    GROUP BY book_id
)
SELECT
    bs.title,
    bs.units_sold,
    bs.revenue,
    ROUND(bs.units_sold * ac.wac, 2)                      AS est_cost_of_sales,
    ROUND(bs.revenue - bs.units_sold * ac.wac, 2)         AS est_gross_profit,
    ROUND(100 * (1 - bs.units_sold * ac.wac / bs.revenue), 1) AS est_margin_pct
FROM v_book_sales bs
JOIN avg_cost ac ON ac.book_id = bs.book_id
ORDER BY est_gross_profit DESC;` },
    { group: "Products", title: "Books bought together", why: "A self-join on order lines finds the pairs that sell in the same basket. These are candidates for bundles and shelf placement.",
      sql: `SELECT
    b1.title AS title_a,
    b2.title AS title_b,
    COUNT(*) AS orders_together
FROM sale_items x
JOIN sale_items y ON y.sale_id = x.sale_id AND y.book_id > x.book_id
JOIN books b1     ON b1.book_id = x.book_id
JOIN books b2     ON b2.book_id = y.book_id
GROUP BY b1.title, b2.title
ORDER BY orders_together DESC
LIMIT 10;` },
    { group: "Customers", title: "Customer segments", why: "A simple RFM model: NTILE() splits customers into value quartiles, then recency decides who is a champion and who is at risk.",
      sql: `WITH rfm AS (
    SELECT
        customer_name, orders, lifetime_value,
        CAST(julianday((SELECT MAX(sale_datetime) FROM sales)) - julianday(last_purchase) AS INTEGER) AS days_since_last,
        NTILE(4) OVER (ORDER BY lifetime_value DESC) AS value_quartile
    FROM v_customer_summary
    WHERE orders > 0
)
SELECT
    customer_name, orders, lifetime_value, days_since_last,
    CASE
        WHEN value_quartile = 1 AND days_since_last <= 60 THEN 'Champion'
        WHEN value_quartile <= 2                          THEN 'Loyal'
        WHEN days_since_last > 120                        THEN 'At risk'
        ELSE 'Regular'
    END AS segment
FROM rfm
ORDER BY lifetime_value DESC;` },
    { group: "Customers", title: "Repeat-purchase rate", why: "The share of buying customers who came back at least once.",
      sql: `SELECT
    COUNT(*)                                       AS buying_customers,
    SUM(orders > 1)                                AS repeat_customers,
    ROUND(100.0 * SUM(orders > 1) / COUNT(*), 1)   AS repeat_rate_pct
FROM v_customer_summary
WHERE orders > 0;` },
    { group: "Staff", title: "Employee sales league", why: "RANK() orders staff by revenue handled, and a window total gives each person's share.",
      chart: { type: "hbar", x: "employee_name", y: "revenue_handled" },
      sql: `SELECT
    employee_name,
    job_title,
    orders_handled,
    revenue_handled,
    RANK() OVER (ORDER BY revenue_handled DESC)                      AS sales_rank,
    ROUND(100.0 * revenue_handled / SUM(revenue_handled) OVER (), 1) AS share_pct
FROM v_employee_performance
WHERE orders_handled > 0
ORDER BY sales_rank;` },
    { group: "Inventory", title: "Reorder list", why: "Titles at or below their reorder level, with a suggested quantity and the last supplier used. Record a few sales below to add titles to it.",
      sql: `SELECT * FROM v_reorder_list;` },
    { group: "Inventory", title: "Days of stock cover", why: "Current stock divided by the average daily sales over the last 90 days shows which shelves empty first.",
      sql: `WITH recent AS (
    SELECT si.book_id, SUM(si.quantity) / 90.0 AS avg_daily_units
    FROM sale_items si
    JOIN sales s ON s.sale_id = si.sale_id
    WHERE s.sale_datetime >= datetime((SELECT MAX(sale_datetime) FROM sales), '-90 days')
    GROUP BY si.book_id
)
SELECT
    b.title,
    b.stock_qty,
    ROUND(r.avg_daily_units, 2)                              AS avg_daily_units,
    CAST(ROUND(b.stock_qty / r.avg_daily_units) AS INTEGER)  AS days_of_cover
FROM books b
LEFT JOIN recent r ON r.book_id = b.book_id
ORDER BY days_of_cover IS NULL, days_of_cover;` },
    { group: "Inventory", title: "Stock value by genre", why: "How much money is sitting on the shelves, at list price.",
      sql: `SELECT
    genre,
    SUM(stock_qty)    AS copies,
    SUM(stock_value)  AS stock_value
FROM v_inventory_status
GROUP BY genre
ORDER BY stock_value DESC;` }
  ];
