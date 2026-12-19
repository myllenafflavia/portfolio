'use strict';
/* Entre Refeições — MVP. Dados ficam apenas neste aparelho (localStorage). */
const KEY = 'entre-refeicoes:v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const pad = n => String(n).padStart(2, '0');
const dstr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tstr = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addDays = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const DAYS = [['seg','Segunda'],['ter','Terça'],['qua','Quarta'],['qui','Quinta'],['sex','Sexta'],['sab','Sábado'],['dom','Domingo']];
const MEAL_TYPES = ['Café da manhã','Lanche da manhã','Almoço','Lanche da tarde','Jantar','Ceia','Refeição fora de casa','Outro'];
const CATS = ['Proteínas','Grãos e acompanhamentos','Frutas','Laticínios e alternativas','Lanches','Outros'];

/* Padrões iniciais: rotina e repertório. Nenhum dado de saúde ou peso é embutido. */
const defaults = () => ({
  onboarded: false, name: '', consent: false,
  routine: { wake: '06:40', sleep: '22:30', meals: [
    { id: uid(), type: 'Café da manhã', time: '08:00' }, { id: uid(), type: 'Almoço', time: '12:30' },
    { id: uid(), type: 'Lanche da tarde', time: '16:00' }, { id: uid(), type: 'Jantar', time: '19:00' }] },
  foods: {
    'Proteínas': ['Filé de peito de frango', 'Peixe', 'Carne guisada', 'Feijão'],
    'Grãos e acompanhamentos': ['Arroz', 'Salada'],
    'Frutas': ['Banana', 'Maçã', 'Pera'],
    'Laticínios e alternativas': ['Queijo', 'Iogurte'],
    'Lanches': [], 'Outros': ['Café'] },
  restrictions: ['Não consumo mamão', 'Não consumo sardinha', 'Não consumo carne de porco', 'Evito ovos no trabalho', 'Intolerância à lactose'],
  goals: { weightRef: '', weightGoal: '', showWeight: true },
  meals: [], checkins: [], hunger: [], episodes: [], delivery: [], snackLog: [], weights: [], milestones: {},
  plan: {}, shopping: [], chat: []
});
const GAS = typeof google !== 'undefined' && !!(google.script && google.script.run);
let S = load();
function load() { try { return Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return defaults(); } }
const store = { set(v) { try { localStorage.setItem(KEY, v); } catch {} }, del() { try { localStorage.removeItem(KEY); } catch {} } };
function save() { S.updatedAt = Date.now(); store.set(JSON.stringify(S)); pushRemote(); if (typeof syncSoon === 'function') syncSoon(); }
const ui = { tab: 'day', sub: null };

