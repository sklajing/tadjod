// auto-cut.js
// หาโจทย์ทั้งไฟล์ แล้วคิดว่าควรตัดตรงไหน (ปุ่ม "ตัดอัตโนมัติ" และ "ช่วยตัดให้")
//
// ทำงาน 5 ขั้น
//   1. แบ่งหน้าเป็นคอลัมน์ และไม่เอาหัวกระดาษกับท้ายกระดาษ
//   2. หาเลขหน้าบรรทัด เช่น "1." "2)" "ข้อ 3" แล้วต่อเลขที่เรียงกันเป็น "ชุด"
//   3. แยกชุดของโจทย์ออกจากชุดของตัวเลือก (1. 2. 3. 4. ที่อยู่ใต้โจทย์)
//   4. ดูว่าแต่ละชุดเป็นโจทย์ เฉลย หรือเนื้อหาธรรมดา
//   5. คิดกรอบของแต่ละข้อ โจทย์ที่ยาวข้ามหน้าจะได้หลายกรอบ
//
// คำที่ใช้เรียกของในไฟล์นี้
//   page   = 1 หน้า ได้จาก readPageLayout ใน pdf-tools.js
//   column = 1 คอลัมน์ของหน้า (หน้าทั่วไปมีคอลัมน์เดียว)
//   label  = เลขข้อ 1 ตัว: { word, prefix, number, x, y, size, column, line, startsLine }
//            เช่น "ตัวอย่าง 3.2" คือ word: 'ตวอยาง', prefix: '3', number: 2
//   page.isScan = true ถ้าเป็นรูปที่อ่านตัวหนังสือด้วย scan.js
//   chain  = ชุดของ label ที่เลขเรียงกัน: { labels: [...], word, prefix, x, heading, type }
// ตำแหน่ง y นับจากบนลงล่าง หน่วยเดียวกับขนาดตัวหนังสือ


// ทำครบทุกขั้น ได้รายการกรอบที่ควรตัด (ดูหน้าตาของกรอบที่ planCuts)
// part = ไฟล์ที่จะหา { name, first, last } (เปิดหลายไฟล์พร้อมกัน ต้องหาทีละไฟล์ เลขข้อจะได้ไม่ปนกัน)
// pageMarks = หน้าที่ผู้ใช้เลือกไว้แล้วว่าเป็นโจทย์หรือเฉลย
async function findCuts(pdf, part, pageMarks, onProgress) {
  const pages = [];
  for (let pageNumber = part.first; pageNumber <= part.last; pageNumber++) {
    onProgress(pageNumber);
    pages.push(await readPageLayout(pdf, pageNumber));
  }

  // หน้าที่เป็นรูป ต้องอ่านตัวหนังสือจากรูปก่อน
  const imagePages = [];
  for (const page of pages) {
    if (await isImagePage(pdf, page)) imagePages.push(page);
  }
  for (const page of imagePages) {
    onProgress(page.number, true);
    try {
      page.textLines = page.lines;  // ตัวหนังสือที่มีในไฟล์จริง ๆ มักเหลือแค่สูตร
      page.lines = await readScannedLines(pdf, page);
      page.isScan = true;
    } catch (error) {
      console.error(error);  // อ่านรูปไม่ได้ ผู้ใช้ต้องลากกรอบเอง
      break;
    }
  }

  const columns = splitIntoColumns(pages);
  const { chains, sections } = findChains(columns, pageMarks);

  // สไลด์มักมีโลโก้หรือลายพื้นหลังเหมือนกันทุกหน้า สุ่มมา 3 หน้าไว้เทียบว่าอะไรเป็นลาย
  const samples = [];
  if (chains.length > 0 && pages.length >= 5 && pages.every(isSlide)) {
    for (const share of [0.3, 0.6, 0.9]) {
      const sample = pages[Math.ceil(pages.length * share) - 1];
      samples.push(await readInk(pdf, sample.number, []));
    }
  }

  // ดูจุดที่มีหมึก เฉพาะหน้าที่จะตัดกับหน้าถัดไป (วาดทุกหน้าจะช้า)
  for (const column of columns) {
    const needed = chains.some((chain) => chain.labels.some((label) => {
      const distance = column.page.number - label.column.page.number;
      return distance === 0 || distance === 1;
    }));
    if (needed) await measureColumn(pdf, column, samples);
  }

  const pieces = planCuts(columns, chains, sections);
  return {
    imagePages: imagePages.map((page) => page.number),
    pieces: pieces,
    wholePages: await findWholePages(pdf, pages, pieces),
  };
}

// สไลด์ที่ไม่มีเลขข้อ แต่มีบรรทัดที่ขึ้นต้นด้วยคำอย่าง "โจทย์" หรือ "จงหา" หรือมีคำถามกับตัวเลือก
// ให้ใช้ทั้งหน้าเป็น 1 ข้อ: [ { page: 3, type: 'question', covers: จุดที่ต้องปิด }, ... ]
async function findWholePages(pdf, pages, pieces) {
  const result = [];
  for (const page of pages) {
    if (!isSlide(page) || pieces.some((piece) => piece.page === page.number)) continue;

    const startsWith = (words) => page.lines.some((line) => (
      words.some((word) => cleanText(line.text).startsWith(cleanText(word)))
    ));
    if (startsWith(ANSWER_STARTS)) {
      result.push({ page: page.number, type: 'answer', covers: [] });
    } else if (startsWith(QUESTION_WORDS) || hasChoiceQuestion(page)) {
      if (!page.ink) page.ink = await readInk(pdf, page.number, []);
      result.push({ page: page.number, type: 'question', covers: findWorkingCovers(page) });
    }
  }
  return result;
}

// มีคำถาม แล้วตามด้วยตัวเลือกสั้น ๆ 1. 2. 3. 4. ไหม (ถ้ายาว มักเป็นขั้นตอนในเนื้อหา)
// หน้าที่อ่านจากรูปอาจอ่านเลขตกไป ขอแค่ 3 ใน 4
function hasChoiceQuestion(page) {
  const firstChoice = page.lines.findIndex((line) => readLabel(line.text)?.number === 1);
  if (firstChoice < 1) return false;

  const question = page.lines.slice(0, firstChoice).map((line) => cleanText(line.text)).join('');
  const labels = findLabels([{ lines: page.lines, page: page }]);
  const lines = [...new Set(labels.map((label) => label.line))];
  const length = lines.map((line) => cleanText(line.text)).join('').length / labels.length;
  return includesWord(question, ASKING_WORDS) && length <= LONGEST_CHOICE &&
    [1, 2, 3, 4].filter((number) => labels.some((label) => label.number === number)).length >= (page.isScan ? 3 : 4);
}

// หน้าที่แทบไม่มีตัวหนังสือให้อ่าน แต่มีรูป (หน้าว่างไม่นับ)
async function isImagePage(pdf, page) {
  const letters = page.lines.map((line) => line.text.replace(/[^a-zก-๙]/gi, '')).join('');
  if (letters.length >= 40 || page.lines.some((line) => readLabel(line.text))) return false;

  const ink = await readInk(pdf, page.number, []);
  const isText = (y) => page.lines.some((line) => y > line.y - line.size * 1.3 && y < line.y + line.size * 0.6);
  const rows = Array.from({ length: 70 }, (_, i) => page.height * (0.15 + i / 100));
  return rows.filter((y) => !isText(y) && ink.hasInk(y, 0, page.width)).length >= (letters === '' ? 4 : 10);
}


// ---------- 1. คอลัมน์ หัวกระดาษ ท้ายกระดาษ ----------

