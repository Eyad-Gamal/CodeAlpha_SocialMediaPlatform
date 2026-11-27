/* ==========================================================================
   PULSE // SOCIAL — Studio-Grade SPA Client
   - Standalone Split Auth View (#/auth) with Segmented Control & Hero Preview
   - 60-30-10 Charcoal / Slate Gray / Crimson Red (or Cobalt Blue) Theme
   - 3-Column Feed + Real-Time WebSocket WhatsApp/Instagram Live Messenger
   - Interactive Media Lightbox & Smooth Micro-Interactions
   ========================================================================== */

(() => {
  const state = {
    token: localStorage.getItem('codealpha_token') || null,
    currentUser: null,
    route: { name: 'home', params: {} },
    feeds: {}, // keyed by feedKey: { posts, page, hasMore, loading }
    searchQuery: '',
    unreadNotifs: 0,
    unreadMessages: 0,
    conversations: [],
    activePartner: null,
    activeMessages: [],
    replyToMessage: null,
    chatMediaBase64: null,
    accent: localStorage.getItem('pulse_accent') || 'crimson',
    ws: null,
    typingTimer: null
  };

  document.documentElement.setAttribute('data-accent', state.accent);

  const app = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  const toastRoot = document.getElementById('toast-root');

  /* ---------------- Utilities ---------------- */

  function escapeHtml(raw) {
    if (raw === null || raw === undefined) return '';
    const decoded = String(raw)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');

    return decoded
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPostText(raw) {
    const safe = escapeHtml(raw);
    return safe
      .replace(/(#[a-zA-Z0-9_]+)/g, '<span class="hashtag" data-tag="$1">$1</span>')
      .replace(/(@[a-zA-Z0-9_]+)/g, '<a class="hashtag" href="#/user/$1">$1</a>')
      .replace(/href="#\/user\/@/g, 'href="#/user/');
  }

  function initials(name) {
    return String(name || '?')
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  function avatarHtml(user, sizeClass = 'avatar-48') {
    if (!user) return `<div class="avatar ${sizeClass}">?</div>`;
    const name = user.full_name || user.fullName || user.username || '?';
    const url = user.avatar_url || user.avatarUrl || '';
    if (url && !url.includes('dicebear.com')) {
      return `<div class="avatar ${sizeClass}"><img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" loading="lazy"></div>`;
    }
    return `<div class="avatar ${sizeClass}">${escapeHtml(initials(name))}</div>`;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const normalized = String(iso).replace(' ', 'T') + (String(iso).includes('Z') || String(iso).includes('+') ? '' : 'Z');
    const then = new Date(normalized);
    const secs = Math.max(0, (Date.now() - then.getTime()) / 1000);
    if (secs < 60) return 'just now';
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;
    return then.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function toast(message, type = '') {
    if (!toastRoot) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastRoot.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve(null);
      if (file.size > 5 * 1024 * 1024) {
        return reject(new Error('Image must be under 5MB'));
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });
  }

  async function apiRequest(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    const res = await fetch(`/api/v1${path}`, {
      method: options.method || 'GET',
      headers,
      credentials: 'same-origin',
      body:
        options.body instanceof FormData
          ? options.body
          : options.body
          ? JSON.stringify(options.body)
          : undefined
    });

    const data = await res.json().catch(() => ({ success: false, error: 'Invalid response' }));
    if (!res.ok || data.success === false) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const ICONS = {
    pulse: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
    home: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z"/></svg>',
    explore: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    chat: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.5-.7L3 21l1.8-5.2A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    bell: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
    profile: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21a8 8 0 1 0-16 0"/><circle cx="12" cy="7" r="4"/></svg>',
    shield: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.5 12.6 12 20l-7.5-7.4a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.5-.7L3 21l1.8-5.2A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    image: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L6 21"/></svg>',
    send: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    dots: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    logout: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>',
    follow: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>'
  };

  /* ---------------- WebSocket Real-Time Engine ---------------- */

  function connectRealtime() {
    disconnectRealtime();
    if (!state.token) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      const ws = new WebSocket(`${proto}//${location.host}/ws?token=${encodeURIComponent(state.token)}`);
      state.ws = ws;
      ws.onmessage = (evt) => {
        try {
          handleRealtimePayload(JSON.parse(evt.data));
        } catch (_) {}
      };
    } catch (_) {}
  }

  function disconnectRealtime() {
    if (state.ws) {
      try {
        state.ws.close();
      } catch (_) {}
      state.ws = null;
    }
  }

  function handleRealtimePayload(payload) {
    if (!payload || !payload.event) return;
    const { event, data } = payload;

    if (event === 'connected') {
      if (typeof data.unread_notifications === 'number') {
        state.unreadNotifs = data.unread_notifications;
      }
      if (typeof data.unread_messages === 'number') {
        state.unreadMessages = data.unread_messages;
      }
      updateNavBadges();
      refreshConversationsList();
      updateSidebarDms();
    } else if (event === 'notification:new') {
      state.unreadNotifs = data.unread_count || state.unreadNotifs + 1;
      updateNavBadges();
      toast(data.message_text || 'New notification');
      if (state.route.name === 'notifications') renderNotifications();
    } else if (event === 'chat:message') {
      const msg = data.message;
      const sender = data.sender;
      if (state.route.name === 'messages' && state.activePartner && state.activePartner.id === msg.sender_id) {
        state.activeMessages.push(msg);
        renderThreadMessages();

    document.getElementById('mobile-chat-back-btn')?.addEventListener('click', () => {
      document.getElementById('messenger-frame')?.setAttribute('data-mobile-chat-open', 'false');
    });
        apiRequest(`/messages/${msg.sender_id}/read`, { method: 'PUT' }).catch(() => {});
      } else {
        state.unreadMessages += 1;
        updateNavBadges();
        toast(`Message from @${sender?.username || 'user'}: ${msg.content_text || 'Photo'}`);
      }
      refreshConversationsList();
      updateSidebarDms();
    } else if (event === 'chat:typing') {
      if (state.route.name === 'messages' && state.activePartner && state.activePartner.id === data.sender_id) {
        const bar = document.getElementById('thread-typing-bar');
        if (bar) {
          bar.textContent = `@${data.sender?.username || state.activePartner.username} is typing...`;
          bar.hidden = !data.is_typing;
        }
      }
    } else if (event === 'chat:seen') {
      state.activeMessages.forEach((m) => {
        if (m.recipient_id === data.by_user_id) m.status = 'seen';
      });
      if (state.route.name === 'messages') renderThreadMessages();
    } else if (event === 'chat:delivered') {
      state.activeMessages.forEach((m) => {
        if (m.recipient_id === data.recipient_id && m.status === 'sent') m.status = 'delivered';
      });
      if (state.route.name === 'messages') renderThreadMessages();
    } else if (event === 'chat:reaction') {
      const target = state.activeMessages.find((m) => m.id === data.message_id);
      if (target) {
        target.reactions = data.reactions;
        if (state.route.name === 'messages') renderThreadMessages();
      }
    } else if (event === 'chat:unsend') {
      const target = state.activeMessages.find((m) => m.id === data.message_id);
      if (target) {
        target.is_deleted = true;
        target.content_text = 'This message was unsent';
        target.media_url = '';
        target.reactions = {};
        if (state.route.name === 'messages') renderThreadMessages();
      }
    } else if (event === 'presence:update') {
      if (state.route.name === 'messages') refreshConversationsList();
      updateSidebarDms();
    }
  }

  /* ---------------- Routing ---------------- */

  function parseRoute() {
    const hash = location.hash.replace(/^#\/?/, '');
    const pathname = location.pathname.replace(/^\/+/, '');
    const rawPath = hash || pathname;
    const [pathPart] = rawPath.split('?');
    const seg = pathPart.split('/').filter(Boolean);
    if (seg.length === 0) return { name: 'home', params: {} };
    if (seg[0] === 'welcome' || seg[0] === 'landing') return { name: 'welcome', params: {} };
    if (seg[0] === 'explore') return { name: 'explore', params: {} };
    if (seg[0] === 'messages') return { name: 'messages', params: { partner: seg[1] || null } };
    if (seg[0] === 'notifications') return { name: 'notifications', params: {} };
    if (seg[0] === 'admin') return { name: 'admin', params: {} };
    if (seg[0] === 'user' && seg[1]) return { name: 'profile', params: { username: seg[1].toLowerCase() } };
    if (seg[0] === 'auth') return { name: 'auth', params: {} };
    return { name: 'home', params: {} };
  }

  function navigate(path) {
    location.hash = path;
  }

  function requireLogin() {
    if (!state.currentUser) {
      toast('Sign in to interact', 'error');
      navigate('/auth');
      return false;
    }
    return true;
  }

  /* ---------------- Feed Data Loading (O(1) Cursor + Page Support) ---------------- */

  function feedEndpoint(key, page, cursor = null) {
    const qParam = state.searchQuery ? `&q=${encodeURIComponent(state.searchQuery)}` : '';
    const cursorParam = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    if (key === 'home' && !state.searchQuery) return `/posts/feed?page=${page}&limit=10${cursorParam}`;
    if (key === 'explore' || state.searchQuery) return `/posts/explore?page=${page}&limit=10${qParam}${cursorParam}`;
    if (key.startsWith('user:')) {
      const username = key.slice(5);
      return `/posts/explore?page=${page}&limit=10&username=${encodeURIComponent(username)}${cursorParam}`;
    }
    return `/posts/explore?page=${page}&limit=10${cursorParam}`;
  }

  async function loadFeedPage(key, page) {
    const feed = (state.feeds[key] = state.feeds[key] || {
      posts: [],
      page: 0,
      nextCursor: null,
      hasMore: true,
      loading: false
    });
    if (feed.loading || (!feed.hasMore && page > 1)) return;
    feed.loading = true;
    renderFeedTail(key);
    try {
      const cursorToUse = page > 1 ? feed.nextCursor : null;
      const res = await apiRequest(feedEndpoint(key, page, cursorToUse));
      const posts = res.posts || [];
      feed.posts = page === 1 ? posts : feed.posts.concat(posts);
      feed.page = page;
      feed.nextCursor = res.nextCursor || null;
      feed.hasMore = Boolean(res.hasMore);
    } catch (err) {
      if (err.status === 401 && key === 'home') {
        navigate('/auth');
        return;
      }
      toast(err.message || 'Failed to load posts', 'error');
    } finally {
      feed.loading = false;
      renderFeedTail(key);
    }
  }

  function findPost(postId) {
    for (const feed of Object.values(state.feeds)) {
      const found = (feed.posts || []).find((p) => p.id === postId);
      if (found) return found;
    }
    return null;
  }

  /* ---------------- Optimistic UI Actions ---------------- */

  async function toggleLike(postId, triggerBtn = null) {
    if (!requireLogin()) return;
    const post = findPost(postId);
    if (!post) return;

    post.is_liked = !post.is_liked;
    post.likes_count = Math.max(0, (post.likes_count || 0) + (post.is_liked ? 1 : -1));
    patchPostCard(postId);

    if (post.is_liked && window.PulseFX) {
      const btnEl = triggerBtn || document.querySelector(`[data-post-id="${postId}"] .post-action.like`);
      window.PulseFX.burst(btnEl, { type: 'like', label: '+1 ♥' });
    }

    try {
      const res = await apiRequest(`/posts/${postId}/like`, { method: 'POST' });
      post.is_liked = res.is_liked;
      post.likes_count = res.likes_count;
      patchPostCard(postId);
    } catch (err) {
      post.is_liked = !post.is_liked;
      post.likes_count = Math.max(0, (post.likes_count || 0) + (post.is_liked ? 1 : -1));
      patchPostCard(postId);
      toast(err.message || 'Could not update like', 'error');
    }
  }

  function patchPostCard(postId) {
    const post = findPost(postId);
    const card = document.querySelector(`[data-post-id="${postId}"]`);
    if (!post || !card) return;
    const likeBtn = card.querySelector('.post-action.like');
    if (likeBtn) {
      likeBtn.classList.toggle('liked', Boolean(post.is_liked));
      likeBtn.querySelector('.count').textContent = post.likes_count || 0;
    }
    const commentBtn = card.querySelector('.post-action.comment');
    if (commentBtn) {
      commentBtn.querySelector('.count').textContent = post.comments_count || 0;
    }
  }

  async function toggleFollow(userId, btn) {
    if (!requireLogin()) return;
    const wasFollowing = btn.dataset.following === '1';

    btn.dataset.following = wasFollowing ? '0' : '1';
    btn.classList.toggle('following', !wasFollowing);
    btn.textContent = wasFollowing ? 'Follow' : 'Following';

    if (!wasFollowing && window.PulseFX) {
      window.PulseFX.burst(btn, { type: 'follow', label: 'Followed ✓' });
    }

    try {
      const res = await apiRequest(`/users/${userId}/follow`, { method: 'POST' });
      const nowFollowing = Boolean(res.is_following);
      btn.dataset.following = nowFollowing ? '1' : '0';
      btn.classList.toggle('following', nowFollowing);
      btn.textContent = nowFollowing ? 'Following' : 'Follow';
      delete state.feeds.home;
      if (nowFollowing) toast(`Followed @${res.user.username}`, 'success');
    } catch (err) {
      btn.dataset.following = wasFollowing ? '1' : '0';
      btn.classList.toggle('following', wasFollowing);
      btn.textContent = wasFollowing ? 'Following' : 'Follow';
      toast(err.message || 'Could not update follow', 'error');
    }
  }

  async function deletePost(postId) {
    try {
      await apiRequest(`/posts/${postId}`, { method: 'DELETE' });
      for (const feed of Object.values(state.feeds)) {
        feed.posts = (feed.posts || []).filter((p) => p.id !== postId);
      }
      document.querySelector(`[data-post-id="${postId}"]`)?.remove();
      toast('Post deleted', 'success');
    } catch (err) {
      toast(err.message || 'Could not delete post', 'error');
    }
  }

  function openEditPost(postId) {
    const post = findPost(postId);
    if (!post) return;
    const rawContent = String(post.content_text || '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&amp;/g, '&');

    openModal(`
      <div class="modal-title">Edit post</div>
      <div class="modal-field">
        <textarea id="edit-post-text" rows="5" maxlength="2000">${escapeHtml(rawContent)}</textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-outline" data-close-modal>Cancel</button>
        <button type="button" class="btn-primary" id="edit-post-save">Save</button>
      </div>
    `);

    document.getElementById('edit-post-save').addEventListener('click', async () => {
      const content_text = document.getElementById('edit-post-text').value.trim();
      if (!content_text && !post.media_url) return toast('Post cannot be empty', 'error');
      try {
        const res = await apiRequest(`/posts/${postId}`, {
          method: 'PUT',
          body: { content_text }
        });
        post.content_text = res.post.content_text;
        post.updated_at = res.post.updated_at;
        const textEl = document.querySelector(`[data-post-id="${postId}"] .post-text`);
        if (textEl) textEl.innerHTML = formatPostText(post.content_text);
        closeModal();
        toast('Post updated', 'success');
      } catch (err) {
        toast(err.message || 'Could not update post', 'error');
      }
    });
  }

  function openReportPostModal(postId) {
    openModal(`
      <div class="modal-title">Report content</div>
      <div class="modal-field">
        <label>Reason for reporting</label>
        <textarea id="report-reason-text" rows="3" maxlength="300" placeholder="Describe why this post violates community guidelines...">Spam or misleading content</textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-outline" data-close-modal>Cancel</button>
        <button type="button" class="btn-primary" id="report-submit-btn">Submit report</button>
      </div>
    `);
    document.getElementById('report-submit-btn')?.addEventListener('click', async (e) => {
      const reason = document.getElementById('report-reason-text').value.trim();
      try {
        await apiRequest(`/posts/${postId}/report`, {
          method: 'POST',
          body: { reason }
        });
        if (window.PulseFX) {
          window.PulseFX.burst(e.currentTarget, { type: 'follow', label: 'Reported ✓' });
        }
        closeModal();
        toast('Report submitted to platform moderators', 'success');
      } catch (err) {
        toast(err.message || 'Could not submit report', 'error');
      }
    });
  }

  function openImageLightbox(src) {
    if (!src) return;
    modalRoot.innerHTML = `
      <div class="modal-overlay" style="align-items:center">
        <div class="lightbox-modal">
          <img src="${escapeHtml(src)}" alt="Full view">
        </div>
      </div>
    `;
    modalRoot.querySelector('.modal-overlay').addEventListener('click', closeModal);
  }

  /* ---------------- Comments & Nested Replies ---------------- */

  async function toggleComments(postId, sectionEl) {
    if (sectionEl.dataset.open === '1') {
      sectionEl.innerHTML = '';
      sectionEl.dataset.open = '0';
      sectionEl.hidden = true;
      return;
    }
    sectionEl.hidden = false;
    sectionEl.dataset.open = '1';
    sectionEl.innerHTML = '<div class="skel skel-line w70" style="margin:12px 0"></div>';

    await renderCommentsInsideSection(postId, sectionEl);
  }

  async function renderCommentsInsideSection(postId, sectionEl) {
    try {
      const res = await apiRequest(`/posts/${postId}/comments`);
      const post = findPost(postId);
      const comments = res.comments || [];

      sectionEl.innerHTML = `
        <div class="comment-list">
          ${
            comments.length > 0
              ? comments.map((c) => commentTreeHtml(c, postId)).join('')
              : '<div style="color:var(--text-faint);font-size:13px;padding:8px 0">No comments yet. Be the first.</div>'
          }
        </div>
        ${
          state.currentUser
            ? `<form class="comment-form">
                <input type="hidden" name="parent_id" value="">
                <input class="comment-input" maxlength="1000" placeholder="Write a comment..." required>
                <button class="btn-primary" type="submit">Reply</button>
              </form>`
            : ''
        }
      `;

      const form = sectionEl.querySelector('.comment-form');
      if (form) {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const input = form.querySelector('.comment-input');
          const parentInput = form.querySelector('input[name="parent_id"]');
          const submitBtn = form.querySelector('button[type="submit"]');
          const comment_text = input.value.trim();
          const parent_id = parentInput.value || null;
          if (!comment_text) return;
          input.disabled = true;
          if (window.PulseFX && submitBtn) {
            window.PulseFX.burst(submitBtn, { type: 'comment', label: 'Commented ✦' });
          }
          try {
            const addRes = await apiRequest(`/posts/${postId}/comments`, {
              method: 'POST',
              body: { comment_text, parent_id }
            });
            if (post) {
              post.comments_count = addRes.comments_count;
              patchPostCard(postId);
            }
            await renderCommentsInsideSection(postId, sectionEl);
          } catch (err) {
            toast(err.message || 'Could not add comment', 'error');
            input.disabled = false;
          }
        });
      }

      sectionEl.querySelectorAll('[data-reply-comment]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const commentId = btn.dataset.replyComment;
          const username = btn.dataset.replyUsername;
          const input = sectionEl.querySelector('.comment-input');
          const parentInput = sectionEl.querySelector('input[name="parent_id"]');
          if (input && parentInput) {
            parentInput.value = commentId;
            input.placeholder = `Replying to @${username}...`;
            input.focus();
          }
        });
      });

      sectionEl.querySelectorAll('[data-delete-comment]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const commentId = btn.dataset.deleteComment;
          try {
            const delRes = await apiRequest(`/comments/${commentId}`, { method: 'DELETE' });
            if (post) {
              post.comments_count = delRes.comments_count;
              patchPostCard(postId);
            }
            await renderCommentsInsideSection(postId, sectionEl);
          } catch (err) {
            toast(err.message || 'Could not delete comment', 'error');
          }
        });
      });
    } catch (err) {
      sectionEl.innerHTML = '';
      toast(err.message || 'Could not load comments', 'error');
    }
  }

  function commentTreeHtml(c, postId) {
    const me = state.currentUser;
    const author = c.author || {};
    const canDelete = me && (me.role === 'admin' || me.role === 'moderator' || me.id === author.id);
    const repliesHtml = (c.replies || []).map((r) => commentTreeHtml(r, postId)).join('');

    return `
      <div>
        <div class="comment">
          ${avatarHtml(author, 'avatar-36')}
          <div class="comment-body">
            <div class="comment-head">
              <a class="comment-author" href="#/user/${escapeHtml(author.username)}">${escapeHtml(author.full_name)}</a>
              <span class="comment-time">@${escapeHtml(author.username)} · ${timeAgo(c.created_at)}</span>
              <div class="comment-actions-bar">
                ${
                  me
                    ? `<button type="button" class="comment-link-btn" data-reply-comment="${escapeHtml(c.id)}" data-reply-username="${escapeHtml(author.username)}">Reply</button>`
                    : ''
                }
                ${
                  canDelete
                    ? `<button type="button" class="comment-link-btn delete" data-delete-comment="${escapeHtml(c.id)}">Delete</button>`
                    : ''
                }
              </div>
            </div>
            <div class="comment-text">${formatPostText(c.comment_text)}</div>
          </div>
        </div>
        ${repliesHtml ? `<div class="nested-replies">${repliesHtml}</div>` : ''}
      </div>
    `;
  }

  /* ---------------- Composer ---------------- */

  let composerMediaBase64 = null;

  function composerHtml(prefix = 'main') {
    const me = state.currentUser;
    if (!me) return '';
    const firstName = (me.full_name || me.username || '').split(' ')[0];
    return `
      <div class="composer">
        ${avatarHtml(me, 'avatar-48')}
        <div class="composer-body">
          <div class="composer-input-box">
            <textarea id="${prefix}-composer-input" class="composer-input" maxlength="2000" rows="2" placeholder="What's on your mind, ${escapeHtml(firstName)}?"></textarea>
            <div id="${prefix}-composer-preview"></div>
          </div>
          <div class="composer-footer">
            <div class="composer-actions">
              <label class="composer-icon-btn" title="Attach image (PNG, JPEG, WebP)">
                ${ICONS.image}
                <span>Add Photo</span>
                <input type="file" id="${prefix}-composer-media" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
              </label>
            </div>
            <div style="display:flex;align-items:center">
              <span class="composer-count" id="${prefix}-composer-count">0 / 2000</span>
              <button type="button" class="btn-primary" id="${prefix}-composer-submit">Publish</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bindComposer(prefix = 'main') {
    const input = document.getElementById(`${prefix}-composer-input`);
    if (!input) return;
    const count = document.getElementById(`${prefix}-composer-count`);
    const mediaInput = document.getElementById(`${prefix}-composer-media`);
    const preview = document.getElementById(`${prefix}-composer-preview`);
    const submitBtn = document.getElementById(`${prefix}-composer-submit`);

    input.addEventListener('input', () => {
      count.textContent = `${input.value.length} / 2000`;
      count.classList.toggle('over', input.value.length > 2000);
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 260)}px`;
    });

    mediaInput.addEventListener('change', async () => {
      const file = mediaInput.files[0];
      if (!file) return;
      try {
        composerMediaBase64 = await readFileAsBase64(file);
        preview.innerHTML = `
          <div class="composer-preview">
            <img src="${composerMediaBase64}" alt="Upload preview">
            <button type="button" class="composer-preview-remove" id="${prefix}-preview-remove">&#10005;</button>
          </div>
        `;
        document.getElementById(`${prefix}-preview-remove`).addEventListener('click', () => {
          composerMediaBase64 = null;
          mediaInput.value = '';
          preview.innerHTML = '';
        });
      } catch (err) {
        toast(err.message, 'error');
        mediaInput.value = '';
      }
    });

    submitBtn.addEventListener('click', async () => {
      const content_text = input.value.trim();
      if (!content_text && !composerMediaBase64) return;
      submitBtn.disabled = true;
      try {
        const res = await apiRequest('/posts', {
          method: 'POST',
          body: {
            content_text,
            image_base64: composerMediaBase64
          }
        });
        if (state.feeds.home) state.feeds.home.posts.unshift(res.post);
        if (state.feeds.explore) state.feeds.explore.posts.unshift(res.post);
        if (window.PulseFX) {
          window.PulseFX.burst(submitBtn, { type: 'comment', label: 'Published ✦' });
        }
        input.value = '';
        composerMediaBase64 = null;
        preview.innerHTML = '';
        closeModal();
        render();
        toast('Post published', 'success');
      } catch (err) {
        toast(err.message || 'Could not publish post', 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  /* ---------------- Post Cards & Feed Rendering ---------------- */

  function postCardHtml(post) {
    const me = state.currentUser;
    const author = post.author || {};
    const isOwner = me && me.id === author.id;
    const isMod = me && (me.role === 'admin' || me.role === 'moderator');
    const edited = post.updated_at && post.updated_at !== post.created_at;

    return `
      <article class="post-card" data-post-id="${escapeHtml(post.id)}">
        <a href="#/user/${escapeHtml(author.username)}">${avatarHtml(author, 'avatar-48')}</a>
        <div class="post-main">
          <div class="post-head">
            <a class="post-author" href="#/user/${escapeHtml(author.username)}">
              <span>${escapeHtml(author.full_name)}</span>
              ${author.is_online ? '<span class="status-dot" title="Online"></span>' : ''}
            </a>
            ${author.role && author.role !== 'member' ? `<span class="role-tag ${escapeHtml(author.role)}">${escapeHtml(author.role)}</span>` : ''}
            <span class="post-handle">@${escapeHtml(author.username)}</span>
            <span class="post-time">· ${timeAgo(post.created_at)}</span>
            ${edited ? '<span class="post-edited">(edited)</span>' : ''}
            ${
              me
                ? `<div class="post-menu-wrap">
                    <button type="button" class="post-menu-btn" data-menu-for="${escapeHtml(post.id)}">${ICONS.dots}</button>
                    <div class="post-menu" hidden>
                      ${isOwner ? `<button type="button" data-edit-post="${escapeHtml(post.id)}">Edit post</button>` : ''}
                      ${!isOwner ? `<button type="button" data-report-post="${escapeHtml(post.id)}">Report post</button>` : ''}
                      ${
                        isOwner || isMod
                          ? `<button type="button" class="danger" data-delete-post="${escapeHtml(post.id)}">${isMod && !isOwner ? 'Remove (Moderation)' : 'Delete post'}</button>`
                          : ''
                      }
                    </div>
                  </div>`
                : ''
            }
          </div>
          ${post.content_text ? `<div class="post-text">${formatPostText(post.content_text)}</div>` : ''}
          ${
            post.media_url
              ? `<div class="post-media" data-lightbox-src="${escapeHtml(post.media_url)}">
                  <img src="${escapeHtml(post.media_url)}" alt="Post media" loading="lazy">
                </div>`
              : ''
          }
          <div class="post-actions">
            <button type="button" class="post-action like ${post.is_liked ? 'liked' : ''}" data-like-for="${escapeHtml(post.id)}">
              ${ICONS.heart}
              <span class="count">${post.likes_count || 0}</span>
            </button>
            <button type="button" class="post-action comment" data-comments-for="${escapeHtml(post.id)}">
              ${ICONS.comment}
              <span class="count">${post.comments_count || 0}</span>
            </button>
            ${
              me && !isOwner
                ? `<a class="post-action" href="#/messages/${escapeHtml(author.username)}" title="Direct Message">
                    ${ICONS.chat}
                    <span>Message</span>
                  </a>`
                : ''
            }
          </div>
          <div class="comments-section" data-comments-section="${escapeHtml(post.id)}" data-open="0" hidden></div>
        </div>
      </article>
    `;
  }

  function skeletonPostsHtml(n = 3) {
    let out = '';
    for (let i = 0; i < n; i++) {
      out += `
        <div class="skeleton-post">
          <div class="skel skel-avatar"></div>
          <div class="skel-lines">
            <div class="skel skel-line w40"></div>
            <div class="skel skel-line w90"></div>
            <div class="skel skel-line w70"></div>
            ${i === 0 ? '<div class="skel skel-media"></div>' : ''}
          </div>
        </div>
      `;
    }
    return out;
  }

  function feedContainerHtml() {
    return `
      <div id="feed-list">${skeletonPostsHtml(3)}</div>
      <div id="feed-tail"></div>
      <div class="sentinel" id="feed-sentinel"></div>
    `;
  }

  function renderFeedTail(key) {
    const tail = document.getElementById('feed-tail');
    if (!tail || !key) return;
    const feed = state.feeds[key];
    if (!feed) return;

    if (feed.loading && feed.posts.length > 0) {
      tail.innerHTML = skeletonPostsHtml(1);
      return;
    }

    const list = document.getElementById('feed-list');
    if (list && !feed.loading) {
      if (feed.posts.length === 0) {
        list.innerHTML = `
          <div class="empty-state">
            <div class="empty-title">Nothing here yet</div>
            <p>${key === 'home' ? 'Follow people from Explore to fill your personalized timeline.' : 'No posts match this view yet.'}</p>
          </div>
        `;
      } else {
        list.innerHTML = feed.posts.map(postCardHtml).join('');
        bindPostCards(list);
      }
    }

    tail.innerHTML = feed.hasMore
      ? `<div class="load-more-wrap"><button type="button" class="btn-outline" id="load-more-btn">Load more posts</button></div>`
      : feed.posts.length > 0
      ? `<div class="empty-state" style="padding:24px"><p>You're all caught up.</p></div>`
      : '';

    document.getElementById('load-more-btn')?.addEventListener('click', () => loadFeedPage(key, feed.page + 1));
  }

  function bindPostCards(root) {
    root.querySelectorAll('[data-like-for]').forEach((btn) => {
      btn.addEventListener('click', () => toggleLike(btn.dataset.likeFor, btn));
    });
    root.querySelectorAll('[data-comments-for]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const section = document.querySelector(`[data-comments-section="${btn.dataset.commentsFor}"]`);
        if (section) toggleComments(btn.dataset.commentsFor, section);
      });
    });
    root.querySelectorAll('[data-menu-for]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = btn.parentElement.querySelector('.post-menu');
        document.querySelectorAll('.post-menu').forEach((m) => {
          if (m !== menu) m.hidden = true;
        });
        menu.hidden = !menu.hidden;
      });
    });
    root.querySelectorAll('[data-delete-post]').forEach((btn) => {
      btn.addEventListener('click', () => deletePost(btn.dataset.deletePost));
    });
    root.querySelectorAll('[data-edit-post]').forEach((btn) => {
      btn.addEventListener('click', () => openEditPost(btn.dataset.editPost));
    });
    root.querySelectorAll('[data-report-post]').forEach((btn) => {
      btn.addEventListener('click', () => openReportPostModal(btn.dataset.reportPost));
    });
    root.querySelectorAll('[data-lightbox-src]').forEach((el) => {
      el.addEventListener('click', () => openImageLightbox(el.dataset.lightboxSrc));
    });
    root.querySelectorAll('.hashtag[data-tag]').forEach((el) => {
      el.addEventListener('click', () => {
        state.searchQuery = el.dataset.tag;
        delete state.feeds.explore;
        navigate('/explore');
      });
    });
  }

  document.addEventListener('click', () => {
    document.querySelectorAll('.post-menu').forEach((m) => {
      m.hidden = true;
    });
  });

  let scrollObserver = null;
  function observeSentinel(key) {
    if (scrollObserver) scrollObserver.disconnect();
    const sentinel = document.getElementById('feed-sentinel');
    if (!sentinel) return;
    scrollObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          const feed = state.feeds[key];
          if (feed && feed.hasMore && !feed.loading && feed.posts.length > 0) {
            loadFeedPage(key, feed.page + 1);
          }
        }
      },
      { rootMargin: '500px' }
    );
    scrollObserver.observe(sentinel);
  }

  /* ---------------- Primary Views ---------------- */

  async function renderHome() {
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <div class="view-title">Home Feed</div>
        </div>
      </div>
      <div class="feed-tabs">
        <button type="button" class="feed-tab active">Following</button>
        <button type="button" class="feed-tab" id="tab-explore">Explore Public</button>
      </div>
      ${state.currentUser ? composerHtml('main') : ''}
      ${feedContainerHtml()}
    `;
    document.getElementById('tab-explore').addEventListener('click', () => navigate('/explore'));
    bindComposer('main');
    const key = 'home';
    const feed = state.feeds[key];
    if (feed && feed.posts.length > 0) {
      renderFeedTail(key);
    } else {
      await loadFeedPage(key, 1);
    }
    observeSentinel(key);
  }

  async function renderExplore() {
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <div class="view-title">Explore</div>
          ${state.searchQuery ? `<span class="view-subtitle">· Filtered by "${escapeHtml(state.searchQuery)}"</span>` : ''}
        </div>
        ${state.searchQuery ? `<button type="button" class="btn-outline" id="clear-search-btn">Clear filter</button>` : ''}
      </div>
      <div class="feed-tabs">
        <button type="button" class="feed-tab" id="tab-home">Following</button>
        <button type="button" class="feed-tab active">Explore Public</button>
      </div>
      ${
        state.currentUser
          ? ''
          : '<div class="guest-banner">You are browsing public posts as a guest. <a href="#/auth">Sign in</a> to like, comment, follow, and chat.</div>'
      }
      ${feedContainerHtml()}
    `;
    document.getElementById('tab-home')?.addEventListener('click', () => navigate('/'));
    document.getElementById('clear-search-btn')?.addEventListener('click', () => {
      state.searchQuery = '';
      delete state.feeds.explore;
      renderExplore();
    });

    const key = 'explore';
    const feed = state.feeds[key];
    if (feed && feed.posts.length > 0) {
      renderFeedTail(key);
    } else {
      await loadFeedPage(key, 1);
    }
    observeSentinel(key);
  }

  /* ---------------- WhatsApp / Instagram Direct Live Chat View ---------------- */

  async function renderMessages(initialPartnerParam = null) {
    if (!requireLogin()) return;
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <div class="view-title">Direct Messages</div>
          <span class="view-subtitle">· Live WebSocket Messenger</span>
        </div>
      </div>
      <div class="messenger-frame" id="messenger-frame" data-mobile-chat-open="false">
        <div class="messenger-list-col">
          <div class="messenger-search-bar">
            <input type="search" id="conv-filter-input" placeholder="Search conversations..." autocomplete="off">
          </div>
          <div class="messenger-conv-scroll" id="conv-list-slot"></div>
        </div>
        <div class="messenger-thread-col" id="thread-col-slot">
          <div class="empty-state" style="margin:auto">
            <div class="empty-title">Your Messages</div>
            <p>Select a conversation on the left to chat in real time with read receipts, reactions, replies, and photo sharing.</p>
          </div>
        </div>
      </div>
    `;

    document.getElementById('conv-filter-input')?.addEventListener('input', (e) => {
      renderConversationRows(e.target.value);
    });

    await refreshConversationsList();

    const isMobileScreen = window.innerWidth <= 740;
    if (initialPartnerParam) {
      await openChatPartner(initialPartnerParam, true);
    } else if (state.activePartner && !isMobileScreen) {
      await openChatPartner(state.activePartner.id, false);
    } else if (state.conversations.length > 0 && !isMobileScreen) {
      await openChatPartner(state.conversations[0].partner.id, false);
    }
  }

  async function refreshConversationsList() {
    if (!state.currentUser) return;
    try {
      const res = await apiRequest('/messages/conversations');
      state.conversations = res.conversations || [];
      state.unreadMessages = res.total_unread || 0;
      updateNavBadges();
      renderConversationRows(document.getElementById('conv-filter-input')?.value || '');
    } catch (_) {}
  }

  function renderConversationRows(query = '') {
    const slot = document.getElementById('conv-list-slot');
    if (!slot) return;
    const q = query.trim().toLowerCase();
    const list = state.conversations.filter((c) => {
      if (!q) return true;
      return (
        c.partner.username.toLowerCase().includes(q) ||
        c.partner.full_name.toLowerCase().includes(q)
      );
    });

    if (list.length === 0) {
      slot.innerHTML = '<div class="sidebar-foot" style="padding:20px;text-align:center">No conversations found.</div>';
      return;
    }

    slot.innerHTML = list
      .map((c) => {
        const p = c.partner;
        const last = c.last_message;
        const isActive = state.activePartner && state.activePartner.id === p.id;
        const isMeLast = last && last.sender_id === state.currentUser?.id;
        const prefix = isMeLast ? 'You: ' : '';
        const snippet = last ? `${prefix}${last.content_text || 'Sent a photo'}` : 'Start a conversation';

        return `
          <button type="button" class="conv-row ${isActive ? 'active' : ''}" data-open-conv="${escapeHtml(p.id)}">
            ${avatarHtml(p, 'avatar-40')}
            <div class="conv-meta">
              <div class="conv-top">
                <span class="conv-title">
                  <span>${escapeHtml(p.full_name)}</span>
                  ${p.is_online ? '<span class="status-dot" title="Online"></span>' : ''}
                </span>
                ${
                  c.unread_count > 0
                    ? `<span class="nav-badge">${c.unread_count}</span>`
                    : `<span class="conv-time">${last ? timeAgo(last.created_at) : ''}</span>`
                }
              </div>
              <div class="conv-snippet" style="${c.unread_count > 0 ? 'color:var(--text);font-weight:700;' : ''}">${escapeHtml(snippet)}</div>
            </div>
          </button>
        `;
      })
      .join('');

    slot.querySelectorAll('[data-open-conv]').forEach((btn) => {
      btn.addEventListener('click', () => openChatPartner(btn.dataset.openConv, true));
    });
  }

  async function openChatPartner(partnerIdOrUsername, openMobilePane = true) {
    try {
      const res = await apiRequest(`/messages/${encodeURIComponent(partnerIdOrUsername)}`);
      state.activePartner = res.partner;
      state.activeMessages = res.messages || [];
      state.replyToMessage = null;
      state.chatMediaBase64 = null;

      const frame = document.getElementById('messenger-frame');
      if (frame && openMobilePane) {
        frame.setAttribute('data-mobile-chat-open', 'true');
      }

      renderConversationRows(document.getElementById('conv-filter-input')?.value || '');
      mountActiveThreadUI();
      refreshConversationsList();
    } catch (err) {
      toast(err.message || 'Could not open conversation', 'error');
    }
  }

  function mountActiveThreadUI() {
    const slot = document.getElementById('thread-col-slot');
    const p = state.activePartner;
    if (!slot || !p) return;

    slot.innerHTML = `
      <div class="thread-top-bar">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <button type="button" class="back-btn mobile-chat-back-btn" id="mobile-chat-back-btn" title="Back to conversations">
            ${ICONS.back}
          </button>
          <a class="thread-partner-link" href="#/user/${escapeHtml(p.username)}">
            ${avatarHtml(p, 'avatar-40')}
            <div style="min-width:0">
              <div class="thread-partner-name">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.full_name)}</span>
                ${p.is_online ? '<span class="status-dot"></span>' : ''}
              </div>
              <div class="thread-partner-status">
                @${escapeHtml(p.username)} · ${p.is_online ? 'Active now' : `Last seen ${timeAgo(p.last_seen_at)}`}
              </div>
            </div>
          </a>
        </div>
        <a class="btn-outline" href="#/user/${escapeHtml(p.username)}">Profile</a>
      </div>

      <div class="thread-messages-box" id="thread-messages-box"></div>
      <div class="thread-typing-bar" id="thread-typing-bar" hidden></div>

      <div class="thread-aux-bar" id="thread-reply-bar" hidden>
        <div>
          <strong id="thread-reply-author">Replying</strong>
          <div id="thread-reply-text" style="color:var(--text-dim);font-size:12px"></div>
        </div>
        <button type="button" class="btn-outline" id="thread-cancel-reply" style="padding:4px 10px">Cancel</button>
      </div>

      <div class="thread-aux-bar" id="thread-media-bar" hidden>
        <img id="thread-media-img" src="" alt="Attachment">
        <button type="button" class="btn-outline" id="thread-cancel-media" style="padding:4px 10px">Remove</button>
      </div>

      <form class="thread-input-form" id="thread-send-form">
        <label class="composer-icon-btn" title="Attach image">
          ${ICONS.image}
          <input type="file" id="thread-file-input" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
        </label>
        <input type="text" id="thread-text-input" placeholder="Write a message to @${escapeHtml(p.username)}..." maxlength="2000" autocomplete="off">
        <button type="submit" class="btn-primary">
          <span>Send</span>
          ${ICONS.send}
        </button>
      </form>
    `;

    renderThreadMessages();

    document.getElementById('mobile-chat-back-btn')?.addEventListener('click', () => {
      document.getElementById('messenger-frame')?.setAttribute('data-mobile-chat-open', 'false');
    });

    const textInput = document.getElementById('thread-text-input');
    textInput.addEventListener('input', () => {
      if (state.ws && state.ws.readyState === 1) {
        state.ws.send(
          JSON.stringify({
            event: 'chat:typing',
            data: { recipient_id: p.id, is_typing: textInput.value.length > 0 }
          })
        );
      }
      clearTimeout(state.typingTimer);
      state.typingTimer = setTimeout(() => {
        if (state.ws && state.ws.readyState === 1) {
          state.ws.send(JSON.stringify({ event: 'chat:typing', data: { recipient_id: p.id, is_typing: false } }));
        }
      }, 1800);
    });

    document.getElementById('thread-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        state.chatMediaBase64 = await readFileAsBase64(file);
        document.getElementById('thread-media-img').src = state.chatMediaBase64;
        document.getElementById('thread-media-bar').hidden = false;
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('thread-cancel-media').addEventListener('click', () => {
      state.chatMediaBase64 = null;
      document.getElementById('thread-media-bar').hidden = true;
    });

    document.getElementById('thread-cancel-reply').addEventListener('click', () => {
      state.replyToMessage = null;
      document.getElementById('thread-reply-bar').hidden = true;
    });

    document.getElementById('thread-send-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const content_text = textInput.value.trim();
      if (!content_text && !state.chatMediaBase64) return;
      try {
        const res = await apiRequest(`/messages/${p.id}`, {
          method: 'POST',
          body: {
            content_text,
            image_base64: state.chatMediaBase64,
            reply_to_id: state.replyToMessage ? state.replyToMessage.id : null
          }
        });
        textInput.value = '';
        state.chatMediaBase64 = null;
        state.replyToMessage = null;
        document.getElementById('thread-media-bar').hidden = true;
        document.getElementById('thread-reply-bar').hidden = true;
        state.activeMessages.push(res.message);
        renderThreadMessages();

    document.getElementById('mobile-chat-back-btn')?.addEventListener('click', () => {
      document.getElementById('messenger-frame')?.setAttribute('data-mobile-chat-open', 'false');
    });
        refreshConversationsList();
      } catch (err) {
        toast(err.message || 'Failed to send message', 'error');
      }
    });
  }

  function renderThreadMessages() {
    const box = document.getElementById('thread-messages-box');
    if (!box) return;
    if (state.activeMessages.length === 0) {
      box.innerHTML = `<div class="empty-state" style="margin:auto"><p>No messages with @${escapeHtml(state.activePartner?.username || '')} yet. Say hello!</p></div>`;
      return;
    }

    const messagesHtml = state.activeMessages
      .map((m) => {
        const isOut = m.sender_id === state.currentUser?.id;
        const reactions = Object.entries(m.reactions || {});
        const reactionsHtml = reactions
          .map(
            ([emoji, list]) =>
              `<button type="button" class="msg-reaction-chip" data-react-msg="${escapeHtml(m.id)}" data-emoji="${emoji}">${emoji} ${list.length}</button>`
          )
          .join('');

        let ticksHtml = '';
        if (isOut) {
          if (m.status === 'seen') {
            ticksHtml = '<span class="msg-ticks seen">✓✓</span><span>Seen</span>';
          } else if (m.status === 'delivered') {
            ticksHtml = '<span class="msg-ticks">✓✓</span>';
          } else {
            ticksHtml = '<span class="msg-ticks">✓</span>';
          }
        }

        return `
          <div class="msg-group ${isOut ? 'outgoing' : 'incoming'}">
            <div class="msg-bubble ${m.is_deleted ? 'unsent' : ''}">
              ${
                m.reply_to
                  ? `<div class="msg-reply-quote">
                      <strong>@${escapeHtml(m.reply_to.username)}</strong>
                      <div>${escapeHtml(m.reply_to.content_text || 'Photo')}</div>
                    </div>`
                  : ''
              }
              ${m.content_text ? `<div>${escapeHtml(m.content_text)}</div>` : ''}
              ${
                m.media_url
                  ? `<div class="msg-photo" data-lightbox-src="${escapeHtml(m.media_url)}">
                      <img src="${escapeHtml(m.media_url)}" alt="Chat image">
                    </div>`
                  : ''
              }
            </div>

            ${reactionsHtml ? `<div class="msg-reactions-row">${reactionsHtml}</div>` : ''}

            ${
              !m.is_deleted
                ? `<div class="msg-toolbar">
                    <button type="button" class="msg-tool-btn" data-react-msg="${escapeHtml(m.id)}" data-emoji="❤️">❤️</button>
                    <button type="button" class="msg-tool-btn" data-react-msg="${escapeHtml(m.id)}" data-emoji="🔥">🔥</button>
                    <button type="button" class="msg-tool-btn" data-react-msg="${escapeHtml(m.id)}" data-emoji="👍">👍</button>
                    <button type="button" class="msg-tool-btn" data-reply-msg="${escapeHtml(m.id)}">Reply</button>
                    ${isOut ? `<button type="button" class="msg-tool-btn" data-unsend-msg="${escapeHtml(m.id)}">Unsend</button>` : ''}
                  </div>`
                : ''
            }

            <div class="msg-foot">
              <span>${timeAgo(m.created_at)}</span>
              ${ticksHtml}
            </div>
          </div>
        `;
      })
      .join('');

    box.innerHTML = `<div class="chat-date-pill">Direct Encrypted Session</div>${messagesHtml}`;
    box.scrollTop = box.scrollHeight;

    box.querySelectorAll('[data-lightbox-src]').forEach((el) => {
      el.addEventListener('click', () => openImageLightbox(el.dataset.lightboxSrc));
    });

    box.querySelectorAll('[data-react-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (window.PulseFX) {
          window.PulseFX.burst(btn, { type: 'like', label: btn.dataset.emoji, emoji: btn.dataset.emoji });
        }
        try {
          const res = await apiRequest(`/messages/${btn.dataset.reactMsg}/react`, {
            method: 'POST',
            body: { emoji: btn.dataset.emoji }
          });
          const target = state.activeMessages.find((x) => x.id === btn.dataset.reactMsg);
          if (target) target.reactions = res.reactions;
          renderThreadMessages();

    document.getElementById('mobile-chat-back-btn')?.addEventListener('click', () => {
      document.getElementById('messenger-frame')?.setAttribute('data-mobile-chat-open', 'false');
    });
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    box.querySelectorAll('[data-reply-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = state.activeMessages.find((x) => x.id === btn.dataset.replyMsg);
        if (!target) return;
        state.replyToMessage = target;
        document.getElementById('thread-reply-author').textContent =
          target.sender_id === state.currentUser?.id
            ? 'Replying to yourself'
            : `Replying to @${state.activePartner?.username}`;
        document.getElementById('thread-reply-text').textContent = target.content_text || 'Photo';
        document.getElementById('thread-reply-bar').hidden = false;
        document.getElementById('thread-text-input')?.focus();
      });
    });

    box.querySelectorAll('[data-unsend-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/messages/${btn.dataset.unsendMsg}`, { method: 'DELETE' });
          const target = state.activeMessages.find((x) => x.id === btn.dataset.unsendMsg);
          if (target) {
            target.is_deleted = true;
            target.content_text = 'This message was unsent';
            target.media_url = '';
          }
          renderThreadMessages();

    document.getElementById('mobile-chat-back-btn')?.addEventListener('click', () => {
      document.getElementById('messenger-frame')?.setAttribute('data-mobile-chat-open', 'false');
    });
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  /* ---------------- Notifications View ---------------- */

  async function renderNotifications() {
    if (!requireLogin()) return;
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <div class="view-title">Notifications</div>
        </div>
        <button type="button" class="mark-read-btn" id="mark-all-read">Mark all read</button>
      </div>
      <div id="notif-list">${skeletonPostsHtml(2)}</div>
    `;

    document.getElementById('mark-all-read').addEventListener('click', async () => {
      try {
        await apiRequest('/notifications/read', { method: 'PUT' });
        state.unreadNotifs = 0;
        updateNavBadges();
        renderNotifications();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    try {
      const res = await apiRequest('/notifications?limit=30');
      state.unreadNotifs = res.unread_count || 0;
      updateNavBadges();

      const list = document.getElementById('notif-list');
      const notifications = res.grouped_notifications || res.notifications || [];
      if (notifications.length === 0) {
        list.innerHTML = `
          <div class="empty-state">
            <div class="empty-title">No notifications yet</div>
            <p>When people follow you, message you, or interact with your posts, it shows up here.</p>
          </div>
        `;
        return;
      }

      list.innerHTML = notifications
        .map((n) => {
          const isAggregated = n.actors_count && n.actors_count > 1;
          const verb = isAggregated
            ? n.aggregated_text
            : n.type === 'like'
            ? 'liked your post'
            : n.type === 'comment'
            ? 'commented on your post'
            : n.type === 'message'
            ? `sent you a message: "${n.message_text.replace(/^@[a-zA-Z0-9_]+\s+sent you a message:\s*/i, '')}"`
            : 'started following you';
          const targetHref =
            n.type === 'message'
              ? `#/messages/${escapeHtml(n.sender.username)}`
              : `#/user/${escapeHtml(n.sender.username)}`;
          const iconSvg =
            n.type === 'like'
              ? ICONS.heart
              : n.type === 'comment'
              ? ICONS.comment
              : n.type === 'message'
              ? ICONS.chat
              : ICONS.follow;
          return `
            <a class="notif ${n.is_read ? '' : 'unread'}" href="${targetHref}">
              <div class="notif-icon ${escapeHtml(n.type)}">
                ${iconSvg}
              </div>
              <div style="flex:1;min-width:0">
                <div class="notif-text">
                  ${
                    isAggregated
                      ? `<b>${escapeHtml(verb)}</b>`
                      : `<b>${escapeHtml(n.sender.full_name)}</b> (@${escapeHtml(n.sender.username)}) ${escapeHtml(verb)}.`
                  }
                </div>
                <div class="notif-time">${timeAgo(n.created_at)}</div>
              </div>
              ${n.is_read ? '' : '<div class="notif-dot"></div>'}
            </a>
          `;
        })
        .join('');
    } catch (err) {
      toast(err.message || 'Could not load notifications', 'error');
    }
  }

  /* ---------------- Profile View ---------------- */

  async function renderProfile(username) {
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" id="profile-back-btn">${ICONS.back}</button>
          <div>
            <div class="view-title" id="profile-title">Profile</div>
          </div>
        </div>
      </div>
      <div id="profile-head-slot">${skeletonPostsHtml(1)}</div>
      ${feedContainerHtml()}
    `;

    document.getElementById('profile-back-btn').addEventListener('click', () => history.back());

    let profile;
    try {
      const res = await apiRequest(`/users/${encodeURIComponent(username)}`);
      profile = res.user;
    } catch (_) {
      document.getElementById('profile-head-slot').innerHTML = `
        <div class="empty-state">
          <div class="empty-title">User not found</div>
          <p>@${escapeHtml(username)} does not exist.</p>
        </div>
      `;
      document.getElementById('feed-list').innerHTML = '';
      return;
    }

    document.getElementById('profile-title').textContent = profile.full_name;
    const me = state.currentUser;
    const isOwn = me && me.id === profile.id;
    const isMod = me && (me.role === 'admin' || me.role === 'moderator');
    const joined = new Date(String(profile.created_at).replace(' ', 'T') + 'Z').toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric'
    });

    document.getElementById('profile-head-slot').innerHTML = `
      <div class="profile-cover">
        ${profile.cover_url ? `<img src="${escapeHtml(profile.cover_url)}" alt="Cover">` : '<div class="profile-cover-pattern"></div>'}
      </div>
      <div class="profile-head">
        <div class="profile-avatar-row">
          ${avatarHtml(profile, 'avatar-88')}
          <div class="profile-actions-group">
            ${
              isOwn
                ? '<button type="button" class="btn-outline" id="edit-profile-btn">Edit profile</button>'
                : me
                ? `
                  <a class="btn-outline" href="#/messages/${escapeHtml(profile.username)}">Message</a>
                  <button type="button" class="btn-follow ${profile.is_following ? 'following' : ''}" data-following="${profile.is_following ? '1' : '0'}" id="profile-follow-btn">
                    ${profile.is_following ? 'Following' : 'Follow'}
                  </button>
                `
                : '<a class="btn-follow" href="#/auth">Follow</a>'
            }
            ${
              isMod && !isOwn && profile.role !== 'admin'
                ? `<button type="button" class="btn-danger-outline" id="ban-btn">${profile.is_banned ? 'Unban' : 'Ban user'}</button>`
                : ''
            }
          </div>
        </div>
        <div class="profile-name">
          <span>${escapeHtml(profile.full_name)}</span>
          ${profile.is_online ? '<span class="status-dot" title="Online"></span>' : ''}
          ${profile.role !== 'member' ? `<span class="role-tag ${escapeHtml(profile.role)}">${escapeHtml(profile.role)}</span>` : ''}
        </div>
        <div class="profile-handle">@${escapeHtml(profile.username)}</div>
        ${profile.bio ? `<div class="profile-bio">${formatPostText(profile.bio)}</div>` : ''}
        <div class="profile-joined">Joined ${joined}</div>
        <div class="profile-stats">
          <span class="profile-stat-pill"><b>${profile.posts_count || 0}</b>Posts</span>
          <button type="button" class="profile-stat-pill" id="show-followers"><b>${profile.followers_count || 0}</b>Followers</button>
          <button type="button" class="profile-stat-pill" id="show-following"><b>${profile.following_count || 0}</b>Following</button>
        </div>
      </div>
      ${profile.is_banned ? '<div class="banned-banner">This account is suspended.</div>' : ''}
    `;

    document.getElementById('profile-follow-btn')?.addEventListener('click', (e) => toggleFollow(profile.id, e.currentTarget));
    document.getElementById('edit-profile-btn')?.addEventListener('click', () => openEditProfile(profile));
    document.getElementById('ban-btn')?.addEventListener('click', async () => {
      try {
        const res = await apiRequest(`/admin/users/${profile.id}/ban`, { method: 'POST' });
        toast(res.message, 'success');
        renderProfile(username);
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('show-followers')?.addEventListener('click', () => openFollowList(username, 'followers'));
    document.getElementById('show-following')?.addEventListener('click', () => openFollowList(username, 'following'));

    const key = `user:${username}`;
    delete state.feeds[key];
    await loadFeedPage(key, 1);
    observeSentinel(key);
  }

  function openEditProfile(profile) {
    const rawBio = String(profile.bio || '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&amp;/g, '&');

    openModal(`
      <div class="modal-title">Edit profile</div>
      <form id="edit-profile-form">
        <div class="modal-field">
          <label>Full name</label>
          <input name="full_name" maxlength="80" value="${escapeHtml(profile.full_name)}" required>
        </div>
        <div class="modal-field">
          <label>Bio</label>
          <textarea name="bio" rows="3" maxlength="300" placeholder="Tell the world who you are...">${escapeHtml(rawBio)}</textarea>
        </div>
        <div class="modal-field">
          <label>Avatar & cover (PNG/JPEG/WebP, magic-byte verified)</label>
          <div class="upload-row">
            <label class="upload-slot" id="avatar-slot">Avatar image<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" hidden></label>
            <label class="upload-slot" id="cover-slot">Cover image<input type="file" name="cover" accept="image/jpeg,image/png,image/webp" hidden></label>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-outline" data-close-modal>Cancel</button>
          <button type="submit" class="btn-primary">Save changes</button>
        </div>
      </form>
    `);

    ['avatar', 'cover'].forEach((field) => {
      const input = document.querySelector(`#edit-profile-form input[name="${field}"]`);
      const slot = document.getElementById(`${field}-slot`);
      input.addEventListener('change', () => {
        const file = input.files[0];
        slot.classList.toggle('has-file', Boolean(file));
        slot.firstChild.textContent = file ? file.name : `${field === 'avatar' ? 'Avatar' : 'Cover'} image`;
      });
    });

    document.getElementById('edit-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formEl = e.currentTarget;
      const full_name = formEl.elements.full_name.value.trim();
      const bio = formEl.elements.bio.value.trim();
      const avatarFile = formEl.elements.avatar.files[0];
      const coverFile = formEl.elements.cover.files[0];

      try {
        const payload = { full_name, bio };
        if (avatarFile) payload.avatar_base64 = await readFileAsBase64(avatarFile);
        if (coverFile) payload.cover_base64 = await readFileAsBase64(coverFile);

        const res = await apiRequest('/users/profile', { method: 'PUT', body: payload });
        state.currentUser = { ...state.currentUser, ...res.user };
        closeModal();
        toast('Profile updated', 'success');
        render();
      } catch (err) {
        toast(err.message || 'Could not update profile', 'error');
      }
    });
  }

  async function openFollowList(username, relation) {
    openModal(`
      <div class="modal-title">${relation === 'followers' ? 'Followers' : 'Following'}</div>
      <div id="follow-list">${skeletonPostsHtml(1)}</div>
    `);
    try {
      const res = await apiRequest(`/users/${encodeURIComponent(username)}/${relation}`);
      const users = res[relation] || [];
      const list = document.getElementById('follow-list');
      if (users.length === 0) {
        list.innerHTML = '<div style="color:var(--text-faint);padding:16px 0">Nobody here yet.</div>';
        return;
      }
      list.innerHTML = users
        .map(
          (u) => `
          <div class="suggestion">
            <a href="#/user/${escapeHtml(u.username)}" data-close-modal>${avatarHtml(u, 'avatar-40')}</a>
            <div class="suggestion-info">
              <a class="suggestion-name" href="#/user/${escapeHtml(u.username)}" data-close-modal>${escapeHtml(u.full_name)}</a>
              <div class="suggestion-handle">@${escapeHtml(u.username)}</div>
            </div>
            ${
              state.currentUser && state.currentUser.id !== u.id
                ? `<button type="button" class="btn-follow ${u.is_following ? 'following' : ''}" data-following="${u.is_following ? '1' : '0'}" data-follow-id="${escapeHtml(u.id)}">${u.is_following ? 'Following' : 'Follow'}</button>`
                : ''
            }
          </div>
        `
        )
        .join('');
      list.querySelectorAll('[data-close-modal]').forEach((a) => a.addEventListener('click', closeModal));
      list.querySelectorAll('[data-follow-id]').forEach((btn) => {
        btn.addEventListener('click', () => toggleFollow(btn.dataset.followId, btn));
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  /* ---------------- Moderation, Observability, Reports & Backup View ---------------- */

  async function renderAdmin() {
    if (!requireLogin()) return;
    const center = document.getElementById('col-center');
    center.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <div class="view-title">Moderation, Telemetry & Backups</div>
        </div>
        <button type="button" class="btn-primary" id="admin-backup-btn">Verify & Run DB Backup</button>
      </div>
      <div id="admin-slot">${skeletonPostsHtml(2)}</div>
    `;

    document.getElementById('admin-backup-btn')?.addEventListener('click', async (e) => {
      try {
        const res = await apiRequest('/admin/backup', { method: 'POST' });
        if (window.PulseFX) {
          window.PulseFX.burst(e.currentTarget, { type: 'follow', label: 'Backup Verified ✓' });
        }
        toast(`${res.message} (${res.backup.backupFileName})`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    try {
      const res = await apiRequest('/admin/overview');
      const s = res.stats;
      const t = res.telemetry || {};
      const c = res.cache_metrics || {};
      const q = res.queue_metrics || {};
      const reports = res.reports || [];
      const slot = document.getElementById('admin-slot');

      slot.innerHTML = `
        <div class="admin-section">
          <div class="sidebar-title" style="padding:0 0 10px">Live Production Telemetry & Cache-Aside</div>
          <div class="admin-metrics">
            <div class="admin-metric-card"><b>${t.latencyMs?.p95 || 0} ms</b><span>HTTP p95 Latency</span></div>
            <div class="admin-metric-card"><b>${c.hitRatePercent || 0}%</b><span>Cache-Aside Hit Rate (${c.hits || 0} hits)</span></div>
            <div class="admin-metric-card"><b>${q.completed || 0} / ${q.dlqStoredCount || 0}</b><span>Queue Completed / DLQ</span></div>
            <div class="admin-metric-card"><b>${s.total_users}</b><span>Registered Users</span></div>
            <div class="admin-metric-card"><b>${s.total_posts}</b><span>Published Posts</span></div>
            <div class="admin-metric-card"><b>${s.open_reports || 0}</b><span>Open Content Reports</span></div>
          </div>

          <div class="sidebar-title" style="padding:8px 0 10px">Community Content Reports Queue</div>
          ${
            reports.length === 0
              ? '<div style="color:var(--text-faint);font-size:13px;margin-bottom:18px">No community reports submitted yet.</div>'
              : `<div style="margin-bottom:22px">
                  ${reports
                    .map(
                      (r) => `
                    <div class="suggestion" style="padding:10px 0;border-bottom:1px solid var(--border-soft)">
                      <div class="suggestion-info">
                        <div class="suggestion-name">
                          <span class="role-tag ${r.status === 'open' ? 'admin' : ''}">${escapeHtml(r.status)}</span>
                          <span>${escapeHtml(r.target_type.toUpperCase())} reported by @${escapeHtml(r.reporter_username)}</span>
                        </div>
                        <div class="suggestion-handle">Reason: ${escapeHtml(r.reason)}</div>
                      </div>
                      ${
                        r.status === 'open'
                          ? `<div style="display:flex;gap:6px">
                              <button type="button" class="btn-outline" data-resolve-report="${escapeHtml(r.id)}" data-report-status="resolved">Resolve</button>
                              <button type="button" class="btn-outline" data-resolve-report="${escapeHtml(r.id)}" data-report-status="dismissed">Dismiss</button>
                            </div>`
                          : ''
                      }
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }

          <div class="sidebar-title" style="padding:0 0 10px">Accounts & Graduated Moderation Sanctions</div>
          ${res.users
            .map(
              (u) => `
            <div class="suggestion" style="padding:12px 0;border-bottom:1px solid var(--border-soft);flex-wrap:wrap">
              <a href="#/user/${escapeHtml(u.username)}">${avatarHtml(u, 'avatar-36')}</a>
              <div class="suggestion-info">
                <a class="suggestion-name" href="#/user/${escapeHtml(u.username)}">
                  ${escapeHtml(u.full_name)}
                  ${u.role !== 'member' ? `<span class="role-tag ${escapeHtml(u.role)}">${escapeHtml(u.role)}</span>` : ''}
                </a>
                <div class="suggestion-handle">
                  @${escapeHtml(u.username)} · Warnings: <b>${u.warnings_count || 0}</b>
                  ${u.muted_until && new Date(u.muted_until) > new Date() ? ' · <span style="color:#f59e0b">Muted 24h</span>' : ''}
                  ${u.is_banned ? ' · <span style="color:var(--danger)">Suspended</span>' : ''}
                </div>
              </div>
              ${
                u.id !== state.currentUser.id
                  ? `<div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn-outline" style="padding:5px 10px;font-size:12px" data-sanction-user="${escapeHtml(u.id)}" data-sanction-action="warn">Warn</button>
                      <button type="button" class="btn-outline" style="padding:5px 10px;font-size:12px" data-sanction-user="${escapeHtml(u.id)}" data-sanction-action="mute">Mute 24h</button>
                      <button type="button" class="${u.is_banned ? 'btn-outline' : 'btn-danger-outline'}" style="padding:5px 10px;font-size:12px" data-sanction-user="${escapeHtml(u.id)}" data-sanction-action="${u.is_banned ? 'clear' : 'ban'}">${u.is_banned ? 'Clear / Reinstate' : 'Suspend'}</button>
                    </div>`
                  : ''
              }
            </div>
          `
            )
            .join('')}
        </div>
      `;

      slot.querySelectorAll('[data-sanction-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const sRes = await apiRequest(`/admin/users/${btn.dataset.sanctionUser}/sanction`, {
              method: 'POST',
              body: { action: btn.dataset.sanctionAction }
            });
            toast(sRes.message, 'success');
            renderAdmin();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });

      slot.querySelectorAll('[data-resolve-report]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const rRes = await apiRequest(`/admin/reports/${btn.dataset.resolveReport}`, {
              method: 'PUT',
              body: { status: btn.dataset.reportStatus }
            });
            toast(rRes.message, 'success');
            renderAdmin();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  /* ---------------- Right Sidebar ---------------- */

  async function renderSidebar() {
    const right = document.getElementById('col-right');
    if (!right) return;

    const searchHtml = `
      <div class="sidebar-search-box">
        <svg class="sidebar-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" id="sidebar-search-input" placeholder="Search posts or #topics..." value="${escapeHtml(state.searchQuery)}">
      </div>
    `;

    if (!state.currentUser) {
      right.innerHTML = `
        ${searchHtml}
        <div class="sidebar-card">
          <div class="sidebar-title-row"><div class="sidebar-title">New to PULSE?</div></div>
          <div class="sidebar-foot" style="border-top:none">Create an account to post, like, comment, follow people, and chat live in real time.</div>
          <div style="padding:0 16px 16px"><a class="btn-primary" style="display:flex;width:100%" href="#/auth">Sign in / Join PULSE</a></div>
        </div>
      `;
      bindSidebarSearch();
      return;
    }

    right.innerHTML = `
      ${searchHtml}
      <div class="sidebar-card">
        <div class="sidebar-title-row"><div class="sidebar-title">Who to follow</div></div>
        <div id="suggestions-list">
          ${'<div class="suggestion"><div class="skel skel-avatar" style="width:40px;height:40px"></div><div class="skel-lines"><div class="skel skel-line w70"></div><div class="skel skel-line w40"></div></div></div>'.repeat(3)}
        </div>
      </div>

      <div class="sidebar-card">
        <div class="sidebar-title-row">
          <div class="sidebar-title">Direct Messages</div>
          <a href="#/messages" style="font-size:12px;color:var(--accent);font-weight:700">Inbox &rarr;</a>
        </div>
        <div id="sidebar-dm-list"></div>
        <div class="sidebar-foot">PULSE // SOCIAL · 60-30-10 Design · CodeAlpha Task 2</div>
      </div>
    `;

    bindSidebarSearch();
    updateSidebarDms();

    try {
      const res = await apiRequest('/users/suggestions?limit=6');
      const users = res.users || [];
      const list = document.getElementById('suggestions-list');

      if (list) {
        const unfollowed = users.filter((u) => !u.is_following).slice(0, 4);
        const displayList = unfollowed.length > 0 ? unfollowed : users.slice(0, 4);
        list.innerHTML = displayList
          .map(
            (u) => `
            <div class="suggestion">
              <a href="#/user/${escapeHtml(u.username)}">${avatarHtml(u, 'avatar-40')}</a>
              <div class="suggestion-info">
                <a class="suggestion-name" href="#/user/${escapeHtml(u.username)}">${escapeHtml(u.full_name)}</a>
                <div class="suggestion-handle">@${escapeHtml(u.username)} · ${u.followers_count} followers</div>
              </div>
              <button type="button" class="btn-follow ${u.is_following ? 'following' : ''}" data-following="${u.is_following ? '1' : '0'}" data-follow-id="${escapeHtml(u.id)}">
                ${u.is_following ? 'Following' : 'Follow'}
              </button>
            </div>
          `
          )
          .join('');

        list.querySelectorAll('[data-follow-id]').forEach((btn) => {
          btn.addEventListener('click', () => toggleFollow(btn.dataset.followId, btn));
        });
      }
    } catch (_) {}
  }

  async function updateSidebarDms() {
    if (!state.currentUser) return;
    try {
      const convRes = await apiRequest('/messages/conversations');
      state.conversations = convRes.conversations || [];
      state.unreadMessages = convRes.total_unread || 0;
      updateNavBadges();

      const dmList = document.getElementById('sidebar-dm-list');
      if (!dmList) return;

      if (state.conversations.length === 0) {
        dmList.innerHTML = '<div class="sidebar-foot">No conversations yet.</div>';
        return;
      }

      dmList.innerHTML = state.conversations
        .slice(0, 5)
        .map((c) => {
          const u = c.partner;
          const last = c.last_message;
          const snippet = last
            ? `${last.sender_id === state.currentUser?.id ? 'You: ' : ''}${last.content_text || 'Sent a photo'}`
            : u.is_online
            ? 'Active now'
            : 'Start a chat';

          return `
            <a class="suggestion" href="#/messages/${escapeHtml(u.username)}">
              ${avatarHtml(u, 'avatar-36')}
              <div class="suggestion-info">
                <div class="suggestion-name">
                  <span>${escapeHtml(u.full_name)}</span>
                  ${u.is_online ? '<span class="status-dot"></span>' : ''}
                </div>
                <div class="suggestion-handle" style="${c.unread_count > 0 ? 'color:var(--text);font-weight:700;' : ''}">${escapeHtml(snippet)}</div>
              </div>
              ${
                c.unread_count > 0
                  ? `<span class="nav-badge">${c.unread_count}</span>`
                  : `<span style="color:var(--text-faint)">${ICONS.chat}</span>`
              }
            </a>
          `;
        })
        .join('');
    } catch (_) {}
  }

  function bindSidebarSearch() {
    const inp = document.getElementById('sidebar-search-input');
    if (!inp) return;
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        state.searchQuery = inp.value.trim();
        delete state.feeds.explore;
        navigate('/explore');
      }
    });
  }

  /* ---------------- Shell ---------------- */

  function updateNavBadges() {
    const notifBadge = document.getElementById('nav-notif-badge');
    if (notifBadge) {
      notifBadge.style.display = state.unreadNotifs > 0 ? 'inline-flex' : 'none';
      notifBadge.textContent = state.unreadNotifs > 9 ? '9+' : String(state.unreadNotifs);
    }
    const msgBadge = document.getElementById('nav-msg-badge');
    if (msgBadge) {
      msgBadge.style.display = state.unreadMessages > 0 ? 'inline-flex' : 'none';
      msgBadge.textContent = state.unreadMessages > 9 ? '9+' : String(state.unreadMessages);
    }
  }

  function shellHtml() {
    const me = state.currentUser;
    const r = state.route.name;
    const isMod = me && (me.role === 'admin' || me.role === 'moderator');
    const isWide = r === 'messages';

    return `
      <div class="mobile-top-bar">
        <a class="nav-logo" href="#/">
          <span class="nav-logo-mark">${ICONS.pulse}</span>
          <div>PULSE<span>//</span>SOCIAL</div>
        </a>
        <div class="mobile-top-actions">
          <div class="accent-switcher" style="display:flex">
            <button type="button" class="accent-dot-btn crimson ${state.accent === 'crimson' ? 'active' : ''}" data-set-accent="crimson" aria-label="Crimson"></button>
            <button type="button" class="accent-dot-btn blue ${state.accent === 'blue' ? 'active' : ''}" data-set-accent="blue" aria-label="Blue"></button>
          </div>
          ${
            me
              ? `<button type="button" class="btn-primary" id="mobile-post-btn" style="padding:6px 12px;font-size:12.5px">+ Post</button>
                 <button type="button" class="nav-logout" id="mobile-logout-btn" title="Sign out" style="padding:6px">${ICONS.logout}</button>`
              : `<a class="btn-primary" href="#/auth" style="padding:6px 12px;font-size:12.5px">Sign in</a>`
          }
        </div>
      </div>
      <div class="shell ${isWide ? 'shell-wide' : ''}">
        <nav class="shell-col-left">
          <div class="nav-top-row">
            <a class="nav-logo" href="#/">
              <span class="nav-logo-mark">${ICONS.pulse}</span>
              <div>PULSE<span>//</span>SOCIAL</div>
            </a>
            <div class="accent-switcher" title="Switch 10% Accent Color (Crimson Red / Cobalt Blue)">
              <button type="button" class="accent-dot-btn crimson ${state.accent === 'crimson' ? 'active' : ''}" data-set-accent="crimson" aria-label="Crimson Red Accent"></button>
              <button type="button" class="accent-dot-btn blue ${state.accent === 'blue' ? 'active' : ''}" data-set-accent="blue" aria-label="Cobalt Blue Accent"></button>
            </div>
          </div>

          <div class="nav-links-group">
            <a class="nav-item ${r === 'home' ? 'active' : ''}" href="#/">${ICONS.home}<span class="nav-label">Home</span></a>
            <a class="nav-item ${r === 'explore' ? 'active' : ''}" href="#/explore">${ICONS.explore}<span class="nav-label">Explore</span></a>
            ${
              me
                ? `<a class="nav-item ${r === 'messages' ? 'active' : ''}" href="#/messages">
                    ${ICONS.chat}
                    <span class="nav-label">Messages</span>
                    <span class="nav-badge" id="nav-msg-badge" style="display:none"></span>
                  </a>
                  <a class="nav-item ${r === 'notifications' ? 'active' : ''}" href="#/notifications">
                    ${ICONS.bell}
                    <span class="nav-label">Notifications</span>
                    <span class="nav-badge" id="nav-notif-badge" style="display:none"></span>
                  </a>
                  <a class="nav-item ${r === 'profile' ? 'active' : ''}" href="#/user/${escapeHtml(me.username)}">
                    ${ICONS.profile}
                    <span class="nav-label">Profile</span>
                  </a>
                  ${
                    isMod
                      ? `<a class="nav-item ${r === 'admin' ? 'active' : ''}" href="#/admin">
                          ${ICONS.shield}
                          <span class="nav-label">Moderation</span>
                        </a>`
                      : ''
                  }`
                : `<a class="nav-item" href="#/auth">${ICONS.profile}<span class="nav-label">Sign in</span></a>`
            }
          </div>

          ${me ? `<button type="button" class="nav-post-btn" id="nav-post-btn"><span>New Post</span></button>` : ''}

          ${
            me
              ? `<div class="nav-user">
                  ${avatarHtml(me, 'avatar-40')}
                  <div class="nav-user-info">
                    <div class="nav-user-name">${escapeHtml(me.full_name)}</div>
                    <div class="nav-user-handle">@${escapeHtml(me.username)}${isMod ? ` · ${escapeHtml(me.role)}` : ''}</div>
                  </div>
                  <button type="button" class="nav-logout" id="logout-btn" title="Sign out">${ICONS.logout}</button>
                </div>`
              : ''
          }
        </nav>
        <main class="shell-col-center" id="col-center"></main>
        ${isWide ? '' : '<aside class="shell-col-right" id="col-right"></aside>'}
      </div>
    `;
  }

  /* ---------------- Standalone Split Auth View ---------------- */

  let authMode = 'login';

  function renderAuth() {
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-hero">
          <div class="auth-brand-badge">
            ${ICONS.pulse}
            <div>PULSE<span>//</span>SOCIAL</div>
          </div>
          <h1>Your people.<br>Your <em>pulse</em>.</h1>
          <p>Post updates with high-res media, follow the people who matter, chat live in real time, and watch your personalized feed come alive.</p>
          <div class="auth-hero-feats">
            <div class="auth-feat"><span class="auth-feat-icon">&#10003;</span>Personalized home timeline from your social graph</div>
            <div class="auth-feat"><span class="auth-feat-icon">&#10003;</span>Instant, optimistic likes and nested comment threads</div>
            <div class="auth-feat"><span class="auth-feat-icon">&#10003;</span>Real-time WhatsApp & Instagram style live messenger</div>
            <div class="auth-feat"><span class="auth-feat-icon">&#10003;</span>RFC 7914 Scrypt+Pepper & revocable JWT security</div>
          </div>

          <div class="auth-showcase-card">
            <div class="auth-showcase-head">
              <div class="avatar avatar-36">EG</div>
              <div>
                <div style="font-weight:700;font-size:13.5px">Eyad Gamal <span class="status-dot" style="margin-left:4px"></span></div>
                <div style="color:var(--text-faint);font-size:11.5px">@eyadgamal · CodeAlpha Task 2</div>
              </div>
            </div>
            <div class="auth-showcase-quote">
              "60-30-10 charcoal & slate hierarchy with real-time WebSocket delivery receipts, optimistic likes, and zero-trust API security."
            </div>
          </div>
        </div>

        <div class="auth-panel">
          <div class="auth-card">
            <div class="mobile-auth-brand">
              <span class="nav-logo-mark">${ICONS.pulse}</span>
              <div>PULSE<span>//</span>SOCIAL</div>
            </div>
            <div class="auth-mode-tabs">
              <button type="button" class="auth-mode-tab ${authMode === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
              <button type="button" class="auth-mode-tab ${authMode === 'register' ? 'active' : ''}" data-auth-tab="register">Create Account</button>
            </div>

            <h2>${authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <div class="auth-sub">${authMode === 'login' ? 'Sign in with your username or email.' : 'Join the conversation in seconds.'}</div>
            <div id="auth-error" hidden></div>
            <form id="auth-form">
              ${
                authMode === 'register'
                  ? `<div class="auth-field"><label>Full name</label><input name="full_name" required maxlength="80" placeholder="Eyad Gamal"></div>
                     <div class="auth-field"><label>Username</label><input name="username" required maxlength="24" placeholder="eyadgamal"></div>
                     <div class="auth-field"><label>Email</label><input name="email" type="email" required placeholder="you@example.com"></div>`
                  : `<div class="auth-field"><label>Username or email</label><input name="identifier" id="auth-identifier-input" required placeholder="eyadgamal"></div>`
              }
              <div class="auth-field">
                <label>Password</label>
                <input name="password" id="auth-password-input" type="password" required placeholder="${authMode === 'register' ? '8+ chars, upper, lower, digit, symbol' : '••••••••'}">
              </div>
              <button class="btn-primary auth-submit" type="submit">${authMode === 'login' ? 'Sign in to PULSE' : 'Create account'}</button>
            </form>

            <div class="auth-demo">
              <div class="auth-demo-header">
                <b>INSTANT DEMO SIGN-IN</b>
                <span>1-Click Access</span>
              </div>
              <div class="demo-user-pills">
                <button type="button" class="demo-pill-btn" data-demo-login="eyadgamal" data-demo-pass="Password123">@eyadgamal</button>
                <button type="button" class="demo-pill-btn" data-demo-login="salma" data-demo-pass="Password123">@salma</button>
                <button type="button" class="demo-pill-btn" data-demo-login="omar" data-demo-pass="Password123">@omar</button>
                <button type="button" class="demo-pill-btn" data-demo-login="mariam" data-demo-pass="Password123">@mariam</button>
                <button type="button" class="demo-pill-btn" data-demo-login="youssef" data-demo-pass="Password123">@youssef</button>
                <button type="button" class="demo-pill-btn" data-demo-login="farah" data-demo-pass="Password123">@farah</button>
                <button type="button" class="demo-pill-btn" data-demo-login="admin" data-demo-pass="AdminPass123">@admin (Mod)</button>
              </div>
            </div>

            <div class="auth-guest-row" style="display:flex;justify-content:center;gap:18px">
              <button type="button" id="auth-landing-btn">&larr; 3D Landing Page</button>
              <button type="button" id="auth-guest-btn">Continue as guest &rarr;</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        authMode = btn.dataset.authTab;
        renderAuth();
      });
    });

    document.getElementById('auth-landing-btn')?.addEventListener('click', () => {
      navigate('/welcome');
    });

    document.getElementById('auth-guest-btn').addEventListener('click', () => {
      navigate('/explore');
    });

    document.querySelectorAll('[data-demo-login]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const identifier = btn.dataset.demoLogin;
        const password = btn.dataset.demoPass;
        try {
          const res = await apiRequest('/auth/login', {
            method: 'POST',
            body: { identifier, password }
          });
          state.token = res.token;
          localStorage.setItem('codealpha_token', res.token);
          state.currentUser = res.user;
          state.unreadNotifs = res.user.unread_notifications || 0;
          state.unreadMessages = res.user.unread_messages || 0;
          state.feeds = {};
          connectRealtime();
          toast(
            state.unreadMessages > 0
              ? `Welcome back, ${res.user.full_name.split(' ')[0]} · You have ${state.unreadMessages} unread message(s)`
              : `Welcome back, ${res.user.full_name.split(' ')[0]}`,
            'success'
          );
          navigate('/');
          render();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const errBox = document.getElementById('auth-error');
      errBox.hidden = true;
      const submitBtn = e.target.querySelector('.auth-submit');
      submitBtn.disabled = true;

      const payload = Object.fromEntries(form.entries());
      try {
        const res = await apiRequest(`/auth/${authMode === 'login' ? 'login' : 'register'}`, {
          method: 'POST',
          body: payload
        });
        state.token = res.token;
        localStorage.setItem('codealpha_token', res.token);
        state.currentUser = res.user;
        state.unreadNotifs = res.user.unread_notifications || 0;
        state.unreadMessages = res.user.unread_messages || 0;
        state.feeds = {};
        connectRealtime();
        toast(
          state.unreadMessages > 0
            ? `Welcome back, ${res.user.full_name.split(' ')[0]} · You have ${state.unreadMessages} unread message(s)`
            : `Welcome${authMode === 'register' ? '' : ' back'}, ${res.user.full_name.split(' ')[0]}`,
          'success'
        );
        navigate('/');
        render();
      } catch (err) {
        errBox.hidden = false;
        errBox.className = 'auth-error';
        errBox.textContent = err.message || 'Authentication failed';
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  /* ---------------- Modal ---------------- */

  function openModal(html) {
    modalRoot.innerHTML = `
      <div class="modal-overlay">
        <div class="modal">${html}</div>
      </div>
    `;
    const overlay = modalRoot.querySelector('.modal-overlay');
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    modalRoot.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
  }

  function closeModal() {
    modalRoot.innerHTML = '';
  }

  function openComposerModal() {
    openModal(`<div class="modal-title">Create new post</div>${composerHtml('modal')}`);
    bindComposer('modal');
    document.getElementById('modal-composer-input')?.focus();
  }

  async function logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (_) {}
    localStorage.removeItem('codealpha_token');
    state.token = null;
    state.currentUser = null;
    state.feeds = {};
    state.unreadNotifs = 0;
    state.unreadMessages = 0;
    disconnectRealtime();
    navigate('/auth');
    render();
  }

  /* ---------------- Render Orchestrator ---------------- */

  async function render() {
    state.route = parseRoute();

    if (state.route.name === 'welcome') {
      if (window.PulseLanding) {
        window.PulseLanding.renderLandingPage(app, {
          onQuickLogin: async (identifier, password) => {
            try {
              const res = await apiRequest('/auth/login', {
                method: 'POST',
                body: { identifier, password }
              });
              state.token = res.token;
              localStorage.setItem('codealpha_token', res.token);
              state.currentUser = res.user;
              state.unreadNotifs = res.user.unread_notifications || 0;
              state.unreadMessages = res.user.unread_messages || 0;
              state.feeds = {};
              connectRealtime();
              toast(
                state.unreadMessages > 0
                  ? `Welcome back, ${res.user.full_name.split(' ')[0]} · You have ${state.unreadMessages} unread message(s)`
                  : `Welcome back, ${res.user.full_name.split(' ')[0]}`,
                'success'
              );
              navigate('/');
            } catch (err) {
              toast(err.message, 'error');
            }
          }
        });
        return;
      }
    }

    if (state.route.name === 'auth') {
      if (state.currentUser) {
        navigate('/');
        return;
      }
      renderAuth();
      return;
    }

    if (state.route.name === 'home' && !state.currentUser) {
      navigate('/welcome');
      return;
    }

    app.innerHTML = shellHtml();
    updateNavBadges();

    document.querySelectorAll('[data-set-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.accent = btn.dataset.setAccent;
        localStorage.setItem('pulse_accent', state.accent);
        document.documentElement.setAttribute('data-accent', state.accent);
        document.querySelectorAll('[data-set-accent]').forEach((b) => {
          b.classList.toggle('active', b.dataset.setAccent === state.accent);
        });
      });
    });

    document.getElementById('logout-btn')?.addEventListener('click', logout);
    document.getElementById('mobile-logout-btn')?.addEventListener('click', logout);
    document.getElementById('nav-post-btn')?.addEventListener('click', openComposerModal);
    document.getElementById('mobile-post-btn')?.addEventListener('click', openComposerModal);

    if (state.route.name !== 'messages') {
      renderSidebar();
    }

    if (state.route.name === 'home') {
      await renderHome();
    } else if (state.route.name === 'explore') {
      await renderExplore();
    } else if (state.route.name === 'messages') {
      await renderMessages(state.route.params.partner);
    } else if (state.route.name === 'notifications') {
      await renderNotifications();
    } else if (state.route.name === 'profile') {
      await renderProfile(state.route.params.username);
    } else if (state.route.name === 'admin') {
      await renderAdmin();
    }
  }

  /* ---------------- Boot ---------------- */

  async function boot() {
    if (state.token) {
      try {
        const res = await apiRequest('/auth/me');
        state.currentUser = res.user;
        state.unreadNotifs = res.user.unread_notifications || 0;
        state.unreadMessages = res.user.unread_messages || 0;
        connectRealtime();
      } catch (_) {
        localStorage.removeItem('codealpha_token');
        state.token = null;
        state.currentUser = null;
      }
    }

    window.addEventListener('hashchange', render);
    await render();
  }

  boot();
})();
