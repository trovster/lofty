import { ColorManagement } from 'three'
import './style.css'
import { Game } from './game/Game.ts'
import { TIMES } from './game/Palette.ts'

// Full height on the iPhone home screen: see the trovster-games skill.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}

// Colours are mixed like paint, so what's written in the code is what's on the screen.
ColorManagement.enabled = false

// ?location=provence, ?seed=7 picks where you start, ?time=dusk holds the time of day, ?height=80 starts in the air, ?balloon=2 and ?stats.
const params = new URLSearchParams(location.search), app = document.getElementById('app')!, splash = document.getElementById('splash')!
const number = (key: string, low: number, high: number) => { const v = params.get(key); return v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.min(high, Math.max(low, Number(v))) : undefined }
try {
  const game = new Game(app, {
    location: params.get('location') ?? undefined, seed: number('seed', 0, 2 ** 31) ?? Math.floor(Math.random() * 2 ** 31),
    time: TIMES.find(t => t === params.get('time')), height: number('height', 0, 550), balloon: number('balloon', 0, 11), stats: params.has('stats'),
  })
  if (import.meta.env.DEV) Object.assign(window, { game })
  if (import.meta.hot) import.meta.hot.dispose(() => game.dispose())
} catch (error) {
  app.dataset.state = 'failed'
  splash.append(Object.assign(document.createElement('p'), { textContent: 'Lofty needs WebGL. Turn on graphics acceleration and reload to fly.' }))
  console.error(error)
}

// Offline: sw.js (emitted by the build) stores the whole game. It needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
