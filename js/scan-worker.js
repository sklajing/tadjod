// scan-worker.js
// อ่านตัวหนังสือจากรูป (OCR) ทำงานแยกอยู่เบื้องหลัง หน้าเว็บจะได้ไม่ค้าง
// scan.js ส่งรูปมา แล้วไฟล์นี้ส่งตัวหนังสือกลับไป
//
// TesseractCore = ไลบรารีอ่านตัวหนังสือจากรูป, OCR_DATA = ข้อมูลภาษาไทยกับอังกฤษ

importScripts('../lib/ocr/tesseract-core.js', '../lib/ocr/tha.js', '../lib/ocr/eng.js');

const reader = startReader();

async function startReader() {
  const core = await TesseractCore({ printErr() {} });  // ไม่ต้องแสดงคำเตือนของไลบรารี
  for (const language of ['tha', 'eng']) {
    core.FS.writeFile(`${language}.traineddata`, await unpack(OCR_DATA[language]));
  }
  const api = new core.TessBaseAPI();
  api.Init(null, 'tha+eng', 1);
  api.SetVariable('tessedit_pageseg_mode', '6');  // 6 = อ่านเป็นบรรทัดจากบนลงล่าง ไม่แยกคอลัมน์
  return { core: core, api: api };
}

// แปลงข้อความ base64 กลับเป็นไฟล์ แล้วคลาย gzip
async function unpack(text) {
  const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

self.onmessage = async ({ data }) => {
  try {
    const { core, api } = await reader;
    core.FS.writeFile('/input', new Uint8Array(data));
    if (api.SetImageFile(1, 0) === 1) throw new Error('เปิดรูปไม่ได้');
    api.Recognize(null);
    self.postMessage({ table: api.GetTSVText(0) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
