const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const backend = path.resolve('D:/code/tpoil/backend')
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const existing = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'))
const files = [...existing, { file: 'src/modules/purchases/commercial-lots/commercial-lots.service.spec.ts', hash: null }]
const allowed = new Set([
  'src/modules/purchases/commercial-lots/commercial-lots.service.ts',
  'src/modules/purchases/commercial-lots/commercial-lots.service.spec.ts',
  'src/modules/workflow/flows/commercial-lot.flow.ts',
  'src/modules/workflow/flows/commercial-lot.flow.spec.ts',
])
// Check every original before writing any file so concurrent edits are never overwritten.
for (const entry of files) {
  if (!allowed.has(entry.file)) throw Error('Unexpected target')
  const target = path.resolve(backend, entry.file)
  if (!target.startsWith(backend + path.sep)) throw Error('Outside backend')
  if (entry.hash === null) {
    if (fs.existsSync(target)) throw Error('New test already exists')
  } else if (hash(fs.readFileSync(target)) !== entry.hash) throw Error('Source changed: ' + entry.file)
  if (!fs.existsSync(path.join(__dirname, entry.file))) throw Error('Missing prepared file')
}
for (const entry of files) fs.copyFileSync(path.join(__dirname, entry.file), path.join(backend, entry.file))
console.log('Updated four scoped backend files for independent lot withdrawals.')
