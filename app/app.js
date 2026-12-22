import { firebaseConfig, MASTER_EMAIL } from "./config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, query, where, orderBy, onSnapshot, getDoc, addDoc, setDoc, deleteDoc, updateDoc, runTransaction, arrayRemove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const MSG_PADRAO = "Oi, {nome}! Aqui é do Centro de Treinamento Barcelos 🥊\nVocê marcou que vai no treino de {aula} de {dia} às {hora}. Confirma sua presença? Responde SIM ou NÃO.";
const DIAS = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
const DIAS_C = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const MESES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const TIPOS = { mista:"Coletiva mista", feminina:"Coletiva feminina", particular:"Particular" };
const FORMATOS = { individual:["Individual",1], dupla:["Dupla",2], trio:["Trio",3] };
const brl = v => (Number(v)||0).toLocaleString("pt-BR", { style:"currency", currency:"BRL" });
const numBR = t => { const v = parseFloat(String(t||"").replace(/[^\d,.]/g,"").replace(/\.(?=\d{3}(\D|$))/g,"").replace(",", ".")); return isFinite(v) ? Math.round(v*100)/100 : NaN; };
const diasAtras = n => { const d=new Date(); d.setDate(d.getDate()-n); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); };

const S = { uid:null, owner:false, master:false, nomeProf:"", professores:[], precos:{}, confirmarProf:null, comoAluno:false, aulas:[], alunos:{}, meu:null, meuOk:false,
  mensagem:MSG_PADRAO, aberta:null, apagar:null, waAula:null, enviados:{}, editPerfil:false, subs:[] };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const hojeStr = () => { const d=new Date(); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); };
const parseData = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
const fmtDia = s => { const d=parseData(s); return DIAS[d.getDay()]+", "+pad(d.getDate())+"/"+pad(d.getMonth()+1); };
const primeiroNome = n => (n||"").trim().split(/\s+/)[0] || "";
function normTel(t){ let d=(t||"").replace(/\D/g,""); if(d.startsWith("00")) d=d.slice(2); if(d.length===10||d.length===11) d="55"+d; return d; }
function fmtTel(d){ if(!d) return ""; const m=d.match(/^55(\d{2})(\d{4,5})(\d{4})$/); return m?`(${m[1]}) ${m[2]}-${m[3]}`:"+"+d; }

let escrita = Promise.resolve();
const enfileirar = fn => { const p = escrita.then(fn); escrita = p.catch(()=>{}); return p; };

/* ---------- Firebase ---------- */
if (firebaseConfig.apiKey === "COLE_AQUI") {
  $("telaApp").hidden = false;
  $("sub").textContent = "Falta configurar";
  const b = $("semAcesso"); b.classList.remove("hidden");
  b.textContent = "Abra o arquivo config.js e cole os dados do seu projeto Firebase.";
  throw new Error("config.js não preenchido");
}
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

onAuthStateChanged(auth, async user => {
  S.subs.forEach(u => u()); S.subs = [];
  S.aulas=[]; S.alunos={}; S.meu=null; S.meuOk=false; S.comoAluno=false; S.editPerfil=false;
  S.owner=false; S.master=false; S.professores=[];
  if (!user) { $("telaLogin").hidden = false; $("telaApp").hidden = true; return; }
  $("telaLogin").hidden = true; $("telaApp").hidden = false;
  S.uid = user.uid;
  const email = (user.email || "").toLowerCase();
  let precisaConfirmar = false;
  if (email && email === MASTER_EMAIL.toLowerCase()) {
    if (user.emailVerified) { S.owner = true; S.master = true; S.nomeProf = user.displayName || "Master"; } else precisaConfirmar = true;
  } else if (email) {
    try {
      const d = await getDoc(doc(db, "professores", email));
      if (d.exists()) { if (user.emailVerified) { S.owner = true; S.nomeProf = d.data().nome || user.displayName || "Professor"; } else precisaConfirmar = true; }
    } catch(_) {}
  }
  const aviso = $("semAcesso");
  if (precisaConfirmar) {
    aviso.classList.remove("hidden");
    aviso.innerHTML = `Este e-mail está cadastrado como professor, mas ainda não foi confirmado. Abra o link que enviamos para o seu e-mail e entre de novo. <button class="link" data-act="reenviar">Reenviar link</button>`;
  } else { aviso.classList.add("hidden"); aviso.textContent = ""; }
  $("fData").value = hojeStr(); $("fInicio").value = hojeStr();

  S.subs.push(onSnapshot(query(collection(db,"aulas"), where("data", ">=", diasAtras(45))), s => {
    S.aulas = s.docs.map(d => ({ id:d.id, ...d.data() })).sort((a,b) => (a.quando||"").localeCompare(b.quando||"")); render();
  }, console.warn));
  if (S.master) {
    S.subs.push(onSnapshot(collection(db,"professores"), s => {
      S.professores = s.docs.map(d => ({ email:d.id, ...d.data() })).sort((a,b) => (a.nome||"").localeCompare(b.nome||"","pt")); renderProfs();
    }, console.warn));
  }
  if (S.owner) {
    S.subs.push(onSnapshot(doc(db,"config","precos"), s => { S.precos = s.exists() ? s.data() : {}; preencherValor(); }, console.warn));
    S.subs.push(onSnapshot(collection(db,"alunos"), s => {
      const m = {}; s.docs.forEach(d => m[d.id] = d.data()); S.alunos = m; render();
    }, console.warn));
    S.subs.push(onSnapshot(doc(db,"config","geral"), s => {
      S.mensagem = (s.exists() && s.data().mensagem) || MSG_PADRAO;
      if (document.activeElement !== $("waMsg")) $("waMsg").value = S.mensagem;
    }, console.warn));
  }
  S.subs.push(onSnapshot(doc(db,"alunos",S.uid), s => {
    S.meu = s.exists() ? s.data() : null;
    if (S.meu === null && user.displayName && !$("pNome").value) $("pNome").value = user.displayName;
    S.meuOk = true; render();
  }, console.warn));
  render();
});

