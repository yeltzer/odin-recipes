// Legal pages (privacy.html): use the theme chosen in the app's Settings.
// Reads one setting; writes nothing and contacts no server.
import { db } from './db.js';

try {
  const theme = await db.getSetting('theme', '');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch { /* no database yet: follow the system theme */ }
