// App state in localStorage, with undo and redo built on snapshots.

export function createStore({ key, empty, migrate = (s) => s, maxUndo = 40, storage = globalThis.localStorage }) {
  const listeners = new Set();
  const undoStack = [];
  const redoStack = [];
  let state = load();

  function normalise(data) {
    return migrate({ ...empty(), ...data });
  }

  function load() {
    const saved = storage.getItem(key);
    if (!saved) return normalise({});
    try {
      return normalise(JSON.parse(saved));
    } catch (err) {
      // Keep the unreadable copy so nothing is lost for good.
      console.error('Could not read saved data', err);
      storage.setItem(`${key}.unreadable`, saved);
      return normalise({});
    }
  }

  function save() {
    try {
      storage.setItem(key, JSON.stringify(state));
    } catch (err) {
      console.error('Could not save', err);
      globalThis.dispatchEvent?.(new CustomEvent('store:save-error'));
    }
  }

  const emit = (label) => listeners.forEach((fn) => fn(state, label));

  function step(from, to) {
    const entry = from.pop();
    if (!entry) return null;
    to.push({ label: entry.label, snapshot: JSON.stringify(state) });
    state = normalise(JSON.parse(entry.snapshot));
    save();
    emit(null);
    return entry.label;
  }

  function remember(label) {
    undoStack.push({ label, snapshot: JSON.stringify(state) });
    if (undoStack.length > maxUndo) undoStack.shift();
    redoStack.length = 0;
  }

  globalThis.addEventListener?.('storage', (e) => {
    if (e.key !== key || !e.newValue) return;
    state = normalise(JSON.parse(e.newValue));
    emit(null);
  });

  return {
    get: () => state,
    /** Change the state in place. Pass a label to make the change undoable. */
    update(fn, label = null) {
      if (label) remember(label);
      const result = fn(state);
      save();
      emit(label);
      return result;
    },
    replace(next, label = 'Restore backup') {
      remember(label);
      state = normalise(next);
      save();
      emit(label);
    },
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
