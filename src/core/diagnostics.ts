export type DiagnosticSeverity = "error" | "warning" | "info";

/** Shared by layout validation and Dart codegen; surfaced together in the Diagnostics panel. */
export type Diagnostic = {
  severity: DiagnosticSeverity;
  /** Stable machine-readable code, e.g. `layout/unbounded-flex`. */
  code: string;
  message: string;
  nodeId?: string;
  screenId?: string;
};
