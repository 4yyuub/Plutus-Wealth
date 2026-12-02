// Script partagé par les deux pages : langues, animations au défilement,
// barre de navigation et sommaire de la page confidentialité.
// Aucun appel réseau, aucune bibliothèque tierce.
(function () {
  "use strict";

  var root = document.documentElement;
  var DICT = window.PLUTUS_I18N || {};
  var STORE = "plutus-lang";
  var EMAIL = '<a href="mailto:PlutusWealth.Contact@gmail.com">PlutusWealth.Contact@gmail.com</a>';

  // Les 9 langues de l'app, avec leur nom natif (jamais traduit).
  var LANGS = [
    ["en", "English"], ["fr", "Français"], ["es", "Español"], ["ar", "العربية"],
    ["pt", "Português"], ["ru", "Русский"], ["zh", "中文"], ["hi", "हिन्दी"], ["bn", "বাংলা"]
  ];
  var RTL = { ar: true };

  // ======================================================================
  // 1. TRADUCTION
  // L'anglais du HTML est mémorisé une fois, pour pouvoir y revenir.
  // ======================================================================
  var nodes = Array.prototype.slice.call(document.querySelectorAll("[data-i18n]"));
  var metas = Array.prototype.slice.call(document.querySelectorAll("[data-i18n-content]"));
  nodes.forEach(function (el) { el._en = el.innerHTML; });
  metas.forEach(function (el) { el._en = el.getAttribute("content"); });

  function fill(html) { return html.replace("{email}", EMAIL); }

  function applyLang(lang) {
    if (lang !== "en" && !DICT[lang]) lang = "en";
    var d = DICT[lang] || {};
    nodes.forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      var html = d[key] != null ? d[key] : el._en;
      if (el.tagName === "TITLE") document.title = html;
      else el.innerHTML = fill(html);
    });
    metas.forEach(function (el) {
      var key = el.getAttribute("data-i18n-content");
      el.setAttribute("content", d[key] != null ? d[key] : el._en);
    });
    root.lang = lang;
    root.dir = RTL[lang] ? "rtl" : "ltr";
    try { localStorage.setItem(STORE, lang); } catch (e) {}
    updatePicker(lang);
    document.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-lang") === lang));
    });
    root.classList.remove("i18n-pending");
  }

  // ======================================================================
  // 2. SÉLECTEUR DE LANGUE (barre du haut)
  // ======================================================================
  var picker = document.querySelector(".lang-picker");
  var pickBtn, pickMenu, pickCur;
  var GLOBE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z"/></svg>';
  var CHEV = '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var CHECK = '<svg class="tick" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';

  if (picker) {
    picker.innerHTML =
      '<button type="button" class="lp-btn" aria-haspopup="true" aria-expanded="false">' +
        GLOBE + '<span class="lp-cur"></span>' + CHEV + '</button>' +
      '<ul class="lp-menu" role="menu">' +
        LANGS.map(function (l) {
          return '<li role="none"><button type="button" role="menuitemradio" data-set-lang="' + l[0] +
                 '" lang="' + l[0] + '"><span>' + l[1] + '</span>' + CHECK + '</button></li>';
        }).join("") +
      '</ul>';
    pickBtn = picker.querySelector(".lp-btn");
    pickMenu = picker.querySelector(".lp-menu");
    pickCur = picker.querySelector(".lp-cur");

    function openMenu(open) {
      picker.classList.toggle("open", open);
      pickBtn.setAttribute("aria-expanded", String(open));
    }
    pickBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      openMenu(!picker.classList.contains("open"));
      if (picker.classList.contains("open")) {
        var cur = pickMenu.querySelector('[aria-checked="true"]');
        if (cur) cur.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (!picker.contains(e.target)) openMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && picker.classList.contains("open")) { openMenu(false); pickBtn.focus(); }
    });
    pickMenu.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      var items = Array.prototype.slice.call(pickMenu.querySelectorAll("button"));
      var i = items.indexOf(document.activeElement);
      var n = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[n].focus();
    });
  }

  function updatePicker(lang) {
    if (!picker) return;
    pickCur.textContent = lang.toUpperCase();
    pickBtn.setAttribute("aria-label", ((DICT[lang] || {})["picker.label"] || "Language") + ": " +
      LANGS.filter(function (l) { return l[0] === lang; })[0][1]);
    pickMenu.querySelectorAll("[data-set-lang]").forEach(function (b) {
      b.setAttribute("aria-checked", String(b.getAttribute("data-set-lang") === lang));
    });
  }

  // Tout bouton data-set-lang (menu du haut ou étiquettes de la section Langues)
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-set-lang]");
    if (!b) return;
    applyLang(b.getAttribute("data-set-lang"));
    if (picker) { picker.classList.remove("open"); pickBtn.setAttribute("aria-expanded", "false"); }
  });

  // Langue de départ : celle choisie précédemment, sinon l'anglais.
  // ?lang=fr dans l'URL force une langue (pratique pour partager un lien).
  var start = "en";
  try { start = localStorage.getItem(STORE) || "en"; } catch (e) {}
  var q = /[?&]lang=([a-z]{2})/.exec(location.search);
  if (q) start = q[1];
  applyLang(start);

  // ======================================================================
  // 3. BARRE DE NAVIGATION : ombre une fois la page défilée
  // ======================================================================
  var nav = document.querySelector("nav.top");
  function onScroll() { if (nav) nav.classList.toggle("scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // ======================================================================
  // 4. APPARITION AU DÉFILEMENT
  // ======================================================================
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("in"); });
  }

  // ======================================================================
  // 5. PAGE CONFIDENTIALITÉ : section en cours surlignée dans le sommaire
  // ======================================================================
  var tocLinks = document.querySelectorAll(".toc a");
  if (tocLinks.length && "IntersectionObserver" in window) {
    var map = {};
    tocLinks.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    var tio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && map[e.target.id]) {
          tocLinks.forEach(function (a) { a.classList.remove("active"); });
          map[e.target.id].classList.add("active");
        }
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    document.querySelectorAll(".policy-body section[id]").forEach(function (s) { tio.observe(s); });
  }
})();
