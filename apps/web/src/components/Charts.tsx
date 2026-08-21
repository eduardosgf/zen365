import { useMemo, useState } from 'react';
import type { Bet } from '@zen365/domain';
import { formatMoney } from '../lib/format';

interface ChartsProps {
  bets: Bet[];
}

interface DailyPoint {
  date: string; // YYYY-MM-DD
  profit: number;
  cumulative: number;
}

function dayKey(iso: string): string {
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function abbrMoney(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toFixed(1).replace('.', ',')}k`;
  return formatMoney(value);
}

function formatDayShort(iso: string): string {
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return iso;
  }
}

function buildDailyCumulative(bets: Bet[]): DailyPoint[] {
  // Resolvidas ordenadas por data de captura; lucro diário somado pela data.
  const resolved = bets.filter((b) => b.status !== 'pending' && b.profit !== null && Number.isFinite(b.profit)) as Array<Bet & { profit: number }>;

  // Agrupa lucro por dia (utc do timestamp captured).
  const byDay = new Map<string, number>();
  for (const bet of resolved) {
    const day = dayKey(bet.timestamp);
    if (!day) continue;
    byDay.set(day, (byDay.get(day) ?? 0) + bet.profit);
  }
  if (byDay.size === 0) return [];

  // Garante sequência contínua do menor ao maior dia (dias sem aposta
  // permanecem zerados — deixa a linha plana, não pula).
  const sortedDays = [...byDay.keys()].sort();
  const start = new Date(`${sortedDays[0]}T00:00:00`);
  const end = new Date(`${sortedDays[sortedDays.length - 1]}T00:00:00`);
  const points: DailyPoint[] = [];
  let cum = 0;
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const profit = byDay.get(iso) ?? 0;
    cum += profit;
    points.push({ date: iso, profit, cumulative: cum });
  }
  return points;
}

function buildAccountVolume(bets: Bet[]): Array<{ account: string; total: number }> {
  const byAccount = new Map<string, number>();
  for (const bet of bets) {
    if (!bet.account) continue;
    byAccount.set(bet.account, (byAccount.get(bet.account) ?? 0) + bet.stake);
  }
  return [...byAccount.entries()]
    .map(([account, total]) => ({ account, total }))
    .sort((a, b) => b.total - a.total);
}

export default function Charts({ bets }: ChartsProps) {
  const daily = useMemo(() => buildDailyCumulative(bets), [bets]);
  const byAccount = useMemo(() => buildAccountVolume(bets), [bets]);

  if (!daily.length && !byAccount.length) return null;

  return (
    <section className="charts-grid">
      {daily.length > 0 ? <ProfitChart points={daily} /> : null}
      {byAccount.length > 0 ? <VolumeChart data={byAccount} /> : null}
   </section>
  );
}

interface ProfitChartProps {
  points: DailyPoint[];
}

function ProfitChart({ points }: ProfitChartProps) {
  const W = 720;
  const H = 220;
  const PAD_L = 56;
  const PAD_R = 16;
  const PAD_T = 16;
  const PAD_B = 32;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const minCum = Math.min(0, ...points.map((p) => p.cumulative));
  const maxCum = Math.max(0, ...points.map((p) => p.cumulative));
  // Margem de respiro de 10% para a linha não encostar na borda.
  const rangePadded = (maxCum - minCum) || 1;
  const padY = rangePadded * 0.1;
  const yMin = minCum - padY;
  const yMax = maxCum + padY;

  const xAt = (i: number) => (points.length === 1 ? PAD_L + plotW / 2 : PAD_L + (i / (points.length - 1)) * plotW);
  const yAt = (v: number) => PAD_T + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(2)} ${yAt(p.cumulative).toFixed(2)}`).join(' ');
  const last = points[points.length - 1];
  const fillPath = `${path} L ${xAt(points.length - 1).toFixed(2)} ${yAt(yMin).toFixed(2)} L ${xAt(0).toFixed(2)} ${yAt(yMin).toFixed(2)} Z`;

  const yTicks = 4;
  const ticks: number[] = [];
  for (let i = 0; i <= yTicks; i++) ticks.push(yMin + ((yMax - yMin) * i) / yTicks);

  const [hover, setHover] = useState<number | null>(null);
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    if (px < PAD_L || px > W - PAD_R) {
      setHover(null);
      return;
    }
    const i = Math.round(((px - PAD_L) / plotW) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  const xLabelIdx = points.length <= 4
    ? points.map((_, i) => i)
    : [0, Math.floor((points.length - 1) / 3), Math.floor((2 * (points.length - 1)) / 3), points.length - 1];

  return (
    <div className="chart-card">
      <div className="chart-title">Lucro acumulado</div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Lucro acumulado ao longo do tempo"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {/* Gridlines horizontais (recessive) */}
        {ticks.map((t, i) => (
          <line key={i} x1={PAD_L} y1={yAt(t)} x2={W - PAD_R} y2={yAt(t)} stroke="var(--border)" strokeWidth={1} strokeDasharray="2 4" />
        ))}
        {/* Zero baseline (mais visível) */}
        <line x1={PAD_L} y1={yAt(0)} x2={W - PAD_R} y2={yAt(0)} stroke="var(--muted)" strokeWidth={1} opacity={0.4} />

        {/* Área preenchida (~10% do accent) */}
        <path d={fillPath} fill="var(--accent)" fillOpacity={0.12} stroke="none" />
        {/* Linha 2px */}
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

        {/* Dots: 5px quando hover; 2.5px sempre visíveis */}
        {points.map((p, i) => (
          <circle key={i} cx={xAt(i)} cy={yAt(p.cumulative)} r={hover === i ? 5 : 2.5} fill="var(--accent)" stroke="var(--panel-2)" strokeWidth={hover === i ? 2 : 0} />
        ))}

        {/* Y-axis labels (text tokens, nunca cor da série) */}
        {ticks.map((t, i) => (
          <text key={`yt-${i}`} x={PAD_L - 8} y={yAt(t) + 4} fill="var(--muted)" fontSize={11} textAnchor="end">
            {abbrMoney(t)}
         </text>
        ))}
        {/* X-axis labels */}
        {xLabelIdx.map((i) => (
          <text key={`xt-${i}`} x={xAt(i)} y={H - 8} fill="var(--muted)" fontSize={11} textAnchor="middle">
            {formatDayShort(points[i].date)}
         </text>
        ))}

        {/* Crosshair */}
        {hover !== null ? (
          <line x1={xAt(hover)} y1={PAD_T} x2={xAt(hover)} y2={H - PAD_B} stroke="var(--accent)" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
        ) : null}
     </svg>
      {hover !== null ? (() => {
        const pct = (xAt(hover) / W) * 100;
        const nearRight = pct > 80;
        const nearLeft = pct < 20;
        const alignStyle = nearRight
          ? { right: 0, left: 'auto', transform: 'none' }
          : nearLeft
            ? { left: 0, transform: 'none' }
            : { left: `calc(${pct}% + 0px)` };
        return (
          <div className="chart-tooltip" style={alignStyle}>
            <div className="tt-row"><span>Data</span><strong>{formatDayShort(points[hover].date)}</strong></div>
            <div className="tt-row"><span>Lucro do dia</span><strong style={{ color: points[hover].profit < 0 ? 'var(--lost)' : points[hover].profit > 0 ? 'var(--won)' : 'var(--text)' }}>{formatMoney(points[hover].profit)}</strong></div>
            <div className="tt-row"><span>Acumulado</span><strong style={{ color: points[hover].cumulative < 0 ? 'var(--lost)' : points[hover].cumulative > 0 ? 'var(--won)' : 'var(--text)' }}>{formatMoney(points[hover].cumulative)}</strong></div>
          </div>
        );
      })() : null}
      {/* Direct label do valor final sob a área (uma série só — não precisa de caixa de legenda) */}
      <div className="chart-end-label">Total {formatMoney(last.cumulative)}</div>
   </div>
  );
}

