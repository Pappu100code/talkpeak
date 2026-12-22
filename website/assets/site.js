const REPO = 'Pappu100code/talkpeak';

(function () {
  const base = `https://github.com/${REPO}/releases/latest/download`;
  // must match artifactName in desktop/package.json and the release workflow
  const FILES = {
    mac: 'TalkPeak-mac-arm64.dmg',
    windows: 'TalkPeak-Setup-x64.exe',
    linux: 'TalkPeak-linux-x64.AppImage',
    android: 'TalkPeak-android.apk',
  };
  const releasesPage = `https://github.com/${REPO}/releases/latest`;
  const LABELS = { mac: 'Download for Mac', windows: 'Download for Windows', linux: 'Download for Linux', android: 'Download for Android', ios: 'Get it for iPhone' };

  function detect() {
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    const p = (navigator.userAgentData?.platform || navigator.platform || ua).toLowerCase();
    if (p.includes('mac')) return 'mac';
    if (p.includes('win')) return 'windows';
    if (p.includes('linux')) return 'linux';
    return null;
  }

  // iOS goes through TestFlight, linked from the release notes
  const urlFor = (platform) => (FILES[platform] ? `${base}/${FILES[platform]}` : releasesPage);
  const $ = (id) => document.getElementById(id);

  function setupTheme() {
    const btn = $('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('tp-theme', next); } catch {}
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', (e) => {
      let saved = null;
      try { saved = localStorage.getItem('tp-theme'); } catch {}
      if (!saved) document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
    });
  }

  function buildWaves() {
    document.querySelectorAll('.js-wave').forEach((wave) => {
      const n = Number(wave.dataset.bars) || 16;
      const max = Number(wave.dataset.max) || 22;
      for (let i = 0; i < n; i++) {
        const bar = document.createElement('i');
        const dist = Math.abs(i - (n - 1) / 2) / (n / 2);
        const h = Math.max(6, Math.round(max * (1 - dist * 0.7) * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7)))));
        bar.style.setProperty('--h', `${h}px`);
        bar.style.animationDelay = `${(i * 83) % 900}ms`;
        bar.style.animationDuration = `${900 + ((i * 137) % 500)}ms`;
        bar.style.opacity = String(1 - dist * 0.5);
        wave.appendChild(bar);
      }
    });
  }

  function setupTour() {
    const tabs = [...document.querySelectorAll('.tour-tabs [role="tab"]')];
    if (!tabs.length) return;
    const select = (tab) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute('aria-controls')).hidden = !on;
      });
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        select(next);
      });
    });
  }

  function setupDownloads() {
    document.querySelectorAll('[data-platform]').forEach((a) => { a.href = urlFor(a.dataset.platform); });
    const os = detect();
    const primary = $('primary-download');
    if (os && primary) {
      $('primary-label').textContent = LABELS[os];
      primary.href = urlFor(os);
      document.querySelector(`.tile[data-platform="${os}"]`)?.classList.add('yours');
    }
    const info = $('release-info');
    if (!info) return;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((rel) => {
        if (!rel || !rel.tag_name) return;
        const date = new Date(rel.published_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        info.textContent = `Latest version ${rel.tag_name}, released ${date}.`;
      })
      .catch(() => {});
  }

  document.addEventListener('DOMContentLoaded', () => {
    const year = $('year');
    if (year) year.textContent = String(new Date().getFullYear());
    const gh = $('github-link');
    if (gh) gh.href = `https://github.com/${REPO}`;

    const header = document.querySelector('.site-header');
    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    setupTheme();
    buildWaves();
    setupTour();
    setupDownloads();
  });
})();
