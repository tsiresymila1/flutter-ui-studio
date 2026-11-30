/** `lib/shared/responsive.dart`: the breakpoint helper used by responsive layouts. */
export const RESPONSIVE_PATH = "lib/shared/responsive.dart";

export const RESPONSIVE_CONTENT = [
  "import 'package:flutter/material.dart';",
  "",
  "/// The studio's responsive breakpoints: mobile < 768, tablet < 1024, desktop >= 1024.",
  "enum StudioBreakpoint { mobile, tablet, desktop }",
  "",
  "StudioBreakpoint studioBreakpointOf(BuildContext context) {",
  "  final width = MediaQuery.sizeOf(context).width;",
  "  if (width >= 1024) return StudioBreakpoint.desktop;",
  "  if (width >= 768) return StudioBreakpoint.tablet;",
  "  return StudioBreakpoint.mobile;",
  "}",
  "",
  "/// The value for the current breakpoint; a missing override falls back to the mobile value.",
  "T studioResponsive<T>(BuildContext context, {required T mobile, T? tablet, T? desktop}) {",
  "  switch (studioBreakpointOf(context)) {",
  "    case StudioBreakpoint.desktop:",
  "      return desktop ?? tablet ?? mobile;",
  "    case StudioBreakpoint.tablet:",
  "      return tablet ?? mobile;",
  "    case StudioBreakpoint.mobile:",
  "      return mobile;",
  "  }",
  "}",
  "",
].join("\n");
