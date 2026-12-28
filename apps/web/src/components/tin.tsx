/** Each tea is a tin. The drawing comes from the product's own tone, so no image needs to load in a live. */
export function Tin({ tone, name, leaves = 5 }: Readonly<{ tone: string; name: string; leaves?: number }>) {
  return (
    <svg className="tin" viewBox="0 0 200 250" role="img" aria-label={`Lata de ${name}`}>
      <ellipse cx="100" cy="236" rx="78" ry="10" fill="#1d1233" opacity=".18" />
      <rect x="30" y="52" width="140" height="180" rx="10" fill={tone} />
      <rect x="30" y="52" width="26" height="180" rx="10" fill="#fff" opacity=".22" />
      <rect x="146" y="52" width="24" height="180" rx="10" fill="#1d1233" opacity=".16" />
      <rect x="24" y="22" width="152" height="38" rx="8" fill="#1d1233" />
      <rect x="24" y="22" width="152" height="9" rx="4.5" fill="#fff" opacity=".2" />
      <rect x="30" y="98" width="140" height="92" fill="#fff" />
      <g fill={tone}>
        {Array.from({ length: leaves }, (_, i) => (
          <path key={i} d="M0 0C10-8 12-26 0-38C-12-26-10-8 0 0Z" transform={`translate(100 160) rotate(${(i - (leaves - 1) / 2) * (150 / leaves)})`} />
        ))}
        <circle cx="100" cy="162" r="6" fill="#1d1233" />
      </g>
    </svg>
  );
}
