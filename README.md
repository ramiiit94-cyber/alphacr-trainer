# AlphaCr v2 Turbo Trainer

Public GitHub Actions trainer for AlphaCr v2 (uses unlimited free Actions minutes on public repos).

## Schedule & Power
- Runs automatically **every 6 hours** (`0 */6 * * *`) — 4 runs/day.
- Trains **300 self-play matches** per run (configurable via manual **Run workflow**).
- Runs a **120-match swapped-side A/B benchmark** (60 ten-over + 60 twenty-over).
- Queues overlapping runs safely via `concurrency` (`cancel-in-progress: false`).
- Automatically commits winning weights (`alphacr_w.json`) here and syncs both `alphacr_w.json` and `public/alphacr_w.json` to your private game repo.

## Setup Secrets (Settings -> Secrets and variables -> Actions)
1. `GAME_REPO` — your private game repo in `owner/repo` format (e.g. `ramiiit94-cyber/your-game-repo`)
2. `GAME_REPO_TOKEN` — Fine-grained Personal Access Token with **Contents: Read and write** permission on your private game repo.
