import fs from 'fs';
import path from 'path';
import { DocumentLoader, MedicalRecord } from '../src/engine/document-loader';

describe('DocumentLoader', () => {
  const loader = new DocumentLoader();
  const testDataDir = path.join(__dirname, 'test-data');

  // 创建测试用的临时文件
  beforeAll(async () => {
    if (!fs.existsSync(testDataDir)) {
      fs.mkdirSync(testDataDir, { recursive: true });
    }

    // 创建测试用 txt 文件
    const txtContent = `test_record_001
内科
2024-01-15
患者男性，58岁，因"反复胸闷、胸痛2周"入院。既往有高血压病史10年，糖尿病史5年。入院查体：BP 150/95mmHg，神志清，双肺呼吸音粗，未闻及干湿啰音。`;
    await fs.promises.writeFile(path.join(testDataDir, 'record_001.txt'), txtContent);

    // 创建测试用带管道的 txt 文件
    const pipeTxtContent = `test_record_002|外科|2024-01-16
患者女性，65岁，因"腹痛3天"入院。既往有胆囊结石病史。入院查体：BP 120/80mmHg，腹部平坦，上腹部压痛。`;
    await fs.promises.writeFile(path.join(testDataDir, 'record_002.txt'), pipeTxtContent);

    // 创建测试用 JSON 文件
    const jsonContent = {
      id: 'test_json_001',
      dept: '心内科',
      timestamp: '2024-01-15T08:30:00Z',
      content: '患者男性，68岁，因"胸痛2小时"入院。'
    };
    await fs.promises.writeFile(
      path.join(testDataDir, 'record_json.json'),
      JSON.stringify(jsonContent)
    );

    // 创建测试用 CSV 文件
    const csvContent = `id,dept,timestamp,content
test_csv_001,呼吸内科,2024-01-15,患者男性，70岁，因"反复咳嗽、咳痰30年"入院。
test_csv_002,消化内科,2024-01-16,患者女性，48岁，因"皮肤黄染、尿黄1周"入院。`;
    await fs.promises.writeFile(path.join(testDataDir, 'records.csv'), csvContent);
  });

  // 清理测试文件
  afterAll(async () => {
    if (fs.existsSync(testDataDir)) {
      const files = await fs.promises.readdir(testDataDir);
      for (const file of files) {
        await fs.promises.unlink(path.join(testDataDir, file));
      }
      await fs.promises.rmdir(testDataDir);
    }
  });

  describe('loadTextFile', () => {
    it('应该成功加载文本文件', async () => {
      const filePath = path.join(testDataDir, 'record_001.txt');
      const content = await loader.loadTextFile(filePath);
      expect(content).toBeTruthy();
      expect(content.length).toBeGreaterThan(0);
    });

    it('文件不存在时应该抛出错误', async () => {
      await expect(loader.loadTextFile('/non/existent/file.txt')).rejects.toThrow('文件不存在');
    });
  });

  describe('loadJsonFile', () => {
    it('应该成功加载JSON文件', async () => {
      const filePath = path.join(testDataDir, 'record_json.json');
      const record = await loader.loadJsonFile(filePath);
      expect(record).toBeTruthy();
      expect(record.id).toBe('test_json_001');
      expect(record.dept).toBe('心内科');
      expect(record.content).toBeTruthy();
    });

    it('应该正确处理JSON格式变化', async () => {
      const jsonData = {
        record_id: 'record_002',
        department: '神经内科',
        time: '2024-01-16T10:00:00Z',
        text: '患者男性，72岁，因"头晕、恶心、呕吐1天"入院。'
      };
      const filePath = path.join(testDataDir, 'record_test2.json');
      await fs.promises.writeFile(filePath, JSON.stringify(jsonData));

      const record = await loader.loadJsonFile(filePath);
      expect(record.id).toBe('record_002');
      expect(record.dept).toBe('神经内科');

      await fs.promises.unlink(filePath);
    });

    it('文件不存在时应该抛出错误', async () => {
      await expect(loader.loadJsonFile('/non/existent/file.json')).rejects.toThrow('文件不存在');
    });
  });

  describe('loadCsvFile', () => {
    it('应该成功加载CSV文件', async () => {
      const filePath = path.join(testDataDir, 'records.csv');
      const records = await loader.loadCsvFile(filePath);
      expect(records).toBeTruthy();
      expect(records.length).toBe(2);
      expect(records[0].id).toBe('test_csv_001');
      expect(records[1].dept).toBe('消化内科');
    });

    it('CSV文件不存在时应该抛出错误', async () => {
      await expect(loader.loadCsvFile('/non/existent/file.csv')).rejects.toThrow('文件不存在');
    });
  });

  describe('loadDirectory', () => {
    it('应该加载目录中的所有支持格式文件', async () => {
      const records = await loader.loadDirectory(testDataDir);
      expect(records).toBeTruthy();
      expect(records.length).toBeGreaterThan(0);
    });

    it('应该只加载指定格式文件', async () => {
      const records = await loader.loadDirectory(testDataDir, { format: 'txt', recursive: false });
      expect(records).toBeTruthy();
      records.forEach(record => {
        expect(record.filePath).toMatch(/\.txt$/);
      });
    });

    it('目录不存在时应该抛出错误', async () => {
      await expect(loader.loadDirectory('/non/existent/dir')).rejects.toThrow('目录不存在');
    });
  });

  describe('parseMedicalRecord', () => {
    it('应该正确解析标准格式内容', () => {
      const content = `record_001
内科
2024-01-15
患者男性，58岁，因"反复胸闷、胸痛2周"入院。`;
      const filePath = path.join(testDataDir, 'record.txt');
      const record = loader.parseMedicalRecord(content, filePath);

      expect(record.id).toBe('record_001');
      expect(record.dept).toBe('内科');
      expect(record.timestamp).toBe('2024-01-15');
      expect(record.content).toContain('患者男性');
    });

    it('应该正确解析管道分隔格式', () => {
      const content = `record_002|外科|2024-01-16
患者女性，65岁，因"腹痛3天"入院。`;
      const filePath = path.join(testDataDir, 'record_pipe.txt');
      const record = loader.parseMedicalRecord(content, filePath);

      expect(record.id).toBe('record_002');
      expect(record.dept).toBe('外科');
      expect(record.timestamp).toBe('2024-01-16');
      expect(record.content).toContain('患者女性');
    });

    it('应该正确处理内容为多行的情况', () => {
      const content = `record_003
心内科
2024-01-17
患者男性，68岁，因"胸痛2小时"入院。
既往有高血压病史。
入院查体：BP 160/100mmHg。`;
      const filePath = path.join(testDataDir, 'record_multiline.txt');
      const record = loader.parseMedicalRecord(content, filePath);

      expect(record.id).toBe('record_003');
      expect(record.content).toContain('既往有高血压病史');
      expect(record.content).toContain('入院查体');
    });

    it('应该处理文件路径中的科室信息', () => {
      const content = '这是一段没有任何格式的文本内容。';
      const filePath = path.join(testDataDir, '神经内科', 'record.txt');
      const dirPath = path.dirname(filePath);

      // 创建子目录
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }

      const record = loader.parseMedicalRecord(content, filePath);
      expect(record.dept).toBe('神经内科');

      // 清理
      fs.rmdirSync(dirPath);
    });

    it('应该使用默认科室当无法识别时', () => {
      const content = '这是一段内容。';
      const filePath = path.join(testDataDir, 'record.txt');
      const record = loader.parseMedicalRecord(content, filePath);
      expect(record.dept).toBe('未知科室');
    });
  });
});