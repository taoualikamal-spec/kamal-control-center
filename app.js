/* Kamal Control Center - private, offline-first tracker */
const STORAGE_KEY = 'kamal-control-center.v1';
const moneyFormat = new Intl.NumberFormat('en-MA', { maximumFractionDigits: 0 });
const DAY_MS = 24 * 60 * 60 * 1000;

const envelopeIcons = { family: '⌂', personal: '◌', debt: '↘', emergency: '✦' };
const defaultEnvelopes = [
  { id: 'family', name: 'Family & home', percent: 60, target: 8000, color: '#69a9ff' },
  { id: 'personal', name: 'Myself', percent: 20, target: 3000, color: '#ba9aff' },
  { id: 'debt', name: 'Money I owe', percent: 15, target: 0, color: '#ff9b70' },
  { id: 'emergency', name: 'Just in case', percent: 5, target: 1000, color: '#53d6ad' }
];
const defaultHabits = [
  { id: 'money', title: 'Write down today’s money', detail: 'Every amount you got or spent.' },
  { id: 'focus', title: 'Do 25 minutes of focus', detail: 'One block of real work, with the phone away.' },
  { id: 'review', title: 'Write a short note before bed', detail: 'Two minutes. How the day went.' }
];
const timeCategories = {
  stolen: ['Phone / social media', 'Videos / TV', 'Chatting', 'Games', 'Putting things off', 'Other'],
  focus: ['Paid work', 'Making money', 'Learning', 'Building something', 'Family', 'Other']
};

// Simple labels. Storage keys stay 'stolen'/'focus' so old data still loads.
const timeTypeLabel = { stolen: 'Lost', focus: 'Focus' };

const defaultSubstances = [
  { id: 'cigarettes', name: 'Cigarettes', costPerUse: 3 },
  { id: 'cannabis', name: 'Weed', costPerUse: 30 }
];

const cravingTriggers = ['Stress', 'Money worry', 'Bored', 'After food', 'With people', 'Tired', 'Feeling sad', 'My usual time', 'Other'];

// Tappable answers, so "what did it help with" can actually be counted.
// Free text could never be added up, which is why that panel stayed empty.
const helpOptions = ['Calm down', 'Take a break', 'Stop thinking', 'Be with people', 'Reward myself', 'Get to sleep', 'Feel less bored'];

// Shown one after another while waiting. The feeling rises, then falls —
// the job is to stay busy for a few minutes, not to be strong.
const surfScript = [
  'This feeling will get strong, then it will go. You only have to wait.',
  'Breathe in for 4 seconds. Hold for 4. Breathe out for 6. Again.',
  'Where do you feel it in your body? Just watch it. Do not fight it.',
  'It is getting stronger now. That is normal. It will not stay.',
  'If you can, walk for two minutes. Moving your body really does help.',
  'You only have to wait a few more minutes. Not for ever.',
  'The strongest part is passing now. It gets easier from here.',
  'Almost done. Whatever you do next, writing this down helped.'
];

const SURF_SECONDS = 300;

const envelopePalette = ['#69a9ff', '#ba9aff', '#ff9b70', '#53d6ad', '#f7c968', '#fa7888', '#8abaff', '#c7aaff'];

function defaultState() {
  return {
    version: 1,
    settings: { envelopes: structuredClone(defaultEnvelopes), habits: structuredClone(defaultHabits), substances: structuredClone(defaultSubstances), debtTotal: 45000, dailyFocusTarget: 120, keepForLiving: 0, wakeTarget: '' },
    transactions: [],
    timeEntries: [],
    cravings: [],
    bills: [],
    payback: [],
    home: normalizeHome(null),
    routine: normalizeRoutine(null),
    days: {},
    checkins: {},
    months: {},
    years: {},
    dismissedInsights: [],
    activeTimer: null,
    activeSurf: null,
    updatedAt: new Date().toISOString()
  };
}

/* Wording written before the plain-English pass lives in saved data, not in code.
   Rewrite only the exact old default strings, so anything renamed by hand is kept. */
const wordingUpgrades = {
  habitTitle: {
    'Track today’s money': 'Write down today’s money',
    'Protect one focus block': 'Do 25 minutes of focus',
    'Close the day clearly': 'Write a short note before bed'
  },
  habitDetail: {
    'Record every payment received or spent.': 'Every amount you got or spent.',
    'At least 25 minutes on a meaningful task.': 'One block of real work, with the phone away.',
    'Write a two-minute note before sleep.': 'Two minutes. How the day went.'
  },
  envelopeName: {
    'Family & Home': 'Family & home',
    'Personal Needs': 'Myself',
    'Debt': 'Money I owe',
    'Emergency': 'Just in case'
  },
  substanceName: { 'Cannabis': 'Weed' }
};

function upgradeWording(settings) {
  settings.habits.forEach(habit => {
    habit.title = wordingUpgrades.habitTitle[habit.title] || habit.title;
    habit.detail = wordingUpgrades.habitDetail[habit.detail] || habit.detail;
  });
  settings.envelopes.forEach(envelope => {
    envelope.name = wordingUpgrades.envelopeName[envelope.name] || envelope.name;
  });
  settings.substances.forEach(substance => {
    substance.name = wordingUpgrades.substanceName[substance.name] || substance.name;
  });
}

function normalizeSettings(settings) {
  settings.envelopes = (settings.envelopes || defaultEnvelopes).map((item, index) => ({ ...defaultEnvelopes[index], ...item }));
  settings.habits = (settings.habits && settings.habits.length ? settings.habits : structuredClone(defaultHabits)).map(item => ({ detail: '', ...item }));
  settings.substances = (settings.substances && settings.substances.length ? settings.substances : structuredClone(defaultSubstances)).map(item => ({ costPerUse: 0, ...item }));
  settings.debtTotal = Number(settings.debtTotal ?? 45000);
  settings.dailyFocusTarget = Math.max(0, Number(settings.dailyFocusTarget ?? 120));
  settings.keepForLiving = Math.max(0, Number(settings.keepForLiving ?? 0));
  settings.wakeTarget = String(settings.wakeTarget || '');
  // What is left in a box carries into the next month from this day on. Months
  // before it were counted one by one and stay as they were.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(settings.boxesSince || ''))) settings.boxesSince = `${new Date().toISOString().slice(0, 7)}-01`;
  upgradeWording(settings);
  return settings;
}

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!stored || !stored.settings) return defaultState();
    normalizeSettings(stored.settings);
    stored.transactions ||= [];
    stored.timeEntries ||= [];
    stored.cravings ||= [];
    stored.bills = normalizeBills(stored.bills);
    stored.payback = normalizePayback(stored.payback);
    stored.home = normalizeHome(stored.home);
    stored.routine = normalizeRoutine(stored.routine);
    stored.days ||= {};
    stored.checkins = stored.checkins && typeof stored.checkins === 'object' ? stored.checkins : {};
    stored.dismissedInsights ||= [];
    stored.months ||= {};
    stored.years ||= {};
    stored.activeSurf ||= null;
    return stored;
  } catch { return defaultState(); }
}

let state = loadState();
let currentTransactionFilter = 'month';
let installEvent = null;
let toastTimeout;
let selectedDate;   // set during init, once today() exists
let selectedMonth;
let editingIncomeId = null;
let editingBillId = null;
let payPicks = {};          // what the user chose to pay first from incoming money
let payPicksTouched = false; // false while the app's suggestion is still in charge
let editingExpenseId = null;
let editingTimeId = null;
let themePreference = localStorage.getItem('kamal-theme') || 'system';
const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)');

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const money = amount => `${moneyFormat.format(Math.round(Number(amount || 0)))} MAD`;
const today = () => new Date().toISOString().slice(0, 10);
const monthKey = (date = today()) => String(date).slice(0, 7);
const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dateLabel = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function saveState() {
  state.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  $('#storageNote').textContent = `Saved on this phone: ${new Date(state.updatedAt).toLocaleString()}`;
}

