import { DOT_PATH, DOT_TRANSFORM, F_DOT, F_PATH, F_TRANSFORM, LOCKUP_WIDTH, WORD_PATH, WORD_TRANSFORM } from "./logoPaths";

// The fimo seal: an italic serif "f" in a mahogany seal with a double ring (the ledger's double rule)
// and a copper dot. "lockup" adds the wordmark. "inverse" is for mahogany backgrounds.
export default function Logo({ variant = "lockup", tone = "default", size = 40, className }: {
  variant?: "mark" | "lockup"; tone?: "default" | "inverse"; size?: number; className?: string;
}) {
  const inv = tone === "inverse";
  const seal = inv ? "#fff" : "var(--mahogany, #4A1D14)";
  const onSeal = inv ? "var(--mahogany, #4A1D14)" : "#fff";
  const sealDot = inv ? "var(--copper, #A85A3C)" : "#D9A88F";
  const mark = (
    <>
      <circle cx="256" cy="256" r="248" fill={seal} />
      <circle cx="256" cy="256" r="222" fill="none" stroke={onSeal} strokeWidth="6" />
      <circle cx="256" cy="256" r="207" fill="none" stroke={onSeal} strokeWidth="2" strokeOpacity=".55" />
      <path transform={F_TRANSFORM} fill={onSeal} d={F_PATH} />
      <circle cx={F_DOT[0]} cy={F_DOT[1]} r="20" fill={sealDot} />
    </>
  );
  if (variant === "mark") {
    return <svg className={className} viewBox="0 0 512 512" width={size} height={size} role="img" aria-label="fimo">{mark}</svg>;
  }
  return (
    <svg className={className} viewBox={`0 0 ${LOCKUP_WIDTH} 112`} height={size} width={(size * LOCKUP_WIDTH) / 112} role="img" aria-label="fimo">
      <g transform="scale(.21875)">{mark}</g>
      <path transform={WORD_TRANSFORM} fill={inv ? "#fff" : "var(--mahogany, #4A1D14)"} d={WORD_PATH} />
      <path transform={DOT_TRANSFORM} fill={inv ? "#D9A88F" : "var(--copper, #A85A3C)"} d={DOT_PATH} />
    </svg>
  );
}
