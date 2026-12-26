import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import { createRoot } from "react-dom/client"
import {
  Bomb,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Cpu,
  HeartPulse,
  Link2Off,
  Minus,
  MousePointer2,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Share2,
  SkipBack,
  SlidersHorizontal,
  Trophy,
  X,
} from "lucide-react"
import {
  act,
  clearError,
  fault,
  initialize,
  leader,
  limit,
  local,
  protocols,
  reset,
  seek,
  snapshot,
  speed,
  subscribe,
  time,
  toggle,
  type Mode,
  type View,
  type World,
} from "./engine"
import { LessonDialog, Mission, challenges, type Modal } from "./Lessons"
import { Stage } from "./Stage"
import { Overview, Inspector, type Detail } from "./Sidebar"
import "./style.css"

function NetworkSettings({ w, close }: { w: World; close: () => void }) {
  const [latency, L] = useState(w.latency),
    [loss, P] = useState(w.loss)
  return (
    <div className="popover settings">
      <h3>
        Network conditions
        <button title="Close network" onClick={close}>
          <X size={16} />
        </button>
      </h3>
      <label>
        Latency <b>{latency} ms</b>
        <input
          type="range"
          min="25"
          max="1500"
          step="25"
          aria-label="Latency"
          value={latency}
          onChange={(e) => L(+e.target.value)}
        />
      </label>
      <label>
        Packet loss <b>{loss}%</b>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          aria-label="Packet loss"
          value={loss}
          onChange={(e) => P(+e.target.value)}
        />
      </label>
      <p>
        {w.dropped} of {w.sent} packets blocked or lost
      </p>
      <div className="actions">
        <button
          onClick={() => {
            L(150)
            P(0)
          }}
        >
          Defaults
        </button>
        <button
          className="primary"
          onClick={() => {
            act({ type: "network", latency, loss })
            close()
          }}
        >
          Apply
        </button>
      </div>
    </div>
  )
}

