import { useRef, useEffect, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  CloudUpload,
  FileImage,
  ImagePlus,
  LoaderCircle,
  LogOut,
  Plus,
  RefreshCw,
  ScanSearch,
  Trash2,
  X,
} from 'lucide-react'
import {
  accept,
  api,
  blank,
  formFile,
  kindName,
  media,
  switchIn,
  type Filter,
  type Kind,
  type Label,
  type Library,
  type Manage,
  type Write,
} from './model'

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function FilterDialog({
  db,
  value,
  save,
  close,
}: {
  db: Library
  value: Filter
  save: (v: Filter) => void
  close: () => void
}) {
  const [f, set] = useState(value)
  return (
    <Modal title="组合筛选" close={close}>
      <div className="field">
        截取日期 <small>仅限有截取时间的截图</small>
      </div>
      <div className="row">
        <input
          type="date"
          aria-label="起始日期"
          value={f.from}
          onChange={(e) => set({ ...f, from: e.target.value })}
        />{' '}
        至{' '}
        <input
          type="date"
          aria-label="结束日期"
          value={f.to}
          onChange={(e) => set({ ...f, to: e.target.value })}
        />
      </div>
      <div className="field">分类</div>
      <div className="wrap">
        {['', ...db.categories].map((c) => (
          <button
            key={c}
            className={'chip ' + (f.category === c ? 'on' : '')}
            onClick={() => set({ ...f, category: c })}
          >
            {c || '全部'}
          </button>
        ))}
      </div>
      <div className="field spread">
        标签{' '}
        <button className="link" onClick={() => set({ ...f, any: !f.any })}>
          {f.any ? '满足任一' : '全部满足'} ⇄
        </button>
      </div>
      <div className="wrap">
        {db.labels
          .filter((l) => l.kind === 'tags')
          .map((l) => (
            <button
              key={l.id}
              className={'chip ' + (f.tags.includes(l.id) ? 'on' : '')}
              onClick={() => set({ ...f, tags: switchIn(f.tags, l.id) })}
            >
              # {l.name}
            </button>
          ))}
      </div>
      <footer>
        <button onClick={() => set(blank)}>重置</button>
        <button className="primary" disabled={!!(f.from && f.to && f.from > f.to)} onClick={() => save(f)}>
          应用筛选
        </button>
      </footer>
    </Modal>
  )
}

