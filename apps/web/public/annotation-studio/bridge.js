/* DAM adapter for the user-supplied Teach with 3D Studio. No API credentials enter this frame. */
(() => {
  const stores = { lessons: new Map(), models: new Map() };
  const preferences = new Map();
  // Opaque-origin sandbox: replace browser storage with a session-only store.
  for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(window, key, {value: {
    getItem: key => preferences.get(key) ?? null,
    setItem: (key, value) => preferences.set(key, String(value)),
    removeItem: key => preferences.delete(key), clear: () => preferences.clear(),
  }});
  let booting = true, mounted = false, mode = 'edit', currentId = null, bootId = null;
  const send = (type, payload = {}) => parent.postMessage({channel: 'dam-annotation-studio', type, ...payload}, '*');
  const publish = async rec => {
    if (booting || mode !== 'edit') return;
    const model = stores.models.get(rec.id);
    if(!model)return;
    send('change', {document: structuredClone(rec), model, newModel: rec.id !== bootId});
  };
  window.__damStudio = {
    storage: async (table, access, callback) => {
      const map = stores[table];
      const request = result => ({result});
      return callback({
        get: key => request(map.get(key)),
        getAll: () => request([...map.values()]),
        put: (value, key) => {
          const id = key ?? value.id;
          map.set(id, structuredClone(value));
          if (table === 'lessons') { currentId = id; void publish(value); }
          return request(id);
        },
        delete: key => {map.delete(key); return request(undefined);},
      }).result;
    },
    zipFilter: () => {
      let total = 0, entries = 0;
      return file => {
        total += file.originalSize; entries++;
        if (total > 100 * 1024 * 1024 || file.originalSize > 50 * 1024 * 1024 || entries > 1024 ||
            file.name.startsWith('/') || file.name.split(/[\\/]/).includes('..')) throw Error('Model ZIP exceeds safe import limits.');
        return true;
      };
    },
  };
  window.addEventListener('message', async event => {
    if (event.source !== parent || event.data?.channel !== 'dam-annotation-studio') return;
    const {type} = event.data;
    if(type==='ping'){if(window.__studio)send('ready');return;}
    if (type === 'flush') {
      // The editor saves one second after a change. Cmd+S uses its existing immediate save path.
      document.dispatchEvent(new KeyboardEvent('keydown', {key:'s', ctrlKey:true, bubbles:true}));
      return;
    }
    if (type !== 'init' || mounted || !window.__studio) return;
    mounted = true; mode = event.data.mode ?? 'edit';
    try {
      if(event.data.model && event.data.modelFormat && event.data.modelFormat!=='glb'){
        const converted=await window.__studio.convertModel([new File([event.data.model],`model.${event.data.modelFormat}`)]);
        event.data.model=converted.glb;
      }
      let rec = event.data.document;
      if (rec && event.data.model) {
        await window.__studio.db.putModel(rec.id, event.data.model);
        await window.__studio.db.putLesson(rec);
        currentId = rec.id;
        location.hash = `#/${mode === 'edit' ? 'edit' : 'play'}/${rec.id}`;
      } else if (event.data.model) {
        const id = await window.__studio.io.createLesson(event.data.title || '3D lesson', {
          glb:event.data.model, originalName:'model.glb', attribution:event.data.attribution ?? null,
        });
        currentId = id; location.hash = `#/edit/${id}`;
      } else location.hash = '#/';
      bootId = currentId;
      document.body.dataset.mode = mode;
      window.__damMount();
      booting = false;
      const studio=window.__studio;
      const changed=()=>{
        const rec=studio.snapshot();
        if(rec && rec.id===currentId)void publish(rec);
      };
      studio.store.subscribe((state,previous)=>{
        if(state.scene!==previous.scene || state.annotations!==previous.annotations || state.translations!==previous.translations)queueMicrotask(changed);
      });
      studio.subscribeQuiz(()=>queueMicrotask(changed));
      send('opened');
    } catch (error) { send('error', {message:error.message}); }
  });
  window.addEventListener('dam-studio-ready', () => send('ready'));
  // Keep learner playback inside the lesson; author return goes back to DAM.
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.textContent.trim() === 'My lessons' || button.classList.contains('ts-play__back') && mode !== 'edit') {
      event.preventDefault(); event.stopImmediatePropagation(); send('close');
    }
  }, true);
  window.addEventListener('hashchange', () => {
    if (mode !== 'edit' && !location.hash.startsWith('#/play/')) {
      location.hash = `#/play/${currentId}`;
    }
  });
  window.addEventListener('error', event => send('error', {message:event.message}));
})();
