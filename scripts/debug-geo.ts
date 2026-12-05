import {
  CRITICAL_SEAT_INDEX,
  LAMP_BY_ID,
  SEATS,
  SCHEMES,
  getGeometry,
  mountAxis,
} from "../src/features/lightshow/index";
import { DEG, clamp, curveRelative, normalize } from "../src/features/lightshow/index";

function debug(schemeId: "A" | "B", ti: number, i: number) {
  const scheme = SCHEMES[schemeId];
  const geo = getGeometry(scheme, 0.78);
  const f = geo.trajectory.frames[ti];
  const ac = geo.aircraft[ti][i];
  console.log(`\n##### ${schemeId} t=${f.t.toFixed(1)} i=${i} psi=${f.psiDeg.toFixed(1)} theta=${f.thetaDeg.toFixed(1)} phi=${f.phiDeg.toFixed(1)}`);
  console.log(`  center pos=(${f.pos.x.toFixed(0)},${f.pos.y.toFixed(0)},${f.pos.z.toFixed(0)}) lamp=(${ac.lamp.x.toFixed(0)},${ac.lamp.y.toFixed(0)},${ac.lamp.z.toFixed(0)})`);
  console.log(`  basis n=(${ac.basis.n.x.toFixed(2)},${ac.basis.n.y.toFixed(2)},${ac.basis.n.z.toFixed(2)}) r=(${ac.basis.r.x.toFixed(2)},${ac.basis.r.y.toFixed(2)},${ac.basis.r.z.toFixed(2)}) u=(${ac.basis.u.x.toFixed(2)},${ac.basis.u.y.toFixed(2)},${ac.basis.u.z.toFixed(2)})`);
  for (const k of CRITICAL_SEAT_INDEX) {
    const s = SEATS[k];
    const c = geo.cells[ti][i][k];
    console.log(`  seat ${s.id} pos=(${s.pos.x},${s.pos.y},${s.pos.z}) d=${c.dist.toFixed(0)} cn=${c.cn.toFixed(2)} cr=${c.cr.toFixed(2)} cu=${c.cu.toFixed(2)} blocked=${c.blocked} ${c.occluderLabel ?? ""}`);
  }
  // 对每个 lambda 计算到各验收席的夹角最大值（该时刻）
  const lamp = LAMP_BY_ID["fl17"];
  const rows: string[] = [];
  for (let lam = -20; lam <= 80; lam += 5) {
    const lambda = lam * DEG;
    const m = normalize({ x: 0, y: -Math.cos(lambda), z: -Math.sin(lambda) });
    let maxA = 0;
    const alphas: number[] = [];
    for (const k of CRITICAL_SEAT_INDEX) {
      const c = geo.cells[ti][i][k];
      const cosA = clamp(m.x * c.cn + m.y * c.cr + m.z * c.cu, -1, 1);
      const a = Math.acos(cosA) / DEG;
      alphas.push(a);
      maxA = Math.max(maxA, a);
    }
    rows.push(`  λ=${String(lam).padStart(3)} maxAlpha=${maxA.toFixed(1)} alphas=[${alphas.map((a) => a.toFixed(0)).join(",")}]`);
  }
  console.log(rows.join("\n"));
  // 全时段最优：每个 lambda 的全时刻全验收席最大夹角
  const T = geo.trajectory.times.length;
  console.log("  -- over all t, center aircraft, critical seats: max alpha per lambda --");
  for (let lam = -20; lam <= 80; lam += 5) {
    const lambda = lam * DEG;
    const m = normalize({ x: 0, y: -Math.cos(lambda), z: -Math.sin(lambda) });
    let maxA = 0;
    let worstT = 0;
    for (let t2 = 0; t2 < T; t2 += 1) {
      for (const k of CRITICAL_SEAT_INDEX) {
        const c = geo.cells[t2][i][k];
        const cosA = clamp(m.y * c.cr + m.z * c.cu, -1, 1);
        const a = Math.acos(cosA) / DEG;
        if (a > maxA) { maxA = a; worstT = geo.trajectory.times[t2]; }
      }
    }
    const rel = curveRelative(lamp.curve, maxA);
    const p = Math.min(lamp.ratedW, 120);
    // 近似最远距离
    console.log(`  λ=${String(lam).padStart(3)} globalMaxAlpha=${maxA.toFixed(1)} @t=${worstT.toFixed(1)} curveRelAtMax=${rel.toFixed(3)}`);
  }
}

debug("A", 70, 2);
debug("B", 70, 2);
debug("A", 0, 2);
debug("A", 140, 2);
// 中点所有飞机
for (let i = 0; i < 5; i += 1) debug("A", 70, i);
