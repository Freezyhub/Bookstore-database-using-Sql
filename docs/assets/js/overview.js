// Overview page: live figures, headshot, section-nav highlighting.
(function () {
  "use strict";
  var $ = FS.$, $$ = FS.$$;

  // ---------------------------------------------------------------- headshot
  // Order of preference: a photo the owner set in this browser (from the owner
  // console), then assets/img/headshot.jpg on the site, then the initials.
  function showPhoto(src) {
    var box = $("#headshot");
    var img = new Image();
    img.alt = "Afeez Oluwaseun Akande";
    img.onload = function () { box.innerHTML = ""; box.appendChild(img); };
    img.src = src;
  }
  var local = FS.store(FS.CONFIG.storage.headshot);
  showPhoto(local || "assets/img/headshot.jpg");

  // The camera button appears only in the owner's browser (after the owner
  // console has been opened with the private key).
  if (FS.store("fs-owner-v1")) {
    var btn = $("#edit-photo"), input = $("#photo-input");
    btn.hidden = false;
    btn.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      resizeImage(file, 600, function (dataUrl) {
        FS.store(FS.CONFIG.storage.headshot, dataUrl);
        showPhoto(dataUrl);
        var m = FS.UI.modal({
          title: "Photo updated in this browser",
          body: '<div style="display:flex;gap:16px;align-items:center"><img src="' + dataUrl + '" alt="" style="width:96px;height:96px;border-radius:50%;object-fit:cover"><p>To show it to every visitor, download it and save it in the project as <code>docs/assets/img/headshot.jpg</code>, then publish.</p></div>',
          foot: '<button class="btn" type="button" data-x>Close</button><a class="btn btn-primary" href="' + dataUrl + '" download="headshot.jpg">' + FS.icon("download") + "Download headshot.jpg</a>"
        });
        m.$("[data-x]").addEventListener("click", m.close);
      });
    });
  }

  function resizeImage(file, size, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(img.width, img.height);
        var c = document.createElement("canvas"); c.width = size; c.height = size;
        c.getContext("2d").drawImage(img, (img.width - s) / 2, Math.max(0, (img.height - s) / 3), s, s, 0, 0, size, size);
        cb(c.toDataURL("image/jpeg", 0.88));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // ---------------------------------------------------------------- section nav highlight
  var links = $$(".section-nav a");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) links.forEach(function (a) { a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id); });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    links.forEach(function (a) { var s = $(a.getAttribute("href")); if (s) io.observe(s); });
  }

  // ---------------------------------------------------------------- boot
  FS.boot("overview", {
    ready: function () {
      var DB = FS.DB;
      FS.UI.countUp($('[data-live="revenue"]'), DB.val("SELECT SUM(quantity * unit_price) FROM sale_items"), FS.fmt.nairaShort);
      FS.UI.countUp($('[data-live="orders"]'), DB.val("SELECT COUNT(*) FROM sales"));
      FS.UI.countUp($('[data-live="titles"]'), DB.val("SELECT COUNT(*) FROM books"));
      FS.UI.countUp($('[data-live="customers"]'), DB.val("SELECT COUNT(*) FROM customers"));
    }
  });
})();
