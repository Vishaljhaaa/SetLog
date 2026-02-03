import { openDatabaseSync } from 'expo-sqlite';

const db = openDatabaseSync('hypertrophy_logbook.db');

async function executeSql(sql, params = []) {
  const trimmed = sql.trim().toLowerCase();
  const isSelect = trimmed.startsWith('select') || trimmed.startsWith('pragma');
  if (isSelect) {
    const rows = await db.getAllAsync(sql, ...params);
    return {
      rows: {
        length: rows.length,
        item: (index) => rows[index],
        _array: rows
      }
    };
  }

  const result = await db.runAsync(sql, ...params);
  return {
    insertId: result.lastInsertRowId,
    rowsAffected: result.changes,
    rows: {
      length: 0,
      item: () => null,
      _array: []
    }
  };
}

async function initDb() {
  await executeSql('PRAGMA foreign_keys = ON;');

  await executeSql(
    `CREATE TABLE IF NOT EXISTS programs (
      id INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      active_version_id INTEGER
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS program_versions (
      id INTEGER PRIMARY KEY NOT NULL,
      program_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(program_id) REFERENCES programs(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS program_days (
      id INTEGER PRIMARY KEY NOT NULL,
      version_id INTEGER NOT NULL,
      day_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_rest INTEGER NOT NULL,
      FOREIGN KEY(version_id) REFERENCES program_versions(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS day_exercises (
      id INTEGER PRIMARY KEY NOT NULL,
      day_id INTEGER NOT NULL,
      order_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      muscle_group TEXT NOT NULL,
      FOREIGN KEY(day_id) REFERENCES program_days(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS day_exercise_sets (
      id INTEGER PRIMARY KEY NOT NULL,
      day_exercise_id INTEGER NOT NULL,
      set_index INTEGER NOT NULL,
      rep_min INTEGER NOT NULL,
      rep_max INTEGER NOT NULL,
      target_rir REAL NOT NULL,
      rest_seconds INTEGER NOT NULL,
      target_weight REAL,
      FOREIGN KEY(day_exercise_id) REFERENCES day_exercises(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY NOT NULL,
      day_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      is_deload INTEGER NOT NULL,
      FOREIGN KEY(day_id) REFERENCES program_days(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS workout_exercises (
      id INTEGER PRIMARY KEY NOT NULL,
      workout_id INTEGER NOT NULL,
      day_exercise_id INTEGER NOT NULL,
      order_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      muscle_group TEXT NOT NULL,
      rest_seconds INTEGER NOT NULL,
      FOREIGN KEY(workout_id) REFERENCES workouts(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS workout_sets (
      id INTEGER PRIMARY KEY NOT NULL,
      workout_exercise_id INTEGER NOT NULL,
      set_index INTEGER NOT NULL,
      target_rep_min INTEGER NOT NULL,
      target_rep_max INTEGER NOT NULL,
      target_rir REAL NOT NULL,
      target_weight REAL,
      weight REAL,
      reps INTEGER,
      actual_rir REAL,
      note TEXT,
      FOREIGN KEY(workout_exercise_id) REFERENCES workout_exercises(id)
    );`
  );

  await executeSql(
    `CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY NOT NULL,
      active_program_id INTEGER,
      enable_rir INTEGER
    );`
  );

  const settingsRes = await executeSql('SELECT * FROM app_settings WHERE id = 1;');
  if (settingsRes.rows.length === 0) {
    await executeSql(
      'INSERT INTO app_settings (id, active_program_id, enable_rir) VALUES (1, NULL, 1);'
    );
  }

  const addColumnIfMissing = async (table, column, type) => {
    const info = await executeSql(`PRAGMA table_info(${table});`);
    const exists = info.rows._array.some((row) => row.name === column);
    if (!exists) {
      await executeSql(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
    }
  };
  await addColumnIfMissing('day_exercise_sets', 'target_weight', 'REAL');
  await addColumnIfMissing('workout_sets', 'target_weight', 'REAL');
  await addColumnIfMissing('app_settings', 'enable_rir', 'INTEGER');
}

async function getAppSettings() {
  const res = await executeSql('SELECT * FROM app_settings WHERE id = 1;');
  if (!res.rows.length) return { active_program_id: null, enable_rir: 1 };
  return res.rows.item(0);
}

async function setRirEnabled(enabled) {
  await executeSql('UPDATE app_settings SET enable_rir = ? WHERE id = 1;', [
    enabled ? 1 : 0
  ]);
}

async function setActiveProgram(programId) {
  await executeSql('UPDATE app_settings SET active_program_id = ? WHERE id = 1;', [programId]);
}

async function getPrograms() {
  const res = await executeSql('SELECT * FROM programs ORDER BY id DESC;');
  const programs = [];
  for (let i = 0; i < res.rows.length; i += 1) {
    programs.push(res.rows.item(i));
  }
  return programs;
}

async function buildProgram(program) {
  const versionRes = await executeSql(
    'SELECT * FROM program_versions WHERE id = ?;',
    [program.active_version_id]
  );
  const version = versionRes.rows.length ? versionRes.rows.item(0) : null;
  if (!version) return null;
  const dayRes = await executeSql(
    'SELECT * FROM program_days WHERE version_id = ? ORDER BY day_index ASC;',
    [version.id]
  );
  const days = [];
  for (let i = 0; i < dayRes.rows.length; i += 1) {
    const day = dayRes.rows.item(i);
    const exRes = await executeSql(
      'SELECT * FROM day_exercises WHERE day_id = ? ORDER BY order_index ASC;',
      [day.id]
    );
    const exercises = [];
    for (let j = 0; j < exRes.rows.length; j += 1) {
      const ex = exRes.rows.item(j);
      const setRes = await executeSql(
        'SELECT * FROM day_exercise_sets WHERE day_exercise_id = ? ORDER BY set_index ASC;',
        [ex.id]
      );
      const sets = [];
      for (let k = 0; k < setRes.rows.length; k += 1) {
        sets.push(setRes.rows.item(k));
      }
      exercises.push({ ...ex, sets });
    }
    days.push({ ...day, exercises });
  }
  return { program, version, days };
}

async function getProgramById(programId) {
  const programRes = await executeSql('SELECT * FROM programs WHERE id = ?;', [programId]);
  if (programRes.rows.length === 0) return null;
  return buildProgram(programRes.rows.item(0));
}

async function getActiveProgram() {
  const settingsRes = await executeSql('SELECT * FROM app_settings WHERE id = 1;');
  const settings = settingsRes.rows.item(0);
  let activeId = settings?.active_program_id;
  if (!activeId) {
    const programs = await getPrograms();
    if (programs.length === 0) return null;
    activeId = programs[0].id;
    await setActiveProgram(activeId);
  }
  return getProgramById(activeId);
}

async function createProgramVersion(programName, days, programId = null) {
  let resolvedProgramId = programId;
  if (!resolvedProgramId) {
    const insert = await executeSql('INSERT INTO programs (name) VALUES (?);', [programName]);
    resolvedProgramId = insert.insertId;
  } else {
    await executeSql('UPDATE programs SET name = ? WHERE id = ?;', [programName, resolvedProgramId]);
  }

  const versionInsert = await executeSql(
    'INSERT INTO program_versions (program_id, name, created_at) VALUES (?, ?, ?);',
    [resolvedProgramId, programName, new Date().toISOString()]
  );
  const versionId = versionInsert.insertId;

  for (let i = 0; i < days.length; i += 1) {
    const day = days[i];
    const dayInsert = await executeSql(
      'INSERT INTO program_days (version_id, day_index, name, is_rest) VALUES (?, ?, ?, ?);',
      [versionId, i, day.name, day.isRest ? 1 : 0]
    );
    const dayId = dayInsert.insertId;

    for (let j = 0; j < day.exercises.length; j += 1) {
      const ex = day.exercises[j];
      const exInsert = await executeSql(
        'INSERT INTO day_exercises (day_id, order_index, name, muscle_group) VALUES (?, ?, ?, ?);',
        [dayId, j, ex.name, ex.muscleGroup]
      );
      const exId = exInsert.insertId;

      for (let k = 0; k < ex.sets.length; k += 1) {
        const set = ex.sets[k];
        await executeSql(
          'INSERT INTO day_exercise_sets (day_exercise_id, set_index, rep_min, rep_max, target_rir, rest_seconds, target_weight) VALUES (?, ?, ?, ?, ?, ?, ?);',
          [
            exId,
            k,
            set.repMin,
            set.repMax,
            set.targetRir,
            set.restSeconds,
            set.targetWeight ?? null
          ]
        );
      }
    }
  }

  await executeSql('UPDATE programs SET active_version_id = ? WHERE id = ?;', [
    versionId,
    resolvedProgramId
  ]);
  await setActiveProgram(resolvedProgramId);
  return { programId: resolvedProgramId, versionId };
}

async function deleteProgram(programId) {
  const workouts = await executeSql(
    `SELECT COUNT(*) as count
     FROM workouts w
     JOIN program_days pd ON pd.id = w.day_id
     JOIN program_versions pv ON pv.id = pd.version_id
     WHERE pv.program_id = ?;`,
    [programId]
  );
  if (workouts.rows.item(0).count > 0) {
    throw new Error('Cannot delete plan with logged workouts.');
  }

  await executeSql(
    `DELETE FROM day_exercise_sets WHERE day_exercise_id IN (
      SELECT de.id FROM day_exercises de
      JOIN program_days pd ON pd.id = de.day_id
      JOIN program_versions pv ON pv.id = pd.version_id
      WHERE pv.program_id = ?
    );`,
    [programId]
  );
  await executeSql(
    `DELETE FROM day_exercises WHERE day_id IN (
      SELECT pd.id FROM program_days pd
      JOIN program_versions pv ON pv.id = pd.version_id
      WHERE pv.program_id = ?
    );`,
    [programId]
  );
  await executeSql(
    `DELETE FROM program_days WHERE version_id IN (
      SELECT id FROM program_versions WHERE program_id = ?
    );`,
    [programId]
  );
  await executeSql('DELETE FROM program_versions WHERE program_id = ?;', [programId]);
  await executeSql('DELETE FROM programs WHERE id = ?;', [programId]);

  const remaining = await getPrograms();
  const nextActive = remaining.length ? remaining[0].id : null;
  await setActiveProgram(nextActive);
  return nextActive;
}

async function seedDefaultProgram() {
  const existing = await executeSql('SELECT COUNT(*) as count FROM programs;');
  if (existing.rows.item(0).count > 0) return;

  const days = [
    {
      name: 'Day 1 - Push',
      isRest: false,
      exercises: [
        {
          name: 'Barbell Bench Press',
          muscleGroup: 'Chest',
          sets: [
            { repMin: 6, repMax: 8, targetRir: 2, restSeconds: 180 },
            { repMin: 6, repMax: 8, targetRir: 2, restSeconds: 180 },
            { repMin: 6, repMax: 8, targetRir: 2, restSeconds: 180 }
          ]
        },
        {
          name: 'Incline Dumbbell Press',
          muscleGroup: 'Chest',
          sets: [
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 150 },
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 150 }
          ]
        },
        {
          name: 'Seated Dumbbell Shoulder Press',
          muscleGroup: 'Delts',
          sets: [
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 120 },
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 120 }
          ]
        }
      ]
    },
    {
      name: 'Day 2 - Pull',
      isRest: false,
      exercises: [
        {
          name: 'Weighted Pull-ups',
          muscleGroup: 'Back',
          sets: [
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 },
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 },
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 }
          ]
        },
        {
          name: 'Barbell Row',
          muscleGroup: 'Back',
          sets: [
            { repMin: 6, repMax: 8, targetRir: 2, restSeconds: 150 },
            { repMin: 6, repMax: 8, targetRir: 2, restSeconds: 150 }
          ]
        },
        {
          name: 'EZ Bar Curl',
          muscleGroup: 'Biceps',
          sets: [
            { repMin: 8, repMax: 12, targetRir: 2, restSeconds: 90 },
            { repMin: 8, repMax: 12, targetRir: 2, restSeconds: 90 }
          ]
        }
      ]
    },
    {
      name: 'Day 3 - Legs',
      isRest: false,
      exercises: [
        {
          name: 'Back Squat',
          muscleGroup: 'Quads',
          sets: [
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 },
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 },
            { repMin: 5, repMax: 7, targetRir: 2, restSeconds: 180 }
          ]
        },
        {
          name: 'Romanian Deadlift',
          muscleGroup: 'Hamstrings',
          sets: [
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 150 },
            { repMin: 8, repMax: 10, targetRir: 2, restSeconds: 150 }
          ]
        },
        {
          name: 'Leg Press',
          muscleGroup: 'Quads',
          sets: [
            { repMin: 10, repMax: 12, targetRir: 2, restSeconds: 120 },
            { repMin: 10, repMax: 12, targetRir: 2, restSeconds: 120 }
          ]
        }
      ]
    },
    {
      name: 'Rest',
      isRest: true,
      exercises: []
    }
  ];

  await createProgramVersion('Hypertrophy Base', days);
}

