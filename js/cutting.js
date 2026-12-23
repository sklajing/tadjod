// cutting.js
// จอ "ตัดหลายข้อ": ลากกรอบบนสไลด์เพื่อตัดหน้าเดียวออกเป็นหลายชิ้น
// (ข้อมูล cuts หน้าตาเป็นอย่างไร ดูคำอธิบายด้านบนของ problems.js)

let cutPageNumber = 1;   // กำลังตัดหน้าไหน
let dragStart = null;    // จุดที่เริ่มลาก (null = ไม่ได้ลากอยู่)


// เปิดจอตัดของหน้าที่ต้องการ
function openCutScreen(pageNumber) {
  cutPageNumber = pageNumber;
  dragStart = null;
  find('cut-draft').hidden = true;
  find('cut-title').textContent = 'ตัดหน้า ' + pageNumber;

  // เริ่มที่ "เฉลย" ให้เลย ถ้าหน้านี้เคยเลือกเป็นเฉลยไว้
  const firstType = marks[pageNumber - 1] === 'answer' ? 'answer' : 'question';
  document.querySelector(`input[name="cut-type"][value="${firstType}"]`).checked = true;

  const canvas = createSlideCanvas('สไลด์หน้า ' + pageNumber);
  canvas.id = 'cut-canvas';
  find('cut-canvas').replaceWith(canvas);
  drawPiece(pdf, { page: pageNumber, box: null }, canvas, LARGE_PAGE_WIDTH).catch(console.error);

  updateCutScreen();
  showScreen('cut');
}


// กลับไปจอเลือกหน้า โดยเลื่อนไปตรงหน้าที่เพิ่งตัด
function closeCutScreen() {
  showScreen('select');
  find('page-grid').children[cutPageNumber - 1].scrollIntoView({ block: 'center' });
}


// วาดกรอบทุกชิ้นของหน้านี้ใหม่
function updateCutScreen() {
  const allPieces = numberPieces(marks, cuts);
  const questionCount = allPieces.filter((piece) => piece.type === 'question').length;
  const pieces = allPieces.filter((piece) => piece.page === cutPageNumber && piece.box);

  find('cut-frames').innerHTML = '';
  for (const piece of pieces) {
    const frame = createFrame(piece);
    frame.append(createFrameLabel(piece, questionCount));
    find('cut-frames').append(frame);
  }

  find('auto-cut-button').disabled = pieces.length > 0;
  find('clear-cut-button').disabled = pieces.length === 0;
}


// กรอบสี่เหลี่ยม 1 ชิ้น (ใช้ทั้งในจอนี้และบนรูปเล็กในจอเลือกหน้า)
function createFrame(piece) {
  const frame = document.createElement('div');
  frame.className = 'frame ' + piece.type;
  placeFrame(frame, piece.box);
  return frame;
}

function placeFrame(frame, box) {
  frame.style.left = box.x * 100 + '%';
  frame.style.top = box.y * 100 + '%';
  frame.style.width = box.width * 100 + '%';
  frame.style.height = box.height * 100 + '%';
}


// ป้ายบนกรอบ: บอกเลขข้อ และมีปุ่มลบ
function createFrameLabel(piece, questionCount) {
  const label = document.createElement('div');
  label.className = 'frame-label';

  if (piece.type === 'answer' && questionCount > 0) {
    label.append('เฉลยข้อ ', createAnswerChooser(piece, questionCount));
  } else {
    label.append(pieceLabel(piece));
  }

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.textContent = 'ลบ';
  deleteButton.setAttribute('aria-label', 'ลบกรอบ ' + pieceLabel(piece));
  deleteButton.addEventListener('click', () => deleteCut(piece.id));
  label.append(deleteButton);

  return label;
}


