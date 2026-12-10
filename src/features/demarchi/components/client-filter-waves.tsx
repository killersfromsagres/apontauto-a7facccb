import { memo, useEffect, useId, useRef, useState } from "react";
import type { ClientTicketGroup } from "../domain";

// Two inexpensive native SVG curves; actual shape interpolation, not a sliding image.
const CURVES = [
  [
    "M -24 73 C 49 90 105 20 175 46 S 270 20 348 4",
    "M -24 63 C 55 30 108 86 175 38 S 273 52 348 10",
    "M -24 83 C 50 65 112 12 175 58 S 267 -3 348 26",
    "M -24 71 C 55 95 111 41 175 39 S 270 37 348 0",
  ],
  [
    "M -24 87 C 55 98 107 34 175 59 S 271 32 348 15",
    "M -24 75 C 58 44 105 100 175 50 S 274 62 348 22",
    "M -24 96 C 55 77 115 25 175 71 S 266 10 348 40",
    "M -24 84 C 52 106 111 54 175 52 S 270 49 348 12",
  ],
] as const;
const TIMING = {
  open: ["10.7s", "-2s", "15.9s", "-8s"],
  completed: ["12.3s", "-6s", "17.1s", "-11s"],
  canceled: ["13.9s", "-9s", "18.7s", "-4s"],
} as const;

export const ClientFilterWaves = memo(function ClientFilterWaves({ category }: { category: ClientTicketGroup }) {
  const id = "dem-filter-wave-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const sync = () => {
      setAnimate(!preference.matches);
      if (preference.matches || document.hidden || !visible) svg.pauseAnimations?.();
      else svg.unpauseAnimations?.();
    };
    const observer = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? false; sync(); })
      : null;
    visible = !observer;
    observer?.observe(svg);
    sync();
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer?.disconnect();
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const timing = TIMING[category];
  return (
    <span className="dem-filter-waves" aria-hidden="true">
      <svg ref={svgRef} viewBox="0 0 320 80" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="currentColor" stopOpacity=".06" />
            <stop offset=".36" stopColor="currentColor" stopOpacity=".20" />
            <stop offset=".73" stopColor="currentColor" stopOpacity=".83" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".38" />
          </linearGradient>
        </defs>
        {CURVES.map((frames, index) => (
          <path key={index} d={frames[0]} fill="none" stroke={`url(#${id})`}
            strokeWidth={index === 0 ? 1.3 : 3.4} opacity={index === 0 ? .8 : .27}
            vectorEffect="non-scaling-stroke" strokeLinecap="round">
            {animate && <animate attributeName="d" values={[...frames, frames[0]].join(";")}
              keyTimes="0;.25;.5;.75;1" calcMode="spline"
              keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
              dur={timing[index * 2]} begin={timing[index * 2 + 1]} repeatCount="indefinite" />}
          </path>
        ))}
      </svg>
    </span>
  );
});