async function startWorkout(dayId, isDeload) {
  const dayRes = await executeSql('SELECT * FROM program_days WHERE id = ?;', [dayId]);
  if (dayRes.rows.length === 0) throw new Error('Day not found');

  const prevWorkoutRes = await executeSql(
    'SELECT id FROM workouts WHERE day_id = ? ORDER BY date DESC LIMIT 1;',
    [dayId]
  );
  const prevWorkoutId = prevWorkoutRes.rows.length ? prevWorkoutRes.rows.item(0).id : null;
  const prefillMap = {};
  if (prevWorkoutId) {
    const prevExRes = await executeSql(
      'SELECT id, day_exercise_id FROM workout_exercises WHERE workout_id = ?;',
      [prevWorkoutId]
    );
    for (let i = 0; i < prevExRes.rows.length; i += 1) {
      const prevEx = prevExRes.rows.item(i);
      const prevSetRes = await executeSql(
        'SELECT * FROM workout_sets WHERE workout_exercise_id = ? ORDER BY set_index ASC;',
        [prevEx.id]
      );
      const setMap = {};
      for (let s = 0; s < prevSetRes.rows.length; s += 1) {
        const prevSet = prevSetRes.rows.item(s);
        setMap[prevSet.set_index] = prevSet;
      }
      prefillMap[prevEx.day_exercise_id] = setMap;
    }
  }

  const workoutInsert = await executeSql(
    'INSERT INTO workouts (day_id, date, is_deload) VALUES (?, ?, ?);',
    [dayId, new Date().toISOString(), isDeload ? 1 : 0]
  );
  const workoutId = workoutInsert.insertId;

  const exerciseRes = await executeSql(
    'SELECT * FROM day_exercises WHERE day_id = ? ORDER BY order_index ASC;',
    [dayId]
  );

  for (let i = 0; i < exerciseRes.rows.length; i += 1) {
    const ex = exerciseRes.rows.item(i);
    const setRes = await executeSql(
      'SELECT * FROM day_exercise_sets WHERE day_exercise_id = ? ORDER BY set_index ASC;',
      [ex.id]
    );

    const restSeconds = setRes.rows.length ? setRes.rows.item(0).rest_seconds : 120;
    const exInsert = await executeSql(
      'INSERT INTO workout_exercises (workout_id, day_exercise_id, order_index, name, muscle_group, rest_seconds) VALUES (?, ?, ?, ?, ?, ?);',
      [workoutId, ex.id, ex.order_index, ex.name, ex.muscle_group, restSeconds]
    );
    const workoutExId = exInsert.insertId;

    const volumeMultiplier = isDeload ? 0.7 : 1;
    const setCount = Math.max(1, Math.round(setRes.rows.length * volumeMultiplier));
    const targetRirBonus = isDeload ? 2 : 0;

    for (let s = 0; s < setCount; s += 1) {
      const template = setRes.rows.item(Math.min(s, setRes.rows.length - 1));
      const prefill = prefillMap[ex.id]?.[s];
      const initialWeight =
        prefill?.weight ?? template.target_weight ?? null;
      await executeSql(
        'INSERT INTO workout_sets (workout_exercise_id, set_index, target_rep_min, target_rep_max, target_rir, target_weight, weight, reps, actual_rir, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
        [
          workoutExId,
          s,
          template.rep_min,
          template.rep_max,
          template.target_rir + targetRirBonus,
          template.target_weight ?? null,
          initialWeight,
          prefill?.reps ?? null,
          prefill?.actual_rir ?? null,
          null
        ]
      );
    }
  }

  return workoutId;
}

