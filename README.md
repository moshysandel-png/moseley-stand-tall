# Moseley

Moseley is the Stand Tall exercise app. It coaches short home strength sessions.

What it does:

- Guided sessions on Sunday, Tuesday, and Thursday. A session is about 15 minutes. The length comes from `data/program.json`.
- Three levels from that same file: Beginner, Regular, and Athlete.
- A timer with a chime when work and rest change, plus the exercise picture, steps, cues, and an easier version.
- Rep logging. When you beat your target by 1 or 2 reps, it says you are ready to progress.
- Progress for all 8 weeks is saved in the browser with localStorage.

This is a static site. There is no build step.

Run it locally from this folder:

```
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/

Run the tests:

```
npm test
```

That runs `node --test test/logic.test.mjs`.
