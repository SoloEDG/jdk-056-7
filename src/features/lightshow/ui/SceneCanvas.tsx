import { useEffect, useRef } from "react";
import { SEATS } from "../model/catalog";
import type { CandidateReport, Vec3 } from "../model/types";
import { add, scale } from "../lib/math3d";

const W = 980;
const H = 580;

type Props = {
  report: CandidateReport;
  time: number;
  view: "top" | "side";
  overlayPath: Vec3[] | null;
  overlayColor: string;
  selectedSeatId: string;
  selectedAircraft: number;
};

function luxColor(lux: number): string {
  const t = Math.min(1, Math.max(0, Math.log10(1 + lux * 2.2) / Math.log10(1 + 14)));
  // #2b3554 -> #c98a2b -> #ffe9b8
  const c0 = [43, 53, 84];
  const c1 = [201, 138, 43];
  const c2 = [255, 233, 184];
  const a = t < 0.5 ? c0 : c1;
  const b = t < 0.5 ? c1 : c2;
  const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const rgb = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function SceneCanvas({
  report,
  time,
  view,
  overlayPath,
  overlayColor,
  selectedSeatId,
  selectedAircraft,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dt = report.times[1] - report.times[0];
    const ti = Math.min(report.times.length - 1, Math.max(0, Math.round(time / dt)));
    const frame = report.frames[ti];
    const duration = report.times[report.times.length - 1];

    // ---- 坐标投影（等比自适应） ----
    const axisOf = (p: Vec3): [number, number] => (view === "top" ? [p.x, p.y] : [p.y, p.z]);
    const points: Vec3[] = [...SEATS.map((s) => s.pos), ...report.frames.map((f) => f.pos)];
    if (overlayPath) points.push(...overlayPath);
    report.snaps[ti].forEach((s) => {
      points.push(s.pos, s.lamp);
      if (s.spot) points.push(s.spot);
    });
    let minA = Infinity;
    let maxA = -Infinity;
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of points) {
      const [a, b] = axisOf(p);
      minA = Math.min(minA, a);
      maxA = Math.max(maxA, a);
      minB = Math.min(minB, b);
      maxB = Math.max(maxB, b);
    }
    const padA = Math.max(40, (maxA - minA) * 0.06);
    const padB = Math.max(40, (maxB - minB) * 0.1);
    minA -= padA;
    maxA += padA;
    minB -= padB;
    maxB += padB;
    const scalePx = Math.min((W - 70) / (maxA - minA), (H - 70) / (maxB - minB));
    const cA = (minA + maxA) / 2;
    const cB = (minB + maxB) / 2;
    const map = (p: Vec3): [number, number] => {
      const [a, b] = axisOf(p);
      const sx = W / 2 + (a - cA) * scalePx;
      const sy = H / 2 - (b - cB) * scalePx;
      return [sx, sy];
    };

    // ---- 背景 ----
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b1226");
    bg.addColorStop(1, "#070b16");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ---- 网格 ----
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillStyle = "rgba(143,163,200,.55)";
    const step = 50;
    const startA = Math.floor(minA / step) * step;
    ctx.strokeStyle = "rgba(120,150,220,.10)";
    for (let a = startA; a <= maxA; a += step) {
      const p1 = map(view === "top" ? { x: a, y: cB, z: 0 } : { x: cA, y: a, z: cB });
      const p2 = map(view === "top" ? { x: a, y: cB, z: 0 } : { x: cA, y: a, z: cB });
      void p1;
      void p2;
      // 竖线（常量 A 轴）
      const top = map(view === "top" ? { x: a, y: minB, z: 0 } : { x: 0, y: a, z: maxB });
      const bot = map(view === "top" ? { x: a, y: maxB, z: 0 } : { x: 0, y: a, z: minB });
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      ctx.lineTo(bot[0], bot[1]);
      ctx.stroke();
      ctx.fillText(`${a}`, top[0] + 3, H - 8);
    }
    const startB = Math.floor(minB / step) * step;
    for (let b = startB; b <= maxB; b += step) {
      const left = map(view === "top" ? { x: minA, y: b, z: 0 } : { x: minA, y: 0, z: b });
      const right = map(view === "top" ? { x: maxA, y: b, z: 0 } : { x: maxA, y: 0, z: b });
      ctx.beginPath();
      ctx.moveTo(left[0], left[1]);
      ctx.lineTo(right[0], right[1]);
      ctx.stroke();
      ctx.fillText(`${b}`, 6, left[1] - 3);
    }

    // 侧视地面
    if (view === "side") {
      const g1 = map({ x: 0, y: minA, z: 0 });
      const g2 = map({ x: 0, y: maxA, z: 0 });
      ctx.strokeStyle = "rgba(160,180,220,.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(g1[0], g1[1]);
      ctx.lineTo(g2[0], g2[1]);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // ---- 看台区域 ----
    const standCorners = [
      map({ x: -82, y: -8, z: 0 }),
      map({ x: 82, y: -8, z: 0 }),
      map({ x: 82, y: 30, z: 0 }),
      map({ x: -82, y: 30, z: 0 }),
    ];
    ctx.beginPath();
    standCorners.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = "rgba(70,92,150,.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(140,170,255,.28)";
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    const standLabel = map({ x: -82, y: 30, z: 0 });
    ctx.fillStyle = "rgba(160,185,240,.8)";
    ctx.font = "11px PingFang SC, sans-serif";
    ctx.fillText("观众看台（3 排 × 8 席）", standLabel[0] + 4, standLabel[1] - 6);

    // ---- 另一方案路径（叠加） ----
    if (overlayPath) {
      ctx.strokeStyle = overlayColor;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      overlayPath.forEach((p, i) => {
        const [x, y] = map(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // ---- 当前方案中心线 ----
    ctx.strokeStyle = report.scheme.color;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    report.frames.forEach((f, i) => {
      const [x, y] = map(f.pos);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 方向箭头
    ctx.fillStyle = report.scheme.color;
    for (let n = 10; n < report.frames.length - 4; n += 22) {
      const a = map(report.frames[n].pos);
      const b = map(report.frames[n + 2].pos);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      ctx.save();
      ctx.translate(a[0], a[1]);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -4.5);
      ctx.lineTo(-5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const [entryX, entryY] = map(report.frames[0].pos);
    const [exitX, exitY] = map(report.frames[report.frames.length - 1].pos);
    ctx.font = "11px PingFang SC, sans-serif";
    ctx.fillText("入口", entryX + 8, entryY + 14);
    ctx.fillText("出口", exitX - 28, exitY - 10);

    // ---- 光束锥 / 灯轴 / 落点 ----
    const beamLen = 250;
    report.snaps[ti].forEach((snap, i) => {
      const p0 = map(snap.lamp);
      const p1 = map({
        x: snap.lamp.x + snap.axis.x * beamLen,
        y: snap.lamp.y + snap.axis.y * beamLen,
        z: snap.lamp.z + snap.axis.z * beamLen,
      });
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const hw = len * Math.tan((report.lamp.beamHalfDeg * Math.PI) / 180);
      const ex = -uy * hw;
      const ey = ux * hw;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0] + ex, p1[1] + ey);
      ctx.lineTo(p1[0] - ex, p1[1] - ey);
      ctx.closePath();
      ctx.fillStyle = report.lamp.color;
      ctx.globalAlpha = i === selectedAircraft ? 0.12 : 0.06;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = report.lamp.color;
      ctx.globalAlpha = i === selectedAircraft ? 0.85 : 0.4;
      ctx.lineWidth = i === selectedAircraft ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (snap.spot) {
        const [sx, sy] = map(snap.spot);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 12);
        g.addColorStop(0, report.lamp.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // ---- 席位（按当前收到的总亮度着色） ----
    SEATS.forEach((seat, k) => {
      const [sx, sy] = map(seat.pos);
      const lux = report.seatTotal[k][ti];
      const r = seat.critical ? 5 : 3.6;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = luxColor(lux);
      ctx.fill();
      if (seat.critical) {
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (seat.id === selectedSeatId) {
        ctx.beginPath();
        ctx.arc(sx, sy, 9, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    });

    // ---- 选中席位 × 选中飞机的链路 ----
    const selK = SEATS.findIndex((s) => s.id === selectedSeatId);
    if (selK >= 0) {
      const seat = SEATS[selK];
      const snap = report.snaps[ti][selectedAircraft];
      const [lx, ly] = map(snap.lamp);
      const [kx, ky] = map(seat.pos);
      const blocked = report.seatBlocked[selK][selectedAircraft][ti];
      const lux = report.seatAirLux[selK][selectedAircraft][ti];
      ctx.strokeStyle = blocked ? "#ff5d73" : "#5fd0a8";
      ctx.lineWidth = 2;
      ctx.setLineDash(blocked ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(kx, ky);
      ctx.stroke();
      ctx.setLineDash([]);
      const mx = (lx + kx) / 2;
      const my = (ly + ky) / 2;
      const label = blocked ? "遮挡" : `E=${lux.toFixed(2)} lx`;
      ctx.font = "10px ui-monospace, monospace";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(8,12,24,.85)";
      ctx.fillRect(mx - tw / 2 - 4, my - 20, tw + 8, 15);
      ctx.fillStyle = blocked ? "#ff8a98" : "#9ff0cf";
      ctx.fillText(label, mx - tw / 2, my - 9);
    }

    // ---- 飞机姿态 glyph ----
    report.snaps[ti].forEach((snap, i) => {
      const [px, py] = map(snap.pos);
      const [nx, ny] = map(add(snap.pos, scale(snap.basis.n, 9)));
      const [tx, ty] = map(add(snap.pos, scale(snap.basis.n, -7)));
      const [rx, ry] = map(add(snap.pos, scale(snap.basis.r, 12)));
      const [lx2, ly2] = map(add(snap.pos, scale(snap.basis.r, -12)));
      const selected = i === selectedAircraft;
      // 机翼
      ctx.strokeStyle = selected ? "#ffd166" : "rgba(190,205,245,.85)";
      ctx.lineWidth = selected ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(lx2, ly2);
      ctx.lineTo(rx, ry);
      ctx.stroke();
      // 机身
      ctx.strokeStyle = "#eef3ff";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      // 灯点
      const [lpX, lpY] = map(snap.lamp);
      ctx.fillStyle = report.lamp.color;
      ctx.shadowColor = report.lamp.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(lpX, lpY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (selected) {
        ctx.beginPath();
        ctx.arc(px, py, 17, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,209,102,.9)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = "#ffd166";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText(`AC-${String(i + 1).padStart(2, "0")}`, px + 12, py - 12);
      }
    });

    // ---- HUD ----
    ctx.fillStyle = "rgba(10,16,34,.78)";
    const hudLines = [
      `${report.scheme.name}  ·  ${view === "top" ? "俯视平面" : "侧向剖面"}`,
      `t=${time.toFixed(1)} / ${duration.toFixed(1)} s   采样 ${ti + 1}/${report.times.length}`,
      `ψ ${frame.psiDeg.toFixed(0)}°   θ ${frame.thetaDeg.toFixed(1)}°   φ ${frame.phiDeg.toFixed(1)}°`,
      `${report.lamp.code}  λ=${report.config.lambdaDeg.toFixed(0)}°  P=${report.powerUsedW.toFixed(0)}W  E_min 门槛 ${report.config.minLux.toFixed(2)} lx`,
    ];
    ctx.font = "11px ui-monospace, monospace";
    const hudW = 330;
    ctx.fillRect(12, 12, hudW, 78);
    ctx.strokeStyle = "rgba(140,170,255,.25)";
    ctx.strokeRect(12, 12, hudW, 78);
    hudLines.forEach((line, i) => {
      ctx.fillStyle = i === 0 ? report.scheme.color : "#c6d4f2";
      ctx.fillText(line, 22, 31 + i * 17);
    });

    // 亮度色标
    const barX = W - 190;
    const barY = H - 26;
    const grad = ctx.createLinearGradient(barX, 0, barX + 150, 0);
    grad.addColorStop(0, "#2b3554");
    grad.addColorStop(0.5, "#c98a2b");
    grad.addColorStop(1, "#ffe9b8");
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, 150, 8);
    ctx.fillStyle = "#8fa3c8";
    ctx.font = "10px PingFang SC, sans-serif";
    ctx.fillText("席位收到亮度 低 → 高", barX, barY - 5);
  }, [report, time, view, overlayPath, overlayColor, selectedSeatId, selectedAircraft]);

  return <canvas ref={ref} width={W} height={H} className="scene-canvas" aria-label="上升转弯灯光场景预览" />;
}