/* ---------- login ---------- */
const stL = (t, ok) => { const s=$("stLogin"); s.className = "status " + (ok?"ok":"err"); s.textContent = t; };
const ERROS = {
  "auth/invalid-credential":"E-mail ou senha incorretos.", "auth/wrong-password":"E-mail ou senha incorretos.",
  "auth/user-not-found":"E-mail ou senha incorretos.", "auth/email-already-in-use":"Esse e-mail já tem conta. Use Entrar.",
  "auth/weak-password":"A senha precisa ter pelo menos 6 caracteres.", "auth/invalid-email":"Confira o e-mail.",
  "auth/popup-closed-by-user":"Login cancelado.", "auth/too-many-requests":"Muitas tentativas. Espere um pouco e tente de novo.",
  "auth/unauthorized-domain":"Este endereço não está autorizado no Firebase (Authentication > Configurações > Domínios autorizados)."
};
const erroTxt = e => ERROS[e.code] || "Não deu para entrar. Tente de novo.";
$("btnGoogle").onclick = async () => { try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch(e){ stL(erroTxt(e)); } };
$("btnEntrar").onclick = async () => {
  try { await signInWithEmailAndPassword(auth, $("lEmail").value.trim(), $("lSenha").value); } catch(e){ stL(erroTxt(e)); }
};
$("btnCriarConta").onclick = async () => {
  const em=$("lEmail").value.trim(), se=$("lSenha").value;
  if (!em || !se) return stL("Preencha e-mail e uma senha (mínimo 6 caracteres) e toque em Criar conta.");
  try { const c = await createUserWithEmailAndPassword(auth, em, se); sendEmailVerification(c.user).catch(()=>{}); } catch(e){ stL(erroTxt(e)); }
};
$("btnEsqueci").onclick = async () => {
  const em=$("lEmail").value.trim(); if (!em) return stL("Escreva seu e-mail acima e toque em Esqueci a senha.");
  try { await sendPasswordResetEmail(auth, em); stL("Enviamos um e-mail para você criar uma nova senha.", true); } catch(e){ stL(erroTxt(e)); }
};
document.querySelectorAll(".sair").forEach(b => b.onclick = () => signOut(auth));

