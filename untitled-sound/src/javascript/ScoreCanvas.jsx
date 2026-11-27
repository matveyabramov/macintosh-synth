import { useEffect, useLayoutEffect, useRef } from 'react'
import p5 from 'p5'
import { NOTE_ROWS, ROWS, STEPS, STEPS_PER_BAR } from './score.js'

const CELL = 30
const WIDTH = STEPS * CELL
const HEIGHT = ROWS * CELL

function paintGrid(g, activeDrum, pixel) {
  g.fillStyle = '#f0f0f0'
  g.fillRect(0, NOTE_ROWS * CELL, WIDTH, (ROWS - NOTE_ROWS) * CELL)
  if (activeDrum !== null) {
    g.fillStyle = '#d8d8d8'
    g.fillRect(0, (NOTE_ROWS + activeDrum) * CELL, WIDTH, CELL)
  }

  const offset = pixel % 2 / 2
  for (let x = 0; x <= STEPS; x += 1) {
    const bar = x % STEPS_PER_BAR === 0
    g.strokeStyle = bar ? '#aaa' : '#ddd'
    g.lineWidth = bar ? 2 * pixel : pixel
    g.beginPath()
    g.moveTo(x * CELL + offset, 0)
    g.lineTo(x * CELL + offset, HEIGHT)
    g.stroke()
  }

  for (let y = 0; y <= ROWS; y += 1) {
    g.strokeStyle = y === NOTE_ROWS ? '#111' : '#ddd'
    g.lineWidth = y === NOTE_ROWS ? 2 * pixel : pixel
    g.beginPath()
    g.moveTo(0, y * CELL + offset)
    g.lineTo(WIDTH, y * CELL + offset)
    g.stroke()
  }

  if (activeDrum !== null) {
    g.strokeStyle = '#555'
    g.lineWidth = pixel
    g.strokeRect(pixel / 2, (NOTE_ROWS + activeDrum) * CELL + pixel / 2, WIDTH - pixel, CELL - pixel)
  }
}

function paintScore(g, score) {
  for (let step = 0; step < STEPS; step += 1) {
    const x = step * CELL
    const brush = score.brush[step]
    const pencil = score.pencil[step]

    g.fillStyle = '#111'
    if (brush >= 0) {
      for (let row = 0; row < 5; row += 1) {
        for (let column = row % 2; column < 5; column += 2) {
          g.fillRect(x + column * 6, brush * CELL + row * 6, 6, 6)
        }
      }
    }
    if (pencil >= 0) g.fillRect(x, pencil * CELL, pencil === brush ? CELL / 2 : CELL, CELL)

    g.fillStyle = '#555'
    for (const [index, lane] of score.stamp.entries()) {
      if (lane[step]) g.fillRect(x + 3, (NOTE_ROWS + index) * CELL + 3, CELL - 6, CELL - 6)
    }
  }
}

function paintCursor(g, step, pixel) {
  if (step < 0) return
  const x = step * CELL
  g.fillStyle = 'rgba(0, 0, 0, .07)'
  g.fillRect(x, 0, CELL, HEIGHT)
  g.fillStyle = '#888'
  g.fillRect(x, 0, Math.max(3, pixel), HEIGHT)
  g.fillStyle = '#111'
  g.beginPath()
  g.moveTo(x, 0)
  g.lineTo(x + 16, 0)
  g.lineTo(x + 3, 12)
  g.fill()
}

function paintPreview(g, column, drum) {
  g.save()
  g.strokeStyle = '#111'
  g.lineWidth = 2
  g.setLineDash([4, 3])
  g.strokeRect(column * CELL + 2, (NOTE_ROWS + drum) * CELL + 2, CELL - 4, CELL - 4)
  g.restore()
}

function pointAt(canvas, event) {
  const bounds = canvas.getBoundingClientRect()
  const x = (event.clientX - bounds.left) / bounds.width
  const y = (event.clientY - bounds.top) / bounds.height
  return {
    point: [
      Math.min(STEPS - 1, Math.max(0, Math.floor(x * STEPS))),
      Math.min(ROWS - 1, Math.max(0, Math.floor(y * ROWS)))
    ],
    inside: x >= 0 && x < 1 && y >= 0 && y < 1
  }
}

function sameCell(a, b) {
  return a?.[0] === b?.[0] && a?.[1] === b?.[1]
}

export function ScoreCanvas(props) {
  const { score, tool, drum, step, history, onHover } = props
  const mount = useRef(null)
  const canvas = useRef(null)
  const sketch = useRef(null)
  const model = useRef(props)
  const hover = useRef(null)
  const drag = useRef(null)

  useLayoutEffect(() => {
    model.current = { score, tool, drum, step }
    sketch.current?.redraw()
  }, [score, tool, drum, step])

  useEffect(() => {
    let observer
    let pixel = 1
    const instance = new p5((p) => {
      p.setup = () => {
        p.pixelDensity(1)
        const { elt } = p.createCanvas(WIDTH, HEIGHT)
        elt.style.removeProperty('width')
        elt.style.removeProperty('height')
        elt.tabIndex = 0
        elt.setAttribute('aria-label', 'Score, 32 steps, 14 note rows, and 2 drum rows')
        canvas.current = elt
        p.noLoop()
        sketch.current = p

        observer = new ResizeObserver(([entry]) => {
          // A full display pixel keeps each division visible during nearest-neighbor downscaling.
          pixel = Math.max(1, Math.ceil(WIDTH / Math.max(1, entry.contentRect.width)))
          p.redraw()
        })
        observer.observe(elt)
      }

      p.draw = () => {
        const { score, tool, drum, step } = model.current
        const selectedDrum = tool === 'stamp' ? drum : null
        const g = p.drawingContext
        p.background('#fff')
        paintGrid(g, selectedDrum, pixel)
        paintScore(g, score)
        paintCursor(g, step, pixel)
        if (selectedDrum !== null && hover.current) paintPreview(g, hover.current[0], selectedDrum)
      }
    }, mount.current)

    return () => {
      observer?.disconnect()
      sketch.current = null
      canvas.current = null
      void instance.remove()
    }
  }, [])

  function updateHover(point) {
    if (sameCell(hover.current, point)) return
    hover.current = point
    onHover(point)
    if (tool === 'stamp') sketch.current?.redraw()
  }

  function startStroke(event) {
    const target = canvas.current
    if (event.target !== target || event.button !== 0 || drag.current) return
    event.preventDefault()
    target.focus({ preventScroll: true })
    target.setPointerCapture(event.pointerId)
    const { point } = pointAt(target, event)
    drag.current = { id: event.pointerId, point }
    if (event.pointerType !== 'touch') updateHover(point)
    history.beginStroke(point, tool, drum)
  }

  function movePointer(event) {
    const target = canvas.current
    if (event.target !== target) return
    const active = drag.current
    if (active && active.id !== event.pointerId) return
    const { point, inside } = pointAt(target, event)
    if (event.pointerType !== 'touch') updateHover(inside ? point : null)
    if (active && !sameCell(active.point, point)) {
      history.extendStroke(point)
      active.point = point
    }
  }

  function finishStroke(event) {
    if (drag.current?.id !== event.pointerId) return
    if (event.type === 'pointerup') movePointer(event)
    drag.current = null
    history.endStroke()
    if (event.type !== 'pointerup' || event.pointerType === 'touch') updateHover(null)
  }

  return (
    <div
      className="canvas-wrap"
      ref={mount}
      onPointerDown={startStroke}
      onPointerMove={movePointer}
      onPointerLeave={() => updateHover(null)}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onLostPointerCapture={finishStroke}
    />
  )
}
