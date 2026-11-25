// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSampleProject } from "@/core/document";
import { MemoryAssetStore, exportProjectFile, parseProjectFile } from "@/core/persistence";
import { useEditorStore } from "@/features/editor/store";
import { importImageFile, setAssetStore } from "@/features/projects/asset-service";
import { base64ToBlob, blobToBase64 } from "@/shared/base64";
import { AssetsPanel } from "./AssetsPanel";

const store = () => useEditorStore.getState();
const png = (name = "logo.png", type = "image/png") => new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], name, { type });
let blobs: MemoryAssetStore;

beforeEach(() => {
  blobs = new MemoryAssetStore();
  setAssetStore(blobs);
  act(() => store().loadProject(createSampleProject()));
});
afterEach(() => {
  cleanup();
  setAssetStore(null);
});

describe("importing images", () => {
  it("stores the bytes by project and asset id and records metadata through a command", async () => {
    expect(await importImageFile(png())).toBeNull();
    const doc = store().history.present;
    expect(doc.assets).toHaveLength(1);
    expect(doc.assets[0]).toMatchObject({ name: "logo.png", mimeType: "image/png", byteSize: 7 });
    expect(await blobs.get(doc.id, doc.assets[0].id)).not.toBeNull();
    act(() => store().undo()); // metadata is undoable
    expect(store().history.present.assets).toHaveLength(0);
  });

  it("refuses non-image or unsupported files with a readable reason and stores nothing", async () => {
    expect(await importImageFile(png("a.svg", "image/svg+xml"))).toMatch(/not a PNG/);
    expect(await importImageFile(png("a.txt", "text/plain"))).toMatch(/not a PNG/);
    expect(store().history.present.assets).toHaveLength(0);
  });
});

describe("Assets panel", () => {
  it("shows an empty state, lists imported images and renames them", async () => {
    render(<AssetsPanel />);
    expect(screen.getByText("No images yet")).toBeTruthy();
    await act(async () => void (await importImageFile(png("hero.png"))));
    const input = screen.getByLabelText("Rename image hero.png") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "cover.png" } });
    fireEvent.blur(input);
    expect(store().history.present.assets[0].name).toBe("cover.png");
    expect(screen.getByText(/0 uses/)).toBeTruthy();
  });

  it("adds an Image widget showing the asset, and refuses deleting an asset that is used", async () => {
    render(<AssetsPanel />);
    await act(async () => void (await importImageFile(png("hero.png"))));
    const id = store().history.present.assets[0].id;
    fireEvent.click(screen.getByRole("button", { name: "Add hero.png to the screen" }));
    const used = JSON.stringify(store().history.present.screens);
    expect(used).toContain(`"asset":"${id}"`);
    fireEvent.click(screen.getByRole("button", { name: "Delete hero.png" }));
    expect(store().history.present.assets).toHaveLength(1);
    expect(store().notice?.message ?? "").toMatch(/used by 1 image/);
  });
});

describe("project file with images", () => {
  it("embeds image bytes, restores them on parse, and keeps the document valid", async () => {
    await importImageFile(png());
    const doc = store().history.present;
    const blob = (await blobs.get(doc.id, doc.assets[0].id)) as Blob;
    const { content } = exportProjectFile(doc, { [doc.assets[0].id]: await blobToBase64(blob) });
    const parsed = parseProjectFile(content);
    expect(parsed.ok).toBe(true);
    const restored = parsed.assetFiles?.[doc.assets[0].id];
    expect(restored).toBeTruthy();
    expect(new Uint8Array(await base64ToBlob(restored ?? "", "image/png").arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
  });

  it("still parses a project file without embedded images", () => {
    const parsed = parseProjectFile(exportProjectFile(createSampleProject()).content);
    expect(parsed.ok && parsed.assetFiles).toBeFalsy();
  });
});
