import { useEffect, useMemo, useState } from "react";
import {
  AIRCRAFT_IDS,
  buildShowPackage,
  buildTrajectory,
  compareSchemes,
  DEFAULT_CONFIG,
  downloadText,
  evaluateCandidate,
  reportToCsv,
  SCHEMES,
  STRICT_PRESET,
} from "../features/lightshow";
import type { CandidateConfig, GridChoice, SchemeId, ShowPackage } from "../features/lightshow";
import { SceneCanvas } from "../features/lightshow/ui/SceneCanvas";
import { PatternChart } from "../features/lightshow/ui/Charts";
import { SeatGrid } from "../features/lightshow/ui/SeatGrid";
import { ControlPanel } from "../features/lightshow/ui/ControlPanel";
import { ComparePanel, ConfirmPanel, ViolationPanel, type ConfirmedInfo } from "../features/lightshow/ui/SidePanels";

type Confirmed = { info: ConfirmedInfo; pkg: ShowPackage; csv: string };

export function Workspace() {
  const [config, setConfig] = useState<CandidateConfig>({ ...DEFAULT_CONFIG });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<"top" | "side">("top");
  const [overlay, setOverlay] = useState(true);
  const [selectedSeat, setSelectedSeat] = useState("R2C4");
  const [selectedAircraft, setSelectedAircraft] = useState(0);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);

  const report = useMemo(() => evaluateCandidate(config), [config]);
  const comparison = useMemo(
    () =>
      compareSchemes({
        powerCapW: config.powerCapW,
        minLux: config.minLux,
        spacingMin: config.spacingMin,
        thrust: config.thrust,
      }),
    [config.powerCapW, config.minLux, config.spacingMin, config.thrust],
  );

  const duration = report.times[report.times.length - 1] ?? 14;
  const playTime = Math.min(time, duration);
  const dt = report.times[1] - report.times[0];
  const ti = Math.min(report.times.length - 1, Math.max(0, Math.round(playTime / dt)));
  const frame = report.frames[ti];

  const overlayPath = useMemo(() => {
    if (!overlay) return null;
    const other: SchemeId = config.schemeId === "A" ? "B" : "A";
    return buildTrajectory(SCHEMES[other], config.thrust).frames.map((f) => f.pos);
  }, [overlay, config.schemeId, config.thrust]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setTime((t) => Math.min(duration, +(t + 0.1).toFixed(2)));
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, duration]);

  useEffect(() => {
    if (time >= duration) setPlaying(false);
  }, [time, duration]);

  function patch(p: Partial<CandidateConfig>) {
    setConfig((c) => ({ ...c, ...p }));
    setConfirmed(null);
  }

  function seek(t: number, aircraftId?: string) {
    setPlaying(false);
    setTime(Math.max(0, Math.min(duration, t)));
    if (aircraftId) {
      const idx = AIRCRAFT_IDS.indexOf(aircraftId);
      if (idx >= 0) setSelectedAircraft(idx);
    }
  }

  function applyChoice(choice: GridChoice, schemeId: SchemeId) {
    setConfig((c) => ({ ...c, schemeId, lampId: choice.lampId, lambdaDeg: choice.lambdaDeg }));
    setTime(0);
    setPlaying(false);
    setConfirmed(null);
  }

  function resetDefault() {
    setConfig({ ...DEFAULT_CONFIG });
    setTime(0);
    setPlaying(false);
    setConfirmed(null);
    setSelectedSeat("R2C4");
    setSelectedAircraft(0);
  }

  function applyStrict() {
    setConfig({ ...STRICT_PRESET });
    setTime(0);
    setPlaying(false);
    setConfirmed(null);
  }

  function confirmShow() {
    if (!report.feasible) return;
    const pkg = buildShowPackage(config, report);
    const csv = reportToCsv(report);
    const jsonName = `ascending-turn-${config.schemeId}-${config.lampId}.show.json`;
    const csvName = `seat-brightness-${config.schemeId}.csv`;
    downloadText(jsonName, JSON.stringify(pkg, null, 2));
    setConfirmed({
      info: { at: new Date().toLocaleTimeString("zh-CN", { hour12: false }), jsonName, csvName },
      pkg,
      csv,
    });
  }

  function downloadJson() {
    if (confirmed) downloadText(confirmed.info.jsonName, JSON.stringify(confirmed.pkg, null, 2));
  }

  function downloadCsv() {
    const csv = confirmed?.csv ?? reportToCsv(report);
    const name = confirmed?.info.csvName ?? `seat-brightness-${config.schemeId}.csv`;
    downloadText(name, csv, "text/csv");
  }

  return (
    <div className="ls-app">
      <header>
        <div>
          <span className="eyebrow">LIGHTING · ATTITUDE · ROUTE PLANNER</span>
          <h1>
            上升转弯灯光可见性规划器
            <span>机队向观众发光 · 转弯会不会突然变暗</span>
          </h1>
        </div>
        <div className="header-meta">
          <span className="mono">5 AIRCRAFT</span>
          <span className="mono">24 SEATS</span>
          <span className="mono">A / B 弯形对比</span>
          <span className={`status-pill ${report.feasible ? "ok" : "bad"}`}>
            {report.feasible ? "当前配置满足双约束" : "当前配置存在违例"}
          </span>
        </div>
      </header>

      <main className="ls-layout">
        <ControlPanel
          config={config}
          powerUsed={report.powerUsedW}
          patch={patch}
          onReset={resetDefault}
          onStrict={applyStrict}
        />

        <div className="ls-center">
          <div className="ls-toolbar">
            <div className="segmented">
              <button aria-pressed={view === "top"} onClick={() => setView("top")}>
                俯视平面
              </button>
              <button aria-pressed={view === "side"} onClick={() => setView("side")}>
                侧向剖面
              </button>
            </div>
            <label className="check">
              <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
              叠加另一方案路径
            </label>
            <div className="play-controls">
              <button
                className="primary"
                onClick={() => {
                  if (time >= duration) setTime(0);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? "⏸ 暂停" : "▶ 播放"}
              </button>
              <input
                aria-label="演出时刻"
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={playTime}
                onChange={(e) => {
                  setPlaying(false);
                  setTime(+e.target.value);
                }}
              />
              <span className="mono time-display">{playTime.toFixed(1)}s</span>
            </div>
          </div>

          <div className="telemetry-strip">
            <span>
              航向 ψ <b>{frame.psiDeg.toFixed(0)}°</b>
            </span>
            <span>
              俯仰 θ <b>{frame.thetaDeg.toFixed(1)}°</b>
            </span>
            <span>
              侧倾 φ <b className={Math.abs(frame.phiDeg) > 40 ? "warning" : ""}>{frame.phiDeg.toFixed(1)}°</b>
            </span>
            <span>
              爬升率 <b>{frame.vz.toFixed(1)} m/s</b>
            </span>
            <span>
              侧向加速度 <b>{frame.aLat.toFixed(1)} m/s²</b>
            </span>
            <span>
              推力需求 <b>{(frame.thrustReqN / 1000).toFixed(1)} kN</b> / 设定 {(frame.thrustSetN / 1000).toFixed(1)} kN
            </span>
            <span className="telemetry-hint">姿态由当前加速与推力平衡实时解算</span>
          </div>

          <div className="ls-card">
            <SceneCanvas
              report={report}
              time={playTime}
              view={view}
              overlayPath={overlayPath}
              overlayColor={SCHEMES[config.schemeId === "A" ? "B" : "A"].color}
              selectedSeatId={selectedSeat}
              selectedAircraft={selectedAircraft}
            />
          </div>

          <section className="ls-card chart-card">
            <div className="section-heading">
              <h2>
                主图案最低亮度时序 <span>粗金线=全机/验收席包络，彩线=各机最差席</span>
              </h2>
              <div className="legend-chips">
                {AIRCRAFT_IDS.map((id, i) => (
                  <button
                    key={id}
                    className={`legend-chip${selectedAircraft === i ? " active" : ""}`}
                    onClick={() => setSelectedAircraft(i)}
                    title={`在场景中高亮 ${id}`}
                  >
                    <i style={{ background: ["#ff7a6b", "#ffd166", "#5fd0a8", "#7aa2ff", "#c792ea"][i] }} />
                    {id}
                  </button>
                ))}
              </div>
            </div>
            <PatternChart report={report} time={playTime} onSeek={(t) => seek(t)} />
          </section>

          <SeatGrid
            report={report}
            time={playTime}
            selectedSeatId={selectedSeat}
            onSelect={setSelectedSeat}
            onSeek={(t) => seek(t)}
          />
        </div>

        <aside className="ls-right">
          <ComparePanel comparison={comparison} onApply={applyChoice} />
          <ViolationPanel report={report} comparison={comparison} onSeek={seek} />
          <ConfirmPanel
            report={report}
            confirmed={confirmed?.info ?? null}
            onConfirm={confirmShow}
            onDownloadJson={downloadJson}
            onDownloadCsv={downloadCsv}
          />
          <p className="ls-footer-note">
            模型：ENU 坐标；照度 E=I(α)·曲线(α)·透射/r²，遮挡为 4 个机身 OBB 射线求交；网格搜索步长 2°。结果用于方案比选，实际演出需专业复核。
          </p>
        </aside>
      </main>
    </div>
  );
}
