export const deviceKey = "achim-gyeol-device-id";

export function deviceHeaders(): Record<string, string> {
  let deviceId = window.localStorage.getItem(deviceKey);
  if (!deviceId) {
    deviceId = window.crypto.randomUUID();
    window.localStorage.setItem(deviceKey, deviceId);
  }
  return { "Content-Type": "application/json", "X-Achim-Device": deviceId };
}

// A delayed response must not restore a deleted identity or wipe a new one.
export function isCurrentDevice(headers: Record<string, string>) {
  try { return window.localStorage.getItem(deviceKey) === headers["X-Achim-Device"]; }
  catch { return false; }
}
