// Shared human sidewalk steering & collision solver used by BOTH named NPCs (LivingBlockSim)
// and unnamed street walkers (StreetCrowdSim).
//
// Goals (G6 Stage 1):
// - Use the whole sidewalk width instead of marching down a single centreline.
// - Smoothly pass oncoming pedestrians with a half step aside (no 1.4 s freeze).
// - Laterally overtake slower walkers ahead so crowds never collapse into single-file ant lines.
// - Walk side-by-side with a companion when paired, single-filing briefly around poles or pinches.
// - Steer around poles, trees, palms, hydrants and bins — and guarantee zero penetrations even while fleeing.
import { localWalls } from "../strip/wallIndex";
import {
  localFences,
  NPC_COLLISION_RADIUS,
  resolveWorldCollision,
  segmentsIntersect,
} from "./derivedNavMap";
import {
  DEFAULT_STREET_OBSTACLE_INDEX,
  resolveStreetObstacleCollision,
  type StreetObstacle,
  type StreetObstacleIndex,
} from "./streetObstacles";
import { isPointOnCityRoad } from "./streetSituations";
import type { NavMap } from "./types";
import type { StreetBody } from "./streetTypes";

/** Body radius used against street furniture (slightly tighter than building wall clearance). */
export const FURNITURE_BODY_RADIUS = 0.28;

export interface CorridorSegment {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  /** Optional lookahead next waypoint for smooth corner arcs. */
  nextX?: number;
  nextZ?: number;
  /** Clear walkable sidewalk/crosswalk width in metres (from NavEdge.width). */
  width: number;
  isCrosswalk?: boolean;
  isApproach?: boolean;
}

export interface PedestrianSteerInput {
  id: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  desiredSpeed: number;
  /** Personal lateral sidewalk preference in [-1, 1] (scaled to corridor usable half-width). */
  preferredLaneNorm: number;
  /** Current smoothed lateral offset in metres (positive = right of travel direction). */
  currentLane: number;
  /** Optional companion to walk side-by-side with. */
  partnerId?: string;
  /** Preferred side relative to companion (-1 left, +1 right). */
  companionSide?: number;
  fleeing?: boolean;
  /** How fast they are turning, in rad/s: pass back what the last step returned. */
  turnRate?: number;
}

export interface PedestrianSteerResult {
  x: number;
  z: number;
  heading: number;
  speed: number;
  currentLane: number;
  turnRate: number;
  reachedWaypoint: boolean;
  collidedWorld: boolean;
  collidedFurniture: boolean;
}

const scratchObs: StreetObstacle[] = [];

