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
// piece.page = เลขหน้า, piece.box = ส่วนที่ตัด (null = ทั้งหน้า), piece.covers = จุดที่ต้องปิด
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
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context, viewport: viewport }).promise;

  // ปิดเฉลยท้ายโจทย์
  for (const cover of piece.covers || []) {
    context.fillStyle = `rgb(${cover.color.join(',')})`;
    context.fillRect(
      (cover.x - box.x) * wholePage.width,
      (cover.y - box.y) * wholePage.height,
      cover.width * wholePage.width,
      cover.height * wholePage.height,
    );
  }
}


// อ่านตัวหนังสือทั้งหมดในหน้า (หน้าที่เป็นรูปสแกนจะได้ข้อความว่าง)
async function readPageText(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items.map((item) => item.str).join(' ');
}


// อ่านตัวหนังสือทั้งหน้าพร้อมตำแหน่ง ใช้หาเลขข้อใน auto-cut.js
async function readPageLayout(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();

  const parts = content.items
    .filter((item) => item.str.trim() !== '')
    .map((item) => {
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const size = Math.hypot(item.transform[2], item.transform[3]);  // ขนาดตัวหนังสือ
      return { text: item.str, x: x, right: x + item.width, y: y, size: size };
    });

  return { number: pageNumber, width: viewport.width, height: viewport.height, lines: buildLines(parts) };
}


// รวมตัวหนังสือที่สูงใกล้กันเป็นบรรทัด เรียงจากบนลงล่าง แต่ละบรรทัดหน้าตาแบบนี้
//   { text: '1. จงหา', x, right, y, size, parts, letters: [ { char: '1', x: 63 }, ... ] }
// text ไม่มีสระบน สระล่าง และวรรณยุกต์ ส่วน letters บอกว่าตัวอักษรแต่ละตัวอยู่ตรงไหน
function buildLines(parts) {
  const lines = [];
  for (const part of parts) {
    let line = lines.find((other) => Math.abs(other.y - part.y) < part.size / 2);
    if (!line) {
      line = { y: part.y, size: 0, parts: [] };
      lines.push(line);
    }
    line.size = Math.max(line.size, part.size);
    line.parts.push(part);
  }

  for (const line of lines) {
    line.parts.sort((a, b) => a.x - b.x);
    line.letters = [];
    let previous = null;

    for (const part of line.parts) {
      const hasSpace = previous && part.x - previous.right > line.size * 0.1;
      if (hasSpace) line.letters.push({ char: ' ', x: previous.right });

      const chars = removeThaiMarks(part.text).split('');
      const charWidth = (part.right - part.x) / chars.length;
      chars.forEach((char, i) => line.letters.push({ char: char, x: part.x + i * charWidth }));
      previous = part;
    }

    line.text = line.letters.map((letter) => letter.char).join('');
    line.x = line.parts[0].x;
    line.right = Math.max(...line.parts.map((part) => part.right));
  }
  return lines.sort((a, b) => a.y - b.y);
}


// ฟอนต์ไทยรุ่นเก่าเก็บวรรณยุกต์เป็นรหัส F700 ถึง F71A รายการนี้คือรหัสปกติของแต่ละตัว เรียงตามลำดับ
const THAI_FONT_CODES = [
  '\u0E10', '\u0E34', '\u0E35', '\u0E36', '\u0E37',             // ฐ อิ อี อึ อื
  '\u0E48', '\u0E49', '\u0E4A', '\u0E4B', '\u0E4C',             // อ่ อ้ อ๊ อ๋ อ์
  '\u0E48', '\u0E49', '\u0E4A', '\u0E4B', '\u0E4C',             // อ่ อ้ อ๊ อ๋ อ์
  '\u0E0D', '\u0E31', '\u0E4D', '\u0E47',                       // ญ อั อํ อ็
  '\u0E48', '\u0E49', '\u0E4A', '\u0E4B', '\u0E4C',             // อ่ อ้ อ๊ อ๋ อ์
  '\u0E38', '\u0E39', '\u0E3A',                                 // อุ อู อฺ
];

// ข้อความของบรรทัดแบบที่คนอ่าน มีสระและวรรณยุกต์ครบ (เท่าที่ไฟล์มีให้)
function readableText(line) {
  let text = '';
  let previous = null;
  for (const part of line.parts) {
    if (previous && part.x - previous.right > line.size * 0.2) text += ' ';
    text += part.text;
    previous = part;
  }

  return fixBrokenLetters(text)
    .replace(/[\uF700-\uF71A]/g, (char) => THAI_FONT_CODES[char.charCodeAt(0) - 0xF700])
    .replace(/\s+(?=[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E])/g, '')  // สระต้องติดกับพยัญชนะ
    .replace(/\s+/g, ' ')
    .trim();
}


