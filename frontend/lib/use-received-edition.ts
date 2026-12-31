"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Briefing } from "@/lib/briefing";
import { editionStorage, parseLiveBriefing, savedTime, validEditionDate } from "@/lib/daily-letter";
import { deviceHeaders, deviceKey, isCurrentDevice } from "@/lib/device";
import { issueDateInKorea, nextAlert } from "@/lib/edition";

export const receivedApiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const savedIssues = editionStorage();
const withdrawalKey = "achim-gyeol-last-withdrawal";

// Keep only the last notification, never a list of reading dates. The opaque
// suffix lets two withdrawals of the same issue be distinguished across tabs.
function affectsIssue(signal: string, requested: string, day?: string) {
  const [path, withdrawnDate] = signal.split("|");
  return (path === "today" && !requested) || (!!withdrawnDate && withdrawnDate === (day || requested));
}

export type ReceivedEditionResult =
  | { state: "ready" | "cached" | "empty"; data: Briefing; receivedAt?: number }
  | { state: "loading" | "error" | "invalid" | "withdrawn" | "cleared"; data?: undefined; receivedAt?: undefined };

function subscribeToAddress(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener("hashchange", notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener("hashchange", notify);
  };
}

const browserAddress = () => window.location.search + window.location.hash;
const serverAddress = () => null;

