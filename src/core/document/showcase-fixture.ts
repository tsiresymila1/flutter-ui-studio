import type { ProjectDocument } from "./types";

const column = { mainAxisAlignment: "start", crossAxisAlignment: "stretch", mainAxisSize: "max", spacing: 12 } as const;

/**
 * A project that touches every widget and the richer properties added after the MVP, plus one component with
 * parameters and an instance that overrides some of them. Readable ids on purpose.
 */
export function createShowcaseProject(): ProjectDocument {
  const doc = {
    schemaVersion: 1,
    id: "prj_showcase",
    name: "Showcase",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    theme: {
      app: { seedColor: "#6750A4", themeMode: "system", useMaterial3: true, fontFamily: "Inter" },
      colors: [
        { id: "tok_primary", name: "primary", value: "#6750A4" },
        { id: "tok_surface", name: "surface", value: "#FFFBFE" },
      ],
      textStyles: [{ id: "tok_title", name: "title", style: { fontSize: 22, fontWeight: 700 } }],
    },
    assets: [{ id: "asset_logo", name: "Brand Logo.png", mimeType: "image/png", byteSize: 2048, width: 64, height: 64 }],
    components: [
      {
        id: "cmp_product",
        name: "Product Card",
        exposedProps: [
          { key: "title", label: "Title", target: { nodeId: "pc-title", prop: "text" } },
          { key: "price", label: "Price", target: { nodeId: "pc-price", prop: "text" } },
          { key: "priceSize", label: "Price size", target: { nodeId: "pc-price", prop: "style.fontSize" } },
          { key: "background", label: "Background", target: { nodeId: "pc-root", prop: "decoration.color" } },
          { key: "inset", label: "Padding", target: { nodeId: "pc-root", prop: "padding" } },
          { key: "buyEnabled", label: "Buy enabled", target: { nodeId: "pc-buy", prop: "enabled" } },
          { key: "maxLines", label: "Max lines", target: { nodeId: "pc-title", prop: "maxLines" } },
          { key: "width", label: "Width", target: { nodeId: "pc-root", prop: "width" } },
          { key: "onBuy", label: "On buy", target: { nodeId: "pc-buy", prop: "onPressed" } },
        ],
        variants: [
          { key: "danger", name: "Danger", values: { background: { hex: "#F9DEDC" }, title: "Danger zone", buyEnabled: false } },
          { key: "compact", name: "Compact", values: { inset: { top: 4, right: 4, bottom: 4, left: 4 }, priceSize: 12, width: 160 } },
        ],
        root: {
          id: "pc-root",
          type: "Container",
          props: {
            width: 220,
            padding: { top: 12, right: 12, bottom: 12, left: 12 },
            decoration: { color: { hex: "#FFFFFF" }, borderRadius: 12, boxShadow: [{ color: { hex: "#33000000" }, offsetX: 0, offsetY: 2, blurRadius: 6, spreadRadius: 0 }] },
          },
          children: [
            {
              id: "pc-col",
              type: "Column",
              props: { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 4 },
              children: [
                { id: "pc-title", type: "Text", props: { text: "Product", maxLines: 2, style: { tokenId: "tok_title" } }, children: [] },
                { id: "pc-price", type: "Text", props: { text: "$9.99", style: { fontSize: 16, color: { tokenId: "tok_primary" } } }, children: [] },
                { id: "pc-buy", type: "Button", props: { label: "Buy", variant: "filled", enabled: true, icon: "shopping_cart", onPressed: { type: "call", name: "onBuy" } }, children: [] },
              ],
            },
          ],
        },
      },
      {
        id: "cmp_panel",
        name: "Info Panel",
        exposedProps: [{ key: "heading", label: "Heading", target: { nodeId: "pn-title", prop: "text" } }],
        slotNodeId: "pn-slot",
        slots: [{ key: "footer", nodeId: "pn-footer" }, { key: "actions", nodeId: "pn-actions" }],
        root: {
          id: "pn-root",
          type: "Card",
          props: {},
          children: [
            {
              id: "pn-pad",
              type: "Padding",
              props: { padding: { top: 12, right: 12, bottom: 12, left: 12 } },
              children: [
                {
                  id: "pn-col",
                  type: "Column",
                  props: { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 8 },
                  children: [
                    { id: "pn-title", type: "Text", props: { text: "Info", style: { fontWeight: 700 } }, children: [] },
                    { id: "pn-slot", type: "Column", props: { mainAxisAlignment: "start", crossAxisAlignment: "start", mainAxisSize: "min", spacing: 4 }, children: [{ id: "pn-default", type: "Text", props: { text: "Always shown" }, children: [] }] },
                    { id: "pn-footer", type: "Padding", props: { padding: { top: 4, right: 0, bottom: 0, left: 0 } }, children: [{ id: "pn-footer-default", type: "Text", props: { text: "No footer", style: { fontStyle: "italic" } }, children: [] }] },
                    { id: "pn-actions", type: "Row", props: { mainAxisAlignment: "end", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 8 }, children: [] },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        id: "cmp_frame",
        name: "Frame",
        exposedProps: [],
        slotNodeId: "fr-root",
        root: {
          id: "fr-root",
          type: "Container",
          props: { padding: { top: 8, right: 8, bottom: 8, left: 8 }, decoration: { border: { width: 1, color: { hex: "#79747E" } }, borderRadius: 8 } },
          children: [{ id: "fr-default", type: "Text", props: { text: "Default content" }, children: [] }],
        },
      },
    ],
    screens: [
      {
        id: "scr_showcase",
        name: "Showcase",
        width: 393,
        height: 852,
        scaffold: {
          backgroundColor: { tokenId: "tok_surface" },
          appBar: {
            title: "Showcase",
            titleStyle: { fontSize: 20, fontWeight: 700, color: { tokenId: "tok_primary" } },
            centerTitle: true,
            automaticallyImplyLeading: true,
            elevation: 2,
            tabs: [
              { label: "Home", icon: "home", onTap: { type: "navigate", screenId: "scr_showcase", mode: "replace" } },
              { label: "Profile", onTap: { type: "navigate", screenId: "scr_profile", mode: "push" } },
              { label: "Help", onTap: { type: "call", name: "onHelpTab" } },
            ],
            tabsScrollable: true,
            actions: [
              { icon: "search", color: { tokenId: "tok_primary" }, size: 28, tooltip: "Search", onPressed: { type: "call", name: "onSearch" } },
              { icon: "settings", onPressed: { type: "navigate", screenId: "scr_details", mode: "push" } },
            ],
          },
          drawer: {
            title: "Menu",
            titleStyle: { tokenId: "tok_title", fontSize: 26 },
            items: [
              { icon: "home", label: "Home", onTap: { type: "navigate", screenId: "scr_showcase", mode: "replace" } },
              { icon: "settings", label: "Settings", onTap: { type: "call", name: "onOpenSettings" } },
              { icon: "person", label: "Profile" },
            ],
          },
          endDrawer: { title: "Filters", items: [{ icon: "filter_list", label: "Newest first", onTap: { type: "call", name: "onSort" } }] },
          bottomNav: {
            selectedIndex: 0,
            items: [
              { icon: "home", selectedIcon: "dashboard", label: "Home", onTap: { type: "navigate", screenId: "scr_showcase", mode: "replace" } },
              { icon: "search", label: "Details", onTap: { type: "navigate", screenId: "scr_details", mode: "replace" } },
              { icon: "person", iconColor: { hex: "#B3261E" }, iconSize: 28, label: "Profile", onTap: { type: "call", name: "onProfileTab" } },
            ],
          },
          fab: { icon: "add", iconSize: 20, backgroundColor: { role: "tertiaryContainer" }, foregroundColor: { role: "onTertiaryContainer" }, label: "New", location: "endFloat", onPressed: { type: "call", name: "onCreate" } },
        },
        root: {
          id: "s-root",
          type: "Column",
          props: column,
          children: [
            {
              id: "s-box",
              type: "Container",
              props: {
                constraints: { maxWidth: 300 },
                padding: { top: 16, right: 16, bottom: 16, left: 16 },
                clipBehavior: "hardEdge",
                decoration: {
                  gradient: { from: { tokenId: "tok_primary" }, to: { hex: "#D0BCFF" }, begin: "topLeft", end: "bottomRight" },
                  border: { width: 1, color: { hex: "#79747E" } },
                  borderRadius: { topLeft: 24, topRight: 8, bottomRight: 24, bottomLeft: 8 },
                  boxShadow: [{ color: { hex: "#40000000" }, offsetX: 0, offsetY: 4, blurRadius: 8, spreadRadius: 1 }],
                },
              },
              children: [
                {
                  id: "s-text",
                  type: "Text",
                  props: {
                    text: "Styled",
                    softWrap: false,
                    semanticsLabel: "Styled text",
                    style: { fontFamily: "Roboto", decoration: "underline", wordSpacing: 2, letterSpacing: 0.5, color: { hex: "#FFFFFF" } },
                  },
                  children: [],
                },
              ],
            },
            { id: "s-avatar", type: "Container", props: { width: 48, height: 48, decoration: { color: { tokenId: "tok_primary" }, shape: "circle" } }, children: [] },
            {
              id: "s-btn",
              type: "Button",
              props: {
                label: "Continue",
                variant: "outlined",
                enabled: true,
                icon: "arrow_forward",
                iconSize: 20,
                iconColor: { tokenId: "tok_primary" },
                onPressed: { type: "navigate", screenId: "scr_details", mode: "push" },
                backgroundColor: { tokenId: "tok_surface" },
                foregroundColor: { tokenId: "tok_primary" },
                side: { width: 2, color: { tokenId: "tok_primary" } },
                borderRadius: 8,
                elevation: 0,
                fontSize: 16,
                fontWeight: 600,
                padding: { top: 12, right: 24, bottom: 12, left: 24 },
                minWidth: "infinity",
                minHeight: 48,
              },
              children: [],
            },
            {
              id: "s-row",
              type: "Row",
              props: { mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 0 },
              children: [
                { id: "s-ib", type: "IconButton", props: { icon: "favorite", variant: "filledTonal", enabled: true, tooltip: "Like", onPressed: { type: "call", name: "onLike" } }, children: [] },
                { id: "s-switch", type: "Switch", props: { value: true, enabled: true, activeColor: { tokenId: "tok_primary" }, onChanged: { type: "call", name: "onAlertsChanged" } }, children: [] },
                { id: "s-check", type: "Checkbox", props: { value: false, enabled: false, activeColor: { role: "tertiary" } }, children: [] },
              ],
            },
            { id: "s-img", type: "Image", props: { asset: "asset_logo", fit: "contain", width: 64, height: 64, borderRadius: 12, semanticLabel: "Logo" }, children: [] },
            { id: "s-img-net", type: "Image", props: { url: "https://example.com/banner.jpg", fit: "cover", width: "infinity", height: 120 }, children: [] },
            { id: "s-div", type: "Divider", props: { thickness: 2, height: 24, indent: 16, endIndent: 16, color: { hex: "#CAC4D0" } }, children: [] },
            {
              id: "s-field",
              type: "TextField",
              props: {
                labelText: "Email",
                hintText: "you@example.com",
                helperText: "We never share it",
                prefixIcon: "mail",
                prefixIconColor: { tokenId: "tok_primary" },
                border: "outline",
                filled: true,
                fillColor: { hex: "#F3EDF7" },
                obscureText: false,
                enabled: true,
                keyboardType: "email",
                onChanged: { type: "call", name: "onEmailChanged" },
                onSubmitted: { type: "call", name: "onEmailSubmitted" },
              },
              children: [],
            },
            {
              id: "s-card",
              type: "Card",
              props: { elevation: 2, margin: { top: 8, right: 8, bottom: 8, left: 8 }, borderRadius: 16, clipBehavior: "antiAlias" },
              children: [
                {
                  id: "s-op",
                  type: "Opacity",
                  props: { opacity: 0.8 },
                  children: [
                    {
                      id: "s-ar",
                      type: "AspectRatio",
                      props: { aspectRatio: 1.5 },
                      children: [{ id: "s-ar-box", type: "Container", props: { decoration: { color: { hex: "#EADDFF" } } }, children: [] }],
                    },
                  ],
                },
              ],
            },
            {
              id: "s-wrap",
              type: "Wrap",
              props: { direction: "horizontal", alignment: "start", runAlignment: "start", crossAxisAlignment: "center", spacing: 8, runSpacing: 4 },
              children: [
                { id: "s-chip1", type: "Text", props: { text: "One" }, children: [] },
                { id: "s-chip2", type: "Text", props: { text: "Two" }, children: [] },
              ],
            },
            {
              id: "s-list-box",
              type: "SizedBox",
              props: { height: 120 },
              children: [
                {
                  id: "s-list",
                  type: "ListView",
                  props: { scrollDirection: "vertical", shrinkWrap: false, itemSpacing: 8, padding: { top: 8, right: 8, bottom: 8, left: 8 } },
                  children: [
                    { id: "s-li1", type: "Text", props: { text: "Item 1" }, children: [] },
                    { id: "s-li2", type: "Text", props: { text: "Item 2" }, children: [] },
                  ],
                },
              ],
            },
            { id: "s-radial", type: "Container", props: { width: 80, height: 80, decoration: { gradient: { kind: "radial", from: { hex: "#FFFFFF" }, to: { tokenId: "tok_primary" }, begin: "center", end: "center", radius: 0.7 } } }, children: [] },
            { id: "s-sweep", type: "Container", props: { width: 80, height: 80, decoration: { gradient: { kind: "sweep", from: { hex: "#FF0000" }, to: { hex: "#0000FF" }, begin: "center", end: "center" } } }, children: [] },
            { id: "s-sides", type: "Container", props: { padding: { top: 8, right: 8, bottom: 8, left: 8 }, decoration: { borderSides: { bottom: { width: 2, color: { tokenId: "tok_primary" } }, left: { width: 4, color: { hex: "#B3261E" } } } } }, children: [{ id: "s-sides-t", type: "Text", props: { text: "Quote with side borders" }, children: [] }] },
            { id: "s-radio", type: "RadioGroup", props: { options: ["Small", "Medium", "Large"], selected: 1, enabled: true, activeColor: { tokenId: "tok_primary" }, onChanged: { type: "call", name: "onSizeChanged" } }, children: [] },
            { id: "s-tile", type: "ListTile", props: { title: "Profile", subtitle: "Edit your account", leadingIcon: "person", trailingIcon: "chevron_right", dense: false, enabled: true, onTap: { type: "navigate", screenId: "scr_profile", mode: "push" } }, children: [] },
            { id: "s-slider", type: "Slider", props: { value: 30, min: 0, max: 100, divisions: 10, enabled: true, activeColor: { tokenId: "tok_primary" }, onChanged: { type: "call", name: "onVolume", args: [{ type: "string", value: "music" }, { type: "number", value: 0.5 }] } }, children: [] },
            { id: "s-tap-text", type: "Text", props: { text: "Terms of use", onTap: { type: "call", name: "onTerms", args: [{ type: "string", value: "terms" }, { type: "number", value: 2 }, { type: "boolean", value: true }] }, style: { decoration: "underline" } }, children: [] },
            {
              id: "s-data-box",
              type: "SizedBox",
              props: { height: 140 },
              children: [
                {
                  id: "s-data-list",
                  type: "ListView",
                  props: {
                    scrollDirection: "vertical",
                    shrinkWrap: false,
                    itemSpacing: 6,
                    data: { fields: ["title", "price"], rows: [["Headphones", "$59"], ["Keyboard", "$89"], ["It's a \"quote\" & $5", "$0"]] },
                  },
                  children: [
                    {
                      id: "s-data-row",
                      type: "Row",
                      props: { mainAxisAlignment: "spaceBetween", crossAxisAlignment: "center", mainAxisSize: "max", spacing: 8 },
                      children: [
                        { id: "s-data-title", type: "Text", props: { text: "{{title}}" }, children: [] },
                        { id: "s-data-price", type: "Text", props: { text: "Only {{price}}", style: { fontWeight: 700 } }, children: [] },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              id: "s-data-grid-box",
              type: "SizedBox",
              props: { height: 120 },
              children: [
                {
                  id: "s-data-grid",
                  type: "GridView",
                  props: {
                    scrollDirection: "vertical",
                    crossAxisCount: 2,
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 2,
                    shrinkWrap: false,
                    data: { fields: ["name", "photo"], rows: [["One", "https://example.com/1.jpg"], ["Two", "https://example.com/2.jpg"], ["Three", "https://example.com/3.jpg"], ["Four", "https://example.com/4.jpg"]] },
                  },
                  children: [{ id: "s-data-card", type: "Button", props: { label: "{{name}}", variant: "outlined", enabled: true, onPressed: { type: "navigate", screenId: "scr_product", mode: "push", params: { id: "{{name}}" } } }, children: [] }],
                },
              ],
            },
            {
              id: "s-grid-box",
              type: "SizedBox",
              props: { height: 160 },
              children: [
                {
                  id: "s-grid",
                  type: "GridView",
                  props: { scrollDirection: "vertical", crossAxisCount: 3, mainAxisSpacing: 8, crossAxisSpacing: 4, childAspectRatio: 1.2, shrinkWrap: false },
                  children: [{ id: "s-g1", type: "Icon", props: { icon: "star", semanticLabel: "Star" }, children: [] }],
                },
              ],
            },
            {
              id: "s-scroll",
              type: "SingleChildScrollView",
              props: { scrollDirection: "horizontal", padding: { top: 0, right: 8, bottom: 0, left: 8 } },
              children: [{ id: "s-sc-row", type: "Row", props: { mainAxisAlignment: "start", crossAxisAlignment: "center", mainAxisSize: "min", spacing: 8 }, children: [] }],
            },
            {
              id: "s-center",
              type: "Center",
              props: { widthFactor: 0.5 },
              children: [{ id: "s-align", type: "Align", props: { alignment: "bottomRight", heightFactor: 2 }, children: [] }],
            },
            {
              id: "s-inst",
              type: "ComponentInstance",
              props: {
                componentId: "cmp_product",
                overrides: { title: "Headphones", price: "$129", priceSize: 20, background: { tokenId: "tok_surface" }, inset: { top: 8, right: 16, bottom: 8, left: 16 }, buyEnabled: false, width: "infinity" },
              },
              children: [],
            },
            {
              id: "s-panel",
              type: "ComponentInstance",
              props: { componentId: "cmp_panel", overrides: { heading: "News" } },
              children: [
                { id: "s-panel-t1", type: "Text", props: { text: "First item" }, children: [] },
                { id: "s-panel-footer", type: "SlotContent", props: { slot: "footer" }, children: [{ id: "s-panel-footer-t", type: "Text", props: { text: "Updated today" }, children: [] }] },
                { id: "s-panel-actions", type: "SlotContent", props: { slot: "actions" }, children: [{ id: "s-panel-ok", type: "Button", props: { label: "OK", variant: "filled", enabled: true }, children: [] }, { id: "s-panel-cancel", type: "Button", props: { label: "Cancel", variant: "text", enabled: true }, children: [] }] },
                { id: "s-panel-btn", type: "Button", props: { label: "Read", variant: "text", enabled: true, onPressed: { type: "call", name: "onRead" } }, children: [] },
              ],
            },
            { id: "s-frame", type: "ComponentInstance", props: { componentId: "cmp_frame", overrides: {} }, children: [{ id: "s-frame-t", type: "Text", props: { text: "Framed" }, children: [] }] },
            { id: "s-frame-empty", type: "ComponentInstance", props: { componentId: "cmp_frame", overrides: {} }, children: [] },
            { id: "s-inst-danger", type: "ComponentInstance", props: { componentId: "cmp_product", variant: "danger", overrides: { price: "$0.00", onBuy: { type: "navigate", screenId: "scr_details", mode: "push" } } }, children: [] },
            { id: "s-inst-default", type: "ComponentInstance", props: { componentId: "cmp_product", overrides: {} }, children: [] },
          ],
        },
      },
      {
        id: "scr_settings",
        name: "Settings",
        route: "/settings",
        width: 393,
        height: 852,
        root: { id: "st-root", type: "Column", props: column, children: [{ id: "st-title", type: "Text", props: { text: "Settings" }, children: [] }] },
      },
      {
        id: "scr_product",
        name: "Product",
        route: "/product/:id",
        width: 393,
        height: 852,
        root: {
          id: "pd-root",
          type: "Column",
          props: column,
          children: [
            { id: "pd-title", type: "Text", props: { text: "Product {{id}}" }, children: [] },
            { id: "pd-img", type: "Image", props: { url: "https://example.com/p/{{id}}.jpg", fit: "cover", width: 100, height: 100 }, children: [] },
          ],
        },
      },
      {
        id: "scr_profile",
        name: "Profile",
        route: "/settings/profile",
        width: 393,
        height: 852,
        scaffold: {
          bottomAppBar: { notch: true, items: [{ icon: "menu", tooltip: "Menu", onPressed: { type: "call", name: "onMenu" } }, { icon: "search", iconColor: { hex: "#6750A4" }, onPressed: { type: "back" } }] },
          fab: { icon: "add", location: "centerDocked", onPressed: { type: "call", name: "onAddProfile" } },
        },
        root: { id: "pf-root", type: "Column", props: column, children: [{ id: "pf-title", type: "Text", props: { text: "Profile" }, children: [] }] },
      },
      {
        id: "scr_details",
        name: "Details",
        width: 393,
        height: 852,
        scaffold: { appBar: { title: "Details", centerTitle: false, automaticallyImplyLeading: true, actions: [] }, fab: { icon: "edit", location: "centerFloat" } },
        root: {
          id: "d-root",
          type: "Column",
          props: column,
          children: [
            { id: "d-back", type: "Button", props: { label: "Back", variant: "text", enabled: true, onPressed: { type: "back" } }, children: [] },
            { id: "d-home", type: "Button", props: { label: "Home", variant: "filled", enabled: true, onPressed: { type: "navigate", screenId: "scr_showcase", mode: "replace" } }, children: [] },
          ],
        },
      },
    ],
  };
  return doc as unknown as ProjectDocument;
}
