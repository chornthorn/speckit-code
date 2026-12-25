import {
  SpecKitCliError,
  type SpecKitRunInput,
  type SpecKitRunResult,
  type SpecKitStatusInput,
  type SpecKitStatusResult,
} from "@t3tools/contracts/speckit";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ProcessRunner from "../processRunner.ts";

const SPEC_KIT_GIT_SOURCE = "git+https://github.com/github/spec-kit.git";
const PROBE_TIMEOUT = "10 seconds";
const RUN_TIMEOUT = "90 seconds";
const MAX_OUTPUT_BYTES = 256 * 1024;

export function buildSpecifyArgs(input: SpecKitRunInput): ReadonlyArray<string> {
  switch (input.action) {
    case "init":
      return ["init", ".", "--integration", input.integration];
    case "extension-add":
      return ["extension", "add", input.extension];
  }
}

export class SpecKitCliRunner extends Context.Service<
  SpecKitCliRunner,
  {
    readonly status: (
      input: SpecKitStatusInput,
    ) => Effect.Effect<SpecKitStatusResult, SpecKitCliError>;
    readonly run: (input: SpecKitRunInput) => Effect.Effect<SpecKitRunResult, SpecKitCliError>;
  }
>()("t3/project/SpecKitCliRunner") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const processRunner = yield* ProcessRunner.ProcessRunner;

  const probeBinary = Effect.fnUntraced(function* (command: string) {
    const result = yield* processRunner
      .run({
        command,
        args: ["--version"],
        timeout: PROBE_TIMEOUT,
        maxOutputBytes: 16 * 1024,
        outputMode: "truncate",
      })
      .pipe(Effect.option);
    if (result._tag === "None" || result.value.code !== 0) {
      return { available: false, version: null };
    }
    const line =
      result.value.stdout
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .find((entry) => entry.length > 0) ?? null;
    return { available: true, version: line };
  });

  const status: SpecKitCliRunner["Service"]["status"] = Effect.fn("SpecKitCliRunner.status")(
    function* (input) {
      const specifyDir = path.join(input.cwd, ".specify");
      const [initialized, specifyProbe, uvxProbe] = yield* Effect.all([
        fileSystem.exists(specifyDir).pipe(Effect.orElseSucceed(() => false)),
        probeBinary("specify"),
        probeBinary("uvx"),
      ]);
      return {
        specifyAvailable: specifyProbe.available,
        specifyVersion: specifyProbe.version,
        uvxAvailable: uvxProbe.available,
        initialized,
      };
    },
  );

  const run: SpecKitCliRunner["Service"]["run"] = Effect.fn("SpecKitCliRunner.run")(
    function* (input) {
      const cwdExists = yield* fileSystem.exists(input.cwd).pipe(Effect.orElseSucceed(() => false));
      if (!cwdExists) {
        return yield* new SpecKitCliError({
          message: `Workspace directory does not exist: ${input.cwd}`,
        });
      }

      const [specifyProbe, uvxProbe] = yield* Effect.all([
        probeBinary("specify"),
        probeBinary("uvx"),
      ]);

      const specifyArgs = buildSpecifyArgs(input);
      let command: string;
      let args: ReadonlyArray<string>;

      if (specifyProbe.available) {
        command = "specify";
        args = specifyArgs;
      } else if (uvxProbe.available) {
        command = "uvx";
        args = ["--from", SPEC_KIT_GIT_SOURCE, "specify", ...specifyArgs];
      } else {
        return yield* new SpecKitCliError({
          message:
            "Neither `specify` nor `uvx` was found on PATH. Install uv and run `uv tool install specify-cli` first.",
        });
      }

      const output = yield* processRunner
        .run({
          command,
          args,
          cwd: input.cwd,
          timeout: RUN_TIMEOUT,
          maxOutputBytes: MAX_OUTPUT_BYTES,
          outputMode: "truncate",
        })
        .pipe(
          Effect.mapError(
            (cause) =>
              new SpecKitCliError({
                message: `Failed to execute ${command} ${args.join(" ")}: ${cause.message}`,
                cause,
              }),
          ),
        );

      const exitCode = output.code === null ? null : Number(output.code);
      return {
        ok: exitCode === 0 && !output.timedOut,
        command: `${command} ${args.join(" ")}`,
        stdout: output.stdout,
        stderr: output.stderr,
        exitCode,
      };
    },
  );

  return SpecKitCliRunner.of({ status, run });
});

export const layer = Layer.effect(SpecKitCliRunner, make);
