/**
 * SimHash Engine Tests
 * Unit tests for the SimHash fingerprint engine
 */

const { SimhashEngine, computeFingerprints, compareFingerprints } = require('../dist/engine/simhash-engine');

describe('SimhashEngine', () => {
  let engine;

  beforeEach(() => {
    engine = new SimhashEngine(3, 64);
  });

  afterEach(() => {
    engine.clearCache();
  });

  describe('tokenize', () => {
    it('should tokenize Chinese text correctly', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const tokens = engine.tokenize(text);

      expect(tokens).toBeTruthy();
      expect(Array.isArray(tokens)).toBe(true);
      expect(tokens.length).toBeGreaterThan(0);
    });

    it('should return non-empty tokens for Chinese text', () => {
      const text = '这是一个测试文本';
      const tokens = engine.tokenize(text);

      expect(tokens.length).toBeGreaterThan(0);
      tokens.forEach(token => {
        expect(typeof token).toBe('string');
        expect(token.length).toBeGreaterThan(0);
      });
    });

    it('should return consistent tokens for same text', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const tokens1 = engine.tokenize(text);
      const tokens2 = engine.tokenize(text);

      expect(tokens1).toEqual(tokens2);
    });

    it('should handle English text', () => {
      const text = 'This is an English text with numbers 123';
      const tokens = engine.tokenize(text);

      expect(tokens).toBeTruthy();
      expect(Array.isArray(tokens)).toBe(true);
    });
  });

  describe('createNgrams', () => {
    it('should create n-grams from tokens', () => {
      const tokens = ['患者', '男性', '58', '岁'];
      const ngrams = engine.createNgrams(tokens, 2);

      expect(ngrams.length).toBe(tokens.length - 2 + 1);
      expect(ngrams[0]).toBe('患者 男性');
    });

    it('should return empty array when tokens less than n', () => {
      const tokens = ['患者'];
      const ngrams = engine.createNgrams(tokens, 3);

      expect(ngrams.length).toBe(0);
    });
  });

  describe('computeFingerprint', () => {
    it('should compute 64-bit SimHash fingerprint', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年，糖尿病史5年。入院查体：BP 150/95mmHg，神志清，双肺呼吸音粗，未闻及干湿啰音。';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.docId).toBe('doc_001');
      expect(result.fingerprint).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
      expect(result.tokens).toBeTruthy();
      expect(Array.isArray(result.tokens)).toBe(true);
    });

    it('should return correct FingerprintResult structure', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = engine.computeFingerprint('doc_001', text, 1700000000000);

      expect(result).toHaveProperty('docId');
      expect(result).toHaveProperty('fingerprint');
      expect(result).toHaveProperty('tokens');
      expect(result).toHaveProperty('timestamp');
      expect(result.timestamp).toBe(1700000000000);
    });

    it('should produce same fingerprint for identical text and ID', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result1 = engine.computeFingerprint('doc_001', text);
      const result2 = engine.computeFingerprint('doc_001', text);

      expect(result1.fingerprint).toBe(result2.fingerprint);
    });

    it('should produce different fingerprints for different text', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const text2 = '患者女性，65岁，因"腹痛3天"入院。';
      const result1 = engine.computeFingerprint('doc_001', text1);
      const result2 = engine.computeFingerprint('doc_002', text2);

      expect(result1.fingerprint).not.toBe(result2.fingerprint);
    });

    it('should produce similar fingerprints for similar text', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年。';
      const text2 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年。入院查体：BP 150/95mmHg。';
      const result1 = engine.computeFingerprint('doc_001', text1);
      const result2 = engine.computeFingerprint('doc_002', text2);

      const similarity = engine.computeSimilarity(result1.fingerprint, result2.fingerprint);
      expect(similarity).toBeGreaterThan(0.8);
    });
  });

  describe('getHammingDistance', () => {
    it('should return 0 for identical fingerprints', () => {
      const fingerprint = '1111111111111111111111111111111111111111111111111111111111111111';
      const distance = engine.getHammingDistance(fingerprint, fingerprint);

      expect(distance).toBe(0);
    });

    it('should return 64 for completely different fingerprints', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(64);
    });

    it('should return 1 for one bit difference', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111110';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(1);
    });

    it('should throw error for different length fingerprints', () => {
      const fp1 = '11111111';
      const fp2 = '0000000000000000';

      expect(() => engine.getHammingDistance(fp1, fp2)).toThrow('Fingerprints must have the same length');
    });

    it('should calculate correct distance for known pattern', () => {
      // First 32 bits are 1, last 32 bits are 0
      const fp1 = '1111111111111111111111111111111100000000000000000000000000000000';
      // First 32 bits are opposite, last 32 bits are opposite
      const fp2 = '0000000000000000000000000000000011111111111111111111111111111111';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(64); // All 64 bits are different
    });
  });

  describe('computeSimilarity', () => {
    it('should return 1.0 for identical fingerprints', () => {
      const fingerprint = '1111111111111111111111111111111111111111111111111111111111111111';
      const similarity = engine.computeSimilarity(fingerprint, fingerprint);

      expect(similarity).toBe(1.0);
    });

    it('should return low similarity for completely different fingerprints', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeLessThan(0.1);
    });

    it('should return similarity between 0 and 1', () => {
      const fp1 = '1010101010101010101010101010101010101010101010101010101010101010';
      const fp2 = '0101010101010101010101010101010101010101010101010101010101010101';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeGreaterThanOrEqual(0);
      expect(similarity).toBeLessThanOrEqual(1);
    });

    it('should return high similarity for one bit difference', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111110';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeCloseTo(0.984375, 3);
    });
  });

  describe('cache mechanism', () => {
    it('should cache computed fingerprints', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';

      engine.computeFingerprint('doc_001', text);
      expect(engine.getCacheSize()).toBe(1);

      engine.computeFingerprint('doc_001', text);
      expect(engine.getCacheSize()).toBe(1);
    });

    it('should clear cache correctly', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';

      engine.computeFingerprint('doc_001', text);
      engine.computeFingerprint('doc_002', text);
      expect(engine.getCacheSize()).toBe(2);

      engine.clearCache();
      expect(engine.getCacheSize()).toBe(0);
    });

    it('should cache different texts separately', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const text2 = '患者女性，65岁，因"腹痛3天"入院。';

      engine.computeFingerprint('doc_001', text1);
      engine.computeFingerprint('doc_002', text2);
      expect(engine.getCacheSize()).toBe(2);
    });

    it('should return cached fingerprint correctly', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result1 = engine.computeFingerprint('doc_001', text);
      const result2 = engine.computeFingerprint('doc_001', text);

      expect(result1.fingerprint).toBe(result2.fingerprint);
    });
  });

  describe('computeFingerprints (batch processing)', () => {
    it('should compute fingerprints for multiple documents', () => {
      const docs = [
        { id: 'doc_001', text: '患者男性，58岁，因"反复胸闷、胸痛2周"入院。' },
        { id: 'doc_002', text: '患者女性，65岁，因"腹痛3天"入院。' },
        { id: 'doc_003', text: '患者儿童，8岁，因"发热2天"入院。' }
      ];

      const results = computeFingerprints(docs);

      expect(results).toBeTruthy();
      expect(results.length).toBe(3);
      expect(results[0].docId).toBe('doc_001');
      expect(results[1].docId).toBe('doc_002');
      expect(results[2].docId).toBe('doc_003');
    });

    it('should use provided engine instance', () => {
      const docs = [
        { id: 'doc_001', text: '患者男性，58岁，因"反复胸闷、胸痛2周"入院。' }
      ];

      const customEngine = new SimhashEngine(3, 64);
      const results = computeFingerprints(docs, customEngine);

      expect(results).toBeTruthy();
      expect(results.length).toBe(1);
    });
  });

  describe('compareFingerprints (utility function)', () => {
    it('should return similarity between two fingerprints', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111111';

      const similarity = compareFingerprints(fp1, fp2);

      expect(similarity).toBe(1.0);
    });

    it('should return low similarity for different fingerprints', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';

      const similarity = compareFingerprints(fp1, fp2);

      expect(similarity).toBeLessThan(0.1);
    });
  });

  describe('edge cases', () => {
    it('should handle empty string', () => {
      const result = engine.computeFingerprint('doc_001', '');

      expect(result).toBeTruthy();
      // 空字符串返回空指纹（长度为0），这是正确的边界处理行为
      expect(result.fingerprint.length).toBe(0);
      expect(result.tokens.length).toBe(0);
    });

    it('should handle text with only punctuation', () => {
      const text = "，。、；：？！''（）【】《》";
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('should handle numbers and letters', () => {
      const text = 'ABC123 xyz 789';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('should handle long text', () => {
      const longText = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。'.repeat(100);
      const result = engine.computeFingerprint('doc_001', longText);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('should handle text with special medical characters', () => {
      const text = '患者体温 36.5°C，血压 120/80mmHg，心率 80次/分';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });
  });

  describe('constructor parameters', () => {
    it('should accept custom ngramSize', () => {
      const customEngine = new SimhashEngine(4, 64);
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = customEngine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('should accept custom hashBits', () => {
      const customEngine = new SimhashEngine(3, 128);
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = customEngine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(128);
    });
  });
});