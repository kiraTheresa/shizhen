/** 拾帧 · 个人截图图库 | Demo 作者 6.3 Astra */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowRight,
  ArrowUpWideNarrow,
  Columns2,
  Check,
  ChevronDown,
  FolderPlus,
  Images,
  ImageUp,
  Layers,
  LayoutGrid,
  List,
  LoaderCircle,
  Menu,
  Plus,
  RefreshCw,
  ScanSearch,
  Search,
  SlidersHorizontal,
  SquareCheck,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { Account, BatchLabel, FilterDialog, Guide, Importer, LabelEditor, Modal } from './Dialogs'
import { Sidebar } from './Sidebar'
import { Grid } from './Grid'
import { Compare } from './Compare'
import { Viewer } from './Viewer'
import {
  accept,
  activeJob,
  api,
  blank,
  formFile,
  media,
  modes,
  switchIn,
  timeOf,
  title,
  type Act,
  type Filter,
  type Kind,
  type Label,
  type Library,
  type Manage,
  type Match,
  type Mode,
  type Shot,
  type Write,
} from './model'
import './style.css'

type DialogState =
  | { kind: 'guide' | 'account' | 'filter' }
  | { kind: 'import'; files: File[] }
  | { kind: 'editor'; type: Kind; label?: Label; attach?: string[] }
  | { kind: 'batch'; ids: string[]; type: Kind }
  | { kind: 'confirm'; ids: string[]; action: string }
type SearchState = { q: string; mode: Mode; ref?: Shot; file?: File }
const empty: SearchState = { q: '', mode: 'auto' }
const actions: Record<string, string> = {
  attach: '已加入',
  detach: '已移出',
  trash: '已移入回收站',
  purge: '已彻底删除',
  restore: '已恢复',
  merge: '已归为一组',
  split: '已拆出相似组',
  ocr: '正在重新识别文字',
  clip: '正在重新编码画面',
}
const destructive: Record<string, string> = {
  trash: '移入回收站',
  purge: '彻底删除',
  merge: '合并为相似组',
  split: '拆出相似组',
}
const explanations: Record<string, string> = {
  trash: '这些截图将从图库、检索和专题中隐藏，可在回收站恢复。',
  purge: '原图、文字和整理记录将一起删除，此操作无法撤销。',
  merge: '仅将所选截图放进同一组，每个版本的原图都会保留。',
  split: '所选截图将分别独立保留，重新解析不会把它们自动归组。',
}
const pageSize = 24

