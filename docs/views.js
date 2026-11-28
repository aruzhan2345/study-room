import { icon } from './icons.js';
import { collections, sounds } from './sound.js';
import { clamp, dateFormat, dayKey, esc, formatClock, formatMinutes, fullDateFormat, getStreaks, groupSessions, modeNames, monthFormat, parseDay, remaining, shiftDay } from './model.js';

export const apps = {
  focus: ['Focus', 'Focus Timer'], radio: ['Radio', 'Radio'], ambience: ['Ambience', 'Ambient Mixer'],
  planner: ['Planner', 'Study Planner'], journal: ['Journal', 'Notes & Journal'],
  calendar: ['Calendar', 'Study Calendar'], stats: ['Stats', 'Study Analytics'], room: ['Room', 'Room Settings']
};
export const times = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const weathers = { clear: 'Clear', rain: 'Rain', storm: 'Storm', snow: 'Snow' };
const cap = value => value[0].toUpperCase() + value.slice(1);
const when = value => dateFormat.format(parseDay(value));
const sessionCount = count => count + (count === 1 ? ' session' : ' sessions');
const empty = text => '<p class="empty">' + text + '</p>';
const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
export const meter = `<div class="meter" aria-hidden="true">${[2,4,3,6,4,2,5,6,3,2,1].map(h => `<i style="--h:${h}"></i>`).join('')}</div>`;
export function btn(action, label, glyph, classes = '', attr = '') {
  return `<button type="button" class="bevel ${classes}" data-action="${action}" ${attr}>${glyph ? icon(glyph) : ''}${label}</button>`;
}
export function iconBtn(action, label, glyph, classes = '', attr = '') {
  return btn(action, '', glyph, 'icon-only ' + classes, `aria-label="${label}" title="${label}" ${attr}`);
}
const tabButton = (action, value, label, active, name) => `<button type="button" class="tab" data-action="${action}" data-value="${value}" aria-pressed="${value === active}" aria-label="${name || label}">${label}</button>`;
const numberField = (name, label, value, max) => `<label class="field"><span>${label}</span><input name="${name}" type="number" min="1" max="${max}" required value="${value}"></label>`;
const check = (name, label, value) => `<label class="row small-label"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${label}</label>`;

export function focusView({ state, ui }) {
  const { timer, focus, tasks } = state;
  const options = tasks.filter(task => !task.done || task.id === timer.task);
  return `<div class="tabs" aria-label="Timer mode">${Object.entries(modeNames).map(([id,label]) => tabButton('timer-mode',id,label,timer.mode)).join('')}</div>
  <div class="tab-panel focus-panel">
    <div class="lcd"><span class="lcd-label">${timer.mode === 'focus' ? 'FOCUS SESSION' : modeNames[timer.mode].toUpperCase()}</span><div class="timer-digits" id="timer-digits" role="timer">${formatClock(remaining(timer))}</div></div>
    <div class="timer-actions">${btn('timer-toggle',timer.deadline ? 'Pause' : timer.run ? 'Resume' : timer.mode === 'focus' ? 'Start focus' : 'Start break',timer.deadline ? 'pause' : 'play','primary')}
    ${iconBtn('timer-reset','Reset timer','reset')}${timer.run ? iconBtn('timer-skip','Skip session','next') : ''}</div>
    <details class="timer-extra" id="timer-extra" ${ui.timerOptions ? 'open' : ''}>
      <summary>Session settings</summary>
      <form class="stack" data-form="focus-settings">
        <div class="timer-fields">
          ${numberField('focus','Focus · min',focus.focus,180)}${numberField('short','Short · min',focus.short,90)}${numberField('long','Long · min',focus.long,90)}
        </div>
        <label class="field"><span>Study task</span><select name="timerTask" ${timer.run ? 'disabled' : ''}>${option('','Unassigned',timer.task)}${options.map(task => option(task.id,task.title,timer.task)).join('')}</select></label>
        <div class="row">${check('auto','Auto-start next',focus.auto)}${check('chime','Completion chime',focus.chime)}</div>
        <div class="row"><button type="submit" class="bevel compact">Save settings</button><span class="secondary">Cycle ${timer.cycle % 4 + 1} of 4</span></div>
      </form>
    </details>
  </div>`;
}

