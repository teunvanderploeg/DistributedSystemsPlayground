import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Copy,
  Cpu,
  Play,
  SquareTerminal,
  Trophy,
  X,
} from "lucide-react"
import { equivalent, leader, local, protocols, share, type Mode, type View, type World } from "./engine"

export type Modal = "guide" | "challenges" | "share" | "runtime" | "reset" | null
const lessons: Record<Mode, [string, string][]> = {
  raft: [
    [
      "Why does N1 have a crown?",
      "It won votes from at least three of the five nodes in its term. Every follower waits a random interval for a heartbeat. When the timer expires, it increases its term and starts an election.",
    ],
    [
      "Can two nodes wear crowns?",
      "Yes, in different terms. Isolate the leader and let the other four elect a successor. The old leader cannot commit alone. Once it hears about a higher term it steps down.",
    ],
    [
      "When is a write safe?",
      "Send a key and value. Gold cells are pending. To advance commitment, a leader needs three copies of an entry from its current term. Earlier entries become committed with it. Select a server to see its applied store.",
    ],
    [
      "What are the moving arrows?",
      "Mint carries heartbeats, gold carries log entries, blue acknowledges replication and purple represents votes. Pause and select one, or use Messages to inspect recent traffic.",
    ],
  ],
  clocks: [
    [
      "Lamport time",
      "Each event increments a counter. On receipt, the receiver takes the larger of its counter and the incoming value, then adds one. Causally earlier events have smaller counters. A smaller counter alone cannot prove causality.",
    ],
    [
      "Vector time",
      "Each node increments its own slot. Receiving a message first takes the maximum of each pair of slots. One vector precedes another if no slot is greater and at least one is smaller.",
    ],
    [
      "Try it",
      "Create a local event on N1 and another on N2. Compare them, then send from N1 to N2. The receive event now includes both histories.",
    ],
  ],
  gossip: [
    [
      "Random push",
      "Publish at N1. Each informed replica chooses one peer per round. It sends its latest version even if that peer already knows it.",
    ],
    [
      "Eventual convergence",
      "Isolate N5, publish twice and heal. It can skip a version and still catch up. Dissemination offers no majority agreement or bounded delivery time.",
    ],
  ],
  atomic: [
    [
      "Prepare",
      "N1 coordinates four participants. A yes vote reserves resources until a decision arrives. Unlike Raft, a majority cannot authorize commitment.",
    ],
    [
      "Decide",
      "All yes votes permit commit. Any no forces abort. The coordinator records the outcome and retries delivery until all participants acknowledge it.",
    ],
    [
      "Try blocking",
      "Isolate N5 before beginning a vote. Watch the others remain prepared. Heal to release them. A stopped coordinator can also block progress until recovery.",
    ],
  ],
}
export const challenges: { name: string; mode: Mode; steps: [string, (w: World) => boolean][] }[] = [
  {
    name: "Two crowns, one history",
    mode: "raft",
    steps: [
      [
        "Isolate N1 and wait for a second crown.",
        (w) => w.nodes[0].role === "Leader" && w.nodes.some((n) => n.id !== 0 && n.role === "Leader"),
      ],
      [
        "Send a write to the new leader and wait for a commit.",
        (w) =>
          !!leader(w)
            ?.log.slice(4, leader(w)?.commit)
            .some((e) => e.key),
      ],
      [
        "Heal the network and match all five logs.",
        (w) => equivalent(w) && w.nodes[0].role === "Follower" && !w.cut.flat().includes(true),
      ],
    ],
  },
  {
    name: "A hard restart",
    mode: "raft",
    steps: [
      ["Destroy the cluster.", (w) => w.nodes.every((n) => !n.up)],
      [
        "Wait for recovery and a new committed term.",
        (w) => equivalent(w) && w.nodes.every((n) => n.term > 1 && n.store.city === "Oslo"),
      ],
    ],
  },
  {
    name: "Race the clock",
    mode: "clocks",
    steps: [
      [
        "Create a local event on N1, then choose N2 as From and do the same.",
        (w) => w.nodes[0].vector[0] > 0 && w.nodes[1].vector[1] > 0 && w.nodes[1].vector[0] === 0,
      ],
      ["Send from N1 to N2 to merge their histories.", (w) => w.nodes[1].vector[0] > 0],
    ],
  },
  {
    name: "The missing vote",
    mode: "atomic",
    steps: [
      [
        "Select N5, isolate it and begin a vote.",
        (w) => w.nodes[1].tx.phase === "Prepared" && w.cut[4][0],
      ],
      [
        "Heal and wait for all four participants to commit.",
        (w) => w.nodes.every((n) => n.tx.phase === "Committed"),
      ],
    ],
  },
]
export function Mission({ index, w, close }: { index: number; w: World; close: () => void }) {
  const [step, advance] = useState(0)
  const mission = challenges[index]
  const current = mission.steps[step]
  useEffect(() => {
    if (current?.[1](w)) advance(step + 1)
  }, [w, current, step])
  return (
    <div className={"mission" + (!current ? " success" : "")} role="status">
      {current ? <Trophy /> : <BadgeCheck />}
      <span>
        <b>{current ? step + 1 + " / " + mission.steps.length : "Complete"}</b>{" "}
        {current?.[0] ?? mission.name}
      </span>
      <button title="Close challenge" onClick={close}>
        <X size={15} />
      </button>
    </div>
  )
}
function Dialog({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <h2>
          {title}
          <button title="Close" onClick={close}>
            <X />
          </button>
        </h2>
        {children}
      </div>
    </dialog>
  )
}
function Share() {
  const [url] = useState(share)
  const [copied, set] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  return (
    <>
      <p>
        Open this link to resume from the current frame. The seed, recorded actions and future timeline
        travel in the URL, including any keys and values you entered.
      </p>
      <input
        ref={box}
        value={url}
        readOnly
        aria-label="Scenario link"
        onFocus={(e) => e.target.select()}
      />
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            set(true)
          } catch {
            box.current?.focus()
            box.current?.select()
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy link"}
      </button>
    </>
  )
}

