import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, AutoComplete, Button, Input, InputNumber, Modal, Select, Space, Upload, message } from 'antd'
import { http } from '../../shared/lib/http'
import { kinds, labels, readSheet, sources, tree, type Snapshot, type FileSet, type Place } from './model'

export type Edit = {
  mode: 'place' | 'record' | 'source' | 'excel'
  place?: Place
  row?: FileSet
  source?: string
  id?: string
}
type Found = { source: string; id: string; title: string; year: number }
type Group = Pick<FileSet, 'title' | 'position' | 'documents'>
export function Editor({
  edit,
  data,
  current,
  close,
  saved,
}: {
  edit: Edit
  data: Snapshot
  current?: Place
  close: () => void
  saved: (id: string) => Promise<void>
}) {
  const { row, mode, place } = edit
  const { places, records } = data
  const { address, map } = tree(places)
  const depth = place ? kinds.indexOf(place.kind) : current ? kinds.indexOf(current.kind) + 1 : 0
  const [label, setLabel] = useState(place?.label || '')
  const [target, setTarget] = useState(place ? place.parentId : row?.placeId || current?.id)
  const [title, setTitle] = useState(row?.title || '')
  const [department, setDepartment] = useState(row?.department || '')
  const [category, setCategory] = useState(row?.category || sources[edit.source] || '')
  const [year, setYear] = useState<number | null>(row?.year || null)
  const [position, setPosition] = useState(row?.position || '')
  const [documents, setDocuments] = useState(row?.documents.join('\n') || '')
  const [source, setSource] = useState(edit.source || 'term')
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<Found[]>([])
  const [existing, setExisting] = useState(row?.links || [])
  const [groups, setGroups] = useState<Group[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const isPlace = mode === 'place'
  const batch = mode === 'source'
  const excel = mode === 'excel'
  const search = useQuery({
    queryKey: ['archive', 'search', source, q, edit.id],
    enabled: !!(edit.id || q.trim()),
    retry: false,
    queryFn: async () =>
      (await http.get('/archive/sources/' + source, { params: edit.id ? { id: edit.id } : { q } })).data
        .data as Found[],
  })
  const found = search.data || []
  const selected = edit.id ? found : chosen
  const targets = places.filter((p) => (isPlace ? p.kind === kinds[depth - 1] : ['box', 'book'].includes(p.kind)))
  const destination = targets.find((x) => x.id === target)
  const available = found.filter(
    (f) => !records.some((r) => r.links.some((l) => l.source === f.source && l.sourceId === f.id)),
  )
  const link = (f: Found) => ({ source: f.source, sourceId: f.id })
  const next = (n: number) => (n === 0 ? position : String(Number(position) + n).padStart(position.length, '0'))
  const common = { placeId: target, department, category, year }
  const rows = excel
    ? groups.map((g) => ({ ...common, ...g, links: [] }))
    : batch
      ? selected.map((f, i) => ({
          ...common,
          title: f.title,
          year: year || f.year,
          category: category || sources[source],
          links: [link(f)],
          position: next(i),
          documents: [],
        }))
      : [
          {
            ...row,
            ...common,
            position,
            title,
            documents: documents.split('\n').filter((s) => s.trim()),
            links: [...existing, ...chosen.map(link)],
          },
        ]
  const conflict = rows.find((item) =>
    records.some((r) => r.id !== row?.id && r.placeId === target && r.position === item.position.trim()),
  )
  async function submit() {
    setError('')
    if ((!isPlace || depth > 0) && !destination) return setError('Chọn vị trí trước khi lưu')
    if (isPlace && !label.trim()) return setError('Nhập tên vị trí')
    if (!isPlace) {
      if (
        !rows.length ||
        !department.trim() ||
        rows.some((r) => !r.title.trim() || !r.category.trim() || !r.position.trim())
      )
        return setError('Điền bộ phận, loại hồ sơ, tên và STT hoặc chọn hồ sơ để lưu')
      if (batch && rows.length > 1 && !/^\d{1,9}$/.test(position)) return setError('Nhập STT bắt đầu bằng số')
      if (conflict) return setError('STT ' + conflict.position + ' đã sử dụng')
    }
    setBusy(true)
    try {
      const res = isPlace
        ? await http.post('/archive/places', {
            id: place?.id,
            parentId: depth ? target : null,
            label,
            kind: kinds[depth],
          })
        : await http.post('/archive/records', { rows })
      message.success(isPlace ? 'Đã lưu vị trí' : 'Đã lưu ' + rows.length + ' bộ')
      await saved(isPlace ? res.data.data.id : target)
    } catch (e) {
      setError(String(e.response?.data?.message || 'Không lưu được. Kiểm tra kết nối và quyền truy cập.'))
    } finally {
      setBusy(false)
    }
  }
  const field = (name: string, el: React.ReactNode) => (
    <div className="ar-field">
      <b>{name}</b>
      {el}
    </div>
  )
  return (
    <Modal
      width={660}
      title={
        isPlace
          ? (place ? 'Sửa ' : 'Thêm ') + labels[depth]
          : excel
            ? 'Nhập một quyển từ Excel'
            : batch
              ? 'Gán vị trí cho hồ sơ TPOIL'
              : row
                ? 'Sửa hồ sơ'
                : 'Thêm hồ sơ'
      }
      open
      onCancel={close}
      maskClosable={false}
      footer={
        <Space>
          <Button disabled={busy} onClick={close}>
            Đóng
          </Button>
          <Button type="primary" loading={busy} disabled={reading} onClick={submit}>
            {isPlace ? 'Lưu vị trí' : 'Lưu ' + rows.length + ' bộ'}
          </Button>
        </Space>
      }
    >
      {(!isPlace || depth > 0) &&
        field(
          isPlace ? 'Thuộc ' + labels[depth - 1] : 'Thùng hoặc quyển',
          <Select
            showSearch
            optionFilterProp="label"
            value={destination?.id}
            placeholder="Chọn vị trí"
            onChange={(v) => {
              setTarget(v)
              setGroups([])
            }}
            disabled={reading}
            options={targets.map((p) => ({ label: address(p.id), value: p.id }))}
          />,
        )}
      {!isPlace && !targets.length && <Alert message="Hãy mở kho và thêm kệ, tầng, thùng trước khi nhập hồ sơ." />}
      {isPlace ? (
        field(
          'Tên hiển thị',
          <Input value={label} placeholder={labels[depth] + ' 01'} onChange={(e) => setLabel(e.target.value)} />,
        )
      ) : (
        <>
          <div className="ar-fields">
            {field(
              'Bộ phận',
              <AutoComplete
                value={department}
                onChange={setDepartment}
                options={[...new Set([...data.departments, ...records.map((r) => r.department)])].map((value) => ({
                  value,
                }))}
              />,
            )}
            {field(
              'Loại hồ sơ',
              <AutoComplete
                value={category}
                placeholder={batch ? sources[source] : 'Chọn hoặc nhập loại'}
                onChange={setCategory}
                options={[
                  ...new Set([
                    ...Object.values(sources),
                    'Chứng từ kế toán',
                    'Vận tải',
                    'Hành chính',
                    ...records.map((r) => r.category),
                  ]),
                ].map((value) => ({ value }))}
              />,
            )}
            {field(
              'Năm (tùy chọn)',
              <InputNumber<number> value={year} min={1900} max={2200} precision={0} onChange={setYear} />,
            )}
            {!excel &&
              field(
                batch ? 'STT bắt đầu' : 'STT',
                <Input value={position} onChange={(e) => setPosition(e.target.value)} />,
              )}
          </div>
          {excel ? (
            <>
              <p>
                Trang tính đầu tiên cần cột Số thứ tự và Tên công ty hoặc Tên hồ sơ. Các dòng cùng STT và tên được
                gộp thành một bộ. Cột Vị trí phải khớp quyển đã chọn.
              </p>
              <Upload
                accept=".xlsx,.xls"
                disabled={!destination || reading}
                showUploadList={false}
                beforeUpload={async (file) => {
                  setError('')
                  setGroups([])
                  setReading(true)
                  try {
                    setGroups(await readSheet(file, map.get(target)))
                  } catch (e) {
                    setError(e.message)
                  } finally {
                    setReading(false)
                  }
                  return false
                }}
              >
                <Button loading={reading}>Đọc Excel</Button>
              </Upload>
            </>
          ) : (
            <>
              {!batch && (
                <>
                  {field('Tên hồ sơ', <Input value={title} onChange={(e) => setTitle(e.target.value)} />)}
                  {field(
                    'Thông tin tài liệu (mỗi dòng một mục)',
                    <Input.TextArea rows={2} value={documents} onChange={(e) => setDocuments(e.target.value)} />,
                  )}
                  {existing.map((l) => (
                    <div key={l.sourceId}>
                      {sources[l.source]} · {l.sourceId}{' '}
                      <Button onClick={() => setExisting(existing.filter((x) => x !== l))}>Bỏ liên kết</Button>
                    </div>
                  ))}
                </>
              )}
              {!edit.id &&
                field(
                  batch ? 'Chọn nghiệp vụ' : 'Liên kết TPOIL (tùy chọn)',
                  <>
                    <Select
                      value={source}
                      options={Object.entries(sources).map(([value, label]) => ({ value, label }))}
                      onChange={(v) => {
                        setSource(v)
                        setChosen([])
                        setQ('')
                      }}
                    />
                    <Input.Search
                      key={source}
                      placeholder="Tìm theo số, tên hoặc MST rồi nhấn Enter"
                      onSearch={setQ}
                      loading={search.isFetching}
                    />
                    <Select
                      mode="multiple"
                      placeholder="Chọn kết quả chưa lưu kho"
                      value={chosen.map((f) => f.id)}
                      options={[
                        ...new Map(
                          [...chosen, ...available].map((f) => [f.id, { label: f.title, value: f.id }]),
                        ).values(),
                      ]}
                      onChange={(ids) =>
                        setChosen(ids.map((id) => [...chosen, ...available].find((x) => x.id === id)))
                      }
                    />
                  </>,
                )}
              {search.isError && <Alert type="error" message="Không thể tra cứu. Kiểm tra quyền xem nghiệp vụ." />}
              {search.isSuccess && !available.length && <Alert message="Không thấy nghiệp vụ chưa lưu phù hợp." />}
            </>
          )}
          {(batch || excel) && !!rows.length && (
            <div className="ar-preview">
              {rows.map((r, i) => (
                <div key={i}>
                  {r.position} · {r.title}
                </div>
              ))}
            </div>
          )}
          {conflict && <Alert type="warning" message={'STT ' + conflict.position + ' đã có hồ sơ'} />}
        </>
      )}
      {error && <Alert type="error" message={error} />}
    </Modal>
  )
}
