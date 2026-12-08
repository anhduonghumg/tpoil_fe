const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const base = 'D:/code/tpoil/backend'
const manifest = []
function stage(file, edit) {
  const original = fs.readFileSync(path.join(base, file))
  const next = edit(original.toString('utf8').replaceAll('\r\n', '\n'))
  const target = path.join(__dirname, file)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, next)
  manifest.push({ file, hash: crypto.createHash('sha256').update(original).digest('hex') })
}
stage('src/modules/purchases/goods-receipts/goods-receipts.service.ts', text => {
  const from = text.indexOf('    async list(q: ListGoodsReceiptsQueryDto)')
  const to = text.indexOf('    async detail(id: string)', from)
  if (from < 0 || to < 0) throw Error('Source changed')
  return text.slice(0, from) + fs.readFileSync(path.join(__dirname, 'receipt-list-methods.txt'), 'utf8') + '\n' + text.slice(to)
})
stage('src/modules/workflow/flows/commercial-lot.flow.ts', text => {
  const old = "action: { label: 'Xác nhận rút', path: '/operations/warehouse-dashboard' }"
  if (!text.includes(old)) throw Error('Workflow source changed')
  return text.replace(old, "action: { label: 'Xác nhận nhập kho', path: '/operations/inventory-receipts?status=DRAFT' }")
})
fs.writeFileSync(path.join(__dirname, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log('Prepared unified pending-receipt list and warehouse task destination.')
