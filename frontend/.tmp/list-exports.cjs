const fs = require('fs');
const path = require('path');
const src = 'src';
const out = [];
function walk(q){
  fs.readdirSync(q, { withFileTypes: true }).forEach(function(d){
    const r = path.join(q, d.name);
    if (d.isDirectory()) {
      if (d.name !== 'node_modules') { walk(r); } }
    else if (/.jsx$/.test(d.name)) {
      let text = fs.readFileSync(r, 'utf8');
      let lines = text.split('\n');
      lines.forEach(function(line, i){
        const t = line.trim();
        if (t === 'export default function' || t.indexOf('export default function ') === 0) {
          out.push(path.relative(src, r).split('\\').join('/') + ' ::' + (i + 1) + ' :: ' + t);
        }
      });
    }
  });
}
walk(src);
out.slice().sort().forEach(function(l){ console.log(l); });