export function Account({ db, close }: { db: Library; close: () => void }) {
  const [signup, setSignup] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [keep, setKeep] = useState(true)
  async function submit(form?: HTMLFormElement) {
    setBusy(true)
    try {
      await api(
        form ? 'login' : 'logout',
        form ? { ...Object.fromEntries(new FormData(form)), signup, keep } : {},
      )
      location.reload()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title={db.profile.name ? '我的账号' : signup ? '创建个人图库' : '登录个人图库'} close={close}>
      {db.profile.name ? (
        <>
          <h3>{db.profile.name}</h3>
          <p>在另一台设备访问同一服务，登录这个账号即可查看图库。</p>
          <footer>
            <button className="outline" disabled={busy} onClick={() => submit()}>
              <LogOut />
              退出登录
            </button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit(e.currentTarget)
          }}
        >
          <p>
            {signup
              ? '使用个人账号，在同一服务的不同设备上查找和整理截图。'
              : '登录后切换到个人图库，退出后回到本浏览器的演示图库。演示会话保留 30 天，清除 Cookie 后无法找回。'}
          </p>
          <label className="field">
            账号
            <input required name="name" maxLength={32} autoComplete="username" placeholder="输入账号" />
          </label>
          <label className="field">
            密码
            <input
              type="password"
              required
              name="password"
              minLength={8}
              maxLength={128}
              autoComplete={signup ? 'new-password' : 'current-password'}
              placeholder="至少 8 个字符"
            />
          </label>
          {signup && (
            <label className="row check">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              保留当前演示图库和已导入的截图
            </label>
          )}
          <footer>
            <button
              type="button"
              className="link"
              onClick={() => {
                setSignup(!signup)
                setError('')
              }}
            >
              {signup ? '已有账号，登录' : '创建账号'}
            </button>
            <button className="primary" disabled={busy}>
              {signup ? '创建并登录' : '登录'}
            </button>
          </footer>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </Modal>
  )
}

export function LabelEditor({
  kind,
  label,
  attach,
  close,
  write,
  updated,
}: {
  kind: Kind
  label?: Label
  attach?: string[]
  close: () => void
  write: Write
  updated: () => Promise<void>
}) {
  const [remove, setRemove] = useState(false)
  const [name, setName] = useState(label?.name || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const noun = kindName[kind]
  async function save() {
    setBusy(true)
    try {
      const result = await api<{ id: string }>('label', { name, kind, id: label?.id, delete: remove })
      if (attach?.length)
        await write('batch', { action: 'attach', ids: attach, label: result.id }, '已加入' + noun)
      else await updated()
      close()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title={(remove ? '删除' : label ? '编辑' : '新建') + noun} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {remove ? (
          <p>删除「{label?.name}」后将移除所有关联，原图仍会保留。</p>
        ) : (
          <input
            autoFocus
            placeholder={noun + '名称'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            required
          />
        )}
        {error && <p className="error">{error}</p>}
        <footer>
          {label && !remove ? (
            <button type="button" className="dangerText" onClick={() => setRemove(true)}>
              <Trash2 />
              删除
            </button>
          ) : (
            <button type="button" onClick={close}>
              取消
            </button>
          )}
          <button disabled={busy || !name.trim()} className={remove ? 'danger' : 'primary'}>
            {remove ? '确认删除' : label ? '保存' : attach ? '创建并加入' : '创建'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export function BatchLabel({
  ids,
  kind,
  db,
  manage,
  close,
  apply,
}: {
  ids: string[]
  kind: Kind
  db: Library
  manage: Manage
  close: () => void
  apply: (a: string, id: string) => void
}) {
  const [remove, setRemove] = useState(false)
  const noun = kindName[kind]
  return (
    <Modal title={'管理' + noun + ' · ' + ids.length + ' 张'} close={close}>
      <div className="seg">
        {[false, true].map((b) => (
          <button key={String(b)} className={remove === b ? 'active' : ''} onClick={() => setRemove(b)}>
            {b ? '移出' : '添加'}
          </button>
        ))}
      </div>
      <div className="choices">
        {db.labels
          .filter((l) => l.kind === kind)
          .map((l) => {
            const n = db.shots.filter((s) => ids.includes(s.id) && s[kind].includes(l.id)).length
            return (
              <button
                key={l.id}
                disabled={remove ? !n : n === ids.length}
                onClick={() => apply(remove ? 'detach' : 'attach', l.id)}
              >
                {l.name}
                <small>
                  {n} / {ids.length} 已加入
                </small>
                <ChevronRight />
              </button>
            )
          })}
      </div>
      {!remove && (
        <button className="link" onClick={() => manage(kind, undefined, ids)}>
          <Plus />
          新建{noun}
        </button>
      )}
    </Modal>
  )
}

type Job = { file: File; state: string; error?: string; id?: string }
export function Importer({
  db,
  refresh,
  close,
  initial,
}: {
  db: Library
  refresh: () => Promise<void>
  close: () => void
  initial: File[]
}) {
  const input = useRef<HTMLInputElement>(null)
  const [jobs, set] = useState<Job[]>(initial.map((file) => ({ file, state: '待导入' })))
  const [busy, setBusy] = useState(false)
  async function start() {
    setBusy(true)
    const next = jobs.slice()
    for (const job of next) {
      if (job.id) continue
      job.state = '上传中'
      job.error = undefined
      set(next.slice())
      try {
        const res = await api<{ id: string }>('upload', formFile(job.file))
        job.id = res.id
        job.state = '已入库'
      } catch (e) {
        job.error = (e as Error).message
        job.state = '失败'
      }
      set(next.slice())
      if (job.id) await refresh()
    }
    setBusy(false)
  }
  const add = (files: FileList | null) => {
    if (!busy && files) set([...jobs, ...Array.from(files, (file) => ({ file, state: '待导入' }))])
  }
  const remaining = jobs.filter((j) => !j.id).length
  return (
    <Modal
      title="导入截图"
      close={() => {
        if (!busy) close()
      }}
    >
      <button
        className="drop"
        disabled={busy}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          add(e.dataTransfer.files)
        }}
        onClick={() => input.current?.click()}
      >
        <CloudUpload size={32} />
        <strong>选择截图，或拖到这里</strong>
        <small>支持 PNG、JPEG、WebP，单张不超过 20 MB</small>
      </button>
      <input
        hidden
        type="file"
        multiple
        ref={input}
        accept={accept}
        onChange={(e) => {
          add(e.target.files)
          e.target.value = ''
        }}
      />
      <p>
        {db.profile.name
          ? '将保存到「' + db.profile.name + '」的个人图库。'
          : '当前为临时演示图库，建议先注册账号再导入个人截图。'}
        原图入库后，文字与画面会在本机分别解析。
      </p>
      <div className="jobs">
        {jobs.map((j, i) => {
          const s = db.shots.find((s) => s.id === j.id)
          return (
            <div key={i} className="row">
              {s ? <img src={media(s)} /> : j.error ? <AlertCircle /> : <FileImage />}
              <div>
                <strong>{j.file.name}</strong>
                <small className={j.error ? 'error' : ''}>
                  {j.error || j.state + (s && !s.captured ? ' · 无截取时间' : '')}
                </small>
              </div>
              {!busy && !j.id ? (
                <button className="icon" aria-label="移除" onClick={() => set(jobs.filter((k) => k !== j))}>
                  <X />
                </button>
              ) : j.id ? (
                <Check />
              ) : (
                <LoaderCircle className="spin" />
              )}
            </div>
          )
        })}
      </div>
      <footer>
        <small>
          {jobs.length - remaining} / {jobs.length} 已入库
        </small>
        {remaining || !jobs.length ? (
          <button className="primary" disabled={busy || !remaining} onClick={start}>
            {busy ? (
              <LoaderCircle className="spin" />
            ) : jobs.some((j) => j.error) ? (
              <RefreshCw />
            ) : (
              <ImagePlus />
            )}
            {busy ? '导入中' : jobs.some((j) => j.error) ? '重试未导入项' : '开始导入'}
          </button>
        ) : (
          <button className="primary" onClick={close}>
            完成
          </button>
        )}
      </footer>
    </Modal>
  )
}

export function Guide({ close, go }: { close: () => void; go: (text: string) => void }) {
  return (
    <Modal title="试试拾帧" close={close}>
      <p>从示例截图开始。点击下方线索，直接查看检索结果。</p>
      <div className="guide">
        {[
          ['校园网', '打开指南，点时间轴上的下一张，复制服务器地址。'],
          ['三张表横向排列的关系图', '核对「馆藏副本」，将修订版加入数据库课程设计。'],
          ['借阅系统关系图 · 初稿', '打开初稿，点「以图搜图」找回其他版本。'],
          ['ECONNREFUSED', '核对命中位置，留意字母 O 和数字 0。'],
        ].map(([q, text]) => (
          <button key={q} onClick={() => go(q)}>
            <ScanSearch />
            <span>
              <strong>{q}</strong>
              <small>{text}</small>
            </span>
            <ArrowRight />
          </button>
        ))}
      </div>
      <div className="credits">
        Demo 作者　<b>6.3 Astra</b>
        <br />
        「Sleeping is all you need」理论实践　<b>项目发起人</b>
      </div>
    </Modal>
  )
}
