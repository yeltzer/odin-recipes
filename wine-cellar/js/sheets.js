// Sheets (dialogs) and the browser's Back button.
//
// createNav(): while any sheet is open, one extra history entry with the same address sits on
// top of the page's own. Back (or an iPhone edge swipe) lands on the page's entry, which closes
// the sheet and changes nothing else. However many sheets followed each other there is only ever
// one such entry, and it is stepped off as soon as the last sheet closes, so Back never appears
// to do nothing.
//
// sheetValues()/isDirty()/markClean(): whether a sheet holds something the person typed.

const homeHash = (hash) => (hash && hash !== '#' ? hash : '#dashboard');
const STEP_TIMEOUT_MS = 1000;

/**
 *   isOpen()    is any sheet open?
 *   closeTop()  close the sheet on top, asking first if it holds typing; false if the person kept it
 *   closeAll()  the same for every open sheet; false as soon as one is kept
 *   route({ back })  show the page for the address; back: reached by Back or Forward
 * Call sync() whenever a sheet opened or closed, arrived() on popstate and hashchange.
 */
export function createNav({ win, isOpen, closeTop, closeAll, route }) {
  const h = win.history;
  const hash = () => homeHash(win.location.hash);
  let at = 0; // number of the current entry, kept in history.state
  let onSheet = false; // the current entry is the extra one
  let shown = ''; // the address whose page is on screen
  let moving = null; // a history.go() of ours that hasn't arrived yet: { to, timer }
  let waiting = []; // navigate() calls made meanwhile

  function start() {
    h.scrollRestoration = 'manual'; // the app remembers positions itself
    const st = h.state;
    if (Number.isInteger(st?.i)) {
      at = st.i;
      onSheet = !!st.sheet; // reloaded with a sheet open: sync() steps off its entry
    } else {
      h.replaceState({ i: 0 }, '', hash());
    }
    show(false);
    sync();
  }
  function show(back) {
    shown = hash();
    route({ back });
  }
  function step(to) {
    // Should the browser have no such entry (a restored tab), carry on where we are.
    const timer = win.setTimeout(() => {
      if (onSheet && !isOpen()) { h.replaceState({ i: at }, ''); onSheet = false; }
      settle();
    }, STEP_TIMEOUT_MS);
    moving = { to, timer };
    h.go(to - at);
  }
  function settle() {
    win.clearTimeout(moving?.timer);
    moving = null;
    while (waiting.length && !moving) waiting.shift()();
    sync();
  }
  /** Bring the extra entry in line with the sheets: there while one is open, gone when none is. */
  function sync() {
    if (moving) return; // settle() calls again
    const open = isOpen();
    if (open && !onSheet) {
      at += 1;
      h.pushState({ i: at, sheet: true }, '');
      onSheet = true;
    } else if (!open && onSheet) {
      step(at - 1);
    }
  }
  function arrived() {
    const st = h.state;
    const isNew = !Number.isInteger(st?.i); // a link or a typed address
    const was = at;
    const wasSheet = onSheet;
    if (isNew) h.replaceState({ i: at + 1 }, '');
    at = isNew ? at + 1 : st.i;
    onSheet = !isNew && !!st.sheet;
    if (at === was && (moving || hash() === shown)) return; // popstate and hashchange for the same move
    if (moving) {
      const ours = at === moving.to;
      if (ours) {
        if (hash() !== shown && !onSheet) show(true);
        settle();
        return;
      }
      win.clearTimeout(moving.timer);
      moving = null;
    }
    if (isOpen() && !onSheet) {
      const closed = hash() === shown ? closeTop() : closeAll();
      if (!closed) {
        if (wasSheet) step(was); // stay: the address goes back to what it was
        else sync();
        return;
      }
    } else if (onSheet && !isOpen()) {
      step(at - 1); // Forward onto an entry whose sheet has closed
      return;
    }
    if (hash() !== shown) show(!isNew);
    settle();
  }
  /** Go to an address of the app; `then` runs once its page is on screen. Takes the place of a sheet's entry. */
  function navigate(to, then) {
    if (moving) { waiting.push(() => navigate(to, then)); return; }
    if (hash() !== to) {
      if (!onSheet) at += 1;
      h[onSheet ? 'replaceState' : 'pushState']({ i: at }, '', to);
      onSheet = false;
      show(false);
    }
    then?.();
  }
  return { start, sync, arrived, navigate };
}

// ---------- Unsaved typing ----------
const clean = new WeakMap(); // sheet → Map(field → value it opened with)
const valueOf = (el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value);
const fields = (dlg) => [...dlg.querySelectorAll('form input:not([type=file]), form select, form textarea')];

/** What is in the sheet's form now counts as nothing typed. Done when a sheet opens; call again after filling it in later. */
export function markClean(dlg) {
  clean.set(dlg, new Map(fields(dlg).map((el) => [el, valueOf(el)])));
}
/** True if the sheet holds changes that closing it would lose. A form may answer for itself with its own isDirty(). */
export function isDirty(dlg) {
  const was = clean.get(dlg);
  return fields(dlg).some((el) => (!el.form?.isDirty && was?.has(el) && was.get(el) !== valueOf(el)))
    || [...dlg.querySelectorAll('form')].some((f) => !!f.isDirty?.());
}

// ---------- Scroll positions ----------
/** Where each page was scrolled to, for this visit. */
export function createScrollMemory() {
  const at = new Map();
  return {
    save: (key, y) => { if (key) at.set(key, y); },
    get: (key) => at.get(key) || 0,
    forget: (key) => { if (key) at.delete(key); else at.clear(); },
  };
}
