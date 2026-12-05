import type { LampSpec, Occluder, SchemeDef, Seat } from "./types";
import { vec } from "../lib/math3d";

export const DT = 0.1; // 仿真采样步长 s
export const AIRCRAFT_COUNT = 5;
export const FORMATION_SPACING_M = 28; // 相邻飞机径向间距
export const FORMATION_VERTICAL_STEP_M = 2;
export const LAMP_STATION_BODY = vec(0.6, -1.06, 0.34); // 左翼根机身侧灯位（窄灯/探照灯）
export const WINGTIP_STATION_BODY = vec(1.1, -11.6, -0.25); // 左翼翼尖吊舱灯位（中/宽光束）

/** 观众看台：3 排 × 8 席，面向 +Y（飞行区方向） */
export function buildSeats(): Seat[] {
  const seats: Seat[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const x = -70 + col * 20;
      const y = row * 12;
      const z = 1.5 + row * 0.45;
      const critical = row >= 0 && col >= 2 && col <= 4; // 中央 3 列 × 3 排 = 9 个验收席
      seats.push({
        id: `R${row + 1}C${col + 1}`,
        name: `第${row + 1}排 ${col + 1}座`,
        row,
        col,
        pos: vec(x, y, z),
        critical,
      });
    }
  }
  return seats;
}

export const SEATS: Seat[] = buildSeats();
export const CRITICAL_SEAT_INDEX: number[] = SEATS.map((s, i) => (s.critical ? i : -1)).filter(
  (i) => i >= 0,
);

/** 机身遮挡几何（机体系 OBB）。灯位于左舷，转弯时主翼/机身可能切住光路。 */
export const AIRFRAME_OCCLUDERS: Occluder[] = [
  { id: "fuselage", label: "机身", center: vec(0, 0, 0), half: vec(7.2, 0.92, 1.15) },
  { id: "wing", label: "主翼", center: vec(1.1, 0, -0.25), half: vec(1.7, 11.2, 0.2) },
  { id: "tailplane", label: "水平尾翼", center: vec(-5.7, 0, 0.55), half: vec(1.25, 4.3, 0.16) },
  { id: "fin", label: "垂直尾翼", center: vec(-5.9, 0, 1.9), half: vec(1.05, 0.14, 1.7) },
];

/** 灯具目录：固定安装方向 + 可用光度曲线；部分型号支持安装角调整与功率限制 */
export const LAMPS: LampSpec[] = [
  {
    id: "fx24",
    name: " FX-24 固定角灯",
    code: "FX-24",
    kind: "medium",
    beamHalfDeg: 12,
    curve: [
      { angle: 0, rel: 1 },
      { angle: 4, rel: 0.97 },
      { angle: 8, rel: 0.82 },
      { angle: 12, rel: 0.55 },
      { angle: 16, rel: 0.3 },
      { angle: 22, rel: 0.1 },
      { angle: 30, rel: 0.02 },
      { angle: 40, rel: 0 },
    ],
    cdPerWattPeak: 900,
    ratedW: 110,
    adjustable: false,
    lambdaMinDeg: 24,
    lambdaMaxDeg: 24,
    lambdaDefaultDeg: 24,
    mountForeAft: 0,
    mountPos: LAMP_STATION_BODY,
    color: "#8fb4ff",
    note: "出厂固定安装角 λ=24°，中等光束，无法在现场调整。",
  },
  {
    id: "nl5",
    name: "NL-5 窄光束灯",
    code: "NL-5",
    kind: "narrow",
    beamHalfDeg: 5,
    curve: [
      { angle: 0, rel: 1 },
      { angle: 2, rel: 0.92 },
      { angle: 4, rel: 0.62 },
      { angle: 6, rel: 0.28 },
      { angle: 8, rel: 0.1 },
      { angle: 10, rel: 0.035 },
      { angle: 14, rel: 0.006 },
      { angle: 20, rel: 0.001 },
      { angle: 30, rel: 0 },
    ],
    cdPerWattPeak: 1500,
    ratedW: 100,
    adjustable: true,
    lambdaMinDeg: -15,
    lambdaMaxDeg: 90,
    lambdaDefaultDeg: 28,
    mountForeAft: 0,
    mountPos: LAMP_STATION_BODY,
    color: "#ff8a5c",
    note: "5° 窄光束、峰值光强高；侧倾时极易把光束转离看台。安装角 0–70° 可调。",
  },
  {
    id: "fl17",
    name: "FL-17 中光束可调灯",
    code: "FL-17",
    kind: "medium",
    beamHalfDeg: 17,
    curve: [
      { angle: 0, rel: 1 },
      { angle: 5, rel: 0.98 },
      { angle: 10, rel: 0.9 },
      { angle: 15, rel: 0.72 },
      { angle: 20, rel: 0.48 },
      { angle: 25, rel: 0.27 },
      { angle: 30, rel: 0.13 },
      { angle: 40, rel: 0.03 },
      { angle: 50, rel: 0.006 },
      { angle: 60, rel: 0 },
    ],
    cdPerWattPeak: 650,
    ratedW: 120,
    adjustable: true,
    lambdaMinDeg: -15,
    lambdaMaxDeg: 90,
    lambdaDefaultDeg: 30,
    mountForeAft: 0,
    mountPos: WINGTIP_STATION_BODY,
    color: "#ffd166",
    note: "17° 中光束，覆盖中央验收席；安装角 5–70° 可调，适合弯形优化。",
  },
  {
    id: "wl30",
    name: "WL-30 宽光束洗灯",
    code: "WL-30",
    kind: "wide",
    beamHalfDeg: 30,
    curve: [
      { angle: 0, rel: 1 },
      { angle: 10, rel: 0.97 },
      { angle: 20, rel: 0.86 },
      { angle: 30, rel: 0.66 },
      { angle: 40, rel: 0.42 },
      { angle: 50, rel: 0.22 },
      { angle: 60, rel: 0.1 },
      { angle: 75, rel: 0.02 },
      { angle: 90, rel: 0 },
    ],
    cdPerWattPeak: 260,
    ratedW: 150,
    adjustable: true,
    lambdaMinDeg: -20,
    lambdaMaxDeg: 90,
    lambdaDefaultDeg: 38,
    mountForeAft: 0,
    mountPos: WINGTIP_STATION_BODY,
    color: "#7ee0b8",
    note: "30° 宽光束，对姿态偏差最宽容；峰值光强低，受功率上限影响大。",
  },
  {
    id: "sp3",
    name: "SP-3 超窄探照灯",
    code: "SP-3",
    kind: "ultra",
    beamHalfDeg: 3,
    curve: [
      { angle: 0, rel: 1 },
      { angle: 1.5, rel: 0.85 },
      { angle: 3, rel: 0.5 },
      { angle: 4.5, rel: 0.2 },
      { angle: 6, rel: 0.07 },
      { angle: 8, rel: 0.015 },
      { angle: 10, rel: 0.003 },
      { angle: 14, rel: 0 },
    ],
    cdPerWattPeak: 2300,
    ratedW: 70,
    adjustable: true,
    lambdaMinDeg: -15,
    lambdaMaxDeg: 90,
    lambdaDefaultDeg: 30,
    mountForeAft: 0,
    mountPos: LAMP_STATION_BODY,
    color: "#ff5d73",
    note: "3° 超窄光束，适合远距离点睛；转弯姿态变化下几乎必然丢光（严格场景）。",
  },
];