function Transport({ view, open }: { view: View; open: (m: Modal) => void }) {
  const { w, head, playing } = view
  const max = Math.max(head, 400)
  const elapsed = (w.now / max) * 100
  const replay = w.now < head
  return (
    <footer>
      <button
        className="runtime"
        aria-label={local ? "Local processes" : "Simulation"}
        onClick={() => open("runtime")}
      >
        <Cpu />
        {local ? "Local processes" : "Simulation"}
        <ChevronDown size={14} />
      </button>
      {local ? (
        <>
          <div className="localCaption">Five Raft workers · Real time · Shared by local tabs</div>
          <small>{time(w.now)}</small>
        </>
      ) : (
        <>
          <div className="controls">
            <button title="Replay from start" onClick={() => seek(0, true)}>
              <SkipBack />
            </button>
            <button
              aria-label="Step back"
              title="Step back"
              disabled={!w.now}
              onClick={() => seek(w.now - 1)}
            >
              <ChevronLeft />
            </button>
            <button className="play" title={playing ? "Pause" : "Play"} onClick={toggle}>
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button
              aria-label="Step forward"
              title="Step forward"
              disabled={w.now === limit}
              onClick={() => seek(w.now + 1)}
            >
              <ChevronRight />
            </button>
            <select
              aria-label="Playback speed"
              value={view.speed}
              onChange={(e) => speed(+e.target.value)}
            >
              {[0.25, 0.5, 1, 2, 4].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
          </div>
          <small className="timestamp">{time(w.now)}</small>
          <div
            className="timeline"
            style={{ "--progress": elapsed + "%", "--head": (head / max) * 100 + "%" } as CSSProperties}
          >
            <div className="ruler" />
            <div className="played" />
            {w.events
              .filter((e) => ["leader", "fault", "commit", "heal"].includes(e.kind))
              .map((e, i) => (
                <i key={i} className={e.kind} style={{ left: (e.at / max) * 100 + "%" }} />
              ))}
            <input
              type="range"
              aria-label="Timeline"
              aria-valuetext={time(w.now)}
              min="0"
              max={max}
              value={w.now}
              onChange={(e) => seek(Math.min(head, +e.target.value))}
            />
          </div>
          <button
            className={"live" + (playing && !replay ? "" : " paused")}
            title="Jump to live"
            onClick={() => seek(head, true)}
          >
            <i />
            {replay ? "Replay" : playing ? "Live" : "Paused"}
            {replay && <ChevronsRight size={14} />}
          </button>
          <button title="Reset simulation" className="reset" onClick={() => open("reset")}>
            <RotateCcw />
          </button>
        </>
      )}
    </footer>
  )
}

function App() {
  const view = useSyncExternalStore(subscribe, snapshot)
  const { w } = view
  const [detail, setDetail] = useState<Detail | null>(null)
  const [modal, M] = useState<Modal>(null)
  const [menu, setMenu] = useState<"protocol" | "network" | null>(null)
  const [cutting, cut] = useState(false),
    [zoom, Z] = useState(1)
  const [mission, setMission] = useState<number | null>(null)
  const [mobile, expand] = useState(false)
  const sidebar = useRef<HTMLElement>(null)
  const resume = useRef(false)
  const first = leader(w)
  const recover = fault(w)
  function inspect(d: Detail | null) {
    setDetail(d)
    setMenu(null)
    if (d) expand(true)
    sidebar.current?.scrollTo(0, 0)
  }
  function open(m: Modal) {
    setMenu(null)
    resume.current = view.playing
    if (view.playing && !local) toggle()
    M(m)
  }
  function close() {
    if (resume.current && !local && !snapshot().playing) toggle()
    M(null)
  }
  function change(mode: Mode, seed: number) {
    M(null)
    setMission(null)
    inspect(null)
    expand(false)
    cut(false)
    Z(1)
    reset(mode, seed)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal || e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === "Escape") {
        setMenu(null)
        inspect(null)
        cut(false)
        expand(false)
        return
      }
      if ((e.target as Element).closest("input,button,select,[role=button]") || local) return
      if (e.code === "Space") {
        e.preventDefault()
        toggle()
      }
      if (e.key === "ArrowLeft") seek(snapshot().w.now - 1)
      if (e.key === "ArrowRight") seek(snapshot().w.now + 1)
    }
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".menu")) setMenu(null)
    }
    window.addEventListener("keydown", key)
    window.addEventListener("pointerdown", outside)
    return () => {
      window.removeEventListener("keydown", key)
      window.removeEventListener("pointerdown", outside)
    }
  }, [modal])
  const action = w.mode === "raft" && first ? first.id : 0
  return (
    <div className="shell">
      <header>
        <div className="brand">
          <img src="./quorum.svg" alt="" />
          Quorum
        </div>
        <div className="menu">
          <button
            className="protocol"
            disabled={local}
            aria-expanded={menu === "protocol"}
            onClick={() => setMenu(menu === "protocol" ? null : "protocol")}
          >
            <Network />
            {protocols[w.mode]}
            {!local && <ChevronDown size={15} />}
          </button>
          {menu === "protocol" && (
            <div className="popover protocols">
              {(Object.keys(protocols) as Mode[]).map((m) => (
                <button key={m} onClick={() => (m === w.mode ? setMenu(null) : change(m, view.seed))}>
                  {protocols[m]}
                  {m === w.mode && <Check size={16} />}
                </button>
              ))}
              <p>Switching labs starts a fresh timeline.</p>
            </div>
          )}
        </div>
        <nav>
          <button onClick={() => open("guide")} title="Guide">
            <BookOpen />
            <span>Guide</span>
          </button>
          {!local && (
            <>
              <button title="Challenges" onClick={() => open("challenges")}>
                <Trophy />
                <span>Challenges</span>
              </button>
              <button title="Share" className="share" onClick={() => open("share")}>
                <Share2 />
                <span>Share</span>
              </button>
            </>
          )}
        </nav>
      </header>
      <main>
        <div className={"board" + (w.nodes.every((n) => !n.up) ? " outage" : "")}>
          <div className="toolbar">
            <div className="tools">
              <button title="Select nodes" aria-pressed={!cutting} onClick={() => cut(false)}>
                <MousePointer2 fill={!cutting ? "currentColor" : "none"} />
              </button>
              <button title="Cut links" aria-pressed={cutting} onClick={() => cut(true)}>
                <Scissors />
              </button>
              <div className="menu">
                <button
                  onClick={() => setMenu(menu === "network" ? null : "network")}
                  aria-expanded={menu === "network"}
                  title="Network settings"
                >
                  <SlidersHorizontal />
                  <span>Network</span>
                  {(w.latency !== 150 || w.loss > 0) && <i />}
                </button>
                {menu === "network" && <NetworkSettings w={w} close={() => setMenu(null)} />}
              </div>
            </div>
            <div className="faults">
              {recover ? (
                <button className="healer" onClick={() => act({ type: "heal" })}>
                  <HeartPulse />
                  Heal network
                </button>
              ) : (
                <button
                  disabled={w.mode === "raft" && !first}
                  onClick={() => act({ type: "isolate", node: action })}
                >
                  <Link2Off />
                  {w.mode === "raft" ? "Isolate leader" : "Isolate N1"}
                </button>
              )}
              <button
                title="Destroy cluster"
                className="danger"
                disabled={w.recovery !== null}
                onClick={() => {
                  act({ type: "destroy" })
                  if (!view.playing) toggle()
                }}
              >
                <Bomb />
                <span>Destroy cluster</span>
              </button>
            </div>
          </div>
          <div className="viewport">
            <Stage
              w={w}
              cutting={cutting}
              zoom={zoom}
              selected={detail && "node" in detail ? detail.node : null}
              onNode={(node) => inspect({ node })}
              onPacket={(packet) => {
                if (view.playing && !local) toggle()
                inspect({ packet })
              }}
            />
          </div>
          {w.recovery !== null && (
            <div role="status" className="recovering">
              <HeartPulse />
              {w.now < w.recovery
                ? "Restarting in " + ((w.recovery - w.now) / 40).toFixed(1) + "s"
                : "Recovering · " + w.nodes.filter((n) => n.up).length + "/5 online"}
            </div>
          )}
          {mission !== null && (
            <Mission key={mission} index={mission} w={w} close={() => setMission(null)} />
          )}
          <div className="boardBottom">
            <div className="hint">
              <Scissors size={15} />
              {cutting
                ? "Drag across cables to cut or restore"
                : "Drag to cut links · Click a node to inspect"}
            </div>
            <div className="zoom">
              <button title="Zoom out" disabled={zoom <= 0.81} onClick={() => Z((z) => z - 0.1)}>
                <Minus />
              </button>
              <button title="Fit network" onClick={() => Z(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <button title="Zoom in" disabled={zoom >= 1.29} onClick={() => Z((z) => z + 0.1)}>
                <Plus />
              </button>
            </div>
          </div>
        </div>
        <aside ref={sidebar} className={mobile ? "expanded" : ""}>
          <button className="shutter" onClick={() => expand(!mobile)} aria-expanded={mobile}>
            {detail ? "Inspector" : "Cluster overview"}
            <ChevronDown />
          </button>
          {detail ? (
            <Inspector view={view} detail={detail} inspect={inspect} />
          ) : (
            <Overview w={w} inspect={inspect} />
          )}
        </aside>
      </main>
      <Transport view={view} open={open} />
      {view.error && (
        <div role="alert" className="error">
          {view.error}
          <button title="Dismiss" onClick={clearError}>
            <X />
          </button>
        </div>
      )}
      {modal && (
        <LessonDialog
          modal={modal}
          view={view}
          close={close}
          change={change}
          start={(i) => {
            change(challenges[i].mode, 2)
            setMission(i)
          }}
        />
      )}
    </div>
  )
}

initialize()
  .then(() => createRoot(document.getElementById("root")!).render(<App />))
  .catch((error: Error) => {
    document.getElementById("root")!.textContent = "Unable to start the lab. " + error.message
  })
