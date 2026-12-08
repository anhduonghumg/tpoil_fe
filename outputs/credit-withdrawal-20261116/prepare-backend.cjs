const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const base = path.resolve('D:/code/tpoil/backend')
const output = __dirname
const manifest = []
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
function stage(file, transform) {
  const original = fs.readFileSync(path.join(base, file))
  const next = transform(original.toString('utf8'))
  const staged = path.join(output, file)
  fs.mkdirSync(path.dirname(staged), { recursive: true })
  fs.writeFileSync(staged, next)
  manifest.push({ file, hash: hash(original) })
}
function replace(text, before, after) {
  if (!text.includes(before)) throw Error('Missing expected source: ' + before.slice(0, 120))
  return text.replace(before, after)
}
stage('src/modules/purchases/commercial-lots/commercial-lots.service.ts', source => {
  let text = source.replaceAll('\r\n', '\n')
  text = replace(text, '  PayableOpenItemStatus,\n', '')
  text = replace(text, 'phần rút được khi hóa đơn đã trả đủ.', 'không phụ thuộc tình trạng thanh toán.')
  text = replace(text, '   * Thứ tự bước: Duyệt → Thanh toán → Hóa đơn → Rút lô. Phần nào đã có hóa đơn và đã trả đủ thì\n   * rút được ngay, nên "Sẵn sàng rút / Đang rút" ưu tiên hơn các bước đang dở của phần còn lại.',
    '   * Hàng và tiền chạy riêng sau duyệt: phần đã có hóa đơn được rút dù còn công nợ.\n   * Chỉ hoàn tất hồ sơ khi đã rút đủ và thanh toán đủ; hết hàng vẫn theo dõi khoản nợ.')
  const from = text.indexOf('    // Cùng điều kiện với tạo phiếu rút:')
  const to = text.indexOf('\n    if (\n', from)
  if (from < 0 || to < 0) throw Error('Missing lifecycle payment gate')
  text = text.slice(0, from) + text.slice(to)
  text = replace(text, '      totals.invoicedQty >= totals.orderedQty\n', '      totals.invoicedQty >= totals.orderedQty &&\n      payment.isPaid\n')
  text = replace(text, '    if (invoicesSettled && totals.withdrawableQty > 0)', '    if (postedInvoices.length > 0 && totals.withdrawableQty > 0)')
  const gateStart = text.indexOf('      if (\n        order.supplierInvoices.some(')
  const gateEnd = text.indexOf('\n      const destinationWarehouseIds', gateStart)
  if (gateStart < 0 || gateEnd < 0) throw Error('Missing create withdrawal gate')
  text = text.slice(0, gateStart) + text.slice(gateEnd)
  return text
})
stage('src/modules/workflow/flows/commercial-lot.flow.ts', source => {
  let text = source.replaceAll('\r\n', '\n')
  text = replace(text, ' * Luồng mua thương mại lô. Thanh toán chạy riêng và đứng trước hóa đơn:', ' * Luồng mua thương mại lô: hóa đơn, thanh toán và hàng theo dõi riêng sau duyệt.')
  text = replace(text, ' * - Hàng (GOODS): lập phiếu rút (khi đã trả đủ và có hóa đơn) → kho xác nhận phiếu rút', ' * - Hàng (GOODS): lập phiếu rút theo lượng đã có hóa đơn (không chờ thanh toán) → kho xác nhận')
  text = replace(text, "requires: ['payReq', 'pay', 'invoice'], expectedHours: 168", "requires: ['approve'], expectedHours: 168")
  text = replace(text, '    const toWithdraw = Math.max(orderedQty - withdrawnQty - draftQty, 0)', '    const toWithdraw = Math.max(orderedQty - withdrawnQty - draftQty, 0)\n    const availableToWithdraw = Math.max(invoicedQty - withdrawnQty - draftQty, 0)')
  text = replace(text, '        withdraw: {\n            applicable: true,', '        withdraw: {\n            // Chỉ mở việc rút khi có lượng hóa đơn còn rút được; tiền không chặn nhánh hàng.\n            applicable: availableToWithdraw > 0 || (orderedQty > 0 && toWithdraw <= 0),')
  text = replace(text, '    const products = [...new Set(order.lines.map', "    // Rút xong không đóng các việc thanh toán/đối soát còn dở.\n    const completed = order.status === 'COMPLETED' && Object.values(steps).every((step) => !step.applicable || step.done)\n    const products = [...new Set(order.lines.map")
  text = replace(text, "        completed: order.status === 'COMPLETED',", '        completed,')
  text = replace(text, "        completedAt: order.status === 'COMPLETED' ? (latest(withdrawals.map((w) => w.confirmedAt)) ?? order.updatedAt) : null,", '        completedAt: completed ? (latest(Object.values(steps).map((step) => step.doneAt)) ?? order.updatedAt) : null,')
  return text
})
stage('src/modules/workflow/flows/commercial-lot.flow.spec.ts', source => {
  let text = source.replaceAll('\r\n', '\n')
  text = replace(text, "        expect(r.withdraw.state).toBe('BLOCKED')", "        expect(r.withdraw.state).toBe('SKIPPED')")
  text = replace(text, "        expect(r.withdraw.waitingOn).toEqual(['invoice'])", "        expect(r.withdraw.state).toBe('SKIPPED')")
  text = replace(text, "        expect(r.withdraw.state).toBe('BLOCKED')", "        expect(r.withdraw.state).toBe('OPEN')")
  text = replace(text, "    it('đơn hoàn tất / đã hủy được đánh dấu đóng', () => {\n        expect(commercialLotCaseFacts(order({ status: 'COMPLETED' } as any)).completed).toBe(true)\n        expect(commercialLotCaseFacts(order({ status: 'CANCELLED' } as any)).cancelled).toBe(true)\n    })", `    it('có hóa đơn nhưng chưa đề nghị/chi tiền: được lập phiếu rút', () => {
        const r = resolve(order({ supplierInvoices: [postedInvoice()] } as any, { invoicedQty: 1_000_000, withdrawnQty: 0 }))
        expect(open(r)).toEqual(['payReq', 'withdraw'])
    })

    it('hóa đơn một phần: vẫn mở việc rút phần có hàng, không chờ đủ hóa đơn cả đơn', () => {
        const r = resolve(order({ supplierInvoices: [postedInvoice(9_652_000_000)] } as any, { invoicedQty: 400_000, withdrawnQty: 0 }))
        expect(open(r)).toEqual(['invoice', 'payReq', 'withdraw'])
    })

    it('đang trả một phần hoặc bị trả đề nghị: không chặn việc rút', () => {
        for (const status of ['PARTIALLY_PAID', 'BANK_RETURNED', 'DIRECTOR_REJECTED']) {
            const r = resolve(order({ supplierInvoices: [postedInvoice()], termPaymentRequests: [request(status)] } as any, { invoicedQty: 1_000_000, withdrawnQty: 0 }))
            expect(r.withdraw.state).toBe('OPEN')
        }
    })

    it('đã lập hết phần hóa đơn còn lại: chỉ kho xác nhận, chưa mở thêm việc rút vượt lượng', () => {
        const r = resolve(order({
            supplierInvoices: [postedInvoice(9_652_000_000)],
            commercialLotWithdrawals: [{ status: 'DRAFT', createdAt: NOW, confirmedAt: null, lines: [{ actualQty: 400_000 }] }],
        } as any, { invoicedQty: 400_000, withdrawnQty: 0 }))
        expect(r.withdraw.state).toBe('SKIPPED')
        expect(r.withdrawConfirm.state).toBe('OPEN')
    })

    it('rút hết hàng khi còn nợ: không đóng hồ sơ hoặc mất việc thanh toán', () => {
        const o = order({
            status: 'COMPLETED', supplierInvoices: [postedInvoice()],
            commercialLotWithdrawals: [{ status: 'CONFIRMED', createdAt: NOW, confirmedAt: NOW, lines: [{ actualQty: 1_000_000 }] }],
        } as any, { invoicedQty: 1_000_000, withdrawnQty: 1_000_000 })
        expect(commercialLotCaseFacts(o).completed).toBe(false)
        expect(resolve(o).payReq.state).toBe('OPEN')
        expect(resolve(o).withdraw.state).toBe('DONE')
    })

    it('rút hết và trả đủ nhưng chưa khớp sao kê: còn việc đối soát', () => {
        const o = order({
            status: 'COMPLETED', supplierInvoices: [postedInvoice()],
            termPaymentRequests: [request('PAID', undefined, { payments: [payment(24_130_000_000)] })],
            commercialLotWithdrawals: [{ status: 'CONFIRMED', createdAt: NOW, confirmedAt: NOW, lines: [{ actualQty: 1_000_000 }] }],
        } as any, { invoicedQty: 1_000_000, withdrawnQty: 1_000_000 })
        expect(commercialLotCaseFacts(o).completed).toBe(false)
        expect(resolve(o).match.state).toBe('OPEN')
    })

    it('đủ hàng, tiền và đối soát mới đóng hồ sơ; hủy vẫn đóng', () => {
        const o = order({
            status: 'COMPLETED', supplierInvoices: [postedInvoice()],
            termPaymentRequests: [request('PAID', undefined, { payments: [payment(24_130_000_000, true)] })],
            commercialLotWithdrawals: [{ status: 'CONFIRMED', createdAt: NOW, confirmedAt: NOW, lines: [{ actualQty: 1_000_000 }] }],
        } as any, { invoicedQty: 1_000_000, withdrawnQty: 1_000_000 })
        expect(commercialLotCaseFacts(o).completed).toBe(true)
        expect(commercialLotCaseFacts(order({ status: 'CANCELLED' } as any)).cancelled).toBe(true)
    })`)
  return text
})
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log('Prepared backend changes:', manifest.map(row => row.file))
