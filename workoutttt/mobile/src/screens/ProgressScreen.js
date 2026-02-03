import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  View,
  Text,
  Pressable,
  StyleSheet
} from 'react-native';
import {
  getActiveProgram,
  getLatestWorkouts,
  getLatestWorkoutsForDay,
  getWorkout,
  getWeeklyVolume,
  getWorkoutSummary
} from '../db';
import { formatDate } from '../utils';

const VOLUME_LIMIT = 20;
const FREQUENCY_LIMIT = 3;

function sumTonnage(exercise) {
  return exercise.sets.reduce((acc, set) => {
    if (set.weight && set.reps) {
      return acc + set.weight * set.reps;
    }
    return acc;
  }, 0);
}

function sumWorkoutTonnage(workout) {
  return workout.exercises.reduce((acc, exercise) => acc + sumTonnage(exercise), 0);
}

export default function ProgressScreen({ rirEnabled }) {
  const [mode, setMode] = useState('overall');
  const [program, setProgram] = useState(null);
  const [selectedDayId, setSelectedDayId] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [weekly, setWeekly] = useState({ volume: {}, frequency: {} });
  const [rirIssues, setRirIssues] = useState([]);
  const [stall, setStall] = useState(null);

  const loadWeekly = async () => {
    const weeklyData = await getWeeklyVolume();
    setWeekly(weeklyData);
  };

  const loadProgram = async () => {
    const active = await getActiveProgram();
    setProgram(active);
    if (active?.days?.length && !selectedDayId) {
      const firstDay = active.days.find((day) => !day.is_rest);
      if (firstDay) setSelectedDayId(firstDay.id);
    }
  };

  const loadOverallComparison = async () => {
    const workouts = await getLatestWorkouts(3);
    if (workouts.length === 0) {
      setComparison(null);
      setRirIssues([]);
      setStall(null);
      return;
    }

    const latest = await getWorkout(workouts[0].id);
    const previous = workouts[1] ? await getWorkout(workouts[1].id) : null;
    const summary = await getWorkoutSummary(workouts[0].id);
    setRirIssues(summary?.rirIssues || []);

    if (latest && previous) {
      const latestDate = new Date(latest.workout.date);
      const prevDate = new Date(previous.workout.date);
      const diffDays = Math.ceil((latestDate - prevDate) / (1000 * 60 * 60 * 24));
      const latestTonnage = sumWorkoutTonnage(latest);
      const prevTonnage = sumWorkoutTonnage(previous);
      setStall(latestTonnage <= prevTonnage && diffDays >= 14 ? { days: diffDays } : null);
    } else {
      setStall(null);
    }

    setComparison({ latest, previous });
  };

  const loadDayComparison = async (dayId) => {
    if (!dayId) return;
    const workouts = await getLatestWorkoutsForDay(dayId, 3);
    if (workouts.length === 0) {
      setComparison(null);
      setRirIssues([]);
      setStall(null);
      return;
    }

    const latest = await getWorkout(workouts[0].id);
    const previous = workouts[1] ? await getWorkout(workouts[1].id) : null;
    const summary = await getWorkoutSummary(workouts[0].id);
    setRirIssues(summary?.rirIssues || []);

    if (latest && previous) {
      const latestDate = new Date(latest.workout.date);
      const prevDate = new Date(previous.workout.date);
      const diffDays = Math.ceil((latestDate - prevDate) / (1000 * 60 * 60 * 24));
      const improvements = latest.exercises.some((exercise, idx) => {
        const prevExercise = previous.exercises[idx];
        if (!prevExercise) return false;
        return sumTonnage(exercise) > sumTonnage(prevExercise);
      });
      setStall(!improvements && diffDays >= 14 ? { days: diffDays } : null);
    } else {
      setStall(null);
    }

    setComparison({ latest, previous });
  };

  useEffect(() => {
    loadWeekly();
    loadProgram();
  }, []);

  useEffect(() => {
    if (mode === 'overall') {
      loadOverallComparison();
    } else {
      loadDayComparison(selectedDayId);
    }
  }, [mode, selectedDayId]);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Progress Mode</Text>
        <View style={styles.toggleRow}>
          <Pressable
            style={[styles.toggleBtn, mode === 'overall' && styles.toggleBtnActive]}
            onPress={() => setMode('overall')}
          >
            <Text style={styles.toggleText}>Overall</Text>
          </Pressable>
          <Pressable
            style={[styles.toggleBtn, mode === 'day' && styles.toggleBtnActive]}
            onPress={() => setMode('day')}
          >
            <Text style={styles.toggleText}>Day-wise</Text>
          </Pressable>
        </View>
      </View>

      {mode === 'day' && (
        <View style={styles.card}>
          <Text style={styles.title}>Select Day</Text>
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
        </View>
      )}

      {comparison?.latest ? (
        <View style={styles.card}>
          <Text style={styles.title}>
            {mode === 'overall' ? 'Overall Progress' : 'Day Progress'}
          </Text>
          <Text style={styles.subtle}>
            Latest: {formatDate(comparison.latest.workout.date)}
          </Text>
          <Text style={styles.subtle}>
            Previous: {comparison.previous ? formatDate(comparison.previous.workout.date) : '—'}
          </Text>

          {mode === 'overall' && comparison.previous && (
            <Text style={styles.subtle}>
              Total tonnage: {sumWorkoutTonnage(comparison.latest).toFixed(1)} ({
                sumWorkoutTonnage(comparison.latest) - sumWorkoutTonnage(comparison.previous) >= 0
                  ? '+'
                  : ''
              }
              {(sumWorkoutTonnage(comparison.latest) -
                sumWorkoutTonnage(comparison.previous)).toFixed(1)})
            </Text>
          )}

          {mode === 'day' &&
            comparison.latest.exercises.map((exercise, idx) => {
              const prevExercise = comparison.previous?.exercises[idx];
              const latestTonnage = sumTonnage(exercise);
              const prevTonnage = prevExercise ? sumTonnage(prevExercise) : 0;
              const delta = latestTonnage - prevTonnage;
              return (
                <View key={exercise.id} style={styles.exerciseCard}>
                  <Text style={styles.exerciseTitle}>{exercise.name}</Text>
                  <Text style={styles.subtle}>
                    Tonnage: {latestTonnage.toFixed(1)} ({delta >= 0 ? '+' : ''}{delta.toFixed(1)})
                  </Text>
                </View>
              );
            })}

          {stall && (
            <View style={styles.alert}>
              <Text style={styles.alertText}>
                Stall detected: {stall.days} days without improvement.
              </Text>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.subtle}>
            {mode === 'overall' ? 'No workouts logged yet.' : 'No workouts logged for this day.'}
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Weekly Volume & Frequency</Text>
        {Object.keys(weekly.volume).length === 0 && (
          <Text style={styles.subtle}>Log a workout to see volume metrics.</Text>
        )}
        {Object.entries(weekly.volume).map(([muscle, sets]) => {
          const freq = weekly.frequency[muscle] || 0;
          const volumeFlag = sets > VOLUME_LIMIT;
          const freqFlag = freq > FREQUENCY_LIMIT;
          return (
            <View key={muscle} style={styles.metricRow}>
              <Text style={styles.metricName}>{muscle}</Text>
              <Text style={styles.metricValue}>Sets: {sets} | Freq: {freq}x</Text>
              {(volumeFlag || freqFlag) && (
                <Text style={styles.alertText}>
                  {volumeFlag ? 'High volume' : ''} {freqFlag ? 'High frequency' : ''}
                </Text>
              )}
            </View>
          );
        })}
      </View>

      {rirEnabled && (
        <View style={styles.card}>
          <Text style={styles.title}>RIR Consistency</Text>
          {rirIssues.length === 0 ? (
            <Text style={styles.subtle}>No inconsistencies detected.</Text>
          ) : (
            rirIssues.map((issue, idx) => (
              <View key={`rir-${idx}`} style={styles.alert}>
                <Text style={styles.alertText}>
                  {issue.exercise} set {issue.setIndex}: {issue.message}
                </Text>
              </View>
            ))
          )}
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
  card: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14,
    marginBottom: 16
  },
  title: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 8
  },
  subtle: {
    color: '#9CA3AF'
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8
  },
  toggleBtn: {
    backgroundColor: '#111827',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999
  },
  toggleBtnActive: {
    backgroundColor: '#2563EB'
  },
  toggleText: {
    color: '#F9FAFB',
    fontWeight: '600'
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
  exerciseCard: {
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 10,
    marginTop: 10
  },
  exerciseTitle: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  alert: {
    backgroundColor: '#1F2937',
    padding: 10,
    borderRadius: 10,
    marginTop: 10
  },
  alertText: {
    color: '#FCA5A5'
  },
  metricRow: {
    marginTop: 8
  },
  metricName: {
    color: '#E5E7EB',
    fontWeight: '600'
  },
  metricValue: {
    color: '#9CA3AF'
  }
});