function App() {
  const [db, setDB] = useState<Library | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const timer = useRef(0)
  const toast = useCallback((text: string) => {
    setNotice(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNotice(''), 2600)
  }, [])
  const refresh = useCallback(async () => {
    try {
      const data = await api<Library>('library')
      setDB((old) => {
        if (old && old.profile.id !== data.profile.id) {
          location.reload()
          return null
        }
        return old && old.profile.revision > data.profile.revision ? old : data
      })
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    api('start', {})
      .then(refresh)
      .catch((e) => setError(e.message))
  }, [refresh])
  const processing = db?.shots.filter((s) => !s.trash && activeJob(s)).length || 0
  useEffect(() => {
    if (!db) return
    async function check() {
      if (document.hidden) return
      try {
        const status = await api<Library['profile']>('revision')
        if (status.id !== db!.profile.id || status.revision !== db!.profile.revision) await refresh()
        else setError('')
      } catch {
        setError('暂时无法连接图库')
      }
    }
    const interval = setInterval(check, processing ? 1200 : 5000)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', check)
    }
  }, [db, processing, refresh])
  const write: Write = async (path, data, message) => {
    try {
      await api(path, data)
      await refresh()
      if (message) toast(message)
      return true
    } catch (e) {
      toast((e as Error).message)
      await refresh()
      return false
    }
  }
  if (!db)
    return (
      <div className="loading">
        <img src="/mark.svg" alt="拾帧" />
        {error ? (
          <>
            <p>{error}</p>
            <button className="outline" onClick={() => location.reload()}>
              重试
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    )
  return (
    <>
      <LibraryUI db={db} write={write} refresh={refresh} toast={toast} processing={processing} />
      {error && (
        <button className="offline" onClick={refresh}>
          {error} · 重试
        </button>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  )
}

function LibraryUI({
  db,
  refresh,
  write,
  toast,
  processing,
}: {
  db: Library
  refresh: () => Promise<void>
  write: Write
  toast: (t: string) => void
  processing: number
}) {
  const [scope, setScope] = useState('all')
  const [text, setText] = useState('')
  const [query, setQuery] = useState<SearchState>(empty)
  const [results, setResults] = useState<Match[]>([])
  const [pending, setPending] = useState<Match[] | null>(null)
  const lastQuery = useRef<{ query: SearchState; filter: Filter } | null>(null)
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [filter, setFilter] = useState<Filter>(blank)
  const [reverse, setReverse] = useState(false)
  const [compact, setCompact] = useState(false)
  const [limit, setLimit] = useState(pageSize)
  const [pop, setPop] = useState<'suggest' | 'mode' | null>(null)
  const [modal, setModal] = useState<DialogState | null>(null)
  const [menu, setMenu] = useState(false)
  const [selection, setSelection] = useState<string[] | null>(null)
  const [pair, setPair] = useState<string[] | null>(null)
  const [viewer, setViewer] = useState<{ id: string; origin: string } | null>(null)
  const [history, setHistory] = useState<
    {
      scope: string
      query: SearchState
      filter: Filter
      top: number
      viewer: typeof viewer
      limit: number
      reverse: boolean
    }[]
  >([])
  const previous = history.at(-1)
  const [drag, setDrag] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const reference = useRef<HTMLInputElement>(null)
  const searchBar = useRef<HTMLDivElement>(null)
  const returnTop = useRef(0)
  const lastActive = useRef<HTMLElement | null>(null)
  const active = db.shots.filter((s) => !s.trash)
  const bin = scope === 'trash'
  const groups = scope === 'groups'
  const topic = db.labels.find((l) => l.id === scope)
  const labelName = topic?.name || (groups ? '相似分组' : bin ? '回收站' : '全部截图')
  const compare = pair?.map((id) => active.find((s) => s.id === id)).filter((s): s is Shot => !!s)
  const groupSizes = new Map<string, number>()
  for (const item of active)
    if (item.group) groupSizes.set(item.group, (groupSizes.get(item.group) || 0) + 1)
  const inScope = db.shots.filter((s) =>
    bin ? s.trash : !s.trash && (!groups || s.group) && (!topic || s[topic.kind].includes(topic.id)),
  )
  const allFilters = [
    filter.category,
    filter.from || filter.to ? [filter.from || '不限', filter.to || '不限'].join(' 至 ') : '',
    ...filter.tags.map((id) => db.labels.find((l) => l.id === id)?.name),
  ].filter(Boolean)
  const matching = inScope.filter((s) => {
    const day = s.captured?.slice(0, 10)
    if ((filter.from || filter.to) && (!day || day < filter.from || (!!filter.to && day > filter.to)))
      return false
    if (filter.category && filter.category !== (s.category || s.suggestion)) return false
    return !filter.tags.length || filter.tags[filter.any ? 'some' : 'every']((id) => s.tags.includes(id))
  })
  const ids = matching.map((s) => s.id).join(',')
  const searching = !!(query.q || query.ref || query.file)
  const shown = viewer && db.shots.find((s) => s.id === viewer.id && Boolean(s.trash) === bin)
  const resetList = () => {
    setLimit(pageSize)
    setSelection(null)
    returnTop.current = 0
    if (scroll.current) scroll.current.scrollTop = 0
  }
  const close = () => setModal(null)
  const manage: Manage = (type, label, attach) => setModal({ kind: 'editor', type, label, attach })
  const upload = (files: File[] = []) => {
    setPop(null)
    setModal({ kind: 'import', files })
  }
  const search = (q: string, mode: Mode = query.mode, ref?: Shot, file?: File) => {
    resetList()
    setPop(null)
    setText(q)
    setQuery({ q: q.trim(), mode, ref, file })
    input.current?.blur()
    if (!ref && !file) setHistory([])
  }
  const navigate = (where: string) => {
    setScope(where)
    setMenu(false)
    setFilter(blank)
    setReverse(false)
    search('', 'auto')
  }
  const restore = () => {
    if (!previous) return
    setQuery(previous.query)
    setScope(previous.scope)
    setText(previous.query.q)
    setFilter(previous.filter)
    setLimit(previous.limit)
    setReverse(previous.reverse)
    setViewer(previous.viewer)
    returnTop.current = previous.top
    setHistory(history.slice(0, -1))
    setSelection(null)
  }
  const byImage = (ref?: Shot, file?: File) => {
    setHistory([
      ...history,
      { scope, query, filter, viewer, limit, reverse, top: scroll.current?.scrollTop || 0 },
    ])
    setViewer(null)
    setScope('all')
    setFilter(blank)
    search('', 'auto', ref, file)
  }
  const enter = (s: Shot) => {
    if (selection) {
      setSelection(switchIn(selection, s.id))
      return
    }
    lastActive.current = document.activeElement as HTMLElement
    setViewer({ id: s.id, origin: s.id })
  }
  const exit = () => {
    setViewer(null)
    lastActive.current?.focus({ preventScroll: true })
  }
  const back = () => {
    if (viewer && viewer.id !== viewer.origin && active.some((s) => s.id === viewer.origin))
      setViewer({ ...viewer, id: viewer.origin })
    else exit()
  }
  const apply: Act = async (ids, action, label) => {
    const ok = await write(
      'batch',
      { ids, action, label },
      actions[action] + (ids.length > 1 ? ' · ' + ids.length + ' 张' : ''),
    )
    if (ok) {
      if (['restore', 'purge', 'trash'].includes(action)) exit()
      setSelection(null)
    }
    close()
  }
  const act: Act = (ids, action, label) => {
    if (destructive[action]) setModal({ kind: 'confirm', ids, action })
    else apply(ids, action, label)
  }

  useEffect(() => {
    if (viewer && !shown) {
      exit()
    }
    if (pair && compare?.length !== 2) setPair(null)
    if (selection) setSelection(selection.filter((id) => matching.some((s) => s.id === id)))
    if (!['all', 'groups', 'trash'].includes(scope) && !topic) navigate('all')
    if (filter.tags.some((id) => !db.labels.some((l) => l.id === id)))
      setFilter({ ...filter, tags: filter.tags.filter((id) => db.labels.some((l) => l.id === id)) })
  }, [db])
  useEffect(() => {
    if (!searching) {
      setResults([])
      setLoading(false)
      setPending(null)
      setSearchError('')
      lastQuery.current = null
      return
    }
    const ctrl = new AbortController()
    const isRefresh = lastQuery.current?.query === query && lastQuery.current?.filter === filter
    if (!isRefresh) {
      setLoading(true)
      setPending(null)
    }
    setSearchError('')
    const candidates = ids ? ids.split(',') : []
    const data = query.file
      ? formFile(query.file)
      : { q: query.q, mode: query.mode, ref: query.ref?.id, ids: candidates }
    if (data instanceof FormData) data.append('scope', JSON.stringify(candidates))
    api<Match[]>(query.file ? 'reference' : 'search', data, ctrl.signal)
      .then((hits) => {
        if (ctrl.signal.aborted) return
        lastQuery.current = { query, filter }
        const matchesChanged = hits.map((h) => h.id).join() !== results.map((h) => h.id).join()
        if (
          isRefresh &&
          matchesChanged &&
          results.length &&
          (viewer || selection || scroll.current?.scrollTop)
        ) {
          setPending(hits)
        } else {
          setResults(hits)
          setPending(null)
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) {
          setResults([])
          setSearchError(e.message)
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
  }, [query, filter, ids, db.profile.revision])
  useLayoutEffect(() => {
    if (returnTop.current && !loading && scroll.current) {
      scroll.current.scrollTop = returnTop.current
      if (scroll.current.scrollTop === returnTop.current) returnTop.current = 0
    }
  }, [loading, results, scope])
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!searchBar.current?.contains(e.target as Node)) setPop(null)
    }
    function key(e: KeyboardEvent) {
      if (pair) {
        if (e.key === 'Escape') setPair(null)
        return
      }
      if (modal || viewer) return
      if (e.key === 'Escape') {
        if (pop) {
          setPop(null)
          input.current?.blur()
        } else if (menu) setMenu(false)
        else if (selection) setSelection(null)
        else if (previous) restore()
        else if (searching) search('', 'auto')
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k' && !bin) {
        e.preventDefault()
        input.current?.select()
        setPop('suggest')
      }
    }
    const paste = (e: ClipboardEvent) => {
      if (pair || modal || viewer || !e.clipboardData?.files.length) return
      e.preventDefault()
      if (document.activeElement === input.current) byImage(undefined, e.clipboardData.files[0])
      else upload([...e.clipboardData.files])
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    document.addEventListener('paste', paste)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      document.removeEventListener('paste', paste)
    }
  })
  const byId = new Map(matching.map((s) => [s.id, s]))
  const filtered = searching
    ? results.flatMap((m) => byId.get(m.id) || [])
    : reverse
      ? matching.slice().reverse()
      : matching
  const visible = groups && !searching ? filtered : filtered.slice(0, limit)
  const sections = new Map<string, Shot[]>()
  for (const s of visible) {
    const key = searching ? 'hits' : groups ? s.group! : timeOf(s).slice(0, 10)
    if (!sections.has(key)) sections.set(key, [])
    sections.get(key)!.push(s)
  }
  const selected = selection?.filter((id) => byId.has(id)) || []
  const stop = () => setSelection(null)
  const simpleActions = (ids: string[]) =>
    bin ? (
      <>
        <button onClick={() => act(ids, 'restore')}>
          <Undo2 />
          恢复
        </button>
        <button className="dangerText" onClick={() => act(ids, 'purge')}>
          <Trash2 />
          彻底删除
        </button>
      </>
    ) : (
      <>
        <button onClick={() => setModal({ kind: 'batch', ids, type: 'tags' })}>
          <Tag />
          标签
        </button>
        <button onClick={() => setModal({ kind: 'batch', ids, type: 'topics' })}>
          <FolderPlus />
          专题
        </button>
        {ids.length === 2 && (
          <button onClick={() => setPair(ids)}>
            <Columns2 />
            对照
          </button>
        )}
        {ids.length >= 2 && (
          <button onClick={() => act(ids, 'merge')}>
            <Layers />
            合并
          </button>
        )}
        {db.shots.some((s) => ids.includes(s.id) && s.group) && (
          <button onClick={() => act(ids, 'split')}>拆出</button>
        )}
        <button className="dangerText" onClick={() => act(ids, 'trash')}>
          <Trash2 />
          回收站
        </button>
      </>
    )
  return (
    <div
      className="shell"
      onDragOver={(e) => {
        if (!pair && !modal && !viewer && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrag(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault()
          setDrag(false)
          if (!pair && !modal && !viewer) upload([...e.dataTransfer.files])
        }
      }}
    >
      {menu && <div className="shade" onClick={() => setMenu(false)} />}
      <Sidebar
        db={db}
        scope={scope}
        menu={menu}
        groups={groupSizes.size}
        activeCount={active.length}
        navigate={navigate}
        manage={manage}
        show={(kind) => {
          setMenu(false)
          setModal({ kind })
        }}
        inert={!!(viewer || pair)}
      />
      <main className="main" inert={!!(viewer || pair || menu)}>
        <div className="topbar">
          <button aria-label="打开侧栏" className="mobile icon" onClick={() => setMenu(true)}>
            <Menu />
          </button>
          <div className="searchWrap" ref={searchBar}>
            <form
              className={'search ' + (bin ? 'disabled' : '')}
              onSubmit={(e) => {
                e.preventDefault()
                search(text)
              }}
            >
              <Search />
              <input
                enterKeyHint="search"
                ref={input}
                value={text}
                placeholder={
                  bin
                    ? '回收站中的截图不参与检索'
                    : query.file || query.ref
                      ? '正在以图搜图'
                      : window.matchMedia('(max-width: 740px)').matches
                        ? '搜文字、标签或画面'
                        : '搜索截图文字、标签，或描述画面…'
                }
                maxLength={200}
                aria-label="搜索截图"
                disabled={bin}
                onFocus={() => setPop('suggest')}
                onChange={(e) => {
                  setText(e.target.value)
                  setPop(null)
                  if (!e.target.value && searching) {
                    resetList()
                    setQuery({ ...empty, mode: query.mode })
                    setHistory([])
                  }
                }}
              />
              {!bin && (
                <>
                  {text || searching ? (
                    <button
                      className="icon"
                      type="button"
                      aria-label="清空搜索"
                      onClick={() => search('', 'auto')}
                    >
                      <X />
                    </button>
                  ) : (
                    <kbd>⌘ K</kbd>
                  )}
                  <button
                    type="button"
                    className="mode"
                    onClick={() => setPop(pop === 'mode' ? null : 'mode')}
                  >
                    {modes[query.mode]}
                    <ChevronDown />
                  </button>
                  <button
                    className="refButton"
                    type="button"
                    aria-label="上传参考图"
                    title="上传参考图，或在搜索框粘贴图片"
                    onClick={() => reference.current?.click()}
                  >
                    <ScanSearch />
                  </button>
                  <input
                    ref={reference}
                    type="file"
                    accept={accept}
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) byImage(undefined, f)
                      e.target.value = ''
                    }}
                  />
                  {text && (
                    <button className="submitSearch" title="搜索">
                      <ArrowRight />
                    </button>
                  )}
                </>
              )}
            </form>
            {pop === 'suggest' && !text && (
              <div className="suggestions">
                <div className="spread">
                  <small>试试这些线索</small>
                  <button className="icon" onClick={() => setPop(null)}>
                    <X />
                  </button>
                </div>
                {['校园网', '三张表横向排列的关系图', '几条曲线在右端挤在一起', 'ECONNREFUSED'].map((q) => (
                  <button key={q} onClick={() => search(q)}>
                    <Search />
                    {q}
                    <ArrowRight />
                  </button>
                ))}
                <small>在这里粘贴图片可直接以图搜图</small>
              </div>
            )}
            {pop === 'mode' && (
              <div className="suggestions modeOptions">
                {(Object.keys(modes) as Mode[]).map((v, i) => (
                  <button key={v} onClick={() => search(text, v)}>
                    {modes[v]}
                    <small>
                      {
                        [
                          '优先匹配原文，再按描述找图',
                          '只查文字、标签、备注和文件名',
                          '用自然语言描述画面',
                        ][i]
                      }
                    </small>
                    {query.mode === v && <Check />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="primary upload" aria-label="导入截图" onClick={() => upload()}>
            <Plus />
            <span>导入截图</span>
          </button>
        </div>
        <div className="library" ref={scroll}>
          <div className="headline">
            <div className="row">
              {previous && (
                <button className="icon" title="返回上次浏览" onClick={restore}>
                  <ArrowLeft />
                </button>
              )}
              <h1>{query.ref || query.file ? '以图搜图' : searching ? '搜索结果' : labelName}</h1>
              <span className="count">
                {groups && !searching ? sections.size + ' 组' : filtered.length + ' 张'}
              </span>
            </div>
            <div className="controls">
              {!searching && !groups && (
                <button
                  aria-label="切换排序"
                  title={reverse ? '最早优先' : '最新优先'}
                  onClick={() => {
                    resetList()
                    setReverse(!reverse)
                  }}
                >
                  {reverse ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}
                  <span>{reverse ? '最早优先' : '最新优先'}</span>
                </button>
              )}
              <button
                aria-label="筛选"
                className={allFilters.length ? 'on' : ''}
                onClick={() => setModal({ kind: 'filter' })}
              >
                <SlidersHorizontal />
                <span>筛选</span>
              </button>
              <button
                aria-label="多选"
                className={selection ? 'on' : ''}
                onClick={() => setSelection(selection ? null : [])}
              >
                <SquareCheck />
                <span>{selection ? '取消' : '多选'}</span>
              </button>
              <div className="seg views">
                <button
                  aria-label="网格视图"
                  className={compact ? '' : 'active'}
                  onClick={() => setCompact(false)}
                >
                  <LayoutGrid />
                </button>
                <button
                  aria-label="列表视图"
                  className={compact ? 'active' : ''}
                  onClick={() => setCompact(true)}
                >
                  <List />
                </button>
              </div>
            </div>
          </div>
          {(allFilters.length > 0 || searching || processing > 0) && (
            <div className="filters wrap">
              {searching && (
                <button className="chip on" onClick={() => search('', 'auto')}>
                  {query.ref && <img src={media(query.ref)} />}
                  {query.file?.name || query.ref?.name || query.q}
                  <X />
                </button>
              )}
              {searching && (topic || groups) && <span className="chip">在「{labelName}」中</span>}
              {allFilters.map((label, i) => (
                <span className="chip" key={i}>
                  {label}
                </span>
              ))}
              {allFilters.length > 0 && (
                <button
                  className="link"
                  onClick={() => {
                    resetList()
                    setFilter(blank)
                  }}
                >
                  清除筛选
                </button>
              )}
              {pending && (
                <button
                  className="link"
                  onClick={() => {
                    resetList()
                    setResults(pending)
                    setPending(null)
                  }}
                >
                  <RefreshCw />
                  更新检索结果
                </button>
              )}
              {processing > 0 && (
                <small className="row">
                  <LoaderCircle className="spin" />
                  {processing} 张解析中
                </small>
              )}
            </div>
          )}
          {selection && (
            <div className="batchBar">
              <div className="row">
                <strong>已选 {selected.length} 张</strong>
                <button onClick={() => setSelection(visible.map((s) => s.id))}>
                  选中已显示 {visible.length} 张
                </button>
                {filtered.length > visible.length && (
                  <button onClick={() => setSelection(filtered.map((s) => s.id))}>
                    全部结果 {filtered.length} 张
                  </button>
                )}
                {selected.length > 0 && <button onClick={() => setSelection([])}>清空</button>}
              </div>
              <div className="row">
                {selected.length > 0 && simpleActions(selected)}
                <button aria-label="退出多选" onClick={stop}>
                  <X />
                </button>
              </div>
            </div>
          )}
          {loading ? (
            <div className="empty">
              <LoaderCircle className="spin" />
              正在检索…
            </div>
          ) : searchError ? (
            <div className="empty">
              {searchError}
              <button className="outline" onClick={() => setQuery({ ...query })}>
                <RefreshCw />
                重试
              </button>
            </div>
          ) : !visible.length ? (
            <div className="empty">
              <Images />
              <h3>
                {searching || allFilters.length
                  ? '没有找到匹配的截图'
                  : bin
                    ? '回收站是空的'
                    : groups
                      ? '暂时没有相似组'
                      : '这里还没有截图'}
              </h3>
              {searching || allFilters.length ? (
                <button className="outline" onClick={() => navigate(scope)}>
                  清除检索条件
                </button>
              ) : (
                !bin && (
                  <button className="outline" onClick={() => upload()}>
                    <ImageUp />
                    导入截图
                  </button>
                )
              )}
            </div>
          ) : (
            <Grid
              sections={sections}
              searching={searching}
              groups={groups}
              compact={compact}
              selection={selection}
              results={results}
              groupSizes={groupSizes}
              act={act}
              setPair={setPair}
              enter={enter}
              setSelection={setSelection}
            />
          )}
          {visible.length < filtered.length && (
            <button className="more outline" onClick={() => setLimit(limit + pageSize)}>
              显示更多 · 剩余 {filtered.length - visible.length} 张
            </button>
          )}
        </div>
      </main>
      {drag && (
        <div className="dragOverlay">
          <ImageUp />
          松开以导入截图
        </div>
      )}
      {compare?.length === 2 && <Compare a={compare[0]} b={compare[1]} close={() => setPair(null)} />}
      {shown && viewer && (
        <Viewer
          db={db}
          shot={shown}
          origin={viewer.origin}
          matches={results}
          step={(id) => setViewer({ ...viewer, id })}
          back={back}
          exit={exit}
          similar={byImage}
          manage={manage}
          act={act}
          write={write}
          toast={toast}
        />
      )}
      {modal?.kind === 'filter' && (
        <FilterDialog
          db={db}
          value={filter}
          close={close}
          save={(v) => {
            resetList()
            setFilter(v)
            close()
          }}
        />
      )}
      {modal?.kind === 'guide' && (
        <Guide
          close={close}
          go={(q) => {
            navigate('all')
            search(q, 'auto')
            close()
          }}
        />
      )}
      {modal?.kind === 'account' && <Account db={db} close={close} />}
      {modal?.kind === 'import' && (
        <Importer db={db} initial={modal.files} close={close} refresh={refresh} />
      )}
      {modal?.kind === 'editor' && (
        <LabelEditor
          kind={modal.type}
          label={modal.label}
          attach={modal.attach}
          close={close}
          write={write}
          updated={refresh}
        />
      )}
      {modal?.kind === 'batch' && (
        <BatchLabel
          ids={modal.ids}
          kind={modal.type}
          db={db}
          manage={manage}
          close={close}
          apply={(action, label) => apply(modal.ids, action, label)}
        />
      )}
      {modal?.kind === 'confirm' && (
        <Modal title={destructive[modal.action] + ' · ' + modal.ids.length + ' 张'} close={close}>
          <p>{explanations[modal.action]}</p>
          <div className="previewRow">
            {db.shots
              .filter((s) => modal.ids.includes(s.id))
              .map((s) => (
                <img title={title(s)} alt={title(s)} key={s.id} src={media(s)} />
              ))}
          </div>
          <footer>
            <button onClick={close}>取消</button>
            <button
              className={['trash', 'purge'].includes(modal.action) ? 'danger' : 'primary'}
              onClick={() => apply(modal.ids, modal.action)}
            >
              {destructive[modal.action]}
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
