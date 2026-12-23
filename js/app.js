// app.js
// ตัวหลักของเว็บ: รับการกดปุ่ม แล้วเปลี่ยนสิ่งที่เห็นบนจอ
//
// อ่านจากบนลงล่างได้เลย แบ่งเป็นส่วน ๆ ดังนี้
//   1. ข้อมูลที่เว็บจำอยู่ตอนนี้
//   2. ของใช้ร่วมกัน (เปลี่ยนจอ, แจ้งเตือน)
//   3. จอเปิดไฟล์
//   4. จอเลือกหน้า
//   5. จอฝึกทำ
//   6. จอโหลด PDF
//   7. เริ่มทำงาน
// (จอ "ตัดหลายข้อ" อยู่ใน cutting.js จอ "ทุกข้อ" อยู่ใน overview.js ส่วนวิธีหาโจทย์อัตโนมัติอยู่ใน auto-cut.js)


// ---------- 1. ข้อมูลที่เว็บจำอยู่ตอนนี้ ----------

let pdf = null;          // PDF ที่เปิดอยู่
let fileBytes = null;    // เนื้อไฟล์ PDF ต้นฉบับ
let fileName = '';       // ชื่อไฟล์
let fileParts = [];      // ไฟล์ไหนอยู่หน้าไหน [{ name, first: หน้าแรก, last: หน้าสุดท้าย }, ...]
let marks = [];          // แต่ละหน้าเป็นอะไร (ดูคำอธิบายใน problems.js)
let cuts = {};           // หน้าที่ตัดเป็นหลายข้อ (ดูคำอธิบายใน problems.js)
let skipped = [];        // id ของข้อที่ผู้ใช้ไม่เอา (เลือกในจอ "ทุกข้อ")
let currentProblem = 0;  // กำลังฝึกข้อที่เท่าไร (นับจาก 0)


// ---------- 2. ของใช้ร่วมกัน ----------

// เขียนสั้น ๆ แทน document.getElementById
function find(id) {
  return document.getElementById(id);
}

// โจทย์ที่จะฝึกทำหรือโหลด (ไม่รวมข้อที่ผู้ใช้ไม่เอา)
function chosenProblems() {
  return buildProblems(marks, cuts).filter((problem) => !skipped.includes(problem.id));
}

// เปลี่ยนจอ: name คือ 'start', 'select', 'cut', 'overview', 'practice' หรือ 'export'
function showScreen(name) {
  for (const screen of ['start', 'select', 'cut', 'overview', 'practice', 'export']) {
    find('screen-' + screen).hidden = (screen !== name);
  }
  for (const tab of ['select', 'overview', 'practice', 'export']) {
    find('tab-' + tab).classList.toggle('active', tab === name);
  }
  if (name === 'cut') find('tab-select').classList.add('active');
  find('tabs').hidden = (name === 'start');
  find('file-name').textContent = (name === 'start') ? '' : fileName;
  window.scrollTo(0, 0);
}

// แสดงข้อความด้านล่างจอ แล้วซ่อนเอง
let messageTimer = null;
function showMessage(text, time = MESSAGE_TIME) {
  find('message').textContent = text;
  find('message').hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { find('message').hidden = true; }, time);
}


// ถามก่อนลบ ได้ true ถ้าผู้ใช้กดปุ่มยืนยัน
function askToConfirm(question) {
  const dialog = find('confirm-dialog');
  find('confirm-text').textContent = question;
  dialog.returnValue = '';   // ล้างคำตอบเก่า
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}


// ---------- 3. จอเปิดไฟล์ ----------

// ผู้ใช้เลือกไฟล์ใหม่ (เลือกหลายไฟล์พร้อมกันได้) เปิดเสร็จแล้วตัดโจทย์ให้เลย
async function openNewFiles(files) {
  if (files.length === 0) return;
  showMessage('กำลังเปิดไฟล์', 60000);

  const joined = await readFiles(files);
  if (!joined) return;
  const opened = await openFile(joined.name, joined.bytes, { parts: joined.parts });
  if (!opened) return;

  await saveNewFile();
  await autoCutAll();
}

