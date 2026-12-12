---
name: shorts-studio
description: Higgsfield Shorts Studio - a finished reel, Short, TikTok or presentation video up to about two minutes with one consistent AI presenter, captions, motion design, music and a reviewed render. Use when the user types /shorts-studio or asks for Shorts Studio, a presenter reel or a talking-head explainer video.
---

# Shorts Studio (Higgsfield)

This skill only starts the workflow that lives in the Higgsfield connector. Do not rebuild it from memory.

1. Find the Higgsfield tools with ToolSearch (`get_preset_instructions`, `balance`, `models_explore`,
   `sandbox_exec`). If they are missing, say that the Higgsfield connector is not connected and stop.
2. Call `get_preset_instructions` with `{"preset": "/shorts"}`, or `{"preset": "/shorts/<slug>"}` when the user
   names a preset. Follow what it returns and load its references when their step comes.
3. With no topic, script, preset or media, call `get_presets` with `{"source": "shorts_studio"}` and let the user pick.

## Rules for this project

- **Money first.** Call `balance` and `models_explore` (`action: "list"`, `unlim: true`) before any generation. Prefer
  models covered by the free unlimited allowance. If a step needs paid credits, give the estimate and wait for a yes,
  even though the workflow says to continue without asking.
- The user writes in Romanian: the default spoken language and captions are Romanian.
- For Nibi: read `docs/BRIEF-V2.md` and `prezentare/ce-spun.md` first. Use the real recordings in
  `prezentare/filmari-reale/` for every app or portal screen; never generate fake app screens.
- Say what is real and what is a visualisation. The physical portal is not built.
- Save results in `prezentare/`, under a new file name. Never overwrite an existing film or deck.
