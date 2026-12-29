/** Web Audio mixer for spatial river ambience, paw contacts and wildlife effects. */
export type Sfx =
  | 'footstep'
  | 'snow-step'
  | 'water-step'
  | 'driftwood-hit'
  | 'hunt'
  | 'hunt-miss'
  | 'wildlife-alert'
  | 'pant'
  | 'forage'
  | 'fish-catch'
  | 'bear-catch'
  | 'bear-grunt'
  | 'bear-hit'
  | 'poison'
  | 'trap'
  | 'fall'
  | 'wind'
  | 'hurt'
  | 'ui'
  | 'win'
  | 'lose'

const clips = ['river', 'paws', 'pounce', 'splash'] as const
type Clip = (typeof clips)[number]
const soundUrl = (clip: Clip) => import.meta.env.BASE_URL + 'audio/' + clip + '.mp3'

/** Attenuate the near bank instead of treating a long river as one point source. */
export function riverMix(offset: number, cameraYaw: number) {
  const distance = Math.max(0, Math.abs(offset) - 3.6)
  const near = 1 / (1 + (distance / 11) ** 2)
  return {
    volume: distance > 68 ? 0 : near * 1.08,
    pan: Math.tanh(offset / 8) * Math.cos(cameraYaw) * 0.76,
    cutoff: 780 + near * 11300,
  }
}

