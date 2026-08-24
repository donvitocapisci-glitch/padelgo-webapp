// =========================================================
// PadelGo — lógica de la app (jugador + panel de club)
// Todo lo que ves aquí lee y escribe datos REALES en Supabase.
// =========================================================

// Horario por defecto, solo como respaldo para pistas antiguas que todavía
// no tengan su propio horario guardado en la base de datos.
const DEFAULT_SLOTS = ['09:00','10:30','12:00','13:30','17:00','18:30','20:00','21:30'];

// Cada pista tiene sus propias horas de reserva (columna "slots" en Supabase),
// configurables desde el panel de club. Esta función centraliza cómo se leen.
function courtSlots(court){
  const list = (court && court.slots && court.slots.length) ? court.slots : DEFAULT_SLOTS;
  return [...list].sort();
}

let state = {
  configured: false,
  user: null,
  clubs: [],
  selectedClub: null,
  courts: [],
  selectedDay: 0,
  takenSet: new Set(),           // "<court_id>_<HH:MM>" ocupadas para el día seleccionado
  pendingBooking: null,          // {court, slotTime, day}
  myBookings: [],
  myClub: null,                  // club que administra el usuario actual (si es club_admin)
  adminCourts: [],
  adminBookings: [],
  adminDate: new Date().toISOString().slice(0,10),   // día que se está viendo en "Vista club"
};

function formatDateLong(iso){
  // new Date("YYYY-MM-DD") se interpreta en UTC; le añadimos hora para que
  // salga el día correcto sin desfases con la zona horaria del navegador.
  const d = new Date(iso + 'T12:00:00');
  const today = new Date().toISOString().slice(0,10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0,10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0,10);
  if (iso === today) return 'Hoy · ' + d.toLocaleDateString('es-ES', {day:'numeric', month:'long'});
  if (iso === tomorrow) return 'Mañana · ' + d.toLocaleDateString('es-ES', {day:'numeric', month:'long'});
  if (iso === yesterday) return 'Ayer · ' + d.toLocaleDateString('es-ES', {day:'numeric', month:'long'});
  return d.toLocaleDateString('es-ES', {weekday:'long', day:'numeric', month:'long'});
}

let currentTab = 'home';
const contentEl = () => document.getElementById('content');
const setSubtitle = (t) => { document.getElementById('topSubtitle').textContent = t; };

function dayLabels(){
  const days = [];
  const names = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  const today = new Date();
  for(let i=0;i<7;i++){
    const d = new Date(today); d.setDate(today.getDate()+i);
    days.push({
      label: i===0?'Hoy':names[d.getDay()],
      shortDate: d.getDate()+'/'+(d.getMonth()+1),
      iso: d.toISOString().slice(0,10),
      key: i,
    });
  }
  return days;
}

function euros(cents){ return (cents/100).toFixed(2).replace('.', ',') + ' €'; }

// Texto de precio de una pista: si tiene precio "con luz" distinto, se
// muestran los dos — el precio final depende de si hace falta luz y se
// confirma y paga en el club, la app no lo calcula automáticamente.
function priceLabel(court){
  if (court.price_cents_light && court.price_cents_light !== court.price_cents){
    return `${euros(court.price_cents)} sin luz · ${euros(court.price_cents_light)} con luz`;
  }
  return euros(court.price_cents);
}

// ---------------------------------------------------------
// Arranque
// ---------------------------------------------------------
async function init(){
  const cfg = window.PADELGO_CONFIG;
  const looksUnconfigured = !cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('TU-PROYECTO');
  if (looksUnconfigured){
    showSetupScreen();
    return;
  }
  state.configured = true;

  try{
    const { data: { session } } = await sb.auth.getSession();
    state.user = session ? session.user : null;
  }catch(e){ /* seguimos sin sesión */ }

  sb.auth.onAuthStateChange((_event, session) => {
    state.user = session ? session.user : null;
    if (currentTab === 'profile') render();
    refreshMyClub();
  });

  document.getElementById('connStatus').textContent = '✅ Conectado a Supabase';
  await loadClubs();
  await refreshMyClub();
  render();
}