/* ---------- render ---------- */
function render(){
  const prof = S.owner && !S.comoAluno;
  $("professor").classList.toggle("hidden", !prof);
  $("aluno").classList.toggle("hidden", prof);
  $("btnVoltarProf").classList.toggle("hidden", !S.owner);
  $("sub").textContent = prof ? (S.master ? "Painel master" : "Painel do professor") : "Centro de Treinamento Barcelos";
  $("areaMaster").classList.toggle("hidden", !S.master);
  if (prof) renderProf(); else renderAluno();
  if (S.waAula) renderWa();
}
const ehParticular = a => a && a.tipo === "particular";
const reservasDe = a => Array.isArray(a.reservas) && a.reservas.length ? a.reservas : (a.reservadaPor ? [a.reservadaPor] : []);
const vagasDe = a => a.vagas || (FORMATOS[a.formato] ? FORMATOS[a.formato][1] : 1);
const formatoNome = a => (FORMATOS[a.formato] || FORMATOS.individual)[0];
const precoDe = (a, f) => a.precos ? a.precos[f] : (f === (a.formato || "individual") ? a.valor : null);
const formatosOferecidos = a => Object.keys(FORMATOS).filter(f => precoDe(a, f) > 0);
const formatoDefinido = a => !!a.formato && (!a.precos || reservasDe(a).length > 0);
function chipTipo(a){
  if (ehParticular(a)) return `<span class="chip part">Particular${formatoDefinido(a) ? ` · ${esc(formatoNome(a))}` : ""}</span>`;
  if (a.tipo === "feminina") return `<span class="chip fem">Coletiva feminina</span>`;
  return `<span class="chip tipo">Coletiva mista</span>`;
}
function precoHTML(a){
  if (!ehParticular(a)) return "";
  if (!formatoDefinido(a)) return `<div class="precos">${formatosOferecidos(a).map(f => `<span>${FORMATOS[f][0]}: <b>${brl(precoDe(a,f))}</b>${f!=="individual"?" por aluno":""}</span>`).join("")}</div>`;
  const v = precoDe(a, a.formato); if (!(v > 0)) return "";
  return `<div class="preco">${brl(v)} <small>${vagasDe(a) > 1 ? "por aluno" : ""}${vagasDe(a) > 1 && S.owner && !S.comoAluno ? ` · ${brl(v * vagasDe(a))} com a turma completa` : ""}</small></div>`;
}
function contagem(aulaId){
  const aula = S.aulas.find(x => x.id === aulaId);
  if (ehParticular(aula)) {
    return { vai: reservasDe(aula).map(u => ({ id:u, ...(S.alunos[u] || { nome:"Aluno" }) })), nao: [] };
  }
  const vai=[], nao=[];
  for (const [id,a] of Object.entries(S.alunos)) {
    const r = a.respostas && a.respostas[aulaId];
    if (r === "vai") vai.push({id, ...a}); else if (r === "nao") nao.push({id, ...a});
  }
  const ord = (x,y) => (x.nome||"").localeCompare(y.nome||"","pt");
  return { vai: vai.sort(ord), nao: nao.sort(ord) };
}
function blocoData(a){
  const d = parseData(a.data);
  return `<div class="date" aria-hidden="true"><span class="d">${pad(d.getDate())}</span><span class="w">${DIAS_C[d.getDay()]}</span><span class="m">${MESES[d.getMonth()]}</span></div>`;
}
function cardProf(a, passada){
  const c = contagem(a.id); const part = ehParticular(a); const aberta = S.aberta === a.id; const apagando = S.apagar === a.id;
  const confirmou = x => !!(x.confirmados && x.confirmados[a.id]);
  const lista = arr => arr.length ? `<ul>${arr.map(x=>`<li>${esc(x.nome||"Sem nome")}${confirmou(x)?` <span class="conf">✓ confirmou</span>`:""}</li>`).join("")}</ul>` : `<span class="hint">Ninguém ainda</span>`;
  const nConf = c.vai.filter(confirmou).length, ehHoje = a.data === hojeStr();
  return `<article class="card${passada?" past":""}">${blocoData(a)}<div class="body">
      <div class="title"><span class="hora">${esc(a.hora)}</span><span class="nome">${esc(a.nome)}</span></div>
      ${part
        ? `<div class="counts">${chipTipo(a)}${!formatoDefinido(a) ? `<span class="chip livre">Livre</span>` : c.vai.length >= vagasDe(a) ? `<span class="chip vai">Completa</span>` : `<span class="chip livre">${c.vai.length} de ${vagasDe(a)} · falta${vagasDe(a)-c.vai.length>1?"m":""} ${vagasDe(a)-c.vai.length}</span>`}</div>
           ${precoHTML(a)}
           ${c.vai.length ? `<ul class="reslist">${c.vai.map(x => `<li><span>${esc(x.nome||"Aluno")}${confirmou(x)?` <span class="conf">✓ confirmou</span>`:""}</span>${passada ? "" : (S.liberar === a.id+"|"+x.id
              ? `<span style="display:flex;gap:6px"><button class="danger solid small" data-act="liberarSim" data-id="${a.id}" data-uid="${x.id}">Remover</button><button class="ghost small" data-act="liberarNao">Cancelar</button></span>`
              : `<button class="ghost small" data-act="liberar" data-id="${a.id}" data-uid="${x.id}">Tirar da aula</button>`)}</li>`).join("")}</ul>` : ""}`
        : `<div class="counts">${chipTipo(a)}<span class="chip vai">${c.vai.length} ${c.vai.length===1?"vai":"vão"}</span><span class="chip nao">${c.nao.length} não ${c.nao.length===1?"vai":"vão"}</span>${ehHoje && c.vai.length ? `<span class="chip vai">✓ ${nConf} de ${c.vai.length} confirmaram</span>` : ""}</div>`}
      ${aberta && !part ? `<div class="who"><div class="vai"><h4>Vão</h4>${lista(c.vai)}</div><div class="nao"><h4>Não vão</h4>${lista(c.nao)}</div></div>` : ""}
      <div class="actions">
        ${part ? ""
          : `<button class="ghost small" data-act="ver" data-id="${a.id}" aria-expanded="${aberta}">${aberta?"Esconder nomes":"Ver nomes"}</button>`}
        ${passada ? "" : `<button class="wa small" data-act="wa" data-id="${a.id}" ${c.vai.length?"":"disabled"}>Confirmar no WhatsApp</button>`}
        ${apagando
          ? `<button class="danger solid small" data-act="apagarSim" data-id="${a.id}">Confirmar exclusão</button><button class="ghost small" data-act="apagarNao">Cancelar</button>`
          : `<button class="danger small" data-act="apagar" data-id="${a.id}">Excluir</button>`}
      </div></div></article>`;
}
function renderProf(){
  const hoje = hojeStr();
  const prox = S.aulas.filter(a => a.data >= hoje), pass = S.aulas.filter(a => a.data < hoje).reverse();
  $("listaProf").innerHTML = prox.length ? prox.map(a=>cardProf(a,false)).join("")
    : `<div class="empty">Nenhuma aula marcada. Crie a primeira no formulário acima.</div>`;
  $("listaPassadas").innerHTML = pass.length ? pass.map(a=>cardProf(a,true)).join("") : `<p class="hint">Nenhuma aula passada.</p>`;
}
function aulasDeHojeAinda(){
  const agora = new Date(), hoje = hojeStr();
  const limite = pad(Math.max(0, agora.getHours()-1)) + ":" + pad(agora.getMinutes());
  return S.aulas.filter(a => a.data === hoje && a.hora >= limite);
}
function renderLembretes(){
  const resp = S.meu.respostas || {}, conf = S.meu.confirmados || {};
  $("lembretes").innerHTML = aulasDeHojeAinda().map(a => {
    const part = ehParticular(a);
    if (part && !reservasDe(a).includes(S.uid)) return "";
    if (!part && resp[a.id] === "nao") return "";
    const quando = `hoje às ${esc(a.hora)}`;
    if (conf[a.id]) return `<div class="lembrete ok" role="status"><p>✓ Presença confirmada: ${esc(a.nome)}, ${quando}. Até lá! 🥊</p></div>`;
    const marcou = part || resp[a.id] === "vai";
    return `<div class="lembrete"><span class="big">Treino ${quando}</span>
      <p>${marcou ? `Você marcou que vai no ${esc(a.nome)}. Confirma?` : `Tem ${esc(a.nome)} hoje. Você vai?`}</p>
      <div class="acts">
        <button class="sim" data-act="confHoje" data-id="${a.id}">${marcou ? "Confirmo" : "Vou"}</button>
        <button class="nao" data-act="${part ? "reservar" : "rsvp"}" data-val="${part ? "cancelar" : "nao"}" data-id="${a.id}">${marcou ? "Não vou mais" : "Não vou"}</button>
      </div></div>`;
  }).join("");
}
function renderAluno(){
  if (!S.meuOk) return;
  const temPerfil = S.meu && S.meu.nome && S.meu.telefone;
  const mostrarForm = !temPerfil || S.editPerfil;
  const form = $("formPerfil");
  if (mostrarForm && form.classList.contains("hidden") && temPerfil) {
    $("pNome").value = S.meu.nome; $("pTel").value = fmtTel(S.meu.telefone);
  }
  form.classList.toggle("hidden", !mostrarForm);
  $("btnCancelPerfil").classList.toggle("hidden", !temPerfil);
  $("areaAluno").classList.toggle("hidden", mostrarForm);
  if (mostrarForm) return;
  $("ola").innerHTML = `Olá, <b>${esc(primeiroNome(S.meu.nome))}</b>. Marque se vai em cada treino.`;
  renderLembretes();
  const hoje = hojeStr(); const prox = S.aulas.filter(a => a.data >= hoje); const resp = S.meu.respostas || {};
  $("listaAluno").innerHTML = prox.length ? prox.map(a => {
    const r = resp[a.id];
    if (ehParticular(a)) {
      const res = reservasDe(a), def = formatoDefinido(a), vagas = vagasDe(a), minha = res.includes(S.uid), cheia = def && res.length >= vagas;
      const livres = Math.max(0, vagas - res.length);
      let acao;
      if (minha) acao = `<button class="minha" data-act="reservar" data-val="cancelar" data-id="${a.id}" aria-pressed="true">Reservado por você ✓ · Cancelar</button>`;
      else if (cheia) acao = `<span class="ocupada">Horário já reservado</span>`;
      else if (!def) acao = `<p class="hint" style="margin:0">Escolha como quer fazer a aula:</p><div class="opcoes">${formatosOferecidos(a).map(f =>
          `<button data-act="reservar" data-val="reservar" data-formato-res="${f}" data-id="${a.id}"><span>${FORMATOS[f][0]}${f!=="individual"?` <small>(${FORMATOS[f][1]} alunos)</small>`:""}</span><b>${brl(precoDe(a,f))}${f!=="individual"?` <small>por aluno</small>`:""}</b></button>`).join("")}</div>`;
      else acao = `<button class="primary" data-act="reservar" data-val="reservar" data-id="${a.id}">Entrar na ${esc(formatoNome(a).toLowerCase())}</button>`;
      return `<article class="card">${blocoData(a)}<div class="body">
        <div class="title"><span class="hora">${esc(a.hora)}</span><span class="nome">${esc(a.nome)}</span></div>
        <div class="counts">${chipTipo(a)}</div>
        ${def ? precoHTML(a) : ""}
        ${def && vagas > 1 ? `<div class="vagas">${livres ? `Falta${livres>1?"m":""} ${livres} aluno${livres>1?"s":""} para completar a ${esc(formatoNome(a).toLowerCase())}` : `${esc(formatoNome(a))} completa`}</div>` : ""}
        <div class="reserva">${acao}</div>
      </div></article>`;
    }
    return `<article class="card">${blocoData(a)}<div class="body">
      <div class="title"><span class="hora">${esc(a.hora)}</span><span class="nome">${esc(a.nome)}</span></div>
      <div class="counts">${chipTipo(a)}</div>
      <div class="rsvp" role="group" aria-label="Presença em ${esc(fmtDia(a.data))} às ${esc(a.hora)}">
        <button class="v" data-act="rsvp" data-val="vai" data-id="${a.id}" aria-pressed="${r==="vai"}">Vou</button>
        <button class="n" data-act="rsvp" data-val="nao" data-id="${a.id}" aria-pressed="${r==="nao"}">Não vou</button>
      </div></div></article>`;
  }).join("") : `<div class="empty">Nenhum treino marcado ainda. Volte mais tarde.</div>`;
}

