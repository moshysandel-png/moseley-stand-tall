import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  PROGRESS_RULE,
  buildTimeline,
  formatClock,
  loadStore,
  muscleLine,
  planTitle,
  previousTarget,
  progressNote,
  saveStore,
  sessionKey,
  sessionLengthSeconds,
  targetForSet,
} from "../js/logic.js";

const root = path.join(import.meta.dirname, "..");
const program = JSON.parse(fs.readFileSync(path.join(root, "data/program.json"), "utf8"));

test("plan title drops the version note", () => {
  assert.equal(planTitle(program), "Stand Tall");
});

test("session length is computed from the settings", () => {
  const seconds = sessionLengthSeconds(program);
  assert.equal(seconds, 900);
  assert.equal(seconds / 60, program.session.total_min);
});

test("formatClock", () => {
  assert.equal(formatClock(25000), "0:25");
  assert.equal(formatClock(120000), "2:00");
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(90000), "1:30");
});

test("beginner sunday week 1 is a 15 minute guided session", () => {
  const timeline = buildTimeline(program, "Beginner", 1, "Sunday");
  assert.equal(timeline.theme, "Foundation");
  assert.equal(timeline.work, 25);
  assert.equal(timeline.rest, 35);
  assert.equal(timeline.totalSeconds, 900);
  assert.equal(timeline.focus, program.progression[0].focus);

  const warm = timeline.phases.filter((phase) => phase.kind === "warmup");
  const work = timeline.phases.filter((phase) => phase.kind === "work");
  const rest = timeline.phases.filter((phase) => phase.kind === "rest");
  const cool = timeline.phases.filter((phase) => phase.kind === "cooldown");
  assert.deepEqual(warm.map((phase) => phase.id), program.warmup.map((item) => item.id));
  assert.deepEqual(warm.map((phase) => phase.duration), program.warmup.map((item) => item.secs));
  assert.equal(work.length, 12);
  assert.equal(rest.length, 12);
  assert.ok(work.every((phase) => phase.duration === 25));
  assert.ok(rest.every((phase) => phase.duration === 35));
  assert.deepEqual(cool.map((phase) => phase.id), program.cooldown.map((item) => item.id));
  assert.equal(cool.reduce((sum, phase) => sum + phase.duration, 0), program.session.cooldown_s);

  const order = ["B01", "B02", "B03", "B04", "B05", "B06"];
  assert.deepEqual(work.slice(0, 6).map((phase) => phase.id), order);
  assert.deepEqual(work.slice(6).map((phase) => phase.id), order);
  assert.deepEqual(work.slice(0, 6).map((phase) => phase.name), order.map((id) => program.exercises[id].name));
  assert.equal(work[0].slot, program.slot_order[0]);
  assert.equal(rest[5].nextName, "Chair squat");
  assert.equal(rest[11].nextName, program.cooldown[0].name);
});

test("later weeks use the progression table", () => {
  const week8 = buildTimeline(program, "Beginner", 8, "Thursday");
  assert.equal(week8.work, 40);
  assert.equal(week8.rest, 20);
  assert.equal(week8.totalSeconds, 900);
  assert.equal(week8.phases.find((phase) => phase.kind === "work").exercise.id, "B13");
});

test("every level, week, and day keeps the computed length", () => {
  const expected = sessionLengthSeconds(program);
  for (const level of Object.keys(program.schedule)) {
    for (const row of program.progression) {
      for (const day of program.days) {
        const timeline = buildTimeline(program, level, row.week, day);
        assert.equal(timeline.totalSeconds, expected, `${level} week ${row.week} ${day}`);
        assert.equal(timeline.work + timeline.rest, program.session.station_s);
        for (const phase of timeline.phases) {
          if (phase.exercise) assert.equal(phase.name, program.exercises[phase.id].name);
          const file = path.join(root, "images", `${phase.id}.jpg`);
          assert.equal(fs.existsSync(file), true, file);
        }
      }
    }
  }
});

test("a longer station still fills the session length", () => {
  const tweaked = structuredClone(program);
  tweaked.session.station_s = 90;
  tweaked.session.warmup_s = 180;
  const timeline = buildTimeline(tweaked, "Beginner", 1, "Sunday");
  assert.equal(timeline.totalSeconds, sessionLengthSeconds(tweaked));
  assert.equal(timeline.work + timeline.rest, 90);
  assert.equal(timeline.phases.filter((phase) => phase.kind === "warmup").reduce((sum, phase) => sum + phase.duration, 0), 180);
});

test("muscle line uses the plain names from the plan", () => {
  assert.equal(
    muscleLine(program.exercises.B01, program.muscle_groups),
    "Works your quads and glutes. Also helps your core: abs / deep core.",
  );
});

test("progress when a set beats the target by 1 or 2 reps", () => {
  assert.match(PROGRESS_RULE, /1 or 2/);
  assert.equal(progressNote(8, null).ready, false);
  assert.match(progressNote(8, null).text, /1 or 2/);
  assert.equal(progressNote(8, 8).ready, false);
  assert.equal(progressNote(9, 8).ready, true);
  assert.match(progressNote(9, 8).text, /by 1 rep/);
  assert.match(progressNote(9, 8).text, /Ready to progress/);
  assert.equal(progressNote(10, 8).ready, true);
  assert.match(progressNote(10, 8).text, /by 2 reps/);
  assert.equal(progressNote(12, 8).ready, true);
  assert.equal(progressNote(7, 8).ready, false);
});

test("target is the previous session, then earlier sets in this one", () => {
  const completed = {
    [sessionKey("Beginner", 1, "Sunday")]: {
      level: "Beginner",
      finishedAt: "2026-01-01T00:00:00.000Z",
      reps: { B01: [8, 9] },
    },
    [sessionKey("Beginner", 2, "Sunday")]: {
      level: "Beginner",
      finishedAt: "2026-01-08T00:00:00.000Z",
      reps: { B01: [11, 12] },
    },
  };
  const key = sessionKey("Beginner", 2, "Sunday");
  assert.equal(previousTarget(completed, "Beginner", "B01", { exceptKey: key, before: "2026-01-08T00:00:00.000Z" }), 9);
  assert.equal(targetForSet(completed, "Beginner", "B01", [11], { exceptKey: key, before: "2026-01-08T00:00:00.000Z" }), 9);
  assert.equal(targetForSet({}, "Beginner", "B01", [8], {}), 8);
  assert.equal(targetForSet({}, "Beginner", "B01", [], {}), null);
});

test("store round-trips and ignores junk", () => {
  const mem = new Map();
  const storage = {
    getItem: (key) => (mem.has(key) ? mem.get(key) : null),
    setItem: (key, value) => mem.set(key, String(value)),
  };
  const store = {
    level: "Beginner",
    weekByLevel: { Beginner: 3 },
    completed: { "Beginner|3|Sunday": { level: "Beginner", reps: { B01: [4] } } },
    draft: null,
    lastKey: "Beginner|3|Sunday",
    sound: false,
  };
  saveStore(storage, store);
  const loaded = loadStore(storage);
  assert.equal(loaded.level, "Beginner");
  assert.equal(loaded.weekByLevel.Beginner, 3);
  assert.deepEqual(loaded.completed["Beginner|3|Sunday"].reps.B01, [4]);
  assert.equal(loaded.sound, false);
  storage.setItem("moseley-stand-tall-v1", "{");
  assert.equal(loadStore(storage).level, null);
});