export const LAMP_BY_ID: Record<string, LampSpec> = Object.fromEntries(
  LAMPS.map((lamp) => [lamp.id, lamp]),
);

/** 两套上升转弯方案：A=保持原路（紧弯、侧倾峰值大）；B=改变弯形（舒展宽弯、侧倾平缓） */
export const SCHEMES: Record<"A" | "B", SchemeDef> = {
  A: {
    id: "A",
    name: "方案 A · 保持原路",
    short: "原路紧弯",
    description:
      "沿用原计划的紧上升转弯：航向速率呈钟形剖面，中段峰值侧倾约 53°，窄光束随翼面扫离看台。",
    start: vec(0, 0, 96),
    psiStartDeg: 0,
    duration: 14,
    deltaPsiDeg: 150,
    speed: 35,
    rateProfile: "peak",
    zStart: 96,
    climbAtDefault: 62,
    color: "#ff7a6b",
    midPlacement: { pos: vec(0, 272, 122), psiDeg: 180 },
  },
  B: {
    id: "B",
    name: "方案 B · 改变弯形",
    short: "舒展宽弯",
    description:
      "把弯形改为以看台前方为圆心的大半径同心圆弧：航向速率恒定，峰值侧倾约 28°，各机沿同心半径排列，左舷灯始终指向看台一侧。",
    start: vec(0, 0, 96),
    psiStartDeg: 115,
    duration: 14.4,
    deltaPsiDeg: 130,
    speed: 33,
    rateProfile: "steady",
    zStart: 96,
    climbAtDefault: 46,
    color: "#5fd0a8",
    midPlacement: { pos: vec(0, 244, 119), psiDeg: 180 },
    arc: { center: vec(0, 34, 0), radius: 210, radialStartDeg: 25, radialSpanDeg: 130 },
  },
};

export const DEFAULT_CONFIG = {
  schemeId: "A" as const,
  lampId: "nl5",
  lambdaDeg: LAMP_BY_ID.nl5.lambdaDefaultDeg,
  powerCapW: 120,
  minLux: 0.35,
  spacingMin: 24,
  thrust: 0.78,
};

/** 严格无解预设：超窄灯 + 低功率上限 + 高亮度门槛 */
export const STRICT_PRESET = {
  lampId: "sp3",
  lambdaDeg: LAMP_BY_ID.sp3.lambdaDefaultDeg,
  powerCapW: 55,
  minLux: 1.0,
  spacingMin: 24,
  thrust: 0.82,
  schemeId: "A" as const,
};

export const AIRCRAFT_IDS: string[] = Array.from({ length: AIRCRAFT_COUNT }, (_, i) => `AC-${String(i + 1).padStart(2, "0")}`);

/** 飞机/动力参数（用于由加速与推力反推姿态） */
export const AIRFRAME_DYN = {
  massKg: 1250,
  wingAreaM2: 26,
  rho: 1.225,
  cl0: 0.22,
  cAlphaPerRad: 5.4,
  cd0: 0.03,
  kCd: 0.06,
  thrustMaxN: 7200,
};
