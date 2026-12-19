import { CONFIG } from "../config.js";
import { SoundEngine } from "./audio.js";
import { ConfettiLauncher } from "./confetti.js";
import { VoiceCommandListener } from "./voice.js";
import { WaveSolver } from "./solver.js";
import {
  buildPuzzle,
  getWhiteboardZones,
  getWorkspaceBounds,
  rotateGroup,
  scatterLoosePieces,
  trySnapGroup
} from "./puzzle.js";

const STORAGE_PREFIX = "milo_puzzle_save_v1_";

class PuzzleApp {
  constructor() {
    this.canvas = document.getElementById("puzzleCanvas");
    this.ctx = this.canvas.getContext("2d");
    this.confetti = new ConfettiLauncher(document.getElementById("confettiCanvas"));
    this.sound = new SoundEngine();
    this.solver = new WaveSolver();

    this.cols = CONFIG.cols;
    this.rows = CONFIG.rows;
    this.boardWidth = CONFIG.boardWidth;
    this.boardHeight = CONFIG.boardHeight;

    this.image = null;
    this.boardCanvas = null;
    this.pieces = [];
    this.pieceW = 40;
    this.pieceH = 48;
    this.maxZ = 1000;

    // Camera state (world coords -> screen coords)
    this.camera = {
      x: this.boardWidth / 2,
      y: this.boardHeight / 2,
      zoom: 0.42
    };
    this.cameraAnim = null;

    // Interaction state
    this.draggingGroup = null;
    this.dragLastWorld = null;
    this.activeGroup = null; // last clicked/held group for R key rotation
    this.isPanning = false;
    this.spaceDown = false;
    this.panLastScreen = null;
    this.pointerMoved = false;

    // Visual modes
    this.edgesOnly = false;
    this.showGhost = false;
    this.solved = false;
    this.solvedMethod = "Hand-solved";

    // Timer
    this.elapsedSeconds = 0;
    this.timerInterval = null;
    this.autosaveTimer = null;

    // Code reveal state
    this.codeRevealed = !CONFIG.prize.requireClickToReveal;

    // UI elements
    this.ui = {
      appTitle: document.getElementById("appTitle"),
      progressText: document.getElementById("progressText"),
      timerText: document.getElementById("timerText"),
      micBtn: document.getElementById("micBtn"),
      micLabel: document.getElementById("micLabel"),
      edgesBtn: document.getElementById("edgesBtn"),
      ghostBtn: document.getElementById("ghostBtn"),
      refBtn: document.getElementById("refBtn"),
      tidyBtn: document.getElementById("tidyBtn"),
      fitBtn: document.getElementById("fitBtn"),
      soundBtn: document.getElementById("soundBtn"),
      soundOnIcon: document.getElementById("soundOnIcon"),
      soundOffIcon: document.getElementById("soundOffIcon"),
      menuBtn: document.getElementById("menuBtn"),
      menuDropdown: document.getElementById("menuDropdown"),
      presetButtons: document.getElementById("presetButtons"),
      magicSolveBtn: document.getElementById("magicSolveBtn"),
      rotateHelpBtn: document.getElementById("rotateHelpBtn"),
      resetPuzzleBtn: document.getElementById("resetPuzzleBtn"),
      refCard: document.getElementById("refCard"),
      refImg: document.getElementById("refImg"),
      closeRefBtn: document.getElementById("closeRefBtn"),
      voiceToast: document.getElementById("voiceToast"),
      loadingOverlay: document.getElementById("loadingOverlay"),
      prizeModal: document.getElementById("prizeModal"),
      prizeHeading: document.getElementById("prizeHeading"),
      prizeMessage: document.getElementById("prizeMessage"),
      prizeTimeStat: document.getElementById("prizeTimeStat"),
      prizeMethodStat: document.getElementById("prizeMethodStat"),
      codeLabel: document.getElementById("codeLabel"),
      codeRevealBtn: document.getElementById("codeRevealBtn"),
      codeText: document.getElementById("codeText"),
      codeMaskHint: document.getElementById("codeMaskHint"),
      copyCodeBtn: document.getElementById("copyCodeBtn"),
      redeemNote: document.getElementById("redeemNote"),
      closePrizeBtn: document.getElementById("closePrizeBtn")
    };

    this.voiceToastTimer = null;

    this.voice = new VoiceCommandListener({
      matchers: CONFIG.voiceMatchers,
      onStatus: (state, message) => this.handleVoiceStatus(state, message),
      onTranscript: (text) => this.showToast(text, 2200),
      onTrigger: () => this.triggerMagicSolve("Fixed by “computa”")
    });

    this.init();
  }

