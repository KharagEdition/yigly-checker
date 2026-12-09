import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: [".output/**", ".output-e2e/**", "tests/e2e/pages/dist/**", ".wxt/**", "node_modules/**", "test-results/**", "playwright-report/**"] },
  ...tseslint.configs.recommended,
  {
    rules: {
      // Security rules from the plan §11: no eval, no HTML strings built from text.
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Render text with textContent or Preact; never as HTML (plan §11)." },
        { property: "outerHTML", message: "Never build HTML from text (plan §11)." },
        { property: "insertAdjacentHTML", message: "Never build HTML from text (plan §11)." },
      ],
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
