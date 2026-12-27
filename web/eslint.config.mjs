import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const typed = "lib/validation/typed.ts";
const config = [
  ...next,
  ...ts,
  { ignores: [".next/**", "out/**", "build/**", "test-results/**", "playwright-report/**", "next-env.d.ts", ".checks/**"] },
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
    },
  },
  {
    // The library is set up once, in the file this names.
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "features/**/*.{ts,tsx}", "lib/**/*.ts"],
    ignores: ["lib/validation/zod.ts"],
    rules: { "no-restricted-imports": ["error", { paths: [{ name: "zod", message: "Import z from lib/validation/zod.ts." }] }] },
  },
  {
    // The server reads typed values with the same functions, so a second copy of a rule would drift from it.
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "features/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: ":matches(JSXAttribute[name.name='onChange'], Property[key.name='onChange']) :matches(CallExpression[callee.property.name=/^(slice|substring|substr)$/], CallExpression[callee.property.name=/^replace(All)?$/][arguments.0.regex])",
          message: `Cutting text here can split an emoji or change what was meant. Use limit() or cleanCode() from ${typed}.`,
        },
        { selector: "JSXAttribute[name.name='htmlMaxLength']", message: `The browser counts an emoji as two characters or more. Use limit() from ${typed}.` },
        { selector: "Literal[regex.pattern=/@/]", message: `Use isEmail() from ${typed}.` },
        { selector: "CallExpression[callee.property.name='toFixed'][arguments.0.value=2]", message: "Use money() from components/loyalty/format.ts." },
      ],
    },
  },
];

export default config;
