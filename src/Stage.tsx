import { useRef, useState, type PointerEvent } from "react"
import { Crown } from "lucide-react"
import { Floor, Server } from "./Art"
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
// Sample each rounded corner once. Rendering, packet positions and the
// scissors gesture all use the same path, even on bends.
function rounded(points: Point[]): Point[] {
  const path = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    function towards([u, v]: Point): Point {
      const k = Math.min(0.48, 34 / Math.hypot(u - x, v - y))
      return [x + (u - x) * k, y + (v - y) * k]
    }
    const a = towards(points[i - 1]),
      b = towards(points[i + 1])
    for (let j = 0; j <= 10; j++) {
      const t = j / 10,
        s = 1 - t
      path.push([
        s * s * a[0] + 2 * s * t * x + t * t * b[0],
        s * s * a[1] + 2 * s * t * y + t * t * b[1],
      ])
    }
  }
  path.push(points[points.length - 1])
  return path
}
export const links = ids.flatMap((a) =>
  ids
    .filter((b) => a < b)
    .map((b) => {
      const key = String(a) + b
      const path = rounded([centers[a], ...(bypass[key] ?? []), centers[b]])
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
      function orientation(t: number) {
        const [x, y] = point(t - 0.005),
          [u, v] = point(t + 0.005)
        return (Math.atan2(v - y, u - x) * 180) / Math.PI
      }
      return {
        a,
        b,
        key,
        path,
        point,
        orientation,
        length,
        line: path.map((x) => x.join(",")).join(" "),
      }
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
      return "#8753de"
    case "Ack":
    case "Receipt":
    case "Ballot":
      return "#267ada"
    case "AppendEntries":
      if (p.rpc.entries?.length) return "#df8b06"
  }
  return "#008d72"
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
      <Floor />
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
              <polyline points={line} className="cableShadow" />
              <polyline points={line} className="under" />
              <polyline points={line} className="cable" />
              <polyline points={line} className="glint" />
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
        // Keep moving arrows clear of the cabinet at each end.
        const margin = 96 / link.length
        const travel = margin + ((1 - 2 * margin) * (w.now - p.start + 0.5)) / (p.end - p.start)
        const forward = link.a === p.from
        const progress = forward ? travel : 1 - travel
        const [x, y] = link.point(progress)
        const angle = link.orientation(progress) + (forward ? 0 : 180)
        return (
          <g
            key={p.id}
            className="packet"
            transform={"translate(" + x + " " + y + ")"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onPacket(p)}
          >
            <title>{p.rpc.kind + " · N" + (p.from + 1) + " → N" + (p.to + 1)}</title>
            <circle r="17" fill={packetColor(p)} opacity=".13" />
            <g transform={"rotate(" + angle + ")"}>
              <circle r="10.5" fill={packetColor(p)} stroke="white" strokeWidth="2" />
              <path
                d="M-5 0H4M0 -4L4 0L0 4"
                stroke="white"
                strokeWidth="2.2"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>
        )
      })}
      {w.nodes.map((n) => {
        const [x, y] = centers[n.id]
        const leader = n.role === "Leader" && n.up
        const isolated = n.up && ids.every((i) => i === n.id || w.cut[i][n.id] || !w.nodes[i].up)
        const tag = isolated ? "Isolated" : role(w, n)
        const width = (leader ? 73 : 64) + tag.length * 8.4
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
            <rect x="-76" y="-117" width="152" height="150" rx="22" fill="transparent" />
            <Server role={n.role} up={n.up} selected={focused} />
            <g className="nodeLabel" transform={"translate(" + -width / 2 + " 47)"}>
              <rect y="2" rx="9" width={width} height="32" fill="#183748" opacity=".09" />
              <rect
                rx="9"
                width={width}
                height="32"
                fill={!n.up || isolated ? "#fff1ef" : leader ? "#142f39" : "#fff"}
                stroke={!n.up || isolated ? "#db7d70" : leader ? "#142f39" : "#c3d0d6"}
                strokeWidth="1.2"
              />
              <g fill={!n.up || isolated ? "#af382a" : leader ? "#fff" : "#253c4a"}>
                <text x="11" y="21.4" fontSize="16" fontWeight="730">
                  N{n.id + 1}
                </text>
                {leader ? (
                  <Crown
                    x="39"
                    y="7"
                    width="17"
                    height="17"
                    fill="#ffc34c"
                    stroke={isolated ? "#985408" : "#ffc34c"}
                  />
                ) : (
                  <circle
                    cx="44"
                    cy="16"
                    r="4"
                    fill={!n.up || isolated ? "#dc5c4c" : n.role === "Candidate" ? "#9460cd" : "#16ad8d"}
                  />
                )}
                <text x={leader ? 63 : 55} y="21.4" fontSize="15" fontWeight="550">
                  {tag}
                </text>
              </g>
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
