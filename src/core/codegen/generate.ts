import type { Diagnostic } from "@/core/diagnostics";
import {
  validateInvariants,
  type ColorValue,
  type ProjectDocument,
  type ScreenDocument,
  type TextStyleProps,
  type WidgetNode,
} from "@/core/document";
import { call, list, named, positional, printExpr, raw, type DartArg, type DartExpr } from "./dart-ast";
import {
  CROSS_AXIS,
  MAIN_AXIS,
  MAIN_AXIS_SIZE,
  TEXT_ALIGN,
  TEXT_OVERFLOW,
  dartAlignment,
  dartColorLiteral,
  dartDimension,
  dartEdgeInsets,
  dartEnum,
  dartIcon,
  dartNumber,
  dartString,
  toCamelCase,
  toPascalCase,
  toSnakeCase,
  uniqueName,
} from "./serializers";

export type GenerateOptions = {
  /** `parameter` uses Row/Column `spacing:` (Flutter >= 3.27). `sizedBox` emits SizedBox separators for older SDKs. */
  spacing?: "parameter" | "sizedBox";
};

export type ExportFile = { path: string; content: string };
export type GenerateResult = { files: ExportFile[]; diagnostics: Diagnostic[] };

const MATERIAL_IMPORT = "package:flutter/material.dart";
const TOKENS_PATH = "lib/theme/app_tokens.dart";
const GENERATOR = "Flutter UI Studio";

type TokenNames = { colors: Map<string, string>; textStyles: Map<string, string> };

type Ctx = {
  doc: ProjectDocument;
  options: Required<GenerateOptions>;
  tokens: TokenNames;
  diagnostics: Diagnostic[];
  screenId: string;
  usesTokens: boolean;
};

function buildTokenNames(doc: ProjectDocument): TokenNames {
  const colors = new Map<string, string>();
  const textStyles = new Map<string, string>();
  const takenC = new Set<string>();
  const takenT = new Set<string>();
  doc.theme.colors.forEach((t) => colors.set(t.id, uniqueName(toCamelCase(t.name, "color"), takenC)));
  doc.theme.textStyles.forEach((t) => textStyles.set(t.id, uniqueName(toCamelCase(t.name, "style"), takenT)));
  return { colors, textStyles };
}

function colorExpr(c: ColorValue, ctx: Ctx, nodeId: string): DartExpr {
  if ("hex" in c) return dartColorLiteral(c.hex);
  const name = ctx.tokens.colors.get(c.tokenId);
  if (!name) {
    ctx.diagnostics.push({ severity: "error", code: "codegen/missing-token", message: `Unknown color token "${c.tokenId}"`, nodeId, screenId: ctx.screenId });
    return raw("Colors.transparent");
  }
  ctx.usesTokens = true;
  return raw(`AppColors.${name}`);
}

function textStyleArgs(style: Omit<TextStyleProps, "tokenId">, ctx: Ctx, nodeId: string): DartArg[] {
  const args: DartArg[] = [];
  if (style.fontSize !== undefined) args.push(named("fontSize", dartNumber(style.fontSize)));
  if (style.fontWeight !== undefined) args.push(named("fontWeight", raw(`FontWeight.w${style.fontWeight}`)));
  if (style.fontStyle !== undefined) args.push(named("fontStyle", raw(`FontStyle.${style.fontStyle}`)));
  if (style.color) args.push(named("color", colorExpr(style.color, ctx, nodeId)));
  if (style.height !== undefined) args.push(named("height", dartNumber(style.height)));
  if (style.letterSpacing !== undefined) args.push(named("letterSpacing", dartNumber(style.letterSpacing)));
  return args;
}

function textStyleExpr(style: TextStyleProps | undefined, ctx: Ctx, nodeId: string): DartExpr | null {
  if (!style) return null;
  const { tokenId, ...own } = style;
  const args = textStyleArgs(own, ctx, nodeId);
  if (tokenId) {
    const name = ctx.tokens.textStyles.get(tokenId);
    if (!name) {
      ctx.diagnostics.push({ severity: "error", code: "codegen/missing-token", message: `Unknown text style token "${tokenId}"`, nodeId, screenId: ctx.screenId });
      return args.length ? call("TextStyle", args) : null;
    }
    ctx.usesTokens = true;
    return args.length ? call(`AppTextStyles.${name}.copyWith`, args) : raw(`AppTextStyles.${name}`);
  }
  return args.length ? call("TextStyle", args) : null;
}

