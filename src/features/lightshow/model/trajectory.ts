import { AIRFRAME_DYN, DT } from "./catalog";
import type { Frame, SchemeDef, Vec3 } from "./types";
import { DEG, GRAVITY, clamp, smoothstep } from "../lib/math3d";

export type Trajectory = {
  times: number[];
  frames: Frame[];
  dt: number;
};

type FrameInput = {
  t: number;
  u: number;
  pos: Vec3;
  psiRad: number;
  psiDot: number;
  vz: number;
  az: number;
  speed: number;
  thrustSetting: number;
};

/** 由运动学量与推力设定反推姿态（俯仰=航迹角+迎角，侧倾由向心加速度/重力平衡）与推力 */
function deriveFrame(input: FrameInput): Frame {
  const { massKg, wingAreaM2, rho, cl0, cAlphaPerRad, cd0, kCd, thrustMaxN } = AIRFRAME_DYN;
  const { t, u, pos, psiRad, psiDot, vz, az, speed, thrustSetting } = input;
  const gamma = Math.asin(clamp(vz / speed, -1, 1));
  const vh = speed * Math.cos(gamma);
  const aLat = vh * psiDot;
  const aTan = 0; // 速度剖面恒定
  const phi = Math.atan2(aLat, GRAVITY + az);

  const liftN = (massKg * (GRAVITY + az)) / Math.max(Math.cos(phi), 0.2);
  const qS = 0.5 * rho * speed * speed * wingAreaM2;
  const cl = liftN / qS;
  const alpha = clamp((cl - cl0) / cAlphaPerRad, -0.06, 0.28);
  const theta = gamma + alpha;
  const cd = cd0 + kCd * cl * cl;
  const dragN = qS * cd;
  const thrustReqN = massKg * aTan + dragN + massKg * GRAVITY * Math.sin(gamma);
  const thrustSetN = thrustSetting * thrustMaxN;

  return {
    t,
    u,
    pos,
    psiDeg: psiRad / DEG,
    thetaDeg: theta / DEG,
    phiDeg: phi / DEG,
    gammaDeg: gamma / DEG,
    vz,
    az,
    aLat,
    aTan,
    speed,
    alphaAoADeg: alpha / DEG,
    cl,
    cd,
    dragN,
    thrustReqN,
    thrustSetN,
    thrustFrac: thrustReqN / thrustMaxN,
  };
}

function climbProfile(scheme: SchemeDef, thrustSetting: number) {
  const climbTotal = scheme.climbAtDefault * (0.6 + 0.5 * clamp((thrustSetting - 0.6) / 0.4, 0, 1));
  const zAt = (u: number) => scheme.zStart + climbTotal * smoothstep(u);
  const vzAt = (u: number) => (climbTotal / scheme.duration) * 6 * u * (1 - u);
  const azAt = (u: number) => (climbTotal / (scheme.duration * scheme.duration)) * (6 - 12 * u);
  return { climbTotal, zAt, vzAt, azAt };
}

/** 同心圆弧航迹（方案 B）：径向角线性推进，航向 = 径向角 + 90°（左转为逆时针） */
function buildArcTrajectory(scheme: SchemeDef, thrustSetting: number): Trajectory {
  const arc = scheme.arc!;
  const dt = DT;
  const nSteps = Math.round(scheme.duration / dt);
  const a0 = arc.radialStartDeg * DEG;
  const span = arc.radialSpanDeg * DEG;
  const aDot = span / scheme.duration;
  const { zAt, vzAt, azAt } = climbProfile(scheme, thrustSetting);
  const times: number[] = [];
  const frames: Frame[] = [];
  for (let n = 0; n <= nSteps; n += 1) {
    const t = n * dt;
    const u = n / nSteps;
    const a = a0 + span * u;
    const pos: Vec3 = {
      x: arc.center.x + arc.radius * Math.cos(a),
      y: arc.center.y + arc.radius * Math.sin(a),
      z: zAt(u),
    };
    times.push(t);
    frames.push(
      deriveFrame({
        t,
        u,
        pos,
        psiRad: a + Math.PI / 2,
        psiDot: aDot,
        vz: vzAt(u),
        az: azAt(u),
        speed: scheme.speed,
        thrustSetting,
      }),
    );
  }
  return { times, frames, dt };
}

