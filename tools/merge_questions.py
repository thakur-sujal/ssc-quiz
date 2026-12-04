"""Merge extracted questions (from tools/extract_pinnacle.py) into the app's bank.

Usage:
    python3 -I tools/merge_questions.py plan  <subject> <extracted.json> <plan.json>
    python3 -I tools/merge_questions.py apply <plan.json> [<plan.json> ...]

plan  : works out which extracted questions are new and which existing questions
        have a different correct answer from the book, and saves that as a plan.
        Nothing in js/data is changed.
apply : writes the plans into js/data/questions-*.js and updates the manifest counts.
"""
import difflib
import json
import re
import sys
import time
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'js' / 'data'
FILES = {'English': 'questions-english.js', 'Maths': 'questions-maths.js',
         'Reasoning': 'questions-reasoning.js', 'GK/GS': 'questions-gk-gs.js'}
ID_PREFIX = {'English': 'q_engl_p8_', 'Maths': 'q_math_p8_', 'Reasoning': 'q_reas_p8_', 'GK/GS': 'q_gkgs_p8_'}
LETTERS = 'ABCD'

STOP = set('the a an is are was were be been being of to in on at by for with from as that which who whom whose this these those they it its and or but not no so than then if when while because since into onto over under between about after before during through their his her our your my has have had will would should could can may might must shall do does did very more most such also both either neither each every some any all one two where there here what how why compared kept like used use using'.split())


def load_bank(subject):
    s = (DATA / FILES[subject]).read_text()
    head, body = s[:s.index('= [') + 2], s[s.index('= [') + 2:s.rindex(']') + 1]
    return head, json.loads(body), s[s.rindex(']') + 1:]


def save_bank(subject, head, qs, tail):
    (DATA / FILES[subject]).write_text(head + json.dumps(qs, ensure_ascii=False) + tail)


def tidy(t):
    """Display text: fold ligatures like 'ﬁ' -> 'fi' and stray spacing."""
    t = unicodedata.normalize('NFKC', t or '')
    return re.sub(r'[ \t]+', ' ', t).strip()


def norm(t):
    t = unicodedata.normalize('NFKC', t or '').lower()
    t = re.sub(r'[^\w\s]', ' ', t)
    return re.sub(r'\s+', ' ', t).strip()


EXAM_TAG = re.compile(r'\b(ssc|cgl|chsl|mts|cpo|ntpc|rrb|group|matriculation|graduate|higher secondary|matric|level|shift|morning|evening|afternoon|tier|stenographer|selection post|phase)\b')


def words(q):
    """Word set of question + options, without digits or exam tags."""
    t = norm(q['question'] + ' ' + ' '.join(q['options']))
    t = EXAM_TAG.sub(' ', re.sub(r'\d+', ' ', t))
    return set(t.split())


DATE_OR_SHIFT = re.compile(r'\d{1,2}/\d{1,2}/\d{2,4}|shift\s*-?\s*\d|\(\s*\d\s*\)')


def numbers(q):
    """Numbers in the question and options, ignoring exam dates, shifts and (1)-(4) markers."""
    t = unicodedata.normalize('NFKC', q['question'] + ' ' + ' '.join(q['options'])).lower()
    return re.sub(r'\D', '', DATE_OR_SHIFT.sub(' ', t))


def num_tokens(q):
    """Numbers as index tokens, so short numeric questions (series etc.) find candidates."""
    t = unicodedata.normalize('NFKC', q['question'] + ' ' + ' '.join(q['options']))
    return {'#' + n for n in re.findall(r'\d+', DATE_OR_SHIFT.sub(' ', t)) if len(n) >= 2}


def opt_set(q):
    return tuple(sorted(norm(o) for o in q['options']))


def compact(q):
    """Question + options as one string without spaces, punctuation, exam tags or dates.
    Survives broken words ('f rom'), split numbers ('80 00 0') and dropped articles
    well enough for a character-level comparison."""
    t = unicodedata.normalize('NFKC', q['question'] + ' ' + ' '.join(q['options'])).lower()
    t = DATE_OR_SHIFT.sub(' ', t)
    t = EXAM_TAG.sub(' ', t)
    t = re.sub(r'\b(a|an|the)\b', ' ', t)
    return re.sub(r'[^0-9a-z]', '', t)


class BankIndex:
    """Finds an existing question that is the same as a new one, despite small
    wording differences from the earlier import (an exam tag left in the text,
    broken words, split numbers, a dropped article, error-spotting markup).

    Candidates come from an index of rarer words; the closest one is chosen by
    character-level similarity of the compacted text.
    """
    def __init__(self, bank):
        self.items = [(b, words(b) | num_tokens(b), opt_set(b), compact(b)) for b in bank]
        self.exact = {}
        for it in self.items:
            self.exact.setdefault(it[3], it)
        df = {}
        for _, w, _, _ in self.items:
            for x in w:
                df[x] = df.get(x, 0) + 1
        self.df = df
        self.inv = {}
        for i, (_, w, _, _) in enumerate(self.items):
            for x in w:
                if df[x] <= 80:
                    self.inv.setdefault(x, []).append(i)

    def best(self, q):
        c = compact(q)
        if c in self.exact:
            return self.exact[c], 1.0
        w = words(q) | num_tokens(q)
        rare = sorted((x for x in w if x in self.inv), key=lambda x: self.df[x])[:10]
        cands = {}
        for x in rare:
            for i in self.inv[x]:
                cands[i] = cands.get(i, 0) + 1
        # check the candidates sharing the most rare words
        top = sorted(cands, key=lambda i: -cands[i])[:25]
        best, best_r = None, 0.0
        for i in top:
            sm = difflib.SequenceMatcher(None, c, self.items[i][3], autojunk=False)
            if sm.real_quick_ratio() <= best_r or sm.quick_ratio() <= best_r:
                continue
            r = sm.ratio()
            if r > best_r:
                best, best_r = self.items[i], r
        return best, best_r


