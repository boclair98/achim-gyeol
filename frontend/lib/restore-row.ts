export function restoreRow(row: HTMLElement, top: number, contentsId: string) {
  const visibleTop = Math.max(0, Math.min(top, window.innerHeight - 48));
  const controller = new AbortController();
  function align() {
    if (controller.signal.aborted || document.activeElement !== row) return;
    const delta = row.getBoundingClientRect().top - visibleTop;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
  }
  align();

  // The list remounts on return. A photo or font above this row can finish
  // loading after focus, even when the row itself never changes size.
  const contents = document.getElementById(contentsId);
  if (!contents || document.activeElement !== row || typeof ResizeObserver === "undefined") return;
  let frame = 0;
  const observer = new ResizeObserver(() => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(align);
  });
  observer.observe(contents);
  // Keep the anchor only until the reader interacts or leaves. Image
  // failures can collapse the lead long after the rest of the page loads.
  function stop() {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
    controller.abort();
  }
  for (const event of ["pointerdown", "touchstart", "wheel", "keydown", "resize"]) {
    window.addEventListener(event, stop, { signal: controller.signal, passive: true });
  }
  row.addEventListener("blur", stop, { signal: controller.signal });
  return stop;
}
