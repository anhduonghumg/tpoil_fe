const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const backend = path.resolve('D:/code/tpoil/backend')
const test = 'src/modules/purchases/goods-receipts/goods-receipts.list.spec.ts'
const files = [...JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8')), { file: test, hash: null }]
const allowed = new Set([test, 'src/modules/purchases/goods-receipts/goods-receipts.service.ts', 'src/modules/workflow/flows/commercial-lot.flow.ts'])
for (const entry of files) {
  const target = path.resolve(backend, entry.file)
  if (!allowed.has(entry.file) || !target.startsWith(backend + path.sep)) throw Error('Unexpected target')
  if (entry.hash === null ? fs.existsSync(target) : crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== entry.hash) throw Error('Source changed: ' + entry.file)
}
for (const entry of files) fs.copyFileSync(path.join(__dirname, entry.file), path.join(backend, entry.file))
console.log('Applied unified pending receipt list, warehouse action link and regression tests.')
