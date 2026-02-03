import React, { useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  Switch
} from 'react-native';
import {
  getActiveProgram,
  getLatestWorkoutsForDay,
  startWorkout,
  getWorkout,
  updateWorkoutSet
} from '../db';
import { formatDate } from '../utils';

const WEIGHT_STEP = 2.5;

function sumTonnage(exercise) {
  return exercise.sets.reduce((acc, set) => {
    if (set.weight && set.reps) {
      return acc + set.weight * set.reps;
    }
    return acc;
  }, 0);
}

function computeSummary(workout) {
  if (!workout) return null;
  let totalSets = 0;
  let totalTonnage = 0;
  let totalRir = 0;
  let rirCount = 0;
  workout.exercises.forEach((exercise) => {
    exercise.sets.forEach((set) => {
      if (set.reps && set.reps > 0) {
        totalSets += 1;
        if (set.weight) {
          totalTonnage += set.weight * set.reps;
        }
      }
      if (set.actual_rir !== null && set.actual_rir !== undefined) {
        totalRir += Number(set.actual_rir);
        rirCount += 1;
      }
    });
  });
  return {
    totalSets,
    totalTonnage,
    avgRir: rirCount ? totalRir / rirCount : null
  };
}

function shouldProgress(exercise) {
  if (!exercise.sets.length) return false;
  return exercise.sets.every((set) => {
    if (set.reps === null || set.actual_rir === null) return false;
    const repsHit = set.reps >= set.target_rep_max;
    const rirGood = set.actual_rir <= set.target_rir + 1;
    return repsHit && rirGood;
  });
}

