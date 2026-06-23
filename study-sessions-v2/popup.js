'use strict';

// ── Color config ─────────────────────────────────────────────────────────────
const COLORS = {
  amber:  { hex: '#fbbf24', label: 'Amber'  },
  blue:   { hex: '#60a5fa', label: 'Blue'   },
  green:  { hex: '#34d399', label: 'Green'  },
  purple: { hex: '#a78bfa', label: 'Purple' },
  red:    { hex: '#f87171', label: 'Red'    },
  gray:   { hex: '#94a3b8', label: 'Gray'   },
};

// ── Mutable state ─────────────────────────────────────────────────────────────
let activeFilter = 'all';   // 'all' | color key
let searchQuery  = '';
let expandedId   = null;    // session card showing tab list
let editingId    = null;    // session card in edit mode
let editDraft    = null;    // { name, notes, color, tabs }
let notesOpen    = false;   // save-form notes textarea visible
let saveColor    = 'amber'; // selected color in save form

// ── Tiny DOM helpers ──────────────────────────────────────────────────────────
const el  = id  => document.getElementById(id);
const qs  = (s, ctx = document) => ctx.querySelector(s);
const qsa = (s, ctx = document) => Array.from(ctx.querySelectorAll(s));

// ── Entry ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  renderSaveColors(el('save-colors'), saveColor, 'save');
  bindStaticListeners();
  updateCurrentInfo();
  renderAll();
});

// ── Static (one-time) listeners ───────────────────────────────────────────────
function bindStaticListeners() {
  el('save-btn').addEventListener('click', saveCurrentWindow);

  el('session-name').addEventListener('keydown', e => {
    if (e.key === 'Enter') saveCurrentWindow();
  });

  el('notes-toggle').addEventListener('click', () => {
    notesOpen = !notesOpen;
    el('save-extras').style.display = notesOpen ? 'block' : 'none';
    el('save-extras').setAttribute('aria-hidden', String(!notesOpen));
    el('notes-toggle').textContent = notesOpen ? '📝 Hide notes' : '📝 Add notes';
    el('notes-toggle').classList.toggle('active', notesOpen);
    if (notesOpen) el('save-notes').focus();
  });

  el('search-input').addEventListener('input', debounce(e => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderSessionList();
  }, 160));

  el('export-btn').addEventListener('click', exportSessions);
  el('import-btn').addEventListener('click', () => el('import-file').click());
  el('import-file').addEventListener('change', handleImport);
}

// ── Render save-panel color dots ──────────────────────────────────────────────
function renderSaveColors(container, selected, prefix) {
  container.innerHTML = Object.entries(COLORS).map(([key, c]) => `
    <div class="color-dot ${selected === key ? 'selected' : ''}"
         data-color="${key}"
         data-prefix="${prefix}"
         style="background:${c.hex}; --c:${c.hex}"
         title="${c.label}"
         role="radio"
         aria-checked="${selected === key}"
         tabindex="0"></div>
  `).join('');

  qsa('.color-dot', container).forEach(dot => {
    dot.addEventListener('click', () => onColorDotClick(dot));
    dot.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onColorDotClick(dot); }
    });
  });
}

function onColorDotClick(dot) {
  const prefix = dot.dataset.prefix;
  const color  = dot.dataset.color;

  if (prefix === 'save') {
    saveColor = color;
    renderSaveColors(el('save-colors'), saveColor, 'save');
  } else if (prefix === 'edit' && editDraft) {
    editDraft.color = color;
    // Update dots & card border without full re-render (preserves focus)
    const container = dot.closest('.edit-colors');
    qsa('.color-dot', container).forEach(d => {
      d.classList.toggle('selected', d.dataset.color === color);
      d.setAttribute('aria-checked', String(d.dataset.color === color));
    });
    const card = qs(`.session-card[data-id="${editingId}"]`);
    if (card) card.style.setProperty('--edit-color', COLORS[color]?.hex || COLORS.amber.hex);
  }
}

