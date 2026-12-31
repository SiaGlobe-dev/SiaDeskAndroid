/* MIT License · Copyright (c) 2026 Elena Me, SiaGlobe, SIA GLOBE Ecosystem · Source: https://siaplc.ru · MANIFEST-CODE-MIT */
/* Экран сохранённых компьютеров. Плитка открывает /m через безопасный мостик SiaApp.openServer.
   Здесь хранятся только название, папка, адрес, порт и режим доступа view/full.
   Логин, пароль и ключ не запрашиваются. */
'use strict';

const $ = id => document.getElementById(id);
const DEFAULT_PORT = 48803;
const MONITOR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18 M10.6 5.2A10.8 10.8 0 0 1 12 5c4.4 0 8 3.3 10 7-0.9 1.6-2.2 3.2-3.8 4.4 M6.3 6.3C4.2 7.8 2.8 10 2 12c2 3.7 5.6 7 10 7 1.5 0 3-.4 4.3-1 M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const MOUSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a8.4 8.4 0 0 0-8.4 8.4v3.2a8.4 8.4 0 0 0 16.8 0v-3.2A8.4 8.4 0 0 0 12 2z"/><path d="M12 6v4.8"/></svg>';

let CONNS = [];
let FOLDERS = [];
let ROOT_NAME = 'Клиенты';
let SEL_FOLDER = '';
let COLLAPSED = Object.create(null);
let VIEW = 'icons';
let EDIT_NAME = '';

/* ===================== Сообщения и ошибки ===================== */

function reportError(msg){
  const t = String(msg || 'сбой');
  try{ console.error(t); }catch(e){}
  try{ if(typeof toast === 'function') toast('Ошибка: ' + t, 'err'); }catch(e){}
}
window.addEventListener('error', function(e){ reportError((e.message || 'сбой') + ' (' + (e.lineno || 0) + ')'); });
window.addEventListener('unhandledrejection', function(e){ const r = e.reason; reportError((r && r.message) ? r.message : (r || 'сбой')); });

