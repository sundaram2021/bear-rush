import { CONFIG, FOOD_KINDS } from '../game/config'
import { icon } from './icons'

const toggle = (name: string, label: string) => `<div class="setting-row"><span data-i18n="${label}"></span>
  <button class="toggle" data-setting="${name}" aria-pressed="false" data-i18n-label="${label}"><i></i></button></div>`
const range = (name: string, label: string) => `<label class="setting-row"><span data-i18n="${label}"></span>
  <input data-nav type="range" name="${name}" min="0" max="1" step="0.05"></label>`
const action = (
  name: string,
  label: string,
  primary = false,
) => `<button data-nav class="btn ${primary ? 'btn-primary' : ''}" data-action="${name}">
  <span data-i18n="${label}"></span>${primary ? icon('arrow') : ''}</button>`
const modal = (
  screen: string,
  title: string,
  content: string,
) => `<section class="screen screen-modal" data-screen="${screen}">
  <div class="modal modal-${screen}" role="dialog" aria-modal="true" aria-labelledby="${screen}-title">
    <div class="eyebrow">${icon('peak')} Bear Rush</div>
    <h2 id="${screen}-title" class="modal-title ${screen}-title" data-i18n="${title}"></h2>
    ${content}
  </div></section>`
const foodList = (results?: 'result' | 'caught') =>
  `<div class="foods">${FOOD_KINDS.map(
    (kind) => `
  <div><span data-i18n="food.${kind}"></span>${results ? `<b data-slot="${results}-${kind}">0</b>` : `<b>${CONFIG.score[kind]}</b>`}</div>`,
  ).join('')}</div>`
const meter = (name: 'health' | 'stamina') => `<div class="vital ${name}-label">
  ${icon(name === 'health' ? 'heart' : 'bolt')}<div class="${name}-bar" role="meter" aria-valuemin="0" aria-valuemax="100"
  aria-valuenow="100" data-i18n-label="hud.${name}"><i></i></div><b data-slot="${name}">100%</b></div>`
const back = action('back', 'menu.back')