// อ่านไฟล์ที่เลือก ถ้ามีหลายไฟล์ให้รวมเป็นไฟล์เดียว ได้ { name, bytes, parts } หรือ null ถ้าเปิดไม่ได้
async function readFiles(files) {
  if (files.length === 1) return { name: files[0].name, bytes: await files[0].arrayBuffer() };

  // เรียงตามชื่อ บทที่ 2 จะได้มาก่อนบทที่ 10
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'th', { numeric: true }));
  const { bytes, parts, failed } = await joinPdfs(sorted);
  if (failed) {
    showMessage(`เปิดไฟล์ ${failed} ไม่ได้ ต้องเป็น PDF ที่ไม่ล็อกรหัสผ่าน เอาไฟล์นี้ออกแล้วลองใหม่`, 15000);
    return null;
  }
  const firstName = sorted[0].name.replace(/\.pdf$/i, '');
  return { name: `${firstName} และอีก ${sorted.length - 1} ไฟล์`, bytes: bytes, parts: parts };
}

async function saveNewFile() {
  try {
    await saveItem('file', { name: fileName, bytes: fileBytes, parts: fileParts });
    await saveItem('marks', marks);
    await saveItem('cuts', cuts);
    await saveItem('skipped', skipped);
  } catch (error) {
    console.error(error);
    showMessage('เปิดไฟล์ได้ แต่เบราว์เซอร์นี้จำไฟล์ไว้ให้ไม่ได้ ถ้าปิดหน้าเว็บต้องเลือกใหม่');
  }
}

// เปิดไฟล์และไปจอเลือกหน้า
// (saved = สิ่งที่จำไว้ { parts, marks, cuts, skipped } อันไหนไม่มีไม่ต้องใส่)
// ได้ true ถ้าเปิดสำเร็จ
async function openFile(name, bytes, saved) {
  showMessage('กำลังเปิดไฟล์');

  let newPdf;
  try {
    newPdf = await openPdf(bytes);
  } catch (error) {
    console.error(error);
    if (error.name === 'PasswordException') {
      showMessage('ไฟล์นี้ล็อกรหัสผ่านอยู่ ปลดล็อกก่อนแล้วลองใหม่');
    } else {
      showMessage('เปิดไฟล์นี้ไม่ได้ ถ้าเป็น PowerPoint ให้บันทึกเป็น PDF ก่อน');
    }
    return false;
  }

  pdf = newPdf;
  fileBytes = bytes;
  fileName = name;
  fileParts = saved.parts || [{ name: name, first: 1, last: pdf.numPages }];
  marks = saved.marks || new Array(pdf.numPages).fill('none');
  cuts = saved.cuts || {};
  skipped = saved.skipped || [];
  currentProblem = 0;

  // ถ้าไฟล์เก่ายังหาโจทย์ไม่เสร็จ ปุ่มจะกดไม่ได้ค้างอยู่
  find('auto-cut-all-button').disabled = false;
  find('auto-cut-button').disabled = false;

  find('message').hidden = true;
  createPageGrid();
  showScreen('select');
  return true;
}

// ถ้าเคยเปิดไฟล์ค้างไว้ ให้แสดงปุ่ม "ทำต่อ"
async function showResumeButton() {
  try {
    const savedFile = await loadItem('file');
    if (!savedFile) return;

    find('resume-button').textContent = 'ทำต่อ: ' + savedFile.name;
    find('resume-button').hidden = false;
  } catch (error) {
    console.error(error);  // เบราว์เซอร์ไม่ให้เก็บข้อมูล ก็แค่ไม่มีปุ่มทำต่อ
  }
}

async function resumeFile() {
  const savedFile = await loadItem('file');
  await openFile(savedFile.name, savedFile.bytes, {
    parts: savedFile.parts,
    marks: await loadItem('marks'),
    cuts: await loadItem('cuts'),
    skipped: await loadItem('skipped'),
  });
}


// ---------- 4. จอเลือกหน้า ----------

// วาดหน้าสไลด์เฉพาะตอนที่เลื่อนมาใกล้ถึง ไฟล์หลายร้อยหน้าจะได้ไม่ค้าง
const pageWatcher = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;

    pageWatcher.unobserve(entry.target);
    const pageNumber = Number(entry.target.dataset.page);
    const canvas = entry.target.querySelector('canvas');
    drawPiece(pdf, { page: pageNumber, box: null }, canvas, SMALL_PAGE_WIDTH).catch(console.error);
  }
}, { rootMargin: '600px' });

