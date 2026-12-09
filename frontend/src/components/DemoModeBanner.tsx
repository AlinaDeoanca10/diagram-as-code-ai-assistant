interface DemoModeBannerProps {
  mode?: string;
}

/** Reflect the actual backend parser; avoid labeling DeBERTa as rule-based. */
export function DemoModeBanner({ mode }: DemoModeBannerProps) {
  const isDeberta = mode === "deberta";
  const label = isDeberta
    ? "DeBERTa AI + rules"
    : mode === "llm"
      ? "LLM extraction"
      : mode === "rules_demo"
        ? "Rule-based demo"
        : "Architecture extraction";
  const message = isDeberta
    ? "Architecture extraction uses the local DeBERTa-v3-small hybrid pipeline (NER, relation classifier and lexical rules). Please review predicted edges."
    : mode === "llm"
      ? "Architecture extraction uses the configured local language model."
      : mode === "rules_demo"
        ? "Architecture extraction uses the rule-based baseline."
        : "Describe your software architecture to generate C4 diagrams.";

  return (
    <div className="demo-banner" role="note">
      <span className="demo-banner__badge">{label}</span>
      <p>{message}</p>
    </div>
  );
}
