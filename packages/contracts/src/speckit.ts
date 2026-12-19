import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const SpecKitIntegration = Schema.Literals([
  "claude",
  "copilot",
  "codex",
  "cursor",
  "gemini",
  "opencode",
  "grok",
  "antigravity",
]);
export type SpecKitIntegration = typeof SpecKitIntegration.Type;

export const SpecKitExtensionName = Schema.Literals(["bug", "assess"]);
export type SpecKitExtensionName = typeof SpecKitExtensionName.Type;

export const SpecKitStatusInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
});
export type SpecKitStatusInput = typeof SpecKitStatusInput.Type;

export const SpecKitStatusResult = Schema.Struct({
  specifyAvailable: Schema.Boolean,
  specifyVersion: Schema.NullOr(Schema.String),
  uvxAvailable: Schema.Boolean,
  initialized: Schema.Boolean,
});
export type SpecKitStatusResult = typeof SpecKitStatusResult.Type;

export const SpecKitRunInput = Schema.Union([
  Schema.Struct({
    cwd: TrimmedNonEmptyString,
    action: Schema.Literal("init"),
    integration: SpecKitIntegration,
  }),
  Schema.Struct({
    cwd: TrimmedNonEmptyString,
    action: Schema.Literal("extension-add"),
    extension: SpecKitExtensionName,
  }),
]);
export type SpecKitRunInput = typeof SpecKitRunInput.Type;

export const SpecKitRunResult = Schema.Struct({
  ok: Schema.Boolean,
  command: Schema.String,
  stdout: Schema.String,
  stderr: Schema.String,
  exitCode: Schema.NullOr(Schema.Number),
});
export type SpecKitRunResult = typeof SpecKitRunResult.Type;

export class SpecKitCliError extends Schema.TaggedError<SpecKitCliError>()("SpecKitCliError", {
  message: TrimmedNonEmptyString,
  cause: Schema.optional(Schema.Defect()),
}) {}
