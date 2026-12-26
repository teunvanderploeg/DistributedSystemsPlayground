import { useState, type ReactNode } from "react"
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDot,
  Crown,
  Database,
  FilePenLine,
  GitCommitHorizontal,
  HeartPulse,
  Layers3,
  Link2Off,
  Mail,
  Power,
  Radio,
  Send,
  Unplug,
  Vote,
  Waypoints,
  X,
} from "lucide-react"
import {
  act,
  ids,
  leader,
  local,
  role,
  time,
  seek,
  type World,
  type Replica,
  type Packet,
  type View,
  type Note,
} from "./engine"
import { Server } from "./Art"

export type Detail =
  { node: number } | { packet: Packet } | { event: Note } | { entry: number; node: number }
export type Inspect = (d: Detail | null) => void
const icons: Record<string, typeof Crown> = {
  leader: Crown,
  term: Vote,
  commit: CircleCheck,
  write: FilePenLine,
  fault: Unplug,
  heal: HeartPulse,
  network: Waypoints,
}
export function eventIcon(kind: string) {
  const Icon = icons[kind] ?? CircleDot
  return <Icon size={16} className={kind} />
}

function ActivityLog({ w, inspect }: { w: World; inspect: Inspect }) {
  const [messages, show] = useState(false)
  const packets = [...w.packets.slice().reverse(), ...w.recent]
  return (
    <section className="activity">
      <div className="tabs">
        <button aria-pressed={!messages} onClick={() => show(false)}>
          <Activity />
          Events
        </button>
        <button aria-pressed={messages} onClick={() => show(true)}>
          <Mail />
          Messages
        </button>
      </div>
      <div className="feed">
        {messages
          ? packets.map((p) => (
              <button key={p.id} onClick={() => inspect({ packet: p })}>
                <Mail
                  size={15}
                  className={p.status === "lost" || p.status === "blocked" ? "fault" : "network"}
                />
                <span>
                  N{p.from + 1} → N{p.to + 1} · {p.rpc.kind}
                </span>
                <small>{p.status}</small>
              </button>
            ))
          : w.events.map((e, i) => (
              <button key={e.at + e.text + i} title={e.why} onClick={() => inspect({ event: e })}>
                {eventIcon(e.kind)}
                <span>{e.text}</span>
                <small>{time(e.at)}</small>
              </button>
            ))}
        {!(messages ? packets : w.events).length && (
          <p>No {messages ? "messages" : "events"} yet. Try an action above.</p>
        )}
      </div>
    </section>
  )
}

function Logs({ w, inspect }: { w: World; inspect: Inspect }) {
  const max = Math.max(...w.nodes.map((n) => n.log.length))
  const indexes = Array.from({ length: 8 }, (_, i) => Math.max(0, max - 8) + i)
  return (
    <section className="log">
      <h3>
        <Layers3 />
        Replication log
      </h3>
      <div className="logRow indexes">
        <span />
        {indexes.map((i) => (
          <small key={i}>{i + 1}</small>
        ))}
      </div>
      {w.nodes.map((n) => (
        <div key={n.id} className={"logRow" + (!n.up ? " off" : "")}>
          <button onClick={() => inspect({ node: n.id })}>
            N{n.id + 1}
            {n.role === "Leader" && <Crown size={13} fill="#ffca42" color="#946311" />}
          </button>
          {indexes.map((i) => {
            const e = n.log[i]
            return e ? (
              <button
                className={i < n.commit ? "done" : "pending"}
                key={i}
                title={
                  "N" +
                  (n.id + 1) +
                  " #" +
                  (i + 1) +
                  " · term " +
                  e.term +
                  " · " +
                  (e.key ? e.key + " = " + e.value : "no-op")
                }
                onClick={() => inspect({ entry: i, node: n.id })}
                aria-label={
                  "N" + (n.id + 1) + " entry " + (i + 1) + (i < n.commit ? " committed" : " pending")
                }
              />
            ) : (
              <span key={i} />
            )
          })}
        </div>
      ))}
      <div className="legend">
        <span />
        Committed
        <span />
        Pending
      </div>
    </section>
  )
}

