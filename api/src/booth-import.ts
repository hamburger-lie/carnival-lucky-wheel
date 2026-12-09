import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { read, utils } from '@e965/xlsx';
import WordExtractor from 'word-extractor';

const MAX_ROWS = 500;
const columns = {
  name: ['企业名称', '企业名', '公司名称'],
  phone: ['展商手机号', '联系人手机号', '手机号'],
  boothNumber: ['展位号', '展位编号'],
  area: ['展位面积', '展位面积m2', '展位面积(m2)', '展位面积(平方米)', '面积'],
} as const;

function decodeText(file: Buffer) {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file);
  if (file[0] === 0xfe && file[1] === 0xff) return new TextDecoder('utf-16be').decode(file);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(file);
  }
}

async function parse(buffer: Buffer, extension: string) {
  let source: Buffer | string = buffer;
  if (extension.startsWith('doc'))
    source = (await new WordExtractor().extract(buffer)).getBody();
  else if (extension === 'csv' || extension === 'txt')
    source = decodeText(buffer);
  const workbook = read(source, {
    type: typeof source === 'string' ? 'string' : 'buffer',
    raw: true,
    sheets: 0,
    sheetRows: MAX_ROWS + 2,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('文件中没有展商数据');
  const table = utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  });
  const header = table.shift()?.map(value => String(value).normalize('NFKC').replace(/\s/g, '')) || [];
  const position = Object.fromEntries(Object.entries(columns).map(([field, aliases]) =>
    [field, header.findIndex(value => (aliases as readonly string[]).includes(value))],
  ));
  if (Object.values(position).some(index => index < 0))
    throw new Error('表头须包含企业名称、展商手机号、展位号、展位面积');
  if (!table.length || table.length > MAX_ROWS)
    throw new Error('文件须包含 1 至 500 条展商记录');
  return table.map(row => {
    const cell = (index: number) => String(row[index] ?? '').trim();
    return {
      name: cell(position.name),
      phone: cell(position.phone),
      boothNumber: cell(position.boothNumber),
      area: cell(position.area),
    };
  });
}

export function parseBoothFile(file: Buffer, extension: string): ReturnType<typeof parse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { file, extension },
      resourceLimits: { maxOldGenerationSizeMb: 96 },
    });
    const timer = setTimeout(() => {
      void worker.terminate();
      reject(new Error('读取文件超时，请确认格式或拆分文件'));
    }, 8000);
    worker.once('message', result => {
      if (result.error) reject(new Error(result.error));
      else resolve(result.rows);
    });
    worker.once('error', () => reject(new Error('无法读取文件，请检查文件格式')));
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('无法读取文件，请检查文件格式'));
    });
  });
}

if (!isMainThread && parentPort) {
  const port = parentPort;
  parse(Buffer.from(workerData.file), workerData.extension)
    .then(rows => port.postMessage({ rows }))
    .catch(error => {
      const known = ['文件中没有展商数据', '表头须包含企业名称、展商手机号、展位号、展位面积', '文件须包含 1 至 500 条展商记录'];
      port.postMessage({ error: known.includes(error.message) ? error.message : '无法读取文件，请检查文件格式' });
    });
}
