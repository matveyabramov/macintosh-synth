import * as Tone from 'tone/build/esm/classes.js'
import { PITCHES, STEPS, STEPS_PER_BAR } from './score.js'

const STOP_FADE = 0.015
const FILTER_FADE = 0.045
const DARK_CUTOFF = 300
const BRIGHT_CUTOFF = 18000
const EASING_SEGMENTS = 12
const HARMONY_VOICES = [
  { interval: -12, cents: -4, wave: 'triangle', cutoff: 1100, level: 0.065 },
  { interval: -5, cents: 2, wave: 'sine', cutoff: 1100, level: 0.033 },
  { interval: 0, cents: 5, wave: 'triangle', cutoff: 900, level: 0.022 }
]

function frequency(midi, cents = 0) {
  return 440 * 2 ** ((midi - 69 + cents / 100) / 12)
}

function ramp(param, value, start, duration = 0.06) {
  param.cancelAndHoldAtTime(start)
  param.linearRampToValueAtTime(value, start + duration)
}

function easeTo(param, value, start, duration, logarithmic = false) {
  const from = param.getValueAtTime(start)
  param.cancelAndHoldAtTime(start)
  if (duration === 0) {
    param.setValueAtTime(value, start)
  } else if (from !== value) {
    // Tone schedules this as short ramps that can be held midway through a fade.
    const samples = Array.from({ length: EASING_SEGMENTS + 1 }, (_, index) => {
      const t = index / EASING_SEGMENTS
      const eased = t * t * (3 - 2 * t)
      return logarithmic ? from * (value / from) ** eased : from + (value - from) * eased
    })
    samples[EASING_SEGMENTS] = value
    param.setValueCurveAtTime(samples, start, duration)
  }
}