export default function WorkoutScreen({
  onRestStart,
  onWorkoutEnd,
  programs,
  activeProgramId,
  onSelectProgram,
  onDeleteProgram,
  onGoToProgram,
  rirEnabled,
  onToggleRir
}) {
  const [program, setProgram] = useState(null);
  const [selectedDayId, setSelectedDayId] = useState(null);
  const [workout, setWorkout] = useState(null);
  const [isDeload, setIsDeload] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeSet, setActiveSet] = useState({ exerciseIndex: 0, setIndex: 0 });
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
  const [undoKey, setUndoKey] = useState(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState(null);
  const [lastSummary, setLastSummary] = useState(null);
  const [deloadSuggestion, setDeloadSuggestion] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const scrollRef = useRef(null);
  const setRefs = useRef({});
  const exerciseRefs = useRef({});

  const loadProgram = async () => {
    const active = await getActiveProgram();
    setProgram(active);
  };

  const loadWorkout = async (workoutId) => {
    const data = await getWorkout(workoutId);
    setWorkout(data);
  };

  const loadDeloadSuggestion = async (dayId) => {
    if (!dayId) {
      setDeloadSuggestion(null);
      return;
    }
    const workouts = await getLatestWorkoutsForDay(dayId, 2);
    if (workouts.length < 2) {
      setDeloadSuggestion(null);
      return;
    }
    const latest = await getWorkout(workouts[0].id);
    const previous = await getWorkout(workouts[1].id);
    if (!latest || !previous) {
      setDeloadSuggestion(null);
      return;
    }
    const latestDate = new Date(latest.workout.date);
    const prevDate = new Date(previous.workout.date);
    const diffDays = Math.ceil((latestDate - prevDate) / (1000 * 60 * 60 * 24));
    const improvements = latest.exercises.some((exercise, idx) => {
      const prevExercise = previous.exercises[idx];
      if (!prevExercise) return false;
      return sumTonnage(exercise) > sumTonnage(prevExercise);
    });
    setDeloadSuggestion(!improvements && diffDays >= 14 ? { days: diffDays } : null);
  };

  useEffect(() => {
    loadProgram();
  }, []);

  useEffect(() => {
    loadProgram();
    setSelectedDayId(null);
  }, [activeProgramId]);

  useEffect(() => {
    loadDeloadSuggestion(selectedDayId);
  }, [selectedDayId]);

  const handleStart = async () => {
    if (!selectedDayId) return;
    setLoading(true);
    const workoutId = await startWorkout(selectedDayId, isDeload);
    await loadWorkout(workoutId);
    setActiveSet({ exerciseIndex: 0, setIndex: 0 });
    setUndoKey(null);
    setLastSummary(null);
    setIsLocked(false);
    setLoading(false);
    setTimeout(() => scrollToExercise('0', 16), 80);
  };

  const handleEndWorkout = () => {
    setLastSummary(computeSummary(workout));
    setWorkout(null);
    setActiveSet({ exerciseIndex: 0, setIndex: 0 });
    setUndoKey(null);
    setConfirmDeleteKey(null);
    setIsLocked(false);
    if (onWorkoutEnd) onWorkoutEnd();
  };

  const handleSetChange = (exerciseIndex, setIndex, patch) => {
    const next = { ...workout };
    const set = next.exercises[exerciseIndex].sets[setIndex];
    next.exercises[exerciseIndex].sets[setIndex] = { ...set, ...patch };
    setWorkout(next);
  };

  const handleSaveSet = async (exerciseIndex, setIndex) => {
    const set = workout.exercises[exerciseIndex].sets[setIndex];
    await updateWorkoutSet(set.id, {
      weight: set.weight !== '' ? Number(set.weight) : null,
      reps: set.reps !== '' ? Number(set.reps) : null,
      actualRir: rirEnabled && set.actual_rir !== '' ? Number(set.actual_rir) : null,
      note: set.note || null
    });
    const exercise = workout.exercises[exerciseIndex];
    if (onRestStart) {
      onRestStart(exercise.rest_seconds, exercise.name);
    }
  };

  const handleClearSet = async (exerciseIndex, setIndex) => {
    const set = workout.exercises[exerciseIndex].sets[setIndex];
    await updateWorkoutSet(set.id, {
      weight: null,
      reps: null,
      actualRir: null,
      note: null
    });
    handleSetChange(exerciseIndex, setIndex, {
      weight: null,
      reps: null,
      actual_rir: null,
      note: ''
    });
    setConfirmDeleteKey(null);
  };

  const getNextSetPosition = (exerciseIndex, setIndex) => {
    const currentExercise = workout.exercises[exerciseIndex];
    if (setIndex + 1 < currentExercise.sets.length) {
      return { exerciseIndex, setIndex: setIndex + 1 };
    }
    if (exerciseIndex + 1 < workout.exercises.length) {
      return { exerciseIndex: exerciseIndex + 1, setIndex: 0 };
    }
    return { exerciseIndex, setIndex };
  };

  const scrollToKey = (key, offset = 12) => {
    const node = setRefs.current[key];
    const scrollNode = scrollRef.current;
    if (!node || !scrollNode) return;
    const target = scrollNode.getInnerViewNode ? scrollNode.getInnerViewNode() : scrollNode;
    node.measureLayout(
      target,
      (_, y) => {
        scrollNode.scrollTo({ y: Math.max(0, y - offset), animated: true });
      },
      () => {}
    );
  };

  const scrollToExercise = (key, offset = 24) => {
    const node = exerciseRefs.current[key];
    const scrollNode = scrollRef.current;
    if (!node || !scrollNode) return;
    const target = scrollNode.getInnerViewNode ? scrollNode.getInnerViewNode() : scrollNode;
    node.measureLayout(
      target,
      (_, y) => {
        scrollNode.scrollTo({ y: Math.max(0, y - offset), animated: true });
      },
      () => {}
    );
  };

  const handleNextSet = async (exerciseIndex, setIndex) => {
    const currentKey = `${exerciseIndex}-${setIndex}`;
    await handleSaveSet(exerciseIndex, setIndex);
    const nextPos = getNextSetPosition(exerciseIndex, setIndex);
    const nextKey = `${nextPos.exerciseIndex}-${nextPos.setIndex}`;
    setActiveSet(nextPos);
    setUndoKey(currentKey);
    setTimeout(() => {
      if (nextPos.setIndex === 0 && nextPos.exerciseIndex !== exerciseIndex) {
        scrollToExercise(`${nextPos.exerciseIndex}`, 16);
      } else {
        scrollToKey(nextKey, 40);
      }
    }, 50);
  };

  const handleUndoNext = (exerciseIndex, setIndex) => {
    const key = `${exerciseIndex}-${setIndex}`;
    setActiveSet({ exerciseIndex, setIndex });
    setUndoKey(null);
    setTimeout(() => scrollToKey(key, 40), 50);
  };

  const handleSameAsLast = (exerciseIndex, setIndex) => {
    if (setIndex === 0) return;
    const prev = workout.exercises[exerciseIndex].sets[setIndex - 1];
    handleSetChange(exerciseIndex, setIndex, {
      weight: prev.weight || '',
      reps: prev.reps || '',
      actual_rir: prev.actual_rir || ''
    });
  };

  const adjustWeight = (exerciseIndex, setIndex, delta) => {
    const current = workout.exercises[exerciseIndex].sets[setIndex].weight;
    const next = (Number(current) || 0) + delta;
    handleSetChange(exerciseIndex, setIndex, { weight: Math.max(0, next).toString() });
  };

  const activePlan = programs?.find((plan) => plan.id === activeProgramId);
  const hasPlans = programs && programs.length > 0;

  return (
    <ScrollView ref={scrollRef} contentContainerStyle={styles.container}>
      <View style={styles.selectorCard}>
        {!hasPlans && (
          <View style={styles.emptyPlanCard}>
            <Text style={styles.emptyPlanTitle}>No plan yet</Text>
            <Text style={styles.subtle}>
              Create your first plan to start training.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={onGoToProgram}>
              <Text style={styles.primaryBtnText}>Build First Plan</Text>
            </Pressable>
          </View>
        )}
        {lastSummary && (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryTitle}>Session Summary</Text>
            <Text style={styles.subtle}>Total sets logged: {lastSummary.totalSets}</Text>
            <Text style={styles.subtle}>
              Total tonnage: {lastSummary.totalTonnage.toFixed(1)}
            </Text>
            {lastSummary.avgRir !== null && (
              <Text style={styles.subtle}>
                Avg RIR: {lastSummary.avgRir.toFixed(1)}
              </Text>
            )}
            <Pressable style={styles.outlineBtn} onPress={() => setLastSummary(null)}>
              <Text style={styles.outlineBtnText}>Dismiss</Text>
            </Pressable>
          </View>
        )}
        {hasPlans && (
          <>
            <Text style={styles.title}>Training Plan</Text>
            <View style={styles.planRow}>
              {programs?.map((plan) => (
                <Pressable
                  key={plan.id}
                  style={[styles.planBtn, plan.id === activeProgramId && styles.planBtnActive]}
                  onPress={() => onSelectProgram(plan.id)}
                >
                  <Text style={styles.planBtnText}>{plan.name}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.subtle}>RIR tracking</Text>
              <Switch
                value={!!rirEnabled}
                onValueChange={(val) => onToggleRir && onToggleRir(val)}
              />
            </View>
            <Text style={styles.title}>Select Training Day</Text>
            {program?.days
              ?.filter((day) => !day.is_rest)
              .map((day) => (
                <Pressable
                  key={day.id}
                  style={[styles.dayBtn, selectedDayId === day.id && styles.dayBtnActive]}
                  onPress={() => setSelectedDayId(day.id)}
                >
                  <Text style={styles.dayBtnText}>{day.name}</Text>
                </Pressable>
              ))}
            <View style={styles.rowBetween}>
              <Text style={styles.subtle}>Deload mode</Text>
              <Pressable
                style={[styles.toggleBtn, isDeload && styles.toggleBtnActive]}
                onPress={() => setIsDeload((prev) => !prev)}
              >
                <Text style={styles.toggleBtnText}>{isDeload ? 'On' : 'Off'}</Text>
              </Pressable>
            </View>
            {deloadSuggestion && !isDeload && (
              <View style={styles.deloadCard}>
                <Text style={styles.alertText}>
                  No progress for {deloadSuggestion.days} days. Consider a deload.
                </Text>
                <Pressable style={styles.primaryBtnSmall} onPress={() => setIsDeload(true)}>
                  <Text style={styles.primaryBtnText}>Enable Deload</Text>
                </Pressable>
              </View>
            )}
            {programs?.length > 1 && activePlan && (
              <View style={styles.deletePlanWrap}>
                {confirmDeletePlanId === activePlan.id ? (
                  <View style={styles.rowAlign}>
                    <Pressable
                      style={styles.deleteBtn}
                      onPress={() => onDeleteProgram(activePlan.id)}
                    >
                      <Text style={styles.deleteBtnText}>Confirm Delete Plan</Text>
                    </Pressable>
                    <Pressable
                      style={styles.outlineBtn}
                      onPress={() => setConfirmDeletePlanId(null)}
                    >
                      <Text style={styles.outlineBtnText}>Cancel</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => setConfirmDeletePlanId(activePlan.id)}
                  >
                    <Text style={styles.outlineBtnText}>Delete Selected Plan</Text>
                  </Pressable>
                )}
              </View>
            )}
            <Pressable
              style={[styles.primaryBtn, (loading || !selectedDayId) && styles.disabledBtn]}
              onPress={handleStart}
              disabled={loading || !selectedDayId}
            >
              <Text style={styles.primaryBtnText}>Start Workout</Text>
            </Pressable>
          </>
        )}
      </View>

      {workout && (
        <View style={styles.workoutCard}>
          <Text style={styles.workoutTitle}>
            Workout - {formatDate(workout.workout.date)}
          </Text>
          {workout.exercises.map((exercise, exIndex) => (
            <View
              key={exercise.id}
              ref={(node) => {
                if (node) exerciseRefs.current[`${exIndex}`] = node;
              }}
              style={styles.exerciseCard}
            >
              <Text style={styles.exerciseTitle}>{exercise.name}</Text>
              <Text style={styles.subtle}>{exercise.muscle_group}</Text>
              {shouldProgress(exercise) && rirEnabled && (
                <Text style={styles.progressHint}>Progression: add 2.5-5% next session.</Text>
              )}

              {exercise.sets.map((set, setIndex) => {
                const key = `${exIndex}-${setIndex}`;
                const isActive =
                  activeSet.exerciseIndex === exIndex && activeSet.setIndex === setIndex;
                const isUndo = undoKey === key;
                return (
                  <View
                    key={set.id}
                    ref={(node) => {
                      if (node) setRefs.current[key] = node;
                    }}
                    style={[styles.setCard, isActive && styles.setCardActive]}
                  >
                    <Text style={styles.setTitle}>Set {setIndex + 1}</Text>
                    <View style={styles.targetRow}>
                      <Text style={styles.targetLabel}>Target Reps</Text>
                      <Text style={styles.targetValue}>
                        {set.target_rep_min}-{set.target_rep_max}
                      </Text>
                      {rirEnabled && (
                        <>
                          <Text style={styles.targetLabel}>Target RIR</Text>
                          <Text style={styles.targetValue}>{set.target_rir}</Text>
                        </>
                      )}
                      <Text style={styles.targetLabel}>Target Wt</Text>
                      <Text style={styles.targetValue}>
                        {set.target_weight !== null && set.target_weight !== undefined
                          ? set.target_weight
                          : '—'}
                      </Text>
                      <Text style={styles.targetLabel}>Rest</Text>
                      <Text style={styles.targetValue}>{exercise.rest_seconds}s</Text>
                    </View>

                    <View style={styles.rowWrap}>
                      <View style={styles.inputGroup}>
                        <Text style={styles.subtle}>Weight</Text>
                        <View style={styles.rowAlign}>
                          <Pressable
                            style={[styles.adjustBtn, isLocked && styles.disabledBtn]}
                            onPress={() => adjustWeight(exIndex, setIndex, -WEIGHT_STEP)}
                            disabled={isLocked}
                          >
                            <Text style={styles.btnText}>-</Text>
                          </Pressable>
                          <TextInput
                            style={styles.inputMini}
                            value={set.weight !== null ? String(set.weight) : ''}
                            onChangeText={(text) =>
                              handleSetChange(exIndex, setIndex, { weight: text })
                            }
                            keyboardType="numeric"
                            editable={!isLocked}
                          />
                          <Pressable
                            style={[styles.adjustBtn, isLocked && styles.disabledBtn]}
                            onPress={() => adjustWeight(exIndex, setIndex, WEIGHT_STEP)}
                            disabled={isLocked}
                          >
                            <Text style={styles.btnText}>+</Text>
                          </Pressable>
                        </View>
                      </View>
                      <View style={styles.inputGroup}>
                        <Text style={styles.subtle}>Reps</Text>
                        <TextInput
                          style={styles.inputMini}
                          value={set.reps !== null ? String(set.reps) : ''}
                          onChangeText={(text) =>
                            handleSetChange(exIndex, setIndex, { reps: text })
                          }
                          keyboardType="numeric"
                          editable={!isLocked}
                        />
                      </View>
                      {rirEnabled && (
                        <View style={styles.inputGroup}>
                          <Text style={styles.subtle}>Actual RIR</Text>
                          <TextInput
                            style={styles.inputMini}
                            value={set.actual_rir !== null ? String(set.actual_rir) : ''}
                            onChangeText={(text) =>
                              handleSetChange(exIndex, setIndex, { actual_rir: text })
                            }
                            keyboardType="numeric"
                            editable={!isLocked}
                          />
                        </View>
                      )}
                    </View>
                    <TextInput
                      style={styles.input}
                      value={set.note || ''}
                      onChangeText={(text) => handleSetChange(exIndex, setIndex, { note: text })}
                      placeholder="Optional note"
                      placeholderTextColor="#6B7280"
                      editable={!isLocked}
                    />
                    <View style={styles.rowBetween}>
                      <Pressable
                        style={[styles.outlineBtn, isLocked && styles.disabledBtn]}
                        onPress={() => handleSameAsLast(exIndex, setIndex)}
                        disabled={isLocked}
                      >
                        <Text style={styles.outlineBtnText}>Same as last</Text>
                      </Pressable>
                      <View style={styles.rowAlign}>
                        <Pressable
                          style={[styles.primaryBtnSmallGhost, isLocked && styles.disabledBtn]}
                          onPress={() => handleSaveSet(exIndex, setIndex)}
                          disabled={isLocked}
                        >
                          <Text style={styles.primaryBtnText}>Log Set</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.primaryBtnSmall, isLocked && styles.disabledBtn]}
                          onPress={() =>
                            isUndo
                              ? handleUndoNext(exIndex, setIndex)
                              : handleNextSet(exIndex, setIndex)
                          }
                          disabled={isLocked}
                        >
                          <Text style={styles.primaryBtnText}>{isUndo ? 'Undo' : 'Next Set'}</Text>
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.deleteRow}>
                      {confirmDeleteKey === key ? (
                        <View style={styles.rowAlign}>
                          <Pressable
                            style={[styles.deleteBtn, isLocked && styles.disabledBtn]}
                            onPress={() => handleClearSet(exIndex, setIndex)}
                            disabled={isLocked}
                          >
                            <Text style={styles.deleteBtnText}>Confirm Delete</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.outlineBtn, isLocked && styles.disabledBtn]}
                            onPress={() => setConfirmDeleteKey(null)}
                            disabled={isLocked}
                          >
                            <Text style={styles.outlineBtnText}>Cancel</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          style={[styles.outlineBtn, isLocked && styles.disabledBtn]}
                          onPress={() => setConfirmDeleteKey(key)}
                          disabled={isLocked}
                        >
                          <Text style={styles.outlineBtnText}>Delete Log</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
          <View style={styles.rowBetween}>
            <Text style={styles.subtle}>Session lock</Text>
            <Pressable
              style={[styles.outlineBtn, isLocked && styles.toggleBtnActive]}
              onPress={() => setIsLocked((prev) => !prev)}
            >
              <Text style={styles.outlineBtnText}>{isLocked ? 'Unlock' : 'Lock'}</Text>
            </Pressable>
          </View>
          <Pressable style={styles.outlineBtn} onPress={handleEndWorkout}>
            <Text style={styles.outlineBtnText}>End Workout</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40
  },
  selectorCard: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14,
    marginBottom: 16
  },
  summaryCard: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12
  },
  emptyPlanCard: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    gap: 8
  },
  emptyPlanTitle: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  summaryTitle: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 6
  },
  title: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 8
  },
  dayBtn: {
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 8,
    marginBottom: 6
  },
  dayBtnActive: {
    borderWidth: 1,
    borderColor: '#2563EB'
  },
  dayBtnText: {
    color: '#E5E7EB'
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10
  },
  rowAlign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  toggleBtn: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999
  },
  toggleBtnActive: {
    backgroundColor: '#2563EB'
  },
  toggleBtnText: {
    color: '#F9FAFB',
    fontWeight: '600'
  },
  deloadCard: {
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
    gap: 8
  },
  deletePlanWrap: {
    marginTop: 10
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12
  },
  primaryBtnSmall: {
    backgroundColor: '#2563EB',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center'
  },
  primaryBtnSmallGhost: {
    backgroundColor: '#1F2937',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center'
  },
  primaryBtnText: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#374151',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10
  },
  outlineBtnText: {
    color: '#E5E7EB',
    fontWeight: '600'
  },
  deleteBtn: {
    backgroundColor: '#7F1D1D',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10
  },
  deleteBtnText: {
    color: '#FEE2E2',
    fontWeight: '700'
  },
  deleteRow: {
    marginTop: 10
  },
  disabledBtn: {
    opacity: 0.6
  },
  workoutCard: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14
  },
  workoutTitle: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 8
  },
  exerciseCard: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12
  },
  exerciseTitle: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  progressHint: {
    color: '#A7F3D0',
    marginTop: 4,
    fontWeight: '600'
  },
  setCard: {
    backgroundColor: '#0B1220',
    padding: 10,
    borderRadius: 10,
    marginTop: 10
  },
  setCardActive: {
    borderWidth: 1,
    borderColor: '#2563EB'
  },
  setTitle: {
    color: '#E5E7EB',
    fontWeight: '600'
  },
  subtle: {
    color: '#9CA3AF'
  },
  alertText: {
    color: '#FCA5A5',
    fontWeight: '600'
  },
  targetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6
  },
  targetLabel: {
    color: '#6B7280'
  },
  targetValue: {
    color: '#E5E7EB',
    fontWeight: '600',
    marginRight: 10
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8
  },
  inputGroup: {
    minWidth: 120
  },
  input: {
    backgroundColor: '#111827',
    color: '#F9FAFB',
    padding: 10,
    borderRadius: 8,
    marginTop: 8
  },
  inputMini: {
    backgroundColor: '#111827',
    color: '#F9FAFB',
    padding: 8,
    borderRadius: 8,
    width: 80,
    textAlign: 'center'
  },
  adjustBtn: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8
  },
  btnText: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  planRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12
  },
  planBtn: {
    backgroundColor: '#111827',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999
  },
  planBtnActive: {
    borderWidth: 1,
    borderColor: '#2563EB'
  },
  planBtnText: {
    color: '#E5E7EB',
    fontWeight: '600'
  }
});