function splitIntoColumns(pages) {
  const columns = [];
  for (const page of pages) {
    const edgeLines = page.lines.filter((line) => isPageEdge(line, page, pages));
    const parts = page.lines
      .filter((line) => !edgeLines.includes(line))
      .flatMap((line) => line.parts);

    const columnsOfPage = splitLines(parts, page);
    for (const lines of columnsOfPage) {
      // ขอบซ้ายของตัวหนังสือ หนังสือที่เย็บเล่มหน้าคู่กับหน้าคี่จะไม่เท่ากัน
      const marginLines = columnsOfPage.length === 1 ? page.lines : lines;
      columns.push({
        index: columns.length,
        page: page,
        lines: lines,
        // หน้าเดียวหลายคอลัมน์ ต้องรู้ว่าคอลัมน์นี้กว้างจากไหนถึงไหน
        left: lines.left,
        right: lines.right,
        margin: Math.min(...marginLines.map((line) => line.x)),
        header: edgeLines.filter((line) => line.y < page.height / 2),
        footer: edgeLines.filter((line) => line.y > page.height / 2),
      });
    }
  }
  return columns;
}

// หัวกระดาษหรือท้ายกระดาษ = บรรทัดใกล้ขอบ ที่เจอซ้ำที่เดิมอย่างน้อย 1 ใน 3 ของไฟล์
// (ไม่ใช้ครึ่งหนึ่ง เพราะหนังสือมักมีหัวกระดาษหน้าคู่กับหน้าคี่ไม่เหมือนกัน)
function isPageEdge(line, page, pages) {
  const nearEdge = line.y < page.height * 0.15 || line.y > page.height * 0.88;
  if (!nearEdge || isBareHeading(line.text)) return false;
  if (page.isScan && headingType(line.text)) return false;  // ใบงานที่สแกนมารวมกัน มีหัวข้อเหมือนกันได้
  if (/[._…]{8}/.test(line.text) && line.y < page.height / 2) return true;  // ช่องกรอก "ชื่อ........"
  if (pages.length < 3) return false;

  const samePages = pages.filter((other) => other.lines.some((otherLine) => (
    Math.abs(otherLine.y - line.y) < line.size && similarEdge(otherLine.text, line.text)
  )));
  return samePages.length >= Math.max(3, pages.length / 3);
}

// เทียบแค่ต้นหรือท้ายบรรทัด เพราะหัวกระดาษบางไฟล์มีชื่อบทที่เปลี่ยนไปเรื่อย ๆ
function similarEdge(textA, textB) {
  // บรรทัดที่มีเลขข้อต้องเหมือนกันหมด เพราะโจทย์หลายข้อมักขึ้นต้นคล้ายกัน
  if (readLabel(textA) || readLabel(textB)) return cleanText(textA) === cleanText(textB);

  const a = cleanText(textA).replace(/\d+/g, '');
  const b = cleanText(textB).replace(/\d+/g, '');
  return a.slice(0, 12) === b.slice(0, 12) || (a.length > 12 && a.slice(-12) === b.slice(-12));
}

// ได้บรรทัดของแต่ละคอลัมน์ (1 หรือ 2 คอลัมน์)
function splitLines(parts, page) {
  const middle = page.width / 2;
  const whole = Object.assign(buildLines(parts), { left: 0, right: page.width });
  if (isSlide(page)) return [whole];

  const left = buildLines(parts.filter((part) => part.x < middle));
  const right = buildLines(parts.filter((part) => part.x >= middle));
  const crossing = whole.filter((line) => (
    line.parts.some((part) => part.x < middle && part.right > middle)
  ));
  if (left.length < 8 || right.length < 8 || crossing.length > whole.length / 10) return [whole];

  // ต้องมีเลขข้อต่อกันจากคอลัมน์ซ้ายไปขวาด้วย ไม่งั้นอาจเป็นแค่ตัวเลือกที่วาง 2 แถว
  const leftNumbers = numbersAtMargin(left);
  const rightNumbers = numbersAtMargin(right);
  if (leftNumbers.length === 0 || rightNumbers[0] !== leftNumbers[leftNumbers.length - 1] + 1) {
    return [whole];
  }

  return [
    Object.assign(left, { left: 0, right: middle }),
    Object.assign(right, { left: middle, right: page.width }),
  ];
}

// เลขข้อที่ชิดขอบซ้ายสุดของคอลัมน์
function numbersAtMargin(lines) {
  const numbered = lines.filter((line) => readLabel(line.text));
  const margin = Math.min(...numbered.map((line) => line.x));
  return numbered
    .filter((line) => line.x < margin + line.size * 0.6)
    .map((line) => readLabel(line.text).number);
}

// หน้าแนวนอนถือว่าเป็นสไลด์ หน้าแนวตั้งถือว่าเป็นเอกสาร
function isSlide(page) {
  return page.width > page.height;
}


// ---------- 2. หาเลขข้อ แล้วต่อเป็นชุด ----------

// อ่านเลขข้อต้นข้อความ ถ้าไม่มีได้ null รู้จักแบบนี้
//   "1. ..."  "1) ..."  "(1) ..."  "* 1. ..."  "2.10 ..."  "ข้อ 3 ..."  "Ex. 4 ..."  "ตัวอย่าง 3.2. ..."
// (คำที่นำหน้าเลขได้ อยู่ที่ LABEL_WORDS ใน settings.js)
function readLabel(text) {
  if (/(\.\s?){8}\s*\d+\s*$/.test(text)) return null;  // สารบัญ: จุดไข่ปลาแล้วจบด้วยเลขหน้า

  const withWord = text.match(LABEL_WITH_WORD);
  if (withWord) {
    // "Q1Q2" ในสูตรไม่ใช่เลขข้อ ต้องเป็น "Q1." หรือ "Q1:"
    const isFormula = withWord[1].toLowerCase() === 'q' && !/^\s*[.:)]/.test(text.slice(withWord[0].length));
    return isFormula ? null : makeLabel(cleanText(withWord[1]), withWord[2]);
  }

  const plain = text.match(/^[*•]?\s*\(?\s*(\d{1,3})\s*[.)](?!\d)/);
  if (plain) return makeLabel('', plain[1]);

  const nested = text.match(/^([1-9]\d?(?:\.[1-9]\d?){1,2})[.)]?(?=\s|$)/);
  return nested ? makeLabel('', nested[1]) : null;
}

// '3.12' > prefix '3', number 12
function makeLabel(word, numberText) {
  const numbers = numberText.split('.');
  return { word: word, number: Number(numbers.pop()), prefix: numbers.join('.') };
}

// ตัวค้นหา "คำ + เลข" สร้างจาก LABEL_WORDS (ยอมให้มีช่องว่างแทรกกลางคำ)
const LABEL_WORD_PATTERN = [...LABEL_WORDS]
  .sort((a, b) => b.length - a.length)
  .map((word) => cleanText(word).split('').map((char) => (char === '.' ? '\\.' : char)).join('\\s*'))
  .join('|');
const LABEL_WITH_WORD = new RegExp(`^(${LABEL_WORD_PATTERN})\\s*((?:\\d{1,3}\\.)*\\d{1,3})(?!\\d)`, 'i');


function findLabels(columns) {
  const labels = [];
  for (const column of columns) {
    for (const line of column.lines) {
      const place = { y: line.y, size: line.size, column: column, line: line };

      const first = readLabel(line.text) || readBareNumber(line, column);
      if (first) labels.push({ ...place, ...first, x: line.x, startsLine: true });

      // เลขที่อยู่กลางบรรทัด เช่น "1. 5 เมตร      2. 10 เมตร" ต้องมีที่ว่างข้างหน้าพอสมควร
      for (const match of line.text.matchAll(/(?<=\s)\S/g)) {
        const x = line.letters[match.index].x;
        const before = line.letters.slice(0, match.index).findLast((letter) => letter.char !== ' ');
        if (!before || x - before.x < line.size) continue;

        const label = readLabel(line.text.slice(match.index));
        const isDecimal = label && !label.word && label.prefix;
        if (label && !isDecimal) labels.push({ ...place, ...label, x: x, startsLine: false });
      }
    }
  }
  return labels;
}

