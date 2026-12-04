/**
 * SSC CGL MasterPrep — Database & Storage Engine (js/db.js)
 * High-capacity IndexedDB & LocalStorage hybrid storage.
 * Authentic questions extracted directly from source PDFs (English, Maths, Reasoning, and GK/GS).
 * Strict duplicate detection, chapter isolation, and user progress preservation.
 */

const DB = (function() {
  const DB_NAME = 'SSCCGL_QuizMaster_DB';
  const DB_VERSION = 4;
  const STORE_QUESTIONS = 'questions';
  const STORE_ATTEMPTS = 'attempts';
  const STORE_BOOKMARKS = 'bookmarks';
  const STORE_MISTAKES = 'mistakes';
  const STORE_PRACTICE = 'practice_sessions';
  const STORE_PROGRESS = 'chapter_progress';
  const STORE_USERS = 'users';
  const STORE_USER_DATA = 'user_data';

  let idbInstance = null;

  // Global registry and active session keys
  const GLOBAL_KEYS = {
    USERS_REGISTRY: 'ssc_cgl_users_registry_v2',
    ACTIVE_USER_ID: 'ssc_cgl_active_user_id_v2',
    LEGACY_MIGRATION_DONE: 'ssc_cgl_migrated_v2',
    CLOUD_SYNC_CONFIG: 'ssc_cgl_cloud_sync_config_v2'
  };

  // LocalStorage keys for legacy fallback
  const LS_KEYS = {
    QUESTIONS: 'ssc_cgl_questions_v2',
    ATTEMPTS: 'ssc_cgl_attempts_v2',
    BOOKMARKS: 'ssc_cgl_bookmarks_v2',
    MISTAKES: 'ssc_cgl_mistakes_v2',
    ACTIVE_PRACTICE: 'ssc_cgl_active_practice_v2',
    ACTIVE_QUIZ: 'ssc_cgl_active_quiz_v2',
    CHAPTER_PROGRESS: 'ssc_cgl_chapter_progress_v2',
    COMPLETED_CHAPTERS: 'ssc_cgl_completed_chapters_v2',
    STREAK: 'ssc_cgl_streak_v2',
    QUESTIONS_CUSTOMIZED: 'ssc_cgl_questions_customized_v2'
  };

  const DEFAULT_USER = {
    id: 'usr_default',
    username: 'aspirant',
    name: 'Aspirant Mode',
    email: '',
    targetExam: 'SSC CGL 2025',
    avatar: 'fa-user-shield',
    syncKey: 'CGL-78942',
    createdAt: Date.now(),
    lastActive: Date.now()
  };

  let activeUser = null;
  const eventListeners = { change: [], userSwitch: [], bankLoaded: [] };

  function getUserKey(dataKey, userId) {
    const uid = userId || (activeUser ? activeUser.id : 'usr_default');
    return `ssc_cgl_u_${uid}_${dataKey}`;
  }

  function generateSyncKey() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'SSC-';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  // Canonical Syllabus Chapter Directory for all 4 Subjects (matching genuine question bank)
  const SUBJECT_CHAPTERS = {
    English: [
      'Spotting Errors', 'Sentence Improvement', 'Direct and Indirect Speech',
      'Active and Passive Voice', 'Para Jumbles', 'Fill in the Blanks',
      'Cloze Test', 'Reading Comprehension', 'One Word Substitution',
      'Idioms and Phrases', 'Synonyms', 'Antonyms', 'Spelling Errors'
    ],
    Maths: [
      'Percentage', 'Profit and Loss', 'Discount', 'Simple and Compound Interest',
      'Ratio and Proportion', 'Partnership', 'Mixture and Alligation',
      'Time and Work', 'Pipes and Cistern', 'Time, Speed and Distance',
      'Boats and Streams', 'Number System', 'HCF and LCM', 'Average',
      'Algebra', 'Trigonometry', 'Height and Distance', 'Geometry',
      'Mensuration 2D & 3D', 'Data Interpretation', 'Simplification'
    ],
    Reasoning: [
      'Analogy', 'Classification / Odd One Out', 'Coding-Decoding',
      'Series (Number & Alpha)', 'Sitting Arrangement', 'Order and Ranking',
      'Blood Relations', 'Direction and Distance', 'Syllogism',
      'Venn Diagrams', 'Mathematical Operations', 'Arithmetic Reasoning',
      'Clock and Calendar', 'Dice and Cube', 'Figure Counting',
      'Statement and Assumptions', 'Data Sufficiency', 'Embedded Figures'
    ],
    'GK/GS': [
      'Indian Polity & Constitution', 'Ancient Indian History', 'Medieval Indian History',
      'Modern History & Freedom Struggle', 'Indian Geography', 'World Geography',
      'Economics & Indian Economy', 'Physics', 'Chemistry', 'Biology',
      'Environment and Ecology', 'Art and Culture of India', 'Sports & Static GK',
      'Books and Authors'
    ]
  };

  // Normalization mapping for topic aliases, variations and legacy tags
  const TOPIC_ALIASES = {
    // Reasoning aliases
    'Series': 'Series (Number & Alpha)',
    'Series (Number & Alpha)': 'Series (Number & Alpha)',
    'Seating Arrangement': 'Sitting Arrangement',
    'Sitting Arrangement': 'Sitting Arrangement',
    'Sitting': 'Sitting Arrangement',
    'Odd One Out': 'Classification / Odd One Out',
    'Classification': 'Classification / Odd One Out',
    'Classification / Odd One Out': 'Classification / Odd One Out',
    'Cube and Dice': 'Dice and Cube',
    'Dice and Cube': 'Dice and Cube',
    'Dice': 'Dice and Cube',
    'Cube': 'Dice and Cube',
    'Counting of Figures': 'Figure Counting',
    'Figure Counting': 'Figure Counting',
    'Embedded Figure': 'Embedded Figures',
    'Embedded Figures': 'Embedded Figures',
    'Statement And Conclusion': 'Statement and Assumptions',
    'Statement and Assumptions': 'Statement and Assumptions',
    'Missing Number': 'Series (Number & Alpha)',

    // Maths aliases
    'Mensuration 2D': 'Mensuration 2D & 3D',
    'Mensuration 3D': 'Mensuration 2D & 3D',
    'Mensuration': 'Mensuration 2D & 3D',
    'Mensuration 2D & 3D': 'Mensuration 2D & 3D',
    'Simple Interest': 'Simple and Compound Interest',
    'Compound Interest': 'Simple and Compound Interest',
    'Simple and Compound Interest': 'Simple and Compound Interest',
    'SI & CI': 'Simple and Compound Interest',
    'Speed, Time and Distance': 'Time, Speed and Distance',
    'Time, Speed and Distance': 'Time, Speed and Distance',

    // English aliases
    'One Word': 'One Word Substitution',
    'One Word Substitution': 'One Word Substitution',
    'Idioms': 'Idioms and Phrases',
    'Idioms and Phrases': 'Idioms and Phrases',
    'Error Spotting': 'Spotting Errors',
    'Spotting Errors': 'Spotting Errors',
    'Sentence Correction': 'Sentence Improvement',
    'Sentence Improvement': 'Sentence Improvement',
    'Active Passive': 'Active and Passive Voice',
    'Active and Passive Voice': 'Active and Passive Voice',
    'Direct Indirect': 'Direct and Indirect Speech',
    'Direct and Indirect Speech': 'Direct and Indirect Speech',
    'Spelling': 'Spelling Errors',
    'Spelling Errors': 'Spelling Errors',

    // GK/GS aliases
    'Ancient History': 'Ancient Indian History',
    'Medieval History': 'Medieval Indian History',
    'Modern History': 'Modern History & Freedom Struggle',
    'Polity': 'Indian Polity & Constitution',
    'Indian Polity': 'Indian Polity & Constitution',
    'Economics': 'Economics & Indian Economy',
    'Art & Culture': 'Art and Culture of India',
    'Art and Culture': 'Art and Culture of India',
    'Static GK': 'Sports & Static GK',
    'Sports': 'Sports & Static GK'
  };

  // In-memory caches
  let questionsCache = [];
  let attemptsCache = [];
  let bookmarksCache = [];
  let mistakesCache = [];
  let chapterProgressCache = {};
  let activePracticeSession = null;
  let activeQuizSession = null;

  // Fingerprint index for O(1) duplicate detection (lazily built)
  const fingerprintSet = new Set();
  const normalizedQuestionTextSet = new Set();
  let fingerprintIndicesBuilt = false;

  function normalizeText(text) {
    if (!text) return '';
    return text.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function getQuestionFingerprint(q) {
    const normQ = normalizeText(q.question);
    const normOpts = (q.options || []).map(normalizeText).sort().join('||');
    return normQ.slice(0, 140) + '||' + normOpts;
  }

  function ensureFingerprintIndices() {
    if (fingerprintIndicesBuilt) return;
    fingerprintSet.clear();
    normalizedQuestionTextSet.clear();
    for (const q of questionsCache) {
      fingerprintSet.add(getQuestionFingerprint(q));
      normalizedQuestionTextSet.add(normalizeText(q.question));
    }
    fingerprintIndicesBuilt = true;
  }

  function rebuildFingerprintIndices() {
    fingerprintIndicesBuilt = false;
    ensureFingerprintIndices();
  }

  async function init() {
    await initIDB();
    initUserRegistry();
    loadUserDataFromLocalStorage();
    await loadQuestionsData();
    // Fingerprints built lazily on insertion/admin import, not blocking UI load
    rehydrateActiveSessions();
    updateDailyStreak();
    return true;
  }

  function initIDB() {
    return new Promise((resolve) => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_QUESTIONS)) {
          const qStore = db.createObjectStore(STORE_QUESTIONS, { keyPath: 'id' });
          qStore.createIndex('subject', 'subject', { unique: false });
          qStore.createIndex('topic', 'topic', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_ATTEMPTS)) {
          db.createObjectStore(STORE_ATTEMPTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
          db.createObjectStore(STORE_BOOKMARKS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MISTAKES)) {
          db.createObjectStore(STORE_MISTAKES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PRACTICE)) {
          db.createObjectStore(STORE_PRACTICE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
          db.createObjectStore(STORE_PROGRESS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_USERS)) {
          db.createObjectStore(STORE_USERS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_USER_DATA)) {
          db.createObjectStore(STORE_USER_DATA, { keyPath: 'userId' });
        }
      };

      request.onsuccess = (e) => {
        idbInstance = e.target.result;
        resolve(idbInstance);
      };

      request.onerror = () => resolve(null);
    });
  }

  function initUserRegistry() {
    try {
      let regStr = localStorage.getItem(GLOBAL_KEYS.USERS_REGISTRY);
      let registry = regStr ? JSON.parse(regStr) : [];
      let activeUid = localStorage.getItem(GLOBAL_KEYS.ACTIVE_USER_ID);

      if (!Array.isArray(registry) || registry.length === 0) {
        const defaultProfile = { ...DEFAULT_USER, syncKey: generateSyncKey() };
        registry = [defaultProfile];
        localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(registry));
        activeUid = defaultProfile.id;
        localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, activeUid);
      }

      let found = registry.find(u => u.id === activeUid);
      if (!found) {
        found = registry[0];
        activeUid = found.id;
        localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, activeUid);
      }
      activeUser = found;

      // Migrate legacy single-user data so no existing user data is ever lost
      const migrationDone = localStorage.getItem(GLOBAL_KEYS.LEGACY_MIGRATION_DONE);
      if (!migrationDone) {
        migrateLegacyUserData(activeUser.id);
        localStorage.setItem(GLOBAL_KEYS.LEGACY_MIGRATION_DONE, 'true');
      }
    } catch (e) {
      console.warn('User registry init error, using fallback:', e);
      activeUser = { ...DEFAULT_USER };
    }
  }

  function migrateLegacyUserData(userId) {
    try {
      const keys = ['ATTEMPTS', 'BOOKMARKS', 'MISTAKES', 'CHAPTER_PROGRESS', 'ACTIVE_PRACTICE', 'STREAK'];
      keys.forEach(k => {
        const legacyVal = localStorage.getItem(LS_KEYS[k]);
        const userKey = getUserKey(k.toLowerCase(), userId);
        if (legacyVal && !localStorage.getItem(userKey)) {
          localStorage.setItem(userKey, legacyVal);
        }
      });
    } catch (e) {
      console.warn('Legacy migration error:', e);
    }
  }

  // Load user's personal attempts, bookmarks, mistakes, and progress (keeps all existing data intact)
  function loadUserDataFromLocalStorage(userId) {
    const uid = userId || (activeUser ? activeUser.id : 'usr_default');
    try {
      const att = localStorage.getItem(getUserKey('attempts', uid)) || localStorage.getItem(LS_KEYS.ATTEMPTS);
      attemptsCache = att ? JSON.parse(att) : [];

      const bm = localStorage.getItem(getUserKey('bookmarks', uid)) || localStorage.getItem(LS_KEYS.BOOKMARKS);
      bookmarksCache = bm ? JSON.parse(bm) : [];

      const mis = localStorage.getItem(getUserKey('mistakes', uid)) || localStorage.getItem(LS_KEYS.MISTAKES);
      mistakesCache = mis ? JSON.parse(mis) : [];

      const cp = localStorage.getItem(getUserKey('chapter_progress', uid)) || localStorage.getItem(LS_KEYS.CHAPTER_PROGRESS);
      chapterProgressCache = cp ? JSON.parse(cp) : {};

      const ap = localStorage.getItem(getUserKey('active_practice', uid)) || localStorage.getItem(LS_KEYS.ACTIVE_PRACTICE);
      activePracticeSession = ap ? JSON.parse(ap) : null;

      const aq = localStorage.getItem(getUserKey('active_quiz', uid)) || localStorage.getItem(LS_KEYS.ACTIVE_QUIZ);
      activeQuizSession = aq ? JSON.parse(aq) : null;
    } catch (e) {
      console.warn('Error reading user data from localStorage:', e);
      attemptsCache = [];
      bookmarksCache = [];
      mistakesCache = [];
      chapterProgressCache = {};
      activePracticeSession = null;
      activeQuizSession = null;
    }
  }

  function rehydrateActiveSessions() {
    if (activePracticeSession && activePracticeSession.subject && activePracticeSession.chapter) {
      if (!activePracticeSession.questions || activePracticeSession.questions.length === 0) {
        const qs = getQuestionsForChapter(activePracticeSession.subject, activePracticeSession.chapter);
        if (qs && qs.length > 0) {
          activePracticeSession.questions = qs;
          activePracticeSession.totalQuestions = qs.length;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Question bank loading
  //
  // The built-in bank is split into one script per subject (js/data/questions-*.js,
  // listed in js/data/questions-manifest.js). Nothing is loaded up front: a
  // subject's file is injected the first time it is needed (ensureSubjects), and
  // App starts loading the rest in the background after the first screen renders.
  // Script injection (not fetch) keeps file:// working.
  //
  // If the bank was edited in the browser, the full edited bank is in IndexedDB
  // and is loaded instead, all at once.
  // ---------------------------------------------------------------------------
  const loadedSubjects = new Set();
  const subjectLoadPromises = {};
  let bankFullyLoaded = false;
  let fullLoadPromise = null;

  function getBankManifest() {
    const m = window.PRELOADED_QUESTION_MANIFEST;
    return m && Array.isArray(m.parts) ? m : null;
  }

  function getBankSubjects() {
    const m = getBankManifest();
    return m ? m.parts.map(p => p.subject) : Object.keys(SUBJECT_CHAPTERS);
  }

  function markBankFullyLoaded() {
    getBankSubjects().forEach(sub => loadedSubjects.add(sub));
    bankFullyLoaded = true;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(el);
    });
  }

  function loadSubjectPart(subject) {
    if (loadedSubjects.has(subject)) return Promise.resolve();
    if (subjectLoadPromises[subject]) return subjectLoadPromises[subject];

    const m = getBankManifest();
    const part = m && m.parts.find(p => p.subject === subject);
    if (!part) {
      // Not part of the built-in bank (e.g. a custom subject): nothing to load
      loadedSubjects.add(subject);
      return Promise.resolve();
    }

    subjectLoadPromises[subject] = loadScript(part.file)
      .then(() => {
        const parts = window.PRELOADED_QUESTION_PARTS || {};
        const qs = Array.isArray(parts[subject]) ? parts[subject] : [];
        // A full edited bank may have been loaded meanwhile; it already has this subject
        if (!bankFullyLoaded && !loadedSubjects.has(subject)) {
          questionsCache = questionsCache.concat(qs);
          fingerprintIndicesBuilt = false;
          loadedSubjects.add(subject);
        }
        emit('bankLoaded', { subject });
      })
      .catch(err => {
        delete subjectLoadPromises[subject];
        throw err;
      });
    return subjectLoadPromises[subject];
  }

  function ensureSubjects(subjects) {
    if (bankFullyLoaded) return Promise.resolve();
    const list = (subjects || []).filter(s => s && s !== 'All');
    if (list.length === 0 || (subjects || []).includes('All')) return ensureAllSubjects();
    return Promise.all(list.map(loadSubjectPart)).then(() => {
      if (getBankSubjects().every(s => loadedSubjects.has(s))) onAllSubjectsLoaded();
    });
  }

  function ensureAllSubjects() {
    if (bankFullyLoaded) return Promise.resolve();
    if (!fullLoadPromise) {
      fullLoadPromise = Promise.all(getBankSubjects().map(loadSubjectPart))
        .then(onAllSubjectsLoaded)
        .catch(err => {
          fullLoadPromise = null;
          throw err;
        });
    }
    return fullLoadPromise;
  }

  function onAllSubjectsLoaded() {
    if (bankFullyLoaded) return;
    bankFullyLoaded = true;
    // Keep the IndexedDB copy of the built-in bank up to date (skipped if edited)
    setTimeout(() => saveQuestionsToIDB(questionsCache), 100);
    emit('bankLoaded', { all: true });
  }

  function isSubjectLoaded(subject) {
    return bankFullyLoaded || loadedSubjects.has(subject);
  }

  // Built-in count for a subject, without needing its file loaded
  function getBuiltInSubjectCount(subject) {
    const m = getBankManifest();
    const part = m && m.parts.find(p => p.subject === subject);
    return part ? part.count : 0;
  }

  function getSubjectQuestionCount(subject) {
    if (isSubjectLoaded(subject)) return questionsCache.filter(q => q.subject === subject).length;
    return getBuiltInSubjectCount(subject) + questionsCache.filter(q => q.subject === subject).length;
  }

  function getTotalQuestionCount() {
    if (bankFullyLoaded) return questionsCache.length;
    const unloaded = getBankSubjects().filter(s => !loadedSubjects.has(s));
    return questionsCache.length + unloaded.reduce((n, s) => n + getBuiltInSubjectCount(s), 0);
  }

  async function loadQuestionsData() {
    // Re-init (e.g. another tab changed storage): keep what is loaded unless the
    // bank has since been edited, in which case reload the edited copy.
    const alreadyLoaded = bankFullyLoaded || loadedSubjects.size > 0;

    // 0. Edited bank in IndexedDB wins over the built-in bank
    if (idbInstance && isBankCustomized()) {
      const idbQuestions = await loadQuestionsFromIDB();
      if (idbQuestions && idbQuestions.length > 0) {
        questionsCache = idbQuestions;
        fingerprintIndicesBuilt = false;
        markBankFullyLoaded();
        return;
      }
    }
    if (alreadyLoaded) return;

    // 1. Split built-in bank: load lazily (see ensureSubjects)
    if (getBankManifest()) {
      questionsCache = [];
      return;
    }

    // 2. Legacy single-file bank, if present
    if (window.PRELOADED_QUESTIONS && Array.isArray(window.PRELOADED_QUESTIONS) && window.PRELOADED_QUESTIONS.length > 0) {
      questionsCache = [...window.PRELOADED_QUESTIONS];
      markBankFullyLoaded();
      setTimeout(() => saveQuestionsToIDB(questionsCache), 100);
      return;
    }

    // 3. Try IndexedDB
    if (idbInstance) {
      const idbQuestions = await loadQuestionsFromIDB();
      if (idbQuestions && idbQuestions.length > 0) {
        questionsCache = idbQuestions;
        markBankFullyLoaded();
        return;
      }
    }

    // 4. Try localStorage backup
    try {
      const q = localStorage.getItem(LS_KEYS.QUESTIONS);
      if (q) {
        const parsed = JSON.parse(q);
        if (Array.isArray(parsed) && parsed.length > 0) {
          questionsCache = parsed;
        }
      }
    } catch (e) {
      console.warn('LocalStorage question read error:', e);
    }
    markBankFullyLoaded();
  }

  function isBankCustomized() {
    try {
      return localStorage.getItem(LS_KEYS.QUESTIONS_CUSTOMIZED) === 'true';
    } catch (e) {
      return false;
    }
  }

  function setBankCustomized(flag) {
    try {
      if (flag) localStorage.setItem(LS_KEYS.QUESTIONS_CUSTOMIZED, 'true');
      else localStorage.removeItem(LS_KEYS.QUESTIONS_CUSTOMIZED);
    } catch (e) {}
  }

  // Persist the whole in-memory bank after an in-browser edit. Writing the full
  // bank (not just the changed rows) keeps IndexedDB a complete copy, so it can
  // safely replace the built-in bank on the next load.
  function persistEditedBank() {
    // Wait until every subject is in memory, so a partial bank is never saved
    // as the edited copy. Subjects are appended as they load, so edits made
    // before then are kept.
    ensureAllSubjects().then(() => {
      setBankCustomized(true);
      writeQuestionsToIDB(questionsCache);
    }).catch(err => console.warn('Could not save edited question bank:', err));
  }

  // Replace the IndexedDB store with exactly this list, in one transaction.
  function writeQuestionsToIDB(questionsList) {
    if (!idbInstance || !questionsList) return;
    try {
      const tx = idbInstance.transaction(STORE_QUESTIONS, 'readwrite');
      const store = tx.objectStore(STORE_QUESTIONS);
      store.clear();
      questionsList.forEach(q => store.put(q));
    } catch (err) {
      console.warn('IDB question write error:', err);
    }
  }

  // Background seeding of the full bank on load; skipped when already populated
  // or when the user has an edited bank stored there.
  function saveQuestionsToIDB(questionsList) {
    if (!idbInstance || !questionsList || questionsList.length === 0) return;
    if (isBankCustomized()) return;
    try {
      const checkTx = idbInstance.transaction(STORE_QUESTIONS, 'readonly');
      const countReq = checkTx.objectStore(STORE_QUESTIONS).count();
      countReq.onsuccess = () => {
        // If IDB already has the questions populated, avoid heavy re-writing loop on every load
        if (countReq.result === questionsList.length || isBankCustomized()) {
          return;
        }
        writeQuestionsToIDB(questionsList);
      };
    } catch (e) {
      console.warn('IDB question write error:', e);
    }
  }

  function loadQuestionsFromIDB() {
    return new Promise((resolve) => {
      if (!idbInstance) {
        resolve([]);
        return;
      }
      try {
        const tx = idbInstance.transaction(STORE_QUESTIONS, 'readonly');
        const store = tx.objectStore(STORE_QUESTIONS);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (e) {
        resolve([]);
      }
    });
  }

  function cleanPracticeSessionForStorage(session) {
    if (!session) return null;
    const { questions, ...rest } = session;
    return rest;
  }

  function saveAll() {
    const uid = activeUser ? activeUser.id : 'usr_default';
    const cleanPractice = cleanPracticeSessionForStorage(activePracticeSession);

    try {
      // 1. Write to user partition in LocalStorage
      localStorage.setItem(getUserKey('attempts', uid), JSON.stringify(attemptsCache));
      localStorage.setItem(getUserKey('bookmarks', uid), JSON.stringify(bookmarksCache));
      localStorage.setItem(getUserKey('mistakes', uid), JSON.stringify(mistakesCache));
      localStorage.setItem(getUserKey('chapter_progress', uid), JSON.stringify(chapterProgressCache));
      
      if (cleanPractice) {
        localStorage.setItem(getUserKey('active_practice', uid), JSON.stringify(cleanPractice));
      } else {
        localStorage.removeItem(getUserKey('active_practice', uid));
      }

      if (activeQuizSession) {
        localStorage.setItem(getUserKey('active_quiz', uid), JSON.stringify(activeQuizSession));
      } else {
        localStorage.removeItem(getUserKey('active_quiz', uid));
      }

      // 2. Also mirror to legacy keys for compatibility
      localStorage.setItem(LS_KEYS.ATTEMPTS, JSON.stringify(attemptsCache));
      localStorage.setItem(LS_KEYS.BOOKMARKS, JSON.stringify(bookmarksCache));
      localStorage.setItem(LS_KEYS.MISTAKES, JSON.stringify(mistakesCache));
      localStorage.setItem(LS_KEYS.CHAPTER_PROGRESS, JSON.stringify(chapterProgressCache));
      if (cleanPractice) {
        localStorage.setItem(LS_KEYS.ACTIVE_PRACTICE, JSON.stringify(cleanPractice));
      } else {
        localStorage.removeItem(LS_KEYS.ACTIVE_PRACTICE);
      }
      if (activeQuizSession) {
        localStorage.setItem(LS_KEYS.ACTIVE_QUIZ, JSON.stringify(activeQuizSession));
      } else {
        localStorage.removeItem(LS_KEYS.ACTIVE_QUIZ);
      }

      // 3. Update user last active in registry
      updateUserInRegistry(uid, { lastActive: Date.now() });

      // 4. Save to IndexedDB user store
      saveUserDataToIDB(uid);
    } catch (e) {
      console.warn('Storage write warning (handling via memory):', e);
    }

    emit('change', { user: activeUser });
  }

  function saveUserDataToIDB(uid) {
    if (!idbInstance) return;
    try {
      const tx = idbInstance.transaction([STORE_USER_DATA], 'readwrite');
      const store = tx.objectStore(STORE_USER_DATA);
      store.put({
        userId: uid,
        attempts: attemptsCache,
        bookmarks: bookmarksCache,
        mistakes: mistakesCache,
        chapterProgress: chapterProgressCache,
        activePractice: cleanPracticeSessionForStorage(activePracticeSession),
        activeQuiz: activeQuizSession,
        streak: getStreakInfo(),
        lastUpdated: Date.now()
      });
    } catch (e) {
      // Non-blocking IDB write
    }
  }

  function updateUserInRegistry(userId, fields) {
    try {
      const reg = getUsersList();
      const idx = reg.findIndex(u => u.id === userId);
      if (idx !== -1) {
        reg[idx] = { ...reg[idx], ...fields };
        localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(reg));
        if (activeUser && activeUser.id === userId) {
          activeUser = reg[idx];
        }
      }
    } catch (e) {}
  }

  function getUsersList() {
    try {
      const str = localStorage.getItem(GLOBAL_KEYS.USERS_REGISTRY);
      return str ? JSON.parse(str) : [DEFAULT_USER];
    } catch (e) {
      return [DEFAULT_USER];
    }
  }

  function on(event, callback) {
    if (eventListeners[event]) {
      eventListeners[event].push(callback);
    }
  }

  function emit(event, data) {
    if (eventListeners[event]) {
      eventListeners[event].forEach(cb => {
        try { cb(data); } catch (err) { console.error('Listener error:', err); }
      });
    }
  }

  // Returns ONLY the genuine unique questions extracted for this chapter from source PDF
  function getQuestionsForChapter(subject, chapterName) {
    if (!chapterName) return [];

    // 1. Check English Synonyms / Antonyms composite handling
    if (subject === 'English') {
      if (chapterName === 'Synonyms and Antonyms' || chapterName === 'Synonyms & Antonyms' || chapterName === 'Synonyms & Antonyms (All)') {
        return questionsCache.filter(q => q.subject === 'English' && (q.topic === 'Synonyms' || q.topic === 'Antonyms' || q.topic === 'Synonyms and Antonyms'));
      }
      if (chapterName === 'Synonyms') {
        return questionsCache.filter(q => q.subject === 'English' && (q.topic === 'Synonyms' || (q.topic === 'Synonyms and Antonyms' && (q.question || '').toLowerCase().includes('synonym'))));
      }
      if (chapterName === 'Antonyms') {
        return questionsCache.filter(q => q.subject === 'English' && (q.topic === 'Antonyms' || (q.topic === 'Synonyms and Antonyms' && (q.question || '').toLowerCase().includes('antonym'))));
      }
    }

    // 2. Direct match
    const directMatches = questionsCache.filter(q => q.subject === subject && q.topic === chapterName);
    if (directMatches.length > 0) return directMatches;

    // 3. Normalized / Alias match
    const alias = TOPIC_ALIASES[chapterName];
    if (alias) {
      if (Array.isArray(alias)) {
        return questionsCache.filter(q => q.subject === subject && alias.includes(q.topic));
      }
      return questionsCache.filter(q => q.subject === subject && q.topic === alias);
    }

    // 4. Case-insensitive / partial trimmed match fallback
    const normSearch = chapterName.toLowerCase().trim();
    return questionsCache.filter(q => {
      if (q.subject !== subject) return false;
      const normTopic = (q.topic || '').toLowerCase().trim();
      return normTopic === normSearch || normTopic.includes(normSearch) || normSearch.includes(normTopic);
    });
  }

  // Get list of chapters with accurate question counts and progress stats
  function getChaptersForPractice(subject) {
    const list = SUBJECT_CHAPTERS[subject] || [];
    return list.map(chName => {
      const key = `${subject}_${chName}`;
      const prog = chapterProgressCache[key] || {
        solvedCount: 0,
        correctCount: 0,
        wrongCount: 0,
        accuracy: 0,
        lastQIndex: 0,
        isCompleted: false
      };

      const chapterQs = getQuestionsForChapter(subject, chName);
      const totalQCount = chapterQs.length;

      return {
        name: chName,
        subject: subject,
        totalQuestions: totalQCount,
        solvedCount: prog.solvedCount || 0,
        correctCount: prog.correctCount || 0,
        wrongCount: prog.wrongCount || 0,
        accuracy: prog.accuracy || 0,
        lastQIndex: prog.lastQIndex || 0,
        isCompleted: prog.isCompleted || (totalQCount > 0 && (prog.solvedCount || 0) >= totalQCount)
      };
    });
  }

  // Active Practice Session Persistence
  function getActivePracticeSession() {
    if (activePracticeSession && activePracticeSession.subject && activePracticeSession.chapter) {
      if (!activePracticeSession.questions || activePracticeSession.questions.length === 0) {
        const qs = getQuestionsForChapter(activePracticeSession.subject, activePracticeSession.chapter);
        if (qs && qs.length > 0) {
          activePracticeSession.questions = qs;
          activePracticeSession.totalQuestions = qs.length;
        }
      }
    }
    return activePracticeSession;
  }

  function saveActivePracticeSession(session) {
    activePracticeSession = session;
    saveAll();
  }

  function clearActivePracticeSession() {
    activePracticeSession = null;
    saveAll();
  }

  // Active Quiz / Mock Test Session Persistence
  function getActiveQuizSession() {
    return activeQuizSession;
  }

  function saveActiveQuizSession(quiz) {
    if (!quiz) {
      activeQuizSession = null;
    } else {
      activeQuizSession = {
        title: quiz.title,
        subtitle: quiz.subtitle,
        mode: quiz.mode,
        questions: quiz.questions,
        totalCount: quiz.totalCount || (quiz.questions ? quiz.questions.length : 0),
        currentIndex: quiz.currentIndex || 0,
        isExamPattern: !!quiz.isExamPattern,
        hasSections: !!quiz.hasSections,
        userAnswers: quiz.userAnswers || {},
        reviewStatus: quiz.reviewStatus || {},
        visitedStatus: quiz.visitedStatus || { 0: true },
        secondsRemaining: typeof quiz.secondsRemaining === 'number' ? quiz.secondsRemaining : undefined,
        totalTimeSeconds: quiz.totalTimeSeconds,
        startTime: quiz.startTime || Date.now(),
        lastUpdated: Date.now()
      };
    }
    saveAll();
  }

  function clearActiveQuizSession() {
    activeQuizSession = null;
    saveAll();
  }

  // User Management Engine
  function getCurrentUser() {
    return activeUser ? { ...activeUser } : { ...DEFAULT_USER };
  }

  function setCurrentUser(userData) {
    if (!userData || !userData.id) return;
    updateUserInRegistry(userData.id, userData);
    if (activeUser && activeUser.id === userData.id) {
      activeUser = { ...activeUser, ...userData };
    }
    saveAll();
    emit('change', { user: activeUser });
  }

  function loginUser(usernameOrEmail, pin) {
    if (!usernameOrEmail || !usernameOrEmail.trim()) {
      return { success: false, error: 'Username or name is required' };
    }
    const cleanIdent = usernameOrEmail.trim();
    const cleanLower = cleanIdent.toLowerCase();
    let reg = getUsersList();

    let user = reg.find(u => 
      (u.username && u.username.toLowerCase() === cleanLower) || 
      (u.email && u.email.toLowerCase() === cleanLower) ||
      (u.name && u.name.toLowerCase() === cleanLower)
    );

    if (!user) {
      // Create new profile for this user
      user = {
        id: 'usr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        username: cleanLower.replace(/\s+/g, '_'),
        name: cleanIdent,
        email: cleanLower.includes('@') ? cleanLower : '',
        targetExam: 'SSC CGL 2025',
        avatar: 'fa-user-graduate',
        pin: pin || '',
        syncKey: generateSyncKey(),
        createdAt: Date.now(),
        lastActive: Date.now()
      };
      reg.unshift(user);
      localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(reg));
    } else if (user.pin && user.pin !== (pin || '')) {
      return { success: false, error: 'Incorrect PIN for this profile' };
    }

    // Flush current state first
    saveAll();

    // Switch active user
    activeUser = user;
    localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, user.id);
    loadUserDataFromLocalStorage(user.id);
    rehydrateActiveSessions();
    updateDailyStreak();
    saveAll();

    emit('userSwitch', activeUser);
    return { success: true, user: activeUser };
  }

  function logoutUser() {
    saveAll();

    let reg = getUsersList();
    let guestUser = reg.find(u => u.id === 'usr_default' || u.username === 'aspirant');

    if (!guestUser) {
      guestUser = {
        id: 'usr_guest_' + Date.now(),
        username: 'aspirant',
        name: 'Aspirant Mode',
        email: '',
        targetExam: 'SSC CGL 2025',
        avatar: 'fa-user-shield',
        syncKey: generateSyncKey(),
        createdAt: Date.now(),
        lastActive: Date.now()
      };
      reg.push(guestUser);
      localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(reg));
    }

    activeUser = guestUser;
    localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, guestUser.id);
    loadUserDataFromLocalStorage(guestUser.id);
    rehydrateActiveSessions();
    saveAll();

    emit('userSwitch', activeUser);
    return { success: true, user: activeUser };
  }

  function switchUser(userId, pin) {
    if (!userId || (activeUser && activeUser.id === userId)) {
      return { success: true, user: activeUser };
    }

    const reg = getUsersList();
    const user = reg.find(u => u.id === userId);
    if (!user) return { success: false, error: 'User not found' };
    if (user.pin && user.pin !== (pin || '')) {
      return { success: false, error: 'Incorrect PIN for this profile' };
    }

    saveAll();

    activeUser = user;
    localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, user.id);
    loadUserDataFromLocalStorage(user.id);
    rehydrateActiveSessions();
    updateDailyStreak();
    saveAll();

    emit('userSwitch', activeUser);
    return { success: true, user: activeUser };
  }

  function deleteUser(userId) {
    if (!userId || userId === 'usr_default') {
      return { success: false, error: 'Cannot delete default profile' };
    }
    let reg = getUsersList();
    reg = reg.filter(u => u.id !== userId);
    localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(reg));

    // Clear partitioned keys
    try {
      ['attempts', 'bookmarks', 'mistakes', 'chapter_progress', 'active_practice', 'active_quiz', 'streak'].forEach(k => {
        localStorage.removeItem(getUserKey(k, userId));
      });
    } catch (e) {}

    if (activeUser && activeUser.id === userId) {
      logoutUser();
    }
    return { success: true };
  }

  function exportUserData(userId) {
    const uid = userId || (activeUser ? activeUser.id : 'usr_default');
    const reg = getUsersList();
    const user = reg.find(u => u.id === uid) || activeUser || DEFAULT_USER;

    const bundle = {
      app: 'SSC_CGL_MasterPrep',
      version: '2.0',
      exportedAt: new Date().toISOString(),
      user: user,
      attempts: uid === (activeUser ? activeUser.id : '') ? attemptsCache : JSON.parse(localStorage.getItem(getUserKey('attempts', uid)) || '[]'),
      bookmarks: uid === (activeUser ? activeUser.id : '') ? bookmarksCache : JSON.parse(localStorage.getItem(getUserKey('bookmarks', uid)) || '[]'),
      mistakes: uid === (activeUser ? activeUser.id : '') ? mistakesCache : JSON.parse(localStorage.getItem(getUserKey('mistakes', uid)) || '[]'),
      chapterProgress: uid === (activeUser ? activeUser.id : '') ? chapterProgressCache : JSON.parse(localStorage.getItem(getUserKey('chapter_progress', uid)) || '{}'),
      activePractice: cleanPracticeSessionForStorage(uid === (activeUser ? activeUser.id : '') ? activePracticeSession : JSON.parse(localStorage.getItem(getUserKey('active_practice', uid)) || 'null')),
      activeQuiz: uid === (activeUser ? activeUser.id : '') ? activeQuizSession : JSON.parse(localStorage.getItem(getUserKey('active_quiz', uid)) || 'null'),
      streak: getStreakInfo()
    };
    return bundle;
  }

  function importUserData(bundle) {
    if (!bundle || (!bundle.user && !bundle.chapterProgress && !bundle.attempts)) {
      throw new Error('Invalid preparation backup format');
    }

    const importedUser = bundle.user || {
      id: 'usr_synced_' + Date.now(),
      name: 'Synced Aspirant',
      username: 'synced_user',
      avatar: 'fa-user-check',
      syncKey: generateSyncKey(),
      createdAt: Date.now()
    };

    let reg = getUsersList();
    const existingIdx = reg.findIndex(u => u.id === importedUser.id || (u.syncKey && u.syncKey === importedUser.syncKey));

    if (existingIdx !== -1) {
      reg[existingIdx] = { ...reg[existingIdx], ...importedUser, lastActive: Date.now() };
      importedUser.id = reg[existingIdx].id;
    } else {
      reg.unshift(importedUser);
    }
    localStorage.setItem(GLOBAL_KEYS.USERS_REGISTRY, JSON.stringify(reg));

    const uid = importedUser.id;

    if (bundle.attempts) localStorage.setItem(getUserKey('attempts', uid), JSON.stringify(bundle.attempts));
    if (bundle.bookmarks) localStorage.setItem(getUserKey('bookmarks', uid), JSON.stringify(bundle.bookmarks));
    if (bundle.mistakes) localStorage.setItem(getUserKey('mistakes', uid), JSON.stringify(bundle.mistakes));
    if (bundle.chapterProgress) localStorage.setItem(getUserKey('chapter_progress', uid), JSON.stringify(bundle.chapterProgress));
    if (bundle.activePractice) localStorage.setItem(getUserKey('active_practice', uid), JSON.stringify(bundle.activePractice));
    if (bundle.activeQuiz) localStorage.setItem(getUserKey('active_quiz', uid), JSON.stringify(bundle.activeQuiz));
    if (bundle.streak) localStorage.setItem(getUserKey('streak', uid), JSON.stringify(bundle.streak));

    activeUser = importedUser;
    localStorage.setItem(GLOBAL_KEYS.ACTIVE_USER_ID, uid);
    loadUserDataFromLocalStorage(uid);
    rehydrateActiveSessions();
    saveAll();

    emit('userSwitch', activeUser);
    return activeUser;
  }

  function updateChapterProgress(subject, chapterName, session) {
    const key = `${subject}_${chapterName}`;
    const answeredCount = Object.keys(session.answeredMap || {}).length;
    const acc = answeredCount > 0 ? Math.round((session.correctCount / answeredCount) * 100) : 0;
    const totalQ = session.totalQuestions || getQuestionsForChapter(subject, chapterName).length || 1;

    chapterProgressCache[key] = {
      subject: subject,
      chapter: chapterName,
      solvedCount: answeredCount,
      correctCount: session.correctCount || 0,
      wrongCount: session.wrongCount || 0,
      accuracy: acc,
      lastQIndex: session.currentQIndex || 0,
      totalQuestions: totalQ,
      lastUpdated: Date.now(),
      isCompleted: answeredCount >= totalQ
    };

    saveAll();
  }

  function markChapterCompleted(subject, chapterName, session) {
    const key = `${subject}_${chapterName}`;
    updateChapterProgress(subject, chapterName, session);
    if (chapterProgressCache[key]) {
      chapterProgressCache[key].isCompleted = true;
    }
    saveAll();
  }

  function getCompletedChaptersList() {
    return Object.values(chapterProgressCache).filter(c => c.isCompleted || c.solvedCount >= 10);
  }

  function updateDailyStreak() {
    const today = new Date().toISOString().split('T')[0];
    const streakData = JSON.parse(localStorage.getItem(LS_KEYS.STREAK) || '{"count": 1, "lastDate": ""}');

    if (streakData.lastDate) {
      const last = new Date(streakData.lastDate);
      const now = new Date(today);
      const diffDays = Math.round((now - last) / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        streakData.count += 1;
        streakData.lastDate = today;
      } else if (diffDays > 1) {
        streakData.count = 1;
        streakData.lastDate = today;
      }
    } else {
      streakData.lastDate = today;
      streakData.count = 1;
    }
    localStorage.setItem(LS_KEYS.STREAK, JSON.stringify(streakData));
  }

  return {
    init,

    // Questions CRUD & Queries
    getAllQuestions: () => [...questionsCache],
    getQuestionById: (id) => questionsCache.find(q => q.id === id),

    getQuestionsByFilter: (filters = {}) => {
      return questionsCache.filter(q => {
        if (filters.subject && filters.subject !== 'All' && q.subject !== filters.subject) return false;
        if (filters.topic && filters.topic !== 'All') {
          const expected = TOPIC_ALIASES[filters.topic] || filters.topic;
          if (Array.isArray(expected)) {
            if (!expected.includes(q.topic)) return false;
          } else if (q.topic !== expected && q.topic !== filters.topic) {
            return false;
          }
        }
        if (filters.difficulty && filters.difficulty !== 'All' && q.difficulty !== filters.difficulty) return false;
        if (filters.status && filters.status !== 'All' && q.status !== filters.status) return false;
        if (filters.year && filters.year !== 'All') {
          if (!q.year || !q.year.includes(filters.year)) return false;
        }
        if (filters.search) {
          const s = filters.search.toLowerCase();
          const matchQ = q.question && q.question.toLowerCase().includes(s);
          const matchT = q.topic && q.topic.toLowerCase().includes(s);
          if (!matchQ && !matchT) return false;
        }
        return true;
      });
    },

    // Strict duplicate detection on single insertion
    addQuestion: (qData) => {
      ensureFingerprintIndices();
      const normQ = normalizeText(qData.question);
      const fp = getQuestionFingerprint(qData);

      // Block duplicate if question text or fingerprint already exists
      if (fingerprintSet.has(fp) || normalizedQuestionTextSet.has(normQ)) {
        console.warn('Duplicate question insertion blocked:', qData.question.slice(0, 60));
        return null;
      }

      const newQ = {
        id: qData.id || 'q_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
        subject: qData.subject || 'Maths',
        topic: qData.topic || 'General',
        question: qData.question || '',
        options: qData.options || ['', '', '', ''],
        correct: qData.correct || 'A',
        difficulty: qData.difficulty || 'Medium',
        year: qData.year || 'SSC CGL Practice',
        solution: qData.solution || '',
        status: qData.status || 'Approved',
        createdAt: Date.now()
      };

      questionsCache.unshift(newQ);
      fingerprintSet.add(fp);
      normalizedQuestionTextSet.add(normQ);

      persistEditedBank();
      return newQ;
    },

    // Strict bulk deduplication on sync
    addBulkQuestions: (qList) => {
      ensureFingerprintIndices();
      let added = 0;
      const newlyAdded = [];

      qList.forEach(q => {
        if (!q.question || !q.options || q.options.length < 4) return;
        const normQ = normalizeText(q.question);
        const fp = getQuestionFingerprint(q);

        // Discard duplicates across entire database
        if (fingerprintSet.has(fp) || normalizedQuestionTextSet.has(normQ)) {
          return;
        }

        const newQ = {
          id: q.id || 'q_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
          subject: q.subject || 'Maths',
          topic: q.topic || 'General',
          question: q.question,
          options: q.options,
          correct: q.correct || 'A',
          difficulty: q.difficulty || 'Medium',
          year: q.year || 'SSC CGL PYQ',
          solution: q.solution || '',
          status: q.status || 'Approved',
          createdAt: Date.now()
        };

        questionsCache.push(newQ);
        fingerprintSet.add(fp);
        normalizedQuestionTextSet.add(normQ);
        newlyAdded.push(newQ);
        added++;
      });

      if (newlyAdded.length > 0) {
        persistEditedBank();
      }
      return added;
    },

    updateQuestion: (id, fields) => {
      const idx = questionsCache.findIndex(q => q.id === id);
      if (idx !== -1) {
        questionsCache[idx] = { ...questionsCache[idx], ...fields };
        persistEditedBank();
        return questionsCache[idx];
      }
      return null;
    },

    deleteQuestion: (id) => {
      questionsCache = questionsCache.filter(q => q.id !== id);
      rebuildFingerprintIndices();
      persistEditedBank();
    },

    resetToDefaultBank: async () => {
      const m = getBankManifest();
      if (m) {
        // Load any subject files not loaded yet (all of them, if the edited bank was in use)
        const parts = () => window.PRELOADED_QUESTION_PARTS || {};
        await Promise.all(m.parts.filter(p => !Array.isArray(parts()[p.subject])).map(p => loadScript(p.file)));
        questionsCache = m.parts.flatMap(p => parts()[p.subject] || []);
      } else if (window.PRELOADED_QUESTIONS && Array.isArray(window.PRELOADED_QUESTIONS)) {
        questionsCache = [...window.PRELOADED_QUESTIONS];
      }
      markBankFullyLoaded();
      rebuildFingerprintIndices();
      setBankCustomized(false);
      writeQuestionsToIDB(questionsCache);
    },

    // On-demand loading of the built-in bank
    ensureSubjects,
    ensureAllSubjects,
    isSubjectLoaded,
    isBankFullyLoaded: () => bankFullyLoaded,
    getTotalQuestionCount,

    // Practice Session Engine API
    getQuestionsForChapter,
    getChaptersForPractice,
    getActivePracticeSession,
    saveActivePracticeSession,
    updateChapterProgress,
    markChapterCompleted,
    getCompletedChaptersList,

    // Accurate Subject and Topic Summaries (uses actual question count)
    getSubjectsSummary: () => {
      const subs = {};
      Object.keys(SUBJECT_CHAPTERS).forEach(sub => {
        subs[sub] = { questions: getSubjectQuestionCount(sub), topics: SUBJECT_CHAPTERS[sub] };
      });
      return subs;
    },

    getTopicsBySubject: (subject) => {
      const getCountFor = (sub, ch) => getQuestionsForChapter(sub, ch).length;

      if (subject === 'All') {
        return Object.entries(SUBJECT_CHAPTERS).flatMap(([sub, list]) =>
          list.map(c => {
            const cnt = getCountFor(sub, c);
            return {
              name: c,
              subject: sub,
              count: cnt,
              easyCount: Math.round(cnt * 0.3),
              mediumCount: Math.round(cnt * 0.5),
              hardCount: Math.round(cnt * 0.2)
            };
          })
        );
      }

      return (SUBJECT_CHAPTERS[subject] || []).map(c => {
        const cnt = getCountFor(subject, c);
        return {
          name: c,
          subject: subject,
          count: cnt,
          easyCount: Math.round(cnt * 0.3),
          mediumCount: Math.round(cnt * 0.5),
          hardCount: Math.round(cnt * 0.2)
        };
      });
    },

    // Test Attempts
    saveAttempt: (data) => {
      const att = {
        id: 'att_' + Date.now(),
        date: new Date().toISOString(),
        title: data.title || 'Practice Quiz',
        mode: data.mode || 'Topic',
        totalQuestions: data.totalQuestions || 0,
        attempted: data.attempted || 0,
        correct: data.correct || 0,
        wrong: data.wrong || 0,
        skipped: data.skipped || 0,
        score: data.score || 0,
        maxScore: data.maxScore || (data.totalQuestions * 2),
        accuracy: data.accuracy || 0,
        timeTakenSeconds: data.timeTakenSeconds || 0,
        subjectBreakdown: data.subjectBreakdown || {}
      };
      attemptsCache.unshift(att);
      saveAll();
      return att;
    },

    getAllAttempts: () => [...attemptsCache],

    // Bookmarks
    isBookmarked: (id) => bookmarksCache.some(b => b.id === id),

    toggleBookmark: (id) => {
      const idx = bookmarksCache.findIndex(b => b.id === id);
      if (idx !== -1) {
        bookmarksCache.splice(idx, 1);
        saveAll();
        return false;
      } else {
        bookmarksCache.unshift({ id: id, savedAt: Date.now() });
        saveAll();
        return true;
      }
    },

    getBookmarkedQuestions: () => {
      const ids = new Set(bookmarksCache.map(b => b.id));
      return questionsCache.filter(q => ids.has(q.id));
    },

    clearBookmarks: () => {
      bookmarksCache = [];
      saveAll();
    },

    // Mistakes
    addMistake: (id) => {
      const exists = mistakesCache.some(m => m.id === id);
      if (!exists) {
        mistakesCache.unshift({ id: id, addedAt: Date.now(), wrongCount: 1 });
        saveAll();
      }
    },

    removeMistake: (id) => {
      mistakesCache = mistakesCache.filter(m => m.id !== id);
      saveAll();
    },

    getMistakeQuestions: () => {
      const ids = new Set(mistakesCache.map(m => m.id));
      return questionsCache.filter(q => ids.has(q.id));
    },

    clearMistakes: () => {
      mistakesCache = [];
      saveAll();
    },

    getStreakInfo: () => {
      return JSON.parse(localStorage.getItem(getUserKey('streak')) || localStorage.getItem(LS_KEYS.STREAK) || '{"count": 1, "lastDate": ""}');
    },

    // User Management & Sync
    getCurrentUser,
    setCurrentUser,
    getUsersList,
    loginUser,
    logoutUser,
    switchUser,
    deleteUser,
    exportUserData,
    importUserData,

    // Active Sessions (Practice & Timed Quiz)
    clearActivePracticeSession,
    getActiveQuizSession,
    saveActiveQuizSession,
    clearActiveQuizSession,

    // State events
    on,
    emit
  };
})();
