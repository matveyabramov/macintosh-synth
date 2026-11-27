export const STEPS = 32
export const ROWS = 16
export const PITCHES = [84, 82, 79, 77, 75, 72, 70, 67, 65, 63, 60, 58, 55, 53]
export const NOTE_ROWS = PITCHES.length
export const STEPS_PER_BAR = 8
export const DRUMS = ['Kick', 'Hi-Hat']

export function emptyScore() {
  return {
    pencil: Array(STEPS).fill(-1),
    brush: Array(STEPS).fill(-1),
    stamp: DRUMS.map(() => Array(STEPS).fill(false))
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
    ]
  }
}

export function scoresMatch(a, b) {
  return a.pencil.every((row, step) => row === b.pencil[step])
    && a.brush.every((row, step) => row === b.brush[step])
    && a.stamp.every((lane, drum) => lane.every((hit, step) => hit === b.stamp[drum][step]))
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

export function paintSegment(score, { tool, drum }, from, to) {
  const next = {
    pencil: [...score.pencil],
    brush: [...score.brush],
    stamp: score.stamp.map((lane) => [...lane])
  }

  let [x, y] = from
  const [endX, endY] = to
  const dx = Math.abs(endX - x)
  const dy = -Math.abs(endY - y)
  const sx = x < endX ? 1 : -1
  const sy = y < endY ? 1 : -1
  let error = dx + dy
  let changed = false

  while (true) {
    if (paintCell(next, tool, drum, x, y)) changed = true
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

  return changed ? next : score
}
