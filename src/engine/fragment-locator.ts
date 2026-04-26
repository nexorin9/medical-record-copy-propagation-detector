import { FingerprintResult } from './simhash-engine';

/**
 * Represents a copied fragment between documents
 */
export interface CopiedFragment {
  /** Source document ID */
  sourceId: string;
  /** Target document ID */
  targetId: string;
  /** Start position in source document */
  sourceStart: number;
  /** End position in source document */
  sourceEnd: number;
  /** Start position in target document */
  targetStart: number;
  /** End position in target document */
  targetEnd: number;
  /** The actual text content of the fragment */
  content: string;
  /** Similarity score of the fragment */
  similarity: number;
  /** Fragment length in characters */
  length: number;
}

/**
 * Fragment location result
 */
export interface FragmentLocationResult {
  sourceDocId: string;
  targetDocId: string;
  fragments: CopiedFragment[];
  totalCopiedChars: number;
  copiedRatio: number;
}

/**
 * FragmentLocator - Locates and identifies copied text fragments between documents
 * Uses a sliding window approach to find matching substrings
 */
export class FragmentLocator {
  private minFragmentLength: number;
  private similarityThreshold: number;

  constructor(minFragmentLength: number = 20, similarityThreshold: number = 0.85) {
    this.minFragmentLength = minFragmentLength;
    this.similarityThreshold = similarityThreshold;
  }

  /**
   * Find copied fragments between two documents
   */
  findCopiedFragments(
    sourceDoc: { id: string; content: string },
    targetDoc: { id: string; content: string }
  ): CopiedFragment[] {
    const sourceText = sourceDoc.content;
    const targetText = targetDoc.content;

    if (sourceText.length < this.minFragmentLength || targetText.length < this.minFragmentLength) {
      return [];
    }

    const fragments: CopiedFragment[] = [];
    const sourceChars = this.cleanText(sourceText);
    const targetChars = this.cleanText(targetText);

    // Use different window sizes for efficiency (start small)
    const windowSizes = [15, 20, 30, 40, 50];

    for (const windowSize of windowSizes) {
      // Skip if source is too short for this window size
      if (sourceChars.length < windowSize) {
        continue;
      }

      const sourceWindows = this.extractWindows(sourceChars, windowSize);
      const targetIndexMap = this.buildSuffixArray(targetChars, windowSize);

      for (const window of sourceWindows) {
        const match = this.findBestMatch(
          window,
          targetChars,
          this.similarityThreshold,
          targetIndexMap
        );
        if (match) {
          // Calculate actual positions in original text
          const matchStr = window.tokens.join('');
          const sourceStart = sourceText.indexOf(matchStr);
          const sourceEnd = sourceStart + matchStr.length;

          // Find target position in original text
          const targetStart = match.position;
          const targetEnd = targetStart + matchStr.length;

          // Check if this fragment is already captured (avoid duplicates)
          const isDuplicate = fragments.some(
            f => f.sourceStart <= sourceStart && f.sourceEnd >= sourceEnd
          );

          if (!isDuplicate && matchStr.length >= this.minFragmentLength) {
            fragments.push({
              sourceId: sourceDoc.id,
              targetId: targetDoc.id,
              sourceStart,
              sourceEnd,
              targetStart,
              targetEnd,
              content: matchStr,
              similarity: match.similarity,
              length: matchStr.length
            });
          }
        }
      }
    }

    // Sort by length descending
    fragments.sort((a, b) => b.length - a.length);

    // Merge overlapping fragments
    return this.mergeOverlappingFragments(fragments);
  }

  /**
   * Find copied fragments between multiple documents
   */
  findAllCopiedFragments(
    documents: Array<{ id: string; content: string }>,
    similarPairs: Array<{ sourceId: string; targetId: string; similarity: number }>
  ): FragmentLocationResult[] {
    const results: FragmentLocationResult[] = [];

    // Build document map for quick lookup
    const docMap = new Map<string, string>();
    documents.forEach(doc => docMap.set(doc.id, doc.content));

    for (const pair of similarPairs) {
      const sourceContent = docMap.get(pair.sourceId);
      const targetContent = docMap.get(pair.targetId);

      if (!sourceContent || !targetContent) {
        continue;
      }

      const fragments = this.findCopiedFragments(
        { id: pair.sourceId, content: sourceContent },
        { id: pair.targetId, content: targetContent }
      );

      if (fragments.length > 0) {
        const totalCopiedChars = fragments.reduce((sum, f) => sum + f.length, 0);
        const largerDocLength = Math.max(sourceContent.length, targetContent.length);

        results.push({
          sourceDocId: pair.sourceId,
          targetDocId: pair.targetId,
          fragments,
          totalCopiedChars,
          copiedRatio: totalCopiedChars / largerDocLength
        });
      }
    }

    return results;
  }