// เลขข้อที่ลืมใส่จุด เช่น "3 กำหนดให้..." นับเฉพาะเมื่อหน้านี้มี "4." ย่อหน้าเท่ากันอยู่ข้างล่าง
function readBareNumber(line, column) {
  const match = line.text.match(/^(\d{1,2})\s+[ก-๙a-z]{2}/i);
  if (!match) return null;

  const number = Number(match[1]);
  const hasNext = column.lines.some((other) => {
    const label = other.y > line.y && Math.abs(other.x - line.x) < line.size * 0.3 && readLabel(other.text);
    return label && !label.word && !label.prefix && label.number === number + 1;
  });
  return hasNext ? makeLabel('', match[1]) : null;
}

function buildChains(labels) {
  const chains = [];
  let open = [];  // ชุดที่ยังต่อเลขได้ ตัวท้ายสุดคือชุดล่าสุด

  for (const label of labels) {
    // เจอเลขที่ย่อหน้าน้อยกว่า แปลว่าชุดที่ย่อหน้าลึกกว่าจบไปแล้ว
    // (ชุดที่มีคำนำหน้า เช่น "ตัวอย่าง 3.1" ต่อได้ตลอด ไม่ว่าจะมีอะไรคั่น)
    if (label.startsLine && !label.word) {
      open = open.filter((chain) => (
        chain.word || sameIndent(chain, label) || chain.x < indentOf(label) || canContinue(chain, label)
      ));
    }

    const chain = open.findLast((other) => canContinue(other, label));
    if (!chain && isRepeated(label, chains)) continue;

    if (chain) {
      chain.labels.push(label);
      const position = open.indexOf(chain);
      if (!chain.word) open = open.filter((other, i) => other.word || i <= position);
    } else if (label.startsLine || label.word) {
      const newChain = {
        labels: [label],
        word: label.word,
        prefix: label.prefix,
        x: indentOf(label),
        heading: null,
        type: null,
      };
      chains.push(newChain);
      open.push(newChain);
    }
  }
  return chains.filter((chain) => !isMention(chain, chains));
}

function canContinue(chain, label) {
  const last = chain.labels[chain.labels.length - 1];
  const nextNumber = label.word === chain.word && label.prefix === chain.prefix && label.number === last.number + 1;
  if (!nextNumber) return false;
  if (label.word && !isAnswerTable(label)) return true;

  // เลขอย่าง 1.13 ที่ต่อจาก 1.12 ในหน้าก่อน แทบไม่บังเอิญ ไม่ต้องดูย่อหน้า
  if (label.prefix && label.startsLine && label.column.index === last.column.index + 1) return true;
  return label.startsLine ? sameIndent(chain, label) : last.line === label.line;
}

// "ข้อ1 = 4  ข้อ2 = 3" เป็นตารางเฉลย ต้องดูตำแหน่งด้วยเหมือนเลขธรรมดา
function isAnswerTable(label) {
  return /^\S*\s*\d+\s*=/.test(label.line.text);
}

// แค่พูดถึงข้อเก่า ไม่ใช่โจทย์ เช่น "...ในตัวอย่าง 3.4 ที่กำหนดให้..."
// (ถ้าเป็นเลข 1 อาจเป็นการเริ่มชุดใหม่ ต้องรอดูว่ามีข้อ 2 ตามมาไหม ที่ isMention)
function isRepeated(label, chains) {
  // บางไฟล์มีข้อความเดียวกันซ้อนกันหลายชั้น ตาเห็นแค่ชั้นเดียว
  const isCopy = (other) => (
    other.column === label.column && other.number === label.number && other.prefix === label.prefix &&
    other.startsLine && label.startsLine && label.line.text.length > 12 &&
    other.line.text.slice(0, 12) === label.line.text.slice(0, 12)
  );
  if (chains.some((chain) => chain.labels.some(isCopy))) return true;

  return Boolean(label.word) && label.number > 1 && chains.some((chain) => (
    chain.word === label.word && chain.prefix === label.prefix &&
    chain.labels.some((item) => item.number === label.number)
  ));
}

// ชุดที่มีเลขเดียว และเลขนั้นซ้ำกับชุดก่อน หรือเป็นจำนวนธรรมดา เช่น "ตัวอย่าง 100 คน"
function isMention(chain, chains) {
  const label = chain.labels[0];
  if (!chain.word || chain.labels.length > 1) return false;

  // "...in Exercise 1.12 have..." ที่ข้อ 1.12 มีอยู่แล้ว
  const isInSentence = !label.startsLine && label.number > 1;
  if (isInSentence && chains.some((other) => other !== chain && other.prefix === chain.prefix &&
    other.labels.some((item) => item.number === label.number))) return true;

  return chains.some((other) => {
    if (other === chain || other.word !== chain.word) return false;
    const isAmount = !chain.prefix && other.prefix && other.labels.length > 1;
    const isOld = other.prefix === chain.prefix && isBefore(other.labels[0], label) &&
      other.labels.some((item) => item.number === label.number);
    return isAmount || isOld;
  });
}

function indentOf(label) {
  return label.x - label.column.left;
}

// ย่อหน้าเท่ากันไหม (ยอมให้ต่างได้นิดหน่อย เพราะ "9." กับ "10." กว้างไม่เท่ากัน)
function sameIndent(chain, label) {
  const last = chain.labels[chain.labels.length - 1];
  const nextSlide = isSlide(label.column.page) && last.column !== label.column;
  const isClose = (a, b) => Math.abs(a - b) < label.size * 0.6;
  const underLast = last.column === label.column && isClose(last.x, label.x);
  return nextSlide || underLast || isClose(chain.x, indentOf(label)) ||
    isClose(fromMargin(chain.labels[0].x, chain.labels[0]), fromMargin(label.x, label));
}

// ระยะจากขอบซ้ายของตัวหนังสือในหน้านั้น
function fromMargin(x, label) {
  return x - label.column.margin;
}

function isBefore(a, b) {
  if (a.column !== b.column) return a.column.index < b.column.index;
  return a.y < b.y || (a.y === b.y && a.x < b.x);
}


// ---------- 3 และ 4. ชุดไหนเป็นโจทย์ ชุดไหนเป็นเฉลย ----------

