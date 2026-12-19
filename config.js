/**
 * Easy configuration for Milo's 1000-Piece Jigsaw Puzzle
 * Edit the values below in any text editor before gifting!
 */
export const CONFIG = {
  // Title shown in the top bar and browser tab
  title: "Milo's 1000-Piece Puzzle",

  // Path to the puzzle image (relative to index.html)
  imageSrc: "assets/milo.jpg",

  // Puzzle dimensions (40 × 25 = 1,000 pieces)
  cols: 40,
  rows: 25,

  // Internal high-res board size (matches the 4:3 photo aspect ratio)
  boardWidth: 1600,
  boardHeight: 1200,

  // Start all loose pieces randomly rotated (0°, 90°, 180°, 270°)
  randomRotateOnStart: true,

  // Voice command settings
  voicePhraseDisplay: "",
  // Normalized trigger patterns (lowercase, punctuation stripped)
  // Designed to catch slight speech-to-text variations like "computer" or "mylow"
  voiceMatchers: [
    /(?:comput[ae]r?|compuda|puter).*(?:fix).*(?:milo|my\s*lo|mylow|mailo)/i,
    /(?:please\s+)?fix\s+(?:milo|my\s*lo|mylow|mailo)/i,
    /(?:comput[ae]r?|compuda).*(?:milo|my\s*lo|mylow|mailo)/i
  ],

  // Sequential solve animation duration (milliseconds)
  solveAnimationDurationMs: 5200,

  // Milo's face focal point (0–1 normalized) for the radial ripple solve wave
  miloFaceCenter: { x: 0.62, y: 0.34 },

  // Prize / Gift Card reveal shown when the puzzle is solved
  prize: {
    heading: "You Fixed Milo!",
    // Optional personal note shown above the Riot Points code (leave "" to hide)
    message: "You solved the puzzle! Here's a little gift for you.",
    codeLabel: "Digital Riot Points Code",
    // ---> REPLACE THIS WITH YOUR REAL RIOT POINTS CODE <---
    code: "RA-P3ZJGEDCBBER8PFV",
    redeemNote: "Redeem in the Riot Client: Store → Account → Redeem Codes",
    requireClickToReveal: true
  },

  // Difficulty presets available in the menu (useful for quick testing)
  presets: [
    { label: "1,000 Pieces (40×25)", cols: 40, rows: 25 },
    { label: "100 Pieces (10×10)", cols: 10, rows: 10 },
    { label: "24 Pieces (6×4 Test)", cols: 6, rows: 4 }
  ]
};
