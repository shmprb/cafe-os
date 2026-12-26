import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../../scripts/providers.mjs";
import { authDestination } from "../../components/auth/destinations";
import { operation } from "../../lib/validation/operations";
const job = {
  phone: "+919000000000",
  channel: "sms",
  template: "approved",
  body: "Welcome",
  header: "COFFEE",
};
const sms = { token: "example", templates: { approved: { header: "COFFEE" } } };
test("MSG91 only uses a mapped sender and records acceptance separately from delivery", async () => {
  let n = 0;
  const mock: typeof fetch = async (url, options) => {
    n++;
    assert.equal(url, "https://control.msg91.com/api/v5/flow");
    assert.equal(
      JSON.parse(String(options?.body)).recipients[0].VAR1,
      "Welcome",
    );
    return Response.json({ type: "success", message: "sms-1" });
  };
  assert.equal(
    (await dispatch({ ...job, header: "OTHER" }, { sms }, mock)).status,
    "failed",
  );
  assert.deepEqual(await dispatch(job, { sms }, mock), {
    status: "accepted",
    id: "sms-1",
  });
  assert.equal(n, 1);
});
test("Meta header and body, failed and ambiguous sends", async () => {
  const wa = { ...job, channel: "whatsapp" };
  const config = { whatsapp: { ...sms, phoneId: "1234", version: "v22.0" } };
  const mock: typeof fetch = async (url, options) => {
    assert.equal(url, "https://graph.facebook.com/v22.0/1234/messages");
    const [header, body] = JSON.parse(String(options?.body)).template
      .components;
    assert.equal(header.parameters[0].text, "COFFEE");
    assert.equal(body.parameters[0].text, "Welcome");
    return Response.json({ messages: [{ id: "wa-1" }] });
  };
  assert.deepEqual(await dispatch(wa, config, mock), {
    status: "accepted",
    id: "wa-1",
  });
  assert.equal(
    (
      await dispatch(wa, config, async () => {
        throw Error();
      })
    ).status,
    "unknown",
  );
  assert.equal(
    (await dispatch(wa, config, async () => new Response("", { status: 400 })))
      .status,
    "failed",
  );
});
test("QR sign-in preserves the intended café and strips untrusted fields", () => {
  const c = "6488eee5-249e-4304-89b7-c19fb84249c9";
  const path = "/my?c=" + c + "&invite=" + c + "&focus=feedback";
  assert.equal(authDestination(path + "&admin=1", "/"), path);
  assert.equal(
    operation({
      op: "cafe_club",
      params: { c, action: "feedback", payload: { stars: 6, note: "" } },
    }),
    null,
  );
});