/* ---------- professor ---------- */
let modo = "unica", tipo = "mista";
const CAMPOS_PRECO = { individual:"pIndividual", dupla:"pDupla", trio:"pTrio" };
const NOMES_PADRAO = { mista:"Muay Thai", feminina:"Muay Thai Feminino", particular:"Aula particular" };
const DICAS = {
  mista: "Turma aberta: vários alunos podem marcar presença.",
  feminina: "Turma só para mulheres: vários alunos podem marcar presença.",
  particular: "O primeiro aluno escolhe individual, dupla ou trio. Quando as vagas do formato enchem, a aula fica bloqueada."
};
function preencherValor(){
  for (const [f, id] of Object.entries(CAMPOS_PRECO)) {
    const v = S.precos && S.precos[f];
    if (!$(id).value && v != null) $(id).value = String(v).replace(".", ",");
  }
}
document.querySelectorAll("[data-tipo]").forEach(b => b.onclick = () => {
  const antes = tipo; tipo = b.dataset.tipo;
  document.querySelectorAll("[data-tipo]").forEach(x => x.setAttribute("aria-pressed", x===b));
  $("tipoHint").textContent = DICAS[tipo];
  $("partOpts").classList.toggle("hidden", tipo !== "particular");
  const n = $("fNome");
  if (!n.value.trim() || n.value.trim() === NOMES_PADRAO[antes]) n.value = NOMES_PADRAO[tipo];
  if (tipo === "particular") preencherValor();
});
document.querySelectorAll("[data-modo]").forEach(b => b.onclick = () => {
  modo = b.dataset.modo;
  document.querySelectorAll("[data-modo]").forEach(x => x.setAttribute("aria-pressed", x===b));
  $("modoUnica").classList.toggle("hidden", modo!=="unica");
  $("modoSemanal").classList.toggle("hidden", modo!=="semanal");
});
document.querySelectorAll("[data-dia]").forEach(b => b.onclick = () =>
  b.setAttribute("aria-pressed", b.getAttribute("aria-pressed")!=="true"));

