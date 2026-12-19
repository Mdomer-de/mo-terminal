// Engine activity: is the risk engine (API) idle, waking up, online or unreachable? Every API
// request goes through trackEngineRequest, so the status bar can show "WAKING ENGINE… 12s"
// while a free-tier host spins up, without blocking the rest of the terminal.

import { useSyncExternalStore } from "react";

export type EngineState = "standby" | "busy" | "online" | "offline";

export interface EngineActivity {
  state: EngineState;
  /** performance.now() when the oldest request still in flight started (busy only). */
  since: number | null;
}

let inFlight = 0;
let activity: EngineActivity = { state: "standby", since: null };
const listeners = new Set<() => void>();

function set(next: EngineActivity) {
  activity = next;
  listeners.forEach((l) => l());
}

/** A failure with status 0 means the engine could not be reached at all. */
const unreachable = (e: unknown) => typeof e === "object" && e !== null && (e as { status?: unknown }).status === 0;

export async function trackEngineRequest<T>(run: () => Promise<T>): Promise<T> {
  if (inFlight++ === 0) set({ state: "busy", since: performance.now() });
  try {
    const result = await run();
    if (--inFlight === 0) set({ state: "online", since: null });
    return result;
  } catch (e) {
    // Any HTTP answer (even an error) proves the engine is up; only "unreachable" is offline.
    if (--inFlight === 0) set({ state: unreachable(e) ? "offline" : "online", since: null });
    throw e;
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useEngineActivity = (): EngineActivity =>
  useSyncExternalStore(subscribe, () => activity, () => activity);
