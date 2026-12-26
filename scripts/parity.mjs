import { deepStrictEqual, ok } from "node:assert/strict"
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { roundTrip, twoCrowns } from "./wasm.mjs"

// Deliberately drive the supervisor without the wall-clock bridge. One JSON
// request must produce exactly one snapshot, including after a worker restarts.
const tape = [
  ...twoCrowns.tape,
  { at: 760, action: { type: "destroy" } },
  { at: 1200, action: { type: "network", loss: 30, latency: 275 } },
  { at: 1400, action: { type: "power", node: 1 } },
  { at: 1560, action: { type: "heal" } },
]
roundTrip({ op: "new", seed: twoCrowns.seed, mode: twoCrowns.mode, now: 0, head: 0, tape: [] })
const pool = spawn("target/release/replica", [], { stdio: ["pipe", "pipe", "inherit"] })
const replies = createInterface({ input: pool.stdout })[Symbol.asyncIterator]()
let comparisons = 0

async function compare(command, input) {
  const wasm = roundTrip(command)
  pool.stdin.write(input + "\n")
  const reply = await replies.next()
  ok(!reply.done, "Replica supervisor stopped before finishing the trace")
  const { state, pids } = JSON.parse(reply.value)
  deepStrictEqual(state, wasm, "Worlds diverged at tick " + wasm.now + " after " + input)
  deepStrictEqual(
    pids.map(Boolean),
    wasm.nodes.map((n) => n.up),
  )
  comparisons++
}

try {
  for (let to = 1; to <= 1900; to++) {
    await compare({ op: "seek", to }, "tick")
    for (const { at, action } of tape) {
      if (at === to) await compare({ op: "act", action }, JSON.stringify(action))
    }
  }
  console.log(comparisons + " matching WASM and native process snapshots")
} finally {
  pool.stdin.end()
}
