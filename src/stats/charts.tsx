export function Sparkline({ values, width = 160, height = 32 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * width},${height - 2 - ((v - min) / span) * (height - 4)}`)
    .join(' ');
  return (
    <svg width={width} height={height} aria-label="net WPM trend">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
}

const AXIS = '#52525b';

export interface Series {
  label: string;
  values: (number | null)[];
  color: string;
  dashed?: boolean;
}

/** About half the width of a date in the 10px label text. */
const HALF_DATE = 32;

/** Lines over a shared x axis of labels; null values leave a gap. */
export function LineChart({ labels, series, width = 640, height = 180 }: { labels: string[]; series: Series[]; width?: number; height?: number }) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (!labels.length || !all.length) return <div className="text-sm text-dim">No data yet.</div>;
  const pad = { l: 36, r: 8, t: 8, b: 22 };
  const max = Math.max(...all) * 1.1 || 1;
  const x = (i: number) => pad.l + (labels.length === 1 ? (width - pad.l - pad.r) / 2 : (i / (labels.length - 1)) * (width - pad.l - pad.r));
  const y = (v: number) => height - pad.b - (v / max) * (height - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-3xl" role="img" aria-label={series.map((s) => s.label).join(', ')}>
      <line x1={pad.l} x2={width - pad.r} y1={height - pad.b} y2={height - pad.b} stroke={AXIS} />
      {[0, 0.5, 1].map((f) => (
        <text key={f} x={pad.l - 6} y={y(max * f * 0.9) + 4} textAnchor="end" fontSize={10} fill="#82828c">
          {Math.round(max * f * 0.9)}
        </text>
      ))}
      {[0, labels.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
        <text key={i} x={Math.min(x(i), width - HALF_DATE)} y={height - 6} textAnchor="middle" fontSize={10} fill="#82828c">
          {labels[i]}
        </text>
      ))}
      {series.map((s) => {
        const segments: string[][] = [[]];
        s.values.forEach((v, i) => (v === null ? segments.push([]) : segments[segments.length - 1].push(`${x(i)},${y(v)}`)));
        return (
          <g key={s.label}>
            {segments.filter((p) => p.length > 1).map((p, i) => (
              <polyline key={i} points={p.join(' ')} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} />
            ))}
            {s.values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} />))}
          </g>
        );
      })}
    </svg>
  );
}

const oneDecimal = (v: number) => String(Math.round(v * 10) / 10);

/** Stacked bars, one per label. */
export function Bars({ labels, stacks, width = 640, height = 180 }: { labels: string[]; stacks: Series[]; width?: number; height?: number }) {
  const totals = labels.map((_, i) => stacks.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  if (!labels.length || Math.max(...totals) === 0) return <div className="text-sm text-dim">No errors recorded yet.</div>;
  const pad = { l: 36, r: 8, t: 8, b: 22 };
  const max = Math.max(...totals);
  const slot = (width - pad.l - pad.r) / labels.length;
  const barW = Math.max(2, Math.min(28, slot * 0.7));
  const h = (v: number) => (v / max) * (height - pad.t - pad.b);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-3xl" role="img" aria-label="error labels per 100 keys by day">
      <line x1={pad.l} x2={width - pad.r} y1={height - pad.b} y2={height - pad.b} stroke={AXIS} />
      <text x={pad.l - 6} y={pad.t + 8} textAnchor="end" fontSize={10} fill="#82828c">
        {oneDecimal(max)}
      </text>
      {labels.map((label, i) => {
        let base = height - pad.b;
        const cx = pad.l + slot * i + slot / 2;
        return (
          <g key={label}>
            {stacks.map((s) => {
              const v = s.values[i] ?? 0;
              if (!v) return null;
              base -= h(v);
              return (
                <rect key={s.label} x={cx - barW / 2} y={base} width={barW} height={h(v)} fill={s.color}>
                  <title>{`${label}: ${s.label} ${oneDecimal(v)}`}</title>
                </rect>
              );
            })}
            {(i === 0 || i === labels.length - 1) && (
              <text x={Math.min(cx, width - HALF_DATE)} y={height - 6} textAnchor="middle" fontSize={10} fill="#82828c">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
