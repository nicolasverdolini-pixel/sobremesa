// El Lobo en red: cada uno recibe su rol secreto en el celu.
// De noche todos tocan algo al mismo tiempo (así nadie se delata); de día se discute y se vota.

JUEGOS_RED.lobo = (() => {
  const ROLES = {
    lobo: { nombre: 'Lobo', emoji: '🐺', equipo: 'lobos', texto: 'Cada noche, con los otros lobos, elegís a quién comerse. De día, disimulá.' },
    vidente: { nombre: 'Vidente', emoji: '🔮', equipo: 'pueblo', texto: 'Cada noche elegís a alguien y descubrís si es lobo o no. Usalo con cuidado: si se dan cuenta, sos el próximo plato.' },
    medico: { nombre: 'Médico', emoji: '💉', equipo: 'pueblo', texto: 'Cada noche elegís a alguien para proteger (podés ser vos). No podés salvar a la misma persona dos noches seguidas.' },
    aldeano: { nombre: 'Aldeano', emoji: '🧑‍🌾', equipo: 'pueblo', texto: 'No tenés poderes: tu arma es la charla. Descubrí a los lobos y votalos de día.' },
  };
  let visto = '', cartaVista = false;

  const lobosPara = n => (n >= 12 ? 3 : n >= 8 ? 2 : 1);
  const vivosDe = (ctx, e) => e.vivos.filter(id => ctx.jugadores.some(j => j.id === id));

  // ---------- Anfitrión ----------
  function empezar(ctx, op) {
    const ids = App.mezclar(ctx.jugadores.map(j => j.id));
    const roles = {};
    const nl = op.lobos || lobosPara(ids.length);
    ids.forEach((id, k) => {
      roles[id] = k < nl ? 'lobo' : k === nl && op.vidente ? 'vidente' : k === nl + (op.vidente ? 1 : 0) && op.medico ? 'medico' : 'aldeano';
    });
    const lobos = ids.filter(id => roles[id] === 'lobo');
    Object.assign(ctx.memoria, { op, roles, noche: {}, ultimoSalvado: null, votos: {} });
    ids.forEach(id => ctx.secreto(id, { rol: roles[id], lobos: roles[id] === 'lobo' ? lobos : null, visto: {} }));
    const nombres = Object.fromEntries(ctx.jugadores.map(j => [j.id, j.nombre]));
    const cuenta = { lobo: nl, vidente: op.vidente ? 1 : 0, medico: op.medico ? 1 : 0 };
    cuenta.aldeano = ids.length - cuenta.lobo - cuenta.vidente - cuenta.medico;
    ctx.publicar({ juego: 'lobo', fase: 'roles', ronda: 0, vivos: ids, nombres, cuenta, listos: [], revelados: {}, muerto: null, linchado: null, votos: null, ganador: null });
  }

  function ganador(ctx, vivos) {
    const r = ctx.memoria.roles;
    const lobos = vivos.filter(id => r[id] === 'lobo').length;
    if (!lobos) return 'pueblo';
    if (lobos >= vivos.length - lobos) return 'lobos';
    return null;
  }

  function terminar(ctx, e, g) {
    ctx.publicar({ ...e, fase: 'fin', ganador: g, revelados: { ...ctx.memoria.roles } });
  }

  function noche(ctx, e) {
    ctx.memoria.noche = {};
    ctx.publicar({ ...e, fase: 'noche', ronda: e.ronda + 1, listos: [], votos: null });
  }

  // Avisa a los lobos qué eligió cada uno.
  function avisarLobos(ctx) {
    const r = ctx.memoria.roles;
    const lobos = Object.keys(r).filter(id => r[id] === 'lobo');
    const elecciones = Object.fromEntries(lobos.filter(id => ctx.memoria.noche[id]).map(id => [id, ctx.memoria.noche[id]]));
    lobos.forEach(id => ctx.secreto(id, { ...(ctx.memoria.privados?.[id] || {}), rol: 'lobo', lobos, elecciones }));
  }

  // La noche termina cuando todos eligieron y los lobos vivos coinciden en la víctima.
  function revisarNoche(ctx) {
    const e = ctx.estado, r = ctx.memoria.roles, n = ctx.memoria.noche;
    if (!vivosDe(ctx, e).every(id => e.listos.includes(id))) return;
    const elegidas = new Set(e.vivos.filter(id => r[id] === 'lobo' && n[id]).map(id => n[id]));
    if (elegidas.size > 1) return;
    resolverNoche(ctx);
  }

  // A los que mueren se les cuentan todos los roles (los fantasmas miran).
  function avisarMuerto(ctx, id) {
    if (!id) return;
    ctx.secreto(id, { ...(ctx.memoria.privados?.[id] || {}), todos: { ...ctx.memoria.roles } });
  }

  function resolverNoche(ctx) {
    const e = ctx.estado, r = ctx.memoria.roles, n = ctx.memoria.noche;
    const votosLobos = {};
    e.vivos.filter(id => r[id] === 'lobo' && n[id]).forEach(id => { votosLobos[n[id]] = (votosLobos[n[id]] || 0) + 1; });
    const max = Math.max(0, ...Object.values(votosLobos));
    const top = Object.keys(votosLobos).filter(id => votosLobos[id] === max);
    const victima = top.length ? top[Math.floor(Math.random() * top.length)] : null;
    const medico = e.vivos.find(id => r[id] === 'medico');
    const salvado = medico ? n[medico] : null;
    ctx.memoria.ultimoSalvado = salvado;
    if (medico) ctx.secreto(medico, { ...(ctx.memoria.privados?.[medico] || {}), anterior: salvado });
    const muere = victima && victima !== salvado ? victima : null;
    const vivos = muere ? e.vivos.filter(id => id !== muere) : e.vivos;
    const revelados = muere ? { ...e.revelados, [muere]: r[muere] } : e.revelados;
    avisarMuerto(ctx, muere);
    const sig = { ...e, fase: 'dia', vivos, revelados, muerto: muere, salvo: !!(victima && victima === salvado), listos: [] };
    const g = ganador(ctx, vivos);
    if (g) return terminar(ctx, sig, g);
    ctx.publicar(sig);
  }

  function resolverVotos(ctx) {
    const e = ctx.estado, r = ctx.memoria.roles, v = ctx.memoria.votos;
    const cuenta = {};
    Object.values(v).forEach(id => { if (id !== 'nadie') cuenta[id] = (cuenta[id] || 0) + 1; });
    const nadie = Object.values(v).filter(x => x === 'nadie').length;
    const max = Math.max(0, ...Object.values(cuenta));
    const top = Object.keys(cuenta).filter(id => cuenta[id] === max);
    // Empate o más votos a "nadie": no se va nadie.
    const sale = top.length === 1 && max > nadie ? top[0] : null;
    const vivos = sale ? e.vivos.filter(id => id !== sale) : e.vivos;
    const revelados = sale ? { ...e.revelados, [sale]: r[sale] } : e.revelados;
    avisarMuerto(ctx, sale);
    const sig = { ...e, fase: 'veredicto', vivos, revelados, linchado: sale, votos: { ...v } };
    const g = ganador(ctx, vivos);
    if (g) return terminar(ctx, sig, g);
    ctx.publicar(sig);
  }

  function accion(ctx, de, a) {
    const e = ctx.estado;
    if (!e || e.juego !== 'lobo') return;
    const host = de === ctx.yo;
    const r = ctx.memoria.roles || {};
    const vivo = e.vivos.includes(de);
    if (a.tipo === 'listo' && e.fase === 'roles' && !e.listos.includes(de)) {
      const listos = [...e.listos, de];
      if (vivosDe(ctx, e).every(id => listos.includes(id))) noche(ctx, { ...e, listos });
      else ctx.publicar({ ...e, listos });
    } else if (a.tipo === 'noche' && e.fase === 'noche' && vivo && e.vivos.includes(a.a)) {
      const rol = r[de];
      if (rol === 'lobo' && r[a.a] === 'lobo') return;
      if (rol === 'vidente' && a.a === de) return;
      if (rol === 'medico' && a.a === ctx.memoria.ultimoSalvado) return;
      ctx.memoria.noche[de] = a.a;
      if (rol === 'lobo') avisarLobos(ctx);
      if (rol === 'vidente') {
        const pr = ctx.memoria.privados?.[de] || { rol: 'vidente', visto: {} };
        ctx.secreto(de, { ...pr, visto: { ...pr.visto, [a.a]: r[a.a] === 'lobo' } });
      }
      const listos = e.listos.includes(de) ? e.listos : [...e.listos, de];
      ctx.publicar({ ...e, listos });
      revisarNoche(ctx);
    } else if (a.tipo === 'votar' && host && e.fase === 'dia') {
      ctx.memoria.votos = {};
      ctx.publicar({ ...e, fase: 'votacion', votaron: [] });
    } else if (a.tipo === 'voto' && e.fase === 'votacion' && vivo && (a.a === 'nadie' || (e.vivos.includes(a.a) && a.a !== de))) {
      ctx.memoria.votos[de] = a.a;
      const votaron = Object.keys(ctx.memoria.votos);
      if (vivosDe(ctx, e).every(id => votaron.includes(id))) { ctx.publicar({ ...e, votaron }); resolverVotos(ctx); }
      else ctx.publicar({ ...e, votaron });
    } else if (a.tipo === 'cerrar' && host) {
      if (e.fase === 'noche') resolverNoche(ctx);
      else if (e.fase === 'votacion') resolverVotos(ctx);
    } else if (a.tipo === 'anochecer' && host && e.fase === 'veredicto') noche(ctx, e);
    else if (a.tipo === 'otra' && host) empezar(ctx, ctx.memoria.op);
    else if (a.tipo === 'sala' && host) ctx.aLaSala();
  }

  // ---------- Pantallas ----------
  const rolHTML = (rol, extra = '') => `<span class="lb-rol">${ROLES[rol].emoji} ${ROLES[rol].nombre}${extra}</span>`;

  function vista(ctx) {
    const e = ctx.estado, pr = ctx.privado || {}, N = id => App.esc(ctx.nombreDe(id));
    const host = ctx.esAnfitrion, vivo = e.vivos.includes(ctx.yo), rol = pr.rol;
    const vivosOtros = e.vivos.filter(id => id !== ctx.yo);
    const fantasma = !vivo && e.fase !== 'fin';
    const pie = `<p class="nota centro">Quedan ${e.vivos.length}: ${e.vivos.map(N).join(', ')}</p>`;
    const mios = rol ? `<button class="lb-mirol" id="mirol">${cartaVista ? `${ROLES[rol].emoji} Sos ${ROLES[rol].nombre}` : '👁️ Ver mi rol'}</button>` : '';
    const elegir = (lista, accionId, marcado, deshab = []) => `<div class="votos lb-votos">${lista.map(id => `
      <button class="btn voto ${marcado === id ? 'elegido' : ''}" data-${accionId}="${id}" ${deshab.includes(id) ? 'disabled' : ''}>
        <span class="avatar">${N(id).slice(0, 1).toUpperCase()}</span>${N(id)}</button>`).join('')}</div>`;

    if (e.fase === 'roles') {
      if (!rol) return '<div class="red-espera"><div class="puntitos"><i></i><i></i><i></i></div><p>Repartiendo roles…</p></div>';
      const r = ROLES[rol];
      return `<p class="bajada">Mirá tu rol sin que nadie vea</p>
        <div class="carta ${cartaVista ? 'volteada' : ''}" id="carta"><div class="carta-in">
          <div class="cara dorso lb-dorso"><span class="emo">🌕</span><b>Tocá para ver tu rol</b><small>Tapalo después</small></div>
          <div class="cara frente lb-frente ${rol}"><span class="emo">${r.emoji}</span><b>${r.nombre}</b><small>${r.texto}</small>
            ${pr.lobos && pr.lobos.length > 1 ? `<small class="lb-compas">Tus compañeros: ${pr.lobos.filter(id => id !== ctx.yo).map(N).join(', ')}</small>` : ''}</div>
        </div></div>
        <p class="nota centro">En esta partida: ${Object.entries(e.cuenta).filter(([, c]) => c).map(([k, c]) => `${ROLES[k].emoji} ${c} ${ROLES[k].nombre.toLowerCase()}${c > 1 ? 's' : ''}`).join(' · ')}</p>
        ${e.listos.includes(ctx.yo) ? `<p class="red-aviso">✓ Listo. Esperando a los demás (${e.listos.length}/${e.vivos.length})</p>` : '<button class="btn grande violeta" id="listo">Listo, ya lo vi</button>'}`;
    }

    if (e.fase === 'noche') {
      const ya = e.listos.includes(ctx.yo);
      let cuerpo;
      if (fantasma) cuerpo = fantasmaHTML(ctx, e);
      else if (rol === 'lobo') {
        const presas = vivosOtros.filter(id => !(pr.lobos || []).includes(id));
        const el = pr.elecciones || {};
        cuerpo = `<h2 class="centro">🐺 ¿A quién se comen?</h2>
          ${(pr.lobos || []).filter(id => e.vivos.includes(id)).length > 1 ? `<p class="bajada">Tienen que coincidir: ${Object.entries(el).filter(([l]) => e.vivos.includes(l)).map(([l, v]) => `${N(l)} → <b>${N(v)}</b>`).join(' · ') || 'todavía nadie eligió'}</p>` : '<p class="bajada">Elegí a tu víctima</p>'}
          ${elegir(presas, 'noche', el[ctx.yo])}`;
      } else if (rol === 'vidente') {
        const vi = pr.visto || {};
        cuerpo = `<h2 class="centro">🔮 ¿A quién querés ver?</h2>
          ${Object.keys(vi).length ? `<div class="lb-visto">${Object.entries(vi).map(([id, lobo]) => `<span class="${lobo ? 'es' : 'no'}">${N(id)}: ${lobo ? '🐺 ES LOBO' : '✓ no es lobo'}</span>`).join('')}</div>` : ''}
          ${ya ? '<p class="red-aviso">Ya elegiste esta noche</p>' : elegir(vivosOtros.filter(id => !(id in vi)), 'noche', null)}`;
      } else if (rol === 'medico') {
        cuerpo = `<h2 class="centro">💉 ¿A quién protegés?</h2><p class="bajada">Podés elegirte a vos. No a la misma persona dos noches seguidas.</p>
          ${ya ? '<p class="red-aviso">✓ Elegiste</p>' : elegir(e.vivos, 'noche', null, [pr.anterior])}`;
      } else {
        cuerpo = `<h2 class="centro">🌙 ¿De quién sospechás?</h2><p class="bajada">Tocá a alguien (así nadie sabe quién tiene poderes)</p>
          ${ya ? '<p class="red-aviso">✓ Anotado. Ahora esperá que amanezca…</p>' : elegir(vivosOtros, 'noche', null)}`;
      }
      return `<div class="lb-cielo noche"><span>🌕</span><b>Noche ${e.ronda}</b></div>${cuerpo}
        <p class="nota centro">Listos: ${e.listos.length}/${e.vivos.length}</p>
        ${host ? '<button class="btn chico gris" id="cerrar">Que amanezca ya</button>' : ''}${mios}`;
    }

    if (e.fase === 'dia' || e.fase === 'votacion') {
      const anuncio = e.muerto ? `<div class="lb-anuncio muerte"><span class="emo">💀</span><b>Esta noche se comieron a ${N(e.muerto)}</b>${rolHTML(e.revelados[e.muerto], '')}</div>`
        : `<div class="lb-anuncio"><span class="emo">${e.salvo ? '💉' : '🌤️'}</span><b>${e.salvo ? '¡El médico salvó a alguien! Nadie murió' : 'Esta noche no murió nadie'}</b></div>`;
      if (e.fase === 'dia') {
        return `<div class="lb-cielo dia"><span>☀️</span><b>Día ${e.ronda}</b></div>${anuncio}
          ${fantasma ? fantasmaHTML(ctx, e) : '<p class="bajada">Discutan: ¿quién es lobo? Cuando estén listos, se vota.</p>'}
          ${host ? '<button class="btn grande rosa" id="votar">¡A votar!</button>' : '<p class="red-aviso">El anfitrión abre la votación</p>'}${pie}${mios}`;
      }
      const ya = (e.votaron || []).includes(ctx.yo);
      return `<div class="lb-cielo dia"><span>⚖️</span><b>Votación</b></div>
        ${fantasma ? fantasmaHTML(ctx, e) : ya ? '<p class="red-aviso">✓ Votaste. Esperando a los demás…</p>'
          : `<p class="bajada">¿A quién echan del pueblo?</p>${elegir(vivosOtros, 'voto', null)}<button class="btn chico gris" data-voto="nadie">Mejor no echar a nadie</button>`}
        <p class="nota centro">Votaron: ${(e.votaron || []).length}/${e.vivos.length}</p>
        ${host ? '<button class="btn chico gris" id="cerrar">Cerrar votación ya</button>' : ''}${mios}`;
    }

    if (e.fase === 'veredicto') {
      return `<div class="lb-cielo dia"><span>⚖️</span><b>El pueblo decidió</b></div>
        ${e.linchado ? `<div class="lb-anuncio muerte"><span class="emo">🪓</span><b>Echaron a ${N(e.linchado)}</b>${rolHTML(e.revelados[e.linchado])}</div>`
          : '<div class="lb-anuncio"><span class="emo">🤷</span><b>No echaron a nadie</b></div>'}
        <ul class="red-votos">${Object.entries(e.votos || {}).map(([a, b]) => `<li>${N(a)} → <b>${b === 'nadie' ? 'nadie' : N(b)}</b></li>`).join('')}</ul>
        ${host ? '<button class="btn grande violeta" id="anochecer">🌙 Cae la noche</button>' : '<p class="red-aviso">Se viene la noche…</p>'}${pie}${mios}`;
    }

    // fin
    const ganaron = e.ganador === 'lobos';
    const yoGane = rol && ROLES[rol].equipo === e.ganador;
    return `<div class="lb-final ${ganaron ? 'lobos' : 'pueblo'}"><span class="emo">${ganaron ? '🐺' : '🏡'}</span>
        <h2>${ganaron ? '¡Ganaron los lobos!' : '¡Ganó el pueblo!'}</h2><p>${yoGane ? '¡Ganaste! 🏆' : 'Esta vez perdiste'}</p></div>
      <h2 class="titulito">Los roles eran</h2>
      <ul class="red-votos">${Object.entries(e.revelados).map(([id, r]) => `<li class="${e.vivos.includes(id) ? '' : 'lb-muerto'}">${N(id)}: ${rolHTML(r)}${e.vivos.includes(id) ? '' : ' 💀'}</li>`).join('')}</ul>
      ${host ? '<div class="acciones"><button class="btn grande verde" id="otra">Otra partida (roles nuevos)</button><button class="btn violeta" id="sala">Volver a la sala</button></div>' : ''}`;
  }

  // Los muertos son fantasmas: ven los roles que ya se saben y lo que eligieron los lobos.
  function fantasmaHTML(ctx, e) {
    const todos = (ctx.privado || {}).todos || {};
    return `<div class="lb-fantasma"><span class="emo">👻</span><b>Sos un fantasma</b><small>No podés hablar ni votar, pero sabés todo:</small>
      <span class="lb-todos">${Object.entries(todos).map(([id, r]) => `${ROLES[r].emoji} ${App.esc(ctx.nombreDe(id))}${e.vivos.includes(id) ? '' : ' 💀'}`).join(' · ')}</span></div>`;
  }

  function enlazar(el, ctx) {
    const e = ctx.estado;
    const clave = `${e.fase}:${e.ronda}`;
    if (clave !== visto) {
      if (e.fase === 'roles') { cartaVista = false; Sonido.carta(); }
      if (e.fase === 'noche') { cartaVista = false; Sonido.aullido(); App.vibrar(80); }
      if (e.fase === 'dia') { e.muerto ? Sonido.error() : Sonido.revelar(); App.vibrar(e.muerto === ctx.yo ? [300, 100, 300] : 60); }
      if (e.fase === 'votacion') Sonido.revelar();
      if (e.fase === 'veredicto') Sonido.redoble();
      if (e.fase === 'fin') {
        const rol = ctx.privado && ctx.privado.rol;
        if (rol && ROLES[rol].equipo === e.ganador) { Sonido.ganar(); App.confeti(150); } else Sonido.error();
      }
      visto = clave;
    }
    const c = el.querySelector('#carta');
    if (c) c.onclick = () => { cartaVista = !cartaVista; c.classList.toggle('volteada', cartaVista); Sonido.carta(); };
    const on = (id, f) => { const b = el.querySelector(id); if (b) b.onclick = f; };
    on('#listo', () => { cartaVista = false; ctx.accion({ tipo: 'listo' }); });
    on('#mirol', () => { cartaVista = !cartaVista; ctx.redibujar(); });
    on('#votar', () => ctx.accion({ tipo: 'votar' }));
    on('#anochecer', () => ctx.accion({ tipo: 'anochecer' }));
    on('#cerrar', async () => { if (await App.preguntar('¿Cerrar ahora con lo que eligieron hasta acá?', 'Cerrar', 'Esperar')) ctx.accion({ tipo: 'cerrar' }); });
    on('#otra', () => ctx.accion({ tipo: 'otra' }));
    on('#sala', () => ctx.accion({ tipo: 'sala' }));
    el.querySelectorAll('[data-noche]').forEach(b => { b.onclick = () => { Sonido.toque(); ctx.accion({ tipo: 'noche', a: b.dataset.noche }); }; });
    el.querySelectorAll('[data-voto]').forEach(b => {
      b.onclick = async () => {
        const v = b.dataset.voto;
        if (await App.preguntar(v === 'nadie' ? '¿Votás no echar a nadie?' : `¿Votás echar a ${ctx.nombreDe(v)}?`, 'Votar', 'No')) ctx.accion({ tipo: 'voto', a: v });
      };
    });
  }

  return {
    id: 'lobo', nombre: 'El Lobo', emoji: '🐺', color: 'violeta', minimo: 5,
    bajada: 'Roles secretos: lobos, vidente, médico y pueblo',
    opciones: ctx => {
      const pref = App.leer('lobo-red:pref', { vidente: true, medico: true, lobos: 0 });
      const n = ctx.jugadores.length;
      return `<div class="opcion"><span>Lobos</span><div class="segmentos" id="lb-n">
          <button data-v="0" class="${!pref.lobos ? 'on' : ''}">Auto (${lobosPara(n)})</button>${[1, 2, 3].map(k => `<button data-v="${k}" class="${pref.lobos === k ? 'on' : ''}">${k}</button>`).join('')}</div></div>
        <label class="interruptor"><input type="checkbox" id="lb-vid" ${pref.vidente ? 'checked' : ''}><span class="perilla"></span><span>🔮 Con vidente</span></label>
        <label class="interruptor"><input type="checkbox" id="lb-med" ${pref.medico ? 'checked' : ''}><span class="perilla"></span><span>💉 Con médico</span></label>
        <p class="nota">Se juega en persona o por videollamada: la charla es en voz alta y las decisiones, en el celu.</p>`;
    },
    leerOpciones: el => {
      const op = { lobos: +el.querySelector('#lb-n .on').dataset.v, vidente: el.querySelector('#lb-vid').checked, medico: el.querySelector('#lb-med').checked };
      App.guardar('lobo-red:pref', op);
      return op;
    },
    empezar, accion, vista, enlazar,
    // Si alguien se desconecta, no se queda todo esperándolo.
    presencia: ctx => {
      const e = ctx.estado;
      if (!ctx.esAnfitrion || !e || !ctx.memoria.roles) return;
      if (e.fase === 'noche') revisarNoche(ctx);
      if (e.fase === 'votacion' && vivosDe(ctx, e).every(id => (e.votaron || []).includes(id))) resolverVotos(ctx);
    },
  };
})();
