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
//     target: 'xyz',         ชิ้นนี้เป็นของโจทย์ id ไหน (ไม่ใส่ก็ได้)
//                            เฉลย = เป็นเฉลยของข้อนั้น, โจทย์ = เป็นส่วนต่อของข้อนั้น
//     inRow: true,           (ไม่ใส่ก็ได้) เป็นช่องหนึ่งในแถวที่มีหลายข้อ เช่น ตารางเฉลย
//     covers: [{ x, y, width, height, color }],  (ไม่ใส่ก็ได้) จุดที่ปิดไว้ เช่น [Ans: 5 V]
//     lead: { page: 4, box: {...} },             (ไม่ใส่ก็ได้) คำสั่งที่ใช้ร่วมกันหลายข้อ
//     group: '7.5 แบบฝึกหัด',                     (ไม่ใส่ก็ได้) อยู่ในชุดไหน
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

  // โจทย์: นับ 1, 2, 3, ... ไปตามลำดับ ส่วนต่อของข้อเดิมไม่นับเป็นข้อใหม่
  const questions = [];
  for (const piece of pieces) {
    if (piece.type !== 'question') continue;

    const start = questions.find((question) => question.id === piece.target);
    if (start) {
      piece.number = start.number;
      piece.continued = true;
    } else {
      questions.push(piece);
      piece.number = questions.length;
    }
  }

  // เฉลย: จับคู่ทีละกลุ่ม กลุ่มหนึ่งคือโจทย์ที่ติดกัน แล้วตามด้วยเฉลยที่ติดกัน
  let groupQuestions = [];
  let groupAnswers = [];

  for (const piece of pieces) {
    if (piece.continued) continue;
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
// ได้ผลแบบนี้: [ { id, number: เลขข้อ, group: ชื่อชุด, questions: [ชิ้นโจทย์, ...], answers: [ชิ้นเฉลย, ...] }, ... ]
// (โจทย์ส่วนใหญ่มีชิ้นเดียว ถ้ายาวข้ามหน้าจะมีหลายชิ้น)
function buildProblems(marks, cuts) {
  const pieces = numberPieces(marks, cuts);
  const questions = pieces.filter((piece) => piece.type === 'question');
  const answers = pieces.filter((piece) => piece.type === 'answer');

  return questions.filter((question) => !question.continued).map(({ id, number, group }) => ({
    id: id,
    number: number,
    group: group || OTHER_GROUP,
    questions: questions.filter((question) => question.number === number).flatMap(withLead),
    answers: answers.filter((answer) => answer.number === number),
  }));
}


// ชุดของข้อที่เลือกเอง หรือไม่รู้ว่าอยู่ใต้หัวข้อไหน
const OTHER_GROUP = 'อื่น ๆ';

// แยกโจทย์เป็นชุด: [ { name: 'ตัวอย่าง', problems: [...] }, ... ] เรียงตามที่เจอในไฟล์
function groupProblems(problems) {
  const names = [...new Set(problems.map((problem) => problem.group))];
  return names.map((name) => ({
    name: name,
    problems: problems.filter((problem) => problem.group === name),
  }));
}


// ถ้ามีคำสั่งที่ใช้ร่วมกันหลายข้อ ให้แสดงคำสั่งก่อนโจทย์
function withLead(question) {
  return question.lead ? [question.lead, question] : [question];
}


// ข้อความบนป้ายของแต่ละชิ้น
function pieceLabel(piece) {
  if (piece.continued) return `โจทย์ข้อ ${piece.number} (ต่อ)`;
  if (piece.type === 'question') return 'โจทย์ข้อ ' + piece.number;
  if (piece.number > 0) return 'เฉลยข้อ ' + piece.number;
  return 'เฉลย ยังไม่มีโจทย์ก่อนหน้า';
}


// จัดหน้าสำหรับทำ PDF ชุดใหม่ ตามแบบที่ผู้ใช้เลือก
// ได้ผลแบบนี้: [ [ชิ้น], [ชิ้น, ชิ้น], ... ]  1 กลุ่ม = 1 หน้า โจทย์ที่ยาวข้ามหน้าจึงอยู่หน้าเดียวกัน
function piecesForExport(problems, exportType) {
  // คำสั่งที่ใช้ร่วมกันหลายข้อ ใส่แค่ครั้งเดียวก่อนข้อแรกของกลุ่ม
  const seen = new Set();
  const isNew = (piece) => {
    const key = JSON.stringify([piece.page, piece.box]);
    const repeated = !piece.id && seen.has(key);  // คำสั่งไม่มี id
    seen.add(key);
    return !repeated;
  };
  const questions = problems.map((problem) => problem.questions.filter(isNew));
  const answers = problems.flatMap((problem) => problem.answers);

  if (exportType === 'questions') {
    return questions;
  }
  if (exportType === 'answers-last') {
    return [...questions, ...joinRows(answers).map((answer) => [answer])];
  }
  // 'answers-after-each'
  return problems.flatMap((problem, i) => [
    questions[i],
    ...problem.answers.map((answer) => [answer]),
  ]);
}


// ตารางเฉลยที่ตัดเป็นช่องเล็ก ๆ ในหน้าเดียวกัน รวมกลับเป็นตารางเดียว
// ไม่งั้น PDF จะมีหน้าจิ๋ว ๆ เต็มไปหมด
function joinRows(pieces) {
  const joined = [];
  for (const piece of pieces) {
    const table = joined.find((other) => piece.inRow && other.inRow && other.page === piece.page);
    if (table) {
      table.box = boxAround(table.box, piece.box);
    } else {
      joined.push({ ...piece });
    }
  }
  return joined;
}

// กรอบที่เล็กที่สุดที่ครอบทั้ง 2 กรอบ
function boxAround(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x: x,
    y: y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}


// ---------- เดาจากตัวหนังสือ ----------

// เดาว่าหน้านี้เป็นโจทย์ เฉลย หรือไม่ใช่ทั้งคู่
function guessMark(pageText) {
  const text = removeIgnoredWords(cleanText(pageText));

  if (includesWord(text, ANSWER_WORDS)) return 'answer';
  if (includesWord(text, QUESTION_WORDS)) return 'question';
  return 'none';
}

// ข้อความนี้มีคำใดคำหนึ่งในรายการไหม
function includesWord(text, words) {
  return words.some((word) => text.includes(cleanText(word)));
}

// เอาคำใน IGNORED_WORDS ออก (ดู settings.js)
function removeIgnoredWords(text) {
  return IGNORED_WORDS.reduce((result, word) => result.replaceAll(cleanText(word), ''), text);
}


// ทำเป็นตัวเล็กและตัดช่องว่างออก
// เพราะ PDF ภาษาไทยมักมีช่องว่างแทรกกลางคำ เช่น "โจ ทย์"
function cleanText(text) {
  return removeThaiMarks(text).toLowerCase().replace(/\s+/g, '');
}


// PowerPoint บางไฟล์เก็บ ว ศ ษ ส ห เป็นตัวต่างชาติ เช่น "แบบฝึกĀัด" ต้องแปลงกลับก่อนเทียบคำ
function fixBrokenLetters(text) {
  if (!/[\u0E01-\u0E4E]/.test(text)) return text;  // ไม่มีตัวไทยเลย อาจเป็นภาษาต่างชาติจริง ๆ
  const letters = { ü: 'ว', ý: 'ศ', þ: 'ษ', ÿ: 'ส', Ā: 'ห' };
  return text.replace(/[üýþÿĀ]/g, (letter) => letters[letter]);
}

// ตัดสระบน สระล่าง และวรรณยุกต์ออก เช่น "โจทย์" > "โจทย"
// เพราะ PDF หลายไฟล์เก็บตัวพวกนี้เป็นรหัสแปลก ๆ (ช่วง F700-F71A) เทียบคำตรง ๆ แล้วไม่เจอ
function removeThaiMarks(text) {
  const marks = '[\\u0E31\\u0E34-\\u0E3A\\u0E47-\\u0E4E\\uF700-\\uF71A]';
  return fixBrokenLetters(text).normalize('NFKC')
    .replace(new RegExp(`เฉล${marks}+ย`, 'g'), 'เฉล-ย')  // "เฉลี่ย" ตัดสระแล้วจะเหมือน "เฉลย"
    .replace(new RegExp(marks, 'g'), '');
}
