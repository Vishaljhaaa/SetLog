import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Vibration } from 'react-native';
import { formatTimer } from '../utils';

export default function RestTimer({ startSeconds, label, restartToken }) {
  const [seconds, setSeconds] = useState(startSeconds || 0);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef(null);

  useEffect(() => {
    setSeconds(startSeconds || 0);
    if (startSeconds && startSeconds > 0) {
      setRunning(true);
    }
  }, [startSeconds, restartToken]);

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setSeconds((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  useEffect(() => {
    if (seconds === 0 && running) {
      Vibration.vibrate(400);
      setRunning(false);
    }
  }, [seconds, running]);

  const adjust = (delta) => {
    setSeconds((prev) => Math.max(0, prev + delta));
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Rest Timer</Text>
      <Text style={styles.label}>{label || '—'}</Text>
      <Text style={styles.timer}>{formatTimer(seconds)}</Text>
      <View style={styles.row}>
        <Pressable style={styles.btn} onPress={() => adjust(-30)}>
          <Text style={styles.btnText}>-30s</Text>
        </Pressable>
        <Pressable style={styles.btn} onPress={() => setRunning((prev) => !prev)}>
          <Text style={styles.btnText}>{running ? 'Pause' : 'Start'}</Text>
        </Pressable>
        <Pressable style={styles.btn} onPress={() => adjust(30)}>
          <Text style={styles.btnText}>+30s</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#111827',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16
  },
  title: {
    color: '#9CA3AF',
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontSize: 12,
    marginBottom: 6
  },
  label: {
    color: '#E5E7EB',
    fontSize: 14
  },
  timer: {
    color: '#F9FAFB',
    fontSize: 32,
    fontWeight: '700',
    marginVertical: 8
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  btn: {
    backgroundColor: '#1F2937',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8
  },
  btnText: {
    color: '#F9FAFB',
    fontWeight: '600'
  }
});
