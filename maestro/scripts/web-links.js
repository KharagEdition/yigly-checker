// Every link on the home page that stays on this site must answer 200, and so must the files search
// engines read. Runs inside Maestro (`runScript`), so it only ever talks to BASE_URL (the local server).
// Links to other sites (Play Store, privacy policy on GitHub Pages, mailto:) are never followed.

var base = BASE_URL.replace(/\/+$/, '');

function get(path) {
  return http.get(base + path, { headers: { Accept: 'text/html,*/*' } });
}

var home = get('/');
if (home.status !== 200) throw new Error('Home page answered ' + home.status);

// href="/something" (not "//other-host", not "#anchor"). Fragments are cut off: /#pricing is the home page.
var seen = {};
var paths = [];
var re = /href="(\/[^"\/#][^"#]*|\/)(#[^"]*)?"/g;
var m;
while ((m = re.exec(home.body)) !== null) {
  var path = m[1].replace(/&amp;/g, '&');
  // Next.js build files are not pages; /privacy and /terms redirect to another site (checked below).
  if (path.indexOf('/_next/') === 0 || path === '/privacy' || path === '/terms') continue;
  if (!seen[path]) { seen[path] = true; paths.push(path); }
}
if (paths.length < 15) throw new Error('Only ' + paths.length + ' links found on the home page: the page did not render');

var broken = [];
for (var i = 0; i < paths.length; i++) {
  var res = get(paths[i]);
  if (res.status !== 200) broken.push(paths[i] + ' -> ' + res.status);
}

// Search-engine files: robots.txt names the sitemap, the sitemap lists pages, llms.txt exists.
var robots = get('/robots.txt');
if (robots.status !== 200 || robots.body.indexOf('Sitemap:') < 0) broken.push('/robots.txt has no Sitemap line (' + robots.status + ')');
var sitemap = get('/sitemap.xml');
var locs = sitemap.status === 200 ? (sitemap.body.match(/<loc>/g) || []).length : 0;
if (locs < 20) broken.push('/sitemap.xml lists ' + locs + ' pages (' + sitemap.status + ')');
var llms = get('/llms.txt');
if (llms.status !== 200) broken.push('/llms.txt -> ' + llms.status);

// A page that does not exist must say so with a 404, not a 200.
var missing = get('/this-page-does-not-exist');
if (missing.status !== 404) broken.push('/this-page-does-not-exist -> ' + missing.status + ' (expected 404)');

// Every page the sitemap lists exists on this build (the sitemap uses the public address: swap the host).
var locRe = /<loc>https?:\/\/[^\/<]+([^<]*)<\/loc>/g;
var checkedFromSitemap = 0;
while ((m = locRe.exec(sitemap.body || '')) !== null) {
  var p = m[1] === '' ? '/' : m[1];
  if (seen[p]) continue;
  seen[p] = true;
  checkedFromSitemap++;
  var r = get(p);
  if (r.status !== 200) broken.push(p + ' (in sitemap) -> ' + r.status);
}

output.linksChecked = paths.length;
output.sitemapPages = locs;
output.sitemapChecked = checkedFromSitemap;
if (broken.length > 0) throw new Error('Broken: ' + broken.join('; '));
