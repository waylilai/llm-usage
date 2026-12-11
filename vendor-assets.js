// Run on npm install and before packaging. Copies only distributable Three.js assets.
const fs = require('fs'), path = require('path');
const root = __dirname, source = path.join(root, 'node_modules/three'), target = path.join(root, 'web/vendor/three');
if (!fs.existsSync(path.join(source, 'build/three.module.js'))) {
  console.error('Three.js 未安裝。請先執行 npm install，再重新打包。');
  process.exitCode = 1;
} else {
  const version = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version;
  if (version !== '0.160.0') throw new Error('Three.js 版本必須是 0.160.0');
  fs.mkdirSync(target, { recursive: true });
  for (const item of ['build', 'examples/jsm', 'LICENSE']) fs.cpSync(path.join(source, item), path.join(target, item), { recursive: true });
  console.log('已打包 Three.js 0.160.0，可離線載入。');
}
