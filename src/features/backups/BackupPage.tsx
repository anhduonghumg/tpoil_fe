import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, ConfigProvider, Descriptions, Drawer, Dropdown, Empty, Form, Input, InputNumber, Modal, Pagination, Radio, Select, Space, Spin, Steps, Switch, Tag, Tooltip, Typography, message } from 'antd'
import { CheckCircleFilled, CheckCircleOutlined, ClockCircleOutlined, DatabaseOutlined, DeleteOutlined, DownloadOutlined, EllipsisOutlined, FileProtectOutlined, FilterOutlined, HistoryOutlined, InfoCircleOutlined, PlusOutlined, ReloadOutlined, SafetyCertificateOutlined, SearchOutlined, SettingOutlined, StopOutlined, SyncOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import { CommonTable, TextColumnFilter } from '../../shared/ui/CommonTable'
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from '../../shared/ui/MobileList'
import { useIsMobile } from '../../shared/ui/mobile'
import { BackupApi } from './api'
import type { BackupFilters, BackupPolicy, BackupRecord, BackupScope, BackupStatus } from './api'
import './backup.css'

const STATUS: Record<BackupStatus, { label: string; color: string; icon: React.ReactNode }> = {
  QUEUED: { label: 'Đang chờ', color: 'gold', icon: <ClockCircleOutlined /> },
  RUNNING: { label: 'Đang sao lưu', color: 'blue', icon: <SyncOutlined spin /> },
  COMPLETED: { label: 'Thành công', color: 'green', icon: <CheckCircleOutlined /> },
  FAILED: { label: 'Thất bại', color: 'red', icon: <StopOutlined /> },
}
const statusOptions = Object.entries(STATUS).map(([value, item]) => ({ value, label: item.label }))
const scopeLabel = (scope: BackupScope) => scope === 'DATABASE_FILES' ? 'Dữ liệu & tệp nội bộ' : 'Cơ sở dữ liệu'
const date = (value?: string | null) => value ? new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—'
const bytes = (value?: number) => {
  if (value == null) return '—'
  if (value === 0) return '0 B'
  const unit = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 4)
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value / 1024 ** unit)} ${['B', 'KB', 'MB', 'GB', 'TB'][unit]}`
}
const duration = (row: BackupRecord) => {
  if (!row.startedAt || !row.completedAt) return '—'
  const seconds = Math.max(1, Math.round((Date.parse(row.completedAt) - Date.parse(row.startedAt)) / 1000))
  return seconds < 60 ? `${seconds} giây` : `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`
}
function Status({ row }: { row: BackupRecord }) {
  const item = STATUS[row.status]
  return <Tag icon={item.icon} color={item.color}>{item.label}</Tag>
}

export default function BackupPage() {
  const mobile = useIsMobile()
  const client = useQueryClient()
  const [notice, contextHolder] = message.useMessage()
  const [modal, modalHolder] = Modal.useModal()
  const [filters, setFilters] = useState<BackupFilters>({ page: 1, pageSize: 10 })
  const [search, setSearch] = useState('')
  const [tool, setTool] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [policyOpen, setPolicyOpen] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [selected, setSelected] = useState<BackupRecord | null>(null)
  const [createForm] = Form.useForm<{ scope: BackupScope; note?: string }>()
  const [policyForm] = Form.useForm<Omit<BackupPolicy, 'timezone'>>()
  const summary = useQuery({ queryKey: ['backups', 'summary'], queryFn: BackupApi.summary, refetchInterval: 10000 })
  const list = useQuery({ queryKey: ['backups', 'list', filters], queryFn: () => BackupApi.list(filters), refetchInterval: 10000 })
  const data = summary.data
  const refresh = () => client.invalidateQueries({ queryKey: ['backups'] })
  const apply = (patch: Partial<BackupFilters>) => { setFilters(current => ({ ...current, ...patch, page: 1 })); setTool(null) }
  const create = useMutation({ mutationFn: BackupApi.create, onSuccess: () => { setCreateOpen(false); createForm.resetFields(); apply({}); void refresh(); void notice.success('Đã đưa yêu cầu sao lưu vào hàng đợi.') } })
  const policy = useMutation({ mutationFn: BackupApi.policy, onSuccess: () => { setPolicyOpen(false); void refresh(); void notice.success('Đã lưu chính sách sao lưu.') } })
  const verify = useMutation({ mutationFn: BackupApi.verify, onSuccess: row => { setSelected(current => current?.id === row.id ? row : current); void refresh(); void (row.verification === 'VALID' ? notice.success('Tệp toàn vẹn: SHA-256 trùng khớp.') : notice.error('Tệp bị thiếu hoặc mã SHA-256 không khớp.')) } })
  const remove = useMutation({ mutationFn: BackupApi.remove, onSuccess: () => { setSelected(null); void refresh(); void notice.success('Đã xóa bản sao lưu.'); if (list.data?.items.length === 1 && filters.page > 1) setFilters(current => ({ ...current, page: current.page - 1 })) } })
  const activeFilters = Boolean(filters.keyword || filters.status || filters.trigger)
  const busy = Boolean(data?.active)
  const enabled = Boolean(data?.workerOnline && !busy && !summary.isError)
  const liveSelected = selected ? list.data?.items.find(row => row.id === selected.id) || selected : null
  const latest = data?.lastBackup
  const openPolicy = () => { if (data) { policyForm.setFieldsValue(data.policy); setPolicyOpen(true) } }
  const openCreate = () => { createForm.setFieldsValue({ scope: 'DATABASE', note: '' }); setCreateOpen(true) }
  const confirmRemove = (row: BackupRecord) => modal.confirm({
    title: 'Xóa bản sao lưu?', icon: <DeleteOutlined />, content: <><p>Tệp sao lưu và lịch sử tương ứng sẽ bị xóa khỏi máy chủ.</p><strong className="backup-break">{row.name}</strong></>,
    okText: 'Xóa bản sao lưu', cancelText: 'Giữ lại', okButtonProps: { danger: true, size: 'small' }, cancelButtonProps: { size: 'small' },
    onOk: () => remove.mutateAsync(row.id),
  })
  const rowActions = (row: BackupRecord) => [
    { key: 'detail', label: 'Xem chi tiết', icon: <InfoCircleOutlined />, onClick: () => setSelected(row) },
    { key: 'download', label: <a href={BackupApi.downloadUrl(row.id)} download>Tải bản sao lưu</a>, icon: <DownloadOutlined />, disabled: row.status !== 'COMPLETED' || row.verification === 'INVALID' },
    { key: 'verify', label: 'Kiểm tra toàn vẹn', icon: <SafetyCertificateOutlined />, disabled: row.status !== 'COMPLETED' || verify.isPending, onClick: () => verify.mutate(row.id) },
    { key: 'delete', label: 'Xóa bản sao lưu', icon: <DeleteOutlined />, danger: true, disabled: ['RUNNING', 'QUEUED'].includes(row.status) || latest?.id === row.id || remove.isPending, onClick: () => confirmRemove(row) },
  ]
  const columns: ColumnsType<BackupRecord> = [
    { title: 'Bản sao lưu', key: 'name', width: 285, render: (_, row) => <button type="button" className="backup-record-link" onClick={() => setSelected(row)}><span className="backup-file-icon"><DatabaseOutlined /></span><span><strong>{row.name}</strong><small>{scopeLabel(row.scope)}{row.note ? ` · ${row.note}` : ''}</small></span></button> },
    { title: 'Trạng thái', key: 'status', width: 155, render: (_, row) => <><Status row={row} />{row.verification === 'VALID' && <small className="backup-verified"><CheckCircleFilled /> Đã kiểm tra</small>}{row.verification === 'INVALID' && <small className="backup-invalid">Tệp không hợp lệ</small>}</> },
    { title: 'Thời điểm tạo', key: 'createdAt', width: 160, render: (_, row) => <><span>{date(row.createdAt)}</span><small className="backup-muted">{duration(row) === '—' ? row.stage : `Thời gian chạy: ${duration(row)}`}</small></> },
    { title: 'Nguồn tạo', key: 'trigger', width: 115, render: (_, row) => <span className="backup-source">{row.trigger === 'SCHEDULED' ? <ClockCircleOutlined /> : <HistoryOutlined />}{row.trigger === 'SCHEDULED' ? 'Tự động' : 'Thủ công'}</span> },
    { title: 'Dung lượng', key: 'size', width: 110, align: 'right', render: (_, row) => <span className="backup-numeric">{bytes(row.size)}</span> },
    { title: '', key: 'actions', width: 50, fixed: 'right', render: (_, row) => <Dropdown trigger={['click']} menu={{ items: rowActions(row) }}><Button type="text" size="small" aria-label={`Thao tác ${row.name}`} icon={<EllipsisOutlined />} /></Dropdown> },
  ]
  const searchControl = <Input.Search size="small" allowClear aria-label="Tìm bản sao lưu" placeholder="Tìm tên, mã hoặc ghi chú…" value={search} onChange={event => { setSearch(event.target.value); if (!event.target.value) apply({ keyword: undefined }) }} onSearch={value => apply({ keyword: value.trim() || undefined })} />
  const filterControl = <div className="backup-filter-fields"><label>Trạng thái<Select size="small" allowClear placeholder="Tất cả trạng thái" value={filters.status} options={statusOptions} onChange={value => apply({ status: value })} /></label><label>Nguồn tạo<Select size="small" allowClear placeholder="Tất cả nguồn" value={filters.trigger} options={[{ value: 'MANUAL', label: 'Thủ công' }, { value: 'SCHEDULED', label: 'Tự động' }]} onChange={value => apply({ trigger: value })} /></label></div>
  const filterTags = <MobileActiveFilters items={[
    filters.keyword && { key: 'keyword', label: `Tìm: ${filters.keyword}`, onClear: () => { setSearch(''); apply({ keyword: undefined }) } },
    (mobile || !['COMPLETED', 'FAILED'].includes(filters.status)) && filters.status && { key: 'status', label: STATUS[filters.status].label, onClear: () => apply({ status: undefined }) },
    filters.trigger && { key: 'trigger', label: filters.trigger === 'MANUAL' ? 'Thủ công' : 'Tự động', onClear: () => apply({ trigger: undefined }) },
  ]} />
  const pagination = <Pagination size="small" current={filters.page} pageSize={filters.pageSize} total={list.data?.total || 0} showSizeChanger={!mobile} pageSizeOptions={[10, 20, 50]} onChange={(page, pageSize) => setFilters(current => ({ ...current, page: pageSize !== current.pageSize ? 1 : page, pageSize }))} />

  return <ConfigProvider componentSize="small">{contextHolder}{modalHolder}<div className="backup-page">
    {(summary.isError || list.isError) && <Alert type="error" showIcon message="Chưa tải được dữ liệu sao lưu" action={<Button onClick={() => void refresh()}>Thử lại</Button>} />}
    <section className="backup-history backup-panel">
      {!mobile && <div className="backup-panel-heading">
        <h2>Lịch sử sao lưu {list.data && <span className="backup-count">{list.data.total}</span>}</h2>
        <Space size={6}>
          <Tooltip title="Làm mới"><Button type="text" aria-label="Làm mới dữ liệu" icon={<ReloadOutlined spin={summary.isFetching || list.isFetching} />} onClick={() => void refresh()} /></Tooltip>
          <Dropdown trigger={['click']} menu={{ items: [
            { key: 'policy', label: 'Cấu hình lịch sao lưu', icon: <SettingOutlined />, disabled: !data, onClick: openPolicy },
            { key: 'restore', label: 'Hướng dẫn khôi phục', icon: <FileProtectOutlined />, onClick: () => setRestoreOpen(true) },
          ] }}><Button icon={<SettingOutlined />}>Cấu hình</Button></Dropdown>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} disabled={!enabled}>Tạo sao lưu</Button>
        </Space>
      </div>}
      <div className="backup-summary" aria-live="polite">
        {summary.isLoading ? <span>Đang tải…</span> : data ? <>
          <span className={data.workerOnline ? 'backup-health ready' : 'backup-health offline'}><Badge status={data.workerOnline ? 'success' : 'warning'} />{data.workerOnline ? 'Sẵn sàng' : 'Worker chưa kết nối'}</span>
          <span>Gần nhất: <strong>{latest ? date(latest.createdAt) : 'Chưa có'}</strong></span>
          <span>Lịch: <strong>{data.policy.enabled ? 'Hằng ngày ' + data.policy.time : 'Tạm dừng'}</strong></span>
          {!mobile && <span>Lưu <strong>{data.policy.retentionDays} ngày</strong> · {bytes(data.totalSize)}</span>}
        </> : <span>Chưa tải được trạng thái</span>}
      </div>
      {busy && <div className="backup-running"><SyncOutlined spin /> {data?.active?.stage || 'Đang xử lý sao lưu…'}</div>}
      {!mobile && <div className="backup-table-tools"><div className="backup-status-tabs" role="group" aria-label="Lọc theo trạng thái">{[{ value: undefined, label: 'Tất cả' }, { value: 'COMPLETED' as const, label: 'Thành công' }, { value: 'FAILED' as const, label: 'Thất bại' }].map(item => <button type="button" key={item.label} data-status={item.value || 'ALL'} className={filters.status === item.value ? 'active' : ''} aria-pressed={filters.status === item.value} onClick={() => apply({ status: item.value })}>{item.label}</button>)}</div><div className="backup-search">{searchControl}</div></div>}
      {filterTags}
      {mobile ? <><Spin spinning={list.isLoading}><MobileList>{list.data?.items.map(row => <MobileListItem key={row.id} title={row.name} status={<Status row={row} />} description={<><span>{date(row.createdAt)}</span><span>{scopeLabel(row.scope)}</span></>} moreLabel={`Thông tin ${row.name}`} closeDetailsOnAction details={<Space direction="vertical"><Button type="text" onClick={() => setSelected(row)}>Xem chi tiết</Button>{row.status === 'COMPLETED' && <><Button href={BackupApi.downloadUrl(row.id)} download icon={<DownloadOutlined />} disabled={row.verification === 'INVALID'}>Tải bản sao lưu</Button><Button onClick={() => verify.mutate(row.id)} loading={verify.isPending}>Kiểm tra toàn vẹn</Button></>}{!['RUNNING', 'QUEUED'].includes(row.status) && latest?.id !== row.id && <Button danger onClick={() => confirmRemove(row)}>Xóa bản sao lưu</Button>}</Space>}><MobileListValues items={[{ label: 'Dung lượng', value: bytes(row.size) }, { label: 'Nguồn', value: row.trigger === 'MANUAL' ? 'Thủ công' : 'Tự động' }]} /></MobileListItem>)}</MobileList>{!list.isLoading && !list.isError && !list.data?.items.length && <Empty description={activeFilters ? 'Không có bản sao lưu phù hợp' : 'Chưa có bản sao lưu'} />}</Spin><MobileListToolbar openTool={tool} onToolChange={setTool} tools={[
        { key: 'search', label: 'Tìm bản sao lưu', icon: <SearchOutlined />, content: searchControl, active: Boolean(filters.keyword) },
        { key: 'filter', label: 'Lọc bản sao lưu', icon: <FilterOutlined />, content: filterControl, active: Boolean(filters.status || filters.trigger) },
        { key: 'settings', label: 'Cấu hình sao lưu', icon: <SettingOutlined />, content: <Space direction="vertical"><Button onClick={() => { setTool(null); openPolicy() }} disabled={!data}>Chính sách sao lưu</Button><Button onClick={() => { setTool(null); setRestoreOpen(true) }}>Hướng dẫn khôi phục</Button></Space> },
      ]} actions={<Button type="primary" icon={<PlusOutlined />} disabled={!enabled} onClick={openCreate}>Tạo mới</Button>} summary={list.isError ? 'Chưa tải được' : list.isLoading ? 'Đang tải…' : `${activeFilters ? 'Kết quả' : 'Toàn bộ'}: ${list.data?.total || 0}`} pagination={pagination} /></> : <CommonTable<BackupRecord> tableKey="system-backups-v1" rowKey="id" size="small" columns={columns} dataSource={list.data?.items || []} loading={list.isLoading} pagination={false} scroll={{ x: 975 }} columnTools={{
        name: { label: 'Tìm bản sao lưu', active: Boolean(filters.keyword), render: close => <TextColumnFilter value={filters.keyword} label="Tên, mã hoặc ghi chú" close={close} onApply={value => { setSearch(value || ''); apply({ keyword: value }) }} /> },
        status: { label: 'Trạng thái', active: Boolean(filters.status), render: close => <Select size="small" style={{ width: 190 }} aria-label="Lọc trạng thái" allowClear placeholder="Tất cả trạng thái" value={filters.status} options={statusOptions} onChange={value => { apply({ status: value }); close() }} /> },
        trigger: { label: 'Nguồn tạo', active: Boolean(filters.trigger), render: close => <Select size="small" style={{ width: 170 }} aria-label="Lọc nguồn tạo" allowClear placeholder="Tất cả nguồn" value={filters.trigger} options={[{ value: 'MANUAL', label: 'Thủ công' }, { value: 'SCHEDULED', label: 'Tự động' }]} onChange={value => { apply({ trigger: value }); close() }} /> },
      }} locale={{ emptyText: <div className="backup-empty"><h3>{list.isError ? 'Chưa tải được lịch sử' : activeFilters ? 'Không tìm thấy bản sao lưu' : 'Chưa có điểm sao lưu nào'}</h3>{activeFilters && <p>Thử đổi từ khóa hoặc xóa bộ lọc.</p>}{!activeFilters && !list.isError && <Button type="primary" onClick={openCreate} disabled={!enabled} icon={<PlusOutlined />}>Tạo sao lưu</Button>}</div> }} />}
      {!mobile && <div className="backup-table-footer"><span>{list.isError ? 'Chưa tải được dữ liệu' : list.isLoading ? 'Đang tải…' : `${list.data?.total || 0} bản sao lưu${activeFilters ? ' phù hợp' : ''}`}</span>{pagination}</div>}
    </section>


    <Modal title="Tạo bản sao lưu" open={createOpen} onCancel={() => setCreateOpen(false)} onOk={() => createForm.submit()} okText="Bắt đầu sao lưu" cancelText="Để sau" confirmLoading={create.isPending} okButtonProps={{ size: 'small', disabled: !enabled }} cancelButtonProps={{ size: 'small' }} destroyOnClose>
      <Form form={createForm} layout="vertical" size="small" initialValues={{ scope: 'DATABASE' }} onFinish={values => create.mutate(values)}><Form.Item name="scope" label="Phạm vi sao lưu" rules={[{ required: true }]}><Radio.Group className="backup-scope-options"><Radio value="DATABASE"><strong>Cơ sở dữ liệu</strong><small>Toàn bộ dữ liệu PostgreSQL của hệ thống.</small></Radio><Radio value="DATABASE_FILES"><strong>Dữ liệu & tệp nội bộ</strong><small>Thêm tệp trong thư mục uploads và storage trên worker.</small></Radio></Radio.Group></Form.Item><Form.Item name="note" label="Ghi chú" rules={[{ max: 250, message: 'Tối đa 250 ký tự.' }]}><Input.TextArea rows={2} maxLength={250} showCount placeholder="Ví dụ: Trước khi cập nhật hệ thống…" /></Form.Item><Alert type="info" showIcon message="Tệp được sao chép khi hệ thống đang hoạt động" description="Gói có tệp nội bộ không phải snapshot đồng thời với cơ sở dữ liệu. Cần kiểm tra liên kết tệp khi khôi phục. Gói lưu cục bộ và chưa mã hóa." /></Form>
    </Modal>

    <Drawer title="Chính sách sao lưu" width={mobile ? '100%' : 460} open={policyOpen} onClose={() => setPolicyOpen(false)} extra={<Button type="primary" loading={policy.isPending} onClick={() => policyForm.submit()}>Lưu chính sách</Button>}>
      <Form form={policyForm} layout="vertical" size="small" onFinish={values => policy.mutate(values)}><div className="backup-policy-toggle"><div><strong>Sao lưu tự động</strong><p>Chạy theo lịch bằng worker hệ thống.</p></div><Form.Item name="enabled" valuePropName="checked" noStyle><Switch size="small" aria-label="Bật sao lưu tự động" /></Form.Item></div><Form.Item name="time" label="Giờ chạy hằng ngày (UTC+07:00)" rules={[{ required: true, message: 'Nhập giờ chạy.' }, { pattern: /^([01]\d|2[0-3]):[0-5]\d$/, message: 'Nhập giờ theo dạng HH:mm, ví dụ 02:00.' }]}><Input placeholder="02:00" inputMode="numeric" /></Form.Item><Form.Item name="scope" label="Phạm vi sao lưu" rules={[{ required: true }]}><Select options={[{ value: 'DATABASE', label: 'Cơ sở dữ liệu' }, { value: 'DATABASE_FILES', label: 'Dữ liệu & tệp nội bộ' }]} /></Form.Item><Form.Item name="retentionDays" label="Thời gian lưu giữ" rules={[{ required: true, message: 'Nhập số ngày lưu.' }, { type: 'number', min: 7, max: 365, message: 'Từ 7 đến 365 ngày.' }]}><InputNumber min={7} max={365} addonAfter="ngày" style={{ width: '100%' }} /></Form.Item><Alert type="info" showIcon message="Luôn giữ bản thành công mới nhất" description="Sau mỗi lần sao lưu thành công, hệ thống dọn các bản quá hạn. Bản thành công mới nhất được giữ lại. Lịch chỉ hoạt động khi Redis và worker đang chạy. Gói lưu cục bộ, chưa mã hóa; chưa gồm tệp trên Drive và cấu hình hệ thống." /></Form>
    </Drawer>

    <Drawer title="Chi tiết bản sao lưu" width={mobile ? '100%' : 560} open={Boolean(liveSelected)} onClose={() => setSelected(null)}>{liveSelected && <><div className="backup-detail-head"><span className="backup-file-icon"><DatabaseOutlined /></span><div><h3>{liveSelected.name}</h3><Status row={liveSelected} /></div></div>{liveSelected.error && <Alert type="error" showIcon message="Sao lưu không hoàn tất" description={liveSelected.error} />}<Descriptions column={1} size="small" bordered items={[
      { key: 'id', label: 'Mã sao lưu', children: <span className="backup-break">{liveSelected.id}</span> },
      { key: 'scope', label: 'Phạm vi', children: scopeLabel(liveSelected.scope) },
      { key: 'trigger', label: 'Nguồn tạo', children: liveSelected.trigger === 'MANUAL' ? 'Thủ công' : 'Tự động' },
      { key: 'created', label: 'Thời điểm tạo', children: date(liveSelected.createdAt) },
      { key: 'completed', label: 'Hoàn tất', children: date(liveSelected.completedAt) },
      { key: 'duration', label: 'Thời gian chạy', children: duration(liveSelected) },
      { key: 'size', label: 'Dung lượng', children: bytes(liveSelected.size) },
      { key: 'storage', label: 'Nơi lưu', children: 'Máy chủ cục bộ · ZIP · chưa mã hóa' },
      { key: 'note', label: 'Ghi chú', children: liveSelected.note || '—' },
    ]} /><div className="backup-checksum"><strong>SHA-256</strong>{liveSelected.checksum ? <Typography.Paragraph copyable className="backup-break">{liveSelected.checksum}</Typography.Paragraph> : <p>Được tính khi sao lưu hoàn tất.</p>}<span>{liveSelected.verification === 'VALID' ? 'Đã đối chiếu, tệp toàn vẹn' : liveSelected.verification === 'INVALID' ? 'Tệp thiếu hoặc không toàn vẹn' : 'Chưa kiểm tra lại tệp sau khi tạo'}</span>{liveSelected.verifiedAt && <small>Lần kiểm tra: {date(liveSelected.verifiedAt)}</small>}</div>{liveSelected.status === 'COMPLETED' && <Space wrap><Button type="primary" href={BackupApi.downloadUrl(liveSelected.id)} download icon={<DownloadOutlined />} disabled={liveSelected.verification === 'INVALID'}>Tải bản sao lưu</Button><Button icon={<SafetyCertificateOutlined />} onClick={() => verify.mutate(liveSelected.id)} loading={verify.isPending}>Kiểm tra toàn vẹn</Button><Button onClick={() => setRestoreOpen(true)}>Hướng dẫn khôi phục</Button></Space>}</>}
    </Drawer>

    <Drawer title="Hướng dẫn khôi phục" width={mobile ? '100%' : 540} open={restoreOpen} onClose={() => setRestoreOpen(false)}><div className="backup-guide-heading"><FileProtectOutlined /><h2>Khôi phục có kiểm soát</h2><p>Kiểm chứng bản sao lưu trước khi đưa dữ liệu trở lại hệ thống.</p></div><Steps direction="vertical" size="small" current={-1} items={[
      { title: 'Chọn và kiểm tra bản sao lưu', description: 'Chọn bản thành công theo thời điểm cần phục hồi. Chạy kiểm tra toàn vẹn SHA-256 rồi tải gói ZIP.' },
      { title: 'Phục hồi trên môi trường cách ly', description: 'Quản trị hạ tầng giải nén gói và dùng pg_restore vào cơ sở dữ liệu trống, cùng major PostgreSQL. Tắt tác vụ gửi email, ký số và phát hành hóa đơn trên môi trường thử.' },
      { title: 'Đối chiếu dữ liệu nghiệp vụ', description: 'Kiểm tra đơn hàng, công nợ, số dư, tài khoản và tệp đính kèm. SHA-256 chỉ xác nhận tệp không đổi, không chứng minh dữ liệu khôi phục đúng.' },
      { title: 'Chuyển hệ thống trong cửa sổ bảo trì', description: 'Tạo thêm bản sao lưu hiện tại, dừng các tiến trình ghi và thực hiện phương án phục hồi đã được kiểm thử. Ghi nhận thời điểm cắt dữ liệu và nghiệm thu.' },
    ]} /><Alert type="warning" showIcon message="Phục hồi do quản trị hạ tầng thực hiện" description="Màn hình này cung cấp bản sao lưu và kiểm tra toàn vẹn. Thao tác ghi đè cơ sở dữ liệu đang vận hành cần thực hiện qua quy trình bảo trì hạ tầng." /></Drawer>
  </div></ConfigProvider>
}
