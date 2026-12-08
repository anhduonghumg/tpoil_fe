const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const base = 'D:/code/tpoil/backend'
const serviceFile = 'src/modules/purchases/commercial-lots/commercial-lots.service.ts'
const testFile = 'src/modules/purchases/commercial-lots/commercial-lots.service.spec.ts'
const manifest = []
for (const file of [serviceFile, testFile]) {
  const original = fs.readFileSync(path.join(base, file))
  let text = original.toString('utf8')
  if (file === serviceFile) {
    text = text.replace("    const counts: Record<string, number> = { ALL:", "    const isPendingPayment = (item: (typeof items)[number]) =>\n      item.status !== PurchaseOrderStatus.DRAFT &&\n      item.status !== PurchaseOrderStatus.CANCELLED &&\n      item.payment.outstandingAmount > 0;\n    const counts: Record<string, number> = { ALL:")
    text = text.replace('    for (const item of items) counts[item.lifecycle] = (counts[item.lifecycle] ?? 0) + 1;', '    for (const item of items) counts[item.lifecycle] = (counts[item.lifecycle] ?? 0) + 1;\n    // Một đơn có thể vừa còn nợ vừa rút được: hai nhóm theo dõi độc lập.\n    counts.PENDING_PAYMENT = items.filter(isPendingPayment).length;')
    text = text.replace("      if (query.lifecycle === 'WITHDRAW') return isWithdraw(item);", "      if (query.lifecycle === 'WITHDRAW') return isWithdraw(item);\n      if (query.lifecycle === 'PENDING_PAYMENT') return isPendingPayment(item);")
  } else {
    text = text.replace('    const prisma = {\n', "    const prisma = {\n        purchaseOrder: { findMany: jest.fn().mockResolvedValue([order]) },\n        workflowTask: { findMany: jest.fn().mockResolvedValue([]) },\n")
    text = text.replace('    return { service, tx, order, dto }', '    return { service, tx, order, dto, prisma }')
    text += `
describe('Danh sách mua lô: theo dõi hàng và công nợ riêng', () => {
    it.each([1000, 600])('công nợ còn %s: cùng đơn xuất hiện cả Chờ thanh toán và Rút lô', async (outstanding) => {
        const { service } = setup(outstanding)
        for (const lifecycle of ['PENDING_PAYMENT', 'WITHDRAW']) {
            const result = await service.list({ lifecycle })
            expect(result.total).toBe(1)
            expect(result.items[0].lifecycle).toBe('READY_TO_WITHDRAW')
            expect(result.counts.PENDING_PAYMENT).toBe(1)
            expect(result.counts.WITHDRAW).toBe(1)
        }
    })

    it('trả đủ: ra khỏi nhóm nợ, vẫn có trong nhóm Rút lô', async () => {
        const { service } = setup(0)
        expect((await service.list({ lifecycle: 'PENDING_PAYMENT' })).total).toBe(0)
        expect((await service.list({ lifecycle: 'WITHDRAW' })).total).toBe(1)
    })

    it('hết hàng nhưng còn nợ: vẫn Chờ thanh toán, không còn trong nhóm Rút lô', async () => {
        const { service, order } = setup(600)
        order.status = 'COMPLETED'
        order.lines[0].commercialLotPosition.withdrawnQty = 100
        expect((await service.list({ lifecycle: 'PENDING_PAYMENT' })).total).toBe(1)
        expect((await service.list({ lifecycle: 'WITHDRAW' })).total).toBe(0)
    })

    it.each(['DRAFT', 'CANCELLED'])('%s không xuất hiện trong nhóm chờ thanh toán hoặc rút lô', async (status) => {
        const { service, order } = setup()
        order.status = status
        expect((await service.list({ lifecycle: 'PENDING_PAYMENT' })).total).toBe(0)
        expect((await service.list({ lifecycle: 'WITHDRAW' })).total).toBe(0)
    })
})
`
  }
  fs.writeFileSync(path.join(__dirname, file), text)
  manifest.push({ file, hash: crypto.createHash('sha256').update(original).digest('hex') })
}
fs.writeFileSync(path.join(__dirname, 'filter-manifest.json'), JSON.stringify(manifest, null, 2))
console.log('Prepared independent payment/withdrawal filters and regression cases.')