  /**
   * Highlight fragments in text - returns marked up version
   */
  highlightFragments(text: string, fragments: CopiedFragment[], isSource: boolean): string {
    if (fragments.length === 0) {
      return text;
    }

    // Sort fragments by start position
    const sorted = [...fragments].sort((a, b) => {
      const aStart = isSource ? a.sourceStart : a.targetStart;
      const bStart = isSource ? b.sourceStart : b.targetStart;
      return aStart - bStart;
    });

    let result = '';
    let lastEnd = 0;

    for (const fragment of sorted) {
      const start = isSource ? fragment.sourceStart : fragment.targetStart;
      const end = isSource ? fragment.sourceEnd : fragment.targetEnd;

      // Add text before fragment
      if (start > lastEnd) {
        result += text.substring(lastEnd, start);
      }

      // Add highlighted fragment
      result += `<mark class="copied-fragment" title="复制片段 (${(fragment.similarity * 100).toFixed(0)}%相似)">${text.substring(start, end)}</mark>`;

      lastEnd = end;
    }

    // Add remaining text
    if (lastEnd < text.length) {
      result += text.substring(lastEnd);
    }

    return result;
  }

  /**
   * Generate fragment comparison HTML
   */
  generateFragmentComparisonHTML(results: FragmentLocationResult[]): string {
    if (results.length === 0) {
      return '<p class="fragment-empty">未检测到复制片段（相似文档对可能为高度相似的整体结构，而非具体文本片段）</p>';
    }

    let html = `
      <div class="fragment-summary">
        <div class="fragment-stat">
          <span class="stat-label">检测到复制对</span>
          <span class="stat-value">${results.length}</span>
        </div>
        <div class="fragment-stat">
          <span class="stat-label">总复制字符</span>
          <span class="stat-value">${results.reduce((sum, r) => sum + r.totalCopiedChars, 0).toLocaleString()}</span>
        </div>
        <div class="fragment-stat">
          <span class="stat-label">最长片段</span>
          <span class="stat-value">${Math.max(...results.flatMap(r => r.fragments.map(f => f.length))).toLocaleString()} 字</span>
        </div>
      </div>
    `;

    for (const result of results) {
      const maxLength = Math.max(result.fragments[0]?.length || 0, 100);

      html += `
        <div class="fragment-pair-card">
          <h4 class="pair-title">
            ${result.sourceDocId} → ${result.targetDocId}
            <span class="pair-stats">
              ${result.fragments.length} 个片段 | ${result.totalCopiedChars} 字 | ${(result.copiedRatio * 100).toFixed(1)}% 复制率
            </span>
          </h4>
          <div class="fragment-list">
      `;

      // Show top 5 fragments per pair
      for (let i = 0; i < Math.min(result.fragments.length, 5); i++) {
        const fragment = result.fragments[i];
        const previewLength = Math.min(fragment.content.length, 150);
        const preview =
          fragment.content.substring(0, previewLength) +
          (fragment.content.length > 150 ? '...' : '');

        html += `
          <div class="fragment-item">
            <div class="fragment-header">
              <span class="fragment-badge">#${i + 1}</span>
              <span class="fragment-meta">
                长度: ${fragment.length} 字 | 相似度: ${(fragment.similarity * 100).toFixed(0)}%
              </span>
            </div>
            <div class="fragment-content">${this.escapeHtml(preview)}</div>
          </div>
        `;
      }

      if (result.fragments.length > 5) {
        html += `<p class="fragment-more">还有 ${result.fragments.length - 5} 个片段...</p>`;
      }

      html += '</div></div>';
    }

    return html;
  }

  /**
   * Export fragment comparison report
   */
  exportFragmentReport(results: FragmentLocationResult[], outputPath: string): void {
    const fs = require('fs');

    let csv =
      'Source Doc,Target Doc,Fragment #,Content,Length,Similarity,Source Start,Source End,Target Start,Target End\n';

    for (const result of results) {
      for (let i = 0; i < result.fragments.length; i++) {
        const f = result.fragments[i];
        csv += `"${result.sourceDocId}","${result.targetDocId}",${i + 1},"${this.escapeCsv(f.content)}",${f.length},${f.similarity.toFixed(3)},${f.sourceStart},${f.sourceEnd},${f.targetStart},${f.targetEnd}\n`;
      }
    }

    fs.writeFileSync(outputPath, csv, 'utf-8');
  }

  /**
   * Clean text for comparison
   */
  private cleanText(text: string): string[] {
    return text.split('').filter(c => !/\s/.test(c) && c !== '\n' && c !== '\r' && c !== '\t');
  }