// ช่องเลือกว่าเฉลยชิ้นนี้เป็นของข้อไหน
function createAnswerChooser(piece, questionCount) {
  const chooser = document.createElement('select');
  chooser.setAttribute('aria-label', 'เป็นเฉลยของข้อไหน');

  if (piece.number === 0) chooser.add(new Option('?', 0));
  for (let number = 1; number <= questionCount; number++) {
    chooser.add(new Option(number, number));
  }
  chooser.value = piece.number;

  chooser.addEventListener('change', () => {
    chooseAnswerOwner(piece.id, Number(chooser.value));
  });
  return chooser;
}


// ให้เฉลยชิ้นนี้เป็นของข้อที่เลือก
function chooseAnswerOwner(answerId, problemNumber) {
  const pieces = numberPieces(marks, cuts);
  const questions = pieces.filter((piece) => piece.type === 'question');

  // จำคู่ปัจจุบันของเฉลยทุกชิ้นในหน้านี้ไว้ด้วย ชิ้นอื่นจะได้ไม่ขยับตาม
  for (const cut of cuts[cutPageNumber]) {
    if (cut.type !== 'answer') continue;

    const piece = pieces.find((item) => item.id === cut.id);
    const number = (cut.id === answerId) ? problemNumber : piece.number;
    if (number > 0) cut.target = questions[number - 1].id;
  }
  cutsChanged();
}


// ---------- เพิ่มและลบชิ้น ----------

function addCut(pageNumber, type, box) {
  const cut = {
    id: Date.now() + '-' + Math.random(),
    type: type,
    box: box,
  };
  if (!cuts[pageNumber]) cuts[pageNumber] = [];
  cuts[pageNumber].push(cut);
  return cut;
}

function deleteCut(id) {
  cuts[cutPageNumber] = cuts[cutPageNumber].filter((cut) => cut.id !== id);
  cutsChanged();
}

async function clearCuts() {
  if (!await askToConfirm('ลบกรอบทั้งหมดในหน้านี้?')) return;
  cuts[cutPageNumber] = [];
  cutsChanged();
}

function cutsChanged() {
  marksChanged();     // อยู่ใน app.js: อัปเดตจอเลือกหน้าและบันทึก
  updateCutScreen();
}

function selectedCutType() {
  return document.querySelector('input[name="cut-type"]:checked').value;
}


// ---------- ลากกรอบด้วยเมาส์หรือนิ้ว ----------

// ตำแหน่งเมาส์บนสไลด์ เป็นสัดส่วน 0 ถึง 1
function pointOnSlide(event) {
  const slide = find('cut-stage').getBoundingClientRect();
  const x = (event.clientX - slide.left) / slide.width;
  const y = (event.clientY - slide.top) / slide.height;
  return {
    x: Math.min(Math.max(x, 0), 1),   // ไม่ให้เลยขอบสไลด์
    y: Math.min(Math.max(y, 0), 1),
  };
}

