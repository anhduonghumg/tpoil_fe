import { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  ConfigProvider,
  Dropdown,
  Input,
  Modal,
  Pagination,
  QRCode,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd'
import {
  FilterOutlined,
  PlusOutlined,
  FolderOpenOutlined,
  DownOutlined,
  RightOutlined,
  InboxOutlined,
  BookOutlined,
  BarsOutlined,
  BankOutlined,
  BuildOutlined,
  QrcodeOutlined,
  FileAddOutlined,
  FileExcelOutlined,
  EditOutlined,
  LinkOutlined,
  AppstoreOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { http } from '../../shared/lib/http'
import { useCan } from '../../shared/authz/useCan'
import { CommonTable } from '../../shared/ui/CommonTable'
import { useIsMobile } from '../../shared/ui/mobile'
import {
  MobileActiveFilters,
  MobileList,
  MobileListItem,
  MobileListToolbar,
  MobileListValues,
} from '../../shared/ui/MobileList'
import { tree, norm, kinds, labels, type FileSet, type Snapshot, type Place } from './model'
import { Editor, type Edit } from './Editor'
import './archive.css'

function WarehouseIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="currentColor" opacity=".10" />
      <path d="M9 20 24 11 39 20V37H9Z" fill="currentColor" opacity=".16" />
      <path
        d="M8 20 24 10 40 20M11 19V36H37V19M17 36V23H31V36M17 27H31M17 31H31M22 18H26"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}
function RackArt() {
  return (
    <svg viewBox="0 0 166 136" width="146" aria-hidden="true">
      <circle cx="82" cy="65" r="61" fill="currentColor" opacity=".06" />
      <ellipse cx="83" cy="119" rx="75" ry="9" fill="#dae3eb" />
      <g fill="#65839c">
        {[22, 48, 112, 138].map((x) => (
          <rect key={x} x={x} y={x === 22 || x === 112 ? 30 : 18} width="4" height="93" rx="1" />
        ))}
      </g>
      {[0, 29, 58, 87].map((y) => (
        <g key={y} transform={'translate(0 ' + y + ')'}>
          <path d="M21 29 48 16H143L116 29Z" fill="#d2e2ed" />
          <path d="M21 29H116V33H21Z" fill="#829db1" />
          <path d="M116 29 143 16V20L116 33Z" fill="#52758c" />
        </g>
      ))}
      <path d="M23 30V122M114 30V122" stroke="#58748e" strokeWidth="4" />
      <circle cx="128" cy="94" r="16" fill="currentColor" stroke="white" strokeWidth="3" />
      <path d="M120 94H136M128 86V102" stroke="white" strokeWidth="2.5" />
    </svg>
  )
}
const options = (a: string[]) =>
  Array.from(new Set(a.filter(Boolean)))
    .sort()
    .map((value) => ({ value, label: value }))
export default function ArchivePage() {
  const [params, setParams] = useSearchParams()
  const qc = useQueryClient()
  const canManage = useCan().can('archive.manage')
  const mobile = useIsMobile()
  const [tool, setTool] = useState<string | null>(null)
  const [parent, setParent] = useState<Place>()
  const [qr, setQr] = useState(false)
  const [edit, setEdit] = useState<Edit | null>(() =>
    params.get('source') && params.get('id')
      ? { mode: 'source', source: params.get('source'), id: params.get('id') }
      : null,
  )
  const [filter, setFilter] = useState({ q: '', department: '', category: '', year: '' })
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['archive', 'all'],
    queryFn: async () => (await http.get('/archive')).data.data as Snapshot,
  })
  const data = query.data
  const layout = useMemo(() => tree(data?.places || []), [data])
  if (query.isError)
    return (
      <Alert
        type="error"
        message="Không tải được kho hồ sơ"
        action={
          <Button size="small" onClick={() => query.refetch()}>
            Thử lại
          </Button>
        }
      />
    )
  if (!data) return <Spin />
  const { places, records } = data
  const { map, path, address, inside } = layout
  const place = params.get('place') || ''
  const selected = map.get(place)
  const children = (id: string | null) =>
    places.filter((x) => x.parentId === id).sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }))
  const go = (id: string) => {
    setPage(1)
    setParams(id ? { place: id } : {})
  }
  const change = (k: string, v: string) => {
    setFilter({ ...filter, [k]: v || '' })
    setPage(1)
  }
  const match = records.filter(
    (r) =>
      (!filter.department || r.department === filter.department) &&
      (!filter.category || r.category === filter.category) &&
      (!filter.year || String(r.year) === filter.year) &&
      (!filter.q ||
        norm(
          [r.title, r.position, r.department, r.category, address(r.placeId), ...r.documents].join(' '),
        ).includes(norm(filter.q))),
  )
  const list = match
    .filter((r) => inside(r.placeId, place))
    .sort(
      (a, b) =>
        address(a.placeId).localeCompare(address(b.placeId), 'vi', { numeric: true }) ||
        a.position.localeCompare(b.position, 'vi', { numeric: true }),
    )
  const counts = new Map<string, number>()

  const byPlace = new Map<string, Map<string, number>>()
  for (const r of match)
    for (const p of path(r.placeId)) {
      counts.set(p.id, (counts.get(p.id) || 0) + 1)
      const totals = byPlace.get(p.id) || new Map<string, number>()
      totals.set(r.department, (totals.get(r.department) || 0) + 1)
      byPlace.set(p.id, totals)
    }
  const palette = ['#216dc0', '#128677', '#9156bc', '#ce7925', '#b84963', '#50758b']
  const colors = new Map(
    options(records.map((r) => r.department)).map(({ value }, i) => [value, palette[i % palette.length]]),
  )
  const tags = Object.entries(filter).map(([k, v]) =>
    v ? { key: k, label: v, onClear: () => change(k, '') } : null,
  )
  const filters = (
    <Space wrap>
      <Input
        prefix={<SearchOutlined />}
        allowClear
        placeholder="Tên, MST, số hợp đồng, HFC…"
        value={filter.q}
        onChange={(e) => change('q', e.target.value)}
        style={{ width: 224 }}
      />
      {(['department', 'category', 'year'] as const).map((k, i) => (
        <Select
          key={k}
          showSearch
          allowClear
          placeholder={['Bộ phận', 'Loại hồ sơ', 'Năm'][i]}
          style={{ width: i === 2 ? 90 : 160 }}
          options={options(records.map((r) => String(r[k] || '')))}
          value={filter[k] || undefined}
          onChange={(v) => change(k, v)}
        />
      ))}
    </Space>
  )
  const pagination = (
    <Pagination
      size="small"
      hideOnSinglePage
      current={page}
      pageSize={15}
      showSizeChanger={false}
      total={list.length}
      onChange={setPage}
    />
  )
  const current = list.slice((page - 1) * 15, page * 15)
  const actions = (r: FileSet) => (
    <Space wrap>
      <Button
        onClick={() => {
          go(r.placeId)
          document.querySelector('.archive-page')?.scrollIntoView({ block: 'start' })
        }}
      >
        Vị trí
      </Button>
      {canManage && <Button onClick={() => setEdit({ mode: 'record', row: r })}>Sửa / liên kết</Button>}
    </Space>
  )
  const inBox = selected && ['box', 'book'].includes(selected.kind)
  const depth = selected ? kinds.indexOf(selected.kind) + 1 : 0
  const summary = labels
    .map((label, i) => ({ label, count: places.filter((p) => p.kind === kinds[i] && inside(p.id, place)).length }))
    .filter((_, i) => i >= depth)
  const branch = path(place)
  const box = branch.find((p) => p.kind === 'box')
  const visibleStores = branch.length ? branch.slice(0, 1) : children(null)
  const filtered = tags.some(Boolean)
  const addAt = (p: Place) => {
    setParent(p)
    setEdit({ mode: 'place' })
  }
  const addButton = (p: Place, caption: string) =>
    canManage && (
      <Button icon={<PlusOutlined />} onClick={() => addAt(p)}>
        {caption}
      </Button>
    )
  const details = (id: string) =>
    Array.from(byPlace.get(id) || new Map<string, number>()).sort((a, b) => b[1] - a[1])
  const qty = (p: Place, kind: string) => places.filter((x) => x.kind === kind && inside(x.id, p.id)).length
  const paint = (p: Place) => colors.get(details(p.id)[0]?.[0]) || '#3578c8'
  const legend = (p: Place) => (
    <div className="ar-legend">
      {details(p.id).map(([name, n]) => (
        <button
          key={name}
          aria-pressed={filter.department === name}
          onClick={() => change('department', filter.department === name ? '' : name)}
        >
          <i style={{ background: colors.get(name) }} />
          {name} <b>{n}</b>
        </button>
      ))}
    </div>
  )
  const books = (p: Place) => (
    <div className="ar-books">
      {children(p.id).map((b) => (
        <button className="ar-book" key={b.id} aria-pressed={place === b.id} onClick={() => go(b.id)}>
          <i style={{ background: paint(b) }} />
          <span>
            <b>{b.label}</b>
            <small>{counts.get(b.id) || 0} bộ hồ sơ</small>
          </span>
          <RightOutlined />
        </button>
      ))}
      {canManage && (
        <button className="ar-new" onClick={() => addAt(p)}>
          <PlusOutlined /> Thêm quyển
        </button>
      )}
    </div>
  )
  const bin = (p: Place) => (
    <button
      key={p.id}
      className="ar-bin"
      onClick={() => go(p.id)}
      aria-pressed={box?.id === p.id}
      title={address(p.id)}
      style={{ '--bin': paint(p) } as React.CSSProperties}
    >
      <span className="ar-lid" />
      <span className="ar-plastic">
        <span className="ar-sticker">{p.label}</span>
        <small>
          {children(p.id).length} quyển · {counts.get(p.id) || 0} bộ
        </small>
      </span>
    </button>
  )
  const rack = (r: Place) => {
    const levels = children(r.id)
      .filter((t) => !branch[2] || t.id === branch[2].id)
      .reverse()
    return (
      <div key={r.id} className="ar-rack">
        <div className="ar-line">
          <button className="ar-link" onClick={() => go(r.id)}>
            <BarsOutlined />
            {r.label}
            <RightOutlined />
          </button>
          {addButton(r, 'Thêm tầng')}
        </div>
        {levels.length ? (
          <div className="ar-steel">
            {levels.map((t) => (
              <div className="ar-tier" key={t.id}>
                <button className="ar-tier-name" onClick={() => go(t.id)}>
                  <b>{t.label}</b>
                  <small>{children(t.id).length} thùng</small>
                </button>
                <div className="ar-edge">
                  {children(t.id).map(bin)}
                  {canManage && (
                    <button className="ar-new" onClick={() => addAt(t)}>
                      <PlusOutlined /> Thêm thùng
                    </button>
                  )}
                  {!canManage && !children(t.id).length && <small>Chưa có thùng</small>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="ar-hint">Kệ chưa có tầng.</div>
        )}
      </div>
    )
  }
  const totals = [
    { label: 'Bộ hồ sơ', count: list.length, icon: FolderOpenOutlined },
    ...summary.map((x) => ({
      ...x,
      icon: [BankOutlined, BarsOutlined, BuildOutlined, InboxOutlined, BookOutlined][labels.indexOf(x.label)],
    })),
  ]
  const newFiles = (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          { key: 'record', icon: <FileAddOutlined />, label: 'Thêm thủ công' },
          { key: 'source', icon: <LinkOutlined />, label: 'Chọn từ TPOIL' },
          { key: 'excel', icon: <FileExcelOutlined />, label: 'Nhập Excel' },
        ],
        onClick: ({ key }) => setEdit({ mode: key as Edit['mode'] }),
      }}
    >
      <Button type="primary" icon={<PlusOutlined />}>
        Thêm hồ sơ <DownOutlined />
      </Button>
    </Dropdown>
  )
  return (
    <ConfigProvider componentSize="small">
      <div className="archive-page">
        <div className="ar-line">
          <nav className="ar-nav">
            <button onClick={() => go('')}>
              <AppstoreOutlined /> Toàn kho
            </button>
            {branch.map((p) => (
              <span key={p.id}>
                <RightOutlined />
                <button onClick={() => go(p.id)}>{p.label}</button>
              </span>
            ))}
          </nav>
          <Space wrap>
            {inBox && (
              <Button icon={<QrcodeOutlined />} onClick={() => setQr(true)}>
                In QR
              </Button>
            )}
            {canManage && (
              <>
                {selected ? (
                  <Button icon={<EditOutlined />} onClick={() => setEdit({ mode: 'place', place: selected })}>
                    Sửa vị trí
                  </Button>
                ) : (
                  <Button icon={<PlusOutlined />} onClick={() => setEdit({ mode: 'place' })}>
                    Thêm kho
                  </Button>
                )}
                {newFiles}
              </>
            )}
          </Space>
        </div>
        {place && !selected && <Alert type="warning" message="Không tìm thấy vị trí. Hãy chọn lại kho." />}
        <div className="ar-metrics">
          {totals.map(({ label, count, icon: Icon }) => (
            <div key={label}>
              <i>
                <Icon />
              </i>
              <span>
                {label}
                <strong>{count.toLocaleString('vi-VN')}</strong>
              </span>
            </div>
          ))}
        </div>
        <div className="ar-line">
          <h3>{box ? 'Quyển trong ' + box.label : 'Sơ đồ lưu trữ'}</h3>
          {!mobile && filters}
        </div>
        <MobileActiveFilters items={tags} />
        {box ? (
          <section className="ar-store">
            <div className="ar-line">
              <button className="ar-link" onClick={() => go(box.id)}>
                <InboxOutlined />
                {box.label}
              </button>
              <b>{children(box.id).length} quyển</b>
            </div>
            {books(box)}
            {legend(box)}
            {!children(box.id).length && !canManage && <div className="ar-hint">Chưa có quyển.</div>}
          </section>
        ) : (
          <div className="ar-warehouses">
            {visibleStores.map((w) => {
              const racks = children(w.id).filter((r) => !branch[1] || r.id === branch[1].id)
              return (
                <section
                  className="ar-store"
                  key={w.id}
                  style={
                    {
                      '--accent': children(null).findIndex((p) => p.id === w.id) % 2 ? '#087e75' : '#2265bc',
                    } as React.CSSProperties
                  }
                >
                  <div className="ar-line">
                    <button className="ar-warehouse" onClick={() => go(w.id)}>
                      <WarehouseIcon />
                      <span>
                        <b>
                          {w.label} <RightOutlined />
                        </b>
                        <small>
                          {children(w.id).length} kệ · {qty(w, 'box')} thùng · {qty(w, 'book')} quyển
                        </small>
                      </span>
                    </button>
                    <div className="ar-qty">
                      {counts.get(w.id) || 0} <small>bộ hồ sơ</small>
                    </div>
                  </div>
                  {legend(w)}
                  {racks.length ? (
                    <>
                      <div className="ar-racks">{racks.map(rack)}</div>
                      {canManage && !branch[1] && (
                        <button className="ar-add-rack" onClick={() => addAt(w)}>
                          <PlusOutlined /> Thêm kệ
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="ar-start">
                      <RackArt />
                      <div>
                        <b>Chưa có kệ</b>
                        <p>
                          {canManage ? 'Tạo kệ đầu tiên để sắp xếp thùng hồ sơ.' : 'Kho này chưa được bố trí kệ.'}
                        </p>
                        {addButton(w, 'Thêm kệ đầu tiên')}
                      </div>
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
        {!list.length && (
          <div className="ar-assist">
            <FolderOpenOutlined />
            <div>
              <b>{filtered ? 'Không tìm thấy hồ sơ' : 'Chưa có hồ sơ tại đây'}</b>
              <div>
                {filtered
                  ? 'Thử tìm bằng từ khóa khác hoặc bỏ bộ lọc.'
                  : !canManage
                    ? 'Danh sách sẽ xuất hiện khi có hồ sơ.'
                    : inBox
                      ? 'Thêm hồ sơ vào vị trí đang mở hoặc chọn một quyển.'
                      : 'Chọn thùng để mở quyển hoặc bấm dấu + tại vị trí cần bổ sung.'}
              </div>
            </div>
            {filtered ? (
              <Button
                onClick={() => {
                  setFilter({ q: '', category: '', department: '', year: '' })
                  setPage(1)
                }}
              >
                Xóa bộ lọc
              </Button>
            ) : (
              canManage && inBox && newFiles
            )}
          </div>
        )}
        {!!list.length && (
          <div className="ar-line">
            <h3>Danh sách hồ sơ · {list.length} bộ</h3>
            {!mobile && pagination}
          </div>
        )}
        {mobile ? (
          <>
            <MobileListToolbar
              tools={[
                {
                  key: 'filter',
                  icon: <FilterOutlined />,
                  label: 'Tìm và lọc',
                  active: tags.some(Boolean),
                  content: filters,
                },
              ]}
              openTool={tool}
              onToolChange={setTool}
              summary={list.length + ' bộ'}
              pagination={pagination}
            />
            <MobileList>
              {current.map((r) => (
                <MobileListItem
                  key={r.id}
                  title={r.title}
                  description={address(r.placeId) + ' → STT ' + r.position}
                  details={
                    <>
                      {r.documents.map((s, i) => (
                        <div key={i}>{s}</div>
                      ))}
                      {actions(r)}
                    </>
                  }
                >
                  <MobileListValues
                    items={[
                      { label: 'Bộ phận', value: r.department },
                      { label: 'Loại', value: r.category },
                    ]}
                  />
                </MobileListItem>
              ))}
            </MobileList>
          </>
        ) : (
          !!list.length && (
            <CommonTable<FileSet>
              tableKey="archive-v1"
              size="small"
              dataSource={current}
              rowKey="id"
              pagination={false}
              scroll={{ x: 1060 }}
              expandable={{
                rowExpandable: (r) => !!r.documents.length,
                expandedRowRender: (r) => r.documents.map((d, i) => <div key={i}>{d}</div>),
              }}
              columns={[
                { title: 'Hồ sơ', dataIndex: 'title', width: 250 },
                { title: 'Bộ phận', dataIndex: 'department', width: 135 },
                { title: 'Loại', dataIndex: 'category', width: 145 },
                { title: 'Năm', dataIndex: 'year', width: 75 },
                {
                  title: 'Vị trí',
                  key: 'address',
                  width: 310,
                  render: (_, r) => (
                    <>
                      {address(r.placeId)} <Tag>STT {r.position}</Tag>
                    </>
                  ),
                },
                { key: 'actions', width: 185, render: (_, r) => actions(r) },
              ]}
            />
          )
        )}
        {edit && canManage && (
          <Editor
            edit={edit}
            data={data}
            current={parent || selected}
            close={() => {
              setParent(undefined)
              setEdit(null)
              if (params.has('source')) go('')
            }}
            saved={async (id) => {
              await qc.invalidateQueries({ queryKey: ['archive'] })
              setParent(undefined)
              setEdit(null)
              setFilter({ q: '', category: '', department: '', year: '' })
              go(id)
            }}
          />
        )}
        <Modal
          destroyOnHidden
          open={qr}
          onCancel={() => setQr(false)}
          footer={<Button onClick={() => window.print()}>In tem</Button>}
          title="Tem vị trí"
        >
          <div className="ar-print">
            <QRCode value={window.location.origin + '/archive?place=' + place} />
            <b>{selected?.label}</b>
          </div>
        </Modal>
      </div>
    </ConfigProvider>
  )
}
