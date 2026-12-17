// Worker bindings that `wrangler types` can't see: the Turnstile secret, and
// optional vars for the commit feed that production doesn't set (declared here,
// not in wrangler.jsonc, so they stay optional).
interface Env {
  /** Wrangler secret (`wrangler secret put`); never in vars, so it isn't in the generated types. */
  TURNSTILE_SECRET_KEY: string;
  /** Fine-grained, public-repo read-only token; only if GitHub rate-limits anonymous calls. */
  GITHUB_TOKEN?: string;
  /** Overrides https://api.github.com; used only by tests and local fixtures. */
  GITHUB_API_BASE?: string;
}
