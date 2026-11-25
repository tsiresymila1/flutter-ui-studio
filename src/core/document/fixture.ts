import type { ProjectDocument } from "./types";

/**
 * Readable-ID sample project (fresh object on every call). Used by tests and as the
 * "Load sample" document; IDs are intentionally human-friendly.
 */
export function createSampleProject(): ProjectDocument {
  return {
    schemaVersion: 1,
    id: "prj_sample",
    name: "Sample project",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    theme: {
      colors: [{ id: "tok_primary", name: "primary", value: "#6750A4" }],
      textStyles: [{ id: "tok_title", name: "title", style: { fontSize: 24, fontWeight: 700 } }],
    },
    assets: [],
    components: [],
    screens: [
      {
        id: "scr_home",
        name: "Home",
        width: 393,
        height: 852,
        root: {
          id: "node-root",
          type: "Column",
          props: { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 12 },
          children: [
            {
              id: "node-title",
              type: "Text",
              props: { text: "Welcome", style: { tokenId: "tok_title", color: { tokenId: "tok_primary" } } },
              children: [],
            },
            {
              id: "node-pad",
              type: "Padding",
              props: { padding: { top: 8, right: 16, bottom: 8, left: 16 } },
              children: [
                { id: "node-btn", type: "Button", props: { label: "Continue", variant: "filled", enabled: true }, children: [] },
              ],
            },
            {
              id: "node-row",
              type: "Row",
              props: { mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 0 },
              children: [
                { id: "node-icon", type: "Icon", props: { icon: "home", size: 24 }, children: [] },
                {
                  id: "node-box",
                  type: "Container",
                  props: {
                    width: 120,
                    height: 48,
                    alignment: "center",
                    decoration: { color: { hex: "#EADDFF" }, borderRadius: 12 },
                  },
                  children: [{ id: "node-box-text", type: "Text", props: { text: "Card" }, children: [] }],
                },
              ],
            },
          ],
        },
      },
    ],
  };
}
