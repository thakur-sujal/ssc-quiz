/**
 * SSC CGL MasterPrep — Practice Session Engine (js/practiceEngine.js)
 * Implements the explicit flow: Practice → Subject → Chapter → Quiz → Instant Solutions/Explanation.
 * Supports 1000+ questions per section, persistent resume, and per-question answer submission.
 */

const PracticeEngine = (function() {
  let activeSession = null;
  let questionTimerInterval = null;
  let currentQuestionTime = 0;

  // Sound generator
  const Sound = {
    correct: () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch (e) {}
    },
    wrong: () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, ctx.currentTime); // A3
        osc.frequency.setValueAtTime(174.61, ctx.currentTime + 0.1); // F3
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch (e) {}
    }
  };

  // 1. Level 1: Open Practice Hub
  function openPracticeHub() {
    App.navigateTo('practice-hub');
  }

  function renderPracticeHub() {
    // Check if there is an active session to resume
    const savedSession = DB.getActivePracticeSession();
    const heroCard = document.getElementById('resumePracticeHero');

    if (savedSession && savedSession.chapter) {
      if (heroCard) {
        heroCard.style.display = 'flex';
        document.getElementById('resumeHeroTitle').textContent = `${savedSession.subject} — ${savedSession.chapter}`;
        document.getElementById('resumeHeroSubtitle').textContent = `You were on Question ${(savedSession.currentQIndex || 0) + 1} of ${savedSession.totalQuestions || 1000}`;
        document.getElementById('resumeHeroAcc').textContent = `${savedSession.accuracy || 0}%`;
        document.getElementById('resumeHeroSolved').textContent = Object.keys(savedSession.answeredMap || {}).length;
        
        const totalMinutes = Math.round((savedSession.totalTimeSpentSeconds || 0) / 60);
        document.getElementById('resumeHeroTime').textContent = `${totalMinutes}m`;
      }
    } else {
      if (heroCard) heroCard.style.display = 'none';
    }

    // Subject stats and completed sections
    const subjects = DB.getSubjectsSummary();
    const completedChapters = DB.getCompletedChaptersList();

    const compSummary = document.getElementById('completedChaptersSummary');
    if (compSummary) compSummary.textContent = `${completedChapters.length} Chapters Mastered`;

    renderCompletedSectionsGrid(completedChapters);
  }

  function renderCompletedSectionsGrid(completedList) {
    const container = document.getElementById('completedSectionsGrid');
    if (!container) return;

    if (completedList.length === 0) {
      container.innerHTML = `
        <div class="empty-state-mini">
          <i class="fa-solid fa-list-check"></i>
          <p>Start a practice session in any subject to track completed chapters and mastery scores!</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    completedList.forEach(item => {
      const card = document.createElement('div');
      card.className = 'completed-ch-pill';
      card.innerHTML = `
        <div class="d-flex align-center gap-2">
          <i class="fa-solid fa-circle-check text-success"></i>
          <div>
            <strong>${item.chapter}</strong>
            <span class="text-xs text-muted d-block">${item.subject} • ${item.solvedCount} Qs Practiced</span>
          </div>
        </div>
        <div class="text-right">
          <span class="badge badge-success">${item.accuracy}% Accuracy</span>
        </div>
      `;
      container.appendChild(card);
    });
  }

  // 2. Level 2: Open Subject Section/Chapters Explorer
  function openSubjectChapters(subject) {
    // Keep App-level subject tracking in sync
    if (App && App.setActivePracticeSubject) App.setActivePracticeSubject(subject);
    document.getElementById('practiceSelectedSubjectTitle').textContent = `${subject} — Practice Chapters`;
    renderSubjectChapters(subject);
    App.navigateTo('practice-chapters');
  }

  function renderSubjectChapters(subject) {
    const container = document.getElementById('practiceChaptersGrid');
    if (!container) return;

    // Load this subject's questions first if they haven't arrived yet
    if (!DB.isSubjectLoaded(subject)) {
      container.innerHTML = `
        <div class="bank-loading-state" role="status">
          <div class="spinner-sm"></div><span>Loading ${escapeHtml(subject)} questions…</span>
        </div>
      `;
      DB.ensureSubjects([subject]).then(() => {
        const current = document.getElementById('practiceSelectedSubjectTitle');
        if (current && current.textContent.startsWith(`${subject} —`)) renderSubjectChapters(subject);
      }).catch(() => {
        container.innerHTML = '';
        App.showToast(`Could not load ${subject} questions. Check your connection and try again.`, 'danger');
      });
      return;
    }

    const searchTerm = (document.getElementById('practiceChapterSearch')?.value || '').toLowerCase();
    let chapters = DB.getChaptersForPractice(subject);

    if (searchTerm) {
      chapters = chapters.filter(c => c.name.toLowerCase().includes(searchTerm));
    }

    container.innerHTML = '';

    chapters.forEach(ch => {
      const card = document.createElement('div');
      card.className = 'practice-chapter-card';

      const progressPercent = ch.totalQuestions > 0 ? Math.round((ch.solvedCount / ch.totalQuestions) * 100) : 0;
      const isStarted = ch.solvedCount > 0;
      const isCompleted = ch.isCompleted || (ch.totalQuestions > 0 && progressPercent >= 100);

      // Sub-set options for chapters (>50 questions) or concise high-yield badge (<=50 questions)
      let setSelectorHtml = '';
      if (ch.totalQuestions > 50) {
        const totalSets = Math.ceil(ch.totalQuestions / 50);
        let optionsHtml = `<option value="all">Full Question Bank (All ${ch.totalQuestions} Qs)</option>`;
        for (let s = 0; s < totalSets; s++) {
          const sStart = s * 50;
          const sEnd = Math.min((s + 1) * 50, ch.totalQuestions);
          optionsHtml += `<option value="${sStart}-${sEnd}">Set ${s + 1} (Q ${sStart + 1}–${sEnd})</option>`;
        }
        setSelectorHtml = `
          <div class="p-ch-set-select-wrap mt-2">
            <div class="d-flex align-items-center justify-content-between mb-1" style="font-size:0.7rem; color:var(--text-muted);">
              <span><i class="fa-solid fa-layer-group text-accent"></i> Practice Sets (50 Qs):</span>
              <span class="badge badge-outline" style="font-size:0.65rem;">${totalSets} Sets</span>
            </div>
            <select class="p-ch-set-select" onchange="PracticeEngine.startChapterSetPractice('${ch.subject}', '${ch.name.replace(/'/g, "\\'")}', this.value)">
              <option value="none">-- Select Bite-Sized Set --</option>
              ${optionsHtml}
            </select>
          </div>
        `;
      } else {
        setSelectorHtml = `
          <div class="p-ch-concise-badge-wrap mt-2">
            <span class="badge badge-warning" style="font-size:0.68rem; display:inline-flex; align-items:center; gap:0.35rem; padding: 0.35rem 0.6rem; border-radius: var(--radius-sm);">
              <i class="fa-solid fa-crosshairs"></i> Concise High-Yield Drill (${ch.totalQuestions} Authentic Qs)
            </span>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="p-ch-header">
          <div class="p-ch-icon"><i class="fa-solid fa-book-bookmark"></i></div>
          <div class="p-ch-info">
            <h4>${ch.name}</h4>
            <span class="p-ch-sub">${ch.subject} • ${ch.totalQuestions} Unique Authentic Questions</span>
          </div>
          <span class="badge ${isCompleted ? 'badge-success' : (isStarted ? 'badge-accent' : 'badge-outline')}">
            ${isCompleted ? 'Completed' : (isStarted ? 'In Progress' : `${ch.totalQuestions} Qs`)}
          </span>
        </div>

        <div class="p-ch-stats-row mt-3">
          <div class="p-mini-stat">
            <span class="val text-bright">${ch.solvedCount} / ${ch.totalQuestions}</span>
            <span class="lbl">Questions Solved</span>
          </div>
          <div class="p-mini-stat">
            <span class="val text-accent">${ch.accuracy}%</span>
            <span class="lbl">Accuracy</span>
          </div>
          <div class="p-mini-stat">
            <span class="val text-success">${ch.correctCount}</span>
            <span class="lbl">Correct</span>
          </div>
        </div>

        <div class="progress-bar-wrap mt-3">
          <div class="progress-bar-fill" style="width: ${progressPercent}%;"></div>
        </div>

        ${setSelectorHtml}

        <div class="p-ch-footer mt-3">
          <button class="btn btn-primary w-100" onclick="PracticeEngine.startChapterPractice('${ch.subject}', '${ch.name.replace(/'/g, "\\'")}', ${ch.lastQIndex || 0})">
            <i class="fa-solid ${isStarted ? 'fa-play' : 'fa-bolt'}"></i> ${isStarted ? `Resume from Q${ch.lastQIndex + 1}` : 'Start Practice'}
          </button>
          <button class="btn btn-outline btn-sm" title="Restart from Question 1" onclick="PracticeEngine.startChapterPractice('${ch.subject}', '${ch.name.replace(/'/g, "\\'")}', 0, true)">
            <i class="fa-solid fa-rotate-right"></i> Q1
          </button>
        </div>
      `;

      container.appendChild(card);
    });
  }

  // 3. Level 3: Launch Practice Runner (Interactive Quiz)
  function startChapterPractice(subject, chapterName, startIndex = 0, forceRestart = false, setFilter = null) {
    // e.g. resuming a session from the banner before its subject has loaded
    if (!DB.isSubjectLoaded(subject)) {
      App.showToast(`Loading ${subject} questions…`, 'info');
      DB.ensureSubjects([subject])
        .then(() => startChapterPractice(subject, chapterName, startIndex, forceRestart, setFilter))
        .catch(() => App.showToast(`Could not load ${subject} questions. Check your connection and try again.`, 'danger'));
      return;
    }

    let questions = DB.getQuestionsForChapter(subject, chapterName);
    if (!questions || questions.length === 0) {
      App.showToast(`No questions found for chapter: ${chapterName}. Extract from PDF or check admin bank.`, 'warning');
      return;
    }

    let setName = '';
    if (setFilter && setFilter.start !== undefined && setFilter.end !== undefined) {
      questions = questions.slice(setFilter.start, setFilter.end);
      setName = setFilter.name || `Q ${setFilter.start + 1}–${setFilter.end}`;
    }

    let session = DB.getActivePracticeSession();

    // Check if resuming existing or creating new
    if (!forceRestart && !setFilter && session && session.subject === subject && session.chapter === chapterName) {
      activeSession = session;
      activeSession.questions = questions;
      activeSession.totalQuestions = questions.length;
    } else {
      activeSession = {
        id: `sess_${subject}_${chapterName}_${Date.now()}`,
        subject: subject,
        chapter: chapterName,
        setName: setName,
        currentQIndex: startIndex,
        totalQuestions: questions.length,
        questions: questions,
        answeredMap: {}, // { [qId]: { selected, correct, isCorrect, timeTaken } }
        score: 0,
        correctCount: 0,
        wrongCount: 0,
        accuracy: 0,
        totalTimeSpentSeconds: 0,
        startedAt: Date.now(),
        lastUpdated: Date.now()
      };
      DB.saveActivePracticeSession(activeSession);
    }

    // Switch to Practice Runner Screen
    const titleSuffix = activeSession.setName ? ` (${activeSession.setName})` : '';
    document.getElementById('runnerChapterTitle').textContent = `${chapterName}${titleSuffix}`;
    document.getElementById('runnerSubjectSubtitle').textContent = `${subject} • Chapter Practice (${activeSession.questions.length} Authentic Questions Pool)`;
    App.navigateTo('practice-runner');

    renderPracticeQuestion(activeSession.currentQIndex || 0);
  }

  // Set-based practice launcher
  function startChapterSetPractice(subject, chapterName, setValue) {
    if (!setValue || setValue === 'none') return;
    if (setValue === 'all') {
      startChapterPractice(subject, chapterName, 0, true);
      return;
    }
    const parts = setValue.split('-');
    const start = parseInt(parts[0], 10);
    const end = parseInt(parts[1], 10);
    const setNum = Math.floor(start / 50) + 1;
    startChapterPractice(subject, chapterName, 0, true, {
      start: start,
      end: end,
      name: `Set ${setNum} (Q ${start + 1}–${end})`
    });
  }

  // Resume active practice shortcut
  function resumeActivePractice() {
    const saved = DB.getActivePracticeSession();
    if (saved && saved.subject && saved.chapter) {
      startChapterPractice(saved.subject, saved.chapter, saved.currentQIndex || 0);
    } else {
      // Default to first Maths chapter
      startChapterPractice('Maths', 'Percentage', 0);
    }
  }

  // Render Single Question in Practice Runner
  function renderPracticeQuestion(index) {
    if (!activeSession || index < 0 || index >= activeSession.questions.length) return;

    activeSession.currentQIndex = index;
    const q = activeSession.questions[index];

    // Reset question timer
    startQuestionTimer();

    // Meta Tags
    document.getElementById('runnerQCounter').textContent = `Question ${index + 1} of ${activeSession.totalQuestions}`;
    document.getElementById('runnerSubjectBadge').textContent = q.subject || activeSession.subject;
    document.getElementById('runnerTopicBadge').textContent = q.topic || activeSession.chapter;
    document.getElementById('runnerDifficultyBadge').textContent = q.difficulty || 'Medium';
    document.getElementById('runnerExamTag').textContent = q.year || 'SSC CGL Practice';
    document.getElementById('runnerQuestionId').textContent = q.id;

    // Question Type Indicator Badge (Synonym / Antonym / Standard)
    let typeBadge = document.getElementById('runnerQuestionTypeBadge');
    if (!typeBadge) {
      typeBadge = document.createElement('span');
      typeBadge.id = 'runnerQuestionTypeBadge';
      typeBadge.className = 'badge';
      const topicBadge = document.getElementById('runnerTopicBadge');
      const metaContainer = topicBadge ? topicBadge.parentElement : null;
      if (metaContainer) {
        if (topicBadge.nextSibling) {
          metaContainer.insertBefore(typeBadge, topicBadge.nextSibling);
        } else {
          metaContainer.appendChild(typeBadge);
        }
      }
    }
    const qLower = (q.question || '').toLowerCase();
    const isSyn = (q.topic === 'Synonyms' || qLower.includes('synonym'));
    const isAnt = (q.topic === 'Antonyms' || qLower.includes('antonym'));
    if (typeBadge) {
      if (isSyn) {
        typeBadge.style.display = 'inline-flex';
        typeBadge.style.alignItems = 'center';
        typeBadge.style.gap = '4px';
        typeBadge.style.background = 'rgba(14, 165, 233, 0.15)';
        typeBadge.style.color = '#0284c7';
        typeBadge.style.border = '1px solid rgba(14, 165, 233, 0.35)';
        typeBadge.style.fontWeight = '700';
        typeBadge.innerHTML = '<i class="fa-solid fa-spell-check"></i> SYNONYM (Similar Meaning)';
      } else if (isAnt) {
        typeBadge.style.display = 'inline-flex';
        typeBadge.style.alignItems = 'center';
        typeBadge.style.gap = '4px';
        typeBadge.style.background = 'rgba(245, 158, 11, 0.15)';
        typeBadge.style.color = '#d97706';
        typeBadge.style.border = '1px solid rgba(245, 158, 11, 0.35)';
        typeBadge.style.fontWeight = '700';
        typeBadge.innerHTML = '<i class="fa-solid fa-arrows-left-right"></i> ANTONYM (Opposite Meaning)';
      } else {
        typeBadge.style.display = 'none';
      }
    }

    // Accuracy Indicator
    const answeredCount = Object.keys(activeSession.answeredMap || {}).length;
    const acc = answeredCount > 0 ? Math.round((activeSession.correctCount / answeredCount) * 100) : 0;
    activeSession.accuracy = acc;
    document.getElementById('runnerAccuracyText').textContent = `${acc}% Acc (${activeSession.correctCount}/${answeredCount})`;

    // Bookmark Icon Status
    const isBm = DB.isBookmarked(q.id);
    const bmBtn = document.getElementById('runnerBookmarkBtn');
    bmBtn.innerHTML = isBm ? '<i class="fa-solid fa-bookmark text-primary"></i>' : '<i class="fa-regular fa-bookmark"></i>';

    // Question Text
    const qEl = document.getElementById('runnerQuestionText');
    if (window.MathRenderer) {
      MathRenderer.setContentAndRender(qEl, q.question);
    } else {
      qEl.textContent = q.question;
    }

    // Render 4 Options
    const optContainer = document.getElementById('runnerOptionsContainer');
    optContainer.innerHTML = '';

    const optionKeys = ['A', 'B', 'C', 'D'];
    const previouslyAnswered = activeSession.answeredMap[q.id];

    (q.options || []).forEach((optText, optIdx) => {
      const key = optionKeys[optIdx] || String(optIdx + 1);
      const optDiv = document.createElement('div');
      optDiv.className = 'option-item';
      optDiv.setAttribute('data-option-key', key);

      const processedOpt = window.MathRenderer ? MathRenderer.preprocess(optText) : optText;
      optDiv.innerHTML = `
        <div class="option-key">${key}</div>
        <div class="option-text">${escapeHtml(processedOpt)}</div>
      `;

      if (previouslyAnswered) {
        // If already submitted previously
        if (key === q.correct) {
          optDiv.classList.add('correct-reveal');
        } else if (previouslyAnswered.selected === key && key !== q.correct) {
          optDiv.classList.add('wrong-reveal');
        }
      } else {
        // Active clickable option
        optDiv.onclick = () => selectOption(key);
      }

      optContainer.appendChild(optDiv);
    });

    if (window.MathRenderer) {
      MathRenderer.render(optContainer);
    }

    // Check if already answered
    const solutionCard = document.getElementById('runnerSolutionCard');
    const actionRow = document.getElementById('runnerSubmitActionRow');

    if (previouslyAnswered) {
      showInstantSolution(q, previouslyAnswered.selected, previouslyAnswered.isCorrect);
      actionRow.style.display = 'none';
    } else {
      solutionCard.style.display = 'none';
      actionRow.style.display = 'flex';
      selectedOptionKey = null;
    }

    // Persist current position
    DB.saveActivePracticeSession(activeSession);
  }

  let selectedOptionKey = null;

  function selectOption(key) {
    const q = activeSession.questions[activeSession.currentQIndex];
    if (activeSession.answeredMap[q.id]) return; // already submitted

    selectedOptionKey = key;
    const allOpts = document.querySelectorAll('#runnerOptionsContainer .option-item');
    allOpts.forEach(opt => {
      if (opt.getAttribute('data-option-key') === key) opt.classList.add('selected');
      else opt.classList.remove('selected');
    });
  }

  // Submit Answer & Reveal Instant Solution
  function submitCurrentAnswer() {
    if (!selectedOptionKey) {
      App.showToast('Please select an option before submitting', 'warning');
      return;
    }

    clearInterval(questionTimerInterval);

    const q = activeSession.questions[activeSession.currentQIndex];
    const isCorrect = (selectedOptionKey === q.correct);

    // Update session record
    activeSession.answeredMap[q.id] = {
      selected: selectedOptionKey,
      correct: q.correct,
      isCorrect: isCorrect,
      timeTaken: currentQuestionTime,
      timestamp: Date.now()
    };

    if (isCorrect) {
      activeSession.correctCount++;
      activeSession.score += 2;
      Sound.correct();
    } else {
      activeSession.wrongCount++;
      activeSession.score -= 0.5;
      Sound.wrong();
      // Register in mistake notebook
      DB.addMistake(q.id);
    }

    activeSession.totalTimeSpentSeconds += currentQuestionTime;
    activeSession.lastUpdated = Date.now();

    // Save to Database
    DB.saveActivePracticeSession(activeSession);
    DB.updateChapterProgress(activeSession.subject, activeSession.chapter, activeSession);

    // Reveal Solution Card
    showInstantSolution(q, selectedOptionKey, isCorrect);

    // Update options visually
    const allOpts = document.querySelectorAll('#runnerOptionsContainer .option-item');
    allOpts.forEach(opt => {
      const key = opt.getAttribute('data-option-key');
      opt.onclick = null; // freeze selection
      if (key === q.correct) {
        opt.classList.add('correct-reveal');
      } else if (key === selectedOptionKey && !isCorrect) {
        opt.classList.add('wrong-reveal');
      }
    });

    document.getElementById('runnerSubmitActionRow').style.display = 'none';
  }

  // 4. Level 4: Instant Solution & Step-by-Step Explanation Card
  function showInstantSolution(q, userKey, isCorrect) {
    const card = document.getElementById('runnerSolutionCard');
    const statusIcon = document.getElementById('runnerSolStatusIcon');
    const statusText = document.getElementById('runnerSolStatusText');
    const subText = document.getElementById('runnerSolSubText');
    const expText = document.getElementById('runnerSolutionExplanation');

    card.style.display = 'block';

    const correctIdx = ['A', 'B', 'C', 'D'].indexOf(q.correct);
    const correctOptText = (q.options && correctIdx >= 0 && q.options[correctIdx]) ? `: <strong>${escapeHtml(q.options[correctIdx])}</strong>` : '';

    if (isCorrect) {
      statusIcon.innerHTML = '<i class="fa-solid fa-circle-check text-success"></i>';
      statusText.textContent = 'Correct Answer! (+2 Marks)';
      statusText.className = 'text-success';
      if (subText) {
        subText.innerHTML = `Correct Option: <strong>(${q.correct})</strong>${correctOptText}`;
      }
    } else {
      statusIcon.innerHTML = '<i class="fa-solid fa-circle-xmark text-danger"></i>';
      statusText.textContent = `Incorrect Answer! (-0.5 Marks)`;
      statusText.className = 'text-danger';
      if (subText) {
        const userIdx = ['A', 'B', 'C', 'D'].indexOf(userKey);
        const userOptText = (q.options && userIdx >= 0 && q.options[userIdx]) ? `: <strong>${escapeHtml(q.options[userIdx])}</strong>` : '';
        subText.innerHTML = `You chose (${userKey})${userOptText} &bull; Correct Option: <strong>(${q.correct})</strong>${correctOptText}`;
      }
    }

    const rawSol = q.solution || `Correct Option is (${q.correct}). Apply standard formula and elimination method.`;
    const formattedSol = window.MathRenderer ? MathRenderer.preprocess(rawSol) : rawSol;

    expText.innerHTML = `
      <div class="exp-solution-body">
        <p class="mb-2"><strong>Method & Logic:</strong></p>
        <p style="white-space: pre-wrap; line-height: 1.6;">${escapeHtml(formattedSol)}</p>
        ${App.incompleteSolutionNote(q)}
      </div>
    `;

    if (window.MathRenderer) {
      MathRenderer.render(expText);
    }

    // Confetti on high streak
    if (isCorrect && activeSession.correctCount % 5 === 0 && typeof confetti === 'function') {
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.8 } });
    }
  }

  function nextQuestion() {
    if (!activeSession) return;
    if (activeSession.currentQIndex < activeSession.totalQuestions - 1) {
      renderPracticeQuestion(activeSession.currentQIndex + 1);
    } else {
      finishChapter();
    }
  }

  function prevQuestion() {
    if (!activeSession || activeSession.currentQIndex <= 0) return;
    renderPracticeQuestion(activeSession.currentQIndex - 1);
  }

  function skipQuestion() {
    nextQuestion();
  }

  function finishChapter() {
    clearInterval(questionTimerInterval);
    DB.markChapterCompleted(activeSession.subject, activeSession.chapter, activeSession);
    App.showToast(`Congratulations! You completed ${activeSession.chapter}!`, 'success');
    if (typeof confetti === 'function') confetti({ particleCount: 150, spread: 90 });
    openSubjectChapters(activeSession.subject);
  }

  function exitPracticeRunner() {
    clearInterval(questionTimerInterval);
    if (activeSession) {
      DB.saveActivePracticeSession(activeSession);
      openSubjectChapters(activeSession.subject);
    } else {
      App.navigateTo('practice-hub');
    }
  }

  function toggleBookmark() {
    if (!activeSession) return;
    const q = activeSession.questions[activeSession.currentQIndex];
    const added = DB.toggleBookmark(q.id);
    const bmBtn = document.getElementById('runnerBookmarkBtn');
    bmBtn.innerHTML = added ? '<i class="fa-solid fa-bookmark text-primary"></i>' : '<i class="fa-regular fa-bookmark"></i>';
    App.showToast(added ? 'Question bookmarked for revision!' : 'Bookmark removed', 'info');
    App.refreshAllData();
  }

  function startQuestionTimer() {
    clearInterval(questionTimerInterval);
    currentQuestionTime = 0;
    updateQuestionTimerUI();

    questionTimerInterval = setInterval(() => {
      currentQuestionTime++;
      updateQuestionTimerUI();
    }, 1000);
  }

  function updateQuestionTimerUI() {
    const mins = Math.floor(currentQuestionTime / 60);
    const secs = currentQuestionTime % 60;
    const timerEl = document.getElementById('runnerQuestionTimer');
    if (timerEl) {
      timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  return {
    openPracticeHub,
    renderPracticeHub,
    openSubjectChapters,
    renderSubjectChapters,
    startChapterPractice,
    startChapterSetPractice,
    resumeActivePractice,
    selectOption,
    submitCurrentAnswer,
    nextQuestion,
    prevQuestion,
    skipQuestion,
    toggleBookmark,
    exitPracticeRunner
  };
})();
