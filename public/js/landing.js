/* ==========================================================================
   PULSE // SOCIAL — Interactive 3D Cyber-Avatar & Bilingual (AR/EN) Landing Page
   - 60fps 3D Projection Engine (Cyber-Avatar Core, Social Graph Globe, Security Vault)
   - Full Arabic (RTL) & English (LTR) Localization
   - Interactive 3D Tilt Bento Grid + Live Chat & Optimistic UI Simulators
   ========================================================================== */

(() => {
  let currentLang = localStorage.getItem('pulse_lang') || 'ar';
  let current3DMode = 'avatar'; // 'avatar' | 'network' | 'shield'
  let animFrameId = null;

  const COPY = {
    ar: {
      dir: 'rtl',
      langToggle: 'English 🇺🇸',
      navFeatures: 'مميزات المنصة',
      navSecurity: 'الأمان والحماية',
      navAvatars: 'المجتمع والحسابات',
      navCompare: 'جودة الهندسة',
      navEnterApp: 'دخول المنصة',
      navExplore: 'تصفح كزائر',
      badge: 'منصة تواصل اجتماعي متكاملة · هندسة أمنية Zero-Trust · شات لحظي WebSocket',
      heroTitle: 'تواصل مع مجتمعك.<br>بأعلى معايير <em>السرعة والأمان</em>.',
      heroSub:
        'منصة PULSE // SOCIAL تجمع بين تغذية أخبار مخصصة فائقة السرعة، وتحديثات واجهة لحظية (Optimistic UI)، وشات فوري متكامل على طراز WhatsApp و Instagram، مع بنية أمنية متعددة الطبقات لحماية كلمات المرور والـ APIs.',
      ctaLaunch: 'ابدأ الآن — تسجيل الدخول',
      ctaExplore: 'استكشف المنشورات العامة',
      m1Val: '< 1ms',
      m1Label: 'زمن استجابة الشات اللحظي',
      m2Val: 'Scrypt+Pepper',
      m2Label: 'تشفير كلمات مرور RFC 7914',
      m3Val: '15 / 15',
      m3Label: 'اختبار أمان وجودة آلي ناجح',
      m4Val: 'O(1)',
      m4Label: 'سرعة قراءة الـ Timeline',
      modeAvatar: 'الأفاتار ثلاثي الأبعاد 3D',
      modeNetwork: 'شبكة العلاقات 3D',
      modeShield: 'درع الحماية الرقمي',
      dragHint: 'اسحب أو حرّك الماوس لتدوير المجسم 3D',
      hudChatTitle: 'شات لحظي مشفر',
      hudChatText: '@salma: الواجهة الجديدة سريعة جداً! ✓✓ Seen',
      hudSecTitle: 'حماية Zero-Trust نشطة',
      hudSecText: 'JWT JTI + Magic-Byte Guard',

      secFeaturesTag: 'المميزات الكاملة للمنصة',
      secFeaturesTitle: 'كل ما تحتاجه في منصة تواصل عصرية متكاملة',
      secFeaturesDesc:
        'تم تصميم كل ميزة بعناية فائقة وفق قاعدة الألوان 60-30-10 لضمان تجربة مستخدم سلسة، سريعة، وخالية من أي أخطاء بصرية.',

      f1Title: 'شات حي ومتكامل (WhatsApp & Instagram Direct Style)',
      f1Desc:
        'تراسل فوري ثنائي الاتجاه عبر WebSockets مع حالة الاتصال المباشرة (Active Now)، مؤشر الكتابة اللحظي (Typing...)، علامات الاستلام والقراءة (✓ و ✓✓ باللون الأزرق Seen)، التفاعل بالإيموجي (❤️ 🔥 👍)، الرد على الرسائل، مشاركة الصور، وإشعارات الرسائل أثناء عدم الاتصال (Offline).',
      simInputPlaceholder: 'جرّب إرسال رسالة حية الآن...',
      simSendBtn: 'إرسال',

      f2Title: 'تحديثات واجهة لحظية (Optimistic UI Updates)',
      f2Desc:
        'لا تنتظر استجابة السيرفر! عند الضغط على زر الإعجاب أو المتابعة، تتحدث الواجهة والعدادات فوراً في أجزاء من الألف من الثانية مع التراجع التلقائي الذكي في حال انقطاع الشبكة.',
      simLikeBtn: 'جرّب الإعجاب اللحظي',

      f3Title: 'حماية قصوى لكلمات المرور والـ APIs (Zero-Trust Security)',
      f3Desc:
        'تشفير كلمات المرور بخوارزمية Scrypt الذاكرية مع مفتاح Pepper سري، وإبطال فوري للتوكنز (JWT JTI Revocation)، وقفل الحساب تلقائياً بعد 5 محاولات خاطئة (HTTP 423)، وفحص البايتات السحرية (Magic Bytes) للصور لمنع الملفات المزيفة وهجمات XSS.',

      f4Title: 'تغذية أخبار مخصصة (Personalized Feed) ونظام متابعة ذكي',
      f4Desc:
        'خوارزمية Timeline تعرض منشورات الأشخاص الذين تتابعهم مرتبة زمنياً مع Infinite Scroll و Skeleton Loaders، بالإضافة إلى صفحة Explore للمنشورات الرائجة والبحث بالهاشتاج.',

      f5Title: 'تعليقات متداخلة (Nested Comments) وعارض صور Lightbox',
      f5Desc:
        'دعم كامل للردود المتداخلة متعددة المستويات على أي تعليق، مع إمكانية تعديل وحذف المنشورات، وتكبير الصور بدقة عالية في نافذة Glass Lightbox.',

      f6Title: 'لوحة إشراف ومراقبة أمنية (Moderation & Audit Center)',
      f6Desc:
        'نظام صلاحيات (RBAC) يتيح للمشرفين (Admin / Moderator) حذف المحتوى المخالف، حظر أو فك حظر الحسابات المسيئة، ومراجعة سجل الأحداث الأمنية (Audit Logs) لحظياً.',

      secAvatarsTag: 'تجربة فورية بضغطة واحدة',
      secAvatarsTitle: 'اختر أفاتارك وادخل المنصة فوراً',
      secAvatarsDesc:
        'اضغط على أي حساب تجريبي بالأسفل لتسجيل الدخول المباشر وتجربة المنصة والشات الحي بنفسك.',
      loginAsBtn: 'دخول سريع بهذا الحساب',

      secCompareTag: 'لماذا PULSE // SOCIAL؟',
      secCompareTitle: 'مقارنة الجودة الهندسية والأمنية',
      thCriterion: 'المعيار الهندسي',
      thStandard: 'المشاريع التقليدية',
      thPulse: 'منصة PULSE // SOCIAL',
      c1Name: 'حماية كلمات المرور',
      c1Std: 'تشفير بسيط بدون سياسة تعقيد أو قفل حساب',
      c1Pulse: 'RFC 7914 Scrypt + HMAC-SHA256 Pepper + قفل الحساب بعد 5 محاولات (423 Locked)',
      c2Name: 'فحص الصور المرفوعة',
      c2Std: 'فحص امتداد الملف فقط (.png / .jpg) يسهل اختراقه',
      c2Pulse: 'فحص البايتات الثنائية (Magic-Byte Binary Inspection) + حظر السكريبتات المدمجة',
      c3Name: 'نظام المحادثات (Live Chat)',
      c3Std: 'غير موجود أو يعتمد على تحديث الصفحة يدوياً',
      c3Pulse: 'WebSockets ثنائي الاتجاه + علامات القراءة ✓✓ Seen + Typing + إشعارات Offline',
      c4Name: 'أداء قاعدة البيانات والـ Feed',
      c4Std: 'استعلامات COUNT(*) بطيئة مع كل قراءة',
      c4Pulse: 'SQLite WAL + Composite Unique Indexes + عدادات مخزنة ذرياً O(1)',
      c5Name: 'تصميم الواجهة والألوان',
      c5Std: 'ألوان عشوائية وعناصر تخرج خارج الحاويات',
      c5Pulse: 'نظام 60-30-10 احترافي (Charcoal / Slate / Crimson & Blue) مع 3D التفاعلي'
    },
    en: {
      dir: 'ltr',
      langToggle: 'العربية 🇪🇬',
      navFeatures: 'Features',
      navSecurity: 'Security',
      navAvatars: 'Creators & Demo',
      navCompare: 'Architecture',
      navEnterApp: 'Launch App',
      navExplore: 'Explore Guest Feed',
      badge: 'Full-Stack Social Platform · Zero-Trust API Security · Real-Time WebSocket Chat',
      heroTitle: 'Connect with your people.<br>Engineered for <em>speed & security</em>.',
      heroSub:
        'PULSE // SOCIAL combines an O(1) personalized social graph feed, zero-latency optimistic UI updates, and a full WhatsApp/Instagram-style real-time messenger—backed by multi-layered cryptographic security.',
      ctaLaunch: 'Get Started — Sign In',
      ctaExplore: 'Explore Public Feed',
      m1Val: '< 1ms',
      m1Label: 'Real-Time WebSocket Latency',
      m2Val: 'Scrypt+Pepper',
      m2Label: 'RFC 7914 Memory-Hard KDF',
      m3Val: '15 / 15',
      m3Label: 'Automated Security Checks',
      m4Val: 'O(1)',
      m4Label: 'Cached Timeline Feed Reads',
      modeAvatar: '3D Cyber-Avatar',
      modeNetwork: '3D Social Graph',
      modeShield: '3D Security Core',
      dragHint: 'Drag or move cursor to rotate 3D scene',
      hudChatTitle: 'Encrypted Live Messenger',
      hudChatText: '@salma: The new 60-30-10 UI is blazing fast! ✓✓ Seen',
      hudSecTitle: 'Zero-Trust Shield Active',
      hudSecText: 'JWT JTI + Magic-Byte Guard',

      secFeaturesTag: 'Complete Platform Capabilities',
      secFeaturesTitle: 'Everything expected from a modern social network',
      secFeaturesDesc:
        'Crafted with a strict 60-30-10 Charcoal, Slate Gray, and Crimson/Cobalt palette for zero visual clutter and instant responsiveness.',

      f1Title: 'Real-Time Live Chat (WhatsApp & Instagram Direct Style)',
      f1Desc:
        'Full-duplex WebSocket messaging with live green presence dots, animated typing indicators, single/double/blue seen ticks (✓✓ Seen), emoji reactions (❤️ 🔥 👍), quoted message replies, photo sharing, and instant offline message badges on login.',
      simInputPlaceholder: 'Send a live test message right here...',
      simSendBtn: 'Send',

      f2Title: 'Zero-Latency Optimistic UI Updates',
      f2Desc:
        'Users never wait on the network. Likes, follows, and reactions update the interface immediately before the server responds, with automatic rollback on network errors.',
      simLikeBtn: 'Test Optimistic Like',

      f3Title: 'High-Level Password & API Security (Zero-Trust)',
      f3Desc:
        'Memory-hard RFC 7914 Scrypt + HMAC-SHA256 server pepper, instant JWT JTI token blacklisting, automatic 15-minute account lockout after 5 failed logins (HTTP 423), binary magic-byte image inspection, and Helmet CSP headers.',

      f4Title: 'Personalized Social Graph Timeline & Explore Feed',
      f4Desc:
        'Chronological following feed with Infinite Scroll and shimmer Skeleton Loaders, paired with a public Explore feed and instant #hashtag filtering.',

      f5Title: 'Multi-Level Nested Comments & Media Lightbox',
      f5Desc:
        'Threaded comment replies, owner post editing, and a full-screen high-resolution Glass Lightbox for every photo.',

      f6Title: 'Role-Based Moderation & Security Audit Center',
      f6Desc:
        'Admin and Moderator RBAC controls to remove violating posts/comments, suspend or reinstate accounts, and inspect live security audit logs.',

      secAvatarsTag: '1-Click Live Experience',
      secAvatarsTitle: 'Pick a Creator Avatar & Enter Instantly',
      secAvatarsDesc:
        'Click any seeded creator profile below to sign in immediately and test the live feed, notifications, and real-time chat.',
      loginAsBtn: 'Instant Sign-In',

      secCompareTag: 'Why PULSE // SOCIAL?',
      secCompareTitle: 'Production Engineering vs. Standard Builds',
      thCriterion: 'Engineering Criterion',
      thStandard: 'Typical Implementation',
      thPulse: 'PULSE // SOCIAL Architecture',
      c1Name: 'Password Cryptography',
      c1Std: 'Basic hash without entropy rules or lockout',
      c1Pulse: 'RFC 7914 Scrypt + HMAC-SHA256 Pepper + 5-Attempt Lockout (HTTP 423)',
      c2Name: 'Media Upload Security',
      c2Std: 'File extension check only (vulnerable to polyglot XSS)',
      c2Pulse: 'Binary Magic-Byte Header Inspection + Script Signature Scanner',
      c3Name: 'Direct Messaging (Live Chat)',
      c3Std: 'None or manual page refresh polling',
      c3Pulse: 'Full-Duplex WebSockets + ✓✓ Seen Receipts + Typing + Offline Alerts',
      c4Name: 'Database & Timeline Speed',
      c4Std: 'Slow COUNT(*) subqueries on every read',
      c4Pulse: 'SQLite WAL + Composite Unique Indexes + Atomic Cached Counters O(1)',
      c5Name: 'Visual Design & Layout',
      c5Std: 'Generic gradients & overflowing containers',
      c5Pulse: 'Disciplined 60-30-10 Charcoal/Slate/Accent System + Interactive 3D'
    }
  };

  const CREATORS = [
    { username: 'eyadgamal', name: 'Eyad Gamal', roleAr: 'مهندس برمجيات · CodeAlpha', roleEn: 'Software Engineer · CodeAlpha', pass: 'Password123', color: '#e11d48' },
    { username: 'salma', name: 'Salma Hassan', roleAr: 'مصممة واجهات UI/UX', roleEn: 'Staff UI/UX Designer', pass: 'Password123', color: '#38bdf8' },
    { username: 'omar', name: 'Omar Khaled', roleAr: 'مهندس Backend ومشرف', roleEn: 'Backend Engineer · Mod', pass: 'Password123', color: '#10b981' },
    { username: 'mariam', name: 'Mariam Adel', roleAr: 'مصورة فوتوغرافية', roleEn: 'Visual Photographer', pass: 'Password123', color: '#f59e0b' },
    { username: 'admin', name: 'Platform Moderator', roleAr: 'مشرف المنصة والأمان', roleEn: 'Security & Trust Admin', pass: 'AdminPass123', color: '#a855f7' }
  ];

  function make3DAvatarSvg(initials, accentColor) {
    return `
      <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="40" cy="40" r="36" stroke="${accentColor}" stroke-width="2" stroke-dasharray="6 4" opacity="0.7"/>
        <circle cx="40" cy="28" r="12" fill="${accentColor}" fill-opacity="0.22" stroke="${accentColor}" stroke-width="2"/>
        <path d="M18 64 C18 49, 62 49, 62 64" fill="${accentColor}" fill-opacity="0.18" stroke="${accentColor}" stroke-width="2" stroke-linecap="round"/>
        <text x="40" y="32" text-anchor="middle" fill="#ffffff" font-family="Syne, sans-serif" font-size="11" font-weight="800">${initials}</text>
      </svg>
    `;
  }

  function renderLandingPage(container, callbacks = {}) {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }

    const t = COPY[currentLang] || COPY.ar;
    const accent = document.documentElement.getAttribute('data-accent') || 'crimson';

    container.innerHTML = `
      <div class="landing-root" dir="${t.dir}" id="landing-root">
        <!-- Sticky Top Navigation -->
        <header class="lp-navbar">
          <div class="lp-navbar-inner">
            <a class="nav-logo" href="#/welcome">
              <span class="nav-logo-mark">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
              </span>
              <div>PULSE<span>//</span>SOCIAL</div>
            </a>

            <nav class="lp-nav-links">
              <a href="#lp-features" class="lp-nav-link" data-scroll-to="lp-features">${t.navFeatures}</a>
              <a href="#lp-avatars" class="lp-nav-link" data-scroll-to="lp-avatars">${t.navAvatars}</a>
              <a href="#lp-compare" class="lp-nav-link" data-scroll-to="lp-compare">${t.navCompare}</a>
            </nav>

            <div class="lp-nav-controls">
              <div class="accent-switcher" title="60-30-10 Accent Color">
                <button type="button" class="accent-dot-btn crimson ${accent === 'crimson' ? 'active' : ''}" data-lp-accent="crimson"></button>
                <button type="button" class="accent-dot-btn blue ${accent === 'blue' ? 'active' : ''}" data-lp-accent="blue"></button>
              </div>
              <button type="button" class="lp-lang-btn" id="lp-lang-toggle">${t.langToggle}</button>
              <a href="#/explore" class="btn-outline">${t.navExplore}</a>
              <a href="#/auth" class="btn-primary">${t.navEnterApp}</a>
            </div>
          </div>
        </header>

        <!-- HERO SECTION WITH INTERACTIVE 3D CYBER-AVATAR -->
        <section class="lp-hero">
          <div class="lp-hero-copy">
            <div class="lp-badge-pill">
              <span class="lp-badge-dot"></span>
              <span>${t.badge}</span>
            </div>
            <h1 class="lp-hero-title">${t.heroTitle}</h1>
            <p class="lp-hero-sub">${t.heroSub}</p>

            <div class="lp-hero-ctas">
              <a href="#/auth" class="btn-primary lp-btn-hero">${t.ctaLaunch}</a>
              <a href="#/explore" class="btn-outline lp-btn-hero">${t.ctaExplore}</a>
            </div>

            <div class="lp-metrics-row">
              <div class="lp-metric-box">
                <strong dir="ltr">&lt; 1ms</strong>
                <span>${t.m1Label}</span>
              </div>
              <div class="lp-metric-box">
                <strong dir="ltr">Scrypt + Pepper</strong>
                <span>${t.m2Label}</span>
              </div>
              <div class="lp-metric-box">
                <strong dir="ltr">15 / 15</strong>
                <span>${t.m3Label}</span>
              </div>
              <div class="lp-metric-box">
                <strong dir="ltr">O(1)</strong>
                <span>${t.m4Label}</span>
              </div>
            </div>
          </div>

          <!-- 3D Interactive Holographic Stage -->
          <div class="lp-3d-stage-wrap">
            <div class="lp-3d-stage" id="lp-3d-stage">
              <canvas id="landing-3d-canvas"></canvas>

              <div class="lp-3d-mode-switcher">
                <div class="lp-3d-modes">
                  <button type="button" class="lp-3d-mode-btn ${current3DMode === 'avatar' ? 'active' : ''}" data-3d-mode="avatar">${t.modeAvatar}</button>
                  <button type="button" class="lp-3d-mode-btn ${current3DMode === 'network' ? 'active' : ''}" data-3d-mode="network">${t.modeNetwork}</button>
                  <button type="button" class="lp-3d-mode-btn ${current3DMode === 'shield' ? 'active' : ''}" data-3d-mode="shield">${t.modeShield}</button>
                </div>
                <span class="lp-3d-hint">${t.dragHint}</span>
              </div>

              <!-- Floating Holographic HUD Overlays -->
              <div class="lp-hud-card hud-bottom-left">
                <div style="font-size:11px;color:var(--accent);font-weight:800;margin-bottom:2px">● ${t.hudChatTitle}</div>
                <div style="font-size:12.5px;color:var(--text)">${t.hudChatText}</div>
              </div>

              <div class="lp-hud-card hud-bottom-right">
                <div style="font-size:11px;color:var(--success);font-weight:800;margin-bottom:2px">✓ ${t.hudSecTitle}</div>
                <div style="font-size:12px;color:var(--text-dim);font-family:var(--font-mono)">${t.hudSecText}</div>
              </div>
            </div>
          </div>
        </section>

        <!-- 3D TILT BENTO GRID: ALL PLATFORM FEATURES -->
        <section class="lp-section" id="lp-features">
          <div class="lp-section-header">
            <span class="lp-section-tag">${t.secFeaturesTag}</span>
            <h2 class="lp-section-title">${t.secFeaturesTitle}</h2>
            <p class="lp-section-desc">${t.secFeaturesDesc}</p>
          </div>

          <div class="lp-bento-grid">
            <!-- Feature 1: Live Chat with Interactive Simulator (Span 2) -->
            <div class="lp-bento-card span-2" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.5-.7L3 21l1.8-5.2A8.4 8.4 0 1 1 21 11.5z"/></svg>
                </div>
                <h3>${t.f1Title}</h3>
                <p>${t.f1Desc}</p>
              </div>

              <div class="lp-mini-demo">
                <div class="lp-sim-chat-stream" id="lp-sim-chat-stream">
                  <div class="msg-group incoming" style="max-width:85%">
                    <div class="msg-bubble" style="padding:8px 12px;font-size:13px">@salma: Welcome to PULSE // SOCIAL Live Chat! 👋</div>
                  </div>
                  <div class="msg-group outgoing" style="max-width:85%">
                    <div class="msg-bubble" style="padding:8px 12px;font-size:13px">Real-time read receipts & reactions work out of the box! ❤️ 🔥</div>
                    <div class="msg-foot"><span class="msg-ticks seen">✓✓</span><span>Seen</span></div>
                  </div>
                </div>
                <form class="lp-sim-form" id="lp-sim-chat-form">
                  <input type="text" id="lp-sim-chat-input" placeholder="${t.simInputPlaceholder}" maxlength="200">
                  <button type="submit" class="btn-primary" style="padding:7px 16px">${t.simSendBtn}</button>
                </form>
              </div>
            </div>

            <!-- Feature 2: Optimistic UI with Interactive Heart -->
            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.5 12.6 12 20l-7.5-7.4a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6z"/></svg>
                </div>
                <h3>${t.f2Title}</h3>
                <p>${t.f2Desc}</p>
              </div>

              <div class="lp-mini-demo" style="display:flex;align-items:center;justify-content:space-between">
                <span style="font-size:12.5px;color:var(--text-dim);font-weight:700">${t.simLikeBtn} &rarr;</span>
                <button type="button" class="post-action like liked" id="lp-sim-like-btn" style="font-size:14px;padding:8px 16px">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.5 12.6 12 20l-7.5-7.4a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6z"/></svg>
                  <span id="lp-sim-like-count">148</span>
                </button>
              </div>
            </div>

            <!-- Feature 3: Zero-Trust Security Engine (Span 2) -->
            <div class="lp-bento-card span-2" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/></svg>
                </div>
                <h3>${t.f3Title}</h3>
                <p>${t.f3Desc}</p>
              </div>

              <div class="lp-sec-layers">
                <div class="lp-sec-pill"><b>[ACTIVE]</b> RFC 7914 Scrypt (N=16384) + Pepper</div>
                <div class="lp-sec-pill"><b>[ACTIVE]</b> JWT HS256 + JTI Instant Revocation</div>
                <div class="lp-sec-pill"><b>[ACTIVE]</b> 5-Attempt Account Lockout (HTTP 423)</div>
                <div class="lp-sec-pill"><b>[ACTIVE]</b> Binary Magic-Byte Image Inspector</div>
              </div>
            </div>

            <!-- Feature 4: Personalized Social Graph & O(1) Feed -->
            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                </div>
                <h3>${t.f4Title}</h3>
                <p>${t.f4Desc}</p>
              </div>
            </div>

            <!-- Feature 5: Nested Comments & Glass Lightbox -->
            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/></svg>
                </div>
                <h3>${t.f5Title}</h3>
                <p>${t.f5Desc}</p>
              </div>
            </div>

            <!-- Feature 6: Moderation & Audit Center (Span 2) -->
            <div class="lp-bento-card span-2" data-tilt-card>
              <div>
                <div class="lp-card-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                </div>
                <h3>${t.f6Title}</h3>
                <p>${t.f6Desc}</p>
              </div>
            </div>
          </div>
        </section>

        <!-- 3D CREATOR AVATARS & 1-CLICK DEMO LOGIN -->
        <section class="lp-section" id="lp-avatars">
          <div class="lp-section-header">
            <span class="lp-section-tag">${t.secAvatarsTag}</span>
            <h2 class="lp-section-title">${t.secAvatarsTitle}</h2>
            <p class="lp-section-desc">${t.secAvatarsDesc}</p>
          </div>

          <div class="lp-avatars-grid">
            ${CREATORS.map((c) => {
              const ini = c.name
                .split(' ')
                .map((w) => w[0])
                .join('');
              return `
                <div class="lp-avatar-card" data-tilt-card>
                  <div class="lp-3d-avatar-badge">
                    ${make3DAvatarSvg(ini, c.color)}
                  </div>
                  <div style="font-weight:800;font-size:16px">${c.name}</div>
                  <div style="font-size:12.5px;color:var(--text-faint)">@${c.username}</div>
                  <div style="font-size:12.5px;color:var(--text-dim);margin-bottom:8px">${currentLang === 'ar' ? c.roleAr : c.roleEn}</div>
                  <button type="button" class="btn-primary" style="width:100%" data-lp-quick-login="${c.username}" data-lp-quick-pass="${c.pass}">
                    ${t.loginAsBtn}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <!-- ENGINEERING & SECURITY COMPARISON TABLE -->
        <section class="lp-section" id="lp-compare">
          <div class="lp-section-header">
            <span class="lp-section-tag">${t.secCompareTag}</span>
            <h2 class="lp-section-title">${t.secCompareTitle}</h2>
          </div>

          <div class="lp-compare-wrap">
            <table class="lp-compare-table">
              <thead>
                <tr>
                  <th>${t.thCriterion}</th>
                  <th>${t.thStandard}</th>
                  <th>${t.thPulse}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>${t.c1Name}</b></td>
                  <td style="color:var(--text-faint)">${t.c1Std}</td>
                  <td class="highlight"><span style="color:var(--success)">&#10003;</span> ${t.c1Pulse}</td>
                </tr>
                <tr>
                  <td><b>${t.c2Name}</b></td>
                  <td style="color:var(--text-faint)">${t.c2Std}</td>
                  <td class="highlight"><span style="color:var(--success)">&#10003;</span> ${t.c2Pulse}</td>
                </tr>
                <tr>
                  <td><b>${t.c3Name}</b></td>
                  <td style="color:var(--text-faint)">${t.c3Std}</td>
                  <td class="highlight"><span style="color:var(--success)">&#10003;</span> ${t.c3Pulse}</td>
                </tr>
                <tr>
                  <td><b>${t.c4Name}</b></td>
                  <td style="color:var(--text-faint)">${t.c4Std}</td>
                  <td class="highlight"><span style="color:var(--success)">&#10003;</span> ${t.c4Pulse}</td>
                </tr>
                <tr>
                  <td><b>${t.c5Name}</b></td>
                  <td style="color:var(--text-faint)">${t.c5Std}</td>
                  <td class="highlight"><span style="color:var(--success)">&#10003;</span> ${t.c5Pulse}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- PRODUCTION SCALING & HIGH-CONCURRENCY BLUEPRINT SECTION -->
        <section class="lp-section" id="lp-scale">
          <div class="lp-section-header">
            <span class="lp-section-tag">${
              currentLang === 'ar' ? 'بنية التوسع والإنتاج (High-Scale Production)' : 'Enterprise Scaling Architecture'
            }</span>
            <h2 class="lp-section-title">${
              currentLang === 'ar'
                ? 'جاهز لتحمل آلاف المستخدمين المتزامنين بدون توقف'
                : 'Built to Scale to Thousands of Concurrent Users'
            }</h2>
            <p class="lp-section-desc">${
              currentLang === 'ar'
                ? 'تم تزويد المنصة بطبقات الإنتاج السبعة وخارطة التوسع الأفقي لضمان استجابة لحظية تحت الضغط العالي.'
                : 'Equipped with the 7-layer production stack and horizontal scaling architecture for sub-millisecond performance under load.'
            }</p>
          </div>

          <div class="lp-bento-grid">
            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 01 · DATABASE</div>
                <h3>${currentLang === 'ar' ? 'PostgreSQL + PgBouncer + Cursor Feed' : 'PostgreSQL + PgBouncer + Cursor Feed'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'تصفح الفيد بنظام Cursor Pagination O(1) بدلاً من Offset البطيء، مع فهارس مركبة (Composite Indexes)، وتجميع الاتصالات عبر PgBouncer، ونسخ احتياطي يومي مفحوص تلقائياً (PRAGMA integrity_check).'
                    : 'Constant-time O(1) Cursor Pagination instead of slow offsets, composite indexes, PgBouncer connection pooling, and automated integrity-verified backups.'
                }</p>
              </div>
            </div>

            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 02 · CACHE-ASIDE</div>
                <h3>${currentLang === 'ar' ? 'Redis Cache-Aside + Hot-Key Jitter' : 'Redis Cache-Aside + Hot-Key Jitter'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'تخزين مؤقت ذكي في الذاكرة لصفحات الـ Explore والبروفايلات والعدادات مع TTL عشوائي (Jitter) لحماية السيرفر من البوستات الفيروسية (Hot Keys) وتحديث فوري عند الكتابة.'
                    : 'In-memory Cache-Aside for feeds, profiles, and counters with randomized TTL jitter to prevent hot-key stampedes on viral posts.'
                }</p>
              </div>
            </div>

            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 03 · QUEUES & DLQ</div>
                <h3>${currentLang === 'ar' ? 'طوابير الخلفية BullMQ + Dead-Letter Queue' : 'Background Queues + Dead-Letter Queue'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'تنفيذ المهام الثقيلة في الخلفية مع إعادة المحاولة التلقائية (Exponential Backoff)، وتحويل المهام الفاشلة إلى Dead-Letter Queue، وتجميع الإشعارات المتشابهة تلقائياً.'
                    : 'Asynchronous background job workers with exponential backoff retries, Dead-Letter Queue persistence, and smart notification aggregation.'
                }</p>
              </div>
            </div>

            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 04 · HORIZONTAL SCALE</div>
                <h3>${currentLang === 'ar' ? 'Nginx Load Balancer + Stateless Replicas' : 'Nginx Load Balancer + Stateless Replicas'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'سيرفرات Stateless بالكامل خلف موزع أحمال Nginx مع ضغط Gzip وفحص صحة تلقائي (Health Checks) وتمرير اتصالات WebSocket عبر عدة نسخ.'
                    : 'Stateless application replicas behind an Nginx least-connections Load Balancer with Gzip compression, passive health checks, and WebSocket proxying.'
                }</p>
              </div>
            </div>

            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 05 · COMMUNITY SAFETY</div>
                <h3>${currentLang === 'ar' ? 'حماية المجتمع والتصعيد التدريجي' : 'Anti-Spam, Reporting & Graduated Sanctions'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'فلترة الروابط المشبوهة، حدود نشر لكل حساب، نظام بلاغات (Report) على كل بوست وتعليق، وتصعيد تدريجي للمشرفين (تحذير ← تقييد مؤقت ٢٤ ساعة ← حظر).'
                    : 'Automated phishing/spam link filter, per-account rate limits, community content reporting queue, and graduated moderator sanctions (Warn → Mute 24h → Suspend).'
                }</p>
              </div>
            </div>

            <div class="lp-bento-card" data-tilt-card>
              <div>
                <div class="lp-section-tag" style="margin-bottom:8px">LAYER 06 · OBSERVABILITY & CI/CD</div>
                <h3>${currentLang === 'ar' ? 'Prometheus + Grafana + Docker CI/CD' : 'Prometheus Metrics + Docker CI/CD'}</h3>
                <p>${
                  currentLang === 'ar'
                    ? 'مقاييس حية لزمن الاستجابة (p50/p95/p99) ونسبة إصابة الكاش واستهلاك الذاكرة بصيغة Prometheus، مع حاويات Docker وخط نشر GitHub Actions آلي يشغل كافة الاختبارات.'
                    : 'Real-time p50/p95/p99 latency, cache hit rate, and memory telemetry exported in Prometheus format, packaged with Docker Compose and GitHub Actions CI.'
                }</p>
              </div>
            </div>
          </div>
        </section>

        <footer class="lp-footer">
          <div><b>PULSE // SOCIAL</b> · CodeAlpha Task 2 Social Media Platform</div>
          <div>60-30-10 Design System · RFC 7914 Scrypt · Real-Time WebSockets</div>
        </footer>
      </div>
    `;

    // Bind language switch
    document.getElementById('lp-lang-toggle')?.addEventListener('click', () => {
      currentLang = currentLang === 'ar' ? 'en' : 'ar';
      localStorage.setItem('pulse_lang', currentLang);
      renderLandingPage(container, callbacks);
    });

    // Bind accent switch
    container.querySelectorAll('[data-lp-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextAccent = btn.dataset.lpAccent;
        localStorage.setItem('pulse_accent', nextAccent);
        document.documentElement.setAttribute('data-accent', nextAccent);
        container.querySelectorAll('[data-lp-accent]').forEach((b) => {
          b.classList.toggle('active', b.dataset.lpAccent === nextAccent);
        });
      });
    });

    // Smooth section scroll links
    container.querySelectorAll('[data-scroll-to]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const targetEl = document.getElementById(link.dataset.scrollTo);
        targetEl?.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // 3D Mode switcher
    container.querySelectorAll('[data-3d-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        current3DMode = btn.getAttribute('data-3d-mode');
        container.querySelectorAll('[data-3d-mode]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-3d-mode') === current3DMode);
        });
      });
    });

    // Interactive Live Chat Simulator in Bento Card
    const simChatForm = document.getElementById('lp-sim-chat-form');
    const simChatInput = document.getElementById('lp-sim-chat-input');
    const simChatStream = document.getElementById('lp-sim-chat-stream');
    simChatForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = simChatInput.value.trim();
      if (!txt) return;
      const sendBtn = simChatForm.querySelector('button[type="submit"]');
      if (window.PulseFX && sendBtn) {
        window.PulseFX.burst(sendBtn, { type: 'comment', label: currentLang === 'ar' ? 'تم الإرسال ✓' : 'Sent ✓' });
      }
      simChatInput.value = '';
      const outEl = document.createElement('div');
      outEl.className = 'msg-group outgoing';
      outEl.style.maxWidth = '85%';
      outEl.innerHTML = `
        <div class="msg-bubble" style="padding:8px 12px;font-size:13px"></div>
        <div class="msg-foot"><span class="msg-ticks seen">✓✓</span><span>Seen</span></div>
      `;
      outEl.querySelector('.msg-bubble').textContent = txt;
      simChatStream.appendChild(outEl);
      simChatStream.scrollTop = simChatStream.scrollHeight;

      setTimeout(() => {
        const replyEl = document.createElement('div');
        replyEl.className = 'msg-group incoming';
        replyEl.style.maxWidth = '85%';
        replyEl.innerHTML = `<div class="msg-bubble" style="padding:8px 12px;font-size:13px"></div>`;
        replyEl.querySelector('.msg-bubble').textContent =
          currentLang === 'ar'
            ? '@salma: وصلت رسالتك فوراً عبر WebSocket! جرّب الدخول للمنصة الآن 🚀'
            : '@salma: Delivered in sub-millisecond latency! Sign in to chat live 🚀';
        simChatStream.appendChild(replyEl);
        simChatStream.scrollTop = simChatStream.scrollHeight;
      }, 550);
    });

    // Interactive Optimistic Like Simulator
    const simLikeBtn = document.getElementById('lp-sim-like-btn');
    const simLikeCount = document.getElementById('lp-sim-like-count');
    simLikeBtn?.addEventListener('click', () => {
      const liked = simLikeBtn.classList.toggle('liked');
      const count = parseInt(simLikeCount.textContent, 10) || 148;
      simLikeCount.textContent = String(liked ? count + 1 : count - 1);
      if (liked && window.PulseFX) {
        window.PulseFX.burst(simLikeBtn, { type: 'like', label: '+1 ♥' });
      }
    });

    // 1-Click Creator Demo Login
    container.querySelectorAll('[data-lp-quick-login]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof callbacks.onQuickLogin === 'function') {
          callbacks.onQuickLogin(btn.dataset.lpQuickLogin, btn.dataset.lpQuickPass);
        }
      });
    });

    // Initialize 3D Tilt Cards & 3D Canvas Stage
    init3DTiltCards(container);
    init3DCanvasEngine();
  }

  function init3DTiltCards(root) {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) {
      return;
    }
    root.querySelectorAll('[data-tilt-card]').forEach((card) => {
      card.addEventListener('mousemove', (e) => {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        const rx = ((y - cy) / cy) * -4.5;
        const ry = ((x - cx) / cx) * 4.5;
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
        card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      });
      card.addEventListener('mouseleave', () => {
        card.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg)';
      });
    });
  }

  /* ---------------- 60fps 3D Cyber-Avatar & Holographic Canvas Engine ---------------- */

  function init3DCanvasEngine() {
    const canvas = document.getElementById('landing-3d-canvas');
    const stage = document.getElementById('lp-3d-stage');
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');

    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      const rect = stage.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    // 3D Rotation state
    let rotY = 0.35;
    let rotX = -0.15;
    let targetRotY = 0.35;
    let targetRotX = -0.15;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    stage.addEventListener('mousedown', (e) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => {
      isDragging = false;
    });
    stage.addEventListener('mousemove', (e) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (isDragging) {
        targetRotY += (e.clientX - lastX) * 0.01;
        targetRotX += (e.clientY - lastY) * 0.01;
        lastX = e.clientX;
        lastY = e.clientY;
      } else {
        targetRotY = nx * 0.65;
        targetRotX = -ny * 0.4;
      }
    });

    // Mobile Touch Support for 3D Stage rotation
    stage.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          isDragging = true;
          lastX = e.touches[0].clientX;
          lastY = e.touches[0].clientY;
        }
      },
      { passive: true }
    );
    window.addEventListener(
      'touchend',
      () => {
        isDragging = false;
      },
      { passive: true }
    );
    stage.addEventListener(
      'touchmove',
      (e) => {
        if (isDragging && e.touches.length === 1) {
          const touch = e.touches[0];
          targetRotY += (touch.clientX - lastX) * 0.012;
          targetRotX += (touch.clientY - lastY) * 0.012;
          lastX = touch.clientX;
          lastY = touch.clientY;
        }
      },
      { passive: true }
    );

    // Build 3D Geometries
    // 1. Sculpted 3D Cyber-Avatar Head, Visor, Shoulders & Orbiting Social Ring
    const avatarNodes = [];
    const avatarEdges = [];

    // Cranium & Jaw faceted 3D mesh
    const headLayers = [
      { y: -115, r: 26, pts: 8 },
      { y: -90, r: 48, pts: 10 },
      { y: -55, r: 54, pts: 12 },
      { y: -20, r: 48, pts: 12 },
      { y: 15, r: 36, pts: 10 },
      { y: 42, r: 22, pts: 8 }, // Chin/Neck
      { y: 70, r: 34, pts: 10 }, // Neck base
      { y: 105, r: 95, pts: 14 } // Cyber Shoulders
    ];

    let baseIdx = 0;
    headLayers.forEach((layer, lIdx) => {
      for (let i = 0; i < layer.pts; i++) {
        const angle = (i / layer.pts) * Math.PI * 2;
        const zScale = lIdx === 7 ? 0.55 : 1.08;
        avatarNodes.push({
          x: Math.cos(angle) * layer.r,
          y: layer.y,
          z: Math.sin(angle) * layer.r * zScale,
          group: lIdx === 2 ? 'visor' : 'mesh'
        });
        const curr = baseIdx + i;
        const next = baseIdx + ((i + 1) % layer.pts);
        avatarEdges.push([curr, next]);
        if (lIdx > 0) {
          const prevLayer = headLayers[lIdx - 1];
          const prevStart = baseIdx - prevLayer.pts;
          const mappedPrev = prevStart + (i % prevLayer.pts);
          avatarEdges.push([curr, mappedPrev]);
        }
      }
      baseIdx += layer.pts;
    });

    // Orbiting Social Creator Satellites around the 3D Avatar
    const orbitCreators = ['@eyadgamal', '@salma', '@omar', '@mariam', '@youssef', '@farah'];
    const orbitNodes = orbitCreators.map((handle, i) => ({
      handle,
      baseAngle: (i / orbitCreators.length) * Math.PI * 2,
      radius: 175,
      yOffset: (i % 2 === 0 ? -1 : 1) * 35
    }));

    // 2. 3D Geodesic Social Network Sphere
    const sphereNodes = [];
    const sphereEdges = [];
    const numSpherePts = 42;
    const phi = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < numSpherePts; i++) {
      const y = 1 - (i / (numSpherePts - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = phi * i;
      const R = 150;
      sphereNodes.push({
        x: Math.cos(theta) * radius * R,
        y: y * R,
        z: Math.sin(theta) * radius * R,
        label: i < orbitCreators.length ? orbitCreators[i] : null
      });
    }
    for (let i = 0; i < numSpherePts; i++) {
      for (let j = i + 1; j < numSpherePts; j++) {
        const dx = sphereNodes[i].x - sphereNodes[j].x;
        const dy = sphereNodes[i].y - sphereNodes[j].y;
        const dz = sphereNodes[i].z - sphereNodes[j].z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 82) sphereEdges.push([i, j]);
      }
    }

    function project3D(x, y, z, rX, rY) {
      // Rotate around Y
      const cosY = Math.cos(rY);
      const sinY = Math.sin(rY);
      const x1 = x * cosY - z * sinY;
      const z1 = z * cosY + x * sinY;

      // Rotate around X
      const cosX = Math.cos(rX);
      const sinX = Math.sin(rX);
      const y2 = y * cosX - z1 * sinX;
      const z2 = z1 * cosX + y * sinX;

      const isMobileCanvas = width < 440;
      const fov = isMobileCanvas ? 390 : 520;
      const viewerDist = isMobileCanvas ? 510 : 440;
      const scale = fov / Math.max(60, viewerDist + z2);
      return {
        px: width / 2 + x1 * scale,
        py: height / 2 + y2 * scale,
        scale,
        z: z2
      };
    }

    let clock = 0;

    function renderLoop() {
      if (!document.getElementById('landing-3d-canvas')) return;
      clock += 0.016;

      if (!isDragging) {
        targetRotY += 0.0045;
      }
      rotY += (targetRotY - rotY) * 0.08;
      rotX += (targetRotX - rotX) * 0.08;

      const isBlue = document.documentElement.getAttribute('data-accent') === 'blue';
      const accentHex = isBlue ? '#2563eb' : '#e11d48';
      const accentRgba = isBlue ? '37, 99, 235' : '225, 29, 72';

      ctx.clearRect(0, 0, width, height);

      if (current3DMode === 'avatar') {
        // Project Avatar Mesh
        const projected = avatarNodes.map((n) => project3D(n.x, n.y, n.z, rotX, rotY));

        // Draw Avatar Wireframe Edges
        ctx.lineWidth = 1.15;
        for (const [a, b] of avatarEdges) {
          const pA = projected[a];
          const pB = projected[b];
          const avgZ = (pA.z + pB.z) / 2;
          const alpha = Math.max(0.1, Math.min(0.75, (200 - avgZ) / 340));
          const isVisor = avatarNodes[a].group === 'visor' && avatarNodes[b].group === 'visor';
          ctx.strokeStyle = isVisor ? `rgba(${accentRgba}, ${Math.min(1, alpha + 0.35)})` : `rgba(156, 163, 175, ${alpha})`;
          ctx.lineWidth = isVisor ? 2.4 : 1.1;
          ctx.beginPath();
          ctx.moveTo(pA.px, pA.py);
          ctx.lineTo(pB.px, pB.py);
          ctx.stroke();
        }

        // Draw Avatar Vertices
        projected.forEach((p, idx) => {
          const isVisor = avatarNodes[idx].group === 'visor';
          ctx.fillStyle = isVisor ? accentHex : 'rgba(243, 244, 246, 0.65)';
          ctx.beginPath();
          ctx.arc(p.px, p.py, isVisor ? 3 * p.scale : 1.7 * p.scale, 0, Math.PI * 2);
          ctx.fill();
        });

        // Draw Orbiting Creator Nodes & Data Beams
        const centerHead = project3D(0, -40, 0, rotX, rotY);
        orbitNodes.forEach((orb, idx) => {
          const angle = orb.baseAngle + clock * 0.7;
          const ox = Math.cos(angle) * orb.radius;
          const oz = Math.sin(angle) * orb.radius;
          const oy = orb.yOffset + Math.sin(clock * 1.5 + idx) * 14;
          const pOrb = project3D(ox, oy, oz, rotX, rotY);

          // Beam to Avatar core
          ctx.strokeStyle = `rgba(${accentRgba}, 0.28)`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(centerHead.px, centerHead.py);
          ctx.lineTo(pOrb.px, pOrb.py);
          ctx.stroke();

          // Traveling data pulse packet along the beam
          const tPulse = (clock * 0.9 + idx * 0.3) % 1;
          const packetX = centerHead.px + (pOrb.px - centerHead.px) * tPulse;
          const packetY = centerHead.py + (pOrb.py - centerHead.py) * tPulse;
          ctx.fillStyle = accentHex;
          ctx.beginPath();
          ctx.arc(packetX, packetY, 2.8, 0, Math.PI * 2);
          ctx.fill();

          // Creator Orbit Node
          ctx.fillStyle = '#17191f';
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pOrb.px, pOrb.py, 7 * pOrb.scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#f3f4f6';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.fillText(orb.handle, pOrb.px + 11, pOrb.py + 4);
        });
      } else if (current3DMode === 'network') {
        const projected = sphereNodes.map((n) => project3D(n.x, n.y, n.z, rotX, rotY));

        for (const [a, b] of sphereEdges) {
          const pA = projected[a];
          const pB = projected[b];
          const alpha = Math.max(0.08, Math.min(0.65, (200 - (pA.z + pB.z) / 2) / 340));
          ctx.strokeStyle = `rgba(${accentRgba}, ${alpha})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pA.px, pA.py);
          ctx.lineTo(pB.px, pB.py);
          ctx.stroke();
        }

        projected.forEach((p, idx) => {
          const hasLabel = Boolean(sphereNodes[idx].label);
          ctx.fillStyle = hasLabel ? accentHex : '#e5e7eb';
          ctx.beginPath();
          ctx.arc(p.px, p.py, (hasLabel ? 5 : 2.5) * p.scale, 0, Math.PI * 2);
          ctx.fill();
          if (hasLabel) {
            ctx.fillStyle = '#f3f4f6';
            ctx.font = '700 11px "JetBrains Mono", monospace';
            ctx.fillText(sphereNodes[idx].label, p.px + 9, p.py + 4);
          }
        });
      } else {
        // 3D Zero-Trust Security Vault Shield Rings
        const rings = [
          { r: 155, tilt: 0.4, label: 'LAYER 1: HELMET CSP & RATE LIMIT' },
          { r: 118, tilt: -0.5, label: 'LAYER 2: JWT HS256 + JTI REVOCATION' },
          { r: 82, tilt: 0.8, label: 'LAYER 3: RFC 7914 SCRYPT + PEPPER' }
        ];
        rings.forEach((ring, rIdx) => {
          const pts = 36;
          ctx.strokeStyle = rIdx === 1 ? accentHex : 'rgba(156, 163, 175, 0.55)';
          ctx.lineWidth = rIdx === 1 ? 2.4 : 1.5;
          ctx.beginPath();
          for (let i = 0; i <= pts; i++) {
            const a = (i / pts) * Math.PI * 2;
            const x = Math.cos(a) * ring.r;
            const z = Math.sin(a) * ring.r;
            const y = Math.sin(a + clock + rIdx) * 28 * ring.tilt;
            const p = project3D(x, y, z, rotX + rIdx * 0.3, rotY + clock * (rIdx % 2 === 0 ? 0.4 : -0.4));
            if (i === 0) ctx.moveTo(p.px, p.py);
            else ctx.lineTo(p.px, p.py);
          }
          ctx.stroke();
        });

        const core = project3D(0, 0, 0, rotX, rotY);
        ctx.fillStyle = accentHex;
        ctx.beginPath();
        ctx.arc(core.px, core.py, 18 + Math.sin(clock * 3) * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      animFrameId = requestAnimationFrame(renderLoop);
    }

    animFrameId = requestAnimationFrame(renderLoop);
  }

  /* ---------------- Global Action Particle & Sound Effect Engine (PulseFX) ---------------- */

  let audioCtx = null;
  function playTactileTone(type = 'like') {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'like') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.11);
      } else if (type === 'follow') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.06);
        osc.frequency.exponentialRampToValueAtTime(990, now + 0.16);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.18);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
      }
    } catch (_) {}
  }

  function ensureFxLayer() {
    let layer = document.getElementById('pulse-fx-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'pulse-fx-layer';
      layer.className = 'fx-layer';
      document.body.appendChild(layer);
    }
    return layer;
  }

  function burst(targetElOrCoords, { type = 'like', label = '+1 ♥', emoji = null } = {}) {
    const layer = ensureFxLayer();
    let cx = window.innerWidth / 2;
    let cy = window.innerHeight / 2;

    if (targetElOrCoords && typeof targetElOrCoords.getBoundingClientRect === 'function') {
      const rect = targetElOrCoords.getBoundingClientRect();
      cx = rect.left + rect.width / 2;
      cy = rect.top + rect.height / 2;
    } else if (targetElOrCoords && typeof targetElOrCoords.x === 'number') {
      cx = targetElOrCoords.x;
      cy = targetElOrCoords.y;
    }

    playTactileTone(type);

    // 1. Expanding Shockwave Ring
    const wave = document.createElement('div');
    wave.className = 'fx-shockwave';
    wave.style.left = `${cx}px`;
    wave.style.top = `${cy}px`;
    if (type === 'follow') wave.style.borderColor = '#10b981';
    else if (type === 'like') wave.style.borderColor = '#e11d48';
    layer.appendChild(wave);
    setTimeout(() => wave.remove(), 600);

    // 2. Floating Action Pill Label
    if (label) {
      const pill = document.createElement('div');
      pill.className = `fx-floating-label fx-${type}`;
      pill.style.left = `${cx}px`;
      pill.style.top = `${cy - 10}px`;
      pill.textContent = label;
      layer.appendChild(pill);
      setTimeout(() => pill.remove(), 960);
    }

    // 3. Radial Physics Particle Burst
    const palettes = {
      like: ['#e11d48', '#fb7185', '#f43f5e', '#ffffff'],
      follow: ['#10b981', '#34d399', '#e11d48', '#f3f4f6'],
      comment: ['#e11d48', '#38bdf8', '#f3f4f6', '#a855f7']
    };
    const colors = palettes[type] || palettes.like;
    const count = 14;

    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'fx-particle';
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = 34 + Math.random() * 44;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist - 14;

      if (emoji || (type === 'like' && i % 3 === 0)) {
        p.textContent = emoji || '♥';
        p.style.fontSize = `${11 + Math.floor(Math.random() * 6)}px`;
        p.style.color = colors[i % colors.length];
      } else {
        const size = 5 + Math.random() * 5;
        p.style.width = `${size}px`;
        p.style.height = `${size}px`;
        p.style.background = colors[i % colors.length];
        p.style.boxShadow = `0 0 8px ${colors[i % colors.length]}`;
      }

      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      p.style.transform = 'translate(-50%, -50%) scale(1)';
      p.style.opacity = '1';
      p.style.transition = 'transform 0.65s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.65s ease-out';
      layer.appendChild(p);

      requestAnimationFrame(() => {
        p.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px)) scale(0.2)`;
        p.style.opacity = '0';
      });

      setTimeout(() => p.remove(), 680);
    }
  }

  window.PulseFX = {
    burst
  };

  window.PulseLanding = {
    renderLandingPage
  };
})();