// วาดหน้าเล็ก ๆ ไว้ถามว่าตรงไหนมีหมึก (ตำแหน่งใช้หน่วยเดียวกับ readPageLayout)
// samples = ผลของหน้าอื่น จุดที่เหมือนกันอย่างน้อย 2 หน้าถือว่าเป็นลายพื้นหลัง ไม่นับเป็นหมึก
// isScan = เป็นรูปถ่ายหรือสแกน กระดาษอาจมีเงาไม่เท่ากันทั้งหน้า ต้องเทียบกับความสว่างของกระดาษแถวนั้น
async function readInk(pdf, pageNumber, samples, isScan = false) {
  const canvas = document.createElement('canvas');
  await drawPiece(pdf, { page: pageNumber, box: null }, canvas, INK_CHECK_WIDTH);
  const { width, height } = canvas;
  const colors = canvas.getContext('2d').getImageData(0, 0, width, height).data;

  const page = await pdf.getPage(pageNumber);
  const scale = INK_CHECK_WIDTH / page.getViewport({ scale: 1 }).width;
  const clamp = (value, max) => Math.min(Math.max(Math.floor(value * scale), 0), max - 1);

  // ความสว่างของจุดที่ i (แต่ละจุดมี 4 ค่า: แดง เขียว น้ำเงิน ความทึบ)
  const rawBrightnessAt = (i) => (colors[i * 4] + colors[i * 4 + 1] + colors[i * 4 + 2]) / 3;
  const paper = isScan ? measurePaper(rawBrightnessAt, width, height) : null;
  const brightnessAt = paper ? (i) => (rawBrightnessAt(i) / paper(i)) * 255 : rawBrightnessAt;
  const smallestDifference = isScan ? 100 : 40;  // ต้องเข้มกว่าพื้นเท่าไรถึงนับเป็นหมึก

  const others = samples.filter((sample) => sample.pageNumber !== pageNumber);
  const isTemplate = (i) => (
    others.filter((sample) => Math.abs(sample.brightnessAt(i) - brightnessAt(i)) < 3).length >= 2
  );

  // สีพื้น = ความสว่างที่เจอบ่อยที่สุด
  const counts = new Array(256).fill(0);
  for (let i = 0; i < width * height; i++) counts[Math.round(brightnessAt(i))]++;
  const background = counts.indexOf(Math.max(...counts));

  return {
    pageNumber: pageNumber,
    brightnessAt: brightnessAt,

    // แถวนี้มีหมึกไหม: แถวว่างคือแถวที่ทุกจุดสว่างเกือบเท่ากัน (ใช้ได้ทั้งพื้นขาวและพื้นเข้ม)
    hasInk(y, left, right) {
      const row = clamp(y, height) * width;
      let darkest = 255;
      let brightest = 0;
      for (let x = clamp(left, width); x <= clamp(right, width); x++) {
        // จุดที่เป็นลาย ให้คิดว่าเป็นสีพื้น
        const brightness = isTemplate(row + x) ? background : brightnessAt(row + x);
        darkest = Math.min(darkest, brightness);
        brightest = Math.max(brightest, brightness);
      }
      return brightest - darkest > smallestDifference;
    },

    // ในช่องนี้มีสีสดไหม เช่น ตัวหนังสือสีแดง (ดำ เทา ขาว ไม่นับ)
    isColorful({ left, right, top, bottom }) {
      let count = 0;
      for (let y = clamp(top, height); y <= clamp(bottom, height); y++) {
        for (let x = clamp(left, width); x <= clamp(right, width); x++) {
          const i = (y * width + x) * 4;
          const parts = [colors[i], colors[i + 1], colors[i + 2]];
          if (Math.max(...parts) - Math.min(...parts) > 90) count++;
        }
      }
      return count > 5;
    },

    // แถบสีสดในหน้านี้: [ { left, right, top, bottom, share }, ... ] (share = สีเต็มกรอบแค่ไหน 0 ถึง 1)
    findColorBoxes() {
      return findColorAreas(colors, width, height).map((area) => ({
        left: area.left / scale,
        right: area.right / scale,
        top: area.top / scale,
        bottom: area.bottom / scale,
        share: area.count / ((area.right - area.left) * (area.bottom - area.top)),
      }));
    },

    // สีของจุดนี้ เป็น [แดง, เขียว, น้ำเงิน]
    colorAt(x, y) {
      const i = (clamp(y, height) * width + clamp(x, width)) * 4;
      return [colors[i], colors[i + 1], colors[i + 2]];
    },
  };
}


