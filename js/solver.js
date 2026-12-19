/**
 * Smooth sequential radial wave auto-solver radiating outward from Milo's face.
 */
function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function shortestAngleToZero(angleRad) {
  let a = angleRad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class WaveSolver {
  constructor() {
    this.active = false;
    this.startTime = 0;
    this.totalDuration = 5200;
    this.entries = [];
    this.onProgress = () => {};
    this.onComplete = () => {};
  }

  start({ pieces, boardWidth, boardHeight, focalPoint, durationMs, onProgress, onComplete }) {
    this.active = true;
    this.startTime = performance.now();
    this.totalDuration = durationMs || 5200;
    this.onProgress = onProgress || (() => {});
    this.onComplete = onComplete || (() => {});

    const fx = (focalPoint?.x ?? 0.62) * boardWidth;
    const fy = (focalPoint?.y ?? 0.34) * boardHeight;

    const unlocked = pieces.filter((p) => !p.locked);
    if (unlocked.length === 0) {
      this.active = false;
      this.onComplete();
      return;
    }

    let maxDist = 1;
    const dists = unlocked.map((p) => {
      const d = Math.hypot(p.targetX - fx, p.targetY - fy);
      if (d > maxDist) maxDist = d;
      return d;
    });

    const pieceDuration = Math.min(980, this.totalDuration * 0.24);
    const maxDelay = Math.max(200, this.totalDuration - pieceDuration);

    this.entries = unlocked.map((piece, idx) => {
      const normDist = dists[idx] / maxDist;
      const jitter = (Math.random() - 0.5) * 0.035;
      const delayRatio = Math.max(0, Math.min(1, normDist + jitter));
      const startAngle = shortestAngleToZero((piece.rotation * Math.PI) / 2);

      piece.hidden = false;

      return {
        piece,
        startX: piece.x,
        startY: piece.y,
        startAngle,
        delay: delayRatio * maxDelay,
        duration: pieceDuration,
        done: false
      };
    });

    // Sort so wave renders neatly with active flying pieces crisp on top
    this.entries.sort((a, b) => a.delay - b.delay);
  }

  stop() {
    this.active = false;
    this.entries = [];
  }

  update(now) {
    if (!this.active) return false;
    const elapsed = now - this.startTime;
    let remaining = 0;
    let finishedCount = 0;

    for (const e of this.entries) {
      if (e.done) {
        finishedCount++;
        continue;
      }

      const p = e.piece;
      if (elapsed < e.delay) {
        remaining++;
        continue;
      }

      const rawT = Math.min(1, (elapsed - e.delay) / e.duration);
      const t = easeInOutCubic(rawT);

      p.x = e.startX + (p.targetX - e.startX) * t;
      p.y = e.startY + (p.targetY - e.startY) * t;
      p.animAngle = e.startAngle * (1 - t);

      if (rawT >= 1) {
        p.x = p.targetX;
        p.y = p.targetY;
        p.rotation = 0;
        p.animAngle = null;
        p.locked = true;
        p.flash = 1.0; // golden lock shimmer
        e.done = true;
        finishedCount++;
      } else {
        remaining++;
      }
    }

    const overallProgress = Math.min(1, elapsed / this.totalDuration);
    this.onProgress(overallProgress, finishedCount, this.entries.length);

    if (remaining === 0) {
      this.active = false;
      this.entries = [];
      this.onComplete();
    }

    return true;
  }
}