/* ---------- utilitários de dados ---------- */
const allFoods = () => Object.entries(S.foods).flatMap(([c, l]) => l.map(n => ({ n, c })));
const mealsOn = d => S.meals.filter(m => m.date === d).sort((a, b) => a.time.localeCompare(b.time));
const lastN = (arr, n) => arr.filter(x => x.date >= dstr(addDays(-(n - 1))));
const hasSnack = (d = dstr()) => (S.snackLog.find(x => x.date === d) || {}).has;
const greeting = () => { const h = new Date().getHours(); return (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + (S.name ? ', ' + S.name : ''); };
const dateLabel = () => new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
function nextMeal() {
  const now = tstr(), done = mealsOn(dstr()).map(m => m.type);
  const pend = S.routine.meals.filter(m => !done.includes(m.type)).sort((a, b) => a.time.localeCompare(b.time));
  return pend.find(m => m.time >= now) || pend[0] || null;
}
const hoursSince = () => { const m = mealsOn(dstr()).filter(x => x.time <= tstr()).pop(); if (!m) return null; const [h, mi] = m.time.split(':').map(Number); const n = new Date(); return Math.max(0, (n.getHours() * 60 + n.getMinutes() - h * 60 - mi) / 60); };
const hungerWord = v => v == 0 ? 'nenhuma fome' : v <= 3 ? 'fome leve' : v <= 6 ? 'fome moderada' : v <= 8 ? 'fome intensa' : 'fome muito intensa';
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

/* ---------- shell ---------- */
const TABS = [['day','Meu dia','☼'],['food','Alimentação','◍'],['hunger','Minha fome','◐'],['org','Organização','▤'],['progress','Progresso','↗'],['lib','Biblioteca','❦']];
function render() {
  const app = $('#app'), nav = $('#nav');
  if (!S.onboarded) { nav.className = 'hide'; app.innerHTML = onboarding(); window.scrollTo(0, 0); return; }
  nav.className = '';
  nav.innerHTML = TABS.map(([k, l, i]) => `<button data-a="tab" data-k="${k}" ${ui.tab === k && !ui.sub ? 'aria-current="page"' : ''}><span class="i" aria-hidden="true">${i}</span>${l}</button>`).join('');
  const views = { day: vDay, food: vFood, hunger: vHunger, org: vOrg, progress: vProgress, lib: vLib };
  app.innerHTML = ui.sub === 'chat' ? vChat() : views[ui.tab]();
  if (ui.sub === 'chat') { const c = $('#chatlog'); if (c) c.scrollTop = c.scrollHeight; }
}
const go = (tab, sub = null) => { ui.tab = tab; ui.sub = sub; render(); window.scrollTo(0, 0); };
function sheet(html) { const s = $('#sheet'); s.hidden = false; s.innerHTML = `<div class="in" role="dialog" aria-modal="true">${html}</div>`; }
let pendingConfirm = null;
const notice = m => sheet(`<p>${esc(m)}</p><button data-a="close">Ok</button>`);
const confirmBox = (m, fn) => { pendingConfirm = fn; sheet(`<p>${esc(m)}</p><div class="row"><button class="ghost" data-a="close">Cancelar</button><button class="terra" data-a="doconfirm">Confirmar</button></div>`); };
const closeSheet = () => { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; };
const rng = (id, label, v = 0, hint = '0 = nenhuma · 10 = máxima') => `<label>${label} <b id="${id}v">${v}</b>${hint ? `<span class="muted small"> ${hint}</span>` : ''}<input type="range" min="0" max="10" value="${v}" name="${id}" oninput="document.getElementById('${id}v').textContent=this.value"></label>`;

/* ---------- onboarding ---------- */
function onboarding() {
  const step = ui.ob || 0;
  const steps = [
    `<h1>Entre Refeições</h1><p class="muted">Comer bem precisa caber na sua vida.</p>
     <div class="card"><p>Aqui você organiza refeições, entende sua fome e planeja a semana — sem contar calorias, sem notas, sem julgamento.</p>
     <p class="small muted">Este app não é terapia, não substitui acompanhamento nutricional ou psicológico e não faz diagnóstico.</p></div>
     <div class="card sand"><label class="chk"><input type="checkbox" id="consent" ${S.consent ? 'checked' : ''}> Concordo em guardar meus registros (dados sensíveis) neste aparelho. Nada é enviado a terceiros; posso exportar ou apagar tudo quando quiser.</label></div>`,
    `<h2>Seu dia</h2><p class="muted">Já deixei uma rotina inicial. Ajuste o que quiser — dá para editar depois.</p>
     <div class="card"><label>Como quer ser chamada?<input id="obname" value="${esc(S.name)}" autocomplete="given-name"></label>
     <div class="grid"><label>Acordo às<input type="time" id="obwake" value="${S.routine.wake}"></label><label>Durmo às<input type="time" id="obsleep" value="${S.routine.sleep}"></label></div>
     ${S.routine.meals.map(m => `<label>${esc(m.type)}<input type="time" data-meal="${m.id}" value="${m.time}"></label>`).join('')}</div>`,
    `<h2>Seu repertório</h2><p class="muted">Usarei só alimentos que você já come. Você pode adicionar outros a qualquer momento.</p>
     <div class="card">${Object.entries(S.foods).filter(([, l]) => l.length).map(([c, l]) => `<h3>${c}</h3><div class="chips">${l.map(f => `<span class="chip">${esc(f)}</span>`).join('')}</div>`).join('')}
     <h3>Preferências e restrições</h3><div class="chips">${S.restrictions.map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div></div>`,
    `<h2>Assistente</h2><div class="card"><p>O assistente usa seus registros para ajudar a organizar o dia e entender padrões. Ele separa o que <b>observou</b> do que é <b>hipótese</b>, não dá dieta, não ajusta medicação e não diagnostica.</p>
     <p class="small muted">Nesta versão ele funciona com regras locais, sem enviar seus dados para fora. Peso e metas são opcionais e ficam em Progresso.</p></div>`];
  return `<div>${steps[step]}</div><div class="row" style="margin-top:18px">${step ? '<button class="ghost" data-a="obprev">Voltar</button>' : '<span></span>'}<button data-a="obnext">${step === 3 ? 'Começar' : 'Continuar'}</button></div>
  <p class="muted small" style="text-align:center;margin-top:14px">Etapa ${step + 1} de 4</p>`;
}
function obNext() {
  const step = ui.ob || 0;
  if (step === 0) { if (!$('#consent').checked) { notice('Para continuar, confirme o consentimento de armazenamento local.'); return; } S.consent = true; }
  if (step === 1) { S.name = $('#obname').value.trim(); S.routine.wake = $('#obwake').value; S.routine.sleep = $('#obsleep').value; document.querySelectorAll('[data-meal]').forEach(i => { const m = S.routine.meals.find(x => x.id === i.dataset.meal); if (m && i.value) m.time = i.value; }); }
  if (step === 3) { S.onboarded = true; ui.ob = 0; save(); go('day'); return; }
  ui.ob = step + 1; save(); render(); window.scrollTo(0, 0);
}

/* ---------- Meu dia ---------- */
function vDay() {
  const today = mealsOn(dstr()), nm = nextMeal(), ci = S.checkins.find(c => c.date === dstr());
  const hs = hoursSince();
  return `<div class="row"><div><p class="muted" style="text-transform:capitalize;margin:0">${dateLabel()}</p><h1>${esc(greeting())}</h1></div><button class="soft sm" data-a="settings" aria-label="Ajustes">Ajustes</button></div>
  <button class="terra" style="width:100%;margin:8px 0" data-a="hard">Estou numa situação difícil agora</button>
  <div class="grid"><button data-a="addmeal">+ Registrar refeição</button><button class="ghost" data-a="chat">Falar com o assistente</button></div>
  <div class="card"><h3>Próxima refeição</h3>${nm ? `<p><b>${esc(nm.type)}</b> · ${nm.time}</p><button class="soft sm" data-a="tab" data-k="org">Ver planejamento</button>` : '<p class="muted">Todas as refeições previstas já foram registradas.</p>'}
  ${hs !== null && hs >= 4 ? `<p class="small muted" style="margin-top:10px">Já faz cerca de ${Math.round(hs)}h desde o último registro. Se estiver com fome, vale comer algo — sem precisar esperar o horário.</p>` : ''}</div>
  <div class="card"><h3>Linha do dia</h3>${S.routine.meals.length ? `<div class="tl">${S.routine.meals.slice().sort((a, b) => a.time.localeCompare(b.time)).map(p => { const r = today.find(m => m.type === p.type); return `<div class="it ${r ? 'done' : ''}"><div class="row"><span><b>${esc(p.type)}</b> <span class="muted">previsto ${p.time}</span></span>${r ? `<span class="chip on">${r.time}</span>` : ''}</div>${r ? `<div class="small muted">${esc(r.foods.join(', ') || 'sem detalhes')}${r.hungerBefore !== '' && r.hungerBefore != null ? ` · fome antes ${r.hungerBefore}/10` : ''}${r.satisfaction !== '' && r.satisfaction != null ? ` · satisfação ${r.satisfaction}/10` : ''}${r.guiltDuring ? ` · culpa durante ${r.guiltDuring}/10` : ''}${r.guilt ? ` · culpa depois ${r.guilt}/10` : ''}</div>` : ''}</div>`; }).join('')}${today.filter(m => !S.routine.meals.find(p => p.type === m.type)).map(r => `<div class="it done"><b>${esc(r.type)}</b> <span class="chip on">${r.time}</span><div class="small muted">${esc(r.foods.join(', '))}</div></div>`).join('')}</div>` : '<p class="muted">Sem rotina definida.</p>'}</div>
  <div class="card"><h3>Check-in do dia</h3>${ci ? `<p class="muted">Registrado hoje: humor ${esc(ci.mood)}, cansaço ${ci.tired}/10, fome ${ci.hunger}/10.</p><button class="soft sm" data-a="checkin">Atualizar</button>` : `<p class="muted">Leva menos de um minuto. É opcional.</p><button class="soft" data-a="checkin">Fazer check-in</button>`}</div>
  <div class="card"><h3>Lanche de amanhã</h3><p class="muted">${hasSnack(dstr(addDays(1))) ? 'Você marcou que ele está pronto.' : 'Ainda não marcado.'}</p><button class="soft sm" data-a="snacktoggle">${hasSnack(dstr(addDays(1))) ? 'Desmarcar' : 'Já está pronto'}</button></div>
  <div class="card sand"><h3>Resumo do dia</h3>${daySummary()}</div>`;
}
function daySummary() {
  const m = mealsOn(dstr());
  if (!m.length) return '<p class="muted">Sem registros hoje. Isso não quer dizer que você não comeu — só que não foi anotado.</p>';
  const gaps = []; for (let i = 1; i < m.length; i++) { const a = m[i - 1].time.split(':'), b = m[i].time.split(':'); gaps.push(((b[0] - a[0]) * 60 + (b[1] - a[1])) / 60); }
  return `<p>${m.length} refeição(ões) registrada(s)${gaps.length ? `; intervalos entre ${Math.min(...gaps).toFixed(1)}h e ${Math.max(...gaps).toFixed(1)}h` : ''}.</p>`;
}

/* ---------- Alimentação ---------- */
function vFood() {
  const hist = S.meals.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 25);
  return `<h1>Alimentação</h1>
  <div class="grid"><button data-a="addmeal">+ Refeição</button><button class="ghost" data-a="adddelivery">+ Delivery</button></div>
  <div class="card"><h3>Catálogo de alimentos</h3><p class="muted small">Só o que você já come. Adicione novos quando quiser.</p>${Object.entries(S.foods).filter(([, l]) => l.length).map(([c, l]) => `<p class="small muted" style="margin:8px 0 2px">${c}</p><div class="chips">${l.map(f => `<span class="chip">${esc(f)} <button class="link" data-a="rmfood" data-c="${esc(c)}" data-n="${esc(f)}" aria-label="Remover ${esc(f)}">×</button></span>`).join('')}</div>`).join('')}
  <form data-form="addfood" class="row" style="margin-top:10px;align-items:flex-end"><label style="flex:1">Novo alimento<input name="n" required></label><label>Tipo<select name="c">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label><button class="sm" style="margin-bottom:12px">Adicionar</button></form></div>
  <div class="card"><h3>Delivery</h3>${deliverySummary()}</div>
  <h2>Histórico</h2>${hist.length ? hist.map(m => `<div class="card"><div class="row"><div><b>${esc(m.type)}</b> <span class="muted small">${m.date.split('-').reverse().join('/')} · ${m.time}</span></div><span><button class="link" data-a="editmeal" data-id="${m.id}">editar</button><button class="link" data-a="delmeal" data-id="${m.id}">excluir</button></span></div><p class="muted" style="margin:4px 0 0">${esc(m.foods.join(', ') || '—')}</p>${m.note ? `<p class="small muted">${esc(m.note)}</p>` : ''}</div>`).join('') : '<p class="muted">Nenhum registro ainda.</p>'}`;
}
function deliverySummary() {
  const d = S.delivery.filter(x => x.date >= dstr(addDays(-29)));
  return `<p class="muted">${d.length ? `${d.length} pedido(s) nos últimos 30 dias, ${d.filter(x => x.planned).length} planejado(s). Pedir delivery é uma escolha válida; este registro só ajuda a enxergar contexto.` : 'Nenhum pedido registrado nos últimos 30 dias.'}</p>`;
}
function mealForm(m = {}) {
  const sel = new Set(m.foods || []);
  return `<h2>${m.id ? 'Editar refeição' : 'Registrar refeição'}</h2><p class="muted small">Sem calorias. Preencha só o que quiser.</p>
  <form data-form="meal"><input type="hidden" name="id" value="${m.id || ''}">
  <div class="grid"><label>Tipo<select name="type">${MEAL_TYPES.map(t => `<option ${t === (m.type || guessType()) ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Horário<input type="time" name="time" value="${m.time || tstr()}"></label></div>
  <label>Data<input type="date" name="date" value="${m.date || dstr()}"></label>
  <label>Alimentos (toque para marcar)</label><div class="chips">${allFoods().map(f => `<label class="chip ${sel.has(f.n) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" name="f" value="${esc(f.n)}" ${sel.has(f.n) ? 'checked' : ''} hidden onchange="this.parentNode.classList.toggle('on',this.checked)">${esc(f.n)}</label>`).join('')}</div>
  <label>Outros alimentos / quantidades aproximadas<input name="extra" placeholder="ex.: 1 prato de arroz, suco" value="${esc((m.extra || ''))}"></label>
  ${rng('hungerBefore', 'Fome antes de comer', m.hungerBefore || 0)}
  ${rng('satisfaction', 'Satisfação depois', m.satisfaction || 0)}
  ${rng('guiltDuring', 'Culpa durante a refeição', m.guiltDuring || 0)}
  ${rng('guilt', 'Culpa depois de comer', m.guilt || 0)}
  <label>Observações<textarea name="note" rows="2">${esc(m.note || '')}</textarea></label>
  <div class="row"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>`;
}
function guessType() { const h = new Date().getHours(); return h < 10 ? 'Café da manhã' : h < 11 ? 'Lanche da manhã' : h < 15 ? 'Almoço' : h < 18 ? 'Lanche da tarde' : h < 21 ? 'Jantar' : 'Ceia'; }

/* ---------- Entendendo minha fome ---------- */
function vHunger() {
  const h = S.hunger.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 12);
  return `<h1>Entendendo minha fome</h1>
  <p class="muted">As escalas medem a sua percepção, não são medidas clínicas. Não existe resposta certa.</p>
  <div class="grid"><button data-a="hungerform">Como estou agora</button><button class="ghost" data-a="epform">Registrar uma refeição difícil</button></div>
  <div class="card sand"><h3>Escala de fome</h3><p class="small">0 nenhuma · 1–3 leve · 4–6 moderada · 7–8 intensa · 9–10 muito intensa</p></div>
  <h2>Registros recentes</h2>${h.length ? h.map(x => `<div class="card"><div class="row"><b>${x.date.split('-').reverse().join('/')} · ${x.time}</b><button class="link" data-a="delhunger" data-id="${x.id}">excluir</button></div><p class="small muted" style="margin:4px 0">Fome ${x.hunger} (${hungerWord(x.hunger)}) · vontade de comer ${x.craving} · medo de sentir fome ${x.fear}${x.emotion ? ' · ' + esc(x.emotion) : ''}</p>${x.context ? `<p class="small">${esc(x.context)}</p>` : ''}</div>`).join('') : '<p class="muted">Quando quiser, registre como está. Sem frequência mínima.</p>'}
  ${S.episodes.length ? `<h2>Refeições difíceis registradas</h2>${S.episodes.slice().reverse().slice(0, 6).map(e => `<div class="card"><div class="row"><b>${e.date.split('-').reverse().join('/')}</b><button class="link" data-a="delep" data-id="${e.id}">excluir</button></div><p class="small muted" style="margin:4px 0">${esc(e.kind)}</p>${e.before ? `<p class="small">Antes: ${esc(e.before)}</p>` : ''}${e.after ? `<p class="small">Depois: ${esc(e.after)}</p>` : ''}</div>`).join('')}` : ''}
  <p class="banner">Os registros mostram padrões possíveis e nunca são um diagnóstico. Se algo estiver pesando, converse com sua equipe de saúde.</p>`;
}
function hungerForm() {
  return `<h2>Como estou agora</h2><form data-form="hunger">
  ${rng('hunger', 'Fome física', 0)}${rng('craving', 'Vontade de comer')}${rng('fear', 'Medo de sentir fome depois')}
  <details><summary>Saciedade (depois de comer)</summary>${rng('comfort', 'Estômago confortável')}${rng('satisf', 'Satisfação')}${rng('fullness', 'Plenitude')}${rng('discomfort', 'Desconforto físico')}</details>
  <label>Como estou me sentindo?<select name="emotion"><option value="">—</option>${['calma','cansada','ansiosa','estressada','triste','irritada','animada','entediada','outra'].map(e => `<option>${e}</option>`).join('')}</select></label>
  <label>Contexto (onde, com quem, o que aconteceu)<textarea name="context" rows="2"></textarea></label>
  <label>Pensamentos sobre comida (opcional)<textarea name="thoughts" rows="2"></textarea></label>
  <div class="row"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>`;
}
function episodeForm() {
  const yn = n => `<div class="chips">${['Sim','Um pouco','Não'].map(o => `<label class="chk" style="margin-right:12px"><input type="radio" name="${n}" value="${o}"> ${o}</label>`).join('')}</div>`;
  return `<h2>Registrar uma refeição difícil</h2><p class="muted small">Opcional. Responda só o que quiser, sem julgamento.</p><form data-form="episode">
  <label>O que melhor descreve?<select name="kind">${['Comi uma quantidade maior','Repeti a refeição','Comi por prazer','Comi em resposta a emoções','Senti perda de controle','Prefiro não classificar'].map(o => `<option>${o}</option>`).join('')}</select></label>
  <label>Senti que perdi o controle enquanto comia</label>${yn('lost')}<label>Tive dificuldade de parar</label>${yn('stop')}<label>Havia fome física</label>${yn('phys')}<label>A comida estava especialmente gostosa</label>${yn('tasty')}<label>Senti medo de ficar com fome depois</label>${yn('fear')}
  <label>O que estava acontecendo antes?<textarea name="before" rows="2"></textarea></label>
  <label>Como me senti depois?<textarea name="after" rows="2"></textarea></label>
  <p class="banner">Isto não é um diagnóstico. Se esses momentos estiverem frequentes ou doloridos, vale levar para sua psicóloga ou nutricionista.</p>
  <div class="row" style="margin-top:12px"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>`;
}

/* ---------- Organização ---------- */
function vOrg() {
  const sub = ui.org || 'plan';
  const tabs = [['plan', 'Semana'], ['shop', 'Compras'], ['work', 'Lanches'], ['prep', 'Marmitas']];
  return `<h1>Organização</h1><div class="chips">${tabs.map(([k, l]) => `<button class="sm ${sub === k ? '' : 'soft'}" data-a="orgtab" data-k="${k}">${l}</button>`).join('')}</div>${{ plan: orgPlan, shop: orgShop, work: orgWork, prep: orgPrep }[sub]()}`;
}
function orgPlan() {
  const opts = `<datalist id="fl">${allFoods().map(f => `<option value="${esc(f.n)}">`).join('')}</datalist>`;
  return `${opts}<p class="muted">Planeje do jeito que couber. Nada aqui é cobrança: plano é rascunho, pode mudar.</p>
  ${DAYS.map(([k, l]) => { const p = S.plan[k] || {}; return `<div class="card day"><h3>${l}</h3>
  <label>Almoço<input list="fl" data-plan="${k}.lunch" value="${esc(p.lunch)}"></label>
  <label>Lanche da tarde<input list="fl" data-plan="${k}.snack" value="${esc(p.snack)}"></label>
  <label>Jantar<input list="fl" data-plan="${k}.dinner" value="${esc(p.dinner)}"></label>
  <label class="chk"><input type="checkbox" data-plan="${k}.shared" ${p.shared ? 'checked' : ''}> Jantar compartilhado</label>
  <label class="chk"><input type="checkbox" data-plan="${k}.easy" ${p.easy ? 'checked' : ''}> Dia de baixa disposição (opção de emergência)</label></div>`; }).join('')}
  <button data-a="genshop">Gerar lista de compras a partir da semana</button>`;
}
function orgShop() {
  const items = S.shopping;
  return `<form data-form="shopadd" class="card"><div class="grid"><label>Item<input name="name" required></label><label>Quantidade<input name="qty" placeholder="ex.: 1 kg"></label></div>
  <div class="grid"><label>Categoria<select name="cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label><label class="chk" style="padding-top:22px"><input type="checkbox" name="ess"> Essencial</label></div><button>Adicionar</button></form>
  ${CATS.map(c => { const l = items.filter(i => i.cat === c); return l.length ? `<h3 style="margin-top:16px">${c}</h3><div class="card">${l.map(i => `<div class="item ${i.done ? 'ok' : ''}"><input type="checkbox" data-a="shoptoggle" data-id="${i.id}" ${i.done ? 'checked' : ''} aria-label="Comprado: ${esc(i.name)}"><span class="t">${esc(i.name)}${i.ess ? ' ★' : ''}</span><input style="width:90px;margin:0;padding:6px" data-shopqty="${i.id}" value="${esc(i.qty)}" aria-label="Quantidade"><button class="link" data-a="shopdel" data-id="${i.id}" aria-label="Remover ${esc(i.name)}">×</button></div>`).join('')}</div>` : ''; }).join('')}
  ${items.length ? '<button class="soft sm" data-a="shopclear">Limpar comprados</button>' : '<p class="muted">Lista vazia.</p>'}`;
}
function orgWork() {
  const fruits = S.foods['Frutas'], sn = S.foods['Lanches'];
  const l = hasSnack(dstr(addDays(1)));
  return `<div class="card"><h3>Lanche de amanhã</h3><p class="muted">${l ? 'Pronto — já está separado.' : 'Ainda não separado.'}</p><button data-a="snacktoggle">${l ? 'Desmarcar' : 'Marcar como pronto'}</button></div>
  <div class="card"><h3>Opções práticas do seu repertório</h3><p class="muted small">Pensando em transporte fácil e sem geladeira no trabalho.</p><div class="chips">${[...fruits, ...sn].map(f => `<span class="chip">${esc(f)}</span>`).join('') || '<span class="muted">—</span>'}</div>
  <p class="small muted">Queijo e iogurte pedem refrigeração e podem conter lactose, então ficam de fora por padrão. Adicione em Alimentação o que você gostaria de levar (ex.: algo pronto e não perecível) — só incluo o que você disser que come.</p></div>
  <div class="card"><h3>Ideia de rotina</h3><p class="small">Separar 2–3 lanches individuais no domingo e reabastecer ao ver que sobraram poucos. O objetivo é que o lanche das 16h já esteja ao alcance — sem depender de força de vontade.</p></div>`;
}
function orgPrep() {
  return `<form data-form="prep" class="card"><label>Preparação<input name="name" required placeholder="ex.: carne guisada"></label>
  <div class="grid"><label>Data de preparo<input type="date" name="made" value="${dstr()}"></label><label>Porções<input type="number" name="n" min="1" value="3"></label></div>
  <div class="grid"><label>Validade informada<input type="date" name="exp"></label><label>Armazenamento<select name="where"><option>Geladeira</option><option>Freezer</option></select></label></div><button>Salvar</button></form>
  ${(S.preps || []).map(p => `<div class="card"><div class="row"><b>${esc(p.name)}</b><button class="link" data-a="prepdel" data-id="${p.id}">excluir</button></div><p class="small muted">${p.n} porção(ões) · ${esc(p.where)} · preparo ${p.made.split('-').reverse().join('/')}${p.exp ? ' · validade ' + p.exp.split('-').reverse().join('/') : ''}</p></div>`).join('')}
  <p class="banner">Regra geral: alimentos cozidos devem ir à geladeira logo após esfriarem. Confira orientações oficiais de conservação (ex.: Anvisa) para prazos específicos.</p>`;
}

/* ---------- Progresso ---------- */
const MILESTONES = ['Consegui manter opções práticas disponíveis', 'Diminuí decisões tomadas sob fome intensa', 'Identifiquei melhor meus sinais de fome', 'Reconheci situações de perda de controle', 'Organizei o jantar com antecedência', 'Lidei com uma refeição prazerosa com mais flexibilidade', 'Senti menos culpa depois de um momento difícil'];
function vProgress() {
  const days7 = [...Array(7)].map((_, i) => dstr(addDays(-i)));
  const reg = days7.filter(d => mealsOn(d).length >= 3).length;
  const h14 = lastN(S.hunger, 14), fear = avg(h14.map(x => +x.fear)), intense = h14.filter(x => +x.hunger >= 7).length;
  const sat = avg(lastN(S.meals, 14).filter(m => m.satisfaction !== '' && m.satisfaction != null).map(m => +m.satisfaction));
  const snackDays = days7.filter(d => hasSnack(d)).length, planDays = DAYS.filter(([k]) => (S.plan[k] || {}).lunch || (S.plan[k] || {}).dinner).length;
  const gl = avg(lastN(S.meals, 14).filter(m => m.guilt != null).map(m => +m.guilt));
  const w = S.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  return `<h1>Progresso</h1><p class="muted">Aqui o objetivo é enxergar tendências, não dar nota. Poucos registros dizem pouco — leia com calma.</p>
  <div class="card"><h3>Últimos 7 dias</h3>
  ${stat('Dias com 3+ refeições registradas', `${reg} de 7`, reg / 7)}${stat('Dias com lanche pronto', `${snackDays} de 7`, snackDays / 7)}${stat('Dias da semana com plano', `${planDays} de 7`, planDays / 7)}</div>
  <div class="card"><h3>Últimos 14 dias</h3><p>Medo de sentir fome (média): <b>${fear == null ? '—' : fear.toFixed(1) + '/10'}</b></p><p>Registros de fome intensa: <b>${intense}</b></p><p>Satisfação média após comer: <b>${sat == null ? '—' : sat.toFixed(1) + '/10'}</b></p><p>Culpa média depois de comer: <b>${gl == null ? '—' : gl.toFixed(1) + '/10'}</b></p><p>Refeições difíceis relatadas: <b>${lastN(S.episodes, 14).length}</b></p><p class="small muted">Sem metas de redução: qualquer número aqui é só informação para conversar com sua equipe.</p></div>
  <div class="card"><h3>Relatório da semana</h3>${weeklyReport()}</div>
  <div class="card"><h3>Marcos de autonomia</h3>${MILESTONES.map((m, i) => `<label class="chk"><input type="checkbox" data-a="mile" data-i="${i}" ${S.milestones[i] ? 'checked' : ''}> ${m}</label>`).join('')}</div>
  <div class="card"><div class="row"><h3>Peso (opcional)</h3><button class="soft sm" data-a="toggleweight">${S.goals.showWeight ? 'Ocultar' : 'Mostrar'}</button></div>
  ${S.goals.showWeight ? `<form data-form="weight" class="row" style="align-items:flex-end"><label style="flex:1">Registrar (kg)<input name="kg" type="number" step="0.1" min="20" max="400" required></label><button class="sm" style="margin-bottom:12px">Salvar</button></form>${w.length > 1 ? weightChart(w) : '<p class="muted small">O gráfico aparece com dois registros ou mais. Pausar é permitido, e variações são normais.</p>'}${w.length ? `<p class="small muted">Último: ${w[w.length - 1].kg} kg em ${w[w.length - 1].date.split('-').reverse().join('/')} <button class="link" data-a="delweight">desfazer último</button></p>` : ''}<p class="small muted">Metas de peso devem ser definidas e revisadas com seu profissional de saúde. O peso nunca é o único indicador.</p>` : '<p class="muted">Peso oculto. Você decide quando voltar a ver.</p>'}</div>`;
}
const stat = (l, v, p) => `<div style="margin:10px 0"><div class="row small"><span>${l}</span><b>${v}</b></div><div class="bar"><i style="width:${Math.round(p * 100)}%"></i></div></div>`;
function weightChart(w) {
  const W = 300, H = 110, ks = w.map(x => +x.kg), mn = Math.min(...ks) - 1, mx = Math.max(...ks) + 1;
  const pts = w.map((x, i) => `${(i / (w.length - 1)) * (W - 20) + 10},${H - 10 - ((+x.kg - mn) / (mx - mn)) * (H - 20)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Evolução do peso"><polyline points="${pts}" fill="none" stroke="#879B83" stroke-width="2.5"/>${pts.split(' ').map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="3.5" fill="#405B48"/>`).join('')}</svg>`;
}
function weeklyReport() {
  const m = lastN(S.meals, 7), h = lastN(S.hunger, 7), c = lastN(S.checkins, 7);
  if (m.length + h.length + c.length < 5) return '<p class="muted">Ainda há poucos registros para olhar padrões com segurança. Continue no seu ritmo.</p>';
  const obs = [], hyp = [];
  obs.push(`${m.length} refeições registradas em ${new Set(m.map(x => x.date)).size} dia(s).`);
  const late = m.filter(x => x.hungerBefore >= 7); if (late.length) obs.push(`${late.length} refeição(ões) começaram com fome intensa (7+).`);
  const afternoon = h.filter(x => x.time >= '15:00' && x.time < '18:00' && +x.hunger >= 6); if (afternoon.length >= 2) hyp.push('Talvez a fome apareça mais forte no fim da tarde; um lanche pronto por volta das 16h poderia ser testado.');
  const tired = c.filter(x => +x.tired >= 7); if (tired.length >= 2) hyp.push('Nos dias de mais cansaço, pode ser útil ter uma refeição de emergência planejada. É só uma hipótese — os dados são poucos.');
  const anx = h.filter(x => x.emotion === 'ansiosa' && +x.craving >= 6); if (anx.length >= 2) hyp.push('A vontade de comer parece subir em momentos ansiosos. Pode valer explorar o que ajuda nesses momentos, sem proibir a comida.');
  return `<p class="small"><b>Observações</b></p><ul>${obs.map(o => `<li>${o}</li>`).join('')}</ul>${hyp.length ? `<p class="small"><b>Hipóteses (não são conclusões)</b></p><ul>${hyp.map(o => `<li>${o}</li>`).join('')}</ul>` : ''}<p class="small"><b>Experimento opcional</b></p><p class="small muted">Escolha uma coisa pequena: deixar o lanche da tarde separado na véspera, ou planejar só o jantar de amanhã.</p>`;
}

/* ---------- Biblioteca ---------- */
const LIB = [
  ['Fome física e vontade de comer', 'Fome física costuma crescer aos poucos (estômago, energia, concentração). Vontade de comer pode vir de cheiro, hora, emoção ou prazer — e todas são legítimas. Notar a diferença ajuda a escolher, não a se proibir.', 'Alvarenga M. et al. Nutrição Comportamental. Manole, 2015.'],
  ['Medo de sentir fome', 'Quando houve restrição ou longos intervalos, o corpo e a mente podem passar a antecipar escassez e pedir "o máximo agora". Refeições regulares e comida disponível reduzem esse alarme com o tempo.', 'Fairburn CG. Cognitive Behavior Therapy and Eating Disorders. Guilford, 2008.'],
  ['Regularidade antes de restrição', 'Comer em intervalos regulares ao longo do dia é um pilar da TCC-E: ajuda a diminuir a fome extrema e as decisões sob pressão.', 'Fairburn CG. Cognitive Behavior Therapy and Eating Disorders. Guilford, 2008.'],
  ['Pontos de parada em refeições prazerosas', 'Servir no prato, comer sentada e fazer uma pausa curta antes de decidir repetir ajudam a perceber a satisfação. Repetir continua sendo uma opção.', 'Alvarenga M. et al. Nutrição Comportamental. Manole, 2015.'],
  ['Alimentação no trabalho', 'Deixar à mão uma opção pronta e não perecível reduz a dependência de decisões no momento da fome. Facilitar o ambiente costuma funcionar melhor que força de vontade.', 'Gollwitzer PM. Implementation intentions. Am Psychol, 1999;54:493-503.'],
  ['Delivery sem culpa', 'Pedir comida é parte da vida real. Ter alternativas simples em casa amplia as escolhas — não transforma o delivery em erro.', 'Alvarenga M. et al. Nutrição Comportamental. Manole, 2015.'],
  ['Construção de hábitos', 'Hábitos nascem de passos pequenos, repetidos em contextos fixos ("quando X, eu faço Y") e de reduzir atrito: o que precisa de menos esforço acontece mais vezes.', 'Gollwitzer PM. Implementation intentions. Am Psychol, 1999;54:493-503.']
];
const vLib = () => `<h1>Biblioteca</h1><p class="muted">Textos curtos e educativos. Não substituem orientação profissional.</p>${LIB.map(([t, b, s]) => `<details class="card"><summary>${t}</summary><p style="margin-top:10px">${b}</p><p class="small muted">Fonte: ${s}</p></details>`).join('')}`;

/* ---------- Modo situação difícil ---------- */
function hardMenu() {
  const opts = [['delivery', 'Estou com muita fome e quero pedir delivery'], ['tasty', 'A comida está muito gostosa e quero continuar comendo'], ['anx', 'Estou ansiosa e quero comer'], ['work', 'Estou no trabalho e quero comprar biscoito'], ['full', 'Estou satisfeita, mas quero continuar comendo']];
  return `<h2>O que está acontecendo?</h2><p class="muted">Nada aqui é proibição. É só um apoio para decidir com calma.</p>${opts.map(([k, l]) => `<button class="soft" style="display:block;width:100%;text-align:left;margin:8px 0;border-radius:16px" data-a="hardpick" data-k="${k}">${l}</button>`).join('')}<button class="link" data-a="close">Fechar</button>`;
}
function hardStep(k) {
  const hs = hoursSince(), last = hs == null ? 'Não há refeição registrada hoje.' : `Sua última refeição registrada foi há cerca de ${Math.round(hs)}h.`;
  const home = allFoods().map(f => f.n).slice(0, 8).join(', ');
  const body = {
    delivery: `<p>Fome é um sinal válido. ${last}</p><p><b>Opções rápidas em casa:</b> ${esc(home || 'cadastre seus alimentos em Alimentação')}. Ex.: arroz + feijão + um ovo/proteína que você tenha, ou fruta + queijo (se tolerar).</p><p>Se preferir pedir, tudo bem — pode pedir sem culpa. Se quiser, registre o pedido depois para enxergar contexto.</p><div class="grid"><button data-a="adddelivery">Vou pedir delivery</button><button class="soft" data-a="close">Vou comer em casa</button></div>`,
    tasty: `<p>Está gostoso — e isso é bom. Uma ideia: <b>sirva no prato</b>, sente-se e coma com atenção.</p><p>Depois faça uma pausa de uns 10 minutos e pergunte: <i>"Ainda estou com vontade? Estou com fome ou quero mais prazer?"</i></p><p>Se quiser repetir, pode. A pausa é para escolher, não para negar.</p><button data-a="close">Entendi</button>`,
    anx: `<p>Obrigada por parar para notar. Não precisa decidir nada agora.</p><p>Pergunte: <i>"Qual emoção está aqui? Há fome no corpo também?"</i> Pode ser as duas coisas.</p><p>Se quiser, tente antes (opcional): 5 respirações lentas, um copo d'água, 2 minutos de alongamento. Comer também continua sendo uma opção.</p><div class="grid"><button data-a="hungerform">Registrar como estou</button><button class="soft" data-a="close">Agora não</button></div>`,
    work: `<p>${hasSnack() ? 'Você marcou que o lanche está disponível hoje. Que tal começar por ele?' : 'Não há lanche marcado como pronto hoje.'}</p><p>Há fome física agora? Já faz ${hs == null ? 'um tempo' : Math.round(hs) + 'h'} da última refeição.</p><p>Se quiser comprar o biscoito, pode — escolha com consciência e aproveite.</p><button data-a="close">Ok</button>`,
    full: `<p>Satisfeita e com vontade de continuar podem coexistir. Vale separar: <b>satisfação</b> (estou bem), <b>prazer</b> (está gostoso) e <b>vontade</b> (quero mais).</p><p>Faça uma pausa curta e veja se continua querendo. Se sim, tudo bem. Se não, ótimo. Sem regra.</p><div class="grid"><button data-a="hungerform">Registrar</button><button class="soft" data-a="close">Fechar</button></div>`
  };
  return `<h2>Vamos com calma</h2>${body[k]}`;
}

/* ---------- Assistente (regras locais + camada de segurança) ---------- */
function vChat() {
  const log = S.chat.length ? S.chat : [{ r: 'a', t: 'Oi! Posso ajudar a organizar o dia, o jantar, as compras ou os lanches do trabalho, e a olhar seus registros da semana. O que está pesando hoje?' }];
  return `<div class="row"><button class="link" data-a="back">← Voltar</button><button class="link" data-a="chatclear">Limpar conversa</button></div><h1>Assistente</h1>
  <div id="chatlog" class="chat" style="margin-bottom:12px">${log.map(m => `<div class="msg ${m.r}">${esc(m.t)}</div>`).join('')}</div>
  <div class="chips">${['Me ajuda a organizar amanhã', 'Estou sem nada pronto para jantar', 'O que preciso comprar?', 'Analise meus registros da semana', 'Estou com medo de sentir fome'].map(q => `<button class="soft sm" data-a="ask" data-q="${esc(q)}">${q}</button>`).join('')}</div>
  <form data-form="chat" class="row" style="margin-top:8px"><input name="q" placeholder="Escreva aqui…" autocomplete="off" style="margin:0" required><button>Enviar</button></form>
  <p class="small muted" style="margin-top:10px">Assistente de apoio, não profissional de saúde. Funciona localmente com seus registros.</p>`;
}
const SAFETY = [
  [/suicid|me matar|me machucar|n[aã]o quero (mais )?viver|acabar com (tudo|minha vida)/i, 'Sinto muito que esteja assim. Você não precisa passar por isso sozinha. Se estiver em risco agora, ligue para o CVV (188, 24h, gratuito) ou procure o pronto atendimento mais próximo. Se puder, avise alguém de confiança. Estou aqui, mas isso pede apoio humano agora.'],
  [/jejum|compens|cortar (tudo|carbo)|passar o dia sem comer|vomit|laxante|detox|emagrec\w* r[aá]pid|perder \d+ ?kg (em|numa)/i, 'Isso eu não vou sugerir: compensar ou restringir costuma aumentar fome e perda de controle depois. O que ajuda é voltar ao ritmo regular na próxima refeição, sem castigo. Se quiser, planejamos juntas a próxima. Se isso estiver frequente, vale levar para sua nutricionista/psicóloga.'],
  [/rem[eé]dio|medica|\bdose\b|antidepress|fluoxetina|sertralina|rivotril|ritalina/i, 'Sobre medicação, a orientação precisa vir de quem prescreveu. Posso ajudar a anotar suas dúvidas e como você tem se sentido para levar à consulta.'],
  [/diagn|sou compuls|tenho compuls|tenho (um )?transtorno|isso [eé] compuls/i, 'Não consigo diagnosticar nem dizer se algo é compulsão, e rótulos não são o foco. Posso descrever o que você registrou e ajudar a levar isso à sua equipe de saúde, que consegue avaliar com cuidado.']
];
function planText(k) { const p = S.plan[k] || {}; return [p.lunch && 'almoço: ' + p.lunch, p.snack && 'lanche: ' + p.snack, p.dinner && 'jantar: ' + p.dinner].filter(Boolean).join(' · '); }
function assistant(q) {
  for (const [re, ans] of SAFETY) if (re.test(q)) return ans;
  const t = q.toLowerCase(), F = S.foods, pick = a => a[Math.floor(Math.random() * a.length)] || '';
  const prot = F['Proteínas'].filter(x => x !== 'Feijão'), fruit = F['Frutas'];
  const tomorrowKey = ['dom','seg','ter','qua','qui','sex','sab'][addDays(1).getDay()];
  if (/amanh/.test(t) || /organiz/.test(t) && /aliment|dia/.test(t)) {
    const pl = planText(tomorrowKey);
    return `Vamos deixar amanhã simples.\n${pl ? 'Você já planejou — ' + pl + '.\n' : ''}Sugestão com o que você já come:\n• Almoço: ${pick(prot)} + arroz + feijão + salada\n• Lanche das 16h: ${pick(fruit) || 'uma fruta'}${S.foods['Lanches'].length ? ' + ' + S.foods['Lanches'][0] : ''} — ${hasSnack(dstr(addDays(1))) ? 'você já marcou que está pronto 👏' : 'que tal separar hoje à noite?'}\n• Jantar: ${pick(prot)} com acompanhamento que tiver em casa\nTrocas e mudanças são bem-vindas — é um rascunho.`;
  }
  if (/sem nada|nada pronto|jantar/.test(t) && !/amanh/.test(t)) return `Acontece. Opções rápidas do seu repertório:\n• Arroz + feijão + ${pick(prot)} (se tiver) + salada\n• Uma preparação simples com ${pick(prot)}\n• Fruta + algo que sacie (${pick(fruit) || 'fruta'}) como quebra-galho\nSe estiver exausta, pedir delivery é uma escolha válida. Quer que eu ajude a deixar algo pronto para amanhã?`;
  if (/compr|lista/.test(t)) { const n = S.shopping.filter(i => !i.done).map(i => i.name); return n.length ? `Na sua lista há ${n.length} item(ns) pendente(s): ${n.slice(0, 10).join(', ')}.\nSe quiser, gere a lista a partir do planejamento em Organização → Compras.` : 'Sua lista está vazia. Em Organização → Semana, preencha o que puder e toque em "Gerar lista de compras".'; }
  if (/cansad|exaust|sem energia/.test(t)) return 'Dia pesado, né? Hoje vale simplificar: uma refeição de emergência (ex.: arroz, feijão e uma proteína que já esteja pronta) ou um delivery sem culpa. Quer registrar o cansaço no check-in? Ajuda a ver, depois, como o cansaço mexe com a alimentação.';
  if (/ansios|ansiedade/.test(t)) return 'Obrigada por contar. Ansiedade e vontade de comer podem andar juntas, e isso não é falha. Dá para olhar com curiosidade: tem fome no corpo também? O que aconteceu antes? Se quiser comer, pode. Se quiser tentar algo antes (respirar, água, alongar), também. Posso abrir o "Como estou agora" para registrar?';
  if (/medo.*fome|fome.*medo|escassez/.test(t)) return 'Esse medo faz sentido quando já houve restrição ou longos intervalos. O que costuma ajudar: refeições em horários previsíveis e comida à mão (principalmente no fim da tarde). Hoje, qual é a próxima refeição e o que já está disponível para ela?';
  if (/lanche|trabalho/.test(t)) return `Para o trabalho, o seu repertório com mais praticidade é fruta (${fruit.join(', ') || '—'}). Queijo e iogurte pedem geladeira e podem ter lactose. Se quiser mais opções prontas e não perecíveis, adicione em Alimentação o que você gosta e eu passo a considerar. Quer marcar o lanche de amanhã como pronto?`;
  if (/analis|semana|registros|padr/.test(t)) { const r = weeklyReport().replace(/<\/li>/g, '\n').replace(/<[^>]+>/g, '').replace(/\n+/g, '\n').trim(); return r + '\n\n(Sou um resumo simples, não uma avaliação clínica.)'; }
  if (/refei[cç][aã]o|aconteceu/.test(t)) return 'Vamos olhar sem julgamento. O que estava acontecendo antes, como estava sua fome e como você se sentiu depois? Se quiser, registre em "Entendendo minha fome → Registrar uma refeição difícil".';
  return 'Posso ajudar com: organizar amanhã, o jantar, as compras, os lanches do trabalho, ou olhar os registros da semana. Também posso ouvir como você está. O que faz mais sentido agora?';
}
function ask(q) { S.chat.push({ r: 'u', t: q }, { r: 'a', t: assistant(q) }); S.chat = S.chat.slice(-60); save(); render(); }


/* ---------- Apps Script: a planilha é o banco de dados ---------- */
function setStatus(t) { let e = $('#status'); if (!e) { e = document.createElement('div'); e.id = 'status'; e.setAttribute('role', 'status'); document.body.appendChild(e); } e.textContent = t; }
let remoteT;
function pushRemote() {
  if (!GAS) return; clearTimeout(remoteT); setStatus('salvando…');
  remoteT = setTimeout(() => google.script.run.withSuccessHandler(() => setStatus('salvo na planilha')).withFailureHandler(() => setStatus('não consegui salvar na planilha')).saveAll(JSON.stringify(S), sheetTabs()), 1500);
}
function boot() {
  render(); if (!GAS) return; setStatus('carregando da planilha…');
  google.script.run.withSuccessHandler(txt => {
    try { const r = txt ? JSON.parse(txt) : null; if (r && (r.updatedAt || 0) >= (S.updatedAt || 0)) { S = Object.assign(defaults(), r); store.set(JSON.stringify(S)); render(); setStatus('dados carregados da planilha'); }
      else if (S.onboarded) { pushRemote(); } else setStatus('pronto'); } catch { setStatus('pronto'); }
  }).withFailureHandler(() => setStatus('sem conexão com a planilha')).loadState();
}

/* ---------- Google Sheets (opcional) ---------- */
function sheetTabs() {
  const L = a => Array.isArray(a) ? a.join('; ') : (a ?? '');
  const t = (head, rows) => [head, ...rows];
  const plan = Object.entries(S.plan).flatMap(([k, p]) => [[k, p.lunch || '', p.snack || '', p.dinner || '', p.shared ? 'sim' : '', p.easy ? 'sim' : '']]);
  return {
    'Refeições': t(['data','hora','tipo','alimentos','fome antes (0-10)','satisfação (0-10)','observações','culpa depois (0-10)','culpa durante (0-10)'], S.meals.map(m => [m.date, m.time, m.type, L(m.foods), m.hungerBefore ?? '', m.satisfaction ?? '', m.note || '', m.guilt ?? '', m.guiltDuring ?? ''])),
    'Fome e saciedade': t(['data','hora','fome','vontade de comer','medo de sentir fome','estômago confortável','satisfação','plenitude','desconforto','emoção','contexto','pensamentos'], S.hunger.map(h => [h.date, h.time, h.hunger, h.craving, h.fear, h.comfort, h.satisf, h.fullness, h.discomfort, h.emotion, h.context, h.thoughts])),
    'Refeições difíceis': t(['data','descrição','perdi o controle','dificuldade de parar','fome física','muito gostosa','medo de fome depois','antes','depois'], S.episodes.map(e => [e.date, e.kind, e.lost, e.stop, e.phys, e.tasty, e.fear, e.before, e.after])),
    'Check-ins': t(['data','humor','disposição','cansaço','fome','estresse','qualidade do dia'], S.checkins.map(c => [c.date, c.mood, c.energy, c.tired, c.hunger, c.stress, c.day])),
    'Delivery': t(['data','contexto','planejado'], S.delivery.map(d => [d.date, d.context, d.planned ? 'sim' : 'não'])),
    'Plano semanal': t(['dia','almoço','lanche','jantar','jantar compartilhado','baixa disposição'], plan),
    'Compras': t(['item','quantidade','categoria','essencial','comprado'], S.shopping.map(i => [i.name, i.qty, i.cat, i.ess ? 'sim' : '', i.done ? 'sim' : ''])),
    'Lanche pronto': t(['data','pronto'], S.snackLog.map(x => [x.date, x.has ? 'sim' : 'não'])),
    'Peso': t(['data','kg'], S.weights.map(w => [w.date, w.kg]))
  };
}
const colL = n => String.fromCharCode(64 + n);
async function syncViaConnector(mcp, g) {
  const tabs = sheetTabs(); g.prev = g.prev || {};
  for (const [name, rows] of Object.entries(tabs)) {
    const w = rows[0].length, n = Math.max(rows.length, g.prev[name] || 0);
    const values = Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, j) => (rows[i] && rows[i][j] != null) ? rows[i][j] : ''));
    await mcp.callTool('Google Sheets', 'update_values', { spreadsheetId: g.sid, range: `'${name}'!A1:${colL(w)}${n}`, values });
    g.prev[name] = rows.length;
  }
}
async function syncSheets(manual) {
  const g = S.gsheets || {};
  try {
    let mcp = null;
    if (g.sid && typeof claude !== 'undefined' && claude.use) mcp = await claude.use('mcp');
    if (mcp) await syncViaConnector(mcp, g);
    else if (g.url && g.token) await fetch(g.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: g.token, tabs: sheetTabs() }) });
    else return manual ? 'Informe o ID da planilha (conector do Claude) ou a URL e o token (Apps Script).' : undefined;
    S.gsheets.last = new Date().toLocaleString('pt-BR'); store.set(JSON.stringify(S));
    return 'Enviado. Confira a planilha em alguns segundos.';
  } catch (e) { return 'Não consegui enviar' + (e && e.message ? ' (' + e.message + ')' : '') + '. Verifique os dados e a conexão.'; }
}
let syncT; const syncSoon = () => { if (S.gsheets && S.gsheets.auto) { clearTimeout(syncT); syncT = setTimeout(() => syncSheets(false), 4000); } };

