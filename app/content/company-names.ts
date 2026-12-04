/**
 * Display names the rule in `displayName` gets wrong, keyed by ticker: brand
 * spellings that title-casing EDGAR's registrant name can't produce. Checked
 * against all 100 S&P 100 names in test/fixtures/company-names.json.
 */
export const COMPANY_NAMES: Record<string, string> = {
  ABBV: "AbbVie",
  AMZN: "Amazon.com",
  BLK: "BlackRock",
  BMY: "Bristol-Myers Squibb",
  COP: "ConocoPhillips",
  CVS: "CVS Health",
  FDX: "FedEx",
  GEV: "GE Vernova",
  IBM: "IBM",
  JPM: "JPMorgan Chase",
  KO: "Coca-Cola",
  LOW: "Lowe's",
  MCD: "McDonald's",
  MMM: "3M",
  NEE: "NextEra Energy",
  NOW: "ServiceNow",
  NVDA: "NVIDIA",
  PEP: "PepsiCo",
  PYPL: "PayPal",
  RTX: "RTX",
  SCHW: "Charles Schwab",
  SO: "Southern Company",
  T: "AT&T",
  TMUS: "T-Mobile US",
  UNH: "UnitedHealth Group",
  USB: "U.S. Bancorp",
  XOM: "ExxonMobil",
};
