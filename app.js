'use strict';

let todos = [];
let filter = 'all';

// ── API ──
async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}`);
  return res.status === 204 ? null : res.json();
}

async function load() {
  todos = await api('GET', '/api/todos');
  render();
}

// 요청 실패 시 서버 상태로 되돌림
function onError(err) {
  console.error(err);
  alert('서버와 통신하지 못했습니다. 다시 시도해 주세요.');
  load().catch(console.error);
}

// 예전 localStorage 데이터가 있으면 DB로 한 번 옮김
async function migrateLocal() {
  const raw = localStorage.getItem('todos');
  if (!raw) return;
  let items;
  try { items = JSON.parse(raw); } catch { items = []; }
  if (Array.isArray(items) && items.length) await api('POST', '/api/todos/import', items);
  localStorage.removeItem('todos');
}

function filtered() {
  if (filter === 'active')    return todos.filter(t => !t.completed);
  if (filter === 'completed') return todos.filter(t =>  t.completed);
  return todos;
}

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function updateProgress() {
  const total = todos.length;
  const done  = todos.filter(t => t.completed).length;
  const pct   = total === 0 ? 0 : Math.round((done / total) * 100);
  const circumference = 100;

  document.getElementById('ring-fill').style.strokeDashoffset = circumference - pct;
  document.getElementById('progress-text').textContent = pct + '%';
}

function render() {
  const list   = document.getElementById('todo-list');
  const active = todos.filter(t => !t.completed).length;
  const items  = filtered();

  document.getElementById('count').textContent =
    active === 0 && todos.length > 0 ? '모두 완료!' : `${active}개 남음`;

  updateProgress();

  if (items.length === 0) {
    const msg =
      filter === 'completed' ? '완료된 할 일이 없습니다' :
      filter === 'active'    ? '모든 할 일을 완료했습니다 🎉' :
                               '할 일을 추가해보세요';
    list.innerHTML = `
      <li class="empty-state">
        <svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
          <rect x="9" y="3" width="6" height="4" rx="1"/>
          <line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>
        </svg>
        <p>${msg}</p>
      </li>`;
    return;
  }

  list.innerHTML = items.map(todo => `
    <li class="todo-item${todo.completed ? ' completed' : ''}" data-id="${todo.id}">
      <div class="checkbox${todo.completed ? ' checked' : ''}" data-action="toggle" data-id="${todo.id}" role="checkbox" aria-checked="${todo.completed}" tabindex="0"></div>
      <span class="todo-text" title="더블클릭으로 편집">${escapeHtml(todo.text)}</span>
      <button class="delete-btn" data-action="delete" data-id="${todo.id}" aria-label="삭제">×</button>
    </li>
  `).join('');
}

function addTodo(text) {
  text = text.trim();
  if (!text) return false;
  api('POST', '/api/todos', { text })
    .then(todo => { todos.unshift(todo); render(); })
    .catch(onError);
  return true;
}

function toggleTodo(id) {
  const t = todos.find(t => t.id === id);
  if (!t) return;
  t.completed = !t.completed;
  render();
  api('PATCH', `/api/todos/${encodeURIComponent(id)}`, { completed: t.completed }).catch(onError);
}

function deleteTodo(id) {
  api('DELETE', `/api/todos/${encodeURIComponent(id)}`).catch(onError);
  const item = document.querySelector(`.todo-item[data-id="${id}"]`);
  if (item) {
    item.style.transition = 'opacity 0.15s, transform 0.15s';
    item.style.opacity = '0';
    item.style.transform = 'translateX(20px)';
    setTimeout(() => {
      todos = todos.filter(t => t.id !== id);
      render();
    }, 150);
  } else {
    todos = todos.filter(t => t.id !== id);
    render();
  }
}

function startEdit(id) {
  const item = document.querySelector(`.todo-item[data-id="${id}"]`);
  if (!item) return;
  const span = item.querySelector('.todo-text');
  if (!span) return;
  const todo = todos.find(t => t.id === id);
  if (!todo) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'todo-text-input';
  input.value = todo.text;
  input.maxLength = 200;
  span.replaceWith(input);
  input.focus();
  input.select();

  let committed = false;
  const commit = () => {
    if (committed) return;
    committed = true;
    const newText = input.value.trim();
    if (newText && newText !== todo.text) {
      todo.text = newText;
      api('PATCH', `/api/todos/${encodeURIComponent(id)}`, { text: newText }).catch(onError);
    }
    render();
  };

  input.addEventListener('blur', commit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { input.blur(); }
    if (e.key === 'Escape') { input.value = todo.text; input.blur(); }
  });
}

function clearCompleted() {
  todos = todos.filter(t => !t.completed);
  render();
  api('DELETE', '/api/todos?completed=true').catch(onError);
}

function setDate() {
  const now = new Date();
  document.getElementById('date').textContent =
    now.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
}

// ── Event Listeners ──

const todoList = document.getElementById('todo-list');

todoList.addEventListener('click', e => {
  const action = e.target.dataset.action;
  const id     = e.target.dataset.id;
  if (!id) return;
  if (action === 'toggle') toggleTodo(id);
  if (action === 'delete') deleteTodo(id);
});

todoList.addEventListener('keydown', e => {
  if (e.key === ' ' || e.key === 'Enter') {
    const id = e.target.dataset.id;
    if (e.target.dataset.action === 'toggle' && id) {
      e.preventDefault();
      toggleTodo(id);
    }
  }
});

todoList.addEventListener('dblclick', e => {
  if (e.target.classList.contains('checkbox') || e.target.classList.contains('delete-btn')) return;
  const item = e.target.closest('.todo-item');
  if (item) startEdit(item.dataset.id);
});

const input  = document.getElementById('todo-input');
const addBtn = document.getElementById('add-btn');

input.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    if (addTodo(input.value)) input.value = '';
  }
});

addBtn.addEventListener('click', () => {
  if (addTodo(input.value)) {
    input.value = '';
    input.focus();
  }
});

document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    filter = btn.dataset.filter;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    render();
  });
});

document.getElementById('clear-btn').addEventListener('click', clearCompleted);

// ── Init ──
setDate();
render();
migrateLocal()
  .then(load)
  .catch(err => {
    console.error(err);
    document.getElementById('count').textContent = '서버 연결 실패';
  });
