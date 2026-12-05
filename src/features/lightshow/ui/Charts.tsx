import { useRef } from "react";
import type { CandidateReport, LampSpec } from "../model/types";

export const AIRCRAFT_COLORS = ["#ff7a6b", "#ffd166", "#5fd0a8", "#7aa2ff", "#c792ea"];

const SVG_W = 940;
const SVG_H = 250;
const PAD = { l: 52, r: 16, t: 16, b: 30 };

function useSeek(onSeek: (t: number) => void, duration: number) {
  const ref = useRef<SVGSVGElement>(null);
  const handle = (event: React.MouseEvent<SVGSVGElement>) => {
    const svg = ref.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * SVG_W;
    const plotW = SVG_W - PAD.l - PAD.r;
    const ratio = Math.min(1, Math.max(0, (x - PAD.l) / plotW));
    onSeek(ratio * duration);
  };
  return { ref, handle };
}

function yScale(values: number[], min: number, maxExtra: number) {
  const peak = Math.max(min, ...values, 0.01);
  return { max: peak * maxExtra };
}

/** 灯具光度曲线（归一化）迷你图 */
export function LampCurve({ lamp, width = 150, height = 52 }: { lamp: LampSpec; width?: number; height?: number }) {
  const maxAngle = Math.max(...lamp.curve.map((p) => p.angle), 30);
  const pts = lamp.curve.map((p) => {
    const x = 4 + (p.angle / maxAngle) * (width - 8);
    const y = height - 6 - p.rel * (height - 12);
    return [x, y] as const;
  });
  const path = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${path} L${pts[pts.length - 1][0].toFixed(1)},${height - 6} L${pts[0][0].toFixed(1)},${height - 6} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="lamp-curve" aria-label={`${lamp.code} 光度曲线`}>
      <rect x={0} y={0} width={width} height={height} rx={4} fill="rgba(255,255,255,.04)" />
      <path d={area} fill={lamp.color} opacity={0.14} />
      <path d={path} fill="none" stroke={lamp.color} strokeWidth={1.8} />
      <text x={5} y={11} fill="#8fa3c8" fontSize={8} fontFamily="ui-monospace, monospace">
        0°
      </text>
      <text x={width - 26} y={11} fill="#8fa3c8" fontSize={8} fontFamily="ui-monospace, monospace">
        {maxAngle}°
      </text>
    </svg>
  );
}

