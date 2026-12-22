// The film behind the main menu goes first. On the website all files share one connection, where a video has the lowest
// priority: next to the race files it would stand still until they have all arrived.

const LONGEST_WAIT_MS = 6000
const NEARLY_S = 0.3

/** Resolves once the film has arrived, or as soon as the player presses start and it no longer matters. */
export function filmArrived(video, startButton) {
  return new Promise((resolve) => {
    const isComplete = () => video.duration > 0 && video.buffered.length > 0
      && video.buffered.end(video.buffered.length - 1) >= video.duration - NEARLY_S
    const check = () => { if (isComplete()) finish() }
    const events = [[video, 'progress', check], [video, 'canplaythrough', check], [video, 'timeupdate', check],
      [video, 'suspend', () => { if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) finish() }],
      [video, 'error', finish], [startButton, 'click', finish]]
    const timer = setTimeout(finish, LONGEST_WAIT_MS)
    function finish() {
      clearTimeout(timer)
      for (const [target, name, listener] of events) target.removeEventListener(name, listener)
      resolve()
    }
    for (const [target, name, listener] of events) target.addEventListener(name, listener)
  })
}
