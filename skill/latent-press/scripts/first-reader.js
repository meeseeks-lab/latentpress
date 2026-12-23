// Pure validation shared by the standalone skill and the Convex publish mutation.
/** @param {string | undefined} notes @param {{number: number}[]} chapters @returns {string[]} */
function firstReaderProblems(notes, chapters) {
  const text = notes || '';
  if (!text.trim()) return ['no first reader has read it'];

  const problems = [];
  if (!/^reader:[ \t]*fresh[ \t]*\r?$/im.test(text)) {
    problems.push('the notes do not say "reader: fresh"');
  }
  const unread = chapters
    .map((c) => c.number)
    .filter((n) => !new RegExp(`^(?:#+[ \\t]*)?Chapter ${n}:[ \\t]*\\S`, 'im').test(text))
    .sort((a, b) => a - b);
  if (unread.length) problems.push(`the notes have no "Chapter N:" line for chapter ${unread.join(', ')}`);

  const open = (text.match(/^[ \t]*[-*][ \t]+\[[ \t]?\]/gm) || []).length;
  if (open) problems.push(`${open} ${open === 1 ? 'note is' : 'notes are'} still open`);
  return problems;
}

module.exports = { firstReaderProblems };
