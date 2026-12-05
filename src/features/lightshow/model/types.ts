// 上升转弯灯光可见性规划器 —— 领域类型
// 坐标系：ENU（X 东 / Y 北 / Z 上），单位：米、秒、度、勒克斯。

export type Vec3 = { x: number; y: number; z: number };

export type SchemeId = "A" | "B";

/** 光度曲线采样点：angle=与灯轴夹角(度)，rel=归一化光强(峰值=1) */
export type CurvePoint = { angle: number; rel: number };

/** 机体灯具目录项 */
export type LampSpec = {
  id: string;
  name: string;
  code: string;
  kind: "narrow" | "medium" | "wide" | "ultra";
  /** 参考半功率角（度），用于光束锥示意 */
  beamHalfDeg: number;
  /** 可用光度曲线（goniometric table，归一化） */
  curve: CurvePoint[];
  /** 峰值发光强度系数：cd / W（满功率时 I_peak = cdPerWattPeak * powerW） */
  cdPerWattPeak: number;
  /** 灯具额定功率 W */
  ratedW: number;
  /** 是否支持可调安装角 */
  adjustable: boolean;
  /** 安装角 lambda 的可选范围（度）。lambda 定义在机体截面内：
   *  lambda=0 灯轴指向机体左舷水平；lambda=90 指向机体正下方。 */
  lambdaMinDeg: number;
  lambdaMaxDeg: number;
  lambdaDefaultDeg: number;
  /** 灯轴相对上述截面的机头方向分量（一般为 0） */
  mountForeAft: number;
  /** 灯位（机体系坐标：x 机头 / y 右翼 / z 上） */
  mountPos: Vec3;
  color: string;
  note: string;
};

/** 观众席位 */
export type Seat = {
  id: string;
  name: string;
  row: number;
  col: number;
  pos: Vec3;
  /** 主图案验收席位组（看台中央区块） */
  critical: boolean;
};

/** 机身遮挡体（机体系下的有向包围盒 OBB） */
export type Occluder = {
  id: string;
  label: string;
  center: Vec3;
  half: Vec3;
};

/** 航线方案定义 */
export type SchemeDef = {
  id: SchemeId;
  name: string;
  short: string;
  description: string;
  start: Vec3;
  psiStartDeg: number;
  duration: number;
  deltaPsiDeg: number;
  speed: number;
  /** 航向角速率剖面：peak=紧弯+滚转/改出（峰值侧倾大）；steady=舒展恒定弯；eased=缓入宽弯 */
  rateProfile: "peak" | "steady" | "eased";
  zStart: number;
  climbAtDefault: number;
  color: string;
  /** 轨迹中点（u=0.5，A 为侧倾峰值）中心机的世界位置与航向，用于把弯心/左舷对准看台 */
  midPlacement: { pos: Vec3; psiDeg: number };
  /** 可选：以看台附近为圆心的同心圆弧航迹（B 舒展弯）。径向角 a 递增，航向 psi=a+90° */
  arc?: {
    center: Vec3;
    radius: number;
    radialStartDeg: number;
    radialSpanDeg: number;
  };
}

/** 用户候选配置 */
export type CandidateConfig = {
  schemeId: SchemeId;
  lampId: string;
  /** 实际安装角 lambda（度，演出期间固定） */
  lambdaDeg: number;
  powerCapW: number;
  minLux: number;
  spacingMin: number;
  thrust: number;
};

/** 单个采样帧的运动/姿态/推力遥测 */
export type Frame = {
  t: number;
  u: number;
  pos: Vec3;
  psiDeg: number;
  thetaDeg: number;
  phiDeg: number;
  gammaDeg: number;
  vz: number;
  az: number;
  aLat: number;
  aTan: number;
  speed: number;
  alphaAoADeg: number;
  cl: number;
  cd: number;
  dragN: number;
  thrustReqN: number;
  thrustSetN: number;
  thrustFrac: number;
};

/** 机体姿态基（列向量：机头 n / 右翼 r / 机身上 u） */
export type BodyBasis = { n: Vec3; r: Vec3; u: Vec3 };