// ได้ 2 อย่าง: chains = ชุดที่เป็นโจทย์หรือเฉลย, sections = ชุดของหัวข้อหรือเนื้อหา
function findChains(columns, pageMarks) {
  let chains = buildChains(findLabels(columns)).filter((chain, i, all) => !isCaption(chain, all));

  // "แบบฝึกหัด 2.1" ที่มีข้อ 1. 2. 3. อยู่ข้างใน เป็นหัวข้อ ไม่ใช่ข้อ
  for (const chain of chains) chain.inner = chains.filter((other) => isBetween(other, chain));
  chains = chains.filter((chain) => !(isExerciseWord(chain.word) && hasLongList(chain, chains, columns)));

  for (const chain of chains) {
    chain.heading = findHeading(chain);
    chain.inner = chains.filter((other) => isBetween(other, chain));
    chain.parent = findParent(chain, chains);  // เช่น ชุด 2.1 2.2 2.3 มี parent เป็นชุด 1. 2. 3.
  }

  // ถ้าเป็นหัวข้อจริง หัวข้ออื่นในชุดเดียวกันก็ควรมีข้ออยู่ข้างในด้วย
  for (const chain of chains) {
    const children = chains.filter((other) => other.parent === chain);
    if (children.length < chain.labels.length / 3) children.forEach((child) => { child.parent = null; });
  }

  const mainChains = chains.filter((chain) => !chains.some((other) => isInside(chain, other)));
  for (const chain of mainChains) {
    const isSection = mainChains.some((other) => other.parent === chain || isHeadingOf(chain, other) || (
      other.word && !chain.word && chain.inner.includes(other)
    )) || (!chain.word && mainChains.some((other) => other.word && isAround(chain, other)))
      || isTopicBetweenExamples(chain, mainChains) || isChoiceList(chain);
    chain.isSection = isSection;
    chain.hasChoices = countChoices(chain, columns) >= chain.labels.length / 2;
    chain.type = isSection ? null : guessChainType(chain, columns);
  }

  // หัวข้อย่อยของหัวข้อเดียวกันมักเป็นชนิดเดียวกัน เช่น ชุด 2.1 เป็นโจทย์ ชุด 6.1 ก็น่าจะเป็นโจทย์
  for (const chain of mainChains.filter((item) => item.parent && !item.type)) {
    const sisters = mainChains.filter((other) => other.parent === chain.parent);
    const questions = sisters.filter((other) => other.type === 'question');
    if (questions.length >= sisters.length / 3) chain.type = 'question';
  }

  // เลขต่อจากชุดโจทย์ก่อนหน้า แต่ข้ามไปบ้าง (ข้อที่หายไปอาจเป็นรูป) เช่น 1-5 แล้วต่อด้วย 10-13
  mainChains.forEach((chain, i) => {
    const before = mainChains.slice(0, i).findLast((other) => !other.word && !other.prefix && !other.isSection);
    if (chain.type || chain.isSection || chain.word || chain.prefix || !before) return;
    const last = before.labels[before.labels.length - 1];
    const first = chain.labels[0];
    const isNear = first.column.index - last.column.index <= 3;
    if (before.type === 'question' && isNear && first.number > last.number) chain.type = 'question';
  });

  // หน้าที่ผู้ใช้เลือกไว้แล้ว ให้เชื่อผู้ใช้
  const pageOf = (chain) => chain.labels[0].column.page.number;
  const guessedPages = mainChains.filter((chain) => chain.type).map(pageOf);
  for (const chain of mainChains.filter((item) => !item.isSection)) {
    const marksOfChain = chain.labels.map((label) => pageMarks[label.column.page.number - 1]);
    const mark = marksOfChain.find((item) => item !== 'none');
    if (mark && (chain.type || !guessedPages.includes(pageOf(chain)))) chain.type = mark;
  }

  // ทั้งไฟล์ไม่มีอะไรบอกเลย (เช่น ใบงานที่มีแต่เลขข้อ) ให้ถือว่าเป็นโจทย์ทั้งหมด
  const noMarks = columns.every((column) => pageMarks[column.page.number - 1] === 'none');
  const nothingFound = noMarks && mainChains.every((chain) => !chain.type);
  if (nothingFound) {
    mainChains.forEach((chain) => { chain.type = chain.isSection ? null : 'question'; });
  }

  nameGroups(mainChains.filter((chain) => chain.type === 'question'));
  return {
    chains: mainChains.filter((chain) => chain.type),
    sections: mainChains.filter((chain) => !chain.type),
  };
}

// ตั้งชื่อชุด (chain.group) ให้จอ "ทุกข้อ" ชื่อที่ซ้ำกันจะเติม (2) (3) ต่อท้าย
function nameGroups(chains) {
  const used = [];  // { name, group, last: เลขข้อสุดท้าย }
  for (const chain of chains) {
    const name = groupName(chain);
    const same = used.filter((item) => item.name === name);
    const before = same[same.length - 1];
    const last = chain.labels[chain.labels.length - 1].number;

    // เลขข้อเดินต่อจากชุดก่อน เช่น 1-5 แล้ว 10-13 ถือว่าเป็นชุดเดิม
    if (before && chain.labels[0].number > before.last) {
      chain.group = before.group;
      before.last = last;
    } else {
      chain.group = before ? `${name} (${same.length + 1})` : name;
      used.push({ name: name, group: chain.group, last: last });
    }
  }
}

function groupName(chain) {
  // "ตัวอย่าง 7.1–7.6"
  if (chain.word) {
    const isExample = EXAMPLE_WORDS.some((word) => cleanText(word) === chain.word);
    const numbers = [chain.labels[0], chain.labels[chain.labels.length - 1]].map(fullNumber);
    return (isExample ? 'ตัวอย่าง' : 'โจทย์') + (chain.prefix ? ` ${[...new Set(numbers)].join('–')}` : '');
  }
  // ข้อ 2.1 2.2 2.3 อยู่ใต้หัวข้อ "2. สมการแยกตัวแปรได้"
  if (chain.parent) {
    return readableText(chain.parent.labels.findLast((label) => fullNumber(label) === chain.prefix).line);
  }
  return chain.heading ? readableText(chain.heading.line) : 'โจทย์';
}

// ป้ายใต้รูป เช่น "ข้อ 4      ข้อ 5" ที่ข้อ 4. กับ 5. อยู่ข้างบนแล้ว
function isCaption(chain, chains) {
  return Boolean(chain.word) && chain.labels.every((label) => {
    const isBare = readLabel(label.line.text) && !cleanText(label.line.text).replaceAll(chain.word, '').match(/[^\d.]/);
    return isBare && chains.some((other) => !other.word && other.labels.some((item) => (
      item.column === label.column && item.number === label.number && item.y < label.y
    )));
  });
}

// หัวข้อย่อยของเนื้อหา เช่น "4.3.1 ..." ที่แทรกอยู่ระหว่าง "ตัวอย่าง 4.12" กับ "ตัวอย่าง 4.13"
function isTopicBetweenExamples(chain, chains) {
  return Boolean(chain.prefix) && !chain.word && !chain.heading &&
    chains.some((other) => other.word && isAround(other, chain));
}

// ชุด 1. 2. 3. 4. ที่เป็นตัวเลือกของคำถามข้อเดียวในสไลด์ ไม่ใช่ 4 ข้อ
function isChoiceList(chain) {
  const { page } = chain.labels[0].column;
  const text = page.lines.map((line) => cleanText(line.text)).join('');
  return !chain.word && !chain.heading && chain.labels.length <= 5 && isSlide(page) &&
    chain.labels.every((label) => label.column.page === page) &&
    hasChoiceQuestion(page) && !text.includes(cleanText('ต่อไปนี้'));
}

// ใน chain มี "7.5 แบบฝึกหัด" ที่เป็นหัวข้อของ other ไหม
function isHeadingOf(chain, other) {
  return Boolean(other.heading) && chain.labels.some((label) => label.line === other.heading.line);
}

function isExerciseWord(word) {
  return EXERCISE_WORDS.some((item) => cleanText(item) === word);
}

// ชุดนี้มีรายการ 1. 2. 3. อยู่ข้างใน หรืออยู่ต่อจากข้อสุดท้ายไหม
function hasLongList(chain, chains, columns) {
  const last = chain.labels[chain.labels.length - 1];
  return chains.some((other) => !other.word && other.labels.length >= 2 && other.prefix !== chain.prefix && (
    chain.inner.includes(other) ||
    (isBefore(last, other.labels[0]) && other.labels[0].column.index - last.column.index <= 1)
  ) && !linesBetween(columns, last, other.labels[0]).some((line) => startsWithAnswer(line.text)));
}

// chain ครอบ other อยู่ไหม (เริ่มก่อน แล้วยังมีข้อหลังจาก other เริ่ม)
function isAround(chain, other) {
  const first = other.labels[0];
  return isBefore(chain.labels[0], first) && chain.labels.some((label) => isBefore(first, label));
}

