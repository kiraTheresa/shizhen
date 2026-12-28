import { useState, useEffect, useRef, useLayoutEffect, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Files,
  FolderPlus,
  Image as Pic,
  Maximize,
  Minus,
  Plus,
  RefreshCw,
  ScanSearch,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  kindName,
  media,
  statuses,
  timeOf,
  title,
  type Act,
  type Library,
  type Manage,
  type Match,
  type Shot,
  type Write,
} from './model'

type Props = {
  db: Library
  shot: Shot
  origin: string
  matches: Match[]
  step: (id: string) => void
  back: () => void
  exit: () => void
  similar: (s: Shot) => void
  manage: Manage
  act: Act
  write: Write
  toast: (m: string) => void
}
function distance(a: Shot, b: Shot) {
  const sec = (+new Date(timeOf(b)) - +new Date(timeOf(a))) / 1000
  const n = Math.abs(sec)
  if (!sec) return a.id === b.id ? '起点' : '同一秒'
  return (
    (n >= 86400
      ? Math.floor(n / 86400) + ' 天'
      : n >= 3600
        ? Math.floor(n / 3600) + ' 小时'
        : n >= 60
          ? Math.floor(n / 60) + ' 分钟'
          : n + ' 秒') + (sec > 0 ? '后' : '前')
  )
}
async function png(s: Shot) {
  const res = await fetch(media(s, 'original'))
  if (!res.ok) throw Error()
  const blob = await res.blob()
  if (blob.type === 'image/png') return blob
  const img = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  canvas.getContext('2d')!.drawImage(img, 0, 0)
  img.close()
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/png'),
  )
}

