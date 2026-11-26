import { describe, expect, it } from "vitest";
import { safeRelative } from "./flutter-runner";

describe("local run paths", () => {
  it("accepts project files and refuses anything that escapes the folder", () => {
    expect(safeRelative("lib/main.dart")).toBe("lib/main.dart");
    expect(safeRelative("pubspec.yaml")).toBe("pubspec.yaml");
    expect(safeRelative("assets/images/a.png")).toBe("assets/images/a.png");
    for (const bad of ["../x", "lib/../../x", "/etc/passwd", "web/index.html", "lib/a\0.dart", "..\\x", "pubspec.yaml/../../x"]) expect(safeRelative(bad)).toBeNull();
  });
});
