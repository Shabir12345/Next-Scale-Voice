import tailwind from "eslint-plugin-tailwindcss";
import nextConfig from "eslint-config-next";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...nextConfig,
  ...tailwind.configs["flat/recommended"],
  {
    files: ["**/*.{ts,tsx}"],
    settings: {
      tailwindcss: {
        callees: ["cn"],
        config: "tailwind.config.ts",
      },
    },
    rules: {
      "tailwindcss/classnames-order": "warn",
      "tailwindcss/no-custom-classname": "off",
    },
  },
  prettier,
  {
    ignores: ["**/*.d.ts", "node_modules/", ".next/", "out/"],
  },
]);
