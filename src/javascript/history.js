import { useRef, useState } from 'react'
import { emptyScore, firstDraftScore, NEUTRAL_CURVE, paintSegment, scoresMatch } from './score.js'

const HISTORY_LIMIT = 50

export function useScoreHistory() {
  const [score, setScore] = useState(firstDraftScore)
  const live = useRef(score)
  const past = useRef([])
  const future = useRef([])
  const stroke = useRef(null)

  function publish(next) {
    live.current = next
    setScore(next)
  }

  function remember(previous) {
    past.current.push(previous)
    if (past.current.length > HISTORY_LIMIT) past.current.shift()
  }

  function endStroke() {
    stroke.current = null
  }

  function extendStroke(point) {
    const active = stroke.current
    if (!active) return

    const previous = live.current
    const next = paintSegment(previous, active, active.point, point)
    active.point = point
    if (next === previous) return

    if (!active.recorded) {
      remember(previous)
      future.current = []
      active.recorded = true
    }
    publish(next)
  }

  function beginStroke(point, tool, drum, mode) {
    stroke.current = { point, tool, drum, mode, recorded: false }
    extendStroke(point)
  }

  function undo() {
    endStroke()
    const previous = past.current.pop()
    if (!previous) return
    future.current.push(live.current)
    publish(previous)
  }

  function redo() {
    endStroke()
    const next = future.current.pop()
    if (!next) return
    remember(live.current)
    publish(next)
  }

  function replaceScore(next) {
    endStroke()
    if (scoresMatch(live.current, next)) return
    remember(live.current)
    future.current = []
    publish(next)
  }

  return {
    score,
    live,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    beginStroke,
    extendStroke,
    endStroke,
    undo,
    redo,
    toggleAuto: () => replaceScore({ ...live.current, auto: live.current.auto === false }),
    resetCurve: () => replaceScore({ ...live.current, curve: [...NEUTRAL_CURVE] }),
    clear: () => replaceScore(emptyScore()),
    loadFirstDraft: () => replaceScore(firstDraftScore())
  }
}
