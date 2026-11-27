/**
 * Networks (ASNs) of hosting and cloud providers. A request from one of them comes from a
 * server, a VPN or a proxy, not from a home or mobile connection: `is_datacenter` in the safety
 * tables (docs/analytics/ANALYTICS-PLAN.md §4.3). A hint for bot and abuse review, never a block.
 *
 * Kept by hand. Add an ASN with a comment naming the provider (numbers from the provider's own
 * pages or bgp.he.net).
 */
export const DATACENTER_ASNS: ReadonlySet<number> = new Set([
  // Amazon / AWS (Heroku and Netlify run here too)
  16509, 14618, 8987,
  // Google Cloud
  15169, 396982, 19527,
  // Microsoft Azure
  8075, 8068,
  // Oracle Cloud
  31898,
  // IBM Cloud / SoftLayer
  36351,
  // Alibaba Cloud
  45102, 37963,
  // Tencent Cloud
  132203, 45090,
  // Huawei Cloud
  136907,
  // DigitalOcean
  14061,
  // Linode / Akamai Connected Cloud
  63949,
  // Vultr / Choopa
  20473,
  // Hetzner
  24940, 213230,
  // OVHcloud
  16276,
  // Scaleway / Online SAS
  12876,
  // Contabo
  51167,
  // Leaseweb
  60781, 28753, 16265,
  // Cloudflare (Workers, WARP)
  13335,
  // Fastly
  54113,
  // M247 (common VPN host)
  9009,
  // DataCamp / CDN77 (common VPN host)
  60068,
  // HostRoyale, Psychz, QuadraNet (proxy / VPN hosting)
  203020, 40676, 8100,
  // Hostinger
  47583,
  // IONOS
  8560,
]);

export function isDatacenterAsn(asn: number | null | undefined): boolean {
  return typeof asn === 'number' && DATACENTER_ASNS.has(asn);
}
