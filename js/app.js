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


// ---------- 1. ข้อมูลที่เว็บจำอยู่ตอนนี้ ----------

let pdf = null;          // PDF ที่เปิดอยู่
let fileBytes = null;    // เนื้อไฟล์ PDF ต้นฉบับ
let fileName = '';       // ชื่อไฟล์
let marks = [];          // แต่ละหน้าเป็นอะไร (ดูคำอธิบายใน problems.js)
let currentProblem = 0;  // กำลังฝึกข้อที่เท่าไร (นับจาก 0)


// ---------- 2. ของใช้ร่วมกัน ----------

// เขียนสั้น ๆ แทน document.getElementById
function find(id) {
  return document.getElementById(id);
}

// เปลี่ยนจอ: name คือ 'start', 'select', 'practice' หรือ 'export'
function showScreen(name) {
  for (const screen of ['start', 'select', 'practice', 'export']) {
    find('screen-' + screen).hidden = (screen !== name);
  }
  for (const tab of ['select', 'practice', 'export']) {
    find('tab-' + tab).classList.toggle('active', tab === name);
  }
  find('tabs').hidden = (name === 'start');
  find('file-name').textContent = (name === 'start') ? '' : fileName;
  window.scrollTo(0, 0);
}

// แสดงข้อความด้านล่างจอ แล้วซ่อนเอง
let messageTimer = null;
function showMessage(text) {
  find('message').textContent = text;
  find('message').hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { find('message').hidden = true; }, MESSAGE_TIME);
}


// ---------- 3. จอเปิดไฟล์ ----------

// ผู้ใช้เลือกไฟล์ใหม่
async function openNewFile(file) {
  if (!file) return;

  const bytes = await file.arrayBuffer();
  const opened = await openFile(file.name, bytes, null);
  if (!opened) return;

  try {
    await saveItem('file', { name: fileName, bytes: fileBytes });
    await saveItem('marks', marks);
  } catch (error) {
    console.error(error);
    showMessage('เปิดไฟล์ได้ แต่เบราว์เซอร์นี้จำไฟล์ไว้ให้ไม่ได้ ถ้าปิดหน้าเว็บต้องเลือกใหม่');
  }
}

// เปิดไฟล์และไปจอเลือกหน้า (savedMarks = หน้าที่เคยเลือกไว้ ถ้าไม่มีใส่ null)
// ได้ true ถ้าเปิดสำเร็จ
async function openFile(name, bytes, savedMarks) {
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
  marks = savedMarks || new Array(pdf.numPages).fill('none');
  currentProblem = 0;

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
  const savedMarks = await loadItem('marks');
  await openFile(savedFile.name, savedFile.bytes, savedMarks);
}


// ---------- 4. จอเลือกหน้า ----------

// วาดหน้าสไลด์เฉพาะตอนที่เลื่อนมาใกล้ถึง ไฟล์หลายร้อยหน้าจะได้ไม่ค้าง
const pageWatcher = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;

    pageWatcher.unobserve(entry.target);
    const pageNumber = Number(entry.target.dataset.page);
    const canvas = entry.target.querySelector('canvas');
    drawPage(pdf, pageNumber, canvas, SMALL_PAGE_WIDTH).catch(console.error);
  }
}, { rootMargin: '600px' });

// สร้างปุ่มของทุกหน้า
function createPageGrid() {
  pageWatcher.disconnect();
  find('page-grid').innerHTML = '';

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page';
    button.dataset.page = pageNumber;
    button.innerHTML = `
      <span class="flag"></span>
      <canvas width="480" height="270"></canvas>
      <span class="page-number">${pageNumber}</span>
    `;
    button.addEventListener('click', () => clickPage(pageNumber));

    find('page-grid').append(button);
    pageWatcher.observe(button);
  }

  updateSelectScreen();
}

function clickPage(pageNumber) {
  marks[pageNumber - 1] = nextMark(marks[pageNumber - 1]);
  marksChanged();
}

// เรียกทุกครั้งที่ marks เปลี่ยน: อัปเดตจอและบันทึก
function marksChanged() {
  currentProblem = 0;
  updateSelectScreen();
  saveItem('marks', marks).catch(console.error);
}

