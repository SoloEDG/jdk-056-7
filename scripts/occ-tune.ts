import { evaluateCandidate } from "../src/features/lightshow/index";

function occSummary(name: string, cfg: any) {
  const r = evaluateCandidate(cfg);
  console.log(`\n== ${name} == feasible=${r.feasible} minLux=${r.minLuxObserved.toFixed(3)} occSecCritical=${r.occlusionSeconds.toFixed(1)} windows=${r.occlusionWindows.length}`);
  const byAc = new Map<string, string[]>();
  for (const w of r.occlusionWindows) {
    const arr = byAc.get(w.aircraftId!) ?? [];
    arr.push(`${w.seatId}[${w.start.toFixed(1)}-${w.end.toFixed(1)} ${w.occluder}]`);
    byAc.set(w.aircraftId!, arr);
  }
  for (const [ac, ws] of byAc) console.log(`  ${ac}: ${ws.slice(0, 12).join("  ")}${ws.length > 12 ? `  (+${ws.length - 12})` : ""}`);
  // 关键席遮挡采样
  const critBlocked: string[] = [];
  for (let ti = 0; ti < r.times.length; ti += 1) {
    // 从窗口反推不到逐采样，跳过
    void ti;
  }
  // 每秒 patternMin 时间线
  const line: string[] = [];
  for (let t = 0; t <= 14; t += 1) {
    const ti = Math.round(t / 0.1);
    if (ti < r.patternMin.length) line.push(`${t}s:${r.patternMin[ti].toFixed(2)}`);
  }
  console.log("  patternMin per sec: " + line.join(" "));
}

occSummary("A nl5 @28", { schemeId: "A", lampId: "nl5", lambdaDeg: 28, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78 });
occSummary("A fl17 @-5", { schemeId: "A", lampId: "fl17", lambdaDeg: -5, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78 });
occSummary("B fl17 @-5", { schemeId: "B", lampId: "fl17", lambdaDeg: -5, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78 });
occSummary("B wl30 @10", { schemeId: "B", lampId: "wl30", lambdaDeg: 10, powerCapW: 120, minLux: 0.35, spacingMin: 24, thrust: 0.78 });