function showSetupScreen(){
  document.getElementById('connStatus').textContent = '⚠️ Falta configurar Supabase (edita js/config.js)';
  contentEl().innerHTML = `
    <h2 class="screen-title">Configura tu proyecto</h2>
    <div class="card">
      <p class="muted">Esta app está lista para conectarse a una base de datos real, pero
      todavía tiene la configuración de ejemplo. Abre <strong>js/config.js</strong> y
      pega la URL y la "anon key" públicas de tu proyecto de Supabase (Project Settings → API).
      Consulta <strong>DEPLOY.md</strong> para el paso a paso completo.</p>
    </div>
  `;
}

// ---------------------------------------------------------
// Navegación
// ---------------------------------------------------------
function goTab(tab){
  currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab));
  render();
}

function render(){
  if(!state.configured) return;
  if(currentTab==='home') return renderHome();
  if(currentTab==='book') return renderBook();
  if(currentTab==='confirm') return renderConfirm();
  if(currentTab==='success') return renderSuccess();
  if(currentTab==='bookings') return renderBookings();
  if(currentTab==='profile') return renderProfile();
}

// ---------------------------------------------------------
// Datos: clubs / pistas / disponibilidad
// ---------------------------------------------------------
async function loadClubs(){
  const { data, error } = await sb.from('clubs').select('id,name,address').order('created_at');
  if (error){ console.error(error); state.clubs = []; return; }
  state.clubs = data || [];
  if (!state.selectedClub && state.clubs.length) state.selectedClub = state.clubs[0];
}

async function loadCourtsForSelectedClub(){
  if (!state.selectedClub) { state.courts = []; return; }
  const { data, error } = await sb.from('courts')
    .select('id,name,court_type,price_cents,price_cents_light,slot_minutes,slots')
    .eq('club_id', state.selectedClub.id)
    .eq('active', true)
    .order('name');
  if (error){ console.error(error); state.courts = []; return; }
  state.courts = data || [];
}

async function loadAvailabilityForSelectedDay(){
  const days = dayLabels();
  const iso = days[state.selectedDay].iso;
  const courtIds = state.courts.map(c=>c.id);
  state.takenSet = new Set();
  if (!courtIds.length) return;
  const { data, error } = await sb.from('bookings')
    .select('court_id,start_time,status')
    .in('court_id', courtIds)
    .eq('booking_date', iso)
    .neq('status', 'cancelled');
  if (error){ console.error(error); return; }
  (data||[]).forEach(b=>{
    state.takenSet.add(b.court_id + '_' + b.start_time.slice(0,5));
  });
}

// ---------------------------------------------------------
// HOME
// ---------------------------------------------------------
function renderHome(){
  setSubtitle('Elige tu club');
  if (!state.clubs.length){
    contentEl().innerHTML = `<h2 class="screen-title">Clubs</h2><p class="muted">Todavía no hay clubs dados de alta. Añade uno desde el panel de club.</p>`;
    return;
  }
  contentEl().innerHTML = `
    <h2 class="screen-title">Clubs disponibles</h2>
    ${state.clubs.map(c=>`
      <div class="card club-card" onclick="selectClub('${c.id}')">
        <div class="club-thumb"></div>
        <div class="club-info">
          <div class="club-name">${escapeHtml(c.name)}</div>
          <div class="club-meta">${escapeHtml(c.address || '')}</div>
        </div>
      </div>
    `).join('')}
  `;
}

async function selectClub(id){
  state.selectedClub = state.clubs.find(c=>c.id===id) || state.selectedClub;
  await loadCourtsForSelectedClub();
  await loadAvailabilityForSelectedDay();
  goTab('book');
}

// ---------------------------------------------------------
// BOOK
// ---------------------------------------------------------
async function renderBook(){
  if (!state.selectedClub && state.clubs.length){ state.selectedClub = state.clubs[0]; }
  if (!state.selectedClub){ goTab('home'); return; }
  setSubtitle(state.selectedClub.name);

  if (!state.courts.length){
    contentEl().innerHTML = `<div class="spinner"></div>`;
    await loadCourtsForSelectedClub();
    await loadAvailabilityForSelectedDay();
  }

  const days = dayLabels();
  let html = `<h2 class="screen-title">Disponibilidad</h2>`;
  html += `<div class="chip-row">`;
  days.forEach(d=>{
    html += `<div class="chip ${state.selectedDay===d.key?'active':''}" onclick="pickDay(${d.key})">${d.label}<span class="d">${d.shortDate}</span></div>`;
  });
  html += `</div>`;

  if (!state.courts.length){
    html += `<p class="muted">Este club todavía no tiene pistas configuradas.</p>`;
  }

  state.courts.forEach((court)=>{
    html += `<div class="court-block">
      <div class="court-head">
        <span class="cname">${escapeHtml(court.name)}</span>
        <span class="ctype">${escapeHtml(court.court_type)} · ${priceLabel(court)}</span>
      </div>
      <div class="slots">`;
    courtSlots(court).forEach((s)=>{
      const taken = state.takenSet.has(court.id + '_' + s);
      const isSel = state.pendingBooking && state.pendingBooking.court.id===court.id && state.pendingBooking.slotTime===s;
      html += `<div class="slot ${taken?'taken':''} ${isSel?'selected':''}" ${taken?'':`onclick="pickSlot('${court.id}', '${s}')"`}>${s}</div>`;
    });
    html += `</div></div>`;
  });

  contentEl().innerHTML = html;
}

