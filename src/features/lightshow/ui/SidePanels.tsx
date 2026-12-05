import { LAMP_BY_ID, SCHEMES } from "../model/catalog";
import type { CandidateReport, ComparisonResult, GridChoice, SchemeId } from "../model/types";

function StatusBadge({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <span className={`badge-status ${ok ? "ok" : "bad"}`}>{children}</span>;
}

export function ComparePanel({
  comparison,
  onApply,
}: {
  comparison: ComparisonResult;
  onApply: (choice: GridChoice, schemeId: SchemeId) => void;
}) {
  return (
    <section>
      <h2>
        双方案对比 <span>全灯具 × 安装角网格</span>
      </h2>
      <div className="compare-cards">
        {(["A", "B"] as SchemeId[]).map((id) => {
          const c = comparison[id];
          const scheme = SCHEMES[id];
          const best = c.best;
          return (
            <div className={`compare-card ${best ? "is-feasible" : "is-infeasible"}`} key={id} style={{ ["--scheme-color" as string]: scheme.color }}>
              <div className="compare-card-head">
                <strong>
                  <i className="scheme-dot" style={{ background: scheme.color }} />
                  {scheme.short}
                </strong>
                <StatusBadge ok={!!best}>{best ? `${c.feasibleCount} 组可行` : "无可行组合"}</StatusBadge>
              </div>
              {best ? (
                <>
                  <dl className="compare-metrics">
                    <div>
                      <dt>推荐灯具/角度</dt>
                      <dd>
                        {LAMP_BY_ID[best.lampId].code} · λ {best.lambdaDeg.toFixed(0)}°
                      </dd>
                    </div>
                    <div>
                      <dt>主图案最低亮度</dt>
                      <dd className={best.minLux >= comparison.minLux ? "success" : "warning"}>
                        {best.minLux.toFixed(2)} lx
                      </dd>
                    </div>
                    <div>
                      <dt>最小间距 / 遮挡</dt>
                      <dd>
                        {best.minSpacing.toFixed(1)} m · {best.occlusionSeconds.toFixed(1)} s
                      </dd>
                    </div>
                  </dl>
                  <button className="full" onClick={() => onApply(best, id)}>
                    采用 {scheme.short} 组合
                  </button>
                </>
              ) : (
                <p className="compare-note">
                  网格内最优仅 {c.choices[0] ? `${LAMP_BY_ID[c.choices[0].lampId].code}@${c.choices[0].lambdaDeg}°，最低 ${c.choices[0].minLux.toFixed(2)} lx` : "—"}
                  ，低于门槛 {comparison.minLux.toFixed(2)} lx；需放宽门槛、提高功率或改用弯形。
                </p>
              )}
            </div>
          );
        })}
      </div>
      {comparison.recommendation ? (
        <div className="reco-banner">
          <div>
            <strong>建议确认：{SCHEMES[comparison.recommendation.schemeId].name}</strong>
            <span>
              {LAMP_BY_ID[comparison.recommendation.choice.lampId].code} · λ{" "}
              {comparison.recommendation.choice.lambdaDeg.toFixed(0)}° · 最低{" "}
              {comparison.recommendation.choice.minLux.toFixed(2)} lx
            </span>
          </div>
          <button className="primary" onClick={() => onApply(comparison.recommendation!.choice, comparison.recommendation!.schemeId)}>
            一键采用
          </button>
        </div>
      ) : (
        <div className="reco-banner none">
          <strong>当前约束下 A / B 均无解</strong>
          <span>请查看下方相关飞机与时窗，或调整功率/门槛/预设。</span>
        </div>
      )}
    </section>
  );
}

export function ViolationPanel({
  report,
  comparison,
  onSeek,
}: {
  report: CandidateReport;
  comparison: ComparisonResult;
  onSeek: (t: number, aircraftId?: string) => void;
}) {
  const showOcclusion = report.occlusionWindows.slice(0, 10);
  const hiddenOcclusion = report.occlusionWindows.length - showOcclusion.length;
  return (
    <section>
      <h2>
        约束校核与时窗 <span>当前候选配置</span>
      </h2>
      <dl className="gate-list">
        <div>
          <dt>主图案最低亮度</dt>
          <dd className={report.gateLuxPass ? "success" : "warning"}>
            {report.minLuxObserved.toFixed(2)} / ≥ {report.config.minLux.toFixed(2)} lx
          </dd>
        </div>
        <div>
          <dt>主图案最小间距</dt>
          <dd className={report.gateSpacingPass ? "success" : "warning"}>
            {report.minSpacingObserved.toFixed(1)} / ≥ {report.config.spacingMin.toFixed(0)} m
          </dd>
        </div>
        <div>
          <dt>验收链路遮挡时长（并集）</dt>
          <dd>{report.occlusionSeconds.toFixed(1)} s</dd>
        </div>
        <div>
          <dt>约束结论</dt>
          <dd className={report.feasible ? "success" : "warning"}>{report.feasible ? "满足，可确认" : "不满足"}</dd>
        </div>
      </dl>

      {!comparison.recommendation && (
        <div className="no-solution">
          <strong>无解：</strong>
          在功率上限 {comparison.powerCapW} W、亮度门槛 {comparison.minLux.toFixed(2)} lx、间距 {comparison.spacingMin.toFixed(0)} m、推力{" "}
          {(comparison.thrust * 100).toFixed(0)}% 下，A/B 两方案的全部灯具与安装角网格均未通过。下方列出当前配置相关飞机与时间窗。
        </div>
      )}

      {report.dimWindows.length > 0 && (
        <div className="window-group">
          <h3 className="window-title bad">变暗时段（按飞机）</h3>
          <ol className="window-list">
            {report.dimWindows.map((w) => (
              <li key={w.key}>
                <button
                  onClick={() => onSeek(w.worstAt, w.aircraftId)}
                  title={`定位到最暗时刻 ${w.worstAt.toFixed(1)}s`}
                >
                  <span className="mono">{w.aircraftId}</span>
                  <span className="window-range">
                    {w.start.toFixed(1)}–{w.end.toFixed(1)} s
                  </span>
                  <span className="window-worst warning">最低 {w.worst.toFixed(2)} lx</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {report.occlusionWindows.length > 0 && (
        <div className="window-group">
          <h3 className="window-title occ">机身遮挡时段（灯→席位）</h3>
          <ol className="window-list compact">
            {showOcclusion.map((w) => (
              <li key={w.key}>
                <button onClick={() => onSeek(w.start, w.aircraftId)}>
                  <span className="window-text">{w.label}</span>
                  <span className="window-range mono">
                    {w.start.toFixed(1)}–{w.end.toFixed(1)}s
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {hiddenOcclusion > 0 && <p className="ls-hint">另有 {hiddenOcclusion} 条遮挡时窗，完整数据见下载的 CSV / 演出包。</p>}
        </div>
      )}

      {report.spacingWindows.length > 0 && (
        <div className="window-group">
          <h3 className="window-title bad">间距违例时段</h3>
          <ol className="window-list">
            {report.spacingWindows.map((w) => (
              <li key={w.key}>
                <button onClick={() => onSeek(w.worstAt)}>
                  <span className="window-text">{w.label}</span>
                  <span className="window-range mono">
                    {w.start.toFixed(1)}–{w.end.toFixed(1)}s
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {report.feasible && report.occlusionWindows.length === 0 && (
        <p className="ls-note success-text">全时段：主图案亮度与间距均满足，所有验收灯路无机身遮挡。可在下方确认并导出演出包。</p>
      )}
    </section>
  );
}

export type ConfirmedInfo = { at: string; jsonName: string; csvName: string };

export function ConfirmPanel({
  report,
  confirmed,
  onConfirm,
  onDownloadJson,
  onDownloadCsv,
}: {
  report: CandidateReport;
  confirmed: ConfirmedInfo | null;
  onConfirm: () => void;
  onDownloadJson: () => void;
  onDownloadCsv: () => void;
}) {
  return (
    <section className="confirm-panel">
      <h2>
        确认进入演出 <span>灯具 · 姿态 · 路径</span>
      </h2>
      <p className="confirm-summary">
        确认后，当前灯具型号与安装角、功率限制、由加速/推力解算的逐帧姿态、A/B 弯形路径与全部校核时窗将共同写入演出包并可下载。
      </p>
      {!report.feasible ? (
        <button className="primary full" disabled>
          约束未满足，无法确认
        </button>
      ) : !confirmed ? (
        <button className="primary full confirm-btn" onClick={onConfirm}>
          ✓ 确认方案并下载演出包 JSON
        </button>
      ) : (
        <div className="confirmed-card">
          <strong className="success">✓ 已确认并写入演出库（{confirmed.at}）</strong>
          <span className="mono">{confirmed.jsonName}</span>
          <div className="actions">
            <button className="primary" onClick={onDownloadJson}>
              重新下载演出包
            </button>
            <button onClick={onDownloadCsv}>下载席位明细 CSV</button>
          </div>
        </div>
      )}
      {confirmed && report.feasible && (
        <div className="actions" style={{ marginTop: 8 }}>
          <button onClick={onDownloadCsv}>下载席位亮度 CSV</button>
        </div>
      )}
    </section>
  );
}