export function readReceivedStorage(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeReceivedStorage(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
}

export function receivedDeviceHeaders(): Record<string, string> {
  try { return deviceHeaders(); } catch { return { "Content-Type": "application/json" }; }
}

type HomeSchedule = { now?: Date; pauseRefresh: boolean; onWithdraw?: (date?: string) => void };

export function useReceivedEdition(preview = false, home?: HomeSchedule) {
  const onWithdraw = home?.onWithdraw;
  const address = useSyncExternalStore(subscribeToAddress, browserAddress, serverAddress);
  // The query is visible to link previews. A list/legacy fragment takes
  // precedence, including while returning from a query-only article URL.
  const params = new URLSearchParams(address?.split("#", 1)[0]);
  const linkedId = params.get("story");
  const fragment = address?.match(/#.*$/)?.[0] ?? (linkedId ? "#news-" + linkedId : "");
  const date = address === null ? null : params.get("date") ?? "";
  const [version, setVersion] = useState(0);
  const [cleared, setCleared] = useState(false);
  const device = useRef<Record<string, string> | undefined>(undefined);
  const lastSignal = useRef<string | null>(null);
  const duringRead = useRef<Set<string> | null>(null);
  const [settled, setSettled] = useState<{ date: string; version: number; slot: string; result: ReceivedEditionResult }>();
  const invalid = !!date && !validEditionDate(date);
  // Pinning /today to its actual publication date in history must not
  // reload the same data, clear a filter or replace the keyboard opener.
  const requestDate = date && settled?.date === "" && settled.version === version
    && settled.result.data?.briefingDate === date ? "" : date;
  // Only an undated home follows the Korea clock. A foreground event and
  // the minute timer may both fire, but the request slot changes just once.
  const slot = !home || date || preview ? "" : home.now
    ? issueDateInKorea(home.now) + "/" + nextAlert(home.now).getTime() : null;
  const currentIssue = settled?.date === requestDate ? settled : undefined;
  const settledSlot = currentIssue?.version === version && currentIssue.slot === slot;
  // An open draft pauses the clock, not an explicit request from the reader.
  const paused = home?.pauseRefresh && !date && currentIssue?.version === version;

  useEffect(() => {
    if (preview || cleared) return;
    const withdraw = (signal: string | null) => {
      if (!signal || signal === lastSignal.current) return;
      lastSignal.current = signal;
      duringRead.current?.add(signal);
      // A draft may refer to a different day than the currently visible issue.
      onWithdraw?.(signal.split("|")[1] || undefined);
      setSettled(previous => {
        const day = previous?.result.data?.briefingDate;
        if (!previous || !day || !affectsIssue(signal, previous.date, day)) return previous;
        return { ...previous, result: { state: "withdrawn" } };
      });
    };
    const check = () => {
      const owner = device.current;
      if (owner?.["X-Achim-Device"] && !isCurrentDevice(owner)) {
        setCleared(true);
        setSettled(undefined);
      } else withdraw(readReceivedStorage(withdrawalKey));
    };
    const changed = (event: StorageEvent) => {
      if (event.key === withdrawalKey) withdraw(event.newValue);
      if (!event.key || event.key === deviceKey) check();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", check);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", check);
    };
  }, [preview, cleared, onWithdraw]);

  useEffect(() => {
    if (requestDate === null || invalid || slot === null || settledSlot || paused || cleared) return;
    const requested = requestDate;
    const requestSlot = slot;
    const controller = new AbortController();
    let current = true;
    // An anonymous read must still work with site storage disabled. For a
    // personalized read, bind the response to the identity that requested it.
    const headers = preview ? undefined : device.current ?? receivedDeviceHeaders();
    device.current = headers;
    const signals = new Set<string>();
    duringRead.current = signals;
    lastSignal.current = preview ? null : readReceivedStorage(withdrawalKey);
    function withdrawn(day?: string) {
      if (preview) return false;
      // Storage can already have changed before the event reaches this tab.
      const latest = readReceivedStorage(withdrawalKey);
      if (latest && latest !== lastSignal.current) signals.add(latest);
      return [...signals].some(signal => affectsIssue(signal, requested, day));
    }
    function stale() {
      if (!current) return true;
      if (!headers?.["X-Achim-Device"] || isCurrentDevice(headers)) return false;
      setCleared(true);
      setSettled(undefined);
      return true;
    }
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    async function load() {
      let result: ReceivedEditionResult;
      try {
        if (stale()) return;
        const path = requested ? `/api/briefings/${encodeURIComponent(requested)}` : "/api/briefings/today";
        const response = await fetch(receivedApiBase + path, {
          signal: controller.signal, cache: "no-store",
          credentials: preview ? "omit" : "same-origin",
          headers,
        });
        if (stale()) return;
        if (response.status === 404 || response.status === 410) {
          if (!preview) {
            const day = savedIssues.withdraw(requested);
            const signal = [requested || "today", day ?? "", crypto.randomUUID?.() ?? Date.now()].join("|");
            onWithdraw?.(day);
            lastSignal.current = signal;
            writeReceivedStorage(withdrawalKey, signal);
          }
          setSettled({ date: requested, version, slot: requestSlot, result: { state: "withdrawn" } });
          return;
        }
        if (!response.ok) throw new Error("Edition unavailable");
        const offline = response.headers.get("X-Achim-Offline") === "1";
        if (offline && preview) throw new Error("Offline preview");
        const data = parseLiveBriefing(await response.json());
        if (requested && data.briefingDate !== requested) throw new Error("Unexpected edition date");
        if (stale()) return;
        if (withdrawn(data.briefingDate)) {
          setSettled({ date: requested, version, slot: requestSlot, result: { state: "withdrawn" } });
          return;
        }
        const receivedAt = offline ? savedTime(Number(response.headers.get("X-Achim-Saved-At"))) : Date.now();
        if (!preview && !offline) savedIssues.save(requested, data, receivedAt);
        const state = offline && data.productionReady ? "cached" : "ready";
        result = { state: data.stories.length ? state : "empty", data, receivedAt };
      } catch {
        if (stale()) return;
        const cached = preview ? null : savedIssues.snapshot(requested);
        result = withdrawn(cached?.data.briefingDate) ? { state: "withdrawn" } : cached
          ? { state: "cached", data: cached.data, receivedAt: cached.savedAt }
          : { state: "error" };
      } finally {
        clearTimeout(timeout);
      }
      if (current) setSettled(previous => {
        // Dated readers lack a clock slot, and the worker's copy can be
        // the only one available when the reader retries without storage.
        const visible = !preview && previous?.date === requested && previous.result.data;
        if (result.state === "error" && visible && visible.productionReady && visible.stories.length) {
          return { date: requested, version, slot: requestSlot,
            result: { state: "cached", data: visible, receivedAt: previous.result.receivedAt } };
        }
        return { date: requested, version, slot: requestSlot, result };
      });
    }
    void load();
    return () => { current = false; duringRead.current = null; clearTimeout(timeout); controller.abort(); };
  }, [requestDate, invalid, preview, version, paused, slot, settledSlot, cleared, onWithdraw]);

  const result: ReceivedEditionResult = invalid ? { state: "invalid" }
    : cleared ? { state: "cleared" }
    : currentIssue && (currentIssue.version === version || currentIssue.result.data) ? currentIssue.result
    : { state: "loading" };
  const refreshing = Boolean(result.data && !settledSlot && !paused);
  function retry() {
    if (refreshing) return;
    if (cleared) {
      device.current = undefined;
      setCleared(false);
    }
    setVersion(count => count + 1);
  }
  return { date, fragment, result, refreshing, retry };
}
