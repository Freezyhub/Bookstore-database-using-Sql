-- =============================================================================
-- FreezyStore bookstore database  |  MySQL 8.0+
-- 03_analysis_queries.sql : business questions answered with SQL
-- Each query is independent; run them one at a time.
-- =============================================================================
USE freezystore;

-- Q1. Headline KPIs for the whole trading period ---------------------------------
SELECT
    COUNT(DISTINCT s.sale_id)                                       AS orders,
    SUM(si.quantity)                                                AS units_sold,
    SUM(si.quantity * si.unit_price)                                AS revenue,
    ROUND(SUM(si.quantity * si.unit_price) / COUNT(DISTINCT s.sale_id), 2) AS avg_order_value,
    COUNT(DISTINCT s.customer_id)                                   AS buying_customers
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id;

-- Q2. Monthly revenue with month-on-month growth and year-to-date total ----------
SELECT
    sales_month,
    revenue,
    ROUND(100 * (revenue - LAG(revenue) OVER (ORDER BY sales_month))
              / LAG(revenue) OVER (ORDER BY sales_month), 1)       AS mom_growth_pct,
    SUM(revenue) OVER (PARTITION BY LEFT(sales_month, 4)
                       ORDER BY sales_month)                       AS ytd_revenue
FROM v_monthly_sales
ORDER BY sales_month;

-- Q3. Year-on-year comparison by quarter ----------------------------------------
SELECT
    QUARTER(s.sale_datetime)                                                    AS qtr,
    SUM(CASE WHEN YEAR(s.sale_datetime) = 2023 THEN si.quantity * si.unit_price END) AS revenue_2023,
    SUM(CASE WHEN YEAR(s.sale_datetime) = 2024 THEN si.quantity * si.unit_price END) AS revenue_2024,
    ROUND(100 * (SUM(CASE WHEN YEAR(s.sale_datetime) = 2024 THEN si.quantity * si.unit_price END)
               / SUM(CASE WHEN YEAR(s.sale_datetime) = 2023 THEN si.quantity * si.unit_price END) - 1), 1) AS yoy_growth_pct
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY QUARTER(s.sale_datetime)
ORDER BY qtr;

-- Q4. Top 5 titles by revenue and their share of total revenue -------------------
SELECT
    title,
    author,
    units_sold,
    revenue,
    ROUND(100 * revenue / SUM(revenue) OVER (), 1)                  AS revenue_share_pct
FROM v_book_sales
ORDER BY revenue DESC
LIMIT 5;

-- Q5. Revenue by genre -------------------------------------------------------------
SELECT
    genre,
    SUM(units_sold)                                                 AS units_sold,
    SUM(revenue)                                                    AS revenue,
    ROUND(100 * SUM(revenue) / SUM(SUM(revenue)) OVER (), 1)        AS revenue_share_pct
FROM v_book_sales
GROUP BY genre
ORDER BY revenue DESC;

-- Q6. Gross margin per title (price charged vs weighted-average supply cost) -------
WITH avg_cost AS (
    SELECT book_id,
           SUM(quantity * unit_cost) / SUM(quantity)                AS wac
    FROM supplies
    GROUP BY book_id
)
SELECT
    bs.title,
    bs.units_sold,
    bs.revenue,
    ROUND(bs.units_sold * ac.wac, 2)                                AS est_cost_of_sales,
    ROUND(bs.revenue - bs.units_sold * ac.wac, 2)                   AS est_gross_profit,
    ROUND(100 * (1 - bs.units_sold * ac.wac / NULLIF(bs.revenue, 0)), 1) AS est_margin_pct
FROM v_book_sales bs
JOIN avg_cost ac ON ac.book_id = bs.book_id
ORDER BY est_gross_profit DESC;

-- Q7. Customer segments (recency / frequency / monetary) ---------------------------
WITH rfm AS (
    SELECT
        customer_id,
        customer_name,
        orders,
        lifetime_value,
        DATEDIFF((SELECT MAX(sale_datetime) FROM sales), last_purchase) AS days_since_last,
        NTILE(4) OVER (ORDER BY lifetime_value DESC)                    AS value_quartile
    FROM v_customer_summary
    WHERE orders > 0
)
SELECT
    customer_name,
    orders,
    lifetime_value,
    days_since_last,
    CASE
        WHEN value_quartile = 1 AND days_since_last <= 60 THEN 'Champion'
        WHEN value_quartile <= 2                          THEN 'Loyal'
        WHEN days_since_last > 120                        THEN 'At risk'
        ELSE 'Regular'
    END                                                             AS segment
FROM rfm
ORDER BY lifetime_value DESC;

-- Q8. Repeat-purchase rate -----------------------------------------------------------
SELECT
    COUNT(*)                                                        AS buying_customers,
    SUM(orders > 1)                                                 AS repeat_customers,
    ROUND(100 * SUM(orders > 1) / COUNT(*), 1)                      AS repeat_rate_pct
FROM v_customer_summary
WHERE orders > 0;

-- Q9. Employee sales league table ------------------------------------------------------
SELECT
    employee_name,
    job_title,
    orders_handled,
    revenue_handled,
    RANK() OVER (ORDER BY revenue_handled DESC)                     AS sales_rank,
    ROUND(100 * revenue_handled / SUM(revenue_handled) OVER (), 1)  AS share_pct
FROM v_employee_performance
WHERE orders_handled > 0
ORDER BY sales_rank;

-- Q10. Days of stock cover, based on the last 90 days of sales ----------------------
WITH recent AS (
    SELECT si.book_id, SUM(si.quantity) / 90 AS avg_daily_units
    FROM sale_items si
    JOIN sales s ON s.sale_id = si.sale_id
    WHERE s.sale_datetime >= (SELECT MAX(sale_datetime) FROM sales) - INTERVAL 90 DAY
    GROUP BY si.book_id
)
SELECT
    b.title,
    b.stock_qty,
    ROUND(r.avg_daily_units, 2)                                     AS avg_daily_units,
    CASE WHEN r.avg_daily_units > 0
         THEN ROUND(b.stock_qty / r.avg_daily_units) END            AS days_of_cover
FROM books b
LEFT JOIN recent r ON r.book_id = b.book_id
ORDER BY days_of_cover IS NULL, days_of_cover;

-- Q11. Busiest trading days of the week ---------------------------------------------
SELECT
    DAYNAME(s.sale_datetime)                                        AS weekday,
    COUNT(DISTINCT s.sale_id)                                       AS orders,
    SUM(si.quantity * si.unit_price)                                AS revenue
FROM sales s
JOIN sale_items si ON si.sale_id = s.sale_id
GROUP BY DAYOFWEEK(s.sale_datetime), DAYNAME(s.sale_datetime)
ORDER BY DAYOFWEEK(s.sale_datetime);

-- Q12. Titles most often bought together (market-basket pairs) ---------------------
SELECT
    b1.title                                                        AS title_a,
    b2.title                                                        AS title_b,
    COUNT(*)                                                        AS orders_together
FROM sale_items x
JOIN sale_items y ON y.sale_id = x.sale_id AND y.book_id > x.book_id
JOIN books b1     ON b1.book_id = x.book_id
JOIN books b2     ON b2.book_id = y.book_id
GROUP BY b1.title, b2.title
ORDER BY orders_together DESC
LIMIT 10;