// สร้างหน้าสไลด์ทุกหน้า แต่ละหน้ามีปุ่มรูปสไลด์ กับปุ่ม "ตัดหลายข้อ"
function createPageGrid() {
  pageWatcher.disconnect();
  find('page-grid').innerHTML = '';

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    // เปิดหลายไฟล์ ให้มีชื่อไฟล์คั่นก่อนหน้าแรกของแต่ละไฟล์
    const part = fileParts.find((item) => item.first === pageNumber);
    if (part && fileParts.length > 1) find('page-grid').append(createFileHeading(part));

    const item = document.createElement('div');
    item.className = 'page-item';
    item.dataset.page = pageNumber;
    item.innerHTML = `
      <button class="page" type="button">
        <span class="flag"></span>
        <canvas width="480" height="270"></canvas>
        <span class="small-frames"></span>
        <span class="page-number">${pageNumber}</span>
      </button>
      <button class="cut-button" type="button" aria-label="ตัดหลายข้อ หน้า ${pageNumber}">ตัดหลายข้อ</button>
    `;
    item.querySelector('.page').addEventListener('click', () => clickPage(pageNumber));
    item.querySelector('.cut-button').addEventListener('click', () => openCutScreen(pageNumber));

    find('page-grid').append(item);
    pageWatcher.observe(item);
  }

  updateSelectScreen();
}

function createFileHeading(part) {
  const heading = document.createElement('h2');
  heading.className = 'file-heading';
  heading.textContent = part.name;
  return heading;
}

function clickPage(pageNumber) {
  // หน้าที่ตัดไว้แล้ว กดเพื่อเข้าไปแก้กรอบ
  if (isCut(cuts, pageNumber)) {
    openCutScreen(pageNumber);
    return;
  }
  marks[pageNumber - 1] = nextMark(marks[pageNumber - 1]);
  marksChanged();
}

// เรียกทุกครั้งที่ marks หรือ cuts เปลี่ยน: อัปเดตจอและบันทึก
function marksChanged() {
  currentProblem = 0;
  updateSelectScreen();
  saveItem('marks', marks).catch(console.error);
  saveItem('cuts', cuts).catch(console.error);
  saveItem('skipped', skipped).catch(console.error);
}

// อัปเดตป้ายบนทุกหน้า และบรรทัดสรุปด้านล่าง
function updateSelectScreen() {
  const allPieces = numberPieces(marks, cuts);

  for (const item of find('page-grid').querySelectorAll('.page-item')) {
    const pageNumber = Number(item.dataset.page);
    const pieces = allPieces.filter((piece) => piece.page === pageNumber);
    updatePageItem(item, pageNumber, pieces);
  }

  const problems = chosenProblems();
  const hasProblems = problems.length > 0;
  find('summary-text').textContent = hasProblems ? describe(problems) : 'ยังไม่ได้เลือกโจทย์';
  find('tab-overview').disabled = buildProblems(marks, cuts).length === 0;
  find('start-practice-button').disabled = !hasProblems;
  find('tab-practice').disabled = !hasProblems;
  find('tab-export').disabled = !hasProblems;
}

// อัปเดตหน้าเดียว (pieces = ชิ้นที่อยู่ในหน้านี้)
function updatePageItem(item, pageNumber, pieces) {
  const button = item.querySelector('.page');
  const cut = isCut(cuts, pageNumber);
  const mark = cut ? 'cut' : marks[pageNumber - 1];

  let label = '';
  if (cut) label = `ตัดไว้ ${pieces.length} ชิ้น`;
  if (!cut && pieces.length > 0) label = pieceLabel(pieces[0]);

  button.className = 'page ' + mark;
  button.querySelector('.flag').textContent = label;
  button.setAttribute('aria-label', `หน้า ${pageNumber} ${label || 'ยังไม่ได้เลือก'}`);
  item.querySelector('.cut-button').textContent = cut ? 'แก้กรอบ' : 'ตัดหลายข้อ';

  // กรอบเล็ก ๆ พร้อมเลขข้อบนรูปสไลด์
  const frames = button.querySelector('.small-frames');
  frames.innerHTML = '';
  if (cut) {
    for (const piece of pieces) {
      const frame = createFrame(piece);
      frame.classList.toggle('small', piece.box.width < 0.25);
      frame.classList.toggle('skipped', skipped.includes(piece.id) || skipped.includes(piece.target));
      frame.textContent = piece.number || '?';
      frames.append(frame);
    }
  }
}

// เช่น "โจทย์ 5 ข้อ มีเฉลย 3 ข้อ" หรือ "โจทย์ 5 ข้อ"
function describe(problems) {
  const withAnswer = problems.filter((problem) => problem.answers.length > 0);
  const answerText = withAnswer.length > 0 ? ` มีเฉลย ${withAnswer.length} ข้อ` : '';
  return `โจทย์ ${problems.length} ข้อ${answerText}`;
}