// ── Current window info ───────────────────────────────────────────────────────
async function updateCurrentInfo() {
  const tabs     = await chrome.tabs.query({ currentWindow: true });
  const saveable = getSaveableTabs(tabs);
  const infoEl   = el('current-info');

  if (saveable.length === 0) {
    infoEl.textContent = 'No saveable tabs in this window';
    return;
  }

  infoEl.innerHTML = `<span class="hi">${saveable.length} tab${saveable.length !== 1 ? 's' : ''}</span> ready to save`;

  // Check if this window looks like it's already saved
  const sessions  = await getSessions();
  const currentUrls = new Set(saveable.map(t => t.url));
  const alreadySaved = Object.values(sessions).some(s => {
    const sessionUrls = new Set(s.tabs.map(t => t.url));
    const overlap = [...currentUrls].filter(u => sessionUrls.has(u)).length;
    return overlap >= Math.min(3, currentUrls.size) && overlap / currentUrls.size >= 0.7;
  });

  if (!alreadySaved && saveable.length >= 3) {
    infoEl.innerHTML += `<span class="unsaved-nudge"> · not saved yet</span>`;
  }
}

// ── Save current window ───────────────────────────────────────────────────────
async function saveCurrentWindow() {
  const nameInput = el('session-name');
  const name      = nameInput.value.trim();

  if (!name) {
    nameInput.classList.add('error');
    nameInput.focus();
    setTimeout(() => nameInput.classList.remove('error'), 600);
    return;
  }

  const saveBtn = el('save-btn');
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  const allTabs    = await chrome.tabs.query({ currentWindow: true });
  const savedTabs  = getSaveableTabs(allTabs).map(t => ({
    url:   t.url,
    title: t.title || t.url,
  }));

  if (savedTabs.length === 0) {
    showToast('No saveable tabs in this window');
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save';
    return;
  }

  const sessions = await getSessions();
  const id       = Date.now().toString();
  const notes    = el('save-notes').value.trim();

  sessions[id] = {
    id,
    name,
    notes,
    color:        saveColor,
    tabs:         savedTabs,
    savedAt:      new Date().toISOString(),
    lastOpenedAt: null,
  };

  await setSessions(sessions);

  // Reset form
  nameInput.value      = '';
  el('save-notes').value = '';
  if (notesOpen) {
    notesOpen = false;
    el('save-extras').style.display = 'none';
    el('save-extras').setAttribute('aria-hidden', 'true');
    el('notes-toggle').textContent = '📝 Add notes';
    el('notes-toggle').classList.remove('active');
  }

  saveBtn.textContent = 'Saved ✓';
  saveBtn.classList.add('saved');
  setTimeout(() => {
    saveBtn.textContent = 'Save';
    saveBtn.disabled    = false;
    saveBtn.classList.remove('saved');
  }, 1400);

  await renderAll();
  updateCurrentInfo();
}

// ── Master render ─────────────────────────────────────────────────────────────
async function renderAll() {
  const focusedId = document.activeElement?.id || null;
  const sessions  = await getSessions();
  renderToolbar(sessions);
  renderSessionList(sessions);
  // Restore focus lost during re-render (e.g., in edit mode)
  if (focusedId && el(focusedId)) el(focusedId).focus();
}

