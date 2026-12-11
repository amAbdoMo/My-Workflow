import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { apiFetch as request } from "./api";
import { bootstrap, initSync, stopSync, trackOfflineEdits } from "./sync";
import { prepareSnippets } from "./prepareSnippets";

vi.mock("./api", () => ({ apiFetch: vi.fn(), getApiBase: () => "", getAuthQuery: () => "" }));
const key = "wizard-schedules";
const apiFetch = vi.mocked(request);
let channel: Stream;
class Stream extends EventTarget {
  static OPEN = 1;
  readyState = 1;
  constructor() {
    super();
    channel = this;
  }
  close() {}
  send(name: string, data: object) {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", Stream);
  localStorage.clear();
  apiFetch.mockReset();
  initSync({ cursor: "test:1", full: true, entries: { [key]: { value: "[]", updatedAt: 10 } } });
});

afterEach(() => {
  stopSync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("no polling on a healthy stream, deduplicated focus and visibility, incremental startup", async () => {
  await vi.advanceTimersByTimeAsync(90000);
  expect(apiFetch).not.toHaveBeenCalled();
  apiFetch.mockResolvedValueOnce({ cursor: "test:2", full: false, entries: { [key]: { value: "[1]", updatedAt: 20 } } });
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(apiFetch).toHaveBeenCalledExactlyOnceWith("/api/data?since=test%3A1");
  expect(localStorage.getItem(key)).toBe("[1]");
  await bootstrap();
  expect(apiFetch).toHaveBeenLastCalledWith("/api/bootstrap?since=test%3A2");
});

test("edits during an in-flight write survive its receipt and self events do not fetch data", async () => {
  let resolve!: (value: unknown) => void;
  apiFetch.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  localStorage.setItem(key, "[1]");
  await vi.advanceTimersByTimeAsync(801);
  const { clientId } = apiFetch.mock.calls[0][1]!.body as { clientId: string };
  channel.send("data-changed", { clientId });
  localStorage.setItem(key, "[2]");
  const updatedAt = Date.now() + 10000;
  resolve({ before: "test:1", cursor: "test:2", results: { [key]: { accepted: true, updatedAt } } });
  apiFetch.mockResolvedValueOnce({ before: "test:2", cursor: "test:3", results: { [key]: { accepted: true, updatedAt: updatedAt + 1 } } });
  await vi.advanceTimersByTimeAsync(2000);
  expect(apiFetch).toHaveBeenCalledTimes(2);
  expect((apiFetch.mock.calls[1][1]!.body as { entries: unknown }).entries).toEqual([{ key, value: "[2]", updatedAt: updatedAt + 1 }]);
  expect(localStorage.getItem("wizard-pending:" + key)).toBeNull();
});

test("offline edits retry after restart and stale writes adopt the newer server value", async () => {
  stopSync();
  trackOfflineEdits();
  localStorage.setItem(key, "[3]");
  apiFetch.mockRejectedValueOnce(new Error("offline"));
  const data = { cursor: "test:1", full: false, entries: {} };
  initSync(data);
  await vi.advanceTimersByTimeAsync(1000);
  expect(localStorage.getItem("wizard-pending:" + key)).toBeTruthy();
  stopSync();
  apiFetch.mockResolvedValueOnce({ before: "test:1", cursor: "test:1",
    results: { [key]: { accepted: false, updatedAt: Date.now() + 20, value: "[4]" } } });
  initSync(data);
  await vi.advanceTimersByTimeAsync(1000);
  expect(localStorage.getItem(key)).toBe("[4]");
});

test("a synced empty library stays empty and damaged data is preserved", async () => {
  localStorage.setItem("wizard-schedule-snippets", "[]");
  await prepareSnippets();
  expect(localStorage.getItem("wizard-schedule-snippets")).toBe("[]");
  localStorage.setItem("wizard-schedule-snippets", "invalid");
  await expect(prepareSnippets()).rejects.toThrow();
  expect(localStorage.getItem("wizard-schedule-snippets")).toBe("invalid");
});