// หากลุ่มจุดที่ติดกันและเป็นสีสดสีเดียวกัน เริ่มจากจุดหนึ่งแล้วลามไปจุดข้าง ๆ เรื่อย ๆ
function findColorAreas(colors, width, height) {
  const seen = new Uint8Array(width * height);
  const areas = [];

  for (let start = 0; start < width * height; start++) {
    const color = [0, 1, 2].map((part) => colors[start * 4 + part]);
    if (seen[start] || Math.max(...color) - Math.min(...color) < 60) continue;

    const sameColor = (i) => [0, 1, 2].every((part) => Math.abs(colors[i * 4 + part] - color[part]) < 12);
    const area = { left: width, right: 0, top: height, bottom: 0, count: 0 };
    const waiting = [start];
    seen[start] = 1;
    while (waiting.length > 0) {
      const i = waiting.pop();
      const x = i % width;
      const y = Math.floor(i / width);
      area.left = Math.min(area.left, x);
      area.right = Math.max(area.right, x + 1);
      area.top = Math.min(area.top, y);
      area.bottom = Math.max(area.bottom, y + 1);
      area.count++;

      const neighbors = [x > 0 && i - 1, x < width - 1 && i + 1, y > 0 && i - width, y < height - 1 && i + width];
      for (const next of neighbors) {
        if (next === false || seen[next] || !sameColor(next)) continue;
        seen[next] = 1;
        waiting.push(next);
      }
    }
    if (area.count > 60) areas.push(area);  // เล็กกว่านี้เป็นแค่เส้นหรือตัวอักษร
  }
  return areas;
}


// ความสว่างของกระดาษรอบ ๆ แต่ละจุด: แบ่งรูปเป็นช่อง 30 x 30 แล้วใช้จุดที่สว่างที่สุดของช่องนั้น
function measurePaper(brightnessAt, width, height) {
  const cell = 30;
  const across = Math.ceil(width / cell);
  const brightest = new Array(across * Math.ceil(height / cell)).fill(1);
  const cellOf = (i) => Math.floor(Math.floor(i / width) / cell) * across + Math.floor((i % width) / cell);

  for (let i = 0; i < width * height; i++) {
    brightest[cellOf(i)] = Math.max(brightest[cellOf(i)], brightnessAt(i));
  }
  return (i) => brightest[cellOf(i)];
}


// รวมหลายไฟล์เป็น PDF เดียว ได้ { bytes, parts } โดย parts บอกว่าไฟล์ไหนอยู่หน้าไหน
// ถ้ามีไฟล์ที่เปิดไม่ได้ จะได้ { failed: ชื่อไฟล์นั้น }
async function joinPdfs(files) {
  const result = await PDFLib.PDFDocument.create();
  const parts = [];

  for (const file of files) {
    const first = result.getPageCount() + 1;
    try {
      const original = await PDFLib.PDFDocument.load(await file.arrayBuffer());
      const pages = await result.copyPages(original, original.getPageIndices());
      pages.forEach((page) => result.addPage(page));
    } catch (error) {
      console.error(error);
      return { failed: file.name };
    }
    parts.push({ name: file.name, first: first, last: result.getPageCount() });
  }

  const bytes = await result.save();
  return { bytes: bytes.buffer, parts: parts };
}


// กระดาษ A4 สำหรับ PDF แบบมีที่ว่างให้เขียน (หน่วยของ PDF: 72 = 1 นิ้ว)
const A4 = { width: 595, height: 842, margin: 36 };

