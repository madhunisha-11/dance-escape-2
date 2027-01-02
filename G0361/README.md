# G0361 — Dance Escape (Level 1 Test Log)

Single-screen 2D rhythm puzzle built with HTML5 Canvas (`960 × 540`) and vanilla JavaScript.

## Level 1 Training Layout
- Untimed training room introducing movement sequences to unlock the exit door.
- Low-contrast studio background with high-contrast usable objects (door, lock nodes, dancer, sequence pads).
- Future side laser hazards are visible in an inactive (`OFF`) state.

## Controls
- **Keyboard:** `Arrow` keys or `WASD`
- **Pointer:** Click/tap the active sequence pad inside its canvas bounds
- **Reset:** `RETRY` button or `R` key

## Level 1 Test Matrix

| Check | Input | Expected / Code-Verified Result |
| --- | --- | --- |
| Fresh load & start | Open `index.html`, click `START` | Overlay hides; `DOOR 1`, `STEPS 0/4`, `SCORE 0`, `TIME 0.0s`, `COMBO 0`; `TRAINING ROOM • NO TIME PRESSURE` badge visible; pad 1 and lock node 1 are `selected`, others `idle`. |
| First hint | Observe first active pad, then press/click matching arrow | Bobbing `PRESS <arrow>` pill appears above pad 1 before the first correct move and disappears permanently after the first success (`firstSuccessDone = true`). |
| Incorrect action | Press any non-matching Arrow/WASD key | `WRONG ENTRY!` feedback and brief shake; `combo`, `playerAttempt`, `pendingActions`, and `stepIndex` reset to `0`; all pads and lock nodes restore from `resetValue`. |
| Restart (`RETRY` / `R`) | Click `RETRY` or press `R` mid-level | Clean reset to Door 1: held keys cleared, `score = 0`, `combo = 0`, `elapsedTime = 0.0s`, `steps = 0/4`, fresh sequence and interactive objects restored. |
| Complete winning sequence | Enter all 4 matching arrows in order | Each valid move marks its pad/lock node `completed` and advances the next to `selected`. After step 4, `doorOpening = true`, HUD freezes (`hudFrozen = true`), sliding door opens, and results overlay displays `DOOR 1 UNLOCKED!`, the completion reason, frozen stats, `RETRY`, and `NEXT DOOR`. |

## Environment Note
- Automated browser execution (`chrome_devtools` MCP) and `node` were not available in this session, so these checks were verified by code inspection. Please run a quick manual playthrough of `G0361/index.html` in a browser and confirm zero console errors before moving to Level 2.
