const get = id => document.getElementById(id);
const steps = [
  ['Lost reply', 'Create ticket A', 'All three providers committed the ticket. None of the callers received its receipt.'],
  ['Retry', 'Repeat A with the same title', 'Blind retry creates a duplicate. The native key returns the original receipt. ONCE stops another write but cannot confirm the first one.'],
  ['Edit', 'Reuse A with a different title', 'The changed title conflicts with the original request. Blind retry creates an unwanted ticket. Both protected strategies reject the change.'],
  ['New intent', 'Create ticket B with the original title', 'Two tickets were intended. All strategies accept B. Blind retry has two extra tickets. ONCE still lacks a receipt for A.'],
];
const names = { blind: 'Blind retry', native: 'Native key model', once: 'ONCE' };

async function start() {
  const response = await fetch('./outcomes.json');
  if (!response.ok) throw new Error('Trace unavailable');
  const outcomes = await response.json();
  const trace = steps.map(([label, request], step) => ({
    request,
    results: Object.entries(names).map(([key, strategy]) => ({
      strategy, outcome: outcomes[key][step],
      calls: key === 'once' ? (step === 3 ? 2 : 1) : step + 1,
      tickets: key === 'blind' ? step + 1 : (step === 3 ? 2 : 1),
    })),
  }));
  let current = 0;
  function show(i) {
    current = i;
    for (const [n, button] of Array.from(get('steps').children).entries()) {
      button.setAttribute('aria-pressed', String(n === i));
    }
    get('stage').textContent = 'REQUEST ' + (i + 1) + ' / 4';
    get('title').textContent = steps[i][1];
    get('note').textContent = steps[i][2];
    get('cards').replaceChildren(...trace[i].results.map(row => {
      const card = document.createElement('article');
      const add = (tag, value) => {
        const item = document.createElement(tag);
        item.textContent = value;
        card.append(item);
      };
      add('h3', row.strategy);
      add('b', row.tickets + (row.tickets === 1 ? ' ticket' : ' tickets'));
      if (row.tickets > (i === 3 ? 2 : 1)) card.className = 'bad';
      add('span', row.calls + (row.calls === 1 ? ' provider call' : ' provider calls'));
      add('code', row.outcome.startsWith('ticket-') ? 'Receipt ' + row.outcome : row.outcome.toUpperCase());
      return card;
    }));
    get('next').textContent = i === 3 ? 'Restart replay' : 'Next request';
  }
  steps.forEach(([label], i) => {
    const button = document.createElement('button');
    button.textContent = (i + 1) + '. ' + label;
    button.onclick = () => show(i);
    get('steps').append(button);
  });
  show(0);
  get('next').onclick = () => show((current + 1) % 4);
  get('next').hidden = false;
  const data = { fixture: 'synthetic ticket replay', sdk: '0.1.25', trace };
  get('download').href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  get('download').hidden = false;
}
start().catch(() => { get('stage').textContent = 'Trace unavailable. Reload or use the reproduction link below.'; });