/** 主图案最低照度时序：5 机各自对验收席的最差单灯照度 + 主图案包络 + 门槛 + 欠光带 */
export function PatternChart({
  report,
  time,
  onSeek,
}: {
  report: CandidateReport;
  time: number;
  onSeek: (t: number) => void;
}) {
  const duration = report.times[report.times.length - 1];
  const { ref, handle } = useSeek(onSeek, duration);
  const plotW = SVG_W - PAD.l - PAD.r;
  const plotH = SVG_H - PAD.t - PAD.b;
  const allValues = report.aircraftMin.flat();
  const yMax = yScale(allValues, report.config.minLux * 1.25, 1.12).max;
  const X = (t: number) => PAD.l + (t / duration) * plotW;
  const Y = (v: number) => PAD.t + plotH - Math.min(v / yMax, 1) * plotH;
  const line = (series: number[]) =>
    series.map((v, i) => `${i === 0 ? "M" : "L"}${X(report.times[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const playX = X(Math.min(time, duration));
  const dimBands: Array<[number, number]> = [];
  let start = -1;
  report.patternMin.forEach((v, i) => {
    const bad = v < report.config.minLux;
    if (bad && start < 0) start = i;
    if (!bad && start >= 0) {
      dimBands.push([report.times[start], report.times[i - 1] + report.times[1] - report.times[0]]);
      start = -1;
    }
  });
  if (start >= 0) dimBands.push([report.times[start], duration]);
  const yTicks = [0, yMax / 4, yMax / 2, (3 * yMax) / 4, yMax];

  return (
    <svg
      ref={ref}
      className="chart-svg"
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      onClick={handle}
      role="img"
      aria-label="主图案最低亮度时序图，点击可定位时刻"
    >
      {yTicks.map((v, i) => (
        <g key={i}>
          <line x1={PAD.l} x2={SVG_W - PAD.r} y1={Y(v)} y2={Y(v)} stroke="rgba(140,160,210,.14)" />
          <text x={PAD.l - 8} y={Y(v) + 3} textAnchor="end" fontSize={10} fill="#8fa3c8" fontFamily="ui-monospace, monospace">
            {v.toFixed(2)}
          </text>
        </g>
      ))}
      {Array.from({ length: Math.floor(duration / 2) + 1 }, (_, i) => i * 2).map((t) => (
        <text key={t} x={X(t)} y={SVG_H - 10} textAnchor="middle" fontSize={10} fill="#8fa3c8" fontFamily="ui-monospace, monospace">
          {t}s
        </text>
      ))}
      {dimBands.map(([a, b], i) => (
        <rect key={i} x={X(a)} y={PAD.t} width={Math.max(2, X(b) - X(a))} height={plotH} fill="rgba(255,93,115,.13)" />
      ))}
      <line
        x1={PAD.l}
        x2={SVG_W - PAD.r}
        y1={Y(report.config.minLux)}
        y2={Y(report.config.minLux)}
        stroke="#ff5d73"
        strokeWidth={1.6}
        strokeDasharray="6 4"
      />
      <text x={SVG_W - PAD.r} y={Y(report.config.minLux) - 5} textAnchor="end" fontSize={10} fill="#ff8a98">
        主图案最低亮度门槛 {report.config.minLux.toFixed(2)} lx
      </text>
      {report.aircraftMin.map((series, i) => (
        <path key={i} d={line(series)} fill="none" stroke={AIRCRAFT_COLORS[i]} strokeWidth={1.4} opacity={0.55} />
      ))}
      <path d={line(report.patternMin)} fill="none" stroke="#ffd166" strokeWidth={2.6} />
      <line x1={playX} x2={playX} y1={PAD.t} y2={PAD.t + plotH} stroke="#ffffff" strokeWidth={1.2} opacity={0.8} />
      <circle cx={playX} cy={Y(report.patternMin[Math.min(report.times.length - 1, Math.round((Math.min(time, duration) / report.times[1])))] ?? 0)} r={4} fill="#fff" stroke="#ffd166" strokeWidth={2} />
    </svg>
  );
}

/** 单个席位的实际接收亮度：5 盏灯分项 + 总和 */
export function SeatTraceChart({
  report,
  seatIndex,
  time,
  onSeek,
}: {
  report: CandidateReport;
  seatIndex: number;
  time: number;
  onSeek: (t: number) => void;
}) {
  const duration = report.times[report.times.length - 1];
  const { ref, handle } = useSeek(onSeek, duration);
  const plotW = SVG_W - PAD.l - PAD.r;
  const plotH = 150 - PAD.t - PAD.b + 30;
  const total = report.seatTotal[seatIndex];
  const perAc = report.seatAirLux[seatIndex];
  const yMax = Math.max(0.5, ...total) * 1.12;
  const X = (t: number) => PAD.l + (t / duration) * plotW;
  const Y = (v: number) => PAD.t + plotH - Math.min(v / yMax, 1) * plotH;
  const line = (series: number[]) =>
    series.map((v, i) => `${i === 0 ? "M" : "L"}${X(report.times[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const playX = X(Math.min(time, duration));
  return (
    <svg ref={ref} className="chart-svg" viewBox={`0 0 ${SVG_W} 180`} onClick={handle} role="img" aria-label="席位亮度时序图">
      {[0, yMax / 2, yMax].map((v, i) => (
        <g key={i}>
          <line x1={PAD.l} x2={SVG_W - PAD.r} y1={Y(v)} y2={Y(v)} stroke="rgba(140,160,210,.14)" />
          <text x={PAD.l - 8} y={Y(v) + 3} textAnchor="end" fontSize={10} fill="#8fa3c8" fontFamily="ui-monospace, monospace">
            {v.toFixed(1)}
          </text>
        </g>
      ))}
      {Array.from({ length: Math.floor(duration / 2) + 1 }, (_, i) => i * 2).map((t) => (
        <text key={t} x={X(t)} y={170} textAnchor="middle" fontSize={10} fill="#8fa3c8" fontFamily="ui-monospace, monospace">
          {t}s
        </text>
      ))}
      {perAc.map((series, i) => (
        <path key={i} d={line(series)} fill="none" stroke={AIRCRAFT_COLORS[i]} strokeWidth={1.1} opacity={0.5} />
      ))}
      <path d={`${line(total)} L${X(duration)},${Y(0)} L${X(0)},${Y(0)} Z`} fill="#7aa2ff" opacity={0.16} />
      <path d={line(total)} fill="none" stroke="#9fc0ff" strokeWidth={2.2} />
      <line x1={PAD.l} x2={SVG_W - PAD.r} y1={Y(report.config.minLux)} y2={Y(report.config.minLux)} stroke="#ff5d73" strokeWidth={1.2} strokeDasharray="5 4" opacity={0.8} />
      <line x1={playX} x2={playX} y1={PAD.t} y2={PAD.t + plotH} stroke="#ffffff" strokeWidth={1.1} opacity={0.75} />
    </svg>
  );
}
