// problems.js
// กติกาว่าหน้าไหนเป็นโจทย์ข้อไหน และเฉลยหน้าไหนเป็นของข้อไหน
//
// marks คือรายการที่จำว่าแต่ละหน้าเป็นอะไร เช่น
//   marks[0] = 'question'  หน้า 1 เป็นโจทย์
//   marks[1] = 'answer'    หน้า 2 เป็นเฉลย
//   marks[2] = 'none'      หน้า 3 ไม่ได้เลือก
// (คอมพิวเตอร์นับจาก 0 หน้า 1 จึงเป็น marks[0])


// กดหน้าเดิมซ้ำ จะวนไปเรื่อย ๆ: ไม่เลือก > โจทย์ > เฉลย > ไม่เลือก
function nextMark(mark) {
  if (mark === 'none') return 'question';
  if (mark === 'question') return 'answer';
  return 'none';
}


// จัดหน้าที่เลือกให้เป็นข้อ ๆ
// กติกา: หน้าโจทย์ 1 หน้า = 1 ข้อ และเฉลยเป็นของโจทย์ที่อยู่ก่อนหน้ามัน
// ได้ผลแบบนี้: [ { questionPage: 3, answerPages: [4, 5] }, ... ]
function buildProblems(marks) {
  const problems = [];

  for (let i = 0; i < marks.length; i++) {
    const pageNumber = i + 1;

    if (marks[i] === 'question') {
      problems.push({ questionPage: pageNumber, answerPages: [] });
    }

    if (marks[i] === 'answer' && problems.length > 0) {
      const lastProblem = problems[problems.length - 1];
      lastProblem.answerPages.push(pageNumber);
    }
  }

  return problems;
}


// เดาจากตัวหนังสือในหน้า ว่าหน้านี้เป็นโจทย์ เฉลย หรือไม่ใช่ทั้งคู่
function guessMark(pageText) {
  const text = cleanText(pageText);

  if (ANSWER_WORDS.some((word) => text.includes(cleanText(word)))) return 'answer';
  if (QUESTION_WORDS.some((word) => text.includes(cleanText(word)))) return 'question';
  return 'none';
}


// ทำเป็นตัวเล็กและตัดช่องว่างออก
// เพราะ PDF ภาษาไทยมักมีช่องว่างแทรกกลางคำ เช่น "โจ ทย์"
function cleanText(text) {
  return text.toLowerCase().normalize('NFKC').replace(/\s+/g, '');
}


// เรียงเลขหน้าสำหรับทำ PDF ชุดใหม่ ตามแบบที่ผู้ใช้เลือก
function pagesForExport(problems, exportType) {
  const questionPages = problems.map((problem) => problem.questionPage);
  const answerPages = problems.flatMap((problem) => problem.answerPages);

  if (exportType === 'questions') {
    return questionPages;
  }
  if (exportType === 'answers-last') {
    return [...questionPages, ...answerPages];
  }
  // 'answers-after-each'
  return problems.flatMap((problem) => [problem.questionPage, ...problem.answerPages]);
}
