import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import preact from "@preact/preset-vite";
import { build, defineConfig, type Plugin } from "vite";

const here = import.meta.dirname;
const roots = (process.env.TRAILNET_GAME_ROOTS ?? "../games").split(",").map((r) => resolve(here, r));

const dist = resolve(here, process.env.TRAILNET_DIST ?? "dist");

/** Finds game modules on disk, so adding one never means editing the core. Each brings its theme, and the build stops without one. */
function games(): Plugin {
  const id = "virtual:games";
  return {
    name: "trailnet-games",
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(loaded) {
      if (loaded !== `\0${id}`) return null;
      const dirs = roots.flatMap((root) =>
        existsSync(root) ? readdirSync(root).map((d) => resolve(root, d)) : [],
      ).filter((d) => existsSync(resolve(d, "game.json")));
      const lines = dirs.map((d, i) =>
        `import m${i} from ${JSON.stringify(resolve(d, "web/index.ts"))};\n` +
        `import j${i} from ${JSON.stringify(resolve(d, "game.json"))};\n` +
        `import ${JSON.stringify(resolve(d, "web/theme.css"))};`);
      return `${lines.join("\n")}\nexport default [${dirs.map((_, i) => `[j${i}, m${i}]`).join(",")}];`;
    },
  };
}

/** Font files for letters beyond basic Latin and Western European. Few pages need one, so it's saved the first time it's used. */
const extraLetters = (file: string): boolean => file.endsWith(".woff2") && !/-latin-(?!ext-)/.test(file);

/** Builds the service worker last, with the exact list of files this version consists of. */
function serviceWorker(): Plugin {
  let files: string[] = [];
  return {
    name: "trailnet-sw",
    apply: "build",
    writeBundle(_, bundle) {
      files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
    },
    async closeBundle() {
      const pub = readdirSync(resolve(here, "public"));
      const list = [...new Set([...files, ...pub])].filter((f) => f !== "index.html" && !f.endsWith(".woff") && !extraLetters(f)).sort();
      const hash = createHash("sha256");
      for (const f of ["index.html", ...list]) hash.update(f).update(readFileSync(resolve(dist, f)));
      await build({
        configFile: false,
        logLevel: "warn",
        define: {
          __FILES__: JSON.stringify(["/", ...list.map((f) => `/${f}`)]),
          __BUILD__: JSON.stringify(hash.digest("hex").slice(0, 12)),
        },
        build: {
          outDir: dist,
          emptyOutDir: false,
          copyPublicDir: false,
          lib: { entry: resolve(here, "src/sw.ts"), formats: ["iife"], name: "sw", fileName: () => "sw.js" },
        },
      });
    },
  };
}

export default defineConfig({
  plugins: [preact(), games(), serviceWorker()],
  resolve: {
    alias: { "@core": resolve(here, "src/core"), preact: resolve(here, "node_modules/preact"), "@fontsource-variable": resolve(here, "node_modules/@fontsource-variable"), "@fontsource": resolve(here, "node_modules/@fontsource") },
  },
  build: { target: "es2023", assetsInlineLimit: 0, outDir: dist, emptyOutDir: true },
  server: {
    fs: { allow: [resolve(here, "..")] },
    proxy: { "/api": "http://127.0.0.1:8420", "/data": "http://127.0.0.1:8420", "/health": "http://127.0.0.1:8420" },
  },
  test: { include: ["tests/**/*.test.ts", "../games/*/web/**/*.test.ts"] },
} as Parameters<typeof defineConfig>[0]);
