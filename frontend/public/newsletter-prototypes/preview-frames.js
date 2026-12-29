// Same-origin preview infrastructure only. Mail HTML itself has no scripts.
(() => {
  function attach(frame) {
    let observer;
    let currentDocument;
    let pending;
    function measure() {
      try {
        if (!currentDocument?.body || frame.contentDocument !== currentDocument) return;
        const height = Math.ceil(currentDocument.body.getBoundingClientRect().height) + 2;
        if (Math.abs(frame.clientHeight - height) > 1) frame.style.height = `${height}px`;
      } catch { /* Native iframe scrolling and full-page links remain available. */ }
    }
    // The frame's load event waits for every remote photo. Look for the new
    // same-origin body first, then let ResizeObserver handle layout changes.
    function findBody(delay = 16) {
      if (!frame.isConnected) return;
      const doc = frame.contentDocument;
      if (doc?.body && doc.URL !== "about:blank" && doc !== currentDocument) {
        connect();
      } else if (delay <= 2048) {
        // Bound the early checks. Slow documents still have the load handler.
        pending = setTimeout(() => findBody(delay * 2), delay);
      }
    }
    function connect() {
      try {
        const doc = frame.contentDocument;
        if (!doc?.body || doc.URL === "about:blank") return;
        clearTimeout(pending);
        if (doc === currentDocument) return measure();
        observer?.disconnect();
        currentDocument = doc;
        doc.defaultView.addEventListener("pagehide", () => findBody(), { once: true });
        measure();
        observer = new ResizeObserver(measure);
        observer.observe(currentDocument.body);
        for (const image of currentDocument.images) {
          image.addEventListener("load", measure, { once: true });
          image.addEventListener("error", measure, { once: true });
        }
        currentDocument.fonts.ready.then(measure);
      } catch {
        frame.style.height = "980px";
      }
    }
    frame.addEventListener("load", connect);
    window.addEventListener("resize", measure);
    findBody();
  }
  window.AchimPreviewFrames = { attach };
})();
