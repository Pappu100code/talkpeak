const REPO = 'Pappu100code/talkpeak';

(function () {
  const base = `https://github.com/${REPO}/releases/latest/download`;
  // must match artifactName in desktop/package.json
  // Mac goes to the release page: a browser can't tell Apple Silicon from Intel, and each needs its own file
  const FILES = {
    windows: 'TalkPeak-Setup-x64.exe',
    linux: 'TalkPeak-linux-x86_64.AppImage',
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

  // the small style previews; timings are spread out so the bars don't move in step
  function buildMinis() {
    document.querySelectorAll('.js-mini').forEach((box) => {
      const kind = box.dataset.kind;
      const n = Number(box.dataset.n) || 8;
      for (let i = 0; i < n; i++) {
        const el = document.createElement('i');
        const set = (name, value) => el.style.setProperty(name, value);
        if (kind === 'dots') {
          const dist = Math.abs(i - (n - 1) / 2);
          set('--d', `${-Math.round(dist * 120)}ms`);
          el.style.opacity = String(1 - (dist / n) * 0.9);
        } else if (kind === 'spectrum') {
          set('--h', ((1 - (i / (n - 1)) * 0.55) * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.3)))).toFixed(2));
          set('--t', `${700 + ((i * 131) % 500)}ms`);
          set('--d', `${-((i * 97) % 700)}ms`);
        } else if (kind === 'bloom') {
          // mirrored, so both sides of the flower move together
          const j = Math.min(i, n - i);
          set('--a', `${i * (360 / n)}deg`);
          set('--h', (1 - (j / (n / 2)) * 0.5).toFixed(2));
          set('--t', `${800 + j * 90}ms`);
          set('--d', `${-j * 130}ms`);
        } else if (kind === 'blocks') {
          set('--t', `${900 + ((i * 173) % 600)}ms`);
          set('--d', `${-((i * 211) % 900)}ms`);
        }
        box.appendChild(el);
      }
    });
  }

  function tint(hex, amount) {
    const parts = [1, 3, 5].map((at) => {
      const v = parseInt(hex.slice(at, at + 2), 16);
      return Math.round(v + (255 - v) * amount).toString(16).padStart(2, '0');
    });
    return `#${parts.join('')}`;
  }

  function setupGallery() {
    const gallery = $('style-gallery');
    if (!gallery) return;
    const swatches = [...document.querySelectorAll('.swatch-row button.sw')];
    const picker = $('sw-custom');
    const customSwatch = picker?.closest('.sw-custom');
    const paint = (a, b, active) => {
      gallery.style.setProperty('--fb-a', a);
      gallery.style.setProperty('--fb-a2', b);
      swatches.forEach((s) => s.setAttribute('aria-pressed', String(s === active)));
      customSwatch?.classList.toggle('on', active === customSwatch);
    };
    swatches.forEach((s) => {
      s.style.setProperty('--sw', s.dataset.a);
      s.addEventListener('click', () => paint(s.dataset.a, s.dataset.b, s));
    });
    picker?.addEventListener('input', () => {
      const value = picker.value;
      if (!/^#[0-9a-f]{6}$/i.test(value)) return;
      customSwatch.style.setProperty('--sw', value);
      paint(value, tint(value, 0.45), customSwatch);
    });
  }

  // made-up numbers for the mock-ups in the New in 1.1 section
  function buildMocks() {
    document.querySelectorAll('.js-bars').forEach((chart) => {
      const n = Number(chart.dataset.n) || 30;
      let total = 0;
      for (let i = 0; i < n; i++) {
        const weekend = i % 7 >= 5;
        const wave = 0.5 + 0.5 * Math.sin(i * 1.7) * Math.cos(i * 0.6);
        const h = Math.round(weekend ? 14 + wave * 22 : 45 + wave * 50);
        total += h;
        const bar = document.createElement('i');
        bar.style.setProperty('--h', `${h}%`);
        bar.style.setProperty('--i', String(i));
        chart.appendChild(bar);
      }
      chart.style.setProperty('--avg', `${Math.round(total / n)}%`);
    });
    document.querySelectorAll('.js-heat').forEach((grid) => {
      for (let day = 0; day < 7; day++) {
        for (let hour = 0; hour < 24; hour++) {
          // busy in working hours, a dip at lunch, quieter at weekends
          const work = Math.max(0, Math.sin(((hour - 7) / 13) * Math.PI));
          const lunch = hour === 12 || hour === 13 ? 0.6 : 1;
          const k = Math.min(1, (day >= 5 ? 0.35 : 1) * work * lunch + 0.1 * Math.abs(Math.sin(day * 3.1 + hour * 1.3)));
          const cell = document.createElement('i');
          cell.style.setProperty('--k', `${Math.round(k * 90)}%`);
          grid.appendChild(cell);
        }
      }
    });
    document.querySelectorAll('[data-w]').forEach((el) => el.style.setProperty('--w', `${el.dataset.w}%`));
    document.querySelectorAll('.js-swatches').forEach((row) => {
      const custom = row.firstElementChild;
      row.dataset.colors.split(' ').forEach((color) => {
        const dot = document.createElement('i');
        dot.style.setProperty('--sw', color);
        row.insertBefore(dot, custom);
      });
    });
  }

  // pause animations that are off screen, and grow charts the first time they're seen
  function watchScroll() {
    const growing = document.querySelectorAll('.js-grow');
    if (!('IntersectionObserver' in window)) {
      growing.forEach((el) => el.classList.add('shown'));
      return;
    }
    const pause = new IntersectionObserver((entries) => {
      entries.forEach((e) => e.target.classList.toggle('paused', !e.isIntersecting));
    });
    document.querySelectorAll('.js-play').forEach((el) => pause.observe(el));
    const grow = new IntersectionObserver((entries, observer) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('shown');
        observer.unobserve(e.target);
      });
    }, { threshold: 0.5 });
    growing.forEach((el) => grow.observe(el));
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
    buildMinis();
    buildMocks();
    setupGallery();
    watchScroll();
    setupTour();
    setupDownloads();
  });
})();
