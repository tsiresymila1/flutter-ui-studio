export type DevicePreset = { id: string; name: string; width: number; height: number };

export const DEVICE_PRESETS: DevicePreset[] = [
  { id: "iphone-15", name: "iPhone 15", width: 393, height: 852 },
  { id: "iphone-se", name: "iPhone SE", width: 375, height: 667 },
  { id: "pixel-8", name: "Pixel 8", width: 412, height: 915 },
  { id: "galaxy-s", name: "Galaxy S", width: 360, height: 800 },
  { id: "compact", name: "Compact", width: 320, height: 568 },
];

export const CUSTOM_DEVICE_ID = "custom";

export function matchDevice(width: number, height: number): string {
  return DEVICE_PRESETS.find((d) => d.width === width && d.height === height)?.id ?? CUSTOM_DEVICE_ID;
}

export { SAFE_AREA } from "@/core/layout/constants";