function Stage({
  s,
  marked,
  focus,
  select,
}: {
  s: Shot
  marked: number[]
  focus: number | null
  select: (v: number | null) => void
}) {
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(1)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<number[] | null>(null)
  const scale = fit * zoom
  useLayoutEffect(() => {
    const el = area.current!
    const observer = new ResizeObserver(() =>
      setFit(Math.min((el.clientWidth - 36) / s.width, (el.clientHeight - 30) / s.height, 1)),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [s])
  useLayoutEffect(() => {
    const el = area.current!
    const box = focus !== null ? s.lines[focus]?.box : undefined
    el.scrollLeft = (box ? box[0] + box[2] / 2 : 0.5) * s.width * scale - el.clientWidth / 2
    el.scrollTop = (box ? box[1] + box[3] / 2 : 0.5) * s.height * scale - el.clientHeight / 2
  }, [scale, focus, s])
  return (
    <div className="canvas">
      <div
        ref={area}
        className={'pan ' + (zoom > 1 ? 'grab' : '')}
        onPointerDown={(e) => {
          if (zoom <= 1 || e.pointerType === 'touch' || (e.target as HTMLElement).tagName === 'BUTTON')
            return
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          drag.current = [e.clientX + el.scrollLeft, e.clientY + el.scrollTop]
        }}
        onPointerMove={(e) => {
          if (drag.current) {
            e.currentTarget.scrollLeft = drag.current[0] - e.clientX
            e.currentTarget.scrollTop = drag.current[1] - e.clientY
          }
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <div
          className="paper"
          style={{ width: s.width * scale, height: s.height * scale }}
          onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2)}
        >
          <img draggable={false} src={media(s, 'original')} alt={s.name} />
          {s.lines.map(({ box, text }, i) => (
            <button
              tabIndex={-1}
              key={i}
              aria-label={'定位 ' + text}
              title={text}
              onClick={() => select(focus === i ? null : i)}
              className={'box ' + (focus === i ? 'focused' : marked.includes(i) ? 'marked' : '')}
              style={{
                left: box[0] * 100 + '%',
                top: box[1] * 100 + '%',
                width: box[2] * 100 + '%',
                height: box[3] * 100 + '%',
              }}
            />
          ))}
        </div>
      </div>
      <div className="zoom">
        <button aria-label="缩小" disabled={zoom <= 1} onClick={() => setZoom(Math.max(zoom / 1.4, 1))}>
          <Minus />
        </button>
        <button title="原始尺寸" onClick={() => setZoom(1 / fit)}>
          {Math.round(scale * 100)}%
        </button>
        <button
          aria-label="放大"
          disabled={zoom >= Math.max(6, 1 / fit)}
          onClick={() => setZoom(zoom * 1.4)}
        >
          <Plus />
        </button>
        <button aria-label="适应窗口" onClick={() => setZoom(1)}>
          <Maximize />
        </button>
      </div>
    </div>
  )
}

function Organize({
  s,
  db,
  write,
  act,
  manage,
}: {
  s: Shot
  db: Library
  write: Write
  act: Act
  manage: Manage
}) {
  const [note, setNote] = useState(s.note)
  const lastSaved = useRef(s.note)
  useEffect(() => {
    if (note === lastSaved.current) setNote(s.note)
    lastSaved.current = s.note
  }, [s.note])
  const [date, setDate] = useState(s.captured || '')
  useEffect(() => {
    setDate(s.captured || '')
  }, [s.captured])
  const edit = (v: object) => write('edit', { id: s.id, ...v }, '已保存')
  return (
    <div className="organize">
      {(['topics', 'tags'] as const).map((kind) => (
        <div key={kind}>
          <div className="field spread">
            {kindName[kind]}
            <button className="link" onClick={() => manage(kind, undefined, [s.id])}>
              <Plus />
              新建
            </button>
          </div>
          <div className="wrap">
            {db.labels
              .filter((l) => l.kind === kind)
              .map((l) => {
                const checked = s[kind].includes(l.id)
                return (
                  <button
                    key={l.id}
                    aria-pressed={checked}
                    className={'chip ' + (checked ? 'on' : '')}
                    onClick={() => act([s.id], checked ? 'detach' : 'attach', l.id)}
                  >
                    {checked && <Check />}
                    {l.name}
                  </button>
                )
              })}
          </div>
        </div>
      ))}
      <label className="field">
        分类
        <select value={s.category || ''} onChange={(e) => edit({ category: e.target.value || null })}>
          <option value="">自动 · {s.suggestion || '等待解析'}</option>
          {db.categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <div className="field spread">
        备注
        {note !== s.note && (
          <button className="link" onClick={() => edit({ note })}>
            保存备注
          </button>
        )}
      </div>
      <textarea
        aria-label="备注"
        rows={3}
        maxLength={3000}
        placeholder="记下为什么留着这张图…"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="field spread">
        截取时间 <small>{s.source || '未知'}</small>
        {date !== (s.captured || '') && (
          <button className="link" onClick={() => edit({ captured: date || null })}>
            保存时间
          </button>
        )}
      </div>
      <input
        aria-label="截取时间"
        type="datetime-local"
        step={1}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <div className="field">解析状态</div>
      {(['ocr', 'clip'] as const).map((k) => (
        <div className="spread jobState" key={k}>
          <span>
            {k === 'ocr' ? '文字识别' : '画面编码'} · {statuses[s[k]]}
          </span>
          <button
            className="link"
            disabled={['running', 'queued'].includes(s[k])}
            onClick={() => act([s.id], k)}
          >
            <RefreshCw />
            {s[k] === 'failed' ? '重试' : '重算'}
          </button>
        </div>
      ))}
      {s.group && (
        <button className="outline" onClick={() => act([s.id], 'split')}>
          从相似组拆出
        </button>
      )}
      <button className="dangerText" onClick={() => act([s.id], 'trash')}>
        <Trash2 />
        移入回收站
      </button>
    </div>
  )
}

function Tool({
  icon,
  text,
  onClick,
  disabled = false,
}: {
  icon: ReactNode
  text: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button title={text} aria-label={text} onClick={onClick} disabled={disabled}>
      {icon}
      <span>{text}</span>
    </button>
  )
}

export function Viewer(props: Props) {
  const { db, shot: s, origin, matches, step, back, exit, similar, manage, act, write, toast } = props
  const [tab, setTab] = useState('text')
  const [focus, setFocus] = useState<number | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const [selection, setSelection] = useState('')
  const marked = matches.find((m) => m.id === s.id)?.lines || []
  const timeline = db.shots.filter((item) => item.captured && !item.trash).reverse()
  const pos = timeline.findIndex((v) => v.id === s.id)
  const first = db.shots.find((item) => item.id === origin && !item.trash)
  const side = useRef<HTMLDivElement>(null)
  const current = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const nearby = timeline.slice(Math.max(0, pos - 3), pos + 4)
  const jump = (dir: number) => {
    if (pos >= 0 && timeline[pos + dir]) step(timeline[pos + dir].id)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName)
      )
        return
      if (e.key === 'Escape') back()
      if (e.key === 'ArrowLeft') jump(-1)
      if (e.key === 'ArrowRight') jump(1)
      if (e.key === 'Tab') {
        const list = Array.from(
          panel.current!.querySelectorAll<HTMLElement>(
            'button:not(:disabled,[tabindex="-1"]),input,select,textarea,a[href]',
          ),
        ).filter((el) => el.offsetWidth > 0)
        if (e.shiftKey && document.activeElement === list[0]) {
          list.at(-1)?.focus()
          e.preventDefault()
        }
        if (!e.shiftKey && document.activeElement === list.at(-1)) {
          list[0]?.focus()
          e.preventDefault()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useLayoutEffect(() => {
    panel.current?.focus({ preventScroll: true })
    setFocus(null)
    setTab('text')
    setSelection('')
    setCopied(null)
    current.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
    if (side.current) side.current.scrollTop = 0
  }, [s.id])
  useEffect(() => {
    if (tab === 'edit' && side.current) side.current.scrollTop = 0
    const index = focus ?? marked[0]
    if (index !== undefined && tab === 'text')
      side.current?.querySelector('[data-index="' + index + '"]')?.scrollIntoView({ block: 'nearest' })
  }, [focus, s.id, tab, marked[0]])
  const copy = async (text: string, i = -1) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(i)
      setTimeout(() => setCopied(null), 1600)
      toast('已复制文字')
    } catch {
      toast('浏览器未允许复制，请选择文字后手动复制')
    }
  }
  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(s) })])
      toast('已复制原图')
    } catch {
      toast('当前浏览器无法复制图片，可使用下载原图')
    }
  }
  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="截图详情" ref={panel} tabIndex={-1}>
      <header className="viewerHeader">
        <button className="back" onClick={back}>
          <ArrowLeft />
          {first && first.id !== s.id ? '回到起点' : '返回'}
        </button>
        <div className="viewerTitle">
          <b>{title(s)}</b>
          <small>
            {timeOf(s).replace('T', ' ')} {s.captured ? '截取' : '导入'}　{s.width} × {s.height}
          </small>
        </div>
        <div className="tools">
          {!s.trash ? (
            <>
              <Tool
                icon={<ScanSearch />}
                text="以图搜图"
                disabled={s.clip !== 'ready'}
                onClick={() => similar(s)}
              />
              <Tool
                icon={<FolderPlus />}
                text="加入专题"
                onClick={() => {
                  setTab('edit')
                  side.current?.scrollTo(0, 0)
                }}
              />
              <Tool icon={<Pic />} text="复制原图" onClick={copyImage} />
              <a download href={media(s, 'download')} aria-label="下载原图" title="下载原图">
                <Download />
              </a>
            </>
          ) : (
            <>
              <Tool icon={<Undo2 />} text="恢复" onClick={() => act([s.id], 'restore')} />
              <Tool icon={<Trash2 />} text="彻底删除" onClick={() => act([s.id], 'purge')} />
            </>
          )}
          <button className="icon" aria-label="关闭详情" onClick={exit}>
            <X />
          </button>
        </div>
      </header>
      <div className="viewerContent">
        <section className="viewerMain">
          <Stage
            key={s.id}
            s={s}
            marked={marked}
            focus={focus}
            select={(i) => {
              setFocus(i)
              setTab('text')
            }}
          />
          {!s.trash && (
            <div className="timeline">
              <div className="spread">
                <b>
                  <Clock3 />
                  截取时间轴
                </b>
                <small>{pos === -1 ? '截取时间未知，可在整理中补充' : '仅含已入库截图'}</small>
                {pos >= 0 && (
                  <div className="row">
                    <button disabled={!pos} onClick={() => jump(-1)}>
                      <ChevronLeft />
                      上一张
                    </button>
                    <button disabled={pos === timeline.length - 1} onClick={() => jump(1)}>
                      下一张
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </div>
              {pos >= 0 && (
                <div className="film">
                  {nearby.map((item) => (
                    <button
                      ref={item.id === s.id ? current : undefined}
                      key={item.id}
                      title={title(item) + ' · ' + timeOf(item).replace('T', ' ')}
                      className={item.id === s.id ? 'present' : ''}
                      onClick={() => step(item.id)}
                    >
                      <img alt={title(item)} src={media(item)} />
                      <small>{first?.captured ? distance(first, item) : timeOf(item).slice(11)}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
        <aside className="sidePanel">
          <div className="tabs">
            <button className={tab === 'text' ? 'chosen' : ''} onClick={() => setTab('text')}>
              识别文字 <small>{s.lines.length}</small>
            </button>
            {!s.trash && (
              <button className={tab === 'edit' ? 'chosen' : ''} onClick={() => setTab('edit')}>
                整理
              </button>
            )}
          </div>
          <div className="scrollPanel" ref={side}>
            {tab === 'text' ? (
              <>
                {s.lines.length > 0 && (
                  <div className="textHead spread">
                    <small>{marked.length ? marked.length + ' 处命中' : '点击文字定位原图'}</small>
                    <button
                      className="link"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => copy(selection || s.lines.map((l) => l.text).join('\n'))}
                    >
                      <Files />
                      {selection ? '复制选中' : '复制全部'}
                    </button>
                  </div>
                )}
                {s.ocr !== 'ready' && (
                  <p>
                    文字识别{statuses[s.ocr]}
                    {s.ocr === 'failed' && !s.trash && (
                      <button className="link" onClick={() => act([s.id], 'ocr')}>
                        重试
                      </button>
                    )}
                  </p>
                )}
                {!s.lines.length && s.ocr === 'ready' && <p>没有识别到文字，可放大原图查看。</p>}
                {matches.find((m) => m.id === s.id)?.why.includes('近似') && (
                  <p className="warning">近似匹配，请核对原图中的 O 和 0。</p>
                )}
                <div
                  className="lines"
                  onMouseUp={() => setSelection(window.getSelection()?.toString() || '')}
                  onTouchEnd={() => setSelection(window.getSelection()?.toString() || '')}
                >
                  {s.lines.map((l, i) => (
                    <div
                      key={i}
                      data-index={i}
                      className={focus === i ? 'focus' : marked.includes(i) ? 'hit' : ''}
                    >
                      <span
                        onClick={() => {
                          if (!window.getSelection()?.toString()) setFocus(i)
                        }}
                      >
                        {l.text}
                      </span>
                      <button
                        className="icon"
                        aria-label={'复制 ' + l.text}
                        onClick={() => copy(l.text, i)}
                      >
                        {copied === i ? <Check /> : <Copy />}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
            {!s.trash && (
              <div hidden={tab !== 'edit'}>
                <Organize key={s.id} s={s} db={db} write={write} act={act} manage={manage} />
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
