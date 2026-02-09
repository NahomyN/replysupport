// Preferences keys
const PREFS_KEYS = {
  DONT_ASK: 'rsDontAskPrefs',
};

// Preference helpers for "Don't ask again"
export async function getDontAskPrefs() {
  try {
    return await new Promise((resolve) => {
      chrome?.storage?.local?.get([PREFS_KEYS.DONT_ASK], (res) => {
        resolve(res?.[PREFS_KEYS.DONT_ASK] || {});
      });
    });
  } catch {
    return {};
  }
}

export async function isDontAskEnabled(actionType) {
  const prefs = await getDontAskPrefs();
  return !!prefs?.[actionType];
}

export async function setDontAskPref(actionType, value) {
  try {
    const current = await getDontAskPrefs();
    const next = { ...(current || {}), [actionType]: !!value };
    await new Promise((resolve) => {
      chrome?.storage?.local?.set({ [PREFS_KEYS.DONT_ASK]: next }, () => resolve(true));
    });
  } catch {
    // ignore
  }
}
