"""Extract MCQs from Pinnacle 8th edition PDFs into the app's question format.

Usage:
    python3 -I tools/extract_pinnacle.py text  <book.pdf> <cache.json>
    python3 -I tools/extract_pinnacle.py parse <subject> <cache.json> <out.json>

Stage "text" reads every page in pypdf's layout mode (which keeps real word
spacing), splits each page into its columns, and saves the column text in
reading order with the page's chapter header. Reading the PDF is the slow part,
so it is cached.

Stage "parse" turns the cached text into questions (see parse_book).

The PDFs themselves are never committed (.gitignore has *.pdf).
"""
import json
import re
import sys

import pypdf


# ---------------------------------------------------------------------------
# Stage 1: page text by column
# ---------------------------------------------------------------------------

def run_starts(line):
    """Character positions where a run of text starts after 2+ spaces (or at line start)."""
    starts = []
    for m in re.finditer(r'(?:^|(?<=\s\s))\S', line):
        starts.append(m.start())
    return starts


def find_column_cuts(lines):
    """Find the start positions of columns 2 and 3 from where text runs begin.

    Pinnacle pages are 2 or 3 columns of justified text. Column starts show up
    as the most common run-start positions in the middle of the page.
    """
    width = max((len(l) for l in lines), default=0)
    if width < 60:
        return []
    counts = {}
    for l in lines:
        for s in run_starts(l):
            counts[s] = counts.get(s, 0) + 1

    def peak(lo, hi):
        cands = [(c, s) for s, c in counts.items() if lo <= s <= hi]
        if not cands:
            return None
        c, s = max(cands)
        # Prefer the leftmost position that is nearly as common (indented
        # sub-lines start a few characters right of the real column start)
        near = [s2 for s2, c2 in counts.items() if lo <= s2 <= hi and c2 >= 0.5 * c and s2 <= s]
        return (min(near) if near else s, c)

    nlines = sum(1 for l in lines if l.strip())
    three = [peak(int(width * 0.28), int(width * 0.45)), peak(int(width * 0.60), int(width * 0.78))]
    if all(p and p[1] >= 0.3 * nlines for p in three):
        return [three[0][0], three[1][0]]
    two = peak(int(width * 0.40), int(width * 0.60))
    if two and two[1] >= 0.3 * nlines:
        return [two[0]]
    return []


def split_columns(lines, cuts):
    cols = [[] for _ in range(len(cuts) + 1)]
    bounds = [0] + cuts + [10 ** 6]
    for l in lines:
        for i in range(len(cols)):
            seg = l[bounds[i]:bounds[i + 1]]
            cols[i].append(seg)
    return [[re.sub(r'\s+', ' ', s).strip() for s in c] for c in cols]


def page_header(lines):
    """First non-empty line, e.g. 'Pinnacle            Polity' -> 'Polity'."""
    for l in lines:
        if l.strip():
            t = re.sub(r'\s+', ' ', l).strip()
            t = re.sub(r'^Pinnacle\s*', '', t)
            return t
    return ''


def extract_text(pdf_path, cache_path):
    r = pypdf.PdfReader(pdf_path)
    pages = []
    for i, pg in enumerate(r.pages):
        try:
            t = pg.extract_text(extraction_mode='layout') or ''
        except Exception as e:  # a broken page should not stop the book
            print(f'page {i + 1}: {e}', file=sys.stderr)
            t = ''
        lines = t.split('\n')
        header = page_header(lines)
        # drop the header line itself
        body = lines[:]
        for j, l in enumerate(body):
            if l.strip():
                body = body[j + 1:]
                break
        cuts = find_column_cuts(body)
        cols = split_columns(body, cuts)
        pages.append({'page': i + 1, 'header': header, 'cuts': cuts,
                      'text': '\n'.join('\n'.join(c) for c in cols)})
        if (i + 1) % 50 == 0:
            print(f'{i + 1}/{len(r.pages)} pages', file=sys.stderr)
    json.dump(pages, open(cache_path, 'w'), ensure_ascii=False)


# ---------------------------------------------------------------------------
# Stage 2: questions from the column text
# ---------------------------------------------------------------------------

MARKER = re.compile(r'(?:(?<=\s)|^)(Q)\.\s?(\d{1,4})\.|(?:(?<=\s)|^)(Sol)\.\s?(\d{1,4})\.\s?\(?\s?([a-dA-D])\s?\)?')
OPTION = re.compile(r'(?:(?<=\s)|^)\(([a-d])\)\s?')
DATE_LINE = re.compile(r'[^\n]*\b\d{1,2}/\d{1,2}/\d{4}\b[^\n]*')
FIGURE_WORDS = re.compile(r'\b(figure|figures|diagram|image|picture|graph|bar chart|pie chart|table given|following table|mirror|water image|paper is folded)\b', re.I)


