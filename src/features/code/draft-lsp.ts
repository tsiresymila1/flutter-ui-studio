/** Builds a throwaway Dart project around an in-progress function/custom-widget body so the LSP can complete inside it. */

export type DraftLspContext = {
  /** Parameters or custom-widget props in scope. */
  props?: readonly { name: string; type: string }[];
  /** Project variables offered as `ref.watch(...)` locals. */
  variables?: readonly { name: string; type: string }[];
};

const PUBSPEC = `name: studio_draft
environment:
  sdk: ">=3.0.0 <4.0.0"
dependencies:
  flutter:
    sdk: flutter
  flutter_riverpod: ^3.0.0
`;

/** The draft starts at `lineOffset` (0-based) in `lib/draft.dart`; Monaco positions are relative to the draft. */
export function draftLspFiles(draft: string, ctx: DraftLspContext = {}): { files: { path: string; content: string }[]; lineOffset: number; path: string } {
  const declarations = (ctx.props ?? []).map((p) => `  ${p.type} ${p.name};`);
  const watched = (ctx.variables ?? []).map((v) => `  final ${v.name}Value = ref.watch(${v.name}Provider);`);
  const lines = [
    "import 'package:flutter/material.dart';",
    "import 'package:flutter_riverpod/flutter_riverpod.dart';",
    "",
    "// ignore: unused_element",
    "void studioDraft(WidgetRef ref) {",
    ...declarations,
    ...watched,
    ...draft.split("\n"),
    "}",
    "",
  ];
  return {
    files: [{ path: "pubspec.yaml", content: PUBSPEC }, { path: "lib/draft.dart", content: lines.join("\n") }],
    lineOffset: 5 + declarations.length + watched.length,
    path: "lib/draft.dart",
  };
}
