# Laya benchmarks

Measured runs of Laya on GridCue's synthetic questions, one folder per run, for the pilot in
`docs/superpowers/specs/2026-12-08-laya-direct-editing-pilot-design.md`. Each folder has a `report.md`, a
`summary.json` with aggregate numbers only, and the scripts that produced them. Per-question rows, weights and sealed
splits never enter the repository.

| Run | Date | What |
| --- | --- | --- |
| [A](2026-12-10-run-a-untuned/report.md) | 2026-12-10 | Untuned Laya 0.5.3: tokens, protocol, question accuracy, speed, end to end on dev |
| [B](2026-12-30-run-b-baseline/report.md) | 2026-12-30 | Oracle check, untuned fp32 baseline on dev and reserved (each run twice), client against harness, label spot-check |
