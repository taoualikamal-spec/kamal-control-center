// Home first: one amount goes home every month before anyone on the list.
// Money is set aside as it arrives; extra becomes next month's buffer;
// hours show how close the next paycheck is.
const { load, reporter } = require('./harness-lib.js');
const { check, done } = reporter();

// Money in, the way the form saves it: bills first (none here), then the
// split. The default home box ("Family & home") takes 60%.
function moneyIn(h, amount, date, closesBlock = false) {
  const entry = { id: 'inc-' + Math.random().toString(16).slice(2), type: 'income', amount, date, source: 'Work', note: '', closesBlock, allocations: h.ctx.combineAllocations([], amount) };
  h.api.state.transactions.push(entry);
  return entry;
}

{
  const h = load();
  const c = h.ctx;
  const s = () => h.api.state;
  check('a new phone has no home amount yet', s().home.target === 0 && c.homeSummary('2026-11-17').covered === false);

  c.setHomeSettings({ target: 8000, rate: 90 }, '2026-11-17');
  check('set up after the 3rd, the first month is the next one', s().home.since === '2026-12');
  let sum = c.homeSummary('2026-11-17');
  check('the next 1st is the one to fill', sum.dueDate === '2026-12-01' && sum.need === 8000 && sum.ready === 0);

  moneyIn(h, 5000, '2026-11-10');   // before Home was set up: not home's
  check('money in from before Home started is left alone', c.homeSummary('2026-11-17').ready === 0);
  // Two paychecks through Money in: the home box share goes to Home by itself.
  const first = moneyIn(h, 6000, '2026-11-20');
  sum = c.homeSummary('2026-11-21');
  check('Money in sends the home box share to Home', sum.ready === 3600 && sum.toSetAside === 4400 && !sum.covered);
  first.amount = 7000; first.allocations = c.combineAllocations([], 7000);
  check('changing a Money in changes Home', c.homeSummary('2026-11-21').ready === 4200);
  c.deleteTransaction(first.id);
  check('deleting a Money in takes it out of Home', c.homeSummary('2026-11-21').ready === 0);
  moneyIn(h, 6000, '2026-11-20');
  moneyIn(h, 10000, '2026-11-27');
  sum = c.homeSummary('2026-11-29');
  check('money beyond the amount becomes next month\'s buffer', sum.covered && sum.ready === 8000 && sum.buffer === 1600);

  // Sending on the 1st counts for December, on time.
  const sent = c.sendHome(8000, '2026-12-01');
  check('money sent on the 1st is for that month', sent.month === '2026-12');
  const out = s().transactions.find(entry => entry.id === sent.transactionId);
  check('sending home is money out of the home box', Boolean(out) && out.type === 'expense' && out.envelopeId === 'family' && out.amount === 8000);
  sum = c.homeSummary('2026-12-01');
  check('after sending, the next 1st is in front of you', sum.dueDate === '2027-01-01');
  check('the buffer is now this month\'s start', sum.ready === 1600 && sum.buffer === 0);
  check('December went home on time', sum.months.length === 1 && sum.months[0].onTime === true && sum.onTimeCount === 1);
  c.deleteTransaction(out.id);
  check('deleting the money out also undoes the sending', c.homeSummary('2026-12-01').dueMonth === '2026-12' && !s().home.moves.some(move => move.kind === 'sent'));
  const again = c.sendHome(8000, '2026-12-01');
  c.removeHomeEntry('move', again.id);
  check('removing it on Home also removes the money out', !s().transactions.some(entry => entry.homeMoveId === again.id));
}

{
  // Starting now: send what is ready on the first 1st, then the full amount.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000 }, '2026-11-17');
  moneyIn(h, 3720, '2026-11-21');
  moneyIn(h, 3720, '2026-11-28');
  let sum = c.homeSummary('2026-12-01');
  check('on the first 1st, what was saved since starting is ready', sum.dueDate === '2026-12-01' && sum.ready === 4464);
  const part = c.sendHome(4464, '2026-12-01', true);
  check('sending less and ticking "all for this month" closes the month', part.closesMonth === true);
  sum = c.homeSummary('2026-12-02');
  check('then the full amount for the next 1st is the goal', sum.dueDate === '2027-01-01' && sum.need === 8000 && sum.ready === 0);
  check('the month shows what was sent, honestly', sum.months[0].sent === 4464 && sum.months[0].onTime === false && sum.months[0].partial === true);
  moneyIn(h, 14880, '2026-12-20');
  sum = c.homeSummary('2026-12-21');
  check('December money goes to January, not to finishing December', sum.ready === 8000 && sum.buffer === 928);

  // Without the tick, the month stays open for the rest.
  const h2 = load();
  const c2 = h2.ctx;
  c2.setHomeSettings({ target: 8000 }, '2026-11-17');
  moneyIn(h2, 3720, '2026-11-21');
  c2.sendHome(2000, '2026-12-01', false);
  check('without the tick, the rest is still due this month', c2.homeSummary('2026-12-02').dueMonth === '2026-12' && c2.homeSummary('2026-12-02').need === 6000);
  const full = c2.sendHome(8000, '2027-01-01', true);
  check('the tick does nothing when the full amount is sent', full.closesMonth !== true);
}

