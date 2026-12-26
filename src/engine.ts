import twoCrowns from "./two-crowns.json"

export const protocols = {
  raft: "Raft consensus",
  clocks: "Logical clocks",
  gossip: "Gossip protocol",
  atomic: "Two-phase commit",
} as const
export type Mode = keyof typeof protocols
export const ids = [0, 1, 2, 3, 4]
export type Entry = { term: number; key: string; value: string }
export type Replica = {
  id: number
  up: boolean
  term: number
  role: "Leader" | "Candidate" | "Follower"
  voted: number | null
  log: Entry[]
  commit: number
  store: Record<string, string>
  deadline: number
  lamport: number
  vector: number[]
  version: number
  tx: { id: number; phase: string; yes: boolean[]; seen: boolean[] }
}
export type Packet = {
  id: number
  from: number
  to: number
  start: number
  end: number
  rpc: { kind: string; term?: number; entries?: Entry[]; [key: string]: unknown }
  lamport: number
  vector: number[]
  status: string
}
export type Note = { at: number; kind: string; text: string; why: string }
export type World = {
  now: number
  mode: Mode
  nodes: Replica[]
  cut: boolean[][]
  latency: number
  loss: number
  packets: Packet[]
  recent: Packet[]
  events: Note[]
  sent: number
  dropped: number
  recovery: number | null
}
export type Action =
  | { type: "power" | "isolate" | "local"; node: number }
  | { type: "cut"; a: number; b: number }
  | { type: "network"; latency: number; loss: number }
  | { type: "heal" | "destroy" | "spread" }
  | { type: "write"; node: number; key: string; value: string }
  | { type: "send"; node: number; to: number }
  | { type: "begin"; reject: number | null }

type Recording = {
  seed: number
  mode: Mode
  now: number
  head: number
  tape: { at: number; action: Action }[]
}
export type View = {
  w: World
  head: number
  seed: number
  playing: boolean
  speed: number
  pids?: (number | null)[]
  error?: string
}
export const local = new URLSearchParams(location.search).has("local")
export const limit = 72000
export const time = (t: number) =>
  Math.floor(t / 2400)
    .toString()
    .padStart(2, "0") +
  ":" +
  ((t % 2400) / 40).toFixed(2).padStart(5, "0")
export const leader = (w: World) =>
  w.nodes.filter((n) => n.up && n.role === "Leader").sort((a, b) => b.term - a.term)[0]
export const fault = (w: World) =>
  w.nodes.some((n) => !n.up) ||
  w.cut.some((row) => row.includes(true)) ||
  w.loss > 0 ||
  w.latency !== 150 ||
  w.recovery !== null
export const equivalent = (w: World) =>
  w.nodes.every(
    (n) =>
      n.up &&
      n.commit > 0 &&
      n.commit === w.nodes[0].commit &&
      n.commit === n.log.length &&
      JSON.stringify(n.log) === JSON.stringify(w.nodes[0].log),
  )
export const role = (w: World, n: Replica) =>
  !n.up
    ? "Offline"
    : {
        raft: n.role,
        clocks: "L = " + n.lamport,
        gossip: n.version ? "v" + n.version : "Waiting",
        atomic: n.id === 0 ? "Coordinator" : n.tx.phase,
      }[w.mode]

type Exports = {
  memory: WebAssembly.Memory
  reserve: (n: number) => number
  execute: () => number
  output: () => number
}
let wasm: Exports
const encoder = new TextEncoder(),
  decoder = new TextDecoder()
function call<T = World>(data: object): T {
  const b = encoder.encode(JSON.stringify(data))
  const ptr = wasm.reserve(b.length)
  new Uint8Array(wasm.memory.buffer, ptr, b.length).set(b)
  const size = wasm.execute()
  if (!size) throw new Error("Invalid recording")
  return JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.output(), size)))
}