interface VolumeChartProps {
  data: Array<{ account: string; total: number }>;
}

function VolumeChart({ data }: VolumeChartProps) {
  const ROW_H = 28;
  const GAP = 8;
  const PAD_L = 140;
  const PAD_R = 90;
  const PAD_T = 16;
  const PAD_B = 8;
  const W = 720;
  const H = PAD_T + PAD_B + data.length * (ROW_H + GAP) - GAP;

  const maxTotal = Math.max(...data.map((d) => d.total));
  const plotW = W - PAD_L - PAD_R;
  const yAt = (i: number) => PAD_T + i * (ROW_H + GAP) + ROW_H / 2;
  const xEnd = (v: number) => (v / (maxTotal || 1)) * plotW;

  const [hover, setHover] = useState<number | null>(null);

  return (
    <div className="chart-card">
      <div className="chart-title">Volume apostado por conta</div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Volume apostado por conta bet365"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
      >
        {data.map((d, i) => {
          const x0 = PAD_L;
          const x1 = PAD_L + xEnd(d.total);
          const isHover = hover === i;
          return (
            <g key={d.account} onMouseEnter={() => setHover(i)}>
              {/* Nome da conta à esquerda, em mute */}
              <text x={PAD_L - 8} y={yAt(i) + 4} fill="var(--muted)" fontSize={12} textAnchor="end">
                {d.account}
             </text>
              {/* Trilho (residual) */}
              <rect x={x0} y={yAt(i) - 8} width={plotW} height={ROW_H - 8} rx={4} ry={4} fill="var(--panel-2)" />
              {/* Barra */}
              <rect
                x={x0}
                y={yAt(i) - 8}
                width={x1 - x0}
                height={ROW_H - 8}
                rx={4}
                ry={4}
                fill="var(--accent)"
                opacity={isHover ? 1 : 0.85}
              />
              {/* Valor à direita — direct label */}
              <text x={x1 + 8} y={yAt(i) + 4} fill="var(--text)" fontSize={12} fontWeight={isHover ? 600 : 500}>
                {formatMoney(d.total)}
             </text>
           </g>
          );
        })}
     </svg>
      {hover !== null ? (
        <div className="chart-tooltip chart-tooltip-bar" style={{ top: `${((yAt(hover) - ROW_H / 2) / H) * 100}%` }}>
          <div className="tt-row"><span>Conta</span><strong>{data[hover].account}</strong></div>
          <div className="tt-row"><span>Total apostado</span><strong>{formatMoney(data[hover].total)}</strong></div>
       </div>
      ) : null}
   </div>
  );
}
