// Sales & Deliveries: browse for everyone, record/edit for approved visitors.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt, icon = FS.icon;
  var DB, PAGE_SIZE = 15;
  var view = { tab: "sales", sPage: 0, dPage: 0, flash: null };

  function canEdit() { return FS.Access.granted(); }
  function needAccess() {
    FS.UI.toast("Editing needs approval. Send a quick request and you'll get a personal link.", "info");
    FS.requestAccessModal();
  }

  // ---------------------------------------------------------------- access banner
  function renderAccess() {
    var a = FS.Access.current, html;
    if (canEdit()) {
      html = '<div class="locked-note granted-note"><div class="t">' + icon("unlock") + "<div><strong>Editing is unlocked for " + esc(a.name || a.email) + '</strong><div class="small">Access until ' + fmt.date(new Date(a.exp).toISOString()) + ". Changes are saved in this browser and appear on the dashboard immediately.</div></div></div>" +
        '<a class="btn btn-sm btn-outline" href="dashboard.html">' + icon("chart") + "See the dashboard</a></div>";
    } else {
      var pending = FS.store(FS.CONFIG.storage.request);
      html = '<div class="locked-note"><div class="t">' + icon("lock") + "<div><strong>View only.</strong> " +
        (pending ? "Your request from " + fmt.date(new Date(pending.at).toISOString()) + " is waiting for approval. Check your email for the access link." : "To add or edit sales and deliveries, request access. The owner approves requests by email.") +
        '</div></div><div class="btn-row"><button class="btn btn-sm btn-amber" type="button" data-req>' + icon("mail") + (pending ? "Send another request" : "Request edit access") + '</button><button class="btn btn-sm btn-outline" type="button" data-code>' + icon("key") + "I have an access link</button></div></div>";
    }
    $("#access-panel").innerHTML = html;
    var r = $("[data-req]"), c = $("[data-code]");
    if (r) r.addEventListener("click", FS.requestAccessModal);
    if (c) c.addEventListener("click", FS.enterCodeModal);
    $$("#new-sale, #new-delivery").forEach(function (b) { b.title = canEdit() ? "" : "Needs edit access"; });
  }

  // ---------------------------------------------------------------- tabs
  function setTab(t) {
    view.tab = t;
    ["sales", "deliveries", "log"].forEach(function (k) {
      $("#tab-" + k).setAttribute("aria-selected", String(k === t));
      $("#panel-" + k).hidden = k !== t;
    });
    if (t === "log") renderLog();
    try { history.replaceState(null, "", "#" + t); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- sales table
  function salesQuery() {
    var w = [], p = [];
    var q = $("#s-search").value.trim().toLowerCase();
    if (q) {
      var id = q.replace(/^#/, "");
      w.push("(lower(c.first_name || ' ' || c.last_name) LIKE ? OR s.sale_id IN (SELECT si2.sale_id FROM sale_items si2 JOIN books b2 ON b2.book_id = si2.book_id WHERE lower(b2.title) LIKE ?)" + (/^\d+$/.test(id) ? " OR s.sale_id = " + Number(id) : "") + ")");
      p.push("%" + q + "%", "%" + q + "%");
    }
    if ($("#s-pay").value) { w.push("s.payment_method = ?"); p.push($("#s-pay").value); }
    if ($("#s-year").value) { w.push("strftime('%Y', s.sale_datetime) = ?"); p.push($("#s-year").value); }
    return { where: w.length ? "WHERE " + w.join(" AND ") : "", params: p };
  }

  function renderSales() {
    var q = salesQuery();
    var total = DB.val("SELECT COUNT(*) FROM sales s JOIN customers c ON c.customer_id = s.customer_id " + q.where, q.params);
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    view.sPage = Math.min(view.sPage, pages - 1);
    var rows = DB.rows(
      "SELECT s.sale_id, s.sale_datetime, s.payment_method, c.first_name || ' ' || c.last_name AS customer, e.first_name || ' ' || e.last_name AS staff, " +
      "(SELECT COUNT(*) FROM sale_items x WHERE x.sale_id = s.sale_id) AS lines, (SELECT SUM(quantity) FROM sale_items x WHERE x.sale_id = s.sale_id) AS units, " +
      "(SELECT SUM(quantity*unit_price) FROM sale_items x WHERE x.sale_id = s.sale_id) AS total, " +
      "(SELECT b.title FROM sale_items x JOIN books b ON b.book_id = x.book_id WHERE x.sale_id = s.sale_id ORDER BY x.book_id LIMIT 1) AS first_title " +
      "FROM sales s JOIN customers c ON c.customer_id = s.customer_id JOIN employees e ON e.employee_id = s.employee_id " + q.where +
      " ORDER BY s.sale_datetime DESC, s.sale_id DESC LIMIT " + PAGE_SIZE + " OFFSET " + view.sPage * PAGE_SIZE, q.params);
    $("#s-count").textContent = fmt.n(total) + " sale" + (total === 1 ? "" : "s");
    $("#s-table").innerHTML = '<thead><tr><th scope="col">Sale</th><th scope="col">Date</th><th scope="col">Customer</th><th scope="col">Books</th><th scope="col">Served by</th><th scope="col">Payment</th><th scope="col" class="num">Total</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        return '<tr data-id="' + r.sale_id + '"' + (view.flash === "s" + r.sale_id ? ' class="flash"' : "") + "><td class=\"mono\">#" + r.sale_id + "</td><td>" + fmt.date(r.sale_datetime) + "</td><td>" + esc(r.customer) + "</td><td>" + esc(trunc(r.first_title, 30)) + (r.lines > 1 ? ' <span class="pill neutral">+' + (r.lines - 1) + "</span>" : "") + '<div class="small muted">' + r.units + " cop" + (r.units === 1 ? "y" : "ies") + "</div></td><td>" + esc(r.staff) + '</td><td><span class="pill neutral">' + esc(r.payment_method) + '</span></td><td class="num"><strong>' + fmt.naira(r.total) + "</strong></td>" +
          '<td><div class="row-actions"><button class="icon-btn" type="button" data-view aria-label="View sale #' + r.sale_id + '">' + icon("search") + '</button><button class="icon-btn" type="button" data-edit aria-label="Edit sale #' + r.sale_id + '">' + icon(canEdit() ? "edit" : "lock") + '</button><button class="icon-btn danger" type="button" data-del aria-label="Delete sale #' + r.sale_id + '">' + icon("trash") + "</button></div></td></tr>";
      }).join("") : '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">No sales match your search.</td></tr>') + "</tbody>";
    pagerTo($("#s-pager"), view.sPage, pages, total, function (p) { view.sPage = p; renderSales(); });
    view.flash = null;
  }

  function trunc(s, n) { s = s || ""; return s.length > n ? s.slice(0, n - 1) + "…" : s; }

  function pagerTo(host, page, pages, total, go) {
    var from = total ? page * PAGE_SIZE + 1 : 0, to = Math.min(total, (page + 1) * PAGE_SIZE);
    host.innerHTML = "<span>Showing " + fmt.n(from) + "–" + fmt.n(to) + " of " + fmt.n(total) + '</span><div class="btn-row"><button class="btn btn-sm" type="button" data-p="prev"' + (page === 0 ? " disabled" : "") + ">" + icon("arrowL") + 'Previous</button><span class="small" style="align-self:center">Page ' + (page + 1) + " of " + pages + '</span><button class="btn btn-sm" type="button" data-p="next"' + (page >= pages - 1 ? " disabled" : "") + ">Next" + icon("arrowR") + "</button></div>";
    $$("[data-p]", host).forEach(function (b) { b.addEventListener("click", function () { go(page + (b.dataset.p === "next" ? 1 : -1)); }); });
  }

  // ---------------------------------------------------------------- deliveries table
  function renderDeliveries() {
    var w = [], p = [];
    var q = $("#d-search").value.trim().toLowerCase();
    if (q) { w.push("(lower(b.title) LIKE ? OR lower(su.supplier_name) LIKE ?)"); p.push("%" + q + "%", "%" + q + "%"); }
    if ($("#d-supplier").value) { w.push("sp.supplier_id = ?"); p.push(Number($("#d-supplier").value)); }
    var where = w.length ? "WHERE " + w.join(" AND ") : "";
    var from = " FROM supplies sp JOIN books b ON b.book_id = sp.book_id JOIN suppliers su ON su.supplier_id = sp.supplier_id ";
    var total = DB.val("SELECT COUNT(*)" + from + where, p);
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    view.dPage = Math.min(view.dPage, pages - 1);
    var rows = DB.rows("SELECT sp.*, b.title, su.supplier_name" + from + where + " ORDER BY sp.supply_date DESC, sp.supply_id DESC LIMIT " + PAGE_SIZE + " OFFSET " + view.dPage * PAGE_SIZE, p);
    $("#d-count").textContent = fmt.n(total) + " deliver" + (total === 1 ? "y" : "ies");
    $("#d-table").innerHTML = '<thead><tr><th scope="col">Delivery</th><th scope="col">Date</th><th scope="col">Book</th><th scope="col">Supplier</th><th scope="col" class="num">Copies</th><th scope="col" class="num">Unit cost</th><th scope="col" class="num">Total cost</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        return '<tr data-id="' + r.supply_id + '"' + (view.flash === "d" + r.supply_id ? ' class="flash"' : "") + '><td class="mono">#' + r.supply_id + "</td><td>" + fmt.date(r.supply_date) + "</td><td>" + esc(r.title) + "</td><td>" + esc(r.supplier_name) + '</td><td class="num">' + r.quantity + '</td><td class="num">' + fmt.naira(r.unit_cost) + '</td><td class="num"><strong>' + fmt.naira(r.quantity * r.unit_cost) + "</strong></td>" +
          '<td><div class="row-actions"><button class="icon-btn" type="button" data-edit aria-label="Edit delivery #' + r.supply_id + '">' + icon(canEdit() ? "edit" : "lock") + '</button><button class="icon-btn danger" type="button" data-del aria-label="Delete delivery #' + r.supply_id + '">' + icon("trash") + "</button></div></td></tr>";
      }).join("") : '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">No deliveries match your search.</td></tr>') + "</tbody>";
    pagerTo($("#d-pager"), view.dPage, pages, total, function (pg) { view.dPage = pg; renderDeliveries(); });
    view.flash = null;
  }

  // ---------------------------------------------------------------- change log
  function renderLog() {
    var list = FS.Log.all();
    $("#log").innerHTML = list.length ? list.map(function (l) {
      return '<div class="log-item">' + icon("edit") + "<div>" + esc(l.text) + (l.by ? '<div class="small muted">by ' + esc(l.by) + "</div>" : "") + "</div><time>" + new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</time></div>";
    }).join("") : '<p class="muted">No changes yet. ' + (canEdit() ? "Record a sale or delivery to see it here." : "Once your access is approved, your edits will be listed here.") + "</p>";
  }

  // ---------------------------------------------------------------- options for selects
  function options(rows, val, label, selected) {
    return rows.map(function (r) { return '<option value="' + r[val] + '"' + (String(r[val]) === String(selected) ? " selected" : "") + ">" + esc(label(r)) + "</option>"; }).join("");
  }
  function lastTradingDay() { return (DB.val("SELECT MAX(sale_datetime) FROM sales") || "2024-12-31 10:00:00").slice(0, 10); }

  // ---------------------------------------------------------------- sale form (new + edit)
  function saleForm(saleId) {
    if (!canEdit()) return needAccess();
    var sale = saleId ? DB.one("SELECT * FROM sales WHERE sale_id = ?", [saleId]) : null;
    var lines = saleId ? DB.rows("SELECT book_id, quantity, unit_price FROM sale_items WHERE sale_id = ?", [saleId]) : [{ book_id: "", quantity: 1 }];
    var oldQty = {}; lines.forEach(function (l) { oldQty[l.book_id] = l.quantity; });
    var oldPrice = {}; lines.forEach(function (l) { oldPrice[l.book_id] = l.unit_price; });
    var books = DB.rows("SELECT book_id, title, price, stock_qty FROM books ORDER BY title");
    var bookById = {}; books.forEach(function (b) { bookById[b.book_id] = b; });
    var customers = DB.rows("SELECT customer_id, first_name || ' ' || last_name AS name FROM customers ORDER BY first_name");
    var staff = DB.rows("SELECT employee_id, first_name || ' ' || last_name || ' · ' || job_title AS name FROM employees ORDER BY first_name");
    // New sales default to just after the latest sale, so they appear at the top of the list.
    var latest = DB.val("SELECT MAX(sale_datetime) FROM sales") || "2024-12-31 18:00:00";
    var nextMin = Math.min(23 * 60 + 59, Number(latest.slice(11, 13)) * 60 + Number(latest.slice(14, 16)) + 5);
    var date = sale ? sale.sale_datetime.slice(0, 10) : latest.slice(0, 10);
    var time = sale ? sale.sale_datetime.slice(11, 16) : String(Math.floor(nextMin / 60)).padStart(2, "0") + ":" + String(nextMin % 60).padStart(2, "0");

    var lineHtml = function (l, i) {
      return '<div class="line-item" data-line="' + i + '"><div class="field"><label for="ln-b' + i + '">Book</label><select class="select" id="ln-b' + i + '" data-book><option value="">Choose a book…</option>' +
        books.map(function (b) { var avail = b.stock_qty + (oldQty[b.book_id] || 0); return '<option value="' + b.book_id + '"' + (String(b.book_id) === String(l.book_id) ? " selected" : "") + (avail === 0 ? " disabled" : "") + ">" + esc(b.title) + " · " + fmt.naira(b.price) + " · " + avail + " available</option>"; }).join("") +
        '</select></div><div class="field"><label for="ln-q' + i + '">Copies</label><input class="input" id="ln-q' + i + '" type="number" min="1" max="99" value="' + (l.quantity || 1) + '" data-qty></div><button class="icon-btn danger" type="button" data-rm aria-label="Remove this book" style="margin-bottom:4px">' + icon("x") + "</button></div>";
    };

    var m = FS.UI.modal({
      wide: true,
      title: saleId ? "Edit sale #" + saleId : "Record a sale",
      subtitle: saleId ? "Change the books, copies or details. Stock from the old lines is returned first, then the new lines are checked against the shelf." : "Add one or more books. The database checks every line against the stock on the shelf.",
      body:
        '<div class="form-grid">' +
          '<div class="field"><label for="sf-date">Date</label><input class="input" type="date" id="sf-date" value="' + date + '"><span class="help">Defaults to the latest trading day.</span></div>' +
          '<div class="field"><label for="sf-time">Time</label><input class="input" type="time" id="sf-time" value="' + time + '"></div>' +
          '<div class="field"><label for="sf-pay">Payment</label><select class="select" id="sf-pay">' + ["Card", "Transfer", "Cash"].map(function (p) { return "<option" + (sale && sale.payment_method === p ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></div>" +
          '<div class="field"><label for="sf-cust">Customer</label><select class="select" id="sf-cust">' + options(customers, "customer_id", function (r) { return r.name; }, sale ? sale.customer_id : customers[0].customer_id) + "</select></div>" +
          '<div class="field" style="grid-column: span 2"><label for="sf-staff">Served by</label><select class="select" id="sf-staff">' + options(staff, "employee_id", function (r) { return r.name; }, sale ? sale.employee_id : 3) + "</select></div>" +
        "</div>" +
        '<h3 style="font-size:16px;margin-top:6px">Books in this sale</h3>' +
        '<div id="lines" style="display:flex;flex-direction:column;gap:10px">' + lines.map(lineHtml).join("") + "</div>" +
        '<button class="btn btn-sm btn-outline" type="button" id="add-line" style="align-self:flex-start">' + icon("plus") + "Add another book</button>" +
        '<div class="basket-total"><span>Total</span><span class="num" id="sf-total">₦0</span></div>' +
        '<p class="status" id="sf-status" aria-live="polite"></p>',
      foot: '<button class="btn" type="button" data-x>Cancel</button><button class="btn btn-primary" type="button" data-save>' + icon("check") + (saleId ? "Save changes" : "Record sale") + "</button>"
    });
    var next = lines.length;
    var total = function () {
      var t = 0;
      $$("[data-line]", m.el).forEach(function (row) {
        var b = bookById[$("[data-book]", row).value]; var q = Number($("[data-qty]", row).value) || 0;
        if (b) t += q * (oldPrice[b.book_id] != null ? oldPrice[b.book_id] : b.price);
      });
      m.$("#sf-total").textContent = fmt.naira(t);
    };
    var wire = function () {
      $$("[data-line]", m.el).forEach(function (row) {
        if (row.dataset.wired) return; row.dataset.wired = "1";
        $("[data-book]", row).addEventListener("change", total);
        $("[data-qty]", row).addEventListener("input", total);
        $("[data-rm]", row).addEventListener("click", function () { if ($$("[data-line]", m.el).length > 1) { row.remove(); total(); } else FS.UI.toast("A sale needs at least one book.", "info"); });
      });
    };
    wire(); total();
    m.$("#add-line").addEventListener("click", function () { m.$("#lines").insertAdjacentHTML("beforeend", lineHtml({ book_id: "", quantity: 1 }, next++)); wire(); });
    m.$("[data-x]").addEventListener("click", m.close);
    m.$("[data-save]").addEventListener("click", function () {
      var st = m.$("#sf-status"); st.className = "status err";
      var items = {};
      var bad = $$("[data-line]", m.el).some(function (row) {
        var id = Number($("[data-book]", row).value), q = Math.floor(Number($("[data-qty]", row).value));
        if (!id) { st.textContent = "Choose a book for every line, or remove the empty line."; return true; }
        if (!(q >= 1)) { st.textContent = "Copies must be 1 or more."; return true; }
        items[id] = (items[id] || 0) + q; return false;
      });
      if (bad) return;
      var d = m.$("#sf-date").value, tm = m.$("#sf-time").value || "12:00";
      if (!d) { st.textContent = "Choose a date for the sale."; return; }
      var when = d + " " + tm + ":00";
      var cust = Number(m.$("#sf-cust").value), emp = Number(m.$("#sf-staff").value), pay = m.$("#sf-pay").value;
      try {
        var id = DB.tx(function () {
          var sid = saleId;
          if (saleId) {
            DB.run("DELETE FROM sale_items WHERE sale_id = ?", [saleId]);
            DB.run("UPDATE sales SET sale_datetime = ?, customer_id = ?, employee_id = ?, payment_method = ? WHERE sale_id = ?", [when, cust, emp, pay, saleId]);
          } else {
            DB.run("INSERT INTO sales (sale_datetime, customer_id, employee_id, payment_method) VALUES (?, ?, ?, ?)", [when, cust, emp, pay]);
            sid = DB.val("SELECT last_insert_rowid()");
          }
          Object.keys(items).forEach(function (bid) {
            var price = oldPrice[bid] != null ? oldPrice[bid] : bookById[bid].price;
            try { DB.run("INSERT INTO sale_items (sale_id, book_id, quantity, unit_price) VALUES (?, ?, ?, ?)", [sid, Number(bid), items[bid], price]); }
            catch (e) { e.book = bookById[bid]; e.want = items[bid]; throw e; }
          });
          return sid;
        });
        var sum = DB.one("SELECT SUM(quantity) AS u, SUM(quantity*unit_price) AS t FROM sale_items WHERE sale_id = ?", [id]);
        FS.Log.add((saleId ? "Edited sale #" : "Recorded sale #") + id + ": " + sum.u + " book" + (sum.u === 1 ? "" : "s") + ", " + fmt.naira(sum.t));
        m.close();
        view.flash = "s" + id; view.sPage = 0; setTab("sales"); renderSales();
        setTimeout(function () { savedModal(saleId ? "Sale updated" : "Sale recorded", "Sale #" + id + " · " + sum.u + " book" + (sum.u === 1 ? "" : "s") + " · " + fmt.naira(sum.t) + ". Stock has been adjusted and the dashboard already includes it."); }, 260);
      } catch (e) {
        st.textContent = /Insufficient stock/.test(e.message) && e.book
          ? "Not enough stock for “" + e.book.title + "”: you asked for " + e.want + " but only " + (e.book.stock_qty + (oldQty[e.book.book_id] || 0)) + " " + ((e.book.stock_qty + (oldQty[e.book.book_id] || 0)) === 1 ? "is" : "are") + " available. Nothing was saved."
          : "The database refused this sale: " + e.message + ". Nothing was saved.";
        m.$(".modal").animate([{ transform: "translateX(0)" }, { transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "translateX(0)" }], { duration: 300 });
      }
    });
  }

  function savedModal(title, msg) {
    var m = FS.UI.modal({ title: title, body: '<div class="success-burst">' + icon("check") + '</div><p style="text-align:center">' + esc(msg) + "</p>", foot: '<button class="btn" type="button" data-x>Keep recording</button><a class="btn btn-primary" href="dashboard.html">' + icon("chart") + "View the dashboard</a>", focus: "[data-x]" });
    m.$("[data-x]").addEventListener("click", m.close);
  }

  function viewSale(id) {
    var s = DB.one("SELECT s.*, c.first_name || ' ' || c.last_name AS customer, c.email, e.first_name || ' ' || e.last_name AS staff FROM sales s JOIN customers c ON c.customer_id = s.customer_id JOIN employees e ON e.employee_id = s.employee_id WHERE s.sale_id = ?", [id]);
    var lines = DB.rows("SELECT b.title, si.quantity, si.unit_price, si.quantity*si.unit_price AS amount FROM sale_items si JOIN books b ON b.book_id = si.book_id WHERE si.sale_id = ?", [id]);
    var total = lines.reduce(function (a, l) { return a + l.amount; }, 0);
    var m = FS.UI.modal({
      title: "Sale #" + id, subtitle: fmt.date(s.sale_datetime) + " at " + s.sale_datetime.slice(11, 16) + " · " + esc(s.payment_method) + " · served by " + esc(s.staff),
      body: "<p><strong>" + esc(s.customer) + '</strong> <span class="muted small">' + esc(s.email) + "</span></p>" +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Book</th><th class="num">Copies</th><th class="num">Price</th><th class="num">Amount</th></tr></thead><tbody>' +
        lines.map(function (l) { return "<tr><td>" + esc(l.title) + '</td><td class="num">' + l.quantity + '</td><td class="num">' + fmt.naira(l.unit_price) + '</td><td class="num">' + fmt.naira(l.amount) + "</td></tr>"; }).join("") +
        '</tbody></table></div><div class="basket-total"><span>Total</span><span class="num">' + fmt.naira(total) + "</span></div>",
      foot: '<button class="btn" type="button" data-x>Close</button><button class="btn btn-primary" type="button" data-e>' + icon(canEdit() ? "edit" : "lock") + "Edit this sale</button>"
    });
    m.$("[data-x]").addEventListener("click", m.close);
    m.$("[data-e]").addEventListener("click", function () { m.close(); setTimeout(function () { saleForm(id); }, 270); });
  }

  function deleteSale(id) {
    if (!canEdit()) return needAccess();
    var t = DB.one("SELECT SUM(quantity) AS u, SUM(quantity*unit_price) AS t FROM sale_items WHERE sale_id = ?", [id]);
    FS.UI.confirm("Delete sale #" + id + "?", "This cancels the sale (" + t.u + " book" + (t.u === 1 ? "" : "s") + ", " + fmt.naira(t.t) + ") and returns the copies to stock.", "Delete sale", true).then(function (ok) {
      if (!ok) return;
      DB.tx(function () { DB.run("DELETE FROM sale_items WHERE sale_id = ?", [id]); DB.run("DELETE FROM sales WHERE sale_id = ?", [id]); });
      FS.Log.add("Deleted sale #" + id + " (" + fmt.naira(t.t) + "); " + t.u + " cop" + (t.u === 1 ? "y" : "ies") + " returned to stock");
      renderSales(); FS.UI.toast("Sale #" + id + " deleted and its copies returned to stock.", "ok");
    });
  }

  // ---------------------------------------------------------------- delivery form (new + edit)
  function deliveryForm(id) {
    if (!canEdit()) return needAccess();
    var d = id ? DB.one("SELECT * FROM supplies WHERE supply_id = ?", [id]) : null;
    var books = DB.rows("SELECT book_id, title, stock_qty, reorder_level FROM books ORDER BY stock_qty <= reorder_level DESC, title");
    var suppliers = DB.rows("SELECT supplier_id, supplier_name FROM suppliers ORDER BY supplier_name");
    var lastCost = function (bid) { return DB.val("SELECT unit_cost FROM supplies WHERE book_id = ? ORDER BY supply_date DESC, supply_id DESC LIMIT 1", [bid]) || Math.round(DB.val("SELECT price FROM books WHERE book_id = ?", [bid]) * 0.6 / 10) * 10; };
    var firstBook = d ? d.book_id : books[0].book_id;
    var m = FS.UI.modal({
      title: id ? "Edit delivery #" + id : "Record a delivery",
      subtitle: id ? "Changing the copies moves stock by the difference. If copies from this delivery have already been sold, the database will refuse to reduce it." : "Book in copies received from a supplier. Stock goes up automatically.",
      body: '<div class="form-grid">' +
        '<div class="field" style="grid-column:1/-1"><label for="df-book">Book</label><select class="select" id="df-book">' + books.map(function (b) { return '<option value="' + b.book_id + '"' + (b.book_id === firstBook ? " selected" : "") + ">" + esc(b.title) + " · " + b.stock_qty + " in stock" + (b.stock_qty <= b.reorder_level ? " · needs reorder" : "") + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="df-sup">Supplier</label><select class="select" id="df-sup">' + options(suppliers, "supplier_id", function (r) { return r.supplier_name; }, d ? d.supplier_id : suppliers[0].supplier_id) + "</select></div>" +
        '<div class="field"><label for="df-date">Date received</label><input class="input" type="date" id="df-date" value="' + (d ? d.supply_date : lastTradingDay()) + '"></div>' +
        '<div class="field"><label for="df-qty">Copies</label><input class="input" type="number" min="1" max="1000" id="df-qty" value="' + (d ? d.quantity : 10) + '"></div>' +
        '<div class="field"><label for="df-cost">Unit cost (₦)</label><input class="input" type="number" min="0" step="10" id="df-cost" value="' + (d ? d.unit_cost : lastCost(firstBook)) + '"><span class="help">Pre-filled from the last delivery.</span></div>' +
        '</div><div class="basket-total"><span>Delivery value</span><span class="num" id="df-total"></span></div><p class="status" id="df-status" aria-live="polite"></p>',
      foot: '<button class="btn" type="button" data-x>Cancel</button><button class="btn btn-primary" type="button" data-save>' + icon("check") + (id ? "Save changes" : "Book in delivery") + "</button>"
    });
    var total = function () { m.$("#df-total").textContent = fmt.naira((Number(m.$("#df-qty").value) || 0) * (Number(m.$("#df-cost").value) || 0)); };
    total();
    ["#df-qty", "#df-cost"].forEach(function (s) { m.$(s).addEventListener("input", total); });
    m.$("#df-book").addEventListener("change", function () { if (!id) { m.$("#df-cost").value = lastCost(Number(m.$("#df-book").value)); total(); } });
    m.$("[data-x]").addEventListener("click", m.close);
    m.$("[data-save]").addEventListener("click", function () {
      var st = m.$("#df-status"); st.className = "status err";
      var bid = Number(m.$("#df-book").value), sup = Number(m.$("#df-sup").value), date = m.$("#df-date").value, qty = Math.floor(Number(m.$("#df-qty").value)), cost = Number(m.$("#df-cost").value);
      if (!date) { st.textContent = "Choose the date the delivery arrived."; return; }
      if (!(qty >= 1)) { st.textContent = "Copies must be 1 or more."; return; }
      if (!(cost >= 0)) { st.textContent = "Unit cost can't be negative."; return; }
      var title = DB.val("SELECT title FROM books WHERE book_id = ?", [bid]);
      var before = DB.val("SELECT stock_qty FROM books WHERE book_id = ?", [bid]);
      try {
        var newId = DB.tx(function () {
          if (id) { DB.run("UPDATE supplies SET supplier_id = ?, book_id = ?, supply_date = ?, quantity = ?, unit_cost = ? WHERE supply_id = ?", [sup, bid, date, qty, cost, id]); return id; }
          DB.run("INSERT INTO supplies (supplier_id, book_id, supply_date, quantity, unit_cost) VALUES (?, ?, ?, ?, ?)", [sup, bid, date, qty, cost]);
          return DB.val("SELECT last_insert_rowid()");
        });
        var after = DB.val("SELECT stock_qty FROM books WHERE book_id = ?", [bid]);
        FS.Log.add((id ? "Edited delivery #" : "Recorded delivery #") + newId + ": " + qty + " × " + title + " (stock " + before + " → " + after + ")");
        m.close();
        view.flash = "d" + newId; view.dPage = 0; setTab("deliveries"); renderDeliveries();
        setTimeout(function () { savedModal(id ? "Delivery updated" : "Delivery booked in", qty + " × " + title + ". Stock went from " + before + " to " + after + ". The dashboard and reorder list are already updated."); }, 260);
      } catch (e) {
        st.textContent = /CHECK constraint/.test(e.message)
          ? "The database refused this change: copies from this delivery have already been sold, so stock would drop below zero. Nothing was saved."
          : "The database refused this delivery: " + e.message + ". Nothing was saved.";
      }
    });
  }

  function deleteDelivery(id) {
    if (!canEdit()) return needAccess();
    var d = DB.one("SELECT sp.*, b.title FROM supplies sp JOIN books b ON b.book_id = sp.book_id WHERE supply_id = ?", [id]);
    FS.UI.confirm("Delete delivery #" + id + "?", "This removes " + d.quantity + " cop" + (d.quantity === 1 ? "y" : "ies") + " of “" + esc(d.title) + "” from stock.", "Delete delivery", true).then(function (ok) {
      if (!ok) return;
      try {
        DB.tx(function () { DB.run("DELETE FROM supplies WHERE supply_id = ?", [id]); });
        FS.Log.add("Deleted delivery #" + id + ": " + d.quantity + " × " + d.title + " removed from stock");
        renderDeliveries(); FS.UI.toast("Delivery #" + id + " deleted.", "ok");
      } catch (e) {
        FS.UI.toast("Can't delete delivery #" + id + ": copies from it have already been sold, so stock would go below zero.", "err");
      }
    });
  }

  // ---------------------------------------------------------------- boot
  FS.boot("records", {
    ready: function () {
      DB = FS.DB;
      var years = DB.rows("SELECT DISTINCT strftime('%Y', sale_datetime) AS y FROM sales ORDER BY y DESC");
      $("#s-year").innerHTML = '<option value="">All years</option>' + years.map(function (r) { return "<option>" + r.y + "</option>"; }).join("");
      $("#d-supplier").innerHTML = '<option value="">All suppliers</option>' + DB.rows("SELECT supplier_id, supplier_name FROM suppliers ORDER BY supplier_name").map(function (r) { return '<option value="' + r.supplier_id + '">' + esc(r.supplier_name) + "</option>"; }).join("");

      var debounce = function (fn) { var t; return function () { clearTimeout(t); t = setTimeout(fn, 180); }; };
      $("#s-search").addEventListener("input", debounce(function () { view.sPage = 0; renderSales(); }));
      $("#s-pay").addEventListener("change", function () { view.sPage = 0; renderSales(); });
      $("#s-year").addEventListener("change", function () { view.sPage = 0; renderSales(); });
      $("#d-search").addEventListener("input", debounce(function () { view.dPage = 0; renderDeliveries(); }));
      $("#d-supplier").addEventListener("change", function () { view.dPage = 0; renderDeliveries(); });

      ["sales", "deliveries", "log"].forEach(function (k) { $("#tab-" + k).addEventListener("click", function () { setTab(k); }); });
      $("#new-sale").addEventListener("click", function () { saleForm(null); });
      $("#new-delivery").addEventListener("click", function () { deliveryForm(null); });
      $("#reset").addEventListener("click", function () {
        FS.UI.confirm("Reset to the original data?", "This removes every sale and delivery you added or edited in this browser, and clears the change log.", "Reset data", true).then(function (ok) { if (ok) { DB.reset(); FS.UI.toast("Data reset to the original sample.", "ok"); } });
      });

      $("#s-table").addEventListener("click", function (e) {
        var tr = e.target.closest("tr[data-id]"); if (!tr) return; var id = Number(tr.dataset.id);
        if (e.target.closest("[data-edit]")) saleForm(id);
        else if (e.target.closest("[data-del]")) deleteSale(id);
        else viewSale(id);
      });
      $("#d-table").addEventListener("click", function (e) {
        var tr = e.target.closest("tr[data-id]"); if (!tr) return; var id = Number(tr.dataset.id);
        if (e.target.closest("[data-del]")) deleteDelivery(id); else deliveryForm(id);
      });

      document.addEventListener("fs:access", function () { renderAccess(); renderSales(); renderDeliveries(); });
      document.addEventListener("fs:data", function () { renderSales(); renderDeliveries(); if (view.tab === "log") renderLog(); });

      renderAccess(); renderSales(); renderDeliveries();
      var h = location.hash.replace("#", "");
      if (h === "deliveries" || h === "log") setTab(h);
    }
  });
})();
