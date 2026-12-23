// storage.js
// จำไฟล์ล่าสุดกับหน้าที่เลือกไว้ในเบราว์เซอร์ ปิดเว็บแล้วกลับมาทำต่อได้
// ใช้ IndexedDB ซึ่งเป็นที่เก็บข้อมูลในเบราว์เซอร์ที่เก็บไฟล์ใหญ่ได้
//
// เก็บ 4 อย่าง:
//   'file'  = { name, bytes, parts }  ไฟล์ PDF (parts = ไฟล์ไหนอยู่หน้าไหน ถ้าเปิดหลายไฟล์)
//   'marks' = [ ... ]          หน้าที่เลือกไว้
//   'cuts'  = { ... }          หน้าที่ตัดเป็นหลายข้อ
//   'skipped' = [ ... ]        ข้อที่ไม่เอา


// เปิดที่เก็บข้อมูล (ครั้งแรกจะสร้างให้เอง)
function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tadjod', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('latest');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}


// บันทึกค่า
async function saveItem(key, value) {
  const storage = await openStorage();
  return new Promise((resolve, reject) => {
    const task = storage.transaction('latest', 'readwrite');
    task.objectStore('latest').put(value, key);
    task.oncomplete = () => { storage.close(); resolve(); };
    task.onabort = () => { storage.close(); reject(task.error); };
  });
}


// อ่านค่าที่บันทึกไว้ (ถ้าไม่มีจะได้ undefined)
async function loadItem(key) {
  const storage = await openStorage();
  return new Promise((resolve, reject) => {
    const request = storage.transaction('latest').objectStore('latest').get(key);
    request.onsuccess = () => { storage.close(); resolve(request.result); };
    request.onerror = () => { storage.close(); reject(request.error); };
  });
}