export function radioView({ state, ui, music }) {
  const { audio } = state;
  const active = audio.collection;
  const isLive = music.selection.live;
  const requested = music.requested;
  const status = {
    idle: isLive ? 'Live channel' : music.selection.detail,
    loading: 'Connecting…',
    reconnecting: 'Reconnecting…',
    playing: isLive ? 'On air' : music.selection.name,
    paused: 'Paused',
    blocked: 'Press Play to allow audio.',
    error: isLive ? 'Station unavailable. Retry or choose another source.' : 'Track unavailable. Retry or choose another track.'
  }[music.status];
  return `<div class="stack">
    <div class="radio-display"><div class="grow"><strong>${esc(music.track.name)}</strong><small role="status">${esc(status)}</small></div>${meter}</div>
    <div class="row">
      ${iconBtn('music-prev','Previous track','prev')}${btn('music-toggle',requested ? 'Pause' : music.status === 'error' ? 'Retry' : 'Play',requested ? 'pause' : 'play','primary')}
      ${iconBtn('music-next','Next track','next')}
      ${btn('music-mute',audio.muted ? 'Unmute' : 'Mute',null,'compact end',`aria-pressed="${audio.muted}"`)}
    </div>
    <label class="field"><span>Music volume <output id="music-volume-value">${audio.volume}%</output></span><input type="range" data-input="music-volume" min="0" max="100" value="${audio.volume}"></label>
    ${isLive ? '' : '<label class="field"><span>Track position <output id="music-position">0:00</output></span><input type="range" data-input="music-position" min="0" max="1000" value="0"></label>'}
    <div>
      <div class="tabs" aria-label="Sources">${tabButton('radio-tab','stations','Live channels',ui.radioTab)}${tabButton('radio-tab','playlists','Playlists',ui.radioTab)}</div>
      <div class="tab-panel stack">
        ${ui.radioTab === 'stations' ? `<ul class="media-list inset">${Object.entries(collections).filter(([,source]) => source.live).map(([key,source]) => `<li><button class="media-choice" type="button" data-action="source" data-id="${key}" aria-current="${active === key}">${icon('radio')}<b>${source.name}</b><small>Live</small></button></li>`).join('')}</ul>
        <small class="secondary">Music by <a href="https://radioraxxla.com/streamers.html" target="_blank" rel="noopener noreferrer">Radio Raxxla</a></small>`
        : `<ul class="media-list inset">${Object.entries(collections).filter(([,source]) => !source.live).map(([key, source]) => `<li><button class="media-choice" type="button" data-action="source" data-id="${key}" aria-current="${active === key}">${icon('vinyl')}<b>${source.name}</b><small>${source.tracks.length} tracks</small></button></li>`).join('')}</ul>
        ${isLive ? '' : `<ul class="media-list inset" aria-label="Tracks">${music.selection.tracks.map((track,i) => `<li><button class="media-choice" type="button" data-action="track" data-value="${i}" aria-current="${i === audio.track}">${icon(i === audio.track ? 'play' : 'vinyl')}<b>${track.name}</b></button></li>`).join('')}</ul>`}`}
      </div>
    </div>
  </div>`;
}

export function ambienceView({ state, ui }) {
  const active = Object.values(state.audio.channels).some(channel => channel.enabled);
  return `<div class="stack">
    <div class="inset" aria-label="Independent sound channels">${Object.entries(sounds).map(([key,name]) => {
      const channel = state.audio.channels[key];
      return `<div class="mix-row"><label for="mix-${key}">${icon(key)}${name}</label><input id="mix-${key}" type="range" min="0" max="100" value="${channel.level}" data-input="ambience" data-id="${key}">
      <output id="level-${key}">${channel.level}%</output>${btn('ambience-toggle',channel.enabled ? 'On' : 'Off',null,'compact',`data-id="${key}" aria-pressed="${channel.enabled}" aria-label="${name} ${channel.enabled ? 'on' : 'off'}"`)}</div>`;
    }).join('')}</div>
    <div class="row">${btn('ambience-all',active ? 'Mute all' : 'Enable all',null,'compact')}
      ${active && !ui.soundReady && !ui.soundError ? btn('ambience-resume','Resume sound','play','compact primary') : ''}
      ${ui.soundError ? '<span class="secondary" role="status">Audio is unavailable in this browser.</span>' : ''}
    </div>
  </div>`;
}

