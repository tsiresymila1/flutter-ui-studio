"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { removeNativeFile, setMobile, setNativeFile } from "@/core/commands";
import type { MobilePermission } from "@/core/document/types";
import { runInline } from "@/features/editor/actions";
import { selectDoc, useEditorStore } from "@/features/editor/store";
import { PanelHeader } from "@/shared/ui";

const GROUPS: { label: string; permissions: { id: MobilePermission; label: string; android: string; ios: string; description: string }[] }[] = [
  {
    label: "Network",
    permissions: [
      { id: "internet", label: "Internet", android: "android.permission.INTERNET", ios: "—", description: "Connect to the network (most apps need this)." },
      { id: "networkState", label: "Network state", android: "android.permission.ACCESS_NETWORK_STATE", ios: "—", description: "Check if the device is online." },
      { id: "wifi", label: "Wi-Fi state", android: "android.permission.ACCESS_WIFI_STATE", ios: "—", description: "Read Wi-Fi connection info." },
      { id: "bluetooth", label: "Bluetooth", android: "android.permission.BLUETOOTH", ios: "NSBluetoothAlwaysUsageDescription", description: "Connect to Bluetooth devices." },
      { id: "bluetoothScan", label: "Bluetooth scan", android: "android.permission.BLUETOOTH_SCAN", ios: "NSBluetoothAlwaysUsageDescription", description: "Discover nearby Bluetooth devices (Android 12+)." },
      { id: "bluetoothConnect", label: "Bluetooth connect", android: "android.permission.BLUETOOTH_CONNECT", ios: "NSBluetoothAlwaysUsageDescription", description: "Connect to discovered Bluetooth devices (Android 12+)." },
      { id: "nfc", label: "NFC", android: "android.permission.NFC", ios: "NFCReaderUsageDescription", description: "Read NFC tags." },
      { id: "nearbyDevices", label: "Nearby devices", android: "android.permission.NEARBY_WIFI_DEVICES", ios: "NSLocalNetworkUsageDescription", description: "Discover and connect to nearby devices (Android 13+)." },
    ],
  },
  {
    label: "Camera & media",
    permissions: [
      { id: "camera", label: "Camera", android: "android.permission.CAMERA", ios: "NSCameraUsageDescription", description: "Take photos and record video." },
      { id: "photos", label: "Photos", android: "android.permission.READ_MEDIA_IMAGES", ios: "NSPhotoLibraryUsageDescription", description: "Pick images from the photo library." },
      { id: "microphone", label: "Microphone", android: "android.permission.RECORD_AUDIO", ios: "NSMicrophoneUsageDescription", description: "Record audio." },
      { id: "recordAudio", label: "Record audio (alt)", android: "android.permission.RECORD_AUDIO", ios: "NSMicrophoneUsageDescription", description: "Record audio (duplicate of microphone, kept for compatibility)." },
    ],
  },
  {
    label: "Location",
    permissions: [
      { id: "location", label: "Location (fine)", android: "android.permission.ACCESS_FINE_LOCATION", ios: "NSLocationWhenInUseUsageDescription", description: "Access precise location while the app is in use." },
      { id: "locationBackground", label: "Location (background)", android: "android.permission.ACCESS_BACKGROUND_LOCATION", ios: "NSLocationAlwaysAndWhenInUseUsageDescription", description: "Access location even when the app is in the background." },
    ],
  },
  {
    label: "Personal data",
    permissions: [
      { id: "contacts", label: "Contacts", android: "android.permission.READ_CONTACTS", ios: "NSContactsUsageDescription", description: "Read the user's contacts." },
      { id: "calendar", label: "Calendar", android: "android.permission.READ_CALENDAR", ios: "NSCalendarsUsageDescription", description: "Read calendar events." },
      { id: "sms", label: "SMS", android: "android.permission.RECEIVE_SMS", ios: "—", description: "Receive SMS messages." },
      { id: "phone", label: "Phone state", android: "android.permission.READ_PHONE_STATE", ios: "—", description: "Read phone state and identity." },
      { id: "callLog", label: "Call log", android: "android.permission.READ_CALL_LOG", ios: "—", description: "Read the call log." },
    ],
  },
  {
    label: "Sensors & hardware",
    permissions: [
      { id: "biometric", label: "Biometric", android: "android.permission.USE_BIOMETRIC", ios: "NSFaceIDUsageDescription", description: "Use fingerprint or face recognition." },
      { id: "bodySensors", label: "Body sensors", android: "android.permission.BODY_SENSORS", ios: "NSHealthShareUsageDescription", description: "Access heart rate and other body sensors." },
      { id: "activityRecognition", label: "Activity recognition", android: "android.permission.ACTIVITY_RECOGNITION", ios: "NSMotionUsageDescription", description: "Recognize physical activity (walking, running)." },
      { id: "sensors", label: "Sensors", android: "android.permission.BODY_SENSORS", ios: "NSMotionUsageDescription", description: "Access accelerometer and gyroscope." },
      { id: "vibrate", label: "Vibrate", android: "android.permission.VIBRATE", ios: "—", description: "Control vibration." },
      { id: "usb", label: "USB", android: "android.permission.USB_PERMISSION", ios: "—", description: "Connect to USB devices." },
    ],
  },
  {
    label: "System",
    permissions: [
      { id: "notification", label: "Notifications", android: "android.permission.POST_NOTIFICATIONS", ios: "UIBackgroundModes: remote-notification", description: "Send push and local notifications." },
      { id: "storage", label: "Storage", android: "android.permission.READ_EXTERNAL_STORAGE", ios: "NSPhotoLibraryUsageDescription", description: "Read files from external storage (legacy)." },
      { id: "foregroundService", label: "Foreground service", android: "android.permission.FOREGROUND_SERVICE", ios: "UIBackgroundModes: audio", description: "Run a foreground service (music, navigation)." },
    ],
  },
];