$("btnCriar").onclick = async () => {
  const st = $("stCriar"); st.className = "status";
  const nome = $("fNome").value.trim() || NOMES_PADRAO[tipo];
  let precos = null;
  if (tipo === "particular") {
    precos = {};
    for (const [f, id] of Object.entries(CAMPOS_PRECO)) { const v = numBR($(id).value); if (v > 0) precos[f] = v; }
    if (!Object.keys(precos).length) { st.className="status err"; st.textContent="Informe o valor de pelo menos um formato (individual, dupla ou trio)."; return; }
  }
  let datas = [], hora;
  if (modo === "unica") { hora = $("fHora").value; if ($("fData").value) datas = [$("fData").value]; }
  else {
    hora = $("fHora2").value;
    const dias = [...document.querySelectorAll("[data-dia][aria-pressed=true]")].map(b=>+b.dataset.dia);
    const ini = $("fInicio").value; const sem = Math.min(26, Math.max(1, +$("fSemanas").value || 1));
    if (!dias.length) { st.className="status err"; st.textContent="Escolha pelo menos um dia da semana."; return; }
    if (ini) { const d = parseData(ini);
      for (let i=0;i<sem*7;i++){ const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()+i);
        if (dias.includes(x.getDay())) datas.push(x.getFullYear()+"-"+pad(x.getMonth()+1)+"-"+pad(x.getDate())); } }
  }
  if (!datas.length) { st.className="status err"; st.textContent="Escolha a data."; return; }
  if (!hora) { st.className="status err"; st.textContent="Escolha o horário."; return; }
  $("btnCriar").disabled = true; st.textContent = "Criando…";
  try {
    const extra = tipo === "particular" ? { precos, formato: null, vagas: null, reservas: [] } : {};
    for (const data of datas) await addDoc(collection(db,"aulas"), { nome, tipo, ...extra, data, hora, quando: data+"T"+hora, professor: S.nomeProf || "", criada: Date.now() });
    if (tipo === "particular") setDoc(doc(db,"config","precos"), precos, { merge:true }).catch(()=>{});
    st.className="status ok"; st.textContent = datas.length===1 ? "Aula criada." : `${datas.length} aulas criadas.`;
  } catch(e) { st.className="status err"; st.textContent = "Não deu para criar a aula. Confira as regras do Firestore e o e-mail do professor."; }
  finally { $("btnCriar").disabled = false; }
};
$("togglePassadas").onclick = () => {
  const h=$("listaPassadas").classList.toggle("hidden");
  $("togglePassadas").textContent = h ? "Mostrar aulas passadas" : "Esconder aulas passadas";
};
$("verAluno").onclick = () => { S.comoAluno = true; render(); };
$("btnVoltarProf").onclick = () => { S.comoAluno = false; render(); };

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const id = b.dataset.id, act = b.dataset.act;
  if (act==="ver") { S.aberta = S.aberta===id ? null : id; render(); }
  else if (act==="apagar") { S.apagar = id; render(); }
  else if (act==="apagarNao") { S.apagar = null; render(); }
  else if (act==="apagarSim") { S.apagar = null; try { await deleteDoc(doc(db,"aulas",id)); } catch(_){} }
  else if (act==="wa") abrirWa(id);
  else if (act==="rsvp") responder(id, b.dataset.val);
  else if (act==="confHoje") confirmarHoje(id);
  else if (act==="reservar") reservar(id, b.dataset.val === "reservar", b, b.dataset.formatoRes);
  else if (act==="liberar") { S.liberar = id+"|"+b.dataset.uid; render(); }
  else if (act==="liberarNao") { S.liberar = null; render(); }
  else if (act==="liberarSim") { S.liberar = null; tirarDaAula(id, b.dataset.uid); }
  else if (act==="remProf") { S.confirmarProf = b.dataset.email; renderProfs(); }
  else if (act==="remProfNao") { S.confirmarProf = null; renderProfs(); }
  else if (act==="remProfSim") { S.confirmarProf = null; deleteDoc(doc(db,"professores",b.dataset.email)).catch(()=>{}); }
  else if (act==="reenviar") { if (auth.currentUser) sendEmailVerification(auth.currentUser).then(() => { b.textContent = "Link enviado"; }).catch(() => { b.textContent = "Tente mais tarde"; }); }
  else if (act==="enviado") { const uid=b.dataset.uid; setTimeout(() => { S.enviados[S.waAula+"|"+uid] = true; renderWa(); }, 300); }
  else if (act==="copiar") copiar(b);
});