def norm_text(t):
    """Same normalisation the app uses for duplicate detection (db.js normalizeText)."""
    t = (t or '').lower()
    t = re.sub(r'[^\w\s]', ' ', t)
    return re.sub(r'\s+', ' ', t).strip()


def clean(t):
    t = t.replace('­', '')
    t = re.sub(r'[ \t]+', ' ', t)
    t = re.sub(r' *\n *', '\n', t)
    t = re.sub(r'\n{2,}', '\n', t)
    return t.strip()


def flow(t):
    """Join wrapped column lines into running text, keeping list-like line breaks."""
    lines = [l.strip() for l in t.split('\n') if l.strip()]
    out = ''
    for l in lines:
        if not out:
            out = l
        elif re.match(r'^([A-D]\.|\d+\.|\([ivx]+\)|[ivx]+\.|Assertion|Reason|Statement|Conclusion|Column|List)', l):
            out += '\n' + l
        elif out.endswith('-') and not out.endswith(' -'):
            out = out[:-1] + l
        else:
            out += ' ' + l
    return out


def split_options(seg):
    """Return (stem, [a, b, c, d]) using the last complete (a)..(d) run in the segment."""
    hits = list(OPTION.finditer(seg))
    # find the last a,b,c,d sequence in order
    for i in range(len(hits) - 4, -1, -1):
        seq = hits[i:i + 4]
        if [h.group(1) for h in seq] == ['a', 'b', 'c', 'd']:
            stem = seg[:seq[0].start()]
            opts = []
            for j, h in enumerate(seq):
                end = seq[j + 1].start() if j < 3 else len(seg)
                opts.append(seg[h.end():end])
            # option (d) runs to the end of its line, plus continuation lines that
            # are clearly part of it would be ambiguous, so stop at the line end
            d_lines = opts[3].split('\n')
            opts[3] = d_lines[0]
            tail = '\n'.join(d_lines[1:])
            return stem, [clean(o).replace('\n', ' ') for o in opts], tail
    return None, None, seg


def is_garbled(text):
    """Detect text broken by PDF math layout: many single-character tokens."""
    toks = re.findall(r'\S+', text)
    if len(toks) < 4:
        return False
    singles = sum(1 for t in toks if len(t) == 1 and t not in ('a', 'A', 'I'))
    return singles / len(toks) > 0.4


def solution_fits(stem, opts, letter, sol):
    """Does this worked solution belong to this question? Columns sometimes
    interleave solutions; a matching one mentions the answer or the question's numbers."""
    nums = lambda t: set(re.findall(r'\d+(?:\.\d+)?', t.replace(',', '')))
    ans_nums = nums(opts['ABCD'.index(letter)])
    sol_nums = nums(sol)
    if ans_nums and ans_nums <= sol_nums:
        return True
    if not ans_nums:
        # word/letter answer: the solution should name it
        ans = opts['ABCD'.index(letter)].strip().rstrip('.')
        return bool(ans) and re.search(r'(?<!\w)' + re.escape(ans) + r'(?!\w)', sol, re.I) is not None
    q_nums = {n for n in nums(stem) if len(n) >= 2}
    return len(q_nums & sol_nums) >= 2


