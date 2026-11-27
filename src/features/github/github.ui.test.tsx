// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSampleProject } from "@/core/document";
import { useEditorStore } from "@/features/editor/store";
import { AuthGate } from "./AuthGate";
import { UserMenu } from "./UserMenu";
import { GitHubDialog } from "./GitHubDialog";
import { buildPushFiles } from "./push-files";

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const store = () => useEditorStore.getState();
const reply = (data: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status }));

type Route = (url: string, init?: RequestInit) => Promise<Response> | undefined;
function mockFetch(...routes: Route[]) {
  const calls: { url: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    for (const route of routes) {
      const r = route(url, init);
      if (r) return r;
    }
    return reply({ error: `unexpected ${url}` }, 500);
  });
  return calls;
}
const signedIn = { mode: "optional", configured: true, user: { login: "octo", name: null, avatar: "" } };

const memoryStorage = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage;
};

beforeEach(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("sessionStorage", memoryStorage());
  act(() => store().loadProject(createSampleProject()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Push to GitHub dialog", () => {
  it("explains a missing server configuration", async () => {
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "optional", configured: false, user: null }) : undefined));
    render(<GitHubDialog open onClose={() => {}} />);
    expect(await screen.findByText(/GitHub is not set up on this server/)).toBeTruthy();
  });

  it("offers sign-in when configured but signed out", async () => {
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "optional", configured: true, user: null }) : undefined));
    render(<GitHubDialog open onClose={() => {}} />);
    const link = (await screen.findByText("Sign in with GitHub")) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/auth/github/login");
    fireEvent.click(link);
    expect(sessionStorage.getItem("studio-github-reopen")).toBe("1");
  });

  it("creates a repository and pushes the project, then remembers the link", async () => {
    const calls = mockFetch(
      (u) => (u === "/api/auth/session" ? reply(signedIn) : undefined),
      (u) => (u === "/api/github/repos" && calls.at(-1)?.body === undefined ? reply({ repos: [] }) : undefined),
      (u, init) => (u === "/api/github/repos" && init?.method === "POST" ? reply({ repo: { fullName: "octo/app", private: true, defaultBranch: "main" } }, 201) : undefined),
      (u) => (u === "/api/github/push" ? reply({ commitSha: "abc", url: "https://github.com/octo/app/commit/abc", branch: "main", added: 5, changed: 0, removed: 0 }) : undefined),
    );
    render(<GitHubDialog open onClose={() => {}} />);
    await screen.findByText(/Signed in as/);
    const trigger = screen.getByLabelText("Repository");
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("option", { name: /New repository/ }));
    fireEvent.change(screen.getByLabelText("New repository name"), { target: { value: "app" } });
    fireEvent.click(screen.getByRole("button", { name: "Push" }));
    expect(await screen.findByText(/5 new, 0 changed, 0 removed/)).toBeTruthy();

    const create = calls.find((c) => c.url === "/api/github/repos" && c.body !== undefined);
    expect(create?.body).toEqual({ name: "app", private: true });
    const push = calls.find((c) => c.url === "/api/github/push")?.body as { repo: string; branch: string; message: string; files: { path: string }[] };
    expect(push).toMatchObject({ repo: "octo/app", branch: "main", message: "Update from Flutter UI Studio" });
    expect(push.files.map((f) => f.path)).toEqual(expect.arrayContaining(["pubspec.yaml", "lib/main.dart", ".studio/project.json"]));
    expect(JSON.parse(localStorage.getItem(`studio-github:${store().history.present.id}`) ?? "null")).toEqual({ repo: "octo/app", branch: "main" });
  });

  it("shows a GitHub error instead of failing silently", async () => {
    mockFetch(
      (u) => (u === "/api/auth/session" ? reply(signedIn) : undefined),
      (u) => (u === "/api/github/repos" ? reply({ repos: [{ fullName: "octo/app", private: false, defaultBranch: "main" }] }) : undefined),
      (u) => (u.startsWith("/api/github/branches") ? reply({ names: ["main"], defaultBranch: "main" }) : undefined),
      (u) => (u === "/api/github/push" ? reply({ error: "Resource not accessible by integration" }, 403) : undefined),
    );
    localStorage.setItem(`studio-github:${store().history.present.id}`, JSON.stringify({ repo: "octo/app", branch: "main" }));
    render(<GitHubDialog open onClose={() => {}} />);
    const push = await screen.findByRole("button", { name: "Push" });
    await waitFor(() => expect((push as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(push);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Resource not accessible/);
  });
});

