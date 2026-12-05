import { SEATS } from "../model/catalog";
import type { CandidateReport } from "../model/types";
import { SeatTraceChart } from "./Charts";

function seatColor(lux: number): string {
  const t = Math.min(1, Math.max(0, Math.log10(1 + lux * 2.2) / Math.log10(1 + 14)));
  const c0 = [43, 53, 84];
  const c1 = [201, 138, 43];
  const c2 = [255, 233, 184];
  const a = t < 0.5 ? c0 : c1;
  const b = t < 0.5 ? c1 : c2;
  const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const rgb = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function SeatGrid({
  report,
  time,
  selectedSeatId,
  onSelect,
  onSeek,
}: {
  report: CandidateReport;
  time: number;
  selectedSeatId: string;
  onSelect: (id: string) => void;
  onSeek: (t: number) => void;
}) {
  const dt = report.times[1] - report.times[0];
  const ti = Math.min(report.times.length - 1, Math.round(time / dt));
  const selectedIndex = SEATS.findIndex((s) => s.id === selectedSeatId);
  const selectedSeat = SEATS[selectedIndex];
  const selectedSeries = selectedIndex >= 0 ? report.seatTotal[selectedIndex] : [];
  const selectedMin = selectedSeries.length ? Math.min(...selectedSeries) : 0;
  const selectedNow = selectedIndex >= 0 ? report.seatTotal[selectedIndex][ti] : 0;

  return (
    <section className="seat-panel">
      <div className="section-heading">
        <h2>
          各席位实际收到亮度
          <span>颜色=当前时刻 5 灯照度之和</span>
        </h2>
        <span className="mono" style={{ color: selectedNow > 0 ? "#ffd166" : "#ff8a98" }}>
          {selectedSeat ? `${selectedSeat.name} · ${selectedNow.toFixed(2)} lx` : ""}
        </span>
      </div>
      <div className="seat-grid">
        {[0, 1, 2].map((row) => (
          <div className="seat-row" key={row}>
            <span className="seat-row-label">{row + 1}排</span>
            {SEATS.filter((s) => s.row === row).map((seat) => {
              const k = SEATS.indexOf(seat);
              const lux = report.seatTotal[k][ti];
              const anyBlocked = report.seatBlocked[k].some((series) => series[ti]);
              const active = seat.id === selectedSeatId;
              return (
                <button
                  key={seat.id}
                  className={`seat-cell${seat.critical ? " critical" : ""}${active ? " active" : ""}${anyBlocked ? " blocked-now" : ""}`}
                  style={{ background: seatColor(lux) }}
                  onClick={() => onSelect(seat.id)}
                  title={`${seat.name}｜当前 ${lux.toFixed(2)} lx${anyBlocked ? "｜有机身遮挡" : ""}${seat.critical ? "｜验收席" : ""}`}
                  aria-pressed={active}
                >
                  <span className="seat-id">{seat.id.replace("R", "").replace("C", "-")}</span>
                  <span className="seat-lux">{lux >= 1 ? lux.toFixed(1) : lux.toFixed(2)}</span>
                  {anyBlocked && <span className="seat-block-dot" />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="seat-legend">
        白框=选中席位；细白圈=中央验收席（9 席）；红点=该时刻至少一条灯路被机身遮挡。点击席位查看分项时序，点击下图可定位时刻。
        {selectedSeat && (
          <>
            {" "}
            <strong className="mono">
              {selectedSeat.name} 全时段最低 {selectedMin.toFixed(2)} lx
            </strong>
          </>
        )}
      </p>
      {selectedIndex >= 0 && <SeatTraceChart report={report} seatIndex={selectedIndex} time={time} onSeek={onSeek} />}
    </section>
  );
}