/** 航向进度剖面 F(u) 与其导数形状 g(u)=dF/du（保证位置与角速率一致） */
function headingProfile(scheme: SchemeDef, u: number): { progress: number; rateShape: number } {
  const twoPi = Math.PI * 2;
  if (scheme.rateProfile === "peak") {
    return {
      progress: u - Math.sin(twoPi * u) / twoPi,
      rateShape: 2 * Math.sin(Math.PI * u) ** 2,
    };
  }
  if (scheme.rateProfile === "eased") {
    const a = 0.4;
    return {
      progress: u - (a * Math.sin(twoPi * u)) / twoPi,
      rateShape: 1 - a * Math.cos(twoPi * u),
    };
  }
  return { progress: u, rateShape: 1 };
}

/** 变曲率积分航迹（方案 A：保持原路的紧弯，含滚转/改出的侧倾峰）+ 刚体安置 */
function buildIntegratedTrajectory(scheme: SchemeDef, thrustSetting: number): Trajectory {
  const dt = DT;
  const nSteps = Math.round(scheme.duration / dt);
  const times: number[] = [];
  const frames: Frame[] = [];
  const psi0 = scheme.psiStartDeg * DEG;
  const delta = scheme.deltaPsiDeg * DEG;
  const { zAt, vzAt, azAt } = climbProfile(scheme, thrustSetting);

  const psiAt = (u: number) => psi0 + delta * headingProfile(scheme, u).progress;
  const psiDotAt = (u: number) => (delta / scheme.duration) * headingProfile(scheme, u).rateShape;

  const positions: Vec3[] = [{ ...scheme.start, z: zAt(0) }];
  for (let n = 0; n < nSteps; n += 1) {
    const uMid = (n + 0.5) / nSteps;
    const psiMid = psiAt(uMid);
    const vzMid = vzAt(uMid);
    const vh = Math.sqrt(Math.max(scheme.speed ** 2 - vzMid ** 2, 1));
    const prev = positions[n];
    positions.push({
      x: prev.x + vh * Math.cos(psiMid) * dt,
      y: prev.y + vh * Math.sin(psiMid) * dt,
      z: zAt((n + 1) / nSteps),
    });
  }

  for (let n = 0; n <= nSteps; n += 1) {
    const t = n * dt;
    const u = n / nSteps;
    times.push(t);
    frames.push(
      deriveFrame({
        t,
        u,
        pos: positions[n],
        psiRad: psiAt(u),
        psiDot: psiDotAt(u),
        vz: vzAt(u),
        az: azAt(u),
        speed: scheme.speed,
        thrustSetting,
      }),
    );
  }

  // 刚体安置：把 u=0.5 中点旋转/平移到 midPlacement，使关键时段左舷对准看台
  const midIdx = Math.round(nSteps / 2);
  const rawMid = frames[midIdx].pos;
  const rawMidPsi = frames[midIdx].psiDeg;
  const rotDeg = scheme.midPlacement.psiDeg - rawMidPsi;
  const rot = rotDeg * DEG;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const rotMidX = rawMid.x * cr - rawMid.y * sr;
  const rotMidY = rawMid.x * sr + rawMid.y * cr;
  const shiftX = scheme.midPlacement.pos.x - rotMidX;
  const shiftY = scheme.midPlacement.pos.y - rotMidY;
  const shiftZ = scheme.midPlacement.pos.z - rawMid.z;
  for (const f of frames) {
    const rx = f.pos.x * cr - f.pos.y * sr;
    const ry = f.pos.x * sr + f.pos.y * cr;
    f.pos = { x: rx + shiftX, y: ry + shiftY, z: f.pos.z + shiftZ };
    f.psiDeg += rotDeg;
  }

  return { times, frames, dt };
}

export function buildTrajectory(scheme: SchemeDef, thrustSetting: number): Trajectory {
  if (scheme.arc) return buildArcTrajectory(scheme, thrustSetting);
  return buildIntegratedTrajectory(scheme, thrustSetting);
}
