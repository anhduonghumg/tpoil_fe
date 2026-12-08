const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const backend = path.resolve('D:/code/tpoil/backend')
const entries = JSON.parse(fs.readFileSync(path.join(__dirname, 'filter-manifest.json'), 'utf8'))
const allowed = new Set(['src/modules/purchases/commercial-lots/commercial-lots.service.ts', 'src/modules/purchases/commercial-lots/commercial-lots.service.spec.ts'])
for (const entry of entries) {
  const target = path.resolve(backend, entry.file)
  if (!allowed.has(entry.file) || !target.startsWith(backend + path.sep)) throw Error('Unexpected target')
  if (crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== entry.hash) throw Error('Source changed: ' + entry.file)
}
for (const entry of entries) fs.copyFileSync(path.join(__dirname, entry.file), path.join(backend, entry.file))
console.log('Applied independent payment/withdrawal filters and regression cases.')
