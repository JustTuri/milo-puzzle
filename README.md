# Milo's 1000-Piece Jigsaw Puzzle

A local, offline-ready HTML5 Canvas jigsaw puzzle web app featuring Milo, random initial piece rotations, generous whiteboard sorting areas around the board, smart neighbor/board snapping, a voice-triggered sequential solve animation, and a Riot Points gift code reveal.

## Setup & Run (Step by Step)

1. **Unzip** `milo-puzzle.zip` anywhere on your computer (for example, `Desktop/milo-puzzle`).
2. **Add your Riot Points code:**
   - Open `config.js` in any text editor (VS Code, Notepad, TextEdit).
   - Find `code: "YOUR-RIOT-POINTS-CODE-HERE"` and replace it with the real digital Riot Points code.
   - Optionally edit `message:` right above it (or set it to `""` to hide the note).
3. **Start a local web server** (required by browsers for ES modules and persistent microphone access):
   - Open a terminal / Command Prompt inside the `milo-puzzle` folder.
   - Run **one** of these commands:
     - **Python 3 (Mac/Linux):** `python3 -m http.server 8000`
     - **Python 3 (Windows):** `python -m http.server 8000`
     - **Node.js (alternative):** `npx serve .`
4. **Open in Chrome or Edge:**
   - Visit `http://localhost:8000` (or the URL printed by `npx serve`).
   - *(Chrome or Edge is recommended for the Web Speech API microphone listener.)*
5. **Enable the microphone:**
   - Click **Mic Off** in the top bar and select **Allow** when prompted.
   - Say **"computa, please fix milo"** to trigger the radial wave solve animation and reveal the Riot Points code.

## Controls

- **Drag:** Move a piece or connected cluster
- **R / E / Right-Click:** Rotate piece or cluster 90° clockwise
- **Q:** Rotate counter-clockwise
- **Scroll wheel / Pinch:** Zoom toward cursor
- **Space + Drag** (or drag empty whiteboard): Pan around the workspace
- **F / Fit:** Reset view to see the whole board and sorting wings
- **Edges:** Temporarily hide inner pieces to build the border first
- **Ghost:** Toggle a faded reference photo behind the board
- **Tidy:** Re-organize loose single pieces neatly onto the whiteboard sorting areas (keeps connected groups untouched)
- **Menu (⋮):** Switch between 1,000 / 100 / 24 pieces (handy for testing), trigger the manual **Fix Milo** fallback, or reset progress.
