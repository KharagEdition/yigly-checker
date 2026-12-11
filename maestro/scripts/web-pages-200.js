// Each path in PATHS (comma separated) must answer 200 on BASE_URL. Used by flows that check a set of
// pages added together (07: keyboard and download pages, 08: translator pair pages).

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
