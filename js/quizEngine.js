/**
 * SSC CGL MasterPrep — Quiz Engine & Exam Simulation (js/quizEngine.js)
 * Supports Full 100Q Mock Test (SSC CGL Tier-1 format), Topic Quizzes,
 * PYQ Archive, Mistake Revision, and Bookmark Practice.
 */

const QuizEngine = (function() {
  let activeQuiz = null;
  let timerInterval = null;
  let secondsRemaining = 0;
  let totalTimeSeconds = 0;

  // Sound generator using Web Audio API for feedback
  const AudioEngine = {
    playSuccess: () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1); // A5
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      } catch (e) {}
    },
    playWrong: () => {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(164.81, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      } catch (e) {}
    }
  };

  // Authentic SSC CGL Tier-1 Exam Blueprint Distribution (25 questions per section)
  const TIER1_BLUEPRINT = {
    English: [
      { topics: ['Spotting Errors'], target: 3 },
      { topics: ['Sentence Improvement'], target: 3 },
      { topics: ['Fill in the Blanks'], target: 2 },
      { topics: ['Idioms and Phrases'], target: 2 },
      { topics: ['One Word Substitution'], target: 2 },
      { topics: ['Synonyms'], target: 2 },
      { topics: ['Antonyms'], target: 2 },
      { topics: ['Spelling Errors'], target: 2 },
      { topics: ['Active and Passive Voice', 'Direct and Indirect Speech'], target: 2 },
      { topics: ['Para Jumbles'], target: 2 },
      { topics: ['Cloze Test', 'Reading Comprehension'], target: 3 }
    ],
    Maths: [
      { topics: ['Number System', 'HCF and LCM', 'Simplification'], target: 2 },
      { topics: ['Percentage', 'Profit and Loss', 'Discount', 'Simple and Compound Interest'], target: 5 },
      { topics: ['Ratio and Proportion', 'Partnership', 'Mixture and Alligation', 'Average'], target: 4 },
      { topics: ['Time and Work', 'Pipes and Cistern', 'Time, Speed and Distance', 'Boats and Streams'], target: 4 },
      { topics: ['Algebra'], target: 2 },
      { topics: ['Geometry'], target: 3 },
      { topics: ['Mensuration 2D & 3D'], target: 2 },
      { topics: ['Trigonometry', 'Height and Distance'], target: 2 },
      { topics: ['Data Interpretation'], target: 1 }
    ],
    Reasoning: [
      { topics: ['Analogy'], target: 3 },
      { topics: ['Classification / Odd One Out'], target: 2 },
      { topics: ['Series (Number & Alpha)'], target: 3 },
      { topics: ['Coding-Decoding'], target: 3 },
      { topics: ['Blood Relations'], target: 1 },
      { topics: ['Direction and Distance'], target: 1 },
      { topics: ['Syllogism', 'Statement and Assumptions'], target: 2 },
      { topics: ['Venn Diagrams'], target: 1 },
      { topics: ['Sitting Arrangement', 'Order and Ranking'], target: 3 },
      { topics: ['Mathematical Operations', 'Arithmetic Reasoning'], target: 3 },
      { topics: ['Clock and Calendar', 'Dice and Cube'], target: 1 },
      { topics: ['Figure Counting', 'Embedded Figures'], target: 2 }
    ],
    'GK/GS': [
      { topics: ['Ancient Indian History', 'Medieval Indian History', 'Modern History & Freedom Struggle'], target: 4 },
      { topics: ['Indian Polity & Constitution'], target: 4 },
      { topics: ['Indian Geography', 'World Geography'], target: 4 },
      { topics: ['Economics & Indian Economy'], target: 3 },
      { topics: ['Physics', 'Chemistry', 'Biology'], target: 5 },
      { topics: ['Environment and Ecology'], target: 1 },
      { topics: ['Art and Culture of India', 'Sports & Static GK', 'Books and Authors'], target: 4 }
    ]
  };

  // Sample questions according to authentic blueprint distribution
  function sampleSectionQuestions(subject, targetCount, allQuestions) {
    const secPool = allQuestions.filter(q => q.subject === subject);
    if (secPool.length <= targetCount) {
      return shuffleArray([...secPool]);
    }

    const rules = TIER1_BLUEPRINT[subject];
    if (!rules || rules.length === 0) {
      return shuffleArray([...secPool]).slice(0, targetCount);
    }

    const chosenIds = new Set();
    const result = [];
    const scale = targetCount / 25;

    rules.forEach(rule => {
      const needed = Math.max(1, Math.round(rule.target * scale));
      const matchingPool = shuffleArray(secPool.filter(q => 
        rule.topics.includes(q.topic) && !chosenIds.has(q.id)
      ));
      const picks = matchingPool.slice(0, needed);
      picks.forEach(q => {
        chosenIds.add(q.id);
        result.push(q);
      });
    });

    // Backfill from remaining questions of the same subject if needed
    if (result.length < targetCount) {
      const remaining = shuffleArray(secPool.filter(q => !chosenIds.has(q.id)));
      const extraNeeded = targetCount - result.length;
      result.push(...remaining.slice(0, extraNeeded));
    }

    // Trim to exact targetCount while preserving balance
    if (result.length > targetCount) {
      return result.slice(0, targetCount);
    }

    return result;
  }

  // 1. Start Full Mock Test (SSC CGL Tier-1 format)
  function startFullMock(qCount = 100, durationMinutes = 60) {
    const allQuestions = DB.getAllQuestions();
    if (allQuestions.length === 0) {
      App.showToast('Question bank is empty! Add or extract questions first.', 'warning');
      return;
    }

    const sections = ['Reasoning', 'GK/GS', 'Maths', 'English'];
    const perSectionCount = Math.floor(qCount / 4);
    let selectedQuestions = [];

    sections.forEach(sec => {
      const secQs = sampleSectionQuestions(sec, perSectionCount, allQuestions);
      selectedQuestions.push(...secQs);
    });

    // Fallback if total pool is small
    if (selectedQuestions.length === 0) {
      selectedQuestions = shuffleArray([...allQuestions]).slice(0, qCount);
    }

    initQuizSession({
      title: 'SSC CGL Tier-1 Full Mock Test',
      subtitle: `${selectedQuestions.length} Questions • ${durationMinutes} Minutes • Negative Marking (-0.50) • Balanced Pattern`,
      mode: 'Mock',
      questions: selectedQuestions,
      durationMinutes: durationMinutes,
      isExamPattern: true,
      hasSections: true
    });
  }

  // 2. Start Sectional Mock (e.g. Maths 25Q / 15m)
  function startSectionMock(subject, qCount = 25, durationMinutes = 15) {
    const allQuestions = DB.getAllQuestions();
    const secQs = sampleSectionQuestions(subject, qCount, allQuestions);
    if (secQs.length === 0) {
      App.showToast(`No questions found for ${subject}!`, 'warning');
      return;
    }

    initQuizSession({
      title: `${subject} Sectional Speed Test`,
      subtitle: `${secQs.length} Questions • ${durationMinutes} Minutes • SSC CGL Pattern`,
      mode: 'Mock',
      questions: secQs,
      durationMinutes: durationMinutes,
      isExamPattern: true,
      hasSections: false
    });
  }

  // 3. Start Topic Quiz
  function startTopicQuiz(subject, topic, qCount = 20) {
    const pool = DB.getQuestionsByFilter({ subject: subject, topic: topic });
    if (pool.length === 0) {
      App.showToast(`No questions found for topic ${topic}!`, 'warning');
      return;
    }

    const questions = shuffleArray([...pool]).slice(0, Math.min(qCount, pool.length));
    initQuizSession({
      title: `${topic}`,
      subtitle: `${subject} • Chapter Practice Drill`,
      mode: 'Topic',
      questions: questions,
      durationMinutes: Math.ceil(questions.length * 1.2), // ~72s per question
      isExamPattern: false,
      hasSections: false
    });
  }

  // 4. Start PYQ Practice Quiz
  function startPyqPractice(year = 'All', subject = 'All') {
    let pool = DB.getQuestionsByFilter({ year: year, subject: subject });
    if (pool.length === 0) {
      pool = DB.getAllQuestions();
    }

    const questions = shuffleArray([...pool]).slice(0, 25);
    initQuizSession({
      title: `SSC CGL PYQ Vault (${year !== 'All' ? year : 'Multi-Year'})`,
      subtitle: `${subject !== 'All' ? subject : 'All Subjects'} • Previous Year Question Archive`,
      mode: 'PYQ',
      questions: questions,
      durationMinutes: 20,
      isExamPattern: false,
      hasSections: false
    });
  }

  // 5. Start Mistake Notebook Practice
  function startMistakePractice() {
    const pool = DB.getMistakeQuestions();
    if (pool.length === 0) {
      App.showToast('No mistakes found in notebook! Great job on your accuracy.', 'success');
      return;
    }

    initQuizSession({
      title: 'Mistake Notebook — Revision & Mastery',
      subtitle: `${pool.length} Incorrect Questions Re-Attempt`,
      mode: 'Mistakes',
      questions: pool,
      durationMinutes: Math.ceil(pool.length * 1.5),
      isExamPattern: false,
      hasSections: false
    });
  }

  // 6. Start Bookmarks Practice
  function startBookmarkPractice() {
    const pool = DB.getBookmarkedQuestions();
    if (pool.length === 0) {
      App.showToast('No bookmarked questions! Star tricky questions to practice them here.', 'warning');
      return;
    }

    initQuizSession({
      title: 'Starred Bookmarks Practice',
      subtitle: `${pool.length} Saved Questions Drill`,
      mode: 'Bookmarks',
      questions: pool,
      durationMinutes: Math.ceil(pool.length * 1.5),
      isExamPattern: false,
      hasSections: false
    });
  }

  // Session Initializer
  function initQuizSession(config) {
    if (!config.questions || config.questions.length === 0) {
      App.showToast('Unable to start quiz: 0 questions available', 'danger');
      return;
    }

    totalTimeSeconds = (config.durationMinutes || 30) * 60;
    secondsRemaining = totalTimeSeconds;

    activeQuiz = {
      title: config.title,
      subtitle: config.subtitle,
      mode: config.mode,
      questions: config.questions,
      totalCount: config.questions.length,
      currentIndex: 0,
      isExamPattern: config.isExamPattern,
      hasSections: config.hasSections,
      userAnswers: {}, // { [qIndex]: 'A' | 'B' | 'C' | 'D' }
      reviewStatus: {}, // { [qIndex]: true }
      visitedStatus: { 0: true }, // { [qIndex]: true }
      startTime: Date.now(),
      isReviewMode: false
    };

    // UI Setup
    document.getElementById('quizTitle').textContent = activeQuiz.title;
    document.getElementById('quizSubtitle').textContent = activeQuiz.subtitle;
    document.getElementById('quizModeBadge').textContent = `SSC CGL ${activeQuiz.mode.toUpperCase()}`;
    document.getElementById('qTotalCount').textContent = activeQuiz.totalCount;

    // Show/hide section tabs
    const sectionTabs = document.getElementById('quizSectionTabs');
    if (activeQuiz.hasSections) {
      sectionTabs.style.display = 'flex';
      setupSectionTabs();
    } else {
      sectionTabs.style.display = 'none';
    }

    // Palette & Modal
    buildQuestionPalette();
    renderQuestion(0);
    startTimer();
    persistActiveQuiz();

    document.getElementById('quizPlayerModal').style.display = 'flex';
  }

  function persistActiveQuiz() {
    if (!activeQuiz || activeQuiz.isReviewMode) return;
    DB.saveActiveQuizSession({
      title: activeQuiz.title,
      subtitle: activeQuiz.subtitle,
      mode: activeQuiz.mode,
      questions: activeQuiz.questions,
      totalCount: activeQuiz.totalCount,
      currentIndex: activeQuiz.currentIndex,
      isExamPattern: activeQuiz.isExamPattern,
      hasSections: activeQuiz.hasSections,
      userAnswers: activeQuiz.userAnswers,
      reviewStatus: activeQuiz.reviewStatus,
      visitedStatus: activeQuiz.visitedStatus,
      startTime: activeQuiz.startTime,
      secondsRemaining: secondsRemaining,
      totalTimeSeconds: totalTimeSeconds
    });
  }

  function startTimer() {
    clearInterval(timerInterval);
    updateTimerDisplay();

    timerInterval = setInterval(() => {
      secondsRemaining--;
      updateTimerDisplay();

      // Periodically persist timer state every 5 seconds
      if (secondsRemaining % 5 === 0) {
        persistActiveQuiz();
      }

      if (secondsRemaining <= 0) {
        clearInterval(timerInterval);
        App.showToast('Time is up! Submitting your test automatically...', 'warning');
        submitQuiz();
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const mins = Math.floor(secondsRemaining / 60);
    const secs = secondsRemaining % 60;
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const timerEl = document.getElementById('quizTimerText');
    if (timerEl) {
      timerEl.textContent = timeStr;
      if (secondsRemaining <= 300) { // < 5 mins warning pulse
        document.getElementById('quizTimerBox').style.borderColor = '#ef4444';
      }
    }
  }

  function setupSectionTabs() {
    const tabs = document.querySelectorAll('.q-sec-tab');
    tabs.forEach(tab => {
      tab.onclick = () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const secName = tab.getAttribute('data-sec');
        // Jump to first question of this section
        const targetIdx = activeQuiz.questions.findIndex(q => q.subject === secName);
        if (targetIdx !== -1) {
          jumpToQuestion(targetIdx);
        }
      };
    });
  }

  function buildQuestionPalette() {
    const grid = document.getElementById('paletteGrid');
    grid.innerHTML = '';

    for (let i = 0; i < activeQuiz.totalCount; i++) {
      const btn = document.createElement('button');
      btn.className = 'pal-btn';
      btn.id = `palBtn_${i}`;
      btn.textContent = i + 1;
      btn.onclick = () => jumpToQuestion(i);
      grid.appendChild(btn);
    }
    updatePaletteStats();
  }

  function renderQuestion(index) {
    if (!activeQuiz || index < 0 || index >= activeQuiz.totalCount) return;

    activeQuiz.currentIndex = index;
    activeQuiz.visitedStatus[index] = true;

    const q = activeQuiz.questions[index];

    // Meta tags
    document.getElementById('qCurrentIndex').textContent = index + 1;
    document.getElementById('qSubjectBadge').textContent = q.subject || 'SSC CGL';
    document.getElementById('qTopicBadge').textContent = q.topic || 'General';
    document.getElementById('qDifficultyBadge').textContent = q.difficulty || 'Medium';
    document.getElementById('qYearBadge').textContent = q.year || 'PYQ';

    // Dynamic Question Type Badge (Synonym / Antonym)
    let qTypeBadge = document.getElementById('qQuestionTypeBadge');
    if (!qTypeBadge) {
      qTypeBadge = document.createElement('span');
      qTypeBadge.id = 'qQuestionTypeBadge';
      qTypeBadge.className = 'badge';
      const metaBox = document.querySelector('.quiz-q-meta');
      if (metaBox) {
        const topicEl = document.getElementById('qTopicBadge');
        if (topicEl && topicEl.nextSibling) {
          metaBox.insertBefore(qTypeBadge, topicEl.nextSibling);
        } else {
          metaBox.appendChild(qTypeBadge);
        }
      }
    }
    const qTextLower = (q.question || '').toLowerCase();
    const isSynonymQ = (q.topic === 'Synonyms' || qTextLower.includes('synonym'));
    const isAntonymQ = (q.topic === 'Antonyms' || qTextLower.includes('antonym'));
    if (qTypeBadge) {
      if (isSynonymQ) {
        qTypeBadge.style.display = 'inline-flex';
        qTypeBadge.style.alignItems = 'center';
        qTypeBadge.style.gap = '4px';
        qTypeBadge.style.background = 'rgba(14, 165, 233, 0.15)';
        qTypeBadge.style.color = '#0284c7';
        qTypeBadge.style.border = '1px solid rgba(14, 165, 233, 0.35)';
        qTypeBadge.style.fontWeight = '700';
        qTypeBadge.innerHTML = '<i class="fa-solid fa-spell-check"></i> SYNONYM';
      } else if (isAntonymQ) {
        qTypeBadge.style.display = 'inline-flex';
        qTypeBadge.style.alignItems = 'center';
        qTypeBadge.style.gap = '4px';
        qTypeBadge.style.background = 'rgba(245, 158, 11, 0.15)';
        qTypeBadge.style.color = '#d97706';
        qTypeBadge.style.border = '1px solid rgba(245, 158, 11, 0.35)';
        qTypeBadge.style.fontWeight = '700';
        qTypeBadge.innerHTML = '<i class="fa-solid fa-arrows-left-right"></i> ANTONYM';
      } else {
        qTypeBadge.style.display = 'none';
      }
    }

    // Bookmark icon status
    const isBm = DB.isBookmarked(q.id);
    const bmBtn = document.getElementById('qBookmarkBtn');
    bmBtn.innerHTML = isBm ? '<i class="fa-solid fa-bookmark text-primary"></i>' : '<i class="fa-regular fa-bookmark"></i>';

    // Question Text
    const qBox = document.getElementById('questionTextBox');
    if (window.MathRenderer) {
      MathRenderer.setContentAndRender(qBox, q.question);
    } else {
      qBox.textContent = q.question;
    }

    // Options Rendering
    const optContainer = document.getElementById('optionsContainer');
    optContainer.innerHTML = '';

    const optionKeys = ['A', 'B', 'C', 'D'];
    const currentAnswer = activeQuiz.userAnswers[index];

    (q.options || []).forEach((optText, optIdx) => {
      const key = optionKeys[optIdx] || String(optIdx + 1);
      const optDiv = document.createElement('div');
      optDiv.className = 'option-item';
      
      if (currentAnswer === key) {
        optDiv.classList.add('selected');
      }

      // If in review mode or practice instant feedback mode
      if (activeQuiz.isReviewMode) {
        if (key === q.correct) {
          optDiv.classList.add('correct-reveal');
        } else if (currentAnswer === key && key !== q.correct) {
          optDiv.classList.add('wrong-reveal');
        }
      }

      const processedOpt = window.MathRenderer ? MathRenderer.preprocess(optText) : optText;
      optDiv.innerHTML = `
        <div class="option-key">${key}</div>
        <div class="option-text">${escapeHtml(processedOpt)}</div>
      `;

      if (!activeQuiz.isReviewMode) {
        optDiv.onclick = () => selectOption(key);
      }

      optContainer.appendChild(optDiv);
    });

    if (window.MathRenderer) {
      MathRenderer.render(optContainer);
    }

    // Explanation Box
    const expBox = document.getElementById('explanationBox');
    if (activeQuiz.isReviewMode) {
      expBox.style.display = 'block';
      const rawSol = q.solution || 'No detailed explanation provided for this question.';
      const processedSol = window.MathRenderer ? MathRenderer.preprocess(rawSol) : rawSol;
      const expContent = document.getElementById('explanationContent');
      expContent.innerHTML = `
        <p><strong>Correct Answer: Option (${q.correct})</strong></p>
        <p class="mt-2">${escapeHtml(processedSol)}</p>
        ${App.incompleteSolutionNote(q)}
      `;
      if (window.MathRenderer) {
        MathRenderer.render(expContent);
      }
    } else {
      expBox.style.display = 'none';
    }

    // Previous / Next Button States
    document.getElementById('qPrevBtn').disabled = (index === 0);
    document.getElementById('qNextBtn').innerHTML = (index === activeQuiz.totalCount - 1) 
      ? 'Submit Test <i class="fa-solid fa-paper-plane"></i>' 
      : 'Save & Next <i class="fa-solid fa-chevron-right"></i>';

    // Update section tab highlight
    if (activeQuiz.hasSections) {
      document.querySelectorAll('.q-sec-tab').forEach(t => {
        if (t.getAttribute('data-sec') === q.subject) {
          t.classList.add('active');
        } else {
          t.classList.remove('active');
        }
      });
    }

    updatePaletteStats();
  }

  function selectOption(key) {
    if (!activeQuiz || activeQuiz.isReviewMode) return;
    const idx = activeQuiz.currentIndex;
    activeQuiz.userAnswers[idx] = key;
    renderQuestion(idx);

    // Audio cue
    const q = activeQuiz.questions[idx];
    if (activeQuiz.mode === 'Topic') {
      if (key === q.correct) AudioEngine.playSuccess();
      else AudioEngine.playWrong();
    }
  }

  function clearResponse() {
    if (!activeQuiz || activeQuiz.isReviewMode) return;
    delete activeQuiz.userAnswers[activeQuiz.currentIndex];
    renderQuestion(activeQuiz.currentIndex);
  }

  function markForReview() {
    if (!activeQuiz) return;
    const idx = activeQuiz.currentIndex;
    activeQuiz.reviewStatus[idx] = !activeQuiz.reviewStatus[idx];
    nextQuestion();
  }

  function toggleSolution() {
    const expBox = document.getElementById('explanationBox');
    if (expBox.style.display === 'none') {
      const q = activeQuiz.questions[activeQuiz.currentIndex];
      expBox.style.display = 'block';
      document.getElementById('explanationContent').innerHTML = `
        <p><strong>Correct Answer: Option (${q.correct})</strong></p>
        <p class="mt-2">${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.solution || 'Detailed step-by-step solution.') : (q.solution || 'Detailed step-by-step solution.'))}</p>
        ${App.incompleteSolutionNote(q)}
      `;
      if (window.MathRenderer) {
        MathRenderer.render(document.getElementById('explanationContent'));
      }
    } else {
      expBox.style.display = 'none';
    }
  }

  function toggleCurrentBookmark() {
    if (!activeQuiz) return;
    const q = activeQuiz.questions[activeQuiz.currentIndex];
    const added = DB.toggleBookmark(q.id);
    const bmBtn = document.getElementById('qBookmarkBtn');
    bmBtn.innerHTML = added ? '<i class="fa-solid fa-bookmark text-primary"></i>' : '<i class="fa-regular fa-bookmark"></i>';
    App.showToast(added ? 'Question bookmarked for revision!' : 'Bookmark removed', 'info');
    App.refreshAllData();
  }

  function nextQuestion() {
    if (!activeQuiz) return;
    if (activeQuiz.currentIndex < activeQuiz.totalCount - 1) {
      renderQuestion(activeQuiz.currentIndex + 1);
    } else {
      confirmSubmit();
    }
  }

  function prevQuestion() {
    if (!activeQuiz || activeQuiz.currentIndex <= 0) return;
    renderQuestion(activeQuiz.currentIndex - 1);
  }

  function jumpToQuestion(index) {
    if (!activeQuiz || index < 0 || index >= activeQuiz.totalCount) return;
    renderQuestion(index);
  }

  function updatePaletteStats() {
    if (!activeQuiz) return;

    let answered = 0;
    let unanswered = 0;
    let review = 0;
    let notVisited = 0;

    for (let i = 0; i < activeQuiz.totalCount; i++) {
      const btn = document.getElementById(`palBtn_${i}`);
      if (!btn) continue;

      btn.className = 'pal-btn';
      if (i === activeQuiz.currentIndex) {
        btn.classList.add('current');
      }

      const hasAnswer = !!activeQuiz.userAnswers[i];
      const isReview = !!activeQuiz.reviewStatus[i];
      const isVisited = !!activeQuiz.visitedStatus[i];

      if (isReview) {
        btn.classList.add('review');
        review++;
      } else if (hasAnswer) {
        btn.classList.add('answered');
        answered++;
      } else if (isVisited) {
        btn.classList.add('unanswered');
        unanswered++;
      } else {
        notVisited++;
      }
    }

    document.getElementById('palAnsweredCount').textContent = answered;
    document.getElementById('palUnansweredCount').textContent = unanswered;
    document.getElementById('palReviewCount').textContent = review;
    document.getElementById('palNotVisitedCount').textContent = notVisited;
  }

  function confirmSubmit() {
    const answeredCount = Object.keys(activeQuiz.userAnswers).length;
    const unansweredCount = activeQuiz.totalCount - answeredCount;
    
    if (confirm(`Are you sure you want to submit?\n\nAnswered: ${answeredCount}\nUnanswered: ${unansweredCount}`)) {
      submitQuiz();
    }
  }

  function submitQuiz() {
    clearInterval(timerInterval);

    const timeSpent = totalTimeSeconds - secondsRemaining;
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    const questionDetails = [];
    const subjectStats = {};

    activeQuiz.questions.forEach((q, idx) => {
      const userAns = activeQuiz.userAnswers[idx];
      const isCorrect = (userAns === q.correct);
      const isAttempted = !!userAns;

      if (!isAttempted) {
        skipped++;
      } else if (isCorrect) {
        correct++;
      } else {
        wrong++;
      }

      // Track by subject
      const sec = q.subject || 'General';
      if (!subjectStats[sec]) {
        subjectStats[sec] = { attempted: 0, correct: 0, wrong: 0, total: 0 };
      }
      subjectStats[sec].total++;
      if (isAttempted) {
        subjectStats[sec].attempted++;
        if (isCorrect) subjectStats[sec].correct++;
        else subjectStats[sec].wrong++;
      }

      questionDetails.push({
        questionId: q.id,
        userAnswer: userAns || null,
        correctAnswer: q.correct,
        isCorrect: isCorrect,
        subject: q.subject,
        topic: q.topic
      });
    });

    // Scoring: SSC CGL Tier 1 (+2 for correct, -0.50 for incorrect)
    const netScore = Math.max(0, (correct * 2) - (wrong * 0.5));
    const maxScore = activeQuiz.totalCount * 2;
    const totalAttempted = correct + wrong;
    const accuracy = totalAttempted > 0 ? Math.round((correct / totalAttempted) * 100) : 0;

    const attemptRecord = DB.saveAttempt({
      title: activeQuiz.title,
      mode: activeQuiz.mode,
      totalQuestions: activeQuiz.totalCount,
      attempted: totalAttempted,
      correct: correct,
      wrong: wrong,
      skipped: skipped,
      score: netScore,
      maxScore: maxScore,
      accuracy: accuracy,
      timeTakenSeconds: timeSpent,
      subjectBreakdown: subjectStats,
      questionDetails: questionDetails
    });

    DB.clearActiveQuizSession();

    showResultModal(attemptRecord);
    App.refreshAllData();

    if (accuracy >= 70 && typeof confetti === 'function') {
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.5 } });
    }
  }

  function showResultModal(record) {
    document.getElementById('resultQuizTitle').textContent = record.title;
    document.getElementById('resNetScore').textContent = `${record.score} / ${record.maxScore}`;
    document.getElementById('resMarksDetail').textContent = `+${record.correct * 2} Correct • -${(record.wrong * 0.5).toFixed(2)} Negative`;
    document.getElementById('resAccuracy').textContent = `${record.accuracy}%`;
    
    let comment = 'Good start! Practice more to boost speed.';
    if (record.accuracy >= 85) comment = 'Outstanding Accuracy! Top 1% Rank Material.';
    else if (record.accuracy >= 70) comment = 'Strong grasp! Focus on weak chapters.';
    document.getElementById('resAccuracyComment').textContent = comment;

    const mins = Math.floor(record.timeTakenSeconds / 60);
    const secs = record.timeTakenSeconds % 60;
    document.getElementById('resTimeTaken').textContent = `${mins}m ${secs}s`;

    const avgSpeed = record.attempted > 0 ? Math.round(record.timeTakenSeconds / record.attempted) : 0;
    document.getElementById('resSpeed').textContent = `${avgSpeed}s / question`;

    document.getElementById('resCorrectCount').textContent = record.correct;
    document.getElementById('resWrongCount').textContent = record.wrong;
    document.getElementById('resSkippedCount').textContent = record.skipped;

    // Subject breakdown table
    const tbody = document.getElementById('resSubjectTbody');
    tbody.innerHTML = '';
    for (const [subj, data] of Object.entries(record.subjectBreakdown || {})) {
      const subAcc = data.attempted > 0 ? Math.round((data.correct / data.attempted) * 100) : 0;
      const subScore = (data.correct * 2) - (data.wrong * 0.5);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${subj}</strong></td>
        <td>${data.attempted} / ${data.total}</td>
        <td class="text-success">${data.correct}</td>
        <td class="text-danger">${data.wrong}</td>
        <td><strong>${subAcc}%</strong></td>
        <td><span class="badge ${subScore >= 0 ? 'badge-success' : 'badge-danger'}">${subScore}</span></td>
      `;
      tbody.appendChild(tr);
    }

    document.getElementById('quizResultModal').style.display = 'flex';
  }

  function reviewAllSolutions() {
    document.getElementById('quizResultModal').style.display = 'none';
    activeQuiz.isReviewMode = true;
    renderQuestion(0);
  }

  function practiceTestMistakes() {
    document.getElementById('quizResultModal').style.display = 'none';
    document.getElementById('quizPlayerModal').style.display = 'none';
    startMistakePractice();
  }

  function closeResultModal() {
    document.getElementById('quizResultModal').style.display = 'none';
    document.getElementById('quizPlayerModal').style.display = 'none';
    DB.clearActiveQuizSession();
    activeQuiz = null;
  }

  function exitQuiz() {
    if (confirm('Are you sure you want to exit? Your current progress will be lost.')) {
      clearInterval(timerInterval);
      document.getElementById('quizPlayerModal').style.display = 'none';
      DB.clearActiveQuizSession();
      activeQuiz = null;
    }
  }

  function resumeActiveQuiz() {
    const saved = DB.getActiveQuizSession();
    if (!saved || !saved.questions || saved.questions.length === 0) {
      App.showToast('No active quiz found to resume', 'info');
      return false;
    }

    activeQuiz = {
      title: saved.title,
      subtitle: saved.subtitle,
      mode: saved.mode,
      questions: saved.questions,
      totalCount: saved.totalCount || saved.questions.length,
      currentIndex: saved.currentIndex || 0,
      isExamPattern: !!saved.isExamPattern,
      hasSections: !!saved.hasSections,
      userAnswers: saved.userAnswers || {},
      reviewStatus: saved.reviewStatus || {},
      visitedStatus: saved.visitedStatus || { 0: true },
      startTime: saved.startTime || Date.now(),
      isReviewMode: false
    };

    totalTimeSeconds = saved.totalTimeSeconds || 3600;
    secondsRemaining = typeof saved.secondsRemaining === 'number' ? saved.secondsRemaining : totalTimeSeconds;

    // UI Setup
    document.getElementById('quizTitle').textContent = activeQuiz.title;
    document.getElementById('quizSubtitle').textContent = activeQuiz.subtitle;
    document.getElementById('quizModeBadge').textContent = `SSC CGL ${activeQuiz.mode.toUpperCase()}`;
    document.getElementById('qTotalCount').textContent = activeQuiz.totalCount;

    const sectionTabs = document.getElementById('quizSectionTabs');
    if (activeQuiz.hasSections) {
      sectionTabs.style.display = 'flex';
      setupSectionTabs();
    } else {
      sectionTabs.style.display = 'none';
    }

    buildQuestionPalette();
    renderQuestion(activeQuiz.currentIndex || 0);
    startTimer();

    document.getElementById('quizPlayerModal').style.display = 'flex';
    App.showToast(`Resumed ${activeQuiz.title} (${Object.keys(activeQuiz.userAnswers).length}/${activeQuiz.totalCount} answered)`, 'info');
    return true;
  }

  function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return {
    startFullMock,
    startSectionMock,
    startTopicQuiz,
    startPyqPractice,
    startMistakePractice,
    startBookmarkPractice,
    selectOption,
    clearResponse,
    markForReview,
    toggleSolution,
    toggleCurrentBookmark,
    nextQuestion,
    prevQuestion,
    jumpToQuestion,
    confirmSubmit,
    reviewAllSolutions,
    practiceTestMistakes,
    closeResultModal,
    exitQuiz,
    resumeActiveQuiz
  };
})();
