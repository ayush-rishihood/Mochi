import { useState, useEffect, useCallback, useRef } from 'react';

const TIMER_STORAGE_KEY = 'mochi_active_timer';

const DEFAULT_TECHNIQUE = {
  id: 'tech_classic',
  name: 'Classic Pomodoro',
  mode: 'pomodoro',
  studyMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
  autoTransition: true,
};

let sharedChimeCtx = null;

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedChimeCtx || sharedChimeCtx.state === 'closed') {
      sharedChimeCtx = new AudioCtx();
    }
    if (sharedChimeCtx.state === 'suspended') {
      sharedChimeCtx.resume().catch(() => {});
    }
    const ctx = sharedChimeCtx;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      gain.gain.setValueAtTime(0.001, now + i * 0.12);
      gain.gain.linearRampToValueAtTime(0.08, now + i * 0.12 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.85);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  } catch {}
}

function loadSavedTimer() {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.status &&
      parsed.status !== 'idle' &&
      Array.isArray(parsed.activeSegments) &&
      Array.isArray(parsed.breaks)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function useStudyTimer({ onPresenceChange } = {}) {
  const [state, setState] = useState(() => {
    const saved = loadSavedTimer();
    if (saved) return saved;
    return {
      status: 'idle', // 'idle' | 'studying' | 'paused' | 'break'
      mode: 'pomodoro', // 'stopwatch' | 'countdown' | 'pomodoro'
      technique: DEFAULT_TECHNIQUE,
      countdownMinutes: 45,
      location: 'Library',
      customLocation: '',
      subjectId: null,
      subjectName: 'General Study',
      selectedTopicIds: [],
      clientSessionId: null,
      startedAt: null,
      activeSegmentStart: null,
      activeSegments: [],
      breakStart: null,
      breaks: [],
      completedCycles: 0,
      phase: 'study', // 'study' | 'short_break' | 'long_break'
      phaseStartedAt: null,
      phaseAccumulatedMs: 0,
      savedStudyPhaseMs: 0,
      isManualBreak: false,
    };
  });

  const [nowMs, setNowMs] = useState(() => Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;
  const presenceCallbackRef = useRef(onPresenceChange);
  presenceCallbackRef.current = onPresenceChange;

  // Persist to localStorage whenever state changes
  useEffect(() => {
    try {
      if (state.status === 'idle') {
        localStorage.removeItem(TIMER_STORAGE_KEY);
      } else {
        localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
      }
    } catch {}
  }, [state]);

  // Tick every 1000ms while timer is actively running, plus instant catch-up on tab focus
  useEffect(() => {
    if (state.status !== 'studying' && state.status !== 'break') return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    const onVisible = () => {
      if (!document.hidden) setNowMs(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state.status]);

  // Calculate live elapsed study & break seconds from wall-clock timestamps
  const completedStudyMs = state.activeSegments.reduce(
    (sum, seg) => sum + Math.max(0, new Date(seg.end).getTime() - new Date(seg.start).getTime()),
    0
  );
  const currentStudyMs =
    state.status === 'studying' && state.activeSegmentStart
      ? Math.max(0, nowMs - state.activeSegmentStart)
      : 0;
  const elapsedStudySeconds = Math.floor((completedStudyMs + currentStudyMs) / 1000);

  const completedBreakMs = state.breaks.reduce((sum, b) => sum + (b.durationSeconds || 0) * 1000, 0);
  const currentBreakMs =
    state.status === 'break' && state.breakStart ? Math.max(0, nowMs - state.breakStart) : 0;
  const elapsedBreakSeconds = Math.floor((completedBreakMs + currentBreakMs) / 1000);

  // Current phase elapsed & remaining
  const isBreakPhase = state.phase === 'short_break' || state.phase === 'long_break';
  const currentPhaseRunMs =
    (state.status === 'studying' || state.status === 'break') && state.phaseStartedAt
      ? Math.max(0, nowMs - state.phaseStartedAt)
      : 0;
  const phaseElapsedSeconds = Math.floor((state.phaseAccumulatedMs + currentPhaseRunMs) / 1000);

  let targetPhaseSeconds = 0;
  if (isBreakPhase) {
    targetPhaseSeconds =
      state.phase === 'long_break'
        ? (state.technique?.longBreakMinutes || 15) * 60
        : (state.technique?.shortBreakMinutes || 5) * 60;
  } else if (state.mode === 'countdown') {
    targetPhaseSeconds = (state.countdownMinutes || 45) * 60;
  } else if (state.mode === 'pomodoro') {
    targetPhaseSeconds = (state.technique?.studyMinutes || 25) * 60;
  }

  const remainingSeconds =
    !isBreakPhase && state.mode === 'stopwatch'
      ? elapsedStudySeconds
      : Math.max(0, targetPhaseSeconds - phaseElapsedSeconds);

  // Handle automatic Pomodoro & Countdown & Break phase transitions
  useEffect(() => {
    if (state.status !== 'studying' && state.status !== 'break') return;
    if (!isBreakPhase && state.mode === 'stopwatch') return;
    if (targetPhaseSeconds <= 0 || phaseElapsedSeconds < targetPhaseSeconds) return;

    const now = Date.now();
    playChime();

    if (!isBreakPhase && state.mode === 'countdown' && state.status === 'studying') {
      // Countdown target reached -> pause cleanly (user can finish or continue)
      setState((prev) => {
        if (prev.status !== 'studying') return prev;
        const newSeg = prev.activeSegmentStart
          ? [...prev.activeSegments, { start: new Date(prev.activeSegmentStart).toISOString(), end: new Date(now).toISOString() }]
          : prev.activeSegments;
        return {
          ...prev,
          status: 'paused',
          activeSegmentStart: null,
          activeSegments: newSeg,
          phaseStartedAt: null,
          phaseAccumulatedMs: targetPhaseSeconds * 1000,
        };
      });
      return;
    }

    if (state.status === 'studying' && state.phase === 'study' && state.mode === 'pomodoro') {
      setState((prev) => {
        if (prev.status !== 'studying' || prev.phase !== 'study') return prev;
        const nextCycles = (prev.completedCycles || 0) + 1;
        const isLong = nextCycles % (prev.technique?.cyclesBeforeLongBreak || 4) === 0;
        const nextPhase = isLong ? 'long_break' : 'short_break';
        const newSeg = prev.activeSegmentStart
          ? [...prev.activeSegments, { start: new Date(prev.activeSegmentStart).toISOString(), end: new Date(now).toISOString() }]
          : prev.activeSegments;

        const auto = prev.technique?.autoTransition !== false;
        presenceCallbackRef.current?.({
          isStudying: true,
          isOnBreak: true,
          location: prev.location,
          customLocation: prev.customLocation,
          subjectName: prev.subjectName,
          mode: prev.mode,
          startedAt: prev.startedAt,
        });
        return {
          ...prev,
          status: auto ? 'break' : 'paused',
          phase: nextPhase,
          completedCycles: nextCycles,
          activeSegmentStart: null,
          activeSegments: newSeg,
          breakStart: auto ? now : null,
          phaseStartedAt: auto ? now : null,
          phaseAccumulatedMs: 0,
          savedStudyPhaseMs: 0,
          isManualBreak: false,
        };
      });
    } else if (state.status === 'break' && isBreakPhase) {
      setState((prev) => {
        if (prev.status !== 'break') return prev;
        const durSec = prev.breakStart ? Math.max(1, Math.round((now - prev.breakStart) / 1000)) : 0;
        const newBreak = prev.breakStart
          ? [
              ...prev.breaks,
              {
                id: `brk_${now}`,
                startedAt: new Date(prev.breakStart).toISOString(),
                endedAt: new Date(now).toISOString(),
                durationSeconds: durSec,
                isManual: !!prev.isManualBreak,
              },
            ]
          : prev.breaks;
        const auto = prev.technique?.autoTransition !== false;
        const restoredStudyMs = prev.isManualBreak ? (prev.savedStudyPhaseMs || 0) : 0;
        presenceCallbackRef.current?.({
          isStudying: true,
          isOnBreak: !auto,
          location: prev.location,
          customLocation: prev.customLocation,
          subjectName: prev.subjectName,
          mode: prev.mode,
          startedAt: prev.startedAt,
        });
        return {
          ...prev,
          status: auto ? 'studying' : 'paused',
          phase: 'study',
          breakStart: null,
          breaks: newBreak,
          activeSegmentStart: auto ? now : null,
          phaseStartedAt: auto ? now : null,
          phaseAccumulatedMs: restoredStudyMs,
          savedStudyPhaseMs: 0,
          isManualBreak: false,
        };
      });
    }
  }, [state.status, state.mode, state.phase, isBreakPhase, phaseElapsedSeconds, targetPhaseSeconds]);

  const setConfig = useCallback((updates) => {
    setState((prev) => ({ ...prev, ...updates }));
  }, []);

  const startSession = useCallback((overrides = {}) => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      const next = {
        ...prev,
        ...overrides,
        status: 'studying',
        clientSessionId: `cs_${now}_${Math.random().toString(36).slice(2, 8)}`,
        startedAt: new Date(now).toISOString(),
        activeSegmentStart: now,
        activeSegments: [],
        breakStart: null,
        breaks: [],
        completedCycles: 0,
        phase: 'study',
        phaseStartedAt: now,
        phaseAccumulatedMs: 0,
        savedStudyPhaseMs: 0,
        isManualBreak: false,
      };
      presenceCallbackRef.current?.({
        isStudying: true,
        isOnBreak: false,
        location: next.location,
        customLocation: next.customLocation,
        subjectName: next.subjectName,
        mode: next.mode,
        startedAt: next.startedAt,
      });
      return next;
    });
  }, []);

  const pauseSession = useCallback(() => {
    const now = Date.now();
    setState((prev) => {
      if (prev.status !== 'studying') return prev;
      const newSeg = prev.activeSegmentStart
        ? [...prev.activeSegments, { start: new Date(prev.activeSegmentStart).toISOString(), end: new Date(now).toISOString() }]
        : prev.activeSegments;
      const addedPhaseMs = prev.phaseStartedAt ? Math.max(0, now - prev.phaseStartedAt) : 0;
      presenceCallbackRef.current?.({
        isStudying: true,
        isOnBreak: true,
        location: prev.location,
        customLocation: prev.customLocation,
        subjectName: prev.subjectName,
        mode: prev.mode,
        startedAt: prev.startedAt,
      });
      return {
        ...prev,
        status: 'paused',
        activeSegmentStart: null,
        activeSegments: newSeg,
        phaseStartedAt: null,
        phaseAccumulatedMs: prev.phaseAccumulatedMs + addedPhaseMs,
      };
    });
  }, []);

  const resumeSession = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status !== 'paused' && prev.status !== 'break' && prev.status !== 'break_paused') return prev;
      let nextBreaks = prev.breaks;
      if (prev.status === 'break' && prev.breakStart) {
        const durSec = Math.max(1, Math.round((now - prev.breakStart) / 1000));
        nextBreaks = [
          ...prev.breaks,
          {
            id: `brk_${now}`,
            startedAt: new Date(prev.breakStart).toISOString(),
            endedAt: new Date(now).toISOString(),
            durationSeconds: durSec,
            isManual: true,
          },
        ];
      }
      const returningFromBreak = prev.status === 'break' || prev.status === 'break_paused';
      // If returning from a manual break, restore the saved study phase progress;
      // if returning from an automatic Pomodoro break, start fresh at 0.
      const nextPhaseMs = returningFromBreak
        ? prev.isManualBreak
          ? (prev.savedStudyPhaseMs || 0)
          : 0
        : prev.phaseAccumulatedMs;

      presenceCallbackRef.current?.({
        isStudying: true,
        isOnBreak: false,
        location: prev.location,
        customLocation: prev.customLocation,
        subjectName: prev.subjectName,
        mode: prev.mode,
        startedAt: prev.startedAt,
      });
      return {
        ...prev,
        status: 'studying',
        phase: returningFromBreak ? 'study' : prev.phase,
        breakStart: null,
        breaks: nextBreaks,
        activeSegmentStart: now,
        phaseStartedAt: now,
        phaseAccumulatedMs: nextPhaseMs,
        savedStudyPhaseMs: 0,
        isManualBreak: false,
      };
    });
  }, []);

  const startManualBreak = useCallback((breakType = 'short_break') => {
    const targetBreakPhase = breakType === 'long_break' ? 'long_break' : 'short_break';
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status !== 'studying' && prev.status !== 'paused') return prev;
      const newSeg =
        prev.status === 'studying' && prev.activeSegmentStart
          ? [...prev.activeSegments, { start: new Date(prev.activeSegmentStart).toISOString(), end: new Date(now).toISOString() }]
          : prev.activeSegments;
      const addedPhaseMs =
        prev.status === 'studying' && prev.phaseStartedAt ? Math.max(0, now - prev.phaseStartedAt) : 0;
      const savedStudyPhaseMs = prev.phase === 'study' ? prev.phaseAccumulatedMs + addedPhaseMs : 0;

      presenceCallbackRef.current?.({
        isStudying: true,
        isOnBreak: true,
        location: prev.location,
        customLocation: prev.customLocation,
        subjectName: prev.subjectName,
        mode: prev.mode,
        startedAt: prev.startedAt,
      });

      return {
        ...prev,
        status: 'break',
        phase: targetBreakPhase,
        activeSegmentStart: null,
        activeSegments: newSeg,
        breakStart: now,
        phaseStartedAt: now,
        phaseAccumulatedMs: 0,
        savedStudyPhaseMs,
        isManualBreak: true,
      };
    });
  }, []);

  const pauseBreak = useCallback(() => {
    const now = Date.now();
    setState((prev) => {
      if (prev.status !== 'break') return prev;
      const durSec = prev.breakStart ? Math.max(1, Math.round((now - prev.breakStart) / 1000)) : 0;
      const nextBreaks = prev.breakStart
        ? [
            ...prev.breaks,
            {
              id: `brk_${now}`,
              startedAt: new Date(prev.breakStart).toISOString(),
              endedAt: new Date(now).toISOString(),
              durationSeconds: durSec,
              isManual: true,
            },
          ]
        : prev.breaks;
      const addedPhaseMs = prev.phaseStartedAt ? Math.max(0, now - prev.phaseStartedAt) : 0;
      return {
        ...prev,
        status: 'break_paused',
        breakStart: null,
        breaks: nextBreaks,
        phaseStartedAt: null,
        phaseAccumulatedMs: prev.phaseAccumulatedMs + addedPhaseMs,
      };
    });
  }, []);

  const resumeBreak = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      if (prev.status !== 'break_paused') return prev;
      return {
        ...prev,
        status: 'break',
        breakStart: now,
        phaseStartedAt: now,
      };
    });
  }, []);

  const resetTimer = useCallback(() => {
    presenceCallbackRef.current?.({ isStudying: false, isOnBreak: false });
    setState((curr) => ({
      ...curr,
      status: 'idle',
      clientSessionId: null,
      startedAt: null,
      activeSegmentStart: null,
      activeSegments: [],
      breakStart: null,
      breaks: [],
      completedCycles: 0,
      phase: 'study',
      phaseStartedAt: null,
      phaseAccumulatedMs: 0,
      savedStudyPhaseMs: 0,
      isManualBreak: false,
    }));
  }, []);

  const finishSession = useCallback(() => {
    const now = Date.now();
    const prev = stateRef.current;
    if (!prev || prev.status === 'idle') return null;

    const finalSegments =
      prev.status === 'studying' && prev.activeSegmentStart
        ? [...prev.activeSegments, { start: new Date(prev.activeSegmentStart).toISOString(), end: new Date(now).toISOString() }]
        : prev.activeSegments;

    const finalBreaks =
      prev.status === 'break' && prev.breakStart
        ? [
            ...prev.breaks,
            {
              id: `brk_${now}`,
              startedAt: new Date(prev.breakStart).toISOString(),
              endedAt: new Date(now).toISOString(),
              durationSeconds: Math.max(0, Math.round((now - prev.breakStart) / 1000)),
              isManual: true,
            },
          ]
        : prev.breaks;

    const studySec = Math.floor(
      finalSegments.reduce(
        (sum, seg) => sum + Math.max(0, new Date(seg.end).getTime() - new Date(seg.start).getTime()),
        0
      ) / 1000
    );
    const breakSec = finalBreaks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0);

    const finalPayload = {
      clientSessionId: prev.clientSessionId || `cs_${now}`,
      subjectId: prev.subjectId,
      subjectName: prev.subjectName || 'General Study',
      mode: prev.mode,
      techniqueName: prev.mode === 'pomodoro' ? prev.technique?.name || 'Pomodoro' : prev.mode === 'countdown' ? `${prev.countdownMinutes}m Countdown` : 'Open Stopwatch',
      location: prev.customLocation ? `${prev.location} (${prev.customLocation})` : prev.location,
      startedAt: prev.startedAt,
      endedAt: new Date(now).toISOString(),
      activeSegments: finalSegments,
      breaks: finalBreaks,
      verifiedStudySeconds: studySec,
      verifiedBreakSeconds: breakSec,
      completedCycles: prev.completedCycles || 0,
      selectedTopicIds: prev.selectedTopicIds || [],
    };

    presenceCallbackRef.current?.({ isStudying: false, isOnBreak: false });

    setState((curr) => ({
      ...curr,
      status: 'idle',
      clientSessionId: null,
      startedAt: null,
      activeSegmentStart: null,
      activeSegments: [],
      breakStart: null,
      breaks: [],
      completedCycles: 0,
      phase: 'study',
      phaseStartedAt: null,
      phaseAccumulatedMs: 0,
      savedStudyPhaseMs: 0,
      isManualBreak: false,
    }));

    return finalPayload;
  }, []);

  return {
    state,
    elapsedStudySeconds,
    elapsedBreakSeconds,
    phaseElapsedSeconds,
    targetPhaseSeconds,
    remainingSeconds,
    setConfig,
    startSession,
    pauseSession,
    resumeSession,
    startManualBreak,
    pauseBreak,
    resumeBreak,
    resetTimer,
    finishSession,
  };
}
