/** Pick first appearances, without reordering or duplicating any article.
 * @param {ReadonlyArray<{category: string}>} stories
 */
export function editionLeadIndexes(stories) {
  const seen = new Set();
  const indexes = new Set();
  for (const [index, story] of stories.entries()) {
    if (indexes.size === 5) break;
    const category = story.category.trim();
    if (index !== 0 && (!category || seen.has(category))) continue;
    seen.add(category);
    indexes.add(index);
  }
  return indexes;
}

/** @param {string} title @param {string | undefined | null} summary */
export function editionLeadSentence(title, summary) {
  if (!summary) return undefined;
  const [sentence] = summary.trim().split(/(?<=[.!?。！？])\s+|\r?\n+/u, 1);
  const key = (/** @type {string} */ value) => value.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const titleKey = key(title);
  const sentenceKey = key(sentence);
  if (!sentenceKey || sentence.length > 130 || titleKey.includes(sentenceKey)
    || /^(복수의|여러) 기사에서.+확인된다[.!]?$/u.test(sentence)) return undefined;
  // A preview does not need the headline's figures again just because the
  // original summary made them into a full sentence. Detail stays intact.
  const figures = (/** @type {string} */ value) =>
    value.replace(/(?<=\d),(?=\d)/gu, "").match(/[+−-]?\d+(?:\.\d+)?\s*(?:%p?|원|명|건|월|일|년|만|억)?/gu)?.map(number => number.trim()).join("/") ?? "";
  const nouns = (/** @type {string} */ value) => new Set((value.match(/[가-힣]{2,}|[A-Za-z]{2,}/gu) ?? [])
    .map(word => word.replace(/(?:에서는|으로|에서|까지|[은는이가을를])$/u, ""))
    .filter(word => word.length >= 2));
  const signature = figures(title);
  if (signature && signature === figures(sentence)
    && ["최대", "최소", "약", "이상", "이하", "미만", "확정", "검토", "아닌", "않"].every(word => title.includes(word) === sentence.includes(word))) {
    const titleNouns = nouns(title);
    const sentenceNouns = nouns(sentence);
    const shared = [...titleNouns].filter(word => sentenceNouns.has(word)).length;
    if (shared >= 2 && shared >= Math.min(titleNouns.size, sentenceNouns.size) * .65) return undefined;
  }
  return sentence;
}
