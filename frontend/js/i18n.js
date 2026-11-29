// Site copy — English only. No language switcher.
const BlikI18n = (() => {
  const STRINGS = {
    nav_home: 'Home', nav_projects: 'Projects', nav_contact: 'Contact',
    filter_all: 'All', ai_guide_title: 'AI Tour Guide', ai_guide_start: 'Start tour',
    ai_boundary: "I can chat about that briefly — I'm mainly your guide to Joseph's work here. Want to continue the tour?",
  };

  let strings = Object.assign({}, STRINGS);

  function t(key) {
    return strings[key] || STRINGS[key] || key;
  }

  function applyDom() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.getAttribute('data-i18n');
      if (k) el.textContent = t(k);
    });
  }

  async function init() {
    // Clear any previously saved language choice.
    try { localStorage.removeItem('blik-locale'); } catch (e) {}
    document.documentElement.setAttribute('lang', 'en');
    try {
      if (typeof BlikDB !== 'undefined' && BlikDB.isConfigured()) {
        const remote = await BlikDB.fetchI18n('en');
        if (remote && Object.keys(remote).length) strings = Object.assign(strings, remote);
      }
    } catch (e) {}
    applyDom();
  }

  return { init, t, locale: 'en' };
})();
