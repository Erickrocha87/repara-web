import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const DEMO_MESSAGE =
  "Demo code may only be imported by src/server/painel/repositorio.ts (spec AC-2).";
const DEMO_PATHS = [
  "@/server/demo",
  "@/server/demo/**",
  "**/server/demo",
  "**/server/demo/**",
];
// esquery regex literals cannot contain a slash: `\x2f` is the slash.
const DEMO_PATH_REGEX = "server\\x2fdemo";
const SERVER_DEMO_PATH_REGEX = "(^|\\x2f)demo(\\x2f|$)";

function restrictedImports(group) {
  return { patterns: [{ group, message: DEMO_MESSAGE }] };
}

function restrictedSyntax(regex) {
  return [
    `ImportExpression[source.value=/${regex}/]`,
    `ImportExpression[source.quasis.0.value.raw=/${regex}/]`,
    `CallExpression[callee.name="require"][arguments.0.value=/${regex}/]`,
    `CallExpression[callee.name="require"][arguments.0.quasis.0.value.raw=/${regex}/]`,
  ].map((selector) => ({ selector, message: DEMO_MESSAGE }));
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Demo code (fixtures and in-memory repository) must stay isolated (spec AC-2):
  // only the selection point may import it. Static imports and `export from`
  // are covered by `no-restricted-imports`; `import()` and `require()` by
  // `no-restricted-syntax`. A path built at runtime cannot be caught by lint:
  // do not do that (and the demo chunk is dropped from production builds anyway).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", restrictedImports(DEMO_PATHS)],
      "no-restricted-syntax": ["error", ...restrictedSyntax(DEMO_PATH_REGEX)],
    },
  },
  // Inside src/server, relative paths to a `demo` folder are the demo too
  // (`../demo`, `./demo/x`). Elsewhere a folder named `demo` is unrelated.
  {
    files: ["src/server/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        restrictedImports([...DEMO_PATHS, "**/demo", "**/demo/**"]),
      ],
      "no-restricted-syntax": ["error", ...restrictedSyntax(SERVER_DEMO_PATH_REGEX)],
    },
  },
  {
    files: ["src/server/painel/repositorio.ts", "src/server/demo/**"],
    rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
  },
]);

export default eslintConfig;
