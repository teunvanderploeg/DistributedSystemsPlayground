import { useRef, useState, type PointerEvent } from "react"
import { Scenery, Server } from "./Art"
import { act, ids, role, type World, type Packet } from "./engine"

type Point = [number, number]
const centers: Point[] = [
  [480, 322],
  [198, 165],
  [762, 165],
  [198, 479],
  [762, 479],
]
const bypass: Record<string, Point[]> = {
  12: [
    [332, 98],
    [628, 98],
  ],
  34: [
    [332, 546],
    [628, 546],
  ],
  13: [
    [115, 207],
    [115, 437],
  ],
  24: [
    [845, 207],
    [845, 437],
  ],
  14: [
    [338, 165],
    [420, 124],
    [626, 227],
    [626, 437],
    [710, 479],
  ],
  23: [
    [622, 165],
    [540, 124],
    [334, 227],
    [334, 437],
    [250, 479],
  ],
}
export const links = ids.flatMap((a) =>
  ids
    .filter((b) => a < b)
    .map((b) => {
      const key = String(a) + b
      const path = [centers[a], ...(bypass[key] ?? []), centers[b]]
      const lengths = path.slice(1).map(([x, y], i) => Math.hypot(path[i][0] - x, path[i][1] - y))
      const length = lengths.reduce((x, y) => x + y)
      function point(t: number): Point {
        let d = t * length
        for (let i = 0; i < lengths.length; i++) {
          if (d <= lengths[i]) {
            const [x, y] = path[i],
              [u, v] = path[i + 1]
            return [x + ((u - x) * d) / lengths[i], y + ((v - y) * d) / lengths[i]]
          }
          d -= lengths[i]
        }
        return path.at(-1)!
      }
      return { a, b, key, path, point, line: path.map((x) => x.join(",")).join(" ") }
    }),
)
function side(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}
function crosses(a: Point, b: Point, c: Point, d: Point) {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}
function coordinate(e: PointerEvent<SVGSVGElement>): Point {
  const c = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse())
  return [c.x, c.y]
}
function hits(start: Point, end: Point) {
  return links.filter((l) => l.path.slice(1).some((v, i) => crosses(start, end, l.path[i], v)))
}
function packetColor(p: Packet) {
  switch (p.rpc.kind) {
    case "RequestVote":
    case "Vote":
      return "#bd91ff"
    case "Ack":
    case "Receipt":
    case "Ballot":
      return "#7abaff"
    case "AppendEntries":
      if (p.rpc.entries?.length) return "#ffca48"
  }
  return "#34edb0"
}
export function Stage({
  w,
  cutting,
  zoom,
  selected,
  onNode,
  onPacket,
}: {
  w: World
  cutting: boolean
  zoom: number
  selected: number | null
  onNode: (id: number) => void
  onPacket: (p: Packet) => void
}) {
  const [drag, setDrag] = useState<[Point, Point] | null>(null)
  const clickLink = useRef<string | null>(null)
  const [hover, setHover] = useState<string>()
  const pending = drag ? hits(...drag) : []
  const stop = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return
    const end = coordinate(e)
    const clicked = clickLink.current
    const targets =
      Math.hypot(end[0] - drag[0][0], end[1] - drag[0][1]) < 6
        ? links.filter((l) => l.key === clicked)
        : hits(drag[0], end)
    for (const { a, b } of targets) act({ type: "cut", a, b })
    setDrag(null)
  }
  const offline = w.nodes.every((n) => !n.up)
  return (
    <svg
      viewBox={[(960 - 960 / zoom) / 2, (620 - 620 / zoom) / 2, 960 / zoom, 620 / zoom].join(" ")}
      className={"stage" + (cutting ? " cutting" : "") + (offline ? " blackout" : "")}
      role="group"
      aria-label="Five-node network. Drag across links to toggle them. Select a server to inspect its state."
      onPointerDown={(e) => {
        if (e.button !== 0) return
        const pt = coordinate(e)
        clickLink.current = (e.target as SVGElement).getAttribute("data-link")
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag([pt, pt])
      }}
      onPointerMove={(e) => {
        if (drag) setDrag([drag[0], coordinate(e)])
      }}
      onPointerUp={stop}
      onPointerCancel={() => setDrag(null)}
    >
      <Scenery />
      {links
        .slice()
        .reverse()
        .map((l) => {
          const { a, b, key, line } = l,
            broken = w.cut[a][b],
            dead = !w.nodes[a].up || !w.nodes[b].up
          const active = hover === key || pending.includes(l)
          const [x, y] = l.point(a === 0 ? 0.63 : 0.5)
          const main =
            w.mode === "raft"
              ? [a, b].some((i) => w.nodes[i].role === "Leader")
              : w.packets.some((p) => [a, b].includes(p.from) && [a, b].includes(p.to))
          return (
            <g
              key={key}
              className={
                "wire " +
                (active ? "hot " : "") +
                (broken ? "broken" : dead ? "dead" : main ? "active" : "")
              }
            >
              <polyline points={line} className="under" />
              <polyline points={line} className="cable" />
              <polyline
                points={line}
                data-link={key}
                className="target"
                onPointerEnter={() => setHover(key)}
                onPointerLeave={() => setHover(undefined)}
              >
                <title>{(broken ? "Restore" : "Cut") + " N" + (a + 1) + " ↔ N" + (b + 1)}</title>
              </polyline>
              {(broken || active) && (
                <g transform={"translate(" + x + " " + y + ")"} pointerEvents="none">
                  <circle
                    r={13}
                    fill={broken && active ? "#0c997c" : "#e3564c"}
                    stroke="white"
                    strokeWidth="3"
                  />
                  <path
                    d={broken && active ? "M-6 0h12M0 -6V6" : "M-5 -5L5 5M-5 5L5 -5"}
                    stroke="white"
                    strokeWidth="3"
                  />
                </g>
              )}
            </g>
          )
        })}
      {w.packets.map((p) => {
        const link = links.find((l) => [l.a, l.b].includes(p.from) && [l.a, l.b].includes(p.to))!
        const progress = 0.17 + (0.66 * (w.now - p.start)) / (p.end - p.start)
        const [x, y] = link.point(link.a === p.from ? progress : 1 - progress)
        return (
          <g
            key={p.id}
            className="packet"
            transform={"translate(" + x + " " + y + ")"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onPacket(p)}
          >
            <title>{p.rpc.kind + " · N" + (p.from + 1) + " → N" + (p.to + 1)}</title>
            <circle r="17" fill="transparent" />
            <path
              fill={packetColor(p)}
              stroke="#182e3d"
              strokeWidth="2.8"
              d="M-9-5h3v-3H6v3h3V6H6v2H-6V6h-3z"
            />
            <path stroke="#203845" strokeWidth="2" fill="none" d="M-7 -5L0 1L7 -5" />
          </g>
        )
      })}
      {w.nodes.map((n) => {
        const [x, y] = centers[n.id]
        const leader = n.role === "Leader" && n.up
        const isolated = n.up && ids.every((i) => i === n.id || w.cut[i][n.id] || !w.nodes[i].up)
        const tag = isolated ? "Isolated" : role(w, n)
        const width = 60 + tag.length * 8.6
        const focused = selected === n.id
        return (
          <g
            role="button"
            aria-label={"Inspect N" + (n.id + 1) + ", " + role(w, n)}
            tabIndex={0}
            key={n.id}
            className={"server" + (focused ? " selected" : "")}
            transform={"translate(" + x + " " + y + ")"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onNode(n.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onNode(n.id)
              }
            }}
          >
            <ellipse rx="87" ry="64" cy="-23" fill="transparent" />
            {!n.up && (
              <g className="wreck" pointerEvents="none">
                {Array.from({ length: 14 }, (_, i) => {
                  const theta = (Math.PI * 2 * i) / 14
                  const t =
                    w.recovery === null
                      ? 1
                      : Math.min(1, Math.max(0, 1 - (w.recovery - w.now) / 104) * 3)
                  const x = Math.cos(theta) * (105 + (i % 3) * 17) * t
                  const y = Math.sin(theta) * (120 + (i % 2) * 34) * t - 185 * t + 232 * t * t
                  return (
                    w.recovery !== null &&
                    t < 1 && (
                      <rect
                        key={i}
                        x={x}
                        y={y - 22}
                        width={i % 2 ? 12 : 8}
                        height={i % 2 ? 12 : 8}
                        opacity={Math.min(1, (1 - t) * 4)}
                        fill={["#eb5545", "#ffab37", "#153440"][i % 3]}
                      />
                    )
                  )
                })}
                {[0, 1, 2].map((i) => {
                  const t = ((w.now + i * 19 + n.id * 5) % 58) / 58
                  return (
                    <path
                      key={i}
                      transform={
                        "translate(" +
                        (27 + 12 * Math.sin(t * 5)) +
                        " " +
                        (-83 - t * 68) +
                        ") scale(" +
                        (1 + t) +
                        ")"
                      }
                      fill="#556975"
                      opacity={0.65 * (1 - t)}
                      d="M-5 0v-6h5v-6h8v4h6v8z"
                    />
                  )
                })}
              </g>
            )}
            <g className="body">
              <g
                transform={leader ? "translate(-72 -101) scale(3.28)" : "translate(-64 -89) scale(2.92)"}
              >
                <Server
                  leader={leader}
                  down={!n.up}
                  candidate={n.role === "Candidate"}
                  selected={focused}
                />
              </g>
            </g>
            <g className="nodeLabel" transform={"translate(" + -width / 2 + " 42)"}>
              <rect y="2" rx="8" width={width} height="32" fill="#1e3341" opacity=".12" />
              <rect
                rx="8"
                width={width}
                height="32"
                fill={!n.up || isolated ? "#ffede8" : leader ? "#fff1c8" : "#ffffff"}
                stroke={!n.up || isolated ? "#d55d51" : leader ? "#b7872a" : "#9db3b5"}
                strokeWidth="1.5"
              />
              <text x="10" y="21.5" fontSize="16" fontWeight="750">
                N{n.id + 1}
              </text>
              <circle
                cx="43"
                cy="16"
                r="4"
                fill={
                  !n.up || isolated
                    ? "#da4b40"
                    : leader
                      ? "#eda411"
                      : n.role === "Candidate"
                        ? "#9864ed"
                        : "#11ac82"
                }
              />
              <text x="54" y="21.5" fontSize="15.5" fontWeight="550">
                {tag}
              </text>
            </g>
          </g>
        )
      })}
      {drag && (
        <line
          x1={drag[0][0]}
          y1={drag[0][1]}
          x2={drag[1][0]}
          y2={drag[1][1]}
          stroke="#e45647"
          strokeWidth="4"
          strokeDasharray="9 6"
          pointerEvents="none"
        />
      )}
    </svg>
  )
}