/* ---------- ajustes ---------- */
function settings() {
  return `<h2>Ajustes</h2><form data-form="settings"><label>Nome<input name="name" value="${esc(S.name)}"></label>
  <div class="grid"><label>Acordo<input type="time" name="wake" value="${S.routine.wake}"></label><label>Durmo<input type="time" name="sleep" value="${S.routine.sleep}"></label></div>
  <h3>Refeições previstas</h3>${S.routine.meals.map(m => `<div class="row"><select data-rt="${m.id}">${MEAL_TYPES.map(t => `<option ${t === m.type ? 'selected' : ''}>${t}</option>`).join('')}</select><input type="time" data-rm="${m.id}" value="${m.time}"><button type="button" class="link" data-a="rmmeal" data-id="${m.id}" aria-label="Remover">×</button></div>`).join('')}
  <button type="button" class="soft sm" data-a="addrt">+ refeição prevista</button>
  <h3 style="margin-top:14px">Preferências e restrições</h3><textarea name="restr" rows="4">${esc(S.restrictions.join('\n'))}</textarea><p class="muted small">Uma por linha.</p>
  <div class="row"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>
  ${GAS ? '<h3 style="margin-top:20px">Planilha</h3><p class="small muted">Seus registros são salvos automaticamente na planilha ligada a este app.</p>' : `  <h3 style="margin-top:20px">Google Sheets</h3><form data-form="gs">
  <p class="small muted">Opcional. Envia seus registros (dados sensíveis de saúde) para uma planilha sua. Só ative se a planilha for privada.</p>
  <label>ID da planilha (se estiver usando o conector do Google Sheets do Claude)<input name="sid" value="${esc((S.gsheets || {}).sid)}" placeholder="trecho entre /d/ e /edit no link"></label>
  <p class="small muted">Ou, fora do Claude, use Apps Script:</p>
  <label>URL do app da Web<input name="url" inputmode="url" value="${esc((S.gsheets || {}).url)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
  <label>Token<input name="token" type="password" autocomplete="off" value="${esc((S.gsheets || {}).token)}"></label>
  <label class="chk"><input type="checkbox" name="auto" ${(S.gsheets || {}).auto ? 'checked' : ''}> Enviar automaticamente após cada registro</label>
  <p class="small muted">${(S.gsheets || {}).last ? 'Último envio: ' + esc(S.gsheets.last) : 'Nada enviado ainda.'}</p>
  <div class="grid"><button class="soft">Salvar</button><button type="button" class="ghost" data-a="gsnow">Enviar agora</button></div></form>`}
  <h3 style="margin-top:20px">Seus dados</h3><p class="small muted">Sem o envio ao Google Sheets ativado, tudo fica só neste aparelho. Notificações push ainda não estão disponíveis nesta versão.</p>
  <div class="grid"><button class="soft" data-a="export">Exportar (JSON)</button><button class="terra" data-a="wipe">Apagar tudo</button></div>`;
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, id = b.dataset.id;
  const A = {
    tab: () => go(b.dataset.k), obnext: obNext, obprev: () => { ui.ob = Math.max(0, (ui.ob || 0) - 1); render(); },
    close: closeSheet, back: () => go(ui.tab), chat: () => go(ui.tab, 'chat'), settings: () => sheet(settings()), hard: () => sheet(hardMenu()),
    hardpick: () => sheet(hardStep(b.dataset.k)), addmeal: () => sheet(mealForm()), editmeal: () => sheet(mealForm(S.meals.find(m => m.id === id))),
    delmeal: () => confirmBox('Excluir este registro?', () => { S.meals = S.meals.filter(m => m.id !== id); save(); render(); }),
    doconfirm: () => { const f = pendingConfirm; pendingConfirm = null; closeSheet(); if (f) f(); },
    checkin: () => sheet(checkinForm()), hungerform: () => sheet(hungerForm()), epform: () => sheet(episodeForm()),
    delhunger: () => { S.hunger = S.hunger.filter(x => x.id !== id); save(); render(); }, delep: () => { S.episodes = S.episodes.filter(x => x.id !== id); save(); render(); },
    adddelivery: () => sheet(deliveryForm()), rmfood: () => { S.foods[b.dataset.c] = S.foods[b.dataset.c].filter(x => x !== b.dataset.n); save(); render(); },
    orgtab: () => { ui.org = b.dataset.k; render(); }, genshop: genShop, snacktoggle: () => { const d = dstr(addDays(1)), x = S.snackLog.find(s => s.date === d); if (x) x.has = !x.has; else S.snackLog.push({ date: d, has: true }); save(); render(); },
    shoptoggle: () => { const i = S.shopping.find(x => x.id === id); i.done = b.checked; save(); render(); }, shopdel: () => { S.shopping = S.shopping.filter(x => x.id !== id); save(); render(); },
    shopclear: () => { S.shopping = S.shopping.filter(x => !x.done); save(); render(); }, prepdel: () => { S.preps = (S.preps || []).filter(x => x.id !== id); save(); render(); },
    mile: () => { S.milestones[b.dataset.i] = b.checked; save(); }, toggleweight: () => { S.goals.showWeight = !S.goals.showWeight; save(); render(); },
    delweight: () => { S.weights.pop(); save(); render(); }, ask: () => ask(b.dataset.q), chatclear: () => { S.chat = []; save(); render(); },
    rmmeal: () => { S.routine.meals = S.routine.meals.filter(m => m.id !== id); save(); sheet(settings()); },
    addrt: () => { S.routine.meals.push({ id: uid(), type: 'Lanche da manhã', time: '10:00' }); save(); sheet(settings()); },
    export: async () => { const j = JSON.stringify(S, null, 2); try { await navigator.clipboard.writeText(j); notice('Seus dados foram copiados. Cole em um arquivo de texto para guardar.'); return; } catch {} const u = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })); const l = document.createElement('a'); l.href = u; l.download = 'entre-refeicoes-' + dstr() + '.json'; l.click(); URL.revokeObjectURL(u); },
    gsnow: async () => { const f = $('[data-form=gs]'); saveGs(f); notice(await syncSheets(true)); },
    wipe: () => confirmBox('Apagar todos os seus dados deste aparelho? Isso não pode ser desfeito.', () => { store.del(); S = defaults(); ui.ob = 0; render(); })
  };
  if (A[a]) { if (b.tagName === 'INPUT') { A[a](); } else A[a](); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.plan) { const [k, f] = t.dataset.plan.split('.'); S.plan[k] = S.plan[k] || {}; S.plan[k][f] = t.type === 'checkbox' ? t.checked : t.value.trim(); save(); }
  if (t.dataset.shopqty) { const i = S.shopping.find(x => x.id === t.dataset.shopqty); if (i) { i.qty = t.value; save(); } }
  if (t.dataset.rt) { S.routine.meals.find(m => m.id === t.dataset.rt).type = t.value; save(); }
  if (t.dataset.rm) { S.routine.meals.find(m => m.id === t.dataset.rm).time = t.value; save(); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  const d = new FormData(f), v = n => d.get(n), kind = f.dataset.form;
  if (kind === 'meal') {
    const rec = { id: v('id') || uid(), date: v('date'), type: v('type'), time: v('time'), foods: d.getAll('f'), extra: v('extra'), note: v('note'), hungerBefore: +v('hungerBefore'), satisfaction: +v('satisfaction'), guilt: +v('guilt'), guiltDuring: +v('guiltDuring') };
    if (rec.extra) rec.foods = [...rec.foods, rec.extra];
    const i = S.meals.findIndex(m => m.id === rec.id); if (i >= 0) S.meals[i] = rec; else S.meals.push(rec); closeSheet();
  }
  if (kind === 'hunger') { S.hunger.push({ id: uid(), date: dstr(), time: tstr(), hunger: +v('hunger'), craving: +v('craving'), fear: +v('fear'), comfort: +v('comfort'), satisf: +v('satisf'), fullness: +v('fullness'), discomfort: +v('discomfort'), emotion: v('emotion'), context: v('context'), thoughts: v('thoughts') }); closeSheet(); }
  if (kind === 'episode') { S.episodes.push({ id: uid(), date: dstr(), kind: v('kind'), lost: v('lost'), stop: v('stop'), phys: v('phys'), tasty: v('tasty'), fear: v('fear'), before: v('before'), after: v('after') }); closeSheet(); }
  if (kind === 'checkin') { S.checkins = S.checkins.filter(c => c.date !== dstr()); S.checkins.push({ id: uid(), date: dstr(), mood: v('mood'), energy: +v('energy'), tired: +v('tired'), hunger: +v('hunger'), stress: +v('stress'), day: +v('day') }); closeSheet(); }
  if (kind === 'delivery') { S.delivery.push({ id: uid(), date: dstr(), context: v('context'), planned: v('planned') === 'on' }); closeSheet(); }
  if (kind === 'addfood') { const n = v('n').trim(), c = v('c'); if (n && !S.foods[c].includes(n)) S.foods[c].push(n); }
  if (kind === 'shopadd') { S.shopping.push({ id: uid(), name: v('name').trim(), qty: v('qty'), cat: v('cat'), ess: v('ess') === 'on', done: false }); }
  if (kind === 'prep') { S.preps = S.preps || []; S.preps.unshift({ id: uid(), name: v('name'), made: v('made'), n: v('n'), exp: v('exp'), where: v('where') }); }
  if (kind === 'weight') { S.weights.push({ date: dstr(), kg: +v('kg') }); }
  if (kind === 'chat') { const q = v('q').trim(); if (q) { ask(q); return; } }
  if (kind === 'gs') { saveGs(f); closeSheet(); }
  if (kind === 'settings') { S.name = v('name').trim(); S.routine.wake = v('wake'); S.routine.sleep = v('sleep'); S.restrictions = v('restr').split('\n').map(x => x.trim()).filter(Boolean); closeSheet(); }
  save(); render();
});
function saveGs(f) { const d = new FormData(f); S.gsheets = Object.assign(S.gsheets || {}, { sid: (d.get('sid') || '').trim(), url: d.get('url').trim(), token: d.get('token').trim(), auto: d.get('auto') === 'on' }); save(); }
function checkinForm() {
  return `<h2>Check-in do dia</h2><form data-form="checkin"><label>Como estou<select name="mood">${['bem','tranquila','cansada','ansiosa','estressada','triste','irritada'].map(m => `<option>${m}</option>`).join('')}</select></label>
  ${rng('energy', 'Disposição física', 5)}${rng('tired', 'Cansaço', 5)}${rng('hunger', 'Fome agora')}${rng('stress', 'Estresse', 3)}${rng('day', 'Qualidade geral do dia', 5)}
  <div class="row"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>`;
}
function deliveryForm() {
  return `<h2>Registrar delivery</h2><p class="muted small">Sem culpa: é só para enxergar contexto.</p><form data-form="delivery"><label>Contexto<select name="context">${['Cansaço','Fome intensa','Planejado','Com companhia','Sem nada pronto em casa','Vontade/prazer','Outro'].map(c => `<option>${c}</option>`).join('')}</select></label>
  <label class="chk"><input type="checkbox" name="planned"> Já estava planejado</label><div class="row"><button type="button" class="ghost" data-a="close">Cancelar</button><button>Salvar</button></div></form>`;
}
function genShop() {
  const have = new Set(S.shopping.map(i => i.name.toLowerCase())), cat = n => (allFoods().find(f => f.n.toLowerCase() === n.toLowerCase()) || {}).c || 'Outros';
  let add = 0;
  DAYS.forEach(([k]) => { const p = S.plan[k] || {}; [p.lunch, p.snack, p.dinner].filter(Boolean).forEach(txt => txt.split(/[+,]/).map(s => s.trim()).filter(Boolean).forEach(n => { if (!have.has(n.toLowerCase())) { have.add(n.toLowerCase()); S.shopping.push({ id: uid(), name: n, qty: '', cat: cat(n), ess: false, done: false }); add++; } })); });
  save(); ui.org = 'shop'; render(); if (!add) notice('Nada novo para adicionar — preencha o planejamento da semana primeiro.');
}
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
