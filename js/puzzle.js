/**
 * Jigsaw piece generator, offscreen sprite cache, whiteboard layout,
 * and cluster/group snapping logic.
 */

function addEdgeCurve(ctx, x1, y1, x2, y2, tab) {
  if (tab === 0) {
    ctx.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  // Normal pointing outward to the left of (x1->x2)
  const nx = -uy * tab;
  const ny = ux * tab;

  const p = (along, out) => [
    x1 + ux * len * along + nx * len * out,
    y1 + uy * len * along + ny * len * out
  ];

  // Classic smooth jigsaw tab Bézier curve
  const p1 = p(0.34, 0.0);
  const c1 = p(0.38, 0.01);
  const c2 = p(0.41, 0.08);
  const p2 = p(0.39, 0.16);

  const c3 = p(0.36, 0.25);
  const c4 = p(0.44, 0.29);
  const p3 = p(0.50, 0.29);

  const c5 = p(0.56, 0.29);
  const c6 = p(0.64, 0.25);
  const p4 = p(0.61, 0.16);

  const c7 = p(0.59, 0.08);
  const c8 = p(0.62, 0.01);
  const p5 = p(0.66, 0.0);

  ctx.lineTo(...p1);
  ctx.bezierCurveTo(...c1, ...c2, ...p2);
  ctx.bezierCurveTo(...c3, ...c4, ...p3);
  ctx.bezierCurveTo(...c5, ...c6, ...p4);
  ctx.bezierCurveTo(...c7, ...c8, ...p5);
  ctx.lineTo(x2, y2);
}

function tracePiecePath(ctx, w, h, edges) {
  const x0 = -w / 2;
  const y0 = -h / 2;
  const x1 = w / 2;
  const y1 = h / 2;

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  // Top edge (left -> right): outward normal is (0, -1), invert tab sign
  addEdgeCurve(ctx, x0, y0, x1, y0, -edges.top);
  // Right edge (top -> bottom): outward normal is (+1, 0)
  addEdgeCurve(ctx, x1, y0, x1, y1, -edges.right);
  // Bottom edge (right -> left): outward normal is (0, +1)
  addEdgeCurve(ctx, x1, y1, x0, y1, -edges.bottom);
  // Left edge (bottom -> top): outward normal is (-1, 0)
  addEdgeCurve(ctx, x0, y1, x0, y0, -edges.left);
  ctx.closePath();
}

export function getWhiteboardZones(boardWidth, boardHeight) {
  return [
    {
      id: "left",
      label: "Sorting Board · Left",
      x: -1400,
      y: -60,
      w: 1260,
      h: boardHeight + 120
    },
    {
      id: "right",
      label: "Sorting Board · Right",
      x: boardWidth + 140,
      y: -60,
      w: 1260,
      h: boardHeight + 120
    },
    {
      id: "bottom",
      label: "Sorting Tray · Bottom",
      x: -60,
      y: boardHeight + 140,
      w: boardWidth + 120,
      h: 640
    },
    {
      id: "top",
      label: "Sorting Tray · Top",
      x: -60,
      y: -740,
      w: boardWidth + 120,
      h: 600
    }
  ];
}

export function getWorkspaceBounds(boardWidth, boardHeight) {
  return {
    minX: -1480,
    maxX: boardWidth + 1480,
    minY: -800,
    maxY: boardHeight + 840
  };
}

export function buildPuzzle({ image, cols, rows, boardWidth, boardHeight, randomRotate }) {
  const pieceW = boardWidth / cols;
  const pieceH = boardHeight / rows;
  const pad = Math.ceil(Math.max(pieceW, pieceH) * 0.36);

  // Prepare high-DPI source board canvas
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = boardWidth;
  srcCanvas.height = boardHeight;
  const srcCtx = srcCanvas.getContext("2d");
  srcCtx.imageSmoothingEnabled = true;
  srcCtx.imageSmoothingQuality = "high";
  srcCtx.drawImage(image, 0, 0, boardWidth, boardHeight);

  // Generate matching edge polarities (+1 tab outward, -1 blank inward)
  const hEdges = Array.from({ length: rows - 1 }, () =>
    Array.from({ length: cols }, () => (Math.random() < 0.5 ? 1 : -1))
  );
  const vEdges = Array.from({ length: rows }, () =>
    Array.from({ length: cols - 1 }, () => (Math.random() < 0.5 ? 1 : -1))
  );

  const pieces = [];
  let idCounter = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Polarity convention relative to piece center:
      // +1 means tab protrudes outward; -1 means blank indents inward; 0 is flat border
      const edges = {
        top: r === 0 ? 0 : -hEdges[r - 1][c],
        bottom: r === rows - 1 ? 0 : hEdges[r][c],
        left: c === 0 ? 0 : -vEdges[r][c - 1],
        right: c === cols - 1 ? 0 : vEdges[r][c]
      };

      const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      const targetX = c * pieceW + pieceW / 2;
      const targetY = r * pieceH + pieceH / 2;

      // Pre-render offscreen sprite for ultra-fast Canvas 2D drawing
      const spriteW = Math.ceil(pieceW + pad * 2);
      const spriteH = Math.ceil(pieceH + pad * 2);
      const sprite = document.createElement("canvas");
      sprite.width = spriteW;
      sprite.height = spriteH;
      const sctx = sprite.getContext("2d");

      sctx.save();
      sctx.translate(spriteW / 2, spriteH / 2);

      // Clip to jigsaw shape and paint image slice
      tracePiecePath(sctx, pieceW, pieceH, edges);
      sctx.save();
      sctx.clip();
      sctx.drawImage(
        srcCanvas,
        targetX - spriteW / 2,
        targetY - spriteH / 2,
        spriteW,
        spriteH,
        -spriteW / 2,
        -spriteH / 2,
        spriteW,
        spriteH
      );

      // Subtle tactile inner bevel
      sctx.strokeStyle = "rgba(255,255,255,0.28)";
      sctx.lineWidth = 2.0;
      sctx.stroke();
      sctx.restore();

      // Crisp dark outline so interlocking tabs read clearly on the whiteboard
      tracePiecePath(sctx, pieceW, pieceH, edges);
      sctx.strokeStyle = "rgba(15, 23, 42, 0.34)";
      sctx.lineWidth = 1.15;
      sctx.stroke();

      sctx.restore();

      pieces.push({
        id: idCounter,
        row: r,
        col: c,
        groupId: idCounter,
        targetX,
        targetY,
        x: targetX,
        y: targetY,
        rotation: randomRotate ? Math.floor(Math.random() * 4) : 0,
        animAngle: null,
        locked: false,
        hidden: false,
        isEdge,
        flash: 0,
        sprite,
        spriteW,
        spriteH,
        pieceW,
        pieceH,
        z: idCounter
      });

      idCounter++;
    }
  }

  // Distribute initially on whiteboard sorting wings
  scatterLoosePieces(pieces, boardWidth, boardHeight, pieceW, pieceH, false);

  return { pieces, pieceW, pieceH, boardCanvas: srcCanvas };
}

