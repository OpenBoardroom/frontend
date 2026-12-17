import { describe, expect, it } from "vitest";
import raw from "../wrangler.jsonc?raw";

// wrangler.jsonc uses only whole-line comments.
const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, "")) as {
  hyperdrive?: {
    binding: string;
    id: string;
    localConnectionString: string;
  }[];
  vars?: Record<string, string>;
  observability?: {
    enabled?: boolean;
    logs?: { enabled?: boolean; invocation_logs?: boolean };
  };
};

describe("Hyperdrive binding", () => {
  const [binding] = config.hyperdrive ?? [];

  it("binds HYPERDRIVE to the config Pulumi created", () => {
    // infrastructure's `hyperdrive_id` output (pulumi.yml run 47017521398).
    expect(binding?.binding).toBe("HYPERDRIVE");
    expect(binding?.id).toBe("79b19f87bdd046d48de02f2f55ec85cc");
  });

  it("connects locally only to the Compose database, as web_ro", () => {
    // The production host never appears in this repository.
    const local = new URL(binding?.localConnectionString ?? "");
    expect(local.username).toBe("web_ro");
    expect(local.hostname).toBe("127.0.0.1");
    expect(local.pathname).toBe("/openboardroom");
  });
});

describe("Report Hyperdrive binding", () => {
  const report = (config.hyperdrive ?? []).find(
    (h) => h.binding === "HYPERDRIVE_REPORT",
  );

  it("binds HYPERDRIVE_REPORT to the config Pulumi created", () => {
    // infrastructure's `report_hyperdrive_id` output (infrastructure PR #6).
    expect(report?.id).toBe("37d3b69519fa4575b953886115777faf");
  });

  it("connects locally only to the Compose database, as web_report", () => {
    const local = new URL(report?.localConnectionString ?? "");
    expect(local.username).toBe("web_report");
    expect(local.hostname).toBe("127.0.0.1");
    expect(local.pathname).toBe("/openboardroom");
  });
});

describe("Turnstile site key", () => {
  it("ships the production widget's key, never a test key", () => {
    // `wrangler deploy` ships vars as written; tests and dev override with --var
    // or .dev.vars. Cloudflare's test site keys start 1x, 2x or 3x.
    const key = config.vars?.TURNSTILE_SITE_KEY ?? "";
    expect(key).not.toMatch(/^[123]x/);
    expect(key).toBe("0x4AAAAAAGzixR9-tm0sW4vu");
  });
});

describe("Workers observability", () => {
  it("keeps console logs but drops invocation logs", () => {
    // Invocation logs record request headers, including cf-connecting-ip, next
    // to the time of each report POST. That would let a reader's IP be joined
    // to reader_reports.received_at (spec: reports are anonymous).
    expect(config.observability?.enabled).toBe(true);
    expect(config.observability?.logs?.enabled).toBe(true);
    expect(config.observability?.logs?.invocation_logs).toBe(false);
  });
});
