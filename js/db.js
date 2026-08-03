/* =========================================================
   IELTS 机考模拟系统 - 本地数据库（IndexedDB）
   用于保存多套试卷（含听力音频 Blob），实现试卷库功能
   ========================================================= */
(function () {
  'use strict';

  const DB_NAME = 'ielts_testsystem';
  const DB_VERSION = 1;
  const STORE = 'testbank';
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('module', 'module', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function run(storeMode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(STORE, storeMode);
        const store = tx.objectStore(STORE);
        let req;
        try { req = fn(store); }
        catch (e) { reject(e); return; }
        tx.oncomplete = function () { resolve(req ? req.result : undefined); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  /** 保存试卷记录：{ id, module, title, data, audioFiles, createdAt, updatedAt } */
  function save(record) {
    record.updatedAt = Date.now();
    record.createdAt = record.createdAt || Date.now();
    return run('readwrite', function (store) { return store.put(record); });
  }

  /** 列出某模块全部试卷（module 为空则全部） */
  function list(module) {
    return run('readonly', function (store) {
      if (module) return store.index('module').getAll(module);
      return store.getAll();
    });
  }

  function get(id) {
    return run('readonly', function (store) { return store.get(id); });
  }

  function remove(id) {
    return run('readwrite', function (store) { return store.delete(id); });
  }

  function clear() {
    return run('readwrite', function (store) { return store.clear(); });
  }

  function count(module) {
    return list(module).then(function (records) { return (records || []).length; });
  }

  window.IELTS_DB = {
    open: open, save: save, list: list, get: get,
    remove: remove, clear: clear, count: count
  };
})();
