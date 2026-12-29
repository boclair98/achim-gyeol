import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Static exports and browser artifacts can both contain bundled vendor code.
  globalIgnores([
    ".next/**",
    "out/**",
    "test-results/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
