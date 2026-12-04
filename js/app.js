/**
 * SSC CGL MasterPrep — Main Orchestrator & App Controller (js/app.js)
 * Router, drag-and-drop bindings, UI component loaders, and event handlers.
 */

const App = (function() {
  let currentView = 'practice-hub';
  let activeTopicSubject = 'All';
  let activePracticeSubject = 'Maths'; // Track which subject is being viewed in practice-chapters

  async function init() {
    await DB.init();

    setupNavigation();
    setupThemeToggle();
    setupDragAndDrop();
    setupFilterEvents();

    if (window.UserAuth) UserAuth.init();

    refreshAllData();
    Admin.init();
    if (window.RepeatedPYQ) RepeatedPYQ.init();

    // Check streak
    const streak = DB.getStreakInfo();
    const streakEl = document.getElementById('streakDisplay');
    if (streakEl) {
      streakEl.innerHTML = `<i class="fa-solid fa-fire text-warning"></i> ${streak.count} Day Streak`;
    }

    // Default to Practice Session Hub on initial load
    PracticeEngine.openPracticeHub();

    // Keep counts current as question bank subjects arrive, then load the
    // rest of the bank in the background once the first screen is up
    DB.on('bankLoaded', () => updateCounts());
    setTimeout(() => {
      DB.ensureAllSubjects().catch(err => console.warn('Background question bank load failed:', err));
    }, 0);
  }

  // Views that read across every subject, so they wait for the whole bank
  const VIEWS_NEEDING_FULL_BANK = new Set([
    'dashboard', 'topic-practice', 'mock-test', 'pyq-vault', 'mistake-notebook',
    'bookmarks', 'analytics', 'pdf-uploader', 'admin-panel'
  ]);

  function showBankLoader(section) {
    if (!section || section.querySelector('.bank-loading-state')) return;
    const loader = document.createElement('div');
    loader.className = 'bank-loading-state';
    loader.setAttribute('role', 'status');
    loader.innerHTML = '<div class="spinner-sm"></div><span>Loading question bank…</span>';
    section.prepend(loader);
  }

  function hideBankLoader(section) {
    const loader = section && section.querySelector('.bank-loading-state');
    if (loader) loader.remove();
  }

  function setupNavigation() {
    // Nav Items
    const navItems = document.querySelectorAll('.nav-item[data-view]');
    navItems.forEach(item => {
      item.addEventListener('click', () => {
        const view = item.getAttribute('data-view');
        navigateTo(view);
      });
    });

    // Mobile Sidebar Toggle
    const openBtn = document.getElementById('sidebarOpenBtn');
    const closeBtn = document.getElementById('sidebarCloseBtn');
    const sidebar = document.getElementById('sidebar');

    if (openBtn && sidebar) {
      openBtn.onclick = () => sidebar.classList.add('open');
    }
    if (closeBtn && sidebar) {
      closeBtn.onclick = () => sidebar.classList.remove('open');
    }

    // Practice Chapter Search listener
    const chSearch = document.getElementById('practiceChapterSearch');
    if (chSearch) {
      chSearch.oninput = debounce(() => {
        PracticeEngine.renderSubjectChapters(activePracticeSubject);
      }, 200);
    }
  }

  function navigateTo(viewName) {
    currentView = viewName;

    // Update nav active states
    document.querySelectorAll('.nav-item').forEach(item => {
      if (item.getAttribute('data-view') === viewName) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Update view sections
    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.remove('active');
    });

    const targetSec = document.getElementById(`view-${viewName}`);
    if (targetSec) {
      targetSec.classList.add('active');
    }

    // Close mobile sidebar if open
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.remove('open');

    // Update Topbar Title
    const titles = {
      'practice-hub': { title: 'Practice Sessions', sub: 'Practice → Select Subject → Chapter (1000+ Qs) → Quiz → Instant Solutions' },
      'practice-chapters': { title: 'Chapter Selection', sub: 'Select section/chapter to start practicing with instant explanations' },
      'practice-runner': { title: 'Active Practice Drill', sub: 'Instant solutions and step-by-step shortcuts revealed on submit' },
      'dashboard': { title: 'Dashboard', sub: 'Track your SSC CGL preparation, accuracy and readiness' },
      'topic-practice': { title: 'Topic-Wise Chapter Quizzes', sub: 'Master high-weightage chapters across Quant, English, Reasoning & GK' },
      'mock-test': { title: 'Exam Pattern Mock Tests', sub: 'Simulate official SSC CGL computer based tests with negative marking' },
      'pyq-vault': { title: 'Previous Year Questions (PYQ)', sub: 'Authentic questions asked in past SSC CGL examination shifts' },
      'mistake-notebook': { title: 'Mistake Notebook & Revision', sub: 'Target your weak spots and re-attempt incorrectly answered questions' },
      'bookmarks': { title: 'Bookmarked Questions', sub: 'Important formulas, tricky questions, and saved revision items' },
      'analytics': { title: 'Performance Analytics', sub: 'Deep insights into your subject mastery, speed, and exam readiness' },
      'pdf-uploader': { title: 'PDF Extractor & Importer', sub: 'Process Fatman 2nd Ed Maths & Pinnacle 8th Edition books' },
      'admin-panel': { title: 'Question Bank & Admin Panel', sub: 'Review, edit, and organize extracted questions' },
      'repeated-pyqs': { title: 'Repeated PYQs', sub: 'Verified genuine SSC CGL & CHSL questions repeated across 10 years (2014–2024)' }
    };

    const t = titles[viewName] || { title: 'SSC CGL MasterPrep', sub: 'Exam Preparation Platform' };
    document.getElementById('pageTitle').textContent = t.title;
    document.getElementById('pageSubtitle').textContent = t.sub;

    // Views that need every subject wait for the full bank before rendering
    if (targetSec && VIEWS_NEEDING_FULL_BANK.has(viewName) && !DB.isBankFullyLoaded()) {
      targetSec.classList.add('bank-loading');
      showBankLoader(targetSec);
      DB.ensureAllSubjects().then(() => {
        targetSec.classList.remove('bank-loading');
        hideBankLoader(targetSec);
        updateCounts();
        if (currentView === viewName) renderView(viewName);
      }).catch(() => {
        hideBankLoader(targetSec);
        targetSec.classList.remove('bank-loading');
        showToast('Could not load the question bank. Check your connection and try again.', 'danger');
      });
      return;
    }

    renderView(viewName);
  }

  function renderView(viewName) {
    // Trigger View Specific Renderers
    if (viewName === 'practice-hub') PracticeEngine.renderPracticeHub();
    else if (viewName === 'practice-chapters') PracticeEngine.renderSubjectChapters(activePracticeSubject);
    else if (viewName === 'topic-practice') renderTopicExplorer();
    else if (viewName === 'pyq-vault') renderPyqArchive();
    else if (viewName === 'mistake-notebook') renderMistakeNotebook();
    else if (viewName === 'bookmarks') renderBookmarks();
    else if (viewName === 'analytics') Analytics.renderAll();
    else if (viewName === 'admin-panel') Admin.renderTable();
    else if (viewName === 'repeated-pyqs') { if (window.RepeatedPYQ) RepeatedPYQ.render(); }
  }

  function setupThemeToggle() {
    const btn = document.getElementById('themeToggleBtn');
    if (!btn) return;

    btn.onclick = () => {
      const html = document.documentElement;
      const currentTheme = html.getAttribute('data-theme') || 'light';
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', newTheme);
      btn.innerHTML = newTheme === 'dark' ? '<i class="fa-solid fa-moon"></i>' : '<i class="fa-solid fa-sun"></i>';
      showToast(`Switched to ${newTheme} mode`, 'info');
      Analytics.renderAll();
    };
  }

  function setupDragAndDrop() {
    const dropzoneConfigs = [
      { id: 'dropzoneMaths', inputId: 'fileInputMaths', subject: 'Maths' },
      { id: 'dropzoneEnglish', inputId: 'fileInputEnglish', subject: 'English' },
      { id: 'dropzoneReasoning', inputId: 'fileInputReasoning', subject: 'Reasoning' },
      { id: 'dropzoneGK', inputId: 'fileInputGK', subject: 'GK/GS' }
    ];

    dropzoneConfigs.forEach(({ id, inputId, subject }) => {
      const zone = document.getElementById(id);
      const input = document.getElementById(inputId);
      if (!zone || !input) return;

      ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        zone.addEventListener(eventName, preventDefaults, false);
      });

      ['dragenter', 'dragover'].forEach(eventName => {
        zone.addEventListener(eventName, () => zone.classList.add('dragover'), false);
      });

      ['dragleave', 'drop'].forEach(eventName => {
        zone.addEventListener(eventName, () => zone.classList.remove('dragover'), false);
      });

      zone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files && files.length > 0) {
          PDFParser.handleFileSelected(files[0], subject);
        }
      }, false);

      input.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          PDFParser.handleFileSelected(file, subject);
        }
      });
    });

    window.addEventListener('dragover', preventDefaults, false);
    window.addEventListener('drop', preventDefaults, false);
  }

  function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  function setupFilterEvents() {
    // Topic Practice Subject Tabs
    const topicTabs = document.querySelectorAll('#topicSubjectTabs .tab-pill');
    topicTabs.forEach(tab => {
      tab.onclick = () => {
        topicTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        activeTopicSubject = tab.getAttribute('data-subject');
        renderTopicExplorer();
      };
    });

    // Topic Search Input
    const searchInput = document.getElementById('topicSearchInput');
    if (searchInput) {
      searchInput.oninput = () => renderTopicExplorer();
    }

    // PYQ Vault Filters
    const pyqBtn = document.getElementById('startPyqQuizBtn');
    if (pyqBtn) {
      pyqBtn.onclick = () => {
        const year = document.getElementById('pyqYearSelect').value;
        const subj = document.getElementById('pyqSubjectSelect').value;
        QuizEngine.startPyqPractice(year, subj);
      };
    }

    const pyqYear = document.getElementById('pyqYearSelect');
    const pyqSubj = document.getElementById('pyqSubjectSelect');
    if (pyqYear) pyqYear.onchange = () => renderPyqArchive();
    if (pyqSubj) pyqSubj.onchange = () => renderPyqArchive();

    // Mistake Filter Tabs
    const mistakeTabs = document.querySelectorAll('#mistakeSubjectFilter .tab-pill');
    mistakeTabs.forEach(tab => {
      tab.onclick = () => {
        mistakeTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        renderMistakeNotebook(tab.getAttribute('data-subject'));
      };
    });
  }

  function refreshAllData() {
    updateCounts();

    // Refresh current view (views needing the full bank render once it has loaded)
    if (VIEWS_NEEDING_FULL_BANK.has(currentView) && !DB.isBankFullyLoaded()) {
      // navigateTo's pending load renders it
    } else if (currentView === 'dashboard') Analytics.renderAll();
    else if (currentView === 'practice-hub') PracticeEngine.openPracticeHub();
    else if (currentView === 'topic-practice') renderTopicExplorer();
    else if (currentView === 'pyq-vault') renderPyqArchive();
    else if (currentView === 'mistake-notebook') renderMistakeNotebook();
    else if (currentView === 'bookmarks') renderBookmarks();
    else if (currentView === 'repeated-pyqs') { if (window.RepeatedPYQ) RepeatedPYQ.render(); }

    if (window.UserAuth) UserAuth.updateUI();
  }

  // Sidebar badges and subject cards
  function updateCounts() {
    const mistakes = DB.getMistakeQuestions();
    const bookmarks = DB.getBookmarkedQuestions();
    const subjects = DB.getSubjectsSummary();

    // Update Sidebar Badges
    const navTopicCount = document.getElementById('navTopicCount');
    const navMistakeCount = document.getElementById('navMistakeCount');
    const navBookmarkCount = document.getElementById('navBookmarkCount');
    const navTotalQ = document.getElementById('navTotalQuestions');

    const totalTopicsCount = DB.getTopicsBySubject('All').length;
    if (navTopicCount) navTopicCount.textContent = totalTopicsCount;
    if (navMistakeCount) navMistakeCount.textContent = mistakes.length;
    if (navBookmarkCount) navBookmarkCount.textContent = bookmarks.length;
    if (navTotalQ) navTotalQ.textContent = DB.getTotalQuestionCount();

    // Update Dashboard Subject Cards
    updateSubjectCard('Maths', subjects.Maths);
    updateSubjectCard('English', subjects.English);
    updateSubjectCard('Reasoning', subjects.Reasoning);
    updateSubjectCard('GK/GS', subjects['GK/GS']);

    // Badges in views
    const mistakeBadgeCount = document.getElementById('mistakeBadgeCount');
    if (mistakeBadgeCount) mistakeBadgeCount.textContent = mistakes.length;

    const bmCountBadge = document.getElementById('bmCountBadge');
    if (bmCountBadge) bmCountBadge.textContent = bookmarks.length;
  }

  function updateSubjectCard(subjectKey, data) {
    const idMap = {
      'Maths': { q: 'mathsQCount', t: 'mathsTopicCount', p: 'mathsProgressBar' },
      'English': { q: 'englishQCount', t: 'englishTopicCount', p: 'englishProgressBar' },
      'Reasoning': { q: 'reasoningQCount', t: 'reasoningTopicCount', p: 'reasoningProgressBar' },
      'GK/GS': { q: 'gkQCount', t: 'gkTopicCount', p: 'gkProgressBar' }
    }[subjectKey];

    if (!idMap) return;

    const qEl = document.getElementById(idMap.q);
    const tEl = document.getElementById(idMap.t);
    const pEl = document.getElementById(idMap.p);

    if (qEl) qEl.textContent = `${data.questions.toLocaleString()} Questions`;
    if (tEl) tEl.textContent = `${data.topics.length} Chapters`;
    if (pEl) {
      pEl.style.width = `35%`;
    }
  }

  function selectSubject(subject) {
    activePracticeSubject = subject;
    PracticeEngine.openSubjectChapters(subject);
  }

  // Render Topic Explorer Cards
  function renderTopicExplorer() {
    const container = document.getElementById('topicsExplorerGrid');
    if (!container) return;

    const searchTerm = (document.getElementById('topicSearchInput')?.value || '').toLowerCase();
    let topics = DB.getTopicsBySubject(activeTopicSubject);

    if (searchTerm) {
      topics = topics.filter(t => t.name.toLowerCase().includes(searchTerm) || t.subject.toLowerCase().includes(searchTerm));
    }

    container.innerHTML = '';
    topics.forEach(t => {
      const card = document.createElement('div');
      card.className = 'topic-folder-card';

      const subjectBadge = {
        Maths: 'badge-maths',
        English: 'badge-english',
        Reasoning: 'badge-reasoning',
        'GK/GS': 'badge-gk'
      }[t.subject] || 'badge-primary';

      card.innerHTML = `
        <div>
          <div class="topic-card-header">
            <span class="badge ${subjectBadge}">${t.subject}</span>
            <span class="badge badge-outline text-muted">1,000+ Questions</span>
          </div>
          <div class="topic-title-group">
            <h4>${t.name}</h4>
          </div>
          <div class="topic-card-stats">
            <span class="text-success"><i class="fa-solid fa-circle text-xs"></i> 400 Easy</span>
            <span class="text-warning"><i class="fa-solid fa-circle text-xs"></i> 500 Med</span>
            <span class="text-danger"><i class="fa-solid fa-circle text-xs"></i> 350 Hard</span>
          </div>
        </div>
        <div class="topic-card-actions">
          <button class="btn btn-primary btn-sm w-100" onclick="PracticeEngine.startChapterPractice('${t.subject}', '${t.name}', 0)">
            <i class="fa-solid fa-graduation-cap"></i> Practice (Instant Solutions)
          </button>
          <button class="btn btn-subtle btn-sm" title="Take Timed 20Q Quiz" onclick="QuizEngine.startTopicQuiz('${t.subject}', '${t.name}', 20)">
            Quiz (20Q)
          </button>
        </div>
      `;
      container.appendChild(card);
    });
  }

  // Render PYQ Archive
  function renderPyqArchive() {
    const container = document.getElementById('pyqListContainer');
    if (!container) return;

    const year = document.getElementById('pyqYearSelect')?.value || 'All';
    const subj = document.getElementById('pyqSubjectSelect')?.value || 'All';

    const questions = DB.getQuestionsByFilter({ year: year, subject: subj });

    if (questions.length === 0) {
      container.innerHTML = `
        <div class="empty-state-mini">
          <i class="fa-solid fa-clock-rotate-left"></i>
          <p>No PYQs found for the selected criteria.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    questions.slice(0, 15).forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'question-preview-card';
      const pQ = window.MathRenderer ? MathRenderer.preprocess(q.question) : q.question;
      const pOpts = (q.options || []).map(opt => window.MathRenderer ? MathRenderer.preprocess(opt) : opt);

      card.innerHTML = `
        <div class="qp-header">
          <div class="d-flex gap-2 align-center">
            <span class="badge badge-primary">${q.subject}</span>
            <span class="badge">${q.topic}</span>
            <span class="badge badge-outline">${q.year || 'SSC CGL'}</span>
          </div>
          <button class="btn-icon" style="width: 32px; height: 32px;" onclick="App.toggleQuestionBookmark('${q.id}')">
            <i class="${DB.isBookmarked(q.id) ? 'fa-solid fa-bookmark text-primary' : 'fa-regular fa-bookmark'}"></i>
          </button>
        </div>
        <div class="qp-text"><strong>Q${idx + 1}.</strong> ${escapeHtml(pQ)}</div>
        <div class="qp-options-grid">
          <div class="qp-opt ${q.correct === 'A' ? 'correct' : ''}">(A) ${escapeHtml(pOpts[0] || '')}</div>
          <div class="qp-opt ${q.correct === 'B' ? 'correct' : ''}">(B) ${escapeHtml(pOpts[1] || '')}</div>
          <div class="qp-opt ${q.correct === 'C' ? 'correct' : ''}">(C) ${escapeHtml(pOpts[2] || '')}</div>
          <div class="qp-opt ${q.correct === 'D' ? 'correct' : ''}">(D) ${escapeHtml(pOpts[3] || '')}</div>
        </div>
      `;
      container.appendChild(card);
    });
    if (window.MathRenderer) MathRenderer.render(container);
  }

  // Render Mistake Notebook
  function renderMistakeNotebook(subjectFilter = 'All') {
    const container = document.getElementById('mistakesListContainer');
    if (!container) return;

    let mistakes = DB.getMistakeQuestions();
    if (subjectFilter !== 'All') {
      mistakes = mistakes.filter(q => q.subject === subjectFilter);
    }

    if (mistakes.length === 0) {
      container.innerHTML = `
        <div class="empty-state-mini">
          <i class="fa-solid fa-circle-check text-success"></i>
          <p>Your mistake notebook is clean! No incorrect answers recorded.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    mistakes.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'question-preview-card';
      const pQ = window.MathRenderer ? MathRenderer.preprocess(q.question) : q.question;
      const pOpts = (q.options || []).map(opt => window.MathRenderer ? MathRenderer.preprocess(opt) : opt);
      const rawSol = q.solution || 'Correct Option: (' + q.correct + ')';
      const pSol = window.MathRenderer ? MathRenderer.preprocess(rawSol) : rawSol;

      card.innerHTML = `
        <div class="qp-header">
          <div class="d-flex gap-2 align-center">
            <span class="badge badge-danger"><i class="fa-solid fa-triangle-exclamation"></i> Incorrect Attempt</span>
            <span class="badge badge-primary">${q.subject}</span>
            <span class="badge">${q.topic}</span>
          </div>
          <div class="d-flex gap-2">
            <button class="btn btn-sm btn-subtle" onclick="DB.removeMistake('${q.id}'); App.refreshAllData();">
              <i class="fa-solid fa-check"></i> Mark Mastered
            </button>
          </div>
        </div>
        <div class="qp-text"><strong>Q${idx + 1}.</strong> ${escapeHtml(pQ)}</div>
        <div class="qp-options-grid">
          <div class="qp-opt ${q.correct === 'A' ? 'correct' : ''}">(A) ${escapeHtml(pOpts[0] || '')}</div>
          <div class="qp-opt ${q.correct === 'B' ? 'correct' : ''}">(B) ${escapeHtml(pOpts[1] || '')}</div>
          <div class="qp-opt ${q.correct === 'C' ? 'correct' : ''}">(C) ${escapeHtml(pOpts[2] || '')}</div>
          <div class="qp-opt ${q.correct === 'D' ? 'correct' : ''}">(D) ${escapeHtml(pOpts[3] || '')}</div>
        </div>
        <div class="explanation-box mt-2" style="display: block; padding: 1rem;">
          <strong class="text-warning"><i class="fa-solid fa-lightbulb"></i> Solution & Shortcut:</strong>
          <p class="mt-2 text-sm text-secondary">${escapeHtml(pSol)}</p>
          ${App.incompleteSolutionNote(q)}
        </div>
      `;
      container.appendChild(card);
    });
    if (window.MathRenderer) MathRenderer.render(container);
  }

  // Render Bookmarks
  function renderBookmarks() {
    const container = document.getElementById('bookmarksListContainer');
    if (!container) return;

    const bookmarks = DB.getBookmarkedQuestions();
    if (bookmarks.length === 0) {
      container.innerHTML = `
        <div class="empty-state-mini">
          <i class="fa-solid fa-bookmark"></i>
          <p>No bookmarked questions yet. Star tricky questions during practice to revise here!</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    bookmarks.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'question-preview-card';
      const pQ = window.MathRenderer ? MathRenderer.preprocess(q.question) : q.question;
      const pOpts = (q.options || []).map(opt => window.MathRenderer ? MathRenderer.preprocess(opt) : opt);
      const rawSol = q.solution || 'Correct Option: (' + q.correct + ')';
      const pSol = window.MathRenderer ? MathRenderer.preprocess(rawSol) : rawSol;

      card.innerHTML = `
        <div class="qp-header">
          <div class="d-flex gap-2 align-center">
            <span class="badge badge-primary">${q.subject}</span>
            <span class="badge">${q.topic}</span>
            <span class="badge badge-outline">${q.difficulty}</span>
          </div>
          <button class="btn-icon" style="width: 32px; height: 32px;" onclick="DB.toggleBookmark('${q.id}'); App.refreshAllData();">
            <i class="fa-solid fa-trash-can text-danger"></i>
          </button>
        </div>
        <div class="qp-text"><strong>Q${idx + 1}.</strong> ${escapeHtml(pQ)}</div>
        <div class="qp-options-grid">
          <div class="qp-opt ${q.correct === 'A' ? 'correct' : ''}">(A) ${escapeHtml(pOpts[0] || '')}</div>
          <div class="qp-opt ${q.correct === 'B' ? 'correct' : ''}">(B) ${escapeHtml(pOpts[1] || '')}</div>
          <div class="qp-opt ${q.correct === 'C' ? 'correct' : ''}">(C) ${escapeHtml(pOpts[2] || '')}</div>
          <div class="qp-opt ${q.correct === 'D' ? 'correct' : ''}">(D) ${escapeHtml(pOpts[3] || '')}</div>
        </div>
        <div class="explanation-box mt-2" style="display: block; padding: 1rem;">
          <strong class="text-warning"><i class="fa-solid fa-lightbulb"></i> Explanation:</strong>
          <p class="mt-2 text-sm text-secondary">${escapeHtml(pSol)}</p>
          ${App.incompleteSolutionNote(q)}
        </div>
      `;
      container.appendChild(card);
    });
    if (window.MathRenderer) MathRenderer.render(container);
  }

  function toggleQuestionBookmark(id) {
    const added = DB.toggleBookmark(id);
    showToast(added ? 'Question bookmarked!' : 'Bookmark removed', 'info');
    refreshAllData();
  }

  function toggleManualPasteBox() {
    const body = document.getElementById('manualPasteBody');
    const chevron = document.getElementById('pasteBoxChevron');
    if (!body) return;

    if (body.style.display === 'none') {
      body.style.display = 'block';
      if (chevron) chevron.className = 'fa-solid fa-chevron-up';
    } else {
      body.style.display = 'none';
      if (chevron) chevron.className = 'fa-solid fa-chevron-down';
    }
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = {
      success: '<i class="fa-solid fa-circle-check text-success"></i>',
      danger: '<i class="fa-solid fa-circle-xmark text-danger"></i>',
      warning: '<i class="fa-solid fa-triangle-exclamation text-warning"></i>',
      info: '<i class="fa-solid fa-circle-info text-indigo"></i>'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `${icons[type] || icons.info} <span>${escapeHtml(message)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  function debounce(func, wait) {
    let timeout;
    return function(...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Shown under solutions that were cut off when the bank was extracted from PDFs
  function incompleteSolutionNote(q) {
    if (!q || !q.solutionIncomplete) return '';
    return `<p class="solution-incomplete-note"><i class="fa-solid fa-circle-info"></i> This solution is incomplete: the rest of the text was lost when the question was imported. The correct option above is still right.</p>`;
  }

  return {
    init,
    navigateTo,
    selectSubject,
    setActivePracticeSubject: (sub) => { activePracticeSubject = sub; },
    refreshAllData,
    toggleQuestionBookmark,
    toggleManualPasteBox,
    showToast,
    incompleteSolutionNote
  };
})();

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
