import { memo } from "react"
import { Power } from "lucide-react"
import type { Replica } from "./engine"

export const Server = memo(function Server({
  role,
  up,
  selected = false,
}: Pick<Replica, "role" | "up"> & { selected?: boolean }) {
  const name = up ? role.toLowerCase() : "offline"
  const size = name === "leader" ? 222 : 200
  return (
    <g className="rack" pointerEvents="none">
      <use href="#footprint" transform={"scale(" + size / 200 + ")"} />
      {selected && (
        <path
          transform={"scale(" + size / 200 + ")"}
          d="M-83 18 L-28 -29 L83 -7 L28 40Z"
          stroke="#009c81"
          strokeWidth="4"
          fill="#70dac5"
          strokeLinejoin="round"
        />
      )}
      <image
        x={-size / 2}
        y={-size * 0.69}
        width={size}
        height={size}
        href={import.meta.env.BASE_URL + "hardware/" + name + ".webp"}
      />
      {!up && (
        <g transform="translate(-2 -52)">
          <circle r="23" fill="#351c21" stroke="#ff7566" strokeWidth="2" />
          <Power x="-12" y="-12" color="#ff9e92" strokeWidth={2.5} />
        </g>
      )}
    </g>
  )
})

// The tile axes follow the ground plane of the orthographic Blender camera.
export const Floor = memo(function Floor() {
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <filter id="soft-shadow" x="-60%" y="-90%" width="220%" height="280%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <filter id="contact-shadow" x="-20%" y="-30%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="2.8" />
        </filter>
        <path id="base" d="M-74 15L-24 -25L76 -5L24 36Z" />
        <g id="footprint" fill="#192d3d">
          <use
            href="#base"
            filter="url(#soft-shadow)"
            transform="translate(6 6) scale(1.13)"
            opacity=".32"
          />
          <use href="#base" filter="url(#contact-shadow)" transform="translate(1 1)" opacity=".43" />
        </g>
        <pattern id="tiles" width="116" height="116" patternUnits="userSpaceOnUse">
          <path d="M0 116V0H116" fill="none" stroke="#93a6b0" strokeOpacity=".44" strokeWidth="2" />
          <path d="M2 116V2H116" stroke="white" fill="none" strokeWidth="2" opacity=".8" />
          <circle cx="7" cy="7" r="1.6" fill="#80929d" opacity=".34" />
        </pattern>
        <pattern id="grate" width="6" height="49" patternUnits="userSpaceOnUse">
          <rect x="1" y="1" width="2.8" height="44" rx="1.3" fill="#82959f" />
        </pattern>
        <g id="vent">
          <rect
            x="7"
            y="7"
            width="102"
            height="102"
            rx="4"
            stroke="#96a9b5"
            strokeWidth="1.5"
            fill="#d6e0e5"
          />
          <rect x="12" y="12" width="92" height="92" rx="3" fill="url(#grate)" />
        </g>
      </defs>
      <g transform="translate(480 320) matrix(1 .2 .5 -.4 0 0)">
        <rect x="-6000" y="-6000" width="12000" height="12000" fill="url(#tiles)" />
        <g opacity=".36">
          <use href="#vent" x="-464" y="-232" />
          <use href="#vent" x="348" y="116" />
          <use href="#vent" x="-348" y="464" />
          <use href="#vent" x="232" y="-580" />
        </g>
      </g>
    </g>
  )
})
