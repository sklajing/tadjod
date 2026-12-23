// scan.js
// หน้าที่เป็นรูปหรือสแกนไม่มีตัวหนังสือให้อ่าน ไฟล์นี้อ่านจากรูปแทน (OCR)
// ได้บรรทัดหน้าตาเหมือน readPageLayout ส่วนที่เหลือใน auto-cut.js จึงใช้ต่อได้เลย
//
// ถ้าเปิดเว็บจากไฟล์ในเครื่อง (file://) เบราว์เซอร์ไม่ให้ใช้ส่วนนี้ เว็บจะบอกให้ลากกรอบเองเหมือนเดิม

let scanWorker = null;  // สร้างครั้งแรกที่เจอหน้าที่เป็นรูป เพราะไฟล์ใหญ่


// อ่าน 1 หน้า ได้รายการบรรทัด ถ้าอ่านไม่ได้จะ error
async function readScannedLines(pdf, page) {
  const canvas = document.createElement('canvas');
  await drawPiece(pdf, { page: page.number, box: null }, canvas, SCAN_WIDTH);
  whitenPaper(canvas);
  const picture = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });

  if (!scanWorker) scanWorker = new Worker('js/scan-worker.js');
  const table = await askWorker(scanWorker, await picture.arrayBuffer());
  return fillMissedNumbers(linesFromTable(table, page.width / canvas.width));
}

// ทำกระดาษให้ขาวเท่ากันทั้งหน้า และตัวหนังสือให้เข้ม รูปถ่ายที่มีเงาจะอ่านง่ายขึ้น
function whitenPaper(canvas) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const image = context.getImageData(0, 0, width, height);
  const colors = image.data;

  const brightness = new Float32Array(width * height);
  for (let i = 0; i < brightness.length; i++) {
    brightness[i] = (colors[i * 4] + colors[i * 4 + 1] + colors[i * 4 + 2]) / 3;
  }
  const paper = measurePaper((i) => brightness[i], width, height);

  for (let i = 0; i < brightness.length; i++) {
    const share = brightness[i] / paper(i);               // 1 = สว่างเท่ากระดาษ
    const value = Math.min(Math.max((share - 0.4) / 0.4, 0), 1) * 255;  // ต่ำกว่า 0.4 ดำ เกิน 0.8 ขาว
    colors.fill(value, i * 4, i * 4 + 3);
  }
  context.putImageData(image, 0, 0);
}

function askWorker(worker, message) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data.table));
    worker.onerror = () => reject(new Error('เปิดตัวอ่านรูปไม่ได้'));
    worker.postMessage(message);
  });
}


// ผลที่ได้เป็นตาราง 1 แถวต่อ 1 คำ คั่นด้วย tab
function linesFromTable(table, scale) {
  const words = table.split('\n').map((row) => row.split('\t')).filter((cells) => cells[0] === '5')
    .map((cells) => ({
      line: cells.slice(1, 5).join('-'),  // หน้า-ก้อน-ย่อหน้า-บรรทัด
      text: cells[11],
      x: cells[6] * scale,
      right: (Number(cells[6]) + Number(cells[8])) * scale,
      bottom: (Number(cells[7]) + Number(cells[9])) * scale,
      height: cells[9] * scale,
    }))
    .filter((word) => word.text.trim() !== '');
  if (words.length === 0) return [];

  // ขนาดตัวหนังสือ คิดจากความสูงตรงกลางของทุกคำ (สมการบางตัวสูงผิดปกติ เลยไม่ดูทีละคำ)
  // คูณ 1.5 เพราะตัวอย่าง "ก" หรือ "x" สูงแค่ราว 2 ใน 3 ของขนาดตัวหนังสือ
  const size = middle(words.map((word) => word.height)) * 1.5;

  return [...new Set(words.map((word) => word.line))].map((name) => {
    const ownWords = words.filter((word) => word.line === name);
    const y = middle(ownWords.map((word) => word.bottom));
    return buildLines(ownWords.map(({ text, x, right }) => ({ text, x, right, y, size })))[0];
  }).sort((a, b) => a.y - b.y);
}

function middle(numbers) {
  return [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
}


// อ่านเลขข้อผิดบ้าง เช่น "4." เป็น "แ." ถ้าก่อนหน้าเป็นข้อ 3 และถัดไปเป็นข้อ 5
// และมีบรรทัดเดียวตรงกลางที่ย่อหน้าเท่ากัน บรรทัดนั้นต้องเป็นข้อ 4
function fillMissedNumbers(lines) {
  const numbered = lines.map((line) => ({ line: line, label: readLabel(line.text) }))
    .filter(({ label }) => label && !label.word && !label.prefix);

  numbered.slice(1).forEach((next, i) => {
    const before = numbered[i];
    const missing = next.label.number - before.label.number - 1;
    if (missing < 1 || missing > 5) return;

    const between = lines.slice(lines.indexOf(before.line) + 1, lines.indexOf(next.line))
      .filter((line) => Math.abs(line.x - next.line.x) < line.size || Math.abs(line.x - before.line.x) < line.size);
    if (between.length === missing) {
      between.forEach((line, j) => replaceNumber(line, before.label.number + 1 + j));
    } else if (missing === 1 && between.length === 0 && next.line.y - before.line.y > next.line.size * 3) {
      lines.push(lineAt(before.line, (before.line.y + next.line.y) / 2, before.label.number + 1));
    }
  });
  return lines.sort((a, b) => a.y - b.y);
}

// บรรทัดที่อ่านไม่ออกเลย แต่รู้จากช่องว่างว่าต้องมีอยู่ ใส่ไว้แค่เลขข้อ
function lineAt({ x, size }, y, number) {
  return buildLines([{ text: number + '.', x: x, right: x + size, y: y, size: size }])[0];
}

// เปลี่ยนคำแรกของบรรทัดเป็นเลขข้อ
function replaceNumber(line, number) {
  const [first, ...rest] = line.parts;
  const isShort = first.right - first.x < line.size * 2;  // คำยาวไม่ใช่เลขข้อ แปลว่าเลขหายไปเลย
  const label = { ...first, text: number + '.', right: first.x + line.size };
  Object.assign(line, buildLines(isShort ? [label, ...rest] : [{ ...label, right: first.x }, ...line.parts])[0]);
}
