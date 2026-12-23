// cutting.js
// จอ "ตัดหลายข้อ": ลากกรอบบนสไลด์เพื่อตัดหน้าเดียวออกเป็นหลายชิ้น
// (ข้อมูล cuts หน้าตาเป็นอย่างไร ดูคำอธิบายด้านบนของ problems.js)

let cutPageNumber = 1;   // กำลังตัดหน้าไหน
let cutFrom = 'select';  // เปิดจอนี้มาจากจอไหน จะได้กลับไปถูก
let dragStart = null;    // จุดที่เริ่มลาก (null = ไม่ได้ลากอยู่)


// เปิดจอตัดของหน้าที่ต้องการ (from = 'select' หรือ 'overview')
function openCutScreen(pageNumber, from = 'select') {
  cutFrom = from;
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


// กลับไปจอที่เปิดมา ถ้าเป็นจอเลือกหน้าให้เลื่อนไปตรงหน้าที่เพิ่งตัด
function closeCutScreen() {
  if (cutFrom === 'overview' && buildProblems(marks, cuts).length > 0) {
    returnToOverview(cutPageNumber);
    return;
  }
  showScreen('select');
  find('page-grid').children[cutPageNumber - 1].scrollIntoView({ block: 'center' });
}


// วาดกรอบทุกชิ้นของหน้านี้ใหม่
function updateCutScreen() {
  const allPieces = numberPieces(marks, cuts);
  const questions = allPieces.filter((piece) => piece.type === 'question' && !piece.continued);
  const pieces = allPieces.filter((piece) => piece.page === cutPageNumber && piece.box);

  find('cut-frames').innerHTML = '';
  for (const piece of pieces) {
    const frame = createFrame(piece);
    frame.classList.toggle('small', piece.box.width < 0.25);
    frame.append(createFrameLabel(piece, questions));
    find('cut-frames').append(frame);

    // จุดที่ปิดเฉลยไว้
    for (const cover of piece.covers || []) {
      const mark = document.createElement('div');
      mark.className = 'cover-mark';
      placeFrame(mark, cover);
      find('cut-frames').append(mark);
    }
  }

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
function createFrameLabel(piece, questions) {
  const label = document.createElement('div');
  label.className = 'frame-label';

  if (piece.type === 'answer' && questions.length > 0) {
    label.append('เฉลยข้อ ', createAnswerChooser(piece, questions.length));
  } else {
    label.append(pieceLabel(piece));
  }
  if (piece.type === 'question' && (piece.continued || piece.number > 1)) {
    label.append(createJoinButton(piece, questions));
  }
  if (piece.covers) label.append(createUncoverButton(piece));

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.textContent = 'ลบ';
  deleteButton.setAttribute('aria-label', 'ลบกรอบ ' + pieceLabel(piece));
  deleteButton.addEventListener('click', () => deleteCut(piece.id));
  label.append(deleteButton);

  return label;
}


// ปุ่มเปิดเฉลยท้ายโจทย์ที่ปิดไว้ (เผื่อเว็บปิดผิดที่)
function createUncoverButton(piece) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'เปิดส่วนที่ปิดไว้';
  button.addEventListener('click', () => {
    delete cuts[cutPageNumber].find((item) => item.id === piece.id).covers;
    cutsChanged();
  });
  return button;
}


// ปุ่มบอกว่าโจทย์ชิ้นนี้เป็นส่วนต่อของข้อก่อนหน้า (โจทย์ที่ยาวข้ามหน้า)
function createJoinButton(piece, questions) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = piece.continued ? 'แยกเป็นข้อใหม่' : `ต่อจากข้อ ${piece.number - 1}`;
  button.addEventListener('click', () => {
    const cut = cuts[cutPageNumber].find((item) => item.id === piece.id);
    if (piece.continued) {
      delete cut.target;
    } else {
      cut.target = questions[piece.number - 2].id;  // ข้อก่อนหน้า (นับจาก 0)
    }
    cutsChanged();
  });
  return button;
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
  const questions = pieces.filter((piece) => piece.type === 'question' && !piece.continued);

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

  // กรอบเล็กมากคือการกด ไม่ใช่การลาก
  if (box.width < SMALLEST_CUT || box.height < SMALLEST_CUT) {
    openSmallFrame(event);
    return;
  }

  addCut(cutPageNumber, selectedCutType(), box);
  cutsChanged();
}