// ── Toolbar ───────────────────────────────────────────────────────────────────
function renderToolbar(sessions) {
  const arr        = Object.values(sessions);
  const toolbar    = el('toolbar');
  const listHeader = el('list-header');

  if (arr.length === 0) {
    toolbar.style.display    = 'none';
    listHeader.style.display = 'none';
    return;
  }

  toolbar.style.display    = 'flex';
  listHeader.style.display = 'flex';

  // Which colors are actually in use?
  const usedColors = [...new Set(arr.map(s => s.color).filter(c => c && COLORS[c]))];

  const chips = el('filter-chips');
  chips.innerHTML = `
    <button class="filter-chip ${activeFilter === 'all' ? 'active' : ''}" data-color="all">All</button>
    ${usedColors.map(color => {
      const c     = COLORS[color];
      const count = arr.filter(s => s.color === color).length;
      return `
        <button class="filter-chip ${activeFilter === color ? 'active' : ''}" data-color="${color}">
          <span class="chip-dot" style="background:${c.hex}"></span>${count}
        </button>`;
    }).join('')}
  `;

  qsa('.filter-chip', chips).forEach(btn => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.color;
      renderAll();
    });
  });
}

// ── Session list ──────────────────────────────────────────────────────────────
function renderSessionList(sessions) {
  if (sessions === undefined) { renderAll(); return; }

  const listEl     = el('sessions-list');
  const listHeader = el('list-header');
  const listCount  = el('list-count');

  // Sort: most-recently-touched first (lastOpened, else savedAt)
  let arr = Object.values(sessions).sort((a, b) => {
    const ta = a.lastOpenedAt || a.savedAt;
    const tb = b.lastOpenedAt || b.savedAt;
    return tb.localeCompare(ta);
  });

  // Color filter
  if (activeFilter !== 'all') arr = arr.filter(s => s.color === activeFilter);

  // Search filter
  if (searchQuery) {
    arr = arr.filter(s =>
      s.name.toLowerCase().includes(searchQuery) ||
      (s.notes || '').toLowerCase().includes(searchQuery) ||
      s.tabs.some(t => (t.title || '').toLowerCase().includes(searchQuery) ||
                       (t.url  || '').toLowerCase().includes(searchQuery))
    );
  }

  const total = Object.values(sessions).length;

  if (total === 0) {
    listHeader.style.display = 'none';
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📚</div>
        <div class="empty-title">No saved sessions yet</div>
        <div class="empty-sub">Open your study tabs, name the session above, and hit Save.</div>
      </div>`;
    return;
  }

  listHeader.style.display = 'flex';
  listCount.textContent = arr.length === total
    ? `${total} session${total !== 1 ? 's' : ''}`
    : `${arr.length} of ${total}`;

  if (arr.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-sub">No sessions match — try a different filter or search.</div>
      </div>`;
    return;
  }

  listEl.innerHTML = arr.map(s =>
    s.id === editingId ? renderEditCard(s) : renderCard(s)
  ).join('');

  attachCardListeners();
}

// ── Normal session card ───────────────────────────────────────────────────────
function renderCard(s) {
  const color       = COLORS[s.color] || COLORS.amber;
  const isExpanded  = s.id === expandedId;

  // Meta line
  const metaParts = [`${s.tabs.length} tab${s.tabs.length !== 1 ? 's' : ''}`, formatDate(s.savedAt)];
  if (s.lastOpenedAt) metaParts.push(`opened ${formatDate(s.lastOpenedAt)}`);
  if (s.notes)        metaParts.push('📝');

  // Expanded content
  let expandedHtml = '';
  if (isExpanded) {
    const notesHtml = s.notes
      ? `<div class="card-notes">${esc(s.notes)}</div>`
      : '';

    const tabsHtml = s.tabs.map(tab => `
      <div class="tab-row">
        <img class="tab-favicon"
             src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(getDomain(tab.url))}&sz=16"
             onerror="this.style.display='none'" alt="">
        <span class="tab-title-text" title="${esc(tab.url)}">${esc(tab.title || tab.url)}</span>
        <button class="btn-tab-open" data-url="${esc(tab.url)}" title="Open in new tab">↗</button>
      </div>`).join('');

    expandedHtml = `<div class="tabs-panel">${notesHtml}${tabsHtml}</div>`;
  }

  return `
    <div class="session-card" data-id="${s.id}" style="border-left-color:${color.hex}" role="listitem">
      <div class="card-header">
        <div class="card-info">
          <div class="card-name">${esc(s.name)}</div>
          <div class="card-meta">${metaParts.join(' · ')}</div>
        </div>
        <div class="card-actions">
          <button class="btn-edit"   data-id="${s.id}" title="Edit session">✏</button>
          <button class="btn-open"   data-id="${s.id}" title="Open all in new window">Open</button>
          <button class="btn-delete" data-id="${s.id}" title="Delete session">✕</button>
        </div>
      </div>
      <button class="btn-toggle-tabs ${isExpanded ? 'open' : ''}" data-id="${s.id}">
        ${isExpanded ? '▴ Hide' : '▾ Show'} ${s.tabs.length} tab${s.tabs.length !== 1 ? 's' : ''}
      </button>
      ${expandedHtml}
    </div>`;
}

