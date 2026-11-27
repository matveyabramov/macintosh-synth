import * as Tone from 'tone/build/esm/classes.js'
import { PITCHES, STEPS_PER_BAR } from './score.js'

const STOP_FADE = 0.015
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

export function createAudioEngine(settings) {
  const mix = new Tone.Gain()
  const distortion = new Tone.Distortion({ distortion: 0.65, wet: settings.noise / 100 })
  const compressor = new Tone.Compressor({ threshold: -16, ratio: 3, attack: 0.004, release: 0.1 })
  const volume = new Tone.Gain(settings.volume / 100)
  const gate = new Tone.Gain(0)
  const limiter = new Tone.Limiter(-2).toDestination()
  const pitch = new Tone.Signal(settings.pitch * 100)
  mix.chain(distortion, compressor, volume, gate, limiter)

  const filters = [2600, ...HARMONY_VOICES.map(({ cutoff }) => cutoff)]
    .map((cutoff) => new Tone.Filter(cutoff, 'lowpass').connect(mix))
  const hatFilter = new Tone.Filter(6500, 'highpass').connect(mix)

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
  }).connect(mix)
  const hat = new Tone.NoiseSynth({
    noise: { type: 'white' },
    envelope: { attack: 0.002, decay: 0.075, decayCurve: 'linear', sustain: 0, release: 0.04 }
  }).connect(hatFilter)

  const instruments = [melody, ...chords.flat(), kick, hat]
  let chordIndex = 0
  let harmony = null

  function releaseHarmony(time) {
    for (const synth of harmony.voices) synth.triggerRelease(time)
    harmony = null
  }

  function playStep(score, step, time, duration) {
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
    open(time) {
      ramp(gate.gain, 1, time - STOP_FADE, STOP_FADE)
    },
    setParameter(name, value) {
      const time = mix.immediate()
      if (name === 'pitch') ramp(pitch, value * 100, time, 0.045)
      if (name === 'noise') ramp(distortion.wet, value / 100, time, 0.08)
      if (name === 'volume') ramp(volume.gain, value / 100, time)
    },
    stop(time) {
      ramp(gate.gain, 0, time, STOP_FADE)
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
      for (const node of [...instruments, ...filters, hatFilter, pitch, mix, distortion, compressor, volume, gate, limiter]) {
        node.dispose()
      }
    }
  }
}
