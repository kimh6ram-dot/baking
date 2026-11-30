'use strict';
// GitHub Pages 배포: 빌드 → dist 를 gh-pages 브랜치로 푸시.  사용: npm run deploy
// (토큰에 workflow 권한이 없어도 되도록 Actions 대신 gh-pages 브랜치 방식)
const { execSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), run = (c, cwd = ROOT) => execSync(c, { cwd, stdio: 'inherit' });
const remote = execSync('git remote get-url origin', { cwd: ROOT }).toString().trim();
run('npx vite build');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'baking-pages-'));
fs.cpSync(path.join(ROOT, 'dist'), tmp, { recursive: true }); fs.writeFileSync(path.join(tmp, '.nojekyll'), '');
run('git init -q -b gh-pages', tmp); run('git add -A', tmp);
run('git -c user.name="deploy" -c user.email="deploy@users.noreply.github.com" commit -q -m "deploy"', tmp);
run(`git push -f ${remote} gh-pages`, tmp);
fs.rmSync(tmp, { recursive: true, force: true }); console.log('deployed → gh-pages');
