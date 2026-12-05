import { LAMPS, SCHEMES } from "../model/catalog";
import type { CandidateConfig, SchemeId } from "../model/types";
import { LampCurve } from "./Charts";

function SliderRow({
  label,
  value,
  display,
  min,
  max,
  step,
  disabled,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <label className="ls-slider-label">
      <span className="ls-slider-head">
        {label}
        <output>{display}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(+e.target.value)}
      />
      {hint && <small className="ls-hint">{hint}</small>}
    </label>
  );
}

export function ControlPanel({
  config,
  powerUsed,
  patch,
  onReset,
  onStrict,
}: {
  config: CandidateConfig;
  powerUsed: number;
  patch: (p: Partial<CandidateConfig>) => void;
  onReset: () => void;
  onStrict: () => void;
}) {
  const lamp = LAMPS.find((l) => l.id === config.lampId) ?? LAMPS[0];
  const scheme = SCHEMES[config.schemeId];

  return (
    <aside className="ls-left">
      <section>
        <h2>
          转弯方案 <span>同一段上升转弯</span>
        </h2>
        <div className="scheme-cards">
          {(["A", "B"] as SchemeId[]).map((id) => {
            const s = SCHEMES[id];
            const active = config.schemeId === id;
            return (
              <button
                key={id}
                className={`scheme-card${active ? " active" : ""}`}
                aria-pressed={active}
                onClick={() => patch({ schemeId: id })}
                style={{ ["--scheme-color" as string]: s.color }}
              >
                <span className="scheme-card-title">
                  <i className="scheme-dot" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="scheme-card-meta">
                  {s.deltaPsiDeg}° 转弯 · {s.duration.toFixed(1)}s · {s.speed} m/s
                </span>
                <span className="scheme-card-desc">{s.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2>
          机体灯具 <span>固定安装方向 + 光度曲线</span>
        </h2>
        <div className="lamp-list">
          {LAMPS.map((l) => {
            const active = l.id === config.lampId;
            return (
              <button
                key={l.id}
                className={`lamp-card${active ? " active" : ""}`}
                aria-pressed={active}
                onClick={() => patch({ lampId: l.id, lambdaDeg: l.lambdaDefaultDeg })}
              >
                <div className="lamp-card-top">
                  <span className="lamp-code" style={{ color: l.color }}>
                    {l.code}
                  </span>
                  <span className="lamp-badges">
                    <em className={l.adjustable ? "badge adj" : "badge fix"}>{l.adjustable ? "安装角可调" : "固定安装"}</em>
                    <em className="badge">{l.beamHalfDeg}° 光束</em>
                  </span>
                </div>
                <div className="lamp-card-body">
                  <div>
                    <strong>{l.name.replace(/^\s+/, "")}</strong>
                    <p>{l.note}</p>
                    <p className="lamp-spec">
                      峰值 {l.cdPerWattPeak} cd/W · 额定 {l.ratedW} W · 灯位 {l.mountPos.y < -5 ? "左翼翼尖" : "左翼根机身"}
                    </p>
                  </div>
                  <LampCurve lamp={l} />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2>
          安装角与功率 <span>演出期间固定</span>
        </h2>
        <SliderRow
          label="灯具安装角 λ（相对机体截面）"
          display={`${config.lambdaDeg.toFixed(0)}°`}
          min={lamp.lambdaMinDeg}
          max={lamp.lambdaMaxDeg}
          step={1}
          value={config.lambdaDeg}
          disabled={!lamp.adjustable}
          onChange={(v) => patch({ lambdaDeg: v })}
          hint={
            lamp.adjustable
              ? "λ=0 指向左舷水平；λ>0 向机体下方；λ<0 向左上方补偿侧倾；λ=90 为硬朝下——转弯侧倾时它会指向外侧，通常反而丢光。"
              : `该型号为出厂固定角 λ=${lamp.lambdaDefaultDeg}°，不可调整。`
          }
        />
        <SliderRow
          label="功率上限"
          display={`${config.powerCapW} W`}
          min={30}
          max={180}
          step={5}
          value={config.powerCapW}
          onChange={(v) => patch({ powerCapW: v })}
          hint={`实际驱动功率 ${powerUsed.toFixed(0)} W（灯具额定 ${lamp.ratedW} W，取较小值）。`}
        />
      </section>

      <section>
        <h2>
          验收约束与飞行 <span>姿态由加速/推力解算</span>
        </h2>
        <SliderRow
          label="主图案最低亮度门槛"
          display={`${config.minLux.toFixed(2)} lx`}
          min={0.1}
          max={1.2}
          step={0.05}
          value={config.minLux}
          onChange={(v) => patch({ minLux: v })}
          hint="中央 9 个验收席 × 5 机 × 全时段的最差单灯照度。"
        />
        <SliderRow
          label="主图案相邻间距下限"
          display={`${config.spacingMin.toFixed(0)} m`}
          min={12}
          max={60}
          step={1}
          value={config.spacingMin}
          onChange={(v) => patch({ spacingMin: v })}
          hint={`当前编队相邻间距约 ${28.1} m（径向槽位 + 垂向错开）。`}
        />
        <SliderRow
          label="推力设定（影响爬升与俯仰）"
          display={`${(config.thrust * 100).toFixed(0)}%`}
          min={0.6}
          max={1}
          step={0.01}
          value={config.thrust}
          onChange={(v) => patch({ thrust: v })}
          hint="推力越高爬升越陡，航迹角/迎角/俯仰随之变化，灯轴方向同步改变。"
        />
        <div className="preset-actions">
          <button onClick={onReset}>↺ 默认问题场景（A + NL-5 窄灯）</button>
          <button className="danger" onClick={onStrict}>
            ⚠ 严格无解场景（SP-3 + 低功率 + 高门槛）
          </button>
        </div>
        <p className="ls-note">
          当前方案：<strong style={{ color: scheme.color }}>{scheme.name}</strong>。侧倾由向心加速度与重力平衡解算（φ=atan(a_lat/(g+a_z))），
          俯仰由爬升航迹角加升力反推迎角得到；遮挡按机身上 4 个 OBB 与灯→席射线求交。
        </p>
      </section>
    </aside>
  );
}
