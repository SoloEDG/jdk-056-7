import {
  AIRFRAME_OCCLUDERS,
  AIRCRAFT_IDS,
  CRITICAL_SEAT_INDEX,
  LAMP_BY_ID,
  LAMPS,
  SCHEMES,
  SEATS,
} from "./catalog";
import { getGeometry, type Geometry } from "./geometry";
import type {
  CandidateConfig,
  CandidateReport,
  ComparisonResult,
  GridChoice,
  LampSpec,
  ShowPackage,
  TimeWindow,
  Vec3,
} from "./types";
import { DEG, clamp, curveRelative, mergeWindows, normalize } from "../lib/math3d";

/** 投影平面（看台中排所在 y 平面），用于画光束落点 */
export const SPOT_PLANE_Y = 12;

/** 由灯具安装角与姿态基求灯轴世界方向 */
export function mountAxis(
  lamp: LampSpec,
  lambdaDeg: number,
  basis: { n: Vec3; r: Vec3; u: Vec3 },
): Vec3 {
  const lambda = lambdaDeg * DEG;
  const mBody = normalize({
    x: lamp.mountForeAft,
    y: -Math.cos(lambda),
    z: -Math.sin(lambda),
  });
  return normalize({
    x: mBody.x * basis.n.x + mBody.y * basis.r.x + mBody.z * basis.u.x,
    y: mBody.x * basis.n.y + mBody.y * basis.r.y + mBody.z * basis.u.y,
    z: mBody.x * basis.n.z + mBody.y * basis.r.z + mBody.z * basis.u.z,
  });
}

export function powerUsed(lamp: LampSpec, capW: number): number {
  return Math.min(lamp.ratedW, capW);
}

/** 单元照度：给定几何单元与安装角，返回夹角/相对光强/照度 */
function cellLux(
  geo: Geometry,
  ti: number,
  i: number,
  k: number,
  lamp: LampSpec,
  lambdaDeg: number,
  powerW: number,
): { alphaDeg: number; lux: number } {
  const cell = geo.cells[ti][i][k];
  const lambda = lambdaDeg * DEG;
  const mBody = normalize({
    x: lamp.mountForeAft,
    y: -Math.cos(lambda),
    z: -Math.sin(lambda),
  });
  const cosA = clamp(mBody.x * cell.cn + mBody.y * cell.cr + mBody.z * cell.cu, -1, 1);
  const alphaDeg = Math.acos(cosA) / DEG;
  const rel = curveRelative(lamp.curve, alphaDeg);
  const lux = cell.blocked
    ? 0
    : (lamp.cdPerWattPeak * powerW * rel * Math.exp(-cell.dist / 3000)) / (cell.dist * cell.dist);
  return { alphaDeg, lux };
}