// ── Edit card ─────────────────────────────────────────────────────────────────
function renderEditCard(s) {
  const d         = editDraft;
  const editColor = COLORS[d.color] || COLORS.amber;

  const colorDotsHtml = Object.entries(COLORS).map(([key, c]) => `
    <div class="color-dot ${d.color === key ? 'selected' : ''}"
         data-color="${key}"
         data-prefix="edit"
         style="background:${c.hex}; --c:${c.hex}"
         title="${c.label}"
         role="radio"
         aria-checked="${d.color === key}"
         tabindex="0"></div>
  `).join('');

  const tabsHtml = d.tabs.map((tab, i) => `
    <div class="edit-tab-row">
      <img class="tab-favicon"
           src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(getDomain(tab.url))}&sz=16"
           onerror="this.style.display='none'" alt="">
      <span class="edit-tab-title" title="${esc(tab.url)}">${esc(tab.title || tab.url)}</span>
      <button class="btn-remove-tab" data-index="${i}" title="Remove this tab">✕</button>
    </div>`).join('');

  return `
    <div class="session-card editing" data-id="${s.id}"
         style="--edit-color:${editColor.hex}; border-left-color:${editColor.hex}">

      <div class="edit-name-row">
        <input id="edit-name-input" class="edit-name-input" type="text"
               value="${esc(d.name)}" placeholder="Session name" autocomplete="off">
        <button class="btn-save-edit"   data-id="${s.id}" title="Save changes">✓</button>
        <button class="btn-cancel-edit" title="Cancel">✗</button>
      </div>

      <div class="edit-field-row">
        <span class="edit-label">Label</span>
        <div class="edit-colors">${colorDotsHtml}</div>
      </div>

      <div class="edit-field-row">
        <span class="edit-label">Notes</span>
        <textarea id="edit-notes-input" class="edit-notes-input"
                  placeholder="Where to resume, what to do next…"
                  rows="2">${esc(d.notes || '')}</textarea>
      </div>

      <div class="edit-tabs-section">
        <div class="edit-tabs-header">
          <span class="edit-label">Tabs (${d.tabs.length})</span>
          <button class="btn-add-current-tabs" data-id="${s.id}">+ Add from current window</button>
        </div>
        <div class="edit-tabs-list">${tabsHtml}</div>
      </div>
    </div>`;
}

