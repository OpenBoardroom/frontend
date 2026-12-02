import { expect, test, vi } from "vitest";
import type { DbResult } from "../app/server/db/client";
import { dispatch } from "../app/server/dispatch";
import { healthz } from "../app/server/healthz";

const env = { HYPERDRIVE: { connectionString: "postgres://x" } };
const answering = (result: DbResult<unknown>) => ({
  query: vi.fn(async () => result),
  db: vi.fn(() => ({}) as never),
});

test("healthz ok", async () => {
  const res = await healthz(env, answering({ ok: true, value: [] }));
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});

test("healthz unavailable", async () => {
  const res = await healthz(
    env,
    answering({ ok: false, reason: "unavailable" }),
  );
  expect(res.status).toBe(503);
  expect(await res.text()).toBe("unavailable");
});

test("healthz without a binding is unavailable", async () => {
  const res = await healthz({});
  expect(res.status).toBe(503);
});

test("healthz is never cached", async () => {
  for (const result of [
    { ok: true, value: [] },
    { ok: false, reason: "unavailable" },
  ] as const) {
    const res = await healthz(env, answering(result));
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("content-type")).toContain("text/plain");
  }
});

test("dispatch routes /healthz/db to the health check", async () => {
  const assets = vi.fn(async () => new Response("asset"));
  const app = vi.fn(async () => new Response("app"));
  const health = vi.fn(async () => new Response("ok"));
  const res = await dispatch(
    new Request("https://openboardroom.org/healthz/db"),
    assets,
    app,
    health,
  );
  expect(await res.text()).toBe("ok");
  expect(assets).not.toHaveBeenCalled();
  expect(app).not.toHaveBeenCalled();
});