export function plannerView({ state, ui }) {
  const filterNames = { all:'All', today:'Today', upcoming:'Upcoming', done:'Completed' };
  const editing = state.tasks.find(task => task.id === ui.editTask);
  const pending = state.tasks.filter(task => !task.done).length;
  const today = dayKey();
  const matches = { all: () => true, today: t => t.date === today && !t.done, upcoming: t => t.date > today && !t.done, done: t => t.done };
  const priority = { high:0, normal:1, low:2 };
  const items = state.tasks.filter(matches[ui.taskFilter]).sort((a,b) => Number(a.done)-Number(b.done) || (a.date || 'z').localeCompare(b.date || 'z') || priority[a.priority]-priority[b.priority] || a.created-b.created);
  return `<div class="stack">
    <form class="stack task-form" data-form="task">
      <label class="field"><span>Task</span><input name="title" required maxlength="130" placeholder="What will you study?" value="${esc(editing?.title)}"></label>
      <label class="field"><span>Due date</span><input name="date" type="date" value="${esc(editing?.date ?? ui.taskDate)}"></label>
      <label class="field"><span>Priority</span><select name="priority">${Object.keys(priority).map(id => option(id,cap(id),editing?.priority || 'normal')).join('')}</select></label>
      <button type="submit" class="bevel primary">${icon(editing ? 'check' : 'plus')}${editing ? 'Save' : 'Add task'}</button>
    </form>
    ${editing ? `<div class="row">${btn('task-cancel','Cancel edit',null,'compact')}</div>` : ''}
    <div>
      <div class="tabs" aria-label="Task filters">${Object.entries(filterNames).map(([id,label]) => tabButton('task-filter',id,label,ui.taskFilter)).join('')}</div>
      <div class="tab-panel">
        ${items.length ? `<ul class="plain-list inset">${items.map(task => `<li class="task-row ${task.done ? 'is-done' : ''}">
          <input type="checkbox" data-input="task-toggle" data-id="${task.id}" aria-label="Complete ${esc(task.title)}" ${task.done ? 'checked' : ''}>
          <div><span class="task-title">${esc(task.title)}</span><div class="task-meta"><span>${task.date ? when(task.date) : 'No date'}</span><span class="task-priority" data-priority="${task.priority}">${cap(task.priority)}</span></div></div>
          ${iconBtn('task-edit','Edit task','edit','compact',`data-id="${task.id}"`)}${iconBtn('task-delete','Delete task','trash','compact',`data-id="${task.id}"`)}
        </li>`).join('')}</ul>` : empty('No tasks in this view.')}
      </div>
    </div>
    <span class="secondary">${pending} open · ${state.tasks.length-pending} completed</span>
  </div>`;
}

export function journalView({ state, ui }) {
  const isJournal = ui.entryType === 'journal';
  const entries = state.entries.filter(entry => entry.type === ui.entryType).sort((a,b) => b.updated-a.updated);
  const entry = entries.find(item => item.id === ui.entry);
  return `<div class="stack journal">
    <div class="tabs" aria-label="Entry type">${tabButton('entry-type','notes','Notes',ui.entryType)}${tabButton('entry-type','journal','Journal',ui.entryType)}</div>
    <div class="tab-panel editor">
      <aside class="stack">
        ${btn('entry-new',isJournal ? 'New entry' : 'New note','plus','compact')}
        <div class="note-index inset" aria-label="Saved entries">${entries.length ? entries.map(item => `<button type="button" class="note-choice" data-action="entry-open" data-id="${item.id}" aria-current="${item.id === ui.entry}"><b>${esc(item.title || 'Untitled')}</b><small>${when(item.date)}</small></button>`).join('') : '<p class="secondary" style="margin:8px">No saved entries.</p>'}</div>
      </aside>
      <form class="stack" data-form="entry">
        <div class="row"><label class="field grow"><span>Title</span><input name="title" maxlength="100" placeholder="${isJournal ? 'Give today a title' : 'Untitled note'}" value="${esc(entry?.title)}"></label>
        ${isJournal ? `<label class="field"><span>Date</span><input name="date" type="date" required value="${esc(entry?.date || ui.entryDate || dayKey())}"></label>` : ''}</div>
        <label class="field"><span>${isJournal ? 'Reflection' : 'Note'}</span><textarea class="note-paper" name="body" maxlength="20000" placeholder="${isJournal ? 'What did you make progress on today?' : 'Write something to remember…'}">${esc(entry?.body)}</textarea></label>
        <div class="row"><button class="bevel primary compact" type="submit">${icon('check')}Save ${isJournal ? 'entry' : 'note'}</button>${entry ? iconBtn('entry-delete','Delete entry','trash','compact end') : ''}</div>
      </form>
    </div>
  </div>`;
}

