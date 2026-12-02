import { unlockAudio, chime } from "./audio.js";
import {
  PROGRESS_RULE,
  bestSet,
  buildTimeline,
  emptyStore,
  formatClock,
  formatSpan,
  loadStore,
  muscleLine,
  planTitle,
  progressNote,
  saveStore,
  sessionKey,
  sessionMinutes,
  targetForSet,
  workRestFor,
} from "./logic.js";

const RING = 2 * Math.PI * 86;

const app = document.querySelector("#app");
const live = document.querySelector("#live");

let program = null;
let storage = localStorage;
let storageOk = true;
let store = emptyStore();
let runtime = null;
let loopToken = 0;
let pendingYes = null;

try {
  localStorage.setItem("__moseley", "1");
  localStorage.removeItem("__moseley");
} catch {
  storageOk = false;
  const mem = new Map();
  storage = {
    getItem: (key) => (mem.has(key) ? mem.get(key) : null),
    setItem: (key, value) => mem.set(key, String(value)),
    removeItem: (key) => mem.delete(key),
  };
}

function el(tag, props = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, String(value));
  }
  const list = Array.isArray(kids) ? kids.flat() : [kids];
  for (const kid of list) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function route() {
  const path = (location.hash || "#/").replace(/^#/, "").split("?")[0] || "/";
  if (path === "/" || path === "") return "home";
  if (path === "/plan") return "plan";
  if (path === "/why") return "why";
  if (path === "/session") return "session";
  if (path === "/done") return "done";
  return "home";
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function persist() {
  saveStore(storage, store);
}

function announce(text) {
  if (live) live.textContent = text;
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch {
    /* ignore bad source links */
  }
  return null;
}

function play(kind) {
  const timer = app.querySelector(".timer");
  if (timer) {
    timer.dataset.chime = kind;
    timer.dataset.chimeCount = String(Number(timer.dataset.chimeCount || 0) + 1);
  }
  if (store.sound === false) return;
  chime(kind);
  try {
    if (kind === "work") navigator.vibrate?.([40, 50, 40]);
    else if (kind === "rest") navigator.vibrate?.(80);
  } catch {
    /* vibration is optional */
  }
}

function currentWeek() {
  const weeks = program.progression.map((row) => row.week);
  const saved = store.weekByLevel[store.level];
  return weeks.includes(saved) ? saved : weeks[0];
}

function currentPhase() {
  return runtime?.timeline?.phases[runtime.phaseIndex] || null;
}

function displayedRemain() {
  const phase = currentPhase();
  if (!phase) return 0;
  let elapsed = runtime.elapsedMs;
  if (runtime.running && runtime.tickStarted) {
    elapsed += performance.now() - runtime.tickStarted;
  }
  return phase.duration * 1000 - elapsed;
}

function phaseLabel(phase) {
  if (phase.kind === "work") return "Work";
  if (phase.kind === "rest") return "Rest";
  if (phase.kind === "warmup") return "Warm-up";
  if (phase.kind === "cooldown") return "Cool-down";
  return phase.kind;
}

function phaseSub(phase) {
  if (phase.kind === "work" || phase.kind === "rest") {
    return `Round ${phase.round} of ${phase.rounds} · move ${phase.station} of ${phase.stations}`;
  }
  const same = runtime.timeline.phases.filter((item) => item.kind === phase.kind);
  const index = same.indexOf(phase);
  const label = phase.kind === "warmup" ? "Warm-up" : "Cool-down";
  return `${label} ${index + 1} of ${same.length}`;
}

const WORK_LINES = [
  "Stand tall. Smooth reps.",
  "Only count the clean ones.",
  "Breathe out on the effort.",
  "Leave a couple of reps in the tank.",
  "You're doing fine. Stay neat.",
  "Last move this round. Keep your form.",
];

function coachText() {
  if (!runtime?.running) return "Paused. I'm right here.";
  const phase = currentPhase();
  if (!phase) return "";
  if (phase.kind === "rest") {
    const value = repValue(phase.id, phase.round - 1);
    const note = progressNote(value, targetFor(phase.id, phase.round - 1));
    if (note.ready) return "You beat your target. Ready to progress.";
    return "Rest. Count only the good reps.";
  }
  if (phase.kind === "warmup") return "Easy pace. We're just warming up.";
  if (phase.kind === "cooldown") return "You did the work. Breathe slowly.";
  return WORK_LINES[(phase.station - 1) % WORK_LINES.length];
}

function repValue(id, round) {
  const value = runtime?.reps?.[id]?.[round];
  return typeof value === "number" ? value : null;
}

function targetFor(id, round) {
  if (!runtime) return null;
  const earlier = (runtime.reps[id] || []).slice(0, round);
  return targetForSet(store.completed, runtime.level, id, earlier, {
    exceptKey: sessionKey(runtime.level, runtime.week, runtime.day),
  });
}

function picture(src, alt, className) {
  const img = el("img", { class: className, src, alt });
  img.addEventListener("error", () => {
    img.replaceWith(el("div", { class: "exercise-missing", text: alt || "Move" }));
  });
  return img;
}

function brand(sub) {
  return el("div", { class: "brand" }, [
    picture("images/moseley-app-icon-192.png", "", "brand-avatar"),
    el("div", {}, [
      el("div", { class: "brand-name", text: "Moseley" }),
      sub ? el("div", { class: "brand-sub", text: sub }) : null,
    ]),
  ]);
}

function topbar(sub, actions) {
  return el("header", { class: "topbar" }, [
    brand(sub),
    el("div", { class: "top-actions" }, actions || []),
  ]);
}

function storageBanner() {
  if (storageOk) return null;
  return el("p", {
    class: "banner",
    text: "This browser won't keep reps after you close the page.",
  });
}

function render() {
  if (!program) return;
  const name = route();
  if (name !== "session") parkSession();
  document.body.classList.toggle("session-lock", name === "session");
  if (name !== "home" && (!store.level || !program.schedule[store.level])) {
    go("#/");
    return;
  }
  if (name === "session" && !runtime) {
    if (store.draft && program.schedule[store.draft.level]?.[store.draft.day]) {
      try {
        runtime = restoreRuntime(store.draft);
      } catch {
        store.draft = null;
        persist();
        go("#/plan");
        return;
      }
    } else {
      go("#/plan");
      return;
    }
  }
  const view = {
    home: viewHome,
    plan: viewPlan,
    why: viewWhy,
    session: viewSession,
    done: viewDone,
  }[name];
  app.replaceChildren(view());
  if (name === "session") afterSessionPaint();
}

function parkSession() {
  if (!runtime) return;
  if (runtime.running) {
    runtime.elapsedMs += performance.now() - runtime.tickStarted;
    runtime.running = false;
    loopToken += 1;
    cancelAnimationFrame(runtime.raf);
  }
  persistDraft();
}

function persistDraft() {
  if (!runtime) return;
  let elapsed = runtime.elapsedMs;
  if (runtime.running && runtime.tickStarted) {
    elapsed += performance.now() - runtime.tickStarted;
  }
  store.draft = {
    level: runtime.level,
    week: runtime.week,
    day: runtime.day,
    phaseIndex: runtime.phaseIndex,
    elapsedMs: elapsed,
    reps: runtime.reps,
  };
  store.level = runtime.level;
  store.weekByLevel[runtime.level] = runtime.week;
  persist();
}

function restoreRuntime(draft) {
  const timeline = buildTimeline(program, draft.level, draft.week, draft.day);
  let phaseIndex = draft.phaseIndex || 0;
  if (phaseIndex < 0 || phaseIndex >= timeline.phases.length) phaseIndex = 0;
  const cap = timeline.phases[phaseIndex].duration * 1000;
  return {
    timeline,
    level: draft.level,
    week: draft.week,
    day: draft.day,
    phaseIndex,
    elapsedMs: Math.max(0, Math.min(draft.elapsedMs || 0, cap)),
    running: false,
    reps: draft.reps && typeof draft.reps === "object" ? draft.reps : {},
    needChime: false,
    raf: 0,
    tickStarted: 0,
  };
}

function viewHome() {
  const days = program.days.join(", ");
  const levels = Object.keys(program.schedule);
  return el("div", { class: "screen" }, [
    topbar(planTitle(program)),
    picture("images/moseley.jpg", "Moseley, fitness coach, in a red shirt with a whistle.", "hero"),
    el("div", { class: "pad" }, [
      storageBanner(),
      el("h1", { class: "hello", text: "Hi, I'm Moseley." }),
      el("p", { class: "lede" }, [
        `I'll coach you through ${planTitle(program)}. `,
        days,
        `. About ${sessionMinutes(program)} minutes.`,
      ]),
      el("p", { class: "breakdown" }, [
        `${formatSpan(program.session.warmup_s)} warm-up, `,
        `${program.session.rounds} rounds of ${program.session.stations_per_round} moves, `,
        `${formatSpan(program.session.cooldown_s)} cool-down.`,
      ]),
      el("h2", { class: "section", text: "Pick a level" }),
      levels.map((level) => levelCard(level)),
      el("p", { class: "footnote", text: "Your reps stay on this phone." }),
    ]),
  ]);
}

function levelCard(level) {
  const split = workRestFor(program, level, program.progression[0].week);
  const primary = level === "Beginner";
  return el(
    "button",
    {
      type: "button",
      class: primary ? "level is-primary" : "level",
      "data-action": "pick-level",
      "data-level": level,
    },
    [
      el("span", { class: "level-top" }, [
        el("span", { class: "level-name", text: level }),
        primary ? el("span", { class: "tag", text: "Start here" }) : null,
      ]),
      el("span", {
        class: "meta",
        text: `Week 1 · ${split.work}s work · ${split.rest}s rest`,
      }),
    ],
  );
}

function viewPlan() {
  const level = store.level;
  const week = currentWeek();
  const split = workRestFor(program, level, week);
  return el("div", { class: "screen" }, [
    el("div", { class: "plan-stick" }, [
      topbar(`${level} · week ${week}`, [
        el("button", { type: "button", class: "btn btn-ghost btn-small", "data-action": "change-level", text: "Level" }),
      ]),
      el("div", { class: "weeks" }, program.progression.map((row) => weekChip(level, row.week, week))),
    ]),
    el("div", { class: "pad" }, [
      storageBanner(),
      el("h1", { class: "week-title", text: `Week ${week}` }),
      el("p", { class: "focus", text: split.focus }),
      el("p", { class: "timing" }, [
        `${formatSpan(program.session.warmup_s)} warm-up · `,
        `${split.work}s work / ${split.rest}s rest · `,
        `${program.session.rounds} rounds · `,
        `${formatSpan(program.session.cooldown_s)} cool-down`,
      ]),
      el("p", { class: "rule", text: PROGRESS_RULE }),
      program.days.map((day) => dayCard(level, week, day)),
      el("button", {
        type: "button",
        class: "btn btn-ghost wide",
        "data-action": "open-why",
        text: "Why these moves",
      }),
    ]),
  ]);
}

function weekChip(level, week, selected) {
  const done = program.days.filter((day) => store.completed[sessionKey(level, week, day)]).length;
  const classes = ["week-chip"];
  if (week === selected) classes.push("is-selected");
  if (done === program.days.length) classes.push("is-complete");
  else if (done > 0) classes.push("has-progress");
  return el(
    "button",
    {
      type: "button",
      class: classes.join(" "),
      "data-action": "set-week",
      "data-week": String(week),
      "aria-pressed": week === selected ? "true" : "false",
      "aria-label": `Week ${week}`,
    },
    [`${week}`],
  );
}

function dayCard(level, week, day) {
  const key = sessionKey(level, week, day);
  const schedule = program.schedule[level][day];
  const record = store.completed[key];
  const draft = store.draft;
  const inProgress = draft && draft.level === level && draft.week === week && draft.day === day;
  let status = null;
  if (inProgress) status = el("span", { class: "status going", text: "In progress" });
  else if (record) status = el("span", { class: "status done", text: "Done" });
  const action = inProgress ? "resume-day" : record ? "restart-day" : "start-day";
  const label = inProgress ? `Resume ${day}` : record ? `Start ${day} again` : `Start ${day}`;
  return el("article", { class: record && !inProgress ? "day-card done" : "day-card" }, [
    el("div", { class: "day-head" }, [
      el("h2", { text: day }),
      status,
    ]),
    el("p", { class: "theme", text: schedule.theme }),
    el(
      "ul",
      { class: "move-list" },
      schedule.exercises.map((id) => {
        const exercise = program.exercises[id];
        const sets = record?.reps?.[id];
        const ready = record ? exerciseReady(record, key, id) : false;
        return el("li", {}, [
          el("span", { text: exercise.name }),
          el("span", { class: "move-meta" }, [
            sets ? formatSets(sets) : null,
            ready ? el("span", { class: "tag", text: "Ready" }) : null,
          ]),
        ]);
      }),
    ),
    el("button", {
      type: "button",
      class: "btn btn-red wide",
      "data-action": action,
      "data-day": day,
      text: label,
    }),
    record
      ? el("button", {
          type: "button",
          class: "btn btn-ghost wide",
          "data-action": "open-log",
          "data-day": day,
          text: "Your reps",
        })
      : null,
  ]);
}

function formatSets(sets) {
  return sets.map((value) => (typeof value === "number" ? String(value) : "–")).join(" · ");
}

function exerciseReady(record, key, id) {
  const sets = record.reps?.[id] || [];
  return sets.some((value, round) => {
    if (typeof value !== "number") return false;
    const earlier = sets.slice(0, round);
    const target = targetForSet(store.completed, record.level, id, earlier, {
      exceptKey: key,
      before: record.finishedAt,
    });
    return progressNote(value, target).ready;
  });
}

function viewWhy() {
  const level = store.level;
  return el("div", { class: "screen" }, [
    topbar(level, [
      el("button", { type: "button", class: "btn btn-ghost btn-small", "data-action": "back-plan", text: "Week" }),
    ]),
    el("div", { class: "pad" }, [
      el("div", { class: "coach" }, [
        picture("images/moseley-icon.jpg", "", "coach-avatar"),
        el("div", {}, [
          el("div", { class: "coach-name", text: "Moseley" }),
          el("p", { class: "coach-line", text: "Each move is in the plan for a reason." }),
        ]),
      ]),
      el("h1", { class: "week-title", text: "Why these moves" }),
      program.days.map((day) => {
        const schedule = program.schedule[level][day];
        return el("section", { class: "why-day" }, [
          el("h2", { text: `${day} · ${schedule.theme}` }),
          schedule.exercises.map((id) => whyExercise(program.exercises[id])),
        ]);
      }),
      el("h2", { text: "All sources" }),
      el(
        "ul",
        { class: "source-list" },
        Object.keys(program.sources).map((id) => sourceItem(id)),
      ),
    ]),
  ]);
}

function whyExercise(exercise) {
  return el("article", { class: "why-block" }, [
    el("h3", { text: exercise.name }),
    el("p", { class: "why-text", text: exercise.why }),
    el("p", { class: "muscles", text: muscleLine(exercise, program.muscle_groups) }),
    el("ul", { class: "source-list" }, (exercise.sources || []).map((id) => sourceItem(id))),
  ]);
}

function sourceItem(id) {
  const source = program.sources[id];
  if (!source) return el("li", { text: id });
  const href = safeUrl(source.url);
  if (!href) return el("li", { text: source.title || id });
  return el("li", {}, [
    el("a", { href, target: "_blank", rel: "noopener noreferrer", text: source.title || id }),
  ]);
}

function viewSession() {
  const phase = currentPhase();
  const split = workRestFor(program, runtime.level, runtime.week);
  return el("div", { class: "screen session" }, [
    topbar(`${runtime.day}`, [
      el("button", { type: "button", class: "btn btn-ghost btn-small", "data-action": "leave-session", text: "Back" }),
      el("button", {
        type: "button",
        class: "btn btn-ghost btn-small",
        "data-action": "toggle-sound",
        "aria-pressed": store.sound === false ? "false" : "true",
        text: store.sound === false ? "Muted" : "Mute",
      }),
    ]),
    el("div", { class: "session-bar", "aria-hidden": "true" }, [el("span")]),
    el("div", { class: "session-body" }, [
      el("p", { class: "session-kicker" }, [
        `Week ${runtime.week} · ${runtime.day} · ${runtime.timeline.theme}`,
      ]),
      el("div", { class: "coach" }, [
        picture("images/moseley-icon.jpg", "", "coach-avatar"),
        el("div", {}, [
          el("div", { class: "coach-name", text: "Moseley" }),
          el("p", { class: "coach-line", text: coachText() }),
        ]),
      ]),
      timerBlock(phase),
      phase.kind === "rest" ? restBody(phase) : moveBody(phase),
      el("p", { class: "timing tiny" }, [
        `${split.work}s work · ${split.rest}s rest · ${split.focus}`,
      ]),
    ]),
    el("div", { class: "dock" }, [
      el("button", {
        type: "button",
        class: "btn btn-red",
        "data-action": "toggle-run",
        "aria-pressed": runtime.running ? "true" : "false",
        text: runtime.running ? "Pause" : "Play",
      }),
      el("button", { type: "button", class: "btn btn-ghost", "data-action": "skip", text: "Skip" }),
    ]),
  ]);
}

function timerBlock(phase) {
  const remain = displayedRemain();
  return el("div", { class: "timer-wrap" }, [
    el("div", { class: "timer", "data-kind": phase.kind }, [
      timerSvg(),
      el("div", { class: "timer-face" }, [
        el("div", { class: "phase-label", text: phaseLabel(phase) }),
        el("div", { class: "time", text: formatClock(remain) }),
      ]),
    ]),
    el("div", { class: "timer-sub", text: phaseSub(phase) }),
  ]);
}

function timerSvg() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("class", "ring");
  svg.setAttribute("aria-hidden", "true");
  for (const name of ["ring-bg", "ring-fg"]) {
    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("cx", "100");
    circle.setAttribute("cy", "100");
    circle.setAttribute("r", "86");
    circle.setAttribute("class", name);
    if (name === "ring-fg") circle.setAttribute("transform", "rotate(-90 100 100)");
    svg.append(circle);
  }
  return svg;
}

function moveBody(phase) {
  if (phase.kind === "work") return exerciseBody(phase, true);
  return el("div", {}, [
    el("p", { class: "slot", text: phase.kind === "warmup" ? "Warm-up" : "Cool-down" }),
    el("h1", { class: "ex-name", text: phase.name }),
    picture(phase.image, phase.name, "exercise-img"),
    el("p", { class: "how", text: phase.how }),
  ]);
}

function exerciseBody(phase, showSteps) {
  const exercise = phase.exercise;
  return el("div", {}, [
    el("p", { class: "slot", text: phase.slot }),
    el("h1", { class: "ex-name", "data-exercise": exercise.id, text: exercise.name }),
    picture(phase.image, exercise.name, "exercise-img"),
    el("p", { class: "muscles", text: muscleLine(exercise, program.muscle_groups) }),
    showSteps ? el("ol", { class: "steps" }, exercise.steps.map((step) => el("li", { text: step }))) : null,
    showSteps ? el("ul", { class: "cues" }, exercise.cues.map((cue) => el("li", { text: cue }))) : null,
    el("div", { class: "easier" }, [
      el("span", { class: "kicker", text: "Easier" }),
      el("p", { text: exercise.easier }),
    ]),
    exercise.harder
      ? el("div", { class: "harder" }, [
          el("span", { class: "kicker", text: "Harder" }),
          el("p", { text: exercise.harder }),
        ])
      : null,
    exercise.mistakes?.length
      ? el("details", { class: "slips" }, [
          el("summary", { text: "Easy to slip" }),
          el("ul", {}, exercise.mistakes.map((item) => el("li", { text: item }))),
        ])
      : null,
  ]);
}

function restBody(phase) {
  const round = phase.round - 1;
  const value = repValue(phase.id, round);
  const target = targetFor(phase.id, round);
  return el("div", {}, [
    el("h1", { class: "ex-name", "data-exercise": phase.id, text: phase.name }),
    phase.nextName ? el("p", { class: "next-up", text: `Next: ${phase.nextName}` }) : null,
    el("p", { class: "ask", text: "How many good reps?" }),
    repBlock(phase.id, round, value, target, "draft"),
    picture(phase.image, phase.name, "exercise-img"),
    el("p", { class: "muscles", text: muscleLine(phase.exercise, program.muscle_groups) }),
    el("ol", { class: "steps" }, phase.exercise.steps.map((step) => el("li", { text: step }))),
    el("ul", { class: "cues" }, phase.exercise.cues.map((cue) => el("li", { text: cue }))),
    el("div", { class: "easier" }, [
      el("span", { class: "kicker", text: "Easier" }),
      el("p", { text: phase.exercise.easier }),
    ]),
  ]);
}

function repBlock(id, round, value, target, where) {
  const note = typeof value === "number" ? progressNote(value, target) : null;
  return el("div", { class: note?.ready ? "rep-block is-ready" : "rep-block", "data-rep-for": `${id}-${round}` }, [
    el("div", { class: "stepper" }, [
      el("button", {
        type: "button",
        class: "step",
        "data-action": "rep-dec",
        "data-id": id,
        "data-round": String(round),
        "data-where": where,
        "aria-label": "Fewer reps",
        text: "–",
      }),
      el("div", { class: "rep-value" }, [typeof value === "number" ? String(value) : "–"]),
      el("button", {
        type: "button",
        class: "step step-plus",
        "data-action": "rep-inc",
        "data-id": id,
        "data-round": String(round),
        "data-where": where,
        "aria-label": "More reps",
        text: "+",
      }),
    ]),
    el("p", { class: "rule", text: PROGRESS_RULE }),
    el("p", {
      class: "target-line",
      text: target == null ? "No target yet. This count becomes your target." : `Your target is ${target}.`,
    }),
    el("p", { class: "rep-note", text: note?.text || "Tap + for each good rep." }),
  ]);
}

function viewDone() {
  const record = store.completed[store.lastKey];
  if (!record) {
    return el("div", { class: "screen" }, [
      topbar(planTitle(program), [
        el("button", { type: "button", class: "btn btn-ghost btn-small", "data-action": "back-plan", text: "Week" }),
      ]),
      el("div", { class: "pad" }, [
        el("h1", { text: "No reps yet" }),
        el("p", { text: "Finish a session and they will show up here." }),
      ]),
    ]);
  }
  const schedule = program.schedule[record.level][record.day];
  const key = sessionKey(record.level, record.week, record.day);
  const readyNames = schedule.exercises.filter((id) => exerciseReady(record, key, id)).map((id) => program.exercises[id].name);
  const next = nextUp(record);
  return el("div", { class: "screen" }, [
    topbar("Moseley", [
      el("button", { type: "button", class: "btn btn-ghost btn-small", "data-action": "back-plan", text: "Week" }),
    ]),
    el("div", { class: "pad" }, [
      el("div", { class: "coach" }, [
        picture("images/moseley-icon.jpg", "Moseley", "coach-avatar"),
        el("div", {}, [
          el("div", { class: "coach-name", text: "Moseley" }),
          el("p", {
            class: "coach-line",
            text: readyNames.length
              ? "You beat your target. Ready to progress."
              : "Logged. Beat those numbers by 1 or 2 reps next time.",
          }),
        ]),
      ]),
      el("h1", { class: "week-title", text: `${record.day} is done` }),
      el("p", { class: "theme", text: `Week ${record.week} · ${schedule.theme}` }),
      el("p", { class: "focus", text: workRestFor(program, record.level, record.week).focus }),
      next ? el("p", { class: "lede", text: `Next up is ${next}.` }) : null,
      el("p", { class: "footnote", text: "Saved on this phone." }),
      readyNames.length
        ? el("p", { class: "ready-count", text: `Ready to progress: ${readyNames.join(", ")}.` })
        : el("p", { class: "ready-count", text: "No move has beaten its target by 1 or 2 reps yet." }),
      schedule.exercises.map((id) => doneExercise(record, key, id)),
      el("button", { type: "button", class: "btn btn-red wide", "data-action": "back-plan", text: "Back to the week" }),
    ]),
  ]);
}

function nextUp(record) {
  const index = program.days.indexOf(record.day);
  if (index >= 0 && index < program.days.length - 1) return program.days[index + 1];
  const later = program.progression.find((row) => row.week > record.week);
  if (later) return `${program.days[0]} of week ${later.week}`;
  return null;
}

function doneExercise(record, key, id) {
  const exercise = program.exercises[id];
  const sets = record.reps?.[id] || [];
  const rounds = program.session.rounds;
  const blocks = [];
  for (let round = 0; round < rounds; round += 1) {
    const value = typeof sets[round] === "number" ? sets[round] : null;
    const earlier = sets.slice(0, round);
    const target = targetForSet(store.completed, record.level, id, earlier, {
      exceptKey: key,
      before: record.finishedAt,
    });
    blocks.push(el("div", { class: "round-log" }, [
      el("p", { class: "slot", text: `Round ${round + 1}` }),
      repBlock(id, round, value, target, "done"),
    ]));
  }
  return el("article", { class: "why-block" }, [
    el("h2", { class: "ex-name small", text: exercise.name }),
    blocks,
  ]);
}

function afterSessionPaint() {
  if (!runtime) return;
  paintClock(displayedRemain());
  if (runtime.needChime) {
    runtime.needChime = false;
    const phase = currentPhase();
    const kind = phase.kind === "work" ? "work" : phase.kind === "rest" ? "rest" : "soft";
    play(kind);
    announce(`${phaseLabel(phase)}. ${phase.name}.`);
  }
  if (runtime.running) startLoop();
}

function paintClock(remainMs) {
  const phase = currentPhase();
  if (!phase) return;
  const total = phase.duration * 1000;
  const remainFrac = total <= 0 ? 0 : Math.min(1, Math.max(0, remainMs) / total);
  const time = app.querySelector(".time");
  if (time) time.textContent = formatClock(remainMs);
  const fg = app.querySelector(".ring-fg");
  if (fg) {
    fg.style.strokeDasharray = String(RING);
    fg.style.strokeDashoffset = String(RING * (1 - remainFrac));
  }
  const bar = app.querySelector(".session-bar > span");
  if (bar && runtime) {
    const all = runtime.timeline.totalSeconds * 1000;
    let doneMs = 0;
    for (let i = 0; i < runtime.phaseIndex; i += 1) {
      doneMs += runtime.timeline.phases[i].duration * 1000;
    }
    doneMs += total - Math.max(0, remainMs);
    bar.style.width = `${Math.min(100, (doneMs / all) * 100)}%`;
  }
}

function startLoop() {
  if (!runtime) return;
  cancelAnimationFrame(runtime.raf);
  const token = ++loopToken;
  runtime.running = true;
  runtime.tickStarted = performance.now();
  const step = (now) => {
    if (token !== loopToken || !runtime || !runtime.running) return;
    if (document.hidden) {
      pauseTimer();
      return;
    }
    const phase = currentPhase();
    if (!phase) {
      finishSession();
      return;
    }
    const elapsed = runtime.elapsedMs + (now - runtime.tickStarted);
    const remain = phase.duration * 1000 - elapsed;
    paintClock(Math.max(0, remain));
    if (remain <= 0) {
      advance();
      return;
    }
    runtime.raf = requestAnimationFrame(step);
  };
  runtime.raf = requestAnimationFrame(step);
  paintClock(displayedRemain());
  updateRunButton();
  const coach = app.querySelector(".coach-line");
  if (coach) coach.textContent = coachText();
}

function pauseTimer() {
  if (!runtime || !runtime.running) return;
  runtime.elapsedMs += performance.now() - runtime.tickStarted;
  runtime.running = false;
  loopToken += 1;
  cancelAnimationFrame(runtime.raf);
  persistDraft();
  updateRunButton();
  const coach = app.querySelector(".coach-line");
  if (coach) coach.textContent = coachText();
}

function updateRunButton() {
  const button = app.querySelector("[data-action='toggle-run']");
  if (!button || !runtime) return;
  button.textContent = runtime.running ? "Pause" : "Play";
  button.setAttribute("aria-pressed", runtime.running ? "true" : "false");
}

function advance() {
  if (!runtime) return;
  loopToken += 1;
  cancelAnimationFrame(runtime.raf);
  if (runtime.running) {
    runtime.elapsedMs = 0;
  } else {
    runtime.elapsedMs = 0;
  }
  runtime.phaseIndex += 1;
  runtime.tickStarted = 0;
  if (!currentPhase()) {
    finishSession();
    return;
  }
  runtime.needChime = true;
  persistDraft();
  render();
}

function finishSession() {
  if (!runtime) return;
  loopToken += 1;
  cancelAnimationFrame(runtime.raf);
  const { level, week, day, reps } = runtime;
  const key = sessionKey(level, week, day);
  store.completed[key] = {
    level,
    week,
    day,
    finishedAt: new Date().toISOString(),
    reps,
  };
  store.lastKey = key;
  store.draft = null;
  store.weekByLevel[level] = week;
  runtime = null;
  persist();
  play("done");
  announce("Session complete.");
  go("#/done");
}

function sessionDirty() {
  if (!runtime) return false;
  let elapsed = runtime.elapsedMs;
  if (runtime.running && runtime.tickStarted) elapsed += performance.now() - runtime.tickStarted;
  if (runtime.phaseIndex > 0 || elapsed > 500) return true;
  return Object.values(runtime.reps || {}).some((sets) => (sets || []).some((value) => typeof value === "number"));
}

function startSession(day) {
  const level = store.level;
  const week = currentWeek();
  unlockAudio();
  const draft = store.draft;
  const same = draft && draft.level === level && draft.week === week && draft.day === day;
  if (same) {
    runtime = restoreRuntime(draft);
    runtime.needChime = false;
  } else {
    runtime = {
      timeline: buildTimeline(program, level, week, day),
      level,
      week,
      day,
      phaseIndex: 0,
      elapsedMs: 0,
      running: false,
      reps: {},
      needChime: true,
      raf: 0,
      tickStarted: 0,
    };
  }
  runtime.running = true;
  persistDraft();
  go("#/session");
}

function changeRep(id, round, delta, where) {
  const current = where === "done" ? doneRep(id, round) : repValue(id, round);
  let next;
  if (typeof current !== "number") next = delta > 0 ? 1 : 0;
  else next = Math.min(500, Math.max(0, current + delta));
  if (where === "done") {
    const record = store.completed[store.lastKey];
    if (!record) return;
    if (!record.reps[id]) record.reps[id] = [];
    record.reps[id][round] = next;
    persist();
    const earlier = record.reps[id].slice(0, round);
    const target = targetForSet(store.completed, record.level, id, earlier, {
      exceptKey: store.lastKey,
      before: record.finishedAt,
    });
    paintRep(id, round, next, target);
    refreshDoneSummary();
    return;
  }
  if (!runtime.reps[id]) runtime.reps[id] = [];
  runtime.reps[id][round] = next;
  persistDraft();
  paintRep(id, round, next, targetFor(id, round));
}

function doneRep(id, round) {
  const value = store.completed[store.lastKey]?.reps?.[id]?.[round];
  return typeof value === "number" ? value : null;
}

function paintRep(id, round, value, target) {
  const block = app.querySelector(`[data-rep-for="${id}-${round}"]`);
  if (!block) return;
  const note = progressNote(value, target);
  block.classList.toggle("is-ready", note.ready);
  block.querySelector(".rep-value").textContent = String(value);
  block.querySelector(".target-line").textContent =
    target == null ? "No target yet. This count becomes your target." : `Your target is ${target}.`;
  block.querySelector(".rep-note").textContent = note.text;
  const coach = app.querySelector(".coach-line");
  if (coach && runtime) coach.textContent = coachText();
}

function refreshDoneSummary() {
  const record = store.completed[store.lastKey];
  const node = app.querySelector(".ready-count");
  if (!record || !node) return;
  const key = sessionKey(record.level, record.week, record.day);
  const names = program.schedule[record.level][record.day].exercises
    .filter((id) => exerciseReady(record, key, id))
    .map((id) => program.exercises[id].name);
  node.textContent = names.length
    ? `Ready to progress: ${names.join(", ")}.`
    : "No move has beaten its target by 1 or 2 reps yet.";
  const coach = app.querySelector(".coach-line");
  if (coach) {
    coach.textContent = names.length
      ? "You beat your target. Ready to progress."
      : "Logged. Beat those numbers by 1 or 2 reps next time.";
  }
}

function ask(message, yesLabel, onYes, stayLabel) {
  closeAsk();
  pendingYes = onYes;
  const overlay = el("div", { class: "modal", id: "modal" }, [
    el("div", { class: "modal-card", role: "dialog", "aria-modal": "true" }, [
      el("p", { text: message }),
      el("div", { class: "modal-actions" }, [
        el("button", { type: "button", class: "btn btn-ghost", "data-action": "confirm-no", text: stayLabel || "Stay" }),
        el("button", { type: "button", class: "btn btn-red", "data-action": "confirm-yes", text: yesLabel }),
      ]),
    ]),
  ]);
  document.body.append(overlay);
  overlay.querySelector("[data-action='confirm-yes']").focus();
}

function closeAsk() {
  pendingYes = null;
  document.querySelector("#modal")?.remove();
}

function onClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) {
    if (event.target.classList?.contains("modal")) closeAsk();
    return;
  }
  const action = button.dataset.action;
  if (action === "pick-level") {
    const level = button.dataset.level;
    if (!program.schedule[level]) return;
    store.level = level;
    if (typeof store.weekByLevel[level] !== "number") store.weekByLevel[level] = program.progression[0].week;
    persist();
    go("#/plan");
    return;
  }
  if (action === "change-level") {
    go("#/");
    return;
  }
  if (action === "set-week") {
    store.weekByLevel[store.level] = Number(button.dataset.week);
    persist();
    render();
    return;
  }
  if (action === "open-why") {
    go("#/why");
    return;
  }
  if (action === "back-plan") {
    go("#/plan");
    return;
  }
  if (action === "start-day" || action === "resume-day") {
    const day = button.dataset.day;
    const draft = store.draft;
    const same = draft && draft.level === store.level && draft.week === currentWeek() && draft.day === day;
    if (draft && !same) {
      ask(`You still have ${draft.day} of week ${draft.week} open. Start ${day} anyway?`, "Start", () => startSession(day), "Not now");
      return;
    }
    startSession(day);
    return;
  }
  if (action === "restart-day") {
    const day = button.dataset.day;
    ask(`Start ${day} again? Finishing replaces the reps you saved.`, "Start again", () => startSession(day), "Not now");
    return;
  }
  if (action === "open-log") {
    store.lastKey = sessionKey(store.level, currentWeek(), button.dataset.day);
    persist();
    go("#/done");
    return;
  }
  if (action === "toggle-run") {
    unlockAudio();
    if (runtime?.running) pauseTimer();
    else startLoop();
    return;
  }
  if (action === "skip") {
    unlockAudio();
    advance();
    return;
  }
  if (action === "leave-session") {
    if (!sessionDirty()) {
      store.draft = null;
      persist();
      runtime = null;
      go("#/plan");
      return;
    }
    ask("Leave this session? Your reps stay on this phone.", "Leave", () => go("#/plan"));
    return;
  }
  if (action === "toggle-sound") {
    store.sound = store.sound === false;
    persist();
    button.textContent = store.sound === false ? "Muted" : "Mute";
    button.setAttribute("aria-pressed", store.sound === false ? "false" : "true");
    return;
  }
  if (action === "rep-inc" || action === "rep-dec") {
    changeRep(button.dataset.id, Number(button.dataset.round), action === "rep-inc" ? 1 : -1, button.dataset.where);
    return;
  }
  if (action === "confirm-yes") {
    const yes = pendingYes;
    closeAsk();
    yes?.();
    return;
  }
  if (action === "confirm-no") closeAsk();
}

function onPageHide() {
  if (!runtime) return;
  if (runtime.running) {
    runtime.elapsedMs += performance.now() - runtime.tickStarted;
    runtime.running = false;
    loopToken += 1;
  }
  persistDraft();
}

async function boot() {
  try {
    const response = await fetch("data/program.json");
    if (!response.ok) throw new Error(String(response.status));
    program = await response.json();
  } catch {
    app.replaceChildren(
      el("div", { class: "pad" }, [
        el("h1", { text: "Moseley" }),
        el("p", { text: "I can't load the plan. Reload the page." }),
      ]),
    );
    return;
  }
  store = loadStore(storage);
  document.addEventListener("click", onClick);
  window.addEventListener("hashchange", render);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseTimer();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAsk();
  });
  render();
}

boot();
