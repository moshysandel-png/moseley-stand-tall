/** Session math and rep targets. All timings and moves come from program.json. */

export const STORE_KEY = "moseley-stand-tall-v1";

export const PROGRESS_RULE = "Beat your target by 1 or 2 reps to progress.";

export function planTitle(program) {
  return String(program.name || "Stand Tall").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function sessionLengthSeconds(program) {
  const s = program.session;
  return s.warmup_s + s.rounds * s.stations_per_round * s.station_s + s.cooldown_s;
}

export function sessionMinutes(program) {
  const minutes = sessionLengthSeconds(program) / 60;
  if (Number.isInteger(minutes)) return String(minutes);
  return String(Math.round(minutes * 10) / 10);
}

export function formatSpan(seconds) {
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  if (seconds < 60) return seconds === 1 ? "1 second" : `${seconds} seconds`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes} min ${rest} sec`;
}

/** Remaining time as m:ss. Pass milliseconds. */
export function formatClock(msRemaining) {
  const seconds = Math.max(0, Math.ceil(msRemaining / 1000 - 1e-6));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function workRestFor(program, level, week) {
  const row = program.progression.find((item) => item.week === week);
  if (!row || !row[level]) {
    throw new Error(`Missing progression for ${level} week ${week}`);
  }
  const station = program.session.station_s;
  let work = row[level].work_s;
  let rest = row[level].rest_s;
  if (work + rest !== station) {
    if (work + rest <= 0) {
      work = Math.ceil(station / 2);
      rest = station - work;
    } else {
      work = Math.round((work / (work + rest)) * station);
      work = Math.min(station, Math.max(0, work));
      rest = station - work;
    }
  }
  return { work, rest, focus: row.focus, week: row.week };
}

function scaleDurations(items, total) {
  if (!items.length) return [];
  const sum = items.reduce((totalSecs, item) => totalSecs + item.secs, 0);
  if (sum === total) return items.map((item) => item.secs);
  if (sum <= 0) {
    const base = Math.floor(total / items.length);
    const out = items.map(() => base);
    let left = total - base * items.length;
    for (let i = 0; left > 0; i += 1, left -= 1) out[i % out.length] += 1;
    return out;
  }
  const raw = items.map((item) => (item.secs / sum) * total);
  const out = raw.map((value) => Math.floor(value));
  let left = total - out.reduce((sumSecs, value) => sumSecs + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let i = 0; i < left; i += 1) out[order[i % order.length].index] += 1;
  return out;
}

export function buildTimeline(program, level, week, day) {
  const schedule = program.schedule[level]?.[day];
  if (!schedule) throw new Error(`No plan for ${level} ${day}`);
  const { work, rest, focus } = workRestFor(program, level, week);
  const ids = schedule.exercises.slice(0, program.session.stations_per_round);
  if (ids.length < program.session.stations_per_round) {
    throw new Error(`${level} ${day} is short ${ids.length} moves`);
  }
  const exercises = ids.map((id) => {
    const exercise = program.exercises[id];
    if (!exercise) throw new Error(`Missing exercise ${id}`);
    return exercise;
  });
  const phases = [];
  const warmDurations = scaleDurations(program.warmup, program.session.warmup_s);
  program.warmup.forEach((item, index) => {
    phases.push({
      kind: "warmup",
      id: item.id,
      name: item.name,
      how: item.how,
      duration: warmDurations[index],
      image: `images/${item.id}.jpg`,
    });
  });
  const rounds = program.session.rounds;
  for (let round = 1; round <= rounds; round += 1) {
    exercises.forEach((exercise, index) => {
      let nextName = null;
      if (index < exercises.length - 1) nextName = exercises[index + 1].name;
      else if (round < rounds) nextName = exercises[0].name;
      else nextName = program.cooldown[0]?.name || null;
      const shared = {
        id: exercise.id,
        name: exercise.name,
        round,
        station: index + 1,
        stations: exercises.length,
        rounds,
        slot: program.slot_order[index] || "",
        exercise,
        image: `images/${exercise.id}.jpg`,
      };
      phases.push({ ...shared, kind: "work", duration: work });
      phases.push({ ...shared, kind: "rest", duration: rest, nextName });
    });
  }
  const coolDurations = scaleDurations(program.cooldown, program.session.cooldown_s);
  program.cooldown.forEach((item, index) => {
    phases.push({
      kind: "cooldown",
      id: item.id,
      name: item.name,
      how: item.how,
      duration: coolDurations[index],
      image: `images/${item.id}.jpg`,
    });
  });
  const totalSeconds = phases.reduce((sum, phase) => sum + phase.duration, 0);
  return {
    phases,
    work,
    rest,
    focus,
    theme: schedule.theme,
    level,
    week,
    day,
    totalSeconds,
  };
}

function plain(label) {
  if (!label) return "";
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function joinAnd(list) {
  if (list.length <= 1) return list[0] || "";
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
}

export function muscleLine(exercise, muscleGroups) {
  const say = (key) => plain(muscleGroups[key] || key);
  const primary = (exercise.primary || []).map(say).filter(Boolean);
  const secondary = (exercise.secondary || []).map(say).filter(Boolean);
  if (!primary.length) return "";
  const main = `Works your ${joinAnd(primary)}.`;
  if (!secondary.length) return main;
  return `${main} Also helps your ${joinAnd(secondary)}.`;
}

export function progressNote(reps, target) {
  if (typeof reps !== "number") {
    return { ready: false, tone: "empty", text: "" };
  }
  if (target == null) {
    return {
      ready: false,
      tone: "new",
      text: "This count becomes your target. Next time, beat it by 1 or 2 reps to progress.",
    };
  }
  const over = reps - target;
  if (over >= 1) {
    const by = over === 1 ? "1 rep" : `${over} reps`;
    return {
      ready: true,
      tone: "ready",
      text: `You beat your target of ${target} by ${by}. Ready to progress.`,
    };
  }
  if (over === 0) {
    return {
      ready: false,
      tone: "match",
      text: `You matched your target of ${target}. Add 1 or 2 reps to progress.`,
    };
  }
  return {
    ready: false,
    tone: "short",
    text: `Target is ${target}. ${PROGRESS_RULE}`,
  };
}

export function bestSet(reps) {
  const nums = (reps || []).filter((value) => typeof value === "number");
  if (!nums.length) return null;
  return Math.max(...nums);
}

/** Best set from the most recent earlier session for this move. */
export function previousTarget(completed, level, exerciseId, options = {}) {
  const exceptKey = options.exceptKey || null;
  const before = options.before || null;
  let best = null;
  let bestTime = "";
  for (const [key, record] of Object.entries(completed || {})) {
    if (key === exceptKey) continue;
    if (!record || record.level !== level || !record.finishedAt) continue;
    if (before && !(record.finishedAt < before)) continue;
    const set = bestSet(record.reps?.[exerciseId]);
    if (set == null) continue;
    if (record.finishedAt > bestTime) {
      bestTime = record.finishedAt;
      best = set;
    }
  }
  return best;
}

/** Last session's best set, or earlier sets in this session when there is no history. */
export function targetForSet(completed, level, exerciseId, earlierSets, options) {
  const previous = previousTarget(completed, level, exerciseId, options || {});
  if (previous != null) return previous;
  return bestSet(earlierSets);
}

export function sessionKey(level, week, day) {
  return `${level}|${week}|${day}`;
}

export function emptyStore() {
  return {
    level: null,
    weekByLevel: {},
    completed: {},
    draft: null,
    lastKey: null,
    sound: true,
  };
}

export function loadStore(storage, key = STORE_KEY) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return emptyStore();
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return emptyStore();
    const weekByLevel = {};
    if (data.weekByLevel && typeof data.weekByLevel === "object") {
      for (const [level, week] of Object.entries(data.weekByLevel)) {
        if (typeof week === "number") weekByLevel[level] = week;
      }
    }
    return {
      level: typeof data.level === "string" ? data.level : null,
      weekByLevel,
      completed: data.completed && typeof data.completed === "object" ? data.completed : {},
      draft: data.draft && typeof data.draft === "object" ? data.draft : null,
      lastKey: typeof data.lastKey === "string" ? data.lastKey : null,
      sound: data.sound !== false,
    };
  } catch {
    return emptyStore();
  }
}

export function saveStore(storage, store, key = STORE_KEY) {
  storage.setItem(
    key,
    JSON.stringify({
      version: 1,
      level: store.level,
      weekByLevel: store.weekByLevel,
      completed: store.completed,
      draft: store.draft,
      lastKey: store.lastKey || null,
      sound: store.sound !== false,
    }),
  );
}
