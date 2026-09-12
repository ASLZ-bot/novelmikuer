import type { LogPayload } from "./components/types";

let logs: LogPayload[] = [];
const listeners = new Set<() => void>();

export const logStore = {
  getLogs(): LogPayload[] {
    return logs;
  },
  addLog(log: LogPayload) {
    logs.push(log);
    if (logs.length > 10000) {
      logs.shift();
    }
    listeners.forEach((l) => l());
  },
  clear() {
    logs = [];
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
