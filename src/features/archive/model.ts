export const kinds = ['warehouse', 'rack', 'level', 'box', 'book']
export const labels = ['Kho', 'Kệ', 'Tầng', 'Thùng', 'Quyển']
export const sources = {
  contract: 'Hợp đồng',
  term: 'Mua hàng TERM',
  purchase: 'Đơn mua hàng',
  sale: 'Đơn bán hàng',
}
export type Place = { id: string; parentId: string | null; kind: string; label: string }
export type Link = { source: string; sourceId: string }
export type FileSet = {
  id?: string
  title: string
  position: string
  placeId: string
  category: string
  department: string
  year?: number
  documents: string[]
  links: Link[]
  updatedAt?: string
}
export type Snapshot = { places: Place[]; records: FileSet[]; departments: string[] }
export const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .trim()
export function tree(places: Place[]) {
  const map = new Map(places.map((p) => [p.id, p]))
  const path = (id: string) => {
    const a: Place[] = []
    for (let p = map.get(id); p && a.length < 5; p = map.get(p.parentId)) a.unshift(p)
    return a
  }
  const paths = new Map(places.map((p) => [p.id, path(p.id)]))
  const address = (id: string) =>
    paths
      .get(id)
      ?.map((p) => p.label)
      .join(' → ') || ''
  const inside = (id: string, parent: string) => !parent || paths.get(id)?.some((p) => p.id === parent)
  return { map, address, inside, path }
}
export async function readSheet(file: File, book: Place) {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const data = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], {
    header: 1,
    raw: false,
    defval: '',
  })
  const header = data.findIndex((r) => r.some((c) => ['so thu tu', 'stt'].includes(norm(c))))
  if (header < 0) throw Error('Cần cột Số thứ tự và Tên công ty hoặc Tên hồ sơ')
  const keys = data[header].map(norm)
  const groups = new Map<string, { title: string; position: string; documents: string[] }>()
  for (const row of data.slice(header + 1)) {
    if (!row.some((c) => c.trim())) continue
    const cell = (...names: string[]) => row[keys.findIndex((k) => names.includes(k))]?.trim() || ''
    const position = cell('so thu tu', 'stt'),
      title = cell('ten cong ty', 'ten ho so')
    if (!position || !title) throw Error('Thiếu STT hoặc tên tại dòng ' + (data.indexOf(row) + 1))
    const code = cell('vi tri', 'quyen')
    const canon = (s: string) => norm(s).replace(/^q(uyen)?\s*0*/, '')
    if (code && (book.kind !== 'book' || canon(code) !== canon(book.label)))
      throw Error('Vị trí ' + code + ' khác quyển đã chọn. Mỗi lần nhập một quyển.')
    const g = groups.get(position) || { position, title, documents: [] }
    if (norm(g.title) !== norm(title)) throw Error('Khác tên cùng STT ' + position)
    const line = ['ma so thue', 'so hop dong', 'ngay hieu luc', 'ngay ket thuc', 'so ban']
      .map((k) => (cell(k) ? data[header][keys.indexOf(k)] + ' ' + cell(k) : ''))
      .filter(Boolean)
      .join(' · ')
    if (line) g.documents.push(line)
    groups.set(position, g)
  }
  if (!groups.size || groups.size > 500) throw Error('Mỗi lần nhập từ 1 đến 500 bộ')
  return [...groups.values()]
}
