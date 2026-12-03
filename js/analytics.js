/**
 * SSC CGL MasterPrep — Analytics & Progress Visualizer (js/analytics.js)
 * Visualizes subject mastery, score trends, weak topic alerts, and readiness.
 */

const Analytics = (function() {
  let radarChartInstance = null;
  let scoreTrendInstance = null;
  let accuracyBarInstance = null;
  let timeDoughnutInstance = null;

  function renderAll() {
    const attempts = DB.getAllAttempts();
    const allQuestions = DB.getAllQuestions();
    const mistakes = DB.getMistakeQuestions();

    updateSummaryCards(attempts, allQuestions, mistakes);
    renderRadarChart(attempts);
    renderScoreTrendChart(attempts);
    renderAccuracyBarChart(attempts);
    renderTimeDoughnutChart(attempts);
  }

  function updateSummaryCards(attempts, allQuestions, mistakes) {
    let totalAttempted = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalTime = 0;

    attempts.forEach(att => {
      totalAttempted += (att.attempted || 0);
      totalCorrect += (att.correct || 0);
      totalWrong += (att.wrong || 0);
      totalTime += (att.timeTakenSeconds || 0);
    });

    const overallAccuracy = totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : 0;
    const avgSpeed = totalAttempted > 0 ? Math.round(totalTime / totalAttempted) : 0;

    // Header pills
    const hSolved = document.getElementById('headerSolvedCount');
    const hAcc = document.getElementById('headerAccuracy');
    if (hSolved) hSolved.textContent = totalAttempted;
    if (hAcc) hAcc.textContent = `${overallAccuracy}%`;

    // Analytics cards
    const statAttempts = document.getElementById('statTotalAttempts');
    const statCorrect = document.getElementById('statCorrectCount');
    const statWrong = document.getElementById('statWrongCount');
    const statSpeed = document.getElementById('statAvgSpeed');

    if (statAttempts) statAttempts.textContent = totalAttempted;
    if (statCorrect) statCorrect.textContent = totalCorrect;
    if (statWrong) statWrong.textContent = totalWrong;
    if (statSpeed) statSpeed.textContent = `${avgSpeed}s`;

    // Hero readiness calculation
    const heroReadiness = document.getElementById('heroExamReadiness');
    const heroReadinessText = document.getElementById('heroReadinessText');
    const heroTotalQ = document.getElementById('heroTotalQuestions');
    const heroActiveTopics = document.getElementById('heroMasteredTopics');

    if (heroTotalQ) heroTotalQ.textContent = allQuestions.length;

    // Readiness score combines accuracy & volume of attempts
    const readinessScore = Math.min(100, Math.round((overallAccuracy * 0.7) + (Math.min(attempts.length, 10) * 3)));
    if (heroReadinessText) heroReadinessText.textContent = `${readinessScore}%`;
    if (heroReadiness) heroReadiness.style.setProperty('--progress', `${(readinessScore / 100) * 360}deg`);

    const topicsSummary = DB.getTopicsBySubject('All');
    if (heroActiveTopics) heroActiveTopics.textContent = `${topicsSummary.length}/48`;

    // Render Weak Topics in Dashboard
    renderWeakTopicsWidget(attempts, mistakes);
    renderRecentAttemptsWidget(attempts);
  }

  function renderWeakTopicsWidget(attempts, mistakes) {
    const listEl = document.getElementById('weakTopicsList');
    const badgeEl = document.getElementById('weakTopicCountBadge');
    if (!listEl) return;

    // Group mistakes by topic
    const topicMistakeCounts = {};
    mistakes.forEach(q => {
      const top = q.topic || 'General';
      topicMistakeCounts[top] = (topicMistakeCounts[top] || 0) + 1;
    });

    const sortedWeak = Object.entries(topicMistakeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    if (badgeEl) badgeEl.textContent = `${sortedWeak.length} Focus Areas`;

    if (sortedWeak.length === 0) {
      listEl.innerHTML = `
        <div class="text-center text-muted" style="padding: 1.5rem 0;">
          <i class="fa-solid fa-circle-check text-success" style="font-size: 1.5rem; margin-bottom: 0.5rem; display: block;"></i>
          No weak topics identified yet. Start practicing to generate topic insights!
        </div>
      `;
      return;
    }

    listEl.innerHTML = '';
    sortedWeak.forEach(([topic, count]) => {
      const item = document.createElement('div');
      item.className = 'weak-topic-item';
      item.innerHTML = `
        <div class="weak-topic-info">
          <h5>${topic}</h5>
          <span><i class="fa-solid fa-triangle-exclamation"></i> ${count} incorrect attempts recorded</span>
        </div>
        <button class="btn btn-sm btn-subtle" onclick="QuizEngine.startTopicQuiz('Maths', '${topic}', 15)">
          Drill Now
        </button>
      `;
      listEl.appendChild(item);
    });
  }

  function renderRecentAttemptsWidget(attempts) {
    const listEl = document.getElementById('recentAttemptsList');
    if (!listEl) return;

    const recent = attempts.slice(0, 4);
    if (recent.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state-mini">
          <i class="fa-solid fa-pen-nib"></i>
          <p>No tests taken yet. Start with a Topic Quiz or 100Q Mock Test!</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = '';
    recent.forEach(att => {
      const d = new Date(att.date);
      const timeStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const item = document.createElement('div');
      item.className = 'recent-attempt-item';
      item.innerHTML = `
        <div class="attempt-info">
          <h5>${att.title}</h5>
          <span>${timeStr} • ${att.attempted} Qs Attempted</span>
        </div>
        <div class="attempt-score">
          <div class="score-text">${att.score} Marks</div>
          <div class="acc-text">${att.accuracy}% Accuracy</div>
        </div>
      `;
      listEl.appendChild(item);
    });
  }

  // 1. Radar Chart: Subject Mastery
  function renderRadarChart(attempts) {
    const ctx = document.getElementById('subjectRadarChart');
    if (!ctx) return;

    // Calculate subject accuracies
    const subjStats = { Maths: { c: 0, t: 0 }, English: { c: 0, t: 0 }, Reasoning: { c: 0, t: 0 }, 'GK/GS': { c: 0, t: 0 } };

    attempts.forEach(att => {
      for (const [subj, data] of Object.entries(att.subjectBreakdown || {})) {
        if (subjStats[subj]) {
          subjStats[subj].c += data.correct || 0;
          subjStats[subj].t += data.attempted || 0;
        }
      }
    });

    const getAcc = (s) => (subjStats[s].t > 0 ? Math.round((subjStats[s].c / subjStats[s].t) * 100) : 60);

    const radarData = {
      labels: ['Quantitative (Maths)', 'English Comprehension', 'Reasoning & GI', 'General Awareness (GK)'],
      datasets: [{
        label: 'Subject Mastery %',
        data: [getAcc('Maths'), getAcc('English'), getAcc('Reasoning'), getAcc('GK/GS')],
        backgroundColor: 'rgba(99, 102, 241, 0.25)',
        borderColor: '#6366f1',
        pointBackgroundColor: '#8b5cf6',
        pointBorderColor: '#fff',
        pointHoverBackgroundColor: '#fff',
        pointHoverBorderColor: '#8b5cf6',
        borderWidth: 2
      }]
    };

    if (radarChartInstance) radarChartInstance.destroy();
    radarChartInstance = new Chart(ctx, {
      type: 'radar',
      data: radarData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            angleLines: { color: 'rgba(255, 255, 255, 0.08)' },
            grid: { color: 'rgba(255, 255, 255, 0.08)' },
            pointLabels: { color: '#94a3b8', font: { size: 11, weight: '600' } },
            ticks: { display: false, min: 0, max: 100 }
          }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  // 2. Line Chart: Score Trend
  function renderScoreTrendChart(attempts) {
    const ctx = document.getElementById('scoreTrendChart');
    if (!ctx) return;

    const recent = [...attempts].reverse().slice(-10);
    const labels = recent.length > 0 ? recent.map((_, i) => `Test ${i + 1}`) : ['Test 1', 'Test 2', 'Test 3', 'Test 4', 'Test 5'];
    const scores = recent.length > 0 ? recent.map(r => r.score) : [0, 0, 0, 0, 0];

    if (scoreTrendInstance) scoreTrendInstance.destroy();
    scoreTrendInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: 'Net Score',
          data: scores,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#10b981'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#64748b' } },
          y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#64748b' }, beginAtZero: true }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  // 3. Bar Chart: Subject Accuracy
  function renderAccuracyBarChart(attempts) {
    const ctx = document.getElementById('subjectAccuracyBarChart');
    if (!ctx) return;

    const subjStats = { Maths: { c: 0, t: 0 }, English: { c: 0, t: 0 }, Reasoning: { c: 0, t: 0 }, 'GK/GS': { c: 0, t: 0 } };
    attempts.forEach(att => {
      for (const [subj, data] of Object.entries(att.subjectBreakdown || {})) {
        if (subjStats[subj]) {
          subjStats[subj].c += data.correct || 0;
          subjStats[subj].t += data.attempted || 0;
        }
      }
    });

    const getAcc = (s) => (subjStats[s].t > 0 ? Math.round((subjStats[s].c / subjStats[s].t) * 100) : 0);

    if (accuracyBarInstance) accuracyBarInstance.destroy();
    accuracyBarInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Maths', 'English', 'Reasoning', 'GK/GS'],
        datasets: [{
          label: 'Accuracy %',
          data: [getAcc('Maths'), getAcc('English'), getAcc('Reasoning'), getAcc('GK/GS')],
          backgroundColor: ['#3b82f6', '#ec4899', '#8b5cf6', '#10b981'],
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748b' } },
          y: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#64748b' }, max: 100, beginAtZero: true }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  // 4. Doughnut Chart: Time Investment
  function renderTimeDoughnutChart(attempts) {
    const ctx = document.getElementById('timeInvestmentDoughnutChart');
    if (!ctx) return;

    if (timeDoughnutInstance) timeDoughnutInstance.destroy();
    timeDoughnutInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Maths', 'English', 'Reasoning', 'GK/GS'],
        datasets: [{
          data: [35, 25, 25, 15],
          backgroundColor: ['#3b82f6', '#ec4899', '#8b5cf6', '#10b981'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: '#94a3b8', font: { size: 11 } } }
        },
        cutout: '68%'
      }
    });
  }

  return {
    renderAll
  };
})();
