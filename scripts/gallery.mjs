// Rebuild the README's two product screenshots and the linked video cover.
import { execFileSync } from "node:child_process"
import { mkdir, readFile } from "node:fs/promises"
import { chromium } from "@playwright/test"
import { preview } from "vite"

await mkdir(".capture", { recursive: true })
const server = await preview({ preview: { host: "127.0.0.1", port: 5178 } })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const url = server.resolvedUrls.local[0]

async function save(name, width) {
  const path = ".capture/" + name + ".png"
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path })
  execFileSync("cwebp", [
    "-q",
    "93",
    "-sharp_yuv",
    "-quiet",
    "-m",
    "5",
    "-resize",
    String(width),
    "0",
    path,
    "-o",
    "docs/media/" + name + ".webp",
  ])
}

try {
  await page.clock.install({ time: new Date(0) })
  await page.clock.pauseAt(new Date(1000))
  await page.goto(url)
  await page.waitForSelector(".server", { state: "attached" })
  await page.clock.runFor(250)
  await page.evaluate(async () => {
    for (const node of document.querySelectorAll(".rack image")) {
      const img = new Image()
      img.src = node.href.baseVal
      await img.decode()
    }
  })
  await save("cluster", 1920)
  await page.goto(url + "#two-crowns")
  await page.waitForSelector(".pending", { state: "attached" })
  await save("partition", 1920)
  await page.setViewportSize({ width: 1480, height: 610 })
  const studio = await readFile(".capture/studio.png", "base64")
  await page.evaluate(async (png) => {
    const photo = new Image()
    photo.src = "data:image/png;base64," + png
    await photo.decode()
    photo.style = "width:100%;height:100%;object-fit:cover;position:absolute;inset:0;"
    const cover = document.createElement("section")
    cover.style = "position:fixed;inset:0;padding:0;border:0;background:#102732;color:white"
    cover.appendChild(photo)
    const type = document.createElement("div")
    type.style =
      "position:absolute;inset:0;padding:105px 86px;background:linear-gradient(90deg,#0f202af7 0%,#0f202aba 28%,transparent 55%);"
    type.innerHTML =
      '<div style="font:700 125px/1 Space;letter-spacing:-10px;color:#75efc5">Quorum</div><div style="font:540 43px/1.1 Space;letter-spacing:-2px;margin:27px 0 49px">Distributed Systems<br>Playground</div><div style="display:inline-flex;gap:17px;align-items:center;color:#142c35;font:640 24px Inter;letter-spacing:-.7px;background:white;padding:18px 27px;border-radius:14px"><svg width="21" height="23" viewBox="0 0 21 23"><path fill="#152a35" d="M2 0L21 11.5L2 23Z"/></svg>Watch the demo <span style="font:500 19px Plex;color:#52686a">0:31</span></div>'
    cover.appendChild(type)
    document.body.replaceChildren(cover)
  }, studio)
  await save("poster", 1850)
} finally {
  await browser.close()
  await server.close()
}
