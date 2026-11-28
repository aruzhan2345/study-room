const storageKey = 'capsule.study.v1';
export const modeNames = { focus: 'Focus', short: 'Short break', long: 'Long break' };
export const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
export const fullDateFormat = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' });
export const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });

export function dayKey(date = new Date()) {
  const [year, month, day] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}
export function parseDay(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
export function shiftDay(key, offset) {
  const day = parseDay(key);
  day.setDate(day.getDate() + offset);
  return dayKey(day);
}
export function uid() {
  return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
}
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
export function clamp(number, min, max) {
  return Math.min(max, Math.max(min, number));
}

export const freshTimer = (mode = 'focus', seconds = 25 * 60, cycle = 0, task = '') => ({
  mode, remaining: seconds, duration: seconds, cycle, task, deadline: null, run: null
});

function defaults() {
  return {
    room: { time: 'day', weather: 'clear', brightness: 100, lamp: false, frame: 'right' },
    audio: { collection: 'raxxlaLofi', track: 0, volume: 65, muted: false, channels: {
      rain: { level: 38, enabled: false }, thunder: { level: 24, enabled: false },
      vinyl: { level: 28, enabled: false }, fan: { level: 31, enabled: false }
    } },
    focus: { focus: 25, short: 5, long: 15, goal: 50, auto: false, chime: true },
    timer: freshTimer(),
    tasks: [], entries: [], sessions: [], positions: {}
  };
}

export function readState() {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!saved) return base;
    const audio = { ...base.audio, ...saved.audio, channels: { ...base.audio.channels, ...saved.audio?.channels } };
    if (audio.collection === 'live') {
      audio.collection = base.audio.collection;
      audio.track = 0;
    }
    return {
      room: { ...base.room, ...saved.room },
      audio,
      focus: { ...base.focus, ...saved.focus },
      timer: { ...base.timer, ...saved.timer },
      tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
      entries: Array.isArray(saved.entries) ? saved.entries : [],
      sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
      positions: saved.positions || {}
    };
  } catch {
    return base;
  }
}
export function saveState(state) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
export function remaining(timer, now = Date.now()) {
  return timer.deadline ? Math.max(0, Math.ceil((timer.deadline - now) / 1000)) : timer.remaining;
}
export function formatClock(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}
export function formatMinutes(seconds) {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + 'h ' + minutes % 60 + 'm' : minutes + 'm';
}
export function groupSessions(sessions) {
  const days = new Map();
  for (const session of sessions) {
    const key = dayKey(new Date(session.finished));
    const day = days.get(key) || { seconds: 0, sessions: [] };
    day.seconds += session.seconds;
    day.sessions.push(session);
    days.set(key, day);
  }
  return days;
}
export function getStreaks(days, today = dayKey()) {
  const sorted = [...days.keys()].sort();
  let current = 0, longest = 0, span = 0, previous = '';
  for (const day of sorted) {
    span = previous && shiftDay(previous, 1) === day ? span + 1 : 1;
    longest = Math.max(longest, span);
    previous = day;
  }
  let day = days.has(today) ? today : shiftDay(today, -1);
  while (days.has(day)) {
    current++;
    day = shiftDay(day, -1);
  }
  return { current, longest };
}
