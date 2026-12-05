import {
  AIRFRAME_OCCLUDERS,
  AIRCRAFT_COUNT,
  FORMATION_SPACING_M,
  FORMATION_VERTICAL_STEP_M,
  LAMP_STATION_BODY,
  SEATS,
} from "./catalog";
import { buildTrajectory, type Trajectory } from "./trajectory";
import type { BodyBasis, CellGeo, SchemeDef, Vec3 } from "./types";
import { add, bodyBasis, bodyToWorld, dot, normalize, rayObb, sub } from "../lib/math3d";

export type AircraftGeo = {
  pos: Vec3;
  basis: BodyBasis;
  lamp: Vec3;
};

export type Geometry = {
  scheme: SchemeDef;
  thrust: number;
  station: Vec3;
  trajectory: Trajectory;
  /** geo[timeIndex][aircraftIndex] */
  aircraft: AircraftGeo[][];
  /** cells[timeIndex][aircraftIndex][seatIndex] */
  cells: CellGeo[][][];
  /** 相邻编队飞机间距序列（每时刻，最小相邻对） */
  spacingSeries: number[];
};

const cache = new Map<string, Geometry>();

export function stationKey(station: Vec3): string {
  return `${station.x.toFixed(2)},${station.y.toFixed(2)},${station.z.toFixed(2)}`;
}

export function getGeometry(
  scheme: SchemeDef,
  thrust: number,
  station: Vec3 = LAMP_STATION_BODY,
): Geometry {
  const key = `${scheme.id}:${thrust.toFixed(3)}:${stationKey(station)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const geo = buildGeometry(scheme, thrust, station);
  cache.set(key, geo);
  if (cache.size > 32) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  return geo;
}

export function buildGeometry(scheme: SchemeDef, thrust: number, station: Vec3): Geometry {
  const trajectory = buildTrajectory(scheme, thrust);
  const { frames } = trajectory;
  const aircraft: AircraftGeo[][] = [];
  const cells: CellGeo[][][] = [];
  const spacingSeries: number[] = [];

  for (let ti = 0; ti < frames.length; ti += 1) {
    const frame = frames[ti];
    const psi = (frame.psiDeg * Math.PI) / 180;
    const theta = (frame.thetaDeg * Math.PI) / 180;
    const phi = (frame.phiDeg * Math.PI) / 180;
    const basis = bodyBasis(psi, theta, phi);
    // 编队槽位沿水平右翼方向（= 转弯径向向外；左转弯圆心在 -r0 一侧）
    const r0: Vec3 = { x: Math.sin(psi), y: -Math.cos(psi), z: 0 };

    const acGeos: AircraftGeo[] = [];
    const acCells: CellGeo[][] = [];
    const positions: Vec3[] = [];

    for (let i = 0; i < AIRCRAFT_COUNT; i += 1) {
      const radial = (i - (AIRCRAFT_COUNT - 1) / 2) * FORMATION_SPACING_M;
      const vertical = (i - (AIRCRAFT_COUNT - 1) / 2) * FORMATION_VERTICAL_STEP_M;
      const pos: Vec3 = {
        x: frame.pos.x + r0.x * radial,
        y: frame.pos.y + r0.y * radial,
        z: frame.pos.z + vertical,
      };
      positions.push(pos);
      const lampPos = add(pos, bodyToWorld(basis, station));
      acGeos.push({ pos, basis, lamp: lampPos });

      const seatCells: CellGeo[] = [];
      for (const seat of SEATS) {
        const toSeat = sub(seat.pos, lampPos);
        const dist = Math.hypot(toSeat.x, toSeat.y, toSeat.z);
        const dir = normalize(toSeat);
        let blocked = false;
        let occluderId: string | null = null;
        let occluderLabel: string | null = null;
        let nearest = Infinity;
        for (const box of AIRFRAME_OCCLUDERS) {
          const hitT = rayObb(lampPos, dir, box, basis, pos);
          if (hitT !== null && hitT < dist && hitT < nearest) {
            nearest = hitT;
            blocked = true;
            occluderId = box.id;
            occluderLabel = box.label;
          }
        }
        seatCells.push({
          dist,
          cn: dot(dir, basis.n),
          cr: dot(dir, basis.r),
          cu: dot(dir, basis.u),
          blocked,
          occluderId,
          occluderLabel,
        });
      }
      acCells.push(seatCells);
    }

    aircraft.push(acGeos);
    cells.push(acCells);

    let minSpacing = Infinity;
    for (let i = 0; i < AIRCRAFT_COUNT - 1; i += 1) {
      const a = positions[i];
      const b = positions[i + 1];
      minSpacing = Math.min(minSpacing, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    }
    spacingSeries.push(minSpacing);
  }

  return { scheme, thrust, station, trajectory, aircraft, cells, spacingSeries };
}
