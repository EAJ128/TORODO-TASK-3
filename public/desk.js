// Front-desk day sheet. Talks to the API in docs/desk-rules.md (section D6).
import { formatHour, formatRupees } from './format.js';

const $ = (id) => document.getElementById(id);
const els = {
  pick: $('pick'), venue: $('venue'), date: $('date'), print: $('print'), title: $('title'), status: $('status'),
  totals: $('totals'), thead: document.querySelector('#sheet thead'), tbody: document.querySelector('#sheet tbody'),
  payDialog: $('pay-dialog'), payForm: $('pay-form'), paySummary: $('pay-summary'), payAmount: $('pay-amount'),
  payError: $('pay-error'), payCancel: $('pay-cancel'),
};
let paying = null;

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.error?.message || `Request failed (${res.status})`);
  return data;
}

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined) node.append(c);
  return node;
};

function renderTotals(t) {
  const items = [
    ['Bookings', t.bookings], ['Arrived', t.arrived], ['No-show', t.noShow],
    ['Value', formatRupees(t.amountPaise)], ['Paid', formatRupees(t.paidPaise)], ['Still due', formatRupees(t.duePaise)],
  ];
  els.totals.replaceChildren(...items.map(([label, value]) => el('div', {}, label, el('strong', {}, String(value)))));
}

const SOURCE_LABEL = { online: 'online', register: 'register', desk: 'desk' };
const CHECKIN_LABEL = { arrived: 'Arrived', no_show: 'No-show' };

function bookingCell(b) {
  const button = (label, onclick) => el('button', { type: 'button', onclick }, label);
  return el('div', { class: 'booking' },
    el('span', { class: 'who' }, b.name),
    el('span', {}, `Phone ending ${b.phoneLast4}`),
    el('span', {}, el('span', { class: `badge ${b.source}` }, SOURCE_LABEL[b.source])),
    el('span', { class: 'money' },
      `${formatRupees(b.amountPaise)} · paid ${formatRupees(b.paidPaise)} · `,
      el('span', { class: 'due' }, `due ${formatRupees(b.duePaise)}`)),
    el('span', { class: `checkin ${b.checkin ?? ''}` }, b.checkin ? CHECKIN_LABEL[b.checkin] : 'Not checked in'),
    el('span', { class: 'cell-actions' },
      button('Arrived', () => checkin(b, 'arrived')),
      button('No-show', () => checkin(b, 'no_show')),
      b.checkin ? button('Undo', () => checkin(b, null)) : null,
      b.duePaise > 0 ? button('Take payment', () => openPayment(b)) : null),
  );
}

function renderSheet(day) {
  els.title.textContent = `${day.venue.name} - ${day.weekday} ${day.date}`;
  renderTotals(day.totals);
  if (day.closed) {
    els.status.textContent = 'The venue is closed on this day.';
    els.thead.replaceChildren();
    els.tbody.replaceChildren();
    return;
  }
  els.status.textContent = '';
  els.thead.replaceChildren(el('tr', {},
    el('th', { class: 'time', scope: 'col' }, 'Time'),
    ...day.pitches.map((p) => el('th', { scope: 'col' }, p.label))));
  els.tbody.replaceChildren(...day.rows.map((row) => el('tr', {},
    el('th', { class: 'time', scope: 'row' }, `${formatHour(row.start)} - ${formatHour(row.end)}`),
    ...row.cells.map((b) => (b ? el('td', {}, bookingCell(b)) : el('td', { class: 'free' }, 'free'))))));
}

function clearSheet() {
  els.title.textContent = 'Day sheet';
  els.totals.replaceChildren();
  els.thead.replaceChildren();
  els.tbody.replaceChildren();
}

async function loadDay() {
  const params = new URLSearchParams({ venue: els.venue.value, date: els.date.value });
  history.replaceState(null, '', `?${params}`);
  els.status.textContent = 'Loading...';
  try {
    renderSheet(await api('GET', `/api/desk/day?${params}`));
  } catch (err) {
    clearSheet();
    els.status.textContent = err.message;
  }
}

async function checkin(b, status) {
  let message = '';
  try {
    await api('POST', `/api/desk/bookings/${b.id}/checkin`, { status });
  } catch (err) {
    message = err.message;
  }
  await loadDay();
  if (message) els.status.textContent = message;
}

function openPayment(b) {
  paying = b;
  els.paySummary.textContent = `${b.name}: ${formatRupees(b.duePaise)} due`;
  els.payAmount.value = String(b.duePaise / 100);
  els.payAmount.step = '0.01';
  els.payAmount.min = '0.01';
  els.payError.textContent = '';
  els.payDialog.showModal();
}

els.payForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const amountPaise = Math.round(Number(els.payAmount.value) * 100);
  const method = els.payForm.elements.method.value;
  try {
    await api('POST', `/api/desk/bookings/${paying.id}/payments`, { amountPaise, method });
    els.payDialog.close();
    await loadDay();
  } catch (err) {
    els.payError.textContent = err.message;
  }
});
els.payCancel.addEventListener('click', () => els.payDialog.close());
els.pick.addEventListener('submit', (event) => { event.preventDefault(); loadDay(); });
els.print.addEventListener('click', () => window.print());

const { venues } = await api('GET', '/api/venues');
for (const v of venues) els.venue.append(el('option', { value: v.id }, v.name));
const params = new URLSearchParams(location.search);
els.venue.value = params.get('venue') || 'VN';
els.date.value = params.get('date') || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
loadDay();
