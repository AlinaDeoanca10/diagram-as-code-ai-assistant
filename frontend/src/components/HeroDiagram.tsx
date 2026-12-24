/**
 * Decorative mini C4 diagram for the page header.
 * Pure illustration: it is not generated from any backend data.
 */
export function HeroDiagram({ editor = false }: { editor?: boolean }) {
  return (
    <svg
      className="hero-diagram"
      viewBox={editor ? "0 24 440 232" : "0 0 440 280"}
      role="img"
      aria-label={editor ? "Illustration of a person interacting with an application and an external payment system"
        : "Illustration of a small C4 diagram: a person using a system made of containers that talks to an external system"}
    >
      {editor && (
        <g className="hd-waves" aria-hidden="true">
          <path d="M-20 87C53 34 71 139 133 127S230 31 299 102 380 36 461 65" />
          <path d="M-20 203C66 154 92 213 157 238S256 162 310 201 377 175 461 174" />
        </g>
      )}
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
      <rect x="352" y={editor ? "122" : "118"} width={editor ? "81" : "70"} height={editor ? "36" : "44"} rx="10" className="hd-external" />

      {/* labels */}
      <text x={editor ? "226" : "213"} y="85" className="hd-text">Web app</text>
      <text x={editor ? "226" : "213"} y="145" className="hd-text">API</text>
      <text x={editor ? "226" : "213"} y="205" className="hd-text">Database</text>
      <text x={editor ? "402" : "387"} y="145" className={editor ? "hd-text hd-text--external" : "hd-text"}>Payments</text>
      <text x="128" y="54" className="hd-boundary-text">Your system</text>

      {editor && (
        <g className="hd-icons" aria-hidden="true">
          <path d="M174 73h16v13h-16zM174 77h16" />
          <path d="m179 135-5 5 5 5m7-10 5 5-5 5m-2-12-3 14" />
          <ellipse cx="182" cy="195" rx="8" ry="3" />
          <path d="M174 195v10c0 4 16 4 16 0v-10m-16 5c0 4 16 4 16 0" />
          <path d="M359 133h15v14h-15zM359 138h15m-12 5h4" />
        </g>
      )}

      {/* travelling signals */}
      <circle r="5" className="hd-signal hd-signal--1" />
      <circle r="5" className="hd-signal hd-signal--2" />
      <circle r="5" className="hd-signal hd-signal--3" />
      <circle r="5" className="hd-signal hd-signal--4" />
    </svg>
  );
}
