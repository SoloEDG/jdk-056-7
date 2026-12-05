import { renderToString } from "react-dom/server";
import { Workspace } from "../src/app/Workspace";

const html = renderToString(<Workspace />);
console.log("SSR html length:", html.length);
const tokens = [
  "上升转弯灯光可见性规划器",
  "转弯会不会突然变暗",
  "方案 A · 保持原路",
  "方案 B · 改变弯形",
  "NL-5",
  "FL-17",
  "各席位实际收到亮度",
  "双方案对比",
  "约束校核与时窗",
  "确认进入演出",
  "默认问题场景",
  "严格无解场景",
  "主图案最低亮度时序",
  "俯视平面",
];
let missing = 0;
for (const token of tokens) {
  const ok = html.includes(token);
  if (!ok) missing += 1;
  console.log(`${ok ? "OK  " : "MISS"} ${token}`);
}
// 初始默认配置（A+NL5）应当显示违例状态
console.log("shows violation pill:", html.includes("当前配置存在违例"));
console.log("compare A no-feasible text:", html.includes("无可行组合"));
if (missing > 0) process.exitCode = 1;
console.log("SSR SMOKE DONE");