def parse_book(subject, pages, topic_for_header):
    # One running string with page markers so we know each marker's page/header
    text = ''
    page_at = []  # (offset, page, header)
    for p in pages:
        page_at.append((len(text), p['page'], p['header']))
        text += '\n' + clean(p['text']) + '\n'

    def page_info(off):
        lo, hi = 0, len(page_at) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if page_at[mid][0] <= off:
                lo = mid
            else:
                hi = mid - 1
        return page_at[lo][1], page_at[lo][2]

    marks = list(MARKER.finditer(text))
    questions = {}   # (chapter_no, qnum) -> dict
    solutions = {}   # (chapter_no, qnum) -> (letter, text)
    chapter_no = 0
    last_q = 0
    chapter_topic = {}
    last_sol_chapter = {}  # qnum -> chapter it was last asked in (for pairing)
    asked = {}

    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        seg = text[m.end():end]
        page, header = page_info(m.start())
        if m.group(1):  # question
            n = int(m.group(2))
            if n < last_q - 5 or (n == 1 and last_q > 1):
                chapter_no += 1
            last_q = n
            chapter_topic.setdefault(chapter_no, topic_for_header(header))
            questions[(chapter_no, n)] = {'seg': seg, 'page': page, 'header': header,
                                          'topic': topic_for_header(header)}
            asked[n] = chapter_no
        else:
            n = int(m.group(4))
            ch = asked.get(n)
            if ch is None:
                continue
            key = (ch, n)
            if key not in solutions:
                solutions[key] = (m.group(5).upper(), seg)

    out, skipped = [], {}

    def skip(reason):
        skipped[reason] = skipped.get(reason, 0) + 1

    for key, q in questions.items():
        stem, opts, _tail = split_options(q['seg'])
        if stem is None:
            skip('no (a)-(d) options found')
            continue
        if key not in solutions:
            skip('no matching solution/answer')
            continue
        # exam/year tag line inside the stem
        year = ''
        dates = list(DATE_LINE.finditer(stem))
        if dates:
            year = clean(dates[-1].group(0))
            stem = stem[:dates[-1].start()] + stem[dates[-1].end():]
        stem = flow(clean(stem))
        if len(stem) < 15:
            skip('question text missing (passage/figure based)')
            continue
        if any(not o.strip() for o in opts) or any(len(o) > 300 for o in opts):
            skip('empty or overlong option')
            continue
        if len(set(o.lower() for o in opts)) < 4:
            skip('duplicate options')
            continue
        if FIGURE_WORDS.search(stem):
            skip('needs a figure')
            continue
        if subject in ('Maths', 'Reasoning') and (is_garbled(stem) or any(is_garbled(o) for o in opts if len(o) > 6)):
            skip('garbled math layout')
            continue
        if subject == 'Maths' and re.search(r'(?<![\w/])(?:th|rd|nd|st)\s+(?:of|part)\b', stem):
            skip('fraction lost by math layout')
            continue
        if MATH_ITALIC.search(stem) or any(MATH_ITALIC.search(o) for o in opts):
            skip('variables misplaced by math layout')
            continue
        letter, sol = solutions[key]
        sol = flow(clean(sol))
        # Worked maths often loses its layout; better no solution than a scrambled one
        # (the app then shows the correct option)
        if MATH_ITALIC.search(sol) or is_garbled(sol):
            sol = ''
        if sol and subject in ('Maths', 'Reasoning') and not solution_fits(stem, opts, letter, sol):
            sol = ''  # worked solution belongs to a neighbouring question
        topic = q['topic']
        if not topic:
            skip('chapter left out (figure-based, probability, current affairs, ...)')
            continue
        out.append({
            'subject': subject,
            'topic': topic,
            'question': stem,
            'options': opts,
            'correct': letter,
            'difficulty': 'Medium',
            'year': year or 'SSC PYQ (Pinnacle 8th Ed.)',
            'solution': sol,
            '_page': q['page'],
            '_qnum': key[1],
        })
    return out, skipped, {k: v for k, v in sorted(chapter_topic.items())}


# ---------------------------------------------------------------------------
# Chapter -> app topic mapping (topics must match SUBJECT_CHAPTERS in js/db.js)
# ---------------------------------------------------------------------------

