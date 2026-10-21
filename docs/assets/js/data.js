// Dataset: browse tables and export the whole database.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, PAGE = 25;
  var state = { table: "books", sort: null, dir: 1, page: 0, q: "" };

  var TABLES = [
    { name: "books", about: "The catalogue: one row per title with price, stock and reorder level." },
    { name: "authors", about: "Authors of the books." },
    { name: "publishers", about: "Publishers of the books." },
    { name: "customers", about: "Customers who buy from the store (fictional)." },
    { name: "employees", about: "Staff, their roles and who manages whom (fictional)." },
    { name: "suppliers", about: "Distributors the store buys from (fictional)." },
    { name: "supplies", about: "Deliveries: one row per title received from a supplier." },
    { name: "sales", about: "Order headers: when, who bought, who served, how they paid." },
    { name: "sale_items", about: "Order lines: each book in an order, with copies and price charged." }
  ];
  var VIEWS = ["v_inventory_status", "v_reorder_list", "v_book_sales", "v_monthly_sales", "v_customer_summary", "v_employee_performance"];

  var DICT = {
    book_id: "Unique ID of a title (primary key in books).", title: "Book title.", author_id: "Links to authors.author_id.", publisher_id: "Links to publishers.publisher_id.",
    isbn: "13-digit ISBN (sample values with a valid check digit).", publication_year: "Year first published.", genre: "Genre used for reporting.", pages: "Page count.",
    price: "Current list price in naira (₦).", stock_qty: "Copies on the shelf now. Kept up to date by triggers; can never go below zero.", reorder_level: "When stock falls to this level, the title appears on the reorder list.",
    full_name: "Author's full name.", nationality: "Author's nationality.", publisher_name: "Publisher's name.",
    customer_id: "Unique ID of a customer.", first_name: "First name.", last_name: "Last name.", email: "Email address (unique).", phone: "Phone number in +234… format.", address_line: "Street address.", city: "City.", joined_on: "Date the customer was first recorded.",
    employee_id: "Unique ID of a staff member.", job_title: "Role in the store.", monthly_salary: "Monthly salary in naira.", hire_date: "Start date.", manager_id: "The employee_id of this person's manager.", nok_name: "Next of kin.", nok_phone: "Next of kin's phone.",
    supplier_id: "Unique ID of a supplier.", supplier_name: "Supplier's company name.", contact_name: "Main contact.", address: "Supplier address.",
    supply_id: "Unique ID of a delivery.", supply_date: "Date the delivery arrived.", quantity: "Number of copies.", unit_cost: "Cost price per copy in naira.",
    sale_id: "Unique ID of an order.", sale_datetime: "Date and time of the sale.", payment_method: "Card, Transfer or Cash.", unit_price: "Price actually charged per copy (kept even if the list price later changes)."
  };

  function count(t) { return DB.val("SELECT COUNT(*) FROM " + t); }
  function columns(t) { return DB.rows("PRAGMA table_info(" + t + ")").map(function (c) { return c.name; }); }
  function allRows(t) { var r = DB.exec("SELECT * FROM " + t); return { columns: r.columns, values: r.values }; }

  function renderSource() {
    $("#data-source").innerHTML = DB.edited
      ? '<span class="pill-note">' + icon("edit") + "Includes edits made in this browser</span>"
      : '<span class="pill-note">' + icon("database") + "Original sample data · " + fmt.n(TABLES.reduce(function (a, t) { return a + count(t.name); }, 0)) + " rows across 9 tables</span>";
  }

  function renderCards() {
    $("#tables").innerHTML = TABLES.map(function (t) {
      return '<button class="table-card" type="button" data-t="' + t.name + '" aria-pressed="' + (t.name === state.table) + '"><strong>' + t.name + "</strong><span>" + fmt.n(count(t.name)) + " rows</span></button>";
    }).join("") + '<button class="table-card" type="button" data-t="v_inventory_status" aria-pressed="' + (state.table === "v_inventory_status") + '"><strong>v_inventory_status</strong><span>view · stock status</span></button>' +
      '<button class="table-card" type="button" data-t="v_monthly_sales" aria-pressed="' + (state.table === "v_monthly_sales") + '"><strong>v_monthly_sales</strong><span>view · monthly totals</span></button>';
  }

  function renderGrid() {
    var cols = columns(state.table);
    var where = "", params = [];
    if (state.q) { where = " WHERE " + cols.map(function (c) { return "CAST(" + c + " AS TEXT) LIKE ?"; }).join(" OR "); cols.forEach(function () { params.push("%" + state.q + "%"); }); }
    var total = DB.val("SELECT COUNT(*) FROM " + state.table + where, params);
    var pages = Math.max(1, Math.ceil(total / PAGE)); state.page = Math.min(state.page, pages - 1);
    var order = state.sort && cols.indexOf(state.sort) >= 0 ? " ORDER BY " + state.sort + (state.dir < 0 ? " DESC" : " ASC") : "";
    var rows = DB.rows("SELECT * FROM " + state.table + where + order + " LIMIT " + PAGE + " OFFSET " + state.page * PAGE, params);
    var numeric = cols.map(function (c) { return rows.length && rows.every(function (r) { return r[c] === null || typeof r[c] === "number"; }); });
    $("#t-count").textContent = fmt.n(total) + " row" + (total === 1 ? "" : "s");
    $("#grid").innerHTML = "<thead><tr>" + cols.map(function (c, i) {
      var s = state.sort === c ? (state.dir > 0 ? "ascending" : "descending") : "none";
      return '<th scope="col" class="' + (numeric[i] ? "num" : "") + '" aria-sort="' + s + '"><button type="button" data-sort="' + c + '" title="' + esc(DICT[c] || "") + '">' + c + "</button></th>";
    }).join("") + "</tr></thead><tbody>" +
      (rows.length ? rows.map(function (r) { return "<tr>" + cols.map(function (c, i) { var v = r[c]; return '<td class="' + (numeric[i] ? "num" : "") + '">' + (v === null ? '<span class="muted">–</span>' : esc(v)) + "</td>"; }).join("") + "</tr>"; }).join("")
        : '<tr><td colspan="' + cols.length + '" class="muted" style="text-align:center;padding:28px">No rows match your search.</td></tr>') + "</tbody>";
    var from = total ? state.page * PAGE + 1 : 0, to = Math.min(total, (state.page + 1) * PAGE);
    $("#t-pager").innerHTML = "<span>Showing " + fmt.n(from) + "–" + fmt.n(to) + " of " + fmt.n(total) + '</span><div class="btn-row"><button class="btn btn-sm" type="button" data-p="-1"' + (state.page === 0 ? " disabled" : "") + ">" + icon("arrowL") + 'Previous</button><span class="small" style="align-self:center">Page ' + (state.page + 1) + " of " + pages + '</span><button class="btn btn-sm" type="button" data-p="1"' + (state.page >= pages - 1 ? " disabled" : "") + ">Next" + icon("arrowR") + "</button></div>";
  }

  // ---------------------------------------------------------------- export helpers
  function csv(cols, values) {
    var cell = function (v) { if (v === null || v === undefined) return ""; var s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return "﻿" + [cols.map(cell).join(",")].concat(values.map(function (row) { return row.map(cell).join(","); })).join("\r\n");
  }
  function download(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function stamp() { return "freezystore_" + (DB.edited ? "edited_" : "") + new Date().toISOString().slice(0, 10); }
  function dictionaryRows() {
    var out = [["table", "column", "meaning"]];
    TABLES.forEach(function (t) { columns(t.name).forEach(function (c) { out.push([t.name, c, DICT[c] || ""]); }); });
    return out;
  }

  var EXPORTS = {
    xlsx: function () {
      var wb = XLSX.utils.book_new();
      TABLES.map(function (t) { return t.name; }).concat(VIEWS).forEach(function (t) {
        var r = allRows(t);
        var ws = XLSX.utils.aoa_to_sheet([r.columns].concat(r.values));
        ws["!cols"] = r.columns.map(function (c) { return { wch: Math.min(40, Math.max(10, c.length + 2)) }; });
        XLSX.utils.book_append_sheet(wb, ws, t.slice(0, 31));
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dictionaryRows()), "data_dictionary");
      XLSX.writeFile(wb, stamp() + ".xlsx");
      return "Excel workbook with " + (TABLES.length + VIEWS.length + 1) + " sheets";
    },
    zip: function () {
      var zip = new JSZip();
      TABLES.forEach(function (t) { var r = allRows(t.name); zip.file(t.name + ".csv", csv(r.columns, r.values)); });
      VIEWS.forEach(function (v) { var r = allRows(v); zip.file("views/" + v + ".csv", csv(r.columns, r.values)); });
      var d = dictionaryRows(); zip.file("data_dictionary.csv", csv(d[0], d.slice(1)));
      zip.file("README.txt", "FreezyStore bookstore database export\r\nCreated " + new Date().toLocaleString("en-GB") + (DB.edited ? " (includes edits made in the browser)" : " (original sample data)") + "\r\nAll people, prices and transactions are fictional sample data.\r\nSource: https://github.com/Freezyhub/Bookstore-database-using-Sql\r\n");
      return zip.generateAsync({ type: "blob" }).then(function (blob) { download(stamp() + "_csv.zip", blob); return "ZIP with " + (TABLES.length + VIEWS.length + 1) + " CSV files"; });
    },
    json: function () {
      var out = { exported_at: new Date().toISOString(), includes_browser_edits: DB.edited, tables: {} };
      TABLES.forEach(function (t) { out.tables[t.name] = DB.rows("SELECT * FROM " + t.name); });
      download(stamp() + ".json", new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
      return "JSON file with all 9 tables";
    },
    db: function () {
      download(stamp() + ".db", new Blob([DB.db.export()], { type: "application/x-sqlite3" }));
      DB.db.exec("PRAGMA foreign_keys = ON");
      return "SQLite database file. Open it with DB Browser for SQLite or Python's sqlite3";
    }
  };

  function runExport(kind, btn) {
    btn.disabled = true;
    Promise.resolve().then(function () { return EXPORTS[kind](); })
      .then(function (what) { FS.UI.toast("Downloaded: " + what + ".", "ok"); })
      .catch(function (e) { FS.UI.toast("The download could not be created: " + e.message, "err"); })
      .then(function () { btn.disabled = false; });
  }

  function dictionaryModal() {
    var t = TABLES.find(function (x) { return x.name === state.table; });
    var cols = columns(state.table);
    var m = FS.UI.modal({
      wide: true, title: state.table, subtitle: t ? esc(t.about) : "A reporting view built from the tables.",
      body: '<div class="table-wrap"><table class="data"><thead><tr><th>Column</th><th>What it means</th></tr></thead><tbody>' +
        cols.map(function (c) { return '<tr><td class="mono">' + c + '</td><td style="white-space:normal">' + esc(DICT[c] || "Calculated in the view.") + "</td></tr>"; }).join("") + "</tbody></table></div>",
      foot: '<button class="btn btn-primary" type="button" data-x>Got it</button>'
    });
    m.$("[data-x]").addEventListener("click", m.close);
  }

  FS.boot("data", {
    ready: function () {
      DB = FS.DB;
      renderSource(); renderCards(); renderGrid();
      $("#tables").addEventListener("click", function (e) {
        var b = e.target.closest("[data-t]"); if (!b) return;
        state.table = b.dataset.t; state.sort = null; state.page = 0; state.q = ""; $("#t-search").value = "";
        renderCards(); renderGrid();
      });
      $("#grid").addEventListener("click", function (e) {
        var b = e.target.closest("[data-sort]"); if (!b) return;
        if (state.sort === b.dataset.sort) state.dir *= -1; else { state.sort = b.dataset.sort; state.dir = 1; }
        renderGrid();
      });
      $("#t-pager").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (b) { state.page += Number(b.dataset.p); renderGrid(); } });
      var t; $("#t-search").addEventListener("input", function (e) { clearTimeout(t); t = setTimeout(function () { state.q = e.target.value.trim(); state.page = 0; renderGrid(); }, 180); });
      $("#dict-btn").addEventListener("click", dictionaryModal);
      $("#csv-btn").addEventListener("click", function () {
        var r = allRows(state.table);
        download(state.table + ".csv", new Blob([csv(r.columns, r.values)], { type: "text/csv;charset=utf-8" }));
        FS.UI.toast("Downloaded " + state.table + ".csv (" + fmt.n(r.values.length) + " rows).", "ok");
      });
      $$("[data-export]").forEach(function (b) { b.addEventListener("click", function () { runExport(b.dataset.export, b); }); });
      document.addEventListener("fs:data", function () { renderSource(); renderCards(); renderGrid(); });
    }
  });
})();