// ชุด 2.1 2.2 ที่ขึ้นต้นชิดซ้ายพอ ๆ กับ "2." แปลว่า "2." เป็นชื่อหัวข้อ ไม่ใช่โจทย์
// (ถ้า 2.1 ย่อหน้าไปตรงกับเนื้อความของ "2." แปลว่าเป็นข้อย่อยของโจทย์ข้อ 2)
function findParent(chain, chains) {
  if (!chain.prefix || chain.word) return null;
  const first = chain.labels[0];

  // หา "2." ตัวที่อยู่ก่อนหน้าและใกล้ที่สุด
  const label = chains
    .filter((other) => !other.word)
    .flatMap((other) => other.labels)
    .filter((other) => fullNumber(other) === chain.prefix && isBefore(other, first))
    .sort((a, b) => (isBefore(a, b) ? 1 : -1))[0];
  if (!label) return null;

  // เลข 2 หลักยื่นไปทางซ้ายนิดหน่อย เลยยอมให้คลาดได้
  const start = textStart(label) - first.size * 0.6;
  const isIndented = first.x >= start || fromMargin(first.x, first) >= fromMargin(start, label);
  if (isIndented) return null;
  return chains.find((other) => other.labels.includes(label));
}

// ตำแหน่งที่เนื้อความเริ่ม หลังเลขข้อ
function textStart(label) {
  const { text, letters } = label.line;
  const afterNumber = text.match(/^[*•]?\s*\(?\s*[\d.]*\s*[.)]?/)[0].length;
  const letter = letters.slice(afterNumber).find((item) => item.char !== ' ');
  return letter ? letter.x : label.x;
}

function fullNumber(label) {
  return label.prefix ? `${label.prefix}.${label.number}` : String(label.number);
}

function isDeeper(chain, other) {
  return chain.x > other.x + chain.labels[0].size * 0.6;
}

// ชุด child อยู่ระหว่างข้อ 2 ข้อที่ติดกันของ parent ไหม
function isBetween(child, parent) {
  const first = child.labels[0];
  const last = child.labels[child.labels.length - 1];
  if (child === parent || !isBefore(parent.labels[0], first)) return false;

  const next = parent.labels.find((label) => isBefore(first, label));
  return Boolean(next) && isBefore(last, next);
}

// ชุด child เป็นตัวเลือกหรือข้อย่อยของ parent ไหม
function isInside(child, parent) {
  if (child === parent || child.parent) return false;
  if (child.word) {
    // "ข้อ 1" "ข้อ 2" ที่อยู่ในเนื้อหาระหว่างตัวอย่าง มักเป็นบทพิสูจน์หรือคำอธิบาย
    return child.word === cleanText('ข้อ') && isPartOfExample(child) &&
      Boolean(parent.word) && !isExerciseWord(parent.word) && parent.inner.includes(child);
  }
  if (parent.inner.includes(child)) {
    if (parent.word) return isPartOfExample(child);
    return !(child.heading && child.labels.length > 5) && child.x > parent.x - child.labels[0].size * 0.6;
  }

  // ชุดที่อยู่หลังข้อสุดท้าย เช่น ตัวเลือกของข้อสุดท้าย
  const last = parent.labels[parent.labels.length - 1];
  const first = child.labels[0];
  if (child.heading || !isBefore(last, first)) return false;
  if (first.column.index - last.column.index > 1) return false;
  if (isSlide(first.column.page) && first.column !== last.column) return false;

  const sameAsChoices = parent.inner.some((other) => Math.abs(other.x - child.x) < first.size * 0.6);
  return isDeeper(child, parent) || sameAsChoices;
}

// ชุดเลขที่อยู่ระหว่าง "ตัวอย่าง 3.1" กับ "ตัวอย่าง 3.2" เป็นข้อย่อยของตัวอย่าง
// ยกเว้นชุดที่มีหัวข้อโจทย์ของตัวเอง
function isPartOfExample(child) {
  return !(child.heading && child.heading.type === 'question');
}

// หาหัวข้อที่อยู่เหนือข้อแรก เช่น "แบบฝึกหัด" หรือ "เฉลย"
function findHeading(chain) {
  const { column, line } = chain.labels[0];
  const position = column.lines.indexOf(line);
  for (let i = position - 1; i >= 0; i--) {
    const above = column.lines[i];
    const label = readLabel(above.text);
    if (label && !label.word && !isNumberedHeading(above.text)) return null;

    // คำว่าเฉลยต้องอยู่ใกล้ ๆ ข้อแรก ไกลกว่านั้นมักเป็นคำอธิบายวิธีใช้
    const type = headingType(above.text);
    if (type === 'question' || (type === 'answer' && position - i <= 3)) {
      return { type: type, column: column, x: above.x, y: above.y, size: above.size, line: above };
    }
  }
  return null;
}

function headingType(text) {
  const clean = removeIgnoredWords(cleanText(text));
  if (clean.length > LONGEST_HEADING) return null;

  // คำอยู่กลางประโยคยาว ๆ มักเป็นคำอธิบาย ไม่ใช่หัวข้อ
  const isShort = clean.length <= LONGEST_OTHER_HEADING && !clean.endsWith('.');
  const isHeading = (words) => includesWord(clean, words) && (isShort || startsWithWord(clean, words));
  if (isHeading(ANSWER_WORDS)) return 'answer';
  if (isHeading(QUESTION_HEADINGS)) return 'question';
  return null;
}

// ขึ้นต้นด้วยคำไหนในรายการไหม (ยอมให้มีเลขหัวข้อนำหน้า เช่น "7.5 แบบฝึกหัด")
function startsWithWord(clean, words) {
  const name = clean.replace(/^[\d.)(]+/, '');
  return words.some((word) => name.startsWith(cleanText(word)));
}

// บรรทัดที่มีแค่ชื่อหัวข้อคำเดียว เช่น "โจทย์" หรือ "เฉลย"
function isBareHeading(text) {
  return [...QUESTION_HEADINGS, ...ANSWER_WORDS].some((word) => cleanText(word) === cleanText(text));
}

// หัวข้อที่มีเลขนำหน้า เช่น "7.5 แบบฝึกหัด"
function isNumberedHeading(text) {
  return headingType(text) === 'question' && startsWithWord(cleanText(text), QUESTION_HEADINGS);
}

function guessChainType(chain, columns) {
  // "1. เฉลย ข." แบบนี้เป็นเฉลยแน่นอน
  const answers = chain.labels.filter((label) => {
    const text = cleanText(label.line.text).replace(/^[^.)]*[.)]/, '');
    return label.startsLine && startsWithAnswer(text);
  });
  if (answers.length > chain.labels.length / 2) return 'answer';

  if (chain.word && !isAnswerTable(chain.labels[0])) return 'question';
  if (chain.heading) return chain.heading.type;
  if (chain.hasChoices) return 'question';
  if (chain.prefix && chain.labels.length < 2) return null;  // น่าจะเป็นทศนิยม เช่น "2.5 เมตร"

  const withWord = chain.labels.filter((label) => (
    firstLines(label).some((line) => includesWord(cleanText(line.text), QUESTION_WORDS))
  ));
  return withWord.length >= chain.labels.length / 3 ? 'question' : null;
}

// 3 บรรทัดแรกของข้อ (หยุดถ้าเจอเลขข้ออื่น)
function firstLines(label) {
  const { lines } = label.column;
  const start = lines.indexOf(label.line);
  const result = [label.line];
  for (const line of lines.slice(start + 1, start + 3)) {
    if (readLabel(line.text)) break;
    result.push(line);
  }
  return result;
}

function startsWithAnswer(text) {
  const clean = removeIgnoredWords(cleanText(text));
  return ANSWER_STARTS.some((word) => clean.startsWith(cleanText(word)));
}