// อัปเดตป้ายบนทุกหน้า และบรรทัดสรุปด้านล่าง
function updateSelectScreen() {
  let problemNumber = 0;

  for (const button of find('page-grid').children) {
    const pageNumber = Number(button.dataset.page);
    const mark = marks[pageNumber - 1];
    let label = '';

    if (mark === 'question') {
      problemNumber++;
      label = 'โจทย์ข้อ ' + problemNumber;
    }
    if (mark === 'answer') {
      label = problemNumber > 0 ? 'เฉลยข้อ ' + problemNumber : 'เฉลย ยังไม่มีโจทย์ก่อนหน้า';
    }

    button.classList.toggle('question', mark === 'question');
    button.classList.toggle('answer', mark === 'answer');
    button.querySelector('.flag').textContent = label;
    button.setAttribute('aria-label', `หน้า ${pageNumber} ${label || 'ยังไม่ได้เลือก'}`);
  }

  const problems = buildProblems(marks);
  const hasProblems = problems.length > 0;
  find('summary-text').textContent = hasProblems ? describe(problems) : 'ยังไม่ได้เลือกโจทย์';
  find('start-practice-button').disabled = !hasProblems;
  find('tab-practice').disabled = !hasProblems;
  find('tab-export').disabled = !hasProblems;
}

// เช่น "โจทย์ 5 ข้อ มีเฉลย 3 ข้อ"
function describe(problems) {
  const withAnswer = problems.filter((problem) => problem.answerPages.length > 0);
  return `โจทย์ ${problems.length} ข้อ มีเฉลย ${withAnswer.length} ข้อ`;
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
      if (marks[i] === 'none' && guesses[i] !== 'none') {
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

function clearMarks() {
  if (!marks.some((mark) => mark !== 'none')) return;
  if (!confirm('ล้างหน้าที่เลือกไว้ทั้งหมด?')) return;
  marks.fill('none');
  marksChanged();
}


// ---------- 5. จอฝึกทำ ----------

async function showProblem() {
  const problems = buildProblems(marks);
  const problem = problems[currentProblem];
  const hasAnswer = problem.answerPages.length > 0;

  showScreen('practice');
  find('practice-title').textContent = `ข้อ ${currentProblem + 1} จาก ${problems.length}`;
  find('previous-button').disabled = (currentProblem === 0);
  find('next-button').disabled = (currentProblem === problems.length - 1);

  // ปิดเฉลยไว้ก่อนทุกครั้งที่เปลี่ยนข้อ
  find('show-answer-button').hidden = !hasAnswer;
  find('no-answer').hidden = hasAnswer;
  find('answers').hidden = true;
  find('answers').innerHTML = '';

  // ใช้ canvas ใหม่ทุกข้อ กันภาพซ้อนกันตอนกดเปลี่ยนข้อเร็ว ๆ
  const canvas = createSlideCanvas('โจทย์ข้อ ' + (currentProblem + 1));
  canvas.id = 'question-canvas';
  find('question-canvas').replaceWith(canvas);
  await drawPage(pdf, problem.questionPage, canvas, LARGE_PAGE_WIDTH);
}

async function showAnswer() {
  const problem = buildProblems(marks)[currentProblem];
  const answers = find('answers');

  find('show-answer-button').hidden = true;
  answers.hidden = false;

  // สร้างทุกหน้าให้ครบก่อน แล้วค่อยวาดทีละหน้า
  const canvases = problem.answerPages.map(() => {
    const canvas = createSlideCanvas('เฉลยข้อ ' + (currentProblem + 1));
    answers.append(canvas);
    return canvas;
  });
  for (let i = 0; i < canvases.length; i++) {
    await drawPage(pdf, problem.answerPages[i], canvases[i], LARGE_PAGE_WIDTH);
  }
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
  if (target < 0 || target >= buildProblems(marks).length) return;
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
  find('export-summary').textContent = describe(buildProblems(marks));
  showScreen('export');
}

async function exportPdf() {
  const button = find('download-button');
  const exportType = document.querySelector('input[name="export-type"]:checked').value;
  const pageNumbers = pagesForExport(buildProblems(marks), exportType);
  button.disabled = true;

  try {
    const newBytes = await createPdf(fileBytes, pageNumbers);
    downloadPdf(newBytes, fileName.replace(/\.pdf$/i, '') + '-โจทย์.pdf');
    showMessage(`โหลดแล้ว ${pageNumbers.length} หน้า`);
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
  openNewFile(event.target.files[0]);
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
  if (!find('screen-start').hidden) openNewFile(event.dataTransfer.files[0]);
});

// แถบบน
find('tab-select').addEventListener('click', () => showScreen('select'));
find('tab-practice').addEventListener('click', showProblem);
find('tab-export').addEventListener('click', showExport);

// จอเลือกหน้า
find('guess-button').addEventListener('click', guessPages);
find('clear-button').addEventListener('click', clearMarks);
find('start-practice-button').addEventListener('click', showProblem);

// จอฝึกทำ
find('previous-button').addEventListener('click', () => moveProblem(-1));
find('next-button').addEventListener('click', () => moveProblem(1));
find('show-answer-button').addEventListener('click', showAnswer);
document.addEventListener('keydown', handleKey);

// จอโหลด PDF
find('download-button').addEventListener('click', exportPdf);

showScreen('start');
showResumeButton();
