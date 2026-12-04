/**
 * SSC CGL MasterPrep — Admin Panel & Question Bank Manager (js/admin.js)
 * Review, edit, approve, filter, and import/export questions.
 */

const Admin = (function() {
  let currentPage = 1;
  const pageSize = 20;

  function init() {
    setupFilterListeners();
    renderTable();
  }

  function setupFilterListeners() {
    const searchInput = document.getElementById('adminSearchInput');
    const subjSelect = document.getElementById('adminSubjectFilter');
    const topicSelect = document.getElementById('adminTopicFilter');
    const diffSelect = document.getElementById('adminDifficultyFilter');
    const statusSelect = document.getElementById('adminStatusFilter');

    if (searchInput) searchInput.oninput = debounce(() => { currentPage = 1; renderTable(); }, 250);
    if (subjSelect) {
      subjSelect.onchange = () => {
        populateTopicDropdown(subjSelect.value);
        currentPage = 1;
        renderTable();
      };
    }
    if (topicSelect) topicSelect.onchange = () => { currentPage = 1; renderTable(); };
    if (diffSelect) diffSelect.onchange = () => { currentPage = 1; renderTable(); };
    if (statusSelect) statusSelect.onchange = () => { currentPage = 1; renderTable(); };

    const qInput = document.getElementById('editQuestionText');
    if (qInput) {
      qInput.addEventListener('input', debounce(updateMathPreview, 100));
    }
  }

  function populateTopicDropdown(subject) {
    const topicSelect = document.getElementById('adminTopicFilter');
    if (!topicSelect) return;

    const topics = DB.getTopicsBySubject(subject);
    topicSelect.innerHTML = '<option value="All">All Chapters</option>';
    topics.forEach(t => {
      const opt = document.createElement('option');
      opt.value = t.name;
      opt.textContent = `${t.name} (${t.count})`;
      topicSelect.appendChild(opt);
    });
  }

  function renderTable() {
    const tbody = document.getElementById('adminQuestionsTbody');
    if (!tbody) return;

    const filters = {
      search: document.getElementById('adminSearchInput')?.value || '',
      subject: document.getElementById('adminSubjectFilter')?.value || 'All',
      topic: document.getElementById('adminTopicFilter')?.value || 'All',
      difficulty: document.getElementById('adminDifficultyFilter')?.value || 'All',
      status: document.getElementById('adminStatusFilter')?.value || 'All'
    };

    const questions = DB.getQuestionsByFilter(filters);
    const totalCount = questions.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    if (currentPage > totalPages) currentPage = totalPages;

    const startIndex = (currentPage - 1) * pageSize;
    const pageQuestions = questions.slice(startIndex, startIndex + pageSize);

    // Update pagination info
    const infoEl = document.getElementById('adminPaginationInfo');
    if (infoEl) {
      infoEl.textContent = totalCount > 0 
        ? `Showing ${startIndex + 1} - ${Math.min(startIndex + pageSize, totalCount)} of ${totalCount} questions`
        : '0 questions found';
    }

    renderPaginationControls(totalPages);

    if (pageQuestions.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center text-muted" style="padding: 2.5rem 0;">
            <i class="fa-solid fa-box-open" style="font-size: 2rem; margin-bottom: 0.5rem; display: block; opacity: 0.4;"></i>
            No questions match the selected filter criteria.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = '';
    pageQuestions.forEach((q, idx) => {
      const tr = document.createElement('tr');

      const subjectBadgeClass = {
        Maths: 'badge-maths',
        English: 'badge-english',
        Reasoning: 'badge-reasoning',
        'GK/GS': 'badge-gk'
      }[q.subject] || 'badge-primary';

      const diffBadge = {
        Easy: 'badge-success',
        Medium: 'badge-warning',
        Hard: 'badge-danger'
      }[q.difficulty] || 'badge-warning';

      tr.innerHTML = `
        <td>${startIndex + idx + 1}</td>
        <td><span class="badge ${subjectBadgeClass}">${q.subject}</span></td>
        <td><strong>${q.topic || 'General'}</strong></td>
        <td>
          <div class="q-preview-title">${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.question) : q.question)}</div>
          <div class="q-options-mini">
            <span>(A) ${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.options[0] || '') : (q.options[0] || ''))}</span>
            <span>(B) ${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.options[1] || '') : (q.options[1] || ''))}</span>
            <span>(C) ${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.options[2] || '') : (q.options[2] || ''))}</span>
            <span>(D) ${escapeHtml(window.MathRenderer ? MathRenderer.preprocess(q.options[3] || '') : (q.options[3] || ''))}</span>
          </div>
        </td>
        <td><span class="badge badge-success">(${q.correct})</span></td>
        <td><span class="badge ${diffBadge}">${q.difficulty}</span></td>
        <td>
          <span class="badge ${q.status === 'Approved' ? 'badge-success' : 'badge-warning'}" style="cursor: pointer;" onclick="Admin.toggleStatus('${q.id}')">
            ${q.status || 'Approved'}
          </span>
        </td>
        <td style="text-align: right;">
          <button class="btn-icon" style="width: 32px; height: 32px;" title="Edit Question" onclick="Admin.openEditModal('${q.id}')">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
          <button class="btn-icon" style="width: 32px; height: 32px; color: #ef4444;" title="Delete" onclick="Admin.deleteQuestion('${q.id}')">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    if (window.MathRenderer) {
      MathRenderer.render(tbody);
    }
  }

  function renderPaginationControls(totalPages) {
    const container = document.getElementById('adminPaginationBtns');
    if (!container) return;

    container.innerHTML = '';
    if (totalPages <= 1) return;

    const prevBtn = document.createElement('button');
    prevBtn.className = 'btn btn-sm btn-outline';
    prevBtn.disabled = (currentPage === 1);
    prevBtn.innerHTML = '<i class="fa-solid fa-chevron-left"></i>';
    prevBtn.onclick = () => { currentPage--; renderTable(); };
    container.appendChild(prevBtn);

    for (let i = 1; i <= Math.min(totalPages, 5); i++) {
      const pageBtn = document.createElement('button');
      pageBtn.className = `btn btn-sm ${i === currentPage ? 'btn-primary' : 'btn-outline'}`;
      pageBtn.textContent = i;
      pageBtn.onclick = () => { currentPage = i; renderTable(); };
      container.appendChild(pageBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn btn-sm btn-outline';
    nextBtn.disabled = (currentPage === totalPages);
    nextBtn.innerHTML = '<i class="fa-solid fa-chevron-right"></i>';
    nextBtn.onclick = () => { currentPage++; renderTable(); };
    container.appendChild(nextBtn);
  }

  function updateMathPreview() {
    const box = document.getElementById('editMathPreviewBox');
    const content = document.getElementById('editMathPreviewContent');
    const input = document.getElementById('editQuestionText');
    if (!box || !content || !input) return;

    const text = input.value.trim();
    if (text.length > 0) {
      box.style.display = 'block';
      const preprocessed = window.MathRenderer ? MathRenderer.preprocess(text) : text;
      content.textContent = preprocessed;
      if (window.MathRenderer) {
        MathRenderer.render(content);
      }
    } else {
      box.style.display = 'none';
    }
  }

  function openAddQuestionModal() {
    document.getElementById('editModalTitle').textContent = 'Add New Question';
    document.getElementById('editQuestionId').value = '';
    document.getElementById('questionEditForm').reset();
    updateMathPreview();
    document.getElementById('questionEditModal').style.display = 'flex';
  }

  function openEditModal(id) {
    const q = DB.getQuestionById(id);
    if (!q) return;

    document.getElementById('editModalTitle').textContent = 'Edit Question';
    document.getElementById('editQuestionId').value = q.id;
    document.getElementById('editSubject').value = q.subject;
    document.getElementById('editTopic').value = q.topic;
    document.getElementById('editDifficulty').value = q.difficulty || 'Medium';
    document.getElementById('editQuestionText').value = q.question;
    document.getElementById('editOptionA').value = q.options[0] || '';
    document.getElementById('editOptionB').value = q.options[1] || '';
    document.getElementById('editOptionC').value = q.options[2] || '';
    document.getElementById('editOptionD').value = q.options[3] || '';
    document.getElementById('editCorrectOption').value = q.correct || 'A';
    document.getElementById('editExamTag').value = q.year || '';
    document.getElementById('editSolution').value = q.solution || '';

    updateMathPreview();
    document.getElementById('questionEditModal').style.display = 'flex';
  }

  function closeEditModal() {
    document.getElementById('questionEditModal').style.display = 'none';
  }

  function saveQuestionForm(e) {
    e.preventDefault();
    const id = document.getElementById('editQuestionId').value;
    const questionData = {
      subject: document.getElementById('editSubject').value,
      topic: document.getElementById('editTopic').value.trim() || 'General',
      difficulty: document.getElementById('editDifficulty').value,
      question: document.getElementById('editQuestionText').value.trim(),
      options: [
        document.getElementById('editOptionA').value.trim(),
        document.getElementById('editOptionB').value.trim(),
        document.getElementById('editOptionC').value.trim(),
        document.getElementById('editOptionD').value.trim()
      ],
      correct: document.getElementById('editCorrectOption').value,
      year: document.getElementById('editExamTag').value.trim() || 'SSC CGL Practice',
      solution: document.getElementById('editSolution').value.trim(),
      status: 'Approved'
    };

    if (id) {
      DB.updateQuestion(id, questionData);
      App.showToast('Question updated successfully!', 'success');
    } else {
      DB.addQuestion(questionData);
      App.showToast('New question created and approved!', 'success');
    }

    closeEditModal();
    renderTable();
    App.refreshAllData();
  }

  function toggleStatus(id) {
    const q = DB.getQuestionById(id);
    if (!q) return;
    const newStatus = (q.status === 'Approved') ? 'Pending' : 'Approved';
    DB.updateQuestion(id, { status: newStatus });
    renderTable();
  }

  function deleteQuestion(id) {
    if (confirm('Are you sure you want to delete this question?')) {
      DB.deleteQuestion(id);
      App.showToast('Question deleted', 'info');
      renderTable();
      App.refreshAllData();
    }
  }

  function confirmResetBank() {
    if (confirm('Warning: This will restore the question bank to the default seed dataset. Are you sure?')) {
      DB.resetToDefaultBank().then(() => {
        App.showToast('Question bank reset to default', 'success');
        renderTable();
        App.refreshAllData();
      }).catch(() => {
        App.showToast('Could not load the default question bank. Check your connection and try again.', 'danger');
      });
    }
  }

  function exportBankJSON() {
    const questions = DB.getAllQuestions();
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(questions, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr);
    dlAnchorElem.setAttribute("download", `SSC_CGL_QuestionBank_${new Date().toISOString().split('T')[0]}.json`);
    dlAnchorElem.click();
    App.showToast('Exported question bank JSON backup!', 'success');
  }

  function importBankJSON() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const imported = JSON.parse(text);
        if (Array.isArray(imported)) {
          DB.addBulkQuestions(imported);
          App.showToast(`Imported ${imported.length} questions from JSON!`, 'success');
          renderTable();
          App.refreshAllData();
        }
      } catch (err) {
        App.showToast('Invalid JSON file format', 'danger');
      }
    };
    input.click();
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
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  return {
    init,
    renderTable,
    openAddQuestionModal,
    openEditModal,
    closeEditModal,
    saveQuestionForm,
    toggleStatus,
    deleteQuestion,
    confirmResetBank,
    exportBankJSON,
    importBankJSON
  };
})();
