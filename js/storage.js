/**
 * IndexedDB 本地持久化模块
 *
 * 自动持久化保存：
 *   - 用户上传的 sRGB 规整后照片（含标题），刷新页面不丢失，支持单张删除与清空
 *   - 用户上传的自定义 MP3/音频背景音乐（Blob 存储）
 */

const DB_NAME = 'NoelStudioDB_v2';
const DB_VERSION = 1;

let dbInstance = null;

export function initStorage() {
    if (dbInstance) return Promise.resolve(dbInstance);
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);

    return new Promise((resolve) => {
        try {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('photos')) {
                    db.createObjectStore('photos', { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains('music')) {
                    db.createObjectStore('music', { keyPath: 'id' });
                }
            };
            req.onsuccess = (e) => {
                dbInstance = e.target.result;
                resolve(dbInstance);
            };
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function savePhotoRecord({ id, dataUrl, title }) {
    const db = await initStorage();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('photos', 'readwrite');
            tx.objectStore('photos').put({ id, dataUrl, title, createdAt: Date.now() });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

export async function loadPhotoRecords() {
    const db = await initStorage();
    if (!db) return [];
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('photos', 'readonly');
            const req = tx.objectStore('photos').getAll();
            req.onsuccess = () => {
                const list = Array.isArray(req.result) ? req.result : [];
                list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
                resolve(list);
            };
            req.onerror = () => resolve([]);
        } catch {
            resolve([]);
        }
    });
}

export async function deletePhotoRecord(id) {
    const db = await initStorage();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('photos', 'readwrite');
            tx.objectStore('photos').delete(id);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

export async function clearPhotoRecords() {
    const db = await initStorage();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('photos', 'readwrite');
            tx.objectStore('photos').clear();
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

export async function saveCustomMusic(fileBlob, name) {
    const db = await initStorage();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('music', 'readwrite');
            tx.objectStore('music').put({ id: 'bgm', blob: fileBlob, name: name || 'Custom BGM' });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

export async function loadCustomMusic() {
    const db = await initStorage();
    if (!db) return null;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('music', 'readonly');
            const req = tx.objectStore('music').get('bgm');
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function clearCustomMusic() {
    const db = await initStorage();
    if (!db) return false;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction('music', 'readwrite');
            tx.objectStore('music').delete('bgm');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}