async function pickDay(k){
  state.selectedDay = k;
  state.pendingBooking = null;
  contentEl().innerHTML = `<div class="spinner"></div>`;
  await loadAvailabilityForSelectedDay();
  renderBook();
}

function pickSlot(courtId, slotTime){
  const court = state.courts.find(c=>c.id===courtId);
  state.pendingBooking = { court, slotTime, day: state.selectedDay };
  goTab('confirm');
}

// ---------------------------------------------------------
// CONFIRM
// ---------------------------------------------------------
function renderConfirm(){
  const b = state.pendingBooking;
  if (!b){ goTab('book'); return; }
  const days = dayLabels();
  const dayLabel = days.find(d=>d.key===b.day);
  setSubtitle('Confirmar reserva');

  if (!state.user){
    contentEl().innerHTML = `
      <h2 class="screen-title">Inicia sesión para reservar</h2>
      <p class="muted">Te enviamos un enlace mágico por email, sin contraseña.</p>
      <div id="loginArea">${loginFormHtml()}</div>
      <button class="btn-secondary" onclick="goTab('book')">Volver</button>
    `;
    wireLoginForm();
    return;
  }

  contentEl().innerHTML = `
    <h2 class="screen-title">Resumen</h2>
    <div class="card">
      <div class="summary-row"><span class="label">Club</span><span class="value">${escapeHtml(state.selectedClub.name)}</span></div>
      <div class="summary-row"><span class="label">Pista</span><span class="value">${escapeHtml(b.court.name)} · ${escapeHtml(b.court.court_type)}</span></div>
      <div class="summary-row"><span class="label">Fecha</span><span class="value">${dayLabel.label} ${dayLabel.shortDate}</span></div>
      <div class="summary-row"><span class="label">Hora</span><span class="value">${b.slotTime} (${b.court.slot_minutes} min)</span></div>
      <div class="summary-row"><span class="label">Precio</span><span class="value">${priceLabel(b.court)}</span></div>
    </div>

    <div class="banner info">🏢 Pagas directamente en el club, al llegar a jugar${b.court.price_cents_light ? ' — el precio final depende de si hace falta luz' : ''}.</div>

    <div id="confirmError"></div>
    <button class="btn-primary" id="confirmBtn" onclick="confirmBooking()">Confirmar reserva</button>
    <button class="btn-secondary" onclick="goTab('book')">Volver</button>
  `;
}

function loginFormHtml(){
  return `
    <input type="email" id="loginEmail" placeholder="tu@email.com" autocomplete="email">
    <button class="btn-primary" id="loginBtn" onclick="sendMagicLink()">Enviar enlace de acceso</button>
    <div id="loginMsg" class="muted" style="margin-top:8px;"></div>
  `;
}
function wireLoginForm(){ /* placeholder for future keyboard handling */ }

async function sendMagicLink(){
  const email = document.getElementById('loginEmail').value.trim();
  const msg = document.getElementById('loginMsg');
  if (!email){ msg.textContent = 'Escribe un email válido.'; return; }
  document.getElementById('loginBtn').disabled = true;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href } });
  document.getElementById('loginBtn').disabled = false;
  msg.textContent = error ? ('Error: ' + error.message) : '✅ Revisa tu email y pulsa el enlace para entrar.';
}

