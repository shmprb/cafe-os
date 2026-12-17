import { defineConfig } from "@playwright/test";
export default defineConfig({
testDir:"./tests/e2e",workers:1,retries:0,timeout:210000,expect:{timeout:60000},
use:{channel:process.env.PLAYWRIGHT_CHANNEL || "chrome",baseURL:process.env.CAFE_TEST_URL ?? "http://127.0.0.1:3000",headless:true,viewport:{width:1024,height:800},screenshot:'only-on-failure'},
webServer:process.env.CAFE_TEST_URL ? undefined : {command:"npm run dev -- --hostname 127.0.0.1",url:"http://127.0.0.1:3000/auth/login",reuseExistingServer:true,timeout:120000}
});
