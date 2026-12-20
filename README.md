# AlphaCr v3.0 Grandmaster Turbo Trainer

Runs unlimited free 4-core parallel AlphaZero-style self-play on GitHub Actions every 6 hours and auto-syncs promoted `alphacr_w.json` weights (`ver: 2, inDim: 42`, 100% compatible with your live game server) to your private game repo.

## What's Upgraded in v3.0
1. **Search-Guided Self-Play (`AC_SEARCH_FRAC=0.50`)**: 50% of training games run full 2-ball Expectimax lookahead (`lookahead: true`), distilling stronger search policies ($\pi_{\text{search}}$) into the neural heads.
2. **TD($\lambda = 0.72$) Value Targets**: Replaces noisy binary 0/1 match labels with backward TD($\lambda$) returns evaluated against the frozen champion Value head.
3. **Advantage-Weighted Regression (AWR)**: Reinforces high-advantage deliveries/shots even in lost matches and suppresses reckless moves even in won matches.
4. **Persistent Rolling Replay Buffer (`replay_buf.json.gz`)**: Cached across GitHub Actions runs via `actions/cache@v4` (50/50 fresh + replay mix) to eliminate catastrophic forgetting across phases.
5. **PFSP League + Hall of Fame (`hof/`)**: Trains against 40% self-play, 35% Champion/Hall-of-Fame snapshots, and 25% Rules sparring so AlphaCr never cycles or forgets how to beat earlier styles.
6. **Multi-Core `worker_threads` + AdamW + Cosine LR + Grad Clip + True Elo (`elo_history.json`)**: Uses all 4 GitHub Actions CPU cores for ~3x faster training & 160-match swapped-side A/B gating.

## Manual Run
```bash
node ac_cycle.js
# Or quick local verification:
AC_MATCHES=16 AC_BENCH=8 AC_RULES_BENCH=8 node ac_cycle.js
```
