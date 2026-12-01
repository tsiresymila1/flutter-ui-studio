import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION } from "./document/types";
import { CUSTOM_PROP_TYPES } from "./document/custom-widgets";
import { WIDGET_TEMPLATES } from "./document/widget-templates";
import { HTTP_METHODS } from "./document/flow-model";
import { STARTER_KINDS } from "./document/factory";
import { getWidgetDefinition } from "./document/registry";
import { WIDGET_TYPES } from "./document/props";
import { STATE_VARIABLE_TYPES } from "./document/state";
import { CONNECTION_KINDS } from "./document/connections";
import { nodeBodySchema } from "./document/flow-model";

/** Writes a machine-readable inventory of everything the editor can produce. Set FEATURES_FILE to emit it. */
function manifest() {
  const kinds = (nodeBodySchema as unknown as { options: { shape: { type: { value: string } } }[] }).options.map((o) => o.shape.type.value);
  return {
    meta: {
      generator: "Flutter UI Studio",
      schemaVersion: CURRENT_SCHEMA_VERSION,
      description: "Capability manifest of the editor: widgets, flow blocks, types, protocols, templates and starters.",
    },
    widgets: WIDGET_TYPES.map((type) => {
      const def = getWidgetDefinition(type);
      return { type, name: def.displayName, category: def.category, childRule: def.childRule, properties: def.properties.map((p) => p.path) };
    }),
    flowBlocks: kinds.sort(),
    stateVariableTypes: [...STATE_VARIABLE_TYPES],
    customPropTypes: [...CUSTOM_PROP_TYPES],
    httpMethods: [...HTTP_METHODS],
    connectionKinds: [...CONNECTION_KINDS],
    widgetTemplates: WIDGET_TEMPLATES.map((t) => ({ id: t.id, title: t.title, package: t.package ?? null, props: t.props.map((p) => p.key) })),
    starters: [...STARTER_KINDS],
    codegen: {
      state: "Riverpod Notifier providers (global/screen/component scope, persistence, async phase helpers)",
      navigation: "go_router with guarded routes, route parameters, 404 and error screens",
      api: "REST, GraphQL, WebSocket, SSE and Supabase clients; response→state bindings; preview mocks",
      offline: "shared_preferences cache and offline_cache.dart",
      analysis: "flutter analyze diagnostics + Dart LSP completion/hover in local editors",
      tests: "widget smoke test, per-screen smoke tests, golden export snapshots",
      i18n: "app_en.arb skeleton from literal UI strings",
      ai: "Ollama local, OpenAI-compatible API, Anthropic Claude API, local Claude/Codex/OpenCode CLIs (opencode/hy4-flash-free); MCP stdio bridge",
      responsive: "Per-breakpoint visibility + tablet/desktop prop overrides on any widget (mobile base)",
      pushAndStorage: "FCM token/topics flow block + local text file save/load/delete; deep links via go_router paths",
      deviceServices: "Local notifications, permission requests and image picker flow blocks",
      firebase: "Firebase connection + firebaseAuth (sign in/up/out) and firestore (get/add/set/delete) flow blocks, configured via --dart-define",
      extraWidgets: "Progress, Badge, Chip, Tooltip, ExpansionTile, SearchBar generated as real Flutter widgets",
      animations: "Entrance animations (fade/slide/scale) on any widget + page transitions (fade/slide/scale) on screens",
      mcpServer: "Inverse MCP Streamable HTTP endpoint with SSE browser relay: Claude Code can list screens, add screens/widgets, rename screens and export the project",
      flavors: "dev/staging/prod via --dart-define=FLAVOR",
    },
  };
}

describe("feature manifest", () => {
  it("is complete and serializable", () => {
    const features = manifest();
    expect(features.widgets.length).toBeGreaterThan(25);
    expect(features.flowBlocks).toContain("setAsync");
    expect(features.connectionKinds).toContain("sse");
    const out = process.env.FEATURES_FILE;
    if (out) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify(features, null, 2)}\n`);
    }
  });
});
