import React, { useEffect, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, Switch, StyleSheet, Alert } from 'react-native';

const emptySet = () => ({
  repMin: 8,
  repMax: 10,
  targetRir: 2,
  restSeconds: 120,
  targetWeight: ''
});
const emptyExercise = () => ({ name: '', muscleGroup: '', sets: [emptySet()] });
const emptyDay = () => ({ name: '', isRest: false, exercises: [emptyExercise()] });

export default function ProgramScreen({
  programs,
  activeProgram,
  onSelectProgram,
  onSave,
  draft,
  onDraftChange,
  rirEnabled,
  onToggleRir,
  onExportBackup,
  onImportBackup
}) {
  const [programName, setProgramName] = useState('');
  const [days, setDays] = useState([emptyDay()]);
  const [editingProgramId, setEditingProgramId] = useState(null);
  const [isNewPlan, setIsNewPlan] = useState(false);
  const [backupText, setBackupText] = useState('');
  const [backupStatus, setBackupStatus] = useState('');
  const isHydratingRef = React.useRef(false);
  const lastDraftRef = React.useRef(null);

  useEffect(() => {
    if (draft) {
      isHydratingRef.current = true;
      setProgramName(draft.programName || '');
      setDays(draft.days || [emptyDay()]);
      setEditingProgramId(draft.editingProgramId || null);
      setIsNewPlan(!!draft.isNewPlan);
      return;
    }
    if (!activeProgram || isNewPlan) return;
    setProgramName(activeProgram.program?.name || '');
    setEditingProgramId(activeProgram.program?.id || null);
    setDays(
      activeProgram.days.map((day) => ({
        name: day.name,
        isRest: !!day.is_rest,
        exercises: day.exercises.map((ex) => ({
          name: ex.name,
          muscleGroup: ex.muscle_group,
          sets: ex.sets.map((set) => ({
            repMin: set.rep_min,
            repMax: set.rep_max,
            targetRir: set.target_rir,
            restSeconds: set.rest_seconds,
            targetWeight: set.target_weight ?? ''
          }))
        }))
      }))
    );
  }, [activeProgram, isNewPlan, draft]);

  useEffect(() => {
    if (!onDraftChange) return;
    if (isHydratingRef.current) {
      isHydratingRef.current = false;
      return;
    }
    const nextDraft = {
      programName,
      days,
      editingProgramId,
      isNewPlan
    };
    const nextKey = JSON.stringify(nextDraft);
    if (lastDraftRef.current === nextKey) return;
    lastDraftRef.current = nextKey;
    onDraftChange(nextDraft);
  }, [programName, days, editingProgramId, isNewPlan, onDraftChange]);

  const updateDay = (index, patch) => {
    const next = [...days];
    next[index] = { ...next[index], ...patch };
    setDays(next);
  };

  const updateExercise = (dayIndex, exIndex, patch) => {
    const next = [...days];
    const ex = next[dayIndex].exercises[exIndex];
    next[dayIndex].exercises[exIndex] = { ...ex, ...patch };
    setDays(next);
  };

  const updateSet = (dayIndex, exIndex, setIndex, patch) => {
    const next = [...days];
    const set = next[dayIndex].exercises[exIndex].sets[setIndex];
    next[dayIndex].exercises[exIndex].sets[setIndex] = { ...set, ...patch };
    setDays(next);
  };

  const addDay = () => setDays((prev) => [...prev, emptyDay()]);
  const deleteDay = (dayIndex) => {
    setDays((prev) => prev.filter((_, idx) => idx !== dayIndex));
  };
  const addExercise = (dayIndex) => {
    const next = [...days];
    next[dayIndex].exercises.push(emptyExercise());
    setDays(next);
  };
  const deleteExercise = (dayIndex, exIndex) => {
    const next = [...days];
    next[dayIndex].exercises = next[dayIndex].exercises.filter((_, idx) => idx !== exIndex);
    setDays(next);
  };
  const addSet = (dayIndex, exIndex) => {
    const next = [...days];
    const sets = next[dayIndex].exercises[exIndex].sets;
    const lastSet = sets[sets.length - 1];
    const clone = lastSet ? { ...lastSet } : emptySet();
    next[dayIndex].exercises[exIndex].sets.push(clone);
    setDays(next);
  };
  const deleteSet = (dayIndex, exIndex, setIndex) => {
    const next = [...days];
    const sets = next[dayIndex].exercises[exIndex].sets;
    if (sets.length <= 1) return;
    next[dayIndex].exercises[exIndex].sets = sets.filter((_, idx) => idx !== setIndex);
    setDays(next);
  };

  const handleSave = () => {
    const trimmedDays = days.map((day) => ({
      ...day,
      name: day.name || 'Training Day',
      exercises: day.isRest
        ? []
        : day.exercises
            .filter((ex) => ex.name.trim())
            .map((ex) => ({
              ...ex,
              muscleGroup: ex.muscleGroup || 'Other',
                  sets: ex.sets.map((set) => ({
                    repMin: Number(set.repMin) || 0,
                    repMax: Number(set.repMax) || 0,
                    targetRir: rirEnabled ? Number(set.targetRir) || 0 : 0,
                    restSeconds: Number(set.restSeconds) || 0,
                targetWeight:
                  set.targetWeight === '' || set.targetWeight === null
                    ? null
                    : Number(set.targetWeight)
              }))
            }))
    }));
    onSave(programName || 'Hypertrophy Plan', trimmedDays, editingProgramId);
    setIsNewPlan(false);
  };

  const handleSelectPlan = (planId) => {
    setIsNewPlan(false);
    setEditingProgramId(planId);
    if (onDraftChange) {
      onDraftChange(null);
    }
    onSelectProgram(planId);
  };

  const handleNewPlan = () => {
    const freshDraft = {
      programName: '',
      days: [emptyDay()],
      editingProgramId: null,
      isNewPlan: true
    };
    setIsNewPlan(true);
    setEditingProgramId(null);
    setProgramName('');
    setDays([emptyDay()]);
    if (onDraftChange) {
      onDraftChange(freshDraft);
    }
  };

  const handleExport = async () => {
    if (!onExportBackup) return;
    const data = await onExportBackup();
    setBackupText(data);
    setBackupStatus('Backup generated below. Copy it and store safely.');
  };

  const handleImport = () => {
    if (!onImportBackup || !backupText.trim()) return;
    setBackupStatus('');
    const payload = backupText.trim();
    Alert.alert(
      'Restore Backup',
      'This will replace your current data with the backup. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: async () => {
            try {
              await onImportBackup(payload);
              setBackupStatus('Backup restored. Your plans and history are loaded.');
            } catch (error) {
              setBackupStatus(error?.message || 'Restore failed. Check that the backup text is valid.');
            }
          }
        }
      ]
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.sectionTitle}>Workout Plans</Text>
      <View style={styles.planRow}>
        {programs?.map((plan) => (
          <Pressable
            key={plan.id}
            style={[
              styles.planBtn,
              plan.id === activeProgram?.program?.id && styles.planBtnActive
            ]}
            onPress={() => handleSelectPlan(plan.id)}
          >
            <Text style={styles.planBtnText}>{plan.name}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={styles.outlineBtn} onPress={handleNewPlan}>
        <Text style={styles.outlineBtnText}>+ New Plan</Text>
      </Pressable>
      <View style={styles.rowBetween}>
        <Text style={styles.subtle}>RIR tracking</Text>
        <Switch
          value={!!rirEnabled}
          onValueChange={(val) => onToggleRir && onToggleRir(val)}
        />
      </View>

      <Text style={styles.label}>Plan Name</Text>
      <TextInput
        style={styles.input}
        value={programName}
        onChangeText={setProgramName}
        placeholder="Hypertrophy Base"
        placeholderTextColor="#6B7280"
      />

      {days.map((day, dayIndex) => (
        <View key={`day-${dayIndex}`} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Day {dayIndex + 1}</Text>
            <View style={styles.rowAlign}>
              <Text style={styles.subtle}>Rest</Text>
              <Switch
                value={day.isRest}
                onValueChange={(val) => updateDay(dayIndex, { isRest: val })}
              />
              <Pressable
                style={styles.deleteBtn}
                onPress={() => deleteDay(dayIndex)}
              >
                <Text style={styles.deleteBtnText}>Delete Day</Text>
              </Pressable>
            </View>
          </View>
          <TextInput
            style={styles.input}
            value={day.name}
            onChangeText={(text) => updateDay(dayIndex, { name: text })}
            placeholder="Day name"
            placeholderTextColor="#6B7280"
          />

          {!day.isRest &&
            day.exercises.map((exercise, exIndex) => (
              <View key={`ex-${dayIndex}-${exIndex}`} style={styles.exerciseCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Exercise {exIndex + 1}</Text>
                  <Pressable
                    style={styles.deleteBtn}
                    onPress={() => deleteExercise(dayIndex, exIndex)}
                  >
                    <Text style={styles.deleteBtnText}>Delete</Text>
                  </Pressable>
                </View>
                <TextInput
                  style={styles.input}
                  value={exercise.name}
                  onChangeText={(text) => updateExercise(dayIndex, exIndex, { name: text })}
                  placeholder="Exercise name"
                  placeholderTextColor="#6B7280"
                />
                <TextInput
                  style={styles.input}
                  value={exercise.muscleGroup}
                  onChangeText={(text) => updateExercise(dayIndex, exIndex, { muscleGroup: text })}
                  placeholder="Muscle group"
                  placeholderTextColor="#6B7280"
                />

                {exercise.sets.map((set, setIndex) => (
                  <View key={`set-${dayIndex}-${exIndex}-${setIndex}`} style={styles.setRow}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subtle}>Set {setIndex + 1}</Text>
                      <Pressable
                        style={[styles.deleteBtn, styles.deleteBtnTiny]}
                        onPress={() => deleteSet(dayIndex, exIndex, setIndex)}
                      >
                        <Text style={styles.deleteBtnText}>Delete Set</Text>
                      </Pressable>
                    </View>
                    <View style={styles.setGrid}>
                      <View style={styles.field}> 
                        <Text style={styles.fieldLabel}>Rep Min</Text>
                        <TextInput
                          style={styles.inputMini}
                          value={String(set.repMin)}
                          onChangeText={(text) =>
                            updateSet(dayIndex, exIndex, setIndex, { repMin: text })
                          }
                          keyboardType="numeric"
                        />
                      </View>
                      <View style={styles.field}> 
                        <Text style={styles.fieldLabel}>Rep Max</Text>
                        <TextInput
                          style={styles.inputMini}
                          value={String(set.repMax)}
                          onChangeText={(text) =>
                            updateSet(dayIndex, exIndex, setIndex, { repMax: text })
                          }
                          keyboardType="numeric"
                        />
                      </View>
                      {rirEnabled && (
                        <View style={styles.field}> 
                          <Text style={styles.fieldLabel}>Target RIR</Text>
                          <TextInput
                            style={styles.inputMini}
                            value={String(set.targetRir)}
                            onChangeText={(text) =>
                              updateSet(dayIndex, exIndex, setIndex, { targetRir: text })
                            }
                            keyboardType="numeric"
                          />
                        </View>
                      )}
                      <View style={styles.field}> 
                        <Text style={styles.fieldLabel}>Rest (s)</Text>
                        <TextInput
                          style={styles.inputMini}
                          value={String(set.restSeconds)}
                          onChangeText={(text) =>
                            updateSet(dayIndex, exIndex, setIndex, { restSeconds: text })
                          }
                          keyboardType="numeric"
                        />
                      </View>
                      <View style={styles.field}> 
                        <Text style={styles.fieldLabel}>Target Wt</Text>
                        <TextInput
                          style={styles.inputMini}
                          value={String(set.targetWeight)}
                          onChangeText={(text) =>
                            updateSet(dayIndex, exIndex, setIndex, { targetWeight: text })
                          }
                          keyboardType="numeric"
                        />
                      </View>
                    </View>

                    <Pressable style={styles.outlineBtn} onPress={() => addSet(dayIndex, exIndex)}>
                      <Text style={styles.outlineBtnText}>+ Add Set</Text>
                    </Pressable>
                  </View>
                ))}

                <Pressable style={styles.outlineBtn} onPress={() => addExercise(dayIndex)}>
                  <Text style={styles.outlineBtnText}>+ Add Exercise</Text>
                </Pressable>
              </View>
            ))}
        </View>
      ))}

      <Pressable style={styles.outlineBtn} onPress={addDay}>
        <Text style={styles.outlineBtnText}>+ Add Day</Text>
      </Pressable>

      <Pressable style={styles.primaryBtn} onPress={handleSave}>
        <Text style={styles.primaryBtnText}>Save Plan</Text>
      </Pressable>

      <View style={styles.backupCard}>
        <Text style={styles.sectionTitle}>Backup & Restore</Text>
        <Text style={styles.subtle}>
          Export a backup before reinstalling. Paste it here to restore.
        </Text>
        <View style={styles.rowAlign}>
          <Pressable style={styles.outlineBtn} onPress={handleExport}>
            <Text style={styles.outlineBtnText}>Generate Backup</Text>
          </Pressable>
          <Pressable
            style={[styles.primaryBtnSmall, !backupText.trim() && styles.disabledBtn]}
            onPress={handleImport}
            disabled={!backupText.trim()}
          >
            <Text style={styles.primaryBtnText}>Restore Backup</Text>
          </Pressable>
        </View>
        <TextInput
          style={styles.textArea}
          value={backupText}
          onChangeText={setBackupText}
          placeholder="Backup JSON will appear here. You can also paste one to restore."
          placeholderTextColor="#6B7280"
          multiline
        />
        {!!backupStatus && <Text style={styles.subtle}>{backupStatus}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40
  },
  label: {
    color: '#9CA3AF',
    marginBottom: 6
  },
  input: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 10,
    color: '#F9FAFB',
    marginBottom: 10
  },
  card: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14,
    marginBottom: 16
  },
  exerciseCard: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12
  },
  cardTitle: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '700'
  },
  sectionTitle: {
    color: '#E5E7EB',
    fontWeight: '600',
    marginBottom: 6
  },
  subtle: {
    color: '#9CA3AF'
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  rowAlign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  setRow: {
    marginTop: 8
  },
  setGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 6
  },
  field: {
    width: 110
  },
  fieldLabel: {
    color: '#6B7280',
    marginBottom: 4
  },
  inputMini: {
    backgroundColor: '#0B1220',
    color: '#F9FAFB',
    padding: 8,
    borderRadius: 8,
    width: '100%'
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#374151',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 8
  },
  outlineBtnText: {
    color: '#E5E7EB',
    fontWeight: '600'
  },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10
  },
  primaryBtnText: {
    color: '#F9FAFB',
    fontWeight: '700'
  },
  primaryBtnSmall: {
    backgroundColor: '#2563EB',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center'
  },
  planRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10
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
  },
  deleteBtn: {
    backgroundColor: '#7F1D1D',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10
  },
  deleteBtnTiny: {
    paddingVertical: 4,
    paddingHorizontal: 8
  },
  deleteBtnText: {
    color: '#FEE2E2',
    fontWeight: '700'
  },
  backupCard: {
    backgroundColor: '#0B1220',
    padding: 16,
    borderRadius: 14,
    marginTop: 16,
    gap: 8
  },
  textArea: {
    backgroundColor: '#111827',
    color: '#F9FAFB',
    padding: 10,
    borderRadius: 10,
    minHeight: 140,
    textAlignVertical: 'top'
  },
  disabledBtn: {
    opacity: 0.6
  }
});
