// SQL Lab: preset business questions plus a free SQL editor.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$, esc = FS.esc, fmt = FS.fmt;
  var Q = window.LAB_QUERIES, current = 1, chart = null;
  var WRITE = /^\s*(insert|update|delete|replace|create|drop|alter|pragma|attach|detach|vacuum|reindex|begin|commit)\b/im;

  Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
  Chart.defaults.font.size = window.innerWidth < 600 ? 12 : 14;
  Chart.defaults.color = "#596065";

  function list() {
    var last = "";
    $("#qlist").innerHTML = Q.map(function (q, i) {
      var g = q.group !== last ? q.group : ""; last = q.group;
      return '<button type="button" class="qbtn" role="listitem" data-i="' + i + '" aria-pressed="false">' + (g ? "<small>" + g + "</small>" : "") + esc(q.title) + "</button>";
    }).join("");
  }

  function select(i) {
    current = i;
    $$(".qbtn").forEach(function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.i) === i)); });
    $("#q-title").textContent = Q[i].title;
    $("#q-why").textContent = Q[i].why;
    $("#sql").value = Q[i].sql;
    run();
  }

  function table(res) {
    if (!res.columns.length) { $("#result").innerHTML = '<p class="muted" style="padding:16px">The statement ran and returned no rows.</p>'; return; }
    var numeric = res.columns.map(function (_, i) { return res.values.length && res.values.every(function (r) { return r[i] === null || typeof r[i] === "number"; }); });
    var money = function (c) { return /revenue|value|price|cost|profit|salary|spent/.test(c) && !/pct|rank/.test(c); };
    $("#result").innerHTML = "<table class=\"data\"><thead><tr>" + res.columns.map(function (c, i) { return '<th class="' + (numeric[i] ? "num" : "") + '">' + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      res.values.map(function (r) { return "<tr>" + r.map(function (v, i) { var c = res.columns[i]; return v === null ? '<td class="num muted">–</td>' : typeof v === "number" ? '<td class="num">' + (money(c) ? fmt.naira(v) : Number.isInteger(v) ? fmt.n(v) : v.toLocaleString("en-GB", { maximumFractionDigits: 2 })) + "</td>" : "<td>" + esc(v) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
  }

  function draw(q, res) {
    var card = $("#chart-card");
    if (!q.chart || !res.values.length) { card.hidden = true; return; }
    var xi = res.columns.indexOf(q.chart.x), ys = [].concat(q.chart.y), yi = ys.map(function (y) { return res.columns.indexOf(y); });
    if (xi < 0 || yi.some(function (i) { return i < 0; })) { card.hidden = true; return; }
    card.hidden = false;
    if (chart) chart.destroy();
    var colors = ["#1F6A8C", "#2F3437"];
    var horizontal = q.chart.type === "hbar";
    chart = new Chart($("#chart"), {
      type: q.chart.type === "line" ? "line" : "bar",
      data: { labels: res.values.map(function (r) { return r[xi]; }), datasets: yi.map(function (y, k) { return { label: ys[k].replace(/_/g, " "), data: res.values.map(function (r) { return r[y]; }), backgroundColor: colors[k], borderColor: colors[k], borderRadius: 3, borderWidth: q.chart.type === "line" ? 2.5 : 0, pointRadius: 0, tension: 0.3, maxBarThickness: 34 }; }) },
      options: { indexAxis: horizontal ? "y" : "x", maintainAspectRatio: false, plugins: { legend: { display: ys.length > 1, position: "top", align: "start" } }, scales: { x: { grid: { display: horizontal } }, y: { beginAtZero: true, grid: { display: !horizontal } } } }
    });
  }

  function run() {
    var sql = $("#sql").value.trim(), st = $("#status");
    if (!sql) return;
    if (WRITE.test(sql) && !FS.Access.granted()) {
      st.className = "status err"; st.textContent = "This statement changes data, which needs edit access.";
      FS.UI.toast("Read-only queries are open to everyone. To change data, request edit access.", "info");
      FS.requestAccessModal();
      return;
    }
    var t0 = performance.now();
    try {
      var res = FS.DB.exec(sql);
      var ms = (performance.now() - t0).toFixed(1);
      st.className = "status"; st.textContent = res.values.length + " row" + (res.values.length === 1 ? "" : "s") + " · " + ms + " ms";
      table(res);
      draw(sql === Q[current].sql.trim() ? Q[current] : {}, res);
      if (WRITE.test(sql)) { FS.DB.save(); FS.Log.add("Ran SQL in the lab: " + sql.slice(0, 80) + (sql.length > 80 ? "…" : "")); FS.UI.toast("Change saved. The dashboard now includes it.", "ok"); }
    } catch (e) {
      st.className = "status err"; st.textContent = "SQL error: " + e.message;
      $("#result").innerHTML = ""; $("#chart-card").hidden = true;
    }
  }

  FS.boot("lab", {
    ready: function () {
      list();
      $("#qlist").addEventListener("click", function (e) { var b = e.target.closest(".qbtn"); if (b) select(Number(b.dataset.i)); });
      $("#run").addEventListener("click", run);
      $("#sql").addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); } });
      select(1);
    }
  });
})();