# (regex on the chapter title, app topic). None = skip the chapter.
# Sentinels starting with '*' are sorted per question by classify().
TITLE_RULES = {
    'English': [
        (r'spot the error|spotting', 'Spotting Errors'),
        (r'sentence improvement', 'Sentence Improvement'),
        (r'narration|direct', 'Direct and Indirect Speech'),
        (r'active|passive', 'Active and Passive Voice'),
        (r'para\s?jumble', 'Para Jumbles'),
        (r'fill in the blank', 'Fill in the Blanks'),
        (r'cloze', 'Cloze Test'),
        (r'comprehension', 'Reading Comprehension'),
        (r'\bows\b|one word', 'One Word Substitution'),
        (r'idiom', 'Idioms and Phrases'),
        (r'synonym', 'Synonyms'),
        (r'antonym', 'Antonyms'),
        (r'spelling', 'Spelling Errors'),
        (r'homonym|miscellaneous', None),
    ],
    'Maths': [
        (r'number system', 'Number System'),
        (r'hcf|lcm', 'HCF and LCM'),
        (r'simplification', 'Simplification'),
        (r'trigonometry', 'Trigonometry'),
        (r'height and distance', 'Height and Distance'),
        (r'mensuration', 'Mensuration 2D & 3D'),
        (r'coordinate geometry', 'Geometry'),
        (r'geometry', 'Geometry'),
        (r'algebra', 'Algebra'),
        (r'ratio', 'Ratio and Proportion'),
        (r'partnership', 'Partnership'),
        (r'mixture|alligation', 'Mixture and Alligation'),
        (r'work and time|time and work', 'Time and Work'),
        (r'pipe', 'Pipes and Cistern'),
        (r'race|time, speed|speed and distance', 'Time, Speed and Distance'),
        (r'boat', 'Boats and Streams'),
        (r'percentage', 'Percentage'),
        (r'profit', 'Profit and Loss'),
        (r'discount', 'Discount'),
        (r'interest|installment', 'Simple and Compound Interest'),
        (r'mean, median|median', 'Average'),
        (r'average', 'Average'),
        (r'data interpretation', 'Data Interpretation'),
        (r'probability', None),
    ],
    'Reasoning': [
        (r'non\s*-?\s*v\s?erbal', None),       # figure based
        (r'embedded figure|completion of figure|mirror|water image|counting of figure', None),
        (r'analogy', 'Analogy'),
        (r'odd one out|classification', 'Classification / Odd One Out'),
        (r'coding|input output', 'Coding-Decoding'),
        (r'missing number|series', 'Series (Number & Alpha)'),
        (r'statement|conclusion|assumption|syllogism', 'Statement and Assumptions'),
        (r'data sufficiency', 'Data Sufficiency'),
        (r'blood relation', 'Blood Relations'),
        (r'venn', 'Venn Diagrams'),
        (r'cube|dice', 'Dice and Cube'),
        (r'sitting arrangement|puzzle', 'Sitting Arrangement'),
        (r'direction', 'Direction and Distance'),
        (r'arithmetic reasoning|\bage\b', 'Arithmetic Reasoning'),
        (r'mathematical|inequality', 'Mathematical Operations'),
        (r'word arrangement|order|ranking', 'Order and Ranking'),
        (r'calendar|clock', 'Clock and Calendar'),
        (r'word formation|decision making', None),
    ],
    'GK/GS': [
        (r'polity', 'Indian Polity & Constitution'),
        (r'economics', 'Economics & Indian Economy'),
        (r'physics', 'Physics'),
        (r'chemistry', 'Chemistry'),
        (r'biology', '*bio'),
        (r'geography', '*geo'),
        (r'history', '*history'),
        (r'static gk', '*static'),
        (r'current affairs', None),   # dated quickly; left out
    ],
}

GENERIC_HEADERS = re.compile(r'^(reasoning|index|answer key.*|)$', re.I)


def match_title(subject, title):
    t = (title or '').lower()
    t = re.sub(r'^day\s*:?\s*[\w\s\-]*?(?:st|nd|rd|th)\b(\s*-\s*\d+\s*(?:st|nd|rd|th))?\s*', '', t)
    for rx, topic in TITLE_RULES[subject]:
        if re.search(rx, t):
            return topic, True
    return None, False


ENV = r'ecolog|ecosystem|pollut|biodiversity|wildlife|sanctuary|national park|biosphere|climate change|global warming|ozone|greenhouse|endangered|conservation|ramsar|tiger reserve|food chain|forest cover'
MODERN = r'british|east india|governor.general|viceroy|congress|gandhi|nehru|subhas|bose|revolt of 1857|1857|swadeshi|partition of bengal|non.cooperation|civil disobedience|quit india|satyagraha|muslim league|independence|freedom|bhagat singh|tilak|gokhale|ambedkar|simon commission|rowlatt|jallianwala|dalhousie|cornwallis|wellesley|warren hastings|plassey|buxar|1[7-9]\d\d'
MEDIEVAL = r'mughal|sultanate|delhi sultan|akbar|babur|humayun|shah jahan|aurangzeb|jahangir|sher shah|khilji|khalji|tughlaq|lodi|slave dynasty|iltutmish|balban|razia|vijayanagara|bahmani|maratha|shivaji|rajput|chola|chalukya|rashtrakuta|pala|pratihara|bhakti|sufi|guru nanak|kabir|mirabai|alberuni|ibn batuta|krishnadeva'
BOOKS = r'\bbook\b|\bbooks\b|author|autobiography|written by|wrote|novel|biography|memoir|poem|poet'
ART = r'dance|music|musician|singer|instrument|festival|painting|folk|classical|temple|architecture|monument|gharana|raga|sangeet|natak|theatre|puppet|craft|textile|sculpture|cave|stupa|religious place|fair\b|mela'
INDIA_GEO = r'india|indian|\bstate\b|himalaya|ganga|godavari|krishna river|narmada|kaveri|brahmaputra|deccan|western ghats|eastern ghats|thar|rajasthan|kerala|assam|gujarat|maharashtra|punjab|bihar|odisha|karnataka|tamil|andhra|telangana|uttar pradesh|madhya pradesh|west bengal|jharkhand|chhattisgarh|uttarakhand|himachal|sikkim|meghalaya|manipur|mizoram|nagaland|tripura|arunachal|goa|haryana|jammu|ladakh|lakshadweep|andaman|census'