/** 几何预计算单元（与灯具/安装角无关的部分） */
export type CellGeo = {
  dist: number;
  /** 席位方向在机体基下的分量 */
  cn: number;
  cr: number;
  cu: number;
  blocked: boolean;
  occluderId: string | null;
  occluderLabel: string | null;
};

export type Snap = {
  pos: Vec3;
  basis: BodyBasis;
  lamp: Vec3;
  /** 给定配置下的灯轴世界方向与投影平面交点 */
  axis: Vec3;
  spot: Vec3 | null;
  phiDeg: number;
  thetaDeg: number;
};

export type WindowKind = "dim" | "occlusion" | "spacing";

export type TimeWindow = {
  kind: WindowKind;
  key: string;
  aircraftId?: string;
  seatId?: string;
  occluder?: string;
  start: number;
  end: number;
  /** 窗口内最劣值（照度 lux 或间距 m） */
  worst: number;
  /** 最劣值出现时刻 */
  worstAt: number;
  label: string;
};

export type CandidateReport = {
  config: CandidateConfig;
  scheme: SchemeDef;
  lamp: LampSpec;
  times: number[];
  frames: Frame[];
  snaps: Snap[][]; // [timeIndex][aircraftIndex]
  /** aircraftMin[i][t]：第 i 架机对验收席位的最低单灯照度 */
  aircraftMin: number[][];
  /** patternMin[t]：主图案全机/全验收席最低照度 */
  patternMin: number[];
  /** seatTotal[k][t]：第 k 个席位收到的全部灯具照度之和 */
  seatTotal: number[][];
  /** seatAirLux[k][i][t] */
  seatAirLux: number[][][];
  /** seatBlocked[k][i][t]：该灯具到席位的射线是否被机身遮挡 */
  seatBlocked: boolean[][][];
  /** spacingMin[t]：相邻编队飞机最小间距 */
  spacingMin: number[];
  dimWindows: TimeWindow[];
  occlusionWindows: TimeWindow[];
  spacingWindows: TimeWindow[];
  minLuxObserved: number;
  minLuxAt: number;
  minSpacingObserved: number;
  occlusionSeconds: number;
  feasible: boolean;
  gateLuxPass: boolean;
  gateSpacingPass: boolean;
  powerUsedW: number;
};

export type GridChoice = {
  lampId: string;
  lambdaDeg: number;
  powerW: number;
  feasible: boolean;
  minLux: number;
  minLuxAt: number;
  minSpacing: number;
  occlusionSeconds: number;
  margin: number;
  score: number;
};

export type SchemeComparison = {
  schemeId: SchemeId;
  best: GridChoice | null;
  choices: GridChoice[];
  feasibleCount: number;
};

export type ComparisonResult = {
  A: SchemeComparison;
  B: SchemeComparison;
  recommendation: { schemeId: SchemeId; choice: GridChoice } | null;
  powerCapW: number;
  minLux: number;
  spacingMin: number;
  thrust: number;
};

/** 确认后进入演出库/下载的演出包 */
export type ShowPackage = {
  kind: "airshow-ascending-turn-lighting";
  version: 1;
  generatedAt: string;
  coordinateSystem: string;
  scenario: {
    title: string;
    maneuver: string;
    dt: number;
    duration: number;
    gravity: number;
    aircraftCount: number;
    formationSpacingM: number;
  };
  audience: Seat[];
  airframes: {
    occluders: Occluder[];
    lampStationBody: Vec3;
    massKg: number;
    wingAreaM2: number;
  };
  confirmed: {
    scheme: SchemeDef;
    lamp: LampSpec;
    installAngleDeg: number;
    powerCapW: number;
    powerUsedW: number;
    thrustSetting: number;
    constraints: { minLux: number; spacingMin: number };
    metrics: {
      minLuxObserved: number;
      minLuxAt: number;
      minSpacingObserved: number;
      occlusionSeconds: number;
      feasible: boolean;
    };
    windows: { dim: TimeWindow[]; occlusion: TimeWindow[]; spacing: TimeWindow[] };
  };
  attitudeTimeline: Frame[];
  aircraftPath: Vec3[][];
  seatSummary: {
    seatId: string;
    name: string;
    minTotalLux: number;
    meanTotalLux: number;
    occlusionSeconds: number;
  }[];
};