SAME_QUESTION = 0.90   # at or above: treat as already in the bank
SAME_FOR_FIX = 0.97    # at or above, with identical options and numbers: safe to correct the answer


def solution_incomplete(subject, sol):
    t = (sol or '').rstrip()
    if not re.search(r'[A-Za-z]$', t):
        return False
    if subject == 'English':
        return True
    return re.search(r"([A-Za-z’']+)$", t).group(1).lower() in STOP


def plan(subject, extracted_path, plan_path):
    _, bank, _ = load_bank(subject)
    index = BankIndex(bank)

    extracted = json.load(open(extracted_path))['questions']
    to_add, fixes = [], []
    added_by_opts = {}  # option set -> word sets of questions already planned
    n = 0
    for q in extracted:
        q = dict(q)
        q['question'] = tidy(q['question'])
        q['options'] = [tidy(o) for o in q['options']]
        q['solution'] = tidy(q['solution'])
        q['year'] = tidy(q['year'])

        found, j = index.best(q)
        if found and j >= SAME_QUESTION and numbers(found[0]) != numbers(q) and j < 0.97:
            found = None  # same wording but different numbers: a different question
        if found and j >= SAME_QUESTION:
            match, _, match_opts, _ = found
            same_numbers = numbers(match) == numbers(q)
            if j >= SAME_FOR_FIX and match_opts == opt_set(q) and same_numbers:
                # Same question already in the bank: check its answer against the book
                new_text = norm(q['options'][LETTERS.index(q['correct'])])
                old_norm = [norm(o) for o in match['options']]
                book_letter = LETTERS[old_norm.index(new_text)]
                if book_letter != match['correct']:
                    fixes.append({'id': match['id'], 'question': match['question'][:120],
                                  'options': match['options'],
                                  'old_correct': match['correct'], 'new_correct': book_letter,
                                  'solution': q['solution'], 'source_page': q['_page'],
                                  'similarity': round(j, 3)})
            continue
        # duplicates inside the book itself (repeated questions)
        w = words(q)
        same_opts = added_by_opts.setdefault((opt_set(q), numbers(q)), [])
        if any(len(w & aw) / max(1, len(w | aw)) >= SAME_QUESTION for aw in same_opts):
            continue
        same_opts.append(w)
        n += 1
        item = {
            'id': f"{ID_PREFIX[subject]}{n}",
            'subject': subject,
            'topic': q['topic'],
            'question': q['question'],
            'options': q['options'],
            'correct': q['correct'],
            'difficulty': 'Medium',
            'year': q['year'],
            'solution': q['solution'],
            'status': 'Approved',
            'createdAt': int(time.time() * 1000),
        }
        if solution_incomplete(subject, item['solution']):
            item['solutionIncomplete'] = True
        item['_page'] = q['_page']
        to_add.append(item)

    json.dump({'subject': subject, 'add': to_add, 'fix': fixes}, open(plan_path, 'w'),
              ensure_ascii=False, indent=1)
    print(f'{subject}: {len(extracted)} extracted -> {len(to_add)} new, '
          f'{len(extracted) - len(to_add)} already in bank, {len(fixes)} existing answers to correct')


def apply(plan_paths):
    manifest_path = DATA / 'questions-manifest.js'
    ms = manifest_path.read_text()
    manifest = json.loads(ms[ms.index('= {') + 2:ms.rindex('}') + 1])
    for pp in plan_paths:
        pl = json.load(open(pp))
        subject = pl['subject']
        head, bank, tail = load_bank(subject)
        by_id = {b['id']: b for b in bank}
        ids = set(by_id)
        for f in pl['fix']:
            b = by_id[f['id']]
            b['correct'] = f['new_correct']
            b['solution'] = f['solution']
            b.pop('solutionIncomplete', None)
            if solution_incomplete(subject, b['solution']):
                b['solutionIncomplete'] = True
        added = 0
        for q in pl['add']:
            q = {k: v for k, v in q.items() if not k.startswith('_')}
            if q['id'] in ids:
                raise SystemExit(f"id clash: {q['id']} already exists")
            bank.append(q)
            added += 1
        save_bank(subject, head, bank, tail)
        for part in manifest['parts']:
            if part['subject'] == subject:
                part['count'] = len(bank)
        print(f'{subject}: added {added}, corrected {len(pl["fix"])}, total now {len(bank)}')
    manifest_path.write_text(ms[:ms.index('= {') + 2] + json.dumps(manifest, indent=2) + ms[ms.rindex('}') + 1:])


if __name__ == '__main__':
    if sys.argv[1] == 'plan':
        plan(sys.argv[2], sys.argv[3], sys.argv[4])
    elif sys.argv[1] == 'apply':
        apply(sys.argv[2:])
