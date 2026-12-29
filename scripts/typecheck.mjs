// Type check of the app: its own code and the desktop app's modules that are part of the build.
//
// The compiler also reads every file those modules name for a type only (a dialog's props, a window's state), which
// is most of the desktop app: files that call desktop commands the phone does not have, checked by the desktop's
// own build. Their errors are left out; an error in a file of the build is not.
import ts from "typescript";
import { join, relative } from "node:path";
import { root, runtimeFiles } from "./graph.mjs";

const configPath = join(root, "tsconfig.json");
const config = ts.getParsedCommandLineOfConfigFile(configPath, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram({ rootNames: config.fileNames, options: config.options });
const inBuild = new Set(await runtimeFiles());
const ours = (file) => {
  const path = relative(root, file);
  return !path.startsWith("opentrader/") && !path.startsWith(".deps/") ? !path.startsWith("node_modules/") : inBuild.has(path);
};

const diagnostics = ts.getPreEmitDiagnostics(program).filter((d) => !d.file || ours(d.file.fileName));
const host = { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => "\n" };
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, host));
  console.error(`${diagnostics.length} error${diagnostics.length === 1 ? "" : "s"}`);
  process.exit(1);
}
console.log(`typecheck: ${program.getSourceFiles().filter((f) => ours(f.fileName)).length} files, no errors`);
