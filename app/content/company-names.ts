/**
 * Display names the rule in `displayName` gets wrong, keyed by ticker. These
 * are brand spellings that title-casing EDGAR's upper-case name can't produce.
 * Not yet checked against all 100 companies in the database **(verify)**.
 */
export const COMPANY_NAMES: Record<string, string> = {
  ABBV: "AbbVie",
  BMY: "Bristol-Myers Squibb",
  IBM: "IBM",
  JPM: "JPMorgan Chase",
  KO: "Coca-Cola",
  LOW: "Lowe's",
  MCD: "McDonald's",
  MMM: "3M",
  NVDA: "NVIDIA",
  PEP: "PepsiCo",
  PYPL: "PayPal",
  T: "AT&T",
  UNH: "UnitedHealth Group",
};
