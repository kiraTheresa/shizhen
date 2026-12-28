import { useState, type ReactNode } from 'react'
import {
  ChevronDown,
  ChevronsUpDown,
  CircleHelp,
  Folder,
  Hash,
  Images,
  Layers,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react'
import { kindName, topicColors, type Kind, type Library, type Manage } from './model'

type Props = {
  db: Library
  scope: string
  menu: boolean
  groups: number
  activeCount: number
  navigate: (scope: string) => void
  manage: Manage
  show: (kind: 'account' | 'guide') => void
  inert: boolean
}
export function Sidebar({ db, scope, menu, groups, activeCount, navigate, manage, show, inert }: Props) {
  const [tagMenu, setTagMenu] = useState(true)
  const labelsFor = (kind: Kind) => {
    const labels = db.labels.filter((l) => l.kind === kind)
    return (
      <div className={'navBlock ' + kind + (tagMenu ? ' expanded' : '')}>
        <div className="spread navTitle">
          {kind === 'topics' ? (
            '我的专题'
          ) : (
            <button className="tagSwitch" aria-expanded={tagMenu} onClick={() => setTagMenu(!tagMenu)}>
              标签 <span>{labels.length}</span>
              <ChevronDown />
            </button>
          )}
          <button className="icon" title={'新建' + kindName[kind]} onClick={() => manage(kind)}>
            <Plus />
          </button>
        </div>
        {(kind === 'topics' || tagMenu) &&
          labels.map((l, i) => (
            <div className={'navItem ' + (scope === l.id ? 'current' : '')} key={l.id}>
              <button onClick={() => navigate(l.id)}>
                {kind === 'topics' ? (
                  <Folder
                    color={topicColors[i % topicColors.length]}
                    fill={topicColors[i % topicColors.length] + '24'}
                  />
                ) : (
                  <Hash />
                )}
                <span>{l.name}</span>
              </button>
              <button aria-label={'编辑' + l.name} onClick={() => manage(kind, l)} className="icon edit">
                <MoreHorizontal />
              </button>
            </div>
          ))}
        {!labels.length && (
          <button className="muted" onClick={() => manage(kind)}>
            <Plus />
            新建{kindName[kind]}
          </button>
        )}
      </div>
    )
  }
  const sideButton = (id: string, icon: ReactNode, name: string, n: number) => (
    <button className={'navLink ' + (scope === id ? 'current' : '')} onClick={() => navigate(id)}>
      {icon}
      {name}
      {n > 0 && <small>{n}</small>}
    </button>
  )
  return (
    <aside inert={inert} className={'rail ' + (menu ? 'open' : '')}>
      <button className="brand" onClick={() => navigate('all')}>
        <img src="/mark.svg" alt="" />
        拾帧
      </button>
      <nav>
        {sideButton('all', <Images />, '全部截图', activeCount)}
        {sideButton('groups', <Layers />, '相似分组', groups)}
        {sideButton('trash', <Trash2 />, '回收站', db.shots.length - activeCount)}
        {labelsFor('topics')}
        {labelsFor('tags')}
      </nav>
      <div className="railBase">
        <button
          className="guideButton"
          title="Demo 作者 · 6.3 Astra"
          onClick={() => {
            show('guide')
          }}
        >
          <CircleHelp />
          演示指南<small>6.3 Astra</small>
        </button>
        <button
          className="profile"
          onClick={() => {
            show('account')
          }}
        >
          <span>{db.profile.name?.[0]?.toUpperCase() || '演'}</span>
          <div>
            {db.profile.name || '演示图库'}
            <small>{db.profile.name ? '管理账号' : '登录或注册'}</small>
          </div>
          <ChevronsUpDown />
        </button>
      </div>
    </aside>
  )
}
