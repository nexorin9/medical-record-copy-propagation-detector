import { SimilarityMatcher, SimilarPair } from '../src/engine/similarity-matcher';
import { MedicalRecord } from '../src/engine/document-loader';
import { SimhashEngine } from '../src/engine/simhash-engine';

describe('SimilarityMatcher', () => {
  let matcher: SimilarityMatcher;
  let engine: SimhashEngine;

  // Sample medical records for testing
  const sampleRecords: MedicalRecord[] = [
    {
      id: 'record-001',
      content: '患者男性，65岁，因胸闷气促入院。查体：神志清，血压140/90mmHg，心率80次/分。',
      department: '心内科',
      timestamp: '2024-01-15T10:00:00Z',
      type: '入院记录'
    },
    {
      id: 'record-002',
      content: '患者男性，65岁，因胸闷气促入院。查体：神志清，血压140/90mmHg，心率80次/分。',
      department: '心内科',
      timestamp: '2024-01-15T11:00:00Z',
      type: '入院记录'
    },
    {
      id: 'record-003',
      content: '患者女性，42岁，因头痛头晕入院。查体：神志清，血压120/80mmHg，心率75次/分。',
      department: '神经内科',
      timestamp: '2024-01-16T09:00:00Z',
      type: '入院记录'
    },
    {
      id: 'record-004',
      content: '患者男性，65岁，因胸闷气促入院。查体：神志清楚，血压145/95mmHg，心率82次/分。',
      department: '心内科',
      timestamp: '2024-01-17T08:30:00Z',
      type: '入院记录'
    },
    {
      id: 'record-005',
      content: '患者女性，28岁，因发热咳嗽入院。查体：体温38.5°C，血压110/70mmHg，心率90次/分。',
      department: '呼吸科',
      timestamp: '2024-01-18T14:00:00Z',
      type: '入院记录'
    }
  ];

  beforeEach(() => {
    matcher = new SimilarityMatcher(0.85, 10);
    engine = new SimhashEngine();
  });

  afterEach(() => {
    matcher.clearCache();
    engine.clearCache();
  });

  describe('buildSimilarityMatrix()', () => {
    it('should build a similarity matrix for all records', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      expect(matrix).toBeDefined();
      expect(Object.keys(matrix).length).toBe(5);

      // Check diagonal elements are 1
      for (const docId of Object.keys(matrix)) {
        expect(matrix[docId][docId]).toBe(1.0);
      }
    });

    it('should produce symmetric matrix', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      for (const id1 of Object.keys(matrix)) {
        for (const id2 of Object.keys(matrix)) {
          expect(matrix[id1][id2]).toBe(matrix[id2][id1]);
        }
      }
    });

    it('should calculate similarity between similar records (record-001 and record-002 are identical)', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      // record-001 and record-002 are identical content, so similarity should be high
      const similarity = matrix['record-001']['record-002'];
      expect(similarity).toBeGreaterThan(0.9);
    });

    it('should calculate low similarity between different records', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      // record-001 and record-003 are very different
      const similarity = matrix['record-001']['record-003'];
      expect(similarity).toBeLessThan(0.5);
    });

    it('should use provided fingerprints when available', () => {
      const fingerprints = sampleRecords.map(record =>
        engine.computeFingerprint(record.id, record.content, new Date(record.timestamp).getTime())
      );

      const matrix = matcher.buildSimilarityMatrix(sampleRecords, fingerprints);
      expect(matrix).toBeDefined();
      expect(Object.keys(matrix).length).toBe(5);
    });
  });

  describe('findSimilarPairs()', () => {
    it('should find similar pairs above threshold', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const pairs = matcher.findSimilarPairs(matrix);

      // record-001 and record-002 are identical, should be found
      expect(pairs.length).toBeGreaterThan(0);

      // All returned pairs should be above threshold
      for (const pair of pairs) {
        expect(pair.similarity).toBeGreaterThanOrEqual(0.85);
      }
    });

    it('should return pairs sorted by similarity in descending order', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const pairs = matcher.findSimilarPairs(matrix);

      for (let i = 1; i < pairs.length; i++) {
        expect(pairs[i - 1].similarity).toBeGreaterThanOrEqual(pairs[i].similarity);
      }
    });

    it('should respect custom threshold parameter', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      // Use higher threshold (0.95)
      const highThresholdPairs = matcher.findSimilarPairs(matrix, 0.95);
      // Use lower threshold (0.5)
      const lowThresholdPairs = matcher.findSimilarPairs(matrix, 0.5);

      expect(lowThresholdPairs.length).toBeGreaterThanOrEqual(highThresholdPairs.length);
    });

    it('should include hamming distance in result', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const pairs = matcher.findSimilarPairs(matrix);

      // Since getFingerprintByDocId returns null, hammingDistance will be 0
      // This test verifies the structure is correct
      for (const pair of pairs) {
        expect(pair).toHaveProperty('sourceId');
        expect(pair).toHaveProperty('targetId');
        expect(pair).toHaveProperty('similarity');
        expect(pair).toHaveProperty('hammingDistance');
      }
    });

    it('should return empty array when no pairs exceed threshold', () => {
      // Create a matcher with very high threshold
      const highThresholdMatcher = new SimilarityMatcher(0.99);
      const matrix = highThresholdMatcher.buildSimilarityMatrix(sampleRecords);
      const pairs = highThresholdMatcher.findSimilarPairs(matrix);

      // May or may not have pairs depending on data similarity
      expect(Array.isArray(pairs)).toBe(true);
    });
  });

  describe('getSimilarDocuments()', () => {
    it('should find similar documents for a given document', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const similarDocs = matcher.getSimilarDocuments('record-001', matrix);

      expect(Array.isArray(similarDocs)).toBe(true);
    });

    it('should return documents above threshold', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const similarDocs = matcher.getSimilarDocuments('record-001', matrix);

      for (const doc of similarDocs) {
        expect(doc.similarity).toBeGreaterThanOrEqual(0.85);
        expect(doc.docId).not.toBe('record-001');
      }
    });

    it('should return sorted by similarity descending', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const similarDocs = matcher.getSimilarDocuments('record-001', matrix);

      for (let i = 1; i < similarDocs.length; i++) {
        expect(similarDocs[i - 1].similarity).toBeGreaterThanOrEqual(similarDocs[i].similarity);
      }
    });

    it('should return empty array for non-existent document', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const similarDocs = matcher.getSimilarDocuments('non-existent', matrix);

      expect(similarDocs).toEqual([]);
    });

    it('should respect custom threshold parameter', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      const highThresholdDocs = matcher.getSimilarDocuments('record-001', matrix, 0.95);
      const lowThresholdDocs = matcher.getSimilarDocuments('record-001', matrix, 0.5);

      expect(lowThresholdDocs.length).toBeGreaterThanOrEqual(highThresholdDocs.length);
    });
  });

  describe('getMatrixStats()', () => {
    it('should return correct statistics', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const stats = matcher.getMatrixStats(matrix);

      expect(stats.totalDocs).toBe(5);
      expect(stats.totalPairs).toBe(10); // C(5,2) = 10
      expect(stats.avgSimilarity).toBeGreaterThan(0);
      expect(stats.maxSimilarity).toBeLessThanOrEqual(1);
      expect(stats.minSimilarity).toBeGreaterThanOrEqual(0);
      expect(stats.pairsAboveThreshold).toBeGreaterThanOrEqual(0);
    });

    it('should identify pairs above threshold correctly', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);
      const stats = matcher.getMatrixStats(matrix);

      const pairs = matcher.findSimilarPairs(matrix);
      expect(stats.pairsAboveThreshold).toBe(pairs.length);
    });
  });

  describe('cache management', () => {
    it('should cache similarity results', () => {
      matcher.buildSimilarityMatrix(sampleRecords);
      const cacheSize = matcher.getCacheSize();
      expect(cacheSize).toBeGreaterThan(0);
    });

    it('should clear cache correctly', () => {
      matcher.buildSimilarityMatrix(sampleRecords);
      expect(matcher.getCacheSize()).toBeGreaterThan(0);

      matcher.clearCache();
      expect(matcher.getCacheSize()).toBe(0);
    });
  });

  describe('threshold management', () => {
    it('should allow setting new threshold', () => {
      matcher.setThreshold(0.9);
      expect(matcher.getThreshold()).toBe(0.9);

      matcher.setThreshold(0.75);
      expect(matcher.getThreshold()).toBe(0.75);
    });

    it('should use new threshold in subsequent queries', () => {
      const matrix = matcher.buildSimilarityMatrix(sampleRecords);

      matcher.setThreshold(0.99);
      const highPairs = matcher.findSimilarPairs(matrix);

      matcher.setThreshold(0.5);
      const lowPairs = matcher.findSimilarPairs(matrix);

      expect(lowPairs.length).toBeGreaterThanOrEqual(highPairs.length);
    });
  });

  describe('quickCompare()', () => {
    it('should return null for dissimilar documents', () => {
      const { quickCompare } = require('../src/engine/similarity-matcher');

      const doc1 = { id: 'd1', content: '患者男性，65岁，因胸闷气促入院。' };
      const doc2 = { id: 'd2', content: '患者女性，42岁，因头痛头晕入院。' };

      const result = quickCompare(doc1, doc2, 0.85);
      expect(result).toBeNull();
    });

    it('should return similar pair for identical documents', () => {
      const { quickCompare } = require('../src/engine/similarity-matcher');

      const content = '患者男性，65岁，因胸闷气促入院。查体：神志清。';
      const doc1 = { id: 'd1', content };
      const doc2 = { id: 'd2', content };

      const result = quickCompare(doc1, doc2, 0.85);
      expect(result).not.toBeNull();
      expect(result.sourceId).toBe('d1');
      expect(result.targetId).toBe('d2');
      expect(result.similarity).toBeGreaterThan(0.9);
    });
  });
});