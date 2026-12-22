import { NodeApiError } from "n8n-workflow";
import { bspErrorPostReceive, mapBspError } from "../transport";
import { Lidmo } from "../Lidmo.node";

const KEY = "lidmo_sk_supersecret123";

test("402 → subscription suspended", () => {
  expect(
    mapBspError(402, { error: { code: "billing_suspended", message: "x" } }).message,
  ).toMatch(/assinatura.*suspensa/i);
});

test.each([401, 403])("%s → invalid key, without echoing the key", (status) => {
  const r = mapBspError(status, {
    error: { code: "unauthorized", message: `bad key ${KEY}` },
  });
  expect(r.message).toMatch(/API key inválida|não autorizado/i);
  expect(JSON.stringify(r)).not.toMatch(/lidmo_sk_/);
});

test("connector 400 generic → surfaces the server message as-is", () => {
  expect(
    mapBspError(400, {
      error: { code: "invalid_event", message: "event failed validation" },
      request_id: "r1",
    }).message,
  ).toMatch(/event failed validation|inválid/i);
});

test("422 → surfaces {code,message} detail", () => {
  const r = mapBspError(422, {
    error: { code: "invalid_template", message: "template not approved" },
  });
  expect(r.message).toMatch(/template not approved/i);
  expect(r.description).toMatch(/invalid_template/);
});

test("top-level {code,message} still works as a fallback", () => {
  const r = mapBspError(422, { code: "invalid_template", message: "flat shape" });
  expect(r.message).toBe("flat shape");
  expect(r.description).toMatch(/invalid_template/);
});

test("nested envelope wins over top-level fields", () => {
  const r = mapBspError(400, {
    code: "outer",
    message: "outer msg",
    error: { code: "inner", message: "inner msg" },
  });
  expect(r.message).toBe("inner msg");
  expect(r.description).toMatch(/inner/);
});

test("nested {error:{code,message}} carrying a key is fully redacted", () => {
  const r = mapBspError(422, {
    error: { code: `c_${KEY}`, message: `leak ${KEY} tail` },
  });
  expect(JSON.stringify(r)).not.toMatch(/lidmo_sk_|supersecret/);
  expect(r.message).toContain("[redacted]");
});

test("default fallback uses body message/code, tolerates junk body", () => {
  expect(mapBspError(500, { error: { code: "boom", message: "oops" } }).message).toMatch(
    /oops/,
  );
  expect(mapBspError(500, undefined).message).toMatch(/500/);
  expect(mapBspError(500, "html").message).toMatch(/500/);
});

test("server-supplied text containing a key is redacted on every branch", () => {
  for (const s of [400, 401, 402, 403, 422, 500]) {
    const r = mapBspError(s, { error: { code: `c_${KEY}`, message: `leak ${KEY}` } });
    expect(JSON.stringify(r)).not.toMatch(/lidmo_sk_/);
  }
});

describe("bspErrorPostReceive", () => {
  const ctx = {
    getNode: () => ({
      name: "Lidmo",
      type: "n8n-nodes-lidmo.lidmo",
      typeVersion: 1,
      position: [0, 0],
      parameters: {},
      id: "x",
    }),
  };
  const run = (statusCode: number, body: unknown) =>
    bspErrorPostReceive.call(ctx as never, [{ json: {} }], {
      statusCode,
      body,
    } as never);

  test("422 NodeApiError payload carries the nested code", async () => {
    const err = await run(422, { error: { code: "invalid_asset", message: "m" } }).catch((e) => e);
    expect(err.description).toMatch(/invalid_asset/);
    expect(err.message).toBe("m");
  });

  test("2xx passes items through", async () => {
    await expect(run(200, {})).resolves.toEqual([{ json: {} }]);
  });

  it.each([401, 403, 400, 422, 500])(
    "%s: real NodeApiError keeps mapped message/description, no key",
    async (status) => {
      const body = { error: { code: `c_${KEY}`, message: `msg ${KEY}` } };
      const mapped = mapBspError(status, body);
      const err = await run(status, body).catch((e) => e);
      expect(err).toBeInstanceOf(NodeApiError);
      expect(err.message).toBe(mapped.message);
      expect(err.description).toBe(mapped.description);
      expect(JSON.stringify([err.message, err.description])).not.toMatch(/lidmo_sk_/);
    },
  );

  test("key with ./+ characters leaves no surviving tail", async () => {
    const err = await run(500, { error: { code: "c", message: "x lidmo_sk_ab.cd+ef/gh=" } }).catch((e) => e);
    expect(err.message).not.toMatch(/ab\.cd|ef\/gh/);
  });

  test("4xx throws NodeApiError with mapped message, no key", async () => {
    const err = await run(402, {
      error: { code: "billing_suspended", message: KEY },
    }).catch((e) => e);
    expect(err).toBeInstanceOf(NodeApiError);
    expect(err.message).toMatch(/assinatura.*suspensa/i);
    expect(JSON.stringify([err.message, err.description])).not.toMatch(
      /lidmo_sk_/,
    );
  });
});

test("every BSP operation ignores HTTP status errors and wires the postReceive handler", () => {
  const props = new Lidmo().description.properties;
  let n = 0;
  for (const p of props) {
    for (const o of (p.options ?? []) as Array<{ routing?: any }>) {
      if (!o.routing?.request) continue;
      n++;
      expect(o.routing.request.ignoreHttpStatusErrors).toBe(true);
      expect(o.routing.output.postReceive).toContain(bspErrorPostReceive);
    }
  }
  expect(n).toBe(9);
});