{
  // Moving money between boxes: nothing earned or spent, and Home follows its box.
  const h = load();
  const c = h.ctx;
  h.api.state.settings.boxesSince = '2026-11-01';
  c.setHomeSettings({ target: 7100 }, '2026-11-17');
  moneyIn(h, 2500, '2026-11-18');
  h.api.state.transactions.push({ id: 'ob', type: 'expense', amount: 600, date: '2026-11-18', envelopeId: 'debt', note: 'Paid back' });
  const total = () => Object.values(c.envelopeMetrics('2026-11-20')).reduce((sum, m) => sum + m.balance, 0);
  const before = total();
  check('a move needs two different boxes and an amount', c.moveBetweenBoxes('family', 'family', 100, '2026-11-20') === null && c.moveBetweenBoxes('family', 'personal', 0, '2026-11-20') === null);
  c.moveBetweenBoxes('family', 'debt', 225, '2026-11-20');
  c.moveBetweenBoxes('family', 'personal', 700, '2026-11-20');
  const m = c.envelopeMetrics('2026-11-20');
  check('the boxes change', m.family.balance === 575 && m.debt.balance === 0 && m.personal.balance === 1200);
  check('the total does not', total() === before);
  check('a move is not money in or money spent', m.personal.funded === 500 && m.family.spent === 0);
  check('Home shows what is really left for home', c.homeSummary('2026-11-20').ready === 575);
  check('and lists the moves', c.homeActivity().filter(item => item.type === 'boxmove').length === 2);
  const back = c.moveBetweenBoxes('personal', 'family', 100, '2026-11-21');
  check('moving money back into home adds to it', c.homeSummary('2026-11-21').ready === 675);
  c.deleteTransaction(back.id);
  check('undoing a move puts it back', c.homeSummary('2026-11-21').ready === 575);
  check('next month carries the moved amounts', c.envelopeMetrics('2026-12-02').family.balance === 575);
  // The moves are dated November: look at November, whatever today's month is.
  c.setSelectedMonth('2026-11');
  c.renderTransactions();
  check('the money list shows a move with Undo', h.getEl('#transactionRows').innerHTML.includes('Moved between boxes') && h.getEl('#transactionRows').innerHTML.includes('>Undo<'));
}

{
  // Home bills paid with money already set aside come out of what is ready.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 7100 }, '2026-11-18');
  moneyIn(h, 2500, '2026-11-18');
  check('home share is ready', c.homeSummary('2026-11-18').ready === 1500);
  h.api.state.bills = [{ id: 'wifi', name: 'Wi-Fi (last month)', amount: 400, dueDate: '2026-11-18', envelopeId: 'family', monthly: false, priority: 'earn' }];
  c.markBillPaid('wifi|once');
  const s = c.homeSummary('2026-11-18');
  check('a home bill paid from home money lowers what is ready', s.ready === 1100);
  check('it shows on Home, to change in Money out', c.homeActivity().some(item => item.type === 'spent' && item.fixedWhere === 'Money out'));
  c.sendHome(1100, '2026-12-01', true);
  check('sending home is not counted twice', c.homeSummary('2026-12-02').balance === 0);
}

{
  // Bills paid from the home box out of the same money are not counted twice.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000 }, '2026-11-17');
  const payment = { id: 'bill-pay', type: 'expense', amount: 500, date: '2026-11-20', envelopeId: 'family', note: 'Electricity', fromIncomeId: 'inc-x' };
  h.api.state.transactions.push(payment, { id: 'inc-x', type: 'income', amount: 5500, date: '2026-11-20', source: 'Work', allocations: c.combineAllocations([payment], 5000) });
  check('only the split part of the home box goes to Home', c.homeSummary('2026-11-21').ready === 3000);
}