function toast(msg, kind){
  const t = $('toast');
  if(!t) return;
  t.textContent = msg;
  t.className = 'toast' + (kind ? ' ' + kind : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(function(){ t.className = 'toast hidden'; }, kind === 'err' ? 6000 : 2500);
}
function sideMsg(t){ const m = $('side-msg'); if(m) m.textContent = t || ''; }
function showEl(id, on){ const e = $(id); if(e) e.classList.toggle('hidden', !on); }

/* ===================== Хранилище: только адреса, без паролей ===================== */

function cleanPort(v){
  const n = Number(v);
  return (Number.isInteger(n) && n >= 1 && n <= 65535) ? n : 0;
}

/** Белый список полей. Старые login, password, mode, quality, fps, scale
    и прочие поля встроенного просмотрщика отбрасываются при первом же чтении.
    access — только наш режим «view» / «full». */
function cleanConnection(raw){
  if(!raw || typeof raw !== 'object') return null;
  const name = String(raw.name == null ? '' : raw.name).trim();
  const host = String(raw.host == null ? '' : raw.host).trim();
  if(!name || !host) return null;
  let port = cleanPort(raw.port);
  if(!port) port = /^https:\/\//i.test(host) ? 443 : DEFAULT_PORT;
  return { name:name, group:String(raw.group == null ? '' : raw.group).trim(), host:host, port:port,
           access:raw.access === 'view' ? 'view' : 'full' };
}

function saveData(){
  try{
    localStorage.setItem('siadesk_data', JSON.stringify({
      connections: CONNS.map(function(c){ return { name:c.name, group:c.group || '', host:c.host, port:c.port, access:c.access === 'view' ? 'view' : 'full' }; }),
      folders: FOLDERS.map(function(f){ return { name:f.name, parent:f.parent || '' }; }),
      root_name: ROOT_NAME
    }));
  }catch(e){ reportError('не удалось сохранить список компьютеров'); }
}

function loadData(){
  let dirty = false;
  try{
    const raw = JSON.parse(localStorage.getItem('siadesk_data') || 'null');
    let d = raw;
    let idToName = Object.create(null);
    /* Версия 0.6.x хранила книгу в формате siadesk-books: две книги,
       пароли в connections[].password, папки по id. Берём активную книгу
       (или локальную), а из каждой записи оставляем только адрес и порт. */
    if(raw && Array.isArray(raw.books) && raw.books.length){
      const book = raw.books.find(function(b){ return b.id === raw.active; })
        || raw.books.find(function(b){ return b.kind === 'local'; }) || raw.books[0];
      d = { connections: Array.isArray(book.connections) ? book.connections : [],
            folders: Array.isArray(book.folders) ? book.folders : [],
            root_name: book.root_name || 'Клиенты' };
      dirty = true;
    }
    if(d && Array.isArray(d.folders)){
      d.folders.forEach(function(f){
        if(f && f.name != null && f.id != null) idToName[String(f.id)] = String(f.name).trim();
      });
      d.folders.forEach(function(f){
        if(!f || typeof f !== 'object'){ dirty = true; return; }
        const name = String(f.name == null ? '' : f.name).trim();
        if(!name || FOLDERS.some(function(x){ return x.name === name; })){ if(!name) dirty = true; return; }
        let parent = String(f.parent == null ? '' : f.parent).trim();
        if(!parent && f.parentId != null) parent = idToName[String(f.parentId)] || '';
        FOLDERS.push({ name:name, parent:parent });
      });
    }
    if(d && Array.isArray(d.connections)){
      const allowed = { name:1, group:1, host:1, port:1, access:1 };
      d.connections.forEach(function(rawc){
        if(!rawc || typeof rawc !== 'object'){ dirty = true; return; }
        let group = String(rawc.group == null ? '' : rawc.group).trim();
        if(!group && rawc.folderId != null) group = idToName[String(rawc.folderId)] || '';
        const c = cleanConnection({ name:rawc.name, host:rawc.host, port:rawc.port, group:group, access:rawc.access });
        if(!c){ dirty = true; return; }
        if(Object.keys(rawc).some(function(k){ return !allowed[k]; })) dirty = true;
        if(CONNS.some(function(x){ return x.name === c.name; })){ dirty = true; return; }
        CONNS.push(c);
      });
    }
    if(d && typeof d.root_name === 'string' && d.root_name.trim()) ROOT_NAME = d.root_name.trim();
    // Сохранённые в старых версиях папки подключений не должны исчезать.
    CONNS.forEach(function(c){
      if(c.group && !FOLDERS.some(function(f){ return f.name === c.group; })){
        FOLDERS.push({ name:c.group, parent:'' });
        dirty = true;
      }
    });
  }catch(e){ dirty = false; }
  // Перезаписываем хранилище уже очищенными записями: пароли старых версий стираются.
  if(dirty){
    saveData();
    try{ localStorage.removeItem('siadesk_set'); }catch(e){}
  }
}

/* ===================== Папки ===================== */

function childFolders(parent){ return FOLDERS.filter(function(f){ return (f.parent || '') === parent; }); }
function fillGroupsList(){
  const dl = $('groups-list');
  if(!dl) return;
  dl.innerHTML = '';
  FOLDERS.forEach(function(f){ const o = document.createElement('option'); o.value = f.name; dl.appendChild(o); });
}
function folderEl(f){
  const node = document.createElement('div'); node.className = 'node';
  const kids = childFolders(f.name); const col = !!COLLAPSED[f.name];
  const h = document.createElement('div'); h.className = 'node-h' + (SEL_FOLDER === f.name ? ' sel' : '');
  const tw = document.createElement('span'); tw.className = 'tw'; tw.textContent = kids.length ? (col ? '▸' : '▾') : '';
  const nm = document.createElement('span'); nm.className = 'fname'; nm.textContent = f.name;
  h.appendChild(tw); h.appendChild(nm);
  tw.addEventListener('click', function(e){ e.stopPropagation(); COLLAPSED[f.name] = !col; renderTree(); });
  h.addEventListener('click', function(){ selectFolder(f.name); });
  node.appendChild(h);
  if(!col && kids.length){ const box = document.createElement('div'); box.className = 'children'; kids.forEach(function(k){ box.appendChild(folderEl(k)); }); node.appendChild(box); }
  return node;
}
function renderTree(){
  const box = $('tree'); if(!box) return; box.innerHTML = '';
  const root = document.createElement('div'); root.className = 'node';
  const rootCol = !!COLLAPSED['']; const rootHas = childFolders('').length > 0;
  const rh = document.createElement('div'); rh.className = 'node-h root' + (SEL_FOLDER === '' ? ' sel' : '');
  const tw = document.createElement('span'); tw.className = 'tw'; tw.textContent = rootHas ? (rootCol ? '▸' : '▾') : '';
  const nm = document.createElement('span'); nm.className = 'fname'; nm.textContent = ROOT_NAME;
  rh.appendChild(tw); rh.appendChild(nm);
  tw.addEventListener('click', function(e){ e.stopPropagation(); COLLAPSED[''] = !rootCol; renderTree(); });
  rh.addEventListener('click', function(){ selectFolder(''); });
  root.appendChild(rh);
  if(!rootCol && rootHas){ const b = document.createElement('div'); b.className = 'children'; childFolders('').forEach(function(k){ b.appendChild(folderEl(k)); }); root.appendChild(b); }
  box.appendChild(root); fillGroupsList();
}
function selectFolder(name){ SEL_FOLDER = name; renderTree(); renderPcList(); }
function ensureFolder(name){
  const nm = String(name || '').trim();
  if(!nm || FOLDERS.some(function(f){ return f.name === nm; })) return;
  FOLDERS.push({ name:nm, parent:'' });
}
function addFolder(){
  const name = prompt('Название папки:'); if(!name || !name.trim()) return;
  const nm = name.trim(); if(FOLDERS.some(function(f){ return f.name === nm; })){ sideMsg('Папка с таким именем уже есть'); return; }
  FOLDERS.push({ name:nm, parent:SEL_FOLDER || '' }); saveData(); SEL_FOLDER = nm; renderTree(); renderPcList(); sideMsg('Папка «' + nm + '» добавлена');
}
function editFolder(){
  if(SEL_FOLDER === ''){
    const nm = prompt('Название корневой папки:', ROOT_NAME);
    if(!nm || !nm.trim() || nm.trim() === ROOT_NAME) return;
    ROOT_NAME = nm.trim(); saveData(); renderTree(); renderPcList(); sideMsg('Корень переименован'); return;
  }
  const old = SEL_FOLDER; const nm = prompt('Новое название папки:', old);
  if(!nm || !nm.trim() || nm.trim() === old) return;
  const nn = nm.trim(); if(FOLDERS.some(function(f){ return f.name === nn; })){ sideMsg('Папка с таким именем уже есть'); return; }
  FOLDERS.forEach(function(f){ if(f.name === old) f.name = nn; if((f.parent || '') === old) f.parent = nn; });
  CONNS.forEach(function(c){ if((c.group || '') === old) c.group = nn; });
  if(COLLAPSED[old] !== undefined){ COLLAPSED[nn] = COLLAPSED[old]; delete COLLAPSED[old]; }
  SEL_FOLDER = nn; saveData(); renderTree(); renderPcList(); sideMsg('Папка переименована в «' + nn + '»');
}
function deleteFolder(){
  if(SEL_FOLDER === ''){ sideMsg('Корневую папку удалить нельзя'); return; }
  const target = SEL_FOLDER; const sub = [target]; let ch = true;
  while(ch){ ch = false; FOLDERS.forEach(function(f){ if(sub.indexOf(f.parent || '') >= 0 && sub.indexOf(f.name) < 0){ sub.push(f.name); ch = true; } }); }
  const parent = (FOLDERS.find(function(f){ return f.name === target; }) || {}).parent || '';
  const cnt = CONNS.filter(function(c){ return sub.indexOf(c.group || '') >= 0; }).length;
  if(!confirm('Удалить папку «' + target + '» и вложенные (' + (sub.length - 1) + ')? Компьютеры (' + cnt + ') переместятся в «' + (parent || ROOT_NAME) + '».')) return;
  FOLDERS = FOLDERS.filter(function(f){ return sub.indexOf(f.name) < 0; });
  CONNS.forEach(function(c){ if(sub.indexOf(c.group || '') >= 0) c.group = parent; });
  SEL_FOLDER = parent; saveData(); renderTree(); renderPcList(); sideMsg('Папка «' + target + '» удалена');
}

/* ===================== Плитки и список компьютеров ===================== */

function folderSubtree(name){
  const out = [name]; let ch = true;
  while(ch){ ch = false; FOLDERS.forEach(function(f){ if(out.indexOf(f.parent || '') >= 0 && out.indexOf(f.name) < 0){ out.push(f.name); ch = true; } }); }
  return out;
}
function listFor(name){
  if(name === '') return CONNS.slice();
  const sub = folderSubtree(name);
  return CONNS.filter(function(c){ return sub.indexOf(c.group || '') >= 0; });
}
function displayAddr(c){
  const h = c.host || '';
  return h + (h.slice(-1) === ':' ? '' : ':') + c.port;
}
function openConnection(c){
  const bridge = window.SiaApp;
  if(!bridge || typeof bridge.openServer !== 'function'){
    toast('Открыть компьютер можно только в приложении SiaDesk', 'err');
    return;
  }
  let err = '';
  try{ err = bridge.openServer(String(c.host), String(c.port), c.access === 'view' ? 'view' : 'full'); }
  catch(e){ toast('Не удалось открыть сервер: ' + e.message, 'err'); return; }
  if(err) toast(String(err), 'err');
}
function addGear(el, cls, name){
  const gear = document.createElement('button');
  gear.type = 'button'; gear.className = cls; gear.title = 'Настройки подключения'; gear.textContent = '⚙';
  gear.setAttribute('aria-label', 'Настройки подключения: ' + name);
  gear.addEventListener('click', function(e){ e.stopPropagation(); openConnSettings(name); });
  el.appendChild(gear);
}
function accessButton(c, cls){
  const view = c.access === 'view';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tile-access ' + (cls || '') + (view ? ' view' : ' full');
  b.innerHTML = view ? EYE_OFF_SVG : MOUSE_SVG;
  b.title = view ? 'Режим: только просмотр. Нажмите для полного доступа.'
                 : 'Режим: полный доступ. Нажмите для просмотра без управления.';
  b.setAttribute('aria-label', c.name + ': ' + (view ? 'только просмотр' : 'полный доступ') + '. Переключить режим');
  b.setAttribute('aria-pressed', view ? 'true' : 'false');
  /* Кнопка режима лежит поверх плитки. Гасим начало жеста, чтобы родитель
     никогда не воспринял нажатие на глаз/мышь как открытие компьютера. */
  ['pointerdown', 'touchstart', 'mousedown'].forEach(function(evt){
    b.addEventListener(evt, function(e){ e.stopPropagation(); }, { passive: true });
  });
  b.addEventListener('click', function(e){
    e.stopPropagation();
    c.access = view ? 'full' : 'view';
    saveData();
    renderPcList();
    toast(c.access === 'view' ? 'Только просмотр: ' + c.name : 'Полный доступ: ' + c.name, c.access === 'view' ? '' : 'ok');
  });
  return b;
}
function tileEl(c){
  const el = document.createElement('div'); el.className = 'pc-tile';
  el.innerHTML = '<div class="pc-tile-top"><button type="button" class="tile-gear" title="Настройки подключения" aria-label="Настройки подключения">⋮</button></div>'
    + '<div class="pc-thumb" aria-hidden="true"></div>'
    + '<div class="pc-bands"><div class="pc-band pc-folder"></div><div class="pc-band pc-band-name"></div><div class="pc-band pc-host"></div><div class="pc-port"></div></div>';
  /* Отдельная кнопка открытия под содержимым. Кнопки режима и настроек —
     её соседи поверх неё, а не вложенные элементы и не часть обработчика плитки. */
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'tile-open';
  opener.setAttribute('aria-label', 'Открыть ' + c.name + ', ' + displayAddr(c));
  opener.addEventListener('click', function(){ openConnection(c); });
  el.insertBefore(opener, el.firstChild);
  el.querySelector('.pc-folder').textContent = c.group || ROOT_NAME;
  el.querySelector('.pc-band-name').textContent = c.name;
  el.querySelector('.pc-host').textContent = c.host;
  el.querySelector('.pc-port').textContent = String(c.port);
  const top = el.querySelector('.pc-tile-top');
  top.insertBefore(accessButton(c, ''), top.firstChild);
  const menuBtn = el.querySelector('.tile-gear');
  menuBtn.addEventListener('click', function(e){ e.stopPropagation(); openConnSettings(c.name); });
  return el;
}
function rowEl(c){
  const el = document.createElement('div'); el.className = 'pc-row'; el.tabIndex = 0;
  el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Открыть ' + c.name + ', ' + displayAddr(c));
  el.innerHTML = '<div class="pc-thumb-sm">' + MONITOR_SVG + '</div><div class="pc-info"><div class="pc-name"></div><div class="pc-addr"></div></div>';
  el.querySelector('.pc-name').textContent = c.name;
  el.querySelector('.pc-addr').textContent = displayAddr(c);
  el.appendChild(accessButton(c, 'row-access'));
  addGear(el, 'row-gear', c.name);
  el.addEventListener('click', function(){ openConnection(c); });
  el.addEventListener('keydown', function(e){
    if(e.target !== el) return;
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openConnection(c); }
  });
  return el;
}
function renderPcList(){
  const box = $('pc-list'); if(!box) return;
  const q = ($('pc-search').value || '').trim().toLowerCase();
  const all = listFor(SEL_FOLDER);
  const list = all.filter(function(c){ return !q || (c.name || '').toLowerCase().indexOf(q) >= 0 || (c.host || '').toLowerCase().indexOf(q) >= 0 || displayAddr(c).toLowerCase().indexOf(q) >= 0; });
  $('pc-title').textContent = (SEL_FOLDER === '' ? 'Все компьютеры' : 'Папка «' + SEL_FOLDER + '»') + ' — ' + (q ? list.length + ' из ' + all.length : all.length) + ' шт.';
  box.className = VIEW === 'icons' ? 'pc-grid' : 'pc-list'; box.innerHTML = '';
  if(!list.length){
    const empty = document.createElement('div'); empty.className = 'empty-hint';
    if(q) empty.textContent = 'Ничего не найдено';
    else if(!CONNS.length){ empty.innerHTML = '<b>Пока нет компьютеров.</b><br>Нажмите «＋ Компьютер», укажите адрес и порт — появится плитка.'; }
    else empty.textContent = 'В этой папке нет компьютеров';
    box.appendChild(empty); return;
  }
  list.forEach(function(c){ box.appendChild(VIEW === 'icons' ? tileEl(c) : rowEl(c)); });
}
function setView(v){
  VIEW = v;
  $('view-icons').classList.toggle('active', v === 'icons');
  $('view-details').classList.toggle('active', v === 'details');
  $('view-icons').setAttribute('aria-pressed', v === 'icons' ? 'true' : 'false');
  $('view-details').setAttribute('aria-pressed', v === 'details' ? 'true' : 'false');
  renderPcList();
}