// ปุ่ม "ช่วยเลือกให้": หาจากคำใน settings.js เติมเฉพาะหน้าที่ยังไม่ได้เลือก
async function guessPages() {
  const button = find('guess-button');
  const openedPdf = pdf;
  let found = 0;
  button.disabled = true;
  showMessage('กำลังอ่านสไลด์');

  try {
    const guesses = [];
    for (let pageNumber = 1; pageNumber <= openedPdf.numPages; pageNumber++) {
      guesses.push(guessMark(await readPageText(openedPdf, pageNumber)));
    }
    if (pdf !== openedPdf) return;  // ผู้ใช้เปลี่ยนไฟล์ระหว่างรอ

    for (let i = 0; i < marks.length; i++) {
      const untouched = marks[i] === 'none' && !isCut(cuts, i + 1);
      if (untouched && guesses[i] !== 'none') {
        marks[i] = guesses[i];
        found++;
      }
    }
    marksChanged();

    if (found > 0) {
      showMessage(`เลือกเพิ่มให้ ${found} หน้า ลองไล่ดูอีกที หน้าไหนผิดกดเปลี่ยนได้`);
    } else {
      showMessage('ไม่เจอหน้าเพิ่ม ถ้าสไลด์เป็นรูปสแกน ต้องกดเลือกเอง');
    }
  } catch (error) {
    console.error(error);
    showMessage('อ่านตัวหนังสือในไฟล์นี้ไม่ได้ ต้องกดเลือกเอง');
  } finally {
    button.disabled = false;
  }
}

async function clearMarks() {
  if (listPieces(marks, cuts).length === 0) return;
  if (!await askToConfirm('ล้างหน้าที่เลือกและกรอบที่ตัดไว้ทั้งหมด?')) return;
  marks.fill('none');
  cuts = {};
  skipped = [];
  marksChanged();
}


// ---------- 5. จอฝึกทำ ----------

async function showProblem() {
  const problems = chosenProblems();
  const problem = problems[currentProblem];
  const hasAnswer = problem.answers.length > 0;

  showScreen('practice');
  find('practice-title').textContent = `ข้อ ${currentProblem + 1} จาก ${problems.length}`;
  find('previous-button').disabled = (currentProblem === 0);
  find('next-button').disabled = (currentProblem === problems.length - 1);

  // ปิดเฉลยไว้ก่อนทุกครั้งที่เปลี่ยนข้อ
  find('show-answer-button').hidden = !hasAnswer;
  const anyAnswer = problems.some((item) => item.answers.length > 0);
  find('no-answer').hidden = hasAnswer || !anyAnswer;  // ทั้งไฟล์ไม่มีเฉลย ไม่ต้องบอกทุกข้อ
  find('answers').hidden = true;
  find('answers').innerHTML = '';

  // ใช้ canvas ใหม่ทุกข้อ กันภาพซ้อนกันตอนกดเปลี่ยนข้อเร็ว ๆ
  find('questions').innerHTML = '';
  await drawPieces(problem.questions, find('questions'), 'โจทย์ข้อ ' + (currentProblem + 1));
}

async function showAnswer() {
  const problem = chosenProblems()[currentProblem];
  find('show-answer-button').hidden = true;
  find('answers').hidden = false;
  await drawPieces(problem.answers, find('answers'), 'เฉลยข้อ ' + (currentProblem + 1));
}

// วาดทุกชิ้นต่อกันลงในกล่อง (สร้าง canvas ให้ครบก่อน แล้วค่อยวาดทีละชิ้น)
async function drawPieces(pieces, container, label) {
  const canvases = pieces.map(() => createSlideCanvas(label));
  container.append(...canvases);
  for (let i = 0; i < pieces.length; i++) {
    await drawLargePiece(pieces[i], canvases[i]);
  }
}

// วาดรูปใหญ่ ชิ้นที่แคบจะไม่ขยายจนเต็มจอ ตัวหนังสือจะได้ไม่ใหญ่เกินไป
function drawLargePiece(piece, canvas) {
  const pieceWidth = piece.box ? piece.box.width : 1;
  const share = Math.min(1, pieceWidth * 1.5);  // 1 = เต็มความกว้าง
  canvas.style.width = share * 100 + '%';
  return drawPiece(pdf, piece, canvas, LARGE_PAGE_WIDTH * share);
}

