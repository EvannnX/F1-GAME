// Styles of the car-selection screen.
export const GARAGE_CSS = `
.f1s-garage {
  --edge: clamp(24px, 4.6vw, 72px);
  --base: max(30px, calc(env(safe-area-inset-bottom) + 20px));
  --ink: #f4f6fa;
  --quiet: rgba(226, 232, 242, .62);
  --glass: rgba(15, 17, 22, .62);
  --hair: rgba(255, 255, 255, .14);
  --red: #d41222;
  position: fixed;
  inset: 0;
  z-index: 460;
  overflow: hidden;
  background: #050607;
  color: var(--ink);
  font-family: Inter, "Helvetica Neue", "PingFang SC", Arial, sans-serif;
  isolation: isolate;
}
.f1s-garage__canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; }
.f1s-garage__canvas:active { cursor: grabbing; }
.f1s-garage__canvas canvas { display: block; width: 100%; height: 100%; }
/* Darkens the edges so the text stays readable over the scene. */
.f1s-garage__canvas::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(4, 5, 7, .4), rgba(4, 5, 7, 0) 18%),
    linear-gradient(0deg, rgba(4, 5, 7, .8), rgba(4, 5, 7, 0) 34%);
}
.f1s-garage__topline { display: none; }
.f1s-garage .f1s-page-back {
  top: 28px;
  left: var(--edge);
  width: 46px;
  height: 46px;
  border: 1px solid var(--hair);
  border-radius: 4px;
  background: var(--glass);
  box-shadow: none;
}
.f1s-garage .f1s-page-back::before { font-size: 34px; }
.f1s-garage .f1s-page-back:hover,
.f1s-garage .f1s-page-back:focus-visible { background: rgba(255, 255, 255, .16); border-color: rgba(255, 255, 255, .5); transform: none; }
.f1s-garage__heading {
  position: absolute;
  z-index: 2;
  top: 28px;
  left: calc(var(--edge) + 64px);
  display: flex;
  height: 46px;
  align-items: center;
  font-size: 17px;
  font-weight: 700;
}
.f1s-garage__mode-switch {
  position: absolute;
  z-index: 5;
  top: 24px;
  right: var(--edge);
  display: flex;
  padding: 4px;
  border: 1px solid var(--hair);
  border-radius: 6px;
  background: rgba(9, 10, 13, .78);
}
.f1s-garage__mode {
  padding: 8px 18px;
  border: 0;
  border-radius: 3px;
  background: none;
  color: var(--quiet);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: color .16s ease, background .16s ease;
}
.f1s-garage__mode small { display: block; margin-top: 4px; font-size: 11px; font-weight: 500; opacity: .8; }
.f1s-garage__mode:hover { color: var(--ink); }
.f1s-garage__mode.is-active { background: var(--red); color: #fff; }
.f1s-garage__mode[data-mode="fun"].is-active { background: #f0a31c; color: #14100a; }
.f1s-garage__identity {
  position: absolute;
  z-index: 2;
  bottom: calc(var(--base) + 112px);
  left: var(--edge);
  width: min(560px, 46vw);
  pointer-events: none;
}
.f1s-garage__team { color: var(--quiet); font-size: 15px; font-weight: 600; }
.f1s-garage__name {
  margin-top: 8px;
  font-size: clamp(28px, 3.5vw, 50px);
  font-weight: 800;
  line-height: 1.04;
  letter-spacing: -.02em;
  text-wrap: balance;
}
.f1s-garage__model { margin-top: 12px; color: var(--quiet); font-size: 15px; font-weight: 500; }
.f1s-garage__team:empty, .f1s-garage__model:empty { display: none; }
.f1s-garage__arrow {
  position: absolute;
  z-index: 3;
  top: 54%;
  display: grid;
  width: 52px;
  height: 84px;
  place-items: center;
  border: 1px solid var(--hair);
  border-radius: 4px;
  background: var(--glass);
  color: var(--ink);
  font: 300 46px/1 Arial, sans-serif;
  cursor: pointer;
  transform: translateY(-50%);
  transition: background .16s ease, border-color .16s ease;
}
.f1s-garage__arrow:hover { background: rgba(255, 255, 255, .16); border-color: rgba(255, 255, 255, .5); }
.f1s-garage__arrow--prev { left: var(--edge); }
.f1s-garage__arrow--next { right: var(--edge); }
.f1s-garage__arrow span { transform: translateY(-4px); }
.f1s-garage button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.f1s-garage__liveries {
  position: absolute;
  z-index: 4;
  left: var(--edge);
  bottom: var(--base);
  display: grid;
  grid-template-columns: repeat(4, minmax(104px, 1fr));
  width: min(540px, 48vw);
  gap: 8px;
}
.f1s-garage__liveries[hidden] { display: none !important; }
.f1s-garage__colors { grid-template-columns: repeat(5, minmax(96px, 1fr)); width: min(620px, 54vw); }
.f1s-garage__livery {
  display: flex;
  min-width: 0;
  height: 40px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  border: 1px solid var(--hair);
  border-radius: 4px;
  background: var(--glass);
  color: rgba(236, 240, 247, .82);
  font: 600 12px/1 Inter, "Helvetica Neue", "PingFang SC", Arial, sans-serif;
  cursor: pointer;
  transition: background .16s ease, border-color .16s ease;
}
.f1s-garage__livery:hover { border-color: rgba(255, 255, 255, .5); }
.f1s-garage__livery.is-active { border-color: #fff; background: rgba(255, 255, 255, .14); color: #fff; }
.f1s-garage__livery-swatch {
  flex: 0 0 auto;
  width: 26px;
  height: 14px;
  border-radius: 2px;
  background: linear-gradient(105deg, var(--livery-primary) 0 46%, var(--livery-accent-a) 46% 73%, var(--livery-accent-b) 73%);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, .3);
}
.f1s-garage__livery-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.f1s-garage__diy {
  position: absolute;
  z-index: 4;
  left: var(--edge);
  bottom: var(--base);
  display: flex;
  align-items: center;
  gap: 12px;
}
.f1s-garage__diy[hidden] { display: none; }
.f1s-garage__upload,
.f1s-garage__clear-logo {
  min-height: 46px;
  padding: 0 20px;
  border: 1px solid var(--hair);
  border-radius: 4px;
  background: var(--glass);
  color: var(--ink);
  font: 700 14px/1 Inter, "Helvetica Neue", "PingFang SC", Arial, sans-serif;
  cursor: pointer;
}
.f1s-garage__upload { border-color: #fff; background: #f4f6fa; color: #101216; }
.f1s-garage__clear-logo:hover { border-color: rgba(255, 255, 255, .5); }
.f1s-garage__logo-status { max-width: 170px; color: var(--quiet); font-size: 13px; }
.f1s-garage__logo-preview { width: 46px; height: 46px; border: 1px solid var(--hair); border-radius: 4px; background: #1b1e24; object-fit: cover; }
.f1s-garage__footer {
  position: absolute;
  z-index: 3;
  right: var(--edge);
  bottom: var(--base);
  display: flex;
  align-items: center;
  gap: 24px;
}
.f1s-garage__count { color: var(--quiet); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
.f1s-garage__continue {
  position: relative;
  min-width: 270px;
  min-height: 64px;
  padding: 0 60px 0 30px;
  border: 0;
  border-radius: 4px;
  background: var(--red);
  color: #fff;
  font: 800 20px/1 Inter, "Helvetica Neue", "PingFang SC", Arial, sans-serif;
  text-align: left;
  cursor: pointer;
  transition: background .16s ease;
}
.f1s-garage__continue::after { content: '›'; position: absolute; top: 50%; right: 26px; font: 300 38px/1 Arial, sans-serif; transform: translateY(-56%); }
.f1s-garage__continue:hover { background: #ee2234; }
.f1s-garage--leaving { opacity: 0; pointer-events: none; transition: opacity .28s ease; }
.f1s-garage--capture > :not(.f1s-garage__canvas), .f1s-garage--capture .f1s-garage__canvas::after { display: none; }
@media (max-height: 620px) {
  .f1s-garage { --edge: max(18px, env(safe-area-inset-left)); --base: max(14px, env(safe-area-inset-bottom)); }
  .f1s-garage .f1s-page-back { top: 14px; width: 42px; height: 42px; }
  .f1s-garage__heading { top: 14px; left: calc(var(--edge) + 56px); height: 42px; font-size: 15px; }
  .f1s-garage__mode-switch { top: 12px; }
  .f1s-garage__mode { padding: 8px 12px; font-size: 13px; }
  .f1s-garage__mode small { display: none; }
  .f1s-garage__identity { bottom: calc(var(--base) + 60px); width: min(330px, 42vw); }
  .f1s-garage__team { font-size: 12px; }
  .f1s-garage__name { margin-top: 4px; font-size: 25px; }
  .f1s-garage__model { margin-top: 6px; font-size: 12px; }
  .f1s-garage__arrow { top: 43%; width: 44px; height: 64px; font-size: 36px; }
  .f1s-garage__continue { min-width: 190px; min-height: 52px; padding: 0 46px 0 22px; font-size: 17px; }
  .f1s-garage__continue::after { right: 18px; }
  .f1s-garage__count { font-size: 12px; }
  .f1s-garage__upload, .f1s-garage__clear-logo { min-height: 42px; padding: 0 14px; font-size: 13px; }
  .f1s-garage__logo-status { display: none; }
}
@media (max-width: 900px) {
  .f1s-garage__liveries {
    right: 0;
    bottom: calc(var(--base) + 70px);
    display: flex;
    width: auto;
    overflow-x: auto;
    padding: 2px var(--edge) 2px 0;
    scrollbar-width: none;
  }
  .f1s-garage__liveries::-webkit-scrollbar { display: none; }
  .f1s-garage__livery { flex: 0 0 112px; }
  .f1s-garage__identity { bottom: calc(var(--base) + 126px); }
}
/* Phones held sideways: one scrolling row of colours beside the confirm button. */
@media (max-height: 620px) {
  .f1s-garage__liveries {
    right: auto;
    bottom: calc(var(--base) + 7px);
    display: flex;
    width: calc(100vw - 2 * var(--edge) - 322px);
    gap: 6px;
    overflow-x: auto;
    padding: 2px 24px 2px 0;
    scrollbar-width: none;
    -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent);
    mask-image: linear-gradient(90deg, #000 calc(100% - 28px), transparent);
  }
  .f1s-garage__liveries::-webkit-scrollbar { display: none; }
  .f1s-garage__livery { flex: 0 0 102px; height: 36px; padding: 0 9px; gap: 7px; font-size: 11px; }
  .f1s-garage__identity { bottom: calc(var(--base) + 60px); }
}
@media (max-width: 620px) {
  .f1s-garage__heading { display: none; }
  .f1s-garage__mode small { display: none; }
  .f1s-garage__identity { width: auto; right: var(--edge); }
  .f1s-garage__diy { bottom: calc(var(--base) + 80px); }
  .f1s-garage__footer { left: var(--edge); justify-content: space-between; }
  .f1s-garage__continue { min-width: 190px; }
}
@media (prefers-reduced-motion: reduce) {
  .f1s-garage *, .f1s-garage--leaving { transition: none; }
}
`
