import { useEffect, useRef, useState } from 'react'
import { DRUM_KEYS, Help, LAYERS, MenuBar, SoundSlider, TOOLS, Toolbar } from './Controls.jsx'
import { ScoreCanvas } from './ScoreCanvas.jsx'
import { useScoreHistory } from './history.js'
import { DRUMS, NOTE_ROWS, ROWS, STEPS, STEPS_PER_BAR } from './score.js'
import { createSequencer, DEFAULT_LAYERS, DEFAULT_SOUND } from './transport.js'

const BAR_COUNT = STEPS / STEPS_PER_BAR

function stepPosition(x) {
  return `BAR ${Math.floor(x / STEPS_PER_BAR) + 1} / ${BAR_COUNT} · STEP ${x + 1}/${STEPS}`
}

function formatPosition(step, hover, tool) {
  if (step >= 0) return stepPosition(step)
  if (!hover) return `${STEPS} × ${ROWS}`
  const [x, y] = hover
  if (tool === 'stamp' || tool === 'curve') return stepPosition(x)
  if (y >= NOTE_ROWS) return `${DRUMS[y - NOTE_ROWS].toUpperCase()} · STEP ${x + 1}/${STEPS}`
  return stepPosition(x)
}

export function App() {
  const history = useScoreHistory()
  const [tool, selectTool] = useState('pencil')
  const [drum, setDrum] = useState(0)
  const [modes, setModes] = useState({ brush: 'smart', stamp: 'smart' })
  const [layers, setLayers] = useState(DEFAULT_LAYERS)
  const [sound, setSound] = useState(DEFAULT_SOUND)
  const [step, setStep] = useState(-1)
  const [hover, setHover] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [audioError, setAudioError] = useState(false)
  const help = useRef(null)
  const sequencer = useRef(null)
  const shortcuts = useRef(null)

  useEffect(() => {
    const player = createSequencer({
      readScore: () => history.live.current,
      onStep: setStep,
      onPlaying: setPlaying,
      onError(error) {
        setAudioError(true)
        console.error(error)
      }
    })
    sequencer.current = player
    window.addEventListener('pagehide', player.stop)
    return () => {
      window.removeEventListener('pagehide', player.stop)
      player.dispose()
      sequencer.current = null
    }
  }, [])

  function play() {
    setAudioError(false)
    void sequencer.current?.play()
  }

  function toggle() {
    setAudioError(false)
    sequencer.current?.toggle()
  }

  function stop() {
    sequencer.current?.stop()
  }

  function setParameter(name, value) {
    setSound((current) => ({ ...current, [name]: value }))
    sequencer.current?.setParameter(name, value)
  }

  function toggleLayer(name) {
    const enabled = !layers[name]
    setLayers({ ...layers, [name]: enabled })
    sequencer.current?.setLayer(name, enabled)
  }

  function selectDrum(index) {
    selectTool('stamp')
    setDrum(index)
  }

  shortcuts.current = { toggle, toggleLayer, selectDrum, undo: history.undo, redo: history.redo, toggleAuto: history.toggleAuto }
  useEffect(() => {
    function keyDown(event) {
      if (event.defaultPrevented || event.isComposing || help.current?.open) return
      const target = event.target
      if (target instanceof Element && (target.isContentEditable || target.closest('textarea, select, input:not([type="range"]), [role="textbox"]'))) return

      const { toggle, toggleLayer, selectDrum, undo, redo, toggleAuto } = shortcuts.current
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'KeyZ') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }

      if (event.altKey || event.ctrlKey || event.metaKey) return
      const letter = event.code.startsWith('Key') ? event.code.slice(3) : ''
      const tool = TOOLS.find(({ key }, index) => letter === key || event.key === String(index + 1))
      const layer = LAYERS.find(({ key }) => letter === key)
      const drum = DRUM_KEYS.indexOf(letter)
      if (!tool && !layer && drum < 0 && letter !== 'A' && event.code !== 'Space') return

      event.preventDefault()
      if (event.repeat) return
      if (tool) selectTool(tool.id)
      else if (layer) toggleLayer(layer.id)
      else if (drum >= 0) selectDrum(drum)
      else if (letter === 'A') toggleAuto()
      else toggle()
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [])

  const menus = [
    { label: 'File', items: [
      { label: 'New', action: history.clear },
      { label: 'Load First Draft', action: history.loadFirstDraft },
      { label: 'Clear Canvas', action: history.clear }
    ] },
    { label: 'Edit', items: [
      { label: 'Undo', action: history.undo, disabled: !history.canUndo, shortcut: 'Ctrl/⌘ Z' },
      { label: 'Redo', action: history.redo, disabled: !history.canRedo, shortcut: 'Ctrl/⌘ ⇧ Z' }
    ] },
    { label: 'Sound', items: [
      { label: 'Play', action: play, disabled: playing },
      { label: 'Stop', action: stop, disabled: !playing }
    ] },
    { label: 'Tools', items: [
      ...TOOLS.map(({ id, name, key }, index) => ({
        label: name,
        shortcut: `${key} / ${index + 1}`,
        action: () => selectTool(id)
      })),
      ...DRUMS.map((name, index) => ({
        label: name,
        shortcut: DRUM_KEYS[index],
        action: () => selectDrum(index)
      }))
    ] }
  ]
  const toolLabel = TOOLS.find(({ id }) => id === tool).label
  const mode = modes[tool]
  const auto = history.score.auto !== false
  const status = audioError ? 'AUDIO UNAVAILABLE' : tool === 'stamp'
    ? `${toolLabel} · ${DRUMS[drum].toUpperCase()} · ${mode.toUpperCase()}`
    : tool === 'brush' ? `${toolLabel} · ${mode.toUpperCase()}`
    : tool === 'curve' ? `${toolLabel} · AUTO ${auto ? 'ON' : 'OFF'}` : toolLabel
  const pitchText = sound.pitch > 0 ? `+${sound.pitch}` : String(sound.pitch).replace('-', '−')

  return (
    <div className="desktop">
      <MenuBar menus={menus} onHelp={() => help.current.showModal()} />
      <main className="window">
        <div className="title"><h1>Untitled.sound</h1></div>

        <div className="work">
          <Toolbar
            tool={tool} selectTool={selectTool} drum={drum} setDrum={setDrum}
            mode={mode} setMode={(value) => setModes((current) => ({ ...current, [tool]: value }))}
            auto={auto} toggleAuto={history.toggleAuto} resetCurve={history.resetCurve}
            layers={layers} toggleLayer={toggleLayer}
          />
          <div className="score-panel">
            <div className="canvas-slot">
              <ScoreCanvas score={history.score} tool={tool} drum={drum} mode={mode} layers={layers} step={step} history={history} onHover={setHover} />
              <div className="caption">
                <span>← TIME / 4 BARS →</span>
                <span>{tool === 'curve' ? '↑ BRIGHT / DARK ↓' : '↑ PITCH · KICK / HAT BELOW'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="transport" aria-label="Playback controls">
          <button className="play" type="button" aria-pressed={playing} onClick={toggle}>▶ Play</button>
          <button className="stop" type="button" onClick={stop}>■ Stop</button>
          <div className="tempo">
            <SoundSlider name="bpm" label="Tempo" min={60} max={150} value={sound.bpm} valueText={`${sound.bpm} BPM`} onChange={setParameter} />
          </div>
          <span className="loop">LOOP: ON</span>
          <button className="undo minor" type="button" disabled={!history.canUndo} onClick={history.undo}>Undo</button>
          <button className="clear minor" type="button" onClick={history.clear}>Clear</button>
        </div>
        <div className="sound-controls" role="group" aria-label="Sound parameters">
          <SoundSlider name="pitch" label="Pitch" min={-12} max={12} value={sound.pitch} valueText={pitchText} onChange={setParameter} />
          <SoundSlider name="noise" label="Noise" min={0} max={100} value={sound.noise} valueText={`${sound.noise}%`} onChange={setParameter} />
          <SoundSlider name="volume" label="Volume" min={0} max={100} value={sound.volume} valueText={`${sound.volume}%`} onChange={setParameter} />
        </div>
        <div className="status">
          <span role="status">{status}</span>
          <span className="position">{formatPosition(step, hover, tool)}</span>
        </div>
      </main>
      <Help dialogRef={help} />
    </div>
  )
}