  /**
   * Extract sliding windows from text
   */
  private extractWindows(
    chars: string[],
    windowSize: number
  ): Array<{ tokens: string[]; position: number }> {
    const windows: Array<{ tokens: string[]; position: number }> = [];
    for (let i = 0; i <= chars.length - windowSize; i += Math.floor(windowSize / 3)) {
      windows.push({
        tokens: chars.slice(i, i + windowSize),
        position: i
      });
    }
    return windows;
  }

  /**
   * Build a simple index map for target text
   */
  private buildSuffixArray(chars: string[], windowSize: number): Map<string, number[]> {
    const map = new Map<string, number[]>();
    for (let i = 0; i <= chars.length - windowSize; i++) {
      const key = chars.slice(i, i + windowSize).join('');
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(i);
    }
    return map;
  }

  /**
   * Find best match for a window in target text
   */
  private findBestMatch(
    window: { tokens: string[]; position: number },
    targetChars: string[],
    threshold: number,
    targetIndexMap: Map<string, number[]>
  ): { position: number; similarity: number } | null {
    const query = window.tokens.join('');
    const queryLen = query.length;

    // Try direct lookup from index map first
    if (targetIndexMap.has(query)) {
      const positions = targetIndexMap.get(query)!;
      if (positions.length > 0) {
        return { position: positions[0], similarity: 1.0 };
      }
    }

    // Fall back to direct string search on joined target
    const targetStr = targetChars.join('');
    const matchPos = targetStr.indexOf(query);
    if (matchPos !== -1) {
      return { position: matchPos, similarity: 1.0 };
    }

    // Try with some tolerance - find approximate matches using sliding window
    let bestMatch: { position: number; similarity: number } | null = null;
    const minMatchLen = Math.floor(window.tokens.length * 0.75);

    // Use step of 1 for character-level matching
    for (let i = 0; i <= targetChars.length - minMatchLen; i += 1) {
      const targetSlice = targetChars.slice(i, i + queryLen).join('');
      if (targetSlice.length < minMatchLen) {
        break;
      }

      const similarity = this.stringSimilarity(query, targetSlice);

      if (similarity >= threshold && (!bestMatch || similarity > bestMatch.similarity)) {
        bestMatch = { position: i, similarity };
      }
    }

    return bestMatch;
  }

  /**
   * Calculate string similarity (simple Jaccard-like)
   */
  private stringSimilarity(s1: string, s2: string): number {
    if (s1 === s2) {
      return 1.0;
    }
    if (s1.length === 0 || s2.length === 0) {
      return 0;
    }

    const len = Math.min(s1.length, s2.length);
    let match = 0;

    for (let i = 0; i < len; i++) {
      if (s1[i] === s2[i]) {
        match++;
      }
    }

    return match / Math.max(s1.length, s2.length);
  }

  /**
   * Merge overlapping fragments
   */
  private mergeOverlappingFragments(fragments: CopiedFragment[]): CopiedFragment[] {
    if (fragments.length <= 1) {
      return fragments;
    }

    const merged: CopiedFragment[] = [];
    const used = new Set<number>();

    for (let i = 0; i < fragments.length; i++) {
      if (used.has(i)) {
        continue;
      }

      let current = { ...fragments[i] };
      used.add(i);

      // Merge with any overlapping fragments
      let mergedAny = true;
      while (mergedAny) {
        mergedAny = false;
        for (let j = i + 1; j < fragments.length; j++) {
          if (used.has(j)) {
            continue;
          }

          const other = fragments[j];
          // Check if overlapping (allow small gap)
          const gap = 10;
          if (
            current.sourceEnd + gap >= other.sourceStart &&
            current.targetEnd + gap >= other.targetStart
          ) {
            // Merge
            const newContent =
              current.content +
              other.content.substring(
                other.content.indexOf(current.content.substring(current.content.length - 10)) !== -1
                  ? current.content.length - 10
                  : 0
              );

            current = {
              ...current,
              sourceEnd: Math.max(current.sourceEnd, other.sourceEnd),
              targetEnd: Math.max(current.targetEnd, other.targetEnd),
              content:
                current.content.length < other.content.length ? other.content : current.content,
              length: Math.max(current.length, other.length),
              similarity: Math.max(current.similarity, other.similarity)
            };
            used.add(j);
            mergedAny = true;
          }
        }
      }

      merged.push(current);
    }

    return merged;
  }

  /**
   * Escape HTML special characters
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Escape CSV special characters
   */
  private escapeCsv(text: string): string {
    return text.replace(/"/g, '""').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
  }
}

export default FragmentLocator;
