import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findRunTarget, pairRunner, savedRunner } from "./run-target";

const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const memory = new Map<string, string>();
beforeEach(() => {
  memory.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

describe("run target", () => {
  it("prefers the studio's own server, then a paired runner, else none", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url === "/api/run" ? json(200) : Promise.reject(new Error("down")))));
    expect((await findRunTarget())?.kind).toBe("same-origin");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.startsWith("http://127.0.0.1:4455/run") ? json(200) : json(404))));
    expect(await findRunTarget()).toBeNull();
    localStorage.setItem("flutter-ui-studio.runner", JSON.stringify({ url: "http://127.0.0.1:4455", code: "abcd-1234" }));
    const t = await findRunTarget();
    expect(t?.kind).toBe("runner");
    expect(t?.headers.Authorization).toBe("Bearer abcd-1234");
  });

  it("pairs only with a runner that accepts the code, and remembers it", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/ping")) return json(200, { runner: "flutter-ui-studio" });
      return (init?.headers as Record<string, string>)?.Authorization === "Bearer good-0000" ? json(200) : json(401);
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await pairRunner("http://127.0.0.1:4455/", "bad-1111")).toContain("Wrong pairing code");
    expect(savedRunner()).toBeNull();
    expect(await pairRunner("http://127.0.0.1:4455/", " good-0000 ")).toBeNull();
    expect(savedRunner()).toEqual({ url: "http://127.0.0.1:4455", code: "good-0000" });
  });

  it("says how to start the runner when nothing answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await pairRunner("", "x-1")).toContain("dart flutter-ui-studio-runner.dart");
  });
});
