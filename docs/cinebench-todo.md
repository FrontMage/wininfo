# Cinebench CLI TODO

Goal: confirm how to run Cinebench via CLI on Windows and parse results.

Questions to answer (ask GPT or check official docs):
- Which Cinebench version are we using (R20/R23/2024)?
- Is there an official CLI? If so, what are the exact commands/flags to:
  - run a CPU single-core test
  - run a CPU multi-core test
  - output results in a machine-parsable format (JSON/CSV/log file)
- Where does Cinebench write results or logs, and how to locate them reliably?
- Can the run be scripted without UI prompts (headless/silent)?
- Expected runtime and any warmup settings?
- Licensing/redistribution constraints for bundling Cinebench with our app?
- Known exit codes and how to detect failures.

TODO:
- Once answers are known, add:
  - exact CLI command(s)
  - output parsing strategy
  - fallback behavior if Cinebench is not installed

Notes from local test (2026-01-21):
- Tested Cinebench R20 build 20.060 (RBBenchmark281795) on Windows.
- CLI flags `-cb_cpu_test` and `-h` are reported as "Unknown arguments".
- The process launches the GUI and keeps running, so this build does NOT support CLI automation.
- We likely need a different R20 build that still accepts CLI flags, or switch to R15.

Notes from local test (2026-01-21, R15/R23):
- R15 readme lists CLI flags:
  - `-cb_cpu1` (single core)
  - `-cb_cpux` (multi core)
  - `-cb_opengl`
  - `-cb_all`
- R23 binary contains lower-case config args (case-sensitive):
  - `g_cinebenchCpu1Test`
  - `g_cinebenchCpuXTest`
  - `g_cinebenchMinimumTestDuration`
  - `g_cinebenchAllTests`
- In headless SSH session, both R15/R23 only log startup; no CB result lines appear.
  Likely needs an interactive desktop session (or EULA acceptance) to run.
