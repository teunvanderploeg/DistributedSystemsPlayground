import { memo } from "react"

// Sprites use a small integer grid. The same geometry is reused in node inspection.
const ink = "#182e3d"
export const Server = memo(function Server({
  leader = false,
  down = false,
  candidate = false,
  selected = false,
}: {
  leader?: boolean
  down?: boolean
  candidate?: boolean
  selected?: boolean
}) {
  const front = down ? "#aebcbe" : leader ? "#65efbf" : candidate ? "#d3b9ff" : "#e6f4f8"
  const side = down ? "#7d9299" : leader ? "#19b790" : candidate ? "#9a82ce" : "#8ca9be"
  const top = down ? "#d5dfe2" : leader ? "#9dffda" : candidate ? "#ede0ff" : "#fbffff"
  const shade = leader ? "#058468" : "#55728b"
  return (
    <g shapeRendering="crispEdges">
      <path
        d="M-1 35h5v-2h10v-2h25v2h5v2h5v3h-5v2h-5v2h-5v2H16v-2h-6v-2H4v-2h-5z"
        fill="#244654"
        opacity=".14"
      />
      {selected && (
        <path
          d="M-4 34h6v-3h6v-3h6v-3h12v3h6v3h6v3h10v4h-6v3h-6v3h-6v3H18v-3h-6v-3H6v-3H-4z"
          fill="#49d6aa"
          stroke="#068666"
        />
      )}
      <path fill={ink} d="M4 28h36v6h-3v2h-4v3h-4v2h-7v-2h-6v-2h-6v-2H4z" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={"translate(0 " + (18 - i * 9) + ")"}>
          <path
            fill={ink}
            d="M16 0h8v1h4v1h4v1h4v1h4v1h3v11h-3v1h-3v1h-3v1h-3v1h-3v1h-7v-1h-4v-1h-4v-1H9v-1H5v-1H1V5h3V4h3V3h3V2h3V1h3z"
          />
          <path fill={front} d="M3 8h3v1h4v1h4v1h4v1h4v1h3v6h-3v-1h-4v-1h-4v-1h-4v-1H6v-1H3z" />
          <path fill={side} d="M27 13h2v-1h3v-1h3v-1h3V9h3v5h-3v1h-3v1h-3v1h-3v1h-2z" />
          <path
            fill={top}
            d="M17 2h6v1h4v1h4v1h4v1h4v1h-2v1h-3v1h-3v1h-3v1h-5v-1h-4V9h-4V8h-4V7H7V6h1V5h3V4h3V3h3z"
          />
          <path fill={shade} d="M28 14h2v2h-2zm3-1h2v2h-2zm3-1h2v2h-2zm3-1h2v2h-2z" />
          {i !== 2 && (
            <>
              <path fill={ink} d="M5 10h3v1h4v1h4v2h-4v-1H8v-1H5zM18 13h5v4h-3v-1h-2z" />
              <path fill={down ? "#778a94" : i === 1 ? "#ffbb3c" : "#35edaa"} d="M19 14h3v1h-3z" />
              <path fill="#fff" opacity=".8" d="M4 9h1v4H4zM16 12h1v2h-1z" />
            </>
          )}
          {i === 2 && (
            <>
              <path fill={side} opacity=".7" d="M15 5h4V4h4v1h4v1h3v1h-4v1h-5V7h-4V6h-2z" />
              <path fill={top} d="M19 5h4v1h-4zm4 1h3v1h-3z" />
              <path fill={ink} d="M5 9h4v1h4v1h4v1h4v1h3v5h-3v-1h-4v-1h-4v-1H9v-1H5z" />
              <path fill="#395166" d="M6 10h3v1H6zm4 1h3v1h-3z" />
              {!down ? (
                <path fill={candidate ? "#e9c6ff" : "#58ffc3"} d="M9 11h2v3H9zm8 2h2v3h-2z" />
              ) : (
                <path fill="#ff7665" d="M8 12h4v1H8zm8 2h4v1h-4z" />
              )}
            </>
          )}
        </g>
      ))}
      {leader && !down && (
        <g transform="translate(12 -15)">
          <path fill="#482e1b" d="M0 1h4v2h2v2h1V3h2V0h4v3h2v2h1V3h2V1h4v6h-1v6h-1v2H2v-2H1V7H0z" />
          <path fill="#ffb222" d="M2 3h1v2h2v2h3V5h2V2h2v3h2v2h3V5h2V3h1v4h-1v6H3V7H2z" />
          <path fill="#ffe576" d="M3 6h2v2h4V6h1V4h1v5H4zm1 5h14v1H4z" />
          <path fill="#c36b10" d="M5 9h2v1H5zm10 0h2v1h-2z" />
          <path fill="#ff6944" d="M10 8h2v2h-2z" />
          <path fill="#eda62b" d="M-4 4h1v5h-1zm-2 2h5v1h-5zm32-6h1v5h-1zm-2 2h5v1h-5z" />
        </g>
      )}
      {down && (
        <g transform="translate(15 -13)">
          <path fill={ink} d="M2 0h10v2h2v10h-2v2H2v-2H0V2h2z" />
          <path fill="#ff695f" d="M2 2h10v10H2z" />
          <path stroke="white" strokeWidth="2" d="M4 4l6 6M10 4l-6 6" />
        </g>
      )}
    </g>
  )
})

export const Scenery = memo(function Scenery() {
  return (
    <g className="scenery" shapeRendering="crispEdges" pointerEvents="none">
      <defs>
        <g id="tuft">
          <path fill="#aed4bf" d="M0 6h2v2h3V4h2v3h2V5h2v3h-1v2H2V8H0z" />
          <path fill="#6faa93" d="M3 8h2v2H3zm3-1h1v2H6z" />
          <path fill="#bfdaca" d="M13 8h3v2h-3zM-5 5h2v1h-2z" />
        </g>
        <g id="pebble">
          <path fill="#c1d5d5" d="M0 5h2V2h4V1h4v2h2v4H0z" />
          <path fill="#91acae" d="M8 3h2v1h2v3H5V6h3z" />
          <path fill="#fff" d="M3 3h4v1H3z" />
        </g>
        <g id="bloom">
          <use href="#tuft" />
          <path fill="#dfa641" d="M2 2h3v3H2zM9 0h2v3H9z" />
          <path fill="#ffd367" d="M1 2h3v2H1zM8 0h2v2H8z" />
        </g>
      </defs>
      {[
        [64, 180, 0],
        [79, 195, 1],
        [142, 55, 0],
        [335, 72, 2],
        [383, 266, 0],
        [544, 89, 1],
        [611, 215, 0],
        [842, 56, 1],
        [872, 188, 2],
        [899, 202, 0],
        [863, 368, 1],
        [728, 336, 0],
        [290, 317, 1],
        [96, 382, 2],
        [56, 529, 1],
        [343, 518, 0],
        [389, 566, 1],
        [551, 484, 0],
        [608, 560, 2],
        [833, 546, 0],
        [900, 495, 1],
        [478, 195, 0],
      ].map(([x, y, i], k) => (
        <use
          key={k}
          href={["#tuft", "#pebble", "#bloom"][i]}
          transform={"translate(" + x + " " + y + ") scale(" + (k % 2 ? 1.45 : 1.9) + ")"}
        />
      ))}
    </g>
  )
})