// กรอบแคบ ๆ ไม่มีที่ให้ป้าย ต้องกดที่กรอบก่อน ป้ายถึงจะขึ้น
function openSmallFrame(event) {
  const pressed = document.elementFromPoint(event.clientX, event.clientY).closest('.frame.small');
  for (const frame of find('cut-frames').children) {
    frame.classList.toggle('open', frame === pressed);
  }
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


// ---------- ปุ่ม "ช่วยตัดให้" (หน้าเดียว) และ "ตัดอัตโนมัติ" (ทั้งไฟล์) ----------
// วิธีหาว่าข้อไหนอยู่ตรงไหน อยู่ใน auto-cut.js

async function autoCutPage() {
  const pageNumber = cutPageNumber;
  const type = selectedCutType();
  const hasOld = isCut(cuts, pageNumber);
  if (hasOld && !await askToConfirm('หน้านี้มีกรอบอยู่แล้ว ลบกรอบเดิมแล้วให้เว็บตัดใหม่ไหม?')) return;

  const pageMarks = [...marks];
  pageMarks[pageNumber - 1] = type;

  const found = await runAutoCut(find('auto-cut-button'), pageMarks);
  if (!found || pageNumber !== cutPageNumber) return;
  if (!hasOld && isCut(cuts, pageNumber)) return;   // ผู้ใช้ลากกรอบเองระหว่างรอ

  const pieces = found.pieces.filter((piece) => piece.page === pageNumber && piece.type === type);
  if (pieces.length === 0) {
    showMessage('ไม่เจอเลขข้อในหน้านี้ ลากกรอบเองได้เลย');
    return;
  }
  delete cuts[pageNumber];
  addFoundPieces(pieces);
  cutsChanged();
  showMessage(`ตัดให้ ${pieces.length} กรอบ กรอบไหนไม่ตรง กดลบแล้วลากใหม่ได้`);
}

async function autoCutAll() {
  // เคยเลือกหรือตัดไว้แล้ว ถามก่อนว่าจะเริ่มใหม่ไหม ถ้าไม่ จะตัดเพิ่มเฉพาะหน้าที่เหลือ
  const hasOld = listPieces(marks, cuts).length > 0;
  const startOver = hasOld && await askToConfirm('มีหน้าที่เลือกหรือตัดไว้แล้ว ลบของเดิมแล้วตัดใหม่ทั้งไฟล์ไหม?');
  const pageMarks = startOver ? marks.map(() => 'none') : marks;

  const found = await runAutoCut(find('auto-cut-all-button'), pageMarks);
  if (!found) return;
  if (startOver) {
    marks.fill('none');
    cuts = {};
    skipped = [];
  }

  // ปกติเอาแค่โจทย์ ถ้าติ๊ก "เก็บเฉลยด้วย" ถึงจะเก็บเฉลยไว้ใต้กระดาษ
  const keepAnswers = find('keep-answers').checked;
  const before = listPieces(marks, cuts).length;
  addFoundPieces(found.pieces.filter((piece) => keepAnswers || piece.type === 'question'));
  guessWholePages(found, keepAnswers);
  const added = listPieces(marks, cuts).length - before;

  marksChanged();
  if (!find('screen-cut').hidden) updateCutScreen();  // เผื่อผู้ใช้เปิดจอตัดไว้ระหว่างรอ
  else if (added > 0) showOverview();

  // หน้าที่เป็นรูปแล้วเว็บหาโจทย์ไม่เจอ ต้องบอกผู้ใช้ จะได้ไม่ตกข้อ
  const missed = found.imagePages.filter((page) => marks[page - 1] === 'none' && !isCut(cuts, page));
  const fromPicture = found.imagePages.filter((page) => isCut(cuts, page));

  if (added > 0) {
    const result = `ได้${describe(buildProblems(marks, cuts))} ข้อไหนไม่ต้องการกดที่รูป ข้อไหนตัดไม่ตรงกด "แก้กรอบ"`;
    const notes = [];
    if (fromPicture.length > 0) notes.push(`หน้า ${fromPicture.join(', ')} อ่านจากรูป อาจพลาดได้ ช่วยดูอีกที`);
    if (missed.length > 0) notes.push(`หน้า ${missed.join(', ')} เป็นรูปที่เว็บหาโจทย์ไม่เจอ ถ้ามีโจทย์ต้องลากกรอบเอง`);
    showMessage([result, ...notes].join(' '), notes.length > 0 ? 15000 : MESSAGE_TIME);
  } else if (missed.length > 0) {
    showMessage(`หน้า ${missed.join(', ')} เป็นรูปที่เว็บหาเลขข้อไม่เจอ ต้องกด "ตัดหลายข้อ" แล้วลากกรอบเอง`, 15000);
  } else {
    showMessage('ไม่เจอโจทย์เพิ่ม ถ้ามีข้อที่ตกไป กด "ตัดหลายข้อ" แล้วลากกรอบเองได้');
  }
}

// อ่านทั้งไฟล์แล้วหากรอบ ได้ null ถ้าอ่านไม่ได้ หรือผู้ใช้เปลี่ยนไฟล์ระหว่างรอ
async function runAutoCut(button, pageMarks) {
  const openedPdf = pdf;
  button.disabled = true;
  try {
    const found = await findCuts(openedPdf, pageMarks, (pageNumber, isPicture) => {
      const detail = isPicture ? ' (เป็นรูป ใช้เวลาหน่อย)' : '';
      if (pdf === openedPdf) showMessage(`กำลังอ่านหน้า ${pageNumber} จาก ${openedPdf.numPages}${detail}`, 60000);
    });
    return pdf === openedPdf ? found : null;
  } catch (error) {
    console.error(error);
    showMessage('อ่านตัวหนังสือในไฟล์นี้ไม่ได้ ต้องเลือกหน้าและลากกรอบเอง');
    return null;
  } finally {
    button.disabled = false;
  }
}


// เปลี่ยนกรอบที่หาเจอให้เป็นชิ้นจริง และจับคู่เฉลยกับโจทย์ตามเลขข้อ
function addFoundPieces(pieces) {
  const cutBefore = marks.map((mark, i) => isCut(cuts, i + 1));  // หน้าที่ผู้ใช้ตัดไว้เอง ไม่ไปยุ่ง
  const chains = [...new Set(pieces.map((piece) => piece.chain))];
  const questionIds = new Map(chains.map((chain) => [chain, {}]));  // ชุด > { เลขข้อ: id }

  for (const piece of pieces) {
    if (cutBefore[piece.page - 1]) continue;
    const cut = addCut(piece.page, piece.type, piece.box);
    if (piece.inRow) cut.inRow = true;
    if (piece.covers.length > 0) cut.covers = piece.covers;
    if (piece.lead) cut.lead = piece.lead;
    if (piece.chain.group) cut.group = piece.chain.group;

    const ownIds = questionIds.get(piece.chain);
    if (piece.type === 'question' && !piece.continued) {
      ownIds[piece.number] = cut.id;
      continue;
    }

    // เฉลยที่แยกเป็นชุดต่างหาก ต้องหาก่อนว่าเป็นของโจทย์ชุดไหน
    const owners = piece.chain.type === 'answer' ? questionChainsFor(piece.chain, chains) : [piece.chain];
    const owner = owners.find((chain) => questionIds.get(chain)[piece.number]);
    if (owner) cut.target = questionIds.get(owner)[piece.number];
  }
}

// โจทย์ชุดที่น่าจะเป็นเจ้าของเฉลยชุดนี้ เรียงจากน่าจะใช่ที่สุด
function questionChainsFor(answerChain, chains) {
  // ถอยไปหากลุ่มเฉลยที่ติดกัน แล้วต่อด้วยกลุ่มโจทย์ที่ติดกัน
  let start = chains.indexOf(answerChain);
  while (start > 0 && chains[start - 1].type === 'answer') start--;
  let end = chains.indexOf(answerChain) + 1;
  while (end < chains.length && chains[end].type === 'answer') end++;
  let firstQuestion = start;
  while (firstQuestion > 0 && chains[firstQuestion - 1].type === 'question') firstQuestion--;

  const answers = chains.slice(start, end);
  const questions = chains.slice(firstQuestion, start);

  // จำนวนชุดเท่ากัน คู่กันตามลำดับ (โจทย์ชุด 1, 2 แล้วเฉลยชุด 1, 2)
  if (answers.length === questions.length) return [questions[answers.indexOf(answerChain)]];
  return questions.reverse();
}


// สไลด์ที่ไม่มีเลขข้อ แต่มีบรรทัดที่ขึ้นต้นด้วยคำอย่าง "โจทย์" หรือ "จงหา" หรือมีคำถามกับตัวเลือก
// ให้ใช้ทั้งหน้าเป็น 1 ข้อ
function guessWholePages({ pages, pieces }, keepAnswers) {
  for (const page of pages) {
    const untouched = marks[page.number - 1] === 'none' && !isCut(cuts, page.number);
    const hasPieces = pieces.some((piece) => piece.page === page.number);
    if (!untouched || hasPieces || !isSlide(page)) continue;

    const startsWith = (words) => page.lines.some((line) => (
      words.some((word) => cleanText(line.text).startsWith(cleanText(word)))
    ));
    if (startsWith(ANSWER_STARTS)) {
      if (keepAnswers) marks[page.number - 1] = 'answer';
    } else if (startsWith(QUESTION_WORDS) || hasChoiceQuestion(page)) {
      marks[page.number - 1] = 'question';
    }
  }
}

// มีคำถาม แล้วตามด้วยตัวเลือกสั้น ๆ 1. 2. 3. 4. ไหม (ถ้ายาว มักเป็นขั้นตอนในเนื้อหา)
function hasChoiceQuestion(page) {
  const firstChoice = page.lines.findIndex((line) => readLabel(line.text)?.number === 1);
  if (firstChoice < 1) return false;

  const question = page.lines.slice(0, firstChoice).map((line) => cleanText(line.text)).join('');
  const labels = findLabels([{ lines: page.lines, page: page }]);
  const lines = [...new Set(labels.map((label) => label.line))];
  const length = lines.map((line) => cleanText(line.text)).join('').length / labels.length;
  return includesWord(question, ASKING_WORDS) && length <= LONGEST_CHOICE &&
    [1, 2, 3, 4].every((number) => labels.some((label) => label.number === number));
}
