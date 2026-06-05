// ==UserScript==
// @name         Discord: no autofocus + channel scroll hotkeys
// @namespace    https://github.com/noatdk/random-user-scripts
// @version      1.1.0
// @author       noatdk
// @match        https://discord.com/*
// @match        https://canary.discord.com/*
// @match        https://ptb.discord.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
  "use strict";

  const SCROLL_AMOUNT = 50;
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
      console.debug("[discord-helper] scrollChannels: scroller not found");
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
