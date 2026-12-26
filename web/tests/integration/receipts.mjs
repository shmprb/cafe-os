import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const worker = fileURLToPath(new URL("../../scripts/marketing.mjs", import.meta.url));

// Exercise the actual report-only CLI in the disposable transaction test database.
export async function testReceipts(db, config, org, person) {
  assert.match(config.database, /^cafe_test_[0-9a-f]{32}$/);
  assert.equal(config.host, "127.0.0.1");
  const {
    rows: [{ id: campaign }],
  } = await db.query(
    "insert into cafe_private.campaigns(org,title,channel,audience,recurring,starts,body,gift,template,header,rate) values($1,'Report','sms','all',false,now(),'Demo','','demo','COFFEE',50) returning id",
    [org],
  );
  await db.query(
    "insert into cafe_private.deliveries(org,person,campaign,occasion,gift,status,provider_id) select $1,$2,$3,k,'','accepted',k from unnest(array['one','two']) k",
    [org, person, campaign],
  );
  const folder = mkdtempSync(join(tmpdir(), "cafe-receipts-"));
  const file = join(folder, "report.json"),
    settings = join(folder, "empty.json");
  try {
    writeFileSync(settings, "{}");
    const url = new URL("postgres://127.0.0.1/" + config.database);
    url.username = config.user;
    url.password = config.password;
    url.port = String(config.port);
    function run(rows, error) {
      writeFileSync(file, JSON.stringify(rows));
      const result = spawnSync(
        process.execPath,
        [worker, "--live", "--report", file],
        {
          windowsHide: true,
          encoding: "utf8",
          timeout: 30000,
          env: {
            ...process.env,
            MARKETING_DATABASE_URL: url.href,
            MARKETING_CONFIG: settings,
          },
        },
      );
      assert.equal(result.status, error ? 1 : 0, result.stderr);
      if (error) assert.match(result.stderr, error);
    }
    const snapshot = async () =>
      (
        await db.query(
          "select status,cost,xmin::text as version from cafe_private.deliveries where org=$1 and campaign=$2 order by provider_id",
          [org, campaign],
        )
      ).rows;
    const first = {
      org,
      campaign,
      providerId: "one",
      status: "delivered",
      paise: 250,
    };
    const second = { ...first, providerId: "two", status: "failed", paise: 0 };
    run([first]);
    const original = await snapshot();
    assert.equal(original[0].cost, 250);
    assert.equal(original[0].status, "delivered");
    run([first, first]);
    assert.deepEqual(await snapshot(), original);
    for (const change of [
      { paise: 999 },
      { status: "failed" },
      { providerId: "unknown" },
    ]) {
      run(
        [second, { ...first, ...change }],
        /Unknown or conflicting receipt at row 2/,
      );
      assert.deepEqual(await snapshot(), original);
    }
    run([second, { ...second, paise: 1 }], /conflicting receipt at row 2/);
    run([second, { ...first, paise: 0.5 }], /Invalid provider report at row 2/);
    assert.deepEqual(await snapshot(), original);
    run([second, second]);
    assert.equal((await snapshot())[1].cost, 0);
    console.log(
      "PASS receipt replay without writes, original cost, conflicts, diagnostics and full rollback",
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
