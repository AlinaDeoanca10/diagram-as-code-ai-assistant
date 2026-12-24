interface DemoModeBannerProps {
  mode?: string;
  compact?: boolean;
}

/** Reflect the actual backend parser; avoid labeling DeBERTa as rule-based. */
export function DemoModeBanner({ mode, compact = false }: DemoModeBannerProps) {
  const isDeberta = mode === "deberta";
  const label = isDeberta
    ? "DeBERTa AI + rules"
    : mode === "llm"
      ? "LLM extraction"
      : mode === "rules_demo"
        ? "Rule-based demo"
        : mode === "source_hybrid" ? "Source evidence + DeBERTa"
          : mode === "source" ? "Static source analysis" : mode === "source_saved" ? "Saved source analysis"
            : mode === "source_pending" ? "Source analysis" : "Architecture extraction";
  const message = isDeberta
    ? "Architecture extraction uses the local DeBERTa-v3-small hybrid pipeline (NER, relation classifier and lexical rules). Please review predicted edges."
    : mode === "llm"
      ? "Architecture extraction uses the configured local language model."
      : mode === "rules_demo"
        ? "Architecture extraction uses the rule-based baseline."
        : mode === "source_hybrid" ? "DeBERTa interpreted source-backed evidence. The graph follows the static source facts."
          : mode === "source" ? "This diagram is based on static source and deployment evidence."
            : mode === "source_saved" ? "This workspace predates the current source extractor. Generate from source again to update it."
            : mode === "source_pending" ? "Analysis starts with static evidence. The configured backend can interpret it with DeBERTa."
              : "Describe your software architecture to generate C4 diagrams.";

  return (
    <div className={`demo-banner${compact ? " demo-banner--compact" : ""}`} role="note" title={compact ? message : undefined}>
      <span className="demo-banner__badge">{label}</span>
      {!compact && <p>{message}</p>}
    </div>
  );
}
