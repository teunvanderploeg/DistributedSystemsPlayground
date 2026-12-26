// CLI adapter used by the timing and consistency checks.
import { readFile } from "node:fs/promises"

export const bytes = await readFile("public/engine.wasm")
export const twoCrowns = JSON.parse(await readFile("src/two-crowns.json", "utf8"))
const {
  instance: { exports: engine },
} = await WebAssembly.instantiate(bytes)
const encoder = new TextEncoder()
const decoder = new TextDecoder()
export function roundTrip(command) {
  const b = encoder.encode(JSON.stringify(command))
  const ptr = engine.reserve(b.length)
  new Uint8Array(engine.memory.buffer, ptr, b.length).set(b)
  const length = engine.execute()
  return JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer, engine.output(), length)))
}