  async init() {
    document.title = CONFIG.title;
    this.ui.appTitle.textContent = CONFIG.title;
    this.ui.refImg.src = CONFIG.imageSrc;

    this.buildPresetMenu();
    this.bindUI();
    this.bindCanvasEvents();
    this.makeRefCardDraggable();
    this.resizeCanvas();

    window.addEventListener("resize", () => {
      this.resizeCanvas();
      this.confetti.resize();
    });

    try {
      this.image = await this.loadImage(CONFIG.imageSrc);
      await this.startNewOrRestoredPuzzle(true);
      this.startTimer();
      requestAnimationFrame((now) => this.render(now));
    } catch (err) {
      console.error(err);
      this.ui.loadingOverlay.querySelector(".loading-title").textContent =
        "Could not load assets/milo.jpg";
      this.ui.loadingOverlay.querySelector(".loading-sub").textContent =
        "Run via a local server (python3 -m http.server 8000) and check assets/milo.jpg.";
    }
  }

  loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  storageKey() {
    return `${STORAGE_PREFIX}${this.cols}x${this.rows}`;
  }

  buildPresetMenu() {
    this.ui.presetButtons.innerHTML = "";
    for (const preset of CONFIG.presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dropdown-item";
      if (preset.cols === this.cols && preset.rows === this.rows) {
        btn.classList.add("selected");
      }
      btn.textContent = preset.label;
      btn.addEventListener("click", async () => {
        this.ui.menuDropdown.classList.add("hidden");
        if (preset.cols === this.cols && preset.rows === this.rows) return;
        this.cols = preset.cols;
        this.rows = preset.rows;
        this.buildPresetMenu();
        this.ui.loadingOverlay.classList.remove("fade-out");
        this.ui.loadingOverlay.classList.remove("hidden");
        await new Promise((r) => setTimeout(r, 40));
        await this.startNewOrRestoredPuzzle(true);
      });
      this.ui.presetButtons.appendChild(btn);
    }
  }

  async startNewOrRestoredPuzzle(tryRestore) {
    this.solver.stop();
    this.solved = false;
    this.draggingGroup = null;
    this.activeGroup = null;
    this.ui.prizeModal.classList.add("hidden");
    this.voice.resetTrigger();

    const loadingTitle = this.ui.loadingOverlay.querySelector(".loading-title");
    loadingTitle.textContent = `Slicing Milo into ${(this.cols * this.rows).toLocaleString()} pieces…`;

    // Yield a frame so the loading overlay renders cleanly before slicing 1000 sprites
    await new Promise((r) => setTimeout(r, 30));

    const built = buildPuzzle({
      image: this.image,
      cols: this.cols,
      rows: this.rows,
      boardWidth: this.boardWidth,
      boardHeight: this.boardHeight,
      randomRotate: CONFIG.randomRotateOnStart
    });

    this.pieces = built.pieces;
    this.pieceW = built.pieceW;
    this.pieceH = built.pieceH;
    this.boardCanvas = built.boardCanvas;
    this.maxZ = this.pieces.length + 10;
    this.elapsedSeconds = 0;

    if (tryRestore) {
      this.restoreProgress();
    }

    this.applyEdgesFilter();
    this.updateProgressUI();
    this.fitWorkspaceToScreen(false);

    this.ui.loadingOverlay.classList.add("fade-out");
    setTimeout(() => this.ui.loadingOverlay.classList.add("hidden"), 350);
  }

