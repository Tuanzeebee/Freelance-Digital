import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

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
    // vendor pdf.js worker copied by predev/prebuild
    "public/pdf.worker.min.mjs",
    // OCR engine copied by predev/prebuild
    "public/ocr/**",
  ]),
  {
    rules: {
      "@next/next/no-img-element": "off"
    }
  },
  // Browser UAT scripts run by plain Node (CommonJS), not bundled with the app.
  {
    files: ["e2e/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off"
    }
  }
]);

export default eslintConfig;