async function confirmBooking(){
  const b = state.pendingBooking;
  const days = dayLabels();
  const dayLabel = days.find(d=>d.key===b.day);
  const btn = document.getElementById('confirmBtn');
  const errBox = document.getElementById('confirmError');
  btn.disabled = true; btn.textContent = 'Procesando…';
  errBox.innerHTML = '';

  try{
    const { data: booking, error } = await sb.from('bookings').insert({
      court_id: b.court.id,
      user_id: state.user.id,
      player_name: state.user.user_metadata?.full_name || state.user.email,
      player_email: state.user.email,
      booking_date: dayLabel.iso,
      start_time: b.slotTime,
      price_cents: b.court.price_cents,
      status: 'confirmed',
      payment_method: 'pay_at_club',
    }).select().single();

    if (error) throw error;

    state.pendingBooking = null;
    state.lastBooking = { ...booking, clubName: state.selectedClub.name, dayLabel: dayLabel.label + ' ' + dayLabel.shortDate };
    await loadAvailabilityForSelectedDay();
    goTab('success');
  }catch(e){
    console.error(e);
    errBox.innerHTML = `<div class="banner error">⚠️ ${escapeHtml(e.message || 'No se pudo completar la reserva. ¿Ya está ocupada esa hora?')}</div>`;
    btn.disabled = false; btn.textContent = 'Confirmar reserva';
  }
}

// ---------------------------------------------------------
// SUCCESS
// ---------------------------------------------------------
function renderSuccess(){
  setSubtitle('¡Reserva confirmada!');
  const last = state.lastBooking;
  contentEl().innerHTML = `
    <div class="success-wrap">
      <div class="success-icon">✓</div>
      <h2 class="screen-title" style="text-align:center;">¡Todo listo!</h2>
      <p class="muted">${last ? `Tu pista en <strong>${escapeHtml(last.clubName)}</strong> está reservada para el ${last.dayLabel} a las ${last.start_time?.slice(0,5)}.` : 'Reserva confirmada.'}</p>
      <button class="btn-primary" onclick="goTab('bookings')">Ver mis reservas</button>
      <button class="btn-secondary" onclick="goTab('home')">Volver al inicio</button>
    </div>
  `;
}

// ---------------------------------------------------------
// BOOKINGS (mías)
// ---------------------------------------------------------
async function renderBookings(){
  setSubtitle('Tus próximas reservas');
  if (!state.user){
    contentEl().innerHTML = `
      <h2 class="screen-title">Mis reservas</h2>
      <p class="muted">Inicia sesión para ver tus reservas.</p>
      ${loginFormHtml()}
    `;
    return;
  }
  contentEl().innerHTML = `<div class="spinner"></div>`;
  const { data, error } = await sb.from('bookings')
    .select('id, booking_date, start_time, status, price_cents, court_id, courts(name, club_id, clubs(name))')
    .eq('user_id', state.user.id)
    .order('booking_date', { ascending: true });

  if (error){
    contentEl().innerHTML = `<div class="banner error">No se pudieron cargar tus reservas.</div>`;
    return;
  }
  state.myBookings = data || [];
  if (!state.myBookings.length){
    contentEl().innerHTML = `<h2 class="screen-title">Mis reservas</h2><p class="muted">Todavía no tienes reservas. ¡Reserva tu primera pista!</p>`;
    return;
  }
  contentEl().innerHTML = `<h2 class="screen-title">Mis reservas</h2>` + state.myBookings.map((b)=>{
    const clubName = b.courts?.clubs?.name || '';
    const courtName = b.courts?.name || '';
    const statusLabel = { confirmed:'Confirmada', pending:'Pendiente de pago', cancelled:'Cancelada' }[b.status] || b.status;
    return `
    <div class="booking-item">
      <div class="top">
        <div>
          <div class="club">${escapeHtml(clubName)}</div>
          <div class="meta">${escapeHtml(courtName)} · ${b.booking_date} · ${b.start_time.slice(0,5)}</div>
        </div>
        <span class="status-pill ${b.status}">${statusLabel}</span>
      </div>
      ${b.status!=='cancelled' ? `<button class="link-cancel" onclick="cancelBooking('${b.id}')">Cancelar reserva</button>` : ''}
    </div>`;
  }).join('');
}

async function cancelBooking(id){
  const { error } = await sb.from('bookings').update({ status:'cancelled' }).eq('id', id);
  if (error){ console.error(error); return; }
  renderBookings();
}