export function calendarView({ state, ui }) {
  const first = parseDay(ui.calendarMonth);
  const offset = (first.getDay() + 6) % 7;
  const start = shiftDay(ui.calendarMonth,-offset);
  const grouped = groupSessions(state.sessions);
  const tasks = state.tasks.filter(t => t.date);
  const journals = state.entries.filter(entry => entry.type === 'journal');
  const daily = grouped.get(ui.calendarDay);
  const due = tasks.filter(t => t.date === ui.calendarDay);
  const entries = journals.filter(entry => entry.date === ui.calendarDay);
  return `<div class="stack">
    <div class="calendar-head">${iconBtn('calendar-prev','Previous month','left','compact')}<strong>${monthFormat.format(first)}</strong>${iconBtn('calendar-next','Next month','right','compact')}</div>
    <div class="calendar-grid" aria-label="Calendar days">
      ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name => `<span class="weekday">${name}</span>`).join('')}
      ${Array.from({length:42},(_,i) => {
        const key = shiftDay(start,i);
        const day = parseDay(key);
        const study = grouped.has(key);
        const hasTask = tasks.some(task => task.date === key);
        const journal = journals.some(entry => entry.date === key);
        return `<button class="cal-day ${day.getMonth() !== first.getMonth() ? 'other-month' : ''} ${key === dayKey() ? 'today' : ''}" type="button" aria-label="${fullDateFormat.format(day)}${study ? ', focus sessions' : ''}${hasTask ? ', tasks' : ''}${journal ? ', journal' : ''}" aria-pressed="${key === ui.calendarDay}" data-action="calendar-day" data-value="${key}">${day.getDate()}
        <span class="day-mark" aria-hidden="true">${study ? '<i class="session"></i>' : ''}${hasTask || journal ? '<i></i>' : ''}</span></button>`;
      }).join('')}
    </div>
    <div class="inset day-detail stack">
      <div class="row"><strong class="section-title" style="margin:0">${fullDateFormat.format(parseDay(ui.calendarDay))}</strong>${btn('calendar-today','Today',null,'compact end')}</div>
      <span class="secondary">${sessionCount(daily?.sessions.length || 0)} · ${formatMinutes(daily?.seconds || 0)} studied</span>
      ${due.length ? `<ul class="day-list" aria-label="Due tasks">${due.map(task => `<li>${task.done ? icon('check') : icon('planner')} ${esc(task.title)}</li>`).join('')}</ul>` : ''}
      ${entries.length ? `<div class="row">${entries.map(entry => btn('entry-from-calendar',esc(entry.title || 'Untitled journal'),'journal','compact',`data-id="${entry.id}"`)).join('')}</div>` : ''}
      <div class="row">${btn('task-from-calendar','Schedule task','plus','compact')}${btn('journal-from-calendar','Write journal','journal','compact')}</div>
    </div>
  </div>`;
}

