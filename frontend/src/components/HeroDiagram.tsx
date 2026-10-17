/**
 * Decorative mini C4 diagram for the page header.
 * Pure illustration: it is not generated from any backend data.
 */
export function HeroDiagram() {
  return (
    <svg
      className="hero-diagram"
      viewBox="0 0 440 280"
      role="img"
      aria-label="Illustration of a small C4 diagram: a person using a system made of containers that talks to an external system"
    >
      {/* system boundary */}
      <rect x="118" y="34" width="190" height="212" rx="18" className="hd-boundary" />

      {/* connectors */}
      <path id="hd-p1" d="M70 140 C 100 140, 110 80, 145 80" className="hd-line" />
      <path id="hd-p2" d="M213 98 L 213 122" className="hd-line" />
      <path id="hd-p3" d="M213 158 L 213 182" className="hd-line" />
      <path id="hd-p4" d="M281 140 C 320 140, 330 140, 352 140" className="hd-line" />

      {/* person */}
      <circle cx="44" cy="112" r="14" className="hd-person" />
      <rect x="20" y="128" width="48" height="34" rx="14" className="hd-person" />

      {/* containers */}
      <rect x="145" y="62" width="136" height="36" rx="9" className="hd-container" />
      <rect x="145" y="122" width="136" height="36" rx="9" className="hd-system" />
      <rect x="145" y="182" width="136" height="36" rx="9" className="hd-db" />

      {/* external */}
      <rect x="352" y="118" width="70" height="44" rx="10" className="hd-external" />

      {/* labels */}
      <text x="213" y="85" className="hd-text">Web app</text>
      <text x="213" y="145" className="hd-text">API</text>
      <text x="213" y="205" className="hd-text">Database</text>
      <text x="387" y="145" className="hd-text">Payments</text>
      <text x="128" y="54" className="hd-boundary-text">Your system</text>

      {/* travelling signals */}
      <circle r="5" className="hd-signal hd-signal--1" />
      <circle r="5" className="hd-signal hd-signal--2" />
      <circle r="5" className="hd-signal hd-signal--3" />
      <circle r="5" className="hd-signal hd-signal--4" />
    </svg>
  );
}