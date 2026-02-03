import React, { useEffect, useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { getWorkoutHistory, getWorkout, deleteWorkout } from '../db';
import { formatDate } from '../utils';

function summarizeWorkout(workout) {
  let sets = 0;
  let tonnage = 0;
  let avgRir = 0;
  let rirCount = 0;

  workout.exercises.forEach((exercise) => {
    exercise.sets.forEach((set) => {
      if (set.reps && set.reps > 0) {
        sets += 1;
        if (set.weight) tonnage += set.weight * set.reps;
      }
      if (set.actual_rir !== null && set.actual_rir !== undefined) {
        avgRir += Number(set.actual_rir);
        rirCount += 1;
      }
    });
  });

  return {
    sets,
    tonnage,
    avgRir: rirCount ? avgRir / rirCount : null
  };
}

export default function HistoryScreen() {
  const [history, setHistory] = useState([]);
  const [details, setDetails] = useState({});
  const [confirmId, setConfirmId] = useState(null);

  const loadHistory = async () => {
    const items = await getWorkoutHistory();
    setHistory(items);
  };

  const loadDetails = async (workoutId) => {
    if (details[workoutId]) return;
    const workout = await getWorkout(workoutId);
    if (workout) {
      setDetails((prev) => ({
        ...prev,
        [workoutId]: {
          workout,
          summary: summarizeWorkout(workout)
        }
      }));
    }
  };

  const handleDelete = async (workoutId) => {
    await deleteWorkout(workoutId);
    setConfirmId(null);
    setDetails((prev) => {
      const next = { ...prev };
      delete next[workoutId];
      return next;
    });
    await loadHistory();
  };

  useEffect(() => {
    loadHistory();
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>History</Text>
      {history.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.subtle}>No sessions logged yet.</Text>
        </View>
      )}
      {history.map((item) => {
        const detail = details[item.id];
        return (
          <View key={item.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{item.day_name}</Text>
              <Text style={styles.subtle}>{formatDate(item.date)}</Text>
            </View>
            {item.is_deload ? (
              <Text style={styles.deloadTag}>Deload</Text>
            ) : null}

            {!detail && (
              <Pressable style={styles.outlineBtn} onPress={() => loadDetails(item.id)}>
                <Text style={styles.outlineBtnText}>View Details</Text>
              </Pressable>
            )}

            {detail && (
              <View style={styles.detailWrap}>
                <Text style={styles.subtle}>Total sets: {detail.summary.sets}</Text>
                <Text style={styles.subtle}>
                  Total tonnage: {detail.summary.tonnage.toFixed(1)}
                </Text>
                {detail.summary.avgRir !== null && (
                  <Text style={styles.subtle}>
                    Avg RIR: {detail.summary.avgRir.toFixed(1)}
                  </Text>
                )}

                {detail.workout.exercises.map((exercise) => (
                  <View key={exercise.id} style={styles.exerciseCard}>
                    <Text style={styles.exerciseTitle}>{exercise.name}</Text>
                    {exercise.sets.map((set) => (
                      <Text key={set.id} style={styles.subtle}>
                        Set {set.set_index + 1}: {set.weight ?? '—'} x {set.reps ?? '—'} @ RIR {set.actual_rir ?? '—'}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            )}

            <View style={styles.deleteRow}>
              {confirmId === item.id ? (
                <View style={styles.rowAlign}>
                  <Pressable
                    style={styles.deleteBtn}
                    onPress={() => handleDelete(item.id)}
                  >
                    <Text style={styles.deleteBtnText}>Confirm Remove</Text>
                  </Pressable>
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => setConfirmId(null)}
                  >
                    <Text style={styles.outlineBtnText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={styles.outlineBtn}
                  onPress={() => setConfirmId(item.id)}
                >
                  <Text style={styles.outlineBtnText}>Remove Session</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40
  },
  title: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 8,
    fontSize: 16
  },
  card: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14,
    marginBottom: 16
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  rowAlign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  cardTitle: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  subtle: {
    color: '#9CA3AF'
  },
  deloadTag: {
    color: '#FBBF24',
    marginTop: 6,
    fontWeight: '600'
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#374151',
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10
  },
  outlineBtnText: {
    color: '#E5E7EB',
    fontWeight: '600'
  },
  detailWrap: {
    marginTop: 10
  },
  exerciseCard: {
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 10,
    marginTop: 10
  },
  exerciseTitle: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginBottom: 4
  },
  deleteRow: {
    marginTop: 10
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
  }
});