// ---------------------------------------------------------
// PROFILE
// ---------------------------------------------------------
function renderProfile(){
  setSubtitle('Tu perfil');
  if (!state.user){
    contentEl().innerHTML = `
      <h2 class="screen-title">Perfil</h2>
      <p class="muted">Inicia sesión para gestionar tu cuenta y reservas.</p>
      ${loginFormHtml()}
    `;
    return;
  }
  contentEl().innerHTML = `
    <h2 class="screen-title">Perfil</h2>
    <div class="card">
      <div class="summary-row"><span class="label">Email</span><span class="value">${escapeHtml(state.user.email)}</span></div>
      <div class="summary-row"><span class="label">Club favorito</span><span class="value">${state.selectedClub? escapeHtml(state.selectedClub.name) : '—'}</span></div>
    </div>
    <button class="btn-secondary" onclick="logout()">Cerrar sesión</button>
  `;
}

async function logout(){
  await sb.auth.signOut();
  state.user = null;
  renderProfile();
}

// ---------------------------------------------------------
// Rol / vista de club
// ---------------------------------------------------------
function setRole(role){
  document.getElementById('btn-role-player').classList.toggle('active', role==='player');
  document.getElementById('btn-role-admin').classList.toggle('active', role==='admin');
  document.getElementById('phoneWrap').style.display = role==='player' ? 'block' : 'none';
  document.getElementById('adminPanel').style.display = role==='admin' ? 'block' : 'none';
  if (role==='admin') renderAdmin();
}

async function refreshMyClub(){
  if (!state.user){ state.myClub = null; return; }
  const { data, error } = await sb.from('clubs').select('id,name,address').eq('owner_id', state.user.id).limit(1);
  if (error){ console.error(error); return; }
  state.myClub = (data && data[0]) || null;
  if (document.getElementById('adminPanel').style.display !== 'none') renderAdmin();
}

