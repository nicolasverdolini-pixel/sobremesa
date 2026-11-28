// Trivia en red: la misma pregunta en todos los celus; acertar suma y cuanto más rápido, más.

JUEGOS_RED.trivia = (() => {
  const COLORES = ['rojo', 'celeste', 'amarillo', 'verde'];
  const FORMAS = ['▲', '◆', '●', '■'];
  let reloj = null, finLocal = 0, visto = '', avisoTiempo = 0;
  let miRespuesta = null; // lo que respondí en este celu: { vez, n, i }

  const presentes = (ctx, e) => e.jugadores.filter(id => ctx.jugadores.some(j => j.id === id));

  // ---------- Anfitrión ----------
  function armarPreguntas(op) {
    const bancos = op.banco === 'mezcla' ? Object.keys(TRIVIA) : [op.banco];
    const lista = [];
    const vistas = new Set();
    for (let k = 0; lista.length < op.total && k < op.total * 6; k++) {
      const b = bancos[k % bancos.length];
      const p = App.sacar('trivia:' + b, TRIVIA[b].preguntas);
      if (vistas.has(p[0])) continue;
      vistas.add(p[0]);
      const opciones = App.mezclar(p.slice(1));
      lista.push({ texto: p[0], opciones, correcta: opciones.indexOf(p[1]), banco: b });
    }
    return lista;
  }

  function empezar(ctx, op) {
    const jugadores = ctx.jugadores.map(j => j.id);
    Object.assign(ctx.memoria, { op, preguntas: armarPreguntas(op) });
    const base = {
      juego: 'trivia', vez: Date.now(), banco: op.banco, seg: op.seg, total: ctx.memoria.preguntas.length, n: 0, jugadores,
      nombres: Object.fromEntries(ctx.jugadores.map(j => [j.id, j.nombre])), puntos: Object.fromEntries(jugadores.map(id => [id, 0])),
    };
    pregunta(ctx, base);
  }

  function pregunta(ctx, base) {
    const k = base.n;
    const q = ctx.memoria.preguntas[k];
    ctx.memoria.elecciones = {};
    ctx.memoria.inicio = Date.now();
    ctx.memoria.fin = Date.now() + base.seg * 1000 + 800;
    ctx.publicar({ ...base, fase: 'pregunta', n: k + 1, q: { texto: q.texto, opciones: q.opciones, banco: q.banco }, respondieron: [], res: null, restante: base.seg * 1000 });
  }

  function revelar(ctx) {
    const e = ctx.estado;
    if (e.fase !== 'pregunta') return;
    const q = ctx.memoria.preguntas[e.n - 1];
    const el = ctx.memoria.elecciones || {};
    const ganados = {};
    for (const [id, r] of Object.entries(el)) {
      if (r.i !== q.correcta) { ganados[id] = 0; continue; }
      const rapidez = Math.max(0, 1 - r.ms / (e.seg * 1000));
      ganados[id] = 500 + Math.round(500 * rapidez);
    }
    const puntos = { ...e.puntos };
    Object.entries(ganados).forEach(([id, p]) => { puntos[id] = (puntos[id] || 0) + p; });
    ctx.memoria.fin = 0;
    ctx.publicar({ ...e, fase: 'respuesta', puntos, res: { correcta: q.correcta, elecciones: Object.fromEntries(Object.entries(el).map(([id, r]) => [id, r.i])), ganados } });
  }

  function accion(ctx, de, a) {
    const e = ctx.estado;
    if (!e || e.juego !== 'trivia') return;
    const host = de === ctx.yo;
    if (a.tipo === 'resp' && e.fase === 'pregunta' && a.n === e.n && e.jugadores.includes(de) && !(de in ctx.memoria.elecciones) && a.i >= 0 && a.i < 4) {
      ctx.memoria.elecciones[de] = { i: a.i, ms: Date.now() - ctx.memoria.inicio };
      const respondieron = [...e.respondieron, de];
      ctx.publicar({ ...e, respondieron });
      if (presentes(ctx, e).every(id => respondieron.includes(id))) revelar(ctx);
    } else if (a.tipo === 'tiempo' && e.fase === 'pregunta' && a.n === e.n) {
      if (ctx.memoria.fin && Date.now() < ctx.memoria.fin - 3000) return;
      revelar(ctx);
    } else if (a.tipo === 'siguiente' && host && e.fase === 'respuesta') {
      if (e.n >= e.total) ctx.publicar({ ...e, fase: 'final' });
      else pregunta(ctx, { ...e, n: e.n });
    } else if (a.tipo === 'otra' && host) empezar(ctx, ctx.memoria.op);
    else if (a.tipo === 'sala' && host) ctx.aLaSala();
  }

  // ---------- Pantallas ----------
  const ranking = e => [...e.jugadores].sort((a, b) => e.puntos[b] - e.puntos[a]);

  function vista(ctx) {
    const e = ctx.estado, N = id => App.esc(ctx.nombreDe(id)), host = ctx.esAnfitrion;
    if (e.fase === 'final') {
      const orden = ranking(e);
      return `<div class="copa">🏆</div><h2 class="centro tt-ganador">¡Ganó ${N(orden[0])}!</h2>
        <ol class="podio">${orden.map((id, k) => `<li class="${['amarillo', 'celeste', 'naranja'][k] || 'violeta'}"><span>${['🥇', '🥈', '🥉'][k] || k + 1 + '°'}</span><b>${N(id)}${id === ctx.yo ? ' (vos)' : ''}</b><strong>${e.puntos[id]}</strong></li>`).join('')}</ol>
        ${host ? '<div class="acciones"><button class="btn grande verde" id="otra">Otra partida</button><button class="btn violeta" id="sala">Volver a la sala</button></div>' : ''}`;
    }
    const banco = TRIVIA[e.q.banco];
    const cab = `<div class="tt-cab"><span>${e.n}/${e.total}</span><span class="tv-banco">${banco.emoji} ${banco.nombre}</span><span id="tt-reloj"></span></div>`;
    const preg = `<div class="tv-pregunta">${App.esc(e.q.texto)}</div>`;
    if (e.fase === 'pregunta') {
      const mia = miRespuesta && miRespuesta.vez === e.vez && miRespuesta.n === e.n ? miRespuesta.i : null;
      const ya = e.respondieron.includes(ctx.yo) || mia != null;
      return `${cab}${preg}
        <div class="tv-opciones">${e.q.opciones.map((o, i) => `
          <button class="btn ${COLORES[i]} tv-op ${mia === i ? 'elegida' : ''} ${ya && mia !== i ? 'apagada' : ''}" data-op="${i}" data-sin ${ya ? 'disabled' : ''}>
            <span class="tv-forma">${FORMAS[i]}</span><span>${App.esc(o)}</span></button>`).join('')}</div>
        <p class="nota centro">${ya ? `✓ Respondiste. Esperando a los demás (${e.respondieron.length}/${e.jugadores.length})` : `Respondieron ${e.respondieron.length}/${e.jugadores.length}`}</p>`;
    }
    // respuesta
    const r = e.res, mio = r.ganados[ctx.yo];
    const quienes = i => Object.entries(r.elecciones).filter(([, x]) => x === i).map(([id]) => N(id)).join(', ');
    const orden = ranking(e);
    return `${cab}${preg}
      <div class="tv-opciones">${e.q.opciones.map((o, i) => `
        <div class="tv-res ${i === r.correcta ? 'ok' : r.elecciones[ctx.yo] === i ? 'mal' : ''}">
          <span class="tv-forma">${i === r.correcta ? '✓' : FORMAS[i]}</span><span><b>${App.esc(o)}</b>${quienes(i) ? `<small>${quienes(i)}</small>` : ''}</span></div>`).join('')}</div>
      <div class="tv-mio ${mio ? 'bien' : 'mal'}">${mio ? `¡Bien! +${mio}` : ctx.yo in r.elecciones ? 'Esta no 😅' : 'No llegaste a responder ⏰'}</div>
      <ol class="tv-tabla">${orden.slice(0, 6).map((id, k) => `<li><span>${k + 1}°</span><b>${N(id)}</b><small>${r.ganados[id] ? '+' + r.ganados[id] : ''}</small><strong>${e.puntos[id]}</strong></li>`).join('')}</ol>
      ${host ? `<button class="btn grande verde" id="siguiente">${e.n >= e.total ? 'Ver resultados 🏆' : 'Siguiente pregunta'}</button>` : '<p class="red-aviso">El anfitrión pasa a la siguiente</p>'}`;
  }

  function enlazar(el, ctx) {
    const e = ctx.estado;
    const clave = `${e.fase}:${e.n}`;
    const nueva = clave !== visto;
    visto = clave;
    clearInterval(reloj);
    if (e.fase === 'pregunta') {
      if (nueva) { finLocal = Date.now() + (e.restante || e.seg * 1000); Sonido.revelar(); }
      const elR = el.querySelector('#tt-reloj');
      const tic = () => {
        if (!el.isConnected) { clearInterval(reloj); return; }
        const s = Math.max(0, Math.ceil((finLocal - Date.now()) / 1000));
        elR.textContent = `⏱ ${s}`;
        elR.classList.toggle('apurado', s <= 5);
        if (s <= 5 && s > 0) Sonido.tic();
        const vencido = ctx.esAnfitrion ? ctx.memoria.fin && Date.now() > ctx.memoria.fin : Date.now() > finLocal + 3000;
        if (vencido && Date.now() - avisoTiempo > 3000) { avisoTiempo = Date.now(); ctx.accion({ tipo: 'tiempo', n: e.n }); }
      };
      tic();
      reloj = setInterval(tic, 1000);
      el.querySelectorAll('[data-op]').forEach(b => {
        b.onclick = () => {
          const i = +b.dataset.op;
          // Se marca al toque en este celu; el anfitrión mide el tiempo.
          el.querySelectorAll('[data-op]').forEach(x => { x.disabled = true; x.classList.toggle('elegida', x === b); x.classList.toggle('apagada', x !== b); });
          Sonido.toque();
          App.vibrar(20);
          ctx.accion({ tipo: 'resp', n: e.n, i });
          miRespuesta = { vez: e.vez, n: e.n, i };
        };
      });
    } else if (nueva) {
      if (e.fase === 'respuesta') {
        const g = e.res.ganados[ctx.yo];
        if (g) { Sonido.acierto(); App.vibrar(50); } else Sonido.error();
      }
      if (e.fase === 'final') {
        if (ranking(e)[0] === ctx.yo) { Sonido.ganar(); App.confeti(150); } else Sonido.revelar();
      }
    }
    const on = (id, f) => { const b = el.querySelector(id); if (b) b.onclick = f; };
    on('#siguiente', () => ctx.accion({ tipo: 'siguiente' }));
    on('#otra', () => ctx.accion({ tipo: 'otra' }));
    on('#sala', () => ctx.accion({ tipo: 'sala' }));
  }

  return {
    id: 'trivia', nombre: 'Trivia', emoji: '❓', color: 'amarillo', minimo: 1,
    bajada: 'Argentina o Los Simpson: responde el más rápido',
    opciones: () => {
      const pref = App.leer('trivia-red:pref', { banco: 'argentina', total: 10, seg: 20 });
      return `<div class="chips" id="tv-banco">${[...Object.entries(TRIVIA).map(([k, b]) => [k, `${b.emoji} ${b.nombre}`]), ['mezcla', '🎲 Mezcla']].map(([k, t]) => `<button class="chip ${k === pref.banco ? 'on' : ''}" data-v="${k}">${t}</button>`).join('')}</div>
        <div class="opcion"><span>Preguntas</span><div class="segmentos" id="tv-total">${[10, 15, 20].map(n => `<button data-v="${n}" class="${n === pref.total ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="opcion"><span>Tiempo</span><div class="segmentos" id="tv-seg">${[10, 20, 30].map(n => `<button data-v="${n}" class="${n === pref.seg ? 'on' : ''}">${n} s</button>`).join('')}</div></div>
        <p class="nota">Acertar da 500 puntos, y hasta 500 más según lo rápido que respondas. Las preguntas no se repiten hasta que salgan todas.</p>`;
    },
    leerOpciones: el => {
      const op = { banco: el.querySelector('#tv-banco .on').dataset.v, total: +el.querySelector('#tv-total .on').dataset.v, seg: +el.querySelector('#tv-seg .on').dataset.v };
      App.guardar('trivia-red:pref', op);
      return op;
    },
    empezar, accion, vista, enlazar,
    presencia: ctx => {
      const e = ctx.estado;
      if (ctx.esAnfitrion && e && e.fase === 'pregunta' && presentes(ctx, e).every(id => e.respondieron.includes(id))) revelar(ctx);
    },
  };
})();
