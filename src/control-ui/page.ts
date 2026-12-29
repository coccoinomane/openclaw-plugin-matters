import type { Matter } from '../model.js';
type Host = {
  connection: { canRead: boolean; canWrite: boolean; connected: boolean };
  agents: { selectedId: string | null; defaultId: string | null; rows: readonly { id: string }[] };
  request: <T>(method: string, params: Record<string, unknown>) => Promise<T>;
  subscribe: (fn: () => void) => () => void;
  ui: {
    registerPage: (p: { id: string; label: string; mount: typeof mount }) => () => void;
    registerNavigation: (n: {
      id: string;
      label: string;
      page: { id: string };
      icon: string;
    }) => () => void;
  };
  dock?: {
    openSession: (args: {
      sessionKey: string;
      agentId: string;
      label: string;
      context: { page: string; title: string; detail: Record<string, string> };
    }) => void;
  };
  sessions: {
    create: (params: {
      agentId: string;
      label: string;
      surface: 'plugin-dock';
    }) => Promise<string | null>;
  };
};
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  ...children: (Node | string)[]
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.append(...children);
  return node;
}
function button(label: string, fn: () => void, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function select(
  label: string,
  options: [string, string][],
  value: string,
  fn: (v: string) => void,
) {
  const s = el('select');
  s.setAttribute('aria-label', label);
  for (const [v, t] of options) s.add(new Option(t, v));
  s.value = value;
  s.onchange = () => fn(s.value);
  return s;
}
function field(label: string, value = '', type = 'text', required = false) {
  const input = type === 'textarea' ? el('textarea') : el('input');
  if (input instanceof HTMLInputElement) input.type = type;
  input.value = value;
  input.required = required;
  return { input, node: el('label', '', label, input) };
}
const fmt = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
type PageContext = { host: Host; signal: AbortSignal; props: Readonly<Record<string, string>> };
function mount(container: HTMLElement, { host, signal, props }: PageContext) {
  const root = el('section', 'matters-page');
  container.append(root);
  let collapsed = false;
  const widthKey = 'openclaw.matters.sidebarWidth';
  const defaultWidth = 340;
  let preferredWidth = defaultWidth;
  try {
    const saved = Number(localStorage.getItem(widthKey));
    if (Number.isInteger(saved) && saved >= 280 && saved <= 560) preferredWidth = saved;
  } catch { /* Browser storage is optional. */ }
  let resizeObserver: ResizeObserver | undefined;
  let route = props;
  let requested = props.matter;
  let agent = props.workspace || host.agents.selectedId || host.agents.defaultId || '',
    items: Matter[] = [],
    today = '',
    status = 'open',
    tag = '',
    filtersOpen = false,
    filter = '',
    query = '',
    sort = 'priority',
    selected = '',
    detail = false,
    busy = false,
    editing = false,
    loaded = false,
    error = '',
    generation = 0;
  const chats = new Map<string, string>();
  const state = () =>
    [host.connection.connected, host.connection.canRead, host.connection.canWrite].join();
  let access = state();
  function reset() {
    query = tag = filter = selected = '';
    filtersOpen = false;
    detail = false;
  }
  async function reload() {
    const token = ++generation;
    error = '';
    loaded = false;
    items = [];
    editing = false;
    render();
    if (!agent || !host.connection.canRead || !host.connection.connected) return;
    try {
      const data = await host.request<{ today: string; matters: Matter[] }>('matters.list', {
        agentId: agent,
      });
      if (signal.aborted || token !== generation) return;
      items = data.matters;
      if (requested) {
        const linked = items.find((m) => m.id === requested);
        if (linked) {
          status = linked.status;
          selected = linked.id;
          detail = true;
          requested = '';
        }
      }
      today = data.today;
      loaded = true;
    } catch (e) {
      if (token !== generation || signal.aborted) return;
      error = String(e);
    }
    render();
  }
  const stop = host.subscribe(() => {
    if (signal.aborted) return;
    if (access !== state()) {
      access = state();
      if (editing && host.connection.canRead && host.connection.canWrite) return;
      busy = false;
      void reload();
    } else if (!agent && host.agents.defaultId) {
      agent = host.agents.defaultId;
      void reload();
    }
  });
  function relative(d: string) {
    const days = (Date.parse(d) - Date.parse(today)) / 86400000;
    return days === 0
      ? 'today'
      : days === 1
        ? 'tomorrow'
        : days === -1
          ? 'yesterday'
          : Math.abs(days) < 7
            ? days < 0
              ? -days + 'd ago'
              : 'in ' + days + 'd'
            : fmt(d);
  }
  function priority(m: Matter) {
    return [m.due_on, m.review_on].filter(Boolean).sort()[0] || '9999-99-99';
  }
  function render() {
    resizeObserver?.disconnect();
    const title = el('h1', 'plugin-page-title', 'Matters');
    const heading = el('div', 'mt-heading', title);
    const head = el('header', 'mt-head', heading);
    root.replaceChildren(head);
    const agents = [...new Set([agent, ...host.agents.rows.map((a) => a.id)].filter(Boolean))];
    head.append(
      select(
        'Workspace',
        agents.map((a) => [a, 'Workspace: ' + a]),
        agent,
        (v) => {
          requested = '';
          agent = v;
          reset();
          status = 'open';
          void reload();
        },
      ),
    );
    if (!host.connection.connected || !host.connection.canRead || !agent) {
      root.append(
        el(
          'p',
          '',
          !host.connection.connected
            ? 'Waiting for the Gateway…'
            : !host.connection.canRead
              ? 'You need read access to view matters.'
              : 'Select an agent workspace.',
        ),
      );
      return;
    }
    const refresh = button('↻', reload, 'mt-icon');
    refresh.title = 'Refresh';
    refresh.setAttribute('aria-label', refresh.title);
    heading.append(refresh);
    if (!loaded) {
      root.append(el('p', error ? 'mt-error' : '', error || 'Loading matters…'));
      return;
    }
    if (requested) {
      root.append(
        el('p', 'mt-error', 'Matter “' + requested + '” not found in ' + agent + '.'),
        button('View all matters', () => {
          requested = '';
          render();
        }),
      );
      return;
    }
    const writable = host.connection.canWrite;
    if (writable)
      head.append(
        button(
          '+ New matter',
          () => {
            detail = true;
            editor('add');
          },
          'mt-primary',
        ),
      );
    else head.append(el('small', '', 'Read only'));
    const layout = el('div', 'mt-layout'),
      left = el('aside', 'mt-left'),
      right = el('article', 'mt-right'),
      list = el('div', 'mt-list');
    root.append(layout);
    left.setAttribute('aria-label', 'Matter list');
    const collapse = button('', () => {
      collapsed = !collapsed;
      updateSidebar();
    }, 'mt-icon mt-collapse');
    function updateSidebar() {
      layout.classList.toggle('mt-collapsed', collapsed);
      collapse.title = collapsed ? 'Show matter list' : 'Hide matter list';
      collapse.setAttribute('aria-label', collapse.title);
      collapse.setAttribute('aria-expanded', String(!collapsed));
    }
    updateSidebar();
    const divider = el('div', 'mt-divider');
    divider.tabIndex = 0;
    divider.role = 'separator';
    divider.title = 'Drag to resize · Double-click to reset';
    divider.setAttribute('aria-label', 'Matter list width');
    divider.setAttribute('aria-orientation', 'vertical');
    divider.setAttribute('aria-valuemin', '280');
    layout.append(collapse, left, divider, right);
    const maxWidth = () => Math.min(560, Math.max(340, layout.clientWidth - 410));
    const limit = (width: number) => Math.round(Math.max(280, Math.min(maxWidth(), width)));
    function size(width: number) {
      const value = limit(width);
      layout.style.setProperty('--mt-sidebar', value + 'px');
      divider.setAttribute('aria-valuemax', String(maxWidth()));
      divider.setAttribute('aria-valuenow', String(value));
      divider.setAttribute('aria-valuetext', value + ' pixels');
    }
    function remember(width: number) {
      preferredWidth = limit(width);
      size(preferredWidth);
      try { localStorage.setItem(widthKey, String(preferredWidth)); } catch { /* Session only. */ }
    }
    size(preferredWidth);
    resizeObserver = new ResizeObserver(() => size(preferredWidth));
    resizeObserver.observe(layout);
    let drag: { id: number; x: number; width: number } | undefined;
    divider.onpointerdown = (event) => {
      if (event.button !== 0 || !event.isPrimary || drag) return;
      divider.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, width: left.offsetWidth };
      layout.classList.add('mt-resizing');
    };
    divider.onpointermove = (event) => {
      if (drag?.id === event.pointerId) size(drag.width + event.clientX - drag.x);
    };
    divider.onpointerup = (event) => {
      if (drag?.id === event.pointerId && drag.x !== event.clientX)
        remember(drag.width + event.clientX - drag.x);
    };
    divider.onlostpointercapture = (event) => {
      if (drag?.id !== event.pointerId) return;
      drag = undefined;
      layout.classList.remove('mt-resizing');
      size(preferredWidth);
    };
    divider.ondblclick = () => remember(defaultWidth);
    divider.onkeydown = (event) => {
      const step = event.shiftKey ? 40 : 10;
      const widths: Record<string, number> = {
        ArrowLeft: left.offsetWidth - step, ArrowRight: left.offsetWidth + step,
        Home: 280, End: maxWidth(), Enter: defaultWidth,
      };
      if (!Object.hasOwn(widths, event.key)) return;
      event.preventDefault();
      remember(widths[event.key]);
    };
    const tabs = el('div', 'mt-tabs');
    for (const s of ['open', 'closed']) {
      const b = button(
        (s === 'open' ? 'Open' : 'Closed') + '  ' + items.filter((m) => m.status === s).length,
        () => {
          status = s;
          reset();
          render();
        },
      );
      b.setAttribute('aria-pressed', String(status === s));
      tabs.append(b);
    }
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Search matters';
    search.setAttribute('aria-label', 'Search matters');
    search.value = query;
    search.oninput = () => {
      query = search.value;
      selected = '';
      draw();
    };
    const filters = el('div', 'mt-filters');
    const toggle = button(
      '',
      () => {
        filtersOpen = !filtersOpen;
        syncFilters();
      },
      'mt-toggle',
    );
    function syncFilters() {
      filters.hidden = !filtersOpen;
      toggle.setAttribute('aria-expanded', String(filtersOpen));
      const count =
        Number(!!tag) +
        Number(!!filter) +
        Number(sort === 'created' || (status === 'open' && sort === 'updated'));
      toggle.textContent = 'Filters' + (count ? ' (' + count + ')' : '');
      toggle.title = 'Filter and sort matters';
    }
    const tags = [...new Set(items.filter((m) => m.status === status).flatMap((m) => m.tags))].sort(
      (a, b) => a.localeCompare(b),
    );
    if (tag && !tags.includes(tag)) tags.unshift(tag);
    function control(input: HTMLSelectElement) {
      filters.append(el('label', '', el('span', '', input.getAttribute('aria-label')!), input));
    }
    control(
      select('Tag', [['', 'All tags'], ...tags.map((t): [string, string] => [t, t])], tag, (v) => {
        tag = v;
        selected = '';
        draw();
      }),
    );
    if (status === 'open')
      control(
        select(
          'Schedule',
          [
            ['', 'All open matters'],
            ['due_on', 'Due by today'],
            ['review_on', 'Review by today'],
            ['waiting_for', 'Waiting'],
          ],
          filter,
          (v) => {
            filter = v;
            selected = '';
            draw();
          },
        ),
      );
    control(
      select(
        'Sort by',
        [
          ...(status === 'open' ? [['priority', 'Next date'] as [string, string]] : []),
          ['updated', 'Updated'],
          ['created', 'Created'],
        ],
        status === 'closed' && sort === 'priority' ? 'updated' : sort,
        (v) => {
          sort = v;
          draw();
        },
      ),
    );
    left.append(head, tabs, el('div', 'mt-tools', search, toggle), filters, list);
    function draw() {
      syncFilters();
      editing = false;
      const visible = items
        .filter(
          (m) =>
            m.status === status &&
            (!tag || m.tags.includes(tag)) &&
            (!filter ||
              (filter === 'waiting_for'
                ? m.waiting_for
                : m[filter as 'due_on' | 'review_on'] &&
                  m[filter as 'due_on' | 'review_on']! <= today)) &&
            [
              m.id,
              m.title,
              m.summary,
              m.next_action,
              m.waiting_for,
              m.closed_reason,
              ...m.notes.map((n) => n.text),
              ...m.sources.flatMap((s) => [s.label, s.url]),
            ]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        )
        .sort((a, b) =>
          sort === 'created'
            ? Date.parse(b.created_at) - Date.parse(a.created_at)
            : (sort === 'priority' ? priority(a).localeCompare(priority(b)) : 0) ||
              b.updated_at.localeCompare(a.updated_at),
        );
      const current = visible.find((m) => m.id === selected) || visible[0];
      selected = current?.id || '';
      if (!current) detail = false;
      layout.classList.toggle('mt-detail', detail);
      list.replaceChildren();
      right.replaceChildren();
      if (!current) {
        const active = query || tag || filter;
        list.append(
          el(
            'p',
            'mt-empty',
            active
              ? 'No matching matters.'
              : status === 'closed'
                ? 'No closed matters yet.'
                : 'No open matters.',
          ),
        );
        if (active)
          list.append(
            button(
              query && (tag || filter)
                ? 'Clear search and filters'
                : query
                  ? 'Clear search'
                  : 'Clear filters',
              () => {
                reset();
                render();
              },
            ),
          );
        right.append(
          el(
            'p',
            'mt-empty',
            active
              ? 'Try another search or clear the filter.'
              : status === 'closed'
                ? 'Closed matters keep their notes and sources here.'
                : writable
                  ? 'Choose New matter to track a decision or commitment.'
                  : 'Nothing to review.',
          ),
        );
        return;
      }
      for (const m of visible) {
        const row = button(
          '',
          () => {
            selected = m.id;
            detail = true;
            draw();
            right.scrollTop = 0;
            right.focus();
          },
          'mt-row',
        );
        row.setAttribute('aria-current', String(m === current));
        const date = priority(m);
        const meta = el('small');
        meta.append(
          date === '9999-99-99'
            ? (sort === 'created' ? 'Created ' : 'Updated ') +
                fmt((sort === 'created' ? m.created_at : m.updated_at).slice(0, 10))
            : el(
                'span',
                date < today ? 'mt-error' : '',
                (date === m.due_on ? 'Due ' : 'Review ') + relative(date),
              ),
        );
        row.append(
          el('strong', '', m.title),
          el(
            'span',
            'mt-preview',
            m.closed_reason ||
              m.next_action ||
              (m.waiting_for ? 'Waiting for ' + m.waiting_for : m.summary),
          ),
          meta,
        );
        list.append(row);
      }
      right.tabIndex = -1;
      right.scrollTop = 0;
      const m = current;
      const back = button(
        '← Back to list',
        () => {
          detail = false;
          draw();
        },
        'mt-back',
      );
      const actions = el(
        'div',
        'mt-actions',
        back,
        el('span', 'mt-status', status === 'open' ? 'Open' : 'Closed'),
        el('span', 'mt-spacer'),
      );
      if (writable) {
        if (host.dock)
          actions.append(
            button('Chat', async () => {
              const token = generation,
                key = agent + ':' + m.id;
              if (busy) return;
              busy = true;
              try {
                const sessionKey =
                  chats.get(key) ||
                  (await host.sessions.create({
                    agentId: agent,
                    label: m.title.slice(0, 80),
                    surface: 'plugin-dock',
                  }));
                if (signal.aborted || token !== generation || !sessionKey) return;
                chats.set(key, sessionKey);
                if (selected === m.id)
                  host.dock?.openSession({
                    sessionKey,
                    agentId: agent,
                    label: 'Matters',
                    context: {
                      page: 'Matters',
                      title: m.title.slice(0, 80),
                      detail: { id: m.id, revision: String(m.revision), workspace: agent },
                    },
                  });
              } catch (e) {
                if (token === generation) right.append(el('p', 'mt-error', String(e)));
              } finally {
                busy = false;
              }
            }),
          );
        for (const op of ['update', 'note', status === 'open' ? 'close' : 'reopen'])
          actions.append(
            button(
              (
                { update: 'Edit', note: 'Add note', close: 'Close', reopen: 'Reopen' } as Record<
                  string,
                  string
                >
              )[op],
              () => editor(op, m),
            ),
          );
      }
      right.append(actions, el('h2', '', m.title), el('p', 'mt-copy', m.summary));
      const info = el('dl');
      for (const [k, v] of [
        ['Resolution', m.closed_reason],
        ['Next action', m.next_action],
        ['Waiting for', m.waiting_for],
        ['Review', m.review_on],
        ['Deadline', m.due_on],
      ])
        if (v) {
          const date = k === 'Review' || k === 'Deadline';
          info.append(
            el('dt', '', k!),
            el(
              'dd',
              date && v < today ? 'mt-error' : '',
              date ? fmt(v) + (relative(v) !== fmt(v) ? ' · ' + relative(v) : '') : v,
            ),
          );
        }
      if (info.childNodes.length) right.append(info);
      right.append(el('h3', '', 'Sources'));
      for (const s of m.sources) {
        const link = el('a', '', s.label + ' ↗');
        if (s.url) {
          link.href = s.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
        right.append(
          el('div', 'mt-line', s.url ? link : s.label, el('small', '', s.date ? fmt(s.date) : '')),
        );
      }
      right.append(el('h3', '', 'Notes'));
      if (!m.notes.length) right.append(el('small', '', 'No notes yet.'));
      for (const n of m.notes.toReversed().sort((a, b) => b.date.localeCompare(a.date)))
        right.append(
          el('div', 'mt-line', el('span', 'mt-copy', n.text), el('small', '', fmt(n.date))),
        );
      right.append(
        el(
          'footer',
          '',
          m.id + ' · Revision ' + m.revision + ' · ' + m.updated_by.source,
          el('br'),
          'Created ' +
            new Date(m.created_at).toLocaleString() +
            ' · Updated ' +
            new Date(m.updated_at).toLocaleString(),
        ),
      );
    }
    draw();
    function editor(op: string, m?: Matter) {
      editing = true;
      layout.classList.add('mt-detail');
      const form = el('form');
      const alert = el('p', 'mt-error');
      alert.role = 'alert';
      const submit = el(
        'button',
        'mt-primary',
        (
          {
            add: 'Create matter',
            update: 'Save changes',
            note: 'Save note',
            close: 'Close matter',
            reopen: 'Reopen matter',
          } as Record<string, string>
        )[op],
      );
      const cancel = button('Cancel', () => {
        editing = false;
        detail = !!m;
        render();
      });
      const controls = el('div', 'mt-actions', cancel, submit);
      form.append(
        el(
          'h2',
          '',
          (
            {
              add: 'New matter',
              update: 'Edit matter',
              note: 'Add note',
              close: 'Close matter',
              reopen: 'Reopen matter',
            } as Record<string, string>
          )[op],
        ),
      );
      if (m) form.append(el('strong', '', m.title));
      const fields = new Map<string, HTMLInputElement | HTMLTextAreaElement>();
      function add(
        k: string,
        label: string,
        v = '',
        type = 'text',
        required = false,
        parent: HTMLElement = form,
      ) {
        const f = field(label, v, type, required);
        parent.append(f.node);
        fields.set(k, f.input);
      }
      const sources = new Map<HTMLElement, () => Record<string, string>>();
      if (op === 'note') {
        add('text', 'Note', '', 'textarea', true);
        add('date', 'Date', today, 'date', true);
      } else if (op === 'close') {
        form.append(el('p', '', 'Closing clears actions, waits, review dates and deadlines.'));
        add('reason', 'Resolution', '', 'textarea', true);
      } else if (op === 'reopen')
        form.append(
          el('p', '', 'The previous resolution will be saved as a note: ' + m?.closed_reason),
        );
      else {
        add('title', 'Title', m?.title, 'text', true);
        add('summary', 'Summary', m?.summary, 'textarea', true);
        add('tags', 'Tags (one per line)', m?.tags.join('\n'), 'textarea');
        if (m?.status !== 'closed') {
          add('next_action', 'Next action', m?.next_action || '');
          add('waiting_for', 'Waiting for', m?.waiting_for || '');
          const dates = el('div', 'mt-dates');
          form.append(dates);
          add('review_on', 'Review date', m?.review_on || '', 'date', false, dates);
          add('due_on', 'Confirmed deadline', m?.due_on || '', 'date', false, dates);
        }
        const group = el('div');
        function source(s?: Matter['sources'][number]) {
          const label = field('Source label', s?.label, 'text', true),
            url = field('Link', s?.url, 'url'),
            date = field('Date', s?.date, 'date');
          const row = el('div', 'mt-source', label.node, url.node, date.node);
          row.append(
            button('Remove source', () => {
              if (sources.size > 1) {
                sources.delete(row);
                row.remove();
              } else alert.textContent = 'Keep at least one source.';
            }),
          );
          group.append(row);
          sources.set(row, () => ({
            label: label.input.value,
            ...(url.input.value ? { url: url.input.value } : {}),
            ...(date.input.value ? { date: date.input.value } : {}),
          }));
        }
        if (m) m.sources.forEach(source);
        else source();
        form.append(
          group,
          button('+ Add source', () => source()),
        );
      }
      form.append(alert, controls);
      right.replaceChildren(form);
      right.scrollTop = 0;
      (form.querySelector('input,textarea') as HTMLElement | null)?.focus();
      left.inert = true;
      head.inert = true;
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (busy || !editing) return;
        const data: Record<string, unknown> = {};
        for (const [k, f] of fields)
          data[k] =
            k === 'tags'
              ? f.value
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : f.value.trim() || null;
        if (sources.size) data.sources = [...sources.values()].map((fn) => fn());
        const input = m
          ? { revision: m.revision, ...(op === 'update' ? { changes: data } : data) }
          : data;
        const token = generation;
        busy = true;
        form.inert = true;
        alert.textContent = 'Saving…';
        try {
          const result = await host.request<Matter>('matters.change', {
            agentId: agent,
            op,
            ...(m ? { id: m.id } : {}),
            input,
          });
          if (signal.aborted || token !== generation) return;
          items = [result, ...items.filter((x) => x.id !== result.id)];
          reset();
          status = result.status;
          selected = result.id;
          detail = true;
          editing = false;
          render();
        } catch (e) {
          alert.textContent = String(e);
          if (String(e).includes('Revision conflict'))
            alert.append(
              el('br'),
              'Copy your changes before reloading. ',
              button('Reload latest', reload),
            );
        } finally {
          busy = false;
          form.inert = false;
        }
      };
    }
  }
  void reload();
  return {
    update({ props: next }: PageContext) {
      if (next.workspace === route.workspace && next.matter === route.matter) return;
      route = next;
      agent = next.workspace || host.agents.selectedId || host.agents.defaultId || '';
      requested = next.matter;
      status = 'open';
      reset();
      void reload();
    },
    dispose() {
      generation++;
      resizeObserver?.disconnect();
      stop();
      root.remove();
    },
  };
}
export default {
  id: 'matters',
  activate(host: Host) {
    const page = host.ui.registerPage({ id: 'notebook', label: 'Matters', mount });
    const nav = host.ui.registerNavigation({
      id: 'matters',
      label: 'Matters',
      page: { id: 'notebook' },
      icon: 'bookOpenText',
    });
    return () => {
      nav();
      page();
    };
  },
};