function toast(message) {
  const box = $('#toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => box.classList.remove('show'), 2600);
}

function isCurrentMonth(date) { return monthKey(date) === monthKey(); }
function beginningOfDay(date) { return new Date(`${date}T00:00:00`).getTime(); }
function getDayData(date = today()) {
  state.days[date] ||= { priority: '', reflection: '', habits: {} };
  return state.days[date];
}

const MAX_TASKS = 3;

/* ---------- Sleep ----------
   A night belongs to the morning you woke up, so the day's sleep sits with
   the day it powers. Waking time matters more than hours here: a steady wake
   time is what pulls everything else into line. */
const minutesOfDay = time => {
  const [hours, mins] = String(time || '').split(':').map(Number);
  return Number.isFinite(hours) && Number.isFinite(mins) ? hours * 60 + mins : null;
};
const clockFromMinutes = total => {
  const wrapped = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};
const formatSleep = minutes => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

function sleepMinutes(sleep) {
  const start = minutesOfDay(sleep && sleep.toBed);
  const end = minutesOfDay(sleep && sleep.wokeAt);
  if (start === null || end === null) return 0;
  return (end <= start ? end + 1440 : end) - start;
}

function setSleep(field, value) {
  const day = getDayData(selectedDate);
  day.sleep = { ...(day.sleep || {}), [field]: value };
  if (!day.sleep.toBed && !day.sleep.wokeAt) delete day.sleep;
  saveState();
  renderDay();
}

function sleepNights(dayCount = 30) {
  return lastDates(dayCount)
    .map(date => ({ date, sleep: state.days[date] && state.days[date].sleep }))
    .filter(item => item.sleep && item.sleep.toBed && item.sleep.wokeAt);
}

function sleepStats(dayCount = 30) {
  const nights = sleepNights(dayCount);
  if (!nights.length) return { nights: 0 };
  const durations = nights.map(item => sleepMinutes(item.sleep));
  const wakes = nights.map(item => minutesOfDay(item.sleep.wokeAt));
  const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
  const averageWake = mean(wakes);
  return {
    nights: nights.length,
    averageMinutes: Math.round(mean(durations)),
    averageWake: clockFromMinutes(averageWake),
    // How much the wake time moves around, which is the part that matters.
    wakeSpread: Math.round(mean(wakes.map(value => Math.abs(value - averageWake))))
  };
}

// Days hold small actions, months hold big ones, years hold the whole view.
const yearKey = (date = today()) => String(date).slice(0, 4);

/* Which day and month the user is looking at. Noon anchoring keeps the
   arithmetic safe across daylight-saving shifts. */
function shiftDate(date, days) {
  return new Date(new Date(`${date}T12:00:00`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}
function shiftMonth(key, months) {
  const [year, month] = key.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}`;
}
function firstOfMonth(key) { return `${key}-01`; }

function dayTitleFor(date) {
  if (date === today()) return 'Today';
  if (date === shiftDate(today(), -1)) return 'Yesterday';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

function setSelectedDate(date) {
  if (date > today()) return;
  selectedDate = date;
  renderDay();
  renderTransactions();
}

function setSelectedMonth(key) {
  if (key > monthKey()) return;
  selectedMonth = key;
  renderMonth();
  renderTransactions();
}
function getMonthData(key = monthKey()) {
  state.months[key] ||= { bigMove: '', done: false };
  return state.months[key];
}
function getYearData(key = yearKey()) {
  state.years[key] ||= { theme: '', note: '' };
  return state.years[key];
}

// Carry unfinished tasks from the most recent earlier day into today, once per day.
function rolloverTasks() {
  const day = getDayData(today());
  if (Array.isArray(day.tasks)) return;
  const priorDates = Object.keys(state.days).filter(date => date < today() && Array.isArray(state.days[date].tasks)).sort();
  const lastDate = priorDates[priorDates.length - 1];
  const carried = lastDate ? state.days[lastDate].tasks.filter(task => !task.done).map(task => ({ id: makeId(), text: task.text, done: false, rolled: true })) : [];
  day.tasks = carried;
  if (carried.length) saveState();
}

function addTask(text) {
  const value = text.trim();
  if (!value) return;
  const day = getDayData(selectedDate);
  day.tasks ||= [];
  if (day.tasks.length >= MAX_TASKS) { toast(`Only ${MAX_TASKS} at a time. Finish or remove one first.`); return; }
  day.tasks.push({ id: makeId(), text: value, done: false });
  saveState();
  renderTasks();
  updateTimerTaskOptions();
}

function toggleTask(id, done) {
  const day = getDayData(selectedDate);
  const task = (day.tasks || []).find(item => item.id === id);
  if (!task) return;
  task.done = done;
  saveState();
  renderTasks();
  renderFocusGoal();
  updateTimerTaskOptions();
}

function deleteTask(id) {
  const day = getDayData(selectedDate);
  day.tasks = (day.tasks || []).filter(item => item.id !== id);
  saveState();
  renderTasks();
  updateTimerTaskOptions();
}

/* ---------- Urges: capture, ride, log ----------
   Every craving gets logged whether or not it was acted on. A craving you gave
   into is still data worth having, so nothing here is phrased as a failure. */

let pendingDebriefId = null;

function substanceById(id) { return state.settings.substances.find(item => item.id === id); }

// "cigarettes or weed" — built from what this person actually tracks, so the
// button names the real feeling instead of an abstract one.
function substancePhrase() {
  const names = state.settings.substances.map(item => String(item.name || '').trim().toLowerCase()).filter(Boolean);
  if (!names.length) return 'it';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

// How long to wait, learned from this person's own successful waits.
const personalWait = () => Insights.personalWaitSeconds(state, SURF_SECONDS);
const surfMinutes = () => Math.round(personalWait() / 60);

function beginSurf() {
  const substanceId = $('#cravingSubstance').value;
  state.activeSurf = {
    substanceId,
    trigger: $('#cravingTrigger').value,
    intensity: Number($('#cravingIntensity').value || 3),
    startedAt: new Date().toISOString(),
    targetSeconds: personalWait()
  };
  requestNotifyPermission();
  surfNotified = false;
  saveState();
  renderBody();
  toast('Stay here. It gets strong, then it goes.');
}

function cancelSurf() {
  state.activeSurf = null;
  surfNotified = false;
  saveState();
  renderBody();
  toast('Stopped. Nothing was saved.');
}

function logCraving(outcome) {
  const surf = state.activeSurf;
  const substanceId = surf ? surf.substanceId : $('#cravingSubstance').value;
  const substance = substanceById(substanceId);
  const seconds = surf ? Math.round((Date.now() - new Date(surf.startedAt).getTime()) / 1000) : 0;
  const recovered = outcome === 'rode' ? Number(substance?.costPerUse || 0) : 0;
  state.cravings.push({
    id: makeId(),
    date: today(),
    substanceId,
    substance: substance?.name || 'Craving',
    trigger: surf ? surf.trigger : $('#cravingTrigger').value,
    intensity: surf ? surf.intensity : Number($('#cravingIntensity').value || 3),
    outcome,
    secondsSurfed: seconds,
    recovered,
    createdAt: new Date().toISOString()
  });
  state.activeSurf = null;
  surfNotified = false;
  const logged = state.cravings[state.cravings.length - 1];
  // A lapse is where people quit. Answer it instead of leaving silence.
  if (outcome !== 'rode') pendingDebriefId = logged.id;
  saveState();
  renderAll();
  if (outcome === 'rode') toast(`You waited. You kept ${money(recovered)}.`);
}

function debriefHeadline(outcome) {
  return outcome === 'less'
    ? 'Less than usual is still better. Take it.'
    : 'This does not make you a bad person. It was one hard moment.';
}

function saveDebrief() {
  const entry = state.cravings.find(item => item.id === pendingDebriefId);
  if (entry) {
    entry.debrief = {
      gaveTags: $$('#helpChips .chip-toggle.on').map(button => button.dataset.help),
      gave: $('#debriefGave').value.trim(),
      next: $('#debriefNext').value.trim()
    };
  }
  closeDebrief();
  saveState();
  renderAll();
  toast('Saved. This is how you learn the pattern.');
}

function skipDebrief() {
  closeDebrief();
  renderBody();
  toast('That is fine. It is saved either way.');
}

function closeDebrief() {
  pendingDebriefId = null;
  ['#debriefGave', '#debriefNext'].forEach(selector => { $(selector).value = ''; });
  const chips = $('#helpChips');
  chips.dataset.for = '';
  chips.innerHTML = '';
}

function timeOfDayBand(iso) {
  const hour = new Date(iso).getHours();
  if (hour < 6) return 'late at night';
  if (hour < 12) return 'in the morning';
  if (hour < 18) return 'in the afternoon';
  return 'in the evening';
}

/* Turns the answers into findings. Uses the three fields that used to be
   collected and never read: how strong it was, how long the wait took,
   and what it helped with. */
function cravingInsights() {
  const all = state.cravings;
  const waited = all.filter(entry => entry.outcome === 'rode' && Number(entry.secondsSurfed) > 0);
  const average = list => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0);

  const tagCounts = {};
  all.forEach(entry => (entry.debrief?.gaveTags || []).forEach(tag => { tagCounts[tag] = (tagCounts[tag] || 0) + 1; }));
  const tags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);

  const reasons = all.reduce((map, entry) => ({ ...map, [entry.trigger]: (map[entry.trigger] || 0) + 1 }), {});
  const topReason = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0];

  const bands = all.reduce((map, entry) => {
    const band = timeOfDayBand(entry.createdAt);
    return { ...map, [band]: (map[band] || 0) + 1 };
  }, {});
  const topBand = Object.entries(bands).sort((a, b) => b[1] - a[1])[0];

  const waitMinutes = waited.map(entry => Math.max(1, Math.round(entry.secondsSurfed / 60)));
  const strong = waited.filter(entry => Number(entry.intensity) >= 4).map(entry => entry.secondsSurfed / 60);
  const mild = waited.filter(entry => Number(entry.intensity) <= 3).map(entry => entry.secondsSurfed / 60);

  const lastPlan = all.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .find(entry => entry.debrief?.next)?.debrief.next || '';

  return {
    total: all.length,
    tags,
    tagTotal: tags.reduce((sum, item) => sum + item[1], 0),
    topReason,
    topBand,
    waitedCount: waited.length,
    avgWait: waitMinutes.length ? Math.round(average(waitMinutes)) : 0,
    maxWait: waitMinutes.length ? Math.max(...waitMinutes) : 0,
    strongAvg: average(strong), mildAvg: average(mild),
    strongCount: strong.length, mildCount: mild.length,
    lastPlan
  };
}

function cravingsOn(dateFilter) { return state.cravings.filter(dateFilter); }
function recoveredTotal(entries = state.cravings) { return entries.reduce((sum, entry) => sum + Number(entry.recovered || 0), 0); }

function cravingStats() {
  const week = new Set(weekDates());
  const recent = cravingsOn(entry => week.has(entry.date));
  const acted = recent.filter(entry => entry.outcome !== 'used');
  const triggers = recent.reduce((map, entry) => ({ ...map, [entry.trigger]: (map[entry.trigger] || 0) + 1 }), {});
  const topTrigger = Object.entries(triggers).sort((a, b) => b[1] - a[1])[0];
  return {
    weekCount: recent.length,
    rodeCount: recent.filter(entry => entry.outcome === 'rode').length,
    rideRate: recent.length ? Math.round(acted.length / recent.length * 100) : 0,
    topTrigger: topTrigger ? topTrigger[0] : null,
    topTriggerCount: topTrigger ? topTrigger[1] : 0,
    recoveredMonth: recoveredTotal(cravingsOn(entry => monthKey(entry.date) === monthKey())),
    recoveredAll: recoveredTotal(),
    rodeAll: state.cravings.filter(entry => entry.outcome === 'rode').length
  };
}

function focusOnTasksFor(date = selectedDate) {
  return state.timeEntries.filter(entry => entry.type === 'focus' && entry.date === date && entry.task).reduce((sum, entry) => sum + Number(entry.minutes), 0);
}

function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.connect(gain); gain.connect(ctx.destination);
      const start = ctx.currentTime + index * 0.18;
      oscillator.type = 'sine';
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
      oscillator.start(start);
      oscillator.stop(start + 0.52);
    });
    setTimeout(() => ctx.close?.(), 1500);
  } catch { /* audio unavailable */ }
}

function requestNotifyPermission() {
  try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ }
}

function notify(title, body) {
  try { if (window.Notification && Notification.permission === 'granted') new Notification(title, { body, icon: 'icon.svg' }); } catch { /* ignore */ }
}

function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const m = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/* The split of money left after bills. "Keep for food and fuel" is also a
   floor for the Myself box: in a week where bills take most of the money,
   20% of a small rest is not enough to eat, so Myself gets up to that amount
   first and the other boxes share what is left by their own percentages.
   In a normal week Myself's 20% is already above the floor and nothing
   changes. */
function splitIncome(amount) {
  const allocations = {};
  const envelopes = state.settings.envelopes;
  const floor = Math.min(amount, Number(state.settings.keepForLiving || 0));
  const mine = envelopes.find(envelope => envelope.id === 'personal');
  const mineUsual = mine ? Math.round(amount * Number(mine.percent) / 100) : 0;
  if (mine && floor > mineUsual) {
    allocations[mine.id] = floor;
    const others = envelopes.filter(envelope => envelope !== mine);
    const othersPercent = others.reduce((sum, envelope) => sum + Number(envelope.percent), 0);
    const rest = amount - floor;
    let allocated = 0;
    others.forEach((envelope, index) => {
      const allocation = index === others.length - 1 ? rest - allocated : othersPercent ? Math.round(rest * Number(envelope.percent) / othersPercent) : 0;
      allocations[envelope.id] = allocation;
      allocated += allocation;
    });
    if (!othersPercent && others.length === 0) allocations[mine.id] = amount;
    return allocations;
  }
  let allocated = 0;
  envelopes.forEach((envelope, index) => {
    const allocation = index === envelopes.length - 1 ? amount - allocated : Math.round(amount * Number(envelope.percent) / 100);
    allocations[envelope.id] = allocation;
    allocated += allocation;
  });
  return allocations;
}

function entriesForMonth(entries, dateKey = today()) {
  return entries.filter(entry => monthKey(entry.date) === monthKey(dateKey));
}

function envelopeMetrics(dateKey = today()) {
  const metrics = Object.fromEntries(state.settings.envelopes.map(envelope => [envelope.id, { funded: 0, spent: 0, balance: 0, carried: 0 }]));
  const month = String(dateKey).slice(0, 7);
  const since = state.settings.boxesSince || `${month}-01`;
  state.transactions.forEach(entry => {
    const entryMonth = String(entry.date).slice(0, 7);
    const thisMonth = entryMonth === month;
    // Left over (or owed) from earlier months, so a box is what you really hold.
    const before = !thisMonth && entryMonth < month && entry.date >= since;
    if (!thisMonth && !before) return;
    if (entry.type === 'income') {
      Object.entries(entry.allocations || {}).forEach(([id, amount]) => {
        if (!metrics[id]) return;
        metrics[id].balance += Number(amount);
        if (thisMonth) metrics[id].funded += Number(amount); else metrics[id].carried += Number(amount);
      });
    }
    if (entry.type === 'expense' && metrics[entry.envelopeId]) {
      metrics[entry.envelopeId].balance -= Number(entry.amount);
      if (thisMonth) metrics[entry.envelopeId].spent += Number(entry.amount); else metrics[entry.envelopeId].carried -= Number(entry.amount);
    }
    if (entry.type === 'move') {
      [[entry.fromEnvelopeId, -1], [entry.toEnvelopeId, 1]].forEach(([id, sign]) => {
        if (!metrics[id]) return;
        metrics[id].balance += sign * Number(entry.amount);
        if (thisMonth) metrics[id].moved = (metrics[id].moved || 0) + sign * Number(entry.amount); else metrics[id].carried += sign * Number(entry.amount);
      });
    }
  });
  return metrics;
}

function totalIncome(dateKey = today()) {
  return entriesForMonth(state.transactions, dateKey).filter(entry => entry.type === 'income').reduce((sum, entry) => sum + Number(entry.amount), 0);
}

/* ---------- Bills: pay what is urgent first, split only what is left ----------
   A fixed percentage split assumes money arrives before the bills. Under money
   pressure it arrives after them, so the boxes showed money that was already
   gone and the app stopped describing reality. Bills are paid first; the split
   rule only ever touches the remainder. */

const BILL_SOON_DAYS = 7;

/* Three levels, not a yes/no flag. Fuel is not just "needed to live" — it is
   what earns tomorrow's money, so nothing may be paid before it. */
const BILL_ORDER = { earn: 0, live: 1, other: 2 };
const billPriorityLabel = { earn: 'to earn money', live: 'to live', other: '' };
const billRank = bill => (BILL_ORDER[bill.priority] === undefined ? BILL_ORDER.live : BILL_ORDER[bill.priority]);

// Bills saved before the three levels existed carried a yes/no "needed to live".
function normalizeBills(bills) {
  return (bills || []).map(bill => ({
    ...bill,
    priority: bill.priority || (bill.essential === false ? 'other' : 'live')
  }));
}
const sumAmounts = list => list.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

/* ---------- Pay back in order ----------
   The people you owe, in the order you chose to pay them (smallest first is the
   usual way: each one you finish is one less person waiting). Names live only
   in this phone's storage, never in the code. Ticking one is not a test you can
   fail: you can untick it, and nothing resets. "Own plan" items, like a
   business with a contract, are paid on their own schedule beside the list.
   A debt can be paid in parts. Each part is also money out of the "Money I
   owe" box, so Money out and Pay back always tell the same story: delete or
   change it in one place and the other follows. */
// Runs while the saved state loads, before makeId exists, so it makes its own ids.
function paybackId() {
  return `pb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePayback(list) {
  return (Array.isArray(list) ? list : [])
    .filter(item => item && String(item.name || '').trim())
    .map(item => ({
      id: item.id || paybackId(),
      name: String(item.name).trim(),
      amount: Math.max(0, Math.round(Number(item.amount || 0))),
      separate: Boolean(item.separate),
      paidOn: item.paidOn || null,
      payments: (Array.isArray(item.payments) ? item.payments : [])
        .filter(part => part && /^\d{4}-\d{2}-\d{2}$/.test(String(part.date || '')) && Number(part.amount) > 0)
        .map(part => ({ id: part.id || paybackId(), date: part.date, amount: Math.round(Number(part.amount)), full: Boolean(part.full), transactionId: part.transactionId || null }))
    }));
}

// Ticked before parts existed: paid in full, with no parts recorded.
function paybackPaid(item) {
  if (item.payments.length) return Math.min(item.amount, sumAmounts(item.payments));
  return item.paidOn ? item.amount : 0;
}
function paybackLeftOf(item) { return Math.max(0, item.amount - paybackPaid(item)); }

// Done when nothing is left; the date is the day the last part was paid.
function refreshPaybackDone(item) {
  if (!item.payments.length) return;
  const last = [...item.payments].sort((a, b) => a.date.localeCompare(b.date)).pop();
  item.paidOn = paybackLeftOf(item) === 0 ? last.date : null;
}

function debtEnvelopeId() {
  const boxes = state.settings.envelopes;
  return (boxes.find(box => box.id === 'debt') || boxes.find(box => /owe|debt/i.test(box.name)) || {}).id || null;
}

// Pay part (or all) of what is left. Never more than what is left.
function payPayback(id, amount, date = today(), full = false) {
  const item = state.payback.find(entry => entry.id === id);
  if (!item) return null;
  const value = Math.min(paybackLeftOf(item), Math.round(Number(amount || 0)));
  if (!(value > 0)) return null;
  const part = { id: makeId(), date, amount: value, full, transactionId: null };
  const box = debtEnvelopeId();
  if (box) {
    const expense = { id: makeId(), type: 'expense', amount: value, date, envelopeId: box, note: `Paid back: ${item.name}`, paybackItemId: item.id, paybackPartId: part.id, createdAt: new Date().toISOString() };
    state.transactions.push(expense);
    part.transactionId = expense.id;
  }
  item.payments.push(part);
  refreshPaybackDone(item);
  return part;
}

function removePaybackPart(itemId, partId) {
  const item = state.payback.find(entry => entry.id === itemId);
  const part = item && item.payments.find(entry => entry.id === partId);
  if (!part) return false;
  item.payments = item.payments.filter(entry => entry.id !== partId);
  if (part.transactionId) state.transactions = state.transactions.filter(entry => entry.id !== part.transactionId);
  if (!item.payments.length) item.paidOn = null;
  refreshPaybackDone(item);
  return true;
}

// Change the name or the total owed. A smaller total can finish the debt.
function editPayback(id, { name, amount }) {
  const item = state.payback.find(entry => entry.id === id);
  if (!item) return null;
  const cleanName = String(name ?? item.name).trim();
  const total = Math.round(Number(amount ?? item.amount));
  if (!cleanName || !(total > 0)) return null;
  const clash = state.payback.some(entry => entry.id !== id && entry.name.toLowerCase() === cleanName.toLowerCase());
  if (clash) return null;
  item.name = cleanName;
  item.amount = total;
  if (item.payments.length) refreshPaybackDone(item);
  return item;
}

// Money out was changed or deleted: Pay back follows.
function syncPaybackFromTransactions() {
  const byId = new Map(state.transactions.map(entry => [entry.id, entry]));
  state.payback.forEach(item => {
    const before = item.payments.length;
    item.payments = item.payments.filter(part => !part.transactionId || byId.has(part.transactionId));
    item.payments.forEach(part => {
      const entry = part.transactionId && byId.get(part.transactionId);
      if (entry) { part.amount = Math.round(Number(entry.amount)); part.date = entry.date; }
    });
    if (before && !item.payments.length) item.paidOn = null;
    refreshPaybackDone(item);
  });
}

// "Amine 300", "Karim Bennani: 1,000 dh", "Car agency 3400 own plan" -> items.
function parsePaybackLines(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const separate = /\b(own plan|separate)\b/i.test(line);
    const clean = line.replace(/\b(own plan|separate)\b/ig, '').replace(/\(.*?\)/g, ' ');
    const match = clean.match(/^(.*?)[\s:=-]*([\d][\d\s.,]*)\s*(dh|mad|dirhams?)?\s*$/i);
    if (!match) return null;
    const name = match[1].replace(/[\s:=-]+$/, '').trim();
    const amount = Math.round(Number(match[2].replace(/[\s.,]/g, '')));
    return name && amount > 0 ? { name, amount, separate } : null;
  }).filter(Boolean);
}

function paybackSummary(list = state.payback) {
  const inOrder = list.filter(item => !item.separate);
  const separate = list.filter(item => item.separate);
  const paid = list.filter(item => paybackLeftOf(item) === 0);
  const total = sumAmounts(list);
  const paidAmount = list.reduce((sum, item) => sum + paybackPaid(item), 0);
  return {
    inOrder, separate,
    people: list.length,
    paidCount: paid.length,
    total, paidAmount,
    left: total - paidAmount,
    next: inOrder.find(item => paybackLeftOf(item) > 0) || null
  };
}

function addPaybackItems(items) {
  const known = new Set(state.payback.map(item => item.name.toLowerCase()));
  const fresh = normalizePayback(items).filter(item => !known.has(item.name.toLowerCase()));
  state.payback.push(...fresh);
  return fresh.length;
}

// The tick: pay whatever is left, or undo that tick (parts paid before stay).
function setPaybackPaid(id, paid, date = today()) {
  const item = state.payback.find(entry => entry.id === id);
  if (!item) return null;
  if (paid) {
    if (paybackLeftOf(item) > 0) payPayback(id, paybackLeftOf(item), date, true);
    return item;
  }
  const ticked = item.payments.filter(part => part.full);
  if (ticked.length) ticked.forEach(part => removePaybackPart(item.id, part.id));
  else if (!item.payments.length) item.paidOn = null;
  return item;
}

function movePayback(id, step) {
  const from = state.payback.findIndex(entry => entry.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= state.payback.length) return false;
  [state.payback[from], state.payback[to]] = [state.payback[to], state.payback[from]];
  return true;
}

function removePayback(id) {
  const before = state.payback.length;
  state.payback = state.payback.filter(entry => entry.id !== id);
  return state.payback.length < before;
}

let openPaybackId = null;

function paybackPanel(item) {
  const left = paybackLeftOf(item);
  const parts = [...item.payments].sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="payback-pay">
    ${left ? `<form class="payback-pay-form" data-payback-pay-form="${item.id}">
      <label>Paid now (MAD)<input name="amount" type="number" inputmode="decimal" min="1" max="${left}" step="1" required placeholder="${left}"></label>
      <label>Day<input name="date" type="date" value="${today()}" required></label>
      <button class="secondary-button" type="submit">Save payment</button>
    </form>` : ''}
    ${parts.length ? `<ul class="payback-parts">${parts.map(part => `<li><span>${dateLabel(part.date)}</span><b>${money(part.amount)}</b><button class="delete-button" type="button" data-payback-part="${item.id}" data-part="${part.id}" aria-label="Remove this payment" title="Remove this payment">×</button></li>`).join('')}</ul>` : ''}
    <form class="payback-edit-form" data-payback-edit-form="${item.id}">
      <label>Name<input name="name" maxlength="60" required value="${escapeHtml(item.name)}"></label>
      <label>Owed in total (MAD)<input name="amount" type="number" inputmode="decimal" min="1" step="1" required value="${item.amount}"></label>
      <button class="text-button" type="submit">Save change</button>
    </form>
  </div>`;
}

function paybackRow(item, number, runningTotal) {
  const paid = paybackPaid(item);
  const left = paybackLeftOf(item);
  const done = left === 0;
  const open = openPaybackId === item.id;
  const detail = done ? `Paid${item.paidOn ? ` on ${dateLabel(item.paidOn)}` : ''}`
    : paid ? `${money(paid)} paid of ${money(item.amount)}`
    : runningTotal !== undefined ? `After this one: ${money(runningTotal)} paid` : 'Paid on its own plan';
  return `<div class="payback-row ${done ? 'done' : ''} ${paid && !done ? 'partial' : ''} ${open ? 'open' : ''}" data-payback-row="${item.id}">
    <label class="payback-check">
      <input type="checkbox" data-payback-toggle="${item.id}" ${done ? 'checked' : ''} aria-label="Paid ${escapeHtml(item.name)}">
      <span class="payback-number">${number ?? '·'}</span>
      <span class="payback-main"><b>${escapeHtml(item.name)}</b><small>${detail}</small>${paid && !done ? `<span class="payback-bar"><span style="width:${Math.round((paid / item.amount) * 100)}%"></span></span>` : ''}</span>
      <span class="payback-amount">${money(done ? item.amount : left)}</span>
    </label>
    <button class="payback-more" type="button" data-payback-open="${item.id}" aria-expanded="${open}">${open ? 'Close' : done ? 'Edit' : 'Pay part'}</button>
    <span class="payback-tools">
      <button class="icon-button" type="button" data-payback-move="${item.id}" data-step="-1" aria-label="Move ${escapeHtml(item.name)} up" title="Move up">↑</button>
      <button class="icon-button" type="button" data-payback-move="${item.id}" data-step="1" aria-label="Move ${escapeHtml(item.name)} down" title="Move down">↓</button>
      <button class="delete-button" type="button" data-payback-delete="${item.id}" aria-label="Remove ${escapeHtml(item.name)}" title="Remove">×</button>
    </span>
    ${open ? paybackPanel(item) : ''}
  </div>`;
}

function renderPayback() {
  if (!$('#paybackList')) return;
  const s = paybackSummary();
  $('#paybackPeople').textContent = `${s.paidCount} of ${s.people}`;
  $('#paybackPeopleDetail').textContent = s.people ? `${s.people - s.paidCount} still waiting` : 'Add the people you owe below.';
  $('#paybackLeft').textContent = money(s.left);
  $('#paybackLeftDetail').textContent = s.people ? `${money(s.paidAmount)} paid back, of ${money(s.total)}` : 'Nothing added yet.';
  // Home comes first: while this month's home money is not set aside, the
  // next person waits, and the card says so instead of pushing a creditor.
  const home = homeSummary();
  const homeWaiting = home.target > 0 && !home.covered && Boolean(s.next);
  $('#paybackNext').classList.toggle('waiting', homeWaiting);
  $('#paybackNext').innerHTML = homeWaiting
    ? `Home first: <b>${money(home.toSetAside)}</b> still to set aside for ${homeDueLabel(home.dueDate)}.<small>Then: ${escapeHtml(s.next.name)} — ${money(paybackLeftOf(s.next))}</small>`
    : s.next ? `Next: <b>${escapeHtml(s.next.name)}</b> — ${money(paybackLeftOf(s.next))}${paybackPaid(s.next) ? ' left' : ''}`
    : s.inOrder.length ? 'Everyone on the list is paid. Well done.' : '';
  let running = 0;
  $('#paybackList').innerHTML = s.inOrder.map((item, index) => {
    running += paybackLeftOf(item);
    return paybackRow(item, index + 1, running);
  }).join('') || '<p class="small-note">No one on the list yet.</p>';
  $('#paybackSeparateWrap').hidden = !s.separate.length;
  $('#paybackSeparate').innerHTML = s.separate.map(item => paybackRow(item, null)).join('');
  const entry = $('#paybackEntrySummary');
  if (entry) entry.textContent = s.people ? `${s.paidCount} of ${s.people} paid · ${money(s.left)} left${s.next ? ` · next: ${s.next.name}` : ''}` : 'Your debts, one by one, smallest first.';
}

function handlePaybackClick(event) {
  const opener = event.target.closest('[data-payback-open]');
  if (opener) { openPaybackId = openPaybackId === opener.dataset.paybackOpen ? null : opener.dataset.paybackOpen; renderPayback(); return; }
  const partButton = event.target.closest('[data-payback-part]');
  if (partButton) {
    if (!confirm('Remove this payment? It also comes out of Money out.')) return;
    if (removePaybackPart(partButton.dataset.paybackPart, partButton.dataset.part)) { saveState(); renderAll(); toast('Payment removed.'); }
    return;
  }
  const move = event.target.closest('[data-payback-move]');
  const remove = event.target.closest('[data-payback-delete]');
  if (move) { if (movePayback(move.dataset.paybackMove, Number(move.dataset.step))) { saveState(); renderPayback(); } return; }
  if (remove) {
    const item = state.payback.find(entry => entry.id === remove.dataset.paybackDelete);
    if (!item || !confirm(`Remove ${item.name} from the list?`)) return;
    removePayback(item.id); saveState(); renderPayback();
  }
}

function handlePaybackToggle(event) {
  const box = event.target.closest('[data-payback-toggle]');
  if (!box) return;
  const item = setPaybackPaid(box.dataset.paybackToggle, box.checked);
  if (!item) return;
  // Paid in typed parts, not by a tick: show the parts, so one can be removed.
  const stillPaid = !box.checked && paybackLeftOf(item) === 0;
  if (stillPaid) openPaybackId = item.id;
  saveState(); renderAll();
  toast(stillPaid ? `${item.name} was paid in parts. Remove a payment below to undo it.`
    : paybackLeftOf(item) === 0 ? `${item.name} — paid. One less person waiting.` : `${item.name} is back on the list.`);
}

function handlePaybackSubmit(event) {
  const payForm = event.target.closest('[data-payback-pay-form]');
  const editForm = event.target.closest('[data-payback-edit-form]');
  if (!payForm && !editForm) return;
  event.preventDefault();
  if (payForm) {
    const id = payForm.dataset.paybackPayForm;
    const part = payPayback(id, payForm.elements.amount.value, payForm.elements.date.value || today());
    if (!part) { toast('Type an amount up to what is left.'); return; }
    const item = state.payback.find(entry => entry.id === id);
    openPaybackId = null;
    saveState(); renderAll();
    toast(paybackLeftOf(item) === 0 ? `${item.name} — paid in full. One less person waiting.` : `${money(part.amount)} paid to ${item.name}. ${money(paybackLeftOf(item))} left.`);
    return;
  }
  const item = editPayback(editForm.dataset.paybackEditForm, { name: editForm.elements.name.value, amount: editForm.elements.amount.value });
  if (!item) { toast('Check the name (not already on the list) and the amount.'); return; }
  saveState(); renderAll();
  toast(`${item.name} saved.`);
}

function addPaybackFromForm(event) {
  event.preventDefault();
  const name = $('#paybackName').value.trim();
  const amount = Math.round(Number($('#paybackAmount').value));
  if (!name || !amount || amount < 1) return;
  const added = addPaybackItems([{ name, amount, separate: $('#paybackSeparateInput').checked }]);
  if (!added) { toast(`${name} is already on the list.`); return; }
  event.target.reset();
  saveState(); renderPayback(); toast(`${name} added.`);
}

function addPaybackFromPaste(event) {
  event.preventDefault();
  const items = parsePaybackLines($('#paybackPaste').value);
  if (!items.length) { toast('No lines like "Name 300" found.'); return; }
  const added = addPaybackItems(items);
  $('#paybackPaste').value = '';
  saveState(); renderPayback();
  toast(added ? `${added} added to the list.` : 'They are all on the list already.');
}

/* ---------- Home first ----------
   One amount goes home every month, before anyone on the Pay back list.
   Home money is set aside as each payment arrives, kept apart, and sent on
   the 1st. Anything set aside beyond this month's amount is next month's
   buffer, so one bad month dips the buffer instead of home.
   Home's money is not typed twice: every "Money in" sends its home-box share
   here by itself (worked out from the income, so changing or deleting the
   income changes Home too), and "I sent it home" takes the money out of the
   home box as a real expense.
   Hours are logged because the paycheck only comes after a block of hours
   (40 by default), so the hours are the earliest sign of a short month.
   Nothing here says "late" or "failed": a month either went home in full by
   the 3rd or it did not, and the next one is always the one in front of you. */
const HOME_ON_TIME_DAY = 3;
const WEEKS_PER_MONTH = 4.33;
// Declared as functions, not consts: loadState runs them before the consts below exist.
function homeHours(value) { return Math.round(Number(value || 0) * 100) / 100; }

function normalizeHome(home) {
  const h = home && typeof home === 'object' ? home : {};
  const positive = (value, fallback) => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : fallback; };
  const dated = list => (Array.isArray(list) ? list : []).filter(item => item && /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '')));
  return {
    target: Math.round(positive(h.target, 0)),
    since: /^\d{4}-\d{2}$/.test(String(h.since || '')) ? h.since : '',
    // Money in counts toward home from this day on. Homes set up before this
    // field existed start counting from the day they load.
    startedOn: /^\d{4}-\d{2}-\d{2}$/.test(String(h.startedOn || '')) ? h.startedOn
      : Number(h.target) > 0 ? new Date().toISOString().slice(0, 10) : '',
    weeklyHours: positive(h.weeklyHours, 27),
    blockHours: positive(h.blockHours, 40) || 40,
    rate: positive(h.rate, 0),
    hours: dated(h.hours).map(item => ({ id: item.id || paybackId(), date: item.date, hours: homeHours(item.hours) })).filter(item => item.hours > 0),
    payouts: dated(h.payouts).map(item => ({ id: item.id || paybackId(), date: item.date, amount: Math.max(0, Math.round(Number(item.amount || 0))) })),
    moves: dated(h.moves).filter(item => item.kind === 'aside' || item.kind === 'sent')
      .map(item => ({ id: item.id || paybackId(), date: item.date, kind: item.kind, amount: Math.round(Number(item.amount || 0)), month: /^\d{4}-\d{2}$/.test(String(item.month || '')) ? item.month : item.date.slice(0, 7), transactionId: item.transactionId || null, closesMonth: Boolean(item.closesMonth) }))
      .filter(item => item.amount > 0)
  };
}

// The first month that counts: this one if it is set up by the 3rd, otherwise next.
function homeStartMonth(date = today()) {
  return Number(date.slice(8, 10)) <= HOME_ON_TIME_DAY ? monthKey(date) : shiftMonth(monthKey(date), 1);
}

function setHomeSettings({ target, weeklyHours, blockHours, rate }, date = today()) {
  const home = state.home;
  if (target !== undefined) {
    home.target = Math.max(0, Math.round(Number(target) || 0));
    if (home.target && !home.since) home.since = homeStartMonth(date);
    if (home.target && !home.startedOn) home.startedOn = date;
  }
  if (weeklyHours !== undefined) home.weeklyHours = Math.max(0, Number(weeklyHours) || 0);
  if (blockHours !== undefined) home.blockHours = Math.max(1, Number(blockHours) || 40);
  if (rate !== undefined) home.rate = Math.max(0, Number(rate) || 0);
}

// The money box that is home: "family" in the default boxes, otherwise the
// first box with "home" in its name.
function homeEnvelopeId() {
  const boxes = state.settings.envelopes;
  return (boxes.find(box => box.id === 'family') || boxes.find(box => /home/i.test(box.name)) || {}).id || null;
}

// Home's part of one Money in: what the split put in the home box, not
// counting bills paid from that box out of the same money.
function homeShareOfIncome(entry) {
  const box = homeEnvelopeId();
  if (!box || entry.type !== 'income') return 0;
  const billsFromBox = sumAmounts(paymentsFromIncome(entry.id).filter(payment => payment.envelopeId === box));
  return Math.max(0, Math.round(Number(entry.allocations?.[box] || 0) - billsFromBox));
}

function homeIncomeShares(home = state.home) {
  if (!home.target || !home.startedOn) return [];
  return state.transactions
    .filter(entry => entry.type === 'income' && entry.date >= home.startedOn)
    .map(entry => ({ id: entry.id, date: entry.date, amount: homeShareOfIncome(entry), income: entry.amount, closesBlock: Boolean(entry.closesBlock) }))
    .filter(item => item.amount > 0 || item.closesBlock);
}

// Money already set aside for home that was then spent from the home box:
// a bill marked Paid (Wi-Fi, electricity), or anything put in Money out from
// that box. Bills paid out of the money just arriving are already left out
// of the income share, and "Sent home" is counted as sent, so neither is
// counted here.
function homeSpentFromBox(home = state.home) {
  const box = homeEnvelopeId();
  if (!box || !home.target || !home.startedOn) return [];
  return state.transactions.filter(entry => entry.type === 'expense' && entry.envelopeId === box && entry.date >= home.startedOn && !entry.fromIncomeId && !entry.homeMoveId);
}

// Money moved between boxes: into the home box adds to what is set aside,
// out of it takes away. Positive means more for home.
function homeMoved(home = state.home) {
  const box = homeEnvelopeId();
  if (!box || !home.target || !home.startedOn) return [];
  return state.transactions
    .filter(entry => entry.type === 'move' && entry.date >= home.startedOn && (entry.fromEnvelopeId === box) !== (entry.toEnvelopeId === box))
    .map(entry => ({ id: entry.id, date: entry.date, amount: entry.toEnvelopeId === box ? Number(entry.amount) : -Number(entry.amount), other: entry.toEnvelopeId === box ? entry.fromEnvelopeId : entry.toEnvelopeId }));
}

/* Moves money from one box to another. Nothing is earned or spent: it says
   what the money is really for now. Returns the entry, or null. */
function moveBetweenBoxes(fromId, toId, amount, date = today()) {
  const value = Math.round(Number(amount || 0));
  const ids = state.settings.envelopes.map(envelope => envelope.id);
  if (!(value > 0) || fromId === toId || !ids.includes(fromId) || !ids.includes(toId)) return null;
  const entry = { id: makeId(), type: 'move', amount: value, date, fromEnvelopeId: fromId, toEnvelopeId: toId, createdAt: new Date().toISOString() };
  state.transactions.push(entry);
  return entry;
}

// Paychecks that close a block of hours: marked on Money in (older ones were
// logged on the Home page itself).
function homePayouts(home = state.home) {
  return [...home.payouts, ...homeIncomeShares(home).filter(item => item.closesBlock).map(item => ({ id: item.id, date: item.date, amount: item.income }))];
}

function homeRate(home = state.home) {
  if (home.rate) return home.rate;
  const last = homePayouts(home).sort((a, b) => a.date.localeCompare(b.date)).pop();
  return last && last.amount ? Math.round(last.amount / home.blockHours) : 0;
}

function homeSentFor(month, home = state.home) {
  return sumAmounts(home.moves.filter(item => item.kind === 'sent' && item.month === month));
}

// Done for the month: the full amount went home, or what went was all there
// was this time ("That's all for this month"), so the next 1st is the target.
function homeMonthClosed(month, home = state.home) {
  return homeSentFor(month, home) >= home.target || home.moves.some(item => item.kind === 'sent' && item.month === month && item.closesMonth);
}

function homeWeekStart(date) {
  const day = new Date(`${date}T12:00:00`).getDay();
  return shiftDate(date, -((day + 6) % 7));
}

function homeSummary(asOf = today()) {
  const home = state.home;
  const target = home.target;
  const thisMonth = monthKey(asOf);
  const since = home.since || homeStartMonth(asOf);
  const dueMonth = thisMonth >= since && !homeMonthClosed(thisMonth) ? thisMonth : shiftMonth(thisMonth, 1);
  const asideTotal = sumAmounts(home.moves.filter(item => item.kind === 'aside')) + sumAmounts(homeIncomeShares());
  const sentTotal = sumAmounts(home.moves.filter(item => item.kind === 'sent'));
  const balance = asideTotal - sentTotal - sumAmounts(homeSpentFromBox()) + sumAmounts(homeMoved());
  const need = Math.max(0, target - homeSentFor(dueMonth));
  const ready = Math.min(Math.max(balance, 0), need);
  const buffer = Math.min(Math.max(balance - need, 0), target);

  const weekStart = homeWeekStart(asOf);
  const weekEnd = shiftDate(weekStart, 6);
  const weekHours = homeHours(home.hours.filter(item => item.date >= weekStart && item.date <= weekEnd).reduce((sum, item) => sum + item.hours, 0));
  const totalHours = home.hours.reduce((sum, item) => sum + item.hours, 0);
  const blockDone = homeHours(Math.max(0, totalHours - home.blockHours * homePayouts().length));
  const rate = homeRate();

  // Every month from the start up to this one, once its 1st has come.
  const months = [];
  for (let month = since; month <= thisMonth && target; month = shiftMonth(month, 1)) {
    const sent = home.moves.filter(item => item.kind === 'sent' && item.month === month);
    const onTimeAmount = sumAmounts(sent.filter(item => item.date <= `${month}-0${HOME_ON_TIME_DAY}`));
    months.push({ month, sent: sumAmounts(sent), onTime: onTimeAmount >= target, partial: sumAmounts(sent) < target && sent.some(item => item.closesMonth) });
  }
  const recent = months.slice(-12);

  return {
    target, since, dueMonth, dueDate: firstOfMonth(dueMonth),
    balance, need, ready, toSetAside: need - ready, buffer,
    covered: target > 0 && need - ready === 0,
    weekHours, weeklyHours: home.weeklyHours, weekHoursLeft: homeHours(Math.max(0, home.weeklyHours - weekHours)),
    blockHours: home.blockHours, blockDone, blockValue: Math.round(Math.min(blockDone, home.blockHours) * rate), rate,
    homeHoursPerWeek: rate ? Math.ceil(target / (rate * WEEKS_PER_MONTH)) : 0,
    months: recent, onTimeCount: recent.filter(item => item.onTime).length
  };
}

function addHomeHours(hours, date = today()) {
  const value = homeHours(hours);
  if (!(value > 0) || value > 24) return null;
  const entry = { id: makeId(), date, hours: value };
  state.home.hours.push(entry);
  return entry;
}

function addHomeMove(kind, amount, date = today()) {
  const value = Math.round(Number(amount || 0));
  if (!(value > 0) || (kind !== 'aside' && kind !== 'sent')) return null;
  const entry = { id: makeId(), date, kind, amount: value, month: kind === 'sent' ? homeSummary(date).dueMonth : monthKey(date) };
  state.home.moves.push(entry);
  return entry;
}

// Sending home is also money leaving the home box, so Money out shows it.
function sendHome(amount, date = today(), closesMonth = false) {
  const move = addHomeMove('sent', amount, date);
  if (!move) return null;
  if (closesMonth && homeSentFor(move.month) < state.home.target) move.closesMonth = true;
  const box = homeEnvelopeId();
  if (box) {
    const expense = { id: makeId(), type: 'expense', amount: move.amount, date, envelopeId: box, note: 'Sent home', homeMoveId: move.id, createdAt: new Date().toISOString() };
    state.transactions.push(expense);
    move.transactionId = expense.id;
  }
  return move;
}

function removeHomeEntry(kind, id) {
  const list = kind === 'hours' ? 'hours' : kind === 'payout' ? 'payouts' : 'moves';
  const before = state.home[list].length;
  const gone = state.home[list].find(item => item.id === id);
  state.home[list] = state.home[list].filter(item => item.id !== id);
  if (gone && gone.transactionId) state.transactions = state.transactions.filter(entry => entry.id !== gone.transactionId);
  return state.home[list].length < before;
}

const homeMonthLabel = key => new Date(`${key}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const homeDueLabel = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function homeActivity(limit = 12) {
  const home = state.home;
  return [
    ...home.hours.map(item => ({ ...item, type: 'hours', text: `${item.hours} h of work` })),
    ...home.payouts.map(item => ({ ...item, type: 'payout', text: `Paid for ${home.blockHours} h: ${money(item.amount)}` })),
    ...homeIncomeShares(home).map(item => ({ ...item, type: 'income', fixed: true, text: `From Money in ${money(item.income)}: ${money(item.amount)} to home${item.closesBlock ? ` · paid ${home.blockHours} h` : ''}` })),
    ...homeSpentFromBox(home).map(item => ({ id: item.id, date: item.date, type: 'spent', fixed: true, fixedWhere: 'Money out', text: `Paid from home money: ${item.note || 'expense'} ${money(item.amount)}` })),
    ...homeMoved(home).map(item => ({ id: item.id, date: item.date, type: 'boxmove', fixed: true, fixedWhere: 'Money', text: item.amount > 0 ? `Moved in from ${envelopeName(item.other)}: ${money(item.amount)}` : `Moved to ${envelopeName(item.other)}: ${money(-item.amount)}` })),
    ...home.moves.map(item => ({ ...item, type: 'move', text: item.kind === 'sent' ? `Sent home: ${money(item.amount)} (for ${homeMonthLabel(item.month)})` : `Set aside for home: ${money(item.amount)}` }))
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

function renderHome() {
  if (!$('#homeStatus')) return;
  const s = homeSummary();
  const entry = $('#homeEntrySummary');
  $('#homeSetup').hidden = Boolean(s.target);
  $('#incomeClosesBlockRow').hidden = !s.target;
  $('#incomeClosesBlockText').textContent = `This pays a block of ${state.home.blockHours} work hours`;
  $('#homeMain').hidden = !s.target;
  if (entry) entry.textContent = !s.target ? 'Set how much goes home each month.'
    : s.covered ? `Ready for ${homeDueLabel(s.dueDate)}: ${money(s.need)}. Send it on the day.`
    : `${money(s.ready)} of ${money(s.need)} ready for ${homeDueLabel(s.dueDate)}`;
  const settings = state.home;
  $('#homeTargetInput').value = settings.target || '';
  $('#homeWeeklyInput').value = settings.weeklyHours || '';
  $('#homeBlockInput').value = settings.blockHours || '';
  $('#homeRateInput').value = settings.rate || '';
  ['#homeHoursDate', '#homeSentDate'].forEach(selector => { $(selector).value ||= today(); });
  if (!s.target) return;

  $('#homeDueTitle').textContent = `For ${homeDueLabel(s.dueDate)}`;
  const percent = s.need ? Math.round((s.ready / s.need) * 100) : 100;
  $('#homeFill').style.width = `${percent}%`;
  $('#homeStatus').textContent = s.covered
    ? `Ready: ${money(s.need)}. On the 1st it goes home, before anyone else.`
    : `${money(s.ready)} of ${money(s.need)} set aside · ${money(s.toSetAside)} to go`;
  $('#homeSentAmount').placeholder = String(s.ready || s.need);
  $('#homeSentAllRow').hidden = s.covered;

  $('#homeWeek').textContent = `${s.weekHours} of ${s.weeklyHours} h`;
  $('#homeWeekDetail').textContent = s.weekHoursLeft
    ? `${s.weekHoursLeft} h to go this week.${s.rate ? ` Each hour is about ${money(s.rate)}.` : ''}`
    : 'This week is covered.';
  $('#homeBlock').textContent = `${Math.min(s.blockDone, s.blockHours)} of ${s.blockHours} h`;
  $('#homeBlockDetail').textContent = s.blockDone >= s.blockHours ? 'This block is done. The payment is due.'
    : s.rate ? `About ${money(s.blockValue)} earned toward the next payment.` : 'Toward the next payment.';
  $('#homeBuffer').textContent = money(s.buffer);
  $('#homeBufferDetail').textContent = s.buffer >= s.target ? 'Next month is covered too.' : `of ${money(s.target)}: next month covered ahead`;
  const counted = s.months.length;
  $('#homeRecord').textContent = counted ? `${s.onTimeCount} of ${counted}` : '—';
  $('#homeRecordDetail').textContent = counted ? `months home got ${money(s.target)} by the ${HOME_ON_TIME_DAY}rd` : `Starts with ${homeMonthLabel(s.since)}.`;
  $('#homeNeedNote').textContent = s.homeHoursPerWeek
    ? `At ${money(s.rate)} an hour, ${money(s.target)} a month takes about ${s.homeHoursPerWeek} h of work a week, before anything for yourself.`
    : 'Add your hourly rate to see how many hours home takes.';

  const box = state.settings.envelopes.find(item => item.id === homeEnvelopeId());
  $('#homeSourceNote').textContent = box
    ? `Every time you add Money in, the ${box.name} share (${box.percent}%) comes here by itself.`
    : 'Add a money box with "home" in its name, and its share of every Money in comes here.';

  $('#homeMonthsWrap').hidden = !s.months.length;
  $('#homeMonths').innerHTML = s.months.map(item => `<li class="${item.onTime ? 'on' : ''}"><span>${homeMonthLabel(item.month)}</span><b>${item.sent ? money(item.sent) : 'not sent yet'}${item.onTime ? ' · on time' : item.partial ? ' · what there was' : ''}</b></li>`).join('');
  $('#homeActivity').innerHTML = homeActivity().map(item => `<li><span><b>${escapeHtml(item.text)}</b><small>${dateLabel(item.date)}${item.fixed ? ` · change it in ${item.fixedWhere || 'Money in'}` : ''}</small></span>${item.fixed ? '' : `<button class="delete-button" type="button" data-home-delete="${item.type}" data-id="${item.id}" aria-label="Remove this entry" title="Remove">×</button>`}</li>`).join('')
    || '<li class="small-note">Nothing logged yet.</li>';
}

function homeDateValue(selector) { return $(selector).value || today(); }

function saveHomeSettings(event) {
  event.preventDefault();
  const target = Math.round(Number($('#homeTargetInput').value || $('#homeSetupTarget').value || 0));
  setHomeSettings({ target, weeklyHours: $('#homeWeeklyInput').value || state.home.weeklyHours, blockHours: $('#homeBlockInput').value || state.home.blockHours, rate: $('#homeRateInput').value || 0 });
  saveState(); renderAll();
  toast(target ? `Home: ${money(target)} every month, first.` : 'Home amount cleared.');
}

function homeSetupSubmit(event) {
  event.preventDefault();
  const target = Math.round(Number($('#homeSetupTarget').value || 0));
  if (!target) return;
  setHomeSettings({ target, rate: $('#homeSetupRate').value || state.home.rate });
  saveState(); renderAll();
  toast(`Home: ${money(target)} every month. It comes before anyone on your list.`);
}

function homeLogHours(event) {
  event.preventDefault();
  const entry = addHomeHours($('#homeHoursInput').value, homeDateValue('#homeHoursDate'));
  if (!entry) { toast('Hours for one day: more than 0, up to 24.'); return; }
  $('#homeHoursInput').value = '';
  saveState(); renderAll();
  const s = homeSummary();
  toast(s.weekHoursLeft ? `${entry.hours} h logged. ${s.weekHoursLeft} h to go this week.` : `${entry.hours} h logged. This week is covered.`);
}

function homeSend(event) {
  event.preventDefault();
  const s = homeSummary();
  const amount = $('#homeSentAmount').value || s.ready || s.need;
  const entry = sendHome(amount, homeDateValue('#homeSentDate'), $('#homeSentAll').checked);
  if (!entry) return;
  event.target.reset();
  saveState(); renderAll();
  const next = homeSummary();
  toast(entry.closesMonth
    ? `${money(entry.amount)} sent home for ${homeMonthLabel(entry.month)}. That one counts. Next: ${money(next.target)} for ${homeDueLabel(next.dueDate)}.`
    : `${money(entry.amount)} sent home for ${homeMonthLabel(entry.month)}. That one counts.`);
}

function handleHomeDelete(event) {
  const button = event.target.closest('[data-home-delete]');
  if (!button || !confirm('Remove this entry?')) return;
  if (removeHomeEntry(button.dataset.homeDelete, button.dataset.id)) { saveState(); renderAll(); }
}

/* ---------- Routine ----------
   The same day, every day: wake, work, meals, prayers, and the moments that
   keep the money true (log hours, write down the money, the week check,
   home on the 1st). The routine lives here; Google Calendar only carries
   the reminders to the phone. Notes on the money moments carry the numbers
   as they were at the last sync. */
let openRoutineId = null;
let changingGoogleClient = false;

function routineAppUrl() {
  return typeof location !== 'undefined' && /^https?:/.test(location.protocol) ? `${location.origin}${location.pathname}` : '';
}

function routineLiveNote(kind, date = today()) {
  const asOf = `As of ${dateLabel(date)}`;
  const home = homeSummary(date);
  const next = paybackSummary().next;
  if (kind === 'hours') return home.target ? `${asOf}: ${home.weekHours} of ${home.weeklyHours} h this week.` : '';
  if (kind === 'week') return [
    home.target ? `${asOf}: ${home.weekHours} of ${home.weeklyHours} h this week, ${Math.min(home.blockDone, home.blockHours)} of ${home.blockHours} h toward the next payment.` : '',
    'Got paid? Add it in Money in and tick "This pays a block of work hours".',
    next ? `Next on Pay back: ${next.name}, ${money(paybackLeftOf(next))} left.` : ''
  ].filter(Boolean).join(' ');
  if (kind === 'money') return `${asOf}: ${money(totalIncome(date))} in and ${money(monthSpentTotal(date))} out this month.`;
  if (kind === 'home') return home.target ? `${asOf}: ${money(home.ready)} of ${money(home.need)} ready for ${homeDueLabel(home.dueDate)}.` : '';
  if (kind === 'send') return home.target ? `${money(home.target)} goes home on the 1st, before anyone else.` : '';
  return '';
}

function routineDesiredEvents(date = today()) {
  const routine = state.routine;
  const appUrl = routineAppUrl();
  const items = routine.nudges.on ? routine.items.filter(item => item.live !== 'money') : routine.items;
  return [
    ...items.map(item => routineEvent(item, { fromDate: date, appUrl, liveNote: routineLiveNote(item.live, date) })),
    ...prayerEvents(routine, date),
    ...nudgeEvents(routine, date, PRAYER_DAYS_AHEAD, appUrl)
  ];
}

// Where the day is now: the next thing on the plan, and the one after.
function routineNow(date = today(), clock = clockInZone(new Date())) {
  const rows = dayPlan(state.routine, date);
  const wake = state.routine.items.find(item => item.id === 'wake');
  const dayStart = wake ? routineMinutes(wake.start) - 180 : 0;
  const order = value => (routineMinutes(value) - dayStart + 1440) % 1440;
  const nextIndex = rows.findIndex(row => order(row.start) >= order(clock));
  return { rows, nextIndex, next: rows[nextIndex] || null, after: rows[nextIndex + 1] || null, clock };
}

function routineFormHtml(item, isNew) {
  const id = isNew ? 'new' : item.id;
  const dayChecks = ROUTINE_DAYS.map(day => `<label class="day-chip"><input type="checkbox" name="day" value="${day.n}" ${item.days.includes(day.n) ? 'checked' : ''}><span>${day.short}</span></label>`).join('');
  const pages = [['', 'Nothing'], ['day', 'Today'], ['month', 'Money'], ['home', 'Home first'], ['payback', 'Pay back'], ['time', 'Time'], ['body', 'Waiting']];
  return `<form class="routine-form form-stack" data-routine-form="${id}">
    <label>What<input name="title" maxlength="80" required value="${escapeHtml(item.title)}" placeholder="Gym, call home, read..."></label>
    <div class="form-row"><label>Starts<input name="start" type="time" required value="${item.start}"></label><label>Ends <span class="optional">you can skip this</span><input name="end" type="time" value="${item.end}"></label></div>
    <div><p class="chip-label">Which days</p><div class="day-chips">${dayChecks}</div></div>
    <label>Or once a month, on day <span class="optional">1–28, leave empty for the days above</span><input name="monthDay" type="number" inputmode="numeric" min="0" max="28" step="1" value="${item.monthDay || ''}"></label>
    <label class="check-row"><input type="checkbox" name="earns" ${item.earns ? 'checked' : ''}><span>This brings in money<small>Work that pays. It shows first on the Overview.</small></span></label>
    <label>Open in the app<select name="page">${pages.map(([value, label]) => `<option value="${value}" ${item.page === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    <label>Note <span class="optional">shows in the reminder</span><input name="note" maxlength="300" value="${escapeHtml(item.note)}"></label>
    <div class="routine-form-actions"><button class="secondary-button" type="submit">${isNew ? 'Add to the routine' : 'Save'}</button>${isNew ? '' : `<button class="delete-text" type="button" data-routine-delete="${item.id}">Remove</button>`}</div>
  </form>`;
}

function renderRoutineEntry() {
  const entry = $('#routineEntrySummary');
  if (!entry) return;
  const now = routineNow();
  entry.innerHTML = now.next
    ? `Next: <b>${escapeHtml(now.next.title)}</b> at ${now.next.start}${now.after ? ` · then ${escapeHtml(now.after.title)} ${now.after.start}` : ''}`
    : 'The day is done. Tomorrow starts at the same time.';
}

function renderRoutine() {
  if ($('#nudgeToggle')) $('#nudgeToggle').checked = Boolean(state.routine.nudges.on);
  renderRoutineEntry();
  if (!$('#routineToday')) return;
  const routine = state.routine;
  const now = routineNow();
  $('#routineToday').innerHTML = now.rows.map((row, index) => `<li class="${index < now.nextIndex || now.nextIndex < 0 ? 'past' : ''} ${index === now.nextIndex ? 'next' : ''} ${row.kind}">
      <span class="routine-time">${row.start}${row.end ? `–${row.end}` : ''}</span><b>${escapeHtml(row.title)}</b>${row.page ? `<button class="text-button" type="button" data-open-tab="${row.page}">Open</button>` : ''}
    </li>`).join('') || '<li>Nothing planned today.</li>';

  const wakeItem = routine.items.find(item => item.id === 'wake');
  const fromWake = clock => (routineMinutes(clock) - (wakeItem ? routineMinutes(wakeItem.start) - 180 : 0) + 1440) % 1440;
  $('#routineItems').innerHTML = [...routine.items].sort((a, b) => (Boolean(a.monthDay) - Boolean(b.monthDay)) || (a.monthDay - b.monthDay) || (fromWake(a.start) - fromWake(b.start))).map(item => `<div class="routine-item ${openRoutineId === item.id ? 'open' : ''}">
      <div class="routine-item-head"><span class="routine-time">${item.start}${item.end ? `–${item.end}` : ''}</span><span class="routine-item-main"><b>${escapeHtml(item.title)}</b><small>${routineDaysLabel(item)}</small></span><button class="payback-more" type="button" data-routine-open="${item.id}">${openRoutineId === item.id ? 'Close' : 'Edit'}</button></div>
      ${openRoutineId === item.id ? routineFormHtml(item, false) : ''}
    </div>`).join('');
  $('#routineAddWrap').innerHTML = routineFormHtml({ id: 'new', title: '', start: '', end: '', days: [...EVERY_DAY], monthDay: 0, page: '', note: '' }, true);

  const times = prayerTimes(today(), routine.prayers.lat, routine.prayers.lng);
  $('#prayerToggles').innerHTML = PRAYERS.map(p => `<label class="check-row"><input type="checkbox" data-prayer-toggle="${p.id}" ${routine.prayers.on[p.id] ? 'checked' : ''}><span>${p.name}<small>Today at ${clockInZone(times[p.id])}</small></span></label>`).join('');
  $('#prayerPlaceNote').textContent = `${routine.prayers.city}, Ministry of Habous method. Calculated on this phone; your mosque may differ by a minute or two.`;
  $('#prayerCity').value = routine.prayers.city;
  $('#prayerLat').value = routine.prayers.lat;
  $('#prayerLng').value = routine.prayers.lng;

  const google = routine.google;
  const clientId = googleClientId(routine);
  $('#googleClientForm').hidden = Boolean(clientId) && !changingGoogleClient;
  $('#googleCancelClient').hidden = !changingGoogleClient;
  $('#googleChangeClient').hidden = !google.clientId || GOOGLE_CLIENT_ID !== '' || changingGoogleClient;
  $('#googleSyncButton').hidden = !clientId;
  $('#googleForget').hidden = !google.calendarId;
  $('#googleClientInput').value = google.clientId;
  const daysLeft = google.prayersUntil ? Math.round((Date.parse(google.prayersUntil) - Date.parse(today())) / 86400000) : -1;
  $('#googleStatus').textContent = !clientId ? 'Google sign-in is not set up yet. Paste the client ID below once.'
    : !google.calendarId ? 'Not sent yet. One tap creates an "Up Again" calendar in your Google account with every reminder.'
    : `Last sent ${dateLabel(google.lastSync.slice(0, 10))}. ${daysLeft >= 0 ? `Prayer times are in the calendar until ${dateLabel(google.prayersUntil)}.` : 'Prayer times have run out. Send again.'}`;
  if (google.lastError && !$('#googleProgress').textContent) setRoutineProgress(`Last problem: ${google.lastError}`, true);
  $('#googleSyncButton').textContent = google.calendarId ? 'Send changes to Google Calendar' : 'Connect and send to Google Calendar';
  const nudge = $('#routineSyncNudge');
  if (nudge) nudge.hidden = !(google.calendarId && daysLeft >= 0 && daysLeft < 7);
  if (clientId) loadGoogleScript().catch(() => {});
}

function readRoutineForm(form) {
  const days = [...form.querySelectorAll('input[name="day"]:checked')].map(input => Number(input.value));
  return {
    title: form.elements.title.value.trim(),
    start: form.elements.start.value,
    end: form.elements.end.value || '',
    days,
    monthDay: Math.min(28, Math.max(0, Math.round(Number(form.elements.monthDay.value) || 0))),
    page: form.elements.page.value,
    note: form.elements.note.value.trim(),
    earns: Boolean(form.elements.earns && form.elements.earns.checked)
  };
}

function saveRoutineItem(id, fields) {
  if (!fields.title || !/^\d{2}:\d{2}$/.test(fields.start) || (!fields.monthDay && !fields.days.length)) return null;
  let item = state.routine.items.find(entry => entry.id === id);
  if (item) Object.assign(item, fields);
  else { item = { id: makeId(), live: '', ...fields }; state.routine.items.push(item); }
  item.days = [...new Set(item.days)].sort();
  if (item.id === 'wake') state.settings.wakeTarget = item.start;
  return item;
}

function removeRoutineItem(id) {
  const before = state.routine.items.length;
  state.routine.items = state.routine.items.filter(item => item.id !== id);
  return state.routine.items.length < before;
}

function handleRoutineSubmit(event) {
  const form = event.target.closest('[data-routine-form]');
  if (!form) return;
  event.preventDefault();
  const id = form.dataset.routineForm;
  const item = saveRoutineItem(id, readRoutineForm(form));
  if (!item) { toast('It needs a name, a start time, and at least one day.'); return; }
  openRoutineId = null;
  saveState(); renderRoutine();
  toast(`${item.title}, ${routineDaysLabel(item)} at ${item.start}. Send it to Google Calendar to get the reminder.`);
}

function handleRoutineClick(event) {
  const opener = event.target.closest('[data-routine-open]');
  if (opener) { openRoutineId = openRoutineId === opener.dataset.routineOpen ? null : opener.dataset.routineOpen; renderRoutine(); return; }
  const remove = event.target.closest('[data-routine-delete]');
  if (remove) {
    const item = state.routine.items.find(entry => entry.id === remove.dataset.routineDelete);
    if (!item || !confirm(`Remove "${item.title}" from your routine?`)) return;
    removeRoutineItem(item.id); openRoutineId = null; saveState(); renderRoutine();
    toast('Removed. Its reminder goes at the next send.');
  }
}

function setRoutineProgress(text, isError = false) {
  const line = $('#googleProgress');
  line.textContent = text;
  line.classList.toggle('error', isError);
}

async function sendRoutineToGoogle() {
  const routine = state.routine;
  const clientId = googleClientId(routine);
  if (!clientId) { toast('Paste the Google client ID first.'); return; }
  const button = $('#googleSyncButton');
  button.disabled = true;
  setRoutineProgress('Opening Google…');
  try {
    const token = await getGoogleToken(clientId, !routine.google.calendarId);
    setRoutineProgress('Checking what is already in Google…');
    const date = today();
    const result = await syncGoogleCalendar({
      fetchFn: (...args) => fetch(...args), token, desired: routineDesiredEvents(date), store: routine.google, todayDate: date,
      onProgress: (done, total) => { setRoutineProgress(`Sending ${done} of ${total}… keep this screen open.`); if (done % 10 === 0) saveState(); },
      onSave: () => saveState()
    });
    routine.google.lastSync = new Date().toISOString();
    routine.google.prayersUntil = addDays(date, PRAYER_DAYS_AHEAD - 1);
    routine.google.lastError = '';
    saveState();
    setRoutineProgress('');
    renderRoutine();
    const changed = result.created + result.updated + result.removed;
    const cleaned = [
      result.duplicates ? `${result.duplicates} ${result.duplicates === 1 ? 'copy' : 'copies'} removed` : '',
      result.extraCalendars > 0 ? `${result.extraCalendars} extra Up Again ${result.extraCalendars === 1 ? 'calendar' : 'calendars'} removed` : ''
    ].filter(Boolean).join(', ');
    toast(`${changed ? `Google Calendar is up to date (${changed} ${changed === 1 ? 'change' : 'changes'})` : 'Google Calendar was already up to date'}${cleaned ? `. ${cleaned}` : ''}.`);
    if (result.extraCalendars < 0) setRoutineProgress('If you still see more than one "Up Again" calendar in Google Calendar, delete the extras there: Settings, the calendar, Remove calendar. The app keeps only one.');
  } catch (error) {
    if (error.status === 401) googleToken = null;
    const sent = Object.keys(routine.google.events).length;
    routine.google.lastError = `${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}: ${error.message}${error.status ? ` (${error.status}${error.reason ? `, ${error.reason}` : ''})` : ''}`;
    saveState(); // keep whatever was sent, so the next tap carries on from there
    renderRoutine();
    setRoutineProgress(`Stopped: ${error.message}${sent ? ` ${sent} reminders are already in Google; the next tap carries on from there.` : ''}`, true);
    toast('Sending stopped. The reason is shown on the page.');
  } finally {
    button.disabled = false;
  }
}

function savePrayerPlace(event) {
  event.preventDefault();
  const lat = Number($('#prayerLat').value), lng = Number($('#prayerLng').value);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 66 || Math.abs(lng) > 180) { toast('Check the latitude and longitude.'); return; }
  Object.assign(state.routine.prayers, { city: $('#prayerCity').value.trim() || 'My city', lat, lng });
  saveState(); renderRoutine(); toast('Prayer times moved. Send to Google Calendar to update the reminders.');
}

// A different client is a different app to Google: start clean with it.
function setGoogleClientId(value) {
  const google = state.routine.google;
  if (google.clientId === value) return false;
  forgetGoogleToken();
  Object.assign(google, { clientId: value, calendarId: '', events: {}, lastSync: '', prayersUntil: '' });
  return true;
}

function saveGoogleClient(event) {
  event.preventDefault();
  const value = $('#googleClientInput').value.trim();
  if (!/\.apps\.googleusercontent\.com$/.test(value)) { toast('That does not look like a Google client ID. It ends in .apps.googleusercontent.com'); return; }
  setGoogleClientId(value);
  changingGoogleClient = false;
  saveState(); renderRoutine(); toast('Saved. Now tap Connect.');
}

function forgetGoogle() {
  if (!confirm('Stop sending to Google Calendar from this phone? The "Up Again" calendar stays in Google; delete it there if you do not want it.')) return;
  forgetGoogleToken();
  Object.assign(state.routine.google, { calendarId: '', events: {}, lastSync: '', prayersUntil: '' });
  saveState(); renderRoutine(); toast('Disconnected.');
}

function daysInMonth(key) {
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// A bill due on the 31st falls on the last day of shorter months.
function billDueIn(bill, key) {
  const day = Number(String(bill.dueDate).slice(8, 10)) || 1;
  return `${key}-${String(Math.min(day, daysInMonth(key))).padStart(2, '0')}`;
}

function billPaidAmount(billId, month) {
  return sumAmounts(state.transactions.filter(entry => entry.type === 'expense' && entry.billId === billId && (month === 'once' || entry.billMonth === month)));
}

/* A monthly bill appears for this month; for last month while still unpaid,
   to catch a late payment without piling up months nobody tracked; and for
   next month once it is within a week — rent due on the 1st has to show up
   on the 28th, which is exactly when money tends to arrive. */
function billInstances(asOf = today()) {
  const current = monthKey(asOf);
  const months = [shiftMonth(current, -1), current, shiftMonth(current, 1)];
  const out = [];
  state.bills.forEach(bill => {
    const slots = bill.monthly
      ? months
        .filter(key => key >= monthKey(bill.dueDate))
        .map(key => ({ month: key, due: billDueIn(bill, key) }))
        .filter(slot => slot.month <= current || daysUntil(slot.due, asOf) <= BILL_SOON_DAYS)
      : [{ month: 'once', due: bill.dueDate }];
    slots.forEach(slot => {
      const paid = billPaidAmount(bill.id, slot.month);
      out.push({ key: `${bill.id}|${slot.month}`, bill, month: slot.month, due: slot.due, amount: Number(bill.amount), paid, remaining: Math.max(0, Number(bill.amount) - paid) });
    });
  });
  return out;
}

function unpaidBills(asOf = today()) {
  return billInstances(asOf).filter(item => item.remaining > 0).sort((a, b) => a.due.localeCompare(b.due));
}

function daysUntil(date, from = today()) {
  return Math.round((new Date(`${date}T12:00:00`) - new Date(`${from}T12:00:00`)) / DAY_MS);
}

function dueLabel(date, from = today()) {
  const days = daysUntil(date, from);
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  if (days <= BILL_SOON_DAYS) return `due in ${days} days`;
  return `due ${dateLabel(date)}`;
}

const isUrgentBill = (item, from = today()) => daysUntil(item.due, from) <= BILL_SOON_DAYS;

/* The suggestion when money arrives: what is late or due this week, things
   needed to live first (home, food, water, electricity before other debts),
   part-paying the last one if the money runs out. */
function keepForLiving() { return Math.max(0, Number(state.settings.keepForLiving || 0)); }

/* What to pay when money arrives: what earns money, then what you need to
   live, then everything else — but money set aside for the days ahead is
   held back before any of that "everything else" is suggested. Without it
   the app happily hands a whole payment to a debt and leaves nothing for
   fuel and food, which is how it gave the wrong answer once already. */
function suggestedPicks(amount, asOf = today()) {
  const picks = {};
  let left = Math.max(0, Math.round(Number(amount) || 0));
  const reserve = keepForLiving();
  unpaidBills(asOf)
    .filter(item => isUrgentBill(item, asOf))
    .sort((a, b) => (billRank(a.bill) - billRank(b.bill)) || a.due.localeCompare(b.due))
    .forEach(item => {
      if (left <= 0) return;
      const spendable = billRank(item.bill) <= BILL_ORDER.live ? left : Math.max(0, left - reserve);
      if (spendable <= 0) return;
      const pay = Math.min(item.remaining, spendable);
      picks[item.key] = { on: true, amount: pay };
      left -= pay;
    });
  return picks;
}

function resetPayPicks() { payPicks = {}; payPicksTouched = false; }

function currentPayPlan(amount) {
  const unpaid = unpaidBills();
  if (!payPicksTouched) payPicks = suggestedPicks(amount);
  const valid = new Set(unpaid.map(item => item.key));
  Object.keys(payPicks).forEach(key => { if (!valid.has(key)) delete payPicks[key]; });
  const chosen = unpaid
    .filter(item => payPicks[item.key] && payPicks[item.key].on)
    .map(item => ({ item, pay: Math.max(0, Math.min(item.remaining, Math.round(Number(payPicks[item.key].amount) || 0))) }))
    .filter(entry => entry.pay > 0);
  return { unpaid, chosen, paying: chosen.reduce((sum, entry) => sum + entry.pay, 0) };
}

function paymentsFromIncome(incomeId) {
  return state.transactions.filter(entry => entry.type === 'expense' && entry.fromIncomeId === incomeId);
}

// Bills money lands in (and leaves from) its own box; only the rest is split.
function combineAllocations(payments, remainder) {
  const allocations = splitIncome(Math.max(0, remainder));
  payments.forEach(payment => { allocations[payment.envelopeId] = (allocations[payment.envelopeId] || 0) + Number(payment.amount); });
  return allocations;
}

function debtPaidTotal() {
  return state.transactions.filter(entry => entry.type === 'expense' && entry.envelopeId === 'debt').reduce((sum, entry) => sum + Number(entry.amount), 0);
}

function timeTotals(dateFilter) {
  const totals = { stolen: 0, focus: 0 };
  state.timeEntries.filter(dateFilter).forEach(entry => { totals[entry.type] += Number(entry.minutes); });
  return totals;
}

function todayTimeTotals() { return timeTotals(entry => entry.date === today()); }
function weekDates() {
  const result = [];
  const current = new Date(`${today()}T12:00:00`);
  for (let i = 6; i >= 0; i--) { const date = new Date(current.getTime() - i * DAY_MS); result.push(date.toISOString().slice(0, 10)); }
  return result;
}
function weekTimeTotals() { const dates = new Set(weekDates()); return timeTotals(entry => dates.has(entry.date)); }

function renderHeader() {
  // #todayLabel and #scorecardDate follow the day cursor and are set by renderDay.
  $('#incomeDate').value ||= today();
  $('#expenseDate').value ||= today();
  $('#timeDate').value ||= today();
}

function resolvedTheme() {
  return themePreference === 'system' ? (prefersDark?.matches ? 'dark' : 'light') : themePreference;
}

function applyTheme() {
  const active = resolvedTheme();
  document.documentElement.dataset.theme = active;
  const button = $('#themeButton');
  button.textContent = active === 'dark' ? '☀' : '☾';
  const title = themePreference === 'system' ? 'Following device theme' : (active === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  button.title = title;
  button.setAttribute('aria-label', title);
  const select = $('#themeSelect');
  if (select) select.value = themePreference;
}

function setThemePreference(preference) {
  themePreference = preference;
  localStorage.setItem('kamal-theme', preference);
  applyTheme();
}

function renderEnvelopes(dateKey = today()) {
  const metrics = envelopeMetrics(dateKey);
  $('#moneyEnvelopes').innerHTML = state.settings.envelopes.map(envelope => {
    const metric = metrics[envelope.id];
    const target = Number(envelope.target || 0);
    const progress = target ? Math.min(100, Math.max(0, metric.balance / target * 100)) : 0;
    let caption = target ? `Goal: ${money(target)}` : `${money(metric.funded)} put in this month`;
    if (metric.carried) caption += ` · ${money(metric.carried)} from before`;
    if (metric.moved) caption += ` · ${money(Math.abs(metric.moved))} moved ${metric.moved > 0 ? 'in' : 'out'}`;
    if (envelope.id === 'debt') caption = `${money(debtPaidTotal())} paid back, of ${money(state.settings.debtTotal)} owed`;
    return `<article class="envelope-card" style="--card-color:${envelope.color}">
      <div class="card-top"><span>${escapeHtml(envelope.name)}</span><span class="card-icon">${envelopeIcons[envelope.id] || '•'}</span></div>
      <strong>${money(metric.balance)}</strong><span class="card-caption">${caption}</span>
      <div class="progress-track"><div class="progress-fill" style="background:${envelope.color};width:${progress}%"></div></div>
      <span class="card-caption">${money(metric.spent)} spent from this box</span>
    </article>`;
  }).join('');
  const total = Object.values(metrics).reduce((sum, metric) => sum + metric.balance, 0);
  $('#boxesTotal').innerHTML = `<span>All your boxes together</span><strong>${money(total)}</strong><small>This should be the money you really have, in your hand and in your account. If it is not, something was not written down.</small>`;
  ['#moveFrom', '#moveTo'].forEach((selector, index) => {
    const select = $(selector);
    const chosen = select.value;
    select.innerHTML = state.settings.envelopes.map(envelope => `<option value="${envelope.id}">${escapeHtml(envelope.name)} (${money(metrics[envelope.id].balance)})</option>`).join('');
    const fallback = state.settings.envelopes[index] || state.settings.envelopes[0];
    select.value = state.settings.envelopes.some(envelope => envelope.id === chosen) ? chosen : fallback ? fallback.id : '';
  });
  $('#expenseEnvelope').innerHTML = state.settings.envelopes.map(envelope => `<option value="${envelope.id}">${escapeHtml(envelope.name)}</option>`).join('');
}

function renderDay() {
  const time = timeTotals(entry => entry.date === selectedDate);
  const ridden = state.cravings.filter(entry => entry.date === selectedDate && entry.outcome === 'rode').length;
  const focusTarget = state.settings.dailyFocusTarget || 0;
  const isToday = selectedDate === today();

  $('#dayTitle').textContent = dayTitleFor(selectedDate);
  $('#todayLabel').textContent = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#scorecardDate').textContent = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  $('#dayCursorLabel').textContent = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  $('#dayNext').disabled = isToday;
  $('#dayToday').hidden = isToday;

  $('#focusToday').textContent = `${time.focus} min`;
  $('#focusDetail').textContent = focusTarget ? `Your goal is ${focusTarget} min a day` : (time.focus ? 'Good. That time was yours.' : 'Keep one good block of time.');
  $('#stolenToday').textContent = `${time.stolen} min`;
  $('#stolenDetail').textContent = time.stolen ? 'Now choose what to do next.' : 'Just notice it. No blame.';
  $('#urgesToday').textContent = ridden;
  $('#urgesDetail').textContent = ridden
    ? `You wanted ${substancePhrase()} and waited instead.`
    : `When you want ${substancePhrase()}, wait instead of fighting it.`;

  renderHabits();
  renderFocusGoal();
  renderSleep();

  // The folds show their numbers in the summary, so nothing has to be opened
  // to know how the day went.
  $('#numbersSummary').textContent = `${time.focus} min focus · ${time.stolen} min lost${ridden ? ` · waited ${ridden}` : ''}`;
  const habits = state.settings.habits;
  const weekTicked = weekDates().reduce((sum, date) => sum + habits.filter(habit => state.days[date]?.habits?.[habit.id]).length, 0);
  $('#weekSummary').textContent = habits.length ? `${weekTicked} of ${weekDates().length * habits.length} ticked` : '';
  const dayData = getDayData(selectedDate);
  $('#notesSummary').textContent = (dayData.priority || dayData.reflection) ? 'written' : 'nothing yet';

  // Explain how something works only until it has been used once.
  const everTicked = Object.values(state.days).some(day => Object.values(day.habits || {}).some(Boolean));
  $('#habitsHowTo').hidden = everTicked;
  $('#weekHowTo').hidden = everTicked;

  const banner = $('#insightBanner');
  if (ridden) banner.textContent = `You waited ${ridden} ${ridden === 1 ? 'time' : 'times'} today. That is harder than a quiet day, and it counts more.`;
  else if (time.stolen > time.focus && time.stolen >= 30) banner.textContent = `Today you lost ${time.stolen - time.focus} more minutes than you used well. One 25-minute block is enough to turn it around.`;
  else if (!state.transactions.length && !state.timeEntries.length) banner.textContent = 'Start with one honest entry. Days are for small things, and one is enough to begin.';
  else banner.textContent = 'You are building proof, slowly. Small things that last beat quick wins.';
  banner.classList.add('show');
}

function monthSpentTotal(dateKey = today()) {
  return entriesForMonth(state.transactions, dateKey).filter(entry => entry.type === 'expense').reduce((sum, entry) => sum + Number(entry.amount), 0);
}

function renderMonth() {
  const anchor = firstOfMonth(selectedMonth);
  const income = totalIncome(anchor);
  const spent = monthSpentTotal(anchor);
  const debtPaid = debtPaidTotal();
  const kept = recoveredTotal(state.cravings.filter(entry => monthKey(entry.date) === selectedMonth));
  const bigMove = getMonthData(selectedMonth);
  const isThisMonth = selectedMonth === monthKey();

  $('#monthCursorLabel').textContent = new Date(`${anchor}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  $('#monthNext').disabled = isThisMonth;
  $('#monthThis').hidden = isThisMonth;
  $('#monthLabel').textContent = new Date(`${anchor}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  $('#monthIncome').textContent = money(income);
  const paidFirst = sumAmounts(entriesForMonth(state.transactions, anchor).filter(entry => entry.type === 'expense' && entry.fromIncomeId));
  const rule = state.settings.envelopes.map(item => item.percent).join(' / ');
  $('#monthIncomeDetail').textContent = !income ? 'Add the money you really get.'
    : paidFirst ? `${money(paidFirst)} went to bills first. The rest was split ${rule}.`
    : `Split ${rule} into your boxes.`;
  $('#monthSpent').textContent = money(spent);
  $('#monthSpentDetail').textContent = income ? `${money(Math.max(0, income - spent))} of this month's money is left.` : 'From all your money boxes.';
  $('#debtPaid').textContent = money(debtPaid);
  $('#debtDetail').textContent = `${money(Math.max(0, state.settings.debtTotal - debtPaid))} still to pay, of ${money(state.settings.debtTotal)}`;
  $('#monthKept').textContent = money(kept);
  $('#monthKeptDetail').textContent = kept ? 'You kept this by waiting.' : 'From the times you waited.';

  $('#bigMoveInput').value = bigMove.bigMove || '';
  $('#bigMoveDone').checked = Boolean(bigMove.done);
  renderBills();
  renderEnvelopes(anchor);
}

function envelopeName(id) {
  return state.settings.envelopes.find(envelope => envelope.id === id)?.name || 'Money box removed';
}

function renderBills() {
  const unpaid = unpaidBills();
  const total = unpaid.reduce((sum, item) => sum + item.remaining, 0);
  const urgent = unpaid.filter(item => isUrgentBill(item)).length;

  $('#billsSummary').innerHTML = !state.bills.length
    ? 'Nothing added yet.'
    : unpaid.length
      ? `<b>${money(total)}</b> still to pay across ${unpaid.length} ${unpaid.length === 1 ? 'thing' : 'things'}${urgent ? ` — <b>${urgent}</b> late or due this week` : ''}.`
      : 'Everything is paid for now.';

  $('#billsList').innerHTML = unpaid.map(item => `<div class="bill-row ${daysUntil(item.due) < 0 ? 'late' : ''}">
    <span class="bill-main"><b>${escapeHtml(item.bill.name)}</b><small>${escapeHtml(envelopeName(item.bill.envelopeId))} · ${dueLabel(item.due)}${item.paid ? ` · ${money(item.paid)} paid` : ''}</small></span>
    <span class="bill-amount">${money(item.remaining)}</span>
    <span class="bill-actions"><button class="text-button bill-edit" type="button" data-bill-edit="${item.bill.id}" aria-label="Change ${escapeHtml(item.bill.name)}">Edit</button><button class="secondary-button bill-paid" type="button" data-bill-paid="${item.key}" title="I already paid this with money I had">Paid</button></span>
  </div>`).join('');

  $('#billsAllCount').textContent = state.bills.length;
  $('#billsAll').innerHTML = state.bills.map(bill => `<div class="bill-row compact">
    <span class="bill-main"><b>${escapeHtml(bill.name)}</b><small>${money(bill.amount)} · ${bill.monthly ? `every month, day ${Number(String(bill.dueDate).slice(8, 10))}` : `once, ${dateLabel(bill.dueDate)}`} · ${escapeHtml(envelopeName(bill.envelopeId))}${billPriorityLabel[bill.priority] ? ` · ${billPriorityLabel[bill.priority]}` : ''}</small></span>
    <span class="bill-actions"><button class="text-button bill-edit" type="button" data-bill-edit="${bill.id}" aria-label="Change ${escapeHtml(bill.name)}">Edit</button><button class="delete-button" type="button" data-bill-delete="${bill.id}" title="Remove this bill" aria-label="Remove ${escapeHtml(bill.name)}">×</button></span>
  </div>`).join('') || '<p class="small-note">No bills yet.</p>';

  const select = $('#billEnvelope');
  const chosen = select.value;
  select.innerHTML = state.settings.envelopes.map(envelope => `<option value="${envelope.id}">${escapeHtml(envelope.name)}</option>`).join('');
  if (state.settings.envelopes.some(envelope => envelope.id === chosen)) select.value = chosen;
  $('#billDue').value ||= today();
  if (!state.bills.length) $('#billAddDetails').open = true;
}

/* Fix a typo or a wrong amount, date, box or level. Payments already made
   for the bill stay linked to it, so what is left to pay follows the new
   amount. Returns the bill, or null when something is missing. */
function updateBill(id, { name, amount, dueDate, envelopeId, monthly, priority }) {
  const bill = state.bills.find(item => item.id === id);
  if (!bill) return null;
  const cleanName = String(name ?? bill.name).trim();
  const total = Math.round(Number(amount ?? bill.amount));
  const due = dueDate ?? bill.dueDate;
  if (!cleanName || !(total >= 1) || !/^\d{4}-\d{2}-\d{2}$/.test(String(due))) return null;
  Object.assign(bill, {
    name: cleanName, amount: total, dueDate: due,
    envelopeId: envelopeId ?? bill.envelopeId,
    monthly: monthly === undefined ? bill.monthly : Boolean(monthly),
    priority: priority ?? bill.priority
  });
  return bill;
}

function startBillEdit(id) {
  const bill = state.bills.find(item => item.id === id);
  if (!bill) return;
  editingBillId = id;
  $('#billName').value = bill.name;
  $('#billAmount').value = bill.amount;
  $('#billDue').value = bill.dueDate;
  $('#billEnvelope').value = bill.envelopeId;
  $('#billMonthly').checked = Boolean(bill.monthly);
  $('#billPriority').value = bill.priority || 'live';
  $('#billAddSummary').textContent = `Change: ${bill.name}`;
  $('#billSubmit').textContent = 'Save changes';
  $('#cancelBillEdit').hidden = false;
  $('#billAddDetails').open = true;
  $('#billName').focus();
  $('#billAddDetails').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function cancelBillEdit() {
  editingBillId = null;
  $('#billForm').reset();
  $('#billDue').value = today();
  $('#billAddSummary').textContent = '+ Add a bill or urgent payment';
  $('#billSubmit').textContent = 'Add it';
  $('#cancelBillEdit').hidden = true;
}

function addBill(event) {
  event.preventDefault();
  const name = $('#billName').value.trim();
  const amount = Math.round(Number($('#billAmount').value));
  const dueDate = $('#billDue').value;
  if (!name || !amount || amount < 1 || !dueDate) return;
  if (editingBillId) {
    const bill = updateBill(editingBillId, { name, amount, dueDate, envelopeId: $('#billEnvelope').value, monthly: $('#billMonthly').checked, priority: $('#billPriority').value });
    cancelBillEdit();
    $('#billAddDetails').open = false;
    resetPayPicks();
    saveState();
    renderAll();
    toast(bill ? `${bill.name} changed.` : 'That bill is gone, nothing changed.');
    return;
  }
  state.bills.push({
    id: makeId(), name, amount, dueDate, envelopeId: $('#billEnvelope').value,
    monthly: $('#billMonthly').checked, priority: $('#billPriority').value,
    createdAt: new Date().toISOString()
  });
  saveState();
  $('#billForm').reset();
  $('#billDue').value = today();
  resetPayPicks();
  renderAll();
  toast(`${name} added. When money comes in, it can be paid first.`);
}

function submitBoxMove(event) {
  event.preventDefault();
  const from = $('#moveFrom').value;
  const to = $('#moveTo').value;
  if (from === to) { toast('Choose two different boxes.'); return; }
  const entry = moveBetweenBoxes(from, to, $('#moveAmount').value);
  if (!entry) { toast('Type how much to move.'); return; }
  $('#moveAmount').value = '';
  saveState(); renderAll();
  toast(`${money(entry.amount)} moved from ${envelopeName(from)} to ${envelopeName(to)}. Your total did not change.`);
}

function deleteBill(id) {
  if (editingBillId === id) cancelBillEdit();
  const bill = state.bills.find(item => item.id === id);
  state.bills = state.bills.filter(item => item.id !== id);
  resetPayPicks();
  saveState();
  renderAll();
  toast(bill ? `${bill.name} removed. Payments you already made stay in your history.` : 'Removed.');
}

// For a bill paid with money already in a box, not with money just arriving.
function markBillPaid(key) {
  const item = unpaidBills().find(entry => entry.key === key);
  if (!item) return;
  state.transactions.push({
    id: makeId(), type: 'expense', amount: item.remaining, date: today(), envelopeId: item.bill.envelopeId,
    note: item.bill.name, billId: item.bill.id, billMonth: item.month, createdAt: new Date().toISOString()
  });
  resetPayPicks();
  saveState();
  renderAll();
  toast(`${item.bill.name} marked as paid — ${money(item.remaining)} from ${envelopeName(item.bill.envelopeId)}.`);
}

function inYear(date, year) { return String(date).slice(0, 4) === String(year); }

function yearTotals(year) {
  const focusMinutes = state.timeEntries.filter(entry => entry.type === 'focus' && inYear(entry.date, year)).reduce((sum, entry) => sum + Number(entry.minutes), 0);
  const ridden = state.cravings.filter(entry => entry.outcome === 'rode' && inYear(entry.date, year)).length;
  const kept = recoveredTotal(state.cravings.filter(entry => inYear(entry.date, year)));
  const debt = state.transactions.filter(entry => entry.type === 'expense' && entry.envelopeId === 'debt' && inYear(entry.date, year)).reduce((sum, entry) => sum + Number(entry.amount), 0);
  return { focusMinutes, ridden, kept, debt };
}

function renderYear() {
  const year = yearKey();
  const data = getYearData(year);
  const totals = yearTotals(year);

  $('#yearLabel').textContent = year;
  $('#yearTheme').value = data.theme || '';
  $('#yearNote').value = data.note || '';

  $('#yearStats').innerHTML = `
    <article class="metric-card"><span>Focus time</span><strong>${Math.round(totals.focusMinutes / 60)} h</strong><small>${totals.focusMinutes} minutes used well this year</small></article>
    <article class="metric-card"><span>Times you waited</span><strong>${totals.ridden}</strong><small>Each one was a time you did not give in.</small></article>
    <article class="metric-card"><span>Money saved</span><strong>${money(totals.kept)}</strong><small>Money you kept by waiting.</small></article>
    <article class="metric-card"><span>Debt paid</span><strong>${money(totals.debt)}</strong><small>Paid back this year.</small></article>`;

  const months = Array.from({ length: 12 }, (unused, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
  const arc = months.map(key => ({
    key,
    label: new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short' }),
    focus: state.timeEntries.filter(entry => entry.type === 'focus' && monthKey(entry.date) === key).reduce((sum, entry) => sum + Number(entry.minutes), 0),
    ridden: state.cravings.filter(entry => entry.outcome === 'rode' && monthKey(entry.date) === key).length
  }));
  const max = Math.max(60, ...arc.map(item => item.focus));
  $('#yearArc').innerHTML = arc.map(item => {
    const height = item.focus / max * 100;
    const current = item.key === monthKey();
    return `<div class="arc-cell ${current ? 'current' : ''}" title="${item.label}: ${Math.round(item.focus / 60)} h of focus, waited ${item.ridden} times">
      <div class="arc-track"><div class="arc-fill" style="height:${height}%"></div></div>
      <b>${item.label.slice(0, 1)}</b><span>${item.focus ? `${Math.round(item.focus / 60)}h` : '·'}</span>
    </div>`;
  }).join('');

  const best = arc.slice().sort((a, b) => b.focus - a.focus)[0];
  $('#yearSuggestion').textContent = best && best.focus
    ? `Your best month so far is ${best.label}, with ${Math.round(best.focus / 60)} hours of focus. Small months are just information, not blame.`
    : 'The bars show hours of focus time. Small months are just information, not blame.';
}

function incomeAmountValue() { return Math.round(Number($('#incomeAmount').value || 0)); }

function renderIncomePreview() {
  const amount = incomeAmountValue();
  renderPayFirstList(amount);
  renderPaySummary(amount);
}

function renderSplitPieces(amount) {
  const splits = splitIncome(amount);
  return state.settings.envelopes.map(envelope => `<div class="split-piece" style="background:${envelope.color}18;color:${envelope.color}">${escapeHtml(envelope.name)}<b>${money(splits[envelope.id])}</b></div>`).join('');
}

function renderPayFirstList(amount) {
  const section = $('#payFirst');
  const list = $('#payFirstList');
  if (editingIncomeId) { section.hidden = true; return; }
  section.hidden = false;
  const { unpaid } = currentPayPlan(amount);

  if (!unpaid.length) {
    list.innerHTML = state.bills.length
      ? '<p class="small-note">Nothing is waiting to be paid right now, so all of this money goes into your boxes.</p>'
      : '<p class="small-note">Do urgent bills always take this money first? Add them under <b>Still to pay</b> above. Then they are paid first here, and only what is left is split into your boxes.</p>';
    return;
  }

  list.innerHTML = unpaid.map(item => {
    const pick = payPicks[item.key];
    const value = pick ? pick.amount : item.remaining;
    const envelope = state.settings.envelopes.find(entry => entry.id === item.bill.envelopeId);
    return `<div class="pay-row ${daysUntil(item.due) < 0 ? 'late' : ''}" data-pay-key="${item.key}">
      <label class="check-row"><input type="checkbox" data-pay-pick ${pick && pick.on ? 'checked' : ''}><span><b>${escapeHtml(item.bill.name)}</b><small>${escapeHtml(envelope?.name || 'Money box removed')} · ${dueLabel(item.due)}${billPriorityLabel[item.bill.priority] ? ` · ${billPriorityLabel[item.bill.priority]}` : ''}${item.paid ? ` · ${money(item.paid)} already paid` : ''}</small></span></label>
      <input type="number" data-pay-amount min="1" max="${item.remaining}" step="1" value="${Number(value) || ''}" aria-label="How much to pay for ${escapeHtml(item.bill.name)}">
    </div>`;
  }).join('');
}

// Reads the whole list back from the form, so nothing depends on which box changed.
function syncPayPicksFromForm() {
  payPicksTouched = true;
  payPicks = {};
  $$('#payFirstList [data-pay-key]').forEach(row => {
    payPicks[row.dataset.payKey] = {
      on: row.querySelector('[data-pay-pick]').checked,
      amount: row.querySelector('[data-pay-amount]').value
    };
  });
  renderPaySummary(incomeAmountValue());
}

function renderPaySummary(amount) {
  const preview = $('#splitPreview');
  const summary = $('#paySummary');
  const submit = $('#incomeForm button[type="submit"]');
  summary.classList.remove('over');

  if (editingIncomeId) {
    const linked = paymentsFromIncome(editingIncomeId);
    const linkedTotal = sumAmounts(linked);
    summary.hidden = !linked.length;
    summary.innerHTML = linked.length ? `<b>${money(linkedTotal)}</b> of this money already paid ${linked.length} ${linked.length === 1 ? 'bill' : 'bills'}. Those stay as they are. Only the rest is split again.` : '';
    preview.innerHTML = !amount ? '<span>Type an amount to see how it splits.</span>'
      : amount - linkedTotal > 0 ? renderSplitPieces(amount - linkedTotal)
      : '<span>Nothing is left to split after the bills this money paid.</span>';
    return;
  }

  const { unpaid, chosen, paying } = currentPayPlan(amount);
  const left = amount - paying;
  submit.textContent = paying ? 'Pay these first, split the rest' : 'Split into money boxes';

  if (!unpaid.length) {
    summary.hidden = true;
  } else if (!amount) {
    summary.hidden = false;
    summary.innerHTML = 'Type how much you got, and the app will suggest what to pay first.';
  } else if (left < 0) {
    summary.hidden = false;
    summary.classList.add('over');
    summary.innerHTML = `You chose to pay <b>${money(paying)}</b> but got <b>${money(amount)}</b>. Lower something by <b>${money(-left)}</b>.`;
  } else {
    const coveredKeys = new Set(chosen.filter(entry => entry.pay >= entry.item.remaining).map(entry => entry.item.key));
    const waiting = unpaid.filter(item => isUrgentBill(item) && !coveredKeys.has(item.key)).length;
    summary.hidden = false;
    const reserve = keepForLiving();
    summary.innerHTML = `You got <b>${money(amount)}</b> · pay first <b>${money(paying)}</b> · <b>${money(left)}</b> left for your boxes.`
      + (reserve && left > 0 ? `<span class="reserve-note">Of that, <b>${money(Math.min(reserve, left))}</b> is your money for food and fuel in the days ahead. The app did not offer it to a debt.</span>` : '')
      + (waiting ? `<span class="still-waiting">${waiting} urgent ${waiting === 1 ? 'thing is' : 'things are'} still waiting after this. If you cannot pay someone this time, tell them before the date — people usually agree to wait when they hear it early.</span>` : '');
  }

  if (!amount) preview.innerHTML = '<span>Type an amount to see how it splits.</span>';
  else if (left < 0) preview.innerHTML = '<span>Nothing to split until the amounts above fit.</span>';
  else if (left === 0) preview.innerHTML = '<span>All of this money goes to bills. Nothing is left to split this time — that is fine.</span>';
  else preview.innerHTML = renderSplitPieces(left);
}

function renderTransactions() {
  const entries = (currentTransactionFilter === 'month' ? entriesForMonth(state.transactions, firstOfMonth(selectedMonth)) : state.transactions).slice().sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`));
  $('#clearMonthFilter').textContent = currentTransactionFilter === 'month' ? 'Show all' : 'This month';
  $('#moneyLogSummary').textContent = entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : 'nothing yet';
  $('#transactionRows').innerHTML = entries.length ? entries.map(entry => {
    if (entry.type === 'move') {
      return `<tr><td>${dateLabel(entry.date)}</td><td><strong>Moved between boxes</strong><br><small>Nothing earned or spent</small></td><td>${escapeHtml(envelopeName(entry.fromEnvelopeId))} → ${escapeHtml(envelopeName(entry.toEnvelopeId))}</td><td class="number">${money(entry.amount)}</td><td class="row-actions"><button class="text-button row-delete" data-delete-transaction="${entry.id}" aria-label="Undo this move">Undo</button></td></tr>`;
    }
    const isIncome = entry.type === 'income';
    const envelope = state.settings.envelopes.find(item => item.id === entry.envelopeId);
    const description = isIncome ? `<strong>${escapeHtml(entry.source)}</strong><br><small>${escapeHtml(entry.note || 'Money in')}</small>` : `<strong>${escapeHtml(entry.note)}</strong><br><small>${escapeHtml(envelope?.name || 'Money box removed')}</small>`;
    const paidFirst = isIncome ? sumAmounts(paymentsFromIncome(entry.id)) : 0;
    const allocation = isIncome
      ? (paidFirst ? `Paid bills first ${money(paidFirst)} · split ${money(entry.amount - paidFirst)}` : Object.entries(entry.allocations || {}).map(([id, amount]) => `${state.settings.envelopes.find(item => item.id === id)?.percent || 0}% ${money(amount)}`).join(' · '))
      : `${escapeHtml(envelope?.name || '')}${entry.billId ? ' · bill' : ''}`;
    return `<tr><td>${dateLabel(entry.date)}</td><td>${description}</td><td>${allocation}</td><td class="number ${isIncome ? 'positive' : 'negative'}">${isIncome ? '+' : '−'}${money(entry.amount)}</td><td class="row-actions"><button class="text-button row-edit" data-edit-transaction="${entry.id}" aria-label="Change this">Edit</button><button class="text-button row-delete" data-delete-transaction="${entry.id}" aria-label="Delete this">Delete</button></td></tr>`;
  }).join('') : '<tr><td colspan="5" class="empty-row">No money added yet.</td></tr>';
}

function categoriesFor(type) { return timeCategories[type].map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join(''); }
function updateTimeCategoryOptions() {
  $('#timerCategory').innerHTML = categoriesFor($('#timerType').value);
  $('#timeCategory').innerHTML = categoriesFor($('#timeType').value);
  updateTimerTaskVisibility();
}

function renderTime() {
  const daily = todayTimeTotals();
  const weekly = weekTimeTotals();
  $('#stolenTodayTime').textContent = `${daily.stolen} min`;
  $('#focusedTodayTime').textContent = `${daily.focus} min`;
  $('#stolenWeek').textContent = `${weekly.stolen} min this week`;
  $('#focusWeek').textContent = `${weekly.focus} min this week`;
  const seven = new Set(weekDates());
  const stolenEntries = state.timeEntries.filter(entry => entry.type === 'stolen' && seven.has(entry.date));
  const categories = stolenEntries.reduce((map, entry) => ({ ...map, [entry.category]: (map[entry.category] || 0) + Number(entry.minutes) }), {});
  const top = Object.entries(categories).sort((a, b) => b[1] - a[1])[0];
  $('#biggestThief').textContent = top ? top[0] : '—';
  $('#biggestThiefDetail').textContent = top ? `${top[1]} minutes this week` : 'Add a few days to see the pattern.';
  renderWeeklyBars();
  $('#timeSuggestion').textContent = top ? `Most of your lost time goes to ${top[0].toLowerCase()}. Make the next focus block easier to start than that.` : 'Start with one entry. Being honest matters more than being perfect.';
  renderTimeRows();
  renderFocusGoal();
  renderTimer();
}

function renderWeeklyBars() {
  const dates = weekDates();
  const totals = dates.map(date => ({ date, ...timeTotals(entry => entry.date === date) }));
  const max = Math.max(60, ...totals.map(item => item.stolen + item.focus));
  $('#weeklyBars').innerHTML = totals.map(item => {
    const focusHeight = item.focus / max * 100;
    const stolenHeight = item.stolen / max * 100;
    const label = new Date(`${item.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1);
    return `<div class="day-bar"><div class="bar-stack" title="${dateLabel(item.date)}: ${item.focus} min focus / ${item.stolen} min drifted"><div class="bar-focus" style="height:${focusHeight}%"></div><div class="bar-stolen" style="height:${stolenHeight}%"></div></div><b>${label}</b><span>${item.focus + item.stolen}m</span></div>`;
  }).join('');
}

function renderTimeRows() {
  $('#timeLogSummary').textContent = state.timeEntries.length ? `${state.timeEntries.length} ${state.timeEntries.length === 1 ? 'entry' : 'entries'}` : 'nothing yet';
  const entries = state.timeEntries.slice().sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`)).slice(0, 25);
  $('#timeRows').innerHTML = entries.length ? entries.map(entry => `<tr><td>${dateLabel(entry.date)}</td><td><strong class="${entry.type === 'focus' ? 'positive' : 'drifted'}">${timeTypeLabel[entry.type] || 'Saved'}</strong></td><td>${escapeHtml(entry.category)}</td><td>${escapeHtml(entry.note || '—')}${entry.task ? ` <span class="task-tag">${escapeHtml(entry.task)}</span>` : ''}</td><td class="number">${entry.minutes} min</td><td class="row-actions"><button class="icon-action" data-edit-time="${entry.id}" title="Change this" aria-label="Change this">✎</button><button class="delete-button" data-delete-time="${entry.id}" title="Delete this" aria-label="Delete this">×</button></td></tr>`).join('') : '<tr><td colspan="6" class="empty-row">No time added yet. Use the timer, or add your best guess.</td></tr>';
}

function updateTimerTaskOptions() {
  const select = $('#timerTask');
  if (!select) return;
  const current = select.value;
  const tasks = (getDayData(today()).tasks || []).filter(task => !task.done);
  select.innerHTML = `<option value="">Anything</option>` + tasks.map(task => `<option value="${task.id}">${escapeHtml(task.text)}</option>`).join('');
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

function updateTimerTaskVisibility() {
  const wrap = $('#timerTaskWrap');
  if (wrap) wrap.hidden = $('#timerType').value !== 'focus';
}

function renderTimer() {
  const active = state.activeTimer;
  $$('#focusPresets .chip-button').forEach(button => { button.disabled = Boolean(active); });
  $('#stopTimerButton').disabled = !active;
  const display = $('#timerDisplay');
  const title = $('#timerTitle');
  if (!active) {
    title.textContent = 'Start focus time';
    display.textContent = '00:00:00';
    display.classList.remove('countdown', 'break');
    return;
  }
  const elapsed = (Date.now() - new Date(active.startedAt).getTime()) / 1000;
  if (active.mode === 'stopwatch') {
    title.textContent = active.type === 'focus' ? 'Focus time running' : 'Time running';
    display.classList.remove('countdown', 'break');
    display.textContent = formatClock(elapsed);
  } else {
    const remaining = active.targetMinutes * 60 - elapsed;
    title.textContent = active.mode === 'break' ? 'Resting — step away' : 'Counting down';
    display.classList.toggle('break', active.mode === 'break');
    display.classList.toggle('countdown', active.mode !== 'break');
    display.textContent = formatClock(remaining);
  }
}

function renderSleep() {
  const sleep = getDayData(selectedDate).sleep || {};
  $('#sleepToBed').value = sleep.toBed || '';
  $('#sleepWokeAt').value = sleep.wokeAt || '';

  const minutes = sleepMinutes(sleep);
  const target = state.settings.wakeTarget;
  $('#sleepReadout').textContent = minutes
    ? `${formatSleep(minutes)} asleep${target ? ` · you want to wake at ${target}` : ''}`
    : 'Add last night and the app can show you what it changes.';

  const stats = sleepStats();
  $('#sleepSummary').textContent = stats.nights
    ? `${formatSleep(stats.averageMinutes)} · wakes around ${stats.averageWake}`
    : 'nothing yet';
  $('#sleepStats').innerHTML = stats.nights ? `
    <article class="metric-card"><span>A night, on average</span><strong>${formatSleep(stats.averageMinutes)}</strong><small>over ${stats.nights} ${stats.nights === 1 ? 'night' : 'nights'}</small></article>
    <article class="metric-card"><span>You wake around</span><strong>${stats.averageWake}</strong><small>${target ? `you want ${target}` : 'set a wake time in Settings'}</small></article>
    <article class="metric-card"><span>Give or take</span><strong>${stats.wakeSpread} min</strong><small>how much your waking moves</small></article>` : '';

  renderFindingsInto('#sleepFindings', 'sleep',
    'Once there are a few nights here, this will show what your sleep changes — how much you focus the next day, and how the wanting goes.');
}

function renderBody() {
  const surf = state.activeSurf;
  const stats = cravingStats();

  const want = substancePhrase();
  const mins = surfMinutes();
  $('#wantQuestion').textContent = `Do you want ${want} right now?`;
  $('#waitExplain').textContent = `A strong want lasts a few minutes, then it gets weaker on its own. This screen stays with you for ${mins} minutes so you do not have to fight it alone.`;
  $('#startSurfButton').textContent = `Wait ${mins} minutes until it passes`;
  $('#dayRescueButton').textContent = `I want ${want}`;
  $('#rescueButton').title = `I want ${want} — help me wait`;
  $('#rescueButton').setAttribute('aria-label', `I want ${want} — help me wait`);

  // Level 2: the answer they most often give comes first and comes pre-picked,
  // so the common case costs no decisions at the worst possible moment.
  const usualSubstance = Insights.mostLikely(state.cravings.map(entry => entry.substanceId));
  const usualTrigger = Insights.mostLikely(state.cravings.map(entry => entry.trigger));
  $('#cravingSubstance').innerHTML = state.settings.substances.map(item => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('');
  if (usualSubstance && state.settings.substances.some(item => item.id === usualSubstance)) $('#cravingSubstance').value = usualSubstance;
  if (!surf) {
    const ordered = Insights.rankedOptions(cravingTriggers, state.cravings.map(entry => entry.trigger));
    $('#cravingTrigger').innerHTML = ordered.map(item => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('');
    if (usualTrigger) $('#cravingTrigger').value = usualTrigger;
  }

  const debriefing = Boolean(pendingDebriefId);
  $('#bodyIdle').hidden = Boolean(surf) || debriefing;
  $('#bodySurf').hidden = !surf || debriefing;
  $('#bodyDebrief').hidden = !debriefing;
  if (debriefing) {
    const entry = state.cravings.find(item => item.id === pendingDebriefId);
    $('#debriefHeadline').textContent = debriefHeadline(entry?.outcome);
    // Rebuild the choices only for a new debrief, so taps are not wiped by a re-render.
    const chips = $('#helpChips');
    if (chips.dataset.for !== pendingDebriefId) {
      chips.dataset.for = pendingDebriefId;
      chips.innerHTML = helpOptions.map(option => `<button type="button" class="chip-button chip-toggle" data-help="${escapeHtml(option)}" aria-pressed="false">${escapeHtml(option)}</button>`).join('');
    }
  }

  const picked = substanceById($('#cravingSubstance').value);
  $('#surfPickSummary').textContent = `${picked ? picked.name.toLowerCase() : want} · ${String($('#cravingTrigger').value || '').toLowerCase()}`;

  // Level 1: hand back what they already told you, at the moment it is useful.
  const own = cravingInsights();
  $('#lastPlan').hidden = !own.lastPlan;
  if (own.lastPlan) $('#lastPlanText').textContent = own.lastPlan;

  const knowsWhatFor = own.tagTotal >= Insights.thresholds.MIN && own.tags.length;
  $('#helpReminder').hidden = !knowsWhatFor;
  if (knowsWhatFor) {
    const topTag = own.tags[0][0].toLowerCase();
    $('#helpReminder').innerHTML = `<b>This usually helps you ${escapeHtml(topTag)}.</b> Is there another way to ${escapeHtml(topTag)} right now?`;
  }

  if (surf) {
    const elapsed = (Date.now() - new Date(surf.startedAt).getTime()) / 1000;
    const remaining = Math.max(0, surf.targetSeconds - elapsed);
    const fraction = Math.min(1, elapsed / surf.targetSeconds);
    const passed = remaining <= 0;
    $('#surfDisplay').textContent = formatClock(remaining);
    $('#surfTitle').textContent = passed ? 'The time is up' : 'Waiting — it will pass';
    $('#surfContext').textContent = `${substanceById(surf.substanceId)?.name || 'Craving'} · ${surf.trigger}`;
    $('#surfScript').textContent = passed
      ? 'The time is up. Whatever happened, say it plainly. This list is for you, not against you.'
      : surfScript[Math.min(surfScript.length - 1, Math.floor(fraction * surfScript.length))];
    const x = 10 + fraction * 280;
    const y = 70 - 56 * Math.exp(-((x - 150) ** 2) / (2 * 45 ** 2));
    $('#surfDot').setAttribute('cx', x.toFixed(1));
    $('#surfDot').setAttribute('cy', y.toFixed(1));
    $('#surfCrest').textContent = fraction > 0.55 ? 'The hardest part is over.' : 'Getting stronger. It will not stay this way.';
  }

  $('#cravingStats').innerHTML = `
    <article class="metric-card"><span>Times you waited</span><strong>${stats.rodeAll}</strong><small>${stats.weekCount ? `${stats.rodeCount} of ${stats.weekCount} this week` : 'Add the next one, whatever happens.'}</small></article>
    <article class="metric-card"><span>Money saved</span><strong>${money(stats.recoveredAll)}</strong><small>${money(stats.recoveredMonth)} this month</small></article>
    <article class="metric-card"><span>Most common reason</span><strong>${stats.topTrigger ? escapeHtml(stats.topTrigger) : '—'}</strong><small>${stats.topTrigger ? `${stats.topTriggerCount} times this week` : 'Add a few and the pattern will show.'}</small></article>`;

  $('#cravingLogSummary').textContent = state.cravings.length ? `${state.cravings.length} ${state.cravings.length === 1 ? 'time' : 'times'}` : 'nothing yet';
  const entries = state.cravings.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 25);
  const outcomeLabel = { rode: 'Waited', less: 'Used less', used: 'Used' };
  $('#cravingRows').innerHTML = entries.length ? entries.map(entry => `<tr>
    <td>${dateLabel(entry.date)}</td>
    <td>${escapeHtml(entry.substance)}</td>
    <td>${escapeHtml(entry.trigger)}</td>
    <td><span class="outcome-chip ${entry.outcome}">${outcomeLabel[entry.outcome] || 'Saved'}</span></td>
    <td class="number">${Math.round((entry.secondsSurfed || 0) / 60)} min</td>
    <td class="row-actions"><button class="delete-button" data-delete-craving="${entry.id}" title="Delete this" aria-label="Delete this">×</button></td>
  </tr>`).join('') : '<tr><td colspan="6" class="empty-row">Nothing here yet. The first honest note is the start.</td></tr>';

  const notes = state.cravings
    .filter(entry => entry.debrief && (entry.debrief.before || entry.debrief.gave || entry.debrief.next))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 6);
  $('#fieldNotes').innerHTML = notes.length ? notes.map(entry => {
    const rows = [
      entry.debrief.before && `<p><b>Just before:</b> ${escapeHtml(entry.debrief.before)}</p>`,
      entry.debrief.gave && `<p><b>It gave me:</b> ${escapeHtml(entry.debrief.gave)}</p>`,
      entry.debrief.next && `<p><b>Next move:</b> ${escapeHtml(entry.debrief.next)}</p>`
    ].filter(Boolean).join('');
    return `<article class="field-note"><span class="field-note-date">${dateLabel(entry.date)}</span><div>${rows}</div></article>`;
  }).join('') : '<p class="small-note">Notes you write after a hard moment show up here. After a while they show you what it really helps with.</p>';

  renderHelpPanel();
  renderFindings();
}

function renderHelpPanel() {
  const insights = cravingInsights();
  const headline = $('#helpHeadline');
  const breakdown = $('#helpBreakdown');

  const need = Insights.thresholds.MIN;
  if (insights.tagTotal < need) {
    headline.textContent = 'Not enough yet to be sure.';
    breakdown.innerHTML = `<p class="small-note">Next time you use, tap what it helped with. This needs ${need} answers before it says anything — you have ${insights.tagTotal}. Then it will show what it is really for, which is the thing you can start meeting another way.</p>`
      + (insights.tags.length ? insights.tags.map(([tag, count]) => `<div class="bar-row muted"><span class="bar-label">${escapeHtml(tag)}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.round(count / insights.tags[0][1] * 100)}%"></span></span><span class="bar-count">${count}</span></div>`).join('') : '');
    return;
  }

  const [topTag, topCount] = insights.tags[0];
  headline.textContent = `Most of all, it helps you ${topTag.toLowerCase()}.`;
  const max = insights.tags[0][1];
  breakdown.innerHTML = insights.tags.map(([tag, count]) => `<div class="bar-row">
    <span class="bar-label">${escapeHtml(tag)}</span>
    <span class="bar-track"><span class="bar-fill" style="width:${Math.round(count / max * 100)}%"></span></span>
    <span class="bar-count">${count}</span>
  </div>`).join('')
    + `<p class="small-note">You reached for it ${topCount} ${topCount === 1 ? 'time' : 'times'} to ${topTag.toLowerCase()}. If you can find another way to ${topTag.toLowerCase()}, the want gets weaker on its own.</p>`;
}

/* Renders findings from the engine. A claim only appears once it has enough
   observations behind it, and it always carries the count. */
function renderFindingsInto(selector, area, emptyText) {
  const box = $(selector);
  if (!box) return;
  const all = Insights.forArea(state, area);
  const ready = all.filter(item => item.ready);

  if (ready.length) {
    box.innerHTML = ready.map(item => `<p class="finding" data-finding="${item.id}">
      <button class="finding-dismiss" type="button" data-dismiss-finding="${item.id}" title="This is not right" aria-label="This is not right">×</button>
      ${item.text}
      <span class="finding-count">based on ${item.count} ${item.count === 1 ? 'time' : 'times'}</span>
    </p>`).join('');
    return;
  }

  const closest = all.slice().sort((a, b) => (b.need - b.count) - (a.need - a.count)).pop();
  box.innerHTML = closest
    ? `<p class="small-note">${emptyText} The first one needs ${closest.need - closest.count} more — you have ${closest.count} of ${closest.need}.</p>`
    : `<p class="small-note">${emptyText}</p>`;
}

function renderFindings() {
  renderFindingsInto('#cravingFindings', 'urges',
    'Patterns show up here once there is enough to be sure: what sets it off, what time of day, how long you really need to wait, and whether a strong want lasts longer than a mild one.');
  renderFindingsInto('#timeFindings', 'time',
    'Patterns about your time show up here: where it goes, which day your focus lands best, and what you actually spend it on.');
}

function dismissFinding(id) {
  state.dismissedInsights = state.dismissedInsights || [];
  if (state.dismissedInsights.indexOf(id) === -1) state.dismissedInsights.push(id);
  saveState();
  renderFindings();
  toast('Hidden. Thanks — that helps me keep the rest honest.');
}

function renderHabits() {
  const day = getDayData(selectedDate);
  const habits = state.settings.habits;
  $('#habitList').innerHTML = habits.length ? habits.map(habit => `<label class="habit-item ${day.habits[habit.id] ? 'done' : ''}"><input type="checkbox" data-habit="${habit.id}" ${day.habits[habit.id] ? 'checked' : ''}><span class="habit-text"><strong>${escapeHtml(habit.title)}</strong><small>${escapeHtml(habit.detail)}</small></span><span>${day.habits[habit.id] ? '✓' : ''}</span></label>`).join('') : '<p class="small-note">Nothing here yet. Add a few in Settings.</p>';
  $('#priorityInput').value = day.priority || '';
  $('#dailyReflection').value = day.reflection || '';
  renderTasks();
  renderStreaks();
}

function taskListHTML(tasks) {
  if (!tasks.length) return '<p class="small-note">Nothing here yet. Add up to three things for today.</p>';
  return tasks.map(task => `<div class="task-item ${task.done ? 'done' : ''}">
    <label><input type="checkbox" data-task-toggle="${task.id}" ${task.done ? 'checked' : ''}><span>${escapeHtml(task.text)}</span></label>
    ${task.rolled ? '<span class="rolled-tag" title="Moved here from an earlier day">from before</span>' : ''}
    <button type="button" class="delete-button" data-task-delete="${task.id}" title="Remove this" aria-label="Remove this">×</button>
  </div>`).join('');
}

function renderTasks() {
  const tasks = getDayData(selectedDate).tasks || [];
  const html = taskListHTML(tasks);
  const done = tasks.filter(task => task.done).length;
  $$('[data-task-list]').forEach(container => { container.innerHTML = html; });
  $$('[data-task-count]').forEach(node => { node.textContent = tasks.length ? `${done}/${tasks.length} done` : ''; });
  const full = tasks.length >= MAX_TASKS;
  $$('[data-task-input]').forEach(input => { input.disabled = full; input.placeholder = full ? 'Three tasks is the limit for today' : 'Add a task that matters (max 3)'; });
}

function focusRingHTML(current, target) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const pct = target > 0 ? Math.min(100, current / target * 100) : 0;
  const offset = circumference * (1 - pct / 100);
  const reached = target > 0 && current >= target;
  return `<div class="focus-ring ${reached ? 'reached' : ''}">
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle class="ring-bg" cx="40" cy="40" r="${radius}"></circle>
      <circle class="ring-fg" cx="40" cy="40" r="${radius}" style="stroke-dasharray:${circumference.toFixed(1)};stroke-dashoffset:${offset.toFixed(1)}"></circle>
    </svg>
    <div class="ring-label"><strong>${current}</strong><span>/ ${target || '—'} min</span></div>
  </div>`;
}

function renderFocusGoal() {
  const focusMinutes = timeTotals(entry => entry.date === selectedDate).focus;
  const target = state.settings.dailyFocusTarget || 0;
  const onTasks = focusOnTasksFor(selectedDate);
  const ring = focusRingHTML(focusMinutes, target);
  const pct = target > 0 ? Math.round(Math.min(100, focusMinutes / target * 100)) : 0;
  const when = selectedDate === today() ? 'today' : 'that day';
  let caption;
  if (!target) caption = 'Set a daily focus goal in Settings.';
  else if (focusMinutes >= target) caption = `Goal done — ${focusMinutes} min of focus ${when}.`;
  else caption = `${pct}% of your ${target} min goal ${when}.`;
  if (onTasks > 0) caption += ` ${onTasks} min went to your list.`;
  $$('[data-focus-ring]').forEach(node => { node.innerHTML = ring; });
  $$('[data-focus-caption]').forEach(node => { node.textContent = caption; });
}

function lastDates(count) {
  const result = [];
  const current = new Date(`${today()}T12:00:00`);
  for (let i = 0; i < count; i++) result.push(new Date(current.getTime() - i * DAY_MS).toISOString().slice(0, 10));
  return result;
}

/* Rolling completion instead of a consecutive streak. A streak that resets to zero
   turns one missed day into a reason to quit; a rate treats it as one data point. */
function completionFor(habitId) {
  const week = lastDates(7).filter(date => state.days[date]?.habits?.[habitId]).length;
  const month = lastDates(30).filter(date => state.days[date]?.habits?.[habitId]).length;
  return { week, month, monthPct: Math.round(month / 30 * 100) };
}

function renderStreaks() {
  const habits = state.settings.habits;
  $('#streakCards').innerHTML = habits.map(habit => {
    const rate = completionFor(habit.id);
    return `<article class="streak-card" title="${escapeHtml(habit.title)}"><strong>${rate.week}<em>/7</em></strong><span>days this week · ${escapeHtml(habit.title)}</span><small>${rate.monthPct}% of the last 30 days</small></article>`;
  }).join('');
  $('#weekChecks').innerHTML = weekDates().map(date => {
    const checked = habits.filter(habit => state.days[date]?.habits?.[habit.id]).length;
    const label = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1);
    const classes = [
      'week-day',
      habits.length && checked === habits.length ? 'complete' : '',
      date === today() ? 'today' : '',
      date === selectedDate ? 'selected' : ''
    ].filter(Boolean).join(' ');
    return `<button type="button" class="${classes}" data-goto-day="${date}" aria-pressed="${date === selectedDate}" title="Open ${dayTitleFor(date)}"><b>${label}</b><span>${checked}/${habits.length}</span></button>`;
  }).join('');
}

function renderSettings() {
  $('#envelopeSettings').innerHTML = state.settings.envelopes.map(envelope => `<div class="settings-row envelope-settings-row">
    <label><span class="row-swatch" style="background:${envelope.color}"></span>Name<input data-name="${envelope.id}" maxlength="40" value="${escapeHtml(envelope.name)}"></label>
    <label>%<input data-percent="${envelope.id}" type="number" min="0" max="100" step="1" value="${envelope.percent}"></label>
    <label>Goal<input data-target="${envelope.id}" type="number" min="0" step="1" value="${envelope.target}"></label>
    <button class="delete-button" type="button" data-remove-envelope="${envelope.id}" title="Remove this money box" aria-label="Remove ${escapeHtml(envelope.name)}">×</button>
  </div>`).join('');
  $('#habitSettings').innerHTML = state.settings.habits.map(habit => `<div class="settings-row habit-settings-row">
    <label>What is it?<input data-habit-title="${habit.id}" maxlength="60" value="${escapeHtml(habit.title)}"></label>
    <label>A few more words <span class="optional">you can skip this</span><input data-habit-detail="${habit.id}" maxlength="120" value="${escapeHtml(habit.detail || '')}"></label>
    <button class="delete-button" type="button" data-remove-habit="${habit.id}" title="Remove this" aria-label="Remove ${escapeHtml(habit.title)}">×</button>
  </div>`).join('') || '<p class="small-note">Nothing here yet. Add one below.</p>';
  $('#substanceSettings').innerHTML = state.settings.substances.map(substance => `<div class="settings-row habit-settings-row">
    <label>What is it?<input data-substance-name="${substance.id}" maxlength="40" value="${escapeHtml(substance.name)}"></label>
    <label>Price each time (MAD)<input data-substance-cost="${substance.id}" type="number" min="0" step="1" value="${Number(substance.costPerUse || 0)}"></label>
    <button class="delete-button" type="button" data-remove-substance="${substance.id}" title="Remove" aria-label="Remove ${escapeHtml(substance.name)}">×</button>
  </div>`).join('') || '<p class="small-note">Nothing tracked yet. Add one below.</p>';
  $('#debtTotalInput').value = state.settings.debtTotal;
  $('#focusTargetInput').value = state.settings.dailyFocusTarget;
  $('#keepForLivingInput').value = state.settings.keepForLiving;
  $('#wakeTargetInput').value = state.settings.wakeTarget;
  $('#storageNote').textContent = state.updatedAt ? `Saved on this phone: ${new Date(state.updatedAt).toLocaleString()}` : 'No backup file saved yet.';
  applyTheme();
}


/* ---------- Overview: what to do next, then where you stand ----------
   The first page. It leads with actions, not problems: one thing to do now
   and up to two after it. Below that, the same facts the other pages hold,
   each card opening the page where you act. Nothing is entered here. */

/* What brings money in, first. Payments are facts further down the page;
   the top of it is the work that solves them. Reads the routine items marked
   "this brings in money" and the hours logged on Home. */
function overviewEarning(asOf = today(), clock = clockInZone(new Date())) {
  const now = routineMinutes(clock);
  const blocksOn = date => dayPlan(state.routine, date).filter(row => row.earns).sort((x, y) => routineMinutes(x.start) - routineMinutes(y.start));
  const hoursOf = row => (row.end && routineMinutes(row.end) > routineMinutes(row.start) ? (routineMinutes(row.end) - routineMinutes(row.start)) / 60 : 0);
  const todayBlocks = blocksOn(asOf);
  const current = todayBlocks.find(row => routineMinutes(row.start) <= now && row.end && now < routineMinutes(row.end)) || null;
  const upcoming = todayBlocks.filter(row => routineMinutes(row.start) > now);

  let status = 'none', block = null, date = asOf;
  if (current) { status = 'now'; block = current; }
  else if (upcoming.length) { status = 'next'; block = upcoming[0]; }
  else {
    for (let ahead = 1; ahead <= 7 && !block; ahead++) {
      const day = shiftDate(asOf, ahead);
      const first = blocksOn(day)[0];
      if (first) { status = 'later'; block = first; date = day; }
    }
  }

  const home = state.home.target ? homeSummary(asOf) : null;
  const rate = home ? home.rate : 0;
  const loggedToday = homeHours(state.home.hours.filter(item => item.date === asOf).reduce((sum, item) => sum + item.hours, 0));
  const plannedToday = homeHours(todayBlocks.reduce((sum, row) => sum + hoursOf(row), 0));
  const blockHours = home ? home.blockHours : 0;
  const blockDone = home ? Math.min(home.blockDone, blockHours) : 0;
  return {
    status, block, date,
    laterToday: upcoming.filter(row => row !== block),
    hadWorkToday: todayBlocks.length > 0,
    loggedToday, plannedToday, rate,
    plannedValue: Math.round(plannedToday * rate),
    blockHours, blockDone, hoursToPay: homeHours(Math.max(0, blockHours - blockDone)),
    payValue: Math.round(blockHours * rate),
    weekHours: home ? home.weekHours : 0, weeklyHours: home ? home.weeklyHours : 0
  };
}

function overviewData(asOf = today()) {
  const metrics = envelopeMetrics(asOf);
  const boxes = state.settings.envelopes.map(envelope => ({ id: envelope.id, name: envelope.name, color: envelope.color, balance: metrics[envelope.id].balance }));
  const home = state.home.target ? homeSummary(asOf) : null;
  const unpaid = unpaidBills(asOf);
  return {
    earning: overviewEarning(asOf),
    boxes,
    total: boxes.reduce((sum, box) => sum + box.balance, 0),
    bills: unpaid.slice(0, 3),
    billsCount: unpaid.length,
    billsTotal: unpaid.reduce((sum, item) => sum + item.remaining, 0),
    home,
    payback: paybackSummary()
  };
}

function overviewCard(tab, label, body, focus) {
  return `<button class="panel overview-card" type="button" data-open-tab="${tab}"${focus ? ` data-focus="${focus}"` : ''}>
    <span class="overview-card-top"><span class="eyebrow">${label}</span><span class="overview-arrow" aria-hidden="true">›</span></span>
    ${body}
  </button>`;
}

function renderOverview() {
  const root = $('#overviewCards');
  if (!root) return;
  const asOf = today();
  const data = overviewData(asOf);
  $('#overviewDate').textContent = new Date(`${asOf}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const e = data.earning;
  const dayName = e.status === 'later' ? (e.date === shiftDate(asOf, 1) ? 'Tomorrow' : new Date(`${e.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' })) : '';
  const headline = e.status === 'now' ? `Work now: ${escapeHtml(e.block.title)}`
    : e.status === 'next' ? `${e.block.start} · ${escapeHtml(e.block.title)}`
    : e.status === 'later' ? `${dayName} ${e.block.start} · ${escapeHtml(e.block.title)}`
    : 'Mark what brings in money';
  const when = e.status === 'now' ? `Until ${e.block.end}. Stay with it.`
    : e.status === 'next' ? `Next up today${e.block.end ? `, until ${e.block.end}` : ''}.`
    : e.status === 'later' ? 'Work is done for today. Rest is part of it.'
    : 'Open your routine, edit your work, and tick "This brings in money". It will lead this page.';
  const worth = e.plannedToday && e.rate ? `Today's ${e.plannedToday} h ≈ <b>${money(e.plannedValue)}</b>` : '';
  const toPay = e.blockHours ? `<span class="overview-earn">
      <span class="overview-earn-line"><span><b>${e.blockDone} of ${e.blockHours} h</b> done</span><span>${e.hoursToPay ? `${e.hoursToPay} h to your next pay` : 'Pay is due'}${e.payValue ? ` · about <b>${money(e.payValue)}</b>` : ''}</span></span>
      <span class="progress-track"><span class="progress-fill" style="background:var(--green);width:${Math.round(e.blockDone / e.blockHours * 100)}%"></span></span>
    </span>` : '';
  const after = [
    ...e.laterToday.slice(0, 2).map(row => ({ text: `${row.start} · ${row.title}`, tab: 'routine' })),
    ...(e.hadWorkToday && e.blockHours ? [{ text: e.loggedToday ? `Add to today's hours (${e.loggedToday} h logged)` : "Log today's work hours", tab: 'home', focus: '#homeHoursInput' }] : [])
  ].slice(0, 3);
  const action = `<button class="panel overview-card overview-action" type="button" data-open-tab="${e.status === 'none' ? 'routine' : 'home'}"${e.status === 'none' ? '' : ' data-focus="#homeHoursInput"'}>
    <span class="overview-card-top"><span class="eyebrow">Do this next · it brings in money</span><span class="overview-arrow" aria-hidden="true">›</span></span>
    <strong>${headline}</strong><small>${when}${worth ? ` ${worth}.` : ''}</small>
    ${toPay}
  </button>${after.length ? `<div class="overview-after"><p class="chip-label">After that</p>${after.map(step => `<button class="overview-step" type="button" data-open-tab="${step.tab}"${step.focus ? ` data-focus="${step.focus}"` : ''}><span>${escapeHtml(step.text)}</span><span aria-hidden="true">›</span></button>`).join('')}</div>` : ''}`;

  const biggest = Math.max(1, ...data.boxes.map(box => Math.abs(box.balance)));
  const moneyCard = overviewCard('month', 'Money I have', `<strong>${money(data.total)}</strong>
    <span class="overview-boxes">${data.boxes.map(box => `<span class="overview-box ${box.balance < 0 ? 'below' : ''}">
      <span class="overview-box-name">${escapeHtml(box.name)}</span><span class="overview-box-amount">${money(box.balance)}</span>
      <span class="progress-track"><span class="progress-fill" style="background:${box.color};width:${Math.round(Math.abs(box.balance) / biggest * 100)}%"></span></span>
    </span>`).join('')}</span>
    <small>${data.boxes.some(box => box.balance < 0) ? 'A box below zero has borrowed from the others. It fills back up as money comes in.' : 'This should be the money you really have.'}</small>`, '#boxesTotal');

  const billsCard = overviewCard('month', 'Coming up', data.bills.length
    ? `<span class="overview-list">${data.bills.map(item => `<span class="overview-row"><span><b>${escapeHtml(item.bill.name)}</b><small>${dueLabel(item.due, asOf)}</small></span><span class="overview-amount">${money(item.remaining)}</span></span>`).join('')}</span>
       <small>${data.billsCount > data.bills.length ? `${data.billsCount - data.bills.length} more after these · ` : ''}${money(data.billsTotal)} to pay in all</small>`
    : `<strong>Nothing to pay</strong><small>${state.bills.length ? 'Everything is paid for now.' : 'Add your bills under Still to pay, and they show up here.'}</small>`, '#billsList');

  const home = data.home;
  const homeCard = overviewCard('home', 'Home first', home
    ? `<strong>${money(home.ready)} ready of ${money(home.need)}</strong>
       <span class="progress-track"><span class="progress-fill" style="background:var(--family);width:${home.need ? Math.round(home.ready / home.need * 100) : 100}%"></span></span>
       <small>${home.covered ? `Set aside for ${homeDueLabel(home.dueDate)}.` : `For ${homeDueLabel(home.dueDate)} · ${money(home.toSetAside)} still to set aside`}${home.buffer ? ` · ${money(home.buffer)} kept for the month after` : ''}</small>`
    : '<strong>Not set yet</strong><small>Choose what goes home every month, and it comes first.</small>');

  const pb = data.payback;
  const paybackCard = overviewCard('payback', 'Pay back', pb.people
    ? `<strong>${pb.next ? `Next: ${escapeHtml(pb.next.name)}` : 'Everyone is paid'}</strong>
       <span class="progress-track"><span class="progress-fill" style="background:var(--debt);width:${pb.total ? Math.round(pb.paidAmount / pb.total * 100) : 0}%"></span></span>
       <small>${pb.paidCount} of ${pb.people} paid · ${money(pb.left)} left${pb.next ? ` · ${money(paybackLeftOf(pb.next))} for ${escapeHtml(pb.next.name)}` : ''}</small>`
    : '<strong>No one on the list</strong><small>Add the people you owe, smallest first.</small>');

  const now = routineNow(asOf);
  const todayCard = overviewCard('day', 'Today', `<strong>${now.next ? `${now.next.start} · ${escapeHtml(now.next.title)}` : 'The day is done'}</strong>
    <small>${now.after ? `Then ${escapeHtml(now.after.title)} at ${now.after.start}` : now.next ? 'The last thing for today.' : 'Tomorrow starts at the same time.'}${home && home.weeklyHours ? ` · ${home.weekHours} of ${home.weeklyHours} h of work this week` : ''}</small>`);

  root.innerHTML = action + moneyCard + billsCard + homeCard + paybackCard + todayCard;
}

function handleOverviewClick(event) {
  const button = event.target.closest('[data-open-tab]');
  if (!button) return;
  selectTab(button.dataset.openTab);
  if (!button.dataset.focus) return;
  const target = $(button.dataset.focus);
  if (!target) return;
  setTimeout(() => {
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (typeof target.focus === 'function' && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName || '')) target.focus({ preventScroll: true });
  }, 80);
}

function renderAll() {
  renderHeader();
  renderOverview();
  renderCheckin();
  renderDay();
  renderMonth();
  renderYear();
  renderIncomePreview();
  renderTransactions();
  updateTimeCategoryOptions();
  updateTimerTaskOptions();
  renderTime();
  renderBody();
  renderHome();
  renderPayback();
  renderRoutine();
  renderSettings();
}

/* ---------- Daily check-in ----------
   Opened from the three reminders. It asks one small thing at a time and
   shows progress, never a debt total: opening the app should feel light. */
function checkinFor(date = today()) {
  state.checkins[date] ||= { move: '', result: '', spent: null, at: '' };
  return state.checkins[date];
}

function peekCheckin(date) { return state.checkins[date] || null; }

// The moves to choose from: the work that pays, then recent ones of your own.
function checkinMoveChoices(date = today()) {
  const earning = state.routine.items.filter(item => item.earns).map(item => item.title);
  const recent = [];
  for (let i = 1; i <= 14; i++) {
    const past = peekCheckin(shiftDate(date, -i));
    if (past && past.move && !earning.includes(past.move) && !recent.includes(past.move)) recent.push(past.move);
  }
  return [...earning, ...recent].slice(0, 6);
}

function chooseMove(title, date = today()) {
  const move = String(title || '').trim().slice(0, 120);
  if (!move) return false;
  const day = checkinFor(date);
  day.move = move; day.result = ''; day.at = new Date().toISOString();
  saveState();
  return true;
}

function markMove(result, date = today()) {
  if (!['done', 'partly', 'not-yet'].includes(result)) return false;
  const day = checkinFor(date);
  if (!day.move) return false;
  day.result = result; day.at = new Date().toISOString();
  saveState();
  return true;
}

// One number for the day. Zero is an answer too ("nothing today").
function logDaySpent(amount, envelopeId, date = today()) {
  const value = Math.round(Number(amount));
  if (!Number.isFinite(value) || value < 0) return false;
  const day = checkinFor(date);
  if (value > 0) {
    const box = state.settings.envelopes.find(item => item.id === envelopeId) || state.settings.envelopes.find(item => item.id === 'personal') || state.settings.envelopes[0];
    state.transactions.push({ id: makeId(), type: 'expense', amount: value, date, envelopeId: box.id, note: 'Day total, from the check-in', fromCheckin: true, createdAt: new Date().toISOString() });
  }
  day.spent = (Number(day.spent) || 0) + value;
  day.at = new Date().toISOString();
  saveState();
  return true;
}

function checkinDone(day) { return Boolean(day && (day.move || day.result || day.spent !== null)); }

function checkinsThisWeek(date = today()) {
  let count = 0;
  for (let i = 0; i < 7; i++) if (checkinDone(peekCheckin(shiftDate(date, -i)))) count += 1;
  return count;
}

// Two days in a row without the move done: suggest a smaller one.
function needsSmallerMove(date = today()) {
  const a = peekCheckin(shiftDate(date, -1));
  const b = peekCheckin(shiftDate(date, -2));
  return Boolean(a && a.move && a.result !== 'done' && b && b.move && b.result !== 'done');
}

function debtPaidThisMonth(date = today()) {
  const month = date.slice(0, 7);
  return state.transactions.filter(entry => entry.type === 'expense' && entry.envelopeId === 'debt' && String(entry.date).startsWith(month)).reduce((sum, entry) => sum + Number(entry.amount), 0);
}

function renderCheckin() {
  const wrap = $('#checkinCards');
  if (!wrap) return;
  const date = today();
  const day = peekCheckin(date) || { move: '', result: '', spent: null };
  const yesterday = peekCheckin(shiftDate(date, -1));
  const hour = Number(clockInZone(new Date()).slice(0, 2));
  const greeting = hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  const cards = [];

  if (yesterday && yesterday.move && !yesterday.result) {
    cards.push(`<article class="panel checkin-card"><p class="eyebrow">Yesterday</p><h2>Did “${escapeHtml(yesterday.move)}” happen?</h2>
      <div class="checkin-choices">${[['done', 'Done'], ['partly', 'Partly'], ['not-yet', 'Not yet']].map(([v, l]) => `<button type="button" class="secondary-button" data-checkin-mark="${v}" data-checkin-date="${shiftDate(date, -1)}">${l}</button>`).join('')}</div></article>`);
  }

  if (!day.move) {
    const smaller = needsSmallerMove(date);
    cards.push(`<article class="panel checkin-card"><p class="eyebrow">Today’s one move</p><h2>${smaller ? 'Make it small today. 10 minutes counts.' : 'What will bring money in today?'}</h2>
      <div class="checkin-choices">${checkinMoveChoices(date).map(title => `<button type="button" class="secondary-button" data-checkin-move="${escapeHtml(title)}">${smaller ? '10 minutes: ' : ''}${escapeHtml(title)}</button>`).join('')}</div>
      <form class="form-stack checkin-own" data-checkin-form="move"><label>Something else<input name="move" maxlength="120" placeholder="Reply to the Fiverr buyer"></label><button class="primary-button" type="submit">This is my move</button></form></article>`);
  } else {
    const label = { done: 'Done. Well done.', partly: 'Partly done. That still counts.', 'not-yet': 'Not yet. 10 minutes is enough to start.' }[day.result] || 'Did it happen yet?';
    cards.push(`<article class="panel checkin-card"><p class="eyebrow">Today’s one move</p><h2>${escapeHtml(day.move)}</h2><p class="lede">${label}</p>
      ${day.result === 'done' ? '' : `<div class="checkin-choices">${[['done', 'Done'], ['partly', 'Partly'], ['not-yet', 'Not yet']].map(([v, l]) => `<button type="button" class="secondary-button" data-checkin-mark="${v}" data-checkin-date="${date}">${l}</button>`).join('')}</div>`}
      <button type="button" class="text-button" data-checkin-change>Choose another move</button></article>`);
  }

  const boxes = state.settings.envelopes.filter(box => box.id !== 'debt');
  const spentNote = day.spent !== null ? `<p class="lede">${day.spent ? `${money(day.spent)} written down for today.` : 'Nothing spent today. Written down.'} Add more if you spend again.</p>` : '';
  cards.push(`<article class="panel checkin-card"><p class="eyebrow">Today’s money</p><h2>What did you spend today?</h2>${spentNote}
    <form class="form-stack" data-checkin-form="spent">
      <label>One number, everything together<input name="amount" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></label>
      <div class="checkin-choices" role="radiogroup" aria-label="From which box">${boxes.map((box, i) => `<label class="checkin-box"><input type="radio" name="box" value="${box.id}" ${box.id === 'personal' || (i === 0 && !boxes.some(b => b.id === 'personal')) ? 'checked' : ''}><span>${escapeHtml(box.name)}</span></label>`).join('')}</div>
      <div class="checkin-choices"><button class="primary-button" type="submit">Write it down</button><button class="secondary-button" type="button" data-checkin-nothing>Nothing today</button></div>
    </form></article>`);

  const week = checkinsThisWeek(date);
  const paid = debtPaidThisMonth(date);
  cards.push(`<article class="panel checkin-card checkin-progress"><p class="eyebrow">Your progress</p><h2>${week}/7 check-ins this week</h2>${paid ? `<p class="lede">${money(paid)} paid toward what you owe this month.</p>` : '<p class="lede">Small and often beats big and rare.</p>'}</article>`);

  $('#checkinGreeting').textContent = greeting;
  wrap.innerHTML = cards.join('');
  const entry = $('#checkinEntrySummary');
  if (entry) entry.textContent = day.move ? `Today: ${day.move}${day.result === 'done' ? ' · done' : ''}` : 'Pick today’s one move. 30 seconds.';
}

function handleCheckinClick(event) {
  const move = event.target.closest('[data-checkin-move]');
  if (move) { chooseMove(move.dataset.checkinMove); renderAll(); toast('That is today’s move.'); return; }
  const mark = event.target.closest('[data-checkin-mark]');
  if (mark) {
    markMove(mark.dataset.checkinMark, mark.dataset.checkinDate || today());
    renderAll();
    toast({ done: 'Done. That is how it is built.', partly: 'Partly is still forward.', 'not-yet': 'Fine. 10 minutes is enough to start.' }[mark.dataset.checkinMark]);
    return;
  }
  if (event.target.closest('[data-checkin-change]')) { const day = checkinFor(); day.move = ''; day.result = ''; saveState(); renderCheckin(); return; }
  if (event.target.closest('[data-checkin-nothing]')) { logDaySpent(0); renderAll(); toast('Nothing spent today. Written down.'); }
}

function handleCheckinSubmit(event) {
  const form = event.target.closest('[data-checkin-form]');
  if (!form) return;
  event.preventDefault();
  if (form.dataset.checkinForm === 'move') {
    if (chooseMove(form.querySelector('[name="move"]').value)) { renderAll(); toast('That is today’s move.'); }
    return;
  }
  const amount = form.querySelector('[name="amount"]').value;
  const box = (form.querySelector('[name="box"]:checked') || {}).value;
  if (amount === '' ) return;
  if (logDaySpent(amount, box)) { renderAll(); toast(Number(amount) ? `${money(amount)} written down.` : 'Nothing spent today. Written down.'); }
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[character]);
}

function addIncome(event) {
  event.preventDefault();
  const amount = Math.round(Number($('#incomeAmount').value));
  if (!amount || amount < 1) return;
  const date = $('#incomeDate').value;
  const base = { amount, date, source: $('#incomeSource').value.trim(), note: $('#incomeNote').value.trim(), closesBlock: Boolean(state.home.target && $('#incomeClosesBlock').checked) };

  if (editingIncomeId) {
    // Bills this money already paid stay paid; only the remainder is split again.
    const linked = paymentsFromIncome(editingIncomeId);
    const linkedTotal = sumAmounts(linked);
    if (amount < linkedTotal) { toast(`This money already paid ${money(linkedTotal)} in bills, so it cannot be less than that.`); return; }
    const entry = state.transactions.find(item => item.id === editingIncomeId);
    if (entry) Object.assign(entry, base, { allocations: combineAllocations(linked, amount - linkedTotal) });
    saveState();
    cancelIncomeEdit();
    renderAll();
    toast('Money updated and split again.');
    return;
  }

  const { chosen, paying } = currentPayPlan(amount);
  if (paying > amount) { toast(`You chose to pay ${money(paying)} but got ${money(amount)}. Lower something first.`); return; }

  const incomeId = makeId();
  const createdAt = new Date().toISOString();
  const payments = chosen.map(({ item, pay }) => ({
    id: makeId(), type: 'expense', amount: pay, date, envelopeId: item.bill.envelopeId, note: item.bill.name,
    billId: item.bill.id, billMonth: item.month, fromIncomeId: incomeId, createdAt
  }));
  state.transactions.push({ id: incomeId, type: 'income', ...base, allocations: combineAllocations(payments, amount - paying), createdAt }, ...payments);
  saveState();
  cancelIncomeEdit();
  renderAll();
  const homePart = state.home.target && date >= state.home.startedOn ? homeShareOfIncome(state.transactions.find(item => item.id === incomeId)) : 0;
  toast((payments.length
    ? `Paid ${payments.length} ${payments.length === 1 ? 'thing' : 'things'} first (${money(paying)}), then split ${money(amount - paying)} into your boxes.`
    : `${money(amount)} split into your money boxes.`) + (homePart ? ` ${money(homePart)} went to Home.` : ''));
}

function addExpense(event) {
  event.preventDefault();
  const amount = Math.round(Number($('#expenseAmount').value));
  if (!amount || amount < 1) return;
  const envelopeId = $('#expenseEnvelope').value;
  const fields = { amount, date: $('#expenseDate').value, envelopeId, note: $('#expenseNote').value.trim() };
  if (editingExpenseId) {
    const entry = state.transactions.find(item => item.id === editingExpenseId);
    if (entry) Object.assign(entry, fields);
    const move = entry && entry.homeMoveId && state.home.moves.find(item => item.id === entry.homeMoveId);
    if (move) Object.assign(move, { amount, date: fields.date });
    if (entry && entry.paybackPartId) syncPaybackFromTransactions();
  } else {
    state.transactions.push({ id: makeId(), type: 'expense', ...fields, createdAt: new Date().toISOString() });
  }
  const wasEditing = Boolean(editingExpenseId);
  saveState();
  cancelExpenseEdit();
  renderAll();
  const envelope = state.settings.envelopes.find(item => item.id === envelopeId);
  toast(wasEditing ? 'Money updated.' : `${money(amount)} taken from ${envelope?.name || 'your money box'}.`);
}

function addTimeEntry(event) {
  event.preventDefault();
  const minutes = Math.round(Number($('#timeMinutes').value));
  if (!minutes || minutes < 1) return;
  const fields = { type: $('#timeType').value, category: $('#timeCategory').value, minutes, date: $('#timeDate').value, note: $('#timeNote').value.trim() };
  if (editingTimeId) {
    const entry = state.timeEntries.find(item => item.id === editingTimeId);
    if (entry) Object.assign(entry, fields);
  } else {
    state.timeEntries.push({ id: makeId(), ...fields, createdAt: new Date().toISOString() });
  }
  const wasEditing = Boolean(editingTimeId);
  saveState();
  cancelTimeEdit();
  renderAll();
  toast(wasEditing ? 'Time updated.' : `${minutes} minutes saved. This is information, not blame.`);
}

function editTransaction(id) {
  const entry = state.transactions.find(item => item.id === id);
  if (!entry) return;
  selectTab('month');
  if (entry.type === 'income') {
    cancelExpenseEdit();
    editingIncomeId = id;
    $('#incomeAmount').value = entry.amount;
    $('#incomeDate').value = entry.date;
    $('#incomeSource').value = entry.source || '';
    $('#incomeNote').value = entry.note || '';
    $('#incomeClosesBlock').checked = Boolean(entry.closesBlock);
    renderIncomePreview();
    setFormEditing('#incomeForm', true, 'Save the change');
    $('#incomeAmount').focus();
  } else {
    cancelIncomeEdit();
    editingExpenseId = id;
    $('#expenseAmount').value = entry.amount;
    $('#expenseDate').value = entry.date;
    $('#expenseEnvelope').value = entry.envelopeId;
    $('#expenseNote').value = entry.note || '';
    setFormEditing('#expenseForm', true, 'Save the change');
    $('#expenseAmount').focus();
  }
}

function editTimeEntry(id) {
  const entry = state.timeEntries.find(item => item.id === id);
  if (!entry) return;
  selectTab('time');
  editingTimeId = id;
  $('#timeType').value = entry.type;
  updateTimeCategoryOptions();
  $('#timeCategory').value = entry.category;
  $('#timeMinutes').value = entry.minutes;
  $('#timeDate').value = entry.date;
  $('#timeNote').value = entry.note || '';
  setFormEditing('#timeForm', true, 'Save the change');
  $('#timeMinutes').focus();
}

function setFormEditing(formSelector, editing, submitLabel) {
  const form = $(formSelector);
  form.classList.toggle('is-editing', editing);
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.textContent = submitLabel;
  const cancel = form.querySelector('.cancel-edit');
  if (cancel) cancel.hidden = !editing;
}

function cancelIncomeEdit() {
  editingIncomeId = null;
  resetPayPicks();
  $('#incomeForm').reset();
  $('#incomeDate').value = today();
  setFormEditing('#incomeForm', false, 'Split into money boxes');
  renderIncomePreview();
}

function cancelExpenseEdit() {
  editingExpenseId = null;
  $('#expenseForm').reset();
  $('#expenseDate').value = today();
  setFormEditing('#expenseForm', false, 'Save it');
}

function cancelTimeEdit() {
  editingTimeId = null;
  $('#timeForm').reset();
  $('#timeDate').value = today();
  setFormEditing('#timeForm', false, 'Save it');
}

function beginTimer(mode, targetMinutes = 0) {
  if (state.activeTimer) return;
  if (mode !== 'break') requestNotifyPermission();
  const type = mode === 'break' ? 'break' : $('#timerType').value;
  const taskSelect = $('#timerTask');
  const isFocus = type === 'focus';
  state.activeTimer = {
    mode,
    type,
    category: mode === 'break' ? '' : $('#timerCategory').value,
    note: mode === 'break' ? '' : $('#timerNote').value.trim(),
    taskId: isFocus && taskSelect ? taskSelect.value : '',
    taskText: isFocus && taskSelect && taskSelect.value ? taskSelect.options[taskSelect.selectedIndex].text : '',
    targetMinutes,
    startedAt: new Date().toISOString()
  };
  saveState();
  renderTimer();
  if (mode === 'break') toast(`Rest for ${targetMinutes} minutes. Really rest.`);
  else if (mode === 'countdown') toast(`${targetMinutes} minutes started. Stay with it.`);
  else toast('Timer started. Stop it when you are done.');
}

function finishActiveTimer(auto) {
  const active = state.activeTimer;
  if (!active) return;
  state.activeTimer = null;
  if (active.mode === 'break') {
    saveState();
    renderAll();
    if (auto) { playChime(); notify('Break over', 'Back to it — start your next focus block.'); }
    toast(auto ? 'Rest is over. Start the next block.' : 'Rest stopped.');
    return;
  }
  const elapsedMinutes = Math.max(1, Math.round((Date.now() - new Date(active.startedAt).getTime()) / 60000));
  const minutes = active.mode === 'countdown' && auto ? active.targetMinutes : elapsedMinutes;
  state.timeEntries.push({ id: makeId(), type: active.type, category: active.category, note: active.note, minutes, date: today(), taskId: active.taskId || '', task: active.taskText || '', createdAt: new Date().toISOString() });
  saveState();
  renderAll();
  if (auto) {
    playChime();
    notify(active.type === 'focus' ? 'Focus session complete' : 'Timer complete', `${minutes} minutes logged${active.taskText ? ` · ${active.taskText}` : ''}.`);
  }
  toast(active.type === 'focus' ? `${minutes} minutes of focus. Well done.` : `${minutes} minutes saved. No blame.`);
}

let surfNotified = false;

function tickTimer() {
  const surf = state.activeSurf;
  if (surf) {
    const remaining = surf.targetSeconds - (Date.now() - new Date(surf.startedAt).getTime()) / 1000;
    if (remaining <= 0 && !surfNotified) {
      surfNotified = true;
      playChime();
      notify('The wave passed', 'However it went, log it. That is the useful part.');
    }
    renderBody();
  }
  const active = state.activeTimer;
  if (active && active.mode !== 'stopwatch') {
    const remaining = active.targetMinutes * 60 - (Date.now() - new Date(active.startedAt).getTime()) / 1000;
    if (remaining <= 0) { finishActiveTimer(true); return; }
  }
  renderTimer();
}

function updateHabit(habitId, completed) {
  getDayData(selectedDate).habits[habitId] = completed;
  saveState();
  renderHabits();
}

function saveDayText(field, value) {
  getDayData(selectedDate)[field] = value;
  saveState();
}

function readEnvelopeInputs() {
  return state.settings.envelopes.map(envelope => ({
    ...envelope,
    name: ($(`[data-name="${envelope.id}"]`)?.value.trim()) || envelope.name,
    percent: Number($(`[data-percent="${envelope.id}"]`)?.value ?? envelope.percent),
    target: Number($(`[data-target="${envelope.id}"]`)?.value ?? envelope.target)
  }));
}

function readHabitInputs() {
  return state.settings.habits.map(habit => ({
    ...habit,
    title: ($(`[data-habit-title="${habit.id}"]`)?.value.trim()) || habit.title,
    detail: ($(`[data-habit-detail="${habit.id}"]`)?.value.trim()) ?? habit.detail
  }));
}

function readSubstanceInputs() {
  return state.settings.substances.map(substance => ({
    ...substance,
    name: ($(`[data-substance-name="${substance.id}"]`)?.value.trim()) || substance.name,
    costPerUse: Math.max(0, Number($(`[data-substance-cost="${substance.id}"]`)?.value ?? substance.costPerUse))
  }));
}

function addSubstance() {
  state.settings.envelopes = readEnvelopeInputs();
  state.settings.habits = readHabitInputs();
  state.settings.substances = readSubstanceInputs();
  state.settings.substances.push({ id: makeId(), name: 'Something else', costPerUse: 0 });
  renderSettings();
  toast('Added. Give it a name and a price, then press Save.');
}

function removeSubstance(id) {
  state.settings.envelopes = readEnvelopeInputs();
  state.settings.habits = readHabitInputs();
  state.settings.substances = readSubstanceInputs().filter(substance => substance.id !== id);
  renderSettings();
  toast('Removed. Press Save to keep this.');
}

function saveSettings(event) {
  event.preventDefault();
  const envelopes = readEnvelopeInputs();
  if (!envelopes.length) { toast('You need at least one money box.'); return; }
  const total = envelopes.reduce((sum, envelope) => sum + envelope.percent, 0);
  if (total !== 100) { toast(`Your boxes add up to ${total}%. They must add up to 100%.`); return; }
  if (envelopes.some(envelope => envelope.percent < 0 || envelope.target < 0)) { toast('Numbers cannot be below zero.'); return; }
  state.settings.envelopes = envelopes;
  state.settings.habits = readHabitInputs().filter(habit => habit.title);
  state.settings.substances = readSubstanceInputs().filter(substance => substance.name);
  state.settings.debtTotal = Math.max(0, Math.round(Number($('#debtTotalInput').value || 0)));
  state.settings.dailyFocusTarget = Math.max(0, Math.round(Number($('#focusTargetInput').value || 0)));
  state.settings.keepForLiving = Math.max(0, Math.round(Number($('#keepForLivingInput').value || 0)));
  state.settings.wakeTarget = $('#wakeTargetInput').value || '';
  saveState();
  renderAll();
  toast('Settings saved.');
}

function addEnvelope() {
  state.settings.envelopes = readEnvelopeInputs();
  state.settings.habits = readHabitInputs();
  const color = envelopePalette[state.settings.envelopes.length % envelopePalette.length];
  state.settings.envelopes.push({ id: makeId(), name: 'New envelope', percent: 0, target: 0, color });
  renderSettings();
  toast('Money box added. Give it a number, then press Save.');
}

function removeEnvelope(id) {
  state.settings.envelopes = readEnvelopeInputs().filter(envelope => envelope.id !== id);
  state.settings.habits = readHabitInputs();
  renderSettings();
  toast('Money box removed. Make the numbers add up to 100, then press Save.');
}

function addHabit() {
  state.settings.envelopes = readEnvelopeInputs();
  state.settings.habits = readHabitInputs();
  state.settings.habits.push({ id: makeId(), title: 'New daily action', detail: '' });
  renderSettings();
  toast('Added. Give it a name, then press Save.');
}

function removeHabit(id) {
  state.settings.envelopes = readEnvelopeInputs();
  state.settings.habits = readHabitInputs().filter(habit => habit.id !== id);
  renderSettings();
  toast('Removed. Press Save to keep this.');
}

function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kamal-control-center-${today()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  toast('Backup file saved. Keep it somewhere safe.');
}

async function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const nextState = JSON.parse(await file.text());
    if (!nextState?.settings || !Array.isArray(nextState.transactions)) throw new Error('Invalid backup');
    state = nextState;
    normalizeSettings(state.settings);
    state.timeEntries ||= []; state.cravings ||= []; state.bills = normalizeBills(state.bills); state.payback = normalizePayback(state.payback); state.home = normalizeHome(state.home); state.routine = normalizeRoutine(state.routine); state.days ||= {}; state.months ||= {}; state.years ||= {}; state.dismissedInsights ||= []; state.activeTimer ||= null; state.activeSurf ||= null;
    saveState(); renderAll(); toast('Backup loaded.');
  } catch { toast('This file is not an Up Again backup.'); }
  event.target.value = '';
}

function deleteTransaction(id) {
  const linked = paymentsFromIncome(id);
  const removed = new Set([id, ...linked.map(entry => entry.id)]);
  state.transactions = state.transactions.filter(entry => !removed.has(entry.id));
  state.home.moves = state.home.moves.filter(move => !move.transactionId || !removed.has(move.transactionId));
  syncPaybackFromTransactions();
  if (editingIncomeId === id) cancelIncomeEdit();
  if (editingExpenseId && removed.has(editingExpenseId)) cancelExpenseEdit();
  saveState(); renderAll();
  toast(linked.length ? `Deleted, with the ${linked.length} ${linked.length === 1 ? 'payment' : 'payments'} made from it.` : 'Deleted.');
}
function deleteTime(id) {
  state.timeEntries = state.timeEntries.filter(entry => entry.id !== id);
  if (editingTimeId === id) cancelTimeEdit();
  saveState(); renderAll(); toast('Deleted.');
}
function deleteCraving(id) {
  state.cravings = state.cravings.filter(entry => entry.id !== id);
  saveState(); renderAll(); toast('Entry deleted.');
}

/* ---------- Navigation ----------
   Every move is a real history entry, so the phone's back button goes back
   through the app instead of leaving it. The address also names the page,
   so a refresh stays put. */
const TABS = ['overview', 'checkin', 'day', 'month', 'year', 'time', 'body', 'routine', 'home', 'payback', 'settings'];
// Time and Waiting are opened from Day, and Home and Pay back from Month. None is its
// own tab, so the tab they came from stays lit while you are inside them.
const TAB_PARENT = { checkin: 'overview', time: 'day', body: 'day', routine: 'day', home: 'month', payback: 'month' };
const scrollMemory = {};

function tabFromHash() {
  const name = String(location.hash || '').replace('#', '');
  return TABS.includes(name) ? name : 'overview';
}

function activeTab() {
  const page = $$('.page').find(item => item.classList.contains('active'));
  return page ? page.id : '';
}

// Shows a page. Reached both from a tap and from the back button, so both
// always end up in the same state.
/* Idempotent on purpose: a move sets the address AND shows the page, and the
   address change then calls this again. Doing the work twice would throw away
   the scroll position it just restored. */
function showTab(tab) {
  if (!TABS.includes(tab)) tab = 'overview';
  const previous = activeTab();
  if (previous === tab) return;
  if (previous) scrollMemory[previous] = window.scrollY || 0;
  $$('.page').forEach(page => page.classList.toggle('active', page.id === tab));
  const lit = TAB_PARENT[tab] || tab;
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.tab === lit));
  window.scrollTo({ top: scrollMemory[tab] || 0, behavior: 'auto' });
}

