import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { type Quality, type SaveData, type SaveStore } from '../engine/save'
import { CONFIG, FOOD_KINDS, FOOD_LABELS } from '../game/config'
import type { Hint, MapSnapshot } from '../game/game'
import type { RunState } from '../game/rules'
import { screens } from './screens'
import { icon } from './icons'
import { Minimap } from './minimap'

export type Screen = 'boot' | 'title' | 'hud' | 'pause' | 'settings' | 'guide' | 'results'
export type UiActions = {
  play(): void
  resume(): void
  restart(): void
  finish(): void
  quit(): void
  settings(patch: Partial<SaveData>): void
}

export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private stack: Screen[] = []
  private hintKey: Hint = null
  private hudCache = new Map<string, string>()
  private readonly minimap: Minimap

  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly input: Input,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = screens()
    this.minimap = new Minimap(this.root.querySelector<HTMLCanvasElement>('.minimap')!)
    this.root.addEventListener('click', (e) => this.onClick(e))
    this.root.addEventListener('input', (e) => this.onInput(e))
    window.addEventListener('keydown', (e) => this.onKey(e))
    if (!document.fullscreenEnabled) this.root.querySelector<HTMLElement>('[data-action="fullscreen"]')!.hidden = true
    this.translate()
    this.refreshSettings()
  }

  show(screen: Screen): void {
    this.stack = []
    this.setScreen(screen)
  }
  push(screen: Screen): void {
    this.stack.push(this.screen)
    this.setScreen(screen)
  }
  back(): void {
    const previous = this.stack.pop()
    if (previous) this.setScreen(previous)
    else if (this.screen === 'pause') this.actions.resume()
    else this.setScreen('title')
  }

  setBootProgress(value: number): void {
    const bar = this.root.querySelector<HTMLElement>('.boot-bar i')!
    bar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, value))})`
  }

  updateHud(run: RunState, speed: number, weather: string, map: MapSnapshot, stamina: number): void {
    this.set('score', run.score.toLocaleString('en-US'))
    this.set('gait', map.gait)
    this.set('variety', `${run.variety}/${FOOD_KINDS.length}`)
    this.set(
      'pause-stats',
      `${run.score.toLocaleString('en-US')} pts · ${run.collected} catches · ${run.variety}/${FOOD_KINDS.length} foods`,
    )
    for (const kind of FOOD_KINDS) this.set('caught-' + kind, String(run.tally[kind]))
    this.set('combo', `×${run.combo} streak`)
    this.set('countdown', `${Math.ceil(run.comboTimer)}s`)
    const combo = this.root.querySelector<HTMLElement>('.combo')!
    combo.hidden = !run.combo
    combo.style.setProperty('--chain', String(run.comboTimer / CONFIG.score.comboWindow))
    this.set('distance', `${Math.floor(run.distance)} m`)
    this.set('time', `${Math.floor(run.elapsed / 60)}:${String(Math.floor(run.elapsed % 60)).padStart(2, '0')}`)
    this.set('speed', `${Math.round(speed)} m/s`)
    this.set(
      'weather',
      this.i18n.t(weather === 'Snowing' ? 'weather.snow' : weather === 'Changing' ? 'weather.change' : 'weather.clear'),
    )
    this.set('stamina', `${Math.round(stamina * 100)}%`)
    const staminaFill = this.root.querySelector<HTMLElement>('.stamina-bar i')
    if (staminaFill) staminaFill.style.transform = `scaleX(${Math.max(0, Math.min(1, stamina))})`
    this.root.querySelector('.stamina-bar')!.setAttribute('aria-valuenow', String(Math.round(stamina * 100)))
    const health = Math.max(0, Math.min(100, run.health))
    this.set('health', `${Math.round(health)}%`)
    const healthFill = this.root.querySelector<HTMLElement>('.health-bar i')
    const healthBar = this.root.querySelector<HTMLElement>('.health-bar')
    const healthLabel = this.root.querySelector<HTMLElement>('.health-label')
    if (healthFill) healthFill.style.transform = `scaleX(${health / 100})`
    const warning = health <= 60 && health > 30
    const critical = health <= 30
    healthBar?.setAttribute('aria-valuenow', String(Math.round(health)))
    healthBar?.classList.toggle('is-warning', warning)
    healthBar?.classList.toggle('is-critical', critical)
    healthLabel?.classList.toggle('is-warning', warning)
    healthLabel?.classList.toggle('is-critical', critical)
    this.root
      .querySelector<HTMLElement>('.hurt-vignette')
      ?.classList.toggle('is-critical', health <= 25 && run.phase === 'playing')
    this.updateLead(map, speed)
    const mapCanvas = this.root.querySelector<HTMLCanvasElement>('.minimap')
    const mapLabel = `${this.i18n.t('hud.map.label')} ${this.i18n.t('hud.map.wind')}`
    if (mapCanvas?.getAttribute('aria-label') !== mapLabel) mapCanvas?.setAttribute('aria-label', mapLabel)
    this.minimap.draw(map)
  }

  private updateLead(map: MapSnapshot, speed: number): void {
    const lead = map.lead
    const marker = this.root.querySelector<HTMLElement>('.lead')!
    marker.hidden = !lead
    let prompt = ''
    const key = this.input.method === 'touch' ? 'Hunt' : this.input.method === 'gamepad' ? 'A' : 'Space'
    if (lead) {
      const { distance, kind, screen, state, bearing } = lead
      const outside = Math.abs(bearing) > 1.46 || screen.x < 60 || screen.x > innerWidth - 60
      const x = outside ? (bearing > 0 ? innerWidth - 63 : 63) : screen.x
      const y = outside ? innerHeight * 0.5 : Math.max(100, Math.min(innerHeight * 0.52, screen.y))
      marker.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`
      marker.dataset.edge = outside ? (bearing > 0 ? 'right' : 'left') : ''
      this.set('target', FOOD_LABELS[kind])
      this.set('range', `${Math.ceil(distance)} m`)
      marker.style.setProperty('--fatigue', String(lead.fatigue))
      if (kind === 'salmon' && distance < 8) {
        prompt = !map.inRiver
          ? 'Wade into the river'
          : speed > CONFIG.hunt.fishStrikeMaxSpeed
            ? 'Slow down to fish'
            : distance > CONFIG.hunt.fishStrikeRange || !lead.aligned
              ? 'Approach the salmon'
              : `${key} · Strike`
      } else if (kind !== 'honey' && kind !== 'salmon') {
        if (state === 'alert') prompt = 'Spotted · give chase'
        if (state === 'fleeing') prompt = 'Keep up the chase'
        if (state === 'exhausted') {
          const range = CONFIG.hunt.captureRadius[kind] + speed * CONFIG.player.pounceDuration * 0.8
          prompt =
            map.cooldown > 0
              ? `Pounce in ${map.cooldown.toFixed(1)} s`
              : !lead.aligned || distance > range
                ? 'Winded · close in'
                : speed < CONFIG.player.pounceStartSpeed
                  ? 'Run to pounce'
                  : `${key} · Pounce now`
        }
      }
    }
    if (!prompt && map.inRiver) prompt = this.i18n.t('hud.riverWarning')
    if (map.warning)
      prompt = { fall: 'Trench nearby', trap: 'Trap ahead', poison: 'Poison ahead', 'river-log': 'Driftwood ahead' }[
        map.warning
      ]
    this.set('hunt-ready', prompt)
    this.root.querySelector('.hunt-opportunity')!.classList.toggle('danger', !!map.warning)
  }

  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'hurt'): void {
    const el = document.createElement('div')
    el.className = `popup popup-${kind}`
    el.textContent = text
    el.style.left = `${Math.max(110, Math.min(innerWidth - 110, at.x))}px`
    el.style.top = `${Math.max(110, Math.min(innerHeight * 0.56, at.y))}px`
    this.root.querySelector('.popups')?.append(el)
    el.addEventListener('animationend', () => el.remove())
  }

  hurt(): void {
    const effect = this.root.querySelector<HTMLElement>('.hurt-vignette')
    if (!effect) return
    effect.classList.remove('flash')
    void effect.offsetWidth
    effect.classList.add('flash')
  }

  hint(hint: Hint): void {
    this.hintKey = hint
    const el = this.root.querySelector<HTMLElement>('.tutorial-hint')!
    el.textContent =
      hint === 'move' && this.input.method === 'touch'
        ? 'Left stick to move · drag right to look'
        : hint
          ? this.i18n.t(`hint.${hint}`)
          : ''
    el.classList.toggle('is-visible', !!hint)
  }

  showResults(run: RunState): void {
    const oldBest = this.save.data.bestScore
    const isNew = !run.unranked && run.score > oldBest
    if (!run.unranked && isNew) {
      this.save.update({
        bestScore: run.score,
        bestCollected: run.collected,
        bestDistance: run.distance,
        bestTime: run.elapsed,
      })
    }
    this.root.querySelector<HTMLElement>('.results-title')!.textContent = this.i18n.t(
      run.phase === 'completed' ? 'results.complete' : 'results.title',
    )
    this.root.querySelector<HTMLElement>('.results-message')!.textContent = run.loseReason
      ? {
          fall: 'You fell into a trench.',
          trap: 'You stepped into a bear trap.',
          poison: 'You ate poisonous forage.',
          'river-log': 'Driftwood caught you in the river.',
        }[run.loseReason]
      : this.i18n.t('results.message')
    this.root.querySelector('.breakdown')!.textContent =
      `${run.variety}/8 foods · ×${run.peakCombo} best streak · ${run.travelPoints} travel pts · ${run.bonusPoints} bonus pts`
    this.root.querySelector<HTMLElement>('.r-collected')!.textContent = String(run.collected)
    this.root.querySelector<HTMLElement>('.r-score')!.textContent = run.score.toLocaleString('en-US')
    this.root.querySelector<HTMLElement>('.r-distance')!.textContent = `${Math.floor(run.distance)} m`
    this.root.querySelector<HTMLElement>('.r-time')!.textContent = `${Math.floor(run.elapsed)} s`
    this.root.querySelector<HTMLElement>('.r-best')!.textContent = this.save.data.bestScore.toLocaleString('en-US')
    for (const kind of FOOD_KINDS) this.set(`result-${kind}`, String(run.tally[kind]))
    const best = this.root.querySelector<HTMLElement>('.results-best')!
    best.textContent = run.unranked ? 'Practice run' : isNew ? this.i18n.t('results.newBest') : ''
    best.classList.toggle('is-active', isNew)
    this.show('results')
    this.renderBest()
  }

  refreshSettings(): void {
    const sound = this.root.querySelector<HTMLButtonElement>('[data-action="sound"]')!
    sound.innerHTML = icon(this.save.data.muted ? 'mute' : 'sound')
    sound.setAttribute('aria-label', this.save.data.muted ? 'Unmute sound' : 'Mute sound')
    for (const name of ['musicVolume', 'sfxVolume'] as const) {
      const input = this.root.querySelector<HTMLInputElement>(`input[name="${name}"]`)
      if (input) {
        input.value = String(this.save.data[name])
        this.fillRange(input)
      }
    }
    for (const [name, value] of [
      ['muted', this.save.data.muted],
      ['reducedMotion', this.save.data.reducedMotion],
    ] as const) {
      this.root.querySelector<HTMLButtonElement>(`[data-setting="${name}"]`)?.setAttribute('aria-pressed', String(value))
    }
    for (const button of this.root.querySelectorAll<HTMLElement>('.seg button[data-value]')) {
      const parent = button.parentElement?.dataset.setting
      if (parent === 'quality') button.setAttribute('aria-pressed', String(button.dataset.value === this.save.data.quality))
    }
  }

  frame(_dt: number): void {
    /* menus use native focus; world controls remain in the shared input layer */
  }

  private setScreen(screen: Screen): void {
    this.screen = screen
    const base = this.stack[0] ?? screen
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      const name = el.dataset.screen
      const active =
        name === screen ||
        (name === 'hud' && ['pause', 'results'].includes(screen)) ||
        (name === base && (screen === 'settings' || screen === 'guide'))
      el.classList.toggle('is-active', active)
      el.inert = screen !== name
      el.setAttribute('aria-hidden', String(screen !== name))
    }
    this.root.dataset.activeScreen = screen
    if (screen === 'hud') (document.activeElement as HTMLElement)?.blur()
    if (screen === 'title') this.renderBest()
    const modal = this.root.querySelector<HTMLElement>(`[data-screen="${screen}"] .modal`)
    if (modal) modal.scrollTop = 0
    requestAnimationFrame(() => {
      const first = this.root.querySelector<HTMLElement>(`[data-screen="${screen}"] [data-nav]`)
      if (first && this.input.method !== 'touch') first.focus({ preventScroll: true })
    })
  }

  private onClick(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action], .toggle, .seg button')
    if (!target) return
    this.audio.unlock()
    if (target.matches('.toggle')) {
      const key = target.dataset.setting as 'muted' | 'reducedMotion'
      this.actions.settings({ [key]: !this.save.data[key] })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    if (target.matches('.seg button')) {
      const value = target.dataset.value as Quality
      this.actions.settings({ quality: value })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    switch (target.dataset.action) {
      case 'guide':
        this.push('guide')
        break
      case 'sound':
        this.actions.settings({ muted: !this.save.data.muted })
        this.refreshSettings()
        break
      case 'fullscreen': {
        const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
        void request.catch(() => {
          target.setAttribute('hidden', '')
        })
        break
      }
      case 'play':
        this.actions.play()
        break
      case 'resume':
        this.actions.resume()
        break
      case 'restart':
        this.actions.restart()
        break
      case 'finish':
        this.actions.finish()
        break
      case 'quit':
        this.actions.quit()
        break
      case 'settings':
        this.push('settings')
        break
      case 'back':
        this.back()
        break
      case 'pause':
        window.dispatchEvent(new CustomEvent('game:pause'))
        break
      case 'catch':
        if (this.input.method !== 'touch') this.input.press('catch')
        break
    }
  }

  private onInput(event: Event): void {
    const input = event.target as HTMLInputElement
    if (input.type !== 'range') return
    this.fillRange(input)
    if (input.name === 'musicVolume' || input.name === 'sfxVolume')
      this.actions.settings({ [input.name]: Number(input.value) })
  }

  private fillRange(input: HTMLInputElement): void {
    const fraction = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))
    input.style.setProperty('--fill', `${fraction * 100}%`)
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || this.screen === 'title' || this.screen === 'hud' || this.screen === 'boot') return
    if (this.screen === 'settings' || this.screen === 'guide') {
      event.preventDefault()
      this.input.consume('pause')
      this.back()
    }
  }

  private translate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = this.i18n.t(el.dataset.i18n!)
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-label]'))
      el.setAttribute('aria-label', this.i18n.t(el.dataset.i18nLabel!))
    document.title = this.i18n.t('game.title')
    if (this.hintKey) this.hint(this.hintKey)
  }

  private renderBest(): void {
    const best = this.root.querySelector<HTMLElement>('.title-best')
    if (!best) return
    best.textContent = this.save.data.bestScore.toLocaleString('en-US')
  }

  private set(slot: string, value: string): void {
    if (this.hudCache.get(slot) === value) return
    this.hudCache.set(slot, value)
    const el = this.root.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
    if (el) el.textContent = value
  }
}