/* ---------- WhatsApp ---------- */
function msgPara(aluno, aula){
  return ($("waMsg").value || MSG_PADRAO).replaceAll("{nome}", primeiroNome(aluno.nome))
    .replaceAll("{aula}", aula.nome).replaceAll("{dia}", fmtDia(aula.data)).replaceAll("{hora}", aula.hora);
}
function abrirWa(id){ S.waAula = id; $("waMsg").value = S.mensagem; $("waModal").hidden = false; renderWa(); $("waFechar").focus(); }
function renderWa(){
  const aula = S.aulas.find(a => a.id===S.waAula);
  if (!aula) { $("waModal").hidden = true; S.waAula=null; return; }
  $("waAulaTxt").textContent = `${aula.nome} — ${fmtDia(aula.data)} às ${aula.hora}`;
  const vai = contagem(aula.id).vai; let proximo = null, feitos = 0;
  $("waLista").innerHTML = vai.map(a => {
    const ok = !!S.enviados[S.waAula+"|"+a.id]; if (ok) feitos++;
    const tel = a.telefone; const href = tel ? `https://wa.me/${tel}?text=${encodeURIComponent(msgPara(a, aula))}` : "";
    if (!ok && tel && !proximo) proximo = { href, uid:a.id };
    return `<li><div class="info"><b>${esc(a.nome||"Sem nome")}</b><span>${tel?esc(fmtTel(tel)):"Sem WhatsApp cadastrado"}</span></div>
      ${ok ? `<span class="sent">Enviado ✓</span>` : ""}
      ${tel ? `<a class="btn wa small" href="${href}" target="_blank" rel="noopener" data-act="enviado" data-uid="${a.id}">${ok?"De novo":"Enviar"}</a>
      <button class="ghost small" data-act="copiar" data-uid="${a.id}">Copiar</button>` : ""}</li>`;
  }).join("") || `<li><span class="hint">Ninguém marcou que vai nesta aula.</span></li>`;
  $("waResumo").textContent = `${feitos} de ${vai.length} enviadas`;
  const p = $("waProximo");
  if (proximo) { p.href = proximo.href; p.dataset.act="enviado"; p.dataset.uid=proximo.uid; p.classList.remove("hidden"); }
  else p.classList.add("hidden");
}
async function copiar(b){
  const aula = S.aulas.find(a => a.id===S.waAula); const al = S.alunos[b.dataset.uid]; if(!aula||!al) return;
  try { await navigator.clipboard.writeText(msgPara(al, aula)); b.textContent = "Copiado"; } catch { b.textContent = "Não copiou"; }
}
$("waFechar").onclick = () => { $("waModal").hidden = true; S.waAula = null; };
$("waModal").addEventListener("click", e => { if (e.target.id==="waModal") $("waFechar").click(); });
document.addEventListener("keydown", e => { if (e.key==="Escape" && !$("waModal").hidden) $("waFechar").click(); });
let tMsg;
$("waMsg").addEventListener("input", () => {
  renderWa(); clearTimeout(tMsg);
  tMsg = setTimeout(() => { const v = $("waMsg").value;
    if (v !== S.mensagem && S.owner) { S.mensagem = v; enfileirar(() => setDoc(doc(db,"config","geral"), { mensagem: v })).catch(()=>{}); }
  }, 1000);
});

