/* 引擎数值核查 / 调参脚本：用 esbuild 打包后由 node 运行，不进入前端构建 */
import {
  bodyBasis,
  compareSchemes,
  evaluateCandidate,
  LAMPS,
  LAMP_BY_ID,
  SCHEMES,
  STRICT_PRESET,
} from "../src/features/lightshow/index";

function line(s: string) {
  console.log(s);
}

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error("ASSERT FAIL:", msg);
    process.exitCode = 1;
  }
}

// 1) 姿态基正交性
for (const [psi, theta, phi] of [
  [0, 0, 0],
  [1.9, 0.3, 0.9],
  [-2.1, -0.1, -0.7],
] as const) {
  const b = bodyBasis(psi, theta, phi);
  const dot = (a: any, c: any) => a.x * c.x + a.y * c.y + a.z * c.z;
  for (const ax of [b.n, b.r, b.u]) {
    assert(Math.abs(Math.hypot(ax.x, ax.y, ax.z) - 1) < 1e-9, "basis unit");
  }
  assert(Math.abs(dot(b.n, b.r)) < 1e-9 && Math.abs(dot(b.n, b.u)) < 1e-9 && Math.abs(dot(b.r, b.u)) < 1e-9, "basis orthonormal");
}
line("== basis ok ==");

function trajectorySummary(id: "A" | "B", thrust: number) {
  const r = evaluateCandidate({
    schemeId: id,
    lampId: "fl17",
    lambdaDeg: 38,
    powerCapW: 120,
    minLux: 0.35,
    spacingMin: 24,
    thrust,
  });
  const phis = r.frames.map((f) => f.phiDeg);
  const thetas = r.frames.map((f) => f.thetaDeg);
  const psis = r.frames.map((f) => f.psiDeg);
  const xs = r.frames.map((f) => f.pos.x);
  const ys = r.frames.map((f) => f.pos.y);
  const zs = r.frames.map((f) => f.pos.z);
  line(
    `[${id}] psi ${Math.min(...psis).toFixed(0)}..${Math.max(...psis).toFixed(0)} ` +
      `theta ${Math.min(...thetas).toFixed(1)}..${Math.max(...thetas).toFixed(1)} ` +
      `phi ${Math.min(...phis).toFixed(1)}..${Math.max(...phis).toFixed(1)}`,
  );
  line(
    `    pos x ${Math.min(...xs).toFixed(0)}..${Math.max(...xs).toFixed(0)} ` +
      `y ${Math.min(...ys).toFixed(0)}..${Math.max(...ys).toFixed(0)} z ${Math.min(...zs).toFixed(0)}..${Math.max(...zs).toFixed(0)}`,
  );
  line(
    `    thrustReq peak ${Math.max(...r.frames.map((f) => f.thrustReqN)).toFixed(0)}N ` +
      `set ${r.frames[0].thrustSetN.toFixed(0)}N`,
  );
  return r;
}

const rA = trajectorySummary("A", 0.78);
const rB = trajectorySummary("B", 0.78);

function showReport(name: string, cfg: any) {
  const r = evaluateCandidate(cfg);
  line(`\n== ${name} ==`);
  line(
    `feasible=${r.feasible} minLux=${r.minLuxObserved.toFixed(3)} @t=${r.minLuxAt.toFixed(1)} ` +
      `minSpacing=${r.minSpacingObserved.toFixed(1)} occSec=${r.occlusionSeconds.toFixed(1)} ` +
      `dimWindows=${r.dimWindows.length} occLinks=${r.occlusionWindows.length}`,
  );
  for (const w of r.dimWindows.slice(0, 12)) {
    line(
      `  DIM ${w.aircraftId} ${w.start.toFixed(1)}-${w.end.toFixed(1)}s worst=${w.worst.toFixed(3)} @${w.worstAt.toFixed(1)}`,
    );
  }
  const occByAc = new Map<string, number>();
  for (const w of r.occlusionWindows) occByAc.set(w.aircraftId!, (occByAc.get(w.aircraftId!) ?? 0) + 1);
  line(`  occlusion windows per aircraft: ${JSON.stringify(Object.fromEntries(occByAc))}`);
  for (const w of r.occlusionWindows.slice(0, 8)) {
    line(`  OCC ${w.label} ${w.start.toFixed(1)}-${w.end.toFixed(1)}s`);
  }
  // 席位总照度范围
  const mins = r.seatTotal.map((s) => Math.min(...s));
  const maxs = r.seatTotal.map((s) => Math.max(...s));
  line(`  seat total lux min-over-time range across seats: ${Math.min(...mins).toFixed(2)} .. ${Math.max(...maxs).toFixed(2)}`);
  return r;
}

