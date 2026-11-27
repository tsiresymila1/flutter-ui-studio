import { describe, expect, it } from "vitest";
import { GitHubClient, GitHubError, type Fetch } from "./client";
import { readStudioProject } from "./open";

/** Serves files of one repository through the contents API's raw media type. */
function contents(files: Record<string, Buffer | string>, opts: { fail?: string; size?: Record<string, number> } = {}) {
  const asked: string[] = [];
  const fetchImpl: Fetch = async (url, init) => {
    const m = /\/contents\/([^?]+)\?ref=(.+)$/.exec(url);
    if (!m) return Response.json({ message: "unexpected" }, { status: 500 });
    const path = decodeURIComponent(m[1]).replace(/%2F/g, "/");
    asked.push(path);
    expect((init?.headers as Record<string, string>).Accept).toBe("application/vnd.github.raw+json");
    if (path === opts.fail) return Response.json({ message: "boom" }, { status: 500 });
    const file = files[path];
    if (file === undefined) return Response.json({ message: "Not Found" }, { status: 404 });
    return new Response(typeof file === "string" ? file : new Uint8Array(file));
  };
  return { client: new GitHubClient("t", fetchImpl), asked };
}

const manifest = (assets: unknown[]) => JSON.stringify({ assets });

describe("readStudioProject", () => {
  it("returns the document text and the images the manifest lists, as base64", async () => {
    const png = Buffer.from([137, 80, 78, 71, 1, 2, 3, 255]);
    const { client } = contents({
      ".studio/project.json": '{"name":"P"}',
      "flutter_ui_studio_manifest.json": manifest([{ id: "ast_1", path: "assets/images/a.png", mimeType: "image/png" }]),
      "assets/images/a.png": png,
    });
    const result = await readStudioProject(client, "o/r", "main");
    expect(result).toEqual({ document: '{"name":"P"}', assets: [{ id: "ast_1", mimeType: "image/png", base64: png.toString("base64") }], missing: [] });
  });

  it("is null when the branch holds no studio project", async () => {
    const { client } = contents({ "lib/main.dart": "x" });
    expect(await readStudioProject(client, "o/r", "main")).toBeNull();
  });

  it("reports missing images and never reads a path outside assets/images/", async () => {
    const { client, asked } = contents({
      ".studio/project.json": "{}",
      "flutter_ui_studio_manifest.json": manifest([{ id: "a", path: "assets/images/gone.png", mimeType: "image/png" }]),
    });
    expect((await readStudioProject(client, "o/r", "main"))?.missing).toEqual(["assets/images/gone.png"]);
    const evil = contents({
      ".studio/project.json": "{}",
      "flutter_ui_studio_manifest.json": manifest([{ id: "a", path: "../.env", mimeType: "image/png" }, { id: "b", path: ".github/workflows/x.yml", mimeType: "image/png" }]),
      ".env": "SECRET",
    });
    const result = await readStudioProject(evil.client, "o/r", "main");
    expect(result).toMatchObject({ assets: [], missing: [] });
    expect(evil.asked).toEqual([".studio/project.json", "flutter_ui_studio_manifest.json"]);
    expect(asked).toContain("assets/images/gone.png");
  });

  it("opens the project without images when the manifest is missing or broken, and propagates GitHub errors", async () => {
    expect(await readStudioProject(contents({ ".studio/project.json": "{}" }).client, "o/r", "main")).toMatchObject({ assets: [], missing: [] });
    expect(await readStudioProject(contents({ ".studio/project.json": "{}", "flutter_ui_studio_manifest.json": "not json" }).client, "o/r", "main")).toMatchObject({ assets: [] });
    await expect(readStudioProject(contents({}, { fail: ".studio/project.json" }).client, "o/r", "main")).rejects.toBeInstanceOf(GitHubError);
  });

  it("refuses a file larger than its cap", async () => {
    const { client } = contents({ ".studio/project.json": "x".repeat(5 * 1024 * 1024 + 1) });
    await expect(readStudioProject(client, "o/r", "main")).rejects.toMatchObject({ status: 413 });
  });
});
