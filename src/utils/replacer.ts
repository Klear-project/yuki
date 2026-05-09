/**
 * Robust string replacement logic adapted from OpenCode.
 * Uses a chain of strategies to find the target block even if whitespace
 * or indentation doesn't match perfectly.
 */

export type Replacer = (content: string, find: string) => Generator<string, void, unknown>;

/**
 * Levenshtein distance algorithm implementation
 */
function levenshtein(a: string, b: string): number {
  if (a === "" || b === "") return Math.max(a.length, b.length);
  const matrix = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

const SimpleReplacer: Replacer = function* (_content, find) {
  yield find;
};

const LineTrimmedReplacer: Replacer = function* (content, find) {
  const originalLines = content.split("\n");
  const searchLines = find.split("\n");

  if (searchLines[searchLines.length - 1] === "") searchLines.pop();

  for (let i = 0; i <= originalLines.length - searchLines.length; i++) {
    let matches = true;
    for (let j = 0; j < searchLines.length; j++) {
      if (originalLines[i + j].trim() !== searchLines[j].trim()) {
        matches = false;
        break;
      }
    }
    if (matches) {
      const matchLines = originalLines.slice(i, i + searchLines.length);
      yield matchLines.join("\n");
    }
  }
};

const BlockAnchorReplacer: Replacer = function* (content, find) {
  const originalLines = content.split("\n");
  const searchLines = find.split("\n");

  if (searchLines.length < 3) return;
  if (searchLines[searchLines.length - 1] === "") searchLines.pop();

  const firstLineSearch = searchLines[0].trim();
  const lastLineSearch = searchLines[searchLines.length - 1].trim();
  const searchBlockSize = searchLines.length;

  for (let i = 0; i < originalLines.length; i++) {
    if (originalLines[i].trim() !== firstLineSearch) continue;

    for (let j = i + 2; j < originalLines.length; j++) {
      if (originalLines[j].trim() === lastLineSearch) {
        const actualBlockSize = j - i + 1;
        let similarity = 0;
        let linesToCheck = Math.min(searchBlockSize - 2, actualBlockSize - 2);

        if (linesToCheck > 0) {
          for (let k = 1; k < searchBlockSize - 1 && k < actualBlockSize - 1; k++) {
            const originalLine = originalLines[i + k].trim();
            const searchLine = searchLines[k].trim();
            const maxLen = Math.max(originalLine.length, searchLine.length);
            if (maxLen === 0) continue;
            const distance = levenshtein(originalLine, searchLine);
            similarity += 1 - distance / maxLen;
          }
          similarity /= linesToCheck;
        } else {
          similarity = 1.0;
        }

        if (similarity >= 0.3) {
          yield originalLines.slice(i, j + 1).join("\n");
          break;
        }
      }
    }
  }
};

const WhitespaceNormalizedReplacer: Replacer = function* (content, find) {
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
  const normalizedFind = normalize(find);
  const lines = content.split("\n");

  // Single line
  for (const line of lines) {
    if (normalize(line) === normalizedFind) yield line;
  }

  // Multi-line
  const findLinesCount = find.split("\n").length;
  if (findLinesCount > 1) {
    for (let i = 0; i <= lines.length - findLinesCount; i++) {
      const block = lines.slice(i, i + findLinesCount).join("\n");
      if (normalize(block) === normalizedFind) yield block;
    }
  }
};

const IndentationFlexibleReplacer: Replacer = function* (content, find) {
  const removeIndent = (text: string) => {
    const lines = text.split("\n");
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    if (nonEmpty.length === 0) return text;
    const minIndent = Math.min(...nonEmpty.map((l) => l.match(/^(\s*)/)![1].length));
    return lines.map((l) => (l.trim().length === 0 ? l : l.slice(minIndent))).join("\n");
  };

  const normalizedFind = removeIndent(find);
  const lines = content.split("\n");
  const findLinesCount = find.split("\n").length;

  for (let i = 0; i <= lines.length - findLinesCount; i++) {
    const block = lines.slice(i, i + findLinesCount).join("\n");
    if (removeIndent(block) === normalizedFind) yield block;
  }
};

const MultiOccurrenceReplacer: Replacer = function* (content, find) {
  let startIndex = 0;
  while (true) {
    const index = content.indexOf(find, startIndex);
    if (index === -1) break;
    yield find;
    startIndex = index + find.length;
  }
};

export function replace(content: string, oldString: string, newString: string, replaceAll = false): string {
  if (oldString === newString) {
    throw new Error("No changes to apply: oldString and newString are identical.");
  }

  let notFound = true;
  const strategies = [
    SimpleReplacer,
    LineTrimmedReplacer,
    BlockAnchorReplacer,
    WhitespaceNormalizedReplacer,
    IndentationFlexibleReplacer,
    MultiOccurrenceReplacer,
  ];

  for (const replacer of strategies) {
    for (const search of replacer(content, oldString)) {
      const index = content.indexOf(search);
      if (index === -1) continue;
      notFound = false;

      if (replaceAll) {
        // Warning: This could be dangerous with fuzzy matches, but keeping for parity
        return content.split(search).join(newString);
      }

      const lastIndex = content.lastIndexOf(search);
      if (index !== lastIndex) {
        // If there are multiple matches with this strategy, we need more context
        continue;
      }

      return content.substring(0, index) + newString + content.substring(index + search.length);
    }
  }

  if (notFound) {
    throw new Error(
      "Could not find oldString in the file. Ensure it matches the content, including whitespace and indentation."
    );
  }
  
  throw new Error("Found multiple matches for oldString. Provide more surrounding context to make the match unique.");
}
