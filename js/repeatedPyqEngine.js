/**
 * SSC CGL MasterPrep — Repeated PYQs Feature Engine (js/repeatedPyqEngine.js)
 * Subject-wise filtering, Search, Repeat-frequency sorting, "Most Repeated" showcase,
 * and verified Exam/Shift history timeline.
 */

const RepeatedPYQ = (function() {
  let activeSubject = 'All'; // 'All', 'GK/GS', 'Mathematics', 'English', 'Reasoning'
  let activeRepeatType = 'All'; // 'All', 'Exact Repeat', 'Modified Repeat', 'Concept Repeat'
  let sortBy = 'frequency-desc'; // 'frequency-desc', 'frequency-asc', 'recent-year', 'chapter'
  let searchQuery = '';
  let activeQuestionMode = {}; // tracks whether user revealed answer or clicked option

  function init() {
    setupFilters();
  }

  function setupFilters() {
    // Subject tab switching
    const tabs = document.querySelectorAll('#rpyqSubjectTabs .tab-pill');
    tabs.forEach(tab => {
      tab.onclick = () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        activeSubject = tab.getAttribute('data-subject') || 'All';
        renderFilteredList();
      };
    });

    // Repeat Type Filter
    const typeSelect = document.getElementById('rpyqTypeSelect');
    if (typeSelect) {
      typeSelect.onchange = (e) => {
        activeRepeatType = e.target.value;
        renderFilteredList();
      };
    }

    // Sort By Select
    const sortSelect = document.getElementById('rpyqSortSelect');
    if (sortSelect) {
      sortSelect.onchange = (e) => {
        sortBy = e.target.value;
        renderFilteredList();
      };
    }

    // Search Input
    const searchInput = document.getElementById('rpyqSearchInput');
    if (searchInput) {
      searchInput.oninput = (e) => {
        searchQuery = e.target.value.trim().toLowerCase();
        renderFilteredList();
      };
    }
  }

  function render() {
    renderStatsHeader();
    renderMostRepeatedSection();
    renderFilteredList();
  }

  function renderStatsHeader() {
    if (!window.RepeatedPyqDB) return;
    const stats = window.RepeatedPyqDB.getStats();

    const totalEl = document.getElementById('rpyqTotalCount');
    if (totalEl) totalEl.textContent = stats.total;

    const shiftsEl = document.getElementById('rpyqTotalShiftsCount');
    if (shiftsEl) shiftsEl.textContent = `${stats.totalAppearances}+ Shifts`;

    const exactEl = document.getElementById('rpyqExactCount');
    if (exactEl) exactEl.textContent = stats.exact;

    const modifiedEl = document.getElementById('rpyqModifiedCount');
    if (modifiedEl) modifiedEl.textContent = stats.modified;

    const conceptEl = document.getElementById('rpyqConceptCount');
    if (conceptEl) conceptEl.textContent = stats.concept;
  }

  function renderMostRepeatedSection() {
    const container = document.getElementById('rpyqMostRepeatedList');
    if (!container || !window.RepeatedPyqDB) return;

    const mostRepeated = window.RepeatedPyqDB.getMostRepeated(6);
    container.innerHTML = '';

    mostRepeated.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'most-repeated-card';

      const subjectBadgeClass = {
        'GK/GS': 'badge-gk',
        'Mathematics': 'badge-maths',
        'English': 'badge-english',
        'Reasoning': 'badge-reasoning'
      }[q.subject] || 'badge-primary';

      const lastAppearance = q.appearances && q.appearances.length > 0 
        ? q.appearances[q.appearances.length - 1] 
        : { exam: 'SSC', year: 'PYQ', shift: '' };

      card.innerHTML = `
        <div class="mr-top">
          <div class="mr-badges">
            <span class="badge ${subjectBadgeClass}">${q.subject}</span>
            <span class="badge badge-warning"><i class="fa-solid fa-fire"></i> ${q.repeatCount}x Repeated</span>
          </div>
          <span class="mr-rank">#${idx + 1} Top</span>
        </div>
        <div class="mr-chapter"><i class="fa-solid fa-folder-open"></i> ${escapeHtml(q.chapter)}</div>
        <p class="mr-question">${escapeHtml(q.question)}</p>
        <div class="mr-footer">
          <span class="mr-shift"><i class="fa-solid fa-history"></i> Latest: ${lastAppearance.exam} ${lastAppearance.year} (${lastAppearance.shift})</span>
          <button class="btn btn-sm btn-subtle" onclick="RepeatedPYQ.jumpToQuestion('${q.id}')">
            View Analysis <i class="fa-solid fa-arrow-right"></i>
          </button>
        </div>
      `;
      container.appendChild(card);
    });
  }

  function renderFilteredList() {
    const container = document.getElementById('rpyqQuestionsList');
    const resultCountEl = document.getElementById('rpyqFilteredResultCount');
    if (!container || !window.RepeatedPyqDB) return;

    let list = window.RepeatedPyqDB.getAll();

    // Subject Filter
    if (activeSubject !== 'All') {
      list = list.filter(q => q.subject.toLowerCase() === activeSubject.toLowerCase());
    }

    // Repeat Type Filter
    if (activeRepeatType !== 'All') {
      list = list.filter(q => q.repeatType === activeRepeatType);
    }

    // Search query
    if (searchQuery) {
      list = list.filter(q => {
        const textToSearch = `${q.question} ${q.chapter} ${q.subject} ${q.source} ${q.repeatType} ${q.explanation} ${JSON.stringify(q.appearances)}`.toLowerCase();
        return textToSearch.includes(searchQuery);
      });
    }

    // Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'frequency-desc') {
        return b.repeatCount - a.repeatCount;
      } else if (sortBy === 'frequency-asc') {
        return a.repeatCount - b.repeatCount;
      } else if (sortBy === 'recent-year') {
        const aYear = Math.max(...(a.appearances || []).map(x => x.year || 0));
        const bYear = Math.max(...(b.appearances || []).map(x => x.year || 0));
        return bYear - aYear;
      } else if (sortBy === 'chapter') {
        return (a.chapter || '').localeCompare(b.chapter || '');
      }
      return 0;
    });

    if (resultCountEl) {
      resultCountEl.textContent = `${list.length} Questions Found`;
    }

    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state-mini" style="padding: 3rem 1rem;">
          <i class="fa-solid fa-filter-circle-xmark" style="font-size: 2.5rem; color: var(--text-muted); margin-bottom: 1rem;"></i>
          <p>No repeated PYQs match your filter criteria.</p>
          <button class="btn btn-outline btn-sm mt-2" onclick="RepeatedPYQ.resetFilters()">Reset Filters</button>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    list.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'rpyq-card';
      card.id = `rpyq_card_${q.id}`;

      const subjectBadgeClass = {
        'GK/GS': 'badge-gk',
        'Mathematics': 'badge-maths',
        'English': 'badge-english',
        'Reasoning': 'badge-reasoning'
      }[q.subject] || 'badge-primary';

      const typeBadgeClass = {
        'Exact Repeat': 'repeat-badge-exact',
        'Modified Repeat': 'repeat-badge-modified',
        'Concept Repeat': 'repeat-badge-concept'
      }[q.repeatType] || 'repeat-badge-exact';

      const appearancesChips = (q.appearances || []).map(a => `
        <span class="appearance-chip">
          <i class="fa-solid fa-calendar-check"></i> ${a.exam} ${a.year} <em>(${a.shift})</em>
        </span>
      `).join('');

      const isRevealed = activeQuestionMode[q.id] || false;
      const userSelected = activeQuestionMode[`${q.id}_selected`] || null;

      // Render Options
      const optionsHtml = (q.options || []).map((opt, oIdx) => {
        const letter = ['A', 'B', 'C', 'D'][oIdx];
        let stateClass = '';
        if (isRevealed) {
          if (letter === q.correct) stateClass = 'opt-correct';
          else if (userSelected === letter) stateClass = 'opt-wrong';
        }
        return `
          <div class="rpyq-option ${stateClass}" onclick="RepeatedPYQ.handleOptionClick('${q.id}', '${letter}')">
            <span class="opt-letter">(${letter})</span>
            <span class="opt-text">${escapeHtml(opt)}</span>
            ${isRevealed && letter === q.correct ? '<i class="fa-solid fa-circle-check opt-status-icon text-success"></i>' : ''}
            ${isRevealed && userSelected === letter && letter !== q.correct ? '<i class="fa-solid fa-circle-xmark opt-status-icon text-danger"></i>' : ''}
          </div>
        `;
      }).join('');

      // Math Renderer Preprocessing if available
      const pQuestion = window.MathRenderer ? MathRenderer.preprocess(q.question) : q.question;
      const pExplanation = window.MathRenderer ? MathRenderer.preprocess(q.explanation) : q.explanation;

      card.innerHTML = `
        <div class="rpyq-card-header">
          <div class="rpyq-meta-badges">
            <span class="badge ${subjectBadgeClass}">${q.subject}</span>
            <span class="badge badge-outline"><i class="fa-solid fa-book-bookmark"></i> ${escapeHtml(q.chapter)}</span>
            <span class="badge ${typeBadgeClass}"><i class="fa-solid fa-arrows-rotate"></i> ${q.repeatType}</span>
            <span class="badge badge-warning"><i class="fa-solid fa-fire"></i> Appeared ${q.repeatCount} Times</span>
          </div>
          <div class="rpyq-header-actions">
            <span class="badge badge-outline text-muted text-xs">${q.difficulty || 'SSC CGL Tier-1'}</span>
          </div>
        </div>

        <div class="rpyq-question-text">
          <span class="rpyq-q-num">Q${idx + 1}.</span>
          <div class="rpyq-q-body">${escapeHtml(pQuestion)}</div>
        </div>

        <div class="rpyq-options-grid">
          ${optionsHtml}
        </div>

        <!-- Verified Appearances Timeline -->
        <div class="rpyq-appearances-box">
          <div class="appearances-title">
            <i class="fa-solid fa-timeline text-indigo"></i>
            <span>Verified Shift History (${q.appearances.length} Exams):</span>
          </div>
          <div class="appearances-chips-list">
            ${appearancesChips}
          </div>
        </div>

        <!-- Verification Source -->
        <div class="rpyq-source-row">
          <div class="rpyq-source-label">
            <i class="fa-solid fa-shield-check text-success"></i>
            <span><strong>Source:</strong> ${escapeHtml(q.source || 'SSC Official Question Papers')}</span>
          </div>
          <button class="btn btn-sm btn-subtle" onclick="RepeatedPYQ.toggleExplanation('${q.id}')">
            <i class="fa-solid ${isRevealed ? 'fa-eye-slash' : 'fa-lightbulb'}"></i> 
            ${isRevealed ? 'Hide Solution' : 'Reveal Solution & Shortcut'}
          </button>
        </div>

        <!-- Detailed Explanation Box -->
        <div class="rpyq-explanation-card" style="display: ${isRevealed ? 'block' : 'none'};">
          <div class="sol-heading">
            <span class="sol-badge-correct"><i class="fa-solid fa-check"></i> Correct Answer: Option (${q.correct})</span>
            <span class="text-xs text-muted">SSC Official Solution Method</span>
          </div>
          <div class="sol-explanation-text mt-2">
            ${escapeHtml(pExplanation)}
          </div>
        </div>
      `;

      container.appendChild(card);
    });

    if (window.MathRenderer) {
      MathRenderer.render(container);
    }
  }

  function handleOptionClick(questionId, selectedLetter) {
    activeQuestionMode[questionId] = true;
    activeQuestionMode[`${questionId}_selected`] = selectedLetter;
    renderFilteredList();
  }

  function toggleExplanation(questionId) {
    activeQuestionMode[questionId] = !activeQuestionMode[questionId];
    renderFilteredList();
  }

  function jumpToQuestion(questionId) {
    // switch to All or specific subject if needed
    const q = (window.RepeatedPyqDB.getAll() || []).find(item => item.id === questionId);
    if (q) {
      activeSubject = 'All';
      // update tab pills
      document.querySelectorAll('#rpyqSubjectTabs .tab-pill').forEach(t => {
        t.classList.toggle('active', t.getAttribute('data-subject') === 'All');
      });
      renderFilteredList();
      setTimeout(() => {
        const el = document.getElementById(`rpyq_card_${questionId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('highlight-card');
          setTimeout(() => el.classList.remove('highlight-card'), 2000);
        }
      }, 100);
    }
  }

  function resetFilters() {
    activeSubject = 'All';
    activeRepeatType = 'All';
    sortBy = 'frequency-desc';
    searchQuery = '';

    const typeSelect = document.getElementById('rpyqTypeSelect');
    if (typeSelect) typeSelect.value = 'All';

    const sortSelect = document.getElementById('rpyqSortSelect');
    if (sortSelect) sortSelect.value = 'frequency-desc';

    const searchInput = document.getElementById('rpyqSearchInput');
    if (searchInput) searchInput.value = '';

    document.querySelectorAll('#rpyqSubjectTabs .tab-pill').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-subject') === 'All');
    });

    renderFilteredList();
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  return {
    init,
    render,
    handleOptionClick,
    toggleExplanation,
    jumpToQuestion,
    resetFilters
  };
})();

// Explicitly expose to window so app.js guards work
// (const at top-level script scope does NOT auto-attach to window in browsers)
window.RepeatedPYQ = RepeatedPYQ;

