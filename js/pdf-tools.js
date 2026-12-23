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


// วาดหน้า PDF ลงบน canvas ให้กว้างตามที่กำหนด
async function drawPage(pdf, pageNumber, canvas, width) {
  const page = await pdf.getPage(pageNumber);
  const originalSize = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / originalSize.width });

  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);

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


// สร้าง PDF ใหม่จากหน้าที่เลือก เช่น pageNumbers = [3, 7, 9]
async function createPdf(bytes, pageNumbers) {
  const original = await PDFLib.PDFDocument.load(bytes);
  const result = await PDFLib.PDFDocument.create();

  const pageIndexes = pageNumbers.map((number) => number - 1);
  const pages = await result.copyPages(original, pageIndexes);
  pages.forEach((page) => result.addPage(page));

  return result.save();
}


// ให้เบราว์เซอร์โหลดไฟล์ลงเครื่อง
function downloadPdf(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