describe("Push dialog: pull request and large accounts", () => {
  const link = () => localStorage.setItem(`studio-github:${store().history.present.id}`, JSON.stringify({ repo: "octo/app", branch: "feature/ui" }));
  const base = [
    (u: string) => (u === "/api/auth/session" ? reply(signedIn) : undefined),
    (u: string) => (u === "/api/github/repos" ? reply({ repos: [{ fullName: "octo/app", private: false, defaultBranch: "main" }] }) : undefined),
    (u: string) => (u.startsWith("/api/github/branches") ? reply({ names: ["main", "feature/ui"], defaultBranch: "main" }) : undefined),
    (u: string) => (u === "/api/github/push" ? reply({ commitSha: "abc", url: "https://github.com/octo/app/commit/abc", branch: "feature/ui", added: 1, changed: 0, removed: 0 }) : undefined),
  ];
  const ready = async () => {
    const push = await screen.findByRole("button", { name: "Push" });
    await waitFor(() => expect((push as HTMLButtonElement).disabled).toBe(false));
    return push;
  };

  it("offers a pull request only off the default branch, defaults the title to the commit message and shows the link", async () => {
    const calls = mockFetch(...base, (u) => (u === "/api/github/pull-request" ? reply({ number: 12, url: "https://github.com/octo/app/pull/12", existing: false }, 201) : undefined));
    link();
    render(<GitHubDialog open onClose={() => {}} />);
    const push = await ready();
    fireEvent.click(screen.getByLabelText(/Open a pull request into main/));
    expect((screen.getByLabelText("Pull request title") as HTMLInputElement).value).toBe("Update from Flutter UI Studio");
    fireEvent.change(screen.getByLabelText("Pull request description"), { target: { value: "Details" } });
    fireEvent.click(push);
    const a = (await screen.findByRole("link", { name: /Opened pull request #12/ })) as HTMLAnchorElement;
    expect(a.getAttribute("href")).toBe("https://github.com/octo/app/pull/12");
    expect(calls.find((c) => c.url === "/api/github/pull-request")?.body).toEqual({ repo: "octo/app", head: "feature/ui", base: "main", title: "Update from Flutter UI Studio", body: "Details" });
  });

  it("does not offer it on the default branch, and keeps the push result when the pull request fails", async () => {
    mockFetch(...base, (u) => (u === "/api/github/pull-request" ? reply({ error: "There is nothing to open a pull request for" }, 422) : undefined));
    localStorage.setItem(`studio-github:${store().history.present.id}`, JSON.stringify({ repo: "octo/app", branch: "main" }));
    const first = render(<GitHubDialog open onClose={() => {}} />);
    await ready();
    expect(screen.queryByLabelText(/Open a pull request/)).toBeNull();
    first.unmount();

    link();
    render(<GitHubDialog open onClose={() => {}} />);
    const push = await ready();
    fireEvent.click(screen.getByLabelText(/Open a pull request into main/));
    fireEvent.click(push);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Pushed, but the pull request could not be opened: There is nothing/);
    expect(screen.getByText(/1 new/)).toBeTruthy();
  });

  it("filters a long repository list, keeps the selection, and says when the list was cut", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ fullName: `octo/proj-${i}`, private: false, defaultBranch: "main" }));
    mockFetch((u) => (u === "/api/auth/session" ? reply(signedIn) : undefined), (u) => (u === "/api/github/repos" ? reply({ repos: many, truncated: true }) : undefined));
    render(<GitHubDialog open onClose={() => {}} />);
    expect(await screen.findByText(/Only the 30 most recently pushed repositories are listed/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter repositories"), { target: { value: "proj-2" } });
    const trigger = screen.getByLabelText("Repository");
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(trigger);
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(expect.arrayContaining(["octo/proj-2", "octo/proj-25"]));
    expect(options.some((o) => o.textContent === "octo/proj-3")).toBe(false);
  });
});

