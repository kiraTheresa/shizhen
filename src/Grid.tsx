import { Check, Clock, Columns2, LoaderCircle } from 'lucide-react'
import {
  activeJob,
  dayName,
  media,
  switchIn,
  timeOf,
  title,
  type Act,
  type Match,
  type Shot,
} from './model'
interface Props {
  sections: Map<string, Shot[]>
  searching: boolean
  groups: boolean
  compact: boolean
  selection: string[] | null
  results: Match[]
  groupSizes: Map<string, number>
  act: Act
  setPair: (ids: string[]) => void
  enter: (shot: Shot) => void
  setSelection: (ids: string[]) => void
}
export function Grid({
  sections,
  searching,
  groups,
  compact,
  selection,
  results,
  groupSizes,
  act,
  setPair,
  enter,
  setSelection,
}: Props) {
  const matches = new Map(results.map((m) => [m.id, m]))
  const selected = selection || []
  return [...sections.entries()].map(([key, items], idx) => {
    const [heading, date] = searching
      ? ['', '']
      : groups
        ? ['相似组 ' + (idx + 1), items[0].manual_group ? '手动归组' : '画面相似']
        : dayName(key)
    return (
      <section className="section" key={key}>
        {heading && (
          <div className="sectionTitle">
            <h3>{heading}</h3>
            <small>{date}</small>
            {groups && items.length === 2 && (
              <button className="link" onClick={() => setPair(items.map((s) => s.id))}>
                <Columns2 />
                对照
              </button>
            )}
            {groups && (
              <button
                className="link"
                onClick={() =>
                  act(
                    items.map((s) => s.id),
                    'split',
                  )
                }
              >
                {items.length === groupSizes.get(key) ? '拆分整组' : '拆出所示截图'}
              </button>
            )}
          </div>
        )}
        <div className={compact ? 'list' : 'grid'}>
          {items.map((s) => {
            const match = searching && matches.get(s.id)
            const checked = selected.includes(s.id)
            return (
              <article key={s.id} className={'card ' + (checked ? 'picked' : '')}>
                <button className="shot" aria-label={title(s)} onClick={() => enter(s)}>
                  <div className="thumb">
                    <img
                      loading="lazy"
                      alt={title(s)}
                      src={media(s)}
                      style={{
                        objectFit: s.width / s.height < 1.2 || s.width / s.height > 2 ? 'contain' : 'cover',
                      }}
                    />
                    {s.ocr === 'failed' || s.clip === 'failed' ? (
                      <small className="badge">解析失败</small>
                    ) : activeJob(s) ? (
                      <small className="badge">
                        <LoaderCircle className="spin" />
                        解析中
                      </small>
                    ) : null}
                  </div>
                  <div className="meta">
                    <strong title={title(s)}>{title(s)}</strong>
                    {compact && <span>{s.category || s.suggestion || '未分类'}</span>}
                    <small title={(s.captured ? '截取' : '导入') + '时间 ' + timeOf(s).replace('T', ' ')}>
                      {s.captured ? (
                        ''
                      ) : (
                        <>
                          <Clock />
                          导入{' '}
                        </>
                      )}
                      {compact
                        ? timeOf(s).slice(0, 10) + ' ' + timeOf(s).slice(11, 16)
                        : searching || groups
                          ? timeOf(s).slice(5, 10)
                          : timeOf(s).slice(11, 16)}
                    </small>
                  </div>
                  {match && <span className="reason">{match.why}</span>}
                </button>
                <button
                  className={'pick ' + (selection ? 'visible' : '')}
                  aria-label={(checked ? '取消选择' : '选择') + title(s)}
                  onClick={() => setSelection(switchIn(selected, s.id))}
                >
                  {checked && <Check />}
                </button>
              </article>
            )
          })}
        </div>
      </section>
    )
  })
}