/** 完整评估当前候选配置（含全部席位时序、窗口、画布快照） */
export function evaluateCandidate(config: CandidateConfig): CandidateReport {
  const scheme = SCHEMES[config.schemeId];
  const lamp = LAMP_BY_ID[config.lampId] ?? LAMPS[0];
  const geo = getGeometry(scheme, config.thrust, lamp.mountPos);
  const { times, frames } = geo.trajectory;
  const T = times.length;
  const seatCount = SEATS.length;
  const powerW = powerUsed(lamp, config.powerCapW);

  const aircraftMin: number[][] = Array.from({ length: AIRCRAFT_IDS.length }, () =>
    new Array<number>(T).fill(Infinity),
  );
  const patternMin = new Array<number>(T).fill(Infinity);
  const seatTotal: number[][] = Array.from({ length: seatCount }, () => new Array<number>(T).fill(0));
  const seatAirLux: number[][][] = Array.from({ length: seatCount }, () =>
    Array.from({ length: AIRCRAFT_IDS.length }, () => new Array<number>(T).fill(0)),
  );
  const seatBlocked: boolean[][][] = Array.from({ length: seatCount }, () =>
    Array.from({ length: AIRCRAFT_IDS.length }, () => new Array<boolean>(T).fill(false)),
  );
  const snaps: CandidateReport["snaps"] = [];

  for (let ti = 0; ti < T; ti += 1) {
    const snapRow: CandidateReport["snaps"][number] = [];
    for (let i = 0; i < AIRCRAFT_IDS.length; i += 1) {
      const ac = geo.aircraft[ti][i];
      const axis = mountAxis(lamp, config.lambdaDeg, ac.basis);
      let spot: Vec3 | null = null;
      if (axis.y < -1e-6) {
        const t = (SPOT_PLANE_Y - ac.lamp.y) / axis.y;
        if (t > 0 && t < 2000) {
          spot = { x: ac.lamp.x + axis.x * t, y: SPOT_PLANE_Y, z: ac.lamp.z + axis.z * t };
        }
      }
      snapRow.push({
        pos: ac.pos,
        basis: ac.basis,
        lamp: ac.lamp,
        axis,
        spot,
        phiDeg: frames[ti].phiDeg,
        thetaDeg: frames[ti].thetaDeg,
      });

      for (let k = 0; k < seatCount; k += 1) {
        const cell = geo.cells[ti][i][k];
        const { lux } = cellLux(geo, ti, i, k, lamp, config.lambdaDeg, powerW);
        seatAirLux[k][i][ti] = lux;
        seatBlocked[k][i][ti] = cell.blocked;
        seatTotal[k][ti] += lux;
        if (CRITICAL_SEAT_INDEX.includes(k) && lux < aircraftMin[i][ti]) {
          aircraftMin[i][ti] = lux;
        }
      }
      if (aircraftMin[i][ti] < patternMin[ti]) patternMin[ti] = aircraftMin[i][ti];
    }
    snaps.push(snapRow);
  }

  // 遮挡窗口（逐飞机 × 逐席位）
  const blockedCriticalFlag = new Array<boolean>(T).fill(false);
  const occlusionWindows: TimeWindow[] = [];
  for (let i = 0; i < AIRCRAFT_IDS.length; i += 1) {
    for (let k = 0; k < seatCount; k += 1) {
      const flags = times.map((_, ti) => geo.cells[ti][i][k].blocked);
      if (CRITICAL_SEAT_INDEX.includes(k)) {
        flags.forEach((b, ti) => {
          if (b) blockedCriticalFlag[ti] = true;
        });
      }
      for (const w of mergeWindows(flags, times, geo.trajectory.dt)) {
        const mid = w.indices[Math.floor(w.indices.length / 2)];
        const cell = geo.cells[mid][i][k];
        occlusionWindows.push({
          kind: "occlusion",
          key: `occ-${i}-${k}-${w.start.toFixed(1)}`,
          aircraftId: AIRCRAFT_IDS[i],
          seatId: SEATS[k].id,
          occluder: cell.occluderLabel ?? "机身",
          start: w.start,
          end: w.end,
          worst: 0,
          worstAt: times[mid],
          label: `${AIRCRAFT_IDS[i]} → ${SEATS[k].name}：被${cell.occluderLabel ?? "机身"}遮挡`,
        });
      }
    }
  }
  occlusionWindows.sort((a, b) => a.start - b.start || a.aircraftId!.localeCompare(b.aircraftId!));

  // 照度不足窗口（按飞机：验收席位中的最差单灯照度）
  const dimWindows: TimeWindow[] = [];
  for (let i = 0; i < AIRCRAFT_IDS.length; i += 1) {
    const flags = aircraftMin[i].map((v) => v < config.minLux);
    for (const w of mergeWindows(flags, times, geo.trajectory.dt)) {
      let worst = Infinity;
      let worstIdx = w.indices[0];
      for (const idx of w.indices) {
        if (aircraftMin[i][idx] < worst) {
          worst = aircraftMin[i][idx];
          worstIdx = idx;
        }
      }
      dimWindows.push({
        kind: "dim",
        key: `dim-${i}-${w.start.toFixed(1)}`,
        aircraftId: AIRCRAFT_IDS[i],
        start: w.start,
        end: w.end,
        worst,
        worstAt: times[worstIdx],
        label: `${AIRCRAFT_IDS[i]} 主图案照度 ${worst.toFixed(2)} lx < ${config.minLux.toFixed(2)} lx`,
      });
    }
  }
  dimWindows.sort((a, b) => a.start - b.start);

  // 间距窗口
  const spacingFlags = geo.spacingSeries.map((d) => d < config.spacingMin);
  const spacingWindows: TimeWindow[] = mergeWindows(spacingFlags, times, geo.trajectory.dt).map((w) => {
    let worst = Infinity;
    let worstIdx = w.indices[0];
    for (const idx of w.indices) {
      if (geo.spacingSeries[idx] < worst) {
        worst = geo.spacingSeries[idx];
        worstIdx = idx;
      }
    }
    return {
      kind: "spacing" as const,
      key: `spc-${w.start.toFixed(1)}`,
      start: w.start,
      end: w.end,
      worst,
      worstAt: times[worstIdx],
      label: `编队相邻间距 ${worst.toFixed(1)} m < 要求 ${config.spacingMin.toFixed(0)} m`,
    };
  });

  let minLuxObserved = Infinity;
  let minLuxAt = 0;
  patternMin.forEach((v, ti) => {
    if (v < minLuxObserved) {
      minLuxObserved = v;
      minLuxAt = times[ti];
    }
  });
  const minSpacingObserved = Math.min(...geo.spacingSeries);
  const occlusionSeconds = blockedCriticalFlag.filter(Boolean).length * geo.trajectory.dt;
  const gateLuxPass = dimWindows.length === 0;
  const gateSpacingPass = spacingWindows.length === 0;

  return {
    config,
    scheme,
    lamp,
    times,
    frames,
    snaps,
    aircraftMin,
    patternMin,
    seatTotal,
    seatAirLux,
    seatBlocked,
    spacingMin: geo.spacingSeries,
    dimWindows,
    occlusionWindows,
    spacingWindows,
    minLuxObserved: Number.isFinite(minLuxObserved) ? minLuxObserved : 0,
    minLuxAt,
    minSpacingObserved,
    occlusionSeconds,
    feasible: gateLuxPass && gateSpacingPass,
    gateLuxPass,
    gateSpacingPass,
    powerUsedW: powerW,
  };
}