function selectTab(tab) {
  if (!TABS.includes(tab)) tab = 'overview';
  if (tabFromHash() !== tab) location.hash = tab;
  showTab(tab);
}

// Tapping the tab you are already on takes you back to the top of it.
function openTab(tab) {
  if (activeTab() === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  selectTab(tab);
}

function registerEvents() {
  $$('.nav-item').forEach(button => button.addEventListener('click', () => openTab(button.dataset.tab)));
  $$('[data-open-tab]').forEach(button => button.addEventListener('click', () => {
    selectTab(button.dataset.openTab);
    if (!button.dataset.focus) return;
    const target = $(button.dataset.focus);
    if (!target) return;
    setTimeout(() => {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (typeof target.focus === 'function') target.focus({ preventScroll: true });
    }, 80);
  }));
  $('#overviewCards').addEventListener('click', handleOverviewClick);
  $('#incomeForm').addEventListener('submit', addIncome);
  $('#expenseForm').addEventListener('submit', addExpense);
  $('#timeForm').addEventListener('submit', addTimeEntry);
  $('#incomeAmount').addEventListener('input', renderIncomePreview);
  $('#timerType').addEventListener('change', updateTimeCategoryOptions);
  $('#timeType').addEventListener('change', updateTimeCategoryOptions);
  $('#focusPresets').addEventListener('click', event => {
    const button = event.target.closest('.chip-button');
    if (!button || button.disabled) return;
    if (button.dataset.focusMinutes) beginTimer('countdown', Number(button.dataset.focusMinutes));
    else if (button.dataset.breakMinutes) beginTimer('break', Number(button.dataset.breakMinutes));
    else if (button.id === 'startOpenTimer') beginTimer('stopwatch');
  });
  $('#stopTimerButton').addEventListener('click', () => finishActiveTimer(false));
  $('#dayTaskForm').addEventListener('submit', event => { event.preventDefault(); addTask($('#dayTaskInput').value); $('#dayTaskInput').value = ''; });
  $('#paybackEditButton').addEventListener('click', () => {
    const editing = $('#paybackPanel').classList.toggle('editing');
    $('#paybackEditButton').textContent = editing ? 'Done' : 'Edit the list';
  });
  $('#paybackForm').addEventListener('submit', addPaybackFromForm);
  $('#paybackPasteForm').addEventListener('submit', addPaybackFromPaste);
  $('#homeSetupForm').addEventListener('submit', homeSetupSubmit);
  $('#homeSettingsForm').addEventListener('submit', saveHomeSettings);
  $('#homeHoursForm').addEventListener('submit', homeLogHours);
  $('#homeSentForm').addEventListener('submit', homeSend);
  $('#homeActivity').addEventListener('click', handleHomeDelete);
  ['#routineItems', '#routineAddWrap'].forEach(selector => {
    $(selector).addEventListener('submit', handleRoutineSubmit);
    $(selector).addEventListener('click', handleRoutineClick);
  });
  $('#routineToday').addEventListener('click', event => { const open = event.target.closest('[data-open-tab]'); if (open) selectTab(open.dataset.openTab); });
  $('#prayerToggles').addEventListener('change', event => {
    const box = event.target.closest('[data-prayer-toggle]');
    if (!box) return;
    state.routine.prayers.on[box.dataset.prayerToggle] = box.checked;
    saveState(); renderRoutine();
  });
  $('#nudgeToggle').addEventListener('change', event => {
    state.routine.nudges.on = event.target.checked;
    saveState(); renderRoutine();
    toast(event.target.checked ? 'Check-in reminders on. Send to Google Calendar to get them.' : 'Check-in reminders off. They leave the calendar at the next send.');
  });
  $('#checkin').addEventListener('click', handleCheckinClick);
  $('#checkin').addEventListener('submit', handleCheckinSubmit);
  $('#prayerPlaceForm').addEventListener('submit', savePrayerPlace);
  $('#googleClientForm').addEventListener('submit', saveGoogleClient);
  $('#googleChangeClient').addEventListener('click', () => { changingGoogleClient = true; renderRoutine(); $('#googleClientInput').focus(); });
  $('#googleCancelClient').addEventListener('click', () => { changingGoogleClient = false; renderRoutine(); });
  $('#googleSyncButton').addEventListener('click', sendRoutineToGoogle);
  $('#googleForget').addEventListener('click', forgetGoogle);
  ['#paybackList', '#paybackSeparate'].forEach(selector => {
    $(selector).addEventListener('click', handlePaybackClick);
    $(selector).addEventListener('change', handlePaybackToggle);
    $(selector).addEventListener('submit', handlePaybackSubmit);
  });
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#exportButton').addEventListener('click', exportData);
  $('#quickBackupButton').addEventListener('click', exportData);
  $('#importInput').addEventListener('change', importData);
  $('#clearMonthFilter').addEventListener('click', () => { currentTransactionFilter = currentTransactionFilter === 'month' ? 'all' : 'month'; renderTransactions(); });
  $('#resetButton').addEventListener('click', () => {
    if (!confirm('This deletes all your money, time, waiting and daily notes. Save a backup file first. Are you sure?')) return;
    state = defaultState(); saveState(); renderAll(); toast('Everything deleted.');
  });
  $('#addEnvelopeButton').addEventListener('click', addEnvelope);
  $('#addHabitButton').addEventListener('click', addHabit);
  $('#addSubstanceButton').addEventListener('click', addSubstance);
  $('#billForm').addEventListener('submit', addBill);
  $('#boxMoveForm').addEventListener('submit', submitBoxMove);
  $('#cancelBillEdit').addEventListener('click', cancelBillEdit);
  $('#payFirstList').addEventListener('input', syncPayPicksFromForm);
  $('#payFirstList').addEventListener('change', syncPayPicksFromForm);
  $('#startSurfButton').addEventListener('click', beginSurf);
  $('#cancelSurfButton').addEventListener('click', cancelSurf);
  $('#saveDebriefButton').addEventListener('click', saveDebrief);
  $('#skipDebriefButton').addEventListener('click', skipDebrief);
  $('#surfOutcomes').addEventListener('click', event => {
    const button = event.target.closest('[data-outcome]');
    if (button) logCraving(button.dataset.outcome);
  });
  $('#themeSelect').addEventListener('change', event => setThemePreference(event.target.value));
  $('#cancelIncomeEdit').addEventListener('click', cancelIncomeEdit);
  $('#cancelExpenseEdit').addEventListener('click', cancelExpenseEdit);
  $('#cancelTimeEdit').addEventListener('click', cancelTimeEdit);
  document.addEventListener('change', event => {
    if (event.target.matches('[data-habit]')) updateHabit(event.target.dataset.habit, event.target.checked);
    if (event.target.matches('[data-task-toggle]')) toggleTask(event.target.dataset.taskToggle, event.target.checked);
  });
  $('#priorityInput').addEventListener('input', event => saveDayText('priority', event.target.value));
  $('#dailyReflection').addEventListener('input', event => saveDayText('reflection', event.target.value));
  $('#rescueButton').addEventListener('click', () => selectTab('body'));
  $('#bigMoveInput').addEventListener('input', event => { getMonthData(selectedMonth).bigMove = event.target.value; saveState(); });
  $('#bigMoveDone').addEventListener('change', event => {
    getMonthData(selectedMonth).done = event.target.checked;
    saveState();
    if (event.target.checked) toast('Done. That one counts.');
  });
  $('#dayPrev').addEventListener('click', () => setSelectedDate(shiftDate(selectedDate, -1)));
  $('#dayNext').addEventListener('click', () => setSelectedDate(shiftDate(selectedDate, 1)));
  $('#dayToday').addEventListener('click', () => setSelectedDate(today()));
  $('#monthPrev').addEventListener('click', () => setSelectedMonth(shiftMonth(selectedMonth, -1)));
  $('#monthNext').addEventListener('click', () => setSelectedMonth(shiftMonth(selectedMonth, 1)));
  $('#monthThis').addEventListener('click', () => setSelectedMonth(monthKey()));
  $('#yearTheme').addEventListener('input', event => { getYearData().theme = event.target.value; saveState(); });
  $('#yearNote').addEventListener('input', event => { getYearData().note = event.target.value; saveState(); });
  document.addEventListener('click', event => {
    const transactionButton = event.target.closest('[data-delete-transaction]');
    const timeButton = event.target.closest('[data-delete-time]');
    const editTransactionButton = event.target.closest('[data-edit-transaction]');
    const editTimeButton = event.target.closest('[data-edit-time]');
    const removeEnvelopeButton = event.target.closest('[data-remove-envelope]');
    const removeHabitButton = event.target.closest('[data-remove-habit]');
    const taskDeleteButton = event.target.closest('[data-task-delete]');
    const removeSubstanceButton = event.target.closest('[data-remove-substance]');
    const deleteCravingButton = event.target.closest('[data-delete-craving]');
    const gotoDayButton = event.target.closest('[data-goto-day]');
    if (gotoDayButton) { selectTab('day'); setSelectedDate(gotoDayButton.dataset.gotoDay); }
    const billPaidButton = event.target.closest('[data-bill-paid]');
    if (billPaidButton) markBillPaid(billPaidButton.dataset.billPaid);
    const billEditButton = event.target.closest('[data-bill-edit]');
    if (billEditButton) startBillEdit(billEditButton.dataset.billEdit);
    const billDeleteButton = event.target.closest('[data-bill-delete]');
    if (billDeleteButton) deleteBill(billDeleteButton.dataset.billDelete);
    const dismissButton = event.target.closest('[data-dismiss-finding]');
    if (dismissButton) dismissFinding(dismissButton.dataset.dismissFinding);
    const helpChip = event.target.closest('[data-help]');
    if (helpChip) {
      const on = helpChip.classList.toggle('on');
      helpChip.setAttribute('aria-pressed', String(on));
    }
    if (removeSubstanceButton) removeSubstance(removeSubstanceButton.dataset.removeSubstance);
    if (deleteCravingButton) deleteCraving(deleteCravingButton.dataset.deleteCraving);
    if (transactionButton && confirm(transactionButton.textContent === 'Undo' ? 'Undo this move? The money goes back to the box it came from.' : 'Delete this line? Bills it paid become unpaid again.')) deleteTransaction(transactionButton.dataset.deleteTransaction);
    if (timeButton) deleteTime(timeButton.dataset.deleteTime);
    if (editTransactionButton) editTransaction(editTransactionButton.dataset.editTransaction);
    if (editTimeButton) editTimeEntry(editTimeButton.dataset.editTime);
    if (removeEnvelopeButton) removeEnvelope(removeEnvelopeButton.dataset.removeEnvelope);
    if (removeHabitButton) removeHabit(removeHabitButton.dataset.removeHabit);
    if (taskDeleteButton) deleteTask(taskDeleteButton.dataset.taskDelete);
  });
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installEvent = event; $('#installButton').hidden = false; });
  $('#installButton').addEventListener('click', async () => { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice; installEvent = null; $('#installButton').hidden = true; });
  $('#themeButton').addEventListener('click', () => setThemePreference(resolvedTheme() === 'dark' ? 'light' : 'dark'));
  prefersDark?.addEventListener?.('change', () => { if (themePreference === 'system') applyTheme(); });
  window.addEventListener('hashchange', () => showTab(tabFromHash()));
}

function registerPWA() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
}

selectedDate = today();
selectedMonth = monthKey();
registerEvents();
applyTheme();
rolloverTasks();
renderAll();
showTab(tabFromHash());
updateTimerTaskVisibility();
renderTimer();
setInterval(tickTimer, 1000);
registerPWA();
