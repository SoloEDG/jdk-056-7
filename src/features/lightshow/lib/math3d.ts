import type { BodyBasis, Occluder, Vec3 } from "../model/types";

export const GRAVITY = 9.81;
export const DEG = Math.PI / 180;

export function vec(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, k: number): Vec3 {
  return { x: a.x * k, y: a.y * k, z: a.z * k };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function length(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function normalize(a: Vec3): Vec3 {
  const l = length(a);
  if (l < 1e-12) return { x: 0, y: 0, z: 1 };
  return scale(a, 1 / l);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(u: number): number {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * 由航向 psi（0=东，增大向左/北）、俯仰 theta（机头向上为正）、
 * 左倾 bank phi（左翼下沉为正）构造机体系 -> 世界系的正交基。
 * 机体坐标约定：x=机头 n，y=右翼 r，z=机身上 u。
 */
export function bodyBasis(psi: number, theta: number, phi: number): BodyBasis {
  const cp = Math.cos(psi);
  const sp = Math.sin(psi);
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const cf = Math.cos(phi);
  const sf = Math.sin(phi);
  const upWorld: Vec3 = { x: 0, y: 0, z: 1 };
  const n0: Vec3 = { x: cp, y: sp, z: 0 }; // 水平机头方向
  const r0: Vec3 = { x: sp, y: -cp, z: 0 }; // 水平右翼方向
  // 俯仰：绕右翼轴抬头
  const n: Vec3 = add(scale(n0, ct), scale(upWorld, st));
  const upP: Vec3 = add(scale(upWorld, ct), scale(n0, -st));
  // 左倾 phi：绕机头轴按 -phi 旋转（左翼下沉）
  const r: Vec3 = add(scale(r0, cf), scale(upP, sf));
  const u: Vec3 = add(scale(upP, cf), scale(r0, -sf));
  return { n, r, u };
}

/** 机体坐标向量 -> 世界坐标 */
export function bodyToWorld(basis: BodyBasis, b: Vec3): Vec3 {
  return add(add(scale(basis.n, b.x), scale(basis.r, b.y)), scale(basis.u, b.z));
}

/**
 * 射线与机体 OBB 求交（OBB 随姿态旋转）。
 * 返回沿射线的最近进入距离；无交返回 null。
 * origin/dir 为世界坐标，dir 需归一化；aircraftPos 为机体原点世界位置。
 */
export function rayObb(
  origin: Vec3,
  dir: Vec3,
  box: Occluder,
  basis: BodyBasis,
  aircraftPos: Vec3,
): number | null {
  const centerWorld = add(
    aircraftPos,
    bodyToWorld(basis, box.center),
  );
  const rel = sub(origin, centerWorld);
  // 变换到盒局部坐标（基正交，逆=转置，分量即与各轴点积）
  const o: Vec3 = { x: dot(rel, basis.n), y: dot(rel, basis.r), z: dot(rel, basis.u) };
  const d: Vec3 = { x: dot(dir, basis.n), y: dot(dir, basis.r), z: dot(dir, basis.u) };
  const axes: (keyof Vec3)[] = ["x", "y", "z"];
  let tMin = -Infinity;
  let tMax = Infinity;
  for (const axis of axes) {
    const h = box.half[axis];
    const oa = o[axis];
    const da = d[axis];
    if (Math.abs(da) < 1e-10) {
      if (oa < -h || oa > h) return null;
    } else {
      let t1 = (-h - oa) / da;
      let t2 = (h - oa) / da;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  if (tMax < 0) return null;
  return tMin > 0 ? tMin : 0;
}

/** 把布尔采样序列合并为时间窗口（dt 为采样步长） */
export function mergeWindows(
  flags: boolean[],
  times: number[],
  dt: number,
): Array<{ start: number; end: number; indices: number[] }> {
  const out: Array<{ start: number; end: number; indices: number[] }> = [];
  let i = 0;
  while (i < flags.length) {
    if (!flags[i]) {
      i += 1;
      continue;
    }
    const start = times[i];
    const indices: number[] = [];
    while (i < flags.length && flags[i]) {
      indices.push(i);
      i += 1;
    }
    const end = times[indices[indices.length - 1]] + dt;
    out.push({ start, end, indices });
  }
  return out;
}

/** 线性插值的光度曲线取值（alphaDeg 为与灯轴夹角） */
export function curveRelative(curve: Array<{ angle: number; rel: number }>, alphaDeg: number): number {
  const a = clamp(alphaDeg, 0, 180);
  if (a <= curve[0].angle) return curve[0].rel;
  const last = curve[curve.length - 1];
  if (a >= last.angle) return last.rel;
  for (let i = 0; i < curve.length - 1; i += 1) {
    const p0 = curve[i];
    const p1 = curve[i + 1];
    if (a >= p0.angle && a <= p1.angle) {
      const t = (a - p0.angle) / (p1.angle - p0.angle);
      return lerp(p0.rel, p1.rel, t);
    }
  }
  return last.rel;
}

/** 简单确定性伪随机（用于画布星点等） */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
