(function () {
  const incognito = location.pathname.startsWith('/incognito');
  const root = document.documentElement;
  let theme = null;
  let lang = null;
  if (!incognito) {
    try {
      theme = localStorage.getItem('octosint-theme');
      lang = localStorage.getItem('octosint-lang');
    } catch (error) {}
  }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (lang !== 'en-US' && lang !== 'ar-SA') {
    lang = (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar-SA' : 'en-US';
  }
  root.setAttribute('data-theme', theme);
  root.setAttribute('lang', lang);
  root.setAttribute('dir', lang === 'ar-SA' ? 'rtl' : 'ltr');
})();
