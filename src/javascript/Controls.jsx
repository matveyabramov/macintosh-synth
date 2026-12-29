import { useEffect, useRef, useState } from 'react'
import { DRUMS } from './score.js'

export const TOOLS = [
  { id: 'pencil', name: 'Pencil', key: 'P', label: 'PENCIL / MELODY', icon: 'M5 22L22 5l5 5-17 17-6 1zM18 9l5 5M5 22l5 5' },
  { id: 'brush', name: 'Brush', key: 'B', label: 'BRUSH / HARMONY', iconClass: 'brush-icon' },
  { id: 'stamp', name: 'Stamp', key: 'S', label: 'STAMP / RHYTHM', icon: 'M5 23h22v5H5zM10 19h12v4H10zM13 18v-6a5 5 0 1 1 6 0v6' },
  { id: 'eraser', name: 'Eraser', key: 'E', label: 'ERASER / ALL LAYERS', icon: 'M4 20L17 6l12 12-10 10h-7zM11 13L22 24M19 28h10' },
  { id: 'curve', name: 'Curve', key: 'C', label: 'CURVE / BRIGHTNESS', icon: 'M3 23h3c6 0 7-14 13-14s5 8 10 8' }
]

export const DRUM_KEYS = ['K', 'J']

export const LAYERS = [
  { id: 'melody', name: 'Melody', key: 'M', pattern: '■' },
  { id: 'harmony', name: 'Harmony', key: 'H', pattern: '▧' },
  { id: 'rhythm', name: 'Rhythm', key: 'R', pattern: '▪' }
]

export function MenuBar({ menus, onHelp }) {
  const [open, setOpen] = useState(null)
  const root = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    if (open === null) return

    function closeOutside(event) {
      if (!root.current.contains(event.target)) setOpen(null)
    }

    function closeWithEscape(event) {
      if (event.key !== 'Escape') return
      setOpen(null)
      trigger.current?.focus()
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeWithEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeWithEscape)
    }
  }, [open])

  return (
    <nav className="menubar" aria-label="Application menu" ref={root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null)
    }}>
      <span aria-hidden="true">◆</span>
      {menus.map(({ label, items }) => (
        <div className="menu" key={label}>
          <button
            type="button"
            className="menu-trigger"
            aria-expanded={open === label}
            aria-controls={open === label ? `menu-${label}` : undefined}
            onClick={(event) => {
              trigger.current = event.currentTarget
              setOpen(open === label ? null : label)
            }}
          >
            {label}
          </button>
          {open === label && (
            <ul className="menu-popover" id={`menu-${label}`}>
              {items.map(({ label: item, action, disabled, shortcut }) => (
                <li key={item}>
                  <button type="button" disabled={disabled} onClick={() => {
                    trigger.current?.focus()
                    setOpen(null)
                    action()
                  }}>
                    {item}
                    {shortcut && <span aria-hidden="true">{shortcut}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <button type="button" className="menu-trigger" aria-haspopup="dialog" onClick={() => {
        setOpen(null)
        onHelp()
      }}>Help</button>
      <span className="year" aria-hidden="true">1984</span>
    </nav>
  )
}

export function Toolbar({ tool, selectTool, drum, setDrum, mode, setMode, auto, toggleAuto, resetCurve, layers, toggleLayer }) {
  return (
    <aside className="toolbar" aria-label="Drawing tools">
      <div className="tools">
        {TOOLS.map(({ id, name, key, icon, iconClass }, index) => (
          <button
            className="tool"
            type="button"
            key={id}
            title={`${name} (${key} / ${index + 1})`}
            aria-pressed={id === tool}
            onClick={() => selectTool(id)}
          >
            <svg className={iconClass} viewBox="0 0 32 32" aria-hidden="true">
              {icon && <path d={icon} />}
            </svg>
            {name}
          </button>
        ))}
      </div>
      {(tool === 'stamp' || tool === 'brush' || tool === 'curve') && (
        <div className="tool-options">
          {tool === 'stamp' && (
            <div className="tool-options-row" role="group" aria-label="Stamp drum">
              {DRUMS.map((name, index) => (
                <button type="button" key={name} title={`${name} (${DRUM_KEYS[index]})`} aria-pressed={index === drum} onClick={() => setDrum(index)}>
                  {name}
                </button>
              ))}
            </div>
          )}
          {tool === 'curve' ? (
            <div className="curve-options" role="group" aria-label="Curve settings">
              <button type="button" aria-label="Curve automation" title="Curve automation (A)" aria-pressed={auto} onClick={toggleAuto}>
                Auto {auto ? 'On' : 'Off'}
              </button>
              <button type="button" onClick={resetCurve}>Reset Curve</button>
            </div>
          ) : (
            <div className="tool-options-row" role="group" aria-label="Drawing mode">
              {['smart', 'free'].map((option) => (
                <button type="button" key={option} aria-pressed={mode === option} onClick={() => setMode(option)}>
                  {option === 'smart' ? 'Smart' : 'Free'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="swatch" aria-hidden="true" />
      <div className="legend" role="group" aria-label="Musical layers">
        {LAYERS.map(({ id, name, key, pattern }) => (
          <button type="button" key={id} aria-label={name} title={`${name} (${key})`} aria-pressed={layers[id]} onClick={() => toggleLayer(id)}>
            <span aria-hidden="true">{pattern}</span> <span className="layer-name">{name}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}

export function SoundSlider({ name, label, value, min, max, valueText, onChange }) {
  return (
    <label className="sound-slider">
      <span className="slider-label">{label}</span>
      <input
        type="range"
        name={name}
        min={min}
        max={max}
        value={value}
        aria-valuetext={valueText}
        onChange={(event) => onChange(name, Number(event.target.value))}
      />
      <span className="slider-value" aria-hidden="true">{valueText}</span>
    </label>
  )
}

export function Help({ dialogRef }) {
  return (
    <dialog className="help-window" ref={dialogRef} aria-labelledby="help-title" lang="ru">
      <div className="title"><h2 id="help-title">Help</h2></div>
      <p>Pencil рисует мелодию. Brush добавляет гармонию, Stamp ставит удары Kick или Hi-Hat. В режиме Smart клик заполняет такт, а перетаскивание захватывает соседние такты. В режиме Free рисуй по шагам. Eraser стирает содержимое клетки.</p>
      <p>Curve меняет яркость мелодии и гармонии. Рисуй выше для яркого звука и ниже для приглушённого. Auto включает эффект, Reset Curve выпрямляет кривую.</p>
      <p>Нажми Melody, Harmony или Rhythm, чтобы плавно убрать или вернуть слой за один такт.</p>
      <p>Нажми Play и продолжай рисовать. BPM задаёт темп, Pitch меняет высоту нот, Noise добавляет искажение, Volume регулирует громкость.</p>
      <p><b>Клавиши</b><br />
        {TOOLS.map(({ name, key }) => `${name} (${key})`).join(', ')}<br />
        1–5 — те же инструменты по порядку<br />
        {DRUMS.map((name, index) => `Stamp + ${name} (${DRUM_KEYS[index]})`).join(', ')}<br />
        {LAYERS.map(({ name, key }) => `${name} (${key})`).join(', ')}<br />
        A — включить или выключить автоматизацию Curve<br />
        Пробел — Play / Stop<br />
        Ctrl / ⌘ + Z — Undo<br />
        Ctrl / ⌘ + Shift + Z — Redo
      </p>
      <form method="dialog"><button type="submit">Close</button></form>
    </dialog>
  )
}
