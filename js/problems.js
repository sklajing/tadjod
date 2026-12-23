// problems.js
// กติกาว่าส่วนไหนเป็นโจทย์ข้อไหน และเฉลยอันไหนเป็นของข้อไหน
//
// เว็บจำสิ่งที่ผู้ใช้เลือกไว้ 2 อย่าง
//
// marks = แต่ละหน้าเป็นอะไร (กรณีใช้ทั้งหน้า)
//   marks[0] = 'question'  หน้า 1 เป็นโจทย์
//   marks[1] = 'answer'    หน้า 2 เป็นเฉลย
//   marks[2] = 'none'      หน้า 3 ไม่ได้เลือก
//   (คอมพิวเตอร์นับจาก 0 หน้า 1 จึงเป็น marks[0])
//
// cuts = หน้าที่ตัดเป็นหลายชิ้น เก็บตามเลขหน้า
//   cuts[4] = [ชิ้นที่ 1, ชิ้นที่ 2, ...]  หน้า 4 ถูกตัดเป็นหลายชิ้น
//   แต่ละชิ้นหน้าตาแบบนี้:
//   {
//     id: 'abc',             ชื่อเฉพาะของชิ้นนี้
//     type: 'question',      หรือ 'answer'
//     box: { x: 0, y: 0.2, width: 1, height: 0.3 },
//     target: 'xyz',         (เฉพาะเฉลย) id ของโจทย์ที่ผู้ใช้เลือกให้เอง
//   }
//   ตัวเลขใน box เป็นสัดส่วนของหน้า 0 = ซ้ายหรือบนสุด, 1 = ขวาหรือล่างสุด
//
// ถ้าหน้าไหนมี cuts จะใช้ cuts แทน marks


// กดหน้าเดิมซ้ำ จะวนไปเรื่อย ๆ: ไม่เลือก > โจทย์ > เฉลย > ไม่เลือก
function nextMark(mark) {
  if (mark === 'none') return 'question';
  if (mark === 'question') return 'answer';
  return 'none';
}


// หน้านี้ถูกตัดเป็นชิ้น ๆ ไว้ไหม
function isCut(cuts, pageNumber) {
  return Boolean(cuts[pageNumber]) && cuts[pageNumber].length > 0;
}


// รวมทุกชิ้นจากทุกหน้า เรียงตามลำดับในไฟล์
// (หน้าที่ใช้ทั้งหน้า นับเป็น 1 ชิ้นที่ไม่มี box)
function listPieces(marks, cuts) {
  const pieces = [];

  for (let i = 0; i < marks.length; i++) {
    const pageNumber = i + 1;

    if (isCut(cuts, pageNumber)) {
      for (const cut of cuts[pageNumber]) {
        pieces.push({ ...cut, page: pageNumber });
      }
    } else if (marks[i] !== 'none') {
      pieces.push({ id: 'page-' + pageNumber, type: marks[i], box: null, page: pageNumber });
    }
  }

  return pieces;
}


// ใส่เลขข้อ (number) ให้ทุกชิ้น เฉลยที่ไม่มีโจทย์ก่อนหน้าจะได้เลข 0
function numberPieces(marks, cuts) {
  const pieces = listPieces(marks, cuts);

  // โจทย์: นับ 1, 2, 3, ... ไปตามลำดับ
  const questions = pieces.filter((piece) => piece.type === 'question');
  questions.forEach((question, index) => { question.number = index + 1; });

  // เฉลย: จับคู่ทีละกลุ่ม กลุ่มหนึ่งคือโจทย์ที่ติดกัน แล้วตามด้วยเฉลยที่ติดกัน
  let groupQuestions = [];
  let groupAnswers = [];

  for (const piece of pieces) {
    if (piece.type === 'question') {
      if (groupAnswers.length > 0) {
        pairGroup(groupQuestions, groupAnswers);  // เจอโจทย์ใหม่ แปลว่าจบกลุ่มเก่า
        groupQuestions = [];
        groupAnswers = [];
      }
      groupQuestions.push(piece);
      continue;
    }

    // ถ้าผู้ใช้เลือกเองว่าเป็นเฉลยของข้อไหน ให้เชื่อผู้ใช้
    const chosen = questions.find((question) => question.id === piece.target);
    if (chosen) {
      piece.number = chosen.number;
    } else {
      groupAnswers.push(piece);
    }
  }
  pairGroup(groupQuestions, groupAnswers);

  return pieces;
}