// ── Attach card event listeners ───────────────────────────────────────────────
function attachCardListeners() {
  const list = el('sessions-list');

  // Toggle tab list
  qsa('.btn-toggle-tabs', list).forEach(btn => {
    btn.addEventListener('click', () => {
      expandedId = expandedId === btn.dataset.id ? null : btn.dataset.id;
      renderAll();
    });
  });

  // Open session
  qsa('.btn-open', list).forEach(btn => {
    btn.addEventListener('click', () => openSession(btn.dataset.id));
  });

  // Delete session
  qsa('.btn-delete', list).forEach(btn => {
    btn.addEventListener('click', () => deleteSession(btn.dataset.id));
  });

  // Enter edit mode
  qsa('.btn-edit', list).forEach(btn => {
    btn.addEventListener('click', async () => {
      const sessions = await getSessions();
      const session  = sessions[btn.dataset.id];
      if (!session) return;
      editingId  = btn.dataset.id;
      expandedId = null; // collapse tab list when entering edit
      editDraft  = {
        name:  session.name,
        notes: session.notes || '',
        color: session.color || 'amber',
        tabs:  session.tabs.map(t => ({ ...t })), // shallow copy
      };
      await renderAll();
      el('edit-name-input')?.focus();
    });
  });

  // Open individual tab
  qsa('.btn-tab-open', list).forEach(btn => {
    btn.addEventListener('click', () => chrome.tabs.create({ url: btn.dataset.url }));
  });

  // ── Edit-mode listeners ──────────────────────────────────────────────────

  // Keep draft in sync as user types (so color-dot click doesn't wipe input)
  const nameInput  = el('edit-name-input');
  const notesInput = el('edit-notes-input');

  if (nameInput) {
    nameInput.addEventListener('input', e => { editDraft.name  = e.target.value; });
  }
  if (notesInput) {
    notesInput.addEventListener('input', e => { editDraft.notes = e.target.value; });
  }

  // Color dots inside edit card (handled via global onColorDotClick, bound in renderEditCard)
  qsa('.session-card.editing .color-dot', list).forEach(dot => {
    dot.addEventListener('click', () => onColorDotClick(dot));
    dot.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onColorDotClick(dot); }
    });
  });

  // Save edit
  qs('.btn-save-edit', list)?.addEventListener('click', e => saveEdit(e.currentTarget.dataset.id));

  // Allow Enter in name field to save
  nameInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter') saveEdit(editingId);
  });

  // Cancel edit
  qs('.btn-cancel-edit', list)?.addEventListener('click', () => {
    editingId = null;
    editDraft = null;
    renderAll();
  });

  // Remove tab in edit mode
  qsa('.btn-remove-tab', list).forEach(btn => {
    btn.addEventListener('click', () => {
      // Sync latest input values before mutating tabs (avoid stale draft)
      if (nameInput)  editDraft.name  = nameInput.value;
      if (notesInput) editDraft.notes = notesInput.value;

      const idx = parseInt(btn.dataset.index, 10);
      editDraft.tabs.splice(idx, 1);
      renderAll();
    });
  });

  // Add current window's tabs to session in edit mode
  qs('.btn-add-current-tabs', list)?.addEventListener('click', async () => {
    if (nameInput)  editDraft.name  = nameInput.value;
    if (notesInput) editDraft.notes = notesInput.value;

    const tabs        = await chrome.tabs.query({ currentWindow: true });
    const existing    = new Set(editDraft.tabs.map(t => t.url));
    const newTabs     = getSaveableTabs(tabs)
      .filter(t => !existing.has(t.url))
      .map(t => ({ url: t.url, title: t.title || t.url }));

    if (newTabs.length === 0) {
      showToast('All current tabs are already in this session');
      return;
    }

    editDraft.tabs.push(...newTabs);
    showToast(`Added ${newTabs.length} tab${newTabs.length !== 1 ? 's' : ''}`);
    renderAll();
  });
}

// ── Open session ──────────────────────────────────────────────────────────────
async function openSession(id) {
  const sessions = await getSessions();
  const session  = sessions[id];
  if (!session) return;

  // Track last opened
  sessions[id].lastOpenedAt = new Date().toISOString();
  await setSessions(sessions);

  chrome.windows.create({ url: session.tabs.map(t => t.url) });

  renderAll();
}

// ── Delete session ────────────────────────────────────────────────────────────
async function deleteSession(id) {
  const sessions = await getSessions();
  const name     = sessions[id]?.name || 'this session';
  if (!confirm(`Delete "${name}"?`)) return;

  delete sessions[id];
  await setSessions(sessions);

  if (expandedId === id) expandedId = null;
  if (editingId  === id) { editingId = null; editDraft = null; }

  renderAll();
}

