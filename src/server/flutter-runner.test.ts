import { describe, expect, it } from "vitest";
import { isReloadSafe, parseEnv, safeRelative } from "./flutter-runner";

describe("local run paths", () => {
  it("accepts project files and refuses anything that escapes the folder", () => {
    expect(safeRelative("lib/main.dart")).toBe("lib/main.dart");
    expect(safeRelative("pubspec.yaml")).toBe("pubspec.yaml");
    expect(safeRelative("assets/images/a.png")).toBe("assets/images/a.png");
    for (const bad of ["../x", "lib/../../x", "/etc/passwd", "web/index.html", "lib/a\0.dart", "..\\x", "pubspec.yaml/../../x"]) expect(safeRelative(bad)).toBeNull();
  });
});

describe("hot reload vs restart", () => {
  it("reloads only the files whose build code a reload re-runs", () => {
    for (const ok of ["lib/features/home/presentation/home_screen.dart", "lib/shared/widgets/synced_text.dart", "lib/core/theme/app_theme.dart", "lib/app.dart"]) expect(isReloadSafe(ok)).toBe(true);
    for (const restart of ["lib/core/router/app_router.dart", "lib/shared/state/app_state.dart", "lib/main.dart", "lib/features/home/application/home_actions.dart", "pubspec.yaml"]) expect(isReloadSafe(restart)).toBe(false);
  });
});

describe("run env (--dart-define values)", () => {
  it("accepts upper-case keys with text values and refuses the rest", () => {
    expect(parseEnv(undefined)).toEqual({});
    expect(parseEnv({ API_TOKEN: "Bearer x" })).toEqual({ API_TOKEN: "Bearer x" });
    for (const bad of [[], "x", { api: "x" }, { "A B": "x" }, { A: 1 }, { A: "a\nb" }, { A: "x".repeat(2001) }]) expect(parseEnv(bad)).toBeNull();
  });
});