function childArg(node: WidgetNode, ctx: Ctx): DartArg[] {
  return node.children[0] ? [named("child", genNode(node.children[0], ctx))] : [];
}

function genChildren(node: WidgetNode, ctx: Ctx, axis: "Row" | "Column", spacing: number): DartArg[] {
  if (node.children.length === 0) return [];
  const items = node.children.map((c) => genNode(c, ctx));
  if (spacing > 0 && ctx.options.spacing === "sizedBox") {
    const gap = call("SizedBox", [named(axis === "Row" ? "width" : "height", dartNumber(spacing))]);
    const spaced: DartExpr[] = [];
    items.forEach((item, i) => {
      if (i > 0) spaced.push(gap);
      spaced.push(item);
    });
    return [named("children", list(spaced))];
  }
  return [named("children", list(items))];
}

function genNode(node: WidgetNode, ctx: Ctx): DartExpr {
  switch (node.type) {
    case "Text": {
      const p = node.props;
      const args: DartArg[] = [positional(dartString(p.text))];
      const style = textStyleExpr(p.style, ctx, node.id);
      if (style) args.push(named("style", style));
      if (p.textAlign) args.push(named("textAlign", dartEnum("TextAlign", p.textAlign, TEXT_ALIGN)));
      if (p.maxLines !== undefined) args.push(named("maxLines", dartNumber(p.maxLines)));
      if (p.overflow) args.push(named("overflow", dartEnum("TextOverflow", p.overflow, TEXT_OVERFLOW)));
      return call("Text", args);
    }
    case "Icon": {
      const p = node.props;
      const args: DartArg[] = [positional(dartIcon(p.icon))];
      if (p.size !== undefined) args.push(named("size", dartNumber(p.size)));
      if (p.color) args.push(named("color", colorExpr(p.color, ctx, node.id)));
      return call("Icon", args);
    }
    case "Button": {
      const { variant, label, enabled } = node.props;
      const name = { elevated: "ElevatedButton", filled: "FilledButton", outlined: "OutlinedButton", text: "TextButton" }[variant];
      return call(name, [named("onPressed", raw(enabled ? "() {}" : "null")), named("child", call("Text", [positional(dartString(label))]))]);
    }
    case "Container": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.width !== undefined) args.push(named("width", dartDimension(p.width)));
      if (p.height !== undefined) args.push(named("height", dartDimension(p.height)));
      if (p.margin) args.push(named("margin", dartEdgeInsets(p.margin)));
      if (p.padding) args.push(named("padding", dartEdgeInsets(p.padding)));
      if (p.alignment) args.push(named("alignment", dartAlignment(p.alignment)));
      const deco = p.decoration;
      if (deco) {
        const d: DartArg[] = [];
        if (deco.color) d.push(named("color", colorExpr(deco.color, ctx, node.id)));
        if (deco.border) {
          d.push(named("border", call("Border.all", [named("color", colorExpr(deco.border.color, ctx, node.id)), named("width", dartNumber(deco.border.width))])));
        }
        if (deco.borderRadius !== undefined) d.push(named("borderRadius", call("BorderRadius.circular", [positional(dartNumber(deco.borderRadius))])));
        if (deco.boxShadow?.length) {
          d.push(
            named(
              "boxShadow",
              list(
                deco.boxShadow.map((s) =>
                  call("BoxShadow", [
                    named("color", colorExpr(s.color, ctx, node.id)),
                    named("offset", call("Offset", [positional(dartNumber(s.offsetX)), positional(dartNumber(s.offsetY))])),
                    named("blurRadius", dartNumber(s.blurRadius)),
                    named("spreadRadius", dartNumber(s.spreadRadius)),
                  ]),
                ),
              ),
            ),
          );
        }
        if (d.length) args.push(named("decoration", call("BoxDecoration", d)));
      }
      args.push(...childArg(node, ctx));
      return call("Container", args);
    }
    case "Row":
    case "Column": {
      const p = node.props;
      const args: DartArg[] = [];
      if (p.mainAxisAlignment !== "start") args.push(named("mainAxisAlignment", dartEnum("MainAxisAlignment", p.mainAxisAlignment, MAIN_AXIS)));
      if (p.crossAxisAlignment !== "center") args.push(named("crossAxisAlignment", dartEnum("CrossAxisAlignment", p.crossAxisAlignment, CROSS_AXIS)));
      if (p.mainAxisSize !== "max") args.push(named("mainAxisSize", dartEnum("MainAxisSize", p.mainAxisSize, MAIN_AXIS_SIZE)));
      if (p.spacing > 0 && ctx.options.spacing === "parameter") args.push(named("spacing", dartNumber(p.spacing)));
      args.push(...genChildren(node, ctx, node.type, p.spacing));
      return call(node.type, args);
    }
    case "Padding":
      return call("Padding", [named("padding", dartEdgeInsets(node.props.padding)), ...childArg(node, ctx)]);
    case "SizedBox": {
      const args: DartArg[] = [];
      if (node.props.width !== undefined) args.push(named("width", dartDimension(node.props.width)));
      if (node.props.height !== undefined) args.push(named("height", dartDimension(node.props.height)));
      args.push(...childArg(node, ctx));
      return call("SizedBox", args);
    }
    case "Center":
      return call("Center", childArg(node, ctx));
    case "Align":
      return call("Align", [named("alignment", dartAlignment(node.props.alignment)), ...childArg(node, ctx)]);
    case "Stack": {
      const args: DartArg[] = [];
      if (node.props.alignment !== "topLeft") args.push(named("alignment", dartAlignment(node.props.alignment)));
      if (node.props.fit === "expand") args.push(named("fit", raw("StackFit.expand")));
      if (node.children.length) args.push(named("children", list(node.children.map((c) => genNode(c, ctx)))));
      return call("Stack", args);
    }
    case "Positioned": {
      const p = node.props;
      const args: DartArg[] = [];
      for (const key of ["left", "top", "right", "bottom", "width", "height"] as const) {
        const v = p[key];
        if (v !== undefined) args.push(named(key, dartNumber(v)));
      }
      return call("Positioned", [...args, ...childArg(node, ctx)]);
    }
    case "Expanded":
      return call("Expanded", [...(node.props.flex !== 1 ? [named("flex", dartNumber(node.props.flex))] : []), ...childArg(node, ctx)]);
    case "Flexible": {
      const args: DartArg[] = [];
      if (node.props.flex !== 1) args.push(named("flex", dartNumber(node.props.flex)));
      if (node.props.fit === "tight") args.push(named("fit", raw("FlexFit.tight")));
      return call("Flexible", [...args, ...childArg(node, ctx)]);
    }
    case "Spacer":
      return call("Spacer", node.props.flex !== 1 ? [named("flex", dartNumber(node.props.flex))] : []);
    case "Unsupported":
      ctx.diagnostics.push({
        severity: "warning",
        code: "codegen/unsupported-widget",
        message: `Widget type "${node.originalType}" is not supported; exported as an empty SizedBox.shrink().`,
        nodeId: node.id,
        screenId: ctx.screenId,
      });
      return call("SizedBox.shrink");
  }
}