async function renderAdmin(){
  const body = document.getElementById('adminBody');
  document.getElementById('adminDate').textContent = formatDateLong(state.adminDate);

  if (!state.user){
    document.getElementById('adminClubName').textContent = 'Panel del club';
    body.innerHTML = `
      <p class="muted">Inicia sesión (desde "Vista jugador" → Perfil) con el email que registraste como
      administrador del club para ver tu panel.</p>
    `;
    return;
  }
  if (!state.myClub){
    document.getElementById('adminClubName').textContent = 'Panel del club';
    body.innerHTML = `
      <p class="muted">Tu usuario (<strong>${escapeHtml(state.user.email)}</strong>) todavía no está
      vinculado a ningún club. Consulta <strong>DEPLOY.md</strong> para vincular tu club (una sola
      instrucción SQL en Supabase).</p>
    `;
    return;
  }

  document.getElementById('adminClubName').textContent = 'Panel del club — ' + state.myClub.name;
  body.innerHTML = `<div class="spinner"></div>`;

  const { data: courts } = await sb.from('courts').select('id,name,court_type,price_cents,price_cents_light,slot_minutes,slots').eq('club_id', state.myClub.id).order('name');
  state.adminCourts = courts || [];

  const courtIds = state.adminCourts.map(c=>c.id);
  let bookings = [];
  if (courtIds.length){
    const { data } = await sb.from('bookings')
      .select('id,start_time,status,payment_method,price_cents,player_name,court_id')
      .in('court_id', courtIds)
      .eq('booking_date', state.adminDate)
      .neq('status','cancelled')
      .order('start_time');
    bookings = data || [];
  }
  state.adminBookings = bookings;

  const totalSlots = state.adminCourts.reduce((sum,c)=>sum+courtSlots(c).length, 0);
  const occPct = totalSlots ? Math.round((bookings.length/totalSlots)*100) : 0;
  const revenue = bookings.reduce((sum,b)=>sum + (b.price_cents||0), 0);

  const courtsHtml = state.adminCourts.map(c=>{
    const count = bookings.filter(b=>b.court_id===c.id).length;
    const total = courtSlots(c).length || 1;
    const pct = Math.min(100, Math.round((count/total)*100));
    return `<div class="admin-court-row" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border);">
      <span style="width:110px;font-size:13px;font-weight:600;color:var(--ink-900);">${escapeHtml(c.name)}</span>
      <div style="flex:1;height:10px;background:var(--surface-2);border-radius:6px;overflow:hidden;">
        <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,var(--green-500),var(--green-700));border-radius:6px;"></div>
      </div>
      <span style="width:38px;text-align:right;font-size:12.5px;font-weight:700;">${pct}%</span>
    </div>`;
  }).join('') || `<p class="muted">Este club aún no tiene pistas. Añádelas desde Supabase (tabla "courts") o pídeme que te dé el SQL.</p>`;

  const rows = bookings.map(b=>{
    const court = state.adminCourts.find(c=>c.id===b.court_id);
    return `<tr>
      <td>${b.start_time.slice(0,5)}</td>
      <td>${escapeHtml(court ? court.name : '')}</td>
      <td>${escapeHtml(b.player_name || '')}</td>
      <td><span class="tag ${b.payment_method==='card' ? 'paid':'pending'}">${b.payment_method==='card' ? 'Pagado online' : (b.payment_method==='pay_at_club' ? 'Pagar en club' : 'Pendiente')}</span></td>
      <td><button class="link-cancel" style="margin-top:0;" onclick="adminCancelBooking('${b.id}')">Cancelar</button></td>
    </tr>`;
  }).join('') || `<tr><td colspan="5" class="muted">Sin reservas ese día.</td></tr>`;

  const dateLabel = formatDateLong(state.adminDate);

  body.innerHTML = `
    <div class="card" style="display:flex;align-items:center;gap:10px;padding:12px;">
      <button class="btn-secondary" style="width:auto;margin:0;padding:9px 14px;" onclick="adminShiftDate(-1)">◀</button>
      <input type="date" id="adminDatePicker" value="${state.adminDate}" onchange="adminChangeDate(this.value)"
        style="flex:1;padding:10px;border:1px solid var(--border);border-radius:10px;font-size:13.5px;font-family:inherit;">
      <button class="btn-secondary" style="width:auto;margin:0;padding:9px 14px;" onclick="adminShiftDate(1)">▶</button>
      <button class="btn-secondary" style="width:auto;margin:0;padding:9px 14px;" onclick="adminGoToday()">Hoy</button>
    </div>

    <div class="stat-row">
      <div class="stat-tile"><div class="num">${bookings.length}</div><div class="lbl">Reservas · ${escapeHtml(dateLabel)}</div></div>
      <div class="stat-tile"><div class="num">${occPct}%</div><div class="lbl">Ocupación ese día</div></div>
      <div class="stat-tile"><div class="num">${euros(revenue)}</div><div class="lbl">Ingresos ese día*</div></div>
    </div>
    <p class="muted" style="margin-top:-8px;">*Estimado con el precio sin luz de cada pista; las reservas marcadas "con luz" al añadirlas manualmente sí cuentan con su precio real.</p>
    <div class="admin-section-title">Ocupación por pista</div>
    ${courtsHtml}
    <div class="admin-section-title">Reservas — ${escapeHtml(dateLabel)}</div>
    <table class="admin-table">
      <thead><tr><th>Hora</th><th>Pista</th><th>Jugador</th><th>Pago</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="admin-section-title">Horarios por pista</div>
    <p class="muted" style="margin-top:-6px;">Elige a qué horas se puede reservar cada pista. Puedes poner horas distintas en cada una (por ejemplo, si una pista cierra antes que otra).</p>
    ${schedulesEditorHtml()}

    <div class="admin-section-title">Añadir reserva manual (recepción) — ${escapeHtml(dateLabel)}</div>
    <div class="card">
      <input type="text" id="manualName" placeholder="Nombre del jugador">
      <select id="manualCourt" onchange="refreshManualTimeOptions()" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:12px;font-size:13.5px;margin-bottom:10px;">
        ${state.adminCourts.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
      </select>
      <select id="manualTime" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:12px;font-size:13.5px;margin-bottom:10px;">
        ${courtSlots(state.adminCourts[0]).map(s=>`<option value="${s}">${s}</option>`).join('')}
      </select>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-900);margin-bottom:12px;">
        <input type="checkbox" id="manualLight" style="accent-color:var(--green-700);"> Con luz
      </label>
      <button class="btn-primary" onclick="addManualBooking()">+ Añadir reserva</button>
      <div id="manualMsg" class="muted" style="margin-top:8px;"></div>
    </div>
  `;
}

function adminChangeDate(iso){
  if (!iso) return;
  state.adminDate = iso;
  renderAdmin();
}
function adminShiftDate(deltaDays){
  const d = new Date(state.adminDate + 'T12:00:00');
  d.setDate(d.getDate() + deltaDays);
  state.adminDate = d.toISOString().slice(0,10);
  renderAdmin();
}
function adminGoToday(){
  state.adminDate = new Date().toISOString().slice(0,10);
  renderAdmin();
}

