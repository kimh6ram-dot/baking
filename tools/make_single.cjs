'use strict';
// dist/ → 단일 HTML (Artifact 게시용): node tools/make_single.cjs <출력경로>
const fs = require('fs'), path = require('path');
const out = process.argv[2]; const dist = path.join(__dirname, '..', 'dist');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), assets = fs.readdirSync(path.join(dist, 'assets'));
const js = fs.readFileSync(path.join(dist, 'assets', assets.find(f => f.endsWith('.js'))), 'utf8').replace(/<\/script/gi, '<\/script');
const css = fs.readFileSync(path.join(dist, 'assets', assets.find(f => f.endsWith('.css'))), 'utf8');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[^>]*src=[^>]*><\/script>/g, '');
fs.writeFileSync(out, `<title>CCOJIK 빵 만들기</title>\n<style>\n${css}\n</style>\n${body}\n<script type="module">\n${js}\n</script>\n`);
console.log((fs.statSync(out).size / 1024).toFixed(0) + 'KB', body.includes('id="app"'));
