// Measure the entire JSON round trip in V8, excluding module load and DOM work.
import { bytes, twoCrowns, roundTrip } from "./wasm.mjs"
import { gzipSync } from "node:zlib"
import { strict as assert } from "node:assert"

function trial() {
  roundTrip({ op: "new", ...twoCrowns, now: 0 })
  const start = performance.now()
  let world
  for (let to = 1; to <= 2400; to++) {
    world = roundTrip({ op: "seek", to })
  }
  const elapsed = performance.now() - start
  assert.ok(world.nodes.every((n) => n.store.city === "Lima" && n.commit === 6))
  return elapsed
}
trial()
const samples = Array.from({ length: 11 }, trial).sort((a, b) => a - b)
console.log(
  "Node",
  process.version,
  "WASM bytes",
  bytes.length,
  "gzip level 9",
  gzipSync(bytes, { level: 9 }).length,
)
console.log(
  "2400 snapshots in 11 trials, ms per trial (min/median/max)",
  ...[0, 5, 10].map((i) => samples[i].toFixed(2)),
)
console.log("Median trial, µs per snapshot", ((samples[5] * 1000) / 2400).toFixed(2))
