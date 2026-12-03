// Tone's main entry point eagerly creates an AudioContext when imported.
import { Context } from 'tone/build/esm/classes.js'
import { setContext } from 'tone/build/esm/core/Global.js'
import { createAudioEngine } from './audio.js'
import { STEPS } from './score.js'

export const DEFAULT_SOUND = { bpm: 100, pitch: 0, noise: 0, volume: 75 }
export const DEFAULT_LAYERS = { melody: true, harmony: true, rhythm: true }

export function createSequencer({ readScore, onStep, onPlaying, onError }) {
  const settings = { ...DEFAULT_SOUND }
  const layers = { ...DEFAULT_LAYERS }
  let context
  let engine
  let transport
  let draw
  let repeatId
  let startTime
  let generation = 0
  let requested = false

  async function play() {
    if (requested) return
    requested = true
    const attempt = ++generation
    onPlaying(true)

    try {
      if (!context) {
        context = new Context()
        setContext(context)
      }
      await context.resume()
      if (attempt !== generation) return

      engine ??= createAudioEngine(settings)
      transport ??= context.transport
      draw ??= context.draw
      transport.bpm.value = settings.bpm
      transport.setLoopPoints(0, '4m')
      transport.loop = true

      const ticksPerStep = transport.PPQ / 2
      repeatId = transport.scheduleRepeat((time) => {
        const step = Math.round(transport.getTicksAtTime(time) / ticksPerStep) % STEPS
        const duration = 30 / transport.bpm.getValueAtTime(time)
        const curveDuration = transport.bpm.getDurationOfTicks(ticksPerStep, time)
        engine.playStep(readScore(), step, time, duration, curveDuration)
        draw.schedule(() => {
          if (attempt === generation) onStep(step)
        }, time)
      }, '8n', 0)

      startTime = context.now() + 0.02
      engine.open(startTime, readScore(), layers)
      transport.start(startTime, 0)
    } catch (error) {
      if (attempt !== generation) return
      stop()
      onError(error)
    }
  }

  function stop() {
    if (!requested) return
    requested = false
    generation += 1
    if (repeatId !== undefined) {
      const time = context.immediate()
      transport.clear(repeatId)
      repeatId = undefined
      transport.stop(time)
      draw.cancel(0)
      engine.stop(time)
    }
    onPlaying(false)
    onStep(-1)
  }

  return {
    play,
    stop,
    toggle() {
      if (requested) stop()
      else void play()
    },
    setLayer(layer, enabled) {
      layers[layer] = enabled
      if (repeatId === undefined) return

      const time = context.immediate()
      if (time >= startTime) engine.setLayer(layer, enabled, time, 240 / settings.bpm)
      else engine.setLayer(layer, enabled, startTime, 0)
    },
    setParameter(name, value) {
      settings[name] = value
      if (name === 'bpm') {
        if (transport && requested) transport.bpm.rampTo(value, 0.08)
      } else {
        engine?.setParameter(name, value)
      }
    },
    dispose() {
      stop()
      engine?.dispose()
      context?.dispose()
    }
  }
}