async function getWorkout(workoutId) {
  const workoutRes = await executeSql('SELECT * FROM workouts WHERE id = ?;', [workoutId]);
  if (!workoutRes.rows.length) return null;
  const workout = workoutRes.rows.item(0);
  const exRes = await executeSql(
    'SELECT * FROM workout_exercises WHERE workout_id = ? ORDER BY order_index ASC;',
    [workoutId]
  );
  const exercises = [];
  for (let i = 0; i < exRes.rows.length; i += 1) {
    const ex = exRes.rows.item(i);
    const setRes = await executeSql(
      'SELECT * FROM workout_sets WHERE workout_exercise_id = ? ORDER BY set_index ASC;',
      [ex.id]
    );
    const sets = [];
    for (let j = 0; j < setRes.rows.length; j += 1) {
      sets.push(setRes.rows.item(j));
    }
    exercises.push({ ...ex, sets });
  }
  return { workout, exercises };
}

async function updateWorkoutSet(setId, data) {
  const { weight, reps, actualRir, note } = data;
  await executeSql(
    'UPDATE workout_sets SET weight = ?, reps = ?, actual_rir = ?, note = ? WHERE id = ?;',
    [weight, reps, actualRir, note, setId]
  );
}

async function getLatestWorkoutsForDay(dayId, limit = 2) {
  const res = await executeSql(
    'SELECT * FROM workouts WHERE day_id = ? ORDER BY date DESC LIMIT ?;',
    [dayId, limit]
  );
  const workouts = [];
  for (let i = 0; i < res.rows.length; i += 1) {
    workouts.push(res.rows.item(i));
  }
  return workouts;
}