// มีกี่ข้อที่มีตัวเลือก (1. 2. 3. 4. หรือ ก. ข. ค. ง. หรือ a. b. c. d.)
function countChoices(chain, columns) {
  return chain.labels.filter((label, i) => {
    const next = chain.labels[i + 1];
    const numbered = chain.inner.some((inner) => (
      inner.labels.length >= 4 && inner.labels.length <= 5 &&
      isBefore(label, inner.labels[0]) && (!next || isBefore(inner.labels[0], next))
    ));
    return numbered || linesBetween(columns, label, next).some(startsWithLetterChoice);
  }).length;
}

function startsWithLetterChoice(line) {
  return /^\(?\s*[กa]\s*[.)]/i.test(line.text);
}

// ทุกบรรทัดตั้งแต่เลขข้อนี้ ถึงก่อนเลขข้อถัดไป (ไม่มีข้อถัดไป = ถึงจบคอลัมน์)
function linesBetween(columns, label, next) {
  const lastIndex = next ? next.column.index : label.column.index;
  return columns.slice(label.column.index, lastIndex + 1).flatMap((column) => (
    column.lines.filter((line) => {
      const afterStart = column !== label.column || line.y >= label.y;
      const beforeEnd = !next || column !== next.column || line.y < next.y;
      return afterStart && beforeEnd;
    })
  ));
}


// ---------- 5. คิดกรอบ ----------

// ได้รายการกรอบแบบนี้
//   { page: 3, type: 'question', number: 5, chain: ชุดของข้อนี้, box: {...},
//     covers: เฉลยท้ายโจทย์ที่ต้องปิด, lead: คำสั่งที่ใช้ร่วมกันหลายข้อ,
//     continued: true ถ้าเป็นส่วนต่อของข้อเดิม, inRow: true ถ้าอยู่ข้างกันในแถวเดียว }
function planCuts(columns, chains, sections) {
  const stops = findStops(columns, chains, sections);
  const pieces = [];
  for (const chain of chains) {
    const lead = findLead(chain);
    for (const label of chain.labels) {
      const problem = planProblem(columns, chain, label, stops);
      if (lead && problem.length > 0) problem[0].lead = lead;
      pieces.push(...problem);
    }
  }

  // สไลด์ที่มีข้อเดียวและเลขข้ออยู่ซ้ายสุด ใช้ทั้งหน้าเลย
  for (const piece of pieces) {
    const alone = pieces.filter((other) => other.page === piece.page).length === 1;
    const { page } = columns.find((column) => column.page.number === piece.page);
    if (alone && isSlide(page) && !piece.chain.word) {
      piece.box = { x: 0, y: 0, width: 1, height: 1 };
      if (piece.type === 'question') piece.covers = [...piece.covers, ...findWorkingCovers(page)];
    }
  }
  return pieces;
}

// จุดที่ข้อก่อนหน้าต้องจบ: เลขข้อทุกตัว หัวข้อ และเนื้อหาที่ขึ้นใหม่ เช่น "บทนิยาม"
function findStops(columns, chains, sections) {
  const labels = [...chains, ...sections].flatMap((chain) => chain.labels.filter((label) => (
    label.startsLine || label.word
  )));
  const headings = chains.map((chain) => chain.heading).filter(Boolean);
  const contents = columns.flatMap((column) => column.lines
    .filter((line) => CONTENT_WORDS.some((word) => cleanText(line.text).startsWith(cleanText(word))))
    .map((line) => ({ column: column, x: line.x, y: line.y, size: line.size, line: line })));

  return [...labels, ...headings, ...contents].filter((place) => place.column.ink);
}

// กรอบทั้งหมดของ 1 ข้อ
function planProblem(columns, chain, label, stops) {
  const sides = findSides(chain, label, stops);
  const start = { ...label, ...sides };
  const top = findTop(start);
  const stop = findStop(chain, start, stops);

  const endsHere = stop && stop.column === label.column;
  const bottom = endsHere ? findTop(stop) : label.column.bottom;
  const spans = [{ column: label.column, top: top, bottom: bottom, ...sides }];

  if (!endsHere) {
    const rest = findRest(columns, chain, spans[0], stop);
    if (rest) spans.push(rest);
  }

  const pieces = [];
  if (sides.answerLeft) {
    pieces.push({ ...spans[0], left: sides.answerLeft, right: label.column.right, type: 'answer' });
  }
  let type = chain.type;
  for (const span of spans) {
    const answerTop = (type === 'question') ? findAnswerInside(span, label) : null;
    if (answerTop === null) {
      pieces.push({ ...span, type: type });
    } else {
      pieces.push({ ...span, type: 'question', bottom: answerTop });
      type = 'answer';  // ตั้งแต่ตรงนี้ไปจนจบข้อเป็นเฉลย
      pieces.push({ ...span, type: 'answer', top: answerTop });
    }
  }

  return pieces
    .filter((piece) => linesIn(piece).length > 0)
    .map((piece) => ({ ...piece, bottom: trimBottom(piece) }))
    .map((piece, i) => ({
      page: piece.column.page.number,
      type: piece.type,
      number: label.number,
      chain: chain,
      continued: i > 0 && piece.type === chain.type,
      inRow: sides.inRow,
      box: toBox(piece),
      covers: piece.type === 'question' ? findCovers(piece) : [],
    }));
}

// บรรทัดที่อยู่ในช่วงนี้
function linesIn({ column, top, bottom }) {
  return column.lines.filter((line) => line.y > top && line.y < bottom);
}

// จุดหยุดตัวแรกที่อยู่ถัดจากข้อนี้
function findStop(chain, start, stops) {
  return stops
    .filter((stop) => {
      if (stop.column !== start.column) return stop.column.index > start.column.index;
      const isBelow = stop.y > start.y + start.size / 2;
      return isBelow && stop.x >= start.left && stop.x <= start.right;
    })
    .sort((a, b) => a.column.index - b.column.index || a.y - b.y)[0];
}

// ส่วนที่เหลือของข้อนี้ ที่ไปอยู่บนหน้า (หรือคอลัมน์) ถัดไป
function findRest(columns, chain, span, stop) {
  const next = columns[span.column.index + 1];
  if (!next || !next.ink || isSlide(next.page)) return null;

  // ข้อนี้ต้องยาวเกือบถึงท้ายหน้า
  const end = trimBottom(span);
  if (end === null || end < span.column.page.height * 0.75) return null;

  const stopIsNext = stop && stop.column === next;
  const rest = {
    column: next,
    left: next.left,
    right: next.right,
    top: next.top,
    bottom: stopIsNext ? findTop(stop) : next.bottom,
  };
  rest.top = trimTop(rest);

  // หัวตารางที่พิมพ์ซ้ำทุกหน้า ไม่นับว่าเป็นเนื้อหาของข้อ
  const lines = linesIn(rest).filter((line) => !span.column.lines.some((other) => other.text === line.text));
  if (lines.length === 0) return null;

  // ต้องมีหลักฐานว่าเป็นข้อเดิม จะได้ไม่เผลอเอาเนื้อหาอื่นมา
  if (lines.some((line) => startsWithAnswer(line.text))) return rest;
  if (lines.some((line) => headingType(line.text))) return null;
  if (chain.hasChoices) return lines.some(startsWithChoice) ? rest : null;
  return stopIsNext ? rest : null;
}

function startsWithChoice(line) {
  return Boolean(readLabel(line.text)) || startsWithLetterChoice(line);
}

// ถ้าในข้อมีบรรทัดที่ขึ้นต้นด้วย "วิธีทำ" หรือ "เฉลย" คืนตำแหน่งบรรทัดนั้น
function findAnswerInside(span, label) {
  const line = span.column.lines.find((other) => (
    other !== label.line && other.y > span.top && other.y < span.bottom &&
    other.x >= span.left && other.x <= span.right && startsWithAnswer(other.text)
  ));
  return line ? findTop({ ...span, y: line.y, size: line.size }) : null;
}