// ── Save edit ─────────────────────────────────────────────────────────────────
async function saveEdit(id) {
  // Read final values from DOM inputs (may differ from draft if user typed after last input event)
  const nameInput  = el('edit-name-input');
  const notesInput = el('edit-notes-input');
  if (nameInput)  editDraft.name  = nameInput.value.trim();
  if (notesInput) editDraft.notes = notesInput.value.trim();

  if (!editDraft.name) {
    nameInput?.classList.add('error');
    nameInput?.focus();
    setTimeout(() => nameInput?.classList.remove('error'), 600);
    return;
  }

  const sessions = await getSessions();
  if (!sessions[id]) return;

  sessions[id] = {
    ...sessions[id],
    name:  editDraft.name,
    notes: editDraft.notes,
    color: editDraft.color,
    tabs:  editDraft.tabs,
  };

  await setSessions(sessions);

  editingId = null;
  editDraft = null;
  showToast('Session updated ✓');
  renderAll();
}

// ── Export ────────────────────────────────────────────────────────────────────
async function exportSessions() {
  const sessions = await getSessions();
  const count    = Object.keys(sessions).length;

  if (count === 0) { showToast('Nothing to export yet'); return; }

  const payload = JSON.stringify({
    version:    2,
    exportedAt: new Date().toISOString(),
    sessions,
  }, null, 2);

  const blob = new Blob([payload], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), {
    href:     url,
    download: `study-sessions-${new Date().toISOString().slice(0, 10)}.json`,
  });
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${count} session${count !== 1 ? 's' : ''}`);
}

// ── Import ────────────────────────────────────────────────────────────────────
async function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = ''; // reset so the same file can be re-imported

  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    showToast('Could not read file — invalid JSON');
    return;
  }

  // Support v1 (raw object of sessions) and v2 (wrapper with .sessions)
  const incoming = data.sessions && typeof data.sessions === 'object' ? data.sessions : data;

  if (typeof incoming !== 'object' || Array.isArray(incoming)) {
    showToast('Unrecognised file format');
    return;
  }

  const existing = await getSessions();
  let added = 0;

  Object.entries(incoming).forEach(([id, session]) => {
    // Skip if ID already exists (don't overwrite)
    if (!existing[id] && session && session.tabs && session.name) {
      existing[id] = session;
      added++;
    }
  });

  await setSessions(existing);
  showToast(added > 0 ? `Imported ${added} new session${added !== 1 ? 's' : ''}` : 'No new sessions to import');
  renderAll();
}

// ── Storage helpers ───────────────────────────────────────────────────────────
async function getSessions() {
  const { sessions = {} } = await chrome.storage.local.get('sessions');
  return sessions;
}

async function setSessions(sessions) {
  await chrome.storage.local.set({ sessions });
}

// ── Utility ───────────────────────────────────────────────────────────────────
function getSaveableTabs(tabs) {
  const blocked = ['chrome://', 'chrome-extension://', 'about:', 'edge://', 'devtools://'];
  return tabs.filter(t => t.url && !blocked.some(p => t.url.startsWith(p)));
}

function getDomain(url) {
  try { return new URL(url).hostname; }
  catch { return ''; }
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  const now  = new Date();
  const diff = now - date;
  const mins = Math.floor(diff / 60000);
  const hrs  = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 2)   return 'just now';
  if (mins < 60)  return `${mins}m ago`;
  if (hrs  < 24)  return `${hrs}h ago`;
  if (days === 1) return 'yesterday';
  if (days < 7)   return `${days}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function esc(str) {
  if (!str) return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

function showToast(msg) {
  qs('.toast')?.remove(); // remove any existing toast
  const t = Object.assign(document.createElement('div'), {
    className:   'toast',
    textContent: msg,
  });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2300);
}
