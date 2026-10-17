interface DemoModeBannerProps {
  /** `mode` from the backend response; shown when available. */
  mode?: string;
}

/** States clearly that Lab 2 uses a rule-based parser, not an AI model. */
export function DemoModeBanner({ mode }: DemoModeBannerProps) {
  return (
    <div className="demo-banner" role="note">
      <span className="demo-banner__badge">Rule-based demo</span>
      <p>
        This Lab 2 prototype uses a <strong>deterministic, rule-based parser</strong> that only
        recognizes a fixed vocabulary (e.g. React, Spring Boot, FastAPI, PostgreSQL, Stripe). It is{" "}
        <strong>not AI-powered yet</strong>; LLM-based extraction is planned for Lab 3.
        {mode ? (
          <>
            {" "}
            Backend mode: <code>{mode}</code>.
          </>
        ) : null}
      </p>
    </div>
  );
}