export function shortestAngleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function turnAngleToward(current: number, target: number, maxDelta: number): number {
  const diff = shortestAngleDelta(current, target);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

/**
 * Resolves both world (walls, fences, bounds) and street furniture (poles, trees, palms,
 * hydrants, bins) collisions in two coupled passes, and guards against fence tunneling.
 */
export function resolveFullCollision(
  prevX: number,
  prevZ: number,
  candX: number,
  candZ: number,
  navMap: Pick<NavMap, "obstacles" | "fences" | "bounds">,
  wallRadius = NPC_COLLISION_RADIUS,
  furnitureRadius = FURNITURE_BODY_RADIUS,
  obstacleIndex: StreetObstacleIndex = DEFAULT_STREET_OBSTACLE_INDEX,
): { x: number; z: number; collidedWorld: boolean; collidedFurniture: boolean } {
  let rx = candX;
  let rz = candZ;
  let collidedWorld = false;
  let collidedFurniture = false;

  for (let pass = 0; pass < 2; pass++) {
    const w = resolveWorldCollision(rx, rz, navMap, wallRadius);
    rx = w.x;
    rz = w.z;
    if (w.collided) collidedWorld = true;

    const f = resolveStreetObstacleCollision(rx, rz, furnitureRadius, obstacleIndex);
    rx = f.x;
    rz = f.z;
    if (f.collided) collidedFurniture = true;

    if (!w.collided && !f.collided) break;
  }
  // Final world clamp so a furniture push can never place a shoulder inside a wall or fence.
  if (collidedFurniture) {
    const wFinal = resolveWorldCollision(rx, rz, navMap, wallRadius);
    rx = wFinal.x;
    rz = wFinal.z;
    if (wFinal.collided) collidedWorld = true;
  }

  // Guard against tunneling across a thin chain-link fence in one step (O(1) spatial grid).
  const moveLen = Math.hypot(rx - prevX, rz - prevZ);
  if (moveLen > 0.01) {
    const mx = (prevX + rx) * 0.5;
    const mz = (prevZ + rz) * 0.5;
    const nearbyFences = localFences(navMap.fences, mx, mz, moveLen * 0.5 + 0.2);
    for (let i = 0; i < nearbyFences.length; i++) {
      const fe = nearbyFences[i]!;
      if (segmentsIntersect(prevX, prevZ, rx, rz, fe.ax, fe.az, fe.bx, fe.bz)) {
        const fdx = fe.bx - fe.ax;
        const fdz = fe.bz - fe.az;
        const flen = Math.hypot(fdx, fdz) || 1;
        const tx = fdx / flen;
        const tz = fdz / flen;
        const proj = (rx - prevX) * tx + (rz - prevZ) * tz;
        const slide = resolveWorldCollision(
          prevX + tx * proj,
          prevZ + tz * proj,
          navMap,
          wallRadius,
        );
        rx = slide.x;
        rz = slide.z;
        collidedWorld = true;
        break;
      }
    }
  }

  return { x: rx, z: rz, collidedWorld, collidedFurniture };
}

const smoothstep01 = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * Computes one smooth, natural human locomotion step along a sidewalk/crosswalk corridor.
 * Designed for 20–60 Hz updates across 60+ simultaneous pedestrians on mobile Safari.
 */
export function stepPedestrianLocomotion(
  self: PedestrianSteerInput,
  seg: CorridorSegment,
  nearbyBodies: readonly StreetBody[],
  navMap: Pick<NavMap, "obstacles" | "fences" | "bounds">,
  dt: number,
  obstacleIndex: StreetObstacleIndex = DEFAULT_STREET_OBSTACLE_INDEX,
  wallRadius = NPC_COLLISION_RADIUS,
): PedestrianSteerResult {
  const segDx = seg.toX - seg.fromX;
  const segDz = seg.toZ - seg.fromZ;
  const segLen = Math.hypot(segDx, segDz) || 1;
  const dirX = segDx / segLen;
  const dirZ = segDz / segLen;
  // Right-hand perpendicular to segment travel direction (XZ plane, +Y up): right = (-dirZ, dirX).
  const rightX = -dirZ;
  const rightZ = dirX;

  const along = (self.x - seg.fromX) * dirX + (self.z - seg.fromZ) * dirZ;
  const selfLat = (self.x - seg.fromX) * rightX + (self.z - seg.fromZ) * rightZ;
  const distToEnd = segLen - along;
  const directDistToEnd = Math.hypot(seg.toX - self.x, seg.toZ - self.z);

  // Usable lateral half-width inside this corridor (staying well off the curb & wall face).
  // Approaches narrow cleanly to 0 at doorways/gates; crosswalks keep a natural ladder spread.
  const rawHalfWidth = seg.isApproach
    ? 0.08
    : seg.isCrosswalk
      ? Math.min(0.88, Math.max(0.26, seg.width * 0.5 - 0.40))
      : Math.min(0.95, Math.max(0.22, seg.width * 0.5 - 0.36));

  const approachTaper = seg.isApproach ? Math.max(0, Math.min(1, distToEnd / 2.0)) : 1;
  const maxLane = rawHalfWidth * approachTaper;

  let desiredLane = Math.max(-maxLane, Math.min(maxLane, self.preferredLaneNorm * maxLane));
  let targetSpeed = self.desiredSpeed;

  const fx = self.speed > 0.15 ? Math.sin(self.heading) : dirX;
  const fz = self.speed > 0.15 ? Math.cos(self.heading) : dirZ;
  const selfVx = fx * self.speed;
  const selfVz = fz * self.speed;

  let steerX = 0;
  let steerZ = 0;
  let laneNudge = 0;
  let closeCrowdCount = 0;

  // Deterministic tie-breaker so near-centerline decisions never oscillate between -1 and +1.
  const biasSign = self.preferredLaneNorm >= 0 ? 1 : -1;

  // 1. Companion side-by-side cohesion + smooth corridor-relative passing, overtaking, and personal space.
  //    Measuring lateral offsets in segment frame (dir/right) instead of heading frame prevents
  //    self-excited 60 fps limit-cycle wobble when turning slightly aside.
  for (let i = 0; i < nearbyBodies.length; i++) {
    const o = nearbyBodies[i]!;
    if (o.id === self.id) continue;
    const ox = o.x - self.x;
    const oz = o.z - self.z;
    const dSq = ox * ox + oz * oz;
    if (dSq > 36) continue;
    if (dSq < 1e-8) {
      // Exact overlap: deterministically steer apart instead of ignoring each other.
      const sign = self.id < (o.id ?? "") ? -1 : 1;
      const sx = rightX !== 0 || rightZ !== 0 ? rightX : 1;
      const sz = rightX !== 0 || rightZ !== 0 ? rightZ : 0;
      steerX += sx * sign * 3.0;
      steerZ += sz * sign * 3.0;
      closeCrowdCount++;
      continue;
    }
    const d = Math.sqrt(dSq);

    const oAhead = ox * dirX + oz * dirZ;
    const otherLane = (o.x - seg.fromX) * rightX + (o.z - seg.fromZ) * rightZ;
    const relLat = otherLane - selfLat;

    if (self.partnerId && o.id === self.partnerId) {
      const side = self.companionSide ?? 1;
      const idealPartnerLat = otherLane + side * 0.78;
      if (d < 4.5 && !seg.isApproach) {
        desiredLane = Math.max(-maxLane, Math.min(maxLane, idealPartnerLat));
        const paceAdj = Math.max(-0.22, Math.min(0.28, oAhead * 0.32));
        targetSpeed = Math.max(0.65, self.desiredSpeed + paceAdj);
      }
      if (d < 0.62) {
        const t = (0.62 - d) / 0.62;
        const push = t * t * 2.6;
        steerX -= (ox / d) * push;
        steerZ -= (oz / d) * push;
      }
      continue;
    }

    const oVx = o.vx ?? 0;
    const oVz = o.vz ?? 0;
    const oSpeed = Math.hypot(oVx, oVz);

    // Smooth quadratic personal-space separation (< 0.80 m) — zero step discontinuity at the boundary.
    const minSpace = 0.80;
    if (d < minSpace) {
      const t = (minSpace - d) / minSpace;
      const push = t * t * (d < 0.48 ? 4.4 : 3.0);
      steerX -= (ox / d) * push;
      steerZ -= (oz / d) * push;
      if (oAhead > 0.1) {
        closeCrowdCount++;
        if (d < 0.64 && Math.abs(relLat) < 0.42 && !self.fleeing && !seg.isApproach) {
          targetSpeed = Math.min(targetSpeed, self.desiredSpeed * Math.max(0.25, (d - 0.42) / 0.22));
        }
      }
    }

    if (oAhead < -0.25) continue;

    // Compare travel direction against segment travel direction (stable, heading-independent).
    const headingDot = oSpeed > 0.2 ? (dirX * oVx + dirZ * oVz) / oSpeed : 0;

    if (oSpeed > 0.2 && headingDot < -0.25 && oAhead < 3.8) {
      // Oncoming pedestrian: smooth C1 half-step aside along the corridor.
      const band = 1.04;
      const absLat = Math.abs(relLat);
      if (absLat < band) {
        const latWeight = smoothstep01(1 - absLat / band);
        const distWeight = smoothstep01((3.8 - Math.max(0, oAhead)) / 3.8);
        const preferSide =
          absLat < 0.16
            ? self.currentLane < maxLane * 0.45
              ? 1
              : -1
            : relLat > 0
              ? -1
              : 1;
        const w = latWeight * distWeight;
        laneNudge += preferSide * (0.68 + distWeight * 0.65) * latWeight;
        steerX += rightX * preferSide * w * 1.15;
        steerZ += rightZ * preferSide * w * 1.15;
        if (d < 1.15 && absLat < 0.55) {
          targetSpeed = Math.min(targetSpeed, self.desiredSpeed * 0.84);
        }
      }
    } else if (oSpeed > 0.25 && headingDot > 0.70 && oAhead > 0.25 && oAhead < 5.8) {
      // Same-direction walker ahead: smoothly offset lane early so people never form ant lines.
      const band = 0.82;
      const absLat = Math.abs(relLat);
      if (absLat < band) {
        const latWeight = smoothstep01(1 - absLat / band);
        const distWeight = smoothstep01((5.8 - oAhead) / 5.55);
        const roomRight = maxLane - otherLane;
        const roomLeft = maxLane + otherLane;
        // Hysteresis: if already clearly on one side of the person ahead and room exists, stay on that side.
        let passDir: number;
        if (absLat > 0.16) {
          const curSide = selfLat >= otherLane ? 1 : -1;
          const curSideRoom = curSide > 0 ? roomRight : roomLeft;
          passDir = curSideRoom > 0.35 ? curSide : roomRight >= roomLeft ? 1 : -1;
        } else if (Math.abs(roomRight - roomLeft) > 0.14) {
          passDir = roomRight > roomLeft ? 1 : -1;
        } else {
          passDir = biasSign;
        }
        const w = latWeight * distWeight;
        laneNudge += passDir * (0.92 + distWeight * 0.68) * latWeight;
        steerX += rightX * passDir * w * 1.15;
        steerZ += rightZ * passDir * w * 1.15;

        const relClosing = (selfVx - oVx) * dirX + (selfVz - oVz) * dirZ;
        if (Math.max(roomRight, roomLeft) > 0.45) {
          if (relClosing >= -0.18 && oAhead < 4.2) {
            targetSpeed = Math.max(targetSpeed, Math.min(self.desiredSpeed * 1.16, 1.78));
          }
        } else if (d < 1.35) {
          targetSpeed = Math.min(targetSpeed, Math.max(0.55, oSpeed * 0.86));
        }
      }
    } else if (oSpeed <= 0.25 && oAhead > 0.1 && oAhead < 3.0) {
      // Stationary person ahead (standing, chatting, browsing, posted up): smooth C1 arc around them.
      const band = 0.96;
      const absLat = Math.abs(relLat);
      if (absLat < band) {
        const latWeight = smoothstep01(1 - absLat / band);
        const distWeight = smoothstep01((3.0 - oAhead) / 2.9);
        const roomRight = maxLane - otherLane;
        const roomLeft = maxLane + otherLane;
        const passDir =
          absLat > 0.18
            ? selfLat >= otherLane
              ? 1
              : -1
            : roomRight >= roomLeft
              ? 1
              : -1;
        const w = latWeight * distWeight;
        laneNudge += passDir * (0.78 + distWeight * 0.52) * latWeight;
        steerX += rightX * passDir * w * 1.25;
        steerZ += rightZ * passDir * w * 1.25;
      }
    }
  }

  // 2. Smooth corridor-relative steering around street furniture (poles, lamps, trees, palms, hydrants, bins)
  //    and compact AABB sidewalk props (benches, bollards, Downtown trees, Kirkwood El piers).
  const obsList = obstacleIndex.queryInto(self.x, self.z, 3.2, scratchObs);
  for (let i = 0; i < obsList.length; i++) {
    const o = obsList[i]!;
    const ox = o.x - self.x;
    const oz = o.z - self.z;
    const oAhead = ox * dirX + oz * dirZ;
    if (oAhead < -0.25 || oAhead > 3.1) continue;
    const obsLane = (o.x - seg.fromX) * rightX + (o.z - seg.fromZ) * rightZ;
    const relLat = obsLane - selfLat;
    const clear = o.r + FURNITURE_BODY_RADIUS + 0.40;
    const absLat = Math.abs(relLat);
    if (absLat < clear) {
      const latWeight = smoothstep01(1 - absLat / clear);
      const distWeight = smoothstep01((3.1 - Math.max(0, oAhead)) / 3.1);
      const awaySide =
        Math.abs(obsLane) < 0.12 ? (selfLat >= 0 ? 1 : -1) : obsLane >= 0 ? -1 : 1;
      const w = latWeight * distWeight;
      laneNudge += awaySide * (clear + 0.32) * latWeight;
      steerX += rightX * awaySide * (0.65 + distWeight * 1.45) * w;
      steerZ += rightZ * awaySide * (0.65 + distWeight * 1.45) * w;
    }
  }
  if (!seg.isApproach) {
    const nearWalls = localWalls(navMap.obstacles, self.x, self.z, 2.8);
    for (let i = 0; i < nearWalls.length; i++) {
      const w = nearWalls[i]!;
      const wx = w.x1 - w.x0;
      const wz = w.z1 - w.z0;
      if (wx > 3.5 || wz > 3.5) continue; // Only compact props/trees/piers, not whole buildings.
      const cx = (w.x0 + w.x1) * 0.5;
      const cz = (w.z0 + w.z1) * 0.5;
      const rApprox = Math.hypot(wx, wz) * 0.5;
      const ox = cx - self.x;
      const oz = cz - self.z;
      const oAhead = ox * dirX + oz * dirZ;
      if (oAhead < -0.2 || oAhead > 2.8) continue;
      const obsLane = (cx - seg.fromX) * rightX + (cz - seg.fromZ) * rightZ;
      const relLat = obsLane - selfLat;
      const clear = rApprox + wallRadius + 0.32;
      const absLat = Math.abs(relLat);
      if (absLat < clear) {
        const latWeight = smoothstep01(1 - absLat / clear);
        const distWeight = smoothstep01((2.8 - Math.max(0, oAhead)) / 2.8);
        const awaySide =
          Math.abs(obsLane) < 0.12 ? (selfLat >= 0 ? 1 : -1) : obsLane >= 0 ? -1 : 1;
        const wt = latWeight * distWeight;
        laneNudge += awaySide * (clear + 0.28) * latWeight;
        steerX += rightX * awaySide * (0.6 + distWeight * 1.35) * wt;
        steerZ += rightZ * awaySide * (0.6 + distWeight * 1.35) * wt;
      }
    }
  }

  const targetLane = Math.max(-maxLane, Math.min(maxLane, desiredLane + laneNudge));
  const laneRate = 1 - Math.exp(-dt * (self.fleeing ? 7.0 : 4.2));
  const currentLane = self.currentLane + (targetLane - self.currentLane) * laneRate;

  // 3. Lookahead aim point on the corridor (smooth cornering into next segment when turning).
  const lookahead = seg.isApproach ? directDistToEnd : self.fleeing ? 2.4 : 1.85;
  const aimAlong = Math.min(segLen, Math.max(0, along) + lookahead);
  let aimX = seg.isApproach ? seg.toX : seg.fromX + dirX * aimAlong + rightX * currentLane;
  let aimZ = seg.isApproach ? seg.toZ : seg.fromZ + dirZ * aimAlong + rightZ * currentLane;

  if (
    !seg.isApproach &&
    distToEnd < 1.35 &&
    seg.nextX !== undefined &&
    seg.nextZ !== undefined
  ) {
    const ndx = seg.nextX - seg.toX;
    const ndz = seg.nextZ - seg.toZ;
    const nlen = Math.hypot(ndx, ndz);
    if (nlen > 0.25) {
      const nDirX = ndx / nlen;
      const nDirZ = ndz / nlen;
      const nRightX = -nDirZ;
      const nRightZ = nDirX;
      const blend = Math.max(0, Math.min(0.65, ((1.35 - distToEnd) / 1.35) * 0.65));
      const nextAimX = seg.toX + nDirX * Math.min(1.2, nlen) + nRightX * currentLane * 0.7;
      const nextAimZ = seg.toZ + nDirZ * Math.min(1.2, nlen) + nRightZ * currentLane * 0.7;
      aimX = aimX + (nextAimX - aimX) * blend;
      aimZ = aimZ + (nextAimZ - aimZ) * blend;
    }
  }

  let vx = aimX - self.x + (seg.isApproach ? steerX * 0.2 : steerX);
  let vz = aimZ - self.z + (seg.isApproach ? steerZ * 0.2 : steerZ);
  // Smooth curb-margin cushion so narrow sidewalks (e.g. Kirkwood St beside El piers)
  // never bounce pedestrians off a hard curb cliff or push them into asphalt.
  if (!seg.isCrosswalk && !seg.isApproach) {
    const softStart = Math.max(0, maxLane + 0.08);
    const curbLimit = maxLane + 0.24;
    const latVel = vx * rightX + vz * rightZ;
    const fwdVel = Math.max(0.25, vx * dirX + vz * dirZ);
    if (selfLat > softStart && latVel > 0) {
      const t = smoothstep01((selfLat - softStart) / Math.max(0.08, curbLimit - softStart));
      const dampLat = latVel * (1 - t) - Math.max(0, selfLat - curbLimit) * 2.2;
      vx = dirX * fwdVel + rightX * dampLat;
      vz = dirZ * fwdVel + rightZ * dampLat;
    } else if (selfLat < -softStart && latVel < 0) {
      const t = smoothstep01((-selfLat - softStart) / Math.max(0.08, curbLimit - softStart));
      const dampLat = latVel * (1 - t) + Math.max(0, -selfLat - curbLimit) * 2.2;
      vx = dirX * fwdVel + rightX * dampLat;
      vz = dirZ * fwdVel + rightZ * dampLat;
    }
  }
  const vLen = Math.hypot(vx, vz);
  if (vLen < 1e-4) {
    vx = dirX;
    vz = dirZ;
  }

  if (closeCrowdCount >= 2 && !self.fleeing) {
    targetSpeed = Math.min(targetSpeed, self.desiredSpeed * 0.78);
  }

  const desiredHeading = Math.atan2(vx, vz);
  // Critically damped turn-rate filter for BOTH regular walking and doorway approaches:
  // eliminates single-frame heading snaps and 60 fps overshoot/shiver while staying responsive.
  const most = seg.isApproach ? 9.8 : self.fleeing ? 9.5 : self.speed > 0.2 ? 6.2 : 7.5;
  const kp = seg.isApproach ? 9.2 : self.fleeing ? 7.5 : 4.8;
  const damp = seg.isApproach ? 28 : self.fleeing ? 26 : 20;
  const wanted = Math.max(-most, Math.min(most, shortestAngleDelta(self.heading, desiredHeading) * kp));
  const turnRate = (self.turnRate ?? 0) + (wanted - (self.turnRate ?? 0)) * (1 - Math.exp(-dt * damp));
  const heading = self.heading + turnRate * dt;

  const accelRate = 1 - Math.exp(-dt * (self.fleeing ? 8.0 : 5.0));
  let speed = self.speed + (targetSpeed - self.speed) * accelRate;
  if (speed < 0.04 && targetSpeed === 0) speed = 0;

  // Clamp approach steps so a doorway/porch anchor is never overshot into the wall behind it.
  const rawStep = speed * dt;
  const stepDist = seg.isApproach ? Math.min(rawStep, directDistToEnd) : rawStep;
  let candX = self.x + Math.sin(heading) * stepDist;
  let candZ = self.z + Math.cos(heading) * stepDist;
  if (!seg.isCrosswalk && !seg.isApproach) {
    const curLat = (self.x - seg.fromX) * rightX + (self.z - seg.fromZ) * rightZ;
    const nextLat = (candX - seg.fromX) * rightX + (candZ - seg.fromZ) * rightZ;
    const hardEdge = maxLane + 0.28;
    if (Math.abs(nextLat) > hardEdge && Math.abs(nextLat) > Math.abs(curLat)) {
      // Never step further past the curb edge, and never teleport inward in one tick
      // if entering a narrow corridor from a wider sidewalk or doorway.
      const limit = Math.max(hardEdge, Math.abs(curLat));
      const clampedLat = Math.sign(nextLat) * limit;
      const nextAlong = (candX - seg.fromX) * dirX + (candZ - seg.fromZ) * dirZ;
      candX = seg.fromX + dirX * nextAlong + rightX * clampedLat;
      candZ = seg.fromZ + dirZ * nextAlong + rightZ * clampedLat;
    }
  }

  const resolved = resolveFullCollision(
    self.x,
    self.z,
    candX,
    candZ,
    navMap,
    wallRadius,
    FURNITURE_BODY_RADIUS,
    obstacleIndex,
  );

  const actualMoved = Math.hypot(resolved.x - self.x, resolved.z - self.z);
  const actualSpeed = dt > 1e-5 ? Math.min(speed, actualMoved / dt) : speed;

  const newAlong = (resolved.x - seg.fromX) * dirX + (resolved.z - seg.fromZ) * dirZ;
  const endDist = Math.hypot(resolved.x - seg.toX, resolved.z - seg.toZ);
  const arrivalAlong = seg.isApproach ? segLen - 0.28 : segLen - 0.55;
  const reachedWaypoint = seg.isApproach
    ? endDist <= 0.38
    : newAlong >= arrivalAlong || endDist <= Math.max(0.65, maxLane + 0.35);

  return {
    x: resolved.x,
    z: resolved.z,
    heading,
    speed: actualSpeed,
    currentLane,
    turnRate,
    reachedWaypoint,
    collidedWorld: resolved.collidedWorld,
    collidedFurniture: resolved.collidedFurniture,
  };
}

/** Minimum center-to-center separation (metres) enforced between outdoor pedestrians. */
export const MIN_PERSON_SEPARATION = 0.56;

export interface SeparableBody {
  id: string;
  x: number;
  z: number;
  /** Immovable actors (player, held people, seated/staff, doorway walkers) push others without being pushed. */
  fixed: boolean;
  /** True when the body was already on a roadbed before separation (sidewalk walkers stay off roadbeds). */
  onRoad?: boolean;
  /** Set to true if separation moved this body. */
  moved?: boolean;
}

const COMPASS_8: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.70710678, 0.70710678],
  [0, 1],
  [-0.70710678, 0.70710678],
  [-1, 0],
  [-0.70710678, -0.70710678],
  [0, -1],
  [0.70710678, -0.70710678],
];

