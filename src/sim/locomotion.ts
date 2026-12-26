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

/**
 * Computes one smooth, natural human locomotion step along a sidewalk/crosswalk corridor.
 * Designed for 20–30 Hz updates across 60+ simultaneous pedestrians on mobile Safari.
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
  const distToEnd = segLen - along;
  const directDistToEnd = Math.hypot(seg.toX - self.x, seg.toZ - self.z);

  // Usable lateral half-width inside this corridor (staying well off the curb & wall face).
  // Approaches narrow cleanly to 0 at doorways/gates; crosswalks keep a natural ladder spread.
  const rawHalfWidth = seg.isApproach
    ? 0.08
    : seg.isCrosswalk
      ? Math.min(0.85, Math.max(0.25, seg.width * 0.5 - 0.42))
      : Math.min(0.92, Math.max(0.20, seg.width * 0.5 - 0.40));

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

  // 1. Companion side-by-side cohesion + pedestrian passing, overtaking, and personal space.
  for (let i = 0; i < nearbyBodies.length; i++) {
    const o = nearbyBodies[i]!;
    if (o.id === self.id) continue;
    const ox = o.x - self.x;
    const oz = o.z - self.z;
    const dSq = ox * ox + oz * oz;
    if (dSq > 26 || dSq < 1e-8) continue;
    const d = Math.sqrt(dSq);

    if (self.partnerId && o.id === self.partnerId) {
      const oAhead = ox * dirX + oz * dirZ;
      const oLat = ox * rightX + oz * rightZ;
      const side = self.companionSide ?? 1;
      const idealPartnerLat = oLat + side * 0.78;
      if (d < 4.5 && !seg.isApproach) {
        desiredLane = Math.max(-maxLane, Math.min(maxLane, idealPartnerLat));
        const paceAdj = Math.max(-0.22, Math.min(0.28, oAhead * 0.32));
        targetSpeed = Math.max(0.65, self.desiredSpeed + paceAdj);
      }
      if (d < 0.62) {
        const push = (0.62 - d) * 3.0;
        steerX -= (ox / d) * push;
        steerZ -= (oz / d) * push;
      }
      continue;
    }

    const ahead = ox * fx + oz * fz;
    const rightOfMe = ox * -fz + oz * fx;
    const oVx = o.vx ?? 0;
    const oVz = o.vz ?? 0;
    const oSpeed = Math.hypot(oVx, oVz);

    // Stronger personal-space separation (< 0.78 m) so pedestrians keep natural elbow room.
    const minSpace = 0.78;
    if (d < minSpace) {
      const push = ((minSpace - d) / minSpace) * (d < 0.50 ? 4.8 : 3.2);
      steerX -= (ox / d) * push;
      steerZ -= (oz / d) * push;
      if (ahead > 0.1) {
        closeCrowdCount++;
      }
    }

    if (ahead < -0.2) continue;

    const headingDot = oSpeed > 0.2 ? (fx * oVx + fz * oVz) / oSpeed : 0;

    if (oSpeed > 0.2 && headingDot < -0.25 && d < 3.6) {
      // Oncoming pedestrian: smooth half-step aside (never freeze!).
      if (Math.abs(rightOfMe) < 0.96) {
        const preferRight =
          Math.abs(rightOfMe) < 0.14
            ? self.currentLane < maxLane * 0.5
              ? 1
              : -1
            : rightOfMe > 0
              ? -1
              : 1;
        const urgency = (3.6 - d) / 3.6;
        laneNudge += preferRight * (0.7 + urgency * 0.7);
        steerX += -fz * preferRight * urgency * 1.65;
        steerZ += fx * preferRight * urgency * 1.65;
        if (d < 1.15 && Math.abs(rightOfMe) < 0.55) {
          targetSpeed = Math.min(targetSpeed, self.desiredSpeed * 0.82);
        }
      }
    } else if (oSpeed > 0.25 && headingDot > 0.72 && ahead > 0.35 && ahead < 4.8) {
      // Same-direction walker ahead: break ant lines by overtaking or offsetting lane!
      if (Math.abs(rightOfMe) < 0.65) {
        const otherLane = (o.x - seg.fromX) * rightX + (o.z - seg.fromZ) * rightZ;
        const roomRight = maxLane - otherLane;
        const roomLeft = maxLane + otherLane;
        const passDir = roomRight >= roomLeft ? 1 : -1;
        const urgency = (4.8 - ahead) / 4.8;
        laneNudge += passDir * (0.78 + urgency * 0.58);
        steerX += rightX * passDir * urgency * 1.6;
        steerZ += rightZ * passDir * urgency * 1.6;

        const relClosing = (selfVx - oVx) * fx + (selfVz - oVz) * fz;
        if (Math.max(roomRight, roomLeft) > 0.5) {
          if (relClosing >= -0.15 && ahead < 3.5) {
            targetSpeed = Math.max(targetSpeed, Math.min(self.desiredSpeed * 1.12, 1.72));
          }
        } else if (d < 1.35) {
          targetSpeed = Math.min(targetSpeed, Math.max(0.55, oSpeed * 0.88));
        }
      }
    } else if (oSpeed <= 0.25 && ahead > 0.15 && d < 2.8) {
      // Stationary person ahead (standing, chatting, browsing): arc smoothly around them.
      if (Math.abs(rightOfMe) < 0.88) {
        const otherLane = (o.x - seg.fromX) * rightX + (o.z - seg.fromZ) * rightZ;
        const passDir = maxLane - otherLane >= maxLane + otherLane ? 1 : -1;
        const urgency = (2.8 - d) / 2.8;
        laneNudge += passDir * (0.72 + urgency * 0.5);
        steerX += rightX * passDir * urgency * 1.65;
        steerZ += rightZ * passDir * urgency * 1.65;
      }
    }
  }

  // 2. Predictive steering around street furniture (poles, lamps, trees, palms, hydrants, bins)
  //    and compact AABB sidewalk props (benches, bollards, Downtown trees, Kirkwood El piers).
  const obsList = obstacleIndex.queryInto(self.x, self.z, 3.2, scratchObs);
  for (let i = 0; i < obsList.length; i++) {
    const o = obsList[i]!;
    const ox = o.x - self.x;
    const oz = o.z - self.z;
    const ahead = ox * fx + oz * fz;
    if (ahead < -0.25 || ahead > 3.0) continue;
    const rightOfMe = ox * -fz + oz * fx;
    const clear = o.r + FURNITURE_BODY_RADIUS + 0.34;
    if (Math.abs(rightOfMe) < clear) {
      const obsLane = (o.x - seg.fromX) * rightX + (o.z - seg.fromZ) * rightZ;
      const awaySide = obsLane >= 0 ? -1 : 1;
      const urgency = (3.0 - Math.max(0, ahead)) / 3.0;
      laneNudge += awaySide * (clear + 0.35);
      steerX += rightX * awaySide * (1.1 + urgency * 1.8);
      steerZ += rightZ * awaySide * (1.1 + urgency * 1.8);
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
      const ahead = ox * fx + oz * fz;
      if (ahead < -0.2 || ahead > 2.6) continue;
      const rightOfMe = ox * -fz + oz * fx;
      const clear = rApprox + wallRadius + 0.25;
      if (Math.abs(rightOfMe) < clear) {
        const obsLane = (cx - seg.fromX) * rightX + (cz - seg.fromZ) * rightZ;
        const awaySide = obsLane >= 0 ? -1 : 1;
        const urgency = (2.6 - Math.max(0, ahead)) / 2.6;
        laneNudge += awaySide * (clear + 0.3);
        steerX += rightX * awaySide * (1.0 + urgency * 1.6);
        steerZ += rightZ * awaySide * (1.0 + urgency * 1.6);
      }
    }
  }

  const targetLane = Math.max(-maxLane, Math.min(maxLane, desiredLane + laneNudge));
  const laneRate = Math.min(1, dt * (self.fleeing ? 6.5 : 3.8));
  const currentLane = self.currentLane + (targetLane - self.currentLane) * laneRate;

  // 3. Lookahead aim point on the corridor (smooth cornering into next segment when turning).
  const lookahead = seg.isApproach ? directDistToEnd : self.fleeing ? 2.4 : 1.75;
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

  let vx = aimX - self.x + (seg.isApproach ? steerX * 0.25 : steerX);
  let vz = aimZ - self.z + (seg.isApproach ? steerZ * 0.25 : steerZ);
  // Keep lateral steering inside the sidewalk pavement margin so passing on narrow corridors
  // (like Kirkwood St beside the El piers) never pushes a pedestrian off the curb into asphalt.
  if (!seg.isCrosswalk && !seg.isApproach) {
    const curLat = (self.x - seg.fromX) * rightX + (self.z - seg.fromZ) * rightZ;
    const curbLimit = maxLane + 0.24;
    const latVel = vx * rightX + vz * rightZ;
    const fwdVel = vx * dirX + vz * dirZ;
    if (curLat >= curbLimit && latVel > 0) {
      const pull = Math.min(0, -(curLat - curbLimit) * 3.0);
      vx = dirX * Math.max(0.25, fwdVel) + rightX * pull;
      vz = dirZ * Math.max(0.25, fwdVel) + rightZ * pull;
    } else if (curLat <= -curbLimit && latVel < 0) {
      const pull = Math.max(0, -(curLat + curbLimit) * 3.0);
      vx = dirX * Math.max(0.25, fwdVel) + rightX * pull;
      vz = dirZ * Math.max(0.25, fwdVel) + rightZ * pull;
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
  const maxTurn = (seg.isApproach ? 14.0 : self.fleeing ? 10.5 : self.speed > 0.2 ? 6.8 : 8.5) * dt;
  // Ease into the turn instead of taking the whole of it: who is in the way changes from one frame to the next, and
  // turning flat out towards each new answer made people shiver from side to side.
  let heading: number;
  let turnRate = 0;
  if (seg.isApproach) {
    heading = turnAngleToward(self.heading, desiredHeading, maxTurn);
  } else {
    const most = maxTurn / Math.max(dt, 1e-5);
    const wanted = Math.max(-most, Math.min(most, shortestAngleDelta(self.heading, desiredHeading) * (self.fleeing ? 9 : 5)));
    turnRate = (self.turnRate ?? 0) + (wanted - (self.turnRate ?? 0)) * (1 - Math.exp(-dt * 14));
    heading = self.heading + turnRate * dt;
  }

  const accelRate = Math.min(1, dt * (self.fleeing ? 7.5 : 4.5));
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