async function getLatestWorkouts(limit = 2) {
  const res = await executeSql(
    'SELECT * FROM workouts ORDER BY date DESC LIMIT ?;',
    [limit]
  );
  const workouts = [];
  for (let i = 0; i < res.rows.length; i += 1) {
    workouts.push(res.rows.item(i));
  }
  return workouts;
}

async function getWorkoutSummary(workoutId) {
  const workout = await getWorkout(workoutId);
  if (!workout) return null;

  const volumeByMuscle = {};
  const rirIssues = [];

  workout.exercises.forEach((exercise) => {
    let previous = null;
    exercise.sets.forEach((set, idx) => {
      if (set.reps && set.reps > 0) {
        volumeByMuscle[exercise.muscle_group] =
          (volumeByMuscle[exercise.muscle_group] || 0) + 1;
      }
      if (
        previous &&
        previous.actual_rir !== null &&
        previous.actual_rir >= 3 &&
        set.reps !== null &&
        set.reps < set.target_rep_min
      ) {
        rirIssues.push({
          exercise: exercise.name,
          setIndex: idx + 1,
          message: 'High RIR then missed target reps next set.'
        });
      }
      previous = set;
    });
  });

  return { volumeByMuscle, rirIssues };
}

async function getWeeklyVolume() {
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const res = await executeSql(
    `SELECT we.muscle_group as muscle, ws.reps as reps, w.date as date
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.date >= ?;`,
    [since.toISOString()]
  );

  const volume = {};
  const frequency = {};
  for (let i = 0; i < res.rows.length; i += 1) {
    const row = res.rows.item(i);
    if (row.reps !== null && row.reps > 0) {
      volume[row.muscle] = (volume[row.muscle] || 0) + 1;
      const dayKey = row.date.slice(0, 10);
      frequency[row.muscle] = frequency[row.muscle] || new Set();
      frequency[row.muscle].add(dayKey);
    }
  }

  const frequencyCount = {};
  Object.keys(frequency).forEach((muscle) => {
    frequencyCount[muscle] = frequency[muscle].size;
  });

  return { volume, frequency: frequencyCount };
}

