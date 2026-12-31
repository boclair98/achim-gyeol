"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    // The design previews must never register or reconcile subscriptions.
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const path = window.location.pathname.replace(/\/$/, "");
    if (path === `${basePath}/prototype` || path === `${basePath}/briefing/delivery/preview`) return;
    if ("serviceWorker" in navigator) {
      // Leave the update lifecycle to the browser. Never reload in the
      // middle of a report or settings edit on controllerchange.
      navigator.serviceWorker.register(`${basePath}/sw.js?v=19`, { updateViaCache: "none" })
        .catch(() => undefined);
    }
    const donationSelectors = [
      "[data-coders-donation]", "[data-donation-widget]", "#coders-donation", "#donation-widget",
      ".coders-donation", ".donation-widget", "iframe[src*='donat' i]", "a[href*='donat' i]",
    ].join(",");
    const removeDonation = () => document.querySelectorAll(donationSelectors).forEach((node) => node.remove());
    removeDonation();
    const observer = new MutationObserver(removeDonation);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return null;
}