export function statsView({ state, ui }) {
  const days = groupSessions(state.sessions);
  const today = dayKey();
  const streak = getStreaks(days,today);
  const total = state.sessions.reduce((sum,item) => sum + item.seconds,0);
  const todaySeconds = days.get(today)?.seconds || 0;
  const range = ui.statsRange;
  const entries = Array.from({length:range},(_,i) => {
    const date = shiftDay(today, i-range+1);
    return { date, seconds: days.get(date)?.seconds || 0 };
  });
  const step = Math.max(60, Math.ceil(Math.max(state.focus.goal * 60,...entries.map(entry => entry.seconds)) / 900) * 300);
  const max = step * 3;
  const selected = ui.statDay && entries.some(entry => entry.date === ui.statDay) ? ui.statDay : today;
  const selectedSessions = days.get(selected);
  const goals = [
    ['First focus', state.sessions.length >= 1, 'Complete one focus session'],
    ['Three-day streak', streak.longest >= 3, 'Focus three days in a row'],
    ['Five hours', total >= 18000, 'Log five hours of focus'],
    ['Ten tasks', state.tasks.filter(task => task.done).length >= 10, 'Complete ten tasks'],
    ['Journal keeper', state.entries.filter(e => e.type === 'journal').length >= 5, 'Save five journal entries'],
    ['Seven-day streak', streak.longest >= 7, 'Focus seven days in a row'],
  ];
  return `<div class="stack">
    <div class="stat-line">${[
      ['Total focus',formatMinutes(total)],['Current streak',streak.current + (streak.current === 1 ? ' day' : ' days')],['Best streak',streak.longest + (streak.longest === 1 ? ' day' : ' days')]
    ].map(([label,value]) => `<div class="inset stat-cell"><strong>${value}</strong><small>${label}</small></div>`).join('')}</div>
    <div class="row"><strong class="small-label">Focus history</strong><div class="row end">${[7,30].map(value => btn('stats-range',value + ' days',null,'compact',`data-value="${value}" aria-pressed="${range===value}"`)).join('')}</div></div>
    <div class="inset chart-frame">
      <div class="chart-axis" aria-hidden="true">${[3,2,1,0].map(value => `<span>${value ? formatMinutes(step * value) : '0'}</span>`).join('')}</div>
      <div class="chart chart-${range}" style="--columns:${range}" aria-label="Focus minutes by date">${entries.map(({ date, seconds },i) => `<button type="button" class="chart-bar" aria-pressed="${selected === date}" data-action="stats-day" data-value="${date}" title="${when(date)} · ${formatMinutes(seconds)}" aria-label="${when(date)}, ${formatMinutes(seconds)}" style="--height:${clamp(seconds/max*84,2,84)}px"><i></i><span>${range === 7 || i % 5 === 4 ? parseDay(date).getDate() : ''}</span></button>`).join('')}</div>
    </div>
    <p class="chart-detail" role="status">${fullDateFormat.format(parseDay(selected))} · ${formatMinutes(selectedSessions?.seconds || 0)} · ${sessionCount(selectedSessions?.sessions.length || 0)}</p>
    ${selectedSessions ? `<ul class="day-list inset" style="padding:5px 8px">${selectedSessions.sessions.map(session => `<li>${formatMinutes(session.seconds)} · ${esc(session.title || 'Unassigned focus')}</li>`).join('')}</ul>` : ''}
    <form class="row" data-form="goal"><span class="small-label">Today · ${formatMinutes(todaySeconds)} of ${state.focus.goal}m</span><label class="field end" style="width:76px"><input aria-label="Daily goal minutes" name="goal" type="number" min="1" max="720" required value="${state.focus.goal}"></label><button type="submit" class="bevel compact">Set goal</button></form>
    <div><h3 class="section-title">Achievements · ${goals.filter(goal => goal[1]).length}/${goals.length}</h3><div class="achievements inset">${goals.map(([label,unlocked,description]) => `<span class="achievement ${unlocked ? 'unlocked' : ''}" title="${description}">${icon(unlocked ? 'trophy' : 'lock')}<span>${label}<span class="sr-only"> · ${unlocked ? 'Unlocked' : description}</span></span></span>`).join('')}</div></div>
  </div>`;
}

export function roomView({ state }) {
  const { room } = state;
  return `<div class="stack">
    <div><h3 class="section-title">Time of day</h3><div class="room-options">${Object.entries(times).map(([key,label]) => btn('room-time',label,key,'',`data-value="${key}" aria-pressed="${room.time === key}"`)).join('')}</div></div>
    <div><h3 class="section-title">Window weather</h3><div class="room-options weather-options">${Object.entries(weathers).map(([key,label]) => btn('room-weather',label,key === 'clear' ? 'day' : key,'',`data-value="${key}" aria-pressed="${room.weather === key}"`)).join('')}</div></div>
    <hr class="rule">
    <label class="setting-row"><span class="small-label">Room brightness</span><input type="range" data-input="brightness" min="45" max="120" value="${room.brightness}"><output class="slider-value" id="room-brightness">${room.brightness}%</output></label>
    <div class="row">${btn('lamp',room.lamp ? 'Lamp on' : 'Lamp off','lamp','',`aria-pressed="${room.lamp}"`)}${btn('fullscreen','Fullscreen','fullscreen')}${btn('immersive','Room view','immersive')}</div>
    <p class="secondary" style="margin:0">The synth, desk lamp, computer, speaker and window respond to a click.</p>
  </div>`;
}

export const views = { focus:focusView, radio:radioView, ambience:ambienceView, planner:plannerView, journal:journalView, calendar:calendarView, stats:statsView, room:roomView };