/** 网格搜索用的轻量评估（仅验收席位与门禁量） */
function evalChoice(
  geo: Geometry,
  lamp: LampSpec,
  lambdaDeg: number,
  powerCapW: number,
  minLux: number,
  spacingMin: number,
): GridChoice {
  const T = geo.trajectory.times.length;
  const powerW = powerUsed(lamp, powerCapW);
  let worstLux = Infinity;
  let minLuxAt = 0;
  let blockedCriticalCount = 0;
  for (let ti = 0; ti < T; ti += 1) {
    let frameWorst = Infinity;
    let blockedAny = false;
    for (let i = 0; i < AIRCRAFT_IDS.length; i += 1) {
      for (const k of CRITICAL_SEAT_INDEX) {
        const cell = geo.cells[ti][i][k];
        if (cell.blocked) blockedAny = true;
        const { lux } = cellLux(geo, ti, i, k, lamp, lambdaDeg, powerW);
        if (lux < frameWorst) frameWorst = lux;
      }
    }
    if (blockedAny) blockedCriticalCount += 1;
    if (frameWorst < worstLux) {
      worstLux = frameWorst;
      minLuxAt = geo.trajectory.times[ti];
    }
  }
  const minSpacing = Math.min(...geo.spacingSeries);
  const occlusionSeconds = blockedCriticalCount * geo.trajectory.dt;
  const luxPass = worstLux >= minLux - 1e-9;
  const spacingPass = minSpacing >= spacingMin - 1e-9;
  return {
    lampId: lamp.id,
    lambdaDeg,
    powerW,
    feasible: luxPass && spacingPass,
    minLux: worstLux,
    minLuxAt,
    minSpacing,
    occlusionSeconds,
    margin: minLux - minLux,
    score: 0,
  };
}

function lambdaGrid(lamp: LampSpec): number[] {
  if (!lamp.adjustable) return [lamp.lambdaDefaultDeg];
  const values: number[] = [];
  for (let l = lamp.lambdaMinDeg; l <= lamp.lambdaMaxDeg + 1e-9; l += 2) {
    values.push(Math.round(l * 10) / 10);
  }
  const max = lamp.lambdaMaxDeg;
  if (Math.abs(values[values.length - 1] - max) > 0.01) values.push(max);
  return values;
}

/** 对 A/B 两方案在全部灯具 × 安装角网格上搜索可行组合 */
export function compareSchemes(base: {
  powerCapW: number;
  minLux: number;
  spacingMin: number;
  thrust: number;
}): ComparisonResult {
  const evaluateScheme = (schemeId: "A" | "B") => {
    const scheme = SCHEMES[schemeId];
    const choices: GridChoice[] = [];
    for (const lamp of LAMPS) {
      const geo = getGeometry(scheme, base.thrust, lamp.mountPos);
      for (const lambda of lambdaGrid(lamp)) {
        const choice = evalChoice(geo, lamp, lambda, base.powerCapW, base.minLux, base.spacingMin);
        choice.margin = choice.minLux - base.minLux;
        choice.score = choice.margin - choice.occlusionSeconds * 0.02;
        choices.push(choice);
      }
    }
    const byScore = [...choices].sort(
      (a, b) =>
        b.score - a.score ||
        Math.abs(a.lambdaDeg - LAMP_BY_ID[a.lampId].lambdaDefaultDeg) -
          Math.abs(b.lambdaDeg - LAMP_BY_ID[b.lampId].lambdaDefaultDeg),
    );
    const best = byScore.find((c) => c.feasible) ?? null;
    return { schemeId, choices: byScore, best, feasibleCount: choices.filter((c) => c.feasible).length };
  };

  const A = evaluateScheme("A");
  const B = evaluateScheme("B");
  let recommendation: ComparisonResult["recommendation"] = null;
  const candidates = [A.best, B.best].filter((c): c is GridChoice => c !== null);
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const winner = candidates[0];
    recommendation = { schemeId: A.best === winner ? "A" : "B", choice: winner };
  }
  return { A, B, recommendation, ...base };
}