/* ---------- aluno ---------- */
$("btnPerfil").onclick = async () => {
  const st = $("stPerfil"); st.className = "status";
  const nome = $("pNome").value.trim(); const tel = normTel($("pTel").value);
  if (!nome) { st.className="status err"; st.textContent="Escreva seu nome."; return; }
  if (tel.length < 12) { st.className="status err"; st.textContent="Confira o WhatsApp: use DDD + número."; return; }
  $("btnPerfil").disabled = true;
  try {
    await enfileirar(() => setDoc(doc(db,"alunos",S.uid), { nome, telefone: tel, respostas: (S.meu && S.meu.respostas) || {}, confirmados: (S.meu && S.meu.confirmados) || {}, atualizado: Date.now() }));
    S.editPerfil = false; st.textContent = ""; render();
  } catch(e) { st.className="status err"; st.textContent="Não deu para salvar. Verifique sua internet e tente de novo."; }
  finally { $("btnPerfil").disabled = false; }
};
$("btnCancelPerfil").onclick = () => { S.editPerfil = false; render(); };
$("editarPerfil").onclick = () => { S.editPerfil = true; $("formPerfil").classList.add("hidden"); render(); };

function salvarFicha(mudar){
  return enfileirar(async () => {
    const base = S.meu || {};
    const resp = { ...(base.respostas||{}) }, conf = { ...(base.confirmados||{}) };
    mudar(resp, conf);
    const ids = new Set(S.aulas.map(a => a.id));
    for (const k of Object.keys(resp)) if (!ids.has(k)) delete resp[k];
    for (const k of Object.keys(conf)) if (!ids.has(k)) delete conf[k];
    await setDoc(doc(db,"alunos",S.uid), { nome: base.nome, telefone: base.telefone, respostas: resp, confirmados: conf, atualizado: Date.now() });
  }).catch(() => { $("ola").textContent = "Não deu para salvar sua resposta. Verifique a internet e tente de novo."; });
}
function responder(aulaId, val){
  if (!S.uid || !S.meu || (S.meu.respostas||{})[aulaId] === val) return;
  salvarFicha((resp, conf) => { resp[aulaId] = val; if (val !== "vai") delete conf[aulaId]; });
}
function confirmarHoje(aulaId){
  if (!S.uid || !S.meu) return;
  const aula = S.aulas.find(a => a.id === aulaId);
  salvarFicha((resp, conf) => { if (!ehParticular(aula)) resp[aulaId] = "vai"; conf[aulaId] = true; });
}

setInterval(() => { if (S.meu && !$("aluno").classList.contains("hidden")) renderLembretes(); }, 60000);

