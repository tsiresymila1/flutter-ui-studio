import { describe, expect, it } from "vitest";
import { createStarterProject } from "@/core/document/factory";
import { parseProject } from "@/core/document/validate";
import { generateDart } from "./generate";

describe("mobile app config export", () => {
  const result = (() => {
    const doc = createStarterProject("MyApp", "blank");
    doc.mobile = {
      appId: "com.example.myapp",
      version: "2.1.0",
      minSdk: 23,
      targetSdk: 34,
      compileSdk: 34,
      permissions: ["camera", "location", "bluetoothScan", "nfc", "calendar"],
      nativeFiles: [{ path: "android/app/proguard-rules.pro", content: "# custom proguard" }],
    };
    const parsed = parseProject(JSON.parse(JSON.stringify(doc)));
    return generateDart(parsed.ok ? parsed.value : doc, { project: true });
  })();
  const files = Object.fromEntries(result.files.map((f) => [f.path, f.content]));

  it("has no codegen errors", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("emits the manifest with the selected permissions", () => {
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain("android.permission.CAMERA");
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain("android.permission.ACCESS_FINE_LOCATION");
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain("android.permission.BLUETOOTH_SCAN");
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain("android.permission.NFC");
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain("android.permission.READ_CALENDAR");
    expect(files["android/app/src/main/AndroidManifest.xml"]).toContain('android:label="MyApp"');
  });

  it("emits build.gradle with the configured SDK versions", () => {
    expect(files["android/app/build.gradle"]).toContain("minSdk = 23");
    expect(files["android/app/build.gradle"]).toContain("targetSdk = 34");
    expect(files["android/app/build.gradle"]).toContain("compileSdk = 34");
    expect(files["android/app/build.gradle"]).toContain("com.example.myapp");
  });

  it("emits the Info.plist with usage descriptions", () => {
    expect(files["ios/Runner/Info.plist"]).toContain("NSCameraUsageDescription");
    expect(files["ios/Runner/Info.plist"]).toContain("com.example.myapp");
  });

  it("emits hand-written native files", () => {
    expect(files["android/app/proguard-rules.pro"]).toContain("# custom proguard");
  });

  it("writes the app version into the pubspec", () => {
    expect(files["pubspec.yaml"]).toContain("version: 2.1.0+1");
  });
});
