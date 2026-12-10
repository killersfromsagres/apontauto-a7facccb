import { memo, useEffect, useId, useRef, useState } from "react";
import type { ClientTicketGroup } from "../domain";

// Two inexpensive native SVG curves; actual shape interpolation, not a sliding image.
const CURVES = [
  [
    "M -24 70 C 52 83 104 27 175 48 S 271 22 348 9",
    "M -24 61 C 58 39 105 76 175 45 S 274 42 348 4",
    "M -24 80 C 55 63 115 20 175 54 S 266 4 348 22",
  ],
  [
    "M -24 84 C 55 87 107 42 175 60 S 271 34 348 20",
    "M -24 75 C 58 53 105 89 175 57 S 274 54 348 15",
    "M -24 92 C 55 75 115 33 175 66 S 266 17 348 35",
  ],
] as const;
const TIMING = {
  open: ["14.3s", "-2s", "19.1s", "-8s"],
  completed: ["16.7s", "-6s", "21.3s", "-11s"],
  canceled: ["18.1s", "-9s", "23.7s", "-4s"],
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
            <stop offset="0" stopColor="currentColor" stopOpacity=".04" />
            <stop offset=".42" stopColor="currentColor" stopOpacity=".12" />
            <stop offset=".8" stopColor="currentColor" stopOpacity=".65" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".30" />
          </linearGradient>
        </defs>
        {CURVES.map((frames, index) => (
          <path key={index} d={frames[0]} fill="none" stroke={`url(#${id})`}
            strokeWidth={index === 0 ? 1 : 2.5} opacity={index === 0 ? .65 : .23}
            vectorEffect="non-scaling-stroke" strokeLinecap="round">
            {animate && <animate attributeName="d" values={[...frames, frames[0]].join(";")}
              keyTimes="0;.333;.667;1" calcMode="spline"
              keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
              dur={timing[index * 2]} begin={timing[index * 2 + 1]} repeatCount="indefinite" />}
          </path>
        ))}
      </svg>
    </span>
  );
});