const opening = (mode: Mode, seed: number): Recording => {
  const warm = mode === "raft" && seed === 2
  const now = warm ? 238 : 0
  return {
    seed,
    mode,
    now,
    head: now,
    tape: warm
      ? [
          ["city", "Oslo"],
          ["temp", "18"],
          ["sky", "clear"],
        ].map(([key, value], i) => ({
          at: 124 + i * 34,
          action: { type: "write", node: 0, key, value },
        }))
      : [],
  }
}
let view: View
const listeners = new Set<() => void>()
function update(patch: Partial<View>) {
  view = { ...view, ...patch }
  listeners.forEach((fn) => fn())
}
export const snapshot = () => view
export function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
function load(record: Recording, playing: boolean) {
  const w = call({ ...record, op: "new" })
  update({ w, head: record.head, seed: record.seed, speed: 1, playing, error: undefined })
}
export function reset(mode = view.w.mode, seed = view.seed) {
  if (local) return
  history.replaceState(null, "", location.pathname)
  load(opening(mode, seed), true)
}
export function seek(t: number, playing = false) {
  if (local) return
  const to = Math.max(0, Math.min(limit, Math.round(t)))
  update({ w: call({ op: "seek", to }), head: Math.max(view.head, to), playing: playing && to < limit })
}
export function toggle() {
  if (!local) {
    if (view.w.now === limit) seek(0, true)
    else update({ playing: !view.playing })
  }
}
export function speed(value: number) {
  update({ speed: value })
}
export function act(action: Action) {
  if (local) {
    void fetch("/cluster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    })
      .then((response) => {
        if (!response.ok) update({ error: "The local cluster declined the command." })
      })
      .catch(() => update({ error: "Cannot reach the local cluster." }))
    return
  }
  if (call<Recording["tape"]>({ op: "tape" }).filter((t) => t.at <= view.w.now).length >= 256) {
    update({ error: "Recording full. Share it or reset to record more actions." })
    return
  }
  update({ w: call({ op: "act", action }), head: view.w.now })
}
export function share() {
  const { w, head, seed } = view
  const bytes = encoder.encode(
    JSON.stringify({ seed, mode: w.mode, now: w.now, head, tape: call({ op: "tape" }) }),
  )
  return (
    location.origin +
    location.pathname +
    "#v1=" +
    btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(""))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
  )
}
export function clearError() {
  update({ error: undefined })
}
export async function initialize() {
  if (local) {
    await new Promise<void>((resolve, reject) => {
      const feed = new EventSource("/cluster")
      feed.onmessage = (e) => {
        const { state, pids } = JSON.parse(e.data)
        update({ w: state, pids, head: state.now, speed: 1, seed: 2, playing: true, error: undefined })
        resolve()
      }
      feed.onerror = () => {
        if (!view) {
          feed.close()
          reject(new Error("Start npm run local and open the URL it prints."))
        } else update({ error: "Local supervisor disconnected. Reconnecting…" })
      }
    })
    return
  }
  const bytes = await (await fetch(import.meta.env.BASE_URL + "engine.wasm")).arrayBuffer()
  wasm = (await WebAssembly.instantiate(bytes)).instance.exports as unknown as Exports
  const readHash = () => {
    if (location.hash === "#two-crowns") return load(twoCrowns as Recording, false)
    if (!location.hash.startsWith("#v1=")) {
      return load(opening("raft", 2), !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    }
    try {
      if (location.hash.length > 170000) throw Error()
      const raw = atob(location.hash.slice(4).replaceAll("-", "+").replaceAll("_", "/"))
      const data = JSON.parse(decoder.decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))))
      load(data, false)
    } catch {
      load(opening("raft", 2), false)
      update({ error: "This recording is invalid. The opening scene has been restored." })
    }
  }
  readHash()
  window.addEventListener("hashchange", readHash)
  let previous = performance.now(),
    fraction = 0
  const frame = (now: number) => {
    if (view.playing && !document.hidden) {
      fraction += (Math.min(150, now - previous) * view.speed) / 25
      if (fraction >= 1) {
        seek(view.w.now + Math.floor(fraction), true)
        fraction %= 1
      }
    }
    previous = now
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
