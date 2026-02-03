import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, Pressable, StyleSheet, Platform, StatusBar, Alert } from 'react-native';
import {
  initDb,
  seedDefaultProgram,
  getActiveProgram,
  getPrograms,
  setActiveProgram,
  createProgramVersion,
  deleteProgram,
  getAppSettings,
  setRirEnabled,
  exportBackup,
  importBackup
} from './src/db';
import ProgramScreen from './src/screens/ProgramScreen';
import WorkoutScreen from './src/screens/WorkoutScreen';
import ProgressScreen from './src/screens/ProgressScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import RestTimer from './src/components/RestTimer';

export default function App() {
  const [tab, setTab] = useState('train');
  const [programs, setPrograms] = useState([]);
  const [activeProgram, setActiveProgramState] = useState(null);
  const [restState, setRestState] = useState({ seconds: 0, label: '', token: 0 });
  const [programDraft, setProgramDraft] = useState(null);
  const [rirEnabled, setRirEnabledState] = useState(true);

  const bootstrap = async () => {
    await initDb();
    await seedDefaultProgram();
    const programsList = await getPrograms();
    const active = await getActiveProgram();
    const settings = await getAppSettings();
    setPrograms(programsList);
    setActiveProgramState(active);
    setRirEnabledState(settings?.enable_rir !== 0);
  };

  useEffect(() => {
    bootstrap();
  }, []);

  const handleSelectProgram = async (programId) => {
    await setActiveProgram(programId);
    const programsList = await getPrograms();
    const active = await getActiveProgram();
    setPrograms(programsList);
    setActiveProgramState(active);
  };

  const handleDeleteProgram = async (programId) => {
    try {
      const nextActiveId = await deleteProgram(programId);
      const programsList = await getPrograms();
      setPrograms(programsList);
      if (nextActiveId) {
        await handleSelectProgram(nextActiveId);
      } else {
        setActiveProgramState(null);
      }
    } catch (error) {
      Alert.alert('Cannot delete plan', error.message);
    }
  };

  const handleSaveProgram = async (name, days, programId) => {
    const result = await createProgramVersion(name, days, programId);
    await handleSelectProgram(result.programId);
    setTab('train');
    setProgramDraft(null);
  };

  const handleToggleRir = async (enabled) => {
    setRirEnabledState(enabled);
    await setRirEnabled(enabled);
  };

  const handleExportBackup = async () => {
    const backup = await exportBackup();
    return JSON.stringify(backup, null, 2);
  };

  const handleImportBackup = async (payload) => {
    await importBackup(payload);
    setProgramDraft(null);
    await bootstrap();
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>Gym Logbook</Text>
          <Text style={styles.sub}>RIR-based tracking for advanced lifters</Text>
        </View>
        <View style={styles.tabs}>
          {['train', 'progress', 'program', 'history'].map((item) => (
            <Pressable
              key={item}
              style={[styles.tabBtn, tab === item && styles.tabBtnActive]}
              onPress={() => setTab(item)}
            >
              <Text style={styles.tabText}>{item.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.content}>
        {tab === 'program' && (
          <ProgramScreen
            programs={programs}
            activeProgram={activeProgram}
            onSelectProgram={handleSelectProgram}
            onSave={handleSaveProgram}
            draft={programDraft}
            onDraftChange={setProgramDraft}
            rirEnabled={rirEnabled}
            onToggleRir={handleToggleRir}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}
        {tab === 'train' && (
          <View style={styles.logContainer}>
            <WorkoutScreen
              programs={programs}
              activeProgramId={activeProgram?.program?.id}
              onSelectProgram={handleSelectProgram}
              onDeleteProgram={handleDeleteProgram}
              onGoToProgram={() => setTab('program')}
              rirEnabled={rirEnabled}
              onToggleRir={handleToggleRir}
              onRestStart={(seconds, label) =>
                setRestState((prev) => ({
                  seconds,
                  label,
                  token: prev.token + 1
                }))
              }
              onWorkoutEnd={() =>
                setRestState((prev) => ({ seconds: 0, label: '', token: prev.token + 1 }))
              }
            />
            {restState.seconds > 0 && (
              <View style={styles.restWrap}>
                <RestTimer
                  startSeconds={restState.seconds}
                  label={restState.label}
                  restartToken={restState.token}
                />
              </View>
            )}
          </View>
        )}
        {tab === 'progress' && <ProgressScreen rirEnabled={rirEnabled} />}
        {tab === 'history' && <HistoryScreen />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05070D'
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: (Platform.OS === 'android' ? (StatusBar.currentHeight || 0) : 0) + 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#111827'
  },
  brand: {
    color: '#F9FAFB',
    fontSize: 18,
    fontWeight: '700'
  },
  sub: {
    color: '#6B7280',
    marginTop: 2
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  tabBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#111827'
  },
  tabBtnActive: {
    backgroundColor: '#2563EB'
  },
  tabText: {
    color: '#F9FAFB',
    fontWeight: '600',
    fontSize: 12
  },
  content: {
    flex: 1
  },
  logContainer: {
    flex: 1
  },
  restWrap: {
    paddingHorizontal: 16,
    paddingBottom: 16
  }
});
