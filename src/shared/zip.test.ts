import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createZip, crc32 } from "./zip";

describe("zip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes a zip that the system unzip accepts, with names and bytes intact", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]);
    const zip = createZip([
      { path: "lib/features/home/presentation/home_screen.dart", data: "class Home {}\n// é ✓\n" },
      { path: "assets/images/logo.png", data: png },
    ]);
    // End-of-central-directory record: 2 entries.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 12, true)).toBe(2);

    const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
    const file = join(dir, "out.zip");
    writeFileSync(file, zip);
    let unzipAvailable = true;
    try {
      execFileSync("unzip", ["-tq", file]);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") unzipAvailable = false;
      else throw error;
    }
    if (unzipAvailable) {
      execFileSync("unzip", ["-qo", file, "-d", dir]);
      expect(readFileSync(join(dir, "assets/images/logo.png"))).toEqual(Buffer.from(png));
      expect(readFileSync(join(dir, "lib/features/home/presentation/home_screen.dart"), "utf8")).toContain("é ✓");
    }
  });
});