function refreshManualTimeOptions(){
  const courtId = document.getElementById('manualCourt').value;
  const court = state.adminCourts.find(c=>c.id===courtId);
  const timeSel = document.getElementById('manualTime');
  timeSel.innerHTML = courtSlots(court).map(s=>`<option value="${s}">${s}</option>`).join('');
}

// ---------------------------------------------------------
// Horarios por pista (editor de horas disponibles)
// ---------------------------------------------------------
function schedulesEditorHtml(){
  return state.adminCourts.map(c=>{
    const chips = courtSlots(c).map(s=>`
      <span class="chip" style="display:inline-flex;align-items:center;gap:6px;cursor:default;">
        ${s}
        <button type="button" onclick="adminRemoveSlot('${c.id}','${s}')"
          style="border:none;background:none;color:inherit;font-weight:800;cursor:pointer;padding:0;line-height:1;">×</button>
      </span>`).join('');
    return `
      <div class="card" style="margin-bottom:10px;">
        <div style="font-weight:700;font-size:13.5px;color:var(--ink-900);margin-bottom:8px;">${escapeHtml(c.name)}</div>
        <div class="chip-row" style="flex-wrap:wrap;overflow-x:visible;margin-bottom:10px;">
          ${chips || '<span class="muted">Sin horas configuradas.</span>'}
        </div>
        <div style="display:flex;gap:8px;">
          <input type="time" id="newSlot_${c.id}" style="flex:1;padding:10px;border:1px solid var(--border);border-radius:10px;font-size:13.5px;font-family:inherit;">
          <button class="btn-secondary" style="width:auto;margin:0;padding:9px 14px;" onclick="adminAddSlot('${c.id}')">+ Añadir hora</button>
        </div>
      </div>`;
  }).join('') || `<p class="muted">Este club aún no tiene pistas.</p>`;
}

async function adminAddSlot(courtId){
  const input = document.getElementById('newSlot_' + courtId);
  const value = (input.value || '').trim();
  if (!value){ return; }
  const court = state.adminCourts.find(c=>c.id===courtId);
  if (!court) return;
  const current = courtSlots(court);
  if (current.includes(value)){ input.value=''; return; }
  const updated = [...current, value].sort();
  await adminSaveSlots(courtId, updated);
}

async function adminRemoveSlot(courtId, slotTime){
  const court = state.adminCourts.find(c=>c.id===courtId);
  if (!court) return;
  const updated = courtSlots(court).filter(s=>s!==slotTime);
  await adminSaveSlots(courtId, updated);
}

async function adminSaveSlots(courtId, updatedSlots){
  const { error } = await sb.from('courts').update({ slots: updatedSlots }).eq('id', courtId);
  if (error){ console.error(error); alert('No se pudo guardar el horario: ' + error.message); return; }
  const court = state.adminCourts.find(c=>c.id===courtId);
  if (court) court.slots = updatedSlots;
  renderAdmin();
}

async function adminCancelBooking(id){
  const { error } = await sb.from('bookings').update({ status:'cancelled' }).eq('id', id);
  if (error){ console.error(error); return; }
  renderAdmin();
}

async function addManualBooking(){
  const name = document.getElementById('manualName').value.trim();
  const courtId = document.getElementById('manualCourt').value;
  const time = document.getElementById('manualTime').value;
  const withLight = document.getElementById('manualLight').checked;
  const msg = document.getElementById('manualMsg');
  if (!name){ msg.textContent = 'Escribe el nombre del jugador.'; return; }
  const court = state.adminCourts.find(c=>c.id===courtId);
  const price = court ? (withLight && court.price_cents_light ? court.price_cents_light : court.price_cents) : 0;

  const { error } = await sb.from('bookings').insert({
    court_id: courtId,
    player_name: name,
    booking_date: state.adminDate,
    start_time: time,
    price_cents: price,
    status: 'confirmed',
    payment_method: 'pay_at_club',
  });
  msg.textContent = error ? ('Error: ' + error.message + ' (¿esa hora ya está ocupada?)') : '✅ Reserva añadida.';
  if (!error) renderAdmin();
}

// ---------------------------------------------------------
// Utilidades
// ---------------------------------------------------------
function escapeHtml(str){
  return String(str ?? '').replace(/[&<>"']/g, (m) => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[m]));
}

// PWA: registra el service worker
if ('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}

init();
