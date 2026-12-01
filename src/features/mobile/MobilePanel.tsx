"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { removeNativeFile, setMobile, setNativeFile } from "@/core/commands";
import type { MobilePermission } from "@/core/document/types";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { PanelHeader } from "@/shared/ui";

const PERMISSIONS: { id: MobilePermission; label: string; android: string; ios: string }[] = [
  { id: "camera", label: "Camera", android: "android.permission.CAMERA", ios: "NSCameraUsageDescription" },
  { id: "photos", label: "Photos", android: "android.permission.READ_MEDIA_IMAGES", ios: "NSPhotoLibraryUsageDescription" },
  { id: "location", label: "Location", android: "android.permission.ACCESS_FINE_LOCATION", ios: "NSLocationWhenInUseUsageDescription" },
  { id: "notification", label: "Notifications", android: "android.permission.POST_NOTIFICATIONS", ios: "UIBackgroundModes: remote-notification" },
  { id: "microphone", label: "Microphone", android: "android.permission.RECORD_AUDIO", ios: "NSMicrophoneUsageDescription" },
  { id: "contacts", label: "Contacts", android: "android.permission.READ_CONTACTS", ios: "NSContactsUsageDescription" },
  { id: "storage", label: "Storage", android: "android.permission.READ_EXTERNAL_STORAGE", ios: "NSPhotoLibraryUsageDescription" },
  { id: "internet", label: "Internet", android: "android.permission.INTERNET", ios: "—" },
  { id: "biometric", label: "Biometric", android: "android.permission.USE_BIOMETRIC", ios: "NSFaceIDUsageDescription" },
];

/** Mobile app identity, permissions and hand-written native files (android/ and ios/). */
export function MobilePanel() {
  const doc = useEditorStore(selectDoc);
  const mobile = doc.mobile ?? {};
  const [draftPath, setDraftPath] = useState("");
  const [draftContent, setDraftContent] = useState("");

  const commit = (next: typeof mobile) => runInline((d) => setMobile(d, next));
  const togglePermission = (id: MobilePermission, on: boolean) => {
    const set = new Set(mobile.permissions ?? []);
    if (on) set.add(id);
    else set.delete(id);
    commit({ ...mobile, permissions: [...set] });
  };

  const addFile = () => {
    const path = draftPath.trim();
    if (!path || !draftContent.trim()) return;
    runInline((d) => setNativeFile(d, path, draftContent));
    setDraftPath("");
    setDraftContent("");
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Mobile app" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <section className="mb-4">
          <h3 className="mb-1 text-xs font-semibold">Identity</h3>
          <div className="grid gap-1.5">
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              App id (package / bundle)
              <input className="studio-input h-7 text-[11px]" placeholder="com.example.myapp" value={mobile.appId ?? ""} onChange={(e) => commit({ ...mobile, appId: e.target.value.trim() || undefined })} />
            </label>
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              Version
              <input className="studio-input h-7 text-[11px]" placeholder="1.0.0" value={mobile.version ?? ""} onChange={(e) => commit({ ...mobile, version: e.target.value.trim() || undefined })} />
            </label>
          </div>
        </section>

        <section className="mb-4">
          <h3 className="mb-1 text-xs font-semibold">Permissions</h3>
          <div className="grid gap-1">
            {PERMISSIONS.map((p) => (
              <label key={p.id} className="flex items-center justify-between gap-2 text-xs">
                <span>{p.label}</span>
                <input
                  type="checkbox"
                  aria-label={`${p.label} permission`}
                  checked={(mobile.permissions ?? []).includes(p.id)}
                  onChange={(e) => togglePermission(p.id, e.target.checked)}
                />
              </label>
            ))}
          </div>
          {(mobile.permissions ?? []).length > 0 && (
            <p className="mt-1 text-[10px] text-[var(--studio-muted)]">
              Exported into <code>AndroidManifest.xml</code> and <code>Info.plist</code> when the project is created.
            </p>
          )}
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold">Native files (android/ · ios/)</h3>
          <p className="mb-2 text-[11px] text-[var(--studio-muted)]">
            Files placed into the export as-is, like FlutterFlow&apos;s native code editor. <code>flutter create .</code> keeps them.
          </p>
          <div className="grid gap-1.5">
            {(mobile.nativeFiles ?? []).map((file) => (
              <div key={file.path} className="rounded border border-[var(--studio-border)] p-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <code className="text-[10px] font-semibold">{file.path}</code>
                  <div className="flex items-center gap-1">
                    <button type="button" className="studio-btn studio-icon-btn h-5 w-5" aria-label={`Edit ${file.path}`} onClick={() => { setDraftPath(file.path); setDraftContent(file.content); }}>
                      <Plus size={11} aria-hidden />
                    </button>
                    <button type="button" className="studio-btn studio-icon-btn h-5 w-5" aria-label={`Remove ${file.path}`} onClick={() => runInline((d) => removeNativeFile(d, file.path))}>
                      <Trash2 size={11} aria-hidden />
                    </button>
                  </div>
                </div>
                <textarea
                  className="studio-input h-24 resize-none font-mono text-[10px]"
                  aria-label={`Content of ${file.path}`}
                  value={file.content}
                  onChange={(e) => runInline((d) => setNativeFile(d, file.path, e.target.value))}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 grid gap-1.5 rounded border border-dashed border-[var(--studio-border)] p-2">
            <input className="studio-input h-7 text-[11px]" placeholder="android/app/build.gradle" aria-label="New native file path" value={draftPath} onChange={(e) => setDraftPath(e.target.value)} />
            <textarea className="studio-input h-20 resize-none font-mono text-[10px]" placeholder="// file content" aria-label="New native file content" value={draftContent} onChange={(e) => setDraftContent(e.target.value)} />
            <button type="button" className="studio-btn studio-btn-primary h-7 justify-center text-[11px]" onClick={addFile}>Add file</button>
          </div>
        </section>
      </div>
    </div>
  );
}
