/**
 * Continuous local microphone listener using the Web Speech API.
 * Detects "computa, please fix milo" and close speech-to-text variations.
 */
export class VoiceCommandListener {
  constructor({ matchers, onStatus, onTranscript, onTrigger }) {
    this.matchers = matchers || [];
    this.onStatus = onStatus || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.onTrigger = onTrigger || (() => {});

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.isSupported = Boolean(SpeechRecognition);
    this.enabled = false;
    this.recognition = null;
    this.hasTriggered = false;
    this.restartTimer = null;

    if (this.isSupported) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = "en-US";
      this.bindEvents();
    }
  }

  bindEvents() {
    this.recognition.onstart = () => {
      if (this.enabled) {
        this.onStatus("listening", "Listening for “computa, please fix milo”…");
      }
    };

    this.recognition.onresult = (event) => {
      if (!this.enabled || this.hasTriggered) return;

      let combinedTranscript = "";
      for (let i = Math.max(0, event.resultIndex - 2); i < event.results.length; i++) {
        combinedTranscript += " " + event.results[i][0].transcript;
      }

      const cleaned = combinedTranscript
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (cleaned) {
        const preview = cleaned.length > 52 ? "…" + cleaned.slice(-52) : cleaned;
        this.onTranscript(`Heard: “${preview}”`);
      }

      const matched = this.matchers.some((regex) => regex.test(cleaned));
      if (matched) {
        this.hasTriggered = true;
        this.onStatus("triggered", "Command recognized: Fixing Milo!");
        this.onTrigger(cleaned);
      }
    };

    this.recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        this.enabled = false;
        this.onStatus("error", "Microphone access blocked. Allow mic access in browser settings.");
      } else if (event.error === "no-speech" || event.error === "aborted") {
        // Benign pause/timeout — auto-restart handles this smoothly
      } else {
        this.onStatus("error", `Mic issue: ${event.error}`);
      }
    };

    this.recognition.onend = () => {
      if (this.enabled && !this.hasTriggered) {
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          if (this.enabled && !this.hasTriggered) {
            try {
              this.recognition.start();
            } catch {
              // Ignore invalid state race
            }
          }
        }, 250);
      } else if (!this.hasTriggered) {
        this.onStatus("off", "Mic off");
      }
    };
  }

  resetTrigger() {
    this.hasTriggered = false;
    if (this.enabled) {
      try {
        this.recognition.start();
      } catch {
        // Already running
      }
    }
  }

  start() {
    if (!this.isSupported) {
      this.onStatus(
        "unsupported",
        "Voice commands need Chrome or Edge. Use the menu’s “Fix Milo” button anytime."
      );
      return false;
    }
    this.enabled = true;
    this.hasTriggered = false;
    try {
      this.recognition.start();
    } catch {
      // Already running
    }
    this.onStatus("listening", "Listening for “computa, please fix milo”…");
    return true;
  }

  stop() {
    this.enabled = false;
    clearTimeout(this.restartTimer);
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore
      }
    }
    this.onStatus("off", "Mic off");
  }

  toggle() {
    if (this.enabled) {
      this.stop();
      return false;
    }
    return this.start();
  }
}