export function screens(): string {
  return `
  <section class="screen screen-boot is-active" data-screen="boot">
    ${icon('peak')}<div class="boot-bar"><i></i></div><div data-i18n="boot.loading"></div>
  </section>
  <section class="screen screen-title" data-screen="title">
    <div class="title-block">
      <div class="eyebrow" data-i18n="game.eyebrow"></div>
      <h1 aria-label="Bear Rush">BEAR<span>RUSH</span></h1>
      <nav class="title-menu" aria-label="Main menu">
        <button data-nav class="btn btn-primary" data-action="play"><i class="play"></i><span data-i18n="menu.play"></span></button>
        <div class="menu-row">
          <button data-nav class="secondary" data-action="guide">${icon('book')}<span data-i18n="controls.title"></span></button>
          <button data-nav class="secondary" data-action="settings">${icon('settings')}<span data-i18n="menu.settings"></span></button>
        </div>
      </nav>
    </div>
    <div class="quick">
      <button class="circle" data-action="sound" aria-label="Mute sound">${icon('sound')}</button>
      <button class="circle" data-action="fullscreen" aria-label="Toggle fullscreen">${icon('full')}</button>
    </div>
    <footer>
      <div class="record">${icon('medal')}<span>Personal best</span> <b class="title-best"></b></div>
      <div class="location">${icon('peak')} Northern Rockies</div>
    </footer>
  </section>
  <section class="screen screen-hud" data-screen="hud">
    <div class="hurt-vignette"></div><div class="popups" role="status"></div>
    <div class="hud-left">
      <div class="score"><b data-slot="score">0</b> points</div>
      <div class="hud-meta"><span data-slot="distance"></span><i></i><span data-slot="time"></span></div>
      <div class="variety"><span data-slot="variety"></span> foods</div>
      <div class="combo" hidden><b data-slot="combo"></b><span data-slot="countdown"></span><div><i></i></div></div>
    </div>
    <div class="hud-right">
      <button class="circle hud-pause" data-action="pause" data-i18n-label="hud.pause">${icon('pause')}</button>
      <canvas class="minimap" data-i18n-label="hud.map.label"></canvas>
      <div class="weather"><span data-slot="weather"></span></div>
    </div>
    <div class="vitals">${meter('health')}${meter('stamina')}</div>
    <div class="pace"><b data-slot="speed"></b><span data-slot="gait"></span></div>
    <div class="lead" hidden><span data-slot="target"></span><span data-slot="range"></span><i></i></div>
    <div class="guidance">
      <div class="hunt-opportunity" role="status" data-slot="hunt-ready"></div>
      <div class="tutorial-hint"></div>
    </div>
    <div class="touch">
      <button class="hunt-button" data-action="catch" data-touch="catch" data-i18n-label="controls.hunt" data-i18n="controls.huntButton"></button>
      <button class="sprint-button" data-touch="sprint" data-i18n-label="controls.sprint" data-i18n="controls.sprintButton"></button>
      <div class="touch-stick"><i></i></div>
    </div>
  </section>
  ${modal(
    'pause',
    'pause.title',
    `<p data-slot="pause-stats"></p>${foodList('caught')}<nav class="menu">
    ${action('resume', 'menu.resume', true)}
    ${action('restart', 'menu.retry')}
    ${action('guide', 'controls.title')}
    ${action('settings', 'menu.settings')}
    ${action('finish', 'menu.finish')}
  </nav>`,
  )}
  ${modal(
    'guide',
    'controls.title',
    `
    <p class="desktop-only" data-i18n="controls.desktop"></p><p class="touch-only" data-i18n="controls.touch"></p>
    <h3>Track the next meal</h3>
    <p data-i18n="controls.goal"></p>
    <p data-i18n="controls.hazards"></p>
    <h3>Food points</h3>${foodList()}
    <p>Every ${CONFIG.score.metersPerPoint} m earns a point. Catch again within ${CONFIG.score.comboWindow} seconds to build a multiplier up to ×${CONFIG.score.comboMax}. Damage breaks the streak.</p>
    <p>Each new food after the first adds ${CONFIG.score.varietyBonus} bonus points. The eighth adds ${CONFIG.score.allKindsBonus.toLocaleString('en-US')}. All food restores sprint stamina.</p>
    ${back}`,
  )}
  ${modal(
    'settings',
    'settings.title',
    `
    <fieldset><legend data-i18n="settings.audio"></legend>
      ${range('musicVolume', 'settings.ambience')}${range('sfxVolume', 'settings.effects')}${toggle('muted', 'settings.mute')}
    </fieldset>
    <fieldset><legend data-i18n="settings.display"></legend>
      <div class="setting-row"><span data-i18n="settings.quality"></span><div class="seg" data-setting="quality">
      ${['low', 'medium', 'high'].map((value) => `<button data-nav data-value="${value}" data-i18n="settings.quality.${value}"></button>`).join('')}
      </div></div>
      ${toggle('reducedMotion', 'settings.reducedMotion')}
    </fieldset>
    <p class="privacy-note" data-i18n="settings.privacy"></p>${back}`,
  )}
  ${modal(
    'results',
    'results.title',
    `
    <p class="results-message"></p><div class="results-best"></div>
    <div class="result-score"><b class="r-score"></b> points</div>
    <dl class="results-table">
      ${['collected', 'distance', 'time', 'best'].map((name) => `<div><dt data-i18n="results.${name === 'collected' ? 'food' : name}"></dt><dd class="r-${name}"></dd></div>`).join('')}
    </dl>
    <p class="breakdown"></p>${foodList('result')}
    <nav class="menu">${action('restart', 'menu.retry', true)}${action('quit', 'menu.title')}</nav>`,
  )}
  `
}
