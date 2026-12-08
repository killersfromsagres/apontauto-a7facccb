import { useId } from "react";
import "./pulsar-pulse-logo.css";

// Contour traced against the supplied logo after trimming its black background.
// Coordinates use the native 1272 × 270 image; the outline scales with the artwork.
const PULSE_CONTOUR = "M 12 115 C 42 115 106 112 148 111 L 174 41 L 204 142 L 218 112 C 252 112 291 115 323 117 Q 325 118 323 120 L 225 125 L 203 176 L 174 82 L 156 125 L 12 122 Q 7 119 12 115 Z";

export function PulsarPulseLogo({ className = "" }: { className?: string }) {
  const clipId = `pulsar-pulse-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <div className={`pulsar-pulse-logo ${className}`}>
      <img src="/pulsar-one-oficial.png" alt="Pulsar One" width={1272} height={270} draggable={false} decoding="async" />
      <svg className="pulsar-pulse-overlay" viewBox="0 0 1272 270" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clipId}>
            <path d={PULSE_CONTOUR} stroke="#fff" strokeWidth={5} strokeLinejoin="round" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} fill="none" strokeLinejoin="round" strokeLinecap="round">
          <path className="pulsar-pulse-trace pulsar-pulse-glow" d={PULSE_CONTOUR} pathLength={100} stroke="#69ddff" strokeWidth={7} />
          <path className="pulsar-pulse-trace pulsar-pulse-edge" d={PULSE_CONTOUR} pathLength={100} stroke="#a5ecff" strokeWidth={3.6} />
          <path className="pulsar-pulse-trace pulsar-pulse-core" d={PULSE_CONTOUR} pathLength={100} stroke="#fff" strokeWidth={1.8} />
        </g>
      </svg>
    </div>
  );
}
