import "./pulsar-pulse-logo.css";

// Both official PNGs share the same native 345 × 270 monogram coordinates.
// Keep the artwork unmodified; only the ECG contour receives animated light.
const PULSE_CONTOUR = "M 12 115 C 42 115 106 112 148 111 L 174 41 L 204 142 L 218 112 C 252 112 291 115 323 117 Q 325 118 323 120 L 225 125 L 203 176 L 174 82 L 156 125 L 12 122 Q 7 119 12 115 Z";
const PULSE_CENTER = "M 12 119 L 152 119 L 174 61 L 203 158 L 221 119 L 322 119";

type PulsarPulseLogoProps = {
  className?: string;
  variant?: "wordmark" | "monogram";
  alt?: string;
};

export function PulsarPulseLogo({
  className = "",
  variant = "wordmark",
  alt = "Pulsar One",
}: PulsarPulseLogoProps) {
  const compact = variant === "monogram";
  const width = compact ? 345 : 1272;
  return (
    <div className={`pulsar-pulse-logo pulsar-pulse-logo--${variant} ${className}`}>
      <img
        src={compact ? "/pulsar-one-monograma-oficial.png" : "/pulsar-one-oficial.png"}
        alt={alt}
        width={width}
        height={270}
        draggable={false}
        decoding="async"
      />
      <svg className="pulsar-pulse-overlay" viewBox={`0 0 ${width} 270`} aria-hidden="true" focusable="false">
        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          <path className="pulsar-pulse-trace pulsar-pulse-glow" d={PULSE_CONTOUR} pathLength={100} stroke="#74e6ff" strokeWidth={12} />
          <path className="pulsar-pulse-trace pulsar-pulse-edge" d={PULSE_CONTOUR} pathLength={100} stroke="#a5f2ff" strokeWidth={6} />
          <path className="pulsar-pulse-trace pulsar-pulse-core" d={PULSE_CONTOUR} pathLength={100} stroke="#ffffff" strokeWidth={3.5} />
          <path className="pulsar-pulse-heartbeat" d={PULSE_CENTER} stroke="#e9fbff" strokeWidth={6} />
        </g>
      </svg>
    </div>
  );
}
