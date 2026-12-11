// Each path in PATHS (comma separated) must answer 200 on BASE_URL. Used by the flows that wait for a
// pull request: they list the pages that PR adds.

var base = BASE_URL.replace(/\/+$/, '');
var broken = [];
var list = PATHS.split(',');
for (var i = 0; i < list.length; i++) {
  var path = list[i].trim();
  if (!path) continue;
  var res = http.get(base + path, { headers: { Accept: 'text/html,*/*' } });
  if (res.status !== 200) broken.push(path + ' -> ' + res.status);
}
if (broken.length > 0) throw new Error('Not there: ' + broken.join('; '));