// ขอบซ้ายและขวาของข้อ ปกติกว้างเต็มคอลัมน์ ยกเว้นหลายข้ออยู่แถวเดียวกันต้องแบ่งกัน
function findSides(chain, label, stops) {
  const { left, right, page } = label.column;
  const gap = label.size * 0.3;

  // สไลด์ที่วางโจทย์เป็นคอลัมน์ เช่น "Ex. 3      Ex. 4      Ex. 5"
  if (isSlide(page) && chain.word) {
    const nextTo = stops
      .filter((stop) => stop.word && stop.column === label.column)
      .filter((stop) => stop.x > label.x && Math.abs(stop.y - label.y) < label.size)
      .map((stop) => stop.x - gap);
    const nextLeft = Math.min(right, ...nextTo);

    // "แบบฝึกหัด 1" ที่เป็นชื่อสไลด์อยู่ตรงกลาง โจทย์ข้างล่างกว้างเต็มหน้า
    const answerLeft = findAnswerBeside(label, nextLeft);
    if (answerLeft && chain.type === 'question') {
      return { left: Math.max(left, label.x - gap), right: answerLeft, inRow: false, answerLeft: answerLeft };
    }
    const isAlone = !stops.some((stop) => stop.word && stop.column === label.column && stop.line !== label.line);
    const isTitle = label.column.lines.some((line) => line.y > label.y && line.x < label.x - label.size * 2);
    if (isAlone && (isTitle || isExerciseWord(chain.word)) && nextTo.length === 0) return { left: left, right: right, inRow: false };
    return { left: Math.max(left, label.x - gap), right: skipDivider(label, nextLeft), inRow: false };
  }

  // ตารางเฉลย เช่น "ข้อ1 = 4   ข้อ2 = 3"
  const row = chain.labels.filter((other) => other.line === label.line);
  if (row.length === 1) return { left: left, right: right, inRow: false };

  const next = row[row.indexOf(label) + 1];
  const lineEnd = Math.min(right, label.line.right + gap);
  return { left: label.x - gap, right: next ? next.x - gap : lineEnd, inRow: true };
}

// สไลด์ที่มีรูปโจทย์อยู่ซ้าย แล้ว "วิธีทำ" อยู่ขวา: ได้ขอบซ้ายของวิธีทำ
function findAnswerBeside(label, right) {
  const starts = label.column.lines
    .filter((line) => line.y > label.y - label.size)
    .flatMap((line) => line.parts)
    .filter((part) => part.x > label.x + label.size * 4 && part.x < right)
    .filter((part) => startsWithAnswer(part.text))
    .map((part) => part.x - label.size * 0.5);
  return starts.length > 0 ? Math.min(...starts) : null;
}

// ถ้ามีเส้นแนวตั้งคั่นระหว่างคอลัมน์ ให้ขอบขวาอยู่ก่อนถึงเส้น
function skipDivider(label, right) {
  const { column, size, y } = label;
  const height = (column.bottom - y) * 0.6;
  for (let x = right; x > right - size * 3; x -= 1) {
    let rowsWithInk = 0;
    for (let i = 1; i <= 10; i++) {
      if (hasInk({ column: column, left: x - 2, right: x + 2 }, y + (height * i) / 10)) rowsWithInk++;
    }
    if (rowsWithInk === 10) return x - 6;
  }
  return right;
}

// คำสั่งที่ใช้ร่วมกันทั้งชุด เช่น "จงหาค่าของลิมิตต่อไปนี้" ที่อยู่ก่อนข้อแรก
// ข้อที่มีแต่สมการจะได้รู้ว่าโจทย์ให้ทำอะไร
function findLead(chain) {
  const first = chain.labels[0];
  if (chain.type !== 'question' || chain.word) return null;

  const { column } = first;
  const above = chain.parent
    ? chain.parent.labels.findLast((label) => fullNumber(label) === chain.prefix)
    : chain.heading;
  if (!above || above.column !== column) return null;

  const lines = column.lines.slice(column.lines.indexOf(above.line) + 1, column.lines.indexOf(first.line));
  const isCommand = lines.some((line) => (
    includesWord(removeIgnoredWords(cleanText(line.text)), LEAD_WORDS)
  ));
  if (!isCommand) return null;

  const span = { column: column, left: column.left, right: column.right };
  const top = findTop({ ...span, y: lines[0].y, size: lines[0].size });
  const bottom = trimBottom({ ...span, top: top, bottom: findTop(first) });
  return bottom === null ? null : { page: column.page.number, box: toBox({ ...span, top: top, bottom: bottom }) };
}

function toBox({ column, left, right, top, bottom }) {
  const { width, height } = column.page;
  return {
    x: left / width,
    y: top / height,
    width: (right - left) / width,
    height: (bottom - top) / height,
  };
}


// ---------- ปิดเฉลยท้ายโจทย์ เช่น [Ans: 4.16 V] และท้ายกระดาษที่ติดมา ----------

function findCovers(piece) {
  const { column } = piece;
  const covers = [];
  let unfinished = false;  // วงเล็บเปิดไว้ แต่ยังไม่ปิดในบรรทัดก่อน

  for (const line of column.lines) {
    if (line.y < piece.top || line.y > piece.bottom) continue;

    const starts = unfinished ? [0] : findAnswerStarts(line, piece);
    for (const start of starts) {
      const close = line.text.slice(start).search(/[\])]/);
      const hasBracket = unfinished || /[[(]/.test(line.text[start]);
      const end = (hasBracket && close >= 0) ? start + close + 1 : line.text.length;
      unfinished = hasBracket && close < 0 && !unfinished;  // ต่อไปได้อีกแค่บรรทัดเดียว

      const next = line.letters[end];
      covers.push(makeCover(piece, {
        left: line.letters[start].x - 1,
        right: next ? next.x : Math.min(piece.right, line.right + line.size * 0.3),
        y: line.y,
        size: line.size,
      }));
    }
  }

  // ท้ายกระดาษ (เช่น ชื่อไฟล์ เลขหน้า) ที่ติดมาในข้อ เพราะมีรูปอยู่ข้าง ๆ
  for (const line of column.footer) {
    if (line.y < piece.top || line.y > piece.bottom) continue;
    if (line.x < piece.left || line.right > piece.right) continue;
    covers.push(makeCover(piece, { left: line.x - 1, right: line.right + 1, y: line.y, size: line.size }));
  }
  return covers;
}

// เฉลยเริ่มที่ตัวอักษรตัวที่เท่าไรของบรรทัด: "[Ans: ...]" หรือวงเล็บสีสดท้ายโจทย์สีดำ เช่น (4.74 Hz) สีแดง
function findAnswerStarts(line, piece) {
  const inline = line.text.search(INLINE_ANSWER);
  if (inline >= 0) return [inline];

  const { ink, lines } = piece.column;
  const isColorful = (letters, { y, size }) => letters.length > 1 && ink.isColorful({
    left: letters[0].x,
    right: letters[letters.length - 1].x,
    top: y - size * 0.6,
    bottom: y,
  });
  const firstLine = lines.find((other) => other.y >= piece.top);
  if (isColorful(firstLine.letters.slice(4, 14), firstLine)) return [];  // โจทย์ก็มีสี แยกไม่ออก

  return [...line.text.matchAll(/[[(][^\])]*[\dก-๙a-z][^\])]*[\])]?/gi)]
    .filter((match) => isColorful(line.letters.slice(match.index, match.index + match[0].length), line))
    .map((match) => match.index);
}

