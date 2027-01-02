/** Focus Shift — landing page (year in footer) */
(function () {
  var y = document.getElementById("y");
  if (y) y.textContent = String(new Date().getFullYear());
  if (window.fsWebSessionMeta) {
    window.fsWebSessionMeta.bindAppLinks(document, window.location.search || "");
  }
})();
