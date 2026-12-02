export const STEPS = 32
export const ROWS = 16
export const PITCHES = [84, 82, 79, 77, 75, 72, 70, 67, 65, 63, 60, 58, 55, 53]
export const NOTE_ROWS = PITCHES.length
export const STEPS_PER_BAR = 8
export const DRUMS = ['Kick', 'Hi-Hat']
export const STAMP_PATTERNS = [[0, 4], [2, 6]]
export const NEUTRAL_CURVE = Object.freeze(Array(STEPS).fill(1))

export function barStart(step) {
  return step - step % STEPS_PER_BAR
}

export function emptyScore() {
  return {
    pencil: Array(STEPS).fill(-1),
    brush: Array(STEPS).fill(-1),
    stamp: DRUMS.map(() => Array(STEPS).fill(false)),
    curve: [...NEUTRAL_CURVE],
    auto: true
  }
}

export function firstDraftScore() {
  return {
    pencil: [
      7, -1, 6, 5, -1, 6, 7, -1,
      4, -1, 5, 6, -1, 7, -1, -1,
      6, -1, 5, 7, -1, 6, -1, -1,
      8, -1, 7, 5, -1, 6, 7, -1
    ],
    brush: [
      10, 10, 10, 10, 10, 10, 10, 10,
      9, 9, 9, 9, 9, 9, 9, 9,
      11, 11, 11, 11, 11, 11, 11, 11,
      8, 8, 8, 8, 8, 8, 8, 8
    ],
    stamp: [
      Array.from({ length: STEPS }, (_, step) => step === 0 || step === 16),
      Array(STEPS).fill(false)
    ],
    curve: [...NEUTRAL_CURVE],
    auto: true
  }
}

export function scoresMatch(a, b) {
  return a.pencil.every((row, step) => row === b.pencil[step])
    && a.brush.every((row, step) => row === b.brush[step])
    && a.stamp.every((lane, drum) => lane.every((hit, step) => hit === b.stamp[drum][step]))
    && (a.curve ?? NEUTRAL_CURVE).every((value, step) => value === (b.curve ?? NEUTRAL_CURVE)[step])
    && (a.auto !== false) === (b.auto !== false)
}

function paintCell(score, tool, drum, x, y) {
  if (tool === 'stamp') {
    if (score.stamp[drum][x]) return false
    score.stamp[drum][x] = true
    return true
  }

  if (tool === 'eraser') {
    if (y >= NOTE_ROWS) {
      const lane = score.stamp[y - NOTE_ROWS]
      if (!lane[x]) return false
      lane[x] = false
      return true
    }

    const hasPencil = score.pencil[x] === y
    const hasBrush = score.brush[x] === y
    if (hasPencil) score.pencil[x] = -1
    if (hasBrush) score.brush[x] = -1
    return hasPencil || hasBrush
  }

  if (y >= NOTE_ROWS || score[tool][x] === y) return false
  score[tool][x] = y
  return true
}

function paintCurve(score, [startX, startY], [endX, endY]) {
  const previous = score.curve ?? NEUTRAL_CURVE
  const curve = [...previous]
  let changed = false
  for (let x = Math.min(startX, endX); x <= Math.max(startX, endX); x += 1) {
    const y = startX === endX ? endY : startY + (endY - startY) * (x - startX) / (endX - startX)
    if (y >= NOTE_ROWS) continue
    const value = 1 - Math.min(y, NOTE_ROWS - 1) / (NOTE_ROWS - 1)
    if (curve[x] === value) continue
    curve[x] = value
    changed = true
  }
  return changed ? { ...score, curve } : score
}

function paintSmartStamp(score, drum, from, to) {
  const lane = [...score.stamp[drum]]
  let changed = false
  for (let x = barStart(Math.min(from[0], to[0])); x <= barStart(Math.max(from[0], to[0])); x += STEPS_PER_BAR) {
    for (const offset of STAMP_PATTERNS[drum]) {
      if (lane[x + offset]) continue
      lane[x + offset] = true
      changed = true
    }
  }
  if (!changed) return score
  const stamp = [...score.stamp]
  stamp[drum] = lane
  return { ...score, stamp }
}

function visitSegment(from, to, visit) {
  let [x, y] = from
  const [endX, endY] = to
  const dx = Math.abs(endX - x)
  const dy = -Math.abs(endY - y)
  const sx = x < endX ? 1 : -1
  const sy = y < endY ? 1 : -1
  let error = dx + dy

  while (true) {
    visit(x, y)
    if (x === endX && y === endY) break
    const doubled = 2 * error
    if (doubled >= dy) {
      error += dy
      x += sx
    }
    if (doubled <= dx) {
      error += dx
      y += sy
    }
  }

}

export function paintSegment(score, { tool, drum, mode = 'smart' }, from, to) {
  if (tool === 'curve') return paintCurve(score, from, to)
  if (tool === 'stamp' && mode === 'smart') return paintSmartStamp(score, drum, from, to)

  if (tool === 'brush' && mode === 'smart') {
    const bars = new Map()
    visitSegment(from, to, (x, y) => {
      if (y < NOTE_ROWS) bars.set(barStart(x), y)
    })
    const brush = [...score.brush]
    let changed = false
    for (const [start, row] of bars) {
      for (let x = start; x < start + STEPS_PER_BAR; x += 1) {
        if (brush[x] === row) continue
        brush[x] = row
        changed = true
      }
    }
    return changed ? { ...score, brush } : score
  }

  const next = {
    ...score,
    pencil: [...score.pencil],
    brush: [...score.brush],
    stamp: score.stamp.map((lane) => [...lane])
  }
  let changed = false
  visitSegment(from, to, (x, y) => {
    if (paintCell(next, tool, drum, x, y)) changed = true
  })
  return changed ? next : score
}