/* ===================== Экран подключения ===================== */

function openConnSettings(name){
  const c = CONNS.find(function(x){ return x.name === name; }); if(!c) return;
  EDIT_NAME = name;
  $('conn-modal-title').textContent = 'Настройки подключения';
  $('cm-name').value = c.name; $('cm-group').value = c.group || ''; $('cm-host').value = c.host || ''; $('cm-port').value = c.port || DEFAULT_PORT;
  $('cm-delete').classList.remove('hidden'); $('cm-msg').textContent = ''; fillGroupsList(); showEl('conn-modal', true);
}
function newServer(){
  EDIT_NAME = '';
  $('conn-modal-title').textContent = 'Новое подключение';
  $('cm-name').value = ''; $('cm-group').value = SEL_FOLDER || ''; $('cm-host').value = ''; $('cm-port').value = DEFAULT_PORT;
  $('cm-delete').classList.add('hidden'); $('cm-msg').textContent = ''; fillGroupsList(); showEl('conn-modal', true);
  setTimeout(function(){ try{ $('cm-name').focus(); }catch(e){} }, 50);
}
function closeConnSettings(){ showEl('conn-modal', false); EDIT_NAME = ''; const m = $('cm-msg'); if(m) m.textContent = ''; }
function saveConnSettings(){
  const name = $('cm-name').value.trim(), host = $('cm-host').value.trim(), port = cleanPort($('cm-port').value);
  const msg = $('cm-msg');
  if(!name){ msg.textContent = 'Укажите название компьютера.'; return; }
  if(!host || /\s/.test(host)){ msg.textContent = 'Укажите IP-адрес или имя компьютера (без пробелов).'; return; }
  if(!port){ msg.textContent = 'Укажите порт числом от 1 до 65535.'; return; }
  if(CONNS.some(function(x){ return x.name === name && x.name !== EDIT_NAME; })){ msg.textContent = 'Компьютер с таким названием уже есть.'; return; }
  const group = $('cm-group').value.trim();
  if(group) ensureFolder(group);
  const c = { name:name, group:group, host:host, port:port };
  if(EDIT_NAME && EDIT_NAME !== name) CONNS = CONNS.filter(function(x){ return x.name !== EDIT_NAME; });
  const i = CONNS.findIndex(function(x){ return x.name === name; });
  if(i >= 0) CONNS[i] = c; else CONNS.push(c);
  saveData(); closeConnSettings(); renderTree(); renderPcList(); sideMsg('Сохранено: ' + name);
}
function deleteConnSettings(){
  if(!EDIT_NAME) return;
  if(!confirm('Удалить подключение «' + EDIT_NAME + '»?')) return;
  const nm = EDIT_NAME;
  CONNS = CONNS.filter(function(x){ return x.name !== nm; });
  saveData(); closeConnSettings(); renderTree(); renderPcList(); sideMsg('Удалено: ' + nm);
}

/* ===================== События и старт ===================== */

$('btn-add').addEventListener('click', newServer);
$('btn-add-folder').addEventListener('click', addFolder);
$('btn-edit-folder').addEventListener('click', editFolder);
$('btn-del-folder').addEventListener('click', deleteFolder);
$('view-icons').addEventListener('click', function(){ setView('icons'); });
$('view-details').addEventListener('click', function(){ setView('details'); });
$('pc-search').addEventListener('input', renderPcList);
$('conn-form').addEventListener('submit', function(e){ e.preventDefault(); saveConnSettings(); });
$('cm-delete').addEventListener('click', deleteConnSettings);
$('cm-close').addEventListener('click', closeConnSettings);
$('conn-modal-close').addEventListener('click', closeConnSettings);
document.addEventListener('keydown', function(e){
  if(e.key === 'Escape' && !$('conn-modal').classList.contains('hidden')) closeConnSettings();
});
/** Системная кнопка «Назад» в Android: сначала закрывает форму, если она открыта. */
window.siaBack = function(){
  if(!$('conn-modal').classList.contains('hidden')){ closeConnSettings(); return true; }
  return false;
};

loadData();
renderTree();
renderPcList();