/**
 * Arranges all unlocked (or ungrouped loose) pieces neatly across the 4
 * whiteboard sorting areas so nothing piles up under the puzzle board.
 */
export function scatterLoosePieces(pieces, boardWidth, boardHeight, pieceW, pieceH, preserveClusters = true) {
  const zones = getWhiteboardZones(boardWidth, boardHeight);
  const cellW = pieceW * 1.48;
  const cellH = pieceH * 1.48;
  const slots = [];

  for (const zone of zones) {
    const padX = cellW * 0.58;
    const padY = cellH * 0.65;
    const cols = Math.max(1, Math.floor((zone.w - padX * 2) / cellW));
    const rows = Math.max(1, Math.floor((zone.h - padY * 2) / cellH));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        slots.push({
          x: zone.x + padX + c * cellW + cellW / 2,
          y: zone.y + padY + r * cellH + cellH / 2
        });
      }
    }
  }

  // Shuffle slots gently for initial scatter; keep ordered rows on Tidy
  if (!preserveClusters) {
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
  }

  // Group sizes so we don't break multi-piece clusters during Tidy
  const groupCounts = new Map();
  for (const p of pieces) {
    if (!p.locked) {
      groupCounts.set(p.groupId, (groupCounts.get(p.groupId) || 0) + 1);
    }
  }

  const loose = pieces.filter((p) => {
    if (p.locked) return false;
    if (preserveClusters && groupCounts.get(p.groupId) > 1) return false;
    return true;
  });

  // Sort by edge-first during tidy for effortless organizing!
  if (preserveClusters) {
    loose.sort((a, b) => Number(b.isEdge) - Number(a.isEdge) || a.row - b.row || a.col - b.col);
  }

  loose.forEach((p, idx) => {
    const slot = slots[idx % slots.length];
    const jitter = preserveClusters ? 0 : 3.5;
    p.x = slot.x + (Math.random() - 0.5) * jitter;
    p.y = slot.y + (Math.random() - 0.5) * jitter;
    p.z = idx;
  });
}