function screenClassNames(doc: ProjectDocument): Map<string, string> {
  const taken = new Set<string>();
  const names = new Map<string, string>();
  doc.screens.forEach((s, i) => {
    let base = toPascalCase(s.name, `Screen${i + 1}`);
    if (!base.endsWith("Screen")) base += "Screen";
    names.set(s.id, uniqueName(base, taken));
  });
  return names;
}

function generateScreenFile(screen: ScreenDocument, className: string, ctx: Ctx): ExportFile {
  ctx.screenId = screen.id;
  ctx.usesTokens = false;
  const body = call("Scaffold", [named("body", call("SafeArea", [named("child", genNode(screen.root, ctx))]))]);
  const returnExpr = printExpr(body, 4, 4 + "return ".length);

  const imports = [`import '${MATERIAL_IMPORT}';`];
  if (ctx.usesTokens) imports.push("", "import '../theme/app_tokens.dart';");

  const content = [
    ...imports,
    "",
    `class ${className} extends StatelessWidget {`,
    `  const ${className}({super.key});`,
    "",
    "  @override",
    "  Widget build(BuildContext context) {",
    `    return ${returnExpr};`,
    "  }",
    "}",
    "",
  ].join("\n");
  return { path: `lib/screens/${toSnakeCase(className)}.dart`, content };
}