function deterministicPairAngle(idA: string, idB: string): number {
  let h = 2166136261;
  for (let i = 0; i < idA.length; i++) h = Math.imul(h ^ idA.charCodeAt(i), 16777619);
  h = Math.imul(h ^ 0x7c, 16777619);
  for (let i = 0; i < idB.length; i++) h = Math.imul(h ^ idB.charCodeAt(i), 16777619);
  return (((h >>> 0) % 360) * Math.PI) / 180;
}

const SEP_ORIG_X: number[] = [];
const SEP_ORIG_Z: number[] = [];
const SEP_ORDER: number[] = [];

/**
 * Enforces hard person-vs-person separation across a set of outdoor bodies so two people never
 * collapse onto the same point — even when stuck or squeezed into a fence/wall corner.
 *
 * Every adjustment is clamped through `resolveFullCollision` (walls, fences, furniture) and
 * refuses to push sidewalk pedestrians onto a roadbed. Per-frame displacement is smoothly capped
 * at 60 fps (`dt > 0`) so separation never causes snap jumps. Zero-allocation sweep-and-prune
 * fast path when no bodies overlap.
 */
export function resolveCrowdBodySeparation(
  bodies: SeparableBody[],
  navMap: Pick<NavMap, "obstacles" | "fences" | "bounds">,
  dt: number,
  obstacleIndex: StreetObstacleIndex = DEFAULT_STREET_OBSTACLE_INDEX,
  minGap = MIN_PERSON_SEPARATION,
  wallRadius = 0.38,
): void {
  const n = bodies.length;
  if (n < 2) return;

  const minGapSq = minGap * minGap;
  // Cap per-frame push at 60 fps well below the 0.18 m snap-jump limit (0.055 m + 0.06 m run < 0.12 m);
  // two completely co-located people still separate to >= 0.56 m within ~6 frames (0.10 s).
  const maxStep = dt > 0 ? Math.min(minGap, Math.max(0.055, 3.2 * dt)) : minGap;
  const sweepBand = minGap + maxStep * 2;

  if (SEP_ORIG_X.length < n) {
    SEP_ORIG_X.length = n;
    SEP_ORIG_Z.length = n;
    SEP_ORDER.length = n;
  }
  for (let i = 0; i < n; i++) {
    const b = bodies[i]!;
    SEP_ORIG_X[i] = b.x;
    SEP_ORIG_Z[i] = b.z;
    SEP_ORDER[i] = i;
    b.moved = false;
  }

  // Insertion sort index order by x for O(n) sweep-and-prune pair filtering.
  for (let k = 1; k < n; k++) {
    const idx = SEP_ORDER[k]!;
    const xVal = bodies[idx]!.x;
    let m = k - 1;
    while (m >= 0 && bodies[SEP_ORDER[m]!]!.x > xVal) {
      SEP_ORDER[m + 1] = SEP_ORDER[m]!;
      m--;
    }
    SEP_ORDER[m + 1] = idx;
  }

  const ensureOnRoad = (b: SeparableBody): boolean => {
    if (b.onRoad === undefined) {
      b.onRoad = isPointOnCityRoad(b.x, b.z, 0.14);
    }
    return b.onRoad;
  };

  const tryPlace = (idx: number, candX: number, candZ: number): { x: number; z: number } | null => {
    const b = bodies[idx]!;
    const wasOnRoad = ensureOnRoad(b);
    let tx = candX;
    let tz = candZ;
    const ox = SEP_ORIG_X[idx]!;
    const oz = SEP_ORIG_Z[idx]!;
    const odx = tx - ox;
    const odz = tz - oz;
    const olen = Math.hypot(odx, odz);
    if (olen > maxStep && olen > 1e-6) {
      tx = ox + (odx / olen) * maxStep;
      tz = oz + (odz / olen) * maxStep;
    }
    const res = resolveFullCollision(
      b.x,
      b.z,
      tx,
      tz,
      navMap,
      wallRadius,
      FURNITURE_BODY_RADIUS,
      obstacleIndex,
    );
    if (!wasOnRoad && isPointOnCityRoad(res.x, res.z, 0.16)) {
      return null;
    }
    return { x: res.x, z: res.z };
  };

  for (let pass = 0; pass < 3; pass++) {
    let anyOverlap = false;
    for (let ai = 0; ai < n; ai++) {
      const i = SEP_ORDER[ai]!;
      const a = bodies[i]!;
      const ax0 = SEP_ORIG_X[i]!;
      for (let bi = ai + 1; bi < n; bi++) {
        const j = SEP_ORDER[bi]!;
        if (SEP_ORIG_X[j]! - ax0 > sweepBand) break;
        const b = bodies[j]!;
        if (a.fixed && b.fixed) continue;
        const curDx = b.x - a.x;
        if (curDx > minGap || curDx < -minGap) continue;
        const curDz = b.z - a.z;
        if (curDz > minGap || curDz < -minGap) continue;
        const curDSq = curDx * curDx + curDz * curDz;
        if (curDSq >= minGapSq) continue;

        anyOverlap = true;
        const d = Math.sqrt(curDSq);
        let ux: number;
        let uz: number;
        if (d > 1e-4) {
          ux = curDx / d;
          uz = curDz / d;
        } else {
          const ang = deterministicPairAngle(a.id, b.id);
          ux = Math.cos(ang);
          uz = Math.sin(ang);
        }

        const need = minGap - d + 0.004;
        if (!a.fixed && !b.fixed) {
          const half = Math.min(need * 0.52, maxStep);
          const nextA = tryPlace(i, a.x - ux * half, a.z - uz * half);
          const nextB = tryPlace(j, b.x + ux * half, b.z + uz * half);
          if (nextA && Math.hypot(nextA.x - a.x, nextA.z - a.z) > 1e-5) {
            a.x = nextA.x;
            a.z = nextA.z;
            a.moved = true;
          }
          if (nextB && Math.hypot(nextB.x - b.x, nextB.z - b.z) > 1e-5) {
            b.x = nextB.x;
            b.z = nextB.z;
            b.moved = true;
          }
        } else if (!a.fixed) {
          const push = Math.min(need, maxStep);
          const nextA = tryPlace(i, a.x - ux * push, a.z - uz * push);
          if (nextA && Math.hypot(nextA.x - a.x, nextA.z - a.z) > 1e-5) {
            a.x = nextA.x;
            a.z = nextA.z;
            a.moved = true;
          }
        } else {
          const push = Math.min(need, maxStep);
          const nextB = tryPlace(j, b.x + ux * push, b.z + uz * push);
          if (nextB && Math.hypot(nextB.x - b.x, nextB.z - b.z) > 1e-5) {
            b.x = nextB.x;
            b.z = nextB.z;
            b.moved = true;
          }
        }

        // Corner-squeeze fallback: if the direct axis was blocked by a fence/wall corner, slide
        // a movable body toward the open side of the corner along the best of 8 compass directions.
        const postD = Math.hypot(b.x - a.x, b.z - a.z);
        if (postD < minGap - 0.015 && postD < d + 0.015) {
          const moverIdx = !b.fixed ? j : i;
          const otherIdx = moverIdx === j ? i : j;
          const mover = bodies[moverIdx]!;
          const other = bodies[otherIdx]!;
          const slideDist = Math.min(minGap - postD + 0.03, maxStep);
          let bestPos: { x: number; z: number } | null = null;
          let bestDist = postD + 0.005;
          for (let k = 0; k < COMPASS_8.length; k++) {
            const [cx, cz] = COMPASS_8[k]!;
            const cand = tryPlace(moverIdx, mover.x + cx * slideDist, mover.z + cz * slideDist);
            if (!cand) continue;
            const sep = Math.hypot(cand.x - other.x, cand.z - other.z);
            if (sep > bestDist) {
              bestDist = sep;
              bestPos = cand;
            }
          }
          if (bestPos) {
            mover.x = bestPos.x;
            mover.z = bestPos.z;
            mover.moved = true;
          }
        }
      }
    }
    if (!anyOverlap) break;
  }
}
