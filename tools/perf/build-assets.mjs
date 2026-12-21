// Rebuilds every slimmed game asset from the original (build 212) assets folder.
// usage: node build-assets.mjs --modules=<dir with node_modules> --src=<original assets dir> --out=pages-build212/assets [--only=regex]
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const opts = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split(/=(.*)/s)))
const sharp = createRequire(`${opts.modules}/`)('sharp')
const here = dirname(fileURLToPath(import.meta.url))
const only = new RegExp(opts.only ?? '.')
const BUILD = 'b213'
const SKY_WIDTH = 2048
const SKY_HEIGHT = 1024

const TRACK = ['--baseError=0.015', '--sceneryError=0.4', '--triangles=180000', '--uvBits=15', '--quality=65']
const GARAGE_CAR = ['--kind=car', '--sceneryError=0.002', '--normalWeight=1', '--maxTex=1024', '--quality=80', '--uvBits=14']
const RACE_CAR = ['--kind=car', '--sceneryError=0.006', '--normalWeight=0.6', '--maxTex=512', '--quality=75', '--uvBits=13', '--join=1']
// The build 212 file shows an event logo on every trackside board and white lawns. These are the pictures made by the author of the track.
const SHANGHAI_PICTURES = join(here, 'shanghai-pictures')
const FOM = 'f1_2026_fom-nyu-purple-color-only-n0JNb3Cj.glb'
const FERRARI = '2022_ferrari_f1-75 (1)-optimized 2-B14Xeakp.glb'
const MODELS = {
  'track-shanghai': ['shanghai-standard-ai-creator-144-build209.glb', [...TRACK, '--quality=80', `--corrections=${SHANGHAI_PICTURES}`]],
  'track-spa': ['spa-francorchamps-2022-meshopt-204.glb', TRACK],
  'track-suzuka': ['suzuka-2001-meshopt-204.glb', TRACK],
  'track-bahrain': ['bahrain-meshopt-204.glb', TRACK],
  'track-yas-marina': ['yas-marina-2021-meshopt-204.glb', TRACK],
  'track-barcelona': ['barcelona-catalunya-2023-v157-meshopt-204.glb', TRACK],
  'track-marina-bay': ['marina-bay-street-circuit-meshopt-204.glb', TRACK],
  'track-red-bull-ring': ['red-bull-ring-2025-meshopt-204.glb', TRACK],
  'car-fom': [FOM, GARAGE_CAR],
  'car-fom-race': [FOM, RACE_CAR],
  'car-redbull': ['RB19_REDBULL.opt-DZ2VNFy9.glb', GARAGE_CAR],
  'car-redbull-race': ['RB19_REDBULL.race-BuiF8Yu6.glb', RACE_CAR],
  'car-ferrari': [FERRARI, GARAGE_CAR],
  'car-ferrari-race': [FERRARI, RACE_CAR],
  // The W15 wheels are found by connected component at runtime: keep every triangle.
  'car-mercedes': ['amg_f1_w15_2024__www.vecarz.com-optimized 2-BZk8s6Q3.glb', [...GARAGE_CAR, '--simplify=off']],
  'car-mercedes-race': ['Mercedes_W13.race-Cbp9vsSy.glb', RACE_CAR],
}
const IMAGES = {
  'saber-start': ['saber-start-Cr2uVh-e.png', 320], 'saber-coin': ['saber-coin-BmfiZLqG.png', 640],
  'saber-boost': ['saber-boost-2Z8t2UQQ.png', 640], 'saber-finish': ['saber-finish-CCKVnxh9.png', 640],
  'driver-hamilton': ['LouisHamilton-BXvq7W6H.png', 848], 'driver-antonelli': ['KimiAntonelli-DuAwiI0b.png', 768],
  'driver-verstappen': ['MaxVerstappen-CMvhe6fC.png', 848],
  ...Object.fromEntries(['austria', 'bahrain', 'barcelona', 'marina', 'shanghai', 'spa', 'suzuka', 'yas']
    .flatMap((name) => [
      [`track-landmarks/${name}`, [`track-landmarks/${name}.jpg`, 520]],
      [`track-landmarks/${name}-wide`, [`track-landmarks/${name}.jpg`, 1280]],
    ])),
}
const FFMPEG = {
  [`home-${BUILD}.mp4`]: ['formula-ti-home-background.mp4', ['-an', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']],
  [`race-song-${BUILD}.mp3`]: ['Don Toliver - Lose My Mind (feat. Doja Cat) _From F1® The Movie_ _Official Audio_-CLtLhGYF.mp3', ['-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k']],
  [`lion-song-${BUILD}.mp3`]: ['lion-super-affection-instrumental-Bd2t5h6d.mp3', ['-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k']],
}

const wanted = (name) => only.test(name)
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
mkdirSync(join(opts.out, 'track-landmarks'), { recursive: true })

for (const [name, [file, flags]] of Object.entries(MODELS)) {
  if (!wanted(name)) continue
  process.stdout.write(execFileSync('node', [join(here, 'optimize-glb.mjs'), `--modules=${opts.modules}`,
    `--in=${join(opts.src, file)}`, `--out=${join(opts.out, `${name}-${BUILD}.glb`)}`,
    ...(name.startsWith('track-') ? [`--detail=${join(opts.out, `${name}-detail-${BUILD}.glb`)}`] : []), ...flags], { stdio: ['ignore', 'pipe', 'inherit'] })
    .toString().split('\n').filter((line) => /bytes=|replaced/.test(line)).join('\n') + '\n')
}
for (const [name, [file, width]] of Object.entries(IMAGES)) {
  if (!wanted(name)) continue
  const { size } = await sharp(join(opts.src, file)).rotate().resize({ width, withoutEnlargement: true })
    .webp({ quality: 76, effort: 6 }).toFile(join(opts.out, `${name}-${BUILD}.webp`))
  console.log(name, size)
}
if (wanted('home-poster')) {
  const frame = join(opts.out, 'home-poster.png')
  ffmpeg('-i', join(opts.src, 'formula-ti-home-background.mp4'), '-frames:v', '1', frame)
  await sharp(frame).webp({ quality: 70, effort: 6 }).toFile(join(opts.out, `home-poster-${BUILD}.webp`))
  rmSync(frame)
}
if (wanted('sky')) {
  // The source .hdr never exceeds 1.0, so an sRGB WebP holds the same sky.
  const rawFile = join(opts.out, 'sky.raw')
  ffmpeg('-i', join(opts.src, 'Cloudymorning2k-D7ftO7ni.hdr'), '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', rawFile)
  const raw = readFileSync(rawFile)
  rmSync(rawFile)
  const planes = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const pixels = SKY_WIDTH * SKY_HEIGHT
  const toSrgb = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  const PLANE_OF_CHANNEL = [2, 0, 1]
  const rgb = Uint8Array.from({ length: pixels * 3 }, (_, i) => toSrgb(planes[PLANE_OF_CHANNEL[i % 3] * pixels + Math.floor(i / 3)]))
  const { size } = await sharp(rgb, { raw: { width: SKY_WIDTH, height: SKY_HEIGHT, channels: 3 } })
    .webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(join(opts.out, `sky-${BUILD}.webp`))
  console.log('sky', size)
}
for (const [name, [file, flags]] of Object.entries(FFMPEG)) if (wanted(name)) ffmpeg('-i', join(opts.src, file), ...flags, join(opts.out, name))
