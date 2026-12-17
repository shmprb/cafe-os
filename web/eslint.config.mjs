import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
const config = [...next,...ts,{ignores:[".next/**","out/**","build/**","test-results/**","playwright-report/**","next-env.d.ts",".checks/**"]}];
export default config;
