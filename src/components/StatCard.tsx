interface StatCardProps {
  label: string;
  value: string | number;
  detail: string;
  icon: string;
}

export function StatCard({ label, value, detail, icon }: StatCardProps) {
  return (
    <article className="card metric-card">
      <span className="metric-symbol" aria-hidden="true">{icon}</span>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div className="metric-foot">{detail}</div>
    </article>
  );
}
