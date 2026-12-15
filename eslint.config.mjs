import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // underscore-prefixed bindings are intentionally discarded (API shape leftovers)
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // generated Prisma client
    "src/generated/**",
    // standalone scripts and scratch files
    "scripts/**",
    ".tmp_scripts/**",
    ".tmp_paper/**",
    "test-*.mjs",
    "check-orgs.js",
    "fix-first-user-admin.js",
  ]),
]);

export default eslintConfig;
