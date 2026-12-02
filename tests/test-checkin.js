// Daily check-in: the three reminders tied to prayers, and the check-in page
// logic (one move, did it happen, one spending number, progress).
const { load, reporter } = require('./harness-lib.js');
const { check, done } = reporter();

{
  const h = load();
  const c = h.ctx;
  const r = h.api.state.routine;
  check('check-in reminders are on for a new phone', r.nudges.on === true);

  const events = c.nudgeEvents(r, '2026-12-02', 3, 'https://example.test/up-again/');
  check('three reminders a day', events.length === 9);
  const times = c.prayerTimes('2026-12-02', r.prayers.lat, r.prayers.lng);
  const fajr = events.find(e => e.key === 'nudge:2026-12-02:fajr');
  const isha = events.find(e => e.key === 'nudge:2026-12-02:isha');
  const dhuhr = events.find(e => e.key === 'nudge:2026-12-02:dhuhr');
  check('the morning one is 15 minutes after Fajr', Date.parse(fajr.event.start.dateTime) - times.fajr.getTime() === 15 * 60000);
  check('the midday one is 20 minutes after Dhuhr', Date.parse(dhuhr.event.start.dateTime) - times.dhuhr.getTime() === 20 * 60000);
  check('the evening one is 20 minutes after Isha', Date.parse(isha.event.start.dateTime) - times.isha.getTime() === 20 * 60000);
  check('each opens the check-in page', events.every(e => e.event.description.includes('https://example.test/up-again/#checkin')));
  check('each pops up on the phone at its time', events.every(e => e.event.reminders.overrides[0].minutes === 0));
  check('no reminder mentions debt', events.every(e => !/debt|owe/i.test(e.event.summary + e.event.description)));

  const desired = c.routineDesiredEvents('2026-12-02');
  check('the calendar gets the check-in reminders', desired.some(e => e.key.startsWith('nudge:')));
  check('and no longer the 21:30 money reminder', !desired.some(e => e.key === 'routine:money'));

  r.nudges.on = false;
  const off = c.routineDesiredEvents('2026-12-02');
  check('turned off: no check-in reminders', !off.some(e => e.key.startsWith('nudge:')));
  check('turned off: the 21:30 money reminder comes back', off.some(e => e.key === 'routine:money'));

  const plan = c.syncPlan([], { 'nudge:2026-11-01:fajr': { id: 'old', sig: 'x' }, 'nudge:2027-01-01:fajr': { id: 'future', sig: 'y' } }, '2026-12-02');
  check('past reminders are forgotten, not deleted', plan.forget.includes('nudge:2026-11-01:fajr') && !plan.remove.some(x => x.key === 'nudge:2026-11-01:fajr'));
  check('reminders no longer wanted are removed', plan.remove.some(x => x.key === 'nudge:2027-01-01:fajr'));
}

{
  const h = load();
  const c = h.ctx;
  const s = () => h.api.state;
  const day = '2026-12-02';

  check('the choices start with the work that pays', c.checkinMoveChoices(day)[0] === 'Work: first block');
  check('a move can be chosen', c.chooseMove('Reply to the Fiverr buyer', day) && s().checkins[day].move === 'Reply to the Fiverr buyer');
  check('an empty move is refused', c.chooseMove('   ', day) === false);
  check('it can be marked done', c.markMove('done', day) && s().checkins[day].result === 'done');
  check('an unknown answer is refused', c.markMove('maybe', day) === false);

  const before = s().transactions.length;
  check('one spending number is written down', c.logDaySpent(120, 'family', day));
  const entry = s().transactions[s().transactions.length - 1];
  check('as one expense from the chosen box', s().transactions.length === before + 1 && entry.amount === 120 && entry.envelopeId === 'family' && entry.date === day && entry.fromCheckin);
  check('"nothing today" is an answer, with no expense', c.logDaySpent(0, 'family', '2026-12-03') && s().checkins['2026-12-03'].spent === 0 && s().transactions.length === before + 1);
  check('a second number adds up', c.logDaySpent(30, 'personal', day) && s().checkins[day].spent === 150);
  check('a negative number is refused', c.logDaySpent(-5, 'personal', day) === false);

  check('the week counts days with any check-in', c.checkinsThisWeek('2026-12-03') === 2);
  check('your own move is offered again later', c.checkinMoveChoices('2026-12-04').includes('Reply to the Fiverr buyer'));

  c.chooseMove('Send one partner message', '2026-12-05'); c.markMove('not-yet', '2026-12-05');
  c.chooseMove('Send one partner message', '2026-12-06');
  check('two days without the move done suggests a smaller one', c.needsSmallerMove('2026-12-07'));
  check('a done day breaks that', !c.needsSmallerMove('2026-12-04'));

  s().transactions.push({ id: 'd1', type: 'expense', amount: 700, date: '2026-12-01', envelopeId: 'debt' });
  check('progress shows what was paid toward debts this month', c.debtPaidThisMonth(day) === 700);
}

done();