showReport("A + nl5 lambda30 cap120 thr0.35 (default problem)", {
  schemeId: "A", lampId: "nl5", lambdaDeg: 30, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78,
});
showReport("A + fx24 fixed lambda24", {
  schemeId: "A", lampId: "fx24", lambdaDeg: 24, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78,
});
showReport("B + fl17 lambda0", {
  schemeId: "B", lampId: "fl17", lambdaDeg: 0, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78,
});

// lambda 扫描：B + fl17
line("\n== B/fl17 lambda sweep (min over critical) ==");
for (let l = -15; l <= 45; l += 3) {
  const r = evaluateCandidate({
    schemeId: "B", lampId: "fl17", lambdaDeg: l, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78,
  });
  line(`  lambda=${l} minLux=${r.minLuxObserved.toFixed(3)} feasible=${r.feasible} dim=${r.dimWindows.length} occSec=${r.occlusionSeconds.toFixed(1)}`);
}
line("== A/nl5 lambda sweep ==");
for (let l = -15; l <= 60; l += 5) {
  const r = evaluateCandidate({
    schemeId: "A", lampId: "nl5", lambdaDeg: l, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78,
  });
  line(`  lambda=${l} minLux=${r.minLuxObserved.toFixed(3)} feasible=${r.feasible} dim=${r.dimWindows.length} occSec=${r.occlusionSeconds.toFixed(1)}`);
}

const cmp = compareSchemes({ powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78 });
line("\n== comparison default ==");
for (const id of ["A", "B"] as const) {
  const c = cmp[id];
  line(`scheme ${id}: feasibleChoices=${c.feasibleCount} best=${JSON.stringify(c.best)}`);
  line("  top5: " + c.choices.slice(0, 5).map((c) => `${c.lampId}@${c.lambdaDeg} min=${c.minLux.toFixed(2)} m=${c.margin.toFixed(2)}`).join(" | "));
}
line(`recommendation=${JSON.stringify(cmp.recommendation)}`);

const strict = compareSchemes({ powerCapW: STRICT_PRESET.powerCapW, minLux: STRICT_PRESET.minLux, spacingMin: 24, thrust: STRICT_PRESET.thrust });
line("\n== strict preset comparison (cap55, thr1.0) ==");
for (const id of ["A", "B"] as const) {
  const c = strict[id];
  line(`scheme ${id}: feasibleChoices=${c.feasibleCount} best=${c.best ? JSON.stringify({ lamp: c.best.lampId, lambda: c.best.lambdaDeg, min: c.best.minLux.toFixed(3) }) : null}`);
  line("  top5: " + c.choices.slice(0, 5).map((c) => `${c.lampId}@${c.lambdaDeg} min=${c.minLux.toFixed(2)}`).join(" | "));
}
line(`strict recommendation=${JSON.stringify(strict.recommendation)}`);

showReport("STRICT current A/sp3 lambda30 cap55 thr1.0", {
  ...STRICT_PRESET,
});

line("\nlamps: " + LAMPS.map((l) => `${l.id}(${l.code},${l.kind},cw=${l.cdPerWattPeak},W=${l.ratedW},adj=${l.adjustable})`).join("; "));
line("schemes: " + JSON.stringify({ A: SCHEMES.A.rateProfile, B: SCHEMES.B.rateProfile }));
line("\nDONE");
