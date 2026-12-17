import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { EnvironmentOutlined } from '@ant-design/icons'
import { useCan } from '../authz/useCan'
import { http } from '../lib/http'

export function ArchiveLocation({ source, id }: { source: string; id?: string }) {
  const { can } = useCan()
  const enabled = !!id && (can('archive.view') || can('archive.manage'))
  const result = useQuery({
    queryKey: ['archive', 'location', source, id],
    enabled,
    retry: false,
    queryFn: async () =>
      (await http.get('/archive/location/' + source + '/' + id)).data.data as {
        path: string
        placeId: string
      } | null,
  })
  if (!enabled || result.isLoading) return null
  return (
    <div
      style={{
        fontSize: 13,
        padding: '5px 8px',
        background: '#eff6ff',
        color: '#26496c',
        overflowWrap: 'anywhere',
      }}
    >
      <EnvironmentOutlined /> Hồ sơ giấy ·{' '}
      {result.isError ? (
        'Chưa tải được vị trí'
      ) : result.data ? (
        <Link to={'/archive?place=' + result.data.placeId}>{result.data.path}</Link>
      ) : can('archive.manage') ? (
        <Link to={'/archive?source=' + source + '&id=' + id}>Gán vị trí lưu</Link>
      ) : (
        'Chưa ghi nhận vị trí'
      )}
    </div>
  )
}