{
  // A month sent late, and in two parts, is recorded honestly.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000 }, '2026-12-02');
  check('set up by the 3rd, this month counts', h.api.state.home.since === '2026-12');
  c.addHomeMove('aside', 8000, '2026-12-02');
  c.sendHome(5000, '2026-12-02');
  let sum = c.homeSummary('2026-12-10');
  check('a part sent leaves the rest due this month', sum.dueMonth === '2026-12' && sum.need === 3000 && sum.ready === 3000);
  c.sendHome(3000, '2026-12-10');
  sum = c.homeSummary('2026-12-10');
  check('sent in full but after the 3rd is not on time', sum.months[0].sent === 8000 && sum.months[0].onTime === false);
  sum = c.homeSummary('2027-01-05');
  check('a month with nothing sent shows as not sent, and the next one moves on', sum.months.length === 2 && sum.months[1].sent === 0 && sum.dueMonth === '2027-01');
}

{
  // Hours: this week, and toward the next paycheck (paid every 40 hours).
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000, weeklyHours: 27, blockHours: 40, rate: 90 }, '2026-11-17');
  c.addHomeHours(6, '2026-11-16');   // Monday
  c.addHomeHours(5.5, '2026-11-17');
  c.addHomeHours(8, '2026-11-15');   // the Sunday before: last week
  check('a day cannot have more than 24 hours', c.addHomeHours(30, '2026-11-17') === null);
  let sum = c.homeSummary('2026-11-18');
  check('the week starts on Monday', sum.weekHours === 11.5 && sum.weekHoursLeft === 15.5);
  check('all hours count toward the next paycheck', sum.blockDone === 19.5 && sum.blockValue === 1755);
  c.addHomeHours(24, '2026-11-18');
  moneyIn(h, 3600, '2026-11-19', true);
  sum = c.homeSummary('2026-11-19');
  check('a paycheck closes a block and the extra hours carry over', sum.blockDone === 3.5);
  check('home alone needs this many hours a week', sum.homeHoursPerWeek === Math.ceil(8000 / (90 * 4.33)));
}

{
  // With no rate typed, the rate comes from the last paycheck.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000, blockHours: 40 }, '2026-11-17');
  moneyIn(h, 3720, '2026-11-20', true);
  check('the hourly rate is learned from a paycheck', c.homeRate() === 93);
}

{
  // Pay back waits for home.
  const h = load();
  const c = h.ctx;
  c.addPaybackItems(c.parsePaybackLines('Amine 300\nSara 600'));
  c.renderPayback();
  check('with no home amount, Pay back shows the next person', h.getEl('#paybackNext').innerHTML.startsWith('Next:'));
  c.setHomeSettings({ target: 8000 }, h.api.today());
  c.renderPayback();
  check('while home is not ready, home comes first', h.getEl('#paybackNext').innerHTML.startsWith('Home first') && h.getEl('#paybackNext').innerHTML.includes('Amine'));
  c.addHomeMove('aside', 8000, h.api.today());
  c.renderPayback();
  check('once home is ready, the next person is back', h.getEl('#paybackNext').innerHTML.startsWith('Next:'));
}

{
  // Removing a mistake, and old or messy saved data.
  const h = load();
  const c = h.ctx;
  c.setHomeSettings({ target: 8000 }, '2026-11-17');
  const move = c.addHomeMove('aside', 500, '2026-11-18');
  check('a wrong entry can be removed', c.removeHomeEntry('move', move.id) && c.homeSummary('2026-11-18').ready === 0);
  const old = load({ settings: { envelopes: [] }, transactions: [] });
  check('a backup from before Home loads with Home off', old.api.state.home.target === 0 && old.api.state.home.blockHours === 40);
  const messy = load({ settings: { envelopes: [] }, transactions: [], home: { target: '8000', hours: [{ date: '2026-11-17', hours: '6' }, { date: 'bad', hours: 3 }], moves: [{ date: '2026-11-17', kind: 'aside', amount: '700' }, { date: '2026-11-17', kind: 'other', amount: 5 }] } });
  const home = messy.api.state.home;
  check('messy saved home data is cleaned on load', home.target === 8000 && home.hours.length === 1 && home.hours[0].hours === 6 && home.moves.length === 1 && home.moves[0].month === '2026-11');
}

{
  const h = load();
  h.ctx.showTab('day');
  h.ctx.selectTab('home');
  check('the Home page opens', h.activePages().join() === 'home');
  check('the Month tab stays lit inside it', h.litTab() === 'month');
}

done();