async function getWorkoutHistory() {
  const res = await executeSql(
    `SELECT w.id, w.date, w.is_deload, pd.name as day_name
     FROM workouts w
     JOIN program_days pd ON pd.id = w.day_id
     ORDER BY w.date DESC;`
  );
  const history = [];
  for (let i = 0; i < res.rows.length; i += 1) {
    history.push(res.rows.item(i));
  }
  return history;
}

async function deleteWorkout(workoutId) {
  await executeSql(
    `DELETE FROM workout_sets WHERE workout_exercise_id IN (
      SELECT id FROM workout_exercises WHERE workout_id = ?
    );`,
    [workoutId]
  );
  await executeSql('DELETE FROM workout_exercises WHERE workout_id = ?;', [workoutId]);
  await executeSql('DELETE FROM workouts WHERE id = ?;', [workoutId]);
}

async function exportBackup() {
  const tables = [
    'programs',
    'program_versions',
    'program_days',
    'day_exercises',
    'day_exercise_sets',
    'workouts',
    'workout_exercises',
    'workout_sets',
    'app_settings'
  ];
  const data = {};
  for (let i = 0; i < tables.length; i += 1) {
    const table = tables[i];
    const res = await executeSql(`SELECT * FROM ${table};`);
    data[table] = res.rows._array || [];
  }
  return {
    version: 1,
    exported_at: new Date().toISOString(),
    tables: data
  };
}

