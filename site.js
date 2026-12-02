// Script partagé : animations au défilement, barre de navigation,
// et (page confidentialité) bascule de langue + sommaire actif.
// Aucun appel réseau, aucune bibliothèque tierce.
(function () {
  "use strict";

  // --- Barre de navigation : ombre une fois la page défilée ---------------
  var nav = document.querySelector("nav.top");
  function onScroll() {
    if (nav) nav.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // --- Apparition des éléments .reveal quand ils entrent à l'écran --------
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("in"); });
  }

  // --- Page confidentialité : bascule EN / FR -----------------------------
  var buttons = document.querySelectorAll("[data-lang-btn]");
  var blocks = document.querySelectorAll("[data-lang-block]");
  function setLang(lang, updateHash) {
    buttons.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.langBtn === lang));
    });
    blocks.forEach(function (bl) {
      bl.hidden = bl.dataset.langBlock !== lang;
    });
    document.documentElement.lang = lang;
    document.documentElement.classList.add("lang-ready");
    if (updateHash) history.replaceState(null, "", lang === "fr" ? "#fr" : "#en");
    watchToc();
  }
  if (buttons.length) {
    buttons.forEach(function (b) {
      b.addEventListener("click", function () { setLang(b.dataset.langBtn, true); });
    });
    var initial = location.hash.indexOf("fr") === 1 ? "fr" : "en";
    setLang(initial, false);
  }

  // --- Page confidentialité : surligne la section en cours dans le sommaire
  var tocObserver = null;
  function watchToc() {
    if (!("IntersectionObserver" in window)) return;
    if (tocObserver) tocObserver.disconnect();
    var visible = document.querySelector("[data-lang-block]:not([hidden])");
    if (!visible) return;
    var links = visible.querySelectorAll(".toc a");
    var map = {};
    links.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    tocObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && map[e.target.id]) {
          links.forEach(function (a) { a.classList.remove("active"); });
          map[e.target.id].classList.add("active");
        }
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    visible.querySelectorAll(".policy-body section[id]").forEach(function (s) { tocObserver.observe(s); });
  }
})();
