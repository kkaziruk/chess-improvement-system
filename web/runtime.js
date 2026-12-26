// The three services the board needs from outside: saving, speech and a language model.
// Opened as a Claude artifact, all three come from window.claude. On any other page, saving uses
// localStorage, speech uses the browser's own recogniser, and coaching falls back to coach.js.
const runtime = (() => {
  const use = (name) =>
    window.claude?.use ? window.claude.use(name).catch(() => null) : Promise.resolve(null);

  const KEY = 'pb-saved';
  const localCollection = () => {
    const read = () => JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      doc: (id) => ({
        async set(body) {
          localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: body }));
        },
      }),
      onSnapshot(next, fail) {
        try {
          const docs = Object.values(read()).map((v) => ({ data: () => v }));
          next({ metadata: { fromCache: false }, docs });
        } catch (e) {
          fail(e);
        }
      },
    };
  };

  async function saves() {
    if (!window.claude?.use) return { col: localCollection(), where: 'in this browser' };
    const [db, user] = await Promise.all([use('db'), use('user')]);
    const id = await user?.id?.();
    return db && id ? { col: db.collection('data/users/' + id), where: 'to your account' } : null;
  }

  function browserDictation() {
    const Recogniser = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recogniser) return null;
    const on = {};
    let current = null;
    return {
      onPartial: (f) => (on.partial = f),
      onFinal: (f) => (on.final = f),
      onState: (f) => (on.state = f),
      start: () =>
        new Promise((resolve, reject) => {
          const r = new Recogniser();
          r.lang = 'en-US';
          r.continuous = true;
          r.interimResults = true;
          r.onstart = () => resolve();
          r.onerror = (e) =>
            reject(
              Object.assign(new Error(e.error), {
                code: e.error === 'not-allowed' ? 'not_granted' : e.error,
              }),
            );
          r.onresult = (e) => {
            let partial = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const text = e.results[i][0].transcript;
              if (e.results[i].isFinal) on.final?.({ text });
              else partial += text;
            }
            on.partial?.({ text: partial });
          };
          r.onend = () => {
            current = null;
            on.state?.({ state: 'idle' });
          };
          current = r;
          r.start();
        }),
      // resolves once the last words have arrived
      stop: () =>
        new Promise((resolve) => {
          if (!current) return resolve();
          current.addEventListener('end', () => resolve(), { once: true });
          current.stop();
        }),
    };
  }

  return {
    model: () => use('sample'),
    dictation: async () => (await use('dictation')) || browserDictation(),
    saves,
  };
})();