describe("AuthGate", () => {
  it("lets the editor through unless sign-in is required and nobody is signed in", async () => {
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "optional", configured: false, user: null }) : undefined));
    const { unmount } = render(<AuthGate>editor</AuthGate>);
    expect(await screen.findByText("editor")).toBeTruthy();
    unmount();

    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "required", configured: true, user: null }) : undefined));
    const gated = render(<AuthGate>editor</AuthGate>);
    expect(await screen.findByRole("heading", { level: 1, name: "Flutter UI Studio" })).toBeTruthy();
    const cta = screen.getByRole("link", { name: /Continue with GitHub/ });
    expect(cta.getAttribute("href")).toBe("/api/auth/github/login");
    expect(screen.getByText(/creates your account the first time/)).toBeTruthy();
    expect(screen.queryByText("editor")).toBeNull();
    gated.unmount();

    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "required", configured: true, user: { login: "o", name: null, avatar: "" } }) : undefined));
    render(<AuthGate>editor</AuthGate>);
    expect(await screen.findByText("editor")).toBeTruthy();
  });

  it("explains the setup when sign-in is required but GitHub is not configured", async () => {
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "required", configured: false, user: null }) : undefined));
    render(<AuthGate>editor</AuthGate>);
    expect(await screen.findByRole("heading", { name: /not set up/ })).toBeTruthy();
    expect(screen.getByText("GITHUB_CLIENT_SECRET")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Continue with GitHub/ })).toBeNull();
  });

  it("shows why the sign-in failed when the callback sends the user back with an error, and cleans the address", async () => {
    window.history.replaceState(null, "", "/?github=denied");
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "required", configured: true, user: null }) : undefined));
    render(<AuthGate>editor</AuthGate>);
    expect((await screen.findByRole("alert")).textContent).toMatch(/cancelled/);
    expect(window.location.search).toBe("");
    window.history.replaceState(null, "", "/");
  });

  it("opens the editor when the session endpoint cannot be reached", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    render(<AuthGate>editor</AuthGate>);
    expect(await screen.findByText("editor")).toBeTruthy();
  });
});

describe("push files", () => {
  it("contains the generated project, the document for the round trip and nothing outside a studio project", async () => {
    const plan = await buildPushFiles(createSampleProject());
    const paths = plan.files.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["pubspec.yaml", "lib/main.dart", ".studio/project.json"]));
    expect(paths.every((p) => p === "pubspec.yaml" || p === "README.md" || p === "flutter_ui_studio_manifest.json" || /^(lib|test|assets\/images|\.studio)\//.test(p))).toBe(true);
    expect(JSON.parse(plan.files.find((f) => f.path === ".studio/project.json")?.content ?? "{}")).toMatchObject({ schemaVersion: 1 });
  });
});

describe("UserMenu", () => {
  const withUser = (avatar = "") => mockFetch((u) => (u === "/api/auth/session" ? reply({ ...signedIn, user: { login: "octo", name: "Octo Cat", avatar } }) : undefined), (u) => (u === "/api/auth/logout" ? reply({ ok: true }) : undefined));

  it("renders nothing when signed out", async () => {
    mockFetch((u) => (u === "/api/auth/session" ? reply({ mode: "optional", configured: true, user: null }) : undefined));
    const { container } = render(<UserMenu />);
    await act(async () => {});
    expect(container.textContent).toBe("");
  });

  it("opens a menu with the profile link and asks before signing out", async () => {
    const calls = withUser();
    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: /Account: octo/ }));
    const profile = await screen.findByRole("menuitem", { name: /View GitHub profile/ });
    expect(profile.getAttribute("href")).toBe("https://github.com/octo");
    expect(profile.getAttribute("target")).toBe("_blank");
    expect(profile.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("@octo")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /Sign out/ }));
    expect(await screen.findByText("Your projects stay in this browser.")).toBeTruthy();
    expect(calls.some((c) => c.url === "/api/auth/logout")).toBe(false);
  });

  it("falls back to initials when the avatar fails", async () => {
    withUser("https://example.test/a.png");
    const { container } = render(<UserMenu />);
    await screen.findByRole("button", { name: /Account: octo/ });
    const img = container.querySelector("img");
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Oc");
  });
});