// สร้าง PDF ใหม่ โดย 1 กลุ่ม = 1 หน้า (groups มาจาก piecesForExport ใน problems.js)
// withSpace = true: โจทย์อยู่บนกระดาษ A4 ข้อละหน้า มีที่ว่างข้างล่างให้เขียนวิธีทำ
async function createPdf(pdf, bytes, groups, withSpace) {
  const original = await PDFLib.PDFDocument.load(bytes);
  const result = await PDFLib.PDFDocument.create();

  // คัดลอกแต่ละหน้ามาแค่ครั้งเดียว ถึงจะตัดไว้หลายชิ้น ไฟล์จะได้ไม่ใหญ่
  const pageNumbers = [...new Set(groups.flat().map((piece) => piece.page))];
  const copies = await result.copyPages(original, pageNumbers.map((number) => number - 1));
  const copyOf = (piece) => copies[pageNumbers.indexOf(piece.page)];

  for (const group of groups) {
    // หน้าที่ถูกหมุนไว้ เอามาต่อกันแล้วจะตะแคง เลยต้องแยกเป็นคนละหน้า
    const isUpright = group.every((piece) => copyOf(piece).getRotation().angle === 0);
    const needsSpace = withSpace && group.some((piece) => piece.type === 'question');
    if (isUpright && (group.length > 1 || needsSpace)) {
      await addJoinedPage(pdf, result, group, copyOf, needsSpace);
    } else {
      for (const piece of group) await addPiecePage(pdf, result, piece, copyOf(piece));
      if (needsSpace) result.addPage([A4.width, A4.height]);
    }
  }

  return result.save();
}


// เพิ่มหน้าที่มีชิ้นเดียว
async function addPiecePage(pdf, result, piece, copy) {
  // สร้างหน้าใหม่ที่ใช้เนื้อหาร่วมกับหน้าที่คัดลอกมา
  const node = copy.node.clone();
  const page = PDFLib.PDFPage.of(node, result.context.register(node), result);

  if (piece.box) {
    const area = await boxInPdf(pdf, piece.page, piece.box);
    page.setCropBox(area.x, area.y, area.width, area.height);
  }
  for (const cover of piece.covers || []) {
    page.drawRectangle({ ...await boxInPdf(pdf, piece.page, cover), color: colorInPdf(cover.color) });
  }
  result.addPage(page);
}


// เพิ่มหน้าที่เอาหลายชิ้นมาต่อกันจากบนลงล่าง
// needsSpace = true: ย่อให้พอดีกระดาษ A4 แล้วเหลือที่ว่างข้างล่างไว้เขียน
async function addJoinedPage(pdf, result, group, copyOf, needsSpace) {
  const wholePage = { x: 0, y: 0, width: 1, height: 1 };
  const areas = [];
  for (const piece of group) areas.push(await boxInPdf(pdf, piece.page, piece.box || wholePage));

  const width = Math.max(...areas.map((area) => area.width));
  const height = areas.reduce((sum, area) => sum + area.height, 0);
  const margin = needsSpace ? A4.margin : 0;
  const page = result.addPage(needsSpace ? [A4.width, A4.height] : [width, height]);
  const scale = needsSpace
    ? Math.min(1, (A4.width - margin * 2) / width, (A4.height - margin * 2) / height)
    : 1;

  let y = page.getHeight() - margin;  // PDF นับจากล่างขึ้นบน เลยเริ่มที่ขอบบนแล้วลบลงมา
  for (let i = 0; i < group.length; i++) {
    const area = areas[i];
    y -= area.height * scale;

    const picture = await result.embedPage(copyOf(group[i]), {
      left: area.x,
      bottom: area.y,
      right: area.x + area.width,
      top: area.y + area.height,
    });
    page.drawPage(picture, { x: margin, y: y, xScale: scale, yScale: scale });

    for (const cover of group[i].covers || []) {
      const place = await boxInPdf(pdf, group[i].page, cover);
      page.drawRectangle({
        x: margin + (place.x - area.x) * scale,
        y: y + (place.y - area.y) * scale,
        width: place.width * scale,
        height: place.height * scale,
        color: colorInPdf(cover.color),
      });
    }
  }

  // โจทย์ยาวจนเหลือที่น้อยกว่า 1 ใน 3 ของหน้า เพิ่มกระดาษเปล่าให้อีกหน้า
  if (needsSpace && y < A4.height / 3) result.addPage([A4.width, A4.height]);
}


// [แดง, เขียว, น้ำเงิน] แบบ 0 ถึง 255 เป็นสีของ pdf-lib
function colorInPdf(color) {
  const [red, green, blue] = color.map((value) => value / 255);
  return PDFLib.rgb(red, green, blue);
}


// แปลงกรอบแบบสัดส่วน (0 ถึง 1) เป็นตำแหน่งจริงใน PDF
// ต้องแปลงเพราะ PDF นับจากมุมล่างซ้าย ไม่ใช่บนซ้าย
async function boxInPdf(pdf, pageNumber, box) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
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
