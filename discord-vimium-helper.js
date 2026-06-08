// ==UserScript==
// @name         Discord: no autofocus + channel scroll hotkeys + Vimium-friendly server rail
// @namespace    https://github.com/noatdk/random-user-scripts
// @version      1.2.0
// @author       noatdk
// @match        https://discord.com/*
// @match        https://canary.discord.com/*
// @match        https://ptb.discord.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
  "use strict";

  console.log(
    "%c[discord-helper] userscript loaded v1.2.0",
    "color:#5865F2;font-weight:bold",
    { readyState: document.readyState, url: location.href },
  );

  const SCROLL_AMOUNT = 300;
  let allowFocusUntil = 0;
  let lastMouseDownOnInput = 0;

  const stop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  };

  const isChatInput = (el) =>
    !!el?.closest?.(
      '[role="textbox"][data-slate-editor="true"], [contenteditable="true"][role="textbox"]',
    );

  const findChatInput = () =>
    document.querySelector(
      '[role="textbox"][data-slate-editor="true"], [contenteditable="true"][role="textbox"]',
    );

  const findChannelScroller = () => {
    // Discord renders the channel list scroller with id="channels".
    const byId = document.getElementById("channels");
    if (byId && byId.scrollHeight > byId.clientHeight + 20) return byId;

    // Fallback: scrollable parent of the Channels ul.
    let el = document.querySelector('ul[aria-label="Channels"]')?.parentElement;
    while (el && el !== document.body) {
      const oy = getComputedStyle(el).overflowY;
      if (
        (oy === "auto" || oy === "scroll") &&
        el.scrollHeight > el.clientHeight + 20
      )
        return el;
      el = el.parentElement;
    }
    return null;
  };

  const scrollChannels = (direction) => {
    const scroller = findChannelScroller();
    if (!scroller) {
      console.log("[discord-helper] scrollChannels: scroller not found");
      return;
    }
    // Dispatch a real wheel event — Discord's custom scroller component
    // intercepts wheel events rather than reacting to scrollTop changes.
    scroller.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: direction * SCROLL_AMOUNT,
        deltaMode: 0,
      }),
    );
    // Smooth-scroll as a fallback in case wheel isn't handled.
    scroller.scrollBy({ top: direction * SCROLL_AMOUNT, behavior: "smooth" });
  };

  // Only allow chat-input focus when the user explicitly clicked it.
  document.addEventListener(
    "mousedown",
    (event) => {
      if (isChatInput(event.target)) lastMouseDownOnInput = Date.now();
    },
    true,
  );

  document.addEventListener(
    "focusin",
    (event) => {
      if (Date.now() < allowFocusUntil) return;
      if (!isChatInput(event.target)) return;
      // User clicked the input directly within the last 300 ms → let it focus.
      if (Date.now() - lastMouseDownOnInput < 300) return;

      // Defer blur to after React's render cycle to avoid triggering
      // ResizeObserver mid-render (causes Discord null-ref crash).
      const target = event.target;
      requestAnimationFrame(() => {
        if (document.activeElement === target) target.blur();
      });
    },
    true,
  );

  // --- Make the server (guild) rail hintable by Vimium --------------------
  // Discord renders every rail item (home, each server, add-server, discover,
  // download) as <div role="treeitem" tabindex="-1"> nested INSIDE an SVG:
  //   <svg> -> <foreignObject mask="..."> -> <div role="treeitem">
  // Vimium does not generate hints for HTML elements rendered inside an SVG
  // <foreignObject>, and the SVG mask breaks click-through hit-testing — so
  // toggling role/tabindex on those nodes does nothing. Instead we overlay a
  // transparent, hintable <a> on the icon's nearest HTML ancestor (outside the
  // SVG). The overlay uses pointer-events:none so it never interferes with real
  // mouse clicks / drag-to-reorder; Vimium activates it programmatically, and
  // we forward that activation to the underlying treeitem.
  const OVERLAY_FLAG = "data-vim-rail-overlay";
  const LOG = "[discord-helper:rail]";

  // Replay a real mouse interaction from the overlay onto the underlying
  // treeitem. `srcEvent` carries the button/coords so right-click menus land in
  // the right spot. A left "click" is expanded into mousedown+mouseup+click
  // because Discord's guild switch listens on mousedown.
  const forwardTo = (host, type, srcEvent) => {
    const target = host.querySelector('[role="treeitem"]');
    if (!target) {
      console.warn(LOG, "forward: no treeitem under host", host);
      return;
    }
    const init = {
      bubbles: true,
      cancelable: true,
      view: window,
      button: srcEvent?.button ?? 0,
      buttons: srcEvent?.buttons ?? 0,
      clientX: srcEvent?.clientX ?? 0,
      clientY: srcEvent?.clientY ?? 0,
    };
    const types =
      type === "click" ? ["mousedown", "mouseup", "click"] : [type];
    for (const t of types) {
      target.dispatchEvent(new MouseEvent(t, init));
    }
  };

  // Returns "ok" on attach, or a string reason when it bails (for diagnostics).
  const attachOverlay = (treeitem) => {
    const svg = treeitem.closest("svg");
    if (!svg) return "no-svg-ancestor";
    const host = svg.parentElement;
    if (!host) return "svg-has-no-parent";
    if (host.querySelector(`a[${OVERLAY_FLAG}]`)) return "already-attached";

    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }

    const rect = host.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      console.warn(LOG, "host has zero size (overlay won't be hinted)", {
        host,
        rect,
        label: treeitem.getAttribute("aria-label"),
      });
    }

    const overlay = document.createElement("a");
    overlay.setAttribute(OVERLAY_FLAG, "");
    overlay.href = "#";
    overlay.setAttribute(
      "aria-label",
      treeitem.getAttribute("aria-label") ||
        treeitem.textContent?.trim() ||
        "Server",
    );
    // pointer-events:auto is REQUIRED — Vimium hit-tests each candidate with
    // elementFromPoint and discards anything that isn't the topmost element at
    // its center. A pointer-events:none overlay fails that test (the icon below
    // it is returned instead), so Vimium never hints it. With auto, the overlay
    // intercepts mouse input, so we forward left-click and right-click to the
    // real treeitem below to keep normal mouse use working.
    overlay.style.cssText =
      "position:absolute;inset:0;display:block;z-index:1;" +
      "pointer-events:auto;background:transparent;cursor:pointer;";
    overlay.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      forwardTo(host, "click", event);
    });
    overlay.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      forwardTo(host, "contextmenu", event);
    });
    host.appendChild(overlay);
    return "ok";
  };

  const SERVER_RAIL_SELECTOR =
    'nav[aria-label*="Servers" i], [class*="guilds_"], [class*="guilds-"]';

  let lastRailSummary = "";
  const refreshRailOverlays = () => {
    const rail = document.querySelector(SERVER_RAIL_SELECTOR);
    if (!rail) {
      console.log(LOG, "rail not found yet for selector", SERVER_RAIL_SELECTOR);
      return;
    }
    const treeitems = rail.querySelectorAll('[role="treeitem"]');
    const tally = {};
    for (const treeitem of treeitems) {
      const reason = attachOverlay(treeitem);
      tally[reason] = (tally[reason] || 0) + 1;
    }
    // Only log when the situation changes, to avoid flooding the console on
    // every mutation tick.
    const summary = `treeitems=${treeitems.length} ${JSON.stringify(tally)}`;
    if (summary !== lastRailSummary) {
      lastRailSummary = summary;
      console.log(LOG, "refresh:", summary, "rail=", rail);
      if (treeitems.length === 0) {
        console.warn(
          LOG,
          "rail found but 0 treeitems — selector matched wrong element?",
          rail,
        );
      }
    }
  };

  let railScanScheduled = false;
  const scheduleRailScan = () => {
    if (railScanScheduled) return;
    railScanScheduled = true;
    requestAnimationFrame(() => {
      railScanScheduled = false;
      refreshRailOverlays();
    });
  };

  const startRailObserver = () => {
    console.log(LOG, "starting observer; document.readyState=", document.readyState);
    refreshRailOverlays();
    // Discord re-renders the rail on navigation / unread changes, dropping our
    // overlays with it, so re-attach on any relevant DOM mutation (debounced).
    const observer = new MutationObserver(scheduleRailScan);
    observer.observe(document.body, { childList: true, subtree: true });

    // Expose a manual probe so we can inspect state from the console: __vimRail()
    window.__vimRail = () => {
      const rail = document.querySelector(SERVER_RAIL_SELECTOR);
      const overlays = [...document.querySelectorAll(`a[${OVERLAY_FLAG}]`)];
      const rows = overlays.map((el, i) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
          i,
          label: el.getAttribute("aria-label"),
          rect: `${Math.round(r.width)}x${Math.round(r.height)} @ ${Math.round(r.left)},${Math.round(r.top)}`,
          inViewport: r.width > 0 && r.height > 0 && r.top < innerHeight && r.left < innerWidth,
          display: cs.display,
          visibility: cs.visibility,
          opacity: cs.opacity,
          pointerEvents: cs.pointerEvents,
          // Vimium's occlusion test: is THIS overlay the topmost at its center?
          topmostIsOverlay: hit === el,
          topmostAtCenter: hit,
        };
      });
      const info = {
        railFound: !!rail,
        overlayCount: overlays.length,
        rows,
      };
      console.log(LOG, "probe — rail:", rail);
      console.table(
        rows.map(({ topmostAtCenter, ...rest }) => rest),
      );
      console.log(LOG, "full probe object:", info);
      return info;
    };
  };

  if (document.body) {
    startRailObserver();
  } else {
    document.addEventListener("DOMContentLoaded", startRailObserver, {
      once: true,
    });
  }

  const onKey = (event) => {
    if (!(event.shiftKey || event.ctrlKey) || event.metaKey || event.altKey) {
      return;
    }

    const key = event.key.toLowerCase();

    if (event.shiftKey && key === "i") {
      stop(event);
      allowFocusUntil = Date.now() + 1000;
      findChatInput()?.focus();
      return;
    }

    if (event.ctrlKey && (key === "j" || key === "k")) {
      stop(event);
      scrollChannels(key === "j" ? 1 : -1);
    }
  };

  window.addEventListener("keydown", onKey, true);
})();