/**
 * Rotate all pieces sharing a groupId around the group's centroid by delta * 90 deg.
 */
export function rotateGroup(pieces, groupId, deltaSteps = 1) {
  const members = pieces.filter((p) => p.groupId === groupId && !p.locked);
  if (members.length === 0) return;

  if (members.length === 1) {
    const p = members[0];
    p.rotation = (p.rotation + deltaSteps + 4) % 4;
    return;
  }

  let cx = 0;
  let cy = 0;
  for (const p of members) {
    cx += p.x;
    cy += p.y;
  }
  cx /= members.length;
  cy /= members.length;

  const angle = (deltaSteps * Math.PI) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  for (const p of members) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    p.x = cx + dx * cos - dy * sin;
    p.y = cy + dx * sin + dy * cos;
    p.rotation = (p.rotation + deltaSteps + 4) % 4;
  }
}

/**
 * Given a released group, check if it snaps onto the board OR merges with an adjacent piece/group.
 * Returns { snappedToBoard: boolean, mergedNeighbor: boolean }
 */
export function trySnapGroup(pieces, groupId, pieceW, pieceH) {
  const snapTol = Math.min(pieceW, pieceH) * 0.44;
  const groupPieces = pieces.filter((p) => p.groupId === groupId && !p.locked);
  if (groupPieces.length === 0) return { snappedToBoard: false, mergedNeighbor: false };

  // 1) Check board lock (requires upright 0° rotation)
  for (const p of groupPieces) {
    if (p.rotation !== 0) continue;
    const dist = Math.hypot(p.x - p.targetX, p.y - p.targetY);
    if (dist <= snapTol) {
      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      for (const m of groupPieces) {
        m.x += dx;
        m.y += dy;
        m.locked = true;
        m.rotation = 0;
        m.flash = 0.85;
      }
      return { snappedToBoard: true, mergedNeighbor: false };
    }
  }

  // 2) Check neighbor snapping (any unlocked piece in a different group with matching rotation)
  // Build fast lookup map by "r,c"
  const byCoord = new Map();
  for (const other of pieces) {
    if (!other.hidden) {
      byCoord.set(`${other.row},${other.col}`, other);
    }
  }

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  let mergedAny = false;
  for (const p of groupPieces) {
    const rotRad = (p.rotation * Math.PI) / 2;
    const cos = Math.cos(rotRad);
    const sin = Math.sin(rotRad);

    for (const [dr, dc] of dirs) {
      const neighbor = byCoord.get(`${p.row + dr},${p.col + dc}`);
      if (!neighbor || neighbor.groupId === groupId) continue;
      if (neighbor.rotation !== p.rotation) continue;

      // Expected offset from p to neighbor in current rotated frame
      const rawDx = dc * pieceW;
      const rawDy = dr * pieceH;
      const expDx = rawDx * cos - rawDy * sin;
      const expDy = rawDx * sin + rawDy * cos;

      const expectedX = p.x + expDx;
      const expectedY = p.y + expDy;
      const dist = Math.hypot(neighbor.x - expectedX, neighbor.y - expectedY);

      if (dist <= snapTol) {
        const alignDx = neighbor.x - expectedX;
        const alignDy = neighbor.y - expectedY;

        if (neighbor.locked) {
          // Lock our group directly onto the board next to the locked neighbor
          for (const m of groupPieces) {
            m.x += alignDx;
            m.y += alignDy;
            m.locked = true;
            m.rotation = 0;
            m.flash = 0.85;
          }
          return { snappedToBoard: true, mergedNeighbor: true };
        } else {
          // Merge groupId into neighbor's group
          const targetGroup = neighbor.groupId;
          for (const m of groupPieces) {
            m.x += alignDx;
            m.y += alignDy;
            m.groupId = targetGroup;
            m.flash = 0.55;
          }
          mergedAny = true;
          return { snappedToBoard: false, mergedNeighbor: mergedAny };
        }
      }
    }
  }

  return { snappedToBoard: false, mergedNeighbor: false };
}
