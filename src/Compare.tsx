import { useRef, useState } from 'react'
import { Maximize, Minus, Plus, X } from 'lucide-react'
import { media, timeOf, title, type Shot } from './model'

// Each viewport samples the same relative point, even when the resolutions differ.
export function Compare({ a, b, close }: { a: Shot; b: Shot; close: () => void }) {
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState([0, 0])
  const drag = useRef<number[] | null>(null)
  const bound = (n: number) => Math.max(-(zoom - 1) / 2, Math.min((zoom - 1) / 2, n))
  function change(next: number) {
    setZoom(next)
    setOffset(offset.map((v) => Math.sign(v) * Math.min((next - 1) / 2, Math.abs((v * next) / zoom))))
  }
  return (
    <div className="comparison" role="dialog" aria-modal="true" aria-label="版本对照">
      <header className="viewerHeader">
        <b>版本对照</b>
        <small>同步缩放 · 放大后可拖动</small>
        <div className="tools">
          <button aria-label="缩小对照" disabled={zoom <= 1} onClick={() => change(zoom - 0.5)}>
            <Minus />
          </button>
          <button onClick={() => change(1)} title="重置缩放">
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="放大对照" disabled={zoom >= 5} onClick={() => change(zoom + 0.5)}>
            <Plus />
          </button>
          <button aria-label="适应两图" onClick={() => change(1)}>
            <Maximize />
          </button>
          <button autoFocus className="icon" aria-label="结束对照" onClick={close}>
            <X />
          </button>
        </div>
      </header>
      <div className="pair">
        {[a, b].map((s) => (
          <section key={s.id}>
            <div className="compareCaption">
              <b>{title(s)}</b>
              <small>
                {timeOf(s).replace('T', ' ')} {s.captured ? '截取' : '导入'}
              </small>
            </div>
            <div className="compareArea">
              <div
                className="compareImage"
                style={{
                  aspectRatio: s.width / s.height,
                  width: 'min(100cqw, ' + (100 * s.width) / s.height + 'cqh)',
                  cursor: zoom > 1 ? 'grab' : 'zoom-in',
                }}
                onPointerDown={(e) => {
                  const el = e.currentTarget
                  el.setPointerCapture(e.pointerId)
                  drag.current = [e.clientX, e.clientY, ...offset]
                }}
                onPointerMove={(e) => {
                  if (!drag.current || zoom <= 1) return
                  const [x, y, dx, dy] = drag.current
                  const el = e.currentTarget
                  setOffset([
                    bound(dx + (e.clientX - x) / el.clientWidth),
                    bound(dy + (e.clientY - y) / el.clientHeight),
                  ])
                }}
                onLostPointerCapture={() => (drag.current = null)}
                onDoubleClick={() => change(zoom === 1 ? 2 : 1)}
              >
                <img
                  alt={title(s)}
                  draggable={false}
                  src={media(s, 'original')}
                  style={{
                    transform:
                      'translate(' + offset[0] * 100 + '%,' + offset[1] * 100 + '%) scale(' + zoom + ')',
                  }}
                />
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