/* ---------- instalar como app ---------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
let promptInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; $("installBar").classList.remove("hidden"); });
$("btnInstalar").onclick = async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $("installBar").classList.add("hidden"); };
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) {
  $("installTxt").textContent = "Para instalar: toque em Compartilhar e depois em Adicionar à Tela de Início.";
  $("btnInstalar").classList.add("hidden"); $("installBar").classList.remove("hidden");
}

/* ---------- aula particular ---------- */
async function reservar(aulaId, reservar, btn, escolhido){
  if (!S.uid || !S.meu) return;
  if (btn) btn.disabled = true;
  try {
    await runTransaction(db, async tx => {
      const ref = doc(db, "aulas", aulaId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw { code: "sumiu" };
      const a = snap.data();
      const legado = a.reservadaPor || null;
      const lista = Array.isArray(a.reservas) ? a.reservas : [];
      if (reservar) {
        if (lista.includes(S.uid) || legado === S.uid) return;
        if (legado) throw { code: "ocupada" };
        if (a.precos && lista.length === 0) {
          if (!escolhido || !(a.precos[escolhido] > 0)) throw { code: "mudou" };
          tx.update(ref, { reservas: [S.uid], formato: escolhido, vagas: FORMATOS[escolhido][1] });
          return;
        }
        if (escolhido && a.formato && escolhido !== a.formato) throw { code: "ocupada" };
        if (lista.length >= vagasDe(a)) throw { code: "ocupada" };
        tx.update(ref, { reservas: [...lista, S.uid] });
      } else {
        if (legado === S.uid) { tx.update(ref, { reservadaPor: null, reservadaEm: null }); return; }
        if (!lista.includes(S.uid)) return;
        const resto = lista.filter(u => u !== S.uid);
        tx.update(ref, a.precos && resto.length === 0 ? { reservas: [], formato: null, vagas: null } : { reservas: resto });
      }
    });
    if (!reservar) salvarFicha((resp, conf) => { delete conf[aulaId]; });
  } catch (e) {
    const ocup = e && (e.code === "ocupada" || e.code === "permission-denied");
    $("ola").textContent = ocup ? "As vagas dessa aula foram preenchidas antes de você."
      : e && e.code === "sumiu" ? "Essa aula foi excluída pelo professor."
      : e && e.code === "mudou" ? "Outro aluno escolheu o formato dessa aula antes de você. Confira de novo."
      : "Não deu para salvar. Verifique a internet e tente de novo.";
    if (btn) btn.disabled = false;
  }
}

async function tirarDaAula(aulaId, uid){
  const a = S.aulas.find(x => x.id === aulaId); if (!a) return;
  const mud = { reservas: arrayRemove(uid) };
  if (a.precos && reservasDe(a).filter(u => u !== uid).length === 0) { mud.formato = null; mud.vagas = null; }
  if (a.reservadaPor === uid) { mud.reservadaPor = null; mud.reservadaEm = null; }
  try { await updateDoc(doc(db,"aulas",aulaId), mud); } catch(_) {}
}

/* ---------- professores (master) ---------- */
function renderProfs(){
  if (!S.master) return;
  $("listaProfs").innerHTML = S.professores.length ? S.professores.map(p => `<li>
      <div class="info"><b>${esc(p.nome||"Professor")}</b><span>${esc(p.email)}</span></div>
      ${S.confirmarProf === p.email
        ? `<button class="danger solid small" data-act="remProfSim" data-email="${esc(p.email)}">Remover</button><button class="ghost small" data-act="remProfNao">Cancelar</button>`
        : `<button class="ghost small" data-act="remProf" data-email="${esc(p.email)}">Remover</button>`}
    </li>`).join("") : `<li><span class="hint">Nenhum professor além de você.</span></li>`;
}
$("btnAddProf").onclick = async () => {
  const st = $("stProf"); st.className = "status";
  const nome = $("prNome").value.trim(), em = $("prEmail").value.trim().toLowerCase();
  if (!nome) { st.className="status err"; st.textContent="Escreva o nome do professor."; return; }
  if (!/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(em)) { st.className="status err"; st.textContent="Confira o e-mail."; return; }
  if (em === MASTER_EMAIL.toLowerCase()) { st.className="status err"; st.textContent="Esse é o seu e-mail de master."; return; }
  $("btnAddProf").disabled = true;
  try {
    await setDoc(doc(db,"professores",em), { nome, criado: Date.now() });
    $("prNome").value = ""; $("prEmail").value = "";
    st.className="status ok"; st.textContent = `${nome} adicionado. Peça para entrar no app com ${em}.`;
  } catch(e) { st.className="status err"; st.textContent="Não deu para adicionar. Confira se as regras novas do Firebase foram publicadas."; }
  finally { $("btnAddProf").disabled = false; }
};
