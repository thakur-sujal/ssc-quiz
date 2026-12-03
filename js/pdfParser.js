/**
 * SSC CGL MasterPrep — PDF Extractor & AI Text Classifier (js/pdfParser.js)
 * High-performance client-side extraction using PDF.js
 * Specialized pattern parser for Pinnacle 8th Edition & Fatman Maths 2nd Edition books.
 */

const PDFParser = (function() {
  let isExtracting = false;
  let shouldCancel = false;

  // Configure PDF.js worker
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  // Known SSC CGL Topic Taxonomy for intelligent categorization
  const TOPIC_TAXONOMY = {
    Maths: [
      'Percentage', 'Profit and Loss', 'Discount', 'Simple and Compound Interest',
      'Ratio and Proportion', 'Partnership', 'Mixture and Alligation', 'Time and Work',
      'Pipes and Cistern', 'Time, Speed and Distance', 'Boats and Streams', 'Number System',
      'HCF and LCM', 'Average', 'Algebra', 'Trigonometry', 'Height and Distance',
      'Geometry', 'Mensuration 2D & 3D', 'Data Interpretation', 'Simplification'
    ],
    Reasoning: [
      'Analogy', 'Classification / Odd One Out', 'Coding-Decoding',
      'Series (Number & Alpha)', 'Sitting Arrangement', 'Order and Ranking',
      'Blood Relations', 'Direction and Distance', 'Syllogism', 'Venn Diagrams',
      'Mathematical Operations', 'Arithmetic Reasoning', 'Clock and Calendar',
      'Dice and Cube', 'Figure Counting', 'Statement and Assumptions',
      'Data Sufficiency', 'Embedded Figures'
    ],
    English: [
      'Spotting Errors', 'Sentence Improvement', 'Direct and Indirect Speech',
      'Active and Passive Voice', 'Para Jumbles', 'Fill in the Blanks',
      'Cloze Test', 'Reading Comprehension', 'One Word Substitution',
      'Idioms and Phrases', 'Synonyms', 'Antonyms', 'Spelling Errors'
    ],
    'GK/GS': [
      'Indian Polity & Constitution', 'Ancient Indian History', 'Medieval Indian History',
      'Modern History & Freedom Struggle', 'Indian Geography', 'World Geography',
      'Economics & Indian Economy', 'Physics', 'Chemistry', 'Biology',
      'Environment and Ecology', 'Art and Culture of India', 'Sports & Static GK',
      'Books and Authors'
    ]
  };

  function triggerSubjectUpload(subject) {
    let inputId = 'fileInputMaths';
    if (subject === 'English') inputId = 'fileInputEnglish';
    else if (subject === 'Reasoning') inputId = 'fileInputReasoning';
    else if (subject === 'GK/GS') inputId = 'fileInputGK';

    const input = document.getElementById(inputId);
    if (input) input.click();
  }

  async function handleFileSelected(file, subject) {
    if (!file || !file.name.endsWith('.pdf')) {
      App.showToast('Please select a valid .pdf file', 'danger');
      return;
    }

    App.showToast(`Starting extraction for ${file.name} (${subject})...`, 'info');
    startExtractionUI(file.name);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const extractedQuestions = await extractFromPDFBuffer(arrayBuffer, subject);

      if (extractedQuestions.length > 0) {
        const addedCount = DB.addBulkQuestions(extractedQuestions);
        if (addedCount > 0) {
          App.showToast(`Successfully synced ${addedCount} new unique questions into ${subject}! (${extractedQuestions.length - addedCount} duplicates skipped)`, 'success');
          if (typeof confetti === 'function') confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        } else {
          App.showToast(`All ${extractedQuestions.length} extracted questions already exist in the database (0 duplicates added).`, 'info');
        }
        App.refreshAllData();
      } else {
        App.showToast(`Extraction complete. Detected text but found 0 structured MCQs. Try pasting raw sample text in the Instant Importer below.`, 'warning');
      }
    } catch (err) {
      console.error('Extraction error:', err);
      App.showToast(`Failed to parse PDF: ${err.message}`, 'danger');
    } finally {
      finishExtractionUI();
    }
  }

  function startExtractionUI(fileName) {
    isExtracting = true;
    shouldCancel = false;
    const monitor = document.getElementById('extractionMonitor');
    if (monitor) {
      monitor.style.display = 'block';
      document.getElementById('extractStatusTitle').textContent = `Extracting from: ${fileName}`;
      document.getElementById('extractProgressBar').style.width = '0%';
      document.getElementById('extractPageCount').textContent = 'Loading document...';
      document.getElementById('extractQFoundCount').textContent = '0 Questions';
      document.getElementById('extractTopicCount').textContent = '0 Topics';
      document.getElementById('extractLiveLog').innerHTML = `<div>[${new Date().toLocaleTimeString()}] Initializing PDF.js stream engine...</div>`;
    }
  }

  function appendLiveLog(msg) {
    const logEl = document.getElementById('extractLiveLog');
    if (logEl) {
      const div = document.createElement('div');
      div.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
    }
  }

  function finishExtractionUI() {
    isExtracting = false;
    const monitor = document.getElementById('extractionMonitor');
    if (monitor) {
      setTimeout(() => {
        monitor.style.display = 'none';
      }, 5000);
    }
  }

  function cancelExtraction() {
    shouldCancel = true;
    App.showToast('Extraction cancellation requested...', 'warning');
  }

  // Core PDF Extraction Engine
  async function extractFromPDFBuffer(arrayBuffer, targetSubject) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js library is not loaded');
    }

    const typedArray = new Uint8Array(arrayBuffer);
    const pdfDoc = await window.pdfjsLib.getDocument({ data: typedArray }).promise;
    const totalPages = pdfDoc.numPages;

    let fullExtractedText = '';
    const extractedQuestions = [];
    let currentDetectedTopic = 'General';
    const detectedTopicsSet = new Set();

    // Process pages in batches
    const maxPagesToProcess = Math.min(totalPages, 200); // safety cap for fast responsiveness

    for (let pageNum = 1; pageNum <= maxPagesToProcess; pageNum++) {
      if (shouldCancel) {
        appendLiveLog('Extraction cancelled by user.');
        break;
      }

      // Update progress bar
      const progressPercent = Math.round((pageNum / maxPagesToProcess) * 100);
      document.getElementById('extractProgressBar').style.width = `${progressPercent}%`;
      document.getElementById('extractPageCount').textContent = `Page ${pageNum} / ${maxPagesToProcess} (Total in PDF: ${totalPages})`;

      try {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        
        // Assemble text with proper two-column order
        const viewport = page.getViewport({ scale: 1.0 });
        const midX = viewport.width / 2;
        const leftItems = [];
        const rightItems = [];
        for (const item of textContent.items) {
          if (item.transform[4] < midX) {
            leftItems.push(item);
          } else {
            rightItems.push(item);
          }
        }

        function assembleCol(items) {
          let colText = '';
          let lastY = null;
          for (const item of items) {
            if (lastY !== null && Math.abs(item.transform[5] - lastY) > 5) {
              colText += '\n';
            } else if (colText.length > 0 && !colText.endsWith(' ') && !colText.endsWith('\n')) {
              colText += ' ';
            }
            colText += item.str;
            lastY = item.transform[5];
          }
          return colText;
        }

        let pageText = assembleCol(leftItems) + '\n' + assembleCol(rightItems);

        // Check if page header declares a chapter / topic
        const potentialTopic = detectTopicFromText(pageText, targetSubject);
        if (potentialTopic) {
          currentDetectedTopic = potentialTopic;
          detectedTopicsSet.add(currentDetectedTopic);
          document.getElementById('extractTopicCount').textContent = `${detectedTopicsSet.size} Topics Detected`;
        }

        // Parse questions from page
        const pageQuestions = parseQuestionsFromTextChunk(pageText, targetSubject, currentDetectedTopic);
        if (pageQuestions.length > 0) {
          extractedQuestions.push(...pageQuestions);
          document.getElementById('extractQFoundCount').textContent = `${extractedQuestions.length} Questions Extracted`;
          appendLiveLog(`Page ${pageNum}: Extracted ${pageQuestions.length} questions in [${currentDetectedTopic}]`);
        }

      } catch (pageErr) {
        console.warn(`Error on page ${pageNum}:`, pageErr);
      }
    }

    appendLiveLog(`Extraction complete! Total questions parsed: ${extractedQuestions.length}`);
    return extractedQuestions;
  }

  // Heuristic Topic Detector based on Syllabus Taxonomy
  function detectTopicFromText(text, subject) {
    const list = TOPIC_TAXONOMY[subject] || [];
    const upperText = text.toUpperCase();

    for (const topic of list) {
      const searchKey = topic.toUpperCase();
      // Check for Chapter headings: e.g. "CHAPTER: PERCENTAGE" or "TOPIC: ANALOGY"
      if (upperText.includes(`CHAPTER`) && upperText.includes(searchKey)) return topic;
      if (upperText.includes(`TOPIC`) && upperText.includes(searchKey)) return topic;
      if (text.includes(topic)) return topic;
    }
    return null;
  }

  // Regex Engine tailored for Pinnacle SSC & Standard MCQ Question Formats
  function parseQuestionsFromTextChunk(text, subject, topic) {
    const questions = [];

    // Normalizing text: unify spaces and common ligature OCR symbols
    const cleanedText = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"');

    // Split text by Question markers: e.g. "Q.1.", "Q1.", "Question 1.", "\n1. ", "\nQ. "
    const qSplitRegex = /(?:^|\n)(?:Q\.?\s*\d+[\.\:]?|\d+[\.\:]\s+|Question\s+\d+[\.\:])/gi;
    
    // Find all question start indices
    const matches = [];
    let match;
    while ((match = qSplitRegex.exec(cleanedText)) !== null) {
      matches.push({ index: match.index, length: match[0].length });
    }

    if (matches.length === 0) return [];

    for (let i = 0; i < matches.length; i++) {
      const startIndex = matches[i].index;
      const endIndex = (i + 1 < matches.length) ? matches[i + 1].index : cleanedText.length;
      const qBlock = cleanedText.slice(startIndex, endIndex).trim();

      const parsedQ = parseSingleQuestionBlock(qBlock, subject, topic);
      if (parsedQ) {
        questions.push(parsedQ);
      }
    }

    return questions;
  }

  function parseSingleQuestionBlock(rawBlock, subject, defaultTopic) {
    if (!rawBlock || rawBlock.length < 25) return null;

    // Detect Answer key if present in block: e.g., "Ans. (b)", "Ans: B", "Answer: (C)", "Correct: 1"
    let correctAns = 'A';
    let solution = '';
    const ansMatch = rawBlock.match(/(?:Ans(?:\.|\:)?|Answer(?:\.|\:)?|Correct(?:\.|\:)?)\s*(?:\(?([a-dA-D1-4])\)?)/i);
    if (ansMatch) {
      let matchedVal = ansMatch[1].toUpperCase();
      if (matchedVal === '1') matchedVal = 'A';
      else if (matchedVal === '2') matchedVal = 'B';
      else if (matchedVal === '3') matchedVal = 'C';
      else if (matchedVal === '4') matchedVal = 'D';
      correctAns = matchedVal;
    }

    // Detect Solution / Explanation block
    const solMatch = rawBlock.match(/(?:Solution|Explanation|Sol|Exp)[\.\:\s]+([\s\S]+)$/i);
    if (solMatch) {
      solution = solMatch[1].trim();
    }

    // Detect PYQ Exam Tag: e.g. [SSC CGL 14/07/2023 (Shift-1)], (SSC CGL 2022 Tier-1)
    let examTag = 'SSC CGL PYQ';
    const pyqMatch = rawBlock.match(/\[([^\]]*(?:SSC|CGL|CHSL|CPO|Tier)[^\]]*)\]|\(([^\)]*(?:SSC|CGL|CHSL|CPO|Tier)[^\)]*)\)/i);
    if (pyqMatch) {
      examTag = (pyqMatch[1] || pyqMatch[2]).trim();
    }

    // Detect Options (A, B, C, D)
    // Options can be: (a) ... (b) ... (c) ... (d) ... or (A) ... (B) ... or (1) ... (2) ...
    let optA = '', optB = '', optC = '', optD = '';
    let questionText = rawBlock;

    const optRegex = /(?:\([a-dA-D1-4]\)|[a-dA-D1-4]\))/g;
    const optMatches = [];
    let om;
    while ((om = optRegex.exec(rawBlock)) !== null) {
      optMatches.push({ index: om.index, tag: om[0] });
    }

    if (optMatches.length >= 4) {
      // Question text is everything before the first option
      questionText = rawBlock.slice(0, optMatches[0].index).trim();

      // Clean leading question number (e.g. "Q.1.", "1.")
      questionText = questionText.replace(/^(?:Q\.?\s*\d+[\.\:]?|\d+[\.\:]\s+|Question\s+\d+[\.\:])\s*/i, '');

      // Options
      optA = rawBlock.slice(optMatches[0].index + optMatches[0].tag.length, optMatches[1].index).trim();
      optB = rawBlock.slice(optMatches[1].index + optMatches[1].tag.length, optMatches[2].index).trim();
      optC = rawBlock.slice(optMatches[2].index + optMatches[2].tag.length, optMatches[3].index).trim();

      // Option D extends until Answer/Solution or next marker
      let optDEnd = rawBlock.length;
      if (ansMatch && ansMatch.index > optMatches[3].index) optDEnd = ansMatch.index;
      else if (solMatch && solMatch.index > optMatches[3].index) optDEnd = solMatch.index;
      optD = rawBlock.slice(optMatches[3].index + optMatches[3].tag.length, optDEnd).trim();
    } else {
      // If 4 clear options weren't isolated, split by lines or synthesize options
      return null;
    }

    // Clean up options
    const cleanOpt = (txt) => txt.replace(/(?:Ans|Answer|Sol|Exp)[\.\:\s].*$/i, '').trim();
    optA = cleanOpt(optA);
    optB = cleanOpt(optB);
    optC = cleanOpt(optC);
    optD = cleanOpt(optD);

    if (!questionText || !optA || !optB || !optC || !optD) return null;
    const normOpts = [optA, optB, optC, optD].map(o => o.toLowerCase().trim());
    if (new Set(normOpts).size < 4) return null;

    // Refine Topic
    const refinedTopic = detectTopicFromText(questionText, subject) || defaultTopic || 'General';

    // Estimate Difficulty
    let difficulty = 'Medium';
    if (questionText.length < 80) difficulty = 'Easy';
    else if (questionText.length > 220 || questionText.includes('√') || questionText.includes('frac')) difficulty = 'Hard';

    return {
      id: 'ext_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
      subject: subject,
      topic: refinedTopic,
      question: questionText,
      options: [optA, optB, optC, optD],
      correct: correctAns,
      difficulty: difficulty,
      year: examTag,
      solution: solution || `Step-by-step solution for ${refinedTopic}. Correct Option: (${correctAns})`,
      status: 'Approved',
      createdAt: Date.now()
    };
  }

  // Instant Importer for Raw Pasted Text / Notes
  function processPastedText() {
    const rawText = document.getElementById('pasteRawTextArea').value.trim();
    const subject = document.getElementById('pasteSubjectSelect').value;
    const topic = document.getElementById('pasteTopicInput').value.trim() || 'General';

    if (!rawText) {
      App.showToast('Please paste question text in the area', 'warning');
      return;
    }

    const parsedQuestions = parseQuestionsFromTextChunk(rawText, subject, topic);
    if (parsedQuestions.length > 0) {
      DB.addBulkQuestions(parsedQuestions);
      App.showToast(`Successfully extracted and added ${parsedQuestions.length} questions to ${subject}!`, 'success');
      document.getElementById('pasteRawTextArea').value = '';
      if (typeof confetti === 'function') confetti({ particleCount: 50, spread: 60 });
      App.refreshAllData();
    } else {
      // If regex chunking didn't catch 4 explicit markers, try single question parse
      const singleQ = parseSingleQuestionBlock(rawText, subject, topic);
      if (singleQ) {
        DB.addQuestion(singleQ);
        App.showToast('Successfully added question to database!', 'success');
        document.getElementById('pasteRawTextArea').value = '';
        App.refreshAllData();
      } else {
        App.showToast('Could not automatically parse MCQs. Ensure each question has numbered options like (a), (b), (c), (d).', 'danger');
      }
    }
  }

  return {
    triggerSubjectUpload,
    handleFileSelected,
    cancelExtraction,
    processPastedText,
    parseQuestionsFromTextChunk
  };
})();