function Write({ w }: { w: World }) {
  const [key, setKey] = useState("city"),
    [value, setValue] = useState("Tokyo")
  const [target, setTarget] = useState(-1)
  const leaders = w.nodes.filter((n) => n.up && n.role === "Leader")
  const l = leader(w)
  const node = leaders.find((n) => n.id === target) ?? l
  return (
    <section className="write">
      <h3>
        <Database />
        Write to cluster
        {leaders.length > 1 && (
          <select
            aria-label="Write target"
            value={node?.id}
            onChange={(e) => setTarget(+e.target.value)}
          >
            {leaders.map((n) => (
              <option key={n.id} value={n.id}>
                N{n.id + 1} · T{n.term}
              </option>
            ))}
          </select>
        )}
      </h3>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (node && key.trim()) act({ type: "write", node: node.id, key: key.trim(), value })
        }}
      >
        <label>
          Key
          <input
            aria-label="Key"
            value={key}
            maxLength={24}
            placeholder="key"
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <label>
          Value
          <input
            aria-label="Value"
            value={value}
            maxLength={48}
            placeholder="value"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <button className="primary" disabled={!node || !key.trim()}>
          <Send size={16} />
          Send
        </button>
      </form>
      {!l && <p>Waiting for a leader…</p>}
    </section>
  )
}

function NodeSelect({ value, set, label }: { value: number; set: (n: number) => void; label: string }) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => set(+e.target.value)}>
        {ids.map((i) => (
          <option key={i} value={i}>
            N{i + 1}
          </option>
        ))}
      </select>
    </label>
  )
}
function compare(a: number[], b: number[]) {
  const before = a.some((x, i) => x < b[i]),
    after = a.some((x, i) => x > b[i])
  return before && after ? "Concurrent" : before ? "Happens before" : after ? "Happens after" : "Equal"
}
function Lab({ w, inspect }: { w: World; inspect: Inspect }) {
  const [a, A] = useState(0),
    [b, B] = useState(1)
  const tx = w.nodes[0].tx
  const ready = w.nodes[0].up && (!tx.id || tx.seen.every(Boolean))
  const clock = w.mode === "clocks",
    gossip = w.mode === "gossip"
  return (
    <section className="lab">
      <h3>
        <Radio />
        {clock ? "Causal order" : gossip ? "Rumor propagation" : "Atomic decision"}
      </h3>
      <p>
        {clock
          ? "Create local events, then send a message. Two vectors are concurrent when each is ahead in a different slot."
          : gossip
            ? "N1 publishes a new version. Each informed node pushes it to one random peer per round. Try isolating a node."
            : "N1 needs four yes votes. A single no aborts. Isolate a participant to block the others in the prepared state."}
      </p>
      {w.nodes.map((n) => (
        <button className="labRow" key={n.id} onClick={() => inspect({ node: n.id })}>
          <b>N{n.id + 1}</b>
          <span>
            {!n.up
              ? "Offline"
              : clock
                ? "L " + n.lamport + "    [" + n.vector.join(", ") + "]"
                : gossip
                  ? n.version
                    ? "Received v" + n.version
                    : "Waiting"
                  : n.tx.phase}
          </span>
          <ChevronRight size={14} />
        </button>
      ))}
      {clock ? (
        <>
          <div className="actions">
            <NodeSelect value={a} set={A} label="From" />
            <ArrowRight />
            <NodeSelect value={b} set={B} label="To" />
            <strong>{compare(w.nodes[a].vector, w.nodes[b].vector)}</strong>
          </div>
          <div className="actions">
            <button disabled={!w.nodes[a].up} onClick={() => act({ type: "local", node: a })}>
              Local event
            </button>
            <button
              className="primary"
              disabled={a === b || !w.nodes[a].up}
              onClick={() => act({ type: "send", node: a, to: b })}
            >
              Send message
            </button>
          </div>
        </>
      ) : gossip ? (
        <button className="primary" disabled={!w.nodes[0].up} onClick={() => act({ type: "spread" })}>
          Publish rumor
        </button>
      ) : (
        <div className="actions">
          <button
            className="primary"
            disabled={!ready}
            onClick={() => act({ type: "begin", reject: null })}
          >
            Begin vote
          </button>
          <button disabled={!ready} onClick={() => act({ type: "begin", reject: 3 })}>
            N4 votes no
          </button>
        </div>
      )}
    </section>
  )
}