/** Mobile app identity, SDK versions, permissions and hand-written native files. */
export function MobilePanel() {
  const doc = useEditorStore(selectDoc);
  const mobile = doc.mobile ?? {};
  const [draftPath, setDraftPath] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [showAll, setShowAll] = useState(false);

  const commit = (next: typeof mobile) => runInline((d) => setMobile(d, next));
  const togglePermission = (id: MobilePermission, on: boolean) => {
    const set = new Set(mobile.permissions ?? []);
    if (on) set.add(id);
    else set.delete(id);
    commit({ ...mobile, permissions: [...set] });
  };
  const active = new Set(mobile.permissions ?? []);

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
          <h3 className="mb-1 text-xs font-semibold">Identity &amp; SDK</h3>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              App id
              <input className="studio-input h-7 text-[11px]" placeholder="com.example.myapp" value={mobile.appId ?? ""} onChange={(e) => commit({ ...mobile, appId: e.target.value.trim() || undefined })} />
            </label>
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              Version
              <input className="studio-input h-7 text-[11px]" placeholder="1.0.0" value={mobile.version ?? ""} onChange={(e) => commit({ ...mobile, version: e.target.value.trim() || undefined })} />
            </label>
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              minSdk
              <input type="number" min={16} max={35} className="studio-input h-7 text-[11px]" placeholder="21" value={mobile.minSdk ?? ""} onChange={(e) => commit({ ...mobile, minSdk: e.target.value ? Number(e.target.value) : undefined })} />
            </label>
            <label className="grid gap-0.5 text-[10px] text-[var(--studio-muted)]">
              targetSdk
              <input type="number" min={16} max={35} className="studio-input h-7 text-[11px]" placeholder="34" value={mobile.targetSdk ?? ""} onChange={(e) => commit({ ...mobile, targetSdk: e.target.value ? Number(e.target.value) : undefined })} />
            </label>
          </div>
          {(mobile.minSdk || mobile.targetSdk) && (
            <p className="mt-1 text-[10px] text-[var(--studio-muted)]">
              Exported into <code>android/app/build.gradle</code>.
            </p>
          )}
        </section>

        <section className="mb-4">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-xs font-semibold">Permissions ({active.size}/{GROUPS.reduce((n, g) => n + g.permissions.length, 0)})</h3>
            <button type="button" className="studio-btn studio-btn-border h-6 px-2 text-[10px]" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show active only" : "Show all"}</button>
          </div>
          <div className="grid gap-2">
            {GROUPS.map((group) => {
              const shown = showAll ? group.permissions : group.permissions.filter((p) => active.has(p.id));
              if (shown.length === 0) return null;
              return (
                <div key={group.label}>
                  <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--studio-muted)]">{group.label}</p>
                  <div className="grid gap-0.5">
                    {shown.map((p) => (
                      <label key={p.id} className="flex items-start justify-between gap-2 rounded px-1 py-0.5 text-[11px] hover:bg-[var(--studio-accent-soft)]">
                        <span>
                          <span className="block font-medium">{p.label}</span>
                          <span className="block text-[9px] leading-tight text-[var(--studio-muted)]">{p.description}</span>
                          <code className="block text-[8px] text-[var(--studio-muted)]">{p.android}</code>
                        </span>
                        <input
                          type="checkbox"
                          className="mt-1 shrink-0"
                          aria-label={`${p.label} permission`}
                          checked={active.has(p.id)}
                          onChange={(e) => togglePermission(p.id, e.target.checked)}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {active.size > 0 && (
            <p className="mt-1 text-[10px] text-[var(--studio-muted)]">
              Exported into <code>AndroidManifest.xml</code> + <code>Info.plist</code>.
            </p>
          )}
        </section>

        <section>
          <h3 className="mb-1 text-xs font-semibold">Native files (android/ · ios/)</h3>
          <p className="mb-2 text-[11px] text-[var(--studio-muted)]">
            Edit any file as-is (minSdk, gradle config, plist keys…). <code>flutter create .</code> keeps them.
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
