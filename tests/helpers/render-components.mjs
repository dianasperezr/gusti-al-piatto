import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Render the real TSX components in Node, without a browser or extra dependencies.
const sourceRoot = new URL("../../src/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".css")) return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (specifier === "next/image") {
      const resolved = nextResolve("next/image.js", context);
      return { url: "data:text/javascript," + encodeURIComponent(`import image from ${JSON.stringify(resolved.url)}; export default image.default;`), shortCircuit: true };
    }
    const local = specifier.startsWith("@/") ? new URL(specifier.slice(2), sourceRoot)
      : specifier.startsWith(".") && context.parentURL?.startsWith(sourceRoot.href) ? new URL(specifier, context.parentURL) : null;
    if (local) {
      for (const extension of ["", ".ts", ".tsx"]) {
        const url = new URL(local.href + extension);
        if (existsSync(url)) return nextResolve(url.href, context);
      }
    }
    if (["next/link", "next/image", "next/dynamic", "next/navigation"].includes(specifier)) return nextResolve(specifier + ".js", context);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(sourceRoot.href) || !url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      fileName: fileURLToPath(url),
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