export function LessonDialog({
  modal,
  view,
  close,
  start,
  change,
}: {
  modal: NonNullable<Modal>
  view: View
  close: () => void
  start: (i: number) => void
  change: (mode: Mode, seed: number) => void
}) {
  const { w } = view
  const [seed, setSeed] = useState(String(view.seed))
  const title = {
    guide: protocols[w.mode] + " guide",
    share: "Share scenario",
    challenges: "Guided challenges",
    runtime: "Choose a runtime",
    reset: "Reset simulation",
  }[modal]
  return (
    <Dialog title={title} close={close}>
      {modal === "guide" && (
        <>
          {lessons[w.mode].map(([heading, text]) => (
            <div key={heading}>
              <h3>{heading}</h3>
              <p>{text}</p>
            </div>
          ))}
          <h3>Hands on</h3>
          <p>
            Drag across cables to cut or restore links. You can also select a server and toggle its
            direct links using the keyboard. Click an event for an explanation.
          </p>
          {!local && (
            <p>
              Space pauses, the arrow keys step 25 ms and the timeline rewinds. Acting in the past
              replaces the future. Reset after 30 simulated minutes or 256 inputs.
            </p>
          )}
        </>
      )}
      {modal === "share" && <Share />}
      {modal === "challenges" && (
        <>
          <p>Starting a challenge resets the simulation. Each step checks the live cluster.</p>
          {challenges.map((c, i) => (
            <button key={c.name} className="lesson" onClick={() => start(i)}>
              <Trophy />
              <span>
                {c.name}
                <small>
                  {protocols[c.mode]} · {c.steps.length} steps
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      {modal === "runtime" && (
        <>
          <h3>
            <Cpu />
            Browser simulation {local ? "" : "· active"}
          </h3>
          <p>
            Rust runs in WebAssembly. A seeded scheduler reproduces packet delivery, elections and
            faults. Pause, branch, share and replay any lab.
          </p>
          {local && <a href="./">Open browser simulation</a>}
          <h3>
            <SquareTerminal />
            Five local processes {local ? "· active" : ""}
          </h3>
          <p>
            Each Raft node runs in a separate Rust process. A supervisor relays packets and restores
            workers from in-memory snapshots. Local tabs share one cluster. Replay, time controls and
            other protocols are browser-only.
          </p>
          {!local && (
            <>
              <p>From a checkout, run this after npm ci and open the printed address.</p>
              <pre>npm run local</pre>
            </>
          )}
          {local && (
            <pre>
              {view.pids?.map((p, i) => "N" + (i + 1) + "   " + (p ? "PID " + p : "offline")).join("\n")}
            </pre>
          )}
        </>
      )}
      {modal === "reset" && (
        <>
          <p>
            Start a new timeline. Seed 2 opens Raft after its first election and three sample writes.
            Other seeds start at time zero.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              change(w.mode, +seed)
            }}
          >
            <label>
              Random seed
              <input
                type="number"
                min={1}
                max={4294967295}
                required
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </label>
            <button className="primary">
              <Play />
              Start over
            </button>
          </form>
        </>
      )}
    </Dialog>
  )
}
