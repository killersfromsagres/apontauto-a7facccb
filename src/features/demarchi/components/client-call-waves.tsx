import { memo, useEffect, useId, useRef, useState } from "react";

// Every keyframe uses the same two cubic Bézier segments, so native SVG
// interpolates actual curves rather than translating a flat background image.
const WAVES = [
  {
    duration: "13.7s", begin: "-2.4s", width: 2.1, opacity: .66,
    frames: [
      "M -90 250 C 130 258 254 136 453 135 C 665 134 779 16 1090 -20",
      "M -90 226 C 140 280 285 186 453 104 C 633 16 825 93 1090 -25",
      "M -90 260 C 110 170 260 215 453 153 C 674 82 785 -30 1090 23",
      "M -90 230 C 130 265 278 82 453 111 C 661 151 828 44 1090 -20",
    ],
  },
  {
    duration: "17.3s", begin: "-9.1s", width: 1.4, opacity: .45,
    frames: [
      "M -90 278 C 148 270 282 181 480 166 C 690 150 830 23 1090 -8",
      "M -90 250 C 160 190 305 234 480 139 C 670 36 821 82 1090 -28",
      "M -90 264 C 120 300 273 107 480 142 C 670 174 835 -12 1090 10",
      "M -90 272 C 135 228 278 218 480 177 C 689 134 833 64 1090 -30",
    ],
  },
  {
    duration: "20.9s", begin: "-4.7s", width: 8, opacity: .16,
    frames: [
      "M -90 285 C 120 293 302 187 492 179 C 690 170 822 48 1090 12",
      "M -90 263 C 164 280 326 223 492 151 C 688 66 828 88 1090 -7",
      "M -90 288 C 147 198 306 254 492 200 C 691 141 848 -12 1090 42",
      "M -90 270 C 154 313 320 133 492 162 C 699 197 846 30 1090 5",
    ],
  },
  {
    duration: "11.9s", begin: "-6.2s", width: 1.6, opacity: .43,
    frames: [
      "M -90 298 C 130 310 303 206 510 199 C 732 191 852 64 1090 29",
      "M -90 275 C 153 307 340 239 510 163 C 701 78 846 110 1090 15",
      "M -90 304 C 130 220 318 281 510 214 C 724 140 861 5 1090 62",
      "M -90 285 C 140 315 324 163 510 186 C 713 212 854 65 1090 22",
    ],
  },
  {
    duration: "23.1s", begin: "-14.6s", width: 17, opacity: .10,
    frames: [
      "M -90 321 C 145 323 331 224 530 224 C 752 224 876 92 1090 44",
      "M -90 295 C 170 328 352 264 530 189 C 727 106 866 129 1090 25",
      "M -90 325 C 140 237 334 302 530 232 C 746 155 884 30 1090 80",
      "M -90 306 C 151 333 344 189 530 211 C 736 235 875 93 1090 34",
    ],
  },
] as const;

export const ClientCallWaves = memo(function ClientCallWaves() {
  const gradientId = "dem-call-wave-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const svgRef = useRef<SVGSVGElement>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const sync = () => {
      setMoving(!preference.matches);
      // Native pause/resume preserves the curve phase, without React frame updates.
      if (preference.matches || document.hidden || !visible) svg.pauseAnimations?.();
      else svg.unpauseAnimations?.();
    };
    const observer = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); })
      : null;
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

  return (
    <svg ref={svgRef} className="dem-call-waves" viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1000" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#88dcff" stopOpacity=".08" />
          <stop offset=".34" stopColor="#85d7ff" stopOpacity=".27" />
          <stop offset=".7" stopColor="#a0e8ff" stopOpacity=".72" />
          <stop offset="1" stopColor="#bdeeff" stopOpacity=".56" />
        </linearGradient>
      </defs>
      {WAVES.map((wave) => (
        <path key={wave.duration} d={wave.frames[0]} fill="none"
          stroke={`url(#${gradientId})`} strokeWidth={wave.width} opacity={wave.opacity}
          strokeLinecap="round" vectorEffect="non-scaling-stroke">
          {moving && <animate attributeName="d"
            values={[...wave.frames, wave.frames[0]].join(";")}
            keyTimes="0;.25;.5;.75;1"
            keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"
            calcMode="spline" dur={wave.duration} begin={wave.begin} repeatCount="indefinite" />}
        </path>
      ))}
    </svg>
  );
});
