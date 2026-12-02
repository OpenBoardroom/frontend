import { expect, test, vi } from "vitest";
import type { DbResult } from "../app/server/db/client";
import { createDb } from "../app/server/db/client";
import { dispatch } from "../app/server/dispatch";
import { healthQuery, healthz } from "../app/server/healthz";

const env = { HYPERDRIVE: { connectionString: "postgres://x" } };
const answering = (result: DbResult<unknown>) => ({
  query: vi.fn(async () => result),
  db: vi.fn(() => ({ destroy: async () => {} }) as never),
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

test("the health query is one Hyperdrive won't cache", () => {
  // Final review: a cached read would answer ok while the database is down.
  const compiled = healthQuery(
    createDb("postgres://web_ro:pw@127.0.0.1:1/openboardroom"),
  ).compile();
  expect(compiled.sql).toContain("now()");
  expect(compiled.sql).toContain('"published_meetings"');
});

test("healthz closes its client after the request", async () => {
  // Final review: a client left open holds its connection after a timeout.
  const destroy = vi.fn(async () => {});
  const waitUntil = vi.fn();
  await healthz(env, {
    query: vi.fn(async () => ({ ok: true as const, value: [] })),
    db: vi.fn(() => ({ destroy }) as never),
    waitUntil,
  });
  expect(destroy).toHaveBeenCalled();
  expect(waitUntil).toHaveBeenCalledTimes(1);
});

test("a redirect host redirects /healthz/db too", async () => {
  const health = vi.fn(async () => new Response("ok"));
  const res = await dispatch(
    new Request("https://brdrmr.com/healthz/db"),
    vi.fn(),
    vi.fn(),
    health,
  );
  expect(res.status).toBe(301);
  expect(health).not.toHaveBeenCalled();
});
