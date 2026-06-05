// ==UserScript==
// @name         Wikipedia: Show Titles in Language Dropdown
// @namespace    https://github.com/noatdk/random-user-scripts
// @version      1.2.0
// @description  Show each language's article title inline in the Wikipedia language selector (e.g. "English: Princess Zelda") instead of hiding it in the tooltip.
// @author       noatdk
// @match        *://*.wikipedia.org/*
// @match        *://*.wikidata.org/*
// @match        *://*.wikisource.org/*
// @match        *://*.wikivoyage.org/*
// @match        *://*.wikinews.org/*
// @match        *://*.wikiquote.org/*
// @match        *://*.wikibooks.org/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  const SPAN_CLASS = "langtitle-article";

  /**
   * Derive the article title from the link's href instead of parsing the
   * `title` attribute. The title attribute's format is locale/skin dependent
   * ("English: Princess Zelda" vs "ゼルダ (ゲームキャラクター) – Japanese"),
   * which made the language name duplicate. The href is reliable:
   *   //ja.wikipedia.org/wiki/%E3%82%BC%E3%83%AB%E3%83%80_(...)  ->  "ゼルダ (...)"
   */
  function articleFromHref(a) {
    const href = a.getAttribute("href") || a.href || "";
    const m = href.match(/\/wiki\/([^?#]+)/);
    if (!m) return null;
    let title;
    try {
      title = decodeURIComponent(m[1]);
    } catch (e) {
      title = m[1];
    }
    title = title.replace(/_/g, " ").trim();
    return title || null;
  }

  /**
   * The element holding the visible language autonym, to append the title to.
   * Falls back to the link itself.
   */
  function labelElement(a) {
    return (
      a.querySelector(".autonym") || a.querySelector(".uls-language-block") || a
    );
  }

  function processLink(a) {
    const labelEl = labelElement(a);

    // Remove any title we added before (idempotent across re-renders).
    labelEl.querySelectorAll("." + SPAN_CLASS).forEach((el) => el.remove());

    const article = articleFromHref(a);
    if (!article) return;

    // Wikipedia's newer selector already renders the title inline. After
    // stripping our own span above, if the link text already contains the
    // article title, there's nothing to add — skip to avoid duplication.
    const existing = (a.textContent || "").trim();
    if (existing.includes(article)) return;

    const span = document.createElement("span");
    span.className = SPAN_CLASS;
    span.textContent = ": " + article;
    span.style.opacity = "0.65";
    span.style.fontStyle = "italic";
    span.style.marginLeft = "0.15em";

    labelEl.appendChild(span);
  }

  // Covers the classic sidebar, the Vector 2022 dropdown, and the
  // Universal Language Selector / Vue search dialog.
  const SELECTOR = [
    ".interlanguage-link a",
    ".uls-language-list a",
    ".uls-lcd a",
    "a.autonym",
    "#p-lang a",
    ".mw-portlet-lang a",
  ].join(",");

  function scan(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(SELECTOR).forEach((a) => {
      // Only language links point at a /wiki/ article on another subdomain.
      if (/\/wiki\//.test(a.getAttribute("href") || a.href || "")) {
        processLink(a);
      }
    });
  }

  scan(document);

  // The ULS dialog is rendered lazily and re-rendered as the user types.
  // Disconnect while we mutate so our own appends don't retrigger the observer.
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => {
      queued = false;
      observer.disconnect();
      scan(document);
      observer.observe(document.body, { childList: true, subtree: true });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
})();