function createSlideCanvas(label) {
  const canvas = document.createElement('canvas');
  canvas.className = 'slide';
  canvas.width = 1600;
  canvas.height = 900;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  return canvas;
}

// step = 1 ไปข้อถัดไป, step = -1 ย้อนกลับ
function moveProblem(step) {
  const target = currentProblem + step;
  if (target < 0 || target >= chosenProblems().length) return;
  currentProblem = target;
  showProblem();
}

// ปุ่มลูกศรซ้ายขวาบนคีย์บอร์ด ใช้เปลี่ยนข้อได้
function handleKey(event) {
  if (find('screen-practice').hidden) return;
  if (event.key === 'ArrowRight') moveProblem(1);
  if (event.key === 'ArrowLeft') moveProblem(-1);
}


// ---------- 6. จอโหลด PDF ----------

function showExport() {
  find('export-summary').textContent = describe(chosenProblems());
  showScreen('export');
}

async function exportPdf() {
  const button = find('download-button');
  const exportType = document.querySelector('input[name="export-type"]:checked').value;
  const groups = piecesForExport(chosenProblems(), exportType);
  const withSpace = find('writing-space').checked;
  button.disabled = true;

  try {
    const newBytes = await createPdf(pdf, fileBytes, groups, withSpace);
    const saved = await downloadPdf(newBytes, fileName.replace(/\.pdf$/i, '') + '-โจทย์.pdf');
    showMessage(saved ? 'โหลดแล้ว' : 'ยังไม่ได้บันทึกไฟล์ กดโหลดอีกครั้งได้');
  } catch (error) {
    console.error(error);
    showMessage('ไฟล์นี้ถูกป้องกันไว้ สร้าง PDF ใหม่ไม่ได้ แต่ยังฝึกทำในเว็บได้');
  } finally {
    button.disabled = false;
  }
}


// ---------- 7. เริ่มทำงาน ----------

// จอเปิดไฟล์
find('file-input').addEventListener('change', (event) => {
  openNewFiles([...event.target.files]);
  event.target.value = '';  // เพื่อให้เลือกไฟล์เดิมซ้ำได้
});
find('resume-button').addEventListener('click', resumeFile);
find('logo-button').addEventListener('click', () => {
  showScreen('start');
  showResumeButton();
});

// ลากไฟล์มาวาง (วางตรงไหนของหน้าก็ได้)
document.addEventListener('dragover', (event) => {
  event.preventDefault();
  find('drop-area').classList.add('dragging');
});
document.addEventListener('dragleave', () => {
  find('drop-area').classList.remove('dragging');
});
document.addEventListener('drop', (event) => {
  event.preventDefault();
  find('drop-area').classList.remove('dragging');
  if (!find('screen-start').hidden) openNewFiles([...event.dataTransfer.files]);
});

// แถบบน
find('tab-select').addEventListener('click', () => showScreen('select'));
find('tab-overview').addEventListener('click', showOverview);
find('tab-practice').addEventListener('click', showProblem);
find('tab-export').addEventListener('click', showExport);

// จอเลือกหน้า
find('auto-cut-all-button').addEventListener('click', autoCutAll);
find('guess-button').addEventListener('click', guessPages);
find('clear-button').addEventListener('click', clearMarks);
find('start-practice-button').addEventListener('click', showProblem);

// จอตัดหลายข้อ
find('cut-done-button').addEventListener('click', closeCutScreen);
find('auto-cut-button').addEventListener('click', autoCutPage);
find('clear-cut-button').addEventListener('click', clearCuts);
find('cut-stage').addEventListener('pointerdown', startDrag);
find('cut-stage').addEventListener('pointermove', moveDrag);
find('cut-stage').addEventListener('pointerup', endDrag);
find('cut-stage').addEventListener('pointercancel', cancelDrag);
find('cut-stage').addEventListener('touchmove', stopFlick, { passive: false });

// จอทุกข้อ
find('overview-practice-button').addEventListener('click', showProblem);
find('overview-export-button').addEventListener('click', showExport);

// จอฝึกทำ
find('previous-button').addEventListener('click', () => moveProblem(-1));
find('next-button').addEventListener('click', () => moveProblem(1));
find('show-answer-button').addEventListener('click', showAnswer);
document.addEventListener('keydown', handleKey);

// จอโหลด PDF
find('download-button').addEventListener('click', exportPdf);

showScreen('start');
showResumeButton();
