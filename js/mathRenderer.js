/**
 * SSC CGL MasterPrep — Math & KaTeX Formula Renderer Utility
 * Provides intelligent math preprocessing, auto-wrapping of LaTeX & equations,
 * and seamless publication-quality math rendering across all quiz views.
 */

window.MathRenderer = (function () {
  'use strict';

  // KaTeX auto-render default configuration
  const defaultOptions = {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\[', right: '\\]', display: true },
      { left: '\\(', right: '\\)', display: false }
    ],
    throwOnError: false,
    errorColor: '#f43f5e',
    strict: false,
    trust: false
  };

  /**
   * Intelligently pre-formats question text, options, or solutions
   * to enhance mathematical expressions before KaTeX rendering.
   * Handles PDF character artifacts, Unicode powers, angles, and unwrapped LaTeX.
   */
  function preprocessMathText(text) {
    if (!text || typeof text !== 'string') return '';

    let res = text;

    // 1. If already contains standard LaTeX delimiters $...$, preserve them
    const hasDollarDelimiters = /\$[^\$]+\$/.test(res) || /\$\$[^\$]+\$\$/.test(res);

    // 2. Normalize mathematical italic letters extracted from PDFs (Mathematical Alphanumeric Symbols)
    // 𝑥, 𝑦, 𝑧, 𝑎, 𝑏, 𝑐, etc.
    res = res.replace(/[\u{1D434}-\u{1D467}\u{1D482}-\u{1D4B5}]/gu, char => {
      const code = char.codePointAt(0);
      if (code >= 0x1D434 && code <= 0x1D44D) return String.fromCharCode(code - 0x1D434 + 65); // A-Z italic
      if (code >= 0x1D44E && code <= 0x1D467) return String.fromCharCode(code - 0x1D44E + 97); // a-z italic
      return char;
    });

    // 3. Normalize separated mathematical operators from PDF spacing (e.g. "s in θ" -> "sin θ")
    res = res.replace(/\b([sS])\s+([iI])\s+([nN])\b/g, '$1$2$3')
             .replace(/\b([cC])\s+([oO])\s+([sS])\b/g, '$1$2$3')
             .replace(/\b([tT])\s+([aA])\s+([nN])\b/g, '$1$2$3')
             .replace(/\b([cC])\s+([oO])\s+([tT])\b/g, '$1$2$3')
             .replace(/\b([sS])\s+([eE])\s+([cC])\b/g, '$1$2$3')
             .replace(/\b([cC])\s+([oO])\s+([sS])\s+([eE])\s+([cC])\b/g, '$1$2$3$4$5');

    // 4. Wrap standalone LaTeX commands that lack $...$ delimiters
    // e.g. \frac{...}{...}, \sqrt{...}, \pm, \times, \div, \alpha, \beta, \theta, \pi
    if (!hasDollarDelimiters) {
      // Find unwrapped \frac{...}{...} or \sqrt{...}
      res = res.replace(/(\\frac\{[^{}]+\}\{[^{}]+\})/g, '$$$1$$');
      res = res.replace(/(\\sqrt\{[^{}]+\})/g, '$$$1$$');

      // Convert Unicode superscripts to LaTeX ($x^2$, $a^3$)
      // ² -> ^2, ³ -> ^3, ⁴ -> ^4, etc.
      res = res.replace(/([a-zA-Z0-9\)])([²³⁴⁵⁶⁷⁸⁹])/g, (match, base, sup) => {
        const map = { '²': '^2', '³': '^3', '⁴': '^4', '⁵': '^5', '⁶': '^6', '⁷': '^7', '⁸': '^8', '⁹': '^9' };
        return `$${base}${map[sup]}$`;
      });

      // Wrap geometric angle expressions e.g. "∠ABC = 40°" -> "$\angle ABC = 40^\circ$"
      res = res.replace(/∠([A-Za-z]{1,3})/g, '$$\\angle $1$$');

      // Wrap triangle similarity/congruence: ∆ ABC ∽ ∆ DEF -> $\triangle ABC \sim \triangle DEF$
      res = res.replace(/[∆Δ]\s*([A-Za-z]{3})/g, '$$\\triangle $1$$');

      // Common geometry symbols
      res = res.replace(/\b∥\b/g, '$$\\parallel$$');
      res = res.replace(/\b∽\b/g, '$$\\sim$$');
    }

    return res;
  }

  /**
   * Renders KaTeX mathematics inside a DOM element or container.
   * Safe to call multiple times on any container.
   */
  function render(element, options) {
    if (!element) return;
    if (typeof window.renderMathInElement !== 'function') {
      // KaTeX auto-render not loaded yet, retry shortly
      setTimeout(() => render(element, options), 150);
      return;
    }

    try {
      window.renderMathInElement(element, {
        ...defaultOptions,
        ...(options || {})
      });
    } catch (err) {
      console.warn('MathRenderer warning:', err);
    }
  }

  /**
   * Preprocesses text, sets it as HTML/text on target element, and renders math.
   * @param {HTMLElement} element - Target container element
   * @param {string} rawText - Raw question or option text
   */
  function setContentAndRender(element, rawText) {
    if (!element) return;
    const processed = preprocessMathText(rawText);
    element.textContent = processed;
    render(element);
  }

  /**
   * Formats HTML string containing math formulas and renders all math elements inside.
   */
  function renderMathInContainer(container) {
    if (!container) return;
    render(container);
  }

  return {
    preprocess: preprocessMathText,
    render: render,
    setContentAndRender: setContentAndRender,
    renderContainer: renderMathInContainer
  };
})();
