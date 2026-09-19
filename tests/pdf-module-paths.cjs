const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'includes/Admin/Admin.php'), 'utf8');
for (const name of ['pdf.min', 'pdf.worker.min']) {
 assert.ok(config.includes(`assets/vendor/${name}.js'`));
 assert.ok(!config.includes(`assets/vendor/${name}.mjs'`));
 assert.deepEqual(fs.readFileSync(path.join(root, `assets/vendor/${name}.js`)), fs.readFileSync(path.join(root, `assets/vendor/${name}.mjs`)));
}
const loader = fs.readFileSync(path.join(root, 'assets/dist/admin.js'), 'utf8');
assert.ok(loader.includes('import(config.pdfJsUrl)'));
const parser = fs.readFileSync(path.join(root, 'assets/dist/pdf-parser.js'), 'utf8');
assert.ok(parser.includes('workerSrc = root.ppmConfig?.pdfWorkerUrl'));
console.log('PASS: PDF module and worker use .js URLs; upstream module bytes preserved.');
