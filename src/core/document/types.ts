import type { PropsMap, WidgetType } from "./props";
import type { ScaffoldConfig } from "./scaffold";
import type { FunctionDefinition } from "./functions";
import type { DependencyDefinition } from "./dependencies";
import type { ConnectionDefinition } from "./connections";
import type { CustomWidgetDefinition } from "./custom-widgets";
import type { StateDefinition } from "./state";
import type { PropElse, PropRules, Visibility } from "./conditional";
import type { ResponsiveConfig } from "./responsive";
import type { PageTransition, WidgetAnimation } from "./animation";

export type NodeEditorMeta = { name?: string; locked?: boolean; hidden?: boolean };

type NodeBase = {
  id: string;
  children: WidgetNode[];
  /** Authoring metadata. Never emitted to Dart. */
  editor?: NodeEditorMeta;
  /** The widget is shown only while this holds (conditional UI); `else` says whether it is removed or keeps its space. */
  visibleWhen?: Visibility;
  /** Per prop path: `when <condition> → value` rules, first match wins; the prop's own value is the default. */
  propRules?: PropRules;
  /** Explicit value per prop path when no rule matches; absent = the prop's own value. */
  propElse?: PropElse;
  /** Responsive layouts: per-breakpoint visibility and prop overrides (the props are the mobile values). */
  responsive?: ResponsiveConfig;
  /** Entrance animation played when the widget first appears. */
  animation?: WidgetAnimation;
};

export type KnownNode<T extends WidgetType = WidgetType> = T extends WidgetType
  ? NodeBase & { type: T; props: PropsMap[T] }
  : never;

/**
 * A node whose `type` is not in the registry. Preserved losslessly: `raw` holds every
 * original key except `id`, `type`, `children`, `editor`.
 */
export type UnsupportedNode = NodeBase & {
  type: "Unsupported";
  originalType: string;
  raw: Record<string, unknown>;
};

export type WidgetNode = KnownNode | UnsupportedNode;

export type NodeOfType<T extends WidgetType> = Extract<WidgetNode, { type: T }>;

/** `darkValue`: the color in dark mode (the token then follows the theme brightness). */
export type ColorToken = { id: string; name: string; value: string; darkValue?: string };
export type TextStyleToken = {
  id: string;
  name: string;
  style: Omit<import("./values").TextStyleProps, "tokenId">;
};
export type RoleOverrides = Partial<Record<import("./values").ColorRole, string>>;
export type MobilePermission =
  | "internet" | "networkState" | "camera" | "photos" | "location" | "locationBackground"
  | "notification" | "microphone" | "contacts" | "storage" | "biometric" | "bluetooth"
  | "bluetoothScan" | "bluetoothConnect" | "wifi" | "nfc" | "vibrate" | "calendar"
  | "sms" | "phone" | "callLog" | "sensors" | "recordAudio" | "bodySensors"
  | "activityRecognition" | "nearbyDevices" | "usb" | "foregroundService";
export type NativeFile = { path: string; content: string };
export type MobileConfig = {
  /** Android application id / iOS bundle id (e.g. com.example.myapp). */
  appId?: string;
  /** Android minSdkVersion (e.g. 21). */
  minSdk?: number;
  /** Android targetSdkVersion (e.g. 34). */
  targetSdk?: number;
  /** Android compileSdkVersion (e.g. 34). */
  compileSdk?: number;
  /** Target platforms for the generated project (flutter create --platforms). */
  platforms?: ("android" | "ios" | "web" | "macos" | "windows" | "linux")[];
  /** Displayed version (pubspec `version:`). */
  version?: string;
  /** Permissions the app requests (Android manifest + iOS Info.plist). */
  permissions?: MobilePermission[];
  /** Hand-written files placed into the export (e.g. android/app/build.gradle). */
  nativeFiles?: NativeFile[];
};
export type AppTheme = {
  seedColor: string;
  themeMode: "light" | "dark" | "system";
  useMaterial3: boolean;
  fontFamily?: string;
  lightOverrides?: RoleOverrides;
  dark?: { seedColor?: string; overrides?: RoleOverrides };
  themeModeVariableId?: string;
};
export type ThemeDefinition = { colors: ColorToken[]; textStyles: TextStyleToken[]; app?: AppTheme };

export type AssetDefinition = {
  id: string;
  name: string;
  mimeType: string;
  byteSize: number;
  width?: number;
  height?: number;
};

export type ExposedProp = {
  key: string;
  label: string;
  target: { nodeId: string; prop: string };
};

/** `key` is the Dart named constructor (`Card.dark(...)`); `values` map parameter keys to their value for this variant. */
export type ComponentSlot = { key: string; nodeId: string };

export type ComponentVariant = { key: string; name: string; values: Record<string, unknown> };

export type ComponentDefinition = {
  id: string;
  name: string;
  root: WidgetNode;
  exposedProps: ExposedProp[];
  /** Node whose children come from each instance's own children ("content slot"). */
  slotNodeId?: string;
  /** Extra named slots (`Card(header: …, footer: …)`): each is a container node filled from an instance's `SlotContent` child. */
  slots?: ComponentSlot[];
  /** Named presets of parameter values; an instance picks one (`ComponentInstanceProps.variant`). */
  variants?: ComponentVariant[];
};

export type ScreenDocument = {
  id: string;
  name: string;
  width: number;
  height: number;
  root: WidgetNode;
  /** App bar, bottom navigation, floating action button, drawer and page background. */
  scaffold?: ScaffoldConfig;
  /** Explicit go_router path; unset = derived from the screen name (`/` for the first screen). */
  route?: string;
  /** Transition used when navigating to this screen. */
  pageTransition?: PageTransition;
};

export const CURRENT_SCHEMA_VERSION = 1 as const;

export type ProjectDocument = {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  theme: ThemeDefinition;
  screens: ScreenDocument[];
  assets: AssetDefinition[];
  components: ComponentDefinition[];
  /** Typed variables that widgets bind to and actions read/write (exported as Riverpod providers). */
  state?: StateDefinition;
  /** Functions that `call` actions can run, with Dart bodies (exported per feature). */
  functions?: FunctionDefinition[];
  /** Widgets written in Dart with typed props, placed like built-in ones (exported to `lib/shared/widgets/custom/`). */
  customWidgets?: CustomWidgetDefinition[];
  /** pub.dev packages with version constraints, written into `pubspec.yaml` (and installed by Run). */
  dependencies?: DependencyDefinition[];
  /** REST backends (base URL, headers, named endpoints) that `endpoint` flow blocks call (exported to `lib/api.dart`). */
  connections?: ConnectionDefinition[];
  /** Localization: extra locales and translated strings (exported as additional ARB files). */
  l10n?: { locales: string[]; entries: { key: string; values: Record<string, string> }[] };
  /** Mobile app identity, permissions and hand-written native files (exported into android/ and ios/). */
  mobile?: MobileConfig;
  /** Hand-edited overrides of generated Dart files, by file path. The export uses these instead of the generated content. */
  codeOverrides?: Record<string, string>;
  /** Route guards, 404 and error screens (exported into the router). */
  routing?: import("./routing").RoutingConfig;
};