export function createAudioEngine(settings) {
  const mix = new Tone.Gain()
  const distortion = new Tone.Distortion({ distortion: 0.65, wet: settings.noise / 100 })
  const compressor = new Tone.Compressor({ threshold: -16, ratio: 3, attack: 0.004, release: 0.1 })
  const volume = new Tone.Gain(settings.volume / 100)
  const gate = new Tone.Gain(0)
  const limiter = new Tone.Limiter(-2).toDestination()
  const pitch = new Tone.Signal(settings.pitch * 100)
  mix.chain(distortion, compressor, volume, gate, limiter)

  const brightCutoff = Math.min(BRIGHT_CUTOFF, mix.context.sampleRate * 0.49)
  const automation = new Tone.BiquadFilter({ frequency: brightCutoff, type: 'lowpass', Q: -3 }).connect(mix)
  const layers = {
    melody: new Tone.Gain().connect(automation),
    harmony: new Tone.Gain().connect(automation),
    rhythm: new Tone.Gain().connect(mix)
  }
  const filters = [2600, ...HARMONY_VOICES.map(({ cutoff }) => cutoff)]
    .map((cutoff, index) => new Tone.Filter(cutoff, 'lowpass').connect(index === 0 ? layers.melody : layers.harmony))
  const hatFilter = new Tone.Filter(6500, 'highpass').connect(layers.rhythm)

  function tonalVoice(wave, attack, release, filter) {
    const synth = new Tone.Synth({
      oscillator: { type: wave },
      envelope: { attack, decay: 0, sustain: 1, release }
    }).connect(filter)
    pitch.connect(synth.detune)
    return synth
  }

  const melody = tonalVoice('triangle', 0.012, 0.07, filters[0])

  // Three sets leave enough time for the last chord's release at 150 BPM.
  const chords = Array.from({ length: 3 }, () => HARMONY_VOICES.map(({ wave }, index) =>
    tonalVoice(wave, 0.065, 0.28, filters[index + 1])
  ))
  const kick = new Tone.MembraneSynth({
    pitchDecay: 0.13,
    octaves: 3,
    envelope: { attack: 0.002, decay: 0.19, sustain: 0, release: 0.10 }
  }).connect(layers.rhythm)
  const hat = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.002, decay: 0.075, decayCurve: 'linear', sustain: 0, release: 0.04 }
  }).connect(hatFilter)

  const instruments = [melody, ...chords.flat(), kick, hat]
  let chordIndex = 0
  let harmony = null
  let cutoffTarget = brightCutoff
  let cutoffEnd = 0

  function cutoffAt(score, step) {
    const brightness = score.auto === false ? 1 : (score.curve?.[step] ?? 1)
    if (brightness === 1) return brightCutoff
    return DARK_CUTOFF * (brightCutoff / DARK_CUTOFF) ** brightness
  }

  function sweepCutoff(value, time, duration) {
    if (value === cutoffTarget && time >= cutoffEnd) return
    easeTo(automation.frequency, value, time, duration, true)
    cutoffTarget = value
    cutoffEnd = time + duration
  }

  function releaseHarmony(time) {
    for (const synth of harmony.voices) synth.triggerRelease(time)
    harmony = null
  }

  function playStep(score, step, time, duration, curveDuration) {
    const curveStart = Math.max(time, mix.immediate())
    const remaining = time + curveDuration - curveStart
    if (remaining > 0) sweepCutoff(cutoffAt(score, (step + 1) % STEPS), curveStart, remaining)

    const note = score.pencil[step]
    if (note >= 0) melody.triggerAttackRelease(frequency(PITCHES[note]), duration * 0.68, time, 0.12)

    const row = score.brush[step]
    if (harmony && (harmony.row !== row || step % STEPS_PER_BAR === 0)) releaseHarmony(time)
    if (row >= 0) {
      if (!harmony) {
        const voices = chords[chordIndex]
        chordIndex = (chordIndex + 1) % chords.length
        harmony = { row, voices }
        voices.forEach((synth, index) => {
          const { interval, cents, level } = HARMONY_VOICES[index]
          synth.triggerAttack(frequency(PITCHES[row] + interval, cents), time, level)
        })
      }
      if (step % STEPS_PER_BAR === STEPS_PER_BAR - 1 || score.brush[step + 1] !== row) {
        releaseHarmony(time + Math.max(0.08, duration - 0.06))
      }
    }

    if (score.stamp[0][step]) kick.triggerAttack(43, time, 0.46)
    if (score.stamp[1][step]) hat.triggerAttack(time, 0.42)
  }

  return {
    playStep,
    open(time, score, enabledLayers) {
      sweepCutoff(cutoffAt(score, 0), time - STOP_FADE - FILTER_FADE, FILTER_FADE)
      for (const [layer, enabled] of Object.entries(enabledLayers)) {
        easeTo(layers[layer].gain, Number(enabled), time - STOP_FADE, 0)
      }
      ramp(gate.gain, 1, time - STOP_FADE, STOP_FADE)
    },
    setLayer(layer, enabled, time, duration) {
      easeTo(layers[layer].gain, Number(enabled), time, duration)
    },
    setParameter(name, value) {
      const time = mix.immediate()
      if (name === 'pitch') ramp(pitch, value * 100, time, 0.045)
      if (name === 'noise') ramp(distortion.wet, value / 100, time, 0.08)
      if (name === 'volume') ramp(volume.gain, value / 100, time)
    },
    stop(time) {
      ramp(gate.gain, 0, time, STOP_FADE)
      automation.frequency.cancelAndHoldAtTime(time)
      cutoffTarget = automation.frequency.getValueAtTime(time)
      cutoffEnd = time
      for (const layer of Object.values(layers)) layer.gain.cancelAndHoldAtTime(time + STOP_FADE)
      harmony = null
      chordIndex = 0
      for (const voice of instruments) {
        const envelope = voice.envelope
        if (envelope.getValueAtTime(time) <= 0) envelope.cancel(time)
        const release = envelope.release
        envelope.release = STOP_FADE
        voice.triggerRelease(time)
        envelope.release = release
      }
    },
    dispose() {
      for (const node of [...instruments, ...filters, hatFilter, ...Object.values(layers), automation, pitch, mix, distortion, compressor, volume, gate, limiter]) {
        node.dispose()
      }
    }
  }
}