async function importBackup(payload) {
  let backup = payload;
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    const cleaned = trimmed
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '');
    try {
      backup = JSON.parse(cleaned);
    } catch (error) {
      throw new Error('Invalid JSON. Make sure you paste only the backup text.');
    }
  }
  if (!backup || !backup.tables) {
    throw new Error('Invalid backup payload.');
  }
  const tables = backup.tables;

  await executeSql('PRAGMA foreign_keys = OFF;');

  await executeSql('DELETE FROM workout_sets;');
  await executeSql('DELETE FROM workout_exercises;');
  await executeSql('DELETE FROM workouts;');
  await executeSql('DELETE FROM day_exercise_sets;');
  await executeSql('DELETE FROM day_exercises;');
  await executeSql('DELETE FROM program_days;');
  await executeSql('DELETE FROM program_versions;');
  await executeSql('DELETE FROM programs;');
  await executeSql('DELETE FROM app_settings;');

  const insertRows = async (table, rows) => {
    if (!rows || rows.length === 0) return;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const columns = Object.keys(row);
      const placeholders = columns.map(() => '?').join(', ');
      const values = columns.map((col) =>
        row[col] === undefined ? null : row[col]
      );
      await executeSql(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders});`,
        values
      );
    }
  };

  await insertRows('programs', tables.programs);
  await insertRows('program_versions', tables.program_versions);
  await insertRows('program_days', tables.program_days);
  await insertRows('day_exercises', tables.day_exercises);
  await insertRows('day_exercise_sets', tables.day_exercise_sets);
  await insertRows('workouts', tables.workouts);
  await insertRows('workout_exercises', tables.workout_exercises);
  await insertRows('workout_sets', tables.workout_sets);
  await insertRows('app_settings', tables.app_settings);

  const settingsRes = await executeSql('SELECT * FROM app_settings WHERE id = 1;');
  if (settingsRes.rows.length === 0) {
    await executeSql(
      'INSERT INTO app_settings (id, active_program_id, enable_rir) VALUES (1, NULL, 1);'
    );
  }

  await executeSql('PRAGMA foreign_keys = ON;');
}

export {
  db,
  executeSql,
  initDb,
  seedDefaultProgram,
  getActiveProgram,
  getPrograms,
  getProgramById,
  setActiveProgram,
  createProgramVersion,
  deleteProgram,
  startWorkout,
  getWorkout,
  updateWorkoutSet,
  getLatestWorkoutsForDay,
  getLatestWorkouts,
  getWorkoutSummary,
  getWeeklyVolume,
  getWorkoutHistory,
  deleteWorkout,
  exportBackup,
  importBackup,
  getAppSettings,
  setRirEnabled
};