function status(w: World) {
  const live = w.nodes.filter((n) => n.up).length
  if (!live) return "Offline"
  if (w.mode === "raft" && live < 3) return "No quorum"
  if (w.cut.some((row) => row.includes(true))) return "Links cut"
  if (live < 5 || w.loss || w.latency > 500) return "Degraded"
  if (w.mode === "raft" && !leader(w)) return "Electing"
  return "Healthy"
}
export function Overview({ w, inspect }: { w: World; inspect: Inspect }) {
  const label = status(w)
  return (
    <>
      <section className="cluster">
        <h2>
          Cluster overview
          <span className={"health " + (label === "Healthy" ? "" : "warn")}>
            <i />
            {label}
          </span>
        </h2>
        {w.mode === "raft" ? (
          <div className="stats">
            <div>
              Term<strong>{Math.max(...w.nodes.map((n) => n.term))}</strong>
            </div>
            <div>
              Leader
              <strong>
                {leader(w) ? (
                  <>
                    <Crown size={19} fill="#ffcb4b" color="#975f13" />N{leader(w).id + 1}
                  </>
                ) : (
                  "—"
                )}
              </strong>
            </div>
            <div>
              Commit index<strong>{Math.max(...w.nodes.map((n) => n.commit))}</strong>
            </div>
          </div>
        ) : (
          <div className="stats">
            <div>
              Online<strong>{w.nodes.filter((n) => n.up).length}/5</strong>
            </div>
            <div>
              Sent<strong>{w.sent}</strong>
            </div>
            <div>
              Dropped<strong>{w.dropped}</strong>
            </div>
          </div>
        )}
      </section>
      {w.mode === "raft" ? (
        <>
          <Logs w={w} inspect={inspect} />
          <Write w={w} />
        </>
      ) : (
        <Lab key={w.mode} w={w} inspect={inspect} />
      )}
      <ActivityLog w={w} inspect={inspect} />
    </>
  )
}