// สร้างกรอบจากจุด 2 จุด (ลากจากมุมไหนก็ได้)
function boxFromPoints(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function startDrag(event) {
  if (event.button !== 0 || !event.isPrimary) return;  // เฉพาะเมาส์ซ้าย หรือนิ้วแรก
  if (event.target.closest('.frame-label')) return;    // กดป้าย ไม่ใช่การลาก

  event.preventDefault();
  find('cut-stage').setPointerCapture(event.pointerId);
  dragStart = pointOnSlide(event);
}

function moveDrag(event) {
  if (!dragStart || !event.isPrimary) return;

  const draft = find('cut-draft');
  draft.className = 'frame ' + selectedCutType();
  placeFrame(draft, boxFromPoints(dragStart, pointOnSlide(event)));
  draft.hidden = false;
}

function endDrag(event) {
  if (!dragStart || !event.isPrimary) return;

  const box = boxFromPoints(dragStart, pointOnSlide(event));
  cancelDrag();

  // กรอบเล็กมากน่าจะเป็นการกดพลาด ไม่ต้องสร้าง
  if (box.width < SMALLEST_CUT || box.height < SMALLEST_CUT) return;

  addCut(cutPageNumber, selectedCutType(), box);
  cutsChanged();
}

function cancelDrag() {
  dragStart = null;
  find('cut-draft').hidden = true;
}


// บนมือถือ ถ้าลากเร็วแบบสะบัดนิ้ว เบราว์เซอร์จะนึกว่ากำลังเลื่อนจอ
// แล้วกลืนการแตะครั้งถัดไป ต้องบอกว่าไม่ใช่การเลื่อน
function stopFlick(event) {
  if (dragStart) event.preventDefault();
}


// ---------- หาเลขข้อ แล้วคิดกรอบให้ (ใช้ทั้ง 2 ปุ่มด้านล่าง) ----------

// หาบรรทัดที่ขึ้นต้นด้วยเลขข้อ
// ได้ผลแบบนี้: [ { number: 1, top: 0.2 }, { number: 2, top: 0.5 }, ... ]
function findProblemStarts(lines) {
  const starts = [];
  for (const line of lines) {
    const number = readProblemNumber(line.text);
    if (number === null) continue;

    // เก็บเฉพาะเลขที่เรียงต่อกัน เช่น 1, 2, 3 จะได้ไม่หลงไปเอาเลขอื่นในโจทย์
    const previous = starts[starts.length - 1];
    if (previous && number !== previous.number + 1) continue;
    starts.push({ number: number, top: line.top });
  }
  return starts;
}

// กรอบของข้อที่ index: ตั้งแต่เลขข้อนี้ ถึงก่อนเลขข้อถัดไป
function boxOfProblem(starts, index) {
  if (starts.length === 1) return { x: 0, y: 0, width: 1, height: 1 };  // มีข้อเดียว ใช้ทั้งหน้า

  const top = starts[index].top;
  const isLast = (index === starts.length - 1);
  const bottom = isLast ? 1 : starts[index + 1].top;
  return { x: 0, y: top, width: 1, height: bottom - top };
}


// ---------- ปุ่ม "ช่วยตัดให้" (ตัดเฉพาะหน้าที่เปิดอยู่) ----------

async function autoCut() {
  const pageNumber = cutPageNumber;
  const lines = await readPageLines(pdf, pageNumber);
  if (pageNumber !== cutPageNumber || isCut(cuts, pageNumber)) return;

  const starts = findProblemStarts(lines);
  if (starts.length < 2) {
    showMessage('ไม่เจอเลขข้อที่เรียงกันในหน้านี้ ลากกรอบเองได้เลย');
    return;
  }

  starts.forEach((start, index) => {
    addCut(pageNumber, selectedCutType(), boxOfProblem(starts, index));
  });
  cutsChanged();
  showMessage(`ตัดให้ ${starts.length} ข้อ กรอบไหนไม่ตรง กดลบแล้วลากใหม่ได้`);
}


// ---------- ปุ่ม "ตัดอัตโนมัติ" (ตัดทั้งไฟล์) ----------

async function autoCutAll() {
  const button = find('auto-cut-all-button');
  const openedPdf = pdf;
  button.disabled = true;

  try {
    // อ่านให้ครบทุกหน้าก่อน แล้วค่อยตัดทีเดียว
    const pages = [];
    for (let pageNumber = 1; pageNumber <= openedPdf.numPages; pageNumber++) {
      showMessage(`กำลังอ่านหน้า ${pageNumber} จาก ${openedPdf.numPages}`);
      const lines = await readPageLines(openedPdf, pageNumber);
      if (pdf !== openedPdf) return;  // ผู้ใช้เปลี่ยนไฟล์ระหว่างรอ
      pages.push({
        text: lines.map((line) => line.text).join(' '),
        starts: findProblemStarts(lines),
      });
    }

    const before = listPieces(marks, cuts).length;
    const cutPages = cutAllPages(pages, choosePageTypes(pages));
    const changed = cutPages > 0 || listPieces(marks, cuts).length !== before;
    if (!changed) {
      showMessage('ไม่เจอข้อที่จะตัดเพิ่ม ถ้าสไลด์เป็นรูปสแกน ต้องกด "ตัดหลายข้อ" แล้วลากกรอบเอง');
      return;
    }

    marksChanged();
    if (!find('screen-cut').hidden) updateCutScreen();  // เผื่อผู้ใช้เปิดจอตัดไว้ระหว่างรอ
    showMessage(`ได้${describe(buildProblems(marks, cuts))} ข้อไหนไม่ตรง กด "แก้กรอบ" ใต้หน้านั้น`);
  } catch (error) {
    console.error(error);
    showMessage('อ่านตัวหนังสือในไฟล์นี้ไม่ได้ ต้องเลือกหน้าและลากกรอบเอง');
  } finally {
    button.disabled = false;
  }
}


// เลือกว่าแต่ละหน้าเป็นโจทย์ เฉลย หรือไม่ใช่ทั้งคู่
function choosePageTypes(pages) {
  // ถ้าผู้ใช้เลือกไว้แล้วให้เชื่อผู้ใช้ ถ้ายังไม่ได้เลือกให้เดาจากคำใน settings.js
  const types = pages.map((page, i) => (marks[i] !== 'none' ? marks[i] : guessMark(page.text)));

  // ทั้งไฟล์ไม่มีคำบอกเลย (เช่น ใบงานที่มีแต่เลขข้อ) ให้ทุกหน้าที่มีเลขข้อเป็นโจทย์
  if (types.every((type) => type === 'none')) {
    return pages.map((page) => (page.starts.length > 0 ? 'question' : 'none'));
  }

  // หน้าที่ไม่มีคำบอก แต่เลขข้อต่อจากหน้าก่อน ให้เป็นชนิดเดียวกับหน้าก่อน
  // เช่น หน้าก่อนจบที่ข้อ 3 แล้วหน้านี้เริ่มที่ข้อ 4
  for (let i = 1; i < pages.length; i++) {
    const previousStarts = pages[i - 1].starts;
    if (types[i] !== 'none' || previousStarts.length === 0 || pages[i].starts.length === 0) continue;

    const lastNumber = previousStarts[previousStarts.length - 1].number;
    if (pages[i].starts[0].number === lastNumber + 1) types[i] = types[i - 1];
  }
  return types;
}


// ตัดทุกหน้าที่เป็นโจทย์หรือเฉลย คืนจำนวนหน้าที่ตัด
function cutAllPages(pages, types) {
  let cutPages = 0;
  let questionIds = {};  // questionIds[3] = id ของโจทย์ข้อ 3 ล่าสุด ใช้จับคู่กับเฉลยข้อ 3

  pages.forEach(({ starts }, i) => {
    const pageNumber = i + 1;
    const type = types[i];

    // หน้าที่ผู้ใช้ตัดไว้เองแล้ว ไม่ไปยุ่ง
    if (isCut(cuts, pageNumber)) {
      questionIds = {};  // ไม่รู้ว่ากรอบพวกนั้นคือข้อเลขอะไร เลิกจับคู่ข้ามหน้านี้
      return;
    }
    if (type === 'none') return;

    // ไม่มีเลขข้อ ใช้ทั้งหน้าเป็น 1 ข้อ
    if (starts.length === 0) {
      marks[i] = type;
      return;
    }

    // เริ่มนับข้อ 1 ใหม่ แปลว่าเป็นโจทย์ชุดใหม่
    if (type === 'question' && starts[0].number === 1) questionIds = {};

    starts.forEach((start, index) => {
      const cut = addCut(pageNumber, type, boxOfProblem(starts, index));
      if (type === 'question') questionIds[start.number] = cut.id;
      if (type === 'answer' && questionIds[start.number]) cut.target = questionIds[start.number];
    });
    cutPages++;
  });

  return cutPages;
}
