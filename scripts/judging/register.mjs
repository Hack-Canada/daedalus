// Lets plain `node` run this repo's TypeScript: "@/x" and extensionless imports.
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "../..");
const endings = ["", ".ts", ".tsx", ".mjs", ".js", "/index.ts"];

function locate(base) {
  for (const ending of endings) {
    const file = base + ending;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, next) {
    const fromRepo =
      context.parentURL?.startsWith("file:") &&
      !context.parentURL.includes("/node_modules/");
    if (fromRepo) {
      let base = null;
      if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2));
      else if (specifier.startsWith("."))
        base = path.resolve(
          path.dirname(fileURLToPath(context.parentURL)),
          specifier,
        );
      const file = base && locate(base);
      if (file) return next(pathToFileURL(file).href, context);
      // next has no export map, so plain Node needs the extension.
      if (/^next\/[a-z-]+$/.test(specifier)) return next(`${specifier}.js`, context);
    }
    return next(specifier, context);
  },
});
