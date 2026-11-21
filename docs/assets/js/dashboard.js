// Dashboard: KPIs, trend, genre mix, top titles, weekdays, payments, stock, staff.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, charts = {};
  var state = { period: "all", genre: "", measure: "revenue" };
  var PALETTE = ["#4FB3DE", "#2F3437", "#9AA3A9", "#1F6A8C", "#BFE6F5", "#6B7378", "#A9DDF2", "#454B50"];
  var GREEN = "#1F6A8C", GREEN_MID = "#1F6A8C", BAR = "#B4BBBF", AMBER = "#2F3437";

  Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
  Chart.defaults.font.size = window.innerWidth < 600 ? 12 : 14;
  Chart.defaults.color = "#596065";
  Chart.defaults.borderColor = "#E6E4DD";
  Chart.defaults.plugins.tooltip.backgroundColor = "#2F3437";
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 4;
  Chart.defaults.animation.duration = 900;

  // ---------------------------------------------------------------- filters → SQL
  function where(alias) {
    alias = alias || "s";
    var w = [], p = [];
    if (state.period !== "all") { w.push("strftime('%Y', " + alias + ".sale_datetime) = ?"); p.push(state.period); }
    if (state.genre) { w.push("b.genre = ?"); p.push(state.genre); }
    return { sql: w.length ? " AND " + w.join(" AND ") : "", params: p };
  }
  var BASE = " FROM sales s JOIN sale_items si ON si.sale_id = s.sale_id JOIN books b ON b.book_id = si.book_id WHERE 1=1";

  function kpiFor(period) {
    var save = state.period; state.period = period;
    var f = where();
    var r = DB.one("SELECT COUNT(DISTINCT s.sale_id) AS orders, COALESCE(SUM(si.quantity),0) AS units, COALESCE(SUM(si.quantity*si.unit_price),0) AS revenue, COUNT(DISTINCT s.customer_id) AS customers" + BASE + f.sql, f.params);
    var rep = DB.one("SELECT COUNT(*) AS buyers, SUM(n > 1) AS repeaters FROM (SELECT s.customer_id, COUNT(DISTINCT s.sale_id) AS n" + BASE + f.sql + " GROUP BY s.customer_id)", f.params);
    state.period = save;
    r.aov = r.orders ? r.revenue / r.orders : 0;
    r.repeat = rep.buyers ? rep.repeaters / rep.buyers : 0;
    return r;
  }

  // ---------------------------------------------------------------- render
  function renderFilters() {
    var years = DB.rows("SELECT DISTINCT strftime('%Y', sale_datetime) AS y FROM sales ORDER BY y").map(function (r) { return r.y; });
    $("#period").innerHTML = ['<button type="button" data-p="all">All time</button>'].concat(years.map(function (y) { return '<button type="button" data-p="' + y + '">' + y + "</button>"; })).join("");
    $$("#period button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.p === state.period)); });
    var genres = DB.rows("SELECT DISTINCT genre FROM books ORDER BY genre").map(function (r) { return r.genre; });
    $("#genre").innerHTML = '<option value="">All genres</option>' + genres.map(function (g) { return '<option' + (g === state.genre ? " selected" : "") + ">" + esc(g) + "</option>"; }).join("");
    var range = DB.one("SELECT MIN(sale_datetime) AS a, MAX(sale_datetime) AS b FROM sales");
    $("#period-label").textContent = (state.period === "all" ? "Data from " + fmt.date(range.a) + " to " + fmt.date(range.b) : "Calendar year " + state.period) + (state.genre ? " · " + state.genre : "");
  }

  function renderState() {
    var changes = FS.Log.all().length;
    var html = DB.edited
      ? '<span class="pill-note">' + icon("edit") + "Showing your edited data" + (changes ? " · " + changes + " change" + (changes === 1 ? "" : "s") : "") + '</span><button class="btn btn-sm btn-ghost-light" type="button" id="reset-db">' + icon("refresh") + "Reset to original data</button>"
      : '<span class="pill-note">' + icon("database") + "Original sample data · " + fmt.n(DB.val("SELECT COUNT(*) FROM sales")) + " orders</span>";
    $("#data-state").innerHTML = html;
    var r = $("#reset-db");
    if (r) r.addEventListener("click", function () {
      FS.UI.confirm("Reset to the original data?", "This removes every sale and delivery you added or edited in this browser.", "Reset data", true).then(function (ok) {
        if (ok) { FS.DB.reset(); FS.UI.toast("Data reset to the original sample.", "ok"); }
      });
    });
  }

  function renderKpis() {
    var cur = kpiFor(state.period);
    var prevYear = state.period !== "all" ? String(Number(state.period) - 1) : null;
    var hasPrev = prevYear && DB.val("SELECT COUNT(*) FROM sales WHERE strftime('%Y', sale_datetime) = ?", [prevYear]) > 0;
    var prev = hasPrev ? kpiFor(prevYear) : null;
    var low = DB.val("SELECT COUNT(*) FROM v_inventory_status WHERE stock_status <> 'In stock'");
    var delta = function (k) {
      if (!prev || !prev[k]) return '<span class="delta flat">' + (state.period === "all" ? "two years of trading" : "no earlier year to compare") + "</span>";
      var d = cur[k] / prev[k] - 1, cls = Math.abs(d) < 0.005 ? "flat" : d > 0 ? "up" : "down";
      return '<span class="delta ' + cls + '">' + (d > 0 ? "▲ " : d < 0 ? "▼ " : "") + fmt.pct(Math.abs(d)) + " vs " + prevYear + "</span>";
    };
    var tiles = [
      { k: "revenue", label: "Revenue", ic: "coins", f: fmt.nairaShort, d: delta("revenue") },
      { k: "orders", label: "Orders", ic: "receipt", f: fmt.n, d: delta("orders") },
      { k: "aov", label: "Average order", ic: "cart", f: fmt.naira, d: delta("aov") },
      { k: "units", label: "Books sold", ic: "book", f: fmt.n, d: delta("units") },
      { k: "repeat", label: "Repeat customers", ic: "repeat", f: function (v) { return fmt.pct(v); }, d: '<span class="delta flat">' + fmt.n(cur.customers) + " buying customers</span>" },
      { k: "low", label: "Titles to reorder", ic: "alert", f: fmt.n, d: '<span class="delta ' + (low ? "down" : "up") + '">' + (low ? "click to see the list" : "all titles in stock") + "</span>", v: low }
    ];
    $("#kpis").innerHTML = tiles.map(function (t) {
      return '<button class="kpi hover-lift" type="button" data-k="' + t.k + '"><span class="label">' + icon(t.ic) + t.label + '</span><span class="value">0</span>' + t.d + "</button>";
    }).join("");
    tiles.forEach(function (t) { FS.UI.countUp($('[data-k="' + t.k + '"] .value'), t.v != null ? t.v : cur[t.k], t.f); });
    $$("#kpis .kpi").forEach(function (b) { b.addEventListener("click", function () { kpiDetail(b.dataset.k, cur); }); });
  }

  function chart(id, cfg) { if (charts[id]) charts[id].destroy(); charts[id] = new Chart(document.getElementById(id), cfg); return charts[id]; }

  function renderTrend() {
    var f = where();
    var rows = DB.rows("SELECT strftime('%Y-%m', s.sale_datetime) AS m, COUNT(DISTINCT s.sale_id) AS orders, SUM(si.quantity) AS units, SUM(si.quantity*si.unit_price) AS revenue" + BASE + f.sql + " GROUP BY m ORDER BY m", f.params);
    var labels = { revenue: "Monthly revenue", orders: "Monthly orders", units: "Books sold per month" };
    $("#trend-title").textContent = labels[state.measure];
    var vals = rows.map(function (r) { return r[state.measure]; });
    var max = Math.max.apply(null, vals.concat([0]));
    var best = rows[vals.indexOf(max)];
    $("#trend-note").textContent = rows.length ? "Peak month: " + fmt.month(best.m) + " (" + (state.measure === "revenue" ? fmt.naira(max) : fmt.n(max)) + "). Hover a month for its figures." : "No sales match these filters.";
    var ctx = document.getElementById("trend").getContext("2d");
    var grad = ctx.createLinearGradient(0, 0, 0, 360); grad.addColorStop(0, "rgba(31, 106, 140,0.28)"); grad.addColorStop(1, "rgba(31, 106, 140,0)");
    chart("trend", {
      type: "line",
      data: { labels: rows.map(function (r) { return fmt.month(r.m); }), datasets: [{ label: labels[state.measure], data: vals, borderColor: GREEN_MID, backgroundColor: grad, fill: true, tension: 0.3, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 6, pointHoverBackgroundColor: AMBER, pointHoverBorderColor: "#fff", pointHoverBorderWidth: 2 }] },
      options: {
        maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { var r = rows[c.dataIndex]; return [" Revenue: " + fmt.naira(r.revenue), " Orders: " + fmt.n(r.orders), " Books sold: " + fmt.n(r.units)]; } } } },
        scales: { y: { beginAtZero: true, ticks: { callback: function (v) { return state.measure === "revenue" ? fmt.nairaShort(v) : v; } } }, x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } } }
      }
    });
  }

  function renderGenres() {
    var save = state.genre; state.genre = "";
    var f = where(); state.genre = save;
    var rows = DB.rows("SELECT b.genre AS g, SUM(si.quantity*si.unit_price) AS revenue" + BASE + f.sql + " GROUP BY b.genre ORDER BY revenue DESC", f.params);
    var total = rows.reduce(function (a, r) { return a + r.revenue; }, 0);
    var c = chart("genres", {
      type: "doughnut",
      data: { labels: rows.map(function (r) { return r.g; }), datasets: [{ data: rows.map(function (r) { return r.revenue; }), backgroundColor: rows.map(function (r, i) { return PALETTE[i % PALETTE.length]; }), borderColor: "#FFFFFF", borderWidth: 2, hoverOffset: 10,
        offset: rows.map(function (r) { return r.g === state.genre ? 14 : 0; }) }] },
      options: {
        maintainAspectRatio: false, cutout: "62%",
        plugins: { legend: { position: "right", labels: { boxWidth: 12, boxHeight: 12, padding: 10 } }, tooltip: { callbacks: { label: function (x) { return " " + x.label + ": " + fmt.naira(x.parsed) + " (" + fmt.pct(x.parsed / total) + ")"; } } } },
        onClick: function (e, els) { if (!els.length) return; var g = rows[els[0].index].g; state.genre = state.genre === g ? "" : g; FS.UI.toast(state.genre ? "Showing " + g + " only. Click it again to clear." : "Showing all genres.", "info"); renderAll(); },
        onHover: function (e, els) { e.native.target.style.cursor = els.length ? "pointer" : "default"; }
      }
    });
    return c;
  }

  function renderTitles() {
    var f = where();
    var rows = DB.rows("SELECT b.book_id AS id, b.title AS t, SUM(si.quantity) AS units, SUM(si.quantity*si.unit_price) AS revenue" + BASE + f.sql + " GROUP BY b.book_id ORDER BY revenue DESC LIMIT 10", f.params);
    chart("titles", {
      type: "bar",
      data: { labels: rows.map(function (r) { return r.t.length > 26 ? r.t.slice(0, 24) + "…" : r.t; }), datasets: [{ data: rows.map(function (r) { return r.revenue; }), backgroundColor: rows.map(function (r, i) { return i < 3 ? GREEN : BAR; }), hoverBackgroundColor: AMBER, borderRadius: 3, barThickness: 16 }] },
      options: {
        indexAxis: "y", maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: function (x) { return rows[x[0].dataIndex].t; }, label: function (x) { var r = rows[x.dataIndex]; return [" Revenue: " + fmt.naira(r.revenue), " Copies sold: " + fmt.n(r.units)]; } } } },
        scales: { x: { beginAtZero: true, ticks: { callback: function (v) { return fmt.nairaShort(v); } } }, y: { grid: { display: false } } },
        onClick: function (e, els) { if (els.length) bookDetail(rows[els[0].index].id); },
        onHover: function (e, els) { e.native.target.style.cursor = els.length ? "pointer" : "default"; }
      }
    });
  }

  function renderWeekdays() {
    var f = where();
    var rows = DB.rows("SELECT CAST(strftime('%w', s.sale_datetime) AS INTEGER) AS d, COUNT(DISTINCT s.sale_id) AS orders" + BASE + f.sql + " GROUP BY d", f.params);
    var names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], vals = [0, 0, 0, 0, 0, 0, 0];
    rows.forEach(function (r) { vals[r.d] = r.orders; });
    var order = [1, 2, 3, 4, 5, 6, 0], max = Math.max.apply(null, vals);
    chart("weekdays", {
      type: "bar",
      data: { labels: order.map(function (i) { return names[i]; }), datasets: [{ data: order.map(function (i) { return vals[i]; }), backgroundColor: order.map(function (i) { return vals[i] === max && max > 0 ? AMBER : GREEN_MID; }), borderRadius: 3, maxBarThickness: 38 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (x) { return " " + fmt.n(x.parsed.y) + " orders"; } } } }, scales: { y: { beginAtZero: true }, x: { grid: { display: false } } } }
    });
  }

  function barList(host, rows, label, value, fmtv) {
    var max = Math.max.apply(null, rows.map(value).concat([1]));
    host.innerHTML = rows.length ? rows.map(function (r) {
      return '<div><div style="display:flex;justify-content:space-between;gap:10px;font-size:14px"><span>' + label(r) + '</span><strong class="num">' + fmtv(r) + '</strong></div>' +
        '<div class="stockbar" style="width:100%;height:9px;margin:6px 0 0"><i style="width:0%" data-w="' + (100 * value(r) / max) + '"></i></div></div>';
    }).join("") : '<p class="muted small">No sales match these filters.</p>';
    requestAnimationFrame(function () { $$("[data-w]", host).forEach(function (i) { i.style.width = i.dataset.w + "%"; }); });
  }

  function renderPayments() {
    var f = where();
    var rows = DB.rows("SELECT s.payment_method AS m, COUNT(DISTINCT s.sale_id) AS orders, SUM(si.quantity*si.unit_price) AS revenue" + BASE + f.sql + " GROUP BY s.payment_method ORDER BY orders DESC", f.params);
    var total = rows.reduce(function (a, r) { return a + r.orders; }, 0) || 1;
    barList($("#payments"), rows, function (r) { return esc(r.m); }, function (r) { return r.orders; }, function (r) { return fmt.pct(r.orders / total, 0) + " · " + fmt.nairaShort(r.revenue); });
  }

  function renderStaff() {
    var f = where();
    var rows = DB.rows("SELECT e.first_name || ' ' || e.last_name AS name, e.job_title AS job, COUNT(DISTINCT s.sale_id) AS orders, SUM(si.quantity*si.unit_price) AS revenue" + BASE.replace("JOIN books b", "JOIN employees e ON e.employee_id = s.employee_id JOIN books b") + f.sql + " GROUP BY e.employee_id ORDER BY revenue DESC", f.params);
    barList($("#staff"), rows, function (r, i) { return "<strong>" + esc(r.name) + '</strong> <span class="muted small">· ' + esc(r.job) + "</span>"; }, function (r) { return r.revenue; }, function (r) { return fmt.nairaShort(r.revenue) + " · " + fmt.n(r.orders) + " orders"; });
  }

  function renderStock() {
    var rows = DB.rows(
      "WITH recent AS (SELECT si.book_id, SUM(si.quantity) / 90.0 AS daily FROM sale_items si JOIN sales s ON s.sale_id = si.sale_id " +
      "WHERE s.sale_datetime >= datetime((SELECT MAX(sale_datetime) FROM sales), '-90 days') GROUP BY si.book_id) " +
      "SELECT v.book_id, v.title, v.author, v.genre, v.stock_qty, v.reorder_level, v.stock_status, r.daily FROM v_inventory_status v LEFT JOIN recent r ON r.book_id = v.book_id " +
      (state.genre ? "WHERE v.genre = ? " : "") + "ORDER BY CASE v.stock_status WHEN 'Out of stock' THEN 0 WHEN 'Low stock' THEN 1 ELSE 2 END, v.stock_qty", state.genre ? [state.genre] : undefined);
    var max = Math.max.apply(null, rows.map(function (r) { return r.stock_qty; }).concat([1]));
    $("#stock").innerHTML = '<thead><tr><th scope="col">Title</th><th scope="col">Genre</th><th scope="col">Stock</th><th scope="col" class="num">Reorder at</th><th scope="col" class="num">Days of cover</th><th scope="col">Status</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var cls = r.stock_status === "In stock" ? "good" : r.stock_status === "Low stock" ? "warn" : "bad";
        var cover = r.daily ? Math.round(r.stock_qty / r.daily) : null;
        return '<tr class="clickable" data-book="' + r.book_id + '"><td><strong>' + esc(r.title) + '</strong><div class="small muted">' + esc(r.author) + "</div></td><td>" + esc(r.genre) + '</td><td><span class="stockbar"><i style="width:' + (100 * r.stock_qty / max) + '%;background:' + (cls === "good" ? "#1F6A8C" : cls === "warn" ? "#2F3437" : "#A23825") + '"></i></span><span class="num">' + r.stock_qty + '</span></td><td class="num">' + r.reorder_level + '</td><td class="num">' + (cover == null ? "–" : cover + " days") + '</td><td><span class="pill ' + cls + '">' + esc(r.stock_status) + "</span></td></tr>";
      }).join("") + "</tbody>";
    $$("#stock tr[data-book]").forEach(function (tr) { tr.addEventListener("click", function () { bookDetail(Number(tr.dataset.book)); }); });
  }

  function renderLatest() {
    var rows = DB.rows("SELECT s.sale_id, s.sale_datetime, c.first_name || ' ' || c.last_name AS customer, SUM(si.quantity) AS units, SUM(si.quantity*si.unit_price) AS total FROM sales s JOIN customers c ON c.customer_id = s.customer_id JOIN sale_items si ON si.sale_id = s.sale_id GROUP BY s.sale_id ORDER BY s.sale_datetime DESC, s.sale_id DESC LIMIT 7");
    $("#latest").innerHTML = rows.map(function (r) {
      return '<div class="log-item">' + icon("receipt") + "<div><strong>#" + r.sale_id + " · " + fmt.naira(r.total) + '</strong><div class="small muted">' + esc(r.customer) + " · " + r.units + " book" + (r.units === 1 ? "" : "s") + "</div></div><time>" + fmt.date(r.sale_datetime) + "</time></div>";
    }).join("");
  }

  // ---------------------------------------------------------------- pop-ups
  function bookDetail(id) {
    var b = DB.one("SELECT b.*, a.full_name AS author, p.publisher_name AS publisher FROM books b JOIN authors a ON a.author_id = b.author_id JOIN publishers p ON p.publisher_id = b.publisher_id WHERE b.book_id = ?", [id]);
    var sold = DB.one("SELECT COALESCE(SUM(quantity),0) AS units, COALESCE(SUM(quantity*unit_price),0) AS revenue, COUNT(DISTINCT sale_id) AS orders FROM sale_items WHERE book_id = ?", [id]);
    var last = DB.one("SELECT sp.supply_date, sp.quantity, sp.unit_cost, su.supplier_name FROM supplies sp JOIN suppliers su ON su.supplier_id = sp.supplier_id WHERE sp.book_id = ? ORDER BY sp.supply_date DESC, sp.supply_id DESC LIMIT 1", [id]);
    var monthly = DB.rows("SELECT strftime('%Y-%m', s.sale_datetime) AS m, SUM(si.quantity) AS u FROM sale_items si JOIN sales s ON s.sale_id = si.sale_id WHERE si.book_id = ? GROUP BY m ORDER BY m", [id]);
    var status = b.stock_qty === 0 ? '<span class="pill bad">Out of stock</span>' : b.stock_qty <= b.reorder_level ? '<span class="pill warn">Low stock</span>' : '<span class="pill good">In stock</span>';
    var m = FS.UI.modal({
      wide: true, title: b.title, subtitle: esc(b.author) + " · " + esc(b.genre) + " · " + b.publication_year + " · " + esc(b.publisher),
      body:
        '<div class="kpis">' +
          '<div class="kpi"><span class="label">Price</span><span class="value">' + fmt.naira(b.price) + "</span></div>" +
          '<div class="kpi"><span class="label">In stock</span><span class="value">' + b.stock_qty + "</span>" + status + "</div>" +
          '<div class="kpi"><span class="label">Copies sold</span><span class="value">' + fmt.n(sold.units) + '</span><span class="hint">' + fmt.n(sold.orders) + " orders</span></div>" +
          '<div class="kpi"><span class="label">Revenue</span><span class="value">' + fmt.nairaShort(sold.revenue) + "</span></div>" +
        "</div>" +
        '<div class="chart-box short"><canvas id="book-chart" role="img" aria-label="Copies sold per month"></canvas></div>' +
        '<p class="small muted">' + (last ? "Last delivery: " + last.quantity + " copies from " + esc(last.supplier_name) + " on " + fmt.date(last.supply_date) + " at " + fmt.naira(last.unit_cost) + " each." : "No deliveries recorded for this title yet.") + " ISBN " + esc(b.isbn) + ".</p>",
      foot: '<button class="btn" type="button" data-x>Close</button><a class="btn btn-primary" href="records.html">Record a sale or delivery</a>'
    });
    m.$("[data-x]").addEventListener("click", m.close);
    new Chart(m.$("#book-chart"), { type: "bar", data: { labels: monthly.map(function (r) { return fmt.month(r.m); }), datasets: [{ data: monthly.map(function (r) { return r.u; }), backgroundColor: GREEN_MID, borderRadius: 3 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (x) { return " " + x.parsed.y + " copies"; } } } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } } } } });
  }

  function kpiDetail(k, cur) {
    if (k === "low") {
      var rows = DB.rows("SELECT * FROM v_reorder_list ORDER BY stock_qty");
      var m = FS.UI.modal({
        wide: true, title: "Titles to reorder", subtitle: "Titles at or below their reorder level, with a suggested order and the last supplier used.",
        body: rows.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Title</th><th class="num">In stock</th><th class="num">Reorder at</th><th class="num">Suggested order</th><th>Last supplier</th><th class="num">Last cost</th></tr></thead><tbody>' +
          rows.map(function (r) { return "<tr><td>" + esc(r.title) + '</td><td class="num">' + r.stock_qty + '</td><td class="num">' + r.reorder_level + '</td><td class="num"><strong>' + r.suggested_order_qty + "</strong></td><td>" + esc(r.last_supplier || "–") + '</td><td class="num">' + (r.last_unit_cost ? fmt.naira(r.last_unit_cost) : "–") + "</td></tr>"; }).join("") + "</tbody></table></div>"
          : '<div class="success-burst">' + icon("check") + '</div><p style="text-align:center">Every title is above its reorder level.</p>',
        foot: '<button class="btn" type="button" data-x>Close</button><a class="btn btn-primary" href="records.html#deliveries">Record a delivery</a>'
      });
      m.$("[data-x]").addEventListener("click", m.close);
      return;
    }
    var f = where();
    var best = DB.rows("SELECT c.first_name || ' ' || c.last_name AS name, COUNT(DISTINCT s.sale_id) AS orders, SUM(si.quantity*si.unit_price) AS revenue" + BASE.replace("JOIN books b", "JOIN customers c ON c.customer_id = s.customer_id JOIN books b") + f.sql + " GROUP BY s.customer_id ORDER BY revenue DESC LIMIT 8", f.params);
    var titles = { revenue: "Revenue", orders: "Orders", aov: "Average order value", units: "Books sold", repeat: "Repeat customers" };
    var m2 = FS.UI.modal({
      wide: true, title: titles[k] + " · " + (state.period === "all" ? "all time" : state.period) + (state.genre ? " · " + state.genre : ""),
      subtitle: fmt.naira(cur.revenue) + " from " + fmt.n(cur.orders) + " orders and " + fmt.n(cur.units) + " books. " + fmt.pct(cur.repeat) + " of " + fmt.n(cur.customers) + " buying customers came back.",
      body: "<h3 style=\"font-size:17px\">Top customers in this period</h3>" + '<div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>Customer</th><th class="num">Orders</th><th class="num">Spent</th></tr></thead><tbody>' +
        best.map(function (r, i) { return "<tr><td>" + (i + 1) + "</td><td>" + esc(r.name) + '</td><td class="num">' + r.orders + '</td><td class="num">' + fmt.naira(r.revenue) + "</td></tr>"; }).join("") + "</tbody></table></div>",
      foot: '<button class="btn" type="button" data-x>Close</button><a class="btn btn-primary" href="lab.html">Explore in the SQL Lab</a>'
    });
    m2.$("[data-x]").addEventListener("click", m2.close);
  }

  // ---------------------------------------------------------------- wiring
  function renderAll() {
    renderFilters(); renderState(); renderKpis(); renderTrend(); renderGenres(); renderTitles(); renderWeekdays(); renderPayments(); renderStaff(); renderStock(); renderLatest();
  }

  FS.boot("dashboard", {
    ready: function () {
      DB = FS.DB;
      $("#period").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) { state.period = b.dataset.p; renderAll(); } });
      $("#genre").addEventListener("change", function (e) { state.genre = e.target.value; renderAll(); });
      $("#measure").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        state.measure = b.dataset.m;
        $$("#measure button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        renderTrend();
      });
      document.addEventListener("fs:data", renderAll);
      renderAll();
    }
  });
})();