  saveProgress() {
    if (this.solver.active) return;
    try {
      const payload = {
        elapsedSeconds: this.elapsedSeconds,
        solved: this.solved,
        solvedMethod: this.solvedMethod,
        pieces: this.pieces.map((p) => [
          Math.round(p.x * 10) / 10,
          Math.round(p.y * 10) / 10,
          p.rotation,
          p.groupId,
          p.locked ? 1 : 0
        ])
      };
      localStorage.setItem(this.storageKey(), JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  scheduleSave() {
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => this.saveProgress(), 400);
  }

  restoreProgress() {
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.pieces) || data.pieces.length !== this.pieces.length) {
        return;
      }
      data.pieces.forEach((arr, i) => {
        const p = this.pieces[i];
        p.x = arr[0];
        p.y = arr[1];
        p.rotation = arr[2] || 0;
        p.groupId = arr[3];
        p.locked = Boolean(arr[4]);
      });
      this.elapsedSeconds = Number(data.elapsedSeconds) || 0;
      this.solved = Boolean(data.solved);
      this.solvedMethod = data.solvedMethod || "Hand-solved";
      this.updateTimerUI();
    } catch {
      // Ignore corrupt save
    }
  }

  bindUI() {
    this.ui.micBtn.addEventListener("click", () => {
      this.sound.ensureContext();
      this.voice.toggle();
    });

    this.ui.edgesBtn.addEventListener("click", () => {
      this.edgesOnly = !this.edgesOnly;
      this.ui.edgesBtn.classList.toggle("active", this.edgesOnly);
      this.applyEdgesFilter();
    });

    this.ui.ghostBtn.addEventListener("click", () => {
      this.showGhost = !this.showGhost;
      this.ui.ghostBtn.classList.toggle("active", this.showGhost);
    });

    this.ui.refBtn.addEventListener("click", () => {
      const visible = this.ui.refCard.classList.toggle("hidden") === false;
      this.ui.refBtn.classList.toggle("active", visible);
    });

    this.ui.closeRefBtn.addEventListener("click", () => {
      this.ui.refCard.classList.add("hidden");
      this.ui.refBtn.classList.remove("active");
    });

    this.ui.tidyBtn.addEventListener("click", () => {
      if (this.solver.active) return;
      scatterLoosePieces(
        this.pieces,
        this.boardWidth,
        this.boardHeight,
        this.pieceW,
        this.pieceH,
        true
      );
      this.sound.playRotate();
      this.scheduleSave();
      this.fitWorkspaceToScreen(true);
      this.showToast("Organized loose pieces onto the whiteboard wings", 1800);
    });

    this.ui.fitBtn.addEventListener("click", () => this.fitWorkspaceToScreen(true));

    this.ui.soundBtn.addEventListener("click", () => {
      const next = !this.sound.enabled;
      this.sound.setEnabled(next);
      this.ui.soundBtn.classList.toggle("active", next);
      this.ui.soundOnIcon.classList.toggle("hidden", !next);
      this.ui.soundOffIcon.classList.toggle("hidden", next);
    });

    this.ui.menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.ui.menuDropdown.classList.toggle("hidden");
    });

    document.addEventListener("click", (e) => {
      if (!this.ui.menuDropdown.contains(e.target) && e.target !== this.ui.menuBtn) {
        this.ui.menuDropdown.classList.add("hidden");
      }
    });

    this.ui.magicSolveBtn.addEventListener("click", () => {
      this.ui.menuDropdown.classList.add("hidden");
      this.triggerMagicSolve("Fixed by “computa”");
    });

    this.ui.rotateHelpBtn.addEventListener("click", () => {
      this.ui.menuDropdown.classList.add("hidden");
      if (this.activeGroup !== null) {
        rotateGroup(this.pieces, this.activeGroup, 1);
        this.sound.playRotate();
        this.scheduleSave();
      } else {
        this.showToast("Click or drag a piece, then press R or Right-Click to rotate.", 2500);
      }
    });

    this.ui.resetPuzzleBtn.addEventListener("click", async () => {
      this.ui.menuDropdown.classList.add("hidden");
      localStorage.removeItem(this.storageKey());
      this.ui.loadingOverlay.classList.remove("fade-out");
      this.ui.loadingOverlay.classList.remove("hidden");
      await new Promise((r) => setTimeout(r, 30));
      await this.startNewOrRestoredPuzzle(false);
    });

    // Prize modal actions
    this.ui.codeRevealBtn.addEventListener("click", () => {
      this.codeRevealed = true;
      this.renderCodeBox();
    });

    this.ui.copyCodeBtn.addEventListener("click", async () => {
      const code = CONFIG.prize.code;
      try {
        await navigator.clipboard.writeText(code);
        this.ui.copyCodeBtn.textContent = "Copied!";
      } catch {
        // Fallback
        const ta = document.createElement("textarea");
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        this.ui.copyCodeBtn.textContent = "Copied!";
      }
      setTimeout(() => {
        this.ui.copyCodeBtn.textContent = "Copy Code";
      }, 2000);
    });

    this.ui.closePrizeBtn.addEventListener("click", () => {
      this.ui.prizeModal.classList.add("hidden");
      this.fitBoardToScreen(true);
    });
  }

  bindCanvasEvents() {
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener("pointerdown", (e) => {
      this.sound.ensureContext();
      this.canvas.setPointerCapture(e.pointerId);
      const screen = { x: e.clientX, y: e.clientY };
      const world = this.screenToWorld(screen.x, screen.y);
      this.pointerMoved = false;

      if (this.solver.active) return;

      // Middle click or Space+drag pans the camera
      if (e.button === 1 || this.spaceDown) {
        this.isPanning = true;
        this.panLastScreen = screen;
        this.canvas.classList.add("panning");
        return;
      }

      const hit = this.pickPiece(world.x, world.y);

      // Right-click rotates the hit piece/group (or pans if empty space)
      if (e.button === 2) {
        if (hit && !hit.locked) {
          this.bringGroupToFront(hit.groupId);
          this.activeGroup = hit.groupId;
          rotateGroup(this.pieces, hit.groupId, 1);
          this.sound.playRotate();
          const res = trySnapGroup(this.pieces, hit.groupId, this.pieceW, this.pieceH);
          if (res.snappedToBoard) {
            this.sound.playLock();
            this.checkSolved();
          } else if (res.mergedNeighbor) {
            this.sound.playSnap();
          }
          this.updateProgressUI();
          this.scheduleSave();
        } else {
          this.isPanning = true;
          this.panLastScreen = screen;
          this.canvas.classList.add("panning");
        }
        return;
      }

      if (hit && !hit.locked) {
        this.draggingGroup = hit.groupId;
        this.activeGroup = hit.groupId;
        this.dragLastWorld = world;
        this.bringGroupToFront(hit.groupId);
        this.canvas.classList.add("dragging");
      } else {
        // Dragging empty whiteboard pans smoothly
        this.isPanning = true;
        this.panLastScreen = screen;
        this.canvas.classList.add("panning");
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.isPanning && this.panLastScreen) {
        const dx = e.clientX - this.panLastScreen.x;
        const dy = e.clientY - this.panLastScreen.y;
        this.camera.x -= dx / this.camera.zoom;
        this.camera.y -= dy / this.camera.zoom;
        this.panLastScreen = { x: e.clientX, y: e.clientY };
        this.cameraAnim = null;
        return;
      }

      if (this.draggingGroup !== null && this.dragLastWorld) {
        const world = this.screenToWorld(e.clientX, e.clientY);
        const dx = world.x - this.dragLastWorld.x;
        const dy = world.y - this.dragLastWorld.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          this.pointerMoved = true;
        }
        for (const p of this.pieces) {
          if (p.groupId === this.draggingGroup && !p.locked) {
            p.x += dx;
            p.y += dy;
          }
        }
        this.dragLastWorld = world;
      }
    });

    const endPointer = () => {
      if (this.isPanning) {
        this.isPanning = false;
        this.panLastScreen = null;
        this.canvas.classList.remove("panning");
      }
      if (this.draggingGroup !== null) {
        const gId = this.draggingGroup;
        this.draggingGroup = null;
        this.dragLastWorld = null;
        this.canvas.classList.remove("dragging");

        const res = trySnapGroup(this.pieces, gId, this.pieceW, this.pieceH);
        if (res.snappedToBoard) {
          this.sound.playLock();
          this.checkSolved();
        } else if (res.mergedNeighbor) {
          this.sound.playSnap();
        }
        this.updateProgressUI();
        this.scheduleSave();
      }
    };

    this.canvas.addEventListener("pointerup", endPointer);
    this.canvas.addEventListener("pointercancel", endPointer);

    // Cursor-centered zoom with scroll wheel / trackpad pinch
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.cameraAnim = null;
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const before = this.screenToWorld(e.clientX, e.clientY);
        this.camera.zoom = Math.max(0.14, Math.min(3.0, this.camera.zoom * factor));
        const after = this.screenToWorld(e.clientX, e.clientY);
        this.camera.x += before.x - after.x;
        this.camera.y += before.y - after.y;
      },
      { passive: false }
    );

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && document.activeElement.tagName !== "BUTTON") {
        this.spaceDown = true;
        e.preventDefault();
      }
      if (e.key === "r" || e.key === "R" || e.key === "e" || e.key === "E") {
        const target = this.draggingGroup !== null ? this.draggingGroup : this.activeGroup;
        if (target !== null && !this.solver.active) {
          rotateGroup(this.pieces, target, 1);
          this.sound.playRotate();
          this.scheduleSave();
        }
      }
      if (e.key === "q" || e.key === "Q") {
        const target = this.draggingGroup !== null ? this.draggingGroup : this.activeGroup;
        if (target !== null && !this.solver.active) {
          rotateGroup(this.pieces, target, -1);
          this.sound.playRotate();
          this.scheduleSave();
        }
      }
      if (e.key === "f" || e.key === "F") {
        this.fitWorkspaceToScreen(true);
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        this.spaceDown = false;
      }
    });
  }

  makeRefCardDraggable() {
    const header = this.ui.refCard.querySelector(".ref-header");
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let initLeft = 0;
    let initTop = 0;

    header.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      const rect = this.ui.refCard.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      initLeft = rect.left;
      initTop = rect.top;
      this.ui.refCard.style.right = "auto";
      this.ui.refCard.style.bottom = "auto";
      this.ui.refCard.style.left = `${initLeft}px`;
      this.ui.refCard.style.top = `${initTop}px`;
      header.setPointerCapture(e.pointerId);
    });

    header.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      this.ui.refCard.style.left = `${initLeft + (e.clientX - startX)}px`;
      this.ui.refCard.style.top = `${initTop + (e.clientY - startY)}px`;
    });

    header.addEventListener("pointerup", () => {
      dragging = false;
    });
  }

  resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - window.innerWidth / 2) / this.camera.zoom + this.camera.x,
      y: (sy - window.innerHeight / 2) / this.camera.zoom + this.camera.y
    };
  }

  fitWorkspaceToScreen(animate = true) {
    const bounds = getWorkspaceBounds(this.boardWidth, this.boardHeight);
    const totalW = bounds.maxX - bounds.minX;
    const totalH = bounds.maxY - bounds.minY;
    const padX = 48;
    const padY = 120;
    const targetZoom = Math.min(
      (window.innerWidth - padX) / totalW,
      (window.innerHeight - padY) / totalH
    );
    const targetX = (bounds.minX + bounds.maxX) / 2;
    const targetY = (bounds.minY + bounds.maxY) / 2;

    if (animate) {
      this.animateCameraTo(targetX, targetY, targetZoom, 550);
    } else {
      this.camera.x = targetX;
      this.camera.y = targetY;
      this.camera.zoom = targetZoom;
    }
  }

  fitBoardToScreen(animate = true) {
    const targetZoom = Math.min(
      (window.innerWidth - 120) / this.boardWidth,
      (window.innerHeight - 160) / this.boardHeight
    );
    const targetX = this.boardWidth / 2;
    const targetY = this.boardHeight / 2;

    if (animate) {
      this.animateCameraTo(targetX, targetY, targetZoom, 900);
    } else {
      this.camera.x = targetX;
      this.camera.y = targetY;
      this.camera.zoom = targetZoom;
    }
  }

  animateCameraTo(x, y, zoom, durationMs) {
    this.cameraAnim = {
      startTime: performance.now(),
      duration: durationMs,
      fromX: this.camera.x,
      fromY: this.camera.y,
      fromZoom: this.camera.zoom,
      toX: x,
      toY: y,
      toZoom: zoom
    };
  }

  bringGroupToFront(groupId) {
    this.maxZ += 2;
    for (const p of this.pieces) {
      if (p.groupId === groupId && !p.locked) {
        p.z = this.maxZ;
      }
    }
  }

  pickPiece(wx, wy) {
    const sorted = this.pieces
      .filter((p) => !p.hidden && !p.locked)
      .sort((a, b) => b.z - a.z);

    const halfW = this.pieceW * 0.56;
    const halfH = this.pieceH * 0.56;

    for (const p of sorted) {
      const dx = wx - p.x;
      const dy = wy - p.y;
      const isRotated90 = p.rotation % 2 === 1;
      const hw = isRotated90 ? halfH : halfW;
      const hh = isRotated90 ? halfW : halfH;
      if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) {
        return p;
      }
    }
    return null;
  }

  applyEdgesFilter() {
    for (const p of this.pieces) {
      p.hidden = this.edgesOnly && !p.locked && !p.isEdge;
    }
  }

  handleVoiceStatus(state, message) {
    this.ui.micBtn.classList.remove("listening", "triggered");
    if (state === "listening") {
      this.ui.micBtn.classList.add("listening");
      this.ui.micLabel.textContent = "Listening…";
      this.showToast(message, 3200);
    } else if (state === "triggered") {
      this.ui.micBtn.classList.add("triggered");
      this.ui.micLabel.textContent = "Fixing Milo!";
      this.showToast(message, 3200);
    } else if (state === "unsupported" || state === "error") {
      this.ui.micLabel.textContent = "Mic Off";
      this.showToast(message, 4500);
    } else {
      this.ui.micLabel.textContent = "Mic Off";
    }
  }

  showToast(text, ms = 2500) {
    this.ui.voiceToast.textContent = text;
    this.ui.voiceToast.classList.remove("hidden");
    clearTimeout(this.voiceToastTimer);
    this.voiceToastTimer = setTimeout(() => {
      this.ui.voiceToast.classList.add("hidden");
    }, ms);
  }

  triggerMagicSolve(methodLabel = "Fixed by “computa”") {
    if (this.solver.active || this.solved) {
      if (this.solved) this.openPrizeModal();
      return;
    }

    this.sound.playVoiceTrigger();
    this.edgesOnly = false;
    this.ui.edgesBtn.classList.remove("active");
    this.applyEdgesFilter();
    this.draggingGroup = null;
    this.solvedMethod = methodLabel;

    // Smoothly frame the board so the wave animation looks cinematic
    this.fitBoardToScreen(true);

    this.solver.start({
      pieces: this.pieces,
      boardWidth: this.boardWidth,
      boardHeight: this.boardHeight,
      focalPoint: CONFIG.miloFaceCenter,
      durationMs: CONFIG.solveAnimationDurationMs,
      onProgress: (progress) => {
        this.sound.playWaveTick(progress);
        this.updateProgressUI();
      },
      onComplete: () => {
        this.solved = true;
        this.ui.micBtn.classList.remove("triggered");
        this.ui.micLabel.textContent = this.voice.enabled ? "Listening…" : "Mic Off";
        this.updateProgressUI();
        this.saveProgress();
        this.celebrateAndReveal();
      }
    });
  }

  checkSolved() {
    const lockedCount = this.pieces.filter((p) => p.locked).length;
    if (lockedCount === this.pieces.length && !this.solved) {
      this.solved = true;
      this.solvedMethod = "Hand-solved";
      this.saveProgress();
      this.celebrateAndReveal();
    }
  }

  celebrateAndReveal() {
    this.sound.playVictory();
    this.confetti.burst(180);
    setTimeout(() => this.confetti.burst(120), 650);
    setTimeout(() => this.openPrizeModal(), 850);
  }

  openPrizeModal() {
    this.ui.prizeHeading.textContent = CONFIG.prize.heading;
    this.ui.prizeMessage.textContent = CONFIG.prize.message || "";
    this.ui.prizeMessage.classList.toggle("hidden", !CONFIG.prize.message);
    this.ui.prizeTimeStat.textContent = `Time: ${this.formatTime(this.elapsedSeconds)}`;
    this.ui.prizeMethodStat.textContent = this.solvedMethod;
    this.ui.codeLabel.textContent = CONFIG.prize.codeLabel;
    this.ui.redeemNote.textContent = CONFIG.prize.redeemNote || "";
    this.renderCodeBox();
    this.ui.prizeModal.classList.remove("hidden");
  }

  renderCodeBox() {
    if (this.codeRevealed) {
      this.ui.codeText.textContent = CONFIG.prize.code;
      this.ui.codeRevealBtn.classList.remove("masked");
      this.ui.codeRevealBtn.classList.add("revealed");
    } else {
      this.ui.codeText.textContent = "••••-••••-••••-••••";
      this.ui.codeRevealBtn.classList.add("masked");
      this.ui.codeRevealBtn.classList.remove("revealed");
    }
  }

  updateProgressUI() {
    const locked = this.pieces.filter((p) => p.locked).length;
    this.ui.progressText.textContent = `${locked.toLocaleString()} / ${this.pieces.length.toLocaleString()}`;
  }

  formatTime(sec) {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins % 60).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  updateTimerUI() {
    this.ui.timerText.textContent = this.formatTime(this.elapsedSeconds);
  }

  startTimer() {
    clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      if (!this.solved && !this.solver.active) {
        this.elapsedSeconds++;
        this.updateTimerUI();
      }
    }, 1000);
  }

  render(now) {
    // Update camera animation if running
    if (this.cameraAnim) {
      const tRaw = Math.min(1, (now - this.cameraAnim.startTime) / this.cameraAnim.duration);
      const t = 1 - Math.pow(1 - tRaw, 3);
      this.camera.x = this.cameraAnim.fromX + (this.cameraAnim.toX - this.cameraAnim.fromX) * t;
      this.camera.y = this.cameraAnim.fromY + (this.cameraAnim.toY - this.cameraAnim.fromY) * t;
      this.camera.zoom =
        this.cameraAnim.fromZoom + (this.cameraAnim.toZoom - this.cameraAnim.fromZoom) * t;
      if (tRaw >= 1) this.cameraAnim = null;
    }

    // Update sequential wave solver
    if (this.solver.active) {
      this.solver.update(now);
    }

    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Crisp matte whiteboard background
    ctx.fillStyle = "#f4f6f9";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // Subtle whiteboard dot grid
    this.drawDotGrid(ctx);

    // Whiteboard sorting area mats
    this.drawSortingZones(ctx);

    // Central puzzle board mat
    this.drawPuzzleBoard(ctx);

    if (this.solved && !this.solver.active) {
      // Seamless completed portrait of Milo!
      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.2)";
      ctx.shadowBlur = 32;
      ctx.drawImage(this.boardCanvas, 0, 0, this.boardWidth, this.boardHeight);
      ctx.restore();
    } else {
      // Draw locked pieces first, then loose pieces sorted by z-order
      const locked = [];
      const loose = [];
      for (const p of this.pieces) {
        if (p.hidden) continue;
        if (p.locked) locked.push(p);
        else loose.push(p);
      }

      loose.sort((a, b) => a.z - b.z);

      for (const p of locked) this.drawPiece(ctx, p);
      for (const p of loose) this.drawPiece(ctx, p);
    }

    ctx.restore();
    requestAnimationFrame((next) => this.render(next));
  }

  drawDotGrid(ctx) {
    const step = 120;
    const bounds = getWorkspaceBounds(this.boardWidth, this.boardHeight);
    ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
    for (let x = Math.floor(bounds.minX / step) * step; x <= bounds.maxX; x += step) {
      for (let y = Math.floor(bounds.minY / step) * step; y <= bounds.maxY; y += step) {
        ctx.fillRect(x - 2, y - 2, 4, 4);
      }
    }
  }

  drawSortingZones(ctx) {
    const zones = getWhiteboardZones(this.boardWidth, this.boardHeight);
    for (const z of zones) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.roundRect(z.x, z.y, z.w, z.h, 24);
      ctx.fill();
      ctx.stroke();

      // Subtle zone heading label
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(100, 116, 139, 0.65)";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(z.label, z.x + 28, z.y + 38);
      ctx.restore();
    }
  }

  drawPuzzleBoard(ctx) {
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
    ctx.shadowBlur = 38;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(-14, -14, this.boardWidth + 28, this.boardHeight + 28, 16);
    ctx.fill();
    ctx.restore();

    // Inner mat recess
    ctx.fillStyle = "#e8edf3";
    ctx.fillRect(0, 0, this.boardWidth, this.boardHeight);

    if (this.showGhost && this.boardCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.drawImage(this.boardCanvas, 0, 0, this.boardWidth, this.boardHeight);
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(0, 0, this.boardWidth, this.boardHeight);
  }

  drawPiece(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const angle = p.animAngle !== null ? p.animAngle : (p.rotation * Math.PI) / 2;
    if (angle !== 0) {
      ctx.rotate(angle);
    }

    if (!p.locked && this.draggingGroup === p.groupId) {
      ctx.shadowColor = "rgba(15, 23, 42, 0.26)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
    }

    ctx.drawImage(p.sprite, -p.spriteW / 2, -p.spriteH / 2);

    // Golden shimmer fade after snapping or auto-solving
    if (p.flash > 0.01) {
      ctx.fillStyle = `rgba(250, 204, 21, ${p.flash * 0.42})`;
      ctx.fillRect(-p.pieceW / 2, -p.pieceH / 2, p.pieceW, p.pieceH);
      p.flash *= 0.88;
    } else {
      p.flash = 0;
    }

    ctx.restore();
  }
}

new PuzzleApp();
