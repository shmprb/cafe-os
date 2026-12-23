import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePorts } from "../../scripts/private.mjs";

test("the local stack rejects wildcard bindings, missing ports and a second wildcard listener", () => {
  const ports = [{ HostIp: "127.0.0.1", HostPort: "51234" }];
  const host = [{ ip: "127.0.0.1", port: 51234 }];
  validatePorts(ports, [51234], host);
  assert.throws(() => validatePorts(ports, [51234, 51235], host));
  assert.throws(() => validatePorts(ports, [51234], []));
  for (const ip of ["0.0.0.0", "::", "192.168.0.1"]) {
    assert.throws(() => validatePorts([...ports, { HostIp: ip, HostPort: "51234" }], [51234], host));
    assert.throws(() => validatePorts(ports, [51234], [...host, { ip, port: 51234 }]));
  }
});