// สไลด์ที่อาจารย์แปะวิธีทำไว้ในกล่องสี หรือชี้ข้อที่ถูกด้วยลูกศรสี ได้จุดที่ต้องปิด
// (page.ink ต้องมีแล้ว)
function findWorkingCovers(page) {
  const parts = (page.textLines || page.lines).flatMap((line) => line.parts);  // สูตรที่อ่านจากรูปมักเพี้ยน
  const boxes = page.ink.findColorBoxes();
  let formulas = boxes.filter((box) => isFormulaBox(box, parts, page));
  // เจอกล่องวิธีทำหลายกล่องแล้ว กล่องสั้น ๆ อย่าง "V = 0.1 V" ก็น่าจะเป็นวิธีทำด้วย
  if (formulas.length >= 2) formulas = boxes.filter((box) => isFormulaBox(box, parts, page, true));
  const arrows = boxes.filter((box) => isChoiceMark(box, page));

  // มีลูกศรข้อเดียวคือชี้คำตอบ ถ้ามีทุกข้อเป็นแค่ลายตกแต่ง
  return [...formulas, ...(arrows.length === 1 ? arrows : [])].map((box) => {
    const span = { left: box.left - 3, right: box.right + 3, top: box.top - 3, bottom: box.bottom + 3 };
    return {
      ...toBox({ column: { page: page }, ...span }),
      color: page.ink.colorAt(span.left - 3, (box.top + box.bottom) / 2),
    };
  });
}

// กล่องสีที่ข้างในมีแต่สูตร เช่น "V = IR = 3 V" (ถ้ามีคำอ่าน มักเป็นหัวข้อหรือตัวโจทย์)
function isFormulaBox(box, parts, page, allowShort = false) {
  const { left, right, top, bottom, share } = box;
  const isSmall = (right - left) * (bottom - top) < page.width * page.height * 0.25;
  if (share < 0.4 || !isSmall) return false;

  const inside = parts.filter((part) => {
    const x = (part.x + part.right) / 2;
    const y = part.y - part.size * 0.3;
    return x > left && x < right && y > top && y < bottom;
  });
  const text = inside.map((part) => part.text).join(' ');
  const letters = text.replace(/[^a-z0-9α-ω]/gi, '');
  if (letters.length < 3 || /[ก-๙]|[a-z]{4}/i.test(text)) return false;

  // ต้องมีเครื่องหมาย = (\uF03D คือ = ในฟอนต์ Symbol) และไม่ใช่แค่ป้ายบนรูป เช่น "m = 2 kg"
  const signs = text.match(/[=\uF03D]/g) || [];
  const isLabel = signs.length === 1 && /[=\uF03D][\s\d.]*[a-zµΩ]{0,3}\s*$/i.test(text);
  if (signs.length === 0 || (isLabel && !allowShort)) return false;

  // ไฮไลต์กลางประโยคของโจทย์ จะมีตัวหนังสือติดอยู่ข้างหน้า
  return !parts.some((part) => (
    !inside.includes(part) && part.text.trim() !== '' && part.y > top && part.y < bottom &&
    part.right <= left + part.size * 0.3 && left - part.right < part.size * 0.4
  ));
}

// เครื่องหมายสีเล็ก ๆ ที่อยู่ท้ายตัวเลือก เช่น ลูกศรชี้ข้อที่ถูก
function isChoiceMark({ left, right, top, bottom, share }, page) {
  return share > 0.35 && page.lines.some((line) => {
    const { size, y } = line;
    const isSmall = right - left < size * 3 && bottom - top < size * 2;
    const isBeside = top < y && bottom > y - size * 0.7 &&
      line.parts.some((part) => part.right < left && left - part.right < size * 3);
    const choice = line.letters.filter((letter) => letter.x < left);
    return isSmall && isBeside && choice.length < LONGEST_CHOICE && readLabel(line.text)?.number <= 5;
  });
}

// ขยายที่ปิดขึ้นและลงจนพ้นตัวหนังสือ เผื่อเฉลยเป็นเศษส่วน
function makeCover({ column }, { left, right, y, size }) {
  const span = { column: column, left: left, right: right };
  let top = y - size * 0.9;
  let bottom = y + size * 0.3;
  while (top > y - size * 1.8 && hasInk(span, top)) top -= 1;
  while (bottom < y + size * 1.2 && hasInk(span, bottom)) bottom += 1;

  return { ...toBox({ ...span, top: top, bottom: bottom }), color: column.ink.colorAt(left, top) };
}


// ---------- ดูจุดที่มีหมึก เพื่อไม่ให้ตัดโดนรูปหรือตัวหนังสือ ----------

// เติม column.ink (ไว้ถามว่าตรงไหนมีหมึก) กับ column.top และ column.bottom (ขอบของเนื้อหา)
async function measureColumn(pdf, column, samples) {
  const { page, header, footer } = column;
  if (!page.ink) page.ink = await readInk(pdf, page.number, samples, page.isScan);
  column.ink = page.ink;
  column.top = Math.max(0, ...header.map((line) => line.y + line.size * 0.5));
  column.bottom = page.height;

  // ข้ามเส้นใต้หัวกระดาษ (ถ้ามี) แต่ต้องไม่เลยบรรทัดแรกของเนื้อหา
  const firstLine = column.lines[0];
  const limit = firstLine ? firstLine.y - firstLine.size * 1.2 : page.height;
  for (const line of header) {
    for (let y = line.y + line.size * 0.5; y < Math.min(line.y + line.size * 1.5, limit); y += 1) {
      if (y >= column.top && hasInk({ column: column }, y)) column.top = y + 2;
    }
  }

  if (footer.length > 0) {
    const footerTop = Math.min(...footer.map((line) => line.y - line.size * 1.2));
    const footerEnd = Math.max(...footer.map((line) => line.y + line.size * 0.6));

    // เอกสารบางหน้ามีรูปยาวเลยท้ายกระดาษลงไป ถ้าเป็นแบบนั้นไม่ตัดท้ายกระดาษออก
    const below = { column: column, left: 0, right: page.width, top: footerEnd, bottom: page.height };
    if (isSlide(page) || trimBottom(below) === null) column.bottom = footerTop;
  }
}

function hasInk({ column, left = column.left, right = column.right }, y) {
  return column.ink.hasInk(y, left, right);
}

// ขอบบนของข้อ: เลื่อนขึ้นจากเลขข้อจนเจอแถวว่าง จะได้ไม่ตัดโดนสระหรือเศษส่วน
function findTop(place) {
  const { column, y, size } = place;
  const enoughSpace = size * 0.2;  // ช่องว่างแคบกว่านี้ อาจเป็นช่องระหว่างพยัญชนะกับวรรณยุกต์
  let blank = 0;

  for (let top = y - size * 0.7; top > y - size * 2; top -= 1) {
    if (top <= column.top) return column.top;
    blank = hasInk(place, top) ? 0 : blank + 1;
    if (blank >= enoughSpace) return top;
  }

  // บรรทัดชิดกันจนไม่มีแถวว่าง: ตัดใต้ตัวหนังสือของบรรทัดก่อนหน้า
  const above = column.lines.findLast((line) => line.y < y - size * 0.8);
  const underAbove = above ? Math.min(above.y + above.size * 0.35, y - size * 0.7) : 0;
  return Math.max(column.top, y - size * 1.3, underAbove);
}

// ตัดที่ว่างด้านบนทิ้ง ส่วนที่ต่อจากหน้าก่อนจะได้ชิดกัน
function trimTop(span) {
  for (let y = span.top + 1; y < span.bottom; y += 1) {
    if (hasInk(span, y)) return Math.max(span.top, y - 5);
  }
  return span.top;
}

// ขอบล่างของข้อ: ตัดที่ว่างด้านล่างทิ้ง ได้ null ถ้าว่างทั้งหมด
function trimBottom(span) {
  for (let y = span.bottom - 1; y > span.top; y -= 1) {
    if (hasInk(span, y)) return Math.min(span.bottom, y + 5);
  }
  return null;
}
