// Sites that are off by default (plan §7.4). Built into the package, shown read-only in options,
// changed only through a reviewed PR with a test. Patterns come from Desktop's privacy.rs (sensitive
// words, password managers) and Android's DefaultBlocklist.kt (banks, wallets, authenticators),
// turned into web hosts.

export type BlockReason = "payment" | "password" | "signin" | "health" | "government" | "yigly" | "unsupported";

/** Host suffixes: "example.com" matches example.com and any subdomain of it. */
const HOSTS: ReadonlyArray<readonly [string, BlockReason]> = [
  // Payments, wallets, card processors and their embedded frames
  ["paypal.com", "payment"],
  ["venmo.com", "payment"],
  ["cash.app", "payment"],
  ["stripe.com", "payment"],
  ["stripe.network", "payment"],
  ["braintreegateway.com", "payment"],
  ["adyen.com", "payment"],
  ["checkout.com", "payment"],
  ["squareup.com", "payment"],
  ["pay.google.com", "payment"],
  ["wise.com", "payment"],
  ["revolut.com", "payment"],
  ["paytm.com", "payment"],
  ["phonepe.com", "payment"],
  ["razorpay.com", "payment"],
  ["esewa.com.np", "payment"],
  ["khalti.com", "payment"],
  ["coinbase.com", "payment"],
  ["binance.com", "payment"],
  ["zellepay.com", "payment"],
  ["chase.com", "payment"],
  ["wellsfargo.com", "payment"],
  ["bankofamerica.com", "payment"],
  ["citi.com", "payment"],
  ["capitalone.com", "payment"],
  ["americanexpress.com", "payment"],
  ["discover.com", "payment"],
  ["usaa.com", "payment"],
  ["hsbc.com", "payment"],
  ["hsbc.co.uk", "payment"],
  ["barclays.co.uk", "payment"],
  ["lloydsbank.com", "payment"],
  ["monzo.com", "payment"],
  ["starlingbank.com", "payment"],
  ["n26.com", "payment"],
  ["onlinesbi.sbi", "payment"],
  ["sbi.co.in", "payment"],
  ["hdfcbank.com", "payment"],
  ["icicibank.com", "payment"],
  ["axisbank.com", "payment"],
  ["bankofbaroda.in", "payment"],
  // Password managers and authenticators
  ["1password.com", "password"],
  ["bitwarden.com", "password"],
  ["lastpass.com", "password"],
  ["dashlane.com", "password"],
  ["keepersecurity.com", "password"],
  ["nordpass.com", "password"],
  ["proton.me", "password"],
  ["roboform.com", "password"],
  ["enpass.io", "password"],
  ["authy.com", "password"],
  // Identity providers' sign-in pages
  ["accounts.google.com", "signin"],
  ["login.microsoftonline.com", "signin"],
  ["login.live.com", "signin"],
  ["account.live.com", "signin"],
  ["appleid.apple.com", "signin"],
  ["idmsa.apple.com", "signin"],
  ["login.yahoo.com", "signin"],
  ["okta.com", "signin"],
  ["auth0.com", "signin"],
  ["login.gov", "signin"],
  // Health portals
  ["mychart.org", "health"],
  ["mychart.com", "health"],
  ["patientportal.com", "health"],
  ["healthvault.com", "health"],
  // Government tax and ID
  ["irs.gov", "government"],
  ["ssa.gov", "government"],
  ["incometax.gov.in", "government"],
  ["uidai.gov.in", "government"],
  ["passportindia.gov.in", "government"],
  ["tax.service.gov.uk", "government"],
  // Yigly's own editor has its own checker
  ["yigly.app", "yigly"],
  ["yiglychecker.kharagedition.com", "yigly"],
  // Not supported in v1 (canvas-based editors)
  ["docs.google.com", "unsupported"],
  ["officeapps.live.com", "unsupported"],
  ["office.com", "unsupported"],
  ["sharepoint.com", "unsupported"],
];

/** Words that mark a bank or payment host when they are a whole label, e.g. "netbanking.example.in". */
const SENSITIVE_LABEL = /(^|[.-])(bank|banking|netbank|netbanking|onlinebanking|ebanking|ibanking|wallet|checkout|payment|payments|pay)([.-]|$)/;

function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

/** Why a host is off by default, or null when Yigly may run there. */
export function blockedHost(rawHost: string): BlockReason | null {
  const host = rawHost.toLowerCase().replace(/\.$/, "");
  if (!host) return "unsupported";
  for (const [suffix, reason] of HOSTS) if (hostMatches(host, suffix)) return reason;
  // The registrable part is not checked against the word list: "pay" in "paytrail" is not a label.
  if (SENSITIVE_LABEL.test(host)) return "payment";
  return null;
}

/** Only http(s) pages; the browser blocks the rest anyway (plan §7.4). */
export function blockedUrl(href: string): BlockReason | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return "unsupported";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "unsupported";
  return blockedHost(url.hostname);
}

export const BUILT_IN_SITES = HOSTS;
