"use client";

import { useEffect } from "react";

/**
 * Brings the landing page's outlined cards in with a whip pan: each card
 * swings in from the left with a short motion blur as it scrolls into view,
 * cards in one row a beat apart. It runs once per card and leaves no
 * transform behind, so the cards' own hover and press states still work.
 * Nothing happens under reduced motion or without IntersectionObserver,
 * and the cards are only hidden once this has taken them over.
 */
export function WhipPanCards() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".surface-purple.frame"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.classList.add("whip-in");
          io.unobserve(el);
          const done = (ev: AnimationEvent) => {
            if (ev.target !== el) return; // a child's own animation ending
            el.removeEventListener("animationend", done);
            el.removeAttribute("data-whip");
            el.classList.remove("whip-in");
          };
          el.addEventListener("animationend", done);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    for (const el of cards) {
      // Already on screen when the page opens: leave it as it is.
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) continue;
      // Its place in its row: among its siblings, or its wrapper's.
      const item = el.parentElement && el.parentElement.children.length === 1 ? el.parentElement : el;
      const i = item.parentElement ? Array.from(item.parentElement.children).indexOf(item) : 0;
      el.style.setProperty("--whip-d", `${(i % 3) * 70}ms`);
      el.setAttribute("data-whip", "");
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return null;
}
