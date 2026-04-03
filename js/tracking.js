/**
 * Session tracking — demo persistence via localStorage.
 */
(function () {
  const STORAGE_KEY = "phonics_blending_demo_session";

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        s.phasesDone = s.phasesDone || {
          iDo: false,
          weDo: false,
          youDo: false,
        };
        return s;
      }
    } catch (_) {}
    return null;
  }

  function save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function createSession() {
    return {
      id: "sess_" + Date.now(),
      startedAt: Date.now(),
      responses: [],
      completed: false,
      phasesDone: { iDo: false, weDo: false, youDo: false },
    };
  }

  function recordResponse(entry) {
    const s = window.__session || createSession();
    s.responses.push({
      ...entry,
      ts: Date.now(),
    });
    window.__session = s;
    save(s);
    return s;
  }

  function markComplete() {
    const s = window.__session || createSession();
    s.completed = true;
    s.endedAt = Date.now();
    window.__session = s;
    save(s);
    return s;
  }

  function exportJson() {
    return JSON.stringify(window.__session || createSession(), null, 2);
  }

  function clearDemo() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
    window.__session = createSession();
  }

  window.PhonicsTracking = {
    load,
    save,
    createSession,
    recordResponse,
    markComplete,
    exportJson,
    clearDemo,
  };
})();