export class Audio {
  readonly ctx: AudioContext
  private readonly master: GainNode
  private readonly music: GainNode
  private readonly sfx: GainNode
  private forestSource?: AudioBufferSourceNode
  private forestGain?: GainNode
  private river?: { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; low: BiquadFilterNode }
  private nextPaw = 0
  private nextSplash = 0
  private nextStepTime = 0
  private buffers = new Map<string, AudioBuffer>()

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    const limiter = this.ctx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 18
    limiter.attack.value = 0.004
    limiter.release.value = 0.14
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.master.connect(limiter).connect(this.ctx.destination)
    this.setVolumes(0.7, 0.8, false)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, music)) * 0.2, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, sfx)) * 0.4, t, 0.05)
  }

  async preload(): Promise<void> {
    // Decoding never runs inside the simulation loop. A missing effect falls back to the synth.
    await Promise.allSettled(clips.map((clip) => this.load(soundUrl(clip))))
  }

  private sample(clip: Clip, volume: number, rate: number, index = 0, duration?: number): boolean {
    const buffer = this.buffers.get(soundUrl(clip))
    if (!buffer) return false
    const src = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = rate
    gain.gain.value = volume
    src.connect(gain).connect(this.sfx)
    src.start(0, index * (duration ?? 0), duration ?? buffer.duration)
    return true
  }

  updateRiver(offset: number, cameraYaw: number): void {
    const river = this.river
    if (!river) return
    const { volume, pan, cutoff } = riverMix(offset, cameraYaw)
    const t = this.ctx.currentTime
    river.gain.gain.setTargetAtTime(volume, t, 0.14)
    river.pan.pan.setTargetAtTime(pan, t, 0.1)
    river.low.frequency.setTargetAtTime(cutoff, t, 0.18)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    source.connect(bus === 'music' ? this.music : this.sfx)
    source.start()
    return source
  }

  /** Begin a quiet, layered wind-and-running-water bed only after a player gesture. */
  startForest(): void {
    if (this.forestSource) {
      this.resumeForest()
      return
    }
    this.nextStepTime = 0
    const bed = this.buffers.get(soundUrl('river'))
    if (bed) {
      const source = this.ctx.createBufferSource(),
        gain = this.ctx.createGain(),
        pan = this.ctx.createStereoPanner(),
        low = this.ctx.createBiquadFilter()
      source.buffer = bed
      source.loop = true
      gain.gain.value = 0
      low.type = 'lowpass'
      source.connect(low).connect(pan).connect(gain).connect(this.music)
      source.start()
      this.river = { source, gain, pan, low }
    }
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * 4))
    const cached = this.buffers.get('wind')
    const buffer = cached ?? this.ctx.createBuffer(2, length, this.ctx.sampleRate)
    this.buffers.set('wind', buffer)
    if (!cached)
      for (let channelIndex = 0; channelIndex < 2; channelIndex += 1) {
        const data = buffer.getChannelData(channelIndex)
        let brown = 0
        for (let i = 0; i < length; i += 1) {
          const white = Math.random() * 2 - 1
          brown = (brown + 0.03 * white) / 1.03
          const gust = 0.7 + 0.3 * Math.sin((i / length) * Math.PI * 2 + channelIndex * 0.4)
          data[i] = brown * 2.2 * gust + white * 0.06
        }
      }
    const source = this.ctx.createBufferSource()
    const low = this.ctx.createBiquadFilter()
    const high = this.ctx.createBiquadFilter()
    const gain = this.ctx.createGain()
    source.buffer = buffer
    source.loop = true
    low.type = 'lowpass'
    low.frequency.value = 1100
    high.type = 'highpass'
    high.frequency.value = 55
    gain.gain.value = 0.0001
    source.connect(high).connect(low).connect(gain).connect(this.music)
    source.start()
    gain.gain.setTargetAtTime(0.13, this.ctx.currentTime, 0.8)
    this.forestSource = source
    this.forestGain = gain
  }

  pauseForest(): void {
    this.river?.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05)
    this.forestGain?.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08)
  }
  resumeForest(): void {
    if (!this.forestSource) {
      this.startForest()
      return
    }
    this.forestGain?.gain.setTargetAtTime(0.13, this.ctx.currentTime, 0.35)
  }
  stopForest(): void {
    if (this.river) {
      this.river.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05)
      this.river.source.stop(this.ctx.currentTime + 0.25)
      this.river = undefined
    }
    const source = this.forestSource
    const gain = this.forestGain
    if (!source || !gain) return
    gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06)
    this.forestSource = undefined
    this.forestGain = undefined
    window.setTimeout(() => {
      try {
        source.stop()
      } catch {
        /* already stopped */
      }
    }, 260)
  }

  play(name: Sfx, effort = 0.5): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    // Contact events can arrive together when the game catches up after a slow frame.
    if (name === 'footstep' || name === 'snow-step' || name === 'water-step') {
      if (t < this.nextStepTime) return
      this.nextStepTime = t + 0.065
      const force = Math.min(1, Math.max(0, effort))
      if (name === 'water-step') {
        if (this.sample('splash', 0.36 + force * 0.38, 0.95 + Math.random() * 0.18, this.nextSplash++ % 3, 0.73)) return
      } else if (
        this.sample(
          'paws',
          0.18 + 0.69 * force,
          (name === 'snow-step' ? 1.11 : 0.87) + Math.random() * 0.13 - 0.11 * force,
          this.nextPaw++ % 5,
          0.4,
        )
      ) {
        if (name !== 'snow-step') return
      }
    }
    if (name === 'hunt' && this.sample('pounce', 0.91, 0.76 + Math.random() * 0.09)) return
    if (name === 'fish-catch' && this.sample('splash', 1.05, 0.78, this.nextSplash++ % 3, 0.73)) return
    if (name === 'bear-catch' && this.sample('paws', 1.1, 0.57, 0, 0.4)) return
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, t + delay)
      osc.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      gain.gain.setValueAtTime(0.0001, t + delay)
      gain.gain.exponentialRampToValueAtTime(Math.min(vol, 0.55), t + delay + 0.009)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      osc.connect(gain).connect(this.sfx)
      osc.start(t + delay)
      osc.stop(t + delay + dur + 0.04)
    }
    const noise = (dur: number, lowHz: number, highHz: number, volume: number) => {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur))
      const key = 'noise:' + length
      let buffer = this.buffers.get(key)
      if (!buffer) {
        buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
        const data = buffer.getChannelData(0)
        for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
        this.buffers.set(key, buffer)
      }
      const source = this.ctx.createBufferSource()
      const high = this.ctx.createBiquadFilter()
      const low = this.ctx.createBiquadFilter()
      const gain = this.ctx.createGain()
      source.buffer = buffer
      high.type = 'highpass'
      high.frequency.value = lowHz
      low.type = 'lowpass'
      low.frequency.value = highHz
      gain.gain.setValueAtTime(Math.min(volume, 0.45), t)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      source.connect(high).connect(low).connect(gain).connect(this.sfx)
      source.start(t)
      source.stop(t + dur + 0.03)
    }
    const growl = (low: number, high: number, dur: number, volume: number) => {
      const osc = this.ctx.createOscillator()
      const formant = this.ctx.createBiquadFilter()
      const gain = this.ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(low, t)
      osc.frequency.exponentialRampToValueAtTime(high, t + dur)
      formant.type = 'bandpass'
      formant.frequency.value = 310
      formant.Q.value = 1.1
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(Math.min(volume, 0.3), t + 0.035)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(formant).connect(gain).connect(this.sfx)
      osc.start(t)
      osc.stop(t + dur + 0.04)
    }

    switch (name) {
      case 'footstep':
        noise(0.1, 80, 320, 0.2)
        tone(112, 68, 0.095, 'triangle', 0.12)
        break
      case 'snow-step':
        noise(0.11, 450, 4200, 0.15)
        tone(700, 430, 0.07, 'triangle', 0.07)
        break
      case 'water-step':
        noise(0.17, 110, 1550, 0.17)
        tone(240, 125, 0.16, 'triangle', 0.09)
        break
      case 'driftwood-hit':
        noise(0.22, 70, 820, 0.2)
        tone(94, 42, 0.26, 'triangle', 0.19)
        break
      case 'hunt':
        noise(0.22, 130, 2100, 0.16)
        growl(154, 95, 0.25, 0.18)
        break
      case 'hunt-miss':
        noise(0.12, 180, 1400, 0.1)
        growl(176, 132, 0.2, 0.09)
        break
      case 'wildlife-alert':
        noise(0.075, 760, 4200, 0.075)
        tone(1120, 880, 0.11, 'triangle', 0.05)
        break
      case 'pant':
        noise(0.34, 90, 720, 0.075)
        growl(202, 176, 0.25, 0.055)
        break
      case 'forage':
        noise(0.18, 360, 2800, 0.14)
        tone(620, 1010, 0.15, 'triangle', 0.2)
        tone(1010, 1320, 0.13, 'sine', 0.15, 0.06)
        break
      case 'fish-catch':
        noise(0.2, 180, 1900, 0.16)
        tone(440, 760, 0.14, 'triangle', 0.21)
        tone(760, 1020, 0.16, 'sine', 0.15, 0.06)
        break
      case 'bear-catch':
        growl(138, 96, 0.28, 0.16)
        noise(0.13, 190, 760, 0.08)
        break
      case 'bear-grunt':
        growl(124 + Math.random() * 20, 80, 0.36, 0.12)
        noise(0.16, 90, 700, 0.07)
        break
      case 'bear-hit':
        growl(184, 68, 0.43, 0.23)
        break
      case 'poison':
        noise(0.23, 240, 1500, 0.16)
        tone(310, 86, 0.36, 'sawtooth', 0.17)
        tone(277, 134, 0.32, 'triangle', 0.08, 0.04)
        break
      case 'trap':
        noise(0.11, 600, 7000, 0.23)
        tone(1300, 410, 0.2, 'square', 0.13)
        tone(210, 78, 0.23, 'triangle', 0.15, 0.03)
        break
      case 'fall':
        noise(0.38, 60, 1800, 0.21)
        tone(260, 48, 0.52, 'sine', 0.19)
        growl(110, 56, 0.52, 0.17)
        break
      case 'wind':
        noise(1.4, 80, 900, 0.075)
        break
      case 'hurt':
        noise(0.2, 45, 430, 0.22)
        tone(115, 42, 0.24, 'triangle', 0.21)
        break
      case 'ui':
        tone(660, 700, 0.06, 'triangle', 0.14)
        break
      case 'win':
        ;[523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.3, 'triangle', 0.17, i * 0.11))
        break
      case 'lose':
        noise(0.48, 35, 380, 0.12)
        growl(110, 54, 0.68, 0.27)
        ;[330, 262, 196].forEach((f, i) => tone(f, f * 0.78, 0.34, 'sine', 0.13, i * 0.19))
        break
    }
  }
}