function generateTokensFile(doc: ProjectDocument, ctx: Ctx): ExportFile {
  const lines = [`import '${MATERIAL_IMPORT}';`, ""];
  if (doc.theme.colors.length) {
    lines.push("abstract final class AppColors {");
    for (const t of doc.theme.colors) {
      lines.push(`  static const Color ${ctx.tokens.colors.get(t.id)} = ${printExpr(dartColorLiteral(t.value), 2, 2)};`);
    }
    lines.push("}", "");
  }
  if (doc.theme.textStyles.length) {
    lines.push("abstract final class AppTextStyles {");
    for (const t of doc.theme.textStyles) {
      const args = textStyleArgs(t.style, ctx, t.id);
      const expr = printExpr(call("TextStyle", args), 2, 2 + `static const TextStyle ${ctx.tokens.textStyles.get(t.id)} = `.length);
      lines.push(`  static const TextStyle ${ctx.tokens.textStyles.get(t.id)} = ${expr};`);
    }
    lines.push("}", "");
  }
  return { path: TOKENS_PATH, content: lines.join("\n") };
}

/** Pure: same document + options always yields byte-identical output. */
export function generateDart(doc: ProjectDocument, options: GenerateOptions = {}): GenerateResult {
  const diagnostics: Diagnostic[] = validateInvariants(doc).map((i) => ({
    severity: "error" as const,
    code: "document/invalid",
    message: `${i.path}: ${i.message}`,
  }));
  const ctx: Ctx = {
    doc,
    options: { spacing: options.spacing ?? "parameter" },
    tokens: buildTokenNames(doc),
    diagnostics,
    screenId: "",
    usesTokens: false,
  };

  const classNames = screenClassNames(doc);
  const files: ExportFile[] = doc.screens.map((s) => generateScreenFile(s, classNames.get(s.id) ?? "Screen", ctx));

  const hasTokens = doc.theme.colors.length > 0 || doc.theme.textStyles.length > 0;
  if (hasTokens) files.push(generateTokensFile(doc, ctx));

  const manifest = {
    generator: GENERATOR,
    project: doc.name,
    minFlutterVersion: ctx.options.spacing === "parameter" ? "3.27" : "3.10",
    dependencies: { flutter: "sdk", packages: [] as string[] },
    files: files.map((f) => f.path),
    screens: doc.screens.map((s) => ({ name: s.name, class: classNames.get(s.id), file: files.find((f) => f.path.endsWith(`${toSnakeCase(classNames.get(s.id) ?? "")}.dart`))?.path })),
  };
  files.push({ path: "flutter_ui_studio_manifest.json", content: `${JSON.stringify(manifest, null, 2)}\n` });
  files.push({ path: "README.md", content: readme(doc, classNames, manifest.minFlutterVersion, hasTokens) });

  return { files, diagnostics: ctx.diagnostics };
}

function readme(doc: ProjectDocument, classNames: Map<string, string>, minFlutter: string, hasTokens: boolean): string {
  const screens = doc.screens.map((s) => `- \`${classNames.get(s.id)}\` — ${s.name}`).join("\n");
  return [
    `# ${doc.name}`,
    "",
    `Generated by ${GENERATOR}. Copy the files under \`lib/\` into a Flutter project.`,
    "",
    "## Requirements",
    `- Flutter ${minFlutter} or newer (Material 3 buttons${minFlutter === "3.27" ? ", Row/Column \`spacing\`" : ""}).`,
    "- Dart 3 (for `abstract final class`).",
    "- No additional packages.",
    "",
    "## Screens",
    screens,
    "",
    hasTokens ? "Theme tokens are in `lib/theme/app_tokens.dart`.\n" : "",
    "Every screen is wrapped in `Scaffold` + `SafeArea`. Button handlers are empty (`() {}`); wire them up in your app.",
    "",
  ].join("\n");
}
