// pdf-tools.js
// ทุกอย่างที่เกี่ยวกับไฟล์ PDF: เปิด วาดหน้า อ่านตัวหนังสือ และสร้างไฟล์ใหม่
//
// pdfjsLib = ไลบรารีสำหรับอ่านและวาด PDF
// PDFLib   = ไลบรารีสำหรับสร้าง PDF ใหม่

pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';


// เปิดไฟล์ PDF (bytes คือเนื้อไฟล์)
function openPdf(bytes) {
  return pdfjsLib.getDocument({
    data: bytes.slice(0),     // ส่งสำเนาไป เพราะไลบรารีจะเอาก้อนที่ส่งให้ไปใช้เลย
    isEvalSupported: false,   // เพื่อความปลอดภัย ห้ามเปิดเป็น true
  }).promise;
}


// วาดชิ้นหนึ่งของ PDF ลงบน canvas ให้กว้างตามที่กำหนด
// piece.page = เลขหน้า, piece.box = ส่วนที่ตัด (null = ทั้งหน้า)
async function drawPiece(pdf, piece, canvas, width) {
  const box = piece.box || { x: 0, y: 0, width: 1, height: 1 };
  const page = await pdf.getPage(piece.page);
  const pageWidth = page.getViewport({ scale: 1 }).width;
  const scale = width / (pageWidth * box.width);
  const wholePage = page.getViewport({ scale: scale });

  canvas.width = Math.round(wholePage.width * box.width);
  canvas.height = Math.round(wholePage.height * box.height);

  // เลื่อนหน้าไปทางซ้ายและขึ้นบน ให้ส่วนที่ตัดมาอยู่ใน canvas พอดี
  const viewport = page.getViewport({
    scale: scale,
    offsetX: -wholePage.width * box.x,
    offsetY: -wholePage.height * box.y,
  });
  await page.render({
    canvasContext: canvas.getContext('2d'),
    viewport: viewport,
  }).promise;
}


// อ่านตัวหนังสือทั้งหมดในหน้า (หน้าที่เป็นรูปสแกนจะได้ข้อความว่าง)
async function readPageText(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items.map((item) => item.str).join(' ');
}


// อ่านตัวหนังสือทีละบรรทัด จากบนลงล่าง
// ได้ผลแบบนี้: [ { text: '1. จงหา...', top: 0.25 }, ... ]  (top = 0 คือบนสุดของหน้า)
async function readPageLines(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const lines = [];

  for (const item of content.items) {
    if (item.str.trim() === '') continue;

    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const size = Math.hypot(item.transform[2], item.transform[3]);  // ขนาดตัวหนังสือ

    // ตัวหนังสือที่สูงใกล้กัน ถือว่าอยู่บรรทัดเดียวกัน
    let line = lines.find((other) => Math.abs(other.y - y) < size / 2);
    if (!line) {
      line = { y: y, size: 0, parts: [] };
      lines.push(line);
    }
    line.size = Math.max(line.size, size);
    line.parts.push({ x: x, text: item.str });
  }

  lines.sort((a, b) => a.y - b.y);
  return lines.map((line) => ({
    text: line.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(' '),
    // เผื่อที่ด้านบน 1.3 เท่าของตัวหนังสือ ไม่ให้ตัดโดนวรรณยุกต์
    top: Math.max(0, (line.y - line.size * 1.3) / viewport.height),
  }));
}


// สร้าง PDF ใหม่ โดย 1 ชิ้น = 1 หน้า
async function createPdf(pdf, bytes, pieces) {
  const original = await PDFLib.PDFDocument.load(bytes);
  const result = await PDFLib.PDFDocument.create();

  // คัดลอกแต่ละหน้ามาแค่ครั้งเดียว ถึงจะตัดไว้หลายชิ้น ไฟล์จะได้ไม่ใหญ่
  const pageNumbers = [...new Set(pieces.map((piece) => piece.page))];
  const copies = await result.copyPages(original, pageNumbers.map((number) => number - 1));

  for (const piece of pieces) {
    const copy = copies[pageNumbers.indexOf(piece.page)];

    // สร้างหน้าใหม่ที่ใช้เนื้อหาร่วมกับหน้าที่คัดลอกมา
    const node = copy.node.clone();
    const page = PDFLib.PDFPage.of(node, result.context.register(node), result);

    if (piece.box) {
      const area = await boxInPdf(pdf, piece);
      page.setCropBox(area.x, area.y, area.width, area.height);
    }
    result.addPage(page);
  }

  return result.save();
}


// แปลงกรอบแบบสัดส่วน (0 ถึง 1) เป็นตำแหน่งจริงใน PDF
// ต้องแปลงเพราะ PDF นับจากมุมล่างซ้าย ไม่ใช่บนซ้าย
async function boxInPdf(pdf, piece) {
  const page = await pdf.getPage(piece.page);
  const viewport = page.getViewport({ scale: 1 });
  const box = piece.box;

  const [x1, y1] = viewport.convertToPdfPoint(box.x * viewport.width, box.y * viewport.height);
  const [x2, y2] = viewport.convertToPdfPoint(
    (box.x + box.width) * viewport.width,
    (box.y + box.height) * viewport.height,
  );

  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x1 - x2),
    height: Math.abs(y1 - y2),
  };
}


// ให้เบราว์เซอร์โหลดไฟล์ลงเครื่อง ได้ true ถ้าบันทึกแล้ว
async function downloadPdf(bytes, name) {
  const file = new Blob([bytes], { type: 'application/pdf' });

  // ถ้าเปิดเว็บผ่านลิงก์ของ Claude ต้องบันทึกผ่านระบบของ Claude
  if (window.claude) {
    try {
      const downloads = await window.claude.use('downloads');
      if (!downloads) return false;
      await downloads.save({ filename: name, data: file });
      return true;
    } catch (error) {
      console.error(error);  // เช่น ผู้ใช้กดไม่บันทึก
      return false;
    }
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
