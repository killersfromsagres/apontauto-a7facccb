import { useId } from "react";
import "./pulsar-pulse-logo.css";

// The coordinates match public/pulsar-one-oficial.png (1806 × 397).
// The original raster is never changed; only the existing pulse receives light.
export function PulsarPulseLogo({ className = "" }: { className?: string }) {
  const clipId = `pulsar-pulse-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const pulse = "M 20 180 L 212 179 L 242 92 L 284 236 L 308 179 L 448 178";
  return (
    <span className={`pulsar-pulse-logo ${className}`}>
      <img
        src="/pulsar-one-oficial.png"
        alt="Pulsar One"
        width={1806}
        height={397}
        draggable={false}
        decoding="async"
      />
      <svg className="pulsar-pulse-overlay" viewBox="0 0 1806 397" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clipId}>
            <path d="M 18 176 L 207 170 L 241 67 Q 244 62 247 73 L 284 211 L 302 170 L 451 175 L 451 182 L 313 188 L 287 258 Q 284 266 281 256 L 242 118 L 218 189 L 18 184 Z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path className="pulsar-pulse-beam pulsar-pulse-halo" d={pulse} pathLength={100} stroke="#7deaff" strokeWidth={15} />
          <path className="pulsar-pulse-beam pulsar-pulse-core" d={pulse} pathLength={100} stroke="#ffffff" strokeWidth={6} />
        </g>
      </svg>
    </span>
  );
}
