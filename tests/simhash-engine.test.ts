import { SimhashEngine, computeFingerprints, compareFingerprints } from '../src/engine/simhash-engine';

describe('SimhashEngine', () => {
  let engine: SimhashEngine;

  beforeEach(() => {
    engine = new SimhashEngine(3, 64);
  });

  afterEach(() => {
    engine.clearCache();
  });

  describe('tokenize', () => {
    it('应该正确分词中文文本', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const tokens = engine.tokenize(text);

      expect(tokens).toBeTruthy();
      expect(Array.isArray(tokens)).toBe(true);
      expect(tokens.length).toBeGreaterThan(0);
    });

    it('应该返回非空的分词结果', () => {
      const text = '这是一个测试文本';
      const tokens = engine.tokenize(text);

      expect(tokens.length).toBeGreaterThan(0);
      // 验证分词结果是非空字符串
      tokens.forEach(token => {
        expect(typeof token).toBe('string');
        expect(token.length).toBeGreaterThan(0);
      });
    });

    it('应该对相同文本返回一致的分词结果', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const tokens1 = engine.tokenize(text);
      const tokens2 = engine.tokenize(text);

      expect(tokens1).toEqual(tokens2);
    });

    it('应该处理英文字符', () => {
      const text = 'This is an English text with numbers 123';
      const tokens = engine.tokenize(text);

      expect(tokens).toBeTruthy();
      expect(Array.isArray(tokens)).toBe(true);
    });
  });

  describe('createNgrams', () => {
    it('应该从token创建n-gram', () => {
      const tokens = ['患者', '男性', '58', '岁'];
      const ngrams = engine.createNgrams(tokens, 2);

      expect(ngrams.length).toBe(tokens.length - 2 + 1);
      expect(ngrams[0]).toBe('患者 男性');
    });

    it('当token数量少于n时应该返回空数组', () => {
      const tokens = ['患者'];
      const ngrams = engine.createNgrams(tokens, 3);

      expect(ngrams.length).toBe(0);
    });
  });

  describe('computeFingerprint', () => {
    it('应该成功计算SimHash指纹', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年，糖尿病史5年。入院查体：BP 150/95mmHg，神志清，双肺呼吸音粗，未闻及干湿啰音。';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.docId).toBe('doc_001');
      expect(result.fingerprint).toBeTruthy();
      expect(result.fingerprint.length).toBe(64); // 64位指纹
      expect(result.tokens).toBeTruthy();
      expect(Array.isArray(result.tokens)).toBe(true);
    });

    it('应该返回正确的FingerprintResult结构', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = engine.computeFingerprint('doc_001', text, 1700000000000);

      expect(result).toHaveProperty('docId');
      expect(result).toHaveProperty('fingerprint');
      expect(result).toHaveProperty('tokens');
      expect(result).toHaveProperty('timestamp');
      expect(result.timestamp).toBe(1700000000000);
    });

    it('相同的文本和ID应该产生相同的指纹', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result1 = engine.computeFingerprint('doc_001', text);
      const result2 = engine.computeFingerprint('doc_001', text);

      expect(result1.fingerprint).toBe(result2.fingerprint);
    });

    it('不同的文本应该产生不同的指纹', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const text2 = '患者女性，65岁，因"腹痛3天"入院。';
      const result1 = engine.computeFingerprint('doc_001', text1);
      const result2 = engine.computeFingerprint('doc_002', text2);

      expect(result1.fingerprint).not.toBe(result2.fingerprint);
    });

    it('相似的文本应该产生相似的指纹', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年。';
      const text2 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年。入院查体：BP 150/95mmHg。';
      const result1 = engine.computeFingerprint('doc_001', text1);
      const result2 = engine.computeFingerprint('doc_002', text2);

      const similarity = engine.computeSimilarity(result1.fingerprint, result2.fingerprint);
      expect(similarity).toBeGreaterThan(0.8); // 应该有较高相似度
    });
  });

  describe('getHammingDistance', () => {
    it('应该正确计算两个相同指纹的海明距离', () => {
      const fingerprint = '1111111111111111111111111111111111111111111111111111111111111111';
      const distance = engine.getHammingDistance(fingerprint, fingerprint);

      expect(distance).toBe(0);
    });

    it('应该正确计算两个不同指纹的海明距离', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(64);
    });

    it('应该正确计算部分不同的海明距离', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111110';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(1);
    });

    it('当指纹长度不同时应该抛出错误', () => {
      const fp1 = '11111111';
      const fp2 = '0000000000000000';

      expect(() => engine.getHammingDistance(fp1, fp2)).toThrow('Fingerprints must have the same length');
    });

    it('应该处理随机字符串的海明距离', () => {
      const fp1 = '1010101010101010101010101010101010101010101010101010101010101010';
      const fp2 = '0101010101010101010101010101010101010101010101010101010101010101';
      const distance = engine.getHammingDistance(fp1, fp2);

      expect(distance).toBe(32); // 一半的位不同
    });
  });

  describe('computeSimilarity', () => {
    it('应该对相同指纹返回1.0', () => {
      const fingerprint = '1111111111111111111111111111111111111111111111111111111111111111';
      const similarity = engine.computeSimilarity(fingerprint, fingerprint);

      expect(similarity).toBe(1.0);
    });

    it('应该对完全不同的指纹返回接近0的值', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeLessThan(0.1);
    });

    it('应该返回0到1之间的相似度值', () => {
      const fp1 = '1010101010101010101010101010101010101010101010101010101010101010';
      const fp2 = '0101010101010101010101010101010101010101010101010101010101010101';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeGreaterThanOrEqual(0);
      expect(similarity).toBeLessThanOrEqual(1);
    });

    it('应该对只有一个位不同的指纹返回接近1的值', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111110';
      const similarity = engine.computeSimilarity(fp1, fp2);

      expect(similarity).toBeCloseTo(0.984375, 3); // 63/64
    });
  });

  describe('缓存机制', () => {
    it('应该缓存计算结果', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';

      engine.computeFingerprint('doc_001', text);
      expect(engine.getCacheSize()).toBe(1);

      engine.computeFingerprint('doc_001', text);
      expect(engine.getCacheSize()).toBe(1); // 不应该增加
    });

    it('clearCache应该清空缓存', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';

      engine.computeFingerprint('doc_001', text);
      engine.computeFingerprint('doc_002', text);
      expect(engine.getCacheSize()).toBe(2);

      engine.clearCache();
      expect(engine.getCacheSize()).toBe(0);
    });

    it('不同文本应该分别缓存', () => {
      const text1 = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const text2 = '患者女性，65岁，因"腹痛3天"入院。';

      engine.computeFingerprint('doc_001', text1);
      engine.computeFingerprint('doc_002', text2);
      expect(engine.getCacheSize()).toBe(2);
    });

    it('缓存的指纹应该可直接使用', () => {
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result1 = engine.computeFingerprint('doc_001', text);
      const result2 = engine.computeFingerprint('doc_001', text);

      expect(result1.fingerprint).toBe(result2.fingerprint);
    });
  });

  describe('computeFingerprints (批量处理)', () => {
    it('应该正确批量计算多个文档的指纹', () => {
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

    it('应该正确使用提供的engine实例', () => {
      const docs = [
        { id: 'doc_001', text: '患者男性，58岁，因"反复胸闷、胸痛2周"入院。' }
      ];

      const customEngine = new SimhashEngine(3, 64);
      const results = computeFingerprints(docs, customEngine);

      expect(results).toBeTruthy();
      expect(results.length).toBe(1);
    });
  });

  describe('compareFingerprints (便捷函数)', () => {
    it('应该返回两个指纹之间的相似度', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '1111111111111111111111111111111111111111111111111111111111111111';

      const similarity = compareFingerprints(fp1, fp2);

      expect(similarity).toBe(1.0);
    });

    it('应该对不同指纹返回较低相似度', () => {
      const fp1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const fp2 = '0000000000000000000000000000000000000000000000000000000000000000';

      const similarity = compareFingerprints(fp1, fp2);

      expect(similarity).toBeLessThan(0.1);
    });
  });

  describe('边界情况', () => {
    it('应该处理空字符串', () => {
      const result = engine.computeFingerprint('doc_001', '');

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('应该处理只有标点符号的文本', () => {
      const text = '，。、；：？！""''（）【】《》';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('应该处理纯数字和字母', () => {
      const text = 'ABC123 xyz 789';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('应该处理超长文本', () => {
      const longText = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。'.repeat(100);
      const result = engine.computeFingerprint('doc_001', longText);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('应该处理包含特殊字符的文本', () => {
      const text = '患者体温 36.5°C，血压 120/80mmHg，心率 80次/分';
      const result = engine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });
  });

  describe('构造函数参数', () => {
    it('应该接受自定义ngramSize', () => {
      const customEngine = new SimhashEngine(4, 64);
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = customEngine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(64);
    });

    it('应该接受自定义hashBits', () => {
      const customEngine = new SimhashEngine(3, 128);
      const text = '患者男性，58岁，因"反复胸闷、胸痛2周"入院。';
      const result = customEngine.computeFingerprint('doc_001', text);

      expect(result).toBeTruthy();
      expect(result.fingerprint.length).toBe(128);
    });
  });
});