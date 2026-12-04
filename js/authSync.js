/**
 * SSC CGL MasterPrep — User Authentication & Cloud Sync Engine (js/authSync.js)
 * Manages persistent user profiles, cross-device synchronization,
 * auto-resume banners, and cross-tab real-time state sync.
 */

const UserAuth = (function() {
  let currentActiveTab = 'profile'; // 'profile' | 'login' | 'register' | 'sync'
  let syncStatus = 'synced'; // 'synced' | 'syncing' | 'offline'

  function init() {
    setupEventListeners();
    updateUI();
    checkAndShowResumeBanner();

    // Listen to DB changes and user switch events
    DB.on('change', () => {
      updateUI();
      checkAndShowResumeBanner(false);
    });

    DB.on('userSwitch', (newUser) => {
      updateUI();
      App.refreshAllData();
      checkAndShowResumeBanner(true);
      App.showToast(`Switched account to ${newUser.name || newUser.username}! Progress restored.`, 'success');
    });

    // Cross-tab real-time sync via Storage API
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.startsWith('ssc_cgl_')) {
        DB.init().then(() => {
          App.refreshAllData();
          updateUI();
        });
      }
    });

    // Auto-save on page close / refresh
    window.addEventListener('beforeunload', () => {
      // Practice and Quiz engines auto-save on change; ensure flush
      const u = DB.getCurrentUser();
      if (u) {
        localStorage.setItem(`ssc_cgl_u_${u.id}_last_active`, String(Date.now()));
      }
    });
  }

  function setupEventListeners() {
    // Topbar user account button
    const topbarUserBtn = document.getElementById('topbarUserBtn');
    if (topbarUserBtn) {
      topbarUserBtn.onclick = () => openAuthModal('profile');
    }

    // Sidebar user profile widget
    const sidebarWidget = document.getElementById('userProfileWidget');
    if (sidebarWidget) {
      sidebarWidget.onclick = () => openAuthModal('profile');
      sidebarWidget.style.cursor = 'pointer';
    }
  }

  function updateUI() {
    const user = DB.getCurrentUser();
    const streak = DB.getStreakInfo();

    // 1. Sidebar Profile Widget
    const sName = document.getElementById('sidebarUserName');
    const sStreak = document.getElementById('streakDisplay');
    const sAvatar = document.getElementById('sidebarUserAvatar');
    const sSyncIcon = document.getElementById('sidebarSyncIcon');

    if (sName) sName.textContent = user.name || user.username || 'Aspirant Mode';
    if (sStreak) sStreak.innerHTML = `<i class="fa-solid fa-fire text-warning"></i> ${streak.count} Day Streak`;
    if (sAvatar) {
      sAvatar.innerHTML = `<i class="fa-solid ${user.avatar || 'fa-user-shield'}"></i>`;
    }
    if (sSyncIcon) {
      sSyncIcon.className = syncStatus === 'synced' ? 'fa-solid fa-cloud text-success' : 'fa-solid fa-cloud-arrow-up text-warning';
      sSyncIcon.title = syncStatus === 'synced' ? 'Persistent data saved & synced' : 'Syncing...';
    }

    // 2. Topbar Account Button
    const tName = document.getElementById('topbarUserName');
    if (tName) {
      const shortName = (user.name || user.username || 'Account').split(' ')[0];
      tName.textContent = shortName;
    }

    // 3. Dynamic Resume Practice Button in Topbar
    const resumeBtn = document.getElementById('headerResumePracticeBtn');
    if (resumeBtn) {
      const activeQuiz = DB.getActiveQuizSession();
      const activePrac = DB.getActivePracticeSession();

      if (activeQuiz && activeQuiz.questions && activeQuiz.questions.length > 0) {
        resumeBtn.innerHTML = `<i class="fa-solid fa-circle-play"></i> Resume Mock (${activeQuiz.currentIndex + 1}/${activeQuiz.totalCount})`;
        resumeBtn.onclick = () => QuizEngine.resumeActiveQuiz();
        resumeBtn.style.display = 'inline-flex';
      } else if (activePrac && activePrac.chapter) {
        resumeBtn.innerHTML = `<i class="fa-solid fa-play"></i> Resume: ${activePrac.chapter.slice(0, 14)} (Q${(activePrac.currentQIndex || 0) + 1})`;
        resumeBtn.onclick = () => PracticeEngine.resumeActivePractice();
        resumeBtn.style.display = 'inline-flex';
      } else {
        resumeBtn.innerHTML = `<i class="fa-solid fa-play"></i> Resume Practice`;
        resumeBtn.onclick = () => PracticeEngine.resumeActivePractice();
      }
    }
  }

  // Auto-Resume Notification Banner
  function checkAndShowResumeBanner(forceShow = false) {
    const banner = document.getElementById('resumeAlertBanner');
    if (!banner) return;

    const activeQuiz = DB.getActiveQuizSession();
    const activePrac = DB.getActivePracticeSession();
    const user = DB.getCurrentUser();

    if (activeQuiz && activeQuiz.questions && activeQuiz.questions.length > 0) {
      const answeredCount = Object.keys(activeQuiz.userAnswers || {}).length;
      document.getElementById('resumeBannerTitle').textContent = `Unfinished ${activeQuiz.title}`;
      document.getElementById('resumeBannerSubtitle').textContent = 
        `Welcome back, ${user.name || 'Aspirant'}! You answered ${answeredCount} of ${activeQuiz.totalCount} questions. Timer: ${Math.floor((activeQuiz.secondsRemaining || 0) / 60)}m left.`;
      
      const actionBtn = document.getElementById('resumeBannerActionBtn');
      if (actionBtn) {
        actionBtn.innerHTML = `<i class="fa-solid fa-play"></i> Resume Test`;
        actionBtn.onclick = () => {
          dismissResumeBanner();
          QuizEngine.resumeActiveQuiz();
        };
      }
      banner.style.display = 'flex';
      return;
    }

    if (activePrac && activePrac.chapter && (activePrac.currentQIndex > 0 || Object.keys(activePrac.answeredMap || {}).length > 0)) {
      const qNum = (activePrac.currentQIndex || 0) + 1;
      const solvedCount = Object.keys(activePrac.answeredMap || {}).length;
      document.getElementById('resumeBannerTitle').textContent = `Continue Preparation — ${activePrac.subject}: ${activePrac.chapter}`;
      document.getElementById('resumeBannerSubtitle').textContent = 
        `Welcome back, ${user.name || 'Aspirant'}! You were on Question ${qNum} of ${activePrac.totalQuestions || 'Pool'} (${solvedCount} solved, ${activePrac.accuracy || 0}% accuracy).`;
      
      const actionBtn = document.getElementById('resumeBannerActionBtn');
      if (actionBtn) {
        actionBtn.innerHTML = `<i class="fa-solid fa-play"></i> Resume Exactly Where Left Off`;
        actionBtn.onclick = () => {
          dismissResumeBanner();
          PracticeEngine.resumeActivePractice();
        };
      }
      banner.style.display = 'flex';
      return;
    }

    banner.style.display = 'none';
  }

  function dismissResumeBanner() {
    const banner = document.getElementById('resumeAlertBanner');
    if (banner) banner.style.display = 'none';
  }

  // User Auth & Cloud Sync Modal
  function openAuthModal(tab = 'profile') {
    currentActiveTab = tab;
    renderAuthModal(tab);
    const modal = document.getElementById('userAuthModal');
    if (modal) modal.style.display = 'flex';
  }

  function closeAuthModal() {
    const modal = document.getElementById('userAuthModal');
    if (modal) modal.style.display = 'none';
  }

  function renderAuthModal(tabName) {
    currentActiveTab = tabName;

    // Update tab pills
    document.querySelectorAll('.auth-modal-tab').forEach(t => {
      if (t.getAttribute('data-tab') === tabName) t.classList.add('active');
      else t.classList.remove('active');
    });

    // Update pane visibility
    document.querySelectorAll('.auth-tab-pane').forEach(p => {
      p.style.display = (p.id === `authTabPane_${tabName}`) ? 'block' : 'none';
    });

    if (tabName === 'profile') renderProfileTab();
    else if (tabName === 'switch') renderSwitchTab();
    else if (tabName === 'sync') renderSyncTab();
  }

  function renderProfileTab() {
    const user = DB.getCurrentUser();
    const streak = DB.getStreakInfo();
    const attempts = DB.getAllAttempts();
    const bookmarks = DB.getBookmarkedQuestions();
    const mistakes = DB.getMistakeQuestions();
    const completedChapters = DB.getCompletedChaptersList();

    let totalSolved = 0;
    let totalCorrect = 0;
    attempts.forEach(a => {
      totalSolved += (a.attempted || 0);
      totalCorrect += (a.correct || 0);
    });

    // Also count chapter progress solved
    const chList = DB.getCompletedChaptersList();
    let chSolved = 0;
    chList.forEach(c => chSolved += (c.solvedCount || 0));

    const overallAccuracy = totalSolved > 0 ? Math.round((totalCorrect / totalSolved) * 100) : 0;

    const el = document.getElementById('profileTabContent');
    if (!el) return;

    el.innerHTML = `
      <div class="user-hero-card">
        <div class="user-hero-avatar">
          <i class="fa-solid ${user.avatar || 'fa-user-graduate'}"></i>
        </div>
        <div class="user-hero-details">
          <h3>${escapeHtml(user.name || user.username)}</h3>
          <p class="text-sm text-secondary">${escapeHtml(user.email || 'Local Offline Account')} • <span class="badge badge-primary">${user.targetExam || 'SSC CGL 2025'}</span></p>
          <div class="d-flex align-center gap-2 mt-2">
            <span class="badge badge-success"><i class="fa-solid fa-cloud"></i> Persistent Storage Active</span>
            <span class="badge badge-outline">Sync Key: <code>${user.syncKey || 'CGL-00000'}</code></span>
          </div>
        </div>
      </div>

      <div class="stats-mini-grid mt-4">
        <div class="stat-box">
          <span class="stat-box-val text-primary">${totalSolved + chSolved}</span>
          <span class="stat-box-lbl">Questions Solved</span>
        </div>
        <div class="stat-box">
          <span class="stat-box-val text-accent">${overallAccuracy}%</span>
          <span class="stat-box-lbl">Accuracy</span>
        </div>
        <div class="stat-box">
          <span class="stat-box-val text-success">${completedChapters.length}</span>
          <span class="stat-box-lbl">Chapters Mastered</span>
        </div>
        <div class="stat-box">
          <span class="stat-box-val text-warning"><i class="fa-solid fa-fire"></i> ${streak.count}</span>
          <span class="stat-box-lbl">Day Streak</span>
        </div>
      </div>

      <div class="saved-session-box mt-4">
        <h4><i class="fa-solid fa-clock-rotate-left text-primary"></i> Last Active Session</h4>
        <div id="profileActiveSessionSnippet"></div>
      </div>

      <div class="d-flex justify-between align-center mt-4 pt-3" style="border-top: 1px solid var(--border);">
        <button class="btn btn-outline text-danger btn-sm" onclick="UserAuth.handleLogout()">
          <i class="fa-solid fa-right-from-bracket"></i> Log Out
        </button>
        <div class="d-flex gap-2">
          <button class="btn btn-outline btn-sm" onclick="UserAuth.openAuthModal('switch')">
            <i class="fa-solid fa-users"></i> Switch Account
          </button>
          <button class="btn btn-primary btn-sm" onclick="UserAuth.openAuthModal('sync')">
            <i class="fa-solid fa-rotate"></i> Cloud & Device Sync
          </button>
        </div>
      </div>
    `;

    // Active session snippet
    const snippetEl = document.getElementById('profileActiveSessionSnippet');
    const activeQuiz = DB.getActiveQuizSession();
    const activePrac = DB.getActivePracticeSession();

    if (activeQuiz && activeQuiz.questions) {
      snippetEl.innerHTML = `
        <div class="active-session-pill">
          <div>
            <strong>${escapeHtml(activeQuiz.title)}</strong>
            <span class="text-xs text-secondary d-block">Question ${activeQuiz.currentIndex + 1} of ${activeQuiz.totalCount} • ${Object.keys(activeQuiz.userAnswers || {}).length} answered</span>
          </div>
          <button class="btn btn-primary btn-sm" onclick="UserAuth.closeAuthModal(); QuizEngine.resumeActiveQuiz();">
            <i class="fa-solid fa-play"></i> Resume Test
          </button>
        </div>
      `;
    } else if (activePrac && activePrac.chapter) {
      snippetEl.innerHTML = `
        <div class="active-session-pill">
          <div>
            <strong>${escapeHtml(activePrac.subject)}: ${escapeHtml(activePrac.chapter)}</strong>
            <span class="text-xs text-secondary d-block">Question ${(activePrac.currentQIndex || 0) + 1} • ${Object.keys(activePrac.answeredMap || {}).length} solved</span>
          </div>
          <button class="btn btn-primary btn-sm" onclick="UserAuth.closeAuthModal(); PracticeEngine.resumeActivePractice();">
            <i class="fa-solid fa-play"></i> Resume Practice
          </button>
        </div>
      `;
    } else {
      snippetEl.innerHTML = `
        <p class="text-sm text-muted">No active test in progress. Start practicing any chapter to track resume state!</p>
      `;
    }
  }

  function renderSwitchTab() {
    const users = DB.getUsersList();
    const activeUser = DB.getCurrentUser();
    const listEl = document.getElementById('savedUsersList');
    if (!listEl) return;

    listEl.innerHTML = '';
    users.forEach(u => {
      const isCurrent = (u.id === activeUser.id);
      const card = document.createElement('div');
      card.className = `user-account-item ${isCurrent ? 'active-user' : ''}`;
      card.innerHTML = `
        <div class="d-flex align-center gap-3">
          <div class="avatar" style="width: 38px; height: 38px; font-size: 1.1rem;">
            <i class="fa-solid ${u.avatar || 'fa-user-shield'}"></i>
          </div>
          <div>
            <strong>${escapeHtml(u.name || u.username)}</strong>
            <span class="text-xs text-secondary d-block">${escapeHtml(u.email || u.username)} • Sync Key: ${u.syncKey || 'N/A'}</span>
          </div>
        </div>
        <div class="d-flex align-center gap-2">
          ${isCurrent 
            ? '<span class="badge badge-success"><i class="fa-solid fa-check"></i> Active</span>' 
            : `<button class="btn btn-sm btn-primary" onclick="UserAuth.switchProfile('${u.id}')">Switch & Restore</button>`
          }
          ${!isCurrent && u.id !== 'usr_default' ? `
            <button class="btn-icon text-muted" title="Delete profile" onclick="UserAuth.deleteProfile('${u.id}')">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          ` : ''}
        </div>
      `;
      listEl.appendChild(card);
    });
  }

  function renderSyncTab() {
    const user = DB.getCurrentUser();
    const syncCodeEl = document.getElementById('userSyncCodeDisplay');
    if (syncCodeEl) {
      syncCodeEl.textContent = user.syncKey || 'SSC-12345';
    }
  }

  function handleLogin(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('loginIdentifier');
    const pinInput = document.getElementById('loginPin');
    if (!input || !input.value.trim()) {
      App.showToast('Please enter your Name or Username', 'warning');
      return;
    }

    const res = DB.loginUser(input.value.trim(), pinInput ? pinInput.value.trim() : '');
    if (res.success) {
      closeAuthModal();
      App.showToast(`Welcome back, ${res.user.name || res.user.username}! Progress restored.`, 'success');
      App.refreshAllData();
      checkAndShowResumeBanner(true);
    } else {
      App.showToast(res.error || 'Login failed', 'danger');
    }
  }

  function handleRegister(e) {
    if (e) e.preventDefault();
    const nameInput = document.getElementById('regName');
    const examInput = document.getElementById('regExam');
    const emailInput = document.getElementById('regEmail');

    if (!nameInput || !nameInput.value.trim()) {
      App.showToast('Please enter your Name', 'warning');
      return;
    }

    const newUser = {
      id: 'usr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: nameInput.value.trim(),
      username: nameInput.value.trim().toLowerCase().replace(/\s+/g, '_'),
      email: emailInput ? emailInput.value.trim() : '',
      targetExam: examInput ? examInput.value : 'SSC CGL 2025',
      avatar: 'fa-user-graduate',
      syncKey: 'SSC-' + Math.floor(100000 + Math.random() * 900000),
      createdAt: Date.now(),
      lastActive: Date.now()
    };

    let reg = DB.getUsersList();
    reg.unshift(newUser);
    localStorage.setItem('ssc_cgl_users_registry_v2', JSON.stringify(reg));

    DB.loginUser(newUser.username);
    closeAuthModal();
    App.showToast(`Account created for ${newUser.name}! Good luck with your preparation.`, 'success');
  }

  function handleLogout() {
    if (confirm('Are you sure you want to log out? All your preparation progress is safely saved to the database.')) {
      DB.logoutUser();
      closeAuthModal();
      App.refreshAllData();
      dismissResumeBanner();
      App.showToast('Logged out. Your progress is saved safely in the database.', 'info');
    }
  }

  function switchProfile(userId) {
    const target = DB.getUsersList().find(u => u.id === userId);
    let pin = '';
    if (target && target.pin) {
      const entered = prompt(`Enter the PIN for ${target.name || target.username}`);
      if (entered === null) return;
      pin = entered.trim();
    }
    const res = DB.switchUser(userId, pin);
    if (res.success) {
      closeAuthModal();
      App.showToast(`Switched account! Progress restored.`, 'success');
    } else {
      App.showToast(res.error || 'Failed to switch profile', 'danger');
    }
  }

  function deleteProfile(userId) {
    if (confirm('Delete this user profile and its preparation records on this browser?')) {
      DB.deleteUser(userId);
      renderSwitchTab();
      App.showToast('Profile deleted', 'info');
    }
  }

  // Cross-Device Sync Methods
  function copySyncKey() {
    const user = DB.getCurrentUser();
    const bundle = DB.exportUserData(user.id);
    const compactString = btoa(unescape(encodeURIComponent(JSON.stringify(bundle))));

    navigator.clipboard.writeText(compactString).then(() => {
      App.showToast('Sync String copied to clipboard! Paste it on your second device to sync.', 'success');
    }).catch(() => {
      // Fallback prompt
      prompt('Copy your Device Sync Key below:', compactString);
    });
  }

  function restoreFromSyncKey() {
    const input = document.getElementById('pasteSyncKeyInput');
    if (!input || !input.value.trim()) {
      App.showToast('Please paste your Sync String or Code', 'warning');
      return;
    }

    try {
      const decoded = decodeURIComponent(escape(atob(input.value.trim())));
      const bundle = JSON.parse(decoded);
      const user = DB.importUserData(bundle);

      closeAuthModal();
      App.showToast(`Sync successful! Restored data for ${user.name || user.username}.`, 'success');
      App.refreshAllData();
      checkAndShowResumeBanner(true);
    } catch (err) {
      App.showToast('Invalid or corrupted Sync Key. Please verify and try again.', 'danger');
    }
  }

  function exportBackupFile() {
    const user = DB.getCurrentUser();
    const bundle = DB.exportUserData(user.id);
    const jsonStr = JSON.stringify(bundle, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `SSC_CGL_Preparation_${(user.name || 'User').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    App.showToast('Preparation backup downloaded successfully!', 'success');
  }

  function importBackupFile(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const bundle = JSON.parse(e.target.result);
        const importedUser = DB.importUserData(bundle);
        closeAuthModal();
        App.showToast(`Backup restored successfully for ${importedUser.name || 'User'}!`, 'success');
        App.refreshAllData();
        checkAndShowResumeBanner(true);
      } catch (err) {
        App.showToast('Failed to parse backup file. Please ensure it is a valid JSON file.', 'danger');
      }
    };
    reader.readAsText(file);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  return {
    init,
    openAuthModal,
    closeAuthModal,
    renderAuthModal,
    handleLogin,
    handleRegister,
    handleLogout,
    switchProfile,
    deleteProfile,
    copySyncKey,
    restoreFromSyncKey,
    exportBackupFile,
    importBackupFile,
    checkAndShowResumeBanner,
    dismissResumeBanner,
    updateUI
  };
})();

window.UserAuth = UserAuth;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    UserAuth.init();
  });
} else {
  UserAuth.init();
}