/** 生成确认后的演出包（灯具 + 安装角 + 功率 + 姿态 + 路径 + 时窗） */
export function buildShowPackage(config: CandidateConfig, report: CandidateReport): ShowPackage {
  const seatSummary = SEATS.map((seat, k) => {
    const series = report.seatTotal[k];
    return {
      seatId: seat.id,
      name: seat.name,
      minTotalLux: Math.min(...series),
      meanTotalLux: series.reduce((a, b) => a + b, 0) / series.length,
      occlusionSeconds: report.occlusionWindows
        .filter((w) => w.seatId === seat.id)
        .reduce((sum, w) => sum + (w.end - w.start), 0),
    };
  });

  const aircraftPath: Vec3[][] = AIRCRAFT_IDS.map((_, i) => report.snaps.map((row) => row[i].pos));

  return {
    kind: "airshow-ascending-turn-lighting",
    version: 1,
    generatedAt: new Date().toISOString(),
    coordinateSystem: "ENU meters, degrees; t=s; lux=illuminance",
    scenario: {
      title: "上升转弯 · 向观众发光的机队灯光校核",
      maneuver: `${report.scheme.name}：${report.scheme.deltaPsiDeg}° 上升转弯，历时 ${report.scheme.duration} s`,
      dt: report.times.length > 1 ? report.times[1] - report.times[0] : 0.1,
      duration: report.scheme.duration,
      gravity: 9.81,
      aircraftCount: AIRCRAFT_IDS.length,
      formationSpacingM: 52,
    },
    audience: SEATS,
    airframes: {
      occluders: AIRFRAME_OCCLUDERS,
      lampStationBody: { ...report.lamp.mountPos },
      massKg: 1250,
      wingAreaM2: 26,
    },
    confirmed: {
      scheme: report.scheme,
      lamp: report.lamp,
      installAngleDeg: config.lambdaDeg,
      powerCapW: config.powerCapW,
      powerUsedW: report.powerUsedW,
      thrustSetting: config.thrust,
      constraints: { minLux: config.minLux, spacingMin: config.spacingMin },
      metrics: {
        minLuxObserved: report.minLuxObserved,
        minLuxAt: report.minLuxAt,
        minSpacingObserved: report.minSpacingObserved,
        occlusionSeconds: report.occlusionSeconds,
        feasible: report.feasible,
      },
      windows: {
        dim: report.dimWindows,
        occlusion: report.occlusionWindows,
        spacing: report.spacingWindows,
      },
    },
    attitudeTimeline: report.frames,
    aircraftPath,
    seatSummary,
  };
}

/** 席位亮度明细 CSV */
export function reportToCsv(report: CandidateReport): string {
  const geo = getGeometry(report.scheme, report.config.thrust, report.lamp.mountPos);
  const header = [
    "t_s",
    "aircraft",
    "seat_id",
    "seat_name",
    "row",
    "col",
    "alpha_deg",
    "single_lamp_lux",
    "seat_total_lux",
    "blocked",
    "occluder",
    "distance_m",
    "psi_deg",
    "theta_deg",
    "phi_deg",
  ];
  const lines = [header.join(",")];
  const lamp = report.lamp;
  for (let ti = 0; ti < report.times.length; ti += 1) {
    const f = report.frames[ti];
    for (let i = 0; i < AIRCRAFT_IDS.length; i += 1) {
      for (let k = 0; k < SEATS.length; k += 1) {
        const seat = SEATS[k];
        const cell = geo.cells[ti][i][k];
        const lambda = report.config.lambdaDeg * DEG;
        const mBody = normalize({ x: lamp.mountForeAft, y: -Math.cos(lambda), z: -Math.sin(lambda) });
        const cosA = clamp(mBody.x * cell.cn + mBody.y * cell.cr + mBody.z * cell.cu, -1, 1);
        const alpha = (Math.acos(cosA) / DEG).toFixed(2);
        lines.push(
          [
            report.times[ti].toFixed(1),
            AIRCRAFT_IDS[i],
            seat.id,
            `"${seat.name}"`,
            seat.row + 1,
            seat.col + 1,
            alpha,
            report.seatAirLux[k][i][ti].toFixed(4),
            report.seatTotal[k][ti].toFixed(4),
            cell.blocked ? 1 : 0,
            cell.occluderLabel ?? "",
            cell.dist.toFixed(1),
            f.psiDeg.toFixed(1),
            f.thetaDeg.toFixed(1),
            f.phiDeg.toFixed(1),
          ].join(","),
        );
      }
    }
  }
  return lines.join("\n");
}

export function downloadText(filename: string, text: string, mime = "application/json"): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1500);
}
