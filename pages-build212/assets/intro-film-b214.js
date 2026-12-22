// The short film before a race. It covers the loading and never adds a wait of its own: no black frames before its
// first picture, and it leaves as soon as the car has driven out of the picture.

/** Before this the film is black. */
const FIRST_PICTURE_S = 0.35
/** After this the film is only a dark floor. */
const LAST_PICTURE_S = 5.7
const FADE_MS = 380
/** Without a first picture by then, the loading page stays instead. */
const START_LIMIT_MS = 1500
const HARD_LIMIT_MS = 12000

export function createIntroFilm(src, prepareVideo) {
  let ready = null
  let stopCurrent = null

  const load = () => {
    const video = document.createElement('video')
    video.preload = 'auto'
    prepareVideo(video)
    // A media fragment, so the first decoded frame is already a picture.
    video.src = `${src}#t=${FIRST_PICTURE_S}`
    video.load()
    return video
  }
  const prepare = () => { ready ??= load() }

  const play = () => new Promise((resolve) => {
    stopCurrent?.()
    const video = ready ?? load()
    ready = null
    const skip = Object.assign(document.createElement('button'), { type: 'button', className: 'f1s-ghost', textContent: '跳过' })
    const root = document.createElement('div')
    root.className = 'f1s-film'
    root.append(video, skip)
    document.body.append(root)

    let isOver = false
    let hasPicture = false
    let frame = 0
    const timers = []
    const finish = () => {
      if (isOver) return
      isOver = true
      stopCurrent = null
      cancelAnimationFrame(frame)
      timers.forEach((timer) => clearTimeout(timer))
      root.classList.remove('is-shown')
      const volume = video.volume
      const from = performance.now()
      const quieten = () => {
        const left = 1 - (performance.now() - from) / FADE_MS
        if (left <= 0) { video.pause(); video.removeAttribute('src'); video.load(); root.remove(); return }
        video.volume = volume * left
        requestAnimationFrame(quieten)
      }
      if (hasPicture) quieten(); else { video.pause(); root.remove() }
      resolve()
    }
    stopCurrent = finish
    const watch = () => {
      if (!hasPicture && video.currentTime > FIRST_PICTURE_S) {
        hasPicture = true
        root.classList.add('is-shown')
      }
      if (video.currentTime >= LAST_PICTURE_S) return finish()
      frame = requestAnimationFrame(watch)
    }
    video.addEventListener('ended', finish)
    video.addEventListener('error', finish)
    skip.addEventListener('click', finish)
    timers.push(setTimeout(() => { if (!hasPicture) finish() }, START_LIMIT_MS), setTimeout(finish, HARD_LIMIT_MS))
    video.play().catch(() => {
      if (isOver) return
      video.muted = true
      video.play().catch(finish)
    })
    watch()
  })

  return { prepare, play, hide: () => stopCurrent?.() }
}