function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
function ReplicaPanel({
  n,
  w,
  pids,
  inspect,
}: {
  n: Replica
  w: World
  pids: View["pids"]
  inspect: Inspect
}) {
  return (
    <>
      <div className="replicaTitle">
        <svg width="105" height="94" viewBox="-94 -135 188 177" aria-hidden="true">
          <Server role={n.role} up={n.up} />
        </svg>
        <div>
          <h2>Node {n.id + 1}</h2>
          <p>
            {role(w, n)}
            {pids?.[n.id] ? " · PID " + pids[n.id] : ""}
          </p>
        </div>
      </div>
      <div className="actions">
        <button
          className={n.up ? "danger" : "primary"}
          onClick={() => act({ type: "power", node: n.id })}
        >
          <Power />
          {n.up ? "Kill node" : "Recover node"}
        </button>
        <button disabled={!n.up} onClick={() => act({ type: "isolate", node: n.id })}>
          <Link2Off />
          Isolate
        </button>
      </div>
      {w.mode === "raft" && (
        <Fields
          rows={[
            ["Current term", n.term],
            ["Voted for", n.voted === null ? "—" : "N" + (n.voted + 1)],
            ["Applied / log length", n.commit + " / " + n.log.length],
            [
              n.role === "Leader" ? "Next heartbeat" : "Election timeout",
              n.up ? (n.deadline - w.now) * 25 + " ms" : "—",
            ],
          ]}
        />
      )}
      <h3>Logical clocks</h3>
      <Fields
        rows={[
          ["Lamport", n.lamport],
          ["Vector", "[" + n.vector.join(", ") + "]"],
        ]}
      />
      <h3>Direct links</h3>
      <div className="links">
        {ids
          .filter((i) => i !== n.id)
          .map((i) => (
            <button
              key={i}
              className={w.cut[n.id][i] ? "danger" : ""}
              onClick={() => act({ type: "cut", a: n.id, b: i })}
            >
              {w.cut[n.id][i] ? "Join" : "Cut"} N{i + 1}
            </button>
          ))}
      </div>
      {w.mode === "raft" && (
        <>
          <h3>
            <Database />
            Key-value store
          </h3>
          {Object.keys(n.store).length ? (
            <Fields rows={Object.entries(n.store)} />
          ) : (
            <p>No applied keys.</p>
          )}
          <h3>
            <GitCommitHorizontal />
            Local log
          </h3>
          {n.log.map((e, i) => (
            <button className="entry" key={i} onClick={() => inspect({ node: n.id, entry: i })}>
              <small>
                #{i + 1} T{e.term}
              </small>
              <span>{e.key ? e.key + " = " + e.value : "no-op"}</span>
              {i < n.commit ? <Check size={16} /> : <CircleDot size={16} />}
            </button>
          ))}
        </>
      )}
      {w.mode === "atomic" && (
        <Fields
          rows={[
            ["Transaction", n.tx.id],
            ["Phase", n.tx.phase],
          ]}
        />
      )}
    </>
  )
}
function PacketPanel({ p }: { p: Packet }) {
  const descriptions: Record<string, string> = {
    RequestVote:
      "A candidate asks for a vote. Its last log term and index must be at least as up to date as the voter’s.",
    Vote: "A node can grant at most one candidate its vote in a given term.",
    AppendEntries: p.rpc.entries?.length
      ? "The sender asks the follower to match the previous entry, then replicate this suffix."
      : "Empty AppendEntries are heartbeats. They carry the leader’s commit index and reset the election timer if the term is current.",
    Ack: "Success confirms the matching log prefix through this index. The leader counts distinct replicas, including itself.",
    Ping: "The receiver merges the sender’s clocks before advancing its own.",
    Rumor: "A newer version replaces the local one. Older versions do nothing.",
    Prepare: "The coordinator requests a binding vote.",
    Ballot: "A yes vote is a promise to honor the final decision.",
    Decision: "The recorded decision is retried until each participant acknowledges it.",
    Receipt: "The coordinator can stop retrying this participant.",
  }
  return (
    <>
      <h2>{p.rpc.kind}</h2>
      <p>{descriptions[p.rpc.kind]}</p>
      <Fields
        rows={[
          ["Route", "N" + (p.from + 1) + " → N" + (p.to + 1)],
          ["At selection", p.status],
          ["Sent", time(p.start)],
          ["Scheduled", time(p.end)],
          ["Lamport", p.lamport],
          ["Vector", "[" + p.vector.join(", ") + "]"],
        ]}
      />
      <h3>Payload</h3>
      <pre>{JSON.stringify(p.rpc, null, 2)}</pre>
    </>
  )
}
export function Inspector({ view, detail, inspect }: { view: View; detail: Detail; inspect: Inspect }) {
  const { w } = view
  const n = "node" in detail ? w.nodes[detail.node] : null
  const e = n && "entry" in detail ? n.log[detail.entry] : null
  return (
    <div className="detail">
      <div className="back">
        <button onClick={() => inspect(null)}>
          <ArrowLeft />
          Cluster overview
        </button>
        <button title="Close inspector" onClick={() => inspect(null)}>
          <X />
        </button>
      </div>
      {"packet" in detail ? (
        <PacketPanel p={detail.packet} />
      ) : "event" in detail ? (
        <>
          <h2>{detail.event.text}</h2>
          <p>{detail.event.why}</p>
          {!local && (
            <button
              className="secondary"
              onClick={() => {
                seek(detail.event.at)
                inspect(null)
              }}
            >
              <ArrowUpRight />
              Jump to {time(detail.event.at)}
            </button>
          )}
        </>
      ) : "entry" in detail ? (
        <>
          <h2>
            N{detail.node + 1} · Entry #{detail.entry + 1}
          </h2>
          {e && n ? (
            <>
              <Fields
                rows={[
                  ["Term", e.term],
                  ["Key", e.key || "no-op"],
                  ["Value", e.value || "—"],
                  ["State", detail.entry < n.commit ? "Committed" : "Pending"],
                ]}
              />
              <p>
                {!e.key
                  ? "New leaders append a no-op. Committing it also commits any preceding entries."
                  : detail.entry < n.commit
                    ? "This replica has applied the command to its store."
                    : "This replica is waiting for proof of commitment. A conflicting leader may overwrite this entry."}
              </p>
            </>
          ) : (
            <p>Entry absent at this point in time.</p>
          )}
          <button className="secondary" onClick={() => inspect({ node: detail.node })}>
            Inspect N{detail.node + 1}
          </button>
        </>
      ) : (
        n && <ReplicaPanel n={n} w={w} pids={view.pids} inspect={inspect} />
      )}
    </div>
  )
}