// จับคู่โจทย์กับเฉลยใน 1 กลุ่ม
//   เฉลยจำนวนเท่ากับโจทย์           > คู่กันตามลำดับ (โจทย์ 1 2 3 แล้วเฉลย 1 2 3)
//   เฉลยที่ตัดเป็นชิ้น แต่น้อยกว่าโจทย์  > คู่กับโจทย์ข้อท้าย ๆ (เฉลย 3 ชิ้น = โจทย์ 3 ข้อล่าสุด)
//   นอกจากนั้น                    > เฉลยทั้งหมดเป็นของโจทย์ข้อสุดท้าย
function pairGroup(questions, answers) {
  if (questions.length === 0) {
    answers.forEach((answer) => { answer.number = 0; });
    return;
  }

  const sameCount = (answers.length === questions.length);
  const fewerCuts = answers.length < questions.length && answers.every((answer) => answer.box);
  const skip = questions.length - answers.length;  // ข้ามโจทย์ต้นกลุ่มกี่ข้อ

  answers.forEach((answer, index) => {
    const owner = (sameCount || fewerCuts) ? questions[skip + index] : questions[questions.length - 1];
    answer.number = owner.number;
  });
}


// จัดทุกชิ้นให้เป็นข้อ ๆ
// ได้ผลแบบนี้: [ { question: ชิ้นโจทย์, answers: [ชิ้นเฉลย, ...] }, ... ]
function buildProblems(marks, cuts) {
  const pieces = numberPieces(marks, cuts);
  const questions = pieces.filter((piece) => piece.type === 'question');
  const answers = pieces.filter((piece) => piece.type === 'answer');

  return questions.map((question) => ({
    question: question,
    answers: answers.filter((answer) => answer.number === question.number),
  }));
}


// ข้อความบนป้ายของแต่ละชิ้น
function pieceLabel(piece) {
  if (piece.type === 'question') return 'โจทย์ข้อ ' + piece.number;
  if (piece.number > 0) return 'เฉลยข้อ ' + piece.number;
  return 'เฉลย ยังไม่มีโจทย์ก่อนหน้า';
}


// เรียงชิ้นสำหรับทำ PDF ชุดใหม่ ตามแบบที่ผู้ใช้เลือก
function piecesForExport(problems, exportType) {
  const questions = problems.map((problem) => problem.question);
  const answers = problems.flatMap((problem) => problem.answers);

  if (exportType === 'questions') {
    return questions;
  }
  if (exportType === 'answers-last') {
    return [...questions, ...answers];
  }
  // 'answers-after-each'
  return problems.flatMap((problem) => [problem.question, ...problem.answers]);
}


// ---------- เดาจากตัวหนังสือ ----------

// เดาว่าหน้านี้เป็นโจทย์ เฉลย หรือไม่ใช่ทั้งคู่
function guessMark(pageText) {
  const text = cleanText(pageText);

  if (ANSWER_WORDS.some((word) => text.includes(cleanText(word)))) return 'answer';
  if (QUESTION_WORDS.some((word) => text.includes(cleanText(word)))) return 'question';
  return 'none';
}


// ถ้าบรรทัดนี้ขึ้นต้นด้วยเลขข้อ ให้คืนเลขนั้น ถ้าไม่ใช่คืน null
// รู้จักแบบนี้: "1. ..."  "1) ..."  "(1) ..."  "ข้อ 1 ..."  "ข้อที่ 1 ..."  "Q1 ..."
function readProblemNumber(line) {
  const text = removeThaiMarks(line).toLowerCase().trim();

  const plain = text.match(/^\(?\s*(\d{1,2})\s*[.)](?!\d)/);

  // "ข้อที่" ตัดวรรณยุกต์กับสระบนแล้วเหลือ "ขอท" ส่วน \s* คือเผื่อช่องว่างที่แทรกกลางคำ
  const withWord = text.match(/^(?:ข\s*อ\s*ท?|q)\s*(\d{1,2})(?!\d)/);

  const match = plain || withWord;
  return match ? Number(match[1]) : null;
}


// ทำเป็นตัวเล็กและตัดช่องว่างออก
// เพราะ PDF ภาษาไทยมักมีช่องว่างแทรกกลางคำ เช่น "โจ ทย์"
function cleanText(text) {
  return removeThaiMarks(text).toLowerCase().replace(/\s+/g, '');
}


// ตัดสระบน สระล่าง และวรรณยุกต์ออก เช่น "โจทย์" > "โจทย"
// เพราะ PDF หลายไฟล์เก็บตัวพวกนี้เป็นรหัสแปลก ๆ (ช่วง F700-F71A) เทียบคำตรง ๆ แล้วไม่เจอ
function removeThaiMarks(text) {
  return text.normalize('NFKC').replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\uF700-\uF71A]/g, '');
}