WORLD_GEO = r'earth|ocean|continent|atmosphere|planet|latitude|longitude|volcan|tectonic|plate|equator|tropic|hemisphere|world|globe|sahara|amazon|nile|africa|europe|asia\b|america|australia|antarctic|arctic|pacific|atlantic|strait|canal|country|countries|capital of|mountain range|cyclone|jet stream|ionosphere|troposphere|stratosphere|lava|earthquake|tsunami|glacier|time zone|meridian'


def classify(sentinel, text):
    t = text.lower()
    if sentinel == '*bio':
        return 'Environment and Ecology' if re.search(ENV, t) else 'Biology'
    if sentinel == '*geo':
        if re.search(ENV, t):
            return 'Environment and Ecology'
        if re.search(INDIA_GEO, t):
            return 'Indian Geography'
        return 'World Geography' if re.search(WORLD_GEO, t) else 'Indian Geography'
    if sentinel == '*history':
        if re.search(MODERN, t):
            return 'Modern History & Freedom Struggle'
        if re.search(MEDIEVAL, t):
            return 'Medieval Indian History'
        return 'Ancient Indian History'
    if sentinel == '*static':
        if re.search(BOOKS, t):
            return 'Books and Authors'
        if re.search(ART, t):
            return 'Art and Culture of India'
        return 'Sports & Static GK'
    return sentinel


def page_titles(subject, pages):
    """Effective chapter title per page: a specific header wins; otherwise a known
    title on the page's first lines; otherwise the previous page's title."""
    current = None
    out = []
    for p in pages:
        h = p['header']
        found = False
        if not GENERIC_HEADERS.match(h.strip()):
            topic, found = match_title(subject, h)
            if found:
                current = (h, topic)
        if not found:
            for l in [l for l in p['text'].split('\n') if l.strip()][:3]:
                if len(l) < 45:
                    topic, ok = match_title(subject, l)
                    if ok:
                        current = (l, topic)
                        break
        out.append(current)
    return out


FOOTER = 'Download Pinnacle Exam Preparation App'
WATERMARKS = re.compile(r'(?:Search on )?TG\s?@\w+|Search on TG|www\.ssccglpinnacle\.com|Download Pinnacle Exam Preparation App')
MATH_ITALIC = re.compile('[\U0001D400-\U0001D7FF]')


def strip_watermarks(text):
    """Remove the book's watermarks, including footer pieces cut by the column split."""
    text = WATERMARKS.sub(' ', text)
    out = []
    for line in text.split('\n'):
        l = line.rstrip()
        # trailing piece of the footer, e.g. '... 4 4 reparation App' or 'n App'
        for k in range(len(FOOTER), 4, -1):
            suf = FOOTER[-k:]
            if l.endswith(suf) and (len(l) == k or not suf[0].isalnum() or not l[-k - 1].isalnum() or k >= 9):
                l = l[:-k].rstrip()
                break
        # leading piece of the footer, e.g. 'Download Pinnacle Ex'
        for k in range(len(FOOTER), 9, -1):
            pre = FOOTER[:k]
            if l.lstrip().startswith(pre):
                l = l.lstrip()[k:].lstrip()
                break
        out.append(l)
    return '\n'.join(out)


def run_parse(subject, cache_path, out_path):
    pages = json.load(open(cache_path))
    for p in pages:
        p['text'] = strip_watermarks(p['text'])
    titles = page_titles(subject, pages)
    for p, t in zip(pages, titles):
        p['header'] = t[0] if t else ''
        p['_topic'] = t[1] if t else None
    topic_of = {p['header']: p['_topic'] for p in pages}
    qs, skipped, chapters = parse_book(subject, pages, lambda h: topic_of.get(h))
    for q in qs:
        if q['topic'].startswith('*'):
            q['topic'] = classify(q['topic'], q['question'] + ' ' + ' '.join(q['options']) + ' ' + q['solution'][:200])
    json.dump({'questions': qs, 'skipped': skipped}, open(out_path, 'w'), ensure_ascii=False, indent=0)
    print(f'{subject}: {len(qs)} questions; skipped: {json.dumps(skipped)}')


if __name__ == '__main__':
    if sys.argv[1] == 'text':
        extract_text(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'parse':
        run_parse(sys.argv[2], sys.argv[3], sys.argv[4])
