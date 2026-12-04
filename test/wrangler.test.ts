import { describe, expect, it } from "vitest";
import raw from "../wrangler.jsonc?raw";

// wrangler.jsonc uses only whole-line comments.
const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, "")) as {
  hyperdrive?: {
    binding: string;
    id: string;
    localConnectionString: string;
  }[];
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
