// overview.js
// จอ "ทุกข้อ": ดูโจทย์ทั้งหมดที่ตัดได้ แยกเป็นชุด แล้วเลือกว่าจะเอาข้อไหน
//
// ชุด (group) มาจากหัวข้อในไฟล์ เช่น "ตัวอย่าง 7.1–7.6" หรือ "7.5 แบบฝึกหัด"
// ข้อที่ไม่เอาเก็บไว้ใน skipped (อยู่ใน app.js) กดอีกครั้งเพื่อเอากลับมาได้


// วาดรูปโจทย์เฉพาะตอนที่เลื่อนมาใกล้ถึง ไฟล์ที่มีหลายร้อยข้อจะได้ไม่ค้าง
const cardWatcher = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    cardWatcher.unobserve(entry.target);
    drawCard(entry.target).catch(console.error);
  }
}, { rootMargin: '600px' });

// วาดทีละชิ้น ข้อที่ยาวข้ามหน้ามีหลายชิ้นต่อกัน
async function drawCard(card) {
  for (const canvas of card.querySelectorAll('canvas')) {
    await drawPiece(pdf, canvas.piece, canvas, CARD_WIDTH);
  }
}


function showOverview() {
  createOverview();
  showScreen('overview');
}

// กลับมาจากจอแก้กรอบ เลื่อนไปที่ข้อแรกของหน้าที่เพิ่งแก้
function returnToOverview(pageNumber) {
  showOverview();
  const cards = [...find('overview-groups').querySelectorAll('.card')];
  const card = cards.find((item) => item.pageNumber === pageNumber);
  if (card) card.scrollIntoView({ block: 'center' });
}

// สร้างการ์ดของทุกข้อใหม่ทั้งหมด
function createOverview() {
  cardWatcher.disconnect();
  find('overview-groups').innerHTML = '';

  const problems = buildProblems(marks, cuts);
  for (const part of fileParts) {
    const inPart = problems.filter((problem) => pageOf(problem) >= part.first && pageOf(problem) <= part.last);
    if (fileParts.length > 1 && inPart.length > 0) find('overview-groups').append(createFileHeading(part));

    for (const group of groupProblems(inPart)) {
      const section = document.createElement('section');
      section.className = 'group';
      section.append(createGroupHeader(group), createCards(group.problems));
      find('overview-groups').append(section);
    }
  }
  updateOverview();
}

// ข้อนี้เริ่มที่หน้าไหน
function pageOf(problem) {
  return problem.questions.find((piece) => piece.id === problem.id).page;
}

// หัวของชุด: ช่องติ๊กเอาทั้งชุด ชื่อชุด และจำนวนข้อ
function createGroupHeader(group) {
  const header = document.createElement('label');
  header.className = 'group-header';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.problemIds = group.problems.map((problem) => problem.id);
  checkbox.addEventListener('change', () => chooseProblems(checkbox.problemIds, checkbox.checked));

  const name = document.createElement('span');
  name.className = 'group-name';
  name.textContent = group.name;

  const pages = group.problems.map(pageOf);
  const first = Math.min(...pages);
  const last = Math.max(...pages);
  const detail = document.createElement('span');
  detail.className = 'group-detail';
  detail.textContent = `${pages.length} ข้อ หน้า ${first === last ? first : `${first}–${last}`}`;

  header.append(checkbox, name, detail);
  return header;
}

function createCards(problems) {
  const cards = document.createElement('div');
  cards.className = 'cards';
  for (const problem of problems) cards.append(createCard(problem));
  return cards;
}

// การ์ด 1 ข้อ: กดที่รูปเพื่อเอาหรือไม่เอา กด "แก้กรอบ" เพื่อไปแก้
function createCard(problem) {
  const card = document.createElement('div');
  card.className = 'card';
  card.problemId = problem.id;
  card.number = problem.number;
  card.pageNumber = pageOf(problem);

  const picture = document.createElement('button');
  picture.type = 'button';
  picture.className = 'card-picture';
  picture.setAttribute('aria-label', 'เอาข้อ ' + problem.number);
  picture.addEventListener('click', () => chooseProblems([problem.id], skipped.includes(problem.id)));
  for (const piece of problem.questions) {
    const canvas = document.createElement('canvas');
    canvas.piece = piece;
    picture.append(canvas);
  }

  const number = document.createElement('span');
  number.className = 'card-number';

  const editButton = document.createElement('button');
  editButton.type = 'button';
  editButton.textContent = 'แก้กรอบ';
  editButton.setAttribute('aria-label', 'แก้กรอบข้อ ' + problem.number);
  editButton.addEventListener('click', () => openCutScreen(card.pageNumber, 'overview'));

  const footer = document.createElement('div');
  footer.className = 'card-footer';
  footer.append(number, editButton);
  card.append(picture, footer);
  cardWatcher.observe(card);
  return card;
}


// เอา (wanted = true) หรือไม่เอาข้อเหล่านี้
function chooseProblems(ids, wanted) {
  skipped = skipped.filter((id) => !ids.includes(id));
  if (!wanted) skipped.push(...ids);
  marksChanged();
  updateOverview();
}

// อัปเดตว่าข้อไหนเอาหรือไม่เอา โดยไม่ต้องวาดรูปใหม่
function updateOverview() {
  for (const card of find('overview-groups').querySelectorAll('.card')) {
    const wanted = !skipped.includes(card.problemId);
    card.classList.toggle('skipped', !wanted);
    card.querySelector('.card-number').textContent = `ข้อ ${card.number}${wanted ? '' : ' ไม่เอา'}`;
    card.querySelector('.card-picture').setAttribute('aria-pressed', wanted);
  }

  for (const checkbox of find('overview-groups').querySelectorAll('.group-header input')) {
    const wantedCount = checkbox.problemIds.filter((id) => !skipped.includes(id)).length;
    checkbox.checked = wantedCount > 0;
    checkbox.indeterminate = wantedCount > 0 && wantedCount < checkbox.problemIds.length;
  }

  const total = buildProblems(marks, cuts).length;
  const chosen = chosenProblems().length;
  find('overview-summary').textContent = `เอา ${chosen} จาก ${total} ข้อ`;
  find('overview-practice-button').disabled = chosen === 0;
  find('overview-export-button').disabled = chosen === 0;
}
